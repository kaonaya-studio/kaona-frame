// Kaona Frame — modèle photochimique de l'émulation film (JavaScript pur, sans DOM ni WebGL).
//
// Source unique de vérité : le moteur WebGL2 (film-engine.js) ne réimplémente pas la couleur,
// il échantillonne deux LUT 3D précalculées ici. Les tests Node (`npm run check`) valident donc
// exactement ce que le GPU affiche.
//
// Chaîne, par pixel :
//   sRGB affiché → linéaire → reconstruction des hautes lumières (marge en diaphragmes)
//   → exposition, balance (GPU) → chevauchement spectral des couches (matrice 3×3, GPU)
//   → [halation ajoutée dans les couches rouge / verte, GPU]
//   → LUT A : log d'exposition → densités du négatif (courbes H&D par couche, poussé/retenu,
//     coupleurs DIR inter-couches, diaphonie des colorants)
//   → [grain ajouté dans les densités, GPU] → [lumières de tirage : décalage des densités, GPU]
//   → LUT B : densités → tirage (film positif ou papier, diaphonie, bleach bypass) ou scan
//     (inversion neutre façon télécinéma), neutralisation des dominantes → linéaire affiché
//   → saturation, mélange (GPU) → sRGB.

import { getFilmStock, getPrintStock, getFilmGauge, defaultPrintFor } from './film-stocks.js';

export const LOG10_2 = Math.log10(2);
export const MID_GREY = 0.18;
/** Luminance affichée visée pour un gris moyen à 18 % (tirage « bien étalonné »). */
export const DISPLAY_MID = 0.165;
/** Domaine de la LUT A : diaphragmes relatifs au gris moyen. */
export const LUT_A_STOPS = Object.freeze({ min: -12, max: 8 });
/** Domaine de la LUT B : densités 0 .. maxD. */
export const LUT_B_MAX_D = 4.2;
/** Un point de tireuse = 0,025 log E (12 points par diaphragme). */
export const PRINTER_POINT_LOG = 0.025;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, def) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : def);

export function softplus(z) {
    if (z > 30) return z;
    if (z < -30) return Math.exp(z);
    return Math.log1p(Math.exp(z));
}

/** Densité d'une couche (courbe H&D analytique : pied, partie droite, épaule). */
export function layerDensity(x, c) {
    const lat = c.lat !== undefined ? c.lat : (c.dmax - c.dmin) / c.gamma;
    const toe = c.toe ?? 0;
    return c.dmin + c.gamma * (c.ts * softplus((x - toe) / c.ts) - c.ss * softplus((x - toe - lat) / c.ss));
}

export function srgbToLinear(v) {
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}
export function linearToSrgb(v) {
    const x = Math.max(0, v);
    return x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}

/** Facteur de reconstruction des hautes lumières : 1 sous 0,55, jusqu'à 2^headroom au blanc. */
export function highlightGain(maxLinear, headroomStops) {
    const t = clamp((maxLinear - 0.55) / 0.45, 0, 1);
    const s = t * t * (3 - 2 * t);
    return Math.pow(2, headroomStops * s * s);
}

// ---------------------------------------------------------------------------------------------
// Réglages
// ---------------------------------------------------------------------------------------------

export const DIFFUSION_DEFAULTS = Object.freeze({ family: 'none', strength: 0.25, intensity: 1, focal: 50, highlights: 0, edges: 'extend' });
export const GLASS_DEFAULTS = Object.freeze({
    shape: 'none', x: 0.5, y: 0.5, angle: 0, size: 0.5, strength: 0.5, dispersion: 0.35,
    softness: 0.35, reflection: 0.15, highlightBoost: 0.2, focusShift: 0, edges: 'mirror', drift: 0, driftSpeed: 0.3, facets: 6,
});
export const LENS_DEFAULTS = Object.freeze({ profile: 'none', amount: 1, whackX: 0, whackY: 0 });
/** Développement : contraste du bain (pente des courbes, sans changer la sensibilité) et densité des colorants. */
export const DEVELOP_DEFAULTS = Object.freeze({ contrast: 0, color: 0 });
/** Virage du tirage : température par zone (négatif = froid, positif = chaud), luminance conservée. */
export const TONING_DEFAULTS = Object.freeze({ shadows: 0, mids: 0, highlights: 0 });
/** Vignettage dans l'exposition (avant le négatif) : `amount` en diaphragmes aux coins (négatif = coins plus clairs). */
export const VIGNETTE_DEFAULTS = Object.freeze({ amount: 0, size: 0.55, softness: 0.5 });
/** Bords de pellicule : couloir de la caméra, perforations, images voisines, d'après le format. */
export const OVERSCAN_DEFAULTS = Object.freeze({ on: false, scale: 0.84, neighbours: true });

