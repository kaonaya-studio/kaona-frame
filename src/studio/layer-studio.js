// Moteur et Interface de la Facette « Atelier Calques »
// pour Kaona Darkroom v0.3.0.
//
// Fonctionnalités clés :
// - Pile multi-calques non-destructive : Calques Pixellisés (Raster), Calques de Réglage (Luminosité/Contraste,
//   Courbe/Niveaux, Vibrance/TSL, Inversion, Virage Cinéma), Calques de Texte Vectoriel (T), Calques de Forme (U),
//   Masques de fusion par calque et Styles de calque (Ombre portée, Contour).
// - 16 Modes de Fusion compatibles .PSD (8BPS).
// - Outils interactifs : Déplacement/Échelle (V), Sélection (M), Sélection IA Locale Sujet/Ciel/Baguette (W),
//   Pinceau lissé (B), Gomme / Peinture sur Masque (E), Correcteur de taches & Tampon (J), Fluidité (X),
//   Dégradé (G), Texte (T), Formes (U), Pipette (I).
// - Import & Export natif de vrais fichiers multi-calques (.PSD).

import {
    encodePsdDocument,
    decodePsdDocument,
    createDefaultLayerEffects,
    hasActiveLayerEffects,
    PSD_LAYER_STYLE_PRESETS,
} from './psd-codec.js';
import { iconSvg } from '../ui/icons.js';
import { getCurrentLanguage, t } from '../services/i18n.js';
import {
    animateLayerRowDelete,
    flashChangedLayerRows,
    layerSignatures,
    revealNewLayerRows,
    showUndoCountdown,
    setCanvasPainting,
} from '../services/kaona-kit-bridge.js';
import { openContextMenu } from '../ui/context-menu.js';
import { effectiveToolKey, setToolShortcut, captureShortcut } from '../services/shortcuts.js';
import { BUNDLED_LOOKS, currentLookId, loadBundledLook } from '../render/cube-lut.js';
import { encodeAnimatedGif89a } from '../services/portfolio-gif-export.js';
import {
    BLEND_MODES_27,
    blendChannel27,
    blendRgbPixels27,
    createBranchingHistoryTree,
    pushBranchingHistoryNode,
    getHistoryTreeBranches,
    checkoutHistoryTreeNode,
    createSmartObjectPool,
    registerOrUpdateSmartResource,
    estimateSmartPoolMemorySavingsBytes,
    applyDisplacementMapRgba,
    parseAcoSwatches,
    encodeAcoSwatches,
    parseAseSwatches,
    parseAbrBrushes,
    encodeAbrSampledBrush,
    createCustomBrushFromRgba,
    parseAslLayerStyles,
    computeStylusBrushDynamics,
    TEXT_WARP_STYLES,
    computeOpticalKerningAdjustments,
    applyTextWarpEnvelopeRgba,
    applyStudio3dBumpLightingRgba,
    PROCEDURAL_SHADER_PRESETS,
    applyProceduralShaderPresetRgba,
    canonicalShaderPresetId,
    expandSelectionMask,
    contractSelectionMask,
    borderSelectionMask,
    combineBinaryMasksBoolean,
} from './psd-pro-extensions.js';
import {
    detectAndDecodeMultiFormatDocument,
    encodeOpenRasterOra,
    encodeRadianceHdrRgbe,
    encodeOpenExrScanlineFloat,
    encodeFitsImage,
    parseAtnActions,
    executeAtnActionOnRgba,
    parseGrdGradients,
    parsePatPatterns,
} from './multi-format-codecs.js';
import {
    STUDIO_BIT_DEPTHS,
    STUDIO_COLOR_MODES,
    isLegacyFreeTransformEnabled,
    compositeHighBitStudioDocument,
    encodeRgba16ToTiffBytes,
    parseSvgToVectorLayers,
    rasterizeSvgVectorShapeToRgba,
    exportStudioToVectorPdfBytes,
    computeFreeTransformInteraction,
    bakeFreeTransformRgba,
    computeSmartGuidesSnap,
    drawStudioRulers2D,
    StudioActionRecorder,
    exportRecordedActionsToAtnBytes,
    openDirectSystemPrintModal,
} from './pro-studio-foundation.js';
import { applyRawFilterToRgba } from '../render/gpu-pipeline.js';
import { encodeOpenExrHalfBytes } from '../services/pro-catalog-hdr.js';
import { encodeMultiLayerTiffBytes } from '../hosts/tiff-writer.js';
import {
    canCompositeFastOnWebgl,
    compositeStudioWithWebgl2,
} from './studio-webgl-compositor.js';
import {
    isBrushLiveResizeGesture,
    isPrimaryModEvent,
} from '../ui/unified-menubar.js';
import {
    STUDIO_TOOL_GROUPS,
    resolveToolShortcut,
    createSpringLoadedKeyTracker,
    convertRgbToAllSpaces,
    hexToRgbObj,
    evaluateStylusPressureCurve,
    resampleImageRgba,
    computeCanvasAnchorOffset,
    computeTrimBoundsRgba,
    computeRevealAllBounds,
    applyPerspectiveCropRgba,
    computeMultiLayerAlignmentDeltas,
    computeMultiLayerDistributionDeltas,
    saveStudioCrashRecoverySnapshot,
    loadStudioCrashRecoverySnapshot,
    clearStudioCrashRecoverySnapshot,
    stampAliasedPencil1px,
    applySpongeBrushDab,
    applyMagicEraserFlood,
    applyArtHistoryStrokesRgba,
    sampleEyedropperAverageRgba,
    layoutAreaTypeLines,
    computeWarpTextGlyphTransform,
    buildOpenTypeFeatureSettings,
    smoothPencilCurveLut256,
    solveLevelsWhiteBlackGrayPoints,
    applyEditFillRgba,
} from './studio-pro-v21.js';
import {
    SMART_FILTER_DEFS,
    evaluateSmartFiltersStackRgba,
    compositeWithChannelVisibilityAndSpots,
    computeMagneticLassoPath,
    applyPatchToolRgba,
    applyContentAwareMoveRgba,
    applyBackgroundEraserDab,
    applyColorReplacementDab,
    applyPatternStampDab,
    stepPulledStringStabilizer,
    applyDualBrushMask,
    layoutTextAlongBezierPath,
    measureCanvasRulerAngle,
    createPlaceholderFrameMask,
    SparseTileGrid256,
    segmentObjectAtPointOrPrompt,
    buildKaonaCreateBundlePayload,
} from './studio-pro-tools.js';

export {
    createDefaultLayerEffects,
    hasActiveLayerEffects,
    PSD_LAYER_STYLE_PRESETS,
    BLEND_MODES_27,
    TEXT_WARP_STYLES,
    PROCEDURAL_SHADER_PRESETS,
    SMART_FILTER_DEFS,
    SparseTileGrid256,
    segmentObjectAtPointOrPrompt,
    buildKaonaCreateBundlePayload,
    createBranchingHistoryTree,
    pushBranchingHistoryNode,
    getHistoryTreeBranches,
    checkoutHistoryTreeNode,
    createSmartObjectPool,
    registerOrUpdateSmartResource,
    estimateSmartPoolMemorySavingsBytes,
    expandSelectionMask,
    contractSelectionMask,
    borderSelectionMask,
    combineBinaryMasksBoolean,
};

const STUDIO_LUT_CACHE = new Map();
let _studioLutsPreloading = false;

export function registerStudioLut(id, cubeLut) {
    const clean = currentLookId(id) || String(id || '').trim().toLowerCase();
    if (clean && cubeLut && typeof cubeLut.sample === 'function') {
        STUDIO_LUT_CACHE.set(clean, cubeLut);
    }
}

export async function preloadStudioBundledLuts() {
    if (_studioLutsPreloading || typeof fetch === 'undefined') return;
    _studioLutsPreloading = true;
    for (const item of BUNDLED_LOOKS) {
        if (STUDIO_LUT_CACHE.has(item.id)) continue;
        try {
            const lut = await loadBundledLook(item.id);
            if (lut) STUDIO_LUT_CACHE.set(item.id, lut);
        } catch {
            // En environnement hors navigateur (tests Node), le repli analytique prend le relais
        }
    }
}

export const STUDIO_BLEND_MODES = BLEND_MODES_27;

export const STUDIO_TOOLS = [
    {
        id: 'move',
        key: 'V',
        label: 'Déplacement & Alignement Multi-Calques',
        svg: '<path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',
    },
    {
        id: 'marquee',
        key: 'M',
        hasFlyout: true,
        label: 'Cadre de sélection rectangulaire (Shift+M pour basculer)',
        svg: '<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 3"/>',
    },
    {
        id: 'lasso',
        key: 'L',
        hasFlyout: true,
        label: 'Lasso libre & polygonal (Shift+L : Lasso Magnétique)',
        svg: '<path d="M7 20c-2.5 0-4-1.8-4-4 0-3.5 3.5-11 9.5-11S21 9.5 21 13.5c0 3-2.8 5-6.5 5-3.2 0-6.5-1.5-7.5 1.5z"/>',
    },
    {
        id: 'magnetic-lasso',
        key: '⇧L',
        hiddenInCompactDock: true,
        label: 'Lasso Magnétique Live-Wire (Sobel + Dijkstra)',
        svg: '<path d="M6 15V9a6 6 0 0 1 12 0v6"/><path d="M6 15h3v4H6zM15 15h3v4h-3z"/><path d="M9 9a3 3 0 0 1 6 0"/>',
    },
    {
        id: 'wand',
        key: 'W',
        hasFlyout: true,
        label: 'Baguette Magique & Sélection Rapide Oklab',
        svg: '<path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M17.8 6.2L19 5M3 21l9-9M12.2 6.2L11 5"/>',
    },
    {
        id: 'crop',
        key: 'C',
        hasFlyout: true,
        label: 'Recadrage du canevas & Perspective 4 coins (Shift+C : Perspective / Tranches)',
        svg: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
    },
    {
        id: 'perspective-crop',
        key: '⇧C',
        hiddenInCompactDock: true,
        label: 'Recadrage en Perspective (4 coins homographiques)',
        svg: '<polygon points="5 4 19 6 21 20 3 18"/><path d="M5 4l16 16M19 6L3 18" stroke-dasharray="2 2"/>',
    },
    {
        id: 'slice',
        key: 'K',
        label: 'Outil Tranche / Cadre Masqué Multi-Exports (@1x/@2x/@3x)',
        svg: '<rect x="3" y="3" width="18" height="18" rx="1.5"/><path d="M3 10h18M11 3v18" stroke-dasharray="2.5 2.5"/>',
    },
    {
        id: 'frame',
        key: '⇧K',
        hiddenInCompactDock: true,
        label: 'Cadre Photo Masqué (Placeholder Frame Tool)',
        svg: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 4l18 16M21 4L3 20"/>',
    },
    {
        id: 'eyedropper',
        key: 'I',
        hasFlyout: true,
        label: 'Pipette comparative (Anneau 1×1 / 3×3 / 5×5 / 11×11 · Shift+I : Note / Règle)',
        svg: '<path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l-3-3Z"/>',
    },
    {
        id: 'note',
        key: '⇧I',
        hiddenInCompactDock: true,
        label: 'Outil Annotation / Note sur le canevas',
        svg: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
    },
    {
        id: 'ruler',
        key: ';',
        hiddenInCompactDock: true,
        label: 'Règle & Rapporteur d’angle (tracer sur l’horizon pour redresser)',
        svg: '<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.4 2.4 0 0 1 0-3.4l2.6-2.6a2.4 2.4 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2M11.5 9.5l2-2M8.5 6.5l2-2"/>',
    },
    {
        id: 'heal',
        key: 'J',
        hasFlyout: true,
        label: 'Correcteur de taches & poussières (Shift+J : Outil Pièce / Patch)',
        svg: '<rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-35 12 12)"/><circle cx="10.5" cy="12" r="0.8"/><circle cx="13.5" cy="12" r="0.8"/>',
    },
    {
        id: 'patch',
        key: '⇧J',
        hiddenInCompactDock: true,
        label: 'Outil Pièce & Déplacement basé sur le contenu (Alt = Déplacer sujet)',
        svg: '<rect x="4" y="6" width="16" height="12" rx="2" stroke-dasharray="3 2"/><path d="M8 4v4M16 4v4M8 16v4M16 16v4"/>',
    },
    {
        id: 'brush',
        key: 'B',
        hasFlyout: true,
        label: 'Pinceau rond / .ABR (Ctrl+Alt+Glisser Droit = Taille & Dureté · Shift+B : Crayon 1px / Mélangeur)',
        svg: '<path d="M18.37 2.63a2.12 2.12 0 1 1 3 3L14 13l-4 1 1-4 7.37-7.37z"/><path d="M9 14c-2.5 0-4.5 1.8-4.5 4 0 1.3-.9 2-2 2 1.2 1.2 3.1 2 4.8 2 3 0 5.7-2.2 5.7-5.5"/>',
    },
    {
        id: 'pencil',
        key: '⇧B',
        hiddenInCompactDock: true,
        label: 'Crayon 1 px net sans anticrénelage (Pixel Art)',
        svg: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
    },
    {
        id: 'mixer-brush',
        key: '⇧B',
        hiddenInCompactDock: true,
        label: 'Pinceau Mélangeur à Huile (Mixer Brush · Humide)',
        svg: '<path d="M19 3l2 2-9 9-4 1 1-4 9-9z"/><path d="M5 19c1.5-2.5 4-3 6.5-1.5S15 21 12 21c-2.8 0-5.2-0.6-7-2z"/>',
    },
    {
        id: 'clone',
        key: 'S',
        hasFlyout: true,
        label: 'Tampon de duplication avec aperçu source dans le curseur (Alt+Clic source · Shift+S : Motif .PAT)',
        svg: '<path d="M9 3h6a2 2 0 0 1 2 2v2a4 4 0 0 1-4 4h-2a4 4 0 0 1-4-4V5a2 2 0 0 1 2-2z"/><path d="M4 17h16v3H4z"/><path d="M7 11v6M17 11v6"/>',
    },
    {
        id: 'pattern-stamp',
        key: '⇧S',
        hiddenInCompactDock: true,
        label: 'Tampon de Motif (.PAT & textures procédurales)',
        svg: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
    },
    {
        id: 'history-brush',
        key: 'Y',
        hasFlyout: true,
        label: 'Forme d’Historique (restaure une étape ⟲ · Shift+Y : Historique Artistique)',
        svg: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>',
    },
    {
        id: 'art-history-brush',
        key: '⇧Y',
        hiddenInCompactDock: true,
        label: 'Forme d’Historique Artistique (touches tourbillonnantes impressionnistes)',
        svg: '<path d="M12 12c2-2.5 5-2.5 6 0s-1 6-6 6-8-4-7-9 5-7 10-6"/>',
    },
    {
        id: 'eraser',
        key: 'E',
        hasFlyout: true,
        label: 'Gomme douce / Masque (Shift+E : Gomme Magique 1-clic / Gomme Arrière-plan)',
        svg: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
    },
    {
        id: 'magic-eraser',
        key: '⇧E',
        hiddenInCompactDock: true,
        label: 'Gomme Magique (efface un fond uni en 1 clic vers la transparence)',
        svg: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M19 3v4M17 5h4"/>',
    },
    {
        id: 'bg-eraser',
        key: '⇧E',
        hiddenInCompactDock: true,
        label: 'Gomme d’arrière-plan ΔE & Remplacement de couleur (Alt)',
        svg: '<path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21"/><circle cx="18" cy="6" r="2.5"/>',
    },
    {
        id: 'gradient',
        key: 'G',
        hasFlyout: true,
        label: 'Dégradé linéaire & Pot de peinture (Shift+G : Pot de peinture)',
        svg: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 3v18M13 3v18M17 3v18" opacity="0.55"/>',
    },
    {
        id: 'bucket',
        key: '⇧G',
        hiddenInCompactDock: true,
        label: 'Pot de peinture & Remplissage connexe (tolérance ΔE)',
        svg: '<path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z"/><path d="m5 2 5 5"/><path d="M2 13h15"/><path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z"/>',
    },
    {
        id: 'smudge',
        key: '~',
        label: 'Doigt & Fluidité locale (Smudge)',
        svg: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
    },
    {
        id: 'liquify',
        key: '⇧X',
        hiddenInCompactDock: true,
        label: 'Fluidité (Poussée élastique)',
        svg: '<path d="M3 7c3-2 6 2 9 0s6-2 9 0M3 12c3-2 6 2 9 0s6-2 9 0M3 17c3-2 6 2 9 0s6-2 9 0"/>',
    },
    {
        id: 'dodge',
        key: 'O',
        hasFlyout: true,
        label: 'Densité - / + (Alt = Burn · Shift+O : Éponge Saturer / Désaturer)',
        svg: '<circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5 21 21"/><path d="M6 8.5h5"/>',
    },
    {
        id: 'sponge',
        key: '⇧O',
        hiddenInCompactDock: true,
        label: 'Éponge chromatique locale (Saturer / Alt = Désaturer)',
        svg: '<rect x="3" y="6" width="18" height="12" rx="4"/><circle cx="8" cy="11" r="1"/><circle cx="13" cy="13" r="1.2"/><circle cx="16" cy="10" r="0.9"/>',
    },
    {
        id: 'pen',
        key: 'P',
        hasFlyout: true,
        label: 'Plume Vectorielle Bézier & Plume de Courbure',
        svg: '<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/>',
    },
    {
        id: 'direct-select',
        key: 'A',
        label: 'Sélection directe des points d’ancrage Bézier',
        svg: '<path d="m4 4 7.07 17 2.51-7.39L21 11.07z"/>',
    },
    {
        id: 'text',
        key: 'T',
        hasFlyout: true,
        label: 'Texte libre & Texte captif Area Type (Shift+T : Texte captif dans bloc/ellipse)',
        svg: '<polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/>',
    },
    {
        id: 'area-text',
        key: '⇧T',
        hiddenInCompactDock: true,
        label: 'Texte captif dans une forme (Area Type : Rectangle, Ellipse, Losange)',
        svg: '<rect x="3" y="3" width="18" height="18" rx="3" stroke-dasharray="3 2"/><polyline points="7 8 7 6 17 6 17 8"/><line x1="12" y1="6" x2="12" y2="18"/>',
    },
    {
        id: 'shape',
        key: 'U',
        hasFlyout: true,
        label: 'Forme vectorielle dynamique à coins arrondis réglables sur le canevas',
        svg: '<rect x="3" y="5" width="14" height="14" rx="3"/><circle cx="16.5" cy="8.5" r="4.5"/>',
    },
    {
        id: 'rotate-view',
        key: 'R',
        label: 'Rotation fluide de la vue du canevas (avec boussole et remise à 0°)',
        svg: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
    },
];

function clampByte(v) {
    return v < 0 ? 0 : (v > 255 ? 255 : Math.round(v));
}

function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
}

export function hexToRgba(hex, alpha = 1) {
    const clean = String(hex || '#ffffff').replace('#', '');
    const full = clean.length === 3
        ? clean.split('').map((c) => c + c).join('')
        : clean.padEnd(6, 'f');
    const r = parseInt(full.slice(0, 2), 16) || 0;
    const g = parseInt(full.slice(2, 4), 16) || 0;
    const b = parseInt(full.slice(4, 6), 16) || 0;
    return [r, g, b, clampByte(alpha * 255)];
}

export function rgbToHex(r, g, b) {
    const h = (n) => clampByte(n).toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
}

// ---------------------------------------------------------------------------
// 1. Masquage IA Heuristique Local (Ciel, Sujet / Détourage, Baguette Magique)
// ---------------------------------------------------------------------------

/**
 * Calcule un masque de probabilité [0..255] isolant automatiquement le ciel.
 */
export function computeAutoSkyMask(rgba, width, height) {
    const mask = new Uint8Array(width * height);
    if (!width || !height || !rgba || rgba.length < width * height * 4) return mask;

    // Échantillonner la bande supérieure (5 % du haut) pour estimer la couleur dominante du ciel
    let topR = 0;
    let topG = 0;
    let topB = 0;
    let topSamples = 0;
    const sampleRows = Math.max(1, Math.round(height * 0.06));
    for (let y = 0; y < sampleRows; y++) {
        for (let x = 0; x < width; x += 2) {
            const idx = (y * width + x) * 4;
            topR += rgba[idx];
            topG += rgba[idx + 1];
            topB += rgba[idx + 2];
            topSamples++;
        }
    }
    if (topSamples > 0) {
        topR /= topSamples;
        topG /= topSamples;
        topB /= topSamples;
    }

    for (let x = 0; x < width; x++) {
        let continuity = 1.0;
        for (let y = 0; y < height; y++) {
            const vNorm = y / Math.max(1, height - 1);
            if (vNorm > 0.78) {
                mask[y * width + x] = 0;
                continue;
            }
            const idx = (y * width + x) * 4;
            const r = rgba[idx];
            const g = rgba[idx + 1];
            const b = rgba[idx + 2];
            const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

            const dr = (r - topR) / 255;
            const dg = (g - topG) / 255;
            const db = (b - topB) / 255;
            const distTop = Math.sqrt(dr * dr + dg * dg + db * db);

            const blueSkyBoost = b >= r * 0.92 && lum > 0.25 ? 0.18 : 0;
            const verticalPrior = clamp01(1.18 - vNorm * 1.45);
            const sim = clamp01(1.0 - distTop * 2.1 + blueSkyBoost);

            // Détecter une rupture franche de contour horizontal (ligne d'horizon / toits / arbres)
            if (y > 0) {
                const prevIdx = ((y - 1) * width + x) * 4;
                const jump = (
                    Math.abs(r - rgba[prevIdx]) +
                    Math.abs(g - rgba[prevIdx + 1]) +
                    Math.abs(b - rgba[prevIdx + 2])
                ) / (3 * 255);
                if (jump > 0.16) {
                    continuity *= Math.max(0.15, 1 - jump * 2.6);
                }
            }

            const score = clamp01(sim * verticalPrior * continuity * (lum > 0.18 ? 1 : lum * 4));
            mask[y * width + x] = clampByte(score * 255);
        }
    }
    return mask;
}

/**
 * Calcule un masque de premier plan [0..255] isolant le sujet principal par rapport au fond périphérique.
 */
export function computeAutoSubjectMask(rgba, width, height) {
    const mask = new Uint8Array(width * height);
    if (!width || !height || !rgba || rgba.length < width * height * 4) return mask;

    // Modéliser l'arrière-plan via une moyenne sur le cadre extérieur (haut, gauche, droite)
    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    let count = 0;
    const borderX = Math.max(1, Math.round(width * 0.06));
    const borderY = Math.max(1, Math.round(height * 0.06));

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (x < borderX || x >= width - borderX || y < borderY) {
                const idx = (y * width + x) * 4;
                bgR += rgba[idx];
                bgG += rgba[idx + 1];
                bgB += rgba[idx + 2];
                count++;
            }
        }
    }
    if (count > 0) {
        bgR /= count;
        bgG /= count;
        bgB /= count;
    }

    for (let y = 0; y < height; y++) {
        const ny = (y / Math.max(1, height - 1)) - 0.52;
        for (let x = 0; x < width; x++) {
            const nx = (x / Math.max(1, width - 1)) - 0.5;
            const idx = (y * width + x) * 4;
            const r = rgba[idx];
            const g = rgba[idx + 1];
            const b = rgba[idx + 2];

            // Distance Redmean perceptuelle par rapport au fond
            const rmean = (r + bgR) * 0.5;
            const dr = r - bgR;
            const dg = g - bgG;
            const db = b - bgB;
            const dist = Math.sqrt(
                (2 + rmean / 256) * dr * dr +
                4 * dg * dg +
                (2 + (255 - rmean) / 256) * db * db,
            ) / 765;

            // Bonus saillance spatiale centrale + bonus tons chair / chauds
            const radialDist = Math.sqrt((nx / 0.44) ** 2 + (ny / 0.46) ** 2);
            const centerPrior = clamp01(1.32 - radialDist * 0.72);
            const warmSkinBoost = (r > g && g > b * 0.85 && (r - b) > 18) ? 0.14 : 0;

            const rawScore = clamp01((dist * 2.85 + warmSkinBoost - 0.16) * centerPrior);
            // Courbe sigmoïde douce pour des bords nets sans crénelage
            const smooth = rawScore * rawScore * (3 - 2 * rawScore);
            mask[y * width + x] = clampByte(smooth * 255);
        }
    }
    return mask;
}

/**
 * Baguette magique connexe (Flood-Fill) avec tolérance chromatique [0..100].
 */
export function computeMagicWandMask(rgba, width, height, seedX, seedY, tolerance = 28) {
    const mask = new Uint8Array(width * height);
    const sx = Math.max(0, Math.min(width - 1, Math.round(seedX)));
    const sy = Math.max(0, Math.min(height - 1, Math.round(seedY)));
    if (!width || !height) return mask;

    const sIdx = (sy * width + sx) * 4;
    const sr = rgba[sIdx];
    const sg = rgba[sIdx + 1];
    const sb = rgba[sIdx + 2];
    const maxDistSq = ((tolerance / 100) * 442) ** 2;

    const visited = new Uint8Array(width * height);
    const stack = [sy * width + sx];
    visited[sy * width + sx] = 1;

    while (stack.length > 0) {
        const cur = stack.pop();
        const idx = cur * 4;
        const dr = rgba[idx] - sr;
        const dg = rgba[idx + 1] - sg;
        const db = rgba[idx + 2] - sb;
        if (dr * dr + dg * dg + db * db <= maxDistSq) {
            mask[cur] = 255;
            const cx = cur % width;
            const cy = (cur - cx) / width;
            if (cx > 0 && !visited[cur - 1]) { visited[cur - 1] = 1; stack.push(cur - 1); }
            if (cx + 1 < width && !visited[cur + 1]) { visited[cur + 1] = 1; stack.push(cur + 1); }
            if (cy > 0 && !visited[cur - width]) { visited[cur - width] = 1; stack.push(cur - width); }
            if (cy + 1 < height && !visited[cur + width]) { visited[cur + width] = 1; stack.push(cur + width); }
        }
    }
    return mask;
}

// ---------------------------------------------------------------------------
// 2. Outils de Retouche Pixel (Spot Healing, Clone Stamp, Poussée de fluidité)
// ---------------------------------------------------------------------------

/**
 * Correcteur de taches / poussières (Spot Healing Brush) :
 * Échantillonne l'anneau extérieur sain autour de (cx, cy) et reconstruit la zone interne
 * avec fondu progressif et préservation de la micro-texture périphérique.
 */
export function applySpotHealDab(rgba, width, height, cx, cy, radius = 16) {
    const r = Math.max(2, Math.round(radius));
    const ringInner = r;
    const ringOuter = Math.max(r + 2, Math.round(r * 1.35));

    // Collecter 16 échantillons angulaires sur l'anneau sain
    const ringSamples = [];
    const steps = 16;
    for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2;
        const sx = Math.max(0, Math.min(width - 1, Math.round(cx + Math.cos(ang) * ringOuter)));
        const sy = Math.max(0, Math.min(height - 1, Math.round(cy + Math.sin(ang) * ringOuter)));
        const idx = (sy * width + sx) * 4;
        ringSamples.push([rgba[idx], rgba[idx + 1], rgba[idx + 2], rgba[idx + 3], Math.cos(ang), Math.sin(ang)]);
    }
    if (!ringSamples.length) return rgba;

    const minX = Math.max(0, Math.floor(cx - ringInner));
    const maxX = Math.min(width - 1, Math.ceil(cx + ringInner));
    const minY = Math.max(0, Math.floor(cy - ringInner));
    const maxY = Math.min(height - 1, Math.ceil(cy + ringInner));

    for (let y = minY; y <= maxY; y++) {
        const dy = y - cy;
        for (let x = minX; x <= maxX; x++) {
            const dx = x - cx;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > r) continue;

            const t = dist / r;
            const blend = (1 - t * t) ** 1.5; // Adoucissement au bord du pinceau

            // Interpolation pondérée par direction vers l'anneau sain
            let wr = 0;
            let wg = 0;
            let wb = 0;
            let wa = 0;
            let wSum = 0;
            for (const s of ringSamples) {
                const dirX = s[4] * ringOuter - dx;
                const dirY = s[5] * ringOuter - dy;
                const w = 1 / (4 + dirX * dirX + dirY * dirY);
                wr += s[0] * w;
                wg += s[1] * w;
                wb += s[2] * w;
                wa += s[3] * w;
                wSum += w;
            }
            if (wSum > 0) {
                const idx = (y * width + x) * 4;
                rgba[idx] = clampByte(rgba[idx] * (1 - blend) + (wr / wSum) * blend);
                rgba[idx + 1] = clampByte(rgba[idx + 1] * (1 - blend) + (wg / wSum) * blend);
                rgba[idx + 2] = clampByte(rgba[idx + 2] * (1 - blend) + (wb / wSum) * blend);
                rgba[idx + 3] = clampByte(rgba[idx + 3] * (1 - blend) + (wa / wSum) * blend);
            }
        }
    }
    return rgba;
}

/**
 * Fluidité : poussée locale par interpolation bilinéaire inverse.
 */
export function applyPushWarpDab(rgba, width, height, fromX, fromY, toX, toY, radius = 28, strength = 0.65) {
    const r = Math.max(4, radius);
    const moveX = (toX - fromX) * strength;
    const moveY = (toY - fromY) * strength;
    if (Math.abs(moveX) < 0.05 && Math.abs(moveY) < 0.05) return rgba;

    const minX = Math.max(0, Math.floor(Math.min(fromX, toX) - r));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(fromX, toX) + r));
    const minY = Math.max(0, Math.floor(Math.min(fromY, toY) - r));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(fromY, toY) + r));

    const copy = new Uint8Array(rgba);

    for (let y = minY; y <= maxY; y++) {
        const dy = y - fromY;
        for (let x = minX; x <= maxX; x++) {
            const dx = x - fromX;
            const d2 = dx * dx + dy * dy;
            if (d2 >= r * r) continue;

            const falloff = (1 - d2 / (r * r)) ** 2;
            const sx = Math.max(0, Math.min(width - 1.001, x - moveX * falloff));
            const sy = Math.max(0, Math.min(height - 1.001, y - moveY * falloff));

            const x0 = Math.floor(sx);
            const y0 = Math.floor(sy);
            const fx = sx - x0;
            const fy = sy - y0;
            const x1 = Math.min(width - 1, x0 + 1);
            const y1 = Math.min(height - 1, y0 + 1);

            const i00 = (y0 * width + x0) * 4;
            const i10 = (y0 * width + x1) * 4;
            const i01 = (y1 * width + x0) * 4;
            const i11 = (y1 * width + x1) * 4;
            const dst = (y * width + x) * 4;

            for (let c = 0; c < 4; c++) {
                const top = copy[i00 + c] * (1 - fx) + copy[i10 + c] * fx;
                const bot = copy[i01 + c] * (1 - fx) + copy[i11 + c] * fx;
                rgba[dst + c] = clampByte(top * (1 - fy) + bot * fy);
            }
        }
    }
    return rgba;
}

/**
 * Outil Densité - / Densité + (Dodge & Burn) :
 * Éclaircit les tons clairs/moyens (mode='dodge') ou assombrit les ombres/tons moyens (mode='burn').
 */
export function applyDodgeBurnDab(rgba, width, height, cx, cy, radius = 24, exposure = 0.25, mode = 'dodge') {
    const r = Math.max(2, radius);
    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(width - 1, Math.ceil(cx + r));
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(height - 1, Math.ceil(cy + r));
    const isBurn = mode === 'burn';
    const strength = Math.max(0.02, Math.min(0.85, exposure));

    for (let y = minY; y <= maxY; y++) {
        const dy = y - cy;
        for (let x = minX; x <= maxX; x++) {
            const dx = x - cx;
            const d2 = dx * dx + dy * dy;
            if (d2 >= r * r) continue;
            const falloff = (1 - d2 / (r * r)) ** 1.6;
            const amt = falloff * strength * 0.28;
            const idx = (y * width + x) * 4;
            if (rgba[idx + 3] === 0) continue;
            for (let c = 0; c < 3; c++) {
                const v = rgba[idx + c] / 255;
                const next = isBurn
                    ? v * (1 - amt * (1.15 - v * 0.5))
                    : v + (1 - v) * amt * (0.45 + v * 0.55);
                rgba[idx + c] = clampByte(next * 255);
            }
        }
    }
    return rgba;
}

/**
 * Convertit un polygone / tracé Lasso (liste de points {x, y}) en masque [0..255] par remplissage scanline.
 */
export function rasterizePolygonLassoMask(points, width, height) {
    const mask = new Uint8Array(width * height);
    if (!Array.isArray(points) || points.length < 3 || !width || !height) return mask;
    let minY = height - 1;
    let maxY = 0;
    for (const p of points) {
        if (p.y < minY) minY = Math.max(0, Math.floor(p.y));
        if (p.y > maxY) maxY = Math.min(height - 1, Math.ceil(p.y));
    }
    const n = points.length;
    for (let y = minY; y <= maxY; y++) {
        const nodes = [];
        let j = n - 1;
        for (let i = 0; i < n; i++) {
            const pi = points[i];
            const pj = points[j];
            if ((pi.y < y && pj.y >= y) || (pj.y < y && pi.y >= y)) {
                const ix = pi.x + ((y - pi.y) / (pj.y - pi.y)) * (pj.x - pi.x);
                nodes.push(ix);
            }
            j = i;
        }
        nodes.sort((a, b) => a - b);
        for (let k = 0; k < nodes.length - 1; k += 2) {
            const xStart = Math.max(0, Math.floor(nodes[k]));
            const xEnd = Math.min(width - 1, Math.ceil(nodes[k + 1]));
            for (let x = xStart; x <= xEnd; x++) {
                mask[y * width + x] = 255;
            }
        }
    }
    return mask;
}

/**
 * Adoucit le contour d'un masque de sélection [0..255] (contour progressif, Shift+F6).
 */
export function featherSelectionMask(mask, width, height, radius = 6) {
    if (!mask || !width || !height || radius < 1) return mask;
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
        const v = mask[i];
        rgba[i * 4] = v;
        rgba[i * 4 + 1] = v;
        rgba[i * 4 + 2] = v;
        rgba[i * 4 + 3] = 255;
    }
    applyGaussianBlurFilter(rgba, width, height, radius);
    for (let i = 0; i < width * height; i++) {
        mask[i] = rgba[i * 4];
    }
    return mask;
}

/**
 * Inverse un masque de sélection [0..255] (Ctrl+Shift+I).
 */
export function invertSelectionMask(mask) {
    if (!mask) return null;
    for (let i = 0; i < mask.length; i++) mask[i] = 255 - mask[i];
    return mask;
}

/**
 * Tampon de duplication (Clone Stamp `S`) :
 * Copie les pixels autour de (srcX, srcY) vers (dstX, dstY) avec adoucissement radial.
 */
export function applyCloneStampDab(rgba, width, height, srcX, srcY, dstX, dstY, radius = 18, hardness = 65, opacity = 0.9) {
    const r = Math.max(2, Math.round(radius));
    const copy = new Uint8Array(rgba);
    const hardStop = Math.max(0, Math.min(0.95, hardness / 100));
    const op = clamp01(opacity);

    const minX = Math.max(0, Math.floor(dstX - r));
    const maxX = Math.min(width - 1, Math.ceil(dstX + r));
    const minY = Math.max(0, Math.floor(dstY - r));
    const maxY = Math.min(height - 1, Math.ceil(dstY + r));

    for (let y = minY; y <= maxY; y++) {
        const dy = y - dstY;
        const sy = Math.round(srcY + dy);
        if (sy < 0 || sy >= height) continue;
        for (let x = minX; x <= maxX; x++) {
            const dx = x - dstX;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > r) continue;
            const sx = Math.round(srcX + dx);
            if (sx < 0 || sx >= width) continue;

            const norm = dist / r;
            const falloff = norm <= hardStop ? 1 : clamp01(1 - (norm - hardStop) / Math.max(0.04, 1 - hardStop));
            const blend = falloff * falloff * op;

            const sIdx = (sy * width + sx) * 4;
            const dIdx = (y * width + x) * 4;
            rgba[dIdx] = clampByte(rgba[dIdx] * (1 - blend) + copy[sIdx] * blend);
            rgba[dIdx + 1] = clampByte(rgba[dIdx + 1] * (1 - blend) + copy[sIdx + 1] * blend);
            rgba[dIdx + 2] = clampByte(rgba[dIdx + 2] * (1 - blend) + copy[sIdx + 2] * blend);
            rgba[dIdx + 3] = clampByte(Math.max(rgba[dIdx + 3], copy[sIdx + 3] * blend));
        }
    }
    return rgba;
}

/**
 * Outil Doigt & Estompe locale (Smudge Tool `R`) :
 * Étire et fond doucement les couleurs de (fromX, fromY) vers (toX, toY).
 */
export function applySmudgeDab(rgba, width, height, fromX, fromY, toX, toY, radius = 20, strength = 0.58) {
    const r = Math.max(2, Math.round(radius));
    const copy = new Uint8Array(rgba);
    const minX = Math.max(0, Math.floor(toX - r));
    const maxX = Math.min(width - 1, Math.ceil(toX + r));
    const minY = Math.max(0, Math.floor(toY - r));
    const maxY = Math.min(height - 1, Math.ceil(toY + r));
    const dxStep = toX - fromX;
    const dyStep = toY - fromY;
    const str = clamp01(strength);

    for (let y = minY; y <= maxY; y++) {
        const dy = y - toY;
        const sy = Math.max(0, Math.min(height - 1, Math.round(y - dyStep)));
        for (let x = minX; x <= maxX; x++) {
            const dx = x - toX;
            const d2 = dx * dx + dy * dy;
            if (d2 > r * r) continue;
            const sx = Math.max(0, Math.min(width - 1, Math.round(x - dxStep)));
            const w = ((1 - d2 / (r * r)) ** 1.5) * str;
            const sIdx = (sy * width + sx) * 4;
            const dIdx = (y * width + x) * 4;
            for (let c = 0; c < 3; c++) {
                rgba[dIdx + c] = clampByte(copy[dIdx + c] * (1 - w) + copy[sIdx + c] * w);
            }
        }
    }
    return rgba;
}

/**
 * Pot de peinture connexe (Paint Bucket `K`) avec tolérance ΔE.
 */
export function applyBucketFill(rgba, width, height, seedX, seedY, hexColor = '#dfd57c', tolerance = 32, opacity = 1) {
    const tol = tolerance <= 1 && opacity > 1 ? opacity : tolerance;
    const op = tolerance <= 1 && opacity > 1 ? clamp01(tolerance) : clamp01(opacity);
    const mask = computeMagicWandMask(rgba, width, height, seedX, seedY, tol);
    const [cr, cg, cb] = hexToRgba(hexColor, 1);
    let filledCount = 0;
    for (let i = 0; i < width * height; i++) {
        if (mask[i] === 0) continue;
        filledCount++;
        const idx = i * 4;
        const w = (mask[i] / 255) * op;
        rgba[idx] = clampByte(rgba[idx] * (1 - w) + cr * w);
        rgba[idx + 1] = clampByte(rgba[idx + 1] * (1 - w) + cg * w);
        rgba[idx + 2] = clampByte(rgba[idx + 2] * (1 - w) + cb * w);
        rgba[idx + 3] = clampByte(Math.max(rgba[idx + 3], w * 255));
    }
    return filledCount;
}

/**
 * Remplissage intelligent d'après le contenu (Content-Aware Fill / Inpainting `Shift+F5`) :
 * Supprime l'objet couvert par `mask` (> 32) par propagation multi-passes depuis le bord sain
 * et réinjection de micro-grain naturel.
 */
export function applyContentAwareInpaint(rgba, arg2, arg3, arg4) {
    const maskFirst = arg2 instanceof Uint8Array;
    const mask = maskFirst ? arg2 : arg4;
    const width = maskFirst ? arg3 : arg2;
    const height = maskFirst ? arg4 : arg3;
    if (!rgba || !mask || mask.length < width * height) return 0;
    const known = new Uint8Array(width * height);
    let holeCount = 0;
    for (let i = 0; i < width * height; i++) {
        if (mask[i] > 32) {
            known[i] = 0;
            holeCount++;
        } else {
            known[i] = 1;
        }
    }
    if (holeCount === 0) return 0;

    const maxPasses = Math.min(240, Math.max(24, Math.ceil(Math.sqrt(holeCount) * 1.4)));
    const dirs = [
        [-1, 0, 1.0], [1, 0, 1.0], [0, -1, 1.0], [0, 1, 1.0],
        [-1, -1, 0.7], [1, -1, 0.7], [-1, 1, 0.7], [1, 1, 0.7],
        [-2, 0, 0.45], [2, 0, 0.45], [0, -2, 0.45], [0, 2, 0.45],
    ];

    for (let pass = 0; pass < maxPasses; pass++) {
        const newlyKnown = [];
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const i = y * width + x;
                if (known[i]) continue;
                let sr = 0, sg = 0, sb = 0, sa = 0, wSum = 0;
                for (const [dx, dy, dw] of dirs) {
                    const nx = x + dx;
                    const ny = y + dy;
                    if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
                    const ni = ny * width + nx;
                    if (!known[ni]) continue;
                    const nIdx = ni * 4;
                    sr += rgba[nIdx] * dw;
                    sg += rgba[nIdx + 1] * dw;
                    sb += rgba[nIdx + 2] * dw;
                    sa += rgba[nIdx + 3] * dw;
                    wSum += dw;
                }
                if (wSum > 0) {
                    newlyKnown.push([i, sr / wSum, sg / wSum, sb / wSum, sa / wSum]);
                }
            }
        }
        if (newlyKnown.length === 0) break;
        let seed = (pass * 2654435761) >>> 0;
        for (const [i, r, g, b, a] of newlyKnown) {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            const jitter = ((seed & 0xff) / 255 - 0.5) * 3.5;
            const idx = i * 4;
            rgba[idx] = clampByte(r + jitter);
            rgba[idx + 1] = clampByte(g + jitter);
            rgba[idx + 2] = clampByte(b + jitter);
            rgba[idx + 3] = clampByte(a);
            known[i] = 1;
        }
    }
    return holeCount;
}

/**
 * Filtre Halation Cinéma (lueur rouge-orangée autour des hautes lumières d'une pellicule tungstène).
 */
export function applyHalationAndChromaticFilter(rgba, width, height, strength = 0.55) {
    const hi = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
        const idx = i * 4;
        const lum = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
        const boost = Math.max(0, (lum - 0.62) / 0.38);
        hi[idx] = clampByte(boost * 255);
        hi[idx + 1] = clampByte(boost * 110);
        hi[idx + 2] = clampByte(boost * 35);
        hi[idx + 3] = 255;
    }
    applyGaussianBlurFilter(hi, width, height, 8);
    const s = clamp01(strength);
    for (let i = 0; i < width * height; i++) {
        const idx = i * 4;
        if (rgba[idx + 3] === 0) continue;
        rgba[idx] = clampByte(255 - (255 - rgba[idx]) * (1 - (hi[idx] / 255) * s * 0.85));
        rgba[idx + 1] = clampByte(255 - (255 - rgba[idx + 1]) * (1 - (hi[idx + 1] / 255) * s * 0.55));
        rgba[idx + 2] = clampByte(255 - (255 - rgba[idx + 2]) * (1 - (hi[idx + 2] / 255) * s * 0.25));
    }
    return rgba;
}

/**
 * Filtre Médian 3×3 Anti-Bruit préservant les contours francs.
 */
export function applyMedianDenoiseFilter(rgba, width, height) {
    const copy = new Uint8Array(rgba);
    const rArr = new Uint8Array(9);
    const gArr = new Uint8Array(9);
    const bArr = new Uint8Array(9);
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            let k = 0;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const nIdx = ((y + dy) * width + (x + dx)) * 4;
                    rArr[k] = copy[nIdx];
                    gArr[k] = copy[nIdx + 1];
                    bArr[k] = copy[nIdx + 2];
                    k++;
                }
            }
            rArr.sort();
            gArr.sort();
            bArr.sort();
            const dIdx = (y * width + x) * 4;
            rgba[dIdx] = rArr[4];
            rgba[dIdx + 1] = gArr[4];
            rgba[dIdx + 2] = bArr[4];
        }
    }
    return rgba;
}

/**
 * Subdivise un tracé de Plume Vectorielle (points d'ancrage) en spline Catmull-Rom / Bézier lisse
 * puis le pixellise en masque de sélection [0..255].
 */
export function interpolateCatmullRomClosedPath(points, subdivisions = 12) {
    if (!Array.isArray(points) || points.length < 2) return points || [];
    const n = points.length;
    const out = [];
    for (let i = 0; i < n; i++) {
        const p0 = points[(i - 1 + n) % n];
        const p1 = points[i];
        const p2 = points[(i + 1) % n];
        const p3 = points[(i + 2) % n];
        for (let s = 0; s < subdivisions; s++) {
            const t = s / subdivisions;
            const t2 = t * t;
            const t3 = t2 * t;
            const x = 0.5 * (
                (2 * p1.x) +
                (-p0.x + p2.x) * t +
                (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
                (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3
            );
            const y = 0.5 * (
                (2 * p1.y) +
                (-p0.y + p2.y) * t +
                (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
                (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3
            );
            out.push({ x, y });
        }
    }
    return out;
}

export function rasterizePenPathToSelectionMask(penPoints, width, height) {
    if (!Array.isArray(penPoints) || penPoints.length < 3) {
        return new Uint8Array(Math.max(1, width * height));
    }
    const smoothPoly = interpolateCatmullRomClosedPath(penPoints, 10);
    return rasterizePolygonLassoMask(smoothPoly, width, height);
}

/**
 * Filtre Éclairage 3D Directionnel (cône de projecteur de studio).
 */
export function applyDirectionalSpotlightFilter(rgba, width, height, intensity = 0.68) {
    const srcX = width * 0.18;
    const srcY = height * 0.14;
    const targetX = width * 0.54;
    const targetY = height * 0.54;
    const dirX = targetX - srcX;
    const dirY = targetY - srcY;
    const dirLen = Math.max(1, Math.hypot(dirX, dirY));
    const ux = dirX / dirLen;
    const uy = dirY / dirLen;
    const maxDist = Math.hypot(width, height) * 0.92;

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = (y * width + x) * 4;
            if (rgba[idx + 3] === 0) continue;
            const vx = x - srcX;
            const vy = y - srcY;
            const dist = Math.max(1, Math.hypot(vx, vy));
            const cosAng = (vx * ux + vy * uy) / dist;
            const cone = Math.pow(Math.max(0, cosAng), 4.2);
            const falloff = Math.max(0, 1 - (dist / maxDist) * 0.68);
            const spot = cone * falloff;
            const ambient = 0.42;
            const gain = ambient + spot * (1.28 * intensity);
            rgba[idx] = clampByte(rgba[idx] * (gain + spot * 0.12));
            rgba[idx + 1] = clampByte(rgba[idx + 1] * (gain + spot * 0.05));
            rgba[idx + 2] = clampByte(rgba[idx + 2] * (gain - spot * 0.04));
        }
    }
    return rgba;
}

/**
 * Filtre Galerie d'Effets de Flou : Bascule / Décentrement (Tilt-Shift & Bokeh Optique).
 */
export function applyTiltShiftBokehFilter(rgba, width, height, focusY = 0.5, radius = 7) {
    const blurred = new Uint8Array(rgba);
    applyGaussianBlurFilter(blurred, width, height, radius);
    for (let y = 0; y < height; y++) {
        const ny = y / Math.max(1, height - 1);
        const distFromFocus = Math.abs(ny - focusY);
        const blurMix = clamp01((distFromFocus - 0.12) / 0.28);
        const rowBase = y * width;
        for (let x = 0; x < width; x++) {
            const idx = (rowBase + x) * 4;
            if (rgba[idx + 3] === 0) continue;
            const bLum = (blurred[idx] + blurred[idx + 1] + blurred[idx + 2]) / (3 * 255);
            const bokehBoost = blurMix * (bLum > 0.72 ? (bLum - 0.72) * 0.45 : 0);
            rgba[idx] = clampByte(rgba[idx] * (1 - blurMix) + blurred[idx] * (blurMix + bokehBoost));
            rgba[idx + 1] = clampByte(rgba[idx + 1] * (1 - blurMix) + blurred[idx + 1] * (blurMix + bokehBoost));
            rgba[idx + 2] = clampByte(rgba[idx + 2] * (1 - blurMix) + blurred[idx + 2] * (blurMix + bokehBoost));
        }
    }
    return rgba;
}

/**
 * Extension de Canevas Outpainting (+20%) par synthèse multi-échelle des bords (Generative Uncrop local).
 */
export function applyCanvasOutpaintExpansion(studio, expandRatio = 0.20) {
    if (!studio || typeof document === 'undefined') return false;
    const oldW = studio.width;
    const oldH = studio.height;
    const padX = Math.max(16, Math.round(oldW * (expandRatio * 0.5)));
    const padY = Math.max(16, Math.round(oldH * (expandRatio * 0.5)));
    const newW = oldW + padX * 2;
    const newH = oldH + padY * 2;

    const oldComp = makeOffscreenCanvas(oldW, oldH);
    renderStudioCompositeToCanvas(studio, oldComp);

    const outCanvas = makeOffscreenCanvas(newW, newH);
    const oCtx = outCanvas.getContext('2d');
    oCtx.drawImage(oldComp, 0, 0, oldW, oldH, 0, 0, newW, newH);
    const bgData = oCtx.getImageData(0, 0, newW, newH);
    applyGaussianBlurFilter(bgData.data, newW, newH, 16);
    oCtx.putImageData(bgData, 0, 0);
    oCtx.drawImage(oldComp, padX, padY);

    studio.width = newW;
    studio.height = newH;
    studio.selectionMask = null;
    studio.selectionBounds = null;
    for (const lyr of studio.layers) {
        if (lyr.kind === 'raster' && lyr.canvas && lyr.canvas.width === oldW && lyr.canvas.height === oldH) {
            const expanded = makeOffscreenCanvas(newW, newH);
            expanded.getContext('2d').drawImage(lyr.canvas, padX, padY);
            lyr.canvas = expanded;
            lyr.width = newW;
            lyr.height = newH;
        } else {
            lyr.x = Math.round((lyr.x || 0) + padX);
            lyr.y = Math.round((lyr.y || 0) + padY);
            lyr.width = newW;
            lyr.height = newH;
        }
        if (lyr.maskCanvas && lyr.maskCanvas.width === oldW && lyr.maskCanvas.height === oldH) {
            const expMask = makeOffscreenCanvas(newW, newH);
            const mCtx = expMask.getContext('2d');
            mCtx.fillStyle = '#000000';
            mCtx.fillRect(0, 0, newW, newH);
            mCtx.drawImage(lyr.maskCanvas, padX, padY);
            lyr.maskCanvas = expMask;
        }
    }

    const outpaintBase = createStudioLayer({
        name: '⛶ Extension Outpaint (+20%)',
        kind: 'raster',
        width: newW,
        height: newH,
        canvas: outCanvas,
    });
    studio.layers.unshift(outpaintBase);
    snapshotStudioHistory(studio, `Extension Outpaint (${newW}×${newH} px)`);
    return true;
}

/**
 * Déformation Grille Warp Perspective 3×3 (maillage et perspective) :
 * Déforme un tampon RGBA selon un mode géométrique ('perspective-tilt', 'arch-wave', 'fisheye-bulge')
 * avec échantillonnage bilinéaire inverse.
 */
export function applyPerspectiveMeshWarpFilter(rgba, width, height, mode = 'perspective-tilt', strength = 0.22) {
    if (!rgba || !width || !height) return rgba;
    const copy = new Uint8Array(rgba);
    const s = Math.max(-0.6, Math.min(0.6, Number(strength) || 0.22));

    for (let y = 0; y < height; y++) {
        const ny = (y / Math.max(1, height - 1)) * 2 - 1; // -1 .. +1
        for (let x = 0; x < width; x++) {
            const nx = (x / Math.max(1, width - 1)) * 2 - 1; // -1 .. +1
            let u = nx;
            let v = ny;
            if (mode === 'arch-wave') {
                v = ny + Math.sin(nx * Math.PI) * s * 0.45;
            } else if (mode === 'fisheye-bulge') {
                const r2 = nx * nx + ny * ny;
                const factor = 1 - s * 0.42 * (1 - r2);
                u = nx * factor;
                v = ny * factor;
            } else {
                // perspective-tilt + cambrure 3x3
                const persp = Math.max(0.35, 1 - ny * s * 0.55);
                u = nx / persp;
                v = ny + (nx * nx - 0.3) * s * 0.18;
            }

            const sx = ((u + 1) * 0.5) * (width - 1);
            const sy = ((v + 1) * 0.5) * (height - 1);
            const dst = (y * width + x) * 4;
            if (sx < 0 || sx >= width - 1 || sy < 0 || sy >= height - 1) {
                const cx = Math.max(0, Math.min(width - 1, Math.round(sx)));
                const cy = Math.max(0, Math.min(height - 1, Math.round(sy)));
                const cIdx = (cy * width + cx) * 4;
                rgba[dst] = copy[cIdx];
                rgba[dst + 1] = copy[cIdx + 1];
                rgba[dst + 2] = copy[cIdx + 2];
                rgba[dst + 3] = copy[cIdx + 3];
                continue;
            }
            const x0 = Math.floor(sx);
            const y0 = Math.floor(sy);
            const fx = sx - x0;
            const fy = sy - y0;
            const i00 = (y0 * width + x0) * 4;
            const i10 = (y0 * width + (x0 + 1)) * 4;
            const i01 = ((y0 + 1) * width + x0) * 4;
            const i11 = ((y0 + 1) * width + (x0 + 1)) * 4;
            for (let c = 0; c < 4; c++) {
                const top = copy[i00 + c] * (1 - fx) + copy[i10 + c] * fx;
                const bot = copy[i01 + c] * (1 - fx) + copy[i11 + c] * fx;
                rgba[dst + c] = clampByte(top * (1 - fy) + bot * fy);
            }
        }
    }
    return rgba;
}

/**
 * Déformation par épingles d'ancrage :
 * Déforme élastiquement l'image selon une liste de punaises [{ fromX, fromY, toX, toY, radius }]
 * par pondération inverse de la distance (Inverse Distance Weighted MLS).
 */
export function applyPuppetPinWarp(rgba, width, height, pins = []) {
    if (!rgba || !width || !height || !Array.isArray(pins) || pins.length === 0) return rgba;
    const copy = new Uint8Array(rgba);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let dispX = 0;
            let dispY = 0;
            for (const pin of pins) {
                const dx = x - Number(pin.toX ?? pin.fromX ?? 0);
                const dy = y - Number(pin.toY ?? pin.fromY ?? 0);
                const rad = Math.max(8, Number(pin.radius ?? Math.min(width, height) * 0.35));
                const d2 = dx * dx + dy * dy;
                if (d2 >= rad * rad) continue;
                const w = (1 - d2 / (rad * rad)) ** 2;
                dispX += (Number(pin.toX || 0) - Number(pin.fromX || 0)) * w;
                dispY += (Number(pin.toY || 0) - Number(pin.fromY || 0)) * w;
            }
            if (Math.abs(dispX) < 0.05 && Math.abs(dispY) < 0.05) continue;
            const sx = Math.max(0, Math.min(width - 1.001, x - dispX));
            const sy = Math.max(0, Math.min(height - 1.001, y - dispY));
            const x0 = Math.floor(sx);
            const y0 = Math.floor(sy);
            const fx = sx - x0;
            const fy = sy - y0;
            const i00 = (y0 * width + x0) * 4;
            const i10 = (y0 * width + Math.min(width - 1, x0 + 1)) * 4;
            const i01 = (Math.min(height - 1, y0 + 1) * width + x0) * 4;
            const i11 = (Math.min(height - 1, y0 + 1) * width + Math.min(width - 1, x0 + 1)) * 4;
            const dst = (y * width + x) * 4;
            for (let c = 0; c < 4; c++) {
                const top = copy[i00 + c] * (1 - fx) + copy[i10 + c] * fx;
                const bot = copy[i01 + c] * (1 - fx) + copy[i11 + c] * fx;
                rgba[dst + c] = clampByte(top * (1 - fy) + bot * fy);
            }
        }
    }
    return rgba;
}

/**
 * Écrêtage de Fusion « Comparaison sur Gris » (calque actif / calque inférieur) :
 * Calcule le facteur d'opacité conditionnelle [0..1] d'un pixel source (srcR, srcG, srcB dans 0..255)
 * au-dessus d'un pixel sous-jacent (dstR, dstG, dstB dans 0..255) avec transition progressive (feather).
 */
export function computeBlendIfWeight(srcR, srcG, srcB, dstR, dstG, dstB, blendIf = null) {
    if (!blendIf) return 1.0;
    const tBlack = Number(blendIf.thisBlack ?? 0);
    const tWhite = Number(blendIf.thisWhite ?? 255);
    const uBlack = Number(blendIf.underBlack ?? 0);
    const uWhite = Number(blendIf.underWhite ?? 255);
    if (tBlack <= 0 && tWhite >= 255 && uBlack <= 0 && uWhite >= 255) return 1.0;

    const feather = Math.max(4, Number(blendIf.feather ?? 24));
    const srcLum = 0.2126 * srcR + 0.7152 * srcG + 0.0722 * srcB;
    const dstLum = 0.2126 * dstR + 0.7152 * dstG + 0.0722 * dstB;

    let w = 1.0;
    if (tBlack > 0) {
        w *= clamp01((srcLum - (tBlack - feather * 0.5)) / feather);
    }
    if (tWhite < 255) {
        w *= 1.0 - clamp01((srcLum - (tWhite - feather * 0.5)) / feather);
    }
    if (uBlack > 0) {
        w *= clamp01((dstLum - (uBlack - feather * 0.5)) / feather);
    }
    if (uWhite < 255) {
        w *= 1.0 - clamp01((dstLum - (uWhite - feather * 0.5)) / feather);
    }
    return clamp01(w);
}

/**
 * Objet Dynamique Lié RAW (Smart Object Chambre Noire ↔ Atelier Calques) :
 * Évalue de façon non-destructive une recette RAW locale (exposure EV, contrast, temperature, saturation)
 * sur un tampon RGBA source sans altérer les pixels d'origine.
 */
export function applySmartDevelopToRgba(srcRgba, width, height, smartDevelop = {}) {
    const out = new Uint8ClampedArray(srcRgba.length);
    const expGain = Math.pow(2, Number(smartDevelop.exposure || 0));
    const contFactor = 1 + (Number(smartDevelop.contrast || 0) / 100) * 0.75;
    const temp = (Number(smartDevelop.temperature || 0) / 100) * 0.22;
    const satBoost = 1 + (Number(smartDevelop.saturation || 0) / 100);

    for (let i = 0; i < srcRgba.length; i += 4) {
        let r = (srcRgba[i] / 255) * expGain * (1 + temp);
        let g = (srcRgba[i + 1] / 255) * expGain;
        let b = (srcRgba[i + 2] / 255) * expGain * (1 - temp);
        r = clamp01((r - 0.5) * contFactor + 0.5);
        g = clamp01((g - 0.5) * contFactor + 0.5);
        b = clamp01((b - 0.5) * contFactor + 0.5);
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = clamp01(lum + (r - lum) * satBoost);
        g = clamp01(lum + (g - lum) * satBoost);
        b = clamp01(lum + (b - lum) * satBoost);
        out[i] = clampByte(r * 255);
        out[i + 1] = clampByte(g * 255);
        out[i + 2] = clampByte(b * 255);
        out[i + 3] = srcRgba[i + 3];
    }
    return out;
}

/**
 * Pont Audio-Visuel Kaona Suite : Extraction de Palette Chromatique Dominante (K-bins perceptuels)
 * à partir d'un tampon RGBA pour créer une Courbe de Transfert harmonisée ou exporter une Charte Couleur.
 */
export function extractColorPaletteFromRgba(rgba, width, height, count = 5) {
    if (!rgba || !width || !height) return [];
    const buckets = new Map();
    const step = Math.max(4, Math.floor((width * height) / 4096) * 4);
    let total = 0;

    for (let i = 0; i < rgba.length; i += step) {
        if (rgba[i + 3] < 32) continue;
        const r = rgba[i];
        const g = rgba[i + 1];
        const b = rgba[i + 2];
        // Quantifier sur une grille 6x6x6
        const qr = Math.min(5, Math.floor((r / 256) * 6));
        const qg = Math.min(5, Math.floor((g / 256) * 6));
        const qb = Math.min(5, Math.floor((b / 256) * 6));
        const key = (qr << 8) | (qg << 4) | qb;
        let entry = buckets.get(key);
        if (!entry) {
            entry = { rSum: 0, gSum: 0, bSum: 0, count: 0 };
            buckets.set(key, entry);
        }
        entry.rSum += r;
        entry.gSum += g;
        entry.bSum += b;
        entry.count++;
        total++;
    }

    const sorted = [...buckets.values()]
        .sort((a, b) => b.count - a.count)
        .slice(0, Math.max(1, count));

    return sorted.map((b) => {
        const r = Math.round(b.rSum / b.count);
        const g = Math.round(b.gSum / b.count);
        const bl = Math.round(b.bSum / b.count);
        const luma = Number(((0.2126 * r + 0.7152 * g + 0.0722 * bl) / 255).toFixed(3));
        return {
            hex: rgbToHex(r, g, bl),
            rgb: [r, g, bl],
            luma,
            ratio: total > 0 ? Number((b.count / total).toFixed(3)) : 0,
        };
    });
}


// ---------------------------------------------------------------------------
// 2b. Filtres Studio Multi-Passes
// ---------------------------------------------------------------------------

/**
 * Flou Gaussien séparable rapide (2 passes 1D horizontale + verticale).
 */
export function applyGaussianBlurFilter(rgba, width, height, radius = 6) {
    const rad = Math.max(1, Math.min(48, Math.round(radius)));
    const sigma = Math.max(0.8, rad / 2.2);
    const kernel = new Float32Array(rad * 2 + 1);
    let kSum = 0;
    for (let i = -rad; i <= rad; i++) {
        const w = Math.exp(-(i * i) / (2 * sigma * sigma));
        kernel[i + rad] = w;
        kSum += w;
    }
    for (let i = 0; i < kernel.length; i++) kernel[i] /= kSum;

    const tmp = new Uint8Array(rgba.length);

    // Passe Horizontale
    for (let y = 0; y < height; y++) {
        const rowBase = y * width;
        for (let x = 0; x < width; x++) {
            let sr = 0, sg = 0, sb = 0, sa = 0;
            for (let k = -rad; k <= rad; k++) {
                const sx = Math.max(0, Math.min(width - 1, x + k));
                const sIdx = (rowBase + sx) * 4;
                const kw = kernel[k + rad];
                sr += rgba[sIdx] * kw;
                sg += rgba[sIdx + 1] * kw;
                sb += rgba[sIdx + 2] * kw;
                sa += rgba[sIdx + 3] * kw;
            }
            const dIdx = (rowBase + x) * 4;
            tmp[dIdx] = clampByte(sr);
            tmp[dIdx + 1] = clampByte(sg);
            tmp[dIdx + 2] = clampByte(sb);
            tmp[dIdx + 3] = clampByte(sa);
        }
    }

    // Passe Verticale
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let sr = 0, sg = 0, sb = 0, sa = 0;
            for (let k = -rad; k <= rad; k++) {
                const sy = Math.max(0, Math.min(height - 1, y + k));
                const sIdx = (sy * width + x) * 4;
                const kw = kernel[k + rad];
                sr += tmp[sIdx] * kw;
                sg += tmp[sIdx + 1] * kw;
                sb += tmp[sIdx + 2] * kw;
                sa += tmp[sIdx + 3] * kw;
            }
            const dIdx = (y * width + x) * 4;
            rgba[dIdx] = clampByte(sr);
            rgba[dIdx + 1] = clampByte(sg);
            rgba[dIdx + 2] = clampByte(sb);
            rgba[dIdx + 3] = clampByte(sa);
        }
    }
    return rgba;
}

/**
 * Accentuation / Netteté Pro (Unsharp Mask : original + amount * (original - flou)).
 */
export function applyUnsharpMaskFilter(rgba, width, height, amount = 1.25, radius = 2) {
    const orig = new Uint8Array(rgba);
    const blurred = new Uint8Array(rgba);
    applyGaussianBlurFilter(blurred, width, height, radius);
    const pixCount = width * height;
    for (let i = 0; i < pixCount; i++) {
        const idx = i * 4;
        for (let c = 0; c < 3; c++) {
            const diff = orig[idx + c] - blurred[idx + c];
            rgba[idx + c] = clampByte(orig[idx + c] + diff * amount);
        }
    }
    return rgba;
}

/**
 * Filtre Passe-Haut (High Pass) centré sur gris neutre 128 :
 * Idéal en mode de fusion « Incrustation (Overlay) » ou « Lumière tamisée (Soft Light) » pour la netteté portrait.
 */
export function applyHighPassFilter(rgba, width, height, radius = 3) {
    const orig = new Uint8Array(rgba);
    const blurred = new Uint8Array(rgba);
    applyGaussianBlurFilter(blurred, width, height, radius);
    const pixCount = width * height;
    for (let i = 0; i < pixCount; i++) {
        const idx = i * 4;
        for (let c = 0; c < 3; c++) {
            rgba[idx + c] = clampByte(128 + (orig[idx + c] - blurred[idx + c]) * 1.35);
        }
    }
    return rgba;
}

/**
 * Filtre Grain Pellicule Argentique & Vignettage Optique Doux.
 */
export function applyFilmGrainAndVignetteFilter(rgba, width, height, grainAmount = 18, vignetteAmount = 0.28) {
    let seed = 133742;
    const nextRand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return (seed / 4294967295) - 0.5;
    };
    for (let y = 0; y < height; y++) {
        const ny = (y / Math.max(1, height - 1)) - 0.5;
        for (let x = 0; x < width; x++) {
            const nx = (x / Math.max(1, width - 1)) - 0.5;
            const r2 = (nx * nx + ny * ny) * 2.2;
            const vig = Math.max(0.25, 1 - r2 * vignetteAmount);
            const gNoise = nextRand() * grainAmount * 2;
            const idx = (y * width + x) * 4;
            if (rgba[idx + 3] === 0) continue;
            rgba[idx] = clampByte(rgba[idx] * vig + gNoise);
            rgba[idx + 1] = clampByte(rgba[idx + 1] * vig + gNoise);
            rgba[idx + 2] = clampByte(rgba[idx + 2] * vig + gNoise);
        }
    }
    return rgba;
}

/**
 * Niveaux Automatiques (Auto-Tone Histogram Stretch 1% - 99%).
 */
export function applyAutoLevelsFilter(rgba, width, height) {
    const hist = new Uint32Array(256);
    let totalOpaque = 0;
    const pixCount = width * height;
    for (let i = 0; i < pixCount; i++) {
        const idx = i * 4;
        if (rgba[idx + 3] < 16) continue;
        const lum = clampByte(0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]);
        hist[lum]++;
        totalOpaque++;
    }
    if (totalOpaque < 16) return rgba;
    const lowTarget = totalOpaque * 0.01;
    const highTarget = totalOpaque * 0.99;
    let acc = 0;
    let minL = 0;
    let maxL = 255;
    for (let i = 0; i < 256; i++) {
        acc += hist[i];
        if (acc >= lowTarget) { minL = i; break; }
    }
    acc = 0;
    for (let i = 0; i < 256; i++) {
        acc += hist[i];
        if (acc >= highTarget) { maxL = i; break; }
    }
    const span = Math.max(12, maxL - minL);
    for (let i = 0; i < pixCount; i++) {
        const idx = i * 4;
        if (rgba[idx + 3] === 0) continue;
        rgba[idx] = clampByte(((rgba[idx] - minL) / span) * 255);
        rgba[idx + 1] = clampByte(((rgba[idx + 1] - minL) / span) * 255);
        rgba[idx + 2] = clampByte(((rgba[idx + 2] - minL) / span) * 255);
    }
    return rgba;
}

// ---------------------------------------------------------------------------
// 2b. Nouveautés Atelier Calques v0.8.0 :
//     - Motifs Procéduraux & Textures Analogiques (Pattern Fill `Patn` .PSD)
//     - Point de Fuite 3D (Vanishing Point Perspective Projection)
//     - Focus Stacking Macro (Laplacien local) & Pile Médiane Anti-Touristes
//     - Simulateur d'Objectifs Anamorphiques Cinéma (Streak Flare Bleu & Vignette Ovale 2.0×)
//     - Guides Magnétiques d'Alignement (Smart Guides) & Découpe Multi-Plans (Artboards)
// ---------------------------------------------------------------------------

export const PROCEDURAL_PATTERNS = [
    { id: 'film-dust', label: '🎞 Poussières & Rayures Pellicule 35mm', defaultBlend: 'screen' },
    { id: 'light-leak', label: '🔥 Fuite de Lumière Analogique (Light Leak)', defaultBlend: 'screen' },
    { id: 'halftone-riso', label: ' Newspaper Trame Demi-Teinte & Risographie', defaultBlend: 'overlay' },
    { id: 'fine-art-canvas', label: '📜 Papier Coton Baryté & Grain Fine-Art', defaultBlend: 'soft-light' },
];

/**
 * Génère un tampon RGBA procédural déterministe pour un calque de Motif / Texture (`Patn` .PSD).
 */
export function generateProceduralPatternRgba(width, height, patternType = 'film-dust') {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const out = new Uint8Array(w * h * 4);

    let seed = 1337;
    const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    };

    if (patternType === 'light-leak') {
        for (let y = 0; y < h; y++) {
            const ny = y / Math.max(1, h - 1);
            for (let x = 0; x < w; x++) {
                const nx = x / Math.max(1, w - 1);
                const wave1 = Math.max(0, 1 - Math.hypot((nx - 0.12) * 1.4, (ny - 0.35) * 0.9));
                const wave2 = Math.max(0, 1 - Math.hypot((nx - 0.88) * 1.6, (ny - 0.68) * 1.1));
                const streak = Math.max(0, Math.exp(-(((nx - 0.18) * 5.5) ** 2)) * (0.6 + 0.4 * Math.sin(ny * 9)));
                const r = clampByte((wave1 * 255 + streak * 220 + wave2 * 180));
                const g = clampByte((wave1 * 115 + streak * 95 + wave2 * 50));
                const b = clampByte((wave2 * 155 + wave1 * 28));
                const a = clampByte(Math.min(255, (wave1 * 0.85 + wave2 * 0.65 + streak * 0.55) * 255));
                const idx = (y * w + x) * 4;
                out[idx] = r;
                out[idx + 1] = g;
                out[idx + 2] = b;
                out[idx + 3] = a;
            }
        }
        return out;
    }

    if (patternType === 'halftone-riso') {
        const cell = Math.max(4, Math.round(Math.min(w, h) / 72));
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const gx = (x % cell) - cell * 0.5;
                const gy = (y % cell) - cell * 0.5;
                const dist = Math.hypot(gx, gy) / (cell * 0.65);
                const dot = dist < 0.58 ? 225 : 42;
                const idx = (y * w + x) * 4;
                out[idx] = dot;
                out[idx + 1] = clampByte(dot * 0.96);
                out[idx + 2] = clampByte(dot * 0.88);
                out[idx + 3] = 185;
            }
        }
        return out;
    }

    if (patternType === 'fine-art-canvas') {
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const weaveX = Math.sin(x * 0.85) * 14;
                const weaveY = Math.cos(y * 0.85) * 14;
                const fiber = (rand() - 0.5) * 22;
                const val = clampByte(132 + weaveX + weaveY + fiber);
                const idx = (y * w + x) * 4;
                out[idx] = clampByte(val + 6);
                out[idx + 1] = clampByte(val + 3);
                out[idx + 2] = clampByte(val - 4);
                out[idx + 3] = 210;
            }
        }
        return out;
    }

    // Par défaut : 'film-dust' (Poussières, micro-fibres & rayures verticales argentiques)
    const scratchCols = [Math.floor(w * 0.23), Math.floor(w * 0.67), Math.floor(w * 0.81)];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            let lum = 0;
            if (scratchCols.includes(x) && rand() > 0.18) {
                lum = 195 + Math.round(rand() * 55);
            } else if (rand() > 0.9965) {
                lum = 210 + Math.round(rand() * 45);
            }
            out[idx] = lum;
            out[idx + 1] = clampByte(lum * 0.96);
            out[idx + 2] = clampByte(lum * 0.88);
            out[idx + 3] = lum > 0 ? clampByte(lum) : 0;
        }
    }
    return out;
}

/**
 * Outil « Point de Fuite » (Vanishing Point 3D Plane Projection) :
 * Projette une grille / motif architectural en perspective 3D dans un quadrilatère `quadCorners`
 * ([topLeft, topRight, bottomRight, bottomLeft]) par interpolation homographique bilinéaire.
 */
export function applyVanishingPointPlaneProject(rgba, width, height, quadCorners = null, accentHex = '#dfd57c') {
    if (!rgba || !width || !height) return rgba;
    const corners = Array.isArray(quadCorners) && quadCorners.length === 4
        ? quadCorners
        : [
            { x: width * 0.22, y: height * 0.18 },
            { x: width * 0.78, y: height * 0.28 },
            { x: width * 0.84, y: height * 0.84 },
            { x: width * 0.16, y: height * 0.74 },
        ];
    const [p00, p10, p11, p01] = corners;
    const [ar, ag, ab] = hexToRgba(accentHex || '#dfd57c', 1);

    const stepsU = Math.max(64, Math.round(width * 0.75));
    const stepsV = Math.max(64, Math.round(height * 0.75));

    for (let iv = 0; iv <= stepsV; iv++) {
        const v = iv / stepsV;
        // Correction de raccourci perspectif (foreshortening) le long de l'axe de fuite
        const vp = (v * v * 0.38) + (v * 0.62);
        for (let iu = 0; iu <= stepsU; iu++) {
            const u = iu / stepsU;
            const x = Math.round(
                (1 - u) * (1 - vp) * p00.x +
                u * (1 - vp) * p10.x +
                u * vp * p11.x +
                (1 - u) * vp * p01.x,
            );
            const y = Math.round(
                (1 - u) * (1 - vp) * p00.y +
                u * (1 - vp) * p10.y +
                u * vp * p11.y +
                (1 - u) * vp * p01.y,
            );
            if (x < 0 || x >= width || y < 0 || y >= height) continue;

            const isBorder = u < 0.018 || u > 0.982 || v < 0.018 || v > 0.982;
            const isGridLine = Math.abs((u * 6) - Math.round(u * 6)) < 0.032
                || Math.abs((vp * 6) - Math.round(vp * 6)) < 0.032;

            const idx = (y * width + x) * 4;
            if (isBorder || isGridLine) {
                const blend = isBorder ? 0.85 : 0.48;
                rgba[idx] = clampByte(rgba[idx] * (1 - blend) + ar * blend);
                rgba[idx + 1] = clampByte(rgba[idx + 1] * (1 - blend) + ag * blend);
                rgba[idx + 2] = clampByte(rgba[idx + 2] * (1 - blend) + ab * blend);
                rgba[idx + 3] = Math.max(rgba[idx + 3], 235);
            } else {
                // Éclairage de surface perspectif subtil
                const shade = 0.12 * (1 - vp);
                rgba[idx] = clampByte(rgba[idx] + ar * shade);
                rgba[idx + 1] = clampByte(rgba[idx + 1] + ag * shade);
                rgba[idx + 2] = clampByte(rgba[idx + 2] + ab * shade);
                rgba[idx + 3] = Math.max(rgba[idx + 3], 180);
            }
        }
    }
    return rgba;
}

/**
 * Empilement de Profondeur de Champ (Focus Stacking Macro) :
 * Pour chaque pixel (x, y), évalue l'énergie Laplacienne locale (netteté 3×3) sur chaque calque
 * de `layerRgbaList` et sélectionne le pixel du calque le plus net.
 */
export function computeFocusStackMergedRgba(layerRgbaList = [], width = 64, height = 64) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const out = new Uint8Array(w * h * 4);
    if (!Array.isArray(layerRgbaList) || layerRgbaList.length === 0) return out;
    if (layerRgbaList.length === 1) {
        out.set(layerRgbaList[0].subarray(0, w * h * 4));
        return out;
    }

    const lumAt = (buf, x, y) => {
        const cx = Math.max(0, Math.min(w - 1, x));
        const cy = Math.max(0, Math.min(h - 1, y));
        const i = (cy * w + cx) * 4;
        return 0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2];
    };

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let bestLayerIdx = 0;
            let bestEnergy = -1;
            for (let k = 0; k < layerRgbaList.length; k++) {
                const buf = layerRgbaList[k];
                if (!buf || buf.length < w * h * 4) continue;
                const c = lumAt(buf, x, y);
                const lap = Math.abs(
                    4 * c
                    - lumAt(buf, x - 1, y)
                    - lumAt(buf, x + 1, y)
                    - lumAt(buf, x, y - 1)
                    - lumAt(buf, x, y + 1),
                );
                if (lap > bestEnergy) {
                    bestEnergy = lap;
                    bestLayerIdx = k;
                }
            }
            const winner = layerRgbaList[bestLayerIdx];
            const idx = (y * w + x) * 4;
            out[idx] = winner[idx];
            out[idx + 1] = winner[idx + 1];
            out[idx + 2] = winner[idx + 2];
            out[idx + 3] = Math.max(220, winner[idx + 3]);
        }
    }
    return out;
}

/**
 * Mode d'Empilement Médiane Anti-Touristes & Réduction de Bruit Temporel (Stack Mode Median) :
 * Calcule la médiane statistique canal par canal à travers tous les calques de `layerRgbaList`,
 * éliminant automatiquement les passants/véhicules en mouvement ou le bruit ISO aléatoire.
 */
export function computeMedianStackMergedRgba(layerRgbaList = [], width = 64, height = 64) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const out = new Uint8Array(w * h * 4);
    const valid = (layerRgbaList || []).filter((b) => b && b.length >= w * h * 4);
    if (valid.length === 0) return out;
    if (valid.length === 1) {
        out.set(valid[0].subarray(0, w * h * 4));
        return out;
    }

    const n = valid.length;
    const mid = Math.floor(n / 2);
    const colR = new Array(n);
    const colG = new Array(n);
    const colB = new Array(n);

    for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        for (let k = 0; k < n; k++) {
            colR[k] = valid[k][idx];
            colG[k] = valid[k][idx + 1];
            colB[k] = valid[k][idx + 2];
        }
        colR.sort((a, b) => a - b);
        colG.sort((a, b) => a - b);
        colB.sort((a, b) => a - b);
        out[idx] = n % 2 === 1 ? colR[mid] : Math.round((colR[mid - 1] + colR[mid]) * 0.5);
        out[idx + 1] = n % 2 === 1 ? colG[mid] : Math.round((colG[mid - 1] + colG[mid]) * 0.5);
        out[idx + 2] = n % 2 === 1 ? colB[mid] : Math.round((colB[mid - 1] + colB[mid]) * 0.5);
        out[idx + 3] = 255;
    }
    return out;
}

/**
 * Simulateur d'Objectifs Anamorphiques Cinéma (optiques anamorphiques 2.0×) :
 * - Flares horizontaux bleutés/ambre (« Anamorphic Horizontal Streak Flares ») générés par les hautes lumières,
 * - Vignettage ovale anamorphique 2.0× et frange optique latérale.
 */
export function applyAnamorphicCinemaFilter(rgba, width, height, streakIntensity = 0.65, ovalVignette = 0.32) {
    if (!rgba || !width || !height) return rgba;
    const copy = new Uint8Array(rgba);
    const str = clamp01(streakIntensity);
    const vig = clamp01(ovalVignette);

    for (let y = 0; y < height; y++) {
        const ny = (y / Math.max(1, height - 1)) * 2 - 1;
        // Calculer le profil d'énergie lumineuse horizontale de la ligne pour les streaks anamorphiques
        let rowPeak = 0;
        let peakX = width * 0.5;
        for (let x = 0; x < width; x += 2) {
            const i = (y * width + x) * 4;
            const lum = (0.2126 * copy[i] + 0.7152 * copy[i + 1] + 0.0722 * copy[i + 2]) / 255;
            if (lum > rowPeak) {
                rowPeak = lum;
                peakX = x;
            }
        }
        const flareTrigger = Math.max(0, (rowPeak - 0.58) / 0.42) * str;

        for (let x = 0; x < width; x++) {
            const nx = (x / Math.max(1, width - 1)) * 2 - 1;
            const idx = (y * width + x) * 4;

            // Streak horizontal bleu-cyan centré sur le pic lumineux de la ligne
            const distFromPeak = Math.abs(x - peakX) / Math.max(1, width * 0.42);
            const streakEnvelope = flareTrigger * Math.exp(-distFromPeak * 2.2);

            // Vignettage ovale 2.0× (rapport d'aspect anamorphique)
            const ovalR2 = (nx * 0.85) ** 2 + (ny * 1.45) ** 2;
            const vigFactor = 1 - clamp01(ovalR2 * 0.48) * vig;

            const r = copy[idx] * vigFactor + streakEnvelope * 35;
            const g = copy[idx + 1] * vigFactor + streakEnvelope * 145;
            const b = copy[idx + 2] * vigFactor + streakEnvelope * 255;

            rgba[idx] = clampByte(r);
            rgba[idx + 1] = clampByte(g);
            rgba[idx + 2] = clampByte(b);
        }
    }
    return rgba;
}

/**
 * Calcule les Guides Magnétiques d'Alignement (Smart Guides) lors du déplacement d'un calque :
 * détecte l'alignement sur le centre horizontal/vertical du document et la grille des tiers,
 * aimante les coordonnées si la distance est <= `tolerance` px.
 */
export function computeSmartAlignmentGuides(layer, docWidth, docHeight, tolerance = 8) {
    if (!layer || !docWidth || !docHeight) {
        return { snappedX: layer?.x || 0, snappedY: layer?.y || 0, guides: [] };
    }
    const guides = [];
    const isPointAnchor = layer.kind === 'text';
    const centerX = isPointAnchor ? (layer.x || 0) : (layer.x || 0) + (layer.width || docWidth) * 0.5;
    const centerY = isPointAnchor ? (layer.y || 0) : (layer.y || 0) + (layer.height || docHeight) * 0.5;

    let snappedX = layer.x || 0;
    let snappedY = layer.y || 0;

    const targetXs = [
        { pos: docWidth * 0.5, label: 'Centre V' },
        { pos: docWidth / 3, label: 'Tiers Gauche' },
        { pos: (docWidth * 2) / 3, label: 'Tiers Droit' },
    ];
    const targetYs = [
        { pos: docHeight * 0.5, label: 'Centre H' },
        { pos: docHeight / 3, label: 'Tiers Haut' },
        { pos: (docHeight * 2) / 3, label: 'Tiers Bas' },
    ];

    for (const tx of targetXs) {
        if (Math.abs(centerX - tx.pos) <= tolerance) {
            snappedX = isPointAnchor ? Math.round(tx.pos) : Math.round(tx.pos - (layer.width || docWidth) * 0.5);
            guides.push({ axis: 'vertical', pos: Math.round(tx.pos), label: tx.label });
            break;
        }
    }
    for (const ty of targetYs) {
        if (Math.abs(centerY - ty.pos) <= tolerance) {
            snappedY = isPointAnchor ? Math.round(ty.pos) : Math.round(ty.pos - (layer.height || docHeight) * 0.5);
            guides.push({ axis: 'horizontal', pos: Math.round(ty.pos), label: ty.label });
            break;
        }
    }

    return { snappedX, snappedY, guides };
}

/**
 * Découpe la Table de Montage Multi-Plans de Travail (Artboards : Diptyque 2×, Triptyque 3×, Carrousel 4×)
 * en tranches indépendantes prêtes pour l'export ou le catalogue.
 */
export function sliceStudioArtboards(studio) {
    const w = Math.max(1, Math.round(studio?.width || 1440));
    const h = Math.max(1, Math.round(studio?.height || 960));
    const layout = studio?.artboardLayout || 'single';
    const count = layout === 'diptych-2' ? 2 : (layout === 'triptych-3' ? 3 : (layout === 'carousel-4' ? 4 : 1));
    const sliceW = Math.max(1, Math.floor(w / count));
    const slices = [];

    for (let i = 0; i < count; i++) {
        const x = i * sliceW;
        const curW = i === count - 1 ? (w - x) : sliceW;
        slices.push({
            index: i + 1,
            label: count === 1 ? 'Plan Unique' : `Plan ${i + 1}/${count}`,
            x,
            y: 0,
            width: curW,
            height: h,
        });
    }
    return slices;
}

// ---------------------------------------------------------------------------
// 2c. Nouveautés Atelier Calques v1.0.0 (B6, B7, B8, B9, B10) :
//     - B6 : Pinceau d'Historique (History Brush `H`) & Instantanés Temporels
//     - B7 : Fluidité Visage Paramétrique ($C^2$)
//     - B8 : Galerie de Flou Optique Physique & Bokeh Polygonal 6/8/9 Lamelles
//     - B9 : Vectorisation Intelligente « Sélection / Silhouette → Tracé Bézier .SVG »
//     - B10 : Exporteur d'Actifs Multi-Échelles (@1x / @2x / @3x) & Outil Tranche (Slices)
// ---------------------------------------------------------------------------

/**
 * B6 — Pinceau d'Historique (`H`) :
 * Restaure localement les pixels d'un état temporel antérieur (`sourceRgba`) dans `targetRgba`
 * autour de `(cx, cy)` avec dureté et opacité progressives.
 */
export function applyHistoryBrushDab(
    targetRgba,
    sourceRgba,
    width,
    height,
    cx,
    cy,
    radius = 22,
    hardness = 65,
    opacity = 0.9,
) {
    if (!targetRgba || !sourceRgba || !width || !height) return targetRgba;
    const len = width * height * 4;
    if (targetRgba.length < len || sourceRgba.length < len) return targetRgba;

    const r = Math.max(1.5, Number(radius) || 22);
    const hardStop = Math.max(0, Math.min(0.96, (Number(hardness) || 65) / 100));
    const op = clamp01(Number(opacity) ?? 0.9);

    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(width - 1, Math.ceil(cx + r));
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(height - 1, Math.ceil(cy + r));

    for (let y = minY; y <= maxY; y++) {
        const dy = y - cy;
        for (let x = minX; x <= maxX; x++) {
            const dx = x - cx;
            const dist = Math.hypot(dx, dy);
            if (dist > r) continue;
            const norm = dist / r;
            const falloff = norm <= hardStop
                ? 1
                : clamp01(1 - (norm - hardStop) / Math.max(0.04, 1 - hardStop));
            const blend = falloff * falloff * op;
            const idx = (y * width + x) * 4;
            targetRgba[idx] = clampByte(targetRgba[idx] * (1 - blend) + sourceRgba[idx] * blend);
            targetRgba[idx + 1] = clampByte(targetRgba[idx + 1] * (1 - blend) + sourceRgba[idx + 1] * blend);
            targetRgba[idx + 2] = clampByte(targetRgba[idx + 2] * (1 - blend) + sourceRgba[idx + 2] * blend);
            targetRgba[idx + 3] = clampByte(targetRgba[idx + 3] * (1 - blend) + sourceRgba[idx + 3] * blend);
        }
    }
    return targetRgba;
}

/**
 * Détecte heuristiquement l'ellipse englobante d'un visage (tons chairs chauds + saillance centrale)
 * avec repli déterministe centré portrait.
 */
export function detectPortraitFaceEllipse(rgba, width, height) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    let sumX = 0;
    let sumY = 0;
    let sumW = 0;

    if (rgba && rgba.length >= w * h * 4) {
        const stepY = Math.max(1, Math.floor(h / 96));
        const stepX = Math.max(1, Math.floor(w / 96));
        for (let y = Math.floor(h * 0.10); y < Math.ceil(h * 0.82); y += stepY) {
            const ny = (y / Math.max(1, h - 1)) - 0.44;
            for (let x = Math.floor(w * 0.15); x < Math.ceil(w * 0.85); x += stepX) {
                const idx = (y * w + x) * 4;
                if (rgba[idx + 3] < 32) continue;
                const r = rgba[idx];
                const g = rgba[idx + 1];
                const b = rgba[idx + 2];
                const isWarmSkin = r > 75 && g > 40 && b > 25 && r > g && g >= b * 0.78 && (r - b) > 14 && (r - g) < 115;
                if (!isWarmSkin) continue;
                const nx = (x / Math.max(1, w - 1)) - 0.5;
                const prior = Math.max(0.15, 1 - (nx * nx * 2.2 + ny * ny * 2.0));
                sumX += x * prior;
                sumY += y * prior;
                sumW += prior;
            }
        }
    }

    const cx = sumW > 6 ? (sumX / sumW) : (w * 0.5);
    const cy = sumW > 6 ? (sumY / sumW) : (h * 0.44);
    const rx = Math.max(12, Math.min(w * 0.4, Math.min(w, h) * 0.25));
    const ry = Math.max(14, Math.min(h * 0.44, rx * 1.24));
    return { cx, cy, rx, ry };
}

/**
 * B7 — Fluidité Visage Paramétrique :
 * Applique un champ de déformation lisse $C^2$ inversement échantillonné en bilinéaire sur :
 * - `eyeSize` (-100..+100) : agrandissement / réduction symétrique de l'iris et du regard
 * - `eyeDistance` (-100..+100) : écartement inter-pupillaire
 * - `noseWidth` (-100..+100) : affinement / élargissement des ailes du nez
 * - `smile` (-100..+100) : relèvement naturel des commissures des lèvres
 * - `jawline` (-100..+100) : sculpture / affinement de l'ovale du visage et de la mâchoire
 */
export function applyFaceWarpRgba(
    rgba,
    width,
    height,
    {
        eyeSize = 0,
        eyeDistance = 0,
        noseWidth = 0,
        smile = 0,
        jawline = 0,
        faceCenter = null,
    } = {},
) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (!rgba || rgba.length < w * h * 4) return rgba;

    const kEyeSize = Math.max(-1, Math.min(1, Number(eyeSize || 0) / 100));
    const kEyeDist = Math.max(-1, Math.min(1, Number(eyeDistance || 0) / 100));
    const kNose = Math.max(-1, Math.min(1, Number(noseWidth || 0) / 100));
    const kSmile = Math.max(-1, Math.min(1, Number(smile || 0) / 100));
    const kJaw = Math.max(-1, Math.min(1, Number(jawline || 0) / 100));

    if (
        Math.abs(kEyeSize) < 0.005 &&
        Math.abs(kEyeDist) < 0.005 &&
        Math.abs(kNose) < 0.005 &&
        Math.abs(kSmile) < 0.005 &&
        Math.abs(kJaw) < 0.005
    ) {
        return rgba;
    }

    const detected = faceCenter && Number.isFinite(faceCenter.x) && Number.isFinite(faceCenter.y)
        ? {
            cx: faceCenter.x,
            cy: faceCenter.y,
            rx: faceCenter.rx || Math.min(w, h) * 0.25,
            ry: faceCenter.ry || Math.min(w, h) * 0.31,
        }
        : detectPortraitFaceEllipse(rgba, w, h);

    const { cx, cy, rx, ry } = detected;
    const copy = new Uint8Array(rgba);

    // Repères anatomiques relatifs à l'ellipse faciale
    const leftEye = { x: cx - rx * 0.35, y: cy - ry * 0.16, r: Math.max(4, rx * 0.30) };
    const rightEye = { x: cx + rx * 0.35, y: cy - ry * 0.16, r: Math.max(4, rx * 0.30) };
    const nose = { x: cx, y: cy + ry * 0.06, r: Math.max(4, rx * 0.32) };
    const leftMouth = { x: cx - rx * 0.27, y: cy + ry * 0.34, r: Math.max(4, rx * 0.28) };
    const rightMouth = { x: cx + rx * 0.27, y: cy + ry * 0.34, r: Math.max(4, rx * 0.28) };
    const leftJaw = { x: cx - rx * 0.82, y: cy + ry * 0.44, r: Math.max(6, rx * 0.56) };
    const rightJaw = { x: cx + rx * 0.82, y: cy + ry * 0.44, r: Math.max(6, rx * 0.56) };

    const c2Weight = (dx, dy, rad) => {
        const q = (dx * dx + dy * dy) / (rad * rad);
        if (q >= 1) return 0;
        const u = 1 - q;
        return u * u * (1 + 2 * q * 0.25); // Noyau Wendland / C2 ultra-progressif
    };

    const minX = Math.max(0, Math.floor(cx - rx * 1.65));
    const maxX = Math.min(w - 1, Math.ceil(cx + rx * 1.65));
    const minY = Math.max(0, Math.floor(cy - ry * 1.45));
    const maxY = Math.min(h - 1, Math.ceil(cy + ry * 1.55));

    for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
            let sx = x;
            let sy = y;

            // 1. Taille & Écartement des yeux
            if (Math.abs(kEyeSize) > 0.005 || Math.abs(kEyeDist) > 0.005) {
                const ldx = x - leftEye.x;
                const ldy = y - leftEye.y;
                const lw = c2Weight(ldx, ldy, leftEye.r);
                if (lw > 0) {
                    sx -= ldx * (kEyeSize * 0.34 * lw) - (kEyeDist * rx * 0.14 * lw);
                    sy -= ldy * (kEyeSize * 0.34 * lw);
                }
                const rdx = x - rightEye.x;
                const rdy = y - rightEye.y;
                const rw = c2Weight(rdx, rdy, rightEye.r);
                if (rw > 0) {
                    sx -= rdx * (kEyeSize * 0.34 * rw) + (kEyeDist * rx * 0.14 * rw);
                    sy -= rdy * (kEyeSize * 0.34 * rw);
                }
            }

            // 2. Largeur du nez (pincement/expansion horizontal anisotrope)
            if (Math.abs(kNose) > 0.005) {
                const ndx = x - nose.x;
                const ndy = y - nose.y;
                const nw = c2Weight(ndx, ndy * 0.85, nose.r);
                if (nw > 0) {
                    sx -= ndx * (kNose * 0.36 * nw);
                }
            }

            // 3. Sourire (élévation et léger étirement des commissures)
            if (Math.abs(kSmile) > 0.005) {
                const mlw = c2Weight(x - leftMouth.x, y - leftMouth.y, leftMouth.r);
                if (mlw > 0) {
                    sy += kSmile * ry * 0.13 * mlw;
                    sx += kSmile * rx * 0.05 * mlw;
                }
                const mrw = c2Weight(x - rightMouth.x, y - rightMouth.y, rightMouth.r);
                if (mrw > 0) {
                    sy += kSmile * ry * 0.13 * mrw;
                    sx -= kSmile * rx * 0.05 * mrw;
                }
            }

            // 4. Mâchoire & Ovale du visage (-100 = affiner vers l'intérieur, +100 = élargir)
            if (Math.abs(kJaw) > 0.005) {
                const jlw = c2Weight(x - leftJaw.x, y - leftJaw.y, leftJaw.r);
                if (jlw > 0) {
                    sx += kJaw * rx * 0.18 * jlw;
                    sy += kJaw * ry * 0.06 * jlw;
                }
                const jrw = c2Weight(x - rightJaw.x, y - rightJaw.y, rightJaw.r);
                if (jrw > 0) {
                    sx -= kJaw * rx * 0.18 * jrw;
                    sy += kJaw * ry * 0.06 * jrw;
                }
            }

            if (Math.abs(sx - x) < 0.02 && Math.abs(sy - y) < 0.02) continue;
            const csx = Math.max(0, Math.min(w - 1.001, sx));
            const csy = Math.max(0, Math.min(h - 1.001, sy));
            const x0 = Math.floor(csx);
            const y0 = Math.floor(csy);
            const fx = csx - x0;
            const fy = csy - y0;
            const x1 = Math.min(w - 1, x0 + 1);
            const y1 = Math.min(h - 1, y0 + 1);

            const i00 = (y0 * w + x0) * 4;
            const i10 = (y0 * w + x1) * 4;
            const i01 = (y1 * w + x0) * 4;
            const i11 = (y1 * w + x1) * 4;
            const dst = (y * w + x) * 4;

            for (let c = 0; c < 4; c++) {
                const top = copy[i00 + c] * (1 - fx) + copy[i10 + c] * fx;
                const bot = copy[i01 + c] * (1 - fx) + copy[i11 + c] * fx;
                rgba[dst + c] = clampByte(top * (1 - fy) + bot * fy);
            }
        }
    }
    return rgba;
}

/**
 * Construit les échantillons d'un diaphragme polygonal régulier à `blades` lamelles (6, 8 ou 9).
 */
function buildPolygonalApertureTaps(blades = 8) {
    const n = Math.max(5, Math.min(12, Math.round(blades || 8)));
    const halfSector = Math.PI / n;
    const cosHalf = Math.cos(halfSector);
    const taps = [{ u: 0, v: 0 }];
    const rings = [0.38, 0.72, 1.0];
    const perRing = [n, n * 2, n * 2];

    for (let rIdx = 0; rIdx < rings.length; rIdx++) {
        const ringR = rings[rIdx];
        const count = perRing[rIdx];
        for (let k = 0; k < count; k++) {
            const theta = (k / count) * Math.PI * 2;
            const sectorMod = ((theta % (2 * halfSector)) + 2 * halfSector) % (2 * halfSector);
            const polyEdgeR = cosHalf / Math.max(0.25, Math.cos(sectorMod - halfSector));
            const rr = ringR * polyEdgeR;
            taps.push({
                u: Math.cos(theta) * rr,
                v: Math.sin(theta) * rr,
            });
        }
    }
    return taps;
}

/**
 * B8 — Galerie d'Effets de Flou Optique Physique & Bokeh Polygonal (`iris`, `tilt-shift`, `field`) :
 * Simule un diaphragme réel à 6, 8 ou 9 lamelles avec floraison spéculaire non-linéaire ($I^\gamma$)
 * des hautes lumières nocturnes (Bokeh Highlight Bloom).
 */
export function applyOpticalBokehBlurGalleryRgba(
    rgba,
    width,
    height,
    {
        mode = 'iris',
        radius = 8,
        blades = 8,
        specularBoost = 50,
        focusX = 0.5,
        focusY = 0.5,
        focusRadius = 0.26,
        tiltAngle = 0,
    } = {},
) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (!rgba || rgba.length < w * h * 4) return rgba;

    const rad = Math.max(1, Math.min(32, Number(radius) || 8));
    const spec = clamp01((Number(specularBoost) ?? 50) / 100);
    const taps = buildPolygonalApertureTaps(blades);
    const copy = new Uint8Array(rgba);

    const angRad = ((Number(tiltAngle) || 0) * Math.PI) / 180;
    const nxAxis = -Math.sin(angRad);
    const nyAxis = Math.cos(angRad);
    const fRad = Math.max(0.04, Math.min(0.85, Number(focusRadius) ?? 0.26));

    for (let y = 0; y < h; y++) {
        const ny = y / Math.max(1, h - 1);
        for (let x = 0; x < w; x++) {
            const nx = x / Math.max(1, w - 1);
            let coc = 1.0;
            if (mode === 'tilt-shift') {
                const planeDist = Math.abs((nx - focusX) * nxAxis + (ny - focusY) * nyAxis);
                coc = clamp01((planeDist - fRad * 0.45) / Math.max(0.08, 0.42 - fRad * 0.25));
            } else if (mode === 'iris') {
                const dist = Math.hypot(nx - focusX, ny - focusY);
                coc = clamp01((dist - fRad) / Math.max(0.08, 0.45));
            }

            if (coc <= 0.02) continue;
            const effR = coc * rad;
            if (effR < 0.45) continue;

            let sumR = 0;
            let sumG = 0;
            let sumB = 0;
            let sumA = 0;
            let wTotal = 0;

            for (let t = 0; t < taps.length; t++) {
                const sx = Math.max(0, Math.min(w - 1, Math.round(x + taps[t].u * effR)));
                const sy = Math.max(0, Math.min(h - 1, Math.round(y + taps[t].v * effR)));
                const sIdx = (sy * w + sx) * 4;
                const sr = copy[sIdx];
                const sg = copy[sIdx + 1];
                const sb = copy[sIdx + 2];
                const sa = copy[sIdx + 3];
                const lum = (0.2126 * sr + 0.7152 * sg + 0.0722 * sb) / 255;
                const hi = Math.max(0, lum - 0.60);
                const tapWeight = 1 + spec * (hi * hi) * 26;

                sumR += sr * tapWeight;
                sumG += sg * tapWeight;
                sumB += sb * tapWeight;
                sumA += sa * tapWeight;
                wTotal += tapWeight;
            }

            if (wTotal > 0) {
                const dIdx = (y * w + x) * 4;
                const gain = 1 + spec * coc * 0.14;
                rgba[dIdx] = clampByte((sumR / wTotal) * gain);
                rgba[dIdx + 1] = clampByte((sumG / wTotal) * gain);
                rgba[dIdx + 2] = clampByte((sumB / wTotal) * gain);
                rgba[dIdx + 3] = clampByte(sumA / wTotal);
            }
        }
    }
    return rgba;
}

function rdpSimplifyPolyline(points, epsilon = 1.8) {
    if (!Array.isArray(points) || points.length <= 2) return points || [];
    let dMax = 0;
    let index = 0;
    const first = points[0];
    const last = points[points.length - 1];
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    const lenSq = dx * dx + dy * dy;

    for (let i = 1; i < points.length - 1; i++) {
        const p = points[i];
        let dSq;
        if (lenSq < 1e-6) {
            dSq = (p.x - first.x) ** 2 + (p.y - first.y) ** 2;
        } else {
            const t = clamp01(((p.x - first.x) * dx + (p.y - first.y) * dy) / lenSq);
            const projX = first.x + t * dx;
            const projY = first.y + t * dy;
            dSq = (p.x - projX) ** 2 + (p.y - projY) ** 2;
        }
        const d = Math.sqrt(dSq);
        if (d > dMax) {
            dMax = d;
            index = i;
        }
    }

    if (dMax > epsilon) {
        const rec1 = rdpSimplifyPolyline(points.slice(0, index + 1), epsilon);
        const rec2 = rdpSimplifyPolyline(points.slice(index), epsilon);
        return rec1.slice(0, -1).concat(rec2);
    }
    return [first, last];
}

/**
 * B9 — Vectorisation Intelligente « Sélection / Silhouette → Tracé Bézier .SVG » :
 * Extrait les contours fermés d'un masque binaire/alpha par suivi de frontière (Moore-Neighbor / Marching Squares),
 * simplifie les sommets par Ramer-Douglas-Peucker, ajuste des splines cubiques de Bézier lisses (`M ... C ... Z`)
 * et génère le code `.svg` complet prêt pour l'export ou un calque de forme vectorielle.
 */
export function vectorizeMaskToSvgPath(
    mask,
    width,
    height,
    {
        threshold = 127,
        tolerance = 1.8,
        strokeColor = '#dfd57c',
        strokeWidth = 2.5,
        fillColor = 'rgba(223, 213, 124, 0.22)',
    } = {},
) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const bin = new Uint8Array(w * h);

    if (mask && mask.length >= w * h * 4) {
        for (let i = 0; i < w * h; i++) {
            const a = mask[i * 4 + 3];
            const lum = 0.299 * mask[i * 4] + 0.587 * mask[i * 4 + 1] + 0.114 * mask[i * 4 + 2];
            bin[i] = (a > threshold && lum > 24) || a > 200 ? 1 : 0;
        }
    } else if (mask && mask.length >= w * h) {
        for (let i = 0; i < w * h; i++) {
            bin[i] = mask[i] >= threshold ? 1 : 0;
        }
    }

    const isOn = (x, y) => (x >= 0 && x < w && y >= 0 && y < h ? bin[y * w + x] === 1 : false);
    const visitedEdge = new Uint8Array(w * h);
    // 8-voisinage horaire : E, SE, S, SW, W, NW, N, NE
    const cwDirs = [
        [1, 0], [1, 1], [0, 1], [-1, 1],
        [-1, 0], [-1, -1], [0, -1], [1, -1],
    ];

    const contours = [];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = y * w + x;
            if (!bin[idx] || isOn(x - 1, y) || visitedEdge[idx]) continue;

            const ring = [];
            let cx = x;
            let cy = y;
            let backDir = 4; // Entrée par l'Ouest
            let guard = 0;
            const maxSteps = Math.min(24000, w * h * 2 + 64);

            while (guard++ < maxSteps) {
                visitedEdge[cy * w + cx] = 1;
                ring.push({ x: cx + 0.5, y: cy + 0.5 });

                let foundNext = false;
                for (let k = 1; k <= 8; k++) {
                    const dIdx = (backDir + k) % 8;
                    const nx = cx + cwDirs[dIdx][0];
                    const ny = cy + cwDirs[dIdx][1];
                    if (isOn(nx, ny)) {
                        cx = nx;
                        cy = ny;
                        backDir = (dIdx + 4) % 8;
                        foundNext = true;
                        break;
                    }
                }
                if (!foundNext || (cx === x && cy === y && ring.length > 2)) break;
            }

            if (ring.length >= 4) {
                contours.push(ring);
            }
            if (contours.length >= 24) break;
        }
        if (contours.length >= 24) break;
    }

    const subPaths = [];
    const bezierNodes = [];
    let totalPoints = 0;
    const fmt = (n) => Number(n.toFixed(2));

    for (const rawRing of contours) {
        const half = Math.max(2, Math.floor(rawRing.length / 2));
        const part1 = rdpSimplifyPolyline(rawRing.slice(0, half + 1), tolerance);
        const part2 = rdpSimplifyPolyline(rawRing.slice(half).concat([rawRing[0]]), tolerance);
        const pts = part1.slice(0, -1).concat(part2.slice(0, -1));
        if (pts.length < 3) continue;

        totalPoints += pts.length;
        bezierNodes.push(pts);

        const n = pts.length;
        const cmds = [`M ${fmt(pts[0].x)} ${fmt(pts[0].y)}`];
        for (let i = 0; i < n; i++) {
            const p0 = pts[(i - 1 + n) % n];
            const p1 = pts[i];
            const p2 = pts[(i + 1) % n];
            const p3 = pts[(i + 2) % n];
            const c1x = p1.x + (p2.x - p0.x) / 6;
            const c1y = p1.y + (p2.y - p0.y) / 6;
            const c2x = p2.x - (p3.x - p1.x) / 6;
            const c2y = p2.y - (p3.y - p1.y) / 6;
            cmds.push(`C ${fmt(c1x)} ${fmt(c1y)}, ${fmt(c2x)} ${fmt(c2y)}, ${fmt(p2.x)} ${fmt(p2.y)}`);
        }
        cmds.push('Z');
        subPaths.push(cmds.join(' '));
    }

    const pathD = subPaths.join(' ');
    const svgMarkup = [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
        `  <title>Kaona Frame Vector Path</title>`,
        pathD
            ? `  <path d="${pathD}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd" />`
            : `  <!-- Masque vide -->`,
        `</svg>`,
    ].join('\n');

    return {
        pathD,
        svgMarkup,
        contoursCount: subPaths.length,
        pointsCount: totalPoints,
        bezierNodes,
        width: w,
        height: h,
    };
}

/**
 * B10 — Planificateur d'Export d'Actifs Multi-Échelles (`@1x`, `@2x`, `@3x`) & Tranches (`Slices`) :
 * Génère la matrice déterministe de fichiers à exporter (`.webp`, `.png`, `.jpg`) pour le document
 * entier ou chacune de ses tranches actives.
 */
export function planMultiScaleAssetExports({
    docName = 'Atelier.psd',
    width = 1440,
    height = 960,
    scales = [1, 2, 3],
    formats = ['webp', 'png'],
    slices = [],
} = {}) {
    const cleanStem = String(docName || 'Atelier')
        .replace(/\.[^.]+$/, '')
        .replace(/[<>:"/\\|?*]+/g, '_')
        .trim() || 'Atelier';
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));

    const validScales = (Array.isArray(scales) && scales.length ? scales : [1])
        .map((s) => Number(s))
        .filter((s) => Number.isFinite(s) && s > 0);
    const validFormats = (Array.isArray(formats) && formats.length ? formats : ['png'])
        .map((f) => String(f).toLowerCase().replace(/^\./, ''))
        .filter((f) => ['webp', 'png', 'jpg', 'jpeg'].includes(f));

    const regions = Array.isArray(slices) && slices.length > 0
        ? slices.map((sl, idx) => ({
            id: sl.id || `slice-${idx + 1}`,
            slug: String(sl.label || `tranche-${idx + 1}`)
                .toLowerCase()
                .replace(/[^a-z0-9_-]+/gi, '-')
                .replace(/^-+|-+$/g, '') || `slice-${idx + 1}`,
            label: sl.label || `Tranche ${idx + 1}`,
            x: Math.max(0, Math.min(w - 1, Math.round(sl.x || 0))),
            y: Math.max(0, Math.min(h - 1, Math.round(sl.y || 0))),
            width: Math.max(1, Math.min(w, Math.round(sl.width || w))),
            height: Math.max(1, Math.min(h, Math.round(sl.height || h))),
        }))
        : [{
            id: 'full',
            slug: '',
            label: 'Document entier',
            x: 0,
            y: 0,
            width: w,
            height: h,
        }];

    const mimeFor = (ext) => {
        if (ext === 'webp') return 'image/webp';
        if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
        return 'image/png';
    };

    const jobs = [];
    for (const reg of regions) {
        for (const scale of validScales) {
            const suffix = scale === 1 ? '@1x' : `@${scale}x`;
            const outWidth = Math.max(1, Math.round(reg.width * scale));
            const outHeight = Math.max(1, Math.round(reg.height * scale));
            for (const fmt of validFormats) {
                const ext = fmt === 'jpeg' ? 'jpg' : fmt;
                const regionPart = reg.slug ? `_${reg.slug}` : '';
                jobs.push({
                    fileName: `${cleanStem}${regionPart}${suffix}.${ext}`,
                    scale,
                    suffix,
                    format: ext,
                    mimeType: mimeFor(ext),
                    sliceId: reg.id,
                    sliceLabel: reg.label,
                    sx: reg.x,
                    sy: reg.y,
                    sw: reg.width,
                    sh: reg.height,
                    outWidth,
                    outHeight,
                });
            }
        }
    }
    return jobs;
}

function blendChannel(b, s, mode) {
    return blendChannel27(b, s, mode);
}

export function applyAdjustmentToPixel(r, g, b, adj = {}) {
    let nr = r / 255;
    let ng = g / 255;
    let nb = b / 255;

    const kind = adj.adjustmentType || 'brightness-contrast';
    if (kind === 'invert') {
        return [255 - r, 255 - g, 255 - b];
    }
    if (kind === 'selective-color') {
        // Correction sélective CMJN (Rouges, Cyans, Neutres)
        const maxC = Math.max(nr, ng, nb);
        const minC = Math.min(nr, ng, nb);
        const redWeight = Math.max(0, nr - Math.max(ng, nb));
        const cyanWeight = Math.max(0, Math.min(ng, nb) - nr);
        const neutralWeight = Math.max(0, 1 - Math.abs(maxC + minC - 1) - (maxC - minC));

        const rCyan = (adj.redsCyan || 0) / 100;
        const rMag = (adj.redsMagenta || 0) / 100;
        const rYel = (adj.redsYellow || 0) / 100;
        const cCyan = (adj.cyansCyan || 0) / 100;
        const nBlk = (adj.neutralsBlack || 0) / 100;

        nr = clamp01(nr - redWeight * rCyan * 0.65 - cyanWeight * cCyan * 0.65 - neutralWeight * nBlk * 0.45);
        ng = clamp01(ng - redWeight * rMag * 0.65 - neutralWeight * nBlk * 0.45);
        nb = clamp01(nb - redWeight * rYel * 0.65 - neutralWeight * nBlk * 0.45);
        return [clampByte(nr * 255), clampByte(ng * 255), clampByte(nb * 255)];
    }
    if (kind === 'channel-mixer') {
        const rr = (adj.redInRed ?? 100) / 100;
        const gr = (adj.greenInRed ?? 0) / 100;
        const br = (adj.blueInRed ?? 0) / 100;
        const bb = (adj.blueInBlue ?? 100) / 100;
        const outR = clamp01(nr * rr + ng * gr + nb * br);
        const outG = clamp01(ng);
        const outB = clamp01(nb * bb + nr * (1 - bb) * 0.35);
        if (adj.monochrome) {
            const m = clampByte((0.35 * outR + 0.5 * outG + 0.15 * outB) * 255);
            return [m, m, m];
        }
        return [clampByte(outR * 255), clampByte(outG * 255), clampByte(outB * 255)];
    }
    if (kind === 'photo-filter') {
        const [fr, fg, fb] = hexToRgba(adj.filterColor || '#ec8a00', 1);
        const dens = clamp01((adj.density ?? 28) / 100);
        const origLum = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
        let mr = nr * (1 - dens) + (nr * (fr / 255)) * dens;
        let mg = ng * (1 - dens) + (ng * (fg / 255)) * dens;
        let mb = nb * (1 - dens) + (nb * (fb / 255)) * dens;
        const newLum = Math.max(0.001, 0.2126 * mr + 0.7152 * mg + 0.0722 * mb);
        const lumScale = (adj.preserveLuminosity !== false) ? (origLum / newLum) : 1.0;
        return [
            clampByte(clamp01(mr * lumScale) * 255),
            clampByte(clamp01(mg * lumScale) * 255),
            clampByte(clamp01(mb * lumScale) * 255),
        ];
    }
    if (kind === 'gradient-map') {
        const [sr, sg, sb] = hexToRgba(adj.shadowColor || '#0b0e18', 1);
        const [hr, hg, hb] = hexToRgba(adj.highlightColor || '#dfd57c', 1);
        const lum = clamp01(0.2126 * nr + 0.7152 * ng + 0.0722 * nb);
        const mix = clamp01((adj.blendStrength ?? 85) / 100);
        const mr = (sr / 255) * (1 - lum) + (hr / 255) * lum;
        const mg = (sg / 255) * (1 - lum) + (hg / 255) * lum;
        const mb = (sb / 255) * (1 - lum) + (hb / 255) * lum;
        return [
            clampByte((nr * (1 - mix) + mr * mix) * 255),
            clampByte((ng * (1 - mix) + mg * mix) * 255),
            clampByte((nb * (1 - mix) + mb * mix) * 255),
        ];
    }
    if (kind === 'color-lookup') {
        const lutKey = currentLookId(adj.lutId || 'ambre') || 'ambre';
        const mix = clamp01((adj.lutIntensity ?? 85) / 100);
        const cachedLut = STUDIO_LUT_CACHE.get(lutKey);
        let lr = nr;
        let lg = ng;
        let lb = nb;
        if (cachedLut) {
            [lr, lg, lb] = cachedLut.sample(nr, ng, nb);
        } else {
            // Repli analytique fidèle aux courbes Kaona si la LUT .cube n'est pas encore en mémoire
            preloadStudioBundledLuts();
            const lum = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
            if (lutKey === 'noir' || lutKey === 'graphite') {
                const cBoost = lutKey === 'graphite' ? 1.28 : 1.12;
                const bw = clamp01((lum - 0.5) * cBoost + 0.5);
                lr = bw; lg = bw; lb = bw;
            } else if (lutKey === 'azur') {
                lr = clamp01(nr * 0.94 + lum * 0.04);
                lg = clamp01(ng * 1.01);
                lb = clamp01(nb * 1.12 + (1 - lum) * 0.06);
            } else if (lutKey === 'memoire' || lutKey === 'argentique') {
                lr = clamp01(nr * 1.07 + 0.02);
                lg = clamp01(ng * 1.01 + 0.01);
                lb = clamp01(nb * 0.91 + (1 - lum) * 0.03);
            } else {
                // ambre / clair / naturel
                lr = clamp01(nr * 1.10 + 0.015);
                lg = clamp01(ng * 1.03);
                lb = clamp01(nb * 0.88);
            }
        }
        return [
            clampByte((nr * (1 - mix) + lr * mix) * 255),
            clampByte((ng * (1 - mix) + lg * mix) * 255),
            clampByte((nb * (1 - mix) + lb * mix) * 255),
        ];
    }
    if (kind === 'posterize-threshold') {
        const levels = Math.max(2, Math.min(20, Math.round(adj.levels || 5)));
        const step = levels - 1;
        return [
            clampByte((Math.round(nr * step) / step) * 255),
            clampByte((Math.round(ng * step) / step) * 255),
            clampByte((Math.round(nb * step) / step) * 255),
        ];
    }
    if (kind === 'bw-film') {
        const rw = (adj.redWeight ?? 40) / 100;
        const gw = (adj.greenWeight ?? 45) / 100;
        const bw = (adj.blueWeight ?? 15) / 100;
        const sum = Math.max(0.01, rw + gw + bw);
        let lum = clamp01((nr * rw + ng * gw + nb * bw) / sum);
        const c = (adj.contrast || 0) / 100;
        lum = clamp01((lum - 0.5) * (1 + c) + 0.5);
        return [clampByte(lum * 255), clampByte(lum * 255), clampByte(lum * 255)];
    }
    if (kind === 'levels-curves') {
        if (adj.pencilLut256 && adj.pencilLut256.length === 256) {
            return [
                clampByte(adj.pencilLut256[clampByte(r)]),
                clampByte(adj.pencilLut256[clampByte(g)]),
                clampByte(adj.pencilLut256[clampByte(b)]),
            ];
        }
        const bR = (adj.blackRgb?.r ?? adj.inBlack ?? 0) / 255;
        const bG = (adj.blackRgb?.g ?? adj.inBlack ?? 0) / 255;
        const bB = (adj.blackRgb?.b ?? adj.inBlack ?? 0) / 255;
        const wR = Math.max(bR + 0.02, (adj.whiteRgb?.r ?? adj.inWhite ?? 255) / 255);
        const wG = Math.max(bG + 0.02, (adj.whiteRgb?.g ?? adj.inWhite ?? 255) / 255);
        const wB = Math.max(bB + 0.02, (adj.whiteRgb?.b ?? adj.inWhite ?? 255) / 255);
        const gR = Math.max(0.2, Math.min(3.5, adj.gammaRgb?.r ?? adj.gamma ?? 1.0));
        const gG = Math.max(0.2, Math.min(3.5, adj.gammaRgb?.g ?? adj.gamma ?? 1.0));
        const gB = Math.max(0.2, Math.min(3.5, adj.gammaRgb?.b ?? adj.gamma ?? 1.0));
        nr = Math.pow(clamp01((nr - bR) / (wR - bR)), 1 / gR);
        ng = Math.pow(clamp01((ng - bG) / (wG - bG)), 1 / gG);
        nb = Math.pow(clamp01((nb - bB) / (wB - bB)), 1 / gB);
    } else if (kind === 'vibrance-hsl') {
        const sat = (adj.saturation || 0) / 100;
        const vib = (adj.vibrance || 0) / 100;
        const temp = (adj.temperature || 0) / 100;
        nr = clamp01(nr + temp * 0.12);
        nb = clamp01(nb - temp * 0.12);
        const lum = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
        const curSat = Math.max(nr, ng, nb) - Math.min(nr, ng, nb);
        const boost = 1 + sat + vib * (1 - curSat);
        nr = clamp01(lum + (nr - lum) * boost);
        ng = clamp01(lum + (ng - lum) * boost);
        nb = clamp01(lum + (nb - lum) * boost);
    } else {
        // brightness-contrast
        const br = (adj.brightness || 0) / 100;
        const ct = (adj.contrast || 0) / 100;
        const factor = 1 + ct;
        nr = clamp01((nr + br * 0.5 - 0.5) * factor + 0.5);
        ng = clamp01((ng + br * 0.5 - 0.5) * factor + 0.5);
        nb = clamp01((nb + br * 0.5 - 0.5) * factor + 0.5);
    }

    return [clampByte(nr * 255), clampByte(ng * 255), clampByte(nb * 255)];
}

/**
 * Composite un document multi-calques (du bas vers le haut) en tampon RGBA aplati.
 */
export function compositeLayersCpu({ width, height, layers = [], smartPool = null }) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const out = new Uint8Array(w * h * 4);
    let lastBaseAlpha = null;

    for (const layer of layers) {
        if (!layer || layer.visible === false) continue;
        const opacity = clamp01(layer.opacity ?? 1);
        const fillOpacity = clamp01(layer.fillOpacity ?? 1);
        if (opacity <= 0) continue;

        if (layer.kind === 'adjustment') {
            for (let i = 0; i < w * h; i++) {
                const idx = i * 4;
                if (out[idx + 3] === 0) continue;
                const maskFactor = layer.mask ? (layer.mask[i] / 255) : 1;
                const clipFactor = (layer.clippingMask && lastBaseAlpha) ? lastBaseAlpha[i] : 1;
                const eff = opacity * fillOpacity * maskFactor * clipFactor;
                if (eff <= 0) continue;
                const [ar, ag, ab] = applyAdjustmentToPixel(out[idx], out[idx + 1], out[idx + 2], layer.adjustment);
                out[idx] = clampByte(out[idx] * (1 - eff) + ar * eff);
                out[idx + 1] = clampByte(out[idx + 1] * (1 - eff) + ag * eff);
                out[idx + 2] = clampByte(out[idx + 2] * (1 - eff) + ab * eff);
            }
            continue;
        }

        let lw = layer.width || w;
        let lh = layer.height || h;
        const lx = Math.round(layer.x || 0);
        const ly = Math.round(layer.y || 0);
        let src = layer.rgba;
        if (layer.smartObject && layer.smartResourceId && smartPool?.has?.(layer.smartResourceId)) {
            const pooled = smartPool.get(layer.smartResourceId);
            src = pooled.rgba;
            lw = pooled.width;
            lh = pooled.height;
        }
        if (!src || src.length < lw * lh * 4) continue;
        if (layer.smartObject && layer.smartDevelop) {
            src = applySmartDevelopToRgba(src, lw, lh, layer.smartDevelop);
        }
        if (layer.smartObject && Array.isArray(layer.smartFilters) && layer.smartFilters.length > 0) {
            src = evaluateSmartFiltersStackRgba(src, lw, lh, layer.smartFilters);
        }
        if (layer.displaceConfig?.enabled && lw === w && lh === h) {
            src = applyDisplacementMapRgba(src, out, lw, lh, layer.displaceConfig);
        }
        if (layer.liveShader?.enabled && layer.liveShader.presetId) {
            src = applyProceduralShaderPresetRgba(src, lw, lh, layer.liveShader);
        }

        if (!layer.clippingMask) {
            lastBaseAlpha = new Float32Array(w * h);
            for (let y = 0; y < lh; y++) {
                const dy = ly + y;
                if (dy < 0 || dy >= h) continue;
                for (let x = 0; x < lw; x++) {
                    const dx = lx + x;
                    if (dx < 0 || dx >= w) continue;
                    const sIdx = (y * lw + x) * 4;
                    const maskVal = layer.mask ? (layer.mask[y * lw + x] / 255) : 1;
                    lastBaseAlpha[dy * w + dx] = clamp01((src[sIdx + 3] / 255) * opacity * maskVal);
                }
            }
        }

        const mode = layer.blendMode || 'source-over';
        for (let y = 0; y < lh; y++) {
            const dy = ly + y;
            if (dy < 0 || dy >= h) continue;
            for (let x = 0; x < lw; x++) {
                const dx = lx + x;
                if (dx < 0 || dx >= w) continue;

                const sIdx = (y * lw + x) * 4;
                const dIdx = (dy * w + dx) * 4;
                const maskVal = layer.mask ? (layer.mask[y * lw + x] / 255) : 1;
                const clipVal = (layer.clippingMask && lastBaseAlpha) ? lastBaseAlpha[dy * w + dx] : 1;
                const blendIfW = layer.blendIf
                    ? computeBlendIfWeight(src[sIdx], src[sIdx + 1], src[sIdx + 2], out[dIdx], out[dIdx + 1], out[dIdx + 2], layer.blendIf)
                    : 1;
                const sa = (src[sIdx + 3] / 255) * opacity * fillOpacity * maskVal * clipVal * blendIfW;
                if (sa <= 0) continue;

                const da = out[dIdx + 3] / 255;

                const sr = src[sIdx] / 255;
                const sg = src[sIdx + 1] / 255;
                const sb = src[sIdx + 2] / 255;

                if (da <= 0) {
                    if (layer.clippingMask) continue;
                    out[dIdx] = clampByte(sr * 255);
                    out[dIdx + 1] = clampByte(sg * 255);
                    out[dIdx + 2] = clampByte(sb * 255);
                    out[dIdx + 3] = clampByte(sa * 255);
                } else {
                    const br = out[dIdx] / 255;
                    const bg = out[dIdx + 1] / 255;
                    const bb = out[dIdx + 2] / 255;
                    const pSeed = (((dx * 73856093) ^ (dy * 19349663)) >>> 0) / 4294967295;
                    const [cr, cg, cb] = blendRgbPixels27(br, bg, bb, sr, sg, sb, mode, pSeed);

                    if (layer.clippingMask) {
                        out[dIdx] = clampByte((br * (1 - sa) + cr * sa) * 255);
                        out[dIdx + 1] = clampByte((bg * (1 - sa) + cg * sa) * 255);
                        out[dIdx + 2] = clampByte((bb * (1 - sa) + cb * sa) * 255);
                    } else {
                        const outA = sa + da * (1 - sa);
                        const nr = (sa * ((1 - da) * sr + da * cr) + da * (1 - sa) * br) / outA;
                        const ng = (sa * ((1 - da) * sg + da * cg) + da * (1 - sa) * bg) / outA;
                        const nb = (sa * ((1 - da) * sb + da * cb) + da * (1 - sa) * bb) / outA;

                        out[dIdx] = clampByte(nr * 255);
                        out[dIdx + 1] = clampByte(ng * 255);
                        out[dIdx + 2] = clampByte(nb * 255);
                        out[dIdx + 3] = clampByte(outA * 255);
                    }
                }
            }
        }
    }

    return out;
}

// ---------------------------------------------------------------------------
// 4. État et Manipulation d'un Document Atelier Calques (Navigateur / Tauri)
// ---------------------------------------------------------------------------

function makeOffscreenCanvas(w, h) {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
}

export function createStudioLayer({
    id,
    name = 'Calque',
    kind = 'raster', // 'raster' | 'adjustment' | 'text' | 'shape' | 'pattern'
    width = 1440,
    height = 960,
    x = 0,
    y = 0,
    scale = 1,
    rotation = 0,
    opacity = 1,
    fillOpacity = 1,
    blendMode = 'source-over',
    visible = true,
    locked = false,
    linked = false,
    clippingMask = false,
    canvas = null,
    maskCanvas = null,
    adjustment = null,
    textData = null,
    shapeData = null,
    patternData = null,
    dropShadow = false,
    effects = null,
    blendIf = null,
    smartObject = false,
    smartResourceId = null,
    smartDevelop = null,
    smartFilters = null,
    cameraRawFilter = null,
    displaceConfig = null,
    liveShader = null,
}) {
    const c = canvas || (typeof document !== 'undefined' && (kind === 'raster' || kind === 'pattern') ? makeOffscreenCanvas(width, height) : null);
    if (kind === 'pattern' && c && !canvas) {
        const pType = patternData?.patternType || 'film-dust';
        const patRgba = generateProceduralPatternRgba(width, height, pType);
        c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(patRgba), width, height), 0, 0);
    }
    const resolvedEffects = createDefaultLayerEffects(
        effects || (dropShadow ? { dropShadow: { enabled: true } } : {}),
    );
    const defaultTextData = {
        text: 'KAONA STUDIO',
        fontFamily: 'Kaona Inter, Inter, sans-serif',
        fontSize: 64,
        fontWeight: '700',
        variableWeight: 700,
        variableWidth: 100,
        variableSlant: 0,
        ligatures: true,
        otLigatures: true,
        otSmallCaps: false,
        otTabularNums: false,
        otSwash: false,
        stylisticSets: [],
        areaShape: 'point', // 'point' | 'rect' | 'ellipse' | 'diamond'
        boxWidth: 440,
        boxHeight: 260,
        kerningMode: 'metric', // 'metric' | 'optical'
        letterSpacing: 4,
        lineHeight: 1.18,
        paragraphSpacing: 0,
        color: '#f8f7ee',
        align: 'center',
        curvedPath: 'none',
        warpStyle: 'none',
        warpBend: 35,
        warpHorizDistort: 0,
    };
    return {
        id: id || `lyr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        kind,
        width,
        height,
        x,
        y,
        scale,
        rotation,
        opacity,
        fillOpacity: clamp01(fillOpacity ?? 1),
        blendMode,
        visible,
        locked,
        linked: Boolean(linked),
        clippingMask: Boolean(clippingMask),
        canvas: c,
        maskCanvas: maskCanvas || null,
        editingMask: false,
        _pixelRev: 1,
        dropShadow: Boolean(resolvedEffects.dropShadow.enabled),
        effects: resolvedEffects,
        blendIf: blendIf ? {
            thisBlack: Number(blendIf.thisBlack ?? 0),
            thisWhite: Number(blendIf.thisWhite ?? 255),
            underBlack: Number(blendIf.underBlack ?? 0),
            underWhite: Number(blendIf.underWhite ?? 255),
            feather: Number(blendIf.feather ?? 24),
        } : {
            thisBlack: 0,
            thisWhite: 255,
            underBlack: 0,
            underWhite: 255,
            feather: 24,
        },
        smartObject: Boolean(smartObject),
        smartResourceId: smartResourceId || null,
        smartDevelop: smartDevelop ? {
            exposure: Number(smartDevelop.exposure || 0),
            contrast: Number(smartDevelop.contrast || 0),
            temperature: Number(smartDevelop.temperature || 0),
            saturation: Number(smartDevelop.saturation || 0),
        } : {
            exposure: 0,
            contrast: 0,
            temperature: 0,
            saturation: 0,
        },
        smartFilters: Array.isArray(smartFilters) ? smartFilters.map((sf) => ({ ...sf })) : [],
        cameraRawFilter: cameraRawFilter ? { ...cameraRawFilter } : null,
        displaceConfig: displaceConfig ? {
            enabled: Boolean(displaceConfig.enabled),
            scaleX: Number(displaceConfig.scaleX ?? 18),
            scaleY: Number(displaceConfig.scaleY ?? 18),
            foldShading: Number(displaceConfig.foldShading ?? 45),
        } : {
            enabled: false,
            scaleX: 18,
            scaleY: 18,
            foldShading: 45,
        },
        liveShader: liveShader ? {
            enabled: Boolean(liveShader.enabled),
            presetId: liveShader.presetId || 'kaleidoscope-6',
            amount: Number(liveShader.amount ?? 75),
        } : {
            enabled: false,
            presetId: 'kaleidoscope-6',
            amount: 75,
        },
        adjustment: adjustment || (kind === 'adjustment' ? {
            adjustmentType: 'brightness-contrast',
            brightness: 0,
            contrast: 18,
            saturation: 0,
            vibrance: 12,
            temperature: 0,
            inBlack: 0,
            inWhite: 255,
            gamma: 1.0,
            pencilLut256: null,
        } : null),
        textData: textData
            ? { ...defaultTextData, ...textData }
            : (kind === 'text' ? { ...defaultTextData } : null),
        shapeData: shapeData || (kind === 'shape' ? {
            shapeType: 'rounded-rect',
            fillColor: '#dfd57c',
            fillOpacity: 0.18,
            strokeColor: '#dfd57c',
            strokeWidth: 4,
            cornerRadius: 20,
            strokeDash: '',
            strokeCap: 'round',
            strokeJoin: 'round',
            rectW: Math.round(width * 0.42),
            rectH: Math.round(height * 0.42),
        } : null),
        patternData: patternData || (kind === 'pattern' ? {
            patternType: 'film-dust',
        } : null),
    };
}

export function createInitialStudioState() {
    return {
        id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        docName: 'Sans titre · Atelier.psd',
        filePath: null,
        sourcePhotoId: null,
        parentProjectId: null,
        editingSmartResourceId: null,
        dirty: false,
        savedAtLabel: '',
        dpi: 300,
        width: 1440,
        height: 960,
        bitDepth: 8, // 8 | 16 | 32
        colorMode: 'rgb', // 'rgb' | 'cmyk' | 'lab' | 'grayscale'
        iccIntent: 'perceptual',
        showRulers: readRulersPreference(),
        rulerUnit: 'px', // 'px' | 'mm' | 'cm' | '%'
        showGuides: true,
        guides: [], // [{ id, axis: 'x' | 'y', pos: number }]
        freeTransform: null, // { layerId, box, startBox }
        editingTextLayerId: null,
        cursorDoc: null,
        actionRecorder: new StudioActionRecorder(),
        zoom: 1,
        panX: 0,
        panY: 0,
        viewRotationDeg: 0,
        activeTool: 'brush',
        toolFlyoutMemory: {},
        fgColor: '#dfd57c',
        bgColor: '#0e1017',
        brushSize: 38,
        brushHardness: 65,
        brushOpacity: 90,
        pencilSize: 1,
        spongeMode: 'saturate', // 'saturate' | 'desaturate'
        eyedropperSampleSize: 3, // 1 | 3 | 5 | 11
        eyedropperCompareColor: null,
        colorSamplers: [], // [{ x, y, hex, r, g, b }] (jusqu'à 4 cibles)
        notes: [], // [{ id, x, y, text, author }]
        pressureCurvePreset: 'linear', // 'linear' | 'soft' | 'firm' | 's-curve'
        brushLiveResizeHud: null, // { x, y, size, hardness }
        cropBox: null, // { x, y, w, h }
        perspectiveCropCorners: null, // [{x,y} x 4]
        mixerWetness: 55,
        mixerPickup: null,
        symmetryMode: 'off', // 'off' | 'mirror-v' | 'mirror-h' | 'quad-4' | 'mandala-8'
        timelinePlaying: false,
        timelineFps: 5,
        wandTolerance: 28,
        shapePreset: 'rounded-rect',
        shapeBooleanMode: 'new', // 'new' | 'unite' | 'subtract' | 'intersect' | 'exclude'
        cloneSource: null, // { x, y }
        selectionMask: null, // Uint8Array(width * height)
        lastSelectionMask: null,
        quickMaskMode: false,
        selectionBounds: null, // { x, y, w, h }
        slices: [], // Tranches d'export personnalisées [{ id, label, x, y, width, height }]
        slicePreviewBounds: null,
        faceLiquify: { eyeSize: 0, eyeDistance: 0, noseWidth: 0, smile: 0, jawline: 0 },
        blurGallery: { mode: 'iris', radius: 8, blades: 8, specularBoost: 50 },
        layers: [], // Du bas (0 = fond) vers le haut (length - 1 = premier plan)
        activeLayerId: null,
        selectedLayerIds: [],
        copiedLayersClipboard: null,
        layerComps: [], // Compositions de Calques .PSD (Layer Comps)
        activeCompId: null,
        artboardLayout: 'single', // 'single' | 'diptych-2' | 'triptych-3' | 'carousel-4'
        activeSmartGuides: [],
        recordingMacro: false,
        recordedSteps: [],
        extractedPalette: [],
        importedSwatches: [],
        importedStyles: [],
        importedActions: [],
        importedGradients: [],
        importedPatterns: [],
        customBrushes: [],
        activeCustomBrushId: null,
        stabilizerStringLength: 0,
        stabilizerAnchor: null,
        dualBrushEnabled: false,
        frameShape: 'ellipse',
        semanticPrompt: 'sujet',
        rulerMeasurement: null,
        countPins: [],
        channelVisibility: { r: true, g: true, b: true, a: true },
        spotChannels: [],
        brushDynamics: {
            pressureControlsSize: true,
            pressureControlsOpacity: false,
            scatter: 0,
            angleJitter: 0,
        },
        copiedLayerStyle: null,
        systemFonts: [],
        smartPool: createSmartObjectPool(),
        historyTree: createBranchingHistoryTree(),
        history: [],
        historySourceIndex: 0,
        redoStack: [],
    };
}

export function snapshotStudioHistory(studio, label = 'Modification', { isSnapshot = false, markClean = false } = {}) {
    if (typeof document === 'undefined') return;
    const act = studio.layers.find((l) => l.id === studio.activeLayerId);
    if (act) act._pixelRev = (act._pixelRev || 1) + 1;

    if (markClean) {
        studio.dirty = false;
    } else if (studio.history.length > 0) {
        studio.dirty = true;
        saveStudioCrashRecoverySnapshot({
            projectId: studio.id,
            docName: studio.docName,
            filePath: studio.filePath || null,
            width: studio.width,
            height: studio.height,
            bitDepth: studio.bitDepth || 8,
            layersCount: studio.layers.length,
            lastAction: label,
        }).catch(() => {});
    }

    // Copie à l'écriture : un calque dont les pixels n'ont pas changé depuis l'étape précédente
    // (même révision, même canevas) réutilise sa copie. Les copies d'historique ne sont jamais
    // modifiées (l'annulation recopie), elles peuvent donc être partagées entre étapes. Sur un PSD de
    // 17 calques en 5000 × 5000, une étape coûtait ~1,7 Go et une seconde ; seul le calque modifié est copié.
    if (!(studio.__snapClones instanceof Map)) studio.__snapClones = new Map();
    const prevClones = studio.__snapClones;
    const nextClones = new Map();
    const cloneOf = (src) => {
        const c = makeOffscreenCanvas(src.width, src.height);
        c.getContext('2d').drawImage(src, 0, 0);
        return c;
    };
    const snapLayers = studio.layers.map((l) => {
        const rev = l._pixelRev || 1;
        const prev = prevClones.get(l.id);
        let clonedCanvas = null;
        if (l.canvas) {
            clonedCanvas = prev && prev.src === l.canvas && prev.rev === rev && prev.canvas
                && prev.canvas.width === l.canvas.width && prev.canvas.height === l.canvas.height
                ? prev.canvas
                : cloneOf(l.canvas);
        }
        let clonedMask = null;
        if (l.maskCanvas) {
            clonedMask = prev && prev.maskSrc === l.maskCanvas && prev.rev === rev && prev.mask
                ? prev.mask
                : cloneOf(l.maskCanvas);
        }
        nextClones.set(l.id, { src: l.canvas || null, maskSrc: l.maskCanvas || null, rev, canvas: clonedCanvas, mask: clonedMask });
        return {
            ...l,
            canvas: clonedCanvas,
            maskCanvas: clonedMask,
            effects: createDefaultLayerEffects(l.effects),
            adjustment: l.adjustment ? { ...l.adjustment, pencilLut256: l.adjustment.pencilLut256 ? Array.from(l.adjustment.pencilLut256) : null } : null,
            textData: l.textData ? { ...l.textData } : null,
            shapeData: l.shapeData ? { ...l.shapeData } : null,
            cameraRawFilter: l.cameraRawFilter ? { ...l.cameraRawFilter } : null,
            displaceConfig: l.displaceConfig ? { ...l.displaceConfig } : null,
            liveShader: l.liveShader ? { ...l.liveShader } : null,
        };
    });
    studio.__snapClones = nextClones;
    if (!studio.historyTree) studio.historyTree = createBranchingHistoryTree();
    const treeNode = pushBranchingHistoryNode(studio.historyTree, studio, label);

    studio.history.push({
        label,
        isSnapshot: Boolean(isSnapshot),
        treeNodeId: treeNode?.id || null,
        branchLabel: treeNode?.branchLabel || 'Branche Principale',
        at: Date.now(),
        width: studio.width,
        height: studio.height,
        bitDepth: studio.bitDepth || 8,
        colorMode: studio.colorMode || 'rgb',
        activeLayerId: studio.activeLayerId,
        layers: snapLayers,
    });
    if (studio.history.length > 25) {
        studio.history.shift();
        if ((studio.historySourceIndex || 0) > 0) {
            studio.historySourceIndex = Math.max(0, studio.historySourceIndex - 1);
        }
    }
    if (studio.historySourceIndex == null || studio.historySourceIndex >= studio.history.length) {
        studio.historySourceIndex = 0;
    }
    studio._historySourceCache = null;
    studio.redoStack = [];
}

// ---------------------------------------------------------------------------
// 4b. Opérations Document & Multi-Calques v2.1.0 (Nouveau Document, Taille Image/Canevas, Trim, Reveal All, Align/Distribute, Stamp Visible)
// ---------------------------------------------------------------------------

export function createCustomBlankStudioDocument(studio, {
    name = 'Sans titre',
    width = 1920,
    height = 1080,
    dpi = 300,
    bitDepth = 8,
    backgroundHex = '#121318',
    transparent = false,
} = {}) {
    const w = Math.max(16, Math.min(16384, Math.round(width)));
    const h = Math.max(16, Math.min(16384, Math.round(height)));
    const cleanName = /\.psd$|\.ora$|\.psb$/i.test(name) ? name : `${name}.psd`;
    studio.docName = cleanName;
    studio.filePath = null;
    studio.sourcePhotoId = null;
    studio.width = w;
    studio.height = h;
    studio.dpi = dpi;
    studio.bitDepth = bitDepth === 32 ? 32 : (bitDepth === 16 ? 16 : 8);
    studio.selectionMask = null;
    studio.selectionBounds = null;
    studio.cropBox = null;
    studio.perspectiveCropCorners = null;
    studio.viewRotationDeg = 0;
    studio.dirty = false;
    studio.savedAtLabel = '';

    const bgCanvas = makeOffscreenCanvas(w, h);
    if (!transparent && backgroundHex) {
        const ctx = bgCanvas.getContext('2d');
        ctx.fillStyle = backgroundHex;
        ctx.fillRect(0, 0, w, h);
    }
    const bgLayer = createStudioLayer({
        name: transparent ? 'Calque 1 (Transparent)' : 'Arrière-plan',
        kind: 'raster',
        width: w,
        height: h,
        canvas: bgCanvas,
    });
    studio.layers = [bgLayer];
    studio.activeLayerId = bgLayer.id;
    studio.selectedLayerIds = [bgLayer.id];
    studio.history = [];
    studio.historyTree = createBranchingHistoryTree();
    studio.redoStack = [];
    snapshotStudioHistory(studio, `Nouveau document (${w}×${h} px · ${studio.bitDepth}-bit)`, { markClean: true });
    return studio;
}

export function resizeStudioImage(studio, newW, newH, method = 'bicubic-smooth') {
    const w0 = Math.max(1, studio.width);
    const h0 = Math.max(1, studio.height);
    const w1 = Math.max(1, Math.min(16384, Math.round(newW)));
    const h1 = Math.max(1, Math.min(16384, Math.round(newH)));
    const sx = w1 / w0;
    const sy = h1 / h0;
    const sAvg = (sx + sy) * 0.5;

    for (const lyr of studio.layers) {
        lyr.x = Math.round((lyr.x || 0) * sx);
        lyr.y = Math.round((lyr.y || 0) * sy);
        if (lyr.canvas) {
            const cw0 = lyr.canvas.width;
            const ch0 = lyr.canvas.height;
            const cw1 = Math.max(1, Math.round(cw0 * sx));
            const ch1 = Math.max(1, Math.round(ch0 * sy));
            const srcRgba = lyr.canvas.getContext('2d').getImageData(0, 0, cw0, ch0).data;
            const dstRgba = resampleImageRgba(srcRgba, cw0, ch0, cw1, ch1, method);
            const nc = makeOffscreenCanvas(cw1, ch1);
            nc.getContext('2d').putImageData(new ImageData(dstRgba, cw1, ch1), 0, 0);
            lyr.canvas = nc;
            lyr.width = cw1;
            lyr.height = ch1;
        } else {
            lyr.width = w1;
            lyr.height = h1;
        }
        if (lyr.maskCanvas) {
            const mc0 = lyr.maskCanvas;
            const srcM = mc0.getContext('2d').getImageData(0, 0, mc0.width, mc0.height).data;
            const dstM = resampleImageRgba(srcM, mc0.width, mc0.height, w1, h1, 'bilinear');
            const nm = makeOffscreenCanvas(w1, h1);
            nm.getContext('2d').putImageData(new ImageData(dstM, w1, h1), 0, 0);
            lyr.maskCanvas = nm;
        }
        if (lyr.textData) {
            lyr.textData.fontSize = Math.max(8, Math.round((lyr.textData.fontSize || 48) * sAvg));
            if (lyr.textData.boxWidth) lyr.textData.boxWidth = Math.round(lyr.textData.boxWidth * sx);
            if (lyr.textData.boxHeight) lyr.textData.boxHeight = Math.round(lyr.textData.boxHeight * sy);
        }
        if (lyr.shapeData) {
            if (lyr.shapeData.rectW) lyr.shapeData.rectW = Math.round(lyr.shapeData.rectW * sx);
            if (lyr.shapeData.rectH) lyr.shapeData.rectH = Math.round(lyr.shapeData.rectH * sy);
        }
    }
    studio.width = w1;
    studio.height = h1;
    studio.selectionMask = null;
    studio.selectionBounds = null;
    snapshotStudioHistory(studio, `Taille de l’image (${w1}×${h1} px · ${method})`);
}

export function resizeStudioCanvas(studio, newW, newH, anchor = 'mc', bgHex = 'transparent') {
    const w0 = Math.max(1, studio.width);
    const h0 = Math.max(1, studio.height);
    const w1 = Math.max(1, Math.min(16384, Math.round(newW)));
    const h1 = Math.max(1, Math.min(16384, Math.round(newH)));
    const { dx, dy } = computeCanvasAnchorOffset(w0, h0, w1, h1, anchor);

    for (let idx = 0; idx < studio.layers.length; idx++) {
        const lyr = studio.layers[idx];
        if (idx === 0 && lyr.kind === 'raster' && lyr.canvas && bgHex && bgHex !== 'transparent' && lyr.canvas.width === w0 && lyr.canvas.height === h0) {
            const nc = makeOffscreenCanvas(w1, h1);
            const nctx = nc.getContext('2d');
            nctx.fillStyle = bgHex;
            nctx.fillRect(0, 0, w1, h1);
            nctx.drawImage(lyr.canvas, (lyr.x || 0) + dx, (lyr.y || 0) + dy);
            lyr.canvas = nc;
            lyr.x = 0;
            lyr.y = 0;
            lyr.width = w1;
            lyr.height = h1;
        } else {
            lyr.x = Math.round((lyr.x || 0) + dx);
            lyr.y = Math.round((lyr.y || 0) + dy);
        }
        if (lyr.maskCanvas) {
            const nm = makeOffscreenCanvas(w1, h1);
            const mctx = nm.getContext('2d');
            mctx.fillStyle = '#000000';
            mctx.fillRect(0, 0, w1, h1);
            mctx.drawImage(lyr.maskCanvas, dx, dy);
            lyr.maskCanvas = nm;
        }
    }
    studio.width = w1;
    studio.height = h1;
    studio.selectionMask = null;
    studio.selectionBounds = null;
    snapshotStudioHistory(studio, `Zone de travail (${w1}×${h1} px · ancre ${anchor.toUpperCase()})`);
}

export function trimStudioCanvas(studio, mode = 'transparent') {
    const comp = makeOffscreenCanvas(studio.width, studio.height);
    renderStudioCompositeToCanvas(studio, comp);
    const rgba = readStudioCompositeRgba(studio, comp);
    const bounds = computeTrimBoundsRgba(rgba, studio.width, studio.height, mode, 6);
    if (bounds.width === studio.width && bounds.height === studio.height) return false;
    for (const lyr of studio.layers) {
        lyr.x = Math.round((lyr.x || 0) - bounds.x);
        lyr.y = Math.round((lyr.y || 0) - bounds.y);
        if (lyr.maskCanvas) {
            const nm = makeOffscreenCanvas(bounds.width, bounds.height);
            nm.getContext('2d').drawImage(lyr.maskCanvas, -bounds.x, -bounds.y);
            lyr.maskCanvas = nm;
        }
    }
    studio.width = bounds.width;
    studio.height = bounds.height;
    studio.selectionMask = null;
    snapshotStudioHistory(studio, `Rogner (Trim → ${bounds.width}×${bounds.height} px)`);
    return true;
}

export function revealAllStudioCanvas(studio) {
    const boxes = studio.layers.map((lyr) => {
        const w = lyr.canvas ? lyr.canvas.width * (lyr.scale || 1) : (lyr.shapeData?.rectW || studio.width);
        const h = lyr.canvas ? lyr.canvas.height * (lyr.scale || 1) : (lyr.shapeData?.rectH || studio.height);
        return { x: lyr.x || 0, y: lyr.y || 0, width: w, height: h, visible: lyr.visible !== false };
    });
    const res = computeRevealAllBounds(studio.width, studio.height, boxes);
    if (res.newWidth === studio.width && res.newHeight === studio.height && res.shiftX === 0 && res.shiftY === 0) {
        return false;
    }
    for (const lyr of studio.layers) {
        lyr.x = Math.round((lyr.x || 0) + res.shiftX);
        lyr.y = Math.round((lyr.y || 0) + res.shiftY);
        if (lyr.maskCanvas) {
            const nm = makeOffscreenCanvas(res.newWidth, res.newHeight);
            nm.getContext('2d').drawImage(lyr.maskCanvas, res.shiftX, res.shiftY);
            lyr.maskCanvas = nm;
        }
    }
    studio.width = res.newWidth;
    studio.height = res.newHeight;
    snapshotStudioHistory(studio, `Tout faire apparaître (${res.newWidth}×${res.newHeight} px)`);
    return true;
}

export function stampVisibleStudioLayers(studio) {
    const comp = makeOffscreenCanvas(studio.width, studio.height);
    renderStudioCompositeToCanvas(studio, comp);
    const stamped = createStudioLayer({
        name: `Fusion des visibles (${studio.layers.length}c)`,
        kind: 'raster',
        width: studio.width,
        height: studio.height,
        canvas: comp,
    });
    studio.layers.push(stamped);
    studio.activeLayerId = stamped.id;
    studio.selectedLayerIds = [stamped.id];
    snapshotStudioHistory(studio, 'Fusionner les visibles en copie (Stamp Visible)');
    return stamped;
}

function getEffectiveSelectedLayers(studio) {
    const ids = new Set(Array.isArray(studio.selectedLayerIds) && studio.selectedLayerIds.length
        ? studio.selectedLayerIds
        : (studio.activeLayerId ? [studio.activeLayerId] : []));
    return studio.layers.filter((l) => ids.has(l.id));
}

function measureLayerBoundingBox(lyr, studio) {
    if (lyr.canvas) {
        return {
            id: lyr.id,
            x: lyr.x || 0,
            y: lyr.y || 0,
            width: Math.round(lyr.canvas.width * (lyr.scale || 1)),
            height: Math.round(lyr.canvas.height * (lyr.scale || 1)),
        };
    }
    if (lyr.shapeData) {
        const w = Math.round((lyr.shapeData.rectW || studio.width * 0.4) * (lyr.scale || 1));
        const h = Math.round((lyr.shapeData.rectH || studio.height * 0.4) * (lyr.scale || 1));
        return { id: lyr.id, x: lyr.x ?? Math.round((studio.width - w) / 2), y: lyr.y ?? Math.round((studio.height - h) / 2), width: w, height: h };
    }
    const fs = (lyr.textData?.fontSize || 56) * (lyr.scale || 1);
    const w = lyr.textData?.areaShape && lyr.textData.areaShape !== 'point'
        ? (lyr.textData.boxWidth || 400)
        : Math.max(80, String(lyr.textData?.text || '').length * fs * 0.56);
    const h = lyr.textData?.areaShape && lyr.textData.areaShape !== 'point'
        ? (lyr.textData.boxHeight || 240)
        : Math.max(36, fs * 1.3);
    return {
        id: lyr.id,
        x: Math.round((lyr.x ?? studio.width * 0.5) - w * 0.5),
        y: Math.round((lyr.y ?? studio.height * 0.5) - h * 0.5),
        width: Math.round(w),
        height: Math.round(h),
    };
}

export function alignSelectedStudioLayers(studio, mode = 'left') {
    const selected = getEffectiveSelectedLayers(studio);
    if (selected.length < 2) return false;
    const boxes = selected.map((l) => measureLayerBoundingBox(l, studio));
    const deltas = computeMultiLayerAlignmentDeltas(boxes, mode);
    for (const lyr of selected) {
        const d = deltas[lyr.id];
        if (d) {
            lyr.x = Math.round((lyr.x || 0) + d.dx);
            lyr.y = Math.round((lyr.y || 0) + d.dy);
        }
    }
    snapshotStudioHistory(studio, `Aligner ${selected.length} calques (${mode})`);
    return true;
}

export function distributeSelectedStudioLayers(studio, axis = 'horizontal') {
    const selected = getEffectiveSelectedLayers(studio);
    if (selected.length < 3) return false;
    const boxes = selected.map((l) => measureLayerBoundingBox(l, studio));
    const deltas = computeMultiLayerDistributionDeltas(boxes, axis);
    for (const lyr of selected) {
        const d = deltas[lyr.id];
        if (d) {
            lyr.x = Math.round((lyr.x || 0) + d.dx);
            lyr.y = Math.round((lyr.y || 0) + d.dy);
        }
    }
    snapshotStudioHistory(studio, `Distribuer ${selected.length} calques (${axis})`);
    return true;
}

export function toggleLinkSelectedStudioLayers(studio) {
    const selected = getEffectiveSelectedLayers(studio);
    if (!selected.length) return false;
    const nextLinked = !selected.every((l) => l.linked);
    for (const lyr of selected) {
        lyr.linked = nextLinked;
    }
    snapshotStudioHistory(studio, nextLinked ? `Lier ${selected.length} calque(s) 🔗` : 'Délier les calques');
    return nextLinked;
}

export function getHistorySourceCompositeRgba(studio) {
    if (!studio || !Array.isArray(studio.history) || studio.history.length === 0 || typeof document === 'undefined') {
        return null;
    }
    const idx = Math.max(0, Math.min(studio.history.length - 1, Number(studio.historySourceIndex) || 0));
    const snap = studio.history[idx];
    if (!snap) return null;
    if (
        studio._historySourceCache &&
        studio._historySourceCache.snapAt === snap.at &&
        studio._historySourceCache.width === studio.width &&
        studio._historySourceCache.height === studio.height
    ) {
        return studio._historySourceCache.rgba;
    }
    const tempStudio = {
        width: snap.width || studio.width,
        height: snap.height || studio.height,
        layers: snap.layers || [],
        smartPool: studio.smartPool,
    };
    const tempCanvas = makeOffscreenCanvas(tempStudio.width, tempStudio.height);
    renderStudioCompositeToCanvas(tempStudio, tempCanvas);
    let finalCanvas = tempCanvas;
    if (tempCanvas.width !== studio.width || tempCanvas.height !== studio.height) {
        finalCanvas = makeOffscreenCanvas(studio.width, studio.height);
        finalCanvas.getContext('2d').drawImage(tempCanvas, 0, 0, studio.width, studio.height);
    }
    const rgba = new Uint8Array(finalCanvas.getContext('2d').getImageData(0, 0, studio.width, studio.height).data);
    studio._historySourceCache = { snapAt: snap.at, width: studio.width, height: studio.height, rgba };
    return rgba;
}

export function undoStudioHistory(studio) {
    if (studio.history.length <= 1) return null;
    const current = studio.history.pop();
    studio.redoStack.push(current);
    const prev = studio.history[studio.history.length - 1];
    restoreSnap(studio, prev);
    if (studio.historyTree && prev.treeNodeId) {
        studio.historyTree.currentNodeId = prev.treeNodeId;
    }
    return prev.label;
}

export function redoStudioHistory(studio) {
    if (!studio.redoStack.length) return null;
    const next = studio.redoStack.pop();
    studio.history.push(next);
    restoreSnap(studio, next);
    if (studio.historyTree && next.treeNodeId) {
        studio.historyTree.currentNodeId = next.treeNodeId;
    }
    return next.label;
}

function restoreSnap(studio, snap) {
    studio.width = snap.width;
    studio.height = snap.height;
    if (snap.bitDepth) studio.bitDepth = snap.bitDepth;
    if (snap.colorMode) studio.colorMode = snap.colorMode;
    studio.activeLayerId = snap.activeLayerId;
    studio.layers = snap.layers.map((l) => {
        let clonedCanvas = null;
        if (l.canvas) {
            clonedCanvas = makeOffscreenCanvas(l.canvas.width, l.canvas.height);
            clonedCanvas.getContext('2d').drawImage(l.canvas, 0, 0);
        }
        let clonedMask = null;
        if (l.maskCanvas) {
            clonedMask = makeOffscreenCanvas(l.maskCanvas.width, l.maskCanvas.height);
            clonedMask.getContext('2d').drawImage(l.maskCanvas, 0, 0);
        }
        return {
            ...l,
            canvas: clonedCanvas,
            maskCanvas: clonedMask,
            effects: createDefaultLayerEffects(l.effects),
            adjustment: l.adjustment ? { ...l.adjustment } : null,
            textData: l.textData ? { ...l.textData } : null,
            shapeData: l.shapeData ? { ...l.shapeData } : null,
            cameraRawFilter: l.cameraRawFilter ? { ...l.cameraRawFilter } : null,
            displaceConfig: l.displaceConfig ? { ...l.displaceConfig } : null,
            liveShader: l.liveShader ? { ...l.liveShader } : null,
        };
    });
}

/**
 * Initialise ou remplace le document de l'Atelier Calques à partir d'un canevas ou d'une image développée.
 */
export function loadDevelopedSourceIntoStudio(studio, sourceCanvasOrImg, { photoName = 'Photo', photoId = null } = {}) {
    const rawW = sourceCanvasOrImg.width || sourceCanvasOrImg.naturalWidth || 1440;
    const rawH = sourceCanvasOrImg.height || sourceCanvasOrImg.naturalHeight || 960;
    const maxEdge = 1920;
    const scale = Math.max(rawW, rawH) > maxEdge ? maxEdge / Math.max(rawW, rawH) : 1;
    const w = Math.max(64, Math.round(rawW * scale));
    const h = Math.max(64, Math.round(rawH * scale));

    const bgCanvas = makeOffscreenCanvas(w, h);
    const ctx = bgCanvas.getContext('2d');
    ctx.drawImage(sourceCanvasOrImg, 0, 0, w, h);

    const baseStem = String(photoName || 'Photo').replace(/\.[^.]+$/, '');
    studio.docName = `${baseStem}.psd`;
    studio.sourcePhotoId = photoId;
    studio.width = w;
    studio.height = h;
    studio.selectionMask = null;
    studio.selectionBounds = null;

    const bgLayer = createStudioLayer({
        id: 'lyr-bg-' + Date.now(),
        name: `Arrière-plan (${baseStem})`,
        kind: 'raster',
        width: w,
        height: h,
        canvas: bgCanvas,
    });

    const paintLayer = createStudioLayer({
        id: 'lyr-retouch-' + Date.now(),
        name: 'Retouche & Pinceau',
        kind: 'raster',
        width: w,
        height: h,
    });

    studio.layers = [bgLayer, paintLayer];
    studio.activeLayerId = paintLayer.id;
    studio.history = [];
    studio.historyTree = createBranchingHistoryTree();
    studio.redoStack = [];
    snapshotStudioHistory(studio, `Ouverture de « ${baseStem} » depuis la Chambre Noire`);
}

/**
 * Charge un fichier binaire .PSD dans l'Atelier Calques avec préservation complète :
 * - Calques pixellisés, calques de réglage (`brit`, `levl`, `curv`, `hue2`, `nvrt`, `blwh`), texte (`TySh`) & formes,
 * - Masques de fusion PSD (canal `-2` -> `maskCanvas` éditable),
 * - Styles de calque PSD (`lrFX` / `lfx2` : Ombre portée, Lueur externe, Contour, Incrustation couleur, Satin),
 * - Masques d'écrêtage (`clippingMask`), Opacité de Fond (`fillOpacity` / `iOpa`), Shaders Live & Objets Dynamiques.
 */
function decodeMultiLayerBytes(raw, fileName) {
    const isNativePsd = raw.length >= 4 && raw[0] === 0x38 && raw[1] === 0x42 && raw[2] === 0x50 && raw[3] === 0x53;
    const decoded = isNativePsd
        ? decodePsdDocument(raw)
        : detectAndDecodeMultiFormatDocument(raw, fileName);
    if (!decoded) {
        throw new Error(`Format multi-calques non reconnu pour « ${fileName} ».`);
    }
    return { decoded, isNativePsd };
}

/** Vrai pour un fichier PSD natif (.PSD / .PSB), décodable dans le Web Worker. */
export function isNativePsdBytes(bytes) {
    const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    return raw.length >= 4 && raw[0] === 0x38 && raw[1] === 0x42 && raw[2] === 0x50 && raw[3] === 0x53;
}

function beginPsdApply(studio, decoded, fileName, isNativePsd) {
    studio.docName = fileName;
    studio.sourceFormat = decoded.format || (isNativePsd ? (decoded.isPsb ? 'psb' : 'psd') : 'raster');
    studio.width = decoded.width;
    studio.height = decoded.height;
    studio.selectionMask = null;
    studio.selectionBounds = null;

    if (!studio.smartPool) studio.smartPool = createSmartObjectPool();
    if (Array.isArray(decoded.smartResources)) {
        for (const sr of decoded.smartResources) {
            if (sr && sr.id && sr.rgba && sr.width > 0 && sr.height > 0) {
                registerOrUpdateSmartResource(studio.smartPool, {
                    id: sr.id,
                    name: sr.name || 'SmartObject.psb',
                    width: sr.width,
                    height: sr.height,
                    rgba: sr.rgba,
                });
            }
        }
    }

}

function buildStudioLayerFromDecodedPsd(dl, idx, decoded) {
    const lw = Math.max(1, dl.width || decoded.width);
    const lh = Math.max(1, dl.height || decoded.height);
    const kind = dl.kind || 'raster';
    let c = null;
    let headRgba = null;
    if (kind === 'raster' || kind === 'pattern') {
        c = makeOffscreenCanvas(lw, lh);
        if (dl.rgba && dl.rgba.length === lw * lh * 4) {
            if (c) {
                const ctx = c.getContext('2d');
                // Vue sur les octets décodés (pas de copie de 100 Mo par calque).
                const view = dl.rgba instanceof Uint8ClampedArray ? dl.rgba : new Uint8ClampedArray(dl.rgba.buffer, dl.rgba.byteOffset, dl.rgba.length);
                const imgData = new ImageData(view, lw, lh);
                ctx.putImageData(imgData, 0, 0);
            } else {
                headRgba = new Uint8Array(dl.rgba);
            }
        }
    }

    let maskCanvas = null;
    if (dl.maskAlpha && dl.maskAlpha.length === lw * lh) {
        maskCanvas = makeOffscreenCanvas(decoded.width, decoded.height);
        if (maskCanvas) {
            const mCtx = maskCanvas.getContext('2d');
            mCtx.fillStyle = '#ffffff';
            mCtx.fillRect(0, 0, decoded.width, decoded.height);
            const subImg = mCtx.createImageData(lw, lh);
            for (let i = 0; i < lw * lh; i++) {
                const v = dl.maskAlpha[i];
                subImg.data[i * 4] = v;
                subImg.data[i * 4 + 1] = v;
                subImg.data[i * 4 + 2] = v;
                subImg.data[i * 4 + 3] = 255;
            }
            mCtx.putImageData(subImg, dl.x || 0, dl.y || 0);
        }
    }

    const lyr = createStudioLayer({
        id: `lyr-psd-${idx}-${Date.now()}`,
        name: dl.name || `Calque ${idx + 1}`,
        kind,
        width: lw,
        height: lh,
        x: dl.x || 0,
        y: dl.y || 0,
        scale: dl.scale ?? 1,
        rotation: dl.rotation ?? 0,
        opacity: dl.opacity ?? 1,
        fillOpacity: dl.fillOpacity ?? 1,
        blendMode: dl.blendMode || 'source-over',
        visible: dl.visible !== false,
        clippingMask: Boolean(dl.clippingMask),
        canvas: c,
        maskCanvas,
        effects: dl.effects || (dl.dropShadow ? { dropShadow: { enabled: true } } : null),
        dropShadow: Boolean(dl.dropShadow || dl.effects?.dropShadow?.enabled),
        adjustment: dl.adjustment || null,
        textData: dl.textData || null,
        shapeData: dl.shapeData || null,
        patternData: dl.patternData || null,
        blendIf: dl.blendIf || null,
        smartObject: Boolean(dl.smartObject),
        smartResourceId: dl.smartResourceId || null,
        smartDevelop: dl.smartDevelop || null,
        smartFilters: Array.isArray(dl.smartFilters) ? dl.smartFilters : [],
        cameraRawFilter: dl.cameraRawFilter || null,
        displaceConfig: dl.displaceConfig || null,
        liveShader: dl.liveShader || null,
    });
    if (headRgba) lyr.rgba = headRgba;
    if (dl.maskAlpha && !maskCanvas) lyr.maskAlpha = new Uint8Array(dl.maskAlpha);
    return lyr;
}

function finishPsdApply(studio, decoded, fileName) {
    if (decoded.bitDepth === 16 || decoded.bitDepth === 32) studio.bitDepth = decoded.bitDepth;
    studio.layerComps = Array.isArray(decoded.layerComps) ? decoded.layerComps : [];
    studio.artboardLayout = decoded.artboardLayout || 'single';
    studio.activeCompId = studio.layerComps[0]?.id || null;
    studio.activeLayerId = studio.layers[studio.layers.length - 1]?.id || null;
    studio.history = [];
    studio.historyTree = createBranchingHistoryTree();
    studio.redoStack = [];
    snapshotStudioHistory(studio, `Import PSD « ${fileName} » (${studio.layers.length} calques)`);
    return decoded;
}

export function loadPsdBytesIntoStudio(studio, bytes, fileName = 'Document.psd') {
    const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    const { decoded, isNativePsd } = decodeMultiLayerBytes(raw, fileName);
    beginPsdApply(studio, decoded, fileName, isNativePsd);
    studio.layers = decoded.layers.map((dl, idx) => buildStudioLayerFromDecodedPsd(dl, idx, decoded));
    return finishPsdApply(studio, decoded, fileName);
}

/**
 * Ouverture fluide d'un document multi-calques : décodage hors du fil principal (`decode`, le Web
 * Worker) puis construction des calques un par un en rendant la main à l'interface entre deux.
 * `studio` doit être un projet encore invisible : il n'est montré qu'une fois complet.
 * `onProgress({ stage: 'decoded' | 'layers', decoded, done, total })`.
 */
export async function loadPsdBytesIntoStudioAsync(studio, bytes, fileName = 'Document.psd', { decode = null, onProgress = null } = {}) {
    const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    let decoded;
    let isNativePsd = isNativePsdBytes(raw);
    if (isNativePsd && typeof decode === 'function') {
        decoded = await decode(raw);
        if (!decoded) throw new Error(`Format multi-calques non reconnu pour « ${fileName} ».`);
    } else {
        ({ decoded, isNativePsd } = decodeMultiLayerBytes(raw, fileName));
    }
    onProgress?.({ stage: 'decoded', decoded, done: 0, total: decoded.layers.length });
    beginPsdApply(studio, decoded, fileName, isNativePsd);
    const layers = [];
    for (let idx = 0; idx < decoded.layers.length; idx++) {
        layers.push(buildStudioLayerFromDecodedPsd(decoded.layers[idx], idx, decoded));
        // Libère les octets décodés du calque dès qu'il est dans son canevas.
        decoded.layers[idx].rgba = null;
        onProgress?.({ stage: 'layers', decoded, done: idx + 1, total: decoded.layers.length });
        await new Promise((r) => setTimeout(r, 0));
    }
    studio.layers = layers;
    return finishPsdApply(studio, decoded, fileName);
}

const CANVAS_NATIVE_BLEND_MODES = new Set([
    'source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten',
    'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference',
    'exclusion', 'hue', 'saturation', 'color', 'luminosity',
]);

function compositeCanvasWith27BlendMode(dstCtx, srcCanvas, w, h, mode = 'source-over', opacity = 1) {
    const op = clamp01(opacity);
    if (op <= 0) return;
    const bMode = mode || 'source-over';
    if (CANVAS_NATIVE_BLEND_MODES.has(bMode)) {
        dstCtx.save();
        dstCtx.globalAlpha = op;
        dstCtx.globalCompositeOperation = bMode;
        dstCtx.drawImage(srcCanvas, 0, 0);
        dstCtx.restore();
        return;
    }
    const lImg = srcCanvas.getContext('2d').getImageData(0, 0, w, h);
    const dImg = dstCtx.getImageData(0, 0, w, h);
    const ld = lImg.data;
    const dd = dImg.data;
    for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        const sa = (ld[idx + 3] / 255) * op;
        if (sa <= 0) continue;
        const da = dd[idx + 3] / 255;
        const sr = ld[idx] / 255;
        const sg = ld[idx + 1] / 255;
        const sb = ld[idx + 2] / 255;
        if (da <= 0) {
            dd[idx] = clampByte(sr * 255);
            dd[idx + 1] = clampByte(sg * 255);
            dd[idx + 2] = clampByte(sb * 255);
            dd[idx + 3] = clampByte(sa * 255);
        } else {
            const br = dd[idx] / 255;
            const bg = dd[idx + 1] / 255;
            const bb = dd[idx + 2] / 255;
            const px = i % w;
            const py = (i / w) | 0;
            const pSeed = (((px * 73856093) ^ (py * 19349663)) >>> 0) / 4294967295;
            const [cr, cg, cb] = blendRgbPixels27(br, bg, bb, sr, sg, sb, bMode, pSeed);
            const outA = sa + da * (1 - sa);
            dd[idx] = clampByte(((sa * ((1 - da) * sr + da * cr) + da * (1 - sa) * br) / outA) * 255);
            dd[idx + 1] = clampByte(((sa * ((1 - da) * sg + da * cg) + da * (1 - sa) * bg) / outA) * 255);
            dd[idx + 2] = clampByte(((sa * ((1 - da) * sb + da * cb) + da * (1 - sa) * bb) / outA) * 255);
            dd[idx + 3] = clampByte(outA * 255);
        }
    }
    dstCtx.putImageData(dImg, 0, 0);
}

function drawFormattedTypographicLine(ctx, line, centerX, baselineY, td) {
    const fontSize = Math.max(8, Number(td.fontSize) || 56);
    const trackingPx = Number(td.letterSpacing) || 0;
    const kerningMode = td.kerningMode || 'metric';
    const chars = Array.from(String(line || ''));
    if (chars.length === 0) return;

    if (kerningMode !== 'optical' && Math.abs(trackingPx) < 0.05) {
        ctx.fillText(line, centerX, baselineY);
        return;
    }

    const optDeltasEm = computeOpticalKerningAdjustments(line, kerningMode);
    const charWidths = chars.map((ch) => ctx.measureText(ch).width);
    let totalW = 0;
    for (let i = 0; i < chars.length; i++) {
        totalW += charWidths[i];
        if (i < chars.length - 1) {
            totalW += trackingPx + (optDeltasEm[i] || 0) * fontSize;
        }
    }

    const prevAlign = ctx.textAlign;
    ctx.textAlign = 'left';
    let cursorX = centerX;
    if (prevAlign === 'center') cursorX = centerX - totalW * 0.5;
    else if (prevAlign === 'right' || prevAlign === 'end') cursorX = centerX - totalW;

    for (let i = 0; i < chars.length; i++) {
        ctx.fillText(chars[i], cursorX, baselineY);
        cursorX += charWidths[i] + (i < chars.length - 1 ? trackingPx + (optDeltasEm[i] || 0) * fontSize : 0);
    }
    ctx.textAlign = prevAlign;
}

function applyLayerEffectsToCanvas(content, silhouetteCanvas, fx, docWidth, docHeight, fillOpacity = 1) {
    const fOp = clamp01(fillOpacity ?? 1);
    const hasFx = fx && hasActiveLayerEffects(fx);
    if (!hasFx && fOp >= 0.999) return content;

    const work = makeOffscreenCanvas(docWidth, docHeight);
    const wCtx = work.getContext('2d');
    if (fOp > 0) {
        wCtx.save();
        wCtx.globalAlpha = fOp;
        wCtx.drawImage(content, 0, 0);
        wCtx.restore();
    }
    if (!hasFx) return work;

    const silData = silhouetteCanvas.getContext('2d').getImageData(0, 0, docWidth, docHeight).data;

    // 1. Incrustation Couleur (`colorOverlay` / `sofi`)
    if (fx.colorOverlay?.enabled) {
        const [or, og, ob] = hexToRgba(fx.colorOverlay.color || '#dfd57c', 1);
        const ovOp = clamp01(fx.colorOverlay.opacity ?? 0.5);
        const ovMode = fx.colorOverlay.blendMode || 'overlay';
        const imgData = wCtx.getImageData(0, 0, docWidth, docHeight);
        const d = imgData.data;
        for (let i = 0; i < docWidth * docHeight; i++) {
            const idx = i * 4;
            const sAlpha = silData[idx + 3];
            if (sAlpha === 0) continue;
            const baseR = d[idx + 3] > 0 ? d[idx] / 255 : or / 255;
            const baseG = d[idx + 3] > 0 ? d[idx + 1] / 255 : og / 255;
            const baseB = d[idx + 3] > 0 ? d[idx + 2] / 255 : ob / 255;
            const [cr, cg, cb] = blendRgbPixels27(baseR, baseG, baseB, or / 255, og / 255, ob / 255, ovMode);
            d[idx] = clampByte((baseR * (1 - ovOp) + cr * ovOp) * 255);
            d[idx + 1] = clampByte((baseG * (1 - ovOp) + cg * ovOp) * 255);
            d[idx + 2] = clampByte((baseB * (1 - ovOp) + cb * ovOp) * 255);
            d[idx + 3] = Math.max(d[idx + 3], clampByte(sAlpha * ovOp));
        }
        wCtx.putImageData(imgData, 0, 0);
    }

    // 1b. Incrustation en Dégradé (`gradientOverlay` / `grfl`)
    if (fx.gradientOverlay?.enabled) {
        const go = fx.gradientOverlay;
        const [r1, g1, b1] = hexToRgba(go.colorStart || go.startColor || '#dfd57c', 1);
        const [r2, g2, b2] = hexToRgba(go.colorEnd || go.endColor || '#8fd3ff', 1);
        const goOp = clamp01(go.opacity ?? 0.55);
        const goMode = go.blendMode || 'overlay';
        const angRad = ((go.angle ?? 90) * Math.PI) / 180;
        const cosA = Math.cos(angRad);
        const sinA = Math.sin(angRad);
        const imgData = wCtx.getImageData(0, 0, docWidth, docHeight);
        const d = imgData.data;
        for (let y = 0; y < docHeight; y++) {
            const ny = (y / Math.max(1, docHeight - 1)) - 0.5;
            for (let x = 0; x < docWidth; x++) {
                const idx = (y * docWidth + x) * 4;
                const sAlpha = silData[idx + 3];
                if (sAlpha === 0) continue;
                const nx = (x / Math.max(1, docWidth - 1)) - 0.5;
                const t = clamp01(nx * cosA + ny * sinA + 0.5);
                const gr = (r1 * (1 - t) + r2 * t) / 255;
                const gg = (g1 * (1 - t) + g2 * t) / 255;
                const gb = (b1 * (1 - t) + b2 * t) / 255;
                const baseR = d[idx + 3] > 0 ? d[idx] / 255 : gr;
                const baseG = d[idx + 3] > 0 ? d[idx + 1] / 255 : gg;
                const baseB = d[idx + 3] > 0 ? d[idx + 2] / 255 : gb;
                const [cr, cg, cb] = blendRgbPixels27(baseR, baseG, baseB, gr, gg, gb, goMode);
                d[idx] = clampByte((baseR * (1 - goOp) + cr * goOp) * 255);
                d[idx + 1] = clampByte((baseG * (1 - goOp) + cg * goOp) * 255);
                d[idx + 2] = clampByte((baseB * (1 - goOp) + cb * goOp) * 255);
                d[idx + 3] = Math.max(d[idx + 3], clampByte(sAlpha * goOp));
            }
        }
        wCtx.putImageData(imgData, 0, 0);
    }

    // 1c. Satin (`satin` / `ChFX`)
    if (fx.satin?.enabled) {
        const sat = fx.satin;
        const [sr, sg, sb] = hexToRgba(sat.color || '#18141f', 1);
        const satOp = clamp01(sat.opacity ?? 0.38);
        const dist = Math.max(2, Math.round(sat.distance ?? 11));
        const imgData = wCtx.getImageData(0, 0, docWidth, docHeight);
        const d = imgData.data;
        for (let y = 0; y < docHeight; y++) {
            for (let x = 0; x < docWidth; x++) {
                const idx = (y * docWidth + x) * 4;
                const sAlpha = silData[idx + 3];
                if (sAlpha === 0) continue;
                const ax1 = silData[(Math.min(docHeight - 1, y + dist) * docWidth + Math.min(docWidth - 1, x + dist)) * 4 + 3] / 255;
                const ax2 = silData[(Math.max(0, y - dist) * docWidth + Math.max(0, x - dist)) * 4 + 3] / 255;
                const wave = Math.abs(ax1 - ax2) * satOp;
                if (wave < 0.01) continue;
                d[idx] = clampByte(d[idx] * (1 - wave) + sr * wave);
                d[idx + 1] = clampByte(d[idx + 1] * (1 - wave) + sg * wave);
                d[idx + 2] = clampByte(d[idx + 2] * (1 - wave) + sb * wave);
                d[idx + 3] = Math.max(d[idx + 3], clampByte(sAlpha * wave));
            }
        }
        wCtx.putImageData(imgData, 0, 0);
    }

    // 1d. Biseautage et Estampage 3D (`bevelEmboss` / `bevl`) sur la silhouette alpha complète
    if (fx.bevelEmboss?.enabled) {
        const bv = fx.bevelEmboss;
        const depth = Math.max(1, Math.min(20, Math.round(bv.depth ?? 6)));
        const angRad = ((bv.angle ?? 120) * Math.PI) / 180;
        const lx = -Math.cos(angRad);
        const ly = Math.sin(angRad);
        const [hr, hg, hb] = hexToRgba(bv.highlightColor || '#ffffff', 1);
        const [sr, sg, sb] = hexToRgba(bv.shadowColor || '#000000', 1);
        const hOp = clamp01(bv.highlightOpacity ?? 0.72);
        const sOp = clamp01(bv.shadowOpacity ?? 0.55);

        const imgData = wCtx.getImageData(0, 0, docWidth, docHeight);
        const d = imgData.data;

        for (let y = depth; y < docHeight - depth; y++) {
            for (let x = depth; x < docWidth - depth; x++) {
                const i = y * docWidth + x;
                const aHere = silData[i * 4 + 3];
                if (aHere < 16) continue;
                const gx = (silData[(y * docWidth + (x + depth)) * 4 + 3] - silData[(y * docWidth + (x - depth)) * 4 + 3]) / 255;
                const gy = (silData[((y + depth) * docWidth + x) * 4 + 3] - silData[((y - depth) * docWidth + x) * 4 + 3]) / 255;
                const dot = -(gx * lx + gy * ly);
                if (Math.abs(dot) < 0.04) continue;
                const idx = i * 4;
                if (dot > 0) {
                    const w = clamp01(dot * hOp);
                    d[idx] = clampByte(d[idx] * (1 - w) + hr * w);
                    d[idx + 1] = clampByte(d[idx + 1] * (1 - w) + hg * w);
                    d[idx + 2] = clampByte(d[idx + 2] * (1 - w) + hb * w);
                    d[idx + 3] = Math.max(d[idx + 3], clampByte(aHere * w));
                } else {
                    const w = clamp01(-dot * sOp);
                    d[idx] = clampByte(d[idx] * (1 - w) + sr * w);
                    d[idx + 1] = clampByte(d[idx + 1] * (1 - w) + sg * w);
                    d[idx + 2] = clampByte(d[idx + 2] * (1 - w) + sb * w);
                    d[idx + 3] = Math.max(d[idx + 3], clampByte(aHere * w));
                }
            }
        }
        wCtx.putImageData(imgData, 0, 0);
    }

    const out = makeOffscreenCanvas(docWidth, docHeight);
    const oCtx = out.getContext('2d');

    // Si Fond % < 100%, extraire uniquement la couronne extérieure pour Ombre & Lueur
    const castSource = silhouetteCanvas;

    // 2. Ombre Portée (`dropShadow` / `dsdw`)
    if (fx.dropShadow?.enabled) {
        const sh = fx.dropShadow;
        const [sr, sg, sb] = hexToRgba(sh.color || '#000000', 1);
        const angRad = ((sh.angle ?? 120) * Math.PI) / 180;
        const dist = sh.distance ?? 10;
        const shLayer = makeOffscreenCanvas(docWidth, docHeight);
        const shCtx = shLayer.getContext('2d');
        shCtx.shadowColor = `rgba(${sr}, ${sg}, ${sb}, ${clamp01(sh.opacity ?? 0.65)})`;
        shCtx.shadowBlur = Math.max(0, sh.blur ?? 18);
        shCtx.shadowOffsetX = Math.round(-Math.cos(angRad) * dist);
        shCtx.shadowOffsetY = Math.round(Math.sin(angRad) * dist);
        shCtx.drawImage(castSource, 0, 0);
        if (fOp < 0.999) {
            shCtx.globalCompositeOperation = 'destination-out';
            shCtx.drawImage(castSource, 0, 0);
        }
        oCtx.drawImage(shLayer, 0, 0);
    }

    // 3. Lueur Externe (`outerGlow` / `oglw`)
    if (fx.outerGlow?.enabled) {
        const gl = fx.outerGlow;
        const [gr, gg, gb] = hexToRgba(gl.color || '#dfd57c', 1);
        const glLayer = makeOffscreenCanvas(docWidth, docHeight);
        const glCtx = glLayer.getContext('2d');
        glCtx.shadowColor = `rgba(${gr}, ${gg}, ${gb}, ${clamp01(gl.opacity ?? 0.72)})`;
        glCtx.shadowBlur = Math.max(2, gl.blur ?? 20);
        glCtx.shadowOffsetX = 0;
        glCtx.shadowOffsetY = 0;
        glCtx.drawImage(castSource, 0, 0);
        if (fOp < 0.999) {
            glCtx.globalCompositeOperation = 'destination-out';
            glCtx.drawImage(castSource, 0, 0);
        }
        oCtx.drawImage(glLayer, 0, 0);
    }

    // 4. Contour (`stroke` / `frFX`) autour de la silhouette alpha
    if (fx.stroke?.enabled && (fx.stroke.size ?? 0) > 0) {
        const st = fx.stroke;
        const sz = Math.max(1, Math.min(24, Math.round(st.size || 4)));
        const sil = makeOffscreenCanvas(docWidth, docHeight);
        const sCtx = sil.getContext('2d');
        sCtx.drawImage(castSource, 0, 0);
        sCtx.globalCompositeOperation = 'source-in';
        const [kr, kg, kb] = hexToRgba(st.color || '#dfd57c', 1);
        sCtx.fillStyle = `rgba(${kr}, ${kg}, ${kb}, ${clamp01(st.opacity ?? 1)})`;
        sCtx.fillRect(0, 0, docWidth, docHeight);

        const ring = makeOffscreenCanvas(docWidth, docHeight);
        const rCtx = ring.getContext('2d');
        const dirs = 12;
        for (let i = 0; i < dirs; i++) {
            const a = (i / dirs) * Math.PI * 2;
            rCtx.drawImage(sil, Math.round(Math.cos(a) * sz), Math.round(Math.sin(a) * sz));
        }
        if (fOp < 0.999) {
            rCtx.globalCompositeOperation = 'destination-out';
            rCtx.drawImage(castSource, 0, 0);
        }
        oCtx.drawImage(ring, 0, 0);
    }

    // 5. Dessiner le contenu intérieur (modulé par Fond %) par-dessus
    oCtx.drawImage(work, 0, 0);
    return out;
}

/**
 * Rend un calque individuel (raster, pattern, texte Pro P8 ou forme + masque de fusion + Styles de calque `fx`)
 * dans un canevas temporaire.
 */
// --- Rendu rapide de l'Atelier : résolution d'écran, cache par calque ------------------------

const _pooledCanvasCache = new WeakMap();

/** Canevas d'une ressource d'objet dynamique, créé une seule fois par contenu (et non à chaque rendu). */
function pooledSmartResourceCanvas(pooled) {
    if (!pooled || !pooled.rgba || !(pooled.width > 0) || !(pooled.height > 0)) return null;
    const hit = _pooledCanvasCache.get(pooled.rgba);
    if (hit && hit.width === pooled.width && hit.height === pooled.height) return hit;
    const c = makeOffscreenCanvas(pooled.width, pooled.height);
    if (!c) return null;
    const view = pooled.rgba instanceof Uint8ClampedArray
        ? pooled.rgba
        : new Uint8ClampedArray(pooled.rgba.buffer, pooled.rgba.byteOffset, pooled.rgba.length);
    c.getContext('2d').putImageData(new ImageData(view, pooled.width, pooled.height), 0, 0);
    _pooledCanvasCache.set(pooled.rgba, c);
    return c;
}

/** Pixels RGBA d'un masque (taille document) lus à la taille `w` × `h` du tampon de rendu. */
function maskRgbaAt(maskCanvas, w, h) {
    if (maskCanvas.width === w && maskCanvas.height === h) {
        return maskCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    }
    const tmp = makeOffscreenCanvas(w, h);
    const tCtx = tmp.getContext('2d');
    tCtx.fillStyle = '#ffffff';
    tCtx.fillRect(0, 0, w, h);
    tCtx.imageSmoothingQuality = 'high';
    tCtx.drawImage(maskCanvas, 0, 0, w, h);
    return tCtx.getImageData(0, 0, w, h).data;
}

/** Styles de calque à l'échelle : flous, distances, tailles et profondeurs en pixels. */
export function scaleLayerFx(fx, s) {
    if (!fx || s === 1) return fx;
    const out = {};
    for (const [key, val] of Object.entries(fx)) {
        if (!val || typeof val !== 'object') { out[key] = val; continue; }
        const copy = { ...val };
        for (const k of ['blur', 'distance', 'size', 'depth', 'spread', 'range']) {
            if (typeof copy[k] === 'number') copy[k] = copy[k] * s;
        }
        out[key] = copy;
    }
    return out;
}

const _canvasIds = new WeakMap();
let _canvasSeq = 1;
function canvasIdentity(c) {
    if (!c) return 0;
    let id = _canvasIds.get(c);
    if (!id) {
        id = _canvasSeq++;
        _canvasIds.set(c, id);
    }
    return id;
}

/**
 * Empreinte de tout ce qui change le rendu d'un calque (hors opacité et mode de fusion, appliqués
 * après). Le contenu des pixels est suivi par `_pixelRev` (relevé à chaque étape d'historique) et
 * par l'identité du canevas ; le calque actif n'est jamais lu depuis le cache pendant un geste.
 */
export function layerRenderSignature(layer, S, studio) {
    const ft = studio?.freeTransform?.layerId === layer.id ? studio.freeTransform.box : null;
    const pooled = layer.smartObject && layer.smartResourceId ? studio?.smartPool?.get?.(layer.smartResourceId) : null;
    return JSON.stringify([
        S,
        layer.kind,
        layer._pixelRev || 1,
        canvasIdentity(layer.canvas),
        layer.canvas ? `${layer.canvas.width}x${layer.canvas.height}` : '',
        canvasIdentity(layer.maskCanvas),
        pooled ? canvasIdentity(pooledSmartResourceCanvas(pooled)) : 0,
        layer.x, layer.y, layer.scale, layer.rotation, layer.fillOpacity,
        layer.effects || null, Boolean(layer.dropShadow),
        layer.textData || null, layer.shapeData || null, layer.patternData || null,
        Boolean(layer.smartObject), layer.smartDevelop || null, layer.smartFilters || null,
        layer.cameraRawFilter || null, layer.liveShader || null,
        studio?.editingTextLayerId === layer.id,
        ft,
    ]);
}

/** Le calque coûte-t-il cher à redessiner (style, objet dynamique, texte, filtre…) ? */
function isExpensiveLayerRender(layer) {
    return Boolean(
        layer.kind === 'text' || layer.kind === 'shape' || layer.kind === 'pattern'
        || layer.smartObject || layer.maskCanvas || layer.cameraRawFilter || layer.liveShader?.enabled
        || (Array.isArray(layer.smartFilters) && layer.smartFilters.length)
        || hasActiveLayerEffects(layer.effects) || layer.dropShadow
        || (layer.fillOpacity ?? 1) < 0.999,
    );
}

/**
 * Résolution de rendu à l'écran : juste ce qu'il faut pour l'affichage (paliers 1, ½, ¼, ⅛ pour
 * que le cache serve entre deux niveaux de zoom proches).
 */
export function studioPreviewScale(studio, displayScale, dpr = 1) {
    const need = Math.min(1, Math.max(0.02, (Number(displayScale) || 1) * Math.max(1, dpr)));
    if (need >= 0.75 || Math.max(studio.width || 0, studio.height || 0) <= 2200) return 1;
    let step = 1;
    while (step / 2 >= need && step > 1 / 16) step /= 2;
    return step;
}

/**
 * Pixels RGBA du document en pleine définition (pipette, baguette, sélections…). L'affichage peut
 * être à résolution réduite : on recompose alors en pleine définition à la demande.
 */
export function readStudioCompositeRgba(studio, compCanvas = null) {
    if (compCanvas && compCanvas.width === studio.width && compCanvas.height === studio.height) {
        return compCanvas.getContext('2d').getImageData(0, 0, studio.width, studio.height).data;
    }
    const full = makeOffscreenCanvas(studio.width, studio.height);
    renderStudioCompositeToCanvas(studio, full);
    return full.getContext('2d').getImageData(0, 0, studio.width, studio.height).data;
}

export function rasterizeSingleStudioLayer(layer, docWidth, docHeight, {
    includeEffects = true,
    studio = null,
    underlyingCompositeRgba = null,
    pixelScale = 1,
} = {}) {
    // `pixelScale` < 1 : rendu à résolution réduite (affichage à l'écran) ; tout
    // est dessiné en coordonnées document sous une mise à l'échelle, puis les traitements pixel
    // travaillent sur le tampon réduit (`outW` × `outH`).
    const S = Math.max(0.02, Math.min(1, Number(pixelScale) || 1));
    const outW = Math.max(1, Math.round(docWidth * S));
    const outH = Math.max(1, Math.round(docHeight * S));
    const content = makeOffscreenCanvas(outW, outH);
    const ctx = content.getContext('2d');
    ctx.save();
    if (S !== 1) ctx.scale(outW / docWidth, outH / docHeight);

    if ((layer.kind === 'raster' || layer.kind === 'pattern') && (layer.canvas || (layer.smartObject && layer.smartResourceId))) {
        let srcCanvas = layer.canvas;
        if (layer.smartObject && layer.smartResourceId && studio?.smartPool?.has?.(layer.smartResourceId)) {
            srcCanvas = pooledSmartResourceCanvas(studio.smartPool.get(layer.smartResourceId)) || srcCanvas;
        }
        if (srcCanvas) {
            // Objet Dynamique Lié RAW (Smart Object) : évaluation non-destructive de la recette RAW locale
            if (layer.smartObject && layer.smartDevelop && (
                Math.abs(Number(layer.smartDevelop.exposure || 0)) > 0.01 ||
                Math.abs(Number(layer.smartDevelop.contrast || 0)) > 0.5 ||
                Math.abs(Number(layer.smartDevelop.temperature || 0)) > 0.5 ||
                Math.abs(Number(layer.smartDevelop.saturation || 0)) > 0.5
            )) {
                const smCanvas = makeOffscreenCanvas(srcCanvas.width, srcCanvas.height);
                const smCtx = smCanvas.getContext('2d');
                const origImg = srcCanvas.getContext('2d').getImageData(0, 0, srcCanvas.width, srcCanvas.height);
                const developed = applySmartDevelopToRgba(origImg.data, srcCanvas.width, srcCanvas.height, layer.smartDevelop);
                smCtx.putImageData(new ImageData(developed, srcCanvas.width, srcCanvas.height), 0, 0);
                srcCanvas = smCanvas;
            }
            if (layer.smartObject && Array.isArray(layer.smartFilters) && layer.smartFilters.some((sf) => sf && sf.enabled !== false)) {
                const sfCanvas = makeOffscreenCanvas(srcCanvas.width, srcCanvas.height);
                const sfCtx = sfCanvas.getContext('2d');
                const origImg = srcCanvas.getContext('2d').getImageData(0, 0, srcCanvas.width, srcCanvas.height);
                const filtered = evaluateSmartFiltersStackRgba(origImg.data, srcCanvas.width, srcCanvas.height, layer.smartFilters);
                sfCtx.putImageData(new ImageData(new Uint8ClampedArray(filtered), srcCanvas.width, srcCanvas.height), 0, 0);
                srcCanvas = sfCanvas;
            }
            const ftBox = studio?.freeTransform?.layerId === layer.id ? studio.freeTransform.box : null;
            if (ftBox && ftBox.width > 0 && ftBox.height > 0) {
                // Transformation libre en cours (Ctrl+T) : le calque suit la boîte en direct.
                ctx.translate(ftBox.x + ftBox.width / 2, ftBox.y + ftBox.height / 2);
                if (ftBox.rotation) ctx.rotate((ftBox.rotation * Math.PI) / 180);
                ctx.scale(
                    (ftBox.flipX ? -1 : 1) * (ftBox.width / srcCanvas.width),
                    (ftBox.flipY ? -1 : 1) * (ftBox.height / srcCanvas.height),
                );
                ctx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);
            } else {
                const cx = (layer.x || 0) + (srcCanvas.width * (layer.scale || 1)) / 2;
                const cy = (layer.y || 0) + (srcCanvas.height * (layer.scale || 1)) / 2;
                ctx.translate(cx, cy);
                if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
                ctx.scale(layer.scale || 1, layer.scale || 1);
                ctx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);
            }
        }
    } else if (layer.kind === 'text' && layer.textData && studio?.editingTextLayerId !== layer.id) {
        const td = layer.textData;
        const tx = (layer.x ?? docWidth * 0.5);
        const ty = (layer.y ?? docHeight * 0.5);
        const fontSize = Math.max(8, Number(td.fontSize) || 56);
        const weight = td.variableWeight || td.fontWeight || 700;
        const slantVal = Number(td.variableSlant) || 0;
        const stylePrefix = slantVal !== 0 ? `oblique ${Math.round(-slantVal)}deg ` : '';
        const stretchPct = Number(td.variableWidth) || 100;
        const stretchCss = stretchPct !== 100 ? `${stretchPct}% ` : '';

        const ftText = studio?.freeTransform?.layerId === layer.id ? studio.freeTransform : null;
        if (ftText?.box) {
            const k = Math.max(0.05, ftText.box.height / Math.max(1, ftText.origHeight));
            ctx.translate(ftText.box.x + ftText.box.width / 2, ftText.box.y + ftText.box.height / 2);
            if (ftText.box.rotation) ctx.rotate((ftText.box.rotation * Math.PI) / 180);
            ctx.scale((layer.scale || 1) * k * (stretchPct / 100), (layer.scale || 1) * k);
        } else {
            ctx.translate(tx, ty);
            if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
            ctx.scale((layer.scale || 1) * (stretchPct / 100), layer.scale || 1);
        }
        const smallCapsPrefix = td.otSmallCaps ? 'small-caps ' : '';
        ctx.font = `${stylePrefix}${smallCapsPrefix}${stretchCss}${weight} ${fontSize}px ${td.fontFamily || 'Inter, sans-serif'}`;
        if ('fontKerning' in ctx) ctx.fontKerning = td.kerningMode === 'optical' ? 'none' : 'normal';
        if ('fontVariantLigatures' in ctx) {
            ctx.fontVariantLigatures = td.ligatures === false ? 'none' : 'common-ligatures contextual';
        }
        if ('fontVariantNumeric' in ctx && td.otTabularNums) {
            ctx.fontVariantNumeric = 'tabular-nums';
        }
        ctx.fillStyle = td.color || '#ffffff';
        ctx.textAlign = td.align || 'center';
        ctx.textBaseline = 'middle';

        const LIVE_GLYPH_WARP_STYLES = new Set(['arc', 'arc-lower', 'arc-upper', 'arch', 'bulge', 'flag', 'wave', 'rise']);
        const useLiveGlyphWarp = td.warpStyle && LIVE_GLYPH_WARP_STYLES.has(td.warpStyle) && td.warpLiveGlyphs !== false;

        const curveMode = td.curvedPath || 'none';
        if (td.areaShape && ['rect', 'ellipse', 'diamond'].includes(td.areaShape)) {
            // v2.1 : Texte Captif (Area Type) coulé dans un Rectangle, Cercle/Ellipse ou Losange !
            const boxW = Math.max(80, Number(td.areaWidth) || Math.round(docWidth * 0.48));
            const boxH = Math.max(60, Number(td.areaHeight) || Math.round(docHeight * 0.36));
            const areaLayout = layoutAreaTypeLines(String(td.text || ''), {
                shape: td.areaShape,
                boxWidth: boxW,
                boxHeight: boxH,
                fontSize,
                lineHeight: Number(td.lineHeight) || 1.24,
                padding: Number(td.areaPadding ?? 14),
                measureFn: (str) => ctx.measureText(str).width + Math.max(0, str.length - 1) * (Number(td.letterSpacing) || 0),
            });
            ctx.save();
            areaLayout.lines.forEach((ln) => {
                let drawX = -boxW * 0.5 + ln.xLeft + ln.maxWidth * 0.5;
                if (td.align === 'left') {
                    ctx.textAlign = 'left';
                    drawX = -boxW * 0.5 + ln.xLeft;
                } else if (td.align === 'right') {
                    ctx.textAlign = 'right';
                    drawX = -boxW * 0.5 + ln.xRight;
                } else {
                    ctx.textAlign = 'center';
                }
                drawFormattedTypographicLine(ctx, ln.text, drawX, -boxH * 0.5 + ln.y, td);
            });
            ctx.restore();
        } else if (useLiveGlyphWarp) {
            // v2.1 : Live Editable Warp Text vectoriel par glyphe (zéro rastérisation floue !)
            const lines = String(td.text || '').split('\n');
            const leadingRatio = Math.max(0.65, Math.min(3.0, Number(td.lineHeight) || 1.18));
            const lineStep = fontSize * leadingRatio;
            const totalBlockH = Math.max(fontSize, lines.length * lineStep);
            lines.forEach((line, lineIdx) => {
                const chars = Array.from(line);
                if (!chars.length) return;
                const charWidths = chars.map((ch) => Math.max(fontSize * 0.28, ctx.measureText(ch).width + (Number(td.letterSpacing) || 0)));
                const lineW = Math.max(fontSize, charWidths.reduce((a, b) => a + b, 0));
                const vNorm = lines.length > 1 ? lineIdx / (lines.length - 1) : 0.5;
                const baseY = (lineIdx - (lines.length - 1) * 0.5) * lineStep;
                let cursorX = -lineW * 0.5;
                ctx.save();
                ctx.textAlign = 'center';
                chars.forEach((ch, ci) => {
                    const cw = charWidths[ci];
                    const centerX = cursorX + cw * 0.5;
                    const uNorm = lineW > 0 ? (centerX + lineW * 0.5) / lineW : 0.5;
                    const gt = computeWarpTextGlyphTransform(uNorm, vNorm, {
                        style: td.warpStyle,
                        bend: Number(td.warpBend ?? 35),
                        horizDistort: Number(td.warpHorizDistort ?? 0),
                        vertDistort: Number(td.warpVertDistort ?? 0),
                        width: lineW,
                        height: totalBlockH,
                    });
                    ctx.save();
                    ctx.translate(centerX + gt.dx, baseY + gt.dy);
                    ctx.rotate(gt.angleRad);
                    ctx.scale(gt.scaleX, gt.scaleY);
                    ctx.fillText(ch, 0, 0);
                    ctx.restore();
                    cursorX += cw;
                });
                ctx.restore();
            });
        } else if (curveMode === 'bezier-custom') {
            const fullText = String(td.text || 'KAONA STUDIO').replace(/\n/g, ' · ');
            const rawPts = Array.isArray(studio?.penPoints) && studio.penPoints.length >= 2
                ? studio.penPoints.map((p) => ({ x: p.x - tx, y: p.y - ty }))
                : [
                    { x: -fontSize * 3.5, y: fontSize * 0.6 },
                    { x: -fontSize * 1.2, y: -fontSize * 1.4 },
                    { x: fontSize * 1.2, y: fontSize * 1.4 },
                    { x: fontSize * 3.5, y: -fontSize * 0.6 },
                ];
            const bezierCurve = {
                p0: rawPts[0],
                p1: rawPts[1] || rawPts[0],
                p2: rawPts[2] || rawPts[1] || rawPts[0],
                p3: rawPts[3] || rawPts[rawPts.length - 1],
            };
            const { glyphs } = layoutTextAlongBezierPath(fullText, bezierCurve, {
                fontSize,
                tracking: Number(td.letterSpacing) || 0,
            });
            glyphs.forEach((gl) => {
                ctx.save();
                ctx.translate(gl.x, gl.y);
                ctx.rotate(gl.angleRad);
                ctx.fillText(gl.char, 0, 0);
                ctx.restore();
            });
        } else if (curveMode !== 'none') {
            const fullText = String(td.text || 'KAONA STUDIO').replace(/\n/g, ' · ');
            const chars = Array.from(fullText);
            const radius = Math.max(60, fontSize * (curveMode === 'circle-seal' ? 2.15 : 2.8));
            const totalSweep = curveMode === 'circle-seal'
                ? Math.PI * 1.75
                : Math.min(Math.PI * 0.95, chars.length * 0.085);
            const dir = curveMode === 'arc-bottom' ? -1 : 1;
            const startAng = -totalSweep * 0.5;
            const stepAng = chars.length > 1 ? totalSweep / (chars.length - 1) : 0;
            chars.forEach((ch, idx) => {
                const ang = startAng + idx * stepAng;
                ctx.save();
                if (curveMode === 'arc-bottom') {
                    ctx.translate(Math.sin(ang) * radius, Math.cos(ang) * radius - radius * 0.5);
                    ctx.rotate(-ang);
                } else {
                    ctx.translate(Math.sin(ang) * radius, -Math.cos(ang) * radius + (curveMode === 'circle-seal' ? 0 : radius * 0.5));
                    ctx.rotate(ang * dir);
                }
                ctx.fillText(ch, 0, 0);
                ctx.restore();
            });
        } else {
            const lines = String(td.text || '').split('\n');
            const leadingRatio = Math.max(0.65, Math.min(3.0, Number(td.lineHeight) || 1.18));
            const paraGap = Number(td.paragraphSpacing) || 0;
            const lineStep = fontSize * leadingRatio;
            const totalBlockH = (lines.length - 1) * (lineStep + paraGap);
            const startY = -totalBlockH / 2;
            lines.forEach((line, idx) => {
                drawFormattedTypographicLine(ctx, line, 0, startY + idx * (lineStep + paraGap), td);
            });
        }
    } else if (layer.kind === 'shape' && layer.shapeData) {
        const sd = layer.shapeData;
        const sw = sd.rectW || Math.round(docWidth * 0.4);
        const sh = sd.rectH || Math.round(docHeight * 0.4);
        const sx = layer.x ?? Math.round((docWidth - sw) / 2);
        const sy = layer.y ?? Math.round((docHeight - sh) / 2);
        const [fr, fg, fb] = hexToRgba(sd.fillColor || '#dfd57c', 1);
        ctx.fillStyle = `rgba(${fr}, ${fg}, ${fb}, ${sd.fillOpacity ?? 0.2})`;
        ctx.strokeStyle = sd.strokeColor || '#dfd57c';
        ctx.lineWidth = sd.strokeWidth ?? 3;

        ctx.beginPath();
        if (sd.shapeType === 'svg-path' && Array.isArray(sd.commands) && sd.commands.length > 0) {
            ctx.save();
            ctx.translate(layer.x || 0, layer.y || 0);
            if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
            ctx.scale(layer.scale || 1, layer.scale || 1);
            const svgRgba = rasterizeSvgVectorShapeToRgba(sd, docWidth, docHeight);
            const tmpSvg = makeOffscreenCanvas(docWidth, docHeight);
            tmpSvg.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(svgRgba), docWidth, docHeight), 0, 0);
            ctx.drawImage(tmpSvg, 0, 0);
            ctx.restore();
        } else if (sd.shapeType === 'svg-path' && sd.pathD && typeof Path2D !== 'undefined') {
            ctx.save();
            ctx.translate(layer.x || 0, layer.y || 0);
            if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);
            ctx.scale(layer.scale || 1, layer.scale || 1);
            const p2d = new Path2D(sd.pathD);
            if ((sd.fillOpacity ?? 0.2) > 0) ctx.fill(p2d, 'evenodd');
            if ((sd.strokeWidth ?? 3) > 0) ctx.stroke(p2d);
            ctx.restore();
        } else {
            if (sd.strokeDash === 'dashed') ctx.setLineDash([Math.max(4, (sd.strokeWidth ?? 3) * 3), Math.max(3, (sd.strokeWidth ?? 3) * 2)]);
            else if (sd.strokeDash === 'dotted') ctx.setLineDash([Math.max(2, sd.strokeWidth ?? 3), Math.max(3, (sd.strokeWidth ?? 3) * 2)]);
            else ctx.setLineDash([]);
            ctx.lineCap = sd.lineCap || 'round';
            ctx.lineJoin = sd.lineJoin || 'round';
            if (sd.shapeType === 'circle') {
                ctx.ellipse(sx + sw / 2, sy + sh / 2, sw / 2, sh / 2, 0, 0, Math.PI * 2);
            } else if (sd.shapeType === 'gallery-frame') {
                const pad = Math.round(Math.min(docWidth, docHeight) * 0.05);
                ctx.rect(pad, pad, docWidth - pad * 2, docHeight - pad * 2);
            } else {
                const maxRad = Math.max(0, Math.floor(Math.min(sw, sh) * 0.5));
                const rad = Math.max(0, Math.min(maxRad, Number(sd.cornerRadius ?? 20)));
                ctx.roundRect ? ctx.roundRect(sx, sy, sw, sh, rad) : ctx.rect(sx, sy, sw, sh);
            }
            if (sd.shapeType !== 'gallery-frame') ctx.fill();
            if ((sd.strokeWidth ?? 3) > 0) ctx.stroke();
        }
    }
    ctx.restore();

    // P8 : Enveloppes de Texte Déformé (les 8 styles vectoriels live sont déjà rendus par glyphe ; enveloppe pixel pour les 7 styles complexes restants)
    const LIVE_GLYPH_WARP_SET = new Set(['arc', 'arc-lower', 'arc-upper', 'arch', 'bulge', 'flag', 'wave', 'rise']);
    if (
        layer.kind === 'text'
        && layer.textData?.warpStyle
        && layer.textData.warpStyle !== 'none'
        && !(LIVE_GLYPH_WARP_SET.has(layer.textData.warpStyle) && layer.textData.warpLiveGlyphs !== false)
    ) {
        const rawImg = ctx.getImageData(0, 0, outW, outH);
        const warped = applyTextWarpEnvelopeRgba(rawImg.data, outW, outH, {
            style: layer.textData.warpStyle,
            bend: Number(layer.textData.warpBend ?? 35),
            horizDistort: Number(layer.textData.warpHorizDistort ?? 0),
        });
        ctx.putImageData(new ImageData(new Uint8ClampedArray(warped), outW, outH), 0, 0);
    }

    // P2 : Mockup Displacement Map temps réel sur le relief sous-jacent
    if (layer.displaceConfig?.enabled && underlyingCompositeRgba && underlyingCompositeRgba.length === outW * outH * 4) {
        const rawImg = ctx.getImageData(0, 0, outW, outH);
        const displaced = applyDisplacementMapRgba(rawImg.data, underlyingCompositeRgba, outW, outH, layer.displaceConfig);
        ctx.putImageData(new ImageData(new Uint8ClampedArray(displaced), outW, outH), 0, 0);
    }

    // P10 : Shader Procédural Live non-destructif
    if (layer.liveShader?.enabled && layer.liveShader.presetId) {
        const rawImg = ctx.getImageData(0, 0, outW, outH);
        const shaded = applyProceduralShaderPresetRgba(rawImg.data, outW, outH, layer.liveShader);
        ctx.putImageData(new ImageData(new Uint8ClampedArray(shaded), outW, outH), 0, 0);
    }

    // v2.0 : Filtre RAW non-destructif ré-éditable sur N'IMPORTE QUEL calque (Raster, Texte, Forme, Objet Dynamique) !
    if (layer.cameraRawFilter && layer.cameraRawFilter.enabled !== false) {
        const rawImg = ctx.getImageData(0, 0, outW, outH);
        const crFiltered = applyRawFilterToRgba(rawImg.data, outW, outH, layer.cameraRawFilter);
        ctx.putImageData(new ImageData(new Uint8ClampedArray(crFiltered), outW, outH), 0, 0);
    }

    // Appliquer le masque de fusion (luminance du maskCanvas = alpha résultant)
    if (layer.maskCanvas) {
        const imgData = ctx.getImageData(0, 0, outW, outH);
        const mData = maskRgbaAt(layer.maskCanvas, outW, outH);
        const d = imgData.data;
        for (let i = 0; i < outW * outH; i++) {
            const maskLum = mData[i * 4] / 255;
            d[i * 4 + 3] = Math.round(d[i * 4 + 3] * maskLum);
        }
        ctx.putImageData(imgData, 0, 0);
    }

    if (!includeEffects) return content;

    const fx = layer.effects || (layer.dropShadow ? createDefaultLayerEffects({ dropShadow: { enabled: true } }) : null);
    return applyLayerEffectsToCanvas(content, content, scaleLayerFx(fx, S), outW, outH, layer.fillOpacity ?? 1);
}

/**
 * Rend l'intégralité de la pile de calques sur un canevas composite haute précision :
 * - Groupes d'écrêtage fidèles au PSD (`clippingMask` avec les 27 modes de fusion `Overlay`, `Screen`, `Linear Dodge`, etc.
 *   appliqués à l'intérieur de la silhouette du calque de base AVANT ses styles `lrFX`),
 * - Opacité de Fond (`fillOpacity` / `Fond %`) distincte de l'Opacité globale,
 * - Calques de Réglage, Blend-If, Objets Dynamiques partagés (`smartPool`) & Mockups Displacement.
 */
/**
 * Le calque actif a-t-il au moins un pixel visible ? (estimation sur une vignette 64 × 64,
 * mise en cache par révision de pixels). Sert à expliquer pourquoi un mode de fusion ou
 * une opacité ne change rien.
 */
function isRasterLayerEmpty(layer) {
    if (!layer || layer.kind !== 'raster' || !layer.canvas || typeof document === 'undefined') return false;
    const rev = layer._pixelRev || 1;
    if (layer._emptyCheck && layer._emptyCheck.rev === rev && layer._emptyCheck.canvas === layer.canvas) return layer._emptyCheck.empty;
    let empty = false;
    try {
        const probe = document.createElement('canvas');
        probe.width = 64;
        probe.height = 64;
        const ctx = probe.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(layer.canvas, 0, 0, 64, 64);
        const data = ctx.getImageData(0, 0, 64, 64).data;
        empty = true;
        for (let i = 3; i < data.length; i += 4) {
            if (data[i] > 0) { empty = false; break; }
        }
    } catch {
        empty = false;
    }
    Object.defineProperty(layer, '_emptyCheck', { value: { rev, canvas: layer.canvas, empty }, writable: true, configurable: true, enumerable: false });
    return empty;
}

/** Explication sous la barre de fusion quand les réglages n'ont rien à fusionner. */
function renderBlendTargetHintHtml(studio, activeLayer) {
    const layers = studio.layers || [];
    const index = layers.indexOf(activeLayer);
    let msg = '';
    if (isRasterLayerEmpty(activeLayer)) {
        msg = 'Calque vide : peignez dessus, ou sélectionnez le calque qui contient l’image.';
    } else if (index === 0 && layers.length > 0) {
        msg = 'Calque du bas : rien en dessous avec quoi fusionner.';
    }
    if (!msg) return '';
    return `<p class="ps-blend-hint" data-blend-hint style="margin:4px 2px 2px;font-size:10.5px;line-height:1.35;color:var(--g-text-3,#8a8d96);">${escapeHtml(msg)}</p>`;
}

export function renderStudioCompositeToCanvas(studio, targetCanvas, { pixelScale = 1, useLayerCache = false } = {}) {
    const S = Math.max(0.02, Math.min(1, Number(pixelScale) || 1));
    if (S === 1 && canCompositeFastOnWebgl(studio)) {
        try {
            if (compositeStudioWithWebgl2(studio, targetCanvas)) {
                return targetCanvas;
            }
        } catch {
            // Repli CPU/Canvas2D automatique en cas de perte de contexte WebGL2
        }
    }

    const W = studio.width || 1440;
    const H = studio.height || 960;
    const w = Math.max(1, Math.round(W * S));
    const h = Math.max(1, Math.round(H * S));
    targetCanvas.width = w;
    targetCanvas.height = h;
    const ctx = targetCanvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    const layers = studio.layers || [];
    let idx = 0;
    // Cache des calques déjà rendus (affichage) : clé = identifiant du calque, empreinte vérifiée.
    let layerCache = null;
    if (useLayerCache) {
        if (!(studio.__layerCache instanceof Map)) studio.__layerCache = new Map();
        layerCache = studio.__layerCache;
        const live = new Set(layers.map((l) => l?.id));
        for (const key of layerCache.keys()) if (!live.has(key)) layerCache.delete(key);
    }

    while (idx < layers.length) {
        const layer = layers[idx];
        if (!layer || layer.visible === false) {
            // Si un calque de base est masqué, ses calques écrêtés le sont aussi !
            if (layer && !layer.clippingMask) {
                idx++;
                while (idx < layers.length && layers[idx]?.clippingMask) idx++;
                continue;
            }
            idx++;
            continue;
        }

        const op = clamp01(layer.opacity ?? 1);
        if (op <= 0 && !layer.clippingMask) {
            idx++;
            while (idx < layers.length && layers[idx]?.clippingMask) idx++;
            continue;
        }

        // Cas 1 : Calque de réglage non-écrêté au niveau racine
        if (layer.kind === 'adjustment') {
            const fillOp = clamp01(layer.fillOpacity ?? 1);
            const imgData = ctx.getImageData(0, 0, w, h);
            const d = imgData.data;
            const mData = layer.maskCanvas ? maskRgbaAt(layer.maskCanvas, w, h) : null;
            for (let p = 0; p < w * h; p++) {
                const pIdx = p * 4;
                if (d[pIdx + 3] === 0) continue;
                const mFactor = mData ? (mData[pIdx] / 255) : 1;
                const eff = op * fillOp * mFactor;
                if (eff <= 0) continue;
                const [ar, ag, ab] = applyAdjustmentToPixel(d[pIdx], d[pIdx + 1], d[pIdx + 2], layer.adjustment);
                d[pIdx] = clampByte(d[pIdx] * (1 - eff) + ar * eff);
                d[pIdx + 1] = clampByte(d[pIdx + 1] * (1 - eff) + ag * eff);
                d[pIdx + 2] = clampByte(d[pIdx + 2] * (1 - eff) + ab * eff);
            }
            ctx.putImageData(imgData, 0, 0);
            idx++;
            continue;
        }

        // Cas 2 : Calque de base (avec éventuelle pile d'enfants `clippingMask === true` juste au-dessus)
        const needUnderlying = Boolean(layer.displaceConfig?.enabled);

        // Collecter les enfants écrêtés consécutifs (`↳`)
        const clippedChildren = [];
        let nextIdx = idx + 1;
        while (nextIdx < layers.length && layers[nextIdx]?.clippingMask) {
            if (layers[nextIdx].visible !== false) {
                clippedChildren.push(layers[nextIdx]);
            }
            nextIdx++;
        }

        const bifActive = Boolean(layer.blendIf && ((layer.blendIf.thisBlack || 0) > 0 || (layer.blendIf.thisWhite ?? 255) < 255 || (layer.blendIf.underBlack || 0) > 0 || (layer.blendIf.underWhite ?? 255) < 255));
        const cacheable = Boolean(layerCache)
            && clippedChildren.length === 0
            && !needUnderlying
            && !bifActive
            && isExpensiveLayerRender(layer)
            && !(studio.__interacting && layer.id === studio.activeLayerId);
        const sig = cacheable ? layerRenderSignature(layer, S, studio) : null;
        const cached = sig ? layerCache.get(layer.id) : null;
        if (cached && cached.sig === sig) {
            compositeCanvasWith27BlendMode(ctx, cached.canvas, w, h, layer.blendMode || 'source-over', op);
            idx = nextIdx;
            continue;
        }

        const underlyingRgba = needUnderlying ? ctx.getImageData(0, 0, w, h).data : null;
        const baseInterior = rasterizeSingleStudioLayer(layer, W, H, {
            includeEffects: false,
            studio,
            underlyingCompositeRgba: underlyingRgba,
            pixelScale: S,
        });

        let groupCanvas;
        if (clippedChildren.length === 0) {
            const fx = layer.effects || (layer.dropShadow ? createDefaultLayerEffects({ dropShadow: { enabled: true } }) : null);
            groupCanvas = applyLayerEffectsToCanvas(baseInterior, baseInterior, scaleLayerFx(fx, S), w, h, layer.fillOpacity ?? 1);
            if (sig) layerCache.set(layer.id, { sig, canvas: groupCanvas });
        } else {
            // Groupe d'écrêtage : fusionner chaque enfant écrêté (Overlay, Screen, Linear Dodge, Réglage...)
            // dans l'intérieur du calque de base en conservant strictement la silhouette `baseInterior`, PUIS appliquer `fx` !
            const clipBuf = makeOffscreenCanvas(w, h);
            const cCtx = clipBuf.getContext('2d');
            const baseFill = clamp01(layer.fillOpacity ?? 1);
            if (baseFill > 0) {
                cCtx.save();
                cCtx.globalAlpha = baseFill;
                cCtx.drawImage(baseInterior, 0, 0);
                cCtx.restore();
            }

            const silAlphaData = baseInterior.getContext('2d').getImageData(0, 0, w, h).data;

            for (const child of clippedChildren) {
                const cOp = clamp01(child.opacity ?? 1) * clamp01(child.fillOpacity ?? 1);
                if (cOp <= 0) continue;

                if (child.kind === 'adjustment') {
                    const gImg = cCtx.getImageData(0, 0, w, h);
                    const gd = gImg.data;
                    const cmData = child.maskCanvas ? maskRgbaAt(child.maskCanvas, w, h) : null;
                    for (let p = 0; p < w * h; p++) {
                        const pIdx = p * 4;
                        if (silAlphaData[pIdx + 3] === 0 || gd[pIdx + 3] === 0) continue;
                        const mFactor = cmData ? (cmData[pIdx] / 255) : 1;
                        const eff = cOp * mFactor;
                        if (eff <= 0) continue;
                        const [ar, ag, ab] = applyAdjustmentToPixel(gd[pIdx], gd[pIdx + 1], gd[pIdx + 2], child.adjustment);
                        gd[pIdx] = clampByte(gd[pIdx] * (1 - eff) + ar * eff);
                        gd[pIdx + 1] = clampByte(gd[pIdx + 1] * (1 - eff) + ag * eff);
                        gd[pIdx + 2] = clampByte(gd[pIdx + 2] * (1 - eff) + ab * eff);
                    }
                    cCtx.putImageData(gImg, 0, 0);
                } else {
                    const childUnderlying = child.displaceConfig?.enabled ? cCtx.getImageData(0, 0, w, h).data : null;
                    const childCanvas = rasterizeSingleStudioLayer(child, W, H, {
                        includeEffects: true,
                        studio,
                        underlyingCompositeRgba: childUnderlying,
                        pixelScale: S,
                    });
                    compositeCanvasWith27BlendMode(cCtx, childCanvas, w, h, child.blendMode || 'source-over', cOp);
                    // Restreindre strictement la transparence résultante à la silhouette du calque de base
                    cCtx.save();
                    cCtx.globalCompositeOperation = 'destination-in';
                    cCtx.drawImage(baseInterior, 0, 0);
                    cCtx.restore();
                }
            }

            const fx = layer.effects || (layer.dropShadow ? createDefaultLayerEffects({ dropShadow: { enabled: true } }) : null);
            groupCanvas = applyLayerEffectsToCanvas(clipBuf, baseInterior, scaleLayerFx(fx, S), w, h, 1);
        }

        // Écrêtage de Fusion « Comparaison sur Gris »
        const bif = layer.blendIf;
        if (bif && ((bif.thisBlack || 0) > 0 || (bif.thisWhite ?? 255) < 255 || (bif.underBlack || 0) > 0 || (bif.underWhite ?? 255) < 255)) {
            const lCtx = groupCanvas.getContext('2d');
            const lImg = lCtx.getImageData(0, 0, w, h);
            const dImg = ctx.getImageData(0, 0, w, h);
            const ld = lImg.data;
            const dd = dImg.data;
            for (let p = 0; p < w * h; p++) {
                const pIdx = p * 4;
                if (ld[pIdx + 3] === 0) continue;
                const bw = computeBlendIfWeight(ld[pIdx], ld[pIdx + 1], ld[pIdx + 2], dd[pIdx], dd[pIdx + 1], dd[pIdx + 2], bif);
                ld[pIdx + 3] = clampByte(ld[pIdx + 3] * bw);
            }
            lCtx.putImageData(lImg, 0, 0);
        }

        compositeCanvasWith27BlendMode(ctx, groupCanvas, w, h, layer.blendMode || 'source-over', op);
        idx = nextIdx;
    }

    // Panneau Couches (RGB / Alpha) & Encres Tons Directs Pantone/Spot Overprint
    const chVis = studio.channelVisibility;
    const spots = studio.spotChannels;
    if (
        (chVis && (chVis.r === false || chVis.g === false || chVis.b === false || chVis.a === false))
        || (Array.isArray(spots) && spots.some((s) => s && s.visible !== false))
    ) {
        const visibleChannels = [];
        if (!chVis || chVis.r !== false) visibleChannels.push('R');
        if (!chVis || chVis.g !== false) visibleChannels.push('G');
        if (!chVis || chVis.b !== false) visibleChannels.push('B');
        if (!chVis || chVis.a !== false) visibleChannels.push('A');
        const curImg = ctx.getImageData(0, 0, w, h);
        const post = compositeWithChannelVisibilityAndSpots(curImg.data, w, h, {
            visibleChannels,
            spotChannels: spots || [],
        });
        ctx.putImageData(new ImageData(new Uint8ClampedArray(post), w, h), 0, 0);
    }

    // v2.0 : Pipeline Haute Précision 16-bit (`Uint16Array`) & 32-bit Float (`Float32Array`) + Modes Couleur (`RGB`, `CMYK`, `Lab`, `Grayscale`)
    if (
        (studio.bitDepth === 16 || studio.bitDepth === 32)
        || (studio.colorMode && studio.colorMode !== 'rgb')
    ) {
        const curImg = ctx.getImageData(0, 0, w, h);
        const hiRes = compositeHighBitStudioDocument({
            width: w,
            height: h,
            bitDepth: studio.bitDepth || 8,
            colorMode: studio.colorMode || 'rgb',
            iccIntent: studio.iccIntent || 'perceptual',
            layers: [{
                width: w,
                height: h,
                visible: true,
                opacity: 1,
                blendMode: 'normal',
                rgba: new Uint8Array(curImg.data.buffer),
            }],
        });
        studio._lastComposite16 = hiRes.rgba16;
        studio._lastComposite32 = hiRes.rgba32;
        ctx.putImageData(new ImageData(hiRes.rgba8, w, h), 0, 0);
    }

    return targetCanvas;
}

/**
 * Exporte le document courant en archive multi-calques OpenRaster `.ORA` (compatible GIMP, Krita, MyPaint, Affinity).
 */
export function exportStudioToOraBytes(studio) {
    const w = studio.width || 1440;
    const h = studio.height || 960;
    const compCanvas = makeOffscreenCanvas(w, h);
    renderStudioCompositeToCanvas(studio, compCanvas);
    const compositeRgba = new Uint8Array(compCanvas.getContext('2d').getImageData(0, 0, w, h).data);

    const oraLayers = studio.layers.map((layer) => {
        const lc = layer.kind === 'adjustment'
            ? makeOffscreenCanvas(w, h)
            : rasterizeSingleStudioLayer(layer, w, h, { includeEffects: true, studio });
        const rgba = new Uint8Array(lc.getContext('2d').getImageData(0, 0, w, h).data);
        return {
            name: layer.name || 'Calque',
            x: 0,
            y: 0,
            width: w,
            height: h,
            opacity: layer.opacity ?? 1,
            visible: layer.visible !== false,
            blendMode: layer.blendMode || 'source-over',
            rgba,
        };
    });

    return encodeOpenRasterOra({ width: w, height: h, layers: oraLayers, compositeRgba });
}

/**
 * Exporte le composite courant en format scientifique / HDR 32-bit float (`.hdr`, `.exr`, `.fits`).
 */
export function exportStudioScientificBytes(studio, format = 'hdr') {
    const w = studio.width || 1440;
    const h = studio.height || 960;
    const compCanvas = makeOffscreenCanvas(w, h);
    renderStudioCompositeToCanvas(studio, compCanvas);
    const rgba = new Uint8Array(compCanvas.getContext('2d').getImageData(0, 0, w, h).data);
    const fmt = String(format || 'hdr').toLowerCase();
    if (fmt === 'exr') return encodeOpenExrScanlineFloat(rgba, w, h);
    if (fmt === 'fits' || fmt === 'fit') return encodeFitsImage(rgba, w, h, { object: studio.docName || 'Kaona Studio' });
    return encodeRadianceHdrRgbe(rgba, w, h);
}

/**
 * Construit le bundle multi-pistes `.PNG + JSON` prêt pour `Kaona Create` Timeline.
 */
export function buildStudioKaonaCreateBundle(studio) {
    const w = studio.width || 1440;
    const h = studio.height || 960;
    const exportLayers = studio.layers
        .filter((l) => l && l.kind !== 'adjustment')
        .map((layer) => {
            const lc = rasterizeSingleStudioLayer(layer, w, h, { includeEffects: true, studio });
            const rgba = new Uint8Array(lc.getContext('2d').getImageData(0, 0, w, h).data);
            return {
                id: layer.id,
                name: layer.name,
                width: w,
                height: h,
                x: 0,
                y: 0,
                opacity: layer.opacity ?? 1,
                visible: layer.visible !== false,
                blendMode: layer.blendMode || 'source-over',
                rgba,
            };
        });
    return buildKaonaCreateBundlePayload({
        projectName: studio.docName || 'Kaona_Studio_Project',
        width: w,
        height: h,
        fps: Math.max(12, studio.timelineFps || 24),
        durationSec: 6,
        layers: exportLayers,
    });
}

/**
 * Exporte le document courant de l'Atelier Calques en fichier binaire .PSD ou .PSB (64-bit)
 * avec tous ses calques, masques de fusion (canal -2), calques de réglage (`brit`/`levl`/`nvrt`),
 * effets (`lrFX`), Opacité de Fond (`iOpa`), Blend-If, Objets Dynamiques (`lnk2`/`SoLd`),
 * Filtres Dynamiques (`FMsk`/`smartFilters`) et Compositions (`layerComps`).
 */
export function exportStudioToPsdBytes(studio, { psb = undefined } = {}) {
    const w = studio.width || 1440;
    const h = studio.height || 960;
    const usePsb = psb !== undefined
        ? Boolean(psb)
        : (/\.psb$/i.test(studio.docName || '') || studio.sourceFormat === 'psb' || w > 30000 || h > 30000);

    const compCanvas = makeOffscreenCanvas(w, h);
    let compositeRgba;
    if (compCanvas) {
        renderStudioCompositeToCanvas(studio, compCanvas);
        compositeRgba = new Uint8Array(compCanvas.getContext('2d').getImageData(0, 0, w, h).data);
    } else {
        compositeRgba = compositeLayersCpu({ width: w, height: h, layers: studio.layers || [], smartPool: studio.smartPool });
    }

    const psdLayers = [];
    const referencedSmartIds = new Set();
    for (const layer of studio.layers) {
        let rgba;
        if (layer.kind === 'adjustment') {
            rgba = new Uint8Array(w * h * 4);
        } else {
            const lc = compCanvas ? rasterizeSingleStudioLayer(layer, w, h, { includeEffects: false, studio }) : null;
            if (lc) {
                rgba = new Uint8Array(lc.getContext('2d').getImageData(0, 0, w, h).data);
            } else if (layer.rgba && layer.rgba.length === w * h * 4) {
                rgba = new Uint8Array(layer.rgba);
            } else {
                rgba = new Uint8Array(w * h * 4);
            }
        }

        let maskAlpha = null;
        if (layer.maskCanvas) {
            const mData = layer.maskCanvas.getContext('2d').getImageData(0, 0, w, h).data;
            maskAlpha = new Uint8Array(w * h);
            for (let i = 0; i < w * h; i++) {
                maskAlpha[i] = mData[i * 4];
            }
        } else if (layer.maskAlpha && layer.maskAlpha.length === w * h) {
            maskAlpha = new Uint8Array(layer.maskAlpha);
        }

        if (layer.smartObject && layer.smartResourceId) {
            referencedSmartIds.add(layer.smartResourceId);
        }

        psdLayers.push({
            name: layer.name,
            kind: layer.kind || 'raster',
            x: 0,
            y: 0,
            width: w,
            height: h,
            opacity: layer.opacity ?? 1,
            fillOpacity: layer.fillOpacity ?? 1,
            visible: layer.visible !== false,
            clippingMask: Boolean(layer.clippingMask),
            blendMode: layer.blendMode || 'source-over',
            rgba,
            maskAlpha,
            effects: layer.effects || (layer.dropShadow ? createDefaultLayerEffects({ dropShadow: { enabled: true } }) : null),
            adjustment: layer.adjustment || null,
            textData: layer.textData || null,
            shapeData: layer.shapeData || null,
            patternData: layer.patternData || null,
            scale: layer.scale ?? 1,
            rotation: layer.rotation ?? 0,
            blendIf: layer.blendIf || null,
            smartObject: Boolean(layer.smartObject),
            smartResourceId: layer.smartResourceId || null,
            smartDevelop: layer.smartDevelop || null,
            smartFilters: Array.isArray(layer.smartFilters) ? layer.smartFilters : [],
            cameraRawFilter: layer.cameraRawFilter || null,
            displaceConfig: layer.displaceConfig || null,
            liveShader: layer.liveShader || null,
        });
    }

    const smartResources = [];
    if (studio.smartPool && typeof studio.smartPool.get === 'function') {
        for (const rid of referencedSmartIds) {
            const entry = studio.smartPool.get(rid);
            if (entry && entry.rgba && entry.width > 0 && entry.height > 0) {
                smartResources.push({
                    id: entry.id || rid,
                    name: entry.name || 'SmartObject.psb',
                    width: entry.width,
                    height: entry.height,
                    rgba: entry.rgba,
                });
            }
        }
    }

    return encodePsdDocument({
        width: w,
        height: h,
        psb: usePsb,
        bitDepth: studio.bitDepth === 16 ? 16 : 8,
        compositeRgba,
        compositeRgba16: studio.bitDepth === 16 ? studio._lastComposite16 : null,
        layers: psdLayers,
        layerComps: studio.layerComps || [],
        artboardLayout: studio.artboardLayout || 'single',
        smartResources,
    });
}

/**
 * Exporte le document Studio courant en fichier `.TIFF` Multi-Calques (8-bit ou 16-bit, Tag `37724` `ImageSourceData`)
 * lisible à plat dans tout visualiseur système et rééditable calque par calque dans Kaona Darkroom.
 */
export function exportStudioToMultiLayerTiffBytes(studio) {
    const w = studio.width || 1440;
    const h = studio.height || 960;
    const compCanvas = makeOffscreenCanvas(w, h);
    let compositeRgba;
    if (compCanvas) {
        renderStudioCompositeToCanvas(studio, compCanvas);
        compositeRgba = new Uint8Array(compCanvas.getContext('2d').getImageData(0, 0, w, h).data);
    } else {
        compositeRgba = compositeLayersCpu({ width: w, height: h, layers: studio.layers || [], smartPool: studio.smartPool });
    }
    const psdBytes = exportStudioToPsdBytes(studio, { psb: false });
    return encodeMultiLayerTiffBytes({
        width: w,
        height: h,
        bitsPerSample: studio.bitDepth === 16 ? 16 : 8,
        compositeRgba,
        compositeRgba16: studio.bitDepth === 16 ? studio._lastComposite16 : null,
        psdBytes,
    });
}

/**
 * Exporte le document Studio courant en fichier TIFF 16-bit non-compressé (`Uint16Array 0..65535`).
 */
export function exportStudioToTiff16Bytes(studio) {
    const w = studio.width || 1440;
    const h = studio.height || 960;
    const compCanvas = makeOffscreenCanvas(w, h);
    const prevDepth = studio.bitDepth;
    if ((studio.bitDepth || 8) < 16) studio.bitDepth = 16;
    renderStudioCompositeToCanvas(studio, compCanvas);
    studio.bitDepth = prevDepth;
    const rgba16 = studio._lastComposite16 || (() => {
        const d = compCanvas.getContext('2d').getImageData(0, 0, w, h).data;
        const u16 = new Uint16Array(d.length);
        for (let i = 0; i < d.length; i++) u16[i] = d[i] * 257;
        return u16;
    })();
    return encodeRgba16ToTiffBytes(rgba16, w, h);
}

/**
 * Exporte le document Studio courant en fichier OpenEXR 32-bit / Half-Float IEEE-754 (`.exr`).
 */
export function exportStudioToExr32Bytes(studio) {
    const w = studio.width || 1440;
    const h = studio.height || 960;
    const compCanvas = makeOffscreenCanvas(w, h);
    const prevDepth = studio.bitDepth;
    studio.bitDepth = 32;
    renderStudioCompositeToCanvas(studio, compCanvas);
    studio.bitDepth = prevDepth;
    const rgba32 = studio._lastComposite32 || (() => {
        const d = compCanvas.getContext('2d').getImageData(0, 0, w, h).data;
        const f32 = new Float32Array(d.length);
        for (let i = 0; i < d.length; i++) f32[i] = d[i] / 255;
        return f32;
    })();
    return encodeOpenExrHalfBytes(rgba32, w, h);
}

/**
 * Exporte le document Studio courant en fichier `.PDF` 1.4 Vectoriel Hybride (courbes Bézier + textes sélectionnables + fond).
 */
export function exportStudioToVectorPdfDocumentBytes(studio) {
    const w = studio.width || 1440;
    const h = studio.height || 960;
    // Rendre uniquement les calques non-vectoriels en fond raster pour que les textes/SVG restent 100% vectoriels au-dessus !
    const bgCanvas = makeOffscreenCanvas(w, h);
    const bgStudio = {
        ...studio,
        layers: (studio.layers || []).filter((l) => !(l.kind === 'text' || (l.kind === 'shape' && l.shapeData?.commands?.length))),
    };
    renderStudioCompositeToCanvas(bgStudio, bgCanvas);
    const compositeRgba = new Uint8Array(bgCanvas.getContext('2d').getImageData(0, 0, w, h).data);
    return exportStudioToVectorPdfBytes({
        width: w,
        height: h,
        layers: studio.layers || [],
        compositeRgba,
    });
}

/**
 * Importe un fichier `.SVG` dans le document Studio actif en créant de vrais calques vectoriels / textes éditables.
 */
export function importSvgIntoStudioLayers(studio, svgText, fileName = 'Import.svg') {
    const parsed = parseSvgToVectorLayers(svgText, studio.width || 1440, studio.height || 960);
    const created = [];
    for (const raw of parsed.layers) {
        const lyr = createStudioLayer({
            name: raw.name || `SVG · ${fileName}`,
            kind: raw.kind || 'shape',
            width: studio.width || 1440,
            height: studio.height || 960,
            x: raw.x || 0,
            y: raw.y || 0,
            opacity: raw.opacity ?? 1,
            visible: raw.visible !== false,
            textData: raw.textData || null,
            shapeData: raw.shapeData || null,
        });
        studio.layers.push(lyr);
        created.push(lyr);
    }
    if (created.length > 0) {
        studio.activeLayerId = created[created.length - 1].id;
        snapshotStudioHistory(studio, `Import SVG vectoriel « ${fileName} » (${created.length} calques)`);
    }
    return created;
}

/**
 * Démarre la Transformation Libre interactive `Ctrl+T` sur le calque actif.
 */
export function startStudioFreeTransform(studio) {
    const lyr = studio.layers.find((l) => l.id === studio.activeLayerId) || studio.layers[studio.layers.length - 1];
    if (!lyr || lyr.kind === 'adjustment') return null;
    const baseW = lyr.canvas ? lyr.canvas.width : (lyr.shapeData?.rectW || Math.round(studio.width * 0.45));
    const baseH = lyr.canvas ? lyr.canvas.height : (lyr.shapeData?.rectH || Math.round(studio.height * 0.35));
    const sc = lyr.scale || 1;
    const w = Math.max(24, Math.round(baseW * sc));
    const h = Math.max(24, Math.round(baseH * sc));
    const x = lyr.kind === 'text' ? Math.round((lyr.x ?? studio.width * 0.5) - w * 0.5) : Math.round(lyr.x || 0);
    const y = lyr.kind === 'text' ? Math.round((lyr.y ?? studio.height * 0.5) - h * 0.5) : Math.round(lyr.y || 0);
    const box = {
        x,
        y,
        width: w,
        height: h,
        rotation: Number(lyr.rotation || 0),
        pivotX: x + w * 0.5,
        pivotY: y + h * 0.5,
        flipX: false,
        flipY: false,
        perspectiveActive: false,
        corners: [
            { x, y },
            { x: x + w, y },
            { x: x + w, y: y + h },
            { x, y: y + h },
        ],
    };
    studio.freeTransform = {
        layerId: lyr.id,
        origWidth: w,
        origHeight: h,
        box,
    };
    return studio.freeTransform;
}

export function commitStudioFreeTransform(studio) {
    const ft = studio.freeTransform;
    if (!ft) return false;
    const lyr = studio.layers.find((l) => l.id === ft.layerId);
    studio.freeTransform = null;
    if (!lyr) return false;

    const b = ft.box;
    if (lyr.canvas && (b.perspectiveActive || Math.abs(b.width / Math.max(1, ft.origWidth) - b.height / Math.max(1, ft.origHeight)) > 0.015 || b.flipX || b.flipY)) {
        const srcCtx = lyr.canvas.getContext('2d');
        const srcImg = srcCtx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
        const baked = bakeFreeTransformRgba(srcImg.data, lyr.canvas.width, lyr.canvas.height, b);
        const dstCanvas = makeOffscreenCanvas(baked.width, baked.height);
        dstCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(baked.rgba), baked.width, baked.height), 0, 0);
        lyr.canvas = dstCanvas;
        lyr.width = baked.width;
        lyr.height = baked.height;
        lyr.x = baked.x;
        lyr.y = baked.y;
        lyr.scale = 1;
        lyr.rotation = b.rotation || 0;
    } else if (lyr.kind === 'text' && lyr.textData) {
        const ratio = Math.max(0.15, b.height / Math.max(1, ft.origHeight));
        lyr.textData.fontSize = Math.max(8, Math.round((lyr.textData.fontSize || 56) * ratio));
        lyr.x = Math.round(b.x + b.width * 0.5);
        lyr.y = Math.round(b.y + b.height * 0.5);
        lyr.rotation = b.rotation || 0;
    } else if (lyr.kind === 'shape' && lyr.shapeData) {
        lyr.x = Math.round(b.x);
        lyr.y = Math.round(b.y);
        lyr.shapeData.rectW = Math.max(8, Math.round(b.width));
        lyr.shapeData.rectH = Math.max(8, Math.round(b.height));
        lyr.rotation = b.rotation || 0;
    } else {
        const ratio = Math.max(0.08, b.width / Math.max(1, ft.origWidth));
        lyr.x = Math.round(b.x);
        lyr.y = Math.round(b.y);
        lyr.scale = Math.round((lyr.scale || 1) * ratio * 1000) / 1000;
        lyr.rotation = b.rotation || 0;
    }
    if (studio.actionRecorder?.recording) {
        studio.actionRecorder.recordStep('freeTransform', {
            x: lyr.x,
            y: lyr.y,
            scale: lyr.scale,
            rotation: lyr.rotation,
        });
    }
    snapshotStudioHistory(studio, `Transformation Libre Ctrl+T « ${lyr.name} »`);
    return true;
}

export function cancelStudioFreeTransform(studio) {
    if (!studio.freeTransform) return false;
    studio.freeTransform = null;
    return true;
}

/**
 * Compositions de Calques (Layer Comps) :
 * Capture l'état de visibilité, d'opacité, de mode de fusion et de position de tous les calques
 * dans une variante nommée enregistrée directement dans le fichier .PSD.
 */
export function captureStudioLayerComp(studio, customName = '') {
    if (!studio) return null;
    if (!Array.isArray(studio.layerComps)) studio.layerComps = [];
    const comp = {
        id: `comp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: customName.trim() || `Variante ${studio.layerComps.length + 1}`,
        createdAt: Date.now(),
        states: studio.layers.map((l, idx) => ({
            idx,
            id: l.id,
            name: l.name,
            visible: l.visible !== false,
            opacity: l.opacity ?? 1,
            blendMode: l.blendMode || 'source-over',
            x: l.x || 0,
            y: l.y || 0,
            scale: l.scale ?? 1,
            rotation: l.rotation ?? 0,
        })),
    };
    studio.layerComps.push(comp);
    studio.activeCompId = comp.id;
    return comp;
}

export function applyStudioLayerComp(studio, compId) {
    if (!studio || !Array.isArray(studio.layerComps)) return false;
    const comp = studio.layerComps.find((c) => c.id === compId);
    if (!comp || !Array.isArray(comp.states)) return false;
    comp.states.forEach((st, i) => {
        const target = studio.layers.find((l) => l.id === st.id || l.name === st.name) || studio.layers[i];
        if (!target) return;
        target.visible = st.visible !== false;
        target.opacity = st.opacity ?? 1;
        target.blendMode = st.blendMode || 'source-over';
        target.x = st.x ?? 0;
        target.y = st.y ?? 0;
        target.scale = st.scale ?? 1;
        target.rotation = st.rotation ?? 0;
    });
    studio.activeCompId = comp.id;
    return true;
}

/**
 * Enregistreur d'Actions & Macros (.ATN) :
 * Exécute des séquences multi-étapes d'étalonnage et de retouche en 1 clic.
 */
export const STUDIO_BUILTIN_MACROS = [
    {
        id: 'cinema-gold-grade',
        label: '🎬 Action : Virage Cinéma Or + Passe-Haut + Grain',
        stepsCount: 3,
    },
    {
        id: 'magazine-cover-pro',
        label: '📰 Action : Niveaux Pro + Filet Galerie + Vignette',
        stepsCount: 3,
    },
    {
        id: 'infrared-false-color',
        label: '🌸 Action : Infrarouge fausses couleurs + Halation 800T',
        stepsCount: 2,
    },
];

export function runStudioMacroAction(studio, macroId = 'cinema-gold-grade') {
    if (!studio) return false;
    const w = studio.width || 1440;
    const h = studio.height || 960;

    if (macroId === 'cinema-gold-grade') {
        const gradeLyr = createStudioLayer({
            name: '[Action] Virage Cinéma Or & Obsidienne',
            kind: 'adjustment',
            width: w,
            height: h,
            opacity: 0.42,
            adjustment: {
                adjustmentType: 'gradient-map',
                shadowColor: '#0a0e1a',
                highlightColor: '#dfd57c',
                blendStrength: 80,
            },
        });
        const selLyr = createStudioLayer({
            name: '[Action] Correction Sélective Tetons & Cyans',
            kind: 'adjustment',
            width: w,
            height: h,
            opacity: 0.75,
            adjustment: {
                adjustmentType: 'selective-color',
                redsCyan: -18,
                redsMagenta: 8,
                redsYellow: 22,
                cyansCyan: 28,
                neutralsBlack: 6,
            },
        });
        studio.layers.push(gradeLyr, selLyr);
        studio.activeLayerId = selLyr.id;
        if (typeof document !== 'undefined') {
            snapshotStudioHistory(studio, 'Action Macro : Virage Cinéma Or');
        }
        return true;
    }

    if (macroId === 'magazine-cover-pro') {
        const lvlLyr = createStudioLayer({
            name: '[Action] Niveaux & Contraste Éditorial',
            kind: 'adjustment',
            width: w,
            height: h,
            adjustment: {
                adjustmentType: 'levels-curves',
                inBlack: 12,
                inWhite: 245,
                gamma: 1.06,
            },
        });
        const frameLyr = createStudioLayer({
            name: '[Action] Filet Galerie Fine-Art',
            kind: 'shape',
            width: w,
            height: h,
            shapeData: {
                shapeType: 'gallery-frame',
                fillColor: '#dfd57c',
                fillOpacity: 0,
                strokeColor: '#dfd57c',
                strokeWidth: 4,
                rectW: Math.round(w * 0.9),
                rectH: Math.round(h * 0.9),
            },
        });
        studio.layers.push(lvlLyr, frameLyr);
        studio.activeLayerId = frameLyr.id;
        if (typeof document !== 'undefined') {
            snapshotStudioHistory(studio, 'Action Macro : Couverture Magazine Pro');
        }
        return true;
    }

    if (macroId === 'infrared-false-color') {
        const irLyr = createStudioLayer({
            name: '[Action] Mélangeur Infrarouge fausses couleurs',
            kind: 'adjustment',
            width: w,
            height: h,
            adjustment: {
                adjustmentType: 'channel-mixer',
                redInRed: 15,
                greenInRed: 135,
                blueInRed: 0,
                blueInBlue: 115,
                monochrome: false,
            },
        });
        const phflLyr = createStudioLayer({
            name: '[Action] Filtre Optique Chaud 85B',
            kind: 'adjustment',
            width: w,
            height: h,
            opacity: 0.55,
            adjustment: {
                adjustmentType: 'photo-filter',
                filterColor: '#ec8a00',
                density: 32,
                preserveLuminosity: true,
            },
        });
        studio.layers.push(irLyr, phflLyr);
        studio.activeLayerId = phflLyr.id;
        if (typeof document !== 'undefined') {
            snapshotStudioHistory(studio, 'Action Macro : Infrarouge fausses couleurs');
        }
        return true;
    }

    return false;
}

/**
 * Crée une paire mathématiquement sans perte de calques Séparation de Fréquences (Appliquer l'image · Lumière linéaire) :
 * - `lowLayer` : « 🧬 BF · Couleur & Teint » (Flou Gaussien)
 * - `highLayer` : « 🧬 HF · Détails & Pores » (`linear-light`, `HF = round((orig - low + 255) / 2)`)
 */
export function createFrequencySeparationLayers(studio, blurRadius = 5) {
    if (!studio || !Array.isArray(studio.layers)) return null;
    const baseLayer = studio.layers.find((l) => l.id === studio.activeLayerId && (l.canvas || l.rgba))
        || studio.layers.find((l) => l.kind === 'raster' && (l.canvas || l.rgba));
    if (!baseLayer) return null;

    const w = Math.max(1, Math.round(studio.width || baseLayer.width || 64));
    const h = Math.max(1, Math.round(studio.height || baseLayer.height || 64));

    let origRgba;
    if (baseLayer.canvas && typeof baseLayer.canvas.getContext === 'function') {
        origRgba = new Uint8Array(baseLayer.canvas.getContext('2d').getImageData(0, 0, w, h).data);
    } else if (baseLayer.rgba && baseLayer.rgba.length >= w * h * 4) {
        origRgba = new Uint8Array(baseLayer.rgba.subarray(0, w * h * 4));
    } else {
        return null;
    }

    const lowRgba = new Uint8Array(origRgba);
    applyGaussianBlurFilter(lowRgba, w, h, blurRadius);

    const highRgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        highRgba[idx] = clampByte(Math.round((origRgba[idx] - lowRgba[idx] + 255) * 0.5));
        highRgba[idx + 1] = clampByte(Math.round((origRgba[idx + 1] - lowRgba[idx + 1] + 255) * 0.5));
        highRgba[idx + 2] = clampByte(Math.round((origRgba[idx + 2] - lowRgba[idx + 2] + 255) * 0.5));
        highRgba[idx + 3] = origRgba[idx + 3];
    }

    let lowCanvas = null;
    let highCanvas = null;
    if (typeof document !== 'undefined') {
        lowCanvas = makeOffscreenCanvas(w, h);
        lowCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(lowRgba), w, h), 0, 0);
        highCanvas = makeOffscreenCanvas(w, h);
        highCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(highRgba), w, h), 0, 0);
    }

    const lowLayer = createStudioLayer({
        name: '🧬 BF · Couleur & Teint',
        kind: 'raster',
        width: w,
        height: h,
        canvas: lowCanvas,
        rgba: lowRgba,
        blendMode: 'source-over',
    });
    lowLayer.rgba = lowRgba;

    const highLayer = createStudioLayer({
        name: '🧬 HF · Détails & Pores',
        kind: 'raster',
        width: w,
        height: h,
        canvas: highCanvas,
        rgba: highRgba,
        blendMode: 'linear-light',
        opacity: 1,
    });
    highLayer.rgba = highRgba;

    studio.layers.push(lowLayer, highLayer);
    studio.activeLayerId = lowLayer.id;
    return { lowLayer, highLayer };
}

/**
 * Séparation de Fréquences 1-Clic (retouche portrait) :
 * Décompose le calque actif sans perte en :
 * 1. « 🧬 BF · Couleur & Teint » (Flou Gaussien doux)
 * 2. « ◐ Dodge & Burn 50% (Peindre en Blanc/Noir) » (Soft Light)
 * 3. « 🧬 HF · Détails & Pores » (Lumière Linéaire `linear-light` sans halo)
 */
export function applyFrequencySeparationWorkflow(studio, blurRadius = 5) {
    const pair = createFrequencySeparationLayers(studio, blurRadius);
    if (!pair) return false;
    const { lowLayer, highLayer } = pair;
    const w = studio.width || lowLayer.width;
    const h = studio.height || lowLayer.height;

    let dbCanvas = null;
    const dbRgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
        dbRgba[i * 4] = 128;
        dbRgba[i * 4 + 1] = 128;
        dbRgba[i * 4 + 2] = 128;
        dbRgba[i * 4 + 3] = 255;
    }
    if (typeof document !== 'undefined') {
        dbCanvas = makeOffscreenCanvas(w, h);
        const dbCtx = dbCanvas.getContext('2d');
        dbCtx.fillStyle = '#808080';
        dbCtx.fillRect(0, 0, w, h);
    }

    const dbLayer = createStudioLayer({
        name: '◐ Dodge & Burn 50% (Peindre en Blanc/Noir)',
        kind: 'raster',
        width: w,
        height: h,
        canvas: dbCanvas,
        rgba: dbRgba,
        blendMode: 'soft-light',
        opacity: 0.75,
    });
    dbLayer.rgba = dbRgba;

    // Insérer le calque Dodge & Burn entre BF et HF
    const hfIdx = studio.layers.indexOf(highLayer);
    if (hfIdx >= 0) {
        studio.layers.splice(hfIdx, 0, dbLayer);
    } else {
        studio.layers.push(dbLayer);
    }
    studio.activeLayerId = lowLayer.id;
    snapshotStudioHistory(studio, 'Séparation de Fréquences Pro (Linear Light)');
    return true;
}

/**
 * Mise à l'Échelle Basée sur le Contenu (Content-Aware Scale · Seam Carving dynamique Avidan & Shamir) :
 * Redimensionne horizontalement l'image en supprimant (ou dupliquant) les coutures verticales de moindre énergie
 * tout en protégeant les contours saillants et les tons chairs des portraits.
 */
export function applyContentAwareScaleRgba(rgba, width, height, horizontalRatio = 0.85) {
    const w0 = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    const ratio = Math.max(0.45, Math.min(1.45, Number(horizontalRatio) || 0.85));
    const targetW = Math.max(2, Math.round(w0 * ratio));
    let curW = w0;
    let cur = new Uint8Array(rgba.subarray(0, w0 * h * 4));
    let seamsRemoved = 0;

    const computeVerticalSeam = (buf, w) => {
        const energy = new Float32Array(w * h);
        for (let y = 0; y < h; y++) {
            const ym = Math.max(0, y - 1);
            const yp = Math.min(h - 1, y + 1);
            for (let x = 0; x < w; x++) {
                const xm = Math.max(0, x - 1);
                const xp = Math.min(w - 1, x + 1);
                const iL = (y * w + xm) * 4;
                const iR = (y * w + xp) * 4;
                const iU = (ym * w + x) * 4;
                const iD = (yp * w + x) * 4;
                const iC = (y * w + x) * 4;

                const gx = Math.abs(buf[iR] - buf[iL]) + Math.abs(buf[iR + 1] - buf[iL + 1]) + Math.abs(buf[iR + 2] - buf[iL + 2]);
                const gy = Math.abs(buf[iD] - buf[iU]) + Math.abs(buf[iD + 1] - buf[iU + 1]) + Math.abs(buf[iD + 2] - buf[iU + 2]);

                // Protection automatique des tons chairs (visages & silhouettes)
                const r = buf[iC];
                const g = buf[iC + 1];
                const b = buf[iC + 2];
                const isSkin = r > 85 && g > 40 && b > 20 && r > g && g > b && (r - g) > 12 && (r - b) < 130;
                energy[y * w + x] = gx + gy + (isSkin ? 420 : 0);
            }
        }

        const dp = new Float32Array(w * h);
        const backtrack = new Int16Array(w * h);
        for (let x = 0; x < w; x++) dp[x] = energy[x];

        for (let y = 1; y < h; y++) {
            const prevRow = (y - 1) * w;
            const row = y * w;
            for (let x = 0; x < w; x++) {
                let bestX = x;
                let bestVal = dp[prevRow + x];
                if (x > 0 && dp[prevRow + x - 1] < bestVal) {
                    bestVal = dp[prevRow + x - 1];
                    bestX = x - 1;
                }
                if (x + 1 < w && dp[prevRow + x + 1] < bestVal) {
                    bestVal = dp[prevRow + x + 1];
                    bestX = x + 1;
                }
                dp[row + x] = energy[row + x] + bestVal;
                backtrack[row + x] = bestX;
            }
        }

        const seam = new Int32Array(h);
        let minX = 0;
        let minVal = dp[(h - 1) * w];
        for (let x = 1; x < w; x++) {
            const v = dp[(h - 1) * w + x];
            if (v < minVal) {
                minVal = v;
                minX = x;
            }
        }
        seam[h - 1] = minX;
        for (let y = h - 1; y > 0; y--) {
            seam[y - 1] = backtrack[y * w + seam[y]];
        }
        return seam;
    };

    while (curW > targetW) {
        const seam = computeVerticalSeam(cur, curW);
        const nextW = curW - 1;
        const next = new Uint8Array(nextW * h * 4);
        for (let y = 0; y < h; y++) {
            const sx = seam[y];
            const srcRow = y * curW * 4;
            const dstRow = y * nextW * 4;
            if (sx > 0) {
                next.set(cur.subarray(srcRow, srcRow + sx * 4), dstRow);
            }
            if (sx < curW - 1) {
                next.set(cur.subarray(srcRow + (sx + 1) * 4, srcRow + curW * 4), dstRow + sx * 4);
            }
        }
        cur = next;
        curW = nextW;
        seamsRemoved++;
    }

    while (curW < targetW) {
        const seam = computeVerticalSeam(cur, curW);
        const nextW = curW + 1;
        const next = new Uint8Array(nextW * h * 4);
        for (let y = 0; y < h; y++) {
            const sx = seam[y];
            const srcRow = y * curW * 4;
            const dstRow = y * nextW * 4;
            next.set(cur.subarray(srcRow, srcRow + (sx + 1) * 4), dstRow);
            const pIdx = srcRow + sx * 4;
            const rIdx = srcRow + Math.min(curW - 1, sx + 1) * 4;
            const insIdx = dstRow + (sx + 1) * 4;
            next[insIdx] = Math.round((cur[pIdx] + cur[rIdx]) * 0.5);
            next[insIdx + 1] = Math.round((cur[pIdx + 1] + cur[rIdx + 1]) * 0.5);
            next[insIdx + 2] = Math.round((cur[pIdx + 2] + cur[rIdx + 2]) * 0.5);
            next[insIdx + 3] = Math.round((cur[pIdx + 3] + cur[rIdx + 3]) * 0.5);
            if (sx < curW - 1) {
                next.set(cur.subarray(srcRow + (sx + 1) * 4, srcRow + curW * 4), dstRow + (sx + 2) * 4);
            }
        }
        cur = next;
        curW = nextW;
        seamsRemoved--;
    }

    return { rgba: cur, width: curW, height: h, seamsRemoved: Math.abs(seamsRemoved) };
}

/**
 * Générateur de Carte de Normales 3D PBR (depuis la luminance) :
 * Convertit le champ de hauteur de luminance via opérateur de Sobel 3×3 en normales tangentes RGB
 * où une surface plane correspond à `[128, 128, 255, 255]`.
 */
export function generateNormalMapFromRgba(rgba, width, height, strength = 2.5) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const out = new Uint8Array(w * h * 4);
    if (!rgba || rgba.length < w * h * 4) return out;

    const lum = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        lum[i] = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
    }

    const s = Math.max(0.1, Math.min(12, Number(strength) || 2.5));
    const sample = (x, y) => {
        const cx = Math.max(0, Math.min(w - 1, x));
        const cy = Math.max(0, Math.min(h - 1, y));
        return lum[cy * w + cx];
    };

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const tl = sample(x - 1, y - 1);
            const t = sample(x, y - 1);
            const tr = sample(x + 1, y - 1);
            const l = sample(x - 1, y);
            const r = sample(x + 1, y);
            const bl = sample(x - 1, y + 1);
            const b = sample(x, y + 1);
            const br = sample(x + 1, y + 1);

            const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
            const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

            let nx = -dx * s;
            let ny = -dy * s;
            let nz = 1.0;
            const invLen = 1.0 / Math.max(1e-6, Math.hypot(nx, ny, nz));
            nx *= invLen;
            ny *= invLen;
            nz *= invLen;

            const idx = (y * w + x) * 4;
            out[idx] = clampByte(Math.round((nx * 0.5 + 0.5) * 255));
            out[idx + 1] = clampByte(Math.round((ny * 0.5 + 0.5) * 255));
            out[idx + 2] = clampByte(Math.round((nz * 0.5 + 0.5) * 255));
            out[idx + 3] = 255;
        }
    }
    return out;
}

/**
 * Pinceau Mélangeur à Huile Humide (`Y`) :
 * Échantillonne la peinture fraîche sous le pinceau, la mélange à la charge pigmentaire `colorRgba`
 * selon l'humidité `wetness`, et dépose un empâtement texturé (stries de soies).
 */
export function applyMixerBrushDab(rgba, width, height, cx, cy, radius = 18, colorRgba = [223, 213, 124, 255], pickupState = null, wetness = 0.55) {
    const r = Math.max(2, radius);
    const wet = clamp01(wetness);
    const loadCol = Array.isArray(colorRgba) ? colorRgba : [223, 213, 124, 255];
    const state = pickupState || {
        r: loadCol[0] ?? 223,
        g: loadCol[1] ?? 213,
        b: loadCol[2] ?? 124,
        initialized: false,
    };

    const minX = Math.max(0, Math.floor(cx - r));
    const maxX = Math.min(width - 1, Math.ceil(cx + r));
    const minY = Math.max(0, Math.floor(cy - r));
    const maxY = Math.min(height - 1, Math.ceil(cy + r));

    // 1. Prélèvement humide de la couleur moyenne du canevas sous les soies
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let cnt = 0;
    const pickR2 = (r * 0.65) * (r * 0.65);
    for (let y = minY; y <= maxY; y++) {
        const dy = y - cy;
        for (let x = minX; x <= maxX; x++) {
            const dx = x - cx;
            if (dx * dx + dy * dy > pickR2) continue;
            const idx = (y * width + x) * 4;
            if (rgba[idx + 3] < 8) continue;
            sumR += rgba[idx];
            sumG += rgba[idx + 1];
            sumB += rgba[idx + 2];
            cnt++;
        }
    }

    if (cnt > 0) {
        const avgR = sumR / cnt;
        const avgG = sumG / cnt;
        const avgB = sumB / cnt;
        if (!state.initialized) {
            state.r = avgR * wet + (loadCol[0] ?? 223) * (1 - wet);
            state.g = avgG * wet + (loadCol[1] ?? 213) * (1 - wet);
            state.b = avgB * wet + (loadCol[2] ?? 124) * (1 - wet);
            state.initialized = true;
        } else {
            state.r = state.r * 0.58 + avgR * (0.42 * wet) + (loadCol[0] ?? 223) * (0.42 * (1 - wet));
            state.g = state.g * 0.58 + avgG * (0.42 * wet) + (loadCol[1] ?? 213) * (0.42 * (1 - wet));
            state.b = state.b * 0.58 + avgB * (0.42 * wet) + (loadCol[2] ?? 124) * (0.42 * (1 - wet));
        }
    }

    // 2. Dépôt pictural avec micro-sillons de pinceau à huile
    for (let y = minY; y <= maxY; y++) {
        const dy = y - cy;
        for (let x = minX; x <= maxX; x++) {
            const dx = x - cx;
            const d2 = dx * dx + dy * dy;
            if (d2 >= r * r) continue;
            const falloff = (1 - Math.sqrt(d2) / r) ** 1.25;
            const bristle = 0.88 + 0.12 * Math.sin((dx * 0.85 - dy * 0.55) * 1.8);
            const mixAmt = clamp01(falloff * bristle * (0.35 + (1 - wet) * 0.45));
            const idx = (y * width + x) * 4;
            rgba[idx] = clampByte(rgba[idx] * (1 - mixAmt) + state.r * mixAmt);
            rgba[idx + 1] = clampByte(rgba[idx + 1] * (1 - mixAmt) + state.g * mixAmt);
            rgba[idx + 2] = clampByte(rgba[idx + 2] * (1 - mixAmt) + state.b * mixAmt);
            rgba[idx + 3] = Math.max(rgba[idx + 3], clampByte(mixAmt * 255));
        }
    }
    return state;
}

/**
 * Peinture Symétrique & Mandala Multi-Axes :
 * Renvoie la liste des coordonnées miroirs ou kaléidoscopiques pour un coup de pinceau `(x, y)`.
 */
export function computeSymmetryStrokePoints(x, y, docWidth, docHeight, symmetryMode = 'off') {
    const w = Math.max(1, docWidth || 1440);
    const h = Math.max(1, docHeight || 960);
    if (!symmetryMode || symmetryMode === 'off') return [{ x, y }];
    if (symmetryMode === 'mirror-v') {
        return [{ x, y }, { x: w - x, y }];
    }
    if (symmetryMode === 'mirror-h') {
        return [{ x, y }, { x, y: h - y }];
    }
    if (symmetryMode === 'quad-4') {
        return [
            { x, y },
            { x: w - x, y },
            { x, y: h - y },
            { x: w - x, y: h - y },
        ];
    }
    if (symmetryMode === 'mandala-8') {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const dx = x - cx;
        const dy = y - cy;
        const pts = [];
        for (let k = 0; k < 8; k++) {
            const ang = (k * Math.PI) / 4;
            const cosA = Math.cos(ang);
            const sinA = Math.sin(ang);
            pts.push({
                x: cx + dx * cosA - dy * sinA,
                y: cy + dx * sinA + dy * cosA,
            });
        }
        return pts;
    }
    return [{ x, y }];
}

/**
 * Détection par test d'opacité (Alpha Hit-Test) des calques présents sous le curseur `(docX, docY)` :
 * Permet au clic droit avec l'outil Déplacement (`V`) d'afficher la pile des calques situés sous la souris.
 */
export function findLayersAtCanvasPoint(studio, docX, docY) {
    if (!studio || !Array.isArray(studio.layers)) return [];
    const w = Math.max(1, Math.round(studio.width || 1440));
    const h = Math.max(1, Math.round(studio.height || 960));
    const px = Math.max(0, Math.min(w - 1, Math.round(docX)));
    const py = Math.max(0, Math.min(h - 1, Math.round(docY)));
    const hits = [];

    for (let i = studio.layers.length - 1; i >= 0; i--) {
        const lyr = studio.layers[i];
        if (!lyr || lyr.visible === false) continue;

        if (lyr.kind === 'adjustment') {
            if (lyr.maskCanvas && typeof lyr.maskCanvas.getContext === 'function') {
                const mPx = lyr.maskCanvas.getContext('2d').getImageData(px, py, 1, 1).data;
                if (mPx[0] <= 12) continue;
            }
            hits.push({ id: lyr.id, name: lyr.name, kind: lyr.kind, opacity: lyr.opacity ?? 1, blendMode: lyr.blendMode });
            continue;
        }

        if (typeof document !== 'undefined' && (lyr.canvas || lyr.kind === 'text' || lyr.kind === 'shape')) {
            const single = rasterizeSingleStudioLayer(lyr, w, h, { includeEffects: false });
            const alpha = single.getContext('2d').getImageData(px, py, 1, 1).data[3];
            if (alpha > 12) {
                hits.push({ id: lyr.id, name: lyr.name, kind: lyr.kind, opacity: lyr.opacity ?? 1, blendMode: lyr.blendMode });
            }
        } else if (lyr.rgba && lyr.rgba.length >= (lyr.width || w) * (lyr.height || h) * 4) {
            const lw = lyr.width || w;
            const lh = lyr.height || h;
            const lx = px - Math.round(lyr.x || 0);
            const ly = py - Math.round(lyr.y || 0);
            if (lx >= 0 && lx < lw && ly >= 0 && ly < lh) {
                const alpha = lyr.rgba[(ly * lw + lx) * 4 + 3];
                if (alpha > 12) {
                    hits.push({ id: lyr.id, name: lyr.name, kind: lyr.kind, opacity: lyr.opacity ?? 1, blendMode: lyr.blendMode });
                }
            }
        }
    }
    return hits;
}

/**
 * Génère les images d'animation (Timeline d'Images Clés / Making-Of Calques / Layer Comps)
 * prêtes pour l'aperçu animé ou l'encodage GIF89a autonome (`encodeAnimatedGif89a`).
 */
export function generateStudioAnimationFrames(studio, maxEdge = 480) {
    if (!studio || !Array.isArray(studio.layers) || studio.layers.length === 0) {
        return { width: 64, height: 64, frames: [] };
    }
    const srcW = Math.max(1, Math.round(studio.width || 1440));
    const srcH = Math.max(1, Math.round(studio.height || 960));
    const scale = Math.min(1, Math.max(32, maxEdge) / Math.max(srcW, srcH));
    const outW = Math.max(2, Math.round(srcW * scale));
    const outH = Math.max(2, Math.round(srcH * scale));

    const renderCurrentStateRgba = () => {
        if (typeof document !== 'undefined') {
            const full = makeOffscreenCanvas(srcW, srcH);
            renderStudioCompositeToCanvas(studio, full);
            if (outW === srcW && outH === srcH) {
                return new Uint8Array(full.getContext('2d').getImageData(0, 0, outW, outH).data);
            }
            const scaled = makeOffscreenCanvas(outW, outH);
            const sCtx = scaled.getContext('2d');
            sCtx.drawImage(full, 0, 0, outW, outH);
            return new Uint8Array(sCtx.getImageData(0, 0, outW, outH).data);
        }
        const fullRgba = compositeLayersCpu({ width: srcW, height: srcH, layers: studio.layers });
        if (outW === srcW && outH === srcH) return fullRgba;
        const scaled = new Uint8Array(outW * outH * 4);
        for (let y = 0; y < outH; y++) {
            const sy = Math.min(srcH - 1, Math.floor((y / outH) * srcH));
            for (let x = 0; x < outW; x++) {
                const sx = Math.min(srcW - 1, Math.floor((x / outW) * srcW));
                const sIdx = (sy * srcW + sx) * 4;
                const dIdx = (y * outW + x) * 4;
                scaled[dIdx] = fullRgba[sIdx];
                scaled[dIdx + 1] = fullRgba[sIdx + 1];
                scaled[dIdx + 2] = fullRgba[sIdx + 2];
                scaled[dIdx + 3] = fullRgba[sIdx + 3];
            }
        }
        return scaled;
    };

    const savedStates = studio.layers.map((l) => ({
        id: l.id,
        visible: l.visible,
        opacity: l.opacity,
        blendMode: l.blendMode,
        x: l.x,
        y: l.y,
        scale: l.scale,
        rotation: l.rotation,
    }));
    const savedActiveComp = studio.activeCompId;
    const frames = [];

    if (Array.isArray(studio.layerComps) && studio.layerComps.length >= 2) {
        for (const comp of studio.layerComps) {
            applyStudioLayerComp(studio, comp.id);
            frames.push(renderCurrentStateRgba());
        }
    } else {
        const visibleIndices = [];
        studio.layers.forEach((l, idx) => {
            if (l && l.visible !== false) visibleIndices.push(idx);
        });
        if (visibleIndices.length >= 2) {
            for (let step = 0; step < visibleIndices.length; step++) {
                studio.layers.forEach((l, idx) => {
                    if (!l) return;
                    l.visible = visibleIndices.slice(0, step + 1).includes(idx);
                });
                frames.push(renderCurrentStateRgba());
            }
        } else {
            frames.push(renderCurrentStateRgba());
        }
    }

    // Restaurer exactement l'état initial des calques
    savedStates.forEach((st, i) => {
        const lyr = studio.layers[i];
        if (!lyr) return;
        lyr.visible = st.visible;
        lyr.opacity = st.opacity;
        lyr.blendMode = st.blendMode;
        lyr.x = st.x;
        lyr.y = st.y;
        lyr.scale = st.scale;
        lyr.rotation = st.rotation;
    });
    studio.activeCompId = savedActiveComp;

    return { width: outW, height: outH, frames };
}

/**
 * Modèles multi-calques .PSD prêts à l'emploi (avec Styles de calque PSD `lrFX`,
 * Masques de fusion `-2`, Masques d'écrêtage `clippingMask` et Calques de Réglage).
 */
export const STUDIO_PSD_TEMPLATES = [
    {
        id: 'cinema-poster',
        label: '🎬 Affiche Cinéma Fine-Art (.PSD)',
        description: 'Sujet détouré avec Ombre & Lueur Or, Virage Cinéma, Filet Galerie et Titre Biseauté 3D',
    },
    {
        id: 'kaona-editorial',
        label: '✦ Couverture Magazine Kaona (.PSD)',
        description: 'Passe-Haut Overlay, Courbe de Transfert Or/Obsidienne, Cadre Éditorial & Typo Néon',
    },
    {
        id: 'frequency-separation',
        label: '🧬 Studio Portrait Séparation Fréq. (.PSD)',
        description: 'Basse Fréquence Teint + Dodge & Burn 50% Soft-Light + Haute Fréquence Texture',
    },
    {
        id: 'gallery-print-collage',
        label: '🖼 Tirage Galerie & Halo Cyber (.PSD)',
        description: 'Cadre Fine-Art avec Ombre portée profonde, Halo Obsidienne et Signature Atelier',
    },
];

export function applyStudioPsdTemplate(studio, templateId = 'cinema-poster') {
    const w = studio.width || 1440;
    const h = studio.height || 960;
    const baseLayer = studio.layers.find((l) => l.kind === 'raster' && l.canvas);
    if (!baseLayer || !baseLayer.canvas) return false;

    if (templateId === 'frequency-separation') {
        studio.docName = 'Portrait_Frequency_Separation.psd';
        return applyFrequencySeparationWorkflow(studio, 5);
    }

    if (templateId === 'cinema-poster') {
        studio.docName = 'Kaona_Cinema_Poster.psd';
        const srcData = baseLayer.canvas.getContext('2d').getImageData(0, 0, w, h).data;
        const subjMask = computeAutoSubjectMask(srcData, w, h);
        const maskCanvas = makeOffscreenCanvas(w, h);
        const mCtx = maskCanvas.getContext('2d');
        const mImg = mCtx.createImageData(w, h);
        for (let i = 0; i < w * h; i++) {
            const v = subjMask[i];
            mImg.data[i * 4] = v;
            mImg.data[i * 4 + 1] = v;
            mImg.data[i * 4 + 2] = v;
            mImg.data[i * 4 + 3] = 255;
        }
        mCtx.putImageData(mImg, 0, 0);

        const cutCanvas = makeOffscreenCanvas(w, h);
        cutCanvas.getContext('2d').drawImage(baseLayer.canvas, 0, 0);
        const subjectLayer = createStudioLayer({
            name: '✂ Sujet Détouré (Ombre & Lueur .PSD)',
            kind: 'raster',
            width: w,
            height: h,
            canvas: cutCanvas,
            maskCanvas,
            effects: {
                dropShadow: { enabled: true, color: '#000000', opacity: 0.78, angle: 120, distance: 16, blur: 28 },
                outerGlow: { enabled: true, color: '#dfd57c', opacity: 0.45, blur: 22 },
            },
        });

        const gradeLayer = createStudioLayer({
            name: '◐ Virage Cinéma Or & Obsidienne',
            kind: 'adjustment',
            width: w,
            height: h,
            opacity: 0.38,
            adjustment: {
                adjustmentType: 'gradient-map',
                shadowColor: '#090d1a',
                highlightColor: '#dfd57c',
                blendStrength: 75,
            },
        });

        const frameLayer = createStudioLayer({
            name: '▢ Filet Galerie Fine-Art',
            kind: 'shape',
            width: w,
            height: h,
            shapeData: {
                shapeType: 'gallery-frame',
                fillColor: '#dfd57c',
                fillOpacity: 0,
                strokeColor: '#dfd57c',
                strokeWidth: 3,
                rectW: Math.round(w * 0.88),
                rectH: Math.round(h * 0.88),
            },
            effects: {
                outerGlow: { enabled: true, color: '#dfd57c', opacity: 0.55, blur: 16 },
            },
        });

        const titleLayer = createStudioLayer({
            name: 'KAONA CINEMA EDITION',
            kind: 'text',
            width: w,
            height: h,
            x: Math.round(w * 0.5),
            y: Math.round(h * 0.86),
            textData: {
                text: 'KAONA DARKROOM · STUDIO',
                fontFamily: 'Kaona Inter, Inter, sans-serif',
                fontSize: Math.max(32, Math.round(w * 0.042)),
                fontWeight: '800',
                letterSpacing: 6,
                color: '#f8f7ee',
                align: 'center',
            },
            effects: PSD_LAYER_STYLE_PRESETS[0].effects,
        });

        studio.layers.push(gradeLayer, subjectLayer, frameLayer, titleLayer);
        studio.activeLayerId = titleLayer.id;
        snapshotStudioHistory(studio, 'Modèle .PSD : Affiche Cinéma Fine-Art');
        return true;
    }

    if (templateId === 'kaona-editorial') {
        studio.docName = 'Kaona_Editorial_Cover.psd';
        const hpCanvas = makeOffscreenCanvas(w, h);
        const hpCtx = hpCanvas.getContext('2d');
        hpCtx.drawImage(baseLayer.canvas, 0, 0, w, h);
        const hpImg = hpCtx.getImageData(0, 0, w, h);
        applyHighPassFilter(hpImg.data, w, h, 3);
        hpCtx.putImageData(hpImg, 0, 0);

        const hpLayer = createStudioLayer({
            name: '◈ Passe-Haut Détails (Overlay)',
            kind: 'raster',
            width: w,
            height: h,
            canvas: hpCanvas,
            blendMode: 'overlay',
            opacity: 0.72,
        });

        const adjLayer = createStudioLayer({
            name: '◐ Étalonnage Magazine (Niveaux & Gamma)',
            kind: 'adjustment',
            width: w,
            height: h,
            adjustment: {
                adjustmentType: 'levels-curves',
                inBlack: 10,
                inWhite: 246,
                gamma: 1.08,
            },
        });

        const badgeLayer = createStudioLayer({
            name: 'KAONA ARCHIVE N°04',
            kind: 'text',
            width: w,
            height: h,
            x: Math.round(w * 0.5),
            y: Math.round(h * 0.14),
            textData: {
                text: 'KAONA ARCHIVE · N°04',
                fontFamily: 'Kaona Inter, Inter, sans-serif',
                fontSize: Math.max(28, Math.round(w * 0.038)),
                fontWeight: '700',
                letterSpacing: 5,
                color: '#ffffff',
                align: 'center',
            },
            effects: PSD_LAYER_STYLE_PRESETS[1].effects,
        });

        studio.layers.push(hpLayer, adjLayer, badgeLayer);
        studio.activeLayerId = badgeLayer.id;
        snapshotStudioHistory(studio, 'Modèle .PSD : Couverture Magazine Kaona');
        return true;
    }

    // gallery-print-collage
    studio.docName = 'Kaona_Galerie_Halo.psd';
    const circleLayer = createStudioLayer({
        name: '▢ Halo Cyber Obsidienne',
        kind: 'shape',
        width: w,
        height: h,
        x: Math.round(w * 0.25),
        y: Math.round(h * 0.2),
        shapeData: {
            shapeType: 'circle',
            fillColor: '#8fd3ff',
            fillOpacity: 0.08,
            strokeColor: '#8fd3ff',
            strokeWidth: 4,
            rectW: Math.round(Math.min(w, h) * 0.55),
            rectH: Math.round(Math.min(w, h) * 0.55),
        },
        effects: PSD_LAYER_STYLE_PRESETS[3].effects,
    });
    const sigLayer = createStudioLayer({
        name: 'Signature Kaona Suite',
        kind: 'text',
        width: w,
        height: h,
        x: Math.round(w * 0.5),
        y: Math.round(h * 0.9),
        textData: {
            text: 'COLLECTION LUCAS MOREAU · .PSD',
            fontFamily: 'Kaona Inter, Inter, sans-serif',
            fontSize: Math.max(22, Math.round(w * 0.026)),
            fontWeight: '600',
            letterSpacing: 4,
            color: '#dfd57c',
            align: 'center',
        },
        effects: PSD_LAYER_STYLE_PRESETS[2].effects,
    });
    studio.layers.push(circleLayer, sigLayer);
    studio.activeLayerId = sigLayer.id;
    snapshotStudioHistory(studio, 'Modèle .PSD : Tirage Galerie & Halo Cyber');
    return true;
}

/**
 * Génère une Planche « Décomposition des Calques .PSD » (Exploded Layer Breakdown Sheet) :
 * Affiche côte à côte chaque calque visible de la pile + le rendu composite final.
 */
export function renderExplodedLayerSheetToCanvas(studio) {
    const visibleLayers = studio.layers.filter((l) => l && l.visible !== false);
    const totalCards = visibleLayers.length + 1; // +1 pour le composite final
    const cols = Math.min(4, Math.max(2, totalCards));
    const rows = Math.ceil(totalCards / cols);
    const cardW = 420;
    const cardH = Math.round(cardW * ((studio.height || 960) / Math.max(1, studio.width || 1440)));
    const pad = 28;
    const headerH = 68;
    const labelH = 38;

    const sheetW = pad + cols * (cardW + pad);
    const sheetH = headerH + pad + rows * (cardH + labelH + pad);
    const sheet = makeOffscreenCanvas(sheetW, sheetH);
    const ctx = sheet.getContext('2d');

    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, sheetW, sheetH);

    // En-tête de la planche
    ctx.fillStyle = '#dfd57c';
    ctx.font = '700 20px Inter, sans-serif';
    ctx.fillText(`KAONA DARKROOM · DÉCOMPOSITION .PSD — ${studio.docName}`, pad, 36);
    ctx.fillStyle = 'rgba(236, 238, 245, 0.62)';
    ctx.font = '400 13px Inter, sans-serif';
    ctx.fillText(`${visibleLayers.length} calques actifs · ${studio.width} × ${studio.height} px · Styles lrFX & Masques -2`, pad, 56);

    visibleLayers.forEach((lyr, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = pad + col * (cardW + pad);
        const y = headerH + pad + row * (cardH + labelH + pad);

        ctx.fillStyle = '#12151f';
        ctx.fillRect(x, y, cardW, cardH);
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, cardW, cardH);

        if (lyr.kind === 'adjustment') {
            ctx.fillStyle = 'rgba(223, 213, 124, 0.14)';
            ctx.fillRect(x + 12, y + 12, cardW - 24, cardH - 24);
            ctx.fillStyle = '#dfd57c';
            ctx.font = '600 15px Inter, sans-serif';
            ctx.fillText(`◐ Calque de Réglage (${lyr.adjustment?.adjustmentType || 'tonal'})`, x + 26, y + cardH / 2);
        } else {
            const lc = rasterizeSingleStudioLayer(lyr, studio.width, studio.height, { includeEffects: true });
            ctx.drawImage(lc, x, y, cardW, cardH);
        }

        ctx.fillStyle = '#eceef5';
        ctx.font = '600 12.5px Inter, sans-serif';
        ctx.fillText(`${idx + 1}. ${lyr.name}`, x + 4, y + cardH + 22);
    });

    // Dernière carte : Rendu Composite Final
    const finalIdx = visibleLayers.length;
    const fCol = finalIdx % cols;
    const fRow = Math.floor(finalIdx / cols);
    const fx = pad + fCol * (cardW + pad);
    const fy = headerH + pad + fRow * (cardH + labelH + pad);

    const comp = makeOffscreenCanvas(studio.width, studio.height);
    renderStudioCompositeToCanvas(studio, comp);
    ctx.drawImage(comp, fx, fy, cardW, cardH);
    ctx.strokeStyle = '#dfd57c';
    ctx.lineWidth = 2;
    ctx.strokeRect(fx, fy, cardW, cardH);

    ctx.fillStyle = '#dfd57c';
    ctx.font = '700 13px Inter, sans-serif';
    ctx.fillText(`✦ RENDU COMPOSITE FINAL (.PSD)`, fx + 4, fy + cardH + 22);

    return sheet;
}

// ---------------------------------------------------------------------------
// 5. Génération du HTML de la Facette « Atelier Calques » (Design Kaona Suite)
// ---------------------------------------------------------------------------

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function renderLayerStudioHtml(studio, studioContext = {}) {
    const activeLayer = studio.layers.find((l) => l.id === studio.activeLayerId) || studio.layers[studio.layers.length - 1] || null;
    const reversedLayers = [...studio.layers].reverse(); // Haut de la pile en haut de la liste
    const activeToolMeta = STUDIO_TOOLS.find((t) => t.id === studio.activeTool) || STUDIO_TOOLS[0];
    const projectList = Array.isArray(studioContext.projects) && studioContext.projects.length
        ? studioContext.projects
        : [studio];
    const activeProjId = studioContext.activeProjectId || studio.id;
    const openPathsNorm = new Set(
        projectList.map((p) => String(p?.filePath || '').toLowerCase()).filter(Boolean),
    );
    const unopenedRecentPsds = (studioContext.recentPsdPaths || [])
        .filter((p) => p && !openPathsNorm.has(String(p).toLowerCase()));
    const histSourceIdx = Math.max(0, Math.min(Math.max(0, studio.history.length - 1), Number(studio.historySourceIndex) || 0));
    const histSourceLabel = studio.history[histSourceIdx]?.label || 'État initial';
    const smartSavedBytes = estimateSmartPoolMemorySavingsBytes(studio.layers, studio.smartPool);
    const treeBranches = getHistoryTreeBranches(studio.historyTree);
    const blendGroupsMap = new Map();
    for (const bm of STUDIO_BLEND_MODES) {
        const g = bm.group || 'Standard';
        if (!blendGroupsMap.has(g)) blendGroupsMap.set(g, []);
        blendGroupsMap.get(g).push(bm);
    }

    // Le menu des réglages du pinceau ne se rouvre pas tout seul après un changement d'outil.
    if (!['brush', 'eraser', 'mixer-brush'].includes(studio.activeTool)) closePropSection('brushpop');

    return `
        <div class="ps-studio-shell">
            <!-- Barre d'Onglets Multi-Projets -->
            <div class="ps-project-tabs-bar" role="tablist" aria-label="Projets ouverts dans Kaona Frame">
                <div class="ps-project-tabs-scroll">
                    ${projectList.map((proj) => {
                        const isAct = proj.id === activeProjId;
                        const layerCnt = proj.layers?.length || 0;
                        const isSubSmart = Boolean(proj.parentProjectId);
                        const isDirty = Boolean(proj.dirty);
                        return `
                            <div class="ps-project-tab ${isAct ? 'active' : ''} ${isDirty ? 'is-dirty' : ''}"
                                 role="tab"
                                 aria-selected="${isAct ? 'true' : 'false'}"
                                 data-ps-switch-project="${escapeHtml(proj.id)}"
                                 title="${escapeHtml(proj.filePath || proj.docName)} · ${escapeHtml(proj.width || 1440)}×${escapeHtml(proj.height || 960)} px · ${escapeHtml(layerCnt)} calque(s)${isDirty ? ' · Non enregistré (Ctrl+S)' : (proj.savedAtLabel ? ` · Enregistré à ${escapeHtml(proj.savedAtLabel)}` : '')}">
                                <span class="ps-project-tab-icon ${isDirty ? 'is-dirty' : 'is-saved'}" aria-label="${isDirty ? 'Modifications non enregistrées' : 'Enregistré'}">${iconSvg(isSubSmart ? 'layers' : 'file', { size: 13 })}</span>
                                <span class="ps-project-tab-name">${escapeHtml(proj.docName || 'Sans titre.psd')}</span>
                                <button type="button" class="ps-project-tab-close" data-ps-close-project="${escapeHtml(proj.id)}" title="Fermer ce document" aria-label="Fermer ce document">✕</button>
                            </div>
                        `;
                    }).join('')}
                    <button type="button" class="ps-project-tab-add ps-project-tab-plus" id="ps-new-project-tab-btn" title="Nouveau document (Ctrl+N) · Ouvrir un .PSD : Fichier > Ouvrir (Ctrl+O)" aria-label="Nouveau document">${iconSvg('plus', { size: 14 })}</button>
                    ${studio.parentProjectId ? `
                        <button type="button" class="ps-chip-btn primary" id="ps-commit-smart-subtab-btn" title="Enregistrer ce sous-document .PSB et mettre à jour instantanément toutes les instances de l'Objet Dynamique dans le projet parent">
                            💾 Propager à l'Objet Parent (.PSB)
                        </button>
                    ` : ''}
                </div>
                ${unopenedRecentPsds.length > 0 ? `
                    <div class="ps-recent-psd-chips">
                        <span class="ps-recent-psd-lbl">PSD détectés :</span>
                        ${unopenedRecentPsds.slice(0, 3).map((p) => {
                            const base = String(p).split(/[\\/]/).pop();
                            return `<button type="button" class="ps-chip-btn accent" data-ps-open-recent-psd="${escapeHtml(p)}" title="Ouvrir directement « ${escapeHtml(p)} » dans un nouvel onglet">✦ ${escapeHtml(base)}</button>`;
                        }).join('')}
                    </div>
                ` : ''}
            </div>

            <!-- Barre d'options contextuelle supérieure -->
            <div class="ps-options-bar">
                <div class="ps-options-left">
                    <span class="ps-tool-pill">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${activeToolMeta.svg}</svg>
                        <span>${escapeHtml(activeToolMeta.label)}</span>
                    </span>

                    ${['brush', 'mixer-brush', 'history-brush', 'eraser', 'bg-eraser', 'pattern-stamp', 'heal', 'clone', 'smudge', 'liquify', 'dodge'].includes(studio.activeTool) ? `
                        <label class="ps-opt-control">
                            <span>Taille</span>
                            <input type="range" id="ps-brush-size" min="3" max="220" value="${escapeHtml(studio.brushSize)}" />
                            <strong id="ps-brush-size-val">${escapeHtml(studio.brushSize)} px</strong>
                        </label>
                        <label class="ps-opt-control">
                            <span>Dureté</span>
                            <input type="range" id="ps-brush-hardness" min="0" max="100" value="${escapeHtml(studio.brushHardness)}" />
                            <strong id="ps-brush-hard-val">${escapeHtml(studio.brushHardness)}%</strong>
                        </label>
                        <label class="ps-opt-control">
                            <span>Opacité</span>
                            <input type="range" id="ps-brush-opacity" min="5" max="100" value="${escapeHtml(studio.brushOpacity)}" />
                            <strong id="ps-brush-op-val">${escapeHtml(studio.brushOpacity)}%</strong>
                        </label>
                        ${['brush', 'eraser'].includes(studio.activeTool) ? `
                            <select id="ps-custom-brush-select" class="ps-select" style="width:128px;height:24px;font-size:11px;" title="Pointe du pinceau (pointes .ABR importées ou définies depuis le calque)">
                                <option value="" ${!studio.activeCustomBrushId ? 'selected' : ''}>Pointe ronde</option>
                                ${(studio.customBrushes || []).map((br) => `
                                    <option value="${escapeHtml(br.id)}" ${studio.activeCustomBrushId === br.id ? 'selected' : ''}>${escapeHtml(br.name)}</option>
                                `).join('')}
                            </select>
                        ` : ''}
                        ${['brush', 'eraser', 'mixer-brush'].includes(studio.activeTool) ? `
                            <details class="ps-more-actions-popover ps-brush-settings-pop" data-ps-section="brushpop" ${isPropSectionOpen('brushpop') ? 'open' : ''}>
                                <summary class="ps-chip-btn ps-icon-chip ${((studio.stabilizerStringLength || 0) > 0 || studio.dualBrushEnabled || (studio.symmetryMode || 'off') !== 'off') ? 'accent' : ''}" title="Réglages du pinceau : pression, lissage, double pinceau, symétrie" aria-label="Réglages du pinceau">${iconSvg('sliders', { size: 14 })}</summary>
                                <div class="ps-popover-panel is-form">
                                    <div class="ps-pop-heading">Réglages du pinceau</div>
                                    ${studio.activeTool !== 'mixer-brush' ? `
                                        <label class="ps-pop-row">
                                            <span>Pression du stylet</span>
                                            <input type="checkbox" id="ps-stylus-pressure-chk" ${studio.brushDynamics?.pressureControlsSize !== false ? 'checked' : ''} />
                                        </label>
                                        <label class="ps-pop-row" title="Le pinceau suit le pointeur au bout d'une corde : tracés plus réguliers">
                                            <span>Lissage</span>
                                            <input type="range" id="ps-stabilizer-slider" min="0" max="60" value="${escapeHtml(studio.stabilizerStringLength || 0)}" />
                                            <strong id="ps-stabilizer-val">${escapeHtml(studio.stabilizerStringLength || 0)} px</strong>
                                        </label>
                                        <label class="ps-pop-row" title="Module l'opacité du pinceau par une seconde pointe granuleuse">
                                            <span>Double pinceau texturé</span>
                                            <input type="checkbox" id="ps-dual-brush-chk" ${studio.dualBrushEnabled ? 'checked' : ''} />
                                        </label>
                                    ` : ''}
                                    <label class="ps-pop-row">
                                        <span>Symétrie</span>
                                        <select id="ps-symmetry-select" class="ps-select">
                                            <option value="off" ${(studio.symmetryMode || 'off') === 'off' ? 'selected' : ''}>Aucune</option>
                                            <option value="mirror-v" ${studio.symmetryMode === 'mirror-v' ? 'selected' : ''}>Miroir vertical</option>
                                            <option value="mirror-h" ${studio.symmetryMode === 'mirror-h' ? 'selected' : ''}>Miroir horizontal</option>
                                            <option value="quad-4" ${studio.symmetryMode === 'quad-4' ? 'selected' : ''}>4 axes</option>
                                            <option value="mandala-8" ${studio.symmetryMode === 'mandala-8' ? 'selected' : ''}>Mandala 8 axes</option>
                                        </select>
                                    </label>
                                    ${studio.activeTool !== 'mixer-brush' ? `
                                        <button class="ps-chip-btn" id="ps-define-brush-btn" title="Créer une pointe depuis le calque ou la sélection active">${iconSvg('brush', { size: 14 })} Définir une pointe depuis la sélection</button>
                                    ` : ''}
                                </div>
                            </details>
                        ` : ''}
                        ${studio.activeTool === 'history-brush' ? `
                            <span class="ps-chip-btn accent" style="cursor:default;" title="Choisis l'étape source avec le bouton ⟲ dans le panneau Historique Atelier à droite">
                                ⟲ Source : ${escapeHtml(histSourceLabel.slice(0, 26))}
                            </span>
                        ` : ''}
                        ${studio.activeTool === 'mixer-brush' ? `
                            <label class="ps-opt-control" title="Humidité du Pinceau Mélangeur à Huile (Wetness)">
                                <span>Humidité</span>
                                <input type="range" id="ps-mixer-wetness" min="5" max="100" value="${escapeHtml(studio.mixerWetness ?? 55)}" />
                                <strong id="ps-mixer-wet-val">${escapeHtml(studio.mixerWetness ?? 55)}%</strong>
                            </label>
                        ` : ''}
                    ` : ''}

                    ${studio.activeTool === 'shape' ? `
                        <select id="ps-shape-bool-select" class="ps-select" style="width:152px;height:24px;font-size:10.5px;" title="Opérations Booléennes de Formes &amp; Masques">
                            <option value="new" ${(studio.shapeBooleanMode || 'new') === 'new' ? 'selected' : ''}>▢ Nouveau Calque</option>
                            <option value="unite" ${studio.shapeBooleanMode === 'unite' ? 'selected' : ''}>⊕ Unir au Masque</option>
                            <option value="subtract" ${studio.shapeBooleanMode === 'subtract' ? 'selected' : ''}>⊖ Soustraire du Masque</option>
                            <option value="intersect" ${studio.shapeBooleanMode === 'intersect' ? 'selected' : ''}>⊗ Intersecter Masque</option>
                            <option value="exclude" ${studio.shapeBooleanMode === 'exclude' ? 'selected' : ''}>⊘ Exclure (XOR)</option>
                        </select>
                    ` : ''}

                    ${studio.activeTool === 'slice' ? `
                        <span class="ps-chip-btn" style="cursor:default;">✂ ${escapeHtml((studio.slices || []).length)} tranche(s)</span>
                        ${(studio.slices || []).length > 0 ? `
                            <button class="ps-chip-btn" id="ps-clear-slices-btn" title="Effacer toutes les tranches personnalisées">✕ Effacer Tranches</button>
                        ` : ''}
                        <button class="ps-chip-btn accent" id="ps-slice-export-btn" title="Exporter les tranches en @1x / @2x / @3x (.webp, .png, .jpg)">📦 Exporter Tranches @1x/@2x/@3x</button>
                    ` : ''}

                    ${['wand', 'bucket', 'bg-eraser', 'magic-eraser'].includes(studio.activeTool) ? `
                        <label class="ps-opt-control">
                            <span>Tolérance ΔE</span>
                            <input type="range" id="ps-wand-tol" min="4" max="90" value="${escapeHtml(studio.wandTolerance)}" />
                            <strong id="ps-wand-tol-val">${escapeHtml(studio.wandTolerance)}</strong>
                        </label>
                    ` : ''}
                    ${studio.activeTool === 'pencil' ? `
                        <label class="ps-opt-control">
                            <span>Pixel</span>
                            <input type="range" id="ps-pencil-size" min="1" max="16" value="${escapeHtml(studio.pencilSize || 1)}" style="width:68px;" />
                            <strong id="ps-pencil-size-val">${escapeHtml(studio.pencilSize || 1)} px</strong>
                        </label>
                    ` : ''}
                    ${studio.activeTool === 'sponge' ? `
                        <select id="ps-sponge-mode" class="ps-select" style="width:124px;height:24px;font-size:10.5px;">
                            <option value="saturate" ${(studio.spongeMode || 'saturate') === 'saturate' ? 'selected' : ''}>🌈 Saturer</option>
                            <option value="desaturate" ${studio.spongeMode === 'desaturate' ? 'selected' : ''}>◐ Désaturer</option>
                        </select>
                        <label class="ps-opt-control">
                            <span>Taille</span>
                            <input type="range" id="ps-brush-size" min="6" max="220" value="${escapeHtml(studio.brushSize)}" />
                            <strong id="ps-brush-size-val">${escapeHtml(studio.brushSize)} px</strong>
                        </label>
                    ` : ''}
                    ${studio.activeTool === 'art-history-brush' ? `
                        <label class="ps-opt-control">
                            <span>Taille</span>
                            <input type="range" id="ps-brush-size" min="6" max="160" value="${escapeHtml(studio.brushSize)}" />
                            <strong id="ps-brush-size-val">${escapeHtml(studio.brushSize)} px</strong>
                        </label>
                    ` : ''}
                    ${studio.activeTool === 'eyedropper' ? `
                        <select id="ps-eyedropper-sample-select" class="ps-select" style="width:138px;height:24px;font-size:10.5px;" title="Taille d'échantillonnage de la Pipette (Point 1×1, Moyenne 3×3, 5×5 ou 11×11)">
                            <option value="1" ${(studio.eyedropperSampleSize || 3) === 1 ? 'selected' : ''}>● Point 1×1</option>
                            <option value="3" ${(studio.eyedropperSampleSize || 3) === 3 ? 'selected' : ''}>⊞ Moyenne 3×3</option>
                            <option value="5" ${studio.eyedropperSampleSize === 5 ? 'selected' : ''}>⊞ Moyenne 5×5</option>
                            <option value="11" ${studio.eyedropperSampleSize === 11 ? 'selected' : ''}>⊞ Moyenne 11×11</option>
                        </select>
                        <span class="ps-chip-btn" style="cursor:default;" title="Shift+Clic avec la Pipette pose jusqu'à 4 échantillonneurs fixes (#1..#4)">🎯 Cibles ${escapeHtml((studio.colorSamplers || []).length)}/4</span>
                        ${(studio.colorSamplers || []).length > 0 ? `
                            <button class="ps-chip-btn" id="ps-clear-samplers-btn" title="Effacer les 4 cibles d'échantillonnage">✕</button>
                        ` : ''}
                    ` : ''}
                    ${['crop', 'perspective-crop'].includes(studio.activeTool) ? `
                        <span class="ps-chip-btn" style="cursor:default;">
                             Crop ${studio.cropBox ? `${escapeHtml(Math.round(studio.cropBox.w))}×${escapeHtml(Math.round(studio.cropBox.h))} px` : 'Glisser sur le canevas'}
                        </span>
                        <button class="ps-chip-btn primary" id="ps-commit-crop-btn" title="Appliquer le recadrage / redressement perspectif au document (Entrée)">✓ Recadrer</button>
                        <button class="ps-chip-btn" id="ps-cancel-crop-btn" title="Annuler le cadre de recadrage (Échap)">✕</button>
                    ` : ''}
                    ${studio.activeTool === 'rotate-view' ? `
                        <span class="ps-chip-btn" style="cursor:default;">🧭 Vue ${escapeHtml(Math.round(studio.viewRotationDeg || 0))}°</span>
                        <button class="ps-chip-btn accent" id="ps-reset-view-rot-btn" title="Réinitialiser la rotation de la table lumineuse à 0° (Échap)">↺ 0°</button>
                    ` : ''}
                    ${studio.activeTool === 'note' ? `
                        <span class="ps-chip-btn" style="cursor:default;">📝 ${escapeHtml((studio.notes || []).length)} note(s)</span>
                        ${(studio.notes || []).length > 0 ? `<button class="ps-chip-btn" id="ps-clear-notes-btn" title="Effacer toutes les notes d'annotation">✕ Effacer</button>` : ''}
                    ` : ''}
                    ${studio.activeTool === 'area-text' ? `
                        <select id="ps-area-text-shape-select" class="ps-select" style="width:146px;height:24px;font-size:10.5px;" title="Forme du conteneur de Texte Captif (Area Type)">
                            <option value="rect" ${(studio.areaTextShape || 'rect') === 'rect' ? 'selected' : ''}>▢ Bloc Rectangulaire</option>
                            <option value="ellipse" ${studio.areaTextShape === 'ellipse' ? 'selected' : ''}>◯ Texte dans Cercle</option>
                            <option value="diamond" ${studio.areaTextShape === 'diamond' ? 'selected' : ''}>◇ Texte dans Losange</option>
                        </select>
                    ` : ''}
                    ${(studio.selectedLayerIds || []).length >= 2 ? `
                        <div class="ps-multilayer-align-bar" title="${escapeHtml((studio.selectedLayerIds || []).length)} calques sélectionnés — Alignement 6 axes &amp; Distribution">
                            <span class="ps-badge-subtle" style="color:var(--accent);">${escapeHtml((studio.selectedLayerIds || []).length)} sel.</span>
                            <button type="button" class="ps-mini-icon-btn" data-ps-align="left" title="Aligner les bords gauches">⫷</button>
                            <button type="button" class="ps-mini-icon-btn" data-ps-align="center-h" title="Aligner les centres horizontaux">⫿</button>
                            <button type="button" class="ps-mini-icon-btn" data-ps-align="right" title="Aligner les bords droits">⫸</button>
                            <button type="button" class="ps-mini-icon-btn" data-ps-align="top" title="Aligner les bords supérieurs">⊤</button>
                            <button type="button" class="ps-mini-icon-btn" data-ps-align="center-v" title="Aligner les centres verticaux">⊞</button>
                            <button type="button" class="ps-mini-icon-btn" data-ps-align="bottom" title="Aligner les bords inférieurs">⊥</button>
                            ${(studio.selectedLayerIds || []).length >= 3 ? `
                                <button type="button" class="ps-mini-icon-btn" data-ps-distrib="horizontal" title="Distribuer horizontalement">⇔</button>
                                <button type="button" class="ps-mini-icon-btn" data-ps-distrib="vertical" title="Distribuer verticalement">⇕</button>
                            ` : ''}
                            <button type="button" class="ps-mini-icon-btn" id="ps-link-layers-btn" title="Lier / Délier les calques sélectionnés (🔗)">🔗</button>
                        </div>
                    ` : ''}
                    ${studio.activeTool === 'wand' ? `
                        <input type="text" id="ps-semantic-prompt-input" class="ps-text-input" value="${escapeHtml(studio.semanticPrompt || 'sujet')}" placeholder="ciel, sujet, peau, végétation, eau…" style="width:138px;height:24px;font-size:10.5px;" title="Segmentation sémantique Oklab 100% locale sans cloud : tape ciel, sujet, peau, végétation, eau, highlights ou shadows" />
                        <button class="ps-chip-btn accent" id="ps-semantic-segment-btn" title="Segmenter localement l'objet décrit par le prompt Oklab (Zéro Cloud)">🧠 Segmenter</button>
                    ` : ''}
                    ${studio.activeTool === 'frame' ? `
                        <select id="ps-frame-shape-select" class="ps-select" style="width:132px;height:24px;font-size:10.5px;">
                            <option value="ellipse" ${(studio.frameShape || 'ellipse') === 'ellipse' ? 'selected' : ''}>◯ Cadre Ellipse</option>
                            <option value="rect" ${studio.frameShape === 'rect' ? 'selected' : ''}>▢ Cadre Rectangle</option>
                        </select>
                    ` : ''}
                    ${studio.activeTool === 'ruler' ? `
                        <span class="ps-chip-btn" style="cursor:default;">📏 ${studio.rulerMeasurement ? `${escapeHtml(studio.rulerMeasurement.distancePx.toFixed(1))} px · ${escapeHtml(studio.rulerMeasurement.angleDeg.toFixed(2))}°` : 'Glisser sur l’horizon'}</span>
                        ${studio.rulerMeasurement ? `
                            <button class="ps-chip-btn accent" id="ps-ruler-straighten-btn" title="Redresser automatiquement le calque actif de ${escapeHtml(Number(studio.rulerMeasurement.straightenDeg || 0).toFixed(2))}° (${escapeHtml(studio.rulerMeasurement.distancePx)} px · ${escapeHtml(studio.rulerMeasurement.distanceMm)} mm)">⚖ Redresser (${escapeHtml(Number(studio.rulerMeasurement.straightenDeg || 0).toFixed(1))}°)</button>
                        ` : ''}
                        <button class="ps-chip-btn" id="ps-clear-counts-btn" title="Alt+Clic sur le canevas ajoute un repère de comptage numéroté (${escapeHtml((studio.countPins || []).length)})">🔢 Compteur (${escapeHtml((studio.countPins || []).length)})</button>
                    ` : ''}

                    <details class="ps-more-actions-popover">
                        <summary class="ps-chip-btn accent" title="Outils IA locaux, Filtres créatifs, Masquage cheveux &amp; Opérations de sélection (également disponibles dans les menus Sélection et Filtre en haut)">
                            ✨ IA, Filtres &amp; Sélection
                        </summary>
                        <div class="ps-ai-actions ps-popover-panel">
                            <div class="ps-pop-heading">Sélection et IA</div>
                            <button class="ps-chip-btn accent" id="ps-import-adobe-pack-btn" title="Importer nativement des packs Adobe : Pinceaux (.ABR), Nuanciers (.ACO / .ASE), Styles (.ASL), Actions (.ATN), Dégradés (.GRD) &amp; Motifs (.PAT)">
                                📦 Packs .ABR/.ACO/.ASL/.ATN/.GRD/.PAT
                            </button>
                            <button class="ps-chip-btn accent" id="ps-select-and-mask-btn" title="Ouvrir l'espace dédié « Sélectionner et Masquer » (Alpha Matting Cheveux/Fourrure, Rubylith &amp; Décontamination couleur)">
                                ✂️ Sélectionner et Masquer…
                            </button>
                            <button class="ps-chip-btn" id="ps-batch-processor-btn" title="Traitement par lot multi-images (Image Processor) &amp; exécution d'Actions .ATN">
                                ⚡ Lot / .ATN
                            </button>
                            <button class="ps-chip-btn accent" id="ps-ai-remove-bg-btn" title="Détourage IA heuristique local du sujet principal dans un masque non-destructif">
                                ✂ Détourer Sujet
                            </button>
                            <button class="ps-chip-btn" id="ps-ai-select-sky-btn" title="Sélection automatique du ciel et création d'un calque de réglage ciblé">
                                ☁ Isoler Ciel
                            </button>
                            <button class="ps-chip-btn" id="ps-freq-sep-btn" title="Séparation de Fréquences Portrait Pro : crée Basse Fréquence (Teint) + Dodge &amp; Burn 50% + Haute Fréquence (Texture)">
                                🧬 Séparation Fréq.
                            </button>
                            <button class="ps-chip-btn accent" id="ps-face-liquify-btn" title="Fluidité Visage Paramétrique (Yeux, Nez, Sourire, Mâchoire)">
                                😊 Fluidité Visage
                            </button>
                            <button class="ps-chip-btn" id="ps-bokeh-gallery-btn" title="Galerie de Flou Optique Physique &amp; Bokeh Polygonal à 6 / 8 / 9 lamelles (Iris, Tilt-Shift &amp; Spéculaire)">
                                ◎ Bokeh 6/8/9 Lamelles
                            </button>
                            <button class="ps-chip-btn" id="ps-vectorize-svg-btn" title="Vectoriser la sélection ou la silhouette du sujet en Tracé Bézier cubique éditable + export .SVG">
                                ✒ Vectoriser → .SVG
                            </button>
                            <button class="ps-chip-btn" id="ps-inpaint-btn" title="Remplissage intelligent d'après le contenu (Content-Aware Inpainting Shift+F5) sur la sélection active">
                                ✨ Inpaint Objet
                            </button>
                            <button class="ps-chip-btn" id="ps-outpaint-btn" title="Extension de Canevas Outpainting (+20%) avec synthèse multi-échelle des bords (Generative Uncrop local)">
                                ⛶ Outpaint +20%
                            </button>
                            <button class="ps-chip-btn" id="ps-ca-scale-btn" title="Mise à l'échelle basée sur le contenu (Content-Aware Scale · Seam Carving) protégeant les sujets et tons chairs">
                                ↔ Seam Scale
                            </button>
                            <button class="ps-chip-btn" id="ps-normal-map-btn" title="Générer une Carte de Normales 3D PBR (Sobel Tangent-Space Normal Map) à partir du relief du calque">
                                🔮 Normal Map 3D
                            </button>
                            <button class="ps-chip-btn accent" id="ps-bump-3d-btn" title="Studio d'Éclairage 3D sur Relief Blinn-Phong (Bump Channel + Reflets métalliques + Projecteur Kelvin)">
                                💡 Relief 3D
                            </button>
                            <select id="ps-live-shader-select" class="ps-select" style="width:155px;height:24px;font-size:10.5px;" title="Shader Procédural Live non-destructif sur le calque actif (P10)">
                                <option value="off" ${!activeLayer?.liveShader?.enabled ? 'selected' : ''}>🌀 Shader Live : Off</option>
                                ${PROCEDURAL_SHADER_PRESETS.map((sh) => `
                                    <option value="${escapeHtml(sh.id)}" ${activeLayer?.liveShader?.enabled && canonicalShaderPresetId(activeLayer?.liveShader?.presetId) === sh.id ? 'selected' : ''}>${escapeHtml(sh.label)}</option>
                                `).join('')}
                            </select>
                            <div class="ps-pop-heading">Filtres</div>
                            <button class="ps-chip-btn" id="ps-filter-autolevels-btn" title="Niveaux automatiques sur le calque actif (Edit Auto-Tone)">
                                ⚡ Auto-Niveaux
                            </button>
                            <button class="ps-chip-btn" id="ps-filter-sharpen-btn" title="Accentuation / Netteté Pro (Unsharp Mask) sur le calque actif">
                                ✦ Accentuation…
                            </button>
                            <button class="ps-chip-btn" id="ps-filter-blur-btn" title="Flou gaussien en direct sur le calque actif">
                                ◐ Flou gaussien…
                            </button>
                            <button class="ps-chip-btn" id="ps-filter-tiltshift-btn" title="Galerie d'effets de flou : Bascule / Décentrement (Tilt-Shift &amp; Bokeh optique)">
                                ◎ Tilt-Shift
                            </button>
                            <button class="ps-chip-btn" id="ps-filter-spotlight-btn" title="Éclairage 3D Directionnel Studio (Cône de projecteur)">
                                💡 Spotlight 3D
                            </button>
                            <button class="ps-chip-btn" id="ps-filter-highpass-btn" title="Crée un calque Passe-Haut (High Pass) en mode Incrustation (Overlay) pour renforcer les micro-détails">
                                ◈ Passe-Haut
                            </button>
                            <button class="ps-chip-btn" id="ps-filter-halation-btn" title="Halation Cinéma (lueur rouge-orangée autour des hautes lumières d'une pellicule tungstène)">
                                🔥 Halation
                            </button>
                            <button class="ps-chip-btn" id="ps-filter-denoise-btn" title="Réduction du bruit par filtre médian 3×3 préservant les bords">
                                🧹 Anti-Bruit
                            </button>
                            <button class="ps-chip-btn" id="ps-filter-grain-btn" title="Appliquer Grain Cinéma &amp; Vignettage sur le calque actif">
                                🎞 Grain
                            </button>
                            <button class="ps-chip-btn" id="ps-filter-warp-btn" title="Déformation de Perspective &amp; Grille Warp 3×3 (maillage &amp; épingles)">
                                🕸 Warp 3×3
                            </button>
                            <button class="ps-chip-btn" id="ps-vanishing-point-btn" title="Point de Fuite 3D (Vanishing Point) : projeter un plan perspectif architectural sur le calque actif">
                                📐 Point de Fuite 3D
                            </button>
                            <button class="ps-chip-btn" id="ps-filter-anamorphic-btn" title="Simulateur d'Objectifs Anamorphiques Cinéma 2.0× (Streak Flares Bleus &amp; Vignette Ovale)">
                                🎬 Anamorphique
                            </button>
                            <button class="ps-chip-btn" id="ps-focus-stack-btn" title="Empilement de Profondeur de Champ (Focus Stacking Macro) : fusionner les zones les plus nettes de la pile">
                                🔬 Focus Stack
                            </button>
                            <button class="ps-chip-btn" id="ps-median-stack-btn" title="Mode Médiane Anti-Touristes &amp; Anti-Bruit Temporel : fusionner la médiane statistique des calques">
                                ⏳ Pile Médiane
                            </button>
                            <button class="ps-chip-btn accent" id="ps-extract-palette-btn" title="Extraire la palette de couleurs dominantes du montage vers Kaona Suite &amp; Virage">
                                🎨 Extraire Palette
                            </button>
                            <button class="ps-chip-btn ${studio.quickMaskMode ? 'accent' : ''}" id="ps-quick-mask-btn" title="Mode Masque Rapide Rubylith rouge translucide (Q)">
                                🎭 Masque Rapide (Q)
                            </button>
                        </div>
                    </details>
                    ${studio.activeTool === 'pen' ? `
                        <button class="ps-chip-btn accent" id="ps-pen-to-sel-btn" title="Convertir le tracé Bézier de la Plume (${escapeHtml((studio.penPoints || []).length)} pts) en sélection">✒ Tracé → Sélection (${escapeHtml((studio.penPoints || []).length)})</button>
                        <button class="ps-chip-btn" id="ps-pen-stroke-btn" title="Tracer le contour du chemin Bézier avec le Pinceau sur le calque actif">✒ Contour Pinceau</button>
                        <button class="ps-chip-btn" id="ps-pen-clear-btn" title="Effacer les points de la Plume">✕ Effacer Tracé</button>
                    ` : ''}
                    ${studio.selectionMask ? `
                        <button class="ps-chip-btn" id="ps-expand-sel-btn" title="Dilater la sélection de 4 px (Select > Modify > Expand)">⊕ Dilater</button>
                        <button class="ps-chip-btn" id="ps-contract-sel-btn" title="Contracter la sélection de 4 px (Select > Modify > Contract)">⊖ Contracter</button>
                        <button class="ps-chip-btn" id="ps-border-sel-btn" title="Convertir en bordure de sélection de 6 px (Select > Modify > Border)">◎ Bordure</button>
                        <button class="ps-chip-btn" id="ps-feather-selection-btn" title="Adoucir le contour de la sélection de 8 px (Feather)">◐ Adoucir</button>
                        <button class="ps-chip-btn" id="ps-invert-selection-btn" title="Inverser la sélection (Ctrl+Shift+I)">⇄ Inverser</button>
                        <button class="ps-chip-btn" id="ps-clear-selection-btn" title="Désélectionner (Ctrl+D)">✕ Désélectionner</button>
                    ` : (studio.lastSelectionMask ? `
                        <button class="ps-chip-btn accent" id="ps-reselect-btn" title="Resélectionner la dernière sélection (Ctrl+Shift+D)">↺ Resélectionner</button>
                    ` : '')}
                </div>

                <div class="ps-options-right">
                    ${studio.freeTransform ? `
                        <span class="ps-transform-hint" title="Entrée valide, Échap annule · Shift garde (ou libère) les proportions · glisser hors du cadre pour pivoter">Transformation</span>
                        <button class="ps-chip-btn ps-icon-chip" id="ps-cancel-transform-btn" title="Annuler la transformation (Échap)" aria-label="Annuler la transformation">${iconSvg('x', { size: 14 })}</button>
                        <button class="ps-chip-btn ps-icon-chip primary" id="ps-commit-transform-btn" title="Valider la transformation (Entrée)" aria-label="Valider la transformation">${iconSvg('check', { size: 14 })}</button>
                        <span class="ps-sep"></span>
                    ` : ''}
                    <button class="ps-chip-btn" id="ps-undo-btn" ${studio.history.length <= 1 ? 'disabled' : ''} title="Annuler (Ctrl+Z)" aria-label="Annuler">${iconSvg('undo', { size: 14 })}</button>
                    <button class="ps-chip-btn" id="ps-redo-btn" ${studio.redoStack.length === 0 ? 'disabled' : ''} title="Rétablir (Ctrl+Y)" aria-label="Rétablir">${iconSvg('redo', { size: 14 })}</button>
                    <button class="ps-chip-btn ${studio.dirty ? 'accent' : ''}" id="ps-save-inplace-btn" title="Enregistrer sur place (Ctrl+S / ⌘S) — écriture atomique sans réouverture de boîte de dialogue">
                        ${iconSvg('save', { size: 14 })} ${studio.dirty ? 'Enregistrer' : (studio.savedAtLabel ? `Enregistré · ${escapeHtml(studio.savedAtLabel)}` : 'Enregistrer')}
                    </button>
                    <details class="ps-more-actions-popover ps-align-right">
                        <summary class="ps-chip-btn" title="Exports multi-formats (.PSD, .ORA, TIFF 16b, .EXR 32b, .PDF, @1x/@2x/@3x), Actions .ATN &amp; Plans de travail">
                            📤 Exports &amp; Actions
                        </summary>
                        <div class="ps-ai-actions ps-popover-panel ps-popover-right">
                            <div class="ps-pop-heading">Exporter</div>
                            <button class="ps-chip-btn" id="ps-import-svg-btn" title="Importer un fichier .SVG en vrais calques vectoriels Bézier et textes éditables">✒ Importer .SVG</button>
                            <button class="ps-chip-btn" id="ps-save-psd-btn" title="Exporter toute la pile de calques en vrai fichier .PSD (8-bit ou 16-bit)">💾 .PSD</button>
                            <button class="ps-chip-btn" id="ps-save-ora-btn" title="Exporter la pile multi-calques en OpenRaster (.ORA compatible GIMP / Krita / Affinity)">💾 .ORA</button>
                            <button class="ps-chip-btn" id="ps-save-tiff16-btn" title="Exporter en TIFF 16-bit non-compressé sans perte (Uint16 0..65535)">💾 TIFF 16b</button>
                            <button class="ps-chip-btn" id="ps-save-exr32-btn" title="Exporter en OpenEXR 32-bit / Half-Float linéaire (.EXR)">💾 .EXR 32b</button>
                            <button class="ps-chip-btn" id="ps-save-pdf-vec-btn" title="Exporter en .PDF 1.4 Vectoriel Hybride (courbes Bézier &amp; textes sélectionnables)">📄 .PDF</button>
                            <button class="ps-chip-btn" id="ps-multiscale-export-btn" title="Exporteur d'Actifs Multi-Échelles @1x / @2x / @3x (.webp, .png, .jpg) &amp; Tranches">📦 @1x/@2x/@3x</button>
                            <button class="ps-chip-btn" id="ps-direct-print-btn" title="Imprimer directement vers l'imprimante système avec marges, format papier et repères de coupe (Ctrl+P)">🖨️ Imprimer</button>
                            <button class="ps-chip-btn accent" id="ps-send-kaona-create-btn" title="Envoyer chaque calque comme piste PNG indépendante dans la Timeline d’Animate">🎬 Animate</button>
                            <div class="ps-pop-heading">Plans de travail et modèles</div>
                            <select id="ps-artboard-select" class="ps-select" style="width:132px;height:26px;font-size:11px;" title="Table de Montage Multi-Plans de Travail (Artboards : Diptyques, Triptyques &amp; Carrousels)">
                                <option value="single" ${(studio.artboardLayout || 'single') === 'single' ? 'selected' : ''}>▢ 1 Plan Unique</option>
                                <option value="diptych-2" ${studio.artboardLayout === 'diptych-2' ? 'selected' : ''}>◫ Diptyque (2 Plans)</option>
                                <option value="triptych-3" ${studio.artboardLayout === 'triptych-3' ? 'selected' : ''}>⫴ Triptyque (3 Plans)</option>
                                <option value="carousel-4" ${studio.artboardLayout === 'carousel-4' ? 'selected' : ''}>⊞ Carrousel (4 Plans)</option>
                            </select>
                            <select id="ps-template-select" class="ps-select" style="width:150px;height:26px;font-size:11px;" title="Générer une composition multi-calques .PSD complète avec styles fx et masques">
                                <option value="">✨ Modèles .PSD…</option>
                                ${STUDIO_PSD_TEMPLATES.map((tpl) => `
                                    <option value="${escapeHtml(tpl.id)}">${escapeHtml(tpl.label)}</option>
                                `).join('')}
                            </select>
                            <button class="ps-chip-btn" id="ps-exploded-sheet-btn" title="Générer une planche de présentation « Décomposition des Calques .PSD » dans le catalogue">🖼 Planche .PSD</button>
                            <div class="ps-pop-heading">Actions</div>
                            <button class="ps-chip-btn ${studio.actionRecorder?.recording ? 'accent' : ''}" id="ps-action-rec-btn" title="${studio.actionRecorder?.recording ? 'Arrêter et sauvegarder l’action en cours' : 'Enregistrer en direct une Action Studio réutilisable'}">
                                ${studio.actionRecorder?.recording ? `■ Stop (${escapeHtml(studio.actionRecorder.currentSteps.length)})` : '● Rec'}
                            </button>
                            <select id="ps-action-play-select" class="ps-select" style="width:126px;height:26px;font-size:10.5px;" title="Sélectionner une Action enregistrée à rejouer">
                                ${(studio.actionRecorder?.actions || []).map((a) => `
                                    <option value="${escapeHtml(a.id)}">${escapeHtml(a.name)} (${escapeHtml((a.steps || []).length)})</option>
                                `).join('')}
                            </select>
                            <button class="ps-chip-btn" id="ps-action-play-btn" title="Rejouer l'Action sélectionnée sur le calque actif">▶</button>
                            <button class="ps-chip-btn" id="ps-action-export-atn-btn" title="Exporter vos actions enregistrées en fichier binaire .ATN">.ATN</button>
                        </div>
                    </details>
                    <button class="ps-chip-btn primary" id="ps-send-to-catalog-btn" title="Enregistrer ce montage aplati comme nouvelle variante dans le Catalogue Chambre Noire">
                        ✦ Au Catalogue
                    </button>
                </div>
            </div>

            <!-- Zone principale 3 colonnes : Toolbox flottante | Canevas Damier | Inspecteur & Pile de Calques -->
            <div class="ps-workspace">
                <aside class="ps-toolbox" aria-label="Outils Atelier Calques">
                    ${(() => {
                        const activeKey = activeToolMeta?.key || '';
                        return STUDIO_TOOLS.filter((tool) => {
                            if (studio.activeTool === tool.id) return true;
                            if (tool.hiddenInCompactDock) return false;
                            // Si un sous-outil du même raccourci est actif, laisser le sous-outil occuper l'emplacement !
                            if (tool.key && tool.key === activeKey && activeToolMeta?.hiddenInCompactDock) return false;
                            return true;
                        }).map((tool) => {
                            const shownKey = displayedToolKey(tool);
                            return `
                            <button class="ps-tool-btn ${studio.activeTool === tool.id ? 'active' : ''}"
                                    data-ps-tool="${escapeHtml(tool.id)}"
                                    title="${escapeHtml(tool.label)}${shownKey ? ` (${escapeHtml(shownKey)})` : ''} · clic droit : sous-outils et raccourci">
                                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${tool.svg}</svg>
                                <span class="ps-tool-key" aria-hidden="true">${escapeHtml(shownKey)}</span>
                                ${tool.hasFlyout || tool.hiddenInCompactDock ? '<span class="ps-flyout-corner" aria-hidden="true">◢</span>' : ''}
                            </button>
                        `;
                        }).join('');
                    })()}

                    <div class="ps-swatch-dock" title="Couleurs de premier plan et d'arrière-plan · D : noir et blanc · X : permuter">
                        <label class="ps-swatch fg" style="background:${escapeHtml(studio.fgColor)};" title="Couleur de premier plan">
                            <input type="color" id="ps-fg-color-input" value="${escapeHtml(studio.fgColor)}" />
                        </label>
                        <label class="ps-swatch bg" style="background:${escapeHtml(studio.bgColor)};" title="Couleur d'arrière-plan">
                            <input type="color" id="ps-bg-color-input" value="${escapeHtml(studio.bgColor)}" />
                        </label>
                        <button type="button" class="ps-reset-colors-btn" id="ps-reset-colors-btn" title="Noir et blanc par défaut (D)" aria-label="Couleurs par défaut"><i></i><i></i></button>
                        <button type="button" class="ps-swap-colors-btn" id="ps-swap-colors-btn" title="Permuter (X)" aria-label="Permuter les couleurs"><svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9V5.5A2.5 2.5 0 0 1 5.5 3H9"/><path d="M7.5 1.5 9 3 7.5 4.5M1.5 7.5 3 9l1.5-1.5"/></svg></button>
                    </div>
                    ${(() => {
                        const [fr, fg, fb] = hexToRgba(studio.fgColor || '#dfd57c', 1);
                        const cs = convertRgbToAllSpaces({ r: fr, g: fg, b: fb });
                        return `
                            <button type="button" class="ps-color-readout-mini" id="ps-copy-fg-hex-btn" data-hex="${escapeHtml(cs.hex)}" title="${escapeHtml(cs.hex)} · RVB ${escapeHtml(cs.rgb.r)}, ${escapeHtml(cs.rgb.g)}, ${escapeHtml(cs.rgb.b)} · TSL ${escapeHtml(cs.hsb.h)}°, ${escapeHtml(cs.hsb.s)} %, ${escapeHtml(cs.hsb.b)} % · Lab ${escapeHtml(cs.lab.l)}, ${escapeHtml(cs.lab.a)}, ${escapeHtml(cs.lab.b)} — clic : copier le code">${escapeHtml(cs.hex.replace('#', '').toUpperCase())}</button>
                        `;
                    })()}
                    <button type="button" class="ps-tool-btn ps-settings-tool-btn" id="open-settings-btn" aria-label="Paramètres" title="Paramètres (Ctrl+,)">
                        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <circle cx="8" cy="8" r="2.3" stroke="currentColor" stroke-width="1.4" />
                            <path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                        </svg>
                    </button>
                </aside>

                <main class="ps-canvas-stage tool-${escapeHtml(studio.activeTool || '')} ${studio.showRulers ? 'has-rulers' : ''}" id="ps-canvas-stage">
                    ${studio.showRulers ? `
                        <canvas class="ps-rulers-canvas" id="ps-rulers-canvas"></canvas>
                        <div class="ps-ruler-hit-corner" id="ps-ruler-unit-btn" title="Unité des règles (clic) · clic droit : options"></div>
                        <div class="ps-ruler-hit-h" id="ps-ruler-hit-h" title="Glisser vers le bas : repère horizontal · clic droit : options"></div>
                        <div class="ps-ruler-hit-v" id="ps-ruler-hit-v" title="Glisser vers la droite : repère vertical · clic droit : options"></div>
                    ` : ''}
                    <div class="ps-canvas-meta-pill">
                        <span><strong>${escapeHtml(studio.docName)}</strong></span>
                        <span>·</span>
                        <span>${escapeHtml(studio.width)} × ${escapeHtml(studio.height)} px · ${escapeHtml(studio.bitDepth || 8)}-bit ${escapeHtml((studio.colorMode || 'rgb').toUpperCase())}</span>
                        <span>·</span>
                        <span>${escapeHtml(studio.layers.length)} calque${studio.layers.length > 1 ? 's' : ''}</span>
                        <span>·</span>
                        <button class="ps-zoom-mini" id="ps-zoom-out-btn">−</button>
                        <span data-ps-zoom-label>${escapeHtml(Math.round((studio.zoom || 1) * 100))}%</span>
                        <button class="ps-zoom-mini" id="ps-zoom-in-btn">+</button>
                        <button class="ps-zoom-mini" id="ps-zoom-fit-btn">100%</button>
                    </div>

                    <div class="ps-checkerboard-frame" id="ps-checkerboard-frame">
                        <canvas id="ps-composite-canvas"></canvas>
                        <canvas id="ps-overlay-canvas"></canvas>
                        <textarea class="ps-live-canvas-textarea" id="ps-live-text-editor" spellcheck="false" style="display:none;"></textarea>
                    </div>
                </main>

                <aside class="ps-right-dock">
                    <!-- Propriétés contextuelles du calque sélectionné -->
                    <div class="ps-panel-card">
                        <div class="ps-card-header">
                            <span>PROPRIÉTÉS DU CALQUE</span>
                            <span class="ps-badge-subtle">${activeLayer ? escapeHtml(activeLayer.kind.toUpperCase()) : 'AUCUN'}</span>
                        </div>
                        <div class="ps-card-body">
                            ${!activeLayer ? `
                                <div class="ps-empty-note">Sélectionne ou crée un calque.</div>
                            ` : `
                                <div class="ps-prop-row">
                                    <label>Nom</label>
                                    <input type="text" id="ps-layer-name-input" class="ps-text-input" value="${escapeHtml(activeLayer.name)}" />
                                </div>
                                ${activeLayer.kind !== 'adjustment' ? `
                                    <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px;">
                                        <button type="button" class="ps-chip-btn ${activeLayer.cameraRawFilter ? 'accent' : ''}" id="ps-prop-raw-filter-btn" style="flex:1;justify-content:center;height:24px;font-size:10.5px;" title="Ouvrir le Filtre RAW non-destructif sur ce calque (Ctrl+Shift+A)">
                                            🎞️ Filtre RAW${activeLayer.cameraRawFilter ? ' ●' : '…'}
                                        </button>
                                        ${activeLayer.cameraRawFilter ? `
                                            <button type="button" class="ps-chip-btn" id="ps-reset-raw-filter-btn" style="height:24px;font-size:10.5px;" title="Réinitialiser le filtre RAW de ce calque">✕</button>
                                        ` : ''}
                                        ${activeLayer.kind === 'text' ? `
                                            <button type="button" class="ps-chip-btn accent" id="ps-edit-text-on-canvas-btn" style="width:100%;justify-content:center;height:23px;font-size:10.5px;" title="Éditer le texte directement sur le canevas (ou double-cliquer sur le texte)">
                                                ✎ Éditer directement sur le canevas (Double-clic)
                                            </button>
                                        ` : ''}
                                    </div>
                                ` : ''}

                                ${activeLayer.kind === 'adjustment' && activeLayer.adjustment ? `
                                    <div class="ps-prop-row">
                                        <label>Type</label>
                                        <select id="ps-adj-type-select" class="ps-select">
                                            <option value="brightness-contrast" ${activeLayer.adjustment.adjustmentType === 'brightness-contrast' ? 'selected' : ''}>Luminosité / Contraste</option>
                                            <option value="levels-curves" ${activeLayer.adjustment.adjustmentType === 'levels-curves' ? 'selected' : ''}>Niveaux & Gamma</option>
                                            <option value="vibrance-hsl" ${activeLayer.adjustment.adjustmentType === 'vibrance-hsl' ? 'selected' : ''}>Vibrance & Balance</option>
                                            <option value="selective-color" ${activeLayer.adjustment.adjustmentType === 'selective-color' ? 'selected' : ''}>Correction Sélective CMJN (selc)</option>
                                            <option value="channel-mixer" ${activeLayer.adjustment.adjustmentType === 'channel-mixer' ? 'selected' : ''}>Mélangeur de Canaux / Aerochrome (mixr)</option>
                                            <option value="photo-filter" ${activeLayer.adjustment.adjustmentType === 'photo-filter' ? 'selected' : ''}>Filtre Photo Optique (phfl)</option>
                                            <option value="gradient-map" ${activeLayer.adjustment.adjustmentType === 'gradient-map' ? 'selected' : ''}>Courbe de Transfert (Gradient Map)</option>
                                            <option value="posterize-threshold" ${activeLayer.adjustment.adjustmentType === 'posterize-threshold' ? 'selected' : ''}>Isohélie Graphique (Posterize)</option>
                                            <option value="color-lookup" ${activeLayer.adjustment.adjustmentType === 'color-lookup' ? 'selected' : ''}>Table de Correspondance 3D LUT (.CUBE / clup)</option>
                                            <option value="bw-film" ${activeLayer.adjustment.adjustmentType === 'bw-film' ? 'selected' : ''}>Noir & Blanc Argentique</option>
                                            <option value="invert" ${activeLayer.adjustment.adjustmentType === 'invert' ? 'selected' : ''}>Négatif / Inversion</option>
                                        </select>
                                    </div>
                                    ${activeLayer.adjustment.adjustmentType === 'color-lookup' ? `
                                        <div class="ps-prop-row" style="margin-bottom:6px;">
                                            <label>Look 3D LUT</label>
                                            <select id="ps-adj-lut-select" class="ps-select">
                                                ${BUNDLED_LOOKS.filter((lk) => lk.id !== 'none').map((lk) => `
                                                    <option value="${escapeHtml(lk.id)}" ${(activeLayer.adjustment.lutId || 'kaona-cinema') === lk.id ? 'selected' : ''}>${escapeHtml(lk.name)}</option>
                                                `).join('')}
                                            </select>
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Intensité 3D LUT</span><strong>${escapeHtml(activeLayer.adjustment.lutIntensity ?? 85)}%</strong></div>
                                            <input type="range" data-ps-adj="lutIntensity" min="0" max="100" value="${escapeHtml(activeLayer.adjustment.lutIntensity ?? 85)}" />
                                        </div>
                                    ` : ''}
                                    ${activeLayer.adjustment.adjustmentType === 'selective-color' ? `
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Rouges · Cyan</span><strong>${escapeHtml(activeLayer.adjustment.redsCyan || 0)}%</strong></div>
                                            <input type="range" data-ps-adj="redsCyan" min="-100" max="100" value="${escapeHtml(activeLayer.adjustment.redsCyan || 0)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Rouges · Magenta</span><strong>${escapeHtml(activeLayer.adjustment.redsMagenta || 0)}%</strong></div>
                                            <input type="range" data-ps-adj="redsMagenta" min="-100" max="100" value="${escapeHtml(activeLayer.adjustment.redsMagenta || 0)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Rouges · Jaune</span><strong>${escapeHtml(activeLayer.adjustment.redsYellow || 0)}%</strong></div>
                                            <input type="range" data-ps-adj="redsYellow" min="-100" max="100" value="${escapeHtml(activeLayer.adjustment.redsYellow || 0)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Cyans · Cyan</span><strong>${escapeHtml(activeLayer.adjustment.cyansCyan || 0)}%</strong></div>
                                            <input type="range" data-ps-adj="cyansCyan" min="-100" max="100" value="${escapeHtml(activeLayer.adjustment.cyansCyan || 0)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Neutres · Noir</span><strong>${escapeHtml(activeLayer.adjustment.neutralsBlack || 0)}%</strong></div>
                                            <input type="range" data-ps-adj="neutralsBlack" min="-100" max="100" value="${escapeHtml(activeLayer.adjustment.neutralsBlack || 0)}" />
                                        </div>
                                    ` : ''}
                                    ${activeLayer.adjustment.adjustmentType === 'channel-mixer' ? `
                                        <div style="margin-bottom:6px;display:flex;gap:4px;">
                                            <button class="ps-chip-btn accent" id="ps-adj-infrared-btn" style="height:21px;font-size:10px;">🌸 Preset Infrarouge fausses couleurs</button>
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Canal Rouge ← Rouge</span><strong>${escapeHtml(activeLayer.adjustment.redInRed ?? 100)}%</strong></div>
                                            <input type="range" data-ps-adj="redInRed" min="-100" max="200" value="${escapeHtml(activeLayer.adjustment.redInRed ?? 100)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Canal Rouge ← Vert</span><strong>${escapeHtml(activeLayer.adjustment.greenInRed ?? 0)}%</strong></div>
                                            <input type="range" data-ps-adj="greenInRed" min="-100" max="200" value="${escapeHtml(activeLayer.adjustment.greenInRed ?? 0)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Canal Bleu ← Bleu</span><strong>${escapeHtml(activeLayer.adjustment.blueInBlue ?? 100)}%</strong></div>
                                            <input type="range" data-ps-adj="blueInBlue" min="-100" max="200" value="${escapeHtml(activeLayer.adjustment.blueInBlue ?? 100)}" />
                                        </div>
                                    ` : ''}
                                    ${activeLayer.adjustment.adjustmentType === 'photo-filter' ? `
                                        <div class="ps-prop-row" style="margin-bottom:6px;">
                                            <label>Filtre Optique</label>
                                            <input type="color" id="ps-adj-phfl-color" class="ps-color-wide" value="${escapeHtml(activeLayer.adjustment.filterColor || '#ec8a00')}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Densité Optique</span><strong>${escapeHtml(activeLayer.adjustment.density ?? 28)}%</strong></div>
                                            <input type="range" data-ps-adj="density" min="0" max="100" value="${escapeHtml(activeLayer.adjustment.density ?? 28)}" />
                                        </div>
                                    ` : ''}
                                    ${activeLayer.adjustment.adjustmentType === 'gradient-map' ? `
                                        <div class="ps-prop-grid-2" style="margin-bottom:6px;">
                                            <div>
                                                <label class="ps-mini-lbl">Ombres</label>
                                                <input type="color" id="ps-adj-grad-shadow" class="ps-color-wide" value="${escapeHtml(activeLayer.adjustment.shadowColor || '#0b0e18')}" />
                                            </div>
                                            <div>
                                                <label class="ps-mini-lbl">Hautes Lumières</label>
                                                <input type="color" id="ps-adj-grad-high" class="ps-color-wide" value="${escapeHtml(activeLayer.adjustment.highlightColor || '#dfd57c')}" />
                                            </div>
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Intensité Transfert</span><strong>${escapeHtml(activeLayer.adjustment.blendStrength ?? 85)}%</strong></div>
                                            <input type="range" data-ps-adj="blendStrength" min="10" max="100" value="${escapeHtml(activeLayer.adjustment.blendStrength ?? 85)}" />
                                        </div>
                                    ` : ''}
                                    ${activeLayer.adjustment.adjustmentType === 'posterize-threshold' ? `
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Niveaux d'Isohélie</span><strong>${escapeHtml(activeLayer.adjustment.levels || 5)}</strong></div>
                                            <input type="range" data-ps-adj="levels" min="2" max="16" value="${escapeHtml(activeLayer.adjustment.levels || 5)}" />
                                        </div>
                                    ` : ''}
                                    ${activeLayer.adjustment.adjustmentType === 'brightness-contrast' ? `
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Luminosité</span><strong>${escapeHtml(activeLayer.adjustment.brightness || 0)}</strong></div>
                                            <input type="range" data-ps-adj="brightness" min="-100" max="100" value="${escapeHtml(activeLayer.adjustment.brightness || 0)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Contraste</span><strong>${escapeHtml(activeLayer.adjustment.contrast || 0)}</strong></div>
                                            <input type="range" data-ps-adj="contrast" min="-100" max="100" value="${escapeHtml(activeLayer.adjustment.contrast || 0)}" />
                                        </div>
                                    ` : ''}
                                    ${activeLayer.adjustment.adjustmentType === 'levels-curves' ? `
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Point Noir</span><strong>${escapeHtml(activeLayer.adjustment.inBlack || 0)}</strong></div>
                                            <input type="range" data-ps-adj="inBlack" min="0" max="180" value="${escapeHtml(activeLayer.adjustment.inBlack || 0)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Gamma Tons Moyens</span><strong>${escapeHtml(Number(activeLayer.adjustment.gamma || 1).toFixed(2))}</strong></div>
                                            <input type="range" data-ps-adj="gamma" min="0.3" max="2.5" step="0.05" value="${escapeHtml(activeLayer.adjustment.gamma || 1)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Point Blanc</span><strong>${escapeHtml(activeLayer.adjustment.inWhite ?? 255)}</strong></div>
                                            <input type="range" data-ps-adj="inWhite" min="80" max="255" value="${escapeHtml(activeLayer.adjustment.inWhite ?? 255)}" />
                                        </div>
                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;margin-top:6px;">
                                            <span style="font-size:9.5px;color:var(--text-muted);font-weight:600;">3 PIPETTES :</span>
                                            <div style="display:flex;gap:3px;">
                                                <button type="button" class="ps-chip-btn ${studio.levelsEyedropperTarget === 'black' ? 'accent' : ''}" data-ps-levels-eyedropper="black" style="height:21px;font-size:9.5px;padding:0 6px;" title="Cliquer un point sombre sur le canevas pour étalonner le Point Noir">⬛ Noir</button>
                                                <button type="button" class="ps-chip-btn ${studio.levelsEyedropperTarget === 'gray' ? 'accent' : ''}" data-ps-levels-eyedropper="gray" style="height:21px;font-size:9.5px;padding:0 6px;" title="Cliquer un gris neutre sur le canevas pour supprimer une dominante">◼ Gris</button>
                                                <button type="button" class="ps-chip-btn ${studio.levelsEyedropperTarget === 'white' ? 'accent' : ''}" data-ps-levels-eyedropper="white" style="height:21px;font-size:9.5px;padding:0 6px;" title="Cliquer un point clair sur le canevas pour étalonner le Point Blanc">⬜ Blanc</button>
                                            </div>
                                        </div>
                                        <div style="margin-top:7px;padding-top:6px;border-top:1px dashed rgba(255,255,255,0.08);">
                                            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
                                                <span style="font-size:9.5px;color:var(--accent);font-weight:700;">✎ COURBE AU CRAYON (256 LUT)</span>
                                                <div style="display:flex;gap:3px;">
                                                    <button type="button" class="ps-mini-icon-btn" id="ps-smooth-pencil-curve-btn" style="width:auto;padding:0 5px;font-size:9px;" title="Lisser la courbe dessinée au crayon (Smooth)">Lisser</button>
                                                    <button type="button" class="ps-mini-icon-btn" id="ps-reset-pencil-curve-btn" style="width:auto;padding:0 5px;font-size:9px;" title="Réinitialiser la courbe au crayon">Reset</button>
                                                </div>
                                            </div>
                                            <canvas id="ps-pencil-curve-canvas" width="224" height="104" style="width:100%;height:104px;border-radius:6px;border:1px solid rgba(255,255,255,0.12);background:#0c0f17;cursor:crosshair;" title="Dessine librement ta courbe tonale 256 valeurs à la souris ou au stylet !"></canvas>
                                        </div>
                                    ` : ''}
                                    ${activeLayer.adjustment.adjustmentType === 'vibrance-hsl' ? `
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Vibrance</span><strong>${escapeHtml(activeLayer.adjustment.vibrance || 0)}</strong></div>
                                            <input type="range" data-ps-adj="vibrance" min="-100" max="100" value="${escapeHtml(activeLayer.adjustment.vibrance || 0)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Saturation</span><strong>${escapeHtml(activeLayer.adjustment.saturation || 0)}</strong></div>
                                            <input type="range" data-ps-adj="saturation" min="-100" max="100" value="${escapeHtml(activeLayer.adjustment.saturation || 0)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Température</span><strong>${escapeHtml(activeLayer.adjustment.temperature || 0)}</strong></div>
                                            <input type="range" data-ps-adj="temperature" min="-100" max="100" value="${escapeHtml(activeLayer.adjustment.temperature || 0)}" />
                                        </div>
                                    ` : ''}
                                    ${activeLayer.adjustment.adjustmentType === 'bw-film' ? `
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Filtre Rouge</span><strong>${escapeHtml(activeLayer.adjustment.redWeight ?? 40)}%</strong></div>
                                            <input type="range" data-ps-adj="redWeight" min="0" max="100" value="${escapeHtml(activeLayer.adjustment.redWeight ?? 40)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Contraste N&B</span><strong>${escapeHtml(activeLayer.adjustment.contrast || 0)}</strong></div>
                                            <input type="range" data-ps-adj="contrast" min="-60" max="80" value="${escapeHtml(activeLayer.adjustment.contrast || 0)}" />
                                        </div>
                                    ` : ''}
                                ` : ''}

                                ${activeLayer.kind === 'text' && activeLayer.textData ? `
                                    <div class="ps-prop-row" style="align-items:flex-start;">
                                        <label>Texte</label>
                                        <textarea id="ps-text-content-input" class="ps-text-input" rows="2">${escapeHtml(activeLayer.textData.text)}</textarea>
                                    </div>
                                    <div class="ps-prop-row" style="gap:4px;">
                                        <label>Police</label>
                                        <select id="ps-text-font-select" class="ps-select" style="flex:1;">
                                            <option value="Kaona Inter, Inter, sans-serif" ${(activeLayer.textData.fontFamily || '').includes('Inter') ? 'selected' : ''}>Kaona Inter (Variable)</option>
                                            <option value="Georgia, 'Times New Roman', serif" ${(activeLayer.textData.fontFamily || '').includes('Georgia') ? 'selected' : ''}>Georgia Fine-Art Serif</option>
                                            <option value="'Playfair Display', Didot, serif" ${(activeLayer.textData.fontFamily || '').includes('Playfair') ? 'selected' : ''}>Didot / Éditorial Luxe</option>
                                            <option value="'JetBrains Mono', Consolas, monospace" ${(activeLayer.textData.fontFamily || '').includes('Mono') ? 'selected' : ''}>JetBrains Mono Labo</option>
                                            <option value="Impact, 'Arial Black', sans-serif" ${(activeLayer.textData.fontFamily || '').includes('Impact') ? 'selected' : ''}>Impact Affiche Cinéma</option>
                                            ${(studio.systemFonts || []).map((fn) => `
                                                <option value="${escapeHtml(fn)}" ${activeLayer.textData.fontFamily === fn ? 'selected' : ''}>🔤 ${escapeHtml(fn)}</option>
                                            `).join('')}
                                        </select>
                                        <button type="button" class="ps-chip-btn accent" id="ps-load-fonts-btn" style="height:24px;padding:0 6px;font-size:9.5px;" title="Scanner les polices installées sur l'OS ou importer un fichier .TTF / .OTF / .WOFF2">Polices OS / .TTF</button>
                                    </div>
                                    <div class="ps-prop-grid-2">
                                        <div>
                                            <label class="ps-mini-lbl">Corps (px)</label>
                                            <input type="number" id="ps-text-size-input" class="ps-text-input" min="10" max="320" value="${escapeHtml(activeLayer.textData.fontSize || 64)}" />
                                        </div>
                                        <div>
                                            <label class="ps-mini-lbl">Couleur</label>
                                            <input type="color" id="ps-text-color-input" class="ps-color-wide" value="${escapeHtml(activeLayer.textData.color || '#ffffff')}" />
                                        </div>
                                    </div>
                                    <div class="ps-prop-grid-2" style="margin-top:5px;">
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Graisse (wght)</span><strong>${escapeHtml(activeLayer.textData.variableWeight ?? 700)}</strong></div>
                                            <input type="range" id="ps-text-var-wght" min="100" max="900" step="25" value="${escapeHtml(activeLayer.textData.variableWeight ?? 700)}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Chasse (wdth)</span><strong>${escapeHtml(activeLayer.textData.variableWidth ?? 100)}%</strong></div>
                                            <input type="range" id="ps-text-var-wdth" min="75" max="125" value="${escapeHtml(activeLayer.textData.variableWidth ?? 100)}" />
                                        </div>
                                    </div>
                                    <div class="ps-prop-grid-2" style="margin-top:4px;">
                                        <div>
                                            <label class="ps-mini-lbl">Crénage (Kerning)</label>
                                            <select id="ps-text-kerning-select" class="ps-select">
                                                <option value="metric" ${(activeLayer.textData.kerningMode || 'metric') === 'metric' ? 'selected' : ''}>Métrique OpenType</option>
                                                <option value="optical" ${activeLayer.textData.kerningMode === 'optical' ? 'selected' : ''}>✦ Optique (AV/To/WA)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label class="ps-mini-lbl">Approche (px)</label>
                                            <input type="number" id="ps-text-tracking-input" class="ps-text-input" min="-20" max="120" step="0.5" value="${escapeHtml(activeLayer.textData.letterSpacing ?? 4)}" />
                                        </div>
                                    </div>
                                    <div class="ps-prop-grid-2" style="margin-top:4px;">
                                        <div>
                                            <label class="ps-mini-lbl">Interligne (×)</label>
                                            <input type="number" id="ps-text-leading-input" class="ps-text-input" min="0.7" max="3.0" step="0.05" value="${escapeHtml(Number(activeLayer.textData.lineHeight ?? 1.18).toFixed(2))}" />
                                        </div>
                                        <div>
                                            <label class="ps-mini-lbl">Esp. Paragraphe</label>
                                            <input type="number" id="ps-text-para-input" class="ps-text-input" min="0" max="140" step="2" value="${escapeHtml(activeLayer.textData.paragraphSpacing ?? 0)}" />
                                        </div>
                                    </div>
                                    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:5px;gap:6px;">
                                        <label class="ps-check-row" style="margin:0;">
                                            <input type="checkbox" id="ps-text-ligatures-chk" ${activeLayer.textData.ligatures !== false ? 'checked' : ''} />
                                            <span>Ligatures OpenType (fi, fl)</span>
                                        </label>
                                        <label class="ps-mini-lbl" style="display:flex;align-items:center;gap:4px;margin:0;">
                                            <span>Slant</span>
                                            <input type="range" id="ps-text-var-slnt" min="-15" max="0" value="${escapeHtml(activeLayer.textData.variableSlant ?? 0)}" style="width:52px;" />
                                        </label>
                                    </div>
                                    <div class="ps-prop-row" style="margin-top:6px;">
                                        <label>Warp Text</label>
                                        <select id="ps-text-warp-select" class="ps-select" title="15 enveloppes de déformation typographique (Warp Text)">
                                            ${TEXT_WARP_STYLES.map((ws) => `
                                                <option value="${escapeHtml(ws.id)}" ${(activeLayer.textData.warpStyle || 'none') === ws.id ? 'selected' : ''}>${escapeHtml(ws.label)}</option>
                                            `).join('')}
                                        </select>
                                    </div>
                                    ${(activeLayer.textData.warpStyle || 'none') !== 'none' ? `
                                        <div class="ps-slider-group" style="margin-top:4px;">
                                            <div class="ps-slider-head"><span>Courbure Warp (Bend)</span><strong>${escapeHtml(activeLayer.textData.warpBend ?? 35)}%</strong></div>
                                            <input type="range" id="ps-text-warp-bend" min="-100" max="100" value="${escapeHtml(activeLayer.textData.warpBend ?? 35)}" />
                                        </div>
                                    ` : ''}
                                    <div class="ps-prop-row" style="margin-top:6px;">
                                        <label>Tracé Courbe</label>
                                        <select id="ps-text-curve-select" class="ps-select" title="Texte sur Tracé Bézier / Circulaire (Type on a Path)">
                                            <option value="none" ${(activeLayer.textData.curvedPath || 'none') === 'none' ? 'selected' : ''}>Ligne Droite Standard</option>
                                            <option value="arc-top" ${activeLayer.textData.curvedPath === 'arc-top' ? 'selected' : ''}>⌒ Arc Supérieur (Cintré)</option>
                                            <option value="arc-bottom" ${activeLayer.textData.curvedPath === 'arc-bottom' ? 'selected' : ''}>⌣ Arc Inférieur (Sourire)</option>
                                            <option value="circle-seal" ${activeLayer.textData.curvedPath === 'circle-seal' ? 'selected' : ''}>◯ Sceau Circulaire Galerie</option>
                                            <option value="bezier-custom" ${activeLayer.textData.curvedPath === 'bezier-custom' ? 'selected' : ''}>✒ Sur Tracé Bézier Libre (Plume P)</option>
                                        </select>
                                    </div>
                                    <div class="ps-prop-row" style="margin-top:6px;">
                                        <label>Texte Captif</label>
                                        <select id="ps-text-area-shape-select" class="ps-select" title="Texte Captif (Area Type) coulé automatiquement dans une forme géométrique">
                                            <option value="" ${!activeLayer.textData.areaShape ? 'selected' : ''}>— Texte libre (Point Type)</option>
                                            <option value="rect" ${activeLayer.textData.areaShape === 'rect' ? 'selected' : ''}>▢ Captif dans Rectangle</option>
                                            <option value="ellipse" ${activeLayer.textData.areaShape === 'ellipse' ? 'selected' : ''}>◯ Captif dans Cercle / Ellipse</option>
                                            <option value="diamond" ${activeLayer.textData.areaShape === 'diamond' ? 'selected' : ''}>◇ Captif dans Losange</option>
                                        </select>
                                    </div>
                                    <button type="button" class="ps-chip-btn accent" id="ps-open-type-warp-modal-btn" style="width:100%;justify-content:center;height:23px;font-size:10px;margin-top:5px;" title="Ouvrir l'atelier Warp Text Vectoriel Live (sans rastérisation) &amp; Variantes OpenType ss01–ss20">
                                        ✦ Warp Vectoriel Live &amp; OpenType (ss01–ss20)…
                                    </button>
                                ` : ''}

                                ${activeLayer.kind === 'pattern' && activeLayer.patternData ? `
                                    <div class="ps-prop-row">
                                        <label>Motif Patn</label>
                                        <select id="ps-pattern-type-select" class="ps-select">
                                            ${PROCEDURAL_PATTERNS.map((pat) => `
                                                <option value="${escapeHtml(pat.id)}" ${activeLayer.patternData.patternType === pat.id ? 'selected' : ''}>${escapeHtml(pat.label)}</option>
                                            `).join('')}
                                        </select>
                                    </div>
                                ` : ''}

                                ${activeLayer.kind === 'shape' && activeLayer.shapeData ? `
                                    <div class="ps-prop-row">
                                        <label>Forme</label>
                                        <select id="ps-shape-type-select" class="ps-select">
                                            <option value="rounded-rect" ${activeLayer.shapeData.shapeType === 'rounded-rect' ? 'selected' : ''}>Cadre arrondi dynamique</option>
                                            <option value="circle" ${activeLayer.shapeData.shapeType === 'circle' ? 'selected' : ''}>Cercle / Halo</option>
                                            <option value="gallery-frame" ${activeLayer.shapeData.shapeType === 'gallery-frame' ? 'selected' : ''}>Filet Galerie Fine-Art</option>
                                            <option value="svg-path" ${activeLayer.shapeData.shapeType === 'svg-path' ? 'selected' : ''}>✒ Tracé Bézier Vectoriel (.SVG)</option>
                                        </select>
                                    </div>
                                    ${activeLayer.shapeData.shapeType === 'rounded-rect' || !activeLayer.shapeData.shapeType ? `
                                        <div class="ps-slider-group" style="margin-bottom:5px;">
                                            <div class="ps-slider-head"><span>Rayon d'arrondi (Live)</span><strong>${escapeHtml(Math.round(activeLayer.shapeData.cornerRadius ?? 20))} px</strong></div>
                                            <input type="range" id="ps-shape-corner-radius" min="0" max="240" value="${escapeHtml(Math.round(activeLayer.shapeData.cornerRadius ?? 20))}" />
                                        </div>
                                    ` : ''}
                                    <div class="ps-prop-grid-2">
                                        <div>
                                            <label class="ps-mini-lbl">Contour</label>
                                            <input type="color" id="ps-shape-stroke-color" class="ps-color-wide" value="${escapeHtml(activeLayer.shapeData.strokeColor || '#dfd57c')}" />
                                        </div>
                                        <div>
                                            <label class="ps-mini-lbl">Épaisseur</label>
                                            <input type="number" id="ps-shape-stroke-w" class="ps-text-input" min="0" max="40" value="${escapeHtml(activeLayer.shapeData.strokeWidth ?? 4)}" />
                                        </div>
                                    </div>
                                    <div class="ps-prop-row" style="margin-top:5px;">
                                        <label>Trait</label>
                                        <select id="ps-shape-stroke-dash" class="ps-select">
                                            <option value="solid" ${(activeLayer.shapeData.strokeDash || 'solid') === 'solid' ? 'selected' : ''}>── Trait plein</option>
                                            <option value="dashed" ${activeLayer.shapeData.strokeDash === 'dashed' ? 'selected' : ''}>- - Tirets réguliers</option>
                                            <option value="dotted" ${activeLayer.shapeData.strokeDash === 'dotted' ? 'selected' : ''}>··· Pointillés fins</option>
                                        </select>
                                    </div>
                                ` : ''}

                                ${activeLayer.kind !== 'adjustment' ? `
                                    <div class="ps-prop-grid-2" style="margin-top:6px;">
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Échelle</span><strong>${escapeHtml(Math.round((activeLayer.scale || 1) * 100))}%</strong></div>
                                            <input type="range" id="ps-layer-scale-slider" min="15" max="250" value="${escapeHtml(Math.round((activeLayer.scale || 1) * 100))}" />
                                        </div>
                                        <div class="ps-slider-group">
                                            <div class="ps-slider-head"><span>Rotation</span><strong>${escapeHtml(Math.round(activeLayer.rotation || 0))}°</strong></div>
                                            <input type="range" id="ps-layer-rot-slider" min="-180" max="180" value="${escapeHtml(Math.round(activeLayer.rotation || 0))}" />
                                        </div>
                                    </div>

                                    <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px;">
                                        <button class="ps-chip-btn" id="ps-flip-h-btn" style="height:22px;font-size:10px;padding:0 6px;" title="Symétrie horizontale du calque">⇋ Miroir H</button>
                                        <button class="ps-chip-btn" id="ps-flip-v-btn" style="height:22px;font-size:10px;padding:0 6px;" title="Symétrie verticale du calque">⇅ Miroir V</button>
                                        <button class="ps-chip-btn" id="ps-rot-90-btn" style="height:22px;font-size:10px;padding:0 6px;" title="Rotation +90°">↻ 90°</button>
                                        <button class="ps-chip-btn" id="ps-center-layer-btn" style="height:22px;font-size:10px;padding:0 6px;" title="Centrer le calque dans le document">⊕ Centrer</button>
                                        <button class="ps-chip-btn" id="ps-merge-down-btn" style="height:22px;font-size:10px;padding:0 6px;" title="Fusionner avec le calque inférieur">Fusionner ↓</button>
                                        <button class="ps-chip-btn" id="ps-stamp-visible-btn" style="height:22px;font-size:10px;padding:0 6px;" title="Créer un calque composite fusionné de tous les calques visibles (Ctrl+Alt+Shift+E)">Tampon visible</button>
                                    </div>

                                    <!-- Styles de Calque (fx : lrFX / lfx2 .PSD) -->
                                    <details class="ps-prop-section" data-ps-section="fx" ${isPropSectionOpen('fx') ? 'open' : ''}>
                                        <summary>Styles de calque${hasActiveLayerEffects(activeLayer.effects) ? ' <span class="ps-layer-badge is-fx">fx</span>' : ''}</summary>
                                        <div class="ps-prop-section-actions">
                                                <button class="ps-mini-icon-btn" id="ps-fx-copy-btn" style="width:auto;padding:0 5px;font-size:9px;" title="Copier le style de calque">Copier</button>
                                                <button class="ps-mini-icon-btn" id="ps-fx-paste-btn" ${!studio.copiedLayerStyle ? 'disabled' : ''} style="width:auto;padding:0 5px;font-size:9px;" title="Coller le style de calque">Coller</button>
                                                <button class="ps-mini-icon-btn" id="ps-fx-reset-btn" style="width:auto;padding:0 5px;font-size:9px;" title="Retirer tous les styles du calque">Réinitialiser</button>
                                            </div>

                                        <div style="display:flex;flex-wrap:wrap;gap:3px;margin-bottom:6px;">
                                            ${[...PSD_LAYER_STYLE_PRESETS, ...(studio.importedStyles || [])].map((preset) => `
                                                <button class="ps-chip-btn" data-ps-fx-preset="${escapeHtml(preset.id)}" style="height:21px;font-size:9.5px;padding:0 6px;" title="Appliquer le ${escapeHtml(preset.label)}">
                                                    ${escapeHtml(preset.label)}
                                                </button>
                                            `).join('')}
                                        </div>

                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
                                            <label class="ps-check-row" style="margin:0;">
                                                <input type="checkbox" id="ps-layer-shadow-chk" ${activeLayer.effects?.dropShadow?.enabled || activeLayer.dropShadow ? 'checked' : ''} />
                                                <span>Ombre portée</span>
                                            </label>
                                            <input type="color" id="ps-fx-shadow-color" value="${escapeHtml(activeLayer.effects?.dropShadow?.color || '#000000')}" style="width:22px;height:18px;border:0;background:transparent;cursor:pointer;" title="Couleur de l'ombre portée" />
                                            <input type="range" id="ps-fx-shadow-blur" min="2" max="60" value="${escapeHtml(activeLayer.effects?.dropShadow?.blur ?? 18)}" style="width:60px;" title="Flou de l'ombre (${escapeHtml(activeLayer.effects?.dropShadow?.blur ?? 18)}px)" />
                                        </div>

                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
                                            <label class="ps-check-row" style="margin:0;">
                                                <input type="checkbox" id="ps-fx-glow-chk" ${activeLayer.effects?.outerGlow?.enabled ? 'checked' : ''} />
                                                <span>Lueur externe</span>
                                            </label>
                                            <input type="color" id="ps-fx-glow-color" value="${escapeHtml(activeLayer.effects?.outerGlow?.color || '#dfd57c')}" style="width:22px;height:18px;border:0;background:transparent;cursor:pointer;" title="Couleur de la lueur externe" />
                                            <input type="range" id="ps-fx-glow-blur" min="2" max="60" value="${escapeHtml(activeLayer.effects?.outerGlow?.blur ?? 20)}" style="width:60px;" title="Rayon de la lueur (${escapeHtml(activeLayer.effects?.outerGlow?.blur ?? 20)}px)" />
                                        </div>

                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
                                            <label class="ps-check-row" style="margin:0;">
                                                <input type="checkbox" id="ps-fx-bevel-chk" ${activeLayer.effects?.bevelEmboss?.enabled ? 'checked' : ''} />
                                                <span>Biseautage 3D</span>
                                            </label>
                                            <input type="color" id="ps-fx-bevel-color" value="${escapeHtml(activeLayer.effects?.bevelEmboss?.highlightColor || '#ffffff')}" style="width:22px;height:18px;border:0;background:transparent;cursor:pointer;" title="Couleur du reflet de biseautage" />
                                            <input type="range" id="ps-fx-bevel-depth" min="1" max="18" value="${escapeHtml(activeLayer.effects?.bevelEmboss?.depth ?? 6)}" style="width:60px;" title="Profondeur 3D (${escapeHtml(activeLayer.effects?.bevelEmboss?.depth ?? 6)}px)" />
                                        </div>

                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
                                            <label class="ps-check-row" style="margin:0;">
                                                <input type="checkbox" id="ps-fx-stroke-chk" ${activeLayer.effects?.stroke?.enabled ? 'checked' : ''} />
                                                <span>Contour / Stroke</span>
                                            </label>
                                            <input type="color" id="ps-fx-stroke-color" value="${escapeHtml(activeLayer.effects?.stroke?.color || '#dfd57c')}" style="width:22px;height:18px;border:0;background:transparent;cursor:pointer;" title="Couleur du contour" />
                                            <input type="range" id="ps-fx-stroke-size" min="1" max="20" value="${escapeHtml(activeLayer.effects?.stroke?.size ?? 4)}" style="width:60px;" title="Épaisseur du contour (${escapeHtml(activeLayer.effects?.stroke?.size ?? 4)}px)" />
                                        </div>

                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
                                            <label class="ps-check-row" style="margin:0;">
                                                <input type="checkbox" id="ps-fx-satin-chk" ${activeLayer.effects?.satin?.enabled ? 'checked' : ''} />
                                                <span>Satin Soyeux</span>
                                            </label>
                                            <input type="color" id="ps-fx-satin-color" value="${escapeHtml(activeLayer.effects?.satin?.color || '#1a1206')}" style="width:22px;height:18px;border:0;background:transparent;cursor:pointer;" title="Couleur de l'onde Satin" />
                                            <input type="range" id="ps-fx-satin-op" min="5" max="100" value="${escapeHtml(Math.round((activeLayer.effects?.satin?.opacity ?? 0.45) * 100))}" style="width:60px;" title="Opacité Satin" />
                                        </div>

                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
                                            <label class="ps-check-row" style="margin:0;">
                                                <input type="checkbox" id="ps-fx-overlay-chk" ${activeLayer.effects?.colorOverlay?.enabled ? 'checked' : ''} />
                                                <span>Incrustation couleur (sofi)</span>
                                            </label>
                                            <input type="color" id="ps-fx-overlay-color" value="${escapeHtml(activeLayer.effects?.colorOverlay?.color || '#dfd57c')}" style="width:22px;height:18px;border:0;background:transparent;cursor:pointer;" title="Couleur d'incrustation" />
                                            <input type="range" id="ps-fx-overlay-op" min="5" max="100" value="${escapeHtml(Math.round((activeLayer.effects?.colorOverlay?.opacity ?? 0.45) * 100))}" style="width:60px;" title="Opacité incrustation" />
                                        </div>

                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                                            <label class="ps-check-row" style="margin:0;">
                                                <input type="checkbox" id="ps-fx-grad-chk" ${activeLayer.effects?.gradientOverlay?.enabled ? 'checked' : ''} />
                                                <span>Dégradé fx</span>
                                            </label>
                                            <input type="color" id="ps-fx-grad-c1" value="${escapeHtml(activeLayer.effects?.gradientOverlay?.colorStart || '#dfd57c')}" style="width:22px;height:18px;border:0;background:transparent;cursor:pointer;" title="Couleur début dégradé" />
                                            <input type="color" id="ps-fx-grad-c2" value="${escapeHtml(activeLayer.effects?.gradientOverlay?.colorEnd || '#8fd3ff')}" style="width:22px;height:18px;border:0;background:transparent;cursor:pointer;" title="Couleur fin dégradé" />
                                            <input type="range" id="ps-fx-grad-op" min="5" max="100" value="${escapeHtml(Math.round((activeLayer.effects?.gradientOverlay?.opacity ?? 0.55) * 100))}" style="width:45px;" title="Opacité dégradé" />
                                        </div>
                                    </details>

                                    <!-- Objet Dynamique Imbriqué (.PSB dédupliqué en RAM) & Mockup Displacement Map -->
                                    <details class="ps-prop-section" data-ps-section="smart" ${isPropSectionOpen('smart') ? 'open' : ''}>
                                        <summary>Objet dynamique et déformation</summary>
                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                                            <label class="ps-check-row" style="margin:0;">
                                                <input type="checkbox" id="ps-smart-object-chk" ${activeLayer.smartObject ? 'checked' : ''} />
                                                <span>Convertir en objet dynamique</span>
                                            </label>
                                            ${smartSavedBytes > 0 ? `
                                                <span class="ps-badge-subtle" style="color:#4ade80;" title="Mémoire RAM économisée grâce au partage d'instances SmartObjectPool">−${escapeHtml((smartSavedBytes / (1024 * 1024)).toFixed(1))} Mo RAM</span>
                                            ` : ''}
                                        </div>
                                        ${activeLayer.smartObject ? `
                                            <div style="display:flex;gap:4px;margin-top:5px;">
                                                <button type="button" class="ps-chip-btn accent" id="ps-edit-smart-subtab-btn" style="flex:1;height:23px;font-size:10px;" title="Éditer le contenu source de cet Objet Dynamique dans un sous-onglet dédié ; sa sauvegarde met à jour toutes les copies instantanément !">
                                                    ✦ Éditer en Sous-onglet (.PSB)
                                                </button>
                                            </div>
                                            <div class="ps-prop-grid-2" style="margin-top:5px;">
                                                <div class="ps-slider-group">
                                                    <div class="ps-slider-head"><span>Expo RAW</span><strong>${escapeHtml(Number(activeLayer.smartDevelop?.exposure || 0).toFixed(1))} EV</strong></div>
                                                    <input type="range" data-ps-smart="exposure" min="-2.5" max="2.5" step="0.1" value="${escapeHtml(activeLayer.smartDevelop?.exposure || 0)}" />
                                                </div>
                                                <div class="ps-slider-group">
                                                    <div class="ps-slider-head"><span>Contraste</span><strong>${escapeHtml(activeLayer.smartDevelop?.contrast || 0)}</strong></div>
                                                    <input type="range" data-ps-smart="contrast" min="-80" max="80" value="${escapeHtml(activeLayer.smartDevelop?.contrast || 0)}" />
                                                </div>
                                                <div class="ps-slider-group">
                                                    <div class="ps-slider-head"><span>Temp. K</span><strong>${escapeHtml(activeLayer.smartDevelop?.temperature || 0)}</strong></div>
                                                    <input type="range" data-ps-smart="temperature" min="-80" max="80" value="${escapeHtml(activeLayer.smartDevelop?.temperature || 0)}" />
                                                </div>
                                                <div class="ps-slider-group">
                                                    <div class="ps-slider-head"><span>Satur.</span><strong>${escapeHtml(activeLayer.smartDevelop?.saturation || 0)}</strong></div>
                                                    <input type="range" data-ps-smart="saturation" min="-80" max="80" value="${escapeHtml(activeLayer.smartDevelop?.saturation || 0)}" />
                                                </div>
                                            </div>
                                            <div style="margin-top:6px;padding-top:5px;border-top:1px dashed rgba(255,255,255,0.08);">
                                                <div style="display:flex;align-items:center;gap:4px;margin-bottom:4px;">
                                                    <select id="ps-smart-filter-add-select" class="ps-select" style="flex:1;height:22px;font-size:10px;">
                                                        ${SMART_FILTER_DEFS.map((sf) => `<option value="${escapeHtml(sf.type)}">❖ ${escapeHtml(sf.label)}</option>`).join('')}
                                                    </select>
                                                    <button type="button" class="ps-chip-btn accent" id="ps-add-smart-filter-btn" style="height:22px;font-size:9.5px;padding:0 6px;">+ Filtre dyn.</button>
                                                </div>
                                                ${(activeLayer.smartFilters || []).map((sf, sfIdx) => {
                                                    const def = SMART_FILTER_DEFS.find((d) => d.type === (sf.type || sf.filterId)) || SMART_FILTER_DEFS[0];
                                                    const mainVal = Math.round((sf.opacity ?? 1) * 100);
                                                    return `
                                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;font-size:10px;margin-bottom:3px;">
                                                            <label class="ps-check-row" style="margin:0;">
                                                                <input type="checkbox" data-ps-sf-toggle="${escapeHtml(sfIdx)}" ${sf.enabled !== false ? 'checked' : ''} />
                                                                <span>${escapeHtml(def.label)}</span>
                                                            </label>
                                                            <input type="range" data-ps-sf-amount="${escapeHtml(sfIdx)}" min="5" max="100" value="${escapeHtml(mainVal)}" style="width:54px;" title="Opacité du filtre dynamique (${escapeHtml(mainVal)}%)" />
                                                            <button type="button" class="ps-mini-icon-btn" data-ps-sf-del="${escapeHtml(sfIdx)}" style="width:18px;height:18px;font-size:9px;">✕</button>
                                                        </div>
                                                    `;
                                                }).join('')}
                                            </div>
                                        ` : ''}

                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:6px;">
                                            <label class="ps-check-row" style="margin:0;" title="Épouse automatiquement les plis textiles, briques ou vagues du calque inférieur (carte de déplacement)">
                                                <input type="checkbox" id="ps-displace-chk" ${activeLayer.displaceConfig?.enabled ? 'checked' : ''} />
                                                <span>Épouser le relief du calque inférieur</span>
                                            </label>
                                            <input type="range" id="ps-displace-scale" min="2" max="60" value="${escapeHtml(activeLayer.displaceConfig?.scaleX ?? 18)}" style="width:64px;" title="Amplitude des plis (${escapeHtml(activeLayer.displaceConfig?.scaleX ?? 18)}px)" />
                                        </div>
                                    </details>

                                    <!-- Comparaison sur Gris (fusion conditionnelle) -->
                                    <details class="ps-prop-section" data-ps-section="blendif" ${isPropSectionOpen('blendif') ? 'open' : ''}>
                                        <summary>Fusion conditionnelle</summary>
                                        <div class="ps-prop-section-actions">
                                            <button class="ps-mini-icon-btn" id="ps-blendif-reset-btn" style="width:auto;padding:0 6px;font-size:9.5px;" title="Réinitialiser l'écrêtage Blend If">Reset</button>
                                        </div>
                                        <div class="ps-prop-grid-2">
                                            <div class="ps-slider-group">
                                                <div class="ps-slider-head"><span>Ce calque · Noir</span><strong>${escapeHtml(activeLayer.blendIf?.thisBlack ?? 0)}</strong></div>
                                                <input type="range" data-ps-blendif="thisBlack" min="0" max="240" value="${escapeHtml(activeLayer.blendIf?.thisBlack ?? 0)}" />
                                            </div>
                                            <div class="ps-slider-group">
                                                <div class="ps-slider-head"><span>Ce calque · Blanc</span><strong>${escapeHtml(activeLayer.blendIf?.thisWhite ?? 255)}</strong></div>
                                                <input type="range" data-ps-blendif="thisWhite" min="15" max="255" value="${escapeHtml(activeLayer.blendIf?.thisWhite ?? 255)}" />
                                            </div>
                                            <div class="ps-slider-group">
                                                <div class="ps-slider-head"><span>Sous-jacent · Noir</span><strong>${escapeHtml(activeLayer.blendIf?.underBlack ?? 0)}</strong></div>
                                                <input type="range" data-ps-blendif="underBlack" min="0" max="240" value="${escapeHtml(activeLayer.blendIf?.underBlack ?? 0)}" />
                                            </div>
                                            <div class="ps-slider-group">
                                                <div class="ps-slider-head"><span>Sous-jacent · Blanc</span><strong>${escapeHtml(activeLayer.blendIf?.underWhite ?? 255)}</strong></div>
                                                <input type="range" data-ps-blendif="underWhite" min="15" max="255" value="${escapeHtml(activeLayer.blendIf?.underWhite ?? 255)}" />
                                            </div>
                                        </div>
                                    </details>
                                ` : ''}

                                <label class="ps-check-row" style="margin-top:6px;">
                                    <input type="checkbox" id="ps-layer-clipping-chk" ${activeLayer.clippingMask ? 'checked' : ''} />
                                    <span>Masque d’écrêtage (Alt+clic entre deux calques)</span>
                                </label>

                                ${activeLayer.maskCanvas ? `
                                    <label class="ps-check-row accent">
                                        <input type="checkbox" id="ps-edit-mask-chk" ${activeLayer.editingMask ? 'checked' : ''} />
                                        <span>Peindre dans le masque (blanc = visible, noir = masqué)</span>
                                    </label>
                                ` : ''}
                            `}
                        </div>
                    </div>

                    <!-- Pile de Calques -->
                    <div class="ps-panel-card ps-layers-card">
                        <div class="ps-card-header">
                            <span>CALQUES (${escapeHtml(studio.layers.length)})</span>
                        </div>

                        ${activeLayer ? `
                            <div class="ps-blend-bar" style="flex-wrap:wrap;gap:4px;">
                                <select id="ps-blend-mode-select" class="ps-select" style="flex:1;min-width:128px;" title="27 Modes de fusion (compatibles Masques d'écrêtage ↳ : Incrustation, Écran, Densité linéaire -, Lumière vive…)">
                                    ${Array.from(blendGroupsMap.entries()).map(([grp, modes]) => `
                                        <optgroup label="${escapeHtml(grp)}">
                                            ${modes.map((bm) => `
                                                <option value="${escapeHtml(bm.id)}" ${activeLayer.blendMode === bm.id ? 'selected' : ''}>${escapeHtml(bm.label)}</option>
                                            `).join('')}
                                        </optgroup>
                                    `).join('')}
                                </select>
                                <button type="button" class="ps-chip-btn ${activeLayer.clippingMask ? 'accent' : ''}" id="ps-quick-clip-btn" style="height:24px;padding:0 7px;" title="Activer/Désactiver le Masque d'écrêtage ↳ sur le calque inférieur (ou Alt+Clic sur un calque)">↳</button>
                                <div class="ps-opacity-pill" title="Opacité globale du calque (affecte pixels + styles fx)">
                                    <span>Opac.</span>
                                    <input type="range" id="ps-layer-opacity-slider" min="0" max="100" value="${escapeHtml(Math.round((activeLayer.opacity ?? 1) * 100))}" style="width:46px;" />
                                    <strong id="ps-layer-opacity-val">${escapeHtml(Math.round((activeLayer.opacity ?? 1) * 100))}%</strong>
                                </div>
                                <div class="ps-opacity-pill" title="Opacité du Fond (Fill %) : rend le corps du calque transparent tout en gardant ses styles fx (Contour, Lueur, Ombre, Biseautage) à 100% !">
                                    <span>Fond</span>
                                    <input type="range" id="ps-layer-fill-slider" min="0" max="100" value="${escapeHtml(Math.round((activeLayer.fillOpacity ?? 1) * 100))}" style="width:44px;" />
                                    <strong id="ps-layer-fill-val">${escapeHtml(Math.round((activeLayer.fillOpacity ?? 1) * 100))}%</strong>
                                </div>
                            </div>
                            ${renderBlendTargetHintHtml(studio, activeLayer)}
                        ` : ''}

                        <div class="ps-layer-list" id="ps-layer-list">
                            ${reversedLayers.map((lyr) => {
                                const isActive = lyr.id === activeLayer?.id;
                                const isMultiSel = Array.isArray(studio.selectedLayerIds) && studio.selectedLayerIds.includes(lyr.id) && !isActive;
                                const typeLabel = lyr.kind === 'adjustment' ? 'Réglage'
                                    : (lyr.kind === 'text' ? 'Texte' : (lyr.kind === 'shape' ? 'Forme' : (lyr.smartObject ? 'Objet dynamique' : 'Pixel')));
                                const opacityPct = Math.round((lyr.opacity ?? 1) * 100);
                                const hasFx = hasActiveLayerEffects(lyr.effects) || Boolean(lyr.dropShadow);
                                const isVisible = lyr.visible !== false;
                                return `
                                    <div class="ps-layer-row ${isActive ? 'active' : ''} ${isMultiSel ? 'multi-selected' : ''} ${isVisible ? '' : 'is-hidden'} ${lyr.clippingMask ? 'is-clipped' : ''}"
                                         data-ps-select-layer="${escapeHtml(lyr.id)}"
                                         title="Clic : sélectionner · Ctrl/⌘+Clic : sélection multiple · Shift+Clic : plage · Alt+Clic : masque d’écrêtage">
                                        <button class="ps-vis-btn ${isVisible ? 'on' : ''}" data-ps-toggle-vis="${escapeHtml(lyr.id)}" title="${isVisible ? 'Masquer' : 'Afficher'} · glisser sur plusieurs yeux pour tous les basculer" aria-label="${isVisible ? 'Masquer le calque' : 'Afficher le calque'}">${iconSvg(isVisible ? 'eye' : 'eyeOff', { size: 14 })}</button>
                                        ${lyr.clippingMask ? `<span class="ps-layer-clip-mark" title="Masque d’écrêtage sur le calque inférieur">${iconSvg('chevronDown', { size: 11 })}</span>` : ''}
                                        <div class="ps-layer-thumb" data-ps-thumb-id="${escapeHtml(lyr.id)}" title="Aperçu du calque">
                                            <span>${iconSvg(lyr.kind === 'adjustment' ? 'sliders' : (lyr.kind === 'text' ? 'captions' : (lyr.kind === 'shape' ? 'square' : 'image')), { size: 13 })}</span>
                                        </div>
                                        ${lyr.maskCanvas ? `<div class="ps-layer-thumb ps-layer-mask-thumb ${lyr.editingMask ? 'is-editing' : ''}" data-ps-mask-thumb-id="${escapeHtml(lyr.id)}" title="Masque de fusion${lyr.maskEnabled === false ? ' (désactivé)' : ''}"></div>` : ''}
                                        <div class="ps-layer-info">
                                            <div class="ps-layer-title">${escapeHtml(cleanLayerDisplayName(lyr.name))}</div>
                                            <div class="ps-layer-sub">
                                                <span>${typeLabel}${opacityPct < 100 ? ` · ${opacityPct} %` : ''}${(lyr.fillOpacity ?? 1) < 0.995 ? ` · fond ${Math.round((lyr.fillOpacity ?? 1) * 100)} %` : ''}</span>
                                                ${(lyr.linked || lyr.linkGroupId) ? `<span class="ps-layer-badge" title="Calque lié">${iconSvg('link', { size: 11 })}</span>` : ''}
                                                ${lyr.liveShader?.enabled ? '<span class="ps-layer-badge" title="Shader en direct">shader</span>' : ''}
                                                ${hasFx ? '<span class="ps-layer-badge is-fx" title="Styles de calque">fx</span>' : ''}
                                            </div>
                                        </div>
                                        <div class="ps-layer-order-btns">
                                            <button class="ps-mini-icon-btn" data-ps-move-layer="${escapeHtml(lyr.id)}:up" title="Monter le calque" aria-label="Monter le calque">${iconSvg('chevronUp', { size: 13 })}</button>
                                            <button class="ps-mini-icon-btn" data-ps-move-layer="${escapeHtml(lyr.id)}:down" title="Descendre le calque" aria-label="Descendre le calque">${iconSvg('chevronDown', { size: 13 })}</button>
                                            <button class="ps-mini-icon-btn ps-layer-del-btn" data-ps-delete-layer="${escapeHtml(lyr.id)}" title="Supprimer le calque (Suppr)" aria-label="Supprimer le calque" ${studio.layers.length <= 1 ? 'disabled' : ''}>${iconSvg('trash', { size: 13 })}</button>
                                        </div>
                                    </div>
                                    ${renderLayerLiveFiltersHtml(lyr)}
                                `;
                            }).join('')}
                        </div>

                        <div class="ps-layer-footer">
                            <button class="ps-footer-btn" id="ps-add-raster-btn" title="Nouveau calque" aria-label="Nouveau calque">${iconSvg('plus', { size: 15 })}</button>
                            <button class="ps-footer-btn" id="ps-add-adj-btn" title="Nouveau calque de réglage" aria-label="Nouveau calque de réglage">${iconSvg('sliders', { size: 15 })}</button>
                            <button class="ps-footer-btn" id="ps-add-text-btn" title="Nouveau calque de texte" aria-label="Nouveau calque de texte">${iconSvg('captions', { size: 15 })}</button>
                            <button class="ps-footer-btn" id="ps-add-shape-btn" title="Nouveau calque de forme" aria-label="Nouveau calque de forme">${iconSvg('square', { size: 15 })}</button>
                            <button class="ps-footer-btn" id="ps-add-pattern-btn" title="Nouveau calque de motif / texture" aria-label="Nouveau calque de motif">${iconSvg('grid', { size: 15 })}</button>
                            <button class="ps-footer-btn" id="ps-add-mask-btn" title="Ajouter un masque de fusion" aria-label="Ajouter un masque de fusion">${iconSvg('circle', { size: 15 })}</button>
                            <span class="ps-footer-spacer"></span>
                            <button class="ps-footer-btn" id="ps-dup-layer-btn" title="Dupliquer le calque (Ctrl+J)" aria-label="Dupliquer le calque">${iconSvg('copy', { size: 15 })}</button>
                            <button class="ps-footer-btn danger" id="ps-del-layer-btn" title="Supprimer le calque (Suppr)" aria-label="Supprimer le calque">${iconSvg('trash', { size: 15 })}</button>
                        </div>
                    </div>

                    <!-- Compositions de Calques (.PSD Layer Comps) & Scripts Macros (.ATN) : replié par défaut -->
                    <details class="ps-panel-card ps-collapsible-card" data-ps-section="comps" ${isPropSectionOpen('comps') ? 'open' : ''}>
                        <summary class="ps-card-header">
                            <span>COMPOSITIONS ET ACTIONS</span>
                            <button class="ps-mini-icon-btn" id="ps-capture-comp-btn" style="width:auto;padding:0 6px;font-size:9.5px;color:var(--accent);" title="Capturer l'état actuel des calques comme composition">+ Comp</button>
                        </summary>
                        <div class="ps-card-body" style="padding:8px 10px;display:flex;flex-direction:column;gap:6px;">
                            ${(studio.layerComps || []).length > 0 ? `
                                <div style="display:flex;flex-wrap:wrap;gap:4px;">
                                    ${(studio.layerComps || []).map((comp) => `
                                        <button class="ps-chip-btn ${studio.activeLayerCompId === comp.id ? 'accent' : ''}"
                                                data-ps-apply-comp="${escapeHtml(comp.id)}"
                                                style="height:21px;font-size:10px;padding:0 7px;"
                                                title="Basculer vers la composition « ${escapeHtml(comp.name)} »">
                                            ◈ ${escapeHtml(comp.name)}
                                        </button>
                                    `).join('')}
                                </div>
                            ` : `
                                <div style="font-size:10px;color:var(--text-muted);">Capture plusieurs variantes de mise en page dans le même fichier .PSD avec « + Comp ».</div>
                            `}

                            ${(studio.importedSwatches || []).length > 0 ? `
                                <div style="display:flex;flex-wrap:wrap;gap:3px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.06);">
                                    ${studio.importedSwatches.slice(0, 24).map((sw) => `
                                        <button type="button" data-ps-palette-hex="${escapeHtml(sw.hex)}"
                                                style="width:16px;height:16px;border-radius:3px;border:1px solid rgba(255,255,255,0.28);background:${escapeHtml(sw.hex)};cursor:pointer;"
                                                title="${escapeHtml(sw.name)} (${escapeHtml(sw.hex)})"></button>
                                    `).join('')}
                                </div>
                            ` : ''}

                            <div style="display:flex;align-items:center;gap:5px;margin-top:2px;">
                                <select id="ps-macro-select" class="ps-select" style="flex:1;height:24px;font-size:10.5px;">
                                    ${STUDIO_BUILTIN_MACROS.map((m) => `
                                        <option value="${escapeHtml(m.id)}">⚡ ${escapeHtml(m.label)}</option>
                                    `).join('')}
                                    ${(studio.importedActions || []).map((act, aIdx) => `
                                        <option value="atn:${escapeHtml(aIdx)}">🎬 [ATN] ${escapeHtml(act.name)} (${escapeHtml(act.steps?.length || 1)} ét.)</option>
                                    `).join('')}
                                </select>
                                <button class="ps-chip-btn accent" id="ps-run-macro-btn" style="height:24px;font-size:10.5px;padding:0 8px;" title="Exécuter le script Macro .ATN sur le document">▶ Exécuter</button>
                            </div>

                            <!-- Panneau Couches (RGB / CMJN / Encres Tons Directs Pantone Spot Overprint) -->
                            <div style="padding-top:6px;border-top:1px solid rgba(255,255,255,0.06);display:flex;flex-direction:column;gap:4px;">
                                <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;">
                                    <span style="font-size:10px;color:var(--text-secondary);font-weight:700;">COUCHES ET TONS DIRECTS</span>
                                    <button type="button" class="ps-mini-icon-btn" id="ps-add-spot-channel-btn" style="width:auto;padding:0 6px;font-size:9.5px;color:var(--accent);" title="Ajouter une encre Ton Direct (Pantone Or / Vernis Sélectif Overprint)">+ Spot Or</button>
                                </div>
                                <div style="display:flex;gap:4px;flex-wrap:wrap;">
                                    <button type="button" class="ps-chip-btn ${studio.channelVisibility?.r !== false ? 'accent' : ''}" data-ps-ch-vis="r" style="height:20px;font-size:9.5px;padding:0 6px;">R</button>
                                    <button type="button" class="ps-chip-btn ${studio.channelVisibility?.g !== false ? 'accent' : ''}" data-ps-ch-vis="g" style="height:20px;font-size:9.5px;padding:0 6px;">V</button>
                                    <button type="button" class="ps-chip-btn ${studio.channelVisibility?.b !== false ? 'accent' : ''}" data-ps-ch-vis="b" style="height:20px;font-size:9.5px;padding:0 6px;">B</button>
                                    <button type="button" class="ps-chip-btn" id="ps-ch-reset-btn" style="height:20px;font-size:9.5px;padding:0 6px;">RVB</button>
                                    ${(studio.spotChannels || []).map((sp, spIdx) => `
                                        <button type="button" class="ps-chip-btn ${sp.visible !== false ? 'accent' : ''}" data-ps-spot-toggle="${escapeHtml(spIdx)}" style="height:20px;font-size:9.5px;padding:0 6px;">✦ ${escapeHtml(sp.name)}</button>
                                    `).join('')}
                                </div>
                            </div>

                            <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.06);">
                                <span style="font-size:10px;color:var(--text-secondary);font-weight:600;white-space:nowrap;">Animation GIF</span>
                                <div style="display:flex;gap:4px;">
                                    <button class="ps-chip-btn ${studio.timelinePlaying ? 'accent' : ''}" id="ps-timeline-play-btn" style="height:22px;font-size:10px;padding:0 7px;" title="Jouer / Arrêter l'animation image par image des Compositions ou Calques">
                                        ${studio.timelinePlaying ? '⏹ Stop' : '▶ Aperçu'}
                                    </button>
                                    <button class="ps-chip-btn" id="ps-export-gif-btn" style="height:22px;font-size:10px;padding:0 7px;" title="Exporter les variantes de calques en animation .GIF autonome (GIF89a)">
                                        🎞 Export .GIF
                                    </button>
                                </div>
                            </div>

                            ${(studio.extractedPalette || []).length > 0 ? `
                                <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.06);">
                                    <div style="display:flex;gap:4px;align-items:center;">
                                        ${studio.extractedPalette.map((sw) => `
                                            <button data-ps-palette-hex="${escapeHtml(sw.hex)}"
                                                    style="width:18px;height:18px;border-radius:4px;border:1px solid rgba(255,255,255,0.28);background:${escapeHtml(sw.hex)};cursor:pointer;"
                                                    title="Choisir ${escapeHtml(sw.hex)} (${escapeHtml(sw.weight)}%) comme couleur d'avant-plan"></button>
                                        `).join('')}
                                    </div>
                                    <button class="ps-chip-btn" id="ps-palette-to-grad-btn" style="height:20px;font-size:9.5px;padding:0 6px;" title="Créer un calque Courbe de Transfert (Gradient Map) à partir de la palette extraite">◐ Virage Palette</button>
                                </div>
                            ` : ''}
                        </div>
                    </details>

                    <!-- Historique Non-Linéaire en Arbre (S2 · Copy-on-Write) & Source Pinceau d'Historique (H) -->
                    <div class="ps-panel-card">
                        <div class="ps-card-header">
                            <span>HISTORIQUE</span>
                            <button class="ps-mini-icon-btn" id="ps-take-snapshot-btn" style="width:auto;padding:0 6px;font-size:9.5px;color:var(--accent);" title="Prendre un instantané (source du pinceau d'historique)">${iconSvg('camera', { size: 12 })} Instantané</button>
                        </div>
                        ${treeBranches.length > 1 ? `
                            <div style="display:flex;flex-wrap:wrap;gap:3px;padding:5px 8px 2px 8px;border-bottom:1px solid rgba(255,255,255,0.06);">
                                ${treeBranches.map((br) => {
                                    const isCurBranch = studio.historyTree?.nodes?.find((n) => n.id === studio.historyTree.currentNodeId)?.branchId === br.branchId;
                                    return `
                                        <button type="button" class="ps-chip-btn ${isCurBranch ? 'accent' : ''}"
                                                data-ps-checkout-node="${escapeHtml(br.headNodeId)}"
                                                style="height:19px;font-size:9.5px;padding:0 6px;"
                                                title="Basculer sans perte vers ${escapeHtml(br.branchLabel)} (${escapeHtml(br.nodes.length)} étape(s))">
                                            ${escapeHtml(br.branchLabel)} · ${escapeHtml(br.nodes.length)}
                                        </button>
                                    `;
                                }).join('')}
                            </div>
                        ` : ''}
                        <div class="ps-history-list">
                            ${[...studio.history].map((hItem, realIdx) => ({ hItem, realIdx })).reverse().slice(0, 30).map(({ hItem, realIdx }, revIdx) => {
                                const isSource = realIdx === histSourceIdx;
                                const isTreeHead = hItem.treeNodeId && studio.historyTree?.currentNodeId === hItem.treeNodeId;
                                const isCurrent = isTreeHead || (!studio.historyTree?.currentNodeId && revIdx === 0);
                                const label = cleanLayerDisplayName(hItem.label);
                                return `
                                    <div class="ps-hist-item ${isCurrent ? 'current' : ''} ${isSource ? 'hist-source' : ''} ${hItem.isSnapshot ? 'is-snapshot' : ''}">
                                        <button type="button"
                                                class="ps-hist-source-btn ${isSource ? 'active' : ''}"
                                                data-ps-hist-source="${escapeHtml(realIdx)}"
                                                title="Utiliser « ${escapeHtml(label)} » comme source du pinceau d'historique (H)"
                                                aria-label="Source du pinceau d'historique">${iconSvg('history', { size: 12 })}</button>
                                        <span class="ps-hist-label" ${hItem.treeNodeId ? `data-ps-checkout-node="${escapeHtml(hItem.treeNodeId)}"` : `data-ps-hist-restore="${escapeHtml(realIdx)}"`}
                                              title="Revenir à « ${escapeHtml(label)} » (une nouvelle retouche crée une branche, rien n'est effacé)">
                                            ${hItem.isSnapshot ? `${iconSvg('camera', { size: 11 })} ` : ''}${escapeHtml(label)}
                                        </span>
                                        ${hItem.branchLabel && hItem.branchLabel !== 'Branche Principale' ? `
                                            <span class="ps-hist-branch">${escapeHtml(hItem.branchLabel.replace('Branche ', ''))}</span>
                                        ` : ''}
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                </aside>
            </div>
        </div>
    `;
}

// ---------------------------------------------------------------------------
// 6. Rendu Temps Réel & Contrôleur d'Interactions du Canevas Atelier Calques
// ---------------------------------------------------------------------------

/**
 * Vignettes des calques : le contenu du calque à sa place dans le document,
 * sur damier. Redessinées à chaque rendu (petites, ~40 px), sans cache à invalider.
 */
// Shift appuyé ou relâché sans bouger la souris : le curseur de Ctrl+T se met à jour quand même.
let __transformCursorHook = null;
if (typeof window !== 'undefined' && !window.__kTransformCursorKeys) {
    window.__kTransformCursorKeys = true;
    const onShift = (e) => {
        if (e.key === 'Shift') __transformCursorHook?.(e.type === 'keydown');
    };
    window.addEventListener('keydown', onShift, true);
    window.addEventListener('keyup', onShift, true);
}

const TF_HANDLE_ANGLES = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };

function svgCursor(body, hot = 16) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${body}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hot} ${hot}`;
}

/** Groupe d'outils (V, M, L…) qui contient cet outil d'Edit. */
export function toolGroupOf(toolId) {
    return STUDIO_TOOL_GROUPS.find((g) => g.tools.some((t) => t.id === toolId))
        || STUDIO_TOOL_GROUPS.find((g) => g.groupId === toolId)
        || null;
}

/** Lettre affichée sur un bouton d'outil : raccourci personnalisé, sinon celui d'origine. */
function displayedToolKey(tool) {
    const group = toolGroupOf(tool.id);
    if (!group) return tool.key || '';
    const key = effectiveToolKey(group, STUDIO_TOOL_GROUPS);
    // Sous-outils (« ⇧L ») : Shift + la lettre de leur groupe.
    if (String(tool.key || '').startsWith('⇧')) return key ? `⇧${key}` : '';
    return key;
}

/** Menu du clic droit sur un outil : ses sous-outils, puis « Raccourci… ». */
export function openToolContextMenu(studio, toolId, x, y, onDone, onShowToast = () => {}) {
    const fr = getCurrentLanguage() === 'fr';
    const group = toolGroupOf(toolId);
    const toolMeta = STUDIO_TOOLS.find((t) => t.id === toolId);
    const key = group ? effectiveToolKey(group, STUDIO_TOOL_GROUPS) : (toolMeta?.key || '');
    const items = [];
    if (group && group.tools.length > 1) {
        for (const t of group.tools) {
            const target = STUDIO_TOOLS.find((s) => s.id === t.id) ? t.id : null;
            if (!target) continue;
            items.push({
                label: t.label,
                checked: studio.activeTool === t.id,
                onClick: () => { studio.activeTool = t.id; onDone?.(); },
            });
        }
        items.push({ type: 'separator' });
    }
    if (group) {
        items.push({
            label: fr ? 'Raccourci…' : 'Shortcut…',
            shortcut: key || (fr ? 'aucun' : 'none'),
            onClick: async () => {
                const picked = await captureShortcut({
                    title: `${fr ? 'Raccourci' : 'Shortcut'} : ${toolMeta?.label || group.groupId}`,
                    current: key,
                    lettersOnly: true,
                });
                if (picked == null) return;
                const lost = setToolShortcut(group.groupId, picked, STUDIO_TOOL_GROUPS);
                if (lost) {
                    const lostLabel = lost.tools[0]?.label || lost.groupId;
                    onShowToast(fr ? `${picked} était utilisé par « ${lostLabel} » : cet outil n'a plus de raccourci.` : `${picked} was used by “${lostLabel}”: that tool no longer has a shortcut.`);
                }
                onDone?.();
            },
        });
    }
    if (!items.length) return;
    openContextMenu({ x, y, title: toolMeta?.label || '', items });
}

/** Filtres modifiables d'un calque (sous sa ligne, filtres non destructifs réglables à tout moment). */
function renderLayerLiveFiltersHtml(lyr) {
    if (!Array.isArray(lyr.liveFilterStack) || !lyr.liveFilterStack.length || !lyr.liveFilterSource) return '';
    const fr = getCurrentLanguage() === 'fr';
    const items = lyr.liveFilterStack.map((f, i) => `
        <div class="ps-live-filter-row ${f.enabled === false ? 'is-off' : ''}" data-ps-lf-row="${escapeHtml(lyr.id)}:${i}" title="${fr ? 'Double-clic : modifier le filtre' : 'Double-click: edit the filter'}">
            <button type="button" class="ps-vis-btn ${f.enabled === false ? '' : 'on'}" data-ps-lf-action="toggle" data-ps-lf-layer="${escapeHtml(lyr.id)}" data-ps-lf-index="${i}" aria-label="${fr ? 'Afficher ou masquer le filtre' : 'Show or hide the filter'}">${iconSvg(f.enabled === false ? 'eyeOff' : 'eye', { size: 12 })}</button>
            <span class="ps-live-filter-name">${escapeHtml(f.label || f.kind)}</span>
            <button type="button" class="ps-mini-icon-btn" data-ps-lf-action="edit" data-ps-lf-layer="${escapeHtml(lyr.id)}" data-ps-lf-index="${i}" title="${fr ? 'Modifier' : 'Edit'}" aria-label="${fr ? 'Modifier le filtre' : 'Edit the filter'}">${iconSvg('sliders', { size: 12 })}</button>
            <button type="button" class="ps-mini-icon-btn" data-ps-lf-action="delete" data-ps-lf-layer="${escapeHtml(lyr.id)}" data-ps-lf-index="${i}" title="${fr ? 'Supprimer' : 'Delete'}" aria-label="${fr ? 'Supprimer le filtre' : 'Delete the filter'}">${iconSvg('x', { size: 12 })}</button>
        </div>`).join('');
    return `<div class="ps-live-filters" data-ps-lf-list="${escapeHtml(lyr.id)}"><div class="ps-live-filters-head">${fr ? 'Filtres' : 'Filters'}</div>${items}</div>`;
}

function emitLiveFilterAction(action, layerId, index) {
    window.dispatchEvent(new CustomEvent('kaona-live-filter', { detail: { action, layerId, index } }));
}

const RULERS_PREF_KEY = 'kaona:edit.showRulers';

/** Règles d'Edit : masquées par défaut, puis le dernier choix de l'utilisateur. */
export function readRulersPreference() {
    try { return localStorage.getItem(RULERS_PREF_KEY) === '1'; } catch { return false; }
}

/** Affiche ou masque les règles et retient le choix pour les prochains documents. */
export function setStudioRulersVisible(studio, visible) {
    if (studio) studio.showRulers = Boolean(visible);
    try { localStorage.setItem(RULERS_PREF_KEY, visible ? '1' : '0'); } catch { /* stockage indisponible */ }
}

/** Menu du clic droit sur les règles : unité, repères, masquer les règles. */
export function openRulerContextMenu(studio, x, y, onDone) {
    const fr = getCurrentLanguage() === 'fr';
    const unit = studio.rulerUnit || 'px';
    const unitItem = (id, label) => ({
        label,
        checked: unit === id,
        onClick: () => { studio.rulerUnit = id; refreshLayerStudioViewport(studio); },
    });
    const hasGuides = Array.isArray(studio.guides) && studio.guides.length > 0;
    openContextMenu({
        x,
        y,
        title: fr ? 'Règles' : 'Rulers',
        items: [
            unitItem('px', fr ? 'Pixels' : 'Pixels'),
            unitItem('mm', fr ? 'Millimètres' : 'Millimeters'),
            unitItem('cm', fr ? 'Centimètres' : 'Centimeters'),
            unitItem('%', fr ? 'Pourcentage' : 'Percent'),
            { type: 'separator' },
            {
                label: studio.showGuides !== false ? (fr ? 'Masquer les repères' : 'Hide Guides') : (fr ? 'Afficher les repères' : 'Show Guides'),
                disabled: !hasGuides,
                onClick: () => { studio.showGuides = studio.showGuides === false; onDone?.(); },
            },
            {
                label: fr ? 'Effacer les repères' : 'Clear Guides',
                disabled: !hasGuides,
                onClick: () => { studio.guides = []; onDone?.(); },
            },
            { type: 'separator' },
            {
                label: fr ? 'Masquer les règles' : 'Hide Rulers',
                shortcut: 'Ctrl+R',
                onClick: () => { setStudioRulersVisible(studio, false); onDone?.(); },
            },
        ],
    });
}

/**
 * Curseur CSS pour une poignée de transformation libre.
 * - poignées : flèche double orientée (angle de la poignée + rotation du cadre) ;
 * - angles avec proportions gardées : petit cadre lié en bas à droite ;
 * - hors du cadre : flèche courbe de rotation tournée vers le pointeur ;
 * - pivot : croix ; intérieur : déplacement.
 */
export function freeTransformCursorCss(handle, { rotation = 0, pointerAngle = 0, proportional = false } = {}) {
    if (!handle) return '';
    if (handle === 'move') return 'move';
    if (handle === 'pivot') return 'crosshair';
    const stroke = 'stroke="#000" stroke-width="1" stroke-linejoin="round"';
    if (handle === 'rotate') {
        const a = Math.round(pointerAngle + 90);
        const body = `<g transform="rotate(${a} 16 16)"><path d="M8.5 20.5a9 9 0 0 1 15 0" fill="none" stroke="#000" stroke-width="4" stroke-linecap="round"/><path d="M8.5 20.5a9 9 0 0 1 15 0" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M5 18.5l4.3 4.6 1.6-6.1z" fill="#fff" ${stroke}/><path d="M27 18.5l-4.3 4.6-1.6-6.1z" fill="#fff" ${stroke}/></g>`;
        return `${svgCursor(body)}, alias`;
    }
    const base = TF_HANDLE_ANGLES[handle];
    if (base === undefined) return '';
    const a = Math.round((((base + rotation) % 360) + 360) % 360);
    const arrow = `<g transform="rotate(${a} 16 16)"><path d="M5 16l5-5v3h12v-3l5 5-5 5v-3H10v3z" fill="#fff" ${stroke}/></g>`;
    const isCorner = handle.length === 2;
    const badge = isCorner && proportional
        ? '<rect x="22.5" y="22.5" width="8" height="6" rx="1" fill="#fff" stroke="#000" stroke-width="1"/><path d="M24 27l5-3" stroke="#000" stroke-width="1"/>'
        : '';
    const fallback = (a % 180 === 0) ? 'ew-resize' : (a % 180 === 90 ? 'ns-resize' : ((a % 180) < 90 ? 'nwse-resize' : 'nesw-resize'));
    return `${svgCursor(arrow + badge)}, ${fallback}`;
}

// Sections repliables du panneau Propriétés : leur état survit aux re-rendus du panneau.
const _openPropSections = new Set();
export function isPropSectionOpen(id) {
    return _openPropSections.has(id);
}
function closePropSection(id) {
    _openPropSections.delete(id);
}
if (typeof document !== 'undefined' && !globalThis.__kPropSectionToggle) {
    globalThis.__kPropSectionToggle = true;
    document.addEventListener('toggle', (e) => {
        const el = e.target;
        if (!(el instanceof HTMLElement) || !el.matches?.('details[data-ps-section]')) return;
        if (el.open) _openPropSections.add(el.dataset.psSection);
        else _openPropSections.delete(el.dataset.psSection);
    }, true);
    // Un bouton placé dans l'en-tête d'une section repliable agit sans replier la section.
    document.addEventListener('click', (e) => {
        if (e.target instanceof Element && e.target.closest('details[data-ps-section] > summary button')) e.preventDefault();
    }, true);
}

/** Nom affiché d'un calque ou d'une étape : sans le pictogramme de tête (✂, ◐, 🧬…). */
export function cleanLayerDisplayName(name) {
    const raw = String(name ?? '');
    // Seulement les pictogrammes et symboles décoratifs (✂ ◐ 🧬 ⚡…) : « _backup », « #1 » restent intacts.
    const cleaned = raw.replace(/^\s*(?:(?:\p{Extended_Pictographic}|[←-⇿⌀-⏿■-➿⤀-⯿])️?\s*)+/u, '').trim();
    return cleaned || raw.trim();
}

const _layerThumbCache = new WeakMap();

export function paintLayerThumbnails(studio, root = document) {
    root.querySelectorAll('[data-ps-thumb-id]').forEach((el) => {
        const lyr = studio.layers.find((l) => l.id === el.dataset.psThumbId);
        if (!lyr || !lyr.canvas || lyr.kind === 'adjustment') return;
        const box = el.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const tw = Math.max(16, Math.round((box.width || 30) * dpr));
        const th = Math.max(16, Math.round((box.height || 26) * dpr));
        let cv = el.querySelector('canvas.ps-thumb-canvas');
        if (!cv) {
            cv = document.createElement('canvas');
            cv.className = 'ps-thumb-canvas';
            el.prepend(cv);
        }
        cv.width = tw;
        cv.height = th;
        // La vignette est gardée en mémoire tant que le calque ne change pas : le panneau est
        // reconstruit à chaque rendu, mais on ne relit pas 25 Mpx pour 40 px à chaque fois.
        const key = [tw, th, studio.width, studio.height, lyr._pixelRev || 1, canvasIdentity(lyr.canvas), lyr.x, lyr.y, lyr.scale, lyr.rotation].join('|');
        let cached = _layerThumbCache.get(lyr);
        if (!cached || cached.key !== key) {
            const small = makeOffscreenCanvas(tw, th);
            const ctx = small.getContext('2d');
            const k = Math.min(tw / Math.max(1, studio.width), th / Math.max(1, studio.height));
            const offX = (tw - studio.width * k) / 2;
            const offY = (th - studio.height * k) / 2;
            const sc = Number(lyr.scale || 1) || 1;
            ctx.imageSmoothingQuality = 'medium';
            ctx.save();
            ctx.translate(offX, offY);
            ctx.scale(k, k);
            const w = lyr.canvas.width * sc;
            const h = lyr.canvas.height * sc;
            ctx.translate((lyr.x || 0) + w / 2, (lyr.y || 0) + h / 2);
            if (lyr.rotation) ctx.rotate((lyr.rotation * Math.PI) / 180);
            try {
                ctx.drawImage(lyr.canvas, -w / 2, -h / 2, w, h);
            } catch {
                /* canevas vide : la lettre de type reste affichée */
            }
            ctx.restore();
            cached = { key, canvas: small };
            _layerThumbCache.set(lyr, cached);
        }
        cv.getContext('2d').drawImage(cached.canvas, 0, 0);
    });
    root.querySelectorAll('[data-ps-mask-thumb-id]').forEach((el) => {
        const lyr = studio.layers.find((l) => l.id === el.dataset.psMaskThumbId);
        if (!lyr?.maskCanvas) return;
        const box = el.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const tw = Math.max(16, Math.round((box.width || 30) * dpr));
        const th = Math.max(16, Math.round((box.height || 26) * dpr));
        let cv = el.querySelector('canvas.ps-thumb-canvas');
        if (!cv) {
            cv = document.createElement('canvas');
            cv.className = 'ps-thumb-canvas';
            el.prepend(cv);
        }
        cv.width = tw;
        cv.height = th;
        const ctx = cv.getContext('2d');
        // Masque de calque : blanc = visible, noir = masqué, cadré sur le document.
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, tw, th);
        const k = Math.min(tw / Math.max(1, studio.width), th / Math.max(1, studio.height));
        const lw = (lyr.canvas?.width || studio.width) * (Number(lyr.scale || 1) || 1);
        const lh = (lyr.canvas?.height || studio.height) * (Number(lyr.scale || 1) || 1);
        ctx.save();
        ctx.translate((tw - studio.width * k) / 2, (th - studio.height * k) / 2);
        ctx.scale(k, k);
        ctx.translate((lyr.x || 0) + lw / 2, (lyr.y || 0) + lh / 2);
        if (lyr.rotation) ctx.rotate((lyr.rotation * Math.PI) / 180);
        ctx.imageSmoothingQuality = 'medium';
        try {
            ctx.drawImage(lyr.maskCanvas, -lw / 2, -lh / 2, lw, lh);
        } catch {
            /* masque vide */
        }
        ctx.restore();
    });
}

/**
 * Clic maintenu sur l'œil d'un calque puis glisser sur les autres yeux : tous prennent le même
 * état. Le panneau n'est pas reconstruit pendant le geste : seuls les yeux et
 * le canevas sont mis à jour, puis une étape d'historique est créée au relâchement.
 */
export function dragToggleLayerVisibility(studio, firstLayer, onDone) {
    const target = firstLayer.visible === false;
    const touched = new Set();
    const apply = (btn) => {
        const id = btn?.dataset?.psToggleVis;
        if (!id || touched.has(id)) return;
        const lyr = studio.layers.find((l) => l.id === id);
        if (!lyr) return;
        touched.add(id);
        lyr.visible = target;
        btn.classList.toggle('on', target);
        btn.innerHTML = iconSvg(target ? 'eye' : 'eyeOff', { size: 14 });
        btn.closest('.ps-layer-row')?.classList.toggle('is-hidden', !target);
    };
    apply(document.querySelector(`[data-ps-toggle-vis="${CSS.escape(firstLayer.id)}"]`));
    refreshLayerStudioViewport(studio);
    document.body.classList.add('k-eye-dragging');
    let raf = 0;
    const onMove = (ev) => {
        const hit = document.elementFromPoint(ev.clientX, ev.clientY);
        // Toute la rangée compte : on peut glisser le long de la colonne sans viser l'icône au pixel près.
        const row = hit?.closest?.('.ps-layer-row');
        const btn = hit?.closest?.('[data-ps-toggle-vis]') || row?.querySelector('[data-ps-toggle-vis]');
        if (!btn) return;
        const before = touched.size;
        apply(btn);
        if (touched.size !== before && !raf) {
            raf = requestAnimationFrame(() => {
                raf = 0;
                refreshLayerStudioViewport(studio);
            });
        }
    };
    const onUp = () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true);
        document.body.classList.remove('k-eye-dragging');
        if (raf) cancelAnimationFrame(raf);
        const fr = getCurrentLanguage() === 'fr';
        const n = touched.size;
        const label = n > 1
            ? (fr ? `${target ? 'Afficher' : 'Masquer'} ${n} calques` : `${target ? 'Show' : 'Hide'} ${n} Layers`)
            : (fr ? (target ? 'Afficher le calque' : 'Masquer le calque') : (target ? 'Show Layer' : 'Hide Layer'));
        snapshotStudioHistory(studio, label);
        onDone?.();
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
}

/** Ctrl+clic sur la vignette d'un calque : sélection = pixels non transparents du calque. */
export function selectLayerTransparency(studio, layer) {
    if (!layer || layer.kind === 'adjustment') return false;
    const W = studio.width;
    const H = studio.height;
    let cv;
    try {
        cv = rasterizeSingleStudioLayer(layer, W, H, { includeEffects: false, studio });
    } catch {
        return false;
    }
    if (!cv) return false;
    const data = cv.getContext('2d').getImageData(0, 0, W, H).data;
    const mask = new Uint8Array(W * H);
    let minX = W;
    let minY = H;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0, i = 0; y < H; y++) {
        for (let x = 0; x < W; x++, i++) {
            const a = data[i * 4 + 3];
            if (!a) continue;
            mask[i] = a;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
    }
    if (maxX < 0) return false;
    studio.selectionMask = mask;
    studio.selectionBounds = { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
    return true;
}

/**
 * Glisser une rangée du panneau Calques : une ligne montre où le calque sera déposé ; au
 * relâchement l'ordre change (une étape d'historique). Un simple clic reste une sélection.
 */
export function startLayerRowReorderDrag(studio, row, downEv, onDone) {
    const list = row.closest('.ps-layer-list');
    if (!list) return;
    const id = row.dataset.psSelectLayer;
    const startY = downEv.clientY;
    let active = false;
    let line = null;
    let dropIndex = -1; // index d'affichage (haut = 0) avant lequel déposer
    const rows = () => [...list.querySelectorAll('.ps-layer-row')];
    const onMove = (ev) => {
        if (!active) {
            if (Math.abs(ev.clientY - startY) < 5) return;
            active = true;
            row.classList.add('is-drag-source');
            document.body.classList.add('k-layer-dragging');
            line = document.createElement('div');
            line.className = 'ps-layer-drop-line';
            list.appendChild(line);
        }
        const all = rows();
        dropIndex = all.length;
        for (let i = 0; i < all.length; i++) {
            const r = all[i].getBoundingClientRect();
            if (ev.clientY < r.top + r.height / 2) {
                dropIndex = i;
                break;
            }
        }
        const listRect = list.getBoundingClientRect();
        const ref = all[Math.min(dropIndex, all.length - 1)].getBoundingClientRect();
        const y = dropIndex >= all.length ? ref.bottom + 2 : ref.top - 2;
        line.style.top = `${y - listRect.top + list.scrollTop}px`;
        // Défilement automatique près des bords de la liste.
        if (ev.clientY < listRect.top + 18) list.scrollTop -= 8;
        else if (ev.clientY > listRect.bottom - 18) list.scrollTop += 8;
    };
    const onUp = () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true);
        document.body.classList.remove('k-layer-dragging');
        row.classList.remove('is-drag-source');
        line?.remove();
        if (!active) return;
        studio.__suppressLayerRowClick = true;
        setTimeout(() => { studio.__suppressLayerRowClick = false; }, 0);
        // Affichage = pile inversée (le haut de la liste est le dernier calque du tableau).
        const display = [...studio.layers].reverse();
        const from = display.findIndex((l) => l.id === id);
        if (from === -1 || dropIndex === -1) return;
        let to = dropIndex;
        if (to > from) to -= 1;
        if (to === from) return;
        const [moved] = display.splice(from, 1);
        display.splice(to, 0, moved);
        studio.layers.splice(0, studio.layers.length, ...display.reverse());
        studio.activeLayerId = id;
        studio.selectedLayerIds = [id];
        snapshotStudioHistory(studio, 'Ordre des calques');
        onDone?.();
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
}

// Espace maintenu : main panoramique temporaire.
let __spaceHeld = false;
if (typeof window !== 'undefined' && !window.__kStudioSpacePan) {
    window.__kStudioSpacePan = true;
    const isTyping = (el) => {
        const tag = (el?.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || el?.isContentEditable;
    };
    window.addEventListener('keydown', (e) => {
        if (e.code !== 'Space' || isTyping(e.target)) return;
        const stage = document.getElementById('ps-canvas-stage');
        if (!stage) return;
        e.preventDefault();
        if (!__spaceHeld) {
            __spaceHeld = true;
            stage.classList.add('is-space-pan');
        }
    }, true);
    const release = () => {
        __spaceHeld = false;
        document.getElementById('ps-canvas-stage')?.classList.remove('is-space-pan', 'is-panning');
    };
    window.addEventListener('keyup', (e) => {
        if (e.code === 'Space') release();
    }, true);
    window.addEventListener('blur', release);
}

/** Remet la position de défilement gardée, une fois le canevas à sa taille zoomée. */
function applyPendingStageScroll(stage) {
    const want = stage.__kPendingScroll;
    if (!want) return;
    stage.scrollLeft = want.left;
    stage.scrollTop = want.top;
    if (Math.abs(stage.scrollLeft - want.left) <= 1 && Math.abs(stage.scrollTop - want.top) <= 1) stage.__kPendingScroll = null;
}

/** Valeur de zoom maximale : le canevas d'affichage ne dépasse pas ~8 000 px de côté. */
function maxStudioZoom(studio, fitScale) {
    const edge = Math.max(1, Math.max(studio.width, studio.height) * fitScale);
    return Math.max(1, Math.min(32, 8000 / edge));
}

/**
 * Navigation dans le canevas d'Edit :
 * - Ctrl (ou Alt) + molette, ou pincement du pavé tactile : zoom centré sur le pointeur ;
 * - molette seule : défilement (Shift = horizontal) ;
 * - Espace + glisser : main panoramique.
 */
export function bindStudioStageNavigation(studio) {
    const stage = document.getElementById('ps-canvas-stage');
    if (!stage || stage.__kNavBound) return;
    stage.__kNavBound = true;
    if (__spaceHeld) stage.classList.add('is-space-pan');

    // Le panneau est reconstruit à chaque action : on garde la position de défilement du canevas
    // zoomé pour que la vue ne saute pas en haut à gauche.
    const saved = studio.__stageScroll;
    if (saved && (studio.zoom || 1) > 1) {
        stage.__kPendingScroll = saved;
        applyPendingStageScroll(stage);
    }
    stage.addEventListener('scroll', () => {
        if (stage.__kPendingScroll) return;
        studio.__stageScroll = { left: stage.scrollLeft, top: stage.scrollTop };
    }, { passive: true });

    stage.addEventListener('wheel', (e) => {
        if (!(e.ctrlKey || e.metaKey || e.altKey)) return; // défilement natif
        e.preventDefault();
        const frame = document.getElementById('ps-checkerboard-frame');
        if (!frame) return;
        const before = frame.getBoundingClientRect();
        // Point du document sous le pointeur (0..1), gardé sous le pointeur après le zoom.
        const u = (e.clientX - before.left) / Math.max(1, before.width);
        const v = (e.clientY - before.top) / Math.max(1, before.height);
        const availW = Math.max(320, stage.clientWidth - 56);
        const availH = Math.max(240, stage.clientHeight - 68);
        const fitScale = Math.min(1, availW / studio.width, availH / studio.height);
        const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
        const next = (studio.zoom || 1) * Math.exp(-delta * 0.0022);
        studio.zoom = Math.max(0.1, Math.min(maxStudioZoom(studio, fitScale), Number(next.toFixed(3))));
        refreshLayerStudioViewport(studio);
        const after = frame.getBoundingClientRect();
        stage.scrollLeft += (after.left + u * after.width) - e.clientX;
        stage.scrollTop += (after.top + v * after.height) - e.clientY;
        studio.__stageScroll = { left: stage.scrollLeft, top: stage.scrollTop };
        const pill = document.querySelector('[data-ps-zoom-label]');
        if (pill) pill.textContent = `${Math.round(studio.zoom * 100)}%`;
    }, { passive: false });

    stage.addEventListener('pointerdown', (e) => {
        const middle = e.button === 1;
        if (!(__spaceHeld && e.button === 0) && !middle) return;
        e.preventDefault();
        e.stopPropagation();
        const sx = e.clientX;
        const sy = e.clientY;
        const sl = stage.scrollLeft;
        const st = stage.scrollTop;
        stage.classList.add('is-panning');
        const onMove = (ev) => {
            stage.scrollLeft = sl - (ev.clientX - sx);
            stage.scrollTop = st - (ev.clientY - sy);
            studio.__stageScroll = { left: stage.scrollLeft, top: stage.scrollTop };
        };
        const onUp = () => {
            stage.classList.remove('is-panning');
            window.removeEventListener('pointermove', onMove, true);
            window.removeEventListener('pointerup', onUp, true);
        };
        window.addEventListener('pointermove', onMove, true);
        window.addEventListener('pointerup', onUp, true);
    }, true);
}

export function refreshLayerStudioViewport(studio) {
    const compCanvas = document.getElementById('ps-composite-canvas');
    const ovCanvas = document.getElementById('ps-overlay-canvas');
    const frame = document.getElementById('ps-checkerboard-frame');
    if (!compCanvas || !ovCanvas || !frame) return;

    // Adapter l'affichage visuel dans le stage selon le facteur de zoom
    const stage = document.getElementById('ps-canvas-stage');
    const availW = Math.max(320, (stage?.clientWidth || 900) - 56);
    const availH = Math.max(240, (stage?.clientHeight || 640) - 68);
    const fitScale = Math.min(1, availW / studio.width, availH / studio.height);
    const displayScale = fitScale * (studio.zoom || 1);

    // Rendu : on compose à la résolution de l'écran (un 5000 × 5000 affiché sur 900 px
    // n'a pas besoin de 25 millions de pixels à chaque rendu) et on garde les calques coûteux en cache.
    const previewScale = studioPreviewScale(studio, displayScale, typeof window !== 'undefined' ? window.devicePixelRatio : 1);
    renderStudioCompositeToCanvas(studio, compCanvas, { pixelScale: previewScale, useLayerCache: true });

    const dispW = Math.max(80, Math.round(studio.width * displayScale));
    const dispH = Math.max(60, Math.round(studio.height * displayScale));

    frame.style.width = `${dispW}px`;
    frame.style.height = `${dispH}px`;
    frame.style.transform = studio.viewRotationDeg ? `rotate(${Number(studio.viewRotationDeg).toFixed(1)}deg)` : 'none';
    frame.style.transition = studio.isRotatingView ? 'none' : 'transform 120ms ease-out';
    compCanvas.style.width = `${dispW}px`;
    compCanvas.style.height = `${dispH}px`;

    ovCanvas.width = dispW;
    ovCanvas.height = dispH;
    ovCanvas.style.width = `${dispW}px`;
    ovCanvas.style.height = `${dispH}px`;
    if (stage?.__kPendingScroll) applyPendingStageScroll(stage);

    // Rendu du graphe Courbe au Crayon 256 LUT si le calque actif est un réglage Niveaux & Courbes
    const pencilCurveCanvas = document.getElementById('ps-pencil-curve-canvas');
    if (pencilCurveCanvas) {
        const actLyr = studio.layers.find((l) => l.id === studio.activeLayerId);
        const lut = actLyr?.adjustment?.pencilLut256;
        const pCtx = pencilCurveCanvas.getContext('2d');
        const pw = pencilCurveCanvas.width;
        const ph = pencilCurveCanvas.height;
        pCtx.clearRect(0, 0, pw, ph);
        pCtx.strokeStyle = 'rgba(255,255,255,0.08)';
        pCtx.lineWidth = 1;
        for (let g = 1; g <= 3; g++) {
            pCtx.beginPath();
            pCtx.moveTo((pw * g) / 4, 0); pCtx.lineTo((pw * g) / 4, ph);
            pCtx.moveTo(0, (ph * g) / 4); pCtx.lineTo(pw, (ph * g) / 4);
            pCtx.stroke();
        }
        pCtx.strokeStyle = 'rgba(255,255,255,0.18)';
        pCtx.setLineDash([3, 3]);
        pCtx.beginPath(); pCtx.moveTo(0, ph); pCtx.lineTo(pw, 0); pCtx.stroke();
        pCtx.setLineDash([]);
        pCtx.strokeStyle = '#dfd57c';
        pCtx.lineWidth = 1.8;
        pCtx.beginPath();
        for (let i = 0; i < 256; i++) {
            const val = Array.isArray(lut) && lut.length === 256 ? lut[i] : i;
            const px = (i / 255) * pw;
            const py = ph - (val / 255) * ph;
            if (i === 0) pCtx.moveTo(px, py);
            else pCtx.lineTo(px, py);
        }
        pCtx.stroke();
    }

    // Règles graduées (Ctrl+R) en px, mm, cm ou %
    const rulersCanvas = document.getElementById('ps-rulers-canvas');
    if (rulersCanvas && stage && studio.showRulers) {
        const sw = Math.max(100, stage.clientWidth || 900);
        const sh = Math.max(100, stage.clientHeight || 640);
        rulersCanvas.width = sw;
        rulersCanvas.height = sh;
        const stageRect = stage.getBoundingClientRect();
        const frameRect = frame.getBoundingClientRect();
        const rCtx = rulersCanvas.getContext('2d');
        rCtx.clearRect(0, 0, sw, sh);
        drawStudioRulers2D(rCtx, {
            viewportWidth: sw,
            viewportHeight: sh,
            docOriginX: frameRect.left - stageRect.left,
            docOriginY: frameRect.top - stageRect.top,
            docScale: displayScale,
            docWidth: studio.width,
            docHeight: studio.height,
            unit: studio.rulerUnit || 'px',
            dpi: 300,
            cursorDocX: studio.cursorDoc ? studio.cursorDoc.x : null,
            cursorDocY: studio.cursorDoc ? studio.cursorDoc.y : null,
        });
    }

    // Positionnement exact de l'éditeur de texte en direct sur le canevas (Double-clic / outil T)
    const liveEditor = document.getElementById('ps-live-text-editor');
    if (liveEditor) {
        const editLyr = studio.editingTextLayerId
            ? studio.layers.find((l) => l.id === studio.editingTextLayerId && l.kind === 'text' && l.textData)
            : null;
        if (editLyr) {
            const td = editLyr.textData;
            const scaledFont = Math.max(10, (Number(td.fontSize) || 56) * (editLyr.scale || 1) * displayScale);
            const tx = (editLyr.x ?? studio.width * 0.5) * displayScale;
            const ty = (editLyr.y ?? studio.height * 0.5) * displayScale;
            const lines = String(td.text || '').split('\n');
            const estW = Math.max(140, Math.min(dispW - 12, Math.max(...lines.map((s) => s.length), 6) * scaledFont * 0.68 + 28));
            const estH = Math.max(scaledFont * 1.45, lines.length * scaledFont * (Number(td.lineHeight) || 1.18) + 16);
            liveEditor.style.display = 'block';
            liveEditor.style.width = `${Math.round(estW)}px`;
            liveEditor.style.height = `${Math.round(estH)}px`;
            const align = td.align || 'center';
            const leftPx = align === 'center' ? tx - estW * 0.5 : (align === 'right' ? tx - estW : tx);
            liveEditor.style.left = `${Math.round(leftPx)}px`;
            liveEditor.style.top = `${Math.round(ty - estH * 0.5)}px`;
            liveEditor.style.fontFamily = td.fontFamily || 'Kaona Inter, Inter, sans-serif';
            liveEditor.style.fontSize = `${scaledFont.toFixed(1)}px`;
            liveEditor.style.fontWeight = String(td.variableWeight || td.fontWeight || 700);
            liveEditor.style.letterSpacing = `${((Number(td.letterSpacing) || 0) * displayScale).toFixed(1)}px`;
            liveEditor.style.lineHeight = String(td.lineHeight || 1.18);
            liveEditor.style.color = td.color || '#ffffff';
            liveEditor.style.textAlign = align;
            liveEditor.style.transform = editLyr.rotation ? `rotate(${editLyr.rotation}deg)` : 'none';
            if (liveEditor.dataset.boundLayerId !== editLyr.id) {
                liveEditor.dataset.boundLayerId = editLyr.id;
                liveEditor.value = td.text || '';
                setTimeout(() => {
                    liveEditor.focus();
                    liveEditor.select();
                }, 0);
            }
        } else {
            liveEditor.style.display = 'none';
            liveEditor.dataset.boundLayerId = '';
        }
    }

    drawStudioOverlay(studio, ovCanvas, displayScale);
}

function drawStudioOverlay(studio, ovCanvas, displayScale) {
    const ctx = ovCanvas.getContext('2d');
    ctx.clearRect(0, 0, ovCanvas.width, ovCanvas.height);

    // Masque Rapide Rubylith (Quick Mask Q)
    if (studio.quickMaskMode && studio.selectionMask) {
        ctx.save();
        ctx.fillStyle = 'rgba(235, 38, 62, 0.40)';
        const step = Math.max(1, Math.round(2 / Math.max(0.25, displayScale)));
        const cellW = Math.ceil(step * displayScale);
        for (let y = 0; y < studio.height; y += step) {
            for (let x = 0; x < studio.width; x += step) {
                if (studio.selectionMask[y * studio.width + x] < 128) {
                    ctx.fillRect(x * displayScale, y * displayScale, cellW, cellW);
                }
            }
        }
        ctx.restore();
    }

    // Afficher le cadre de sélection rectangulaire ou le contour de masque actif
    if (studio.selectionBounds) {
        const b = studio.selectionBounds;
        ctx.save();
        ctx.strokeStyle = '#dfd57c';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(
            b.x * displayScale,
            b.y * displayScale,
            b.w * displayScale,
            b.h * displayScale,
        );
        ctx.restore();
    } else if (studio.selectionMask) {
        // Tracer une bordure pointillée fine autour des pixels sélectionnés
        ctx.save();
        ctx.fillStyle = 'rgba(223, 213, 124, 0.22)';
        const step = Math.max(1, Math.round(2 / displayScale));
        for (let y = 1; y < studio.height - 1; y += step) {
            for (let x = 1; x < studio.width - 1; x += step) {
                const idx = y * studio.width + x;
                const on = studio.selectionMask[idx] > 127;
                if (!on) continue;
                const edge = (
                    studio.selectionMask[idx - 1] <= 127 ||
                    studio.selectionMask[idx + 1] <= 127 ||
                    studio.selectionMask[idx - studio.width] <= 127 ||
                    studio.selectionMask[idx + studio.width] <= 127
                );
                if (edge) {
                    ctx.fillRect(x * displayScale, y * displayScale, 2, 2);
                }
            }
        }
        ctx.restore();
    }

    // Tracer le polygone du Lasso en cours de dessin
    if (studio.activeTool === 'lasso' && Array.isArray(studio.lassoPoints) && studio.lassoPoints.length > 1) {
        ctx.save();
        ctx.strokeStyle = '#dfd57c';
        ctx.fillStyle = 'rgba(223, 213, 124, 0.14)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(studio.lassoPoints[0].x * displayScale, studio.lassoPoints[0].y * displayScale);
        for (let i = 1; i < studio.lassoPoints.length; i++) {
            ctx.lineTo(studio.lassoPoints[i].x * displayScale, studio.lassoPoints[i].y * displayScale);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }

    // Tracer le chemin Bézier / Catmull-Rom de la Plume Vectorielle (P)
    if (Array.isArray(studio.penPoints) && studio.penPoints.length > 0) {
        ctx.save();
        const smooth = studio.penPoints.length >= 3
            ? interpolateCatmullRomClosedPath(studio.penPoints, 10)
            : studio.penPoints;
        ctx.strokeStyle = '#38bdf8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(smooth[0].x * displayScale, smooth[0].y * displayScale);
        for (let i = 1; i < smooth.length; i++) {
            ctx.lineTo(smooth[i].x * displayScale, smooth[i].y * displayScale);
        }
        if (studio.penPoints.length >= 3) {
            ctx.closePath();
            ctx.fill();
        }
        ctx.stroke();

        // Dessiner les poignées d'ancrage carrées
        for (let i = 0; i < studio.penPoints.length; i++) {
            const px = studio.penPoints[i].x * displayScale;
            const py = studio.penPoints[i].y * displayScale;
            ctx.fillStyle = i === 0 ? '#dfd57c' : '#ffffff';
            ctx.strokeStyle = '#090b10';
            ctx.lineWidth = 1.5;
            ctx.fillRect(px - 4, py - 4, 8, 8);
            ctx.strokeRect(px - 4, py - 4, 8, 8);
        }
        ctx.restore();
    }

    // Source du tampon de duplication si définie
    if ((studio.activeTool === 'heal' || studio.activeTool === 'clone') && studio.cloneSource) {
        const sx = studio.cloneSource.x * displayScale;
        const sy = studio.cloneSource.y * displayScale;
        ctx.save();
        ctx.strokeStyle = '#8fd3ff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 8, 0, Math.PI * 2);
        ctx.moveTo(sx - 12, sy); ctx.lineTo(sx + 12, sy);
        ctx.moveTo(sx, sy - 12); ctx.lineTo(sx, sy + 12);
        ctx.stroke();
        ctx.restore();
    }

    // Table de Montage Multi-Plans de Travail (Artboards : Diptyques, Triptyques, Carrousels)
    if (studio.artboardLayout && studio.artboardLayout !== 'single') {
        const slices = sliceStudioArtboards(studio);
        ctx.save();
        ctx.strokeStyle = 'rgba(223, 213, 124, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 4]);
        slices.forEach((sl, idx) => {
            if (idx > 0) {
                const x = sl.x * displayScale;
                ctx.beginPath();
                ctx.moveTo(x, 0);
                ctx.lineTo(x, ovCanvas.height);
                ctx.stroke();
            }
            ctx.fillStyle = 'rgba(9, 11, 16, 0.78)';
            ctx.fillRect(sl.x * displayScale + 6, 6, 68, 18);
            ctx.fillStyle = '#dfd57c';
            ctx.font = '600 10px Inter, sans-serif';
            ctx.fillText(sl.label, sl.x * displayScale + 12, 18);
        });
        ctx.restore();
    }

    // Axes de Symétrie & Mandala
    if (studio.symmetryMode && studio.symmetryMode !== 'off') {
        const cx = ovCanvas.width * 0.5;
        const cy = ovCanvas.height * 0.5;
        ctx.save();
        ctx.strokeStyle = 'rgba(223, 213, 124, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([5, 5]);
        if (studio.symmetryMode === 'mirror-v' || studio.symmetryMode === 'quad-4') {
            ctx.beginPath();
            ctx.moveTo(cx, 0);
            ctx.lineTo(cx, ovCanvas.height);
            ctx.stroke();
        }
        if (studio.symmetryMode === 'mirror-h' || studio.symmetryMode === 'quad-4') {
            ctx.beginPath();
            ctx.moveTo(0, cy);
            ctx.lineTo(ovCanvas.width, cy);
            ctx.stroke();
        }
        if (studio.symmetryMode === 'mandala-8') {
            const maxR = Math.hypot(ovCanvas.width, ovCanvas.height);
            for (let k = 0; k < 4; k++) {
                const ang = (k * Math.PI) / 4;
                const dx = Math.cos(ang) * maxR;
                const dy = Math.sin(ang) * maxR;
                ctx.beginPath();
                ctx.moveTo(cx - dx, cy - dy);
                ctx.lineTo(cx + dx, cy + dy);
                ctx.stroke();
            }
        }
        ctx.restore();
    }

    // Tranches d'Export Multi-Échelles (B10 Slices)
    if ((Array.isArray(studio.slices) && studio.slices.length > 0) || studio.slicePreviewBounds) {
        ctx.save();
        (studio.slices || []).forEach((sl, idx) => {
            const rx = sl.x * displayScale;
            const ry = sl.y * displayScale;
            const rw = sl.width * displayScale;
            const rh = sl.height * displayScale;
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
            ctx.strokeRect(rx, ry, rw, rh);
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(12, 22, 34, 0.88)';
            ctx.fillRect(rx, ry, Math.min(rw, 92), 18);
            ctx.fillStyle = '#38bdf8';
            ctx.font = '700 10px Inter, sans-serif';
            ctx.fillText(`✂ ${String(idx + 1).padStart(2, '0')} · ${sl.width}×${sl.height}`, rx + 5, ry + 12.5);
        });
        if (studio.slicePreviewBounds) {
            const b = studio.slicePreviewBounds;
            ctx.strokeStyle = '#dfd57c';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([5, 3]);
            ctx.strokeRect(b.x * displayScale, b.y * displayScale, b.w * displayScale, b.h * displayScale);
        }
        ctx.restore();
    }

    // Guides Magnétiques d'Alignement (Smart Guides roses #ff40b5) lors du déplacement
    if (Array.isArray(studio.activeSmartGuides) && studio.activeSmartGuides.length > 0) {
        ctx.save();
        ctx.strokeStyle = '#ff40b5';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 2]);
        for (const g of studio.activeSmartGuides) {
            ctx.beginPath();
            if (g.axis === 'vertical') {
                const gx = g.pos * displayScale;
                ctx.moveTo(gx, 0);
                ctx.lineTo(gx, ovCanvas.height);
            } else {
                const gy = g.pos * displayScale;
                ctx.moveTo(0, gy);
                ctx.lineTo(ovCanvas.width, gy);
            }
            ctx.stroke();
        }
        ctx.restore();
    }

    // Lasso Magnétique Live-Wire, Règle/Rapporteur d'horizon & Épingles de Comptage
    if (studio.activeTool === 'magnetic-lasso' && Array.isArray(studio.magneticAnchors) && studio.magneticAnchors.length > 0) {
        ctx.save();
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        const pts = studio.magneticPathPreview?.length ? studio.magneticPathPreview : studio.magneticAnchors;
        ctx.moveTo(pts[0].x * displayScale, pts[0].y * displayScale);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * displayScale, pts[i].y * displayScale);
        ctx.stroke();
        for (const a of studio.magneticAnchors) {
            ctx.fillStyle = '#dfd57c';
            ctx.fillRect(a.x * displayScale - 3, a.y * displayScale - 3, 6, 6);
        }
        ctx.restore();
    }
    if (studio.rulerLine) {
        const rl = studio.rulerLine;
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rl.x1 * displayScale, rl.y1 * displayScale);
        ctx.lineTo(rl.x2 * displayScale, rl.y2 * displayScale);
        ctx.stroke();
        ctx.restore();
    }
    if (Array.isArray(studio.countPins) && studio.countPins.length > 0) {
        ctx.save();
        studio.countPins.forEach((pin, idx) => {
            const px = pin.x * displayScale;
            const py = pin.y * displayScale;
            ctx.fillStyle = '#dfd57c';
            ctx.beginPath();
            ctx.arc(px, py, 8, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#090b10';
            ctx.font = '700 10px Inter, sans-serif';
            ctx.fillText(String(idx + 1), px - 3, py + 3.5);
        });
        ctx.restore();
    }

    // Repères Magnétiques Utilisateur (Guides cyan #00e5ff tirés depuis les règles — Ctrl+; pour masquer/afficher)
    if (studio.showGuides !== false && Array.isArray(studio.guides) && studio.guides.length > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(0, 229, 255, 0.85)';
        ctx.lineWidth = 1.25;
        for (const g of studio.guides) {
            ctx.beginPath();
            if (g.axis === 'x') {
                const gx = g.pos * displayScale;
                ctx.moveTo(gx, 0);
                ctx.lineTo(gx, ovCanvas.height);
            } else {
                const gy = g.pos * displayScale;
                ctx.moveTo(0, gy);
                ctx.lineTo(ovCanvas.width, gy);
            }
            ctx.stroke();
        }
        ctx.restore();
    }

    // Gizmo de Transformation Libre interactive `Ctrl+T` (8 poignées + tige de rotation + pivot + 4 coins perspective)
    if (studio.freeTransform?.box) {
        const b = studio.freeTransform.box;
        const corners = (b.corners && b.corners.length === 4) ? b.corners : [
            { x: b.x, y: b.y },
            { x: b.x + b.width, y: b.y },
            { x: b.x + b.width, y: b.y + b.height },
            { x: b.x, y: b.y + b.height },
        ];
        ctx.save();
        const pivX = (b.pivotX ?? (b.x + b.width * 0.5)) * displayScale;
        const pivY = (b.pivotY ?? (b.y + b.height * 0.5)) * displayScale;
        if (b.rotation && !b.perspectiveActive) {
            ctx.translate(pivX, pivY);
            ctx.rotate((b.rotation * Math.PI) / 180);
            ctx.translate(-pivX, -pivY);
        }

        // Contour quadrilatère bleu/or
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(corners[0].x * displayScale, corners[0].y * displayScale);
        for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x * displayScale, corners[i].y * displayScale);
        ctx.closePath();
        ctx.stroke();

        // Grille des tiers interne subtile
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
        ctx.lineWidth = 1;
        for (let t = 1; t <= 2; t++) {
            const fx = (b.x + (b.width * t) / 3) * displayScale;
            const fy = (b.y + (b.height * t) / 3) * displayScale;
            ctx.beginPath();
            ctx.moveTo(fx, b.y * displayScale);
            ctx.lineTo(fx, (b.y + b.height) * displayScale);
            ctx.moveTo(b.x * displayScale, fy);
            ctx.lineTo((b.x + b.width) * displayScale, fy);
            ctx.stroke();
        }

        // Tige supérieure de rotation
        const topMidX = ((corners[0].x + corners[1].x) * 0.5) * displayScale;
        const topMidY = ((corners[0].y + corners[1].y) * 0.5) * displayScale;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(topMidX, topMidY);
        ctx.lineTo(topMidX, topMidY - 22);
        ctx.stroke();
        ctx.fillStyle = '#dfd57c';
        ctx.beginPath();
        ctx.arc(topMidX, topMidY - 22, 5, 0, Math.PI * 2);
        ctx.fill();

        // 8 poignées carrées (4 sommets + 4 milieux d'arêtes)
        const handlePts = [
            corners[0],
            corners[1],
            corners[2],
            corners[3],
            { x: (corners[0].x + corners[1].x) * 0.5, y: (corners[0].y + corners[1].y) * 0.5 },
            { x: (corners[1].x + corners[2].x) * 0.5, y: (corners[1].y + corners[2].y) * 0.5 },
            { x: (corners[2].x + corners[3].x) * 0.5, y: (corners[2].y + corners[3].y) * 0.5 },
            { x: (corners[3].x + corners[0].x) * 0.5, y: (corners[3].y + corners[0].y) * 0.5 },
        ];
        for (const hp of handlePts) {
            const hx = hp.x * displayScale;
            const hy = hp.y * displayScale;
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#090b10';
            ctx.lineWidth = 1.5;
            ctx.fillRect(hx - 4.5, hy - 4.5, 9, 9);
            ctx.strokeRect(hx - 4.5, hy - 4.5, 9, 9);
        }

        // Réticule du pivot central
        ctx.strokeStyle = '#dfd57c';
        ctx.beginPath();
        ctx.arc(pivX, pivY, 4.5, 0, Math.PI * 2);
        ctx.moveTo(pivX - 8, pivY); ctx.lineTo(pivX + 8, pivY);
        ctx.moveTo(pivX, pivY - 8); ctx.lineTo(pivX, pivY + 8);
        ctx.stroke();

        // Pilule d'état (dimensions + angle + rappel Legacy / Moderne)
        const legacy = isLegacyFreeTransformEnabled();
        const frHud = getCurrentLanguage() === 'fr';
        const keysTxt = frHud ? 'Entrée valide · Échap annule' : 'Enter commits · Esc cancels';
        const modeTxt = legacy
            ? (frHud ? 'Maj = proportionnel' : 'Shift = proportional')
            : (frHud ? 'proportionnel (Maj = libre)' : 'proportional (Shift = free)');
        const badgeTxt = `${Math.round(b.width)}×${Math.round(b.height)} px · ${(b.rotation || 0).toFixed(1)}° · ${modeTxt} · ${keysTxt}`;
        ctx.font = '600 10px Inter, sans-serif';
        const tw = ctx.measureText(badgeTxt).width + 14;
        const bx = Math.max(4, Math.min(ovCanvas.width - tw - 4, topMidX - tw * 0.5));
        const by = Math.max(4, (b.y + b.height) * displayScale + 8);
        ctx.fillStyle = 'rgba(9, 11, 16, 0.88)';
        ctx.fillRect(bx, by, tw, 20);
        ctx.fillStyle = '#ececf0';
        ctx.fillText(badgeTxt, bx + 7, by + 13.5);
        ctx.restore();
    }

    // v2.1 : Poignées de Rayon d'Arrondi dynamiques sur le canevas pour les formes Rectangles Arrondis
    const activeShapeLyr = studio.layers.find((l) => l.id === studio.activeLayerId && l.kind === 'shape' && l.shapeData);
    if (activeShapeLyr && (activeShapeLyr.shapeData.shapeType === 'rounded-rect' || !activeShapeLyr.shapeData.shapeType) && !studio.freeTransform) {
        const sd = activeShapeLyr.shapeData;
        const sw = sd.rectW || Math.round(studio.width * 0.4);
        const sh = sd.rectH || Math.round(studio.height * 0.4);
        const sx = activeShapeLyr.x ?? Math.round((studio.width - sw) / 2);
        const sy = activeShapeLyr.y ?? Math.round((studio.height - sh) / 2);
        const maxRad = Math.max(0, Math.floor(Math.min(sw, sh) * 0.5));
        const rad = Math.max(8, Math.min(maxRad, Number(sd.cornerRadius ?? 20)));
        const inset = Math.max(10, Math.min(Math.min(sw, sh) * 0.42, rad + 10));
        const corners = [
            { x: sx + inset, y: sy + inset },
            { x: sx + sw - inset, y: sy + inset },
            { x: sx + sw - inset, y: sy + sh - inset },
            { x: sx + inset, y: sy + sh - inset },
        ];
        ctx.save();
        for (const cp of corners) {
            const px = cp.x * displayScale;
            const py = cp.y * displayScale;
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(px, py, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }
        ctx.restore();
    }

    // v2.1 : Cadre de Recadrage Studio (Crop C) & Recadrage en Perspective (4 coins libres)
    if (studio.activeTool === 'crop' && studio.cropBox) {
        const cb = studio.cropBox;
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
        const rx = cb.x * displayScale;
        const ry = cb.y * displayScale;
        const rw = cb.w * displayScale;
        const rh = cb.h * displayScale;
        ctx.fillRect(0, 0, ovCanvas.width, ry);
        ctx.fillRect(0, ry + rh, ovCanvas.width, Math.max(0, ovCanvas.height - (ry + rh)));
        ctx.fillRect(0, ry, rx, rh);
        ctx.fillRect(rx + rw, ry, Math.max(0, ovCanvas.width - (rx + rw)), rh);
        ctx.strokeStyle = '#dfd57c';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(rx, ry, rw, rh);
        ctx.strokeStyle = 'rgba(255,255,255,0.34)';
        ctx.lineWidth = 1;
        for (let t = 1; t <= 2; t++) {
            ctx.beginPath();
            ctx.moveTo(rx + (rw * t) / 3, ry); ctx.lineTo(rx + (rw * t) / 3, ry + rh);
            ctx.moveTo(rx, ry + (rh * t) / 3); ctx.lineTo(rx + rw, ry + (rh * t) / 3);
            ctx.stroke();
        }
        ctx.restore();
    } else if (studio.activeTool === 'perspective-crop' && Array.isArray(studio.perspectiveCropCorners) && studio.perspectiveCropCorners.length === 4) {
        const pts = studio.perspectiveCropCorners;
        ctx.save();
        ctx.strokeStyle = '#dfd57c';
        ctx.fillStyle = 'rgba(223, 213, 124, 0.10)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(pts[0].x * displayScale, pts[0].y * displayScale);
        for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x * displayScale, pts[i].y * displayScale);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        for (const p of pts) {
            ctx.fillStyle = '#ffffff';
            ctx.strokeStyle = '#090b10';
            ctx.fillRect(p.x * displayScale - 4.5, p.y * displayScale - 4.5, 9, 9);
            ctx.strokeRect(p.x * displayScale - 4.5, p.y * displayScale - 4.5, 9, 9);
        }
        ctx.restore();
    }

    // v2.1 : 4 Échantillonneurs de couleur fixes (#1..#4 posés par Shift+Clic Pipette) & Notes textuelles
    if (Array.isArray(studio.colorSamplers) && studio.colorSamplers.length > 0) {
        ctx.save();
        studio.colorSamplers.forEach((sp, idx) => {
            const px = sp.x * displayScale;
            const py = sp.y * displayScale;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(px, py, 6, 0, Math.PI * 2);
            ctx.moveTo(px - 10, py); ctx.lineTo(px + 10, py);
            ctx.moveTo(px, py - 10); ctx.lineTo(px, py + 10);
            ctx.stroke();
            ctx.fillStyle = 'rgba(9, 11, 16, 0.88)';
            ctx.fillRect(px + 8, py - 16, 62, 16);
            ctx.fillStyle = sp.hex || '#dfd57c';
            ctx.font = '700 9.5px Inter, sans-serif';
            ctx.fillText(`#${idx + 1} ${sp.hex || ''}`, px + 11, py - 5);
        });
        ctx.restore();
    }
    if (Array.isArray(studio.notes) && studio.notes.length > 0) {
        ctx.save();
        studio.notes.forEach((nt, idx) => {
            const px = nt.x * displayScale;
            const py = nt.y * displayScale;
            ctx.fillStyle = '#facc15';
            ctx.strokeStyle = '#090b10';
            ctx.lineWidth = 1.4;
            ctx.fillRect(px - 8, py - 8, 16, 16);
            ctx.strokeRect(px - 8, py - 8, 16, 16);
            ctx.fillStyle = '#090b10';
            ctx.font = '700 10px Inter, sans-serif';
            ctx.fillText(String(idx + 1), px - 3, py + 3.5);
        });
        ctx.restore();
    }

    // v2.1 : Aperçu Direct (Clone Source Overlay) à l'intérieur du curseur du Tampon / Correcteur !
    if ((studio.activeTool === 'clone' || studio.activeTool === 'heal') && studio.cloneSource && studio.cursorDoc && !studio.brushLiveResizeHud) {
        const compCanvas = document.getElementById('ps-composite-canvas');
        if (compCanvas) {
            const radDoc = Math.max(4, (studio.brushSize || 36) * 0.5);
            const radDisp = radDoc * displayScale;
            const cx = studio.cursorDoc.x * displayScale;
            const cy = studio.cursorDoc.y * displayScale;
            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, radDisp, 0, Math.PI * 2);
            ctx.clip();
            ctx.globalAlpha = 0.72;
            ctx.drawImage(
                compCanvas,
                Math.max(0, studio.cloneSource.x - radDoc),
                Math.max(0, studio.cloneSource.y - radDoc),
                radDoc * 2,
                radDoc * 2,
                cx - radDisp,
                cy - radDisp,
                radDisp * 2,
                radDisp * 2,
            );
            ctx.restore();
            ctx.save();
            ctx.strokeStyle = 'rgba(223, 213, 124, 0.92)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.arc(cx, cy, radDisp, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
        }
    }

    // v2.1 : Anneau de Comparaison Pipette (Eyedropper Ring : haut = nouvelle couleur, bas = ancienne couleur, contour gris neutre)
    if (studio.activeTool === 'eyedropper' && studio.eyedropperCompareColor && studio.cursorDoc) {
        const cx = studio.cursorDoc.x * displayScale;
        const cy = studio.cursorDoc.y * displayScale;
        const outerR = 34;
        const innerR = 22;
        ctx.save();
        ctx.strokeStyle = '#808080';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(cx, cy, outerR + 3, 0, Math.PI * 2);
        ctx.stroke();
        // Demi-anneau supérieur : nouvelle couleur échantillonnée
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, Math.PI, Math.PI * 2);
        ctx.arc(cx, cy, innerR, Math.PI * 2, Math.PI, true);
        ctx.closePath();
        ctx.fillStyle = studio.fgColor || '#ffffff';
        ctx.fill();
        // Demi-anneau inférieur : couleur précédente
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, 0, Math.PI);
        ctx.arc(cx, cy, innerR, Math.PI, 0, true);
        ctx.closePath();
        ctx.fillStyle = studio.eyedropperCompareColor;
        ctx.fill();
        ctx.restore();
    }

    // v2.1 : Cercle Rouge Temps Réel du geste universel `Ctrl+Alt + Clic-droit glissé` (Diamètre X / Dureté Y)
    if (studio.brushLiveResizeHud) {
        const hud = studio.brushLiveResizeHud;
        const cx = hud.x * displayScale;
        const cy = hud.y * displayScale;
        const rDisp = Math.max(3, (hud.diameter * 0.5) * displayScale);
        const hardFrac = Math.max(0.05, Math.min(1, hud.hardness / 100));
        ctx.save();
        const grad = ctx.createRadialGradient(cx, cy, rDisp * hardFrac * 0.85, cx, cy, rDisp);
        grad.addColorStop(0, 'rgba(239, 68, 68, 0.58)');
        grad.addColorStop(1, 'rgba(239, 68, 68, 0.06)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, rDisp, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        const label = `Ø ${Math.round(hud.diameter)} px · Dureté ${Math.round(hud.hardness)}%`;
        ctx.font = '700 10.5px Inter, sans-serif';
        const tw = ctx.measureText(label).width + 14;
        ctx.fillStyle = 'rgba(9, 11, 16, 0.90)';
        ctx.fillRect(cx - tw * 0.5, cy + rDisp + 8, tw, 20);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, cx - tw * 0.5 + 7, cy + rDisp + 21.5);
        ctx.restore();
    }
}

function paintSmoothBrushDab(ctx, x, y, radius, hardness, hexColor, opacity, erase = false) {
    ctx.save();
    const r = Math.max(1.5, radius);
    const hardStop = Math.max(0, Math.min(0.96, hardness / 100));
    const [cr, cg, cb] = hexToRgba(hexColor, 1);

    if (erase) {
        ctx.globalCompositeOperation = 'destination-out';
        const grad = ctx.createRadialGradient(x, y, r * hardStop, x, y, r);
        grad.addColorStop(0, `rgba(0,0,0,${clamp01(opacity)})`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
    } else {
        const grad = ctx.createRadialGradient(x, y, r * hardStop, x, y, r);
        grad.addColorStop(0, `rgba(${cr},${cg},${cb},${clamp01(opacity)})`);
        grad.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
        ctx.fillStyle = grad;
    }

    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

function paintCustomBrushTipDab(ctx, x, y, diameter, customBrush, hexColor, opacity, erase = false, angleDeg = 0) {
    if (!customBrush || !customBrush.alphaMask || !customBrush.width || !customBrush.height) {
        paintSmoothBrushDab(ctx, x, y, diameter * 0.5, 75, hexColor, opacity, erase);
        return;
    }
    const [cr, cg, cb] = hexToRgba(hexColor, 1);
    const bw = customBrush.width;
    const bh = customBrush.height;
    const tipCanvas = makeOffscreenCanvas(bw, bh);
    const tCtx = tipCanvas.getContext('2d');
    const img = tCtx.createImageData(bw, bh);
    for (let i = 0; i < bw * bh; i++) {
        const a = Math.round(customBrush.alphaMask[i] * clamp01(opacity));
        img.data[i * 4] = erase ? 0 : cr;
        img.data[i * 4 + 1] = erase ? 0 : cg;
        img.data[i * 4 + 2] = erase ? 0 : cb;
        img.data[i * 4 + 3] = a;
    }
    tCtx.putImageData(img, 0, 0);

    ctx.save();
    if (erase) ctx.globalCompositeOperation = 'destination-out';
    ctx.translate(x, y);
    if (angleDeg) ctx.rotate((angleDeg * Math.PI) / 180);
    const maxDim = Math.max(1, bw, bh);
    const scale = Math.max(2, diameter) / maxDim;
    ctx.drawImage(tipCanvas, (-bw * scale) * 0.5, (-bh * scale) * 0.5, bw * scale, bh * scale);
    ctx.restore();
}

export function bindLayerStudioEvents({
    studio,
    onRenderApp,
    onShowToast,
    onOpenPsdFile,
    onExportPsdBytes,
    onExportGifBytes,
    onSendMergedToCatalog,
    onSwitchProject,
    onCloseProject,
    onNewProject,
    onOpenRecentPsd,
    onOpenFaceWarpAndBokehModal,
    onExportSvgFile,
    onOpenMultiScaleExportModal,
    onImportAdobePacks,
    onLoadSystemFonts,
    onOpenSmartObjectSubTab,
    onCommitSmartObjectSubTab,
    onOpenSelectAndMaskModal,
    onOpenBatchProcessorModal,
    onExportOraBytes,
    onSendToKaonaCreate,
    onOpenRawFilterModal,
    onOpenLiveFilter,
    onImportSvgFile,
    onExportTiff16Bytes,
    onExportExr32Bytes,
    onExportPdfVectorBytes,
    onExportAtnBytes,
    onSaveInPlace,
    onOpenTypeWarpAndOpenTypeModal,
}) {
    // Kit 1.3.0 cascade (s7·e3) : le calque qui vient d'être ajouté arrive dans la liste.
    revealNewLayerRows();
    const getActiveLayer = () => studio.layers.find((l) => l.id === studio.activeLayerId) || studio.layers[studio.layers.length - 1] || null;
    const getActiveCustomBrush = () => (studio.customBrushes || []).find((b) => b.id === studio.activeCustomBrushId) || null;
    if (!studio.actionRecorder) studio.actionRecorder = new StudioActionRecorder();
    preloadStudioBundledLuts().catch(() => {});

    document.getElementById('ps-save-inplace-btn')?.addEventListener('click', () => {
        if (onSaveInPlace) onSaveInPlace(studio);
    });

    // ── v2.0 : Profondeur 8/16/32-bit, Modes Couleur, Règles & Guides, Ctrl+T, filtre RAW, SVG, Actions, Exports & Impression ──
    document.getElementById('ps-bitdepth-select')?.addEventListener('change', (e) => {
        const depth = Number(e.target.value) || 8;
        studio.bitDepth = depth === 32 ? 32 : (depth === 16 ? 16 : 8);
        onShowToast(`✦ Précision Atelier basculée en ${studio.bitDepth === 32 ? '32-bit Float linéaire HDR' : `${studio.bitDepth}-bit sans banding`}`);
        onRenderApp();
    });
    document.getElementById('ps-colormode-select')?.addEventListener('change', (e) => {
        studio.colorMode = e.target.value || 'rgb';
        const label = STUDIO_COLOR_MODES.find((m) => m.id === studio.colorMode)?.label || studio.colorMode.toUpperCase();
        onShowToast(`🎨 Espace colorimétrique du document : ${label}`);
        onRenderApp();
    });
    document.getElementById('ps-toggle-rulers-btn')?.addEventListener('click', () => {
        setStudioRulersVisible(studio, !studio.showRulers);
        onRenderApp();
    });
    // Clic droit sur une règle (ou leur coin) : unité, repères, masquer.
    for (const id of ['ps-ruler-unit-btn', 'ps-ruler-hit-h', 'ps-ruler-hit-v', 'ps-rulers-canvas']) {
        document.getElementById(id)?.addEventListener('contextmenu', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            openRulerContextMenu(studio, ev.clientX, ev.clientY, onRenderApp);
        });
    }
    document.getElementById('ps-ruler-unit-btn')?.addEventListener('click', () => {
        const order = ['px', 'mm', 'cm', '%'];
        const cur = order.indexOf(studio.rulerUnit || 'px');
        studio.rulerUnit = order[(cur + 1) % order.length];
        refreshLayerStudioViewport(studio);
    });

    const bindRulerGuideDrag = (hitEl, axis) => {
        if (!hitEl) return;
        hitEl.addEventListener('pointerdown', (ev) => {
            ev.preventDefault();
            const onUp = (upEv) => {
                window.removeEventListener('pointerup', onUp);
                const ov = document.getElementById('ps-overlay-canvas');
                if (!ov) return;
                const rect = ov.getBoundingClientRect();
                const pos = axis === 'y'
                    ? ((upEv.clientY - rect.top) / Math.max(1, rect.height)) * studio.height
                    : ((upEv.clientX - rect.left) / Math.max(1, rect.width)) * studio.width;
                if (pos >= 0 && pos <= (axis === 'y' ? studio.height : studio.width)) {
                    if (!Array.isArray(studio.guides)) studio.guides = [];
                    studio.guides.push({ id: `guide-${Date.now()}`, axis, pos: Math.round(pos) });
                    studio.showGuides = true;
                    onShowToast(`📏 Guide magnétique ${axis === 'y' ? 'horizontal' : 'vertical'} posé à ${Math.round(pos)} px (Ctrl+; pour masquer/afficher)`);
                    refreshLayerStudioViewport(studio);
                }
            };
            window.addEventListener('pointerup', onUp);
        });
    };
    bindRulerGuideDrag(document.getElementById('ps-ruler-hit-h'), 'y');
    bindRulerGuideDrag(document.getElementById('ps-ruler-hit-v'), 'x');

    document.getElementById('ps-free-transform-btn')?.addEventListener('click', () => {
        if (studio.freeTransform) {
            commitStudioFreeTransform(studio);
            onShowToast('✓ Transformation Libre appliquée');
        } else {
            const started = startStudioFreeTransform(studio);
            if (!started) {
                onShowToast('Sélectionne un calque Pixel, Texte ou Forme pour lancer Ctrl+T.');
                return;
            }
            const legacy = isLegacyFreeTransformEnabled();
            onShowToast(`⊞ Transformation Libre Ctrl+T (${legacy ? 'Mode Hérité : Shift = proportionnel' : 'Moderne : Proportionnel par défaut, Shift = libre, Ctrl+Coin = Perspective'})`);
        }
        onRenderApp();
    });
    document.getElementById('ps-commit-transform-btn')?.addEventListener('click', () => {
        if (commitStudioFreeTransform(studio)) {
            onShowToast('✓ Transformation Libre validée');
            onRenderApp();
        }
    });
    document.getElementById('ps-cancel-transform-btn')?.addEventListener('click', () => {
        if (cancelStudioFreeTransform(studio)) {
            onShowToast('Transformation Libre annulée');
            onRenderApp();
        }
    });

    const triggerRawFilterOnActiveLayer = () => {
        const lyr = getActiveLayer();
        if (!lyr || lyr.kind === 'adjustment') {
            onShowToast('Sélectionne un calque Pixel, Texte, Forme ou Objet Dynamique pour ouvrir le Filtre RAW.');
            return;
        }
        if (onOpenRawFilterModal) {
            onOpenRawFilterModal(lyr, studio);
        }
    };
    document.getElementById('ps-raw-filter-btn')?.addEventListener('click', triggerRawFilterOnActiveLayer);
    document.getElementById('ps-prop-raw-filter-btn')?.addEventListener('click', triggerRawFilterOnActiveLayer);
    document.getElementById('ps-reset-raw-filter-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.cameraRawFilter = null;
        snapshotStudioHistory(studio, `Réinitialiser le filtre RAW « ${lyr.name} »`);
        onShowToast('Filtre RAW réinitialisé sur ce calque');
        onRenderApp();
    });

    document.getElementById('ps-import-svg-btn')?.addEventListener('click', () => {
        if (onImportSvgFile) {
            onImportSvgFile(studio);
            return;
        }
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.svg,image/svg+xml';
        inp.onchange = async () => {
            const f = inp.files?.[0];
            if (!f) return;
            const txt = await f.text();
            const created = importSvgIntoStudioLayers(studio, txt, f.name);
            onShowToast(`✒ ${created.length} calque(s) vectoriel(s) importé(s) depuis « ${f.name} »`);
            onRenderApp();
        };
        inp.click();
    });

    // Enregistreur d'Actions Direct (● Rec / ■ Stop / ▶ Play / .ATN)
    document.getElementById('ps-action-rec-btn')?.addEventListener('click', () => {
        const rec = studio.actionRecorder;
        if (rec.recording) {
            const saved = rec.stopRecording();
            onShowToast(saved ? `■ Action « ${saved.name} » sauvegardée (${saved.steps.length} étape(s))` : '■ Enregistrement arrêté (aucune étape capturée)');
        } else {
            const name = rec.startRecording(`Action Atelier #${rec.actions.length + 1}`);
            onShowToast(`● Enregistrement en direct démarré : « ${name} » — applique tes réglages puis clique sur ■ Stop`);
        }
        onRenderApp();
    });
    document.getElementById('ps-action-play-btn')?.addEventListener('click', async () => {
        const selId = document.getElementById('ps-action-play-select')?.value || studio.actionRecorder.actions[0]?.id;
        const lyr = getActiveLayer();
        if (!selId || !lyr) return;
        const count = await studio.actionRecorder.playAction(selId, async (step) => {
            if (step.op === 'cameraRaw' && step.params) {
                lyr.cameraRawFilter = { ...(lyr.cameraRawFilter || {}), ...step.params, enabled: true };
            } else if (step.op === 'opacity' && step.params?.opacity !== undefined) {
                lyr.opacity = clamp01(Number(step.params.opacity));
            } else if (step.op === 'blendMode' && step.params?.blendMode) {
                lyr.blendMode = step.params.blendMode;
            } else if (step.op === 'freeTransform' && step.params) {
                if (step.params.x !== undefined) lyr.x = step.params.x;
                if (step.params.y !== undefined) lyr.y = step.params.y;
                if (step.params.scale !== undefined) lyr.scale = step.params.scale;
                if (step.params.rotation !== undefined) lyr.rotation = step.params.rotation;
            }
        });
        snapshotStudioHistory(studio, `Exécution Action (${count} étapes)`);
        onShowToast(`▶ Action rejouée sur « ${lyr.name} » (${count} étape(s))`);
        onRenderApp();
    });
    document.getElementById('ps-action-export-atn-btn')?.addEventListener('click', () => {
        const bytes = exportRecordedActionsToAtnBytes('Kaona Studio Actions', studio.actionRecorder.actions);
        if (onExportAtnBytes) {
            onExportAtnBytes(bytes, 'Kaona_Studio_Actions.atn');
        } else {
            const blob = new Blob([bytes], { type: 'application/octet-stream' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'Kaona_Studio_Actions.atn';
            a.click();
            onShowToast(`💾 Fichier .ATN exporté (${bytes.byteLength} octets)`);
        }
    });

    // Exports Haute Précision (TIFF 16-bit, OpenEXR 32-bit, PDF Vectoriel) & Impression Système Directe (Ctrl+P)
    document.getElementById('ps-save-tiff16-btn')?.addEventListener('click', () => {
        const bytes = exportStudioToTiff16Bytes(studio);
        const stem = String(studio.docName || 'Atelier').replace(/\.[^.]+$/, '');
        if (onExportTiff16Bytes) onExportTiff16Bytes(bytes, `${stem}_16bit.tiff`);
    });
    document.getElementById('ps-save-exr32-btn')?.addEventListener('click', () => {
        const bytes = exportStudioToExr32Bytes(studio);
        const stem = String(studio.docName || 'Atelier').replace(/\.[^.]+$/, '');
        if (onExportExr32Bytes) onExportExr32Bytes(bytes, `${stem}_32bit.exr`);
    });
    document.getElementById('ps-save-pdf-vec-btn')?.addEventListener('click', () => {
        const bytes = exportStudioToVectorPdfDocumentBytes(studio);
        const stem = String(studio.docName || 'Atelier').replace(/\.[^.]+$/, '');
        if (onExportPdfVectorBytes) onExportPdfVectorBytes(bytes, `${stem}_vector.pdf`);
    });
    document.getElementById('ps-direct-print-btn')?.addEventListener('click', () => {
        const comp = makeOffscreenCanvas(studio.width, studio.height);
        renderStudioCompositeToCanvas(studio, comp);
        openDirectSystemPrintModal({
            title: studio.docName || 'Atelier Calques',
            imageDataUrl: comp.toDataURL('image/png'),
            imageWidth: studio.width,
            imageHeight: studio.height,
        });
    });

    // Édition de texte en direct sur le canevas (Double-clic ou bouton Propriétés)
    document.getElementById('ps-edit-text-on-canvas-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (lyr && lyr.kind === 'text') {
            studio.editingTextLayerId = lyr.id;
            refreshLayerStudioViewport(studio);
        }
    });
    const liveEditor = document.getElementById('ps-live-text-editor');
    if (liveEditor) {
        let origTextBackup = null;
        liveEditor.addEventListener('focus', () => {
            const editLyr = studio.layers.find((l) => l.id === studio.editingTextLayerId);
            origTextBackup = editLyr?.textData?.text ?? '';
        });
        liveEditor.addEventListener('input', () => {
            const editLyr = studio.layers.find((l) => l.id === studio.editingTextLayerId);
            if (editLyr && editLyr.textData) {
                editLyr.textData.text = liveEditor.value;
                editLyr.name = `${liveEditor.value.split('\n')[0].slice(0, 22) || 'Texte'}`;
                refreshLayerStudioViewport(studio);
            }
        });
        liveEditor.addEventListener('keydown', (ev) => {
            ev.stopPropagation();
            const editLyr = studio.layers.find((l) => l.id === studio.editingTextLayerId);
            if (ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && editLyr?.textData) {
                ev.preventDefault();
                const delta = ev.key === 'ArrowRight' ? 1 : -1;
                editLyr.textData.letterSpacing = Math.round(((Number(editLyr.textData.letterSpacing) || 0) + delta) * 10) / 10;
                refreshLayerStudioViewport(studio);
                return;
            }
            if (ev.key === 'Escape') {
                ev.preventDefault();
                if (editLyr?.textData && origTextBackup !== null) {
                    editLyr.textData.text = origTextBackup;
                }
                studio.editingTextLayerId = null;
                onRenderApp();
                return;
            }
            if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
                ev.preventDefault();
                studio.editingTextLayerId = null;
                snapshotStudioHistory(studio, `Édition texte sur canevas « ${editLyr?.name || 'Texte'} »`);
                onRenderApp();
            }
        });
        liveEditor.addEventListener('blur', () => {
            if (!studio.editingTextLayerId) return;
            const editLyr = studio.layers.find((l) => l.id === studio.editingTextLayerId);
            studio.editingTextLayerId = null;
            if (editLyr && editLyr.textData?.text !== origTextBackup) {
                snapshotStudioHistory(studio, `Édition texte sur canevas « ${editLyr.name} »`);
            }
            onRenderApp();
        });
    }

    // Barre d'onglets Multi-Projets (une seule instance Kaona Darkroom, plusieurs documents ouverts)
    document.querySelectorAll('[data-ps-switch-project]').forEach((tabEl) => {
        tabEl.addEventListener('click', (e) => {
            if (e.target.closest('[data-ps-close-project]')) return;
            const projId = tabEl.dataset.psSwitchProject;
            if (projId && onSwitchProject) onSwitchProject(projId);
        });
    });
    document.querySelectorAll('[data-ps-close-project]').forEach((closeBtn) => {
        closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const projId = closeBtn.dataset.psCloseProject;
            if (projId && onCloseProject) onCloseProject(projId);
        });
    });
    document.getElementById('ps-new-project-tab-btn')?.addEventListener('click', () => {
        if (onNewProject) onNewProject();
    });
    document.getElementById('ps-open-psd-tab-btn')?.addEventListener('click', () => {
        if (onOpenPsdFile) onOpenPsdFile();
    });
    document.getElementById('ps-commit-smart-subtab-btn')?.addEventListener('click', () => {
        if (onCommitSmartObjectSubTab) onCommitSmartObjectSubTab(studio);
    });
    document.querySelectorAll('[data-ps-open-recent-psd]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const p = btn.dataset.psOpenRecentPsd;
            if (p && onOpenRecentPsd) onOpenRecentPsd(p);
        });
    });

    // P4 : Import natif de packs Adobe (.ABR, .ACO, .ASE, .ASL) & Définition de Pinceau
    document.getElementById('ps-import-adobe-pack-btn')?.addEventListener('click', () => {
        if (onImportAdobePacks) onImportAdobePacks(studio);
    });
    document.getElementById('ps-select-and-mask-btn')?.addEventListener('click', () => {
        if (onOpenSelectAndMaskModal) onOpenSelectAndMaskModal(studio);
    });
    document.getElementById('ps-batch-processor-btn')?.addEventListener('click', () => {
        if (onOpenBatchProcessorModal) onOpenBatchProcessorModal(studio);
    });
    document.getElementById('ps-stabilizer-slider')?.addEventListener('input', (e) => {
        studio.stabilizerStringLength = Number(e.target.value) || 0;
        const lbl = document.getElementById('ps-stabilizer-val');
        if (lbl) lbl.textContent = `${studio.stabilizerStringLength} px`;
    });
    document.getElementById('ps-dual-brush-chk')?.addEventListener('change', (e) => {
        studio.dualBrushEnabled = Boolean(e.target.checked);
    });
    document.getElementById('ps-semantic-prompt-input')?.addEventListener('input', (e) => {
        studio.semanticPrompt = e.target.value;
    });
    document.getElementById('ps-semantic-segment-btn')?.addEventListener('click', () => {
        const comp = document.getElementById('ps-composite-canvas');
        if (!comp) return;
        const rgba = readStudioCompositeRgba(studio, comp);
        const prompt = (document.getElementById('ps-semantic-prompt-input')?.value || studio.semanticPrompt || 'sujet').trim();
        studio.semanticPrompt = prompt;
        const mask = segmentObjectAtPointOrPrompt(rgba, studio.width, studio.height, {
            prompt,
            tolerance: Math.max(0.06, (studio.wandTolerance || 26) / 140),
        });
        let pxCount = 0;
        for (let i = 0; i < mask.length; i++) if (mask[i] >= 128) pxCount++;
        studio.selectionMask = mask;
        studio.selectionBounds = null;
        onShowToast(`🧠 Segmentation locale Oklab « ${prompt} » : ${pxCount.toLocaleString('fr-FR')} px isolés (Zéro Cloud)`);
        onRenderApp();
    });
    document.getElementById('ps-frame-shape-select')?.addEventListener('change', (e) => {
        studio.frameShape = e.target.value || 'ellipse';
    });
    document.getElementById('ps-ruler-straighten-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !studio.rulerMeasurement) return;
        const deg = Number(studio.rulerMeasurement.straightenDeg || 0);
        lyr.rotation = Math.round(((lyr.rotation || 0) + deg) * 100) / 100;
        const applied = deg.toFixed(2);
        studio.rulerMeasurement = null;
        studio.rulerLine = null;
        snapshotStudioHistory(studio, `Redresser horizon (${applied}°)`);
        onShowToast(`⚖ Horizon redressé de ${applied}° sur « ${lyr.name} »`);
        onRenderApp();
    });
    document.getElementById('ps-clear-counts-btn')?.addEventListener('click', () => {
        studio.countPins = [];
        onShowToast('Repères de comptage réinitialisés');
        onRenderApp();
    });
    document.getElementById('ps-custom-brush-select')?.addEventListener('change', (e) => {
        studio.activeCustomBrushId = e.target.value || null;
        const br = getActiveCustomBrush();
        onShowToast(br ? `Pointe .ABR activée : « ${br.name} »` : 'Pointe ronde lissée standard activée');
        onRenderApp();
    });
    document.getElementById('ps-define-brush-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.canvas) {
            onShowToast('Sélectionne un calque Pixel pour capturer une pointe de pinceau (.ABR).');
            return;
        }
        const sampleSize = 96;
        const tmp = makeOffscreenCanvas(sampleSize, sampleSize);
        tmp.getContext('2d').drawImage(lyr.canvas, 0, 0, sampleSize, sampleSize);
        const rgba = tmp.getContext('2d').getImageData(0, 0, sampleSize, sampleSize).data;
        let scaledSel = null;
        if (studio.selectionMask) {
            scaledSel = new Uint8Array(sampleSize * sampleSize);
            for (let y = 0; y < sampleSize; y++) {
                const sy = Math.min(studio.height - 1, Math.floor((y / sampleSize) * studio.height));
                for (let x = 0; x < sampleSize; x++) {
                    const sx = Math.min(studio.width - 1, Math.floor((x / sampleSize) * studio.width));
                    scaledSel[y * sampleSize + x] = studio.selectionMask[sy * studio.width + sx];
                }
            }
        }
        if (!Array.isArray(studio.customBrushes)) studio.customBrushes = [];
        const customBr = createCustomBrushFromRgba(rgba, sampleSize, sampleSize, {
            name: `Pointe ${lyr.name.slice(0, 16)} #${studio.customBrushes.length + 1}`,
            selectionMask: scaledSel,
        });
        studio.customBrushes.push(customBr);
        studio.activeCustomBrushId = customBr.id;
        studio.activeTool = 'brush';
        onShowToast(`Nouveau pinceau « ${customBr.name} » créé et prêt à peindre !`);
        onRenderApp();
    });
    document.getElementById('ps-stylus-pressure-chk')?.addEventListener('change', (e) => {
        if (!studio.brushDynamics) studio.brushDynamics = { pressureControlsSize: true, pressureControlsOpacity: false };
        studio.brushDynamics.pressureControlsSize = Boolean(e.target.checked);
        studio.brushDynamics.pressureControlsOpacity = Boolean(e.target.checked);
        onShowToast(e.target.checked ? 'Dynamique de pression & inclinaison du stylet activée' : 'Dynamique du stylet désactivée');
    });
    document.getElementById('ps-shape-bool-select')?.addEventListener('change', (e) => {
        studio.shapeBooleanMode = e.target.value || 'new';
    });

    // S2 & B6 : Arbre d'Historique Non-Linéaire (Copy-on-Write) & Source ⟲ du Pinceau d'Historique (H)
    document.querySelectorAll('[data-ps-checkout-node]').forEach((el) => {
        el.addEventListener('click', (e) => {
            e.stopPropagation();
            const nodeId = el.dataset.psCheckoutNode;
            if (!nodeId || !studio.historyTree) return;
            if (checkoutHistoryTreeNode(studio.historyTree, studio, nodeId, makeOffscreenCanvas)) {
                const node = studio.historyTree.nodes.find((n) => n.id === nodeId);
                onShowToast(`🌿 Basculé sur « ${node?.label || 'Étape'} » (${node?.branchLabel || 'Arbre'}) — toute retouche créera une branche parallèle sans rien effacer`);
                onRenderApp();
            }
        });
    });

    // B6 : Instantanés Temporels & Sélection de la Source ⟲ du Pinceau d'Historique (H)
    document.getElementById('ps-take-snapshot-btn')?.addEventListener('click', () => {
        const snapNum = (studio.history || []).filter((h) => h.isSnapshot).length + 1;
        snapshotStudioHistory(studio, `Instantané #${snapNum}`, { isSnapshot: true });
        studio.historySourceIndex = studio.history.length - 1;
        studio._historySourceCache = null;
        studio.activeTool = 'history-brush';
        onShowToast(`Instantané #${snapNum} capturé et défini comme source ⟲ du Pinceau d’Historique (H)`);
        onRenderApp();
    });
    document.querySelectorAll('[data-ps-hist-source]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = Number(btn.dataset.psHistSource);
            if (!Number.isFinite(idx) || !studio.history[idx]) return;
            studio.historySourceIndex = idx;
            studio._historySourceCache = null;
            studio.activeTool = 'history-brush';
            onShowToast(`Source ⟲ du Pinceau d’Historique (H) : « ${studio.history[idx].label} »`);
            onRenderApp();
        });
    });
    document.querySelectorAll('[data-ps-hist-restore]').forEach((el) => {
        el.addEventListener('click', () => {
            const idx = Number(el.dataset.psHistRestore);
            const snap = studio.history[idx];
            if (!snap) return;
            restoreSnap(studio, snap);
            onShowToast(`État restauré : « ${snap.label} »`);
            onRenderApp();
        });
    });

    // B7 & B8 : Fluidité Visage Paramétrique & Galerie de Flou Optique Bokeh 6/8/9 Lamelles
    document.getElementById('ps-face-liquify-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.canvas) {
            onShowToast('Sélectionne un calque Pixel contenant un portrait pour ouvrir Fluidité Visage.');
            return;
        }
        if (onOpenFaceWarpAndBokehModal) {
            onOpenFaceWarpAndBokehModal('face', lyr);
        } else {
            const ctx = lyr.canvas.getContext('2d');
            const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
            applyFaceWarpRgba(imgData.data, lyr.canvas.width, lyr.canvas.height, { eyeSize: 18, smile: 24, jawline: -20 });
            ctx.putImageData(imgData, 0, 0);
            snapshotStudioHistory(studio, 'Fluidité Visage Paramétrique');
            onShowToast('Fluidité Visage appliquée sur le portrait');
            onRenderApp();
        }
    });
    document.getElementById('ps-bokeh-gallery-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.canvas) {
            onShowToast('Sélectionne un calque Pixel pour ouvrir la Galerie de Flou & Bokeh Polygonal.');
            return;
        }
        if (onOpenFaceWarpAndBokehModal) {
            onOpenFaceWarpAndBokehModal('bokeh', lyr);
        } else {
            const ctx = lyr.canvas.getContext('2d');
            const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
            applyOpticalBokehBlurGalleryRgba(imgData.data, lyr.canvas.width, lyr.canvas.height, { mode: 'iris', radius: 9, blades: 8, specularBoost: 60 });
            ctx.putImageData(imgData, 0, 0);
            snapshotStudioHistory(studio, 'Bokeh Optique 8 Lamelles');
            onShowToast('Bokeh Optique Polygonal (8 lamelles) appliqué');
            onRenderApp();
        }
    });

    // B9 : Vectorisation Intelligente « Sélection / Silhouette → Tracé Bézier .SVG »
    document.getElementById('ps-vectorize-svg-btn')?.addEventListener('click', () => {
        const w = studio.width;
        const h = studio.height;
        let mask = studio.selectionMask;
        if (!mask) {
            const baseLyr = getActiveLayer();
            if (baseLyr?.maskCanvas) {
                const mData = baseLyr.maskCanvas.getContext('2d').getImageData(0, 0, w, h).data;
                mask = new Uint8Array(w * h);
                for (let i = 0; i < w * h; i++) mask[i] = mData[i * 4];
            } else {
                const comp = makeOffscreenCanvas(w, h);
                renderStudioCompositeToCanvas(studio, comp);
                const rgba = comp.getContext('2d').getImageData(0, 0, w, h).data;
                mask = computeAutoSubjectMask(rgba, w, h);
            }
        }
        const vec = vectorizeMaskToSvgPath(mask, w, h, {
            tolerance: Math.max(1.5, Math.min(w, h) * 0.004),
            strokeColor: studio.fgColor || '#dfd57c',
            strokeWidth: 3,
            fillColor: 'rgba(223, 213, 124, 0.18)',
        });
        if (!vec.pathD || vec.contoursCount === 0) {
            onShowToast('Aucun contour franc détecté à vectoriser — trace d’abord une sélection ou utilise Détourer Sujet.');
            return;
        }
        const vecLayer = createStudioLayer({
            name: `✒ Tracé Bézier .SVG (${vec.pointsCount} nœuds)`,
            kind: 'shape',
            width: w,
            height: h,
            shapeData: {
                shapeType: 'svg-path',
                pathD: vec.pathD,
                svgMarkup: vec.svgMarkup,
                fillColor: studio.fgColor || '#dfd57c',
                fillOpacity: 0.16,
                strokeColor: studio.fgColor || '#dfd57c',
                strokeWidth: 3,
                rectW: w,
                rectH: h,
            },
        });
        studio.layers.push(vecLayer);
        studio.activeLayerId = vecLayer.id;
        snapshotStudioHistory(studio, `Vectorisation Bézier .SVG (${vec.contoursCount} tracés)`);
        if (onExportSvgFile) {
            const stem = String(studio.docName || 'Vector_Path').replace(/\.[^.]+$/, '');
            onExportSvgFile(vec.svgMarkup, `${stem}_bezier.svg`, vec);
        } else {
            onShowToast(`Silhouette vectorisée en ${vec.contoursCount} tracé(s) Bézier (${vec.pointsCount} points)`);
        }
        onRenderApp();
    });

    // B10 : Exporteur d'Actifs Multi-Échelles (@1x / @2x / @3x) & Tranches
    document.getElementById('ps-multiscale-export-btn')?.addEventListener('click', () => {
        if (onOpenMultiScaleExportModal) onOpenMultiScaleExportModal();
    });
    document.getElementById('ps-slice-export-btn')?.addEventListener('click', () => {
        if (onOpenMultiScaleExportModal) onOpenMultiScaleExportModal();
    });
    document.getElementById('ps-clear-slices-btn')?.addEventListener('click', () => {
        studio.slices = [];
        studio.slicePreviewBounds = null;
        onShowToast('Tranches personnalisées effacées');
        onRenderApp();
    });

    // Sélection d'outil + Clic droit pour faire défiler les sous-outils groupés (Flyout Shift+Touche)
    document.querySelectorAll('[data-ps-tool]').forEach((btn) => {
        btn.addEventListener('click', () => {
            studio.activeTool = btn.dataset.psTool;
            if (studio.activeTool === 'crop' && !studio.cropBox) {
                studio.cropBox = { x: 0, y: 0, w: studio.width, h: studio.height };
            } else if (studio.activeTool === 'perspective-crop' && (!studio.perspectiveCropCorners || studio.perspectiveCropCorners.length !== 4)) {
                const padX = Math.round(studio.width * 0.08);
                const padY = Math.round(studio.height * 0.08);
                studio.perspectiveCropCorners = [
                    { x: padX, y: padY },
                    { x: studio.width - padX, y: padY },
                    { x: studio.width - padX, y: studio.height - padY },
                    { x: padX, y: studio.height - padY },
                ];
            }
            onRenderApp();
        });
        btn.addEventListener('contextmenu', (ev) => {
            ev.preventDefault();
            openToolContextMenu(studio, btn.dataset.psTool, ev.clientX, ev.clientY, onRenderApp, onShowToast);
        });
    });

    // Couleurs avant-plan / arrière-plan + Reset D + Permuter X
    document.getElementById('ps-fg-color-input')?.addEventListener('input', (e) => {
        studio.fgColor = e.target.value;
        onRenderApp();
    });
    document.getElementById('ps-bg-color-input')?.addEventListener('input', (e) => {
        studio.bgColor = e.target.value;
        onRenderApp();
    });
    document.getElementById('ps-reset-colors-btn')?.addEventListener('click', () => {
        studio.fgColor = '#000000';
        studio.bgColor = '#ffffff';
        onRenderApp();
    });
    document.getElementById('ps-copy-fg-hex-btn')?.addEventListener('click', async (e) => {
        const hex = e.currentTarget.dataset.hex || studio.fgColor;
        try {
            await navigator.clipboard.writeText(hex);
            onShowToast(`${hex} copié`);
        } catch {
            onShowToast(hex);
        }
    });
    document.getElementById('ps-swap-colors-btn')?.addEventListener('click', () => {
        const tmp = studio.fgColor;
        studio.fgColor = studio.bgColor;
        studio.bgColor = tmp;
        onRenderApp();
    });

    // v2.1 : Contrôles contextuels des nouveaux outils & Alignement / Distribution Multi-Calques
    document.getElementById('ps-pencil-size')?.addEventListener('input', (e) => {
        studio.pencilSize = Math.max(1, Number(e.target.value) || 1);
        const lbl = document.getElementById('ps-pencil-size-val');
        if (lbl) lbl.textContent = `${studio.pencilSize} px`;
    });
    document.getElementById('ps-sponge-mode')?.addEventListener('change', (e) => {
        studio.spongeMode = e.target.value || 'saturate';
    });
    document.getElementById('ps-eyedropper-sample-select')?.addEventListener('change', (e) => {
        studio.eyedropperSampleSize = Number(e.target.value) || 3;
        onShowToast(`💧 Échantillonnage Pipette : ${studio.eyedropperSampleSize}×${studio.eyedropperSampleSize}`);
        onRenderApp();
    });
    document.getElementById('ps-clear-samplers-btn')?.addEventListener('click', () => {
        studio.colorSamplers = [];
        onRenderApp();
    });
    document.getElementById('ps-reset-view-rot-btn')?.addEventListener('click', () => {
        studio.viewRotationDeg = 0;
        onShowToast('🧭 Rotation de la vue réinitialisée à 0°');
        onRenderApp();
    });
    document.getElementById('ps-clear-notes-btn')?.addEventListener('click', () => {
        studio.notes = [];
        onRenderApp();
    });
    document.getElementById('ps-area-text-shape-select')?.addEventListener('change', (e) => {
        studio.areaTextShape = e.target.value || 'rect';
    });
    document.querySelectorAll('[data-ps-align]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const mode = btn.dataset.psAlign;
            if (alignSelectedStudioLayers(studio, mode)) {
                onShowToast(`⫷ Alignement multi-calques appliqué (${mode})`);
                onRenderApp();
            }
        });
    });
    document.querySelectorAll('[data-ps-distrib]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const axis = btn.dataset.psDistrib;
            if (distributeSelectedStudioLayers(studio, axis)) {
                onShowToast(`⇔ Distribution régulière (${axis}) appliquée`);
                onRenderApp();
            }
        });
    });
    document.getElementById('ps-link-layers-btn')?.addEventListener('click', () => {
        const gid = toggleLinkSelectedStudioLayers(studio);
        onShowToast(gid ? '🔗 Calques sélectionnés liés (déplacement synchronisé)' : '🔗 Calques déliés');
        onRenderApp();
    });
    document.getElementById('ps-commit-crop-btn')?.addEventListener('click', () => {
        if (studio.activeTool === 'perspective-crop' && Array.isArray(studio.perspectiveCropCorners) && studio.perspectiveCropCorners.length === 4) {
            const pts = studio.perspectiveCropCorners;
            const outW = Math.max(64, Math.round(Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)));
            const outH = Math.max(64, Math.round(Math.hypot(pts[3].x - pts[0].x, pts[3].y - pts[0].y)));
            for (const lyr of studio.layers) {
                if (!lyr.canvas) continue;
                const srcCan = makeOffscreenCanvas(studio.width, studio.height);
                srcCan.getContext('2d').drawImage(lyr.canvas, lyr.x || 0, lyr.y || 0);
                const srcRgba = srcCan.getContext('2d').getImageData(0, 0, studio.width, studio.height).data;
                const warped = applyPerspectiveCropRgba(srcRgba, studio.width, studio.height, pts, outW, outH);
                const nextCan = makeOffscreenCanvas(outW, outH);
                nextCan.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(warped), outW, outH), 0, 0);
                lyr.canvas = nextCan;
                lyr.x = 0;
                lyr.y = 0;
            }
            studio.width = outW;
            studio.height = outH;
            studio.perspectiveCropCorners = null;
            studio.activeTool = 'move';
            snapshotStudioHistory(studio, `Recadrage en Perspective (${outW}×${outH} px)`);
            onShowToast(`✓ Perspective redressée et recadrée en ${outW}×${outH} px`);
            onRenderApp();
            return;
        }
        if (studio.cropBox && studio.cropBox.w >= 16 && studio.cropBox.h >= 16) {
            const cb = {
                x: Math.max(0, Math.round(studio.cropBox.x)),
                y: Math.max(0, Math.round(studio.cropBox.y)),
                w: Math.max(16, Math.round(studio.cropBox.w)),
                h: Math.max(16, Math.round(studio.cropBox.h)),
            };
            for (const lyr of studio.layers) {
                lyr.x = Math.round((lyr.x || 0) - cb.x);
                lyr.y = Math.round((lyr.y || 0) - cb.y);
            }
            studio.width = cb.w;
            studio.height = cb.h;
            studio.cropBox = null;
            studio.activeTool = 'move';
            snapshotStudioHistory(studio, `Recadrage Studio (${cb.w}×${cb.h} px)`);
            onShowToast(`✓ Document recadré en ${cb.w}×${cb.h} px`);
            onRenderApp();
        }
    });
    document.getElementById('ps-cancel-crop-btn')?.addEventListener('click', () => {
        studio.cropBox = null;
        studio.perspectiveCropCorners = null;
        studio.activeTool = 'move';
        onRenderApp();
    });

    // Options de pinceau
    document.getElementById('ps-brush-size')?.addEventListener('input', (e) => {
        studio.brushSize = Number(e.target.value);
        const lbl = document.getElementById('ps-brush-size-val');
        if (lbl) lbl.textContent = `${studio.brushSize} px`;
    });
    document.getElementById('ps-brush-hardness')?.addEventListener('input', (e) => {
        studio.brushHardness = Number(e.target.value);
        const lbl = document.getElementById('ps-brush-hard-val');
        if (lbl) lbl.textContent = `${studio.brushHardness}%`;
    });
    document.getElementById('ps-brush-opacity')?.addEventListener('input', (e) => {
        studio.brushOpacity = Number(e.target.value);
        const lbl = document.getElementById('ps-brush-op-val');
        if (lbl) lbl.textContent = `${studio.brushOpacity}%`;
    });
    document.getElementById('ps-mixer-wetness')?.addEventListener('input', (e) => {
        studio.mixerWetness = Number(e.target.value);
        const lbl = document.getElementById('ps-mixer-wet-val');
        if (lbl) lbl.textContent = `${studio.mixerWetness}%`;
    });
    document.getElementById('ps-symmetry-select')?.addEventListener('change', (e) => {
        studio.symmetryMode = e.target.value || 'off';
        onRenderApp();
    });
    document.getElementById('ps-wand-tol')?.addEventListener('input', (e) => {
        studio.wandTolerance = Number(e.target.value);
        const lbl = document.getElementById('ps-wand-tol-val');
        if (lbl) lbl.textContent = `${studio.wandTolerance}`;
    });

    // Zoom
    document.getElementById('ps-zoom-in-btn')?.addEventListener('click', () => {
        studio.zoom = Math.min(4, Number(((studio.zoom || 1) * 1.25).toFixed(2)));
        onRenderApp();
    });
    document.getElementById('ps-zoom-out-btn')?.addEventListener('click', () => {
        studio.zoom = Math.max(0.25, Number(((studio.zoom || 1) / 1.25).toFixed(2)));
        onRenderApp();
    });
    document.getElementById('ps-zoom-fit-btn')?.addEventListener('click', () => {
        studio.zoom = 1;
        onRenderApp();
    });
    bindStudioStageNavigation(studio);

    // Undo / Redo / Désélection
    // Kit 1.3.0 flash (s9·c3) : après Annuler / Rétablir, les calques touchés clignotent une fois.
    document.getElementById('ps-undo-btn')?.addEventListener('click', () => {
        const before = layerSignatures(studio.layers);
        const lbl = undoStudioHistory(studio);
        if (lbl) onShowToast(`Atelier : retour à « ${lbl} »`);
        onRenderApp();
        if (lbl) flashChangedLayerRows(before, layerSignatures(studio.layers));
    });
    document.getElementById('ps-redo-btn')?.addEventListener('click', () => {
        const before = layerSignatures(studio.layers);
        const lbl = redoStudioHistory(studio);
        if (lbl) onShowToast(`Atelier : rétabli « ${lbl} »`);
        onRenderApp();
        if (lbl) flashChangedLayerRows(before, layerSignatures(studio.layers));
    });
    document.getElementById('ps-clear-selection-btn')?.addEventListener('click', () => {
        if (studio.selectionMask) {
            studio.lastSelectionMask = new Uint8Array(studio.selectionMask);
        }
        studio.selectionMask = null;
        studio.selectionBounds = null;
        studio.quickMaskMode = false;
        studio.lassoPoints = [];
        onRenderApp();
    });
    document.getElementById('ps-reselect-btn')?.addEventListener('click', () => {
        if (!studio.lastSelectionMask) return;
        studio.selectionMask = new Uint8Array(studio.lastSelectionMask);
        studio.selectionBounds = null;
        onShowToast('Dernière sélection restaurée (Ctrl+Shift+D)');
        onRenderApp();
    });
    document.getElementById('ps-expand-sel-btn')?.addEventListener('click', () => {
        if (!studio.selectionMask) return;
        studio.selectionMask = expandSelectionMask(studio.selectionMask, studio.width, studio.height, 4);
        studio.selectionBounds = null;
        onShowToast('Sélection dilatée de +4 px (Expand)');
        onRenderApp();
    });
    document.getElementById('ps-contract-sel-btn')?.addEventListener('click', () => {
        if (!studio.selectionMask) return;
        studio.selectionMask = contractSelectionMask(studio.selectionMask, studio.width, studio.height, 4);
        studio.selectionBounds = null;
        onShowToast('Sélection contractée de −4 px (Contract)');
        onRenderApp();
    });
    document.getElementById('ps-border-sel-btn')?.addEventListener('click', () => {
        if (!studio.selectionMask) return;
        studio.selectionMask = borderSelectionMask(studio.selectionMask, studio.width, studio.height, 6);
        studio.selectionBounds = null;
        onShowToast('Sélection convertie en bordure de 6 px (Border)');
        onRenderApp();
    });
    document.getElementById('ps-quick-mask-btn')?.addEventListener('click', () => {
        studio.quickMaskMode = !studio.quickMaskMode;
        if (studio.quickMaskMode && !studio.selectionMask) {
            const m = new Uint8Array(studio.width * studio.height);
            m.fill(255);
            studio.selectionMask = m;
        }
        onShowToast(studio.quickMaskMode
            ? '🎭 Mode Masque Rapide Rubylith (Q) activé — peins avec la Gomme (E) pour masquer en rouge ou le Pinceau (B) pour révéler'
            : '🎭 Mode Masque Rapide désactivé — sélection active prête');
        onRenderApp();
    });
    document.getElementById('ps-feather-selection-btn')?.addEventListener('click', () => {
        if (!studio.selectionMask) return;
        featherSelectionMask(studio.selectionMask, studio.width, studio.height, 8);
        onShowToast('Contour progressif (Feather 8px) appliqué à la sélection');
        onRenderApp();
    });
    document.getElementById('ps-invert-selection-btn')?.addEventListener('click', () => {
        if (!studio.selectionMask) return;
        invertSelectionMask(studio.selectionMask);
        onShowToast('Sélection inversée (Ctrl+Shift+I)');
        onRenderApp();
    });

    // Séparation de Fréquences Portrait 1-clic
    document.getElementById('ps-freq-sep-btn')?.addEventListener('click', () => {
        const ok = applyFrequencySeparationWorkflow(studio);
        if (ok) {
            onShowToast('Séparation de Fréquences créée : Basses Fréq. + Dodge&Burn 50% Gris + Hautes Fréq. (Incrustation)');
            onRenderApp();
        } else {
            onShowToast('Sélectionne un calque Pixel contenant un portrait pour lancer la Séparation de Fréquences.');
        }
    });

    // Remplissage d’après le contenu (Content-Aware Inpainting)
    document.getElementById('ps-inpaint-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.canvas) {
            onShowToast('Sélectionne un calque Pixel pour utiliser le remplissage Inpaint.');
            return;
        }
        const w = lyr.canvas.width;
        const h = lyr.canvas.height;
        let mask = studio.selectionMask;
        if (!mask) {
            // Si aucune sélection n'est active, créer une sélection circulaire centrale de démonstration ou avertir
            onShowToast('Entoure d’abord un objet avec le Lasso (L) ou le Rectangle (M), puis clique sur « ✨ Inpaint Objet ».');
            return;
        }
        const ctx = lyr.canvas.getContext('2d');
        const imgData = ctx.getImageData(0, 0, w, h);
        const count = applyContentAwareInpaint(imgData.data, mask, w, h);
        if (count > 0) {
            ctx.putImageData(imgData, 0, 0);
            studio.selectionMask = null;
            studio.selectionBounds = null;
            snapshotStudioHistory(studio, 'Inpainting d’après le contenu');
            onShowToast(`Objet effacé par diffusion multi-échelle (${count.toLocaleString('fr-FR')} px reconstruits)`);
            onRenderApp();
        }
    });

    // IA Locale 1-clic : Détourage Sujet (Masque de fusion automatique)
    document.getElementById('ps-ai-remove-bg-btn')?.addEventListener('click', () => {
        const baseLayer = studio.layers.find((l) => l.kind === 'raster' && l.canvas) || getActiveLayer();
        if (!baseLayer || !baseLayer.canvas) return;
        const w = studio.width;
        const h = studio.height;
        const srcData = baseLayer.canvas.getContext('2d').getImageData(0, 0, w, h).data;
        const subjMask = computeAutoSubjectMask(srcData, w, h);

        const maskCanvas = makeOffscreenCanvas(w, h);
        const mCtx = maskCanvas.getContext('2d');
        const mImg = mCtx.createImageData(w, h);
        for (let i = 0; i < w * h; i++) {
            const v = subjMask[i];
            mImg.data[i * 4] = v;
            mImg.data[i * 4 + 1] = v;
            mImg.data[i * 4 + 2] = v;
            mImg.data[i * 4 + 3] = 255;
        }
        mCtx.putImageData(mImg, 0, 0);

        // Dupliquer le calque source en « Sujet Détouré (IA Locale) » avec son masque éditable
        const cutCanvas = makeOffscreenCanvas(w, h);
        cutCanvas.getContext('2d').drawImage(baseLayer.canvas, 0, 0);
        const subjectLayer = createStudioLayer({
            name: '✂ Sujet Détouré (IA Locale)',
            kind: 'raster',
            width: w,
            height: h,
            canvas: cutCanvas,
            dropShadow: true,
        });
        subjectLayer.maskCanvas = maskCanvas;
        studio.layers.push(subjectLayer);
        studio.activeLayerId = subjectLayer.id;
        snapshotStudioHistory(studio, 'Détourage IA local du sujet');
        onShowToast('Sujet détouré dans un nouveau calque avec masque de fusion non-destructif');
        onRenderApp();
    });

    // IA Locale 1-clic : Isoler le Ciel (Calque de Réglage masqué sur le ciel)
    document.getElementById('ps-ai-select-sky-btn')?.addEventListener('click', () => {
        const comp = makeOffscreenCanvas(studio.width, studio.height);
        renderStudioCompositeToCanvas(studio, comp);
        const w = studio.width;
        const h = studio.height;
        const rgba = comp.getContext('2d').getImageData(0, 0, w, h).data;
        const skyMask = computeAutoSkyMask(rgba, w, h);

        const maskCanvas = makeOffscreenCanvas(w, h);
        const mCtx = maskCanvas.getContext('2d');
        const mImg = mCtx.createImageData(w, h);
        for (let i = 0; i < w * h; i++) {
            const v = skyMask[i];
            mImg.data[i * 4] = v;
            mImg.data[i * 4 + 1] = v;
            mImg.data[i * 4 + 2] = v;
            mImg.data[i * 4 + 3] = 255;
        }
        mCtx.putImageData(mImg, 0, 0);

        const skyAdj = createStudioLayer({
            name: '☁ Réglage Ciel Automatique',
            kind: 'adjustment',
            width: w,
            height: h,
            adjustment: {
                adjustmentType: 'vibrance-hsl',
                vibrance: 34,
                saturation: 14,
                temperature: -18,
            },
        });
        skyAdj.maskCanvas = maskCanvas;
        studio.layers.push(skyAdj);
        studio.activeLayerId = skyAdj.id;
        snapshotStudioHistory(studio, 'Isolation automatique du ciel');
        onShowToast('Masque Ciel généré avec calque de réglage atmosphérique dédié');
        onRenderApp();
    });

    // Filtres Studio Multi-Passes
    const runRasterFilter = (filterLabel, fn) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.canvas) {
            onShowToast('Sélectionne un calque pixellisé (Pixel) pour appliquer ce filtre.');
            return;
        }
        const ctx = lyr.canvas.getContext('2d');
        const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
        fn(imgData.data, lyr.canvas.width, lyr.canvas.height);
        ctx.putImageData(imgData, 0, 0);
        snapshotStudioHistory(studio, `Filtre : ${filterLabel}`);
        onShowToast(`Filtre « ${filterLabel} » appliqué sur « ${lyr.name} »`);
        onRenderApp();
    };

    document.getElementById('ps-filter-autolevels-btn')?.addEventListener('click', () => {
        runRasterFilter('Auto-Niveaux', (rgba, w, h) => applyAutoLevelsFilter(rgba, w, h));
    });
    // Flou et accentuation : fenêtre en direct (curseurs, aperçu sur l'image, Entrée / Échap).
    document.getElementById('ps-filter-sharpen-btn')?.addEventListener('click', () => {
        if (onOpenLiveFilter) onOpenLiveFilter('sharpen');
        else runRasterFilter('Netteté Pro (Unsharp Mask)', (rgba, w, h) => applyUnsharpMaskFilter(rgba, w, h, 1.35, 2));
    });
    document.getElementById('ps-filter-blur-btn')?.addEventListener('click', () => {
        if (onOpenLiveFilter) onOpenLiveFilter('gaussian');
        else runRasterFilter('Flou Gaussien (6px)', (rgba, w, h) => applyGaussianBlurFilter(rgba, w, h, 6));
    });
    document.getElementById('ps-filter-tiltshift-btn')?.addEventListener('click', () => {
        runRasterFilter('Galerie de Flou Tilt-Shift & Bokeh', (rgba, w, h) => applyTiltShiftBokehFilter(rgba, w, h, 0.5, 7));
    });
    document.getElementById('ps-filter-spotlight-btn')?.addEventListener('click', () => {
        runRasterFilter('Éclairage 3D Directionnel (Spotlight)', (rgba, w, h) => applyDirectionalSpotlightFilter(rgba, w, h, 0.68));
    });
    document.getElementById('ps-bump-3d-btn')?.addEventListener('click', () => {
        runRasterFilter('Studio d’Éclairage 3D sur Relief (Bump Blinn-Phong)', (rgba, w, h) => {
            const lit = applyStudio3dBumpLightingRgba(rgba, w, h, {
                lightX: 0.28,
                lightY: 0.22,
                lightZ: 0.34,
                bumpStrength: 62,
                metallicGloss: 52,
                intensity: 145,
                kelvinTintHex: '#fff0d2',
            });
            rgba.set(lit);
        });
    });
    document.getElementById('ps-live-shader-select')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const val = e.target.value || 'off';
        if (val === 'off') {
            lyr.liveShader = { enabled: false, presetId: 'kaleidoscope-6', amount: 75 };
            onShowToast('Shader procédural Live désactivé');
        } else {
            lyr.liveShader = { enabled: true, presetId: val, amount: 80 };
            const meta = PROCEDURAL_SHADER_PRESETS.find((s) => s.id === val);
            onShowToast(`🌀 Shader Live « ${meta?.label || val} » activé sur « ${lyr.name} »`);
        }
        snapshotStudioHistory(studio, `Shader Live : ${val}`);
        onRenderApp();
    });
    document.getElementById('ps-outpaint-btn')?.addEventListener('click', () => {
        if (applyCanvasOutpaintExpansion(studio, 0.20)) {
            onShowToast(`Extension Outpaint (+20%) appliquée : nouveau format ${studio.width} × ${studio.height} px`);
            onRenderApp();
        }
    });
    document.getElementById('ps-ca-scale-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.canvas) {
            onShowToast('Sélectionne un calque Pixel pour appliquer la Mise à l’Échelle Seam Carving.');
            return;
        }
        const w = lyr.canvas.width;
        const h = lyr.canvas.height;
        const srcRgba = lyr.canvas.getContext('2d').getImageData(0, 0, w, h).data;
        const scaled = applyContentAwareScaleRgba(new Uint8Array(srcRgba), w, h, 0.86);
        const nextCanvas = makeOffscreenCanvas(w, h);
        const nCtx = nextCanvas.getContext('2d');
        const tmp = makeOffscreenCanvas(scaled.width, scaled.height);
        tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(scaled.rgba), scaled.width, scaled.height), 0, 0);
        nCtx.drawImage(tmp, Math.round((w - scaled.width) * 0.5), 0);
        lyr.canvas = nextCanvas;
        snapshotStudioHistory(studio, 'Mise à l’échelle basée sur le contenu (Seam Carving)');
        onShowToast(`Content-Aware Scale appliqué (${scaled.seamsRemoved} coutures d'arrière-plan condensées, sujets protégés)`);
        onRenderApp();
    });
    document.getElementById('ps-normal-map-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.canvas) {
            onShowToast('Sélectionne un calque Pixel pour générer une Carte de Normales 3D PBR.');
            return;
        }
        const w = lyr.canvas.width;
        const h = lyr.canvas.height;
        const srcRgba = lyr.canvas.getContext('2d').getImageData(0, 0, w, h).data;
        const normalRgba = generateNormalMapFromRgba(srcRgba, w, h, 2.8);
        const nmCanvas = makeOffscreenCanvas(w, h);
        nmCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(normalRgba), w, h), 0, 0);
        const nmLayer = createStudioLayer({
            name: `🔮 Normal Map 3D (${lyr.name})`,
            kind: 'raster',
            width: studio.width,
            height: studio.height,
            canvas: nmCanvas,
        });
        studio.layers.push(nmLayer);
        studio.activeLayerId = nmLayer.id;
        snapshotStudioHistory(studio, 'Génération Carte de Normales 3D PBR');
        onShowToast('Carte de Normales 3D PBR (Tangent-Space Sobel) générée dans un nouveau calque');
        onRenderApp();
    });
    document.getElementById('ps-pen-to-sel-btn')?.addEventListener('click', () => {
        if (!Array.isArray(studio.penPoints) || studio.penPoints.length < 3) {
            onShowToast('Clique au moins 3 points d’ancrage avec la Plume (P) sur le canevas.');
            return;
        }
        studio.selectionMask = rasterizePenPathToSelectionMask(studio.penPoints, studio.width, studio.height);
        studio.selectionBounds = null;
        onShowToast('Tracé Bézier de la Plume converti en sélection de précision');
        onRenderApp();
    });
    document.getElementById('ps-pen-stroke-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.canvas || !Array.isArray(studio.penPoints) || studio.penPoints.length < 2) {
            onShowToast('Pose au moins 2 points avec la Plume (P) sur un calque Pixel.');
            return;
        }
        const smooth = studio.penPoints.length >= 3
            ? interpolateCatmullRomClosedPath(studio.penPoints, 14)
            : studio.penPoints;
        const ctx = lyr.canvas.getContext('2d');
        for (const p of smooth) {
            paintSmoothBrushDab(
                ctx,
                p.x - (lyr.x || 0),
                p.y - (lyr.y || 0),
                Math.max(2, studio.brushSize / 3),
                studio.brushHardness,
                studio.fgColor,
                (studio.brushOpacity || 100) / 100,
                false,
            );
        }
        snapshotStudioHistory(studio, 'Contour du tracé Plume');
        onShowToast('Contour du tracé Bézier peint sur le calque actif');
        onRenderApp();
    });
    document.getElementById('ps-pen-clear-btn')?.addEventListener('click', () => {
        studio.penPoints = [];
        onRenderApp();
    });
    document.getElementById('ps-filter-grain-btn')?.addEventListener('click', () => {
        runRasterFilter('Grain Cinéma & Vignettage', (rgba, w, h) => applyFilmGrainAndVignetteFilter(rgba, w, h, 18, 0.28));
    });
    document.getElementById('ps-filter-warp-btn')?.addEventListener('click', () => {
        const modes = ['keystone-up', 'barrel', 'wave'];
        studio._warpCycleIdx = ((studio._warpCycleIdx || 0) + 1) % modes.length;
        const mode = modes[studio._warpCycleIdx];
        runRasterFilter(`Grille Warp 3×3 (${mode})`, (rgba, w, h) => applyPerspectiveMeshWarpFilter(rgba, w, h, mode, 0.26));
    });
    document.getElementById('ps-vanishing-point-btn')?.addEventListener('click', () => {
        runRasterFilter('Point de Fuite 3D (Perspective Plane)', (rgba, w, h) => applyVanishingPointPlaneProject(rgba, w, h, null, studio.fgColor));
    });
    document.getElementById('ps-filter-anamorphic-btn')?.addEventListener('click', () => {
        runRasterFilter('Objectif Anamorphique Cinéma 2.0× (Streak Flare Bleu)', (rgba, w, h) => applyAnamorphicCinemaFilter(rgba, w, h, 0.68, 0.34));
    });
    document.getElementById('ps-focus-stack-btn')?.addEventListener('click', () => {
        const rasterLayers = studio.layers.filter((l) => (l.kind === 'raster' || l.kind === 'pattern') && l.canvas && l.visible !== false);
        if (rasterLayers.length < 2) {
            onShowToast('Empile au moins 2 calques Pixel visibles pour calculer un Focus Stacking Macro.');
            return;
        }
        const w = studio.width;
        const h = studio.height;
        const buffers = rasterLayers.map((l) => l.canvas.getContext('2d').getImageData(0, 0, w, h).data);
        const merged = computeFocusStackMergedRgba(buffers, w, h);
        const stCanvas = makeOffscreenCanvas(w, h);
        stCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(merged), w, h), 0, 0);
        const stLayer = createStudioLayer({
            name: `🔬 Focus Stack Macro (${rasterLayers.length} plans)`,
            kind: 'raster',
            width: w,
            height: h,
            canvas: stCanvas,
        });
        studio.layers.push(stLayer);
        studio.activeLayerId = stLayer.id;
        snapshotStudioHistory(studio, 'Focus Stacking Macro');
        onShowToast(`Profondeur de champ étendue fusionnée à partir de ${rasterLayers.length} calques`);
        onRenderApp();
    });
    document.getElementById('ps-median-stack-btn')?.addEventListener('click', () => {
        const rasterLayers = studio.layers.filter((l) => (l.kind === 'raster' || l.kind === 'pattern') && l.canvas && l.visible !== false);
        if (rasterLayers.length < 2) {
            onShowToast('Empile au moins 2 calques Pixel visibles pour calculer une Pile Médiane Anti-Touristes.');
            return;
        }
        const w = studio.width;
        const h = studio.height;
        const buffers = rasterLayers.map((l) => l.canvas.getContext('2d').getImageData(0, 0, w, h).data);
        const merged = computeMedianStackMergedRgba(buffers, w, h);
        const mdCanvas = makeOffscreenCanvas(w, h);
        mdCanvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(merged), w, h), 0, 0);
        const mdLayer = createStudioLayer({
            name: `⏳ Pile Médiane Anti-Touristes (${rasterLayers.length} poses)`,
            kind: 'raster',
            width: w,
            height: h,
            canvas: mdCanvas,
        });
        studio.layers.push(mdLayer);
        studio.activeLayerId = mdLayer.id;
        snapshotStudioHistory(studio, 'Pile Médiane Anti-Touristes');
        onShowToast(`Médiane statistique calculée sur ${rasterLayers.length} calques (éléments mobiles purgés)`);
        onRenderApp();
    });
    document.getElementById('ps-artboard-select')?.addEventListener('change', (e) => {
        studio.artboardLayout = e.target.value || 'single';
        const slices = sliceStudioArtboards(studio);
        onShowToast(`Table de Montage configurée : ${slices.length} plan${slices.length > 1 ? 's' : ''} de travail (${studio.artboardLayout})`);
        onRenderApp();
    });
    document.getElementById('ps-extract-palette-btn')?.addEventListener('click', () => {
        const comp = makeOffscreenCanvas(studio.width, studio.height);
        renderStudioCompositeToCanvas(studio, comp);
        const ctx = comp.getContext('2d');
        const imgData = ctx.getImageData(0, 0, studio.width, studio.height);
        studio.extractedPalette = extractColorPaletteFromRgba(imgData.data, studio.width, studio.height, 5);
        if (studio.extractedPalette.length >= 2) {
            studio.fgColor = studio.extractedPalette[0].hex;
            studio.bgColor = studio.extractedPalette[1].hex;
        }
        onShowToast(`Palette de ${studio.extractedPalette.length} couleurs dominantes extraite vers Kaona Suite`);
        onRenderApp();
    });
    document.getElementById('ps-filter-halation-btn')?.addEventListener('click', () => {
        runRasterFilter('Halation Cinéma', (rgba, w, h) => applyHalationAndChromaticFilter(rgba, w, h, 0.55));
    });
    document.getElementById('ps-filter-denoise-btn')?.addEventListener('click', () => {
        runRasterFilter('Réduction du Bruit Médian 3×3', (rgba, w, h) => applyMedianDenoiseFilter(rgba, w, h));
    });
    document.getElementById('ps-filter-highpass-btn')?.addEventListener('click', () => {
        const base = studio.layers.find((l) => l.kind === 'raster' && l.canvas) || getActiveLayer();
        if (!base || !base.canvas) return;
        const w = studio.width;
        const h = studio.height;
        const hpCanvas = makeOffscreenCanvas(w, h);
        const hCtx = hpCanvas.getContext('2d');
        hCtx.drawImage(base.canvas, 0, 0, w, h);
        const imgData = hCtx.getImageData(0, 0, w, h);
        applyHighPassFilter(imgData.data, w, h, 3);
        hCtx.putImageData(imgData, 0, 0);

        const hpLayer = createStudioLayer({
            name: '◈ Passe-Haut Détails (Overlay)',
            kind: 'raster',
            width: w,
            height: h,
            blendMode: 'overlay',
            opacity: 0.78,
            canvas: hpCanvas,
        });
        studio.layers.push(hpLayer);
        studio.activeLayerId = hpLayer.id;
        snapshotStudioHistory(studio, 'Calque Passe-Haut (Overlay)');
        onShowToast('Calque Passe-Haut (High Pass) créé en mode Incrustation (Overlay)');
        onRenderApp();
    });

    // Modèles .PSD 1-clic & Planche Décomposition des Calques
    document.getElementById('ps-template-select')?.addEventListener('change', (e) => {
        const tplId = e.target.value;
        if (!tplId) return;
        if (applyStudioPsdTemplate(studio, tplId)) {
            const tpl = STUDIO_PSD_TEMPLATES.find((t) => t.id === tplId);
            onShowToast(`Modèle .PSD « ${tpl?.label || tplId} » généré dans la pile de calques`);
            onRenderApp();
        }
    });
    document.getElementById('ps-exploded-sheet-btn')?.addEventListener('click', () => {
        const sheet = renderExplodedLayerSheetToCanvas(studio);
        const baseName = studio.docName.replace(/\.psd$/i, '');
        onSendMergedToCatalog?.(sheet, `${baseName}_Decomposition_Calques.psd`);
    });

    // Import / Export .PSD & Retour au Catalogue
    document.getElementById('ps-open-psd-btn')?.addEventListener('click', () => onOpenPsdFile?.());
    document.getElementById('ps-save-psd-btn')?.addEventListener('click', () => {
        const bytes = exportStudioToPsdBytes(studio);
        onExportPsdBytes?.(bytes, studio.docName.endsWith('.psd') ? studio.docName : `${studio.docName}.psd`);
    });
    document.getElementById('ps-save-ora-btn')?.addEventListener('click', () => {
        const bytes = exportStudioToOraBytes(studio);
        const base = (studio.docName || 'Document').replace(/\.(psd|ora|xcf|kra|pdn)$/i, '');
        if (onExportOraBytes) {
            onExportOraBytes(bytes, `${base}.ora`);
        } else {
            onExportPsdBytes?.(bytes, `${base}.ora`);
        }
    });
    document.getElementById('ps-send-kaona-create-btn')?.addEventListener('click', () => {
        const bundle = buildStudioKaonaCreateBundle(studio);
        if (onSendToKaonaCreate) {
            onSendToKaonaCreate(bundle, studio);
        } else {
            onShowToast(`🎬 Bundle Animate préparé (${bundle.layers.length} pistes PNG)`);
        }
    });
    document.getElementById('ps-send-to-catalog-btn')?.addEventListener('click', () => {
        const comp = makeOffscreenCanvas(studio.width, studio.height);
        renderStudioCompositeToCanvas(studio, comp);
        onSendMergedToCatalog?.(comp, studio.docName);
    });

    // Propriétés du calque actif
    document.getElementById('ps-layer-name-input')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.name = e.target.value.trim() || 'Calque';
        snapshotStudioHistory(studio, `Renommer « ${lyr.name} »`);
        onRenderApp();
    });

    const blendSelect = document.getElementById('ps-blend-mode-select');
    blendSelect?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.blendMode = e.target.value;
        snapshotStudioHistory(studio, `Mode de fusion : ${e.target.value}`);
        onRenderApp();
        // Le rendu remplace la liste : on lui rend le focus pour enchaîner ↑ / ↓ (aperçu des modes).
        requestAnimationFrame(() => document.getElementById('ps-blend-mode-select')?.focus({ preventScroll: true }));
    });
    blendSelect?.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const opts = Array.from(blendSelect.options);
        const i = Math.max(0, opts.findIndex((o) => o.value === blendSelect.value));
        const next = opts[Math.max(0, Math.min(opts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (!next || next.value === blendSelect.value) return;
        blendSelect.value = next.value;
        blendSelect.dispatchEvent(new Event('change'));
    });

    document.getElementById('ps-layer-opacity-slider')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.opacity = Number(e.target.value) / 100;
        const lbl = document.getElementById('ps-layer-opacity-val');
        if (lbl) lbl.textContent = `${Math.round(lyr.opacity * 100)}%`;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-layer-opacity-slider')?.addEventListener('change', () => {
        snapshotStudioHistory(studio, 'Opacité du calque');
    });

    document.getElementById('ps-layer-fill-slider')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.fillOpacity = Number(e.target.value) / 100;
        const lbl = document.getElementById('ps-layer-fill-val');
        if (lbl) lbl.textContent = `${Math.round(lyr.fillOpacity * 100)}%`;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-layer-fill-slider')?.addEventListener('change', () => {
        snapshotStudioHistory(studio, 'Opacité de Fond (Fill %)');
        onRenderApp();
    });

    document.getElementById('ps-quick-clip-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.clippingMask = !lyr.clippingMask;
        snapshotStudioHistory(studio, lyr.clippingMask ? 'Activer masque d’écrêtage ↳' : 'Désactiver masque d’écrêtage ↳');
        onShowToast(lyr.clippingMask ? `↳ « ${lyr.name} » écrêté sur la silhouette du calque inférieur` : `Écrêtage retiré de « ${lyr.name} »`);
        onRenderApp();
    });

    document.getElementById('ps-layer-scale-slider')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.scale = Number(e.target.value) / 100;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-layer-scale-slider')?.addEventListener('change', () => {
        snapshotStudioHistory(studio, 'Échelle du calque');
        onRenderApp();
    });

    document.getElementById('ps-layer-rot-slider')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.rotation = Number(e.target.value);
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-layer-rot-slider')?.addEventListener('change', () => {
        snapshotStudioHistory(studio, 'Rotation du calque');
        onRenderApp();
    });

    // Transformation rapide & Fusion de calques
    document.getElementById('ps-flip-h-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.canvas) return;
        const w = lyr.canvas.width;
        const h = lyr.canvas.height;
        const tmp = makeOffscreenCanvas(w, h);
        const tCtx = tmp.getContext('2d');
        tCtx.translate(w, 0);
        tCtx.scale(-1, 1);
        tCtx.drawImage(lyr.canvas, 0, 0);
        const ctx = lyr.canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(tmp, 0, 0);
        snapshotStudioHistory(studio, `Miroir horizontal « ${lyr.name} »`);
        onShowToast('Miroir horizontal appliqué');
        onRenderApp();
    });
    document.getElementById('ps-flip-v-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.canvas) return;
        const w = lyr.canvas.width;
        const h = lyr.canvas.height;
        const tmp = makeOffscreenCanvas(w, h);
        const tCtx = tmp.getContext('2d');
        tCtx.translate(0, h);
        tCtx.scale(1, -1);
        tCtx.drawImage(lyr.canvas, 0, 0);
        const ctx = lyr.canvas.getContext('2d');
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(tmp, 0, 0);
        snapshotStudioHistory(studio, `Miroir vertical « ${lyr.name} »`);
        onShowToast('Miroir vertical appliqué');
        onRenderApp();
    });
    document.getElementById('ps-rot-90-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.rotation = (((lyr.rotation || 0) + 90 + 180) % 360) - 180;
        snapshotStudioHistory(studio, `Rotation +90° « ${lyr.name} »`);
        onRenderApp();
    });
    document.getElementById('ps-center-layer-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        if (lyr.kind === 'text') {
            lyr.x = Math.round(studio.width * 0.5);
            lyr.y = Math.round(studio.height * 0.5);
        } else {
            lyr.x = 0;
            lyr.y = 0;
        }
        lyr.rotation = 0;
        lyr.scale = 1;
        snapshotStudioHistory(studio, `Centrer « ${lyr.name} »`);
        onRenderApp();
    });
    document.getElementById('ps-merge-down-btn')?.addEventListener('click', () => {
        const active = getActiveLayer();
        if (!active) return;
        const idx = studio.layers.findIndex((l) => l.id === active.id);
        if (idx <= 0) {
            onShowToast('Aucun calque inférieur avec lequel fusionner.');
            return;
        }
        const below = studio.layers[idx - 1];
        const tempStudio = {
            width: studio.width,
            height: studio.height,
            layers: [below, active],
        };
        const mergedCanvas = makeOffscreenCanvas(studio.width, studio.height);
        renderStudioCompositeToCanvas(tempStudio, mergedCanvas);
        const mergedLayer = createStudioLayer({
            name: `${below.name} + ${active.name}`,
            kind: 'raster',
            width: studio.width,
            height: studio.height,
            canvas: mergedCanvas,
        });
        studio.layers.splice(idx - 1, 2, mergedLayer);
        studio.activeLayerId = mergedLayer.id;
        snapshotStudioHistory(studio, 'Fusionner avec le calque inférieur (Ctrl+E)');
        onShowToast('Calques fusionnés');
        onRenderApp();
    });
    document.getElementById('ps-stamp-visible-btn')?.addEventListener('click', () => {
        const stampCanvas = makeOffscreenCanvas(studio.width, studio.height);
        renderStudioCompositeToCanvas(studio, stampCanvas);
        const stampLayer = createStudioLayer({
            name: '✦ Tampon Visible (Stamp)',
            kind: 'raster',
            width: studio.width,
            height: studio.height,
            canvas: stampCanvas,
        });
        studio.layers.push(stampLayer);
        studio.activeLayerId = stampLayer.id;
        snapshotStudioHistory(studio, 'Tampon des calques visibles (Ctrl+Alt+Shift+E)');
        onShowToast('Nouveau calque fusionné de tous les calques visibles créé au sommet');
        onRenderApp();
    });

    const ensureLayerEffects = (lyr) => {
        if (!lyr.effects) {
            lyr.effects = createDefaultLayerEffects(lyr.dropShadow ? { dropShadow: { enabled: true } } : {});
        }
        return lyr.effects;
    };

    // Presets Styles de Calque (fx 1-clic & .ASL importés) + Copier/Coller fx + Satin
    document.querySelectorAll('[data-ps-fx-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const lyr = getActiveLayer();
            if (!lyr) return;
            const allPresets = [...PSD_LAYER_STYLE_PRESETS, ...(studio.importedStyles || [])];
            const preset = allPresets.find((p) => p.id === btn.dataset.psFxPreset);
            if (!preset) return;
            lyr.effects = createDefaultLayerEffects(preset.effects);
            lyr.dropShadow = Boolean(lyr.effects.dropShadow?.enabled);
            snapshotStudioHistory(studio, `Style PSD : ${preset.label}`);
            onShowToast(`Style de calque « ${preset.label} » appliqué sur « ${lyr.name} »`);
            onRenderApp();
        });
    });
    document.getElementById('ps-fx-copy-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        studio.copiedLayerStyle = structuredClone(ensureLayerEffects(lyr));
        onShowToast(`Style fx de « ${lyr.name} » copié en mémoire`);
        onRenderApp();
    });
    document.getElementById('ps-fx-paste-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !studio.copiedLayerStyle) return;
        lyr.effects = createDefaultLayerEffects(structuredClone(studio.copiedLayerStyle));
        lyr.dropShadow = Boolean(lyr.effects.dropShadow?.enabled);
        snapshotStudioHistory(studio, `Coller style fx sur « ${lyr.name} »`);
        onShowToast(`Style fx collé sur « ${lyr.name} »`);
        onRenderApp();
    });
    document.getElementById('ps-fx-reset-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.effects = createDefaultLayerEffects();
        lyr.dropShadow = false;
        snapshotStudioHistory(studio, 'Réinitialiser effets fx');
        onRenderApp();
    });
    document.getElementById('ps-fx-satin-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        if (!fx.satin) fx.satin = { enabled: false, color: '#1a1206', opacity: 0.45, distance: 12, size: 14 };
        fx.satin.enabled = Boolean(e.target.checked);
        snapshotStudioHistory(studio, 'Style PSD : Satin (ChFX)');
        onRenderApp();
    });
    document.getElementById('ps-fx-satin-color')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        if (!fx.satin) fx.satin = { enabled: true, color: '#1a1206', opacity: 0.45, distance: 12, size: 14 };
        fx.satin.color = e.target.value;
        fx.satin.enabled = true;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-fx-satin-op')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        if (!fx.satin) fx.satin = { enabled: true, color: '#1a1206', opacity: 0.45, distance: 12, size: 14 };
        fx.satin.opacity = Number(e.target.value) / 100;
        fx.satin.enabled = true;
        refreshLayerStudioViewport(studio);
    });

    document.getElementById('ps-layer-shadow-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.dropShadow.enabled = Boolean(e.target.checked);
        lyr.dropShadow = fx.dropShadow.enabled;
        snapshotStudioHistory(studio, 'Style PSD : Ombre portée');
        onRenderApp();
    });
    document.getElementById('ps-fx-shadow-color')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.dropShadow.color = e.target.value;
        fx.dropShadow.enabled = true;
        lyr.dropShadow = true;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-fx-shadow-blur')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.dropShadow.blur = Number(e.target.value);
        fx.dropShadow.enabled = true;
        lyr.dropShadow = true;
        refreshLayerStudioViewport(studio);
    });

    document.getElementById('ps-fx-glow-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.outerGlow.enabled = Boolean(e.target.checked);
        snapshotStudioHistory(studio, 'Style PSD : Lueur externe');
        onRenderApp();
    });
    document.getElementById('ps-fx-glow-color')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.outerGlow.color = e.target.value;
        fx.outerGlow.enabled = true;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-fx-glow-blur')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.outerGlow.blur = Number(e.target.value);
        fx.outerGlow.enabled = true;
        refreshLayerStudioViewport(studio);
    });

    document.getElementById('ps-fx-stroke-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.stroke.enabled = Boolean(e.target.checked);
        snapshotStudioHistory(studio, 'Style PSD : Contour (Stroke)');
        onRenderApp();
    });
    document.getElementById('ps-fx-stroke-color')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.stroke.color = e.target.value;
        fx.stroke.enabled = true;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-fx-stroke-size')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.stroke.size = Number(e.target.value);
        fx.stroke.enabled = true;
        refreshLayerStudioViewport(studio);
    });

    document.getElementById('ps-fx-overlay-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.colorOverlay.enabled = Boolean(e.target.checked);
        snapshotStudioHistory(studio, 'Style PSD : Incrustation couleur');
        onRenderApp();
    });
    document.getElementById('ps-fx-overlay-color')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.colorOverlay.color = e.target.value;
        fx.colorOverlay.enabled = true;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-fx-overlay-op')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.colorOverlay.opacity = Number(e.target.value) / 100;
        fx.colorOverlay.enabled = true;
        refreshLayerStudioViewport(studio);
    });

    document.getElementById('ps-fx-bevel-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.bevelEmboss.enabled = Boolean(e.target.checked);
        snapshotStudioHistory(studio, 'Style PSD : Biseautage & Estampage');
        onRenderApp();
    });
    document.getElementById('ps-fx-bevel-color')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.bevelEmboss.highlightColor = e.target.value;
        fx.bevelEmboss.enabled = true;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-fx-bevel-depth')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.bevelEmboss.depth = Number(e.target.value);
        fx.bevelEmboss.enabled = true;
        refreshLayerStudioViewport(studio);
    });

    document.getElementById('ps-fx-grad-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.gradientOverlay.enabled = Boolean(e.target.checked);
        snapshotStudioHistory(studio, 'Style PSD : Incrustation en dégradé');
        onRenderApp();
    });
    document.getElementById('ps-fx-grad-c1')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.gradientOverlay.startColor = e.target.value;
        fx.gradientOverlay.enabled = true;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-fx-grad-c2')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.gradientOverlay.endColor = e.target.value;
        fx.gradientOverlay.enabled = true;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-fx-grad-op')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        const fx = ensureLayerEffects(lyr);
        fx.gradientOverlay.opacity = Number(e.target.value) / 100;
        fx.gradientOverlay.enabled = true;
        refreshLayerStudioViewport(studio);
    });

    document.getElementById('ps-layer-clipping-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.clippingMask = Boolean(e.target.checked);
        snapshotStudioHistory(studio, lyr.clippingMask ? 'Activer masque d’écrêtage' : 'Désactiver masque d’écrêtage');
        onRenderApp();
    });

    // Objet Dynamique Imbriqué (.PSB dédupliqué en RAM) & Mockup Displacement Map
    document.getElementById('ps-smart-object-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.smartObject = Boolean(e.target.checked);
        if (lyr.smartObject && !lyr.smartDevelop) {
            lyr.smartDevelop = { exposure: 0, contrast: 0, temperature: 0, saturation: 0 };
        }
        if (lyr.smartObject && !lyr.smartResourceId && lyr.canvas) {
            if (!studio.smartPool) studio.smartPool = createSmartObjectPool();
            const w = lyr.canvas.width;
            const h = lyr.canvas.height;
            const rgba = new Uint8Array(lyr.canvas.getContext('2d').getImageData(0, 0, w, h).data);
            const res = registerOrUpdateSmartResource(studio.smartPool, {
                name: `${lyr.name}.psb`,
                width: w,
                height: h,
                rgba,
            });
            lyr.smartResourceId = res.id;
        }
        snapshotStudioHistory(studio, lyr.smartObject ? 'Convertir en Objet Dynamique (.PSB)' : 'Pixelliser Objet Dynamique');
        onShowToast(lyr.smartObject ? `« ${lyr.name} » converti en Objet Dynamique .PSB dédupliqué en RAM` : 'Objet Dynamique pixellisé');
        onRenderApp();
    });
    document.getElementById('ps-edit-smart-subtab-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.smartObject) return;
        if (onOpenSmartObjectSubTab) onOpenSmartObjectSubTab(studio, lyr);
    });
    document.getElementById('ps-displace-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        if (!lyr.displaceConfig) lyr.displaceConfig = { enabled: false, scaleX: 18, scaleY: 18, foldShading: 45 };
        lyr.displaceConfig.enabled = Boolean(e.target.checked);
        snapshotStudioHistory(studio, lyr.displaceConfig.enabled ? 'Mockup Displacement Map activé' : 'Mockup Displacement désactivé');
        onShowToast(lyr.displaceConfig.enabled ? '👕 Mockup Plis / Relief activé sur la luminance du calque inférieur' : 'Mockup Plis désactivé');
        onRenderApp();
    });
    document.getElementById('ps-displace-scale')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        if (!lyr.displaceConfig) lyr.displaceConfig = { enabled: true, scaleX: 18, scaleY: 18, foldShading: 45 };
        const sc = Number(e.target.value);
        lyr.displaceConfig.scaleX = sc;
        lyr.displaceConfig.scaleY = sc;
        lyr.displaceConfig.enabled = true;
        refreshLayerStudioViewport(studio);
    });
    document.querySelectorAll('[data-ps-smart]').forEach((input) => {
        input.addEventListener('input', () => {
            const lyr = getActiveLayer();
            if (!lyr) return;
            lyr.smartObject = true;
            if (!lyr.smartDevelop) {
                lyr.smartDevelop = { exposure: 0, contrast: 0, temperature: 0, saturation: 0 };
            }
            const key = input.dataset.psSmart;
            lyr.smartDevelop[key] = Number(input.value);
            refreshLayerStudioViewport(studio);
        });
        input.addEventListener('change', () => {
            snapshotStudioHistory(studio, 'Réglage Objet Dynamique RAW');
            onRenderApp();
        });
    });

    // Comparaison sur Gris (fusion conditionnelle)
    document.getElementById('ps-blendif-reset-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.blendIf = { thisBlack: 0, thisWhite: 255, underBlack: 0, underWhite: 255, feather: 24 };
        snapshotStudioHistory(studio, 'Réinitialiser Comparaison sur Gris (Blend If)');
        onRenderApp();
    });
    document.querySelectorAll('[data-ps-blendif]').forEach((input) => {
        input.addEventListener('input', () => {
            const lyr = getActiveLayer();
            if (!lyr) return;
            if (!lyr.blendIf) {
                lyr.blendIf = { thisBlack: 0, thisWhite: 255, underBlack: 0, underWhite: 255, feather: 24 };
            }
            const key = input.dataset.psBlendif;
            lyr.blendIf[key] = Number(input.value);
            refreshLayerStudioViewport(studio);
        });
        input.addEventListener('change', () => {
            snapshotStudioHistory(studio, 'Écrêtage Comparaison sur Gris (Blend If)');
            onRenderApp();
        });
    });

    // Compositions de Calques (.PSD Layer Comps) & Scripts Macros (.ATN)
    document.getElementById('ps-capture-comp-btn')?.addEventListener('click', () => {
        const comp = captureStudioLayerComp(studio);
        onShowToast(`Composition de calques « ${comp.name} » enregistrée dans le .PSD`);
        onRenderApp();
    });
    document.querySelectorAll('[data-ps-apply-comp]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const compId = btn.dataset.psApplyComp;
            if (applyStudioLayerComp(studio, compId)) {
                const comp = (studio.layerComps || []).find((c) => c.id === compId);
                onShowToast(`Composition « ${comp?.name || compId} » appliquée`);
                onRenderApp();
            }
        });
    });
    document.getElementById('ps-run-macro-btn')?.addEventListener('click', () => {
        const sel = document.getElementById('ps-macro-select');
        const macroId = sel?.value || STUDIO_BUILTIN_MACROS[0].id;
        if (String(macroId).startsWith('atn:')) {
            const aIdx = Number(String(macroId).slice(4));
            const act = (studio.importedActions || [])[aIdx];
            const lyr = getActiveLayer();
            if (act && lyr && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const out = executeAtnActionOnRgba(imgData.data, lyr.canvas.width, lyr.canvas.height, act);
                ctx.putImageData(new ImageData(new Uint8ClampedArray(out), lyr.canvas.width, lyr.canvas.height), 0, 0);
                snapshotStudioHistory(studio, `Action .ATN : ${act.name}`);
                onShowToast(`🎬 Action .ATN « ${act.name} » exécutée sur « ${lyr.name} »`);
                onRenderApp();
            }
            return;
        }
        if (runStudioMacroAction(studio, macroId)) {
            const macro = STUDIO_BUILTIN_MACROS.find((m) => m.id === macroId);
            onShowToast(`Script Macro .ATN « ${macro?.label || macroId} » exécuté avec succès`);
            onRenderApp();
        }
    });
    // Filtres modifiables (Lueur profonde, Halation, Film…) listés sous leur calque.
    document.querySelectorAll('[data-ps-lf-action]').forEach((btn) => {
        btn.addEventListener('pointerdown', (e) => e.stopPropagation());
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            emitLiveFilterAction(btn.dataset.psLfAction, btn.dataset.psLfLayer, Number(btn.dataset.psLfIndex));
        });
    });
    document.querySelectorAll('[data-ps-lf-row]').forEach((row) => {
        row.addEventListener('dblclick', (e) => {
            if (e.target.closest('[data-ps-lf-action]')) return;
            const [layerId, idx] = row.dataset.psLfRow.split(':');
            emitLiveFilterAction('edit', layerId, Number(idx));
        });
    });
    // Filtres Dynamiques (Smart Filters) & Panneau Couches / Tons Directs Spot
    document.getElementById('ps-add-smart-filter-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.smartObject = true;
        if (!Array.isArray(lyr.smartFilters)) lyr.smartFilters = [];
        const fType = document.getElementById('ps-smart-filter-add-select')?.value || SMART_FILTER_DEFS[0].type;
        const def = SMART_FILTER_DEFS.find((d) => d.type === fType) || SMART_FILTER_DEFS[0];
        lyr.smartFilters.push({
            id: `sf-${Date.now()}`,
            type: def.type,
            params: { ...(def.defaultParams || {}) },
            opacity: 1,
            enabled: true,
        });
        snapshotStudioHistory(studio, `Filtre dynamique : ${def.label}`);
        onShowToast(`❖ Filtre dynamique non-destructif « ${def.label} » empilé sur « ${lyr.name} »`);
        onRenderApp();
    });
    document.querySelectorAll('[data-ps-sf-toggle]').forEach((chk) => {
        chk.addEventListener('change', () => {
            const lyr = getActiveLayer();
            const sf = lyr?.smartFilters?.[Number(chk.dataset.psSfToggle)];
            if (!sf) return;
            sf.enabled = Boolean(chk.checked);
            onRenderApp();
        });
    });
    document.querySelectorAll('[data-ps-sf-amount]').forEach((rng) => {
        rng.addEventListener('input', () => {
            const lyr = getActiveLayer();
            const sf = lyr?.smartFilters?.[Number(rng.dataset.psSfAmount)];
            if (!sf) return;
            sf.opacity = Math.max(0.05, Math.min(1, Number(rng.value) / 100));
            refreshLayerStudioViewport(studio);
        });
        rng.addEventListener('change', () => {
            snapshotStudioHistory(studio, 'Intensité Filtre Dynamique');
            onRenderApp();
        });
    });
    document.querySelectorAll('[data-ps-sf-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const lyr = getActiveLayer();
            const idx = Number(btn.dataset.psSfDel);
            if (!lyr || !Array.isArray(lyr.smartFilters)) return;
            lyr.smartFilters.splice(idx, 1);
            onRenderApp();
        });
    });
    document.querySelectorAll('[data-ps-ch-vis]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const ch = btn.dataset.psChVis;
            if (!studio.channelVisibility) studio.channelVisibility = { r: true, g: true, b: true, a: true };
            studio.channelVisibility[ch] = studio.channelVisibility[ch] === false;
            onRenderApp();
        });
    });
    document.getElementById('ps-ch-reset-btn')?.addEventListener('click', () => {
        studio.channelVisibility = { r: true, g: true, b: true, a: true };
        onRenderApp();
    });
    document.getElementById('ps-add-spot-channel-btn')?.addEventListener('click', () => {
        if (!Array.isArray(studio.spotChannels)) studio.spotChannels = [];
        const w = studio.width || 1440;
        const h = studio.height || 960;
        const mask = studio.selectionMask
            ? new Uint8Array(studio.selectionMask)
            : (() => {
                const m = new Uint8Array(w * h);
                const pad = Math.round(Math.min(w, h) * 0.06);
                for (let y = pad; y < h - pad; y++) {
                    for (let x = pad; x < w - pad; x++) {
                        if (x < pad + 6 || x > w - pad - 7 || y < pad + 6 || y > h - pad - 7) m[y * w + x] = 220;
                    }
                }
                return m;
            })();
        const [sr, sg, sb] = hexToRgba(studio.fgColor || '#d4af37', 1);
        studio.spotChannels.push({
            name: `Pantone 871C Or #${studio.spotChannels.length + 1}`,
            colorRgb: [sr, sg, sb],
            solidity: 0.85,
            visible: true,
            density: mask,
        });
        onShowToast('✦ Encre Ton Direct (Spot Overprint) ajoutée dans le panneau Couches');
        onRenderApp();
    });
    document.querySelectorAll('[data-ps-spot-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const sp = studio.spotChannels?.[Number(btn.dataset.psSpotToggle)];
            if (sp) {
                sp.visible = sp.visible === false;
                onRenderApp();
            }
        });
    });
    document.getElementById('ps-timeline-play-btn')?.addEventListener('click', () => {
        if (studio._timelineTimer) {
            clearInterval(studio._timelineTimer);
            studio._timelineTimer = null;
            studio.timelinePlaying = false;
            onRenderApp();
            return;
        }
        const pack = generateStudioAnimationFrames(studio, 640);
        if (!pack.frames || pack.frames.length < 2) {
            onShowToast('Ajoute au moins 2 calques visibles ou 2 Compositions (+ Comp) pour animer la Timeline.');
            return;
        }
        studio.timelinePlaying = true;
        onRenderApp();
        let frameIdx = 0;
        studio._timelineTimer = setInterval(() => {
            const compCanvas = document.getElementById('ps-composite-canvas');
            if (!compCanvas || !studio.timelinePlaying) {
                clearInterval(studio._timelineTimer);
                studio._timelineTimer = null;
                studio.timelinePlaying = false;
                return;
            }
            const frm = pack.frames[frameIdx % pack.frames.length];
            const tmp = makeOffscreenCanvas(pack.width, pack.height);
            tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(frm), pack.width, pack.height), 0, 0);
            const ctx = compCanvas.getContext('2d');
            ctx.clearRect(0, 0, compCanvas.width, compCanvas.height);
            ctx.drawImage(tmp, 0, 0, compCanvas.width, compCanvas.height);
            frameIdx++;
        }, Math.round(1000 / Math.max(1, studio.timelineFps || 4)));
    });
    document.getElementById('ps-export-gif-btn')?.addEventListener('click', () => {
        const pack = generateStudioAnimationFrames(studio, 480);
        if (!pack.frames || pack.frames.length === 0) {
            onShowToast('Aucune image disponible pour l’export GIF89a.');
            return;
        }
        const delayMs = Math.round(1000 / Math.max(1, studio.timelineFps || 4));
        const gifBytes = encodeAnimatedGif89a({
            width: pack.width,
            height: pack.height,
            frames: pack.frames,
            delayMs,
            loopCount: 0,
        });
        const baseName = (studio.docName || 'Kaona_Animation').replace(/\.(psd|gif)$/i, '');
        if (onExportGifBytes) {
            onExportGifBytes(gifBytes, `${baseName}.gif`, pack.frames.length);
        } else {
            onShowToast(`GIF89a encodé (${pack.frames.length} images, ${Math.round(gifBytes.byteLength / 1024)} Ko)`);
        }
    });
    document.querySelectorAll('[data-ps-palette-hex]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const hex = btn.dataset.psPaletteHex;
            if (hex) {
                studio.fgColor = hex;
                onShowToast(`Couleur d'avant-plan définie sur ${hex}`);
                onRenderApp();
            }
        });
    });
    document.getElementById('ps-palette-to-grad-btn')?.addEventListener('click', () => {
        const pal = studio.extractedPalette || [];
        if (pal.length < 2) return;
        const adjLayer = createStudioLayer({
            name: `◐ Virage Palette (${pal[0].hex} → ${pal[1].hex})`,
            kind: 'adjustment',
            width: studio.width,
            height: studio.height,
            opacity: 0.48,
            blendMode: 'soft-light',
            adjustment: {
                adjustmentType: 'gradient-map',
                shadowColor: pal[pal.length - 1].hex,
                highlightColor: pal[0].hex,
                blendStrength: 75,
            },
        });
        studio.layers.push(adjLayer);
        studio.activeLayerId = adjLayer.id;
        snapshotStudioHistory(studio, 'Virage Courbe de Transfert depuis Palette');
        onShowToast('Calque Courbe de Transfert créé depuis la palette extraite');
        onRenderApp();
    });

    document.getElementById('ps-edit-mask-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        lyr.editingMask = Boolean(e.target.checked);
        onRenderApp();
    });

    // Calques de Réglage
    document.getElementById('ps-adj-type-select')?.addEventListener('change', async (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.adjustment) return;
        lyr.adjustment.adjustmentType = e.target.value;
        if (e.target.value === 'color-lookup') {
            if (!lyr.adjustment.lutId) lyr.adjustment.lutId = 'kaona-cinema';
            if (lyr.adjustment.lutIntensity == null) lyr.adjustment.lutIntensity = 85;
            await preloadStudioBundledLuts();
        }
        snapshotStudioHistory(studio, `Type réglage : ${e.target.value}`);
        onRenderApp();
    });
    document.getElementById('ps-adj-lut-select')?.addEventListener('change', async (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.adjustment) return;
        lyr.adjustment.lutId = e.target.value || 'kaona-cinema';
        await preloadStudioBundledLuts();
        snapshotStudioHistory(studio, `Look 3D LUT : ${lyr.adjustment.lutId}`);
        onRenderApp();
    });
    document.getElementById('ps-adj-grad-shadow')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.adjustment) return;
        lyr.adjustment.gradShadow = e.target.value;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-adj-grad-high')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.adjustment) return;
        lyr.adjustment.gradHighlight = e.target.value;
        lyr.adjustment.highlightColor = e.target.value;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-adj-phfl-color')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.adjustment) return;
        lyr.adjustment.filterColor = e.target.value;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-adj-infrared-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.adjustment) return;
        lyr.adjustment.adjustmentType = 'channel-mixer';
        lyr.adjustment.redInRed = 15;
        lyr.adjustment.greenInRed = 135;
        lyr.adjustment.blueInBlue = 115;
        lyr.adjustment.monochrome = false;
        snapshotStudioHistory(studio, 'Preset Infrarouge fausses couleurs');
        onShowToast('Preset Infrarouge fausses couleurs appliqué au Mélangeur de Canaux');
        onRenderApp();
    });
    document.querySelectorAll('[data-ps-adj]').forEach((slider) => {
        slider.addEventListener('input', () => {
            const lyr = getActiveLayer();
            if (!lyr || !lyr.adjustment) return;
            const key = slider.dataset.psAdj;
            lyr.adjustment[key] = Number(slider.value);
            refreshLayerStudioViewport(studio);
        });
        slider.addEventListener('change', () => {
            snapshotStudioHistory(studio, 'Réglage non-destructif');
            onRenderApp();
        });
    });

    // v2.1 : 3 Pipettes Noir/Gris/Blanc & Courbe au Crayon libre (Pencil Curve 256 LUT)
    document.querySelectorAll('[data-ps-levels-eyedropper]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const kind = btn.dataset.psLevelsEyedropper;
            studio.levelsEyedropperTarget = studio.levelsEyedropperTarget === kind ? null : kind;
            if (studio.levelsEyedropperTarget) {
                onShowToast(`💧 Pipette Niveaux « ${kind.toUpperCase()} » armée — clique un pixel ${kind === 'black' ? 'sombre' : (kind === 'white' ? 'clair' : 'gris neutre')} sur le canevas`);
            }
            onRenderApp();
        });
    });
    document.getElementById('ps-smooth-pencil-curve-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr?.adjustment) return;
        const base = Array.isArray(lyr.adjustment.pencilLut256) && lyr.adjustment.pencilLut256.length === 256
            ? Uint8Array.from(lyr.adjustment.pencilLut256)
            : Uint8Array.from({ length: 256 }, (_, i) => i);
        const smoothed = smoothPencilCurveLut256(base, 4);
        lyr.adjustment.pencilLut256 = Array.from(smoothed);
        snapshotStudioHistory(studio, 'Lisser Courbe au Crayon');
        onShowToast('✎ Courbe au Crayon lissée (4 passes gaussiennes)');
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-reset-pencil-curve-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr?.adjustment) return;
        lyr.adjustment.pencilLut256 = null;
        lyr.adjustment.blackRgb = null;
        lyr.adjustment.whiteRgb = null;
        lyr.adjustment.gammaRgb = null;
        snapshotStudioHistory(studio, 'Réinitialiser Courbe & Pipettes');
        onRenderApp();
    });
    const pencilCurveCanvas = document.getElementById('ps-pencil-curve-canvas');
    if (pencilCurveCanvas) {
        let drawingCurve = false;
        let lastLutX = null;
        let lastLutY = null;
        const paintLutPoint = (ev) => {
            const lyr = getActiveLayer();
            if (!lyr?.adjustment) return;
            if (!Array.isArray(lyr.adjustment.pencilLut256) || lyr.adjustment.pencilLut256.length !== 256) {
                lyr.adjustment.pencilLut256 = Array.from({ length: 256 }, (_, i) => i);
            }
            const rect = pencilCurveCanvas.getBoundingClientRect();
            const xi = Math.max(0, Math.min(255, Math.round(((ev.clientX - rect.left) / Math.max(1, rect.width)) * 255)));
            const yv = Math.max(0, Math.min(255, Math.round((1 - (ev.clientY - rect.top) / Math.max(1, rect.height)) * 255)));
            if (lastLutX !== null && lastLutX !== xi) {
                const x0 = Math.min(lastLutX, xi);
                const x1 = Math.max(lastLutX, xi);
                for (let x = x0; x <= x1; x++) {
                    const t = (x - lastLutX) / (xi - lastLutX);
                    lyr.adjustment.pencilLut256[x] = Math.round(lastLutY + (yv - lastLutY) * t);
                }
            } else {
                lyr.adjustment.pencilLut256[xi] = yv;
            }
            lastLutX = xi;
            lastLutY = yv;
            refreshLayerStudioViewport(studio);
        };
        pencilCurveCanvas.addEventListener('pointerdown', (ev) => {
            drawingCurve = true;
            lastLutX = null;
            lastLutY = null;
            pencilCurveCanvas.setPointerCapture?.(ev.pointerId);
            paintLutPoint(ev);
        });
        pencilCurveCanvas.addEventListener('pointermove', (ev) => {
            if (drawingCurve) paintLutPoint(ev);
        });
        pencilCurveCanvas.addEventListener('pointerup', () => {
            if (!drawingCurve) return;
            drawingCurve = false;
            snapshotStudioHistory(studio, 'Courbe tonale dessinée au crayon');
        });
    }

    // Calques de Texte
    document.getElementById('ps-text-content-input')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.text = e.target.value;
        lyr.name = `${e.target.value.slice(0, 22) || 'Texte'}`;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-size-input')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.fontSize = Math.max(10, Number(e.target.value) || 48);
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-color-input')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.color = e.target.value;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-curve-select')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.curvedPath = e.target.value || 'none';
        snapshotStudioHistory(studio, `Texte sur tracé : ${lyr.textData.curvedPath}`);
        onShowToast(`Typographie sur courbe activée : ${lyr.textData.curvedPath}`);
        onRenderApp();
    });
    document.getElementById('ps-load-fonts-btn')?.addEventListener('click', () => {
        if (onLoadSystemFonts) onLoadSystemFonts(studio);
    });
    document.getElementById('ps-text-font-select')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.fontFamily = e.target.value;
        snapshotStudioHistory(studio, `Police : ${e.target.value}`);
        onRenderApp();
    });
    document.getElementById('ps-text-var-wght')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.variableWeight = Number(e.target.value);
        lyr.textData.fontWeight = String(lyr.textData.variableWeight);
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-var-wght')?.addEventListener('change', () => {
        snapshotStudioHistory(studio, 'Graisse Variable Font (wght)');
        onRenderApp();
    });
    document.getElementById('ps-text-var-wdth')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.variableWidth = Number(e.target.value);
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-var-wdth')?.addEventListener('change', () => {
        snapshotStudioHistory(studio, 'Chasse Variable Font (wdth)');
        onRenderApp();
    });
    document.getElementById('ps-text-var-slnt')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.variableSlant = Number(e.target.value);
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-kerning-select')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.kerningMode = e.target.value || 'metric';
        snapshotStudioHistory(studio, `Crénage : ${lyr.textData.kerningMode}`);
        onShowToast(lyr.textData.kerningMode === 'optical'
            ? '✦ Crénage Optique activé (compensation géométrique des cavités AV, To, WA…)'
            : 'Crénage Métrique OpenType activé');
        onRenderApp();
    });
    document.getElementById('ps-text-tracking-input')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.letterSpacing = Number(e.target.value) || 0;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-leading-input')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.lineHeight = Math.max(0.6, Number(e.target.value) || 1.18);
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-para-input')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.paragraphSpacing = Math.max(0, Number(e.target.value) || 0);
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-ligatures-chk')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.ligatures = Boolean(e.target.checked);
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-warp-select')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.warpStyle = e.target.value || 'none';
        if (lyr.textData.warpStyle !== 'none' && !lyr.textData.warpBend) lyr.textData.warpBend = 38;
        snapshotStudioHistory(studio, `Warp Text : ${lyr.textData.warpStyle}`);
        onRenderApp();
    });
    document.getElementById('ps-text-warp-bend')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        lyr.textData.warpBend = Number(e.target.value);
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-text-warp-bend')?.addEventListener('change', () => {
        snapshotStudioHistory(studio, 'Courbure Warp Text');
        onRenderApp();
    });
    document.getElementById('ps-text-area-shape-select')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        const sh = e.target.value || '';
        lyr.textData.areaShape = sh || null;
        if (sh) {
            if (!lyr.textData.areaWidth) lyr.textData.areaWidth = Math.round(studio.width * 0.52);
            if (!lyr.textData.areaHeight) lyr.textData.areaHeight = Math.round(studio.height * 0.36);
            if ((lyr.textData.text || '').length < 18) {
                lyr.textData.text = `${lyr.textData.text || 'KAONA STUDIO'} — typographie éditoriale captive coulée dans la géométrie choisie.`;
            }
        }
        snapshotStudioHistory(studio, sh ? `Texte Captif (${sh})` : 'Texte libre');
        onRenderApp();
    });
    document.getElementById('ps-open-type-warp-modal-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.textData) return;
        if (onOpenTypeWarpAndOpenTypeModal) onOpenTypeWarpAndOpenTypeModal(lyr, studio);
    });

    // Calques de Motifs Procéduraux (Patn .PSD)
    document.getElementById('ps-pattern-type-select')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.patternData) return;
        const pType = e.target.value || 'film-dust';
        lyr.patternData.patternType = pType;
        const patMeta = PROCEDURAL_PATTERNS.find((p) => p.id === pType);
        if (patMeta) {
            lyr.name = patMeta.label;
            lyr.blendMode = patMeta.defaultBlend;
        }
        if (lyr.canvas) {
            const patRgba = generateProceduralPatternRgba(lyr.canvas.width, lyr.canvas.height, pType);
            lyr.canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(patRgba), lyr.canvas.width, lyr.canvas.height), 0, 0);
        }
        snapshotStudioHistory(studio, `Motif procédural : ${pType}`);
        onRenderApp();
    });

    // Calques de Forme (Rayon d'arrondi dynamique + Trait tirets/pointillés)
    document.getElementById('ps-shape-type-select')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.shapeData) return;
        lyr.shapeData.shapeType = e.target.value;
        snapshotStudioHistory(studio, 'Forme vectorielle');
        onRenderApp();
    });
    document.getElementById('ps-shape-corner-radius')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.shapeData) return;
        lyr.shapeData.cornerRadius = Math.max(0, Number(e.target.value) || 0);
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-shape-corner-radius')?.addEventListener('change', () => {
        snapshotStudioHistory(studio, 'Rayon d’arrondi de la forme');
        onRenderApp();
    });
    document.getElementById('ps-shape-stroke-dash')?.addEventListener('change', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.shapeData) return;
        lyr.shapeData.strokeDash = e.target.value || 'solid';
        snapshotStudioHistory(studio, 'Style de trait de la forme');
        onRenderApp();
    });
    document.getElementById('ps-shape-stroke-color')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.shapeData) return;
        lyr.shapeData.strokeColor = e.target.value;
        lyr.shapeData.fillColor = e.target.value;
        refreshLayerStudioViewport(studio);
    });
    document.getElementById('ps-shape-stroke-w')?.addEventListener('input', (e) => {
        const lyr = getActiveLayer();
        if (!lyr || !lyr.shapeData) return;
        lyr.shapeData.strokeWidth = Math.max(0, Number(e.target.value) || 0);
        refreshLayerStudioViewport(studio);
    });

    // Gestion de la Pile de Calques : Clic simple, Ctrl/⌘+Clic (multi-sélection), Shift+Clic (plage), Alt+Clic (Masque d'écrêtage ↳)
    document.querySelectorAll('[data-ps-select-layer]').forEach((row) => {
        // Glisser une rangée pour changer l'ordre des calques.
        row.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || e.target.closest('button, input, select')) return;
            startLayerRowReorderDrag(studio, row, e, onRenderApp);
        });
        row.addEventListener('click', (e) => {
            if (e.target.closest('[data-ps-toggle-vis]') || e.target.closest('[data-ps-move-layer]') || e.target.closest('[data-ps-delete-layer]')) return;
            if (studio.__suppressLayerRowClick) {
                studio.__suppressLayerRowClick = false;
                return;
            }
            const targetId = row.dataset.psSelectLayer;
            const clickedLyr = studio.layers.find((l) => l.id === targetId);
            // Ctrl/⌘+clic sur la vignette : sélectionne les pixels non transparents du calque.
            if ((e.ctrlKey || e.metaKey) && clickedLyr && e.target.closest('[data-ps-thumb-id]')) {
                if (selectLayerTransparency(studio, clickedLyr)) onRenderApp();
                return;
            }
            if (e.altKey && clickedLyr) {
                clickedLyr.clippingMask = !clickedLyr.clippingMask;
                studio.activeLayerId = targetId;
                studio.selectedLayerIds = [targetId];
                snapshotStudioHistory(studio, clickedLyr.clippingMask ? 'Activer masque d’écrêtage (Alt+Clic)' : 'Retirer masque d’écrêtage (Alt+Clic)');
                onShowToast(clickedLyr.clippingMask
                    ? `↳ « ${clickedLyr.name} » écrêté sur le calque inférieur (${clickedLyr.blendMode})`
                    : `Écrêtage désactivé sur « ${clickedLyr.name} »`);
                onRenderApp();
                return;
            }
            if (e.shiftKey && studio.activeLayerId) {
                const i0 = studio.layers.findIndex((l) => l.id === studio.activeLayerId);
                const i1 = studio.layers.findIndex((l) => l.id === targetId);
                if (i0 !== -1 && i1 !== -1) {
                    const lo = Math.min(i0, i1);
                    const hi = Math.max(i0, i1);
                    studio.selectedLayerIds = studio.layers.slice(lo, hi + 1).map((l) => l.id);
                    studio.activeLayerId = targetId;
                    onShowToast(`${studio.selectedLayerIds.length} calques sélectionnés (Shift+Clic)`);
                    onRenderApp();
                    return;
                }
            }
            if (e.ctrlKey || e.metaKey) {
                const curSet = new Set(Array.isArray(studio.selectedLayerIds) && studio.selectedLayerIds.length ? studio.selectedLayerIds : (studio.activeLayerId ? [studio.activeLayerId] : []));
                if (curSet.has(targetId) && curSet.size > 1) {
                    curSet.delete(targetId);
                    studio.selectedLayerIds = Array.from(curSet);
                    if (studio.activeLayerId === targetId) studio.activeLayerId = studio.selectedLayerIds[0];
                } else {
                    curSet.add(targetId);
                    studio.selectedLayerIds = Array.from(curSet);
                    studio.activeLayerId = targetId;
                }
                onRenderApp();
                return;
            }
            studio.activeLayerId = targetId;
            studio.selectedLayerIds = [targetId];
            onRenderApp();
        });
    });

    // Œil des calques : clic = afficher/masquer ; clic maintenu puis glisser sur
    // d'autres yeux = même état pour tous les calques survolés ; Alt+clic = n'afficher que ce calque.
    document.querySelectorAll('[data-ps-toggle-vis]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
        });
        btn.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            const lyr = studio.layers.find((l) => l.id === btn.dataset.psToggleVis);
            if (!lyr) return;
            if (e.altKey) {
                const others = studio.layers.filter((l) => l.id !== lyr.id);
                const isSolo = lyr.visible !== false && others.every((l) => l.visible === false);
                if (isSolo && studio.__soloVisibility) {
                    for (const l of studio.layers) l.visible = studio.__soloVisibility.get(l.id) ?? true;
                    studio.__soloVisibility = null;
                } else {
                    studio.__soloVisibility = new Map(studio.layers.map((l) => [l.id, l.visible !== false]));
                    for (const l of studio.layers) l.visible = l.id === lyr.id;
                }
                onRenderApp();
                return;
            }
            dragToggleLayerVisibility(studio, lyr, onRenderApp);
        });
    });

    document.querySelectorAll('[data-ps-move-layer]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const [id, dir] = (btn.dataset.psMoveLayer || '').split(':');
            const idx = studio.layers.findIndex((l) => l.id === id);
            if (idx === -1) return;
            const targetIdx = dir === 'up' ? idx + 1 : idx - 1;
            if (targetIdx < 0 || targetIdx >= studio.layers.length) return;
            const [moved] = studio.layers.splice(idx, 1);
            studio.layers.splice(targetIdx, 0, moved);
            snapshotStudioHistory(studio, 'Ordre des calques');
            onRenderApp();
        });
    });

    document.getElementById('ps-add-raster-btn')?.addEventListener('click', () => {
        const lyr = createStudioLayer({
            name: `Calque ${studio.layers.length + 1}`,
            kind: 'raster',
            width: studio.width,
            height: studio.height,
        });
        studio.layers.push(lyr);
        studio.activeLayerId = lyr.id;
        snapshotStudioHistory(studio, `Nouveau calque « ${lyr.name} »`);
        onRenderApp();
    });

    document.getElementById('ps-add-adj-btn')?.addEventListener('click', () => {
        const lyr = createStudioLayer({
            name: 'Courbe & Contraste',
            kind: 'adjustment',
            width: studio.width,
            height: studio.height,
        });
        studio.layers.push(lyr);
        studio.activeLayerId = lyr.id;
        snapshotStudioHistory(studio, 'Nouveau calque de réglage');
        onRenderApp();
    });

    document.getElementById('ps-add-pattern-btn')?.addEventListener('click', () => {
        studio._patternCycleIdx = ((studio._patternCycleIdx || 0) + 1) % PROCEDURAL_PATTERNS.length;
        const pat = PROCEDURAL_PATTERNS[studio._patternCycleIdx];
        const lyr = createStudioLayer({
            name: pat.label,
            kind: 'pattern',
            width: studio.width,
            height: studio.height,
            blendMode: pat.defaultBlend,
            opacity: 0.65,
            patternData: { patternType: pat.id },
        });
        studio.layers.push(lyr);
        studio.activeLayerId = lyr.id;
        snapshotStudioHistory(studio, `Nouveau calque de Motif « ${pat.label} »`);
        onShowToast(`Calque de Motif Procédural « ${pat.label} » ajouté (Patn .PSD)`);
        onRenderApp();
    });

    document.getElementById('ps-add-text-btn')?.addEventListener('click', () => {
        const lyr = createStudioLayer({
            name: 'KAONA STUDIO',
            kind: 'text',
            width: studio.width,
            height: studio.height,
            x: Math.round(studio.width * 0.5),
            y: Math.round(studio.height * 0.5),
            dropShadow: true,
        });
        studio.layers.push(lyr);
        studio.activeLayerId = lyr.id;
        studio.activeTool = 'move';
        snapshotStudioHistory(studio, 'Nouveau calque de texte');
        onRenderApp();
    });

    document.getElementById('ps-add-shape-btn')?.addEventListener('click', () => {
        const lyr = createStudioLayer({
            name: 'Filet Galerie Fine-Art',
            kind: 'shape',
            width: studio.width,
            height: studio.height,
            shapeData: {
                shapeType: 'gallery-frame',
                fillColor: studio.fgColor,
                fillOpacity: 0,
                strokeColor: studio.fgColor,
                strokeWidth: 4,
                rectW: Math.round(studio.width * 0.5),
                rectH: Math.round(studio.height * 0.5),
            },
        });
        studio.layers.push(lyr);
        studio.activeLayerId = lyr.id;
        snapshotStudioHistory(studio, 'Nouveau calque de forme');
        onRenderApp();
    });

    document.getElementById('ps-add-mask-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        if (!lyr.maskCanvas) {
            const mc = makeOffscreenCanvas(studio.width, studio.height);
            const mCtx = mc.getContext('2d');
            if (studio.selectionMask) {
                const mImg = mCtx.createImageData(studio.width, studio.height);
                for (let i = 0; i < studio.width * studio.height; i++) {
                    const v = studio.selectionMask[i];
                    mImg.data[i * 4] = v;
                    mImg.data[i * 4 + 1] = v;
                    mImg.data[i * 4 + 2] = v;
                    mImg.data[i * 4 + 3] = 255;
                }
                mCtx.putImageData(mImg, 0, 0);
                studio.selectionMask = null;
                studio.selectionBounds = null;
            } else {
                mCtx.fillStyle = '#ffffff';
                mCtx.fillRect(0, 0, studio.width, studio.height);
            }
            lyr.maskCanvas = mc;
            lyr.editingMask = true;
            snapshotStudioHistory(studio, 'Ajout masque de fusion');
            onShowToast('Masque de fusion ajouté — peins en noir/blanc avec le Pinceau (B) ou la Gomme (E)');
            onRenderApp();
        }
    });

    document.getElementById('ps-dup-layer-btn')?.addEventListener('click', () => {
        const lyr = getActiveLayer();
        if (!lyr) return;
        let clonedCanvas = null;
        if (lyr.canvas) {
            clonedCanvas = makeOffscreenCanvas(lyr.canvas.width, lyr.canvas.height);
            clonedCanvas.getContext('2d').drawImage(lyr.canvas, 0, 0);
        }
        const dup = {
            ...lyr,
            id: 'lyr-dup-' + Date.now(),
            name: `${lyr.name} (copie)`,
            canvas: clonedCanvas,
            adjustment: lyr.adjustment ? { ...lyr.adjustment } : null,
            textData: lyr.textData ? { ...lyr.textData } : null,
            shapeData: lyr.shapeData ? { ...lyr.shapeData } : null,
        };
        studio.layers.push(dup);
        studio.activeLayerId = dup.id;
        snapshotStudioHistory(studio, `Dupliquer « ${lyr.name} »`);
        onRenderApp();
    });

    document.getElementById('ps-del-layer-btn')?.addEventListener('click', () => {
        if (studio.layers.length <= 1) {
            onShowToast('Le document doit conserver au moins un calque.');
            return;
        }
        const active = getActiveLayer();
        if (!active) return;
        studio.layers = studio.layers.filter((l) => l.id !== active.id);
        studio.activeLayerId = studio.layers[studio.layers.length - 1]?.id || null;
        snapshotStudioHistory(studio, `Supprimer « ${active.name} »`);
        onRenderApp();
    });

    // Corbeille de chaque rangée de calque (s15·m2 dissolution + s6·a8 compte à rebours Undo).
    document.querySelectorAll('[data-ps-delete-layer]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (studio.layers.length <= 1) return;
            const target = studio.layers.find((l) => l.id === btn.dataset.psDeleteLayer);
            if (!target) return;
            const row = btn.closest('.ps-layer-row');
            animateLayerRowDelete(row, () => {
                studio.layers = studio.layers.filter((l) => l.id !== target.id);
                if (studio.activeLayerId === target.id) studio.activeLayerId = studio.layers[studio.layers.length - 1]?.id || null;
                studio.selectedLayerIds = (studio.selectedLayerIds || []).filter((id) => id !== target.id);
                snapshotStudioHistory(studio, `Supprimer « ${target.name} »`);
                onRenderApp();
                showUndoCountdown({
                    message: `${t('layer.deleted')} : ${target.name}`,
                    undoLabel: t('undo.action'),
                    onUndo: () => {
                        const lbl = undoStudioHistory(studio);
                        if (lbl) onShowToast(`Atelier : retour à « ${lbl} »`);
                        onRenderApp();
                    },
                });
            });
        });
    });

    paintLayerThumbnails(studio);

    // Interactions directes à la souris / stylet sur le canevas de l'Atelier
    const ovCanvas = document.getElementById('ps-overlay-canvas');
    if (ovCanvas) {
        ovCanvas.addEventListener('pointerdown', () => {
            studio.__interacting = true;
            setCanvasPainting(true);
        }, true);
        if (!studio.__interactEndBound) {
            studio.__interactEndBound = true;
            const endInteract = () => {
                if (!studio.__interacting) return;
                studio.__interacting = false;
                setCanvasPainting(false);
                // Le contenu du calque a pu changer pendant le geste : nouvelle révision.
                const act = studio.layers.find((l) => l.id === studio.activeLayerId);
                if (act) act._pixelRev = (act._pixelRev || 1) + 1;
            };
            window.addEventListener('pointerup', endInteract, true);
            window.addEventListener('pointercancel', endInteract, true);
        }
        let dragging = false;
        let startDoc = null;
        let lastDoc = null;
        let origLayerPos = null;
        let transformDragHandle = null;
        let transformStartBox = null;

        const eventToDocCoords = (ev) => {
            const rect = ovCanvas.getBoundingClientRect();
            const scaleX = studio.width / Math.max(1, rect.width);
            const scaleY = studio.height / Math.max(1, rect.height);
            return {
                x: (ev.clientX - rect.left) * scaleX,
                y: (ev.clientY - rect.top) * scaleY,
            };
        };

        const hitTestFreeTransformHandle = (pt) => {
            const ft = studio.freeTransform;
            if (!ft?.box) return null;
            const b = ft.box;
            const rect = ovCanvas.getBoundingClientRect();
            const dispScale = Math.max(0.1, rect.width / Math.max(1, studio.width));
            const tolDoc = 11 / dispScale;
            const corners = (b.corners && b.corners.length === 4) ? b.corners : [
                { x: b.x, y: b.y },
                { x: b.x + b.width, y: b.y },
                { x: b.x + b.width, y: b.y + b.height },
                { x: b.x, y: b.y + b.height },
            ];
            const pivX = b.pivotX ?? (b.x + b.width * 0.5);
            const pivY = b.pivotY ?? (b.y + b.height * 0.5);
            // Le cadre est dessiné tourné autour du pivot : on ramène le pointeur dans son repère.
            if (b.rotation && !b.perspectiveActive) {
                const a = (-b.rotation * Math.PI) / 180;
                const dx = pt.x - pivX;
                const dy = pt.y - pivY;
                pt = { x: pivX + dx * Math.cos(a) - dy * Math.sin(a), y: pivY + dx * Math.sin(a) + dy * Math.cos(a) };
            }
            if (Math.hypot(pt.x - pivX, pt.y - pivY) <= tolDoc * 0.85) return 'pivot';
            const topMid = { x: (corners[0].x + corners[1].x) * 0.5, y: (corners[0].y + corners[1].y) * 0.5 - 22 / dispScale };
            if (Math.hypot(pt.x - topMid.x, pt.y - topMid.y) <= tolDoc * 1.15) return 'rotate';
            const namedPts = [
                ['nw', corners[0]],
                ['ne', corners[1]],
                ['se', corners[2]],
                ['sw', corners[3]],
                ['n', { x: (corners[0].x + corners[1].x) * 0.5, y: (corners[0].y + corners[1].y) * 0.5 }],
                ['e', { x: (corners[1].x + corners[2].x) * 0.5, y: (corners[1].y + corners[2].y) * 0.5 }],
                ['s', { x: (corners[2].x + corners[3].x) * 0.5, y: (corners[2].y + corners[3].y) * 0.5 }],
                ['w', { x: (corners[3].x + corners[0].x) * 0.5, y: (corners[3].y + corners[0].y) * 0.5 }],
            ];
            for (const [id, hp] of namedPts) {
                if (Math.hypot(pt.x - hp.x, pt.y - hp.y) <= tolDoc) return id;
            }
            if (pt.x >= b.x && pt.x <= b.x + b.width && pt.y >= b.y && pt.y <= b.y + b.height) return 'move';
            return 'rotate';
        };

        // Curseurs de Ctrl+T : flèche double orientée selon la poignée et l'angle du
        // cadre, flèche courbe hors du cadre (rotation), croix sur le pivot. Shift change l'aspect
        // des poignées d'angle : un petit cadre lié signale que les proportions sont gardées.
        let tfHoverPt = null;
        let tfShift = false;
        const updateTransformCursor = (pt = tfHoverPt, shift = tfShift) => {
            tfHoverPt = pt;
            tfShift = shift;
            const ft = studio.freeTransform;
            if (!ft?.box || !pt) {
                ovCanvas.style.removeProperty('cursor');
                return;
            }
            const handle = dragging && transformDragHandle ? transformDragHandle : hitTestFreeTransformHandle(pt);
            const b = ft.box;
            const pivX = b.pivotX ?? (b.x + b.width * 0.5);
            const pivY = b.pivotY ?? (b.y + b.height * 0.5);
            const proportional = isLegacyFreeTransformEnabled() ? shift : !shift;
            const css = freeTransformCursorCss(handle, {
                rotation: b.perspectiveActive ? 0 : (Number(b.rotation) || 0),
                pointerAngle: (Math.atan2(pt.y - pivY, pt.x - pivX) * 180) / Math.PI,
                proportional,
            });
            if (css) ovCanvas.style.setProperty('cursor', css, 'important');
            else ovCanvas.style.removeProperty('cursor');
        };
        __transformCursorHook = (shift) => updateTransformCursor(tfHoverPt, shift);
        ovCanvas.addEventListener('pointermove', (ev) => {
            if (!studio.freeTransform) {
                if (tfHoverPt) {
                    tfHoverPt = null;
                    ovCanvas.style.removeProperty('cursor');
                }
                return;
            }
            updateTransformCursor(eventToDocCoords(ev), ev.shiftKey);
        });
        ovCanvas.addEventListener('pointerleave', () => {
            if (!dragging) tfHoverPt = null;
        });

        // Double-clic sur le canevas : édite directement le calque de texte sous le pointeur (ou valide/lance Ctrl+T) !
        ovCanvas.addEventListener('dblclick', (ev) => {
            const pt = eventToDocCoords(ev);
            if (studio.freeTransform) {
                commitStudioFreeTransform(studio);
                onShowToast('✓ Transformation Libre validée');
                onRenderApp();
                return;
            }
            for (let i = studio.layers.length - 1; i >= 0; i--) {
                const candidate = studio.layers[i];
                if (!candidate || candidate.visible === false || candidate.kind !== 'text' || !candidate.textData) continue;
                const tx = candidate.x ?? studio.width * 0.5;
                const ty = candidate.y ?? studio.height * 0.5;
                const fs = Math.max(18, (Number(candidate.textData.fontSize) || 56) * (candidate.scale || 1));
                const halfW = Math.max(90, String(candidate.textData.text || '').length * fs * 0.42);
                const halfH = Math.max(36, String(candidate.textData.text || '').split('\n').length * fs * 0.8);
                if (Math.abs(pt.x - tx) <= halfW && Math.abs(pt.y - ty) <= halfH) {
                    studio.activeLayerId = candidate.id;
                    studio.editingTextLayerId = candidate.id;
                    onShowToast(`✎ Édition directe sur le canevas : « ${candidate.name} » (Ctrl+Entrée pour valider, Alt+←/→ approche)`);
                    refreshLayerStudioViewport(studio);
                    return;
                }
            }
            const cur = getActiveLayer();
            if (cur && cur.kind === 'text') {
                studio.editingTextLayerId = cur.id;
                refreshLayerStudioViewport(studio);
            }
        });

        let brushResizeState = null;
        let cornerRadiusDrag = null;
        let perspCornerIdx = -1;
        let multiMoveStarts = null;
        let startViewRotDeg = 0;

        ovCanvas.addEventListener('contextmenu', (ev) => {
            if (ev.ctrlKey || ev.altKey || brushResizeState) {
                ev.preventDefault();
            }
        });

        ovCanvas.addEventListener('pointerdown', (ev) => {
            const pt = eventToDocCoords(ev);
            studio.cursorDoc = pt;

            // v2.1 : Geste classique d'édition `Ctrl+Alt + Clic-droit glissé` (Win/Ubuntu) & `Ctrl+Option + Glisser` (macOS) !
            if (isBrushLiveResizeGesture(ev)) {
                ev.preventDefault();
                dragging = true;
                ovCanvas.setPointerCapture?.(ev.pointerId);
                brushResizeState = {
                    startClientX: ev.clientX,
                    startClientY: ev.clientY,
                    startSize: studio.brushSize || 36,
                    startHardness: studio.brushHardness ?? 65,
                    anchorDoc: pt,
                };
                studio.brushLiveResizeHud = {
                    x: pt.x,
                    y: pt.y,
                    diameter: studio.brushSize || 36,
                    hardness: studio.brushHardness ?? 65,
                };
                refreshLayerStudioViewport(studio);
                return;
            }

            if (ev.button !== 0) return; // Laisser le clic droit simple sans peindre
            const lyr = getActiveLayer();
            if (!lyr) return;

            // v2.1 : Si une des 3 Pipettes Niveaux (Noir / Gris / Blanc) est armée, étalonner immédiatement !
            if (studio.levelsEyedropperTarget && lyr.kind === 'adjustment' && lyr.adjustment) {
                const comp = document.getElementById('ps-composite-canvas');
                if (comp) {
                    const rgba = readStudioCompositeRgba(studio, comp);
                    const sampled = sampleEyedropperAverageRgba(rgba, studio.width, studio.height, pt.x, pt.y, studio.eyedropperSampleSize || 3);
                    const solved = solveLevelsWhiteBlackGrayPoints(
                        lyr.adjustment,
                        studio.levelsEyedropperTarget,
                        [sampled.r, sampled.g, sampled.b],
                    );
                    Object.assign(lyr.adjustment, solved);
                    const targetName = studio.levelsEyedropperTarget;
                    studio.levelsEyedropperTarget = null;
                    snapshotStudioHistory(studio, `Pipette Niveaux (${targetName})`);
                    onShowToast(`💧 Point ${targetName.toUpperCase()} étalonné sur ${sampled.hex}`);
                    onRenderApp();
                }
                return;
            }

            // v2.1 : Poignées interactives de Rayon d'Arrondi sur les formes Rectangles Arrondis
            if (lyr.kind === 'shape' && lyr.shapeData && (lyr.shapeData.shapeType === 'rounded-rect' || !lyr.shapeData.shapeType) && !studio.freeTransform) {
                const sd = lyr.shapeData;
                const sw = sd.rectW || Math.round(studio.width * 0.4);
                const sh = sd.rectH || Math.round(studio.height * 0.4);
                const sx = lyr.x ?? Math.round((studio.width - sw) / 2);
                const sy = lyr.y ?? Math.round((studio.height - sh) / 2);
                const maxRad = Math.max(0, Math.floor(Math.min(sw, sh) * 0.5));
                const rad = Math.max(8, Math.min(maxRad, Number(sd.cornerRadius ?? 20)));
                const inset = Math.max(10, Math.min(Math.min(sw, sh) * 0.42, rad + 10));
                const cPts = [
                    { x: sx + inset, y: sy + inset, ox: sx, oy: sy },
                    { x: sx + sw - inset, y: sy + inset, ox: sx + sw, oy: sy },
                    { x: sx + sw - inset, y: sy + sh - inset, ox: sx + sw, oy: sy + sh },
                    { x: sx + inset, y: sy + sh - inset, ox: sx, oy: sy + sh },
                ];
                const rect = ovCanvas.getBoundingClientRect();
                const dispScale = Math.max(0.1, rect.width / Math.max(1, studio.width));
                for (const cp of cPts) {
                    if (Math.hypot(pt.x - cp.x, pt.y - cp.y) <= 12 / dispScale) {
                        dragging = true;
                        ovCanvas.setPointerCapture?.(ev.pointerId);
                        cornerRadiusDrag = { ox: cp.ox, oy: cp.oy, maxRad };
                        return;
                    }
                }
            }

            if (studio.freeTransform?.box) {
                transformDragHandle = hitTestFreeTransformHandle(pt);
                if (transformDragHandle) {
                    dragging = true;
                    ovCanvas.setPointerCapture?.(ev.pointerId);
                    startDoc = pt;
                    lastDoc = pt;
                    transformStartBox = {
                        ...studio.freeTransform.box,
                        corners: studio.freeTransform.box.corners?.map((c) => ({ ...c })),
                        startPointerX: pt.x,
                        startPointerY: pt.y,
                    };
                    return;
                }
            }

            // v2.1 : Pipette Pro (moyenne 1×1 / 3×3 / 5×5 / 11×11 + Anneau de Comparaison + 4 Cibles Shift+Clic)
            if (studio.activeTool === 'eyedropper') {
                const comp = document.getElementById('ps-composite-canvas');
                if (comp) {
                    const rgba = readStudioCompositeRgba(studio, comp);
                    const sampled = sampleEyedropperAverageRgba(rgba, studio.width, studio.height, pt.x, pt.y, studio.eyedropperSampleSize || 3);
                    if (ev.shiftKey) {
                        if (!Array.isArray(studio.colorSamplers)) studio.colorSamplers = [];
                        if (studio.colorSamplers.length >= 4) studio.colorSamplers.shift();
                        studio.colorSamplers.push({ x: Math.round(pt.x), y: Math.round(pt.y), hex: sampled.hex, r: sampled.r, g: sampled.g, b: sampled.b });
                        onShowToast(`🎯 Cible fixe #${studio.colorSamplers.length} posée : ${sampled.hex}`);
                        onRenderApp();
                        return;
                    }
                    studio.eyedropperCompareColor = studio.fgColor || '#000000';
                    studio.fgColor = sampled.hex;
                    dragging = true;
                    ovCanvas.setPointerCapture?.(ev.pointerId);
                    refreshLayerStudioViewport(studio);
                }
                return;
            }

            if (studio.activeTool === 'note') {
                if (!Array.isArray(studio.notes)) studio.notes = [];
                studio.notes.push({
                    id: `note-${Date.now()}`,
                    x: Math.round(pt.x),
                    y: Math.round(pt.y),
                    text: `Note #${studio.notes.length + 1}`,
                });
                onShowToast(`📝 Note d'annotation #${studio.notes.length} épinglée en (${Math.round(pt.x)}, ${Math.round(pt.y)})`);
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'magic-eraser' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const erased = applyMagicEraserFlood(
                    imgData.data,
                    lyr.canvas.width,
                    lyr.canvas.height,
                    pt.x - (lyr.x || 0),
                    pt.y - (lyr.y || 0),
                    studio.wandTolerance || 28,
                    true,
                );
                ctx.putImageData(imgData, 0, 0);
                snapshotStudioHistory(studio, 'Gomme Magique (transparence connexe)');
                onShowToast(`✨ Gomme Magique : ${erased.toLocaleString('fr-FR')} px rendus transparents`);
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'wand') {
                const comp = document.getElementById('ps-composite-canvas');
                if (comp) {
                    const rgba = readStudioCompositeRgba(studio, comp);
                    if (ev.altKey) {
                        const mask = segmentObjectAtPointOrPrompt(rgba, studio.width, studio.height, {
                            clickX: pt.x,
                            clickY: pt.y,
                            tolerance: Math.max(0.06, (studio.wandTolerance || 26) / 140),
                        });
                        let pxCount = 0;
                        for (let i = 0; i < mask.length; i++) if (mask[i] >= 128) pxCount++;
                        studio.selectionMask = mask;
                        studio.selectionBounds = null;
                        onShowToast(`🧠 Objet segmenté en espace Oklab (${pxCount.toLocaleString('fr-FR')} px)`);
                    } else {
                        studio.selectionMask = computeMagicWandMask(rgba, studio.width, studio.height, pt.x, pt.y, studio.wandTolerance);
                        studio.selectionBounds = null;
                        onShowToast('Zone connexe sélectionnée (Alt+Clic = Segmentation Objet Oklab · « ✂️ Sélectionner et Masquer… » pour affiner)');
                    }
                    onRenderApp();
                }
                return;
            }

            if (studio.activeTool === 'ruler' && ev.altKey) {
                if (!Array.isArray(studio.countPins)) studio.countPins = [];
                studio.countPins.push({ x: Math.round(pt.x), y: Math.round(pt.y) });
                onShowToast(`🔢 Repère #${studio.countPins.length} posé en (${Math.round(pt.x)}, ${Math.round(pt.y)})`);
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'bucket' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const filled = applyBucketFill(
                    imgData.data,
                    lyr.canvas.width,
                    lyr.canvas.height,
                    pt.x - (lyr.x || 0),
                    pt.y - (lyr.y || 0),
                    studio.fgColor,
                    studio.wandTolerance,
                    (studio.brushOpacity || 100) / 100,
                );
                ctx.putImageData(imgData, 0, 0);
                snapshotStudioHistory(studio, 'Pot de peinture (Remplissage connexe)');
                onShowToast(`Zone remplie (${filled.toLocaleString('fr-FR')} px) avec ${studio.fgColor.toUpperCase()}`);
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'text') {
                const textLyr = createStudioLayer({
                    name: 'Nouveau texte',
                    kind: 'text',
                    width: studio.width,
                    height: studio.height,
                    x: Math.round(pt.x),
                    y: Math.round(pt.y),
                    textData: {
                        text: 'KAONA STUDIO',
                        fontFamily: 'Kaona Inter, Inter, sans-serif',
                        fontSize: 64,
                        fontWeight: '700',
                        letterSpacing: 3,
                        color: studio.fgColor,
                        align: 'center',
                    },
                    dropShadow: true,
                });
                studio.layers.push(textLyr);
                studio.activeLayerId = textLyr.id;
                studio.editingTextLayerId = textLyr.id;
                studio.activeTool = 'move';
                snapshotStudioHistory(studio, 'Pose d’un calque de texte');
                onRenderApp();
                return;
            }

            if ((studio.activeTool === 'heal' || studio.activeTool === 'clone') && ev.altKey) {
                studio.cloneSource = { x: pt.x, y: pt.y };
                studio.cloneOffset = null;
                onShowToast(`Source du tampon définie en (${Math.round(pt.x)}, ${Math.round(pt.y)})`);
                refreshLayerStudioViewport(studio);
                return;
            }

            dragging = true;
            ovCanvas.setPointerCapture?.(ev.pointerId);
            startDoc = pt;
            lastDoc = pt;
            studio.stabilizerAnchor = { brushX: pt.x, brushY: pt.y };
            origLayerPos = { x: lyr.x || 0, y: lyr.y || 0 };
            startViewRotDeg = studio.viewRotationDeg || 0;

            // Préparer le déplacement synchronisé (sélection multiple Ctrl/Shift + calques liés 🔗)
            if (studio.activeTool === 'move') {
                const selSet = new Set(Array.isArray(studio.selectedLayerIds) && studio.selectedLayerIds.length ? studio.selectedLayerIds : [lyr.id]);
                selSet.add(lyr.id);
                if (lyr.linked || lyr.linkGroupId) {
                    for (const other of studio.layers) {
                        if ((lyr.linked && other.linked) || (lyr.linkGroupId && other.linkGroupId === lyr.linkGroupId)) {
                            selSet.add(other.id);
                        }
                    }
                }
                multiMoveStarts = new Map();
                for (const other of studio.layers) {
                    if (selSet.has(other.id)) {
                        multiMoveStarts.set(other.id, { x: other.x || 0, y: other.y || 0 });
                    }
                }
            }

            if (studio.activeTool === 'perspective-crop') {
                if (!Array.isArray(studio.perspectiveCropCorners) || studio.perspectiveCropCorners.length !== 4) {
                    const px = Math.round(studio.width * 0.08), py = Math.round(studio.height * 0.08);
                    studio.perspectiveCropCorners = [
                        { x: px, y: py },
                        { x: studio.width - px, y: py },
                        { x: studio.width - px, y: studio.height - py },
                        { x: px, y: studio.height - py },
                    ];
                }
                perspCornerIdx = 0;
                let bestD = Infinity;
                studio.perspectiveCropCorners.forEach((cp, idx) => {
                    const d = Math.hypot(pt.x - cp.x, pt.y - cp.y);
                    if (d < bestD) { bestD = d; perspCornerIdx = idx; }
                });
                return;
            }

            if (studio.activeTool === 'pencil' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const [cr, cg, cb] = hexToRgba(studio.fgColor, 1);
                stampAliasedPencil1px(imgData.data, lyr.canvas.width, lyr.canvas.height, pt.x - (lyr.x || 0), pt.y - (lyr.y || 0), [cr, cg, cb, 255], studio.pencilSize || 1);
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
                return;
            }
            if (studio.activeTool === 'sponge' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                applySpongeBrushDab(imgData.data, lyr.canvas.width, lyr.canvas.height, pt.x - (lyr.x || 0), pt.y - (lyr.y || 0), studio.brushSize / 2, studio.spongeMode || 'saturate', (studio.brushOpacity || 50) / 100);
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
                return;
            }
            if (studio.activeTool === 'art-history-brush' && lyr.canvas) {
                const srcRgba = getHistorySourceCompositeRgba(studio);
                if (srcRgba && lyr.canvas.width === studio.width && lyr.canvas.height === studio.height) {
                    const ctx = lyr.canvas.getContext('2d');
                    const painted = applyArtHistoryStrokesRgba(srcRgba, studio.width, studio.height, { strokeLength: Math.max(8, Math.round(studio.brushSize * 0.45)), radius: Math.max(2, Math.round(studio.brushSize * 0.14)), style: 'tight-curl' });
                    const cur = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                    applyHistoryBrushDab(cur.data, painted, lyr.canvas.width, lyr.canvas.height, pt.x - (lyr.x || 0), pt.y - (lyr.y || 0), studio.brushSize / 2, 45, 0.85);
                    ctx.putImageData(cur, 0, 0);
                    refreshLayerStudioViewport(studio);
                }
                return;
            }

            if (studio.activeTool === 'magnetic-lasso') {
                dragging = false;
                if (!Array.isArray(studio.magneticAnchors)) studio.magneticAnchors = [];
                const first = studio.magneticAnchors[0];
                if (studio.magneticAnchors.length >= 3 && first && Math.hypot(pt.x - first.x, pt.y - first.y) <= 16) {
                    const comp = document.getElementById('ps-composite-canvas');
                    const rgba = comp ? readStudioCompositeRgba(studio, comp) : null;
                    const closedAnchors = [...studio.magneticAnchors, first];
                    const fullPath = rgba
                        ? computeMagneticLassoPath(rgba, studio.width, studio.height, closedAnchors)
                        : closedAnchors;
                    studio.selectionMask = rasterizePolygonLassoMask(fullPath, studio.width, studio.height);
                    studio.magneticAnchors = [];
                    studio.magneticPathPreview = [];
                    studio.selectionBounds = null;
                    onShowToast('🧲 Lasso Magnétique Live-Wire fermé sur les contours Sobel !');
                    onRenderApp();
                    return;
                }
                studio.magneticAnchors.push({ x: Math.round(pt.x), y: Math.round(pt.y) });
                const comp = document.getElementById('ps-composite-canvas');
                if (comp && studio.magneticAnchors.length >= 2) {
                    const rgba = readStudioCompositeRgba(studio, comp);
                    studio.magneticPathPreview = computeMagneticLassoPath(rgba, studio.width, studio.height, studio.magneticAnchors);
                }
                refreshLayerStudioViewport(studio);
                return;
            }

            if (studio.activeTool === 'bg-eraser' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const out = ev.altKey
                    ? applyColorReplacementDab(imgData.data, lyr.canvas.width, lyr.canvas.height, {
                        centerX: pt.x - (lyr.x || 0),
                        centerY: pt.y - (lyr.y || 0),
                        radius: studio.brushSize / 2,
                        targetRgb: hexToRgba(studio.fgColor, 1).slice(0, 3),
                        tolerance: studio.wandTolerance || 32,
                    })
                    : applyBackgroundEraserDab(imgData.data, lyr.canvas.width, lyr.canvas.height, {
                        centerX: pt.x - (lyr.x || 0),
                        centerY: pt.y - (lyr.y || 0),
                        radius: studio.brushSize / 2,
                        tolerance: studio.wandTolerance || 28,
                    });
                imgData.data.set(out);
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
                return;
            }

            if (studio.activeTool === 'pattern-stamp' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const impPat = (studio.importedPatterns || [])[0];
                const patW = impPat?.width || 32;
                const patH = impPat?.height || 32;
                const patRgba = impPat?.rgba || generateProceduralPatternRgba(patW, patH, 'canvas-weave');
                const out = applyPatternStampDab(imgData.data, lyr.canvas.width, lyr.canvas.height, {
                    centerX: pt.x - (lyr.x || 0),
                    centerY: pt.y - (lyr.y || 0),
                    radius: studio.brushSize / 2,
                    patternRgba: patRgba,
                    patternWidth: patW,
                    patternHeight: patH,
                    opacity: (studio.brushOpacity || 90) / 100,
                });
                imgData.data.set(out);
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
                return;
            }

            if (studio.activeTool === 'lasso') {
                studio.lassoPoints = [{ x: pt.x, y: pt.y }];
                studio.selectionBounds = null;
                refreshLayerStudioViewport(studio);
                return;
            }

            if (studio.activeTool === 'pen') {
                dragging = false;
                if (!Array.isArray(studio.penPoints)) studio.penPoints = [];
                studio.penPoints.push({ x: Math.round(pt.x), y: Math.round(pt.y) });
                onRenderApp();
                return;
            }

            if ((studio.activeTool === 'brush' || studio.activeTool === 'eraser') && (lyr.canvas || lyr.maskCanvas || (studio.quickMaskMode && studio.selectionMask))) {
                const dyn = computeStylusBrushDynamics(ev, studio.brushSize, studio.brushOpacity, studio.brushDynamics || {});
                const effSize = dyn.size;
                const effOpacity = dyn.opacity / 100;
                const customBr = getActiveCustomBrush();

                if (studio.quickMaskMode && studio.selectionMask) {
                    const rad = Math.max(1.5, effSize * 0.5);
                    const rInt = Math.ceil(rad);
                    const val = studio.activeTool === 'eraser' ? 0 : 255;
                    const cx = Math.round(pt.x), cy = Math.round(pt.y);
                    for (let dy = -rInt; dy <= rInt; dy++) {
                        const yy = cy + dy;
                        if (yy < 0 || yy >= studio.height) continue;
                        for (let dx = -rInt; dx <= rInt; dx++) {
                            if (dx * dx + dy * dy > rad * rad) continue;
                            const xx = cx + dx;
                            if (xx < 0 || xx >= studio.width) continue;
                            studio.selectionMask[yy * studio.width + xx] = val;
                        }
                    }
                    refreshLayerStudioViewport(studio);
                } else {
                    const targetCanvas = (lyr.editingMask && lyr.maskCanvas) ? lyr.maskCanvas : lyr.canvas;
                    if (targetCanvas) {
                        const ctx = targetCanvas.getContext('2d');
                        const symPts = computeSymmetryStrokePoints(pt.x + dyn.scatterOffsetX, pt.y + dyn.scatterOffsetY, studio.width, studio.height, studio.symmetryMode);
                        for (const sp of symPts) {
                            if (lyr.editingMask && lyr.maskCanvas) {
                                const maskCol = studio.activeTool === 'eraser' ? '#000000' : '#ffffff';
                                paintSmoothBrushDab(ctx, sp.x, sp.y, effSize / 2, studio.brushHardness, maskCol, effOpacity, false);
                            } else if (customBr) {
                                paintCustomBrushTipDab(ctx, sp.x - (lyr.x || 0), sp.y - (lyr.y || 0), effSize, customBr, studio.fgColor, effOpacity, studio.activeTool === 'eraser', dyn.angleDeg);
                            } else {
                                paintSmoothBrushDab(ctx, sp.x - (lyr.x || 0), sp.y - (lyr.y || 0), effSize / 2, studio.brushHardness, studio.fgColor, effOpacity, studio.activeTool === 'eraser');
                            }
                        }
                        refreshLayerStudioViewport(studio);
                    }
                }
            } else if (studio.activeTool === 'mixer-brush' && lyr.canvas) {
                studio.mixerPickup = null;
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const fgRgba = hexToRgba(studio.fgColor, 1);
                const symPts = computeSymmetryStrokePoints(pt.x, pt.y, studio.width, studio.height, studio.symmetryMode);
                for (const sp of symPts) {
                    studio.mixerPickup = applyMixerBrushDab(
                        imgData.data,
                        lyr.canvas.width,
                        lyr.canvas.height,
                        sp.x - (lyr.x || 0),
                        sp.y - (lyr.y || 0),
                        studio.brushSize / 2,
                        fgRgba,
                        studio.mixerPickup,
                        (studio.mixerWetness ?? 55) / 100,
                    );
                }
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'heal' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                applySpotHealDab(imgData.data, lyr.canvas.width, lyr.canvas.height, pt.x - (lyr.x || 0), pt.y - (lyr.y || 0), studio.brushSize / 2);
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'clone' && lyr.canvas) {
                if (!studio.cloneSource) {
                    studio.cloneSource = {
                        x: Math.max(0, pt.x - studio.brushSize * 1.6),
                        y: Math.max(0, pt.y - studio.brushSize * 0.8),
                    };
                }
                studio.cloneOffset = {
                    dx: studio.cloneSource.x - pt.x,
                    dy: studio.cloneSource.y - pt.y,
                };
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                applyCloneStampDab(
                    imgData.data,
                    lyr.canvas.width,
                    lyr.canvas.height,
                    (pt.x + studio.cloneOffset.dx) - (lyr.x || 0),
                    (pt.y + studio.cloneOffset.dy) - (lyr.y || 0),
                    pt.x - (lyr.x || 0),
                    pt.y - (lyr.y || 0),
                    studio.brushSize / 2,
                    studio.brushHardness,
                    (studio.brushOpacity || 100) / 100,
                );
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'history-brush' && lyr.canvas) {
                const srcRgba = getHistorySourceCompositeRgba(studio);
                if (srcRgba && lyr.canvas.width === studio.width && lyr.canvas.height === studio.height) {
                    const ctx = lyr.canvas.getContext('2d');
                    const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                    applyHistoryBrushDab(
                        imgData.data,
                        srcRgba,
                        lyr.canvas.width,
                        lyr.canvas.height,
                        pt.x - (lyr.x || 0),
                        pt.y - (lyr.y || 0),
                        studio.brushSize / 2,
                        studio.brushHardness,
                        (studio.brushOpacity || 90) / 100,
                    );
                    ctx.putImageData(imgData, 0, 0);
                    refreshLayerStudioViewport(studio);
                }
            } else if (studio.activeTool === 'dodge' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                applyDodgeBurnDab(
                    imgData.data,
                    lyr.canvas.width,
                    lyr.canvas.height,
                    pt.x - (lyr.x || 0),
                    pt.y - (lyr.y || 0),
                    studio.brushSize / 2,
                    (studio.brushOpacity || 50) / 200,
                    ev.altKey ? 'burn' : 'dodge',
                );
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
            }
        });

        ovCanvas.addEventListener('pointermove', (ev) => {
            let pt = eventToDocCoords(ev);
            studio.cursorDoc = pt;
            if (!dragging) {
                if (studio.activeTool === 'clone' || studio.activeTool === 'heal') {
                    const comp = document.getElementById('ps-composite-canvas');
                    drawStudioOverlay(studio, ovCanvas, comp);
                }
                if (studio.showRulers) {
                    const rulersCanvas = document.getElementById('ps-rulers-canvas');
                    const stage = document.getElementById('ps-canvas-stage');
                    const frame = document.getElementById('ps-checkerboard-frame');
                    if (rulersCanvas && stage && frame) {
                        const rCtx = rulersCanvas.getContext('2d');
                        const stageRect = stage.getBoundingClientRect();
                        const frameRect = frame.getBoundingClientRect();
                        const dispScale = frameRect.width / Math.max(1, studio.width);
                        rCtx.clearRect(0, 0, rulersCanvas.width, rulersCanvas.height);
                        drawStudioRulers2D(rCtx, {
                            viewportWidth: rulersCanvas.width,
                            viewportHeight: rulersCanvas.height,
                            docOriginX: frameRect.left - stageRect.left,
                            docOriginY: frameRect.top - stageRect.top,
                            docScale: dispScale,
                            docWidth: studio.width,
                            docHeight: studio.height,
                            unit: studio.rulerUnit || 'px',
                            dpi: 300,
                            cursorDocX: pt.x,
                            cursorDocY: pt.y,
                        });
                    }
                }
                return;
            }

            // v2.1 : Geste universel `Ctrl+Alt + Glisser` -> Diamètre (X) & Dureté (Y) en direct avec cercle rouge HUD
            if (brushResizeState) {
                const dx = ev.clientX - brushResizeState.startClientX;
                const dy = ev.clientY - brushResizeState.startClientY;
                const newSize = Math.max(1, Math.min(500, Math.round(brushResizeState.startSize + dx * 0.9)));
                const newHardness = Math.max(0, Math.min(100, Math.round(brushResizeState.startHardness + dy * 0.45)));
                studio.brushSize = newSize;
                studio.brushHardness = newHardness;
                studio.brushLiveResizeHud = {
                    x: brushResizeState.anchorDoc.x,
                    y: brushResizeState.anchorDoc.y,
                    diameter: newSize,
                    hardness: newHardness,
                };
                const comp = document.getElementById('ps-composite-canvas');
                drawStudioOverlay(studio, ovCanvas, comp);
                return;
            }

            // v2.1 : Poignées interactives de Rayon d'Arrondi (Live Shape Corner Radius)
            if (cornerRadiusDrag) {
                const activeShape = getActiveLayer();
                if (activeShape?.kind === 'shape' && activeShape.shapeData) {
                    const distFromCorner = Math.hypot(pt.x - cornerRadiusDrag.ox, pt.y - cornerRadiusDrag.oy) / Math.SQRT2;
                    activeShape.shapeData.cornerRadius = Math.max(
                        0,
                        Math.min(cornerRadiusDrag.maxRad, Math.round(distFromCorner - 8)),
                    );
                    refreshLayerStudioViewport(studio);
                }
                lastDoc = pt;
                return;
            }

            // v2.1 : Pipette en glissé continu avec Anneau de Comparaison bicolore
            if (studio.activeTool === 'eyedropper') {
                const comp = document.getElementById('ps-composite-canvas');
                if (comp) {
                    const rgba = readStudioCompositeRgba(studio, comp);
                    const sampled = sampleEyedropperAverageRgba(rgba, studio.width, studio.height, pt.x, pt.y, studio.eyedropperSampleSize || 3);
                    studio.fgColor = sampled.hex;
                    drawStudioOverlay(studio, ovCanvas, comp);
                }
                lastDoc = pt;
                return;
            }

            // v2.1 : Rotation fluide de la vue du canevas (R) sans toucher aux pixels
            if (studio.activeTool === 'rotate-view' && startDoc) {
                const rawRot = startViewRotDeg + (pt.x - startDoc.x) * 0.35;
                studio.viewRotationDeg = ev.shiftKey ? Math.round(rawRot / 15) * 15 : Math.round(rawRot * 10) / 10;
                refreshLayerStudioViewport(studio);
                lastDoc = pt;
                return;
            }

            // v2.1 : Recadrage du canevas (C) & Recadrage en Perspective (4 coins)
            if (studio.activeTool === 'crop' && startDoc) {
                studio.cropBox = {
                    x: Math.max(0, Math.round(Math.min(startDoc.x, pt.x))),
                    y: Math.max(0, Math.round(Math.min(startDoc.y, pt.y))),
                    w: Math.max(16, Math.round(Math.abs(pt.x - startDoc.x))),
                    h: Math.max(16, Math.round(Math.abs(pt.y - startDoc.y))),
                };
                const comp = document.getElementById('ps-composite-canvas');
                drawStudioOverlay(studio, ovCanvas, comp);
                lastDoc = pt;
                return;
            }
            if (studio.activeTool === 'perspective-crop' && perspCornerIdx >= 0 && Array.isArray(studio.perspectiveCropCorners)) {
                studio.perspectiveCropCorners[perspCornerIdx] = {
                    x: Math.max(0, Math.min(studio.width, Math.round(pt.x))),
                    y: Math.max(0, Math.min(studio.height, Math.round(pt.y))),
                };
                const comp = document.getElementById('ps-composite-canvas');
                drawStudioOverlay(studio, ovCanvas, comp);
                lastDoc = pt;
                return;
            }

            if (studio.freeTransform?.box && transformDragHandle && transformStartBox) {
                studio.freeTransform.box = computeFreeTransformInteraction({
                    startBox: transformStartBox,
                    handle: transformDragHandle,
                    dx: pt.x - startDoc.x,
                    dy: pt.y - startDoc.y,
                    pointerX: pt.x,
                    pointerY: pt.y,
                    shiftKey: ev.shiftKey,
                    altKey: ev.altKey,
                    ctrlKey: ev.ctrlKey || ev.metaKey,
                    legacyMode: isLegacyFreeTransformEnabled(),
                });
                refreshLayerStudioViewport(studio);
                lastDoc = pt;
                return;
            }
            if (studio.activeTool === 'brush' && (studio.stabilizerStringLength || 0) > 0 && studio.stabilizerAnchor) {
                const stab = stepPulledStringStabilizer(studio.stabilizerAnchor, pt.x, pt.y, studio.stabilizerStringLength);
                studio.stabilizerAnchor = { brushX: stab.brushX, brushY: stab.brushY };
                if (!stab.moved) return;
                pt = { x: stab.brushX, y: stab.brushY };
            }
            const lyr = getActiveLayer();
            if (!lyr) return;

            if (studio.activeTool === 'ruler' && startDoc) {
                studio.rulerLine = { x1: startDoc.x, y1: startDoc.y, x2: pt.x, y2: pt.y };
                studio.rulerMeasurement = measureCanvasRulerAngle(startDoc.x, startDoc.y, pt.x, pt.y);
                refreshLayerStudioViewport(studio);
                lastDoc = pt;
                return;
            }
            if (studio.activeTool === 'pencil' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const [cr, cg, cb] = hexToRgba(studio.fgColor, 1);
                const dist = Math.hypot(pt.x - lastDoc.x, pt.y - lastDoc.y);
                const count = Math.max(1, Math.ceil(dist));
                for (let i = 1; i <= count; i++) {
                    const t = i / count;
                    const ix = lastDoc.x + (pt.x - lastDoc.x) * t;
                    const iy = lastDoc.y + (pt.y - lastDoc.y) * t;
                    stampAliasedPencil1px(imgData.data, lyr.canvas.width, lyr.canvas.height, ix - (lyr.x || 0), iy - (lyr.y || 0), [cr, cg, cb, 255], studio.pencilSize || 1);
                }
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
                lastDoc = pt;
                return;
            }
            if (studio.activeTool === 'sponge' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                applySpongeBrushDab(
                    imgData.data,
                    lyr.canvas.width,
                    lyr.canvas.height,
                    pt.x - (lyr.x || 0),
                    pt.y - (lyr.y || 0),
                    studio.brushSize / 2,
                    ev.altKey ? (studio.spongeMode === 'desaturate' ? 'saturate' : 'desaturate') : (studio.spongeMode || 'saturate'),
                    (studio.brushOpacity || 50) / 100,
                );
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
                lastDoc = pt;
                return;
            }
            if (studio.activeTool === 'art-history-brush' && lyr.canvas) {
                const srcRgba = getHistorySourceCompositeRgba(studio);
                if (srcRgba && lyr.canvas.width === studio.width && lyr.canvas.height === studio.height) {
                    const ctx = lyr.canvas.getContext('2d');
                    const painted = applyArtHistoryStrokesRgba(srcRgba, studio.width, studio.height, {
                        strokeLength: Math.max(8, Math.round(studio.brushSize * 0.45)),
                        radius: Math.max(2, Math.round(studio.brushSize * 0.14)),
                        style: 'tight-curl',
                    });
                    const cur = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                    applyHistoryBrushDab(cur.data, painted, lyr.canvas.width, lyr.canvas.height, pt.x - (lyr.x || 0), pt.y - (lyr.y || 0), studio.brushSize / 2, 45, 0.85);
                    ctx.putImageData(cur, 0, 0);
                    refreshLayerStudioViewport(studio);
                }
                lastDoc = pt;
                return;
            }
            if (studio.activeTool === 'bg-eraser' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const out = ev.altKey
                    ? applyColorReplacementDab(imgData.data, lyr.canvas.width, lyr.canvas.height, {
                        centerX: pt.x - (lyr.x || 0),
                        centerY: pt.y - (lyr.y || 0),
                        radius: studio.brushSize / 2,
                        targetRgb: hexToRgba(studio.fgColor, 1).slice(0, 3),
                        tolerance: studio.wandTolerance || 32,
                    })
                    : applyBackgroundEraserDab(imgData.data, lyr.canvas.width, lyr.canvas.height, {
                        centerX: pt.x - (lyr.x || 0),
                        centerY: pt.y - (lyr.y || 0),
                        radius: studio.brushSize / 2,
                        tolerance: studio.wandTolerance || 28,
                    });
                imgData.data.set(out);
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
                lastDoc = pt;
                return;
            }
            if (studio.activeTool === 'pattern-stamp' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const impPat = (studio.importedPatterns || [])[0];
                const patW = impPat?.width || 32;
                const patH = impPat?.height || 32;
                const patRgba = impPat?.rgba || generateProceduralPatternRgba(patW, patH, 'canvas-weave');
                const out = applyPatternStampDab(imgData.data, lyr.canvas.width, lyr.canvas.height, {
                    centerX: pt.x - (lyr.x || 0),
                    centerY: pt.y - (lyr.y || 0),
                    radius: studio.brushSize / 2,
                    patternRgba: patRgba,
                    patternWidth: patW,
                    patternHeight: patH,
                    opacity: (studio.brushOpacity || 90) / 100,
                });
                imgData.data.set(out);
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
                lastDoc = pt;
                return;
            }

            if (studio.activeTool === 'move') {
                lyr.x = Math.round(origLayerPos.x + (pt.x - startDoc.x));
                lyr.y = Math.round(origLayerPos.y + (pt.y - startDoc.y));
                const lw = lyr.canvas ? lyr.canvas.width * (lyr.scale || 1) : (lyr.shapeData?.rectW || studio.width * 0.4);
                const lh = lyr.canvas ? lyr.canvas.height * (lyr.scale || 1) : (lyr.shapeData?.rectH || studio.height * 0.4);
                const guideSnap = computeSmartGuidesSnap({
                    x: lyr.x,
                    y: lyr.y,
                    width: lw,
                    height: lh,
                    docWidth: studio.width,
                    docHeight: studio.height,
                    guides: studio.showGuides !== false ? (studio.guides || []) : [],
                    tolerance: 8,
                    enabled: true,
                });
                lyr.x = guideSnap.x;
                lyr.y = guideSnap.y;
                // Appliquer le même delta à tous les calques multi-sélectionnés ou liés (🔗)
                if (multiMoveStarts && multiMoveStarts.size > 1) {
                    const effDx = lyr.x - origLayerPos.x;
                    const effDy = lyr.y - origLayerPos.y;
                    for (const other of studio.layers) {
                        if (other.id === lyr.id) continue;
                        const st = multiMoveStarts.get(other.id);
                        if (st) {
                            other.x = Math.round(st.x + effDx);
                            other.y = Math.round(st.y + effDy);
                        }
                    }
                }
                studio.activeSmartGuides = guideSnap.smartLines.map((sl) => ({
                    axis: sl.axis === 'x' ? 'vertical' : 'horizontal',
                    pos: sl.pos,
                }));
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'slice') {
                studio.slicePreviewBounds = {
                    x: Math.max(0, Math.min(startDoc.x, pt.x)),
                    y: Math.max(0, Math.min(startDoc.y, pt.y)),
                    w: Math.abs(pt.x - startDoc.x),
                    h: Math.abs(pt.y - startDoc.y),
                };
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'history-brush' && lyr.canvas) {
                const srcRgba = getHistorySourceCompositeRgba(studio);
                if (srcRgba && lyr.canvas.width === studio.width && lyr.canvas.height === studio.height) {
                    const ctx = lyr.canvas.getContext('2d');
                    const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                    const dist = Math.hypot(pt.x - lastDoc.x, pt.y - lastDoc.y);
                    const step = Math.max(2, studio.brushSize * 0.2);
                    const count = Math.max(1, Math.ceil(dist / step));
                    for (let i = 1; i <= count; i++) {
                        const t = i / count;
                        const ix = lastDoc.x + (pt.x - lastDoc.x) * t;
                        const iy = lastDoc.y + (pt.y - lastDoc.y) * t;
                        applyHistoryBrushDab(
                            imgData.data,
                            srcRgba,
                            lyr.canvas.width,
                            lyr.canvas.height,
                            ix - (lyr.x || 0),
                            iy - (lyr.y || 0),
                            studio.brushSize / 2,
                            studio.brushHardness,
                            (studio.brushOpacity || 90) / 100,
                        );
                    }
                    ctx.putImageData(imgData, 0, 0);
                    refreshLayerStudioViewport(studio);
                }
            } else if (studio.activeTool === 'marquee') {
                studio.selectionBounds = {
                    x: Math.min(startDoc.x, pt.x),
                    y: Math.min(startDoc.y, pt.y),
                    w: Math.abs(pt.x - startDoc.x),
                    h: Math.abs(pt.y - startDoc.y),
                };
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'lasso') {
                if (!Array.isArray(studio.lassoPoints)) studio.lassoPoints = [];
                const prev = studio.lassoPoints[studio.lassoPoints.length - 1];
                if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 2.5) {
                    studio.lassoPoints.push({ x: pt.x, y: pt.y });
                    refreshLayerStudioViewport(studio);
                }
            } else if ((studio.activeTool === 'brush' || studio.activeTool === 'eraser') && (lyr.canvas || lyr.maskCanvas || (studio.quickMaskMode && studio.selectionMask))) {
                const curvedPressure = studio.stylusPressureCurve
                    ? evaluateStylusPressureCurve(ev.pressure ?? 0.5, studio.stylusPressureCurve)
                    : (ev.pressure ?? 0.5);
                const dyn = computeStylusBrushDynamics({ pressure: curvedPressure, tiltX: ev.tiltX || 0, tiltY: ev.tiltY || 0 }, studio.brushSize, studio.brushOpacity, studio.brushDynamics || {});
                const effSize = dyn.size;
                const effOpacity = dyn.opacity / 100;
                const customBr = getActiveCustomBrush();

                if (studio.quickMaskMode && studio.selectionMask) {
                    const rad = Math.max(1.5, effSize * 0.5);
                    const rInt = Math.ceil(rad);
                    const val = studio.activeTool === 'eraser' ? 0 : 255;
                    const cx = Math.round(pt.x), cy = Math.round(pt.y);
                    for (let dy = -rInt; dy <= rInt; dy++) {
                        const yy = cy + dy;
                        if (yy < 0 || yy >= studio.height) continue;
                        for (let dx = -rInt; dx <= rInt; dx++) {
                            if (dx * dx + dy * dy > rad * rad) continue;
                            const xx = cx + dx;
                            if (xx < 0 || xx >= studio.width) continue;
                            studio.selectionMask[yy * studio.width + xx] = val;
                        }
                    }
                    refreshLayerStudioViewport(studio);
                } else {
                    const targetCanvas = (lyr.editingMask && lyr.maskCanvas) ? lyr.maskCanvas : lyr.canvas;
                    if (targetCanvas) {
                        const ctx = targetCanvas.getContext('2d');
                        const dist = Math.hypot(pt.x - lastDoc.x, pt.y - lastDoc.y);
                        const stepPct = customBr ? Math.max(0.08, (customBr.spacing || 18) / 100) : 0.16;
                        const step = Math.max(2, effSize * stepPct);
                        const count = Math.max(1, Math.ceil(dist / step));
                        for (let i = 1; i <= count; i++) {
                            const t = i / count;
                            const ix = lastDoc.x + (pt.x - lastDoc.x) * t + dyn.scatterOffsetX;
                            const iy = lastDoc.y + (pt.y - lastDoc.y) * t + dyn.scatterOffsetY;
                            const symPts = computeSymmetryStrokePoints(ix, iy, studio.width, studio.height, studio.symmetryMode);
                            for (const sp of symPts) {
                                if (lyr.editingMask && lyr.maskCanvas) {
                                    const maskCol = studio.activeTool === 'eraser' ? '#000000' : '#ffffff';
                                    paintSmoothBrushDab(ctx, sp.x, sp.y, effSize / 2, studio.brushHardness, maskCol, effOpacity, false);
                                } else if (customBr) {
                                    paintCustomBrushTipDab(ctx, sp.x - (lyr.x || 0), sp.y - (lyr.y || 0), effSize, customBr, studio.fgColor, effOpacity, studio.activeTool === 'eraser', dyn.angleDeg);
                                } else {
                                    let dualGrain = 1;
                                    if (studio.dualBrushEnabled) {
                                        const gx = Math.max(1, Math.round(Math.abs(sp.x) % 7)) + 1;
                                        const gy = Math.max(1, Math.round(Math.abs(sp.y) % 7)) + 1;
                                        const dm = applyDualBrushMask(new Uint8Array(gx * gy).fill(255), gx, gy, { scale: 2.5, contrast: 0.6 });
                                        dualGrain = Math.max(0.2, dm[dm.length - 1] / 255);
                                    }
                                    paintSmoothBrushDab(ctx, sp.x - (lyr.x || 0), sp.y - (lyr.y || 0), effSize / 2, studio.brushHardness, studio.fgColor, effOpacity * dualGrain, studio.activeTool === 'eraser');
                                }
                            }
                        }
                        refreshLayerStudioViewport(studio);
                    }
                }
            } else if (studio.activeTool === 'mixer-brush' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const fgRgba = hexToRgba(studio.fgColor, 1);
                const dist = Math.hypot(pt.x - lastDoc.x, pt.y - lastDoc.y);
                const step = Math.max(2.5, studio.brushSize * 0.22);
                const count = Math.max(1, Math.ceil(dist / step));
                for (let i = 1; i <= count; i++) {
                    const t = i / count;
                    const ix = lastDoc.x + (pt.x - lastDoc.x) * t;
                    const iy = lastDoc.y + (pt.y - lastDoc.y) * t;
                    const symPts = computeSymmetryStrokePoints(ix, iy, studio.width, studio.height, studio.symmetryMode);
                    for (const sp of symPts) {
                        studio.mixerPickup = applyMixerBrushDab(
                            imgData.data,
                            lyr.canvas.width,
                            lyr.canvas.height,
                            sp.x - (lyr.x || 0),
                            sp.y - (lyr.y || 0),
                            studio.brushSize / 2,
                            fgRgba,
                            studio.mixerPickup,
                            (studio.mixerWetness ?? 55) / 100,
                        );
                    }
                }
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'heal' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                applySpotHealDab(imgData.data, lyr.canvas.width, lyr.canvas.height, pt.x - (lyr.x || 0), pt.y - (lyr.y || 0), studio.brushSize / 2);
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'clone' && lyr.canvas && studio.cloneOffset) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                const sx = pt.x + studio.cloneOffset.dx;
                const sy = pt.y + studio.cloneOffset.dy;
                studio.cloneSource = { x: sx, y: sy };
                applyCloneStampDab(
                    imgData.data,
                    lyr.canvas.width,
                    lyr.canvas.height,
                    sx - (lyr.x || 0),
                    sy - (lyr.y || 0),
                    pt.x - (lyr.x || 0),
                    pt.y - (lyr.y || 0),
                    studio.brushSize / 2,
                    studio.brushHardness,
                    (studio.brushOpacity || 100) / 100,
                );
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'smudge' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                applySmudgeDab(
                    imgData.data,
                    lyr.canvas.width,
                    lyr.canvas.height,
                    lastDoc.x - (lyr.x || 0),
                    lastDoc.y - (lyr.y || 0),
                    pt.x - (lyr.x || 0),
                    pt.y - (lyr.y || 0),
                    studio.brushSize / 2,
                    0.55 * ((studio.brushOpacity || 80) / 100),
                );
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'dodge' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                applyDodgeBurnDab(
                    imgData.data,
                    lyr.canvas.width,
                    lyr.canvas.height,
                    pt.x - (lyr.x || 0),
                    pt.y - (lyr.y || 0),
                    studio.brushSize / 2,
                    (studio.brushOpacity || 50) / 200,
                    ev.altKey ? 'burn' : 'dodge',
                );
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
            } else if (studio.activeTool === 'liquify' && lyr.canvas) {
                const ctx = lyr.canvas.getContext('2d');
                const imgData = ctx.getImageData(0, 0, lyr.canvas.width, lyr.canvas.height);
                applyPushWarpDab(
                    imgData.data,
                    lyr.canvas.width,
                    lyr.canvas.height,
                    lastDoc.x - (lyr.x || 0),
                    lastDoc.y - (lyr.y || 0),
                    pt.x - (lyr.x || 0),
                    pt.y - (lyr.y || 0),
                    studio.brushSize,
                    0.72,
                );
                ctx.putImageData(imgData, 0, 0);
                refreshLayerStudioViewport(studio);
            }

            lastDoc = pt;
        });

        const finishPointer = (ev) => {
            if (!dragging) return;
            dragging = false;
            studio.activeSmartGuides = [];

            if (brushResizeState) {
                brushResizeState = null;
                studio.brushLiveResizeHud = null;
                onRenderApp();
                return;
            }
            if (cornerRadiusDrag) {
                cornerRadiusDrag = null;
                snapshotStudioHistory(studio, 'Rayon d’arrondi dynamique de forme');
                onRenderApp();
                return;
            }
            if (studio.activeTool === 'eyedropper') {
                studio.eyedropperCompareColor = null;
                onShowToast(`Couleur prélevée (${studio.eyedropperSampleSize || 3}×${studio.eyedropperSampleSize || 3}) : ${studio.fgColor.toUpperCase()}`);
                onRenderApp();
                return;
            }
            if (studio.activeTool === 'rotate-view') {
                onRenderApp();
                return;
            }
            if (studio.activeTool === 'crop' || studio.activeTool === 'perspective-crop') {
                perspCornerIdx = -1;
                onRenderApp();
                return;
            }

            if (transformDragHandle) {
                transformDragHandle = null;
                transformStartBox = null;
                refreshLayerStudioViewport(studio);
                return;
            }
            const pt = eventToDocCoords(ev);
            const lyr = getActiveLayer();

            if (studio.activeTool === 'area-text' && startDoc) {
                const aw = Math.max(120, Math.round(Math.abs(pt.x - startDoc.x)));
                const ah = Math.max(70, Math.round(Math.abs(pt.y - startDoc.y)));
                const ax = Math.max(0, Math.round(Math.min(startDoc.x, pt.x)));
                const ay = Math.max(0, Math.round(Math.min(startDoc.y, pt.y)));
                const areaShape = studio.areaTextShape || 'rect';
                const areaLyr = createStudioLayer({
                    name: `▤ Texte captif (${areaShape})`,
                    kind: 'text',
                    width: studio.width,
                    height: studio.height,
                    x: Math.round(ax + aw / 2),
                    y: Math.round(ay + ah / 2),
                    textData: {
                        text: 'Texte captif Kaona Frame — double-cliquez sur le canevas pour rédiger un paragraphe qui épouse automatiquement la forme choisie.',
                        fontFamily: 'Kaona Inter, Inter, sans-serif',
                        fontSize: 28,
                        fontWeight: '600',
                        letterSpacing: 0.5,
                        lineHeight: 1.32,
                        color: studio.fgColor,
                        align: 'center',
                        areaShape,
                        areaWidth: aw,
                        areaHeight: ah,
                    },
                    dropShadow: false,
                });
                studio.layers.push(areaLyr);
                studio.activeLayerId = areaLyr.id;
                studio.selectedLayerIds = [areaLyr.id];
                studio.editingTextLayerId = areaLyr.id;
                studio.activeTool = 'move';
                snapshotStudioHistory(studio, `Texte captif (${areaShape})`);
                onShowToast(`▤ Zone de texte captif (${areaShape}, ${aw}×${ah} px) créée`);
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'lasso' && Array.isArray(studio.lassoPoints) && studio.lassoPoints.length >= 3) {
                studio.selectionMask = rasterizePolygonLassoMask(studio.lassoPoints, studio.width, studio.height);
                studio.lassoPoints = [];
                studio.selectionBounds = null;
                onShowToast('Sélection Lasso créée — utilise « ✨ Inpaint Objet », « ◌ Adoucir » ou « ◧ Masque »');
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'gradient' && lyr && lyr.canvas && startDoc) {
                const ctx = lyr.canvas.getContext('2d');
                const grad = ctx.createLinearGradient(startDoc.x, startDoc.y, pt.x, pt.y);
                const [r1, g1, b1] = hexToRgba(studio.fgColor, 1);
                grad.addColorStop(0, `rgba(${r1},${g1},${b1},${studio.brushOpacity / 100})`);
                grad.addColorStop(1, `rgba(${r1},${g1},${b1},0)`);
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, lyr.canvas.width, lyr.canvas.height);
                snapshotStudioHistory(studio, 'Dégradé atmosphérique');
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'shape' && startDoc) {
                const rw = Math.max(40, Math.abs(pt.x - startDoc.x));
                const rh = Math.max(40, Math.abs(pt.y - startDoc.y));
                const rx0 = Math.max(0, Math.round(Math.min(startDoc.x, pt.x)));
                const ry0 = Math.max(0, Math.round(Math.min(startDoc.y, pt.y)));
                const boolOp = studio.shapeBooleanMode || 'new';
                if (boolOp !== 'new' && lyr) {
                    const shapeMask = new Uint8Array(studio.width * studio.height);
                    const rx1 = Math.min(studio.width - 1, rx0 + Math.round(rw));
                    const ry1 = Math.min(studio.height - 1, ry0 + Math.round(rh));
                    for (let yy = ry0; yy <= ry1; yy++) {
                        for (let xx = rx0; xx <= rx1; xx++) shapeMask[yy * studio.width + xx] = 255;
                    }
                    if (!lyr.maskCanvas) {
                        lyr.maskCanvas = makeOffscreenCanvas(studio.width, studio.height);
                        const mCtx0 = lyr.maskCanvas.getContext('2d');
                        mCtx0.fillStyle = boolOp === 'unite' ? '#000000' : '#ffffff';
                        mCtx0.fillRect(0, 0, studio.width, studio.height);
                    }
                    const mCtx = lyr.maskCanvas.getContext('2d');
                    const curData = mCtx.getImageData(0, 0, studio.width, studio.height).data;
                    const baseM = new Uint8Array(studio.width * studio.height);
                    for (let i = 0; i < baseM.length; i++) baseM[i] = curData[i * 4];
                    const combined = combineBinaryMasksBoolean(baseM, shapeMask, boolOp);
                    const mImg = mCtx.createImageData(studio.width, studio.height);
                    for (let i = 0; i < combined.length; i++) {
                        const v = combined[i];
                        mImg.data[i * 4] = v;
                        mImg.data[i * 4 + 1] = v;
                        mImg.data[i * 4 + 2] = v;
                        mImg.data[i * 4 + 3] = 255;
                    }
                    mCtx.putImageData(mImg, 0, 0);
                    snapshotStudioHistory(studio, `Masque booléen (${boolOp})`);
                    onShowToast(`Opération booléenne « ${boolOp} » appliquée au masque de « ${lyr.name} »`);
                    onRenderApp();
                    return;
                }
                const shapeLyr = createStudioLayer({
                    name: '▢ Forme vectorielle',
                    kind: 'shape',
                    width: studio.width,
                    height: studio.height,
                    x: rx0,
                    y: ry0,
                    shapeData: {
                        shapeType: 'rounded-rect',
                        fillColor: studio.fgColor,
                        fillOpacity: 0.16,
                        strokeColor: studio.fgColor,
                        strokeWidth: 4,
                        cornerRadius: 20,
                        rectW: Math.round(rw),
                        rectH: Math.round(rh),
                    },
                });
                studio.layers.push(shapeLyr);
                studio.activeLayerId = shapeLyr.id;
                studio.selectedLayerIds = [shapeLyr.id];
                studio.activeTool = 'move';
                snapshotStudioHistory(studio, 'Tracé d’une forme');
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'marquee' && studio.selectionBounds) {
                const b = studio.selectionBounds;
                const m = new Uint8Array(studio.width * studio.height);
                const x0 = Math.max(0, Math.floor(b.x));
                const y0 = Math.max(0, Math.floor(b.y));
                const x1 = Math.min(studio.width - 1, Math.ceil(b.x + b.w));
                const y1 = Math.min(studio.height - 1, Math.ceil(b.y + b.h));
                for (let y = y0; y <= y1; y++) {
                    for (let x = x0; x <= x1; x++) m[y * studio.width + x] = 255;
                }
                studio.selectionMask = m;
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'slice' && studio.slicePreviewBounds) {
                const b = studio.slicePreviewBounds;
                studio.slicePreviewBounds = null;
                if (b.w >= 16 && b.h >= 16) {
                    if (!Array.isArray(studio.slices)) studio.slices = [];
                    const idx = studio.slices.length + 1;
                    studio.slices.push({
                        id: `slice-${Date.now()}-${idx}`,
                        label: `tranche-${String(idx).padStart(2, '0')}`,
                        x: Math.max(0, Math.round(b.x)),
                        y: Math.max(0, Math.round(b.y)),
                        width: Math.min(studio.width, Math.round(b.w)),
                        height: Math.min(studio.height, Math.round(b.h)),
                    });
                    onShowToast(`Tranche #${idx} créée (${Math.round(b.w)}×${Math.round(b.h)} px) — clique sur « 📦 @1x/@2x/@3x » pour exporter`);
                }
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'ruler') {
                onRenderApp();
                return;
            }

            if (studio.activeTool === 'patch' && lyr && lyr.canvas && startDoc) {
                const dx = Math.round(pt.x - startDoc.x);
                const dy = Math.round(pt.y - startDoc.y);
                if (Math.hypot(dx, dy) >= 3) {
                    const cw = lyr.canvas.width;
                    const ch = lyr.canvas.height;
                    let mask = studio.selectionMask && studio.selectionMask.length === cw * ch ? studio.selectionMask : null;
                    if (!mask) {
                        mask = new Uint8Array(cw * ch);
                        const cx = Math.round(startDoc.x - (lyr.x || 0));
                        const cy = Math.round(startDoc.y - (lyr.y || 0));
                        const rad = Math.max(14, Math.round(studio.brushSize || 34));
                        for (let yy = Math.max(0, cy - rad); yy <= Math.min(ch - 1, cy + rad); yy++) {
                            for (let xx = Math.max(0, cx - rad); xx <= Math.min(cw - 1, cx + rad); xx++) {
                                if (Math.hypot(xx - cx, yy - cy) <= rad) mask[yy * cw + xx] = 255;
                            }
                        }
                    }
                    const ctx = lyr.canvas.getContext('2d');
                    const imgData = ctx.getImageData(0, 0, cw, ch);
                    const out = ev.altKey
                        ? applyContentAwareMoveRgba(imgData.data, cw, ch, mask, dx, dy)
                        : applyPatchToolRgba(imgData.data, cw, ch, mask, dx, dy);
                    imgData.data.set(out);
                    ctx.putImageData(imgData, 0, 0);
                    snapshotStudioHistory(studio, ev.altKey ? 'Déplacement basé sur le contenu' : 'Outil Pièce (Patch)');
                    onShowToast(ev.altKey ? '✦ Sujet déplacé avec reconstruction Content-Aware' : '🩹 Pièce harmonisée appliquée sur la sélection');
                    onRenderApp();
                }
                return;
            }

            if (studio.activeTool === 'frame' && lyr && startDoc) {
                const fw = Math.max(48, Math.round(Math.abs(pt.x - startDoc.x)));
                const fh = Math.max(48, Math.round(Math.abs(pt.y - startDoc.y)));
                const fx0 = Math.max(0, Math.round(Math.min(startDoc.x, pt.x)));
                const fy0 = Math.max(0, Math.round(Math.min(startDoc.y, pt.y)));
                const fMask = createPlaceholderFrameMask(studio.width, studio.height, {
                    shape: studio.frameShape || 'ellipse',
                    x: fx0,
                    y: fy0,
                    frameW: fw,
                    frameH: fh,
                });
                lyr.maskCanvas = makeOffscreenCanvas(studio.width, studio.height);
                const mCtx = lyr.maskCanvas.getContext('2d');
                const mImg = mCtx.createImageData(studio.width, studio.height);
                for (let i = 0; i < fMask.length; i++) {
                    const v = fMask[i];
                    mImg.data[i * 4] = v;
                    mImg.data[i * 4 + 1] = v;
                    mImg.data[i * 4 + 2] = v;
                    mImg.data[i * 4 + 3] = 255;
                }
                mCtx.putImageData(mImg, 0, 0);
                snapshotStudioHistory(studio, `Cadre conteneur (${studio.frameShape || 'ellipse'})`);
                onShowToast(`🖼 Cadre conteneur ${studio.frameShape || 'ellipse'} (${fw}×${fh} px) appliqué sur « ${lyr.name} »`);
                onRenderApp();
                return;
            }

            multiMoveStarts = null;

            if (['move', 'brush', 'pencil', 'mixer-brush', 'history-brush', 'art-history-brush', 'eraser', 'bg-eraser', 'pattern-stamp', 'heal', 'clone', 'smudge', 'liquify', 'dodge', 'sponge'].includes(studio.activeTool)) {
                const labels = {
                    move: 'Déplacement du calque',
                    brush: 'Trait de pinceau',
                    pencil: 'Trait de crayon 1 px',
                    'mixer-brush': 'Pinceau Mélangeur à Huile',
                    'history-brush': 'Pinceau d’Historique (restauration locale)',
                    'art-history-brush': 'Pinceau Historique Artistique',
                    eraser: 'Gomme / Masque',
                    'bg-eraser': 'Gomme d’arrière-plan / Remplacement couleur',
                    'pattern-stamp': 'Tampon de motif (.PAT)',
                    heal: 'Correcteur de taches',
                    clone: 'Tampon de duplication',
                    smudge: 'Doigt (Smudge)',
                    liquify: 'Fluidité',
                    dodge: 'Densité - / + (Dodge & Burn)',
                    sponge: 'Éponge Saturation / Désaturation',
                };
                snapshotStudioHistory(studio, labels[studio.activeTool] || 'Retouche');
                onRenderApp();
            }
        };

        ovCanvas.addEventListener('pointerup', finishPointer);
        ovCanvas.addEventListener('pointercancel', finishPointer);
    }

    refreshLayerStudioViewport(studio);
}
