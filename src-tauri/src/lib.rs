//! The shell around the frontend: windows, menus, file access and printing.
//!
//! The frontend runs the core and owns the document. This side reads and
//! writes the files, routes the files that the operating system opens to a
//! window, and shows the print window.
//!
//! A window may call only the commands that `permissions/` gives its kind.

mod checkpoints;
mod document_windows;
mod files;
mod menu;
mod print;
mod smoke;
mod title_bar;

use std::path::{Path, PathBuf};

use tauri::Manager;
use tauri_plugin_window_state::StateFlags;

use crate::document_windows::{close_all_windows, route_paths, DocumentWindows};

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
                    document_windows::bring_up(&w);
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
                .with_filter(|label| label == document_windows::FIRST)
                // A state of an older version would bring the title bar back.
                .with_state_flags(StateFlags::all() - StateFlags::DECORATIONS)
                .build(),
        )
        .manage(DocumentWindows::default())
        .manage(print::PrintJobs::default())
        .manage(checkpoints::Checkpoints::default())
        .setup(|app| {
            let cwd = std::env::current_dir().unwrap_or_default();
            let args: Vec<String> = std::env::args().collect();
            let paths = paths_from_args(&args, &cwd);
            app.state::<DocumentWindows>()
                .queue(document_windows::FIRST, paths);
            app.manage(title_bar::TitleBar::read());
            menu::install(app.handle())?;
            document_windows::build_document_window(
                app.handle(),
                document_windows::FIRST.into(),
                None,
            )?;
            Ok(())
        })
        .on_window_event(|window, event| {
            let label = window.label();
            match event {
                tauri::WindowEvent::Focused(true) if !print::is_print_window(label) => {
                    window.state::<DocumentWindows>().set_front(label);
                }
                tauri::WindowEvent::Destroyed => {
                    window.state::<DocumentWindows>().forget_window(label);
                    window.state::<print::PrintJobs>().forget_window(label);
                    window
                        .state::<checkpoints::Checkpoints>()
                        .forget_window(label);
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            files::read_file,
            files::write_file,
            files::file_stamp,
            document_windows::take_arrivals,
            document_windows::open_window,
            document_windows::tell_open,
            document_windows::find_open,
            document_windows::where_open,
            print::start_print,
            print::take_print,
            menu::set_menu_check,
            title_bar::title_action,
            title_bar::show_menu,
            title_bar::maximize_area,
            smoke::smoke_path,
            smoke::smoke_report,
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
