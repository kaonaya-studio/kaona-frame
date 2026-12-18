// Suite de vérification mathématique et structurelle de Kaona Frame
// Exécuter avec : npm run check

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as msixBuild from './build-msix.mjs';

import {
    CubeLUT,
    BUNDLED_LOOKS,
    currentLookId,
    RENAMED_LOOKS,
} from '../src/render/cube-lut.js';
import { sha256Hex, legacyFingerprint } from '../src/render/legacy-id.js';
import { createHash } from 'node:crypto';
import {
    DevelopPreset,
    AdaptiveBase,
    evaluateCurve,
    evaluateParametric,
    buildToneCurveTextureData,
} from '../src/render/develop-preset.js';
import {
    defaultDevelopSettings,
    evaluatePipelineCpuPixel,
    computeCropRect,
    computeHistogram,
    computeNeutralWhiteBalanceFromRgb,
    computeLocalMaskWeight,
    computeAutoUprightTransform,
    computeTargetedAdjustmentFromPixel,
    computeVectorscopeAndParade,
    applyHueSatWarpNodeDrag,
    computeFocusSharpnessScore,
    mergeBracketedPhotosHdr,
    computeColorCheckerCalibration,
    sampleFilmBaseOrangeMask,
    normalizeNegativeStock,
    NEGATIVE_STOCK_INDEX,
    LEGACY_NEGATIVE_STOCKS,
    computeSceneDepthMap,
    detectFaceFocusCenter,
    applySpectralWaveletDenoiseRgba,
    upscaleSuperResolution2x,
    applyGuidedToneMappingCpuRgba,
    applyRawFilterToRgba,
} from '../src/render/gpu-pipeline.js';
import {
    DEFAULT_SMART_COLLECTIONS,
    matchesSmartCollection,
    computeSolarEphemerisFromCapture,
    groupPhotosIntoBurstStacks,
    electBestShotInBurst,
} from '../src/ui/lrc-components.js';
import {
    KAONA_DARKROOM_VERSION_INFO,
    openSettingsModal,
    openCommandPaletteModal,
    openBugReportModal,
    openDeletePhotosModal,
    openFaceWarpAndBokehModal,
    openMultiScaleExportModal,
    openLookSamplerModal,
    openPanoramaAssistantModal,
    openNightSkyAssistantModal,
    openSelectiveCopyModal,
} from '../src/ui/modals.js';
import {
    encodePsdDocument,
    decodePsdDocument,
    createDefaultLayerEffects,
    hasActiveLayerEffects,
    PSD_LAYER_STYLE_PRESETS,
} from '../src/studio/psd-codec.js';
import {
    computeAutoSkyMask,
    computeAutoSubjectMask,
    rasterizePolygonLassoMask,
    featherSelectionMask,
    invertSelectionMask,
    applySpotHealDab,
    applyCloneStampDab,
    applySmudgeDab,
    applyBucketFill,
    applyContentAwareInpaint,
    applyPushWarpDab,
    applyDodgeBurnDab,
    applyGaussianBlurFilter,
    applyUnsharpMaskFilter,
    applyHighPassFilter,
    applyAutoLevelsFilter,
    applyHalationAndChromaticFilter,
    applyMedianDenoiseFilter,
    rasterizePenPathToSelectionMask,
    applyDirectionalSpotlightFilter,
    applyTiltShiftBokehFilter,
    applyPerspectiveMeshWarpFilter,
    applyPuppetPinWarp,
    computeBlendIfWeight,
    applySmartDevelopToRgba,
    extractColorPaletteFromRgba,
    STUDIO_BUILTIN_MACROS,
    PROCEDURAL_PATTERNS,
    generateProceduralPatternRgba,
    applyVanishingPointPlaneProject,
    computeFocusStackMergedRgba,
    computeMedianStackMergedRgba,
    applyAnamorphicCinemaFilter,
    computeSmartAlignmentGuides,
    sliceStudioArtboards,
    applyAdjustmentToPixel,
    STUDIO_PSD_TEMPLATES,
    compositeLayersCpu,
    createFrequencySeparationLayers,
    applyContentAwareScaleRgba,
    generateNormalMapFromRgba,
    applyMixerBrushDab,
    computeSymmetryStrokePoints,
    findLayersAtCanvasPoint,
    createInitialStudioState,
    applyHistoryBrushDab,
    applyFaceWarpRgba,
    applyOpticalBokehBlurGalleryRgba,
    vectorizeMaskToSvgPath,
    planMultiScaleAssetExports,
    loadPsdBytesIntoStudio,
    exportStudioToPsdBytes,
    exportStudioToMultiLayerTiffBytes,
} from '../src/studio/layer-studio.js';
import {
    createKaonaClient,
    defaultKaonaApiUrl,
} from '../src/kaona-client/index.js';
import {
    matchPhotosWithRecipeTickets,
    estimateSyncBandwidth,
    generateSimulatedImmichMobileSyncBatch,
} from '../src/services/immich-sync.js';
import {
    DEFAULT_KAONA_RECIPES,
    RENAMED_RECIPE_IDS,
    currentRecipeId,
    recipeSummary,
    recipeToDevelopSettings,
    developSettingsToRecipe,
    developSettingsToPreset,
    presetToDevelopSettings,
} from '../src/models/recipe.js';
import { inspectDngAndExtractPreview } from '../src/hosts/dng-parser-js.js';
import {
    encodeTiffRgb,
    encodeMultiLayerTiffBytes,
    extractTiffLayerSourceData,
} from '../src/hosts/tiff-writer.js';
import {
    encodeKaonaRecipeUri,
    decodeKaonaRecipeUri,
    generateQrMatrix,
    renderQrCodeSvg,
    computeReferenceToneMatch,
} from '../src/services/qr-recipe.js';
import {
    buildStandaloneWebGalleryHtml,
    encodeAnimatedGif89a,
    decodeGifHeaderInfo,
} from '../src/services/portfolio-gif-export.js';
import {
    openContextMenu,
    closeContextMenu,
    openTextInputContextMenu,
} from '../src/ui/context-menu.js';
import {
    LANG_STORAGE_KEY,
    SUPPORTED_LANGUAGES,
    matchSupportedLocale,
    resolveAppLanguage,
    initI18n,
    setLanguagePreference,
    getCurrentLanguage,
    translateUiText,
    localizeDomTree,
    t,
} from '../src/services/i18n.js';
import {
    CINEMA_TONE_MODES,
    applyCinemaToneMapRgb,
    mapLumaToFalseColorRgb,
    computeFalseColorIreOverlay,
    applySubtractiveColorSliceRgb,
    analyzeReferenceColorDna,
    mergeMultipleFramesColorDna,
    applyLookTransferToRgba,
    bakeLookTransferToCubeLut,
    SOFT_PROOF_PROFILES,
    parseIccProfileSummary,
    applySoftProofSimulationRgb,
    computeUltraHdrGainMap,
    encodeUltraHdrGainMapContainer,
    inspectUltraHdrGainMapContainer,
} from '../src/services/color-cinema.js';
import {
    RETOUCH_PIN_BLEND_MODES,
    createDefaultRetouchPin,
    applyRetouchPinStackToRgba,
    scaleDevelopSettingsByAmount,
    copyDevelopSettingsSubset,
    parseStructuredPhotoQuery,
    matchesStructuredPhotoQuery,
    applyBoundaryWarpRgba,
    stitchPanoramaImages,
    computePhotoPerceptualHash,
    findVisuallySimilarPhotos,
    detectNearDuplicateGroups,
    applyNightSkyEnhancementRgba,
    stackStarTrailsRgba,
} from '../src/services/assistants-engine.js';
import {
    BLEND_MODES_27,
    blendRgbPixels27,
    createBranchingHistoryTree,
    pushBranchingHistoryNode,
    getHistoryTreeBranches,
    checkoutHistoryTreeNode,
    createSmartObjectPool,
    registerOrUpdateSmartResource,
    estimateSmartPoolMemorySavingsBytes,
    applyDisplacementMapRgba,
    encodeAcoSwatches,
    parseAcoSwatches,
    encodeAbrSampledBrush,
    parseAbrBrushes,
    createCustomBrushFromRgba,
    computeStylusBrushDynamics,
    TEXT_WARP_STYLES,
    computeOpticalKerningAdjustments,
    applyTextWarpEnvelopeRgba,
    applyStudio3dBumpLightingRgba,
    PROCEDURAL_SHADER_PRESETS,
    applyProceduralShaderPresetRgba,
    expandSelectionMask,
    contractSelectionMask,
    borderSelectionMask,
    combineBinaryMasksBoolean,
} from '../src/studio/psd-pro-extensions.js';
import {
    PRINT_PAPER_SIZES,
    resolvePaperSize,
    convertLengthUnits,
    computePrintLayoutCells,
    createSolidJpegBytes,
    buildPrintContactSheetPdf,
    inspectGeneratedPdfSummary,
    buildSlideshowTimeline,
    evaluateSlideshowFrameAt,
    parseLrcatDevelopText,
    parseGpxTracklog,
    matchPhotosToGpxTrack,
    formatGpsDms,
    reverseGeocodeOffline,
    parseXmpFaceRegions,
    serializeXmpFaceRegions,
    groupPhotosByPeople,
    detectAutoFaceCandidatesRgba,
    applyRedEyeCorrectionRgba,
    parseCanonCr3PreviewAndExif,
    buildSyntheticCr3ForTest,
    inspectJxlHeader,
    buildJxlContainerBox,
} from '../src/services/develop-pro-modules.js';
import {
    encodeOpenRasterOra,
    decodeOpenRasterOra,
    encodeMinimalGimpXcf,
    decodeGimpXcf,
    encodeMinimalKritaKra,
    decodeKritaKra,
    encodeMinimalPaintNetPdn,
    decodePaintNetPdn,
    buildSyntheticAfphotoForTest,
    inspectAndImportAffinity,
    encodeRadianceHdrRgbe,
    decodeRadianceHdrRgbe,
    encodeOpenExrScanlineFloat,
    decodeOpenExr,
    encodeFitsImage,
    decodeFitsImage,
    encodeAtnActions,
    parseAtnActions,
    executeAtnActionOnRgba,
    encodeGrdGradients,
    parseGrdGradients,
    encodePatPatterns,
    parsePatPatterns,
    detectAndDecodeMultiFormatDocument,
} from '../src/studio/multi-format-codecs.js';
import {
    refineSelectionEdgeMattingRgba,
    decontaminateEdgeColorsRgba,
    renderSelectAndMaskPreviewRgba,
    extractDocumentChannels,
    compositeWithChannelVisibilityAndSpots,
    SMART_FILTER_DEFS,
    evaluateSmartFiltersStackRgba,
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
} from '../src/studio/studio-pro-tools.js';
import {
    LENS_BRANDS,
    LENS_PROFILES_DB,
    matchLensProfileFromExif,
    computeLensShaderUniforms,
    applyLensCorrectionRgba,
    unpackKr16BinaryPacket,
    f16BitsToF32,
} from '../src/render/lens-profiles-db.js';
import {
    createLocalMask,
    addComponentToLocalMask,
    buildLocalMasksAtlasRgba,
    createPointColorSwatch,
    applyPointColorSwatchesRgba,
    computeTatBandWeightsFromRgb,
    mapHistogramXToToneSlider,
} from '../src/render/local-masks-engine.js';
import {
    f32ToF16Bits,
    mergeHdrBracketsToFloat32,
    encodeOpenExrHalfBytes,
    analyzePhotoCullingMetrics,
    autoGroupBurstStacks,
    buildDiskFolderTree,
    formatBatchRenamePlan,
    shiftCaptureTimestamps,
    computeMatchTotalExposures,
} from '../src/services/pro-catalog-hdr.js';
import {
    isLegacyFreeTransformEnabled,
    setLegacyFreeTransformEnabled,
    compositeHighBitStudioDocument,
    encodeRgba16ToTiffBytes,
    parseSvgToVectorLayers,
    rasterizeSvgVectorShapeToRgba,
    exportStudioToVectorPdfBytes,
    computeFreeTransformInteraction,
    bakeFreeTransformRgba,
    computeSmartGuidesSnap,
    StudioActionRecorder,
    exportRecordedActionsToAtnBytes,
    computePrintSheetLayout,
} from '../src/studio/pro-studio-foundation.js';
import {
    detectRuntimeOs,
    isBrushLiveResizeGesture,
    formatPlatformShortcut,
    evalNumericUnitExpression,
    buildUnifiedMenus,
    renderUnifiedMenuBarHtml,
    applyUiScale,
    getUiScale,
} from '../src/ui/unified-menubar.js';
import {
    computeVirtualGridWindow,
    computeVirtualFilmstripWindow,
    prepareImportReviewCandidates,
    filterImportCandidates,
    solveGuidedUprightParams,
    computeConstrainedCropViewport,
    parseStructuredCatalogQuery,
    matchesStructuredCatalogQuery,
    evaluateSmartAlbumRules,
    expandHierarchicalKeywordPath,
    buildHierarchicalKeywordsTree,
    applyGridPainterToPhoto,
    applyQuickDevelopDelta,
    suppressHotPixelsRgba,
    detectSensorDustSpots,
} from '../src/services/develop-pro-v21.js';
import {
    STUDIO_TOOL_GROUPS,
    resolveToolShortcut,
    createSpringLoadedKeyTracker,
    convertRgbToAllSpaces,
    evaluateStylusPressureCurve,
    NEW_DOCUMENT_PRESETS,
    convertDocumentUnitsToPixels,
    resampleImageRgba,
    computeCanvasAnchorOffset,
    computeTrimBoundsRgba,
    computeRevealAllBounds,
    applyPerspectiveCropRgba,
    computeMultiLayerAlignmentDeltas,
    computeMultiLayerDistributionDeltas,
    stampAliasedPencil1px,
    applySpongeBrushDab,
    applyMagicEraserFlood,
    applyArtHistoryStrokesRgba,
    sampleEyedropperAverageRgba,
    applyPinWarpRgba,
    applyCylinderWarpRgba,
    applyBlurGalleryRgba,
    FILTER_GALLERY_CATALOG,
    applyFilterGalleryEffectRgba,
    layoutAreaTypeLines,
    computeWarpTextGlyphTransform,
    buildOpenTypeFeatureSettings,
    smoothPencilCurveLut256,
    solveLevelsWhiteBlackGrayPoints,
    applyEditFillRgba,
} from '../src/studio/studio-pro-v21.js';
import {
    openNewDocumentModal,
    openImageAndCanvasSizeModal,
    openPreImportReviewModal,
    openFilterAndBlurGalleryModal,
    openEditFillModal,
    openSmartAlbumsAndKeywordsModal,
    openTypeWarpAndOpenTypeModal,
    openUnsavedChangesPrompt,
} from '../src/ui/v21-dialogs.js';
import {
    BLEND_MODE_TO_GL_ID,
    STUDIO_WEBGL2_VERTEX_SHADER,
    STUDIO_WEBGL2_FRAGMENT_SHADER,
    StudioWebglCompositor,
    canCompositeFastOnWebgl,
} from '../src/studio/studio-webgl-compositor.js';
import {
    runStudioWorkerTask,
    cancelActiveStudioWorkerTasks,
    hasActiveStudioWorkerTasks,
} from '../src/services/worker-pool.js';
import { setServices } from '../src/config/services.js';
import { setServices as setCreateServices } from '../create/src/config/services.js';

// Adresses de test : le dépôt n'en porte aucune, la configuration réelle (.env.local) n'est jamais lue ici.
const TEST_API = 'https://api.example.com';
const TEST_OS = 'https://os.example.com';
const TEST_SITE = 'https://www.example.com';
const TEST_SERVICES = { api: TEST_API, os: TEST_OS, site: TEST_SITE };
setServices(TEST_SERVICES);
setCreateServices({ api: TEST_API, os: TEST_OS, cloudSite: 'https://cloud.example.com' });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let passed = 0;
function test(name, fn) {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
}

// Noms tiers cherchés par empreinte (legacyFingerprint, src/render/legacy-id.js) : les listes des tests
// ne les écrivent pas en clair. Le texte est découpé en mots (séparateurs et majuscules internes) ;
// chaque mot, chaque paire de mots voisins collés (« ab-cd », « ab cd », « abCd » → « abcd ») et, sur
// demande, le début de chaque mot (`prefixes` : longueurs) sont comparés aux empreintes.
const thirdPartyFpCache = new Map();
function thirdPartyHit(text, fingerprints, { prefixes = [] } = {}) {
    const fp = (s) => {
        let v = thirdPartyFpCache.get(s);
        if (v === undefined) { v = legacyFingerprint(s); if (thirdPartyFpCache.size < 200000) thirdPartyFpCache.set(s, v); }
        return v;
    };
    const t = String(text).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
    let prev = null;
    for (const m of t.matchAll(/[a-z0-9]+/g)) {
        const w = m[0];
        if (fingerprints.has(fp(w))) return w;
        // Paire : seulement si les deux mots sont séparés par une espace, un tiret ou rien d'autre.
        if (prev && /^[ -]?$/.test(t.slice(prev.end, m.index)) && fingerprints.has(fp(prev.w + w))) return `${prev.w} ${w}`;
        for (const n of prefixes) if (w.length > n && fingerprints.has(fp(w.slice(0, n)))) return w;
        prev = { w, end: m.index + w.length };
    }
    return null;
}

console.log('=== Vérification Kaona Frame ===\n');

// 1. Vérification des 8 LUTs 3D .cube copiées depuis Kaona Lens
test('1. Chargement et interpolation trilinéaire des 8 LUTs .cube (33³) de Kaona Lens', () => {
    assert.equal(BUNDLED_LOOKS.length, 8);
    for (const look of BUNDLED_LOOKS) {
        const filePath = path.join(rootDir, 'public', look.file);
        assert.ok(fs.existsSync(filePath), `LUT manquante : ${filePath}`);
        const text = fs.readFileSync(filePath, 'utf8');
        const lut = CubeLUT.parse(text, look.name);
        assert.equal(lut.dimension, 33, `Dimension attendue 33 pour ${look.id}`);
        assert.equal(lut.data.length, 33 * 33 * 33 * 4);

        const [r, g, b] = lut.sample(0.5, 0.45, 0.4);
        assert.ok(r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1);
    }
    // Anciens identifiants de looks enregistrés : la table ne garde que leur empreinte
    // (mêmes vecteurs que LookCatalog.swift et Looks.kt de Kaona Lens).
    assert.equal(legacyFingerprint(''), 'e3b0c44298fc1c14');
    assert.equal(legacyFingerprint('abc'), 'ba7816bf8f01cfea');
    assert.equal(legacyFingerprint('naturel'), '6d3c0c70fa392d9c');
    assert.equal(legacyFingerprint('mémoire'), '320a4d1b3b097381');
    for (const text of ['', 'abc', 'naturel', 'mémoire', 'x'.repeat(55), 'y'.repeat(56), 'z'.repeat(64), 'ünï ✓ 写真'.repeat(9)]) {
        assert.equal(sha256Hex(text), createHash('sha256').update(text, 'utf8').digest('hex'), `SHA-256 de ${text.slice(0, 12)}`);
    }
    const lookIds = new Set(BUNDLED_LOOKS.map((l) => l.id));
    assert.equal(Object.keys(RENAMED_LOOKS).length, 18);
    for (const [key, target] of Object.entries(RENAMED_LOOKS)) {
        assert.match(key, /^[0-9a-f]{16}$/, 'clé = empreinte, jamais le nom');
        assert.ok(lookIds.has(target), `cible ${target} livrée`);
    }
    for (const id of lookIds) {
        assert.equal(currentLookId(id), id);
        assert.equal(currentLookId(` ${id.toUpperCase()} `), id);
        assert.ok(!(legacyFingerprint(id) in RENAMED_LOOKS), `${id} n'est pas un ancien identifiant`);
    }
    assert.equal(currentLookId('look-importe'), 'look-importe');
    assert.equal(currentLookId(''), null);
    // Anciens identifiants de pellicule du négatif : relus vers les nouveaux, par empreinte.
    assert.equal(Object.keys(LEGACY_NEGATIVE_STOCKS).length, 3);
    for (const [key, target] of Object.entries(LEGACY_NEGATIVE_STOCKS)) {
        assert.match(key, /^[0-9a-f]{16}$/);
        assert.ok(target in NEGATIVE_STOCK_INDEX && target !== 'bw_silver');
    }
    assert.equal(normalizeNegativeStock('c41_cool'), 'c41_cool');
    assert.equal(normalizeNegativeStock('ecn2_tungsten'), 'ecn2_tungsten');
    assert.equal(normalizeNegativeStock('inconnu'), 'c41_warm');
    // Anciens identifiants des recettes par défaut : relus sous le nouvel identifiant.
    assert.deepEqual(Object.values(RENAMED_RECIPE_IDS), ['kaona-memoire-street', 'kaona-argentique-dore', 'kaona-noir-reportage']);
    for (const target of Object.values(RENAMED_RECIPE_IDS)) assert.ok(DEFAULT_KAONA_RECIPES.some((r) => r.id === target), `recette ${target} présente`);
    assert.ok(DEFAULT_KAONA_RECIPES.every((r) => /^kaona-[a-z0-9-]+$/.test(r.id)));
    assert.ok(Object.keys(RENAMED_RECIPE_IDS).every((k) => /^[0-9a-f]{16}$/.test(k)));
    for (const r of DEFAULT_KAONA_RECIPES) assert.equal(currentRecipeId(r.id), r.id);
    assert.equal(currentRecipeId('preset-1'), 'preset-1');
    assert.equal(currentRecipeId(undefined), undefined);
    const mainForRecipes = fs.readFileSync(path.join(rootDir, 'src', 'main.js'), 'utf8');
    assert.ok(mainForRecipes.includes('id: currentRecipeId(remote.id),') && mainForRecipes.includes('const id = currentRecipeId(preset.id);'), 'recettes renommées relues (synchro et base locale)');
    assert.equal(normalizeNegativeStock('bw_silver'), 'bw_silver');
    assert.equal(normalizeNegativeStock(undefined), 'c41_warm');
});

// 2. Vérification de la spline cubique monotone de Fritsch-Carlson & Courbe paramétrique
test('2. Courbe tonale Fritsch-Carlson (evaluateCurve) & Courbe paramétrique 4 zones', () => {
    const identityPts = [{ x: 0, y: 0 }, { x: 128, y: 128 }, { x: 255, y: 255 }];
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
        assert.ok(Math.abs(evaluateCurve(identityPts, v) - v) < 1e-3);
    }

    const sCurvePts = [{ x: 0, y: 12 }, { x: 64, y: 48 }, { x: 192, y: 210 }, { x: 255, y: 255 }];
    // Vérifie la monotonie stricte
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
        const y = evaluateCurve(sCurvePts, i / 100);
        assert.ok(y >= prev - 1e-6, `Non monotone à x=${i / 100}`);
        prev = y;
    }

    const pOut = evaluateParametric(0.2, { ParametricShadows: 30, ParametricDarks: 10 });
    assert.ok(pOut > 0.2);

    const tex = buildToneCurveTextureData({}, {}, 256);
    assert.equal(tex.length, 256 * 4);
    assert.ok(Math.abs(tex[0] - 0) < 1e-6);
    assert.ok(Math.abs(tex[255 * 4] - 1) < 1e-6);
});

// 3. Vérification de DevelopPreset (.xmp, LumiereCalib*, bakeCubeLut)
test('3. DevelopPreset : parsing .xmp, calibration rampe grise [0.2..0.8], aller-retour XMP', () => {
    const sampleXmp = `<?xml version="1.0" encoding="UTF-8"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description
    crs:Exposure2012="+0.65"
    crs:LumiereExposure="+0.25"
    crs:Contrast2012="+18"
    crs:Highlights2012="-30"
    crs:Shadows2012="+25"
    crs:Whites2012="+10"
    crs:Blacks2012="-8"
    crs:Vibrance="+15"
    crs:Saturation="-5"
    crs:HueAdjustmentOrange="-6"
    crs:SaturationAdjustmentOrange="+12"
    crs:RedHue="+8"
    crs:BlueSaturation="-10"
    crs:GrainAmount="28"
    crs:PostCropVignetteAmount="-22"
    crs:LumiereHalation="0.35"
    crs:LumiereBlackPoint="0.06"
    crs:LumiereLookID="argentique">
   <crs:ToneCurvePV2012>
    <rdf:Seq>
     <rdf:li>0, 10</rdf:li>
     <rdf:li>128, 134</rdf:li>
     <rdf:li>255, 250</rdf:li>
    </rdf:Seq>
   </crs:ToneCurvePV2012>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>`;

    const preset = DevelopPreset.parse(sampleXmp, 'TestPreset');
    assert.equal(preset.value('LumiereExposure'), 0.25);
    assert.equal(preset.value('Contrast2012'), 18);
    assert.equal(preset.curves.Master.length, 3);
    assert.equal(preset.curves.Master[0].y, 10);

    const cal = preset.calibration();
    assert.equal(cal.LumiereCalibrated, 2);
    assert.ok(cal.LumiereCalibR > 0.5 && cal.LumiereCalibR < 1.5);
    assert.ok(cal.LumiereCalibG > 0.5 && cal.LumiereCalibG < 1.5);
    assert.ok(cal.LumiereCalibB > 0.5 && cal.LumiereCalibB < 1.5);

    const exportedXmp = preset.toXmpString(cal);
    const reparsed = DevelopPreset.parse(exportedXmp, 'Reparsed');
    assert.ok(reparsed.isCurrent);
    assert.equal(reparsed.value('Contrast2012'), 18);

    const baked = preset.bakeCubeLut(9);
    assert.equal(baked.dimension, 9);
    const cubeStr = baked.toCubeText();
    assert.ok(cubeStr.includes('LUT_3D_SIZE 9'));
});

// 4. Vérification du pipeline 9 étapes sRGB (parité mathématique avec RenderPipeline.swift)
test('4. Pipeline couleur 9 étapes en sRGB encodé gamma (evaluatePipelineCpuPixel & AdaptiveBase)', () => {
    const natureText = fs.readFileSync(path.join(rootDir, 'public/looks/naturel.cube'), 'utf8');
    const natureLut = CubeLUT.parse(natureText, 'Naturel');

    // Réglages neutres sans Look => identité parfaite
    const neutral = defaultDevelopSettings();
    neutral.lookID = null;
    const [r0, g0, b0] = evaluatePipelineCpuPixel([0.42, 0.51, 0.63], neutral, null);
    assert.ok(Math.abs(r0 - 0.42) < 1e-2);
    assert.ok(Math.abs(g0 - 0.51) < 1e-2);
    assert.ok(Math.abs(b0 - 0.63) < 1e-2);

    // Avec Look + Température + Point noir
    const active = defaultDevelopSettings();
    active.lookID = 'naturel';
    active.intensity = 0.85;
    active.blackPoint = 0.08;
    active.temperature = 0.45;
    const [r1, , ] = evaluatePipelineCpuPixel([0.42, 0.51, 0.63], active, natureLut);
    assert.ok(r1 > r0, 'Température chaude + Look doit augmenter le canal Rouge');
    const [rb, gb, bb] = evaluatePipelineCpuPixel([0.0, 0.0, 0.0], active, natureLut);
    assert.ok(rb >= 0.07 && gb >= 0.07 && bb >= 0.07, 'Le point noir relevé doit garantir le plancher >= 0.07');

    // AdaptiveBase (mesure centiles p01, p50, p99 + correction de dominante neutre)
    const sampleRgba = new Uint8Array(64 * 4);
    for (let i = 0; i < 64; i++) {
        sampleRgba[i * 4] = 60;
        sampleRgba[i * 4 + 1] = 62;
        sampleRgba[i * 4 + 2] = 64;
        sampleRgba[i * 4 + 3] = 255;
    }
    const stats = AdaptiveBase.measure(sampleRgba, 8, 8);
    const corr = AdaptiveBase.correction(stats);
    assert.ok(corr.red > 1.0 && corr.green > 1.0 && corr.blue > 1.0);
});

// 5. Vérification du contrat JSON Recipe <-> Kaona ID (/v1/me/presets)
test('5. Contrat JSON Recipe.swift <-> DevelopSettings (/v1/me/presets)', () => {
    for (const r of DEFAULT_KAONA_RECIPES) {
        const summary = recipeSummary(r);
        assert.ok(summary.length > 3);
        const dev = recipeToDevelopSettings(r, { aspect: '4:5', angle: 1.5, scale: 1.1 });
        assert.equal(dev.crop.aspect, '4:5', 'Le recadrage ne doit jamais être écrasé par un Preset');
        const roundTrip = developSettingsToRecipe(dev, { id: r.id, name: r.name, category: 'kaona_id' });
        assert.equal(roundTrip.lookID, r.lookID);
        assert.ok(Math.abs(roundTrip.intensity - r.intensity) < 1e-6);
        assert.ok(Math.abs(roundTrip.halation - r.halation) < 1e-6);
        assert.ok(Math.abs(roundTrip.grain - r.grain) < 1e-6);
    }
});

// 6. Vérification de l'inspecteur binaire DNG SubIFD 0 (outils-dng) et de l'encodeur TIFF 16-bit
test('6. Inspecteur binaire DNG SubIFD 0 (codes 52546 JPEG XL & 7 Lossless JPEG) et export TIFF 16-bit', () => {
    // Construction d'un en-tête TIFF/DNG Little-Endian synthétique avec IFD0 + SubIFD 0 (tag 330 -> tag 259 = 52546)
    const buf = new ArrayBuffer(256);
    const dv = new DataView(buf);
    // "II" + 42 + IFD0 offset = 8
    dv.setUint8(0, 0x49);
    dv.setUint8(1, 0x49);
    dv.setUint16(2, 42, true);
    dv.setUint32(4, 8, true);
    // IFD0 avec 2 entrées : Tag 272 (Model = ASCII) et Tag 330 (SubIFDs -> offset 64)
    dv.setUint16(8, 2, true);
    // Entry 0: Tag 256 ImageWidth = 4032
    dv.setUint16(10, 256, true);
    dv.setUint16(12, 4, true); // LONG
    dv.setUint32(14, 1, true);
    dv.setUint32(18, 4032, true);
    // Entry 1: Tag 330 SubIFDs -> pointant vers l'offset 64
    dv.setUint16(22, 330, true);
    dv.setUint16(24, 4, true); // LONG
    dv.setUint32(26, 1, true);
    dv.setUint32(30, 64, true);

    // SubIFD 0 à l'offset 64 avec Tag 259 (Compression) = 52546 (JPEG XL DNG 1.7)
    dv.setUint16(64, 1, true);
    dv.setUint16(66, 259, true);
    dv.setUint16(68, 3, true); // SHORT
    dv.setUint32(70, 1, true);
    dv.setUint16(74, 52546, true);

    const parsed = inspectDngAndExtractPreview(buf);
    assert.ok(parsed);
    assert.equal(parsed.width, 4032);
    assert.equal(parsed.dngCompression, 52546);
    assert.equal(parsed.dngCompressionLabel, 'JPEG XL — DNG 1.7 (52546)');

    // Test de l'encodeur TIFF 16-bit (48-bit RGB)
    const rgba = new Uint8Array(4 * 4 * 4).fill(200);
    const tiff16 = encodeTiffRgb(rgba, 4, 4, 16);
    assert.equal(tiff16[0], 0x49); // 'I'
    assert.equal(tiff16[1], 0x49); // 'I'
    assert.equal(tiff16.byteLength, 156 + 4 * 4 * 6);
});

// 7. Vérification de la Pipette de Balance des Blancs (W) et du Color Grading (Split Toning XMP)
test('7. Pipette de Balance des Blancs (W) & Color Grading 3 voies (SplitToning* XMP)', () => {
    // Un patch gris éclairé au tungstène (dominante chaude R > B) doit produire une température négative (refroidissement)
    const wbWarm = computeNeutralWhiteBalanceFromRgb(195, 160, 118);
    assert.ok(wbWarm.temperature < -0.25, `Attendu temperature < -0.25, obtenu ${wbWarm.temperature}`);

    // Un patch gris parfaitement neutre doit donner (0, 0)
    const wbNeutral = computeNeutralWhiteBalanceFromRgb(128, 128, 128);
    assert.equal(wbNeutral.temperature, 0);
    assert.equal(wbNeutral.tint, 0);

    // Test Color Grading dans le pipeline CPU et aller-retour XMP
    const cgSettings = defaultDevelopSettings();
    cgSettings.lookID = null;
    cgSettings.colorGrading = {
        shadowHue: 210, // bleu cyan dans les ombres
        shadowSat: 65,
        highlightHue: 40, // ambre dans les hautes lumières
        highlightSat: 60,
        balance: 0,
    };
    const [sr, , sb] = evaluatePipelineCpuPixel([0.16, 0.16, 0.16], cgSettings, null);
    assert.ok(sb > sr, 'Un virage bleu (210°) dans les ombres doit augmenter le canal Bleu par rapport au Rouge');

    const [hr, , hb] = evaluatePipelineCpuPixel([0.84, 0.84, 0.84], cgSettings, null);
    assert.ok(hr > hb, 'Un virage ambre (40°) dans les hautes lumières doit augmenter le canal Rouge par rapport au Bleu');

    const lrPreset = developSettingsToPreset(cgSettings, 'SplitTest');
    assert.equal(lrPreset.value('SplitToningShadowSaturation'), 65);
    assert.equal(lrPreset.value('SplitToningHighlightSaturation'), 60);
    const roundTripDev = presetToDevelopSettings(lrPreset);
    assert.equal(roundTripDev.colorGrading.shadowSat, 65);
    assert.equal(roundTripDev.colorGrading.highlightSat, 60);
});

// 8. Vérification du Pont Mobile Hybride Immich × Nextcloud × Kaona ID
test('8. Pont Mobile Hybride Immich × Nextcloud × Kaona ID (Appairage & Économie de Data)', () => {
    const assets = [
        { immichAssetId: 'a1', fileName: 'IMG_0941_KAONA.DNG', checksum: 'sha1:abc' },
        { immichAssetId: 'a2', fileName: 'IMG_0999.JPG', checksum: 'sha1:xyz' },
    ];
    const tickets = [
        { ticketId: 't1', fileName: 'img_0941_kaona.dng', recipe: { lookID: 'ambre', intensity: 0.88 } },
    ];
    const matched = matchPhotosWithRecipeTickets(assets, tickets);
    assert.equal(matched.length, 2);
    assert.equal(matched[0].isPaired, true);
    assert.equal(matched[0].ticket.ticketId, 't1');
    assert.equal(matched[1].isPaired, false);

    const bwProxy = estimateSyncBandwidth({ photoCount: 20, avgDngSizeMb: 50, bandwidthMode: 'smart_proxy' });
    assert.ok(bwProxy.savedPercent > 99, `Économie attendue > 99%, obtenu ${bwProxy.savedPercent}%`);

    const bwLocal = estimateSyncBandwidth({ photoCount: 20, avgDngSizeMb: 50, bandwidthMode: 'nextcloud_local' });
    assert.ok(bwLocal.downloadMb < 0.1, 'En mode Nextcloud local, seuls les tickets JSON (~30 Ko) transitent');

    const demoBatch = generateSimulatedImmichMobileSyncBatch('album_kaona');
    assert.equal(demoBatch.length, 3);
    assert.equal(demoBatch[0].syncSource, 'immich_kaona');
    assert.equal(demoBatch[0].develop.lookID, 'ambre');
});

// 9. Vérification des fonctions Desktop Pro (Masques Locaux GPU, Collections Intelligentes, DNG Multi-SubIFD)
test('9. Masques Locaux GPU (Radial & Dégradé), Collections Intelligentes & DNG Multi-SubIFD', () => {
    // 9a. Masque radial centré en (0.5, 0.5)
    const radialMask = {
        enabled: true,
        type: 'radial',
        centerX: 0.5,
        centerY: 0.5,
        radiusX: 0.35,
        radiusY: 0.35,
        feather: 0.5,
        angle: 0,
        invert: false,
        exposure: 1.2,
    };
    const wCenter = computeLocalMaskWeight(0.5, 0.5, radialMask);
    const wCorner = computeLocalMaskWeight(0.02, 0.02, radialMask);
    assert.equal(wCenter, 1);
    assert.equal(wCorner, 0);

    // Inversion du masque radial
    const wCenterInv = computeLocalMaskWeight(0.5, 0.5, { ...radialMask, invert: true });
    assert.equal(wCenterInv, 0);

    // Effet du masque local dans le pipeline CPU
    const maskedSettings = defaultDevelopSettings();
    maskedSettings.lookID = null;
    maskedSettings.localMask = radialMask;
    const [rCenter] = evaluatePipelineCpuPixel([0.3, 0.3, 0.3], maskedSettings, null, [0.5, 0.5]);
    const [rCorner] = evaluatePipelineCpuPixel([0.3, 0.3, 0.3], maskedSettings, null, [0.02, 0.02]);
    assert.ok(rCenter > rCorner + 0.15, 'Le centre du masque radial (+1.2 EV) doit être nettement plus lumineux que le coin');

    // 9b. Collections intelligentes
    assert.equal(DEFAULT_SMART_COLLECTIONS.length, 5);
    const sampleHero = {
        rating: 5,
        flag: 1,
        cameraMake: 'Apple',
        format: 'DNG',
        dngCompression: 52546,
        _developObj: { lookID: 'argentique', halationAmount: 0.4, grainAmount: 0.3 },
    };
    assert.equal(matchesSmartCollection(sampleHero, 'smart-5stars-picks', (p) => p._developObj), true);
    assert.equal(matchesSmartCollection(sampleHero, 'smart-iphone-proraw', (p) => p._developObj), true);
    assert.equal(matchesSmartCollection(sampleHero, 'smart-analog-halation', (p) => p._developObj), true);
    assert.equal(matchesSmartCollection(sampleHero, 'smart-dng-jxl', (p) => p._developObj), true);

    // 9c. Sélection du plus grand aperçu JPEG à travers les SubIFDs DNG
    const buf = new ArrayBuffer(1200);
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    dv.setUint16(0, 0x4949, false); // Little-endian
    dv.setUint16(2, 42, true);
    dv.setUint32(4, 8, true); // IFD0 à 8
    // IFD0 : 3 entrées (JPEGOffset=120, JPEGLength=300, SubIFDs=60)
    dv.setUint16(8, 3, true);
    dv.setUint16(10, 513, true); dv.setUint16(12, 4, true); dv.setUint32(14, 1, true); dv.setUint32(18, 120, true);
    dv.setUint16(22, 514, true); dv.setUint16(24, 4, true); dv.setUint32(26, 1, true); dv.setUint32(30, 300, true);
    dv.setUint16(34, 330, true); dv.setUint16(36, 4, true); dv.setUint32(38, 1, true); dv.setUint32(42, 60, true);
    // SubIFD à 60 : 2 entrées (JPEGOffset=450, JPEGLength=640 -> plus grand que IFD0 !)
    dv.setUint16(60, 2, true);
    dv.setUint16(62, 513, true); dv.setUint16(64, 4, true); dv.setUint32(66, 1, true); dv.setUint32(70, 450, true);
    dv.setUint16(74, 514, true); dv.setUint16(76, 4, true); dv.setUint32(78, 1, true); dv.setUint32(82, 640, true);
    // Signatures JPEG 0xFFD8 aux offsets 120 et 450
    u8[120] = 0xFF; u8[121] = 0xD8;
    u8[450] = 0xFF; u8[451] = 0xD8;

    const multiSub = inspectDngAndExtractPreview(buf);
    assert.ok(multiSub.previewJpegBytes);
    assert.equal(multiSub.previewJpegBytes.byteLength, 640, 'Doit sélectionner le grand aperçu JPEG du SubIFD (640 octets) plutôt que la vignette IFD0 (300 octets)');
});

// 10. Vérification du QR Code ISO/IEC 18004 et des URIs universelles kaona://recipe
test('10. QR Code ISO/IEC 18004 (Reed-Solomon GF(256)) & URI kaona://recipe (Bureau ↔ iPhone)', () => {
    const srcSettings = {
        ...defaultDevelopSettings(),
        lookID: 'argentique',
        intensity: 0.88,
        exposure: 0.42,
        contrast: 16,
        highlights: -34,
        shadows: 28,
        temperature: 0.14,
        tint: -0.05,
        halation: 0.35,
        grain: 0.24,
        sharpenAmount: 48,
        luminanceNoise: 18,
    };
    const uri = encodeKaonaRecipeUri(srcSettings, 'Argentique Été');
    assert.ok(uri.startsWith('kaona://recipe?'), `URI attendue kaona://recipe?, obtenu ${uri}`);

    const decoded = decodeKaonaRecipeUri(uri);
    assert.ok(decoded, 'La recette URI doit être décodable');
    assert.equal(decoded.name, 'Argentique Été');
    assert.equal(decoded.settings.lookID, 'argentique');
    assert.equal(decoded.settings.exposure, 0.42);
    assert.equal(decoded.settings.contrast, 16);
    assert.equal(decoded.settings.halation, 0.35);
    assert.equal(decoded.settings.sharpenAmount, 48);

    const qr = generateQrMatrix(uri);
    assert.ok(qr.size >= 21 && qr.size <= 57, `Dimensions QR valides : ${qr.size}x${qr.size}`);
    // Vérifier les coins du motif de détection (Finder Pattern 7x7 en haut à gauche)
    assert.equal(qr.modules[0][0], true);
    assert.equal(qr.modules[0][6], true);
    assert.equal(qr.modules[6][0], true);
    assert.equal(qr.modules[3][3], true);

    const svg = renderQrCodeSvg(uri, { size: 220 });
    assert.ok(svg.startsWith('<svg') && svg.includes('<path d="M'), 'Doit générer un SVG vectoriel valide');
});

// 11. Vérification du Match Total en Vue de Référence (Shift+R)
test('11. Vue de Référence (Shift+R) : Alignement statistique Tonalité & Dominante (Match Total)', () => {
    // Photo source sombre et froide (R=60, G=75, B=110)
    const srcRgba = new Uint8Array(64 * 64 * 4);
    // Photo de référence lumineuse et chaude dorée (R=185, G=155, B=115)
    const refRgba = new Uint8Array(64 * 64 * 4);
    for (let i = 0; i < 64 * 64; i++) {
        const variation = (i % 16) - 8;
        srcRgba[i * 4] = Math.max(0, 60 + variation);
        srcRgba[i * 4 + 1] = Math.max(0, 75 + variation);
        srcRgba[i * 4 + 2] = Math.max(0, 110 + variation);
        srcRgba[i * 4 + 3] = 255;

        refRgba[i * 4] = Math.min(255, 185 + variation * 2);
        refRgba[i * 4 + 1] = Math.min(255, 155 + variation * 2);
        refRgba[i * 4 + 2] = Math.min(255, 115 + variation * 2);
        refRgba[i * 4 + 3] = 255;
    }

    const matched = computeReferenceToneMatch(srcRgba, refRgba);
    assert.ok(matched.exposure > 0.4, `La source sombre doit recevoir une exposition positive (> +0.4 EV), obtenu ${matched.exposure}`);
    assert.ok(matched.temperature > 0.1, `La source froide doit être réchauffée vers la référence dorée (> +0.1), obtenu ${matched.temperature}`);
});

// 12. Vérification du panneau Détail & Optique (Netteté & Réduction du bruit) et aller-retour XMP
test('12. Détail & Optique (Sharpness, SharpenRadius, SharpenEdgeMasking, LuminanceSmoothing, ColorNoiseReduction XMP)', () => {
    const s = defaultDevelopSettings();
    s.sharpenAmount = 64;
    s.sharpenRadius = 1.4;
    s.sharpenMasking = 45;
    s.luminanceNoise = 32;
    s.colorNoise = 40;

    const lr = developSettingsToPreset(s, 'DetailOpticsTest');
    assert.equal(lr.value('Sharpness'), 64);
    assert.equal(lr.value('SharpenRadius'), 1.4);
    assert.equal(lr.value('SharpenEdgeMasking'), 45);
    assert.equal(lr.value('LuminanceSmoothing'), 32);
    assert.equal(lr.value('ColorNoiseReduction'), 40);

    const roundTrip = presetToDevelopSettings(lr);
    assert.equal(roundTrip.sharpenAmount, 64);
    assert.equal(roundTrip.sharpenRadius, 1.4);
    assert.equal(roundTrip.sharpenMasking, 45);
    assert.equal(roundTrip.luminanceNoise, 32);
    assert.equal(roundTrip.colorNoise, 40);
});

// 13. Vérification de la fenêtre Frameless Kaona Suite, de l'Orb Soft transparent, de la police Kaona Inter et du Settings v1.3.0
test('13. Fenêtre Frameless Kaona Suite (.k-winbtns), Orb Soft transparent & Settings Update Checker (v1.3.0)', () => {
    assert.equal(KAONA_DARKROOM_VERSION_INFO.version, '2.4.1');
    assert.equal(typeof openSettingsModal, 'function');
    assert.equal(typeof openCommandPaletteModal, 'function');
    // Notes de version courtes : 3 à 4 puces.
    assert.ok(Array.isArray(KAONA_DARKROOM_VERSION_INFO.highlights) && KAONA_DARKROOM_VERSION_INFO.highlights.length >= 3 && KAONA_DARKROOM_VERSION_INFO.highlights.length <= 4);
    assert.ok(KAONA_DARKROOM_VERSION_INFO.highlights.every((h) => h.length <= 120), 'puces courtes');

    const iconAppPath = path.join(rootDir, 'src-tauri', 'icons', 'app-icon.png');
    const iconPublicPath = path.join(rootDir, 'public', 'kaona-darkroom-icon.png');
    const orbSoftPath = path.join(rootDir, 'public', 'orb-soft.png');
    const fontPath = path.join(rootDir, 'public', 'inter-latin.woff2');
    const tauriConf = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    assert.ok(fs.existsSync(iconAppPath), 'src-tauri/icons/app-icon.png doit exister');
    assert.ok(fs.existsSync(iconPublicPath), 'public/kaona-darkroom-icon.png doit exister');
    assert.ok(fs.existsSync(orbSoftPath), 'public/orb-soft.png (Orb soft transparent Kaona Suite) doit exister');
    assert.ok(fs.existsSync(fontPath), 'public/inter-latin.woff2 (police Kaona Inter) doit exister');
    assert.equal(tauriConf.app.windows[0].decorations, false, 'La fenêtre Tauri doit être frameless (decorations: false)');
});

// 14. Vérification du Codec Binaire .PSD (8BPS) Multi-Calques + Masques (-2) + Effets (lrFX : dsdw/oglw/frFX/sofi/bevl) + Réglages (8BIM)
test('14. Codec binaire natif .PSD (8BPS) : multi-calques, masques (-2), styles lrFX (dsdw/oglw/frFX/sofi/bevl) & calques de réglage', () => {
    const w = 16;
    const h = 12;
    const bg = new Uint8Array(w * h * 4);
    const fg = new Uint8Array(w * h * 4);
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
        bg[i * 4] = 40; bg[i * 4 + 1] = 80; bg[i * 4 + 2] = 160; bg[i * 4 + 3] = 255;
        fg[i * 4] = 220; fg[i * 4 + 1] = 190; fg[i * 4 + 2] = 90; fg[i * 4 + 3] = 200;
        mask[i] = i % 2 === 0 ? 255 : 96;
    }

    const fx = createDefaultLayerEffects();
    fx.dropShadow.enabled = true;
    fx.dropShadow.blur = 18;
    fx.dropShadow.distance = 9;
    fx.outerGlow.enabled = true;
    fx.outerGlow.color = '#8fd3ff';
    fx.stroke.enabled = true;
    fx.stroke.size = 4;
    fx.colorOverlay.enabled = true;
    fx.colorOverlay.color = '#dfd57c';
    fx.bevelEmboss.enabled = true;
    fx.bevelEmboss.depth = 6;
    fx.bevelEmboss.highlightColor = '#ffffff';
    assert.equal(hasActiveLayerEffects(fx), true);
    assert.equal(PSD_LAYER_STYLE_PRESETS.length, 4);
    assert.equal(STUDIO_PSD_TEMPLATES.length, 4);

    const comp = compositeLayersCpu({
        width: w,
        height: h,
        layers: [
            { kind: 'raster', width: w, height: h, opacity: 1, blendMode: 'source-over', rgba: bg },
            { kind: 'raster', width: w, height: h, opacity: 0.75, blendMode: 'screen', rgba: fg, mask, maskEnabled: true },
        ],
    });

    const psdBytes = encodePsdDocument({
        width: w,
        height: h,
        compositeRgba: comp,
        layers: [
            { name: 'Arrière-plan RAW', kind: 'raster', width: w, height: h, opacity: 1, visible: true, blendMode: 'source-over', rgba: bg },
            {
                name: 'Lueur Dorée Étoilée',
                kind: 'raster',
                width: w,
                height: h,
                opacity: 0.75,
                visible: true,
                blendMode: 'screen',
                rgba: fg,
                mask,
                maskEnabled: true,
                clippingMask: true,
                effects: fx,
            },
            {
                name: 'Réglage Ton & Couleur',
                kind: 'adjustment',
                width: w,
                height: h,
                opacity: 0.9,
                visible: true,
                blendMode: 'source-over',
                adjustment: { exposure: 0.5, contrast: 24, saturation: 18, temperature: 15, invert: false },
            },
        ],
    });

    assert.equal(String.fromCharCode(psdBytes[0], psdBytes[1], psdBytes[2], psdBytes[3]), '8BPS');
    const decoded = decodePsdDocument(psdBytes);
    assert.equal(decoded.width, w);
    assert.equal(decoded.height, h);
    assert.equal(decoded.layers.length, 3);
    assert.equal(decoded.layers[0].name, 'Arrière-plan RAW');
    assert.equal(decoded.layers[1].name, 'Lueur Dorée Étoilée');
    assert.equal(decoded.layers[1].blendMode, 'screen');
    assert.equal(decoded.layers[1].clippingMask, true);
    assert.ok(decoded.layers[1].mask instanceof Uint8Array, 'Le masque de calque PSD (canal -2) doit être décodé');
    assert.equal(decoded.layers[1].mask[0], 255);
    assert.equal(decoded.layers[1].mask[1], 96);
    assert.equal(decoded.layers[1].effects.dropShadow.enabled, true);
    assert.equal(decoded.layers[1].effects.dropShadow.blur, 18);
    assert.equal(decoded.layers[1].effects.outerGlow.enabled, true);
    assert.equal(decoded.layers[1].effects.stroke.enabled, true);
    assert.equal(decoded.layers[1].effects.stroke.size, 4);
    assert.equal(decoded.layers[1].effects.colorOverlay.enabled, true);
    assert.equal(decoded.layers[1].effects.bevelEmboss.enabled, true);
    assert.equal(decoded.layers[1].effects.bevelEmboss.depth, 6);
    assert.equal(decoded.layers[2].kind, 'adjustment');
    assert.equal(decoded.layers[2].adjustment.contrast, 24);
});

// 15. Vérification de l'Atelier Calques : Masquage IA Ciel/Sujet, Correcteur, Fluidité, Dodge & Burn et Filtres Edit
test('15. Atelier Calques : Détourage IA, Spot Heal, Fluidité, Dodge/Burn & Filtres Pro', () => {
    const w = 32;
    const h = 32;
    const scene = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            if (y < 14) {
                // Ciel bleu lumineux en haut
                scene[idx] = 115; scene[idx + 1] = 175; scene[idx + 2] = 240; scene[idx + 3] = 255;
            } else {
                // Sol sombre en bas
                scene[idx] = 45; scene[idx + 1] = 55; scene[idx + 2] = 40; scene[idx + 3] = 255;
            }
            // Sujet chaud au centre
            if (x >= 12 && x <= 20 && y >= 11 && y <= 23) {
                scene[idx] = 225; scene[idx + 1] = 155; scene[idx + 2] = 115; scene[idx + 3] = 255;
            }
        }
    }

    const skyMask = computeAutoSkyMask(scene, w, h);
    assert.ok(skyMask[2 * w + 4] > 180, 'Le haut azur doit être détecté comme ciel (>180)');
    assert.equal(skyMask[30 * w + 4], 0, 'Le bas de l’image ne doit pas être inclus dans le ciel');

    const subjMask = computeAutoSubjectMask(scene, w, h);
    assert.ok(subjMask[16 * w + 16] > subjMask[2 * w + 2] + 80, 'Le sujet central chaud doit ressortir nettement par rapport au bord');

    // Test du Correcteur de taches (Spot Heal) sur une poussière noire isolée (0,0,0) dans un fond uniforme (200,200,200)
    const patch = new Uint8Array(24 * 24 * 4).fill(200);
    for (let i = 0; i < 24 * 24; i++) patch[i * 4 + 3] = 255;
    const dustIdx = (12 * 24 + 12) * 4;
    patch[dustIdx] = 5; patch[dustIdx + 1] = 5; patch[dustIdx + 2] = 5;
    applySpotHealDab(patch, 24, 24, 12, 12, 4);
    assert.ok(patch[dustIdx] > 175, `La poussière noire doit être guérie vers le fond clair (~200), obtenu ${patch[dustIdx]}`);

    // Test Dodge & Burn (Densité - / +)
    const beforeDodge = patch[dustIdx];
    applyDodgeBurnDab(patch, 24, 24, 12, 12, 5, 0.8, false);
    assert.ok(patch[dustIdx] > beforeDodge, 'Dodge doit éclaircir localement le pixel');

    // Test Filtres Edit (Gaussian Blur, Unsharp Mask, High Pass, Auto-Levels, Halation, Median Denoise)
    const filtered = new Uint8Array(scene);
    applyGaussianBlurFilter(filtered, w, h, 2);
    applyUnsharpMaskFilter(filtered, w, h, 1.2, 2);
    applyAutoLevelsFilter(filtered, w, h);
    applyHalationAndChromaticFilter(filtered, w, h, 0.5);
    applyMedianDenoiseFilter(filtered, w, h);
    const highPass = new Uint8Array(scene);
    applyHighPassFilter(highPass, w, h, 2);
    assert.ok(highPass[0] >= 90 && highPass[0] <= 165, 'Le filtre Passe-Haut sur zone uniforme doit centrer autour du gris neutre 128');

    // Test de la poussée de fluidité sans corruption alpha
    applyPushWarpDab(patch, 24, 24, 10, 10, 14, 12, 8, 0.7);
    assert.equal(patch[dustIdx + 3], 255);
});

// 16. Vérification des nouveaux outils d’Edit v0.5.0 : Lasso (L), Contour Progressif, Clone Stamp (S), Smudge (R), Pot de peinture (K) & Content-Aware Inpainting
test('16. Outils d’Edit v0.5.0 : Lasso (L), Contour Progressif, Tampon Clone (S), Doigt Smudge (R), Pot de peinture (K) & Inpainting', () => {
    const w = 24;
    const h = 24;
    // 16a. Lasso polygonal + Feather + Inversion
    const lassoMask = rasterizePolygonLassoMask([
        { x: 6, y: 6 },
        { x: 18, y: 6 },
        { x: 18, y: 18 },
        { x: 6, y: 18 },
    ], w, h);
    assert.equal(lassoMask[12 * w + 12], 255, 'Le centre du carré Lasso doit être sélectionné (255)');
    assert.equal(lassoMask[1 * w + 1], 0, 'L’extérieur du Lasso doit être à 0');

    featherSelectionMask(lassoMask, w, h, 2);
    assert.ok(lassoMask[6 * w + 12] > 20 && lassoMask[6 * w + 12] < 245, 'Le bord du Lasso adouci (Feather) doit avoir une transition progressive');

    const centerBeforeInv = lassoMask[12 * w + 12];
    invertSelectionMask(lassoMask);
    assert.equal(lassoMask[12 * w + 12], 255 - centerBeforeInv, 'L’inversion de sélection doit complémenter la valeur alpha');

    // 16b. Content-Aware Inpainting sur un objet sombre (10,10 -> 14,14) au milieu d'une image claire (210, 190, 160)
    const img = new Uint8Array(w * h * 4);
    const inpaintMask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const p = (y * w + x) * 4;
            if (x >= 10 && x <= 13 && y >= 10 && y <= 13) {
                img[p] = 10; img[p + 1] = 10; img[p + 2] = 10; img[p + 3] = 255;
                inpaintMask[y * w + x] = 255;
            } else {
                img[p] = 210; img[p + 1] = 190; img[p + 2] = 160; img[p + 3] = 255;
            }
        }
    }
    const reconstructed = applyContentAwareInpaint(img, inpaintMask, w, h, 24);
    assert.equal(reconstructed, 16);
    const centerInpainted = (11 * w + 11) * 4;
    assert.ok(img[centerInpainted] > 185, `Le carré sombre doit être reconstruit par diffusion multi-échelle (>185), obtenu ${img[centerInpainted]}`);

    // 16c. Clone Stamp (S), Smudge (R) et Pot de peinture (K)
    img[(4 * w + 4) * 4] = 250;
    img[(4 * w + 4) * 4 + 1] = 40;
    img[(4 * w + 4) * 4 + 2] = 40;
    applyCloneStampDab(img, w, h, 4, 4, 18, 18, 3, 90, 1);
    assert.ok(img[(18 * w + 18) * 4] > 220, 'Le Tampon de duplication (Clone Stamp) doit copier le pixel source vers la destination');

    applySmudgeDab(img, w, h, 18, 18, 19, 18, 3, 0.7);
    const filled = applyBucketFill(img, w, h, 1, 1, '#30a46c', 25, 1);
    assert.ok(filled > 100, `Le Pot de peinture doit remplir la zone connexe (>100 px), obtenu ${filled}`);
});

// 17. Vérification de Kaona ID & Kaona Connect (Synchronisation Multi-Appareils)
await (async () => {
    const mem = new Map();
    const fakeDb = {
        settings: {
            async get(k, d = null) { return mem.has(k) ? mem.get(k) : d; },
            async set(k, v) { mem.set(k, v); },
        },
    };
    assert.equal(defaultKaonaApiUrl(), TEST_API);
    const client = createKaonaClient({ db: fakeDb, baseUrl: '' });
    await client.verify({ email: 'demo@example.com' });
    assert.equal(client.isSignedIn(), true);
    await client.registerDevicePresence({ deviceId: 'win-pc', name: 'PC Windows · Kaona Darkroom', os: 'windows', facet: 'layers' });
    const devs = await client.listConnectedDevices();
    assert.ok(devs.length >= 2, 'Doit lister le PC courant ainsi que les appareils Kaona associés');
    await client.sendHandoffToDevice({ fromDeviceId: 'win-pc', toDeviceId: 'macbook-darkroom', handoff: { photoName: 'DSC_01.DNG' } });
    const ws = await client.pullWorkspaceSync();
    assert.equal(ws.lastHandoff.photoName, 'DSC_01.DNG');
    passed++;
    console.log('  ✓ 17. Kaona ID & Kaona Connect : SSO 1-clic, présence multi-appareils & Handoff temps réel');
})();

// 18. Vérification des nouveautés v0.6.0 : Color Grading 3-Voies, Upright Auto, Scopes Parade/Vectorscope, TAT, Plume Bézier (P) & Calques selc/mixr/phfl .PSD
test('18. Nouveautés v0.6.0 : Color Grading 3-Voies, Upright Auto, Vectorscope/Parade, TAT, Plume Bézier (P) & Calques .PSD (selc/mixr/phfl)', () => {
    // 18a. Color Grading 3-Voies + Transformation Upright / Optique XMP round-trip
    const s = defaultDevelopSettings();
    s.colorGrading.midtoneHue = 48;
    s.colorGrading.midtoneSat = 34;
    s.colorGrading.blending = 68;
    s.transform.vertical = -22;
    s.transform.horizontal = 14;
    s.transform.aspect = 8;
    s.transform.lensDistortion = -18;
    s.transform.chromaticAberration = 45;

    const lr = developSettingsToPreset(s, 'V060Test');
    const rt = presetToDevelopSettings(lr);
    assert.equal(rt.colorGrading.midtoneHue, 48);
    assert.equal(rt.colorGrading.midtoneSat, 34);
    assert.equal(rt.colorGrading.blending, 68);
    assert.equal(rt.transform.vertical, -22);
    assert.equal(rt.transform.horizontal, 14);
    assert.equal(rt.transform.aspect, 8);
    assert.equal(rt.transform.lensDistortion, -18);
    assert.equal(rt.transform.chromaticAberration, 45);

    // 18b. Outil de Réglage Ciblé sur l'Image (TAT)
    const tatOrange = computeTargetedAdjustmentFromPixel(235, 130, 50);
    assert.equal(tatOrange.primaryBand, 'Orange');
    assert.ok(tatOrange.primaryWeight > 0.5);

    // 18c. Vectorscope Cb/Cr (Ligne Chair) & Parade RVB + Upright Auto Sobel
    const sampleImg = new Uint8Array(32 * 32 * 4);
    for (let i = 0; i < 32 * 32; i++) {
        sampleImg[i * 4] = 215;
        sampleImg[i * 4 + 1] = 158;
        sampleImg[i * 4 + 2] = 128;
        sampleImg[i * 4 + 3] = 255;
    }
    const scopes = computeVectorscopeAndParade(sampleImg, 32, 32, 32);
    assert.equal(scopes.paradeR.length, 32);
    assert.equal(scopes.vectorscope.length, 32 * 32);
    assert.ok(scopes.skinLineRatio > 0.5, 'Un teint chair chaud doit s’aligner sur la Ligne Chair (I-Line) du Vectorscope');

    const upright = computeAutoUprightTransform(sampleImg, 32, 32);
    assert.equal(typeof upright.vertical, 'number');
    assert.equal(typeof upright.angle, 'number');

    // 18d. Plume Vectorielle Bézier (P) + Filtres Spotlight 3D & Tilt-Shift Bokeh
    const penMask = rasterizePenPathToSelectionMask([
        { x: 6, y: 6 },
        { x: 26, y: 6 },
        { x: 26, y: 26 },
        { x: 6, y: 26 },
    ], 32, 32);
    assert.equal(penMask[16 * 32 + 16], 255, 'L’intérieur du tracé Bézier de la Plume doit être sélectionné (255)');
    assert.equal(penMask[1 * 32 + 1], 0);

    const spotBuf = new Uint8Array(sampleImg);
    applyDirectionalSpotlightFilter(spotBuf, 32, 32, 0.7);
    const tiltBuf = new Uint8Array(sampleImg);
    applyTiltShiftBokehFilter(tiltBuf, 32, 32, 0.5, 4);

    // 18e. Calques de réglage .PSD : Selective Color (selc), Channel Mixer / infrarouge (mixr) & Photo Filter (phfl)
    const [aeroR, aeroG, aeroB] = applyAdjustmentToPixel(60, 200, 50, {
        adjustmentType: 'channel-mixer',
        redInRed: 15,
        greenInRed: 135,
        blueInBlue: 115,
    });
    assert.ok(aeroR > 220, `Le feuillage vert (G=200) doit virer au rouge/rose infrarouge fausses couleurs (>220), obtenu ${aeroR}`);

    const psdWithNewAdj = encodePsdDocument({
        width: 8,
        height: 8,
        compositeRgba: new Uint8Array(8 * 8 * 4).fill(180),
        layers: [
            {
                name: 'Correction Sélective CMJN',
                kind: 'adjustment',
                width: 8,
                height: 8,
                opacity: 1,
                visible: true,
                blendMode: 'source-over',
                adjustment: { adjustmentType: 'selective-color', redsCyan: -35, redsYellow: 28, cyansCyan: 42, neutralsBlack: 12 },
            },
            {
                name: 'Infrarouge fausses couleurs',
                kind: 'adjustment',
                width: 8,
                height: 8,
                opacity: 1,
                visible: true,
                blendMode: 'source-over',
                adjustment: { adjustmentType: 'channel-mixer', redInRed: 15, greenInRed: 135, blueInBlue: 115, monochrome: false },
            },
        ],
    });
    const decAdj = decodePsdDocument(psdWithNewAdj);
    assert.equal(decAdj.layers[0].adjustment.adjustmentType, 'selective-color');
    assert.equal(decAdj.layers[0].adjustment.redsCyan, -35);
    assert.equal(decAdj.layers[0].adjustment.cyansCyan, 42);
    assert.equal(decAdj.layers[1].adjustment.adjustmentType, 'channel-mixer');
    assert.equal(decAdj.layers[1].adjustment.greenInRed, 135);
});

// 19. Vérification des 12 nouveautés v0.7.0 (Darkroom : Range Masks, Déformation de couleur 2D, Skin Uniformity, Focus Peaking, HDR Mertens, Split-Grade | Kalk .PSD : Blend If, Mesh/épingles, Smart Objects RAW, Layer Comps, Actions .ATN & Palette Kaona)
test('19. Nouveautés v0.7.0 : Range Masks, Déformation de couleur 2D, Skin Tone Uniformity, Focus Peaking, HDR Mertens, Split-Grade, Blend If, Mesh Warp, Smart Objects RAW & Layer Comps .PSD', () => {
    // 19a. Masques de Plage de Luminance & Plage de Couleur (Range Masks)
    const maskSky = {
        enabled: true,
        type: 'radial',
        centerX: 0.5,
        centerY: 0.5,
        radiusX: 0.8,
        radiusY: 0.8,
        feather: 0.5,
        lumaRangeMin: 0.5,
        lumaRangeMax: 1.0,
        colorRangeEnabled: true,
        colorRangeHue: 210,
        colorRangeTolerance: 40,
    };
    const wBlueBright = computeLocalMaskWeight(0.5, 0.5, maskSky, [0.3, 0.65, 0.95]);
    const wRedDark = computeLocalMaskWeight(0.5, 0.5, maskSky, [0.25, 0.05, 0.05]);
    assert.ok(wBlueBright > 0.7, `Un pixel bleu lumineux doit passer le masque Range Luma+Couleur (>0.7), obtenu ${wBlueBright}`);
    assert.ok(wRedDark < 0.05, `Un pixel rouge sombre doit être exclu par le masque Range (<0.05), obtenu ${wRedDark}`);

    // 19b. Déformation de couleur 2D (Toile polaire Teinte × Saturation)
    const s = defaultDevelopSettings();
    applyHueSatWarpNodeDrag(s.hsl, 25, 18, 24);
    assert.ok(s.hsl.Orange.h > 0 && s.hsl.Orange.s > 0, 'Le glissement sur le rayon Orange (25°) du Déformation de couleur 2D doit déformer Orange.h et Orange.s');

    // 19c. Uniformité du Teint & Tirage Argentique Labo Split-Grade (filtres 00 + 5)
    s.skinToneUniformity = 80;
    s.skinTargetHue = 22;
    s.splitGrade = { enabled: true, softFilter00: 35, hardFilter5: 45, paperTone: 'warmtone' };
    const [outR, outG, outB] = evaluatePipelineCpuPixel([0.75, 0.48, 0.42], s, null);
    assert.ok(outR >= outB, 'Le papier ton chaud du mode Split-Grade doit produire un ton chaud (R >= B)');

    // 19d. Focus Peaking / Score de Netteté & Fusion HDR Mertens Multi-Expositions
    const checker = new Uint8Array(16 * 16 * 4);
    const darkExp = new Uint8Array(16 * 16 * 4);
    const brightExp = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i++) {
        const v = (i % 2 === 0) ? 230 : 25;
        checker[i * 4] = v; checker[i * 4 + 1] = v; checker[i * 4 + 2] = v; checker[i * 4 + 3] = 255;
        darkExp[i * 4] = 55; darkExp[i * 4 + 1] = 65; darkExp[i * 4 + 2] = 80; darkExp[i * 4 + 3] = 255;
        brightExp[i * 4] = 210; brightExp[i * 4 + 1] = 195; brightExp[i * 4 + 2] = 175; brightExp[i * 4 + 3] = 255;
    }
    const sharpInfo = computeFocusSharpnessScore(checker, 16, 16);
    assert.ok(sharpInfo.score > 40, `Une mire contrastée doit obtenir un score de netteté élevé (>40), obtenu ${sharpInfo.score}`);

    const hdrMerged = mergeBracketedPhotosHdr([darkExp, brightExp], 16, 16);
    assert.equal(hdrMerged.length, 16 * 16 * 4);
    assert.ok(hdrMerged[0] > 70 && hdrMerged[0] < 205, `La fusion HDR Mertens doit combiner les expositions équilibrées, obtenu ${hdrMerged[0]}`);

    // 19e. Atelier Calques Kalk : Blend If ("Comparaison sur Gris"), Grille Warp 3×3 & épingles, Smart Object RAW, Layer Comps .PSD, Macros .ATN & Palette
    const wBlendPass = computeBlendIfWeight(220, 220, 220, 128, 128, 128, { thisBlack: 100, thisWhite: 255, underBlack: 0, underWhite: 255, feather: 20 });
    const wBlendCut = computeBlendIfWeight(30, 30, 30, 128, 128, 128, { thisBlack: 100, thisWhite: 255, underBlack: 0, underWhite: 255, feather: 20 });
    assert.equal(wBlendPass, 1);
    assert.equal(wBlendCut, 0);

    const warpBuf = new Uint8Array(checker);
    applyPerspectiveMeshWarpFilter(warpBuf, 16, 16, 'keystone-up', 0.25);
    applyPuppetPinWarp(warpBuf, 16, 16, [{ fromX: 8, fromY: 8, toX: 10, toY: 9, radius: 6 }]);

    const smartOut = applySmartDevelopToRgba(darkExp, 16, 16, { exposure: 1.0, contrast: 20, temperature: 15, saturation: 10 });
    assert.ok(smartOut[0] > darkExp[0], 'L’Objet Dynamique RAW (+1 EV) doit éclaircir les pixels de façon non-destructive');

    const palette = extractColorPaletteFromRgba(brightExp, 16, 16, 4);
    assert.ok(palette.length >= 1 && palette[0].hex.startsWith('#'));
    assert.ok(STUDIO_BUILTIN_MACROS.length >= 3);

    // Aller-retour binaire .PSD de Blend If, Smart Object RAW et Layer Comps
    const psdV070 = encodePsdDocument({
        width: 8,
        height: 8,
        compositeRgba: new Uint8Array(8 * 8 * 4).fill(128),
        layerComps: [
            { id: 'comp-1', name: 'Variante Affiche Or', states: [{ name: 'Calque Smart RAW', visible: true, opacity: 0.92, x: 4, y: -2, blendMode: 'screen' }] },
        ],
        layers: [
            {
                name: 'Calque Smart RAW',
                kind: 'raster',
                width: 8,
                height: 8,
                opacity: 0.92,
                visible: true,
                blendMode: 'screen',
                rgba: new Uint8Array(8 * 8 * 4).fill(140),
                smartObject: true,
                smartDevelop: { exposure: 0.8, contrast: 18, temperature: 12, saturation: 15 },
                blendIf: { thisBlack: 45, thisWhite: 240, underBlack: 10, underWhite: 250, feather: 24 },
            },
        ],
    });
    const decV070 = decodePsdDocument(psdV070);
    assert.equal(decV070.layers[0].smartObject, true);
    assert.equal(decV070.layers[0].smartDevelop.exposure, 0.8);
    assert.equal(decV070.layers[0].blendIf.thisBlack, 45);
    assert.equal(decV070.layerComps.length, 1);
    assert.equal(decV070.layerComps[0].name, 'Variante Affiche Or');
});

// 20. Vérification des 12 nouveautés v0.8.0 (Chambre Noire : ColorChecker 24 patchs, Falloff cos⁴θ, Studio Tether, Rafales & Best Shot, Courbe Luma / Sat vs Luma, Éphéméride Solaire | Kalk .PSD : Motifs Patn, Point de Fuite 3D, Focus & Median Stack, Texte Circulaire + Smart Guides, Multi-Artboards & Objectifs Anamorphiques 2.0×)
test('20. Nouveautés v0.8.0 : ColorChecker 24 patchs, Falloff cos⁴θ, Studio Tether, Rafales & Best Shot, Sat vs Luma, Éphéméride Solaire, Motifs Patn, Vanishing Point, Focus/Median Stack, Texte Circulaire, Artboards & Anamorphique .PSD', () => {
    assert.equal(KAONA_DARKROOM_VERSION_INFO.version, '2.4.1');

    // 20a. Calibration par Cible ColorChecker 24 patchs & Dual-Illuminant
    const chartRgba = new Uint8Array(24 * 16 * 4);
    for (let i = 0; i < 24 * 16; i++) {
        chartRgba[i * 4] = 210;
        chartRgba[i * 4 + 1] = 140;
        chartRgba[i * 4 + 2] = 95;
        chartRgba[i * 4 + 3] = 255;
    }
    const calRes = computeColorCheckerCalibration(chartRgba, 24, 16);
    assert.ok(calRes.calibration && typeof calRes.calibration.redHue === 'number');
    assert.ok(typeof calRes.illuminantLabel === 'string' && calRes.illuminantLabel.length > 3);

    // 20b. Correction d'éclairage optique cos⁴θ + Courbe Luma Pure & Sat vs Luma
    const s = defaultDevelopSettings();
    s.lumaCurveMode = true;
    s.satVsLuma = { shadows: -40, midtones: 35, highlights: -25 };
    s.transform.cos4Falloff = 80;
    const centerPx = evaluatePipelineCpuPixel([0.45, 0.40, 0.35], s, null, [0.5, 0.5]);
    const cornerPx = evaluatePipelineCpuPixel([0.45, 0.40, 0.35], s, null, [0.02, 0.02]);
    assert.ok(cornerPx[0] > centerPx[0], `La compensation cos⁴θ doit relever l'éclairement périphérique aux coins (${cornerPx[0]} > ${centerPx[0]})`);

    // 20c. Éphéméride Solaire & GPS hors-ligne + Smart Collection Heure Dorée / Heure Bleue
    const goldenIso = '2026-06-21T19:45:00.000Z';
    const ephem = computeSolarEphemerisFromCapture(goldenIso, 45.76, 4.84);
    assert.equal(typeof ephem.elevationDeg, 'number');
    assert.equal(typeof ephem.azimuthDeg, 'number');
    assert.ok(ephem.phaseLabel.length > 3);
    assert.ok(DEFAULT_SMART_COLLECTIONS.some((c) => c.id === 'smart_golden_blue_hour'));

    // 20d. Regroupement par Rafales temporelles & Élection Best Shot (Netteté + Yeux ouverts)
    const burstPhotos = [
        { id: 'b1', fileName: 'Portrait_01.DNG', capturedAt: 1700000000000, eyesClosed: true },
        { id: 'b2', fileName: 'Portrait_02.DNG', capturedAt: 1700000000400, eyesClosed: false },
        { id: 'b3', fileName: 'Portrait_03.DNG', capturedAt: 1700000000800, eyesClosed: false },
    ];
    const stacks = groupPhotosIntoBurstStacks(burstPhotos, 5000);
    assert.equal(stacks.length, 1);
    const election = electBestShotInBurst(stacks[0].photos, { b1: 95, b2: 88, b3: 72 });
    assert.equal(election.bestPhotoId, 'b2', 'Le cliché b1 ayant les yeux fermés doit être écarté au profit de b2 (yeux ouverts + netteté maximale)');

    // 20e. Atelier Calques Kalk : Motifs Procéduraux (Patn), Point de Fuite 3D, Focus Stack & Median Stack, Anamorphique 2.0×, Smart Guides & Artboards
    assert.ok(PROCEDURAL_PATTERNS.length >= 4);
    const patRgba = generateProceduralPatternRgba(16, 16, 'halftone-riso');
    assert.equal(patRgba.length, 16 * 16 * 4);

    const vpBuf = new Uint8Array(patRgba);
    applyVanishingPointPlaneProject(vpBuf, 16, 16, null, '#dfd57c');

    const layerSharpA = new Uint8Array(16 * 16 * 4);
    const layerSharpB = new Uint8Array(16 * 16 * 4);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const idx = (y * 16 + x) * 4;
            const vA = x < 8 ? ((x + y) % 2 === 0 ? 240 : 20) : 120;
            const vB = x >= 8 ? ((x + y) % 2 === 0 ? 240 : 20) : 120;
            layerSharpA[idx] = vA; layerSharpA[idx + 1] = vA; layerSharpA[idx + 2] = vA; layerSharpA[idx + 3] = 255;
            layerSharpB[idx] = vB; layerSharpB[idx + 1] = vB; layerSharpB[idx + 2] = vB; layerSharpB[idx + 3] = 255;
        }
    }
    const focusMerged = computeFocusStackMergedRgba([layerSharpA, layerSharpB], 16, 16);
    assert.equal(focusMerged.length, 16 * 16 * 4);

    const medianMerged = computeMedianStackMergedRgba([
        new Uint8Array(16 * 16 * 4).fill(100),
        new Uint8Array(16 * 16 * 4).fill(100),
        new Uint8Array(16 * 16 * 4).fill(250),
    ], 16, 16);
    assert.equal(medianMerged[0], 100, 'La pile Médiane Anti-Touristes doit éliminer l’intrus (250) et conserver le fond médian (100)');

    const anaBuf = new Uint8Array(16 * 16 * 4).fill(30);
    anaBuf[(8 * 16 + 8) * 4] = 255;
    anaBuf[(8 * 16 + 8) * 4 + 1] = 255;
    anaBuf[(8 * 16 + 8) * 4 + 2] = 255;
    applyAnamorphicCinemaFilter(anaBuf, 16, 16, 0.85, 0.25);
    assert.ok(anaBuf[(8 * 16 + 2) * 4 + 2] > 35, 'Le Streak Flare Anamorphique doit étirer une traînée bleue horizontale à travers la ligne du point lumineux');

    const snap = computeSmartAlignmentGuides(
        { id: 'l1', x: 52, y: 30, width: 100, height: 80 },
        200,
        140,
        6,
    );
    assert.equal(snap.snappedX, 50, 'Les Guides Magnétiques doivent aimanter le calque sur le centre X du canevas (50)');
    assert.ok(snap.guides.some((g) => g.axis === 'vertical'));

    const slices = sliceStudioArtboards({ width: 30, height: 10, artboardLayout: 'triptych-3' });
    assert.equal(slices.length, 3);
    assert.equal(slices[0].width, 10);

    // 20f. Aller-retour binaire .PSD de patternData (Patn), textData.curvedPath et artboardLayout
    const psdV080 = encodePsdDocument({
        width: 12,
        height: 8,
        compositeRgba: new Uint8Array(12 * 8 * 4).fill(128),
        artboardLayout: 'diptych-2',
        layers: [
            {
                name: 'Texture Risographie',
                kind: 'pattern',
                width: 12,
                height: 8,
                opacity: 0.75,
                visible: true,
                blendMode: 'overlay',
                rgba: new Uint8Array(12 * 8 * 4).fill(160),
                patternData: { patternId: 'halftone-riso', scale: 1.25 },
            },
            {
                name: 'Sceau Circulaire',
                kind: 'text',
                width: 12,
                height: 8,
                opacity: 1,
                visible: true,
                blendMode: 'source-over',
                rgba: new Uint8Array(12 * 8 * 4).fill(200),
                textData: {
                    text: 'KAONA STUDIO EDITION',
                    fontFamily: 'Inter',
                    fontSize: 36,
                    color: '#f0b938',
                    curvedPath: 'circle-seal',
                },
            },
        ],
    });
    const decV080 = decodePsdDocument(psdV080);
    assert.equal(decV080.artboardLayout, 'diptych-2');
    assert.equal(decV080.layers[0].kind, 'pattern');
    assert.equal(decV080.layers[0].patternData.patternId, 'halftone-riso');
    assert.equal(decV080.layers[1].textData.curvedPath, 'circle-seal');
});

// 21. Vérification des 12 nouveautés v0.9.0 + Menus Contextuels Natifs (Négatif C-41, Séparation Fréquences Portrait & Kalk Linear-Light, Relighting 2.5D, Champ Plat, Face-Focus, Portfolio HTML5, Seam Carving, Normal Map PBR, Pinceau Mélangeur, Symétrie Mandala 8×, Color Lookup .PSD clup & Animation GIF89a)
test('21. Nouveautés v0.9.0 & Clic Droit Natif : Négatif C-41, Séparation Fréquences BF+HF, Relighting 2.5D, Champ Plat, Portfolio HTML5, Seam Carving, Normal Map PBR, Mixer Brush, Mandala 8×, clup .PSD & GIF89a', () => {
    assert.equal(typeof openContextMenu, 'function');
    assert.equal(typeof closeContextMenu, 'function');
    assert.equal(typeof openTextInputContextMenu, 'function');

    // 21a. Inversion de Négatif Argentique C-41 & Échantillonnage Masque Orange + Relighting 2.5D + Champ Plat
    const negScan = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i++) {
        negScan[i * 4] = 225;
        negScan[i * 4 + 1] = 135;
        negScan[i * 4 + 2] = 75;
        negScan[i * 4 + 3] = 255;
    }
    const baseMask = sampleFilmBaseOrangeMask(negScan, 16, 16);
    assert.ok(Array.isArray(baseMask.baseRgb) && baseMask.baseRgb[0] > baseMask.baseRgb[1] && baseMask.baseRgb[1] > baseMask.baseRgb[2], 'La bordure C-41 échantillonnée doit présenter la dominante orange R > G > B');

    const sNeg = defaultDevelopSettings();
    sNeg.filmNegative = { enabled: true, stock: 'c41_warm', baseRgb: baseMask.baseRgb, densityGamma: 1.0, orangeMaskRemoval: 90 };
    sNeg.depthRelight = { enabled: true, nearLight: 45, farLight: -25, depthWarmth: 30, splitPlane: 0.55 };
    sNeg.transform.flatFieldCast = 60;
    sNeg.skinFrequencyHeal = 55;
    sNeg.skinPoreMicroDetail = 25;
    const posPx = evaluatePipelineCpuPixel([0.35, 0.22, 0.14], sNeg, null, [0.1, 0.75]);
    assert.ok(posPx[0] > 0.05 && posPx[1] > 0.05 && posPx[2] > 0.05, 'Le pixel négatif sombre doit être inversé en positif lumineux équilibré');

    const depthRes = computeSceneDepthMap(negScan, 16, 16);
    assert.equal(depthRes.depth.length, 16 * 16);
    const faceFocus = detectFaceFocusCenter(negScan, 16, 16);
    assert.ok(faceFocus.x >= 0 && faceFocus.x <= 1);
    assert.equal(typeof faceFocus.confidence, 'number');

    // 21b. Séparation de Fréquences BF + HF en mode Linear Light (reconstruction mathématiquement exacte)
    const portraitRgba = new Uint8Array(16 * 16 * 4);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const idx = (y * 16 + x) * 4;
            portraitRgba[idx] = Math.min(255, 80 + x * 8 + ((x + y) % 2) * 14);
            portraitRgba[idx + 1] = Math.min(255, 60 + y * 7 + ((x * 3) % 5) * 6);
            portraitRgba[idx + 2] = Math.min(255, 50 + (x + y) * 4);
            portraitRgba[idx + 3] = 255;
        }
    }
    const freqSep = createFrequencySeparationLayers({
        width: 16,
        height: 16,
        activeLayerId: 'base-portrait',
        layers: [
            { id: 'base-portrait', name: 'Portrait', kind: 'raster', width: 16, height: 16, rgba: portraitRgba },
        ],
    }, 2);
    assert.ok(freqSep && freqSep.lowLayer && freqSep.highLayer);
    const recomposed = compositeLayersCpu({
        width: 16,
        height: 16,
        layers: [
            { kind: 'raster', width: 16, height: 16, opacity: 1, visible: true, blendMode: 'source-over', rgba: freqSep.lowLayer.rgba },
            { kind: 'raster', width: 16, height: 16, opacity: 1, visible: true, blendMode: freqSep.highLayer.blendMode, rgba: freqSep.highLayer.rgba },
        ],
    });
    let maxDiff = 0;
    for (let i = 0; i < portraitRgba.length; i += 4) {
        maxDiff = Math.max(
            maxDiff,
            Math.abs(recomposed[i] - portraitRgba[i]),
            Math.abs(recomposed[i + 1] - portraitRgba[i + 1]),
            Math.abs(recomposed[i + 2] - portraitRgba[i + 2]),
        );
    }
    assert.ok(maxDiff <= 2, `La recombinaison BF + HF Linear Light doit être sans perte (écart max <= 2/255, obtenu ${maxDiff})`);

    // 21c. Seam Carving Content-Aware Scale, Normal Map PBR, Pinceau Mélangeur & Symétrie Mandala 8×
    const caScaled = applyContentAwareScaleRgba(portraitRgba, 16, 16, 0.75);
    assert.equal(caScaled.width, 12);
    assert.equal(caScaled.rgba.length, 12 * 16 * 4);

    const normalMap = generateNormalMapFromRgba(portraitRgba, 16, 16, 3.0);
    assert.equal(normalMap.length, 16 * 16 * 4);
    assert.ok(normalMap[2] >= 128, 'La composante Z (canal Bleu) d’une Normal Map Tangent-Space doit pointer vers Z+ (>= 128)');

    const mixerBuf = new Uint8Array(portraitRgba);
    const reservoir = applyMixerBrushDab(mixerBuf, 16, 16, 8, 8, 4, [240, 120, 40, 255], null, 0.55);
    assert.equal(typeof reservoir.r, 'number');
    assert.equal(reservoir.initialized, true);

    const mandalaPts = computeSymmetryStrokePoints(12, 6, 16, 16, 'mandala-8');
    assert.equal(mandalaPts.length, 8, 'Le mode Mandala Radial 8× doit générer 8 tracés synchrones');

    const hitList = findLayersAtCanvasPoint({
        width: 16,
        height: 16,
        layers: [
            { id: 'bg', name: 'Fond', visible: true, kind: 'raster', x: 0, y: 0, width: 16, height: 16, rgba: portraitRgba },
        ],
    }, 8, 8);
    assert.equal(hitList.length, 1);
    assert.equal(hitList[0].id, 'bg');

    // 21d. Calque de réglage Color Lookup 3D (clup) + Mode Linear Light (lLit) en aller-retour binaire .PSD
    const [lutR, lutG, lutB] = applyAdjustmentToPixel(180, 120, 90, { adjustmentType: 'color-lookup', lutPreset: 'teal-orange', intensity: 90 });
    assert.ok(lutR >= 0 && lutG >= 0 && lutB >= 0);

    const psdV090 = encodePsdDocument({
        width: 8,
        height: 8,
        compositeRgba: new Uint8Array(8 * 8 * 4).fill(128),
        layers: [
            {
                name: 'Hautes Fréquences',
                kind: 'raster',
                width: 8,
                height: 8,
                opacity: 1,
                visible: true,
                blendMode: 'linear-light',
                rgba: new Uint8Array(8 * 8 * 4).fill(128),
            },
            {
                name: 'Correspondance Couleur Teal & Orange',
                kind: 'adjustment',
                width: 8,
                height: 8,
                opacity: 0.9,
                visible: true,
                blendMode: 'source-over',
                adjustment: { adjustmentType: 'color-lookup', lutPreset: 'teal-orange', intensity: 88 },
            },
        ],
    });
    const decV090 = decodePsdDocument(psdV090);
    assert.equal(decV090.layers[0].blendMode, 'linear-light');
    assert.equal(decV090.layers[1].adjustment.adjustmentType, 'color-lookup');
    assert.equal(decV090.layers[1].adjustment.lutPreset, 'teal-orange');
    assert.equal(decV090.layers[1].adjustment.intensity, 88);

    // 21e. Export Portfolio Web HTML5 autonome & Encodeur GIF89a LZW multi-images
    const galleryHtml = buildStandaloneWebGalleryHtml({
        title: 'Série Nocturne Kaona',
        subtitle: 'Sélection Éditoriale',
        author: 'Alex Martin',
        theme: 'obsidian',
        photos: [
            { id: 'p1', fileName: 'Aube Dorée', dataUrl: 'data:image/jpeg;base64,/9j/4AAQ', camera: 'Leica Q3', exif: '28mm · f/1.7 · ISO 100', look: 'Argentique', rating: 5 },
        ],
    });
    assert.ok(galleryHtml.includes('<!DOCTYPE html>') && galleryHtml.includes('Série Nocturne Kaona'));

    const f1 = new Uint8Array(8 * 8 * 4).fill(40);
    const f2 = new Uint8Array(8 * 8 * 4).fill(210);
    for (let i = 3; i < f1.length; i += 4) { f1[i] = 255; f2[i] = 255; }
    const gifBytes = encodeAnimatedGif89a({ width: 8, height: 8, framesRgba: [f1, f2], delayMs: 250, loop: 0 });
    const gifInfo = decodeGifHeaderInfo(gifBytes);
    assert.equal(gifInfo.valid, true);
    assert.equal(gifInfo.signature, 'GIF89a');
    assert.equal(gifInfo.width, 8);
    assert.equal(gifInfo.height, 8);
    assert.equal(gifInfo.frameCount, 2);
});

// 22. Vérification du Pack Étendu Kaona Suite 15 Langues (kaona:locale, Anglais par défaut, RTL Arabe & Bouton Signaler un bug)
test('22. Pack Étendu 15 Langues (kaona:locale) : Anglais par défaut, détection auto OS/NSIS, RTL Arabe & Bouton Signaler un bug', () => {
    assert.equal(LANG_STORAGE_KEY, 'kaona:locale');
    assert.equal(SUPPORTED_LANGUAGES.length, 15);
    assert.equal(SUPPORTED_LANGUAGES[0].code, 'en', 'La langue par défaut n°1 doit être l’anglais (en)');

    // Fallback strict vers l'anglais quand aucune locale supportée n'est détectée
    assert.equal(resolveAppLanguage('auto', []), 'en');
    assert.equal(resolveAppLanguage('auto', ['fi-FI', 'da-DK']), 'en');

    // Détection automatique des 15 langues officielles Kaona Suite
    assert.equal(matchSupportedLocale('fr-FR'), 'fr');
    assert.equal(matchSupportedLocale('en-GB'), 'en');
    assert.equal(matchSupportedLocale('es-MX'), 'es');
    assert.equal(matchSupportedLocale('de-DE'), 'de');
    assert.equal(matchSupportedLocale('it-IT'), 'it');
    assert.equal(matchSupportedLocale('pt-BR'), 'pt');
    assert.equal(matchSupportedLocale('nl-NL'), 'nl');
    assert.equal(matchSupportedLocale('pl-PL'), 'pl');
    assert.equal(matchSupportedLocale('tr-TR'), 'tr');
    assert.equal(matchSupportedLocale('ru-RU'), 'ru');
    assert.equal(matchSupportedLocale('ar-SA'), 'ar');
    assert.equal(matchSupportedLocale('sv-SE'), 'sv');
    assert.equal(matchSupportedLocale('ja-JP'), 'ja');
    assert.equal(matchSupportedLocale('ko-KR'), 'ko');
    assert.equal(matchSupportedLocale('zh-CN'), 'zh');

    assert.equal(resolveAppLanguage('auto', ['fr-FR']), 'fr');
    assert.equal(resolveAppLanguage('auto', ['sv-SE']), 'sv');
    assert.equal(resolveAppLanguage('auto', ['ar-EG']), 'ar');
    assert.equal(resolveAppLanguage('auto', ['ja_JP.UTF-8']), 'ja');
    assert.equal(resolveAppLanguage('es', ['fr-FR']), 'es');

    // Initialisation i18n & bascule de langue en direct + traduction du bouton Signaler un bug dans les 15 langues
    initI18n('uk-UA'); // non supporté -> doit tomber en anglais par défaut !
    assert.equal(getCurrentLanguage(), 'en');
    assert.equal(t('topbar.facet.darkroom', {}, 'en'), 'Develop');
    assert.equal(t('topbar.facet.darkroom', {}, 'fr'), 'Develop');
    assert.equal(t('topbar.facet.darkroom', {}, 'ja'), '現像ルーム');
    assert.equal(t('bug.button', {}, 'en'), 'Report a Bug');
    assert.equal(t('bug.button', {}, 'fr'), 'Signaler un bug');
    for (const l of SUPPORTED_LANGUAGES) {
        const label = t('bug.button', {}, l.code);
        assert.ok(typeof label === 'string' && label.length >= 2, `Traduction bug.button manquante pour ${l.code}`);
    }

    assert.equal(translateUiText('RÉGLAGES DE BASE', 'en'), 'BASIC ADJUSTMENTS');
    assert.equal(translateUiText('RÉGLAGES DE BASE', 'es'), 'AJUSTES BÁSICOS');
    assert.equal(translateUiText('RÉGLAGES DE BASE', 'de'), 'GRUNDEINSTELLUNGEN');
    assert.equal(translateUiText('RÉGLAGES DE BASE', 'fr'), 'RÉGLAGES DE BASE');

    setLanguagePreference('fr');
    assert.equal(getCurrentLanguage(), 'fr');
    setLanguagePreference('auto');

    // Vérifier aussi la configuration multilingue 15 langues de l'installateur NSIS dans tauri.conf.json
    const tauriConf = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    assert.equal(tauriConf.version, '2.4.1');
    const nsisLangs = tauriConf.bundle?.windows?.nsis?.languages || [];
    assert.equal(nsisLangs.length, 15, 'L’installateur NSIS doit inclure les 15 langues officielles Kaona Suite');
    assert.equal(nsisLangs[0], 'English', 'L’installateur Windows NSIS doit avoir English en premier fallback par défaut');
    assert.ok(nsisLangs.includes('French') && nsisLangs.includes('Arabic') && nsisLangs.includes('Turkish') && nsisLangs.includes('Russian') && nsisLangs.includes('Swedish'));
    assert.equal(typeof localizeDomTree, 'function');
    assert.equal(typeof openBugReportModal, 'function');
    assert.equal(typeof openDeletePhotosModal, 'function');
});

// 23. Vérification de Kaona Darkroom v1.0.0 : Single-Instance & Onglets Multi-Projets .PSD, Suppression Transparente, A3 Débruitage Spectral + Super-Résolution 2×, B6 Pinceau d'Historique, B7 Fluidité Visage, B8 Bokeh 6/8/9 Lamelles, B9 Vectorisation SVG & B10 Export Multi-Échelles
test('23. Kaona Darkroom v1.0.0 : Onglets Multi-Projets .PSD, A3 Débruitage Spectral + Super-Res 2×, B6 History Brush, B7 Fluidité Visage, B8 Bokeh 6/8/9 Lamelles, B9 Vectorisation SVG & B10 Multi-Scale Export', () => {
    assert.equal(typeof openFaceWarpAndBokehModal, 'function');
    assert.equal(typeof openMultiScaleExportModal, 'function');

    // 23a. Onglets Multi-Projets indépendants dans une seule instance
    const p1 = createInitialStudioState();
    const p2 = createInitialStudioState();
    assert.ok(p1.id && p2.id && p1.id !== p2.id, 'Chaque projet ouvert dans l’Atelier Calques doit posséder un identifiant d’onglet unique');

    // 23b. A3 : Débruitage Spectral Multi-Échelle À-Trous YCbCr + Super-Résolution 2×
    const noisy = new Uint8Array(16 * 16 * 4);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const idx = (y * 16 + x) * 4;
            const base = x < 8 ? 60 : 200; // Bord vertical franc à x=8 à préserver !
            const chromaSpeckle = ((x + y) % 2 === 0) ? 28 : -28;
            noisy[idx] = Math.max(0, Math.min(255, base + chromaSpeckle));
            noisy[idx + 1] = base;
            noisy[idx + 2] = Math.max(0, Math.min(255, base - chromaSpeckle));
            noisy[idx + 3] = 255;
        }
    }
    const denoised = applySpectralWaveletDenoiseRgba(new Uint8Array(noisy), 16, 16, {
        enabled: true,
        lumaWavelet: 55,
        chromaWavelet: 85,
        microTexturePreserve: 70,
    });
    const chromaDiffBefore = Math.abs(noisy[(4 * 16 + 2) * 4] - noisy[(4 * 16 + 2) * 4 + 2]);
    const chromaDiffAfter = Math.abs(denoised[(4 * 16 + 2) * 4] - denoised[(4 * 16 + 2) * 4 + 2]);
    assert.ok(chromaDiffAfter < chromaDiffBefore, `Le débruitage en ondelettes YCbCr doit réduire le bruit chromatique haute ISO (${chromaDiffAfter} < ${chromaDiffBefore})`);
    assert.ok(denoised[(4 * 16 + 12) * 4 + 1] - denoised[(4 * 16 + 3) * 4 + 1] > 100, 'Le contour franc vertical doit rester net après débruitage À-Trous');

    const sr2x = upscaleSuperResolution2x(denoised, 16, 16, { edgeSharpness: 0.5 });
    assert.equal(sr2x.width, 32);
    assert.equal(sr2x.height, 32);
    assert.equal(sr2x.rgba.length, 32 * 32 * 4);

    // 23c. B6 : Pinceau d'Historique (restauration locale d'un instantané)
    const curBuf = new Uint8Array(16 * 16 * 4).fill(30);
    const snapBuf = new Uint8Array(16 * 16 * 4).fill(220);
    for (let i = 3; i < curBuf.length; i += 4) { curBuf[i] = 255; snapBuf[i] = 255; }
    applyHistoryBrushDab(curBuf, snapBuf, 16, 16, 8, 8, 5, 80, 1.0);
    assert.ok(curBuf[(8 * 16 + 8) * 4] > 190, 'Le Pinceau d’Historique doit restaurer les pixels de l’instantané au centre du coup de pinceau');
    assert.equal(curBuf[0], 30, 'Les pixels hors du rayon du Pinceau d’Historique doivent rester intacts');

    // 23d. B7 : Fluidité Visage Paramétrique (C²)
    const faceBuf = new Uint8Array(24 * 24 * 4);
    for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
            const idx = (y * 24 + x) * 4;
            faceBuf[idx] = x * 10;
            faceBuf[idx + 1] = y * 10;
            faceBuf[idx + 2] = 140;
            faceBuf[idx + 3] = 255;
        }
    }
    const warpedFace = applyFaceWarpRgba(new Uint8Array(faceBuf), 24, 24, {
        eyeSize: 35,
        eyeDistance: 12,
        noseWidth: -20,
        smile: 30,
        jawline: -25,
    });
    assert.equal(warpedFace.length, 24 * 24 * 4);
    assert.equal(warpedFace[3], 255);

    // 23e. B8 : Galerie de Flou Optique & Bokeh Polygonal 6/8/9 Lamelles
    const bokehBuf = new Uint8Array(24 * 24 * 4).fill(20);
    for (let i = 3; i < bokehBuf.length; i += 4) bokehBuf[i] = 255;
    // Point spéculaire lumineux en périphérie (hors zone nette d'iris)
    const specIdx = (3 * 24 + 3) * 4;
    bokehBuf[specIdx] = 255; bokehBuf[specIdx + 1] = 245; bokehBuf[specIdx + 2] = 200;
    applyOpticalBokehBlurGalleryRgba(bokehBuf, 24, 24, {
        mode: 'iris',
        radius: 4,
        blades: 8,
        specularBoost: 75,
        focusRadius: 0.25,
    });
    assert.ok(bokehBuf[(3 * 24 + 5) * 4] > 25, 'Le noyau polygonal à 8 lamelles doit étaler l’éclat spéculaire sur les pixels voisins');

    // 23f. B9 : Vectorisation Intelligente « Sélection / Silhouette → Tracé Bézier .SVG »
    const silMask = new Uint8Array(24 * 24);
    for (let y = 6; y <= 17; y++) {
        for (let x = 6; x <= 17; x++) {
            silMask[y * 24 + x] = 255;
        }
    }
    const vecSvg = vectorizeMaskToSvgPath(silMask, 24, 24, { tolerance: 1.2, strokeColor: '#dfd57c' });
    assert.ok(vecSvg.contoursCount >= 1, 'Au moins un contour fermé doit être extrait');
    assert.ok(vecSvg.pathD.startsWith('M ') && vecSvg.pathD.includes('C '), 'Le tracé vectorisé doit contenir des courbes de Bézier cubiques SVG (M ... C ...)');
    assert.ok(vecSvg.svgMarkup.includes('<svg') && vecSvg.svgMarkup.includes('<path'));

    // 23g. B10 : Exporteur d'Actifs Multi-Échelles (@1x / @2x / @3x) & Tranches
    const jobs = planMultiScaleAssetExports({
        docName: 'Kaona Studio Showcase.psd',
        width: 960,
        height: 640,
        scales: [1, 2, 3],
        formats: ['webp', 'png'],
        slices: [
            { id: 's1', label: 'hero', x: 0, y: 0, width: 480, height: 640 },
            { id: 's2', label: 'detail', x: 480, y: 0, width: 480, height: 640 },
        ],
    });
    assert.equal(jobs.length, 2 * 3 * 2, '2 tranches × 3 échelles (@1x/@2x/@3x) × 2 formats (.webp/.png) = 12 fichiers planifiés');
    const hero2xWebp = jobs.find((j) => j.sliceLabel === 'hero' && j.scale === 2 && j.format === 'webp');
    assert.ok(hero2xWebp && hero2xWebp.outWidth === 960 && hero2xWebp.outHeight === 1280);

    // 23h. Vérification directe du fichier réel « Kaona Studio Showcase.psd » sur le Bureau s'il est présent
    const desktopPsdPath = 'C:\\Users\\demo\\Desktop\\Kaona Studio Showcase.psd';
    if (fs.existsSync(desktopPsdPath)) {
        const rawPsd = new Uint8Array(fs.readFileSync(desktopPsdPath));
        const decodedShowcase = decodePsdDocument(rawPsd);
        assert.ok(decodedShowcase.width > 0 && decodedShowcase.height > 0, 'Dimensions du PSD Bureau valides');
        assert.ok(decodedShowcase.layers.length >= 2, `Le PSD Kaona Studio Showcase doit décoder ses calques (${decodedShowcase.layers.length} trouvés)`);
    }

    // Vérifier aussi que la dépendance single-instance et l'absence d'URL Discord brute sont respectées
    const cargoToml = fs.readFileSync(path.join(rootDir, 'src-tauri', 'Cargo.toml'), 'utf8');
    assert.ok(cargoToml.includes('tauri-plugin-single-instance'), 'tauri-plugin-single-instance doit être déclaré dans Cargo.toml');
    const modalsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'modals.js'), 'utf8');
    assert.ok(modalsSrc.includes("serviceUrl('os', '/api/kaona-os/bug-report')"), 'Le bouton bug doit cibler le relais Kaona OS configuré');
    assert.ok(!modalsSrc.includes('discord.com/api/webhooks'), 'Aucune URL brute de webhook Discord ne doit figurer dans le code client');
});

// 24. Vague 1 (v1.1) : Rendu Cinéma AgX/Filmic + False Color IRE, Saturation Soustractive ColorSlice (Helmholtz-Kohlrausch), Look Sampler Photo & Vidéo -> LUT .cube 33³ Kaona Create, Épingles auto-sélectifs (modes de fusion + booléens), Historique Non-Linéaire en Arbre, Dosage Preset 0–200%, Copie Sélective & Recherche Structurée
test('24. Vague 1 (v1.1) : AgX/Filmic + False Color IRE, ColorSlice CMY, Look Sampler Photo/Vidéo -> .cube 33³, Épingles & Masques Booléens, Arbre Historique & Recherche Structurée', () => {
    assert.equal(typeof openLookSamplerModal, 'function');
    assert.equal(typeof openSelectiveCopyModal, 'function');
    assert.ok(CINEMA_TONE_MODES.length >= 3);
    assert.ok(RETOUCH_PIN_BLEND_MODES.length >= 7);

    // 24a. Rendu Tonal Cinéma AgX & False Color IRE
    const neonLed = [0.99, 0.05, 0.92];
    const agxOut = applyCinemaToneMapRgb(neonLed[0], neonLed[1], neonLed[2], {
        mode: 'agx',
        punch: 15,
        highlightRoll: 80,
    });
    assert.ok(agxOut[1] > neonLed[1], `AgX inset doit adoucir le clipping LED vers un éclat organique (${agxOut[1]} > ${neonLed[1]})`);
    const ireClip = mapLumaToFalseColorRgb(0.99);
    assert.ok(ireClip[0] > 200 && ireClip[1] < 80, 'Zone 98-100 IRE écrêtée doit s’afficher en rouge alerte cinéma');
    const fcBuf = new Uint8Array(8 * 8 * 4).fill(250);
    const fcOverlay = computeFalseColorIreOverlay(fcBuf, 8, 8);
    assert.equal(fcOverlay.length, 8 * 8 * 4);

    // 24b. Saturation Soustractive Argentique ColorSlice (effet Helmholtz-Kohlrausch : saturé = plus dense/profond)
    const skyBlue = [0.45, 0.62, 0.88];
    const lumaBefore = 0.2126 * skyBlue[0] + 0.7152 * skyBlue[1] + 0.0722 * skyBlue[2];
    const subOut = applySubtractiveColorSliceRgb(skyBlue[0], skyBlue[1], skyBlue[2], {
        enabled: true,
        density: 75,
        hkWeight: 80,
        skinProtect: 50,
    });
    const lumaAfter = 0.2126 * subOut[0] + 0.7152 * subOut[1] + 0.0722 * subOut[2];
    assert.ok(lumaAfter < lumaBefore, `La densité soustractive CMY doit approfondir la luminance des teintes riches (${lumaAfter.toFixed(3)} < ${lumaBefore.toFixed(3)})`);

    // 24c. Look Sampler (Steal the Look) Photo + Multi-Frames Vidéo -> Transfert Oklab & Cuisson LUT 3D .cube (33³)
    const refFrame1 = new Uint8Array(16 * 16 * 4);
    const refFrame2 = new Uint8Array(16 * 16 * 4);
    const targetImg = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i++) {
        const isHi = i >= 128;
        // Look cinéma Teal (ombres) & Ambre (hautes lumières)
        refFrame1[i * 4] = isHi ? 235 : 22;
        refFrame1[i * 4 + 1] = isHi ? 175 : 68;
        refFrame1[i * 4 + 2] = isHi ? 95 : 88;
        refFrame1[i * 4 + 3] = 255;

        refFrame2[i * 4] = isHi ? 242 : 18;
        refFrame2[i * 4 + 1] = isHi ? 182 : 74;
        refFrame2[i * 4 + 2] = isHi ? 88 : 94;
        refFrame2[i * 4 + 3] = 255;

        // Cible neutre grise
        const g = isHi ? 190 : 55;
        targetImg[i * 4] = g; targetImg[i * 4 + 1] = g; targetImg[i * 4 + 2] = g; targetImg[i * 4 + 3] = 255;
    }
    const dna1 = analyzeReferenceColorDna(refFrame1, 16, 16, { label: 'Frame 1' });
    const dna2 = analyzeReferenceColorDna(refFrame2, 16, 16, { label: 'Frame 2' });
    const mergedVideoDna = mergeMultipleFramesColorDna([dna1, dna2], 'Blade Runner Scene');
    assert.equal(mergedVideoDna.label, 'Blade Runner Scene');
    const graded = applyLookTransferToRgba(targetImg, 16, 16, mergedVideoDna, { strength: 90, lumaStrength: 60 });
    assert.ok(graded[2] > graded[0], 'Les ombres grises doivent hériter de la teinte Teal (B > R) de la référence vidéo');
    assert.ok(graded[200 * 4] > graded[200 * 4 + 2], 'Les hautes lumières doivent hériter de l’ambre chaud (R > B)');
    const cubeText = bakeLookTransferToCubeLut(mergedVideoDna, { size: 17, strength: 85, title: 'Kaona Shared Look' });
    const parsedSharedLut = CubeLUT.parse(cubeText, 'Kaona Shared Look');
    assert.equal(parsedSharedLut.dimension, 17);

    // 24d. Épingles de retouche auto-sélectives + Modes de fusion (Overlay/Screen) + Masques Booléens
    const upImg = new Uint8Array(16 * 16 * 4).fill(120);
    for (let i = 3; i < upImg.length; i += 4) upImg[i] = 255;
    const pt1 = createDefaultRetouchPin({ x: 0.5, y: 0.5, radius: 0.45, exposure: 1.1, blendMode: 'screen', combineMode: 'add' });
    const pt2 = createDefaultRetouchPin({ x: 0.5, y: 0.5, radius: 0.15, exposure: -0.5, blendMode: 'multiply', combineMode: 'intersect' });
    const upOut = applyRetouchPinStackToRgba(upImg, 16, 16, [pt1, pt2]);
    assert.notEqual(upOut[(8 * 16 + 8) * 4], 120, 'La pile d’épingles doit moduler localement le centre de l’image');

    // 24e. Historique Non-Linéaire en Arbre (Copy-on-Write sans écrasement de branche)
    const tree = createBranchingHistoryTree();
    const mockStudio = {
        width: 8,
        height: 8,
        activeLayerId: 'l1',
        layers: [{ id: 'l1', name: 'Fond', kind: 'raster', width: 8, height: 8, opacity: 1, visible: true, blendMode: 'source-over', _pixelRev: 1, rgba: new Uint8Array(8 * 8 * 4).fill(50) }],
    };
    const rootNode = pushBranchingHistoryNode(tree, mockStudio, 'Ouverture');
    mockStudio.layers[0]._pixelRev = 2;
    mockStudio.layers[0].rgba = new Uint8Array(8 * 8 * 4).fill(140);
    const branchANode = pushBranchingHistoryNode(tree, mockStudio, 'Virage Chaud');
    // Retour à la racine puis nouvelle modification -> doit créer automatiquement une Branche B !
    checkoutHistoryTreeNode(tree, mockStudio, rootNode.id);
    assert.equal(mockStudio.layers[0].rgba[0], 50);
    mockStudio.layers[0]._pixelRev = 3;
    mockStudio.layers[0].rgba = new Uint8Array(8 * 8 * 4).fill(220);
    const branchBNode = pushBranchingHistoryNode(tree, mockStudio, 'Noir & Blanc');
    const branches = getHistoryTreeBranches(tree);
    assert.equal(branches.length, 2, 'Revenir en arrière puis éditer doit créer une 2e branche sans effacer la 1re');
    checkoutHistoryTreeNode(tree, mockStudio, branchANode.id);
    assert.equal(mockStudio.layers[0].rgba[0], 140, 'La Branche A reste intacte et restaurable à tout moment');
    checkoutHistoryTreeNode(tree, mockStudio, branchBNode.id);
    assert.equal(mockStudio.layers[0].rgba[0], 220, 'La Branche B est également préservée');

    // 24f. Dosage Preset 0–200%, Copie Sélective & Recherche Structurée
    const baseS = defaultDevelopSettings();
    const targetS = defaultDevelopSettings();
    targetS.exposure = 1.0;
    targetS.contrast = 40;
    const scaled150 = scaleDevelopSettingsByAmount(baseS, targetS, 150);
    assert.ok(Math.abs(scaled150.exposure - 1.5) < 1e-6 && scaled150.contrast === 60, 'Dosage Preset à 150% doit amplifier proportionnellement les deltas');
    const subset = copyDevelopSettingsSubset(targetS, ['light']);
    assert.equal(subset.exposure, 1.0);
    assert.equal(subset.grain, undefined, 'Les groupes non cochés ne doivent pas être copiés');

    const tokens = parseStructuredPhotoQuery('rating:>=4 flag:pick iso:>800 camera:sony nocturne');
    assert.equal(matchesStructuredPhotoQuery({
        rating: 5, flag: 'pick', iso: 1600, camera: 'Sony A7RV', fileName: 'Ruelle_Nocturne.ARW',
    }, tokens), true);
    assert.equal(matchesStructuredPhotoQuery({
        rating: 3, flag: 'pick', iso: 1600, camera: 'Sony A7RV', fileName: 'Ruelle_Nocturne.ARW',
    }, tokens), false);
});

// 25. Vague 2 (v1.2) : 27 Modes de Fusion + Fond % + Masques d'Écrêtage PSD, Pool d'Objets Dynamiques Dédupliqué + Displacement Map, Packs Adobe (.ABR / .ACO / .ASL + Créer Pinceau), Typographie Pro (Crénage Optique + 15 Warp Text), Éclairage 3D Relief + Shaders & Morphologie de Sélection
test('25. Vague 2 (v1.2) : 27 Blend Modes + Fond % + Écrêtage, SmartObjectPool RAM + Displacement, Packs .ABR/.ACO + Custom Brush, Crénage Optique + 15 Warp Text, 3D Bump Lighting & Morphologie Sélection', () => {
    // 25a. 27 Modes de fusion + Fond % (Fill Opacity) + Groupe d'écrêtage binaire .PSD
    assert.equal(BLEND_MODES_27.length, 27);
    const divRgb = blendRgbPixels27(0.4, 0.25, 0.1, 0.5, 0.5, 0.5, 'divide');
    assert.ok(Math.abs(divRgb[0] - 0.8) < 1e-5 && Math.abs(divRgb[1] - 0.5) < 1e-5, 'Le mode Divide doit éclaircir le rapport base/source (0.4 / 0.5 = 0.8)');
    const subRgb = blendRgbPixels27(0.8, 0.6, 0.4, 0.3, 0.2, 0.1, 'subtract');
    assert.ok(Math.abs(subRgb[0] - 0.5) < 1e-5 && Math.abs(subRgb[1] - 0.4) < 1e-5);

    const psdClip = encodePsdDocument({
        width: 8,
        height: 8,
        compositeRgba: new Uint8Array(8 * 8 * 4).fill(128),
        layers: [
            { name: 'Base Silhouette', kind: 'raster', width: 8, height: 8, opacity: 1, fillOpacity: 0.65, visible: true, blendMode: 'source-over', clippingMask: false, rgba: new Uint8Array(8 * 8 * 4).fill(180) },
            { name: 'Texture Écrêtée', kind: 'raster', width: 8, height: 8, opacity: 0.9, fillOpacity: 0.5, visible: true, blendMode: 'vivid-light', clippingMask: true, rgba: new Uint8Array(8 * 8 * 4).fill(210) },
        ],
    });
    const decClip = decodePsdDocument(psdClip);
    assert.equal(decClip.layers[1].clippingMask, true, 'L’indicateur binaire d’écrêtage PSD (clipping=1) doit être préservé en aller-retour .PSD');
    assert.equal(decClip.layers[1].blendMode, 'vivid-light');
    assert.ok(Math.abs((decClip.layers[0].fillOpacity ?? 1) - 0.65) < 0.02, 'Fill Opacity (iOpa / Fond %) doit survivre à l’aller-retour .PSD');

    // 25b. Pool d'Objets Dynamiques dédupliqué en RAM + Displacement Map Mockup
    const pool = createSmartObjectPool();
    const sharedBuf = new Uint8Array(32 * 32 * 4).fill(200);
    const res = registerOrUpdateSmartResource(pool, { name: 'Logo_Client.psb', width: 32, height: 32, rgba: sharedBuf });
    const instances = [
        { id: 'i1', smartObject: true, smartResourceId: res.id },
        { id: 'i2', smartObject: true, smartResourceId: res.id },
        { id: 'i3', smartObject: true, smartResourceId: res.id },
    ];
    const savedBytes = estimateSmartPoolMemorySavingsBytes(instances, pool);
    assert.equal(savedBytes, 2 * 32 * 32 * 4, '3 instances liées au même SmartObjectPool doivent économiser exactement 2 tampons RGBA complets en RAM');
    const displaced = applyDisplacementMapRgba(sharedBuf, new Uint8Array(32 * 32 * 4).fill(90), 32, 32, { scaleX: 12, scaleY: 12 });
    assert.equal(displaced.length, 32 * 32 * 4);

    // 25c. Import/Export natif Adobe .ACO & .ABR (8BIM samp) + Définition de Pinceau + Dynamique Stylet
    const acoBytes = encodeAcoSwatches([
        { name: 'Or Kaona', hex: '#dfd57c' },
        { name: 'Bleu Nuit', hex: '#1d3557' },
    ]);
    const parsedSwatches = parseAcoSwatches(acoBytes);
    assert.equal(parsedSwatches.length, 2);
    assert.equal(parsedSwatches[0].name, 'Or Kaona');
    assert.equal(parsedSwatches[0].hex.toLowerCase(), '#dfd57c');

    const customBrush = createCustomBrushFromRgba(new Uint8Array(12 * 12 * 4).fill(40), 12, 12, { name: 'Pointe Craie' });
    const abrBytes = encodeAbrSampledBrush(customBrush);
    const parsedBrushes = parseAbrBrushes(abrBytes);
    assert.equal(parsedBrushes.length, 1);
    assert.equal(parsedBrushes[0].width, 12);
    assert.equal(parsedBrushes[0].height, 12);
    const dyn = computeStylusBrushDynamics(
        { pointerType: 'pen', pressure: 0.45, tiltX: 30, tiltY: 15 },
        40,
        100,
        { pressureControlsSize: true, pressureControlsOpacity: true },
    );
    assert.ok(dyn.isPen && dyn.size < 40 && dyn.opacity < 100, 'La pression stylet (pen) doit moduler le diamètre et l’opacité du pinceau');

    // 25d. Moteur Typographique Pro : Crénage Optique (« AV » resserré vs « HI » neutre) + 15 Enveloppes Warp Text
    assert.ok(TEXT_WARP_STYLES.length >= 15, 'Au moins 15 styles Warp Text doivent être disponibles');
    const kernAV = computeOpticalKerningAdjustments('AV', 'optical');
    const kernHI = computeOpticalKerningAdjustments('HI', 'optical');
    assert.ok(kernAV[0] < kernHI[0] && kernAV[0] < -0.02, `Le crénage optique doit resserrer la paire diagonale complémentaire "AV" (${kernAV[0].toFixed(3)} em < ${kernHI[0].toFixed(3)} em)`);
    const warpedTxt = applyTextWarpEnvelopeRgba(new Uint8Array(20 * 12 * 4).fill(180), 20, 12, { style: 'arc', bend: 55 });
    assert.equal(warpedTxt.length, 20 * 12 * 4);

    // 25e. Studio d'Éclairage 3D sur Relief (Bump Phong) + Shaders Procéduraux (Atkinson 1-bit & Kaléidoscope)
    const litBuf = applyStudio3dBumpLightingRgba(new Uint8Array(16 * 16 * 4).fill(140), 16, 16, {
        bumpStrength: 4.0,
        ambient: 0.25,
        lights: [{ type: 'spot', x: 0.25, y: 0.25, z: 0.6, color: '#ffcf87', intensity: 1.3 }],
    });
    assert.equal(litBuf.length, 16 * 16 * 4);
    assert.ok(PROCEDURAL_SHADER_PRESETS.length >= 6);
    const atkinson = applyProceduralShaderPresetRgba(litBuf, 16, 16, { presetId: 'atkinson-1bit', amount: 100 });
    assert.ok(atkinson[0] === 0 || atkinson[0] === 255, 'La trame rétro Atkinson 1-bit à 100% doit produire des pixels binaires nets 0 ou 255');

    // 25f. Morphologie de Sélection (Dilater, Contracter, Bordure & Opérations Booléennes)
    const maskA = new Uint8Array(16 * 16);
    const maskB = new Uint8Array(16 * 16);
    for (let y = 5; y <= 10; y++) {
        for (let x = 5; x <= 10; x++) maskA[y * 16 + x] = 255;
        for (let x = 8; x <= 13; x++) maskB[y * 16 + x] = 255;
    }
    const expanded = expandSelectionMask(maskA, 16, 16, 2);
    const contracted = contractSelectionMask(maskA, 16, 16, 1);
    const border = borderSelectionMask(maskA, 16, 16, 2);
    assert.equal(expanded[4 * 16 + 7], 255, 'Dilater de 2 px doit étendre le masque à y=4');
    assert.equal(contracted[5 * 16 + 5], 0, 'Contracter de 1 px doit éroder le bord à (5,5)');
    assert.equal(border[7 * 16 + 7], 0, 'Le centre intérieur profond d’une bordure de sélection doit être creux');
    const inter = combineBinaryMasksBoolean(maskA, maskB, 'intersect');
    assert.equal(inter[7 * 16 + 9], 255);
    assert.equal(inter[7 * 16 + 6], 0);
});

// 26. Vague 3 (v1.3) : Ultra HDR / XDR Gain Map (ISO 21496-1 + MPF), Épreuvage Écran ICC (acsp + Hors-Gamut), Assembleur Panorama + Boundary Warp, Ciel Nocturne & Étoiles, Recherche Visuelle pHash 64-bit & Chasseur de Doublons
test('26. Vague 3 (v1.3) : Ultra HDR ISO 21496-1 + MPF, Épreuvage ICC (acsp + Hors-Gamut), Panorama + Boundary Warp, Ciel Nocturne & Recherche Visuelle pHash 64-bit', () => {
    assert.equal(typeof openPanoramaAssistantModal, 'function');
    assert.equal(typeof openNightSkyAssistantModal, 'function');
    assert.ok(SOFT_PROOF_PROFILES.length >= 5);

    // 26a. Ultra HDR / XDR Gain Map (calcul logarithmique + injection conteneur JPEG XMP hdrgm + MPF)
    const hdrSrc = new Uint8Array(12 * 12 * 4);
    for (let i = 0; i < 12 * 12; i++) {
        const v = i < 72 ? 60 : 250; // Moitié sombre SDR, moitié spéculaire XDR
        hdrSrc[i * 4] = v; hdrSrc[i * 4 + 1] = v; hdrSrc[i * 4 + 2] = v; hdrSrc[i * 4 + 3] = 255;
    }
    const gm = computeUltraHdrGainMap(hdrSrc, 12, 12, { headroomStops: 2.5, highlightThreshold: 0.65, specularPunch: 75 });
    assert.equal(gm.gainMapGray[10], 0, 'Les tons sombres SDR ne doivent recevoir aucun gain XDR');
    assert.ok(gm.gainMapGray[100] > 180, 'Les hautes lumières spéculaires doivent recevoir un fort gain logarithmique ISO 21496-1');
    const fakePrimaryJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x04, 0x00, 0x01, 0xff, 0xd9]);
    const fakeGainJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const ultraBytes = encodeUltraHdrGainMapContainer(fakePrimaryJpeg, fakeGainJpeg, { headroomStops: 2.5 });
    const inspected = inspectUltraHdrGainMapContainer(ultraBytes);
    assert.equal(inspected.isUltraHdr, true, 'Le conteneur JPEG encodé doit embarquer les marqueurs XMP hdrgm ET CIPA MPF');
    assert.equal(inspected.headroomStops, 2.5);

    // 26b. Épreuvage Écran Papier & Encre ICC (inspection binaire `acsp` + alerte Hors-Gamut)
    const fakeIcc = new Uint8Array(160);
    const iccView = new DataView(fakeIcc.buffer);
    iccView.setUint32(0, 160, false);
    fakeIcc.set([0x43, 0x4d, 0x59, 0x4b], 16); // "CMYK"
    fakeIcc.set([0x4c, 0x61, 0x62, 0x20], 20); // "Lab "
    fakeIcc.set([0x61, 0x63, 0x73, 0x70], 36); // "acsp"
    const iccMeta = parseIccProfileSummary(fakeIcc);
    assert.equal(iccMeta.valid, true);
    assert.equal(iccMeta.colorSpace, 'CMYK');
    assert.equal(iccMeta.inferredPresetId, 'fogra39_cmyk');

    const proofBlack = applySoftProofSimulationRgb(0, 0, 0, { paperProfile: 'hahnemuhle_photo_rag', simulatePaperAndInk: true });
    assert.ok(proofBlack[0] > 0.03, 'Le noir profond sur papier coton mat Hahnemühle doit simuler la densité maximale d’encre Dmax');
    const proofNeon = applySoftProofSimulationRgb(0.0, 1.0, 0.95, { paperProfile: 'fogra39_cmyk', showGamutWarning: true });
    assert.ok(proofNeon[3] > 0.2, 'Un cyan fluo RVB doit être détecté Hors-Gamut en presse CMJN Fogra39');

    // 26c. Assembleur de Panoramas Multi-Vues + Boundary Warp sans bandes vides
    const leftView = new Uint8Array(24 * 16 * 4);
    const rightView = new Uint8Array(24 * 16 * 4);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 24; x++) {
            const worldX = x;
            const iL = (y * 24 + x) * 4;
            leftView[iL] = (worldX * 7 + y * 5) & 255; leftView[iL + 1] = 110; leftView[iL + 2] = 160; leftView[iL + 3] = 255;

            const worldX2 = x + 12; // Recouvrement de 50%
            const iR = (y * 24 + x) * 4;
            rightView[iR] = (worldX2 * 7 + y * 5) & 255; rightView[iR + 1] = 110; rightView[iR + 2] = 160; rightView[iR + 3] = 255;
        }
    }
    const pano = stitchPanoramaImages([
        { width: 24, height: 16, rgba: leftView },
        { width: 24, height: 16, rgba: rightView },
    ], { projection: 'cylindrical', boundaryWarp: 85, equalizeExposure: true });
    assert.ok(pano.width > 24 && pano.height >= 14, `Le panorama assemblé doit être plus large qu’une vue individuelle (${pano.width}×${pano.height})`);
    assert.equal(pano.rgba[3], 255, 'Le Boundary Warp doit étirer les coins pour ne laisser aucun pixel transparent aux angles');

    // 26d. Assistant Ciel Nocturne (retrait du dôme de pollution lumineuse sodium + empilement Filé d'Étoiles)
    const nightImg = new Uint8Array(16 * 16 * 4);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const idx = (y * 16 + x) * 4;
            nightImg[idx] = 95; nightImg[idx + 1] = 58; nightImg[idx + 2] = 28; nightImg[idx + 3] = 255; // Voile sodium orangé
        }
    }
    // Une étoile ponctuelle brillante
    nightImg[(4 * 16 + 8) * 4] = 250; nightImg[(4 * 16 + 8) * 4 + 1] = 250; nightImg[(4 * 16 + 8) * 4 + 2] = 255;
    const cleanSky = applyNightSkyEnhancementRgba(nightImg, 16, 16, { lightPollutionRemoval: 80, milkyWayStructure: 40, starReduction: 20 });
    assert.ok(cleanSky[(10 * 16 + 4) * 4] < 95, 'Le retrait de pollution lumineuse doit neutraliser la dominante orange urbaine du fond de ciel');
    const trails = stackStarTrailsRgba([
        { width: 16, height: 16, rgba: nightImg },
        { width: 16, height: 16, rgba: cleanSky },
    ], { cometFade: true });
    assert.equal(trails.rgba.length, 16 * 16 * 4);

    // 26e. Recherche Visuelle Hors-Ligne (pHash DCT 64-bit) & Chasseur de Quasi-Doublons
    const imgA = new Uint8Array(16 * 16 * 4);
    const imgA2 = new Uint8Array(16 * 16 * 4);
    const imgDiff = new Uint8Array(16 * 16 * 4);
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const idx = (y * 16 + x) * 4;
            const grad = x * 15;
            imgA[idx] = grad; imgA[idx + 1] = grad; imgA[idx + 2] = 100; imgA[idx + 3] = 255;
            imgA2[idx] = Math.min(255, grad + 2); imgA2[idx + 1] = grad; imgA2[idx + 2] = 102; imgA2[idx + 3] = 255;
            const inv = (15 - y) * 15;
            imgDiff[idx] = 200; imgDiff[idx + 1] = inv; imgDiff[idx + 2] = 20; imgDiff[idx + 3] = 255;
        }
    }
    const hA = computePhotoPerceptualHash(imgA, 16, 16);
    const hA2 = computePhotoPerceptualHash(imgA2, 16, 16);
    const hDiff = computePhotoPerceptualHash(imgDiff, 16, 16);
    const catalog = [
        { id: 'pA', ...hA },
        { id: 'pA2', ...hA2 },
        { id: 'pDiff', ...hDiff },
    ];
    const sim = findVisuallySimilarPhotos(catalog[0], catalog, { maxDistance: 12 });
    assert.ok(sim.some((r) => r.photo.id === 'pA2'), 'La variante quasi-identique doit ressortir en tête de la recherche par similitude pHash');
    const dupGroups = detectNearDuplicateGroups(catalog, { maxHamming: 6 });
    assert.equal(dupGroups.length, 1, 'Le chasseur de doublons doit regrouper pA et pA2 sans inclure pDiff');
});

// 27. Vague 4 (v1.6.0) : PDF 1.4 Multi-Pages (ISO/US/Japon L判・2L判・はがき), Diaporama, .lrcat, GPX + Géocodage Hors-Ligne, Visages XMP + Yeux Rouges/Pet-Eye, Canon .CR3 & JPEG XL
test('27. Vague 4 (v1.6.0) : Planches-Contacts PDF 1.4 + formats Japonais (L判, 2L判, はがき), Diaporama 60 fps, Recettes .lrcat, Géotagging .GPX Hors-Ligne, Visages XMP + Yeux Rouges/Pet-Eye, Canon .CR3 & .JXL', () => {
    // 27a. Formats papier internationaux & japonais + Générateur PDF 1.4 binaire multi-pages
    assert.ok(PRINT_PAPER_SIZES.length >= 20, 'Au moins 20 formats papier ISO / US / Photo / Japon doivent être disponibles');
    const lBan = resolvePaperSize('L判', 'portrait');
    assert.equal(lBan.widthMm, 89);
    assert.equal(lBan.heightMm, 127);
    const hagaki = resolvePaperSize('はがき', 'landscape');
    assert.equal(hagaki.widthMm, 148);
    assert.equal(hagaki.heightMm, 100);
    assert.ok(Math.abs(convertLengthUnits(25.4, 'mm', 'in') - 1) < 1e-6);

    const pkgPages = computePrintLayoutCells({ photoCount: 2, paper: '2l-ban', mode: 'picture_package' });
    assert.equal(pkgPages.length, 2);
    assert.ok(pkgPages[0].cells.length >= 5, 'Un Picture Package doit contenir 1 grand + 2 moyens + petits tirages sur la même feuille');

    const solidJpeg = createSolidJpegBytes(210, 165, 90);
    assert.equal(solidJpeg[0], 0xFF);
    assert.equal(solidJpeg[1], 0xD8);
    const pdfPhotos = Array.from({ length: 5 }, (_, i) => ({
        jpegBytes: solidJpeg,
        width: 8,
        height: 8,
        caption: `Photo_Kaona_0${i + 1}.CR3`,
    }));
    const pdfBytes = buildPrintContactSheetPdf(pdfPhotos, {
        paper: 'a4',
        mode: 'contact_sheet',
        rows: 2,
        cols: 2,
        identityPlate: 'STUDIO KAONA ARCHIVES',
        watermarkText: 'EPREUVE CLIENT',
        showRulers: true,
        showPageNumbers: true,
    });
    const pdfInfo = inspectGeneratedPdfSummary(pdfBytes);
    assert.equal(pdfInfo.validHeader, true);
    assert.equal(pdfInfo.validEof, true);
    assert.equal(pdfInfo.pageCount, 2, '5 photos sur une grille 2×2 doivent générer exactement 2 pages PDF');
    assert.equal(pdfInfo.imageCount, 5);

    // 27b. Chronologie de Diaporama Plein Écran (fondu enchaîné cross-dissolve)
    const tl = buildSlideshowTimeline([{ id: 's1' }, { id: 's2' }, { id: 's3' }], {
        slideDurationSec: 4,
        transitionSec: 1,
        includeIntro: true,
        title: 'Kaona Portfolio',
    });
    assert.ok(tl.totalDurationSec > 10);
    const midFrame = evaluateSlideshowFrameAt(tl, 5.8);
    assert.equal(midFrame.mode, 'dissolve');
    assert.ok(midFrame.mix > 0 && midFrame.mix < 1);

    // 27c. Parseur de recettes .lrcat (Lua AgDevelopImageSettings & XMP)
    const lrLua = `s = {
        Exposure2012 = 0.85,
        Contrast2012 = 24,
        Highlights2012 = -42,
        Shadows2012 = 38,
        Vibrance = 19,
        Temperature = 6100,
        ConvertToGrayscale = false,
    }`;
    const devFromLua = parseLrcatDevelopText(lrLua);
    assert.equal(devFromLua.exposure, 0.85);
    assert.equal(devFromLua.contrast, 24);
    assert.equal(devFromLua.highlights, -42);
    assert.equal(devFromLua.vibrance, 19);

    // 27d. Géotagging automatique par trace GPS (.GPX) + Géocodage inverse mondial hors-ligne
    const gpxXml = `<?xml version="1.0" encoding="UTF-8"?>
    <gpx version="1.1"><trk><trkseg>
        <trkpt lat="48.8566" lon="2.3522"><ele>35</ele><time>2026-07-14T10:00:00Z</time></trkpt>
        <trkpt lat="48.8606" lon="2.3376"><ele>38</ele><time>2026-07-14T10:10:00Z</time></trkpt>
    </trkseg></trk></gpx>`;
    const trkPts = parseGpxTracklog(gpxXml);
    assert.equal(trkPts.length, 2);
    const matchedGps = matchPhotosToGpxTrack([
        { id: 'paris-shot', capturedAt: Date.parse('2026-07-14T10:05:00Z') },
    ], trkPts);
    assert.equal(matchedGps.length, 1);
    assert.ok(Math.abs(matchedGps[0].lat - 48.8586) < 0.002, 'La position GPS doit être interpolée linéairement entre 10:00 et 10:10');
    const parisGeo = reverseGeocodeOffline(48.858, 2.345);
    assert.equal(parisGeo.city, 'Paris');
    assert.ok(formatGpsDms(48.8566, 2.3522).includes('N'));

    // 27e. Vue Personnes / Visages XMP (mwg-rs:Regions) + Détection auto + Yeux Rouges & Pet-Eye
    const xmpFaces = serializeXmpFaceRegions([
        { name: 'Alex', cx: 0.45, cy: 0.36, w: 0.18, h: 0.24 },
        { name: 'Camille', cx: 0.72, cy: 0.40, w: 0.16, h: 0.22 },
    ]);
    const parsedFaces = parseXmpFaceRegions(xmpFaces);
    assert.equal(parsedFaces.length, 2);
    assert.equal(parsedFaces[0].name, 'Alex');
    const groupedPeople = groupPhotosByPeople([
        { id: 'ph1', faceRegions: parsedFaces },
        { id: 'ph2', sidecarXmp: xmpFaces },
    ]);
    assert.equal(groupedPeople.length, 2);
    assert.equal(groupedPeople[0].count, 2);

    const eyeImg = new Uint8Array(16 * 16 * 4).fill(90);
    // Pupille rouge au centre (8,8)
    const eyeIdx = (8 * 16 + 8) * 4;
    eyeImg[eyeIdx] = 240; eyeImg[eyeIdx + 1] = 25; eyeImg[eyeIdx + 2] = 30; eyeImg[eyeIdx + 3] = 255;
    const fixedEye = applyRedEyeCorrectionRgba(eyeImg, 16, 16, { centerX: 8, centerY: 8, radius: 4, mode: 'red' });
    assert.ok(fixedEye[eyeIdx] < 95, `La pupille rouge vif (240) doit être assombrie et désaturée (<95), obtenu ${fixedEye[eyeIdx]}`);

    const skinImg = new Uint8Array(24 * 24 * 4).fill(30);
    for (let y = 6; y < 18; y++) {
        for (let x = 7; x < 17; x++) {
            const p = (y * 24 + x) * 4;
            skinImg[p] = 212; skinImg[p + 1] = 158; skinImg[p + 2] = 128; skinImg[p + 3] = 255;
        }
    }
    const autoFaces = detectAutoFaceCandidatesRgba(skinImg, 24, 24);
    assert.ok(autoFaces.length >= 1, 'La région portrait chair doit être détectée localement');

    // 27f. Décodeur Canon .CR3 (ISO-BMFF ftypcrx) & Conteneur JPEG XL (.JXL)
    const synCr3 = buildSyntheticCr3ForTest({ model: 'Canon EOS R5 Mark II', jpegBytes: solidJpeg });
    const parsedCr3 = parseCanonCr3PreviewAndExif(synCr3);
    assert.equal(parsedCr3.format, 'CR3');
    assert.equal(parsedCr3.cameraMake, 'Canon');
    assert.ok(parsedCr3.cameraModel.includes('EOS R5'));
    assert.ok(parsedCr3.previewJpegBytes && parsedCr3.previewJpegBytes.length === solidJpeg.length);
    const dngRouterCr3 = inspectDngAndExtractPreview(synCr3.buffer);
    assert.equal(dngRouterCr3.isCr3, true);

    const jxlBox = buildJxlContainerBox({ width: 1920, height: 1080 });
    const jxlInfo = inspectJxlHeader(jxlBox);
    assert.equal(jxlInfo.valid, true);
    assert.equal(jxlInfo.container, 'isobmff');
});

// 28. Vague 5 (v1.6.0) : Codecs Multi-Calques (.ORA, .XCF, .KRA, .PDN, .AFPHOTO), 32-bit Float (.HDR, .EXR, .FITS), Binaires Adobe (.ATN, .GRD, .PAT), Couches/Spot, Smart Filters, Select & Mask & Outils Pro
test('28. Vague 5 (v1.6.0) : Codecs Multi-Calques (.ORA, .XCF, .KRA, .PDN, .AFPHOTO), 32-bit Float (.HDR, .EXR, .FITS), .ATN/.GRD/.PAT, Couches + Spot, Smart Filters, Select & Mask & 12 Outils Pro', () => {
    const sampleLayerA = new Uint8Array(8 * 8 * 4);
    const sampleLayerB = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < 64; i++) {
        sampleLayerA[i * 4] = 220; sampleLayerA[i * 4 + 1] = 80; sampleLayerA[i * 4 + 2] = 45; sampleLayerA[i * 4 + 3] = 255;
        sampleLayerB[i * 4] = 40; sampleLayerB[i * 4 + 1] = 160; sampleLayerB[i * 4 + 2] = 240; sampleLayerB[i * 4 + 3] = 180;
    }

    // 28a. Aller-retour multi-calques : OpenRaster (.ORA), GIMP (.XCF), Krita (.KRA), Paint.NET (.PDN), Affinity (.AFPHOTO)
    const oraBytes = encodeOpenRasterOra({
        width: 8,
        height: 8,
        layers: [
            { name: 'Fond Chaud', width: 8, height: 8, rgba: sampleLayerA, opacity: 1, visible: true, blendMode: 'source-over' },
            { name: 'Voile Azur', width: 8, height: 8, rgba: sampleLayerB, opacity: 0.75, visible: true, blendMode: 'screen' },
        ],
    });
    const decOra = decodeOpenRasterOra(oraBytes);
    assert.equal(decOra.width, 8);
    assert.equal(decOra.layers.length, 2);
    assert.equal(decOra.layers[1].blendMode, 'screen');

    const xcfBytes = encodeMinimalGimpXcf({
        width: 8,
        height: 8,
        layers: [{ name: 'GIMP Layer 1', width: 8, height: 8, rgba: sampleLayerA, opacity: 1, visible: true }],
    });
    const decXcf = decodeGimpXcf(xcfBytes);
    assert.equal(decXcf.width, 8);
    assert.equal(decXcf.layers.length, 1);
    assert.equal(decXcf.layers[0].rgba[0], 220);

    const kraBytes = encodeMinimalKritaKra({
        width: 8,
        height: 8,
        layers: [{ name: 'Krita Paint', width: 8, height: 8, rgba: sampleLayerB }],
    });
    const decKra = decodeKritaKra(kraBytes);
    assert.equal(decKra.width, 8);
    assert.ok(decKra.layers.length >= 1);

    const pdnBytes = encodeMinimalPaintNetPdn({
        width: 8,
        height: 8,
        layers: [{ name: 'PDN Base', width: 8, height: 8, rgba: sampleLayerA }],
    });
    const decPdn = decodePaintNetPdn(pdnBytes);
    assert.equal(decPdn.width, 8);
    assert.equal(decPdn.layers.length, 1);

    const afBytes = buildSyntheticAfphotoForTest({ width: 8, height: 8, rgba: sampleLayerA });
    const decAf = inspectAndImportAffinity(afBytes);
    assert.equal(decAf.width, 8);
    assert.equal(decAf.layers.length, 1);

    // Vérifier le routeur universel detectAndDecodeMultiFormatDocument
    assert.equal(detectAndDecodeMultiFormatDocument(oraBytes, 'test.ora').layers.length, 2);
    assert.equal(detectAndDecodeMultiFormatDocument(xcfBytes, 'test.xcf').layers.length, 1);

    // 28b. Formats 32-bit Float HDR & Astrophotographie : Radiance .HDR, OpenEXR .EXR & NASA .FITS
    const floatScene = new Float32Array(4 * 4 * 3);
    for (let i = 0; i < 16; i++) {
        floatScene[i * 3] = 2.5; // Super-blanc HDR > 1.0 !
        floatScene[i * 3 + 1] = 0.6;
        floatScene[i * 3 + 2] = 0.15;
    }
    const hdrBytes = encodeRadianceHdrRgbe(floatScene, 4, 4);
    const decHdr = decodeRadianceHdrRgbe(hdrBytes);
    assert.equal(decHdr.width, 4);
    assert.ok(decHdr.floatRgb[0] > 2.0, `La luminance HDR > 1.0 doit être préservée en RGBE (${decHdr.floatRgb[0]})`);

    const exrBytes = encodeOpenExrScanlineFloat(floatScene, 4, 4);
    const decExr = decodeOpenExr(exrBytes);
    assert.equal(decExr.width, 4);
    assert.ok(Math.abs(decExr.floatRgb[0] - 2.5) < 1e-4, 'OpenEXR FLOAT 32-bit doit restituer exactement 2.5 sans écrêtage');

    const fitsFloat = new Float32Array(16).fill(0.12);
    fitsFloat[5] = 0.96;
    const fitsBytes = encodeFitsImage(fitsFloat, 4, 4, { object: 'M31 Andromeda', telescope: 'Kaona Astro 80ED', exposureSec: 180 });
    assert.equal(fitsBytes.length % 2880, 0, 'Tout fichier NASA/IAU FITS doit être aligné sur des blocs de 2880 octets');
    const decFits = decodeFitsImage(fitsBytes);
    assert.equal(decFits.width, 4);
    assert.ok(String(decFits.headers?.OBJECT || '').includes('M31'));

    // 28c. Formats binaires Adobe : Actions (.ATN + exécution), Dégradés (.GRD 8BGR) & Motifs (.PAT 8BPT)
    const atnBytes = encodeAtnActions({
        setName: 'Kaona Pro Pack',
        actions: [{
            name: 'Punch Cinéma',
            steps: [
                { event: 'Lvls', displayName: 'Auto Levels' },
                { event: 'Sepia', displayName: 'Warm Tone' },
            ],
        }],
    });
    const parsedAtn = parseAtnActions(atnBytes);
    assert.equal(parsedAtn.actions.length, 1);
    assert.equal(parsedAtn.actions[0].name, 'Punch Cinéma');
    const atnOut = executeAtnActionOnRgba(sampleLayerB, 8, 8, parsedAtn.actions[0]);
    assert.equal(atnOut.length, 8 * 8 * 4);

    const grdBytes = encodeGrdGradients([{
        name: 'Or Impérial',
        stops: [{ pos: 0, r: 20, g: 18, b: 28 }, { pos: 1, r: 223, g: 213, b: 124 }],
    }]);
    const parsedGrd = parseGrdGradients(grdBytes);
    assert.equal(parsedGrd.gradients.length, 1);
    assert.equal(parsedGrd.gradients[0].name, 'Or Impérial');

    const patBytes = encodePatPatterns([{ name: 'Trame Kaona', width: 4, height: 4, rgba: new Uint8Array(4 * 4 * 4).fill(190) }]);
    const parsedPat = parsePatPatterns(patBytes);
    assert.equal(parsedPat.patterns.length, 1);
    assert.equal(parsedPat.patterns[0].width, 4);

    // 28d. Couches (RGB + Spot Pantone Overprint), Smart Filters & Sélectionner et Masquer
    const spotMask = new Uint8Array(64).fill(200);
    const chInfo = extractDocumentChannels(sampleLayerA, 8, 8, [{ name: 'Pantone Metallic Gold', colorRgb: [212, 175, 55], solidity: 0.85, density: spotMask }]);
    assert.equal(chInfo.R.length, 64);
    assert.equal(chInfo.spots.length, 1);
    const overprinted = compositeWithChannelVisibilityAndSpots(sampleLayerA, 8, 8, {
        visibleChannels: { r: true, g: true, b: true },
        spotChannels: [{ name: 'Pantone Metallic Gold', color: [212, 175, 55], solidity: 0.85, visible: true, mask: spotMask }],
    });
    assert.equal(overprinted.length, 8 * 8 * 4);

    assert.ok(SMART_FILTER_DEFS.length >= 6);
    const sfOut = evaluateSmartFiltersStackRgba(sampleLayerA, 8, 8, [
        { type: 'gaussian-blur', enabled: true, opacity: 0.8, blendMode: 'normal', params: { radius: 2 } },
        { type: 'unsharp-mask', enabled: true, opacity: 1.0, blendMode: 'normal', params: { amount: 80, radius: 1 } },
    ]);
    assert.equal(sfOut.length, 8 * 8 * 4);

    const roughMask = new Uint8Array(64);
    for (let i = 0; i < 32; i++) roughMask[i] = 255;
    const refinedMask = refineSelectionEdgeMattingRgba(sampleLayerA, roughMask, 8, 8, { radius: 2, contrast: 25, feather: 1 });
    assert.equal(refinedMask.length, 64);
    const decontam = decontaminateEdgeColorsRgba(sampleLayerA, refinedMask, 8, 8, 0.85);
    assert.equal(decontam.length, 8 * 8 * 4);
    const rubylith = renderSelectAndMaskPreviewRgba(sampleLayerA, refinedMask, 8, 8, 'rubylith');
    assert.equal(rubylith.length, 8 * 8 * 4);

    // 28e. Outils spécialisés : Lasso Magnétique, Pièce, Content-Aware Move, Stabilisateur Corde Tendue, Dual Brush, Texte Bézier & Règle
    const magPath = computeMagneticLassoPath(sampleLayerA, 8, 8, [{ x: 1, y: 1 }, { x: 6, y: 6 }]);
    assert.ok(magPath.length >= 2);
    assert.equal(applyPatchToolRgba(sampleLayerA, 8, 8, roughMask, 2, 0).length, 256);
    assert.equal(applyContentAwareMoveRgba(sampleLayerA, 8, 8, roughMask, 2, 1).length, 256);
    assert.equal(applyBackgroundEraserDab(sampleLayerA, 8, 8, { centerX: 4, centerY: 4, radius: 3 }).length, 256);
    assert.equal(applyColorReplacementDab(sampleLayerA, 8, 8, { centerX: 4, centerY: 4, radius: 3, targetRgb: [40, 180, 90] }).length, 256);
    assert.equal(applyPatternStampDab(sampleLayerA, 8, 8, { centerX: 4, centerY: 4, radius: 3, patternRgba: sampleLayerB, patternWidth: 8, patternHeight: 8 }).length, 256);

    const stab0 = { brushX: 0, brushY: 0 };
    const stab1 = stepPulledStringStabilizer(stab0, 10, 0, 15);
    assert.equal(stab1.moved, false, 'Tant que le curseur reste dans le rayon de la corde (10 < 15), le pinceau ne tremble pas');
    const stab2 = stepPulledStringStabilizer(stab1, 25, 0, 15);
    assert.equal(stab2.moved, true, 'Dès que la corde est tendue (25 > 15), le pinceau avance doucement');

    assert.equal(applyDualBrushMask(roughMask, 8, 8).length, 64);
    const bezText = layoutTextAlongBezierPath('KAONA', {
        p0: { x: 0, y: 50 }, p1: { x: 40, y: 10 }, p2: { x: 80, y: 10 }, p3: { x: 120, y: 50 },
    }, { fontSize: 18 });
    assert.equal(bezText.glyphs.length, 5);
    const ruler = measureCanvasRulerAngle(0, 10, 100, 0, 300);
    assert.ok(ruler.distancePx > 100 && typeof ruler.straightenDeg === 'number');
    assert.equal(createPlaceholderFrameMask(16, 16, { shape: 'ellipse', x: 2, y: 2, w: 12, h: 12 }).length, 256);
});

// 29. Vague 6 (v1.6.0) : Tuiles Éparses 256×256 Copy-on-Write, Segmentation d'Objet Locale Oklab, 8 Épingles GPU, Pont Kaona Create & Serveur Rust --cli / --mcp
test('29. Vague 6 (v1.6.0) : SparseTileGrid256 Copy-on-Write, Segmentation Locale Zéro-Cloud (Clic & Prompt), 8 Épingles GPU, Export Pistes Kaona Create & Modules Rust CR3/LRCAT/MCP', () => {
    // 29a. Grille de tuiles éparses 256×256 avec clonage O(1) Copy-on-Write
    const gridA = new SparseTileGrid256(1024, 1024);
    assert.equal(gridA.allocatedTileCount, 0, 'Un calque vierge 1024×1024 ne doit allouer 0 Mo tant qu’aucune tuile n’est peinte');
    const dabPatch = new Uint8Array(16 * 16 * 4).fill(210);
    gridA.writeRegion(40, 40, 16, 16, dabPatch);
    assert.equal(gridA.allocatedTileCount, 1, 'Une touche dans le coin haut-gauche ne doit allouer qu’une seule tuile 256×256 sur les 16');

    const snapGrid = gridA.cloneCow();
    assert.equal(snapGrid.tiles.get(0).data, gridA.tiles.get(0).data, 'Le clone d’historique CoW doit partager le même buffer mémoire tant qu’aucune écriture n’a lieu');

    // Peindre à nouveau sur gridA ne doit détacher QUE la tuile modifiée sans corrompre snapGrid
    const newPatch = new Uint8Array(16 * 16 * 4).fill(45);
    gridA.writeRegion(40, 40, 16, 16, newPatch);
    assert.notEqual(snapGrid.tiles.get(0).data, gridA.tiles.get(0).data);
    assert.equal(snapGrid.readRegion(40, 40, 1, 1)[0], 210, 'L’instantané précédent doit rester intact grâce au Copy-on-Write');
    assert.equal(gridA.readRegion(40, 40, 1, 1)[0], 45);

    // 29b. Segmentation d'objet locale Zéro-Cloud (clic géodésique Oklab & prompt sémantique FR/EN)
    const scene = new Uint8Array(24 * 24 * 4);
    for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
            const p = (y * 24 + x) * 4;
            if (y < 9) {
                // Ciel bleu lumineux en haut
                scene[p] = 75; scene[p + 1] = 155; scene[p + 2] = 245; scene[p + 3] = 255;
            } else if (x >= 8 && x <= 16 && y >= 10 && y <= 20) {
                // Sujet rouge/ambre bien distinct au centre
                scene[p] = 230; scene[p + 1] = 70; scene[p + 2] = 50; scene[p + 3] = 255;
            } else {
                // Sol vert sombre autour
                scene[p] = 40; scene[p + 1] = 95; scene[p + 2] = 45; scene[p + 3] = 255;
            }
        }
    }
    const clickSubjMask = segmentObjectAtPointOrPrompt(scene, 24, 24, { clickX: 12, clickY: 15, tolerance: 0.16 });
    assert.ok(clickSubjMask[15 * 24 + 12] >= 200, 'Le pixel cliqué au cœur du sujet doit être sélectionné');
    assert.equal(clickSubjMask[2 * 24 + 2], 0, 'Le ciel éloigné de teinte opposée ne doit pas déborder dans le masque du sujet');

    const promptSkyMask = segmentObjectAtPointOrPrompt(scene, 24, 24, { prompt: 'ciel' });
    assert.ok(promptSkyMask[2 * 24 + 12] >= 180, 'Le prompt sémantique FR « ciel » doit isoler la bande supérieure bleue');
    assert.ok(promptSkyMask[21 * 24 + 2] < 60, 'Le sol inférieur ne doit pas être inclus dans le masque « ciel »');

    // 29c. Pipeline 8 Épingles GPU & Bundle Multi-Calques vers Kaona Create
    const s8 = defaultDevelopSettings();
    s8.pins = Array.from({ length: 8 }, (_, idx) => createDefaultRetouchPin({
        x: 0.1 + idx * 0.1,
        y: 0.5,
        refRgb: [180 / 255, 120 / 255, 90 / 255],
        exposure: 0.65,
    }));
    const pxBase = evaluatePipelineCpuPixel([180 / 255, 120 / 255, 90 / 255], defaultDevelopSettings(), null, [0.8, 0.5]);
    const pxUp = evaluatePipelineCpuPixel([180 / 255, 120 / 255, 90 / 255], s8, null, [0.8, 0.5]);
    assert.ok(pxUp[0] > pxBase[0], 'La pile étendue à 8 épingles (y compris le 8e point à x=0.8) doit éclaircir le pixel ciblé');

    const kcBundle = buildKaonaCreateBundlePayload({
        projectName: 'Affiche Studio Kaona',
        width: 8,
        height: 8,
        fps: 60,
        layers: [
            { id: 'l1', name: 'Arrière-plan', width: 8, height: 8, rgba: new Uint8Array(8 * 8 * 4).fill(120), visible: true, opacity: 1, blendMode: 'source-over' },
            { id: 'l2', name: 'Titre Or', width: 8, height: 8, rgba: new Uint8Array(8 * 8 * 4).fill(230), visible: true, opacity: 0.9, blendMode: 'screen' },
        ],
    });
    assert.equal(kcBundle.layers.length, 2);
    assert.equal(kcBundle.layers[0].pngBytes[0], 0x89, 'Chaque piste exportée vers Kaona Create doit être un vrai PNG binaire');
    assert.equal(kcBundle.manifest.schema, 'kaona.create.layer-bundle.v1');

    // 29d. Vérification structurelle des modules Rust (Canon .CR3, .lrcat SQLite & Serveur Headless --cli / --mcp) et Vite code-splitting
    const cr3Rust = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'cr3_lrcat.rs'), 'utf8');
    assert.ok(cr3Rust.includes('parse_cr3_bytes') && cr3Rust.includes('import_lrcat_catalog') && cr3Rust.includes('export_kaona_create_bundle'));
    const mcpRust = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'mcp_cli.rs'), 'utf8');
    assert.ok(mcpRust.includes('try_handle_cli_or_mcp_from_env') && mcpRust.includes('tools/list') && mcpRust.includes('tools/call'));
    const viteCfg = fs.readFileSync(path.join(rootDir, 'vite.config.js'), 'utf8');
    assert.ok(viteCfg.includes('manualChunks'), 'Vite doit découper les chunks lourds via manualChunks');
});

// 30. Fondations v2.0.0 (1/3) : Capteur RAW 14/16-bit KR16 RGBA16F + Kelvin, Tone Mapping Local Guidé, Profils Optiques d'Objectifs Auto, Masques Empilables & Couleur ciblée 3D OkLCh
test('30. Fondations v2.0.0 (Chambre Noire) : Capteur RAW 14/16-bit KR16 RGBA16F + Kelvin, Guided Filter Hautes Lumières/Ombres, 40+ Profils Optiques Auto, Masques Empilables Booléens & Couleur ciblée 3D OkLCh', () => {
    // 30a. Paquet binaire capteur 14/16-bit linéaire KR16 (Half-Float IEEE-754 RGBA16F avec réserve > 1.0 EV)
    const w = 4, h = 4;
    const kr16 = new Uint8Array(48 + w * h * 4 * 2);
    kr16[0] = 0x4B; kr16[1] = 0x52; kr16[2] = 0x31; kr16[3] = 0x36; // "KR16"
    const dv = new DataView(kr16.buffer);
    dv.setUint32(4, w, true);
    dv.setUint32(8, h, true);
    dv.setFloat32(12, 5400, true); // asShotKelvin
    dv.setFloat32(16, 4.5, true);  // asShotTint
    dv.setFloat32(20, 3.4, true);  // +3.4 EV de réserve capteur non écrêtée !
    dv.setFloat32(24, 82.5, true); // sharpnessScore
    dv.setFloat32(28, 0.52, true); // afX
    dv.setFloat32(32, 0.38, true); // afY
    dv.setUint32(36, 14, true);    // 14-bit sensor
    dv.setUint32(40, 2, true);     // 2 = Fujifilm X-Trans 6x6
    // Écrire un pixel hautes lumières à 4.5× blanc diffus (> 1.0 SDR) en half-float IEEE-754
    const f16FourPointFive = f32ToF16Bits(4.5);
    dv.setUint16(48, f16FourPointFive, true);
    dv.setUint16(50, f32ToF16Bits(3.2), true);
    dv.setUint16(52, f32ToF16Bits(2.1), true);
    dv.setUint16(54, f32ToF16Bits(1.0), true);

    const unpacked = unpackKr16BinaryPacket(kr16);
    assert.equal(unpacked.width, 4);
    assert.equal(unpacked.height, 4);
    assert.equal(unpacked.bitDepth, 14);
    assert.equal(unpacked.sensorKind, 'Fujifilm X-Trans 6x6');
    assert.ok(Math.abs(unpacked.asShotKelvin - 5400) < 0.1);
    assert.ok(Math.abs(f16BitsToF32(unpacked.f16Words[0]) - 4.5) < 0.01, 'La réserve linéaire > 1.0 (+2.1 EV = 4.5) doit survivre intacte en RGBA16F');

    // Vérifier la présence du dématriceur Rust rawler 0.8 (Bayer + X-Trans + Linear RAW)
    const rawSensorRust = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'raw_sensor.rs'), 'utf8');
    assert.ok(rawSensorRust.includes('develop_raw_sensor_rgba16f') && rawSensorRust.includes('SensorType') && rawSensorRust.includes('adapt_bradford'));

    // 30b. Tone Mapping Local Guidé Multi-Échelle (Highlights -100 & Shadows +100 sans aspect grisâtre plat)
    const stepImg = new Uint8Array(24 * 24 * 4);
    for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
            const p = (y * 24 + x) * 4;
            const isSky = y < 12;
            const checkerMicro = ((x + y) % 2 === 0) ? 10 : -10;
            const v = Math.max(0, Math.min(255, (isSky ? 235 : 32) + checkerMicro));
            stepImg[p] = v; stepImg[p + 1] = v; stepImg[p + 2] = v; stepImg[p + 3] = 255;
        }
    }
    const guided = applyGuidedToneMappingCpuRgba(stepImg, 24, 24, { highlights: -95, shadows: 95 });
    const skyMeanAfter = 0.5 * (guided[(3 * 24 + 12) * 4] + guided[(3 * 24 + 13) * 4]);
    const shMeanAfter = 0.5 * (guided[(19 * 24 + 12) * 4] + guided[(19 * 24 + 13) * 4]);
    const skyMicroAfter = Math.abs(guided[(3 * 24 + 12) * 4] - guided[(3 * 24 + 13) * 4]);
    assert.ok(skyMeanAfter < 215, `Le ciel brûlé doit être récupéré par Highlights -95 (${skyMeanAfter} < 215)`);
    assert.ok(shMeanAfter > 55, `Les ombres profondes doivent être débouchées par Shadows +95 (${shMeanAfter} > 55)`);
    assert.ok(skyMicroAfter >= 15, `Le détail local haute fréquence doit être préservé voire renforcé (${skyMicroAfter} >= 15)`);

    // 30c. Profils Optiques d'Objectifs Automatiques (12 marques, interpolation focale/ouverture Brown-Conrady)
    assert.ok(LENS_BRANDS.length >= 12 && LENS_PROFILES_DB.length >= 45);
    const sony24 = matchLensProfileFromExif({ cameraMake: 'Sony', lensModel: 'FE 24-70mm F2.8 GM II', focalLength: 24, aperture: 2.8 });
    const sony70 = matchLensProfileFromExif({ cameraMake: 'Sony', lensModel: 'FE 24-70mm F2.8 GM II', focalLength: 70, aperture: 8.0 });
    assert.equal(sony24.id, 'sony-fe-24-70-gm2');
    assert.ok(sony24.k1 < 0 && sony70.k1 > 0, 'Un zoom 24-70mm passe du barillet (24mm k1<0) au coussinet (70mm k1>0)');
    assert.ok(sony70.vignetteStops < sony24.vignetteStops, 'Fermer à f/8 doit réduire la chute de vignettage par rapport à f/2.8');

    const lensU = computeLensShaderUniforms({ enabled: true, distortionAmount: 100, vignetteAmount: 100, caAmount: 100 }, sony24);
    assert.equal(lensU.active, true);
    const vigCornerImg = new Uint8Array(16 * 16 * 4).fill(100);
    for (let i = 3; i < vigCornerImg.length; i += 4) vigCornerImg[i] = 255;
    const correctedLens = applyLensCorrectionRgba(vigCornerImg, 16, 16, lensU);
    assert.ok(correctedLens[0] > 100, 'La compensation optique cos⁴θ doit relever la luminosité périphérique des coins');

    // 30d. Masques Locaux Empilables (Add / Subtract / Intersect -> Atlas 4 canaux RGBA)
    const m1 = createLocalMask({ name: 'Ciel Dégradé', firstComponentType: 'linear', adjustments: { exposure: -1.2, highlights: -65 } });
    addComponentToLocalMask(m1, 'radial', 'subtract');
    const m2 = createLocalMask({ name: 'Sujet Radial', firstComponentType: 'radial', adjustments: { exposure: 0.6, clarity: 30 } });
    addComponentToLocalMask(m2, 'luminance_range', 'intersect');
    const atlasRes = buildLocalMasksAtlasRgba([m1, m2], 32, 32, stepImg);
    assert.equal(atlasRes.count, 2);
    assert.equal(atlasRes.atlas.length, 32 * 32 * 4);
    assert.ok(atlasRes.atlas[(2 * 32 + 16) * 4] > atlasRes.atlas[(16 * 32 + 16) * 4], 'La soustraction radiale au centre doit creuser le dégradé linéaire du Masque 1');

    // 30e. Couleur ciblée 3D précis en espace perceptuel OkLCh + Visualiser la Plage + TAT / Histogramme
    const sw = createPointColorSwatch({ refRgb: [55, 130, 225], hueShift: 40, satShift: 35, lumShift: -15, range: 55 });
    assert.equal(sw.hex, '#3782e1');
    const twoPatch = new Uint8Array([
        55, 130, 225, 255,  // Pixel bleu ciel ciblé
        215, 145, 115, 255, // Pixel ton chair voisin à protéger !
    ]);
    const pcApplied = applyPointColorSwatchesRgba(twoPatch, 2, 1, [sw]);
    assert.notEqual(pcApplied[0], twoPatch[0], 'La nuance bleue ciblée doit être modifiée en 3D OkLCh');
    assert.ok(Math.abs(pcApplied[4] - twoPatch[4]) <= 2 && Math.abs(pcApplied[5] - twoPatch[5]) <= 2, 'Le ton chair éloigné en OkLCh doit rester strictement intact');
    const pcViz = applyPointColorSwatchesRgba(twoPatch, 2, 1, [sw], { visualizeSwatchIndex: 0 });
    assert.equal(pcViz[4], pcViz[5], 'En mode Visualiser la Plage, les pixels hors plage doivent passer en niveaux de gris (R=G=B)');

    const tat = computeTatBandWeightsFromRgb(220, 120, 40);
    assert.ok((tat.weights.Orange || 0) > 0.4);
    assert.equal(mapHistogramXToToneSlider(0.08).key, 'blacks');
    assert.equal(mapHistogramXToToneSlider(0.50).key, 'exposure');
    assert.equal(mapHistogramXToToneSlider(0.92).key, 'whites');
});

// 31. Fondations v2.0.0 (2/3) : Fusion HDR 32-bit Float (Alignement MTB + Deghosting + OpenEXR), Tri Assisté + Collimateur AF & Gestion Catalogue Pro (Arborescence Disque, Renommage F2, Heure, Exposition Totale)
test('31. (v2.0.0) : Fusion HDR 32-bit Float Debevec-Malik + OpenEXR, Tri Assisté + Collimateur AF, Arborescence Dossiers Disque, Renommage par Lot (F2), Heure de Capture & Étalonnage Exposition', () => {
    // 31a. Fusion HDR Multi-Exposition 32-bit Float avec alignement MTB & export OpenEXR Half-Float
    const makeBracket = (evGain, shiftX = 0) => {
        const rgba = new Uint8Array(16 * 16 * 4);
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const sx = Math.max(0, Math.min(15, x - shiftX));
                // Scène à très haute dynamique : de 0.02 à 8.0 en radiance linéaire
                const sceneLin = 0.02 + (sx / 15) * 7.5;
                const exposed = Math.min(1, sceneLin * Math.pow(2, evGain));
                const srgb = Math.round(Math.pow(exposed, 1 / 2.2) * 255);
                const p = (y * 16 + x) * 4;
                rgba[p] = srgb; rgba[p + 1] = Math.round(srgb * 0.92); rgba[p + 2] = Math.round(srgb * 0.8); rgba[p + 3] = 255;
            }
        }
        return rgba;
    };
    const hdrMerged = mergeHdrBracketsToFloat32({
        brackets: [
            { width: 16, height: 16, rgba: makeBracket(-2, 0), exposureBiasEv: -2, iso: 100, shutterSpeed: '1/1000', aperture: 4 },
            { width: 16, height: 16, rgba: makeBracket(0, 1), exposureBiasEv: 0, iso: 100, shutterSpeed: '1/250', aperture: 4 },
            { width: 16, height: 16, rgba: makeBracket(+2, 0), exposureBiasEv: +2, iso: 100, shutterSpeed: '1/60', aperture: 4 },
        ],
        autoAlign: true,
        deghostStrength: 0.6,
    });
    assert.equal(hdrMerged.float32Rgba.length, 16 * 16 * 4);
    assert.ok(hdrMerged.dynamicRangeEv > 4.0, `La fusion HDR 32-bit doit restituer une dynamique étendue (${hdrMerged.dynamicRangeEv.toFixed(1)} EV)`);

    const exrBytes = encodeOpenExrHalfBytes(hdrMerged.float32Rgba, 16, 16);
    assert.equal(exrBytes[0], 0x76); // Magic OpenEXR 0x76, 0x2f, 0x31, 0x01
    assert.equal(exrBytes[1], 0x2f);
    assert.equal(exrBytes[2], 0x31);
    assert.equal(exrBytes[3], 0x01);

    // 31b. Tri Assisté (Score de netteté Tenengrad + Collimateur AF localisé + Groupement auto de rafales)
    const sharpSubjectImg = new Uint8Array(24 * 24 * 4).fill(90);
    for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
            const p = (y * 24 + x) * 4;
            if (x >= 14 && x <= 20 && y >= 4 && y <= 10) {
                const hi = ((x + y) % 2 === 0) ? 240 : 20; // Zone ultra-nette en haut à droite
                sharpSubjectImg[p] = hi; sharpSubjectImg[p + 1] = hi; sharpSubjectImg[p + 2] = hi;
            }
            sharpSubjectImg[p + 3] = 255;
        }
    }
    const cull = analyzePhotoCullingMetrics(sharpSubjectImg, 24, 24);
    assert.ok(cull.sharpnessScore > 15);
    assert.ok(cull.afPoint.x > 0.5 && cull.afPoint.y < 0.5, 'Le collimateur AF estimé doit pointer vers le quadrant haut-droite le plus net');

    const stacks = autoGroupBurstStacks([
        { id: 'p1', capturedAt: '2026-11-12T10:00:00Z', sharpnessScore: 45 },
        { id: 'p2', capturedAt: '2026-11-12T10:00:01Z', sharpnessScore: 88 },
        { id: 'p3', capturedAt: '2026-11-12T10:05:00Z', sharpnessScore: 60 },
    ], { maxDeltaSeconds: 3 });
    assert.equal(stacks.length, 2);
    assert.equal(stacks[0].bestPhotoId, 'p2', 'La photo la plus nette de la rafale doit être élue couverture de pile');

    // 31c. Gestion de Catalogue Pro : Arborescence Disque, Renommage par Lot (F2), Décalage Heure & Étalonnage Exposition Totale
    const tree = buildDiskFolderTree([
        { id: 'a', filePath: 'E:/Photos/Mariage/Ceremonie/IMG_01.ARW' },
        { id: 'b', filePath: 'E:/Photos/Mariage/Ceremonie/IMG_02.ARW' },
        { id: 'c', filePath: 'E:/Photos/Mariage/Soiree/IMG_03.ARW' },
    ], new Set(['E:/Photos/Mariage/Soiree/IMG_03.ARW']));
    assert.ok(tree.length >= 1 && tree[0].totalPhotos === 3 && tree[0].missingCount === 1);

    const renamePlan = formatBatchRenamePlan([
        { id: 'a', fileName: 'DSC001.ARW', filePath: 'E:/Photos/DSC001.ARW', capturedAt: '2026-07-14T18:30:00Z', camera: 'Sony A7RV', iso: 400 },
        { id: 'b', fileName: 'DSC002.ARW', filePath: 'E:/Photos/DSC002.ARW', capturedAt: '2026-07-14T18:31:00Z', camera: 'Sony A7RV', iso: 800 },
    ], { template: '{date}_{custom}_{seq4}', customText: 'Festival', startNumber: 1 });
    assert.equal(renamePlan[0].newFileName, '20260714_Festival_0001.ARW');
    assert.equal(renamePlan[1].newFileName, '20260714_Festival_0002.ARW');
    assert.equal(renamePlan[0].oldSidecarPath, 'E:/Photos/DSC001.xmp');
    assert.equal(renamePlan[0].newSidecarPath, 'E:/Photos/20260714_Festival_0001.xmp');

    const shifted = shiftCaptureTimestamps([{ id: 'a', capturedAt: '2026-07-14T10:00:00.000Z' }], { offsetHours: 2, offsetMinutes: 15 });
    assert.equal(shifted[0].newCapturedAt, '2026-07-14T12:15:00.000Z');

    const matchedExp = computeMatchTotalExposures(
        { id: 'ref', iso: 100, aperture: 4.0, shutterSpeed: '1/250', developSettings: { exposure: 0.2 } },
        [{ id: 't1', iso: 200, aperture: 4.0, shutterSpeed: '1/250', developSettings: { exposure: 0 } }],
    );
    // t1 a reçu 2x plus de lumière capteur (ISO 200 vs 100 = +1 EV) -> pour égaliser avec ref (+0.2 EV), il faut -0.8 EV !
    assert.ok(Math.abs(matchedExp[0].recommendedExposureEv - (-0.8)) < 0.05, `Étalonnage d'exposition totale attendu ~ -0.8 EV (obtenu ${matchedExp[0].recommendedExposureEv})`);
});

// 32. Fondations v2.0.0 (3/3) : Atelier 16/32-bit Float (RGB/CMYK/Lab/Gray + TIFF 16-bit), PSD 16-bit & Texte TySh Éditable, KRA LZF / PDN GZip, SVG Vectoriel & PDF 1.4, Ctrl+T Moderne vs Legacy, Filtre RAW, Actions .ATN & Impression
test('32. (v2.0.0) : Atelier 16/32-bit Float (CMYK/Lab/TIFF16), PSD 16-bit & Texte TySh, KRA LZF / PDN GZip, Calques Vectoriels SVG & PDF 1.4, Ctrl+T Moderne vs Legacy, Filtre RAW, Actions .ATN & Impression', () => {
    // 32a. Pipeline Atelier 16-bit (Uint16Array 0..65535) & 32-bit Float + Modes Couleur (RGB, CMYK, Lab, Grayscale) + Export TIFF 16-bit sans bande
    const l16 = new Uint16Array(8 * 8 * 4);
    for (let i = 0; i < 64; i++) {
        l16[i * 4] = i * 1024; // Rampe 16-bit ultra-fine impossible en 8-bit !
        l16[i * 4 + 1] = 32768;
        l16[i * 4 + 2] = 16384;
        l16[i * 4 + 3] = 65535;
    }
    const comp16 = compositeHighBitStudioDocument({
        width: 8,
        height: 8,
        bitDepth: 16,
        colorMode: 'cmyk',
        dither8Bit: true,
        layers: [{ id: 'bg16', kind: 'raster', visible: true, opacity: 1, blendMode: 'source-over', x: 0, y: 0, width: 8, height: 8, rgba16: l16 }],
    });
    assert.ok(comp16.rgba16 instanceof Uint16Array && comp16.rgba16.length === 256);
    assert.ok(comp16.displayRgba8.length === 256);

    const tiff16 = encodeRgba16ToTiffBytes(comp16.rgba16, 8, 8);
    assert.equal(tiff16[0], 0x49); // Little-endian TIFF "II*\0"
    assert.equal(tiff16[1], 0x49);
    assert.equal(tiff16[2], 42);

    // 32b. Décodeurs/Encodeurs Multi-Calques approfondis : PSD 16-bit + Texte TySh Éditable aller-retour, Krita .KRA tuiles LZF & Paint.NET .PDN GZip
    const psd16TySh = encodePsdDocument({
        width: 8,
        height: 8,
        bitDepth: 16,
        compositeRgba: new Uint8Array(8 * 8 * 4).fill(120),
        layers: [
            {
                name: 'Fond 16b',
                kind: 'raster',
                width: 8,
                height: 8,
                opacity: 1,
                visible: true,
                blendMode: 'source-over',
                rgba: new Uint8Array(8 * 8 * 4).fill(100),
                rgba16: l16,
            },
            {
                name: 'Titre Éditable',
                kind: 'text',
                x: 1,
                y: 2,
                width: 6,
                height: 4,
                opacity: 1,
                visible: true,
                blendMode: 'source-over',
                rgba: new Uint8Array(8 * 8 * 4).fill(220),
                textData: {
                    text: 'KAONA 2.0',
                    fontFamily: 'Inter',
                    fontSize: 42,
                    color: '#dfd57c',
                    tracking: 80,
                    align: 'center',
                },
            },
        ],
    });
    const decPsd16 = decodePsdDocument(psd16TySh);
    assert.equal(decPsd16.bitDepth, 16, 'Le document .PSD doit préserver la profondeur 16 bits/canal');
    assert.ok(decPsd16.layers[0].rgba16 instanceof Uint16Array, 'Le calque 16-bit doit restituer son buffer Uint16Array');
    assert.equal(decPsd16.layers[1].kind, 'text', 'Le descripteur natif PSD TySh doit reconstruire un vrai calque Texte éditable');
    assert.equal(decPsd16.layers[1].textData.text, 'KAONA 2.0');
    assert.equal(decPsd16.layers[1].textData.fontSize, 42);

    const kraPixels = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < 256; i++) {
        kraPixels[i * 4] = 210; kraPixels[i * 4 + 1] = 95; kraPixels[i * 4 + 2] = 45; kraPixels[i * 4 + 3] = 255;
    }
    const kraLzf = encodeMinimalKritaKra({
        width: 16,
        height: 16,
        useLzfTiles: true,
        layers: [{ name: 'Peinture Krita LZF', opacity: 1, visible: true, rgba: kraPixels }],
    });
    const decKra = decodeKritaKra(kraLzf);
    assert.equal(decKra.layers.length, 1);
    assert.equal(decKra.layers[0].rgba[0], 210, 'Le décodeur Krita .KRA doit décompresser les tuiles planaires BGRA 64×64 LZF');
    assert.equal(decKra.layers[0].rgba[2], 45);

    const pdnGzip = encodeMinimalPaintNetPdn({
        width: 16,
        height: 16,
        useGzipChunks: true,
        layers: [{ name: 'Calque PDN GZip', opacity: 1, visible: true, rgba: kraPixels }],
    });
    const decPdn = decodePaintNetPdn(pdnGzip);
    assert.equal(decPdn.layers[0].rgba[0], 210, 'Le décodeur Paint.NET .PDN doit décompresser les blocs GZip BGRA');

    // 32c. Import .SVG en vrais calques vectoriels / texte éditables + Export .PDF 1.4 vectoriel pur
    const svgSample = `
        <svg viewBox="0 0 200 100" xmlns="http://www.w3.org/2000/svg">
            <rect id="CadreOr" x="10" y="10" width="180" height="80" fill="#dfd57c" stroke="#111111" stroke-width="2" />
            <circle id="Pastille" cx="50" cy="50" r="20" fill="#e63946" />
            <text x="100" y="58" font-size="24" fill="#ffffff" text-anchor="middle">STUDIO</text>
        </svg>
    `;
    const svgParsed = parseSvgToVectorLayers(svgSample, 200, 100);
    const vecLayers = svgParsed.layers;
    assert.equal(vecLayers.length, 3, 'rect + circle + text = 3 calques éditables distincts');
    assert.equal(vecLayers[0].kind, 'shape');
    assert.equal(vecLayers[2].kind, 'text');
    assert.equal(vecLayers[2].textData.text, 'STUDIO');
    const rastRect = rasterizeSvgVectorShapeToRgba(vecLayers[0].shapeData, 200, 100);
    assert.ok(rastRect[(50 * 200 + 100) * 4 + 3] > 200, 'La forme vectorielle SVG doit se rastériser proprement à toute résolution');

    const pdfVec = exportStudioToVectorPdfBytes({ width: 200, height: 100, layers: vecLayers });
    const pdfStr = new TextDecoder().decode(pdfVec);
    assert.ok(pdfStr.startsWith('%PDF-1.4') && pdfStr.includes('BT') && pdfStr.includes('(STUDIO) Tj'), 'L’export PDF 1.4 doit conserver les tracés Bézier et le texte sélectionnable');

    // 32d. Transformation Libre Interactive Ctrl+T : Comportement moderne vs Case « Transformation Libre Héritée » (Shift) + Perspective 4 coins
    const startBox = { x: 100, y: 100, width: 200, height: 100, rotation: 0 }; // Ratio 2:1
    setLegacyFreeTransformEnabled(false);
    assert.equal(isLegacyFreeTransformEnabled(), false);
    // Mode Moderne (défaut) : Coin sans Shift = PROPORTIONNEL (ratio 2:1 conservé), Coin avec Shift = LIBRE !
    const modNoShift = computeFreeTransformInteraction({ startBox, handle: 'se', dx: 100, dy: 10, shiftKey: false });
    assert.ok(Math.abs(modNoShift.width / modNoShift.height - 2.0) < 0.05, 'En mode moderne, tirer un coin sans Shift doit conserver le ratio 2:1');
    const modWithShift = computeFreeTransformInteraction({ startBox, handle: 'se', dx: 100, dy: 10, shiftKey: true });
    assert.equal(modWithShift.width, 300);
    assert.equal(modWithShift.height, 110, 'En mode moderne, maintenir Shift déverrouille la déformation libre');

    // Activation de l'option « Transformation libre héritée » (Legacy Free Transform) : Coin sans Shift = LIBRE, Coin avec Shift = PROPORTIONNEL !
    setLegacyFreeTransformEnabled(true);
    assert.equal(isLegacyFreeTransformEnabled(), true);
    const legNoShift = computeFreeTransformInteraction({ startBox, handle: 'se', dx: 100, dy: 10, shiftKey: false });
    assert.equal(legNoShift.width, 300);
    assert.equal(legNoShift.height, 110, 'En mode Legacy Free Transform coché, tirer un coin sans Shift doit redimensionner librement');
    const legWithShift = computeFreeTransformInteraction({ startBox, handle: 'se', dx: 100, dy: 10, shiftKey: true });
    assert.ok(Math.abs(legWithShift.width / legWithShift.height - 2.0) < 0.05, 'En mode Legacy Free Transform coché, maintenir Shift verrouille les proportions');
    setLegacyFreeTransformEnabled(false); // Remettre le défaut moderne

    // Perspective 4-coins (Ctrl + Coin) + Cuisson homographique bilinéaire
    const perspBox = computeFreeTransformInteraction({ startBox: { x: 0, y: 0, width: 16, height: 16 }, handle: 'ne', dx: -4, dy: 3, ctrlKey: true });
    assert.equal(perspBox.perspectiveActive, true);
    const bakedPersp = bakeFreeTransformRgba(kraPixels, 16, 16, perspBox);
    assert.ok(bakedPersp.rgba.length > 0);

    // 32e. Filtre RAW sur Calque (Ctrl+Shift+A), Enregistreur d'Actions Direct -> .ATN, Guides Magnétiques & Mise en Page Impression
    const crLayerOut = applyRawFilterToRgba(kraPixels, 16, 16, { exposure: 0.75, contrast: 25, vibrance: 30 });
    assert.ok(crLayerOut[0] > kraPixels[0] && crLayerOut[3] === 255, 'Le Filtre RAW doit développer le calque tout en préservant son canal Alpha');

    const recorder = new StudioActionRecorder();
    recorder.startRecording('Virage Studio Express');
    recorder.recordStep('exposure', { exposure: 0.5 });
    recorder.recordStep('gaussianBlur', { radius: 2.5 });
    const recAction = recorder.stopRecording();
    assert.equal(recAction.steps.length, 2);
    const atnBin = exportRecordedActionsToAtnBytes('Set Kaona v2', [recAction]);
    const reParsedAtn = parseAtnActions(atnBin);
    assert.ok(reParsedAtn.actions.length >= 1, 'L’action enregistrée en direct doit s’exporter en binaire Adobe .ATN valide');

    const snapRes = computeSmartGuidesSnap({
        movingBox: { x: 98, y: 50, width: 100, height: 80 },
        canvasWidth: 400,
        canvasHeight: 300,
        guides: [{ id: 'g1', axis: 'v', position: 100 }],
        otherLayers: [],
        thresholdPx: 6,
    });
    assert.equal(snapRes.x, 100, 'Le calque à x=98 doit s’aimanter sur le repère magnétique vertical à x=100');

    const printLayout = computePrintSheetLayout({ paperId: 'a4', orientation: 'landscape', dpi: 300, marginMm: 10, scaleMode: 'fit', imgWidth: 3000, imgHeight: 2000 });
    assert.ok(printLayout.drawW > 0 && printLayout.drawH > 0);
});

// 33. Partie 1 (v2.1.0) : Barre de Menus Unifiée (10 menus), Ctrl+S Atomique & Pastille, Expressions Mathématiques, Nouveau Document / Taille Image / 9 Ancres / Trim / Reveal All, Multi-Sélection & Alignement Calques, Raccourcis d’outils & Grille Virtualisée 40 000 Photos
test('33. Partie 1 (v2.1.0) : 10 Menus Unifiés (Ctrl+S vs ⌘S), Expressions Mathématiques, Nouveau Doc / Taille Image / 9 Ancres / Trim / Reveal All, Multi-Sélection & Alignement 6-voies, Raccourcis d’outils + Spring-Loaded & Grille Virtualisée 40k', () => {
    assert.equal(typeof openNewDocumentModal, 'function');
    assert.equal(typeof openImageAndCanvasSizeModal, 'function');
    assert.equal(typeof openUnsavedChangesPrompt, 'function');

    // 33a. Barre de 10 menus unifiés + raccourcis adaptatifs Windows/Linux vs macOS + pastille Modifié / Enregistré
    const menusWin = buildUnifiedMenus({ facet: 'kalk', os: 'windows', studioDirty: true });
    const menusMac = buildUnifiedMenus({ facet: 'kalk', os: 'macos', studioDirty: false, savedAtLabel: '23:30' });
    assert.equal(menusWin.length, 11, 'Les 11 menus supérieurs (Fichier..Aide, dont Plugins) doivent être présents');
    assert.equal(formatPlatformShortcut('Mod+S', 'windows'), 'Ctrl+S');
    assert.equal(formatPlatformShortcut('Mod+S', 'macos'), '⌘S');
    assert.equal(formatPlatformShortcut('Mod+Alt+I', 'macos'), '⌘⌥I');
    const htmlDirty = renderUnifiedMenuBarHtml({ facet: 'kalk', os: 'windows', studioDirty: true, studioDocName: 'Affiche.psd' });
    const htmlSaved = renderUnifiedMenuBarHtml({ facet: 'kalk', os: 'macos', studioDirty: false, savedAtLabel: '23:30', studioDocName: 'Affiche.psd' });
    // Nov. 2026 : plus de pastille ni de nom de fichier en double dans la barre de menus ; l'état
    // enregistré / modifié est porté par la couleur de l'icône de l'onglet du document.
    assert.ok(!htmlDirty.includes('k-save-pill') && !htmlDirty.includes('k-menu-doc-chip'));
    assert.ok(!htmlSaved.includes('k-save-pill'));

    // 33b. Évaluateur sécurisé d'expressions mathématiques & d'unités (`1920/2`, `50%`, `210mm` @ 300 dpi) + UI Scale
    assert.equal(evalNumericUnitExpression('1920 / 2'), 960);
    assert.equal(evalNumericUnitExpression('50%', { basePx: 2400 }), 1200);
    assert.ok(Math.abs(evalNumericUnitExpression('210mm', { dpi: 300 }) - 2480.31) < 1.0, '210mm à 300 ppp doit valoir ~2480 px');
    assert.equal(applyUiScale(125), 125);
    applyUiScale(100);
    assert.equal(getUiScale(), 100);

    // 33c. Nouveau Document, Rééchantillonnage (Nearest / Bilinéaire / Bicubique Lisse / Bicubique Net), 9 Ancres, Trim & Reveal All
    assert.ok(NEW_DOCUMENT_PRESETS.length >= 8);
    assert.equal(convertDocumentUnitsToPixels(297, 'mm', 300), 3508);
    const tiny = new Uint8Array([
        20, 40, 60, 255,   220, 180, 90, 255,
        80, 120, 160, 255, 250, 240, 230, 255,
    ]);
    for (const method of ['nearest', 'bilinear', 'bicubic-smooth', 'bicubic-sharp']) {
        const resampled = resampleImageRgba(tiny, 2, 2, 6, 4, method);
        assert.equal(resampled.length, 6 * 4 * 4, `Rééchantillonnage ${method} invalide`);
    }
    assert.deepEqual(computeCanvasAnchorOffset(1000, 800, 1400, 1000, 'mc'), { dx: 200, dy: 100 });
    assert.deepEqual(computeCanvasAnchorOffset(1000, 800, 1400, 1000, 'tl'), { dx: 0, dy: 0 });
    assert.deepEqual(computeCanvasAnchorOffset(1000, 800, 1400, 1000, 'br'), { dx: 400, dy: 200 });

    const padImg = new Uint8Array(10 * 10 * 4); // tout transparent sauf un carré 4×3 en (2,3)
    for (let y = 3; y <= 5; y++) {
        for (let x = 2; x <= 5; x++) {
            const p = (y * 10 + x) * 4;
            padImg[p] = 200; padImg[p + 3] = 255;
        }
    }
    assert.deepEqual(computeTrimBoundsRgba(padImg, 10, 10, 'transparent'), { x: 2, y: 3, width: 4, height: 3 });
    assert.deepEqual(
        computeRevealAllBounds(800, 600, [{ x: -120, y: -50, width: 400, height: 300, visible: true }, { x: 600, y: 400, width: 350, height: 300, visible: true }]),
        { newWidth: 1070, newHeight: 750, shiftX: 120, shiftY: 50 },
    );

    // 33d. Multi-sélection de calques : Alignement 6 directions & Distribution régulière 2 axes
    const boxes = [
        { id: 'l1', x: 20, y: 10, width: 40, height: 30 },
        { id: 'l2', x: 90, y: 60, width: 60, height: 30 },
        { id: 'l3', x: 220, y: 140, width: 40, height: 30 },
    ];
    const alignLeft = computeMultiLayerAlignmentDeltas(boxes, 'left');
    assert.equal(alignLeft.l1.dx, 0);
    assert.equal(alignLeft.l2.dx, -70, 'Le calque l2 (x=90) doit reculer de 70 px pour s’aligner à gauche sur x=20');
    const distH = computeMultiLayerDistributionDeltas(boxes, 'horizontal');
    // Centres initiaux : l1=40, l2=120, l3=240 -> cible milieu = (40+240)/2 = 140 -> delta l2 = +20 !
    assert.equal(distH.l2.dx, 20, 'La distribution horizontale doit centrer équitablement le calque intermédiaire');

    // 33e. Raccourcis d’outils usuels (`Shift+B` cycle flyout), Touches temporaires `Spring-Loaded` & Espaces Couleur FG/BG
    assert.ok(STUDIO_TOOL_GROUPS.length >= 18);
    const mem = {};
    assert.equal(resolveToolShortcut('move', 'B', false, mem), 'brush');
    assert.equal(resolveToolShortcut('brush', 'B', true, mem), 'pencil');
    assert.equal(resolveToolShortcut('pencil', 'B', true, mem), 'mixer');

    const spring = createSpringLoadedKeyTracker({ thresholdMs: 230 });
    spring.onKeyDown('H', 'brush', 'hand', 1000);
    assert.equal(spring.onKeyUp('H', 'hand', 1420), 'brush', 'Un appui maintenu >= 230 ms doit restaurer automatiquement le Pinceau au relâchement');
    spring.onKeyDown('Z', 'brush', 'zoom', 2000);
    assert.equal(spring.onKeyUp('Z', 'zoom', 2080), null, 'Un appui bref < 230 ms doit conserver le nouvel outil actif');

    const colSpaces = convertRgbToAllSpaces({ r: 223, g: 213, b: 124 });
    assert.equal(colSpaces.hex, '#dfd57c');
    assert.ok(colSpaces.hsb.b > 80 && colSpaces.lab.l > 80 && colSpaces.cmyk.y > 30);

    // 33f. Grille Bibliothèque & Filmstrip virtualisés (catalogue de 40 000 photos calculé instantanément)
    const winGrid = computeVirtualGridWindow({ totalItems: 40000, containerWidth: 1200, containerHeight: 800, scrollTop: 24000 });
    assert.ok(winGrid.endIndex - winGrid.startIndex <= 60, `La fenêtre DOM virtualisée ne doit monter qu’une poignée de vignettes (${winGrid.endIndex - winGrid.startIndex}) sur 40 000`);
    assert.ok(winGrid.topSpacerPx > 0 && winGrid.bottomSpacerPx > 0);
    const winStrip = computeVirtualFilmstripWindow({ totalItems: 40000, containerWidth: 1400, scrollLeft: 12000 });
    assert.ok(winStrip.endIndex - winStrip.startIndex <= 40);
});

// 34. Partie 2 (v2.1.0) : (hors Local Browse) — Revue Import SD DCIM, Guided Upright 2-4 lignes + Constrain Crop X/Y, Smart Albums, Recherche Structurée, Mots-Clés Hiérarchiques + Spray Painter, Quick Develop, Pixels Chauds & Poussières Auto
test('34. Partie 2 (v2.1.0 — sans Local Browse) : Revue Import DCIM, Guided Upright + Constrain Crop Pan X/Y, Smart Albums, Mots-Clés Hiérarchiques + Painter, Quick Develop & Poussières/Pixels Chauds', () => {
    assert.equal(typeof openPreImportReviewModal, 'function');
    assert.equal(typeof openSmartAlbumsAndKeywordsModal, 'function');

    // Vérifier explicitement le respect du périmètre utilisateur : PAS de mode Local Browse hors catalogue
    const mainSrc = fs.readFileSync(path.join(rootDir, 'src', 'main.js'), 'utf8');
    assert.ok(!mainSrc.includes('localBrowseMode'), 'Conformément au choix utilisateur, aucun mode Local Browse hors catalogue ne doit être ajouté');

    // 34a. Revue avant importation & dédoublonnage automatique Cartes SD / DCIM
    const candidates = prepareImportReviewCandidates(
        [
            { id: 'c1', fileName: 'DSC0001.ARW', filePath: 'E:/DCIM/100MSDCF/DSC0001.ARW', fileSize: 42000000, format: 'ARW' },
            { id: 'c2', fileName: 'DSC0002.JPG', filePath: 'E:/DCIM/100MSDCF/DSC0002.JPG', fileSize: 12000000, format: 'JPG' },
        ],
        [{ id: 'existing', fileName: 'DSC0001.ARW', filePath: 'D:/Archive/DSC0001.ARW', fileSize: 42000000 }],
    );
    assert.equal(candidates[0].isDuplicate, true, 'DSC0001.ARW déjà au catalogue doit être détecté comme doublon et décoché');
    assert.equal(candidates[0].checked, false);
    assert.equal(candidates[1].isDuplicate, false);
    assert.equal(candidates[1].checked, true);
    assert.equal(filterImportCandidates(candidates, 'raw').length, 1);
    assert.equal(filterImportCandidates(candidates, 'new').length, 1);

    // 34b. Géométrie Guided Upright (2–4 lignes tracées sur la photo) + Constrain Crop avec panoramique X / Y
    const guided = solveGuidedUprightParams([
        // 2 verticales de façade qui convergent vers le haut + 1 ligne d'horizon penchée
        { x1: 0.24, y1: 0.15, x2: 0.18, y2: 0.85, kind: 'vertical' },
        { x1: 0.76, y1: 0.15, x2: 0.82, y2: 0.85, kind: 'vertical' },
        { x1: 0.10, y1: 0.52, x2: 0.90, y2: 0.48, kind: 'horizontal' },
    ], 1.5);
    assert.equal(guided.verticalCount, 2);
    assert.equal(guided.horizontalCount, 1);
    assert.ok(guided.perspectiveV !== 0, 'Deux verticales convergentes doivent calculer une correction trapézoïdale verticale');
    assert.ok(guided.straighten > 0, 'L’horizon montant à gauche / descendant à droite doit être redressé');

    const cropVp = computeConstrainedCropViewport({
        straighten: guided.straighten,
        perspectiveV: guided.perspectiveV,
        perspectiveH: 0,
        aspectRatio: 1.5,
        constrainCrop: true,
        offsetXPct: 55,
        offsetYPct: -35,
    });
    assert.ok(cropVp.effectiveZoom > 1.05, 'Constrain Crop doit calculer un zoom inscrit sans coins noirs');
    assert.ok(cropVp.panX > 0 && cropVp.panY < 0, 'Le panoramique X/Y sous Constrain Crop doit déplacer le cadrage sans sortir de la zone sûre');

    // 34c. Constructeur de Smart Albums & Recherche Structurée
    const parsedQ = parseStructuredCatalogQuery('iso:800..6400 rating:>=4 flag:pick camera:canon portrait');
    assert.equal(matchesStructuredCatalogQuery({
        iso: 3200, rating: 5, flag: 1, cameraMake: 'Canon', cameraModel: 'EOS R5', fileName: 'Portrait_Soir.CR3',
    }, parsedQ), true);
    assert.equal(matchesStructuredCatalogQuery({
        iso: 100, rating: 5, flag: 1, cameraMake: 'Canon', cameraModel: 'EOS R5', fileName: 'Portrait_Soir.CR3',
    }, parsedQ), false);

    const customAlbum = {
        name: 'Reportage Nuit 4★+',
        match: 'all',
        rules: [
            { field: 'rating', op: 'gte', value: '4' },
            { field: 'iso', op: 'gte', value: '1600' },
        ],
    };
    assert.equal(evaluateSmartAlbumRules({ rating: 4, iso: 3200 }, customAlbum), true);
    assert.equal(evaluateSmartAlbumRules({ rating: 5, iso: 400 }, customAlbum), false);

    // 34d. Mots-clés hiérarchiques (`lr:hierarchicalSubject`) + Outil Peintre de Grille (`Spray Painter`) + Quick Develop
    const kwExp = expandHierarchicalKeywordPath('Lieu > France > Auvergne-Rhône-Alpes > Lyon');
    assert.equal(kwExp.lrSubject, 'Lieu|France|Auvergne-Rhône-Alpes|Lyon');
    assert.equal(kwExp.flatTags.length, 4);
    const kwTree = buildHierarchicalKeywordsTree(['Lieu > France > Lyon', 'Lieu > France > Paris']);
    assert.equal(kwTree.length, 1);
    assert.equal(kwTree[0].children[0].children.length, 2);

    const paintedPhoto = applyGridPainterToPhoto(
        { id: 'ph1', keywords: ['Archive'], hierarchicalKeywords: [] },
        { enabled: true, mode: 'keywords', keywordPath: 'Nature > Montagne' },
    );
    assert.ok(paintedPhoto.keywords.includes('Montagne') && paintedPhoto.hierarchicalKeywords.includes('Nature|Montagne'));

    const qd = applyQuickDevelopDelta({ exposure: 0.3, clarity: 10 }, 'exposure', 0.33);
    assert.equal(qd.exposure, 0.63);

    // 34e. Suppression des Pixels Chauds capteur & Détection automatique 1-clic des Poussières capteur
    const astroImg = new Uint8Array(40 * 40 * 4).fill(28);
    for (let i = 3; i < astroImg.length; i += 4) astroImg[i] = 255;
    // Pixel chaud rouge vif isolé en (20, 20)
    const hotIdx = (20 * 40 + 20) * 4;
    astroImg[hotIdx] = 255; astroImg[hotIdx + 1] = 24; astroImg[hotIdx + 2] = 25;
    const hotRes = suppressHotPixelsRgba(astroImg, 40, 40, 75);
    assert.ok(hotRes.fixedCount >= 1 && hotRes.data[hotIdx] < 45, 'Le pixel chaud isolé doit être supprimé par le filtre médian conditionnel');

    const skyImg = new Uint8Array(64 * 64 * 4);
    for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
            const p = (y * 64 + x) * 4;
            let lum = 205;
            // Tache circulaire sombre de poussière capteur centrée en (32, 24)
            const d = Math.hypot(x - 32, y - 24);
            if (d <= 3.2) lum = 135;
            skyImg[p] = lum; skyImg[p + 1] = lum + 6; skyImg[p + 2] = Math.min(255, lum + 20); skyImg[p + 3] = 255;
        }
    }
    const dustSpots = detectSensorDustSpots(skyImg, 64, 64, { sensitivity: 65 });
    assert.ok(dustSpots.length >= 1, 'La poussière capteur dans le ciel uniforme doit être détectée en 1 clic');
    assert.ok(Math.hypot(dustSpots[0].x - 32 / 64, dustSpots[0].y - 24 / 64) < 0.08, 'La pastille de correction générée doit viser la poussière détectée');
});

// 35. Partie 3 (v2.1.0) : Geste Universel Ctrl+Alt+Drag, Pipette 3×3/5×5/11×11, Crayon/Éponge/Gomme Magique, Puppet & Cylinder Warp, Galeries de Flou (4) & Galerie de 19 Filtres, Area Type + Warp Text + OpenType ss01-ss20, Courbe au Crayon & Edit > Fill
test('35. Partie 3 (v2.1.0) : Geste Pinceau Ctrl+Alt+Drag, Pipette Moyennée, Crayon/Éponge/Gomme Magique, Puppet & Cylinder Warp, 4 Flous + 19 Filtres, Area Type + Warp Text + OpenType, Courbe Crayon & Edit > Fill', () => {
    assert.equal(typeof openFilterAndBlurGalleryModal, 'function');
    assert.equal(typeof openEditFillModal, 'function');
    assert.equal(typeof openTypeWarpAndOpenTypeModal, 'function');

    // 35a. Geste universel de diamètre/dureté pinceau (Windows/Ubuntu Clic-droit vs macOS Ctrl+Option Clic-gauche) + Courbe de pression
    assert.equal(isBrushLiveResizeGesture({ ctrlKey: true, altKey: true, button: 2, buttons: 2 }, { os: 'windows' }), true);
    assert.equal(isBrushLiveResizeGesture({ ctrlKey: true, altKey: true, button: 0, buttons: 1 }, { os: 'macos' }), true);
    assert.equal(isBrushLiveResizeGesture({ ctrlKey: true, altKey: false, button: 2, buttons: 2 }, { os: 'linux' }), false);
    assert.ok(evaluateStylusPressureCurve(0.5, 0.6) > evaluateStylusPressureCurve(0.5, 1.8), 'Une courbe souple (gamma<1) doit répondre plus fort à mi-pression qu’une courbe ferme');

    // 35b. Outils boîte complète : Crayon 1px aliasé, Éponge, Gomme Magique, Art History, Pipette 3×3/5×5 & Perspective Crop
    const canvas16 = new Uint8Array(16 * 16 * 4).fill(180);
    for (let i = 3; i < canvas16.length; i += 4) canvas16[i] = 255;
    stampAliasedPencil1px(canvas16, 16, 16, 4, 4, 1, { r: 12, g: 34, b: 56, a: 255 });
    assert.equal(canvas16[(4 * 16 + 4) * 4], 12, 'Le Crayon 1 px doit écrire un pixel franc sans bavure anti-aliasée');
    assert.equal(canvas16[(4 * 16 + 5) * 4], 180);

    const avgSample = sampleEyedropperAverageRgba(canvas16, 16, 16, 4, 4, 3);
    assert.ok(avgSample.r > 12 && avgSample.r < 180, 'La pipette 3×3 doit moyenner le pixel central et ses 8 voisins');

    const colorPatch = new Uint8Array(12 * 12 * 4);
    for (let i = 0; i < 144; i++) {
        colorPatch[i * 4] = 210; colorPatch[i * 4 + 1] = 90; colorPatch[i * 4 + 2] = 70; colorPatch[i * 4 + 3] = 255;
    }
    applySpongeBrushDab(colorPatch, 12, 12, 6, 6, 5, 'desaturate', 0.85);
    const cIdx = (6 * 12 + 6) * 4;
    assert.ok(Math.abs(colorPatch[cIdx] - colorPatch[cIdx + 1]) < 60, 'L’outil Éponge (Désaturer) doit rapprocher R, G, B de la luminance');

    const erasedCount = applyMagicEraserFlood(new Uint8Array(canvas16), 16, 16, 0, 0, 20, true);
    assert.ok(erasedCount >= 250, 'La Gomme Magique contiguë doit rendre le fond uni transparent en 1 clic');
    assert.equal(applyArtHistoryStrokesRgba(new Uint8Array(canvas16), colorPatch, 12, 12, 6, 6, 4).length, 16 * 16 * 4);
    const pCrop = applyPerspectiveCropRgba(canvas16, 16, 16, [{ x: 2, y: 2 }, { x: 14, y: 3 }, { x: 15, y: 14 }, { x: 1, y: 13 }], 10, 10);
    assert.equal(pCrop.data.length, 10 * 10 * 4);

    // 35c. Déformation de la Marionnette (par épingles) & Cylindre (`Cylinder Warp`)
    const subjectImg = new Uint8Array(24 * 24 * 4);
    for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
            const p = (y * 24 + x) * 4;
            subjectImg[p] = x * 10; subjectImg[p + 1] = y * 10; subjectImg[p + 2] = 140; subjectImg[p + 3] = 255;
        }
    }
    const puppetOut = applyPinWarpRgba(subjectImg, 24, 24, [
        { srcX: 6, srcY: 18, dstX: 6, dstY: 18 },   // Épingle d'ancrage fixe au pied
        { srcX: 18, srcY: 6, dstX: 14, dstY: 10 },  // Épingle déplacée à la main
    ]);
    assert.equal(puppetOut.length, 24 * 24 * 4);
    assert.ok(Math.abs(puppetOut[(18 * 24 + 6) * 4] - subjectImg[(18 * 24 + 6) * 4]) <= 1, 'L’épingle fixe doit maintenir son articulation immobile');
    assert.ok(Math.abs(puppetOut[(10 * 24 + 14) * 4] - subjectImg[(6 * 24 + 18) * 4]) <= 8, 'L’épingle déplacée (18,6 -> 14,10) doit entraîner les pixels de l’articulation vers la nouvelle cible');

    const cylOut = applyCylinderWarpRgba(subjectImg, 24, 24, { curvature: 0.5, verticalArc: 0.15, shading: 0.2 });
    assert.equal(cylOut.length, 24 * 24 * 4);

    // 35d. Galerie de Flous interactifs (4 modes) & Galerie complète des 19 Filtres (avec masque de sélection)
    for (const mode of ['iris', 'field', 'tilt-shift', 'spin']) {
        const blurred = applyBlurGalleryRgba(subjectImg, 24, 24, { mode, blurPx: 5, centerX: 0.5, centerY: 0.5 });
        assert.equal(blurred.length, 24 * 24 * 4, `Échec Galerie de flou mode ${mode}`);
    }

    assert.equal(FILTER_GALLERY_CATALOG.length, 19, 'La Galerie de Filtres doit proposer exactement les 19 filtres');
    const halfMask = new Uint8Array(16 * 16);
    for (let i = 0; i < 128; i++) halfMask[i] = 255; // Sélection sur la moitié haute uniquement
    const sub16 = subjectImg.subarray(0, 16 * 16 * 4);
    for (const f of FILTER_GALLERY_CATALOG) {
        const filtered = applyFilterGalleryEffectRgba(sub16, 16, 16, f.id, { amount: 55, scale: 50 }, halfMask);
        assert.equal(filtered.length, 16 * 16 * 4, `Échec du filtre ${f.id}`);
        assert.equal(filtered[(14 * 16 + 8) * 4], sub16[(14 * 16 + 8) * 4], `Le filtre ${f.id} doit respecter strictement les pixels hors sélection`);
    }

    // 35e. Typographie : Texte Captif (`Area Type` Ellipse/Losange), `Warp Text` éditable & OpenType `ss01–ss20`
    const ellipseLines = layoutAreaTypeLines(
        'Kaona Darkroom Studio permet de composer du texte captif directement dans une ellipse vectorielle.',
        240,
        180,
        { shapeKind: 'ellipse', fontSize: 16, padding: 10 },
    );
    assert.ok(ellipseLines.length >= 3);
    assert.ok(ellipseLines[1].maxWidth >= ellipseLines[0].maxWidth, 'Dans une ellipse, la corde horizontale s’élargit en allant du sommet vers l’équateur');

    const arcMid = computeWarpTextGlyphTransform(0.5, 'arc', 60);
    const arcEnd = computeWarpTextGlyphTransform(0.0, 'arc', 60);
    assert.ok(arcMid.dyFactor < arcEnd.dyFactor, 'Le sommet d’un Warp Text en Arc (+60%) doit s’élever au centre (dy < 0)');

    const otCss = buildOpenTypeFeatureSettings({ ligatures: true, smallCaps: true, stylisticSets: [1, 7, 20] });
    assert.ok(otCss.includes('"smcp" 1') && otCss.includes('"ss01" 1') && otCss.includes('"ss20" 1'));

    // 35f. Courbe au Crayon 256 entrées + 3 Pipettes Niveaux Noir/Gris/Blanc + `Édition > Remplir… (Shift+F5)`
    const rawLut = new Uint8Array(256);
    for (let i = 0; i < 256; i++) rawLut[i] = i;
    rawLut[128] = 250; // Pic dessiné à main levée
    const smoothedLut = smoothPencilCurveLut256(rawLut, 3);
    assert.equal(smoothedLut.length, 256);
    assert.ok(smoothedLut[128] < 250 && smoothedLut[128] > 140, 'Le lissage de la courbe au crayon doit adoucir le pic sans écraser la forme');

    const wbPts = solveLevelsWhiteBlackGrayPoints({
        blackSampleRgb: { r: 12, g: 14, b: 18 },
        graySampleRgb: { r: 145, g: 128, b: 112 },
        whiteSampleRgb: { r: 245, g: 242, b: 238 },
    });
    assert.equal(wbPts.black.r, 12);
    assert.equal(wbPts.white.b, 238);
    assert.notEqual(wbPts.gamma.r, wbPts.gamma.b, 'La pipette de point gris doit ajuster le gamma par canal pour neutraliser la dominante chaude');

    const filled50 = applyEditFillRgba(new Uint8Array(8 * 8 * 4), 8, 8, { contents: 'gray50', opacity: 100 });
    assert.equal(filled50[0], 128);
    assert.equal(filled50[3], 255);
});

// 36. Compatibilité Multi-Plateforme macOS 12+ & Ubuntu Linux 22.04/24.04 + Intégrité Standards Kaona Suite v2.1.0
test('36. Compatibilité macOS & Ubuntu Linux (v2.1.0) : Bundles .dmg/.deb/.AppImage WebKitGTK 4.1, Menu Natif macOS, Sidecars .XMP Insensibles à la Casse, Écriture Atomique, DCIM Multi-OS & Second Écran', () => {
    assert.equal(detectRuntimeOs({ os: 'macos' }), 'macos');
    assert.equal(detectRuntimeOs({ os: 'linux' }), 'linux');
    assert.equal(detectRuntimeOs({ os: 'windows' }), 'windows');

    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    const tauriConf = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const caps = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'capabilities', 'default.json'), 'utf8'));
    const cargoToml = fs.readFileSync(path.join(rootDir, 'src-tauri', 'Cargo.toml'), 'utf8');

    assert.equal(pkg.version, '2.4.1');
    assert.equal(tauriConf.version, '2.4.1');
    assert.ok(cargoToml.includes('version = "2.4.1"'));

    // Bundles Windows + macOS + Ubuntu Linux ("all" ou liste explicite)
    const targets = tauriConf.bundle?.targets;
    assert.ok(
        targets === 'all' || (Array.isArray(targets) && ['nsis', 'dmg', 'app', 'deb', 'appimage'].every((t) => targets.includes(t))),
        `Cibles d'empaquetage Windows/macOS/Ubuntu invalides dans tauri.conf.json : ${JSON.stringify(targets)}`,
    );
    assert.equal(tauriConf.bundle?.macOS?.minimumSystemVersion, '12.0');
    assert.ok(tauriConf.bundle?.linux?.rpm && tauriConf.bundle?.linux?.appimage);
    const debDeps = tauriConf.bundle?.linux?.deb?.depends || [];
    assert.ok(debDeps.some((d) => d.includes('webkit2gtk-4.1')), 'Le paquet Ubuntu .deb doit déclarer libwebkit2gtk-4.1-0 pour Ubuntu 22.04/24.04');

    // Permissions Tauri pour la fenêtre principale ET le Second Écran (`second-display`)
    assert.ok(caps.windows.includes('main') && caps.windows.includes('second-display'));

    // Vérifications Rust : Menu natif macOS, Sidecar XMP insensible à la casse sous Linux ext4, écriture atomique & volumes DCIM multi-OS
    const menuRs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'menu.rs'), 'utf8');
    assert.ok(menuRs.includes('build_mac_menu') && menuRs.includes('menu:action') && menuRs.includes('save-inplace'));

    const filesRs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'files.rs'), 'utf8');
    assert.ok(filesRs.includes('write_binary_file_atomic') && filesRs.includes('write_text_file_atomic'), 'Écriture atomique (.kaona-tmp + rename) requise');
    assert.ok(filesRs.includes('detect_removable_dcim_volumes') && filesRs.includes('/Volumes') && filesRs.includes('/run/media'), 'Détection DCIM requise sur Windows, macOS (/Volumes) et Ubuntu (/media, /run/media)');
    assert.ok(filesRs.includes('find_existing_xmp_sidecar'), 'Résolution .xmp/.XMP insensible à la casse requise sur Linux ext4/btrfs');

    const scanRs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'scan.rs'), 'utf8');
    assert.ok(scanRs.includes('read_bounded_prefix'), 'Lecture RAW bornée à 6 Mio requise pour les grands catalogues sur cartes SD');
});

// 37. Persistance Profonde v2.2.0 : .PSB 64-bit (> 2 Go), Objets Dynamiques sans perte (`lnk2`/`KASO` + `SoLd`), Filtres Dynamiques (`FMsk`) & .TIFF Multi-Calques (Tag 37724)
test('37. Persistance Profonde v2.2.0 : .PSB 64-bit (v2), Smart Objects sans perte (lnk2/SoLd), Smart Filters (FMsk) & .TIFF Multi-Calques 8/16-bit (Tag 37724)', () => {
    const w = 16;
    const h = 12;
    const studioSrc = createInitialStudioState();
    studioSrc.docName = 'Master_Affiche_Cinema.psb';
    studioSrc.width = w;
    studioSrc.height = h;
    studioSrc.bitDepth = 16;
    studioSrc.smartPool = createSmartObjectPool();

    // Ressource Smart Object haute résolution (24×20) indépendante de la taille du document (16×12)
    const smartW = 24;
    const smartH = 20;
    const smartRgba = new Uint8Array(smartW * smartH * 4);
    for (let i = 0; i < smartW * smartH; i++) {
        smartRgba[i * 4] = (i * 7) & 255;
        smartRgba[i * 4 + 1] = (i * 13 + 40) & 255;
        smartRgba[i * 4 + 2] = (i * 29 + 90) & 255;
        smartRgba[i * 4 + 3] = 255;
    }
    registerOrUpdateSmartResource(studioSrc.smartPool, {
        id: 'smartres_hero_24x20',
        name: 'Logo_Vector_HD.psb',
        width: smartW,
        height: smartH,
        rgba: smartRgba,
    });

    const bgRgba = new Uint8Array(w * h * 4);
    const fgRgba = new Uint8Array(w * h * 4);
    const fgMask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
        bgRgba[i * 4] = 28;
        bgRgba[i * 4 + 1] = 42;
        bgRgba[i * 4 + 2] = 68;
        bgRgba[i * 4 + 3] = 255;

        fgRgba[i * 4] = 220;
        fgRgba[i * 4 + 1] = 175;
        fgRgba[i * 4 + 2] = 95;
        fgRgba[i * 4 + 3] = 240;
        fgMask[i] = i % 2 === 0 ? 255 : 128;
    }

    studioSrc.layers = [
        {
            id: 'lyr-bg',
            name: 'Fond Studio',
            kind: 'raster',
            width: w,
            height: h,
            x: 0,
            y: 0,
            opacity: 1,
            fillOpacity: 1,
            visible: true,
            blendMode: 'source-over',
            rgba: bgRgba,
        },
        {
            id: 'lyr-smart',
            name: 'Héros Smart Object',
            kind: 'raster',
            width: w,
            height: h,
            x: 0,
            y: 0,
            opacity: 0.92,
            fillOpacity: 0.85,
            visible: true,
            blendMode: 'screen',
            rgba: fgRgba,
            maskAlpha: fgMask,
            smartObject: true,
            smartResourceId: 'smartres_hero_24x20',
            smartDevelop: { exposure: 0.45, contrast: 18 },
            smartFilters: [
                { id: 'sf-blur', type: 'gaussian-blur', enabled: true, opacity: 100, blendMode: 'normal', params: { radius: 4.5 } },
                { id: 'sf-sharpen', type: 'unsharp-mask', enabled: true, opacity: 80, blendMode: 'luminosity', params: { amount: 95, radius: 1.2 } },
            ],
        },
        {
            id: 'lyr-adj',
            name: 'Virage Cinéma',
            kind: 'adjustment',
            width: w,
            height: h,
            x: 0,
            y: 0,
            opacity: 0.75,
            fillOpacity: 1,
            visible: true,
            blendMode: 'source-over',
            adjustment: { type: 'brightness', brightness: 12, contrast: 24 },
        },
    ];

    // 37a. Aller-retour .PSB 64-bit (version = 2) + Smart Objects (`lnk2` KASO + `SoLd`) + Smart Filters (`FMsk`)
    const psbBytes = exportStudioToPsdBytes(studioSrc, { psb: true });
    assert.ok(psbBytes instanceof Uint8Array && psbBytes.length > 512);
    const psbView = new DataView(psbBytes.buffer, psbBytes.byteOffset, psbBytes.byteLength);
    assert.equal(String.fromCharCode(psbBytes[0], psbBytes[1], psbBytes[2], psbBytes[3]), '8BPS');
    assert.equal(psbView.getUint16(4, false), 2, 'Un fichier .PSB BigDocument doit porter la version 2 dans l’en-tête 8BPS');

    const studioReloadedPsb = createInitialStudioState();
    const decPsb = loadPsdBytesIntoStudio(studioReloadedPsb, psbBytes, 'Master_Affiche_Cinema.psb');
    assert.equal(decPsb.isPsb, true);
    assert.equal(decPsb.format, 'psb');
    assert.equal(studioReloadedPsb.layers.length, 3);
    assert.equal(studioReloadedPsb.layers[1].smartObject, true);
    assert.equal(studioReloadedPsb.layers[1].smartResourceId, 'smartres_hero_24x20');
    assert.equal(studioReloadedPsb.layers[1].smartDevelop.exposure, 0.45);
    assert.equal(studioReloadedPsb.layers[1].smartFilters.length, 2);
    assert.equal(studioReloadedPsb.layers[1].smartFilters[0].type, 'gaussian-blur');
    assert.equal(studioReloadedPsb.layers[1].smartFilters[0].params.radius, 4.5);
    assert.equal(studioReloadedPsb.layers[1].maskAlpha[0], 255);
    assert.equal(studioReloadedPsb.layers[1].maskAlpha[1], 128);

    // Vérification bit-exacte du tampon source Smart Object 24×20 restauré dans `smartPool`
    assert.ok(studioReloadedPsb.smartPool.has('smartres_hero_24x20'), 'Le SmartPool doit restaurer la ressource embarquée dans lnk2');
    const restoredSmart = studioReloadedPsb.smartPool.get('smartres_hero_24x20');
    assert.equal(restoredSmart.width, smartW);
    assert.equal(restoredSmart.height, smartH);
    assert.deepEqual(Array.from(restoredSmart.rgba.slice(0, 64)), Array.from(smartRgba.slice(0, 64)));

    // 37b. Aller-retour .TIFF Multi-Calques 16-bit & 8-bit (Tag 37724 Adobe ImageSourceData)
    const tiffBytes16 = exportStudioToMultiLayerTiffBytes(studioSrc);
    assert.equal(tiffBytes16[0], 0x49); // 'I'
    assert.equal(tiffBytes16[1], 0x49); // 'I'
    assert.equal(tiffBytes16[2], 42);

    const extracted16 = extractTiffLayerSourceData(tiffBytes16);
    assert.ok(extracted16 instanceof Uint8Array && extracted16.length > 26, 'Le tag TIFF 37724 doit retourner le flux PSD 8BPS multi-calques');
    const decExtracted = decodePsdDocument(extracted16);
    assert.equal(decExtracted.width, w);
    assert.equal(decExtracted.height, h);
    assert.equal(decExtracted.bitDepth, 16);

    const decTiff = detectAndDecodeMultiFormatDocument(tiffBytes16, 'Master_Archivage.tif');
    assert.ok(decTiff, 'detectAndDecodeMultiFormatDocument doit décoder un .TIFF multi-calques');
    assert.equal(decTiff.format, 'tiff-layers');
    assert.equal(decTiff.layers.length, 3);

    const studioReloadedTiff = createInitialStudioState();
    loadPsdBytesIntoStudio(studioReloadedTiff, tiffBytes16, 'Master_Archivage.tif');
    assert.equal(studioReloadedTiff.sourceFormat, 'tiff-layers');
    assert.equal(studioReloadedTiff.layers.length, 3);
    assert.equal(studioReloadedTiff.layers[2].kind, 'adjustment');
    assert.equal(studioReloadedTiff.layers[2].adjustment.contrast, 24);
    assert.ok(studioReloadedTiff.smartPool.has('smartres_hero_24x20'));
});

// 38. Architecture Haute Charge v2.2.0 : Compositeur Multi-Calques WebGL2 (27 Modes GLSL ES 3.00) & Pool de Web Workers Annulables
{
    assert.equal(BLEND_MODE_TO_GL_ID['source-over'], 0);
    assert.equal(BLEND_MODE_TO_GL_ID.normal, 0);
    for (const mode of BLEND_MODES_27) {
        const modeId = typeof mode === 'string' ? mode : mode.id;
        assert.equal(typeof BLEND_MODE_TO_GL_ID[modeId], 'number', `Mode de fusion manquant dans BLEND_MODE_TO_GL_ID : ${modeId}`);
    }
    assert.ok(STUDIO_WEBGL2_VERTEX_SHADER.includes('#version 300 es'));
    assert.ok(STUDIO_WEBGL2_FRAGMENT_SHADER.includes('#version 300 es') && STUDIO_WEBGL2_FRAGMENT_SHADER.includes('applyBlend27'));

    const compHeadless = new StudioWebglCompositor();
    assert.equal(compHeadless.init(), false, 'En environnement Node sans DOM/GPU, StudioWebglCompositor.init() doit basculer proprement sur false');
    assert.equal(canCompositeFastOnWebgl({ width: 1920, height: 1080, layers: [] }), false);

    // Vérification asynchrone du Pool de Workers (avec progression + annulation AbortController)
    const srcBuf = new Uint8ClampedArray(12 * 10 * 4);
    for (let i = 0; i < 12 * 10; i++) {
        srcBuf[i * 4] = 180;
        srcBuf[i * 4 + 1] = 110;
        srcBuf[i * 4 + 2] = 60;
        srcBuf[i * 4 + 3] = 255;
    }
    const progressSteps = [];
    const fgRes = await runStudioWorkerTask(
        'filter-gallery',
        {
            rgbaBuffer: srcBuf.buffer.slice(0),
            width: 12,
            height: 10,
            effectId: 'poster-edges',
            params: { intensity: 4, detail: 5 },
        },
        { onProgress: (pct) => progressSteps.push(pct) },
    );
    assert.ok(fgRes.rgbaBuffer instanceof ArrayBuffer && fgRes.rgbaBuffer.byteLength === 12 * 10 * 4);
    assert.ok(progressSteps.length >= 2 && progressSteps[progressSteps.length - 1] === 100);

    const tiffWorkerRes = await runStudioWorkerTask('tiff-multilayer-encode', {
        tiffSpec: {
            rgbaPixels: new Uint8Array(8 * 8 * 4).fill(200),
            width: 8,
            height: 8,
            bitsPerSample: 8,
            psdBytes: encodePsdDocument({
                width: 8,
                height: 8,
                layers: [{ name: 'Fond', width: 8, height: 8, rgba: new Uint8Array(8 * 8 * 4).fill(200) }],
            }),
        },
    });
    assert.ok(tiffWorkerRes.bytesBuffer instanceof ArrayBuffer && tiffWorkerRes.bytesBuffer.byteLength > 200);

    const abortCtrl = new AbortController();
    abortCtrl.abort();
    let abortedProperly = false;
    try {
        await runStudioWorkerTask('puppet-warp', { rgbaBuffer: srcBuf.buffer.slice(0), width: 12, height: 10, pins: [] }, { signal: abortCtrl.signal });
    } catch (err) {
        abortedProperly = err?.name === 'AbortError';
    }
    assert.equal(abortedProperly, true, 'Une tâche Worker annulée via AbortSignal doit lever une erreur AbortError');
    assert.equal(hasActiveStudioWorkerTasks(), false);
    assert.equal(cancelActiveStudioWorkerTasks(), 0);

    passed++;
    console.log('  ✓ 38. Architecture Haute Charge v2.2.0 : Compositeur WebGL2 (27 Modes GLSL ES 3.00) & Pool de Web Workers Annulables');
}

// 39. Intégrité Release Finale v2.2.0 : Zéro Warning Rust/NSIS, Polish.nsh UTF-8 pur (sans double BOM), Mise à Jour 1-Clic SHA-256, Scripts .exe/.dmg/.deb & CI/CD
test('39. Release Finale v2.2.0 : Polish.nsh UTF-8 pur, Zéro Code Mort Rust, Updater 1-Clic SHA-256, Scripts Multi-OS (.exe/.dmg/.deb) & Standards Kaona Suite', () => {
    // 39a. Vérification stricte de `src-tauri/nsis/Polish.nsh` (UTF-8 sans BOM car tauri-bundler préfixe déjà EF BB BF à la copie)
    const polishNshPath = path.join(rootDir, 'src-tauri', 'nsis', 'Polish.nsh');
    assert.ok(fs.existsSync(polishNshPath), 'src-tauri/nsis/Polish.nsh manquant');
    const polishRaw = fs.readFileSync(polishNshPath);
    assert.ok(
        !(polishRaw[0] === 0xef && polishRaw[1] === 0xbb && polishRaw[2] === 0xbf),
        'Polish.nsh ne doit pas contenir de BOM source afin d’éviter un double BOM lors de la copie par tauri-bundler',
    );
    const polishText = polishRaw.toString('utf8');
    const langStringMatches = polishText.match(/LangString\s+\w+\s+\$\{LANG_POLISH\}/g) || [];
    assert.equal(langStringMatches.length, 27, 'Polish.nsh doit traduire les 27 clés LangString NSIS de Tauri');

    const tauriConf = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    assert.equal(tauriConf.bundle?.windows?.nsis?.customLanguageFiles?.Polish, 'nsis/Polish.nsh');
    // L'installeur ne lance pas l'application tout seul.
    const nsisHooks = fs.readFileSync(path.join(rootDir, 'src-tauri', 'nsis', 'hooks.nsh'), 'utf8');
    assert.equal(tauriConf.bundle?.windows?.nsis?.installerHooks, 'nsis/hooks.nsh');
    assert.match(nsisHooks, /^!define MUI_FINISHPAGE_RUN_NOTCHECKED\s*$/m, 'La case « Lancer » de la page de fin NSIS doit être décochée par défaut');
    assert.ok(!/RunAsUser|^\s*Exec(Shell)?\s+["'$]*\$INSTDIR/m.test(nsisHooks), 'Les hooks NSIS ne doivent pas lancer l’application');
    const updaterSrc = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'files.rs'), 'utf8');
    assert.ok(!/["']\/R["']/.test(updaterSrc), 'L’updater ne doit pas passer /R à l’installeur (relance automatique)');

    // Paquet MSIX Microsoft Store (scripts/build-msix.mjs), à côté du build NSIS.
    const packagingSrc = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'packaging.rs'), 'utf8');
    assert.ok(packagingSrc.includes('fn GetCurrentPackageFullName(') && packagingSrc.includes('ERROR_INSUFFICIENT_BUFFER: i32 = 122'));
    const updaterHead = updaterSrc.slice(updaterSrc.indexOf('pub async fn download_and_launch_update('));
    assert.ok(updaterHead.indexOf('crate::packaging::is_msix_packaged()') !== -1
        && updaterHead.indexOf('crate::packaging::is_msix_packaged()') < updaterHead.indexOf('parse_release_version'),
        'Paquet MSIX : l’updater intégré refuse avant tout téléchargement');
    const libRsMsix = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'lib.rs'), 'utf8');
    assert.ok(libRsMsix.includes('distribution: packaging::distribution_channel(),'));
    assert.ok(/fn set_launch_at_startup\(enabled: bool\) -> Result<bool, String> \{\s*if packaging::is_msix_packaged\(\)/.test(libRsMsix), 'MSIX : pas de clé Run');
    const modalsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'modals.js'), 'utf8');
    assert.ok(modalsSrc.includes('if (checkingUpdate || isStoreManagedPlatform(state)) return;'));
    assert.ok(modalsSrc.includes('if (!updateStatus?.downloadUrl || isStoreManagedPlatform(state)) return;'));
    assert.ok(modalsSrc.includes('Mises à jour installées par le Microsoft Store'));
    // Interface anglaise : la ligne du Store et l'infobulle de démarrage ne restent plus en français (2.4.0).
    assert.equal(translateUiText('Mises à jour installées par le Microsoft Store', 'en'), 'Updates are installed by the Microsoft Store');
    assert.equal(translateUiText('Version Microsoft Store : Paramètres Windows > Applications > Démarrage', 'en'), 'Microsoft Store version: Windows Settings > Apps > Startup');
    assert.equal(translateUiText('v2.4.0 — Rechercher une mise à jour', 'en'), 'v2.4.0 — Check for updates');
    assert.equal(translateUiText('Mises à jour installées par le Microsoft Store', 'fr'), 'Mises à jour installées par le Microsoft Store');
    assert.ok(!modalsSrc.includes('Windows 11 Desktop'), 'pas de « Windows 11 » affiché sous Windows 10');
    assert.ok(fs.readFileSync(path.join(rootDir, 'src', 'hosts', 'host-tauri.js'), 'utf8').includes("distribution: info.distribution === 'msix' ? 'msix' : 'direct',"));
    assert.equal(msixBuild.msixVersion('2.4.1'), '2.4.1.0');
    assert.throws(() => msixBuild.msixVersion('2.70000.0'));
    assert.ok(msixBuild.validIdentityName('Kaonaya.KaonaFrame') && !msixBuild.validIdentityName('Kaona Frame'));
    const msixLangs = msixBuild.manifestLanguages(fs.readFileSync(path.join(rootDir, 'src', 'services', 'i18n.js'), 'utf8'));
    assert.equal(msixLangs.length, 15);
    assert.equal(msixLangs[0], 'en-US', 'Langue par défaut du paquet : anglais');
    const fta = msixBuild.fileTypeAssociations(tauriConf.bundle?.fileAssociations);
    for (const ext of ['dng', 'xmp', 'cube', 'psd', 'cr3', 'tiff']) assert.ok(fta.includes(`<uap:FileType>.${ext}</uap:FileType>`), `association .${ext}`);
    assert.ok(!/<uap:FileType>\.[A-Z]/.test(fta), 'extensions en minuscules, sans doublon de casse');
    const appxTemplate = fs.readFileSync(path.join(rootDir, 'src-tauri', 'msix', 'AppxManifest.xml'), 'utf8');
    assert.throws(() => msixBuild.renderManifest(appxTemplate, {}));
    const rendered = msixBuild.renderManifest(appxTemplate, {
        IDENTITY_NAME: 'Kaonaya.KaonaFrame', PUBLISHER: 'CN=Kaonaya', PUBLISHER_DISPLAY_NAME: 'Kaonaya', VERSION: '2.4.1.0',
        EXECUTABLE: 'kaona-darkroom.exe', DESCRIPTION: 'x', RESOURCES: '', FILE_TYPE_ASSOCIATIONS: fta,
    });
    assert.ok(!rendered.includes('{{') && rendered.includes('EntryPoint="Windows.FullTrustApplication"') && rendered.includes('<rescap:Capability Name="runFullTrust" />'));
    for (const logo of rendered.matchAll(/="Assets\\([A-Za-z0-9]+)\.png"/g)) {
        assert.ok(fs.existsSync(path.join(rootDir, 'src-tauri', 'msix', 'Assets', `${logo[1]}.scale-100.png`)), `asset MSIX ${logo[1]}`);
    }
    assert.ok(tauriConf.app?.security?.csp?.includes("worker-src 'self' blob:"));
    const assocExts = (tauriConf.bundle?.fileAssociations || []).flatMap((a) => a.ext || []);
    for (const ext of ['psd', 'psb', 'tif', 'tiff', 'ora']) {
        assert.ok(assocExts.includes(ext), `Association de fichier .${ext} manquante dans tauri.conf.json`);
    }

    // 39b. Zéro code mort Rust dans open_files.rs + Updater SHA-256 sécurisé dans files.rs & lib.rs
    const openFilesRs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'open_files.rs'), 'utf8');
    const collectUses = (openFilesRs.match(/collect_from_argv/g) || []).length;
    assert.ok(collectUses >= 2, 'collect_from_argv doit être appelée dans open_files.rs pour éviter tout warning dead_code');

    const filesRs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'files.rs'), 'utf8');
    const libRs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'lib.rs'), 'utf8');
    assert.ok(filesRs.includes('pub async fn download_and_launch_update') && filesRs.includes('Sha256::new()'));
    assert.ok(filesRs.includes('crate::services::update_host()') && filesRs.includes('https://'));
    assert.ok(libRs.includes('files::download_and_launch_update'));

    // 39c. Scripts d'empaquetage Multi-OS (.exe, .dmg, .deb/.AppImage), Workflows GitHub Actions & README.md
    for (const relFile of [
        'scripts/build-desktop.mjs',
        'scripts/release-macos.command',
        'scripts/release-ubuntu.sh',
        '.github/workflows/ci.yml',
        '.github/workflows/release.yml',
        'README.md',
    ]) {
        const abs = path.join(rootDir, relFile);
        assert.ok(fs.existsSync(abs) && fs.statSync(abs).size > 200, `Fichier release manquant ou vide : ${relFile}`);
    }
    const macScript = fs.readFileSync(path.join(rootDir, 'scripts', 'release-macos.command'), 'utf8');
    const ubuntuScript = fs.readFileSync(path.join(rootDir, 'scripts', 'release-ubuntu.sh'), 'utf8');
    assert.ok(!macScript.includes('\r\n'), 'release-macos.command doit utiliser des fins de ligne Unix LF');
    assert.ok(!ubuntuScript.includes('\r\n'), 'release-ubuntu.sh doit utiliser des fins de ligne Unix LF');

    // 39d. Respect absolu des Standards Kaona Suite : 15 langues + Relais Bug Report sécurisé sans webhook Discord en clair
    assert.equal(SUPPORTED_LANGUAGES.length, 15);
    assert.equal(SUPPORTED_LANGUAGES[0].code, 'en');
    assert.ok(SUPPORTED_LANGUAGES.some((l) => l.code === 'ar' && l.rtl === true));
    const modalsJs = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'modals.js'), 'utf8');
    assert.ok(modalsJs.includes("serviceUrl('os', '/api/kaona-os/bug-report')"));
    assert.ok(!modalsJs.includes('discord.com/api/webhooks'), 'Aucun webhook Discord brut ne doit figurer dans le client');

    // 39e. Alignement de l'icône Orbe officielle sur le gabarit optique unifié Kaona Suite (512×512, .png / .ico / .icns)
    for (const pngRel of [
        'public/kaona-darkroom-icon.png',
        'public/favicon.png',
        'src-tauri/icons/app-icon.png',
        'src-tauri/icons/icon.png',
    ]) {
        const buf = fs.readFileSync(path.join(rootDir, pngRel));
        assert.equal(buf[0], 0x89, `${pngRel} doit être un PNG valide`);
        const pngW = buf.readUInt32BE(16);
        const pngH = buf.readUInt32BE(20);
        assert.equal(pngW, 512, `${pngRel} doit mesurer 512 px de large (gabarit optique Kaona)`);
        assert.equal(pngH, 512, `${pngRel} doit mesurer 512 px de haut (gabarit optique Kaona)`);
    }
    const icoBuf = fs.readFileSync(path.join(rootDir, 'src-tauri', 'icons', 'icon.ico'));
    assert.equal(icoBuf.readUInt16LE(0), 0);
    assert.equal(icoBuf.readUInt16LE(2), 1, 'icon.ico doit être un conteneur ICO valide');
    const icnsBuf = fs.readFileSync(path.join(rootDir, 'src-tauri', 'icons', 'icon.icns'));
    assert.equal(icnsBuf.subarray(0, 4).toString('ascii'), 'icns', 'icon.icns doit être un conteneur Apple ICNS valide');

    // 39f. Standard UI unifié Kaona Player / Kaona Capture : polices Inter variable, Wordmark .brand__light, 15 langues & autostart Rust
    assert.ok(fs.existsSync(path.join(rootDir, 'public', 'fonts', 'inter-latin.woff2')), 'public/fonts/inter-latin.woff2 doit exister');
    assert.ok(fs.existsSync(path.join(rootDir, 'public', 'fonts', 'inter-latin-ext.woff2')), 'public/fonts/inter-latin-ext.woff2 doit exister');
    const cssText = fs.readFileSync(path.join(rootDir, 'src', 'styles', 'darkroom.css'), 'utf8');
    assert.ok(cssText.includes('--k-font:') && cssText.includes('.brand__light'), 'darkroom.css doit définir --k-font et .brand__light');
    assert.ok(libRs.includes('fn get_launch_at_startup') && libRs.includes('fn set_launch_at_startup'), 'lib.rs doit exposer get_launch_at_startup et set_launch_at_startup');
    for (const key of ['settings.button', 'settings.livingCover', 'settings.shortcuts', 'settings.launchAtStartup']) {
        for (const lang of SUPPORTED_LANGUAGES) {
            const val = t(key, {}, lang.code);
            assert.ok(typeof val === 'string' && val.length >= 2 && val !== key, `Traduction ${key} manquante pour ${lang.code}`);
        }
    }
});

// 40. Kaona Frame (Lot 1 de la fusion) : 4 onglets, chargement à la demande, Reverse-LUT, LUT partagées, 15 langues
const frameTabs = await import('../src/frame/frame-tabs.js');
const frameLibrary = await import('../src/frame/lut-library.js');
const frameTimeline = await import('../src/frame/motion/timeline.js');
const frameExport = await import('../src/frame/motion/motion-export.js');
const frameReverse = await import('../src/frame/sample/reverse-lut.js');
const frameMotion = await import('../src/frame/motion/motion-renderer.js');

// Chargement à la demande : un seul import par onglet, nouvel essai possible après un échec.
frameTabs.resetFrameWorkspaceCache();
let motionImports = 0;
let sampleImports = 0;
const fakeImporters = {
    motion: async () => { motionImports++; return { mountWorkspace: () => () => {} }; },
    sample: async () => { sampleImports++; if (sampleImports === 1) throw new Error('réseau'); return { mountWorkspace: () => () => {} }; },
};
await frameTabs.loadFrameWorkspace('motion', fakeImporters);
await frameTabs.loadFrameWorkspace('motion', fakeImporters);
let sampleFirstFailed = false;
try { await frameTabs.loadFrameWorkspace('sample', fakeImporters); } catch { sampleFirstFailed = true; }
const sampleRetry = await frameTabs.loadFrameWorkspace('sample', fakeImporters);
let unknownRejected = false;
try { await frameTabs.loadFrameWorkspace('audio', fakeImporters); } catch { unknownRejected = true; }
frameTabs.resetFrameWorkspaceCache();

test('40. Kaona Frame : onglets Develop · Edit · Animate · Grade, chargement à la demande, Reverse-LUT .cube & 15 langues', () => {
    // Onglets et correspondance avec les modules internes
    assert.deepEqual(frameTabs.FRAME_VISIBLE_TABS.map((t) => t.label), ['Develop', 'Edit', 'Animate'], 'Steal The Look (ex-Grade) est un plugin, pas un onglet');
    assert.equal(frameTabs.FRAME_TABS.find((t) => t.id === 'sample').label, 'Steal The Look');
    for (const m of ['library', 'develop', 'print']) assert.equal(frameTabs.frameTabForModule(m), 'develop');
    assert.equal(frameTabs.frameTabForModule('layers'), 'layers');
    assert.equal(frameTabs.frameTabForModule('motion'), 'motion');
    assert.equal(frameTabs.frameTabForModule('sample'), 'sample');
    assert.equal(frameTabs.frameTabForModule('inconnu'), 'develop');
    assert.equal(frameTabs.isFrameWorkspaceModule('motion') && frameTabs.isFrameWorkspaceModule('sample'), true);
    assert.equal(frameTabs.isFrameWorkspaceModule('develop'), false);
    const html = frameTabs.renderFrameTabsHtml({ activeModule: 'print', translate: (k) => `<${k}>` });
    assert.ok(html.includes('id="switch-facet-darkroom-btn"') && html.includes('id="switch-facet-layers-btn"'), 'Les identifiants historiques des onglets Develop et Layers doivent rester');
    assert.ok(/data-frame-tab="develop"[^>]*aria-selected="true"/.test(html.replace(/\s+/g, ' ')), 'Develop doit être actif pour le module Tirage');
    assert.ok(html.includes('&lt;frame.tab.motion.hint&gt;'), 'Les infobulles doivent être échappées');
    assert.equal((html.match(/k-facet-tag/g) || []).length, 0, 'Onglets sans pastille « Beta » ni « PSD »');
    assert.ok(!html.includes('Bêta'), 'Écrire « Beta » sans accent');

    assert.equal(motionImports, 1, 'Le bundle Motion ne doit être importé qu’une fois');
    assert.equal(sampleFirstFailed, true);
    assert.equal(typeof sampleRetry.mountWorkspace, 'function', 'Un échec de chargement doit pouvoir être retenté');
    assert.equal(sampleImports, 2);
    assert.equal(unknownRejected, true);

    // Reverse-LUT : un étalonnage connu est retrouvé à moins de 2/255 en moyenne
    const grade = (r, g, b) => [Math.min(1, r * 1.08 + 0.02), g * 0.98, Math.max(0, b * 0.85 - 0.01)];
    const W = 96;
    const H = 64;
    const before = new Uint8ClampedArray(W * H * 4);
    const after = new Uint8ClampedArray(W * H * 4);
    let seed = 11;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    for (let i = 0; i < W * H; i++) {
        const r = Math.round(rnd() * 255);
        const g = Math.round(rnd() * 255);
        const b = Math.round(rnd() * 255);
        before.set([r, g, b, 255], i * 4);
        const out = grade(r / 255, g / 255, b / 255);
        after.set(out.map((v) => v * 255).concat(255), i * 4);
    }
    const { lut, coverage } = frameReverse.solveReverseLutFromPair(before, after, { size: 17 });
    assert.ok(coverage > 0.9, `Couverture attendue > 90 %, reçue ${coverage}`);
    const rebuilt = frameReverse.applyLutToRgba(before, lut);
    let err = 0;
    for (let p = 0; p < before.length; p += 4) for (let c = 0; c < 3; c++) err += Math.abs(rebuilt[p + c] - after[p + c]);
    assert.ok(err / (W * H * 3) < 2, `Erreur moyenne trop forte : ${err / (W * H * 3)}`);
    assert.throws(() => frameReverse.solveReverseLutFromPair(before, after.subarray(4)), /même taille/);
    const cubeText = lut.toCubeText();
    assert.ok(cubeText.includes('LUT_3D_SIZE 17'));
    const reparsed = CubeLUT.parse(cubeText, 'reparsed');
    assert.equal(reparsed.dimension, 17, 'Le .cube écrit doit se relire avec le parseur de Develop');
    const look = frameReverse.solveLookLutFromReference(after, W, H, { size: 17 });
    assert.equal(look.dimension, 17);

    // Encodage compact de la bibliothèque : 16 bits par composante, relu à moins de 1/65535 près
    const packed = frameLibrary.encodeLut(lut);
    const unpacked = frameLibrary.decodeLut(packed, lut.title);
    let maxDelta = 0;
    for (let i = 0; i < lut.data.length; i++) if (i % 4 !== 3) maxDelta = Math.max(maxDelta, Math.abs(unpacked.data[i] - lut.data[i]));
    assert.ok(maxDelta <= 1 / 65535 + 1e-7, `Écart d'encodage trop grand : ${maxDelta}`);
    assert.throws(() => frameLibrary.decodeLut({ dimension: 17, rgb16: packed.rgb16.slice(0, 40) }, 'x'), /tronquée/);

    // Shader Motion : sources présentes (la compilation réelle est vérifiée par npm run test:e2e)
    assert.ok(frameMotion.MOTION_SHADER_SOURCES.fragment.includes('sampler3D'));
    const rgba8 = frameMotion.cubeLutToRgba8(lut);
    assert.equal(rgba8.length, 17 ** 3 * 4);

    // 15 langues pour toutes les chaînes Kaona Frame
    const i18nSrc = fs.readFileSync(path.join(rootDir, 'src', 'services', 'i18n.js'), 'utf8');
    const frameKeys = [...i18nSrc.matchAll(/'((?:frame|motion|sample)\.[\w.]+)':/g)].map((m) => m[1]);
    assert.ok(frameKeys.length >= 38, `Attendu au moins 38 clés Kaona Frame, reçu ${frameKeys.length}`);
    for (const key of frameKeys) {
        for (const lang of SUPPORTED_LANGUAGES) {
            const val = t(key, { pct: 1 }, lang.code);
            assert.ok(typeof val === 'string' && val.length >= 2 && val !== key, `Traduction ${key} manquante pour ${lang.code}`);
            assert.ok(!val.includes('Bêta'), `« Beta » sans accent (${key}, ${lang.code})`);
        }
    }

    // Identité visible : titre de fenêtre « Kaona Frame », identifiants techniques inchangés
    const tauriConf = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    assert.equal(tauriConf.app.windows[0].title, 'Kaona Frame');
    assert.equal(tauriConf.identifier, 'com.kaona.darkroom', 'L’identifiant (catalogue, trousseau, mises à jour) ne doit pas changer');
    assert.ok(fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8').includes('<title>Kaona Frame</title>'));
    const modalsSrc = fs.readFileSync(path.join(rootDir, 'src', 'ui', 'modals.js'), 'utf8');
    assert.ok(modalsSrc.includes("serviceUrl('os', '/api/kaona-os/bug-report')"), 'Le rapport de bug doit rester relayé par Kaona OS');
    assert.ok(modalsSrc.includes("app: 'kaona-frame'"), 'Le rapport de bug porte l’identifiant kaona-frame');
});

// 41. Kaona Frame, Lot 2 : bibliothèque de LUT persistante (Sample → Develop / Motion), timeline et export de Motion
const libraryStore = new Map();
const fakeSettings = {
    get: async (k, fallback) => (libraryStore.has(k) ? JSON.parse(libraryStore.get(k)) : fallback),
    set: async (k, v) => { libraryStore.set(k, JSON.stringify(v)); },
};
await frameLibrary.configureLutLibrary(fakeSettings);
const libNotified = [];
const libUnsub = frameLibrary.subscribeLutLibrary((list) => libNotified.push(list.length));
const sampleLut = CubeLUT.identity(9, 'Mon look <script>');
const libId = await frameLibrary.addLutToLibrary(sampleLut, { source: 'sample' });
const libIds = [libId];
for (let i = 0; i < frameLibrary.MAX_LIBRARY_LUTS + 2; i++) libIds.push(await frameLibrary.addLutToLibrary(CubeLUT.identity(5, `L${i}`)));
const savedRecords = JSON.parse(libraryStore.get(frameLibrary.LUT_LIBRARY_SETTING));
// Relecture « au redémarrage » : une nouvelle configuration relit le réglage enregistré
await frameLibrary.configureLutLibrary(fakeSettings);
const reloadedNewest = frameLibrary.getLibraryLut(libIds[libIds.length - 1]);
const firstEvicted = frameLibrary.getLibraryLut(libId);
await frameLibrary.removeLutFromLibrary(libIds[libIds.length - 1]);
const afterRemove = frameLibrary.listLibraryLuts().length;
libUnsub();
const noEncoderInNode = await frameExport.pickExportCodec(1920, 1080);

test('41. Kaona Frame Lot 2 : looks Sample persistants dans Develop & Motion, timeline (découpe, ordre, positionnement) & export vidéo', () => {
    // Bibliothèque de LUT
    assert.ok(frameLibrary.isLibraryLutId(libId) && libId.startsWith('frame-'), 'Les looks de la bibliothèque ont un identifiant frame-…');
    assert.equal(frameLibrary.isLibraryLutId('memoire'), false);
    assert.equal(savedRecords.length, frameLibrary.MAX_LIBRARY_LUTS, 'La bibliothèque est bornée');
    assert.ok(!JSON.stringify(savedRecords).includes('<script>'), 'Les titres sont nettoyés avant enregistrement');
    assert.equal(reloadedNewest?.dimension, 5, 'Une LUT enregistrée doit être relue au redémarrage');
    assert.equal(firstEvicted, null, 'La plus ancienne LUT sort de la bibliothèque quand elle est pleine');
    assert.equal(afterRemove, frameLibrary.MAX_LIBRARY_LUTS - 1);
    assert.ok(libNotified.length >= frameLibrary.MAX_LIBRARY_LUTS, 'Develop et Motion sont prévenus de chaque ajout');
    const mainSrc = fs.readFileSync(path.join(rootDir, 'src', 'main.js'), 'utf8');
    assert.ok(mainSrc.includes('isLibraryLutId(id)') && mainSrc.includes('registerLibraryLooksInDevelop'), 'Develop doit charger les LUT de la bibliothèque');

    // Timeline
    const T = frameTimeline;
    const v = T.createClip({ kind: 'video', name: 'a.mp4', url: 'blob:a', width: 1920, height: 1080, sourceDuration: 10 });
    const img = T.createClip({ kind: 'image', name: 'b.png', url: 'blob:b', width: 800, height: 800 });
    let clips = [v, img];
    assert.equal(T.timelineDuration(clips), 10 + T.DEFAULT_IMAGE_SECONDS);
    clips = [T.setTrim(v, { inPoint: 2, outPoint: 6 }), img];
    assert.equal(T.clipDuration(clips[0]), 4);
    assert.deepEqual(T.clipStarts(clips), [0, 4]);
    let loc = T.locate(clips, 1.5);
    assert.equal(loc.index, 0);
    assert.ok(Math.abs(loc.sourceTime - 3.5) < 1e-9, 'Le temps source tient compte du point d’entrée');
    loc = T.locate(clips, 5);
    assert.equal(loc.clip.kind, 'image');
    assert.equal(T.locate(clips, 999).index, 1, 'Au-delà de la fin : dernière image');
    assert.equal(T.locate([], 1), null);
    const tooShort = T.setTrim(clips[0], { inPoint: 5.95 });
    assert.ok(T.clipDuration(tooShort) >= T.MIN_CLIP_SECONDS - 1e-9, 'Durée minimale garantie');
    const outOfRange = T.setTrim(clips[0], { outPoint: 99 });
    assert.equal(outOfRange.outPoint, 10, 'La découpe reste dans la source');
    assert.equal(T.setImageDuration(img, 500).duration, T.MAX_IMAGE_SECONDS);
    assert.deepEqual(T.moveClip(clips, img.id, -1).map((c) => c.kind), ['image', 'video']);
    assert.equal(T.moveClip(clips, img.id, 1), clips, 'Déplacement hors limites ignoré');
    assert.deepEqual(T.removeClip(clips, v.id).map((c) => c.id), [img.id]);
    assert.throws(() => T.createClip({ kind: 'audio' }));
    const frames = T.exportFrameTimes(T.timelineDuration(clips), 30);
    assert.equal(frames.count, 210, '7 s à 30 i/s = 210 images');
    assert.equal(T.exportFrameTimes(0.01, 30).count, 1);
    for (const f of Object.values(T.OUTPUT_FORMATS)) assert.ok(f.width % 2 === 0 && f.height % 2 === 0, 'Dimensions paires pour H.264');
    assert.equal(T.formatTimecode(75.25), '1:15.3');

    // Rendu sans déformation (bandes noires) et export
    assert.deepEqual(frameMotion.computeFit(1920, 1080, 1920, 1080), [1, 1]);
    const [fx, fy] = frameMotion.computeFit(1080, 1920, 1920, 1080);
    assert.ok(fx < 0.33 && fy === 1, 'Un clip vertical dans une sortie 16:9 garde ses proportions');
    assert.equal(noEncoderInNode, null, 'Sans WebCodecs, aucun codec n’est proposé (export désactivé proprement)');
    const exportSrc = fs.readFileSync(path.join(rootDir, 'src', 'frame', 'motion', 'motion-export.js'), 'utf8');
    assert.ok(exportSrc.includes("['avc', 'vp9', 'av1', 'vp8']"), 'H.264 en priorité, puis VP9 / AV1 / VP8');
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    assert.match(pkg.dependencies.mediabunny, /^\d+\.\d+\.\d+$/, 'mediabunny épinglé en version exacte');

    // Enregistrement côté Tauri : corps binaire brut, commande autorisée, .mp4 / .webm seulement
    const hostTauri = fs.readFileSync(path.join(rootDir, 'src', 'hosts', 'host-tauri.js'), 'utf8');
    assert.ok(/rawInvoke\('save_video_export', bytes,/.test(hostTauri), 'La vidéo doit partir en corps binaire, pas en tableau JSON');
    const filesRs = fs.readFileSync(path.join(rootDir, 'src-tauri', 'src', 'files.rs'), 'utf8');
    assert.ok(filesRs.includes('pub fn save_video_export') && filesRs.includes('InvokeBody::Raw'));
    const caps = fs.readFileSync(path.join(rootDir, 'src-tauri', 'capabilities', 'main.json'), 'utf8');
    assert.ok(caps.includes('"allow-save-video-export"'));
});

// 42. Kaona Frame Lot 2b : persistance timeline Motion + audio à l'export
const framePersistence = await import('../src/frame/motion/motion-persistence.js');

await (async () => {
    const T = frameTimeline;
    const bag = new Map();
    framePersistence.configureMotionTimeline({
        get: async (k, fb) => (bag.has(k) ? JSON.parse(bag.get(k)) : fb),
        set: async (k, v) => { bag.set(k, JSON.stringify(v)); },
    });

    const v1 = T.createClip({ kind: 'video', name: 'rush.mp4', filePath: 'D:/Video/rush.mp4', width: 1920, height: 1080, sourceDuration: 8 });
    const img1 = T.createClip({ kind: 'image', name: 'titre.png', filePath: 'D:/Video/titre.png', width: 1080, height: 1080 });
    const okSave = await framePersistence.saveMotionTimeline({
        format: '9:16',
        fps: 24,
        lutChoice: 'look:memoire',
        params: { lutMix: 0.8, bloom: 0.25, halation: 0.4, grain: 0.05 },
        clips: [T.setTrim(v1, { inPoint: 1.5, outPoint: 5.0 }), img1],
        audioTrack: { name: 'theme.wav', filePath: 'D:/Audio/theme.wav', durationSec: 12, gain: 0.85, offsetSec: 0.5, trimInSec: 1.0 },
    });
    assert.equal(okSave, true);

    const restored = await framePersistence.loadSavedMotionTimeline();
    assert.ok(restored && restored.clips.length === 2);
    assert.equal(restored.format, '9:16');
    assert.equal(restored.fps, 24);
    assert.equal(restored.clips[0].inPoint, 1.5);
    assert.equal(restored.clips[0].outPoint, 5.0);
    assert.equal(restored.clips[0].filePath, 'D:/Video/rush.mp4');
    assert.equal(restored.clips[0].offline, true);
    assert.equal(restored.audioTrack?.name, 'theme.wav');
    assert.equal(restored.audioTrack?.gain, 0.85);
    assert.equal(restored.audioTrack?.offsetSec, 0.5);

    // Découpe PCM pour l'export audio Motion (silence avant offsetSec, fondu anti-clic, durée exacte)
    const sr = 8000;
    const srcPcm = new Float32Array(sr * 2).fill(0.5);
    const sliced = T.sliceAudioTrackPcm({
        channels: [srcPcm, srcPcm],
        sampleRate: sr,
        timelineSeconds: 1.5,
        trimInSec: 0.2,
        offsetSec: 0.25,
        gain: 0.5,
    });
    assert.equal(sliced.length, 2);
    assert.equal(sliced[0].length, 12000);
    assert.equal(sliced[0][0], 0, 'Silence avant offsetSec');
    assert.ok(Math.abs(sliced[0][Math.round(0.5 * sr)] - 0.25) < 1e-4, 'Gain 0.5 appliqué sur 0.5');

    await framePersistence.clearSavedMotionTimeline();
    passed++;
    console.log('  ✓ 42. Kaona Frame Lot 2b : persistance timeline Motion et piste audio à l’export');
})();

// 43. Effets Motion : Détection (repérage + suivi), Glitch, Cathodique chaud, Tunnel et modèles
const motionEffects = await import('../src/frame/motion/motion-effects.js');
const motionRendererSrc = await import('../src/frame/motion/motion-renderer.js');

await (async () => {
    const E = motionEffects;
    // Deux taches lumineuses sur fond sombre : la plus vive d'abord, avec une étendue plausible.
    const gw = 48;
    const gh = 27;
    const luma = new Float32Array(gw * gh).fill(0.05);
    const blob = (cx, cy, r, v) => {
        for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d <= r) luma[y * gw + x] = Math.max(luma[y * gw + x], v * (1 - d / (r + 1)));
        }
    };
    blob(10, 8, 3, 0.95);
    blob(36, 18, 2, 0.7);
    const spots = E.findHotspots(luma, gw, gh, { count: 6 });
    assert.equal(spots.length, 2, `2 cibles attendues, obtenu ${spots.length}`);
    assert.ok(Math.abs(spots[0].x - 10.5 / gw) < 1e-6 && Math.abs(spots[0].y - 8.5 / gh) < 1e-6, 'La tache la plus vive vient en premier');
    assert.ok(spots[0].w > 2 / gw && spots[0].w < 0.3, 'Largeur de cadre plausible');
    assert.deepEqual(E.findHotspots(new Float32Array(gw * gh), gw, gh), [], 'Image noire : aucune cible');
    assert.equal(E.findHotspots(luma, gw, gh, { count: 1 }).length, 1, 'Nombre de cibles limité');

    // Suivi : identifiants stables d'une image à l'autre, disparition après le délai, remise à zéro si on recule.
    let st = E.updateTracks(null, spots, 0);
    const ids = st.tracks.map((tr) => tr.id).sort();
    st = E.updateTracks(st, spots.map((h) => ({ ...h, x: h.x + 0.01 })), 1 / 24);
    assert.deepEqual(st.tracks.map((tr) => tr.id).sort(), ids, 'Les cibles gardent leur identifiant');
    assert.ok(st.tracks.every((tr) => /^[A-Z]+$/.test(tr.word) && tr.code >= 12000 && tr.code < 12300));
    st = E.updateTracks(st, [], 0.2);
    assert.equal(st.tracks.length, 2, 'Une cible manquée brièvement reste affichée');
    st = E.updateTracks(st, [], 0.55);
    assert.equal(st.tracks.length, 0, 'Une cible perdue disparaît');
    const again = E.updateTracks(E.updateTracks(null, spots, 0), spots, 0);
    const back = E.updateTracks(again, spots, -1);
    assert.equal(back.nextId, spots.length + 1, 'Retour en arrière : le suivi repart de zéro');

    // Réglages : bornes, valeurs par défaut, sauvegarde dans la timeline.
    assert.deepEqual(E.sanitizeEffectParams({}), E.EFFECT_DEFAULTS);
    const clamped = E.sanitizeEffectParams({ detect: 5, glitch: -1, crtDot: 1, tunnelSpeed: 'x' });
    assert.equal(clamped.detect, 1);
    assert.equal(clamped.glitch, 0);
    assert.equal(clamped.crtDot, 2);
    assert.equal(clamped.tunnelSpeed, 1);
    const saved = frameTimeline.serializeTimelineState({ clips: [], params: { bloom: 0.5, tunnel: 0.8, crt: 1 } });
    assert.equal(saved.params.tunnel, 0.8);
    assert.equal(saved.params.crt, 1);
    assert.equal(saved.params.detect, 0);

    // Modèles : identifiants uniques, chaque réglage connu et dans ses bornes.
    const known = new Set(['lutMix', 'bloom', 'halation', 'grain', ...E.EFFECT_PARAMS.map((d) => d.key)]);
    assert.deepEqual(E.MOTION_TEMPLATES.map((tpl) => tpl.id), ['detection-scan', 'warm-crt', 'spectrum-tunnel']);
    for (const tpl of E.MOTION_TEMPLATES) {
        for (const [k, v] of Object.entries(tpl.params)) assert.ok(known.has(k) && Number.isFinite(v), `${tpl.id}.${k}`);
        assert.deepEqual(E.sanitizeEffectParams(tpl.params), Object.fromEntries(E.EFFECT_PARAMS.map((d) => [d.key, tpl.params[d.key]])), `${tpl.id} dans les bornes`);
    }
    assert.equal(E.getTemplate('nope'), null);

    // Shader : les nouveaux effets sont bien branchés (la compilation réelle est vérifiée par l'e2e).
    const frag = motionRendererSrc.MOTION_SHADER_SOURCES.fragment;
    for (const name of ['u_glitch', 'u_crt', 'u_crtDot', 'u_tunnel', 'u_tunnelSpeed', 'u_overlay', 'crtLook', 'tunnelLook', 'glitchUv']) {
        assert.ok(frag.includes(name), `Shader Motion : ${name}`);
    }
    passed++;
    console.log('  ✓ 43. Effets Motion : Détection (repérage + suivi), Glitch, Cathodique chaud, Tunnel et 3 modèles');
})();

// 44. Studio Motion (ex-Kaona Create) : calque Détection
const detectionEngine = await import('../create/src/components/emptyheaded/detectionEngine.js');

await (async () => {
    const D = detectionEngine;
    const createDir = path.join(rootDir, 'create', 'src', 'components', 'emptyheaded');

    // Réglages : valeurs par défaut et bornes (projet ancien, archive modifiée à la main).
    // Réglages d'affichage (cadres, points, étiquettes, liaisons, rendu) : sans valeur enregistrée,
    // l'allure d'origine.
    const DISPLAY_DEFAULTS = {
        boxes: true, boxStyle: 'mixed', boxScale: 1, points: true, pointSize: 1, lineWidth: 1, opacity: 1, glow: 1,
        labelName: true, labelConf: false, labelId: false, labelCoords: true, fontSize: 1, linkMode: 'chain', minSize: 0,
    };
    assert.deepEqual(D.detectionSettings({}), { count: 6, sensitivity: 0.5, color: '#ecf2ff', labels: true, links: true, hold: 0.45, ...DISPLAY_DEFAULTS });
    const bounded = D.detectionSettings({ detectCount: 40, detectSensitivity: -2, detectColor: 'red', detectLabels: false, detectLinks: 0, detectHold: 'x' });
    assert.deepEqual(bounded, { count: D.DETECTION_MAX_COUNT, sensitivity: 0, color: '#ecf2ff', labels: false, links: false, hold: 0.45, ...DISPLAY_DEFAULTS });
    const odd = D.detectionSettings({ detectBoxStyle: 'star', detectLinkMode: 'web', detectPointSize: 99, detectLineWidth: -1, detectOpacity: 0, detectFontSize: 'x', detectMinSize: 1, detectLabelConf: 1, detectBoxes: 0 });
    assert.deepEqual([odd.boxStyle, odd.linkMode, odd.pointSize, odd.lineWidth, odd.opacity, odd.fontSize, odd.minSize, odd.labelConf, odd.boxes], ['mixed', 'chain', 5, 0.25, 0.05, 1, 0.2, true, false], 'Réglages d’affichage bornés');
    // Étiquettes : nom de classe, ID, confiance au choix ; liaisons en chaîne, plus proche ou maillage.
    const trk = { id: 3, word: 'CORE', code: 12021, score: 0.874, px: 100.4, py: 50.6 };
    assert.deepEqual(D.detectionLabelLines(trk), { head: 'CORE-12021', sub: 'X0 100  Y0 51' });
    assert.deepEqual(D.detectionLabelLines(trk, { name: false, id: true, conf: true, coords: false }), { head: 'ID 03  87%', sub: '' });
    const four = [0, 1, 100, 101].map((x, i) => ({ id: i + 1, px: x, py: 0 }));
    assert.equal(D.detectionLinkPairs(four, 'chain').length, 3);
    assert.equal(D.detectionLinkPairs(four, 'mesh').length, 6);
    assert.equal(D.detectionLinkPairs(four, 'nearest').length, 2, 'Plus proche : paires sans doublon');

    // Relecture GPU : lignes de bas en haut remises de haut en bas.
    const rgba = new Uint8Array([255, 255, 255, 255, 0, 0, 0, 255]); // 1 × 2 : bas blanc, haut noir
    assert.deepEqual(Array.from(D.lumaFromRgba(rgba, 1, 2, { flipY: true })), [0, 1]);
    assert.deepEqual(Array.from(D.lumaFromRgba(rgba, 1, 2)), [1, 0]);

    // Repérage : taches lumineuses trouvées, la plus vive d'abord ; la sensibilité en ajoute.
    const gw = D.DETECTION_GRID;
    const gh = 27;
    const luma = new Float32Array(gw * gh).fill(0.05);
    const blob = (cx, cy, r, v) => {
        for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d <= r) luma[y * gw + x] = Math.max(luma[y * gw + x], v * (1 - d / (r + 1)));
        }
    };
    blob(10, 8, 3, 0.95);
    blob(36, 18, 2, 0.7);
    blob(24, 4, 2, 0.15);
    const strict = D.findHotspots(luma, gw, gh, { count: 8, sensitivity: 0 });
    const loose = D.findHotspots(luma, gw, gh, { count: 8, sensitivity: 1 });
    assert.ok(strict.length >= 1 && Math.abs(strict[0].x - 10.5 / gw) < 1e-6, 'La tache la plus vive vient en premier');
    assert.ok(loose.length > strict.length, `Plus sensible : plus de cibles (${strict.length} → ${loose.length})`);
    assert.deepEqual(D.findHotspots(new Float32Array(gw * gh), gw, gh), [], 'Image noire : aucune cible');

    // Suivi : après un saut de la tête de lecture, les cibles s'affichent d'emblée ; en lecture
    // continue, une nouvelle cible « se pose » (née à l'instant courant).
    let st = D.updateTracks(null, strict.slice(0, 1), 2);
    assert.ok(st.tracks[0].born <= 1, 'Saut dans le temps : cadre affiché en entier');
    st = D.updateTracks(st, [strict[0], { x: 0.9, y: 0.9, w: 0.05, h: 0.05, score: 0.5 }], 2 + 1 / 30);
    assert.equal(st.tracks.find((tr) => tr.x > 0.8)?.born, 2 + 1 / 30, 'Nouvelle cible en lecture : apparition animée');
    const ids = st.tracks.map((tr) => tr.id);
    st = D.updateTracks(st, [], 2.2, { holdSec: 0.45 });
    assert.deepEqual(st.tracks.map((tr) => tr.id), ids, 'Une cible manquée brièvement reste affichée');
    st = D.updateTracks(st, [], 2.7, { holdSec: 0.45 });
    assert.equal(st.tracks.length, 0, 'Une cible perdue disparaît');

    // Dessin sur un canvas factice (Node n'a pas de Canvas 2D) : étiquettes et liaisons optionnelles.
    const calls = { fillText: 0, lineTo: 0, strokeRect: 0, clearRect: 0 };
    const ctx = new Proxy({}, {
        get(target, key) {
            if (key in target) return target[key];
            if (key === 'measureText') return () => ({ width: 40 });
            return (...args) => { if (key in calls) calls[key]++; return args; };
        },
        set(target, key, value) { target[key] = value; return true; },
    });
    class FakeCanvas { constructor(w, h) { this.width = w; this.height = h; } getContext() { return ctx; } }
    const hadOffscreen = 'OffscreenCanvas' in globalThis;
    const savedOffscreen = globalThis.OffscreenCanvas;
    globalThis.OffscreenCanvas = FakeCanvas;
    try {
        const layer = { kind: 'detection', ...D.DETECTION_DEFAULTS };
        const first = D.renderDetectionCanvas(layer, 1, luma, gw, gh, 1920, 1080, null);
        assert.ok(first.canvas instanceof FakeCanvas && first.canvas.width === 1920 && first.canvas._kaonaStillCanvas === false);
        assert.ok(first.tracks.length >= 2, 'Cibles suivies sur l’image');
        assert.ok(calls.fillText > 0 && calls.lineTo > 0, 'Étiquettes et liaisons dessinées par défaut');
        for (const k of Object.keys(calls)) calls[k] = 0;
        const next = D.renderDetectionCanvas({ ...layer, detectLabels: false, detectLinks: false }, 1 + 1 / 30, luma, gw, gh, 1280, 720, first);
        assert.equal(next.canvas, first.canvas, 'Le canvas du calque est réutilisé');
        assert.equal(next.canvas.width, 1280, 'Le canvas suit la taille de sortie');
        assert.deepEqual(next.tracks.map((tr) => tr.id), first.tracks.map((tr) => tr.id), 'Le suivi continue d’une image à l’autre');
        assert.equal(calls.fillText, 0, 'Étiquettes masquées');
        assert.equal(calls.clearRect, 1, 'Le calque est effacé avant chaque image');
        // Cadres masqués, liaisons en maillage, étiquette réduite à la confiance.
        for (const k of Object.keys(calls)) calls[k] = 0;
        D.renderDetectionCanvas({ ...layer, detectBoxes: false, detectLinkMode: 'mesh', detectLabelName: false, detectLabelCoords: false, detectLabelConf: true }, 1 + 2 / 30, luma, gw, gh, 1280, 720, next);
        assert.equal(calls.strokeRect, 0, 'Cadres masqués');
        const nTr = next.tracks.length;
        assert.equal(calls.lineTo, (nTr * (nTr - 1)) / 2, 'Maillage : une liaison par paire de cibles');
        assert.equal(calls.fillText, nTr, 'Une seule ligne d’étiquette (confiance)');
    } finally {
        if (hadOffscreen) globalThis.OffscreenCanvas = savedOffscreen;
        else delete globalThis.OffscreenCanvas;
    }

    // Branchements dans le studio : moteur (relecture de l'image en dessous), interface, export.
    const engineSrc = fs.readFileSync(path.join(createDir, 'engine.js'), 'utf8');
    assert.ok(engineSrc.includes("layer.kind === 'detection'") && engineSrc.includes('readDetectionGrid(src.tex)'), 'Moteur : le calque lit l’image des calques en dessous');
    assert.ok(/gl\.readPixels\(0, 0, gw, gh, gl\.RGBA, gl\.UNSIGNED_BYTE/.test(engineSrc), 'Moteur : relecture d’une petite grille RGBA8');
    const studioSrc = fs.readFileSync(path.join(createDir, 'Studio.js'), 'utf8');
    for (const needle of ["kind: 'detection'", "id: 'detection'", 'data-add-layer={item.id}', 'data-detection-inspector', "id: 'add-detection'", "|| l.kind === 'detection'"]) {
        assert.ok(studioSrc.includes(needle), `Studio : ${needle}`);
    }
    const workerSrc = fs.readFileSync(path.join(createDir, 'export.worker.js'), 'utf8');
    assert.ok(workerSrc.includes("|| layer.kind === 'detection'"), 'Export : le calque Détection n’attend pas de fichier source');
    passed++;
    console.log('  ✓ 44. Studio Motion : calque Détection (repérage, suivi, dessin, branchements moteur et export)');
})();

// 45. Studio Motion : galerie de modèles et interface sans émojis
const motionTemplatesMod = await import('../create/src/components/emptyheaded/motionTemplates.js');
const createEffectsMod = await import('../create/src/components/emptyheaded/effects.js');

await (async () => {
    const T = motionTemplatesMod;
    const { EFFECT_BY_TYPE, newEffect } = createEffectsMod;
    const createDir = path.join(rootDir, 'create', 'src', 'components', 'emptyheaded');

    // Modèles : identifiants uniques, les trois demandés présents, chacun constructible.
    const ids = T.MOTION_TEMPLATES.map((tpl) => tpl.id);
    assert.equal(new Set(ids).size, ids.length, 'Identifiants de modèles uniques');
    for (const id of ['blank', 'liquid-show-70s', 'detection-scan', 'warm-crt', 'spectrum-tunnel', 'spectrum-vortex', 'aurora-flare']) assert.ok(T.TEMPLATE_BY_ID[id], `Modèle ${id}`);
    // Collection « effets » (26/11) et rubriques de la galerie : chaque modèle (sauf le projet
    // vide) a une rubrique connue, chaque rubrique a au moins deux modèles, la galerie filtre.
    for (const id of ['spectrum-field', 'pastel-mesh', 'liquid-chrome', 'molten-gold', 'frosted-glass', 'dither-1bit', 'dither-duo', 'halftone-print', 'ascii-terminal', 'topo-lines', 'bokeh-orbs', 'neon-glitch', 'ripple-pool']) assert.ok(T.TEMPLATE_BY_ID[id], `Modèle ${id}`);
    const catIds = T.TEMPLATE_CATEGORIES.map((c) => c.id);
    assert.equal(catIds[0], 'all');
    for (const tpl of T.MOTION_TEMPLATES) if (tpl.id !== 'blank') assert.ok(catIds.includes(tpl.category) && tpl.category !== 'all', `${tpl.id} : rubrique`);
    for (const c of T.TEMPLATE_CATEGORIES) {
        assert.ok(c.name.fr && c.name.en, `Rubrique ${c.id} : FR/EN`);
        assert.ok(T.templatesInCategory(c.id).length >= 2, `Rubrique ${c.id} : au moins deux modèles`);
    }
    assert.equal(T.templatesInCategory('all').length, T.MOTION_TEMPLATES.length);
    const gallerySrcCats = fs.readFileSync(path.join(createDir, 'MotionTemplateGallery.js'), 'utf8');
    assert.ok(gallerySrcCats.includes('data-template-categories') && gallerySrcCats.includes('templatesInCategory(category)'), 'Galerie : pastilles de rubriques qui filtrent les cartes');
    // Retirés : Lasers club et Titre cinéma (« A FRAME STORY »).
    for (const id of ['laser-club', 'cinema-title']) assert.equal(T.TEMPLATE_BY_ID[id], undefined, `Modèle ${id} retiré`);
    // Le Liquid Show 70s est la première carte de la galerie, une carte comme les autres (plus de
    // grande bannière « À la une »).
    assert.equal(T.MOTION_TEMPLATES[0].id, 'liquid-show-70s', 'Première carte : Liquid Show 70s');
    assert.equal(T.MOTION_TEMPLATES[0].layers[0].mode, 'liquidLight70s');
    assert.equal(T.FEATURED_TEMPLATE, undefined, 'Plus de modèle vedette');
    assert.ok(T.MOTION_TEMPLATES.every((tpl) => !tpl.featured), 'Aucun modèle vedette');
    // Aucun texte de remplissage ni marque dans les modèles : Cathodique chaud sans typographie
    // cinétique, Aurore embrasée sans titres, plus de « Kaona » ni « Your headline ».
    assert.ok(!T.TEMPLATE_BY_ID['warm-crt'].layers.some((l) => l.kind === 'solid' || l.mode === 'kineticType'), 'Cathodique chaud : aucun calque texte');
    // TV Salon Bombée 80s : aberration chromatique RGB réglable (7e réglage numérique, u_p6),
    // nulle par défaut et dans le modèle Cathodique chaud.
    const tube = EFFECT_BY_TYPE.crtWarmTube;
    const tubeNums = tube.params.filter((p) => !p.color && !p.options);
    const chromaIdx = tubeNums.findIndex((p) => p.key === 'chroma');
    assert.ok(chromaIdx === 6 && tubeNums[chromaIdx].min === 0 && tubeNums[chromaIdx].value === 0, 'Tube : réglage Aberration chromatique (0 = aucune)');
    assert.ok(tube.glsl.includes('u_p6') && /triad = mix\(vec3\([^;]*\), triad, u_p6\)/.test(tube.glsl), 'Tube : triades colorées et convergence pilotées par le réglage');
    assert.equal(T.TEMPLATE_BY_ID['warm-crt'].effects.find((e) => e.type === 'crtWarmTube').params.chroma, 0, 'Cathodique chaud : sans aberration RGB');
    for (const tpl of T.MOTION_TEMPLATES) {
        const texts = tpl.layers.flatMap((l) => [l.patch?.text, l.patch?.subtext]).filter(Boolean).join(' ');
        assert.ok(!/kaona|headline|frame story|your /i.test(texts), `${tpl.id} : pas de texte de remplissage (${texts})`);
    }
    let n = 0;
    const factories = {
        generator: (mode) => ({ id: `l${++n}`, kind: 'generator', generatorMode: mode, colors: ['#7c3aed', '#22d3ee', '#f472b6'] }),
        gradient: () => ({ id: `l${++n}`, kind: 'gradient' }),
        particles: () => ({ id: `l${++n}`, kind: 'particles' }),
        solid: () => ({ id: `l${++n}`, kind: 'solid' }),
        detection: () => ({ id: `l${++n}`, kind: 'detection' }),
    };
    for (const tpl of T.MOTION_TEMPLATES) {
        assert.ok(tpl.name.fr && tpl.name.en && tpl.blurb.fr && tpl.blurb.en, `${tpl.id} : textes FR/EN`);
        const built = T.buildTemplateProject(tpl, { factories, newEffect, effectDefs: EFFECT_BY_TYPE });
        assert.equal(built.layers.length, tpl.layers.length, `${tpl.id} : tous les calques construits`);
        assert.equal(built.effects.length, tpl.effects.length, `${tpl.id} : tous les effets existent dans le studio`);
        for (const fx of built.effects) {
            assert.equal(fx.enabled, true);
            for (const p of EFFECT_BY_TYPE[fx.type].params) {
                const v = fx.params[p.key];
                if (typeof v === 'number') assert.ok(v >= (p.min ?? -Infinity) && v <= (p.max ?? Infinity), `${tpl.id}.${fx.type}.${p.key} dans ses bornes`);
            }
        }
        // Un générateur garde un fond sombre (3e couleur) : sinon la vignette est délavée.
        for (const l of built.layers.filter((x) => x.kind === 'generator')) {
            const bg = parseInt(String(l.colors?.[2] || '#000000').slice(1), 16);
            const lum = 0.2126 * ((bg >> 16) & 255) + 0.7152 * ((bg >> 8) & 255) + 0.0722 * (bg & 255);
            assert.ok(lum < 40, `${tpl.id} : fond de générateur sombre (${l.colors?.[2]})`);
        }
    }
    assert.ok(T.buildTemplateProject(T.TEMPLATE_BY_ID['detection-scan'], { factories, newEffect, effectDefs: EFFECT_BY_TYPE }).layers.some((l) => l.kind === 'detection'), 'Le scan de détection pose un calque Détection');
    const vortex = T.buildTemplateProject(T.TEMPLATE_BY_ID['spectrum-vortex'], { factories, newEffect, effectDefs: EFFECT_BY_TYPE });
    assert.deepEqual(vortex.effects.find((e) => e.type === 'spiral').layers, [vortex.layers[0].id], 'Vortex : la spirale ne touche que le générateur');
    assert.equal('layers' in vortex.effects.find((e) => e.type === 'grain'), false, 'Vortex : le grain couvre toute l’image');
    assert.equal(vortex.effects.find((e) => e.type === 'color').period, 30, 'Vortex : période de teinte du modèle');
    const flare = T.buildTemplateProject(T.TEMPLATE_BY_ID['aurora-flare'], { factories, newEffect, effectDefs: EFFECT_BY_TYPE });
    assert.equal(flare.layers.filter((l) => l.kind === 'solid').length, 0, 'Aurore : aucun titre (ni « Your headline here »)');
    assert.ok(flare.effects.filter((e) => e.type !== 'grain' && e.type !== 'vignette').every((e) => e.layers?.length), 'Aurore : les lueurs restent limitées à leurs calques');
    const clampedTpl = T.buildTemplateProject({ layers: [{ kind: 'nope' }], effects: [{ type: 'bloom', params: { intensity: 99, unknown: 1 } }, { type: 'nope' }] }, { factories, newEffect, effectDefs: EFFECT_BY_TYPE });
    assert.equal(clampedTpl.layers.length, 0);
    assert.equal(clampedTpl.effects.length, 1);
    assert.equal(clampedTpl.effects[0].params.intensity, EFFECT_BY_TYPE.bloom.params.find((p) => p.key === 'intensity').max);
    assert.equal('unknown' in clampedTpl.effects[0].params, false);

    // Projet neuf : la galerie s'ouvre ; dès qu'il est modifié, non.
    const defaults = T.DEFAULT_PROJECT_EFFECT_TYPES.map((type) => newEffect(type, ['drift', 'twirl', 'warp', 'grain'].includes(type)));
    const fresh = { layers: [{ id: 'g', kind: 'gradient' }], effects: defaults.map((e) => ({ ...e, id: `${e.type}-x` })) };
    assert.equal(T.isUntouchedDefaultProject(fresh, defaults), true, 'Projet neuf reconnu');
    assert.equal(T.isUntouchedDefaultProject({ ...fresh, layers: [...fresh.layers, { kind: 'solid' }] }, defaults), false);
    assert.equal(T.isUntouchedDefaultProject({ ...fresh, effects: fresh.effects.map((e, i) => (i ? e : { ...e, enabled: false })) }, defaults), false);
    assert.equal(T.isUntouchedDefaultProject({ ...fresh, audioTracks: [{ clips: [{}] }] }, defaults), false);
    const studioSrc = fs.readFileSync(path.join(createDir, 'Studio.js'), 'utf8');
    const defaultBlock = studioSrc.slice(studioSrc.indexOf('function defaultProject()'), studioSrc.indexOf('function normalizeProject('));
    assert.deepEqual([...defaultBlock.matchAll(/newEffect\('(\w+)'/g)].map((m) => m[1]), T.DEFAULT_PROJECT_EFFECT_TYPES, 'Pile du projet neuf alignée avec motionTemplates.js');
    for (const needle of ['<MotionTemplateGallery', 'data-open-templates', "'template:apply'"]) assert.ok(studioSrc.includes(needle), `Studio : ${needle}`);

    // Galerie à chaque arrivée sur l'onglet Animate : Frame la demande (create-workspace.js),
    // le studio l'ouvre (ou relève la demande en attente à son démarrage).
    assert.ok(studioSrc.includes('window.__kaonaFrameShowTemplates = show'), 'Studio : ouverture de la galerie demandée par Frame');
    assert.ok(studioSrc.includes('__kaonaFrameTakeTemplateRequest'), 'Studio : demande en attente relevée au démarrage');
    const embedSrc = fs.readFileSync(path.join(rootDir, 'create', 'public', 'frame-embed.js'), 'utf8');
    // La demande passe par le pont : message `showTemplates`, ou `templates` dans `init`.
    assert.ok(embedSrc.includes('window.__kaonaFrameTakeTemplateRequest') && embedSrc.includes("m.type === 'showTemplates'") && embedSrc.includes('config.templates === true'), 'frame-embed.js : pont de la demande de galerie');
    const wsSrc = fs.readFileSync(path.join(rootDir, 'src', 'frame', 'create', 'create-workspace.js'), 'utf8');
    assert.ok(wsSrc.includes('requestTemplateGallery()') && wsSrc.includes("post('showTemplates')") && wsSrc.includes('templates: templateRequest'), 'create-workspace.js : galerie à chaque arrivée');
    // Galerie en verre (floutée, voile sombre un peu dense) sans bannière vedette ; plus de fond
    // opaque ; bouton Fermer parfaitement rond (largeur = hauteur).
    const gallerySrc = fs.readFileSync(path.join(createDir, 'MotionTemplateGallery.js'), 'utf8');
    assert.ok(gallerySrc.includes('backdrop-blur-2xl') && gallerySrc.includes('data-template-glass'), 'Galerie : verre');
    assert.ok(!gallerySrc.includes('data-template-featured') && !/Featured|À la une/.test(gallerySrc), 'Galerie : plus de bannière vedette');
    assert.ok(gallerySrc.includes('bg-[rgba(18,20,26,0.58)]'), 'Galerie : verre un peu plus dense');
    assert.ok(/h-8 w-8 shrink-0 items-center justify-center p-0 \$\{GLASS_BUTTON\}`\} aria-label=\{fr \? 'Fermer'/.test(gallerySrc), 'Galerie : bouton Fermer rond');
    assert.ok(!gallerySrc.includes('bg-(--k-surface)') && !gallerySrc.includes('bg-black/70'), 'Galerie : plus de fond opaque');
    // Texte fantôme « KAONA CREATE » : la typographie cinétique vide n'écrit plus de texte de repli.
    const engineSrc = fs.readFileSync(path.join(createDir, 'engine.js'), 'utf8');
    assert.ok(!engineSrc.includes("layer.text || 'KAONA CREATE'") && !engineSrc.includes("'AUDIO REACTIVE SYNTH'"), 'Moteur : pas de texte de repli dans la typographie cinétique');
    assert.ok(!studioSrc.includes("value={layer.text ?? 'KAONA CREATE'}"), 'Inspecteur : champ de texte cinétique vide quand le texte est vide');
    // Sections du calque dépliées par défaut (Rognage & coins arrondis, Stabilisation optique,
    // Détourage IA & Roto, Forgeur de boucle, Style typo) ; Chroma Key Pro montre ses réglages.
    const v18 = fs.readFileSync(path.join(createDir, 'StudioV18Panels.js'), 'utf8');
    const v19 = fs.readFileSync(path.join(createDir, 'StudioV19Panels.js'), 'utf8');
    const v17 = fs.readFileSync(path.join(createDir, 'StudioV17Panels.js'), 'utf8');
    assert.ok(v18.includes('const [expanded, setExpanded] = useState(true)') && (v18.match(/const \[open, setOpen\] = useState\(true\)/g) || []).length === 2, 'Sections V18 dépliées par défaut');
    assert.ok(v19.includes('bg-sky-950/12 p-2" open>') && v19.includes('bg-black/35 p-2" open>'), 'Rognage et Style typo dépliés par défaut');
    const chromaBlock = v17.slice(v17.indexOf('{/* Chroma Key Pro'), v17.indexOf('{/* Video Time-Remapping'));
    assert.ok(chromaBlock.includes("chromaKey: true, chromaColor: '#00b140'") && !chromaBlock.includes('{layer.chromaKey && ('), 'Chroma Key Pro : réglages toujours visibles');

    // Interface sans émojis : ni dans le texte JSX ni dans les libellés (les glyphes servent seulement
    // de clé d'icône : attributs glyph="…" et champs `icon:`, rendus en SVG).
    const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2B50}\u{2728}\u{274C}\u{2705}]/u;
    const offenders = [];
    for (const name of fs.readdirSync(createDir)) {
        if (!name.endsWith('.js') || name.startsWith('i18nCatalog')) continue;
        fs.readFileSync(path.join(createDir, name), 'utf8').split('\n').forEach((line, i) => {
            const t = line.trim();
            if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('{/*')) return;
            const rest = t.replace(/glyph="[^"]*"/g, '').replace(/\bicon\s*:\s*'[^']*'/g, '').replace(/badge\s*:\s*'[^']*'/g, '');
            if (EMOJI.test(rest)) offenders.push(`${name}:${i + 1}`);
        });
    }
    assert.deepEqual(offenders, [], `Émojis restants dans l’interface du studio : ${offenders.slice(0, 8).join(', ')}`);
    const icons = await import('../src/ui/icons.js');
    for (const glyph of ['🪄', '🎨', '📋', '🌗', '🎵', '🧊', '💬', '🎤']) assert.ok(icons.iconForGlyph(glyph), `Icône SVG pour ${glyph}`);
    passed++;
    console.log(`  ✓ 45. Studio Motion : galerie de modèles en verre (${T.MOTION_TEMPLATES.length} modèles, Liquid Show 70s en première carte, sans texte de remplissage, à chaque arrivée), sections dépliées et interface sans émojis`);
})();

// 46. Studio Motion : vue Nodes (chaîne d'effets, recâblage, disposition, câbles)
const nodeGraphMod = await import('../create/src/components/emptyheaded/nodeGraph.js');

await (async () => {
    const G = nodeGraphMod;
    const { SOURCE_ID: S, OUTPUT_ID: O } = G;
    const fx = (id, enabled = true) => ({ id, type: 'bloom', enabled });
    const stack = [fx('a'), fx('b'), fx('c', false), fx('d')];
    const order = (list) => list.map((e) => `${e.id}${e.enabled ? '' : '-'}`).join(' ');
    const chain = (list) => G.chainLinks(list).map((l) => `${l.from}>${l.to}`).join(' ');

    // La chaîne suit la pile, effets actifs seulement.
    assert.equal(chain(stack), `${S}>a a>b b>d d>${O}`);
    assert.equal(chain([]), `${S}>${O}`, 'Sans effet : Calques reliés à la Sortie');
    assert.equal(G.upstreamOf(stack, 'd'), 'b');
    assert.equal(G.upstreamOf(stack, 'c'), null, 'Effet désactivé : débranché');

    // Recâblage = nouvel ordre de la pile.
    assert.equal(order(G.connectNodes(stack, 'd', 'a')), 'b c- d a', 'd → a : a passe après d');
    assert.equal(order(G.connectNodes(stack, 'a', 'c')), 'a c b d', 'Relier un effet débranché l’active');
    assert.equal(order(G.connectNodes(stack, S, 'd')), 'd a b c-', 'Calques → d : d en tête');
    assert.equal(order(G.connectNodes(stack, 'a', O)), 'b c- d a', 'a → Sortie : a en dernier');
    assert.equal(order(G.connectNodes(stack, S, O)), 'a- b- c- d-', 'Calques → Sortie : toute la pile contournée');
    for (const [from, to] of [['a', 'a'], [O, 'a'], ['a', S], ['x', 'a'], ['a', 'x']]) {
        assert.equal(order(G.connectNodes(stack, from, to)), order(stack), `Lien impossible ${from} → ${to}`);
    }
    assert.equal(order(G.unplugNode(stack, 'b')), 'a b- c- d', 'Débrancher = désactiver sans supprimer');
    assert.equal(stack[1].enabled, true, 'La pile d’origine n’est pas modifiée');

    // Disposition : tout dans la zone, sans chevauchement entre voisins, ordre de gauche à droite.
    const W = 920;
    const H = 560;
    const cardH = 166;
    const L = G.defaultLayout(stack, W, H, { cardH });
    const ids = [S, 'a', 'b', 'c', 'd', O];
    const boxes = ids.map((id) => ({ id, x: L[id].x * W, y: L[id].y * H }));
    for (const b of boxes) assert.ok(b.x >= 0 && b.y >= 0 && b.x + G.NODE_W <= W + 0.5 && b.y + cardH <= H + 0.5, `${b.id} dans la zone`);
    for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i].x > boxes[i - 1].x, 'De gauche à droite dans l’ordre de la pile');
    if (G.layoutFits(ids.length, W, H, { cardH })) {
        for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
                const a = boxes[i];
                const b = boxes[j];
                const overlap = a.x < b.x + G.NODE_W && b.x < a.x + G.NODE_W && a.y < b.y + cardH && b.y < a.y + cardH;
                assert.ok(!overlap, `Fenêtres ${a.id} et ${b.id} sans chevauchement`);
            }
        }
    }
    assert.equal(G.layoutFits(30, W, H, { cardH }), false, 'Beaucoup d’effets : fenêtres compactes');
    const saved = { a: { x: 0.5, y: 0.5 } };
    assert.deepEqual(G.nodePosition('a', saved, L, W, H), { x: 460, y: 280 }, 'Position enregistrée prioritaire');
    assert.deepEqual(G.nodePosition('a', { a: { x: 2, y: -1 } }, L, W, H, G.NODE_W, 100), { x: W - G.NODE_W, y: 0 }, 'Position bornée à la zone');

    // Câble : part et arrive à l'horizontale, pend vers le bas.
    const d = G.cablePath(0, 100, 300, 100);
    const nums = d.match(/-?\d+(\.\d+)?/g).map(Number);
    assert.equal(nums.length, 8);
    assert.deepEqual([nums[0], nums[1], nums[6], nums[7]], [0, 100, 300, 100]);
    assert.ok(nums[3] > 100 && nums[5] > 100, 'Le câble pend (liane)');
    assert.ok(G.cablePath(300, 0, 0, 0).includes('C'), 'Câble vers l’arrière');
    const effectsMod = await import('../create/src/components/emptyheaded/effects.js');
    const shown = G.nodeParams(effectsMod.EFFECT_BY_TYPE.bloom);
    assert.ok(shown.length === 2 && shown.every((p) => typeof p.value === 'number'), 'Deux curseurs numériques par fenêtre');

    // Branchement dans le studio.
    const createDir = path.join(rootDir, 'create', 'src', 'components', 'emptyheaded');
    const studioSrc = fs.readFileSync(path.join(createDir, 'Studio.js'), 'utf8');
    for (const needle of ['<NodeGraphOverlay', 'data-toggle-nodes', 'gizmoEnabled && !nodesOpen', 'nodeLayout: freezeLayout']) {
        assert.ok(studioSrc.includes(needle), `Studio : ${needle}`);
    }
    const overlaySrc = fs.readFileSync(path.join(createDir, 'NodeGraphOverlay.js'), 'utf8');
    assert.ok(!/feGaussianBlur/.test(overlaySrc), 'Pas de flou SVG plein écran au-dessus de l’aperçu WebGL');
    assert.ok(/prefers-reduced-motion/.test(overlaySrc), 'Animations coupées si l’utilisateur réduit les animations');
    passed++;
    console.log('  ✓ 46. Studio Motion : vue Nodes (chaîne, recâblage, débranchement, disposition, câbles)');
})();

// 47. Sample : « Deviner le grade » (étalonnage inverse à l'aveugle)
await (async () => {
    const BG = await import('../src/frame/sample/blind-grade.js');
    // Scène synthétique « naturelle » : luminances étalées de 0 à 1, teintes variées, saturation modérée.
    const makeFrame = (W, H, grade = (r, g, b) => [r, g, b], seed = 7) => {
        const data = new Uint8ClampedArray(W * H * 4);
        let s = seed;
        const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                const v = Math.min(0.998, Math.max(0.004, (x / (W - 1)) * 0.9 + (y / (H - 1)) * 0.16 - 0.03 + (rnd() - 0.5) * 0.06));
                const hue = rnd() * 6;
                const sat = 0.12 + rnd() * 0.35;
                const k = Math.floor(hue);
                const f = hue - k;
                const c = [[1, f, 0], [1 - f, 1, 0], [0, 1, f], [0, 1 - f, 1], [f, 0, 1], [1, 0, 1 - f]][k % 6];
                let rgb = c.map((ch) => v * (1 - sat + sat * ch));
                const l = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
                rgb = grade(...rgb.map((ch) => Math.min(1, (ch * v) / Math.max(l, 1e-4))));
                const p = (y * W + x) * 4;
                data[p] = rgb[0] * 255;
                data[p + 1] = rgb[1] * 255;
                data[p + 2] = rgb[2] * 255;
                data[p + 3] = 255;
            }
        }
        return { data, width: W, height: H };
    };
    const W = 240;
    const H = 150;
    const ids = (e) => e.badges.map((b) => b.id);

    // Image neutre : réglages proches de zéro, pas de fade ni de dominante.
    const neutral = BG.estimateGradeFromFrames([makeFrame(W, H)]);
    const n = neutral.developSettings;
    assert.ok(Math.abs(n.temperature) < 0.03 && Math.abs(n.tint) < 0.03, `Balance neutre attendue : ${n.temperature} / ${n.tint}`);
    assert.ok(Math.abs(n.blackPoint) < 0.02, `Point noir neutre attendu : ${n.blackPoint}`);
    assert.ok(!ids(neutral).some((id) => ['fadedBlacks', 'crushedBlacks', 'splitTone', 'shadowTint', 'warm', 'cool'].includes(id)), JSON.stringify(neutral.badges));
    for (const k of ['temperature', 'tint', 'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks', 'blackPoint', 'vibrance', 'saturation']) {
        assert.equal(typeof n[k], 'number', `Réglage Develop ${k}`);
    }
    assert.deepEqual(Object.keys(n.curves), ['Master', 'Red', 'Green', 'Blue']);
    assert.deepEqual(Object.keys(n.hsl), ['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta']);
    for (const ch of Object.values(n.curves)) for (const pt of ch) assert.ok(pt.y >= 0 && pt.y <= 255, 'Courbes bornées 0..255');
    assert.equal(neutral.palette.length, 8);
    assert.ok(neutral.palette.every((h) => /^#[0-9a-f]{6}$/.test(h)));
    assert.ok(neutral.diagnostics.sampledPixels <= BG.MAX_SAMPLED_PIXELS);
    assert.deepEqual(BG.estimateGradeFromFrames([makeFrame(W, H)]).developSettings, n, 'Même image, même estimation');

    // Noirs relevés (+0.08 dans les ombres) : fade détecté.
    const lifted = BG.estimateGradeFromFrames([makeFrame(W, H, (r, g, b) => [r, g, b].map((c) => c + 0.08 * Math.max(0, 1 - c / 0.5)))]);
    assert.ok(lifted.developSettings.blackPoint > n.blackPoint + 0.05, `Point noir relevé attendu : ${lifted.developSettings.blackPoint}`);
    assert.ok(lifted.developSettings.curves.Master[0].y > n.curves.Master[0].y + 8, 'Pied de courbe relevé');
    assert.ok(ids(lifted).includes('fadedBlacks'), JSON.stringify(lifted.badges));

    // Split-tone sarcelle / orange : teintes opposées en ombres et hautes lumières.
    const tealOrange = (r, g, b) => {
        const w = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        return [r + 0.06 * w - 0.05 * (1 - w), g + 0.01, b - 0.06 * w + 0.05 * (1 - w)].map((c) => Math.min(1, Math.max(0, c)));
    };
    const split = BG.estimateGradeFromFrames([makeFrame(W, H, tealOrange)]);
    const sd = split.diagnostics;
    assert.ok(sd.shadow.db > sd.shadow.dr && sd.highlight.dr > sd.highlight.db, 'Ombres bleutées, hautes lumières chaudes');
    const splitBadge = split.badges.find((b) => b.id === 'splitTone');
    assert.ok(splitBadge && splitBadge.shadow === 'teal' && splitBadge.highlight === 'warm', JSON.stringify(split.badges));
    const sc = split.developSettings.curves;
    assert.ok(sc.Blue[1].y > sc.Red[1].y && sc.Red[3].y > sc.Blue[3].y, 'Courbes R/B croisées (split-tone)');
    // Le sens survit à la cuisson : gris sombre -> B > R, gris clair -> R > B.
    const splitLut = BG.bakeGradeLut(split, { strength: 1, size: 17 });
    const [dr, , db] = splitLut.sample(0.15, 0.15, 0.15);
    const [hr, , hb] = splitLut.sample(0.8, 0.8, 0.8);
    assert.ok(db > dr && hr > hb, `LUT split-tone : sombre ${dr.toFixed(3)}/${db.toFixed(3)}, clair ${hr.toFixed(3)}/${hb.toFixed(3)}`);

    // Dominante chaude : température positive.
    const warm = BG.estimateGradeFromFrames([makeFrame(W, H, (r, g, b) => [Math.min(1, r * 1.08), g, b * 0.88])]);
    assert.ok(warm.developSettings.temperature > n.temperature + 0.06, `Température chaude attendue : ${warm.developSettings.temperature}`);
    assert.ok(ids(warm).includes('warm'));

    // Désaturé : saturation négative et badge.
    const gray = BG.estimateGradeFromFrames([makeFrame(W, H, (r, g, b) => {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        return [r, g, b].map((c) => l + (c - l) * 0.35);
    })]);
    assert.ok(gray.developSettings.saturation < n.saturation - 8 && ids(gray).includes('desaturated'), JSON.stringify(gray.badges));

    // Letterbox : les bandes noires sont découpées et ne faussent pas le point noir.
    const boxed = makeFrame(W, H);
    for (let y = 0; y < H; y++) {
        if (y >= 22 && y < H - 22) continue;
        for (let x = 0; x < W; x++) boxed.data.fill(0, (y * W + x) * 4, (y * W + x) * 4 + 3);
    }
    const rect = BG.detectLetterbox(boxed);
    assert.ok(rect.y0 >= 22 && rect.y0 <= 26 && rect.y1 <= H - 22 && rect.y1 >= H - 26, `Bandes letterbox : ${JSON.stringify(rect)}`);
    assert.ok(rect.x0 <= 3 && rect.x1 >= W - 3, 'Pas de pillarbox inventé');
    const boxedEst = BG.estimateGradeFromFrames([boxed]);
    assert.ok(!ids(boxedEst).includes('crushedBlacks') && boxedEst.developSettings.blackPoint >= -0.01, 'Les bandes noires ne sont pas lues comme des noirs écrasés');

    // Rejet des images de vidéo : fondu au noir, au blanc, aplat.
    const flat = (v) => ({ data: new Uint8ClampedArray(W * H * 4).fill(v), width: W, height: H });
    assert.equal(BG.evaluateFrame(flat(3)).usable, false, 'Fondu au noir écarté');
    assert.equal(BG.evaluateFrame(flat(250)).usable, false, 'Fondu au blanc écarté');
    assert.equal(BG.evaluateFrame(flat(128)).usable, false, 'Aplat écarté');
    assert.equal(BG.evaluateFrame(makeFrame(W, H)).usable, true);
    const times = BG.videoSampleTimes(100, 20);
    assert.equal(times.length, 20);
    assert.ok(Math.abs(times[0] - 3) < 1e-9 && Math.abs(times[19] - 97) < 1e-9, 'Échantillonnage entre 3 % et 97 %');
    assert.deepEqual(BG.videoSampleTimes(NaN), [0]);

    // LUT : force 0 = identité, force 1 ≠ identité ; texte .cube 33³.
    const maxDev = (lut) => {
        const d = lut.dimension;
        let m = 0;
        for (let i = 0; i < d ** 3; i++) {
            const id = [i % d, Math.floor(i / d) % d, Math.floor(i / d / d)].map((v) => v / (d - 1));
            for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(lut.data[i * 4 + c] - id[c]));
        }
        return m;
    };
    assert.ok(maxDev(BG.bakeGradeLut(split, { strength: 0 })) < 1e-6, 'Force 0 : identité exacte');
    assert.ok(maxDev(BG.bakeGradeLut(split, { strength: 0.01, size: 9 })) < 0.01, 'Force 1 % : presque identité (pas de saut)');
    assert.ok(maxDev(BG.bakeGradeLut(split, { strength: 1, size: 9 })) > 0.03, 'Force 100 % : la LUT agit');
    const cubeText = BG.bakeGradeCubeText(split, { strength: 0.7, title: 'Web <grade>' });
    const dataLines = cubeText.split('\n').filter((line) => /^-?\d+\.\d+ -?\d+\.\d+ -?\d+\.\d+$/.test(line));
    assert.equal(dataLines.length, 33 ** 3, '33³ lignes de données');
    assert.ok(cubeText.includes('LUT_3D_SIZE 33') && !cubeText.includes('<grade>'));
    assert.equal(CubeLUT.parse(cubeText, 'x').dimension, 33, 'Relu par le parseur de Develop');

    // bakeCubeLut : appels existants inchangés, fullPipeline optionnel (température, point noir).
    const lr = new DevelopPreset({ name: 'T', numbers: { Contrast2012: 20 }, curves: {} });
    assert.deepEqual(Array.from(lr.bakeCubeLut(5).data), Array.from(lr.bakeCubeLut(5, null, null).data));
    assert.deepEqual(Array.from(lr.bakeCubeLut(5).data), Array.from(lr.bakeCubeLut(5, null, { fullPipeline: true }).data));
    const warmLut = lr.bakeCubeLut(5, null, { fullPipeline: true, temperature: 0.4 });
    const [wr, , wb] = warmLut.sample(0.5, 0.5, 0.5);
    assert.ok(wr > wb + 0.03, 'fullPipeline : température chaude');
    const bpLut = new DevelopPreset({ name: 'N', numbers: {}, curves: {} }).bakeCubeLut(5, null, { fullPipeline: true, blackPoint: 0.1 });
    assert.ok(Math.abs(bpLut.data[0] - 0.1) < 1e-6, 'fullPipeline : point noir relevé');

    // Interface : mode par défaut, dépôt depuis l'hôte, collage, vidéo.
    const wsSrc = fs.readFileSync(path.join(rootDir, 'src', 'frame', 'sample', 'sample-workspace.js'), 'utf8');
    assert.ok(/mode:\s*'guess'/.test(wsSrc), '« Deviner le grade » est le mode par défaut');
    for (const needle of ['data-sample-mode="${id}"', "modeBtn('guess'", "modeBtn('pair'", "modeBtn('reference'", "'kaona-frame-drop'",
        "removeEventListener('kaona-frame-drop'", "document.addEventListener('paste'", "document.removeEventListener('paste'",
        'accept="image/*,video/*"', 'estimateGradeFromFrames', 'bakeGradeLut', 'iconSvg(']) {
        assert.ok(wsSrc.includes(needle), `Sample : ${needle}`);
    }
    assert.ok(wsSrc.indexOf("modeBtn('guess'") < wsSrc.indexOf("modeBtn('pair'"), 'Deviner le grade en premier');
    assert.ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(wsSrc), 'Pas d’émoji dans Sample');
    for (const key of ['sample.modeGuess', 'sample.dropHint', 'sample.badge.fadedBlacks', 'sample.badge.splitTone', 'sample.tone.teal']) {
        for (const lang of SUPPORTED_LANGUAGES) assert.notEqual(t(key, {}, lang.code), key, `${key} (${lang.code})`);
    }
    assert.ok(t('sample.dropHint', {}, 'fr').includes('Ctrl+V'));
    passed++;
    console.log('  ✓ 47. Sample : deviner le grade d’une image de référence (noirs, split-tone, balance, letterbox, LUT .cube)');
})();

// 48. Frame : menus au-dessus du studio Motion, avatar Kaona ID, dépôt de fichiers par onglet, barre Motion compacte
await (async () => {
    const mainSrc = fs.readFileSync(path.join(rootDir, 'src', 'main.js'), 'utf8');
    const css = fs.readFileSync(path.join(rootDir, 'src', 'styles', 'darkroom.css'), 'utf8');
    const shellRule = css.slice(css.indexOf('.darkroom-shell {'), css.indexOf('}', css.indexOf('.darkroom-shell {')));
    assert.ok(!/isolation:\s*isolate/.test(shellRule), 'La coquille ne doit pas isoler ses menus sous le cadre Motion');
    assert.ok(/onStudioPointerDown: closeTopbarMenus/.test(mainSrc), 'Un clic dans le studio ferme les menus de Frame');
    const embed = fs.readFileSync(path.join(rootDir, 'create', 'public', 'frame-embed.js'), 'utf8');
    assert.ok(embed.includes("send('pointerdown')"), 'frame-embed relaie les clics du studio (pont)');
    assert.ok(fs.readFileSync(path.join(rootDir, 'src', 'frame', 'create', 'create-workspace.js'), 'utf8').includes('hostOptions.onStudioPointerDown?.()'), 'Frame ferme ses menus au clic dans le studio');

    // Dépôt : chaque onglet reçoit les fichiers à sa façon.
    for (const needle of ['async function routeDroppedPaths', "tab === 'motion'", "tab === 'sample'", "tab === 'layers'", 'forwardFilesToStudio(items)', "new CustomEvent('kaona-frame-drop'", 'async function addDroppedItemsToLayers', 'keepSelection']) {
        assert.ok(mainSrc.includes(needle), `Dépôt de fichiers : ${needle}`);
    }
    const ws = fs.readFileSync(path.join(rootDir, 'src', 'frame', 'create', 'create-workspace.js'), 'utf8');
    assert.ok(/export function forwardFilesToStudio/.test(ws) && ws.includes("post('drop', { files })") && embed.includes("new DragEvent('drop'"), 'Motion : dépôt rejoué dans le studio (par le pont)');

    // Avatar : menu (profil, réglages, mises à jour…) et profil Kaona OS limité au site officiel.
    for (const act of ['profile', 'settings', 'updates', 'shortcuts', 'bug', 'signout']) {
        assert.ok(mainSrc.includes(`'${act}'`) && mainSrc.includes(`data-avatar-action="\${action}"`), `Menu avatar : ${act}`);
    }
    const client = fs.readFileSync(path.join(rootDir, 'src', 'kaona-client', 'index.js'), 'utf8');
    assert.ok(/if \(!session \|\| baseKind !== 'official' \|\| !osOrigin\) return null;/.test(client), 'Le jeton ne part vers Kaona OS qu’avec le serveur officiel');
    assert.ok(client.includes('url.startsWith(`${osOrigin}/api/kaona-id/avatar/`)'), 'Seules les images d’avatar Kaona OS sont lues');
    const avatar = await import('../src/ui/kaona-avatar.js');
    assert.equal(avatar.avatarUrlFor({ avatarUrl: 'data:image/svg+xml;base64,AAAA' }), 'data:image/svg+xml;base64,AAAA');
    assert.equal(avatar.avatarUrlFor({ avatarUrl: 'javascript:alert(1)' }), '');

    // Barre du studio Motion : icônes, menu Affichage (poignées de transformation = ancien Gizmo).
    const studio = fs.readFileSync(path.join(rootDir, 'create', 'src', 'components', 'emptyheaded', 'Studio.js'), 'utf8');
    for (const needle of ['function TbIcon(', 'function ViewToggle(', 'data-view-menu', 'data-view-gizmo', "menu === 'view'"]) {
        assert.ok(studio.includes(needle), `Barre Motion : ${needle}`);
    }
    assert.ok(!studio.includes("{t('top.gizmo')}"), 'Plus de bouton Gizmo dans la barre');

    // Layers : explication quand le calque actif est vide ou tout en bas.
    const ls = fs.readFileSync(path.join(rootDir, 'src', 'studio', 'layer-studio.js'), 'utf8');
    assert.ok(ls.includes('${renderBlendTargetHintHtml(studio, activeLayer)}'), 'Layers : indication sous la barre de fusion');
    passed++;
    console.log('  ✓ 48. Frame : menus au-dessus du studio Motion, menu avatar Kaona ID, dépôt de fichiers par onglet, barre Motion compacte');
})();

// 49. Layers : menus en verre, filtres en direct, clic droit classique, Ctrl+T, Suppr, vignettes
const liveFiltersMod = await import('../src/studio/live-filters.js');
const i18nMod49 = await import('../src/services/i18n.js');

await (async () => {
    const F = liveFiltersMod;
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

    // Traduction par mot entier : « Masquer » ne devient plus « Maskr ».
    const tr = (s) => i18nMod49.translateUiText(s, 'en');
    assert.equal(tr('Masquer le calque'), 'Hide Layer');
    assert.equal(tr('Sélectionner et Masquer…'), 'Select and Mask…');
    assert.equal(tr('Ajouter un masque de fusion'), 'Add Layer Mask');
    for (const s of ['Masquer le calque', 'Sélectionner et Masquer…', 'Afficher/Masquer le calque', 'Masquer les règles']) {
        assert.ok(!/Maskr|Selectr|Deleter/.test(tr(s)), `Pas de mot coupé : ${s} → ${tr(s)}`);
    }

    // Flou rapide : image uniforme inchangée, bord adouci, bord transparent sans liseré sombre.
    const flat = new Uint8ClampedArray(24 * 24 * 4).fill(180);
    const flatOut = F.fastGaussianBlurRgba(flat, 24, 24, 12);
    assert.ok(flatOut.every((v) => Math.abs(v - 180) <= 1), 'Flou d’une image uniforme : inchangée');
    const w = 64;
    const h = 8;
    const step = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; step[i] = x < 32 ? 0 : 255; step[i + 3] = 255; }
    const stepOut = F.fastGaussianBlurRgba(step, w, h, 8);
    const row = Array.from({ length: w }, (_, x) => stepOut[(2 * w + x) * 4]);
    for (let x = 1; x < w; x++) assert.ok(row[x] >= row[x - 1], 'Bord flou monotone');
    assert.ok(row[31] > 40 && row[31] < 215, 'Le bord est adouci');
    const red = new Uint8ClampedArray(16 * 4 * 4);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) red.set([255, 0, 0, 255], (y * 16 + x) * 4);
    const redOut = F.fastGaussianBlurRgba(red, 16, 4, 6);
    for (let x = 0; x < 16; x++) {
        const i = (1 * 16 + x) * 4;
        if (redOut[i + 3] > 8) assert.ok(redOut[i] > 240 && redOut[i + 1] < 12, `Bord d’un PNG détouré : reste rouge (x=${x})`);
    }
    assert.deepEqual(Array.from(F.fastUnsharpMaskRgba(step, w, h, { amount: 0, radius: 2 })), Array.from(step), 'Accentuation à 0 % : identité');
    assert.deepEqual(Array.from(F.addNoiseRgba(step, w, h, { amount: 0 })), Array.from(step), 'Bruit à 0 % : identité');
    assert.ok(F.LIVE_FILTERS.gaussian && F.LIVE_FILTERS.sharpen && F.LIVE_FILTERS.noise);
    const mixed = F.blendThroughMask(new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]), new Uint8ClampedArray([200, 200, 200, 255, 200, 200, 200, 255]), new Uint8Array([0, 255]));
    assert.deepEqual(Array.from(mixed), [0, 0, 0, 255, 200, 200, 200, 255], 'Sélection : seuls les pixels sélectionnés changent');

    const studioSrc = read('src/studio/layer-studio.js');
    const mainSrc = read('src/main.js');
    const glSrc = read('src/studio/studio-webgl-compositor.js');
    const ctxSrc = read('src/ui/context-menu.js');
    const glassCss = read('src/styles/frame-glass.css');

    // Menus de la barre d'options : sections, panneau positionné (plus de rangée de 4 000 px).
    assert.ok((studioSrc.match(/class="ps-pop-heading"/g) || []).length >= 6, 'Menus découpés en sections');
    assert.ok(/position: fixed;[\s\S]*grid-template-columns: repeat\(2/.test(glassCss), 'Panneau en 2 colonnes, position fixe');
    assert.ok(read('index.html').includes('/src/styles/frame-glass.css'), 'Couche verre chargée');
    assert.ok(read('src/main.js').includes("import './ui/glass-ui.js';"), 'Fenêtres déplaçables');
    // Nov. 2026 : le menu « Document » de la barre d'options a disparu ; tout est dans les menus du haut.
    const menubarSrc = read('src/ui/unified-menubar.js');
    for (const id of ['toggle-rulers', 'free-transform', 'filter-raw', 'bit-depth-16', 'color-mode-cmyk']) {
        assert.ok(menubarSrc.includes(`id: '${id}'`), `${id} présent dans les menus`);
    }

    // Fenêtres : plus de flou d'arrière-plan, boutons et champs stylés.
    assert.ok(/\.modal-backdrop \{[^}]*backdrop-filter: none !important/.test(glassCss), 'Arrière-plan non flouté');
    for (const sel of ['.modal-head', '.modal-foot', '.modal-card .btn-primary', '.modal-card .icon-btn']) assert.ok(glassCss.includes(sel), `Style ${sel}`);

    // Ctrl+T : Entrée / Échap / second Ctrl+T fonctionnent, aperçu en direct.
    assert.ok(!mainSrc.includes('freeTransform?.active'), 'Plus de test sur un champ inexistant');
    assert.ok(mainSrc.includes("if (e.key === 'Enter' && state.studio.freeTransform) {"), 'Entrée valide');
    assert.ok(studioSrc.includes('studio?.freeTransform?.layerId === layer.id ? studio.freeTransform.box'), 'Le calque suit la boîte');
    assert.ok(glSrc.includes('if (studio.freeTransform) return false;'), 'Rendu Canvas2D pendant la transformation');

    // Rendu GPU : alpha prémultiplié (pas de liseré sombre autour d'un PNG).
    assert.ok(glSrc.includes('gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);'));
    assert.ok(glSrc.includes('if (srcSample.a > 1e-5) srcSample.rgb /= srcSample.a;'));
    assert.ok(glSrc.includes('layer.canvas, rev, true)'), 'Calques envoyés prémultipliés');

    // Calques : vignette réelle, corbeille, Suppr, flèches du mode de fusion, curseur Déplacement.
    assert.ok(/export function paintLayerThumbnails/.test(studioSrc) && studioSrc.includes('paintLayerThumbnails(studio);'));
    assert.ok(studioSrc.includes('data-ps-delete-layer='), 'Corbeille par calque');
    assert.ok(studioSrc.includes("blendSelect?.addEventListener('keydown'"), 'Flèches ↑ / ↓ sur le mode de fusion');
    assert.ok(studioSrc.includes('class="ps-canvas-stage tool-${'), 'Classe de l’outil actif');
    assert.ok(/\.ps-canvas-stage\.tool-move[\s\S]{0,60}cursor: move/.test(glassCss), 'Curseur de déplacement');
    const delIdx = mainSrc.indexOf('deleteFromStudioKeyboard();');
    const libDelIdx = mainSrc.indexOf('handleRequestDeletePhotos();', mainSrc.indexOf('function bindGlobalKeyboardShortcuts'));
    assert.ok(delIdx > 0 && libDelIdx > delIdx, 'Suppr dans Layers ne supprime plus les photos');
    assert.ok(studioSrc.includes('data-ps-close-project="${escapeHtml(proj.id)}" title="Fermer ce document"'), 'Croix sur chaque onglet');

    // Clic droit sur un calque : sous-menus, aucun bouton fantôme.
    assert.ok(ctxSrc.includes('Array.isArray(it.submenu)') && ctxSrc.includes("panel.className = 'k-ctx-sub'"), 'Sous-menus');
    const fnStart = mainSrc.indexOf('function buildStudioLayerContextItems');
    const ctxFn = mainSrc.slice(fnStart, mainSrc.indexOf('function hasLayerStyle', fnStart));
    for (const label of ['Styles de calque', 'Filtres', 'Mode de fusion', 'Ombre portée', 'Lueur externe', 'Flou gaussien…', 'Fusionner avec le calque inférieur']) {
        assert.ok(ctxFn.includes(`'${label}'`), `Clic droit : ${label}`);
    }
    const clicked = [...mainSrc.matchAll(/getElementById\('(ps-[a-z0-9-]+)'\)\?\.click\(\)/g)].map((m) => m[1]);
    const dead = [...new Set(clicked)].filter((id) => !studioSrc.includes(`id="${id}"`));
    assert.deepEqual(dead, [], `Boutons appelés mais absents : ${dead.join(', ')}`);

    // Flou gaussien du menu Filtre : vrai flou en direct (plus la galerie sur « Twirl »).
    assert.ok(/case 'filter-gaussian-blur':\s*await handleOpenLiveFilter\('gaussian'\);/.test(mainSrc));
    assert.ok(read('src/ui/live-filter-window.js').includes("e.key === 'Enter'"), 'Entrée applique le filtre');

    passed++;
    console.log('  ✓ 49. Layers : menus en verre, filtres en direct, clic droit classique, Ctrl+T, Suppr, vignettes');
})();

// 50. Edit : ouverture des PSD hors du fil principal, rendu à la résolution de l'écran, historique économe
const studioMod50 = await import('../src/studio/layer-studio.js');
const workerMod50 = await import('../src/workers/studio-pixel-worker.js');
const codecMod50 = await import('../src/studio/psd-codec.js');

await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const S = studioMod50;

    // Résolution d'affichage : paliers, pleine définition pour les petits documents ou le zoom 100 %.
    const big = { width: 5000, height: 5000 };
    assert.equal(S.studioPreviewScale(big, 0.17, 1), 0.25, '5000 px affichés sur ~850 px : rendu au quart');
    assert.equal(S.studioPreviewScale(big, 0.17, 2), 0.5, 'Écran Retina : moitié');
    assert.equal(S.studioPreviewScale(big, 1, 1), 1, 'Zoom 100 % : pleine définition');
    assert.equal(S.studioPreviewScale({ width: 1600, height: 1200 }, 0.3, 1), 1, 'Petit document : pas de réduction');
    const fx = { dropShadow: { enabled: true, blur: 20, distance: 10, opacity: 0.5 }, stroke: { enabled: true, size: 8 } };
    const fxQ = S.scaleLayerFx(fx, 0.25);
    assert.deepEqual([fxQ.dropShadow.blur, fxQ.dropShadow.distance, fxQ.stroke.size, fxQ.dropShadow.opacity], [5, 2.5, 2, 0.5], 'Styles à l’échelle (pixels seulement)');
    assert.equal(fx.dropShadow.blur, 20, 'Le style d’origine n’est pas modifié');
    assert.equal(S.scaleLayerFx(fx, 1), fx);
    const sigA = S.layerRenderSignature({ id: 'a', kind: 'raster', x: 0, y: 0, _pixelRev: 1 }, 0.25, {});
    const sigB = S.layerRenderSignature({ id: 'a', kind: 'raster', x: 0, y: 0, _pixelRev: 2 }, 0.25, {});
    const sigC = S.layerRenderSignature({ id: 'a', kind: 'raster', x: 0, y: 0, _pixelRev: 1 }, 0.5, {});
    assert.ok(sigA !== sigB && sigA !== sigC, 'L’empreinte suit la révision des pixels et la résolution');

    // Décodage PSD dans le Web Worker : pixels renvoyés sans copie (tampons transférables).
    const w = 6;
    const h = 4;
    const px = new Uint8Array(w * h * 4).fill(200);
    const bytes = codecMod50.encodePsdDocument({
        width: w,
        height: h,
        compositeRgba: px,
        layers: [{ name: 'Fond', kind: 'raster', width: w, height: h, opacity: 1, visible: true, blendMode: 'source-over', rgba: px }],
    });
    const res = workerMod50.executePixelOpSync('psd-decode', { bytesBuffer: bytes.slice().buffer });
    assert.equal(res.doc.width, w);
    assert.equal(res.doc.layers.length, 1);
    assert.ok(Array.isArray(res.__transfer) && res.__transfer.length >= 1 && res.__transfer.every((b) => b instanceof ArrayBuffer), 'Tampons à transférer');
    assert.equal(S.isNativePsdBytes(bytes), true);
    assert.equal(S.isNativePsdBytes(new Uint8Array([1, 2, 3, 4])), false);

    const studioSrc = read('src/studio/layer-studio.js');
    const mainSrc = read('src/main.js');
    const workerSrc = read('src/workers/studio-pixel-worker.js');

    // Ouverture : Edit tout de suite, fenêtre de chargement, projet montré seulement une fois complet.
    assert.ok(/export async function loadPsdBytesIntoStudioAsync/.test(studioSrc));
    assert.ok(studioSrc.includes('await new Promise((r) => setTimeout(r, 0));'), 'Les calques sont construits sans figer l’interface');
    const openFn = mainSrc.slice(mainSrc.indexOf('async function openPsdIntoProjectTab'), mainSrc.indexOf('async function handleOpenRecentPsdPath'));
    assert.ok(openFn.includes("decode: decodePsdInWorker") && openFn.includes('showPsdLoadingPanel'), 'Décodage dans le Worker + fenêtre de chargement');
    assert.ok(openFn.includes('psdLoadsInFlight'), 'Un même fichier n’est chargé qu’une fois');
    assert.ok(!openFn.includes('photos.upsertMany') && !openFn.includes('toDataURL'), 'Plus de copie du PSD dans la bibliothèque de Develop');
    assert.ok(openFn.indexOf('const staging = createInitialStudioState()') < openFn.indexOf('state.studio = staging'), 'Projet invisible tant qu’il n’est pas complet');
    assert.ok(mainSrc.includes("if (state.smartFilter !== 'psd_projects') {\n        list = list.filter((p) => !isPsdCatalogLink(p));"), 'Anciens liens PSD masqués dans Develop');
    assert.ok(workerSrc.includes("case 'psd-decode':") && workerSrc.includes('result.__transfer'));

    // Rendu d'Edit : résolution de l'écran + cache des calques coûteux ; lectures pixel en pleine définition.
    assert.ok(studioSrc.includes('renderStudioCompositeToCanvas(studio, compCanvas, { pixelScale: previewScale, useLayerCache: true });'));
    assert.ok(!studioSrc.includes("comp.getContext('2d').getImageData(0, 0, studio.width, studio.height).data"), 'Pipette, baguette… lisent la pleine définition');
    assert.ok(studioSrc.includes('!(studio.__interacting && layer.id === studio.activeLayerId)'), 'Calque actif jamais lu depuis le cache pendant un geste');
    assert.ok(studioSrc.includes('pooledSmartResourceCanvas(studio.smartPool.get(layer.smartResourceId))'), 'Objet dynamique : canevas source créé une fois');
    assert.ok(/const _layerThumbCache = new WeakMap\(\)/.test(studioSrc), 'Vignettes gardées en mémoire');

    // Historique : copie à l'écriture, arbre d'historique partageant les copies.
    assert.ok(studioSrc.includes('prev.src === l.canvas && prev.rev === rev'), 'Seuls les calques modifiés sont copiés');
    assert.ok(read('src/studio/psd-pro-extensions.js').includes('studio?.__snapClones?.get?.(layer.id)'), 'Arbre d’historique sans relecture des pixels');

    // Sauvegarde de secours : jamais de rendu pleine définition.
    const autosave = mainSrc.slice(mainSrc.indexOf('function scheduleStudioCrashAutosave'), mainSrc.indexOf('function broadcastActivePhotoToSecondDisplay'));
    assert.ok(autosave.includes("getElementById('ps-composite-canvas')") && autosave.includes('pixelScale: Math.min(1, 1024 / edge)'));

    // Onglets : Edit, Animate, Grade (identifiants internes inchangés), sans pastille.
    const tabsSrc = read('src/frame/frame-tabs.js');
    assert.ok(tabsSrc.includes("id: 'layers', label: 'Edit'") && tabsSrc.includes("id: 'motion', label: 'Animate'") && tabsSrc.includes("id: 'sample', label: 'Steal The Look'"));
    assert.ok(read('src/frame/sample/sample-workspace.js').includes('<h1 class="frame-ws__title">Steal The Look <span class="frame-ws__plugin-tag">Plugin</span></h1>'));
    assert.ok(read('create/src/components/emptyheaded/Studio.js').includes('{IS_FRAME_EMBED ? <>Animate</> : <>Kaona'));

    passed++;
    console.log('  ✓ 50. Edit : PSD ouverts hors du fil principal, rendu à la résolution de l’écran, historique économe, onglets Edit · Animate · Grade');
})();

// 51. Grade : looks éditables dans Develop (réglages chargés dans les curseurs, courbes, TSL)
const decomp51 = await import('../src/frame/sample/lut-decompose.js');
const editable51 = await import('../src/frame/editable-look.js');
const library51 = await import('../src/frame/lut-library.js');
const blind51 = await import('../src/frame/sample/blind-grade.js');
const curveUi51 = await import('../src/ui/histogram-curve-canvas.js');
await (async () => {
    const { decomposeLutToSettings, bakeSettingsLut, measureLutError, composeSettingsAndResidual, RESIDUAL_P95_THRESHOLD } = decomp51;
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

    // Décomposition : une LUT cuite à partir de réglages connus redonne des réglages qui la recuisent.
    const known = defaultDevelopSettings();
    Object.assign(known, { exposure: 0.3, contrast: 25, shadows: 20, highlights: -30, blacks: 10, saturation: -15, vibrance: 20 });
    known.curves.Blue = [{ x: 0, y: 20 }, { x: 128, y: 132 }, { x: 255, y: 240 }];
    known.hsl.Orange = { h: 10, s: -20, l: 10 };
    known.hsl.Blue = { h: -15, s: 25, l: -10 };
    const knownLut = bakeSettingsLut(known, 33, 'known');
    const d = decomposeLutToSettings(knownLut);
    assert.ok(d.error.p95 <= RESIDUAL_P95_THRESHOLD && d.error.mean < 1.5, `Décomposition fidèle (p95 ${d.error.p95}, moyenne ${d.error.mean})`);
    assert.equal(d.residual, null, 'Pas de LUT résiduelle quand les réglages suffisent');
    const rebaked = measureLutError(bakeSettingsLut(d.settings, 17), knownLut);
    assert.deepEqual(rebaked, d.error, 'Erreur mesurée = recuisson des réglages trouvés');
    for (const g of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
        const a = knownLut.sample(g, g, g);
        const b = bakeSettingsLut(d.settings, 33).sample(g, g, g);
        assert.ok(Math.max(...a.map((v, i) => Math.abs(v - b[i]))) * 255 < 2.5, `Axe neutre fidèle à 2,5 niveaux (${g})`);
    }
    assert.ok(d.settings.saturation < 0 && d.settings.hsl.Orange.s < 0 && d.settings.hsl.Blue.s > 0, 'La couleur est retrouvée dans Saturation et la TSL');
    for (const ch of ['Master', 'Red', 'Green', 'Blue']) {
        const pts = d.settings.curves[ch];
        assert.ok(pts.length >= 2 && pts.length <= 10, `Courbe ${ch} : peu de points`);
        assert.equal(pts[0].x, 0);
        assert.equal(pts[pts.length - 1].x, 255);
        for (let i = 1; i < pts.length; i++) {
            assert.ok(pts[i].x - pts[i - 1].x >= 2, `Courbe ${ch} : points écartés`);
            assert.ok(pts[i].y >= pts[i - 1].y, `Courbe ${ch} : monotone`);
        }
    }

    // LUT hors du modèle (mélange de canaux) : la LUT résiduelle prend le relais, fidèlement.
    const n = 17;
    const mixData = new Float32Array(n * n * n * 4);
    let p = 0;
    for (let bi = 0; bi < n; bi++) for (let gi = 0; gi < n; gi++) for (let ri = 0; ri < n; ri++) {
        const R = ri / 16; const G = gi / 16; const B = bi / 16;
        mixData[p++] = Math.min(1, 0.8 * R + 0.2 * B);
        mixData[p++] = Math.min(1, 0.9 * G + 0.1 * R);
        mixData[p++] = Math.min(1, 0.7 * B + 0.3 * G);
        mixData[p++] = 1;
    }
    const mixLut = new CubeLUT('mix', n, mixData);
    const dm = decomposeLutToSettings(mixLut);
    assert.ok(dm.error.p95 > RESIDUAL_P95_THRESHOLD && dm.residual, 'Décomposition trop pauvre : LUT résiduelle gardée');
    assert.equal(dm.residual.dimension, decomp51.RESIDUAL_LUT_SIZE);
    assert.ok(dm.residualError.p95 <= RESIDUAL_P95_THRESHOLD && dm.residualError.mean < dm.error.mean / 4, `Réglages + résiduelle fidèles (p95 ${dm.residualError.p95})`);
    assert.deepEqual(measureLutError(composeSettingsAndResidual(dm.settings, dm.residual), mixLut), dm.residualError);
    assert.equal(dm.editable, true);
    // Look Kaona : décomposé avec résiduelle (tonalité seule + couleur dans la résiduelle si c'est mieux).
    const memoire = CubeLUT.fromText(fs.readFileSync(path.join(rootDir, 'public', 'looks', 'memoire.cube'), 'utf8'), 'memoire');
    const dmem = decomposeLutToSettings(memoire);
    assert.ok(dmem.editable && dmem.residual && dmem.residualError.p95 <= RESIDUAL_P95_THRESHOLD, `Mémoire éditable (p95 ${dmem.residualError.p95})`);
    // N&B trop loin même avec la résiduelle : le look reste plat (comme avant).
    const graphite = CubeLUT.fromText(fs.readFileSync(path.join(rootDir, 'public', 'looks', 'graphite.cube'), 'utf8'), 'graphite');
    const dgr = decomposeLutToSettings(graphite);
    assert.ok(!dgr.editable && dgr.residualError.p95 > decomp51.FLAT_FALLBACK_P95, 'Graphite reste un .cube plat');
    assert.ok(read('src/frame/sample/sample-workspace.js').includes('if (!d.editable) return null;'));

    // Bibliothèque : réglages et résiduelle persistés, relus au redémarrage ; anciens looks plats intacts.
    const store = new Map();
    const fakeStore = {
        get: async (k, fallback) => (store.has(k) ? JSON.parse(store.get(k)) : fallback),
        set: async (k, v) => { store.set(k, JSON.stringify(v)); },
    };
    const legacy = { id: 'frame-legacy-1', title: 'Ancien', source: 'sample', createdAt: 1, ...library51.encodeLut(CubeLUT.identity(5, 'Ancien')) };
    store.set(library51.LUT_LIBRARY_SETTING, JSON.stringify([legacy]));
    await library51.configureLutLibrary(fakeStore);
    const guessSettings = blind51.scaleGradeSettings(known, 0.6);
    const guessCube = blind51.bakeGradeLut(known, { strength: 0.6, size: 17, title: 'guess' });
    const guessId = await library51.addLutToLibrary(guessCube, { source: 'sample', edit: { settings: guessSettings } });
    const pairId = await library51.addLutToLibrary(mixLut, { source: 'sample', edit: { settings: dm.settings, residual: dm.residual, error: dm.error, residualError: dm.residualError } });
    await library51.configureLutLibrary(fakeStore); // « redémarrage »
    const raw = JSON.parse(store.get(library51.LUT_LIBRARY_SETTING));
    assert.equal(raw.find((r) => r.id === guessId).edit.base, 'none');
    assert.equal(raw.find((r) => r.id === pairId).edit.base, 'residual');
    assert.equal(raw.find((r) => r.id === legacy.id).edit, undefined, 'Ancien enregistrement inchangé');
    const listed = library51.listLibraryLuts();
    assert.deepEqual(listed.map((l) => [l.id, l.editable]), [[pairId, true], [guessId, true], [legacy.id, false]]);
    const params = library51.getLibraryLookParams(guessId);
    assert.equal(params.exposure, guessSettings.exposure);
    assert.deepEqual(params.curves.Blue, guessSettings.curves.Blue);
    assert.deepEqual(params.hsl.Orange, guessSettings.hsl.Orange);
    assert.equal(params.lookID, undefined, 'Le look ne transporte pas d’autre LUT');
    assert.equal(library51.getLibraryLookParams(legacy.id), null);
    assert.equal(library51.getLibraryDevelopBase(guessId).dimension, 2, 'Look éditable sans résiduelle : base identité');
    assert.equal(library51.getLibraryDevelopBase(pairId).dimension, decomp51.RESIDUAL_LUT_SIZE, 'Base = LUT résiduelle');
    assert.equal(library51.getLibraryDevelopBase(legacy.id).dimension, 5, 'Look plat : LUT complète');
    assert.equal(library51.getLibraryLut(pairId).dimension, 17, 'Motion et l’export gardent la LUT complète');
    assert.equal(library51.getLibraryLookFit(pairId).residualError.p95, dm.residualError.p95);
    // Le look chargé dans Develop recuit exactement le .cube enregistré (même moteur).
    const loaded = editable51.loadLookParamsIntoSettings(defaultDevelopSettings(), params);
    assert.ok(measureLutError(bakeSettingsLut(loaded, 17), guessCube).max < 0.01, 'Réglages chargés = .cube du Grade');

    // Appliquer un look : valeurs chargées (loadValues), réglages photo hors look préservés.
    const getParams = (id) => library51.getLibraryLookParams(id);
    const s = defaultDevelopSettings();
    s.lookID = 'memoire';
    s.exposure = 1.2;
    s.crop = { ...(s.crop || {}), straighten: 3 };
    s.sharpenAmount = 40;
    s.intensity = 0.4;
    const r1 = editable51.applyLookToSettings(s, guessId, getParams);
    assert.equal(r1.loaded, true);
    assert.equal(s.lookID, guessId);
    assert.equal(s.intensity, 1);
    assert.equal(s.exposure, guessSettings.exposure);
    assert.equal(s.contrast, guessSettings.contrast);
    assert.deepEqual(s.curves.Blue, guessSettings.curves.Blue);
    assert.equal(s.crop.straighten, 3, 'Recadrage conservé');
    assert.equal(s.sharpenAmount, 40, 'Netteté conservée');
    s.contrast += 12; // modifiable ensuite
    // Quitter un look éditable : ses réglages reviennent à zéro (Kaona Lens) ; look plat : curseurs intacts.
    const r2 = editable51.applyLookToSettings(s, 'memoire', getParams);
    assert.deepEqual([r2.loaded, r2.cleared, s.exposure, s.contrast], [false, true, 0, 0]);
    s.exposure = 0.5;
    editable51.applyLookToSettings(s, legacy.id, getParams);
    assert.deepEqual([s.lookID, s.exposure], [legacy.id, 0.5], 'Entre looks plats, les réglages se posent par-dessus la LUT');

    // Éditeur de courbe (règles de Kaona Lens), sur un faux canevas 255 × 255.
    const handlers = {};
    const canvas = {
        addEventListener: (type, fn) => { handlers[type] = fn; },
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 255, height: 255 }),
        setPointerCapture: () => {},
    };
    let pts = [{ x: 0, y: 0 }, { x: 255, y: 255 }];
    const commits = [];
    curveUi51.bindToneCurveInteraction(canvas, () => pts, (next) => { pts = next; }, (label) => commits.push(label));
    const ev = (x, y, extra = {}) => ({ clientX: x, clientY: y, button: 0, pointerId: 1, preventDefault() {}, ...extra });
    handlers.pointerdown(ev(128, 200)); // hors d'un point : ajouté SUR la courbe
    assert.deepEqual(pts.map((q) => q.x), [0, 128, 255]);
    assert.ok(Math.abs(pts[1].y - 128) < 0.01, 'Nouveau point posé sur la courbe');
    handlers.pointermove(ev(300, 55)); // x borné par le voisin de droite
    assert.equal(pts[1].x, 253);
    assert.ok(Math.abs(pts[1].y - 200) < 0.01);
    handlers.pointerup(ev(300, 55));
    assert.equal(commits.length, 1);
    handlers.pointerdown(ev(253, 55));
    handlers.pointermove(ev(253, -40)); // 40 px au-dessus du cadre : marqué
    assert.equal(canvas._curveRemovingIdx, 1);
    handlers.pointerup(ev(253, -40));
    assert.equal(pts.length, 2, 'Tiré hors du cadre puis relâché : supprimé');
    handlers.pointerdown(ev(0, 255));
    handlers.pointermove(ev(40, 230)); // extrémité : x fixe, y libre (noir délavé)
    handlers.pointerup(ev(40, 230));
    assert.deepEqual([pts[0].x, Math.round(pts[0].y)], [0, 25]);
    handlers.dblclick(ev(100, 100));
    assert.deepEqual(pts, [{ x: 0, y: 0 }, { x: 255, y: 255 }], 'Double-clic : diagonale');
    assert.equal(curveUi51.CURVE_REMOVE_MARGIN_PX, 30);
    // Les courbes changent bien la texture de courbe du shader de Develop.
    const flat = buildToneCurveTextureData({}, {});
    const bent = buildToneCurveTextureData({ Master: [{ x: 0, y: 0 }, { x: 128, y: 170 }, { x: 255, y: 255 }], Red: [{ x: 0, y: 30 }, { x: 255, y: 255 }] }, {});
    assert.ok(bent[128 * 4 + 3] > flat[128 * 4 + 3] + 0.1 && bent[0] > 0.1 && bent[1] === 0);

    // Branchements : Grade enregistre les réglages, Develop les charge par toutes ses entrées.
    const sampleSrc = read('src/frame/sample/sample-workspace.js');
    assert.ok(sampleSrc.includes('scaleGradeSettings(session.guess.estimate.developSettings') && sampleSrc.includes('decomposeLutToSettings(session.lut'));
    assert.ok(sampleSrc.includes("addLutToLibrary(session.lut, { source: 'sample', edit })"));
    const mainSrc = read('src/main.js');
    assert.ok(mainSrc.includes('const lut = getLibraryDevelopBase(id);'), 'Develop n’applique que la base du look');
    const applyFn = mainSrc.slice(mainSrc.indexOf('async function applyLibraryLookInDevelop'), mainSrc.indexOf('let rafPending'));
    assert.ok(applyFn.includes('setDevelopLook(s, lookId);'));
    assert.ok(mainSrc.includes('setDevelopLook(s, e.target.value || null);'), 'Liste des looks de Develop');
    assert.ok(mainSrc.includes('setDevelopLook(preview, lookId, { preview: true });'), 'Aperçu au survol');
    assert.ok(!/\bs\.lookID = (lookId|l\.id|customId|lutId|e\.target\.value)/.test(mainSrc), 'Plus aucune entrée qui contourne setDevelopLook');
    // Panneau de droite : Réglages, Courbes, Couleur, puis Look & finition ; courbes ouvertes d'emblée.
    const at = (k) => mainSrc.indexOf(`data-toggle-panel="${k}"`);
    assert.ok(at('basic') < at('curve') && at('curve') < at('hsl') && at('hsl') < at('look') && at('look') < at('effects'));
    assert.ok(mainSrc.includes('curve: true, // Courbes à points ouvertes'));
    // Textes : 15 langues, sans émojis.
    for (const key of ['sample.addedEditable', 'sample.decomposing', 'look.editableTag', 'look.editableHint']) {
        for (const lang of ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv', 'ja', 'ko', 'zh']) {
            const text = t(key, {}, lang);
            assert.ok(text && text !== key && !/\p{Extended_Pictographic}/u.test(text), `${key} (${lang})`);
        }
    }

    passed++;
    console.log(`  ✓ 51. Grade : looks éditables dans Develop (réglages + LUT résiduelle si p95 > ${RESIDUAL_P95_THRESHOLD} niveaux ; mesuré p95 ${d.error.p95} / ${dm.residualError.p95}), courbes Kaona Lens, ordre Réglages · Courbes · Couleur · Look`);
})();

// 52. Edit : gestes classiques (yeux glissés, ordre glissé, Ctrl+T, flèches, chiffres, zoom, Espace) et interface rangée
const studioMod52 = await import('../src/studio/layer-studio.js');
const menubarMod52 = await import('../src/ui/unified-menubar.js');

await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const S = studioMod52;

    // Curseurs de Ctrl+T : flèche orientée selon la poignée et l'angle du cadre, cadre lié avec Shift.
    assert.ok(S.freeTransformCursorCss('nw').endsWith('nwse-resize'));
    assert.ok(S.freeTransformCursorCss('ne').endsWith('nesw-resize'));
    assert.ok(S.freeTransformCursorCss('n').endsWith('ns-resize'));
    assert.ok(S.freeTransformCursorCss('e').endsWith('ew-resize'));
    assert.ok(S.freeTransformCursorCss('e', { rotation: 90 }).endsWith('ns-resize'), 'Le curseur tourne avec le cadre');
    assert.ok(S.freeTransformCursorCss('se', { proportional: true }).includes('rect'), 'Proportions gardées : petit cadre lié');
    assert.ok(!S.freeTransformCursorCss('se', { proportional: false }).includes('rect'));
    assert.ok(!S.freeTransformCursorCss('e', { proportional: true }).includes('rect'), 'Bords : pas de badge');
    assert.ok(S.freeTransformCursorCss('rotate', { pointerAngle: 30 }).endsWith('alias'), 'Hors du cadre : rotation');
    assert.equal(S.freeTransformCursorCss('move'), 'move');
    assert.equal(S.freeTransformCursorCss('pivot'), 'crosshair');
    assert.equal(S.freeTransformCursorCss(null), '');

    // Noms sans pictogramme de tête.
    assert.equal(S.cleanLayerDisplayName('✂ Sujet Détouré (IA Locale)'), 'Sujet Détouré (IA Locale)');
    assert.equal(S.cleanLayerDisplayName('🧬 HF · Détails & Pores'), 'HF · Détails & Pores');
    assert.equal(S.cleanLayerDisplayName('Calque 1'), 'Calque 1');
    assert.equal(S.cleanLayerDisplayName('3D'), '3D');
    assert.equal(S.cleanLayerDisplayName('_backup'), '_backup', 'Seuls les pictogrammes sont retirés');
    assert.equal(S.cleanLayerDisplayName('#1'), '#1');

    // Barre de menus : plus de pastille « Modifié » ni de nom en double ; modes colorimétriques dans Image.
    const bar = menubarMod52.renderUnifiedMenuBarHtml({ facet: 'kalk', studioDirty: true, studioDocName: 'A.psd' });
    assert.ok(!bar.includes('k-save-pill') && !bar.includes('k-menu-doc-chip'));
    const imageMenu = menubarMod52.buildUnifiedMenus({ facet: 'kalk', colorMode: 'lab' }).find((m) => m.items.some((i) => i.id === 'bit-depth-8'));
    assert.ok(imageMenu.items.find((i) => i.id === 'color-mode-lab').label.startsWith('✓'), 'Mode Lab coché');

    const src = read('src/studio/layer-studio.js');
    const mainSrc = read('src/main.js');
    const css = read('src/styles/frame-glass.css');

    // Onglets de documents : « + » seul, pas de nombre de calques ni de pastille, icône colorée si modifié.
    assert.ok(src.includes('ps-project-tab-plus') && !src.includes('id="ps-open-psd-tab-btn"') && !src.includes('id="ps-open-psd-btn"'));
    assert.ok(!src.includes('ps-project-tab-meta') && !src.includes('ps-dirty-dot'));
    assert.ok(src.includes("ps-project-tab-icon ${isDirty ? 'is-dirty' : 'is-saved'}") && css.includes('.ps-project-tab-icon.is-dirty'));

    // Barre d'options : réglages secondaires du pinceau dans un menu, plus de menu « Document ».
    const brushPop = src.slice(src.indexOf('ps-brush-settings-pop'), src.indexOf('ps-define-brush-btn'));
    for (const id of ['ps-stylus-pressure-chk', 'ps-stabilizer-slider', 'ps-dual-brush-chk', 'ps-symmetry-select']) {
        assert.ok(brushPop.includes(`id="${id}"`), `${id} rangé dans les réglages du pinceau`);
    }
    assert.ok(!src.includes('▢ Document') && !src.includes('id="ps-bitdepth-select"'), 'Menu Document retiré');
    assert.ok(src.includes('id="ps-commit-transform-btn"') && src.includes("aria-label=\"Valider la transformation\">${iconSvg('check'"), 'Ctrl+T : boutons icônes');

    // Pile de calques : une ligne par calque, vignette de masque, icônes du pied, sections repliables.
    assert.ok(src.includes('data-ps-mask-thumb-id') && src.includes("root.querySelectorAll('[data-ps-mask-thumb-id]')"));
    assert.ok(!src.includes('>+ Pixel<') && src.includes('id="ps-add-mask-btn" title="Ajouter un masque de fusion" aria-label'));
    assert.ok(src.includes('data-ps-section="fx"') && src.includes('data-ps-section="blendif"') && src.includes('data-ps-section="comps"'));
    assert.ok(!src.includes('27 MODES · 8BPS'));
    assert.ok(/:root:root \.ps-layer-sub \{[^}]*white-space: nowrap/.test(css), 'Sous-titre sur une ligne');

    // Historique lisible et couleurs.
    assert.ok(/:root:root \.ps-hist-item \{[^}]*min-height: 24px/.test(css));
    assert.ok(src.includes('class="ps-reset-colors-btn" id="ps-reset-colors-btn"') && src.includes('<i></i><i></i></button>'));
    assert.ok(src.includes('id="ps-copy-fg-hex-btn"') && src.includes('navigator.clipboard.writeText(hex)'), 'Code couleur cliquable : copie');
    assert.ok(src.includes('convertRgbToAllSpaces({ r: fr, g: fg, b: fb })'), 'Code couleur de la vraie couleur (plus toujours 000000)');

    // Gestes : yeux glissés, Alt+clic solo, rangées glissées, Ctrl+clic vignette.
    assert.ok(typeof S.dragToggleLayerVisibility === 'function' && typeof S.startLayerRowReorderDrag === 'function' && typeof S.selectLayerTransparency === 'function');
    assert.ok(src.includes('dragToggleLayerVisibility(studio, lyr, onRenderApp);') && src.includes('studio.__soloVisibility'));
    assert.ok(src.includes('startLayerRowReorderDrag(studio, row, e, onRenderApp);'));
    assert.ok(src.includes("let __transformCursorHook = null;") && src.includes("if (b.rotation && !b.perspectiveActive) {\n                const a = (-b.rotation * Math.PI) / 180;"), 'Poignées testées dans le repère tourné');

    // Clavier et navigation : flèches, chiffres, Ctrl+molette, Espace.
    assert.ok(mainSrc.includes('function nudgeStudioFromKeyboard(key, step = 1)') && mainSrc.includes("nudgeStudioFromKeyboard(e.key, e.shiftKey ? 10 : 1)"));
    assert.ok(mainSrc.includes("const pct = e.key === '0' ? 100 : Number(e.key) * 10;"));
    assert.ok(src.includes('export function bindStudioStageNavigation(studio)') && src.includes("stage.addEventListener('wheel'") && src.includes('__spaceHeld'));
    assert.ok(/\.ps-canvas-stage > \.ps-checkerboard-frame \{[^}]*margin: auto/.test(css), 'Canevas zoomé défilable jusqu’aux bords');
    assert.ok(src.includes('studio.__stageScroll = { left: stage.scrollLeft, top: stage.scrollTop };') && src.includes('function applyPendingStageScroll(stage)'), 'La vue zoomée ne saute pas au re-rendu');
    assert.ok(mainSrc.includes(".modal-backdrop, .k-live-backdrop, .k-live-filter')) return;"), 'Flèches et chiffres laissés aux fenêtres ouvertes');
    assert.ok(!mainSrc.includes("showToast('✓ Transformation libre validée')"), 'Ctrl+T sans notification');

    passed++;
    console.log('  ✓ 52. Edit : yeux et calques glissés, curseurs de Ctrl+T, flèches, chiffres, zoom molette, Espace, interface rangée');
})();

// 53. Menu Plugins : Steal The Look (ex-onglet Grade), Lueur profonde et Halation
const liveFilters53 = await import('../src/studio/live-filters.js');
const tabs53 = await import('../src/frame/frame-tabs.js');
const menubar53 = await import('../src/ui/unified-menubar.js');

await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

    // Grade n'est plus un onglet : Steal The Look s'ouvre depuis le menu Plugins.
    assert.ok(!tabs53.renderFrameTabsHtml({ activeModule: 'develop' }).includes('data-frame-tab="sample"'));
    assert.equal(tabs53.frameTabForModule('sample'), 'sample', 'Aucun onglet actif pendant le plugin');
    const plugins = menubar53.buildUnifiedMenus({ facet: 'darkroom' }).find((m) => m.id === 'plugins');
    assert.deepEqual(plugins.items.filter((i) => i.id).map((i) => i.id).slice(0, 3), ['plugin-steal-the-look', 'plugin-deep-glow', 'plugin-halation']);
    const mainSrc = read('src/main.js');
    for (const id of ['plugin-steal-the-look', 'plugin-deep-glow', 'plugin-halation']) assert.ok(mainSrc.includes(`case '${id}':`), `${id} branché`);
    assert.ok(mainSrc.includes("onClose: () => switchFrameTab(state.pluginReturnTab || 'develop')"), 'La croix ramène à l’onglet d’origine');
    assert.ok(mainSrc.includes('version: KAONA_DARKROOM_VERSION_INFO.version,') && !mainSrc.includes("version: '2.4.1',"), 'Version lue, plus codée en dur');

    // Image test : un carré blanc au centre d'un fond gris foncé.
    const W = 120, H = 120;
    const img = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const p = (y * W + x) * 4;
        const on = x >= 50 && x < 70 && y >= 50 && y < 70;
        img[p] = img[p + 1] = img[p + 2] = on ? 255 : 30;
        img[p + 3] = 255;
    }
    const px = (a, x, y) => { const p = (y * W + x) * 4; return [a[p], a[p + 1], a[p + 2], a[p + 3]]; };

    // Lueur profonde : le halo déborde autour de la source, décroît avec la distance, garde l'alpha.
    const glow = liveFilters53.deepGlowRgba(img, W, H, { intensity: 120, threshold: 50, radius: 10, saturation: 100 });
    const near = px(glow, 75, 60)[0], far = px(glow, 110, 60)[0];
    assert.ok(near > 30 + 20, `Halo près de la source (${near})`);
    assert.ok(near > far && far >= 30, 'Le halo décroît avec la distance');
    assert.equal(px(glow, 75, 60)[3], 255);
    // Rien au-dessus du seuil : image inchangée.
    const dark = liveFilters53.deepGlowRgba(img.map((v, i) => (i % 4 === 3 ? 255 : 20)), W, H, { threshold: 60 });
    assert.equal(px(dark, 60, 60)[0], 20, 'Pas de halo sans hautes lumières');

    // Halation : halo rouge-orangé autour de la source (R > V > B), source pas teintée en rouge.
    const hal = liveFilters53.halationRgba(img, W, H, { amount: 120, threshold: 60, radius: 14, warmth: 50 });
    const [hr, hg, hb] = px(hal, 74, 60);
    assert.ok(hr > hg && hg >= hb && hr > 40, `Halo rouge autour de la source (${hr}, ${hg}, ${hb})`);
    const [cr, cg, cb] = px(hal, 60, 60);
    assert.ok(cr === 255 && cg === 255 && cb === 255, 'La source reste blanche');

    assert.ok(liveFilters53.LIVE_FILTERS.deepGlow && liveFilters53.LIVE_FILTERS.halation);

    // Petits bugs : menus en vrai anglais (plus de « Open un document multi-layers »), Échap / Suppr
    // seulement en français, version lue, libellés à pictogramme traduits, pas de fausse « récupération ».
    const i18n53 = await import('../src/services/i18n.js');
    const enMenus = menubar53.buildUnifiedMenus({ facet: 'kalk', appVersion: '9.9.9' });
    const enLabels = enMenus.flatMap((m) => m.items).filter((i) => i.label).map((i) => i.label);
    assert.ok(!enLabels.some((l) => /[éèàçù]|\b(calques?|un document)\b/i.test(l)), 'Menus anglais sans français');
    assert.ok(enLabels.includes('Merge Down') && enLabels.includes('About Kaona Frame v9.9.9…'));
    assert.equal(menubar53.formatPlatformShortcut('Esc', 'windows'), 'Esc');
    assert.equal(i18n53.translateUiText('◐ Recadrer', 'en'), '◐ Crop', 'Libellé précédé d’un pictogramme');
    assert.equal(i18n53.translateUiText('\n  1 sur 6\n   — A.TIFF ', 'en'), '\n  1 of 6 — A.TIFF ');
    assert.ok(!mainSrc.includes('showToast(`💾 Récupération auto disponible'),'Plus de notification de récupération sans action');
    assert.ok(read('src/services/i18n.js').includes("Steal The Look estimates the colour grade"));
    assert.ok(read('src/services/i18n.js').includes("'menu.plugins':") && read('src/services/i18n.js').includes("'sample.close':"));

    passed++;
    console.log('  ✓ 53. Menu Plugins : Steal The Look (ex-onglet Grade, croix de retour), Lueur profonde 5 octaves, Halation rouge autour des hautes lumières');
})();

// 54. Retours du 26/11 : Export (dossier, verre), raccourcis personnalisables, règles masquées, plugins rapides
const shortcuts54 = await import('../src/services/shortcuts.js');
const live54 = await import('../src/studio/live-filters.js');
const menubar54 = await import('../src/ui/unified-menubar.js');
const studioPro54 = await import('../src/studio/studio-pro-v21.js');

await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    // localStorage minimal pour Node.
    const store = new Map();
    globalThis.localStorage = globalThis.localStorage || {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
    };
    const groups = studioPro54.STUDIO_TOOL_GROUPS;
    shortcuts54.resetShortcutMap();

    // Outils : V par défaut ; K donné à Déplacement → V ne fait plus rien, K oui.
    const move = groups.find((g) => g.groupId === 'move');
    assert.equal(shortcuts54.toolGroupForKey('v', groups)?.groupId, 'move');
    shortcuts54.setToolShortcut('move', 'K', groups);
    assert.equal(shortcuts54.effectiveToolKey(move, groups), 'K');
    assert.equal(shortcuts54.toolGroupForKey('k', groups)?.groupId, 'move');
    assert.equal(shortcuts54.toolGroupForKey('v', groups), null, 'V libérée');
    // M (sélection) donné à Déplacement : la sélection perd sa lettre, jamais deux outils pour une touche.
    const lost = shortcuts54.setToolShortcut('move', 'M', groups);
    assert.equal(lost?.groupId, 'marquee');
    assert.equal(shortcuts54.effectiveToolKey(groups.find((g) => g.groupId === 'marquee'), groups), '');
    shortcuts54.setToolShortcut('move', 'V', groups);
    assert.equal(shortcuts54.effectiveToolKey(move, groups), 'V', 'Retour à la lettre d’origine');

    // Commandes : combinaisons normalisées, une combinaison = une commande.
    assert.equal(shortcuts54.comboFromEvent({ key: 'g', ctrlKey: true, shiftKey: true }), 'Mod+Shift+G');
    assert.equal(shortcuts54.comboFromEvent({ key: 'F2' }), 'F2');
    assert.equal(shortcuts54.comboFromEvent({ key: 'Shift', shiftKey: true }), '');
    assert.equal(shortcuts54.formatCombo('Mod+Shift+G', 'windows'), 'Ctrl+Shift+G');
    assert.equal(shortcuts54.formatCombo('Mod+Shift+G', 'macos'), '⌘⇧G');
    shortcuts54.setCommandShortcut('plugin-deep-glow', 'Mod+Shift+G');
    assert.equal(shortcuts54.commandForCombo('Mod+Shift+G'), 'plugin-deep-glow');
    assert.equal(shortcuts54.setCommandShortcut('plugin-halation', 'Mod+Shift+G'), 'plugin-deep-glow');
    assert.equal(shortcuts54.commandForCombo('Mod+Shift+G'), 'plugin-halation');
    shortcuts54.resetShortcutMap();

    const mainSrc = read('src/main.js');
    const studioSrc = read('src/studio/layer-studio.js');
    const modalsSrc = read('src/ui/modals.js');
    const rustFiles = read('src-tauri/src/files.rs');
    const css = read('src/styles/frame-glass.css');
    assert.ok(mainSrc.includes('runCustomCommandShortcut(e)') && mainSrc.includes('toolGroupForKey(lk, STUDIO_TOOL_GROUPS)'));
    assert.ok(studioSrc.includes('openToolContextMenu(studio, btn.dataset.psTool') && !studioSrc.includes('resolveToolShortcut(toolMeta.key, {'), 'Clic droit outil : sous-outils réparés + raccourci');
    assert.ok(modalsSrc.includes('onAssignShortcut') && mainSrc.includes("'.ps-tool-btn, .ps-ruler-hit-h"));

    // Export : dossier choisi (Images, Bureau, Documents, autre autorisé), plus de « Kaona Darkroom ».
    assert.ok(rustFiles.includes('pub(crate) fn resolve_export_dir(') && rustFiles.includes('roots.check(raw, Access::Write)'));
    assert.ok(rustFiles.includes('.join("Kaona Frame Exports")') && !rustFiles.includes('Kaona Darkroom Exports'));
    assert.ok(rustFiles.includes('let out_path = unique_export_path(&dir, &safe_name);'), 'Export : jamais d’écrasement');
    assert.ok(modalsSrc.includes('id="export-dest-select"') && modalsSrc.includes('id="export-dest-choose-btn"'));
    assert.ok(!modalsSrc.includes('☁ Publier') && !modalsSrc.includes('Développées — Kaona Darkroom'));
    assert.ok(!/['"`][^'"`\n]*Kaona Darkroom[^'"`\n]*['"`]/.test(mainSrc), 'Plus de « Kaona Darkroom » visible');
    assert.ok(/--gl-bg: rgba\(26, 28, 36, 0\.5\)/.test(css) && !/prefers-reduced-transparency/.test(css), 'Fenêtres en verre, sans règle propre à la transparence réduite');

    // Règles d'Edit : masquées par défaut, menu au clic droit, pastille sous la règle.
    assert.ok(studioSrc.includes('showRulers: readRulersPreference(),') && studioSrc.includes('export function openRulerContextMenu('));
    assert.ok(css.includes('.ps-canvas-stage.has-rulers > .ps-canvas-meta-pill { top: 28px; }'));

    // Plugins : libellés courts, une seule rubrique.
    const plugins = menubar54.buildUnifiedMenus({ facet: 'darkroom' }).find((m) => m.id === 'plugins');
    assert.deepEqual(plugins.items.map((i) => i.label), ['Steal The Look', 'Wide Glow', 'Halation', 'Kaona Film', 'Diffusion', 'Prism', 'Lens'], 'Plugins film dans le même menu');

    // Lueur profonde / Halation : halo réduit + fusion écran (canevas GPU dans la fenêtre en direct).
    assert.equal(typeof live54.deepGlowHalo, 'function');
    assert.equal(typeof live54.haloToRgba8, 'function');
    assert.ok(read('src/ui/live-filter-window.js').includes("ctx.globalCompositeOperation = 'screen';"));
    const W = 3000, H = 2000, big = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < big.length; i += 4) { const v = (i / 4) % 701 < 30 ? 250 : 50; big[i] = big[i + 1] = big[i + 2] = v; big[i + 3] = 255; }
    live54.deepGlowHalo(big, W, H, { threshold: 50, radius: 40 });
    let t0 = performance.now();
    live54.haloToRgba8(live54.deepGlowHalo(big, W, H, { threshold: 50, radius: 40, intensity: 150 }));
    const gainMs = performance.now() - t0;
    assert.ok(gainMs < 120, `Changer l'intensité ne recalcule pas le flou (${gainMs.toFixed(0)} ms)`);

    // Filtres modifiables d'Edit : original gardé, liste sous le calque, rouvrir / masquer / supprimer.
    const stackSrc = read('src/studio/live-filter-stack.js');
    assert.ok(stackSrc.includes('export function recordLiveFilter(') && stackSrc.includes('export function rebakeLiveFilters(') && stackSrc.includes('export function liveFiltersStale('));
    assert.ok(stackSrc.includes("if (!lyr || !lyr.liveFilterSource || !Array.isArray(lyr.liveFilterStack)) return;"), 'Supprimer le dernier filtre rend l’original');
    assert.ok(mainSrc.includes('async function handleOpenLiveFilter(kind, { layerId = null, editIndex = null } = {})') && mainSrc.includes("window.addEventListener('kaona-live-filter'"));
    assert.ok(studioSrc.includes('${renderLayerLiveFiltersHtml(lyr)}') && studioSrc.includes("data-ps-lf-action=\"edit\""));
    assert.ok(read('src/ui/live-filter-window.js').includes('export function applyLiveFilterToCanvas('));

    // CI : aucun job macOS en automatique (budget GitHub Actions) ; Windows / macOS seulement à la main.
    const ciAuto = read('.github/workflows/ci.yml');
    const ciManual = read('.github/workflows/ci-all-os.yml');
    assert.ok(!/macos-/i.test(ciAuto), 'ci.yml (push / pull request) sans macOS');
    assert.ok(ciManual.includes('on:\n  workflow_dispatch:\n') && !/^\s*(push|pull_request):/m.test(ciManual), 'ci-all-os.yml : lancement manuel uniquement');

    // Mises à jour (écart P1 de securite.json, release v2.3.2) : la signature `.v2.sig` couvre la version,
    // le client exige une version plus récente que la sienne, `.sig` v1 reste écrite pour les 2.3.1.
    {
        const crypto = await import('node:crypto');
        const os = await import('node:os');
        const SU = await import('./sign-update.mjs');
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-sig-'));
        try {
            // Fausse racine : files.rs avec la clé publique de test (seed 0x2a × 32), package.json en 2.3.2.
            const seed = Buffer.alloc(32, 42);
            const priv = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]), format: 'der', type: 'pkcs8' });
            const pub = crypto.createPublicKey(priv).export({ format: 'der', type: 'spki' }).subarray(-32);
            fs.mkdirSync(path.join(tmp, 'src-tauri', 'src'), { recursive: true });
            fs.writeFileSync(path.join(tmp, 'src-tauri', 'src', 'files.rs'), `pub const UPDATE_PUBLIC_KEY: [u8; 32] = [${[...pub].map((b) => `0x${b.toString(16).padStart(2, '0')}`).join(', ')}];\n`);
            fs.writeFileSync(path.join(tmp, 'package.json'), '{"version":"2.3.2"}');
            const pkg = path.join(tmp, 'Kaona Frame_2.3.2_x64-setup.exe');
            fs.writeFileSync(pkg, 'Kaona Darkroom Test Package Bytes v2.2.0');
            const written = SU.signUpdateFiles([pkg], priv, { root: tmp, version: '2.3.2' });
            assert.deepEqual(written.map((w) => path.basename(w)), ['Kaona Frame_2.3.2_x64-setup.exe.v2.sig', 'Kaona Frame_2.3.2_x64-setup.exe.sig']);
            const pubKey = SU.readEmbeddedPublicKey(tmp);
            assert.ok(SU.verifyUpdateFile(pkg, pubKey, { version: '2.3.2' }), 'v2 + v1 valides');
            assert.ok(!SU.verifyUpdateFile(pkg, pubKey, { version: '2.4.1', legacy: false }), 'v2 refusée pour une autre version (anti-rejeu)');
            // Vecteur partagé avec le test Rust `signature_file_from_release_script_is_accepted`.
            assert.equal(fs.readFileSync(`${pkg}.v2.sig`, 'utf8').trim(), 'e4217f9e1d13ce863b558b925cab2f5c0c5556ba7fe3ecef2a00ee1bdcee4fd3be6ba22228bf2009f186b45ccb1e88ce2690926e87583fbe8a0bacbcda06ad0f');
            assert.throws(() => SU.signedMessageV2('v2.3.2', '00'), /invalide/);
        } finally {
            fs.rmSync(tmp, { recursive: true, force: true });
        }
        const filesRs = read('src-tauri/src/files.rs');
        assert.ok(filesRs.includes('format!("{}.v2.sig", parsed_url)') && filesRs.includes('is_newer_version(&version, env!("CARGO_PKG_VERSION"))'), 'Client : .v2.sig et version plus récente exigées');
        assert.ok(!filesRs.includes('verifying_key.verify(file_bytes'), 'Client : plus de signature directe des octets');
        assert.ok(read('src/hosts/host-tauri.js').includes('version: version ? String(version) : null'), 'Front : la version du manifeste est transmise');
        assert.ok(read('src/ui/modals.js').includes('installUpdatePackage(pkgUrl.href, updateStatus.sha256, updateStatus.latestVersion)'));
        assert.ok(read('.github/workflows/release.yml').includes('sign-update.mjs sign --release-version "$version"'), 'Release : signature liée à la version du tag');
    }

    // macOS v2.3.2 : signature Developer ID + notarisation sur le Mac (modèle Kaona Capture / Wheel).
    {
        const mac = read('scripts/macos/sign-notarize-macos.sh');
        assert.ok(mac.includes('--options runtime') && mac.includes('Developer ID Application') && mac.includes('P5XGV7D886'), 'macOS : Developer ID de l’équipe, runtime renforcé');
        assert.ok(mac.includes('KEY_ID="${ASC_KEY_ID:-}"') && mac.includes('ASC_KEY_ID non défini') && !/ASC_KEY_ID:-[A-Z0-9]/.test(mac), 'macOS : identifiant de clé App Store Connect sans valeur par défaut');
        assert.ok(mac.includes('xcrun notarytool submit') && mac.includes('xcrun stapler staple "$APP"') && mac.includes('xcrun stapler staple "$DMG"'), 'macOS : app et .dmg notarisés et agrafés');
        assert.ok(mac.includes('Kaona Frame_${VERSION}_aarch64.dmg') && mac.includes('sign-update.mjs sign --release-version'), 'macOS : .dmg nommé comme Tauri, signature Ed25519 après agrafage');
        assert.ok(read('scripts/macos/release-mac.command').includes('npm run build:create'), 'macOS : studio Animate compilé');
        const ent = read('src-tauri/entitlements.mac.plist');
        assert.ok(ent.includes('com.apple.security.device.camera') && !ent.includes('disable-library-validation'), 'Droits macOS minimaux');
        assert.ok(read('src-tauri/Info.plist').includes('NSCameraUsageDescription'));
        assert.equal(JSON.parse(read('src-tauri/tauri.conf.json')).bundle.macOS.entitlements, 'entitlements.mac.plist');
    }

    // Develop : plus d'émoji devant les titres de rubriques.
    for (const bad of ['🎬 RENDU CINÉMA', '🎯 COULEUR CIBLÉE', '🔭 CORRECTIONS', '🔴 Tirage', '🧬 Débruitage', 'class="preset-name">▸']) {
        assert.ok(!mainSrc.includes(bad), `Émoji retiré : ${bad}`);
    }

    passed++;
    console.log(`  ✓ 54. Retours du 26/11 : Export (dossier, verre), raccourcis personnalisables (outils + palette), règles masquées, Lueur profonde rapide (intensité ${gainMs.toFixed(0)} ms à 6 Mpx), Develop sans émoji`);
})();
// 82. Finitions : rubriques de la barre latérale aérées, fenêtre déplaçable par le haut, boutons d'Animate d'une seule teinte
await (async () => {
    const shell = fs.readFileSync(path.join(rootDir, 'src', 'styles', 'app-shell.css'), 'utf8');
    assert.ok(/\.k-nav__title \{[^}]*padding: 20px 10px 10px;/.test(shell), 'rubriques : espace au-dessus et au-dessous du titre');
    assert.ok(shell.includes('.k-nav__title-actions { display: inline-flex; align-items: center; gap: 4px; margin: 0;'), 'boutons de rubrique : aucune marge négative sur la ligne suivante');
    const main = fs.readFileSync(path.join(rootDir, 'src', 'main.js'), 'utf8');
    assert.ok(main.includes("root.querySelectorAll('.topbar, .k-stage-head, [data-window-drag]')"), 'glissement : le haut du contenu, menus compris');
    assert.ok(main.includes('const WINDOW_DRAG_IGNORE') && !main.includes('.k-unified-menubar, .k-seg'), 'glissement : seuls les éléments interactifs sont exclus');
    const create = (f) => fs.readFileSync(path.join(rootDir, 'create', 'src', f), 'utf8');
    const css = create('index.css');
    assert.ok(css.includes('.kbtn {') && css.includes('white-space: nowrap;') && css.includes('.ktag {'), 'boutons du studio : classes communes, une seule ligne');
    const audio = create('components/emptyheaded/AudioStudioSidebars.js');
    assert.ok(!/(?:emerald|sky|amber)-\d/.test(audio) && !audio.includes('chain.accent') && !audio.includes('def.accent'), 'studio audio : plus de couleur propre à chaque rubrique');
    const fx = create('components/emptyheaded/Studio.js');
    assert.ok(!/(?:emerald|sky)-\d/.test(fx) || !/bg-(?:emerald|sky)/.test(fx), 'studio : pas de fond vert ou bleu sur les boutons');
    assert.ok(fx.includes('kbtn kbtn--accent kbtn--block'), 'Effets visuels : « Ajouter un effet » sur sa propre ligne');
    passed++;
    console.log('  ✓ 82. Finitions : rubriques aérées, fenêtre déplaçable par le haut, boutons d\'Animate d\'une seule teinte');
})();

console.log(`\nSuccès : ${passed}/68 suites de tests passées avec succès.`);
// 55. Film Kaona : modèle photochimique (courbes H&D, étalonnage du tirage, LUT 3D, poussé, DIR, lumières de tirage)
const filmModel55 = await import('../src/render/film/film-model.js');
const filmStocks55 = await import('../src/render/film/film-stocks.js');

await (async () => {
    const M = filmModel55;
    const S = filmStocks55;
    const sat = (c) => { const mx = Math.max(...c); return mx > 0 ? (mx - Math.min(...c)) / mx : 0; };

    // Courbes : croissantes, Dmin au pied, partie droite de pente gamma, épaule bornée.
    const c = S.getFilmStock('lumen-50d').curves.g;
    let prev = -Infinity;
    for (let x = -5; x <= 3; x += 0.05) {
        const d = M.layerDensity(x, c);
        assert.ok(d >= prev - 1e-12, 'Courbe H&D croissante');
        prev = d;
    }
    assert.ok(Math.abs(M.layerDensity(-8, c) - c.dmin) < 0.01, 'Dmin dans le pied');
    const slope = (M.layerDensity(-0.6, c) - M.layerDensity(-0.9, c)) / 0.3;
    assert.ok(Math.abs(slope - c.gamma) < 0.03, `Pente de la partie droite ≈ gamma (${slope.toFixed(3)})`);
    assert.ok(M.layerDensity(10, c) <= c.dmin + c.gamma * c.lat + 1e-9, 'Épaule bornée');

    // Stocks et tirages : identifiants uniques, types connus, matrices spectrales neutres (lignes de somme 1).
    const ids = S.FILM_STOCKS.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(S.FILM_STOCKS.length >= 12 && S.PRINT_STOCKS.length >= 6 && S.FILM_GAUGES.length >= 5);
    for (const st of S.FILM_STOCKS) {
        assert.ok(['negative', 'reversal', 'bw'].includes(st.type), st.id);
        assert.ok(st.fr && st.en && st.noteFr && st.noteEn, `${st.id} : textes FR/EN`);
        if (st.spectral) for (const row of st.spectral) assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-9, `${st.id} : matrice spectrale neutre`);
        if (st.bwWeights) assert.ok(Math.abs(st.bwWeights.reduce((a, b) => a + b, 0) - 1) < 1e-9);
    }

    // Étalonnage : le gris moyen tombe sur la valeur visée, neutre, pour chaque stock et tirage cohérent.
    for (const st of S.FILM_STOCKS) {
        const prints = st.type === 'reversal' ? ['projection'] : S.PRINT_STOCKS.filter((p) => (p.type === 'bw') === (st.type === 'bw')).map((p) => p.id);
        for (const pr of prints) {
            const m = M.buildFilmModel({ stock: st.id, print: pr });
            const out = m.densityToDisplay(m.negativeDensity([0.18, 0.18, 0.18]));
            const y = 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2];
            assert.ok(Math.abs(y - M.DISPLAY_MID) < 0.012, `${st.id}/${pr} : gris moyen ${y.toFixed(3)}`);
            // Papiers virés (ton chaud, sélénium) : teinte voulue, mais légère.
            const tol = ['baryte-chaud', 'selenium'].includes(pr) ? 0.05 : 0.02;
            assert.ok(Math.max(...out) - Math.min(...out) < tol, `${st.id}/${pr} : gris moyen neutre`);
            // Plus de lumière dans la scène = plus clair à l'écran, jamais au-delà du blanc.
            let last = -1;
            for (let st2 = -10; st2 <= 6; st2 += 0.5) {
                const e = 0.18 * 2 ** st2;
                const o = m.densityToDisplay(m.negativeDensity([e, e, e]));
                const l = 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2];
                assert.ok(l >= last - 1e-6, `${st.id}/${pr} : tons monotones`);
                last = l;
            }
            assert.ok(last <= 1.0001, 'Jamais au-delà du blanc');
        }
    }

    // Caractère du tirage de projection : noirs bleutés relevés, blancs crème plafonnés.
    const proj = M.buildFilmModel({ stock: 'lumen-50d', print: 'projection' });
    const black = proj.densityToDisplay(proj.negativeDensity([1e-5, 1e-5, 1e-5]));
    const white = proj.densityToDisplay(proj.negativeDensity([40, 40, 40]));
    assert.ok(black[2] > black[0] && black[0] > 0.002 && black[0] < 0.02, `Noirs bleutés relevés ${black.map((v) => v.toFixed(4))}`);
    assert.ok(white[2] < white[0] && white[0] > 0.8 && white[0] < 0.97, `Blancs crème plafonnés ${white.map((v) => v.toFixed(3))}`);

    // LUT 3D (ce que voit le GPU) ≈ calcul direct.
    const set = { stock: 'lumen-250d', print: 'projection', neutralize: 0.4 };
    const m = M.buildFilmModel(set);
    const N = 33;
    const A = M.bakeNegativeLut(m, N);
    const B = M.bakePrintLut(m, N);
    assert.equal(A.length, N * N * N * 4);
    let maxErr = 0;
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 400; i++) {
        const px = [rnd(), rnd(), rnd()];
        const a = M.evaluateFilmPixel(px, set, { model: m });
        const b = M.evaluateFilmPixel(px, set, { model: m, lutA: A, lutB: B, lutSize: N });
        maxErr = Math.max(maxErr, ...a.map((v, k) => Math.abs(v - b[k])));
    }
    assert.ok(maxErr < 0.015, `Parité LUT / calcul direct (${maxErr.toFixed(4)})`);

    // Couplage inter-couches (DIR) : les gris restent gris, les couleurs gagnent en saturation.
    const rue = M.buildFilmModel({ stock: 'rue-200' });
    const grey = rue.negativeDensity([0.18, 0.18, 0.18]).map((d, i) => d - rue.dmin[i]);
    assert.ok(Math.max(...grey) - Math.min(...grey) < 0.12, 'DIR : gris presque égaux dans le négatif (le tirage les neutralise)');
    const red = [0.6, 0.2, 0.15];
    assert.ok(sat(M.evaluateFilmPixel(red, { stock: 'rue-200' })) > sat(M.evaluateFilmPixel(red, { stock: 'portrait-400' })), 'Grand public plus saturé que portrait');
    assert.ok(sat(M.evaluateFilmPixel([0.2, 0.6, 0.25], { stock: 'lumen-50d' })) > 0.55, 'Les verts ne s’effondrent pas');

    // Poussé : plus de contraste et plus de grain ; retenu : l'inverse.
    const contrast = (push) => {
        const mm = M.buildFilmModel({ stock: 'nocturne-500t', push });
        const lo = mm.densityToDisplay(mm.negativeDensity([0.05, 0.05, 0.05]))[1];
        const hi = mm.densityToDisplay(mm.negativeDensity([0.6, 0.6, 0.6]))[1];
        return Math.log(hi / lo);
    };
    assert.ok(contrast(2) > contrast(0) && contrast(0) > contrast(-1), 'Poussé = plus contrasté');
    assert.ok(M.applyPushPull(S.getFilmStock('lumen-50d'), 2).grainMul > 1.5 && M.applyPushPull(S.getFilmStock('lumen-50d'), -1).grainMul < 1);

    // Lumières de tirage (échelle inversée) : +points rouges = image plus rouge.
    const base = M.evaluateFilmPixel([0.5, 0.5, 0.5], { stock: 'lumen-50d' });
    const redder = M.evaluateFilmPixel([0.5, 0.5, 0.5], { stock: 'lumen-50d', printerLights: { r: 6, g: 0, b: 0 } });
    assert.ok(redder[0] > base[0] + 0.02 && Math.abs(redder[1] - base[1]) < 0.02, 'Point rouge : plus de rouge à l’écran');
    assert.deepEqual(M.printerLightShift({ printerLights: { r: 12, g: 0, b: 0 }, printExposure: 0 }).map((v) => +v.toFixed(3) + 0), [-0.3, 0, 0], '12 points = 1 diaphragme');
    const brighter = M.evaluateFilmPixel([0.5, 0.5, 0.5], { stock: 'lumen-50d', printExposure: 1 });
    assert.ok(brighter[1] > base[1] + 0.05, 'Lumière de tirage : plus clair');

    // Bleach bypass : désature.
    const bb = M.evaluateFilmPixel([0.7, 0.3, 0.2], { stock: 'nocturne-200t', bleach: 0.8 });
    assert.ok(sat(bb) < sat(M.evaluateFilmPixel([0.7, 0.3, 0.2], { stock: 'nocturne-200t' })), 'Bleach bypass désature');

    // Scan (télécinéma) : neutre au gris.
    const scan = M.buildFilmModel({ stock: 'lumen-250d', printMix: 0 });
    const g = scan.densityToDisplay(scan.negativeDensity([0.18, 0.18, 0.18]));
    assert.ok(Math.abs(g[1] - M.DISPLAY_MID) < 0.01 && Math.max(...g) - Math.min(...g) < 0.01, 'Scan neutre au gris');

    // Neutraliser : l'axe des gris devient neutre sur toute la gamme.
    const ne = M.buildFilmModel({ stock: 'lumen-50d', neutralize: 1 });
    for (const e of [0.004, 0.05, 0.6, 3]) {
        const o = ne.densityToDisplay(ne.negativeDensity([e, e, e]));
        assert.ok(Math.max(...o) - Math.min(...o) < 0.006, `Neutraliser à ${e}`);
    }

    // Noir et blanc : sortie neutre ; orthochromatique : le rouge sort sombre.
    const bw = M.evaluateFilmPixel([0.8, 0.3, 0.2], { stock: 'argent-400' });
    assert.ok(Math.max(...bw) - Math.min(...bw) < 0.004, 'N&B neutre');
    assert.ok(M.evaluateFilmPixel([0.8, 0.1, 0.1], { stock: 'ortho-80' })[0] < M.evaluateFilmPixel([0.8, 0.1, 0.1], { stock: 'argent-100' })[0], 'Ortho aveugle au rouge');

    // Inversible : plus saturé que l'original.
    assert.ok(sat(M.evaluateFilmPixel([0.2, 0.3, 0.8], { stock: 'vif-100r' })) > sat([0.2, 0.3, 0.8]), 'Diapo plus saturée');

    // Réglages : complets, bornés, défaut éteint, clé de LUT stable.
    const d = M.normalizeFilmSettings({ exposure: 99, grain: { amount: -3 }, stock: 'inconnu', printerLights: { r: 100 } });
    assert.equal(d.exposure, 4);
    assert.equal(d.grain.amount, 0);
    assert.equal(d.stock, 'lumen-50d');
    assert.equal(d.printerLights.r, 24);
    assert.equal(M.normalizeFilmSettings({ stock: 'argent-400' }).print, 'baryte-neutre', 'Tirage N&B par défaut');
    assert.equal(M.defaultFilmSettings().enabled, false);
    assert.equal(M.filmLutKey(M.normalizeFilmSettings({ grain: { amount: 2 } })), M.filmLutKey(M.normalizeFilmSettings({})), 'Le grain ne recalcule pas les LUT');
    assert.notEqual(M.filmLutKey(M.normalizeFilmSettings({ push: 1 })), M.filmLutKey(M.normalizeFilmSettings({})));

    // Mode optique seule : aller-retour exact de la reconstruction des hautes lumières.
    for (const v of [0.1, 0.56, 0.8, 0.97, 1]) {
        const sc = [v, v * 0.8, v * 0.5].map((x) => x * M.highlightGain(v, 1.5));
        const back = M.inverseHighlightGain(sc, 1.5);
        assert.ok(Math.abs(back[0] - v) < 1e-4 && Math.abs(back[2] - v * 0.5) < 1e-4, `Optique seule neutre à ${v}`);
    }

    passed++;
    console.log('  ✓ 55. Film Kaona : courbes H&D, étalonnage des tirages (gris, noirs bleutés, blancs crème), LUT 3D = calcul direct, DIR, poussé, lumières de tirage, bleach bypass, scan, N&B');
})();

// 56. Film Kaona : halation, grain, diffusion, objectif et prisme (paramètres spatiaux)
const filmDiff56 = await import('../src/render/film/diffusion.js');
const filmLens56 = await import('../src/render/film/lens-sim.js');
const filmGlass56 = await import('../src/render/film/glass.js');
const filmEngine56 = await import('../src/render/film/film-engine.js');

await (async () => {
    const M = filmModel55;
    const D = filmDiff56;

    // Grain : taille en microns de film → pixels selon le format et la définition.
    const m = M.buildFilmModel({ stock: 'nocturne-500t' });
    const g4k = M.grainParams(m, 2160, { stock: 'nocturne-500t', gauge: 's35' });
    const g1k = M.grainParams(m, 1080, { stock: 'nocturne-500t', gauge: 's35' });
    assert.ok(Math.abs(g4k.sizePx[1] / g1k.sizePx[1] - 2) < 1e-9, 'Grain deux fois plus grand en pixels à 4K');
    const g8 = M.grainParams(m, 1080, { stock: 'nocturne-500t', gauge: '8mm' });
    assert.ok(g8.sizePx[1] > 4 * g1k.sizePx[1], 'Le 8 mm a un grain énorme à l’écran');
    assert.equal(M.grainParams(m, 1080, { stock: 'nocturne-500t', grain: { amount: 2 } }).amount, 2 * g1k.amount, 'Réglages courants lus (pas ceux du modèle en cache)');
    assert.equal(M.grainParams(M.buildFilmModel({ stock: 'argent-400' }), 1080).chroma, 0, 'Grain N&B monochrome');

    // Loi de Selwyn : le grain monte avec la densité puis retombe vers Dmax ; zones pondérées.
    const sig = (dn) => M.grainSigma(dn, 0.03);
    assert.ok(sig(0.02) < sig(0.3) && sig(0.3) < sig(1.0), 'Grain croissant dans les ombres du négatif');
    assert.ok(sig(4) < sig(1.6), 'Puis retombe');
    assert.ok(M.grainSigma(0.75, 0.03, { shadows: 1, mids: 2, highlights: 1 }) > 1.8 * sig(0.75), 'Zone tons moyens');

    // Halation : rouge plus large que vert, aura très large, réglages courants pris en compte.
    const h = M.halationParams(m, 1080, { stock: 'nocturne-500t' });
    assert.ok(h.radiusPx[0] > h.radiusPx[1] && h.auraRadiusPx > 3 * h.radiusPx[0]);
    assert.equal(M.halationParams(m, 1080, { stock: 'nocturne-500t', halation: { amount: 0 } }).amount, 0, 'Halation coupée');
    assert.ok(M.halationParams(m, 1080, { stock: 'nocturne-500t', gauge: '16mm' }).radiusPx[0] > h.radiusPx[0] * 2, 'Plus large en 16 mm');
    const neon = M.buildFilmModel({ stock: 'neon-800t' });
    assert.ok(M.halationParams(neon, 1080).aura > 0 && M.halationParams(neon, 1080).amount >= 1, 'Sans anti-halo : aura');

    // Pyramide : poids de somme 1, pic au bon niveau.
    for (const r of [0.3, 2, 9, 40, 200]) {
        const w = D.pyramidWeightsForRadius(r, 8);
        assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-9, `Poids normalisés (${r})`);
        if (r > 2) {
            const k = w.indexOf(Math.max(...w));
            assert.ok(Math.abs(D.pyramidLevelSigma(k) - r) / r < 0.9, `Niveau dominant cohérent (${r} → ${k})`);
        }
    }
    assert.equal(filmEngine56.pyramidLevelsFor(1920, 1080), 7);

    // Diffusion : énergie conservée, force et focale, variantes noires absorbantes.
    assert.equal(D.diffusionResponse({ family: 'none', strength: 1, intensity: 1 }, 1080, 7), null);
    const r1 = D.diffusionResponse(D.diffusionPreset('brume', 0.125), 1080, 7);
    const r2 = D.diffusionResponse(D.diffusionPreset('brume', 1), 1080, 7);
    assert.ok(r2.fraction > r1.fraction && r2.fraction <= 0.92, 'Plus fort = plus diffusé, borné');
    assert.ok(Math.abs(r2.weights.reduce((a, b) => a + b, 0) - 1) < 1e-9, 'Énergie conservée');
    const centroid = (w) => w.reduce((a, v, k) => a + v * k, 0);
    assert.ok(centroid(D.diffusionResponse(D.diffusionPreset('brume', 1, { focal: 135 }), 1080, 7).weights) > centroid(r2.weights), 'Longue focale : tache plus grande');
    assert.ok(D.diffusionResponse(D.diffusionPreset('brume-noire', 1), 1080, 7).absorb > 0, 'Brume noire absorbe');
    assert.ok(centroid(D.diffusionResponse(D.diffusionPreset('brouillard', 1), 1080, 7).weights) > centroid(D.diffusionResponse(D.diffusionPreset('givre', 1), 1080, 7).weights), 'Brouillard plus large que givre');
    assert.equal(D.DIFFUSION_FAMILIES.length, 6);

    // Objectif : distorsion, vignettage, centre décalé, overdrive.
    const L = filmLens56;
    assert.ok(L.lensDistortRadius(1, -0.09, 0) < 1 && L.lensDistortRadius(1, 0.025, 0) > 1, 'Barillet / coussinet');
    assert.ok(L.lensVignette(0, 0.5, 2) === 1 && L.lensVignette(1, 0.5, 2) === 0.5);
    assert.equal(L.lensResponse({ profile: 'none' }), null);
    const lr = L.lensResponse({ profile: 'anamorphique-40', amount: 2, whackX: 1, whackY: 0 });
    assert.ok(lr.k1 === 2 * L.getLensProfile('anamorphique-40').k1 && lr.center[0] > 0.5);
    assert.ok(L.LENS_PROFILES.length >= 6);

    // Prisme : formes connues, rien si aucune forme, dérive déterministe.
    const G = filmGlass56;
    assert.equal(G.glassUniforms({ shape: 'none', strength: 1 }), null);
    const gu = G.glassUniforms({ ...M.GLASS_DEFAULTS, shape: 'facettes', angle: 90 }, 0);
    assert.equal(gu.code, 4);
    assert.ok(Math.abs(gu.a[2] - Math.PI / 2) < 1e-9, 'Angle en radians');
    assert.deepEqual(G.glassDriftAt(2.5, 0.5, 0.3), G.glassDriftAt(2.5, 0.5, 0.3));
    assert.notDeepEqual(G.glassDriftAt(2.5, 0.5, 0.3), G.glassDriftAt(3.5, 0.5, 0.3));
    assert.deepEqual(G.GLASS_SHAPES.map((s) => s.code), [1, 2, 3, 4, 5, 6]);

    // Shaders : GLSL ES 3.00, une sortie, sans extension (compilés pour de vrai par test:e2e).
    for (const [k, src] of Object.entries(filmEngine56.FILM_SHADERS)) {
        assert.ok(src.startsWith('#version 300 es'), `${k} : GLSL ES 3.00`);
        if (k !== 'VS') assert.ok(src.includes('out vec4 o_color;'), `${k} : sortie`);
        assert.ok(!src.includes('#extension'), `${k} : sans extension`);
    }
    assert.ok(filmEngine56.FILM_SHADERS.NEG_FS.includes('texture(u_lutA'), 'Le GPU lit la LUT du modèle');
    assert.ok(filmEngine56.FILM_SHADERS.PRINT_FS.includes('clamp(u_acu.x * edge, -0.12, 0.12)'), 'Acutance neutre et bornée');
    assert.equal(filmEngine56.filmSettingsActive({ enabled: false }), false);
    assert.equal(filmEngine56.filmSettingsActive({ enabled: true, amount: 0.5 }), true);
    const engSrc = fs.readFileSync(path.join(rootDir, 'src/render/film/film-engine.js'), 'utf8');
    assert.ok(engSrc.includes('halationParams(model, h, s)') && engSrc.includes('grainParams(model, h, s)'), 'Le moteur lit les réglages courants');

    passed++;
    console.log('  ✓ 56. Film Kaona : grain en microns (format, définition, Selwyn, zones), halation rouge/vert/aura, pyramide, Diffusion (6 familles), Objectif (6 profils), Prisme (6 formes), shaders GLSL ES 3.00');
})();

// 57. Film Kaona en vidéo : gate weave, scintillement, grain animé déterministes ; effet Film de Motion
const filmMotion57 = await import('../src/render/film/film-motion.js');
const motionRenderer57 = await import('../src/frame/motion/motion-renderer.js');
const motionEffects57 = await import('../src/frame/motion/motion-effects.js');
const motionTimeline57 = await import('../src/frame/motion/timeline.js');

await (async () => {
    const F = filmMotion57;
    assert.equal(F.frameIndexAt(1, 24), 24);
    assert.equal(F.frameIndexAt(0.999, 24), 23);
    assert.deepEqual(F.gateWeaveAt(12, { amount: 0 }), { dx: 0, dy: 0, rot: 0, scale: 1 });
    const a = F.gateWeaveAt(12, { amount: 1, seed: 3 });
    assert.deepEqual(a, F.gateWeaveAt(12, { amount: 1, seed: 3 }), 'Déterministe');
    assert.notDeepEqual(a, F.gateWeaveAt(13, { amount: 1, seed: 3 }), 'Change à chaque image');
    let maxShift = 0;
    for (let f = 0; f < 500; f++) {
        const w = F.gateWeaveAt(f, { amount: 1, seed: 1 });
        maxShift = Math.max(maxShift, Math.abs(w.dx), Math.abs(w.dy));
        assert.ok(Math.abs(w.dx) + Math.abs(w.dy) < (w.scale - 1), 'Le zoom cache toujours les bords');
    }
    assert.ok(maxShift > 0.0003 && maxShift < 0.004, `Amplitude réaliste (${maxShift})`);
    assert.ok(F.gateWeaveAt(5, { amount: 1, gaugeWeave: 2.4 }).scale > F.gateWeaveAt(5, { amount: 1, gaugeWeave: 0.6 }).scale, '8 mm bouge plus');
    assert.equal(F.flickerGainAt(4, { amount: 0 }), 1);
    const fl = Array.from({ length: 48 }, (_, f) => F.flickerGainAt(f, { amount: 1, seed: 2 }));
    assert.ok(Math.max(...fl) < 1.06 && Math.min(...fl) > 0.94 && new Set(fl).size > 40, 'Scintillement léger et vivant');
    assert.deepEqual(F.grainSeedAt(3, { animate: false }), F.grainSeedAt(9, { animate: false }), 'Grain figé possible');
    assert.notDeepEqual(F.grainSeedAt(3, { animate: true }), F.grainSeedAt(4, { animate: true }), 'Grain renouvelé à chaque image');

    // Motion : look film choisi, dosage, grain, weave, scintillement ; persistance du look.
    const R = motionRenderer57;
    assert.equal(R.motionFilmSettings({ filmLook: 'none' }), null);
    assert.equal(R.motionFilmSettings({ filmLook: 'inconnu' }), null);
    const ms = R.motionFilmSettings({ filmLook: 'super-huit', filmMix: 0.5, filmGrain: 2, filmWeave: 1, filmFlicker: 0 });
    assert.equal(ms.amount, 0.5);
    assert.equal(ms.gauge, '8mm');
    assert.ok(ms.weave >= 2 && ms.grain.animate === true);
    const E = motionEffects57;
    for (const k of ['filmMix', 'filmGrain', 'filmWeave', 'filmFlicker']) assert.ok(E.EFFECT_PARAMS.some((p) => p.key === k), k);
    assert.equal(E.sanitizeFilmLook('neons-mouilles', ['neons-mouilles']), 'neons-mouilles');
    assert.equal(E.sanitizeFilmLook('<script>', ['neons-mouilles']), 'none');
    const saved = motionTimeline57.serializeTimelineState({ format: '16:9', fps: 24, params: { filmLook: 'cinema-muet', filmWeave: 9 }, clips: [] });
    assert.equal(saved.params.filmLook, 'cinema-muet');
    assert.equal(saved.params.filmWeave, 3, 'Borné');
    assert.equal(motionTimeline57.serializeTimelineState({ params: { filmLook: 'x' }, clips: [] }).params.filmLook, 'none');

    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.ok(read('src/frame/motion/motion-renderer.js').includes('frame: frameIndexAt(timeSec, fps)'), 'Image numérotée depuis le temps, pas l’horloge');
    assert.ok(read('src/frame/motion/motion-export.js').includes('renderer.setFps?.(fps);'), 'Export à la cadence de la timeline');
    assert.ok(read('src/frame/motion/motion-workspace.js').includes('id="motion-film-look"'));

    passed++;
    console.log('  ✓ 57. Film en vidéo : gate weave (zoom qui cache les bords, 8 mm > 35 mm), scintillement, grain renouvelé par image, déterministe ; effet Film de Motion persistant');
})();

// 58. Film Kaona : intégration Develop / Edit / Animate, looks originaux, plugins exposés, aucune marque tierce
const filmLooks58 = await import('../src/render/film/film-looks.js');
const filmPlugins58 = await import('../src/render/film/film-plugins.js');
const filmUi58 = await import('../src/render/film/film-ui.js');
const liveFilters58 = await import('../src/studio/live-filters.js');

await (async () => {
    const M = filmModel55;
    const LK = filmLooks58;
    const ids = LK.FILM_LOOKS.map((l) => l.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(LK.FILM_LOOKS.length >= 18);
    const cats = new Set(LK.FILM_LOOK_CATEGORIES.map((c) => c.id));
    for (const l of LK.FILM_LOOKS) {
        assert.ok(cats.has(l.category) && l.fr && l.en && l.noteFr && l.noteEn, l.id);
        const s = LK.filmSettingsForLook(l.id);
        assert.equal(s.enabled, true);
        assert.equal(s.look, l.id);
        assert.equal(filmStocks55.getFilmStock(l.film.stock).id, l.film.stock, `${l.id} : stock connu`);
        if (l.film.print) assert.equal(filmStocks55.getPrintStock(l.film.print).id, l.film.print, `${l.id} : tirage connu`);
        const out = M.evaluateFilmPixel([0.45, 0.4, 0.35], s);
        assert.ok(out.every((v) => Number.isFinite(v) && v >= 0 && v <= 1), `${l.id} : rendu fini`);
    }
    assert.equal(LK.filmSettingsForLook('neons-mouilles', { grain: { amount: 0 } }).grain.amount, 0, 'Look modifiable');

    // Plugins : commandes stables pour le futur menu Plugins, filtres en direct dans Edit.
    const P = filmPlugins58;
    assert.deepEqual(P.FILM_PLUGINS.map((p) => p.command), ['plugin-kaona-film', 'plugin-kaona-diffusion', 'plugin-kaona-prisme', 'plugin-kaona-objectif']);
    for (const p of P.FILM_PLUGINS) {
        assert.equal(liveFilters58.LIVE_FILTERS[p.id], p.liveFilter, `${p.id} dans les filtres en direct`);
        assert.ok(p.liveFilter.params.every((q) => q.type !== 'select' || (q.options.length && q.options.some((o) => String(o.value) === String(q.value)))), `${p.id} : listes valides`);
        assert.ok(p.fr && p.en && p.noteFr && p.noteEn && typeof p.liveFilter.run === 'function');
    }
    const fs1 = P.filmSettingsFromFilter({ look: 'reportage', stock: 'argent-400', print: 'baryte-neutre', gauge: '135', exposure: 0, push: 1, printMix: 100, halation: 100, grain: 50, amount: 80 });
    assert.equal(fs1.stock, 'argent-400');
    assert.equal(fs1.amount, 0.8);
    assert.equal(fs1.grain.animate, false, 'Photo : grain figé');
    assert.equal(P.filterValuesForLook('super-huit', {}).gauge, '8mm', 'Choisir un look recale le format');

    // Panneau Film de Develop : rendu, sélection cohérente stock ↔ tirage.
    const html = filmUi58.renderFilmPanelHtml({ settings: { film: LK.filmSettingsForLook('neons-mouilles') }, open: true, switchOn: true, slider: (o) => `<i data-k="${o.key}"></i>`, fr: true });
    for (const k of ['film.halation.amount', 'film.grain.amount', 'film.printerLights.r', 'film.weave']) assert.ok(html.includes(`data-k="${k}"`), k);
    assert.ok(html.includes('id="film-look-select"') && html.includes('data-film-select="stock"'));
    assert.equal(filmUi58.applyFilmSelect({ stock: 'lumen-50d', print: 'projection' }, 'stock', 'argent-100').print, 'baryte-neutre');
    assert.equal(filmUi58.applyFilmSelect({ stock: 'argent-100', print: 'baryte-neutre' }, 'stock', 'rue-200').print, 'projection');

    // Câblage : Develop (pipeline + réglages + panneau), Edit (commandes), Animate.
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const gp = read('src/render/gpu-pipeline.js');
    const main = read('src/main.js');
    assert.ok(gp.includes('filmSettingsActive(settings.film) && !options.disableFilm') && gp.includes('this.filmEngine.render(settings.film'), 'Develop : passe 2 → moteur film');
    assert.ok(gp.includes('film: defaultFilmSettings(),'));
    assert.equal(defaultDevelopSettings().film.enabled, false, 'Film éteint par défaut : Develop inchangé');
    assert.ok(main.includes("if (keyPath.startsWith('film.'))") && main.includes('film: normalizeFilmSettings(parsed.film || defs.film)'));
    assert.ok(main.includes('renderFilmPanelHtml({') && main.includes('bindFilmPanel(root, {'));
    for (const p of P.FILM_PLUGINS) assert.ok(main.includes(`case '${p.command}':`), `Commande ${p.command}`);
    for (const p of P.FILM_PLUGINS) assert.ok(read('src/ui/unified-menubar.js').includes(`id: '${p.command}'`), `${p.command} dans le menu Plugins`);

    // Originalité : aucune marque de fabricant, de filtre ou de logiciel tiers dans le code du film
    // (empreintes des noms retirés, voir thirdPartyHit ; le premier se cherche aussi en début de mot).
    const banned = new Set(['008badb4ad068d9d', '0635a20482032382', '0df95828815deeaa', '1717047f8ffe0d86', '1c750417fede01f6', '1e12acad7a56f913', '2d33ebdec0cdd66b', '2e72d58f580e17f4', '32161e08e0f2abdf', '37e8068ae2c4e09e', '3e4806ef46706314', '3e69a24b626067f0', '3ebf344ea048c4ca', '3f4a09b92ccf3382', '40ac7d065b685af9', '4236ab3d41f4e92a', '464c34a91d1b558d', '4f11af45d6c2a955', '5304029bf0a8d4d0', '6cde74948c9ea652', '71808b41bbf7f3e7', '74283e22161afdd1', '7a62c1187b4217e7', '8035d8fcda16dd82', '931b33e3302f7d14', '9fbe6930def59a49', 'a50d55374fddc249', 'a76bb1a6d552e9b9', 'aea2f872e4d42c0c', 'b0d3518b1abfb591', 'b20459ab886e03b9', 'bf6a2d237a687439', 'e0cd68bd5576f3c1', 'e1f92433f754e9f1', 'ead60ae8a2b1811d', 'eb04ae162c26ea90', 'fd502ed26277ca3d']);
    // Témoin : un mot inventé dont l'empreinte est dans une liste est bien trouvé, collé, séparé ou en camelCase.
    const witness = new Set([legacyFingerprint('kaonatemoin')]);
    for (const t of ['x kaonatemoin y', 'kaona-temoin', 'kaona temoin', 'kaonaTemoin', 'KAONATEMOIN']) assert.ok(thirdPartyHit(t, witness), `témoin : ${t}`);
    assert.equal(thirdPartyHit('kaonatemoins', witness), null);
    assert.ok(thirdPartyHit('kaonatemoins', witness, { prefixes: [11] }), 'témoin : début de mot');
    for (const f of fs.readdirSync(path.join(rootDir, 'src/render/film'))) {
        const hit = thirdPartyHit(read(`src/render/film/${f}`), banned, { prefixes: [4] });
        assert.ok(!hit, `${f} : nom tiers « ${hit} »`);
    }

    // Libellés de l'interface (menus, glossaire, menu natif, associations de fichiers) : aucun logiciel
    // tiers donné comme modèle. Seuls restent les noms de formats lus par Frame (catalogue .lrcat, preset .xmp).
    const modelNames = /photoshop|lightroom|capture ?one|capcut|davinci|after effects|liquify|puppet warp|deep glow|color warper|point color/i;
    for (const f of ['src/ui/unified-menubar.js', 'src/services/i18n.js', 'src-tauri/src/menu.rs', 'src-tauri/tauri.conf.json']) {
        read(f).split('\n').forEach((raw, i) => {
            const line = raw.replace(/(['"])[a-z0-9]+(?:-[a-z0-9]+)+\1/g, ''); // ids de commandes gardés (raccourcis enregistrés)
            if (modelNames.test(line)) assert.ok(/\.lrcat|\.xmp|vnd\.adobe\.photoshop/i.test(line), `${f}:${i + 1} : nom de logiciel tiers dans un libellé`);
        });
    }

    passed++;
    console.log(`  ✓ 58. Film Kaona : ${LK.FILM_LOOKS.length} looks originaux, plugins Film · Diffusion · Prisme · Objectif (commandes + filtres Edit), panneau Develop, câblage, aucune marque tierce`);
})();

// 59. Labo Kaona : développement (contraste du bain, densité des colorants), virage du tirage,
// vignettage dans l'exposition, respiration, rayures, cheveux, bords de pellicule (couloir, perforations).
const filmModel59 = await import('../src/render/film/film-model.js');
const filmMotion59 = await import('../src/render/film/film-motion.js');
const filmLooks59 = await import('../src/render/film/film-looks.js');
const filmPlugins59 = await import('../src/render/film/film-plugins.js');
const filmCreate59 = await import('../src/render/film/film-create.js');
const filmUi59 = await import('../src/render/film/film-ui.js');
const filmEngine59 = await import('../src/render/film/film-engine.js');

await (async () => {
    const M = filmModel59;
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const sat = (c) => { const mx = Math.max(...c); return mx > 0 ? (mx - Math.min(...c)) / mx : 0; };
    const close = (a, b, eps, msg) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= eps), `${msg} : ${a} ≠ ${b}`);

    // Réglages neutres par défaut : les looks et recettes existants rendent exactement pareil.
    const d = M.defaultFilmSettings();
    assert.deepEqual(d.develop, { contrast: 0, color: 0 });
    assert.deepEqual(d.toning, { shadows: 0, mids: 0, highlights: 0 });
    assert.equal(d.vignette.amount, 0);
    assert.equal(d.overscan.on, false);
    for (const k of ['breath', 'scratches', 'hair']) assert.equal(d[k], 0, k);
    const pixels = [[0.05, 0.08, 0.1], [0.5, 0.4, 0.3], [0.9, 0.85, 0.8], [0.3, 0.5, 0.2]];
    for (const look of ['grand-ecran', 'neons-mouilles', 'reportage', 'super-huit']) {
        const s = filmLooks59.filmSettingsForLook(look);
        const old = { ...s };
        for (const k of ['develop', 'toning', 'vignette', 'overscan', 'breath', 'scratches', 'hair']) delete old[k];
        for (const p of pixels) close(M.evaluateFilmPixel(p, old), M.evaluateFilmPixel(p, s), 0, `${look} inchangé`);
    }
    // Bornes.
    const n = M.normalizeFilmSettings({ develop: { contrast: 9, color: -9 }, toning: { shadows: 5 }, vignette: { amount: 9 }, overscan: { on: 1, scale: 2 }, scratches: 9 });
    assert.deepEqual([n.develop.contrast, n.develop.color, n.toning.shadows, n.vignette.amount, n.overscan.on, n.overscan.scale, n.scratches], [1, -1, 1, 2, true, 0.98, 3]);

    // Développement : le gris moyen reste en place, l'écart autour du gris grandit avec le bain.
    const base = { enabled: true, stock: 'lumen-250d' };
    for (const c of [-1, 0.5, 1]) {
        const m = M.buildFilmModel({ ...base, develop: { contrast: c } });
        close(m.densityToDisplay(m.dMid), M.buildFilmModel(base).densityToDisplay(M.buildFilmModel(base).dMid), 1e-6, `gris calé (bain ${c})`);
    }
    const spread = (c) => lum(M.evaluateFilmPixel([0.8, 0.8, 0.8], { ...base, develop: { contrast: c } })) - lum(M.evaluateFilmPixel([0.15, 0.15, 0.15], { ...base, develop: { contrast: c } }));
    assert.ok(spread(1) > spread(0) * 1.08 && spread(-1) < spread(0) * 0.93, `contraste ${spread(-1)} < ${spread(0)} < ${spread(1)}`);
    // Le scan montre aussi le contraste du bain.
    const scan = (c) => lum(M.evaluateFilmPixel([0.7, 0.7, 0.7], { ...base, printMix: 0, develop: { contrast: c } }));
    assert.ok(scan(1) > scan(0) + 0.01, 'scan : contraste du bain visible');
    // Densité des colorants : couleurs plus pleines, gris intacts.
    const col = [0.3, 0.5, 0.2];
    assert.ok(sat(M.evaluateFilmPixel(col, { ...base, develop: { color: 1 } })) > sat(M.evaluateFilmPixel(col, base)) + 0.05, 'densité + : plus saturé');
    assert.ok(sat(M.evaluateFilmPixel(col, { ...base, develop: { color: -1 } })) < sat(M.evaluateFilmPixel(col, base)) - 0.05, 'densité − : moins saturé');
    const grey = [0.45, 0.45, 0.45];
    close(M.evaluateFilmPixel(grey, { ...base, develop: { color: 1 } }), M.evaluateFilmPixel(grey, base), 2e-3, 'gris inchangés par la densité');
    assert.notEqual(M.filmLutKey(M.normalizeFilmSettings({ ...base, develop: { color: 0.3 } })), M.filmLutKey(M.normalizeFilmSettings(base)), 'LUT recalculées');

    // Virage : luminance conservée, ombres chaudes, hautes lumières froides.
    const tone = { ...base, toning: { shadows: 1, highlights: -1 } };
    for (const p of pixels) {
        const a = M.evaluateFilmPixel(p, base).map(M.srgbToLinear);
        const b = M.evaluateFilmPixel(p, tone).map(M.srgbToLinear);
        assert.ok(Math.abs(lum(a) - lum(b)) < 4e-3, `virage : luminance conservée (${lum(a)} / ${lum(b)})`);
    }
    const rb = (c) => c[0] / Math.max(1e-6, c[2]);
    assert.ok(rb(M.evaluateFilmPixel([0.05, 0.05, 0.05], tone)) > rb(M.evaluateFilmPixel([0.05, 0.05, 0.05], base)) * 1.1, 'ombres réchauffées');
    assert.ok(rb(M.evaluateFilmPixel([0.95, 0.95, 0.95], tone)) < rb(M.evaluateFilmPixel([0.95, 0.95, 0.95], base)) * 0.95, 'hautes lumières refroidies');
    const w = M.toningWeights(0.002);
    assert.ok(w[0] > 0.9 && M.toningWeights(0.9)[2] > 0.9 && M.toningWeights(M.DISPLAY_MID)[1] > 0.9, 'zones du virage');

    // Respiration : rien à 0, déterministe, bornée, change d'une image à l'autre.
    const B = filmMotion59;
    assert.deepEqual(B.breathAt(10, { amount: 0 }), { exposure: 1, shift: [0, 0, 0] });
    assert.deepEqual(B.breathAt(42, { amount: 1, seed: 3 }), B.breathAt(42, { amount: 1, seed: 3 }));
    let moved = 0;
    for (let f = 0; f < 96; f++) {
        const b = B.breathAt(f, { amount: 3, seed: 1 });
        assert.ok(Math.abs(Math.log2(b.exposure)) <= 0.16 && b.shift.every((v) => Math.abs(v) <= 0.04), `respiration bornée (image ${f})`);
        if (f && JSON.stringify(b) !== JSON.stringify(B.breathAt(f - 1, { amount: 3, seed: 1 }))) moved++;
    }
    assert.ok(moved > 90, 'respiration animée');
    assert.deepEqual(['8mm', '16mm', 's35', '135', '65mm', '120'].map(B.overscanGaugeCode), [1, 2, 3, 4, 5, 0]);

    // Shaders et câblage du moteur.
    const SH = filmEngine59.FILM_SHADERS;
    assert.ok(SH.SCENE_FS.includes('uniform vec3 u_vig;') && SH.SCENE_FS.includes('exp2(-u_vig.x'), 'vignettage dans la passe scène');
    for (const k of ['uniform vec4 u_over;', 'uniform float u_hair;', 'float overscanAt(', 'sdSeg(', 'u_dust.w > 0.0']) assert.ok(SH.PRINT_FS.includes(k), `tirage : ${k}`);
    assert.ok(!/\bhalf\b/.test(SH.PRINT_FS), 'GLSL ES : « half » est réservé');
    const engSrc = fs.readFileSync(path.join(rootDir, 'src/render/film/film-engine.js'), 'utf8');
    for (const k of ["U('u_vig')", "R('u_hair')", "R('u_over')", 'breath.shift[i]', 'breath.exposure', 's.scratches']) assert.ok(engSrc.includes(k), `moteur : ${k}`);

    // Develop, Edit, Animate.
    const html = filmUi59.renderFilmPanelHtml({ settings: { film: { ...M.defaultFilmSettings(), enabled: true, overscan: { on: true } } }, open: true, switchOn: true, slider: (o) => `<i data-k="${o.key}"></i>`, fr: true });
    for (const k of ['film.develop.contrast', 'film.develop.color', 'film.toning.shadows', 'film.toning.mids', 'film.toning.highlights', 'film.vignette.amount', 'film.vignette.size', 'film.breath', 'film.scratches', 'film.hair', 'film.overscan.scale']) assert.ok(html.includes(`data-k="${k}"`), `Develop : ${k}`);
    assert.ok(html.includes('data-film-check="overscan.on"') && html.includes('data-film-check="overscan.neighbours"'));
    const fe = filmPlugins59.filmSettingsFromFilter({ look: 'grand-ecran', devContrast: 50, devColor: -20, toneShadows: 40, toneHighlights: -30, vignette: 80, wear: 100, overscan: 'strip', amount: 100 });
    assert.deepEqual([fe.develop.contrast, fe.develop.color, fe.toning.shadows, fe.toning.highlights, fe.vignette.amount, fe.dust, fe.scratches, fe.overscan.on, fe.overscan.neighbours], [0.5, -0.2, 0.4, -0.3, 0.8, 1, 1, true, true]);
    assert.equal(filmPlugins59.filmSettingsFromFilter({ look: 'grand-ecran', overscan: 'none' }).overscan.on, false);
    assert.equal(filmPlugins59.filmSettingsFromFilter({ look: 'copie-d-archive', overscan: 'none' }).overscan.on, false, '« Sans » retire les bords du look');
    assert.equal(filmPlugins59.filterValuesForLook('copie-d-archive', {}).overscan, 'strip', 'Choisir un look recale les bords');
    assert.equal(filmPlugins59.filterValuesForLook('grand-ecran', {}).overscan, 'none');
    const archiveIdx = filmLooks59.FILM_LOOKS.findIndex((l) => l.id === 'copie-d-archive');
    assert.equal(filmCreate59.filmSettingsForCreateEffect('kaonaFilm', { look: archiveIdx, overscan: 0 }, 1).overscan.on, true, 'Animate : selon le look');
    assert.equal(filmCreate59.filmSettingsForCreateEffect('kaonaFilm', { look: archiveIdx, overscan: 1 }, 1).overscan.on, false, 'Animate : sans');
    const fc = filmCreate59.filmSettingsForCreateEffect('kaonaFilm', { look: 0, breath: 1, wear: 1, vignette: 0.5, overscan: 2 }, 1);
    assert.deepEqual([fc.breath, fc.scratches, fc.vignette.amount, fc.overscan.on, fc.overscan.neighbours], [1, 1, 0.5, true, false]);
    const fxDef = filmCreate59.CREATE_FILM_EFFECTS.find((e) => e.type === 'kaonaFilm');
    for (const k of ['breath', 'wear', 'vignette', 'overscan']) assert.ok(fxDef.params.some((q) => q.key === k), `Animate : ${k}`);

    // Nouveaux looks : ils utilisent les nouveaux outils et rendent des valeurs finies.
    for (const id of ['copie-d-archive', 'planche-contact', 'labo-energique', 'virage-crepuscule']) {
        const s = filmLooks59.filmSettingsForLook(id);
        assert.equal(s.look, id);
        assert.ok(pixels.every((p) => M.evaluateFilmPixel(p, s).every((v) => Number.isFinite(v) && v >= 0 && v <= 1)), id);
    }
    assert.equal(filmLooks59.filmSettingsForLook('copie-d-archive').overscan.on, true);
    assert.equal(filmLooks59.filmSettingsForLook('planche-contact').gauge, '135');

    passed++;
    console.log('  ✓ 59. Labo Kaona : bain (contraste, densité des colorants), virage du tirage par zones, vignettage dans l’exposition, respiration, rayures, cheveux, bords de pellicule (6 formats), 4 nouveaux looks, réglages neutres par défaut');
})();

// 60. Moniteurs de Develop après le film (fausses couleurs IRE, écrêtage) et export du look film en .cube.
const filmModel60 = await import('../src/render/film/film-model.js');
const filmLooks60 = await import('../src/render/film/film-looks.js');
const filmUi60 = await import('../src/render/film/film-ui.js');
const filmEngine60 = await import('../src/render/film/film-engine.js');
const cubeLut60 = await import('../src/render/cube-lut.js');

await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    // Moniteurs : le moteur film les dessine sur l'image finale ; Develop ne les met plus avant le film.
    const PFS = filmEngine60.FILM_SHADERS.PRINT_FS;
    assert.ok(PFS.includes('uniform vec2 u_monitor;') && PFS.includes('vec3 falseColorIre(float luma)'), 'moniteur dans la passe tirage');
    assert.ok(PFS.indexOf('u_monitor.x > 0.5') > PFS.indexOf('int mode = int(u_bypass.x + 0.5);'), 'moniteur après le film et la comparaison');
    const eng = read('src/render/film/film-engine.js');
    assert.ok(eng.includes("gl.uniform2f(R('u_monitor'), mon.falseColor ? 1 : 0, mon.clipping ? 1 : 0);"));
    const gp = read('src/render/gpu-pipeline.js');
    assert.ok(gp.includes("((ct.falseColorIre || options.falseColorIre) && !(filmSettingsActive(settings.film) && !options.disableFilm)) ? 1.0 : 0.0"), 'Develop : fausses couleurs coupées avant le film');
    assert.ok(gp.includes('options.showClipping && !(filmSettingsActive(settings.film) && !options.disableFilm) ? 1 : 0'), 'Develop : écrêtage coupé avant le film');
    assert.ok(gp.includes('monitor: {') && gp.includes('clipping: Boolean(options.showClipping)'), 'Develop : moniteurs transmis au moteur film');
    // Même échelle IRE des deux côtés.
    const ireScale = (src, name) => {
        const body = src.slice(src.indexOf(`${name}(float luma) {`), src.indexOf('luma * 0.84', src.indexOf(`${name}(float luma) {`)));
        return body.match(/if \(ire[^)]*\) return vec3\([^)]*\)/g);
    };
    assert.deepEqual(ireScale(PFS, 'falseColorIre'), ireScale(gp, 'mapFalseColorIreGlsl'), 'échelle IRE identique');
    assert.equal(ireScale(PFS, 'falseColorIre').length, 7);

    // Export .cube : relu par le lecteur de Frame, mêmes couleurs que le moteur aux nœuds.
    const s = filmLooks60.filmSettingsForLook('ete-indien');
    const text = filmModel60.bakeFilmCubeText(s, { size: 17, title: 'Été "indien"' });
    assert.ok(text.startsWith('TITLE "Été  indien "\n') && text.includes('LUT_3D_SIZE 17'), 'en-tête .cube');
    assert.equal(text.trim().split('\n').filter((l) => /^[\d.]+ [\d.]+ [\d.]+$/.test(l)).length, 17 ** 3);
    const lut = cubeLut60.CubeLUT.fromText(text, 'x');
    assert.equal(lut.dimension, 17);
    for (const [r, g, b] of [[0, 0, 0], [16, 16, 16], [8, 3, 12], [15, 9, 1], [4, 14, 7]]) {
        const want = filmModel60.evaluateFilmPixel([r / 16, g / 16, b / 16], s);
        const i = ((b * 17 + g) * 17 + r) * 4;
        const got = [lut.data[i], lut.data[i + 1], lut.data[i + 2]];
        assert.ok(got.every((v, k) => Math.abs(v - want[k]) < 1e-5), `nœud ${r},${g},${b} : ${got} ≠ ${want}`);
    }
    // Un look éteint reste exporté (le panneau l'active), et le dosage est porté par la LUT.
    const half = filmModel60.bakeFilmCubeText({ ...s, enabled: false, amount: 0 }, { size: 2 });
    const corner = half.trim().split('\n').slice(-1)[0].split(' ').map(Number);
    assert.ok(corner.every((v) => Math.abs(v - 1) < 1e-6), 'dosage 0 : identité');
    // Panneau et câblage.
    const html = filmUi60.renderFilmPanelHtml({ settings: { film: s }, open: true, switchOn: true, slider: () => '', fr: true });
    assert.ok(html.includes('id="film-export-cube-btn"'), 'bouton Exporter en .cube');
    const main = read('src/main.js');
    assert.ok(main.includes('exportCube: (film, btn) => runWithConfirm(btn, async () => {') && main.includes("bakeFilmCubeText(film, { size: 33, title })") && main.includes("saveTextFile(`${fileBase}.cube`, text, 'LUT 3D .cube', ['cube'])"), 'export branché dans Develop');

    passed++;
    console.log('  ✓ 60. Moniteurs de Develop sur l’image filmée (fausses couleurs IRE, écrêtage) et export du look film en .cube (33³, relu à l’identique)');
})();

// 61. Kaona Kit 1.1.0, menus de verre dans Paramètres, mises à jour sans
// « Réinstaller », mode web (pas de .xmp au clic d'un look, marge de la barre), barre de Develop en SVG,
// photo DSC09104_Foret retirée, studio Animate compilé dans les builds de release.
const sampleCatalog61 = await import('../src/hosts/sample-catalog.js');

await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    // Kit 1.3.0 a remplacé 1.2.0 : `select` (1.1.0) y est toujours, même signature.
    assert.ok(!fs.existsSync(path.join(rootDir, 'vendor/kaona-kit/1.0.0')), 'Kit 1.0.0 retiré');
    assert.ok(read('vendor/kaona-kit/1.3.0/kaona-motion.js').includes('select: { create: selectCreate, enhance: selectEnhance }'));
    assert.ok(read('index.html').includes('/vendor/kaona-kit/1.3.0/kaona-motion.css'));
    const bridge = read('src/services/kaona-kit-bridge.js');
    assert.ok(bridge.includes("import '../../vendor/kaona-kit/1.3.0/kaona-motion.js';") && bridge.includes('export function enhanceGlassSelects('));

    // Paramètres : menus de verre (langue, apparence, thème, fond, échelle, stylet), espacement, teinte par thème.
    const modals = read('src/ui/modals.js');
    assert.ok(modals.includes("enhanceGlassSelects(modal, '#settings-language-select, #settings-appearance-select, #settings-theme-select, #settings-matte-select, #settings-ui-scale-select, #settings-pressure-curve-select');"));
    assert.ok(modals.includes('class="k-settings-appearance" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-top:8px;padding-top:16px;'));
    const kitCss = read('src/styles/kaona-kit-frame.css');
    for (const th of ['aura', 'gold', 'obsidian', 'violet', 'oled', 'neutral']) assert.ok(kitCss.includes(`html[data-theme="${th}"] .kselect`), `verre teinté : ${th}`);

    // Mises à jour : jamais « Réinstaller » quand on est à jour, 4 puces au plus, pas de coche texte.
    assert.ok(!/R[ée]installer en (1|un) clic/i.test(modals), 'plus de « Réinstaller en 1 clic »');
    assert.ok(modals.includes('${updateStatus.downloadUrl && !updateStatus.upToDate ? `'));
    assert.ok(modals.includes('KAONA_DARKROOM_VERSION_INFO.highlights.slice(0, 4)'));
    assert.ok(modals.includes('`À jour · v${KAONA_DARKROOM_VERSION_INFO.version}`'));

    // Mode web : appliquer un look ne télécharge plus de .xmp ; l'export explicite reste possible.
    const web = read('src/hosts/host-web.js');
    assert.ok(/async writeXmpSidecar\(\) \{\s*return null;\s*\}/.test(web), 'web : writeXmpSidecar ne télécharge rien');
    const main = read('src/main.js');
    assert.ok(main.includes('if (outPath) {\n                showToast(`Sidecar .xmp enregistré sur le disque : ${outPath}`);'), 'repli vers l’export explicite');
    // Mode web : pas de boutons de fenêtre, marge à droite de la barre du haut.
    assert.ok(main.includes("document.documentElement.dataset.host = state.platform?.kind || 'web';"));
    const css = read('src/styles/darkroom.css');
    assert.ok(css.includes('html[data-host="web"] .k-winbtns { display: none; }') && css.includes('html[data-host="web"] .topbar { padding-right: 14px; }'));

    // Barre du bas de Develop : SVG, boutons agrandis, plus de pictogrammes texte.
    const lrc = read('src/ui/lrc-components.js');
    for (const k of ["${iconSvg('info', { size: 14 })} Infos (I)", "${iconSvg('flag', { size: 15 })}", "${iconSvg('undo', { size: 15 })}", "${iconSvg('redo', { size: 15 })}"]) assert.ok(lrc.includes(k), k);
    for (const bad of ['⚡ Auto-Advance', '⚡ Fusion HDR', '⚡ Match Total', '>⚑</button>', '>⚐</button>', '>↺</button>', '>↻</button>', 'ℹ Infos']) assert.ok(!lrc.includes(bad), `retiré : ${bad}`);
    assert.ok(css.includes('.lrc-bottom-toolbar .lrc-icon-btn {\n  height: 26px;'));
    assert.ok(css.includes('.lrc-bottom-toolbar {\n  height: auto !important;\n  min-height: 34px;\n  flex-wrap: wrap;'), 'fenêtre étroite : la barre passe à la ligne');
    assert.ok(css.includes('.lrc-bottom-toolbar .lrc-flag-btn {\n  width: 28px;\n  min-width: 28px;'), 'drapeaux non écrasés');
    // Plus d'éclair ni de coche en texte simple là où aucun SVG ne les remplace.
    for (const bad of ['<span class="tree-item-label">⚡', '✓ Profil détecté', '<span class="assistants-icon">⚡</span>']) assert.ok(!main.includes(bad), `retiré : ${bad}`);
    assert.ok(!read('src/studio/layer-studio.js').includes("name: '⚡ [Action]"));

    // DSC09104_Foret : plus dans les photos de démo, retirée au démarrage des catalogues existants.
    const samples = sampleCatalog61.generateSampleCatalogPhotos();
    assert.ok(!samples.some((p) => /DSC09104|Foret/i.test(p.fileName) || p.id === sampleCatalog61.REMOVED_SAMPLE_PHOTO_ID), 'Foret retirée');
    assert.equal(samples.length, 5);
    assert.ok(!/forest/i.test(read('src/hosts/sample-catalog.js')));
    assert.ok(main.includes('await state.db.photos.remove(REMOVED_SAMPLE_PHOTO_ID);'));

    // Builds de release : `npm run build` compile aussi le studio Animate (dist/create).
    assert.equal(JSON.parse(read('src-tauri/tauri.release.conf.json')).build.beforeBuildCommand, 'npm run build');
    assert.ok(JSON.parse(read('package.json')).scripts.build.startsWith('npm run build:create && '));

    passed++;
    console.log('  ✓ 61. Kit 1.1.0, menus de verre teintés par thème dans Paramètres, mises à jour sans « Réinstaller », mode web (pas de .xmp, marge, sans boutons de fenêtre), barre Develop en SVG, Foret retirée, Animate dans les builds de release');
})();

// 62. Kaona Kit 1.2.0 (vague 2 des animations) dans Kaona Frame. Le kit copié tel quel,
// les briques branchées par le pont, le garde-fou WebGL2, les quatre garde-fous, ni coche ni éclair.
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    // Le kit est maintenant 1.3.0 (suite 66) : les briques de 1.2.0 y sont toutes, mêmes signatures.
    assert.ok(!fs.existsSync(path.join(rootDir, 'vendor/kaona-kit/1.1.0')), 'Kit 1.1.0 retiré');
    const kit = read('vendor/kaona-kit/1.3.0/kaona-motion.js');
    assert.ok(!/requestAnimationFrame\(|setInterval\(/.test(kit), 'kit : aucune boucle (le commentaire d’en-tête le dit, le code n’en appelle aucune)');

    const bridge = read('src/services/kaona-kit-bridge.js');
    for (const brick of ['motion.pill(', 'motion.swap(', 'motion.confirm(', 'motion.hud.show(', 'motion.dissolve(', 'motion.flip(', 'motion.undoBar(',
        'motion.like(', 'motion.flyTo(', 'motion.cascade(', 'motion.highlight(', 'motion.toggle.enhance(', 'motion.themeRipple(']) {
        assert.ok(bridge.includes(brick), `pont : ${brick}`);
    }
    // Plus de copies maison des briques du kit (pastille, reflet, HUD, barre « Annuler »).
    for (const gone of ['k-frame-tab-glide', 'k-export-spinner', 'k-glass-hud', 'k-undo-banner', 'pill.animate(', 'fill.animate(']) {
        assert.ok(!bridge.includes(gone), `pont : plus de ${gone}`);
    }
    const kitCss = read('src/styles/kaona-kit-frame.css');
    assert.ok(!/k-frame-tab-glide|k-export-running|k-glass-hud|k-undo-banner/.test(kitCss));
    assert.ok(kitCss.includes('--kaona-like: var(--kaona-accent);'), 'le cœur à l’accent de Frame');
    assert.ok(!/animation:[^;]*infinite/.test(kitCss.replace(/\.k-drop-overlay__arrow \{[^}]*\}/g, '')), 'Frame : aucune animation infinie hors du dépôt de fichiers');

    // Garde-fou WebGL2 : les gestes qui passent au-dessus du canvas s'arrêtent pendant qu'on peint,
    // qu'on tire un curseur ou que la timeline lit.
    assert.ok(/function canAnimate\(\) \{\s*return HAS_DOM && !isReducedMotion\(\) && !isCanvasBusy\(\);/.test(bridge));
    assert.ok(/export function showGlassHud\([^)]*\) \{\s*const motion = getMotion\(\);\s*if \(!HAS_DOM \|\| isCanvasBusy\(\)/.test(bridge));
    const motionWs = read('src/frame/motion/motion-workspace.js');
    assert.ok(/playing = true;\s*\/\/[^\n]*\n\s*setAnimatePlaying\(true\);/.test(motionWs), 'Animate : lecture = garde-fou actif');
    assert.ok(/function stop\(\) \{\s*playing = false;\s*setAnimatePlaying\(false\);/.test(motionWs));
    assert.ok(motionWs.includes('setExportButtonProgress(exportBtnEl, total > 0 ? done / total : 0);'), 'rendu vidéo : confirm + progression');
    const main = read('src/main.js');
    assert.ok(main.includes('if (!draggingWithPointer) showGlassHud('), 'HUD : au clavier seulement, jamais pendant qu’on tire un curseur');
    assert.ok(/captureTabPills\(\);\s*root\.innerHTML = `/.test(main) && /localizeDomTree\(root, getCurrentLanguage\(\)\);\s*finishShellRender\(root\);\s*syncTabPills\(\);/.test(main));
    for (const k of ["setFlagWithFeedback(btn)", "runWithConfirm(e.currentTarget, handleExportBakedCubeLut", "exportCube: (film, btn) => runWithConfirm(btn,",
        "importWithFlight('files', 'lib-import-files-btn')", "revealSearchResults(grid, state.searchQuery", "dissolveAndRemove(cards, resolve, { mode: 'sink' })",
        "message: t('photos.removed', { n: undoSnapshot.photos.length })", "document.documentElement.classList.toggle('kaona-calm', state.reduceMotion);"]) {
        assert.ok(main.includes(k), `main.js : ${k}`);
    }
    const modals = read('src/ui/modals.js');
    assert.ok(modals.includes("enhanceToggles(modal, '#settings-living-cover-chk, #settings-reduce-motion-chk,"));
    assert.ok(modals.includes('rippleTheme(e.target.nextElementSibling'));
    assert.ok(read('src/frame/sample/sample-workspace.js').includes("flyToTarget(result && !result.hidden ? result : host.querySelector('#sample-add-btn'), document.getElementById('switch-facet-darkroom-btn'));"));

    // 15 langues pour les nouveaux textes.
    const i18nSrc = read('src/services/i18n.js');
    for (const key of ['hud.brushSize', 'hud.opacity', 'photos.removed', 'settings.reduceMotion']) {
        const m = new RegExp(`'${key.replace('.', '\\.')}': \\{([\\s\\S]*?)\\n    \\},`).exec(i18nSrc);
        assert.ok(m, `i18n : ${key}`);
        for (const lang of ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv', 'ja', 'ko', 'zh']) {
            assert.ok(new RegExp(`\\b${lang}: '`).test(m[1]), `i18n ${key} : ${lang}`);
        }
    }

    // Ni coche U+2713 ni éclair dans ce que ce lot a écrit.
    for (const rel of ['src/services/kaona-kit-bridge.js', 'src/styles/kaona-kit-frame.css']) {
        assert.ok(!/[\u2713\u2714\u2705\u26A1]/.test(read(rel)), `${rel} : ni coche ni éclair`);
    }

    passed++;
    console.log('  ✓ 62. Kaona Kit 1.2.0 (pill, confirm, hud, dissolve + flip + undoBar, like, toggle, themeRipple, cascade + highlight, flyTo), garde-fou WebGL2, Réduire les animations, 15 langues');
})();

// 63. Frame ne lit jamais les sessions des autres applis Kaona (kaona-session.json, bases SQLite)
await (async () => {
    const os = await import('node:os');
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const rust = read('src-tauri/src/files.rs') + read('src-tauri/src/lib.rs') + read('src-tauri/build.rs');
    assert.ok(!/detect_local_kaona_session|extract_session_from_sqlite_bytes|kaona:session/.test(rust), 'Rust : plus de lecture des sessions voisines');
    assert.ok(!read('src-tauri/capabilities/main.json').includes('detect-local-kaona-session'), 'capability retirée');
    assert.ok(!fs.existsSync(path.join(rootDir, 'src-tauri/permissions/autogenerated/detect_local_kaona_session.toml')), 'permission générée retirée');
    for (const rel of ['src/hosts/host-tauri.js', 'src/hosts/host-web.js', 'src/main.js', 'src/ui/modals.js']) {
        assert.ok(!/detectLocalKaonaSession|localPcKaonaSession|localPcSession|detect_local_kaona_session/.test(read(rel)), `${rel} : plus de session voisine`);
    }

    // Comportement : un profil vierge à côté d'une appli connectée reste déconnecté, sans requête.
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-sibling-'));
    let fetches = 0;
    const countingFetch = async () => { fetches++; throw new Error('offline'); };
    try {
        const appData = path.join(tmpRoot, 'Roaming');
        fs.mkdirSync(path.join(appData, 'Kaona Create'), { recursive: true });
        fs.mkdirSync(path.join(appData, 'Kaona Frame'), { recursive: true });
        fs.writeFileSync(path.join(appData, 'Kaona Create', 'kaona-session.json'), JSON.stringify({ token: 'tok_sibling_app_0123456789', user: { id: 'u1' } }));
        const mem = new Map();
        const freshDb = { settings: { async get(k, d = null) { return mem.has(k) ? mem.get(k) : d; }, async set(k, v) { mem.set(k, v); } } };
        const client = createKaonaClient({ db: freshDb, baseUrl: defaultKaonaApiUrl(), fetchImpl: countingFetch });
        await client.load();
        assert.equal(client.isSignedIn(), false, 'la session d’une autre appli n’est jamais reprise');
        assert.equal(fetches, 0, 'aucune requête Kaona ID au lancement d’un profil vierge');
        assert.equal(mem.has('kaona:session'), false, 'aucun jeton copié dans le profil de Frame');
        assert.ok(!fs.existsSync(path.join(appData, 'Kaona Frame', 'kaona-session.json')), 'aucun fichier de session écrit');
    } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
    passed++;
    console.log('  ✓ 63. Sans jetons tiers : Frame ne lit plus les sessions des autres applis Kaona, profil vierge = déconnecté, 0 requête');
})();

// 64. Vérification de mise à jour en un seul endroit ; installeur sans fenêtre de langue
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const main = read('src/main.js');
    // Vérification de mise à jour : une seule adresse (services/update-check.js), appelée par le bouton des
    // Paramètres, ou en arrière-plan (icône « Mise à jour disponible »).
    const modals = read('src/ui/modals.js');
    const updSrc = read('src/services/update-check.js');
    assert.equal((updSrc.match(/\/v1\/updates\/darkroom\/check/g) || []).length, 1, 'un seul appel de vérification');
    assert.ok(!modals.includes('/v1/updates/darkroom/check') && !main.includes('/v1/updates/darkroom/check'), 'adresse dans le service seulement');
    const at = modals.indexOf('await fetchFrameUpdate(');
    assert.ok(at > 0 && modals.lastIndexOf("#settings-check-update-btn')?.addEventListener('click'", at) > modals.lastIndexOf('function ', at), 'Paramètres : la vérification est dans le clic du bouton');
    assert.equal((main.match(/await fetchFrameUpdate\(/g) || []).length, 1, 'une vérification de fond');
    assert.ok(!/checkForUpdate|check_for_update/.test(read('src-tauri/src/lib.rs')), 'aucune vérification côté Rust');

    // Installeur : pas de fenêtre de langue, donc pas de LangDLL.dll.
    const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
    assert.equal(conf.bundle.windows.nsis.displayLanguageSelector, false, 'displayLanguageSelector: false');
    assert.ok(!/LANGDLL_DISPLAY/.test(read('src-tauri/nsis/hooks.nsh')), 'hooks.nsh n’affiche pas la fenêtre de langue');
    // Animate : un menu de la barre (Projet, Dossier, Affichage, Diffusion, Versions) se ferme au clic dehors et avec Échap ;
    // les fenêtres et bulles se ferment avec Échap.
    const studio = read('create/src/components/emptyheaded/Studio.js');
    assert.ok(studio.includes("document.addEventListener('pointerdown', onPointerDown, true)") && studio.includes("e.target?.closest?.('.menu-zone')"), 'menu : fermeture au clic en dehors');
    assert.equal((studio.match(/menu-zone absolute left-3 top-16 z-20/g) || []).length, 5, 'les 5 panneaux du menu sont dans la zone');
    assert.ok(/\$\{panelCls\} menu-zone \$\{typeof window/.test(studio), 'la barre du haut est dans la zone (ses boutons ne referment pas puis rouvrent)');
    assert.ok(studio.includes('layers[layers.length - 1][1](false)'), 'Échap ferme la dernière fenêtre ouverte');
    passed++;
    console.log('  ✓ 64. Vérification de mise à jour en un seul endroit ; installeur sans fenêtre de langue ; menus Animate fermables');
})();

// 65. Code d'appairage : on ne tape que les 8 caractères, le tiret se pose seul
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const pc = await import('../src/services/pairing-code.js');
    assert.equal(pc.formatPairingCode('abcd1234'), 'ABCD-1234', 'minuscules → majuscules, tiret seul');
    assert.equal(pc.formatPairingCode('ABCD-1234'), 'ABCD-1234', 'code déjà formaté : inchangé');
    assert.equal(pc.formatPairingCode('abcd 12-34'), 'ABCD-1234', 'espaces et tirets ignorés');
    assert.equal(pc.formatPairingCode('abc'), 'ABC', 'pas de tiret avant le 4e caractère');
    assert.equal(pc.formatPairingCode('abcd'), 'ABCD-', 'tiret dès le 4e caractère');
    assert.equal(pc.formatPairingCode('ABCD12345678'), 'ABCD-1234', '8 caractères au plus');
    assert.equal(pc.formatPairingCode(null), '', 'valeur vide');
    assert.equal(pc.formatPairingCode('é!?'), '', 'caractères hors A-Z0-9 ignorés');
    assert.equal(pc.pairingCaret(3, 'ABC'), 3);
    assert.equal(pc.pairingCaret(4, 'ABCD-'), 5, 'curseur après le tiret');
    assert.equal(pc.pairingCaret(8, 'ABCD-1234'), 9);
    assert.deepEqual(pc.backspaceOverDash('ABCD-', 5, 5), { value: 'ABC', keep: 3 }, 'Retour arrière après le tiret : le caractère d’avant part aussi');
    assert.deepEqual(pc.backspaceOverDash('ABCD-12', 5, 5), { value: 'ABC12', keep: 3 }, 'idem au milieu du code');
    assert.equal(pc.backspaceOverDash('ABCD-12', 7, 7), null, 'ailleurs : comportement normal');
    assert.equal(pc.backspaceOverDash('ABCD-12', 5, 7), null, 'avec une sélection : comportement normal');
    const modals = read('src/ui/modals.js');
    assert.ok(modals.includes("bindPairingInput(modal.querySelector('#kaona-approve-code-input'))") && modals.includes('formatPairingCode(modal.querySelector'), 'fenêtre Kaona ID : champ branché et valeur formatée');
    assert.ok(/id="kaona-approve-code-input"[^>]*placeholder="ABCD-EFGH" maxlength="9" autocapitalize="characters" autocomplete="one-time-code" inputmode="text" spellcheck="false"/.test(modals), 'fenêtre Kaona ID : placeholder ABCD-EFGH et attributs du clavier mobile');
    assert.ok(!modals.includes('KAON2026'), 'plus d’exemple avec O et 0');
    const settings = read('create/src/components/emptyheaded/SettingsModal.js');
    assert.ok(settings.includes('onChange={onApproveCodeChange}') && settings.includes('onKeyDown={onApproveCodeKeyDown}') && settings.includes('maxLength={9}') && settings.includes('autoComplete="one-time-code"') && settings.includes('autoCapitalize="characters"'), 'Create : champ contrôlé formaté, Retour arrière sur le tiret, clavier mobile');
    assert.equal(read('create/src/components/emptyheaded/pairingCode.js'), read('src/services/pairing-code.js'), 'les deux copies du formateur sont identiques');
    passed++;
    console.log('  ✓ 65. Codes d’appairage à 8 caractères : tiret seul, majuscules, collage, Retour arrière, clavier mobile');
})();

// 66. Kaona Kit 1.3.0, les sons réglables type par type (comme Kaona Flow), et les transitions
// propres à Frame qui s'arrêtent dans les quatre modes de garde-fou.
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const unix = (txt) => txt.split('\r\n').join('\n');
    const files = ['kaona-sons.js', 'kaona-motion.js', 'kaona-motion.css', 'kaona-sons-reglages.js'];
    for (const f of files) {
        assert.ok(fs.existsSync(path.join(rootDir, 'vendor/kaona-kit/1.3.0', f)), `Kit 1.3.0 : ${f}`);
        // Copié sans modification : comparé à la source du kit si KAONA_KIT_SOURCE désigne son dossier.
        let ref = null;
        try {
            if (process.env.KAONA_KIT_SOURCE) ref = fs.readFileSync(path.join(process.env.KAONA_KIT_SOURCE, f), 'utf8');
        } catch { /* source absente (CI) : seule la présence est vérifiée */ }
        if (ref) assert.equal(unix(read(`vendor/kaona-kit/1.3.0/${f}`)), unix(ref), `Kit 1.3.0 non modifié : ${f}`);
    }
    assert.ok(!fs.existsSync(path.join(rootDir, 'vendor/kaona-kit/1.2.0')), 'Kit 1.2.0 retiré');
    assert.ok(read('vendor/kaona-kit/1.3.0/kaona-motion.js').includes("const VERSION = '1.3.0'"), 'KaonaMotion.version 1.3.0');
    assert.ok(read('vendor/kaona-kit/1.3.0/kaona-sons.js').includes("const VERSION = '1.1.0'"), 'KaonaSons.version 1.1.0');
    const bridge = read('src/services/kaona-kit-bridge.js');
    const order = ['kaona-sons.js', 'kaona-motion.js', 'kaona-sons-reglages.js'].map((f) => bridge.indexOf(`import '../../vendor/kaona-kit/1.3.0/${f}';`));
    assert.ok(order.every((i) => i >= 0) && order[0] < order[1] && order[1] < order[2], 'ordre de chargement : sons, motion, réglages');
    assert.ok(!/kaona-kit\/1\.2\.0/.test(bridge + read('index.html')), 'plus aucun chemin 1.2.0');

    // Aucun filtre maison sur jouer() : le kit filtre lui-même. Tous les sons passent par KaonaSons.jouer.
    assert.ok(!/__groupFilter|sons\.jouer\s*=/.test(bridge), 'pas de filtre maison');
    assert.ok(bridge.includes("playSound('hover')") && bridge.includes("if (e.pointerType !== 'mouse') return;"), 'le survol : à la souris, sur les menus et listes, par KaonaSons.jouer');

    // Préférences : le bloc du kit, « Interface sounds » puis un interrupteur par type ; sans « Hover » sans souris.
    assert.ok(/export const SOUND_GROUP_IDS = Object\.freeze\(\['hover', 'click', 'toggles', 'notify', 'feedback', 'windows'\]\);/.test(bridge));
    assert.ok(bridge.includes("groupes: hover ? SOUND_GROUP_IDS.slice() : SOUND_GROUP_IDS.filter((id) => id !== 'hover'),"), 'pas de ligne Hover sans pointeur fin');
    assert.ok(bridge.includes("window.matchMedia('(hover: hover) and (pointer: fine)')"));
    const modals = read('src/ui/modals.js');
    assert.ok(modals.includes('<div id="settings-sounds-host"') && modals.includes("soundSettingsBlock = mountSoundSettings(modal.querySelector('#settings-sounds-host')"), 'bloc monté dans les préférences');
    assert.ok(!/settings-sounds-chk|soundsEnabled/.test(modals), 'plus de case unique ni de brouillon qui écraserait le réglage du kit');

    // Les textes : clés de Flow, 15 langues.
    const i18n = await import('../src/services/i18n.js');
    const keys = ['settings.sounds.title', 'settings.sounds.desc', 'settings.sounds.types', ...['hover', 'click', 'toggles', 'notify', 'feedback', 'windows'].map((g) => `settings.sounds.group.${g}`)];
    const en = { 'settings.sounds.title': 'Interface sounds', 'settings.sounds.group.hover': 'Hover (mouse over)', 'settings.sounds.group.windows': 'Windows, drops, capture' };
    for (const k of keys) {
        for (const lang of ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv', 'ja', 'ko', 'zh']) {
            const v = i18n.t(k, {}, lang);
            assert.ok(v && v !== k, `i18n ${k} : ${lang}`);
            assert.ok(!/\btake\b/i.test(v) && !/[\u2713\u2714\u2705]/.test(v), `${k} ${lang} : ni mot banni ni coche`);
        }
    }
    for (const [k, v] of Object.entries(en)) assert.equal(i18n.t(k, {}, 'en'), v);

    // Les transitions propres à Frame s'arrêtent dans les quatre modes.
    const css = read('src/styles/kaona-kit-frame.css');
    assert.ok(/@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{ transition: none !important; animation: none !important; \}/.test(css));
    for (const sel of ['html.kaona-calm *', 'html.kaona-lite *', 'html[data-perf="low"] *']) assert.ok(css.includes(sel), sel);

    // Les gestes restants de la carte (Kaona Frame), côté Frame : calque ajouté (cascade) et Annuler qui fait
    // clignoter ce qui a changé dans Edit, preset qui file vers sa ligne, chiffre remis à zéro qui sursaute.
    for (const fn of ['export function revealNewLayerRows()', 'export function flashChangedLayerRows(before, after)', 'export function layerSignatures(layers)', 'export function bumpResetValue(key)']) {
        assert.ok(bridge.includes(fn), `pont : ${fn}`);
    }
    assert.ok(/if \(fresh\.length === rows\.length\) return 0;/.test(bridge), 'un autre document ouvert : rien n’« arrive »');
    const studioSrc = read('src/studio/layer-studio.js');
    assert.ok(/\}\) \{\n    \/\/ Kit 1\.3\.0 cascade \(s7·e3\)[^\n]*\n    revealNewLayerRows\(\);/.test(studioSrc), 'Edit : cascade à chaque rendu de la liste');
    assert.equal((studioSrc.match(/if \(lbl\) flashChangedLayerRows\(before, layerSignatures\(studio\.layers\)\);/g) || []).length, 2, 'Annuler et Rétablir : flash');
    const mainSrc = read('src/main.js');
    assert.ok(mainSrc.includes("flyToTarget(presetBtn, presetRow, { sound: false })"), 'preset : flyTo sans second son');
    assert.equal((mainSrc.match(/bumpResetValue\(key\)/g) || []).length, 2, 'double-clic : curseur et libellé');

    // Côté studio Animate (iframe) : la même copie du kit, les garde-fous de Frame recopiés, l'export en
    // confirm, la cascade des calques et des pistes, la coupe qui clignote, ses transitions coupées aussi.
    const kitAnimate = read('create/src/components/emptyheaded/kaonaKit.js');
    for (const f of ['kaona-sons.js', 'kaona-motion.js', 'kaona-motion.css']) assert.ok(kitAnimate.includes(`import '../../../../vendor/kaona-kit/1.3.0/${f}';`), `studio : ${f}`);
    assert.ok(!fs.existsSync(path.join(rootDir, 'create/vendor')) && !fs.existsSync(path.join(rootDir, 'create/public/vendor')), 'studio : pas de seconde copie du kit');
    // Garde-fous recopiés de Frame : observés côté Frame, posés dans le studio par le pont.
    const wsGuards = read('src/frame/create/create-workspace.js');
    const embedGuards = read('create/public/frame-embed.js');
    assert.ok(kitAnimate.includes("const GUARD_CLASSES = ['kaona-calm', 'kaona-lite'];") && wsGuards.includes("attributeFilter: ['class', 'data-perf', 'lang']")
        && embedGuards.includes("html.classList.toggle('kaona-calm', g.calm === true)") && embedGuards.includes("html.setAttribute('data-perf', 'low')"), 'studio : garde-fous recopiés de Frame');
    assert.ok(kitAnimate.includes("if (e.pointerType !== 'mouse' || isPlaying()) return;") && kitAnimate.includes("playSound('hover')"), 'studio : survol à la souris, par le kit');
    assert.ok(/if \(!HAS_DOM \|\| playing \|\| document\.hidden\) return true;/.test(kitAnimate), 'studio : rien pendant la lecture');
    const animate = read('create/src/components/emptyheaded/Studio.js');
    for (const k of ['const kitExport = startExportConfirm(exportBtnRef.current);', 'kitExport?.progress(p?.done || 0, p?.total || 0);', 'kitExport?.done();',
        "if (err?.name === 'AbortError') kitExport?.cancel();", 'ref={exportBtnRef}', 'data-kaona-key={layer.id}', 'revealNewRows(layerListRef.current, { playing: playingRef.current });',
        'const stopGuards = mirrorParentGuards();']) {
        assert.ok(animate.includes(k), `studio : ${k}`);
    }
    const tl = read('create/src/components/emptyheaded/TimelineDrawer.js');
    assert.equal((tl.match(/data-tl-item=\{(seg|clip)\.id\}/g) || []).length, 3, 'timeline : segments, effets et clips audio repérés');
    assert.equal((tl.match(/data-tl-track data-kaona-key=/g) || []).length, 2, 'timeline : pistes vidéo et audio');
    assert.ok(tl.includes("if (flashCutHalves(pending.ids, { playing }) !== -1) pendingCutRef.current = null;"), 'coupe : attend le rendu qui la montre');
    const createCss = read('create/src/index.css');
    for (const sel of ['html.kaona-calm *', 'html.kaona-lite *', 'html[data-perf="low"] *', '@media (prefers-reduced-motion: reduce)']) assert.ok(createCss.includes(sel), `studio : ${sel}`);
    for (const rel of ['create/src/components/emptyheaded/kaonaKit.js', 'src/services/kaona-kit-bridge.js']) {
        assert.ok(!/[\u2713\u2714\u2705\u26A1]/.test(read(rel)), `${rel} : ni coche ni éclair`);
    }

    passed++;
    console.log('  ✓ 66. Kit 1.3.0 tel quel, « Interface sounds » et un interrupteur par type (15 langues, sans Hover sans souris), transitions de Frame et du studio coupées dans les 4 modes, gestes restants (export d’Animate en confirm, timeline, calques, Annuler, preset, remise à zéro)');
})();

// 67. Audit de sécurité du 2 décembre 2026 : la clé Immich ne va plus dans
// allowed-roots.json et sort des anciennes URL du catalogue ; les chemins UNC ne sont jamais touchés ;
// l'import .lrcat n'exécute plus le SQL du fichier ; l'installeur a retrouvé sa clé de désinstallation.
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const { stripImmichApiKey, migrateImmichApiKeyUrls, createSqlDb } = await import('../src/db/sql-db.js');

    // Le paramètre apiKey disparaît, le reste de l'URL est intact.
    const base = 'https://immich.invalid/api/assets/abc-123';
    const cases = [
        [`${base}/original?apiKey=CLE`, `${base}/original`],
        [`${base}/thumbnail?size=preview&apiKey=CLE`, `${base}/thumbnail?size=preview`],
        [`${base}/thumbnail?apiKey=CLE&size=thumbnail`, `${base}/thumbnail?size=thumbnail`],
        [`${base}/thumbnail?size=preview&APIKEY=CLE#x`, `${base}/thumbnail?size=preview#x`],
        [`${base}/thumbnail?size=preview&api%4Bey=CLE`, `${base}/thumbnail?size=preview`],
        [`${base}/original`, `${base}/original`],
        ['C:\\Photos\\apikey.dng', 'C:\\Photos\\apikey.dng'],
        [null, null],
    ];
    for (const [input, expected] of cases) assert.equal(stripImmichApiKey(input), expected, String(input));

    // Migration au démarrage : seules les lignes immich-* sont réécrites, et une seule fois.
    const rows = [
        { id: 'immich-1', file_path: `${base}/original?apiKey=CLE`, preview_path: `${base}/thumbnail?size=preview&apiKey=CLE`, thumb_path: null },
        { id: 'immich-1-vc-17', file_path: `${base}/original?apiKey=CLE`, preview_path: null, thumb_path: `${base}/thumbnail?size=thumbnail&apiKey=CLE` },
        { id: 'immich-2', file_path: `${base}/original`, preview_path: null, thumb_path: null },
    ];
    const updates = [];
    const selects = [];
    const conn = {
        async select(sql) {
            selects.push(sql);
            return rows.filter((r) => /apikey/i.test([r.file_path, r.preview_path, r.thumb_path].join(' ')));
        },
        async execute(sql, params) {
            updates.push({ sql, params });
            const row = rows.find((r) => r.id === params[0]);
            [row.file_path, row.preview_path, row.thumb_path] = params.slice(1);
        },
    };
    assert.equal(await migrateImmichApiKeyUrls(conn), 2);
    assert.ok(/where id like 'immich-%'/.test(selects[0]), 'migration bornée aux photos Immich');
    assert.ok(updates.every((u) => /^update photos set file_path = \$2, preview_path = \$3, thumb_path = \$4 where id = \$1$/.test(u.sql)));
    assert.ok(!JSON.stringify(rows).toLowerCase().includes('apikey'), JSON.stringify(rows));
    assert.equal(rows[0].file_path, `${base}/original`);
    assert.equal(rows[1].thumb_path, `${base}/thumbnail?size=thumbnail`);
    assert.equal(await migrateImmichApiKeyUrls(conn), 0, 'migration idempotente');

    // Une migration en échec n'empêche pas d'ouvrir le catalogue.
    const warnings = [];
    const broken = createSqlDb({ select: async () => { throw new Error('table photos absente'); }, execute: async () => {} }, { secrets: {} });
    await broken.runStartupMigrations({ warn: (m) => warnings.push(m) });
    assert.equal(warnings.length, 1);
    const hostTauri = read('src/hosts/host-tauri.js');
    assert.ok(/const db = createSqlDb\([\s\S]*?\);\n\s*await db\.runStartupMigrations\(\);\n\s*return db;/.test(hostTauri), 'migration lancée à l’ouverture du catalogue');

    // Commande d'effacement déclarée partout, appelée quand l'adresse est vidée.
    assert.ok(read('src-tauri/build.rs').includes('"clear_immich_credentials",'), 'build.rs');
    assert.ok(read('src-tauri/capabilities/main.json').includes('"allow-clear-immich-credentials"'), 'capability');
    assert.ok(read('src-tauri/src/lib.rs').includes('roots::clear_immich_credentials,'), 'generate_handler');
    assert.ok(hostTauri.includes("await rawInvoke('clear_immich_credentials');"), 'host-tauri');
    const mainSrc = read('src/main.js');
    assert.ok(/\} else \{\n\s*\/\/ Adresse vidée[^\n]*\n\s*await state\.platform\?\.clearImmichCredentials\?\.\(\);/.test(mainSrc), 'enregistrement : adresse vidée');
    assert.ok(/if \(!state\.immichConfig\.immichUrl\) \{\n[^\n]*\n\s*await state\.platform\?\.clearImmichCredentials\?\.\(\);/.test(mainSrc), 'synchronisation sans adresse');
    // Import .lrcat : dossiers racines locaux hors des racines → confirmation native (3 au plus, jamais UNC), puis relecture.
    assert.ok(mainSrc.includes(".filter((e) => !e.existsOnDisk && e.rootFolder && !/^[\\\\/]{2}/.test(e.rootFolder))") && mainSrc.includes('.map((e) => e.rootFolder))].slice(0, 3);'), 'lrcat : dossiers racines à confirmer');
    assert.ok(/if \(await state\.platform\.ensurePathAccess\(root, false\)\) granted\+\+;[\s\S]{0,80}if \(granted\) \{\n\s*res = await state\.platform\.importLrcatCatalog\(lrcatPath\);/.test(mainSrc), 'lrcat : relecture après accord');
    const roots = read('src-tauri/src/roots.rs');
    assert.ok(/#\[serde\(default, rename = "api_key", skip_serializing\)\]\n\s*legacy_api_key: Option<String>,/.test(roots), 'clé jamais sérialisée');
    assert.ok(roots.includes('crate::secret_store::read("immich-api-key")'), 'clé relue dans le trousseau');

    // Contrôles en place côté Rust (le comportement est testé par cargo test).
    assert.ok(roots.includes('return Err("chemin réseau (UNC) refusé".into());'), 'resolve refuse l’UNC');
    const lrcat = read('src-tauri/src/cr3_lrcat.rs');
    for (const k of ['.pragma("trusted_schema", "OFF")', 'libsqlite3_sys::SQLITE_LIMIT_LENGTH', 'handle.set_progress_handler(', 'pragma_table_xinfo(?1)', "pragma_table_list('{name}')", 'root_folder: root_path.clone(),',
        'pub async fn import_lrcat_catalog(', 'tauri::async_runtime::spawn_blocking(', 'let exists_on_disk = may_touch(&full_path) && full_path.is_file();']) {
        assert.ok(lrcat.includes(k), `lrcat : ${k}`);
    }
    const sensor = read('src-tauri/src/raw_sensor.rs');
    assert.ok(sensor.includes('.filter(|p| is_allowed(p) && !exists(Path::new(p)))'), 'relink : racines avant le disque');

    // Hors sécurité : l'espace manquant faisait de KF_UNINST_ROOT une constante vide.
    const hooks = read('src-tauri/nsis/hooks.nsh');
    assert.ok(hooks.includes('!define KF_UNINST_ROOT "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall"'), 'hooks.nsh');
    assert.ok(!/!define \w+"/.test(hooks), 'hooks.nsh : aucun !define collé à sa valeur');

    passed++;
    console.log('  ✓ 67. clé Immich hors de allowed-roots.json et des anciennes URL du catalogue, commande d’effacement, UNC refusés, .lrcat durci, KF_UNINST_ROOT');
})();

// 68. Rattrapage du 03/12 : cadre du studio Animate en bac à sable, sans clipboard-read,
// (plus de `.sig` v1 : `--no-legacy`), skip CUDA de la release Ubuntu locale, éditeur
// « Kaonaya » du .deb (Maintainer) et de l'Info.plist macOS (copyright), comme Kaona Wheel.
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

    // Jetons exacts, jamais de navigation de la fenêtre hôte, bac à sable posé avant la navigation.
    const ws = await import('../src/frame/create/create-workspace.js');
    // Suite 69 : plus de `allow-popups*` depuis l'origine dédiée.
    assert.deepEqual([...ws.STUDIO_SANDBOX].sort(), ['allow-downloads', 'allow-forms', 'allow-modals', 'allow-same-origin', 'allow-scripts']);
    assert.ok(ws.STUDIO_SANDBOX.every((t) => !t.startsWith('allow-top-navigation')), 'aucun allow-top-navigation*');
    assert.ok(!ws.STUDIO_ALLOW.includes('clipboard-read') && ws.STUDIO_ALLOW.includes('clipboard-write'), 'clipboard-read retiré');
    for (const feature of ['camera', 'microphone', 'display-capture', 'fullscreen', 'autoplay']) {
        assert.ok(ws.STUDIO_ALLOW.includes(feature), `Studio : ${feature} toujours accordé`);
    }
    const wsSrc = read('src/frame/create/create-workspace.js');
    const iSandbox = wsSrc.indexOf("frameEl.setAttribute('sandbox', STUDIO_SANDBOX.join(' '))");
    const iSrc = wsSrc.indexOf('frameEl.src = entry');
    const iAppend = wsSrc.indexOf('document.body.appendChild(frameEl)');
    assert.ok(iSandbox > 0 && iSandbox < iSrc && iSrc < iAppend, 'sandbox posé avant src et avant l’insertion du cadre');
    assert.ok(wsSrc.includes('frameEl.allow = STUDIO_ALLOW'), 'allow centralisé');
    // Ce dont le studio a besoin, relu dans ses sources : ne pas retirer un jeton qui sert encore.
    const studioSrc = ['ProjectLibrary.js', 'SettingsModal.js', 'BugReportModal.js', 'Studio.js']
        .map((f) => read(`create/src/components/emptyheaded/${f}`)).join('\n');
    if (studioSrc.includes('window.confirm(')) assert.ok(ws.STUDIO_SANDBOX.includes('allow-modals'), 'window.confirm exige allow-modals');
    if (studioSrc.includes('<form')) assert.ok(ws.STUDIO_SANDBOX.includes('allow-forms'), 'Les formulaires exigent allow-forms');
    // Liens `_blank` (/admin, diffusion) : inertes dans Frame, volontairement (suite 69, pas d'`allow-popups`).
    assert.ok(!ws.STUDIO_SANDBOX.some((t) => t.startsWith('allow-popups')), 'le studio n’ouvre pas de fenêtre');

    // Release CI et signatures locales sans `.sig` v1.
    const rel = read('.github/workflows/release.yml');
    const signLines = rel.split('\n').filter((l) => l.includes('node scripts/sign-update.mjs'));
    assert.equal(signLines.length, 2, 'release.yml : une signature et une relecture');
    assert.ok(signLines.every((l) => l.includes('--release-version "$version" --no-legacy')), 'release.yml : sign et verify en --no-legacy');
    assert.ok(read('scripts/build-desktop.mjs').includes('signUpdateFiles(packages, loadPrivateKey({ keyFile }), { legacy: false })'), 'build-desktop : plus de .sig v1');
    assert.ok(read('scripts/macos/sign-notarize-macos.sh').split('\n').filter((l) => l.includes('sign-update.mjs sign')).every((l) => l.includes('--no-legacy')), 'macOS : .dmg signé sans .sig v1');
    {
        const crypto = await import('node:crypto');
        const os = await import('node:os');
        const SU = await import('./sign-update.mjs');
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-sig-nolegacy-'));
        try {
            const priv = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.alloc(32, 7)]), format: 'der', type: 'pkcs8' });
            const pub = crypto.createPublicKey(priv).export({ format: 'der', type: 'spki' }).subarray(-32);
            fs.mkdirSync(path.join(tmp, 'src-tauri', 'src'), { recursive: true });
            fs.writeFileSync(path.join(tmp, 'src-tauri', 'src', 'files.rs'), `pub const UPDATE_PUBLIC_KEY: [u8; 32] = [${[...pub].map((b) => `0x${b.toString(16).padStart(2, '0')}`).join(', ')}];\n`);
            fs.writeFileSync(path.join(tmp, 'package.json'), '{"version":"2.4.1"}');
            const pkg = path.join(tmp, 'Kaona.Frame_2.4.1_x64-setup.exe');
            fs.writeFileSync(pkg, 'Kaona Frame Test Package Bytes v2.4.1');
            const written = SU.signUpdateFiles([pkg], priv, { root: tmp, version: '2.4.1', legacy: false });
            assert.deepEqual(written.map((w) => path.basename(w)), ['Kaona.Frame_2.4.1_x64-setup.exe.v2.sig']);
            assert.ok(!fs.existsSync(`${pkg}.sig`), '--no-legacy : aucun .sig v1 écrit');
            assert.ok(SU.verifyUpdateFile(pkg, SU.readEmbeddedPublicKey(tmp), { version: '2.4.1', legacy: false }));
        } finally {
            fs.rmSync(tmp, { recursive: true, force: true });
        }
    }

    // Release Ubuntu locale : pas de binaire CUDA d'onnxruntime-node (404), exporté avant npm ci.
    const ubuntu = read('scripts/release-ubuntu.sh');
    const iCuda = ubuntu.indexOf('export ONNXRUNTIME_NODE_INSTALL_CUDA=skip');
    assert.ok(iCuda > 0 && iCuda < ubuntu.indexOf('\nnpm ci\n'), 'release-ubuntu.sh : skip CUDA exporté avant npm ci');
    assert.ok(!ubuntu.includes('\r\n'));

    // Éditeur Kaonaya hors Windows : Maintainer du .deb tiré des `authors` de Cargo.toml
    // (tauri-bundler, debian.rs), NSHumanReadableCopyright de l'Info.plist tiré de bundle.copyright.
    assert.ok(read('src-tauri/Cargo.toml').includes('authors = ["Lucas Moreau (Kaonaya)"]'), '.deb : Maintainer « Lucas Moreau (Kaonaya) »');
    const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
    assert.equal(conf.bundle.publisher, 'Kaonaya');
    assert.equal(conf.bundle.copyright, 'Copyright © 2026 Lucas Moreau (Kaonaya)', 'macOS : NSHumanReadableCopyright comme Kaona Wheel');
    assert.ok(!read('src-tauri/Info.plist').includes('NSHumanReadableCopyright'), 'Info.plist : pas de copyright qui écraserait celui de Tauri');

    passed++;
    console.log('  ✓ 68. Rattrapage du 03/12 : studio Animate en bac à sable, plus de .sig v1, skip CUDA Ubuntu, éditeur Kaonaya macOS et Linux');
})();

// 69. le studio Animate sur sa propre origine (protocole `kaona-create`),
// sans accès à la page ni à l'IPC de Frame, relié par un pont `MessagePort` à messages vérifiés ;
// pas d'écriture hors du fichier choisi, plus de `readLocalFile` ni `revealInFolder` ; CSP des
// workers du studio ; reprise unique des données de la 2.4 et retrait de Frame (brouillons).
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const B = await import('../src/frame/create/animate-bridge.js');

    // URL et origine du studio.
    assert.equal(B.studioEntryUrl({ isTauri: true, os: 'windows' }), 'http://kaona-create.localhost/index.html');
    assert.equal(B.studioEntryUrl({ isTauri: true, os: 'macos' }), 'kaona-create://localhost/index.html');
    assert.equal(B.studioEntryUrl({ isTauri: true, os: 'linux' }), 'kaona-create://localhost/index.html');
    assert.equal(B.studioEntryUrl({ isTauri: true, os: 'windows', override: 'https://evil.example/index.html' }), 'http://kaona-create.localhost/index.html', 'Sous Tauri, jamais de remplacement');
    assert.equal(B.studioEntryUrl({ override: 'http://kaona-create.localhost:51234/create/index.html' }), 'http://kaona-create.localhost:51234/create/index.html');
    for (const bad of ['https://evil.example/index.html', 'http://kaona-create.localhost.evil.example/index.html', 'http://kaona-create.localhost@evil.example/index.html', 'javascript:alert(1)//index.html', 'http://kaona-create.localhost/x.html']) {
        assert.equal(B.studioEntryUrl({ override: bad }), './create/index.html', `remplacement refusé : ${bad}`);
    }
    assert.equal(B.studioOriginOf('kaona-create://localhost/index.html'), 'kaona-create://localhost');
    assert.equal(B.studioOriginOf('http://kaona-create.localhost/index.html'), 'http://kaona-create.localhost');
    assert.equal(B.studioOriginOf('./create/index.html', 'http://tauri.localhost/index.html'), 'http://tauri.localhost');

    // Messages du studio : liste fermée, formes et tailles.
    const V = B.validateStudioMessage;
    for (const bad of [null, 'x', [], { type: 'readLocalFile', id: 1, payload: { path: 'C:/x' } }, { type: 'revealInFolder', id: 1, payload: {} },
        { type: '__proto__', id: 1 }, { type: 'constructor', id: 1 }, { type: 'toString', id: 1 }, { type: 'invoke', id: 1, payload: { cmd: 'secret_get' } },
        { type: 'chooseSaveFile' }, { type: 'chooseSaveFile', id: 0 }, { type: 'chooseSaveFile', id: 1.5 }, { type: 'chooseSaveFile', id: 1, payload: { suggestedName: 'x'.repeat(300) } },
        { type: 'chooseSaveFile', id: 1, payload: { filters: [{ name: 'x', extensions: ['../exe'] }] } },
        { type: 'chooseSaveFile', id: 1, payload: { filters: new Array(9).fill({ name: 'x', extensions: ['mp4'] }) } },
        { type: 'writeStreamChunk', id: 1, payload: { streamId: 1, bytes: 'abc' } },
        { type: 'writeStreamChunk', id: 1, payload: { streamId: 1, bytes: new Uint8Array(2), position: -1 } },
        { type: 'writeStreamChunk', id: 1, payload: { streamId: 1, bytes: new Uint8Array(B.LIMITS.chunkBytes + 1) } },
        { type: 'saveDownload', id: 1, payload: { name: 'x.mp4', bytes: [1, 2] } },
        { type: 'openWriteStream', id: 1, payload: { path: 42 } },
        { type: 'ready', id: 3 }, { type: 'migrationDone', payload: { ok: 'yes' } },
        Object.assign(Object.create({ evil: 1 }), { type: 'ready' }),
    ]) {
        assert.equal(V(bad), null, `message refusé : ${typeof bad === "object" && bad ? bad.type : bad}`);
    }
    assert.deepEqual(V({ type: 'ready' }), { type: 'ready', id: null, args: {} });
    assert.deepEqual(V({ type: 'chooseSaveFile', id: 4, payload: { suggestedName: '..\\..\\Windows\\x.mp4' } }).args, { suggestedName: 'x.mp4', title: null, filters: null });
    assert.equal(V({ type: 'saveDownload', id: 2, payload: { name: 'C:/Users/a/<b>.cube', bytes: new ArrayBuffer(3) } }).args.name, 'b.cube');
    assert.equal(B.cleanFileName('   ...  '), 'kaona-animate');
    assert.equal(V({ type: 'writeStreamChunk', id: 9, payload: { streamId: 2, bytes: new Uint8Array([1, 2]), position: 5 } }).args.position, 5);

    // Écritures en flux : tampon à la taille de la fin (positions, réécriture de l'en-tête MP4, trous).
    const st = B.createStreamStore();
    const sid = st.open('C:/Videos/a.mp4');
    st.write(sid, new Uint8Array([1, 2, 3, 4]), null);
    st.write(sid, new Uint8Array([9, 9]), 0);
    st.write(sid, new Uint8Array([7]), 6);
    const done = st.close(sid);
    assert.deepEqual([...done.data], [9, 9, 3, 4, 0, 0, 7], 'Réécriture et trou : longueur = fin, pas somme des morceaux');
    assert.equal(st.close(sid), null, 'Flux fermé une seule fois');
    const s2 = st.open('x');
    assert.equal(st.abort(s2), true);
    assert.equal(st.size, 0, 'Annulation : flux libéré');
    assert.throws(() => st.write(s2, new Uint8Array(1), null), /inconnu/);
    for (let i = 0; i < B.LIMITS.openStreams; i++) st.open(`f${i}`);
    assert.throws(() => st.open('trop'), /Trop de flux/);

    // Frame : plus d'accès au cadre ni d'objet hôte ; port neuf après vérification de la source et de l'origine.
    const ws = read('src/frame/create/create-workspace.js');
    const code = ws.split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*')).join('\n');
    assert.ok(!code.includes('contentDocument') && !code.includes('kaonaFrameCreateHost') && !code.includes('readLocalFile') && !code.includes('revealInFolder'), 'Frame : ni contentDocument, ni objet hôte, ni lecture de fichier pour le studio');
    assert.deepEqual(code.match(/contentWindow\b.*/g), ['contentWindow || event.origin !== studioOrigin || !isHello(event.data)) return;'], 'Frame : contentWindow seulement pour reconnaître la source du hello');
    assert.ok(ws.includes('new MessageChannel()') && ws.includes('[channel.port2]') && ws.includes('validateStudioMessage(event.data)'), 'Frame : MessagePort et messages vérifiés');
    assert.ok(ws.includes("if (!pendingSaves.delete(path)) throw new Error('Destination non choisie dans le dialogue');"), 'écriture seulement vers le fichier choisi, une fois');

    // Studio : plus aucun accès à la fenêtre parente, hors postMessage ; démarrage après le pont.
    const embed = read('create/public/frame-embed.js');
    assert.ok(!/window\.parent\.(?!postMessage)/.test(embed) && !embed.includes('kaonaFrameCreateHost'), 'frame-embed : seulement window.parent.postMessage');
    assert.ok(embed.includes('if (event.source !== window.parent) return;') && embed.includes('if (hostOrigin && event.origin !== hostOrigin) return;') && embed.includes('event.ports[0]'), 'frame-embed : init accepté du seul parent');
    assert.ok(!/readLocalFile|revealInFolder/.test(embed), 'frame-embed : pont limité');
    assert.ok(embed.includes("['showSaveFilePicker', 'showOpenFilePicker', 'showDirectoryPicker']") && embed.includes('if (desktop) Object.assign(api, {'), 'frame-embed : sélecteurs du navigateur masqués, écriture directe seulement dans l’application');
    const wsMod69 = await import('../src/frame/create/create-workspace.js');
    assert.ok(wsMod69.STUDIO_ALLOW.split(";").map((t) => t.trim()).includes("midi") && wsMod69.STUDIO_ALLOW.includes('focus-without-user-activation'), 'Studio : MIDI et focus accordés au cadre d’une autre origine');
    const createSrcDir = path.join(rootDir, 'create', 'src');
    const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    for (const f of walk(createSrcDir).filter((f) => /\.(js|jsx)$/.test(f))) {
        assert.ok(!/window\.(parent|top|opener)\b/.test(fs.readFileSync(f, 'utf8')), `studio : aucun accès à la fenêtre hôte (${path.relative(rootDir, f)})`);
    }
    const mainJsx = read('create/src/main.jsx');
    assert.ok(mainJsx.indexOf('await window.__kaonaFrameReady') < mainJsx.indexOf("await import('./App.jsx')") && !/^import App/m.test(mainJsx), 'studio : application chargée après le pont');
    assert.deepEqual(B.MIGRATED_LOCAL_KEYS.filter((k) => !embed.includes(`'${k}'`)), [], 'Mêmes clés reprises des deux côtés');
    assert.ok(!B.MIGRATED_LOCAL_KEYS.includes('kaona-create:account-session-v1') && !embed.includes('account-session'), 'Reprise : jamais la session de compte');
    for (const k of B.SHARED_PREF_KEYS) assert.ok(embed.includes(`'${k}'`), `Préférence partagée : ${k}`);

    // CSP : Frame n'encadre que l'origine du studio ; le studio n'a ni IPC ni hôte distant hors workers.
    const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
    const frameSrc = conf.app.security.csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('frame-src'));
    assert.equal(frameSrc, 'frame-src kaona-create: http://kaona-create.localhost', 'Frame : frame-src limité au studio (plus de self)');
    const acsp = JSON.parse(read('src-tauri/animate-csp.json'));
    for (const pol of [acsp.document, acsp.worker]) {
        assert.ok(!/ipc|immich|asset:|'unsafe-eval'|\*\s|https?:\/\/(?!huggingface\.co|\*\.huggingface\.co|\*\.hf\.co)/.test(pol), `CSP du studio : ${pol}`);
    }
    assert.ok(!acsp.document.includes('huggingface') && acsp.document.includes("frame-src 'none'") && acsp.document.includes("object-src 'none'"), 'CSP du document du studio');
    assert.deepEqual(acsp.frameAncestors, ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']);
    const lib = read('src-tauri/src/lib.rs');
    assert.ok(lib.includes('.register_uri_scheme_protocol(create_protocol::SCHEME, create_protocol::handle)') && lib.includes('"kaona-create" => url.host_str() == Some("localhost") && url.port().is_none(),'), 'Rust : protocole et garde de navigation');
    const proto = read('src-tauri/src/create_protocol.rs');
    for (const needle of ['ctx.webview_label() != "main"', '"X-Content-Type-Options", "nosniff"', 'include_str!("../animate-csp.json")', 'const ASSET_PREFIX: &str = "create";', 'fn rejects_traversal_and_odd_paths()']) {
        assert.ok(proto.includes(needle), `create_protocol.rs : ${needle}`);
    }
    // Les tests réels tournent sur cette autre origine.
    for (const f of ['scripts/e2e-ui.mjs', 'scripts/verify-kit-motion.mjs']) {
        const src = read(f);
        assert.ok(src.includes('kaona-create.localhost') && src.includes("Target.setAutoAttach") && src.includes('__KAONA_ANIMATE_ENTRY__'), `${f} : studio sur une autre origine`);
    }
    assert.ok(read('scripts/e2e-ui.mjs').includes("assert.equal(frameResult.contentDocumentNull, true"), 'e2e : Frame ne lit plus le studio');
    // Sous Windows le studio a `__TAURI_INTERNALS__` : le blocage se vérifie par l'effet, dans l'application.
    assert.ok(proto.includes('sous Windows wry') && !proto.includes('n\'injecte que dans le cadre principal'), 'create_protocol.rs : injection Windows dans les sous-cadres');
    assert.equal(JSON.parse(read('package.json')).scripts['verify:ipc'], 'node scripts/verify-animate-ipc.mjs');
    const ipcTest = read('scripts/verify-animate-ipc.mjs');
    for (const needle of ["cmd: 'set_fullscreen'", "cmd: 'minimize'", 'Témoin', "startsWith('http://ipc.localhost')", 'com.kaona.darkroom.ipctest']) {
        assert.ok(ipcTest.includes(needle), `verify-animate-ipc.mjs : ${needle}`);
    }

    passed++;
    console.log('  ✓ 69. Audit 02/12 : studio Animate sur sa propre origine (kaona-create), pont MessagePort vérifié, écriture vers le fichier choisi seulement, CSP des workers, reprise des données 2.4');
})();

// Suite 70 : points traités avec l'isolement du studio Animate.
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    // Clé Immich seulement en HTTPS ou vers le réseau local (JS et Rust).
    const { immichKeyTransportOk } = await import('../src/services/immich-sync.js');
    for (const ok of ['https://photos.example.com', 'http://localhost:2283', 'http://immich.local', 'http://nas', 'http://10.0.0.2:2283', 'http://10.0.0.2', 'http://[::1]:2283']) {
        assert.equal(immichKeyTransportOk(ok), true, `clé Immich acceptée : ${ok}`);
    }
    for (const bad of ['http://photos.example.com', 'http://8.8.8.8', 'ftp://nas']) {
        assert.equal(immichKeyTransportOk(bad), false, `clé Immich refusée : ${bad}`);
    }
    const roots = read('src-tauri/src/roots.rs');
    assert.ok(roots.includes('if api_key.is_some() && !immich_key_transport_ok(&base_url)'), 'protocole immich: sans clé vers un serveur public en HTTP');
    const mainSrc = read('src/main.js');
    assert.ok(mainSrc.includes('originOf(nextCfg.immichUrl) !== originOf(prev.immichUrl)') && mainSrc.includes("nextCfg = { ...nextCfg, apiKey: '' };"), 'clé oubliée quand l’origine Immich change');
    // Protocole immich: réservé à la fenêtre principale, réponse plafonnée et typée, sans CORS ouvert.
    for (const needle of ['IMMICH_MAX_BYTES', 'fn immich_content_type(', '"Cross-Origin-Resource-Policy", "same-site"']) {
        assert.ok(roots.includes(needle), `${needle}`);
    }
    const immichHandler = roots.slice(roots.indexOf('pub fn handle_immich_protocol'), roots.indexOf('pub fn handle_immich_protocol') + 6000);
    assert.ok(!immichHandler.includes('.header("Access-Control-Allow-Origin"'), 'plus de CORS ouvert sur immich:');
    // Date d'import stricte, sidecars plafonnés, chemins résolus, explorer cité.
    const files = read('src-tauri/src/files.rs');
    assert.ok(files.includes('fn import_date_folder(') && files.includes('MAX_SIDECAR_BYTES') && files.includes('fn read_sidecar_text('), 'date d’import stricte, sidecars plafonnés');
    assert.ok(files.includes('raw_arg(format!("/select,'), 'explorer /select avec un argument cité');
    for (const f of ['src-tauri/src/raw_sensor.rs', 'src-tauri/src/dng.rs']) assert.ok(read(f).includes('resolved'), `chemin résolu : ${f}`);
    // Extensions exécutables et fichiers système refusés à l'écriture.
    assert.ok(roots.includes('SYSTEM_FILE_NAMES') && roots.includes('"appref-ms"') && !roots.includes('"pcd"'), 'liste des exécutables complétée');
    // Table des effets sans prototype.
    const { EFFECT_BY_TYPE } = await import('../create/src/components/emptyheaded/effects.js');
    assert.equal(Object.getPrototypeOf(EFFECT_BY_TYPE), null, 'EFFECT_BY_TYPE sans prototype');
    assert.equal(EFFECT_BY_TYPE.__proto__, undefined, '__proto__ n’est pas un effet');
    assert.ok(Object.isFrozen(EFFECT_BY_TYPE), 'table gelée');
    // Le paquet `url` en 2.5.9 ou plus dans le verrou.
    const lock = read('src-tauri/Cargo.lock').replace(/\r/g, '');
    const urlVer = /name = "url"\nversion = "(\d+)\.(\d+)\.(\d+)"/.exec(lock);
    assert.ok(urlVer && (Number(urlVer[2]) > 5 || (Number(urlVer[2]) === 5 && Number(urlVer[3]) >= 9)), 'url 2.5.9 ou plus');

    passed++;
    console.log('  ✓ 70. Audit 02/12 P2 : clé Immich hors HTTP public, protocole immich: fermé, chemins résolus, exécutables, EFFECT_BY_TYPE, url 2.5.9');
})();

// Suite 71 : publication des mises à jour par l'adresse admin (KAONA_API_ADMIN_URL), repli sûr sur
// l'adresse publique. Aucun accès réseau : `fetch` est simulé, rien n'est publié.
await (async () => {
    const os = await import('node:os');
    const ep = await import('./publish-endpoint.mjs');
    const { publish } = await import('./publish-update.mjs');

    // Adresse : sans KAONA_API_ADMIN_URL, l'adresse publique comme avant ; avec, l'origine admin validée.
    const PUB_ENV = { VITE_KAONA_API: TEST_API };
    assert.deepEqual(ep.resolvePublishTarget(PUB_ENV), { base: TEST_API, via: 'public', readBase: TEST_API });
    assert.deepEqual(ep.resolvePublishTarget({ ...PUB_ENV, KAONA_API_ADMIN_URL: '  ' }).via, 'public', 'vide = repli public');
    assert.equal(ep.resolvePublishTarget({ ...PUB_ENV, KAONA_API_URL: 'http://ailleurs.example' }).base, TEST_API, 'pas de variable pour détourner l’adresse publique');
    assert.deepEqual(ep.resolvePublishTarget({ ...PUB_ENV, KAONA_API_ADMIN_URL: `${ep.ADMIN_API_EXAMPLE}/` }), { base: ep.ADMIN_API_EXAMPLE, via: 'admin', readBase: TEST_API });
    assert.throws(() => ep.resolvePublishTarget({}), /VITE_KAONA_API/, 'sans adresse publique configurée, le script s’arrête');
    assert.throws(() => ep.resolvePublishTarget({ VITE_KAONA_API: 'http://ailleurs.example' }), /VITE_KAONA_API/);
    assert.equal(ep.parseAdminUrl('http://127.0.0.1:9443'), 'http://127.0.0.1:9443');
    for (const bad of ['http://nas.example.net:9443', 'https://u:p@nas:9443', 'https://nas:9443/v1', 'https://nas:9443?x=1', 'pas une url']) {
        assert.throws(() => ep.resolvePublishTarget({ ...PUB_ENV, KAONA_API_ADMIN_URL: bad }), /KAONA_API_ADMIN_URL/, `adresse admin refusée : ${bad}`);
    }
    // Jeton : celui de Frame d'abord, jamais sa valeur dans le dry-run.
    const noFile = { readFile: () => '' };
    assert.deepEqual(ep.resolveUpdatesToken({ KAONA_UPDATES_TOKEN: 'a'.repeat(40), UPDATES_TOKEN: 'b'.repeat(40) }, noFile), { token: 'a'.repeat(40), source: 'KAONA_UPDATES_TOKEN' });
    assert.equal(ep.resolveUpdatesToken({ UPDATES_TOKEN: ' x ' }, noFile).source, 'UPDATES_TOKEN');
    // Le jeton propre à Frame passe devant ; une variable vide compte comme absente.
    const tokens = { KAONA_UPDATES_TOKEN_FRAME: ' frame ', KAONA_UPDATES_TOKEN_DARKROOM: 'darkroom', KAONA_UPDATES_TOKEN: 'appli', UPDATES_TOKEN: 'commun' };
    const fileToo = { tokenFile: 'f', readFile: () => 'fichier' };
    assert.deepEqual(ep.resolveUpdatesToken(tokens, fileToo), { token: 'frame', source: 'KAONA_UPDATES_TOKEN_FRAME' });
    assert.equal(ep.resolveUpdatesToken({ ...tokens, KAONA_UPDATES_TOKEN_FRAME: '  ' }, fileToo).source, 'KAONA_UPDATES_TOKEN_DARKROOM');
    assert.equal(ep.resolveUpdatesToken({ KAONA_UPDATES_TOKEN: 'appli', UPDATES_TOKEN: 'commun' }, fileToo).source, 'KAONA_UPDATES_TOKEN');
    // Jeton commun (variable puis fichier) : avertissement sans la valeur, montré par le dry-run.
    for (const [env, secret, source] of [[{ UPDATES_TOKEN: 'SECRET-VAR' }, 'SECRET-VAR', 'UPDATES_TOKEN'], [{}, 'SECRET-FILE', 'f']]) {
        const got = ep.resolveUpdatesToken(env, { tokenFile: 'f', readFile: () => 'SECRET-FILE' });
        assert.equal(got.source, source);
        assert.ok(got.warning.includes(source) && got.warning.includes('KAONA_UPDATES_TOKEN_FRAME') && !got.warning.includes(secret), `jeton commun signalé : ${source}`);
        const said = ep.describeTarget(ep.resolvePublishTarget(PUB_ENV), got).join('\n');
        assert.ok(said.includes(got.warning) && !said.includes(secret));
    }
    assert.equal(ep.resolveUpdatesToken({}, { tokenFile: 'f', readFile: () => 'z\n' }).token, 'z');
    assert.deepEqual(ep.resolveUpdatesToken({}, noFile), { token: '', source: '' });
    // Fichier du jeton commun : seulement celui que désigne KAONA_UPDATES_TOKEN_FILE, aucun par défaut.
    assert.equal(ep.tokenFileFrom({}), '');
    assert.equal(ep.tokenFileFrom({ KAONA_UPDATES_TOKEN_FILE: ' /chemin/jeton.txt ' }), '/chemin/jeton.txt');
    {
        const asked = [];
        const readFile = (f) => { asked.push(f); return 'depuis-fichier'; };
        assert.deepEqual(ep.resolveUpdatesToken({}, { readFile }), { token: '', source: '' });
        assert.deepEqual(asked, [], 'aucun fichier lu sans KAONA_UPDATES_TOKEN_FILE');
        assert.equal(ep.resolveUpdatesToken({ KAONA_UPDATES_TOKEN_FILE: 'jeton.txt' }, { readFile }).source, 'jeton.txt');
    }
    for (const f of ['scripts/publish-endpoint.mjs', 'scripts/publish-update.mjs', 'scripts/build-desktop.mjs']) {
        assert.ok(!/tailnet|tunnel|cloudflare|\bNAS\b/i.test(fs.readFileSync(path.join(rootDir, f), 'utf8')), `${f} : utilisation seule, sans description de l'infrastructure`);
    }
    {
        const bd = fs.readFileSync(path.join(rootDir, 'scripts', 'build-desktop.mjs'), 'utf8');
        assert.ok(!bd.includes('tauriHome') && !fs.readFileSync(path.join(rootDir, 'scripts', 'publish-endpoint.mjs'), 'utf8').includes('homedir'), 'aucun chemin de fichier personnel par défaut');
        assert.ok(bd.includes('env.KAONA_DEVELOPER_ID_P12') && bd.includes('env.KAONA_DEVELOPER_ID_PASSWORD_FILE'), 'certificat Developer ID : chemins par variables');
    }
    assert.ok(!ep.describeTarget(ep.resolvePublishTarget(PUB_ENV), { token: 'SECRET', source: 'UPDATES_TOKEN' }).join('\n').includes('SECRET'));
    // Dépôt publiable : clé privée seulement dite hors dépôt, entrée du fuzzing par l'environnement,
    // scripts macOS sans journal dans le dossier personnel, notices du studio Animate, gitleaks.
    {
        const r = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
        const keyDoc = r('src-tauri/src/files.rs').split('pub const UPDATE_PUBLIC_KEY')[0].split('\n').slice(-4).join('\n');
        assert.ok(keyDoc.includes('Clé privée hors dépôt.') && !/~\/|\.key\b|secret GitHub|exposée/.test(keyDoc), 'clé de mise à jour : aucun chemin ni historique');
        assert.ok(r('.github/workflows/fuzz.yml').split('\n').filter((l) => l.includes('${{ inputs.')).every((l) => /^\s*[A-Z_]+:\s*\$\{\{\s*inputs\.[a-z_]+\s*\}\}\s*$/.test(l)), 'fuzz.yml : entrée manuelle passée par env, jamais dans run');
        for (const f of ['scripts/macos/release-mac.command', 'scripts/release-macos.command']) assert.ok(!/LOG=~\//.test(r(f)), `${f} : journal dans release/`);
        assert.ok(!fs.existsSync(path.join(rootDir, 'src/kaona-client/kaona-api-presets-route.js')), 'route de référence du serveur retirée');
        const notices = r('THIRD-PARTY-NOTICES.md');
        assert.ok(notices.includes('## Transformers.js — Apache-2.0') && notices.includes('## ONNX Runtime Web — MIT') && fs.existsSync(path.join(rootDir, 'licenses/Apache-2.0.txt')), 'notices : Transformers.js et ONNX Runtime Web');
        const gl = r('.gitleaks.toml');
        assert.ok(['kaona-ip-privee-172', 'kaona-ipv6-locale', 'kaona-chemin-travail-windows'].every((id) => gl.includes(`id = "${id}"`)) && !gl.includes('192\\.168\\.1\\.'), 'gitleaks : nouvelles règles, plus d’adresse 192.168 admise');
    }

    // Noms et plateformes : ceux de la 2.4.0 publiée (espace → point), ni .deb ni Mac Intel.
    assert.equal(ep.publishedName('C:/r/Kaona Frame_2.4.0_x64-setup.exe'), 'Kaona.Frame_2.4.0_x64-setup.exe');
    assert.equal(ep.platformOf('Kaona Frame_2.4.0_x64-setup.exe', '2.4.0'), 'windows-x86_64');
    assert.equal(ep.platformOf('Kaona.Frame_2.4.0_aarch64.dmg', '2.4.0'), 'darwin-aarch64');
    assert.equal(ep.platformOf('Kaona Frame_2.4.0_amd64.AppImage', '2.4.0'), 'linux-x86_64');
    for (const n of ['Kaona Frame_2.4.0_amd64.deb', 'Kaona Frame_2.4.0_x64.dmg', 'Kaona Frame_2.3.2_x64-setup.exe']) assert.equal(ep.platformOf(n, '2.4.0'), null, n);
    assert.throws(() => ep.publishedName('Kaona Frame_2.4.0_x64-setup.exe;rm'), /non publiable/);

    // Plan : manifeste = les trois plateformes ; paquet > 95 Mo refusé sur l'adresse publique seulement.
    const three = ['Kaona Frame_2.5.0_x64-setup.exe', 'Kaona Frame_2.5.0_aarch64.dmg', 'Kaona Frame_2.5.0_amd64.AppImage'];
    const small = () => 1024;
    assert.equal(ep.planPublication(three, { version: '2.5.0', manifest: true, sizeOf: small }).length, 3);
    assert.throws(() => ep.planPublication(three.slice(0, 2), { version: '2.5.0', manifest: true, sizeOf: small }), /linux-x86_64/);
    assert.equal(ep.planPublication(three.slice(0, 2), { version: '2.5.0', sizeOf: small }).length, 2, 'sans manifeste, un sous-ensemble suffit');
    assert.throws(() => ep.planPublication([three[0], three[0]], { version: '2.5.0', sizeOf: small }), /Deux paquets/);
    const huge = () => ep.PUBLIC_MAX_BYTES + 1;
    assert.throws(() => ep.planPublication([three[2]], { version: '2.5.0', via: 'public', sizeOf: huge }), /KAONA_API_ADMIN_URL/);
    assert.equal(ep.planPublication([three[2]], { version: '2.5.0', via: 'admin', sizeOf: huge }).length, 1);

    // Bout en bout, fetch simulé : paquets factices dans un dossier temporaire.
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-frame-publish-'));
    try {
        const sigs = {};
        for (const n of three) {
            fs.writeFileSync(path.join(tmp, n), Buffer.alloc(2048, n.length));
            sigs[ep.publishedName(n)] = 'ab'.repeat(64);
            fs.writeFileSync(path.join(tmp, `${n}.v2.sig`), `${'ab'.repeat(64)}\n`);
        }
        fs.writeFileSync(path.join(tmp, 'Kaona Frame_2.5.0_amd64.deb'), 'ignoré');
        fs.writeFileSync(path.join(tmp, '.DS_Store'), 'ignoré');
        fs.writeFileSync(path.join(tmp, 'Kaona Frame_2.5.0_x64-setup (1).exe'), 'ignoré');
        // Le .dmg notarisé, nommé à part, l'emporte sur celui du dossier (le .dmg ad hoc de la CI).
        const macDir = fs.mkdtempSync(path.join(tmp, 'mac-'));
        const notarized = path.join(macDir, 'Kaona Frame_2.5.0_aarch64.dmg');
        fs.writeFileSync(notarized, Buffer.alloc(4096, 7));
        fs.writeFileSync(`${notarized}.v2.sig`, `${'ab'.repeat(64)}
`);
        const picked = (await import('./publish-update.mjs')).collectPackages([tmp, notarized], '2.5.0');
        assert.equal(picked.length, 3, 'le dossier ignore .deb, .DS_Store et « (1) »');
        assert.equal(picked.filter((f) => f.endsWith('_aarch64.dmg'))[0], notarized, 'le .dmg nommé l’emporte');
        assert.throws(() => ep.platformOf('Kaona Frame_2.5.0_x64-setup (1).exe', '2.5.0'), /non publiable/, 'nommé, un nom invalide reste refusé');
        const run = async ({ env, argv, healthy = true, verify = () => true }) => {
            const calls = [];
            const fetchImpl = async (url, init = {}) => {
                calls.push({ url, method: init.method || 'GET', auth: init.headers?.Authorization, body: init.body });
                if (url.endsWith('/healthz')) {
                    if (!healthy) throw new Error('ECONNREFUSED');
                    return { ok: true };
                }
                if (init.method === 'PUT') {
                    const sha256 = url.endsWith('/manifest') ? undefined : (await import('node:crypto')).createHash('sha256').update(init.body).digest('hex');
                    return { ok: true, status: 200, json: async () => ({ ok: true, sha256 }), text: async () => '' };
                }
                const name = decodeURIComponent(url.split('/').pop()).replace(/\.v2\.sig$/, '');
                assert.equal(init.redirect, 'manual', 'relecture sans suivre de redirection');
                return { ok: true, status: 200, text: async () => `${sigs[name]}\n` };
            };
            const out = [];
            const code = await publish({ argv, env: { VITE_KAONA_API: TEST_API, ...env }, fetchImpl, log: (l) => out.push(l), error: (l) => out.push(l), verify, readTokenFile: () => '' });
            return { code, calls, out: out.join('\n') };
        };
        const token = 't'.repeat(40);
        const admin = { KAONA_API_ADMIN_URL: ep.ADMIN_API_EXAMPLE, KAONA_UPDATES_TOKEN: token };

        // Dry-run : aucun appel réseau, jamais le jeton.
        const dry = await run({ env: admin, argv: ['--release-version', '2.5.0', '--manifest', '--notes', 'n', '--dry-run', tmp] });
        assert.equal(dry.code, 0, dry.out);
        assert.equal(dry.calls.length, 0, 'dry-run sans réseau');
        assert.ok(dry.out.includes('(KAONA_API_ADMIN_URL)') && !dry.out.includes(token));

        // Adresse admin : /healthz, puis paquet et .v2.sig par plateforme (relus en public), manifeste en dernier.
        const ok = await run({ env: admin, argv: ['--release-version', '2.5.0', '--manifest', '--notes', 'Notes', tmp, notarized] });
        assert.equal(ok.code, 0, ok.out);
        assert.equal(ok.calls[0].url, `${ep.ADMIN_API_EXAMPLE}/healthz`);
        const puts = ok.calls.filter((c) => c.method === 'PUT');
        assert.equal(puts.length, 7, '3 paquets + 3 .v2.sig + manifeste');
        assert.ok(puts.every((c) => c.url.startsWith(`${ep.ADMIN_API_EXAMPLE}/v1/updates/darkroom/`) && c.auth === `Bearer ${token}`));
        assert.ok(puts.some((c) => c.url.endsWith('/files/Kaona.Frame_2.5.0_x64-setup.exe.v2.sig')));
        assert.ok(!puts.some((c) => c.url.includes('.deb')), 'le .deb n’est pas publié');
        assert.ok(puts.at(-1).url.endsWith('/darkroom/manifest'), 'manifeste en dernier');
        const manifest = JSON.parse(puts.at(-1).body);
        assert.deepEqual(Object.keys(manifest.platforms).sort(), ['darwin-aarch64', 'linux-x86_64', 'windows-x86_64']);
        assert.match(manifest.platforms['linux-x86_64'].signature, /^sha256:[0-9a-f]{64}$/);
        assert.equal(manifest.platforms['windows-x86_64'].file, 'Kaona.Frame_2.5.0_x64-setup.exe');
        const crypto = await import('node:crypto');
        assert.equal(manifest.platforms['darwin-aarch64'].signature, `sha256:${crypto.createHash('sha256').update(fs.readFileSync(notarized)).digest('hex')}`, 'manifeste : le .dmg notarisé');
        assert.ok(ok.out.includes('écarté'), 'le .dmg du dossier est signalé comme écarté');
        assert.ok(ok.calls.filter((c) => c.method === 'GET' && !c.url.endsWith('/healthz')).every((c) => c.url.startsWith(TEST_API)), 'relectures sur l’adresse publique');
        assert.ok(!ok.out.includes(token), 'jeton jamais affiché');

        // Adresse admin muette : rien n'est envoyé, aucun repli public.
        const down = await run({ env: admin, argv: ['--release-version', '2.5.0', tmp], healthy: false });
        assert.equal(down.code, 1);
        assert.equal(down.calls.filter((c) => c.method === 'PUT').length, 0, 'adresse admin muette : aucun PUT');

        // Repli sûr : sans KAONA_API_ADMIN_URL, l'adresse publique, sans /healthz admin.
        const pub = await run({ env: { UPDATES_TOKEN: token }, argv: ['--release-version', '2.5.0', tmp] });
        assert.equal(pub.code, 0, pub.out);
        assert.ok(pub.calls.filter((c) => c.method === 'PUT').every((c) => c.url.startsWith(`${TEST_API}/v1/updates/darkroom/files/`)));
        assert.equal(pub.calls.filter((c) => c.method === 'PUT').length, 6, 'sans --manifest : pas de manifeste');
        assert.ok(pub.out.includes('jeton commun (UPDATES_TOKEN)') && !pub.out.includes(token), 'la vraie publication avertit aussi');

        // Signature v2 invalide, jeton absent, adresse admin invalide, notes manquantes : rien ne part.
        for (const [label, args] of [
            ['signature', { env: admin, argv: ['--release-version', '2.5.0', tmp], verify: () => false }],
            ['jeton', { env: { KAONA_API_ADMIN_URL: ep.ADMIN_API_EXAMPLE }, argv: ['--release-version', '2.5.0', tmp] }],
            ['adresse', { env: { KAONA_API_ADMIN_URL: 'http://nas:9443', KAONA_UPDATES_TOKEN: token }, argv: ['--release-version', '2.5.0', tmp] }],
            ['notes', { env: admin, argv: ['--release-version', '2.5.0', '--manifest', tmp] }],
        ]) {
            const r = await run(args);
            assert.notEqual(r.code, 0, label);
            assert.equal(r.calls.length, 0, `${label} : aucun appel réseau`);
        }
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }

    // La CI ne publie jamais sur kaona-api (elle n'a pas le jeton) ; build-desktop indique le script.
    for (const wf of ['release.yml', 'ci.yml', 'ci-all-os.yml']) {
        const src = fs.readFileSync(path.join(rootDir, '.github', 'workflows', wf), 'utf8');
        assert.ok(!/kaona-api|UPDATES_TOKEN|KAONA_API_ADMIN_URL/.test(src), `${wf} : pas de publication kaona-api`);
    }
    assert.ok(fs.readFileSync(path.join(rootDir, 'scripts', 'build-desktop.mjs'), 'utf8').includes('scripts/publish-update.mjs'));

    passed++;
    console.log('  ✓ 71. Publication des mises à jour : adresse admin (KAONA_API_ADMIN_URL, KAONA_UPDATES_TOKEN_FRAME, jeton commun signalé), repli public sûr, .v2.sig relue, manifeste en dernier');
})();

// 72. Conformité suite Kaona : 15 langues alignées, `kaona:locale` au premier lancement
// et ensuite, « Signaler un bug » avec l'identifiant kaona-frame (Frame et studio Animate).
await (async () => {
    const codes = ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv', 'ja', 'ko', 'zh'];
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
    assert.deepEqual(SUPPORTED_LANGUAGES.map((l) => l.code).sort(), [...codes].sort());

    // Frame : chaque clé dans les 15 langues, mêmes variables qu'en anglais, aucun t('…') sans entrée.
    const i18nSrc = read('src/services/i18n.js');
    const from = i18nSrc.indexOf('const KEY_TRANSLATIONS = ');
    const table = new Function(`return (${i18nSrc.slice(i18nSrc.indexOf('=', from) + 1, i18nSrc.indexOf('\n};', from))}\n})`)();
    for (const [key, entry] of Object.entries(table)) {
        assert.deepEqual(Object.keys(entry).sort(), [...codes].sort(), `${key} : 15 langues, ni plus ni moins`);
        for (const c of codes) {
            assert.ok(entry[c].trim(), `${key} vide en ${c}`);
            assert.equal(holes(entry[c]), holes(entry.en), `${key} : variables en ${c}`);
        }
    }
    const sources = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        return e.isDirectory() ? sources(p) : /\.(js|jsx)$/.test(e.name) ? [p] : [];
    });
    for (const file of sources(path.join(rootDir, 'src'))) {
        const code = fs.readFileSync(file, 'utf8');
        if (!/services\/i18n\.js'|from '\.\/i18n\.js'/.test(code)) continue;
        for (const m of code.matchAll(/(?<![\w.$])t\(\s*'([^'\n]+)'/g)) assert.ok(table[m[1]], `${path.basename(file)} : clé sans traduction ${m[1]}`);
    }

    // Studio Animate : mêmes clés partout, formulaire de bug traduit, catégories d'effets complètes.
    const cat = await import('../create/src/components/emptyheaded/i18nCatalog.js');
    const dicts = cat.UI_DICTIONARIES;
    assert.deepEqual(Object.keys(dicts).sort(), [...codes].sort());
    for (const c of codes) {
        assert.deepEqual(Object.keys(dicts[c]).sort(), Object.keys(dicts.en).sort(), `studio : clés ${c}`);
        if (c === 'en') continue;
        // Les dictionnaires sont complétés par l'anglais : on vérifie le texte, pas la seule présence.
        for (const key of ['bug.title', 'bug.subtitle', 'bug.message', 'bug.contact', 'bug.error', 'bug.sent', 'bug.useFrame']) {
            assert.notEqual(dicts[c][key], dicts.en[key], `studio : ${key} resté en anglais (${c})`);
        }
    }
    for (const map of [cat.VISUAL_CATEGORY_I18N, cat.AUDIO_CATEGORY_I18N]) {
        for (const [id, entry] of Object.entries(map)) {
            for (const c of codes) assert.ok(entry[c]?.trim(), `catégorie ${id} sans ${c}`);
        }
    }

    // `kaona:locale` : premier lancement = langue de l'OS sans rien écrire, choix gardé, ancienne clé reprise.
    const store = new Map();
    const saved = ['localStorage', 'navigator'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
    } });
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { languages: [], language: '' } });
    try {
        assert.equal(initI18n('de-DE'), 'de');
        assert.equal(store.size, 0, 'premier lancement : la préférence reste « auto », rien n’est figé');
        assert.equal(initI18n('pt_BR.UTF-8'), 'pt', 'sans choix enregistré, la langue suit l’OS');
        setLanguagePreference('ja');
        assert.equal(store.get('kaona:locale'), 'ja');
        assert.equal(initI18n('de-DE'), 'ja', 'le choix enregistré l’emporte sur l’OS');
        store.clear();
        store.set('kaona_darkroom_lang_pref_v1', 'sv');
        assert.equal(initI18n('de-DE'), 'sv');
        assert.equal(store.get('kaona:locale'), 'sv', 'ancienne clé recopiée sous kaona:locale');
    } finally {
        setLanguagePreference('auto');
        for (const [k, d] of saved) {
            if (d) Object.defineProperty(globalThis, k, d);
            else delete globalThis[k];
        }
    }

    // Rapport de bug : un seul relais, un seul identifiant.
    const bug = await import('../create/src/components/emptyheaded/bugReportApi.js');
    const relay = `${TEST_OS}/api/kaona-os/bug-report`;
    assert.equal(bug.bugReportEndpoint(), relay);
    assert.equal(bug.buildBugReportPayload({ message: 'Message assez long pour le relais.' }).payload.app, 'kaona-frame');
    const modals = read('src/ui/modals.js');
    assert.ok(modals.includes("serviceUrl('os', '/api/kaona-os/bug-report')") && modals.includes("app: 'kaona-frame'"));
    // Application de bureau : la CSP du studio ne joint pas le relais, il renvoie vers Frame.
    assert.ok(!read('src-tauri/animate-csp.json').includes('os.example.com') && !read('src-tauri/animate-csp.json').includes('/api/kaona-os'));
    assert.equal(bug.mustReportFromFrame({ kaonaCreateDesktop: { embedded: true, isDesktop: true } }), true);
    assert.equal(bug.mustReportFromFrame({ kaonaCreateDesktop: { embedded: true, isDesktop: false } }), false);
    assert.equal(bug.mustReportFromFrame({}), false);
    assert.ok(read('create/src/components/emptyheaded/BugReportModal.js').includes('mustReportFromFrame()'));
    // Langue changée dans Frame pendant que le studio est ouvert.
    assert.match(read('create/src/components/emptyheaded/i18n.js'), /addEventListener\('storage'[\s\S]{0,200}memoryPref = null/);

    passed++;
    console.log('  ✓ 72. Standards Kaona : 15 langues (Frame et studio), kaona:locale, bug report kaona-frame, studio de bureau renvoyé vers Frame, langue suivie à chaud');
})();

// Suite 73 : points restants (Immich, accès disque, DCIM, sidecars, RAW, PSD, glTF, archives).
// Les parties Rust ont leurs tests unitaires (`cargo test`) ; ici, le JS et les branchements.
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const roots = read('src-tauri/src/roots.rs');
    const files = read('src-tauri/src/files.rs');
    const host = read('src/hosts/host-tauri.js');
    const mainSrc = read('src/main.js');

    // La confirmation réseau nomme la clé ; le JS dit quand une requête la porte.
    const gates = await import('../src/hosts/tauri-gates.js');
    assert.equal(gates.requestSendsApiKey({ headers: { Accept: 'application/json', 'X-API-Key': 'k' } }), true);
    assert.equal(gates.requestSendsApiKey({ headers: [['x-api-key', 'k']] }), true);
    assert.equal(gates.requestSendsApiKey({ headers: new Headers({ 'x-api-key': 'k' }) }), true);
    assert.equal(gates.requestSendsApiKey({ headers: { Accept: 'application/json' } }), false);
    assert.equal(gates.requestSendsApiKey(undefined), false);
    assert.ok(host.includes("rawInvoke('authorize_network_origin', { url, sendsKey: requestSendsApiKey(init) })"));
    assert.ok(roots.includes('fn network_origin_prompt(') && roots.includes("clé d'API Immich sera envoyée"));

    // Le kaona-api local n'est plus dans la capability de production.
    const caps = read('src-tauri/capabilities/main.json');
    assert.ok(!caps.includes('8788'), 'capability sans localhost:8788');
    assert.ok(roots.includes('pub const DEV_ORIGINS') && roots.includes('if cfg!(debug_assertions) {\n        for origin in DEV_ORIGINS'), 'ajoutées en développement seulement');

    // Clé Immich gardée par Rust ; repli en clair signalé.
    const ss = await import('../src/db/secret-settings.js');
    assert.deepEqual(Object.keys(ss.SECRET_SETTINGS), ['kaona:session'], 'la clé Immich ne passe plus par secret_get');
    const mkStore = ({ failSecrets = false } = {}) => {
        const raw = new Map();
        const notified = [];
        const settings = ss.createSecretSettings({
            readRaw: async (k, fb) => (raw.has(k) ? JSON.parse(raw.get(k)) : fb),
            writeRaw: async (k, v) => { raw.set(k, JSON.stringify(v)); },
            secrets: {
                get: async () => { if (failSecrets) throw new Error('pas de trousseau'); return null; },
                set: async () => { if (failSecrets) throw new Error('pas de trousseau'); },
                delete: async () => { if (failSecrets) throw new Error('pas de trousseau'); },
            },
            warn: () => {},
            onSecretFallback: (k) => notified.push(k),
        });
        return { raw, notified, settings };
    };
    {
        const { raw, notified, settings } = mkStore();
        await settings.set('kaona:immich_config', { immichUrl: 'https://p.example', apiKey: 'CLE', syncScope: 'album_kaona' });
        assert.ok(!raw.get('kaona:immich_config').includes('CLE'), 'jamais la clé dans le catalogue');
        assert.deepEqual(await settings.get('kaona:immich_config'), { immichUrl: 'https://p.example', syncScope: 'album_kaona' });
        assert.deepEqual(notified, []);
        await settings.set('kaona:immich_config', { immichUrl: 'https://p.example', apiKey: 'CLE', apiKeyKeyringFallback: true });
        assert.ok(raw.get('kaona:immich_config').includes('CLE'), 'repli explicite : trousseau indisponible');
        assert.deepEqual(notified, ['kaona:immich_config'], 'repli signalé');
    }
    {
        const { raw, notified, settings } = mkStore({ failSecrets: true });
        await settings.set('kaona:session', { token: 'JETON', user: 'u' });
        assert.ok(!raw.get('kaona:session').includes('JETON'), 'P2-F2 : jamais le jeton en clair');
        assert.deepEqual(notified, ['kaona:session'], 'repli signalé');
    }
    assert.ok(mainSrc.includes("window.addEventListener('kaona:secret-fallback'"), 'avertissement affiché');
    const { createImmichClient } = await import('../src/services/immich-sync.js');
    {
        const calls = [];
        let fetched = false;
        const client = createImmichClient({
            config: { immichUrl: 'https://p.example', apiKey: 'NE-DOIT-PAS-SERVIR', hasApiKey: true },
            fetchImpl: async () => { fetched = true; throw new Error('fetch interdit'); },
            keyInUrl: false,
            rustApi: async (p, o) => { calls.push([p, o.method, o.body]); return p === '/api/albums' ? [] : { assets: { items: [] } }; },
        });
        assert.equal(client.hasCredentials(), true);
        await client.fetchCandidateAssets({ syncScope: 'favorites_only', limit: 3 });
        assert.equal(fetched, false, 'aucun fetch depuis la webview');
        assert.deepEqual(calls.map((c) => [c[0], c[1]]), [['/api/search/metadata', 'POST']]);
        assert.ok(!client.thumbnailUrl('a').includes('apiKey') && !client.originalUrl('a').includes('NE-DOIT'), 'clé absente des URL');
    }
    const secretStore = read('src-tauri/src/secret_store.rs');
    assert.ok(/const FRONTEND_ALLOWED: &\[&str\] = &\["kaona-session-token"\];/.test(secretStore), 'secret_get sans la clé Immich');
    for (const cmd of ['immich_api', 'immich_credentials_status']) {
        assert.ok(read('src-tauri/build.rs').includes(`"${cmd}"`) && caps.includes(`allow-${cmd.replace(/_/g, '-')}`), `commande ${cmd} déclarée`);
    }
    assert.ok(roots.includes('pub fn immich_api_path_ok(') && roots.includes('IMMICH_API_MAX_BYTES'));
    const modals = read('src/ui/modals.js');
    assert.ok(modals.includes('id="immich-forget-key-chk"') && modals.includes('Clé enregistrée dans le trousseau'), 'champ de clé sans la clé');

    // Version web documentée.
    assert.ok(read('src/db/local-db.js').includes("documentée ici : la version web n'a pas"), 'secrets du web documentés');

    // Confirmation seulement après un geste, jamais pour l'écriture XMP de fond, et dans le mode demandé.
    assert.equal(gates.accessPromptAllowed({}), true, 'sans API userActivation : comme avant');
    assert.equal(gates.accessPromptAllowed({ userActivation: { hasBeenActive: true } }), true);
    assert.equal(gates.accessPromptAllowed({ userActivation: { hasBeenActive: false } }), false, 'aucun clic depuis le lancement');
    assert.equal(gates.accessPromptAllowed({ allowPrompt: false, userActivation: { hasBeenActive: true } }), false, 'tâche de fond');
    assert.ok(host.includes("invoke('write_xmp_sidecar', { photoPath, xmpText }, { allowPrompt: !background })"));
    assert.ok(mainSrc.includes('writeXmpSidecar(photo.filePath, buildXmpStringForPhoto(photo), { background: true })'), 'XMP automatique en tâche de fond');
    assert.ok(roots.includes('roots.grant_dir(&app, &grant, write, "user-confirmed")') && !roots.includes('roots.grant_dir(&app, &grant, true, "user-confirmed")'), 'mode demandé seulement');

    // Branchements Rust (tests unitaires dans files.rs et roots.rs).
    assert.ok(files.includes('move_source_removal(roots.is_allowed(&src_resolved, Access::Write), roots.in_dcim_session(&src_resolved))'), 'source effacée seulement avec le droit d’écrire, ou depuis une carte DCIM');
    assert.ok(files.includes('MoveSourceRemoval::Trash => trash::delete(path).is_ok()'), 'corbeille hors DCIM');
    assert.ok(files.includes('roots.grant_session_file(&app, Path::new(p), true, "recent-psd")') && !files.includes('roots.grant_file(&app, Path::new(p), true, "recent-psd")'), 'PSD récents pour la session');
    assert.ok(files.includes('dcim_inside_mount(&mount, &d)') && files.includes('if !dcim_drive_type_ok(windows_drive_type(&drive))'), 'DCIM');
    assert.ok(read('src-tauri/src/open_files.rs').includes('roots.grant_open_with(app, Path::new(p))'), 'open-with');
    assert.ok(files.includes('write_export_sidecar(&out_path, xmp.as_bytes())') && !files.includes('let xmp_path = out_path.with_extension("xmp");'), 'le sidecar d’un export n’écrase jamais un .xmp existant');

    // Plafond RAW avant le dématriçage.
    const raw = read('src-tauri/src/raw_sensor.rs');
    assert.ok(raw.includes('pub const RAW_MAX_PIXELS: u64 = 250_000_000;') && raw.includes('tiff_declared_max_dims(raw_source.buf())') && raw.includes('drop(rawimage);'), 'plafond RAW avant le dématriçage');

    // PSD (nombre et total des calques), glTF (triangles placés), archives (budget, forme).
    const psd = await import('../src/studio/psd-codec.js');
    assert.equal(psd.assertPsdLayerBudget([{ width: 100, height: 100, maskBounds: { width: 10, height: 10 } }]), 10_100);
    assert.throws(() => psd.assertPsdLayerBudget(Array.from({ length: 5 }, () => ({ width: 9000, height: 9000 }))), /trop lourds/);
    assert.throws(() => psd.assertPsdLayerBudget([{ width: 10, height: 10, maskBounds: { width: 70000, height: 1 } }]), /masque/);
    assert.equal(psd.psdLayerDataAvailable({ chDefs: [{ clen: 10 }, { clen: 10 }] }, 100, 120), true);
    assert.equal(psd.psdLayerDataAvailable({ chDefs: [{ clen: 10 }, { clen: 11 }] }, 100, 120), false);
    {
        // PSD réel de 5 calques de 1 px dont les rectangles annoncent ensuite 9 500 × 9 500 (90 Mpx,
        // sous le plafond par calque) : 451 Mpx en tout dépassent 400 Mpx, refusés sans rien allouer.
        const px = new Uint8Array(4).fill(200);
        const layer = (n) => ({ name: n, kind: 'raster', width: 1, height: 1, opacity: 1, visible: true, blendMode: 'source-over', rgba: px });
        const bytes = psd.encodePsdDocument({ width: 1, height: 1, compositeRgba: px, layers: ['a', 'b', 'c', 'd', 'e'].map(layer) });
        const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let patched = 0;
        for (let i = 64; i + 8 <= bytes.length; i++) {
            if (String.fromCharCode(...bytes.subarray(i, i + 8)) === '8BIMnorm' && dv.getUint16(i - 26) === 4) {
                dv.setInt32(i - 34, 9_500); // bottom
                dv.setInt32(i - 30, 9_500); // right
                patched++;
            }
        }
        assert.equal(patched, 5);
        assert.throws(() => psd.decodePsdDocument(bytes), /trop lourds/, 'budget cumulé vérifié avant allocation');
    }
    assert.equal(psd.PSD_MAX_LAYERS, 8000);
    const m3d = await import('../create/src/components/emptyheaded/model3dEngine.js');
    const scene = (nodes) => ({
        accessors: [{ count: 3_000_000 }, { count: 3_000_000 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
        nodes: Array.from({ length: nodes }, () => ({ mesh: 0 })),
        scenes: [{ nodes: Array.from({ length: nodes }, (_, i) => i) }],
    });
    assert.equal(m3d.countGltfSceneTriangles(scene(5)), 5_000_000);
    assert.ok(m3d.countGltfSceneTriangles(scene(6)) > m3d.MODEL3D_MAX_TRIANGLES, 'instances comptées');
    assert.ok(read('create/src/components/emptyheaded/model3dEngine.js').includes('if (sceneTriangles > MODEL3D_MAX_TRIANGLES) {'));
    const arch = await import('../create/src/components/emptyheaded/projectArchive.js');
    assert.equal(arch.MAX_INFLATED_BYTES_PER_ARCHIVE, 256 * 1024 * 1024);
    assert.throws(() => arch.validateArchiveShape([], null), /project\.json/);
    assert.throws(() => arch.validateArchiveShape(null, null), /project\.json/);
    const shaped = arch.validateArchiveShape({ v: 1 }, {
        mediaIndex: [{ zipPath: 'media/a.png', layerId: 'l1', fileName: 'a.png' }, null, 'x', { zipPath: 42 }, { zipPath: 'm/b', layerId: { evil: 1 } }],
        audioIndex: 'pas un tableau',
        thumbPath: { x: 1 },
    });
    assert.deepEqual(shaped.manifest.mediaIndex.map((i) => [i.zipPath, i.layerId]), [['media/a.png', 'l1'], ['m/b', undefined]]);
    assert.deepEqual(shaped.manifest.audioIndex, []);
    assert.equal(shaped.manifest.thumbPath, undefined);

    passed++;
    console.log('  ✓ 73. Audit 02/12, P2 restants : texte de la clé Immich, kaona-api local hors production, clé Immich gardée par Rust, repli du trousseau signalé, web documenté, confirmations après un geste et dans le mode demandé, déplacer vers la corbeille, accès d’office réduits, sidecar d’export sans écrasement, plafonds RAW, PSD, glTF et archives');
})();

// 74. Connexion par le navigateur et standards de la suite : logo dans la
// sidebar, thème teinté du logo, sidebar large, icône « Mise à jour disponible », zone de notification,
// démarrer réduit, fermer en arrière-plan, Dock macOS, rôle d'administrateur et aperçu standard.
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const bsi = await import('../src/kaona-client/browser-sign-in.js');
    assert.equal(bsi.APP_ID, 'kaona-frame');
    assert.equal(bsi.approvalUrl('ABCD-EFGH', 'fr'), 'https://www.example.com/id/approve?lang=fr#code=ABCD-EFGH', 'code dans le fragment, hors journaux');
    assert.equal(bsi.approvalUrl('ABCD-EFGH', 'ja'), 'https://www.example.com/id/approve#code=ABCD-EFGH', 'page en anglais par défaut');

    // Harnais : horloge et minuteurs à la main, réseau simulé.
    const makeHarness = (responses) => {
        let clock = 1_000_000;
        const timers = [];
        const calls = [];
        const opened = [];
        const revoked = [];
        const sessions = [];
        let changes = 0;
        const flow = bsi.createBrowserSignIn({
            request: async (method, route, body) => {
                calls.push({ method, route, body });
                const next = responses.shift();
                if (typeof next === 'function') return next();
                if (next instanceof Error) throw next;
                return next;
            },
            openExternal: async (url) => { opened.push(url); },
            deviceName: () => 'Kaona Frame (Windows)',
            onSession: async (s) => { sessions.push(s); },
            revoke: async (tok) => { revoked.push(tok); },
            onChange: () => { changes++; },
            now: () => clock,
            setTimer: (fn, ms) => { const t = { fn, ms }; timers.push(t); return t; },
            clearTimer: (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); },
        });
        const tick = async (advance = 0) => {
            clock += advance;
            const t = timers.shift();
            if (t) await t.fn();
            await new Promise((r) => setTimeout(r, 0));
        };
        return { flow, calls, opened, revoked, sessions, timers, tick, get changes() { return changes; } };
    };
    const httpErr = (status) => Object.assign(new Error(`HTTP ${status}`), { status });
    const POLL = 'p'.repeat(32);

    // Chemin nominal : app "kaona-frame", code affiché pendant toute l'attente, jeton remis une fois.
    {
        const h = makeHarness([
            { code: 'abcdefgh', pollToken: POLL, interval: 2 },
            { pending: true },
            { token: 'tok-1', user: { id: 'u1', handle: 'ana' }, expiresAt: 1 },
        ]);
        assert.deepEqual(await h.flow.start('fr'), { ok: true });
        assert.deepEqual(h.calls[0], { method: 'POST', route: '/v1/auth/device-code', body: { device: 'Kaona Frame (Windows)', app: 'kaona-frame' } });
        assert.equal(h.opened[0], 'https://www.example.com/id/approve?lang=fr#code=ABCD-EFGH');
        let st = h.flow.getState();
        assert.equal(st.code, 'ABCD-EFGH', 'code à 8 caractères affiché, tiret posé');
        assert.ok(st.waiting && st.browserOpened === true);
        assert.ok(!JSON.stringify(st).includes(POLL), 'le pollToken ne sort jamais du module');
        assert.equal(h.timers[0].ms, 2000);
        await h.tick();
        assert.deepEqual(h.calls[1], { method: 'POST', route: '/v1/auth/device-code/poll', body: { pollToken: POLL } });
        assert.equal(h.flow.getState().code, 'ABCD-EFGH', 'code toujours affiché pendant l’attente');
        await h.tick();
        assert.equal(h.sessions.length, 1);
        assert.equal(h.sessions[0].token, 'tok-1');
        st = h.flow.getState();
        assert.ok(!st.waiting && st.code === null && st.error === null, 'fin de l’attente');
        assert.equal(h.timers.length, 0, 'plus de sondage après la session');
    }
    // 404 / 410 : code expiré ou déjà utilisé, l'attente s'arrête.
    for (const status of [404, 410]) {
        const h = makeHarness([{ code: 'ABCD-EFGH', pollToken: POLL, interval: 3 }, httpErr(status)]);
        await h.flow.start('en');
        await h.tick();
        assert.equal(h.flow.getState().error, 'expired', `${status} → expiré`);
        assert.equal(h.timers.length, 0);
    }
    // 429 et panne passagère : on continue, plus lentement pour 429.
    {
        const h = makeHarness([{ code: 'ABCD-EFGH', pollToken: POLL, interval: 3 }, httpErr(429), httpErr(503), { pending: true }]);
        await h.flow.start('en');
        await h.tick();
        assert.equal(h.timers[0].ms, 15000, '429 : intervalle × 5');
        await h.tick();
        assert.equal(h.timers[0].ms, 3000, '503 : on réessaie');
        assert.equal(h.flow.getState().error, null);
    }
    // Délai de 5 minutes compté ici.
    {
        const h = makeHarness([{ code: 'ABCD-EFGH', pollToken: POLL, interval: 3 }]);
        await h.flow.start('en');
        await h.tick(bsi.CODE_TTL_MS);
        assert.equal(h.flow.getState().error, 'expired');
        assert.equal(h.calls.length, 1, 'aucun sondage après l’expiration');
    }
    // Annulation pendant une requête : la session arrivée est révoquée, jamais adoptée.
    {
        let release;
        const pending = new Promise((r) => { release = r; });
        const h = makeHarness([{ code: 'ABCD-EFGH', pollToken: POLL, interval: 2 }, () => pending]);
        await h.flow.start('en');
        const polling = h.tick();
        h.flow.cancel();
        release({ token: 'tok-late', user: { id: 'u1' } });
        await polling;
        await new Promise((r) => setTimeout(r, 0));
        assert.deepEqual(h.revoked, ['tok-late']);
        assert.equal(h.sessions.length, 0);
        assert.equal(h.flow.getState().waiting, false);
    }
    // Réponses invalides : code hors alphabet ou pollToken absent → indisponible, rien d'ouvert.
    {
        const h = makeHarness([{ code: 'ABCD-EFG0', pollToken: POLL }]);
        await h.flow.start('en');
        assert.equal(h.flow.getState().error, 'unavailable');
        assert.equal(h.opened.length, 0, 'aucune URL douteuse confiée au système');
        const h2 = makeHarness([httpErr(429)]);
        await h2.flow.start('en');
        assert.equal(h2.flow.getState().error, 'rate_limited');
    }
    // Sans navigateur par défaut : le code reste affiché pour la saisie à la main.
    {
        const h = makeHarness([{ code: 'ABCD-EFGH', pollToken: POLL }]);
        const flow = bsi.createBrowserSignIn({
            request: async () => ({ code: 'ABCD-EFGH', pollToken: POLL }),
            openExternal: async () => { throw new Error('no browser'); },
            deviceName: () => 'x', onSession: () => {}, revoke: async () => {},
            setTimer: () => ({}), clearTimer: () => {},
        });
        await flow.start('en');
        assert.equal(flow.getState().browserOpened, false);
        assert.equal(flow.getState().code, 'ABCD-EFGH');
        void h;
    }

    // Client : routes limitées, jeton dans le trousseau (`kaona:session` → secret_store.rs), révocation serveur.
    const kc = await import('../src/kaona-client/index.js');
    const secrets = await import('../src/db/secret-settings.js');
    assert.equal(secrets.SECRET_SETTINGS['kaona:session'].name, 'kaona-session-token', 'jeton rangé dans le trousseau');
    const store = new Map();
    const db = { settings: { get: async (k, f = null) => (store.has(k) ? store.get(k) : f), set: async (k, v) => { store.set(k, v); } } };
    const fetched = [];
    const fetchImpl = async (url, init) => {
        fetched.push({ url, init });
        if (url.endsWith('/v1/auth/me')) {
            return { ok: false, status: 401, json: async () => ({ error: 'session revoked' }) };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };
    const client = kc.createKaonaClient({ db, baseUrl: kc.defaultKaonaApiUrl(), fetchImpl });
    await client.load();
    await assert.rejects(client.request('POST', '/v1/me/presets', {}), /Route refusée/);
    await assert.rejects(client.request('GET', '/v1/auth/device-code', {}), /Route refusée/);
    await client.adoptSession({ token: 'tok-9', user: { id: 'u9', handle: 'bo' } });
    assert.equal(store.get('kaona:session').token, 'tok-9');
    let lost = 0;
    client.setSessionLostHandler(() => { lost++; });
    await assert.rejects(client.fetchAuthMe());
    assert.equal(client.isSignedIn(), false, 'session retirée côté serveur : déconnecté');
    assert.equal(lost, 1, 'l’interface est prévenue');
    assert.equal(store.get('kaona:session'), null);
    await client.revokeToken('tok-late');
    const revokeCall = fetched.find((c) => c.url.endsWith('/v1/auth/logout'));
    assert.equal(revokeCall.init.headers.Authorization, 'Bearer tok-late');
    assert.equal(kc.readIsAdmin({ user: { isAdmin: true } }), true);
    assert.equal(kc.readIsAdmin({ isAdmin: true }), true);
    assert.equal(kc.readIsAdmin({ isAdmin: 'true' }), false, 'seul true compte');
    assert.equal(kc.readIsAdmin(null), false);
    const clientSrc = read('src/kaona-client/index.js');
    assert.ok(!/startDeviceSignIn|pollDeviceSignIn|pollToken|importSession/.test(clientSrc), 'P2-F1 / F3 : un seul moteur de code d’appareil, plus d’import de session');
    assert.ok(!/pollToken/.test(read('src/main.js')), 'main.js ne voit jamais le pollToken');

    // Interface : 15 langues pour chaque nouvelle clé, aucun émoji.
    const i18n = await import('../src/services/i18n.js');
    const keys = ['kaonaId.browser.title', 'kaonaId.browser.desc', 'kaonaId.browser.waiting', 'kaonaId.browser.codeHint', 'kaonaId.browser.noBrowser',
        'kaonaId.browser.reopen', 'kaonaId.browser.cancel', 'kaonaId.browser.error.expired', 'kaonaId.browser.error.unavailable',
        'kaonaId.browser.error.rate_limited', 'kaonaId.browser.error.failed', 'kaonaId.browser.signedIn', 'kaonaId.orEmail', 'kaonaId.sessionLost',
        'settings.window.section', 'settings.startMinimized', 'settings.closeToTray', 'settings.hideDock', 'settings.window.trayHint',
        'tray.show', 'tray.quit', 'update.available', 'settings.admin.section', 'settings.previewNonAdmin', 'settings.previewNonAdmin.desc', 'account.admin'];
    const emoji = /\p{Extended_Pictographic}/u;
    for (const key of keys) {
        for (const { code } of i18n.SUPPORTED_LANGUAGES) {
            const v = i18n.t(key, { page: 'p', version: '9', name: 'n' }, code);
            assert.ok(v && v !== key, `${key} manque en ${code}`);
            assert.ok(!emoji.test(v), `${key} (${code}) sans émoji`);
        }
    }
    const modals = read('src/ui/modals.js');
    const block = modals.slice(modals.indexOf('export function renderBrowserSignInHtml'), modals.indexOf(' * Modale Compte Kaona ID + Synchronisation'));
    assert.ok(block.includes('id="kaona-browser-code"') && !emoji.test(block), 'bloc navigateur : code affiché, sans émoji');
    assert.ok(!modals.includes("'📱'") && !modals.includes('🔑 Compte Kaona ID'), 'fenêtre Kaona ID et Paramètres sans émoji');
    assert.ok(!modals.includes('placeholder="someone@example.com"'), 'pas d’adresse personnelle en exemple');
    const html = modals.includes('renderBrowserSignInHtml') && (await import('../src/ui/modals.js')).renderBrowserSignInHtml;
    const waitingHtml = html({ waiting: true, code: 'ABCD-EFGH', page: 'www.example.com/id/approve', browserOpened: false, error: null });
    assert.ok(waitingHtml.includes('ABCD-EFGH') && waitingHtml.includes('kaona-browser-cancel-btn') && waitingHtml.includes('kaona-browser-reopen-btn'));
    const errHtml = html({ waiting: false, code: null, error: 'expired' });
    assert.ok(errHtml.includes('kaona-browser-signin-btn') && errHtml.includes('role="alert"'));

    // Capability : aucun hôte dans le dépôt. Les permissions à portée (ouverture de liens, HTTP) viennent
    // de la capacité que build.rs génère depuis les adresses configurées ; sans elles, tout est refusé.
    const cap = JSON.parse(read('src-tauri/capabilities/main.json'));
    assert.ok(!cap.permissions.some((p) => p.identifier === 'opener:allow-open-url' || p.identifier === 'http:default'), 'main.json : pas de permission à portée réseau');
    assert.ok(!read('src-tauri/capabilities/main.json').includes('https://'), 'main.json : aucun hôte écrit en dur');
    const bRs = read('src-tauri/build.rs');
    assert.ok(bRs.includes('VITE_KAONA_API') && bRs.includes('services.generated.json') && bRs.includes('/id/approve*'), 'build.rs génère la capacité des hôtes configurés');
    assert.ok(bRs.includes('rerun-if-changed') && bRs.includes('rerun-if-env-changed'), 'build.rs relance la compilation quand la configuration change');
    assert.ok(read('.gitignore').includes('src-tauri/capabilities/services.generated.json') && read('.gitignore').includes('.env.local'), 'fichiers locaux ignorés par git');
    for (const cmd of ['get-window-behavior', 'set-window-behavior', 'set-tray-labels']) assert.ok(cap.permissions.includes(`allow-${cmd}`), cmd);
    const buildRs = read('src-tauri/build.rs');
    for (const cmd of ['get_window_behavior', 'set_window_behavior', 'set_tray_labels']) assert.ok(buildRs.includes(`"${cmd}"`), cmd);

    // Fenêtre : créée cachée, affichée par Rust sauf démarrage réduit ; icône de notification.
    const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
    assert.equal(conf.app.windows[0].visible, false);
    assert.equal(conf.app.windows[0].backgroundColor, '#0b0d15', 'fond de fenêtre du thème teinté');
    assert.ok(read('src-tauri/Cargo.toml').includes('"tray-icon"'));
    const wb = read('src-tauri/src/window_behavior.rs');
    const lib = read('src-tauri/src/lib.rs');
    assert.ok(wb.includes('api.prevent_close()') && wb.includes('behavior.close_to_tray'), 'fermer garde en arrière-plan');
    assert.ok(wb.includes('set_dock_visibility') && wb.includes('let _ = win.hide();'), 'Dock macOS : Réduire cache la fenêtre au lieu de la réduire');
    assert.ok(wb.includes('behavior.start_minimized && state.tray_ready() && !opening_files'), 'démarrer réduit seulement avec une icône pour rouvrir, jamais pour une ouverture de fichier');
    assert.ok(lib.includes('window_behavior::mark_quitting(_app);'), 'Cmd+Q et sortie de l’app : vraie fermeture');
    assert.equal((lib.match(/window_behavior::show_main\(/g) || []).length, 3, 'second lancement, Dock et fichier ouvert rouvrent la fenêtre');
    assert.ok(wb.includes('icon_as_template(true)') && wb.includes('menubar-template.png'), 'barre des menus macOS : pictogramme monochrome');
    assert.ok(lib.includes('window_behavior::show_main(app);'), 'second lancement : la fenêtre cachée revient');

    // Mise à jour : icône à côté de Réduire, vérification de fond.
    const upd = await import('../src/services/update-check.js');
    assert.equal(upd.isNewerVersion('2.10.0', '2.9.9'), true);
    assert.equal(upd.isNewerVersion('2.4.1', '2.4.1'), false);
    assert.equal(upd.isNewerVersion('2.4.0', '2.4.1'), false);
    const okFetch = (body) => async () => ({ ok: true, json: async () => body });
    let res = await upd.fetchFrameUpdate({ fetchFn: okFetch({ updateAvailable: true, latestVersion: '9.0.0', platforms: { 'windows-x86_64': { url: 'https://api.example.com/v1/updates/darkroom/files/x.exe', signature: `sha256:${'a'.repeat(64)}` } } }), os: 'windows', version: '2.4.1' });
    assert.ok(res.ok && res.updateAvailable && res.sha256 === 'a'.repeat(64) && res.downloadUrl.endsWith('x.exe'));
    res = await upd.fetchFrameUpdate({ fetchFn: okFetch({ updateAvailable: true, latestVersion: '2.4.1' }), os: 'windows', version: '2.4.1' });
    assert.equal(res.updateAvailable, false, 'jamais une version égale');
    res = await upd.fetchFrameUpdate({ fetchFn: async () => { throw new Error('offline'); }, os: 'macos', version: '2.4.1' });
    assert.equal(res.ok, false);
    const main = read('src/main.js');
    const shell74 = await import('../src/ui/app-shell.js');
    const winHtml = shell74.renderWindowControlsHtml({ os: 'windows', updateHtml: main.slice(main.indexOf('<button type="button" class="k-winbtn k-winbtn--update" id="win-update-btn"'), main.indexOf('</button>', main.indexOf('id="win-update-btn"')) + 9) });
    assert.ok(winHtml.includes('id="win-update-btn"') && winHtml.indexOf('id="win-update-btn"') < winHtml.indexOf('id="win-minimize-btn"'), 'icône juste avant Réduire');
    const topbar = winHtml.slice(winHtml.indexOf('id="win-update-btn"'), winHtml.indexOf('id="win-minimize-btn"'));
    assert.ok(topbar.includes('<svg') && !emoji.test(topbar), 'icône SVG, sans émoji');

    // Logo en tête de la barre latérale de la coque (plus dans les panneaux gauches), thème teinté.
    assert.ok(main.includes('<div class="k-nav__brand" data-window-drag>${renderBrandHtml(\'k-nav__logo\')}</div>'), 'logo en tête de la barre latérale');
    assert.ok(!main.includes('renderSidebarBrandHtml'), 'plus de logo dans les panneaux gauches');
    assert.ok(main.includes('<img class="brand__dot" src="/kaona-darkroom-icon.png"'), 'logo en image');
    const graphite = read('src/styles/frame-graphite.css');
    const aura = graphite.slice(graphite.lastIndexOf('html[data-theme="aura"] {'));
    assert.ok(aura.includes('--g-bg: #0b0d15;') && aura.includes('--g-surface-1: #10131d;'), 'base sombre teintée du bleu du logo');
    assert.ok(graphite.includes('grid-template-columns: 9px 300px 1fr 296px 9px;'), 'sidebar gauche à 300 px');

    // Administrateur : rôle de /v1/auth/me, aperçu standard dans kaona:previewNonAdmin, Immich pour tous.
    assert.ok(main.includes("localStorage.getItem('kaona:previewNonAdmin') === '1'") && main.includes("localStorage.setItem('kaona:previewNonAdmin'"));
    assert.ok(main.includes('return state.isKaonaAdmin === true && state.previewNonAdmin !== true;'));
    assert.ok(modals.includes('${isAdmin ? `') && modals.includes('id="settings-preview-non-admin-chk"'), 'bascule réservée aux administrateurs');
    assert.ok(!/data-admin-only[^>]*settings-open-immich-btn|settings-open-immich-btn[^>]*data-admin-only/.test(modals), 'Immich reste accessible à tous');
    assert.ok(main.includes("browserSignIn: kaonaBaseUrlKind(state.kaonaBaseUrl) === 'official' ? getBrowserSignIn() : null,"), 'navigateur : serveur officiel seulement');
    assert.ok(main.includes('afterKaonaSignIn().catch(() => {});') && !main.includes('await afterKaonaSignIn();'), 'fin de l’attente affichée sans attendre la synchro');

    passed++;
    console.log('  ✓ 74. Connexion par le navigateur (app kaona-frame, code affiché, pollToken en mémoire, 404/410/429, annulation, session retirée), logo dans la sidebar, thème teinté, icône de mise à jour, zone de notification, démarrer réduit, fermer en arrière-plan, Dock macOS, rôle admin et aperçu standard');
})();

// 75. appairage rapide sur le moteur du code
// d'appareil (session arrivée après l'annulation fermée côté serveur), session en mémoire seulement
// sans trousseau, déconnexion qui dit son échec, plus d'importSession, approbation selon la session.
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const kc = await import('../src/kaona-client/index.js');
    const bsi = await import('../src/kaona-client/browser-sign-in.js');
    const ss = await import('../src/db/secret-settings.js');
    const ui = await import('../src/ui/modals.js');
    const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); };
    const POLL = 'p'.repeat(32);
    const reply = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });

    // Vrai client HTTP, faux réseau : `routes[chemin]` répond.
    const makeClient = (routes) => {
        const writes = [];
        const store = new Map();
        const db = { settings: { get: async (k, f = null) => (store.has(k) ? store.get(k) : f), set: async (k, v) => { writes.push([k, v]); store.set(k, v); } } };
        const fetched = [];
        const client = kc.createKaonaClient({
            db,
            baseUrl: kc.defaultKaonaApiUrl(),
            fetchImpl: async (url, init) => {
                const route = url.slice(kc.defaultKaonaApiUrl().length);
                fetched.push({ route, init });
                return routes[route] ? routes[route]() : reply({ ok: true });
            },
        });
        return { client, store, writes, fetched };
    };

    // Faux DOM, juste ce que la fenêtre Kaona ID utilise : les boutons présents dans le HTML sont cliquables.
    let backdrop = null;
    const makeBackdrop = () => {
        const node = {
            innerHTML: '', listeners: {}, byId: new Map(), isConnected: false,
            addEventListener(type, fn) { this.listeners[type] = fn; },
            querySelector(sel) {
                const id = sel.slice(1);
                if (!this.innerHTML.includes(`id="${id}"`)) return null;
                if (!this.byId.has(id)) this.byId.set(id, { value: '', handlers: [], dataset: {}, addEventListener(_t, fn) { this.handlers.push(fn); } });
                return this.byId.get(id);
            },
            querySelectorAll() { return []; },
            remove() { this.isConnected = false; if (backdrop === this) backdrop = null; },
        };
        return node;
    };
    const previousDocument = globalThis.document;
    globalThis.document = {
        getElementById: () => backdrop,
        createElement: makeBackdrop,
        body: { appendChild(node) { node.isConnected = true; backdrop = node; } },
    };
    const click = async (id) => {
        const el = backdrop?.querySelector(`#${id}`);
        assert.ok(el, `bouton ${id} absent`);
        for (const fn of el.handlers) await fn({ target: el });
        await flush();
    };

    try {
        // P2-F1 : chaque façon de quitter pendant un sondage ferme la session qui arrive ensuite.
        const exits = {
            'Annuler': () => click('kaona-cancel-pairing-btn'),
            'croix': () => click('modal-close-btn'),
            'Fermer': () => click('modal-done-btn'),
            'clic sur le fond': async () => { backdrop.listeners.click({ target: backdrop }); await flush(); },
            'autre fenêtre ouverte': async () => { ui.closeActiveModal(); await flush(); },
            'connexion par e-mail': async () => {
                backdrop.querySelector('#kaona-email-input').value = 'demo@example.com';
                await click('kaona-send-code-btn');
                backdrop.querySelector('#kaona-code-input').value = '123456';
                await click('kaona-verify-code-btn');
            },
        };
        for (const [label, leave] of Object.entries(exits)) {
            let release;
            const late = new Promise((r) => { release = r; });
            const { client, store, writes, fetched } = makeClient({
                '/v1/auth/device-code': () => reply({ code: 'ABCD-EFGH', pollToken: POLL, interval: 2 }),
                '/v1/auth/device-code/poll': () => late,
                '/v1/auth/magic-link/verify': () => reply({ token: 'tok-email', user: { id: 'u2' } }),
            });
            await client.load();
            const timers = [];
            const listeners = new Set();
            const opened = [];
            const pairing = bsi.createBrowserSignIn({
                request: (m, r, b) => client.request(m, r, b),
                openExternal: async (u) => { opened.push(u); throw new Error('sans navigateur'); },
                deviceName: () => 'Kaona Frame (Windows)',
                onSession: (res) => client.adoptSession(res),
                revoke: (tok) => client.revokeToken(tok),
                onChange: () => { for (const fn of [...listeners]) fn(); },
                setTimer: (fn) => { timers.push(fn); return fn; },
                clearTimer: (fn) => { const i = timers.indexOf(fn); if (i >= 0) timers.splice(i, 1); },
            });
            ui.openKaonaIdModal({
                kaonaClient: client,
                pairingSignIn: pairing,
                subscribeBrowserSignIn: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
                showToast: () => {},
            });
            await click('kaona-start-pairing-btn');
            assert.ok(backdrop.innerHTML.includes('ABCD-EFGH'), 'code affiché, la fenêtre redessinée garde l’attente');
            assert.ok(!backdrop.innerHTML.includes(POLL), 'le pollToken n’atteint jamais l’interface');
            assert.equal(timers.length, 1);
            timers.shift()();
            await flush();
            await leave();
            assert.equal(pairing.getState().waiting, false, `${label} : attente abandonnée`);
            release(reply({ token: 'tok-late', user: { id: 'u1' } }));
            await flush();
            const logout = fetched.filter((c) => c.route === '/v1/auth/logout');
            assert.equal(logout.length, 1, `${label} : session fermée côté serveur`);
            assert.equal(logout[0].init.headers.Authorization, 'Bearer tok-late');
            // Seule la connexion par e-mail laisse une session : la sienne, jamais celle arrivée en retard.
            const expected = label === 'connexion par e-mail' ? 'tok-email' : undefined;
            assert.equal(client.isSignedIn(), Boolean(expected), `${label} : session tardive jamais adoptée`);
            assert.equal(store.get('kaona:session')?.token, expected);
            assert.ok(!writes.some(([, v]) => v?.token === 'tok-late'), 'jamais écrite');
            assert.equal(timers.length, 0, 'plus aucun sondage');
            ui.closeActiveModal();
        }

        // P2-F3 : l'écran d'approbation n'est proposé qu'à une session qui peut approuver.
        {
            const { client } = makeClient({});
            await client.load();
            await client.adoptSession({ token: 't', user: { id: 'u', handle: 'a' } });
            assert.equal(client.canApproveDevices(), false, 'session d’appli');
            ui.openKaonaIdModal({ kaonaClient: client, showToast: () => {} });
            assert.ok(!backdrop.innerHTML.includes('id="kaona-start-approve-btn"'), 'plus de bouton qui finit en 403');
            ui.closeActiveModal();
        }
        {
            const { client } = makeClient({
                '/v1/auth/magic-link/verify': () => reply({ token: 't', user: { id: 'u', handle: 'a' } }),
                '/v1/auth/device-code/lookup': () => reply({ device: 'Mac', requesterCountry: 'JP', sameCountry: false, sameNetwork: false }),
                '/v1/auth/device-code/approve': () => reply({ error: 'session complète requise', code: 'app_scope', app: 'kaona-frame' }, 403),
            });
            await client.load();
            await client.verify({ email: 'demo@example.com', code: '123456' });
            assert.equal(client.canApproveDevices(), true, 'session par code e-mail : complète');
            const toasts = [];
            ui.openKaonaIdModal({ kaonaClient: client, showToast: (m) => toasts.push(m) });
            await click('kaona-start-approve-btn');
            backdrop.querySelector('#kaona-approve-code-input').value = 'ABCD-EFGH';
            await click('kaona-lookup-approve-btn');
            assert.ok(/Japan|Japon/.test(backdrop.innerHTML), 'pays de la demande affiché');
            assert.equal((backdrop.innerHTML.match(/role="alert"/g) || []).length, 2, 'autre pays et autre réseau signalés');
            await click('kaona-confirm-approve-btn');
            assert.equal(client.canApproveDevices(), false, '403 app_scope retenu');
            assert.ok(!backdrop.innerHTML.includes('id="kaona-start-approve-btn"') && !toasts.length, 'expliqué dans la fenêtre');
            ui.closeActiveModal();
        }
        assert.equal(ui.renderApproveOriginHtml({ sameNetwork: null, requesterCountry: null }), '');
        assert.ok(!ui.renderApproveOriginHtml({ requesterCountry: '<img>' }), 'pays vérifié avant affichage');
    } finally {
        ui.closeActiveModal();
        globalThis.document = previousDocument;
    }

    // P2-F3 : la déconnexion jette toujours le jeton et dit si le serveur n'a pas fermé la session.
    for (const [status, revoked] of [[200, true], [401, true], [503, false], ['hors ligne', false]]) {
        const { client, store } = makeClient({
            '/v1/auth/logout': () => { if (status === 'hors ligne') throw new Error('offline'); return reply({}, status); },
        });
        let lost = 0;
        client.setSessionLostHandler(() => { lost++; });
        await client.load();
        await client.adoptSession({ token: 't', user: { id: 'u' } });
        assert.deepEqual(await client.signOut(), { revoked }, `logout ${status}`);
        assert.equal(client.isSignedIn(), false);
        assert.equal(store.get('kaona:session'), null);
        assert.equal(lost, 0, 'une déconnexion voulue n’est pas une session perdue');
    }
    assert.equal(typeof kc.createKaonaClient({ db: {}, baseUrl: '' }).importSession, 'undefined');

    // P2-F2 : sans trousseau, la session vit en mémoire ; le jeton n'est jamais écrit.
    {
        const raw = new Map([['kaona:session', { token: 'ANCIEN-EN-CLAIR', user: 'u' }]]);
        const written = [];
        const notified = [];
        const down = async () => { throw new Error('pas de trousseau'); };
        const mk = () => ss.createSecretSettings({
            readRaw: async (k, f) => (raw.has(k) ? raw.get(k) : f),
            writeRaw: async (k, v) => { written.push(JSON.stringify(v)); raw.set(k, v); },
            secrets: { get: down, set: down, delete: down },
            warn: () => {},
            onSecretFallback: (k) => notified.push(k),
        });
        const first = mk();
        // Ancienne valeur en clair, migration impossible : elle quitte le disque et reste utilisable.
        assert.equal((await first.get('kaona:session')).token, 'ANCIEN-EN-CLAIR');
        assert.equal(raw.get('kaona:session'), null);
        assert.equal((await first.get('kaona:session')).token, 'ANCIEN-EN-CLAIR', 'gardée pour ce lancement');
        await first.set('kaona:session', { token: 'NOUVEAU', user: 'v' });
        assert.deepEqual(await first.get('kaona:session'), { token: 'NOUVEAU', user: 'v' });
        assert.ok(written.every((w) => !w.includes('NOUVEAU') && !w.includes('ANCIEN')), 'aucun jeton écrit');
        assert.equal(await mk().get('kaona:session'), null, 'au lancement suivant : à reconnecter');
        assert.ok(notified.includes('kaona:session'), 'signalé');
        await first.set('kaona:session', null);
        assert.equal(await first.get('kaona:session'), null, 'déconnexion : mémoire vidée');
    }

    // Câblage : un moteur par client, les deux attentes abandonnées ensemble, textes dans les 15 langues.
    const main = read('src/main.js');
    assert.ok(main.includes('revoke: (token) => client.revokeToken(token),'), 'révocation sur le serveur qui a délivré le jeton');
    assert.ok(/cancelKaonaSignIns\(\);\s*state\.browserSignIn = null;\s*state\.pairingSignIn = null;/.test(main), 'changement de serveur');
    assert.ok(main.includes('pairingSignIn: getPairingSignIn(),') && main.includes("t('kaonaId.signOutNotRevoked')") && main.includes("t('kaonaId.sessionMemoryOnly')"));
    const i18n = await import('../src/services/i18n.js');
    for (const key of ['kaonaId.signOutNotRevoked', 'kaonaId.sessionMemoryOnly', 'kaonaId.approve.appScope', 'kaonaId.approve.country', 'kaonaId.approve.otherCountry', 'kaonaId.approve.otherNetwork']) {
        for (const { code } of i18n.SUPPORTED_LANGUAGES) {
            const v = i18n.t(key, { country: 'X' }, code);
            assert.ok(v && v !== key && !/\p{Extended_Pictographic}/u.test(v), `${key} (${code})`);
        }
    }

    passed++;
    console.log('  ✓ 75. Audit 08/12, P2 Frame : appairage rapide annulé pendant un sondage (session fermée côté serveur), session en mémoire seule sans trousseau, échec de déconnexion dit, importSession retirée, approbation selon la session, pays et réseau');
})();

// 76. Noms à Kaona : les épingles de retouche (Develop), le voile de diffusion et les effets de scène
// (Animate) ne reprennent aucun nom d'un autre produit. Les réglages enregistrés avant le renommage
// (ancien champ des épingles) se relisent et s'appliquent.
const pinsEngine76 = await import('../src/services/assistants-engine.js');
const recipe76 = await import('../src/models/recipe.js');
await (async () => {
    const E = pinsEngine76;
    const legacyKey = E.LEGACY_RETOUCH_PIN_KEY;
    const pin = E.createDefaultRetouchPin({ x: 0.8, y: 0.5, radius: 0.3, refRgb: [180 / 255, 120 / 255, 90 / 255], exposure: 0.9 });
    const rgb = [180 / 255, 120 / 255, 90 / 255];
    const base = evaluatePipelineCpuPixel(rgb, defaultDevelopSettings(), null, [0.8, 0.5]);

    // Réglages d'avant le renommage, tels qu'enregistrés, puis fusionnés avec les réglages du jour.
    const saved = JSON.parse(JSON.stringify({ exposure: 0, [legacyKey]: [pin] }));
    const merged = { ...defaultDevelopSettings(), ...saved };
    assert.deepEqual(defaultDevelopSettings().pins, [], 'Réglages par défaut : champ pins');
    assert.equal(defaultDevelopSettings()[legacyKey], undefined, 'Réglages par défaut : plus d’ancien champ');
    assert.equal(E.readRetouchPins(merged).length, 1, 'Ancien champ relu malgré pins: [] par défaut');
    const px = evaluatePipelineCpuPixel(rgb, merged, null, [0.8, 0.5]);
    assert.ok(px[0] > base[0] + 0.01, `Épingle enregistrée sous l'ancien champ appliquée (${px[0]} > ${base[0]})`);
    const pxNew = evaluatePipelineCpuPixel(rgb, { ...defaultDevelopSettings(), pins: [pin] }, null, [0.8, 0.5]);
    assert.ok(Math.abs(pxNew[0] - px[0]) < 1e-9, 'Même rendu sous le nouveau champ');

    // Migration sur place : on n'écrit plus que pins.
    const migrated = JSON.parse(JSON.stringify(merged));
    E.takeRetouchPins(migrated);
    assert.equal(migrated.pins.length, 1);
    assert.ok(!(legacyKey in migrated), 'Ancien champ retiré à la migration');

    // Copier-coller sélectif depuis des réglages anciens.
    const patch = E.copyDevelopSettingsSubset(saved, ['localMasks']);
    assert.equal(patch.pins.length, 1, 'Copie sélective : épingles reprises');
    assert.ok(!(legacyKey in patch));

    // Recettes (Kaona ID, fichiers) : bloc darkroom ancien relu, nouvelle recette sous pins.
    const oldRecipe = { ...recipe76.DEFAULT_KAONA_RECIPES[0], darkroom: { exposure: 0.2, [legacyKey]: [pin] } };
    const dev = recipe76.recipeToDevelopSettings(oldRecipe);
    assert.equal(E.readRetouchPins(dev).length, 1, 'Recette ancienne : épingles appliquées');
    assert.equal(dev.pins.length, 1);
    const sanitized = recipe76.sanitizeDarkroomMeta({ [legacyKey]: [pin, 'x'] });
    assert.equal(sanitized.pins.length, 1);
    assert.ok(!(legacyKey in sanitized));
    const rec = recipe76.developSettingsToRecipe(merged, { id: 'r76', name: 'R76' });
    assert.equal(rec.darkroom.pins.length, 1, 'Recette écrite sous pins');
    assert.ok(!(legacyKey in rec.darkroom), 'Recette : plus d’ancien champ écrit');

    // Aucun nom d'un autre produit dans le code et les libellés de Develop, Edit et Animate (empreintes,
    // voir thirdPartyHit). Seul reste l'ancien champ des épingles, relu par son nom dans les réglages.
    const banned = new Set(['2d33ebdec0cdd66b', '37e8068ae2c4e09e', '3ebf344ea048c4ca', '71808b41bbf7f3e7', '9fbe6930def59a49', 'fd502ed26277ca3d']);
    const legacy = [new RegExp(`\\b${E.LEGACY_RETOUCH_PIN_KEY}\\b`, 'g')];
    const walk = (dir) => fs.readdirSync(path.join(rootDir, dir), { withFileTypes: true }).flatMap((d) => {
        const rel = `${dir}/${d.name}`;
        if (d.isDirectory()) return d.name === 'node_modules' || d.name === 'dist' ? [] : walk(rel);
        return /\.(m?js|ts|tsx|jsx|css|html|json|rs)$/.test(d.name) ? [rel] : [];
    });
    const files = [...walk('src'), ...walk('create/src'), ...walk('src-tauri/src')];
    let scanned = 0;
    for (const f of files) {
        fs.readFileSync(path.join(rootDir, f), 'utf8').split('\n').forEach((raw, i) => {
            const line = legacy.reduce((acc, re) => acc.replace(re, ''), raw);
            const hit = thirdPartyHit(line, banned);
            assert.ok(!hit, `${f}:${i + 1} : nom tiers « ${hit} »`);
        });
        scanned++;
    }
    assert.ok(scanned > 100, `${scanned} fichiers parcourus`);

    passed++;
    console.log('  ✓ 76. Noms à Kaona : épingles de retouche (ancien champ relu et appliqué, plus écrit), voile de diffusion et effets de scène, aucun nom tiers dans Develop, Edit et Animate');
})();

// 77. Studio audio d'Animate sous un nom neutre : aucun nom d'artiste ni de marque tierce dans ses
// fichiers (empreintes, voir thirdPartyHit). Les effets posés par une chaîne signature renommée se
// relisent sous le nouvel id et le nouveau nom (ancien id gardé par son empreinte seulement).
const audioFx77 = await import('../create/src/components/emptyheaded/audioStudioEffects.js');
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const banned = new Set(['4b8e58dc7f22859a', 'e51b8a81a920bfc7']);
    const files = ['audioStudioEffects.js', 'AudioStudioSidebars.js', 'i18nCatalog.js', 'StudioCommandModals.js', 'audioEngine.js', 'ScopesMonitor.js', 'visualRecipes.js']
        .map((f) => `create/src/components/emptyheaded/${f}`).concat(['create/scripts/check.mts']);
    for (const f of files) {
        const hit = thirdPartyHit(read(f), banned);
        assert.ok(!hit, `${f} : nom retiré « ${hit} »`);
    }
    const A = audioFx77;
    for (const [key, id] of Object.entries(A.RENAMED_AUDIO_CHAINS)) {
        assert.match(key, /^[0-9a-f]{16}$/);
        assert.ok(A.AUDIO_SIGNATURE_CHAINS.some((c) => c.id === id), `chaîne ${id}`);
    }
    const oldId = 'ancienne-chaine-essai';
    const table = { [legacyFingerprint(oldId)]: 'studio-master-glue' };
    const saved = { id: 'afx-eq3-ab12cd', type: 'eq3', enabled: true, mix: 1, params: { lowCut: 28 }, recipeId: `${oldId}-x1y2`, recipeName: 'Ancien nom' };
    const up = A.upgradeSavedAudioEffect(saved, table);
    assert.equal(up.recipeId, 'studio-master-glue-x1y2');
    assert.equal(up.recipeName, 'Studio Master Glue');
    assert.deepEqual(Object.keys(up), Object.keys(saved), 'ordre des clés gardé');
    assert.equal(A.upgradeSavedAudioEffect(saved), saved, 'id inconnu : effet inchangé');
    const fresh = A.appendSignatureAudioChain([], 'studio-master-glue');
    assert.equal(fresh.length, 4);
    assert.equal(A.upgradeSavedAudioEffects(fresh), fresh, 'liste à jour : même liste');
    const studio = read('create/src/components/emptyheaded/Studio.js');
    assert.ok(/masterAudioEffects: Array\.isArray\(data\.masterAudioEffects\) \? upgradeSavedAudioEffects\(/.test(studio)
        && studio.includes('const effects = upgradeSavedAudioEffects(tr?.effects);'), 'projets relus : effets audio mis à niveau (master et pistes)');

    passed++;
    console.log('  ✓ 77. Studio audio : nom neutre, aucun nom retiré dans ses fichiers, chaînes renommées relues par empreinte');
})();

// 78. Coque en trois îlots : jetons communs, fenêtre arrondie, largeurs réglables, rubriques repliables,
// raccourci Ctrl B, menus dans le calque racine, mode clair, 15 langues pour les libellés ajoutés.
const shell78 = await import('../src/ui/app-shell.js');
const layout78 = await import('../src/ui/shell-layout.js');
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const css = read('src/styles/app-shell.css');
    const tokens = read('src/styles/theme-g.css');
    assert.ok(tokens.includes('--kg-island-radius: 12px') && tokens.includes('--kg-menu-blur: blur(22px) saturate(1.8)'), 'jetons communs copiés');
    assert.ok(/--kg-tint: #5b7cf0/.test(css), 'teinte de Frame');
    assert.ok(!/\.k-shell\s*\{[^}]*backdrop-filter:\s*blur/.test(css), 'aucun flou sur la coque');
    assert.ok(/html\[data-round="1"\][\s\S]*?border-radius:\s*calc\(var\(--kg-gap\) \+ var\(--kg-island-radius\)\)/.test(css), 'fenêtre arrondie : marge + rayon d’îlot');
    const win = JSON.parse(read('src-tauri/tauri.windows.conf.json'));
    assert.equal(win.app.windows[0].transparent, true);
    assert.equal(win.app.windows[0].label, 'main');
    assert.ok(read('src-tauri/capabilities/main.json').includes('core:window:allow-start-resize-dragging'));
    assert.ok(!/prefers-reduced-transparency/.test(read('src/styles/frame-glass.css')));

    assert.equal(shell78.isRailShortcut({ key: 'b', ctrlKey: true }), true);
    assert.equal(shell78.isRailShortcut({ key: 'b', ctrlKey: true, shiftKey: true }), false);
    assert.equal(shell78.normalizeAppearance('light'), 'light');
    assert.equal(shell78.normalizeAppearance('nimporte'), 'dark');
    assert.equal(shell78.isRoundWindow({ host: 'tauri', os: 'windows', maximized: false }), true);
    assert.equal(shell78.isRoundWindow({ host: 'tauri', os: 'windows', maximized: true }), false);
    assert.equal(shell78.isRoundWindow({ host: 'tauri', os: 'macos', maximized: false }), false);
    const winHtml = shell78.renderWindowControlsHtml({ os: 'macos', isMax: false, labels: {} });
    assert.ok(winHtml.indexOf('win-maximize-btn') < winHtml.indexOf('win-minimize-btn') && winHtml.indexOf('win-minimize-btn') < winHtml.indexOf('win-close-btn'), 'macOS : vert, jaune, rouge');
    assert.equal(shell78.RESIZE_EDGES.length, 8);

    assert.equal(layout78.clampSplit('nav', 9999), 420);
    assert.equal(layout78.clampSplit('details', 10), 240);
    assert.equal(layout78.clampSplit('inconnu', 300), null);
    assert.deepEqual(layout78.normalizeSplits({ nav: 300, left: 'x', foo: 1 }), { nav: 300 });
    assert.deepEqual(layout78.normalizeCollapsed({ Dossiers: true, Autre: false }), { Dossiers: true });

    const main = read('src/main.js');
    assert.ok(/isRailShortcut\(e\)[\s\S]{0,200}toggleShellRail\(\)/.test(main), 'Ctrl B replie la barre');
    assert.ok(main.includes("'kaona:shell_rail'") || read('src/ui/app-shell.js').includes("'kaona:shell_rail'"));
    assert.ok(layout78.SHELL_SPLITS_SETTING === 'kaona:shell_widths' && layout78.NAV_SECTIONS_SETTING === 'kaona:nav_collapsed');

    const sb78 = await import('../src/ui/smart-scrollbars.js');
    assert.deepEqual(sb78.splitShortcut('Ctrl+Shift+S'), ['Ctrl', 'Shift', 'S']);
    assert.deepEqual(sb78.splitShortcut('Ctrl++'), ['Ctrl', '+']);
    assert.deepEqual(sb78.splitShortcut('⌘,'), ['⌘', ',']);
    assert.deepEqual(sb78.splitShortcut('F11'), ['F11']);
    assert.ok(/html \.k-scrolling::-webkit-scrollbar-thumb \{ background-color/.test(css) && /html ::-webkit-scrollbar-thumb \{ background-color: transparent !important/.test(css), 'barres visibles pendant le défilement seulement');
    assert.ok(/grid-card\.active-most \{\s*box-shadow: inset 0 0 0 2px/.test(css), 'contour de sélection intérieur, jamais rogné');
    assert.ok(css.includes('cursor: ew-resize'), 'poignées ew-resize');

    const i18n = await import('../src/services/i18n.js');
    for (const lang of ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'ko', 'zh', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv']) {
        for (const key of ['shell.photoCount', 'shell.fold', 'shell.unfold', 'shell.appearance', 'shell.appearance.light']) {
            const v = i18n.t(key, { count: 1, picks: 1 }, lang);
            assert.ok(v && v !== key, `${key} (${lang})`);
        }
    }
    passed++;
    console.log('  ✓ 78. Coque en trois îlots : jetons communs, fenêtre arrondie, largeurs réglables, rubriques repliables, Ctrl B, langues');
})();

await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const auraCss = read('src/styles/aura-g.css');
    const shellCss = read('src/styles/app-shell.css');
    const bind = read('src/ui/aura-bind.js');
    for (const cls of ['.k-aura--accent', '.k-aura--sm', '.k-aura--icon', '.k-aura--ghost']) assert.ok(auraCss.includes(cls), cls);
    assert.ok(read('index.html').includes('aura-g.css') && read('src/main.js').includes("./ui/aura-g.js") && read('src/main.js').includes('installAura()'), 'Aura chargé');
    assert.ok(bind.includes("'k-lab'"), 'libellé dans .k-lab');
    for (const cls of ['.k-liquid--accent', '.k-liquid--sm', '.k-liquid--icon']) assert.ok(auraCss.includes(cls), cls);
    assert.ok(!/filter: *url\(#/.test(auraCss.slice(auraCss.indexOf('.k-liquid {'), auraCss.indexOf('.k-liquid--round'))), 'verre Givré sans filtre SVG');
    assert.ok(bind.includes("'k-liquid'") && bind.includes('k-liquid--accent'), 'boutons d\'action en k-liquid');
    assert.ok(/\.k-liquid:is\(\.btn[^{]*\{[^}]*border-radius: 12px[^}]*blur\(22px\)/.test(shellCss), 'verre Givré prioritaire sur les anciennes feuilles : 12 px, flou 22 px');
    assert.ok(!/\.k-liquid[^{]*::after/.test(auraCss) && !shellCss.includes('Goutte'), 'plus aucun reflet bombé de Goutte');
    assert.ok(shellCss.includes('.k-liquid.k-liquid--sm:is(.btn, .btn-primary, .btn-subtle, .accent-btn, .kaona-id-btn) { height: 32px !important;') && shellCss.includes('border-radius: 9px !important'), 'bouton --sm : 32 px, coins de 9 px');
    assert.ok(shellCss.includes('.k-seg--sm > button { height: 32px;') && shellCss.includes('.k-seg--sm { padding: 3px; border-radius: 12px;'), 'sélecteur : contour 38 px / 12 px, pastille 32 px / 9 px');
    assert.ok(shellCss.includes(':is(.badge-pill, .storage-origin-pill, .ps-badge-subtle'), 'pas de petites pastilles à bord et fond : texte secondaire');
    const main79 = read('src/main.js');
    assert.ok((main79.match(/class="k-seg[ "]/g) || []).length + (main79.match(/ k-seg k-seg--sm/g) || []).length >= 4, 'groupes de choix exclusifs en .k-seg');
    assert.ok(main79.includes('role="radio"') && !main79.includes('k-seg__btn'), 'choix exposés en radio, ancien pouce retiré');
    assert.ok(/\.k-seg__th \{[^}]*transform \.5s[^}]*width \.5s/.test(auraCss), 'bulle : transitions de transform et de largeur');
    assert.ok(!/badge-pill\.vcopy,[\s\S]{0,400}background: rgba\(42/.test(shellCss), 'pas de pilule teintée');
    assert.ok(/\.badge-pill\.vcopy::before[\s\S]{0,160}width: 6px/.test(shellCss), 'état : point de 6 px');
    assert.ok(bind.includes('swapGlyphOnly') && read('src/ui/icons.js').includes("'▾': 'chevronDown'"), 'pictogrammes texte remplacés par le jeu d’icônes commun');
    assert.ok(read('src/ui/shell-layout.js').includes('.ps-workspace > .ps-right-dock'), 'dock de droite de l’atelier redimensionnable');
    assert.ok(/--gl-blur: blur\(24px\) saturate\(1\.4\)/.test(shellCss) && shellCss.includes('rgba(22, 24, 30, 0.72)') && shellCss.includes('rgba(245, 246, 250, 0.75)'), 'verre dépoli des modales et menus');
    const acc79 = await import('../src/services/accent.js');
    assert.equal(acc79.normalizeAccent('#ABCDEF'), '#abcdef');
    assert.equal(acc79.normalizeAccent('rouge'), null);
    assert.ok(acc79.ACCENT_PRESETS.length >= 6 && acc79.ACCENT_PRESETS.length <= 8, '6 à 8 teintes');
    const i18n79 = read('src/services/i18n.js');
    assert.ok(!/Affiche vivante|Living (ambient|Cover)/i.test(i18n79), 'plus d’« Affiche vivante »');
    for (const key of ['settings.livingCover', 'settings.startup', 'settings.accent', 'shortcut.notSet']) {
        const blk = i18n79.slice(i18n79.indexOf(`'${key}': {`), i18n79.indexOf('},', i18n79.indexOf(`'${key}': {`)));
        assert.equal((blk.match(/^\s+[a-z]{2}: '/gm) || []).length, 15, `${key} en 15 langues`);
    }
    assert.ok(read('src/main.js').includes("'kaona:animated_bg_reset'"), 'fond animé remis à zéro une fois');
    assert.ok(/\.ktoggle\[aria-checked="true"\][^}]*kg-tint/.test(shellCss), 'interrupteur allumé en verre teinté');
    const sc79 = await import('../src/services/shortcuts.js');
    assert.ok(sc79.forbiddenReason('Mod+Alt+K', 'windows', true).includes('AltGr'), 'Ctrl+Alt+lettre refusé');
    assert.ok(sc79.forbiddenReason('Alt+K', 'macos', true).includes('⌥'), '⌥+lettre refusé sur Mac');
    assert.equal(sc79.forbiddenReason('Mod+Shift+K', 'windows', true), '');
    assert.equal(sc79.forbiddenReason('Alt+F10', 'windows', true), '', 'touche de fonction permise');
    assert.deepEqual(sc79.comboKeys('Mod+Shift+K', 'windows'), ['Ctrl', 'Shift', 'K']);
    assert.deepEqual(sc79.comboKeys('Mod+Shift+K', 'macos'), ['⌘', '⇧', 'K']);
    assert.ok(sc79.conflictWarning('PrintScreen', 'windows', true).includes('Kaona Capture'), 'conflit avec les globaux des autres applis');
    assert.ok(sc79.conflictWarning('Mod+Z', 'windows', true).includes('Frame'), 'conflit avec un raccourci intégré');
    assert.equal(sc79.conflictWarning('F9', 'windows', true), '');
    const main79b = read('src/main.js');
    assert.ok(main79b.includes('Ajouter un raccourci…') && main79b.includes('shortcutTargetFromElement'), 'clic droit : ajouter un raccourci');
    assert.ok(read('src/services/shortcuts.js').includes('Kaona Frame ne crée aucun raccourci global'), 'aucun raccourci global créé');
    passed++;
    console.log('  ✓ 79. Boutons Aura : classes, libellé, pastille de sélecteur, états en point');
})();

// 80. Adresses des services en configuration : aucune dans le dépôt, une adresse absente éteint la fonction
await (async () => {
    const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
    const svc = await import('../src/config/services.js');
    const kc = await import('../src/kaona-client/index.js');
    const bsi = await import('../src/kaona-client/browser-sign-in.js');
    const upd = await import('../src/services/update-check.js');
    const i18n = await import('../src/services/i18n.js');

    // Seules des origines https (http pour la boucle locale) sont retenues, sans identifiants ni chemin.
    svc.setServices({ api: 'http://api.example.com', os: 'https://u:p@os.example.com', site: 'https://www.example.com/chemin?x=1' });
    assert.deepEqual(svc.services(), { api: '', os: '', site: 'https://www.example.com' });
    svc.setServices({ api: 'http://127.0.0.1:8788' });
    assert.equal(svc.services().api, 'http://127.0.0.1:8788');

    // Sans aucune adresse : rien ne part vers le réseau et rien ne plante.
    svc.setServices({ api: '', os: '', site: '' });
    let calls = 0;
    const spy = async () => { calls++; return { ok: true, json: async () => ({}) }; };
    assert.equal(upd.updateCheckUrl(), '');
    const noUpdate = await upd.fetchFrameUpdate({ fetchFn: spy, os: 'windows', version: '2.4.1' });
    assert.equal(noUpdate.ok, false);
    assert.equal(kc.defaultKaonaApiUrl(), '');
    assert.equal(kc.kaonaBaseUrlKind('https://api.example.com'), 'remote', 'sans serveur officiel configuré, aucun serveur n’est « officiel »');
    assert.equal(bsi.approvalUrl('ABCD-EFGH', 'fr'), '');
    const requests = [];
    const signIn = bsi.createBrowserSignIn({
        request: async (...a) => { requests.push(a); return {}; },
        openExternal: async () => { calls++; },
        revoke: async () => {}, onSession: async () => {}, onChange: () => {}, deviceName: () => 'test',
    });
    const started = await signIn.start('fr');
    assert.equal(started.ok, false);
    assert.equal(signIn.getState().error, 'unavailable');
    assert.equal(requests.length, 0, 'connexion par le navigateur : aucune requête sans site configuré');
    const fakeDb = { settings: { get: async (k, d = null) => d, set: async () => {} } };
    const client = kc.createKaonaClient({ db: fakeDb, baseUrl: 'https://api.example.com', fetchImpl: spy });
    assert.equal(await client.fetchSuiteProfile(), null);
    assert.equal(await client.fetchAvatarDataUrl('https://os.example.com/api/kaona-id/avatar/x'), null);
    assert.equal(calls, 0, 'aucune requête réseau sans adresse configurée');

    // Avec des adresses : les mêmes fonctions les utilisent, et seulement elles.
    svc.setServices(TEST_SERVICES);
    assert.equal(upd.updateCheckUrl(), `${TEST_API}/v1/updates/darkroom/check`);
    assert.equal(bsi.approvalUrl('ABCD-EFGH', 'fr'), 'https://www.example.com/id/approve?lang=fr#code=ABCD-EFGH');
    assert.equal(kc.kaonaBaseUrlKind(TEST_API), 'official');
    assert.equal(kc.kaonaBaseUrlKind('https://autre.example.net'), 'remote');

    // Le code ne contient ni domaine ni e-mail réels : tout vient de la configuration.
    const modals = read('src/ui/modals.js');
    assert.ok(modals.includes("if (!updateHost || url.host !== updateHost) return null;"), 'paquet de mise à jour : hôte exact, refus sans configuration');
    assert.ok(modals.includes("if (!relayUrl) {") && modals.includes("t('service.notConfigured'"), 'rapport de bug : message « service non configuré »');
    for (const lang of ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv', 'ja', 'ko', 'zh']) {
        assert.ok(i18n.t('service.notConfigured', {}, lang).length > 8, `service.notConfigured en ${lang}`);
        assert.ok(i18n.t('kaonaId.approve.appScope', { site: 'www.example.com' }, lang).includes('www.example.com'), `appScope en ${lang}`);
    }
    const scanned = [];
    const walk = (dir) => {
        for (const e of fs.readdirSync(path.join(rootDir, dir), { withFileTypes: true })) {
            const rel = `${dir}/${e.name}`;
            if (e.isDirectory()) { if (!['node_modules', 'target', 'gen', 'dist'].includes(e.name)) walk(rel); continue; }
            if (/\.(js|mjs|mts|rs|json|nsh|toml|css|html|cmd|command|sh)$/.test(e.name) && !e.name.includes('.generated.') && e.name !== 'package-lock.json') scanned.push(rel);
        }
    };
    for (const dir of ['src', 'create/src', 'create/scripts', 'src-tauri/src', 'src-tauri/capabilities', 'src-tauri/nsis', 'scripts']) walk(dir);
    scanned.push('src-tauri/build.rs', 'src-tauri/Cargo.toml', 'src-tauri/tauri.conf.json', 'package.json', 'vite.config.js', 'create/vite.config.js');
    const domain = ['lucas', 'moreau'].join('');
    const mail = ['contact@', '@gmail.'];
    for (const rel of scanned) {
        if (rel === 'scripts/check.mjs') continue; // porte les motifs recherchés
        const text = read(rel).toLowerCase();
        assert.ok(!text.includes(domain), `${rel} : aucun domaine écrit en dur`);
        for (const m of mail) assert.ok(!text.includes(m), `${rel} : aucune adresse e-mail`);
    }
    assert.ok(read('.env.example').includes('example.com') && !read('.env.example').includes(domain), '.env.example : valeurs d’exemple');
    const buildRs = read('src-tauri/build.rs');
    assert.ok(buildRs.includes('env::var(var)') && buildRs.includes('.env.local') && buildRs.includes('remove_file'), 'build.rs : variable d’environnement d’abord, puis .env.local ; sans adresse, pas de capacité');
    const svcRs = read('src-tauri/src/services.rs');
    assert.ok(svcRs.includes('option_env!("KAONA_API_ORIGIN")') && !/"https:\/\/[a-z]/.test(svcRs), 'services.rs : aucune origine écrite en dur');
    assert.ok(read('src-tauri/src/files.rs').includes('let host = host?;'), 'mise à jour : sans hôte configuré, toute URL est refusée');
    passed++;
    console.log('  ✓ 80. Adresses des services en configuration : aucune dans le dépôt, fonction éteinte sans adresse, hôtes autorisés générés au build');
})();

// 81. Rangées sans coupure : à toute largeur de panneau, les boutons passent à la ligne au lieu d'être coupés
await (async () => {
    const css = fs.readFileSync(path.join(rootDir, 'src', 'styles', 'app-shell.css'), 'utf8');
    assert.ok(css.includes(':root:root .k-wrap-row { flex-wrap: wrap !important;'), 'rangées qui passent à la ligne');
    assert.ok(css.includes('.develop-bottom-actions, .sidebar-bottom-dock) > button { flex: 1 1 auto; min-width: max-content; }'), 'barres d\'actions : libellés entiers');
    assert.ok(css.includes('.sidebar-right > .panel-header { flex-wrap: wrap;'), 'en-tête de l\'inspecteur : boutons à la ligne');
    assert.ok(css.includes(':root:root .ps-options-bar { flex-wrap: wrap; overflow: visible !important;') && css.includes('grid-template-rows: auto minmax(42px, auto) 1fr'), 'atelier : barre d\'options sans défilement horizontal');
    assert.ok(css.includes('.ps-canvas-meta-pill > span:first-child { flex: 0 1 auto; min-width: 0;'), 'pastille d\'infos : le nom du document rétrécit, les boutons de zoom restent entiers');
    assert.ok(css.includes(':root:root .ps-toolbox > * { flex-shrink: 0; }'), 'boîte à outils : boutons jamais écrasés');
    assert.ok(fs.readFileSync(path.join(rootDir, 'src', 'main.js'), 'utf8').includes('class="k-wrap-row"'), 'rangée Traitement : classe de retour à la ligne');
    passed++;
    console.log('  ✓ 81. Rangées sans coupure : retour à la ligne, barres d\'actions, pastille d\'infos et boîte à outils de l\'atelier');
})();

console.log(`\nSuccès : ${passed}/82 suites de tests passées avec succès.`);
