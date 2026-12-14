// Kaona Frame — plugin « Objectif » : caractère d'objectifs simulés (profils Kaona originaux).
//
// Chaque profil décrit les défauts d'une famille d'optiques : distorsion radiale (k1, k2),
// aberration chromatique latérale (le rouge et le bleu ne tombent pas à la même distance du
// centre), vignettage (exposant d'atténuation), dominante colorée des bords, perte de piqué dans
// le champ, coma (traînée radiale des points vers les bords) et bloom (voile de lumière parasite
// dans les verres, réalisé par la pyramide de la diffusion). « Overdrive » (amount) exagère tout ;
// le décentrage (whack) déplace le centre optique, comme un objectif mal monté ou un tilt.

export const LENS_PROFILES = Object.freeze([
    {
        id: 'spherique-50', fr: 'Sphérique 50 ancien', en: 'Vintage spherical 50',
        noteFr: 'Optique des années 70 : coins tendres, léger halo, vignettage chaud.',
        noteEn: '70s glass: soft corners, gentle glow, warm vignette.',
        k1: -0.025, k2: 0, ca: 0.0016, vignette: 0.45, falloff: 2.2, cast: [1.04, 1.0, 0.94], castAmt: 0.5,
        field: 0.55, coma: 0.35, bloom: { f: 0.06, r: 0.018 },
    },
    {
        id: 'anamorphique-40', fr: 'Anamorphique 40', en: 'Anamorphic 40',
        noteFr: 'Barillet marqué, bords cyan, piqué qui chute vers les côtés.',
        noteEn: 'Pronounced barrel, cyan edges, sharpness falling off to the sides.',
        k1: -0.06, k2: 0.008, ca: 0.0026, vignette: 0.5, falloff: 2.6, cast: [0.94, 1.0, 1.06], castAmt: 0.6,
        field: 0.7, coma: 0.5, bloom: { f: 0.05, r: 0.012 },
    },
    {
        id: 'grand-angle-24', fr: 'Grand-angle 24', en: 'Wide 24',
        noteFr: 'Perspective large, barillet, aberration aux bords, coins sombres.',
        noteEn: 'Wide perspective, barrel, edge aberration, dark corners.',
        k1: -0.09, k2: 0.012, ca: 0.003, vignette: 0.6, falloff: 1.8, cast: [1, 1, 1], castAmt: 0,
        field: 0.35, coma: 0.3, bloom: { f: 0.02, r: 0.01 },
    },
    {
        id: 'portrait-85', fr: 'Portrait 85 doux', en: 'Soft portrait 85',
        noteFr: 'Rendu doux et lumineux, centre net, hautes lumières qui fleurissent.',
        noteEn: 'Soft luminous rendering, sharp centre, blooming highlights.',
        k1: 0.01, k2: 0, ca: 0.001, vignette: 0.3, falloff: 2.4, cast: [1.02, 1.0, 0.98], castAmt: 0.3,
        field: 0.2, coma: 0.1, bloom: { f: 0.10, r: 0.03 },
    },
    {
        id: 'zoom-video-90', fr: 'Zoom vidéo années 90', en: '90s video zoom',
        noteFr: 'Franges colorées fortes, léger verdâtre, piqué moyen partout.',
        noteEn: 'Strong colour fringing, slight green cast, average sharpness everywhere.',
        k1: -0.04, k2: 0.01, ca: 0.0042, vignette: 0.35, falloff: 2.0, cast: [0.98, 1.03, 0.98], castAmt: 0.4,
        field: 0.4, coma: 0.2, bloom: { f: 0.04, r: 0.01 },
    },
    {
        id: 'tele-200', fr: 'Téléobjectif 200', en: 'Telephoto 200',
        noteFr: 'Coussinet léger, image dense et nette, vignettage faible.',
        noteEn: 'Slight pincushion, dense sharp image, weak vignette.',
        k1: 0.025, k2: 0, ca: 0.0012, vignette: 0.2, falloff: 2.8, cast: [1, 1, 1], castAmt: 0,
        field: 0.1, coma: 0.05, bloom: { f: 0.015, r: 0.008 },
    },
]);

export const getLensProfile = (id) => LENS_PROFILES.find((p) => p.id === id) || null;

/** Paramètres effectifs d'un réglage d'objectif (null si aucun). */
export function lensResponse(lens) {
    const p = getLensProfile(lens?.profile);
    const a = Math.max(0, Number(lens?.amount ?? 1));
    if (!p || a <= 0) return null;
    return {
        k1: p.k1 * a,
        k2: p.k2 * a,
        ca: p.ca * a,
        vignette: Math.min(0.95, p.vignette * a),
        falloff: p.falloff,
        cast: p.cast.map((c) => 1 + (c - 1) * p.castAmt * a),
        field: p.field * a,
        coma: p.coma * a,
        bloom: { f: Math.min(0.4, p.bloom.f * a), r: p.bloom.r },
        center: [0.5 + 0.15 * (lens.whackX || 0), 0.5 + 0.15 * (lens.whackY || 0)],
    };
}

/** Distorsion radiale : rayon source pour un rayon image normalisé `r` (0 centre, 1 coin). */
export function lensDistortRadius(r, k1, k2) {
    const r2 = r * r;
    return r * (1 + k1 * r2 + k2 * r2 * r2);
}

/** Atténuation de vignettage au rayon normalisé `r`. */
export function lensVignette(r, vignette, falloff) {
    return 1 - vignette * Math.pow(Math.min(1, r), falloff);
}
