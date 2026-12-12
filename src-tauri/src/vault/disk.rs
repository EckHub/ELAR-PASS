use super::crypto::{token, Envelope, Result};
use fs2::FileExt;
use std::{
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

const MAX_FILE: u64 = 16 * 1024 * 1024;

pub(crate) fn safe_user_path(path: &Path) -> bool {
    if !path.is_absolute() || path.to_string_lossy().contains('\0') {
        return false;
    }
    #[cfg(windows)]
    {
        use std::path::{Component, Prefix};
        use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;

        let mut components = path.components();
        let Some(Component::Prefix(prefix)) = components.next() else {
            return false;
        };
        let drive = match prefix.kind() {
            Prefix::Disk(drive) | Prefix::VerbatimDisk(drive) => drive,
            _ => return false,
        };
        if components.any(|component| match component {
            Component::ParentDir => true,
            Component::Normal(name) => name.to_string_lossy().contains(':'),
            _ => false,
        }) {
            return false;
        }
        let root = [u16::from(drive), b':' as u16, b'\\' as u16, 0];
        // Removable, fixed, optical and RAM drives. UNC, devices and mapped network drives are excluded.
        return matches!(unsafe { GetDriveTypeW(root.as_ptr()) }, 2 | 3 | 5 | 6);
    }
    #[cfg(not(windows))]
    true
}

pub(crate) fn plain_entry(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
        metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0
    }
    #[cfg(not(windows))]
    !metadata.file_type().is_symlink()
}

pub fn reserve(parent: &Path) -> Result<File> {
    fs::create_dir_all(parent).map_err(|_| "disk")?;
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(parent.join("vault.lock"))
        .map_err(|_| "disk")?;
    FileExt::try_lock_exclusive(&file).map_err(|_| "inUse")?;
    Ok(file)
}

pub fn read(path: &Path) -> Result<Envelope> {
    let mut content = Vec::new();
    File::open(path)
        .map_err(|_| "disk")?
        .take(MAX_FILE + 1)
        .read_to_end(&mut content)
        .map_err(|_| "disk")?;
    if content.len() as u64 > MAX_FILE {
        return Err("invalidData");
    }
    serde_json::from_slice(&content).map_err(|_| "invalidData")
}

pub fn write(path: &Path, envelope: &Envelope) -> Result<()> {
    let content = serde_json::to_vec(envelope).map_err(|_| "invalidData")?;
    if content.len() as u64 > MAX_FILE {
        return Err("invalidData");
    }
    write_bytes(path, &content)
}

pub fn write_bytes(path: &Path, content: &[u8]) -> Result<()> {
    let parent = path.parent().ok_or("disk")?;
    let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(|_| "disk")?;
    temp.write_all(content).map_err(|_| "disk")?;
    temp.as_file().sync_all().map_err(|_| "disk")?;
    replace(temp, path)?;
    Ok(())
}

pub fn export_new(path: &Path, envelope: &Envelope) -> Result<()> {
    if path
        .file_name()
        .and_then(|name| name.to_str())
        .is_some_and(managed_backup_name)
    {
        return Err("backupDisk");
    }
    let bytes = serde_json::to_vec(envelope).map_err(|_| "invalidData")?;
    let mut temp =
        tempfile::NamedTempFile::new_in(path.parent().ok_or("disk")?).map_err(|_| "disk")?;
    temp.write_all(&bytes).map_err(|_| "disk")?;
    temp.as_file().sync_all().map_err(|_| "disk")?;
    temp.persist_noclobber(path).map_err(|_| "disk")?;
    Ok(())
}

