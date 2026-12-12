#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod desktop;
mod public_web;
mod transfer;
mod vault;
#[cfg(windows)]
mod windows_clipboard;
#[cfg(windows)]
mod windows_lock;

use serde_json::Value;
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    time::{Duration, Instant},
};
use tauri::{Emitter, Manager, State, WebviewWindow, WindowEvent};
use vault::{Request, SharedVault, Store, Vault};

struct AppVault(Result<SharedVault, &'static str>);
#[cfg(windows)]
struct ClipboardClear(Mutex<Option<ClipboardJob>>);

#[cfg(windows)]
struct ClipboardJob {
    ticket: windows_clipboard::Ticket,
    copied: Instant,
    seconds: u16,
    clear_on_retry: bool,
}

#[cfg(windows)]
fn clipboard_cleanup_due(seconds: u16, elapsed: Duration, locked_or_retrying: bool) -> bool {
    locked_or_retrying || (seconds != 0 && elapsed >= Duration::from_secs(u64::from(seconds)))
}

#[cfg(not(windows))]
struct ClipboardClear;

pub(crate) fn clear_clipboard(app: &tauri::AppHandle, immediately: bool) {
    #[cfg(windows)]
    if let Ok(mut job) = app.state::<ClipboardClear>().0.lock() {
        if let Some(copied) = job.as_mut() {
            copied.clear_on_retry |= immediately;
            if clipboard_cleanup_due(
                copied.seconds,
                copied.copied.elapsed(),
                copied.clear_on_retry,
            ) && windows_clipboard::clear_if_unchanged(copied.ticket)
            {
                *job = None;
            }
        }
    }
}

#[tauri::command]
fn vault_copy(
    window: WebviewWindow,
    state: State<'_, AppVault>,
    token: String,
    text: String,
) -> Result<(), &'static str> {
    let text = zeroize::Zeroizing::new(text);
    if !matches!(window.label(), "main" | "quick-find") {
        return Err("locked");
    }
    let vault = state.0.as_ref().map_err(|error| *error)?;
    let mut store = vault.store()?;
    store.execute(
        Request::Touch {
            token: token.clone(),
        },
        &vault.windows_locked,
    )?;
    if vault.blocked_by_windows() {
        return Err("locked");
    }
    #[cfg(windows)]
    {
        let seconds = store.clipboard_seconds(&token)?;
        let clipboard = window.state::<ClipboardClear>();
        let mut job = clipboard.0.lock().map_err(|_| "clipboard")?;
        if vault.blocked_by_windows() {
            return Err("locked");
        }
        let ticket =
            windows_clipboard::copy(window.hwnd().map_err(|_| "clipboard")?.0 as _, &text)?;
        *job = Some(ClipboardJob {
            ticket,
            copied: Instant::now(),
            seconds,
            clear_on_retry: false,
        });
        return Ok(());
    }
    #[cfg(not(windows))]
    Err("clipboard")
}

fn allows_vault_request(label: &str, request: &Request) -> bool {
    match label {
        "main" => !matches!(
            request,
            Request::Current | Request::QuickAddContext | Request::QuickCreate { .. }
        ),
        "quick-find" => matches!(
            request,
            Request::Current | Request::Touch { .. } | Request::Lock
        ),
        "quick-add" => matches!(
            request,
            Request::QuickAddContext
                | Request::QuickCreate { .. }
                | Request::Touch { .. }
                | Request::Lock
        ),
        _ => false,
    }
}

#[cfg(test)]
#[test]
fn quick_windows_are_authorized_only_for_their_own_actions() {
    let append = Request::QuickCreate {
        token: String::new(),
        revision: 0,
        account: Value::Null,
    };
    let save = Request::Save {
        token: String::new(),
        revision: 0,
        state: Value::Null,
    };
    assert!(allows_vault_request("quick-add", &Request::QuickAddContext));
    assert!(allows_vault_request("quick-add", &append));
    assert!(!allows_vault_request("quick-add", &Request::Current));
    assert!(allows_vault_request("quick-find", &Request::Current));
    assert!(!allows_vault_request("quick-find", &save));
    assert!(!allows_vault_request("quick-find", &append));
    assert!(!allows_vault_request("main", &append));
    assert!(!allows_vault_request("external", &Request::Lock));
}

#[cfg(all(windows, test))]
#[test]
fn clipboard_lock_cleanup_survives_disabled_timer_and_a_busy_clipboard() {
    assert!(!clipboard_cleanup_due(0, Duration::from_secs(120), false));
    assert!(clipboard_cleanup_due(0, Duration::ZERO, true));
    assert!(!clipboard_cleanup_due(15, Duration::from_secs(14), false));
    assert!(clipboard_cleanup_due(15, Duration::from_secs(15), false));
}

