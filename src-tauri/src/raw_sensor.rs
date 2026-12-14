// Dématriçage capteur RAW 14/16-bit réel (Bayer PPG & Fujifilm X-Trans 6×6 + Linear DNG/ProRAW JXL)
// en virgule flottante linéaire 32-bit sans écrêtage des hautes lumières, reconstruction chromatique
// anti-magenta des hautes lumières saturées, matrices couleur boîtier Bradford D65,
// calcul du score de netteté / collimateur AF et transfert binaire Half-Float IEEE-754 (`KR16`) vers WebGL2 `RGBA16F`.
// Inclut également les opérations disque Catalogue Pro : Renommage par lots atomique (+ `.xmp`) et Relocalisation (`Relink`).

use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use walkdir::WalkDir;

use rawler::decoders::RawDecodeParams;
use rawler::imgop::chromatic_adaption::adapt_bradford;
use rawler::imgop::develop::{Intermediate, ProcessingStep, RawDevelop};
use rawler::imgop::matrix::{multiply, normalize, pseudo_inverse, transform_1d, IDENTITY_MATRIX_3};
use rawler::imgop::sensor::SensorType;
use rawler::imgop::xyz::{Illuminant, SRGB_TO_XYZ_D65};
use rawler::rawimage::RawPhotometricInterpretation;
use rawler::rawsource::RawSource;

/// Convertit un `f32` IEEE-754 en Half-Float `f16` (`u16` IEEE-754 binary16) pour upload direct WebGL2 `gl.HALF_FLOAT`.
#[inline]
pub fn f32_to_f16_bits(val: f32) -> u16 {
    let bits = val.to_bits();
    let sign = ((bits >> 16) & 0x8000) as u16;
    let exp = ((bits >> 23) & 0xFF) as i32;
    let mant = bits & 0x007F_FFFF;

    if exp == 255 {
        // Inf / NaN -> clamp au max fini f16 (65504.0) pour éviter les NaN dans les filtres GPU
        return if mant != 0 { 0 } else { sign | 0x7BFF };
    }
    let new_exp = exp - 127 + 15;
    if new_exp >= 31 {
        return sign | 0x7BFF; // Clamp à 65504.0
    }
    if new_exp <= 0 {
        if new_exp < -10 {
            return sign;
        }
        let m = (mant | 0x0080_0000) >> (1 - new_exp + 13);
        return sign | (m as u16);
    }
    sign | ((new_exp as u16) << 10) | ((mant >> 13) as u16)
}

/// Estime la température Kelvin (`2000..50000 K`) et la teinte (`-150..+150`) « Telle quelle » (As-Shot)
/// à partir des coefficients multiplicateurs de balance des blancs capteur `[wb_r, wb_g, wb_b]`.
fn estimate_kelvin_and_tint(wb: &[f32; 4]) -> (f32, f32) {
    let g = if wb[1].is_finite() && wb[1] > 1e-4 { wb[1] } else { 1.0 };
    let r_gain = if wb[0].is_finite() && wb[0] > 1e-4 { wb[0] / g } else { 1.95 };
    let b_gain = if wb[2].is_finite() && wb[2] > 1e-4 { wb[2] / g } else { 1.55 };

    // En lumière du jour D65 (~5500 K), un capteur CMOS typique a r_gain ~ 2.0, b_gain ~ 1.55 (ratio R/B ~ 1.29).
    // Sous tungstène (~2850 K), r_gain ~ 1.35, b_gain ~ 2.45 (ratio R/B ~ 0.55).
    // À l'ombre (~7500 K), r_gain ~ 2.35, b_gain ~ 1.30 (ratio R/B ~ 1.81).
    let rb_ratio = (r_gain / b_gain.max(0.05)).clamp(0.25, 4.5);
    let log_rb = (rb_ratio / 1.29_f32).ln();
    let kelvin = (5500.0 * (1.0 + 0.68 * log_rb).exp()).clamp(2000.0, 50000.0);

    // Teinte verte/magenta selon l'écart du vert par rapport à la moyenne géométrique R·B
    let expected_g_inv = (r_gain * b_gain).sqrt() / 1.74;
    let tint = ((expected_g_inv.ln()) * 65.0).clamp(-150.0, 150.0);
    (kelvin.round(), tint.round())
}

