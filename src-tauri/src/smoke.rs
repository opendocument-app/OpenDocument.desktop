//! The smoke mode, with which CI checks a build.

use tauri::{AppHandle, WebviewWindow};

use crate::document_windows;

/// What the smoke mode does: `ODR_DESKTOP_SMOKE` names a file to open,
/// `ODR_DESKTOP_SMOKE_SAVE=1` has it saved over that file, and
/// `ODR_DESKTOP_SMOKE_PASSWORD` is the password of an encrypted one. The frontend
/// reports, and the app exits. CI uses this to check a build.
#[derive(serde::Serialize)]
pub struct Smoke {
    path: String,
    save: bool,
    password: Option<String>,
}

#[tauri::command]
pub fn smoke_path(window: WebviewWindow) -> Option<Smoke> {
    if window.label() != document_windows::FIRST {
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
pub fn smoke_report(app: AppHandle, ok: bool, detail: String) {
    println!("smoke: {} {detail}", if ok { "ok" } else { "FAILED" });
    app.exit(if ok { 0 } else { 1 });
}
