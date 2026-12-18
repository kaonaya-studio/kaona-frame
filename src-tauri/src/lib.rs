mod catalog_db;
mod create_protocol;
pub mod cr3_lrcat;
mod db_checksum;
pub mod dng;
mod files;
mod mcp_cli;
mod menu;
mod open_files;
mod packaging;
mod raw_sensor;
mod roots;
mod scan;
mod secret_store;
mod services;
mod watch;
mod window_behavior;
mod window_places;

use serde::Serialize;
use tauri::Manager;
use tauri_plugin_sql::{Migration, MigrationKind};

const SCHEMA: &str = include_str!("../../src/db/schema.sql");

#[derive(Serialize)]
pub struct PlatformInfo {
    pub os: &'static str,
    pub arch: &'static str,
    pub desktop: bool,
    /// Canal de distribution : `direct` (installeur) ou `msix` (Microsoft Store).
    pub distribution: &'static str,
}

#[tauri::command]
fn platform_info() -> PlatformInfo {
    PlatformInfo {
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        desktop: !cfg!(any(target_os = "android", target_os = "ios")),
        distribution: packaging::distribution_channel(),
    }
}

#[tauri::command]
fn get_system_locale() -> String {
    #[cfg(target_os = "windows")]
    {
        #[link(name = "kernel32")]
        extern "system" {
            fn GetUserDefaultLocaleName(lp_locale_name: *mut u16, cch_locale_name: i32) -> i32;
        }
        let mut buf = [0u16; 85];
        let len = unsafe { GetUserDefaultLocaleName(buf.as_mut_ptr(), buf.len() as i32) };
        if len > 1 {
            let slice = &buf[..(len as usize - 1)];
            let s = String::from_utf16_lossy(slice).trim().to_string();
            if !s.is_empty() {
                return s;
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        // Sur macOS, les applications lancées depuis le Finder ou le Dock ne reçoivent pas `LANG`.
        // On interroge donc `AppleLanguages` / `AppleLocale` des préférences utilisateur macOS.
        if let Ok(out) = std::process::Command::new("defaults")
            .args(["read", "-g", "AppleLocale"])
            .output()
        {
            if out.status.success() {
                let raw = String::from_utf8_lossy(&out.stdout)
                    .trim()
                    .replace('_', "-");
                if !raw.is_empty() {
                    return raw;
                }
            }
        }
        if let Ok(out) = std::process::Command::new("defaults")
            .args(["read", "-g", "AppleLanguages"])
            .output()
        {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                for line in text.lines() {
                    let cleaned = line
                        .trim()
                        .trim_matches(&['(', ')', '"', ',', ' '][..])
                        .replace('_', "-");
                    if cleaned.len() >= 2 {
                        return cleaned;
                    }
                }
            }
        }
    }
    for var in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Ok(val) = std::env::var(var) {
            let cleaned = val.split('.').next().unwrap_or("").replace('_', "-").trim().to_string();
            if !cleaned.is_empty() && cleaned.to_lowercase() != "c" && cleaned.to_lowercase() != "posix" {
                return cleaned;
            }
        }
    }
    "en-US".to_string()
}

#[tauri::command]
fn window_minimize(app: tauri::AppHandle) {
    window_behavior::minimize_main(&app);
}

#[tauri::command]
fn window_toggle_maximize(app: tauri::AppHandle) -> bool {
    if let Some(win) = app.get_webview_window("main") {
        let is_max = win.is_maximized().unwrap_or(false);
        if is_max {
            let _ = win.unmaximize();
            return false;
        } else {
            let _ = win.maximize();
            return true;
        }
    }
    false
}

#[tauri::command]
fn window_is_maximized(app: tauri::AppHandle) -> bool {
    if let Some(win) = app.get_webview_window("main") {
        return win.is_maximized().unwrap_or(false);
    }
    false
}

#[tauri::command]
fn window_close(app: tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.close();
    }
}

#[tauri::command]
fn window_start_dragging(app: tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.start_dragging();
    }
}

#[tauri::command]
fn get_launch_at_startup() -> bool {
    if packaging::is_msix_packaged() {
        return false;
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        if let Ok(out) = std::process::Command::new("reg")
            .args([
                "query",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "KaonaDarkroom",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            return out.status.success();
        }
        false
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            let plist = std::path::PathBuf::from(home)
                .join("Library/LaunchAgents/com.kaona.darkroom.plist");
            return plist.exists();
        }
        false
    }
    #[cfg(target_os = "linux")]
    {
        let base = std::env::var("XDG_CONFIG_HOME")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|_| {
                std::path::PathBuf::from(std::env::var("HOME").unwrap_or_default()).join(".config")
            });
        base.join("autostart/kaona-darkroom.desktop").exists()
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        false
    }
}

