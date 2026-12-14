//! Barre de menus native macOS (MacBook) et gestion des raccourcis système.
//! Sur macOS, affiche les menus « Kaona Darkroom », « Fichier », « Édition »,
//! « Module », « Photo » et « Fenêtre » dans la barre supérieure Apple, et
//! transmet les actions à l'interface via l'événement `menu:action`.

#[cfg(target_os = "macos")]
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Runtime};

pub fn setup<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    {
        let menu = build_mac_menu(app)?;
        app.set_menu(menu)?;
    }
    app.on_menu_event(|app_handle, event| {
        let id = event.id().as_ref().to_string();
        let _ = app_handle.emit("menu:action", id);
    });
    Ok(())
}

#[cfg(target_os = "macos")]
fn build_mac_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let name = app.package_info().name.clone();
    let about = AboutMetadata {
        name: Some(name.clone()),
        version: Some(app.package_info().version.to_string()),
        copyright: Some("Kaonaya — Kaona Frame".into()),
        ..Default::default()
    };
    let sep = || PredefinedMenuItem::separator(app);

    let app_sub = Submenu::with_items(
        app,
        &name,
        true,
        &[
            &PredefinedMenuItem::about(app, Some(&format!("À propos de {name}")), Some(about))?,
            &sep()?,
            &MenuItem::with_id(app, "settings", "Settings & Mises à jour…", true, Some("Cmd+,"))?,
            &MenuItem::with_id(app, "kaona-id", "Compte Kaona ID…", true, None::<&str>)?,
            &MenuItem::with_id(app, "immich-bridge", "Pont Mobile Immich × Nextcloud…", true, None::<&str>)?,
            &sep()?,
            &PredefinedMenuItem::services(app, Some("Services"))?,
            &sep()?,
            &PredefinedMenuItem::hide(app, Some(&format!("Masquer {name}")))?,
            &PredefinedMenuItem::hide_others(app, Some("Masquer les autres"))?,
            &PredefinedMenuItem::show_all(app, Some("Tout afficher"))?,
            &sep()?,
            &PredefinedMenuItem::quit(app, Some(&format!("Quitter {name}")))?,
        ],
    )?;

    let file_sub = Submenu::with_items(
        app,
        "Fichier",
        true,
        &[
            &MenuItem::with_id(app, "new-document", "Nouveau document Atelier…", true, Some("Cmd+N"))?,
            &MenuItem::with_id(app, "open-psd", "Ouvrir dans l'Atelier (.PSD, .ORA, .XCF)…", true, Some("Cmd+O"))?,
            &sep()?,
            &MenuItem::with_id(app, "import-review", "Importer des photos & Cartes SD (DCIM)…", true, Some("Cmd+Shift+I"))?,
            &MenuItem::with_id(app, "import-folder", "Importer un dossier…", true, None::<&str>)?,
            &sep()?,
            &MenuItem::with_id(app, "save-inplace", "Enregistrer", true, Some("Cmd+S"))?,
            &MenuItem::with_id(app, "save-as", "Enregistrer sous…", true, Some("Cmd+Shift+S"))?,
            &MenuItem::with_id(app, "export-photo", "Exporter…", true, Some("Cmd+Shift+E"))?,
            &MenuItem::with_id(app, "module-print", "Imprimer & Planches Contact…", true, Some("Cmd+P"))?,
        ],
    )?;

    let edit_sub = Submenu::with_items(
        app,
        "Édition",
        true,
        &[
            &PredefinedMenuItem::undo(app, Some("Annuler"))?,
            &PredefinedMenuItem::redo(app, Some("Rétablir"))?,
            &sep()?,
            &PredefinedMenuItem::cut(app, Some("Couper"))?,
            &PredefinedMenuItem::copy(app, Some("Copier"))?,
            &PredefinedMenuItem::paste(app, Some("Coller"))?,
            &PredefinedMenuItem::select_all(app, Some("Tout sélectionner"))?,
            &sep()?,
            &MenuItem::with_id(app, "edit-fill", "Remplir…", true, Some("Shift+F5"))?,
            &MenuItem::with_id(app, "free-transform", "Transformation libre", true, Some("Cmd+T"))?,
            &MenuItem::with_id(app, "puppet-warp", "Déformation par épingles…", true, None::<&str>)?,
            &sep()?,
            &MenuItem::with_id(app, "virtual-copy", "Créer une copie virtuelle", true, None::<&str>)?,
            &MenuItem::with_id(app, "copy-settings", "Copier les paramètres de développement", true, None::<&str>)?,
            &MenuItem::with_id(app, "paste-settings", "Coller les paramètres de développement", true, None::<&str>)?,
        ],
    )?;

    let image_sub = Submenu::with_items(
        app,
        "Image",
        true,
        &[
            &MenuItem::with_id(app, "image-size", "Taille de l'image…", true, Some("Cmd+Alt+I"))?,
            &MenuItem::with_id(app, "canvas-size", "Taille de la zone de travail…", true, Some("Cmd+Alt+C"))?,
            &MenuItem::with_id(app, "image-trim", "Rogner (Trim)…", true, None::<&str>)?,
            &MenuItem::with_id(app, "image-reveal-all", "Tout faire apparaître", true, None::<&str>)?,
        ],
    )?;

    let layer_sub = Submenu::with_items(
        app,
        "Calque",
        true,
        &[
            &MenuItem::with_id(app, "layer-new", "Nouveau calque", true, Some("Cmd+Shift+N"))?,
            &MenuItem::with_id(app, "layer-duplicate", "Dupliquer le calque", true, Some("Cmd+J"))?,
            &MenuItem::with_id(app, "layer-group", "Associer dans un groupe", true, Some("Cmd+G"))?,
            &MenuItem::with_id(app, "layer-clipping", "Masque d'écrêtage", true, Some("Cmd+Alt+G"))?,
            &MenuItem::with_id(app, "layer-stamp-visible", "Fusionner les visibles en copie", true, Some("Cmd+Alt+Shift+E"))?,
        ],
    )?;

    let filter_sub = Submenu::with_items(
        app,
        "Filtre",
        true,
        &[
            &MenuItem::with_id(app, "filter-raw", "Filtre RAW…", true, Some("Cmd+Shift+A"))?,
            &MenuItem::with_id(app, "filter-gallery", "Galerie de filtres…", true, None::<&str>)?,
            &MenuItem::with_id(app, "blur-gallery", "Galerie d'effets de flou…", true, None::<&str>)?,
            &MenuItem::with_id(app, "filter-liquify", "Fluidité…", true, None::<&str>)?,
        ],
    )?;

    let module_sub = Submenu::with_items(
        app,
        "Affichage",
        true,
        &[
            &MenuItem::with_id(app, "module-library", "Bibliothèque (Grille)", true, None::<&str>)?,
            &MenuItem::with_id(app, "module-develop", "Développement (GPU)", true, None::<&str>)?,
            &MenuItem::with_id(app, "module-studio", "Atelier Multi-Calques", true, None::<&str>)?,
            &sep()?,
            &MenuItem::with_id(app, "view-compare", "Mode Comparaison (C)", true, None::<&str>)?,
            &MenuItem::with_id(app, "view-survey", "Mode Ensemble / Survey (N)", true, None::<&str>)?,
            &MenuItem::with_id(app, "lights-out", "Éclairage tamisé (Lights Out)", true, None::<&str>)?,
            &MenuItem::with_id(app, "second-display", "Fenêtre Moniteur Secondaire", true, Some("F11"))?,
        ],
    )?;

    let window_sub = Submenu::with_items(
        app,
        "Fenêtre",
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some("Placer dans le Dock"))?,
            &PredefinedMenuItem::maximize(app, Some("Réduire/agrandir"))?,
            &PredefinedMenuItem::fullscreen(app, Some("Plein écran"))?,
            &sep()?,
            &MenuItem::with_id(app, "second-display", "Ouvrir sur le 2e écran", true, None::<&str>)?,
            &sep()?,
            &PredefinedMenuItem::close_window(app, Some("Fermer la fenêtre"))?,
        ],
    )?;

    let help_sub = Submenu::with_items(
        app,
        "Aide",
        true,
        &[
            &MenuItem::with_id(app, "shortcuts-help", "Raccourcis clavier…", true, None::<&str>)?,
            &MenuItem::with_id(app, "bug-report", "Signaler un bug…", true, None::<&str>)?,
        ],
    )?;

    Menu::with_items(
        app,
        &[
            &app_sub,
            &file_sub,
            &edit_sub,
            &image_sub,
            &layer_sub,
            &filter_sub,
            &module_sub,
            &window_sub,
            &help_sub,
        ],
    )
}
