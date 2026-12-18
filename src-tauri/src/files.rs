// Commandes d'entrée/sortie fichiers pour Kaona Frame :
// lecture/écriture de presets .xmp et .cube, sidecars XMP et export binaire (TIFF 16-bit, JPEG, PNG).

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

use crate::roots::{is_executable_name, Access, AllowedRoots};

/// Résolution insensible à la casse du fichier sidecar `.xmp` / `.XMP` ou `<fichier>.xmp`
/// pour garantir une compatibilité identique sous Windows (NTFS), macOS (APFS) et Ubuntu Linux (ext4/btrfs sensible à la casse).
pub(crate) fn find_existing_xmp_sidecar(path: &Path) -> Option<PathBuf> {
    let direct_lower = path.with_extension("xmp");
    if direct_lower.exists() && direct_lower.is_file() {
        return Some(direct_lower);
    }
    let direct_upper = path.with_extension("XMP");
    if direct_upper.exists() && direct_upper.is_file() {
        return Some(direct_upper);
    }
    if let Some(full_name) = path.file_name().and_then(|n| n.to_str()) {
        if let Some(parent) = path.parent() {
            let double_lower = parent.join(format!("{}.xmp", full_name));
            if double_lower.exists() && double_lower.is_file() {
                return Some(double_lower);
            }
            let double_upper = parent.join(format!("{}.XMP", full_name));
            if double_upper.exists() && double_upper.is_file() {
                return Some(double_upper);
            }
            let stem_target = path
                .file_stem()
                .and_then(|s| s.to_str())
                .map(|s| format!("{}.xmp", s).to_lowercase());
            let double_target = format!("{}.xmp", full_name).to_lowercase();
            if let Ok(entries) = fs::read_dir(parent) {
                for entry in entries.flatten() {
                    let ep = entry.path();
                    if !ep.is_file() {
                        continue;
                    }
                    if let Some(ename) = ep.file_name().and_then(|n| n.to_str()) {
                        let elow = ename.to_lowercase();
                        if elow == double_target || stem_target.as_deref() == Some(elow.as_str()) {
                            return Some(ep);
                        }
                    }
                }
            }
        }
    }
    None
}

const RAW_EXTENSIONS: &[&str] = &[
    "dng", "cr2", "cr3", "arw", "nef", "raf", "rw2", "orf", "pef", "srw", "rwl", "iiq", "3fr",
];

fn is_raw_path(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| RAW_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
}

/// Sidecar nommé d'après le nom complet du fichier (`IMG_1.JPG.xmp`), sans ambiguïté possible.
fn find_full_name_sidecar(path: &Path) -> Option<PathBuf> {
    let full_name = path.file_name()?.to_str()?;
    let parent = path.parent()?;
    let target = format!("{}.xmp", full_name).to_lowercase();
    for candidate in [parent.join(format!("{}.xmp", full_name)), parent.join(format!("{}.XMP", full_name))] {
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    fs::read_dir(parent).ok()?.flatten().map(|e| e.path()).find(|ep| {
        ep.is_file() && ep.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.to_lowercase() == target)
    })
}

/// `IMG_1.xmp` est partagé par `IMG_1.CR3` et `IMG_1.JPG`. Comme dans les logiciels de catalogage usuels, il appartient
/// au RAW : un fichier non RAW dont un homonyme RAW existe dans le même dossier n'en est pas propriétaire.
fn owns_stem_sidecar(path: &Path) -> bool {
    if is_raw_path(path) {
        return true;
    }
    let (Some(parent), Some(stem)) = (path.parent(), path.file_stem().and_then(|s| s.to_str())) else {
        return true;
    };
    let stem = stem.to_lowercase();
    let Ok(entries) = fs::read_dir(parent) else {
        return true;
    };
    !entries.flatten().map(|e| e.path()).any(|ep| {
        ep != path
            && ep.is_file()
            && is_raw_path(&ep)
            && ep.file_stem().and_then(|s| s.to_str()).is_some_and(|s| s.to_lowercase() == stem)
    })
}

/// Vrai fichier, pas un lien symbolique ni une jonction : ne suit pas le lien.
pub(crate) fn is_regular_file(path: &Path) -> bool {
    fs::symlink_metadata(path).map(|m| m.file_type().is_file()).unwrap_or(false)
}

/// Taille maximale d'un sidecar XMP lu au scan (un sidecar XMP de développement fait quelques dizaines de Ko).
const MAX_SIDECAR_BYTES: u64 = 8 * 1024 * 1024;

/// Texte d'un sidecar XMP voisin, seulement s'il est un vrai fichier de taille raisonnable :
/// un `IMG.xmp` qui serait un lien vers `~/.ssh/id_rsa` (archive extraite) n'est jamais lu.
pub(crate) fn read_sidecar_text(path: &Path) -> Option<String> {
    let meta = fs::symlink_metadata(path).ok()?;
    if !meta.file_type().is_file() || meta.len() > MAX_SIDECAR_BYTES {
        return None;
    }
    fs::read_to_string(path).ok()
}

/// Sidecar que ce fichier peut modifier, déplacer ou supprimer sans toucher aux réglages d'un autre.
pub(crate) fn owned_xmp_sidecar(path: &Path) -> Option<PathBuf> {
    if let Some(full) = find_full_name_sidecar(path) {
        return Some(full);
    }
    if !owns_stem_sidecar(path) {
        return None;
    }
    find_existing_xmp_sidecar(path).filter(|sc| {
        // `find_existing_xmp_sidecar` peut aussi renvoyer la forme `<nom complet>.xmp` : déjà traitée.
        sc.file_stem().and_then(|s| s.to_str()).map(str::to_lowercase)
            == path.file_stem().and_then(|s| s.to_str()).map(str::to_lowercase)
    })
}

/// Chemin du sidecar à écrire pour `path` quand il n'en a pas encore.
fn new_xmp_sidecar_path(path: &Path) -> PathBuf {
    if owns_stem_sidecar(path) {
        path.with_extension("xmp")
    } else {
        let full = path.file_name().and_then(|n| n.to_str()).unwrap_or("photo");
        path.with_file_name(format!("{}.xmp", full))
    }
}

/// Nom du sidecar après copie, déplacement ou renommage de `src` en `dst`, en gardant sa forme.
pub(crate) fn moved_xmp_sidecar_path(sidecar: &Path, src: &Path, dst: &Path) -> PathBuf {
    let full_form = src
        .file_name()
        .and_then(|n| n.to_str())
        .zip(sidecar.file_stem().and_then(|s| s.to_str()))
        .is_some_and(|(full, sc_stem)| full.to_lowercase() == sc_stem.to_lowercase());
    if full_form {
        let full = dst.file_name().and_then(|n| n.to_str()).unwrap_or("photo");
        dst.with_file_name(format!("{}.xmp", full))
    } else {
        dst.with_extension("xmp")
    }
}

fn atomic_write_bytes_to_path(target: &Path, data: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Impossible de créer le dossier {:?} : {}", parent, e))?;
        }
    }
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("document");
    let nonce = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_name = format!(".{}.kaona-{}-{}.tmp", file_name, std::process::id(), nonce);
    let tmp_path = target
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join(tmp_name);

    {
        let mut f = File::create(&tmp_path)
            .map_err(|e| format!("Impossible de créer le fichier temporaire {:?} : {}", tmp_path, e))?;
        f.write_all(data)
            .map_err(|e| format!("Échec d'écriture dans {:?} : {}", tmp_path, e))?;
        let _ = f.sync_all();
    }

    match fs::rename(&tmp_path, target) {
        Ok(()) => Ok(()),
        Err(_rename_err) => {
            // Sur certains montages SMB/FAT ou verrous Windows, `rename` sur cible existante peut échouer :
            // on écrit alors via copie vérifiée puis suppression du temporaire.
            if let Err(copy_err) = fs::copy(&tmp_path, target) {
                let _ = fs::remove_file(&tmp_path);
                return Err(format!("Impossible de remplacer {:?} : {}", target, copy_err));
            }
            let _ = fs::remove_file(&tmp_path);
            Ok(())
        }
    }
}

pub(crate) fn default_export_dir<R: tauri::Runtime>(app: &AppHandle<R>) -> PathBuf {
    app.path()
        .picture_dir()
        .or_else(|_| app.path().download_dir())
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("Kaona Frame Exports")
}

/// Photothèque datée par défaut des imports « copier » / « déplacer ».
pub(crate) fn default_library_dir<R: tauri::Runtime>(app: &AppHandle<R>) -> PathBuf {
    app.path()
        .picture_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("Kaona Darkroom Library")
}

/// Nom d'export assaini, refusé s'il désigne un type exécutable.
fn safe_export_name(name: &str) -> Result<String, String> {
    let safe = sanitize_export_filename(name);
    if is_executable_name(Path::new(&safe)) {
        return Err(format!("{}|type de fichier exécutable|{}", crate::roots::FORBIDDEN_PREFIX, safe));
    }
    Ok(safe)
}

fn sanitize_export_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '-',
            c if c.is_control() => '_',
            other => other,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "Kaona-Export.bin".to_string()
    } else {
        trimmed.to_string()
    }
}

#[tauri::command]
pub fn read_text_file(roots: State<'_, AllowedRoots>, path: String) -> Result<String, String> {
    // On lit le chemin résolu par le contrôle, pas la chaîne reçue.
    let resolved = roots.check(&path, Access::Read)?;
    fs::read_to_string(&resolved).map_err(|e| format!("Impossible de lire {} : {}", path, e))
}

#[tauri::command]
pub fn read_binary_file(roots: State<'_, AllowedRoots>, path: String) -> Result<tauri::ipc::Response, String> {
    let resolved = roots.check(&path, Access::Read)?;
    let bytes = fs::read(&resolved).map_err(|e| format!("Impossible de lire le fichier binaire {} : {}", path, e))?;
    Ok(tauri::ipc::Response::new(bytes))
}

