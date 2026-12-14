// « Deviner le grade » : étalonnage inverse à l'aveugle (socle d'origine de Kaona Sample).
//
// À partir d'une image (ou de quelques images d'une vidéo) de référence, sans l'original
// non étalonné, on estime l'étalonnage appliqué en le mesurant contre des invariants de scènes
// naturelles (point noir, roll-off des hautes lumières, gris des ombres et des hautes lumières,
// tons chair sur la ligne I, médianes des 8 bandes de teinte…), puis on le cuit en LUT .cube.
//
// JavaScript pur (sans DOM, testable sous Node) : estimation de l'étalonnage, détection et
// recadrage du letterbox, masquage des sous-titres. Hors périmètre : halation et grain (une LUT
// ne peut pas les porter), vectorscope / parade. Déterministe : échantillonnage par pas régulier, sans hasard.
//
// Une image = { data: Uint8ClampedArray RGBA, width, height }.

import { CubeLUT } from '../../render/cube-lut.js';
import { defaultDevelopSettings } from '../../render/gpu-pipeline.js';
import { developSettingsToPreset } from '../../models/recipe.js';

export const BAND_CENTRES = [
    [0, 'Red'], [30, 'Orange'], [60, 'Yellow'], [120, 'Green'],
    [180, 'Aqua'], [240, 'Blue'], [270, 'Purple'], [300, 'Magenta'],
];
export const MAX_SAMPLED_PIXELS = 120000;
export const FRAME_REJECT = Object.freeze({ minMeanLuma: 0.035, maxMeanLuma: 0.95, minStdLuma: 0.025, minSide: 64 });
// Échantillonnage d'une vidéo : on évite les 3 premiers et 3 derniers % (génériques, fondus).
export const VIDEO_SAMPLE_RANGE = Object.freeze({ start: 0.03, end: 0.97 });

const NATURAL_BAND_SAT = { Red: 0.48, Orange: 0.42, Yellow: 0.38, Green: 0.36, Aqua: 0.35, Blue: 0.40, Purple: 0.34, Magenta: 0.36 };
const NATURAL_BAND_LUMA = { Red: 0.42, Orange: 0.52, Yellow: 0.64, Green: 0.46, Aqua: 0.52, Blue: 0.44, Purple: 0.40, Magenta: 0.45 };

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const clamp01 = (x) => clamp(x, 0, 1);
const luma709 = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function hexOf(rgb) {
    return '#' + rgb.map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('');
}

