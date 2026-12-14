// Recettes Visuelles Signature (1-clic), Presets Utilisateur & Masques de zone
// pour Kaona Create (/visuals Web & Application Windows).

import { EFFECT_BY_TYPE, canonicalEffectType, newEffect } from './effects';
import { legacyFingerprint } from '../../../../src/render/legacy-id.js';

const USER_RECIPES_KEY = 'kaona-create:user-visual-recipes-v1';

export const ZONE_MASK_SHAPES = [
    { id: 'off', label: 'Aucun masque (Image entière)', icon: '▢' },
    { id: 'ellipse', label: 'Radial / Ellipse (Vignette & Spot)', icon: '◯' },
    { id: 'linear', label: 'Dégradé Linéaire (Plan orientable)', icon: '▤' },
    { id: 'band', label: 'Bande / Horizon (Tilt-Shift)', icon: '═' },
    { id: 'luma', label: 'Masque de Luminance (Hautes Lumières / Ombres)', icon: '◐' },
];

export function normalizeZoneMask(mask) {
    const m = mask && typeof mask === 'object' ? mask : {};
    const shape = ZONE_MASK_SHAPES.some((s) => s.id === m.shape) ? m.shape : 'off';
    return {
        enabled: shape !== 'off' && m.enabled !== false,
        shape,
        x: Math.max(-1, Math.min(1, Number(m.x ?? 0) || 0)),
        y: Math.max(-1, Math.min(1, Number(m.y ?? 0) || 0)),
        radiusX: Math.max(0.05, Math.min(2, Number(m.radiusX ?? 0.65) || 0.65)),
        radiusY: Math.max(0.05, Math.min(2, Number(m.radiusY ?? 0.65) || 0.65)),
        feather: Math.max(0.01, Math.min(1.5, Number(m.feather ?? 0.35) || 0.35)),
        angle: Math.max(-180, Math.min(180, Number(m.angle ?? 0) || 0)),
        invert: Boolean(m.invert),
        lumaMin: Math.max(0, Math.min(1, Number(m.lumaMin ?? 0.5))),
        lumaMax: Math.max(0, Math.min(1, Number(m.lumaMax ?? 1.0))),
    };
}