#[tauri::command]
fn set_launch_at_startup(enabled: bool) -> Result<bool, String> {
    if packaging::is_msix_packaged() {
        return if enabled { Err(packaging::MSIX_STARTUP_REFUSED.into()) } else { Ok(false) };
    }
    let exe_path = std::env::current_exe()
        .map_err(|e| format!("Impossible de résoudre le chemin de l'exécutable : {e}"))?;
    let exe_str = exe_path.to_string_lossy().to_string();

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let mut cmd = std::process::Command::new("reg");
        cmd.creation_flags(CREATE_NO_WINDOW);
        if enabled {
            let quoted = format!("\"{}\"", exe_str);
            let status = cmd
                .args([
                    "add",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "KaonaDarkroom",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &quoted,
                    "/f",
                ])
                .status()
                .map_err(|e| format!("Erreur reg add : {e}"))?;
            if !status.success() {
                return Err("Impossible d'activer le lancement au démarrage Windows.".into());
            }
        } else {
            let _ = cmd
                .args([
                    "delete",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "KaonaDarkroom",
                    "/f",
                ])
                .status();
        }
        Ok(enabled)
    }

    #[cfg(target_os = "macos")]
    {
        let home = std::env::var("HOME").map_err(|_| "Variable HOME introuvable".to_string())?;
        let dir = std::path::PathBuf::from(home).join("Library/LaunchAgents");
        let plist = dir.join("com.kaona.darkroom.plist");
        if enabled {
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let content = format!(
                "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\">\n<dict>\n  <key>Label</key>\n  <string>com.kaona.darkroom</string>\n  <key>ProgramArguments</key>\n  <array>\n    <string>{}</string>\n  </array>\n  <key>RunAtLoad</key>\n  <true/>\n</dict>\n</plist>\n",
                exe_str
            );
            std::fs::write(&plist, content).map_err(|e| e.to_string())?;
        } else if plist.exists() {
            let _ = std::fs::remove_file(&plist);
        }
        Ok(enabled)
    }

    #[cfg(target_os = "linux")]
    {
        let base = std::env::var("XDG_CONFIG_HOME")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|_| {
                std::path::PathBuf::from(std::env::var("HOME").unwrap_or_default()).join(".config")
            });
        let dir = base.join("autostart");
        let desktop = dir.join("kaona-darkroom.desktop");
        if enabled {
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let content = format!(
                "[Desktop Entry]\nType=Application\nName=Kaona Frame\nExec=\"{}\"\nTerminal=false\nX-GNOME-Autostart-enabled=true\n",
                exe_str
            );
            std::fs::write(&desktop, content).map_err(|e| e.to_string())?;
        } else if desktop.exists() {
            let _ = std::fs::remove_file(&desktop);
        }
        Ok(enabled)
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        let _ = (enabled, exe_str);
        Ok(false)
    }
}

/// Commande `async` : sous Windows, une commande synchrone s'exécute sur le thread principal,
/// et y créer une fenêtre WebView2 bloque l'application (gel observé à l'ouverture du second écran).
#[tauri::command]
async fn open_second_display_window(app: tauri::AppHandle) -> Result<bool, String> {
    if let Some(existing) = app.get_webview_window("second-display") {
        let _ = existing.unminimize();
        let _ = existing.show();
        let _ = existing.set_focus();
        return Ok(true);
    }
    let builder = tauri::WebviewWindowBuilder::new(
        &app,
        "second-display",
        tauri::WebviewUrl::App("index.html?secondDisplay=1".into()),
    )
    .title("Kaona Frame — Moniteur Secondaire")
    .inner_size(1280.0, 820.0)
    .min_inner_size(640.0, 420.0)
    .resizable(true)
    .decorations(true);

    let win = builder
        .build()
        .map_err(|e| format!("Impossible d'ouvrir la fenêtre secondaire : {}", e))?;

    // Positionner automatiquement sur le 2e moniteur physique s'il existe
    if let Ok(monitors) = app.available_monitors() {
        let main_monitor_name = app
            .get_webview_window("main")
            .and_then(|m| m.current_monitor().ok().flatten())
            .and_then(|m| m.name().map(|s| s.to_string()));
        if let Some(secondary) = monitors
            .iter()
            .find(|m| m.name().map(|s| s.to_string()) != main_monitor_name)
        {
            let pos = secondary.position();
            let _ = win.set_position(tauri::PhysicalPosition::new(pos.x + 48, pos.y + 48));
        }
    }
    let _ = win.show();
    let _ = win.set_focus();
    Ok(true)
}

#[tauri::command]
fn close_second_display_window(app: tauri::AppHandle) -> bool {
    if let Some(existing) = app.get_webview_window("second-display") {
        let _ = existing.close();
        return true;
    }
    false
}

