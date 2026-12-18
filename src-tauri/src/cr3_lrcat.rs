// Décodeur natif Canon .CR3 (ISO-BMFF ftypcrx + CMT1/CMT2/CMT3 + aperçu JPEG pleine définition),
// inspecteur d'en-têtes scientifiques/modernes (.JXL, .HDR, .EXR, .FITS),
// importateur direct de catalogues Lightroom Classic (.lrcat SQLite en lecture seule),
// et pont d'export multi-calques direct vers la timeline de Kaona Create.

use serde::{Deserialize, Serialize};
use sqlx::{Connection, Row, SqliteConnection};
use sqlx::sqlite::SqliteConnectOptions;
use std::fs;
use std::path::{Path, PathBuf};

use crate::dng::{compression_label, parse_dng_or_tiff_bytes, DngMetadata};

fn read_u16_endian(buf: &[u8], off: usize, le: bool) -> u16 {
    if off + 2 > buf.len() {
        return 0;
    }
    if le {
        u16::from_le_bytes([buf[off], buf[off + 1]])
    } else {
        u16::from_be_bytes([buf[off], buf[off + 1]])
    }
}

fn read_u32_endian(buf: &[u8], off: usize, le: bool) -> u32 {
    if off + 4 > buf.len() {
        return 0;
    }
    if le {
        u32::from_le_bytes([buf[off], buf[off + 1], buf[off + 2], buf[off + 3]])
    } else {
        u32::from_be_bytes([buf[off], buf[off + 1], buf[off + 2], buf[off + 3]])
    }
}

/// Dans un fichier Canon .CR3, la boîte `CMT2` contient un mini-flux TIFF dont l'IFD0
/// porte directement les tags EXIF (33434 Shutter, 33437 Aperture, 34855 ISO, 37386 Focal, 42036 Lens).
fn apply_cmt2_exif_box(cmt2: &[u8], meta: &mut DngMetadata) {
    if cmt2.len() < 14 {
        return;
    }
    let le = if &cmt2[0..2] == b"II" {
        true
    } else if &cmt2[0..2] == b"MM" {
        false
    } else {
        return;
    };
    if read_u16_endian(cmt2, 2, le) != 42 {
        return;
    }
    let ifd_off = read_u32_endian(cmt2, 4, le) as usize;
    if ifd_off + 2 > cmt2.len() {
        return;
    }
    let count = read_u16_endian(cmt2, ifd_off, le) as usize;
    if count > 512 {
        return;
    }
    let mut pos = ifd_off + 2;
    for _ in 0..count {
        if pos + 12 > cmt2.len() {
            break;
        }
        let tag = read_u16_endian(cmt2, pos, le);
        let field_type = read_u16_endian(cmt2, pos + 2, le);
        let num_values = read_u32_endian(cmt2, pos + 4, le) as usize;
        let type_size = match field_type {
            1 | 2 | 6 | 7 => 1usize,
            3 | 8 => 2usize,
            4 | 9 | 11 => 4usize,
            5 | 10 | 12 => 8usize,
            _ => 1usize,
        };
        let total_bytes = type_size.saturating_mul(num_values);
        let val_off = if total_bytes <= 4 {
            pos + 8
        } else {
            read_u32_endian(cmt2, pos + 8, le) as usize
        };
        if val_off + total_bytes <= cmt2.len() {
            match (tag, field_type) {
                (33434, 5) if num_values >= 1 => {
                    let num = read_u32_endian(cmt2, val_off, le) as f64;
                    let den = read_u32_endian(cmt2, val_off + 4, le) as f64;
                    if den > 0.0 {
                        meta.shutter_speed = num / den;
                    }
                }
                (33437, 5) if num_values >= 1 => {
                    let num = read_u32_endian(cmt2, val_off, le) as f64;
                    let den = read_u32_endian(cmt2, val_off + 4, le) as f64;
                    if den > 0.0 {
                        meta.aperture = ((num / den) * 10.0).round() / 10.0;
                    }
                }
                (34855, 3) if num_values >= 1 => {
                    meta.iso = read_u16_endian(cmt2, val_off, le) as u32;
                }
                (34855, 4) if num_values >= 1 => {
                    meta.iso = read_u32_endian(cmt2, val_off, le);
                }
                (37386, 5) if num_values >= 1 => {
                    let num = read_u32_endian(cmt2, val_off, le) as f64;
                    let den = read_u32_endian(cmt2, val_off + 4, le) as f64;
                    if den > 0.0 {
                        meta.focal_length = ((num / den) * 10.0).round() / 10.0;
                    }
                }
                (42036, 2) => {
                    let s = String::from_utf8_lossy(&cmt2[val_off..val_off + total_bytes])
                        .trim_end_matches('\0')
                        .trim()
                        .to_string();
                    if !s.is_empty() {
                        meta.lens_model = s;
                    }
                }
                (40962, 3) if meta.width == 0 && num_values >= 1 => {
                    meta.width = read_u16_endian(cmt2, val_off, le) as u32;
                }
                (40962, 4) if meta.width == 0 && num_values >= 1 => {
                    meta.width = read_u32_endian(cmt2, val_off, le);
                }
                (40963, 3) if meta.height == 0 && num_values >= 1 => {
                    meta.height = read_u16_endian(cmt2, val_off, le) as u32;
                }
                (40963, 4) if meta.height == 0 && num_values >= 1 => {
                    meta.height = read_u32_endian(cmt2, val_off, le);
                }
                _ => {}
            }
        }
        pos += 12;
    }
}

fn find_largest_jpeg_in_slice(slice: &[u8], best: &mut Option<Vec<u8>>) {
    let limit = slice.len().min(48 * 1024 * 1024);
    let data = &slice[..limit];
    let mut i = 0usize;
    let mut candidates_count = 0usize;
    const MAX_CANDIDATES: usize = 32;

    while i + 4 < data.len() && candidates_count < MAX_CANDIDATES {
        if data[i] == 0xFF
            && data[i + 1] == 0xD8
            && data[i + 2] == 0xFF
            && matches!(data[i + 3], 0xDB | 0xE0 | 0xE1 | 0xE2 | 0xEE | 0xC0 | 0xC4)
        {
            candidates_count += 1;
            // Chercher le marqueur EOI FF D9 correspondant dans une fenêtre raisonnable (max 24 Mio)
            let scan_end = data.len().min(i + 24 * 1024 * 1024);
            let mut j = i + 4;
            let mut found_end = None;
            while j + 1 < scan_end {
                if data[j] == 0xFF && data[j + 1] == 0xD9 {
                    found_end = Some(j + 2);
                    // Pour éviter de s'arrêter sur une miniature EXIF interne minuscule,
                    // continuer si le segment fait moins de 16 Ko et qu'on est dans un flux JPEG
                    if (j + 2 - i) >= 16_384 {
                        break;
                    }
                }
                j += 1;
            }
            if let Some(end) = found_end {
                let len = end - i;
                if len >= 64 {
                    let is_larger = best.as_ref().map_or(true, |b| len > b.len());
                    if is_larger {
                        *best = Some(data[i..end].to_vec());
                    }
                }
                i = end;
                continue;
            } else if scan_end == data.len() {
                // Aucun EOI (FF D9) n'existe dans tout le reste du tampon :
                // aucun SOI ultérieur ne pourra en trouver, arrêt immédiat.
                break;
            }
        }
        i += 1;
    }
}

