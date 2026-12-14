/**
 * Kaona Frame — filtres « en direct » d'Edit (flou gaussien, accentuation, bruit, Lueur profonde, Halation).
 *
 * Calculs rapides (coût constant par pixel quel que soit le rayon) pour un aperçu fluide sur le
 * calque pendant qu'on bouge le curseur. Le flou travaille en alpha prémultiplié : les bords
 * d'un PNG détouré ne bavent pas en noir.
 */

import { FILM_LIVE_FILTERS } from '../render/film/film-plugins.js';

/** Rayons de 3 flous boîte successifs équivalents à un flou gaussien d'écart-type `sigma`. */
export function boxSizesForGauss(sigma, n = 3) {
    const wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
    let wl = Math.floor(wIdeal);
    if (wl % 2 === 0) wl--;
    const wu = wl + 2;
    const mIdeal = (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4);
    const m = Math.round(mIdeal);
    const out = [];
    for (let i = 0; i < n; i++) out.push(Math.max(0, ((i < m ? wl : wu) - 1) / 2));
    return out;
}

function boxBlurH(src, dst, w, h, r) {
    if (r <= 0) { dst.set(src); return; }
    const iarr = 1 / (r + r + 1);
    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let c = 0; c < 4; c++) {
            const first = src[row * 4 + c];
            const last = src[(row + w - 1) * 4 + c];
            let acc = r * first;
            for (let j = 0; j < r; j++) acc += src[(row + Math.min(j, w - 1)) * 4 + c];
            for (let x = 0; x < w; x++) {
                const addX = x + r;
                const subX = x - r;
                acc += addX < w ? src[(row + addX) * 4 + c] : last;
                dst[(row + x) * 4 + c] = acc * iarr;
                acc -= subX >= 0 ? src[(row + subX) * 4 + c] : first;
            }
        }
    }
}

function boxBlurV(src, dst, w, h, r) {
    if (r <= 0) { dst.set(src); return; }
    const iarr = 1 / (r + r + 1);
    for (let x = 0; x < w; x++) {
        for (let c = 0; c < 4; c++) {
            const first = src[x * 4 + c];
            const last = src[((h - 1) * w + x) * 4 + c];
            let acc = r * first;
            for (let j = 0; j < r; j++) acc += src[(Math.min(j, h - 1) * w + x) * 4 + c];
            for (let y = 0; y < h; y++) {
                const addY = y + r;
                const subY = y - r;
                acc += addY < h ? src[(addY * w + x) * 4 + c] : last;
                dst[(y * w + x) * 4 + c] = acc * iarr;
                acc -= subY >= 0 ? src[(subY * w + x) * 4 + c] : first;
            }
        }
    }
}

/**
 * Flou gaussien rapide (3 flous boîte, alpha prémultiplié). `radius` en pixels
 * (écart-type ≈ rayon / 2). Renvoie un nouveau tableau RGBA.
 */
export function fastGaussianBlurRgba(rgba, w, h, radius) {
    const out = new Uint8ClampedArray(rgba.length);
    const sigma = Math.max(0, Number(radius) || 0) / 2;
    if (sigma < 0.2 || w < 2 || h < 2) { out.set(rgba); return out; }
    const a = new Float32Array(rgba.length);
    for (let i = 0; i < rgba.length; i += 4) {
        const al = rgba[i + 3] / 255;
        a[i] = rgba[i] * al;
        a[i + 1] = rgba[i + 1] * al;
        a[i + 2] = rgba[i + 2] * al;
        a[i + 3] = rgba[i + 3];
    }
    const b = new Float32Array(rgba.length);
    for (const r of boxSizesForGauss(sigma)) {
        const rr = Math.round(r);
        boxBlurH(a, b, w, h, rr);
        boxBlurV(b, a, w, h, rr);
    }
    for (let i = 0; i < rgba.length; i += 4) {
        const al = a[i + 3];
        out[i + 3] = al;
        if (al > 0.5) {
            const k = 255 / al;
            out[i] = a[i] * k;
            out[i + 1] = a[i + 1] * k;
            out[i + 2] = a[i + 2] * k;
        }
    }
    return out;
}