/** Réglages par défaut de l'émulation (forme stockée dans `settings.film`). */
export function defaultFilmSettings() {
    return {
        enabled: false,
        opticsOnly: false,
        amount: 1,
        look: null,
        stock: 'lumen-50d',
        print: 'projection',
        gauge: 's35',
        exposure: 0,
        push: 0,
        autoTime: false,
        correctBalance: true,
        temperature: 0,
        tint: 0,
        headroom: 1.5,
        printMix: 1,
        printExposure: 0,
        printerLights: { r: 0, g: 0, b: 0 },
        neutralize: 0,
        bleach: 0,
        saturation: 1,
        halation: { amount: 1, radius: 1, threshold: 0.7, warmth: null, aura: null },
        grain: { amount: 1, size: 1, roughness: null, chroma: null, shadows: 1, mids: 1, highlights: 1, animate: true, aspect: 1 },
        acutance: 1,
        weave: 0,
        flicker: 0,
        breath: 0,
        dust: 0,
        scratches: 0,
        hair: 0,
        seed: 1,
        develop: { ...DEVELOP_DEFAULTS },
        toning: { ...TONING_DEFAULTS },
        vignette: { ...VIGNETTE_DEFAULTS },
        overscan: { ...OVERSCAN_DEFAULTS },
        diffusion: { ...DIFFUSION_DEFAULTS },
        glass: { ...GLASS_DEFAULTS },
        lens: { ...LENS_DEFAULTS },
    };
}

const sub = (src, defs, clampers = {}) => {
    const out = {};
    for (const [k, d] of Object.entries(defs)) {
        const v = src?.[k];
        if (typeof d === 'number') out[k] = clampers[k] ? clamp(num(v, d), clampers[k][0], clampers[k][1]) : num(v, d);
        else if (typeof d === 'boolean') out[k] = v === undefined ? d : Boolean(v);
        else if (d === null) out[k] = v === null || v === undefined || v === '' ? null : num(v, null);
        else out[k] = v === undefined || v === null ? d : String(v);
    }
    return out;
};

/** Réglages lus depuis une recette / un preset / l'interface : complets, bornés. */
export function normalizeFilmSettings(raw = {}) {
    const d = defaultFilmSettings();
    const r = raw && typeof raw === 'object' ? raw : {};
    const stockId = getFilmStock(r.stock || d.stock).id;
    const out = {
        enabled: Boolean(r.enabled),
        // Plugins optiques seuls (Diffusion, Prisme, Objectif) : pas de négatif ni de tirage.
        opticsOnly: Boolean(r.opticsOnly),
        amount: clamp(num(r.amount, 1), 0, 1),
        look: r.look ? String(r.look) : null,
        stock: stockId,
        print: getPrintStock(r.print || defaultPrintFor(stockId)).id,
        gauge: getFilmGauge(r.gauge || d.gauge).id,
        exposure: clamp(num(r.exposure, 0), -4, 4),
        push: clamp(num(r.push, 0), -2, 3),
        autoTime: Boolean(r.autoTime),
        correctBalance: r.correctBalance === undefined ? true : Boolean(r.correctBalance),
        temperature: clamp(num(r.temperature, 0), -1, 1),
        tint: clamp(num(r.tint, 0), -1, 1),
        headroom: clamp(num(r.headroom, 1.5), 0, 4),
        printMix: clamp(num(r.printMix, 1), 0, 1),
        printExposure: clamp(num(r.printExposure, 0), -3, 3),
        printerLights: {
            r: clamp(num(r.printerLights?.r, 0), -24, 24),
            g: clamp(num(r.printerLights?.g, 0), -24, 24),
            b: clamp(num(r.printerLights?.b, 0), -24, 24),
        },
        neutralize: clamp(num(r.neutralize, 0), 0, 1),
        bleach: clamp(num(r.bleach, 0), 0, 1),
        saturation: clamp(num(r.saturation, 1), 0, 2),
        halation: sub(r.halation, d.halation, { amount: [0, 4], radius: [0.2, 4], threshold: [0.2, 2] }),
        grain: sub(r.grain, d.grain, { amount: [0, 4], size: [0.3, 4], shadows: [0, 3], mids: [0, 3], highlights: [0, 3], aspect: [0.5, 2] }),
        acutance: clamp(num(r.acutance, 1), 0, 3),
        weave: clamp(num(r.weave, 0), 0, 3),
        flicker: clamp(num(r.flicker, 0), 0, 3),
        breath: clamp(num(r.breath, 0), 0, 3),
        dust: clamp(num(r.dust, 0), 0, 3),
        scratches: clamp(num(r.scratches, 0), 0, 3),
        hair: clamp(num(r.hair, 0), 0, 3),
        develop: sub(r.develop, DEVELOP_DEFAULTS, { contrast: [-1, 1], color: [-1, 1] }),
        toning: sub(r.toning, TONING_DEFAULTS, { shadows: [-1, 1], mids: [-1, 1], highlights: [-1, 1] }),
        vignette: sub(r.vignette, VIGNETTE_DEFAULTS, { amount: [-2, 2], size: [0, 1.2], softness: [0.05, 1] }),
        overscan: sub(r.overscan, OVERSCAN_DEFAULTS, { scale: [0.6, 0.98] }),
        seed: Math.round(clamp(num(r.seed, 1), 0, 1e6)),
        diffusion: sub(r.diffusion, DIFFUSION_DEFAULTS, { strength: [0, 2], intensity: [0, 3], focal: [12, 300], highlights: [0, 3] }),
        glass: sub(r.glass, GLASS_DEFAULTS, { size: [0.05, 2], strength: [0, 2], dispersion: [0, 1], softness: [0, 1], reflection: [0, 1], highlightBoost: [0, 2], focusShift: [0, 1], drift: [0, 1], driftSpeed: [0, 3], facets: [2, 12] }),
        lens: sub(r.lens, LENS_DEFAULTS, { amount: [0, 3], whackX: [-1, 1], whackY: [-1, 1] }),
    };
    for (const k of ['roughness', 'chroma']) if (out.grain[k] !== null) out.grain[k] = clamp(out.grain[k], 0, 1);
    for (const k of ['warmth', 'aura']) if (out.halation[k] !== null) out.halation[k] = clamp(out.halation[k], 0, 2);
    return out;
}