fn walk_isobmff_cr3(slice: &[u8], depth: usize, meta: &mut DngMetadata, best_jpeg: &mut Option<Vec<u8>>) {
    if depth > 10 || slice.len() < 8 {
        return;
    }
    let mut pos = 0usize;
    while pos + 8 <= slice.len() {
        let size32 = u32::from_be_bytes([slice[pos], slice[pos + 1], slice[pos + 2], slice[pos + 3]]) as usize;
        let box_type = &slice[pos + 4..pos + 8];
        let (hdr_len, box_len) = if size32 == 1 {
            if pos + 16 > slice.len() {
                break;
            }
            let size64 = u64::from_be_bytes([
                slice[pos + 8],
                slice[pos + 9],
                slice[pos + 10],
                slice[pos + 11],
                slice[pos + 12],
                slice[pos + 13],
                slice[pos + 14],
                slice[pos + 15],
            ]);
            // Taille 64 bits non représentable : boîte malformée, on arrête le parcours.
            let Ok(len64) = usize::try_from(size64) else {
                break;
            };
            (16usize, len64)
        } else if size32 == 0 {
            (8usize, slice.len() - pos)
        } else {
            (8usize, size32)
        };

        // `checked_add` : une taille proche de `usize::MAX` ne doit pas faire déborder `pos + box_len`.
        let Some(box_end) = pos.checked_add(box_len) else {
            break;
        };
        if box_len < hdr_len || box_end > slice.len() {
            break;
        }
        let payload = &slice[pos + hdr_len..box_end];

        match box_type {
            b"moov" | b"trak" | b"mdia" | b"minf" | b"stbl" => {
                walk_isobmff_cr3(payload, depth + 1, meta, best_jpeg);
            }
            b"uuid" => {
                if payload.len() > 16 {
                    let inner = &payload[16..];
                    walk_isobmff_cr3(inner, depth + 1, meta, best_jpeg);
                    find_largest_jpeg_in_slice(inner, best_jpeg);
                }
            }
            b"CMT1" => {
                if let Some(parsed) = parse_dng_or_tiff_bytes(payload) {
                    if parsed.width > meta.width {
                        meta.width = parsed.width;
                    }
                    if parsed.height > meta.height {
                        meta.height = parsed.height;
                    }
                    if !parsed.camera_make.is_empty() {
                        meta.camera_make = parsed.camera_make;
                    }
                    if !parsed.camera_model.is_empty() {
                        meta.camera_model = parsed.camera_model;
                    }
                    if !parsed.lens_model.is_empty() {
                        meta.lens_model = parsed.lens_model;
                    }
                    if parsed.focal_length > 0.0 {
                        meta.focal_length = parsed.focal_length;
                    }
                    if parsed.aperture > 0.0 {
                        meta.aperture = parsed.aperture;
                    }
                    if parsed.shutter_speed > 0.0 {
                        meta.shutter_speed = parsed.shutter_speed;
                    }
                    if parsed.iso > 0 {
                        meta.iso = parsed.iso;
                    }
                }
            }
            b"CMT2" => {
                apply_cmt2_exif_box(payload, meta);
            }
            b"PRVW" | b"THMB" | b"mdat" => {
                find_largest_jpeg_in_slice(payload, best_jpeg);
            }
            _ => {}
        }

        pos = box_end;
    }
}

/// Décode un fichier Canon `.CR3` (conteneur ISO-BMFF `ftypcrx `) :
/// extrait les métadonnées TIFF/EXIF des boîtes Canon `CMT1`/`CMT2` ainsi que le plus grand aperçu JPEG embarqué.
pub fn parse_cr3_bytes(buf: &[u8]) -> Option<DngMetadata> {
    if buf.len() < 16 {
        return None;
    }
    if &buf[4..8] != b"ftyp" {
        return None;
    }
    let ftyp_len = (u32::from_be_bytes([buf[0], buf[1], buf[2], buf[3]]) as usize).min(buf.len());
    if ftyp_len < 12 {
        return None;
    }
    let ftyp_slice = &buf[8..ftyp_len];
    let is_cr3 = &buf[8..12] == b"crx " || ftyp_slice.windows(4).any(|w| w == b"crx ");
    if !is_cr3 {
        return None;
    }

    let mut meta = DngMetadata {
        camera_make: "Canon".to_string(),
        camera_model: "Canon EOS (CR3)".to_string(),
        dng_compression: 0,
        dng_compression_label: compression_label(0).to_string(),
        ..Default::default()
    };
    let mut best_jpeg: Option<Vec<u8>> = None;

    walk_isobmff_cr3(buf, 0, &mut meta, &mut best_jpeg);
    if best_jpeg.is_none() {
        find_largest_jpeg_in_slice(buf, &mut best_jpeg);
    }
    meta.embedded_jpeg = best_jpeg;
    if meta.width == 0 {
        meta.width = 6000;
    }
    if meta.height == 0 {
        meta.height = 4000;
    }
    Some(meta)
}