/// Port du serveur Vite en développement (`build.devUrl` de `tauri.conf.json`).
const DEV_SERVER_PORT: u16 = 1425;

/// Garde de navigation : la fenêtre ne charge que l'application embarquée
/// (`tauri://localhost` sous macOS / Linux, `http(s)://tauri.localhost` sous Windows)
/// ou le serveur Vite local en développement. Un lien, un formulaire ou une redirection
/// injectés dans l'interface ne peuvent donc pas amener une page distante dans la webview,
/// où elle aurait accès aux commandes IPC.
fn is_app_navigation_url(url: &tauri::Url, dev: bool) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" | "https" => match url.host_str() {
            Some("tauri.localhost") => url.port().is_none(),
            Some("localhost") => dev && url.scheme() == "http" && url.port() == Some(DEV_SERVER_PORT),
            _ => false,
        },
        // Studio Animate : sous macOS et Linux, wry passe aussi les
        // navigations des sous-cadres à cette garde. Sous Windows, elle ne voit que le cadre
        // principal, et `http://kaona-create.localhost` y reste donc refusé.
        // Le cadre du studio n'a pas `allow-top-navigation` ni `allow-popups` : il ne peut pas
        // faire naviguer la fenêtre vers sa propre origine.
        "kaona-create" => url.host_str() == Some("localhost") && url.port().is_none(),
        "about" => url.as_str() == "about:blank",
        // `blob:<origine>/<uuid>` : objet créé par l'application elle-même (téléchargement par lien).
        // Accepté seulement si l'origine interne est celle de l'application.
        "blob" => tauri::Url::parse(url.path())
            .map(|inner| inner.scheme() != "blob" && is_app_navigation_url(&inner, dev))
            .unwrap_or(false),
        _ => false,
    }
}

fn navigation_guard_plugin() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::<tauri::Wry>::new("navigation-guard")
        .on_navigation(|_webview, url| is_app_navigation_url(url, tauri::is_dev()))
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if mcp_cli::try_handle_cli_or_mcp_from_env() {
        return;
    }

    let migrations = vec![Migration {
        version: 1,
        description: "create_kaona_darkroom_schema",
        sql: SCHEMA,
        kind: MigrationKind::Up,
    }];

    let mut builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let paths = open_files::collect_from_argv_with_cwd(&argv, Some(&cwd));
            // Relancée alors qu'elle est cachée (zone de notification, démarrage réduit) : on la rouvre.
            window_behavior::show_main(app);
            open_files::push_and_notify(app, paths);
        }));
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_http::init())
        .plugin(navigation_guard_plugin())
        .plugin(window_places::plugin())
        .plugin(db_checksum::plugin(SCHEMA))
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:kaona-darkroom.db", migrations)
                .build(),
        )
        .manage(watch::WatchState::default())
        .manage(window_behavior::BehaviorState::default())
        // Aperçus Immich servis par Rust : la clé API ne passe jamais dans une URL.
        .register_asynchronous_uri_scheme_protocol("immich", roots::handle_immich_protocol)
        // Studio Animate servi depuis sa propre origine.
        .register_uri_scheme_protocol(create_protocol::SCHEME, create_protocol::handle)
        .on_window_event(|window, event| {
            roots::on_window_event(window, event);
            window_behavior::on_window_event(window, event);
        })
        .setup(|app| {
            // Racines autorisées avant tout le reste : l'ouverture par association s'en sert.
            roots::setup(app.handle());
            catalog_db::setup(app.handle())?;
            open_files::setup(app.handle());
            menu::setup(app.handle())?;
            // Icône de notification, réglages de fenêtre, puis affichage (sauf démarrage réduit).
            window_behavior::setup(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            platform_info,
            get_system_locale,
            window_minimize,
            window_toggle_maximize,
            window_is_maximized,
            window_close,
            window_start_dragging,
            get_launch_at_startup,
            set_launch_at_startup,
            window_behavior::get_window_behavior,
            window_behavior::set_window_behavior,
            window_behavior::set_tray_labels,
            open_second_display_window,
            close_second_display_window,
            scan::scan_paths,
            scan::detect_default_photo_folders,
            watch::watch_folders,
            open_files::take_pending_open_files,
            files::read_text_file,
            files::read_binary_file,
            files::delete_source_file,
            files::list_recent_psd_files,
            files::list_system_fonts,
            files::export_kaona_shared_lut,
            files::list_kaona_shared_luts,
            files::save_text_file,
            files::write_xmp_sidecar,
            files::write_binary_file_atomic,
            files::write_text_file_atomic,
            files::detect_removable_dcim_volumes,
            files::transfer_import_files,
            files::download_and_launch_update,
            files::save_binary_export,
            files::save_video_export,
            files::write_binary_file_raw,
            files::reveal_in_file_manager,
            dng::convert_dng_1_4,
            cr3_lrcat::import_lrcat_catalog,
            cr3_lrcat::export_kaona_create_bundle,
            cr3_lrcat::list_kaona_create_bundles,
            raw_sensor::develop_raw_sensor_rgba16f,
            raw_sensor::inspect_raw_sensor_info,
            raw_sensor::batch_rename_files_on_disk,
            raw_sensor::check_and_relink_missing_files,
            roots::pick_paths,
            roots::take_dropped_paths,
            roots::request_path_access,
            roots::authorize_network_origin,
            roots::set_immich_credentials,
            roots::clear_immich_credentials,
            roots::immich_credentials_status,
            roots::immich_api,
            catalog_db::db_execute,
            catalog_db::db_select,
            secret_store::secret_get,
            secret_store::secret_set,
            secret_store::secret_delete,
        ])
        .build(tauri::generate_context!())
        .expect("Erreur lors de la construction de Kaona Darkroom")
        .run(|_app, _event| {
            if let tauri::RunEvent::ExitRequested { .. } = &_event {
                window_behavior::mark_quitting(_app);
            }
            // Sur MacBook (macOS) : clic sur l'icône du Dock ou glisser-déposer de fichiers .DNG/.XMP/.CUBE
            #[cfg(target_os = "macos")]
            match _event {
                tauri::RunEvent::Reopen { .. } => {
                    window_behavior::show_main(_app);
                }
                tauri::RunEvent::Opened { urls } => {
                    let paths: Vec<String> = urls
                        .into_iter()
                        .filter_map(|u| u.to_file_path().ok())
                        .map(|p| p.to_string_lossy().into_owned())
                        .collect();
                    // Fichier ouvert alors que la fenêtre est cachée (démarrage réduit, arrière-plan).
                    window_behavior::show_main(_app);
                    open_files::push_and_notify(_app, paths);
                }
                _ => {}
            }
        });
}

