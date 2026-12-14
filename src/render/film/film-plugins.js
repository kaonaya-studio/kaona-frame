// Kaona Frame — registre des plugins photochimiques et optiques (Film, Diffusion, Prisme, Objectif).
//
// Chaque plugin expose :
//   - `command` : identifiant de commande de main.js (executeUnifiedMenuCommand), à brancher tel
//     quel dans le menu « Plugins » de la barre de menus après la fusion ;
//   - `liveFilter` : la définition d'un filtre en direct d'Edit (même format que LIVE_FILTERS),
//     rendu par le moteur WebGL2 hors écran ;
//   - `settingsFrom(values)` : la traduction des curseurs du filtre en réglages du moteur film.
// Le moteur sert aussi Develop (panneau Film) et Animate (effet Film).

import { FILM_STOCKS, PRINT_STOCKS, FILM_GAUGES, defaultPrintFor } from './film-stocks.js';
import { FILM_LOOKS, filmSettingsForLook } from './film-looks.js';
import { DIFFUSION_FAMILIES, DIFFUSION_STRENGTHS } from './diffusion.js';
import { LENS_PROFILES } from './lens-sim.js';
import { GLASS_SHAPES } from './glass.js';
import { defaultFilmSettings, normalizeFilmSettings } from './film-model.js';
import { getSharedFilmProcessor } from './film-engine.js';

const opt = (list) => list.map((x) => ({ value: x.id, fr: x.fr, en: x.en }));
const NONE = { value: 'none', fr: 'Aucun', en: 'None' };

/** Réglages du moteur avec seulement la partie optique activée (le film lui-même neutre). */
function opticsOnly(extra) {
    // Le négatif/tirage n'est pas appliqué : amount 1 mais rendu « scan neutre » remplacé par
    // un mélange qui ne garde que la partie optique : on passe par le moteur avec film désactivé
    // via `opticsOnly` (géré par le moteur : stock neutre = scan + neutralisation, sans grain).
    return normalizeFilmSettings({
        ...defaultFilmSettings(),
        enabled: true,
        opticsOnly: true,
        ...extra,
    });
}