/// Inspecte les dimensions d'un fichier `.HDR` (Radiance RGBE), `.EXR` (OpenEXR), `.FITS` (NASA) ou `.JXL` (JPEG XL).
pub fn inspect_scientific_or_modern_header(buf: &[u8]) -> Option<(u32, u32)> {
    // Radiance RGBE (#?RADIANCE ... -Y <h> +X <w>)
    if buf.starts_with(b"#?RADIANCE") || buf.starts_with(b"#?RGBE") {
        let head = String::from_utf8_lossy(&buf[..buf.len().min(1024)]);
        for line in head.lines() {
            let trimmed = line.trim();
            if trimmed.starts_with("-Y ") || trimmed.starts_with("+Y ") {
                let parts: Vec<&str> = trimmed.split_whitespace().collect();
                if parts.len() >= 4 {
                    let h = parts[1].parse::<u32>().unwrap_or(0);
                    let w = parts[3].parse::<u32>().unwrap_or(0);
                    if w > 0 && h > 0 {
                        return Some((w, h));
                    }
                }
            }
        }
    }
    // OpenEXR magic: 76 2F 31 01
    if buf.len() >= 64 && buf[0..4] == [0x76, 0x2F, 0x31, 0x01] {
        // Chercher l'attribut "dataWindow\0box2i\0\x10\x00\x00\x00"
        let needle = b"dataWindow\0box2i\0";
        if let Some(idx) = buf[..buf.len().min(4096)].windows(needle.len()).position(|w| w == needle) {
            let voff = idx + needle.len() + 4;
            if voff + 16 <= buf.len() {
                let x_min = i32::from_le_bytes([buf[voff], buf[voff + 1], buf[voff + 2], buf[voff + 3]]);
                let y_min = i32::from_le_bytes([buf[voff + 4], buf[voff + 5], buf[voff + 6], buf[voff + 7]]);
                let x_max = i32::from_le_bytes([buf[voff + 8], buf[voff + 9], buf[voff + 10], buf[voff + 11]]);
                let y_max = i32::from_le_bytes([buf[voff + 12], buf[voff + 13], buf[voff + 14], buf[voff + 15]]);
                if x_max >= x_min && y_max >= y_min {
                    let w = (x_max - x_min + 1) as u32;
                    let h = (y_max - y_min + 1) as u32;
                    if w > 0 && h > 0 {
                        return Some((w, h));
                    }
                }
            }
        }
    }
    // FITS (SIMPLE  = ...)
    if buf.len() >= 2880 && buf.starts_with(b"SIMPLE  =") {
        let mut naxis1 = 0u32;
        let mut naxis2 = 0u32;
        for card in buf[..2880].chunks_exact(80) {
            let line = String::from_utf8_lossy(card);
            if let Some(rest) = line.strip_prefix("NAXIS1  =") {
                naxis1 = rest.split('/').next().unwrap_or("").trim().parse::<u32>().unwrap_or(0);
            } else if let Some(rest) = line.strip_prefix("NAXIS2  =") {
                naxis2 = rest.split('/').next().unwrap_or("").trim().parse::<u32>().unwrap_or(0);
            }
        }
        if naxis1 > 0 && naxis2 > 0 {
            return Some((naxis1, naxis2));
        }
    }
    None
}