export const VISUAL_SIGNATURE_RECIPES = [
    {
        id: 'analog-vhs-tape',
        name: '+ Analog VHS Tape',
        shortLabel: '+ Analog VHS Tape',
        badge: 'TAPE · ANALOG',
        accent: '#f472b6',
        description: 'Étalonnage tungstène + bande magnétique VHS/Film + halation pellicule + grain organique.',
        effects: [
            { type: 'colorWheels', mix: 0.85, params: { lookPreset: 6, temperature: -0.1, saturation: 1.12, contrast: 1.08 } },
            { type: 'film', mix: 0.65, params: {} },
            { type: 'scanlines', mix: 0.45, params: {} },
            { type: 'halation', mix: 0.55, params: { threshold: 0.62, radius: 46, intensity: 1.85 } },
            { type: 'grain', mix: 0.45, params: { amount: 0.11, size: 1.4, color: 0.25 } },
        ],
    },
    {
        id: 'tungsten-halation',
        name: '+ Halation tungstène',
        shortLabel: '+ Tungstène',
        badge: 'FILM · 35MM',
        accent: '#fb923c',
        description: 'Look pellicule tungstène 800T, frange rouge d’halation sur les hautes lumières, bloom doux & vignettage optique.',
        effects: [
            { type: 'colorWheels', mix: 0.92, params: { lookPreset: 2, contrast: 1.1, saturation: 1.08, temperature: -0.12 } },
            { type: 'halation', mix: 0.78, params: { threshold: 0.58, radius: 54, intensity: 2.2 } },
            { type: 'bloom', mix: 0.52, params: { threshold: 0.65, radius: 68, intensity: 1.05 } },
            { type: 'vignette', mix: 0.7, params: { amount: 0.42, softness: 0.65 } },
        ],
    },
    {
        id: 'french-touch-crt',
        name: '+ French Touch CRT Club',
        shortLabel: '+ French Touch CRT',
        badge: 'CLUB · CRT',
        accent: '#38bdf8',
        description: 'Écran cathodique bombé à masque phosphore, aberration chromatique audio-réactive & bloom néon.',
        effects: [
            { type: 'crt', mix: 0.75, params: { curve: 0.16, mask: 0.42, scan: 0.35 } },
            {
                type: 'chroma',
                mix: 0.8,
                params: { amount: 0.014, angle: 0 },
                audioMods: [{ id: 'smod-crt-bass', band: 'bass', target: 'amount', amount: 0.55, threshold: 0.12, ceiling: 0.9, mode: 'pulse' }],
            },
            { type: 'bloom', mix: 0.68, params: { threshold: 0.52, radius: 72, intensity: 1.35 } },
        ],
    },
    {
        id: 'liquid-datamosh',
        name: '+ Liquid Optical Datamosh',
        shortLabel: '+ Liquid Datamosh',
        badge: 'MOTION · MOSH',
        accent: '#a855f7',
        description: 'Compression de vecteurs P-frame Datamosh combinée au flux optique liquide Lucas-Kanade réagissant aux basses.',
        effects: [
            {
                type: 'datamosh',
                mix: 0.72,
                params: { blockSize: 20, amount: 0.65, hold: 0.9, chromaDrift: 0.36 },
                audioMods: [{ id: 'smod-mosh-sub', band: 'sub', target: 'amount', amount: 0.65, threshold: 0.15, ceiling: 0.92, mode: 'pulse' }],
            },
            { type: 'opticalSmear', mix: 0.65, params: { flow: 0.64, persistence: 0.88, curl: 0.42, mode: 2 } },
        ],
    },
    {
        id: 'ethereal-fluid-dust',
        name: '+ Ethereal Fluid & Dust',
        shortLabel: '+ Fluid & Dust',
        badge: 'PARTICLES · 4K',
        accent: '#34d399',
        description: 'Poussières d’objectif 3D & fluide Curl Noise suspendus dans des rayons crépusculaires God Rays.',
        effects: [
            {
                type: 'fluidDust',
                mix: 0.85,
                params: { mode: 2, density: 1.25, size: 1.15, turbulence: 0.95, audioReact: 0.7 },
            },
            { type: 'godrays', mix: 0.58, params: { length: 0.55, intensity: 1.6, threshold: 0.55 } },
            { type: 'colorWheels', mix: 0.8, params: { lookPreset: 1, contrast: 1.06, saturation: 1.05 } },
        ],
    },
    {
        id: 'club-stage-vj',
        name: '+ Scène club VJ',
        shortLabel: '+ Scène club',
        badge: 'VJ · CLUB',
        accent: '#ec4899',
        description: 'Découpe rythmique en tranches glissantes + déplacement Luma/RGB + palette néon vive audio-réactive.',
        effects: [
            { type: 'sliceShift', mix: 0.72, params: { slices: 14, amount: 0.09, rgbSplit: 0.35, audioReact: 0.85 } },
            { type: 'displacePro', mix: 0.55, params: { amountX: 0.05, amountY: 0.04, rgbSplit: 0.3, audioReact: 0.55 } },
            { type: 'vividPalette', mix: 0.58, params: { paletteMix: 0.65, contrast: 1.18, mirrorQuad: 0 } },
            { type: 'bloom', mix: 0.55, params: { threshold: 0.56, radius: 64, intensity: 1.2 } },
        ],
    },
    {
        id: 'neon-tunnel-fest',
        name: '+ Tunnel néon & secousses',
        shortLabel: '+ Tunnel néon',
        badge: 'NEON · 3D',
        accent: '#06b6d4',
        description: 'Tunnel 3D infini combiné au Camera Shake à flou d’obturateur et halation club.',
        effects: [
            { type: 'tunnel3d', mix: 0.78, params: { speed: 1, twist: 0.75, repeats: 2, fog: 0.58 } },
            { type: 'cameraShakePro', mix: 0.75, params: { motionScale: 0.5, speedScale: 1.1, rollAmp: 1.6, shutterBlur: 0.5, autoZoom: 1.08, audioReact: 0.55 } },
            { type: 'halation', mix: 0.5, params: { threshold: 0.6, radius: 48, intensity: 1.65 } },
        ],
    },
    {
        id: 'cinema-diffusion-halation',
        name: '+ Cinéma voile de diffusion & lueur profonde',
        shortLabel: '+ Voile & Lueur',
        badge: 'CINEMA · VEIL',
        accent: '#fbbf24',
        description: 'Filtre optique de diffusion noire 1/4 à 7 octaves + halation pellicule rouge/ambre + lueur profonde soyeuse en loi inverse-carré.',
        effects: [
            { type: 'diffusionVeil', mix: 0.88, params: { grade: 1, threshold: 0.40, spread: 0.80, halation: 0.72, blackProtect: 0.70, velvet: 0.42 } },
            { type: 'deepglow', mix: 0.42, params: { threshold: 0.52, spread: 0.78, intensity: 1.35, saturation: 1.18 } },
            { type: 'colorWheels', mix: 0.78, params: { lookPreset: 2, contrast: 1.06, saturation: 1.06, temperature: 0.08 } },
        ],
    },
    {
        id: 'crt-tube-90s-warm',
        name: '+ Tube cathodique 90s & VHS chaleureux',
        shortLabel: '+ Tube 90s & VHS',
        badge: 'CRT · 90S WARM',
        accent: '#f97316',
        description: 'Moniteur cathodique de studio à grille d’ouverture RVB + magnétoscope VHS/Hi8 chaleureux à signal YIQ authentique.',
        effects: [
            { type: 'vhsComposite', mix: 0.72, params: { chromaBleed: 0.010, lumaSoft: 0.48, tapeWarmth: 0.52, headSwitch: 0.36, flutter: 0.0014, grain: 0.12 } },
            { type: 'crtTube', mix: 0.82, params: { grille: 0.46, scanlines: 0.40, tvLines: 540, bloom: 0.58, warmth: 0.45, curve: 0.05 } },
        ],
    },
    {
        id: 'liquid-chrome-prism',
        name: '+ Liquid Chrome & Prisme',
        shortLabel: '+ Liquid Chrome',
        badge: 'METAL · PRISM',
        accent: '#c084fc',
        description: 'Métal liquide poli à reflets studio + facettes réfractives Fragment/Prisme + voile de diffusion doux.',
        effects: [
            { type: 'brokenGlass', mix: 0.48, params: { shards: 9, refract: 0.065, tilt: 12, prism: 0.45, bevel: 0.28, drift: 0.25 } },
            { type: 'liquidChrome', mix: 0.78, params: { finish: 0, smoothness: 11, relief: 2.2, specular: 1.2, lightSpin: 0.45, blendOrig: 0.22 } },
            { type: 'diffusionVeil', mix: 0.65, params: { grade: 1, threshold: 0.44, spread: 0.76, halation: 0.48, blackProtect: 0.65 } },
        ],
    },
];

