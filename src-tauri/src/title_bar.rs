//! The bar of the page is the title bar of a document window. On macOS the
//! system draws its buttons over it. On Windows and Linux the page has buttons
//! of its own, and the menu bar opens from one of them.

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

#[cfg(windows)]
mod keys {
    use tauri::WebviewWindow;
    use webview2_com::AcceleratorKeyPressedEventHandler;
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Controller, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN,
        COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetKeyState, VIRTUAL_KEY, VK_CONTROL, VK_MENU, VK_OEM_MINUS, VK_OEM_PLUS, VK_RMENU,
        VK_SHIFT,
    };

    pub fn listen(window: WebviewWindow, controller: &ICoreWebView2Controller) {
        let handler = AcceleratorKeyPressedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else {
                return Ok(());
            };
            let mut kind = COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN;
            let mut code = 0;
            unsafe {
                args.KeyEventKind(&mut kind)?;
                args.VirtualKey(&mut code)?;
            }
            let down = kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN
                || kind == COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN;
            let key = match VIRTUAL_KEY(code as u16) {
                VK_OEM_PLUS => '=',
                VK_OEM_MINUS => '-',
                // Letters and digits have the code of their sign.
                VIRTUAL_KEY(c @ (0x30..=0x39 | 0x41..=0x5A)) => c as u8 as char,
                _ => return Ok(()),
            };
            let held = |key: VIRTUAL_KEY| unsafe { GetKeyState(key.0 as i32) } < 0;
            let (ctrl, shift, alt) = (held(VK_CONTROL), held(VK_SHIFT), held(VK_MENU));
            // AltGr counts as Ctrl and Alt, but it types.
            let types = held(VK_RMENU);
            if down && !types && super::take_key(&window, key, ctrl, shift, alt) {
                unsafe { args.SetHandled(true)? };
            }
            Ok(())
        }));
        let _ = unsafe { controller.add_AcceleratorKeyPressed(&handler, &mut 0) };
    }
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
        return window
            .run_on_main_thread(move || snap::place(&own, area))
            .map_err(|e| e.to_string());
    }
    #[cfg(not(windows))]
    {
        let _ = (window, area);
        Ok(())
    }
}

/// The web view takes the mouse of the whole window, so a window without a
/// look lies over the button. It answers as the maximize button and passes on
/// what the mouse does there.
#[cfg(windows)]
mod snap {
    use tauri::{Emitter, WebviewWindow};
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::{HINSTANCE, HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        TrackMouseEvent, TME_LEAVE, TME_NONCLIENT, TRACKMOUSEEVENT,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, FindWindowExW, GetWindowLongPtrW, RegisterClassExW,
        SetWindowLongPtrW, SetWindowPos, ShowWindow, CREATESTRUCTW, GWLP_USERDATA, HTMAXBUTTON,
        HWND_TOP, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_HIDE, WINDOW_EX_STYLE, WM_NCCREATE,
        WM_NCDESTROY, WM_NCHITTEST, WM_NCLBUTTONDBLCLK, WM_NCLBUTTONDOWN, WM_NCLBUTTONUP,
        WM_NCMOUSELEAVE, WM_NCMOUSEMOVE, WNDCLASSEXW, WS_CHILD, WS_CLIPSIBLINGS,
    };

    const CLASS: PCWSTR = w!("ODR_MAXIMIZE_AREA");
    /// Tauri resizes the window with this one. It stays above, so the top
    /// edge over the button resizes too.
    const BORDERS: PCWSTR = w!("TAURI_DRAG_RESIZE_BORDERS");

    struct Data {
        window: WebviewWindow,
        /// What the page was told last: `hover`, `press` or nothing.
        look: &'static str,
    }

    impl Data {
        fn tell(&mut self, look: &'static str) {
            if self.look != look {
                self.look = look;
                let _ = self
                    .window
                    .emit_to(self.window.label(), "maximize-look", look);
            }
        }
    }

    pub fn place(window: &WebviewWindow, area: Option<[f64; 4]>) {
        let (Ok(parent), Ok(scale)) = (window.hwnd(), window.scale_factor()) else {
            return;
        };
        let own = unsafe { FindWindowExW(Some(parent), None, CLASS, PCWSTR::null()) }.ok();
        let Some(area) = area else {
            if let Some(own) = own {
                let _ = unsafe { ShowWindow(own, SW_HIDE) };
            }
            return;
        };
        let [x, y, width, height] = area.map(|v| (v * scale).round() as i32);
        let Some(own) = own.or_else(|| create(window, parent)) else {
            return;
        };
        unsafe {
            let above =
                FindWindowExW(Some(parent), None, BORDERS, PCWSTR::null()).unwrap_or(HWND_TOP);
            let flags = SWP_NOACTIVATE | SWP_SHOWWINDOW;
            let _ = SetWindowPos(own, Some(above), x, y, width, height, flags);
        }
    }

    fn create(window: &WebviewWindow, parent: HWND) -> Option<HWND> {
        unsafe {
            let instance = GetModuleHandleW(None).ok().map(|m| HINSTANCE(m.0));
            // Fails where another window has registered it, which is as good.
            RegisterClassExW(&WNDCLASSEXW {
                cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
                lpfnWndProc: Some(proc),
                hInstance: instance.unwrap_or_default(),
                lpszClassName: CLASS,
                ..Default::default()
            });
            let data = Box::into_raw(Box::new(Data {
                window: window.clone(),
                look: "",
            }));
            CreateWindowExW(
                WINDOW_EX_STYLE::default(),
                CLASS,
                PCWSTR::null(),
                WS_CHILD | WS_CLIPSIBLINGS,
                0,
                0,
                0,
                0,
                Some(parent),
                None,
                instance,
                Some(data as _),
            )
            .ok()
        }
    }

    unsafe extern "system" fn proc(
        own: HWND,
        message: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if message == WM_NCCREATE {
            let data = (*(lparam.0 as *const CREATESTRUCTW)).lpCreateParams;
            SetWindowLongPtrW(own, GWLP_USERDATA, data as _);
        }
        let data = GetWindowLongPtrW(own, GWLP_USERDATA) as *mut Data;
        if data.is_null() {
            return DefWindowProcW(own, message, wparam, lparam);
        }
        match message {
            WM_NCHITTEST => return LRESULT(HTMAXBUTTON as _),
            WM_NCMOUSEMOVE => {
                let _ = TrackMouseEvent(&mut TRACKMOUSEEVENT {
                    cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
                    dwFlags: TME_LEAVE | TME_NONCLIENT,
                    hwndTrack: own,
                    dwHoverTime: 0,
                });
                if (*data).look != "press" {
                    (*data).tell("hover");
                }
            }
            WM_NCMOUSELEAVE => (*data).tell(""),
            // The default draws a button of an old Windows here.
            WM_NCLBUTTONDOWN | WM_NCLBUTTONDBLCLK => {
                (*data).tell("press");
                return LRESULT(0);
            }
            WM_NCLBUTTONUP => {
                if (*data).look == "press" {
                    (*data).tell("hover");
                    let _ = super::toggle_maximize(&(*data).window);
                }
                return LRESULT(0);
            }
            WM_NCDESTROY => {
                SetWindowLongPtrW(own, GWLP_USERDATA, 0);
                drop(Box::from_raw(data));
            }
            _ => {}
        }
        DefWindowProcW(own, message, wparam, lparam)
    }
}