/// Calcule sur une grille 9×9 l'énergie de netteté Tenengrad (Sobel) pour déterminer :
/// 1) Le score global de netteté (0..100) pour le Tri Assisté (`Assisted Culling`),
/// 2) La coordonnée normalisée `(af_x, af_y)` `[0..1]` de la zone la plus nette (collimateur AF actif).
fn compute_sharpness_and_focus_peak(rgb: &[[f32; 3]], width: usize, height: usize) -> (f32, f32, f32) {
    if width < 16 || height < 16 || rgb.len() < width * height {
        return (50.0, 0.5, 0.5);
    }
    let grid = 9usize;
    let cell_w = (width / grid).max(2);
    let cell_h = (height / grid).max(2);
    let step = ((width.max(height)) / 640).max(1);

    let mut best_energy = -1.0_f32;
    let mut best_cx = 0.5_f32;
    let mut best_cy = 0.5_f32;
    let mut energies = Vec::with_capacity(grid * grid);

    let luma_at = |x: usize, y: usize| -> f32 {
        let p = rgb[y * width + x];
        (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]).max(0.0).min(4.0).sqrt()
    };

    for gy in 0..grid {
        for gx in 0..grid {
            let x0 = (gx * cell_w).max(1);
            let y0 = (gy * cell_h).max(1);
            let x1 = ((gx + 1) * cell_w).min(width - 2);
            let y1 = ((gy + 1) * cell_h).min(height - 2);
            let mut sum = 0.0_f32;
            let mut count = 0usize;
            let mut y = y0;
            while y < y1 {
                let mut x = x0;
                while x < x1 {
                    let dx = luma_at(x + 1, y) - luma_at(x - 1, y);
                    let dy = luma_at(x, y + 1) - luma_at(x, y - 1);
                    sum += dx * dx + dy * dy;
                    count += 1;
                    x += step;
                }
                y += step;
            }
            let mean_e = if count > 0 { sum / (count as f32) } else { 0.0 };
            energies.push(mean_e);
            // Légère pondération centrale/tiers pour éviter un artefact de bordure
            let cx = ((gx as f32) + 0.5) / (grid as f32);
            let cy = ((gy as f32) + 0.5) / (grid as f32);
            let border_weight = if gx == 0 || gx == grid - 1 || gy == 0 || gy == grid - 1 {
                0.75
            } else {
                1.0
            };
            let weighted = mean_e * border_weight;
            if weighted > best_energy {
                best_energy = weighted;
                best_cx = cx;
                best_cy = cy;
            }
        }
    }

    energies.sort_by(|a, b| b.partial_cmp(a).unwrap_or(std::cmp::Ordering::Equal));
    let top_n = energies.len().min(9).max(1);
    let top_mean: f32 = energies[..top_n].iter().sum::<f32>() / (top_n as f32);
    // Échelle perceptuelle 0..100 calibrée sur du RAW linéaire racine carrée
    let score = ((top_mean.sqrt() * 420.0).clamp(0.0, 100.0) * 10.0).round() / 10.0;
    (score, best_cx, best_cy)
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RawSensorSummary {
    pub width: u32,
    pub height: u32,
    pub make: String,
    pub model: String,
    pub bit_depth: u32,
    pub sensor_type: String,
    pub as_shot_kelvin: f32,
    pub as_shot_tint: f32,
    pub headroom_ev: f32,
    pub sharpness_score: f32,
    pub af_x: f32,
    pub af_y: f32,
}

/// Plafond de pixels d'un RAW développé : au-delà de tout boîtier actuel (150 Mpx pour un
/// moyen format, 200 Mpx en décalage de capteur) ; un fichier qui annonce plus est refusé.
pub const RAW_MAX_PIXELS: u64 = 250_000_000;
/// Plus grand côté accepté (le plafond retiré de rawler était 50 000 px).
pub const RAW_MAX_EDGE: u64 = 50_000;

pub fn raw_dims_ok(width: u64, height: u64) -> Result<(), String> {
    if width == 0 || height == 0 {
        return Err("Fichier RAW sans dimensions valides.".into());
    }
    if width > RAW_MAX_EDGE || height > RAW_MAX_EDGE || width.saturating_mul(height) > RAW_MAX_PIXELS {
        return Err(format!(
            "Fichier RAW refusé : {width}×{height} pixels annoncés (maximum {} Mpx, {RAW_MAX_EDGE} px de côté).",
            RAW_MAX_PIXELS / 1_000_000
        ));
    }
    Ok(())
}

