use crate::{
    public_web,
    vault::{disk, Request},
    AppVault,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    str::FromStr,
    sync::Mutex,
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use tauri_plugin_autostart::ManagerExt as AutoStartExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_opener::OpenerExt;

const SUPPORTED_LOCALES: [&str; 11] = [
    "tr", "en", "ru", "ko", "zh-CN", "zh-TW", "es", "pt-BR", "de", "ja", "fr",
];

fn backup_picker_directory(status: &Value, documents: Option<&Path>) -> Option<PathBuf> {
    [
        status["backupSelected"].as_str(),
        status["backupDefault"].as_str(),
    ]
    .into_iter()
    .flatten()
    .map(Path::new)
    .chain(documents)
    .find(|path| {
        disk::safe_user_path(path)
            && fs::symlink_metadata(path)
                .is_ok_and(|metadata| metadata.is_dir() && disk::plain_entry(&metadata))
    })
    .map(Path::to_path_buf)
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct DesktopPrefs {
    pub locale: String,
    pub theme: String,
    pub recommendations: bool,
    pub shortcuts: bool,
    pub add_key: String,
    pub find_key: String,
    pub open_key: String,
    pub add_enabled: Option<bool>,
    pub find_enabled: Option<bool>,
    pub open_enabled: Option<bool>,
}

impl Default for DesktopPrefs {
    fn default() -> Self {
        Self {
            locale: "tr".into(),
            theme: "blueViolet".into(),
            recommendations: true,
            shortcuts: true,
            add_key: "Ctrl+Alt+A".into(),
            find_key: "Ctrl+Alt+F".into(),
            open_key: "Ctrl+Alt+P".into(),
            add_enabled: None,
            find_enabled: None,
            open_enabled: None,
        }
    }
}

impl DesktopPrefs {
    fn bindings(&self) -> Result<Vec<(Shortcut, &'static str)>, &'static str> {
        if !matches!(self.locale.as_str(), "tr" | "en") {
            return Err("settings");
        }
        let mut seen = HashSet::new();
        [
            (&self.add_key, "quick-add", self.add_enabled),
            (&self.find_key, "quick-find", self.find_enabled),
            (&self.open_key, "main", self.open_enabled),
        ]
        .into_iter()
        .filter(|(_, _, enabled)| enabled.unwrap_or(self.shortcuts))
        .map(|(shortcut, action, _)| {
            let shortcut = Shortcut::from_str(shortcut.trim()).map_err(|_| "shortcutConflict")?;
            let safe = shortcut
                .mods
                .intersection(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SHIFT);
            if safe.bits().count_ones() < 2 || !seen.insert(shortcut.id()) {
                return Err("shortcutConflict");
            }
            Ok((shortcut, action))
        })
        .collect()
    }
}

struct Runtime {
    prefs: DesktopPrefs,
    shortcuts: Vec<(Shortcut, &'static str)>,
    conflict: bool,
}

pub struct Desktop {
    path: PathBuf,
    runtime: Mutex<Runtime>,
    /// Serializes preference writes without blocking shortcut callbacks.
    updates: Mutex<()>,
}

pub fn quick_label(label: &str) -> bool {
    matches!(label, "quick-add" | "quick-find")
}

fn current(app: &AppHandle) -> Result<Value, &'static str> {
    let state = app.state::<AppVault>();
    let vault = state.0.as_ref().map_err(|err| *err)?;
    let mut store = vault.store()?;
    store.execute(Request::Current, &vault.windows_locked)
}

fn is_open(app: &AppHandle) -> bool {
    let state = app.state::<AppVault>();
    let Ok(vault) = &state.0 else {
        return false;
    };
    if vault.blocked_by_windows() {
        return false;
    }
    vault
        .try_store()
        .is_some_and(|mut store| store.available_for_quick(&vault.windows_locked))
}

pub fn hide_quick(app: &AppHandle) {
    for label in ["quick-add", "quick-find"] {
        if let Some(window) = app.get_webview_window(label) {
            let _ = window.hide();
            let _ = window.close();
        }
    }
}

pub fn announce_lock(app: &AppHandle) {
    let _ = app.emit("vault-locked", ());
    hide_quick(app);
    crate::clear_clipboard(app, true);
}

fn expose(app: &AppHandle, label: &'static str) {
    if label == "main" || !is_open(app) {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || expose_quick(&app, label));
}

fn expose_quick(app: &AppHandle, label: &'static str) {
    if !is_open(app) {
        return;
    }
    let window = match app.get_webview_window(label) {
        Some(window) => Ok(window),
        None => WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
            .title("ELAR PASS")
            .inner_size(380., if label == "quick-add" { 460. } else { 360. })
            .min_inner_size(300., 240.)
            .visible(false)
            .center()
            .build(),
    };
    if let Ok(window) = window {
        if is_open(app) {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        } else {
            let _ = window.close();
        }
    }
}

fn lock(app: &AppHandle) {
    if let Ok(vault) = &app.state::<AppVault>().0 {
        if let Ok(mut store) = vault.store() {
            store.lock();
        }
    }
    announce_lock(app);
}

fn menu(app: &AppHandle, locale: &str) -> tauri::Result<Menu<tauri::Wry>> {
    let strings = match locale {
        "tr" => [
            "ELAR PASS’ı aç",
            "Hızlı kayıt",
            "Hızlı arama",
            "Kasayı kilitle",
            "Çıkış",
        ],
        "ru" => [
            "Открыть ELAR PASS",
            "Быстрое добавление",
            "Быстрый поиск",
            "Запереть хранилище",
            "Выход",
        ],
        "ko" => [
            "ELAR PASS 열기",
            "빠른 추가",
            "빠른 검색",
            "금고 잠그기",
            "종료",
        ],
        "zh-CN" => [
            "打开 ELAR PASS",
            "快速添加",
            "快速搜索",
            "锁定保险库",
            "退出",
        ],
        "zh-TW" => [
            "開啟 ELAR PASS",
            "快速新增",
            "快速搜尋",
            "鎖定保險庫",
            "結束",
        ],
        "es" => [
            "Abrir ELAR PASS",
            "Añadir rápido",
            "Búsqueda rápida",
            "Bloquear bóveda",
            "Salir",
        ],
        "pt-BR" => [
            "Abrir ELAR PASS",
            "Adicionar rapidamente",
            "Busca rápida",
            "Bloquear cofre",
            "Sair",
        ],
        "de" => [
            "ELAR PASS öffnen",
            "Schnell hinzufügen",
            "Schnellsuche",
            "Tresor sperren",
            "Beenden",
        ],
        "ja" => [
            "ELAR PASS を開く",
            "すばやく追加",
            "クイック検索",
            "保管庫をロック",
            "終了",
        ],
        "fr" => [
            "Ouvrir ELAR PASS",
            "Ajout rapide",
            "Recherche rapide",
            "Verrouiller le coffre",
            "Quitter",
        ],
        _ => [
            "Open ELAR PASS",
            "Quick add",
            "Quick search",
            "Lock vault",
            "Quit",
        ],
    };
    let ids = ["main", "quick-add", "quick-find", "lock", "quit"];
    let entries = ids
        .into_iter()
        .zip(strings)
        .map(|(id, text)| MenuItem::with_id(app, id, text, true, None::<&str>))
        .collect::<tauri::Result<Vec<_>>>()?;
    let references = entries
        .iter()
        .map(|item| item as &dyn tauri::menu::IsMenuItem<tauri::Wry>)
        .collect::<Vec<_>>();
    Menu::with_items(app, &references)
}

fn rebind(
    app: &AppHandle,
    desktop: &Desktop,
    mut prefs: DesktopPrefs,
    persist: bool,
) -> Result<(), &'static str> {
    let _update = desktop.updates.lock().map_err(|_| "unavailable")?;
    let previous = {
        let runtime = desktop.runtime.lock().map_err(|_| "unavailable")?;
        if persist {
            prefs.locale.clone_from(&runtime.prefs.locale);
            prefs.theme.clone_from(&runtime.prefs.theme);
            prefs.recommendations = runtime.prefs.recommendations;
        }
        runtime.shortcuts.clone()
    };
    let next = prefs.bindings()?;
    let hotkeys = app.global_shortcut();
    let mut added = Vec::new();
    for (shortcut, _) in &next {
        if previous.iter().any(|(old, _)| old == shortcut) {
            continue;
        }
        if hotkeys.register(*shortcut).is_err() {
            for registered in added {
                let _ = hotkeys.unregister(registered);
            }
            return Err("shortcutConflict");
        }
        added.push(*shortcut);
    }
    if persist
        && serde_json::to_vec(&prefs)
            .map_err(|_| "settings")
            .and_then(|bytes| disk::write_bytes(&desktop.path, &bytes))
            .is_err()
    {
        for registered in added {
            let _ = hotkeys.unregister(registered);
        }
        return Err("disk");
    }
    let mut removed_failed = false;
    for (shortcut, _) in previous {
        if !next.iter().any(|(candidate, _)| candidate == &shortcut) {
            removed_failed |= hotkeys.unregister(shortcut).is_err();
        }
    }
    let locale = prefs.locale.clone();
    *desktop.runtime.lock().map_err(|_| "unavailable")? = Runtime {
        prefs,
        shortcuts: next,
        conflict: removed_failed,
    };
    if let Some(tray) = app.tray_by_id("elar-pass") {
        if let Ok(menu) = menu(app, &locale) {
            let _ = tray.set_menu(Some(menu));
        }
    }
    Ok(())
}

pub fn init(app: &AppHandle) -> tauri::Result<()> {
    let path = app
        .path()
        .app_local_data_dir()?
        .join("desktop-settings.json");
    let prefs: DesktopPrefs = fs::read(&path)
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
        .unwrap_or_default();
    let tray = TrayIconBuilder::with_id("elar-pass")
        .menu(&menu(app, &prefs.locale)?)
        .tooltip("ELAR PASS")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "main" => expose(app, "main"),
            "quick-add" => expose(app, "quick-add"),
            "quick-find" => expose(app, "quick-find"),
            "lock" => lock(app),
            "quit" => {
                lock(app);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::DoubleClick {
                    button: MouseButton::Left,
                    ..
                }
            ) {
                expose(tray.app_handle(), "main");
            }
        });
    let tray = if let Some(icon) = app.default_window_icon() {
        tray.icon(icon.clone())
    } else {
        tray
    };
    tray.build(app)?;
    app.manage(Desktop {
        path,
        runtime: Mutex::new(Runtime {
            prefs: prefs.clone(),
            shortcuts: Vec::new(),
            conflict: false,
        }),
        updates: Mutex::new(()),
    });
    let app = app.clone();
    std::thread::spawn(move || {
        let state = app.state::<Desktop>();
        if rebind(&app, &state, prefs, false).is_err() {
            if let Ok(mut runtime) = state.runtime.lock() {
                runtime.conflict = true;
            }
        }
    });
    Ok(())
}

