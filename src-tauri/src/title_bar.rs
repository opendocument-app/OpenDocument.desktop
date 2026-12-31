//! The bar of the page is the title bar of a document window. On macOS the
//! system draws its buttons over it. On Windows and Linux the page has buttons
//! of its own, and the menu bar opens from one of them.

#[cfg(windows)]
mod keys;
#[cfg(windows)]
mod snap;

#[cfg(not(target_os = "macos"))]
use tauri::{menu::ContextMenu, LogicalPosition, Manager};
use tauri::{AppHandle, WebviewWindow};

/// What the page and a double click ask of the system, once at the start.
pub struct TitleBar {
    system: &'static str,
    left: Vec<String>,
    right: Vec<String>,
    #[cfg(target_os = "linux")]
    double_click: Option<String>,
}

impl TitleBar {
    #[cfg(target_os = "macos")]
    pub fn read() -> Self {
        Self {
            system: "macos",
            left: Vec::new(),
            right: Vec::new(),
        }
    }

    #[cfg(windows)]
    pub fn read() -> Self {
        Self {
            system: "windows",
            left: Vec::new(),
            right: ["minimize", "maximize", "close"].map(String::from).into(),
        }
    }

    /// The desktop says which buttons it has and on which side, such as
    /// `close:minimize,maximize`.
    #[cfg(target_os = "linux")]
    pub fn read() -> Self {
        use gtk::prelude::ObjectExt;
        let setting =
            |name: &str| gtk::Settings::default().and_then(|s| s.property::<Option<String>>(name));
        let layout = setting("gtk-decoration-layout")
            .filter(|l| l.contains("close"))
            .unwrap_or_else(|| ":minimize,maximize,close".into());
        let side = |names: &str| {
            names
                .split(',')
                .map(str::trim)
                .filter(|n| ["minimize", "maximize", "close"].contains(n))
                .map(String::from)
                .collect()
        };
        let (left, right) = layout.split_once(':').unwrap_or(("", &layout));
        Self {
            system: "linux",
            left: side(left),
            right: side(right),
            double_click: setting("gtk-titlebar-double-click"),
        }
    }

    /// Runs before the page, so its first paint has the right bar.
    pub fn script(&self) -> String {
        let about = serde_json::json!({
            "system": self.system, "left": self.left, "right": self.right,
        });
        format!("window.__TITLE_BAR__ = {about};")
    }
}

/// Catches the shortcuts of the menu, which a window without a menu bar does
/// not have. On Windows the web view would keep the keys to itself anyway.
pub fn attach(window: &WebviewWindow) {
    #[cfg(target_os = "linux")]
    {
        use gtk::gdk::{keys::Key, Keymap, ModifierType};
        use gtk::glib::Propagation;
        use gtk::prelude::WidgetExt;
        let own = window.clone();
        let _ = window.run_on_main_thread(move || {
            let Ok(gtk_window) = own.gtk_window() else {
                return;
            };
            gtk_window.connect_key_press_event(move |widget, event| {
                let held = |modifier| event.state().contains(modifier);
                let Some(key) = event.keyval().to_unicode() else {
                    return Propagation::Proceed;
                };
                let mut keys = vec![key];
                // As in a menu bar, a key of a Cyrillic or Greek layout counts
                // as what it is in the other layouts of the user.
                if !key.is_ascii() {
                    if let Some(map) = Keymap::for_display(&widget.display()) {
                        let all = map.entries_for_keycode(event.hardware_keycode().into());
                        let plain = all.into_iter().filter(|(at, _)| at.level() == 0);
                        keys.extend(plain.filter_map(|(_, key)| Key::from(key).to_unicode()));
                    }
                }
                let taken = keys.into_iter().any(|key| {
                    take_key(
                        &own,
                        key,
                        held(ModifierType::CONTROL_MASK),
                        held(ModifierType::SHIFT_MASK),
                        held(ModifierType::MOD1_MASK),
                    )
                });
                if taken {
                    Propagation::Stop
                } else {
                    Propagation::Proceed
                }
            });
        });
    }
    #[cfg(windows)]
    {
        let own = window.clone();
        let _ = window.with_webview(move |view| keys::listen(own, &view.controller()));
    }
    #[cfg(target_os = "macos")]
    let _ = window;
}

/// Does what the menu has for the key. False where it has nothing.
#[cfg(not(target_os = "macos"))]
fn take_key(window: &WebviewWindow, key: char, ctrl: bool, shift: bool, alt: bool) -> bool {
    let app = window.app_handle();
    let Some(id) = crate::menu::shortcut(app, key, ctrl, shift, alt) else {
        return false;
    };
    crate::menu::act(app, &id, Some(window.clone()));
    true
}

fn toggle_maximize(window: &WebviewWindow) -> tauri::Result<()> {
    if window.is_maximized()? {
        window.unmaximize()
    } else {
        window.maximize()
    }
}

/// A button of the bar, or a double click on its empty room, which does what
/// the user has set for a title bar.
#[tauri::command]
pub fn title_action(window: WebviewWindow, action: String) -> Result<(), String> {
    #[allow(unused_mut)]
    let mut action = action;
    #[cfg(target_os = "macos")]
    if action == "double-click" {
        use objc2_foundation::{ns_string, NSUserDefaults};
        action = NSUserDefaults::standardUserDefaults()
            .stringForKey(ns_string!("AppleActionOnDoubleClick"))
            .map(|a| a.to_string().to_lowercase())
            .unwrap_or_default();
    }
    #[cfg(target_os = "linux")]
    if action == "double-click" {
        let set = &window.state::<TitleBar>().double_click;
        action = set.clone().unwrap_or_default();
    }
    match action.as_str() {
        "minimize" => window.minimize(),
        "none" | "lower" | "menu" => Ok(()),
        _ => toggle_maximize(&window),
    }
    .map_err(|e| e.to_string())
}

/// Opens the menu bar as a menu, at a place in the window.
#[tauri::command]
pub fn show_menu(app: AppHandle, window: WebviewWindow, x: f64, y: f64) -> Result<(), String> {
    #[cfg(not(target_os = "macos"))]
    return crate::menu::bar(&app)
        .popup_at(window.as_ref().window(), LogicalPosition::new(x, y))
        .map_err(|e| e.to_string());
    #[cfg(target_os = "macos")]
    {
        let _ = (app, window, x, y);
        Ok(())
    }
}

/// Where the maximize button is, in logical pixels, or nowhere. Windows shows
/// its snap layouts over a place that says it is one.
#[tauri::command]
pub fn maximize_area(window: WebviewWindow, area: Option<[f64; 4]>) -> Result<(), String> {
    #[cfg(windows)]
    {
        let own = window.clone();
        window
            .run_on_main_thread(move || snap::place(&own, area))
            .map_err(|e| e.to_string())
    }
    #[cfg(not(windows))]
    {
        let _ = (window, area);
        Ok(())
    }
}
