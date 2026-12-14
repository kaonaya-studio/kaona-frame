// Kaona Frame — effets Film, Diffusion, Prisme et Objectif pour le studio Animate (ex-Kaona Create).
//
// Le studio applique ses effets une passe GLSL à la fois ; ces quatre effets ont besoin de la
// chaîne multipasse du moteur film (pyramides, LUT 3D). Ils se déclarent donc `custom:
// 'kaona-film'` : leur GLSL est un simple passage, et engine.js du studio confie le rendu à
// `runCreateFilmEffect`, qui utilise le moteur dans le même contexte WebGL2.
//
// Grain, gate weave et scintillement suivent le numéro d'image tiré du temps de la timeline
// (24 i/s), jamais l'horloge : l'aperçu et l'export rendent les mêmes images.

import { createFilmEngine } from './film-engine.js';
import { FILM_LOOKS, filmSettingsForLook } from './film-looks.js';
import { DIFFUSION_FAMILIES, DIFFUSION_STRENGTHS } from './diffusion.js';
import { GLASS_SHAPES } from './glass.js';
import { LENS_PROFILES } from './lens-sim.js';
import { normalizeFilmSettings, defaultFilmSettings } from './film-model.js';
import { frameIndexAt } from './film-motion.js';

const PASS = `
vec4 effect(vec2 uv) {
  return texture(u_tex, uv);
}`;

/** Définitions au format des effets du studio (effects.js). */
export const CREATE_FILM_EFFECTS = [
    {
        type: 'kaonaFilm',
        name: 'Film Kaona',
        category: 'vintage',
        custom: 'kaona-film',
        alpha: 'keep',
        period: 10,
        params: [
            { key: 'look', label: 'Look', options: FILM_LOOKS.map((l) => l.fr), value: Math.max(0, FILM_LOOKS.findIndex((l) => l.id === 'grand-ecran')) },
            { key: 'amount', label: 'Dosage', min: 0, max: 1, step: 0.01, value: 1 },
            { key: 'grain', label: 'Grain', min: 0, max: 3, step: 0.01, value: 1 },
            { key: 'halation', label: 'Halation', min: 0, max: 3, step: 0.01, value: 1 },
            { key: 'weave', label: 'Flottement du cadre', min: 0, max: 3, step: 0.01, value: 0.5 },
            { key: 'flicker', label: 'Scintillement', min: 0, max: 3, step: 0.01, value: 0.3 },
            { key: 'breath', label: 'Respiration', min: 0, max: 3, step: 0.01, value: 0 },
            { key: 'wear', label: 'Usure (poussières, rayures, cheveux)', min: 0, max: 3, step: 0.01, value: 0 },
            { key: 'vignette', label: 'Vignettage (IL)', min: -2, max: 2, step: 0.01, value: 0 },
            { key: 'overscan', label: 'Bords de pellicule', options: ['Selon le look', 'Sans', 'Image seule', 'Avec les images voisines'], value: 0 },
        ],
        glsl: PASS,
    },
    {
        type: 'kaonaDiffusion',
        name: 'Diffusion Kaona',
        category: 'light',
        custom: 'kaona-film',
        alpha: 'keep',
        period: 10,
        params: [
            { key: 'family', label: 'Filtre', options: DIFFUSION_FAMILIES.map((f) => f.fr), value: 0 },
            { key: 'strength', label: 'Force', options: DIFFUSION_STRENGTHS.map((s) => s.label), value: 1 },
            { key: 'intensity', label: 'Intensité', min: 0, max: 3, step: 0.01, value: 1 },
            { key: 'focal', label: 'Focale (mm)', min: 12, max: 200, step: 1, value: 50 },
            { key: 'highlights', label: 'Hautes lumières', min: 0, max: 3, step: 0.01, value: 0 },
        ],
        glsl: PASS,
    },
    {
        type: 'kaonaPrisme',
        name: 'Prisme Kaona',
        category: 'distort',
        custom: 'kaona-film',
        alpha: 'keep',
        period: 10,
        params: [
            { key: 'shape', label: 'Forme', options: GLASS_SHAPES.map((s) => s.fr), value: 0 },
            { key: 'x', label: 'Position X', min: 0, max: 1, step: 0.01, value: 0.55 },
            { key: 'y', label: 'Position Y', min: 0, max: 1, step: 0.01, value: 0.5 },
            { key: 'angle', label: 'Angle', min: -180, max: 180, step: 1, value: 70 },
            { key: 'strength', label: 'Réfraction', min: 0, max: 2, step: 0.01, value: 0.6 },
            { key: 'drift', label: 'Verre tenu à la main', min: 0, max: 1, step: 0.01, value: 0.3 },
        ],
        glsl: PASS,
    },
    {
        type: 'kaonaObjectif',
        name: 'Objectif Kaona',
        category: 'distort',
        custom: 'kaona-film',
        alpha: 'keep',
        period: 10,
        params: [
            { key: 'profile', label: 'Objectif', options: LENS_PROFILES.map((p) => p.fr), value: 0 },
            { key: 'amount', label: 'Overdrive', min: 0, max: 3, step: 0.01, value: 1 },
            { key: 'whackX', label: 'Décentrement X', min: -1, max: 1, step: 0.01, value: 0 },
            { key: 'whackY', label: 'Décentrement Y', min: -1, max: 1, step: 0.01, value: 0 },
        ],
        glsl: PASS,
    },
];