pub fn shortcut_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
            if event.state() != ShortcutState::Pressed {
                return;
            }
            let Some(state) = app.try_state::<Desktop>() else {
                return;
            };
            let action = state.runtime.lock().ok().and_then(|runtime| {
                runtime
                    .shortcuts
                    .iter()
                    .find(|(registered, _)| registered == shortcut)
                    .map(|(_, action)| *action)
            });
            if let Some(action) = action {
                expose(app, action);
            }
        })
        .build()
}

#[tauri::command]
pub async fn desktop_action(
    app: AppHandle,
    window: WebviewWindow,
    action: String,
    prefs: Option<DesktopPrefs>,
    enabled: Option<bool>,
    locale: Option<String>,
    theme: Option<String>,
    address: Option<String>,
    account_id: Option<String>,
) -> Result<Value, &'static str> {
    let label = window.label().to_owned();
    if action == "closeQuick" && quick_label(&label) {
        window.close().map_err(|_| "unavailable")?;
        return Ok(Value::Null);
    }
    if label != "main"
        && !(quick_label(&label) && action == "status")
        && !(label == "quick-find" && action == "viewAccount")
    {
        return Err("locked");
    }
    tauri::async_runtime::spawn_blocking(move || {
        if !matches!(
            action.as_str(),
            "status"
                | "locale"
                | "theme"
                | "pickBackup"
                | "productLinks"
                | "openLink"
                | "viewAccount"
        ) {
            let vault = app.state::<AppVault>();
            let vault = vault.0.as_ref().map_err(|error| *error)?;
            if !vault.store()?.available_for_quick(&vault.windows_locked) {
                return Err("locked");
            }
        }
        let state: State<'_, Desktop> = app.state();
        match action.as_str() {
            "status" => {
                let runtime = state.runtime.lock().map_err(|_| "unavailable")?;
                Ok(json!({"prefs":runtime.prefs,"conflict":runtime.conflict,
                    "autostart":app.autolaunch().is_enabled().ok()}))
            }
            "locale" | "theme" | "recommendations" => {
                let _update = state.updates.lock().map_err(|_| "unavailable")?;
                let mut runtime = state.runtime.lock().map_err(|_| "unavailable")?;
                let mut prefs = runtime.prefs.clone();
                match action.as_str() {
                    "locale" => {
                        prefs.locale = locale
                            .filter(|value| SUPPORTED_LOCALES.contains(&value.as_str()))
                            .ok_or("settings")?
                    }
                    "theme" => {
                        prefs.theme = theme
                            .filter(|value| {
                                matches!(value.as_str(), "blueViolet" | "dark" | "amoled")
                            })
                            .ok_or("settings")?
                    }
                    _ => prefs.recommendations = enabled.ok_or("settings")?,
                }
                disk::write_bytes(
                    &state.path,
                    &serde_json::to_vec(&prefs).map_err(|_| "settings")?,
                )?;
                runtime.prefs = prefs.clone();
                drop(runtime);
                let _ = app.emit("desktop-preferences", &prefs);
                if action == "locale" {
                    if let (Some(tray), Ok(menu)) =
                        (app.tray_by_id("elar-pass"), menu(&app, &prefs.locale))
                    {
                        let _ = tray.set_menu(Some(menu));
                    }
                }
                Ok(Value::Null)
            }
            "preferences" => {
                rebind(&app, &state, prefs.ok_or("settings")?, true)?;
                Ok(Value::Null)
            }
            "favicon" => Ok(json!(public_web::favicon(
                address.as_deref().ok_or("favicon")?
            )?)),
            "productLinks" => Ok(public_web::links()),
            "openLink" => {
                let url = public_web::public_address(address.as_deref().ok_or("unavailable")?)
                    .ok_or("unavailable")?;
                if !public_web::allowed_link(&url) {
                    let session = current(&app)?;
                    let declared =
                        session["state"]["platforms"]
                            .as_array()
                            .is_some_and(|platforms| {
                                platforms
                                    .iter()
                                    .any(|item| item["site"].as_str() == Some(url.as_str()))
                            });
                    if !declared && !crate::vault::catalog_has_site(url.as_str()) {
                        return Err("unavailable");
                    }
                }
                app.opener()
                    .open_url(url.as_str(), None::<&str>)
                    .map_err(|_| "unavailable")?;
                Ok(Value::Null)
            }
            "viewAccount" if label == "quick-find" => {
                let session = current(&app)?;
                if let Some(id) = account_id {
                    let exists = session["state"]["accounts"]
                        .as_array()
                        .is_some_and(|accounts| {
                            accounts
                                .iter()
                                .any(|account| account["id"].as_str() == Some(id.as_str()))
                        });
                    if !exists {
                        return Err("invalidData");
                    }
                    let target = app.get_webview_window("main").ok_or("unavailable")?;
                    target
                        .emit_to(
                            tauri::EventTarget::webview_window("main"),
                            "vault-show-account",
                            id,
                        )
                        .map_err(|_| "unavailable")?;
                }
                expose(&app, "main");
                window.close().map_err(|_| "unavailable")?;
                Ok(Value::Null)
            }
            "autostart" => {
                let toggle = app.autolaunch();
                if enabled.ok_or("settings")? {
                    toggle.enable()
                } else {
                    toggle.disable()
                }
                .map_err(|_| "autostart")?;
                Ok(Value::Null)
            }
            "pickBackup" => {
                let vault = app.state::<AppVault>();
                let status = vault
                    .0
                    .as_ref()
                    .ok()
                    .and_then(|vault| {
                        vault
                            .store()
                            .ok()?
                            .execute(Request::Status, &vault.windows_locked)
                            .ok()
                    })
                    .unwrap_or(Value::Null);
                let documents = app.path().document_dir().ok();
                let picker = app
                    .dialog()
                    .file()
                    .set_parent(&window)
                    .add_filter("ELAR PASS", &["elarbackup", "elarvault"]);
                let picker = match backup_picker_directory(&status, documents.as_deref()) {
                    Some(directory) => picker.set_directory(directory),
                    None => picker,
                };
                let path = picker.blocking_pick_file();
                Ok(json!(path.and_then(|path| path.into_path().ok())))
            }
            "pickFolder" | "pickImport" | "saveExport" => {
                let picker = app.dialog().file();
                let path = match action.as_str() {
                    "pickFolder" => picker.blocking_pick_folder(),
                    "pickImport" => picker
                        .add_filter("CSV / Bitwarden JSON", &["csv", "json"])
                        .blocking_pick_file(),
                    _ => picker
                        .add_filter("ELAR PASS", &["elarbackup"])
                        .set_file_name("ELAR-PASS.elarbackup")
                        .blocking_save_file(),
                };
                Ok(json!(path.and_then(|path| path.into_path().ok())))
            }
            "openBackup" => {
                let vault = app.state::<AppVault>();
                let vault = vault.0.as_ref().map_err(|err| *err)?;
                let status = vault
                    .store()?
                    .execute(Request::Status, &vault.windows_locked)?;
                if status["unlocked"] != true {
                    return Err("locked");
                }
                let path = PathBuf::from(status["backupSelected"].as_str().ok_or("backupDisk")?);
                if !disk::safe_user_path(&path) {
                    return Err("backupDisk");
                }
                fs::create_dir_all(&path).map_err(|_| "backupDisk")?;
                app.opener()
                    .open_path(path.to_string_lossy(), None::<&str>)
                    .map_err(|_| "backupDisk")?;
                Ok(Value::Null)
            }
            _ => Err("unavailable"),
        }
    })
    .await
    .map_err(|_| "unavailable")?
}

