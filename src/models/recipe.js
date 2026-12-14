// Modèle Recipe & Preset partagé entre Kaona Lens (ios/Kaona/Render/Recipe.swift)
// et Kaona Darkroom, ainsi que le schéma de synchronisation Kaona ID (/v1/me/presets).
//
// Les champs de premier niveau (`id`, `name`, `lookID`, `intensity`, `grain`,
// `halation`, `blackPoint`, `temperature`, `tint`, `vignette`, `bokeh`,
// `lensCharacter`, `adaptive`) correspondent octet pour octet au `Codable` Swift
// de `Recipe.swift` dans Kaona Lens.
// Le sous-objet optionnel `darkroom` transporte les réglages étendus de bureau
// (Basic, Tone Curve, HSL 8 bandes, Calibration) : Swift l'ignore proprement au
// décodage JSON sur iPhone, et Kaona Darkroom le restitue intégralement sur bureau.

import { currentLookId, BUNDLED_LOOKS } from '../render/cube-lut.js';
import { legacyFingerprint } from '../render/legacy-id.js';
import { defaultDevelopSettings } from '../render/gpu-pipeline.js';
import { DevelopPreset, STRAIGHT_CURVE } from '../render/develop-preset.js';
import { sanitizeUntrustedLayerMeta } from '../studio/untrusted-meta.js';
import { readRetouchPins } from '../services/assistants-engine.js';

// Anciens identifiants des recettes par défaut, renommées depuis : les copies enregistrées
// (base locale, synchronisation Kaona ID) sont relues sous le nouvel identifiant.
// Clé : empreinte de l'ancien identifiant (voir legacy-id.js).
export const RENAMED_RECIPE_IDS = Object.freeze({
    'bb820f5c0e1bbadb': 'kaona-memoire-street',
    'a319b4cec78fe1cf': 'kaona-argentique-dore',
    '30bf01f7af5d1f00': 'kaona-noir-reportage',
});

/** Identifiant actuel d'une recette, sous quelque identifiant qu'elle ait été enregistrée. */
export function currentRecipeId(id) {
    if (typeof id !== 'string' || !id) return id;
    return RENAMED_RECIPE_IDS[legacyFingerprint(id)] || id;
}