/**
 * Ajoute tous les effets d'une Recette Visuelle Signature à la pile `existingEffects`.
 */
// Recettes signature renommées. Les effets déjà ajoutés par une recette gardent son id dans leur
// étiquette `recipeId` (« <id>-xxxx ») : relue sous le nouvel id et le nouveau nom.
// Clé : empreinte de l'ancien id (voir src/render/legacy-id.js).
export const RENAMED_VISUAL_RECIPES = Object.freeze({
    'ae441d565587696f': 'cinema-diffusion-halation',
    '6808d1762e5697a0': 'crt-tube-90s-warm',
    'dd351a718362ed95': 'club-stage-vj',
    '39cbce3dc4ba29d8': 'neon-tunnel-fest',
    '41bc449f173f9c3f': 'analog-vhs-tape',
});

/** Le nouvel id d'une recette signature renommée, ou null. */
function renamedVisualRecipe(recipeId) {
    if (typeof recipeId !== 'string' || !recipeId || VISUAL_SIGNATURE_RECIPES.some((r) => r.id === recipeId)) return null;
    const fp = legacyFingerprint(recipeId);
    return Object.prototype.hasOwnProperty.call(RENAMED_VISUAL_RECIPES, fp) ? RENAMED_VISUAL_RECIPES[fp] : null;
}

