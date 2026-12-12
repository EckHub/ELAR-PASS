use crate::vault::SharedVault;
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Manager, WebviewWindow};
use windows_sys::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    System::RemoteDesktop::{
        WTSRegisterSessionNotification, WTSUnRegisterSessionNotification, NOTIFY_FOR_THIS_SESSION,
    },
    UI::{
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{
            WM_NCDESTROY, WM_WTSSESSION_CHANGE, WTS_SESSION_LOCK, WTS_SESSION_UNLOCK,
        },
    },
};

struct Context {
    vault: SharedVault,
    app: AppHandle,
}

pub fn register(window: &WebviewWindow, vault: SharedVault) -> Result<(), &'static str> {
    let handle = window.hwnd().map_err(|_| "windowsMonitor")?.0 as HWND;
    let context = Box::into_raw(Box::new(Context {
        vault,
        app: window.app_handle().clone(),
    }));
    // Setup runs on the owning UI thread. The callback owns this allocation after registration.
    unsafe {
        if SetWindowSubclass(handle, Some(on_message), 1, context as usize) == 0 {
            drop(Box::from_raw(context));
            return Err("windowsMonitor");
        }
        if WTSRegisterSessionNotification(handle, NOTIFY_FOR_THIS_SESSION) == 0 {
            RemoveWindowSubclass(handle, Some(on_message), 1);
            drop(Box::from_raw(context));
            return Err("windowsMonitor");
        }
    }
    Ok(())
}

unsafe extern "system" fn on_message(
    hwnd: HWND,
    msg: u32,
    wp: WPARAM,
    lp: LPARAM,
    id: usize,
    data: usize,
) -> LRESULT {
    let context = &*(data as *const Context);
    if msg == WM_WTSSESSION_CHANGE && wp == WTS_SESSION_LOCK as usize {
        if context.vault.lock_on_windows.load(Ordering::Acquire) {
            context.vault.windows_locked.store(true, Ordering::Release);
            context
                .vault
                .windows_lock_pending
                .store(true, Ordering::Release);
            crate::desktop::announce_lock(&context.app);
        } else {
            crate::desktop::hide_quick(&context.app);
            crate::clear_clipboard(&context.app, true);
        }
    } else if msg == WM_WTSSESSION_CHANGE && wp == WTS_SESSION_UNLOCK as usize {
        context.vault.windows_locked.store(false, Ordering::Release);
    } else if msg == WM_NCDESTROY {
        WTSUnRegisterSessionNotification(hwnd);
        RemoveWindowSubclass(hwnd, Some(on_message), id);
        drop(Box::from_raw(data as *mut Context));
    }
    DefSubclassProc(hwnd, msg, wp, lp)
}
