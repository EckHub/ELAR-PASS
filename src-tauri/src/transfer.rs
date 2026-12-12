use crate::{
    vault::{disk, wipe_json, Request},
    AppVault,
};
use serde::Serialize;
use std::{fs::File, io::Read, path::Path};
use tauri::{Manager, WebviewWindow};
use zeroize::{Zeroize, Zeroizing};

#[derive(Serialize)]
struct Row {
    name: String,
    username: String,
    email: String,
    password: String,
    url: String,
    notes: String,
}

impl Drop for Row {
    fn drop(&mut self) {
        self.name.zeroize();
        self.username.zeroize();
        self.email.zeroize();
        self.password.zeroize();
        self.url.zeroize();
        self.notes.zeroize();
    }
}

fn parse_csv(data: &str, format: &str) -> Result<Vec<Row>, &'static str> {
    let header = data.lines().next().ok_or("importInvalid")?;
    let separator = if header.contains('\t') {
        b'\t'
    } else if !header.contains(',') && header.contains(';') {
        b';'
    } else {
        b','
    };
    let mut csv = csv::ReaderBuilder::new()
        .delimiter(separator)
        .flexible(true)
        .from_reader(data.as_bytes());
    let headers: Vec<_> = csv
        .headers()
        .map_err(|_| "importInvalid")?
        .iter()
        .map(|name| {
            name.chars()
                .filter(|character| character.is_ascii_alphanumeric())
                .collect::<String>()
                .to_ascii_lowercase()
        })
        .collect();
    let index = |aliases: &[&str]| {
        aliases
            .iter()
            .find_map(|alias| headers.iter().position(|name| name == alias))
    };
    let password =
        index(&["loginpassword", "password", "pass", "parola"]).ok_or("importInvalid")?;
    let name = index(&["name", "title", "label", "account", "etiket"]);
    let username = index(&["loginusername", "username", "user", "login", "kullaniciadi"]);
    let email = index(&["email", "eposta"]);
    let url = index(&["loginuri", "url", "website", "uri", "site", "link"]);
    let notes = index(&["notes", "note", "description", "comment"]);
    let kind = index(&["type"]);
    let mut rows = Vec::new();
    for record in csv.records() {
        let record = record.map_err(|_| "importInvalid")?;
        let get = |i: Option<usize>| i.and_then(|i| record.get(i)).unwrap_or("").to_owned();
        if format == "bitwarden" && kind.is_some() && get(kind) != "login" {
            continue;
        }
        let row = Row {
            name: get(name),
            username: get(username),
            email: get(email),
            password: get(Some(password)),
            url: get(url),
            notes: get(notes),
        };
        if !row.name.trim().is_empty()
            || !row.username.trim().is_empty()
            || !row.email.trim().is_empty()
            || !row.url.trim().is_empty()
        {
            if rows.len() == 5000 {
                return Err("importTooLarge");
            }
            rows.push(row);
        }
    }
    if rows.is_empty() {
        Err("importInvalid")
    } else {
        Ok(rows)
    }
}

fn parse(data: &str, format: &str) -> Result<Vec<Row>, &'static str> {
    let data = data.trim_start_matches('\u{feff}');
    if format != "bitwarden" || !data.trim_start().starts_with('{') {
        return parse_csv(data, format);
    }
    let mut value: serde_json::Value = serde_json::from_str(data).map_err(|_| "importInvalid")?;
    let result = bitwarden_rows(&value);
    wipe_json(&mut value);
    result
}

fn bitwarden_rows(value: &serde_json::Value) -> Result<Vec<Row>, &'static str> {
    let items = value["items"].as_array().ok_or("importInvalid")?;
    let mut rows = Vec::new();
    for item in items
        .iter()
        .filter(|item| item["type"] == 1 && item["login"].is_object())
    {
        if rows.len() == 5000 {
            return Err("importTooLarge");
        }
        let get = |value: &serde_json::Value| value.as_str().unwrap_or("").to_owned();
        let url = item["login"]["uris"]
            .as_array()
            .and_then(|list| list.first())
            .map(|uri| get(&uri["uri"]))
            .unwrap_or_default();
        rows.push(Row {
            name: get(&item["name"]),
            username: get(&item["login"]["username"]),
            email: String::new(),
            password: get(&item["login"]["password"]),
            url,
            notes: get(&item["notes"]),
        });
    }
    if rows.is_empty() {
        Err("importInvalid")
    } else {
        Ok(rows)
    }
}

#[tauri::command]
pub async fn preview_import(
    window: WebviewWindow,
    token: String,
    path: String,
    format: String,
) -> Result<serde_json::Value, &'static str> {
    if window.label() != "main"
        || !matches!(
            format.as_str(),
            "chrome" | "edge" | "firefox" | "bitwarden" | "keepassxc" | "csv"
        )
    {
        return Err("locked");
    }
    let vault = window.state::<AppVault>().0.clone()?;
    tauri::async_runtime::spawn_blocking(move || {
        let authorize = || -> Result<(), &'static str> {
            vault.store()?.execute(
                Request::Touch {
                    token: token.clone(),
                },
                &vault.windows_locked,
            )?;
            Ok(())
        };
        authorize()?;
        let path = Path::new(&path);
        if !disk::safe_user_path(path) || !path.metadata().is_ok_and(|metadata| metadata.is_file())
        {
            return Err("importInvalid");
        }
        let mut data = Zeroizing::new(Vec::new());
        const LIMIT: usize = 8 * 1024 * 1024;
        File::open(path)
            .map_err(|_| "disk")?
            .take(LIMIT as u64 + 1)
            .read_to_end(&mut data)
            .map_err(|_| "disk")?;
        if data.len() > LIMIT {
            return Err("importTooLarge");
        }
        let rows = parse(
            std::str::from_utf8(&data).map_err(|_| "importInvalid")?,
            &format,
        )?;
        authorize()?;
        serde_json::to_value(rows).map_err(|_| "importInvalid")
    })
    .await
    .map_err(|_| "unavailable")?
}

#[cfg(test)]
#[test]
fn reads_common_browser_and_manager_exports() {
    let examples = [
        ("chrome", "name,url,username,password,note\nDEMO,https://example.invalid,u,p,n"),
        ("edge", "name,url,username,password\nDEMO,https://example.invalid,u,p"),
        ("firefox", "url,username,password,guid\nhttps://example.invalid,u,p,1"),
        ("bitwarden", "type,name,login_uri,login_username,login_password\nlogin,DEMO,https://example.invalid,u,p\nnote,Skip,,,"),
        ("keepassxc", "Group,Title,Username,Password,URL,Notes\nRoot,DEMO,u,p,https://example.invalid,fixture"),
        ("csv", "\u{feff}label;website;login;pass;notes\nDEMO;https://example.invalid;u;p;\"two\nlines\""),
        ("bitwarden", r#"{"items":[{"type":1,"name":"DEMO","login":{"username":"u","password":"p","uris":[{"uri":"https://example.invalid"}]}}]}"#),
    ];
    for (format, text) in examples {
        let entries = parse(text, format).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].username, "u");
        assert_eq!(entries[0].password, "p");
    }
    assert!(parse("not,a,password export", "csv").is_err());
}