export const FILM_PLUGINS = Object.freeze([
    {
        id: 'film',
        command: 'plugin-kaona-film',
        icon: 'film',
        fr: 'Film Kaona…',
        en: 'Kaona Film…',
        noteFr: 'Émulation négatif → tirage : stocks, halation, grain, lumières de tirage.',
        noteEn: 'Negative → print emulation: stocks, halation, grain, printer lights.',
        liveFilter: {
            icon: 'film',
            fr: 'Film Kaona',
            en: 'Kaona Film',
            gpu: true,
            params: [
                { key: 'look', fr: 'Look', en: 'Look', type: 'select', value: 'grand-ecran', options: [{ value: '', fr: 'Sur mesure', en: 'Custom' }, ...opt(FILM_LOOKS)] },
                { key: 'stock', fr: 'Pellicule', en: 'Stock', type: 'select', value: 'lumen-250d', options: opt(FILM_STOCKS) },
                { key: 'print', fr: 'Tirage', en: 'Print', type: 'select', value: 'projection', options: opt(PRINT_STOCKS) },
                { key: 'gauge', fr: 'Format', en: 'Gauge', type: 'select', value: '135', options: opt(FILM_GAUGES) },
                { key: 'exposure', fr: 'Exposition', en: 'Exposure', min: -3, max: 3, step: 0.1, value: 0, unit: 'IL' },
                { key: 'push', fr: 'Poussé / retenu', en: 'Push / pull', min: -2, max: 3, step: 0.5, value: 0, unit: 'IL' },
                { key: 'printMix', fr: 'Tirage ↔ scan', en: 'Print ↔ scan', min: 0, max: 100, step: 1, value: 100, unit: '%' },
                { key: 'halation', fr: 'Halation', en: 'Halation', min: 0, max: 300, step: 1, value: 100, unit: '%' },
                { key: 'grain', fr: 'Grain', en: 'Grain', min: 0, max: 300, step: 1, value: 100, unit: '%' },
                { key: 'devContrast', fr: 'Contraste du bain', en: 'Developer contrast', min: -100, max: 100, step: 1, value: 0, unit: '%' },
                { key: 'devColor', fr: 'Densité des couleurs', en: 'Colour density', min: -100, max: 100, step: 1, value: 0, unit: '%' },
                { key: 'toneShadows', fr: 'Virage des ombres', en: 'Shadow toning', min: -100, max: 100, step: 1, value: 0, unit: '%' },
                { key: 'toneHighlights', fr: 'Virage des hautes lumières', en: 'Highlight toning', min: -100, max: 100, step: 1, value: 0, unit: '%' },
                { key: 'vignette', fr: 'Vignettage', en: 'Vignette', min: -200, max: 200, step: 1, value: 0, unit: '%' },
                { key: 'wear', fr: 'Usure (poussières, rayures)', en: 'Wear (dust, scratches)', min: 0, max: 300, step: 1, value: 0, unit: '%' },
                { key: 'overscan', fr: 'Bords de pellicule', en: 'Film edges', type: 'select', value: 'none', options: [{ value: 'none', fr: 'Sans', en: 'Off' }, { value: 'frame', fr: 'Image seule', en: 'Single frame' }, { value: 'strip', fr: 'Avec les images voisines', en: 'With neighbouring frames' }] },
                { key: 'amount', fr: 'Dosage', en: 'Amount', min: 0, max: 100, step: 1, value: 100, unit: '%' },
            ],
            run: (rgba, w, h, v) => runGpu(rgba, w, h, filmSettingsFromFilter(v)),
            // Choisir un look recale pellicule, tirage et format sur ceux du look.
            onChange: (key, v) => (key === 'look' && v.look ? filterValuesForLook(v.look, v) : v),
        },
    },
    {
        id: 'diffusion',
        command: 'plugin-kaona-diffusion',
        icon: 'blur',
        fr: 'Diffusion…',
        en: 'Diffusion…',
        noteFr: 'Filtres de diffusion simulés : brume, brume noire, satin, brouillard, velours, givre.',
        noteEn: 'Simulated diffusion filters: mist, black mist, satin, fog, velvet, frost.',
        liveFilter: {
            icon: 'blur',
            fr: 'Diffusion',
            en: 'Diffusion',
            gpu: true,
            params: [
                { key: 'family', fr: 'Famille', en: 'Family', type: 'select', value: 'brume', options: opt(DIFFUSION_FAMILIES) },
                { key: 'strength', fr: 'Force', en: 'Strength', type: 'select', value: '0.25', options: DIFFUSION_STRENGTHS.map((s) => ({ value: String(s.value), fr: s.label, en: s.label })) },
                { key: 'intensity', fr: 'Intensité', en: 'Intensity', min: 0, max: 300, step: 1, value: 100, unit: '%' },
                { key: 'focal', fr: 'Focale', en: 'Focal length', min: 12, max: 200, step: 1, value: 50, unit: 'mm' },
                { key: 'highlights', fr: 'Hautes lumières', en: 'Highlights', min: 0, max: 300, step: 1, value: 0, unit: '%' },
            ],
            run: (rgba, w, h, v) => runGpu(rgba, w, h, opticsOnly({
                diffusion: { family: v.family, strength: Number(v.strength), intensity: v.intensity / 100, focal: v.focal, highlights: v.highlights / 100, edges: 'extend' },
            })),
        },
    },
    {
        id: 'prisme',
        command: 'plugin-kaona-prisme',
        icon: 'sparkles',
        fr: 'Prisme…',
        en: 'Prism…',
        noteFr: 'Verre virtuel devant l’objectif : prisme, dioptrie, fantôme, facettes, bulle, ondulation.',
        noteEn: 'Virtual glass in front of the lens: prism, diopter, ghost, facets, bubble, ripple.',
        liveFilter: {
            icon: 'sparkles',
            fr: 'Prisme',
            en: 'Prism',
            gpu: true,
            params: [
                { key: 'shape', fr: 'Forme', en: 'Shape', type: 'select', value: 'prisme', options: opt(GLASS_SHAPES) },
                { key: 'x', fr: 'Position X', en: 'Position X', min: 0, max: 100, step: 1, value: 55, unit: '%' },
                { key: 'y', fr: 'Position Y', en: 'Position Y', min: 0, max: 100, step: 1, value: 50, unit: '%' },
                { key: 'angle', fr: 'Angle', en: 'Angle', min: -180, max: 180, step: 1, value: 70, unit: '°' },
                { key: 'size', fr: 'Taille', en: 'Size', min: 5, max: 200, step: 1, value: 50, unit: '%' },
                { key: 'strength', fr: 'Réfraction', en: 'Refraction', min: 0, max: 200, step: 1, value: 60, unit: '%' },
                { key: 'dispersion', fr: 'Dispersion', en: 'Dispersion', min: 0, max: 100, step: 1, value: 40, unit: '%' },
                { key: 'softness', fr: 'Ouverture (douceur)', en: 'Aperture (softness)', min: 0, max: 100, step: 1, value: 35, unit: '%' },
                { key: 'reflection', fr: 'Reflet', en: 'Reflection', min: 0, max: 100, step: 1, value: 15, unit: '%' },
                { key: 'highlightBoost', fr: 'Renfort hautes lumières', en: 'Highlight boost', min: 0, max: 200, step: 1, value: 20, unit: '%' },
            ],
            run: (rgba, w, h, v) => runGpu(rgba, w, h, opticsOnly({
                glass: {
                    shape: v.shape, x: v.x / 100, y: v.y / 100, angle: v.angle, size: v.size / 100, strength: v.strength / 100,
                    dispersion: v.dispersion / 100, softness: v.softness / 100, reflection: v.reflection / 100,
                    highlightBoost: v.highlightBoost / 100, edges: 'mirror',
                },
            })),
        },
    },
    {
        id: 'objectif',
        command: 'plugin-kaona-objectif',
        icon: 'aperture',
        fr: 'Objectif…',
        en: 'Lens…',
        noteFr: 'Caractère d’objectifs : distorsion, aberration, vignettage, flou de champ, coma, bloom.',
        noteEn: 'Lens character: distortion, aberration, vignette, field softness, coma, bloom.',
        liveFilter: {
            icon: 'aperture',
            fr: 'Objectif',
            en: 'Lens',
            gpu: true,
            params: [
                { key: 'profile', fr: 'Objectif', en: 'Lens', type: 'select', value: 'spherique-50', options: opt(LENS_PROFILES) },
                { key: 'amount', fr: 'Overdrive', en: 'Overdrive', min: 0, max: 300, step: 1, value: 100, unit: '%' },
                { key: 'whackX', fr: 'Décentrement X', en: 'Whack X', min: -100, max: 100, step: 1, value: 0, unit: '%' },
                { key: 'whackY', fr: 'Décentrement Y', en: 'Whack Y', min: -100, max: 100, step: 1, value: 0, unit: '%' },
            ],
            run: (rgba, w, h, v) => runGpu(rgba, w, h, opticsOnly({
                lens: { profile: v.profile, amount: v.amount / 100, whackX: v.whackX / 100, whackY: v.whackY / 100 },
            })),
        },
    },
]);

