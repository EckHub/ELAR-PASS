use super::*;

const PASSWORD: &str = "fake-password-for-test";
const NEXT: &str = "separate-fake-password";
fn os() -> AtomicBool {
    AtomicBool::new(false)
}
fn call(store: &mut Store, request: Request) -> Result<Value> {
    store.execute(request, &os())
}

fn begin(store: &mut Store) -> (Value, String) {
    let result = call(
        store,
        Request::Begin {
            password: PASSWORD.into(),
        },
    )
    .unwrap();
    let recovery = result["recovery"].as_str().unwrap().to_owned();
    store.pending.as_mut().unwrap().started -= Duration::from_secs(15);
    let session = call(store, Request::Confirm { acknowledged: true }).unwrap();
    (session, recovery)
}

fn value_token(value: &Value) -> String {
    value["token"].as_str().unwrap().to_owned()
}

fn fixture() -> Value {
    json!({"accounts":[{"id":"example","platformId":"example-platform","alias":"fixture","username":"fixture-user",
        "email":"fixture@example.invalid","password":"DEMO-only","notes":"fixture notes","recoveryCodes":"fixture codes",
        "profile":"","favorite":false,"fields":{"field-a":"fixture"}}],
        "trash":[], "platforms":[{"id":"example-platform","name":"Example","category":"custom","fields":[{"id":"field-a","label":"Fixture"}]}],
        "categories":[{"id":"custom","name":"fixture"}]})
}

#[test]
fn quick_add_only_exposes_platforms_and_appends_at_the_current_revision() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let (session, _) = begin(&mut store);
    let token = value_token(&session);
    call(
        &mut store,
        Request::Save {
            token: token.clone(),
            revision: 0,
            state: fixture(),
        },
    )
    .unwrap();
    let context = call(&mut store, Request::QuickAddContext).unwrap();
    assert_eq!(context["state"]["accounts"], json!([]));
    assert_eq!(context["state"]["platforms"], fixture()["platforms"]);
    let mut account = fixture()["accounts"][0].clone();
    account["id"] = json!("new-quick-account");
    let make = |revision| Request::QuickCreate {
        token: token.clone(),
        revision,
        account: account.clone(),
    };
    assert_eq!(call(&mut store, make(0)).err(), Some("conflict"));
    assert_eq!(call(&mut store, make(1)).unwrap(), Value::Null);
    let saved = call(&mut store, Request::Snapshot { token }).unwrap();
    assert_eq!(
        saved["state"]["accounts"],
        json!([fixture()["accounts"][0], account])
    );
    assert_eq!(saved["revision"], 2);
}

#[test]
fn a_windows_lock_is_consumed_even_if_the_os_already_unlocked() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let (session, _) = begin(&mut store);
    let vault = Vault {
        inner: Mutex::new(store),
        windows_locked: AtomicBool::new(false),
        windows_lock_pending: AtomicBool::new(true),
        lock_on_windows: AtomicBool::new(true),
    };
    let mut store = vault.store().unwrap();
    assert_eq!(
        call(
            &mut store,
            Request::Snapshot {
                token: value_token(&session)
            }
        )
        .err(),
        Some("locked")
    );
    assert!(!vault.windows_lock_pending.load(Ordering::Acquire));
}

#[cfg(windows)]
#[test]
fn user_paths_exclude_remote_devices_and_alternate_streams() {
    let dir = tempfile::tempdir().unwrap();
    assert!(disk::safe_user_path(dir.path()));
    for path in [
        r"\\server\share\vault.elarbackup",
        r"\\?\UNC\server\share\vault.elarbackup",
        r"\\.\pipe\elarpass",
        r"C:\backup.elarbackup:hidden",
        r"C:\folder\..\backup.elarbackup",
        "relative.elarbackup",
    ] {
        assert!(!disk::safe_user_path(Path::new(path)));
    }
}