/** Clé des réglages qui changent les LUT (le reste passe en uniformes). */
export function filmLutKey(s) {
    const d = s.develop || DEVELOP_DEFAULTS;
    const t = s.toning || TONING_DEFAULTS;
    return [s.stock, s.print, s.push, s.printMix, s.neutralize, s.bleach, s.autoTime ? s.exposure : 0,
        d.contrast, d.color, t.shadows, t.mids, t.highlights].join('|');
}

// ---------------------------------------------------------------------------------------------
// Modèle de couleur
// ---------------------------------------------------------------------------------------------

const CH = ['r', 'g', 'b'];

/** Stock effectif après poussé (+) / retenu (−) au développement. */
export function applyPushPull(stock, push = 0) {
    const n = Number(push) || 0;
    const gammaMul = n >= 0 ? 1 + 0.14 * n : 1 + 0.10 * n;
    const curves = {};
    const src = stock.type === 'bw' ? { r: stock.curves.k, g: stock.curves.k, b: stock.curves.k } : stock.curves;
    for (const c of CH) {
        const k = src[c];
        curves[c] = {
            ...k,
            gamma: k.gamma * gammaMul,
            dmin: k.dmin + 0.035 * Math.max(0, n),
            toe: k.toe - 0.09 * n,
            ts: k.ts * (1 + 0.08 * Math.max(0, n)),
        };
    }
    const grainMul = n >= 0 ? 1 + 0.32 * n : Math.max(0.6, 1 + 0.14 * n);
    return { curves, grainMul, exposureLog: -n * LOG10_2 };
}

/** Matrice scène (Rec.709 linéaire) → exposition des couches, balance comprise. */
export function spectralMatrixFor(stock, settings) {
    if (stock.type === 'bw') {
        const w = stock.bwWeights;
        return [w.slice(), w.slice(), w.slice()];
    }
    return stock.spectral.map((row) => row.slice());
}

/** Gains de balance des blancs (température / teinte utilisateur et stock tungstène non corrigé). */
export function whiteBalanceGains(stock, settings) {
    const t = settings.temperature || 0;
    const tint = settings.tint || 0;
    let g = [Math.pow(2, 0.42 * t), Math.pow(2, -0.30 * tint), Math.pow(2, -0.42 * t)];
    if (stock.balance === 'tungsten' && !settings.correctBalance && stock.type !== 'bw') {
        g = [g[0] * 0.80, g[1] * 0.97, g[2] * 1.42];
    }
    const y = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
    return g.map((v) => v / y);
}

function mat3MulVec(m, v) {
    return [
        m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
        m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
        m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
    ];
}

function bisect(fn, lo, hi, target, iters = 48) {
    // fn croissante
    let a = lo;
    let b = hi;
    for (let i = 0; i < iters; i++) {
        const m = 0.5 * (a + b);
        if (fn(m) < target) a = m; else b = m;
    }
    return 0.5 * (a + b);
}

/** Tonalité d'affichage du mode scan (inversion neutre, roulis doux des hautes lumières). */
export function scanTone(e) {
    const n = 1.35;
    const a = 1.04;
    const m = Math.pow(MID_GREY, n);
    const b = (a * m) / DISPLAY_MID - m;
    const p = Math.pow(Math.max(0, e), n);
    return (a * p) / (p + b);
}