/** Accentuation (masque flou) : `amount` en % (0-500), `radius` en px, `threshold` 0-255. */
export function fastUnsharpMaskRgba(rgba, w, h, { amount = 100, radius = 2, threshold = 0 } = {}) {
    const blurred = fastGaussianBlurRgba(rgba, w, h, radius);
    const k = Math.max(0, Number(amount) || 0) / 100;
    const th = Math.max(0, Number(threshold) || 0);
    const out = new Uint8ClampedArray(rgba.length);
    for (let i = 0; i < rgba.length; i += 4) {
        for (let c = 0; c < 3; c++) {
            const d = rgba[i + c] - blurred[i + c];
            out[i + c] = Math.abs(d) < th ? rgba[i + c] : rgba[i + c] + d * k;
        }
        out[i + 3] = rgba[i + 3];
    }
    return out;
}

/** Bruit : `amount` en % (0-100), monochrome ou couleur, graine fixe (aperçu stable). */
export function addNoiseRgba(rgba, w, h, { amount = 12, monochrome = true, seed = 1337 } = {}) {
    const out = new Uint8ClampedArray(rgba.length);
    let s = seed >>> 0 || 1;
    const rnd = () => {
        s ^= s << 13; s >>>= 0;
        s ^= s >> 17;
        s ^= s << 5; s >>>= 0;
        return s / 4294967296;
    };
    const amp = (Math.max(0, Math.min(100, Number(amount) || 0)) / 100) * 255;
    for (let i = 0; i < rgba.length; i += 4) {
        if (monochrome) {
            const n = (rnd() - 0.5) * amp;
            out[i] = rgba[i] + n;
            out[i + 1] = rgba[i + 1] + n;
            out[i + 2] = rgba[i + 2] + n;
        } else {
            out[i] = rgba[i] + (rnd() - 0.5) * amp;
            out[i + 1] = rgba[i + 1] + (rnd() - 0.5) * amp;
            out[i + 2] = rgba[i + 2] + (rnd() - 0.5) * amp;
        }
        out[i + 3] = rgba[i + 3];
    }
    return out;
}

/**
 * Passe-haute lumineuse réduite : garde ce qui dépasse `threshold` (0-1, genou doux `knee`),
 * calculée à 1/`down` de la taille pour que les grands halos restent rapides.
 * Renvoie { data (RGBA float 0-1), w, h, down }.
 */
function brightPassDownsampled(rgba, w, h, threshold, knee, down) {
    const dw = Math.max(1, Math.ceil(w / down));
    const dh = Math.max(1, Math.ceil(h / down));
    const out = new Float32Array(dw * dh * 4);
    // Part gardée selon la luminance (0-255) : table de 256 valeurs au lieu d'un calcul par pixel.
    const keepLut = new Float32Array(256);
    for (let l = 0; l < 256; l++) {
        const t = Math.min(1, Math.max(0, (l / 255 - threshold + knee) / (2 * knee)));
        keepLut[l] = (t * t * (3 - 2 * t)) / (255 * 255); // inclut /255 (couleur) et /255 (alpha)
    }
    // Grandes réductions : un pixel sur deux dans chaque sens suffit pour un halo (4× moins de lectures).
    const step = down >= 4 ? 2 : 1;
    const sumR = new Float64Array(dw), sumG = new Float64Array(dw), sumB = new Float64Array(dw), cnt = new Uint32Array(dw);
    for (let y = 0; y < dh; y++) {
        sumR.fill(0); sumG.fill(0); sumB.fill(0); cnt.fill(0);
        const yEnd = Math.min(h, (y + 1) * down);
        for (let yy = y * down; yy < yEnd; yy += step) {
            let p = yy * w * 4;
            for (let xx = 0; xx < w; xx += step, p += 4 * step) {
                const R = rgba[p], G = rgba[p + 1], B = rgba[p + 2];
                const k = keepLut[(54 * R + 183 * G + 19 * B) >> 8] * rgba[p + 3];
                const bx = (xx / down) | 0;
                cnt[bx]++;
                if (k === 0) continue;
                sumR[bx] += R * k; sumG[bx] += G * k; sumB[bx] += B * k;
            }
        }
        for (let x = 0; x < dw; x++) {
            const q = (y * dw + x) * 4;
            const n = cnt[x] || 1;
            out[q] = sumR[x] / n; out[q + 1] = sumG[x] / n; out[q + 2] = sumB[x] / n; out[q + 3] = 1;
        }
    }
    return { data: out, w: dw, h: dh, down };
}