#[tauri::command]
pub fn delete_source_file(roots: State<'_, AllowedRoots>, path: String) -> Result<bool, String> {
    if path.is_empty()
        || path.starts_with("data:")
        || path.starts_with("blob:")
        || path.starts_with("http://")
        || path.starts_with("https://")
        || path.starts_with("kaona-sample:")
        || path.starts_with("virtual:")
    {
        return Ok(false);
    }
    // Contrôle avant tout accès disque : l'existence d'un fichier hors racine n'est pas révélée.
    // La corbeille reçoit le fichier résolu, jamais un lien situé hors racine.
    let resolved = roots.check(&path, Access::Write)?;
    let target = resolved.as_path();
    if !target.exists() {
        return Ok(false);
    }
    if target.is_dir() {
        return Err("Refus de supprimer un dossier complet via delete_source_file.".to_string());
    }
    // Corbeille du système (Corbeille Windows, Corbeille macOS, Trash freedesktop) plutôt
    // qu'un effacement définitif. Si la corbeille refuse, le fichier reste en place et l'erreur remonte.
    trash::delete(target)
        .map_err(|e| format!("Impossible de mettre le fichier source {:?} à la corbeille : {}", target, e))?;
    // Le sidecar partagé avec un RAW homonyme reste en place.
    if let Some(xmp_sidecar) = owned_xmp_sidecar(target) {
        if roots.is_allowed(&xmp_sidecar, Access::Write) {
            let _ = trash::delete(&xmp_sidecar);
        }
    }
    Ok(true)
}

#[tauri::command]
pub fn list_recent_psd_files(app: AppHandle, roots: State<'_, AllowedRoots>) -> Vec<String> {
    let mut dirs = Vec::new();
    if let Ok(desktop) = app.path().desktop_dir() {
        dirs.push(desktop);
    }
    dirs.push(default_export_dir(&app));
    if let Ok(docs) = app.path().document_dir() {
        dirs.push(docs);
    }

    let mut found: Vec<(u64, String)> = Vec::new();
    for dir in dirs {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let is_psd = p
                .extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("psd") || e.eq_ignore_ascii_case("psb"));
            if !is_psd {
                continue;
            }
            let mtime = entry
                .metadata()
                .ok()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let full = p.to_string_lossy().into_owned();
            if !found.iter().any(|(_, existing)| existing == &full) {
                found.push((mtime, full));
            }
        }
    }
    found.sort_by(|a, b| b.0.cmp(&a.0));
    // Fichiers trouvés par Rust : seuls ces documents sont accordés, pas leurs dossiers.
    // Pour la session seulement (rien n'est écrit dans `allowed-roots.json`).
    // L'écriture reste ouverte sur ces fichiers-là, pour que Ctrl+S enregistre le PSD ouvert.
    found
        .into_iter()
        .take(12)
        .map(|(_, p)| p)
        .filter(|p| roots.grant_session_file(&app, Path::new(p), true, "recent-psd").is_some())
        .collect()
}

#[tauri::command]
pub fn save_text_file(
    app: AppHandle,
    suggested_name: String,
    contents: String,
) -> Result<String, String> {
    let dir = default_export_dir(&app);
    let _ = fs::create_dir_all(&dir);
    let safe_name = safe_export_name(&suggested_name)?;
    let out_path = dir.join(&safe_name);
    fs::write(&out_path, contents.as_bytes())
        .map_err(|e| format!("Impossible d'écrire {:?} : {}", out_path, e))?;
    Ok(out_path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn write_xmp_sidecar(
    roots: State<'_, AllowedRoots>,
    photo_path: String,
    xmp_text: String,
) -> Result<String, String> {
    if photo_path.starts_with("data:") || photo_path.starts_with("blob:") {
        return Ok(photo_path);
    }
    // Le sidecar est dérivé ici, côté Rust, du chemin de la photo : la photo doit être modifiable.
    let resolved = roots.check(&photo_path, Access::Write)?;
    let p = resolved.as_path();
    // Seulement pour un vrai fichier (sur la racine `D:\Photos`, on écrirait `D:\Photos.xmp`).
    if !fs::metadata(p).map(|m| m.is_file()).unwrap_or(false) {
        return Err("Sidecar XMP refusé : la photo n'est pas un fichier.".to_string());
    }
    // Un JPEG dont le RAW homonyme existe écrit `IMG_1.JPG.xmp`, pas le sidecar du RAW.
    let xmp_path = owned_xmp_sidecar(p).unwrap_or_else(|| new_xmp_sidecar_path(p));
    if is_executable_name(&xmp_path) || xmp_path.parent() != p.parent() {
        return Err("Sidecar XMP refusé.".to_string());
    }
    atomic_write_bytes_to_path(&xmp_path, xmp_text.as_bytes())
        .map_err(|e| format!("Impossible d'écrire le sidecar XMP : {}", e))?;
    Ok(xmp_path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn write_binary_file_atomic(
    roots: State<'_, AllowedRoots>,
    path: String,
    bytes: Vec<u8>,
) -> Result<String, String> {
    if path.trim().is_empty()
        || path.starts_with("data:")
        || path.starts_with("blob:")
        || path.starts_with("http://")
        || path.starts_with("https://")
    {
        return Err("Chemin disque invalide pour l'enregistrement sur place.".to_string());
    }
    let resolved = roots.check(&path, Access::Write)?;
    atomic_write_bytes_to_path(&resolved, &bytes)?;
    Ok(path)
}

#[tauri::command]
pub fn write_text_file_atomic(
    roots: State<'_, AllowedRoots>,
    path: String,
    contents: String,
) -> Result<String, String> {
    if path.trim().is_empty()
        || path.starts_with("data:")
        || path.starts_with("blob:")
        || path.starts_with("http://")
        || path.starts_with("https://")
    {
        return Err("Chemin disque invalide pour l'enregistrement texte sur place.".to_string());
    }
    let resolved = roots.check(&path, Access::Write)?;
    atomic_write_bytes_to_path(&resolved, contents.as_bytes())?;
    Ok(path)
}

/// Dossier de sortie de l'export photo choisi dans la fenêtre Export :
/// - absent ou `pictures` : Images › Kaona Frame Exports (dossier de l'appli) ;
/// - `desktop` / `documents` : sous-dossier « Kaona Frame Exports » du Bureau ou des Documents ;
/// - un chemin absolu : seulement s'il a été autorisé en écriture (choisi par le dialogue natif).
pub(crate) fn resolve_export_dir(
    app: &AppHandle,
    roots: &AllowedRoots,
    out_dir: Option<&str>,
) -> Result<PathBuf, String> {
    let raw = out_dir.map(str::trim).unwrap_or("");
    let known = match raw {
        "" | "pictures" => return Ok(default_export_dir(app)),
        "desktop" => app.path().desktop_dir().ok(),
        "documents" => app.path().document_dir().ok(),
        _ => None,
    };
    if let Some(base) = known {
        return Ok(base.join("Kaona Frame Exports"));
    }
    if matches!(raw, "desktop" | "documents") {
        return Ok(default_export_dir(app));
    }
    // Chemin choisi par l'utilisateur : il doit déjà être une racine autorisée en écriture.
    roots.check(raw, Access::Write)
}

#[tauri::command]
pub fn save_binary_export(
    app: AppHandle,
    roots: State<'_, AllowedRoots>,
    suggested_name: String,
    bytes: Vec<u8>,
    xmp_text: Option<String>,
    out_dir: Option<String>,
) -> Result<String, String> {
    let dir = resolve_export_dir(&app, &roots, out_dir.as_deref())?;
    fs::create_dir_all(&dir).map_err(|e| format!("Dossier d'export indisponible : {e}"))?;
    let safe_name = safe_export_name(&suggested_name)?;
    // Jamais d'écrasement silencieux : `photo.jpg`, puis `photo-2.jpg`…
    let out_path = unique_export_path(&dir, &safe_name);
    fs::write(&out_path, &bytes)
        .map_err(|e| format!("Échec de l'export binaire {:?} : {}", out_path, e))?;

    if let Some(xmp) = xmp_text {
        write_export_sidecar(&out_path, xmp.as_bytes());
    }

    Ok(out_path.to_string_lossy().to_string())
}

/// le sidecar d'un export n'écrase jamais un `.xmp` existant. Exporter
/// `IMG_1.jpg` dans le dossier de `IMG_1.CR3` gardait le nom `IMG_1.xmp`, et remplaçait les réglages
/// du RAW. Ordre : `IMG_1.xmp` s'il est libre, sinon `IMG_1.jpg.xmp` (forme darktable) ; sinon rien.
/// `create_new` : pas de course entre le test et l'écriture, et jamais à travers un lien existant.
pub(crate) fn write_export_sidecar(out_path: &Path, xmp: &[u8]) -> Option<PathBuf> {
    let mut candidates = vec![out_path.with_extension("xmp")];
    if let Some(name) = out_path.file_name().and_then(|n| n.to_str()) {
        candidates.push(out_path.with_file_name(format!("{name}.xmp")));
    }
    for path in candidates {
        match fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut f) => {
                return f.write_all(xmp).is_ok().then_some(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => return None,
        }
    }
    None
}

/// Taille maximale d'une vidéo exportée par Motion (assemblée en mémoire côté interface).
const MAX_VIDEO_EXPORT_BYTES: usize = 4 * 1024 * 1024 * 1024;

/// Nom de fichier vidéo accepté pour l'export de Motion : `.mp4` ou `.webm` uniquement.
fn video_export_name(raw: &str) -> Result<String, String> {
    let lower = raw.to_ascii_lowercase();
    if !(lower.ends_with(".mp4") || lower.ends_with(".webm")) {
        return Err("Export vidéo : seuls les fichiers .mp4 et .webm sont acceptés.".to_string());
    }
    safe_export_name(raw)
}

/// Chemin libre dans `dir` : `nom.mp4`, puis `nom-2.mp4`, `nom-3.mp4`… (jamais d'écrasement).
fn unique_export_path(dir: &Path, name: &str) -> PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let p = Path::new(name);
    let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("export");
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("bin");
    (2..10_000)
        .map(|i| dir.join(format!("{stem}-{i}.{ext}")))
        .find(|c| !c.exists())
        .unwrap_or_else(|| dir.join(format!("{stem}-{}.{ext}", std::process::id())))
}

/// Export vidéo de Motion (Kaona Frame). Les octets arrivent en corps IPC binaire brut, et non en
/// tableau JSON (`Array.from(bytes)` multiplierait la mémoire par dix sur une vidéo). Le nom vient de
/// l'en-tête `x-kaona-file-name` ; le fichier est écrit dans le dossier d'export, sans écrasement.
#[tauri::command]
pub fn save_video_export(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Export vidéo : corps binaire attendu.".to_string());
    };
    if bytes.is_empty() || bytes.len() > MAX_VIDEO_EXPORT_BYTES {
        return Err("Export vidéo : taille de fichier invalide.".to_string());
    }
    let raw_name = request
        .headers()
        .get("x-kaona-file-name")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("Kaona_Frame_Motion.mp4");
    let name = video_export_name(raw_name)?;
    let dir = default_export_dir(&app);
    fs::create_dir_all(&dir).map_err(|e| format!("Dossier d'export indisponible : {e}"))?;
    let out_path = unique_export_path(&dir, &name);
    atomic_write_bytes_to_path(&out_path, bytes).map_err(|e| format!("Échec de l'export vidéo : {e}"))?;
    Ok(out_path.to_string_lossy().to_string())
}

/// Décode un chemin transmis en `encodeURIComponent` dans un en-tête (chemins non ASCII).
fn decode_percent_path(raw: &str) -> Result<String, String> {
    let bytes = raw.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).map_err(|_| "Chemin mal encodé.".to_string())?;
            out.push(u8::from_str_radix(hex, 16).map_err(|_| "Chemin mal encodé.".to_string())?);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| "Chemin mal encodé.".to_string())
}