/** Pente du développement : −1 → ×0,7 (bain doux), +1 → ×1,35 (bain énergique). */
export function developContrastGain(c) {
    const v = clamp(Number(c) || 0, -1, 1);
    return v >= 0 ? 1 + 0.35 * v : 1 + 0.30 * v;
}

/** Densité des colorants : −1 → couleurs presque éteintes (×0,25), +1 → ×1,6. */
export function developColorGain(c) {
    const v = clamp(Number(c) || 0, -1, 1);
    return v >= 0 ? 1 + 0.6 * v : 1 + 0.75 * v;
}

/** Poids des zones du virage pour une luminance affichée `y` (ombres, tons moyens, hautes lumières). */
export function toningWeights(y) {
    const st = Math.log2(Math.max(y, 1e-6) / DISPLAY_MID);
    const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const sh = 1 - sm(-3.2, -0.6, st);
    const hi = sm(0.4, 2.3, st);
    const mid = Math.max(0, 1 - sh - hi);
    return [sh, mid, hi];
}

/**
 * Virage du tirage : chaque zone reçoit une température (rouge ↔ bleu, un peu de vert opposé
 * pour rester sur le lieu des blancs), la luminance de chaque pixel est conservée.
 */
export function applyToning(rgb, toning) {
    const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    if (!(y > 0)) return rgb;
    const [ws, wm, wh] = toningWeights(y);
    const t = ws * (toning.shadows || 0) + wm * (toning.mids || 0) + wh * (toning.highlights || 0);
    if (t === 0) return rgb;
    const g = [Math.pow(2, 0.42 * t), Math.pow(2, 0.03 * t), Math.pow(2, -0.52 * t)];
    const out = rgb.map((v, i) => v * g[i]);
    const y2 = 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2];
    const k = y2 > 0 ? y / y2 : 1;
    return out.map((v) => Math.max(0, v * k));
}

/**
 * Construit le modèle de couleur d'un réglage (stock, tirage, poussé, mode, neutralisation…).
 * Renvoie des fonctions pures utilisées pour précalculer les LUT et par la référence CPU.
 */
