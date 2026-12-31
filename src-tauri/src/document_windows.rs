//! The document windows: which one has which file open, and what comes to each.
//!
//! The operating system and the other windows give a window something to open.
//! It waits here until the frontend of that window asks for it.

use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Mutex, MutexGuard};

use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow, WebviewWindowBuilder};

use crate::{files, print, title_bar};

/// The window of a launch. The later ones are `doc-1` and so on.
pub const FIRST: &str = "main";

#[derive(Default)]
pub struct DocumentWindows {
    shared: Mutex<Shared>,
    made: AtomicU32,
}

#[derive(Default)]
struct Shared {
    /// What waits for a window to open it, by window label.
    pending: HashMap<String, Vec<Arrival>>,
    /// The windows whose frontend asked for its arrivals, so it hears events.
    ready: HashSet<String>,
    /// The files that each window has open, by window label.
    open: HashMap<String, Vec<String>>,
    /// The document window that had the focus last.
    front: Option<String>,
}

impl DocumentWindows {
    fn lock(&self) -> MutexGuard<'_, Shared> {
        self.shared.lock().unwrap()
    }

    /// Keeps files for the window with this label, which may come later.
    pub fn queue(&self, label: &str, paths: Vec<String>) {
        self.lock().queue(label, paths);
    }

    /// The window got the focus.
    pub fn set_front(&self, label: &str) {
        self.lock().front = Some(label.to_string());
    }

    /// The window is gone.
    pub fn forget_window(&self, label: &str) {
        let mut shared = self.lock();
        shared.ready.remove(label);
        shared.pending.remove(label);
        shared.open.remove(label);
    }
}

impl Shared {
    fn queue(&mut self, label: &str, paths: Vec<String>) {
        if !paths.is_empty() {
            let waiting = self.pending.entry(label.to_string()).or_default();
            waiting.extend(files_of(paths));
        }
    }
}

/// What comes to a window to open.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Arrival {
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
pub enum Found {
    /// The path is the one under which the window has it.
    Here {
        path: String,
    },
    Elsewhere,
    Nowhere,
}

#[derive(serde::Serialize)]
pub struct WhereOpen {
    here: Option<String>,
    elsewhere: bool,
}

/// What waits for the calling window. After this call, the window gets the
/// later ones as `arrivals` events.
#[tauri::command]
pub fn take_arrivals(window: WebviewWindow, windows: State<'_, DocumentWindows>) -> Vec<Arrival> {
    let mut shared = windows.lock();
    shared.ready.insert(window.label().to_string());
    shared.pending.remove(window.label()).unwrap_or_default()
}

/// Opens a new window with a document, or an empty one. `at` is where on the
/// screen, in logical pixels. Async, because Windows cannot make a window while
/// the main thread waits for the command.
#[tauri::command(async)]
pub fn open_window(
    app: AppHandle,
    arrival: Option<Arrival>,
    at: Option<(f64, f64)>,
) -> Result<(), String> {
    new_document_window(&app, arrival.into_iter().collect(), at).map(|_| ())
}

/// Tells which files the calling window has open.
#[tauri::command]
pub fn tell_open(window: WebviewWindow, windows: State<'_, DocumentWindows>, paths: Vec<String>) {
    windows
        .lock()
        .open
        .insert(window.label().to_string(), paths);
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
pub fn find_open(
    app: AppHandle,
    window: WebviewWindow,
    windows: State<'_, DocumentWindows>,
    path: String,
    instead: Option<Arrival>,
) -> Result<Found, String> {
    let wanted = files::resolve(Path::new(&path));
    let open = windows.lock().open.clone();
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
pub fn where_open(
    window: WebviewWindow,
    windows: State<'_, DocumentWindows>,
    path: String,
) -> WhereOpen {
    let wanted = files::resolve(Path::new(&path));
    let open = windows.lock().open.clone();
    WhereOpen {
        here: open
            .get(window.label())
            .and_then(|paths| path_of(paths, &wanted)),
        elsewhere: open
            .iter()
            .any(|(label, paths)| label != window.label() && path_of(paths, &wanted).is_some()),
    }
}

/// Opens one more document window. What it gets waits for its frontend.
pub fn new_document_window(
    app: &AppHandle,
    arrivals: Vec<Arrival>,
    at: Option<(f64, f64)>,
) -> Result<WebviewWindow, String> {
    let windows = app.state::<DocumentWindows>();
    let label = format!("doc-{}", windows.made.fetch_add(1, Ordering::Relaxed) + 1);
    if !arrivals.is_empty() {
        windows.lock().pending.insert(label.clone(), arrivals);
    }
    build_document_window(app, label, at).map_err(|e| e.to_string())
}

/// Every document window is the one in `tauri.conf.json`, with its own label.
pub fn build_document_window(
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

/// Brings a window to the front, also one that is minimized.
pub fn bring_up(window: &WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

/// Sends files to a window that can take them. A window that is not ready
/// keeps them until its frontend asks. With no window, a new one opens.
pub fn route_paths(app: &AppHandle, paths: Vec<String>) {
    if paths.is_empty() {
        return;
    }
    let documents: Vec<WebviewWindow> = app
        .webview_windows()
        .into_values()
        .filter(|w| !print::is_print_window(w.label()))
        .collect();
    // Asked before the lock: the answer comes from the main thread, which takes
    // the lock when a window gets the focus.
    let focused = documents
        .iter()
        .find(|w| w.is_focused().unwrap_or(false))
        .map(|w| w.label());
    let windows = app.state::<DocumentWindows>();
    let mut shared = windows.lock();

    let ready: Vec<&WebviewWindow> = documents
        .iter()
        .filter(|w| shared.ready.contains(w.label()))
        .collect();
    let named = |label: Option<&str>| ready.iter().find(|w| Some(w.label()) == label);
    let target = named(focused)
        .or_else(|| named(shared.front.as_deref()))
        .or_else(|| ready.first());

    if let Some(window) = target {
        drop(shared);
        let _ = app.emit_to(window.label(), "arrivals", files_of(paths));
        bring_up(window);
    } else if let Some(window) = documents.first() {
        shared.queue(window.label(), paths);
    } else if app.try_state::<title_bar::TitleBar>().is_none() {
        // macOS sends the files of a launch before the first window is made.
        shared.queue(FIRST, paths);
    } else {
        drop(shared);
        let _ = new_document_window(app, files_of(paths), None);
    }
}

/// Asks every window to close. A window with unsaved changes asks the user,
/// and the app exits when the last window is gone.
pub fn close_all_windows(app: &AppHandle) {
    for window in app.webview_windows().into_values() {
        let _ = window.close();
    }
}
