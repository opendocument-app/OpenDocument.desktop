//! The snap layouts of Windows, over the maximize button of the page.
//!
//! The web view takes the mouse of the whole window, so a window without a
//! look lies over the button. It answers as the maximize button and passes on
//! what the mouse does there.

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
    HWND_TOP, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_HIDE, WINDOW_EX_STYLE, WM_NCCREATE, WM_NCDESTROY,
    WM_NCHITTEST, WM_NCLBUTTONDBLCLK, WM_NCLBUTTONDOWN, WM_NCLBUTTONUP, WM_NCMOUSELEAVE,
    WM_NCMOUSEMOVE, WNDCLASSEXW, WS_CHILD, WS_CLIPSIBLINGS,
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
        let above = FindWindowExW(Some(parent), None, BORDERS, PCWSTR::null()).unwrap_or(HWND_TOP);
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

unsafe extern "system" fn proc(own: HWND, message: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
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
