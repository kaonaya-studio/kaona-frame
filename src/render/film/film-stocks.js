// Kaona Frame — stocks de film originaux (négatifs, inversibles, noir et blanc) et tirages.
//
// Tous les stocks sont des créations Kaona : leurs paramètres sont choisis pour reproduire des
// comportements photochimiques connus (latitude du négatif, masque orange, coupleurs DIR,
// émulsions tungstène sans couche anti-halo, papiers barytés…), pas pour copier un produit.
//
// Courbe d'une couche (densité en fonction du log10 de l'exposition, 18 % de gris ≈ -0,745) :
//   D(x) = dmin + gamma · [ ts·softplus((x - toe)/ts) - ss·softplus((x - toe - lat)/ss) ]
// `toe` : début de la partie droite, `lat` : latitude (longueur de la partie droite, en log10),
// `ts` / `ss` : douceur du pied et de l'épaule. Pour les tirages, `dmax` remplace `lat`.

const freezeDeep = (o) => {
    Object.values(o).forEach((v) => { if (v && typeof v === 'object') freezeDeep(v); });
    return Object.freeze(o);
};

/** Négatifs couleur, inversibles et noir et blanc. */
export const FILM_STOCKS = freezeDeep([
    {
        id: 'lumen-50d', type: 'negative', iso: 50, balance: 'daylight',
        fr: 'Lumen 50D', en: 'Lumen 50D',
        noteFr: 'Négatif cinéma lumière du jour, grain très fin, couleurs franches et propres.',
        noteEn: 'Daylight cinema negative, very fine grain, clean and honest colour.',
        curves: {
            r: { dmin: 0.24, gamma: 0.60, toe: -2.35, lat: 3.1, ts: 0.28, ss: 0.40 },
            g: { dmin: 0.62, gamma: 0.61, toe: -2.37, lat: 3.1, ts: 0.28, ss: 0.40 },
            b: { dmin: 0.86, gamma: 0.61, toe: -2.32, lat: 3.0, ts: 0.30, ss: 0.38 },
        },
        spectral: [[0.86, 0.12, 0.02], [0.07, 0.82, 0.11], [0.01, 0.10, 0.89]],
        dir: { amount: 0.55, matrix: [[0, 0.55, 0.25], [0.45, 0, 0.45], [0.20, 0.55, 0]] },
        dye: [[0.95, 0.04, 0.01], [0.03, 0.93, 0.04], [0.01, 0.05, 0.94]],
        grain: { rms: [0.020, 0.017, 0.024], size: [7, 6, 8], roughness: 0.30, chroma: 0.55 },
        halation: { amount: 0.35, radius: 90, warmth: 0.65, aura: 0 },
        acutance: 0.25, sharpness: 6,
    },
    {
        id: 'lumen-250d', type: 'negative', iso: 250, balance: 'daylight',
        fr: 'Lumen 250D', en: 'Lumen 250D',
        noteFr: 'Négatif jour polyvalent, contraste un peu plus doux, grain visible mais fin.',
        noteEn: 'Versatile daylight negative, slightly softer contrast, fine visible grain.',
        curves: {
            r: { dmin: 0.25, gamma: 0.58, toe: -2.45, lat: 3.2, ts: 0.30, ss: 0.42 },
            g: { dmin: 0.63, gamma: 0.59, toe: -2.47, lat: 3.2, ts: 0.30, ss: 0.42 },
            b: { dmin: 0.88, gamma: 0.59, toe: -2.42, lat: 3.1, ts: 0.32, ss: 0.40 },
        },
        spectral: [[0.85, 0.13, 0.02], [0.08, 0.81, 0.11], [0.01, 0.11, 0.88]],
        dir: { amount: 0.50, matrix: [[0, 0.55, 0.25], [0.45, 0, 0.45], [0.20, 0.55, 0]] },
        dye: [[0.95, 0.04, 0.01], [0.03, 0.93, 0.04], [0.01, 0.05, 0.94]],
        grain: { rms: [0.027, 0.023, 0.032], size: [9, 8, 11], roughness: 0.36, chroma: 0.55 },
        halation: { amount: 0.40, radius: 95, warmth: 0.65, aura: 0 },
        acutance: 0.22, sharpness: 7,
    },
    {
        id: 'nocturne-200t', type: 'negative', iso: 200, balance: 'tungsten',
        fr: 'Nocturne 200T', en: 'Nocturne 200T',
        noteFr: 'Négatif tungstène, ombres profondes un peu froides, peaux chaudes.',
        noteEn: 'Tungsten negative, deep slightly cool shadows, warm skin.',
        curves: {
            r: { dmin: 0.23, gamma: 0.59, toe: -2.40, lat: 3.2, ts: 0.29, ss: 0.42 },
            g: { dmin: 0.61, gamma: 0.60, toe: -2.42, lat: 3.2, ts: 0.29, ss: 0.42 },
            b: { dmin: 0.85, gamma: 0.60, toe: -2.39, lat: 3.1, ts: 0.31, ss: 0.40 },
        },
        spectral: [[0.85, 0.13, 0.02], [0.07, 0.82, 0.11], [0.02, 0.11, 0.87]],
        dir: { amount: 0.55, matrix: [[0, 0.60, 0.20], [0.45, 0, 0.45], [0.25, 0.50, 0]] },
        dye: [[0.95, 0.04, 0.01], [0.03, 0.93, 0.04], [0.01, 0.05, 0.94]],
        grain: { rms: [0.025, 0.021, 0.030], size: [8, 7, 10], roughness: 0.34, chroma: 0.55 },
        halation: { amount: 0.45, radius: 100, warmth: 0.63, aura: 0 },
        acutance: 0.22, sharpness: 7,
    },
    {
        id: 'nocturne-500t', type: 'negative', iso: 500, balance: 'tungsten',
        fr: 'Nocturne 500T', en: 'Nocturne 500T',
        noteFr: 'Négatif tungstène rapide : grain présent, pied doux, nuits riches.',
        noteEn: 'Fast tungsten negative: present grain, soft toe, rich nights.',
        curves: {
            r: { dmin: 0.26, gamma: 0.56, toe: -2.60, lat: 3.3, ts: 0.34, ss: 0.45 },
            g: { dmin: 0.64, gamma: 0.57, toe: -2.62, lat: 3.3, ts: 0.34, ss: 0.45 },
            b: { dmin: 0.90, gamma: 0.57, toe: -2.58, lat: 3.2, ts: 0.36, ss: 0.43 },
        },
        spectral: [[0.84, 0.14, 0.02], [0.08, 0.80, 0.12], [0.02, 0.12, 0.86]],
        dir: { amount: 0.50, matrix: [[0, 0.60, 0.20], [0.45, 0, 0.45], [0.25, 0.50, 0]] },
        dye: [[0.94, 0.05, 0.01], [0.03, 0.92, 0.05], [0.01, 0.06, 0.93]],
        grain: { rms: [0.036, 0.031, 0.042], size: [11, 10, 13], roughness: 0.45, chroma: 0.6 },
        halation: { amount: 0.50, radius: 110, warmth: 0.63, aura: 0 },
        acutance: 0.20, sharpness: 8,
    },
    {
        id: 'neon-800t', type: 'negative', iso: 800, balance: 'tungsten',
        fr: 'Néon 800T', en: 'Neon 800T',
        noteFr: 'Tungstène sans couche anti-halo : halos rouges larges autour des néons, grain vif.',
        noteEn: 'Tungsten stock without anti-halation backing: wide red halos around lights, lively grain.',
        curves: {
            r: { dmin: 0.18, gamma: 0.55, toe: -2.70, lat: 3.3, ts: 0.36, ss: 0.45 },
            g: { dmin: 0.52, gamma: 0.56, toe: -2.72, lat: 3.3, ts: 0.36, ss: 0.45 },
            b: { dmin: 0.78, gamma: 0.56, toe: -2.68, lat: 3.2, ts: 0.38, ss: 0.43 },
        },
        spectral: [[0.84, 0.14, 0.02], [0.08, 0.80, 0.12], [0.02, 0.12, 0.86]],
        dir: { amount: 0.55, matrix: [[0, 0.60, 0.20], [0.45, 0, 0.45], [0.25, 0.50, 0]] },
        dye: [[0.94, 0.05, 0.01], [0.03, 0.92, 0.05], [0.01, 0.06, 0.93]],
        grain: { rms: [0.042, 0.036, 0.048], size: [12, 11, 14], roughness: 0.5, chroma: 0.65 },
        halation: { amount: 1.0, radius: 140, warmth: 0.37, aura: 0.6 },
        acutance: 0.18, sharpness: 9,
    },
    {
        id: 'portrait-400', type: 'negative', iso: 400, balance: 'daylight',
        fr: 'Portrait 400', en: 'Portrait 400',
        noteFr: 'Négatif photo pour la peau : contraste bas, pastels, hautes lumières très douces.',
        noteEn: 'Photo negative made for skin: low contrast, pastels, very gentle highlights.',
        curves: {
            r: { dmin: 0.26, gamma: 0.53, toe: -2.55, lat: 3.4, ts: 0.36, ss: 0.50 },
            g: { dmin: 0.64, gamma: 0.54, toe: -2.52, lat: 3.4, ts: 0.36, ss: 0.50 },
            b: { dmin: 0.88, gamma: 0.54, toe: -2.48, lat: 3.3, ts: 0.38, ss: 0.48 },
        },
        spectral: [[0.82, 0.16, 0.02], [0.09, 0.78, 0.13], [0.02, 0.13, 0.85]],
        dir: { amount: 0.35, matrix: [[0, 0.45, 0.25], [0.35, 0, 0.40], [0.20, 0.45, 0]] },
        dye: [[0.94, 0.05, 0.01], [0.04, 0.92, 0.04], [0.01, 0.06, 0.93]],
        grain: { rms: [0.030, 0.026, 0.034], size: [9, 8, 11], roughness: 0.38, chroma: 0.5 },
        halation: { amount: 0.30, radius: 90, warmth: 0.67, aura: 0 },
        acutance: 0.15, sharpness: 8,
    },
    {
        id: 'studio-160', type: 'negative', iso: 160, balance: 'daylight',
        fr: 'Studio 160', en: 'Studio 160',
        noteFr: 'Négatif photo neutre, peaux naturelles, saturation retenue.',
        noteEn: 'Neutral photo negative, natural skin, restrained saturation.',
        curves: {
            r: { dmin: 0.25, gamma: 0.57, toe: -2.40, lat: 3.2, ts: 0.32, ss: 0.45 },
            g: { dmin: 0.63, gamma: 0.58, toe: -2.40, lat: 3.2, ts: 0.32, ss: 0.45 },
            b: { dmin: 0.87, gamma: 0.58, toe: -2.38, lat: 3.1, ts: 0.33, ss: 0.44 },
        },
        spectral: [[0.84, 0.14, 0.02], [0.08, 0.80, 0.12], [0.01, 0.11, 0.88]],
        dir: { amount: 0.42, matrix: [[0, 0.50, 0.25], [0.40, 0, 0.40], [0.20, 0.50, 0]] },
        dye: [[0.95, 0.04, 0.01], [0.03, 0.93, 0.04], [0.01, 0.05, 0.94]],
        grain: { rms: [0.024, 0.020, 0.028], size: [8, 7, 9], roughness: 0.32, chroma: 0.5 },
        halation: { amount: 0.30, radius: 90, warmth: 0.65, aura: 0 },
        acutance: 0.2, sharpness: 7,
    },
    {
        id: 'rue-200', type: 'negative', iso: 200, balance: 'daylight',
        fr: 'Rue 200', en: 'Street 200',
        noteFr: 'Négatif grand public : chaud, saturé, contrasté, grain franc. Souvenirs d’été.',
        noteEn: 'Consumer negative: warm, saturated, contrasty, honest grain. Summer memories.',
        curves: {
            r: { dmin: 0.27, gamma: 0.66, toe: -2.30, lat: 2.9, ts: 0.28, ss: 0.36 },
            g: { dmin: 0.66, gamma: 0.67, toe: -2.26, lat: 2.9, ts: 0.28, ss: 0.36 },
            b: { dmin: 0.90, gamma: 0.67, toe: -2.20, lat: 2.8, ts: 0.30, ss: 0.34 },
        },
        spectral: [[0.88, 0.10, 0.02], [0.07, 0.83, 0.10], [0.02, 0.10, 0.88]],
        dir: { amount: 0.75, matrix: [[0, 0.60, 0.25], [0.50, 0, 0.50], [0.25, 0.60, 0]] },
        dye: [[0.94, 0.05, 0.01], [0.03, 0.92, 0.05], [0.01, 0.06, 0.93]],
        grain: { rms: [0.034, 0.030, 0.040], size: [10, 9, 12], roughness: 0.45, chroma: 0.65 },
        halation: { amount: 0.40, radius: 100, warmth: 0.67, aura: 0 },
        acutance: 0.3, sharpness: 8,
    },
    {
        id: 'vif-100r', type: 'reversal', iso: 100, balance: 'daylight',
        fr: 'Vif 100R (inversible)', en: 'Vivid 100R (reversal)',
        noteFr: 'Diapositive : contraste fort, bleus profonds, noirs denses, latitude étroite.',
        noteEn: 'Slide film: strong contrast, deep blues, dense blacks, narrow latitude.',
        curves: {
            r: { dmin: 0.10, gamma: 1.70, toe: -1.62, lat: 1.85, ts: 0.18, ss: 0.20 },
            g: { dmin: 0.10, gamma: 1.72, toe: -1.62, lat: 1.85, ts: 0.18, ss: 0.20 },
            b: { dmin: 0.12, gamma: 1.76, toe: -1.60, lat: 1.85, ts: 0.17, ss: 0.20 },
        },
        spectral: [[0.88, 0.10, 0.02], [0.06, 0.84, 0.10], [0.01, 0.09, 0.90]],
        dir: { amount: 0.60, matrix: [[0, 0.55, 0.30], [0.45, 0, 0.45], [0.30, 0.55, 0]] },
        dye: [[0.93, 0.05, 0.02], [0.03, 0.92, 0.05], [0.01, 0.07, 0.92]],
        grain: { rms: [0.014, 0.012, 0.016], size: [7, 6, 8], roughness: 0.28, chroma: 0.5 },
        halation: { amount: 0.25, radius: 80, warmth: 0.70, aura: 0 },
        acutance: 0.3, sharpness: 6,
    },
    {
        id: 'douce-200r', type: 'reversal', iso: 200, balance: 'daylight',
        fr: 'Douce 200R (inversible)', en: 'Soft 200R (reversal)',
        noteFr: 'Diapositive plus douce et chaude, verts tendres, idéale pour la lumière d’hiver.',
        noteEn: 'Softer, warmer slide film, tender greens, lovely in winter light.',
        curves: {
            r: { dmin: 0.12, gamma: 1.50, toe: -1.70, lat: 2.05, ts: 0.22, ss: 0.24 },
            g: { dmin: 0.12, gamma: 1.48, toe: -1.70, lat: 2.05, ts: 0.22, ss: 0.24 },
            b: { dmin: 0.15, gamma: 1.44, toe: -1.66, lat: 2.0, ts: 0.22, ss: 0.24 },
        },
        spectral: [[0.86, 0.12, 0.02], [0.07, 0.82, 0.11], [0.02, 0.10, 0.88]],
        dir: { amount: 0.45, matrix: [[0, 0.50, 0.30], [0.40, 0, 0.40], [0.25, 0.50, 0]] },
        dye: [[0.93, 0.05, 0.02], [0.03, 0.92, 0.05], [0.01, 0.07, 0.92]],
        grain: { rms: [0.018, 0.016, 0.021], size: [8, 7, 9], roughness: 0.32, chroma: 0.5 },
        halation: { amount: 0.25, radius: 85, warmth: 0.70, aura: 0 },
        acutance: 0.25, sharpness: 7,
    },
    {
        id: 'argent-100', type: 'bw', iso: 100, balance: 'daylight',
        fr: 'Argent 100 (N&B)', en: 'Argent 100 (B&W)',
        noteFr: 'Noir et blanc panchromatique à grain fin, gris longs et nuancés.',
        noteEn: 'Fine-grain panchromatic black and white, long nuanced greys.',
        bwWeights: [0.30, 0.56, 0.14],
        curves: { k: { dmin: 0.20, gamma: 0.64, toe: -2.40, lat: 3.0, ts: 0.28, ss: 0.40 } },
        grain: { rms: [0.022, 0.022, 0.022], size: [7, 7, 7], roughness: 0.32, chroma: 0 },
        halation: { amount: 0.25, radius: 80, warmth: 1, aura: 0, mono: true },
        acutance: 0.35, sharpness: 6,
    },
    {
        id: 'argent-400', type: 'bw', iso: 400, balance: 'daylight',
        fr: 'Argent 400 (N&B)', en: 'Argent 400 (B&W)',
        noteFr: 'Noir et blanc de reportage : contraste franc, grain présent, noirs pleins.',
        noteEn: 'Reportage black and white: punchy contrast, present grain, full blacks.',
        bwWeights: [0.34, 0.52, 0.14],
        curves: { k: { dmin: 0.24, gamma: 0.70, toe: -2.55, lat: 2.9, ts: 0.30, ss: 0.38 } },
        grain: { rms: [0.040, 0.040, 0.040], size: [11, 11, 11], roughness: 0.48, chroma: 0 },
        halation: { amount: 0.30, radius: 90, warmth: 1, aura: 0, mono: true },
        acutance: 0.45, sharpness: 8,
    },
    {
        id: 'argent-3200', type: 'bw', iso: 3200, balance: 'daylight',
        fr: 'Argent 3200 (N&B)', en: 'Argent 3200 (B&W)',
        noteFr: 'Très haute sensibilité : grain énorme et vivant, pied très doux.',
        noteEn: 'Very high speed: huge living grain, very soft toe.',
        bwWeights: [0.36, 0.50, 0.14],
        curves: { k: { dmin: 0.32, gamma: 0.62, toe: -2.85, lat: 3.0, ts: 0.40, ss: 0.42 } },
        grain: { rms: [0.065, 0.065, 0.065], size: [17, 17, 17], roughness: 0.62, chroma: 0 },
        halation: { amount: 0.35, radius: 110, warmth: 1, aura: 0, mono: true },
        acutance: 0.3, sharpness: 12,
    },
    {
        id: 'ortho-80', type: 'bw', iso: 80, balance: 'daylight',
        fr: 'Ortho 80 (N&B orthochromatique)', en: 'Ortho 80 (orthochromatic B&W)',
        noteFr: 'Aveugle au rouge : lèvres et peaux sombres, ciels clairs, look ancien.',
        noteEn: 'Red-blind: dark lips and skin, pale skies, an old-world look.',
        bwWeights: [0.03, 0.52, 0.45],
        curves: { k: { dmin: 0.18, gamma: 0.74, toe: -2.30, lat: 2.8, ts: 0.26, ss: 0.36 } },
        grain: { rms: [0.020, 0.020, 0.020], size: [7, 7, 7], roughness: 0.3, chroma: 0 },
        halation: { amount: 0.25, radius: 80, warmth: 1, aura: 0, mono: true },
        acutance: 0.5, sharpness: 6,
    },
]);

