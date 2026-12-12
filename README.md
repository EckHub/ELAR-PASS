<div align="center">
  <img src="docs/images/banner.webp" alt="ELAR PASS — promotional illustration" width="100%">
  <h1>ELAR PASS</h1>
  <p><strong>Your accounts. Your passwords. Your control.</strong></p>
  <p>A free, open-source, offline-first password manager for Windows.</p>
  <p>
    <img alt="Project version 0.1.1" src="https://img.shields.io/badge/version-0.1.1-514bc7">
    <img alt="Windows x64" src="https://img.shields.io/badge/Windows-x64-2563eb">
    <img alt="GPL-3.0-only" src="https://img.shields.io/badge/license-GPL--3.0--only-475569">
    <img alt="11 languages" src="https://img.shields.io/badge/languages-11-514bc7">
  </p>
  <p><a href="#installation"><strong>v0.1.1 · Release status</strong></a> · <a href="README.tr.md">Türkçe</a> · <a href="#contributing">Report an issue</a></p>
</div>

## Overview

ELAR PASS brings gaming, social, work and everyday accounts into a single encrypted vault on your device. It is built without subscriptions, advertisements, user tracking or a required cloud account. You decide where your data and backups live.

<p align="center"><img src="docs/images/vault.webp" alt="ELAR PASS light theme vault" width="88%"></p>

## Features

<table>
<tr><td width="50%" valign="top"><strong>Local encrypted vault</strong><br>AES-256-GCM encryption and Argon2id key derivation; master password and recovery key.</td><td width="50%" valign="top"><strong>Account organization</strong><br>Platform cards, multiple accounts per platform, favorites, categories, tags, notes, recovery codes and extra fields.</td></tr>
<tr><td width="50%" valign="top"><strong>Platform catalog</strong><br>300 built-in platform templates, custom platforms and categories, and configurable icons.</td><td width="50%" valign="top"><strong>Quick access</strong><br>Global shortcuts for quick search and account creation; copy credentials without opening the full vault.</td></tr>
<tr><td width="50%" valign="top"><strong>Password tools</strong><br>Password generator and local weak/reused-password analysis.</td><td width="50%" valign="top"><strong>Backup and recovery</strong><br>Encrypted manual and scheduled backups, configurable retention and restore support.</td></tr>
<tr><td width="50%" valign="top"><strong>Import and export</strong><br>CSV and unencrypted Bitwarden JSON import with preview, plus encrypted export.</td><td width="50%" valign="top"><strong>Desktop integration</strong><br>System tray, optional Windows startup, automatic locking and configurable clipboard cleanup.</td></tr>
<tr><td width="50%" valign="top"><strong>Personalization</strong><br>Light, dark and AMOLED themes; 11 interface languages.</td><td width="50%" valign="top"><strong>No ads or subscriptions</strong><br>No required cloud account.</td></tr>
</table>

## Account management

Browse your platforms and switch between saved accounts. View masked credentials, copy individual fields, and manage additional account information in the details panel.

<p align="center"><img src="docs/images/account-details.webp" alt="Account details with demonstration credentials" width="88%"></p>

## Three themes

Choose the light, dark or AMOLED appearance.

<img src="docs/images/themes.webp" alt="Dark and AMOLED theme comparison" width="100%">

## Platform catalog

Search and filter 300 built-in platform templates, or create your own platform and category.

<p align="center"><img src="docs/images/platform-catalog.webp" alt="Platform catalog" width="88%"></p>

## Quick access

The default global shortcuts are configurable. The vault must be unlocked to access credentials.

| Shortcut | Action |
| --- | --- |
| `Ctrl + Alt + F` | Quick search |
| `Ctrl + Alt + A` | Quick account creation |
| `Ctrl + Alt + P` | Open the main window |

<img src="docs/images/quick-access.webp" alt="Quick search and quick account creation" width="100%">

<details>
<summary>Full account creation form</summary>

<img src="docs/images/new-account.webp" alt="New account form" width="100%">

</details>

## Security and privacy

**Your data. Your device. Your control.**

No cloud sync · No tracking · No subscriptions

- Account records are encrypted locally using AES-256-GCM. Argon2id derives key material from the master password.
- Changing the master password requires the recovery key and rotates the data encryption key. Older backups retain their original access credentials.
- Manual and automatic locking, Windows session locking (when enabled), masked credentials and clipboard cleanup help reduce accidental exposure.
- Password strength and reuse checks run on the device. These checks do not establish that a password is uncompromised.
- No cloud synchronization, required online account, ads or telemetry. Optional website links, manually requested favicon retrieval and update checks can use the network.

<p align="center"><img src="docs/images/security.webp" alt="Local password analysis screen" width="88%"></p>

> **Security note:** ELAR PASS has not undergone an independent security audit. Keep your recovery key separate from the vault and maintain verified encrypted backups. Do not rely on this application as the sole copy of irreplaceable credentials. Optional site icon retrieval may fail for some sites.

<details>
<summary>Vault and backup details</summary>

On first launch, create a vault or restore a verified encrypted backup. The master password must be at least 12 characters. Store the recovery key shown during setup separately from the vault.

Windows stores the vault at `%LOCALAPPDATA%\com.eckhub.elarpass\vault.elarvault`. The Rust backend uses a random data key with AES-256-GCM. Argon2id derives separate keys with independent salts to wrap the same data key with the master password and the recovery key. The vault version, identifier and both key wrappers are bound to the integrity check.

Manage locking, the master password and the recovery key in General Settings. By default, the vault locks after 15 minutes of inactivity or when Windows locks. A new recovery key has 26 Base32 characters. Rotating it requires a 15-second wait and a storage confirmation, then also rotates the data key. Previous keys still work with the backups created with them.

