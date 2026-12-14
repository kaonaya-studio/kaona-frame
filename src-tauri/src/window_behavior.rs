//! Fenêtre principale et icône de la zone de notification (Windows, Linux) ou de la barre des menus
//! (macOS) : standard de fenêtre de la Kaona Suite.
//!
//! Trois réglages, rangés par Rust dans `window-behavior.json` (dossier de configuration de l'app),
//! car « Démarrer réduit » doit être connu avant que l'interface ne charge :
//! - `startMinimized` : au lancement, la fenêtre reste cachée ; l'icône de la zone de notification la rouvre ;
//! - `closeToTray` : le bouton Fermer cache la fenêtre au lieu de quitter (Quitter reste dans le menu
//!   de l'icône, et `Cmd+Q` sous macOS) ;
//! - `hideDockWhenMinimized` (macOS) : réduite ou cachée, l'application quitte le Dock.
//!
//! Sous macOS, avec ce dernier réglage, le bouton Réduire de l'interface **cache** la fenêtre (`hide`)
//! au lieu de la réduire, pour éviter une vignette orpheline dans Mission Control quand l'app quitte le
//! Dock. Le bouton jaune natif réduit d'abord, puis la fenêtre est cachée : ce cas reste à vérifier à
//! l'écran sur un Mac (non compilé ni essayé sous macOS à l'écriture).
//!
//! Sans icône (Linux sans AppIndicator), aucun réglage ne peut laisser la fenêtre introuvable :
//! elle s'affiche au lancement et Fermer quitte.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Runtime, WindowEvent, Wry};

const FILE_NAME: &str = "window-behavior.json";
const TRAY_ID: &str = "kaona-frame-tray";
const MENU_SHOW: &str = "tray-show";
const MENU_QUIT: &str = "tray-quit";
/// Au-delà, le fichier n'est pas un réglage de cette application : valeurs par défaut.
const MAX_FILE_BYTES: u64 = 4096;
const MAX_LABEL_CHARS: usize = 64;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase", default)]
pub struct WindowBehavior {
    pub start_minimized: bool,
    pub close_to_tray: bool,
    pub hide_dock_when_minimized: bool,
}

/// Lecture tolérante : un fichier absent, illisible ou trop gros donne les valeurs par défaut.
pub fn parse_behavior(raw: &str) -> WindowBehavior {
    if raw.len() as u64 > MAX_FILE_BYTES {
        return WindowBehavior::default();
    }
    serde_json::from_str(raw).unwrap_or_default()
}

/// Libellé de menu venu de l'interface : texte court sur une ligne, sinon refusé.
pub fn clean_label(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().count() > MAX_LABEL_CHARS || trimmed.chars().any(char::is_control) {
        return None;
    }
    Some(trimmed.to_string())
}

#[derive(Default)]
pub struct BehaviorState {
    current: Mutex<WindowBehavior>,
    path: Mutex<Option<PathBuf>>,
    tray_ready: AtomicBool,
    quitting: AtomicBool,
    items: Mutex<Option<(MenuItem<Wry>, MenuItem<Wry>)>>,
}