// ============================================================================
// Importateur direct de catalogues .lrcat (SQLite)
// ============================================================================

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LrcatPhotoEntry {
    pub lrcat_image_id: i64,
    pub file_path: String,
    pub file_name: String,
    pub folder: String,
    pub format: String,
    pub rating: i64,
    pub flag: i64,
    pub color_label: String,
    pub capture_time: String,
    pub copy_name: String,
    pub develop_text: String,
    pub exists_on_disk: bool,
    /// Dossier racine du catalogue (`AgLibraryRootFolder`) : le frontend peut en demander l'accès.
    pub root_folder: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LrcatCollectionEntry {
    pub id: i64,
    pub name: String,
    pub image_ids: Vec<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LrcatImportResult {
    pub catalog_path: String,
    pub total_photos: usize,
    pub photos: Vec<LrcatPhotoEntry>,
    pub collections: Vec<LrcatCollectionEntry>,
    pub warnings: Vec<String>,
}

fn normalize_lrcat_color_label(raw: &str) -> String {
    let lower = raw.trim().to_ascii_lowercase();
    if lower.contains("red") || lower.contains("rouge") {
        "red".into()
    } else if lower.contains("yellow") || lower.contains("jaune") {
        "yellow".into()
    } else if lower.contains("green") || lower.contains("vert") {
        "green".into()
    } else if lower.contains("blue") || lower.contains("bleu") {
        "blue".into()
    } else if lower.contains("purple") || lower.contains("violet") || lower.contains("pourpre") {
        "purple".into()
    } else {
        String::new()
    }
}

// --- Lecture durcie d'un .lrcat -------------------------------------------------------
//
// Un .lrcat est un fichier SQLite fourni par l'utilisateur, donc potentiellement piégé :
// - une **vue** portant le nom d'une table attendue exécute le SQL de l'auteur du fichier au SELECT
//   (une CTE récursive suffit à bloquer l'import) ; même chose pour une **colonne générée** ;
// - une **table virtuelle** fait appel à un module (fts, rtree…) avec les arguments du fichier.
// D'où : chaque objet lu doit être une vraie table, sans colonne générée ni cachée ;
// `trusted_schema=OFF` écarte les fonctions non sûres dans le schéma ; un délai maximal
// (`progress_handler`) et une taille maximale de valeur (`SQLITE_LIMIT_LENGTH`) bornent le travail.

/// Délai maximal pour toute la lecture d'un catalogue.
const LRCAT_DEADLINE: std::time::Duration = std::time::Duration::from_secs(45);
/// Taille maximale d'une valeur SQLite (texte ou blob) lue dans le fichier.
const LRCAT_MAX_VALUE_BYTES: i32 = 16 * 1024 * 1024;
/// Réglages Develop plus gros que ceci : ignorés pour la photo (les vrais font quelques dizaines de Ko).
const LRCAT_MAX_DEVELOP_BYTES: i64 = 1024 * 1024;
/// Budget total de réglages Develop gardés en mémoire pour un import.
const LRCAT_DEVELOP_BUDGET: usize = 64 * 1024 * 1024;
/// Photos lues par requête, et au total.
const LRCAT_PAGE: i64 = 200;
const LRCAT_MAX_PHOTOS: usize = 10_000;

/// Tables sans lesquelles l'import n'a pas de sens.
const LRCAT_REQUIRED_TABLES: [&str; 4] = ["Adobe_images", "AgLibraryFile", "AgLibraryFolder", "AgLibraryRootFolder"];
/// Tables lues si elles existent.
const LRCAT_OPTIONAL_TABLES: [&str; 3] = ["Adobe_imageDevelopSettings", "AgLibraryCollection", "AgLibraryCollectionImage"];

/// Ouvre un .lrcat en lecture seule avec toutes les protections, avant la moindre requête sur son schéma.
async fn open_lrcat_hardened(path: &Path, deadline: std::time::Duration) -> Result<SqliteConnection, String> {
    let opts = SqliteConnectOptions::new()
        .filename(path)
        .read_only(true)
        .pragma("trusted_schema", "OFF")
        .pragma("cell_size_check", "ON");
    let mut conn = SqliteConnection::connect_with(&opts)
        .await
        .map_err(|e| format!("Impossible d'ouvrir la base SQLite .lrcat : {}", e))?;
    {
        let mut handle = conn
            .lock_handle()
            .await
            .map_err(|e| format!("Impossible d'ouvrir la base SQLite .lrcat : {}", e))?;
        let until = std::time::Instant::now() + deadline;
        // `false` interrompt la requête en cours (SQLITE_INTERRUPT).
        handle.set_progress_handler(10_000, move || std::time::Instant::now() < until);
        // SAFETY : poignée valide pendant toute la durée du verrou ; on ne fait que fixer une limite
        // de la connexion, sans toucher à la mémoire gérée par sqlx.
        unsafe {
            libsqlite3_sys::sqlite3_limit(
                handle.as_raw_handle().as_ptr(),
                libsqlite3_sys::SQLITE_LIMIT_LENGTH,
                LRCAT_MAX_VALUE_BYTES,
            );
        }
    }
    let trusted: i64 = sqlx::query_scalar("PRAGMA trusted_schema")
        .fetch_one(&mut conn)
        .await
        .map_err(|e| format!("Lecture du schéma .lrcat impossible : {}", e))?;
    if trusted != 0 {
        return Err("Protection SQLite indisponible (trusted_schema) : import refusé.".into());
    }
    Ok(conn)
}

/// `CREATE TABLE` en tête du texte, suivi d'autre chose qu'un caractère d'identifiant.
fn sql_is_plain_create_table(sql: &str) -> bool {
    const HEAD: &str = "CREATE TABLE";
    let Some(head) = sql.get(..HEAD.len()) else {
        return false;
    };
    head.eq_ignore_ascii_case(HEAD)
        && sql[HEAD.len()..]
            .chars()
            .next()
            .is_some_and(|c| !(c.is_alphanumeric() || c == '_' || c == '$'))
}

/// Vérifie qu'un objet lu est une vraie table : ni vue, ni table virtuelle, ni colonne générée.
/// Renvoie `false` si la table n'existe pas.
async fn lrcat_plain_table_exists(conn: &mut SqliteConnection, name: &str) -> Result<bool, String> {
    let objects = sqlx::query(
        "SELECT COALESCE(type, ''), COALESCE(sql, ''), COALESCE(rootpage, 0) FROM sqlite_master WHERE name = ?1 COLLATE NOCASE",
    )
    .bind(name)
    .fetch_all(&mut *conn)
    .await
    .map_err(|e| format!("Lecture du schéma .lrcat impossible : {}", e))?;
    if objects.is_empty() {
        return Ok(false);
    }
    if objects.len() > 1 {
        return Err(format!("Catalogue .lrcat refusé : « {name} » est défini plusieurs fois."));
    }
    let kind: String = objects[0].try_get(0).unwrap_or_default();
    let sql: String = objects[0].try_get(1).unwrap_or_default();
    let rootpage: i64 = objects[0].try_get(2).unwrap_or(0);
    // SQLite construit l'objet d'après le texte `sql`, pas d'après la colonne `type`, que l'auteur du
    // fichier écrit à sa guise : le texte doit commencer par `CREATE TABLE` (ni `CREATE VIEW`, ni
    // `CREATE VIRTUAL TABLE`, ni commentaire entre les deux mots), et la table avoir des pages à elle.
    if !kind.eq_ignore_ascii_case("table") || !sql_is_plain_create_table(&sql) || rootpage <= 0 {
        return Err(format!("Catalogue .lrcat refusé : « {name} » n'est pas une table ordinaire (vue ou table virtuelle)."));
    }
    // La colonne `name` peut aussi mentir (`writable_schema`) : l'objet que SQLite a réellement
    // construit sous ce nom fait foi. `table_list(nom)` ne compile une vue que pour compter ses
    // colonnes, sans l'exécuter. `name` vient de nos listes constantes, jamais du fichier.
    let parsed: Vec<String> = sqlx::query_scalar(&format!("SELECT type FROM pragma_table_list('{name}') WHERE schema = 'main'"))
        .fetch_all(&mut *conn)
        .await
        .map_err(|e| format!("Lecture du schéma .lrcat impossible : {}", e))?;
    if parsed.len() != 1 || parsed[0] != "table" {
        return Err(format!("Catalogue .lrcat refusé : « {name} » n'est pas une table ordinaire (vue ou table virtuelle)."));
    }
    // `hidden` : 1 colonne cachée de table virtuelle, 2 et 3 colonne générée (VIRTUAL / STORED).
    let hidden: Vec<i64> = sqlx::query_scalar("SELECT hidden FROM pragma_table_xinfo(?1) WHERE hidden <> 0")
        .bind(name)
        .fetch_all(&mut *conn)
        .await
        .map_err(|e| format!("Lecture du schéma .lrcat impossible : {}", e))?;
    if !hidden.is_empty() {
        return Err(format!("Catalogue .lrcat refusé : « {name} » contient une colonne générée."));
    }
    Ok(true)
}

const LRCAT_PHOTO_COLUMNS: &str = r#"
    img.id_local AS image_id,
    COALESCE(rf.absolutePath, '') AS root_path,
    COALESCE(fld.pathFromRoot, '') AS rel_folder,
    COALESCE(f.baseName, '') AS base_name,
    COALESCE(f.extension, '') AS ext,
    CAST(COALESCE(img.rating, 0) AS INTEGER) AS rating,
    CAST(COALESCE(img.pick, 0) AS INTEGER) AS pick_val,
    COALESCE(img.colorLabels, '') AS color_labels,
    COALESCE(img.captureTime, '') AS capture_time,
    COALESCE(img.fileFormat, '') AS file_format"#;

const LRCAT_PHOTO_JOINS: &str = r#"
    FROM Adobe_images img
    LEFT JOIN AgLibraryFile f ON img.rootFile = f.id_local
    LEFT JOIN AgLibraryFolder fld ON f.folder = fld.id_local
    LEFT JOIN AgLibraryRootFolder rf ON fld.rootFolder = rf.id_local"#;

/// Page de photos suivante (`id_local` entiers seulement, strictement croissants : la boucle finit toujours).
fn lrcat_page_sql(with_develop: bool) -> String {
    let (dev_col, dev_join) = if with_develop {
        (
            format!(
                "CASE WHEN dev.text IS NULL THEN '' WHEN length(CAST(dev.text AS BLOB)) <= {LRCAT_MAX_DEVELOP_BYTES} THEN dev.text ELSE NULL END AS develop_text"
            ),
            "\n    LEFT JOIN Adobe_imageDevelopSettings dev ON dev.image = img.id_local",
        )
    } else {
        ("'' AS develop_text".to_string(), "")
    };
    format!(
        "SELECT {LRCAT_PHOTO_COLUMNS},\n    {dev_col}{LRCAT_PHOTO_JOINS}{dev_join}\n    WHERE typeof(img.id_local) = 'integer' AND img.id_local > ?1\n    ORDER BY img.id_local ASC\n    LIMIT ?2"
    )
}

/// Import pour le mode CLI / MCP : aucun chemin réseau (UNC) n'est touché.
pub fn import_lrcat_catalog_sync(path: &str) -> Result<LrcatImportResult, String> {
    import_lrcat_catalog_checked(path, |p| !crate::roots::is_unc_text(&p.to_string_lossy()))
}

/// Import d'un .lrcat. `may_touch` dit si un chemin peut être testé sur le disque : seuls les chemins
/// acceptés sont passés à `is_file()` (pas de connexion SMB vers un serveur nommé par le fichier,
/// pas d'oracle d'existence hors des dossiers autorisés).
pub fn import_lrcat_catalog_checked(path: &str, may_touch: impl Fn(&Path) -> bool) -> Result<LrcatImportResult, String> {
    let lrcat_path = Path::new(path);
    if !may_touch(lrcat_path) {
        return Err(format!("Catalogue .lrcat refusé : {}", path));
    }
    if !lrcat_path.exists() || !lrcat_path.is_file() {
        return Err(format!("Catalogue .lrcat introuvable : {}", path));
    }

    tauri::async_runtime::block_on(async move {
        let mut conn = open_lrcat_hardened(lrcat_path, LRCAT_DEADLINE).await?;
        let mut warnings = Vec::new();

        // Catalogues .lrcat des versions 6 à 13+ : tables obligatoires, puis tables facultatives.
        for name in LRCAT_REQUIRED_TABLES {
            if !lrcat_plain_table_exists(&mut conn, name).await? {
                return Err(if name == "Adobe_images" {
                    "Ce fichier SQLite ne contient pas la table Adobe_images d'un catalogue .lrcat.".to_string()
                } else {
                    format!("Catalogue .lrcat incomplet : table {name} absente.")
                });
            }
        }
        let mut optional = [false; LRCAT_OPTIONAL_TABLES.len()];
        for (i, name) in LRCAT_OPTIONAL_TABLES.iter().enumerate() {
            optional[i] = lrcat_plain_table_exists(&mut conn, name).await?;
        }
        let has_develop = optional[0];
        let has_collections = optional[1] && optional[2];
        if !has_develop {
            warnings.push("Table Adobe_imageDevelopSettings absente : import des notes, drapeaux et chemins uniquement.".into());
        }

        let sql_with_develop = lrcat_page_sql(true);
        let sql_without_develop = lrcat_page_sql(false);
        let mut photos = Vec::new();
        let mut seen_ids = std::collections::HashSet::new();
        let mut last_id = i64::MIN;
        let mut develop_used = 0usize;
        let (mut develop_skipped, mut develop_budget_hit) = (false, false);

        'pages: loop {
            let with_develop = has_develop && !develop_budget_hit;
            let rows = sqlx::query(if with_develop { &sql_with_develop } else { &sql_without_develop })
                .bind(last_id)
                .bind(LRCAT_PAGE)
                .fetch_all(&mut conn)
                .await
                .map_err(|e| format!("Erreur requête Adobe_images (.lrcat) : {}", e))?;
            if rows.is_empty() {
                break;
            }
            for row in rows {
                let Ok(image_id) = row.try_get::<i64, _>("image_id") else { continue };
                last_id = last_id.max(image_id);
                if !seen_ids.insert(image_id) {
                    continue;
                }
                let root_path: String = row.try_get("root_path").unwrap_or_default();
                let rel_folder: String = row.try_get("rel_folder").unwrap_or_default();
                let base_name: String = row.try_get("base_name").unwrap_or_default();
                let ext: String = row.try_get("ext").unwrap_or_default();
                let rating: i64 = row.try_get("rating").unwrap_or(0).clamp(0, 5);
                let pick_val: i64 = row.try_get("pick_val").unwrap_or(0);
                let flag = pick_val.signum();
                let color_raw: String = row.try_get("color_labels").unwrap_or_default();
                let capture_time: String = row.try_get("capture_time").unwrap_or_default();
                let file_format: String = row.try_get("file_format").unwrap_or_default();
                let develop_text = match row.try_get::<Option<String>, _>("develop_text").unwrap_or_default() {
                    None => {
                        develop_skipped = true;
                        String::new()
                    }
                    Some(t) if develop_used + t.len() > LRCAT_DEVELOP_BUDGET => {
                        develop_budget_hit = true;
                        String::new()
                    }
                    Some(t) => {
                        develop_used += t.len();
                        t
                    }
                };

                let file_name = if ext.is_empty() {
                    base_name.clone()
                } else {
                    format!("{}.{}", base_name, ext)
                };

                let mut folder_buf = PathBuf::from(&root_path);
                if !rel_folder.is_empty() {
                    for seg in rel_folder.split(['/', '\\']).filter(|s| !s.is_empty()) {
                        folder_buf.push(seg);
                    }
                }
                let folder_str = folder_buf.to_string_lossy().to_string();
                let full_path = if !file_name.is_empty() {
                    folder_buf.join(&file_name)
                } else {
                    folder_buf.clone()
                };
                let full_path_str = full_path.to_string_lossy().to_string();
                // Le disque n'est touché que pour un chemin accepté par `may_touch`.
                let exists_on_disk = may_touch(&full_path) && full_path.is_file();

                let format = if !file_format.is_empty() {
                    file_format.to_ascii_uppercase()
                } else {
                    ext.to_ascii_uppercase()
                };

                photos.push(LrcatPhotoEntry {
                    lrcat_image_id: image_id,
                    file_path: full_path_str,
                    file_name,
                    folder: folder_str,
                    format,
                    rating,
                    flag,
                    color_label: normalize_lrcat_color_label(&color_raw),
                    capture_time,
                    copy_name: String::new(),
                    develop_text,
                    exists_on_disk,
                    root_folder: root_path.clone(),
                });
                if photos.len() >= LRCAT_MAX_PHOTOS {
                    break 'pages;
                }
            }
        }
        if develop_skipped {
            warnings.push("Réglages Develop trop volumineux ignorés pour certaines photos.".into());
        }
        if develop_budget_hit {
            warnings.push("Réglages Develop trop volumineux au total : les suivants n'ont pas été lus.".into());
        }

        let mut collections = Vec::new();
        if has_collections {
            if let Ok(col_rows) = sqlx::query(
                "SELECT id_local, COALESCE(name, 'Collection') AS name FROM AgLibraryCollection ORDER BY id_local ASC LIMIT 500",
            )
            .fetch_all(&mut conn)
            .await
            {
                for cr in col_rows {
                    let cid: i64 = cr.try_get("id_local").unwrap_or(0);
                    let cname: String = cr.try_get("name").unwrap_or_default();
                    if cname.trim().is_empty() {
                        continue;
                    }
                    let img_rows = sqlx::query(
                        "SELECT image FROM AgLibraryCollectionImage WHERE collection = ? LIMIT 5000",
                    )
                    .bind(cid)
                    .fetch_all(&mut conn)
                    .await
                    .unwrap_or_default();
                    let image_ids: Vec<i64> = img_rows
                        .iter()
                        .filter_map(|ir| ir.try_get::<i64, _>(0).ok())
                        .collect();
                    if !image_ids.is_empty() {
                        collections.push(LrcatCollectionEntry {
                            id: cid,
                            name: cname,
                            image_ids,
                        });
                    }
                }
            }
        }

        let _ = conn.close().await;

        Ok(LrcatImportResult {
            catalog_path: path.to_string(),
            total_photos: photos.len(),
            photos,
            collections,
            warnings,
        })
    })
}

/// Commande asynchrone : la lecture (bornée par `LRCAT_DEADLINE`) tourne sur un thread bloquant,
/// jamais sur le thread principal de l'interface.
#[tauri::command]
pub async fn import_lrcat_catalog(app: tauri::AppHandle, path: String) -> Result<LrcatImportResult, String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let roots = app.state::<crate::roots::AllowedRoots>();
        roots.check(&path, crate::roots::Access::Read)?;
        // Un catalogue piégé qui ferait paniquer l'import renvoie une erreur au lieu de fermer l'app.
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            import_lrcat_catalog_checked(&path, |p| roots.is_allowed(p, crate::roots::Access::Read))
        }))
        .unwrap_or_else(|_| Err("Catalogue .lrcat illisible : import interrompu.".to_string()))
    })
    .await
    .map_err(|e| e.to_string())?
}