export const DEFAULT_KAONA_RECIPES = [
    {
        id: 'kaona-memoire-street',
        name: 'Mémoire 35mm',
        category: 'kaona_id',
        lookID: 'memoire',
        intensity: 0.85,
        grain: 0.22,
        halation: 0.18,
        blackPoint: 0.05,
        temperature: 0.06,
        tint: 0.0,
        vignette: 0.16,
        bokeh: 0.0,
        lensCharacter: 0.12,
        updatedAt: 1761700000000,
        darkroom: {
            exposure: 0.1,
            contrast: 8,
            highlights: -18,
            shadows: 14,
            whites: 4,
            blacks: -6,
            clarity: 6,
            vibrance: 8,
            saturation: -4,
        },
    },
    {
        id: 'kaona-argentique-dore',
        name: 'Argentique Doré',
        category: 'kaona_id',
        lookID: 'argentique',
        intensity: 0.90,
        grain: 0.25,
        halation: 0.28,
        blackPoint: 0.08,
        temperature: 0.12,
        tint: 0.03,
        vignette: 0.14,
        bokeh: 0.0,
        lensCharacter: 0.15,
        updatedAt: 1761700100000,
        darkroom: {
            exposure: 0.15,
            contrast: -6,
            highlights: -24,
            shadows: 22,
            whites: 6,
            blacks: 8,
            vibrance: 12,
            saturation: -5,
        },
    },
    {
        id: 'kaona-noir-reportage',
        name: 'Noir Reportage 400',
        category: 'kaona_id',
        lookID: 'noir',
        intensity: 1.0,
        grain: 0.42,
        halation: 0.12,
        blackPoint: -0.06,
        temperature: 0.0,
        tint: 0.0,
        vignette: 0.24,
        bokeh: 0.0,
        lensCharacter: 0.18,
        updatedAt: 1761700200000,
        darkroom: {
            exposure: 0.0,
            contrast: 22,
            highlights: -10,
            shadows: -8,
            whites: 14,
            blacks: -12,
            clarity: 18,
            texture: 12,
        },
    },
    {
        id: 'kaona-graphite-cinema',
        name: 'Graphite Poussé',
        category: 'kaona_id',
        lookID: 'graphite',
        intensity: 1.0,
        grain: 0.35,
        halation: 0.20,
        blackPoint: 0.04,
        temperature: 0.0,
        tint: 0.0,
        vignette: 0.28,
        bokeh: 0.0,
        lensCharacter: 0.20,
        updatedAt: 1761700300000,
        darkroom: {
            contrast: 28,
            highlights: -15,
            shadows: -12,
            clarity: 15,
        },
    },
    {
        id: 'kaona-azur-tungsten',
        name: 'Azur Nocturne',
        category: 'kaona_id',
        lookID: 'azur',
        intensity: 0.88,
        grain: 0.28,
        halation: 0.52,
        blackPoint: -0.04,
        temperature: -0.14,
        tint: -0.04,
        vignette: 0.22,
        bokeh: 0.0,
        lensCharacter: 0.24,
        updatedAt: 1761700400000,
        darkroom: {
            exposure: -0.1,
            contrast: 12,
            highlights: -20,
            shadows: 10,
            dehaze: 10,
        },
    },
    {
        id: 'kaona-ambre-solaire',
        name: 'Ambre Crépuscule',
        category: 'kaona_id',
        lookID: 'ambre',
        intensity: 0.82,
        grain: 0.16,
        halation: 0.32,
        blackPoint: 0.06,
        temperature: 0.18,
        tint: 0.04,
        vignette: 0.12,
        bokeh: 0.0,
        lensCharacter: 0.08,
        updatedAt: 1761700500000,
        darkroom: {
            contrast: 6,
            highlights: -16,
            shadows: 18,
            vibrance: 14,
        },
    },
];

/**
 * Résumé sur une ligne identique à `Recipe.summary(lookName:)` dans `Recipe.swift`.
 */
export function recipeSummary(recipe) {
    const lookId = currentLookId(recipe.lookID);
    const lookObj = BUNDLED_LOOKS.find((l) => l.id === lookId);
    const lookName = lookObj ? lookObj.name : (lookId || 'Neutre');
    const parts = [lookName];
    if (lookId) parts.push(`${Math.round((recipe.intensity ?? 1) * 100)}%`);
    if ((recipe.grain || 0) > 0.005) parts.push(`grain ${Math.round(recipe.grain * 100)}`);
    if ((recipe.halation || 0) > 0.005) parts.push(`halation ${Math.round(recipe.halation * 100)}`);
    if ((recipe.lensCharacter || 0) > 0.005) parts.push(`lens ${Math.round(recipe.lensCharacter * 100)}`);
    if ((recipe.vignette || 0) > 0.005) parts.push(`vignette ${Math.round(recipe.vignette * 100)}`);
    if (Math.abs(recipe.blackPoint || 0) > 0.005) {
        const bp = Math.round(recipe.blackPoint * 100);
        parts.push(`point noir ${bp > 0 ? '+' + bp : bp}`);
    }
    if (Math.abs(recipe.temperature || 0) > 0.005) {
        const t = Math.round(recipe.temperature * 100);
        parts.push(`temp ${t > 0 ? '+' + t : t}`);
    }
    return parts.join(' · ');
}

/**
 * Convertit une Recipe (Kaona Lens / Kaona ID) en réglages complets de développement Darkroom,
 * sans écraser le recadrage (comme documenté dans Recipe.swift : "Framing is deliberately absent").
 */