/** Tirages : films de projection, papiers couleur, papiers noir et blanc. */
export const PRINT_STOCKS = freezeDeep([
    {
        id: 'projection', type: 'color', fr: 'Projection cinéma', en: 'Cinema projection',
        noteFr: 'Copie de projection : noirs profonds, ombres froides, hautes lumières chaudes.',
        noteEn: 'Projection print: deep blacks, cool shadows, warm highlights.',
        curves: {
            r: { dmin: 0.06, gamma: 2.25, dmax: 3.9, ts: 0.17, ss: 0.22 },
            g: { dmin: 0.06, gamma: 2.25, dmax: 3.8, ts: 0.17, ss: 0.24 },
            b: { dmin: 0.07, gamma: 2.24, dmax: 3.4, ts: 0.21, ss: 0.33 },
        },
        dye: [[0.93, 0.06, 0.01], [0.04, 0.91, 0.05], [0.01, 0.08, 0.91]],
        flare: 0.004,
        white: 0.93,
    },
    {
        id: 'projection-douce', type: 'color', fr: 'Projection douce', en: 'Soft projection',
        noteFr: 'Tirage moins contrasté, noirs ouverts, couleurs plus calmes.',
        noteEn: 'Lower-contrast print, open blacks, calmer colour.',
        curves: {
            r: { dmin: 0.06, gamma: 1.95, dmax: 3.2, ts: 0.20, ss: 0.30 },
            g: { dmin: 0.06, gamma: 1.95, dmax: 3.3, ts: 0.20, ss: 0.30 },
            b: { dmin: 0.07, gamma: 1.98, dmax: 3.1, ts: 0.18, ss: 0.34 },
        },
        dye: [[0.93, 0.06, 0.01], [0.04, 0.91, 0.05], [0.01, 0.08, 0.91]],
        flare: 0.008,
        white: 0.90,
    },
    {
        id: 'projection-dense', type: 'color', fr: 'Projection dense', en: 'Dense projection',
        noteFr: 'Tirage très contrasté et saturé, pour les nuits et les contre-jours.',
        noteEn: 'High-contrast, saturated print for nights and backlight.',
        curves: {
            r: { dmin: 0.06, gamma: 2.55, dmax: 4.0, ts: 0.15, ss: 0.22 },
            g: { dmin: 0.06, gamma: 2.55, dmax: 4.0, ts: 0.15, ss: 0.22 },
            b: { dmin: 0.07, gamma: 2.62, dmax: 3.8, ts: 0.13, ss: 0.26 },
        },
        dye: [[0.94, 0.05, 0.01], [0.03, 0.93, 0.04], [0.01, 0.07, 0.92]],
        flare: 0.002,
        white: 0.96,
    },
    {
        id: 'papier-lustre', type: 'color', fr: 'Papier couleur lustré', en: 'Lustre colour paper',
        noteFr: 'Tirage papier : blancs crémeux, noirs de papier, rendu « album ».',
        noteEn: 'Paper print: creamy whites, paper blacks, an album feel.',
        curves: {
            r: { dmin: 0.08, gamma: 1.90, dmax: 2.30, ts: 0.20, ss: 0.26 },
            g: { dmin: 0.08, gamma: 1.90, dmax: 2.30, ts: 0.20, ss: 0.26 },
            b: { dmin: 0.10, gamma: 1.94, dmax: 2.20, ts: 0.18, ss: 0.28 },
        },
        dye: [[0.92, 0.07, 0.01], [0.04, 0.90, 0.06], [0.01, 0.09, 0.90]],
        flare: 0.005,
        white: 0.92,
    },
    {
        id: 'papier-mat', type: 'color', fr: 'Papier couleur mat', en: 'Matte colour paper',
        noteFr: 'Papier mat : noirs laiteux, contraste bas, pastels.',
        noteEn: 'Matte paper: milky blacks, low contrast, pastels.',
        curves: {
            r: { dmin: 0.09, gamma: 1.70, dmax: 1.75, ts: 0.22, ss: 0.30 },
            g: { dmin: 0.09, gamma: 1.70, dmax: 1.75, ts: 0.22, ss: 0.30 },
            b: { dmin: 0.11, gamma: 1.72, dmax: 1.70, ts: 0.20, ss: 0.32 },
        },
        dye: [[0.92, 0.07, 0.01], [0.04, 0.90, 0.06], [0.01, 0.09, 0.90]],
        flare: 0.014,
        white: 0.88,
    },
    {
        id: 'baryte-neutre', type: 'bw', fr: 'Baryté neutre', en: 'Neutral fibre paper',
        noteFr: 'Papier baryté noir et blanc neutre.',
        noteEn: 'Neutral fibre-based black and white paper.',
        curves: {
            r: { dmin: 0.07, gamma: 1.95, dmax: 2.25, ts: 0.18, ss: 0.24 },
            g: { dmin: 0.07, gamma: 1.95, dmax: 2.25, ts: 0.18, ss: 0.24 },
            b: { dmin: 0.07, gamma: 1.95, dmax: 2.25, ts: 0.18, ss: 0.24 },
        },
        flare: 0.004,
        white: 0.93,
    },
    {
        id: 'baryte-chaud', type: 'bw', fr: 'Baryté ton chaud', en: 'Warm-tone fibre paper',
        noteFr: 'Papier chaud : noirs bruns, blancs ivoire.',
        noteEn: 'Warm-tone paper: brown blacks, ivory whites.',
        curves: {
            r: { dmin: 0.06, gamma: 1.88, dmax: 2.10, ts: 0.19, ss: 0.26 },
            g: { dmin: 0.08, gamma: 1.92, dmax: 2.20, ts: 0.19, ss: 0.25 },
            b: { dmin: 0.12, gamma: 2.00, dmax: 2.35, ts: 0.18, ss: 0.24 },
        },
        flare: 0.005,
        white: 0.91,
    },
    {
        id: 'selenium', type: 'bw', fr: 'Virage sélénium', en: 'Selenium toned',
        noteFr: 'Noirs froids légèrement pourpres, Dmax renforcé.',
        noteEn: 'Cool, slightly purple blacks, boosted Dmax.',
        curves: {
            r: { dmin: 0.07, gamma: 2.02, dmax: 2.45, ts: 0.18, ss: 0.22 },
            g: { dmin: 0.07, gamma: 2.05, dmax: 2.55, ts: 0.18, ss: 0.22 },
            b: { dmin: 0.07, gamma: 1.98, dmax: 2.35, ts: 0.18, ss: 0.22 },
        },
        flare: 0.003,
        white: 0.94,
    },
]);

