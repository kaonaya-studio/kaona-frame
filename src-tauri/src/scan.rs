// Scan récursif de dossiers et fichiers photo (DNG, ProRAW, RAW, JPEG, PNG, TIFF),
// extraction des métadonnées EXIF/SubIFD 0 et mise en cache des aperçus JPEG intégrés.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Emitter, Manager};
use walkdir::WalkDir;

use crate::cr3_lrcat::{inspect_scientific_or_modern_header, parse_cr3_bytes};
use crate::dng::parse_dng_or_tiff_bytes;
use crate::files::{find_existing_xmp_sidecar, owned_xmp_sidecar, read_sidecar_text};

/// Lecture bornée d'en-tête (`max_bytes`, typ. 6 Mio) pour éviter de lire 60–100 Mo de capteur RAW
/// lorsque l'IFD EXIF et l'aperçu JPEG embarqué se trouvent en tête de fichier (CR3, ARW, NEF, DNG).
fn read_bounded_prefix(path: &Path, max_bytes: usize) -> std::io::Result<Vec<u8>> {
    let f = File::open(path)?;
    let len = f.metadata().map(|m| m.len() as usize).unwrap_or(max_bytes);
    let cap = len.min(max_bytes);
    let mut buf = Vec::with_capacity(cap);
    f.take(cap as u64).read_to_end(&mut buf)?;
    Ok(buf)
}

const PHOTO_EXTENSIONS: &[&str] = &[
    "dng", "cr2", "cr3", "arw", "nef", "raf", "rw2", "orf", "pef", "srw", "rwl", "iiq", "3fr",
    "jpg", "jpeg", "png", "tif", "tiff", "webp", "avif", "heic", "heif", "jxl", "hdr", "exr",
    "fits", "fit",
];

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedPhoto {
    pub id: String,
    pub file_path: String,
    pub file_name: String,
    pub folder: String,
    pub format: String,
    pub width: u32,
    pub height: u32,
    pub file_size: u64,
    pub captured_at: u64,
    pub camera_make: String,
    pub camera_model: String,
    pub lens_model: String,
    pub focal_length: Option<f64>,
    pub aperture: Option<f64>,
    pub shutter_speed: String,
    pub iso: Option<u32>,
    pub dng_compression: Option<u32>,
    pub preview_path: String,
    pub thumb_path: String,
    pub sidecar_xmp: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    pub photos: Vec<ScannedPhoto>,
    pub errors: Vec<String>,
}

pub(crate) fn is_supported_photo(path: &Path) -> bool {
    let Some(ext) = path.extension().and_then(|e| e.to_str()) else {
        return false;
    };
    let lower = ext.to_ascii_lowercase();
    PHOTO_EXTENSIONS.contains(&lower.as_str())
}

fn hash_path_id(path_str: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(path_str.as_bytes());
    let digest = hasher.finalize();
    format!("photo:{}", &hex::encode(digest)[..16])
}

fn format_shutter_string(val: f64) -> String {
    if val <= 0.0 {
        String::new()
    } else if val >= 1.0 {
        format!("{:.1} s", val)
    } else {
        format!("1/{} s", (1.0 / val).round() as u32)
    }
}

/// Un fichier piégé qui ferait paniquer un décodeur est ignoré, au lieu d'interrompre tout le scan
/// (le profil release déroule les panics au lieu d'arrêter l'application).
fn scan_single_file(path: &Path, preview_cache_dir: &Path) -> Option<ScannedPhoto> {
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| scan_single_file_unguarded(path, preview_cache_dir)))
        .ok()
        .flatten()
}