export function recipeToDevelopSettings(recipe, existingCrop = null) {
    const base = defaultDevelopSettings();
    if (existingCrop) {
        base.crop = JSON.parse(JSON.stringify(existingCrop));
    }
    base.lookID = currentLookId(recipe.lookID) || null;
    base.intensity = recipe.intensity ?? 1.0;
    base.grain = recipe.grain ?? 0.0;
    base.halation = recipe.halation ?? 0.0;
    base.blackPoint = recipe.blackPoint ?? 0.0;
    base.temperature = recipe.temperature ?? 0.0;
    base.tint = recipe.tint ?? 0.0;
    base.vignette = recipe.vignette ?? 0.0;
    base.lensCharacter = recipe.lensCharacter ?? 0.0;

    const d = sanitizeDarkroomMeta(recipe.darkroom);
    if (d) {
        for (const k of [...DARKROOM_BOOLEAN_KEYS, ...DARKROOM_NUMERIC_KEYS]) {
            if (d[k] !== undefined) base[k] = d[k];
        }
        if (d.curves) base.curves = d.curves;
        if (d.hsl) base.hsl = d.hsl;
        for (const k of DARKROOM_GROUP_KEYS) {
            if (d[k]) base[k] = { ...base[k], ...d[k] };
        }
        if (d.pins) base.pins = d.pins;
    }
    return base;
}

// ── Assainissement du bloc `darkroom` d'une recette ─────────────────────
// Une recette peut venir de Kaona ID ou d'un fichier : on la ramène à des valeurs inertes et typées
// comme les réglages par défaut, sans perdre aucun champ légitime (courbes {x, y}, HSL {h, s, l},
// sous-réglages mêlant nombres, textes, booléens et listes).

const DARKROOM_BOOLEAN_KEYS = ['neutralRawBase', 'adaptiveBase'];
const DARKROOM_NUMERIC_KEYS = [
    'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'texture', 'clarity', 'dehaze',
    'vibrance', 'saturation', 'parametricShadows', 'parametricDarks', 'parametricLights',
    'parametricHighlights', 'parametricShadowSplit', 'parametricMidtoneSplit', 'parametricHighlightSplit',
    'halationThreshold', 'halationRadius', 'grainSize', 'grainRoughness',
    'sharpenAmount', 'sharpenRadius', 'sharpenMasking', 'luminanceNoise', 'colorNoise',
];
const DARKROOM_GROUP_KEYS = [
    'calibration', 'colorGrading', 'transform', 'softProof', 'localMask',
    'cinemaTone', 'subtractiveColor', 'ultraHdr', 'nightSky',
];
const MAX_CURVE_POINTS = 64;

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const finiteOrUndefined = (v) => {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Aligne chaque valeur sur le type de la valeur par défaut ; les clés inconnues restent, déjà inertes. */
function typedLike(defaults, incoming) {
    const out = {};
    for (const [k, v] of Object.entries(incoming)) {
        const def = isPlainObject(defaults) ? defaults[k] : undefined;
        let value = v;
        if (typeof def === 'number') value = finiteOrUndefined(v);
        else if (typeof def === 'boolean') value = typeof v === 'boolean' ? v : undefined;
        else if (typeof def === 'string') value = typeof v === 'string' ? v.slice(0, 256) : undefined;
        else if (Array.isArray(def)) value = Array.isArray(v) ? v : undefined;
        else if (isPlainObject(def)) value = isPlainObject(v) ? typedLike(def, v) : undefined;
        if (value !== undefined) out[k] = value;
    }
    return out;
}

/**
 * Renvoie une copie assainie et typée du bloc `darkroom` d'une recette, ou `undefined`.
 * Nombres finis, courbes en points {x, y} sur 0..255, HSL en {h, s, l}, aucun balisage dans les chaînes.
 */
export function sanitizeDarkroomMeta(raw) {
    if (!isPlainObject(raw)) return undefined;
    const d = sanitizeUntrustedLayerMeta(raw) || {};
    const defs = defaultDevelopSettings();
    const out = {};

    for (const k of DARKROOM_BOOLEAN_KEYS) {
        if (d[k] !== undefined) out[k] = Boolean(d[k]);
    }
    // Lu sur la donnée brute : l'assainissement générique remplace `Infinity` par 0,
    // alors qu'une valeur invalide doit laisser le réglage par défaut.
    for (const k of DARKROOM_NUMERIC_KEYS) {
        const n = finiteOrUndefined(raw[k]);
        if (n !== undefined) out[k] = n;
    }

    if (isPlainObject(d.curves)) {
        out.curves = {};
        for (const [channel, pts] of Object.entries(d.curves)) {
            if (!Array.isArray(pts)) continue;
            out.curves[channel] = pts
                .map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p))
                .filter(isPlainObject)
                .map((p) => ({ x: finiteOrUndefined(p.x), y: finiteOrUndefined(p.y) }))
                .filter((p) => p.x !== undefined && p.y !== undefined)
                .slice(0, MAX_CURVE_POINTS)
                .map((p) => ({ x: clamp(p.x, 0, 255), y: clamp(p.y, 0, 255) }));
        }
    }

    if (isPlainObject(d.hsl)) {
        out.hsl = {};
        for (const [band, hsl] of Object.entries(d.hsl)) {
            if (!isPlainObject(hsl)) continue;
            out.hsl[band] = {
                h: finiteOrUndefined(hsl.h) ?? 0,
                s: finiteOrUndefined(hsl.s) ?? 0,
                l: finiteOrUndefined(hsl.l) ?? 0,
            };
        }
    }

    for (const k of DARKROOM_GROUP_KEYS) {
        if (isPlainObject(d[k])) out[k] = typedLike(defs[k], d[k]);
    }
    // Épingles de retouche : relues aussi sous leur ancien nom de champ (recettes enregistrées avant le renommage).
    if (Array.isArray(d.pins) || readRetouchPins(d).length) out.pins = readRetouchPins(d).filter(isPlainObject);

    return out;
}