/// Onglet Motion (ex-Kaona Create) : enregistre des octets bruts (vidéo, archive de projet,
/// sous-titres…) à un chemin que l'utilisateur vient de choisir dans le dialogue natif
/// `pick_paths` (mode `save`, qui l'a autorisé en écriture). Corps IPC binaire, chemin dans
/// l'en-tête `x-kaona-path` encodé en pourcentage.
#[tauri::command]
pub fn write_binary_file_raw(roots: State<'_, AllowedRoots>, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Enregistrement : corps binaire attendu.".to_string());
    };
    if bytes.len() > MAX_VIDEO_EXPORT_BYTES {
        return Err("Enregistrement : fichier trop volumineux.".to_string());
    }
    let raw_path = request
        .headers()
        .get("x-kaona-path")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| "Enregistrement : chemin manquant.".to_string())?;
    let path = decode_percent_path(raw_path)?;
    if path.trim().is_empty() || path.contains("://") {
        return Err("Chemin disque invalide pour l'enregistrement.".to_string());
    }
    let target = roots.check(&path, Access::Write)?;
    if is_executable_name(&target) {
        return Err(format!("{}|type de fichier exécutable|{}", crate::roots::FORBIDDEN_PREFIX, target.display()));
    }
    atomic_write_bytes_to_path(&target, bytes).map_err(|e| format!("Échec de l'enregistrement : {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn reveal_in_file_manager(roots: State<'_, AllowedRoots>, path: String) -> Result<(), String> {
    let resolved = roots.check(&path, Access::Read)?;
    let target = resolved.as_path();
    let actual = if target.exists() {
        target
    } else if let Some(parent) = target.parent() {
        if parent.exists() {
            parent
        } else {
            return Err(format!("Chemin introuvable sur le disque : {}", path));
        }
    } else {
        return Err(format!("Chemin introuvable sur le disque : {}", path));
    };

    #[cfg(target_os = "windows")]
    {
        if actual.is_file() {
            // Chemin entre guillemets (une virgule dans le nom couperait l'argument d'explorer) ;
            // un chemin Windows ne peut pas contenir de guillemet.
            use std::os::windows::process::CommandExt;
            std::process::Command::new("explorer.exe")
                .raw_arg(format!("/select,\"{}\"", actual.display()))
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            std::process::Command::new("explorer.exe")
                .arg(actual)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
    }

    #[cfg(target_os = "macos")]
    {
        // Sous macOS, passer -R systématiquement (y compris pour les dossiers)
        // afin d'éviter qu'un dossier nommé "<quelquechose>.app" ne soit exécuté au lieu d'être révélé.
        std::process::Command::new("open")
            .arg("-R")
            .arg(actual)
            .spawn()
            .map_err(|e| e.to_string())?;
    }

    #[cfg(target_os = "linux")]
    {
        let dir = if actual.is_file() {
            actual.parent().unwrap_or(actual)
        } else {
            actual
        };
        std::process::Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map_err(|e| e.to_string())?;
    }

    Ok(())
}

fn extract_font_family_from_sfnt(path: &Path) -> Option<String> {
    let mut file = File::open(path).ok()?;
    let mut hdr = [0u8; 16];
    let n = file.read(&mut hdr).ok()?;
    if n < 12 {
        return None;
    }

    let sfnt_offset: u64 = if &hdr[0..4] == b"ttcf" {
        if n < 16 {
            return None;
        }
        let num_fonts = u32::from_be_bytes([hdr[8], hdr[9], hdr[10], hdr[11]]);
        if num_fonts == 0 {
            return None;
        }
        let mut off_buf = [0u8; 4];
        file.seek(SeekFrom::Start(12)).ok()?;
        file.read_exact(&mut off_buf).ok()?;
        let first_off = u32::from_be_bytes(off_buf) as u64;
        file.seek(SeekFrom::Start(first_off)).ok()?;
        file.read_exact(&mut hdr[0..12]).ok()?;
        first_off
    } else {
        0
    };

    let num_tables = u16::from_be_bytes([hdr[4], hdr[5]]) as usize;
    if num_tables == 0 || num_tables > 128 {
        return None;
    }
    file.seek(SeekFrom::Start(sfnt_offset + 12)).ok()?;
    let mut dir_bytes = vec![0u8; num_tables * 16];
    file.read_exact(&mut dir_bytes).ok()?;

    let mut name_offset = 0u64;
    let mut name_len = 0usize;
    for i in 0..num_tables {
        let base = i * 16;
        if &dir_bytes[base..base + 4] == b"name" {
            name_offset = u32::from_be_bytes([
                dir_bytes[base + 8],
                dir_bytes[base + 9],
                dir_bytes[base + 10],
                dir_bytes[base + 11],
            ]) as u64;
            name_len = u32::from_be_bytes([
                dir_bytes[base + 12],
                dir_bytes[base + 13],
                dir_bytes[base + 14],
                dir_bytes[base + 15],
            ]) as usize;
            break;
        }
    }

    if name_offset == 0 || name_len < 6 || name_len > 524_288 {
        return None;
    }

    let read_len = name_len.min(131_072);
    let mut buf = vec![0u8; read_len];
    file.seek(SeekFrom::Start(name_offset)).ok()?;
    file.read_exact(&mut buf).ok()?;

    let count = u16::from_be_bytes([buf[2], buf[3]]) as usize;
    let string_offset = u16::from_be_bytes([buf[4], buf[5]]) as usize;

    let mut best_score = 0i32;
    let mut best_name: Option<String> = None;

    for i in 0..count.min(512) {
        let rec = 6 + i * 12;
        if rec + 12 > buf.len() {
            break;
        }
        let platform_id = u16::from_be_bytes([buf[rec], buf[rec + 1]]);
        let language_id = u16::from_be_bytes([buf[rec + 4], buf[rec + 5]]);
        let name_id = u16::from_be_bytes([buf[rec + 6], buf[rec + 7]]);
        let str_len = u16::from_be_bytes([buf[rec + 8], buf[rec + 9]]) as usize;
        let str_off = u16::from_be_bytes([buf[rec + 10], buf[rec + 11]]) as usize;

        if name_id != 16 && name_id != 1 {
            continue;
        }
        let start = string_offset + str_off;
        if str_len == 0 || start + str_len > buf.len() {
            continue;
        }
        let raw = &buf[start..start + str_len];
        let decoded = if platform_id == 3 || platform_id == 0 {
            if raw.len() % 2 != 0 {
                continue;
            }
            let u16s: Vec<u16> = raw
                .chunks_exact(2)
                .map(|c| u16::from_be_bytes([c[0], c[1]]))
                .collect();
            String::from_utf16_lossy(&u16s)
        } else if platform_id == 1 {
            String::from_utf8_lossy(raw).into_owned()
        } else {
            continue;
        };

        let trimmed = decoded.trim().trim_matches('\0').trim().to_string();
        if trimmed.is_empty() || trimmed.starts_with('.') || trimmed.starts_with('@') {
            continue;
        }

        let mut score = if name_id == 16 { 40 } else { 25 };
        if platform_id == 3 {
            score += 15;
        }
        if language_id == 0x0409 || language_id == 0 {
            score += 20;
        }
        if score > best_score {
            best_score = score;
            best_name = Some(trimmed);
        }
    }

    best_name
}

#[tauri::command]
pub fn list_system_fonts() -> Vec<String> {
    let mut dirs: Vec<PathBuf> = Vec::new();

    #[cfg(target_os = "windows")]
    {
        if let Ok(windir) = std::env::var("WINDIR") {
            dirs.push(PathBuf::from(windir).join("Fonts"));
        } else {
            dirs.push(PathBuf::from("C:\\Windows\\Fonts"));
        }
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            dirs.push(
                PathBuf::from(local_app_data)
                    .join("Microsoft")
                    .join("Windows")
                    .join("Fonts"),
            );
        }
    }

    #[cfg(target_os = "macos")]
    {
        dirs.push(PathBuf::from("/System/Library/Fonts"));
        dirs.push(PathBuf::from("/Library/Fonts"));
        if let Ok(home) = std::env::var("HOME") {
            dirs.push(PathBuf::from(home).join("Library").join("Fonts"));
        }
    }

    #[cfg(target_os = "linux")]
    {
        dirs.push(PathBuf::from("/usr/share/fonts"));
        dirs.push(PathBuf::from("/usr/local/share/fonts"));
        if let Ok(home) = std::env::var("HOME") {
            dirs.push(PathBuf::from(&home).join(".local").join("share").join("fonts"));
            dirs.push(PathBuf::from(home).join(".fonts"));
        }
    }

    let mut families = BTreeSet::new();
    for base in [
        "Inter",
        "Segoe UI",
        "Arial",
        "Helvetica Neue",
        "Georgia",
        "Times New Roman",
        "Courier New",
        "Consolas",
        "Bahnschrift",
        "Impact",
        "Trebuchet MS",
        "Verdana",
        "Palatino Linotype",
        "Garamond",
    ] {
        families.insert(base.to_string());
    }

    for dir in dirs {
        if !dir.exists() {
            continue;
        }
        for entry in walkdir::WalkDir::new(&dir)
            .max_depth(3)
            .into_iter()
            .filter_map(|e| e.ok())
        {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let Some(ext) = p.extension().and_then(|e| e.to_str()) else {
                continue;
            };
            if !(ext.eq_ignore_ascii_case("ttf")
                || ext.eq_ignore_ascii_case("otf")
                || ext.eq_ignore_ascii_case("ttc"))
            {
                continue;
            }
            if let Some(fam) = extract_font_family_from_sfnt(p) {
                families.insert(fam);
            }
        }
    }

    families.into_iter().collect()
}

pub(crate) fn kaona_shared_looks_dir<R: tauri::Runtime>(app: &AppHandle<R>) -> PathBuf {
    if let Ok(cfg) = app.path().app_config_dir() {
        if let Some(roaming) = cfg.parent() {
            return roaming.join("Kaona").join("Looks");
        }
    }
    default_export_dir(app).join("Kaona Looks")
}

#[tauri::command]
pub fn export_kaona_shared_lut(
    app: AppHandle,
    name: String,
    cube_text: String,
) -> Result<String, String> {
    let dir = kaona_shared_looks_dir(&app);
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Impossible de créer le dossier partagé Kaona Looks {:?} : {}", dir, e))?;
    let mut safe = sanitize_export_filename(&name);
    if !safe.to_ascii_lowercase().ends_with(".cube") {
        safe.push_str(".cube");
    }
    let out_path = dir.join(&safe);
    fs::write(&out_path, cube_text.as_bytes())
        .map_err(|e| format!("Impossible d'écrire la LUT partagée {:?} : {}", out_path, e))?;
    Ok(out_path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn list_kaona_shared_luts(app: AppHandle) -> Vec<String> {
    let dir = kaona_shared_looks_dir(&app);
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_file()
            && p.extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("cube"))
        {
            out.push(p.to_string_lossy().into_owned());
        }
    }
    out.sort();
    out
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DcimVolume {
    pub label: String,
    pub mount_path: String,
    pub dcim_path: String,
    pub photo_count_estimate: usize,
    pub os_hint: String,
}

fn find_dcim_subdir(mount_root: &Path) -> Option<PathBuf> {
    let upper = mount_root.join("DCIM");
    if upper.exists() && upper.is_dir() {
        return Some(upper);
    }
    let lower = mount_root.join("dcim");
    if lower.exists() && lower.is_dir() {
        return Some(lower);
    }
    if let Ok(entries) = fs::read_dir(mount_root) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir()
                && p.file_name()
                    .and_then(|n| n.to_str())
                    .is_some_and(|n| n.eq_ignore_ascii_case("dcim"))
            {
                return Some(p);
            }
        }
    }
    None
}