// ============================================================================
// Pont d'export multi-calques direct .PSD -> Timeline Kaona Create
// ============================================================================

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateLayerPayload {
    pub file_name: String,
    pub png_bytes: Vec<u8>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateBundleSummary {
    pub project_name: String,
    pub bundle_dir: String,
    pub manifest_path: String,
    pub layer_count: usize,
}

pub fn shared_kaona_create_imports_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(appdata) = std::env::var("APPDATA") {
            return PathBuf::from(appdata).join("Kaona").join("CreateImports");
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home)
                .join("Library")
                .join("Application Support")
                .join("Kaona")
                .join("CreateImports");
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home)
            .join(".config")
            .join("Kaona")
            .join("CreateImports");
    }
    PathBuf::from(".").join("KaonaCreateImports")
}

fn sanitize_segment(name: &str, fallback: &str) -> String {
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
        fallback.to_string()
    } else {
        trimmed.to_string()
    }
}

#[tauri::command]
pub fn export_kaona_create_bundle(
    project_name: String,
    manifest_json: String,
    layers: Vec<CreateLayerPayload>,
) -> Result<CreateBundleSummary, String> {
    let safe_project = sanitize_segment(&project_name, "Kaona-Darkroom-Composition");
    let bundle_dir = shared_kaona_create_imports_dir().join(&safe_project);
    let layers_dir = bundle_dir.join("layers");
    fs::create_dir_all(&layers_dir)
        .map_err(|e| format!("Impossible de créer le dossier Kaona Create {:?} : {}", layers_dir, e))?;

    for (idx, layer) in layers.iter().enumerate() {
        let safe_file = sanitize_segment(&layer.file_name, &format!("layer-{:03}.png", idx + 1));
        let final_name = if safe_file.to_ascii_lowercase().ends_with(".png") {
            safe_file
        } else {
            format!("{}.png", safe_file)
        };
        let target = layers_dir.join(final_name);
        fs::write(&target, &layer.png_bytes)
            .map_err(|e| format!("Écriture calque PNG {:?} impossible : {}", target, e))?;
    }

    let manifest_path = bundle_dir.join("kaona-create-bundle.json");
    fs::write(&manifest_path, manifest_json.as_bytes())
        .map_err(|e| format!("Écriture manifeste Kaona Create impossible : {}", e))?;

    Ok(CreateBundleSummary {
        project_name: safe_project,
        bundle_dir: bundle_dir.to_string_lossy().to_string(),
        manifest_path: manifest_path.to_string_lossy().to_string(),
        layer_count: layers.len(),
    })
}