/**
 * Extrait une Recipe compatible `Recipe.swift` + extension `darkroom` depuis l'état de développement.
 */
export function developSettingsToRecipe(settings, { id, name, category = 'user', updatedAt = Date.now() } = {}) {
    return {
        id: id || (crypto.randomUUID ? crypto.randomUUID() : 'preset-' + Date.now()),
        name: name || 'Nouveau Preset',
        category,
        lookID: currentLookId(settings.lookID),
        intensity: Number(settings.intensity ?? 1.0),
        grain: Number(settings.grain ?? 0.0),
        halation: Number(settings.halation ?? 0.0),
        blackPoint: Number(settings.blackPoint ?? 0.0),
        temperature: Number(settings.temperature ?? 0.0),
        tint: Number(settings.tint ?? 0.0),
        vignette: Number(settings.vignette ?? 0.0),
        bokeh: 0.0,
        lensCharacter: Number(settings.lensCharacter ?? 0.0),
        adaptive: null,
        updatedAt,
        darkroom: {
            neutralRawBase: !!settings.neutralRawBase,
            adaptiveBase: !!settings.adaptiveBase,
            exposure: Number(settings.exposure || 0),
            contrast: Number(settings.contrast || 0),
            highlights: Number(settings.highlights || 0),
            shadows: Number(settings.shadows || 0),
            whites: Number(settings.whites || 0),
            blacks: Number(settings.blacks || 0),
            texture: Number(settings.texture || 0),
            clarity: Number(settings.clarity || 0),
            dehaze: Number(settings.dehaze || 0),
            vibrance: Number(settings.vibrance || 0),
            saturation: Number(settings.saturation || 0),
            parametricShadows: Number(settings.parametricShadows || 0),
            parametricDarks: Number(settings.parametricDarks || 0),
            parametricLights: Number(settings.parametricLights || 0),
            parametricHighlights: Number(settings.parametricHighlights || 0),
            parametricShadowSplit: Number(settings.parametricShadowSplit ?? 25),
            parametricMidtoneSplit: Number(settings.parametricMidtoneSplit ?? 50),
            parametricHighlightSplit: Number(settings.parametricHighlightSplit ?? 75),
            halationThreshold: Number(settings.halationThreshold ?? 0.62),
            halationRadius: Number(settings.halationRadius ?? 1.0),
            grainSize: Number(settings.grainSize ?? 1.0),
            grainRoughness: Number(settings.grainRoughness ?? 0.34),
            sharpenAmount: Number(settings.sharpenAmount || 0),
            sharpenRadius: Number(settings.sharpenRadius ?? 1.0),
            sharpenMasking: Number(settings.sharpenMasking ?? 20),
            luminanceNoise: Number(settings.luminanceNoise || 0),
            colorNoise: Number(settings.colorNoise || 0),
            curves: JSON.parse(JSON.stringify(settings.curves || {})),
            hsl: JSON.parse(JSON.stringify(settings.hsl || {})),
            calibration: JSON.parse(JSON.stringify(settings.calibration || {})),
            colorGrading: JSON.parse(JSON.stringify(settings.colorGrading || {})),
            transform: JSON.parse(JSON.stringify(settings.transform || {})),
            softProof: JSON.parse(JSON.stringify(settings.softProof || {})),
            localMask: JSON.parse(JSON.stringify(settings.localMask || {})),
            cinemaTone: JSON.parse(JSON.stringify(settings.cinemaTone || {})),
            subtractiveColor: JSON.parse(JSON.stringify(settings.subtractiveColor || {})),
            ultraHdr: JSON.parse(JSON.stringify(settings.ultraHdr || {})),
            nightSky: JSON.parse(JSON.stringify(settings.nightSky || {})),
            pins: JSON.parse(JSON.stringify(readRetouchPins(settings))),
        },
    };
}