/// Plus grandes dimensions annoncées par les IFD d'un fichier TIFF (chaîne principale et SubIFD),
/// lues sans rien décoder. `None` si le fichier n'est pas un TIFF (CR3, RAF, CRW…). Bornes : 64 IFD,
/// 4 096 entrées par IFD, offsets dans le fichier. Les ORF (`IIRO`/`IIRS`) et RW2 (`IIU`) ont un
/// autre nombre magique mais la même structure.
pub fn tiff_declared_max_dims(buf: &[u8]) -> Option<(u64, u64)> {
    if buf.len() < 8 {
        return None;
    }
    let le = match &buf[0..2] {
        b"II" => true,
        b"MM" => false,
        _ => return None,
    };
    let u16_at = |o: usize| -> Option<u16> {
        let b = buf.get(o..o + 2)?;
        Some(if le { u16::from_le_bytes([b[0], b[1]]) } else { u16::from_be_bytes([b[0], b[1]]) })
    };
    let u32_at = |o: usize| -> Option<u32> {
        let b = buf.get(o..o + 4)?;
        Some(if le { u32::from_le_bytes([b[0], b[1], b[2], b[3]]) } else { u32::from_be_bytes([b[0], b[1], b[2], b[3]]) })
    };
    if !matches!(u16_at(2)?, 42 | 0x4f52 | 0x5352 | 0x55) {
        return None;
    }
    let mut queue = vec![u32_at(4)? as usize];
    let mut seen = std::collections::HashSet::new();
    let mut best: Option<(u64, u64)> = None;
    while let Some(off) = queue.pop() {
        if off < 8 || off >= buf.len() || !seen.insert(off) || seen.len() > 64 {
            continue;
        }
        let Some(count) = u16_at(off) else { continue };
        let count = (count as usize).min(4096);
        let (mut w, mut h) = (0u64, 0u64);
        for i in 0..count {
            let e = off + 2 + i * 12;
            let (Some(tag), Some(typ), Some(n)) = (u16_at(e), u16_at(e + 2), u32_at(e + 4)) else { break };
            // Valeur en ligne : SHORT (3) dans les 2 premiers octets, LONG (4) sur 4.
            let inline = |typ: u16| -> Option<u64> {
                match typ {
                    3 => u16_at(e + 8).map(u64::from),
                    4 => u32_at(e + 8).map(u64::from),
                    _ => None,
                }
            };
            match tag {
                256 => w = inline(typ).unwrap_or(0),
                257 => h = inline(typ).unwrap_or(0),
                // SubIFDs (0x014A) : un LONG en ligne, ou une table d'offsets.
                0x014A if typ == 4 || typ == 13 => {
                    if n == 1 {
                        if let Some(v) = u32_at(e + 8) {
                            queue.push(v as usize);
                        }
                    } else if let Some(table) = u32_at(e + 8) {
                        for k in 0..(n as usize).min(16) {
                            if let Some(v) = u32_at(table as usize + k * 4) {
                                queue.push(v as usize);
                            }
                        }
                    }
                }
                _ => {}
            }
        }
        if w > 0 && h > 0 {
            let worse = best.map_or(true, |(bw, bh)| w.max(h) > bw.max(bh) || w.saturating_mul(h) > bw.saturating_mul(bh));
            if worse {
                best = Some((w, h));
            }
        }
        if let Some(next) = u32_at(off + 2 + count * 12) {
            queue.push(next as usize);
        }
    }
    best
}