const pick = (list, i) => list[Math.max(0, Math.min(list.length - 1, Math.round(Number(i) || 0)))];
const optics = (extra) => normalizeFilmSettings({ ...defaultFilmSettings(), enabled: true, opticsOnly: true, ...extra });

/** Réglages du moteur film pour un effet du studio et ses paramètres (`mix` : dosage de l'effet). */
export function filmSettingsForCreateEffect(type, p = {}, mix = 1) {
    if (type === 'kaonaFilm') {
        const look = pick(FILM_LOOKS, p.look);
        const base = filmSettingsForLook(look.id);
        return normalizeFilmSettings({
            ...base,
            amount: Math.max(0, Math.min(1, Number(p.amount ?? 1) * mix)),
            grain: { ...base.grain, amount: base.grain.amount * Number(p.grain ?? 1), animate: true },
            halation: { ...base.halation, amount: base.halation.amount * Number(p.halation ?? 1) },
            weave: base.weave + Number(p.weave || 0),
            flicker: base.flicker + Number(p.flicker || 0),
            breath: base.breath + Number(p.breath || 0),
            dust: base.dust + Number(p.wear || 0),
            scratches: base.scratches + Number(p.wear || 0),
            hair: base.hair + Number(p.wear || 0) * 0.6,
            vignette: { ...base.vignette, amount: base.vignette.amount + Number(p.vignette || 0) },
            // 0 selon le look, 1 sans, 2 image seule, 3 avec les images voisines.
            overscan: (() => {
                const o = Math.round(Number(p.overscan) || 0);
                if (o === 1) return { ...base.overscan, on: false };
                if (o >= 2) return { ...base.overscan, on: true, neighbours: o === 3 };
                return base.overscan;
            })(),
        });
    }
    if (type === 'kaonaDiffusion') {
        return optics({
            amount: mix,
            diffusion: {
                family: pick(DIFFUSION_FAMILIES, p.family).id,
                strength: pick(DIFFUSION_STRENGTHS, p.strength ?? 1).value,
                intensity: Number(p.intensity ?? 1),
                focal: Number(p.focal ?? 50),
                highlights: Number(p.highlights || 0),
                edges: 'extend',
            },
        });
    }
    if (type === 'kaonaPrisme') {
        return optics({
            amount: mix,
            glass: {
                shape: pick(GLASS_SHAPES, p.shape).id,
                x: Number(p.x ?? 0.55), y: Number(p.y ?? 0.5), angle: Number(p.angle ?? 70), size: 0.5,
                strength: Number(p.strength ?? 0.6), dispersion: 0.45, softness: 0.35, reflection: 0.15,
                highlightBoost: 0.2, focusShift: 0, edges: 'mirror', drift: Number(p.drift || 0), driftSpeed: 0.3, facets: 6,
            },
        });
    }
    if (type === 'kaonaObjectif') {
        return optics({
            amount: mix,
            lens: { profile: pick(LENS_PROFILES, p.profile).id, amount: Number(p.amount ?? 1), whackX: Number(p.whackX || 0), whackY: Number(p.whackY || 0) },
        });
    }
    return null;
}

const engines = new WeakMap();

/**
 * Rend un effet film du studio : copie `from` (cible du studio) dans l'entrée du moteur, puis
 * dessine dans `to`. `vao` : le VAO du studio, rétabli ensuite (ses passes ne le relient pas).
 */
export function runCreateFilmEffect(gl, { type, params, mix = 1, from, to, width, height, time = 0, vao = null }) {
    const settings = filmSettingsForCreateEffect(type, params, mix);
    if (!settings) return false;
    let engine = engines.get(gl);
    if (!engine) {
        engine = createFilmEngine(gl);
        engines.set(gl, engine);
    }
    engine.setInputTexture(from.tex, width, height);
    engine.render(settings, { target: to.fb, targetWidth: to.w || width, targetHeight: to.h || height, frame: frameIndexAt(time, 24), time });
    if (vao) gl.bindVertexArray(vao);
    return true;
}
