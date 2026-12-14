// Inspection binaire DNG / TIFF / EXIF et conversion DNG 1.4 Lossless JPEG
// Reprend fidèlement les algorithmes de `outils-dng` (`verifier-dng.py` et `convertir-dng.ps1`).

use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

#[derive(Debug, Clone, Default)]
pub struct DngMetadata {
    pub width: u32,
    pub height: u32,
    pub camera_make: String,
    pub camera_model: String,
    pub lens_model: String,
    pub focal_length: f64,
    pub aperture: f64,
    pub shutter_speed: f64,
    pub iso: u32,
    pub dng_compression: u32,
    pub dng_compression_label: String,
    pub embedded_jpeg: Option<Vec<u8>>,
}

pub fn compression_label(code: u32) -> &'static str {
    match code {
        1 => "Uncompressed",
        7 => "Lossless JPEG (DNG 1.4)",
        8 => "Deflate",
        34892 => "Lossy JPEG",
        52546 => "JPEG XL (DNG 1.7)",
        0 => "Standard",
        _ => "RAW Compression",
    }
}

fn read_u16(buf: &[u8], off: usize, le: bool) -> u16 {
    if off + 2 > buf.len() {
        return 0;
    }
    if le {
        u16::from_le_bytes([buf[off], buf[off + 1]])
    } else {
        u16::from_be_bytes([buf[off], buf[off + 1]])
    }
}

fn read_u32(buf: &[u8], off: usize, le: bool) -> u32 {
    if off + 4 > buf.len() {
        return 0;
    }
    if le {
        u32::from_le_bytes([buf[off], buf[off + 1], buf[off + 2], buf[off + 3]])
    } else {
        u32::from_be_bytes([buf[off], buf[off + 1], buf[off + 2], buf[off + 3]])
    }
}

#[derive(Debug, Clone)]
enum TagVal {
    UInt(Vec<u32>),
    Rational(f64),
    Ascii(String),
}

impl TagVal {
    fn first_u32(&self) -> Option<u32> {
        match self {
            TagVal::UInt(v) => v.first().copied(),
            _ => None,
        }
    }
    fn as_f64(&self) -> Option<f64> {
        match self {
            TagVal::Rational(r) => Some(*r),
            TagVal::UInt(v) => v.first().map(|x| *x as f64),
            _ => None,
        }
    }
    fn as_str(&self) -> Option<&str> {
        match self {
            TagVal::Ascii(s) => Some(s.as_str()),
            _ => None,
        }
    }
}

fn read_ifd(buf: &[u8], offset: usize, le: bool) -> HashMap<u16, TagVal> {
    let mut tags = HashMap::new();
    if offset == 0 || offset + 2 > buf.len() {
        return tags;
    }
    let count = read_u16(buf, offset, le) as usize;
    if count > 512 {
        return tags;
    }
    let mut pos = offset + 2;
    for _ in 0..count {
        if pos + 12 > buf.len() {
            break;
        }
        let tag = read_u16(buf, pos, le);
        let field_type = read_u16(buf, pos + 2, le);
        let num_values = read_u32(buf, pos + 4, le) as usize;
        let type_size = match field_type {
            1 | 2 | 6 | 7 => 1usize,
            3 | 8 => 2usize,
            4 | 9 | 11 => 4usize,
            5 | 10 | 12 => 8usize,
            _ => 1usize,
        };
        let total_bytes = type_size.saturating_mul(num_values);
        let val_offset = if total_bytes <= 4 {
            pos + 8
        } else {
            read_u32(buf, pos + 8, le) as usize
        };

        if val_offset + total_bytes <= buf.len() {
            match field_type {
                2 => {
                    let slice = &buf[val_offset..val_offset + total_bytes];
                    let s = String::from_utf8_lossy(slice)
                        .trim_end_matches('\0')
                        .trim()
                        .to_string();
                    tags.insert(tag, TagVal::Ascii(s));
                }
                3 => {
                    let mut vals = Vec::new();
                    for j in 0..num_values.min(16) {
                        vals.push(read_u16(buf, val_offset + j * 2, le) as u32);
                    }
                    tags.insert(tag, TagVal::UInt(vals));
                }
                4 => {
                    let mut vals = Vec::new();
                    for j in 0..num_values.min(16) {
                        vals.push(read_u32(buf, val_offset + j * 4, le));
                    }
                    tags.insert(tag, TagVal::UInt(vals));
                }
                5 => {
                    if num_values >= 1 {
                        let num = read_u32(buf, val_offset, le) as f64;
                        let den = read_u32(buf, val_offset + 4, le) as f64;
                        let ratio = if den != 0.0 { num / den } else { 0.0 };
                        tags.insert(tag, TagVal::Rational(ratio));
                    }
                }
                _ => {}
            }
        }
        pos += 12;
    }
    tags
}