fn scan_single_file_unguarded(path: &Path, preview_cache_dir: &Path) -> Option<ScannedPhoto> {
    let metadata = fs::metadata(path).ok()?;
    if !metadata.is_file() {
        return None;
    }

    let path_str = path.to_string_lossy().to_string();
    let id = hash_path_id(&path_str);
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("photo")
        .to_string();
    let folder = path
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_uppercase();

    let file_size = metadata.len();
    let captured_at = metadata
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(1761700000000);

    let mut width = 0;
    let mut height = 0;
    let mut camera_make = String::new();
    let mut camera_model = String::new();
    let mut lens_model = String::new();
    let mut focal_length = None;
    let mut aperture = None;
    let mut shutter_speed = String::new();
    let mut iso = None;
    let mut dng_compression = None;
    let mut preview_path = path_str.clone();

    const HEADER_SCAN_BUDGET: usize = 6 * 1024 * 1024;
    if let Ok(prefix_bytes) = read_bounded_prefix(path, HEADER_SCAN_BUDGET) {
        let mut parsed_raw =
            parse_dng_or_tiff_bytes(&prefix_bytes).or_else(|| parse_cr3_bytes(&prefix_bytes));
        // Si le fichier dépasse 6 Mio et que l'aperçu JPEG embarqué est situé en fin de fichier (certains DNG/RAF),
        // relire le fichier complet uniquement dans ce cas précis.
        let need_full_fallback = (file_size as usize) > HEADER_SCAN_BUDGET
            && parsed_raw
                .as_ref()
                .map(|d| d.embedded_jpeg.is_none() || d.width == 0)
                .unwrap_or(true)
            && !matches!(ext.as_str(), "JPG" | "JPEG" | "PNG" | "WEBP" | "AVIF" | "JXL");
        if need_full_fallback {
            if let Ok(full_bytes) = fs::read(path) {
                parsed_raw = parse_dng_or_tiff_bytes(&full_bytes)
                    .or_else(|| parse_cr3_bytes(&full_bytes))
                    .or(parsed_raw);
            }
        }
        if let Some(dng) = parsed_raw {
            width = dng.width;
            height = dng.height;
            camera_make = dng.camera_make;
            camera_model = dng.camera_model;
            lens_model = dng.lens_model;
            if dng.focal_length > 0.0 {
                focal_length = Some(dng.focal_length);
            }
            if dng.aperture > 0.0 {
                aperture = Some(dng.aperture);
            }
            shutter_speed = format_shutter_string(dng.shutter_speed);
            if dng.iso > 0 {
                iso = Some(dng.iso);
            }
            if dng.dng_compression > 0 {
                dng_compression = Some(dng.dng_compression);
            }

            if let Some(jpeg_bytes) = dng.embedded_jpeg {
                let safe_id = id.replace(':', "_");
                let cache_file = preview_cache_dir.join(format!("{}.jpg", safe_id));
                if fs::write(&cache_file, jpeg_bytes).is_ok() {
                    preview_path = cache_file.to_string_lossy().to_string();
                }
            }
        } else if let Some((hdr_w, hdr_h)) = inspect_scientific_or_modern_header(&prefix_bytes) {
            width = hdr_w;
            height = hdr_h;
        }
    }

    // Son propre sidecar d'abord (`IMG_1.JPG.xmp`), sinon celui du RAW homonyme en lecture seule.
    let sidecar_xmp = owned_xmp_sidecar(path)
        .or_else(|| find_existing_xmp_sidecar(path))
        // Jamais à travers un lien symbolique.
        .and_then(|p| read_sidecar_text(&p));

    Some(ScannedPhoto {
        id,
        file_path: path_str,
        file_name,
        folder,
        format: ext,
        width: if width > 0 { width } else { 4032 },
        height: if height > 0 { height } else { 3024 },
        file_size,
        captured_at,
        camera_make,
        camera_model,
        lens_model,
        focal_length,
        aperture,
        shutter_speed,
        iso,
        dng_compression,
        thumb_path: preview_path.clone(),
        preview_path,
        sidecar_xmp,
    })
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgress {
    pub done: usize,
    pub total: usize,
    pub current: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedFolder {
    pub label: String,
    pub path: String,
    pub exists: bool,
}

#[tauri::command]
pub fn detect_default_photo_folders(app: AppHandle) -> Vec<DetectedFolder> {
    let mut out = Vec::new();
    if let Ok(home) = app.path().home_dir() {
        let nextcloud_kaona = home.join("Nextcloud").join("Photos").join("Kaona Lens");
        let nextcloud_photos = home.join("Nextcloud").join("Photos");
        out.push(DetectedFolder {
            label: "Nextcloud · Kaona Lens".into(),
            path: nextcloud_kaona.to_string_lossy().into_owned(),
            exists: nextcloud_kaona.exists(),
        });
        out.push(DetectedFolder {
            label: "Nextcloud · Photos".into(),
            path: nextcloud_photos.to_string_lossy().into_owned(),
            exists: nextcloud_photos.exists(),
        });
        #[cfg(target_os = "macos")]
        {
            let icloud = home
                .join("Library/Mobile Documents/com~apple~CloudDocs/Kaona Lens");
            out.push(DetectedFolder {
                label: "iCloud Drive · Kaona Lens (macOS)".into(),
                path: icloud.to_string_lossy().into_owned(),
                exists: icloud.exists(),
            });
        }
    }
    if let Ok(pic) = app.path().picture_dir() {
        out.push(DetectedFolder {
            label: "Images système (Pictures)".into(),
            path: pic.to_string_lossy().into_owned(),
            exists: pic.exists(),
        });
    }
    out
}

#[tauri::command]
pub fn scan_paths(
    app: AppHandle,
    roots: tauri::State<'_, crate::roots::AllowedRoots>,
    paths: Vec<String>,
) -> Result<ScanResult, String> {
    use crate::roots::Access;
    // Chaque chemin demandé doit être sous une racine ; le premier refus est renvoyé tel quel
    // pour que l'interface puisse proposer la confirmation native.
    for raw in &paths {
        roots.check(raw, Access::Read)?;
    }
    let cache_dir = app
        .path()
        .app_cache_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("previews");
    let _ = fs::create_dir_all(&cache_dir);

    let mut candidates = Vec::new();
    for raw in paths {
        let p = PathBuf::from(&raw);
        if !p.exists() {
            continue;
        }
        if p.is_file() {
            if is_supported_photo(&p) {
                candidates.push(p);
            }
        } else if p.is_dir() {
            // Ne pas suivre les liens symboliques (follow_links: false)
            // afin d'empêcher qu'un lien placé dans un dossier scanné n'explore des fichiers système ou hors du dossier
            for entry in WalkDir::new(&p)
                .follow_links(false)
                .max_depth(6)
                .into_iter()
                .filter_map(|e| e.ok())
            {
                let ep = entry.path();
                if ep.is_file() && is_supported_photo(ep) && roots.is_allowed(ep, Access::Read) {
                    candidates.push(ep.to_path_buf());
                }
            }
        }
    }

    let total = candidates.len();
    let mut photos = Vec::with_capacity(total);
    for (idx, file_path) in candidates.iter().enumerate() {
        let current = file_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();
        let _ = app.emit(
            "scan:progress",
            ScanProgress {
                done: idx + 1,
                total,
                current,
            },
        );
        if let Some(item) = scan_single_file(file_path, &cache_dir) {
            photos.push(item);
        }
    }

    Ok(ScanResult {
        photos,
        errors: Vec::new(),
    })
}

/// Dossier des aperçus du mode ligne de commande / MCP.
///
/// Auparavant `<tmp>/kaona-darkroom-cli-previews` : un nom fixe dans le dossier temporaire partagé,
/// qu'un autre compte d'un Linux multi-utilisateur pouvait créer à l'avance (ou remplacer par un lien)
/// pour lire ou substituer les aperçus. Le cache de l'utilisateur n'est accessible qu'à lui.
fn cli_preview_dir() -> PathBuf {
    if let Some(cache) = dirs::cache_dir() {
        let dir = cache.join("com.kaona.darkroom").join("cli-previews");
        if fs::create_dir_all(&dir).is_ok() {
            return dir;
        }
    }
    // Pas de cache utilisateur : dossier temporaire au nom imprévisible, créé par nous seuls.
    let nonce = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default();
    let dir = std::env::temp_dir().join(format!("kaona-darkroom-cli-{}-{:x}", std::process::id(), nonce));
    let _ = fs::create_dir(&dir);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&dir, fs::Permissions::from_mode(0o700));
    }
    dir
}

