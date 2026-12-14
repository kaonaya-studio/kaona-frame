// Kaona Frame — plugin « Diffusion » : filtres de diffusion optiques simulés (équivalent maison
// des filtres de brume / brouillard / satin placés devant l'objectif).
//
// Un filtre de diffusion dévie une fraction de la lumière vers une tache étalée : un cœur étroit
// (la lueur collée aux hautes lumières) et un halo large (le voile qui remonte les ombres). On
// modélise sa réponse impulsionnelle comme une somme de composantes gaussiennes, réalisée sur le
// GPU par une pyramide de flous pondérés. L'énergie est conservée : la lumière diffusée est
// prélevée sur l'image, pas ajoutée. Les variantes « noires » absorbent une partie de la lumière
// déviée (moins de voile, plus de contraste). Les rayons sont exprimés en fraction de la hauteur
// d'image pour un 50 mm sur Super 35 ; la focale les met à l'échelle (champ plus étroit → tache
// relativement plus grande).

/** Forces proposées (comme les grades des filtres réels). */
export const DIFFUSION_STRENGTHS = Object.freeze([
    { value: 0.125, label: '1/8' },
    { value: 0.25, label: '1/4' },
    { value: 0.5, label: '1/2' },
    { value: 1, label: '1' },
    { value: 2, label: '2' },
]);

/** Familles Kaona. `parts` : composantes { r (fraction de hauteur), f (fraction de lumière) } à la force 1. */
export const DIFFUSION_FAMILIES = Object.freeze([
    {
        id: 'brume', fr: 'Brume', en: 'Mist',
        noteFr: 'Lueur douce autour des hautes lumières et léger voile : le grand classique cinéma.',
        noteEn: 'Soft glow around highlights with a light veil: the cinema classic.',
        parts: [{ r: 0.004, f: 0.10 }, { r: 0.028, f: 0.12 }, { r: 0.11, f: 0.05 }], absorb: 0, highlights: 0.4,
    },
    {
        id: 'brume-noire', fr: 'Brume noire', en: 'Black mist',
        noteFr: 'La lueur sans le voile : noirs conservés, contraste presque intact.',
        noteEn: 'The glow without the veil: blacks kept, contrast nearly intact.',
        parts: [{ r: 0.0035, f: 0.12 }, { r: 0.022, f: 0.07 }, { r: 0.09, f: 0.012 }], absorb: 0.3, highlights: 0.6,
    },
    {
        id: 'satin', fr: 'Satin', en: 'Satin',
        noteFr: 'Adoucit la peau et les détails fins, halo discret.',
        noteEn: 'Softens skin and fine detail, discreet halo.',
        parts: [{ r: 0.0018, f: 0.26 }, { r: 0.014, f: 0.06 }], absorb: 0.05, highlights: 0.2,
    },
    {
        id: 'brouillard', fr: 'Brouillard', en: 'Fog',
        noteFr: 'Voile atmosphérique large : contraste abaissé, lumière qui baigne la scène.',
        noteEn: 'Wide atmospheric veil: lowered contrast, light that bathes the scene.',
        parts: [{ r: 0.05, f: 0.16 }, { r: 0.2, f: 0.24 }], absorb: 0, highlights: 0.1,
    },
    {
        id: 'velours', fr: 'Velours', en: 'Velvet',
        noteFr: 'Flou de douceur sur toute l’image, comme un filtre de flou artistique.',
        noteEn: 'Soft focus over the whole image, like an artistic softening filter.',
        parts: [{ r: 0.0024, f: 0.36 }, { r: 0.012, f: 0.06 }], absorb: 0, highlights: 0.1,
    },
    {
        id: 'givre', fr: 'Givre', en: 'Frost',
        noteFr: 'Scintillement serré des points lumineux, image presque nette.',
        noteEn: 'Tight sparkle on bright points, image almost sharp.',
        parts: [{ r: 0.0014, f: 0.06 }, { r: 0.007, f: 0.06 }], absorb: 0, highlights: 1.6,
    },
]);

export const getDiffusionFamily = (id) => DIFFUSION_FAMILIES.find((f) => f.id === id) || null;

/** Sigma effectif (en px pleine résolution) du niveau `k` de la pyramide (k = 0 : l'image elle-même). */
export const pyramidLevelSigma = (k) => (k <= 0 ? 0 : 0.85 * Math.pow(2, k));

/**
 * Poids par niveau de pyramide approchant une gaussienne d'écart-type `radiusPx`.
 * Renvoie un tableau de `levels + 1` poids (index 0 = image non floutée) de somme 1.
 */
export function pyramidWeightsForRadius(radiusPx, levels) {
    const w = new Array(levels + 1).fill(0);
    const r = Math.max(0, radiusPx);
    if (r < 0.6) { w[0] = 1; return w; }
    const lr = Math.log2(r);
    let sum = 0;
    for (let k = 1; k <= levels; k++) {
        const d = (lr - Math.log2(pyramidLevelSigma(k))) / 0.75;
        w[k] = Math.exp(-0.5 * d * d);
        sum += w[k];
    }
    if (r < pyramidLevelSigma(1)) {
        const t = (r - 0.6) / (pyramidLevelSigma(1) - 0.6);
        w[0] = 1 - t;
        for (let k = 1; k <= levels; k++) w[k] = (w[k] / sum) * t;
        return w;
    }
    for (let k = 1; k <= levels; k++) w[k] /= sum;
    return w;
}

/**
 * Réponse d'un réglage de diffusion pour une image de `heightPx` px : fraction diffusée totale,
 * absorption, poids de pyramide (somme 1) et renfort des hautes lumières.
 */
export function diffusionResponse(diffusion, heightPx, levels) {
    const fam = getDiffusionFamily(diffusion?.family);
    if (!fam || !(diffusion.strength > 0) || !(diffusion.intensity > 0)) return null;
    const st = diffusion.strength;
    const fScale = Math.pow(st, 0.8) * diffusion.intensity;
    const rScale = Math.pow(st, 0.35) * ((diffusion.focal || 50) / 50);
    const weights = new Array(levels + 1).fill(0);
    let total = 0;
    for (const p of fam.parts) {
        const f = Math.min(0.9, p.f * fScale);
        const w = pyramidWeightsForRadius(p.r * rScale * heightPx, levels);
        for (let k = 0; k <= levels; k++) weights[k] += f * w[k];
        total += f;
    }
    total = Math.min(0.92, total);
    const sumW = weights.reduce((a, b) => a + b, 0) || 1;
    return {
        fraction: total,
        absorb: fam.absorb,
        weights: weights.map((v) => v / sumW),
        highlights: fam.highlights + (diffusion.highlights || 0),
        edges: diffusion.edges || 'extend',
    };
}

/** Réglage complet d'un filtre (pour un look ou le menu Plugins). */
export function diffusionPreset(family, strength = 0.25, extra = {}) {
    return { family, strength, intensity: 1, focal: 50, highlights: 0, edges: 'extend', ...extra };
}