function blurFloatRgba(src, w, h, sigma) {
    const a = new Float32Array(src);
    if (sigma < 0.2) return a;
    const b = new Float32Array(src.length);
    for (const r of boxSizesForGauss(sigma)) {
        const rr = Math.round(r);
        boxBlurH(a, b, w, h, rr);
        boxBlurV(b, a, w, h, rr);
    }
    return a;
}

/** Flou boîte ×3 sur un seul canal (Float32), lignes puis colonnes traitées par bandes de lignes. */
function blurSingle(src, w, h, sigma) {
    let a = Float32Array.from(src);
    if (sigma < 0.2) return a;
    let b = new Float32Array(src.length);
    for (const rf of boxSizesForGauss(sigma)) {
        const r = Math.round(rf);
        if (r <= 0) continue;
        const inv = 1 / (2 * r + 1);
        // Horizontal
        for (let y = 0; y < h; y++) {
            const row = y * w;
            const first = a[row], last = a[row + w - 1];
            let acc = (r + 1) * first;
            for (let j = 1; j <= r; j++) acc += a[row + Math.min(j, w - 1)];
            for (let x = 0; x < w; x++) {
                b[row + x] = acc * inv;
                const add = x + r + 1, sub = x - r;
                acc += (add < w ? a[row + add] : last) - (sub >= 0 ? a[row + sub] : first);
            }
        }
        // Vertical : une ligne d'accumulateurs, parcours ligne par ligne (accès mémoire contigus).
        const acc = new Float32Array(w);
        for (let x = 0; x < w; x++) {
            let s0 = (r + 1) * b[x];
            for (let j = 1; j <= r; j++) s0 += b[Math.min(j, h - 1) * w + x];
            acc[x] = s0;
        }
        const lastRow = (h - 1) * w;
        for (let y = 0; y < h; y++) {
            const out = y * w;
            const addRow = Math.min(h - 1, y + r + 1) * w;
            const subRow = y - r >= 0 ? (y - r) * w : 0;
            const useFirst = y - r < 0;
            for (let x = 0; x < w; x++) {
                a[out + x] = acc[x] * inv;
                acc[x] += (y + r + 1 < h ? b[addRow + x] : b[lastRow + x]) - (useFirst ? b[x] : b[subRow + x]);
            }
        }
    }
    return a;
}

/** Image RGBA float → 3 plans (R, V, B) et retour : les flous travaillent canal par canal. */
function splitPlanes(data, n) {
    const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
    for (let i = 0, j = 0; j < n; i += 4, j++) { r[j] = data[i]; g[j] = data[i + 1]; b[j] = data[i + 2]; }
    return [r, g, b];
}

/** Réduction ×2 (moyenne 2×2) d'un plan. */
function halvePlane(src, w, h) {
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    const out = new Float32Array(hw * hh);
    for (let y = 0; y < hh; y++) {
        const y0 = Math.min(h - 1, y * 2) * w, y1 = Math.min(h - 1, y * 2 + 1) * w;
        for (let x = 0; x < hw; x++) {
            const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1);
            out[y * hw + x] = (src[y0 + x0] + src[y0 + x1] + src[y1 + x0] + src[y1 + x1]) * 0.25;
        }
    }
    return { data: out, w: hw, h: hh };
}

/** Ajoute `weight ×` un plan réduit (sw×sh) agrandi en bilinéaire à `dst` (w×h). */
function addUpsampled(dst, w, h, src, sw, sh, weight) {
    const sx = sw / w, sy = sh / h;
    for (let y = 0; y < h; y++) {
        const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) * sy - 0.5));
        const y0 = fy | 0, y1 = Math.min(sh - 1, y0 + 1), ty = fy - y0;
        const r0 = y0 * sw, r1 = y1 * sw;
        for (let x = 0; x < w; x++) {
            const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) * sx - 0.5));
            const x0 = fx | 0, x1 = Math.min(sw - 1, x0 + 1), tx = fx - x0;
            const top = src[r0 + x0] + (src[r0 + x1] - src[r0 + x0]) * tx;
            const bot = src[r1 + x0] + (src[r1 + x1] - src[r1 + x0]) * tx;
            dst[y * w + x] += (top + (bot - top) * ty) * weight;
        }
    }
}

