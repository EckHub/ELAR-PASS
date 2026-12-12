use serde_json::{json, Value};
use std::time::{Duration, Instant};
use tauri::{Url, WebviewWindow};

const HUB: &str = "https://eckhub.com/";
const LICENSE: &str = "https://www.gnu.org/licenses/gpl-3.0.html";
const REPOSITORY: &str = "https://github.com/EckHub/ELAR-PASS";
const RELEASE_API: &str = "https://api.github.com/repos/EckHub/ELAR-PASS/releases/latest";

pub fn public_address(address: &str) -> Option<Url> {
    let url = Url::parse(address).ok()?;
    if url.scheme() != "https" || !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    url.host()?;
    Some(url)
}

pub fn links() -> Value {
    json!({ "repository": REPOSITORY, "hub": HUB, "license": LICENSE })
}

pub fn allowed_link(address: &Url) -> bool {
    if [HUB, LICENSE].contains(&address.as_str()) {
        return true;
    }
    address
        .as_str()
        .strip_prefix(REPOSITORY)
        .is_some_and(|suffix| matches!(suffix, "" | "/issues" | "/pulls" | "/releases"))
}

#[tauri::command]
pub async fn check_release(window: WebviewWindow) -> Result<Option<String>, &'static str> {
    if window.label() != "main" {
        return Err("update");
    }
    tauri::async_runtime::spawn_blocking(move || {
        let url = public_address(RELEASE_API).ok_or("update")?;
        let (_, data) = fetch(
            url,
            512 * 1024,
            Instant::now() + Duration::from_secs(15),
            Some("api.github.com"),
        )?;
        let release: Value = serde_json::from_slice(&data).map_err(|_| "update")?;
        let tag = release["tag_name"].as_str().ok_or("update")?;
        let latest = release_version(tag).ok_or("update")?;
        let installed = release_version(env!("CARGO_PKG_VERSION")).ok_or("update")?;
        Ok((latest > installed).then(|| tag.to_owned()))
    })
    .await
    .map_err(|_| "update")?
}

fn release_version(tag: &str) -> Option<[u32; 3]> {
    let version = tag.strip_prefix('v').unwrap_or(tag);
    let version = version
        .split_once('+')
        .map_or(version, |(number, _)| number);
    let parts: Vec<_> = version
        .split('.')
        .map(|part| part.parse::<u32>())
        .collect::<Result<_, _>>()
        .ok()?;
    parts.try_into().ok()
}

pub fn favicon(address: &str) -> Result<Vec<u8>, &'static str> {
    let url = public_address(address).ok_or("favicon")?;
    let deadline = Instant::now() + Duration::from_secs(15);
    find_favicon(url, |url, bytes| fetch(url, bytes, deadline, None)).ok_or("favicon")
}

const ICON_BYTES: usize = 1024 * 1024;

fn favicon_target(mut url: Url) -> Option<Url> {
    let host = url.domain()?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port_or_known_default() != Some(443)
        || !host.contains('.')
        || host.ends_with('.')
        || [".local", ".localhost", ".internal"]
            .iter()
            .any(|suffix| host.ends_with(suffix))
    {
        return None;
    }
    url.set_query(None);
    url.set_fragment(None);
    Some(url)
}

fn find_favicon(
    url: Url,
    mut request: impl FnMut(Url, usize) -> Result<(Url, Vec<u8>), &'static str>,
) -> Option<Vec<u8>> {
    let mut home = favicon_target(url)?;
    home.set_path("/");
    if let Ok((page, html)) = request(home.clone(), 512 * 1024) {
        if let Some(icon) = declared_icons(&page, &html)
            .into_iter()
            .find_map(|url| load_icon(url, &mut request))
        {
            return Some(icon);
        }
        if let Some(canonical) = favicon_target(page) {
            home = canonical;
        }
    }
    home.set_path("/favicon.ico");
    load_icon(home, &mut request)
}

fn declared_icons(page: &Url, html: &[u8]) -> Vec<Url> {
    let doc = dom_query::Document::from(String::from_utf8_lossy(html).into_owned());
    let base = doc
        .select_single("head base[href]")
        .attr("href")
        .and_then(|href| page.join(&href).ok())
        .and_then(favicon_target)
        .unwrap_or_else(|| page.clone());
    let mut icons = Vec::new();
    for link in doc.select("head link[rel][href]").iter() {
        let rel = link.attr_or("rel", "");
        let kind = rel.split_ascii_whitespace().find_map(|token| {
            if token.eq_ignore_ascii_case("icon") {
                Some(0)
            } else if token.eq_ignore_ascii_case("apple-touch-icon")
                || token.eq_ignore_ascii_case("apple-touch-icon-precomposed")
            {
                Some(1)
            } else {
                None
            }
        });
        let href = link.attr_or("href", "");
        if let Some(priority) = kind {
            if href.trim().is_empty()
                || link
                    .attr_or("type", "")
                    .eq_ignore_ascii_case("image/svg+xml")
            {
                continue;
            }
            if let Some(url) = base.join(&href).ok().and_then(favicon_target) {
                if !url.path().to_ascii_lowercase().ends_with(".svg")
                    && !icons.iter().any(|(_, existing)| existing == &url)
                {
                    icons.push((priority, url));
                }
            }
        }
        if icons.len() >= 32 {
            break;
        }
    }
    icons.sort_by_key(|(priority, _)| *priority);
    icons.into_iter().take(4).map(|(_, url)| url).collect()
}

