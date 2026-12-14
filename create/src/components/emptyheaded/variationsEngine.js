// =============================================================================
// variationsEngine.js — Explorateur de Variations « Mutate / Dice 🎲 »
// Génère 6 variations créatives autour de la pile d'effets actuelle (ou d'un look
// de départ si la pile est vide) pour prévisualisation en planche 6 vignettes.
// =============================================================================

import { EFFECT_BY_TYPE, newEffect } from './effects';

function seededRng(seed) {
    let s = (Number(seed) || 1) >>> 0;
    return () => {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function cloneEffects(effects) {
    return (Array.isArray(effects) ? effects : []).map((fx) => ({
        ...fx,
        params: fx.params ? { ...fx.params } : {},
        layers: Array.isArray(fx.layers) ? [...fx.layers] : fx.layers ?? null,
        lutData: fx.lutData ? { ...fx.lutData } : undefined,
        mask: fx.mask ? { ...fx.mask } : undefined,
        keyframes: fx.keyframes ? JSON.parse(JSON.stringify(fx.keyframes)) : undefined,
        audioMods: fx.audioMods ? JSON.parse(JSON.stringify(fx.audioMods)) : undefined,
        audioMod: fx.audioMod ? { ...fx.audioMod } : undefined,
    }));
}

function mutateEffectParams(fx, rng, intensity = 0.25) {
    const def = EFFECT_BY_TYPE[fx.type];
    if (!def) return fx;
    const nextParams = { ...(fx.params || {}) };
    for (const p of def.params || []) {
        if (p.color || p.options) continue;
        const cur = Number(nextParams[p.key] ?? p.value);
        if (!Number.isFinite(cur)) continue;
        const span = Math.max(1e-4, p.max - p.min);
        const delta = (rng() - 0.5) * 2 * span * intensity;
        nextParams[p.key] = Number(Math.max(p.min, Math.min(p.max, cur + delta)).toFixed(4));
    }
    return {
        ...fx,
        mix: Number(Math.max(0.15, Math.min(1, Number(fx.mix ?? 1) + (rng() - 0.5) * 0.25)).toFixed(3)),
        params: nextParams,
    };
}

function ensureEffect(list, type, patchParams = {}, mix = 0.85) {
    if (!EFFECT_BY_TYPE[type]) return list;
    const idx = list.findIndex((e) => e.type === type);
    if (idx >= 0) {
        const cur = list[idx];
        list[idx] = {
            ...cur,
            enabled: true,
            mix: Math.min(1, Math.max(0.15, Number(cur.mix ?? mix))),
            params: { ...(cur.params || {}), ...patchParams },
        };
        return list;
    }
    const created = newEffect(type, true);
    if (created) {
        created.mix = mix;
        created.params = { ...(created.params || {}), ...patchParams };
        list.push(created);
    }
    return list;
}

/**
 * Génère 6 variations artistiques distinctes à partir d'une pile d'effets.
 */
export function generateEffectVariations(baseEffects = [], seed = 1) {
    const rng = seededRng(seed);
    const hasBase = Array.isArray(baseEffects) && baseEffects.length > 0;

    const specs = [
        {
            id: 'warm-halation',
            badge: '🔥',
            titleFr: 'Ambre & Halation',
            titleEn: 'Warm Halation',
            build: (list) => {
                const mutated = list.map((fx) => mutateEffectParams(fx, rng, 0.16));
                ensureEffect(mutated, 'halation', { intensity: 0.68, radius: 0.52, warmth: 0.72 }, 0.88);
                ensureEffect(mutated, 'colorWheels', { temp: 0.24, contrast: 0.12 }, 0.75);
                return mutated;
            },
        },
        {
            id: 'cyber-neon',
            badge: '⚡',
            titleFr: 'Cyber Néon RGB',
            titleEn: 'Cyber Neon RGB',
            build: (list) => {
                const mutated = list.map((fx) => mutateEffectParams(fx, rng, 0.22));
                ensureEffect(mutated, 'deepglow', { intensity: 0.78, threshold: 0.35, color1: '#22d3ee', color2: '#f472b6' }, 0.85);
                ensureEffect(mutated, 'chroma', { amount: 0.42 }, 0.7);
                return mutated;
            },
        },
        {
            id: 'dream-mist',
            badge: '🌫️',
            titleFr: 'Voile onirique',
            titleEn: 'Dreamy Veil',
            build: (list) => {
                const mutated = list.map((fx) => mutateEffectParams(fx, rng, 0.18));
                ensureEffect(mutated, 'diffusionVeil', { intensity: 0.74, softness: 0.65, warmth: 0.35 }, 0.9);
                ensureEffect(mutated, 'vignette', { amount: 0.38 }, 0.75);
                return mutated;
            },
        },
        {
            id: 'film-35mm',
            badge: '🎞️',
            titleFr: 'Pellicule 35mm',
            titleEn: '35mm Film Stock',
            build: (list) => {
                const mutated = list.map((fx) => mutateEffectParams(fx, rng, 0.16));
                ensureEffect(mutated, 'grain', { amount: 0.36, size: 1.4 }, 0.75);
                ensureEffect(mutated, 'colorWheels', { contrast: 0.18, temp: 0.12, liftLuma: -0.04 }, 0.85);
                return mutated;
            },
        },
        {
            id: 'duotone-editorial',
            badge: '🎨',
            titleFr: 'Duotone Éditorial',
            titleEn: 'Editorial Duotone',
            build: (list) => {
                const mutated = list.map((fx) => mutateEffectParams(fx, rng, 0.2));
                ensureEffect(mutated, 'duotone', { darkColor: '#0e0720', lightColor: '#f59e0b' }, 0.78);
                return mutated;
            },
        },
        {
            id: 'dice-mutate',
            badge: '🎲',
            titleFr: 'Mutation Libre',
            titleEn: 'Wild Mutation',
            build: (list) => {
                const base = hasBase ? list : [newEffect('deepglow', true), newEffect('halation', true)].filter(Boolean);
                return base.map((fx) => mutateEffectParams(fx, rng, 0.34));
            },
        },
    ];

    return specs.map((sp) => ({
        id: sp.id,
        badge: sp.badge,
        titleFr: sp.titleFr,
        titleEn: sp.titleEn,
        effects: sp.build(cloneEffects(baseEffects)),
    }));
}
