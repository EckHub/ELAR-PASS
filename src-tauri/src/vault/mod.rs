mod crypto;
pub(crate) mod disk;
#[cfg(test)]
mod tests;

use base64::{engine::general_purpose::STANDARD, Engine};
use crypto::{token, Envelope, Key, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    fs::File,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, MutexGuard, OnceLock,
    },
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use zeroize::{Zeroize, Zeroizing};

#[derive(Clone, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    lock_minutes: u16,
    auto_backup: bool,
    backup_directory: String,
    backup_keep: usize,
    backup_interval_minutes: u16,
    backup_reminder: bool,
    privacy: bool,
    lock_on_windows: bool,
    clipboard_seconds: u16,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            lock_minutes: 15,
            auto_backup: false,
            backup_directory: String::new(),
            backup_keep: 5,
            backup_interval_minutes: 60,
            backup_reminder: false,
            privacy: false,
            lock_on_windows: true,
            clipboard_seconds: 30,
        }
    }
}

impl Settings {
    fn validate(&self) -> Result<()> {
        if self.lock_minutes > 240
            || !matches!(self.clipboard_seconds, 0 | 15 | 30 | 60 | 120)
            || !(1..=100).contains(&self.backup_keep)
            || !(15..=10080).contains(&self.backup_interval_minutes)
            || self.backup_directory.contains('\0')
            || self.backup_directory.len() > 1024
            || (!self.backup_directory.is_empty()
                && !Path::new(&self.backup_directory).is_absolute())
        {
            return Err("settings");
        }
        Ok(())
    }
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Data {
    state: Value,
    settings: Settings,
}

pub(crate) fn wipe_json(value: &mut Value) {
    match value {
        Value::String(value) => value.zeroize(),
        Value::Array(values) => values.iter_mut().for_each(wipe_json),
        Value::Object(values) => {
            for (mut name, mut value) in std::mem::take(values) {
                name.zeroize();
                wipe_json(&mut value);
            }
        }
        _ => {}
    }
}

impl Drop for Data {
    fn drop(&mut self) {
        wipe_json(&mut self.state);
    }
}

fn decode(envelope: &Envelope, key: &Key) -> Result<Data> {
    let bytes = envelope.plaintext(key)?;
    let data: Data = serde_json::from_slice(&bytes).map_err(|_| "invalidData")?;
    validate_state(&data.state)?;
    data.settings.validate()?;
    Ok(data)
}

fn encode(data: &Data) -> Result<Zeroizing<Vec<u8>>> {
    serde_json::to_vec(data)
        .map(Zeroizing::new)
        .map_err(|_| "invalidData")
}

fn platform_directory() -> &'static std::collections::BTreeMap<&'static str, Vec<[&'static str; 3]>>
{
    static CATALOG: OnceLock<std::collections::BTreeMap<&str, Vec<[&str; 3]>>> = OnceLock::new();
    CATALOG.get_or_init(|| {
        serde_json::from_str(include_str!("../../../src/data/platform-catalog.json"))
            .expect("the bundled platform directory is valid")
    })
}

pub(crate) fn catalog_has_site(url: &str) -> bool {
    platform_directory()
        .values()
        .flatten()
        .any(|row| row[2] == url)
}

fn valid_platform_icon(icon: &Value) -> bool {
    match icon["kind"].as_str() {
        Some("preset") => {
            matches!(
                icon["name"].as_str(),
                Some(
                    "website"
                        | "game"
                        | "mail"
                        | "screen"
                        | "shopping"
                        | "cloud"
                        | "code"
                        | "wallet"
                        | "music"
                        | "shield"
                        | "people"
                        | "folder"
                )
            ) && matches!(
                icon["color"].as_str(),
                Some(
                    "#5146bd"
                        | "#2359d6"
                        | "#087c99"
                        | "#168449"
                        | "#b9440d"
                        | "#bf2331"
                        | "#b82168"
                        | "#263244"
                )
            )
        }
        Some("image") => {
            let Some(encoded) = icon["png"].as_str().filter(|value| value.len() <= 32768) else {
                return false;
            };
            let Ok(bytes) = STANDARD.decode(encoded) else {
                return false;
            };
            let decoder = png::Decoder::new_with_limits(
                std::io::Cursor::new(bytes),
                png::Limits { bytes: 256 * 1024 },
            );
            let Ok(mut png) = decoder.read_info() else {
                return false;
            };
            if png.info().width != 64
                || png.info().height != 64
                || png.info().animation_control.is_some()
            {
                return false;
            }
            let Some(size) = png.output_buffer_size().filter(|size| *size <= 32768) else {
                return false;
            };
            png.next_frame(&mut vec![0; size]).is_ok()
        }
        _ => false,
    }
}

fn validate_state(state: &Value) -> Result<()> {
    let object = state.as_object().ok_or("invalidData")?;
    if object.len() != 4
        || ["accounts", "trash", "platforms", "categories"]
            .iter()
            .any(|key| !object.get(*key).is_some_and(Value::is_array))
    {
        return Err("invalidData");
    }
    let list = |key: &str| {
        object
            .get(key)
            .and_then(Value::as_array)
            .ok_or("invalidData")
    };
    let mut categories = HashSet::from([
        "games",
        "social",
        "development",
        "music",
        "all",
        "favorites",
    ]);
    categories.extend(platform_directory().keys().copied());
    for category in list("categories")? {
        let id = category["id"]
            .as_str()
            .filter(|id| !id.is_empty())
            .ok_or("invalidData")?;
        if !categories.insert(id)
            || !category["name"]
                .as_str()
                .is_some_and(|name| !name.trim().is_empty())
        {
            return Err("invalidData");
        }
    }
    let built_in = [
        "steam",
        "riot",
        "faceit",
        "discord",
        "github",
        "cloudflare",
        "spotify",
        "other",
    ];
    let mut platform_ids = HashSet::from(built_in);
    platform_ids.extend(platform_directory().values().flatten().map(|row| row[0]));
    let mut definitions = HashSet::new();
    for platform in list("platforms")? {
        let id = platform["id"]
            .as_str()
            .filter(|id| !id.is_empty())
            .ok_or("invalidData")?;
        let category = platform["category"].as_str().ok_or("invalidData")?;
        if !definitions.insert(id)
            || !categories.contains(category)
            || matches!(category, "favorites" | "all")
            || !platform["name"]
                .as_str()
                .is_some_and(|name| !name.trim().is_empty())
        {
            return Err("invalidData");
        }
        if let Some(fields) = platform.get("fields") {
            let mut field_ids = HashSet::new();
            for field in fields.as_array().ok_or("invalidData")? {
                let id = field["id"]
                    .as_str()
                    .filter(|id| !id.is_empty())
                    .ok_or("invalidData")?;
                if !field_ids.insert(id)
                    || !field["label"]
                        .as_str()
                        .is_some_and(|label| !label.trim().is_empty())
                {
                    return Err("invalidData");
                }
            }
        }
        if platform
            .get("icon")
            .is_some_and(|icon| !valid_platform_icon(icon))
            || platform.get("site").is_some_and(|site| {
                site.as_str()
                    .filter(|url| url.len() <= 2048)
                    .and_then(crate::public_web::public_address)
                    .is_none()
            })
        {
            return Err("invalidData");
        }
        platform_ids.insert(id);
    }
    let mut account_ids = HashSet::new();
    for account in list("accounts")?.iter().chain(list("trash")?) {
        let id = account["id"]
            .as_str()
            .filter(|id| !id.is_empty())
            .ok_or("invalidData")?;
        let platform = account["platformId"].as_str().ok_or("invalidData")?;
        let strings = [
            "alias",
            "username",
            "email",
            "password",
            "notes",
            "recoveryCodes",
            "profile",
        ];
        if !account_ids.insert(id)
            || !platform_ids.contains(platform)
            || !account["favorite"].is_boolean()
            || strings.iter().any(|key| !account[*key].is_string())
            || !account["fields"]
                .as_object()
                .is_some_and(|values| values.values().all(Value::is_string))
        {
            return Err("invalidData");
        }
    }
    Ok(())
}

pub struct Vault {
    pub inner: Mutex<Store>,
    pub windows_locked: AtomicBool,
    pub windows_lock_pending: AtomicBool,
    pub lock_on_windows: AtomicBool,
}

impl Vault {
    pub fn blocked_by_windows(&self) -> bool {
        self.windows_locked.load(Ordering::Acquire)
            || self.windows_lock_pending.load(Ordering::Acquire)
    }

    pub fn store(&self) -> Result<MutexGuard<'_, Store>> {
        let mut store = self.inner.lock().map_err(|_| "unavailable")?;
        self.apply_windows_lock(&mut store);
        Ok(store)
    }

    pub fn try_store(&self) -> Option<MutexGuard<'_, Store>> {
        let mut store = self.inner.try_lock().ok()?;
        self.apply_windows_lock(&mut store);
        Some(store)
    }

