// Kaona Frame — mouvements de la pellicule pour la vidéo : gate weave (flottement du cadre dans
// le couloir), scintillement d'exposition et graine du grain, tous calculés à partir du numéro
// d'image et d'une graine. Aucune horloge : un export rend toujours exactement les mêmes images.

/** Hachage entier → [0, 1). */
export function hash01(n) {
    let x = (Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ ((n | 0) >>> 13)) | 0;
    x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
    x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
}

/** Bruit lisse 1D déterministe (valeurs aux entiers, interpolation quintique), ~[-1, 1]. */
export function smoothNoise1d(t, seed = 0) {
    const i = Math.floor(t);
    const f = t - i;
    const u = f * f * f * (f * (f * 6 - 15) + 10);
    const a = hash01(i * 7919 + seed * 104729) * 2 - 1;
    const b = hash01((i + 1) * 7919 + seed * 104729) * 2 - 1;
    return a + (b - a) * u;
}

/** Numéro d'image à partir du temps (cadence fixe), pour l'aperçu comme pour l'export. */
export function frameIndexAt(timeSec, fps = 24) {
    return Math.max(0, Math.floor((Number(timeSec) || 0) * fps + 1e-6));
}

/**
 * Gate weave d'une image : décalage horizontal / vertical (fraction de la hauteur d'image),
 * rotation (radians) et zoom qui cache les bords. Le mouvement mêle une dérive lente (le film qui
 * respire dans le couloir) et une saccade image par image (jeu des griffes), plus fort en
 * vertical, comme sur un vrai projecteur. `gaugeWeave` : facteur du format (8 mm bouge plus).
 */
export function gateWeaveAt(frame, { amount = 0, seed = 1, gaugeWeave = 1 } = {}) {
    const a = Math.max(0, amount) * gaugeWeave;
    if (a <= 0) return { dx: 0, dy: 0, rot: 0, scale: 1 };
    const slowX = smoothNoise1d(frame / 11.3, seed * 3 + 1) * 0.7 + smoothNoise1d(frame / 3.7, seed * 3 + 2) * 0.3;
    const slowY = smoothNoise1d(frame / 9.1, seed * 5 + 3) * 0.6 + smoothNoise1d(frame / 2.9, seed * 5 + 4) * 0.4;
    const jitX = hash01(frame * 31 + seed * 17) * 2 - 1;
    const jitY = hash01(frame * 37 + seed * 19) * 2 - 1;
    const amp = 0.0011 * a;
    const dx = amp * (0.75 * slowX + 0.25 * jitX);
    const dy = amp * 1.35 * (0.55 * slowY + 0.45 * jitY);
    const rot = 0.0009 * a * smoothNoise1d(frame / 13.7, seed * 7 + 5);
    const maxShift = amp * 1.6 + 0.0009 * a * 0.6;
    return { dx, dy, rot, scale: 1 + 2 * maxShift };
}

/**
 * Scintillement : gain d'exposition multiplicatif de l'image (≈ 2^(±amount × 0,06)).
 * Mélange d'une respiration lente et d'une variation image par image.
 */
export function flickerGainAt(frame, { amount = 0, seed = 1 } = {}) {
    if (!(amount > 0)) return 1;
    const slow = smoothNoise1d(frame / 17, seed * 11 + 7);
    const fast = hash01(frame * 53 + seed * 23) * 2 - 1;
    return Math.pow(2, amount * 0.06 * (0.55 * slow + 0.45 * fast));
}

/** Graine du grain pour une image : fixe si le grain n'est pas animé. */
export function grainSeedAt(frame, { seed = 1, animate = true } = {}) {
    const f = animate ? frame : 0;
    return [hash01(f * 97 + seed * 13) * 4096, hash01(f * 89 + seed * 29 + 1) * 4096];
}

/**
 * Respiration de la pellicule (lots, bains et tirage qui varient d'une image à l'autre) :
 * `exposure` = gain commun (diaphragmes très faibles), `shift` = décalage de densité par couche au
 * tirage (dérive de couleur). Lente, avec un léger tremblement image par image. Rien à 0.
 */
export function breathAt(frame, { amount = 0, seed = 1 } = {}) {
    if (!(amount > 0)) return { exposure: 1, shift: [0, 0, 0] };
    const slow = (k) => smoothNoise1d(frame / (19 + 4 * k), seed * 13 + 31 * k + 3);
    const fast = (k) => hash01(frame * (61 + 6 * k) + seed * 41 + k) * 2 - 1;
    const exposure = Math.pow(2, amount * 0.05 * (0.7 * slow(0) + 0.3 * fast(0)));
    const shift = [1, 2, 3].map((k) => amount * 0.012 * (0.75 * slow(k) + 0.25 * fast(k)));
    return { exposure, shift };
}

/** Code du format pour les bords de pellicule (perforations) : 0 aucun, 1 8 mm, 2 16 mm, 3 Super 35, 4 135, 5 65 mm. */
export function overscanGaugeCode(gaugeId) {
    return { '8mm': 1, '16mm': 2, s35: 3, '135': 4, '65mm': 5 }[gaugeId] ?? 0;
}