fn load_icon(
    url: Url,
    request: &mut impl FnMut(Url, usize) -> Result<(Url, Vec<u8>), &'static str>,
) -> Option<Vec<u8>> {
    let (_, bytes) = request(url, ICON_BYTES).ok()?;
    let supported = bytes.starts_with(b"\x89PNG\r\n\x1a\n")
        || bytes.starts_with(b"\xff\xd8\xff")
        || bytes.starts_with(b"\x00\x00\x01\x00")
        || bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP");
    (supported && bytes.len() <= ICON_BYTES).then_some(bytes)
}

#[cfg(windows)]
fn fetch(
    mut url: Url,
    max_bytes: usize,
    deadline: Instant,
    only_host: Option<&str>,
) -> Result<(Url, Vec<u8>), &'static str> {
    use std::{
        io::Read,
        net::{IpAddr, ToSocketAddrs},
        os::windows::process::CommandExt,
        path::PathBuf,
        process::{Command, Stdio},
    };

    let system = PathBuf::from(std::env::var_os("SystemRoot").ok_or("network")?);
    let curl = system.join("System32").join("curl.exe");
    for _ in 0..4 {
        url = favicon_target(url).ok_or("network")?;
        let host = url
            .domain()
            .filter(|host| only_host.is_none_or(|allowed| *host == allowed))
            .ok_or("network")?;
        if Instant::now() >= deadline {
            return Err("network");
        }
        let answers: Vec<_> = (host, 443)
            .to_socket_addrs()
            .map_err(|_| "network")?
            .collect();
        if answers.is_empty() || answers.iter().any(|answer| !public_ip(answer.ip())) {
            return Err("network");
        }
        let ip = match answers
            .iter()
            .find(|answer| answer.is_ipv4())
            .unwrap_or(&answers[0])
            .ip()
        {
            IpAddr::V4(ip) => ip.to_string(),
            IpAddr::V6(ip) => format!("[{ip}]"),
        };
        let remaining = deadline
            .saturating_duration_since(Instant::now())
            .min(Duration::from_secs(6));
        if remaining < Duration::from_millis(100) {
            return Err("network");
        }
        let seconds = format!("{:.3}", remaining.as_secs_f64());
        let mut child = Command::new(&curl)
            .creation_flags(0x08000000)
            .args([
                "--disable",
                "--silent",
                "--globoff",
                "--noproxy",
                "*",
                "--proto",
                "=https",
                "--connect-timeout",
                "3",
                "--max-time",
                &seconds,
                "--max-filesize",
                &max_bytes.to_string(),
                "--resolve",
                &format!("{host}:443:{ip}"),
                "--user-agent",
                "ELAR-PASS",
                "--write-out",
                "%{stderr}%{http_code}\n%{redirect_url}",
                "--url",
                url.as_str(),
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|_| "network")?;
        let mut stderr = child.stderr.take().ok_or("network")?.take(8193);
        let metadata = std::thread::spawn(move || {
            let mut value = String::new();
            stderr.read_to_string(&mut value).map_err(|_| "network")?;
            if value.len() > 8192 {
                return Err("network");
            }
            Ok(value)
        });
        let mut body = Vec::new();
        let read = child
            .stdout
            .take()
            .ok_or("network")?
            .take(max_bytes as u64 + 1)
            .read_to_end(&mut body);
        if read.is_err() || body.len() > max_bytes {
            let _ = child.kill();
            let _ = child.wait();
            let _ = metadata.join();
            return Err("network");
        }
        let status = child.wait().map_err(|_| "network")?;
        let meta = metadata.join().map_err(|_| "network")??;
        if !status.success() {
            return Err("network");
        }
        let (status, redirect) = meta.split_once('\n').ok_or("network")?;
        match status {
            "200" => return Ok((url, body)),
            "301" | "302" | "303" | "307" | "308" if !redirect.is_empty() => {
                url = public_address(redirect).ok_or("network")?;
            }
            _ => return Err("network"),
        }
    }
    Err("network")
}

#[cfg(not(windows))]
fn fetch(_: Url, _: usize, _: Instant, _: Option<&str>) -> Result<(Url, Vec<u8>), &'static str> {
    Err("network")
}

