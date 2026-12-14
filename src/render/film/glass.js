// Kaona Frame — plugin « Prisme » : un morceau de verre virtuel tenu devant l'objectif.
//
// Le verre est décrit par des formes analytiques dans le plan de l'image (pas de lancer de rayons
// 3D) : chaque forme donne, en chaque point, la part de l'ouverture couverte par le verre et le
// décalage que la réfraction impose aux rayons. On mélange l'image directe et l'image réfractée
// selon cette couverture, ce qui produit les doubles images, fantômes et zones agrandies des
// effets « prisme devant l'objectif ». La dispersion donne un décalage différent au rouge et au
// bleu ; l'ouverture (douceur) floute l'image vue à travers le verre et adoucit ses arêtes, qui
// sont toujours hors de la zone de netteté ; un reflet ajoute l'image miroir à la surface.

export const GLASS_SHAPES = Object.freeze([
    { id: 'prisme', code: 1, fr: 'Prisme', en: 'Prism', noteFr: 'Arête droite : une bande d’image dédoublée et décalée.', noteEn: 'Straight edge: a band of doubled, shifted image.' },
    { id: 'dioptrie', code: 2, fr: 'Dioptrie fendue', en: 'Split diopter', noteFr: 'Une moitié agrandie et nette, l’autre floue.', noteEn: 'One half magnified and sharp, the other soft.' },
    { id: 'fantome', code: 3, fr: 'Fantôme', en: 'Ghost', noteFr: 'Reflet miroir pâle de l’image dans le verre.', noteEn: 'Pale mirrored reflection of the image in the glass.' },
    { id: 'facettes', code: 4, fr: 'Facettes', en: 'Facets', noteFr: 'Verre taillé : plusieurs copies autour du centre.', noteEn: 'Cut glass: several copies around the centre.' },
    { id: 'bulle', code: 5, fr: 'Bulle', en: 'Bubble', noteFr: 'Lentille ronde qui agrandit, liseré coloré au bord.', noteEn: 'Round lens that magnifies, coloured rim.' },
    { id: 'ondulation', code: 6, fr: 'Verre ondulé', en: 'Ripple glass', noteFr: 'Vitre ondulée qui fait onduler l’image.', noteEn: 'Wavy pane that ripples the image.' },
]);

export const GLASS_EDGE_MODES = Object.freeze(['mirror', 'extend', 'soft']);

export const getGlassShape = (id) => GLASS_SHAPES.find((s) => s.id === id) || null;

/**
 * Dérive animée du verre (main qui tient le verre) : décalage de position et d'angle à l'instant
 * `time` (secondes). Déterministe.
 */
export function glassDriftAt(time, drift = 0, speed = 0.3) {
    if (!(drift > 0)) return { dx: 0, dy: 0, dAngle: 0 };
    const t = time * speed * 2 * Math.PI;
    return {
        dx: drift * 0.05 * (Math.sin(t * 0.71) + 0.5 * Math.sin(t * 1.37 + 1.3)),
        dy: drift * 0.05 * (Math.cos(t * 0.53) + 0.5 * Math.sin(t * 1.11 + 0.4)),
        dAngle: drift * 12 * Math.sin(t * 0.41 + 0.7),
    };
}

/** Uniformes du verre : `null` si aucune forme. Angle en degrés dans les réglages, radians ici. */
export function glassUniforms(glass, time = 0) {
    const shape = getGlassShape(glass?.shape);
    if (!shape || !(glass.strength > 0 || glass.reflection > 0)) return null;
    const d = glassDriftAt(time, glass.drift, glass.driftSpeed);
    return {
        code: shape.code,
        a: [glass.x + d.dx, glass.y + d.dy, ((glass.angle + d.dAngle) * Math.PI) / 180, glass.size],
        b: [glass.strength, glass.dispersion, glass.softness, glass.reflection],
        c: [glass.highlightBoost, glass.focusShift, glass.facets, Math.max(0, GLASS_EDGE_MODES.indexOf(glass.edges))],
        time,
    };
}