pub fn scan_paths_headless(paths: &[String]) -> ScanResult {
    let cache_dir = cli_preview_dir();
    let mut candidates = Vec::new();
    for raw in paths {
        let p = PathBuf::from(raw);
        if !p.exists() {
            continue;
        }
        if p.is_file() {
            if is_supported_photo(&p) {
                candidates.push(p);
            }
        } else if p.is_dir() {
            for entry in WalkDir::new(&p)
                .follow_links(false)
                .max_depth(6)
                .into_iter()
                .filter_map(|e| e.ok())
            {
                let ep = entry.path();
                if ep.is_file() && is_supported_photo(ep) {
                    candidates.push(ep.to_path_buf());
                }
            }
        }
    }
    let mut photos = Vec::with_capacity(candidates.len());
    for file_path in candidates.iter() {
        if let Some(item) = scan_single_file(file_path, &cache_dir) {
            photos.push(item);
        }
    }
    ScanResult {
        photos,
        errors: Vec::new(),
    }
}

#[cfg(test)]
mod cli_preview_dir_tests {
    use super::*;

    #[test]
    fn cli_previews_live_in_the_user_cache_not_the_shared_temp_dir() {
        let dir = cli_preview_dir();
        assert!(dir.is_dir());
        assert!(!dir.starts_with(std::env::temp_dir().join("kaona-darkroom-cli-previews")));
        if let Some(cache) = dirs::cache_dir() {
            assert!(dir.starts_with(cache));
        }
    }
}
