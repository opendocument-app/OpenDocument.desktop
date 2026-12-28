//! The checkpoints: documents with changes nobody saved, in the data directory
//! of the app. Nothing here writes to the file of the user.
//!
//! A checkpoint is one file: a line of JSON about it, then the document.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use percent_encoding::percent_decode_str;
use serde_json::Value;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::{refuse_print_window, write_atomically};

/// What nobody restored in this time is deleted.
const KEPT_FOR: Duration = Duration::from_secs(30 * 24 * 60 * 60);

#[derive(Default)]
pub struct Checkpoints(Mutex<Ids>);

#[derive(Default)]
struct Ids {
    /// The checkpoints that a window has open, with the label of the window.
    held: HashMap<String, String>,
    /// The deleted ones, so a late write does not bring one back.
    dropped: HashSet<String>,
}

impl Checkpoints {
    pub fn window_gone(&self, label: &str) {
        self.0.lock().unwrap().held.retain(|_, l| l != label);
    }
}

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("checkpoints");
    if !dir.is_dir() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(&dir, fs::Permissions::from_mode(0o700));
        }
    }
    Ok(dir)
}

/// The path of one, for an id that can be nothing but a file name.
fn path_of(app: &AppHandle, id: &str, extension: &str) -> Result<PathBuf, String> {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err("not a checkpoint".into());
    }
    Ok(dir(app)?.join(format!("{id}.{extension}")))
}

/// The JSON line of a checkpoint.
fn about(path: &Path) -> Option<Value> {
    let mut line = String::new();
    BufReader::new(fs::File::open(path).ok()?)
        .read_line(&mut line)
        .ok()?;
    serde_json::from_str(&line).ok()
}

/// Writes the raw body of the request as the checkpoint that the JSON in the
/// `x-about` header names. The one before stays until this one is complete.
#[tauri::command(async)]
pub fn keep_checkpoint(
    app: AppHandle,
    window: WebviewWindow,
    request: Request<'_>,
) -> Result<(), String> {
    refuse_print_window(&window)?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("the body must be raw bytes".into());
    };
    let header = request
        .headers()
        .get("x-about")
        .ok_or("no x-about header")?
        .to_str()
        .map_err(|e| e.to_string())?;
    let json = percent_decode_str(header)
        .decode_utf8()
        .map_err(|e| e.to_string())?;
    let value: Value = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    let id = value["id"].as_str().ok_or("no id")?;
    let path = path_of(&app, id, "checkpoint")?;

    let mut content = value.to_string().into_bytes();
    content.push(b'\n');
    content.extend_from_slice(bytes);
    write_atomically(&path, &content).map_err(|e| e.to_string())?;
    let _ = fs::remove_file(path.with_extension("log"));
    if app
        .state::<Checkpoints>()
        .0
        .lock()
        .unwrap()
        .dropped
        .contains(id)
    {
        let _ = fs::remove_file(&path);
    }
    Ok(())
}

/// Keeps the raw changes beside the last good checkpoint.
#[tauri::command(async)]
pub fn keep_log(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
    log: String,
) -> Result<(), String> {
    refuse_print_window(&window)?;
    let path = path_of(&app, &id, "log")?;
    write_atomically(&path, log.as_bytes()).map_err(|e| e.to_string())?;
    if app
        .state::<Checkpoints>()
        .0
        .lock()
        .unwrap()
        .dropped
        .contains(&id)
    {
        let _ = fs::remove_file(&path);
    }
    Ok(())
}

/// What there is to restore: every checkpoint that no window has open.
#[tauri::command(async)]
pub fn list_checkpoints(app: AppHandle, window: WebviewWindow) -> Result<Vec<Value>, String> {
    refuse_print_window(&window)?;
    let mut all = Vec::new();
    for entry in fs::read_dir(dir(&app)?)
        .map_err(|e| e.to_string())?
        .flatten()
    {
        let path = entry.path();
        let old = entry.metadata().and_then(|m| m.modified()).is_ok_and(|t| {
            SystemTime::now()
                .duration_since(t)
                .is_ok_and(|d| d > KEPT_FOR)
        });
        if old {
            let state = app.state::<Checkpoints>();
            let ids = state.0.lock().unwrap();
            if !path
                .file_stem()
                .and_then(|id| id.to_str())
                .is_some_and(|id| ids.held.contains_key(id))
            {
                let _ = fs::remove_file(&path);
            }
            continue;
        }
        if path.extension().is_none_or(|e| e != "checkpoint") {
            continue;
        }
        let Some(value) = about(&path) else { continue };
        let state = app.state::<Checkpoints>();
        let held = state.0.lock().unwrap();
        if value["id"]
            .as_str()
            .is_some_and(|id| !held.held.contains_key(id))
        {
            all.push(value);
        }
    }
    Ok(all)
}

/// The document of a checkpoint.
#[tauri::command(async)]
pub fn read_checkpoint(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
) -> Result<Response, String> {
    refuse_print_window(&window)?;
    let mut content = fs::read(path_of(&app, &id, "checkpoint")?).map_err(|e| e.to_string())?;
    let line = content
        .iter()
        .position(|&b| b == b'\n')
        .ok_or("not a checkpoint")?;
    Ok(Response::new(content.split_off(line + 1)))
}

/// Deletes the checkpoint of a document that the calling window has open.
#[tauri::command]
pub fn drop_checkpoint(app: AppHandle, window: WebviewWindow, id: String) -> Result<(), String> {
    refuse_print_window(&window)?;
    remove(&app, &mut app.state::<Checkpoints>().0.lock().unwrap(), id)
}

/// Deletes a checkpoint, unless a window has it open.
#[tauri::command]
pub fn discard_checkpoint(app: AppHandle, window: WebviewWindow, id: String) -> Result<(), String> {
    refuse_print_window(&window)?;
    let state = app.state::<Checkpoints>();
    let mut ids = state.0.lock().unwrap();
    if ids.held.contains_key(&id) {
        return Ok(());
    }
    remove(&app, &mut ids, id)
}

fn remove(app: &AppHandle, ids: &mut Ids, id: String) -> Result<(), String> {
    for extension in ["checkpoint", "log"] {
        let _ = fs::remove_file(path_of(app, &id, extension)?);
    }
    ids.held.remove(&id);
    ids.dropped.insert(id);
    Ok(())
}

/// Says that the calling window has the checkpoint open. False where a document
/// has it already.
#[tauri::command]
pub fn hold_checkpoint(
    window: WebviewWindow,
    state: tauri::State<'_, Checkpoints>,
    id: String,
) -> bool {
    let mut ids = state.0.lock().unwrap();
    if ids.held.contains_key(&id) {
        return false;
    }
    ids.held.insert(id, window.label().to_string());
    true
}

/// The calling window has the checkpoint open no more.
#[tauri::command]
pub fn free_checkpoint(state: tauri::State<'_, Checkpoints>, id: String) {
    state.0.lock().unwrap().held.remove(&id);
}

/// The size and the modification time of a file, to tell if it changed.
#[derive(serde::Serialize)]
pub struct Origin {
    size: u64,
    modified: u64,
}

#[tauri::command]
pub fn file_origin(window: WebviewWindow, path: String) -> Option<Origin> {
    refuse_print_window(&window).ok()?;
    let meta = fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(Origin {
        size: meta.len(),
        modified: modified.as_millis() as u64,
    })
}
