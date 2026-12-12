fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "vault_request",
        "vault_copy",
        "desktop_action",
        "check_release",
        "preview_import",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to build ELAR PASS");
}