/**
 * Convertit l'état de développement en instance `DevelopPreset` (pour export `.xmp` ou `.cube`).
 */
export function developSettingsToPreset(settings, name = 'Preset') {
    const numbers = {
        LumiereExposure: Number(settings.exposure || 0),
        Contrast2012: Number(settings.contrast || 0),
        Highlights2012: Number(settings.highlights || 0),
        Shadows2012: Number(settings.shadows || 0),
        Whites2012: Number(settings.whites || 0),
        Blacks2012: Number(settings.blacks || 0),
        Texture: Number(settings.texture || 0),
        Clarity2012: Number(settings.clarity || 0),
        Dehaze: Number(settings.dehaze || 0),
        Vibrance: Number(settings.vibrance || 0),
        Saturation: Number(settings.saturation || 0),
        Sharpness: Number(settings.sharpenAmount || 0),
        SharpenRadius: Number(settings.sharpenRadius ?? 1.0),
        SharpenEdgeMasking: Number(settings.sharpenMasking ?? 20),
        LuminanceSmoothing: Number(settings.luminanceNoise || 0),
        ColorNoiseReduction: Number(settings.colorNoise || 0),
        ParametricShadows: Number(settings.parametricShadows || 0),
        ParametricDarks: Number(settings.parametricDarks || 0),
        ParametricLights: Number(settings.parametricLights || 0),
        ParametricHighlights: Number(settings.parametricHighlights || 0),
        ParametricShadowSplit: Number(settings.parametricShadowSplit ?? 25),
        ParametricMidtoneSplit: Number(settings.parametricMidtoneSplit ?? 50),
        ParametricHighlightSplit: Number(settings.parametricHighlightSplit ?? 75),
    };

    if (settings.hsl) {
        for (const [band, vals] of Object.entries(settings.hsl)) {
            if (vals.h) numbers[`HueAdjustment${band}`] = Number(vals.h);
            if (vals.s) numbers[`SaturationAdjustment${band}`] = Number(vals.s);
            if (vals.l) numbers[`LuminanceAdjustment${band}`] = Number(vals.l);
        }
    }

    if (settings.calibration) {
        const c = settings.calibration;
        if (c.shadowTint) numbers.ShadowTint = Number(c.shadowTint);
        if (c.redHue) numbers.RedHue = Number(c.redHue);
        if (c.redSat) numbers.RedSaturation = Number(c.redSat);
        if (c.greenHue) numbers.GreenHue = Number(c.greenHue);
        if (c.greenSat) numbers.GreenSaturation = Number(c.greenSat);
        if (c.blueHue) numbers.BlueHue = Number(c.blueHue);
        if (c.blueSat) numbers.BlueSaturation = Number(c.blueSat);
        if (c.calibR !== undefined && c.calibR !== 1) numbers.LumiereCalibR = Number(c.calibR);
        if (c.calibG !== undefined && c.calibG !== 1) numbers.LumiereCalibG = Number(c.calibG);
        if (c.calibB !== undefined && c.calibB !== 1) numbers.LumiereCalibB = Number(c.calibB);
    }

    if (settings.colorGrading) {
        const cg = settings.colorGrading;
        if (cg.shadowSat) {
            numbers.SplitToningShadowHue = Number(cg.shadowHue ?? 215);
            numbers.SplitToningShadowSaturation = Number(cg.shadowSat);
        }
        if (cg.midtoneSat) {
            numbers.ColorGradeMidtoneHue = Number(cg.midtoneHue ?? 35);
            numbers.ColorGradeMidtoneSat = Number(cg.midtoneSat);
        }
        if (cg.highlightSat) {
            numbers.SplitToningHighlightHue = Number(cg.highlightHue ?? 42);
            numbers.SplitToningHighlightSaturation = Number(cg.highlightSat);
        }
        if (cg.balance) {
            numbers.SplitToningBalance = Number(cg.balance);
        }
        if (cg.blending !== undefined && cg.blending !== 50) {
            numbers.ColorGradeBlending = Number(cg.blending);
        }
    }

    if (settings.transform) {
        const tr = settings.transform;
        if (tr.vertical) numbers.PerspectiveVertical = Number(tr.vertical);
        if (tr.horizontal) numbers.PerspectiveHorizontal = Number(tr.horizontal);
        if (tr.aspect) numbers.PerspectiveAspect = Number(tr.aspect);
        if (tr.lensDistortion) numbers.LensManualDistortionAmount = Number(tr.lensDistortion);
        if (tr.chromaticAberration) numbers.DefringePurpleAmount = Number(tr.chromaticAberration);
    }

    return new DevelopPreset({
        name,
        numbers,
        curves: settings.curves || {},
    });
}

