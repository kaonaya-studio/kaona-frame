// =============================================================================
// effectThumbnails.js — Chantier #6 (Kaona Create v1.9)
// 1. Générateur d'aperçus visuels WebGL2 réels (112×68) pour les 80 shaders GPU :
//    rend chaque effet sur une mire cinématographique haute lisibilité (ou sur
//    l'image actuelle du canevas de l'utilisateur !) par tranches asynchrones
//    non-bloquantes (~1.5 ms/frame, compatible PC modestes).
// 2. Favoris d'effets ★ (`kaona:favEffects:v1`) & Presets Visuels Utilisateur
//    personnalisés (`kaona:userRecipes:v1`) + Presse-papiers d'effets.
// =============================================================================

import { createEngine } from './engine';
import { EFFECT_BY_TYPE, EFFECT_TYPES, canonicalEffectType, newEffect } from './effects';

const THUMB_W = 116;
const THUMB_H = 70;
const FAV_FX_KEY = 'kaona:favEffects:v1';
const USER_RECIPES_KEY = 'kaona:userRecipes:v1';

const thumbCache = new Map(); // `${sourceVersion}:${fxType}` -> dataURL
let sourceVersion = 0;
let customReferenceCanvas = null;

let sharedCanvas = null;
let sharedEngine = null;
let defaultRefCanvas = null;
let queuePending = new Set();
let queueListeners = new Set();
let rafScheduled = false;

/**
 * Construit une mire studio riche (portrait silhouette + soleil spéculaire + grille
 * néon + mire typographique) afin que les déformations, glows, voile de diffusion, CRT,
 * flous et étalonnages ressortent immédiatement à l'œil nu en 116×70.
 */
function getDefaultReferenceCanvas() {
    if (defaultRefCanvas) return defaultRefCanvas;
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = THUMB_W * 2;
    c.height = THUMB_H * 2;
    c._kaonaStillCanvas = true;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const w = c.width;
    const h = c.height;

    // 1. Twilight cinema sky gradient
    const sky = ctx.createLinearGradient(0, 0, w, h);
    sky.addColorStop(0, '#0d0822');
    sky.addColorStop(0.45, '#3b1c63');
    sky.addColorStop(0.78, '#c2416d');
    sky.addColorStop(1, '#f59e0b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // 2. Perspective floor & vertical grid lines (makes warps/CRT/pixel-sort unmistakable)
    ctx.strokeStyle = 'rgba(189, 171, 232, 0.36)';
    ctx.lineWidth = 1.5;
    for (let x = 16; x < w; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
    }
    for (let y = 16; y < h; y += 20) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
    }

    // 3. Bright specular sun / highlight orb (triggers Halation, diffusion veil, wide glow, Bokeh)
    const sunX = w * 0.70;
    const sunY = h * 0.36;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 34);
    sunGlow.addColorStop(0, '#ffffff');
    sunGlow.addColorStop(0.35, '#fde68a');
    sunGlow.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
    ctx.fill();

    // 4. Cyan neon ring & warm subject silhouette
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(w * 0.34, h * 0.50, 26, 0, Math.PI * 2);
    ctx.stroke();

    // Subject head/shoulders silhouette
    ctx.fillStyle = '#120a24';
    ctx.beginPath();
    ctx.arc(w * 0.34, h * 0.44, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.34, h * 0.78, 25, 20, 0, Math.PI, 0, false);
    ctx.fill();

    // High-contrast crisp white rim badge for edge/chromatic/blur inspection
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 18px Inter, system-ui, sans-serif';
    ctx.fillText('FX', w - 36, h - 12);

    defaultRefCanvas = c;
    return c;
}

/**
 * Permet d'utiliser une capture du canevas actuel de l'utilisateur comme source
 * d'aperçu pour les 80 vignettes d'effets (ou `null` pour revenir à la mire Studio).
 */
export function setEffectPreviewSourceFromCanvas(stageCanvas = null) {
    if (!stageCanvas || !stageCanvas.width || !stageCanvas.height || typeof document === 'undefined') {
        customReferenceCanvas = null;
        sourceVersion++;
        return;
    }
    const c = document.createElement('canvas');
    c.width = THUMB_W * 2;
    c.height = THUMB_H * 2;
    c._kaonaStillCanvas = true;
    const ctx = c.getContext('2d');
    if (ctx) {
        ctx.drawImage(stageCanvas, 0, 0, c.width, c.height);
        customReferenceCanvas = c;
        sourceVersion++;
    }
}