#[cfg(test)]
#[test]
fn backup_picker_prefers_existing_local_directories_in_order() {
    let temp = tempfile::tempdir().unwrap();
    let configured = temp.path().join("configured");
    let default = temp.path().join("backups");
    let documents = temp.path().join("documents");
    let status = json!({ "backupSelected": configured, "backupDefault": default });
    for directory in [&configured, &default, &documents] {
        fs::create_dir(directory).unwrap();
    }
    assert_eq!(
        backup_picker_directory(&status, Some(&documents)),
        Some(configured.clone())
    );
    fs::remove_dir(&configured).unwrap();
    fs::write(&configured, b"file, not a directory").unwrap();
    assert_eq!(
        backup_picker_directory(&status, Some(&documents)),
        Some(default.clone())
    );
    fs::remove_dir(&default).unwrap();
    assert_eq!(
        backup_picker_directory(&status, Some(&documents)),
        Some(documents)
    );
    assert_eq!(backup_picker_directory(&status, None), None);
}

#[cfg(test)]
#[test]
fn hotkeys_reject_duplicates_and_unmodified_keys() {
    let valid = DesktopPrefs::default();
    assert_eq!(valid.bindings().unwrap().len(), 3);
    let duplicate = DesktopPrefs {
        find_key: valid.add_key.clone(),
        ..valid.clone()
    };
    assert!(duplicate.bindings().is_err());
    let bare = DesktopPrefs {
        open_key: "P".into(),
        ..valid
    };
    assert!(bare.bindings().is_err());
}

#[cfg(test)]
#[test]
fn individual_hotkeys_inherit_legacy_state_and_can_be_reenabled_separately() {
    let mut prefs: DesktopPrefs = serde_json::from_value(json!({"shortcuts": false})).unwrap();
    assert!(prefs.bindings().unwrap().is_empty());
    prefs.find_enabled = Some(true);
    assert_eq!(
        prefs
            .bindings()
            .unwrap()
            .iter()
            .map(|item| item.1)
            .collect::<Vec<_>>(),
        ["quick-find"]
    );
    prefs.add_enabled = Some(true);
    prefs.add_key = prefs.find_key.clone();
    assert_eq!(prefs.bindings().err(), Some("shortcutConflict"));
    prefs.find_enabled = Some(false);
    assert_eq!(prefs.bindings().unwrap()[0].1, "quick-add");
}