export function buildFilmModel(rawSettings = {}) {
    const s = normalizeFilmSettings(rawSettings);
    const stock = getFilmStock(s.stock);
    const print = getPrintStock(s.print);
    const pushed = applyPushPull(stock, s.push);
    // Développement : le bain plus ou moins actif change la pente des trois couches (pas la
    // sensibilité). Le tirage se recale sur le gris : seul l'écart autour du gris bouge.
    const contrastMul = developContrastGain(s.develop?.contrast || 0);
    const curves = {};
    for (const c of CH) curves[c] = { ...pushed.curves[c], gamma: pushed.curves[c].gamma * contrastMul };
    // Densité des colorants : écart de chaque couche à la densité moyenne (les gris restent gris).
    const colorMul = developColorGain(s.develop?.color || 0);
    const isReversal = stock.type === 'reversal';
    const isBw = stock.type === 'bw';
    const printIsBw = print.type === 'bw';
    const dirAmt = isBw ? 0 : (stock.dir?.amount || 0);
    const dirM = stock.dir?.matrix || [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const dyeM = isBw ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : stock.dye;
    const dmin = CH.map((c) => curves[c].dmin);
    const gamma = CH.map((c) => curves[c].gamma);
    // Le scan normalise par la pente d'origine : il montre donc le contraste du bain.
    const scanGamma = gamma.map((g) => g / contrastMul);

    // Densité d'inversible : décroissante (beaucoup de lumière → film clair).
    const revRange = CH.map((c) => curves[c].gamma * curves[c].lat);
    // Décalage d'exposition par couche (log10) : poussé, et équilibre des inversibles.
    const exposureLogShift = [pushed.exposureLog, pushed.exposureLog, pushed.exposureLog];

    /** Exposition des couches (déjà passée par la matrice spectrale) → densités vues par le tirage. */
    const negativeDensity = (layerE) => {
        const d = [0, 0, 0];
        const dn = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
            const x = Math.log10(Math.max(layerE[i], 1e-7)) + exposureLogShift[i];
            const c = curves[CH[i]];
            if (isReversal) {
                const pos = layerDensity(x, c) - c.dmin; // 0 .. revRange
                dn[i] = revRange[i] - pos; // densité au-dessus du Dmin
            } else {
                dn[i] = layerDensity(x, c) - c.dmin;
            }
        }
        // Coupleurs DIR : chaque couche freinée par le développement des voisines (gris inchangés).
        if (dirAmt > 0) {
            const avg = (dn[0] + dn[1] + dn[2]) / 3;
            const fade = avg / (avg + 0.15);
            const k = dirAmt * fade;
            const o = dn.slice();
            for (let i = 0; i < 3; i++) {
                let acc = 0;
                for (let j = 0; j < 3; j++) if (j !== i) acc += dirM[i][j] * (o[i] - o[j]);
                dn[i] = Math.max(0, o[i] + k * acc * 1.4);
            }
        }
        if (colorMul !== 1) {
            const avg = (dn[0] + dn[1] + dn[2]) / 3;
            for (let i = 0; i < 3; i++) dn[i] = Math.max(0, avg + (dn[i] - avg) * colorMul);
        }
        const mixed = mat3MulVec(dyeM, dn);
        for (let i = 0; i < 3; i++) d[i] = dmin[i] + Math.max(0, mixed[i]);
        return d;
    };

    // Étalonnage des inversibles : la « bonne exposition » met le gris moyen à DISPLAY_MID, neutre
    // (chaque couche équilibrée, comme une émulsion bien filtrée). Deux passes : les coupleurs lient les couches.
    if (isReversal) {
        const flare = 0.002;
        const dRef = Math.min(...dmin);
        for (let pass = 0; pass < 3; pass++) {
            for (let i = 0; i < 3; i++) {
                const shown = (shift) => {
                    const keep = exposureLogShift[i];
                    exposureLogShift[i] = shift;
                    const dd = negativeDensity([MID_GREY, MID_GREY, MID_GREY]);
                    exposureLogShift[i] = keep;
                    return (1 - flare) * Math.pow(10, -(dd[i] - dRef)) + flare;
                };
                exposureLogShift[i] = bisect(shown, -4, 4, DISPLAY_MID);
            }
        }
        for (let i = 0; i < 3; i++) exposureLogShift[i] += pushed.exposureLog;
    }

    const timingE = MID_GREY * Math.pow(2, s.autoTime ? s.exposure : 0);
    const dMid = negativeDensity([timingE, timingE, timingE]);

    // --- Tirage ---------------------------------------------------------------------------------
    const pc = print.curves;
    const pdmin = CH.map((c) => pc[c].dmin);
    const pRef = Math.min(...pdmin);
    const flare = print.flare ?? 0.003;
    // Blanc du tirage : la lumière qui traverse le Dmin n'atteint pas le blanc de l'écran
    // (blancs crème, jamais brûlés), comme une copie projetée ou un papier.
    const white = print.white ?? 1;
    const pDye = print.dye || [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const toPrintExposure = (d) => {
        if (!printIsBw) return d;
        // Papier noir et blanc : il voit la densité moyenne (le masque orange retiré).
        const k = 0.30 * (d[0] - dmin[0]) + 0.50 * (d[1] - dmin[1]) + 0.20 * (d[2] - dmin[2]);
        return [k, k, k];
    };
    const baseD = printIsBw ? [0, 0, 0] : dmin;
    const midSeen = toPrintExposure(dMid);
    const targetD = -Math.log10((DISPLAY_MID - flare) / ((1 - flare) * white));
    const offsets = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
        const c = pc[CH[i]];
        offsets[i] = bisect((o) => layerDensity(o - midSeen[i], c) - c.dmin, -6, 8, targetD);
    }
    const printRaw = (dSeen, offs, bleach) => {
        const e = toPrintExposure(dSeen);
        const dp = [0, 0, 0];
        for (let i = 0; i < 3; i++) dp[i] = layerDensity(offs[i] - e[i], pc[CH[i]]) - pdmin[i];
        const mixed = mat3MulVec(pDye, dp);
        const silver = bleach * 0.85 * ((dp[0] + dp[1] + dp[2]) / 3);
        return mixed.map((v, i) => (1 - flare) * white * Math.pow(10, -(Math.max(0, v) + silver + pdmin[i] - pRef)) + flare);
    };
    // Bleach bypass : l'argent conservé assombrit, le tireur rattrape d'un décalage commun.
    let bleachShift = 0;
    if (s.bleach > 0) {
        const lum = (o) => {
            const out = printRaw(dMid, offsets.map((v) => v + o), s.bleach);
            return -(0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2]);
        };
        bleachShift = bisect(lum, -4, 4, -DISPLAY_MID);
    }
    const printOffsets = offsets.map((v) => v + bleachShift);

    const printDisplay = (dSeen) => printRaw(dSeen, printOffsets, s.bleach);
    const scanDisplay = (dSeen) => {
        const e = toPrintExposure(dSeen);
        const m = toPrintExposure(dMid);
        const out = [0, 0, 0];
        for (let i = 0; i < 3; i++) {
            const g = printIsBw ? (0.3 * scanGamma[0] + 0.5 * scanGamma[1] + 0.2 * scanGamma[2]) : scanGamma[i];
            out[i] = scanTone(MID_GREY * Math.pow(10, (e[i] - m[i]) / g));
        }
        return out;
    };
    const directDisplay = (dSeen) => {
        const fl = 0.002;
        const dRef = Math.min(...dmin);
        return dSeen.map((d) => (1 - fl) * Math.pow(10, -(d - dRef)) + fl);
    };

    const rawDisplay = (dSeen) => {
        if (isReversal) return directDisplay(dSeen);
        if (s.printMix >= 1) return printDisplay(dSeen);
        const p = printDisplay(dSeen);
        if (s.printMix <= 0) return scanDisplay(dSeen);
        const q = scanDisplay(dSeen);
        return p.map((v, i) => q[i] + (v - q[i]) * s.printMix);
    };

    // Neutralisation : courbes par canal qui ramènent l'axe des gris sur sa luminance.
    let neutralCurves = null;
    if (s.neutralize > 0) {
        const n = 96;
        const ys = [];
        const per = [[], [], []];
        for (let i = 0; i < n; i++) {
            const stops = LUT_A_STOPS.min + ((LUT_A_STOPS.max - LUT_A_STOPS.min) * i) / (n - 1);
            const e = MID_GREY * Math.pow(2, stops);
            const o = rawDisplay(negativeDensity([e, e, e]));
            per[0].push(o[0]); per[1].push(o[1]); per[2].push(o[2]);
            ys.push(0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2]);
        }
        neutralCurves = { per, ys };
    }
    const neutralizeChannel = (ch, v) => {
        const xs = neutralCurves.per[ch];
        const ys = neutralCurves.ys;
        if (v <= xs[0]) return ys[0] * (v / Math.max(1e-6, xs[0]));
        if (v >= xs[xs.length - 1]) return ys[ys.length - 1] + (v - xs[xs.length - 1]);
        let lo = 0;
        let hi = xs.length - 1;
        while (hi - lo > 1) {
            const m = (lo + hi) >> 1;
            if (xs[m] <= v) lo = m; else hi = m;
        }
        const t = (v - xs[lo]) / Math.max(1e-9, xs[hi] - xs[lo]);
        return ys[lo] + (ys[hi] - ys[lo]) * t;
    };
    const toning = s.toning || TONING_DEFAULTS;
    const toningOn = toning.shadows !== 0 || toning.mids !== 0 || toning.highlights !== 0;
    const densityToDisplay = (dSeen) => {
        let o = rawDisplay(dSeen);
        if (neutralCurves) o = o.map((v, i) => v + (neutralizeChannel(i, v) - v) * s.neutralize);
        return toningOn ? applyToning(o, toning) : o;
    };

    return {
        settings: s,
        stock,
        print,
        isReversal,
        isBw,
        printIsBw,
        curves,
        grainMul: pushed.grainMul,
        dmin,
        dMid,
        printOffsets,
        spectral: spectralMatrixFor(stock, s),
        wbGains: whiteBalanceGains(stock, s),
        gauge: getFilmGauge(s.gauge),
        negativeDensity,
        densityToDisplay,
        printDisplay,
        scanDisplay,
    };
}