/** L'id actuel d'une recette signature, ancien ou non. */
export function canonicalVisualRecipeId(recipeId) {
    return renamedVisualRecipe(recipeId) || recipeId;
}

/**
 * Un effet enregistré (projet, brouillon, recette personnelle) ramené aux noms actuels :
 * type d'effet renommé et étiquette d'une recette signature renommée. Rendu tel quel sinon.
 */
export function upgradeSavedEffect(fx) {
    if (!fx || typeof fx !== 'object') return fx;
    let out = fx;
    const type = canonicalEffectType(fx.type);
    if (type !== fx.type) out = { ...out, type };
    const tag = typeof fx.recipeId === 'string' ? fx.recipeId.match(/^(.*)-([a-z0-9]{1,6})$/) : null;
    const nextId = tag ? renamedVisualRecipe(tag[1]) : null;
    if (nextId) {
        const recipe = VISUAL_SIGNATURE_RECIPES.find((r) => r.id === nextId);
        out = { ...out, recipeId: `${nextId}-${tag[2]}`, ...(recipe ? { recipeName: recipe.name.replace(/^\+\s*/, '') } : {}) };
    }
    return out;
}

export function appendVisualSignatureRecipe(existingEffects = [], recipeId) {
    const id = canonicalVisualRecipeId(recipeId);
    const recipe = VISUAL_SIGNATURE_RECIPES.find((r) => r.id === id);
    if (!recipe) return existingEffects;
    const tag = `${recipe.id}-${Math.random().toString(36).slice(2, 6)}`;
    const added = recipe.effects
        .map((item) => {
            if (!EFFECT_BY_TYPE[item.type]) return null;
            const fx = newEffect(item.type, true);
            return {
                ...fx,
                mix: item.mix ?? fx.mix,
                params: { ...fx.params, ...(item.params || {}) },
                ...(item.audioMods ? { audioMods: item.audioMods, audioMod: item.audioMods[0] } : {}),
                ...(item.mask ? { mask: normalizeZoneMask(item.mask) } : {}),
                recipeId: tag,
                recipeName: recipe.name.replace(/^\+\s*/, ''),
                recipeColor: recipe.accent,
            };
        })
        .filter(Boolean);
    return [...(Array.isArray(existingEffects) ? existingEffects : []), ...added];
}

/**
 * Lit les recettes visuelles personnalisées enregistrées par l'utilisateur.
 */
export function getUserVisualRecipes() {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(USER_RECIPES_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
            ? parsed.map((r) => (r && Array.isArray(r.effects) ? { ...r, effects: r.effects.map(upgradeSavedEffect) } : r))
            : [];
    } catch {
        return [];
    }
}

/**
 * Sauvegarde la pile d'effets actuelle comme Recette Visuelle Utilisateur réutilisable en 1 clic.
 */