#[test]
fn expanded_directory_and_raster_icons_round_trip_through_encrypted_backups() {
    let dir = tempfile::tempdir().unwrap();
    let mut writer = Store::new(dir.path()).unwrap();
    let (session, _) = begin(&mut writer);
    let token = value_token(&session);
    let mut state = fixture();
    let mut raster = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut raster, 64, 64);
        encoder.set_color(png::ColorType::Rgba);
        let mut output = encoder.write_header().unwrap();
        output.write_image_data(&vec![0u8; 64 * 64 * 4]).unwrap();
    }
    let encoded = STANDARD.encode(raster);
    state["platforms"][0]["icon"] = json!({"kind":"image","png":encoded});
    state["platforms"][0]["site"] = json!("https://example.org/");
    let mut directory_account = state["accounts"][0].clone();
    directory_account["id"] = json!("directory-account");
    directory_account["platformId"] = json!("google");
    state["accounts"]
        .as_array_mut()
        .unwrap()
        .push(directory_account);
    let mut invalid = state.clone();
    invalid["platforms"][0]["icon"]["png"] = json!(STANDARD.encode("<svg></svg>"));
    assert_eq!(validate_state(&invalid), Err("invalidData"));
    call(
        &mut writer,
        Request::Save {
            token: token.clone(),
            revision: 0,
            state: state.clone(),
        },
    )
    .unwrap();
    let backup = call(&mut writer, Request::Backup { token }).unwrap();
    let path = backup["path"].as_str().unwrap();
    assert!(!std::fs::read_to_string(path).unwrap().contains(&encoded));
    let destination = tempfile::tempdir().unwrap();
    let mut reader = Store::new(destination.path()).unwrap();
    let restored = call(
        &mut reader,
        Request::Restore {
            path: path.into(),
            token: None,
            password: PASSWORD.into(),
        },
    )
    .unwrap();
    assert_eq!(restored["state"], state);
}

#[test]
fn setup_requires_acknowledgement_and_fifteen_seconds() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    call(
        &mut store,
        Request::Begin {
            password: PASSWORD.into(),
        },
    )
    .unwrap();
    assert_eq!(
        call(&mut store, Request::Confirm { acknowledged: true }).err(),
        Some("wait")
    );
    store.pending.as_mut().unwrap().started -= Duration::from_secs(15);
    assert_eq!(
        call(
            &mut store,
            Request::Confirm {
                acknowledged: false
            }
        )
        .err(),
        Some("wait")
    );
    assert!(!store.path.exists());
    call(&mut store, Request::Cancel).unwrap();
    assert_eq!(
        call(&mut store, Request::Confirm { acknowledged: true }).err(),
        Some("locked")
    );
}

#[test]
fn validates_password_reopens_encrypted_records_and_rejects_a_second_writer() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let (session, _) = begin(&mut store);
    call(
        &mut store,
        Request::Save {
            token: value_token(&session),
            revision: 0,
            state: fixture(),
        },
    )
    .unwrap();
    assert_eq!(Store::new(dir.path()).err(), Some("inUse"));
    let on_disk = std::fs::read_to_string(&store.path).unwrap();
    assert!(!on_disk.contains("DEMO-only"));
    assert!(!on_disk.contains(PASSWORD));
    drop(store);
    let mut store = Store::new(dir.path()).unwrap();
    assert_eq!(
        call(
            &mut store,
            Request::Unlock {
                password: NEXT.into()
            }
        )
        .err(),
        Some("authentication")
    );
    let saved = call(
        &mut store,
        Request::Unlock {
            password: PASSWORD.into(),
        },
    )
    .unwrap();
    assert_eq!(saved["state"], fixture());
}