    fn apply_windows_lock(&self, store: &mut Store) {
        // A queued lock must still discard the session if Windows already sent Unlock.
        if self.windows_lock_pending.swap(false, Ordering::AcqRel) {
            store.lock();
        }
    }
}

pub type SharedVault = Arc<Vault>;

struct Pending {
    envelope: Envelope,
    key: Key,
    started: Instant,
    replacing: bool,
}

struct Session {
    envelope: Envelope,
    key: Key,
    token: Zeroizing<String>,
    revision: u64,
    activity: Instant,
    last_backup: Instant,
    settings: Settings,
    backup_error: Option<&'static str>,
    backup_timestamp: Option<u64>,
}

pub struct Store {
    path: PathBuf,
    _lease: File,
    session: Option<Session>,
    pending: Option<Pending>,
    automatic_lock_pending: bool,
}

#[derive(Deserialize)]
#[serde(
    tag = "action",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Request {
    Status,
    Current,
    QuickAddContext,
    QuickCreate {
        token: String,
        revision: u64,
        account: Value,
    },
    Begin {
        password: String,
    },
    Confirm {
        acknowledged: bool,
    },
    Cancel,
    Unlock {
        password: String,
    },
    Recover {
        recovery: String,
        new_password: String,
    },
    RotateRecovery {
        token: String,
        password: String,
    },
    Lock,
    Touch {
        token: String,
    },
    Snapshot {
        token: String,
    },
    Save {
        token: String,
        revision: u64,
        state: Value,
    },
    Settings {
        token: String,
        revision: u64,
        settings: Settings,
    },
    ChangePassword {
        token: String,
        password: String,
        new_password: String,
        recovery: String,
    },
    Backup {
        token: String,
    },
    Export {
        token: String,
        path: String,
    },
    Restore {
        token: Option<String>,
        path: String,
        password: String,
    },
}