fn estimate_dcim_photo_count(dcim_dir: &Path, cap: usize) -> usize {
    let mut count = 0usize;
    for entry in walkdir::WalkDir::new(dcim_dir)
        .max_depth(4)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        if entry.file_type().is_file() && crate::scan::is_supported_photo(entry.path()) {
            count += 1;
            if count >= cap {
                break;
            }
        }
    }
    count
}

/// Types de lecteurs Windows sondés pour une carte DCIM : amovible (2, lecteur de cartes,
/// appareil en stockage de masse) et fixe (3, disque USB externe). Jamais réseau (4), optique (5),
/// RAM (6) ni inconnu (0, 1).
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
pub(crate) fn dcim_drive_type_ok(drive_type: u32) -> bool {
    matches!(drive_type, 2 | 3)
}

#[cfg(target_os = "windows")]
fn windows_drive_type(root: &str) -> u32 {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetDriveTypeW(root_path_name: *const u16) -> u32;
    }
    let wide: Vec<u16> = root.encode_utf16().chain(std::iter::once(0)).collect();
    // SAFETY : chaîne UTF-16 terminée par un zéro, vivante pendant l'appel ; aucune écriture.
    unsafe { GetDriveTypeW(wide.as_ptr()) }
}

/// Dossier DCIM sous sa forme canonique, s'il reste sous le point de montage une fois les liens et
/// jonctions résolus. Sinon `None` : il n'est ni accordé ni proposé.
pub(crate) fn dcim_inside_mount(mount: &Path, dcim: &Path) -> Option<PathBuf> {
    let mount = dunce::canonicalize(mount).ok()?;
    let dcim = dunce::canonicalize(dcim).ok()?;
    (dcim != mount && dcim.starts_with(&mount)).then_some(dcim)
}