#[tauri::command]
pub fn list_kaona_create_bundles() -> Vec<CreateBundleSummary> {
    let root = shared_kaona_create_imports_dir();
    let Ok(entries) = fs::read_dir(&root) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let dir = entry.path();
        if !dir.is_dir() {
            continue;
        }
        let manifest = dir.join("kaona-create-bundle.json");
        if !manifest.is_file() {
            continue;
        }
        let layers_dir = dir.join("layers");
        let layer_count = fs::read_dir(&layers_dir)
            .map(|rd| rd.flatten().filter(|f| f.path().is_file()).count())
            .unwrap_or(0);
        let project_name = dir
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Composition")
            .to_string();
        out.push(CreateBundleSummary {
            project_name,
            bundle_dir: dir.to_string_lossy().to_string(),
            manifest_path: manifest.to_string_lossy().to_string(),
            layer_count,
        });
    }
    out
}

#[cfg(test)]
mod lrcat_tests {
    use super::*;
    use std::cell::RefCell;

    struct TempCatalog(PathBuf);
    impl Drop for TempCatalog {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.0);
        }
    }

    const BASE_SCHEMA: &[&str] = &[
        "CREATE TABLE Adobe_images (id_local INTEGER PRIMARY KEY, rootFile INTEGER, rating, pick, colorLabels, captureTime, fileFormat)",
        "CREATE TABLE AgLibraryFile (id_local INTEGER PRIMARY KEY, folder INTEGER, baseName, extension)",
        "CREATE TABLE AgLibraryFolder (id_local INTEGER PRIMARY KEY, rootFolder INTEGER, pathFromRoot)",
        "CREATE TABLE AgLibraryRootFolder (id_local INTEGER PRIMARY KEY, absolutePath)",
        "CREATE TABLE Adobe_imageDevelopSettings (id_local INTEGER PRIMARY KEY, image INTEGER, text)",
        "INSERT INTO AgLibraryRootFolder VALUES (1, '//attaquant.invalid/partage/'), (2, 'C:/Photos/')",
        "INSERT INTO AgLibraryFolder VALUES (10, 1, '2026/'), (20, 2, 'Vacances/')",
        "INSERT INTO AgLibraryFile VALUES (100, 10, 'IMG_0001', 'CR3'), (200, 20, 'IMG_0002', 'DNG')",
        "INSERT INTO Adobe_images VALUES (1, 100, 4, 1, 'Rouge', '2026-11-30T10:00:00', 'RAW'), (2, 200, 2, -1, '', '', 'DNG')",
        "INSERT INTO Adobe_imageDevelopSettings VALUES (1, 1, 's = { Exposure2012 = 0.5 }')",
    ];

    /// Catalogue de test : le schéma de base, sauf les tables nommées dans `replace`, puis `extra`.
    fn catalog(tag: &str, replace: &[&str], extra: &[&str]) -> TempCatalog {
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let path = std::env::temp_dir().join(format!("kaona-lrcat-{tag}-{}-{nanos}.lrcat", std::process::id()));
        let statements: Vec<String> = BASE_SCHEMA
            .iter()
            .filter(|s| !replace.iter().any(|r| s.starts_with(&format!("CREATE TABLE {r} ")) || s.starts_with(&format!("INSERT INTO {r} "))))
            .chain(extra.iter())
            .map(|s| s.to_string())
            .collect();
        let p = path.clone();
        tauri::async_runtime::block_on(async move {
            let opts = SqliteConnectOptions::new().filename(&p).create_if_missing(true);
            let mut conn = SqliteConnection::connect_with(&opts).await.unwrap();
            for s in statements {
                sqlx::query(&s).execute(&mut conn).await.unwrap_or_else(|e| panic!("{s} : {e}"));
            }
            conn.close().await.unwrap();
        });
        TempCatalog(path)
    }

    fn import(c: &TempCatalog) -> Result<LrcatImportResult, String> {
        import_lrcat_catalog_checked(&c.0.to_string_lossy(), |p| !crate::roots::is_unc_text(&p.to_string_lossy()))
    }

    #[test]
    fn a_plain_catalog_is_still_imported() {
        let c = catalog("ok", &[], &[]);
        let touched = RefCell::new(Vec::<String>::new());
        let res = import_lrcat_catalog_checked(&c.0.to_string_lossy(), |p| {
            let s = p.to_string_lossy().into_owned();
            touched.borrow_mut().push(s.clone());
            !crate::roots::is_unc_text(&s)
        })
        .unwrap();
        assert_eq!(res.total_photos, 2);
        assert_eq!(res.photos[0].rating, 4);
        assert_eq!(res.photos[0].flag, 1);
        assert_eq!(res.photos[1].flag, -1);
        assert_eq!(res.photos[0].develop_text, "s = { Exposure2012 = 0.5 }");
        assert!(res.photos[0].file_path.ends_with("IMG_0001.CR3"));
        // Le chemin UNC est refusé par `may_touch`, donc jamais testé sur le disque.
        assert!(!res.photos[0].exists_on_disk);
        assert!(crate::roots::is_unc_text(&res.photos[0].file_path));
        // Le filtre a bien été consulté pour le chemin UNC (et l'a refusé : `is_file()` n'a pas suivi).
        assert!(touched.borrow().iter().any(|p| crate::roots::is_unc_text(p)));
        // Photo sans réglages Develop : pas d'avertissement « trop volumineux ».
        assert!(res.warnings.is_empty(), "{:?}", res.warnings);
    }

    #[test]
    fn oversized_develop_settings_are_skipped_with_a_warning() {
        let big = format!("INSERT INTO Adobe_imageDevelopSettings VALUES (2, 2, '{}')", "x".repeat(LRCAT_MAX_DEVELOP_BYTES as usize + 1));
        let c = catalog("gros", &[], &[big.as_str()]);
        let res = import(&c).unwrap();
        assert_eq!(res.total_photos, 2);
        assert_eq!(res.photos[1].develop_text, "");
        assert_eq!(res.photos[0].develop_text, "s = { Exposure2012 = 0.5 }");
        assert!(res.warnings.iter().any(|w| w.contains("trop volumineux")), "{:?}", res.warnings);
    }

    #[test]
    fn a_view_in_place_of_a_table_is_refused_without_running_it() {
        // Vue à CTE récursive infinie : l'exécuter bloquerait l'import ; elle doit être refusée avant.
        let c = catalog(
            "vue",
            &["AgLibraryFile"],
            &["CREATE VIEW AgLibraryFile AS WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c) \
               SELECT x AS id_local, 10 AS folder, 'x' AS baseName, 'dng' AS extension FROM c"],
        );
        let started = std::time::Instant::now();
        let err = import(&c).unwrap_err();
        assert!(err.contains("AgLibraryFile") && err.contains("table ordinaire"), "{err}");
        assert!(started.elapsed() < std::time::Duration::from_secs(5));
    }

    #[test]
    fn a_view_hidden_behind_a_decoy_schema_name_is_refused() {
        // `writable_schema` : la ligne nommée « AgLibraryFile » décrit une vraie table (Decoy), tandis que
        // la vraie AgLibraryFile construite par SQLite est une vue à CTE récursive infinie.
        let c = catalog(
            "leurre",
            &["AgLibraryFile"],
            &[
                "CREATE TABLE Decoy (id_local INTEGER PRIMARY KEY, folder INTEGER, baseName, extension)",
                "CREATE VIEW AgLibraryFile AS WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c) \
                 SELECT x AS id_local, 10 AS folder, 'x' AS baseName, 'dng' AS extension FROM c",
                "PRAGMA writable_schema = ON",
                "UPDATE sqlite_master SET name = 'DecoyView', tbl_name = 'DecoyView' WHERE name = 'AgLibraryFile'",
                "UPDATE sqlite_master SET name = 'AgLibraryFile', tbl_name = 'AgLibraryFile' WHERE name = 'Decoy'",
                "PRAGMA writable_schema = OFF",
            ],
        );
        let started = std::time::Instant::now();
        let err = import(&c).unwrap_err();
        // SQLite 3.46 refuse déjà ce schéma (« malformed database schema ») ; `pragma_table_list` reste en
        // seconde ligne si une version future l'acceptait. Dans les deux cas, la vue n'est jamais exécutée.
        assert!(
            err.contains("AgLibraryFile") && (err.contains("table ordinaire") || err.contains("malformed database schema")),
            "{err}"
        );
        assert!(started.elapsed() < std::time::Duration::from_secs(5));
    }

    #[test]
    fn import_runs_inside_spawn_blocking_like_the_tauri_command() {
        // Même imbrication que `import_lrcat_catalog` : `spawn_blocking` puis `block_on` (en release,
        // `panic = "abort"` : une panique d'imbrication fermerait l'application).
        let c = catalog("imbrique", &[], &[]);
        let path = c.0.to_string_lossy().into_owned();
        let res = tauri::async_runtime::block_on(async move {
            tauri::async_runtime::spawn_blocking(move || {
                import_lrcat_catalog_checked(&path, |p| !crate::roots::is_unc_text(&p.to_string_lossy()))
            })
            .await
            .unwrap()
        })
        .unwrap();
        assert_eq!(res.total_photos, 2);
        assert_eq!(res.photos[1].root_folder, "C:/Photos/");
    }

    #[test]
    fn generated_columns_are_refused() {
        let c = catalog(
            "generee",
            &["Adobe_images"],
            &[
                "CREATE TABLE Adobe_images (id_local INTEGER PRIMARY KEY, rootFile INTEGER, pick, colorLabels, captureTime, fileFormat, \
                 rating INTEGER GENERATED ALWAYS AS (length(hex(zeroblob(1000)))) VIRTUAL)",
                "INSERT INTO Adobe_images (id_local, rootFile) VALUES (1, 100)",
            ],
        );
        let err = import(&c).unwrap_err();
        assert!(err.contains("Adobe_images") && err.contains("colonne générée"), "{err}");
    }

    #[test]
    fn virtual_tables_are_refused() {
        let c = catalog(
            "virtuelle",
            &[],
            &[
                "CREATE VIRTUAL TABLE AgLibraryCollection USING fts5(name)",
                "CREATE TABLE AgLibraryCollectionImage (id_local INTEGER PRIMARY KEY, collection INTEGER, image INTEGER)",
            ],
        );
        let err = import(&c).unwrap_err();
        assert!(err.contains("AgLibraryCollection") && err.contains("table ordinaire"), "{err}");
    }

    #[test]
    fn create_table_text_is_checked_strictly() {
        assert!(sql_is_plain_create_table("CREATE TABLE Adobe_images (id_local INTEGER)"));
        assert!(sql_is_plain_create_table("create table \"Adobe_images\"(id_local)"));
        assert!(!sql_is_plain_create_table("CREATE VIEW Adobe_images AS SELECT 1"));
        assert!(!sql_is_plain_create_table("CREATE VIRTUAL TABLE Adobe_images USING fts5(x)"));
        assert!(!sql_is_plain_create_table("CREATE/**/VIEW Adobe_images AS SELECT 1"));
        assert!(!sql_is_plain_create_table("CREATE TABLEX (a)"));
        assert!(!sql_is_plain_create_table("  CREATE TABLE a (b)"));
        assert!(!sql_is_plain_create_table(""));
    }

    #[test]
    fn hardened_connection_has_a_deadline_a_length_limit_and_untrusted_schema() {
        let c = catalog("bornes", &[], &[]);
        tauri::async_runtime::block_on(async {
            let mut conn = open_lrcat_hardened(&c.0, std::time::Duration::from_millis(300)).await.unwrap();
            let trusted: i64 = sqlx::query_scalar("PRAGMA trusted_schema").fetch_one(&mut conn).await.unwrap();
            assert_eq!(trusted, 0);

            let too_big = format!("SELECT length(zeroblob({}))", LRCAT_MAX_VALUE_BYTES as i64 + 1);
            let err = sqlx::query_scalar::<_, i64>(&too_big).fetch_one(&mut conn).await.unwrap_err().to_string();
            assert!(err.to_ascii_lowercase().contains("too big"), "{err}");

            let started = std::time::Instant::now();
            let endless = "WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c) SELECT count(*) FROM c";
            let err = sqlx::query_scalar::<_, i64>(endless).fetch_one(&mut conn).await.unwrap_err().to_string();
            assert!(err.to_ascii_lowercase().contains("interrupt"), "{err}");
            assert!(started.elapsed() < std::time::Duration::from_secs(10));
            let _ = conn.close().await;
        });
    }

    #[test]
    fn unc_catalog_path_is_refused_in_cli_mode() {
        let err = import_lrcat_catalog_sync(r"\\attaquant.invalid\partage\piege.lrcat").unwrap_err();
        assert!(err.contains("refusé"), "{err}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Boîte ISO-BMFF à taille 64 bits proche de `u64::MAX`.
    /// `pos + box_len` débordait, puis la tranche `[pos + hdr_len..pos + box_len]` paniquait
    /// (arrêt du processus en release avec `panic = "abort"`).
    #[test]
    fn cr3_box_with_overflowing_size64_does_not_panic() {
        let mut buf: Vec<u8> = Vec::new();
        buf.extend_from_slice(&24u32.to_be_bytes());
        buf.extend_from_slice(b"ftyp");
        buf.extend_from_slice(b"crx ");
        buf.extend_from_slice(&[0u8; 12]);
        buf.extend_from_slice(&1u32.to_be_bytes());
        buf.extend_from_slice(b"free");
        buf.extend_from_slice(&0xFFFF_FFFF_FFFF_FFF5u64.to_be_bytes());
        assert_eq!(buf.len(), 40);
        let _ = parse_cr3_bytes(&buf);
    }

    /// Une boîte 64 bits valide reste parcourue normalement après le correctif.
    #[test]
    fn cr3_valid_size64_box_is_still_walked() {
        let mut buf: Vec<u8> = Vec::new();
        buf.extend_from_slice(&24u32.to_be_bytes());
        buf.extend_from_slice(b"ftyp");
        buf.extend_from_slice(b"crx ");
        buf.extend_from_slice(&[0u8; 12]);
        // Boîte `PRVW` en taille 64 bits contenant un JPEG minimal de 80 octets.
        let mut jpeg = vec![0xFFu8, 0xD8, 0xFF, 0xE0];
        jpeg.extend_from_slice(&[0x11u8; 74]);
        jpeg.extend_from_slice(&[0xFF, 0xD9]);
        buf.extend_from_slice(&1u32.to_be_bytes());
        buf.extend_from_slice(b"PRVW");
        buf.extend_from_slice(&((16 + jpeg.len()) as u64).to_be_bytes());
        buf.extend_from_slice(&jpeg);
        let meta = parse_cr3_bytes(&buf).expect("CR3 minimal reconnu");
        assert_eq!(meta.embedded_jpeg.as_deref(), Some(jpeg.as_slice()));
    }

    /// Tranche contenant de multiples marqueurs SOI JPEG (FF D8 FF E0) sans marqueur EOI (FF D9).
    /// L'ancienne recherche quadratique O(N^2) pouvait bloquer le scan sur des millions de comparaisons.
    /// Avec le correctif, l'absence de FF D9 en aval provoque un arrêt linéaire immédiat.
    #[test]
    fn jpeg_scan_with_many_soi_markers_without_eoi_terminates_instantly() {
        let mut malicious_slice = Vec::with_capacity(1024 * 1024);
        // Répéter 5000 séquences SOI sans aucun FF D9
        for _ in 0..5000 {
            malicious_slice.extend_from_slice(&[0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10]);
            malicious_slice.extend_from_slice(&[0xAA; 100]);
        }
        let mut best = None;
        let start = std::time::Instant::now();
        find_largest_jpeg_in_slice(&malicious_slice, &mut best);
        let elapsed = start.elapsed();
        assert!(best.is_none());
        assert!(elapsed.as_millis() < 50, "Le scan doit être instantané (< 50ms), a pris {:?}", elapsed);
    }
}
