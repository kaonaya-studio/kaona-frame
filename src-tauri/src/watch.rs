//! Surveillance temps réel des dossiers photos et du dossier Nextcloud / Immich local
//! (ReadDirectoryChangesW sur Windows, FSEvents sur MacBook / macOS, inotify sur Linux).
//! Émet `folders:changed` dès qu'un fichier `.dng`, `.jpg`, `.tiff` ou `.xmp` est ajouté ou modifié.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

use notify::{RecommendedWatcher, RecursiveMode};
use notify_debouncer_mini::{new_debouncer, DebounceEventResult, Debouncer};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

#[derive(Default)]
pub struct WatchState(pub Mutex<Option<Debouncer<RecommendedWatcher>>>);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct FoldersChanged {
    folders: Vec<String>,
}

#[tauri::command]
pub fn watch_folders(
    app: AppHandle,
    state: State<'_, WatchState>,
    allowed: State<'_, crate::roots::AllowedRoots>,
    folders: Vec<String>,
) -> Result<Vec<String>, String> {
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    *slot = None;
    // Seuls les dossiers sous une racine autorisée sont surveillés.
    let mut errors = Vec::new();
    let folders: Vec<String> = folders
        .into_iter()
        .filter(|f| match allowed.check(f, crate::roots::Access::Read) {
            Ok(_) => true,
            Err(e) => {
                errors.push(e);
                false
            }
        })
        .collect();
    if folders.is_empty() {
        return Ok(errors);
    }
    let roots: Vec<PathBuf> = folders.iter().map(PathBuf::from).collect();
    let handle = app.clone();
    let event_roots = roots.clone();
    let mut debouncer = new_debouncer(Duration::from_secs(2), move |res: DebounceEventResult| {
        let Ok(events) = res else { return };
        let mut changed: Vec<String> = Vec::new();
        for event in events {
            if !is_relevant(&event.path) {
                continue;
            }
            if let Some(root) = root_of(&event_roots, &event.path) {
                let root_str = root.to_string_lossy().into_owned();
                if !changed.contains(&root_str) {
                    changed.push(root_str);
                }
            }
        }
        if !changed.is_empty() {
            let _ = handle.emit("folders:changed", FoldersChanged { folders: changed });
        }
    })
    .map_err(|e| e.to_string())?;

    for root in &roots {
        if root.exists() {
            if let Err(e) = debouncer.watcher().watch(root, RecursiveMode::Recursive) {
                errors.push(format!("{}: {}", root.display(), e));
            }
        }
    }
    *slot = Some(debouncer);
    Ok(errors)
}

fn root_of<'a>(roots: &'a [PathBuf], path: &Path) -> Option<&'a PathBuf> {
    roots
        .iter()
        .filter(|r| path.starts_with(r))
        .max_by_key(|r| r.as_os_str().len())
}

fn is_relevant(path: &Path) -> bool {
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => {
            crate::scan::is_supported_photo(path) || ext.eq_ignore_ascii_case("xmp")
        }
        None => !path.exists(),
    }
}
