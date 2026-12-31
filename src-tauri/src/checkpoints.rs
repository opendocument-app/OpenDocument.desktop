//! The checkpoints: documents with changes nobody saved, in the data directory
//! of the app. Nothing here writes to the file of the user.
//!
//! A checkpoint is one file: a line of JSON about it, then the document.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use percent_encoding::percent_decode_str;
use serde_json::Value;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State, WebviewWindow};

use crate::files::write_atomically;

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

impl Ids {
    /// False where a document has it already.
    fn hold(&mut self, id: String, label: &str) -> bool {
        if self.held.contains_key(&id) {
            return false;
        }
        self.held.insert(id, label.to_string());
        true
    }

    fn free(&mut self, id: &str, label: &str) {
        if !self.is_held_by_other(id, label) {
            self.held.remove(id);
        }
    }

    fn is_held_by_other(&self, id: &str, label: &str) -> bool {
        self.held.get(id).is_some_and(|holder| holder != label)
    }
}

impl Checkpoints {
    /// The window is gone, and holds no checkpoint any more.
    pub fn forget_window(&self, label: &str) {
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
fn path_of(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err("not a checkpoint".into());
    }
    Ok(dir(app)?.join(format!("{id}.checkpoint")))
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
pub fn keep_checkpoint(app: AppHandle, request: Request<'_>) -> Result<(), String> {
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
    let path = path_of(&app, id)?;

    let mut content = value.to_string().into_bytes();
    content.push(b'\n');
    content.extend_from_slice(bytes);
    write_atomically(&path, &content).map_err(|e| e.to_string())?;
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

/// What there is to restore: every checkpoint that no window has open.
#[tauri::command(async)]
pub fn list_checkpoints(app: AppHandle) -> Result<Vec<Value>, String> {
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
pub fn read_checkpoint(app: AppHandle, id: String) -> Result<Response, String> {
    let mut content = fs::read(path_of(&app, &id)?).map_err(|e| e.to_string())?;
    let line = content
        .iter()
        .position(|&b| b == b'\n')
        .ok_or("not a checkpoint")?;
    Ok(Response::new(content.split_off(line + 1)))
}

/// Deletes the checkpoint of a document that the calling window has open.
#[tauri::command]
pub fn drop_checkpoint(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, Checkpoints>,
    id: String,
) -> Result<(), String> {
    let mut ids = state.0.lock().unwrap();
    if ids.is_held_by_other(&id, window.label()) {
        return Err("another window has it open".into());
    }
    remove(&app, &mut ids, id)
}

/// Deletes a checkpoint, unless a window has it open.
#[tauri::command]
pub fn discard_checkpoint(
    app: AppHandle,
    state: State<'_, Checkpoints>,
    id: String,
) -> Result<(), String> {
    let mut ids = state.0.lock().unwrap();
    if ids.held.contains_key(&id) {
        return Ok(());
    }
    remove(&app, &mut ids, id)
}

fn remove(app: &AppHandle, ids: &mut Ids, id: String) -> Result<(), String> {
    let _ = fs::remove_file(path_of(app, &id)?);
    ids.held.remove(&id);
    ids.dropped.insert(id);
    Ok(())
}

/// Says that the calling window has the checkpoint open. False where a document
/// has it already.
#[tauri::command]
pub fn hold_checkpoint(window: WebviewWindow, state: State<'_, Checkpoints>, id: String) -> bool {
    state.0.lock().unwrap().hold(id, window.label())
}

/// The calling window has the checkpoint open no more.
#[tauri::command]
pub fn free_checkpoint(window: WebviewWindow, state: State<'_, Checkpoints>, id: String) {
    state.0.lock().unwrap().free(&id, window.label());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_window_holds_a_checkpoint() {
        let mut ids = Ids::default();
        assert!(ids.hold("a".into(), "main"));
        assert!(!ids.hold("a".into(), "doc-1"));
        assert!(!ids.hold("a".into(), "main"));
    }

    #[test]
    fn only_its_holder_frees_it() {
        let mut ids = Ids::default();
        ids.hold("a".into(), "main");
        ids.free("a", "doc-1");
        assert!(ids.is_held_by_other("a", "doc-1"));
        assert!(!ids.is_held_by_other("a", "main"));
        ids.free("a", "main");
        assert!(!ids.is_held_by_other("a", "doc-1"));
        assert!(ids.hold("a".into(), "doc-1"));
    }

    #[test]
    fn a_window_that_goes_frees_its_own() {
        let checkpoints = Checkpoints::default();
        {
            let mut ids = checkpoints.0.lock().unwrap();
            ids.hold("a".into(), "main");
            ids.hold("b".into(), "doc-1");
        }
        checkpoints.forget_window("main");
        let ids = checkpoints.0.lock().unwrap();
        assert!(!ids.held.contains_key("a"));
        assert!(ids.held.contains_key("b"));
    }
}