#[tauri::command]
pub fn detect_removable_dcim_volumes(app: AppHandle, roots: State<'_, AllowedRoots>) -> Vec<DcimVolume> {
    let mut candidate_mounts: Vec<(String, PathBuf)> = Vec::new();

    #[cfg(target_os = "windows")]
    {
        for letter in b'D'..=b'Z' {
            let drive = format!("{}:\\", letter as char);
            // Le type est lu avant tout accès disque ; un lecteur réseau n'est jamais sondé
            // (pas de connexion SMB), ni un lecteur optique, virtuel en RAM ou inconnu.
            if !dcim_drive_type_ok(windows_drive_type(&drive)) {
                continue;
            }
            let p = PathBuf::from(&drive);
            if p.exists() {
                candidate_mounts.push((format!("Lecteur ({}:)", letter as char), p));
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        let volumes = Path::new("/Volumes");
        if let Ok(entries) = fs::read_dir(volumes) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_dir() {
                    let name = p
                        .file_name()
                        .and_then(|n| n.to_str())
                        .unwrap_or("Carte SD")
                        .to_string();
                    if name != "Macintosh HD" && !name.starts_with('.') {
                        candidate_mounts.push((format!("Volume macOS · {}", name), p));
                    }
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        let mut linux_roots = vec![PathBuf::from("/mnt"), PathBuf::from("/media")];
        if let Ok(user) = std::env::var("USER") {
            linux_roots.insert(0, PathBuf::from("/run/media").join(&user));
            linux_roots.insert(0, PathBuf::from("/media").join(&user));
        }
        for root in linux_roots {
            if let Ok(entries) = fs::read_dir(&root) {
                for entry in entries.flatten() {
                    let p = entry.path();
                    if p.is_dir() {
                        let name = p
                            .file_name()
                            .and_then(|n| n.to_str())
                            .unwrap_or("Carte SD")
                            .to_string();
                        if !name.starts_with('.') {
                            candidate_mounts.push((format!("Volume Linux · {}", name), p));
                        }
                    }
                }
            }
        }
    }

    let mut seen = BTreeSet::new();
    let mut volumes_out = Vec::new();
    for (label, mount) in candidate_mounts {
        // Un `DCIM` qui est une jonction ou un lien vers ailleurs (`C:\\Users\\…`) est ignoré.
        if let Some(dcim) = find_dcim_subdir(&mount).and_then(|d| dcim_inside_mount(&mount, &d)) {
            let dcim_str = dcim.to_string_lossy().into_owned();
            if !seen.insert(dcim_str.clone()) {
                continue;
            }
            // Volume trouvé par Rust : lecture seule, pour cette session uniquement.
            roots.grant_session_dir(&app, &dcim, false, "dcim");
            let count = estimate_dcim_photo_count(&dcim, 1000);
            volumes_out.push(DcimVolume {
                label,
                mount_path: mount.to_string_lossy().into_owned(),
                dcim_path: dcim_str,
                photo_count_estimate: count,
                os_hint: std::env::consts::OS.to_string(),
            });
        }
    }
    volumes_out
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportTransferItem {
    pub source_path: String,
    pub captured_date_iso: Option<String>,
    pub rename_to: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportTransferResultItem {
    pub source_path: String,
    pub final_path: String,
    pub sha256_prefix: String,
    pub action: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferImportReport {
    pub transferred: Vec<ImportTransferResultItem>,
    pub skipped_duplicates: Vec<String>,
    pub errors: Vec<String>,
}

fn sha256_file_hex(path: &Path) -> Result<String, String> {
    let mut f = File::open(path).map_err(|e| format!("Lecture impossible {:?} : {}", path, e))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = f
            .read(&mut buf)
            .map_err(|e| format!("Erreur lecture {:?} : {}", path, e))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

/// Dossier daté d'un import : les 10 premiers caractères de la date ISO, au format `AAAA-MM-JJ`
/// strict (chiffres, mois 01-12, jour 01-31). Pas de date : `2026-01-01`, comme avant.
pub(crate) fn import_date_folder(captured_date_iso: Option<&str>) -> Option<String> {
    let Some(raw) = captured_date_iso else {
        return Some("2026-01-01".to_string());
    };
    let d = raw.get(0..10)?.as_bytes();
    let digits = |r: std::ops::Range<usize>| d[r].iter().all(u8::is_ascii_digit);
    if !(digits(0..4) && d[4] == b'-' && digits(5..7) && d[7] == b'-' && digits(8..10)) {
        return None;
    }
    let month = (d[5] - b'0') * 10 + (d[6] - b'0');
    let day = (d[8] - b'0') * 10 + (d[9] - b'0');
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    Some(String::from_utf8_lossy(d).into_owned())
}

/// Sort de la source après une copie vérifiée en mode « déplacer ».
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum MoveSourceRemoval {
    /// Source en lecture seule hors DCIM (cache d'aperçus, dossier confirmé en lecture) : gardée.
    Keep,
    /// Source dans un dossier accordé en écriture : à la corbeille du système.
    Trash,
    /// Carte DCIM détectée : suppression après copie vérifiée (`sec-04-perimetre-options.md`, choix 4).
    Remove,
}

pub(crate) fn move_source_removal(writable: bool, in_dcim: bool) -> MoveSourceRemoval {
    if in_dcim {
        MoveSourceRemoval::Remove
    } else if writable {
        MoveSourceRemoval::Trash
    } else {
        MoveSourceRemoval::Keep
    }
}

fn remove_move_source(path: &Path, how: MoveSourceRemoval) -> bool {
    match how {
        MoveSourceRemoval::Keep => false,
        MoveSourceRemoval::Trash => trash::delete(path).is_ok(),
        MoveSourceRemoval::Remove => fs::remove_file(path).is_ok(),
    }
}

#[tauri::command]
pub fn transfer_import_files(
    app: AppHandle,
    roots: State<'_, AllowedRoots>,
    items: Vec<ImportTransferItem>,
    dest_root: Option<String>,
    mode: String,
    subfolder_mode: Option<String>,
) -> TransferImportReport {
    let normalized_mode = mode.trim().to_ascii_lowercase();
    let sub_mode = subfolder_mode
        .unwrap_or_else(|| "yyyy/yyyy-mm-dd".to_string())
        .to_ascii_lowercase();

    let base_dest = dest_root
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| default_library_dir(&app));

    let mut transferred = Vec::new();
    let mut skipped_duplicates = Vec::new();
    let mut errors = Vec::new();

    // La destination n'est contrôlée que pour une copie ou un déplacement.
    if !(normalized_mode == "add" || normalized_mode.is_empty()) {
        if let Err(e) = roots.check(&base_dest.to_string_lossy(), Access::Write) {
            errors.push(e);
            return TransferImportReport { transferred, skipped_duplicates, errors };
        }
    }

    for item in items {
        let src = Path::new(&item.source_path);
        let src_resolved = match roots.check(&item.source_path, Access::Read) {
            Ok(r) => r,
            Err(e) => {
                errors.push(e);
                continue;
            }
        };
        if !src.exists() || !src.is_file() {
            errors.push(format!("Fichier source introuvable : {}", item.source_path));
            continue;
        }

        if normalized_mode == "add" || normalized_mode.is_empty() {
            let digest = sha256_file_hex(src)
                .map(|h| h[..16.min(h.len())].to_string())
                .unwrap_or_default();
            transferred.push(ImportTransferResultItem {
                source_path: item.source_path.clone(),
                final_path: item.source_path,
                sha256_prefix: digest,
                action: "added-in-place".to_string(),
            });
            continue;
        }

        // la date devient un nom de dossier : `AAAA-MM-JJ` strict, sinon
        // `..` ou un chemin réseau sortiraient de la destination.
        let Some(date_str) = import_date_folder(item.captured_date_iso.as_deref()) else {
            errors.push(format!("Date de prise de vue invalide : {}", item.source_path));
            continue;
        };
        let year_str = &date_str[0..4];

        let target_dir = match sub_mode.as_str() {
            "flat" | "none" => base_dest.clone(),
            "yyyy-mm-dd" => base_dest.join(&date_str),
            _ => base_dest.join(year_str).join(&date_str),
        };

        // Contrôlé AVANT d'être créé, puis créé sous sa forme résolue.
        let target_dir = match roots.check(&target_dir.to_string_lossy(), Access::Write) {
            Ok(resolved) => resolved,
            Err(e) => {
                errors.push(e);
                continue;
            }
        };
        if let Err(e) = fs::create_dir_all(&target_dir) {
            errors.push(format!("Impossible de créer {:?} : {}", target_dir, e));
            continue;
        }

        let orig_name = src
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("photo.dng");
        let desired_name = item
            .rename_to
            .as_deref()
            .map(sanitize_export_filename)
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| orig_name.to_string());

        let dst = target_dir.join(&desired_name);
        if let Err(e) = roots.check(&dst.to_string_lossy(), Access::Write) {
            errors.push(e);
            continue;
        }
        let src_hash = match sha256_file_hex(src) {
            Ok(h) => h,
            Err(e) => {
                errors.push(e);
                continue;
            }
        };

        if dst.exists() {
            if let Ok(dst_hash) = sha256_file_hex(&dst) {
                if dst_hash == src_hash {
                    skipped_duplicates.push(dst.to_string_lossy().into_owned());
                    continue;
                }
            }
        }

        // Si un autre fichier porte déjà le même nom mais un contenu différent, suffixer `-2`, `-3`, etc.
        let mut final_dst = dst.clone();
        if final_dst.exists() {
            let stem = dst
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("photo");
            let ext = dst.extension().and_then(|e| e.to_str()).unwrap_or("");
            for idx in 2..1000 {
                let candidate = if ext.is_empty() {
                    target_dir.join(format!("{}-{}", stem, idx))
                } else {
                    target_dir.join(format!("{}-{}.{}", stem, idx, ext))
                };
                if !candidate.exists() {
                    final_dst = candidate;
                    break;
                }
            }
        }

        if let Err(e) = fs::copy(src, &final_dst) {
            errors.push(format!("Échec copie {:?} -> {:?} : {}", src, final_dst, e));
            continue;
        }

        // Vérification d'intégrité SHA-256 stricte avant validation ou suppression source (mode Move)
        match sha256_file_hex(&final_dst) {
            Ok(dst_hash) if dst_hash == src_hash => {
                // la source n'est effacée que si on a le droit d'écrire, ou si
                // elle est sur une carte DCIM détectée (suppression après copie vérifiée, choix acté).
                // Hors DCIM, elle part à la corbeille, jamais en suppression définitive.
                let removal = if normalized_mode == "move" {
                    move_source_removal(roots.is_allowed(&src_resolved, Access::Write), roots.in_dcim_session(&src_resolved))
                } else {
                    MoveSourceRemoval::Keep
                };
                // Un sidecar qui est un lien symbolique n'est ni copié (on copierait sa cible) ni supprimé.
                if let Some(old_xmp) = owned_xmp_sidecar(src).filter(|x| is_regular_file(x)) {
                    let new_xmp = moved_xmp_sidecar_path(&old_xmp, src, &final_dst);
                    let _ = fs::copy(&old_xmp, &new_xmp);
                    let _ = remove_move_source(&old_xmp, removal);
                }
                let action = if normalized_mode == "move" {
                    if removal != MoveSourceRemoval::Keep && remove_move_source(src, removal) {
                        "moved".to_string()
                    } else {
                        "copied-source-locked".to_string()
                    }
                } else {
                    "copied".to_string()
                };
                transferred.push(ImportTransferResultItem {
                    source_path: item.source_path,
                    final_path: final_dst.to_string_lossy().into_owned(),
                    sha256_prefix: src_hash[..16.min(src_hash.len())].to_string(),
                    action,
                });
            }
            _ => {
                let _ = fs::remove_file(&final_dst);
                errors.push(format!(
                    "Échec de vérification SHA-256 après transfert de {:?} (source conservée intacte).",
                    src
                ));
            }
        }
    }

    TransferImportReport {
        transferred,
        skipped_duplicates,
        errors,
    }
}

/// Clé publique Ed25519 officielle pour la signature des mises à jour de Kaona Frame.
/// Clé privée hors dépôt.
pub const UPDATE_PUBLIC_KEY: [u8; 32] = [
    0xa3, 0x99, 0x59, 0xb8, 0x17, 0xa1, 0x72, 0xea,
    0x86, 0x87, 0x89, 0xb0, 0xa2, 0xd4, 0x91, 0xa4,
    0x4f, 0x82, 0xff, 0x0c, 0x89, 0x75, 0xda, 0xe4,
    0x9f, 0xff, 0x09, 0xfe, 0x17, 0xaa, 0x60, 0xe4,
];

/// Préfixe de chemin exact du canal officiel de mise à jour (voir `src/ui/modals.js`). L'hôte est celui
/// de kaona-api configuré au build (`services.rs`) ; sans lui, aucune URL de mise à jour n'est acceptée.
const UPDATE_PATH_PREFIX: &str = "/v1/updates/darkroom/files/";
/// Taille maximale acceptée pour un installeur (les paquets actuels pèsent quelques dizaines de Mo).
const UPDATE_MAX_BYTES: u64 = 1024 * 1024 * 1024;

/// Valide l'URL d'un paquet de mise à jour avec un vrai parseur d'URL :
/// HTTPS uniquement, hôte exact, pas d'identifiants (`user:pass@`), pas de port, chemin officiel.
/// Un découpage de chaîne acceptait `https://github.com:x@evil.example/a.exe`.
fn trusted_update_url(raw: &str) -> Option<tauri_plugin_http::reqwest::Url> {
    trusted_update_url_for(raw, crate::services::update_host())
}

/// Même validation pour un hôte donné ; `None` (canal non configuré) refuse toute URL.
fn trusted_update_url_for(raw: &str, host: Option<&str>) -> Option<tauri_plugin_http::reqwest::Url> {
    let host = host?;
    let url = tauri_plugin_http::reqwest::Url::parse(raw.trim()).ok()?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return None;
    }
    if url.host_str()? != host {
        return None;
    }
    let path = url.path();
    if !path.starts_with(UPDATE_PATH_PREFIX) || path.contains("..") || path.contains('\\') {
        return None;
    }
    Some(url)
}

/// Normalise une empreinte SHA-256 attendue (`<64 hex>` ou `sha256:<64 hex>`), en minuscules.
fn normalize_expected_sha256(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    let hex_part = trimmed
        .strip_prefix("sha256:")
        .or_else(|| trimmed.strip_prefix("SHA256:"))
        .unwrap_or(trimmed)
        .trim();
    if hex_part.len() == 64 && hex_part.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(hex_part.to_ascii_lowercase())
    } else {
        None
    }
}

/// Analyse et extrait une signature cryptographique Ed25519 (64 octets).
/// Accepte les formats standards : Hexadécimal (128 cars), Base64 (86..88 cars)
/// ou format Minisign (ligne de signature base64).
pub(crate) fn parse_ed25519_signature(raw: &str) -> Option<[u8; 64]> {
    let mut trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }

    // Support des fichiers/signatures Minisign multi-lignes :
    // untrusted comment: signature from kaona secret key
    // <signature_base64>
    // trusted comment: ...
    if trimmed.contains('\n') || trimmed.starts_with("untrusted comment:") {
        for line in trimmed.lines() {
            let l = line.trim();
            if !l.is_empty() && !l.starts_with("untrusted comment:") && !l.starts_with("trusted comment:") {
                trimmed = l;
                break;
            }
        }
    }

    if let Some(rest) = trimmed
        .strip_prefix("ed25519:")
        .or_else(|| trimmed.strip_prefix("ED25519:"))
        .or_else(|| trimmed.strip_prefix("sig:"))
    {
        trimmed = rest.trim();
    }

    // 1. Format hexadécimal (128 caractères hex)
    if trimmed.len() == 128 && trimmed.bytes().all(|b| b.is_ascii_hexdigit()) {
        if let Ok(bytes) = hex::decode(trimmed) {
            if bytes.len() == 64 {
                let mut out = [0u8; 64];
                out.copy_from_slice(&bytes);
                return Some(out);
            }
        }
    }

    // 2. Format Base64 standard
    use base64::Engine;
    if let Ok(bytes) = base64::prelude::BASE64_STANDARD.decode(trimmed) {
        if bytes.len() == 64 {
            let mut out = [0u8; 64];
            out.copy_from_slice(&bytes);
            return Some(out);
        }
    }

    // 3. Format Base64 URL-safe (avec ou sans padding)
    if let Ok(bytes) = base64::prelude::BASE64_URL_SAFE_NO_PAD.decode(trimmed) {
        if bytes.len() == 64 {
            let mut out = [0u8; 64];
            out.copy_from_slice(&bytes);
            return Some(out);
        }
    }
    if let Ok(bytes) = base64::prelude::BASE64_URL_SAFE.decode(trimmed) {
        if bytes.len() == 64 {
            let mut out = [0u8; 64];
            out.copy_from_slice(&bytes);
            return Some(out);
        }
    }

    None
}

/// Message signé d'un paquet de mise à jour (format v2, release v2.3.2) : la signature couvre la
/// **version** annoncée et l'empreinte SHA-256 du paquet. La signature d'un ancien paquet ne vaut donc
/// que pour son ancienne version, que le client refuse (voir `is_newer_version`) : on ne peut plus
/// rejouer un vieux paquet signé pour faire revenir une version vulnérable (audit, écart P1).
/// Même format que `signedMessageV2` dans `scripts/sign-update.mjs`.
pub(crate) fn update_signed_message_v2(version: &str, sha256_hex: &str) -> String {
    format!("kaona-darkroom-update:v2:version:{}:sha256:{}", version, sha256_hex)
}

/// Version `x.y.z` stricte (pas de préfixe `v`, pas de pré-version) : sinon `None`.
pub(crate) fn parse_release_version(raw: &str) -> Option<(u64, u64, u64)> {
    let mut parts = raw.split('.');
    let mut next = || -> Option<u64> {
        let p = parts.next()?;
        if p.is_empty() || p.len() > 6 || !p.bytes().all(|c| c.is_ascii_digit()) {
            return None;
        }
        p.parse().ok()
    };
    let v = (next()?, next()?, next()?);
    if parts.next().is_some() {
        return None;
    }
    Some(v)
}

/// Vrai seulement si `candidate` est une version strictement plus récente que `current`.
pub(crate) fn is_newer_version(candidate: &str, current: &str) -> bool {
    match (parse_release_version(candidate), parse_release_version(current)) {
        (Some(a), Some(b)) => a > b,
        _ => false,
    }
}

/// Vérifie la signature Ed25519 (format v2) d'un paquet avec la clé publique officielle.
/// Les formats v1 (empreinte seule) et « signature directe des octets » ne sont plus acceptés :
/// ils ne disaient pas de quelle version il s'agissait.
pub fn verify_ed25519_update_signature(
    public_key_bytes: &[u8; 32],
    version: &str,
    sha256_hex: &str,
    sig_bytes: &[u8; 64],
) -> bool {
    use ed25519_dalek::{Signature, VerifyingKey};
    if parse_release_version(version).is_none() {
        return false;
    }
    let Ok(verifying_key) = VerifyingKey::from_bytes(public_key_bytes) else {
        return false;
    };
    let sig = Signature::from_bytes(sig_bytes);
    verifying_key
        .verify_strict(update_signed_message_v2(version, sha256_hex).as_bytes(), &sig)
        .is_ok()
}

/// Crée un dossier neuf, à nom non prévisible, réservé à ce téléchargement
/// (`create` échoue si le dossier existe déjà ; droits `0700` sous Unix).
fn create_private_update_dir() -> Result<PathBuf, String> {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let dir = std::env::temp_dir().join(format!(
        "kaona-darkroom-update-{}-{:x}",
        std::process::id(),
        nanos
    ));
    #[cfg_attr(not(unix), allow(unused_mut))]
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder
        .create(&dir)
        .map_err(|e| format!("Dossier temporaire de mise à jour indisponible : {}", e))?;
    Ok(dir)
}

/// Télécharge l'installeur de mise à jour (`.exe`, `.dmg`, `.deb`, `.AppImage`) depuis le canal officiel,
/// vérifie son empreinte SHA-256 ainsi que sa signature cryptographique asymétrique Ed25519
/// sur les octets reçus en mémoire, puis lance l'installation native.
#[tauri::command]
pub async fn download_and_launch_update(
    url: String,
    expected_sha256: Option<String>,
    signature: Option<String>,
    version: Option<String>,
) -> Result<String, String> {
    // Paquet MSIX (Microsoft Store) : c'est le Store qui met l'application à jour.
    if crate::packaging::is_msix_packaged() {
        return Err(crate::packaging::MSIX_UPDATE_REFUSED.into());
    }
    // Version annoncée par le manifeste : elle doit être plus récente que la version installée,
    // et la signature la couvre (un vieux paquet signé ne peut pas se faire passer pour une nouvelle).
    let Some(version) = version
        .as_deref()
        .map(str::trim)
        .filter(|v| parse_release_version(v).is_some())
        .map(str::to_owned)
    else {
        return Err("Mise à jour refusée : version absente ou invalide dans le manifeste.".into());
    };
    if !is_newer_version(&version, env!("CARGO_PKG_VERSION")) {
        return Err(format!(
            "Mise à jour refusée : la version {} n'est pas plus récente que la version installée ({}).",
            version,
            env!("CARGO_PKG_VERSION")
        ));
    }
    let Some(parsed_url) = trusted_update_url(&url) else {
        return Err("URL de mise à jour refusée : seul le canal officiel HTTPS de kaona-api (configuré au build) est accepté.".into());
    };
    let Some(expected) = expected_sha256.as_deref().and_then(normalize_expected_sha256) else {
        return Err("Mise à jour refusée : empreinte SHA-256 absente ou invalide dans le manifeste.".into());
    };

    let raw_name = parsed_url
        .path_segments()
        .and_then(|mut segments| segments.next_back())
        .filter(|s| !s.is_empty())
        .unwrap_or("Kaona-Darkroom-Update.exe");
    let safe_name: String = raw_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ' ') {
                c
            } else {
                '_'
            }
        })
        .collect();

    let lower_name = safe_name.to_ascii_lowercase();
    let allowed_ext = lower_name.ends_with(".exe")
        || lower_name.ends_with(".msi")
        || lower_name.ends_with(".dmg")
        || lower_name.ends_with(".pkg")
        || lower_name.ends_with(".deb")
        || lower_name.ends_with(".appimage");
    if !allowed_ext {
        return Err("Extension d'installeur non reconnue (.exe, .dmg, .deb ou .AppImage attendu).".into());
    }

    // Aucune redirection suivie : le canal officiel sert le fichier directement,
    // et une redirection ferait sortir le téléchargement de l'hôte validé ci-dessus.
    let client = tauri_plugin_http::reqwest::Client::builder()
        .redirect(tauri_plugin_http::reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| format!("Client de mise à jour indisponible : {}", e))?;
    let resp = client
        .get(parsed_url.clone())
        .send()
        .await
        .map_err(|e| format!("Échec du téléchargement de la mise à jour : {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("Serveur de mise à jour indisponible (HTTP {}).", resp.status()));
    }
    if resp.content_length().is_some_and(|len| len > UPDATE_MAX_BYTES) {
        return Err("Paquet de mise à jour refusé : taille annoncée anormale.".into());
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Lecture du paquet interrompue : {}", e))?;
    if bytes.len() < 1024 || bytes.len() as u64 > UPDATE_MAX_BYTES {
        return Err("Paquet de mise à jour invalide ou incomplet.".into());
    }

    // 1. Empreinte calculée sur les octets en mémoire, avant toute écriture sur disque :
    // rien n'est écrit ni exécuté si elle ne correspond pas.
    let actual = hex::encode(Sha256::digest(&bytes));
    if actual != expected {
        return Err("Empreinte SHA-256 du paquet téléchargé non conforme (paquet rejeté, rien n'a été écrit).".into());
    }

    // 2. Contrôle cryptographique asymétrique Ed25519 :
    // Signature v2 (liée à la version) : paramètre d'appel, sinon fichier distant `<url>.v2.sig`.
    // Le fichier `<url>.sig` (format v1) reste publié pour les versions 2.3.1 et antérieures.
    let mut sig_bytes_opt = signature.as_deref().and_then(parse_ed25519_signature);

    if sig_bytes_opt.is_none() {
        let sig_url_str = format!("{}.v2.sig", parsed_url);
        if let Some(sig_url) = trusted_update_url(&sig_url_str) {
            if let Ok(sig_resp) = client.get(sig_url).send().await {
                if sig_resp.status().is_success() {
                    if let Ok(sig_text) = sig_resp.text().await {
                        sig_bytes_opt = parse_ed25519_signature(&sig_text);
                    }
                }
            }
        }
    }

    let Some(sig_bytes) = sig_bytes_opt else {
        return Err("Mise à jour refusée : signature cryptographique Ed25519 officielle absente.".into());
    };

    if !verify_ed25519_update_signature(&UPDATE_PUBLIC_KEY, &version, &actual, &sig_bytes) {
        return Err("Mise à jour refusée : signature cryptographique Ed25519 non conforme (paquet non authentique rejeté, rien n'a été écrit).".into());
    }

    let dest_dir = create_private_update_dir()?;
    let dest_path = dest_dir.join(&safe_name);
    fs::write(&dest_path, &bytes).map_err(|e| format!("Écriture temporaire impossible : {}", e))?;

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new(&dest_path)
            .spawn()
            .map_err(|e| format!("Impossible de lancer l'installeur Windows : {}", e))?;
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&dest_path)
            .spawn()
            .map_err(|e| format!("Impossible d'ouvrir l'image disque macOS (.dmg) : {}", e))?;
    }

    #[cfg(target_os = "linux")]
    {
        if lower_name.ends_with(".appimage") {
            use std::os::unix::fs::PermissionsExt;
            if let Ok(meta) = fs::metadata(&dest_path) {
                let mut perms = meta.permissions();
                perms.set_mode(0o755);
                let _ = fs::set_permissions(&dest_path, perms);
            }
            std::process::Command::new(&dest_path)
                .spawn()
                .map_err(|e| format!("Impossible de lancer l'AppImage : {}", e))?;
        } else {
            std::process::Command::new("xdg-open")
                .arg(&dest_path)
                .spawn()
                .map_err(|e| format!("Impossible d'ouvrir le paquet .deb : {}", e))?;
        }
    }

    Ok(dest_path.to_string_lossy().into_owned())
}