/** Teinte HSL en degrés (identique à rgb_to_hsl_vec / develop-preset.js). */
function hueDeg(r, g, b) {
    const maxc = Math.max(r, g, b);
    const minc = Math.min(r, g, b);
    const d = maxc - minc;
    if (d <= 1e-7) return 0;
    let h;
    if (maxc === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (maxc === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return ((h * 60) % 360 + 360) % 360;
}

/** Percentile à interpolation linéaire, comme numpy.percentile (q en %). */
export function percentileSorted(sorted, q) {
    const n = sorted.length;
    if (!n) return 0;
    const pos = (clamp(q, 0, 100) / 100) * (n - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(n - 1, lo + 1);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function sortedCopy(values) {
    const out = Float64Array.from(values);
    out.sort();
    return out;
}

/** Médiane des valeurs `values[i]` pour lesquelles `mask[i]` est vrai (0 si aucune). */
function maskedMedian(values, mask, count) {
    if (!count) return 0;
    const out = new Float64Array(count);
    let k = 0;
    for (let i = 0; i < values.length; i++) if (mask[i]) out[k++] = values[i];
    out.sort();
    return percentileSorted(out, 50);
}

function maskCount(mask) {
    let c = 0;
    for (let i = 0; i < mask.length; i++) c += mask[i];
    return c;
}

function lumaPlane(frame, rect = { x0: 0, y0: 0, x1: frame.width, y1: frame.height }) {
    const w = rect.x1 - rect.x0;
    const h = rect.y1 - rect.y0;
    const out = new Float32Array(w * h);
    const { data, width } = frame;
    for (let y = 0; y < h; y++) {
        let p = ((y + rect.y0) * width + rect.x0) * 4;
        for (let x = 0; x < w; x++, p += 4) {
            out[y * w + x] = luma709(data[p] / 255, data[p + 1] / 255, data[p + 2] / 255);
        }
    }
    return out;
}

// p95 et écart-type d'une ligne / colonne, sur 256 échantillons au plus (rapide, déterministe).
function lineStats(get, length) {
    const step = Math.max(1, Math.floor(length / 256));
    const vals = [];
    let sum = 0;
    let sum2 = 0;
    for (let i = 0; i < length; i += step) {
        const v = get(i);
        vals.push(v);
        sum += v;
        sum2 += v * v;
    }
    vals.sort((a, b) => a - b);
    const mean = sum / vals.length;
    return { p95: percentileSorted(vals, 95), std: Math.sqrt(Math.max(0, sum2 / vals.length - mean * mean)) };
}

/**
 * Bandes noires letterbox (haut/bas) et pillarbox (gauche/droite) : renvoie le rectangle utile
 * { x0, y0, x1, y1 } (x1/y1 exclus), comme detect_and_crop_letterbox.
 */
export function detectLetterbox(frame) {
    const { width: w, height: h } = frame;
    const luma = lumaPlane(frame);
    const rect = { x0: 0, y0: 0, x1: w, y1: h };
    const isActive = ({ p95, std }) => p95 > 0.035 || std > 0.012;

    const activeRows = [];
    for (let y = 0; y < h; y++) if (isActive(lineStats((x) => luma[y * w + x], w))) activeRows.push(y);
    if (activeRows.length >= Math.floor(h * 0.45)) {
        const r0 = Math.max(0, activeRows[0] + 2);
        const r1 = Math.min(h, activeRows[activeRows.length - 1] - 2);
        if (r1 - r0 >= Math.floor(h * 0.45)) {
            rect.y0 = r0;
            rect.y1 = r1;
        }
    }
    const activeCols = [];
    const rows = rect.y1 - rect.y0;
    for (let x = 0; x < w; x++) {
        if (isActive(lineStats((i) => luma[(rect.y0 + i) * w + x], rows))) activeCols.push(x);
    }
    if (activeCols.length >= Math.floor(w * 0.45)) {
        const c0 = Math.max(0, activeCols[0] + 2);
        const c1 = Math.min(w, activeCols[activeCols.length - 1] - 2);
        if (c1 - c0 >= Math.floor(w * 0.45)) {
            rect.x0 = c0;
            rect.x1 = c1;
        }
    }
    return rect;
}

/**
 * Évalue une image extraite d'une vidéo : rectangle utile (sans bandes noires), luminance
 * moyenne et écart-type, et si elle est exploitable (pas un fondu au noir / au blanc, pas un aplat).
 */
export function evaluateFrame(frame) {
    const rect = detectLetterbox(frame);
    const w = rect.x1 - rect.x0;
    const h = rect.y1 - rect.y0;
    const luma = lumaPlane(frame, rect);
    let sum = 0;
    let sum2 = 0;
    for (let i = 0; i < luma.length; i++) {
        sum += luma[i];
        sum2 += luma[i] * luma[i];
    }
    const n = Math.max(1, luma.length);
    const meanLuma = sum / n;
    const stdLuma = Math.sqrt(Math.max(0, sum2 / n - meanLuma * meanLuma));
    const usable = w >= FRAME_REJECT.minSide && h >= FRAME_REJECT.minSide
        && meanLuma >= FRAME_REJECT.minMeanLuma && meanLuma <= FRAME_REJECT.maxMeanLuma
        && stdLuma >= FRAME_REJECT.minStdLuma;
    return { rect, meanLuma, stdLuma, usable };
}

/** Instants (en s) des images à extraire d'une vidéo, entre 3 % et 97 % de sa durée. */
export function videoSampleTimes(duration, count = 20) {
    if (!Number.isFinite(duration) || duration <= 0) return [0];
    const n = Math.max(1, Math.round(count));
    const t0 = duration * VIDEO_SAMPLE_RANGE.start;
    const t1 = duration * VIDEO_SAMPLE_RANGE.end;
    if (n === 1) return [(t0 + t1) / 2];
    return Array.from({ length: n }, (_, i) => t0 + ((t1 - t0) * i) / (n - 1));
}

/**
 * Sous-titres incrustés : pixels très clairs (> 0.86) près d'un contour fort, dans le tiers
 * inférieur central (mask_subtitle_overlay). Renvoie un masque Uint8Array (1 = pixel exclu).
 */
function subtitleMask(luma, w, h) {
    const excluded = new Uint8Array(w * h);
    const r0 = Math.floor(h * 0.62);
    const r1 = Math.floor(h * 0.94);
    const c0 = Math.floor(w * 0.12);
    const c1 = Math.floor(w * 0.88);
    const zw = c1 - c0;
    const zh = r1 - r0;
    if (zw < 3 || zh < 3) return excluded;
    const at = (y, x) => {
        // bord « reflect » de scipy.ndimage
        const yy = y < 0 ? -y - 1 : (y >= zh ? 2 * zh - y - 1 : y);
        const xx = x < 0 ? -x - 1 : (x >= zw ? 2 * zw - x - 1 : x);
        return luma[(r0 + yy) * w + c0 + xx];
    };
    let edge = new Uint8Array(zw * zh);
    for (let y = 0; y < zh; y++) {
        for (let x = 0; x < zw; x++) {
            const gy = (at(y + 1, x - 1) + 2 * at(y + 1, x) + at(y + 1, x + 1))
                - (at(y - 1, x - 1) + 2 * at(y - 1, x) + at(y - 1, x + 1));
            const gx = (at(y - 1, x + 1) + 2 * at(y, x + 1) + at(y + 1, x + 1))
                - (at(y - 1, x - 1) + 2 * at(y, x - 1) + at(y + 1, x - 1));
            edge[y * zw + x] = Math.hypot(gx, gy) > 0.45 ? 1 : 0;
        }
    }
    // Dilatation binaire en croix, 2 itérations (binary_dilation par défaut).
    for (let it = 0; it < 2; it++) {
        const next = new Uint8Array(edge);
        for (let y = 0; y < zh; y++) {
            for (let x = 0; x < zw; x++) {
                const i = y * zw + x;
                if (edge[i]) continue;
                if ((x > 0 && edge[i - 1]) || (x < zw - 1 && edge[i + 1])
                    || (y > 0 && edge[i - zw]) || (y < zh - 1 && edge[i + zw])) next[i] = 1;
            }
        }
        edge = next;
    }
    for (let y = 0; y < zh; y++) {
        for (let x = 0; x < zw; x++) {
            const gi = (r0 + y) * w + c0 + x;
            if (edge[y * zw + x] && luma[gi] > 0.86) excluded[gi] = 1;
        }
    }
    return excluded;
}

/** Nuage de pixels représentatif (sans bandes noires ni sous-titres), ≤ 120 000 pixels. */
function samplePixels(frames, maxPixels) {
    const perFrame = Math.max(2500, Math.floor(maxPixels / Math.max(1, frames.length)));
    const chunks = [];
    const crops = [];
    let total = 0;
    for (const frame of frames) {
        const rect = frame.rect || detectLetterbox(frame);
        crops.push(rect);
        const w = rect.x1 - rect.x0;
        const h = rect.y1 - rect.y0;
        if (w < 2 || h < 2) continue;
        const luma = lumaPlane(frame, rect);
        const excluded = subtitleMask(luma, w, h);
        const clean = w * h - maskCount(excluded);
        const take = Math.min(clean, perFrame);
        if (!take) continue;
        const step = clean / take;
        const picked = new Float32Array(take * 3);
        let k = 0;
        let seen = 0;
        let next = 0;
        for (let i = 0; i < w * h && k < take; i++) {
            if (excluded[i]) continue;
            if (seen >= next) {
                const x = rect.x0 + (i % w);
                const y = rect.y0 + Math.floor(i / w);
                const p = (y * frame.width + x) * 4;
                picked[k * 3] = frame.data[p] / 255;
                picked[k * 3 + 1] = frame.data[p + 1] / 255;
                picked[k * 3 + 2] = frame.data[p + 2] / 255;
                k++;
                next = Math.floor(k * step);
            }
            seen++;
        }
        chunks.push(picked.subarray(0, k * 3));
        total += k;
    }
    const pixels = new Float32Array(total * 3);
    let off = 0;
    for (const c of chunks) {
        pixels.set(c, off);
        off += c.length;
    }
    return { pixels, count: total, crops };
}

function toneName(hue) {
    if (hue >= 155 && hue <= 245) return 'teal';
    if (hue > 245 && hue < 290) return 'blue';
    if (hue >= 75 && hue < 155) return 'green';
    if (hue >= 290 && hue < 340) return 'magenta';
    return 'warm';
}

/**
 * Estime l'étalonnage appliqué à un ensemble d'images. Renvoie
 * { developSettings, badges: [{ id, ...params }], palette: ['#rrggbb'×8], diagnostics }.
 * `developSettings` a la forme des réglages de Develop (defaultDevelopSettings).
 */
export function estimateGradeFromFrames(frames, { maxPixels = MAX_SAMPLED_PIXELS } = {}) {
    const list = (frames || []).filter((f) => f && f.data && f.width > 0 && f.height > 0);
    if (!list.length) throw new Error('Aucune image à analyser.');
    const { pixels, count: N, crops } = samplePixels(list, maxPixels);
    if (N < 16) throw new Error('Pas assez de pixels exploitables.');

    const R = new Float32Array(N);
    const G = new Float32Array(N);
    const B = new Float32Array(N);
    const L = new Float32Array(N);
    const H = new Float32Array(N);
    const S = new Float32Array(N); // saturation HSV
    for (let i = 0; i < N; i++) {
        const r = pixels[i * 3];
        const g = pixels[i * 3 + 1];
        const b = pixels[i * 3 + 2];
        R[i] = r; G[i] = g; B[i] = b;
        L[i] = luma709(r, g, b);
        H[i] = hueDeg(r, g, b);
        const maxc = Math.max(r, g, b);
        S[i] = maxc > 1e-6 ? (maxc - Math.min(r, g, b)) / maxc : 0;
    }
    const sortedL = sortedCopy(L);
    const pct = (q) => percentileSorted(sortedL, q);
    const p005 = pct(0.5);
    const p02 = pct(2);
    const p05 = pct(5);
    const p25 = pct(25);
    const p50 = pct(50);
    const p75 = pct(75);
    const p90 = pct(90);
    const p995 = pct(99.5);

    const buildMask = (fn) => {
        const m = new Uint8Array(N);
        let c = 0;
        for (let i = 0; i < N; i++) if (fn(i)) { m[i] = 1; c++; }
        return { m, c };
    };
    const diffMedians = ({ m, c }) => {
        const dr = new Float32Array(N);
        const dg = new Float32Array(N);
        const db = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            dr[i] = R[i] - L[i];
            dg[i] = G[i] - L[i];
            db[i] = B[i] - L[i];
        }
        return [maskedMedian(dr, m, c), maskedMedian(dg, m, c), maskedMedian(db, m, c)];
    };

    // A. Noirs & ombres (lift / fade / teinte des ombres)
    let blackPoint;
    let blacks;
    if (p005 > 0.024) {
        blackPoint = clamp((p005 - 0.015) * 1.45, 0, 0.24);
        blacks = Math.round(clamp((p02 - 0.03) * 180, -25, 38));
    } else {
        const crush = Math.max(0, 0.032 - p05);
        blackPoint = -clamp(crush * 1.6, 0, 0.14);
        blacks = -Math.round(clamp(crush * 420, 0, 35));
    }
    let sh = buildMask((i) => L[i] >= Math.max(p005, 0.015) && L[i] <= Math.max(p25, 0.22) && S[i] < 0.55);
    if (sh.c < 200) sh = buildMask((i) => L[i] <= Math.max(p25, 0.25));
    const [shDr, shDg, shDb] = diffMedians(sh);
    const shMean = [0.14 + shDr * 1.8, 0.14 + shDg * 1.8, 0.14 + shDb * 1.8].map(clamp01);
    const shadowHue = hueDeg(...shMean);
    const shadowTintStrength = Math.hypot(shDr, shDb) * 100;

    // B. Hautes lumières (gain / roll-off / teinte)
    const highlightRolloff = Math.max(0, 0.975 - p995);
    const highlights = Math.round(clamp(-highlightRolloff * 240 + (p90 - 0.78) * 65, -55, 25));
    const whites = Math.round(clamp((p995 - 0.95) * 210, -35, 28));
    let hi = buildMask((i) => L[i] >= Math.min(p75, 0.68) && L[i] <= p995 && S[i] < 0.45);
    if (hi.c < 200) hi = buildMask((i) => L[i] >= p75);
    const [hiDr, hiDg, hiDb] = diffMedians(hi);
    const hiMean = [0.86 + hiDr * 1.6, 0.86 + hiDg * 1.6, 0.86 + hiDb * 1.6].map(clamp01);
    const highlightHue = hueDeg(...hiMean);
    const highlightTintStrength = Math.hypot(hiDr, hiDb) * 100;

    // C. Tons chair (ligne I du vectorscope) & balance des blancs
    const skin = buildMask((i) => H[i] >= 4 && H[i] <= 42 && S[i] >= 0.14 && S[i] <= 0.68
        && L[i] >= 0.18 && L[i] <= 0.85 && R[i] > G[i] && G[i] >= B[i] * 0.92);
    const skinShare = skin.c / N;
    let skinHueBias = 0;
    let skinSatBias = 0;
    if (skinShare > 0.015) {
        skinHueBias = maskedMedian(H, skin.m, skin.c) - 21.5;
        skinSatBias = maskedMedian(S, skin.m, skin.c) - 0.34;
    }
    let mid = buildMask((i) => L[i] >= 0.22 && L[i] <= 0.78 && S[i] < 0.38);
    if (mid.c < 200) mid = buildMask((i) => L[i] >= 0.20 && L[i] <= 0.80);
    const [midDr, midDg, midDb] = diffMedians(mid);
    const warmth = (midDr - midDb) * 0.75 + (hiDr - hiDb) * 0.25;
    const temperature = clamp(warmth * 2.1, -0.45, 0.45);
    const tint = clamp(-midDg * 1.4 * 2.0, -0.35, 0.35);

    // D. Courbe tonale (Master / R / G / B)
    const exposure = clamp(Math.log2(Math.max(p50, 0.08) / 0.44) * 0.48, -0.65, 0.65);
    const contrast = Math.round(clamp((((p75 - p25) - 0.36) / 0.36) * 68, -35, 48));
    const shadows = Math.round(clamp((p25 - 0.23) * 145, -38, 42));
    const master = [
        { x: 0, y: Math.round(clamp(p005 * 255 * 0.75, 0, 34)) },
        { x: 64, y: Math.round(clamp(64 + (p25 - 0.24) * 95 - contrast * 0.18, 38, 88)) },
        { x: 128, y: Math.round(clamp(128 + (p50 - 0.45) * 60, 108, 148)) },
        { x: 192, y: Math.round(clamp(192 + (p75 - 0.68) * 75 + contrast * 0.16, 168, 218)) },
        { x: 255, y: Math.round(clamp(255 - highlightRolloff * 210, 222, 255)) },
    ];
    const channelCurve = (shDelta, hiDelta) => [
        { x: 0, y: clamp(Math.round(clamp(shDelta * 165, -18, 24) + Math.max(0, shDelta * 110)), 0, 255) },
        { x: 64, y: Math.round(clamp(64 + shDelta * 185, 44, 84)) },
        { x: 128, y: 128 },
        { x: 192, y: Math.round(clamp(192 + hiDelta * 175, 172, 212)) },
        { x: 255, y: Math.round(clamp(255 + Math.min(0, hiDelta * 140), 234, 255)) },
    ];
    // Résidus de split-toning (la part expliquée par la balance des blancs globale est retirée).
    const resSh = [shDr - midDr * 0.6, shDg - midDg * 0.6, shDb - midDb * 0.6];
    const resHi = [hiDr - midDr * 0.6, hiDg - midDg * 0.6, hiDb - midDb * 0.6];

    // E. Saturation & 8 bandes HSL
    const colorful = buildMask((i) => L[i] > 0.12 && L[i] < 0.88 && S[i] > 0.08);
    const meanSat = colorful.c > 100 ? maskedMedian(S, colorful.m, colorful.c) : 0.25;
    const saturation = Math.round(clamp((meanSat - 0.30) * 115, -45, 32));
    const vibrance = Math.round(clamp(skinShare > 0.015 ? skinSatBias * 95 : (meanSat - 0.28) * 75, -25, 35));

    const hsl = {};
    const hslReport = [];
    const dAng = new Float32Array(N);
    for (let idx = 0; idx < BAND_CENTRES.length; idx++) {
        const [centre, name] = BAND_CENTRES[idx];
        const nextC = idx + 1 < BAND_CENTRES.length ? BAND_CENTRES[idx + 1][0] : 360;
        const prevC = idx > 0 ? BAND_CENTRES[idx - 1][0] : BAND_CENTRES[BAND_CENTRES.length - 1][0] - 360;
        const spanPos = (nextC - centre) * 0.65;
        const spanNeg = (centre - prevC) * 0.65;
        for (let i = 0; i < N; i++) dAng[i] = ((((H[i] - centre + 180) % 360) + 360) % 360) - 180;
        const band = buildMask((i) => dAng[i] >= -spanNeg && dAng[i] <= spanPos && S[i] >= 0.12 && L[i] >= 0.10 && L[i] <= 0.92);
        const share = band.c / N;
        let h = 0;
        let s = 0;
        let l = 0;
        if (share > 0.006) {
            h = Math.round(clamp((maskedMedian(dAng, band.m, band.c) / 18) * 55, -65, 65));
            const refS = NATURAL_BAND_SAT[name];
            s = Math.round(clamp(((maskedMedian(S, band.m, band.c) - refS) / refS) * 75, -65, 55));
            const refL = NATURAL_BAND_LUMA[name];
            l = Math.round(clamp(((maskedMedian(L, band.m, band.c) - refL) / refL) * 65, -50, 50));
        }
        hsl[name] = { h, s, l };
        hslReport.push({ band: name, centre, share: Math.round(share * 1000) / 10, h, s, l });
    }

    const calibration = {
        shadowTint: Math.round(clamp((shDr - shDg) * 260, -45, 45)),
        redHue: Math.round(clamp(hsl.Red.h * 0.45 + skinHueBias * 1.2, -40, 40)),
        redSat: Math.round(clamp(hsl.Orange.s * 0.4, -35, 35)),
        greenHue: Math.round(clamp(hsl.Green.h * 0.5, -45, 45)),
        greenSat: Math.round(clamp(hsl.Green.s * 0.4, -40, 40)),
        blueHue: Math.round(clamp(-hsl.Aqua.h * 0.5 - resSh[2] * 120, -45, 45)),
        blueSat: Math.round(clamp(hsl.Blue.s * 0.45 + shadowTintStrength * 0.8, -35, 45)),
        calibR: 1,
        calibG: 1,
        calibB: 1,
    };

    const sortedS = sortedCopy(S);
    const monochrome = percentileSorted(sortedS, 90) < 0.08;
    let closestLook = 'naturel';
    if (monochrome) closestLook = contrast < 20 ? 'noir' : 'graphite';
    else if (temperature > 0.08 && blackPoint > 0.03) closestLook = 'memoire';
    else if (temperature > 0.14) closestLook = 'ambre';

    const r3 = (x) => Math.round(x * 1000) / 1000;
    const developSettings = {
        ...defaultDevelopSettings(),
        lookID: 'naturel',
        intensity: 1,
        temperature: r3(temperature),
        tint: r3(tint),
        exposure: Math.round(exposure * 100) / 100,
        contrast,
        highlights,
        shadows,
        whites,
        blacks,
        blackPoint: r3(blackPoint),
        clarity: Math.round(clamp((contrast - 5) * 0.28, -15, 22)),
        dehaze: Math.round(clamp(-blackPoint * 45, -12, 18)),
        vibrance,
        saturation,
        parametricShadows: Math.round(clamp(-blackPoint * 65, -25, 20)),
        parametricDarks: Math.round(clamp(shadows * 0.25, -20, 20)),
        parametricLights: Math.round(clamp(contrast * 0.22, -20, 25)),
        parametricHighlights: Math.round(clamp(-highlightRolloff * 140, -30, 15)),
        parametricShadowSplit: 25,
        parametricMidtoneSplit: 50,
        parametricHighlightSplit: 75,
        curves: {
            Master: master,
            Red: channelCurve(resSh[0], resHi[0]),
            Green: channelCurve(resSh[1], resHi[1]),
            Blue: channelCurve(resSh[2], resHi[2]),
        },
        hsl,
        calibration,
    };

    // Palette : 8 teintes de la plus sombre à la plus claire.
    const palette = [];
    for (let k = 0; k < 8; k++) {
        const lo = 0.05 + (0.87 * k) / 8;
        const hiB = 0.05 + (0.87 * (k + 1)) / 8;
        const slice = [];
        for (let i = 0; i < N; i++) if (L[i] >= lo && L[i] < hiB) slice.push(i);
        if (slice.length > 10) {
            const thr = percentileSorted(sortedCopy(slice.map((i) => S[i])), 45);
            const top = slice.filter((i) => S[i] >= thr);
            const use = top.length ? top : slice;
            const med = [R, G, B].map((ch) => percentileSorted(sortedCopy(use.map((i) => ch[i])), 50));
            palette.push(hexOf(med));
        } else {
            const v = 0.1 + k * 0.1;
            palette.push(hexOf([v, v, v]));
        }
    }

    // Badges de diagnostic (codes, traduits par l'interface).
    const badges = [];
    if (blackPoint > 0.025) badges.push({ id: 'fadedBlacks', pct: Math.round(blackPoint * 100) });
    else if (blackPoint < -0.025) badges.push({ id: 'crushedBlacks', pct: Math.round(-blackPoint * 100) });
    if (highlightRolloff > 0.025) badges.push({ id: 'softHighlights', pct: Math.round(highlightRolloff * 100) });
    const shadowTone = toneName(shadowHue);
    const highlightTone = toneName(highlightHue);
    const shadowTinted = shadowTintStrength > 1.8;
    const highlightTinted = highlightTintStrength > 1.8;
    if (monochrome) {
        badges.push({ id: 'monochrome' });
    } else if (shadowTinted && highlightTinted && shadowTone !== highlightTone) {
        badges.push({ id: 'splitTone', shadow: shadowTone, highlight: highlightTone, shadowHex: hexOf(shMean), highlightHex: hexOf(hiMean) });
    } else {
        if (shadowTinted) badges.push({ id: 'shadowTint', tone: shadowTone, hex: hexOf(shMean) });
        if (highlightTinted) badges.push({ id: 'highlightTint', tone: highlightTone, hex: hexOf(hiMean) });
    }
    if (temperature > 0.06) badges.push({ id: 'warm' });
    else if (temperature < -0.06) badges.push({ id: 'cool' });
    if (!monochrome && saturation <= -12) badges.push({ id: 'desaturated' });
    else if (saturation >= 12) badges.push({ id: 'saturated' });
    if (skinShare > 0.015) {
        const dir = skinHueBias > 1.5 ? 'skinGolden' : (skinHueBias < -1.5 ? 'skinRosy' : 'skinAligned');
        badges.push({ id: dir, pct: Math.round(skinShare * 100) });
    }

    return {
        developSettings,
        badges,
        palette,
        diagnostics: {
            sampledPixels: N,
            frames: list.length,
            crops,
            closestLook,
            lumaPercentiles: { p005: r3(p005), p25: r3(p25), p50: r3(p50), p75: r3(p75), p995: r3(p995) },
            blackPointPct: Math.round(blackPoint * 1000) / 10,
            highlightRolloffPct: Math.round(highlightRolloff * 1000) / 10,
            shadow: { dr: shDr, dg: shDg, db: shDb, hueDeg: Math.round(shadowHue * 10) / 10, strength: shadowTintStrength, hex: hexOf(shMean) },
            midtone: { dr: midDr, dg: midDg, db: midDb },
            highlight: { dr: hiDr, dg: hiDg, db: hiDb, hueDeg: Math.round(highlightHue * 10) / 10, strength: highlightTintStrength, hex: hexOf(hiMean) },
            skinSharePct: Math.round(skinShare * 1000) / 10,
            skinHueBiasDeg: Math.round(skinHueBias * 100) / 100,
            medianSaturation: r3(meanSat),
            hslReport,
        },
    };
}

/** Dose des réglages (scaleDevelopSettings de Kaona Sample) : 0 = neutre, 1 = grade estimé. */
export function scaleGradeSettings(settings, strength = 1) {
    const k = clamp(Number(strength ?? 1) || 0, 0, 1.5);
    const s = JSON.parse(JSON.stringify(settings));
    if (Math.abs(k - 1) < 1e-4) return s;
    for (const key of [
        'temperature', 'tint', 'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks',
        'blackPoint', 'texture', 'clarity', 'dehaze', 'vibrance', 'saturation',
        'parametricShadows', 'parametricDarks', 'parametricLights', 'parametricHighlights',
    ]) {
        if (typeof s[key] === 'number') s[key] = Number((s[key] * k).toFixed(4));
    }
    if (s.curves) {
        for (const ch of ['Master', 'Red', 'Green', 'Blue']) {
            if (Array.isArray(s.curves[ch])) {
                s.curves[ch] = s.curves[ch].map((pt) => ({ x: pt.x, y: clamp(pt.x + (pt.y - pt.x) * k, 0, 255) }));
            }
        }
    }
    if (s.hsl) {
        for (const band of Object.keys(s.hsl)) {
            const b = s.hsl[band];
            if (b) s.hsl[band] = { h: (b.h || 0) * k, s: (b.s || 0) * k, l: (b.l || 0) * k };
        }
    }
    if (s.calibration) {
        for (const ck of ['shadowTint', 'redHue', 'redSat', 'greenHue', 'greenSat', 'blueHue', 'blueSat']) {
            if (typeof s.calibration[ck] === 'number') s.calibration[ck] *= k;
        }
        for (const gk of ['calibR', 'calibG', 'calibB']) {
            if (typeof s.calibration[gk] === 'number') s.calibration[gk] = 1 + (s.calibration[gk] - 1) * k;
        }
    }
    return s;
}

/**
 * Cuit le grade estimé (ou des réglages Develop) en LUT 3D, dosée par `strength` (0..1).
 * Strength 0 = identité exacte.
 */
export function bakeGradeLut(estimateOrSettings, { strength = 1, size = 33, title = 'Kaona_Frame_Grade' } = {}) {
    const settings = estimateOrSettings?.developSettings || estimateOrSettings;
    const cleanTitle = String(title || 'Kaona_Frame_Grade').replace(/[^\w\- .]/g, '_').slice(0, 80) || 'Kaona_Frame_Grade';
    const k = clamp(Number(strength) || 0, 0, 1.5);
    if (!settings || k < 1e-4) return CubeLUT.identity(size, cleanTitle);
    const scaled = scaleGradeSettings(settings, k);
    const lr = developSettingsToPreset(scaled, cleanTitle);
    return lr.bakeCubeLut(size, null, {
        fullPipeline: true,
        temperature: scaled.temperature ?? 0,
        tint: scaled.tint ?? 0,
        intensity: 1,
        blackPoint: scaled.blackPoint ?? 0,
    });
}

/** Texte .cube (33³ par défaut) du grade estimé. */
export function bakeGradeCubeText(estimateOrSettings, options = {}) {
    return bakeGradeLut(estimateOrSettings, options).toCubeText();
}

/**
 * Mire neutre pour l'aperçu avant/après : balayage de teintes à plusieurs luminosités,
 * bande de tons chair et rampe de gris. Renvoie { data, width, height }.
 */
export function buildNeutralChart(width = 640, height = 360) {
    const data = new Uint8ClampedArray(width * height * 4);
    const hslToRgb = (h, s, l) => {
        const c = (1 - Math.abs(2 * l - 1)) * s;
        const hp = (h % 360) / 60;
        const x = c * (1 - Math.abs((hp % 2) - 1));
        const [r1, g1, b1] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
        const m = l - c / 2;
        return [r1 + m, g1 + m, b1 + m];
    };
    const hueRows = Math.round(height * 0.6);
    const skinRows = Math.round(height * 0.2);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const u = x / Math.max(1, width - 1);
            let rgb;
            if (y < hueRows) {
                const v = y / Math.max(1, hueRows - 1);
                rgb = hslToRgb(u * 360, 0.55, 0.82 - v * 0.64);
            } else if (y < hueRows + skinRows) {
                rgb = hslToRgb(22, 0.42, 0.18 + u * 0.66);
            } else {
                rgb = [u, u, u];
            }
            const p = (y * width + x) * 4;
            data[p] = Math.round(clamp01(rgb[0]) * 255);
            data[p + 1] = Math.round(clamp01(rgb[1]) * 255);
            data[p + 2] = Math.round(clamp01(rgb[2]) * 255);
            data[p + 3] = 255;
        }
    }
    return { data, width, height };
}
