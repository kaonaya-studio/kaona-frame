//! Ouverture directe de fichiers photo (`.dng`, `.cr2`, `.arw`, `.nef`, `.jpg`, `.tiff`, `.webp`),
//! de documents multi-calques PSD (`.psd`, `.psb`) et de presets (`.xmp`, `.cube`) passés via :
//! - Double-clic ou « Ouvrir avec → Kaona Darkroom » dans l'Explorateur Windows (instance unique)
//! - Glisser-déposer sur l'icône du Dock ou « Ouvrir avec » dans le Finder sur MacBook (`RunEvent::Opened`)

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, Runtime, State};

#[derive(Default)]
pub struct PendingOpenFiles(pub Mutex<Vec<String>>);

fn resolve_candidate_path(raw: &str, cwd: Option<&str>) -> Option<PathBuf> {
    let trimmed = raw.trim().trim_matches('"');
    if trimmed.is_empty() || trimmed.starts_with('-') {
        return None;
    }
    // Support file:// URLs if passed by shell
    if let Some(stripped) = trimmed.strip_prefix("file:///") {
        let normalized = stripped.replace('/', std::path::MAIN_SEPARATOR_STR);
        let p = PathBuf::from(normalized);
        if p.exists() {
            return Some(p);
        }
    }
    let direct = PathBuf::from(trimmed);
    if direct.exists() {
        return Some(direct);
    }
    if let Some(base) = cwd {
        let joined = Path::new(base).join(trimmed);
        if joined.exists() {
            return Some(joined);
        }
    }
    None
}

fn is_openable_path(p: &Path) -> bool {
    if !p.exists() {
        return false;
    }
    if p.is_dir() {
        return true;
    }
    let Some(ext) = p.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    crate::scan::is_supported_photo(p)
        || ext.eq_ignore_ascii_case("psd")
        || ext.eq_ignore_ascii_case("psb")
        || ext.eq_ignore_ascii_case("ora")
        || ext.eq_ignore_ascii_case("xcf")
        || ext.eq_ignore_ascii_case("kra")
        || ext.eq_ignore_ascii_case("pdn")
        || ext.eq_ignore_ascii_case("afphoto")
        || ext.eq_ignore_ascii_case("afdesign")
        || ext.eq_ignore_ascii_case("webp")
        || ext.eq_ignore_ascii_case("xmp")
        || ext.eq_ignore_ascii_case("cube")
        || ext.eq_ignore_ascii_case("abr")
        || ext.eq_ignore_ascii_case("aco")
        || ext.eq_ignore_ascii_case("ase")
        || ext.eq_ignore_ascii_case("asl")
        || ext.eq_ignore_ascii_case("atn")
        || ext.eq_ignore_ascii_case("grd")
        || ext.eq_ignore_ascii_case("pat")
        || ext.eq_ignore_ascii_case("icc")
        || ext.eq_ignore_ascii_case("lrcat")
        || ext.eq_ignore_ascii_case("gpx")
}

pub fn collect_from_argv_with_cwd(argv: &[String], cwd: Option<&str>) -> Vec<String> {
    argv.iter()
        .skip(1)
        .filter_map(|arg| resolve_candidate_path(arg, cwd))
        .filter(|p| is_openable_path(p))
        .map(|p| p.to_string_lossy().into_owned())
        .collect()
}

pub fn collect_from_argv(argv: &[String]) -> Vec<String> {
    collect_from_argv_with_cwd(argv, None)
}

pub fn push_and_notify<R: Runtime>(app: &AppHandle<R>, paths: Vec<String>) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.set_always_on_top(true);
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.set_always_on_top(false);
    }
    if paths.is_empty() {
        return;
    }
    // Fichiers transmis par le système (association, instance unique, Finder) : accordés côté Rust.
    let paths: Vec<String> = match app.try_state::<crate::roots::AllowedRoots>() {
        Some(roots) => paths
            .into_iter()
            .filter(|p| roots.grant_open_with(app, Path::new(p)).is_some())
            .collect(),
        None => paths,
    };
    if paths.is_empty() {
        return;
    }
    if let Some(state) = app.try_state::<PendingOpenFiles>() {
        if let Ok(mut guard) = state.0.lock() {
            for p in &paths {
                if !guard.contains(p) {
                    guard.push(p.clone());
                }
            }
        }
    }
    let _ = app.emit("app:open-files", paths);
}

pub fn setup<R: Runtime>(app: &AppHandle<R>) {
    let initial_args: Vec<String> = std::env::args().collect();
    let cwd = std::env::current_dir()
        .ok()
        .map(|p| p.to_string_lossy().into_owned());
    let initial_files = match cwd.as_deref() {
        Some(c) => collect_from_argv_with_cwd(&initial_args, Some(c)),
        None => collect_from_argv(&initial_args),
    };
    // Arguments de lancement : accordés côté Rust avant que l'interface ne les demande.
    let initial_files: Vec<String> = match app.try_state::<crate::roots::AllowedRoots>() {
        Some(roots) => initial_files
            .into_iter()
            .filter(|p| roots.grant_open_with(app, Path::new(p)).is_some())
            .collect(),
        None => initial_files,
    };
    app.manage(PendingOpenFiles(Mutex::new(initial_files)));
}

#[tauri::command]
pub fn take_pending_open_files(state: State<'_, PendingOpenFiles>) -> Vec<String> {
    state
        .0
        .lock()
        .map(|mut g| std::mem::take(&mut *g))
        .unwrap_or_default()
}