impl Store {
    pub fn new(directory: &Path) -> Result<Self> {
        Ok(Self {
            path: directory.join("vault.elarvault"),
            _lease: disk::reserve(directory)?,
            session: None,
            pending: None,
            automatic_lock_pending: false,
        })
    }

    pub fn lock(&mut self) {
        self.session = None;
        self.pending = None;
    }

    pub fn expire(&mut self) -> bool {
        if self.session.as_ref().is_some_and(|s| {
            s.settings.lock_minutes != 0
                && s.activity.elapsed()
                    >= Duration::from_secs(u64::from(s.settings.lock_minutes) * 60)
        }) {
            self.lock();
            self.automatic_lock_pending = true;
            return true;
        }
        false
    }

    fn gate(&self, token: &str) -> Result<&Session> {
        self.session
            .as_ref()
            .filter(|s| s.token.as_str() == token)
            .ok_or("locked")
    }

    pub fn clipboard_seconds(&self, token: &str) -> Result<u16> {
        Ok(self.gate(token)?.settings.clipboard_seconds)
    }

    pub fn available_for_quick(&mut self, os_lock: &AtomicBool) -> bool {
        self.expire();
        !os_lock.load(Ordering::Acquire) && self.pending.is_none() && self.session.is_some()
    }

    pub fn take_automatic_lock_notice(&mut self) -> bool {
        self.expire();
        std::mem::take(&mut self.automatic_lock_pending) && self.session.is_none()
    }