/// Décode un fichier RAW/DNG en linéaire 32-bit float non-écrêté, reconstruit les hautes lumières
/// saturées sans dominante magenta, applique la matrice couleur boîtier vers Linear sRGB D65,
/// et retourne `(pixels_rgb_f32, width, height, summary)`.
pub fn decode_raw_to_linear_rgb_f32(
    path: &Path,
    max_edge: Option<u32>,
) -> Result<(Vec<[f32; 3]>, usize, usize, RawSensorSummary), String> {
    let raw_source = RawSource::new(path)
        .map_err(|e| format!("Impossible d'ouvrir la source RAW {:?} : {}", path, e))?;
    // Rawler 0.8.0 n'a plus de plafond (commenté dans `alloc_image!`), et
    // un échec d'allocation arrête le processus (le profil release ne rattrape que les paniques). Les
    // dimensions annoncées par les IFD TIFF (DNG, CR2, NEF, ARW, ORF, RW2, PEF…) sont donc lues
    // avant toute allocation, sans rien décoder.
    if let Some((w, h)) = tiff_declared_max_dims(raw_source.buf()) {
        raw_dims_ok(w, h)?;
    }
    let decoder = rawler::get_decoder(&raw_source)
        .map_err(|e| format!("Format RAW/capteur non supporté ({:?}) : {}", path.file_name(), e))?;
    let params = RawDecodeParams { image_index: 0 };
    let rawimage = decoder
        .raw_image(&raw_source, &params, false)
        .map_err(|e| format!("Échec du décodage des photosites capteur : {}", e))?;
    // Formats non TIFF (CR3, RAF…) : contrôle sur les dimensions réelles, avant le dématriçage
    // qui multiplie la mémoire par cinq environ (f32 × 3 canaux, rotation, réduction).
    raw_dims_ok(rawimage.width as u64, rawimage.height as u64)?;

    let bit_depth = (rawimage.bps as u32).max(12);
    let sensor_type_str = match &rawimage.photometric {
        RawPhotometricInterpretation::Cfa(cfg) => match cfg.sensor {
            SensorType::Bayer => "Bayer CFA",
            SensorType::Xtrans => "Fujifilm X-Trans 6x6",
        },
        RawPhotometricInterpretation::LinearRaw => "Linear RAW / ProRAW",
        RawPhotometricInterpretation::BlackIsZero => "Monochrome Sensor",
    }
    .to_string();

    let wb = if rawimage.wb_coeffs[0].is_finite() && rawimage.wb_coeffs[0] > 1e-4 {
        rawimage.wb_coeffs
    } else {
        [1.95, 1.0, 1.55, 1.0]
    };
    let (as_shot_kelvin, as_shot_tint) = estimate_kelvin_and_tint(&wb);

    // 1. Dématriçage haute qualité (PPG Bayer / X-Trans / FujiRotate / ActiveArea) SANS clip WB ni gamma sRGB !
    let dev = RawDevelop::new_with(&[
        ProcessingStep::Rescale,
        ProcessingStep::Demosaic,
        ProcessingStep::FujiRotate,
        ProcessingStep::CropActiveArea,
        ProcessingStep::CropDefault,
    ]);
    let intermediate = dev
        .develop_intermediate(&rawimage)
        .map_err(|e| format!("Échec du dématriçage linéaire : {}", e))?;

    // 2. Construction de la matrice boîtier Cam -> Linear sRGB D65 (avec adaptation Bradford si illuminant != D65)
    let (illu, flat_mat) = rawimage
        .color_matrix_find_first([
            Illuminant::D65,
            Illuminant::Daylight,
            Illuminant::D55,
            Illuminant::D50,
            Illuminant::A,
            Illuminant::Flash,
        ])
        .unwrap_or_else(|| (Illuminant::D65, IDENTITY_MATRIX_3.as_flattened().to_vec()));

    let d65_mat: Vec<f32> = if illu == Illuminant::D65 || flat_mat.len() != 9 {
        flat_mat
    } else if let Some(m3) = transform_1d::<3, 3>(&flat_mat) {
        adapt_bradford(&illu, &Illuminant::D65, &m3)
            .as_flattened()
            .to_vec()
    } else {
        flat_mat
    };

    let mut xyz2cam: [[f32; 3]; 4] = [[0.0; 3]; 4];
    let comps = (d65_mat.len() / 3).min(4);
    for i in 0..comps {
        for j in 0..3 {
            xyz2cam[i][j] = d65_mat[i * 3 + j];
        }
    }
    let rgb2cam = normalize(multiply(&xyz2cam, &SRGB_TO_XYZ_D65));
    let cam2rgb = pseudo_inverse(rgb2cam);

    // Les photosites bruts ne servent plus ; ils sont libérés avant d'allouer l'image linéaire.
    let orientation = rawimage.orientation;
    let make = if rawimage.clean_make.is_empty() { rawimage.make.clone() } else { rawimage.clean_make.clone() };
    let model = if rawimage.clean_model.is_empty() { rawimage.model.clone() } else { rawimage.clean_model.clone() };
    drop(rawimage);

    // Normalisation WB sur le canal Vert (wb_g = 1.0) pour préserver l'exposition scène
    // ET conserver jusqu'à +4 EV de réserve dans les hautes lumières (> 1.0) !
    let wb_g = if wb[1].is_finite() && wb[1] > 1e-4 { wb[1] } else { 1.0 };
    let wb_norm = [
        (wb[0] / wb_g).clamp(0.25, 4.5),
        1.0_f32,
        (wb[2] / wb_g).clamp(0.25, 4.5),
    ];

    let (mut width, mut height, mut linear_rgb): (usize, usize, Vec<[f32; 3]>) = match intermediate {
        Intermediate::Monochrome(pix) => {
            let w = pix.width;
            let h = pix.height;
            let vec_rgb: Vec<[f32; 3]> = pix
                .data
                .par_iter()
                .map(|&v| {
                    let c = v.max(0.0).min(16.0);
                    [c, c, c]
                })
                .collect();
            (w, h, vec_rgb)
        }
        Intermediate::ThreeColor(pix) => {
            let w = pix.width;
            let h = pix.height;
            let vec_rgb: Vec<[f32; 3]> = pix
                .pixels()
                .par_iter()
                .map(|p| {
                    let r_raw = p[0].max(0.0);
                    let g_raw = p[1].max(0.0);
                    let b_raw = p[2].max(0.0);
                    let max_raw = r_raw.max(g_raw).max(b_raw);
                    let min_raw = r_raw.min(g_raw).min(b_raw);

                    let mut r = r_raw * wb_norm[0];
                    let mut g = g_raw * wb_norm[1];
                    let mut b = b_raw * wb_norm[2];

                    // Reconstruction chromatique des hautes lumières (anti-magenta) lorsque 1 ou 2 canaux saturent le capteur (>= 0.96)
                    if max_raw > 0.96 {
                        let mean_wb = (r + g + b) / 3.0;
                        // Si un canal est écrêté sur le capteur mais reste artificiellement plus bas que les autres après WB (ex. G=1.0 vs R=2.1),
                        // on relève doucement le canal saturé vers la luminance des canaux voisins puis vers le blanc neutre à pleine saturation.
                        if g_raw > 0.97 && g < r.max(b) {
                            let t = ((g_raw - 0.97) / 0.03).clamp(0.0, 1.0);
                            g = g * (1.0 - t) + r.max(b) * t;
                        }
                        let full_clip = ((min_raw - 0.94) / 0.06).clamp(0.0, 1.0);
                        if full_clip > 0.0 {
                            let peak = r.max(g).max(b).max(mean_wb);
                            r = r * (1.0 - full_clip) + peak * full_clip;
                            g = g * (1.0 - full_clip) + peak * full_clip;
                            b = b * (1.0 - full_clip) + peak * full_clip;
                        }
                    }

                    let sr = (cam2rgb[0][0] * r + cam2rgb[0][1] * g + cam2rgb[0][2] * b).clamp(0.0, 16.0);
                    let sg = (cam2rgb[1][0] * r + cam2rgb[1][1] * g + cam2rgb[1][2] * b).clamp(0.0, 16.0);
                    let sb = (cam2rgb[2][0] * r + cam2rgb[2][1] * g + cam2rgb[2][2] * b).clamp(0.0, 16.0);
                    [sr, sg, sb]
                })
                .collect();
            (w, h, vec_rgb)
        }
        Intermediate::FourColor(pix) => {
            let w = pix.width;
            let h = pix.height;
            let vec_rgb: Vec<[f32; 3]> = pix
                .pixels()
                .par_iter()
                .map(|p| {
                    let r = (p[0].max(0.0) * wb_norm[0]).min(16.0);
                    let g = (((p[1] + p[3]) * 0.5).max(0.0) * wb_norm[1]).min(16.0);
                    let b = (p[2].max(0.0) * wb_norm[2]).min(16.0);
                    [r, g, b]
                })
                .collect();
            (w, h, vec_rgb)
        }
    };

    // 3. Rotation EXIF du capteur (Portrait 90° / 180° / 270°)
    match orientation {
        rawler::Orientation::Rotate90 => {
            let mut rot = vec![[0.0_f32; 3]; width * height];
            let new_w = height;
            let new_h = width;
            for y in 0..height {
                for x in 0..width {
                    let nx = height - 1 - y;
                    let ny = x;
                    rot[ny * new_w + nx] = linear_rgb[y * width + x];
                }
            }
            linear_rgb = rot;
            width = new_w;
            height = new_h;
        }
        rawler::Orientation::Rotate180 => {
            linear_rgb.reverse();
        }
        rawler::Orientation::Rotate270 => {
            let mut rot = vec![[0.0_f32; 3]; width * height];
            let new_w = height;
            let new_h = width;
            for y in 0..height {
                for x in 0..width {
                    let nx = y;
                    let ny = width - 1 - x;
                    rot[ny * new_w + nx] = linear_rgb[y * width + x];
                }
            }
            linear_rgb = rot;
            width = new_w;
            height = new_h;
        }
        _ => {}
    }

    // 4. Sous-échantillonnage boîte (box-average anti-aliasing en lumière linéaire) si `max_edge` est demandé
    if let Some(limit) = max_edge {
        let max_dim = width.max(height) as u32;
        if limit >= 256 && max_dim > limit {
            let scale = (limit as f64) / (max_dim as f64);
            let dst_w = ((width as f64 * scale).round() as usize).max(1);
            let dst_h = ((height as f64 * scale).round() as usize).max(1);
            let src_w = width;
            let src_h = height;
            let src_ref = &linear_rgb;
            let down: Vec<[f32; 3]> = (0..dst_h)
                .into_par_iter()
                .flat_map_iter(|dy| {
                    let sy0 = (dy * src_h) / dst_h;
                    let sy1 = (((dy + 1) * src_h) / dst_h).max(sy0 + 1).min(src_h);
                    (0..dst_w).map(move |dx| {
                        let sx0 = (dx * src_w) / dst_w;
                        let sx1 = (((dx + 1) * src_w) / dst_w).max(sx0 + 1).min(src_w);
                        let mut acc = [0.0_f32; 3];
                        let mut cnt = 0.0_f32;
                        for sy in sy0..sy1 {
                            let row = sy * src_w;
                            for sx in sx0..sx1 {
                                let p = src_ref[row + sx];
                                acc[0] += p[0];
                                acc[1] += p[1];
                                acc[2] += p[2];
                                cnt += 1.0;
                            }
                        }
                        let inv = 1.0 / cnt.max(1.0);
                        [acc[0] * inv, acc[1] * inv, acc[2] * inv]
                    })
                })
                .collect();
            linear_rgb = down;
            width = dst_w;
            height = dst_h;
        }
    }

    // 5. Mesure de la réserve dynamique réelle (> 1.0) & du score de netteté / collimateur AF
    let peak_val = linear_rgb
        .par_iter()
        .map(|p| p[0].max(p[1]).max(p[2]))
        .reduce(|| 1.0_f32, f32::max);
    let headroom_ev = (peak_val.max(1.0).log2() * 100.0).round() / 100.0;
    let (sharpness_score, af_x, af_y) = compute_sharpness_and_focus_peak(&linear_rgb, width, height);

    let summary = RawSensorSummary {
        width: width as u32,
        height: height as u32,
        make,
        model,
        bit_depth,
        sensor_type: sensor_type_str,
        as_shot_kelvin,
        as_shot_tint,
        headroom_ev,
        sharpness_score,
        af_x,
        af_y,
    };

    Ok((linear_rgb, width, height, summary))
}