// ---------------------------------------------------------------------------------------------
// LUT 3D précalculées pour le GPU
// ---------------------------------------------------------------------------------------------

/** LUT A : coordonnées 0..1 = diaphragmes [min, max] autour du gris → densités (RGBA float). */
export function bakeNegativeLut(model, size = 33) {
    const out = new Float32Array(size * size * size * 4);
    const span = LUT_A_STOPS.max - LUT_A_STOPS.min;
    const ev = new Float64Array(size);
    for (let i = 0; i < size; i++) ev[i] = MID_GREY * Math.pow(2, LUT_A_STOPS.min + (span * i) / (size - 1));
    let p = 0;
    for (let b = 0; b < size; b++) {
        for (let g = 0; g < size; g++) {
            for (let r = 0; r < size; r++) {
                const d = model.negativeDensity([ev[r], ev[g], ev[b]]);
                out[p++] = d[0]; out[p++] = d[1]; out[p++] = d[2]; out[p++] = 1;
            }
        }
    }
    return out;
}

/** LUT B : densités 0..LUT_B_MAX_D → linéaire affiché (RGBA float). */
export function bakePrintLut(model, size = 33) {
    const out = new Float32Array(size * size * size * 4);
    const dv = new Float64Array(size);
    for (let i = 0; i < size; i++) dv[i] = (LUT_B_MAX_D * i) / (size - 1);
    let p = 0;
    for (let b = 0; b < size; b++) {
        for (let g = 0; g < size; g++) {
            for (let r = 0; r < size; r++) {
                const o = model.densityToDisplay([dv[r], dv[g], dv[b]]);
                out[p++] = o[0]; out[p++] = o[1]; out[p++] = o[2]; out[p++] = 1;
            }
        }
    }
    return out;
}