#[cfg(test)]
mod update_tests {
    use super::{normalize_expected_sha256, trusted_update_url_for};

    const HOST: Option<&str> = Some("kaona-api.example.com");

    #[test]
    fn accepts_only_the_official_update_channel() {
        assert!(trusted_update_url_for(
            "https://kaona-api.example.com/v1/updates/darkroom/files/KaonaDarkroom_2.2.1_windows-x86_64.exe",
            HOST
        )
        .is_some());
    }

    #[test]
    fn rejects_userinfo_fragment_port_and_foreign_hosts() {
        for url in [
            // Contournements connus
            "https://github.com:x@evil.example/a.exe",
            "https://evil.example#.kaona-api.example.com/a.exe",
            "https://kaona-api.example.com:x@evil.example/v1/updates/darkroom/files/a.exe",
            "https://kaona-api.example.com@evil.example/v1/updates/darkroom/files/a.exe",
            "https://evil.example/v1/updates/darkroom/files/a.exe#@kaona-api.example.com",
            "https://evil.example\\@kaona-api.example.com/v1/updates/darkroom/files/a.exe",
            // Hôtes auparavant acceptés en bloc
            "https://github.com/attaquant/x/releases/download/v9/setup.exe",
            "https://raw.githubusercontent.com/attaquant/x/main/setup.exe",
            "https://autre.example.com/v1/updates/darkroom/files/a.exe",
            "https://kaona-api.example.com.evil.example/v1/updates/darkroom/files/a.exe",
            // Schéma, port et chemin
            "http://kaona-api.example.com/v1/updates/darkroom/files/a.exe",
            "https://kaona-api.example.com:8443/v1/updates/darkroom/files/a.exe",
            "https://kaona-api.example.com/autre/a.exe",
            "https://kaona-api.example.com/v1/updates/darkroom/files/../../../x/a.exe",
            "",
        ] {
            assert!(trusted_update_url_for(url, HOST).is_none(), "URL acceptée à tort : {url}");
        }
    }