    pub fn lock_on_windows(&self) -> bool {
        self.session
            .as_ref()
            .map_or(true, |session| session.settings.lock_on_windows)
    }

    fn make_session(envelope: Envelope, key: Key, data: &Data) -> Result<Session> {
        Ok(Session {
            envelope,
            key,
            token: Zeroizing::new(token()?),
            revision: 0,
            activity: Instant::now(),
            last_backup: Instant::now(),
            settings: data.settings.clone(),
            backup_error: None,
            backup_timestamp: None,
        })
    }

    fn view(session: &Session, mut data: Data) -> Value {
        let mut view = json!({"token":session.token.as_str(),"revision":session.revision,"settings":data.settings});
        view["state"] = std::mem::take(&mut data.state);
        view
    }

    fn install(
        &mut self,
        envelope: Envelope,
        key: Key,
        write: bool,
        os_lock: &AtomicBool,
    ) -> Result<Value> {
        let data = decode(&envelope, &key)?;
        let mut session = Self::make_session(envelope, key, &data)?;
        session.backup_timestamp =
            disk::latest_backup(&self.backup_root(&session), &session.envelope.id);
        if os_lock.load(Ordering::Acquire) {
            return Err("locked");
        }
        if write {
            disk::write(&self.path, &session.envelope)?;
        }
        let result = Self::view(&session, data);
        self.session = Some(session);
        self.automatic_lock_pending = false;
        self.pending = None;
        Ok(result)
    }

    fn default_backup_root(&self) -> PathBuf {
        self.path.with_file_name("backups")
    }

    fn backup_root(&self, session: &Session) -> PathBuf {
        if session.settings.backup_directory.is_empty() {
            self.default_backup_root()
        } else {
            PathBuf::from(&session.settings.backup_directory)
        }
    }

    fn backup(&self, session: &Session) -> Result<PathBuf> {
        disk::backup(
            &self.backup_root(session),
            &session.envelope,
            session.settings.backup_keep,
        )
    }

    pub fn auto_backup(&mut self) -> bool {
        if self.pending.is_some() {
            return false;
        }
        let due = self.session.as_ref().filter(|s| {
            s.settings.auto_backup
                && s.last_backup.elapsed()
                    >= Duration::from_secs(u64::from(s.settings.backup_interval_minutes) * 60)
        });
        if let Some(session) = due {
            let error = self.backup(session).err();
            if let Some(session) = self.session.as_mut() {
                session.last_backup = Instant::now();
                session.backup_error = error;
                if error.is_none() || error == Some("backupRetention") {
                    session.backup_timestamp = timestamp();
                }
            }
            return true;
        }
        false
    }