pub fn parse_dng_or_tiff_bytes(buf: &[u8]) -> Option<DngMetadata> {
    if buf.len() < 16 {
        return None;
    }
    let le = if &buf[0..2] == b"II" {
        true
    } else if &buf[0..2] == b"MM" {
        false
    } else {
        return None;
    };

    if read_u16(buf, 2, le) != 42 {
        return None;
    }

    let ifd0_off = read_u32(buf, 4, le) as usize;
    let ifd0 = read_ifd(buf, ifd0_off, le);

    let mut meta = DngMetadata {
        width: ifd0.get(&256).and_then(|v| v.first_u32()).unwrap_or(0),
        height: ifd0.get(&257).and_then(|v| v.first_u32()).unwrap_or(0),
        camera_make: ifd0
            .get(&271)
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        camera_model: ifd0
            .get(&272)
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        dng_compression: ifd0.get(&259).and_then(|v| v.first_u32()).unwrap_or(1),
        ..Default::default()
    };

    // Collecter le plus grand aperçu JPEG intégré parmi IFD0 et tous les SubIFDs (tags 273/279 ou 513/514)
    let mut best_jpeg_range: Option<(usize, usize)> = None;
    let mut consider_ifd_jpeg = |ifd: &HashMap<u16, TagVal>| {
        for &(off_tag, len_tag) in &[(273u16, 279u16), (513u16, 514u16)] {
            let p_off = ifd.get(&off_tag).and_then(|v| v.first_u32()).unwrap_or(0) as usize;
            let p_len = ifd.get(&len_tag).and_then(|v| v.first_u32()).unwrap_or(0) as usize;
            if p_off > 0 && p_len > 256 && p_off + p_len <= buf.len() {
                if buf[p_off] == 0xFF && buf[p_off + 1] == 0xD8 {
                    let is_bigger = best_jpeg_range.map_or(true, |(_, best_l)| p_len > best_l);
                    if is_bigger {
                        best_jpeg_range = Some((p_off, p_len));
                    }
                }
            }
        }
    };

    consider_ifd_jpeg(&ifd0);

    // Inspection SubIFDs (tag 330) comme dans `outils-dng/verifier-dng.py`
    if let Some(TagVal::UInt(sub_offsets)) = ifd0.get(&330) {
        if let Some(&sub0_off) = sub_offsets.first() {
            let sub0 = read_ifd(buf, sub0_off as usize, le);
            if let Some(c) = sub0.get(&259).and_then(|v| v.first_u32()) {
                meta.dng_compression = c;
            }
            if let Some(w) = sub0.get(&256).and_then(|v| v.first_u32()) {
                if w > meta.width {
                    meta.width = w;
                }
            }
            if let Some(h) = sub0.get(&257).and_then(|v| v.first_u32()) {
                if h > meta.height {
                    meta.height = h;
                }
            }
        }
        // Parcourir tous les SubIFDs pour retenir l'aperçu JPEG haute définition le plus large
        for &soff in sub_offsets.iter() {
            let sub = read_ifd(buf, soff as usize, le);
            consider_ifd_jpeg(&sub);
        }
    }

    if let Some((p_off, p_len)) = best_jpeg_range {
        meta.embedded_jpeg = Some(buf[p_off..p_off + p_len].to_vec());
    }

    meta.dng_compression_label = compression_label(meta.dng_compression).to_string();

    // Inspection EXIF SubIFD (tag 34665)
    if let Some(exif_off) = ifd0.get(&34665).and_then(|v| v.first_u32()) {
        let exif = read_ifd(buf, exif_off as usize, le);
        if let Some(shutter) = exif.get(&33434).and_then(|v| v.as_f64()) {
            meta.shutter_speed = shutter;
        }
        if let Some(fnum) = exif.get(&33437).and_then(|v| v.as_f64()) {
            meta.aperture = (fnum * 10.0).round() / 10.0;
        }
        if let Some(iso) = exif.get(&34855).and_then(|v| v.first_u32()) {
            meta.iso = iso;
        }
        if let Some(focal) = exif.get(&37386).and_then(|v| v.as_f64()) {
            meta.focal_length = (focal * 10.0).round() / 10.0;
        }
        if let Some(lens) = exif.get(&42036).and_then(|v| v.as_str()) {
            meta.lens_model = lens.to_string();
        }
        if meta.width == 0 {
            meta.width = exif.get(&40962).and_then(|v| v.first_u32()).unwrap_or(0);
        }
        if meta.height == 0 {
            meta.height = exif.get(&40963).and_then(|v| v.first_u32()).unwrap_or(0);
        }
    }

    Some(meta)
}