#[test]
fn changes_password_and_recovers_with_an_independent_key() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let (session, recovery) = begin(&mut store);
    let token = value_token(&session);
    call(
        &mut store,
        Request::Save {
            token: token.clone(),
            revision: 0,
            state: fixture(),
        },
    )
    .unwrap();
    let backup = call(
        &mut store,
        Request::Backup {
            token: token.clone(),
        },
    )
    .unwrap();
    let backup_path = PathBuf::from(backup["path"].as_str().unwrap());
    let backup_bytes = std::fs::read(&backup_path).unwrap();
    let old = disk::read(&backup_path).unwrap();
    let old_key = old.authenticate(PASSWORD, false).unwrap();
    let vault_path = store.path.clone();
    let original_bytes = std::fs::read(&vault_path).unwrap();
    let change = |password: &str, recovery: &str| Request::ChangePassword {
        token: token.clone(),
        password: password.into(),
        new_password: NEXT.into(),
        recovery: recovery.into(),
    };
    assert_eq!(
        call(&mut store, change(NEXT, &recovery)).err(),
        Some("authentication")
    );
    assert_eq!(
        call(&mut store, change(PASSWORD, "wrong-recovery-key")).err(),
        Some("authentication")
    );
    assert_eq!(std::fs::read(&vault_path).unwrap(), original_bytes);

    store.path = dir.path().join("cannot-replace-directory");
    std::fs::create_dir(&store.path).unwrap();
    assert_eq!(
        call(&mut store, change(PASSWORD, &recovery)).err(),
        Some("disk")
    );
    store.path = vault_path;
    assert_eq!(std::fs::read(&store.path).unwrap(), original_bytes);
    assert_eq!(
        call(
            &mut store,
            Request::Snapshot {
                token: token.clone()
            }
        )
        .unwrap()["state"],
        fixture()
    );

    let formatted_recovery = format!(
        "{} - {}",
        &recovery[..13].to_ascii_lowercase(),
        &recovery[13..]
    );
    let changed = call(&mut store, change(PASSWORD, &formatted_recovery)).unwrap();
    assert_ne!(value_token(&changed), token);
    assert_eq!(changed["state"], fixture());
    let current = disk::read(&store.path).unwrap();
    let new_key = current.authenticate(NEXT, false).unwrap();
    assert_ne!(*new_key, *old_key);
    assert_eq!(current.plaintext(&old_key).err(), Some("authentication"));
    assert_eq!(*current.authenticate(&recovery, true).unwrap(), *new_key);
    assert_eq!(*old.authenticate(&recovery, true).unwrap(), *old_key);
    assert_eq!(old.authenticate(NEXT, false).err(), Some("authentication"));
    assert_eq!(std::fs::read(&backup_path).unwrap(), backup_bytes);
    let restored_root = tempfile::tempdir().unwrap();
    let mut restored_store = Store::new(restored_root.path()).unwrap();
    let restored = call(
        &mut restored_store,
        Request::Restore {
            token: None,
            path: backup_path.to_string_lossy().into_owned(),
            password: PASSWORD.into(),
        },
    )
    .unwrap();
    assert_eq!(restored["state"], fixture());
    drop(store);
    let mut store = Store::new(dir.path()).unwrap();
    call(&mut store, Request::Lock).unwrap();
    assert_eq!(
        call(
            &mut store,
            Request::Unlock {
                password: PASSWORD.into()
            }
        )
        .err(),
        Some("authentication")
    );
    assert_eq!(
        call(
            &mut store,
            Request::Unlock {
                password: NEXT.into()
            }
        )
        .unwrap()["state"],
        fixture()
    );
    call(&mut store, Request::Lock).unwrap();
    assert_eq!(
        call(
            &mut store,
            Request::Recover {
                recovery: "wrong-fake-key".into(),
                new_password: PASSWORD.into()
            }
        )
        .err(),
        Some("authentication")
    );
    let result = call(
        &mut store,
        Request::Recover {
            recovery: recovery.clone(),
            new_password: PASSWORD.into(),
        },
    )
    .unwrap();
    let next_recovery = result["recovery"].as_str().unwrap();
    assert_eq!(next_recovery.len(), 26);
    assert!(next_recovery
        .bytes()
        .all(|byte| byte.is_ascii_uppercase() || (b'2'..=b'7').contains(&byte)));
    assert_ne!(next_recovery, recovery);
    assert_eq!(
        call(&mut store, Request::Confirm { acknowledged: true }).err(),
        Some("wait")
    );
    store.pending.as_mut().unwrap().started -= Duration::from_secs(15);
    let recovered = call(&mut store, Request::Confirm { acknowledged: true }).unwrap();
    assert_eq!(recovered["state"], fixture());
    let envelope = disk::read(&store.path).unwrap();
    assert_eq!(
        envelope.authenticate(&recovery, true).err(),
        Some("authentication")
    );
    let formatted = format!(
        "{} - {}",
        &next_recovery[..13].to_ascii_lowercase(),
        &next_recovery[13..]
    );
    assert!(envelope.authenticate(&formatted, true).is_ok());
    assert_eq!(
        call(
            &mut store,
            Request::Unlock {
                password: NEXT.into()
            }
        )
        .err(),
        Some("authentication")
    );
}

#[test]
fn password_change_keeps_a_legacy_recovery_credential_that_resembles_formatted_base32() {
    let legacy = format!("{}ABCDEFGHIJKLMNOPQRSTUVWXYA", "-".repeat(17));
    let (mut envelope, old_key, _) =
        Envelope::create_with_recovery(PASSWORD, b"fixture", Zeroizing::new(legacy.clone()))
            .unwrap();
    let new_key = envelope.change_password(PASSWORD, NEXT, &legacy).unwrap();
    assert_eq!(*envelope.authenticate(&legacy, true).unwrap(), *new_key);
    assert_eq!(envelope.plaintext(&old_key).err(), Some("authentication"));
    assert_eq!(&**envelope.plaintext(&new_key).unwrap(), b"fixture");
}