    #[test]
    fn refuses_every_url_without_a_configured_channel() {
        let ok = "https://kaona-api.example.com/v1/updates/darkroom/files/a.exe";
        assert!(trusted_update_url_for(ok, None).is_none());
        assert!(trusted_update_url_for(ok, Some("autre.example.com")).is_none());
    }

    #[test]
    fn expected_sha256_must_be_64_hex_digits() {
        let hex = "e68acd97b7e04e6912aff5a1217b4de5d2c3d2898da8a8d03164d266ddc8d527";
        assert_eq!(normalize_expected_sha256(hex).as_deref(), Some(hex));
        assert_eq!(normalize_expected_sha256(&format!("sha256:{hex}")).as_deref(), Some(hex));
        assert_eq!(normalize_expected_sha256(&hex.to_ascii_uppercase()).as_deref(), Some(hex));
        assert!(normalize_expected_sha256("").is_none());
        assert!(normalize_expected_sha256("sha256:").is_none());
        assert!(normalize_expected_sha256(&hex[..63]).is_none());
        assert!(normalize_expected_sha256(&format!("{}g", &hex[..63])).is_none());
    }

    #[test]
    /// Vecteur produit par `scripts/sign-update.mjs` (clé de test, seed 0x2a × 32, version 2.3.2) :
    /// le contenu du fichier `.v2.sig` publié par la release doit être accepté tel quel par le client.
    fn signature_file_from_release_script_is_accepted() {
        use super::{parse_ed25519_signature, verify_ed25519_update_signature};
        use sha2::Digest;

        let sig_file = "e4217f9e1d13ce863b558b925cab2f5c0c5556ba7fe3ecef2a00ee1bdcee4fd3be6ba22228bf2009f186b45ccb1e88ce2690926e87583fbe8a0bacbcda06ad0f\n";
        let package = b"Kaona Darkroom Test Package Bytes v2.2.0";
        let sha256_hex = hex::encode(sha2::Sha256::digest(package));
        let public_key = ed25519_dalek::SigningKey::from_bytes(&[42u8; 32]).verifying_key().to_bytes();

        let sig = parse_ed25519_signature(sig_file).expect("format du fichier .v2.sig reconnu");
        assert!(verify_ed25519_update_signature(&public_key, "2.3.2", &sha256_hex, &sig));
        // Le même paquet présenté comme une autre version est refusé.
        assert!(!verify_ed25519_update_signature(&public_key, "2.3.3", &sha256_hex, &sig));
        assert!(!verify_ed25519_update_signature(&public_key, "2.3.2", &hex::encode(sha2::Sha256::digest(b"autre paquet")), &sig));
    }

    #[test]
    fn embedded_update_public_key_is_a_valid_ed25519_point() {
        assert!(ed25519_dalek::VerifyingKey::from_bytes(&super::UPDATE_PUBLIC_KEY).is_ok());
    }

    #[test]
    fn parse_ed25519_signature_handles_hex_base64_and_minisign() {
        use super::parse_ed25519_signature;

        let raw_hex = "e99eb0f37f52770f4e904fbcd15160de2d2b9db420e47a4c9eade3dc57a8b8ce1a25a7ddce4bdcf47a49aff893bd5b4ff7012dccd9d17b6b57a07dface4c4a01";
        let parsed_hex = parse_ed25519_signature(raw_hex);
        assert!(parsed_hex.is_some());
        assert_eq!(hex::encode(parsed_hex.unwrap()), raw_hex);

        let raw_b64 = "6Z6w839Sdw9OkE+80VFg3i0rnbQg5HpMnq3j3FeouM4aJafdzkvc9HpJr/iTvVtP9wEtzNnRe2tXoH36zkxKAQ==";
        let parsed_b64 = parse_ed25519_signature(raw_b64);
        assert!(parsed_b64.is_some());
        assert_eq!(hex::encode(parsed_b64.unwrap()), raw_hex);

        let prefixed = format!("ed25519:{raw_hex}");
        assert_eq!(parse_ed25519_signature(&prefixed), parsed_hex);

        let minisign_format = format!("untrusted comment: signature from kaona secret key\n{raw_b64}\ntrusted comment: timestamp:1763640000\n...");
        assert_eq!(parse_ed25519_signature(&minisign_format), parsed_hex);

        // Rejets stricts de données invalides ou tronquées
        assert!(parse_ed25519_signature("").is_none());
        assert!(parse_ed25519_signature("short_signature").is_none());
        assert!(parse_ed25519_signature(&raw_hex[..120]).is_none());
    }

    #[test]
    fn ed25519_signature_verification_enforces_authenticity_and_version() {
        use super::{update_signed_message_v2, verify_ed25519_update_signature};
        use ed25519_dalek::{Signer, SigningKey};
        use sha2::Digest;

        let signing_key = SigningKey::from_bytes(&[42u8; 32]);
        let pk_bytes = signing_key.verifying_key().to_bytes();
        let package = b"Kaona Darkroom Test Package Bytes v2.2.0";
        let sha256_hex = hex::encode(sha2::Sha256::digest(package));

        // 1. Signature v2 : version + empreinte.
        let sig = signing_key.sign(update_signed_message_v2("2.3.2", &sha256_hex).as_bytes()).to_bytes();
        assert!(verify_ed25519_update_signature(&pk_bytes, "2.3.2", &sha256_hex, &sig));

        // 2. Rejeu : la même signature présentée pour une autre version est refusée.
        assert!(!verify_ed25519_update_signature(&pk_bytes, "2.4.0", &sha256_hex, &sig));
        assert!(!verify_ed25519_update_signature(&pk_bytes, "v2.3.2", &sha256_hex, &sig));

        // 3. Les anciens formats ne sont plus acceptés : v1 (empreinte seule) et octets bruts.
        let v1 = signing_key.sign(format!("kaona-darkroom-update:v1:sha256:{}", sha256_hex).as_bytes()).to_bytes();
        assert!(!verify_ed25519_update_signature(&pk_bytes, "2.3.2", &sha256_hex, &v1));
        let direct = signing_key.sign(package).to_bytes();
        assert!(!verify_ed25519_update_signature(&pk_bytes, "2.3.2", &sha256_hex, &direct));

        // 4. Empreinte modifiée, signature corrompue, autre clé : refusés.
        let bad_sha256 = format!("00{}", &sha256_hex[2..]);
        assert!(!verify_ed25519_update_signature(&pk_bytes, "2.3.2", &bad_sha256, &sig));
        let mut corrupted = sig;
        corrupted[0] ^= 0x01;
        assert!(!verify_ed25519_update_signature(&pk_bytes, "2.3.2", &sha256_hex, &corrupted));
        let foreign = SigningKey::from_bytes(&[99u8; 32]).verifying_key().to_bytes();
        assert!(!verify_ed25519_update_signature(&foreign, "2.3.2", &sha256_hex, &sig));
    }

    #[test]
    fn only_strictly_newer_release_versions_are_installed() {
        use super::{is_newer_version, parse_release_version};
        assert_eq!(parse_release_version("2.3.2"), Some((2, 3, 2)));
        for bad in ["", "2.3", "2.3.2.1", "v2.3.2", "2.3.2-rc.1", "2..2", "2.3.x", " 2.3.2"] {
            assert!(parse_release_version(bad).is_none(), "version acceptée à tort : {bad:?}");
        }
        assert!(is_newer_version("2.3.2", "2.3.1"));
        assert!(is_newer_version("2.10.0", "2.9.9"));
        assert!(is_newer_version("3.0.0", "2.99.99"));
        assert!(!is_newer_version("2.3.1", "2.3.1"), "même version : pas de réinstallation");
        assert!(!is_newer_version("2.2.0", "2.3.1"), "retour en arrière refusé");
        assert!(!is_newer_version("garbage", "2.3.1"));
        // La version compilée est au format attendu (sinon aucune mise à jour ne passerait).
        assert!(parse_release_version(env!("CARGO_PKG_VERSION")).is_some());
    }
}