    pub fn execute(&mut self, request: Request, os_lock: &AtomicBool) -> Result<Value> {
        self.expire();
        if os_lock.load(Ordering::Acquire) {
            self.lock();
        }
        if matches!(&request, Request::Status) {
            let exists = match self.path.try_exists() {
                Ok(exists) => exists,
                Err(_) => return Err("disk"),
            };
            return Ok(
                json!({"exists": exists, "unlocked": self.session.is_some(), "quickAvailable": self.session.is_some() && self.pending.is_none(),
                "backupError": self.session.as_ref().and_then(|s| s.backup_error),
                "backupTimestamp": self.session.as_ref().and_then(|s| s.backup_timestamp),
                "backupDefault": self.default_backup_root(),
                "backupSelected": self.session.as_ref().map(|s| self.backup_root(s))}),
            );
        }
        if os_lock.load(Ordering::Acquire) {
            return Err("locked");
        }
        if self.pending.is_some()
            && !matches!(
                &request,
                Request::Confirm { .. } | Request::Cancel | Request::Lock | Request::Touch { .. }
            )
        {
            return Err("pending");
        }
        match request {
            Request::Status => unreachable!(),
            Request::Current => {
                let session = self.session.as_ref().ok_or("locked")?;
                Ok(Self::view(
                    session,
                    decode(&session.envelope, &session.key)?,
                ))
            }
            Request::QuickAddContext => {
                let session = self.session.as_ref().ok_or("locked")?;
                let mut data = decode(&session.envelope, &session.key)?;
                let platforms = std::mem::take(&mut data.state["platforms"]);
                Ok(
                    json!({"token":session.token.as_str(),"revision":session.revision,
                    "state":{"accounts":[],"trash":[],"categories":[],"platforms":platforms},
                    "settings":{"privacy": session.settings.privacy}}),
                )
            }
            Request::QuickCreate {
                token,
                revision,
                mut account,
            } => {
                let session = match self.gate(&token) {
                    Ok(session) if session.revision == revision => session,
                    Ok(_) => {
                        wipe_json(&mut account);
                        return Err("conflict");
                    }
                    Err(error) => {
                        wipe_json(&mut account);
                        return Err(error);
                    }
                };
                let mut data = decode(&session.envelope, &session.key)?;
                data.state["accounts"]
                    .as_array_mut()
                    .ok_or("invalidData")?
                    .push(account);
                validate_state(&data.state)?;
                self.save(revision, data, os_lock, false)
            }
            Request::Lock => {
                self.lock();
                Ok(Value::Null)
            }
            Request::Cancel => {
                self.pending = None;
                Ok(Value::Null)
            }
            Request::Begin { password } => {
                let password = Zeroizing::new(password);
                if self.path.try_exists().map_err(|_| "disk")? || self.pending.is_some() {
                    return Err("exists");
                }
                let data = Data {
                    state: json!({"accounts":[],"trash":[],"platforms":[],"categories":[]}),
                    settings: Settings::default(),
                };
                let (envelope, key, recovery) = Envelope::create(&password, &encode(&data)?)?;
                if os_lock.load(Ordering::Acquire) {
                    return Err("locked");
                }
                self.pending = Some(Pending {
                    envelope,
                    key,
                    started: Instant::now(),
                    replacing: false,
                });
                Ok(json!({"recovery": &*recovery}))
            }
            Request::Confirm { acknowledged } => {
                let pending = self.pending.as_ref().ok_or("locked")?;
                if !acknowledged || pending.started.elapsed() < Duration::from_secs(15) {
                    return Err("wait");
                }
                if self.path.try_exists().map_err(|_| "disk")? != pending.replacing {
                    return Err("exists");
                }
                self.install(pending.envelope.clone(), pending.key.clone(), true, os_lock)
            }
            Request::Unlock { password } => {
                let password = Zeroizing::new(password);
                let envelope = disk::read(&self.path)?;
                let key = envelope.authenticate(&password, false)?;
                self.install(envelope, key, false, os_lock)
            }
            Request::Recover {
                recovery,
                new_password,
            } => {
                let recovery = Zeroizing::new(recovery);
                let new_password = Zeroizing::new(new_password);
                let envelope = disk::read(&self.path)?;
                let key = envelope.authenticate(recovery.trim(), true)?;
                self.stage_recovery(envelope, &key, &new_password)
            }
            Request::RotateRecovery { token, password } => {
                let password = Zeroizing::new(password);
                let session = self.gate(&token)?;
                let envelope = session.envelope.clone();
                let key = envelope.authenticate(&password, false)?;
                self.stage_recovery(envelope, &key, &password)
            }
            Request::Touch { token } => {
                self.gate(&token)?;
                self.session.as_mut().ok_or("locked")?.activity = Instant::now();
                Ok(Value::Null)
            }
            Request::Snapshot { token } => {
                let session = self.gate(&token)?;
                Ok(Self::view(
                    session,
                    decode(&session.envelope, &session.key)?,
                ))
            }
            Request::Save {
                token,
                revision,
                state,
            } => {
                let mut data = Data {
                    state,
                    settings: Settings::default(),
                };
                let session = self.gate(&token)?;
                if revision != session.revision {
                    return Err("conflict");
                }
                validate_state(&data.state)?;
                data.settings = session.settings.clone();
                self.save(revision, data, os_lock, true)
            }
            Request::Settings {
                token,
                revision,
                settings,
            } => {
                settings.validate()?;
                let session = self.gate(&token)?;
                if !settings.backup_directory.is_empty()
                    && settings.backup_directory != session.settings.backup_directory
                    && !disk::safe_user_path(Path::new(&settings.backup_directory))
                {
                    return Err("backupDisk");
                }
                let mut data = decode(&session.envelope, &session.key)?;
                data.settings = settings;
                self.save(revision, data, os_lock, true)
            }
            Request::ChangePassword {
                token,
                password,
                new_password,
                recovery,
            } => {
                let password = Zeroizing::new(password);
                let new_password = Zeroizing::new(new_password);
                let recovery = Zeroizing::new(recovery);
                let session = self.gate(&token)?;
                let mut envelope = session.envelope.clone();
                let key = envelope.change_password(&password, &new_password, &recovery)?;
                self.install(envelope, key, true, os_lock)
            }
            Request::Backup { token } => {
                let session = self.gate(&token)?;
                let result = self.backup(session);
                let session = self.session.as_mut().ok_or("locked")?;
                session.last_backup = Instant::now();
                session.backup_error = result.as_ref().err().copied();
                if result.is_ok() || session.backup_error == Some("backupRetention") {
                    session.backup_timestamp = timestamp();
                }
                Ok(json!({"path":result?}))
            }
            Request::Export { token, path } => {
                let session = self.gate(&token)?;
                let path = Path::new(&path);
                if !disk::safe_user_path(path)
                    || path.extension().and_then(|ext| ext.to_str()) != Some("elarbackup")
                {
                    return Err("backupDisk");
                }
                disk::export_new(path, &session.envelope)?;
                Ok(json!({"path":path}))
            }
            Request::Restore {
                token,
                path,
                password,
            } => {
                let password = Zeroizing::new(password);
                if self.path.try_exists().map_err(|_| "disk")? || token.is_some() {
                    self.gate(token.as_deref().ok_or("locked")?)?;
                }
                let source = Path::new(path.trim());
                if !disk::safe_user_path(source) {
                    return Err("backupDisk");
                }
                let envelope = disk::read(source)?;
                let key = envelope.authenticate(&password, false)?;
                self.install(envelope, key, true, os_lock)
            }
        }
    }