export function hasCustomEffectPreviewSource() {
    return Boolean(customReferenceCanvas);
}

function ensureSharedEngine() {
    if (sharedEngine && sharedCanvas) return sharedEngine;
    if (typeof document === 'undefined') return null;
    sharedCanvas = document.createElement('canvas');
    sharedCanvas.width = THUMB_W;
    sharedCanvas.height = THUMB_H;
    sharedEngine = createEngine(sharedCanvas, { halfFloat: false, alpha: false });
    if (!sharedEngine) return null;
    sharedEngine.setSize(THUMB_W, THUMB_H);
    return sharedEngine;
}

function buildDemoEffectInstance(type) {
    const fx = newEffect(type, true);
    const def = EFFECT_BY_TYPE[type];
    if (!def) return fx;
    fx.mix = 1;
    // Boost subtle zero-default effects slightly so thumbnail clearly communicates their look
    for (const p of def.params || []) {
        if (p.options || p.color) continue;
        const cur = Number(fx.params[p.key] ?? p.value ?? 0);
        const span = (p.max ?? 1) - (p.min ?? 0);
        if (Math.abs(cur) < 1e-4 && p.min === 0 && span > 0) {
            fx.params[p.key] = Number((p.min + span * 0.42).toFixed(3));
        }
    }
    if (type === 'lut3d') {
        // Inject synthetic Teal & Orange 16³ 3D LUT for visual preview
        const N = 16;
        const bytes = new Uint8Array(N * N * N * 4);
        let ptr = 0;
        for (let b = 0; b < N; b++) {
            for (let g = 0; g < N; g++) {
                for (let r = 0; r < N; r++) {
                    const rf = r / (N - 1);
                    const gf = g / (N - 1);
                    const bf = b / (N - 1);
                    const lum = 0.299 * rf + 0.587 * gf + 0.114 * bf;
                    const tr = Math.min(1, Math.max(0, rf * 1.12 + lum * 0.08 - bf * 0.1));
                    const tg = Math.min(1, Math.max(0, gf * 0.98 + 0.02));
                    const tb = Math.min(1, Math.max(0, bf * 0.85 + (1 - lum) * 0.22));
                    bytes[ptr++] = Math.round(tr * 255);
                    bytes[ptr++] = Math.round(tg * 255);
                    bytes[ptr++] = Math.round(tb * 255);
                    bytes[ptr++] = 255;
                }
            }
        }
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        fx.lutData = { title: 'Teal & Orange Preview', size: 16, dataB64: typeof btoa === 'function' ? btoa(bin) : '' };
    }
    return fx;
}

function renderSingleEffectThumb(type) {
    const cacheKey = `${sourceVersion}:${type}`;
    if (thumbCache.has(cacheKey)) return thumbCache.get(cacheKey);

    const engine = ensureSharedEngine();
    const refImg = customReferenceCanvas || getDefaultReferenceCanvas();
    if (!engine || !refImg) return null;

    const def = EFFECT_BY_TYPE[type];
    if (!def) return null;

    const fx = buildDemoEffectInstance(type);
    const sources = new Map([['thumb-src', refImg]]);
    const baseLayer = {
        id: 'thumb-src',
        kind: 'image',
        name: 'Ref',
        visible: true,
        opacity: 1,
        blend: 'normal',
        scale: 1,
        rotation: 0,
        x: 0,
        y: 0,
        fit: 'cover',
        edge: 'mirror',
    };
    const demoBands = { sub: 0.55, bass: 0.65, mids: 0.5, highs: 0.45, rms: 0.55 };

    try {
        if (def.feedback) {
            // Step 3 micro-frames with slight motion so feedback trails / datamosh appear clearly
            const shifts = [-0.05, -0.02, 0.015];
            shifts.forEach((dx, idx) => {
                const proj = {
                    loop: 4,
                    background: '#090514',
                    layers: [{ ...baseLayer, x: dx, scale: 1.04 }],
                    effects: [fx],
                };
                engine.render(proj, 0.6 + idx * 0.25, sources, { dt: 1 / 30, audioBands: demoBands });
            });
        } else {
            const proj = {
                loop: 4,
                background: '#090514',
                layers: [baseLayer],
                effects: [fx],
            };
            engine.render(proj, 1.35, sources, { dt: 1 / 60, audioBands: demoBands });
        }
        const url = sharedCanvas.toDataURL('image/jpeg', 0.84);
        thumbCache.set(cacheKey, url);
        return url;
    } catch {
        return null;
    }
}