#[test]
fn lock_expiration_and_windows_signal_deny_ipc_and_stale_tokens() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let (session, _) = begin(&mut store);
    let first = value_token(&session);
    assert_eq!(
        value_token(&call(&mut store, Request::Current).unwrap()),
        first
    );
    assert_eq!(session["settings"]["lockMinutes"], 15);
    store.session.as_mut().unwrap().activity -= Duration::from_secs(900);
    assert_eq!(
        call(
            &mut store,
            Request::Snapshot {
                token: first.clone()
            }
        )
        .err(),
        Some("locked")
    );
    let session = call(
        &mut store,
        Request::Unlock {
            password: PASSWORD.into(),
        },
    )
    .unwrap();
    let second = value_token(&session);
    assert_eq!(
        call(
            &mut store,
            Request::Save {
                token: first,
                revision: 0,
                state: fixture()
            }
        )
        .err(),
        Some("locked")
    );
    let signal = AtomicBool::new(true);
    assert_eq!(
        store
            .execute(
                Request::Snapshot {
                    token: second.clone()
                },
                &signal
            )
            .err(),
        Some("locked")
    );
    assert_eq!(
        store
            .execute(
                Request::Unlock {
                    password: PASSWORD.into()
                },
                &signal
            )
            .err(),
        Some("locked")
    );
    signal.store(false, Ordering::Release);
    assert_eq!(
        store
            .execute(Request::Snapshot { token: second }, &signal)
            .err(),
        Some("locked")
    );
    let session = call(
        &mut store,
        Request::Unlock {
            password: PASSWORD.into(),
        },
    )
    .unwrap();
    call(&mut store, Request::Lock).unwrap();
    assert_eq!(call(&mut store, Request::Current).err(), Some("locked"));
    assert_eq!(
        call(
            &mut store,
            Request::Snapshot {
                token: value_token(&session)
            }
        )
        .err(),
        Some("locked")
    );
}

#[test]
fn old_format_backup_still_restores_after_atomic_key_rotation() {
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let legacy = URL_SAFE_NO_PAD.encode([251; 32]);
    let data = serde_json::to_vec(&json!({
        "state": fixture(),
        "settings": {"lockMinutes": 15, "autoBackup": false, "backupDirectory": "", "backupKeep": 5}
    }))
    .unwrap();
    let (old, _, _) =
        Envelope::create_with_recovery(PASSWORD, &data, Zeroizing::new(legacy.clone())).unwrap();
    disk::write(&store.path, &old).unwrap();
    assert!(old.authenticate(&legacy, true).is_ok());
    let before = std::fs::read(&store.path).unwrap();
    let session = call(
        &mut store,
        Request::Unlock {
            password: PASSWORD.into(),
        },
    )
    .unwrap();
    assert_eq!(session["settings"]["backupIntervalMinutes"], 60);
    assert_eq!(session["settings"]["lockOnWindows"], true);
    assert_eq!(session["settings"]["clipboardSeconds"], 30);
    let token = value_token(&session);
    let previous = call(
        &mut store,
        Request::Backup {
            token: token.clone(),
        },
    )
    .unwrap();
    let path = previous["path"].as_str().unwrap().to_owned();
    let rotate = |password: &str| Request::RotateRecovery {
        token: token.clone(),
        password: password.into(),
    };
    assert_eq!(call(&mut store, rotate(NEXT)).err(), Some("authentication"));
    call(&mut store, rotate(PASSWORD)).unwrap();
    assert_eq!(call(&mut store, Request::Current).err(), Some("pending"));
    call(&mut store, Request::Cancel).unwrap();
    assert!(std::fs::read(&store.path).unwrap() == before);
    let result = call(&mut store, rotate(PASSWORD)).unwrap();
    store.pending.as_mut().unwrap().started -= Duration::from_secs(15);
    let vault_path = store.path.clone();
    store.path = dir.path().join("cannot-replace-directory");
    std::fs::create_dir(&store.path).unwrap();
    assert_eq!(
        call(&mut store, Request::Confirm { acknowledged: true }).err(),
        Some("disk")
    );
    assert!(std::fs::read(&vault_path).unwrap() == before);
    store.path = vault_path;
    let updated = call(&mut store, Request::Confirm { acknowledged: true }).unwrap();
    let current = disk::read(&store.path).unwrap();
    assert_eq!(
        current.authenticate(&legacy, true).err(),
        Some("authentication")
    );
    assert!(current
        .authenticate(result["recovery"].as_str().unwrap(), true)
        .is_ok());
    let backup = disk::read(Path::new(&path)).unwrap();
    let old_data_key = backup.authenticate(&legacy, true).unwrap();
    assert_eq!(
        current.plaintext(&old_data_key).err(),
        Some("authentication")
    );
    assert_eq!(
        call(
            &mut store,
            Request::Restore {
                token: Some(value_token(&updated)),
                path,
                password: PASSWORD.into()
            }
        )
        .unwrap()["state"],
        fixture()
    );
}