/**
 * Ajoute `glow` (image réduite, RGBA float) à l'image en mode écran : les hautes lumières ne
 * brûlent pas en blanc. Agrandissement bilinéaire avec coordonnées précalculées par colonne et
 * par ligne (aucun appel de fonction par pixel) : c'est la partie qui coûte sur une grande photo.
 */
function screenAdd(rgba, w, h, glow, gain) {
    const out = new Uint8ClampedArray(rgba.length);
    const { w: gw, h: gh, down, data: d } = glow;
    const xi0 = new Int32Array(w), xi1 = new Int32Array(w), xt = new Float32Array(w);
    for (let x = 0; x < w; x++) {
        const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / down - 0.5));
        const x0 = Math.floor(fx);
        xi0[x] = x0 * 4;
        xi1[x] = Math.min(gw - 1, x0 + 1) * 4;
        xt[x] = fx - x0;
    }
    const k = gain * 255;
    for (let y = 0; y < h; y++) {
        const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / down - 0.5));
        const y0 = Math.floor(fy);
        const ty = fy - y0;
        const r0 = y0 * gw * 4;
        const r1 = Math.min(gh - 1, y0 + 1) * gw * 4;
        let p = y * w * 4;
        for (let x = 0; x < w; x++, p += 4) {
            const a0 = r0 + xi0[x], a1 = r0 + xi1[x], b0 = r1 + xi0[x], b1 = r1 + xi1[x];
            const tx = xt[x];
            for (let c = 0; c < 3; c++) {
                const top = d[a0 + c] + (d[a1 + c] - d[a0 + c]) * tx;
                const bot = d[b0 + c] + (d[b1 + c] - d[b0 + c]) * tx;
                let add = (top + (bot - top) * ty) * k;
                if (add <= 0) { out[p + c] = rgba[p + c]; continue; }
                if (add > 255) add = 255;
                const base = rgba[p + c];
                // écran : 255 - (255 - base)(255 - add) / 255
                out[p + c] = 255 - ((255 - base) * (255 - add)) / 255;
            }
            out[p + 3] = rgba[p + 3];
        }
    }
    return out;
}

// Le halo flouté ne dépend que de l'image, du seuil et du rayon : on le garde entre deux
// mouvements de curseur, l'intensité, la saturation ou la chaleur ne refont que le mélange.
const glowCache = new WeakMap();

function cachedHalo(rgba, key, compute) {
    let entry = glowCache.get(rgba);
    if (!entry) {
        entry = new Map();
        glowCache.set(rgba, entry);
    }
    if (!entry.has(key)) {
        if (entry.size > 6) entry.clear();
        entry.set(key, compute());
    }
    return entry.get(key);
}

/**
 * Lueur profonde : halo lumineux à 5 échelles (chaque octave deux fois plus large et moins forte,
 * proche d'une loi en 1/r²), pris seulement dans les hautes lumières et fusionné en écran.
 * `intensity` en % (0-300), `threshold` en % (0-100), `radius` en px, `saturation` en % (0-200).
 */
export function deepGlowRgba(rgba, w, h, opts = {}) {
    const halo = deepGlowHalo(rgba, w, h, opts);
    return screenAdd(rgba, w, h, halo, halo.gain);
}