#[cfg(any(windows, test))]
fn public_ip(ip: std::net::IpAddr) -> bool {
    use std::net::IpAddr;
    match ip {
        IpAddr::V4(ip) => {
            let [a, b, c, _] = ip.octets();
            !matches!(
                (a, b, c),
                (0 | 10 | 127 | 224..=255, _, _)
                    | (100, 64..=127, _)
                    | (169, 254, _)
                    | (172, 16..=31, _)
                    | (192, 0 | 168, _)
                    | (192, 88, 99)
                    | (198, 18 | 19, _)
                    | (198, 51, 100)
                    | (203, 0, 113)
            )
        }
        IpAddr::V6(ip) => {
            let [a, b, ..] = ip.segments();
            (0x2000..=0x3fff).contains(&a)
                && a != 0x2002
                && a != 0x3fff
                && !(a == 0x2001 && (b < 0x0200 || b == 0x0db8))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn project_links_and_release_api_point_to_the_same_repository() {
        assert_eq!(links()["repository"], "https://github.com/EckHub/ELAR-PASS");
        for suffix in ["", "/issues", "/pulls", "/releases"] {
            assert!(allowed_link(
                &public_address(&format!("{REPOSITORY}{suffix}")).unwrap()
            ));
        }
        assert!(!allowed_link(
            &public_address("https://github.com/EckHub/ELAR-PASS-other").unwrap()
        ));
        let api = public_address(RELEASE_API).unwrap();
        assert_eq!(api.host_str(), Some("api.github.com"));
        assert_eq!(api.path(), "/repos/EckHub/ELAR-PASS/releases/latest");
    }

    #[test]
    fn only_public_https_targets_are_eligible() {
        for address in [
            "127.0.0.1",
            "10.0.0.1",
            "100.64.0.2",
            "169.254.169.254",
            "::1",
            "::ffff:127.0.0.1",
            "fc00::1",
            "fe80::1",
            "2002:7f00:1::1",
            "192.0.2.5",
        ] {
            assert!(!public_ip(address.parse().unwrap()));
        }
        assert!(public_ip("1.1.1.1".parse().unwrap()));
        assert!(public_ip("2606:4700::1111".parse().unwrap()));
        assert!(public_address("http://example.org").is_none());
        assert!(public_address("https://user:pass@example.org").is_none());
    }

    #[test]
    fn release_tags_compare_numerically() {
        assert!(release_version("v0.10.0") > release_version("0.9.8"));
        assert!(release_version("v0.2.0-beta").is_none());
    }

    #[test]
    fn favicon_follows_declared_raster_and_keeps_request_parameters_private() {
        let mut visited = Vec::new();
        let icon = b"\x89PNG\r\n\x1a\nfixture".to_vec();
        let returned = find_favicon(
            public_address("https://site.example/private?session=fixture#fragment").unwrap(),
            |url, limit| {
                visited.push(url.to_string());
                match url.as_str() {
                    "https://site.example/" => {
                        assert_eq!(limit, 512 * 1024);
                        Ok((
                            public_address("https://www.site.example/en/").unwrap(),
                            br#"<head>
                            <link rel='icon' href='https://127.0.0.1/private'>
                            <link rel='icon' href='https://blocked.local/local.png'>
                            <link rel='icon' href='http://cdn.example/insecure.png'>
                            <link rel='icon' href='https://cdn.example:8443/other-port.png'>
                            <link rel='icon' href='symbol.svg'>
                            <link rel='apple-touch-icon' href='/apple.png'>
                            <link rel='shortcut ICON' href='assets/site.png?v=17&amp;token=fixture'>
                        </head>"#
                                .to_vec(),
                        ))
                    }
                    "https://www.site.example/en/assets/site.png" => {
                        assert_eq!(limit, ICON_BYTES);
                        Ok((url, icon.clone()))
                    }
                    _ => Err("unexpected"),
                }
            },
        );
        assert_eq!(returned, Some(icon));
        assert_eq!(
            visited,
            [
                "https://site.example/",
                "https://www.site.example/en/assets/site.png"
            ]
        );
    }

    #[test]
    fn favicon_falls_back_when_declared_file_is_not_a_raster() {
        let url = public_address("https://site.example/").unwrap();
        let icon = b"\x00\x00\x01\x00fixture".to_vec();
        let returned = find_favicon(url, |url, _| match url.path() {
            "/" => Ok((
                public_address("https://canonical.example/").unwrap(),
                br#"<link rel='icon' href='invalid.png'>"#.to_vec(),
            )),
            "/invalid.png" => Ok((url, b"<html>not a raster</html>".to_vec())),
            "/favicon.ico" if url.domain() == Some("canonical.example") => Ok((url, icon.clone())),
            _ => Err("unexpected"),
        });
        assert_eq!(returned, Some(icon));
    }
}