#[test]
fn encrypted_export_is_authorized_and_does_not_overwrite() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let (session, _) = begin(&mut store);
    let token = value_token(&session);
    call(
        &mut store,
        Request::Save {
            token: token.clone(),
            revision: 0,
            state: fixture(),
        },
    )
    .unwrap();
    let file = dir.path().join("export.elarbackup");
    let export = || Request::Export {
        token: token.clone(),
        path: file.to_string_lossy().into_owned(),
    };
    call(&mut store, export()).unwrap();
    assert!(!std::fs::read_to_string(&file)
        .unwrap()
        .contains("DEMO-only"));
    assert_eq!(call(&mut store, export()).err(), Some("disk"));
    call(&mut store, Request::Lock).unwrap();
    assert_eq!(call(&mut store, export()).err(), Some("locked"));
}

#[test]
fn rejects_corruption_payload_and_recovery_wrapper_tampering() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    begin(&mut store);
    let original = std::fs::read(&store.path).unwrap();
    call(&mut store, Request::Lock).unwrap();
    for path in ["/payload/nonce/0", "/recovery/salt/0"] {
        let mut file: Value = serde_json::from_slice(&original).unwrap();
        let byte = file.pointer_mut(path).unwrap();
        *byte = json!((byte.as_u64().unwrap() + 1) % 256);
        std::fs::write(&store.path, serde_json::to_vec(&file).unwrap()).unwrap();
        assert_eq!(
            call(
                &mut store,
                Request::Unlock {
                    password: PASSWORD.into()
                }
            )
            .err(),
            Some("authentication")
        );
    }
    std::fs::write(&store.path, b"broken unfinished file").unwrap();
    assert_eq!(
        call(
            &mut store,
            Request::Unlock {
                password: PASSWORD.into()
            }
        )
        .err(),
        Some("invalidData")
    );
}

#[test]
fn a_failed_atomic_replacement_keeps_the_committed_state_and_revision() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let (session, _) = begin(&mut store);
    let token = value_token(&session);
    let path = store.path.clone();
    let before = std::fs::read(&path).unwrap();
    store.path = dir.path().join("cannot-replace-directory");
    std::fs::create_dir(&store.path).unwrap();
    assert_eq!(
        call(
            &mut store,
            Request::Save {
                token: token.clone(),
                revision: 0,
                state: fixture()
            }
        )
        .err(),
        Some("disk")
    );
    assert!(std::fs::read(&path).unwrap() == before);
    assert_eq!(
        call(
            &mut store,
            Request::Snapshot {
                token: token.clone()
            }
        )
        .unwrap()["revision"],
        0
    );
    store.path = path;
    call(
        &mut store,
        Request::Save {
            token: token.clone(),
            revision: 0,
            state: fixture(),
        },
    )
    .unwrap();
    assert_eq!(
        call(
            &mut store,
            Request::Save {
                token,
                revision: 0,
                state: fixture()
            }
        )
        .err(),
        Some("conflict")
    );
}

