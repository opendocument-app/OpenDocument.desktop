//! The keys of the web view on Windows, for the shortcuts of the menu.

use tauri::WebviewWindow;
use webview2_com::AcceleratorKeyPressedEventHandler;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Controller, COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN,
    COREWEBVIEW2_KEY_EVENT_KIND_SYSTEM_KEY_DOWN,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetKeyState, VIRTUAL_KEY, VK_CONTROL, VK_MENU, VK_OEM_MINUS, VK_OEM_PLUS, VK_RMENU, VK_SHIFT,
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