#[tauri::command]
async fn vault_request(
    window: WebviewWindow,
    state: State<'_, AppVault>,
    request: Request,
) -> Result<Value, &'static str> {
    if !allows_vault_request(window.label(), &request) {
        return Err("locked");
    }
    let vault = state.0.clone()?;
    let manual_lock = matches!(&request, Request::Lock);
    let stages_recovery = matches!(
        &request,
        Request::RotateRecovery { .. } | Request::Recover { .. }
    );
    let replaces_session = matches!(
        &request,
        Request::ChangePassword { .. } | Request::Confirm { .. } | Request::Restore { .. }
    );
    let update = replaces_session
        || matches!(
            &request,
            Request::Save { .. } | Request::Settings { .. } | Request::QuickCreate { .. }
        );
    let backup_status = matches!(&request, Request::Backup { .. } | Request::Settings { .. });
    #[cfg(windows)]
    let clipboard_settings = matches!(&request, Request::Settings { .. });
    #[cfg(windows)]
    let app = window.app_handle().clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let status = matches!(&request, Request::Status);
        let mut store = vault.store()?;
        let mut result = store.execute(request, &vault.windows_locked);
        #[cfg(windows)]
        if clipboard_settings {
            if let Some(seconds) = result
                .as_ref()
                .ok()
                .and_then(|value| value["settings"]["clipboardSeconds"].as_u64())
            {
                if let Ok(mut job) = app.state::<ClipboardClear>().0.lock() {
                    if let Some(job) = job.as_mut() {
                        job.seconds = seconds as u16;
                    }
                }
            }
        }
        vault
            .lock_on_windows
            .store(store.lock_on_windows(), Ordering::Release);
        if vault.blocked_by_windows() && !status {
            store.lock();
            if let Ok(value) = result.as_mut() {
                vault::wipe_json(value);
            }
            return Err("locked");
        }
        result
    })
    .await
    .map_err(|_| "unavailable")?;
    if result.is_ok() {
        if manual_lock {
            desktop::announce_lock(window.app_handle());
        }
        if replaces_session || stages_recovery {
            desktop::hide_quick(window.app_handle());
            clear_clipboard(window.app_handle(), true);
        }
        if update {
            let _ = window.app_handle().emit("vault-updated", window.label());
        }
    }
    if backup_status {
        let _ = window.app_handle().emit("vault-backup-changed", ());
    }
    result
}

fn main() {
    #[cfg(windows)]
    let clipboard = ClipboardClear(Mutex::new(None));
    #[cfg(not(windows))]
    let clipboard = ClipboardClear;
    tauri::Builder::default()
        .manage(clipboard)
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(desktop::shortcut_plugin())
        .invoke_handler(tauri::generate_handler![
            vault_request,
            vault_copy,
            desktop::desktop_action,
            public_web::check_release,
            transfer::preview_import
        ])
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .setup(|app| {
            let initialize = || -> Result<SharedVault, &'static str> {
                let path = app.path().app_local_data_dir().map_err(|_| "disk")?;
                let vault = Arc::new(Vault {
                    inner: Mutex::new(Store::new(&path)?),
                    windows_locked: AtomicBool::new(false),
                    windows_lock_pending: AtomicBool::new(false),
                    lock_on_windows: AtomicBool::new(true),
                });
                #[cfg(windows)]
                windows_lock::register(
                    &app.get_webview_window("main").ok_or("windowsMonitor")?,
                    vault.clone(),
                )?;
                let worker = vault.clone();
                let handle = app.handle().clone();
                std::thread::spawn(move || loop {
                    std::thread::sleep(Duration::from_secs(1));
                    let (expired, backup_changed) =
                        worker.try_store().map_or((false, false), |mut store| {
                            let expired = store.take_automatic_lock_notice();
                            let backup_changed = !worker.windows_locked.load(Ordering::Acquire)
                                && store.auto_backup();
                            (expired, backup_changed)
                        });
                    if expired {
                        desktop::announce_lock(&handle);
                    }
                    clear_clipboard(&handle, false);
                    if backup_changed {
                        let _ = handle.emit("vault-backup-changed", ());
                    }
                });
                Ok(vault)
            };
            app.manage(AppVault(initialize()));
            desktop::init(app.handle())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to start ELAR PASS");
}
