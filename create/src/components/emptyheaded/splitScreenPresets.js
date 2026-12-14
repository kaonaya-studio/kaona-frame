// =============================================================================
// splitScreenPresets.js — Chantier #3 (Kaona Create v1.9)
// Presets géométriques 1-clic pour Cadrage, Split-Screen (Diptyque / Triptyque /
// Grille 2×2), Pochette Cover Arrondie + Ombre Portée, PIP & Letterbox Cinéma.
// =============================================================================

export const SINGLE_LAYER_FRAMING_PRESETS = [
    {
        id: 'reset',
        label: 'Plein cadre (Reset)',
        icon: '⬜',
        apply: () => ({
            x: 0, y: 0, scale: 1, rotation: 0,
            cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0,
            cornerRadius: 0, edgeFeather: 0, borderWidth: 0, dropShadow: 0,
        }),
    },
    {
        id: 'coverCard',
        label: 'Pochette Cover + Ombre',
        icon: '💿',
        apply: () => ({
            fit: 'contain',
            edge: 'transparent',
            x: 0,
            y: 0.02,
            scale: 0.62,
            rotation: 0,
            cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0,
            cornerRadius: 0.065,
            edgeFeather: 0,
            borderWidth: 0.004,
            borderColor: '#ffffff',
            dropShadow: 0.72,
            shadowColor: '#000000',
            shadowBlur: 0.055,
            shadowOffsetX: 0,
            shadowOffsetY: -0.028,
        }),
    },
    {
        id: 'pipBottomRight',
        label: 'PIP Coin Arrondi',
        icon: '🖼️',
        apply: (aspect = 16 / 9) => ({
            edge: 'transparent',
            x: Number((0.31 * aspect).toFixed(4)),
            y: -0.30,
            scale: 0.30,
            rotation: 0,
            cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0,
            cornerRadius: 0.07,
            edgeFeather: 0,
            borderWidth: 0.008,
            borderColor: '#ffffff',
            dropShadow: 0.68,
            shadowColor: '#000000',
            shadowBlur: 0.045,
            shadowOffsetX: 0,
            shadowOffsetY: -0.02,
        }),
    },
    {
        id: 'cinemaScope',
        label: 'Letterbox 2.39:1',
        icon: '🎞️',
        apply: () => ({
            edge: 'transparent',
            x: 0, y: 0, scale: 1,
            cropTop: 0.125, cropBottom: 0.125, cropLeft: 0, cropRight: 0,
            cornerRadius: 0, edgeFeather: 0, borderWidth: 0, dropShadow: 0,
        }),
    },
    {
        id: 'circleVinyl',
        label: 'Cercle / Médaillon',
        icon: '⭕',
        apply: (aspect = 16 / 9) => {
            const sideCrop = aspect > 1 ? Math.max(0, (1 - 1 / aspect) * 0.5) : 0;
            const vertCrop = aspect < 1 ? Math.max(0, (1 - aspect) * 0.5) : 0;
            return {
                fit: 'cover',
                edge: 'transparent',
                x: 0,
                y: 0,
                scale: 0.68,
                cropLeft: Number(sideCrop.toFixed(4)),
                cropRight: Number(sideCrop.toFixed(4)),
                cropTop: Number(vertCrop.toFixed(4)),
                cropBottom: Number(vertCrop.toFixed(4)),
                cornerRadius: 0.5,
                edgeFeather: 0,
                borderWidth: 0.006,
                borderColor: '#ffffff',
                dropShadow: 0.65,
                shadowBlur: 0.05,
                shadowOffsetX: 0,
                shadowOffsetY: -0.022,
            };
        },
    },
    {
        id: 'softVignetteBlend',
        label: 'Fondu Bords Doux',
        icon: '☁️',
        apply: () => ({
            edge: 'transparent',
            cropTop: 0.04, cropBottom: 0.04, cropLeft: 0.04, cropRight: 0.04,
            cornerRadius: 0.08,
            edgeFeather: 0.12,
            borderWidth: 0,
            dropShadow: 0,
        }),
    },
];

export const MULTI_LAYER_SPLIT_PRESETS = [
    {
        id: 'splitLR',
        label: 'Diptyque Gauche / Droite (50/50)',
        icon: '◧',
        slots: 2,
    },
    {
        id: 'splitTB',
        label: 'Diptyque Haut / Bas',
        icon: '⬒',
        slots: 2,
    },
    {
        id: 'triptych3',
        label: 'Triptyque 3 Colonnes',
        icon: 'lll',
        slots: 3,
    },
    {
        id: 'grid2x2',
        label: 'Grille Collage 2×2',
        icon: '⊞',
        slots: 4,
    },
];