pub fn latest_backup(root: &Path, id: &str) -> Option<u64> {
    if !safe_user_path(root) {
        return None;
    }
    let directory = root.join(format!("ELAR-PASS-{id}"));
    let metadata = fs::symlink_metadata(&directory).ok()?;
    if !metadata.is_dir() || !plain_entry(&metadata) {
        return None;
    }
    let mut candidates: Vec<_> = fs::read_dir(directory)
        .ok()?
        .filter_map(|entry| {
            let entry = entry.ok()?;
            if !managed_backup_name(entry.file_name().to_str()?) {
                return None;
            }
            let metadata = fs::symlink_metadata(entry.path()).ok()?;
            if !metadata.is_file() || !plain_entry(&metadata) {
                return None;
            }
            let time = metadata.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
            Some((u64::try_from(time.as_millis()).ok()?, entry.path()))
        })
        .collect();
    candidates.sort_unstable_by(|a, b| b.0.cmp(&a.0));
    candidates.into_iter().find_map(|(time, path)| {
        read(&path)
            .is_ok_and(|envelope| envelope.id == id)
            .then_some(time)
    })
}

#[cfg(windows)]
fn replace(temp: tempfile::NamedTempFile, target: &Path) -> Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{
        MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH,
    };
    let source = temp.into_temp_path(); // Close the temporary file before replacing the destination.
    let source_path = fs::canonicalize(&source).map_err(|_| "disk")?;
    let target_path = fs::canonicalize(target.parent().ok_or("disk")?)
        .map_err(|_| "disk")?
        .join(target.file_name().ok_or("disk")?);
    let wide = |p: &Path| p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>();
    // Both buffers are NUL-terminated and remain live for the duration of the Win32 call.
    let ok = unsafe {
        MoveFileExW(
            wide(&source_path).as_ptr(),
            wide(&target_path).as_ptr(),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
    };
    if ok == 0 {
        Err("disk")
    } else {
        Ok(())
    }
}

#[cfg(not(windows))]
fn replace(temp: tempfile::NamedTempFile, target: &Path) -> Result<()> {
    temp.persist(target).map_err(|_| "disk")?;
    // A successful replacement is the commit point. Directory sync is best effort.
    let _ = File::open(target.parent().ok_or("disk")?).and_then(|dir| dir.sync_all());
    Ok(())
}

fn managed_backup_name(name: &str) -> bool {
    let Some(stem) = name
        .strip_prefix("backup-")
        .and_then(|name| name.strip_suffix(".elarbackup"))
    else {
        return false;
    };
    let Some((timestamp, suffix)) = stem.split_once('-') else {
        return false;
    };
    timestamp.len() == 24
        && timestamp.bytes().all(|byte| byte.is_ascii_digit())
        && suffix.len() == 32
        && suffix
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'))
}

pub fn backup(root: &Path, envelope: &Envelope, keep: usize) -> Result<PathBuf> {
    if !safe_user_path(root) {
        return Err("backupDisk");
    }
    let directory = root.join(format!("ELAR-PASS-{}", envelope.id));
    fs::create_dir_all(&directory).map_err(|_| "backupDisk")?;
    let properties = fs::symlink_metadata(&directory).map_err(|_| "backupDisk")?;
    if !properties.is_dir() || !plain_entry(&properties) {
        return Err("backupDisk");
    }
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "backupDisk")?
        .as_nanos();
    let path = directory.join(format!("backup-{now:024}-{}.elarbackup", token()?));
    write(&path, envelope).map_err(|_| "backupDisk")?;
    let mut backups = Vec::new();
    for entry in fs::read_dir(&directory).map_err(|_| "backupRetention")? {
        let entry = entry.map_err(|_| "backupRetention")?;
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if managed_backup_name(&name)
            && fs::symlink_metadata(entry.path())
                .is_ok_and(|metadata| metadata.is_file() && plain_entry(&metadata))
            && read(&entry.path()).is_ok_and(|candidate| candidate.id == envelope.id)
        {
            backups.push(entry.path());
        }
    }
    backups.sort();
    backups.retain(|entry| entry != &path);
    let remove = backups.len().saturating_sub(keep.saturating_sub(1));
    for previous in backups.iter().take(remove) {
        fs::remove_file(previous).map_err(|_| "backupRetention")?;
    }
    Ok(path)
}