Changing the master password requires the current recovery key. The vault is re-encrypted with a new data key and the current recovery key remains valid. Backups can still be opened with the password or recovery key in effect when they were created.

Create encrypted backups manually or on a schedule while the vault is unlocked. Backup settings let you choose the local destination, retention count and reminder. Replacing the current vault from a backup requires an unlocked vault and the backup’s master password. Older backups may contain records that have since been permanently deleted.

Closing the main window with X hides it to the system tray. From the tray you can quit, lock the vault or open a quick window. Each global shortcut can be changed or disabled. Timed clipboard clearing defaults to 30 seconds and can be disabled. Locking clears credentials copied by ELAR PASS if the clipboard still contains that copy.

The Files screen previews CSV and unencrypted Bitwarden JSON imports, flags duplicates and offers encrypted ELAR PASS exports. Anyone who can read an unencrypted export can access its contents.

</details>

## Languages

| | | |
| --- | --- | --- |
| English | Türkçe | Deutsch |
| Français | Español | Português (Brasil) |
| Русский | 日本語 | 한국어 |
| 简体中文 | 繁體中文 | |

## Installation

**v0.1.1 — Windows x64**

The links below become available when v0.1.1 is published.

[v0.1.1 release notes](https://github.com/EckHub/ELAR-PASS/releases/tag/v0.1.1) · [v0.1.1 Setup.exe](https://github.com/EckHub/ELAR-PASS/releases/download/v0.1.1/ELAR-PASS-v0.1.1-Setup.exe) (4.08 MiB)

**v0.1.0 — Preview (Windows x64)**

[Release notes and download](https://github.com/EckHub/ELAR-PASS/releases/tag/v0.1.0) · [Download Setup.exe](https://github.com/EckHub/ELAR-PASS/releases/download/v0.1.0/ELAR-PASS-v0.1.0-Setup.exe) (4.08 MiB)

The installer is unsigned; manual CSV import verification remains incomplete. You can also [build from source](#build-from-source).

ELAR PASS targets Windows x64 and uses Microsoft Edge WebView2. The installer offers Turkish and English and may trigger a Windows SmartScreen warning.

On first launch, create your master password, store your recovery key safely and configure encrypted backups. Before upgrading or uninstalling, close the app from the tray and make a verified backup. The installer is designed to preserve vault data during reinstall and uninstall.

## Build from source

<details>
<summary>Build requirements, tests and Windows installer</summary>

ELAR PASS uses Tauri 2, Rust, React, TypeScript and Vite. On Windows x64, install Node.js 24 LTS and npm, Rust 1.94 or later (`x86_64-pc-windows-msvc`), Visual Studio C++ Build Tools, the Windows SDK and Microsoft Edge WebView2. The first dependency install uses the npm and Cargo registries. [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)

Install dependencies, build the frontend and run the tests from the repository root. Tests use synthetic data.

```powershell
npm ci
npm test
npm run build
cargo test --release --locked --manifest-path src-tauri/Cargo.toml
```

Run the Windows app in development mode. The frontend listens on `127.0.0.1:1420`. Vault operations run in the Tauri app.

```powershell
npm run tauri dev
```

Build the standalone Windows executable.

```powershell
npm run tauri -- build --no-bundle -- --locked
```

To build a Windows x64 installer, set `NSIS_PATH` to the directory containing `makensis.exe` from an AMD64 Unicode NSIS distribution. Run these commands with the same Rust toolchain.

```powershell
rustup component add rust-docs
npm run build:windows
```

The installer build remaps local build paths, includes the license notices and writes the package under `src-tauri/target/windows-release/x86_64-pc-windows-msvc/release/bundle/nsis/`. Tauri may download its NSIS plugin the first time.

The [platform directory](src/data/platform-catalog.json) stores `[id, name, official HTTPS URL]` rows by category. The [original platform definitions](src/data/platforms.ts) preserve legacy IDs. Keep IDs stable because existing vaults refer to them. Builds use the checked-in icons documented in the [platform notices](src/assets/platforms/NOTICE.md). The [logo import script](tools/import-platform-logos.ps1) is only for refreshing the catalog from design candidates. Translations live in [src/i18n](src/i18n/).

About links and user-initiated update checks use [EckHub/ELAR-PASS](https://github.com/EckHub/ELAR-PASS). The platform editor normalizes site URLs to HTTPS. When a user requests a site icon, it tries the site’s declared raster icons and falls back to `/favicon.ico` when needed. Icon retrieval and update checks use Windows’ built-in curl.

</details>

## Contributing

Bug reports, translations and improvements are welcome. Use [Issues](https://github.com/EckHub/ELAR-PASS/issues) for ordinary bugs and suggestions. Never include actual passwords, recovery keys, vaults or unredacted diagnostic data. For a security vulnerability, use the repository's private vulnerability reporting if available; do not publish exploit details or secrets in a public issue.

## License and third-party assets

The ELAR PASS source code is licensed under **GPL-3.0-only**. See the [repository license](LICENSE) and third-party notices, including [platform icon notices](src/assets/platforms/NOTICE.md). Third-party assets are subject to their own rights and terms; the application's GPL license does not grant rights to third-party trademarks. Platform logos identify the corresponding services and do not imply affiliation, endorsement or partnership. Some catalog icon redistribution permissions have not been verified.

The header banner is an illustrative promotional composition. Feature screenshots use demonstration accounts and may have redacted or replaced example labels.

---

<div align="center">
  <strong>Developed by ECKHUB</strong><br>
  Free software, built without ads or subscriptions.<br>
  <a href="https://github.com/EckHub">ECKHUB on GitHub</a>
</div>
