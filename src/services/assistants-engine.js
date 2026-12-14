// Moteur des Assistants Intelligents & Outils Terrain de Kaona Darkroom (v1.1 -> v1.3) :
// - D4 : Épingles de retouche auto-sélectives + Modes de fusion (Overlay, Screen, Superposition, etc.)
//        & Opérations booléennes de masques (Add / Subtract / Intersect)
// - Intensité Preset 0–200 %, Copie/Collage sélectif par groupes & Requêtes structurées (rating:>3 iso:>800…)
// - D5 : Assembleur de Panoramas Multi-Vues (Perspective / Cylindrique / Sphérique) & Boundary Warp sans recadrage
// - D7 : Empreinte perceptuelle DCT 64-bit (pHash), recherche par similitude visuelle / palette & chasse aux doublons
// - D8 : Assistant discret « Ciel Nocturne, Pollution Lumineuse & Étoiles » + Filé d'étoiles (Star Trails)

import { linearSrgbToOklab } from './color-cinema.js';

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

function srgbToLinear(c) {
    const v = Math.max(0, c);
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

// ===========================================================================
// D4 · Épingles de retouche auto-sélectives + Modes de Fusion
// ===========================================================================

export const RETOUCH_PIN_BLEND_MODES = [
    { id: 'normal', label: 'Normal' },
    { id: 'overlay', label: 'Incrustation (Overlay)' },
    { id: 'screen', label: 'Superposition / Écran (Screen)' },
    { id: 'linear-dodge', label: 'Densité linéaire - (Ajout / Glow)' },
    { id: 'soft-light', label: 'Lumière tamisée (Soft Light)' },
    { id: 'multiply', label: 'Produit (Multiply)' },
    { id: 'luminosity', label: 'Luminosité' },
    { id: 'color', label: 'Couleur' },
];

// Les épingles de retouche s'enregistraient autrefois sous le champ `uPoints` : les réglages,
// recettes, historiques et instantanés déjà enregistrés le gardent. On le relit, on n'écrit plus que `pins`.
export const LEGACY_RETOUCH_PIN_KEY = 'uPoints';

/** Les épingles de réglages de développement, sous leur nom actuel ou l'ancien (lecture seule). */
export function readRetouchPins(settings) {
    if (!settings || typeof settings !== 'object') return [];
    const pins = Array.isArray(settings.pins) ? settings.pins : [];
    const legacy = settings[LEGACY_RETOUCH_PIN_KEY];
    // Des réglages anciens fusionnés avec les réglages par défaut portent `pins: []` à côté de
    // l'ancien champ rempli : c'est alors l'ancien champ qui compte.
    if (!pins.length && Array.isArray(legacy) && legacy.length) return legacy;
    return pins;
}

/** Ramène les épingles sous `pins` (l'ancien champ est retiré) et rend la liste, modifiable sur place. */
export function takeRetouchPins(settings) {
    if (!settings || typeof settings !== 'object') return [];
    const pins = readRetouchPins(settings);
    settings.pins = pins;
    delete settings[LEGACY_RETOUCH_PIN_KEY];
    return pins;
}

export function blendRgbChannelWithMode(base, top, mode = 'normal') {
    const b = clamp01(base);
    const s = clamp01(top);
    switch (mode) {
        case 'multiply':
            return b * s;
        case 'screen':
            return 1 - (1 - b) * (1 - s);
        case 'linear-dodge':
            return clamp01(b + s);
        case 'overlay':
            return b < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
        case 'soft-light':
            return s <= 0.5
                ? b - (1 - 2 * s) * b * (1 - b)
                : b + (2 * s - 1) * ((b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b);
        default:
            return s;
    }
}

export function createDefaultRetouchPin(overrides = {}) {
    return {
        id: overrides.id || `up_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label: overrides.label || 'Épingle de retouche',
        enabled: overrides.enabled !== false,
        x: overrides.x ?? 0.5,                  // 0..1 coordonnée normalisée X
        y: overrides.y ?? 0.5,                  // 0..1 coordonnée normalisée Y
        radius: overrides.radius ?? 0.28,       // 0.04..0.85 rayon spatial
        chromaSelectivity: overrides.chromaSelectivity ?? 65, // 0..100 (isolation auto par teinte/chroma)
        lumaSelectivity: overrides.lumaSelectivity ?? 55,     // 0..100 (isolation auto par luminance)
        combineMode: overrides.combineMode || 'add',          // 'add' | 'subtract' | 'intersect'
        invert: Boolean(overrides.invert),
        blendMode: overrides.blendMode || 'normal',           // 'normal' | 'overlay' | 'screen' | 'linear-dodge' | ...
        opacity: overrides.opacity ?? 100,                    // 0..100 %
        refRgb: overrides.refRgb || [0.5, 0.5, 0.5],          // Couleur échantillonnée sous l'épingle
        exposure: overrides.exposure ?? 0,      // -3..+3 EV
        contrast: overrides.contrast ?? 0,      // -100..+100
        temperature: overrides.temperature ?? 0,// -100..+100
        saturation: overrides.saturation ?? 0,  // -100..+100
        structure: overrides.structure ?? 0,    // -100..+100
        dehaze: overrides.dehaze ?? 0,          // -100..+100
        tintHex: overrides.tintHex || '',       // Optionnel : couleur injectée en Overlay/Screen
    };
}

/**
 * Calcule le poids d'affinité quadridimensionnel [0..1] d'une épingle de retouche
 * en combinant la distance spatiale (x, y) et la proximité perceptuelle Oklab (L, a, b)
 * avec la couleur de référence échantillonnée au centre du point.
 */
export function evaluateRetouchPinMaskWeight(pxNormX, pxNormY, r01, g01, b01, pin) {
    if (!pin || pin.enabled === false) return 0;
    const rad = Math.max(0.02, Number(pin.radius) || 0.28);
    const dx = pxNormX - (pin.x ?? 0.5);
    const dy = pxNormY - (pin.y ?? 0.5);
    const dist = Math.hypot(dx, dy);
    if (dist >= rad * 1.45 && !pin.invert) return 0;

    // Courbe spatiale gaussienne douce sans bord dur
    const spatialW = Math.exp(-(dist * dist) / (2 * (rad * 0.58) * (rad * 0.58)));

    const ref = pin.refRgb || [0.5, 0.5, 0.5];
    const [Lp, ap, bp] = linearSrgbToOklab(srgbToLinear(r01), srgbToLinear(g01), srgbToLinear(b01));
    const [Lr, ar, br] = linearSrgbToOklab(srgbToLinear(ref[0]), srgbToLinear(ref[1]), srgbToLinear(ref[2]));

    const lumaSel = clamp01((pin.lumaSelectivity ?? 55) / 100);
    const chromaSel = clamp01((pin.chromaSelectivity ?? 65) / 100);

    const sigmaL = 0.42 - lumaSel * 0.34;     // 0.42 (large) -> 0.08 (très sélectif)
    const sigmaC = 0.22 - chromaSel * 0.185;  // 0.22 (large) -> 0.035 (très sélectif)

    const dL = Math.abs(Lp - Lr);
    const dC = Math.hypot(ap - ar, bp - br);

    const lumaW = lumaSel <= 0.01 ? 1 : Math.exp(-(dL * dL) / (2 * sigmaL * sigmaL));
    const chromaW = chromaSel <= 0.01 ? 1 : Math.exp(-(dC * dC) / (2 * sigmaC * sigmaC));

    let w = clamp01(spatialW * lumaW * chromaW);
    if (pin.invert) w = 1 - w;
    return w;
}

/**
 * Combine une pile de masques et d'épingles avec les opérateurs booléens Add / Subtract / Intersect.
 */
export function combineMaskWeightsBoolean(accumulatedWeight, nextWeight, combineMode = 'add') {
    const a = clamp01(accumulatedWeight);
    const b = clamp01(nextWeight);
    if (combineMode === 'subtract') {
        return clamp01(a * (1 - b));
    }
    if (combineMode === 'intersect') {
        return clamp01(a * b);
    }
    // 'add' (union probabiliste douce : 1 - (1 - a)(1 - b))
    return clamp01(1 - (1 - a) * (1 - b));
}

function parseHex01(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    if (clean.length !== 6) return null;
    const n = parseInt(clean, 16);
    if (!Number.isFinite(n)) return null;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * Applique l'ajustement local d'une épingle (et son mode de fusion : Overlay, Screen,
 * Linear Dodge, Soft Light, Multiply, Luminosity, Color) sur un pixel sRGB [0..1].
 */
export function applyRetouchPinPixelRgb(r01, g01, b01, pin, maskWeight) {
    const w = clamp01(maskWeight * clamp01((pin.opacity ?? 100) / 100));
    if (w <= 0.001) return [r01, g01, b01];

    const evGain = Math.pow(2, (Number(pin.exposure) || 0) * 0.65);
    let tr = clamp01(r01 * evGain);
    let tg = clamp01(g01 * evGain);
    let tb = clamp01(b01 * evGain);

    // Température locale
    const temp = clamp((Number(pin.temperature) || 0) / 100, -1, 1);
    tr = clamp01(tr + temp * 0.11);
    tb = clamp01(tb - temp * 0.11);

    // Contraste + Dehaze local
    const contrast = clamp((Number(pin.contrast) || 0) / 100, -1, 1) + clamp((Number(pin.dehaze) || 0) / 180, -0.5, 0.6);
    tr = clamp01((tr - 0.5) * (1 + contrast * 0.75) + 0.5);
    tg = clamp01((tg - 0.5) * (1 + contrast * 0.75) + 0.5);
    tb = clamp01((tb - 0.5) * (1 + contrast * 0.75) + 0.5);

    // Saturation locale
    const sat = 1 + clamp((Number(pin.saturation) || 0) / 100, -1, 1.5);
    const lumT = 0.2126 * tr + 0.7152 * tg + 0.0722 * tb;
    tr = clamp01(lumT + (tr - lumT) * sat);
    tg = clamp01(lumT + (tg - lumT) * sat);
    tb = clamp01(lumT + (tb - lumT) * sat);

    // Si une teinte d'éclairage créative `tintHex` est définie, l'utiliser comme source de fusion
    const customTint = parseHex01(pin.tintHex);
    if (customTint) {
        tr = clamp01(tr * 0.35 + customTint[0] * 0.65);
        tg = clamp01(tg * 0.35 + customTint[1] * 0.65);
        tb = clamp01(tb * 0.35 + customTint[2] * 0.65);
    }

    const mode = pin.blendMode || 'normal';
    let br = tr;
    let bg = tg;
    let bb = tb;
    if (mode === 'luminosity') {
        const baseLum = 0.2126 * r01 + 0.7152 * g01 + 0.0722 * b01;
        const newLum = 0.2126 * tr + 0.7152 * tg + 0.0722 * tb;
        const dL = newLum - baseLum;
        br = clamp01(r01 + dL);
        bg = clamp01(g01 + dL);
        bb = clamp01(b01 + dL);
    } else if (mode === 'color') {
        const baseLum = 0.2126 * r01 + 0.7152 * g01 + 0.0722 * b01;
        const newLum = 0.2126 * tr + 0.7152 * tg + 0.0722 * tb;
        const dL = baseLum - newLum;
        br = clamp01(tr + dL);
        bg = clamp01(tg + dL);
        bb = clamp01(tb + dL);
    } else if (mode !== 'normal') {
        br = blendRgbChannelWithMode(r01, tr, mode);
        bg = blendRgbChannelWithMode(g01, tg, mode);
        bb = blendRgbChannelWithMode(b01, tb, mode);
    }

    return [
        clamp01(r01 * (1 - w) + br * w),
        clamp01(g01 * (1 - w) + bg * w),
        clamp01(b01 * (1 - w) + bb * w),
    ];
}

export function applyRetouchPinStackToRgba(rgba, width, height, pins = []) {
    const active = (pins || []).filter((u) => u && u.enabled !== false);
    if (!active.length) return new Uint8Array(rgba);
    const out = new Uint8Array(rgba.length);
    for (let y = 0; y < height; y++) {
        const ny = y / Math.max(1, height - 1);
        for (let x = 0; x < width; x++) {
            const nx = x / Math.max(1, width - 1);
            const idx = (y * width + x) * 4;
            let r = rgba[idx] / 255;
            let g = rgba[idx + 1] / 255;
            let b = rgba[idx + 2] / 255;
            const origR = r, origG = g, origB = b;

            for (const up of active) {
                const mw = evaluateRetouchPinMaskWeight(nx, ny, origR, origG, origB, up);
                if (mw > 0.002) {
                    [r, g, b] = applyRetouchPinPixelRgb(r, g, b, up, mw);
                }
            }
            out[idx] = Math.round(r * 255);
            out[idx + 1] = Math.round(g * 255);
            out[idx + 2] = Math.round(b * 255);
            out[idx + 3] = rgba[idx + 3];
        }
    }
    return out;
}

// ===========================================================================
// Preset Amount (0–200 %), Copie Sélective & Recherche Champs
// ===========================================================================

export const SELECTIVE_DEVELOP_GROUPS = {
    light: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'blackPoint'],
    curves: ['curves', 'parametricShadows', 'parametricDarks', 'parametricLights', 'parametricHighlights', 'lumaCurveMode', 'satVsLuma'],
    color: ['temperature', 'tint', 'vibrance', 'saturation', 'hsl', 'colorGrading', 'subtractiveColor', 'skinToneUniformity'],
    cinema: ['lookID', 'intensity', 'cinemaTone'],
    effects: ['texture', 'clarity', 'dehaze', 'halation', 'halationThreshold', 'halationRadius', 'grain', 'grainSize', 'grainRoughness', 'vignette'],
    detailOptics: ['sharpenAmount', 'sharpenRadius', 'sharpenMasking', 'luminanceNoise', 'colorNoise', 'spectralDenoise', 'transform'],
    localMasks: ['localMask', 'pins'],
};

/**
 * Mise à l'échelle continue (0 % à 200 %) d'un Preset par rapport aux réglages neutres
 * (curseur Preset Amount 0–200 %).
 */
export function scaleDevelopSettingsByAmount(neutralDefaults, presetTarget, amountPercent = 100) {
    const k = clamp(Number(amountPercent) || 0, 0, 200) / 100;
    const scaleNode = (defVal, tgtVal, keyName = '') => {
        if (tgtVal === undefined) return defVal;
        if (typeof defVal === 'number' && typeof tgtVal === 'number') {
            if (keyName === 'intensity') {
                return clamp(tgtVal * k, 0, 1.5);
            }
            if (keyName === 'calibR' || keyName === 'calibG' || keyName === 'calibB' || keyName === 'scale') {
                return 1 + (tgtVal - 1) * k;
            }
            return defVal + (tgtVal - defVal) * k;
        }
        if (Array.isArray(tgtVal) && Array.isArray(defVal)) {
            // Courbe à points [{x, y}] : interpoler verticalement autour de la diagonale y = x
            if (tgtVal.length > 0 && typeof tgtVal[0] === 'object' && 'x' in tgtVal[0] && 'y' in tgtVal[0]) {
                return tgtVal.map((pt) => ({
                    x: pt.x,
                    y: clamp(pt.x + (pt.y - pt.x) * k, 0, 255),
                }));
            }
            return structuredClone(tgtVal);
        }
        if (tgtVal && typeof tgtVal === 'object' && defVal && typeof defVal === 'object') {
            const out = {};
            for (const subKey of new Set([...Object.keys(defVal), ...Object.keys(tgtVal)])) {
                out[subKey] = scaleNode(defVal[subKey], tgtVal[subKey], subKey);
            }
            return out;
        }
        return k === 0 ? defVal : tgtVal;
    };

    return scaleNode(neutralDefaults, presetTarget, '');
}

export function copyDevelopSettingsSubset(sourceSettings, enabledGroups = Object.keys(SELECTIVE_DEVELOP_GROUPS)) {
    const patch = {};
    for (const grp of enabledGroups) {
        const keys = SELECTIVE_DEVELOP_GROUPS[grp] || [];
        for (const k of keys) {
            if (k === 'pins') {
                // Réglages copiés avant le renommage : épingles encore sous l'ancien champ.
                if (sourceSettings && (sourceSettings.pins !== undefined || sourceSettings[LEGACY_RETOUCH_PIN_KEY] !== undefined)) {
                    patch.pins = structuredClone(readRetouchPins(sourceSettings));
                }
                continue;
            }
            if (sourceSettings && sourceSettings[k] !== undefined) {
                patch[k] = structuredClone(sourceSettings[k]);
            }
        }
    }
    return patch;
}

/**
 * Parseur de requêtes structurées de Bibliothèque (
 * `rating:>3 flag:pick iso:>=800 camera:sony date:2026 keyword:portrait "golden hour"`).
 */
export function parseStructuredPhotoQuery(rawQuery = '') {
    const tokens = [];
    const regex = /(\w+):(>=|<=|>|<|=)?("[^"]+"|\S+)|"([^"]+)"|(\S+)/g;
    let m;
    while ((m = regex.exec(String(rawQuery || '').trim())) !== null) {
        if (m[1]) {
            tokens.push({
                type: 'field',
                field: m[1].toLowerCase(),
                op: m[2] || ':',
                value: m[3].replace(/^"|"$/g, '').toLowerCase(),
            });
        } else {
            const text = (m[4] || m[5] || '').toLowerCase();
            if (text) tokens.push({ type: 'text', value: text });
        }
    }
    return tokens;
}

function compareNumeric(actual, op, target) {
    const a = Number(actual) || 0;
    const t = Number(target);
    if (!Number.isFinite(t)) return false;
    if (op === '>') return a > t;
    if (op === '>=') return a >= t;
    if (op === '<') return a < t;
    if (op === '<=') return a <= t;
    return a === t;
}

export function matchesStructuredPhotoQuery(photo, parsedTokens = []) {
    if (!parsedTokens || parsedTokens.length === 0) return true;
    for (const tok of parsedTokens) {
        if (tok.type === 'text') {
            const hay = [
                photo.name,
                photo.fileName,
                photo.camera,
                photo.lens,
                photo.format,
                photo.capturedAt,
                ...(photo.keywords || []),
                photo.person || '',
            ].join(' ').toLowerCase();
            if (!hay.includes(tok.value)) return false;
            continue;
        }
        const { field, op, value } = tok;
        if (field === 'rating' || field === 'stars') {
            if (!compareNumeric(photo.rating || 0, op, value)) return false;
        } else if (field === 'iso') {
            if (!compareNumeric(photo.iso ?? photo.exif?.iso ?? 0, op, value)) return false;
        } else if (field === 'flag') {
            const f = photo.flag;
            const isPicked = f === 1 || f === 'pick' || f === 'picked';
            const isRejected = f === -1 || f === 'reject' || f === 'rejected';
            if ((value === 'pick' || value === 'picked' || value === '1') && !isPicked) return false;
            if ((value === 'reject' || value === 'rejected' || value === 'x' || value === '-1') && !isRejected) return false;
            if ((value === 'unflagged' || value === 'none' || value === '0') && (isPicked || isRejected)) return false;
        } else if (field === 'camera') {
            if (!String(photo.camera || '').toLowerCase().includes(value)) return false;
        } else if (field === 'lens') {
            if (!String(photo.lens || '').toLowerCase().includes(value)) return false;
        } else if (field === 'date') {
            if (!String(photo.capturedAt || '').toLowerCase().includes(value)) return false;
        } else if (field === 'color' || field === 'label') {
            if (String(photo.colorLabel || '').toLowerCase() !== value) return false;
        } else if (field === 'format' || field === 'ext') {
            if (!String(photo.format || '').toLowerCase().includes(value)) return false;
        } else if (field === 'look') {
            if (!String(photo.settings?.lookID || '').toLowerCase().includes(value)) return false;
        } else if (field === 'keyword' || field === 'tag' || field === 'person') {
            const kw = [...(photo.keywords || []), photo.person || ''].join(' ').toLowerCase();
            if (!kw.includes(value)) return false;
        }
    }
    return true;
}

// ===========================================================================
// D5 · Assembleur de Panoramas Multi-Vues & Déformation des Bords (Boundary Warp)
// ===========================================================================

/**
 * Estime le décalage optimal (dx, dy) entre la bande droite de l'image A et la bande gauche de l'image B
 * par corrélation croisée normalisée sur profils de luminance sous-échantillonnés.
 */
function estimatePairTranslation(imgA, imgB) {
    const wA = imgA.width, hA = imgA.height;
    const wB = imgB.width, hB = imgB.height;
    const minOverlap = Math.max(8, Math.round(Math.min(wA, wB) * 0.14));
    const maxOverlap = Math.max(minOverlap + 4, Math.round(Math.min(wA, wB) * 0.58));
    const stepOverlap = Math.max(1, Math.round((maxOverlap - minOverlap) / 28));
    const maxDy = Math.max(2, Math.round(Math.min(hA, hB) * 0.10));
    const stepY = Math.max(1, Math.round(maxDy / 6));

    let bestOverlap = Math.round(Math.min(wA, wB) * 0.28);
    let bestDy = 0;
    let bestErr = Infinity;

    for (let ov = minOverlap; ov <= maxOverlap; ov += stepOverlap) {
        for (let dy = -maxDy; dy <= maxDy; dy += stepY) {
            let err = 0;
            let count = 0;
            const xStep = Math.max(1, Math.floor(ov / 16));
            const yStep = Math.max(1, Math.floor(Math.min(hA, hB) / 20));
            for (let y = 0; y < Math.min(hA, hB); y += yStep) {
                const yB = y - dy;
                if (yB < 0 || yB >= hB) continue;
                for (let x = 0; x < ov; x += xStep) {
                    const xA = wA - ov + x;
                    const idxA = (y * wA + xA) * 4;
                    const idxB = (yB * wB + x) * 4;
                    const lA = 0.299 * imgA.rgba[idxA] + 0.587 * imgA.rgba[idxA + 1] + 0.114 * imgA.rgba[idxA + 2];
                    const lB = 0.299 * imgB.rgba[idxB] + 0.587 * imgB.rgba[idxB + 1] + 0.114 * imgB.rgba[idxB + 2];
                    err += Math.abs(lA - lB);
                    count++;
                }
            }
            if (count > 16) {
                const meanErr = err / count;
                if (meanErr < bestErr) {
                    bestErr = meanErr;
                    bestOverlap = ov;
                    bestDy = dy;
                }
            }
        }
    }

    return { dx: wA - bestOverlap, dy: bestDy, overlap: bestOverlap };
}

/**
 * Étire les bords non opaques (alpha == 0 suite à la rotation/projection cylindrique ou décalage dy)
 * pour remplir proprement le cadre rectangulaire sans recadrer le sujet (`Boundary Warp` 0..100 %).
 */
export function applyBoundaryWarpRgba(rgba, width, height, warpPercent = 80) {
    const amt = clamp01(warpPercent / 100);
    if (amt <= 0.001) return new Uint8Array(rgba);

    const out = new Uint8Array(rgba.length);
    // Étirement vertical colonne par colonne vers le haut/bas
    const temp = new Uint8Array(rgba.length);
    for (let x = 0; x < width; x++) {
        let topY = 0;
        while (topY < height && rgba[(topY * width + x) * 4 + 3] < 16) topY++;
        let botY = height - 1;
        while (botY > topY && rgba[(botY * width + x) * 4 + 3] < 16) botY--;

        if (topY >= botY) continue;
        const targetTop = Math.round(topY * (1 - amt));
        const targetBot = Math.round(botY + (height - 1 - botY) * amt);
        const span = Math.max(1, targetBot - targetTop);

        for (let y = targetTop; y <= targetBot; y++) {
            const t = (y - targetTop) / span;
            const sy = clamp(topY + t * (botY - topY), 0, height - 1);
            const y0 = Math.floor(sy);
            const y1 = Math.min(height - 1, y0 + 1);
            const fy = sy - y0;
            const i0 = (y0 * width + x) * 4;
            const i1 = (y1 * width + x) * 4;
            const dst = (y * width + x) * 4;
            for (let c = 0; c < 4; c++) {
                temp[dst + c] = Math.round(rgba[i0 + c] * (1 - fy) + rgba[i1 + c] * fy);
            }
            temp[dst + 3] = 255;
        }
    }

    // Étirement horizontal ligne par ligne vers la gauche/droite
    for (let y = 0; y < height; y++) {
        let leftX = 0;
        while (leftX < width && temp[(y * width + leftX) * 4 + 3] < 16) leftX++;
        let rightX = width - 1;
        while (rightX > leftX && temp[(y * width + rightX) * 4 + 3] < 16) rightX--;

        if (leftX >= rightX) continue;
        const targetLeft = Math.round(leftX * (1 - amt));
        const targetRight = Math.round(rightX + (width - 1 - rightX) * amt);
        const span = Math.max(1, targetRight - targetLeft);

        for (let x = targetLeft; x <= targetRight; x++) {
            const t = (x - targetLeft) / span;
            const sx = clamp(leftX + t * (rightX - leftX), 0, width - 1);
            const x0 = Math.floor(sx);
            const x1 = Math.min(width - 1, x0 + 1);
            const fx = sx - x0;
            const i0 = (y * width + x0) * 4;
            const i1 = (y * width + x1) * 4;
            const dst = (y * width + x) * 4;
            for (let c = 0; c < 3; c++) {
                out[dst + c] = Math.round(temp[i0 + c] * (1 - fx) + temp[i1 + c] * fx);
            }
            out[dst + 3] = 255;
        }
    }

    return out;
}

/**
 * Assemble intuitivement `frames` (`[{ rgba, width, height }]`) en un panorama unifié
 * avec égalisation d'exposition, projection (`perspective` | `cylindrical` | `spherical`)
 * et remplissage automatique des bords (`boundaryWarp` 0..100 %).
 */
export function stitchPanoramaImages(frames = [], {
    projection = 'cylindrical', // 'perspective' | 'cylindrical' | 'spherical'
    boundaryWarp = 85,          // 0 .. 100 %
    equalizeExposure = true,
} = {}) {
    if (!Array.isArray(frames) || frames.length < 2) {
        throw new Error('Sélectionne au moins 2 photos pour assembler un panorama.');
    }

    // 1. Pré-projection optionnelle cylindrique / sphérique de chaque vue
    const projectedFrames = frames.map((fr) => {
        const w = fr.width, h = fr.height;
        if (projection === 'perspective') {
            return { width: w, height: h, rgba: new Uint8Array(fr.rgba) };
        }
        const f = w * (projection === 'spherical' ? 0.92 : 1.05);
        const dst = new Uint8Array(w * h * 4);
        const cx = (w - 1) / 2;
        const cy = (h - 1) / 2;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const theta = (x - cx) / f;
                const sx = cx + f * Math.tan(theta);
                let sy;
                if (projection === 'spherical') {
                    const phi = (y - cy) / f;
                    sy = cy + (f * Math.tan(phi)) / Math.max(0.2, Math.cos(theta));
                } else {
                    sy = cy + (y - cy) / Math.max(0.2, Math.cos(theta));
                }
                if (sx < 0 || sx >= w - 1 || sy < 0 || sy >= h - 1) continue;
                const x0 = Math.floor(sx), y0 = Math.floor(sy);
                const fx = sx - x0, fy = sy - y0;
                const i00 = (y0 * w + x0) * 4;
                const i10 = (y0 * w + x0 + 1) * 4;
                const i01 = ((y0 + 1) * w + x0) * 4;
                const i11 = ((y0 + 1) * w + x0 + 1) * 4;
                const o = (y * w + x) * 4;
                for (let c = 0; c < 3; c++) {
                    const top = fr.rgba[i00 + c] * (1 - fx) + fr.rgba[i10 + c] * fx;
                    const bot = fr.rgba[i01 + c] * (1 - fx) + fr.rgba[i11 + c] * fx;
                    dst[o + c] = Math.round(top * (1 - fy) + bot * fy);
                }
                dst[o + 3] = 255;
            }
        }
        return { width: w, height: h, rgba: dst };
    });

    // 2. Alignement séquentiel et égalisation d'exposition inter-tuiles
    const placements = [{ x: 0, y: 0, gain: 1.0 }];
    for (let i = 1; i < projectedFrames.length; i++) {
        const prev = projectedFrames[i - 1];
        const curr = projectedFrames[i];
        const rel = estimatePairTranslation(prev, curr);
        const prevPlace = placements[i - 1];

        let gain = prevPlace.gain;
        if (equalizeExposure) {
            let sumPrev = 0, sumCurr = 0, cnt = 0;
            const ov = rel.overlap;
            for (let y = Math.floor(prev.height * 0.25); y < Math.floor(prev.height * 0.75); y += 4) {
                for (let x = 0; x < ov; x += 4) {
                    const ip = (y * prev.width + (prev.width - ov + x)) * 4;
                    const ic = (Math.min(curr.height - 1, Math.max(0, y - rel.dy)) * curr.width + x) * 4;
                    if (prev.rgba[ip + 3] > 200 && curr.rgba[ic + 3] > 200) {
                        sumPrev += prev.rgba[ip] + prev.rgba[ip + 1] + prev.rgba[ip + 2];
                        sumCurr += curr.rgba[ic] + curr.rgba[ic + 1] + curr.rgba[ic + 2];
                        cnt++;
                    }
                }
            }
            if (cnt > 20 && sumCurr > 100) {
                gain = clamp(prevPlace.gain * (sumPrev / sumCurr), 0.65, 1.55);
            }
        }

        placements.push({
            x: prevPlace.x + rel.dx,
            y: prevPlace.y + rel.dy,
            gain,
        });
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    projectedFrames.forEach((fr, i) => {
        minX = Math.min(minX, placements[i].x);
        minY = Math.min(minY, placements[i].y);
        maxX = Math.max(maxX, placements[i].x + fr.width);
        maxY = Math.max(maxY, placements[i].y + fr.height);
    });

    const outW = Math.max(1, Math.round(maxX - minX));
    const outH = Math.max(1, Math.round(maxY - minY));
    const accumR = new Float32Array(outW * outH);
    const accumG = new Float32Array(outW * outH);
    const accumB = new Float32Array(outW * outH);
    const accumW = new Float32Array(outW * outH);

    // 3. Pondération pyramidale douce (centre fort -> bords fondus en cosinus) zéro couture
    projectedFrames.forEach((fr, idx) => {
        const ox = Math.round(placements[idx].x - minX);
        const oy = Math.round(placements[idx].y - minY);
        const gain = placements[idx].gain;
        for (let y = 0; y < fr.height; y++) {
            const dy = oy + y;
            if (dy < 0 || dy >= outH) continue;
            const wy = Math.sin(clamp01((y + 0.5) / fr.height) * Math.PI) * 0.85 + 0.15;
            for (let x = 0; x < fr.width; x++) {
                const dx = ox + x;
                if (dx < 0 || dx >= outW) continue;
                const s = (y * fr.width + x) * 4;
                if (fr.rgba[s + 3] < 16) continue;
                const wx = Math.pow(Math.sin(clamp01((x + 0.5) / fr.width) * Math.PI), 1.35) + 0.02;
                const w = wx * wy;
                const d = dy * outW + dx;
                accumR[d] += clamp(fr.rgba[s] * gain, 0, 255) * w;
                accumG[d] += clamp(fr.rgba[s + 1] * gain, 0, 255) * w;
                accumB[d] += clamp(fr.rgba[s + 2] * gain, 0, 255) * w;
                accumW[d] += w;
            }
        }
    });

    let stitchedRgba = new Uint8Array(outW * outH * 4);
    for (let i = 0; i < outW * outH; i++) {
        if (accumW[i] > 1e-4) {
            stitchedRgba[i * 4] = Math.round(clamp(accumR[i] / accumW[i], 0, 255));
            stitchedRgba[i * 4 + 1] = Math.round(clamp(accumG[i] / accumW[i], 0, 255));
            stitchedRgba[i * 4 + 2] = Math.round(clamp(accumB[i] / accumW[i], 0, 255));
            stitchedRgba[i * 4 + 3] = 255;
        }
    }

    if (boundaryWarp > 0) {
        stitchedRgba = applyBoundaryWarpRgba(stitchedRgba, outW, outH, boundaryWarp);
    }

    return {
        width: outW,
        height: outH,
        rgba: stitchedRgba,
        projection,
        boundaryWarp,
        sourceCount: frames.length,
    };
}

// ===========================================================================
// D7 · Recherche Visuelle par Similitude & Chasseur de Doublons (pHash DCT 64-bit)
// ===========================================================================

const DCT_SIZE = 32;
const DCT_COS = (() => {
    const table = new Float32Array(8 * DCT_SIZE);
    for (let u = 0; u < 8; u++) {
        for (let x = 0; x < DCT_SIZE; x++) {
            table[u * DCT_SIZE + x] = Math.cos(((2 * x + 1) * u * Math.PI) / (2 * DCT_SIZE));
        }
    }
    return table;
})();

/**
 * Calcule l'empreinte perceptuelle 64-bit (16 caractères hexadécimaux) par DCT 2D 32x32
 * + vecteur chromatique Oklab moyen pour la recherche par similitude visuelle hors-ligne.
 */
export function computePhotoPerceptualHash(rgba, width, height) {
    const gray = new Float32Array(DCT_SIZE * DCT_SIZE);
    let sumL = 0, sumA = 0, sumB = 0;

    for (let ty = 0; ty < DCT_SIZE; ty++) {
        const sy = Math.min(height - 1, Math.floor(((ty + 0.5) / DCT_SIZE) * height));
        for (let tx = 0; tx < DCT_SIZE; tx++) {
            const sx = Math.min(width - 1, Math.floor(((tx + 0.5) / DCT_SIZE) * width));
            const idx = (sy * width + sx) * 4;
            const r = rgba[idx] / 255;
            const g = rgba[idx + 1] / 255;
            const b = rgba[idx + 2] / 255;
            gray[ty * DCT_SIZE + tx] = 0.299 * r + 0.587 * g + 0.114 * b;
            const [L, oa, ob] = linearSrgbToOklab(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
            sumL += L; sumA += oa; sumB += ob;
        }
    }

    // DCT 2D séparable sur les 8x8 basses fréquences
    const temp = new Float32Array(DCT_SIZE * 8);
    for (let y = 0; y < DCT_SIZE; y++) {
        for (let u = 0; u < 8; u++) {
            let s = 0;
            for (let x = 0; x < DCT_SIZE; x++) {
                s += gray[y * DCT_SIZE + x] * DCT_COS[u * DCT_SIZE + x];
            }
            temp[y * 8 + u] = s;
        }
    }

    const dct64 = new Float32Array(64);
    for (let v = 0; v < 8; v++) {
        for (let u = 0; u < 8; u++) {
            let s = 0;
            for (let y = 0; y < DCT_SIZE; y++) {
                s += temp[y * 8 + u] * DCT_COS[v * DCT_SIZE + y];
            }
            dct64[v * 8 + u] = s;
        }
    }

    // Médiane des 63 coefficients AC (en excluant le terme continu DC [0])
    const ac = Array.from(dct64.subarray(1)).sort((a, b) => a - b);
    const median = ac[31];

    let hex = '';
    for (let nibble = 0; nibble < 16; nibble++) {
        let val = 0;
        for (let bit = 0; bit < 4; bit++) {
            const k = nibble * 4 + bit;
            const compareVal = k === 0 ? median : dct64[k];
            if (compareVal >= median) val |= (1 << (3 - bit));
        }
        hex += val.toString(16);
    }

    const n = DCT_SIZE * DCT_SIZE;
    return {
        pHash: hex,
        oklabMean: [
            Number((sumL / n).toFixed(4)),
            Number((sumA / n).toFixed(4)),
            Number((sumB / n).toFixed(4)),
        ],
    };
}

const POPCOUNT_4BIT = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

export function hammingDistanceHex(hashA, hashB) {
    const a = String(hashA || '').padEnd(16, '0');
    const b = String(hashB || '').padEnd(16, '0');
    let dist = 0;
    for (let i = 0; i < 16; i++) {
        const va = parseInt(a[i], 16) || 0;
        const vb = parseInt(b[i], 16) || 0;
        dist += POPCOUNT_4BIT[(va ^ vb) & 0xf];
    }
    return dist;
}

export function findVisuallySimilarPhotos(targetPhoto, allPhotos = [], { maxDistance = 18 } = {}) {
    if (!targetPhoto?.pHash) return [];
    const tOklab = targetPhoto.oklabMean || [0.5, 0, 0];
    return allPhotos
        .filter((p) => p && p.id !== targetPhoto.id && p.pHash)
        .map((p) => {
            const hamming = hammingDistanceHex(targetPhoto.pHash, p.pHash);
            const po = p.oklabMean || [0.5, 0, 0];
            const colorDist = Math.hypot(tOklab[0] - po[0], (tOklab[1] - po[1]) * 2.2, (tOklab[2] - po[2]) * 2.2);
            const score = hamming + colorDist * 14;
            return { photo: p, hamming, colorDist, score };
        })
        .filter((entry) => entry.hamming <= maxDistance || entry.score <= maxDistance + 3)
        .sort((a, b) => a.score - b.score);
}

export function detectNearDuplicateGroups(allPhotos = [], { maxHamming = 6 } = {}) {
    const visited = new Set();
    const groups = [];
    const candidates = (allPhotos || []).filter((p) => p && p.pHash);

    for (let i = 0; i < candidates.length; i++) {
        const base = candidates[i];
        if (visited.has(base.id)) continue;
        const cluster = [base];
        for (let j = i + 1; j < candidates.length; j++) {
            const other = candidates[j];
            if (visited.has(other.id)) continue;
            if (hammingDistanceHex(base.pHash, other.pHash) <= maxHamming) {
                cluster.push(other);
                visited.add(other.id);
            }
        }
        if (cluster.length > 1) {
            visited.add(base.id);
            groups.push(cluster);
        }
    }
    return groups;
}

// ===========================================================================
// D8 · Assistant Discret « Ciel Nocturne, Pollution Lumineuse & Étoiles »
// ===========================================================================

/**
 * Améliore un cliché nocturne / astrophotographie avec 3 réglages intuitifs :
 * 1. `lightPollutionRemoval` (0..100) : soustrait le voile urbain orangé/verdâtre basse fréquence
 * 2. `milkyWayClarity` (0..100) : renforce les nébulosités et la Voie Lactée sans brûler les étoiles
 * 3. `starReduction` (0..100) : érosion morphologique douce réduisant le diamètre des étoiles envahissantes
 */
export function applyNightSkyEnhancementRgba(rgba, width, height, {
    lightPollutionRemoval = 65,
    milkyWayClarity = 45,
    starReduction = 30,
} = {}) {
    const lpAmt = clamp01(lightPollutionRemoval / 100);
    const mwAmt = clamp01(milkyWayClarity / 100);
    const srAmt = clamp01(starReduction / 100);
    if (lpAmt <= 0.001 && mwAmt <= 0.001 && srAmt <= 0.001) {
        return new Uint8Array(rgba);
    }

    // 1. Estimation du fond de ciel par grille grossière 8x6 (percentile sombre anti-étoiles)
    const gw = 8, gh = 6;
    const skyGridR = new Float32Array(gw * gh);
    const skyGridG = new Float32Array(gw * gh);
    const skyGridB = new Float32Array(gw * gh);

    for (let gy = 0; gy < gh; gy++) {
        const y0 = Math.floor((gy / gh) * height);
        const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) / gh) * height));
        for (let gx = 0; gx < gw; gx++) {
            const x0 = Math.floor((gx / gw) * width);
            const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) / gw) * width));
            const cellSamples = [];
            const stepY = Math.max(1, Math.floor((y1 - y0) / 8));
            const stepX = Math.max(1, Math.floor((x1 - x0) / 8));
            for (let y = y0; y < y1; y += stepY) {
                for (let x = x0; x < x1; x += stepX) {
                    const idx = (y * width + x) * 4;
                    const lum = 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
                    cellSamples.push({ lum, r: rgba[idx], g: rgba[idx + 1], b: rgba[idx + 2] });
                }
            }
            cellSamples.sort((a, b) => a.lum - b.lum);
            const pIdx = Math.floor(cellSamples.length * 0.22);
            const bg = cellSamples[pIdx] || { r: 0, g: 0, b: 0 };
            skyGridR[gy * gw + gx] = bg.r;
            skyGridG[gy * gw + gx] = bg.g;
            skyGridB[gy * gw + gx] = bg.b;
        }
    }

    const sampleSkyBg = (x, y) => {
        const fx = clamp((x / Math.max(1, width - 1)) * (gw - 1), 0, gw - 1.001);
        const fy = clamp((y / Math.max(1, height - 1)) * (gh - 1), 0, gh - 1.001);
        const gx0 = Math.floor(fx), gy0 = Math.floor(fy);
        const gx1 = Math.min(gw - 1, gx0 + 1), gy1 = Math.min(gh - 1, gy0 + 1);
        const tx = fx - gx0, ty = fy - gy0;
        const bilerp = (arr) => {
            const top = arr[gy0 * gw + gx0] * (1 - tx) + arr[gy0 * gw + gx1] * tx;
            const bot = arr[gy1 * gw + gx0] * (1 - tx) + arr[gy1 * gw + gx1] * tx;
            return top * (1 - ty) + bot * ty;
        };
        return [bilerp(skyGridR), bilerp(skyGridG), bilerp(skyGridB)];
    };

    const temp = new Uint8Array(rgba.length);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = (y * width + x) * 4;
            let r = rgba[idx];
            let g = rgba[idx + 1];
            let b = rgba[idx + 2];

            if (lpAmt > 0.001) {
                const [bgR, bgG, bgB] = sampleSkyBg(x, y);
                // Garder un fond de ciel naturel bleu-nuit profond (~10..14) tout en retirant l'excès orangé
                const targetFloor = Math.min(bgR, bgG, bgB) * 0.28 + 6;
                r = clamp(r - Math.max(0, bgR - targetFloor) * lpAmt * 0.88, 0, 255);
                g = clamp(g - Math.max(0, bgG - targetFloor) * lpAmt * 0.85, 0, 255);
                b = clamp(b - Math.max(0, bgB - targetFloor * 1.12) * lpAmt * 0.72, 0, 255);
            }

            if (mwAmt > 0.001) {
                // Courbe en S douce ciblant les nébulosités (luminance 8%..55%)
                const rn = r / 255, gn = g / 255, bn = b / 255;
                const lum = 0.2126 * rn + 0.7152 * gn + 0.0722 * bn;
                const nebulaBand = Math.sin(clamp01((lum - 0.04) / 0.58) * Math.PI);
                const boost = 1 + mwAmt * 0.55 * nebulaBand;
                r = clamp(((rn - 0.14) * boost + 0.14) * 255, 0, 255);
                g = clamp(((gn - 0.14) * boost + 0.14) * 255, 0, 255);
                b = clamp(((bn - 0.13) * (boost * 1.04) + 0.13) * 255, 0, 255);
            }

            temp[idx] = Math.round(r);
            temp[idx + 1] = Math.round(g);
            temp[idx + 2] = Math.round(b);
            temp[idx + 3] = rgba[idx + 3];
        }
    }

    if (srAmt <= 0.005 || width < 3 || height < 3) return temp;

    // 3. Réduction morphologique sélective des étoiles ponctuelles brillantes
    const out = new Uint8Array(temp);
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const idx = (y * width + x) * 4;
            const lumC = 0.299 * temp[idx] + 0.587 * temp[idx + 1] + 0.114 * temp[idx + 2];
            if (lumC < 135) continue;

            let minR = 255, minG = 255, minB = 255;
            let avgLum = 0;
            const neighbors = [
                ((y - 1) * width + x) * 4,
                ((y + 1) * width + x) * 4,
                (y * width + (x - 1)) * 4,
                (y * width + (x + 1)) * 4,
            ];
            for (const nIdx of neighbors) {
                minR = Math.min(minR, temp[nIdx]);
                minG = Math.min(minG, temp[nIdx + 1]);
                minB = Math.min(minB, temp[nIdx + 2]);
                avgLum += (0.299 * temp[nIdx] + 0.587 * temp[nIdx + 1] + 0.114 * temp[nIdx + 2]) * 0.25;
            }
            // N'éroder que les pics locaux isolés (étoiles), pas les grandes zones claires (Lune, bâtiments)
            if (lumC - avgLum > 18) {
                const k = srAmt * 0.72;
                out[idx] = Math.round(temp[idx] * (1 - k) + minR * k);
                out[idx + 1] = Math.round(temp[idx + 1] * (1 - k) + minG * k);
                out[idx + 2] = Math.round(temp[idx + 2] * (1 - k) + minB * k);
            }
        }
    }
    return out;
}

/**
 * Empile plusieurs poses nocturnes en mode Filé d'Étoiles (Star Trails / Effet Comète).
 */
export function stackStarTrailsRgba(frames = [], { cometFade = false } = {}) {
    if (!frames.length) throw new Error('Aucune image fournie pour le filé d’étoiles.');
    const { width, height } = frames[0];
    const out = new Uint8Array(width * height * 4);
    const n = frames.length;

    frames.forEach((fr, idx) => {
        if (fr.width !== width || fr.height !== height) return;
        const weight = cometFade ? ((idx + 1) / n) : 1.0;
        for (let p = 0; p < width * height; p++) {
            const o = p * 4;
            const r = Math.round(fr.rgba[o] * weight);
            const g = Math.round(fr.rgba[o + 1] * weight);
            const b = Math.round(fr.rgba[o + 2] * weight);
            if (idx === 0) {
                out[o] = fr.rgba[o];
                out[o + 1] = fr.rgba[o + 1];
                out[o + 2] = fr.rgba[o + 2];
                out[o + 3] = 255;
            } else {
                out[o] = Math.max(out[o], r);
                out[o + 1] = Math.max(out[o + 1], g);
                out[o + 2] = Math.max(out[o + 2], b);
            }
        }
    });

    return { width, height, rgba: out };
}