#[cfg(test)]
mod navigation_guard_tests {
    use super::is_app_navigation_url;

    fn allowed(raw: &str, dev: bool) -> bool {
        is_app_navigation_url(&tauri::Url::parse(raw).expect("URL de test valide"), dev)
    }

    #[test]
    fn allows_only_the_embedded_app() {
        assert!(allowed("tauri://localhost/index.html", false));
        assert!(allowed("http://tauri.localhost/index.html?secondDisplay=1", false));
        assert!(allowed("https://tauri.localhost/", false));
        assert!(allowed("about:blank", false));
        assert!(allowed("blob:http://tauri.localhost/6f1c2a0e-1111-4222-8333-444455556666", false));
        assert!(allowed("blob:tauri://localhost/6f1c2a0e-1111-4222-8333-444455556666", false));
        // Cadre du studio Animate sous macOS / Linux.
        assert!(allowed("kaona-create://localhost/index.html", false));
    }

    #[test]
    fn animate_origin_is_frame_only_form() {
        assert!(!allowed("kaona-create://evil.example/index.html", false));
        assert!(!allowed("kaona-create://localhost:8443/index.html", false));
        // Forme Windows : la garde n'y voit que le cadre principal, qui ne doit jamais être le studio.
        assert!(!allowed("http://kaona-create.localhost/index.html", false));
        assert!(!allowed("https://kaona-create.localhost/index.html", false));
    }

    #[test]
    fn dev_server_is_allowed_in_dev_only() {
        assert!(allowed("http://localhost:1425/", true));
        assert!(!allowed("http://localhost:1425/", false));
        assert!(!allowed("http://localhost:8788/", true));
        assert!(!allowed("https://localhost:1425/", true));
    }

    #[test]
    fn blocks_remote_and_local_file_navigation() {
        for raw in [
            "https://evil.example/login",
            "http://evil.example/",
            "https://tauri.localhost.evil.example/",
            "https://tauri.localhost:8443/",
            "https://tauri.localhost@evil.example/",
            "tauri://evil.example/",
            "file:///C:/Windows/win.ini",
            "data:text/html,<h1>x</h1>",
            "javascript:alert(1)",
            "asset://localhost/C:/Users/x/secret.txt",
            "blob:https://evil.example/6f1c2a0e-1111-4222-8333-444455556666",
            "blob:blob:http://tauri.localhost/x",
            "blob:null/6f1c2a0e-1111-4222-8333-444455556666",
        ] {
            assert!(!allowed(raw, false), "navigation acceptée à tort : {raw}");
            assert!(!allowed(raw, true), "navigation acceptée à tort (dev) : {raw}");
        }
    }
}
