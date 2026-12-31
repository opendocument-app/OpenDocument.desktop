//! The print windows. Each shows the markup of one document, prints it, and may
//! call nothing else: see `capabilities/print.json`.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;

use tauri::{AppHandle, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// The windows that `capabilities/print.json` is for.
const PREFIX: &str = "print-";

pub fn is_print_window(label: &str) -> bool {
    label.starts_with(PREFIX)
}

#[derive(serde::Serialize)]
pub struct PrintJob {
    title: String,
    html: String,
}

#[derive(Default)]
pub struct PrintJobs {
    /// The markup that waits for its window, by window label.
    waiting: Mutex<HashMap<String, PrintJob>>,
    made: AtomicU32,
}

impl PrintJobs {
    /// The window is gone.
    pub fn forget_window(&self, label: &str) {
        self.waiting.lock().unwrap().remove(label);
    }
}

/// Opens a print window for the markup. That window prints itself. Async,
/// because Windows cannot make a window while the main thread waits for the
/// command.
#[tauri::command(async)]
pub fn start_print(
    app: AppHandle,
    jobs: State<'_, PrintJobs>,
    title: String,
    html: String,
) -> Result<(), String> {
    let label = format!("{PREFIX}{}", jobs.made.fetch_add(1, Ordering::Relaxed) + 1);
    #[allow(unused_mut)]
    let mut builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("print.html".into()))
        .title(format!("Print — {title}"))
        .inner_size(900.0, 1000.0);
    #[cfg(not(target_os = "macos"))]
    {
        builder = builder.menu(crate::menu::bar(&app));
    }
    jobs.waiting
        .lock()
        .unwrap()
        .insert(label, PrintJob { title, html });
    builder.build().map(|_| ()).map_err(|e| e.to_string())
}

/// The markup of the calling print window, once.
#[tauri::command]
pub fn take_print(window: WebviewWindow, jobs: State<'_, PrintJobs>) -> Option<PrintJob> {
    jobs.waiting.lock().unwrap().remove(window.label())
}