    fn stage_recovery(
        &mut self,
        mut envelope: Envelope,
        key: &Key,
        password: &str,
    ) -> Result<Value> {
        let (key, recovery) = envelope.rotate_recovery(key, password)?;
        self.pending = Some(Pending {
            envelope,
            key,
            started: Instant::now(),
            replacing: true,
        });
        Ok(json!({"recovery": &*recovery}))
    }

    fn save(
        &mut self,
        revision: u64,
        data: Data,
        os_lock: &AtomicBool,
        return_state: bool,
    ) -> Result<Value> {
        let default_backup_root = self.default_backup_root();
        let session = self.session.as_mut().ok_or("locked")?;
        if revision != session.revision {
            return Err("conflict");
        }
        let mut envelope = session.envelope.clone();
        envelope.replace_payload(&session.key, &encode(&data)?)?;
        if os_lock.load(Ordering::Acquire) {
            return Err("locked");
        }
        disk::write(&self.path, &envelope)?;
        session.envelope = envelope;
        if session.settings.backup_directory != data.settings.backup_directory {
            let selected = if data.settings.backup_directory.is_empty() {
                default_backup_root
            } else {
                PathBuf::from(&data.settings.backup_directory)
            };
            session.backup_timestamp = disk::latest_backup(&selected, &session.envelope.id);
            session.backup_error = None;
            session.last_backup = Instant::now();
        }
        session.settings = data.settings.clone();
        session.revision += 1;
        session.activity = Instant::now();
        Ok(if return_state {
            Self::view(session, data)
        } else {
            Value::Null
        })
    }
}

fn timestamp() -> Option<u64> {
    u64::try_from(
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .ok()?
            .as_millis(),
    )
    .ok()
}