/// Paquet binaire `KR16` ultra-rapide pour transfert direct vers une texture WebGL2 `gl.RGBA16F` (`gl.HALF_FLOAT`) :
/// - Bytes 0..4   : Magic `"KR16"`
/// - Bytes 4..8   : `width: u32` (LE)
/// - Bytes 8..12  : `height: u32` (LE)
/// - Bytes 12..16 : `as_shot_kelvin: f32` (LE)
/// - Bytes 16..20 : `as_shot_tint: f32` (LE)
/// - Bytes 20..24 : `headroom_ev: f32` (LE)
/// - Bytes 24..28 : `sharpness_score: f32` (LE)
/// - Bytes 28..32 : `af_x: f32` (LE)
/// - Bytes 32..36 : `af_y: f32` (LE)
/// - Bytes 36..40 : `bit_depth: u32` (LE)
/// - Bytes 40..44 : `sensor_kind: u32` (1=Bayer, 2=XTrans, 3=LinearRaw, 4=Mono)
/// - Bytes 44..48 : `reserved: u32` (0)
/// - Bytes 48..   : `width * height * 4` mots `u16` IEEE-754 Half-Float RGBA16F linéaires !
pub fn pack_kr16_binary(rgb: &[[f32; 3]], width: usize, height: usize, summary: &RawSensorSummary) -> Vec<u8> {
    let pixel_count = width * height;
    let total_bytes = 48 + pixel_count * 8;
    let mut out = vec![0u8; total_bytes];

    out[0..4].copy_from_slice(b"KR16");
    out[4..8].copy_from_slice(&(width as u32).to_le_bytes());
    out[8..12].copy_from_slice(&(height as u32).to_le_bytes());
    out[12..16].copy_from_slice(&summary.as_shot_kelvin.to_le_bytes());
    out[16..20].copy_from_slice(&summary.as_shot_tint.to_le_bytes());
    out[20..24].copy_from_slice(&summary.headroom_ev.to_le_bytes());
    out[24..28].copy_from_slice(&summary.sharpness_score.to_le_bytes());
    out[28..32].copy_from_slice(&summary.af_x.to_le_bytes());
    out[32..36].copy_from_slice(&summary.af_y.to_le_bytes());
    out[36..40].copy_from_slice(&summary.bit_depth.to_le_bytes());
    let kind_code: u32 = if summary.sensor_type.contains("X-Trans") {
        2
    } else if summary.sensor_type.contains("Linear") {
        3
    } else if summary.sensor_type.contains("Mono") {
        4
    } else {
        1
    };
    out[40..44].copy_from_slice(&kind_code.to_le_bytes());

    let f16_one = f32_to_f16_bits(1.0);
    let payload = &mut out[48..];
    payload
        .par_chunks_exact_mut(8)
        .zip(rgb.par_iter())
        .for_each(|(dst, px)| {
            let r16 = f32_to_f16_bits(px[0]);
            let g16 = f32_to_f16_bits(px[1]);
            let b16 = f32_to_f16_bits(px[2]);
            dst[0..2].copy_from_slice(&r16.to_le_bytes());
            dst[2..4].copy_from_slice(&g16.to_le_bytes());
            dst[4..6].copy_from_slice(&b16.to_le_bytes());
            dst[6..8].copy_from_slice(&f16_one.to_le_bytes());
        });

    out
}

