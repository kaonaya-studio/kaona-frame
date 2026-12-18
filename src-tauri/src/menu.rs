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
#[path = "menu_labels.rs"]
mod menu_labels;

#[cfg(target_os = "macos")]
fn build_mac_menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    use tauri::Listener;

    let handle = app.clone();
    app.listen("frame-menu-language", move |event| {
        let lang = menu_labels::index(event.payload().trim_matches('"'));
        if let Ok(menu) = localized_mac_menu(&handle, lang) {
            let _ = handle.set_menu(menu);
        }
    });
    localized_mac_menu(app, menu_labels::index("en"))
}

#[cfg(target_os = "macos")]
fn localized_mac_menu<R: Runtime>(app: &AppHandle<R>, lang: usize) -> tauri::Result<Menu<R>> {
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
            &PredefinedMenuItem::about(app, Some(&menu_labels::ABOUT[lang].replace("{}", &name)), Some(about))?,
            &sep()?,
            &MenuItem::with_id(app, "settings", menu_labels::SETTINGS[lang], true, Some("Cmd+,"))?,
            &MenuItem::with_id(app, "kaona-id", menu_labels::KAONA_ID[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "immich-bridge", menu_labels::IMMICH_BRIDGE[lang], true, None::<&str>)?,
            &sep()?,
            &PredefinedMenuItem::services(app, Some(menu_labels::SERVICES[lang]))?,
            &sep()?,
            &PredefinedMenuItem::hide(app, Some(&menu_labels::HIDE[lang].replace("{}", &name)))?,
            &PredefinedMenuItem::hide_others(app, Some(menu_labels::HIDE_OTHERS[lang]))?,
            &PredefinedMenuItem::show_all(app, Some(menu_labels::SHOW_ALL[lang]))?,
            &sep()?,
            &PredefinedMenuItem::quit(app, Some(&menu_labels::QUIT[lang].replace("{}", &name)))?,
        ],
    )?;

    let file_sub = Submenu::with_items(
        app,
        menu_labels::FILE[lang],
        true,
        &[
            &MenuItem::with_id(app, "new-document", menu_labels::NEW_DOCUMENT[lang], true, Some("Cmd+N"))?,
            &MenuItem::with_id(app, "open-psd", menu_labels::OPEN_PSD[lang], true, Some("Cmd+O"))?,
            &sep()?,
            &MenuItem::with_id(app, "import-review", menu_labels::IMPORT_REVIEW[lang], true, Some("Cmd+Shift+I"))?,
            &MenuItem::with_id(app, "import-folder", menu_labels::IMPORT_FOLDER[lang], true, None::<&str>)?,
            &sep()?,
            &MenuItem::with_id(app, "save-inplace", menu_labels::SAVE_INPLACE[lang], true, Some("Cmd+S"))?,
            &MenuItem::with_id(app, "save-as", menu_labels::SAVE_AS[lang], true, Some("Cmd+Shift+S"))?,
            &MenuItem::with_id(app, "export-photo", menu_labels::EXPORT_PHOTO[lang], true, Some("Cmd+Shift+E"))?,
            &MenuItem::with_id(app, "module-print", menu_labels::MODULE_PRINT[lang], true, Some("Cmd+P"))?,
        ],
    )?;

    let edit_sub = Submenu::with_items(
        app,
        menu_labels::EDIT[lang],
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(menu_labels::UNDO[lang]))?,
            &PredefinedMenuItem::redo(app, Some(menu_labels::REDO[lang]))?,
            &sep()?,
            &PredefinedMenuItem::cut(app, Some(menu_labels::CUT[lang]))?,
            &PredefinedMenuItem::copy(app, Some(menu_labels::COPY[lang]))?,
            &PredefinedMenuItem::paste(app, Some(menu_labels::PASTE[lang]))?,
            &PredefinedMenuItem::select_all(app, Some(menu_labels::SELECT_ALL[lang]))?,
            &sep()?,
            &MenuItem::with_id(app, "edit-fill", menu_labels::EDIT_FILL[lang], true, Some("Shift+F5"))?,
            &MenuItem::with_id(app, "free-transform", menu_labels::FREE_TRANSFORM[lang], true, Some("Cmd+T"))?,
            &MenuItem::with_id(app, "puppet-warp", menu_labels::PIN_WARP[lang], true, None::<&str>)?,
            &sep()?,
            &MenuItem::with_id(app, "virtual-copy", menu_labels::VIRTUAL_COPY[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "copy-settings", menu_labels::COPY_SETTINGS[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "paste-settings", menu_labels::PASTE_SETTINGS[lang], true, None::<&str>)?,
        ],
    )?;

    let image_sub = Submenu::with_items(
        app,
        menu_labels::IMAGE[lang],
        true,
        &[
            &MenuItem::with_id(app, "image-size", menu_labels::IMAGE_SIZE[lang], true, Some("Cmd+Alt+I"))?,
            &MenuItem::with_id(app, "canvas-size", menu_labels::CANVAS_SIZE[lang], true, Some("Cmd+Alt+C"))?,
            &MenuItem::with_id(app, "image-trim", menu_labels::IMAGE_TRIM[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "image-reveal-all", menu_labels::IMAGE_REVEAL_ALL[lang], true, None::<&str>)?,
        ],
    )?;

    let layer_sub = Submenu::with_items(
        app,
        menu_labels::LAYER[lang],
        true,
        &[
            &MenuItem::with_id(app, "layer-new", menu_labels::LAYER_NEW[lang], true, Some("Cmd+Shift+N"))?,
            &MenuItem::with_id(app, "layer-duplicate", menu_labels::LAYER_DUPLICATE[lang], true, Some("Cmd+J"))?,
            &MenuItem::with_id(app, "layer-group", menu_labels::LAYER_GROUP[lang], true, Some("Cmd+G"))?,
            &MenuItem::with_id(app, "layer-clipping", menu_labels::LAYER_CLIPPING[lang], true, Some("Cmd+Alt+G"))?,
            &MenuItem::with_id(app, "layer-stamp-visible", menu_labels::LAYER_STAMP_VISIBLE[lang], true, Some("Cmd+Alt+Shift+E"))?,
        ],
    )?;

    let filter_sub = Submenu::with_items(
        app,
        menu_labels::FILTER[lang],
        true,
        &[
            &MenuItem::with_id(app, "filter-raw", menu_labels::FILTER_RAW[lang], true, Some("Cmd+Shift+A"))?,
            &MenuItem::with_id(app, "filter-gallery", menu_labels::FILTER_GALLERY[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "blur-gallery", menu_labels::BLUR_GALLERY[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "filter-liquify", menu_labels::FLUIDITY[lang], true, None::<&str>)?,
        ],
    )?;

    let module_sub = Submenu::with_items(
        app,
        menu_labels::VIEW[lang],
        true,
        &[
            &MenuItem::with_id(app, "module-library", menu_labels::MODULE_LIBRARY[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "module-develop", menu_labels::MODULE_DEVELOP[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "module-studio", menu_labels::MODULE_STUDIO[lang], true, None::<&str>)?,
            &sep()?,
            &MenuItem::with_id(app, "view-compare", menu_labels::VIEW_COMPARE[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "view-survey", menu_labels::VIEW_SURVEY[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "lights-out", menu_labels::LIGHTS_OUT[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "second-display", menu_labels::SECOND_DISPLAY[lang], true, Some("F11"))?,
        ],
    )?;

    let window_sub = Submenu::with_items(
        app,
        menu_labels::WINDOW[lang],
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some(menu_labels::MINIMIZE[lang]))?,
            &PredefinedMenuItem::maximize(app, Some(menu_labels::MAXIMIZE[lang]))?,
            &PredefinedMenuItem::fullscreen(app, Some(menu_labels::FULLSCREEN[lang]))?,
            &sep()?,
            &MenuItem::with_id(app, "second-display", menu_labels::OPEN_SECONDARY[lang], true, None::<&str>)?,
            &sep()?,
            &PredefinedMenuItem::close_window(app, Some(menu_labels::CLOSE_WINDOW[lang]))?,
        ],
    )?;

    let help_sub = Submenu::with_items(
        app,
        menu_labels::HELP[lang],
        true,
        &[
            &MenuItem::with_id(app, "shortcuts-help", menu_labels::SHORTCUTS_HELP[lang], true, None::<&str>)?,
            &MenuItem::with_id(app, "bug-report", menu_labels::BUG_REPORT[lang], true, None::<&str>)?,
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