/**
 * Applique une grille Split-Screen / Collage sur les calques visibles du projet
 * (ou duplique automatiquement le calque sélectionné s'il n'y a qu'un seul calque média !).
 */
export function applySplitScreenLayoutToLayers(layers, presetId, stageAspect = 16 / 9, gap = 0.012) {
    if (!Array.isArray(layers) || layers.length === 0) return layers;
    const preset = MULTI_LAYER_SPLIT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return layers;

    // Cible les derniers calques visuels visibles (hors paroles/audio visualizer au sommet)
    const eligibleIndices = [];
    layers.forEach((l, idx) => {
        if (l && l.visible !== false && l.kind !== 'lyrics') {
            eligibleIndices.push(idx);
        }
    });
    if (eligibleIndices.length === 0) return layers;

    let working = layers.map((l) => ({ ...l }));
    // Si l'utilisateur a moins de calques que de cases, clone le dernier calque éligible pour remplir la grille
    while (eligibleIndices.length < preset.slots) {
        const srcIdx = eligibleIndices[eligibleIndices.length - 1];
        const clone = {
            ...working[srcIdx],
            id: `${working[srcIdx].id}-split-${eligibleIndices.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
            name: `${working[srcIdx].name || 'Calque'} (${eligibleIndices.length + 1})`,
        };
        working.push(clone);
        eligibleIndices.push(working.length - 1);
    }

    const chosen = eligibleIndices.slice(-preset.slots);
    const halfGap = gap * 0.5;
    const rad = gap > 0.002 ? 0.028 : 0;

    chosen.forEach((layerIdx, slotIdx) => {
        const basePatch = {
            fit: 'cover',
            edge: 'transparent',
            rotation: 0,
            scale: 1,
            cornerRadius: rad,
            edgeFeather: 0,
            borderWidth: 0,
            dropShadow: gap > 0.002 ? 0.45 : 0,
            shadowBlur: 0.03,
            shadowOffsetX: 0,
            shadowOffsetY: -0.01,
        };

        if (presetId === 'splitLR') {
            const cSide = 0.25 + halfGap * 0.5;
            const xSign = slotIdx === 0 ? -1 : 1;
            working[layerIdx] = {
                ...working[layerIdx],
                ...basePatch,
                x: Number((xSign * (0.25 + halfGap * 0.25) * stageAspect).toFixed(4)),
                y: 0,
                cropLeft: Number(cSide.toFixed(4)),
                cropRight: Number(cSide.toFixed(4)),
                cropTop: Number(halfGap.toFixed(4)),
                cropBottom: Number(halfGap.toFixed(4)),
            };
        } else if (presetId === 'splitTB') {
            const cVert = 0.25 + halfGap * 0.5;
            const ySign = slotIdx === 0 ? 1 : -1;
            working[layerIdx] = {
                ...working[layerIdx],
                ...basePatch,
                x: 0,
                y: Number((ySign * (0.25 + halfGap * 0.25)).toFixed(4)),
                cropLeft: Number(halfGap.toFixed(4)),
                cropRight: Number(halfGap.toFixed(4)),
                cropTop: Number(cVert.toFixed(4)),
                cropBottom: Number(cVert.toFixed(4)),
            };
        } else if (presetId === 'triptych3') {
            const cSide = 1 / 3 + halfGap * 0.5;
            const colOffset = (slotIdx - 1) * (1 / 3);
            working[layerIdx] = {
                ...working[layerIdx],
                ...basePatch,
                x: Number((colOffset * stageAspect).toFixed(4)),
                y: 0,
                cropLeft: Number(cSide.toFixed(4)),
                cropRight: Number(cSide.toFixed(4)),
                cropTop: Number(halfGap.toFixed(4)),
                cropBottom: Number(halfGap.toFixed(4)),
            };
        } else if (presetId === 'grid2x2') {
            const col = slotIdx % 2 === 0 ? -1 : 1;
            const row = slotIdx < 2 ? 1 : -1;
            working[layerIdx] = {
                ...working[layerIdx],
                ...basePatch,
                scale: Number((0.5 - gap).toFixed(4)),
                x: Number((col * 0.25 * stageAspect).toFixed(4)),
                y: Number((row * 0.25).toFixed(4)),
                cropLeft: 0,
                cropRight: 0,
                cropTop: 0,
                cropBottom: 0,
            };
        }
    });

    return working;
}