impl BehaviorState {
    fn get(&self) -> WindowBehavior {
        *self.current.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn tray_ready(&self) -> bool {
        self.tray_ready.load(Ordering::SeqCst)
    }
}

fn load(path: &PathBuf) -> WindowBehavior {
    match std::fs::metadata(path) {
        Ok(meta) if meta.len() <= MAX_FILE_BYTES => std::fs::read_to_string(path)
            .map(|raw| parse_behavior(&raw))
            .unwrap_or_default(),
        _ => WindowBehavior::default(),
    }
}

fn save(path: &PathBuf, behavior: &WindowBehavior) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(behavior).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
fn set_dock_visible<R: Runtime>(app: &AppHandle<R>, visible: bool) {
    let _ = app.set_dock_visibility(visible);
}

#[cfg(not(target_os = "macos"))]
fn set_dock_visible<R: Runtime>(_app: &AppHandle<R>, _visible: bool) {}

/// Rouvre la fenêtre principale (icône, menu de l'icône, second lancement, Dock).
pub fn show_main<R: Runtime>(app: &AppHandle<R>) {
    set_dock_visible(app, true);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

/// Cache la fenêtre principale ; sous macOS, quitte aussi le Dock si le réglage le demande.
fn hide_main<R: Runtime>(app: &AppHandle<R>, behavior: WindowBehavior) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
    if behavior.hide_dock_when_minimized {
        set_dock_visible(app, false);
    }
}

/// Bouton Réduire de l'interface. Sous macOS avec « Masquer du Dock », la fenêtre est cachée
/// plutôt que réduite (pas de vignette orpheline dans Mission Control).
pub fn minimize_main<R: Runtime>(app: &AppHandle<R>) {
    let state = app.state::<BehaviorState>();
    let behavior = state.get();
    if cfg!(target_os = "macos") && behavior.hide_dock_when_minimized && state.tray_ready() {
        hide_main(app, behavior);
        return;
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.minimize();
    }
}

pub fn setup(app: &AppHandle<Wry>) {
    let state = app.state::<BehaviorState>();
    let path = app.path().app_config_dir().ok().map(|d| d.join(FILE_NAME));
    let behavior = path.as_ref().map(load).unwrap_or_default();
    *state.current.lock().unwrap_or_else(|e| e.into_inner()) = behavior;
    *state.path.lock().unwrap_or_else(|e| e.into_inner()) = path;

    match build_tray(app) {
        Ok(()) => state.tray_ready.store(true, Ordering::SeqCst),
        Err(e) => eprintln!("[Kaona Frame] icône de notification indisponible : {e}"),
    }

    // La fenêtre est créée cachée (`visible: false`) : elle ne s'affiche qu'ici, sauf démarrage réduit.
    // Lancée pour ouvrir un fichier (association, glisser sur l'icône), elle s'affiche toujours.
    let opening_files = app
        .try_state::<crate::open_files::PendingOpenFiles>()
        .map(|p| !p.0.lock().unwrap_or_else(|e| e.into_inner()).is_empty())
        .unwrap_or(false);
    if behavior.start_minimized && state.tray_ready() && !opening_files {
        // `window_places` a pu la maximiser à sa création, ce qui l'affiche sous Windows.
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.hide();
        }
        if behavior.hide_dock_when_minimized {
            set_dock_visible(app, false);
        }
    } else if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.set_always_on_top(true);
        let _ = win.show();
        let _ = win.set_focus();
        let _ = win.set_always_on_top(false);
    }
}

fn build_tray(app: &AppHandle<Wry>) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, MENU_SHOW, "Show Kaona Frame", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, MENU_QUIT, "Quit Kaona Frame", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &PredefinedMenuItem::separator(app)?, &quit])?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip("Kaona Frame")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_SHOW => show_main(app),
            MENU_QUIT => {
                app.state::<BehaviorState>().quitting.store(true, Ordering::SeqCst);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show_main(tray.app_handle());
            }
        });

    // macOS : pictogramme « template » monochrome de la barre des menus ; ailleurs, l'icône de l'app.
    #[cfg(target_os = "macos")]
    {
        builder = builder
            .icon(tauri::image::Image::from_bytes(include_bytes!("../icons/menubar-template.png"))?)
            .icon_as_template(true);
    }
    #[cfg(not(target_os = "macos"))]
    {
        if let Some(icon) = app.default_window_icon() {
            builder = builder.icon(icon.clone());
        }
    }

    builder.build(app)?;
    *app.state::<BehaviorState>().items.lock().unwrap_or_else(|e| e.into_inner()) = Some((show, quit));
    Ok(())
}

/// Sortie demandée (Cmd+Q, menu de l'app, fin du processus) : Fermer ne doit plus cacher la fenêtre.
pub fn mark_quitting<R: Runtime>(app: &AppHandle<R>) {
    if let Some(state) = app.try_state::<BehaviorState>() {
        state.quitting.store(true, Ordering::SeqCst);
    }
}