#[cfg(test)]
mod video_export_tests {
    use super::{unique_export_path, video_export_name};
    use std::fs;

    #[test]
    fn only_mp4_and_webm_names_are_accepted() {
        assert!(video_export_name("Clip.mp4").is_ok());
        assert!(video_export_name("Clip.WEBM").is_ok());
        assert!(video_export_name("Clip.exe").is_err());
        assert!(video_export_name("Clip.mp4.bat").is_err());
        assert!(video_export_name("Clip").is_err());
        // Séparateurs neutralisés : le fichier reste dans le dossier d'export.
        let name = video_export_name("../../Windows/x.mp4").unwrap();
        assert!(!name.contains('/') && !name.contains('\\'), "{name}");
    }

    #[test]
    fn existing_exports_are_never_overwritten() {
        let dir = std::env::temp_dir().join(format!("kaona-video-export-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("Motion.mp4"), b"x").unwrap();
        fs::write(dir.join("Motion-2.mp4"), b"x").unwrap();
        assert_eq!(unique_export_path(&dir, "Motion.mp4"), dir.join("Motion-3.mp4"));
        assert_eq!(unique_export_path(&dir, "Autre.webm"), dir.join("Autre.webm"));
        let _ = fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod sidecar_tests {
    use super::{moved_xmp_sidecar_path, new_xmp_sidecar_path, owned_xmp_sidecar};
    use std::fs;
    use std::path::PathBuf;

    fn temp_dir(tag: &str) -> PathBuf {
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("kaona-sidecar-test-{tag}-{}-{nonce}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn raw_plus_jpeg_sidecar_belongs_to_the_raw() {
        let d = temp_dir("pair");
        for f in ["IMG_1.CR3", "IMG_1.JPG", "IMG_1.xmp"] {
            fs::write(d.join(f), b"x").unwrap();
        }
        assert_eq!(owned_xmp_sidecar(&d.join("IMG_1.CR3")), Some(d.join("IMG_1.xmp")));
        assert_eq!(owned_xmp_sidecar(&d.join("IMG_1.JPG")), None);
        assert_eq!(new_xmp_sidecar_path(&d.join("IMG_1.JPG")), d.join("IMG_1.JPG.xmp"));

        fs::write(d.join("IMG_1.JPG.xmp"), b"jpeg").unwrap();
        assert_eq!(owned_xmp_sidecar(&d.join("IMG_1.JPG")), Some(d.join("IMG_1.JPG.xmp")));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn lone_files_keep_the_usual_sidecar() {
        let d = temp_dir("lone");
        for f in ["A.JPG", "A.xmp", "B.NEF"] {
            fs::write(d.join(f), b"x").unwrap();
        }
        assert_eq!(owned_xmp_sidecar(&d.join("A.JPG")), Some(d.join("A.xmp")));
        assert_eq!(owned_xmp_sidecar(&d.join("B.NEF")), None);
        assert_eq!(new_xmp_sidecar_path(&d.join("B.NEF")), d.join("B.xmp"));
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn deleted_jpeg_does_not_take_the_raw_sidecar_with_it() {
        // `delete_source_file` supprime la photo avant de chercher son sidecar.
        let d = temp_dir("deleted");
        for f in ["IMG_2.ARW", "IMG_2.xmp"] {
            fs::write(d.join(f), b"x").unwrap();
        }
        assert_eq!(owned_xmp_sidecar(&d.join("IMG_2.jpg")), None);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn moved_sidecar_keeps_its_form() {
        let src = PathBuf::from("/a/IMG_1.JPG");
        let dst = PathBuf::from("/b/Voyage_1.JPG");
        assert_eq!(moved_xmp_sidecar_path(&PathBuf::from("/a/IMG_1.JPG.xmp"), &src, &dst), PathBuf::from("/b/Voyage_1.JPG.xmp"));
        assert_eq!(moved_xmp_sidecar_path(&PathBuf::from("/a/IMG_1.xmp"), &src, &dst), PathBuf::from("/b/Voyage_1.xmp"));
    }
}

/// Passage réel par la Corbeille Windows, puis purge de l'élément de test.
#[cfg(all(test, target_os = "windows"))]
mod trash_tests {
    #[test]
    fn deleted_file_goes_to_the_recycle_bin_and_can_be_found_there() {
        let name = format!("kaona-trash-test-{}.txt", std::process::id());
        let path = std::env::temp_dir().join(&name);
        std::fs::write(&path, b"x").unwrap();
        trash::delete(&path).unwrap();
        assert!(!path.exists());
        let items: Vec<_> = trash::os_limited::list()
            .unwrap()
            .into_iter()
            .filter(|item| item.name.to_string_lossy() == name)
            .collect();
        assert_eq!(items.len(), 1, "le fichier doit être dans la corbeille, restaurable");
        trash::os_limited::purge_all(items).unwrap();
    }

#[cfg(test)]
mod audit_p2_tests {
    use crate::files::*;
    use std::fs;

    #[test]
    fn p2_11_import_date_is_a_plain_day() {
        assert_eq!(import_date_folder(None).as_deref(), Some("2026-01-01"));
        assert_eq!(import_date_folder(Some("2024-07-14T10:22:00Z")).as_deref(), Some("2024-07-14"));
        assert_eq!(import_date_folder(Some("2024-12-31")).as_deref(), Some("2024-12-31"));
        for bad in ["", "2024", r"..\..\x\yy", "../../etc/x", r"\\hote\p\xxx", "2024-13-01", "2024-00-10",
            "2024-01-32", "2024-01-00", "2024/01/01", "２０２４-01-01", "abcd-ef-gh", "2024-1-1T00"] {
            assert_eq!(import_date_folder(Some(bad)), None, "date acceptée à tort : {bad}");
        }
    }

    #[test]
    fn p2_13_sidecar_must_be_a_regular_small_file() {
        let dir = std::env::temp_dir().join(format!("kaona-p2-13-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("IMG_1.xmp.d")).unwrap();
        fs::write(dir.join("IMG_2.xmp"), "<x:xmpmeta/>").unwrap();
        assert_eq!(read_sidecar_text(&dir.join("IMG_2.xmp")).as_deref(), Some("<x:xmpmeta/>"));
        assert!(is_regular_file(&dir.join("IMG_2.xmp")));
        assert!(read_sidecar_text(&dir.join("IMG_1.xmp.d")).is_none(), "un dossier n'est pas un sidecar");
        assert!(read_sidecar_text(&dir.join("absent.xmp")).is_none());
        let big = fs::File::create(dir.join("IMG_3.xmp")).unwrap();
        big.set_len(MAX_SIDECAR_BYTES + 1).unwrap();
        drop(big);
        assert!(read_sidecar_text(&dir.join("IMG_3.xmp")).is_none(), "sidecar démesuré refusé");
        #[cfg(unix)]
        {
            fs::write(dir.join("secret"), "PRIVATE KEY").unwrap();
            std::os::unix::fs::symlink(dir.join("secret"), dir.join("IMG_4.xmp")).unwrap();
            assert!(read_sidecar_text(&dir.join("IMG_4.xmp")).is_none(), "lien symbolique jamais suivi");
            assert!(!is_regular_file(&dir.join("IMG_4.xmp")));
        }
        let _ = fs::remove_dir_all(&dir);
    }
}
}

#[cfg(test)]
mod audit_p2_restants_tests {
    use crate::files::*;
    use std::fs;
    use std::path::PathBuf;

    fn temp_dir(tag: &str) -> PathBuf {
        let nonce = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let dir = std::env::temp_dir().join(format!("kaona-p2r-{tag}-{}-{nonce}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn p2_12_move_deletes_only_what_it_may() {
        assert_eq!(move_source_removal(false, true), MoveSourceRemoval::Remove, "carte DCIM : choix acté");
        assert_eq!(move_source_removal(true, true), MoveSourceRemoval::Remove);
        assert_eq!(move_source_removal(true, false), MoveSourceRemoval::Trash, "hors DCIM : corbeille");
        assert_eq!(move_source_removal(false, false), MoveSourceRemoval::Keep, "lecture seule : source gardée");
    }

    #[test]
    fn p2_17_export_sidecar_never_overwrites() {
        let dir = temp_dir("p2-17");
        fs::write(dir.join("IMG_1.xmp"), "réglages du CR3").unwrap();
        let out = dir.join("IMG_1.jpg");
        fs::write(&out, b"jpeg").unwrap();
        let written = write_export_sidecar(&out, b"export").unwrap();
        assert_eq!(written, dir.join("IMG_1.jpg.xmp"));
        assert_eq!(fs::read_to_string(dir.join("IMG_1.xmp")).unwrap(), "réglages du CR3", "le .xmp du RAW est intact");
        assert_eq!(fs::read(&written).unwrap(), b"export");
        // Les deux noms pris : rien n'est écrit.
        assert!(write_export_sidecar(&out, b"autre").is_none());
        assert_eq!(fs::read(dir.join("IMG_1.jpg.xmp")).unwrap(), b"export");
        // Nom libre : forme habituelle.
        let free = dir.join("Autre.tif");
        assert_eq!(write_export_sidecar(&free, b"x").unwrap(), dir.join("Autre.xmp"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn p2_14_dcim_must_stay_under_its_mount() {
        assert!(dcim_drive_type_ok(2) && dcim_drive_type_ok(3));
        for t in [0, 1, 4, 5, 6] {
            assert!(!dcim_drive_type_ok(t), "type de lecteur {t} sondé à tort");
        }
        let mount = temp_dir("p2-14");
        fs::create_dir_all(mount.join("DCIM")).unwrap();
        let outside = temp_dir("p2-14-ailleurs");
        let inside = dcim_inside_mount(&mount, &mount.join("DCIM")).unwrap();
        assert!(inside.ends_with("DCIM"));
        assert!(dcim_inside_mount(&mount, &mount).is_none(), "le point de montage lui-même");
        assert!(dcim_inside_mount(&mount, &mount.join("DCIM").join("..").join("..")).is_none());
        assert!(dcim_inside_mount(&mount, &outside).is_none());
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(&outside, mount.join("dcim-lien")).unwrap();
            assert!(dcim_inside_mount(&mount, &mount.join("dcim-lien")).is_none(), "lien vers ailleurs");
        }
        let _ = fs::remove_dir_all(&mount);
        let _ = fs::remove_dir_all(&outside);
    }
}