/** Échantillonnage trilinéaire CPU d'une LUT (même convention que texture3D). */
export function sampleLut3d(data, size, u) {
    const f = u.map((v) => clamp(v, 0, 1) * (size - 1));
    const i0 = f.map((v) => Math.min(size - 2, Math.floor(v)));
    const t = f.map((v, k) => v - i0[k]);
    const idx = (r, g, b) => ((b * size + g) * size + r) * 4;
    const out = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
        let acc = 0;
        for (let dz = 0; dz < 2; dz++) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
            const w = (dx ? t[0] : 1 - t[0]) * (dy ? t[1] : 1 - t[1]) * (dz ? t[2] : 1 - t[2]);
            acc += w * data[idx(i0[0] + dx, i0[1] + dy, i0[2] + dz) + c];
        }
        out[c] = acc;
    }
    return out;
}

export const exposureToLutCoord = (e) => (Math.log2(Math.max(e, 1e-9) / MID_GREY) - LUT_A_STOPS.min) / (LUT_A_STOPS.max - LUT_A_STOPS.min);
export const densityToLutCoord = (d) => d / LUT_B_MAX_D;

/**
 * Mode « optique seule » : inverse de la reconstruction des hautes lumières (par le canal max),
 * pour qu'une image que l'optique ne touche pas ressorte identique. Même calcul que OPTICS_FS.
 */
export function inverseHighlightGain(rgbScene, headroomStops) {
    const mp = Math.max(...rgbScene);
    const f = (m) => m * highlightGain(m, headroomStops);
    const top = f(1);
    if (mp <= 0.55) return rgbScene.slice();
    if (mp > top) {
        const over = (mp - top) / top;
        return rgbScene.map((v) => Math.min(1, (v / mp) * (1 + 0.25 * (1 - Math.exp(-over * 2)))));
    }
    let lo = 0.55;
    let hi = 1;
    for (let i = 0; i < 18; i++) {
        const mid = 0.5 * (lo + hi);
        if (f(mid) < mp) lo = mid; else hi = mid;
    }
    const m = 0.5 * (lo + hi);
    return rgbScene.map((v) => Math.min(1, (v * m) / mp));
}

/** Saturation en linéaire affiché, luminance conservée. */
export function applySaturation(rgb, sat) {
    if (sat === 1) return rgb;
    const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    return rgb.map((v) => Math.max(0, y + (v - y) * sat));
}

/**
 * Référence CPU d'un pixel sans effets spatiaux (ni halation, ni grain, ni diffusion).
 * `srgb` en 0..1, renvoie du sRGB 0..1. `opts.useLuts` passe par les LUT précalculées
 * (pour vérifier la parité avec le GPU).
 */
export function evaluateFilmPixel(srgb, rawSettings = {}, opts = {}) {
    const model = opts.model || buildFilmModel(rawSettings);
    const s = model.settings;
    const lin = srgb.map(srgbToLinear);
    const gain = highlightGain(Math.max(lin[0], lin[1], lin[2]), s.headroom) * Math.pow(2, s.exposure);
    const scene = lin.map((v, i) => v * gain * model.wbGains[i]);
    const layer = mat3MulVec(model.spectral, scene);
    let d;
    if (opts.lutA) d = sampleLut3d(opts.lutA, opts.lutSize, layer.map(exposureToLutCoord));
    else d = model.negativeDensity(layer);
    const shift = printerLightShift(s);
    const dShift = d.map((v, i) => v - shift[i]);
    let disp;
    if (opts.lutB) disp = sampleLut3d(opts.lutB, opts.lutSize, dShift.map(densityToLutCoord));
    else disp = model.densityToDisplay(dShift);
    disp = applySaturation(disp, s.saturation);
    const out = disp.map(linearToSrgb);
    return out.map((v, i) => clamp(srgb[i] + (v - srgb[i]) * s.amount, 0, 1));
}

/**
 * Lumières de tirage en décalage de densité (soustrait des densités du négatif avant le tirage).
 * Échelle « inversée », celle que choisissent la plupart des étalonneurs : +1 point rouge = moins de
 * lumière rouge à la tireuse = image plus rouge (1 point = 0,025 log E, 12 points par diaphragme).
 * `printExposure` en diaphragmes de tireuse : positif = tirage plus clair.
 */
export function printerLightShift(s) {
    const pl = s.printerLights || { r: 0, g: 0, b: 0 };
    const master = (s.printExposure || 0) * LOG10_2;
    return [pl.r, pl.g, pl.b].map((p) => -p * PRINTER_POINT_LOG - master);
}

// ---------------------------------------------------------------------------------------------
// Paramètres spatiaux dérivés (grain, halation) — partagés par le moteur et les tests
// ---------------------------------------------------------------------------------------------