#[test]
fn restores_a_valid_backup_and_preserves_the_vault_on_failure() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let (session, _) = begin(&mut store);
    let token = value_token(&session);
    call(
        &mut store,
        Request::Save {
            token: token.clone(),
            revision: 0,
            state: fixture(),
        },
    )
    .unwrap();
    let backup = call(
        &mut store,
        Request::Backup {
            token: token.clone(),
        },
    )
    .unwrap();
    let path = backup["path"].as_str().unwrap().to_owned();
    assert!(!std::fs::read_to_string(&path)
        .unwrap()
        .contains("DEMO-only"));
    let old = std::fs::read(&store.path).unwrap();
    assert_eq!(
        call(
            &mut store,
            Request::Restore {
                token: Some(token.clone()),
                path: path.clone(),
                password: NEXT.into()
            }
        )
        .err(),
        Some("authentication")
    );
    let damaged = dir.path().join("damaged.elarbackup");
    std::fs::write(&damaged, b"broken").unwrap();
    assert_eq!(
        call(
            &mut store,
            Request::Restore {
                token: Some(token.clone()),
                path: damaged.to_string_lossy().into_owned(),
                password: PASSWORD.into()
            }
        )
        .err(),
        Some("invalidData")
    );
    assert!(std::fs::read(&store.path).unwrap() == old);
    let restored = call(
        &mut store,
        Request::Restore {
            token: Some(token),
            path: path.clone(),
            password: PASSWORD.into(),
        },
    )
    .unwrap();
    assert_eq!(restored["state"], fixture());
    let fresh_dir = tempfile::tempdir().unwrap();
    let mut fresh = Store::new(fresh_dir.path()).unwrap();
    assert_eq!(
        call(
            &mut fresh,
            Request::Restore {
                token: None,
                path,
                password: PASSWORD.into()
            }
        )
        .unwrap()["state"],
        fixture()
    );
}

#[test]
fn automatic_backup_retains_only_matching_vault_files() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let (session, _) = begin(&mut store);
    let token = value_token(&session);
    let settings = Settings {
        backup_keep: 1,
        auto_backup: true,
        ..Settings::default()
    };
    call(
        &mut store,
        Request::Settings {
            token: token.clone(),
            revision: 0,
            settings,
        },
    )
    .unwrap();
    let backup = call(&mut store, Request::Backup { token }).unwrap();
    let path = PathBuf::from(backup["path"].as_str().unwrap());
    let spare = path.parent().unwrap().join("notes.txt");
    std::fs::write(&spare, b"fixture").unwrap();
    let standalone = path.parent().unwrap().join("backup-saved-copy.elarbackup");
    call(
        &mut store,
        Request::Export {
            token: value_token(&session),
            path: standalone.to_string_lossy().into_owned(),
        },
    )
    .unwrap();
    store.session.as_mut().unwrap().last_backup -= Duration::from_secs(3600);
    store.auto_backup();
    assert!(!path.exists());
    assert!(spare.is_file());
    assert!(standalone.is_file());
    assert_eq!(
        std::fs::read_dir(spare.parent().unwrap()).unwrap().count(),
        3
    );
}

#[test]
fn timeouts_and_windows_lock_preferences_are_compatible_and_persisted() {
    let dir = tempfile::tempdir().unwrap();
    let mut store = Store::new(dir.path()).unwrap();
    let (session, _) = begin(&mut store);
    let token = value_token(&session);
    let settings = Settings {
        lock_minutes: 0,
        lock_on_windows: false,
        clipboard_seconds: 15,
        ..Settings::default()
    };
    call(
        &mut store,
        Request::Settings {
            token: token.clone(),
            revision: 0,
            settings,
        },
    )
    .unwrap();
    store.session.as_mut().unwrap().activity -= Duration::from_secs(7_200);
    assert!(!store.take_automatic_lock_notice());
    assert_eq!(store.clipboard_seconds(&token), Ok(15));
    assert!(!store.lock_on_windows());
    let settings = Settings {
        lock_minutes: 17,
        clipboard_seconds: 0,
        ..Settings::default()
    };
    call(
        &mut store,
        Request::Settings {
            token: token.clone(),
            revision: 1,
            settings,
        },
    )
    .unwrap();
    assert_eq!(store.clipboard_seconds(&token), Ok(0));
    assert!(store.lock_on_windows());
    let invalid = Settings {
        clipboard_seconds: 7,
        ..Settings::default()
    };
    assert_eq!(
        call(
            &mut store,
            Request::Settings {
                token,
                revision: 2,
                settings: invalid
            }
        )
        .err(),
        Some("settings")
    );
    drop(store);
    let mut store = Store::new(dir.path()).unwrap();
    let reopened = call(
        &mut store,
        Request::Unlock {
            password: PASSWORD.into(),
        },
    )
    .unwrap();
    assert_eq!(reopened["settings"]["lockMinutes"], 17);
    store.session.as_mut().unwrap().activity -= Duration::from_secs(17 * 60);
    assert_eq!(
        call(&mut store, Request::Status).unwrap()["unlocked"],
        false
    );
    assert!(store.take_automatic_lock_notice());
    assert!(!store.take_automatic_lock_notice());
}
