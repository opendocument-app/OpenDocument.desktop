//! The files of the user: reads, writes, and what tells that one changed.
//!
//! The commands are async, because a slow disk must not hold up the windows.

use std::borrow::Cow;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::UNIX_EPOCH;

use percent_encoding::percent_decode;
use tauri::ipc::{InvokeBody, Request, Response};

/// The bytes of a file, as an `ArrayBuffer` on the frontend.
#[tauri::command(async)]
pub fn read_file(path: String) -> Result<Response, String> {
    fs::read(&path)
        .map(Response::new)
        .map_err(|e| e.to_string())
}

/// Writes the raw body of the request to the path in the `x-path` header.
#[tauri::command(async)]
pub fn write_file(request: Request<'_>) -> Result<(), String> {
    let (path, bytes) = header_and_body(&request, "x-path")?;
    write_atomically(Path::new(path.as_ref()), bytes).map_err(|e| e.to_string())
}

/// What a command takes that gets a document: the bytes as they are, and a text
/// beside them in a header, percent-encoded.
pub fn header_and_body<'a>(
    request: &'a Request<'_>,
    name: &str,
) -> Result<(Cow<'a, str>, &'a [u8]), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("the body must be raw bytes".into());
    };
    let header = request
        .headers()
        .get(name)
        .ok_or_else(|| format!("no {name} header"))?;
    let text = percent_decode(header.as_bytes())
        .decode_utf8()
        .map_err(|e| e.to_string())?;
    Ok((text, bytes))
}

/// The size and the modification time of a file, to tell if it changed.
#[derive(serde::Serialize)]
pub struct FileStamp {
    size: u64,
    modified: u64,
}

#[tauri::command(async)]
pub fn file_stamp(path: String) -> Option<FileStamp> {
    let meta = fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(FileStamp {
        size: meta.len(),
        modified: modified.as_millis() as u64,
    })
}

/// The path without symbolic links, or as it is where there is no file yet.
pub fn resolve(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

/// Writes into a temporary file beside the target, then renames it over the
/// target. So a failed write never leaves half a document. A symbolic link
/// stays one, and the file it leads to gets the bytes.
pub fn write_atomically(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let target = resolve(path);
    let temp = temporary_beside(&target);
    let result = write_and_rename(&temp, &target, bytes);
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

/// A name of its own for each write, because two can run at once.
fn temporary_beside(target: &Path) -> PathBuf {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    let name = target
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let count = NEXT.fetch_add(1, Ordering::Relaxed);
    target.with_file_name(format!(".{name}.{}-{count}.saving", std::process::id()))
}

fn write_and_rename(temp: &Path, target: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = fs::File::create(temp)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    if let Ok(meta) = fs::metadata(target) {
        fs::set_permissions(temp, meta.permissions())?;
    }
    fs::rename(temp, target)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A directory for one test, which goes with it.
    struct Scratch(PathBuf);

    impl Scratch {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("odr-{name}-{}", std::process::id()));
            fs::create_dir_all(&dir).unwrap();
            Self(dir)
        }

        fn names(&self) -> Vec<String> {
            let mut names: Vec<_> = fs::read_dir(&self.0)
                .unwrap()
                .map(|e| e.unwrap().file_name().into_string().unwrap())
                .collect();
            names.sort();
            names
        }
    }

    impl Drop for Scratch {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn writes_a_new_file_and_replaces_it() {
        let dir = Scratch::new("replace");
        let path = dir.0.join("a.odt");
        write_atomically(&path, b"one").unwrap();
        write_atomically(&path, b"two").unwrap();
        assert_eq!(fs::read(&path).unwrap(), b"two");
        assert_eq!(dir.names(), ["a.odt"]);
    }

    #[test]
    fn a_failed_write_leaves_nothing_behind() {
        let dir = Scratch::new("failed");
        // A directory cannot be replaced by a file.
        let path = dir.0.join("taken");
        fs::create_dir(&path).unwrap();
        assert!(write_atomically(&path, b"new").is_err());
        assert_eq!(dir.names(), ["taken"]);
    }

    #[test]
    fn two_writes_at_once_leave_one_whole_file() {
        let dir = Scratch::new("at-once");
        let path = dir.0.join("a.odt");
        std::thread::scope(|scope| {
            for byte in 0..8u8 {
                let path = &path;
                scope.spawn(move || write_atomically(path, &[byte; 100_000]));
            }
        });
        let bytes = fs::read(&path).unwrap();
        assert_eq!(bytes.len(), 100_000);
        assert!(bytes.iter().all(|b| *b == bytes[0]));
        assert_eq!(dir.names(), ["a.odt"]);
    }

    #[cfg(unix)]
    #[test]
    fn a_link_stays_and_its_file_gets_the_bytes() {
        let dir = Scratch::new("link");
        let (file, link) = (dir.0.join("file.odt"), dir.0.join("link.odt"));
        fs::write(&file, b"old").unwrap();
        std::os::unix::fs::symlink("file.odt", &link).unwrap();
        write_atomically(&link, b"new").unwrap();
        assert!(fs::symlink_metadata(&link).unwrap().is_symlink());
        assert_eq!(fs::read(&file).unwrap(), b"new");
        assert_eq!(dir.names(), ["file.odt", "link.odt"]);
    }

    #[cfg(unix)]
    #[test]
    fn the_permissions_stay() {
        use std::os::unix::fs::PermissionsExt;
        let dir = Scratch::new("mode");
        let path = dir.0.join("a.odt");
        fs::write(&path, b"old").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o640)).unwrap();
        write_atomically(&path, b"new").unwrap();
        let mode = fs::metadata(&path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o640);
    }
}
