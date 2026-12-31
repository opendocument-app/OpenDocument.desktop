//! The shell around the frontend: windows, menus, file access and printing.
//!
//! The frontend runs the core and owns the document. This side reads and
//! writes the files, routes the files that the operating system opens to a
//! window, and shows the print window.

mod checkpoints;
mod files;
mod menu;
mod title_bar;

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_window_state::StateFlags;

/// The prefix of the windows that only print. They get no file access.
const PRINT_PREFIX: &str = "print-";

#[derive(Default)]
struct Shared {
    /// What waits for a window to open it, by window label.
    pending: HashMap<String, Vec<Arrival>>,
    /// The windows whose frontend asked for its arrivals, so it hears events.
    ready: HashSet<String>,
    /// The markup that a print window shows, by window label.
    print: HashMap<String, PrintJob>,
    /// The files that each window has open, by window label.
    open: HashMap<String, Vec<String>>,
    /// The document window that had the focus last.
    front: Option<String>,
}

/// What comes to a window to open.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Arrival {
    File {
        path: String,
    },
    /// A document of another window. Only the frontend looks into it.
    Moved {
        document: serde_json::Value,
    },
}

fn files_of(paths: Vec<String>) -> Vec<Arrival> {
    paths
        .into_iter()
        .map(|path| Arrival::File { path })
        .collect()
}

/// Where a file is open, as the calling window sees it.
#[derive(serde::Serialize)]
#[serde(tag = "at", rename_all = "camelCase")]
enum Found {
    /// The path is the one under which the window has it.
    Here {
        path: String,
    },
    Elsewhere,
    Nowhere,
}

#[derive(serde::Serialize)]
struct WhereOpen {
    here: Option<String>,
    elsewhere: bool,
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

/// What waits for the calling window. After this call, the window gets the
/// later ones as `arrivals` events.
#[tauri::command]
fn take_arrivals(window: WebviewWindow, state: tauri::State<'_, State>) -> Vec<Arrival> {
    let mut shared = state.shared.lock().unwrap();
    shared.ready.insert(window.label().to_string());
    shared.pending.remove(window.label()).unwrap_or_default()
}

/// Opens a new window with a document, or an empty one. `at` is where on the
/// screen, in logical pixels. Async, because Windows cannot make a window while
/// the main thread waits for the command.
#[tauri::command(async)]
fn open_window(
    app: AppHandle,
    window: WebviewWindow,
    arrival: Option<Arrival>,
    at: Option<(f64, f64)>,
) -> Result<(), String> {
    refuse_print_window(&window)?;
    new_document_window(&app, arrival.into_iter().collect(), at).map(|_| ())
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

/// The one of `paths` that names the same file as `wanted`, which is resolved.
fn path_of(paths: &[String], wanted: &Path) -> Option<String> {
    paths
        .iter()
        .find(|p| files::resolve(Path::new(p)) == wanted)
        .cloned()
}

/// Finds the window that has the file open. Another window than the calling one
/// comes to the front with it, or opens `instead` where that is given.
#[tauri::command(async)]
fn find_open(
    app: AppHandle,
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    path: String,
    instead: Option<Arrival>,
) -> Result<Found, String> {
    refuse_print_window(&window)?;
    let wanted = files::resolve(Path::new(&path));
    let open = state.shared.lock().unwrap().open.clone();
    if let Some(path) = open
        .get(window.label())
        .and_then(|paths| path_of(paths, &wanted))
    {
        return Ok(Found::Here { path });
    }
    for (label, paths) in &open {
        let (Some(path), Some(other)) = (path_of(paths, &wanted), app.get_webview_window(label))
        else {
            continue;
        };
        let arrival = instead.unwrap_or(Arrival::File { path });
        app.emit_to(label, "arrivals", vec![arrival])
            .map_err(|e| e.to_string())?;
        bring_up(&other);
        return Ok(Found::Elsewhere);
    }
    Ok(Found::Nowhere)
}

/// Tells where a file is open: its path in the calling window, and whether
/// another window has it. It can be both.
#[tauri::command(async)]
fn where_open(
    window: WebviewWindow,
    state: tauri::State<'_, State>,
    path: String,
) -> Result<WhereOpen, String> {
    refuse_print_window(&window)?;
    let wanted = files::resolve(Path::new(&path));
    let open = state.shared.lock().unwrap().open.clone();
    Ok(WhereOpen {
        here: open
            .get(window.label())
            .and_then(|paths| path_of(paths, &wanted)),
        elsewhere: open
            .iter()
            .any(|(label, paths)| label != window.label() && path_of(paths, &wanted).is_some()),
    })
}

fn new_document_window(
    app: &AppHandle,
    arrivals: Vec<Arrival>,
    at: Option<(f64, f64)>,
) -> Result<WebviewWindow, String> {
    let state = app.state::<State>();
    let label = format!("doc-{}", state.next_window.fetch_add(1, Ordering::Relaxed));
    if !arrivals.is_empty() {
        state
            .shared
            .lock()
            .unwrap()
            .pending
            .insert(label.clone(), arrivals);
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

/// What the smoke mode does: `ODR_DESKTOP_SMOKE` names a file to open,
/// `ODR_DESKTOP_SMOKE_SAVE=1` has it saved over that file, and
/// `ODR_DESKTOP_SMOKE_PASSWORD` is the password of an encrypted one. The frontend
/// reports, and the app exits. CI uses this to check a build.
#[derive(serde::Serialize)]
struct Smoke {
    path: String,
    save: bool,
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
    let save = std::env::var("ODR_DESKTOP_SMOKE_SAVE").is_ok_and(|v| v == "1");
    let password = std::env::var("ODR_DESKTOP_SMOKE_PASSWORD").ok();
    Some(Smoke {
        path,
        save,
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
        let _ = app.emit_to(&label, "arrivals", files_of(paths));
        if let Some(w) = app.get_webview_window(&label) {
            bring_up(&w);
        }
    } else if let Some(w) = windows.first() {
        shared
            .pending
            .entry(w.label().to_string())
            .or_default()
            .extend(files_of(paths));
    } else if app.try_state::<title_bar::TitleBar>().is_none() {
        // macOS sends the files of a launch before the first window is made.
        shared
            .pending
            .entry("main".into())
            .or_default()
            .extend(files_of(paths));
    } else {
        drop(shared);
        let _ = new_document_window(app, files_of(paths), None);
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
                    .insert("main".into(), files_of(paths));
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
            files::read_file,
            files::write_file,
            files::file_origin,
            take_arrivals,
            open_window,
            tell_open,
            find_open,
            where_open,
            start_print,
            take_print,
            set_menu_check,
            title_bar::title_action,
            title_bar::show_menu,
            title_bar::maximize_area,
            smoke_path,
            smoke_report,
            checkpoints::keep_checkpoint,
            checkpoints::list_checkpoints,
            checkpoints::read_checkpoint,
            checkpoints::drop_checkpoint,
            checkpoints::discard_checkpoint,
            checkpoints::hold_checkpoint,
            checkpoints::free_checkpoint,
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
