// Liste des commandes de l'application (`generate_handler!` dans `src/lib.rs`).
// Sans `AppManifest`, ces commandes échappaient à toute ACL : chaque fenêtre pouvait toutes les appeler.
// Avec lui, une commande n'est accessible qu'aux fenêtres dont la capability l'autorise
// (`allow-<commande>` dans `capabilities/*.json`). Toute commande ajoutée ici doit aussi l'être là.
const COMMANDS: &[&str] = &[
    "platform_info",
    "get_system_locale",
    "window_minimize",
    "window_toggle_maximize",
    "window_is_maximized",
    "window_close",
    "window_start_dragging",
    "get_launch_at_startup",
    "set_launch_at_startup",
    "get_window_behavior",
    "set_window_behavior",
    "set_tray_labels",
    "open_second_display_window",
    "close_second_display_window",
    "scan_paths",
    "detect_default_photo_folders",
    "watch_folders",
    "take_pending_open_files",
    "read_text_file",
    "read_binary_file",
    "delete_source_file",
    "list_recent_psd_files",
    "list_system_fonts",
    "export_kaona_shared_lut",
    "list_kaona_shared_luts",
    "save_text_file",
    "write_xmp_sidecar",
    "write_binary_file_atomic",
    "write_text_file_atomic",
    "detect_removable_dcim_volumes",
    "transfer_import_files",
    "download_and_launch_update",
    "save_binary_export",
    "save_video_export",
    "write_binary_file_raw",
    "reveal_in_file_manager",
    "convert_dng_1_4",
    "import_lrcat_catalog",
    "export_kaona_create_bundle",
    "list_kaona_create_bundles",
    "develop_raw_sensor_rgba16f",
    "inspect_raw_sensor_info",
    "batch_rename_files_on_disk",
    "check_and_relink_missing_files",
    "pick_paths",
    "take_dropped_paths",
    "request_path_access",
    "authorize_network_origin",
    "set_immich_credentials",
    "clear_immich_credentials",
    "immich_credentials_status",
    "immich_api",
    "db_execute",
    "db_select",
    "secret_get",
    "secret_set",
    "secret_delete",
];

/// Variables d'adresse du build : l'environnement d'abord, puis `.env.local` à la racine du dépôt
/// (ignoré par git, modèle `.env.example`). Une valeur vide ou invalide compte comme absente.
const SERVICE_VARS: [(&str, &str); 3] = [
    ("VITE_KAONA_API", "KAONA_API_ORIGIN"),
    ("VITE_KAONA_OS", "KAONA_OS_ORIGIN"),
    ("VITE_KAONA_SITE", "KAONA_SITE_ORIGIN"),
];

fn read_local_env(path: &std::path::Path) -> std::collections::HashMap<String, String> {
    let mut out = std::collections::HashMap::new();
    let Ok(text) = std::fs::read_to_string(path) else { return out };
    for line in text.lines() {
        let line = line.trim();
        if line.starts_with('#') {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else { continue };
        let value = value.trim().trim_matches(|c| c == '"' || c == '\'');
        out.insert(key.trim().to_string(), value.to_string());
    }
    out
}

/// `https://hôte` (hôte en minuscules, sans chemin, port ni identifiants) ; `None` pour tout le reste.
fn clean_origin(raw: &str) -> Option<String> {
    let rest = raw.trim().trim_end_matches('/').strip_prefix("https://")?;
    let ok = !rest.is_empty()
        && rest.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
        && rest.contains('.')
        && !rest.starts_with(['.', '-'])
        && !rest.ends_with(['.', '-']);
    ok.then(|| format!("https://{}", rest.to_ascii_lowercase()))
}

/// Écrit `capabilities/services.generated.json` (ignoré par git) : les hôtes configurés pour l'ouverture
/// de liens et les requêtes HTTP. Sans adresse configurée le fichier n'existe pas et la fenêtre n'a
/// aucune de ces deux permissions : tout est refusé.
fn write_service_capability(api: Option<&str>, os: Option<&str>, site: Option<&str>) {
    let path = std::path::Path::new("capabilities").join("services.generated.json");
    let mut permissions = Vec::new();
    let mut open = Vec::new();
    if let Some(api) = api {
        open.push(format!("{{ \"url\": \"{api}/*\" }}"));
    }
    if let Some(site) = site {
        open.push(format!("{{ \"url\": \"{site}/id/approve*\" }}"));
    }
    if !open.is_empty() {
        permissions.push(format!("{{ \"identifier\": \"opener:allow-open-url\", \"allow\": [{}] }}", open.join(", ")));
    }
    let http: Vec<String> = [api, os].iter().flatten().map(|o| format!("{{ \"url\": \"{o}/*\" }}")).collect();
    if !http.is_empty() {
        permissions.push(format!("{{ \"identifier\": \"http:default\", \"allow\": [{}] }}", http.join(", ")));
    }
    if permissions.is_empty() {
        let _ = std::fs::remove_file(&path);
        return;
    }
    let body = format!(
        "{{\n  \"$schema\": \"../gen/schemas/desktop-schema.json\",\n  \"identifier\": \"services\",\n  \"description\": \"Hôtes Kaona configurés au build (généré par build.rs, ne pas modifier).\",\n  \"windows\": [\"main\"],\n  \"permissions\": [\n    {}\n  ]\n}}\n",
        permissions.join(",\n    ")
    );
    if std::fs::read_to_string(&path).map(|old| old != body).unwrap_or(true) {
        std::fs::write(&path, body).expect("écriture de la capacité des services");
    }
}

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    let local_path = std::path::Path::new("..").join(".env.local");
    if local_path.exists() {
        println!("cargo:rerun-if-changed={}", local_path.display());
    }
    let local = read_local_env(&local_path);
    let mut found: [Option<String>; 3] = [None, None, None];
    for (i, (var, rust_var)) in SERVICE_VARS.iter().enumerate() {
        println!("cargo:rerun-if-env-changed={var}");
        let raw = std::env::var(var).ok().filter(|v| !v.trim().is_empty()).or_else(|| local.get(*var).cloned());
        if let Some(origin) = raw.as_deref().and_then(clean_origin) {
            println!("cargo:rustc-env={rust_var}={origin}");
            found[i] = Some(origin);
        }
    }
    write_service_capability(found[0].as_deref(), found[1].as_deref(), found[2].as_deref());
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("échec de tauri-build");
}
