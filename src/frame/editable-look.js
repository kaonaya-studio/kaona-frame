// Looks éditables de Kaona Frame (principe de Kaona Lens, UI/PhotoEditor.swift `loadValues`).
//
// Un look de la bibliothèque peut porter, en plus de son .cube, les réglages qui l'ont produit
// (Grade · Deviner le grade) ou qui l'expliquent (Grade · Paire / Référence, après
// décomposition, voir sample/lut-decompose.js). Quand on le choisit dans Develop, ces réglages
// sont CHARGÉS dans les curseurs, les courbes et la TSL : tout reste modifiable ensuite.
// Le .cube complet ne sert plus qu'à l'export et à Motion ; Develop n'applique, après les
// curseurs, que la LUT résiduelle éventuelle (ou rien).
//
// Les looks « plats » (.cube seul) gardent le comportement d'avant : les curseurs ne bougent
// pas et les réglages se posent par-dessus la LUT. En quittant un look éditable, les réglages
// qu'il avait chargés reviennent à zéro (comme Kaona Lens au changement de look).
//
// Module pur (sans DOM), testé par scripts/check.mjs (suite 51).

import { defaultDevelopSettings } from '../render/gpu-pipeline.js';

export const EDITABLE_LOOK_VERSION = 1;

/** Réglages qu'un look éditable possède (et qu'il remplace quand on le choisit). */
export const LOOK_OWNED_KEYS = Object.freeze([
    'temperature', 'tint',
    'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'blackPoint',
    'texture', 'clarity', 'dehaze', 'vibrance', 'saturation',
    'parametricShadows', 'parametricDarks', 'parametricLights', 'parametricHighlights',
    'parametricShadowSplit', 'parametricMidtoneSplit', 'parametricHighlightSplit',
    'curves', 'hsl', 'calibration', 'colorGrading',
]);

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const finite = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

function cleanCurve(points) {
    if (!Array.isArray(points) || points.length < 2) return null;
    const pts = points
        .map((p) => ({ x: Math.min(255, Math.max(0, finite(p?.x))), y: Math.min(255, Math.max(0, finite(p?.y))) }))
        .sort((a, b) => a.x - b.x);
    pts[0].x = 0;
    pts[pts.length - 1].x = 255;
    return pts;
}

/**
 * Ne garde que les réglages possédés par un look, nettoyés (nombres finis, courbes valides).
 * Sert à l'enregistrement (lut-library) comme à la relecture.
 */
export function extractLookParams(settings) {
    if (!settings || typeof settings !== 'object') return null;
    const base = defaultDevelopSettings();
    const out = {};
    for (const key of LOOK_OWNED_KEYS) {
        const v = settings[key];
        if (v === undefined || v === null) continue;
        if (key === 'curves') {
            const curves = {};
            for (const ch of ['Master', 'Red', 'Green', 'Blue']) {
                curves[ch] = cleanCurve(v[ch]) || clone(base.curves[ch]);
            }
            out.curves = curves;
        } else if (key === 'hsl') {
            const hsl = {};
            for (const band of Object.keys(base.hsl)) {
                const b = v[band] || {};
                hsl[band] = { h: finite(b.h), s: finite(b.s), l: finite(b.l) };
            }
            out.hsl = hsl;
        } else if (key === 'calibration' || key === 'colorGrading') {
            const ref = base[key] || {};
            const obj = {};
            for (const k of Object.keys({ ...ref, ...v })) {
                if (typeof (v[k] ?? ref[k]) === 'number') obj[k] = finite(v[k], ref[k]);
            }
            out[key] = obj;
        } else if (typeof v === 'number' && Number.isFinite(v)) {
            out[key] = v;
        }
    }
    return out;
}

/** Remet à leur valeur neutre les réglages possédés par un look. */
export function resetLookOwnedSettings(settings) {
    const base = defaultDevelopSettings();
    for (const key of LOOK_OWNED_KEYS) {
        if (base[key] !== undefined) settings[key] = clone(base[key]);
    }
    return settings;
}

/** Charge les réglages d'un look dans `settings` (loadValues de Kaona Lens). */
export function loadLookParamsIntoSettings(settings, params) {
    resetLookOwnedSettings(settings);
    const clean = extractLookParams(params) || {};
    for (const [key, value] of Object.entries(clean)) {
        if (key === 'calibration' || key === 'colorGrading') {
            settings[key] = { ...(settings[key] || {}), ...value };
        } else {
            settings[key] = clone(value);
        }
    }
    return settings;
}

/**
 * Choisit un look pour des réglages Develop.
 * - look éditable : ses réglages sont chargés dans les curseurs (quantité de LUT remise à 1) ;
 * - look plat : seul `lookID` change (les curseurs restent où ils sont), sauf si l'on quitte
 *   un look éditable, dont les réglages chargés sont alors remis à zéro.
 * `getParams(id)` renvoie les réglages d'un look éditable, sinon null.
 * Renvoie { loaded: boolean, cleared: boolean }.
 */
export function applyLookToSettings(settings, lookId, getParams = () => null) {
    const nextId = lookId || null;
    const prevId = settings.lookID || null;
    const nextParams = nextId ? getParams(nextId) : null;
    const prevParams = prevId && prevId !== nextId ? getParams(prevId) : null;
    settings.lookID = nextId;
    if (nextParams) {
        loadLookParamsIntoSettings(settings, nextParams);
        settings.intensity = 1;
        return { loaded: true, cleared: false };
    }
    let cleared = false;
    if (prevParams) {
        resetLookOwnedSettings(settings);
        cleared = true;
    }
    if (nextId && !(Number(settings.intensity) > 0)) settings.intensity = 1;
    return { loaded: false, cleared };
}