/** Halo réduit de la Lueur profonde (RGBA float, `gain` à appliquer) : ce que la fusion écran ajoute. */
export function deepGlowHalo(rgba, w, h, { intensity = 80, threshold = 60, radius = 40, saturation = 100 } = {}) {
    const down = Math.max(1, Math.min(8, Math.round(Math.max(w, h) / 700)));
    const base = cachedHalo(rgba, `glow:${w}x${h}:${threshold}:${radius}`, () => {
        const bp = brightPassDownsampled(rgba, w, h, Math.max(0, Math.min(1, threshold / 100)), 0.08, down);
        const n = bp.w * bp.h;
        const planes = splitPlanes(bp.data, n);
        const sums = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
        // Octave o : rayon × 2^o. Floutée sur une image réduite 2^o fois, le rayon y reste le même.
        const sigma = Math.max(1, radius) / (2 * down);
        let level = planes.map((d) => ({ data: d, w: bp.w, h: bp.h }));
        let norm = 0;
        for (let o = 0; o < 5; o++) {
            if (o > 0) {
                if (level[0].w < 4 || level[0].h < 4) break;
                level = level.map((l) => halvePlane(l.data, l.w, l.h));
            }
            const weight = 1 / (1 + o * o);
            for (let c = 0; c < 3; c++) {
                const bl = blurSingle(level[c].data, level[c].w, level[c].h, sigma);
                if (o === 0) {
                    for (let i = 0; i < n; i++) sums[c][i] += bl[i] * weight;
                } else {
                    addUpsampled(sums[c], bp.w, bp.h, bl, level[c].w, level[c].h, weight);
                }
            }
            norm += weight;
        }
        const acc = new Float32Array(n * 4);
        for (let j = 0, i = 0; j < n; j++, i += 4) {
            acc[i] = sums[0][j] / norm;
            acc[i + 1] = sums[1][j] / norm;
            acc[i + 2] = sums[2][j] / norm;
            acc[i + 3] = 1;
        }
        return { ...bp, data: acc };
    });
    const sat = Math.max(0, saturation / 100);
    let data = base.data;
    if (Math.abs(sat - 1) > 1e-3) {
        data = new Float32Array(base.data.length);
        for (let i = 0; i < data.length; i += 4) {
            const r = base.data[i], g = base.data[i + 1], b = base.data[i + 2];
            const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            data[i] = l + (r - l) * sat;
            data[i + 1] = l + (g - l) * sat;
            data[i + 2] = l + (b - l) * sat;
        }
    }
    return { ...base, data, gain: Math.max(0, intensity / 100) * 2.2 };
}

/**
 * Halation : la lumière forte traverse l'émulsion, se réfléchit sur le dos du film et revient
 * surtout dans la couche sensible au rouge. Halo rouge-orangé autour des hautes lumières (pas
 * sur la source elle-même), un peu de vert, pas de bleu.
 * `amount` en % (0-200), `threshold` en %, `radius` en px, `warmth` 0-100 (rouge pur → orangé).
 */
export function halationRgba(rgba, w, h, opts = {}) {
    const halo = halationHalo(rgba, w, h, opts);
    return screenAdd(rgba, w, h, halo, halo.gain);
}

/** Halo réduit de l'halation (RGBA float, `gain` à appliquer). */
export function halationHalo(rgba, w, h, { amount = 60, threshold = 70, radius = 18, warmth = 50 } = {}) {
    const down = Math.max(1, Math.min(6, Math.round(Math.max(w, h) / 900)));
    const ringImg = cachedHalo(rgba, `hal:${w}x${h}:${threshold}:${radius}`, () => {
        const bp = brightPassDownsampled(rgba, w, h, Math.max(0, Math.min(1, threshold / 100)), 0.06, down);
        const sigma = Math.max(1, radius) / (2 * down);
        const n = bp.w * bp.h;
        const luma = new Float32Array(n);
        for (let i = 0, j = 0; j < n; i += 4, j++) luma[j] = 0.2126 * bp.data[i] + 0.7152 * bp.data[i + 1] + 0.0722 * bp.data[i + 2];
        const wide = blurSingle(luma, bp.w, bp.h, sigma);
        const tight = blurSingle(luma, bp.w, bp.h, sigma * 0.45);
        const ring = new Float32Array(n);
        for (let j = 0; j < n; j++) ring[j] = Math.max(0, wide[j] - tight[j] * 0.35);
        return { ...bp, ring };
    });
    const wm = Math.max(0, Math.min(1, warmth / 100));
    const halo = new Float32Array(ringImg.ring.length * 4);
    for (let j = 0, i = 0; j < ringImg.ring.length; j++, i += 4) {
        const r = ringImg.ring[j];
        halo[i] = r;
        halo[i + 1] = r * (0.08 + 0.3 * wm);
        halo[i + 2] = r * 0.03;
    }
    return { ...ringImg, data: halo, gain: Math.max(0, amount / 100) * 1.6 };
}

/**
 * Halo réduit → petite image RGBA 8 bits (déjà multipliée par le gain), à agrandir et fusionner
 * en mode écran par le canevas (GPU) : même formule que `screenAdd`, sans parcourir chaque pixel.
 */
export function haloToRgba8(halo) {
    const n = halo.w * halo.h;
    const out = new Uint8ClampedArray(n * 4);
    const k = halo.gain * 255;
    for (let i = 0; i < n * 4; i += 4) {
        out[i] = halo.data[i] * k;
        out[i + 1] = halo.data[i + 1] * k;
        out[i + 2] = halo.data[i + 2] * k;
        out[i + 3] = 255;
    }
    return out;
}

