//! The shell around the frontend: windows, menus, file access and printing.
//!
//! The frontend runs the core and owns the document. This side reads and
//! writes the files, routes the files that the operating system opens to a
//! window, and shows the print window.

mod checkpoints;
mod menu;
mod title_bar;

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;

use percent_encoding::percent_decode_str;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_window_state::StateFlags;

/// The prefix of the windows that only print. They get no file access.
const PRINT_PREFIX: &str = "print-";

#[derive(Default)]
struct Shared {
    /// The files that wait for a window, by window label.
    pending: HashMap<String, Vec<String>>,
    /// The windows whose frontend asked for its files, so it hears events.
    ready: HashSet<String>,
    /// The markup that a print window shows, by window label.
    print: HashMap<String, PrintJob>,
    /// The files that each window has open, by window label.
    open: HashMap<String, Vec<String>>,
    /// The document window that had the focus last.
    front: Option<String>,
}

#[derive(Clone, serde::Serialize)]
struct PrintJob {
    title: String,
    html: String,
}

struct State {
    shared: Mutex<Shared>,
    next_window: AtomicU32,
}

fn refuse_print_window(window: &WebviewWindow) -> Result<(), String> {
    if window.label().starts_with(PRINT_PREFIX) {
        return Err("a print window cannot do this".into());
    }
    Ok(())
}

/// The bytes of a file, as an `ArrayBuffer` on the frontend.
#[tauri::command]
fn read_file(window: WebviewWindow, path: String) -> Result<Response, String> {
    refuse_print_window(&window)?;
    fs::read(&path)
        .map(Response::new)
        .map_err(|e| e.to_string())
}

/// Writes the raw body of the request to the path in the `x-path` header.
#[tauri::command]
fn write_file(window: WebviewWindow, request: Request<'_>) -> Result<(), String> {
    refuse_print_window(&window)?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("the body must be raw bytes".into());
    };
    let header = request
        .headers()
        .get("x-path")
        .ok_or("no x-path header")?
        .to_str()
        .map_err(|e| e.to_string())?;
    let path = percent_decode_str(header)
        .decode_utf8()
        .map_err(|e| e.to_string())?;
    write_atomically(Path::new(path.as_ref()), bytes).map_err(|e| e.to_string())
}