fn find_adobe_dng_converter() -> Option<PathBuf> {
    let candidates = [
        r"C:\Program Files\Adobe\Adobe DNG Converter\Adobe DNG Converter.exe",
        r"C:\Program Files (x86)\Adobe\Adobe DNG Converter\Adobe DNG Converter.exe",
        "/Applications/Adobe DNG Converter.app/Contents/MacOS/Adobe DNG Converter",
    ];
    for c in candidates {
        let p = PathBuf::from(c);
        if p.exists() {
            return Some(p);
        }
    }
    None
}

/// Convertit un fichier DNG 1.7 (JPEG XL 52546) en DNG 1.4 Lossless JPEG (code 7),
/// exactement comme `outils-dng/convertir-dng.ps1` (`-c -p1 -dng1.4`).
#[tauri::command]
pub fn convert_dng_1_4(
    roots: tauri::State<'_, crate::roots::AllowedRoots>,
    photo_path: String,
) -> Result<String, String> {
    // Le convertisseur remplace l'original : écriture sous racine et extension `.dng` exigées.
    // Le convertisseur reçoit le chemin résolu par le contrôle.
    let resolved = roots.check(&photo_path, crate::roots::Access::Write)?;
    let src = resolved.as_path();
    if !src
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("dng"))
    {
        return Err("Seuls les fichiers .dng peuvent être convertis.".to_string());
    }
    if !src.exists() {
        return Err(format!("Fichier introuvable : {}", photo_path));
    }
    let exe = find_adobe_dng_converter().ok_or_else(|| {
        "Adobe DNG Converter est introuvable dans C:\\Program Files\\Adobe\\Adobe DNG Converter.".to_string()
    })?;

    let parent = src.parent().ok_or("Dossier parent invalide")?;
    let stem = src.file_stem().and_then(|s| s.to_str()).unwrap_or("photo");
    let out_name = format!("{}-dng14.dng", stem);
    let out_path = parent.join(&out_name);

    let status = Command::new(exe)
        .arg("-c")
        .arg("-p1")
        .arg("-dng1.4")
        .arg("-d")
        .arg(parent)
        .arg("-o")
        .arg(&out_name)
        .arg(src)
        .status()
        .map_err(|e| format!("Échec du lancement d'Adobe DNG Converter : {}", e))?;

    if !status.success() {
        return Err("Adobe DNG Converter a retourné un code d'erreur.".to_string());
    }

    // Remplacer l'original si le fichier converti a bien été produit
    if out_path.exists() {
        let _ = fs::rename(&out_path, src);
    }

    Ok(src.to_string_lossy().to_string())
}