pub fn on_window_event<R: Runtime>(window: &tauri::Window<R>, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }
    let app = window.app_handle();
    let state = app.state::<BehaviorState>();
    if !state.tray_ready() {
        return;
    }
    let behavior = state.get();
    match event {
        WindowEvent::CloseRequested { api, .. } => {
            if behavior.close_to_tray && !state.quitting.load(Ordering::SeqCst) {
                api.prevent_close();
                hide_main(app, behavior);
            }
        }
        // Réduite par le bouton jaune natif (macOS) : cachée, puis hors du Dock.
        WindowEvent::Resized(_) if cfg!(target_os = "macos") && behavior.hide_dock_when_minimized => {
            if window.is_minimized().unwrap_or(false) {
                hide_main(app, behavior);
            }
        }
        _ => {}
    }
}

#[tauri::command]
pub fn get_window_behavior(state: tauri::State<'_, BehaviorState>) -> WindowBehavior {
    state.get()
}

#[tauri::command]
pub fn set_window_behavior(
    state: tauri::State<'_, BehaviorState>,
    behavior: WindowBehavior,
) -> Result<WindowBehavior, String> {
    let path = state.path.lock().unwrap_or_else(|e| e.into_inner()).clone();
    if let Some(path) = path {
        save(&path, &behavior)?;
    }
    *state.current.lock().unwrap_or_else(|e| e.into_inner()) = behavior;
    Ok(behavior)
}

/// Libellés du menu de l'icône dans la langue de l'interface (15 langues, fournis par l'interface).
#[tauri::command]
pub fn set_tray_labels(state: tauri::State<'_, BehaviorState>, show: String, quit: String) -> Result<(), String> {
    let (Some(show), Some(quit)) = (clean_label(&show), clean_label(&quit)) else {
        return Err("libellé de menu invalide".into());
    };
    if let Some((show_item, quit_item)) = state.items.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
        show_item.set_text(show).map_err(|e| e.to_string())?;
        quit_item.set_text(quit).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_keep_the_usual_window() {
        let b = WindowBehavior::default();
        assert!(!b.start_minimized && !b.close_to_tray && !b.hide_dock_when_minimized);
    }

    #[test]
    fn parses_camel_case_and_tolerates_bad_files() {
        let b = parse_behavior(r#"{"startMinimized":true,"closeToTray":true}"#);
        assert_eq!(b, WindowBehavior { start_minimized: true, close_to_tray: true, hide_dock_when_minimized: false });
        assert_eq!(parse_behavior("pas du json"), WindowBehavior::default());
        assert_eq!(parse_behavior(r#"{"startMinimized":"oui"}"#), WindowBehavior::default());
        let huge = format!(r#"{{"startMinimized":true,"x":"{}"}}"#, "a".repeat(5000));
        assert_eq!(parse_behavior(&huge), WindowBehavior::default());
    }

    #[test]
    fn serializes_for_the_interface() {
        let json = serde_json::to_string(&WindowBehavior { start_minimized: true, close_to_tray: false, hide_dock_when_minimized: true }).unwrap();
        assert_eq!(json, r#"{"startMinimized":true,"closeToTray":false,"hideDockWhenMinimized":true}"#);
    }

    #[test]
    fn save_then_load_round_trip() {
        let dir = std::env::temp_dir().join(format!("kaona-frame-wb-{}", std::process::id()));
        let path = dir.join(FILE_NAME);
        let b = WindowBehavior { start_minimized: true, close_to_tray: true, hide_dock_when_minimized: false };
        save(&path, &b).unwrap();
        assert_eq!(load(&path), b);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn tray_labels_are_short_single_lines() {
        assert_eq!(clean_label("  Afficher Kaona Frame "), Some("Afficher Kaona Frame".into()));
        assert_eq!(clean_label(""), None);
        assert_eq!(clean_label("a\nb"), None);
        assert_eq!(clean_label(&"x".repeat(65)), None);
        assert_eq!(clean_label("Kaona Frame を表示"), Some("Kaona Frame を表示".into()));
    }
}