/** Format de pellicule : hauteur d'image en millimètres (fixe l'échelle du grain et de la halation). */
export const FILM_GAUGES = freezeDeep([
    { id: '8mm', fr: '8 mm', en: '8 mm', heightMm: 4.0, weave: 2.4 },
    { id: '16mm', fr: '16 mm', en: '16 mm', heightMm: 7.4, weave: 1.6 },
    { id: 's35', fr: 'Super 35', en: 'Super 35', heightMm: 18.7, weave: 1.0 },
    { id: '135', fr: '135 photo (24×36)', en: '135 still (24×36)', heightMm: 24.0, weave: 0.6 },
    { id: '65mm', fr: '65 mm', en: '65 mm', heightMm: 48.6, weave: 0.4 },
    { id: '120', fr: '120 moyen format', en: '120 medium format', heightMm: 56.0, weave: 0 },
]);

export const getFilmStock = (id) => FILM_STOCKS.find((s) => s.id === id) || FILM_STOCKS[0];
export const getPrintStock = (id) => PRINT_STOCKS.find((s) => s.id === id) || PRINT_STOCKS[0];
export const getFilmGauge = (id) => FILM_GAUGES.find((g) => g.id === id) || FILM_GAUGES[2];

/** Tirage par défaut d'un stock (noir et blanc → baryté, couleur → projection). */
export function defaultPrintFor(stockId) {
    const s = getFilmStock(stockId);
    return s.type === 'bw' ? 'baryte-neutre' : 'projection';
}