/**
 * Convertit un `DevelopPreset` importé depuis un fichier `.xmp` en réglages Darkroom.
 */
export function presetToDevelopSettings(preset) {
    const s = defaultDevelopSettings();
    if (!preset.isCurrent) {
        const cal = preset.calibration();
        s.calibration.calibR = cal.LumiereCalibR;
        s.calibration.calibG = cal.LumiereCalibG;
        s.calibration.calibB = cal.LumiereCalibB;
    } else {
        s.calibration.calibR = preset.numbers.LumiereCalibR ?? 1.0;
        s.calibration.calibG = preset.numbers.LumiereCalibG ?? 1.0;
        s.calibration.calibB = preset.numbers.LumiereCalibB ?? 1.0;
    }

    s.lookID = currentLookId(preset.strings?.LumiereLookID) || 'naturel';
    s.intensity = preset.numbers.LumiereLookIntensity ?? 1.0;
    s.exposure = preset.value('LumiereExposure');
    s.contrast = preset.value('Contrast2012');
    s.highlights = preset.value('Highlights2012');
    s.shadows = preset.value('Shadows2012');
    s.whites = preset.value('Whites2012');
    s.blacks = preset.value('Blacks2012');
    s.texture = preset.value('Texture');
    s.clarity = preset.value('Clarity2012');
    s.dehaze = preset.value('Dehaze');
    s.vibrance = preset.value('Vibrance');
    s.saturation = preset.value('Saturation');
    s.sharpenAmount = preset.value('Sharpness');
    s.sharpenRadius = preset.numbers.SharpenRadius ?? 1.0;
    s.sharpenMasking = preset.numbers.SharpenEdgeMasking ?? 20;
    s.luminanceNoise = preset.value('LuminanceSmoothing');
    s.colorNoise = preset.value('ColorNoiseReduction');

    s.parametricShadows = preset.value('ParametricShadows');
    s.parametricDarks = preset.value('ParametricDarks');
    s.parametricLights = preset.value('ParametricLights');
    s.parametricHighlights = preset.value('ParametricHighlights');
    s.parametricShadowSplit = preset.numbers.ParametricShadowSplit ?? 25;
    s.parametricMidtoneSplit = preset.numbers.ParametricMidtoneSplit ?? 50;
    s.parametricHighlightSplit = preset.numbers.ParametricHighlightSplit ?? 75;

    for (const ch of ['Master', 'Red', 'Green', 'Blue']) {
        s.curves[ch] = preset.curves[ch] ? JSON.parse(JSON.stringify(preset.curves[ch])) : JSON.parse(JSON.stringify(STRAIGHT_CURVE));
    }

    for (const band of Object.keys(s.hsl)) {
        s.hsl[band] = {
            h: preset.value(`HueAdjustment${band}`),
            s: preset.value(`SaturationAdjustment${band}`),
            l: preset.value(`LuminanceAdjustment${band}`),
        };
    }

    s.calibration.shadowTint = preset.value('ShadowTint');
    s.calibration.redHue = preset.value('RedHue');
    s.calibration.redSat = preset.value('RedSaturation');
    s.calibration.greenHue = preset.value('GreenHue');
    s.calibration.greenSat = preset.value('GreenSaturation');
    s.calibration.blueHue = preset.value('BlueHue');
    s.calibration.blueSat = preset.value('BlueSaturation');

    s.colorGrading = {
        shadowHue: preset.numbers.SplitToningShadowHue ?? 215,
        shadowSat: preset.value('SplitToningShadowSaturation'),
        midtoneHue: preset.numbers.ColorGradeMidtoneHue ?? 35,
        midtoneSat: preset.value('ColorGradeMidtoneSat'),
        highlightHue: preset.numbers.SplitToningHighlightHue ?? 42,
        highlightSat: preset.value('SplitToningHighlightSaturation'),
        balance: preset.value('SplitToningBalance'),
        blending: preset.numbers.ColorGradeBlending ?? 50,
    };

    s.transform = {
        vertical: preset.value('PerspectiveVertical'),
        horizontal: preset.value('PerspectiveHorizontal'),
        aspect: preset.value('PerspectiveAspect'),
        lensDistortion: preset.value('LensManualDistortionAmount'),
        chromaticAberration: preset.value('DefringePurpleAmount'),
    };

    s.grain = Math.min(1, Math.max(0, preset.value('GrainAmount') / 100));
    s.vignette = Math.min(1, Math.max(0, -preset.value('PostCropVignetteAmount') / 100));
    s.halation = preset.numbers.LumiereHalation ?? 0;
    s.halationThreshold = preset.numbers.LumiereHalationThreshold ?? 0.62;
    s.halationRadius = preset.numbers.LumiereHalationRadius ?? 1.0;
    s.blackPoint = preset.numbers.LumiereBlackPoint ?? 0;
    s.temperature = preset.numbers.LumiereTemperature ?? 0;
    s.tint = preset.numbers.LumiereTint ?? 0;
    s.lensCharacter = preset.numbers.LumiereLensCharacter ?? 0;

    return s;
}