/** Filtres proposés en direct (libellés FR / EN, curseurs, calcul). */
export const LIVE_FILTERS = {
    gaussian: {
        icon: 'blur',
        fr: 'Flou gaussien',
        en: 'Gaussian Blur',
        params: [
            { key: 'radius', fr: 'Rayon', en: 'Radius', min: 0.5, max: 120, step: 0.5, value: 6, unit: 'px' },
        ],
        run: (rgba, w, h, v) => fastGaussianBlurRgba(rgba, w, h, v.radius),
    },
    sharpen: {
        icon: 'sparkles',
        fr: 'Accentuation',
        en: 'Unsharp Mask',
        params: [
            { key: 'amount', fr: 'Gain', en: 'Amount', min: 0, max: 500, step: 1, value: 120, unit: '%' },
            { key: 'radius', fr: 'Rayon', en: 'Radius', min: 0.5, max: 30, step: 0.5, value: 2, unit: 'px' },
            { key: 'threshold', fr: 'Seuil', en: 'Threshold', min: 0, max: 64, step: 1, value: 0, unit: '' },
        ],
        run: (rgba, w, h, v) => fastUnsharpMaskRgba(rgba, w, h, v),
    },
    noise: {
        icon: 'noise',
        fr: 'Ajout de bruit',
        en: 'Add Noise',
        params: [
            { key: 'amount', fr: 'Quantité', en: 'Amount', min: 0, max: 60, step: 1, value: 10, unit: '%' },
            { key: 'monochrome', fr: 'Monochrome', en: 'Monochromatic', type: 'check', value: true },
        ],
        run: (rgba, w, h, v) => addNoiseRgba(rgba, w, h, v),
    },
    deepGlow: {
        icon: 'sun',
        fr: 'Lueur profonde',
        en: 'Wide Glow',
        params: [
            { key: 'intensity', fr: 'Intensité', en: 'Intensity', min: 0, max: 300, step: 1, value: 80, unit: '%' },
            { key: 'threshold', fr: 'Seuil', en: 'Threshold', min: 0, max: 100, step: 1, value: 60, unit: '%' },
            { key: 'radius', fr: 'Rayon', en: 'Radius', min: 4, max: 200, step: 1, value: 40, unit: 'px' },
            { key: 'saturation', fr: 'Saturation', en: 'Saturation', min: 0, max: 200, step: 1, value: 100, unit: '%' },
        ],
        run: (rgba, w, h, v) => deepGlowRgba(rgba, w, h, v),
        halo: (rgba, w, h, v) => deepGlowHalo(rgba, w, h, v),
    },
    halation: {
        icon: 'aperture',
        fr: 'Halation',
        en: 'Halation',
        params: [
            { key: 'amount', fr: 'Gain', en: 'Amount', min: 0, max: 200, step: 1, value: 60, unit: '%' },
            { key: 'threshold', fr: 'Seuil', en: 'Threshold', min: 30, max: 100, step: 1, value: 70, unit: '%' },
            { key: 'radius', fr: 'Rayon', en: 'Radius', min: 2, max: 120, step: 1, value: 18, unit: 'px' },
            { key: 'warmth', fr: 'Chaleur', en: 'Warmth', min: 0, max: 100, step: 1, value: 50, unit: '' },
        ],
        run: (rgba, w, h, v) => halationRgba(rgba, w, h, v),
        halo: (rgba, w, h, v) => halationHalo(rgba, w, h, v),
    },
    // Plugins Kaona calculés par le GPU (src/render/film) : Film, Diffusion, Prisme, Objectif.
    ...FILM_LIVE_FILTERS,
};

/** Mélange `next` dans `orig` selon un masque de sélection à la taille du calque (0-255). */
export function blendThroughMask(orig, next, mask) {
    if (!mask) return next;
    const out = new Uint8ClampedArray(orig.length);
    for (let i = 0, p = 0; p < orig.length; i++, p += 4) {
        const m = mask[i] / 255;
        out[p] = orig[p] + (next[p] - orig[p]) * m;
        out[p + 1] = orig[p + 1] + (next[p + 1] - orig[p + 1]) * m;
        out[p + 2] = orig[p + 2] + (next[p + 2] - orig[p + 2]) * m;
        out[p + 3] = orig[p + 3] + (next[p + 3] - orig[p + 3]) * m;
    }
    return out;
}