#[tauri::command]
pub async fn develop_raw_sensor_rgba16f(
    roots: tauri::State<'_, crate::roots::AllowedRoots>,
    path: String,
    max_edge: Option<u32>,
) -> Result<tauri::ipc::Response, String> {
    // Le dématriçage lit le chemin résolu par le contrôle.
    let resolved = roots.check(&path, crate::roots::Access::Read)?;
    tauri::async_runtime::spawn_blocking(move || {
        let p = resolved.as_path();
        if !p.exists() {
            return Err(format!("Fichier RAW introuvable : {}", path));
        }
        let (rgb, w, h, summary) = decode_raw_to_linear_rgb_f32(p, max_edge)?;
        let bytes = pack_kr16_binary(&rgb, w, h, &summary);
        Ok(tauri::ipc::Response::new(bytes))
    })
    .await
    .map_err(|e| format!("Erreur thread dématriçage RAW : {}", e))?
}

#[tauri::command]
pub async fn inspect_raw_sensor_info(
    roots: tauri::State<'_, crate::roots::AllowedRoots>,
    path: String,
) -> Result<RawSensorSummary, String> {
    let resolved = roots.check(&path, crate::roots::Access::Read)?;
    tauri::async_runtime::spawn_blocking(move || {
        let p = resolved.as_path();
        if !p.exists() {
            return Err(format!("Fichier introuvable : {}", path));
        }
        let (_rgb, _w, _h, summary) = decode_raw_to_linear_rgb_f32(p, Some(768))?;
        Ok(summary)
    })
    .await
    .map_err(|e| format!("Erreur inspection capteur RAW : {}", e))?
}