/// Writes into a temporary file beside the target, then renames it over the
/// target. So a failed write never leaves half a document.
fn write_atomically(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let dir = path
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let temp = dir.join(format!(".{name}.{}.saving", std::process::id()));

    let result = (|| {
        let mut file = fs::File::create(&temp)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        if let Ok(meta) = fs::metadata(path) {
            fs::set_permissions(&temp, meta.permissions())?;
        }
        fs::rename(&temp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

/// The files that wait for the calling window. After this call, the window
/// gets later files as `open-paths` events.
#[tauri::command]
fn take_launch(window: WebviewWindow, state: tauri::State<'_, State>) -> Vec<String> {
    let mut shared = state.shared.lock().unwrap();
    shared.ready.insert(window.label().to_string());
    shared.pending.remove(window.label()).unwrap_or_default()
}

/// Opens one new window for each path, or one empty window for no path. `at`
/// is where on the screen, in logical pixels. Async, because Windows cannot make
/// a window while the main thread waits for the command.
#[tauri::command(async)]
fn open_window(
    app: AppHandle,
    window: WebviewWindow,
    paths: Vec<String>,
    at: Option<(f64, f64)>,
) -> Result<(), String> {
    refuse_print_window(&window)?;
    if paths.is_empty() {
        return new_document_window(&app, Vec::new(), at).map(|_| ());
    }
    for path in paths {
        new_document_window(&app, vec![path], at)?;
    }
    Ok(())
}

/// Tells which files the calling window has open.
#[tauri::command]
fn tell_open(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    paths: Vec<String>,
) -> Result<(), String> {
    refuse_print_window(&window)?;
    let mut shared = state.shared.lock().unwrap();
    shared.open.insert(window.label().to_string(), paths);
    Ok(())
}

fn real(path: &str) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| PathBuf::from(path))
}

/// The path under which the calling window has the file open. Where another
/// window has it, that one opens `hand`, or shows the file, and the answer is
/// empty.
#[tauri::command]
fn find_open(
    app: AppHandle,
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    path: String,
    hand: Option<String>,
) -> Result<Option<String>, String> {
    refuse_print_window(&window)?;
    let wanted = real(&path);
    let open = state.shared.lock().unwrap().open.clone();
    let has = |label: &str| {
        open.get(label)
            .and_then(|paths| paths.iter().find(|p| real(p) == wanted))
    };
    if let Some(own) = has(window.label()) {
        return Ok(Some(own.clone()));
    }
    for label in open.keys() {
        let (Some(theirs), Some(other)) = (has(label), app.get_webview_window(label)) else {
            continue;
        };
        app.emit_to(
            label,
            "open-paths",
            vec![hand.unwrap_or_else(|| theirs.clone())],
        )
        .map_err(|e| e.to_string())?;
        bring_up(&other);
        return Ok(Some(String::new()));
    }
    Ok(None)
}

/// Where a file is open: its path in the calling window, and whether another
/// window has it.
#[tauri::command]
fn open_at(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    path: String,
) -> Result<(Option<String>, bool), String> {
    refuse_print_window(&window)?;
    let wanted = real(&path);
    let open = state.shared.lock().unwrap().open.clone();
    let has = |paths: &Vec<String>| paths.iter().find(|p| real(p) == wanted).cloned();
    let here = open.get(window.label()).and_then(has);
    let elsewhere = open
        .iter()
        .any(|(label, paths)| label != window.label() && has(paths).is_some());
    Ok((here, elsewhere))
}

fn new_document_window(
    app: &AppHandle,
    paths: Vec<String>,
    at: Option<(f64, f64)>,
) -> Result<WebviewWindow, String> {
    let state = app.state::<State>();
    let label = format!("doc-{}", state.next_window.fetch_add(1, Ordering::Relaxed));
    if !paths.is_empty() {
        state
            .shared
            .lock()
            .unwrap()
            .pending
            .insert(label.clone(), paths);
    }
    build_document_window(app, label, at).map_err(|e| e.to_string())
}

/// Every document window is the one in `tauri.conf.json`, with its own label.
fn build_document_window(
    app: &AppHandle,
    label: String,
    at: Option<(f64, f64)>,
) -> tauri::Result<WebviewWindow> {
    let mut config = app.config().app.windows[0].clone();
    config.label = label;
    let mut builder = WebviewWindowBuilder::from_config(app, &config)?
        .initialization_script(app.state::<title_bar::TitleBar>().script());
    #[cfg(not(target_os = "macos"))]
    {
        builder = builder.decorations(false);
    }
    if let Some((x, y)) = at {
        builder = builder.position(x, y);
    }
    let window = builder.build()?;
    title_bar::attach(&window);
    Ok(window)
}

/// Opens a print window for the markup. That window prints itself. Async, as
/// `open_window`.
#[tauri::command(async)]
fn start_print(
    app: AppHandle,
    window: WebviewWindow,
    title: String,
    html: String,
) -> Result<(), String> {
    refuse_print_window(&window)?;
    let state = app.state::<State>();
    let label = format!(
        "{PRINT_PREFIX}{}",
        state.next_window.fetch_add(1, Ordering::Relaxed)
    );
    state.shared.lock().unwrap().print.insert(
        label.clone(),
        PrintJob {
            title: title.clone(),
            html,
        },
    );
    #[allow(unused_mut)]
    let mut builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("print.html".into()))
        .title(format!("Print — {title}"))
        .inner_size(900.0, 1000.0);
    #[cfg(not(target_os = "macos"))]
    {
        builder = builder.menu(menu::bar(&app));
    }
    builder.build().map(|_| ()).map_err(|e| e.to_string())
}

/// The markup of the calling print window, once.
#[tauri::command]
fn take_print(window: WebviewWindow, state: tauri::State<'_, State>) -> Option<PrintJob> {
    state.shared.lock().unwrap().print.remove(window.label())
}

/// Sets the check mark of a check item in the menu.
#[tauri::command]
fn set_menu_check(app: AppHandle, id: String, checked: bool) -> Result<(), String> {
    menu::set_check(&app, &id, checked)
}

/// What the smoke mode does: `ODR_DESKTOP_SMOKE` names a file to open, and
/// `ODR_DESKTOP_SMOKE_SAVE` names a path to save a copy to, and
/// `ODR_DESKTOP_SMOKE_PASSWORD` is the password of an encrypted file. The frontend
/// reports, and the app exits. CI uses this to check a build.
#[derive(serde::Serialize)]
struct Smoke {
    path: String,
    save_to: Option<String>,
    password: Option<String>,
}

#[tauri::command]
fn smoke_path(window: WebviewWindow) -> Option<Smoke> {
    if window.label() != "main" {
        return None;
    }
    let path = std::env::var("ODR_DESKTOP_SMOKE")
        .ok()
        .filter(|p| !p.is_empty())?;
    let save_to = std::env::var("ODR_DESKTOP_SMOKE_SAVE")
        .ok()
        .filter(|p| !p.is_empty());
    let password = std::env::var("ODR_DESKTOP_SMOKE_PASSWORD").ok();
    Some(Smoke {
        path,
        save_to,
        password,
    })
}

#[tauri::command]
fn smoke_report(app: AppHandle, ok: bool, detail: String) {
    println!("smoke: {} {detail}", if ok { "ok" } else { "FAILED" });
    app.exit(if ok { 0 } else { 1 });
}

/// Brings a window to the front, also one that is minimized.
fn bring_up(window: &WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

/// Sends files to a window that can take them. A window that is not ready
/// keeps them until its frontend asks. With no window, a new one opens.
fn route_paths(app: &AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    let windows: Vec<WebviewWindow> = app
        .webview_windows()
        .into_values()
        .filter(|w| !w.label().starts_with(PRINT_PREFIX))
        .collect();
    // Asked before the lock: the answer comes from the main thread, which takes
    // the lock when a window gets the focus.
    let focused = windows
        .iter()
        .find(|w| w.is_focused().unwrap_or(false))
        .map(|w| w.label().to_string());
    let state = app.state::<State>();
    let mut shared = state.shared.lock().unwrap();

    let ready: Vec<&WebviewWindow> = windows
        .iter()
        .filter(|w| shared.ready.contains(w.label()))
        .collect();
    let target = ready
        .iter()
        .find(|w| Some(w.label()) == focused.as_deref())
        .or_else(|| {
            ready
                .iter()
                .find(|w| Some(w.label()) == shared.front.as_deref())
        })
        .or_else(|| ready.first())
        .map(|w| w.label().to_string());

    if let Some(label) = target {
        drop(shared);
        let _ = app.emit_to(&label, "open-paths", paths);
        if let Some(w) = app.get_webview_window(&label) {
            bring_up(&w);
        }
    } else if let Some(w) = windows.first() {
        shared
            .pending
            .entry(w.label().to_string())
            .or_default()
            .extend(paths);
    } else if app.try_state::<title_bar::TitleBar>().is_none() {
        // macOS sends the files of a launch before the first window is made.
        shared
            .pending
            .entry("main".into())
            .or_default()
            .extend(paths);
    } else {
        drop(shared);
        let _ = new_document_window(app, paths, None);
    }
}

/// Asks every window to close. A window with unsaved changes asks the user,
/// and the app exits when the last window is gone.
fn close_all_windows(app: &AppHandle) {
    for window in app.webview_windows().into_values() {
        let _ = window.close();
    }
}

/// The paths among the arguments of a launch. A relative path is relative to
/// the directory that the launch came from.
fn paths_from_args(args: &[String], cwd: &Path) -> Vec<String> {
    args.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .map(|a| {
            let p = PathBuf::from(a);
            if p.is_absolute() {
                p
            } else {
                cwd.join(p)
            }
        })
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();

    // A second launch on Windows and Linux hands its files to this one. On
    // macOS the system does that, with `RunEvent::Opened`.
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            let paths = paths_from_args(&args, Path::new(&cwd));
            if paths.is_empty() {
                if let Some(w) = app.webview_windows().into_values().next() {
                    bring_up(&w);
                }
            } else {
                route_paths(app, paths);
            }
        }));
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_filter(|label| label == "main")
                // A state of an older version would bring the title bar back.
                .with_state_flags(StateFlags::all() - StateFlags::DECORATIONS)
                .build(),
        )
        .manage(State {
            shared: Mutex::default(),
            next_window: AtomicU32::new(1),
        })
        .manage(checkpoints::Checkpoints::default())
        .setup(|app| {
            let cwd = std::env::current_dir().unwrap_or_default();
            let args: Vec<String> = std::env::args().collect();
            let paths = paths_from_args(&args, &cwd);
            if !paths.is_empty() {
                app.state::<State>()
                    .shared
                    .lock()
                    .unwrap()
                    .pending
                    .insert("main".into(), paths);
            }
            app.manage(title_bar::TitleBar::read());
            menu::install(app.handle())?;
            build_document_window(app.handle(), "main".into(), None)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Focused(true) = event {
                if !window.label().starts_with(PRINT_PREFIX) {
                    window.state::<State>().shared.lock().unwrap().front =
                        Some(window.label().to_string());
                }
            }
            if let tauri::WindowEvent::Destroyed = event {
                let state = window.state::<State>();
                let mut shared = state.shared.lock().unwrap();
                shared.ready.remove(window.label());
                shared.pending.remove(window.label());
                shared.print.remove(window.label());
                shared.open.remove(window.label());
                window
                    .state::<checkpoints::Checkpoints>()
                    .window_gone(window.label());
            }
        })
        .invoke_handler(tauri::generate_handler![
            read_file,
            write_file,
            take_launch,
            open_window,
            tell_open,
            find_open,
            open_at,
            start_print,
            take_print,
            set_menu_check,
            title_bar::title_action,
            title_bar::show_menu,
            title_bar::maximize_area,
            smoke_path,
            smoke_report,
            checkpoints::keep_checkpoint,
            checkpoints::keep_log,
            checkpoints::list_checkpoints,
            checkpoints::read_checkpoint,
            checkpoints::drop_checkpoint,
            checkpoints::discard_checkpoint,
            checkpoints::hold_checkpoint,
            checkpoints::free_checkpoint,
            checkpoints::file_origin,
        ])
        .build(tauri::generate_context!())
        .expect("error while building the application")
        .run(|_app, _event| {
            // A quit from outside the menu, such as the Dock on macOS, closes
            // the windows first, so each window asks about unsaved changes.
            // With no window left, the app exits.
            if let tauri::RunEvent::ExitRequested {
                code: None, api, ..
            } = &_event
            {
                if !_app.webview_windows().is_empty() {
                    api.prevent_exit();
                    close_all_windows(_app);
                }
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = &_event {
                let paths = urls
                    .iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .map(|p| p.to_string_lossy().into_owned())
                    .collect();
                route_paths(_app, paths);
            }
        });
}