/** Micromètres de pellicule par pixel pour une image de `heightPx` pixels de haut. */
export function micronsPerPixel(gauge, heightPx) {
    return (gauge.heightMm * 1000) / Math.max(1, heightPx);
}

/**
 * Écart-type de grain dans les densités pour une densité au-dessus du voile `dn`
 * (loi de Selwyn : croît comme √D, retombe vers Dmax), pondéré par zones.
 */
export function grainSigma(dn, rms, zones = { shadows: 1, mids: 1, highlights: 1 }) {
    const x = Math.max(0, dn);
    const base = rms * Math.sqrt(x + 0.02) * Math.exp(-0.28 * x) * 1.55;
    const ws = Math.exp(-((x - 0.15) ** 2) / (2 * 0.18 ** 2));
    const wm = Math.exp(-((x - 0.75) ** 2) / (2 * 0.32 ** 2));
    const wh = Math.exp(-((x - 1.55) ** 2) / (2 * 0.45 ** 2));
    const wsum = ws + wm + wh + 1e-6;
    const z = (ws * zones.shadows + wm * zones.mids + wh * zones.highlights) / wsum;
    return base * z;
}

/** Résumé des paramètres de grain d'un modèle (taille en px, rms, chroma, rugosité). */
export function grainParams(model, heightPx, settings = null) {
    // Réglages courants (le modèle est mis en cache tant que les LUT ne changent pas).
    const s = settings ? normalizeFilmSettings(settings) : model.settings;
    const g = model.stock.grain;
    const mpp = micronsPerPixel(getFilmGauge(s.gauge), heightPx);
    return {
        amount: s.grain.amount * model.grainMul,
        rms: g.rms.slice(),
        sizePx: g.size.map((um) => (um * s.grain.size) / mpp),
        roughness: s.grain.roughness ?? g.roughness,
        chroma: model.isBw ? 0 : (s.grain.chroma ?? g.chroma),
        aspect: s.grain.aspect,
        zones: { shadows: s.grain.shadows, mids: s.grain.mids, highlights: s.grain.highlights },
    };
}

/** Halation : rayons en px (rouge, vert, aura), force, chaleur. */
export function halationParams(model, heightPx, settings = null) {
    // Réglages courants (le modèle est mis en cache tant que les LUT ne changent pas).
    const s = settings ? normalizeFilmSettings(settings) : model.settings;
    const h = model.stock.halation;
    const mpp = micronsPerPixel(getFilmGauge(s.gauge), heightPx);
    const rPx = (h.radius * s.halation.radius) / mpp;
    const warmth = s.halation.warmth ?? h.warmth;
    const aura = s.halation.aura ?? h.aura;
    return {
        amount: h.amount * s.halation.amount,
        threshold: s.halation.threshold,
        // Rouge : halo complet ; vert : plus serré (le halo est orange contre la source, rouge plus loin).
        radiusPx: [rPx, rPx * 0.62, rPx * 0.3],
        warmth,
        aura,
        auraRadiusPx: rPx * 5,
        mono: Boolean(h.mono),
    };
}

/**
 * Look film en LUT 3D `.cube` (sRGB → sRGB), pour l'ouvrir dans un autre logiciel ou dans Animate.
 * Seule la couleur voyage : négatif, tirage, lumières de tirage, développement, virage, balance,
 * saturation, dosage. Le grain, la halation, la diffusion, le vignettage et l'usure sont spatiaux
 * ou animés : une LUT ne peut pas les porter. Ordre standard : rouge le plus rapide.
 */
export function bakeFilmCubeText(rawSettings = {}, { size = 33, title = 'Film Kaona' } = {}) {
    const n = Math.max(2, Math.min(65, Math.round(Number(size) || 33)));
    const s = normalizeFilmSettings({ ...rawSettings, enabled: true });
    const model = buildFilmModel(s);
    const safeTitle = String(title || 'Film Kaona').replace(/["\r\n]/g, ' ').slice(0, 120);
    const lines = [
        `TITLE "${safeTitle}"`,
        '# Kaona Frame : look film (couleur seule ; grain, halation, diffusion et vignettage non inclus)',
        `LUT_3D_SIZE ${n}`,
        'DOMAIN_MIN 0.0 0.0 0.0',
        'DOMAIN_MAX 1.0 1.0 1.0',
    ];
    for (let b = 0; b < n; b++) {
        for (let g = 0; g < n; g++) {
            for (let r = 0; r < n; r++) {
                const o = evaluateFilmPixel([r / (n - 1), g / (n - 1), b / (n - 1)], s, { model });
                lines.push(`${o[0].toFixed(6)} ${o[1].toFixed(6)} ${o[2].toFixed(6)}`);
            }
        }
    }
    return `${lines.join('\n')}\n`;
}