// ============================================================================
// Opérations Disque Catalogue Pro : Renommage par lots (`F2`) & Relink
// ============================================================================

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameFileRequest {
    pub id: String,
    pub old_path: String,
    pub new_file_name: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameFileOutcome {
    pub id: String,
    pub old_path: String,
    pub new_path: String,
    pub new_file_name: String,
    pub xmp_renamed: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchRenameReport {
    pub renamed: Vec<RenameFileOutcome>,
    pub errors: Vec<String>,
}

#[tauri::command]
pub fn batch_rename_files_on_disk(
    app: tauri::AppHandle,
    roots: tauri::State<'_, crate::roots::AllowedRoots>,
    items: Vec<RenameFileRequest>,
) -> BatchRenameReport {
    use crate::roots::Access;
    let mut renamed = Vec::new();
    let mut errors = Vec::new();

    for req in items {
        // On renomme le fichier résolu (un lien hors racine pointant dedans n'est pas touché).
        let resolved = match roots.check(&req.old_path, Access::Write) {
            Ok(r) => r,
            Err(e) => {
                errors.push(e);
                continue;
            }
        };
        let src = resolved.as_path();
        if !src.exists() || !src.is_file() {
            errors.push(format!("Fichier source introuvable : {}", req.old_path));
            continue;
        }
        let Some(parent) = src.parent() else {
            errors.push(format!("Dossier parent invalide : {}", req.old_path));
            continue;
        };
        let clean_name: String = req
            .new_file_name
            .chars()
            .map(|c| match c {
                '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '-',
                c if c.is_control() => '_',
                other => other,
            })
            .collect();
        let trimmed = clean_name.trim().trim_matches('.');
        if trimmed.is_empty() {
            errors.push(format!("Nom cible vide pour {}", req.old_path));
            continue;
        }
        let dst = parent.join(trimmed);
        // La cible reste dans le même dossier ; un nom exécutable est refusé.
        if crate::roots::is_executable_name(&dst) {
            errors.push(format!("Nom cible refusé (type exécutable) : {}", trimmed));
            continue;
        }
        if dst == src {
            renamed.push(RenameFileOutcome {
                id: req.id,
                old_path: req.old_path.clone(),
                new_path: req.old_path,
                new_file_name: trimmed.to_string(),
                xmp_renamed: false,
            });
            continue;
        }
        if dst.exists() {
            errors.push(format!("Collision : le fichier {:?} existe déjà.", dst));
            continue;
        }
        match fs::rename(src, &dst) {
            Ok(()) => {
                roots.follow_rename(&app, src, &dst);
                let mut xmp_renamed = false;
                if let Some(old_xmp) = crate::files::owned_xmp_sidecar(src) {
                    let new_xmp = crate::files::moved_xmp_sidecar_path(&old_xmp, src, &dst);
                    if !new_xmp.exists() && fs::rename(&old_xmp, &new_xmp).is_ok() {
                        xmp_renamed = true;
                    }
                }
                renamed.push(RenameFileOutcome {
                    id: req.id,
                    old_path: req.old_path,
                    new_path: dst.to_string_lossy().into_owned(),
                    new_file_name: trimmed.to_string(),
                    xmp_renamed,
                });
            }
            Err(e) => {
                errors.push(format!("Échec renommage {:?} -> {:?} : {}", src, dst, e));
            }
        }
    }

    BatchRenameReport { renamed, errors }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelinkReport {
    pub missing: Vec<String>,
    pub relinked: HashMap<String, String>,
}

/// Chemins du catalogue absents du disque. Le contrôle des racines passe **avant** tout accès au
/// système de fichiers : un chemin refusé (hors racines, ou UNC vers un serveur tiers) n'est jamais
/// touché, ce qui évite à la fois l'oracle d'existence et la connexion SMB/NTLM.
fn missing_among_allowed(
    paths: &[String],
    is_allowed: impl Fn(&str) -> bool,
    exists: impl Fn(&Path) -> bool,
) -> Vec<String> {
    paths
        .iter()
        .filter(|p| {
            !(p.is_empty()
                || p.starts_with("data:")
                || p.starts_with("blob:")
                || p.starts_with("http://")
                || p.starts_with("https://")
                || p.starts_with("kaona-sample:")
                || p.starts_with("virtual:"))
        })
        .filter(|p| is_allowed(p) && !exists(Path::new(p)))
        .cloned()
        .collect()
}

#[tauri::command]
pub fn check_and_relink_missing_files(
    roots: tauri::State<'_, crate::roots::AllowedRoots>,
    paths: Vec<String>,
    search_root: Option<String>,
) -> Result<RelinkReport, String> {
    use crate::roots::Access;
    if let Some(root) = search_root.as_deref() {
        roots.check(root, Access::Read)?;
    }
    let mut missing = missing_among_allowed(&paths, |p| roots.check(p, Access::Read).is_ok(), |p| p.exists());

    let mut relinked = HashMap::new();
    if !missing.is_empty() {
        if let Some(root_str) = search_root {
            let root = Path::new(&root_str);
            if root.exists() && root.is_dir() {
                let mut by_filename: HashMap<String, PathBuf> = HashMap::new();
                for entry in WalkDir::new(root)
                    .max_depth(8)
                    .into_iter()
                    .filter_map(|e| e.ok())
                {
                    if entry.file_type().is_file() && roots.is_allowed(entry.path(), Access::Read) {
                        if let Some(fname) = entry.path().file_name().and_then(|n| n.to_str()) {
                            by_filename
                                .entry(fname.to_lowercase())
                                .or_insert_with(|| entry.path().to_path_buf());
                        }
                    }
                }
                missing.retain(|old_p| {
                    if let Some(fname) = Path::new(old_p).file_name().and_then(|n| n.to_str()) {
                        if let Some(found) = by_filename.get(&fname.to_lowercase()) {
                            relinked.insert(old_p.clone(), found.to_string_lossy().into_owned());
                            return false;
                        }
                    }
                    true
                });
            }
        }
    }

    Ok(RelinkReport { missing, relinked })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    /// TIFF minimal : un IFD avec ImageWidth / ImageLength en LONG, éventuellement un SubIFD.
    fn tiff_with(le: bool, dims: &[(u32, u32)]) -> Vec<u8> {
        let mut out = Vec::new();
        let p16 = |v: u16, o: &mut Vec<u8>| o.extend_from_slice(&if le { v.to_le_bytes() } else { v.to_be_bytes() });
        let p32 = |v: u32, o: &mut Vec<u8>| o.extend_from_slice(&if le { v.to_le_bytes() } else { v.to_be_bytes() });
        out.extend_from_slice(if le { b"II" } else { b"MM" });
        p16(42, &mut out);
        p32(8, &mut out);
        for (i, (w, h)) in dims.iter().enumerate() {
            let has_sub = i + 1 < dims.len();
            let entries: u16 = if has_sub { 3 } else { 2 };
            p16(entries, &mut out);
            for (tag, v) in [(256u16, *w), (257u16, *h)] {
                p16(tag, &mut out);
                p16(4, &mut out);
                p32(1, &mut out);
                p32(v, &mut out);
            }
            if has_sub {
                let next = out.len() as u32 + 12 + 4;
                p16(0x014A, &mut out);
                p16(4, &mut out);
                p32(1, &mut out);
                p32(next, &mut out);
            }
            p32(0, &mut out);
        }
        out
    }

    #[test]
    fn raw_dimension_cap_refuses_huge_declared_sizes() {
        assert!(raw_dims_ok(6000, 4000).is_ok());
        assert!(raw_dims_ok(14204, 10652).is_ok(), "moyen format 150 Mpx");
        assert!(raw_dims_ok(65535, 65535).is_err());
        assert!(raw_dims_ok(60_000, 100).is_err(), "côté trop long");
        assert!(raw_dims_ok(0, 4000).is_err());
        assert!(raw_dims_ok(u64::MAX, u64::MAX).is_err(), "pas de débordement");
    }

    #[test]
    fn tiff_dims_are_read_without_decoding() {
        assert_eq!(tiff_declared_max_dims(&tiff_with(true, &[(256, 171)])), Some((256, 171)));
        assert_eq!(tiff_declared_max_dims(&tiff_with(false, &[(256, 171)])), Some((256, 171)));
        // DNG : la vraie image est dans un SubIFD, derrière une vignette.
        let dng = tiff_with(true, &[(256, 171), (65535, 65535)]);
        assert_eq!(tiff_declared_max_dims(&dng), Some((65535, 65535)));
        let (w, h) = tiff_declared_max_dims(&dng).unwrap();
        assert!(raw_dims_ok(w, h).is_err());
        // Pas un TIFF, ou tronqué : aucune lecture hors du tampon.
        assert_eq!(tiff_declared_max_dims(b"ftypcrx "), None);
        assert_eq!(tiff_declared_max_dims(b"II*\0\xff\xff\xff\x7f"), None);
        let mut cyclic = tiff_with(true, &[(10, 10)]);
        let n = cyclic.len();
        cyclic[n - 4..].copy_from_slice(&8u32.to_le_bytes());
        assert_eq!(tiff_declared_max_dims(&cyclic), Some((10, 10)), "IFD en boucle");
    }

    #[test]
    fn decode_refuses_a_tiny_dng_announcing_65535_squared() {
        let dir = std::env::temp_dir().join(format!("kaona-raw-cap-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("bombe.dng");
        fs::write(&p, tiff_with(true, &[(256, 171), (65535, 65535)])).unwrap();
        let err = decode_raw_to_linear_rgb_f32(&p, None).unwrap_err();
        let _ = fs::remove_dir_all(&dir);
        assert!(err.contains("refusé"), "{err}");
    }

    #[test]
    fn relink_never_touches_the_disk_for_refused_paths() {
        let touched = RefCell::new(Vec::<String>::new());
        let paths: Vec<String> = [
            r"\\attaquant.invalid\partage\a.dng",
            r"C:\Photos\absente.dng",
            r"C:\Photos\presente.dng",
            r"D:\Ailleurs\b.dng",
            "https://immich.invalid/api/assets/x/original",
            "",
        ]
        .iter()
        .map(|s| s.to_string())
        .collect();
        let missing = missing_among_allowed(
            &paths,
            |p| p.starts_with(r"C:\Photos\"),
            |p| {
                touched.borrow_mut().push(p.to_string_lossy().into_owned());
                p.to_string_lossy().ends_with("presente.dng")
            },
        );
        assert_eq!(missing, vec![r"C:\Photos\absente.dng".to_string()]);
        // Seuls les chemins autorisés ont été testés sur le disque.
        assert_eq!(*touched.borrow(), vec![r"C:\Photos\absente.dng".to_string(), r"C:\Photos\presente.dng".to_string()]);
    }
}