export function saveUserVisualRecipe(name, effects = []) {
    const cleanName = String(name || '').trim().slice(0, 48) || 'Mon Preset Visuel';
    const validEffects = (Array.isArray(effects) ? effects : [])
        .filter((fx) => fx && EFFECT_BY_TYPE[fx.type])
        .map((fx) => ({
            type: fx.type,
            enabled: fx.enabled !== false,
            mix: fx.mix ?? 1,
            period: fx.period,
            params: { ...(fx.params || {}) },
            ...(fx.lutData ? { lutData: fx.lutData } : {}),
            ...(fx.keyframes ? { keyframes: fx.keyframes } : {}),
            ...(fx.mask?.enabled ? { mask: normalizeZoneMask(fx.mask) } : {}),
            ...(Array.isArray(fx.audioMods) && fx.audioMods.length ? { audioMods: fx.audioMods } : {}),
        }));
    if (!validEffects.length) return getUserVisualRecipes();

    const entry = {
        id: `urecipe-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        name: cleanName,
        label: cleanName,
        createdAt: new Date().toISOString(),
        effects: validEffects,
    };
    const next = [entry, ...getUserVisualRecipes()].slice(0, 24);
    if (typeof window !== 'undefined') {
        try {
            window.localStorage.setItem(USER_RECIPES_KEY, JSON.stringify(next));
        } catch {
            // Ignore quota errors
        }
    }
    return next;
}

export function deleteUserVisualRecipe(recipeId) {
    const next = getUserVisualRecipes().filter((r) => r.id !== recipeId);
    if (typeof window !== 'undefined') {
        try {
            window.localStorage.setItem(USER_RECIPES_KEY, JSON.stringify(next));
        } catch {
            // Ignore
        }
    }
    return next;
}

export function appendUserVisualRecipe(existingEffects = [], userRecipe) {
    if (!userRecipe || !Array.isArray(userRecipe.effects)) return existingEffects;
    const tag = `${userRecipe.id}-${Math.random().toString(36).slice(2, 6)}`;
    const added = userRecipe.effects
        .map((item) => {
            if (!EFFECT_BY_TYPE[item.type]) return null;
            const fx = newEffect(item.type, item.enabled !== false);
            return {
                ...fx,
                mix: item.mix ?? fx.mix,
                period: item.period ?? fx.period,
                params: { ...fx.params, ...(item.params || {}) },
                ...(item.lutData ? { lutData: item.lutData } : {}),
                ...(item.keyframes ? { keyframes: item.keyframes } : {}),
                ...(item.mask ? { mask: normalizeZoneMask(item.mask) } : {}),
                ...(item.audioMods ? { audioMods: item.audioMods, audioMod: item.audioMods[0] } : {}),
                recipeId: tag,
                recipeName: userRecipe.name,
                recipeColor: '#bdabe8',
            };
        })
        .filter(Boolean);
    return [...(Array.isArray(existingEffects) ? existingEffects : []), ...added];
}

/**
 * Calcule l'histogramme 64 bins (R, G, B, Luma) et les statistiques d'exposition
 * à partir d'un buffer RGBA8 issu de `engine.sampleScopePixels()`.
 */
export function computeScopeMetrics(pixelFrameOrBytes, cols = 64, rows = 36) {
    const bins = 64;
    const histR = new Uint16Array(bins);
    const histG = new Uint16Array(bins);
    const histB = new Uint16Array(bins);
    const histY = new Uint16Array(bins);
    const data = pixelFrameOrBytes instanceof Uint8Array
        ? pixelFrameOrBytes
        : pixelFrameOrBytes?.data;
    const w = pixelFrameOrBytes?.w || pixelFrameOrBytes?.width || cols;
    const h = pixelFrameOrBytes?.h || pixelFrameOrBytes?.height || rows;
    if (!data || !data.length) {
        return {
            bins,
            cols: w,
            rows: h,
            histR,
            histG,
            histB,
            histY,
            maxBin: 1,
            avgY: 0,
            avgLuma: 0,
            clipLowPct: 0,
            clipHighPct: 0,
        };
    }
    const totalPixels = Math.max(1, data.length >> 2);
    let sumY = 0;
    let clipLow = 0;
    let clipHigh = 0;

    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
        sumY += y;
        if (y <= 3) clipLow++;
        if (r >= 252 || g >= 252 || b >= 252) clipHigh++;
        histR[r >> 2]++;
        histG[g >> 2]++;
        histB[b >> 2]++;
        histY[Math.min(63, y >> 2)]++;
    }

    let maxBin = 1;
    for (let b = 1; b < bins - 1; b++) {
        if (histR[b] > maxBin) maxBin = histR[b];
        if (histG[b] > maxBin) maxBin = histG[b];
        if (histB[b] > maxBin) maxBin = histB[b];
        if (histY[b] > maxBin) maxBin = histY[b];
    }

    const avgLuma = sumY / (totalPixels * 255);
    return {
        bins,
        cols: w,
        rows: h,
        histR,
        histG,
        histB,
        histY,
        maxBin,
        avgY: Math.round(avgLuma * 100),
        avgLuma: Number(avgLuma.toFixed(4)),
        clipLowPct: Number(((clipLow / totalPixels) * 100).toFixed(1)),
        clipHighPct: Number(((clipHigh / totalPixels) * 100).toFixed(1)),
    };
}