export const getFilmPlugin = (id) => FILM_PLUGINS.find((p) => p.id === id || p.command === id) || null;

/** Filtres en direct d'Edit, indexés comme LIVE_FILTERS (film, diffusion, prisme, objectif). */
export const FILM_LIVE_FILTERS = Object.freeze(Object.fromEntries(FILM_PLUGINS.map((p) => [p.id, p.liveFilter])));

/** Traduction des curseurs du filtre « Film Kaona » en réglages du moteur. */
export function filmSettingsFromFilter(v) {
    const base = v.look ? filmSettingsForLook(v.look) : normalizeFilmSettings({ ...defaultFilmSettings(), enabled: true });
    const stock = v.stock || base.stock;
    return normalizeFilmSettings({
        ...base,
        enabled: true,
        stock,
        print: v.print || base.print || defaultPrintFor(stock),
        gauge: v.gauge || base.gauge,
        exposure: base.exposure + (Number(v.exposure) || 0),
        push: Number(v.push ?? base.push),
        printMix: (Number(v.printMix ?? 100) / 100) * base.printMix,
        halation: { ...base.halation, amount: base.halation.amount * (Number(v.halation ?? 100) / 100) },
        grain: { ...base.grain, amount: base.grain.amount * (Number(v.grain ?? 100) / 100), animate: false },
        develop: {
            contrast: (base.develop?.contrast || 0) + (Number(v.devContrast) || 0) / 100,
            color: (base.develop?.color || 0) + (Number(v.devColor) || 0) / 100,
        },
        toning: {
            ...base.toning,
            shadows: (base.toning?.shadows || 0) + (Number(v.toneShadows) || 0) / 100,
            highlights: (base.toning?.highlights || 0) + (Number(v.toneHighlights) || 0) / 100,
        },
        vignette: { ...base.vignette, amount: (base.vignette?.amount || 0) + (Number(v.vignette) || 0) / 100 },
        dust: (base.dust || 0) + (Number(v.wear) || 0) / 100,
        scratches: (base.scratches || 0) + (Number(v.wear) || 0) / 100,
        // « Sans » retire les bords même si le look en met (choisir un look recale la liste).
        overscan: v.overscan === 'frame' || v.overscan === 'strip'
            ? { ...base.overscan, on: true, neighbours: v.overscan === 'strip' }
            : (v.overscan === 'none' ? { ...base.overscan, on: false } : base.overscan),
        amount: Number(v.amount ?? 100) / 100,
    });
}

/** Valeurs du filtre « Film Kaona » quand on choisit un look (stock, tirage, format du look). */
export function filterValuesForLook(lookId, current = {}) {
    const s = filmSettingsForLook(lookId);
    const overscan = s.overscan.on ? (s.overscan.neighbours ? 'strip' : 'frame') : 'none';
    return { ...current, look: lookId, stock: s.stock, print: s.print, gauge: s.gauge, overscan };
}

function runGpu(rgba, w, h, settings) {
    const proc = getSharedFilmProcessor();
    if (!proc) throw new Error('WebGL2 indisponible');
    return proc.processRgba(rgba, w, h, settings);
}