export function getCachedEffectThumb(type) {
    return thumbCache.get(`${sourceVersion}:${type}`) || null;
}

export function requestEffectThumbnails(types = null, onUpdate = null) {
    const list = types || EFFECT_TYPES.map((e) => e.type);
    if (onUpdate) queueListeners.add(onUpdate);
    for (const t of list) {
        if (!thumbCache.has(`${sourceVersion}:${t}`)) {
            queuePending.add(t);
        }
    }
    if (queuePending.size > 0 && !rafScheduled && typeof requestAnimationFrame === 'function') {
        rafScheduled = true;
        const stepBatch = () => {
            rafScheduled = false;
            const batch = [...queuePending].slice(0, 6);
            for (const fxType of batch) {
                queuePending.delete(fxType);
                renderSingleEffectThumb(fxType);
            }
            for (const fn of queueListeners) {
                try {
                    fn(sourceVersion);
                } catch {
                    // Ignore
                }
            }
            if (queuePending.size > 0) {
                rafScheduled = true;
                requestAnimationFrame(stepBatch);
            }
        };
        requestAnimationFrame(stepBatch);
    }
    return () => {
        if (onUpdate) queueListeners.delete(onUpdate);
    };
}

// ---------------------------------------------------------------------------
// Favoris d'effets ★ & Recettes Visuelles Personnalisées + Presse-papiers FX
// ---------------------------------------------------------------------------

export function readFavoriteEffects() {
    try {
        const raw = JSON.parse(localStorage.getItem(FAV_FX_KEY) || '[]');
        return new Set(Array.isArray(raw) ? raw.map(canonicalEffectType) : []);
    } catch {
        return new Set();
    }
}

export function toggleFavoriteEffect(type) {
    const favs = readFavoriteEffects();
    if (favs.has(type)) favs.delete(type);
    else favs.add(type);
    try {
        localStorage.setItem(FAV_FX_KEY, JSON.stringify([...favs]));
    } catch {
        // Ignore
    }
    return favs;
}

export function readUserVisualRecipes() {
    try {
        const raw = JSON.parse(localStorage.getItem(USER_RECIPES_KEY) || '[]');
        return Array.isArray(raw)
            ? raw.filter((r) => r && r.id && r.name && Array.isArray(r.effects))
                .map((r) => ({ ...r, effects: r.effects.map((fx) => (fx && typeof fx === 'object' ? { ...fx, type: canonicalEffectType(fx.type) } : fx)) }))
            : [];
    } catch {
        return [];
    }
}

export function saveUserVisualRecipe(name, effects = []) {
    const cleanName = String(name || '').trim() || 'Mon Look';
    const clonedEffects = (effects || []).map((fx) => JSON.parse(JSON.stringify({
        type: fx.type,
        enabled: fx.enabled !== false,
        mix: fx.mix ?? 1,
        period: fx.period,
        params: fx.params || {},
        lutData: fx.lutData || undefined,
    })));
    const entry = {
        id: `user-recipe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        createdAt: new Date().toISOString(),
        effects: clonedEffects,
    };
    const next = [entry, ...readUserVisualRecipes()].slice(0, 24);
    try {
        localStorage.setItem(USER_RECIPES_KEY, JSON.stringify(next));
    } catch {
        // Ignore
    }
    return next;
}

export function deleteUserVisualRecipe(id) {
    const next = readUserVisualRecipes().filter((r) => r.id !== id);
    try {
        localStorage.setItem(USER_RECIPES_KEY, JSON.stringify(next));
    } catch {
        // Ignore
    }
    return next;
}

let fxClipboardMemory = null;

export function copyEffectsToClipboard(effects = []) {
    fxClipboardMemory = JSON.parse(JSON.stringify(effects || []));
    return fxClipboardMemory.length;
}

export function getEffectsFromClipboard() {
    if (!Array.isArray(fxClipboardMemory) || fxClipboardMemory.length === 0) return [];
    return fxClipboardMemory.map((fx) => ({
        ...JSON.parse(JSON.stringify(fx)),
        id: `fx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    }));
}

export function hasEffectsInClipboard() {
    return Array.isArray(fxClipboardMemory) && fxClipboardMemory.length > 0;
}
