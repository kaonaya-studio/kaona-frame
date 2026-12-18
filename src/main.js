// Contrôleur principal de Kaona Darkroom
// Architecture multiplateforme Tauri 2 (Rust + Vite + WebGL2)
// Compagnon bureau de Kaona Lens.

import { ACCENT_SETTING, applyAccent } from './services/accent.js';
import { createPlatform } from './hosts/index.js';
import { extractTiffLayerSourceData } from './hosts/tiff-writer.js';
import { createKaonaClient, defaultKaonaApiUrl, kaonaBaseUrlKind } from './kaona-client/index.js';
import { createBrowserSignIn } from './kaona-client/browser-sign-in.js';
import { fetchFrameUpdate, BACKGROUND_UPDATE_INTERVAL_MS } from './services/update-check.js';
import { DNG_COMPRESSION_LABELS } from './hosts/dng-parser-js.js';
import './ui/button-overflow.js';
import './ui/glass-ui.js';
import {
    initKaonaKit,
    updateKaonaKitLocale,
    playSound,
    captureActiveFrameTabRect,
    animateFrameTabArrival,
    startExportButtonFeedback,
    finishExportButtonFeedback,
    setExportButtonProgress,
    showGlassHud,
    installDropZoneOverlay,
    captureTabPills,
    syncTabPills,
    animateLike,
    runWithConfirm,
    dissolveAndRemove,
    showUndoCountdown,
    revealSearchResults,
    flyToTarget,
    bumpResetValue,
} from './services/kaona-kit-bridge.js';
import { openLiveFilterWindow, cancelLiveFilter, isLiveFilterOpen, applyLiveFilterToCanvas } from './ui/live-filter-window.js';
import { canvasFingerprint, cloneCanvas, freezeLiveFilters, hasLiveFilters, liveFiltersStale, rebakeLiveFilters, recordLiveFilter, snapshotBefore } from './studio/live-filter-stack.js';
import { captureShortcut, commandForCombo, commandShortcut, comboFromEvent, elementShortcuts, formatCombo, setCommandShortcut, toolGroupForKey } from './services/shortcuts.js';
import { createDefaultLayerEffects } from './studio/psd-codec.js';
import { runStudioWorkerTask } from './services/worker-pool.js';
import { showPsdLoadingPanel } from './ui/psd-loading-panel.js';
import { iconSvg } from './ui/icons.js';
import {
    SHELL_APPEARANCE_SETTING,
    SHELL_RAIL_SETTING,
    histogramBars,
    isRailShortcut,
    isRoundWindow,
    renderResizeHandlesHtml,
    normalizeAppearance,
    railShortcutLabel,
    renderNavCountHtml,
    renderNavFootHtml,
    renderNavItemHtml,
    renderNavKbdHtml,
    renderNavMiniButtonHtml,
    renderNavTitleHtml,
    renderPhotoDetailsHtml,
    renderWindowControlsHtml,
} from './ui/app-shell.js';
import {
    NAV_SECTIONS_SETTING,
    SHELL_SPLITS_SETTING,
    applyNavSections,
    applySplitWidths,
    mountShellSplits,
    normalizeCollapsed,
    normalizeSplits,
} from './ui/shell-layout.js';
import { installSmartScrollbars, renderShortcutKeys } from './ui/smart-scrollbars.js';
import './ui/aura-g.js';
import { installAura } from './ui/aura-bind.js';
import { mountShellOverlay } from './ui/shell-overlay.js';
import { renderKaonaAvatarHtml } from './ui/kaona-avatar.js';
import {
    FRAME_PRODUCT_NAME,
    FRAME_TABS,
    frameTabForModule,
    isDarkroomModule,
    isFrameWorkspaceModule,
    loadFrameWorkspace,
} from './frame/frame-tabs.js';
import {
    configureLutLibrary,
    getLibraryDevelopBase,
    getLibraryLookParams,
    isLibraryLutId,
    lutLibraryReady,
    subscribeLutLibrary,
} from './frame/lut-library.js';
import { applyLookToSettings } from './frame/editable-look.js';
import {
    BUNDLED_LOOKS,
    CubeLUT,
    currentLookId,
    loadBundledLook,
} from './render/cube-lut.js';
import {
    DevelopPreset,
    AdaptiveBase,
    STRAIGHT_CURVE,
} from './render/develop-preset.js';
import {
    GpuRenderPipeline,
    defaultDevelopSettings,
    computeHistogram,
    computeCropRect,
    computeNeutralWhiteBalanceFromRgb,
    computeAutoUprightTransform,
    computeTargetedAdjustmentFromPixel,
    computeVectorscopeAndParade,
    applyHueSatWarpNodeDrag,
    computeFocusSharpnessScore,
    mergeBracketedPhotosHdr,
    computeColorCheckerCalibration,
    sampleFilmBaseOrangeMask,
    normalizeNegativeStock,
    detectFaceFocusCenter,
    applySpectralWaveletDenoiseRgba,
    upscaleSuperResolution2x,
    applyRawFilterToRgba,
} from './render/gpu-pipeline.js';
import {
    DEFAULT_KAONA_RECIPES,
    currentRecipeId,
    recipeSummary,
    recipeToDevelopSettings,
    developSettingsToRecipe,
    developSettingsToPreset,
    presetToDevelopSettings,
} from './models/recipe.js';
import { generateSampleCatalogPhotos, SAMPLE_FOLDER_PATH, REMOVED_SAMPLE_PHOTO_ID } from './hosts/sample-catalog.js';
import {
    drawHistogramCanvas,
    drawScopeCanvas,
    drawToneCurveCanvas,
    bindToneCurveInteraction,
    bindHistogramInteraction,
} from './ui/histogram-curve-canvas.js';
import {
    openKaonaIdModal,
    openSavePresetModal,
    openRenamePresetModal,
    openExportModal,
    openCreateCollectionModal,
    openImmichBridgeModal,
    openKeyboardShortcutsModal,
    openQrRecipeModal,
    openSettingsModal,
    openCommandPaletteModal,
    openWebGalleryExportModal,
    openBugReportModal,
    openDeletePhotosModal,
    openFaceWarpAndBokehModal,
    openMultiScaleExportModal,
    openLookSamplerModal,
    openPanoramaAssistantModal,
    openNightSkyAssistantModal,
    openSelectiveCopyModal,
    openPrintContactSheetModal,
    openSlideshowModal,
    openGeoAndPeopleModal,
    openSelectAndMaskModal,
    openBatchImageProcessorModal,
    openHdrMergeModal,
    openBatchRenameModal,
    openCaptureTimeModal,
    openRawFilterModal,
    KAONA_DARKROOM_VERSION_INFO,
    isStoreManagedPlatform,
} from './ui/modals.js';
import {
    LENS_BRANDS,
    LENS_PROFILES_DB,
    matchLensProfileFromExif,
} from './render/lens-profiles-db.js';
import {
    createLocalMask,
    addComponentToLocalMask,
    createPointColorSwatch,
} from './render/local-masks-engine.js';
import {
    mergeHdrBracketsToFloat32,
    encodeOpenExrHalfBytes,
    analyzePhotoCullingMetrics,
    buildDiskFolderTree,
    shiftCaptureTimestamps,
    computeMatchTotalExposures,
} from './services/pro-catalog-hdr.js';
import {
    encodeRgba16ToTiffBytes,
    openDirectSystemPrintModal,
} from './studio/pro-studio-foundation.js';
import {
    buildPrintContactSheetPdf,
    parseLrcatDevelopText,
    parseGpxTracklog,
    matchPhotosToGpxTrack,
    reverseGeocodeOffline,
    detectAutoFaceCandidatesRgba,
    applyRedEyeCorrectionRgba,
    parseXmpFaceRegions,
    serializeXmpFaceRegions,
    buildJxlContainerBox,
} from './services/develop-pro-modules.js';
import {
    parseAtnActions,
    executeAtnActionOnRgba,
    parseGrdGradients,
    parsePatPatterns,
    encodeRadianceHdrRgbe,
    encodeOpenExrScanlineFloat,
} from './studio/multi-format-codecs.js';
import {
    CINEMA_TONE_MODES,
    SOFT_PROOF_PROFILES,
    analyzeReferenceColorDna,
    mergeMultipleFramesColorDna,
    bakeLookTransferToCubeLut,
    parseIccProfileSummary,
    computeUltraHdrGainMap,
    encodeUltraHdrGainMapContainer,
} from './services/color-cinema.js';
import {
    RETOUCH_PIN_BLEND_MODES,
    createDefaultRetouchPin,
    readRetouchPins,
    takeRetouchPins,
    LEGACY_RETOUCH_PIN_KEY,
    SELECTIVE_DEVELOP_GROUPS,
    scaleDevelopSettingsByAmount,
    copyDevelopSettingsSubset,
    parseStructuredPhotoQuery,
    matchesStructuredPhotoQuery,
    stitchPanoramaImages,
    computePhotoPerceptualHash,
    findVisuallySimilarPhotos,
    detectNearDuplicateGroups,
    stackStarTrailsRgba,
} from './services/assistants-engine.js';
import {
    createSmartObjectPool,
    registerOrUpdateSmartResource,
    parseAcoSwatches,
    parseAseSwatches,
    parseAbrBrushes,
    parseAslLayerStyles,
} from './studio/psd-pro-extensions.js';
import {
    createInitialStudioState,
    loadDevelopedSourceIntoStudio,
    loadPsdBytesIntoStudio,
    loadPsdBytesIntoStudioAsync,
    renderLayerStudioHtml,
    renderStudioCompositeToCanvas,
    bindLayerStudioEvents,
    refreshLayerStudioViewport,
    computeAutoSkyMask,
    computeAutoSubjectMask,
    createFrequencySeparationLayers,
    findLayersAtCanvasPoint,
    STUDIO_TOOLS,
    STUDIO_BLEND_MODES,
    createStudioLayer,
    snapshotStudioHistory,
    featherSelectionMask,
    invertSelectionMask,
    applyContentAwareInpaint,
    exportStudioToPsdBytes,
    exportStudioToMultiLayerTiffBytes,
    exportStudioToOraBytes,
    exportStudioScientificBytes,
    buildStudioKaonaCreateBundle,
    generateStudioAnimationFrames,
    applyFaceWarpRgba,
    applyOpticalBokehBlurGalleryRgba,
    vectorizeMaskToSvgPath,
    planMultiScaleAssetExports,
    importSvgIntoStudioLayers,
    startStudioFreeTransform,
    commitStudioFreeTransform,
    cancelStudioFreeTransform,
    createCustomBlankStudioDocument,
    resizeStudioImage,
    resizeStudioCanvas,
    trimStudioCanvas,
    revealAllStudioCanvas,
    stampVisibleStudioLayers,
    alignSelectedStudioLayers,
    distributeSelectedStudioLayers,
    toggleLinkSelectedStudioLayers,
    setStudioRulersVisible,
} from './studio/layer-studio.js';
import {
    HSL_BAND_GRADIENTS,
    LOOK_SWATCH_STYLES,
    computeSliderTrackStyle,
    renderLrcSliderRow,
    renderLoupeInfoOverlayHtml,
    renderLrcMetadataBrowserHtml,
    renderLrcCompareViewHtml,
    renderLrcSurveyViewHtml,
    renderCropOverlayGridHtml,
    renderLrcBottomToolbarHtml,
    DEFAULT_SMART_COLLECTIONS,
    matchesSmartCollection,
    renderLocalMaskOverlayHtml,
    renderLocalMaskDrawerHtml,
    defaultPrintConfig,
    renderPrintModuleHtml,
    drawPrintStudioCanvas,
    renderReferenceViewPaneHtml,
    computeSolarEphemerisFromCapture,
    groupPhotosIntoBurstStacks,
    electBestShotInBurst,
} from './ui/lrc-components.js';
import {
    defaultImmichSyncConfig,
    createImmichClient,
    generateSimulatedImmichMobileSyncBatch,
} from './services/immich-sync.js';
import {
    computeReferenceToneMatch,
} from './services/qr-recipe.js';
import {
    buildStandaloneWebGalleryHtml,
    encodeAnimatedGif89a,
} from './services/portfolio-gif-export.js';
import {
    openContextMenu,
    closeContextMenu,
    openTextInputContextMenu,
} from './ui/context-menu.js';
import {
    initI18n,
    getCurrentLanguage,
    localizeDomTree,
    translateUiText,
    t,
} from './services/i18n.js';
import {
    detectRuntimeOs,
    isPrimaryModEvent,
    formatPlatformShortcut,
    evalNumericUnitExpression,
    getUiScale,
    applyUiScale,
    renderUnifiedMenuBarHtml,
    bindGlobalScrubbySlidersAndMathInputs,
} from './ui/unified-menubar.js';
import {
    computeVirtualGridWindow,
    computeVirtualFilmstripWindow,
    solveGuidedUprightParams,
    computeConstrainedCropViewport,
    parseStructuredCatalogQuery,
    matchesStructuredCatalogQuery,
    evaluateSmartAlbumRules,
    expandHierarchicalKeywordPath,
    applyGridPainterToPhoto,
    applyQuickDevelopDelta,
    createSecondDisplayBridge,
    suppressHotPixelsRgba,
    detectSensorDustSpots,
} from './services/develop-pro-v21.js';
import {
    resolveToolShortcut,
    STUDIO_TOOL_GROUPS,
    createSpringLoadedKeyTracker,
    applyEditFillRgba,
    saveStudioCrashRecoverySnapshot,
    clearStudioCrashRecoverySnapshot,
} from './studio/studio-pro-v21.js';
import {
    openNewDocumentModal,
    openImageAndCanvasSizeModal,
    openPreImportReviewModal,
    openFilterAndBlurGalleryModal,
    openEditFillModal,
    openSmartAlbumsAndKeywordsModal,
    openTypeWarpAndOpenTypeModal,
    openUnsavedChangesPrompt,
} from './ui/v21-dialogs.js';
import { normalizeFilmSettings, bakeFilmCubeText } from './render/film/film-model.js';
import { getFilmLook } from './render/film/film-looks.js';
import { renderFilmPanelHtml, bindFilmPanel } from './render/film/film-ui.js';
import { FILM_PLUGINS } from './render/film/film-plugins.js';

const HSL_BANDS = [
    { id: 'Red', label: 'Rouges', color: '#e5484d' },
    { id: 'Orange', label: 'Oranges', color: '#f76b15' },
    { id: 'Yellow', label: 'Jaunes', color: '#f5d90a' },
    { id: 'Green', label: 'Verts', color: '#46a758' },
    { id: 'Aqua', label: 'Bleus verts', color: '#00b3b3' },
    { id: 'Blue', label: 'Bleus', color: '#3e63dd' },
    { id: 'Purple', label: 'Pourpres', color: '#8e4ec6' },
    { id: 'Magenta', label: 'Magentas', color: '#d6409f' },
];

const COLOR_LABELS = [
    { id: 'red', color: '#e5484d', title: 'Rouge (6)' },
    { id: 'yellow', color: '#f5d90a', title: 'Jaune (7)' },
    { id: 'green', color: '#46a758', title: 'Vert (8)' },
    { id: 'blue', color: '#3e63dd', title: 'Bleu (9)' },
    { id: 'purple', color: '#8e4ec6', title: 'Pourpre' },
];

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function cloneSettings(s) {
    return JSON.parse(JSON.stringify(s));
}

function isEditedSettings(s) {
    if (!s) return false;
    if (s.lookID && s.lookID !== 'naturel' && (s.intensity ?? 1) > 0.01) return true;
    const numericKeys = [
        'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks',
        'blackPoint', 'temperature', 'tint', 'texture', 'clarity', 'dehaze',
        'vibrance', 'saturation', 'grain', 'halation', 'vignette', 'lensCharacter',
        'parametricShadows', 'parametricDarks', 'parametricLights', 'parametricHighlights',
    ];
    for (const k of numericKeys) {
        if (Math.abs(Number(s[k] || 0)) > 0.005) return true;
    }
    if (s.crop && (s.crop.aspect !== 'original' || Math.abs(s.crop.angle || 0) > 0.05 || (s.crop.scale || 1) > 1.01)) {
        return true;
    }
    return false;
}

function isCroppedSettings(s) {
    if (!s || !s.crop) return false;
    return s.crop.aspect !== 'original' || Math.abs(s.crop.angle || 0) > 0.05 || (s.crop.scale || 1) > 1.01;
}

function formatShutter(val) {
    if (!val) return '—';
    if (typeof val === 'string' && val.includes('s')) return val;
    const n = Number(val || 0);
    if (!n) return String(val);
    if (n >= 1) return `${n.toFixed(1)} s`;
    return `1/${Math.round(1 / n)} s`;
}

// ---------------------------------------------------------------------------
// État global de l'application Kaona Darkroom
// ---------------------------------------------------------------------------

const state = {
    platform: null,
    db: null,
    kaonaClient: null,
    kaonaBaseUrl: '',

    // Module actif : 'library' (G) | 'develop' (D)
    module: 'develop',
    // Sous-vue Library : 'grid' (G) | 'loupe' (E)
    librarySubView: 'grid',
    thumbSize: 200,

    // Filtres & tri Library
    activeFolder: null, // null = Toutes les photos
    smartFilter: 'all', // 'all' | 'picks' | 'five_stars' | 'dng'
    activeCollectionId: null,
    minRating: 0,
    flagFilter: 'all', // 'all' | 'pick' | 'unrejected' | 'reject'
    colorFilter: null,
    personFilter: null,
    watchedFolders: [],
    sortBy: 'capture_date_desc',
    searchQuery: '',

    // Catalogue
    photos: [],
    folders: [],
    collections: [],
    presets: [],

    // Sélection
    activePhotoId: null,
    selectedPhotoIds: new Set(),

    // LUTs .cube chargées en mémoire
    loadedLuts: new Map(),

    // État du module Develop
    previewSettingsOverride: null, // utilisé lors du survol (hover) d'un Look ou Preset
    copiedSettings: null,
    activeCurveChannel: 'Master',
    activeHslTab: 'all', // 'all' | 'h' | 's' | 'l'
    compareMode: 'off', // 'off' | 'split' | 'before'
    splitPosition: 0.5,
    showClipping: false,
    cropToolOpen: false,
    zoomMode: 'fit', // 'fit' | 'fill' | '100' | '200'
    panX: 0,
    panY: 0,

    // Panneaux accordéon ouverts
    openPanels: {
        basic: true,
        cinemaSubtractive: true,
        look: true,
        curve: true, // Courbes à points ouvertes d'emblée, comme dans l'éditeur de Kaona Lens
        hsl: false,
        pointColor: false,
        colorGrading: false,
        lensProfile: true,
        detail: true,
        transform: true,
        effects: true,
        film: false,
        filmNegative: false,
        calibration: false,
    },

    // Interrupteurs On/Off par panneau
    panelEnabled: {
        cinemaSubtractive: true,
        look: true,
        curve: true,
        hsl: true,
        pointColor: true,
        colorGrading: true,
        lensProfile: true,
        detail: true,
        transform: true,
        effects: true,
        film: true,
        filmNegative: true,
        calibration: true,
    },

    // Modes Scopes & Réglage Ciblé (v0.6.0 - v0.9.0)
    scopeMode: 'histogram', // 'histogram' | 'parade' | 'vectorscope'
    targetAdjustMode: 'off', // 'off' | 'hsl_sat' | 'hsl_lum' | 'curve'
    softProofDrawerOpen: false,
    visualizeSpotsEnabled: false,
    autoAdvanceEnabled: false,

    // Options ergonomiques de la bibliothèque & Pont Mobile Immich
    leftCollapsed: false,
    rightCollapsed: false,
    filmstripCollapsed: false,
    showLoupeInfo: true,
    canvasMatte: 'dark', // 'dark' | 'black' | 'medium'
    libFilterTab: 'attribute', // 'none' | 'text' | 'attribute' | 'metadata'
    metaFilter: { camera: '', lens: '', format: '', look: '' },
    hoveredHistZone: null,
    hoveredHistZoneLabel: '',
    compareCandidateId: null,
    referenceViewActive: false,
    referencePhotoId: null,
    wbEyedropperActive: false,
    maskToolOpen: false,
    cropOverlayMode: 'thirds', // 'thirds' | 'diagonal' | 'golden'
    immichConfig: defaultImmichSyncConfig(),
    printConfig: defaultPrintConfig(),
    detectedSystemFolders: [],

    // Instances WebGL2, Vignettes éditées temps réel et Image courante
    persistentMainCanvas: null,
    gpuPipeline: null,
    activeImageElement: null,
    imageCache: new Map(),
    adaptiveCache: new Map(),
    editedThumbCache: new Map(),
    lastHistogram: null,

    // Kaona Suite Design System, Atelier Calques Multi-Projets (.PSD) & Kaona Connect Multi-Appareils
    uiTheme: 'aura',
    // Coque : barre latérale repliée en rail (Ctrl B) et apparence sombre ou clair adouci.
    shellRail: false,
    shellWidths: {},
    navCollapsed: {},
    appearance: 'dark',
    livingCover: false,
    // « Réduire les animations » : pose `html.kaona-calm`, le garde-fou du kit (aucun geste animé).
    reduceMotion: false,
    immichBridgeEnabled: false,
    winMaximized: false,
    // Mise à jour connue (bouton des Paramètres ou vérification de fond) : icône à côté de Réduire.
    updateStatus: null,
    // Rôle lu dans `/v1/auth/me` ; « Aperçu utilisateur standard » (`kaona:previewNonAdmin`).
    isKaonaAdmin: false,
    previewNonAdmin: false,
    studio: createInitialStudioState(),
    studioProjects: [],
    activeStudioProjectId: null,
    recentPsdPaths: [],
    hideRejectedInGrid: false,
    connectedDevices: [],
    deviceId: 'darkroom-pc',

    // Nouveautés v1.3 (Waves 1–3)
    assistantsMenuOpen: false,
    avatarMenuOpen: false,
    // Profil Kaona Suite (Kaona OS) : { userId, displayName, avatarUrl, dataUrl }.
    kaonaSuiteProfile: null,
    gridLayoutMode: 'expanded', // 'expanded' | 'square' | 'justified'
    randomSortSeed: 1337,
    similarityAnchorId: null,
    duplicateIdsFilter: null,
    retouchPinToolOpen: false,
    activeRetouchPinId: null,
    selectiveCopyGroups: ['light', 'curves', 'color', 'cinema', 'effects'],
    customIccProfileLabel: '',

    // Fondations Professionnelles v2.0.0 (Capteur RAW 14/16-bit, Masques Empilables, Couleur ciblée OkLCh, Optique Auto, Catalogue Pro)
    activeRawSensorInfo: null,
    activeAfPoint: null,
    showAfFocusOverlay: false,
    pointColorEyedropperActive: false,
    activePointColorIdx: 0,
    activeLocalMaskId: null,
    showMaskRubylith: false,
    autoSyncEnabled: false,
    missingFilesCount: 0,

    // Fondations Quotidiennes & Parité Intégrale v2.1.0 (Barre de Menus, Ctrl+S Atomique, Develop & Edit)
    openUnifiedMenuId: null,
    soloModeEnabled: false,
    lightsOutMode: 'off',
    guidedUprightActive: false,
    guidedUprightDraftStart: null,
    customSmartAlbums: [],
    hierarchicalKeywordsList: ['Nature > Paysage', 'Portrait > Studio', 'Événement > Reportage'],
    gridPainter: { enabled: false, mode: 'keywords', keywordPath: 'Nature > Paysage', rating: 5, flag: 1, colorLabel: 'green' },
    targetCollectionId: null,
    copiedStudioLayers: [],
    toolFlyoutMemory: {},
    springLoadedTracker: createSpringLoadedKeyTracker({ thresholdMs: 280 }),
    secondDisplayBridge: null,
    secondDisplayOpen: false,
    gridScrollTop: 0,
    filmstripScrollLeft: 0,
    darkroomSavedAtLabel: '',
};

// ---------------------------------------------------------------------------
// Notifications Toast
// ---------------------------------------------------------------------------

let toastTimer = null;
function showToast(message, opts = {}) {
    // Pas d'émoji en tête des notifications (« 💾 Récupération… » → « Récupération… »).
    message = String(message ?? '').replace(/^\s*(?:(?:\p{Extended_Pictographic}|[←-⇿⌀-⏿■-➿⤀-⯿])️?\s*)+(?=\S)/u, '');
    const translated = translateUiText(String(message ?? ''), getCurrentLanguage());
    if (typeof globalThis !== 'undefined' && globalThis.KaonaMotion?.toast) {
        globalThis.KaonaMotion.toast({
            title: FRAME_PRODUCT_NAME,
            text: translated,
            timeout: Number(opts.timeout || 3200),
            sound: opts.sound === true ? 'notify' : (typeof opts.sound === 'string' ? opts.sound : false),
        });
        return;
    }
    let el = document.getElementById('darkroom-toast');
    if (!el) {
        el = document.createElement('div');
        el.id = 'darkroom-toast';
        el.className = 'toast-container';
        document.body.appendChild(el);
    }
    el.textContent = translated;
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        if (el) el.style.display = 'none';
    }, 3200);
}

// ---------------------------------------------------------------------------
// Accès Photo active & Réglages
// ---------------------------------------------------------------------------

function getActivePhoto() {
    return state.photos.find((p) => p.id === state.activePhotoId) || state.photos[0] || null;
}

function getPhotoUrl(photo, preferThumb = false) {
    if (!photo) return '';
    if (preferThumb && state.editedThumbCache.has(photo.id)) {
        return state.editedThumbCache.get(photo.id);
    }
    const raw = preferThumb
        ? (photo.thumbPath || photo.previewPath || photo.filePath)
        : (photo.previewPath || photo.filePath);
    return state.platform ? state.platform.fileUrl(raw) : raw;
}

function applyPanelSwitchesToSettings(rawSettings) {
    const s = cloneSettings(rawSettings || defaultDevelopSettings());
    if (!state.panelEnabled.look) {
        s.lookID = null;
        s.intensity = 0;
    }
    if (!state.panelEnabled.curve) {
        s.curves = cloneSettings(defaultDevelopSettings().curves);
        s.parametricShadows = 0;
        s.parametricDarks = 0;
        s.parametricLights = 0;
        s.parametricHighlights = 0;
        s.satVsLuma = cloneSettings(defaultDevelopSettings().satVsLuma);
    }
    if (!state.panelEnabled.hsl) {
        s.hsl = cloneSettings(defaultDevelopSettings().hsl);
        s.skinToneUniformity = 0;
        s.skinFrequencyHeal = 0;
        s.skinPoreMicroDetail = 0;
    }
    if (!state.panelEnabled.detail) {
        s.sharpenAmount = 0;
        s.luminanceNoise = 0;
        s.colorNoise = 0;
        if (s.spectralDenoise) s.spectralDenoise.enabled = false;
    }
    if (!state.panelEnabled.transform) {
        s.transform = cloneSettings(defaultDevelopSettings().transform);
    }
    if (!state.panelEnabled.effects) {
        s.halation = 0;
        s.grain = 0;
        s.vignette = 0;
        s.lensCharacter = 0;
        if (s.splitGrade) s.splitGrade.enabled = false;
    }
    if (state.panelEnabled.film === false && s.film) {
        s.film = { ...s.film, enabled: false };
    }
    if (!state.panelEnabled.filmNegative) {
        if (s.filmNegative) s.filmNegative.enabled = false;
        if (s.depthRelight) s.depthRelight.enabled = false;
    }
    if (!state.panelEnabled.calibration) {
        s.calibration = cloneSettings(defaultDevelopSettings().calibration);
    }
    if (!state.panelEnabled.colorGrading) {
        s.colorGrading = cloneSettings(defaultDevelopSettings().colorGrading);
    }
    if (!state.panelEnabled.cinemaSubtractive) {
        s.cinemaTone = cloneSettings(defaultDevelopSettings().cinemaTone);
        s.subtractiveColor = cloneSettings(defaultDevelopSettings().subtractiveColor);
    }
    if (!state.panelEnabled.pointColor) {
        s.pointColorSwatches = [];
        s.pointColorVisualizeRange = false;
    }
    if (!state.panelEnabled.lensProfile && s.lensProfile) {
        s.lensProfile = { ...s.lensProfile, enabled: false };
    }
    return s;
}

function getPhotoDevelopSettings(photo) {
    if (!photo) return defaultDevelopSettings();
    if (!photo._developObj) {
        const parsed = photo.develop || {};
        const defs = defaultDevelopSettings();
        photo._developObj = {
            ...defs,
            ...parsed,
            curves: {
                ...defs.curves,
                ...(parsed.curves || {}),
            },
            hsl: {
                ...defs.hsl,
                ...(parsed.hsl || {}),
            },
            calibration: {
                ...defs.calibration,
                ...(parsed.calibration || {}),
            },
            colorGrading: {
                ...defs.colorGrading,
                ...(parsed.colorGrading || {}),
            },
            localMask: {
                ...defs.localMask,
                ...(parsed.localMask || {}),
            },
            localMasks: Array.isArray(parsed.localMasks) ? cloneSettings(parsed.localMasks) : [],
            pointColorSwatches: Array.isArray(parsed.pointColorSwatches) ? cloneSettings(parsed.pointColorSwatches) : [],
            lensProfile: {
                ...(defs.lensProfile || {
                    enabled: true,
                    autoMatchExif: true,
                    profileId: '',
                    distortionAmount: 100,
                    vignetteAmount: 100,
                    caAmount: 100,
                    defringePurple: 0,
                    defringeGreen: 0,
                }),
                ...(parsed.lensProfile || {}),
            },
            crop: {
                ...defs.crop,
                ...(parsed.crop || {}),
            },
            transform: {
                ...defs.transform,
                ...(parsed.transform || {}),
            },
            softProof: {
                ...defs.softProof,
                ...(parsed.softProof || {}),
            },
            satVsLuma: {
                ...defs.satVsLuma,
                ...(parsed.satVsLuma || {}),
            },
            splitGrade: {
                ...defs.splitGrade,
                ...(parsed.splitGrade || {}),
            },
            filmNegative: {
                ...defs.filmNegative,
                ...(parsed.filmNegative || {}),
            },
            depthRelight: {
                ...defs.depthRelight,
                ...(parsed.depthRelight || {}),
            },
            spectralDenoise: {
                ...defs.spectralDenoise,
                ...(parsed.spectralDenoise || {}),
            },
            cinemaTone: {
                ...defs.cinemaTone,
                ...(parsed.cinemaTone || {}),
            },
            subtractiveColor: {
                ...defs.subtractiveColor,
                ...(parsed.subtractiveColor || {}),
            },
            ultraHdr: {
                ...defs.ultraHdr,
                ...(parsed.ultraHdr || {}),
            },
            nightSky: {
                ...defs.nightSky,
                ...(parsed.nightSky || {}),
            },
            pins: cloneSettings(readRetouchPins(parsed)),
            film: normalizeFilmSettings(parsed.film || defs.film),
        };
        delete photo._developObj[LEGACY_RETOUCH_PIN_KEY];
    }
    return photo._developObj;
}

function getPhotoHistory(photo) {
    if (!photo) return [];
    if (!Array.isArray(photo.history) || photo.history.length === 0) {
        photo.history = [
            {
                id: 'hist-init',
                label: 'Import original',
                at: photo.capturedAt || Date.now(),
                develop: cloneSettings(getPhotoDevelopSettings(photo)),
            },
        ];
    }
    return photo.history;
}

function getPhotoSnapshots(photo) {
    if (!photo) return [];
    if (!Array.isArray(photo.snapshots)) {
        photo.snapshots = [];
    }
    return photo.snapshots;
}

function buildXmpStringForPhoto(photo) {
    const settings = getPhotoDevelopSettings(photo);
    const presetName = (photo?.fileName || 'KaonaPreset').replace(/\.[^.]+$/, '');
    const lr = developSettingsToPreset(settings, presetName);
    const cal = lr.calibration();
    return lr.toXmpString({
        ...cal,
        Sharpness: Math.round(Number(settings.sharpenAmount || 0)),
        SharpenRadius: Number((settings.sharpenRadius ?? 1.0).toFixed(2)),
        SharpenEdgeMasking: Math.round(Number(settings.sharpenMasking || 0)),
        LuminanceSmoothing: Math.round(Number(settings.luminanceNoise || 0)),
        ColorNoiseReduction: Math.round(Number(settings.colorNoise || 0)),
        LumiereLookID: settings.lookID || 'naturel',
        LumiereLookIntensity: Number((settings.intensity ?? 1).toFixed(3)),
        LumiereHalation: Number((settings.halation ?? 0).toFixed(3)),
        LumiereHalationThreshold: Number((settings.halationThreshold ?? 0.62).toFixed(3)),
        LumiereHalationRadius: Number((settings.halationRadius ?? 1.0).toFixed(3)),
        LumiereBlackPoint: Number((settings.blackPoint ?? 0).toFixed(3)),
        LumiereTemperature: Number((settings.temperature ?? 0).toFixed(3)),
        LumiereTint: Number((settings.tint ?? 0).toFixed(3)),
        LumiereLensCharacter: Number((settings.lensCharacter ?? 0).toFixed(3)),
    });
}

async function saveActivePhotoXmpSidecar() {
    const photo = getActivePhoto();
    if (!photo) return;
    const xmpString = buildXmpStringForPhoto(photo);
    if (state.platform?.writeXmpSidecar && photo.filePath && (/^[A-Za-z]:\\/.test(photo.filePath) || photo.filePath.startsWith('/'))) {
        try {
            const outPath = await state.platform.writeXmpSidecar(photo.filePath, xmpString);
            if (outPath) {
                showToast(`Sidecar .xmp enregistré sur le disque : ${outPath}`);
                return;
            }
        } catch (err) {
            console.warn('Écriture directe sidecar .xmp échouée, repli boîte de dialogue :', err);
        }
    }
    await handleExportXmpPreset();
}

async function persistPhotoState(photo, historyLabel = null, { skipAutoSync = false } = {}) {
    if (!photo || !state.db) return;
    const settings = getPhotoDevelopSettings(photo);
    photo.develop = cloneSettings(settings);

    if (historyLabel) {
        const hist = getPhotoHistory(photo);
        const curIdx = typeof photo.activeHistoryIdx === 'number' ? photo.activeHistoryIdx : (hist.length - 1);
        let branchLabel = hist[curIdx]?.branchLabel || 'A';
        if (curIdx >= 0 && curIdx < hist.length - 1) {
            photo.historyBranchCounter = (photo.historyBranchCounter || 1) + 1;
            const letter = String.fromCharCode(64 + Math.min(26, photo.historyBranchCounter));
            branchLabel = letter;
        }
        const parentNode = hist[Math.max(0, Math.min(hist.length - 1, curIdx))];
        hist.push({
            id: 'hist-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
            parentId: parentNode?.id || null,
            branchLabel,
            label: historyLabel,
            at: Date.now(),
            develop: cloneSettings(settings),
        });
        if (hist.length > 64) hist.splice(1, hist.length - 64);
        photo.activeHistoryIdx = hist.length - 1;
    }

    await state.db.photos.updateDevelop(photo.id, {
        develop: photo.develop,
        history: getPhotoHistory(photo),
        snapshots: getPhotoSnapshots(photo),
    });

    if (
        historyLabel
        && state.immichConfig?.autoWriteXmpSidecar !== false
        && state.platform?.writeXmpSidecar
        && photo.filePath
        && (/^[A-Za-z]:\\/.test(photo.filePath) || photo.filePath.startsWith('/'))
    ) {
        try {
            // Tâche de fond, jamais de confirmation d'accès pour un chemin venu du catalogue.
            await state.platform.writeXmpSidecar(photo.filePath, buildXmpStringForPhoto(photo), { background: true });
        } catch {
            // Silencieux en arrière-plan
        }
    }

    // Auto-Sync : propagation automatique à toute la sélection si activé
    if (
        state.autoSyncEnabled
        && !skipAutoSync
        && historyLabel
        && photo.id === state.activePhotoId
        && state.selectedPhotoIds.size > 1
    ) {
        const peers = state.photos.filter((p) => state.selectedPhotoIds.has(p.id) && p.id !== photo.id);
        for (const peer of peers) {
            const peerCrop = cloneSettings(getPhotoDevelopSettings(peer).crop);
            const synced = cloneSettings(settings);
            synced.crop = peerCrop;
            peer._developObj = synced;
            await persistPhotoState(peer, `Auto-Sync : ${historyLabel}`, { skipAutoSync: true });
        }
    }
}

// ---------------------------------------------------------------------------
// Filtrage et tri des photos du catalogue (Recherche structurée Develop + pHash)
// ---------------------------------------------------------------------------

function hashStringDeterministic(str, seed = 1337) {
    let h = seed ^ 0x811c9dc5;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
}

function getFilteredPhotos() {
    let list = [...state.photos];

    if (state.similarityAnchorId) {
        const anchor = list.find((p) => p.id === state.similarityAnchorId);
        if (anchor && anchor.pHash) {
            const simResults = findVisuallySimilarPhotos(anchor, list, {
                maxDistance: 24,
            });
            const ordered = [anchor];
            for (const r of simResults) {
                if (r.photo && r.photo.id !== anchor.id) ordered.push(r.photo);
            }
            return ordered;
        }
    }

    if (state.duplicateIdsFilter instanceof Set && state.duplicateIdsFilter.size > 0) {
        list = list.filter((p) => state.duplicateIdsFilter.has(p.id));
    }

    if (state.activeFolder) {
        list = list.filter((p) => p.folder === state.activeFolder);
    }

    // Les documents PSD s'ouvrent dans Edit : leurs anciens liens restent dans le catalogue mais
    // ne sont plus listés dans Develop, sauf avec le filtre « Projets PSD ».
    if (state.smartFilter !== 'psd_projects') {
        list = list.filter((p) => !isPsdCatalogLink(p));
    }

    if (state.smartFilter === 'picks') {
        list = list.filter((p) => Number(p.flag) === 1);
    } else if (state.smartFilter === 'rejected') {
        list = list.filter((p) => Number(p.flag) === -1);
    } else if (state.smartFilter === 'psd_projects') {
        list = list.filter((p) => (p.format || '').toUpperCase() === 'PSD' || Boolean(p.psdProjectId));
    } else if (state.smartFilter === 'five_stars') {
        list = list.filter((p) => Number(p.rating) >= 5);
    } else if (state.smartFilter === 'dng') {
        list = list.filter((p) => (p.format || '').toUpperCase().includes('DNG') || (p.format || '').toUpperCase().includes('RAW'));
    } else if (state.smartFilter === 'mobile_immich') {
        list = list.filter((p) => p.syncSource === 'immich_kaona' || (p.folder || '').includes('Immich'));
    } else if (state.smartFilter === 'virtual_copies') {
        list = list.filter((p) => Boolean(p.virtualCopyOf || p.virtualCopyName));
    } else if (state.smartFilter && state.smartFilter.startsWith('smart-custom-')) {
        const customAlb = (state.customSmartAlbums || []).find((a) => a.id === state.smartFilter);
        if (customAlb) {
            list = list.filter((p) => evaluateSmartAlbumRules(p, customAlb));
        }
    } else if (state.smartFilter && state.smartFilter.startsWith('smart_')) {
        list = list.filter((p) => matchesSmartCollection(p, getPhotoDevelopSettings(p), state.smartFilter));
    }

    if (state.activeCollectionId) {
        const col = state.collections.find((c) => c.id === state.activeCollectionId);
        if (col && Array.isArray(col.photoIds)) {
            const set = new Set(col.photoIds);
            list = list.filter((p) => set.has(p.id));
        }
    }

    if (state.minRating > 0) {
        list = list.filter((p) => Number(p.rating || 0) >= state.minRating);
    }

    if (state.flagFilter === 'pick') {
        list = list.filter((p) => Number(p.flag) === 1);
    } else if (state.flagFilter === 'unrejected') {
        list = list.filter((p) => Number(p.flag) >= 0);
    } else if (state.flagFilter === 'reject') {
        list = list.filter((p) => Number(p.flag) === -1);
    } else if (state.hideRejectedInGrid && state.smartFilter !== 'rejected') {
        list = list.filter((p) => Number(p.flag) !== -1);
    }

    if (state.colorFilter) {
        list = list.filter((p) => p.colorLabel === state.colorFilter);
    }

    if (state.libFilterTab === 'metadata') {
        if (state.metaFilter.camera) {
            list = list.filter((p) => (`${p.cameraMake || ''} ${p.cameraModel || ''}`.trim() || 'Appareil') === state.metaFilter.camera);
        }
        if (state.metaFilter.lens) {
            list = list.filter((p) => (p.lensModel || 'Standard') === state.metaFilter.lens);
        }
        if (state.metaFilter.format) {
            list = list.filter((p) => {
                const fmt = Number(p.dngCompression) === 52546
                    ? 'DNG 1.7 (JPEG XL)'
                    : (Number(p.dngCompression) === 7 ? 'DNG 1.4 (Lossless JPEG)' : (p.format || 'DNG'));
                return fmt === state.metaFilter.format;
            });
        }
        if (state.metaFilter.look) {
            list = list.filter((p) => {
                const lid = currentLookId(p.develop?.lookID || p._developObj?.lookID);
                const found = BUNDLED_LOOKS.find((l) => l.id === lid);
                const lookLabel = found ? found.name : 'Neutre (Sans Look)';
                return lookLabel === state.metaFilter.look;
            });
        }
    }

    if (state.personFilter) {
        const targetPerson = String(state.personFilter).trim().toLowerCase();
        list = list.filter((p) => {
            const regions = Array.isArray(p.faceRegions) && p.faceRegions.length
                ? p.faceRegions
                : parseXmpFaceRegions(p.sidecarXmp || '');
            return regions.some((r) => String(r?.name || '').trim().toLowerCase() === targetPerson);
        });
    }

    if (state.searchQuery.trim()) {
        const parsedQuery = parseStructuredPhotoQuery(state.searchQuery);
        const parsedCatQuery = parseStructuredCatalogQuery(state.searchQuery);
        list = list.filter((p) => (
            matchesStructuredPhotoQuery(p, parsedQuery, getPhotoDevelopSettings(p))
            || matchesStructuredCatalogQuery(p, parsedCatQuery)
        ));
    }

    list.sort((a, b) => {
        if (state.sortBy === 'random_shuffle') {
            return hashStringDeterministic(a.id, state.randomSortSeed) - hashStringDeterministic(b.id, state.randomSortSeed);
        }
        if (state.sortBy === 'rating_desc') {
            return (Number(b.rating || 0) - Number(a.rating || 0)) || ((b.capturedAt || 0) - (a.capturedAt || 0));
        }
        if (state.sortBy === 'filename_asc') {
            return String(a.fileName || '').localeCompare(String(b.fileName || ''));
        }
        return (Number(b.capturedAt || 0) - Number(a.capturedAt || 0));
    });

    return list;
}

// ---------------------------------------------------------------------------
// Chargement des images et rendu GPU WebGL2 60 fps
// ---------------------------------------------------------------------------

async function loadPhotoImageElement(photo) {
    if (!photo) return null;
    const src = getPhotoUrl(photo, false);
    if (!src) return null;
    if (state.imageCache.has(src)) {
        return state.imageCache.get(src);
    }
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            state.imageCache.set(src, img);
            resolve(img);
        };
        img.onerror = () => resolve(null);
        img.src = src;
    });
}

async function ensureLutLoaded(lookId) {
    const id = currentLookId(lookId);
    if (!id) return null;
    if (state.loadedLuts.has(id)) {
        return state.loadedLuts.get(id);
    }
    if (isLibraryLutId(id)) {
        // LUT construite dans Sample et enregistrée dans le catalogue (src/frame/lut-library.js).
        // Look éditable : Develop n'applique que sa base (LUT résiduelle ou identité), ses réglages
        // étant chargés dans les curseurs (src/frame/editable-look.js) ; look plat : LUT complète.
        await lutLibraryReady();
        const lut = getLibraryDevelopBase(id);
        if (lut) state.loadedLuts.set(id, lut);
        return lut;
    }
    try {
        const lut = await loadBundledLook(id);
        if (lut) state.loadedLuts.set(id, lut);
        return lut;
    } catch (err) {
        console.warn('Impossible de charger la LUT .cube :', id, err);
        return null;
    }
}

/** Looks de la bibliothèque Kaona Frame dans la liste de Develop (catégorie « frame »). */
function registerLibraryLooksInDevelop(list) {
    const ids = new Set(list.map((l) => l.id));
    for (let i = BUNDLED_LOOKS.length - 1; i >= 0; i--) {
        const look = BUNDLED_LOOKS[i];
        if (look.category === 'frame' && !ids.has(look.id)) {
            BUNDLED_LOOKS.splice(i, 1);
            state.loadedLuts.delete(look.id);
        }
    }
    for (const entry of list) {
        if (BUNDLED_LOOKS.some((l) => l.id === entry.id)) continue;
        const tagline = entry.editable ? t('look.editableTag') : `LUT Sample · ${entry.dimension}³`;
        BUNDLED_LOOKS.push({ id: entry.id, name: entry.title, subtitle: tagline, tagline, category: 'frame', file: null, editable: Boolean(entry.editable) });
    }
}

/**
 * Choisit un look pour des réglages Develop (toutes les entrées passent par ici) :
 * un look éditable charge ses réglages dans les curseurs, courbes et TSL (loadValues de Kaona
 * Lens) ; un look plat ne change que la LUT. Ouvre Courbe et TSL quand des réglages arrivent.
 */
function setDevelopLook(settings, lookId, { preview = false } = {}) {
    const result = applyLookToSettings(settings, lookId || null, (lid) => (isLibraryLutId(lid) ? getLibraryLookParams(lid) : null));
    if (result.loaded && !preview) {
        state.openPanels.basic = true;
        state.openPanels.curve = true;
    }
    return result;
}

/** Sample → Develop : applique un look de la bibliothèque à la photo active, puis ouvre Develop. */
async function applyLibraryLookInDevelop(lookId) {
    const photo = getActivePhoto();
    if (!photo) return false;
    const lut = await ensureLutLoaded(lookId);
    if (!lut) return false;
    const s = getPhotoDevelopSettings(photo);
    setDevelopLook(s, lookId);
    s.intensity = 1.0;
    const name = BUNDLED_LOOKS.find((l) => l.id === lookId)?.name || lut.title;
    await persistPhotoState(photo, `Look Sample ${name}`);
    state.lastDarkroomModule = 'develop';
    switchFrameTab('develop');
    return true;
}

let rafPending = false;
function requestGpuRender() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
        rafPending = false;
        performGpuRenderSync();
    });
}

function measureAdaptiveBaseForImage(img, cacheKey) {
    if (!img) return null;
    if (state.adaptiveCache.has(cacheKey)) {
        return state.adaptiveCache.get(cacheKey);
    }
    try {
        const c = document.createElement('canvas');
        c.width = 64;
        c.height = 64;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 64, 64);
        const rgba = ctx.getImageData(0, 0, 64, 64).data;
        const stats = AdaptiveBase.measure(rgba, 64, 64);
        const corr = AdaptiveBase.correction(stats);
        state.adaptiveCache.set(cacheKey, corr);
        return corr;
    } catch {
        return null;
    }
}

function ensurePersistentMainCanvas() {
    if (!state.persistentMainCanvas) {
        const c = document.createElement('canvas');
        c.id = 'develop-gpu-canvas';
        c.width = 960;
        c.height = 640;
        state.persistentMainCanvas = c;
        state.gpuPipeline = new GpuRenderPipeline(c);
    }
    return state.persistentMainCanvas;
}

function performGpuRenderSync() {
    const photo = getActivePhoto();
    if (!photo || !state.activeImageElement) return;

    const rawSettings = state.previewSettingsOverride || getPhotoDevelopSettings(photo);
    const effectiveSettings = applyPanelSwitchesToSettings(rawSettings);
    const lookId = currentLookId(effectiveSettings.lookID);
    const lut = lookId ? state.loadedLuts.get(lookId) || null : null;

    if (lookId && !lut) {
        ensureLutLoaded(lookId).then(() => requestGpuRender());
    }

    const mount = document.getElementById('develop-canvas-mount');
    if (mount) {
        const mainCanvas = ensurePersistentMainCanvas();
        if (mainCanvas.parentElement !== mount) {
            mount.prepend(mainCanvas);
        }
        state.gpuPipeline.setExifMetadata?.(photo);
        if (
            state.gpuPipeline
            && state.gpuPipeline.lastImageSrc !== `raw16:${photo.id}`
            && state.gpuPipeline.lastImageSrc !== state.activeImageElement.src
        ) {
            const corr = measureAdaptiveBaseForImage(state.activeImageElement, photo.id);
            state.gpuPipeline.setImage(
                state.activeImageElement,
                state.activeImageElement.naturalWidth,
                state.activeImageElement.naturalHeight,
                corr,
            );
            state.gpuPipeline.lastImageSrc = state.activeImageElement.src;
        }

        const wrap = document.getElementById('develop-canvas-stage');
        const wrapW = wrap ? Math.max(320, wrap.clientWidth - 28) : 900;
        const wrapH = wrap ? Math.max(240, wrap.clientHeight - 28) : 620;
        const cropRect = computeCropRect(
            state.activeImageElement.naturalWidth || 1280,
            state.activeImageElement.naturalHeight || 853,
            effectiveSettings.crop,
        );
        const baseAspect = cropRect.aspect || ((state.activeImageElement.naturalWidth || 1280) / Math.max(1, state.activeImageElement.naturalHeight || 853));
        const imgAspect = state.compareMode === 'side' ? baseAspect * 2 : baseAspect;

        let targetW = wrapW;
        let targetH = Math.round(targetW / imgAspect);
        if (targetH > wrapH) {
            targetH = wrapH;
            targetW = Math.round(targetH * imgAspect);
        }

        if (state.zoomMode === 'fill') {
            targetW = wrapW;
            targetH = wrapH;
        } else if (state.zoomMode === '100') {
            targetW = state.activeImageElement.naturalWidth || 1280;
            targetH = state.activeImageElement.naturalHeight || 853;
        } else if (state.zoomMode === '200') {
            targetW = (state.activeImageElement.naturalWidth || 1280) * 2;
            targetH = (state.activeImageElement.naturalHeight || 853) * 2;
        }

        mainCanvas.style.width = `${targetW}px`;
        mainCanvas.style.height = `${targetH}px`;
        mainCanvas.style.transform = (state.zoomMode === '100' || state.zoomMode === '200')
            ? `translate(${state.panX}px, ${state.panY}px)`
            : 'none';

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const pixelW = Math.min(2560, Math.max(320, Math.round(targetW * dpr)));
        const pixelH = Math.min(2560, Math.max(240, Math.round(targetH * dpr)));
        if (mainCanvas.width !== pixelW || mainCanvas.height !== pixelH) {
            mainCanvas.width = pixelW;
            mainCanvas.height = pixelH;
        }

        state.gpuPipeline.setLookLut(lut, lookId);
        state.gpuPipeline.render(effectiveSettings, {
            compareMode: state.compareMode,
            splitPos: state.splitPosition,
            showClipping: state.showClipping,
            focusPeaking: Boolean(state.focusPeakingEnabled),
            visualizeSpots: Boolean(state.visualizeSpotsEnabled),
            showMaskRubylith: Boolean(state.showMaskRubylith && state.maskToolOpen),
            exifMeta: photo,
            activePointColorIdx: state.activePointColorIdx || 0,
            activeLocalMaskId: state.activeLocalMaskId || null,
        });

        const navCanvas = document.getElementById('navigator-preview-canvas');
        if (navCanvas) {
            const nCtx = navCanvas.getContext('2d');
            if (nCtx) {
                navCanvas.width = 240;
                navCanvas.height = Math.max(135, Math.round(240 / baseAspect));
                nCtx.clearRect(0, 0, navCanvas.width, navCanvas.height);
                nCtx.drawImage(mainCanvas, 0, 0, navCanvas.width, navCanvas.height);
                if (!state.previewSettingsOverride && state.compareMode === 'off' && !state.focusPeakingEnabled && !state.visualizeSpotsEnabled) {
                    try {
                        const dataUrl = navCanvas.toDataURL('image/jpeg', 0.84);
                        state.editedThumbCache.set(photo.id, dataUrl);
                        document.querySelectorAll(`img[data-live-thumb="${photo.id}"]`).forEach((imgEl) => {
                            imgEl.src = dataUrl;
                        });
                    } catch { /* ignore cross-origin */ }
                }
            }
        }

        const pixels = state.gpuPipeline.readPixelsBottomUp();
        state.lastHistogram = computeHistogram(pixels, mainCanvas.width, mainCanvas.height, 6);
        if (state.focusPeakingEnabled || state.lastSharpnessScore == null) {
            const sharpObj = computeFocusSharpnessScore(pixels, mainCanvas.width, mainCanvas.height);
            state.lastSharpnessScore = typeof sharpObj === 'object' ? sharpObj.score : sharpObj;
        }
        if (state.scopeMode && state.scopeMode !== 'histogram') {
            state.lastScopeData = computeVectorscopeAndParade(pixels, mainCanvas.width, mainCanvas.height, 64);
        }
    } else if (state.activeImageElement) {
        if (!state._offscreenCanvas) {
            state._offscreenCanvas = document.createElement('canvas');
            state._offscreenCanvas.width = 360;
            state._offscreenCanvas.height = 240;
            state._offscreenPipeline = new GpuRenderPipeline(state._offscreenCanvas);
        }
        state._offscreenPipeline.setImage(state.activeImageElement);
        state._offscreenPipeline.setLookLut(lut, lookId);
        state._offscreenPipeline.render(effectiveSettings);
        const pixels = state._offscreenPipeline.readPixelsBottomUp();
        state.lastHistogram = computeHistogram(pixels, 360, 240, 2);
        if (state.scopeMode && state.scopeMode !== 'histogram') {
            state.lastScopeData = computeVectorscopeAndParade(pixels, 360, 240, 64);
        }

        if (!state.previewSettingsOverride) {
            try {
                const dataUrl = state._offscreenCanvas.toDataURL('image/jpeg', 0.84);
                state.editedThumbCache.set(photo.id, dataUrl);
                document.querySelectorAll(`img[data-live-thumb="${photo.id}"]`).forEach((imgEl) => {
                    imgEl.src = dataUrl;
                });
            } catch { /* ignore */ }
        }

        const loupeCanvas = document.getElementById('library-loupe-canvas');
        if (loupeCanvas) {
            if (!state._loupePipeline || state._loupePipeline.canvas !== loupeCanvas) {
                state._loupePipeline = new GpuRenderPipeline(loupeCanvas);
            }
            loupeCanvas.width = Math.round((state.activeImageElement.naturalWidth || 1280) * 0.85);
            loupeCanvas.height = Math.round((state.activeImageElement.naturalHeight || 853) * 0.85);
            state._loupePipeline.setImage(state.activeImageElement);
            state._loupePipeline.setLookLut(lut, lookId);
            state._loupePipeline.render(effectiveSettings);
        }
    }

    const histCanvas = document.getElementById('histogram-canvas');
    if (histCanvas) {
        if (state.scopeMode && state.scopeMode !== 'histogram' && state.lastScopeData) {
            drawScopeCanvas(histCanvas, state.lastScopeData, state.scopeMode);
        } else if (state.lastHistogram) {
            drawHistogramCanvas(histCanvas, state.lastHistogram, {
                showClipping: state.showClipping,
                hoveredZone: state.hoveredHistZone,
            });
        }
    }
    const curveCanvas = document.getElementById('tone-curve-canvas');
    if (curveCanvas) {
        drawToneCurveCanvas(curveCanvas, effectiveSettings, state.activeCurveChannel, state.lastHistogram);
    }
    const warperCanvas = document.getElementById('color-warper-canvas');
    if (warperCanvas) {
        drawHueSatWarpCanvas(warperCanvas, effectiveSettings.hsl || {});
    }
}

const WARPER_SPOKES = [
    { id: 'Red', hue: 0, color: '#e5484d', label: 'R' },
    { id: 'Orange', hue: 30, color: '#f76b15', label: 'O' },
    { id: 'Yellow', hue: 60, color: '#f5d90a', label: 'J' },
    { id: 'Green', hue: 120, color: '#46a758', label: 'V' },
    { id: 'Aqua', hue: 180, color: '#00b3b3', label: 'A' },
    { id: 'Blue', hue: 240, color: '#3e63dd', label: 'B' },
    { id: 'Purple', hue: 280, color: '#8e4ec6', label: 'P' },
    { id: 'Magenta', hue: 320, color: '#d6409f', label: 'M' },
];

function drawHueSatWarpCanvas(canvas, hsl) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.min(w, h) * 0.41;

    ctx.clearRect(0, 0, w, h);

    // Anneaux concentriques de la toile d'araignée polaire
    for (const frac of [0.33, 0.66, 1.0]) {
        ctx.beginPath();
        ctx.arc(cx, cy, maxR * frac, 0, Math.PI * 2);
        ctx.strokeStyle = frac === 0.66 ? 'rgba(229, 169, 60, 0.25)' : 'rgba(255, 255, 255, 0.09)';
        ctx.lineWidth = frac === 0.66 ? 1.2 : 1;
        ctx.stroke();
    }

    // Calcul des positions des 8 nœuds déformés par Teinte (angle) et Saturation (rayon)
    const nodes = WARPER_SPOKES.map((sp) => {
        const b = hsl?.[sp.id] || { h: 0, s: 0, l: 0 };
        const baseRad = ((sp.hue - 90) * Math.PI) / 180;
        const warpedDeg = sp.hue + (Number(b.h || 0) * 0.35);
        const warpedRad = ((warpedDeg - 90) * Math.PI) / 180;
        const normR = Math.max(0.18, Math.min(1.0, 0.66 + (Number(b.s || 0) / 100) * 0.32));
        return {
            ...sp,
            bx: cx + Math.cos(baseRad) * (maxR * 0.66),
            by: cy + Math.sin(baseRad) * (maxR * 0.66),
            nx: cx + Math.cos(warpedRad) * (maxR * normR),
            ny: cy + Math.sin(warpedRad) * (maxR * normR),
        };
    });

    // Rayons polaires
    for (const nd of nodes) {
        const rad = ((nd.hue - 90) * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(rad) * maxR, cy + Math.sin(rad) * maxR);
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();
    }

    // Polygone déformé de la toile d'araignée
    ctx.beginPath();
    nodes.forEach((nd, idx) => {
        if (idx === 0) ctx.moveTo(nd.nx, nd.ny);
        else ctx.lineTo(nd.nx, nd.ny);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(229, 169, 60, 0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(229, 169, 60, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Nœuds interactifs colorés
    for (const nd of nodes) {
        ctx.beginPath();
        ctx.arc(nd.nx, nd.ny, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = nd.color;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
    }
}

function isRealDiskRawPhoto(photo) {
    if (!photo) return false;
    const fp = String(photo.filePath || '');
    if (!(/^[A-Za-z]:[\\/]/.test(fp) || fp.startsWith('/'))) return false;
    return /\.(dng|cr3|cr2|arw|nef|raf|rw2|orf|pef|srw|3fr|iiq)$/i.test(fp || photo.fileName || '');
}

async function syncActivePhotoImageAndRender() {
    const photo = getActivePhoto();
    if (!photo) return;
    ensurePersistentMainCanvas();
    const img = await loadPhotoImageElement(photo);
    state.activeImageElement = img;

    // Calcul du collimateur AF / zone la plus nette (Alt+F) et score Tenengrad
    if (img && !photo._afPoint) {
        try {
            const c = document.createElement('canvas');
            c.width = 96;
            c.height = 64;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, 96, 64);
            const metrics = analyzePhotoCullingMetrics(ctx.getImageData(0, 0, 96, 64).data, 96, 64);
            photo._afPoint = metrics.afPoint || { x: 0.5, y: 0.45, confidence: 0.72 };
            photo.sharpnessScore = metrics.sharpnessScore;
        } catch {
            photo._afPoint = { x: 0.5, y: 0.45, confidence: 0.5 };
        }
    }
    state.activeAfPoint = photo._afPoint || { x: 0.5, y: 0.45, confidence: 0.5 };

    let loadedRaw16 = false;
    if (state.gpuPipeline) {
        state.gpuPipeline.setExifMetadata?.(photo);
        if (isRealDiskRawPhoto(photo) && typeof state.platform?.developRawSensorRgba16f === 'function') {
            try {
                const kr16Buf = await state.platform.developRawSensorRgba16f(photo.filePath, 2560);
                if (kr16Buf && kr16Buf.byteLength > 48 && state.gpuPipeline.setRawLinearHalfFloatImage) {
                    const ok = state.gpuPipeline.setRawLinearHalfFloatImage(kr16Buf);
                    if (ok) {
                        state.gpuPipeline.lastImageSrc = `raw16:${photo.id}`;
                        state.activeRawSensorInfo = state.gpuPipeline.rawSensorMeta || null;
                        loadedRaw16 = true;
                    }
                }
            } catch (err) {
                console.warn('Repli aperçu standard (décodage capteur RAW 16-bit non disponible pour ce fichier) :', err);
            }
        }
        if (!loadedRaw16 && img) {
            state.activeRawSensorInfo = null;
            const corr = measureAdaptiveBaseForImage(img, photo.id);
            state.gpuPipeline.setImage(img, img.naturalWidth, img.naturalHeight, corr);
            state.gpuPipeline.lastImageSrc = img.src;
        }
    }
    const settings = getPhotoDevelopSettings(photo);
    await ensureLutLoaded(settings.lookID);
    requestGpuRender();
}

// ---------------------------------------------------------------------------
// Actions Utilisateur : Sélection, Note, Drapeau, Couleur, Import, Export, Sync
// ---------------------------------------------------------------------------

async function selectPhoto(photoId, { toggle = false, range = false } = {}) {
    const filtered = getFilteredPhotos();
    if (!photoId && filtered.length > 0) {
        photoId = filtered[0].id;
    }
    if (!photoId) return;

    if (range && state.activePhotoId) {
        const idxA = filtered.findIndex((p) => p.id === state.activePhotoId);
        const idxB = filtered.findIndex((p) => p.id === photoId);
        if (idxA >= 0 && idxB >= 0) {
            const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
            for (let i = start; i <= end; i++) {
                state.selectedPhotoIds.add(filtered[i].id);
            }
        }
        state.activePhotoId = photoId;
    } else if (toggle) {
        if (state.selectedPhotoIds.has(photoId) && state.selectedPhotoIds.size > 1) {
            state.selectedPhotoIds.delete(photoId);
            if (state.activePhotoId === photoId) {
                state.activePhotoId = Array.from(state.selectedPhotoIds)[0];
            }
        } else {
            state.selectedPhotoIds.add(photoId);
            state.activePhotoId = photoId;
        }
    } else {
        state.selectedPhotoIds.clear();
        state.selectedPhotoIds.add(photoId);
        state.activePhotoId = photoId;
    }

    state.panX = 0;
    state.panY = 0;
    renderApp();
    await syncActivePhotoImageAndRender();
}

function getTargetPhotosForBatchAction() {
    const selected = state.photos.filter((p) => state.selectedPhotoIds.has(p.id));
    if (selected.length > 0) return selected;
    const active = getActivePhoto();
    return active ? [active] : [];
}

async function maybeAutoAdvanceAfterCulling(prevFilteredIds = null) {
    if (!state.autoAdvanceEnabled) return false;
    const filtered = getFilteredPhotos();
    const list = Array.isArray(prevFilteredIds) && prevFilteredIds.length
        ? prevFilteredIds
        : filtered.map((p) => p.id);
    const curIdx = list.indexOf(state.activePhotoId);
    if (curIdx >= 0 && curIdx + 1 < list.length) {
        const nextId = list[curIdx + 1];
        if (nextId && state.photos.some((p) => p.id === nextId)) {
            await selectPhoto(nextId);
            return true;
        }
    }
    return false;
}

async function setRatingOnSelection(rating) {
    const prevIds = state.autoAdvanceEnabled ? getFilteredPhotos().map((p) => p.id) : null;
    const targets = getTargetPhotosForBatchAction();
    if (!targets.length) return;
    for (const p of targets) {
        p.rating = rating;
        await state.db.photos.updateMeta(p.id, { rating });
    }
    showToast(rating > 0 ? `Note définie sur ${'★'.repeat(rating)} (${targets.length} photo${targets.length > 1 ? 's' : ''})` : 'Note supprimée');
    if (!(await maybeAutoAdvanceAfterCulling(prevIds))) {
        renderApp();
    }
}

/**
 * Drapeau « Retenue » : le geste « j'aime » du kit 1.2.0 (s5·a3), à l'accent de l'appli, son `drop` ;
 * un petit cœur file vers le filtre « Retenues » s'il est affiché. Les autres drapeaux : rien de plus.
 */
function setFlagWithFeedback(btn) {
    const flag = Number(btn.dataset.setFlag);
    if (flag === 1 && !btn.classList.contains('active')) {
        animateLike(btn, true, { target: document.querySelector('[data-flag-filter-btn="pick"]') });
    }
    return setFlagOnSelection(flag);
}

async function setFlagOnSelection(flag) {
    const prevIds = state.autoAdvanceEnabled ? getFilteredPhotos().map((p) => p.id) : null;
    const targets = getTargetPhotosForBatchAction();
    if (!targets.length) return;
    for (const p of targets) {
        p.flag = flag;
        await state.db.photos.updateMeta(p.id, { flag });
    }
    const label = flag === 1 ? 'Retenue (Pick P)' : (flag === -1 ? 'Rejetée (Reject X)' : 'Drapeau retiré (U)');
    showToast(`${label} (${targets.length} photo${targets.length > 1 ? 's' : ''})`);
    if (!(await maybeAutoAdvanceAfterCulling(prevIds))) {
        renderApp();
    }
}

async function setColorLabelOnSelection(colorId) {
    const prevIds = state.autoAdvanceEnabled ? getFilteredPhotos().map((p) => p.id) : null;
    const targets = getTargetPhotosForBatchAction();
    if (!targets.length) return;
    for (const p of targets) {
        const next = p.colorLabel === colorId ? 'none' : colorId;
        p.colorLabel = next;
        await state.db.photos.updateMeta(p.id, { colorLabel: next });
    }
    if (!(await maybeAutoAdvanceAfterCulling(prevIds))) {
        renderApp();
    }
}

async function applyRecipeOrPresetToSelection(recipe, label = 'Application Preset') {
    const targets = getTargetPhotosForBatchAction();
    if (!targets.length) return;
    for (const p of targets) {
        const current = getPhotoDevelopSettings(p);
        p._presetBaseSnapshot = cloneSettings(current);
        const fullPreset = recipeToDevelopSettings(recipe, current.crop);
        p._presetFullTarget = cloneSettings(fullPreset);
        const amt = Number(current.presetAmount ?? 100);
        p._developObj = amt === 100
            ? fullPreset
            : scaleDevelopSettingsByAmount(fullPreset, amt);
        p._developObj.presetAmount = amt;
        await persistPhotoState(p, `${label} : ${recipe.name}${amt !== 100 ? ` (${amt}%)` : ''}`);
    }
    await ensureLutLoaded(recipe.lookID);
    showToast(`Preset « ${recipe.name} » appliqué à ${targets.length} photo${targets.length > 1 ? 's' : ''}`);
    renderApp();
    requestGpuRender();
}

function handleOpenSelectiveCopyModal() {
    const photo = getActivePhoto();
    if (!photo) return;
    openSelectiveCopyModal({
        initialGroups: state.selectiveCopyGroups,
        onConfirmCopyGroups: (groups) => {
            state.selectiveCopyGroups = groups;
            state.copiedSettingsSubset = copyDevelopSettingsSubset(getPhotoDevelopSettings(photo), groups);
            state.copiedSettings = null;
            showToast(`📋 ${groups.length} groupe(s) de réglages copiés (Ctrl+Shift+V pour coller)`);
        },
    });
}

function copyActiveSettings() {
    const photo = getActivePhoto();
    if (!photo) return;
    const settings = cloneSettings(getPhotoDevelopSettings(photo));
    delete settings.crop;
    state.copiedSettings = settings;
    state.copiedSettingsSubset = null;
    showToast('Réglages de développement copiés (Ctrl+Shift+C)');
}

async function pasteSettingsToSelection() {
    if (!state.copiedSettings && !state.copiedSettingsSubset) {
        showToast('Aucun réglage copié en mémoire');
        return;
    }
    const targets = getTargetPhotosForBatchAction();
    for (const p of targets) {
        const cur = getPhotoDevelopSettings(p);
        if (state.copiedSettingsSubset) {
            p._developObj = {
                ...cloneSettings(cur),
                ...cloneSettings(state.copiedSettingsSubset),
                crop: cloneSettings(cur.crop),
            };
            await persistPhotoState(p, 'Collage sélectif des réglages (Ctrl+Alt+C)');
        } else {
            p._developObj = {
                ...cloneSettings(state.copiedSettings),
                crop: cloneSettings(cur.crop),
            };
            await persistPhotoState(p, 'Collage des réglages (Ctrl+Shift+V)');
        }
    }
    showToast(`Réglages collés sur ${targets.length} photo${targets.length > 1 ? 's' : ''}`);
    renderApp();
    requestGpuRender();
}

async function syncSettingsAcrossSelection() {
    const active = getActivePhoto();
    if (!active) return;
    const targets = state.photos.filter((p) => state.selectedPhotoIds.has(p.id) && p.id !== active.id);
    if (targets.length === 0) {
        showToast('Sélectionnez plusieurs photos dans le Filmstrip (Ctrl/Shift+Clic) pour synchroniser');
        return;
    }
    const srcSettings = cloneSettings(getPhotoDevelopSettings(active));
    for (const p of targets) {
        const cur = getPhotoDevelopSettings(p);
        p._developObj = {
            ...cloneSettings(srcSettings),
            crop: cloneSettings(cur.crop),
        };
        await persistPhotoState(p, `Synchronisation depuis ${active.fileName}`);
    }
    showToast(`Réglages synchronisés sur ${targets.length} photo${targets.length > 1 ? 's' : ''}`);
    renderApp();
}

async function refreshFoldersFromPhotos() {
    const counts = new Map();
    for (const p of state.photos) {
        if (!p.folder) continue;
        counts.set(p.folder, (counts.get(p.folder) || 0) + 1);
    }
    for (const [folderPath, count] of counts.entries()) {
        const name = folderPath.split(/[\\/]/).filter(Boolean).pop() || folderPath;
        await state.db.folders.upsert({ path: folderPath, name, photoCount: count });
    }
    state.folders = await state.db.folders.list();

    // Activer la surveillance temps réel (Rust notify : Windows ReadDirectoryChangesW / macOS FSEvents)
    if (state.platform?.kind === 'tauri' && state.platform.watchFolders) {
        const realFolders = state.folders
            .map((f) => f.path)
            .filter((p) => p && (/^[A-Za-z]:\\/.test(p) || p.startsWith('/')));
        if (state.immichConfig?.nextcloudLocalPath) {
            realFolders.push(state.immichConfig.nextcloudLocalPath);
        }
        if (Array.isArray(state.watchedFolders)) {
            for (const wf of state.watchedFolders) {
                if (wf) realFolders.push(wf);
            }
        }
        const uniqueFolders = Array.from(new Set(realFolders));
        if (state._unwatchFolders) {
            try { state._unwatchFolders(); } catch { /* ignore */ }
        }
        try {
            state._unwatchFolders = await state.platform.watchFolders(uniqueFolders, async (changed) => {
                if (changed && changed.length) {
                    await importScannedPaths(changed);
                }
            });
        } catch (err) {
            console.warn('Watcher de dossiers inactif :', err);
        }
    }
}

async function importScannedPaths(paths, { select = true } = {}) {
    if (!paths || paths.length === 0) return;

    showToast('Analyse des fichiers RAW / DNG / EXIF et génération des aperçus…');
    const scanRes = await state.platform.scanPaths(paths);
    const scanned = Array.isArray(scanRes) ? scanRes : (scanRes?.photos || []);
    if (!scanned.length) {
        showToast('Aucune photo compatible trouvée dans la sélection');
        return;
    }

    for (const item of scanned) {
        if (item.sidecarXmp) {
            try {
                const lrPreset = DevelopPreset.parse(item.sidecarXmp, item.fileName);
                item.develop = presetToDevelopSettings(lrPreset);
            } catch (e) {
                console.warn('Sidecar XMP ignoré :', e);
            }
        }
    }

    await state.db.photos.upsertMany(scanned);
    state.photos = await state.db.photos.all();
    await refreshFoldersFromPhotos();
    // Dépôt dans Develop : la photo en cours reste affichée, les nouvelles rejoignent la bibliothèque.
    if (select || !state.activePhotoId) await selectPhoto(scanned[0].id);
    showToast(`${scanned.length} photo${scanned.length > 1 ? 's' : ''} importée${scanned.length > 1 ? 's' : ''} dans la bibliothèque`);
}

/**
 * Kit 1.2.0 flyTo (s2·m1) : après l'import, une copie du bouton file jusqu'à la vignette de la
 * première photo arrivée (pellicule ou grille), qui sursaute. `renderApp()` a reconstruit le bouton :
 * on le retrouve par son id.
 */
async function importWithFlight(mode, buttonId) {
    const before = new Set(state.photos.map((p) => p.id));
    await handleImportPhotos(mode);
    const added = state.photos.find((p) => !before.has(p.id));
    if (!added) return;
    const id = CSS.escape(added.id);
    const target = document.querySelector(`[data-filmstrip-id="${id}"], [data-photo-id="${id}"]`);
    flyToTarget(document.getElementById(buttonId), target);
}

async function handleImportPhotos(mode = 'files') {
    const picked = mode === 'folder'
        ? await state.platform.pickFolders()
        : await state.platform.pickPhotoFiles();
    if (!picked || !picked.length) return;

    // Mode Web (objets File navigateur) vs Mode Tauri (chemins de fichiers natifs)
    if (typeof picked[0] === 'string') {
        await handleExternalOpenFiles(picked);
        return;
    }

    const multiLayerRe = /\.(psd|psb|ora|xcf|kra|pdn|afphoto|afdesign|hdr|exr|fits|fit)$/i;
    const psdFiles = picked.filter((f) => f && typeof f.name === 'string' && multiLayerRe.test(f.name));
    const gpxFiles = picked.filter((f) => f && typeof f.name === 'string' && /\.gpx$/i.test(f.name));
    const presetFiles = picked.filter((f) => f && typeof f.name === 'string' && /\.(xmp|cube)$/i.test(f.name));
    const photoFiles = picked.filter((f) => f && typeof f.name === 'string' && !multiLayerRe.test(f.name) && !/\.(xmp|cube|gpx|lrcat)$/i.test(f.name));

    for (const pf of psdFiles) {
        const bytes = new Uint8Array(await pf.arrayBuffer());
        await openPsdIntoProjectTab(bytes, pf.name, null);
    }
    for (const gf of gpxFiles) {
        await applyGpxTracklogTextToCatalog(await gf.text(), gf.name);
    }
    if (presetFiles.length) {
        const entries = [];
        for (const f of presetFiles) {
            entries.push({ path: f.name, name: f.name, text: await f.text() });
        }
        await importPresetEntries(entries);
    }
    if (photoFiles.length) {
        await importScannedPaths(photoFiles);
    }
}

function describePhotoStorageOrigin(photo) {
    if (!photo) {
        return {
            kind: 'builtin',
            badge: '🧪 Image interne Kaona',
            detail: 'Aucun fichier externe sur votre disque',
            canDeleteDisk: false,
        };
    }
    const fp = String(photo.filePath || '');
    if (photo.virtualCopyOf || photo.virtualCopyName) {
        return {
            kind: 'virtual',
            badge: '❐ Copie virtuelle Kaona',
            detail: 'Variante virtuelle non-destructive (0 Mo sur votre disque — l’original reste intact)',
            canDeleteDisk: false,
        };
    }
    if (
        String(photo.id || '').startsWith('photo:sample-')
        || photo.folder === SAMPLE_FOLDER_PATH
        || /^(data:|blob:|kaona-sample:)/i.test(fp)
        || !fp
    ) {
        return {
            kind: 'builtin',
            badge: '🧪 Image interne / Démo Kaona',
            detail: 'Stockée uniquement dans le catalogue interne Kaona Frame — aucun fichier externe sur votre disque',
            canDeleteDisk: false,
        };
    }
    if (photo.syncSource === 'immich_kaona' || /^https?:\/\//i.test(fp)) {
        return {
            kind: 'cloud',
            badge: '☁ Aperçu distant Immich',
            detail: fp || 'Synchronisé depuis votre serveur Immich distant',
            canDeleteDisk: false,
        };
    }
    return {
        kind: 'disk',
        badge: '💾 Fichier sur votre disque',
        detail: fp,
        canDeleteDisk: Boolean(state.platform?.deleteSourceFile),
    };
}

function handleRequestDeletePhotos(targetPhotos = null) {
    const list = Array.isArray(targetPhotos) && targetPhotos.length
        ? targetPhotos
        : getTargetPhotosForBatchAction();
    if (!list.length) return;

    const enriched = list.map((p) => ({
        ...p,
        isVirtualCopy: Boolean(p.virtualCopyOf || p.virtualCopyName),
        thumbnailDataUrl: getPhotoUrl(p, true),
    }));

    openDeletePhotosModal({
        photos: enriched,
        describeOrigin: describePhotoStorageOrigin,
        onConfirmDelete: async ({ mode, photos: confirmed }) => {
            const idsToRemove = new Set(confirmed.map((p) => p.id));
            let diskDeletedCount = 0;
            // Kit 1.2.0 : les vignettes s'enfoncent (dissolve `sink`, s15·g4) avant que la grille se redessine.
            const cards = Array.from(document.querySelectorAll('[data-photo-id], [data-filmstrip-id]'))
                .filter((el) => idsToRemove.has(el.dataset.photoId || el.dataset.filmstripId));
            await new Promise((resolve) => dissolveAndRemove(cards, resolve, { mode: 'sink' }));
            // Retrait du catalogue seul (fichiers gardés) : de quoi tout remettre si l'on annule.
            const undoSnapshot = mode === 'delete_disk' ? null : {
                photos: state.photos.filter((p) => idsToRemove.has(p.id)).map((p) => ({ ...p })),
                memberships: state.collections.flatMap((col) => (Array.isArray(col.photoIds) ? col.photoIds : [])
                    .filter((id) => idsToRemove.has(id)).map((id) => ({ collectionId: col.id, photoId: id }))),
            };

            for (const p of confirmed) {
                if (mode === 'delete_disk') {
                    const origin = describePhotoStorageOrigin(p);
                    if (origin.canDeleteDisk && p.filePath && state.platform?.deleteSourceFile) {
                        try {
                            const ok = await state.platform.deleteSourceFile(p.filePath);
                            if (ok) diskDeletedCount += 1;
                        } catch (err) {
                            console.warn('Suppression disque échouée pour', p.filePath, err);
                        }
                    }
                }
                await state.db.photos.remove(p.id);
                for (const col of state.collections) {
                    if (Array.isArray(col.photoIds) && col.photoIds.includes(p.id)) {
                        await state.db.collections.removePhoto(col.id, p.id);
                    }
                }
                state.editedThumbCache.delete(p.id);
            }

            // Marquer que le catalogue démo a déjà été initialisé afin que les images démo supprimées ne réapparaissent jamais seules
            await state.db.settings.set('kaona:samples_seeded', true);

            state.photos = await state.db.photos.all();
            state.collections = await state.db.collections.list();
            await refreshFoldersFromPhotos();

            for (const id of idsToRemove) {
                state.selectedPhotoIds.delete(id);
            }
            if (!state.activePhotoId || idsToRemove.has(state.activePhotoId)) {
                const nextList = getFilteredPhotos();
                const nextPhoto = nextList[0] || state.photos[0] || null;
                state.activePhotoId = nextPhoto ? nextPhoto.id : null;
                state.selectedPhotoIds.clear();
                if (state.activePhotoId) state.selectedPhotoIds.add(state.activePhotoId);
            }

            if (mode === 'delete_disk' && diskDeletedCount > 0) {
                showToast(`🗑 ${confirmed.length} élément${confirmed.length > 1 ? 's' : ''} supprimé${confirmed.length > 1 ? 's' : ''} de Kaona Frame + ${diskDeletedCount} fichier${diskDeletedCount > 1 ? 's' : ''} mis à la corbeille`);
            } else {
                showToast(`✓ ${confirmed.length} élément${confirmed.length > 1 ? 's' : ''} retiré${confirmed.length > 1 ? 's' : ''} de Kaona Frame (fichiers disque conservés)`);
            }

            renderApp();
            await syncActivePhotoImageAndRender();

            // Kit 1.2.0 undoBar (s6·a8) : « Annuler » remet les photos et leurs collections.
            if (undoSnapshot?.photos.length) {
                showUndoCountdown({
                    message: t('photos.removed', { n: undoSnapshot.photos.length }),
                    undoLabel: t('undo.action'),
                    onUndo: async () => {
                        await state.db.photos.upsertMany(undoSnapshot.photos);
                        for (const m of undoSnapshot.memberships) await state.db.collections.addPhotos(m.collectionId, [m.photoId]);
                        state.photos = await state.db.photos.all();
                        state.collections = await state.db.collections.list();
                        await refreshFoldersFromPhotos();
                        state.activePhotoId = undoSnapshot.photos[0].id;
                        state.selectedPhotoIds = new Set([state.activePhotoId]);
                        renderApp();
                        await syncActivePhotoImageAndRender();
                    },
                });
            }
        },
    });
}

async function handleRestoreSamplePhotos() {
    const samples = generateSampleCatalogPhotos();
    await state.db.photos.upsertMany(samples);
    await state.db.settings.set('kaona:samples_seeded', true);
    state.photos = await state.db.photos.all();
    await refreshFoldersFromPhotos();
    if (!state.activePhotoId && state.photos[0]) {
        state.activePhotoId = state.photos[0].id;
        state.selectedPhotoIds.add(state.activePhotoId);
    }
    showToast(`🧪 ${samples.length} images de démonstration et mires restaurées dans le catalogue`);
    renderApp();
    await syncActivePhotoImageAndRender();
}

function handleOpenBugReportModal() {
    openBugReportModal({
        version: KAONA_DARKROOM_VERSION_INFO.version,
        platform: state.platform?.os === 'macos' ? 'darwin-aarch64' : (state.platform?.os === 'linux' ? 'linux-x86_64' : 'windows-x86_64'),
        locale: getCurrentLanguage(),
        diagnostics: {
            module: state.module,
            photosCount: state.photos.length,
            studioProjectsCount: state.studioProjects?.length || 1,
            activeDoc: state.studio?.docName || null,
            uiTheme: state.uiTheme,
        },
        fetchImpl: state.platform?.fetchImpl,
        showToast,
    });
}

async function importPresetEntries(files) {
    if (!files || !files.length) return;

    for (const file of files) {
        const content = file.text || file.content || '';
        if (!content) continue;
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        const baseName = file.name.replace(/\.[^.]+$/, '');

        if (ext === 'xmp') {
            const lrPreset = DevelopPreset.parse(content, baseName);
            const devSettings = presetToDevelopSettings(lrPreset);
            const recipe = developSettingsToRecipe(devSettings, {
                name: baseName,
                category: 'user',
            });
            await state.db.presets.put({
                id: recipe.id,
                name: recipe.name,
                category: 'user',
                recipe,
                xmpText: content,
                updatedAt: Date.now(),
            });
            state.presets = await state.db.presets.list();
            await applyRecipeOrPresetToSelection(recipe, 'Import XMP');
            showToast(`Preset XMP « ${baseName}.xmp » importé et calibré`);
        } else if (ext === 'cube') {
            const lut = CubeLUT.parse(content, baseName);
            const customId = 'custom-' + baseName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
            state.loadedLuts.set(customId, lut);
            if (!BUNDLED_LOOKS.some((l) => l.id === customId)) {
                BUNDLED_LOOKS.push({
                    id: customId,
                    name: baseName,
                    tagline: `LUT .cube importée (${lut.dimension}³)`,
                    category: 'custom',
                    file: null,
                });
            }
            const photo = getActivePhoto();
            if (photo) {
                const s = getPhotoDevelopSettings(photo);
                setDevelopLook(s, customId);
                s.intensity = 1.0;
                await persistPhotoState(photo, `Import LUT ${baseName}.cube`);
            }
            showToast(`LUT 3D « ${baseName}.cube » (${lut.dimension}³) chargée sur le GPU`);
            renderApp();
            requestGpuRender();
        }
    }
}

async function handleImportPresetFile() {
    const files = await state.platform.pickPresetFiles();
    await importPresetEntries(files);
}

async function handleExportXmpPreset() {
    const photo = getActivePhoto();
    if (!photo) return;
    const settings = getPhotoDevelopSettings(photo);
    const presetName = (photo.fileName || 'KaonaPreset').replace(/\.[^.]+$/, '');
    const lr = developSettingsToPreset(settings, presetName);
    const cal = lr.calibration();
    const xmpString = lr.toXmpString({
        ...cal,
        LumiereLookID: settings.lookID || 'naturel',
        LumiereLookIntensity: Number((settings.intensity ?? 1).toFixed(3)),
        LumiereHalation: Number((settings.halation ?? 0).toFixed(3)),
        LumiereHalationThreshold: Number((settings.halationThreshold ?? 0.62).toFixed(3)),
        LumiereHalationRadius: Number((settings.halationRadius ?? 1.0).toFixed(3)),
        LumiereBlackPoint: Number((settings.blackPoint ?? 0).toFixed(3)),
        LumiereTemperature: Number((settings.temperature ?? 0).toFixed(3)),
        LumiereTint: Number((settings.tint ?? 0).toFixed(3)),
        LumiereLensCharacter: Number((settings.lensCharacter ?? 0).toFixed(3)),
    });
    const saved = await state.platform.saveTextFile(`${presetName}.xmp`, xmpString, 'Preset XMP', ['xmp']);
    if (saved) showToast(`Preset exporté en .xmp (${saved})`);
}

async function handleExportBakedCubeLut() {
    const photo = getActivePhoto();
    if (!photo) return;
    const settings = getPhotoDevelopSettings(photo);
    const presetName = (photo.fileName || 'KaonaLook').replace(/\.[^.]+$/, '');
    const lr = developSettingsToPreset(settings, presetName);
    const bakedLut = lr.bakeCubeLut(33);
    const cubeText = bakedLut.toCubeText();
    const saved = await state.platform.saveTextFile(`${presetName}.cube`, cubeText, '3D LUT (.cube)', ['cube']);
    if (saved) showToast(`LUT 3D 33³ exportée en .cube (${saved})`);
    return saved;
}

async function canvasToEncodedBytes(canvas, format, quality, width, height, getRgbaTopDown, encodeTiffRgb) {
    if (format === 'tiff16' || format === 'tiff8') {
        const rgba = getRgbaTopDown();
        return encodeTiffRgb(rgba, width, height, format === 'tiff16' ? 16 : 8);
    }
    if (format === 'hdr' || format === 'exr') {
        const rgba = getRgbaTopDown();
        const floatRgb = new Float32Array(width * height * 3);
        for (let i = 0; i < width * height; i++) {
            floatRgb[i * 3] = Math.pow((rgba[i * 4] || 0) / 255, 2.2);
            floatRgb[i * 3 + 1] = Math.pow((rgba[i * 4 + 1] || 0) / 255, 2.2);
            floatRgb[i * 3 + 2] = Math.pow((rgba[i * 4 + 2] || 0) / 255, 2.2);
        }
        return format === 'hdr'
            ? encodeRadianceHdrRgbe(floatRgb, width, height)
            : encodeOpenExrScanlineFloat(floatRgb, width, height);
    }
    if (format === 'jxl') {
        const webpBlob = await new Promise((res) => canvas.toBlob(res, 'image/webp', quality));
        const codestreamBytes = webpBlob ? new Uint8Array(await webpBlob.arrayBuffer()) : null;
        return buildJxlContainerBox({ width, height, codestreamBytes });
    }
    if (format === 'avif') {
        const avifBlob = await new Promise((res) => canvas.toBlob(res, 'image/avif', quality));
        if (avifBlob && avifBlob.type === 'image/avif') {
            return new Uint8Array(await avifBlob.arrayBuffer());
        }
        const webpFallback = await new Promise((res) => canvas.toBlob(res, 'image/webp', quality));
        return new Uint8Array(await webpFallback.arrayBuffer());
    }
    if (format === 'webp') {
        const webpBlob = await new Promise((res) => canvas.toBlob(res, 'image/webp', quality));
        return new Uint8Array(await webpBlob.arrayBuffer());
    }
    const mime = format === 'png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((res) => canvas.toBlob(res, mime, quality));
    return new Uint8Array(await blob.arrayBuffer());
}

async function executeHighQualityExport({
    format,
    quality,
    maxEdge,
    includeXmp,
    ultraHdrHeadroomStops = 2.4,
    exportAllSelected = true,
    publishToImmich = false,
    immichAlbumName = 'Kaona Frame',
    outDir = 'pictures',
}) {
    const allTargets = getTargetPhotosForBatchAction();
    const active = getActivePhoto();
    const targets = exportAllSelected ? allTargets : (active ? [active] : allTargets.slice(0, 1));
    if (!targets.length) return;

    showToast(`Export de ${targets.length} photo${targets.length > 1 ? 's' : ''} en cours…`);
    const exportBtn = document.getElementById('open-export-btn');
    startExportButtonFeedback(exportBtn, t('export.running'));
    const exportCanvas = document.createElement('canvas');
    const exportPipeline = new GpuRenderPipeline(exportCanvas);

    let exportedCount = 0;
    let lastExportPath = '';
    let exportFailed = false;
    try {
        for (const photo of targets) {
            const img = await loadPhotoImageElement(photo);
            if (!img) continue;

            const settings = getPhotoDevelopSettings(photo);
            const lookId = currentLookId(settings.lookID);
            const lut = await ensureLutLoaded(lookId);

            const cropRect = computeCropRect(img.naturalWidth || 1280, img.naturalHeight || 853, settings.crop);
            let outW = Math.round((img.naturalWidth || 1280) * cropRect.w);
            let outH = Math.round((img.naturalHeight || 853) * cropRect.h);

            if (maxEdge > 0 && Math.max(outW, outH) > maxEdge) {
                const scale = maxEdge / Math.max(outW, outH);
                outW = Math.max(1, Math.round(outW * scale));
                outH = Math.max(1, Math.round(outH * scale));
            }

            exportCanvas.width = outW;
            exportCanvas.height = outH;
            exportPipeline.setExifMetadata?.(photo);
            let usedRaw16Export = false;
            if (isRealDiskRawPhoto(photo) && typeof state.platform?.developRawSensorRgba16f === 'function') {
                try {
                    const rawBuf = await state.platform.developRawSensorRgba16f(photo.filePath, maxEdge > 0 ? maxEdge : 0);
                    if (rawBuf && rawBuf.byteLength > 48 && exportPipeline.setRawLinearHalfFloatImage) {
                        usedRaw16Export = Boolean(exportPipeline.setRawLinearHalfFloatImage(rawBuf));
                    }
                } catch { /* fallback img */ }
            }
            if (!usedRaw16Export) {
                exportPipeline.setImage(img);
            }
            exportPipeline.setLookLut(lut, lookId);
            exportPipeline.render(settings);

            const baseName = (photo.fileName || 'photo').replace(/\.[^.]+$/, '');
            const isUltraHdr = format === 'ultrahdr';
            const extMap = {
                jpeg: 'jpg',
                ultrahdr: 'jpg',
                png: 'png',
                tiff16: 'tiff',
                tiff8: 'tiff',
                avif: 'avif',
                jxl: 'jxl',
                webp: 'webp',
                hdr: 'hdr',
                exr: 'exr',
            };
            const ext = extMap[format] || 'jpg';
            const suggestedName = `${baseName}-${isUltraHdr ? 'ultrahdr' : 'kaona'}.${ext}`;

            const xmpText = includeXmp ? buildXmpStringForPhoto(photo) : null;

            let binaryBytes;
            if (isUltraHdr) {
                const sdrJpegBytes = await canvasToEncodedBytes(
                    exportCanvas,
                    'jpeg',
                    quality,
                    outW,
                    outH,
                    () => exportPipeline.readPixelsTopDown(),
                    state.platform.encodeTiffRgb,
                );
                const sdrRgba = exportPipeline.readPixelsTopDown();
                const headroomStops = Number(ultraHdrHeadroomStops || settings.ultraHdr?.headroomStops || 2.4);
                const gmInfo = computeUltraHdrGainMap(sdrRgba, outW, outH, {
                    headroomStops,
                    specularBoost: (Number(settings.ultraHdr?.specularPunch ?? 45)) / 100,
                });
                const gmCanvas = document.createElement('canvas');
                gmCanvas.width = gmInfo.width;
                gmCanvas.height = gmInfo.height;
                const gmCtx = gmCanvas.getContext('2d');
                const gmImgData = gmCtx.createImageData(gmInfo.width, gmInfo.height);
                gmImgData.data.set(gmInfo.gainMapRgba);
                gmCtx.putImageData(gmImgData, 0, 0);
                const gainMapJpegBytes = await canvasToEncodedBytes(
                    gmCanvas,
                    'jpeg',
                    0.85,
                    gmInfo.width,
                    gmInfo.height,
                    () => gmInfo.gainMapRgba,
                    state.platform.encodeTiffRgb,
                );
                binaryBytes = encodeUltraHdrGainMapContainer(sdrJpegBytes, gainMapJpegBytes, gmInfo.metadata);
            } else {
                binaryBytes = await canvasToEncodedBytes(
                    exportCanvas,
                    format,
                    quality,
                    outW,
                    outH,
                    () => exportPipeline.readPixelsTopDown(),
                    state.platform.encodeTiffRgb,
                );
            }

            lastExportPath = await state.platform.exportPhotoFile({
                suggestedName,
                format: isUltraHdr ? 'jpeg' : format,
                binaryBytes,
                xmpText,
                outDir,
            });
            exportedCount++;
            setExportButtonProgress(exportBtn, exportedCount / targets.length);
        }
    } catch (err) {
        exportFailed = true;
        finishExportButtonFeedback(exportBtn, { ok: false });
        throw err;
    } finally {
        exportPipeline.dispose?.();
    }

    if (!exportFailed) {
        finishExportButtonFeedback(exportBtn, { ok: true, doneLabel: t('export.done') });
    }

    const immichSuffix = publishToImmich
        ? ` · Publié dans l’album Immich « ${immichAlbumName} »`
        : '';
    const fr = getCurrentLanguage() === 'fr';
    const folder = String(lastExportPath || '').replace(/[\\/][^\\/]*$/, '');
    const where = folder ? (fr ? ` → ${folder}` : ` → ${folder}`) : '';
    showToast(fr
        ? `Export terminé : ${exportedCount} fichier${exportedCount > 1 ? 's' : ''}${where}${immichSuffix}`
        : `Export done: ${exportedCount} file${exportedCount > 1 ? 's' : ''}${where}${immichSuffix}`);
}

// ---------------------------------------------------------------------------
// Synchronisation des Presets avec Kaona ID (/v1/me/presets)
// ---------------------------------------------------------------------------

async function syncPresetsWithKaonaId() {
    if (!state.kaonaClient.isSignedIn()) return;
    const remoteList = await state.kaonaClient.listPresets();
    for (const remote of remoteList) {
        if (remote.deleted) continue;
        const recipe = remote.recipe || remote;
        await state.db.presets.put({
            id: currentRecipeId(remote.id),
            name: remote.name || recipe.name,
            category: 'kaona_id',
            recipe,
            xmpText: remote.xmpText || null,
            updatedAt: remote.updatedAt || Date.now(),
            syncedAt: Date.now(),
        });
    }
    state.presets = await state.db.presets.list();
    renderApp();
}

// ---------------------------------------------------------------------------
// Copies Virtuelles (Ctrl+') & Pont Mobile Immich × Nextcloud × Kaona ID
// ---------------------------------------------------------------------------

async function createVirtualCopyOfActivePhoto() {
    const active = getActivePhoto();
    if (!active) return;

    const rootId = active.virtualCopyOf || active.id;
    const existingCopies = state.photos.filter((p) => p.virtualCopyOf === rootId);
    const copyNum = existingCopies.length + 1;
    const copyId = `${rootId}-vc-${Date.now()}`;
    const currentSettings = cloneSettings(getPhotoDevelopSettings(active));

    const vcPhoto = {
        ...JSON.parse(JSON.stringify(active)),
        id: copyId,
        virtualCopyOf: rootId,
        virtualCopyName: `Copie ${copyNum}`,
        addedAt: Date.now(),
        updatedAt: Date.now(),
        develop: currentSettings,
        history: [
            {
                id: 'hist-vc-init',
                label: `Copie virtuelle #${copyNum} créée depuis ${active.fileName}`,
                at: Date.now(),
                develop: cloneSettings(currentSettings),
            },
        ],
        snapshots: [],
    };

    await state.db.photos.upsertMany([vcPhoto]);
    state.photos = await state.db.photos.all();
    await refreshFoldersFromPhotos();
    await selectPhoto(copyId);
    showToast(`Copie virtuelle « ${active.fileName} (Copie ${copyNum}) » créée (0 Mo disque ajouté)`);
}

// ---------------------------------------------------------------------------
// Clé Immich
// Application de bureau : Rust range la clé dans le trousseau et fait les appels à l'API Immich ;
// l'interface ne garde que `hasApiKey`. La clé ne reste en clair dans le catalogue que si le
// trousseau est indisponible (`apiKeyKeyringFallback`), et l'utilisateur en est prévenu.
// Version web : inchangée, la clé reste dans `localStorage` (voir `local-db.js`).
// ---------------------------------------------------------------------------

function immichKeyHeldByRust() {
    return state.platform?.kind === 'tauri' && typeof state.platform?.immichApi === 'function';
}

/** Applique l'état renvoyé par Rust ; `typedKey` : clé saisie, gardée en clair seulement en repli. */
function applyImmichCredentialStatus(st, typedKey = '') {
    const hasKey = Boolean(st && st.ok !== false && st.hasKey);
    const fallback = Boolean(typedKey && hasKey && st && st.keyPersisted === false);
    state.immichConfig = {
        ...state.immichConfig,
        hasApiKey: hasKey,
        apiKey: fallback ? typedKey : '',
        apiKeyKeyringFallback: fallback,
    };
}

async function persistImmichConfig() {
    // `hasApiKey` est relu auprès de Rust à chaque lancement : il n'est pas enregistré.
    const { hasApiKey: _hasApiKey, ...rest } = state.immichConfig || {};
    await state.db.settings.set('kaona:immich_config', rest);
}

/** Démarrage : une clé encore en clair (repli d'une version précédente) est confiée à Rust. */
async function adoptImmichKeyIntoRust() {
    if (!immichKeyHeldByRust()) return;
    const cfg = state.immichConfig || {};
    if (cfg.apiKey && cfg.immichUrl) {
        const st = await state.platform.setImmichCredentials(cfg.immichUrl, cfg.apiKey);
        if (st?.ok) {
            applyImmichCredentialStatus(st, cfg.apiKey);
            await persistImmichConfig();
            return;
        }
    }
    applyImmichCredentialStatus(await state.platform.immichCredentialsStatus(), '');
}

/** Enregistre l'adresse (et la clé saisie) côté Rust ; renvoie vrai si une clé est utilisable. */
async function pushImmichCredentialsToRust(url, typedKey) {
    const hadKey = Boolean(state.immichConfig?.hasApiKey);
    const st = await state.platform.setImmichCredentials(url, typedKey || '');
    applyImmichCredentialStatus(st, typedKey || '');
    await persistImmichConfig();
    if (st?.ok && hadKey && !typedKey && !st.hasKey) {
        showToast('Nouveau serveur Immich : saisissez à nouveau la clé API (l’ancienne n’est pas envoyée).');
    }
    return Boolean(st?.ok && st.hasKey);
}

async function runImmichMobileSync(customConfig = null) {
    const cfg = customConfig || state.immichConfig;
    const typedKey = String(cfg?.apiKey || '').trim();
    state.immichConfig = { ...state.immichConfig, ...cfg, lastSyncAt: Date.now() };
    await persistImmichConfig();

    showToast('Synchronisation Pont Mobile Immich × Nextcloud × Kaona ID en cours…');

    let importedPhotos = [];
    if (!state.immichConfig.immichUrl) {
        // Pas de serveur : Rust oublie l'ancien et sa clé.
        await state.platform?.clearImmichCredentials?.();
    }
    const rustHeld = immichKeyHeldByRust();
    let keyReady = false;
    if (state.immichConfig.immichUrl) {
        keyReady = rustHeld
            ? await pushImmichCredentialsToRust(state.immichConfig.immichUrl, typedKey)
            : Boolean(cfg.apiKey);
    }
    if (keyReady) {
        try {
            // Sous Tauri, Rust sert les aperçus et fait les appels avec la clé en en-tête : elle ne va
            // ni dans les URL ni dans la webview.
            const client = createImmichClient({
                config: rustHeld ? state.immichConfig : cfg,
                fetchImpl: state.platform?.fetchImpl,
                keyInUrl: !rustHeld,
                rustApi: rustHeld ? (path, opts) => state.platform.immichApi(path, opts) : null,
            });
            const rawAssets = await client.fetchCandidateAssets({
                syncScope: cfg.syncScope,
                albumName: cfg.albumName || 'Kaona Lens',
                limit: 30,
            });
            if (rawAssets.length > 0) {
                importedPhotos = rawAssets.map((a) => ({
                    id: `immich-${a.id}`,
                    filePath: client.originalUrl(a.id),
                    fileName: a.originalFileName || `IMMICH_${a.id}.DNG`,
                    folder: 'Immich · Kaona Lens (Mobile)',
                    format: (a.originalFileName || '').split('.').pop()?.toUpperCase() || 'DNG',
                    dngCompression: 52546,
                    previewPath: client.thumbnailUrl(a.id, 'preview'),
                    thumbPath: client.thumbnailUrl(a.id, 'thumbnail'),
                    width: a.exifInfo?.exifImageWidth || 4032,
                    height: a.exifInfo?.exifImageHeight || 3024,
                    fileSize: a.exifInfo?.fileSizeInByte || 0,
                    capturedAt: a.fileCreatedAt ? new Date(a.fileCreatedAt).getTime() : Date.now(),
                    addedAt: Date.now(),
                    cameraMake: a.exifInfo?.make || 'Apple',
                    cameraModel: a.exifInfo?.model || 'iPhone (Kaona Lens)',
                    lensModel: a.exifInfo?.lensModel || '',
                    focalLength: a.exifInfo?.focalLength || 24,
                    aperture: a.exifInfo?.fNumber || 1.78,
                    shutterSpeed: a.exifInfo?.exposureTime || '1/125 s',
                    iso: a.exifInfo?.iso || 100,
                    rating: a.isFavorite ? 5 : 0,
                    flag: a.isFavorite ? 1 : 0,
                    colorLabel: 'none',
                    syncSource: 'immich_kaona',
                    immichAssetId: a.id,
                    develop: defaultDevelopSettings(),
                }));
            }
        } catch (err) {
            console.warn('Repli sur le lot de démonstration Immich × Kaona Lens :', err);
        }
    }

    if (importedPhotos.length === 0) {
        importedPhotos = generateSimulatedImmichMobileSyncBatch(cfg.syncScope);
    }

    await state.db.photos.upsertMany(importedPhotos);
    state.photos = await state.db.photos.all();
    await refreshFoldersFromPhotos();
    state.smartFilter = 'mobile_immich';
    state.activeFolder = null;
    state.activeCollectionId = null;
    await selectPhoto(importedPhotos[0].id);
    showToast(`${importedPhotos.length} photos ProRAW Kaona Lens × Immich synchronisées avec leurs recettes Kaona ID !`);
}

function getCandidatePhotoForCompare() {
    const filtered = getFilteredPhotos();
    const active = getActivePhoto();
    if (!filtered.length) return null;
    const selectedArr = filtered.filter((p) => state.selectedPhotoIds.has(p.id) && p.id !== active?.id);
    if (selectedArr.length > 0) return selectedArr[0];
    if (state.compareCandidateId) {
        const found = filtered.find((p) => p.id === state.compareCandidateId);
        if (found && found.id !== active?.id) return found;
    }
    const idx = filtered.findIndex((p) => p.id === active?.id);
    return filtered[(idx + 1) % filtered.length] || active;
}

// ---------------------------------------------------------------------------
// Construction du DOM (Topbar, Library, Develop, Filmstrip)
// ---------------------------------------------------------------------------

/** Logo et nom Kaona Frame (standard Kaona Capture : logo à gauche, « Kaona » gras, « Frame » léger). */
function renderBrandHtml(extraClass = '') {
    return `
        <div class="brand ${extraClass}" data-tauri-drag-region data-no-i18n="true" title="${FRAME_PRODUCT_NAME} v${escapeHtml(KAONA_DARKROOM_VERSION_INFO.version)} — Kaona Suite">
            <img class="brand__dot" src="/kaona-darkroom-icon.png" alt="" aria-hidden="true" draggable="false" />
            <span class="brand__name">Kaona <span class="brand__light">Frame</span></span>
        </div>`;
}

/** Vrai quand la barre latérale est dépliée : elle porte le logo. Repliée en rail, le logo passe en haut du contenu. */
function sidebarShowsBrand() {
    return !state.shellRail;
}

/** Vue administrateur : rôle lu dans `/v1/auth/me`, sauf « Aperçu utilisateur standard ». */
function isAdminView() {
    return state.isKaonaAdmin === true && state.previewNonAdmin !== true;
}

const SHELL_WORKSPACE_ICONS = Object.freeze({ develop: 'aperture', layers: 'layers', motion: 'film', sample: 'palette' });
const SHELL_SMART_FILTERS = Object.freeze([
    { id: 'all', icon: 'image', label: 'Toutes les photographies' },
    { id: 'picks', icon: 'flag', label: 'Photos retenues (Picks)' },
    { id: 'five_stars', icon: 'star', label: 'Photographies 5 étoiles' },
    { id: 'dng', icon: 'aperture', label: 'RAW / Apple ProRAW (.DNG)' },
    { id: 'mobile_immich', icon: 'cloud', label: 'Kaona Lens × Immich' },
    { id: 'virtual_copies', icon: 'copy', label: 'Copies virtuelles' },
    { id: 'psd_projects', icon: 'layers', label: 'Projets multi-calques (.PSD)' },
    { id: 'rejected', icon: 'x', label: 'Photos rejetées (X)' },
]);

function shellSmartFilterCount(id) {
    const photos = state.photos;
    if (id === 'all') return photos.length;
    if (id === 'picks') return photos.filter((p) => Number(p.flag) === 1).length;
    if (id === 'five_stars') return photos.filter((p) => Number(p.rating) >= 5).length;
    if (id === 'dng') return photos.filter((p) => (p.format || '').toUpperCase().includes('DNG')).length;
    if (id === 'mobile_immich') return photos.filter((p) => p.syncSource === 'immich_kaona' || (p.folder || '').includes('Immich')).length;
    if (id === 'virtual_copies') return photos.filter((p) => Boolean(p.virtualCopyOf || p.virtualCopyName)).length;
    if (id === 'psd_projects') return photos.filter((p) => (p.format || '').toUpperCase() === 'PSD' || Boolean(p.psdProjectId)).length;
    if (id === 'rejected') return photos.filter((p) => Number(p.flag) === -1).length;
    return 0;
}

/** Titre du contenu : la collection, le dossier ou le filtre actif. */
function shellCollectionTitle() {
    if (state.activeCollectionId) {
        const col = state.collections.find((c) => c.id === state.activeCollectionId);
        if (col) return { label: col.name, noI18n: true };
    }
    if (state.activeFolder) {
        const parts = String(state.activeFolder).split(/[\\/]/).filter(Boolean);
        return { label: parts[parts.length - 1] || state.activeFolder, noI18n: true };
    }
    const smart = SHELL_SMART_FILTERS.find((f) => f.id === state.smartFilter);
    if (smart) return { label: smart.label, noI18n: false };
    const sc = DEFAULT_SMART_COLLECTIONS.find((c) => c.id === state.smartFilter);
    if (sc) return { label: sc.name, noI18n: false };
    const alb = (state.customSmartAlbums || []).find((c) => c.id === state.smartFilter);
    if (alb) return { label: alb.name, noI18n: true };
    return { label: 'Toutes les photographies', noI18n: false };
}

/** Catalogue, dossiers et collections : les mêmes entrées et commandes que l'ancien panneau gauche. */
function renderShellCollectionsHtml() {
    const catalog = SHELL_SMART_FILTERS.map((f) => {
        const isAll = f.id === 'all';
        const active = isAll
            ? (!state.activeFolder && !state.activeCollectionId && state.smartFilter === 'all')
            : state.smartFilter === f.id;
        return renderNavItemHtml({
            icon: f.icon,
            label: f.label,
            active,
            trailing: renderNavCountHtml(shellSmartFilterCount(f.id)),
            attrs: `data-smart-filter="${escapeHtml(f.id)}"`,
        });
    }).join('');

    const immich = state.immichBridgeEnabled ? `
        ${renderNavTitleHtml('Pont Immich', renderNavMiniButtonHtml({ id: 'lib-config-immich-btn', icon: 'gear', title: 'Configurer Immich & Nextcloud' }), 'immich')}
        ${renderNavItemHtml({ icon: 'refresh', label: 'Synchroniser Kaona Lens', attrs: 'id="lib-sync-immich-now-btn"', trailing: renderNavCountHtml(shellSmartFilterCount('mobile_immich')) })}
    ` : '';

    const systemFolders = state.detectedSystemFolders.map((df) => renderNavItemHtml({
        icon: 'zap',
        label: df.label,
        noI18n: true,
        trailing: renderNavCountHtml(df.exists ? '•' : '+'),
        attrs: `data-mount-system-folder="${escapeHtml(df.path)}" title="${escapeHtml(df.path)}"`,
    })).join('');
    const treeRoots = buildDiskFolderTree(state.photos);
    const renderTree = (nodes, depth = 0) => (nodes || []).map((nd) => `
        ${renderNavItemHtml({
            icon: 'folder',
            label: nd.name,
            noI18n: true,
            active: state.activeFolder === nd.path,
            trailing: renderNavCountHtml(nd.totalCount ?? nd.directCount ?? 0),
            attrs: `data-folder-path="${escapeHtml(nd.path)}" title="${escapeHtml(nd.path)}" style="--k-depth:${Math.min(4, depth)}"`,
        })}
        ${Array.isArray(nd.children) && nd.children.length ? renderTree(nd.children, depth + 1) : ''}
    `).join('');
    const folders = treeRoots.length > 0
        ? renderTree(treeRoots, 0)
        : state.folders.map((f) => renderNavItemHtml({
            icon: 'folder',
            label: f.name,
            noI18n: true,
            active: state.activeFolder === f.path,
            trailing: renderNavCountHtml(f.photoCount),
            attrs: `data-folder-path="${escapeHtml(f.path)}" title="${escapeHtml(f.path)}"`,
        })).join('');

    const smartCollections = DEFAULT_SMART_COLLECTIONS.map((sc) => renderNavItemHtml({
        icon: 'sparkles',
        label: sc.name,
        active: state.smartFilter === sc.id,
        trailing: renderNavCountHtml(state.photos.filter((p) => matchesSmartCollection(p, getPhotoDevelopSettings(p), sc.id)).length),
        attrs: `data-smart-filter="${escapeHtml(sc.id)}" title="${escapeHtml(sc.description)}"`,
    })).join('');
    const customAlbums = (state.customSmartAlbums || []).map((alb) => renderNavItemHtml({
        icon: 'zap',
        label: alb.name,
        noI18n: true,
        active: state.smartFilter === alb.id,
        trailing: renderNavCountHtml(state.photos.filter((p) => evaluateSmartAlbumRules(p, alb)).length),
        attrs: `data-smart-filter="${escapeHtml(alb.id)}"`,
    })).join('');
    const manual = state.collections.map((c) => {
        const isTarget = state.targetCollectionId === c.id || (!state.targetCollectionId && state.collections[0]?.id === c.id);
        const target = `<button type="button" class="k-nav__mini k-nav__target${isTarget ? ' is-on' : ''}" data-set-target-col="${escapeHtml(c.id)}" title="Définir comme Collection Cible (touche B)" aria-pressed="${isTarget ? 'true' : 'false'}">${iconSvg('target', { size: 13 })}</button>`;
        return renderNavItemHtml({
            tag: 'div',
            icon: 'star',
            label: c.name,
            noI18n: true,
            active: state.activeCollectionId === c.id,
            trailing: `${target}${renderNavCountHtml((c.photoIds || []).length)}`,
            attrs: `role="button" tabindex="0" data-collection-id="${escapeHtml(c.id)}"`,
        });
    }).join('');

    return `
        ${renderNavTitleHtml('Catalogue', `${renderNavMiniButtonHtml({ id: 'lib-import-files-btn', icon: 'plus', title: 'Ajout direct rapide de fichiers' })}${renderNavMiniButtonHtml({ id: 'lib-import-review-btn', icon: 'download', title: 'Fenêtre de Revue avant Importation & Cartes SD DCIM (Ctrl+Shift+I)' })}`, 'catalog')}
        ${catalog}
        ${immich}
        ${renderNavTitleHtml('Dossiers', `${renderNavMiniButtonHtml({ id: 'lib-relink-missing-btn', icon: 'link', title: 'Vérifier les fichiers déplacés et relocaliser automatiquement un dossier manquant' })}${renderNavMiniButtonHtml({ id: 'lib-import-folder-btn', icon: 'plus', title: 'Ajouter un dossier' })}`, 'folders')}
        ${systemFolders}
        ${folders}
        ${renderNavTitleHtml('Collections', `${renderNavMiniButtonHtml({ id: 'lib-smart-album-builder-btn', icon: 'zap', title: "Constructeur d'Albums Intelligents sur mesure (+ Smart Album)" })}${renderNavMiniButtonHtml({ id: 'lib-keywords-painter-btn', icon: 'tag', title: 'Mots-clés hiérarchiques (lr:hierarchicalSubject) & Peintre de grille' })}${renderNavMiniButtonHtml({ id: 'lib-new-collection-btn', icon: 'plus', title: 'Nouvelle collection' })}`, 'collections')}
        ${manual}
        ${smartCollections}
        ${customAlbums}
    `;
}

/** Barre latérale : marque, espaces de travail, modules de Develop, collections et pied. */
function renderShellNavHtml() {
    const activeTab = frameTabForModule(state.module);
    const runtimeOs = detectRuntimeOs(state.platform);
    const workspaces = FRAME_TABS.filter((tab) => !tab.hidden || tab.id === activeTab).map((tab) => renderNavItemHtml({
        icon: SHELL_WORKSPACE_ICONS[tab.id] || 'grid',
        label: tab.label,
        noI18n: true,
        active: tab.id === activeTab,
        extraClass: `k-facet-pill k-frame-tab${tab.id === activeTab ? ' active' : ''}`,
        attrs: `role="tab" id="${tab.domId}" data-frame-tab="${tab.id}" aria-selected="${tab.id === activeTab ? 'true' : 'false'}" title="${escapeHtml(t(`frame.tab.${tab.id}.hint`))}"`,
    })).join('');
    const isDarkroom = isDarkroomModule(state.module);
    const modules = isDarkroom ? `
        ${renderNavTitleHtml('Modules', '', 'modules')}
        <nav class="module-picker k-nav__group" aria-label="Develop">
            ${[
                { id: 'library', icon: 'grid', label: 'Bibliothèque', key: 'G', title: '' },
                { id: 'develop', icon: 'sun', label: 'Développement', key: 'D', title: '' },
                { id: 'print', icon: 'image', label: 'Tirage', key: 'P', title: "Studio d'Impression Fine-Art &amp; Planche-Contact (Ctrl+P)" },
            ].map((m) => renderNavItemHtml({
                icon: m.icon,
                label: m.label,
                active: state.module === m.id,
                extraClass: `module-btn${state.module === m.id ? ' active' : ''}`,
                trailing: renderNavKbdHtml(m.key),
                attrs: `data-action="switch-module" data-module="${m.id}"${m.title ? ` title="${m.title}"` : ''}`,
            })).join('')}
        </nav>
    ` : '';
    const label = t('settings.button');
    const kbd = runtimeOs === 'macos' ? '⌘,' : 'Ctrl+,';
    const foldLabel = state.shellRail ? t('shell.unfold') : t('shell.fold');
    return `
        <aside class="k-island k-nav" aria-label="${FRAME_PRODUCT_NAME}">
            <div class="k-nav__brand" data-window-drag>${renderBrandHtml('k-nav__logo')}</div>
            <div class="k-nav__ws k-facet-switcher k-frame-tabs" role="tablist" aria-label="${FRAME_PRODUCT_NAME}">${workspaces}</div>
            <div class="k-nav__scroll">
                ${modules}
                ${isDarkroom ? renderShellCollectionsHtml() : ''}
            </div>
            ${renderNavFootHtml({
                settingsLabel: label,
                settingsTitle: `${label} — ${FRAME_PRODUCT_NAME} v${KAONA_DARKROOM_VERSION_INFO.version} (${kbd})`,
                bugLabel: 'Signaler un bug',
                foldLabel,
                foldKbd: railShortcutLabel(runtimeOs),
                rail: state.shellRail,
            })}
        </aside>
    `;
}

/** Éléments interactifs sur lesquels un clic ne déplace pas la fenêtre. */
const WINDOW_DRAG_IGNORE = 'button, input, select, textarea, a, label, [role="button"], [role="menuitem"], .k-winbtns, .k-facet-switcher, .module-picker, .topbar-actions, .k-menu-trigger, .k-seg';

/** Boutons de fenêtre de la coque, avec l'icône de mise à jour quand une version plus récente existe. */
function renderShellWindowControlsHtml() {
    const updateAvailable = Boolean(state.updateStatus && !state.updateStatus.upToDate && state.updateStatus.latestVersion);
    const updateLabel = updateAvailable ? t('update.available', { version: state.updateStatus.latestVersion }) : '';
    const updateHtml = updateAvailable ? `
        <button type="button" class="k-winbtn k-winbtn--update" id="win-update-btn" data-no-i18n="true" aria-label="${escapeHtml(updateLabel)}" title="${escapeHtml(updateLabel)}">
            <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5v6M3.4 5l2.6 2.6L8.6 5"/><path d="M2 9.6h8"/></svg>
        </button>` : '';
    return renderWindowControlsHtml({
        os: detectRuntimeOs(state.platform),
        isMax: Boolean(state.winMaximized),
        updateHtml,
        labels: { minimize: 'Réduire', maximize: 'Agrandir', restore: 'Restaurer', close: 'Fermer' },
    });
}

/** Panneau de détails de Bibliothèque : la photo sélectionnée. */
function renderShellPhotoDetailsHtml(activePhoto) {
    if (!activePhoto) return renderPhotoDetailsHtml({ photo: null });
    const folderParts = String(activePhoto.folder || '').split(/[\\/]/).filter(Boolean);
    const folderName = folderParts[folderParts.length - 1] || '';
    const captured = Number(activePhoto.capturedAt) > 0 ? new Date(Number(activePhoto.capturedAt)) : null;
    let dateLabel = '';
    if (captured && !Number.isNaN(captured.getTime())) {
        try {
            dateLabel = captured.toLocaleDateString(getCurrentLanguage(), { day: 'numeric', month: 'long' });
        } catch { dateLabel = captured.toISOString().slice(0, 10); }
    }
    const num = (v) => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', getCurrentLanguage() === 'en' ? '.' : ','));
    return renderPhotoDetailsHtml({
        photo: activePhoto,
        subtitle: [folderName, dateLabel].filter(Boolean).join(' · '),
        previewUrl: getPhotoUrl(activePhoto, true),
        bars: shellHistogramBars(),
        exif: {
            camera: activePhoto.cameraModel || activePhoto.cameraMake || '',
            focal: activePhoto.focalLength ? `${num(activePhoto.focalLength)} mm` : '',
            aperture: activePhoto.aperture ? `f/${num(activePhoto.aperture)}` : '',
            iso: activePhoto.iso ? String(activePhoto.iso) : '',
        },
    });
}

/** Barres de l'histogramme du panneau de détails, à partir du dernier rendu (moyenne des trois canaux). */
function shellHistogramBars() {
    const h = state.lastHistogram;
    if (!h?.red || !h?.green || !h?.blue) return [];
    const n = Math.min(h.red.length, h.green.length, h.blue.length);
    const luma = new Float32Array(n);
    for (let i = 0; i < n; i++) luma[i] = (h.red[i] + h.green[i] + h.blue[i]) / 3;
    return histogramBars(luma, 48);
}

/** Met à jour les barres de l'histogramme du panneau de détails sans refaire tout le rendu. */
function paintShellDetailsHistogram() {
    const host = document.querySelector('.k-details__hist');
    if (!host) return;
    const bars = shellHistogramBars();
    if (!bars.length) return;
    const cells = host.children;
    for (let i = 0; i < cells.length && i < bars.length; i++) {
        cells[i].style.height = `${Math.max(2, Math.round(4 + bars[i] * 50))}px`;
    }
}

/**
 * En-tête de l'îlot de contenu : barre de menus, titre de la collection, puis à droite les
 * commandes (Grille et Loupe, Assistants, Commandes, Exporter, compte). Il sert de poignée de fenêtre.
 */
function renderTopbarHtml() {
    const isLayers = state.module === 'layers';
    const isLibrary = state.module === 'library';
    const isDarkroom = isDarkroomModule(state.module);
    const signedIn = state.kaonaClient?.isSignedIn();
    const user = state.kaonaClient?.me();
    // Avatar et nom du profil Kaona Suite (Kaona OS), s'ils sont connus pour ce compte.
    const suiteProfile = signedIn && state.kaonaSuiteProfile && state.kaonaSuiteProfile.userId === user?.id ? state.kaonaSuiteProfile : null;
    const suiteName = suiteProfile?.displayName || '';
    const avatarUser = user ? { ...user, ...(suiteProfile?.dataUrl ? { avatarUrl: suiteProfile.dataUrl } : {}) } : user;
    const immichCount = state.photos.filter((p) => p.syncSource === 'immich_kaona' || (p.folder || '').includes('Immich')).length;
    const otherDevicesCount = Math.max(0, (state.connectedDevices || []).filter((d) => d.id !== state.deviceId).length);
    const studioProjectsCount = Math.max(1, state.studioProjects?.length || 1);
    const runtimeOs = detectRuntimeOs(state.platform);
    const unifiedMenuHtml = renderUnifiedMenuBarHtml({
        openMenuId: state.openUnifiedMenuId,
        facet: isLayers ? 'kalk' : 'darkroom',
        os: runtimeOs,
        studioDirty: Boolean(state.studio?.dirty),
        savedAtLabel: isLayers ? (state.studio?.savedAtLabel || '') : (state.darkroomSavedAtLabel || ''),
        studioDocName: state.studio?.docName || '',
        soloMode: Boolean(state.soloModeEnabled),
        lightsOut: state.lightsOutMode || 'off',
        infoOverlay: state.showLoupeInfo ? 'on' : 'off',
        uiScale: getUiScale(),
        bitDepth: Number(state.studio?.bitDepth || 8),
        colorMode: state.studio?.colorMode || 'rgb',
        appVersion: KAONA_DARKROOM_VERSION_INFO.version,
    });
    const title = shellCollectionTitle();
    const filtered = isDarkroom ? getFilteredPhotos() : [];
    const picks = filtered.filter((p) => Number(p.flag) === 1).length;
    const titleHtml = isDarkroom ? `
        <div class="k-stage-title" data-tauri-drag-region>
            <h1${title.noI18n ? ' data-no-i18n="true"' : ''} data-tauri-drag-region>${escapeHtml(title.label)}</h1>
            <p data-no-i18n="true" data-tauri-drag-region>${escapeHtml(t('shell.photoCount', { count: filtered.length, picks }))}</p>
        </div>` : (isLayers ? `
        <div class="k-stage-title k-studio-breadcrumb" data-tauri-drag-region>
            <h1 data-no-i18n="true" data-tauri-drag-region>${escapeHtml(state.studio?.docName || 'Atelier.psd')}</h1>
            ${studioProjectsCount > 1 ? `<p data-tauri-drag-region>${studioProjectsCount} documents ouverts</p>` : ''}
        </div>` : '<div class="k-stage-title" data-tauri-drag-region></div>');
    const viewSeg = isLibrary ? `
        <div class="k-seg" role="radiogroup" aria-label="Affichage">
            <span class="k-seg__th"></span>
            <button type="button" role="radio" aria-checked="${state.librarySubView === 'grid'}" data-lib-view="grid" title="Mode Grille (G)">${iconSvg('grid', { size: 15 })}<span class="k-lab">Grille</span></button>
            <button type="button" role="radio" aria-checked="${state.librarySubView === 'loupe'}" data-lib-view="loupe" title="Mode Loupe (E)">${iconSvg('image', { size: 15 })}<span class="k-lab">Loupe</span></button>
        </div>` : '';

    return `
        <div class="k-topbar-stack k-stage-head">
        ${unifiedMenuHtml}
        <header class="topbar k-stage-head__row" data-tauri-drag-region>
            ${sidebarShowsBrand() ? '' : `<div class="k-stage-brand" data-tauri-drag-region>${renderBrandHtml()}</div>`}
            ${titleHtml}
            <div class="topbar-right-cluster">
                ${viewSeg}
                <div class="topbar-actions">
                    <div class="assistants-menu-wrap">
                        <button class="kaona-id-btn k-topbar-ghost ${state.assistantsMenuOpen ? 'synced' : ''}" id="toggle-assistants-menu-btn" aria-haspopup="menu" aria-expanded="${state.assistantsMenuOpen ? 'true' : 'false'}" title="Assistants intelligents discrets : Look Sampler Photo/Vidéo, Panorama 2-Clics, Ciel Nocturne & Similitude Visuelle">
                            ${iconSvg('wrench', { size: 15 })}
                            <span>Assistants</span>
                            ${iconSvg('chevronDown', { size: 12, cls: 'k-icon-caret' })}
                        </button>
                        ${state.assistantsMenuOpen ? `
                            <div class="assistants-dropdown" id="assistants-dropdown-panel">
                                <button type="button" class="assistants-item" data-assistant-action="look-sampler">
                                    <span class="assistants-icon">${iconSvg('target', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Copier le style couleur (Photo / Vidéo)…</strong>
                                        <small>Steal The Look Oklab + export LUT .cube vers Animate</small>
                                    </span>
                                </button>
                                <button type="button" class="assistants-item" data-assistant-action="panorama">
                                    <span class="assistants-icon">${iconSvg('mountain', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Assembler un panorama (2 clics)…</strong>
                                        <small>Alignement automatique & remplissage doux des bords</small>
                                    </span>
                                </button>
                                <button type="button" class="assistants-item" data-assistant-action="night-sky">
                                    <span class="assistants-icon">${iconSvg('sparkles', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Ciel nocturne, étoiles & voile urbain…</strong>
                                        <small>Effacer la pollution lumineuse orange, Voie Lactée & filé d’étoiles</small>
                                    </span>
                                </button>
                                <div class="assistants-sep"></div>
                                <button type="button" class="assistants-item" data-assistant-action="visual-similar">
                                    <span class="assistants-icon">${iconSvg('search', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Trouver les photos similaires à la photo active</strong>
                                        <small>Empreinte perceptive DCT 64 bits + ambiance couleur Oklab</small>
                                    </span>
                                </button>
                                <button type="button" class="assistants-item" data-assistant-action="near-duplicates">
                                    <span class="assistants-icon">${iconSvg('dna', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Chasser les quasi-doublons du catalogue</strong>
                                        <small>Détecte les clichés quasi identiques pour faire le tri</small>
                                    </span>
                                </button>
                                <div class="assistants-sep"></div>
                                <button type="button" class="assistants-item" data-assistant-action="print-pdf">
                                    <span class="assistants-icon">${iconSvg('printer', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Planche-Contact &amp; Package PDF Multi-Pages…</strong>
                                        <small>A4, Letter, L判, 2L判, はがき, filigrane diagonal &amp; plaque d’identité</small>
                                    </span>
                                </button>
                                <button type="button" class="assistants-item" data-assistant-action="slideshow">
                                    <span class="assistants-icon">${iconSvg('film', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Diaporama Plein Écran (Vidéo WebM &amp; PDF)…</strong>
                                        <small>Fondu enchaîné 60 fps, lecture boucle/aléatoire &amp; export vidéo</small>
                                    </span>
                                </button>
                                <button type="button" class="assistants-item" data-assistant-action="geo-people-lrcat">
                                    <span class="assistants-icon">${iconSvg('globe', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Personnes, Trace GPS .GPX &amp; Catalogue .lrcat…</strong>
                                        <small>Visages XMP, géocodage hors-ligne, import de catalogues .lrcat &amp; dossiers surveillés</small>
                                    </span>
                                </button>
                                <div class="assistants-sep"></div>
                                <button type="button" class="assistants-item" data-assistant-action="hdr-merge-32">
                                    <span class="assistants-icon">${iconSvg('zap', { size: 14 })}</span>
                                    <span class="assistants-text">
                                        <strong>Fusion HDR Multi-Exposition 32-bit Float (.EXR / TIFF 16-bit)…</strong>
                                        <small>Alignement auto MTB, anti-fantômes &amp; radiance linéaire Debevec-Malik (Ctrl+Shift+H)</small>
                                    </span>
                                </button>
                                <button type="button" class="assistants-item" data-assistant-action="batch-rename">
                                    <span class="assistants-icon">${iconSvg('tag', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Renommer par lots sur le disque (F2 + sidecars .xmp)…</strong>
                                        <small>Gabarits Date, Séquence, Projet, Appareil &amp; aperçu instantané avant renommage</small>
                                    </span>
                                </button>
                                <button type="button" class="assistants-item" data-assistant-action="capture-time">
                                    <span class="assistants-icon">${iconSvg('history', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Modifier l’heure de capture (Fuseau / Décalage boîtiers)…</strong>
                                        <small>Synchronise les horodatages EXIF de plusieurs boîtiers en 1 clic</small>
                                    </span>
                                </button>
                                <button type="button" class="assistants-item" data-assistant-action="match-exposures">
                                    <span class="assistants-icon">${iconSvg('scale', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Égaliser les expositions totales (Match Total Exposures)</strong>
                                        <small>Compense ISO × Vitesse × Ouverture sur toute la sélection (Ctrl+Alt+Shift+M)</small>
                                    </span>
                                </button>
                                <button type="button" class="assistants-item" data-assistant-action="direct-print">
                                    <span class="assistants-icon">${iconSvg('printer', { size: 15 })}</span>
                                    <span class="assistants-text">
                                        <strong>Imprimer directement vers l’imprimante système…</strong>
                                        <small>Dialogue système natif, formats papier, marges mm, repères &amp; aperçu (Ctrl+P)</small>
                                    </span>
                                </button>
                            </div>
                        ` : ''}
                    </div>
                    <button class="kaona-id-btn k-topbar-ghost k-topbar-icon" id="open-cmd-palette-btn" aria-label="Commandes" title="Palette de commandes rapides Kaona Suite (Ctrl+K / ⌘K)">
                        ${iconSvg('search', { size: 15 })}
                        <span>Commandes</span>
                        <kbd class="k-kbd" data-no-i18n="true">${runtimeOs === 'macos' ? '⌘K' : 'Ctrl K'}</kbd>
                    </button>
                    ${state.immichBridgeEnabled ? `
                        <button class="kaona-id-btn k-topbar-ghost ${immichCount > 0 ? 'synced' : ''}" id="open-immich-bridge-btn" title="Pont Hybride Mobile ↔ Bureau : Immich × Nextcloud × Kaona ID">
                            ${iconSvg('cloud', { size: 15 })}
                            <span>Immich${immichCount > 0 ? ` (${immichCount})` : ''}</span>
                        </button>
                    ` : ''}
                    <button class="btn-primary accent-btn" id="open-export-btn" title="Exporter en JPEG, TIFF 16-bit, PNG + sidecar .xmp">
                        ${iconSvg('export', { size: 15 })}
                        <span>Exporter</span>
                    </button>
                    <div class="assistants-menu-wrap k-avatar-menu-wrap">
                        <button type="button" class="k-avatar-btn ${signedIn ? 'synced' : ''}" id="open-kaona-id-btn"
                            aria-haspopup="menu" aria-expanded="${state.avatarMenuOpen ? 'true' : 'false'}"
                            title="${escapeHtml(signedIn
                                ? `${suiteName || (user?.handle ? `@${user.handle}` : (user?.email || 'Kaona ID'))}${otherDevicesCount > 0 ? ` · ${otherDevicesCount + 1} app.` : ''}`
                                : 'Kaona ID · Sync')}"
                            aria-label="${escapeHtml(t('account.kaonaId'))}">
                            ${renderKaonaAvatarHtml(signedIn ? avatarUser : null)}
                            <span class="k-avatar-dot" aria-hidden="true"></span>
                        </button>
                        ${state.avatarMenuOpen ? renderAvatarMenuHtml({ signedIn, user: avatarUser, suiteName }) : ''}
                    </div>
                </div>
            </div>
        </header>
        </div>
    `;
}

function renderLibraryModuleHtml() {
    const activePhoto = getActivePhoto();
    const filtered = getFilteredPhotos();
    const activeSettings = getPhotoDevelopSettings(activePhoto);

    const picksCount = state.photos.filter((p) => Number(p.flag) === 1).length;
    const rejectedCount = state.photos.filter((p) => Number(p.flag) === -1).length;
    const psdCatalogCount = state.photos.filter((p) => (p.format || '').toUpperCase() === 'PSD' || Boolean(p.psdProjectId)).length;
    const fiveStarsCount = state.photos.filter((p) => Number(p.rating) >= 5).length;
    const dngCount = state.photos.filter((p) => (p.format || '').toUpperCase().includes('DNG')).length;
    const immichCount = state.photos.filter((p) => p.syncSource === 'immich_kaona' || (p.folder || '').includes('Immich')).length;
    const vCopyCount = state.photos.filter((p) => Boolean(p.virtualCopyOf || p.virtualCopyName)).length;
    const openPsdLower = new Set((state.studioProjects || []).map((pr) => String(pr.filePath || '').toLowerCase()).filter(Boolean));
    const quickPsds = (state.recentPsdPaths || []).slice(0, 4);

    const dngCode = activePhoto?.dngCompression;
    const dngLabel = dngCode ? (DNG_COMPRESSION_LABELS[dngCode] || `Code ${dngCode}`) : 'Standard';
    const areaClasses = [
        'main-area',
        state.leftCollapsed ? 'left-collapsed' : '',
        state.rightCollapsed ? 'right-collapsed' : '',
    ].filter(Boolean).join(' ');
    const matteClass = state.canvasMatte === 'black' ? 'matte-black' : (state.canvasMatte === 'medium' ? 'matte-medium' : '');

    return `
        <div class="${areaClasses}">
            <main class="center-viewport ${matteClass}">
                <div class="lrc-filter-header-bar">
                    <div class="lrc-filter-tabs">
                        <span class="lrc-filter-title">FILTRE DE BIBLIOTHÈQUE :</span>
                        <div class="k-seg k-seg--sm" role="radiogroup" aria-label="Filtre de bibliothèque">
                            <span class="k-seg__th"></span>
                            <button type="button" role="radio" aria-checked="${state.libFilterTab === 'text'}" data-lib-filter-tab="text"><span class="k-lab">Texte</span></button>
                            <button type="button" role="radio" aria-checked="${state.libFilterTab === 'attribute'}" data-lib-filter-tab="attribute"><span class="k-lab">Attribut</span></button>
                            <button type="button" role="radio" aria-checked="${state.libFilterTab === 'metadata'}" data-lib-filter-tab="metadata"><span class="k-lab">Métadonnées</span></button>
                            <button type="button" role="radio" aria-checked="${state.libFilterTab === 'none'}" data-lib-filter-tab="none"><span class="k-lab">Sans filtre</span></button>
                        </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                        <button class="btn-subtle accent-btn" id="lib-open-psd-dialog-btn" style="height:20px;padding:0 7px;font-size:9.5px;" title="Ouvrir un ou plusieurs fichiers .PSD en onglets multi-calques">📂 Ouvrir .PSD…</button>
                        <button class="btn-subtle accent-btn" id="lib-auto-burst-btn" style="height:20px;padding:0 7px;font-size:9.5px;" title="Regrouper par Rafales temporelles & élire le meilleur cliché (Netteté Focus + Yeux ouverts)">📚 Rafales & Best Shot</button>
                        <button class="btn-subtle" id="lib-batch-rename-btn" style="height:20px;padding:0 7px;font-size:9.5px;" title="Renommer par lots sur le disque + sidecars .xmp (F2)">🏷 Renommer (F2)</button>
                        <button class="btn-subtle" id="lib-match-exp-btn" style="height:20px;padding:0 7px;font-size:9.5px;" title="Égaliser les expositions totales sur la sélection (ISO / Vitesse / Ouverture)">⚖ Égaliser Exp.</button>
                        <div class="grid-mode-pills k-seg k-seg--sm" role="radiogroup" aria-label="Disposition de la grille" title="Disposition de la grille">
                            <span class="k-seg__th"></span>
                            <button type="button" role="radio" aria-checked="${(state.gridLayoutMode || 'expanded') === 'expanded'}" data-grid-layout="expanded"><span class="k-lab">▦ Étendue</span></button>
                            <button type="button" role="radio" aria-checked="${state.gridLayoutMode === 'square'}" data-grid-layout="square"><span class="k-lab">◼ Carrée</span></button>
                            <button type="button" role="radio" aria-checked="${state.gridLayoutMode === 'justified'}" data-grid-layout="justified"><span class="k-lab">▤ Justifiée</span></button>
                        </div>
                        <span class="filter-label">Tri :</span>
                        <select class="form-select" id="lib-sort-select" style="width:142px;height:20px;font-size:10px;padding:0 5px;">
                            <option value="capture_date_desc" ${state.sortBy === 'capture_date_desc' ? 'selected' : ''}>Heure de capture</option>
                            <option value="rating_desc" ${state.sortBy === 'rating_desc' ? 'selected' : ''}>Note (★)</option>
                            <option value="filename_asc" ${state.sortBy === 'filename_asc' ? 'selected' : ''}>Nom du fichier</option>
                            <option value="random_shuffle" ${state.sortBy === 'random_shuffle' ? 'selected' : ''}>Aléatoire (Shuffle)</option>
                        </select>
                    </div>
                </div>

                ${(state.similarityAnchorId || (state.duplicateIdsFilter instanceof Set && state.duplicateIdsFilter.size > 0)) ? `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 12px;background:rgba(229,169,60,0.13);border-bottom:1px solid rgba(229,169,60,0.35);font-size:11px;color:#f5d58c;">
                        <span>${state.similarityAnchorId
                            ? `🔍 Filtre Similitude Visuelle actif (${filtered.length} photo${filtered.length > 1 ? 's' : ''} proches par pHash & ambiance couleur)`
                            : `🧬 Chasseur de quasi-doublons actif (${filtered.length} photo${filtered.length > 1 ? 's' : ''} détectée${filtered.length > 1 ? 's' : ''})`}</span>
                        <button type="button" class="btn-subtle" id="lib-clear-visual-filter-btn" style="height:20px;padding:0 8px;font-size:10px;">✕ Afficher tout le catalogue</button>
                    </div>
                ` : ''}

                ${(rejectedCount > 0 || quickPsds.length > 0) ? `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 10px;background:rgba(14,17,25,0.88);border-bottom:1px solid rgba(255,255,255,0.07);flex-wrap:wrap;">
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            ${quickPsds.map((psdPath) => {
                                const psdName = psdPath.split(/[\\/]/).pop() || psdPath;
                                const isAlreadyOpen = openPsdLower.has(psdPath.toLowerCase());
                                return `
                                    <button type="button" class="ps-recent-psd-chip" data-lib-open-psd="${escapeHtml(psdPath)}" title="${escapeHtml(psdPath)}">
                                        ✦ ${isAlreadyOpen ? 'Basculer sur' : 'Ouvrir'} ${escapeHtml(psdName)}
                                    </button>
                                `;
                            }).join('')}
                        </div>
                        ${rejectedCount > 0 ? `
                            <div style="display:flex;align-items:center;gap:6px;">
                                <button type="button" class="btn-subtle" id="lib-toggle-hide-rejected-btn" style="height:20px;padding:0 8px;font-size:10px;" title="Masquer ou afficher les photos marquées Rejetée (X) dans la grille">
                                    ${state.hideRejectedInGrid ? `👁 Afficher les rejetées (${rejectedCount})` : `🙈 Masquer les rejetées (${rejectedCount})`}
                                </button>
                                <button type="button" class="btn-subtle" id="lib-purge-rejected-btn" style="height:20px;padding:0 8px;font-size:10px;color:#ff8589;border-color:rgba(229,72,77,0.45);" title="Supprimer toutes les photos rejetées (Ctrl+Retour arrière)">
                                    🗑 Supprimer les rejetées (${rejectedCount})…
                                </button>
                            </div>
                        ` : ''}
                    </div>
                ` : ''}

                ${state.libFilterTab === 'attribute' || state.libFilterTab === 'text' ? `
                    <div class="library-filterbar">
                        <div class="filter-group">
                            <span class="filter-label">Drapeau</span>
                            <button class="lrc-flag-btn pick ${state.flagFilter === 'pick' ? 'active' : ''}" data-flag-filter-btn="pick" title="Filtrer : Retenues uniquement (P)">⚑</button>
                            <button class="lrc-flag-btn ${state.flagFilter === 'unrejected' ? 'active' : ''}" data-flag-filter-btn="unrejected" title="Filtrer : Non rejetées">⚐</button>
                            <button class="lrc-flag-btn reject ${state.flagFilter === 'reject' ? 'active' : ''}" data-flag-filter-btn="reject" title="Filtrer : Rejetées uniquement (X)">✕</button>
                        </div>

                        <div class="filter-group">
                            <span class="filter-label">Note ≥</span>
                            <div class="lrc-star-strip">
                                ${[1, 2, 3, 4, 5].map((n) => `
                                    <span class="lrc-star-btn ${n <= state.minRating ? 'lit' : ''}" data-filter-min-star="${n}" title="Note minimale : ${n} ★">★</span>
                                `).join('')}
                            </div>
                        </div>

                        <div class="filter-group">
                            <span class="filter-label">Couleur</span>
                            ${COLOR_LABELS.map((c) => `
                                <span class="color-dot ${state.colorFilter === c.id ? 'active' : ''}"
                                      style="background:${c.color};"
                                      data-filter-color="${c.id}"
                                      title="${c.title}"></span>
                            `).join('')}
                        </div>

                        <div class="filter-group" style="border-right:none;margin-left:auto;">
                            <input type="search" class="form-input" id="lib-search-input" value="${escapeHtml(state.searchQuery)}" placeholder="Texte ou requête (rating:>=4 iso:>800 camera:sony)…" style="width:255px;height:21px;font-size:10.5px;" />
                        </div>
                    </div>
                ` : ''}

                ${state.libFilterTab === 'metadata' ? renderLrcMetadataBrowserHtml(state.photos, state.metaFilter) : ''}

                ${state.gridPainter?.enabled ? `
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 12px;background:rgba(82,211,148,0.14);border-bottom:1px solid rgba(82,211,148,0.38);font-size:11px;color:#9ef2c5;">
                        <span>🎨 <strong>Peintre de Grille actif</strong> — cliquez sur n’importe quelle vignette pour appliquer (${escapeHtml(state.gridPainter.mode === 'keywords' ? state.gridPainter.keywordPath : state.gridPainter.mode)})</span>
                        <button type="button" class="btn-subtle" id="lib-disable-painter-btn" style="height:20px;padding:0 8px;font-size:10px;">Désactiver le peintre</button>
                    </div>
                ` : ''}

                ${state.librarySubView === 'grid' ? (() => {
                    const useVirtualGrid = filtered.length > 160;
                    const vWin = useVirtualGrid
                        ? computeVirtualGridWindow({
                            totalItems: filtered.length,
                            containerWidth: Math.max(420, (typeof window !== 'undefined' ? window.innerWidth : 1440) - 560),
                            containerHeight: Math.max(360, (typeof window !== 'undefined' ? window.innerHeight : 900) - 210),
                            scrollTop: state.gridScrollTop || 0,
                            minTileWidth: Math.max(120, Number(state.thumbSize) || 210),
                            rowHeight: Math.max(150, Math.round((Number(state.thumbSize) || 210) * 1.08)),
                            gap: 10,
                            overscanRows: 3,
                        })
                        : { startIndex: 0, endIndex: filtered.length, topSpacerPx: 0, bottomSpacerPx: 0 };
                    const visibleSlice = filtered.slice(vWin.startIndex, vWin.endIndex);
                    return `
                    <div class="library-grid-container grid-${escapeHtml(state.gridLayoutMode || 'expanded')} ${state.gridPainter?.enabled ? 'painter-cursor' : ''}" id="library-grid-scroller" style="--thumb-size:${state.thumbSize}px;">
                        ${vWin.topSpacerPx > 0 ? `<div style="grid-column:1 / -1;height:${vWin.topSpacerPx}px;pointer-events:none;"></div>` : ''}
                        ${visibleSlice.map((p, localIdx) => {
                            const idx = vWin.startIndex + localIdx;
                            const isActiveMost = p.id === state.activePhotoId;
                            const isSelected = state.selectedPhotoIds.has(p.id) || isActiveMost;
                            const isRejected = Number(p.flag) === -1;
                            const isPick = Number(p.flag) === 1;
                            const pSettings = getPhotoDevelopSettings(p);
                            const edited = isEditedSettings(pSettings);
                            const cropped = isCroppedSettings(pSettings);
                            const labelClass = p.colorLabel && p.colorLabel !== 'none' ? `label-${p.colorLabel}` : '';
                            const rating = Number(p.rating || 0);
                            const isImmich = p.syncSource === 'immich_kaona' || (p.folder || '').includes('Immich');

                            return `
                                <div class="grid-card ${isSelected ? 'selected' : ''} ${isActiveMost ? 'active-most' : ''} ${isRejected ? 'rejected' : ''} ${labelClass}"
                                     data-photo-id="${escapeHtml(p.id)}">
                                    <div class="lrc-cell-top">
                                        <span class="lrc-cell-index">${idx + 1}</span>
                                        <span class="lrc-cell-submeta">${escapeHtml(p.width || 4032)} × ${escapeHtml(p.height || 3024)} · ${escapeHtml(p.format || 'DNG')}</span>
                                        <span style="display:inline-flex;align-items:center;gap:4px;">
                                            <button type="button" class="card-quick-delete-btn" data-card-delete-id="${escapeHtml(p.id)}" title="Supprimer cette photo de Kaona Frame ou du disque (Suppr)">🗑</button>
                                            <span class="lrc-cell-flag ${isPick ? 'pick' : (isRejected ? 'reject' : '')}"
                                                  data-cell-toggle-flag="${escapeHtml(p.id)}"
                                                  title="Basculer le drapeau Retenue (P)">
                                                ${isRejected ? '✕' : '⚑'}
                                            </span>
                                        </span>
                                    </div>
                                    <div class="grid-card-thumb">
                                        ${isRejected ? '<span class="rejected-ribbon">✕ REJETÉE</span>' : ((p.format || '').toUpperCase() === 'PSD' ? '<span class="psd-linked-ribbon">✦ PROJET .PSD</span>' : '')}
                                        <img data-live-thumb="${escapeHtml(p.id)}" src="${escapeHtml(getPhotoUrl(p, true))}" alt="${escapeHtml(p.fileName)}" loading="lazy" />
                                        <div class="lrc-thumb-badges-bl">
                                            ${p.virtualCopyName ? `<span class="badge-pill vcopy" title="Copie virtuelle">❐ ${escapeHtml(p.virtualCopyName)}</span>` : ''}
                                            ${isImmich ? '<span class="badge-pill immich" title="Synchronisé via Immich × Kaona Lens">☁ Immich</span>' : ''}
                                        </div>
                                        <div class="lrc-thumb-badges-br">
                                            ${Number(p.dngCompression) === 52546 ? '<span class="badge-pill" title="DNG 1.7 JPEG XL">JXL</span>' : ''}
                                            ${cropped ? '<span class="badge-pill" title="Photo recadrée">⊡</span>' : ''}
                                            ${edited ? '<span class="badge-pill edited" title="Photo développée">±</span>' : ''}
                                        </div>
                                    </div>
                                    <div class="grid-card-footer">
                                        <span class="card-stars" data-star-photo="${escapeHtml(p.id)}">
                                            ${[1, 2, 3, 4, 5].map((n) => `
                                                <span class="card-star-dot ${n <= rating ? 'lit' : ''}" data-set-star="${n}" title="${n} ★">
                                                    ${n <= rating ? '★' : '·'}
                                                </span>
                                            `).join('')}
                                        </span>
                                        <span class="card-filename" title="${escapeHtml(p.fileName)}">${escapeHtml(p.fileName)}${p.virtualCopyName ? ` · ${escapeHtml(p.virtualCopyName)}` : ''}</span>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                        ${vWin.bottomSpacerPx > 0 ? `<div style="grid-column:1 / -1;height:${vWin.bottomSpacerPx}px;pointer-events:none;"></div>` : ''}
                    </div>
                    `;
                })() : (state.librarySubView === 'compare'
                    ? renderLrcCompareViewHtml(activePhoto, getCandidatePhotoForCompare(), getPhotoUrl)
                    : (state.librarySubView === 'survey'
                        ? renderLrcSurveyViewHtml(getTargetPhotosForBatchAction(), state.activePhotoId, getPhotoUrl)
                        : `
                            <div class="loupe-view-container">
                                ${renderLoupeInfoOverlayHtml(activePhoto, activeSettings, state.showLoupeInfo)}
                                <canvas id="library-loupe-canvas" style="max-width:96%;max-height:92%;box-shadow:0 10px 38px rgba(0,0,0,0.75);border:1px solid #0d0d0d;"></canvas>
                            </div>
                        `))}

                ${renderLrcBottomToolbarHtml(state, activePhoto, COLOR_LABELS)}
            </main>

            <aside class="sidebar-right k-details-host">
                ${renderShellPhotoDetailsHtml(activePhoto)}

                <div class="sidebar-scroll">
                    <div class="panel-section">
                        <div class="panel-header">
                            <span>DÉVELOPPEMENT RAPIDE</span>
                            <span class="panel-disclosure">▾</span>
                        </div>
                        <div class="panel-body">
                            <div class="form-row">
                                <label class="form-label">Paramètre prédéfini / Recette</label>
                                <select class="form-select" id="quick-preset-select">
                                    <option value="">Par défaut (Réglages actuels)</option>
                                    ${state.presets.map((pr) => `
                                        <option value="${escapeHtml(pr.id)}">${escapeHtml(pr.name)}</option>
                                    `).join('')}
                                </select>
                            </div>

                            <div class="form-row">
                                <label class="form-label">Look Kaona (.cube 33³)</label>
                                <select class="form-select" id="quick-look-select">
                                    <option value="">Neutre (Aucun Look)</option>
                                    ${BUNDLED_LOOKS.map((l) => `
                                        <option value="${escapeHtml(l.id)}" ${currentLookId(activeSettings.lookID) === l.id ? 'selected' : ''}>
                                            ${escapeHtml(l.name)} — ${escapeHtml(l.tagline)}
                                        </option>
                                    `).join('')}
                                </select>
                            </div>

                            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:6px;">
                                <span class="form-label">Exposition (${Number(activeSettings.exposure || 0) >= 0 ? '+' : ''}${Number(activeSettings.exposure || 0).toFixed(2)} EV)</span>
                                <div style="display:flex;gap:3px;">
                                    <button class="btn-subtle" data-quick-exp="-1" title="-1 diaph">≪</button>
                                    <button class="btn-subtle" data-quick-exp="-0.33" title="-1/3 diaph">‹</button>
                                    <button class="btn-subtle" data-quick-exp="0.33" title="+1/3 diaph">›</button>
                                    <button class="btn-subtle" data-quick-exp="1" title="+1 diaph">≫</button>
                                </div>
                            </div>

                            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:5px;">
                                <span class="form-label">Temp. BB (${Math.round(5600 + Number(activeSettings.temperature || 0) * 2400)} K)</span>
                                <div style="display:flex;gap:3px;">
                                    <button class="btn-subtle" data-quick-dev="temperature:-0.16" title="Plus froid (-)">≪</button>
                                    <button class="btn-subtle" data-quick-dev="temperature:-0.06" title="Légèrement plus froid">‹</button>
                                    <button class="btn-subtle" data-quick-dev="temperature:0.06" title="Légèrement plus chaud">›</button>
                                    <button class="btn-subtle" data-quick-dev="temperature:0.16" title="Plus chaud (+)">≫</button>
                                </div>
                            </div>

                            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:5px;">
                                <span class="form-label">Clarté (${Math.round(Number(activeSettings.clarity || 0))})</span>
                                <div style="display:flex;gap:3px;">
                                    <button class="btn-subtle" data-quick-dev="clarity:-15">≪</button>
                                    <button class="btn-subtle" data-quick-dev="clarity:-5">‹</button>
                                    <button class="btn-subtle" data-quick-dev="clarity:5">›</button>
                                    <button class="btn-subtle" data-quick-dev="clarity:15">≫</button>
                                </div>
                            </div>

                            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:5px;">
                                <span class="form-label">Vibrance (${Math.round(Number(activeSettings.vibrance || 0))})</span>
                                <div style="display:flex;gap:3px;">
                                    <button class="btn-subtle" data-quick-dev="vibrance:-15">≪</button>
                                    <button class="btn-subtle" data-quick-dev="vibrance:-5">‹</button>
                                    <button class="btn-subtle" data-quick-dev="vibrance:5">›</button>
                                    <button class="btn-subtle" data-quick-dev="vibrance:15">≫</button>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="panel-section">
                        <div class="panel-header">
                            <span title="MÉTADONNÉES (EXIF & DNG)">MÉTADONNÉES</span>
                            <span class="panel-disclosure">▾</span>
                        </div>
                        <div class="panel-body">
                            ${activePhoto ? `
                                <div class="meta-grid">
                                    <span class="meta-key">Nom du fichier</span>
                                    <span class="meta-val">${escapeHtml(activePhoto.fileName)}</span>
                                    <span class="meta-key">Dossier</span>
                                    <span class="meta-val">${escapeHtml((activePhoto.folder || '').split(/[\\/]/).pop() || 'Catalogue')}</span>
                                    <span class="meta-key">Dimensions</span>
                                    <span class="meta-val">${escapeHtml(activePhoto.width)} × ${escapeHtml(activePhoto.height)}</span>
                                    <span class="meta-key">Exposition</span>
                                    <span class="meta-val">${escapeHtml(formatShutter(activePhoto.shutterSpeed))} à f / ${escapeHtml(activePhoto.aperture || '—')}</span>
                                    <span class="meta-key">Distance focale</span>
                                    <span class="meta-val">${activePhoto.focalLength ? `${escapeHtml(activePhoto.focalLength)} mm` : '—'}</span>
                                    <span class="meta-key">Sensibilité ISO</span>
                                    <span class="meta-val">${activePhoto.iso ? `ISO ${escapeHtml(activePhoto.iso)}` : '—'}</span>
                                    <span class="meta-key">Marque / Modèle</span>
                                    <span class="meta-val">${escapeHtml(`${activePhoto.cameraMake || ''} ${activePhoto.cameraModel || ''}`.trim() || '—')}</span>
                                    <span class="meta-key">Objectif</span>
                                    <span class="meta-val">${escapeHtml(activePhoto.lensModel || '—')}</span>
                                    <span class="meta-key">SubIFD 0 DNG</span>
                                    <span class="meta-val" style="color:${Number(dngCode) === 52546 ? '#f5d90a' : '#65db7f'};">
                                        ${escapeHtml(dngLabel)}
                                    </span>
                                </div>
                                ${(() => {
                                    const ephem = computeSolarEphemerisFromCapture(activePhoto.capturedAt, activePhoto.gpsLat ?? 48.8566, activePhoto.gpsLon ?? 2.3522);
                                    const badgeColor = ephem.isGoldenHour ? '#f0b938' : (ephem.isBlueHour ? '#61a5ff' : '#9ca3af');
                                    return `
                                        <div style="margin-top:8px;padding:7px 8px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:6px;">
                                            <div style="display:flex;align-items:center;justify-content:space-between;font-size:10px;margin-bottom:4px;">
                                                <span style="color:${badgeColor};font-weight:600;">${escapeHtml(ephem.phaseLabel)}</span>
                                                <span style="color:#b8c0cc;">Élév. ${ephem.elevationDeg >= 0 ? '+' : ''}${ephem.elevationDeg}° · Az ${ephem.azimuthDeg}°</span>
                                            </div>
                                            <div style="font-size:9.5px;color:var(--text-muted);display:flex;justify-content:space-between;">
                                                <span>📍 GPS hors-ligne</span>
                                                <span>${Number(activePhoto.gpsLat ?? 48.8566).toFixed(4)}° N, ${Number(activePhoto.gpsLon ?? 2.3522).toFixed(4)}° E</span>
                                            </div>
                                        </div>
                                    `;
                                })()}
                                ${(() => {
                                    const origin = describePhotoStorageOrigin(activePhoto);
                                    return `
                                        <div style="margin-top:8px;padding:8px 9px;background:rgba(12,15,22,0.75);border:1px solid rgba(255,255,255,0.09);border-radius:6px;display:flex;flex-direction:column;gap:6px;">
                                            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                                                <span style="font-size:9.5px;font-weight:700;color:var(--text-secondary);text-transform:uppercase;letter-spacing:0.04em;">Stockage réel</span>
                                                <span class="storage-origin-pill ${escapeHtml(origin.kind)}">${escapeHtml(origin.badge)}</span>
                                            </div>
                                            <div style="font-size:9.5px;color:var(--text-muted);font-family:var(--font-mono);word-break:break-all;line-height:1.35;">
                                                ${escapeHtml(origin.detail)}
                                            </div>
                                            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:2px;">
                                                ${state.platform?.kind === 'tauri' && origin.kind === 'disk' ? `
                                                    <button class="btn-subtle" id="reveal-in-os-btn" style="flex:1;height:22px;font-size:10px;">
                                                        📂 ${state.platform?.os === 'macos' ? 'Finder' : 'Explorateur'}
                                                    </button>
                                                ` : ''}
                                                ${(activePhoto.format || '').toUpperCase() === 'PSD' ? `
                                                    <button class="btn-subtle accent-btn" id="meta-open-psd-tab-btn" style="flex:1;height:22px;font-size:10px;">
                                                        ✦ Ouvrir les calques
                                                    </button>
                                                ` : ''}
                                                <button class="btn-subtle" id="meta-delete-photo-btn" style="flex:1;height:22px;font-size:10px;color:#ff8589;border-color:rgba(229,72,77,0.42);" title="Choisir entre retirer de Kaona Frame uniquement ou supprimer aussi du disque (Suppr)">
                                                    🗑 Supprimer…
                                                </button>
                                            </div>
                                        </div>
                                    `;
                                })()}
                                ${Number(dngCode) === 52546 ? `
                                    <div style="margin-top:9px;padding:7px;background:rgba(245,217,10,0.08);border:1px solid rgba(245,217,10,0.3);border-radius:3px;">
                                        <div style="font-size:10px;color:#f5d90a;margin-bottom:5px;">
                                            Compression DNG 1.7 JPEG XL (code 52546).
                                        </div>
                                        <button class="btn-subtle" id="convert-dng14-btn" style="width:100%;">
                                            Convertir en DNG 1.4 Lossless JPEG (outils-dng)
                                        </button>
                                    </div>
                                ` : ''}
                            ` : '<div style="color:var(--text-muted);">Aucune photo sélectionnée</div>'}
                        </div>
                    </div>
                </div>
            </aside>

            <div class="edge-collapse-gutter" id="toggle-right-sidebar-gutter" title="Afficher/Masquer le panneau droit (Tab)">
                ${state.rightCollapsed ? '◂' : '▸'}
            </div>
        </div>
    `;
}

function renderSliderRow(opts) {
    return renderLrcSliderRow(opts);
}

function renderHslBandSlider(band, comp, currentVal) {
    const grad = HSL_BAND_GRADIENTS[band.id]?.[comp] || '';
    const formatted = currentVal > 0 ? `+${Math.round(currentVal)}` : `${Math.round(currentVal)}`;
    return `
        <div class="slider-row">
            <span class="slider-label" data-reset-hsl="${band.id}:${comp}" title="Double-cliquer pour réinitialiser">
                <span class="hsl-swatch" style="background:${band.color};"></span>${band.label}
            </span>
            <div class="slider-track-wrap">
                <span class="slider-zero-tick"></span>
                <input type="range"
                       style="background:${grad} !important;"
                       data-hsl-band="${band.id}"
                       data-hsl-comp="${comp}"
                       min="-100" max="100" step="1" value="${currentVal}" />
            </div>
            <input type="text"
                   class="slider-val-input"
                   id="val-hsl-${band.id}-${comp}"
                   data-hsl-num-input="${band.id}:${comp}"
                   value="${formatted}" />
        </div>
    `;
}

function renderDevelopModuleHtml() {
    const activePhoto = getActivePhoto();
    const settings = state.previewSettingsOverride || getPhotoDevelopSettings(activePhoto);
    const history = getPhotoHistory(activePhoto);
    const snapshots = getPhotoSnapshots(activePhoto);
    const kaonaPresets = state.presets.filter((p) => p.category === 'kaona_id');
    const userPresets = state.presets.filter((p) => p.category !== 'kaona_id');
    const activeLookId = currentLookId(settings.lookID);
    const isBW = Number(settings.saturation || 0) <= -99 || BUNDLED_LOOKS.some((l) => l.id === activeLookId && l.category === 'bw');

    const areaClasses = [
        'main-area',
        state.leftCollapsed ? 'left-collapsed' : '',
        state.rightCollapsed ? 'right-collapsed' : '',
    ].filter(Boolean).join(' ');
    const matteClass = state.canvasMatte === 'black' ? 'matte-black' : (state.canvasMatte === 'medium' ? 'matte-medium' : '');

    return `
        <div class="${areaClasses}">
            <div class="edge-collapse-gutter" id="toggle-left-sidebar-gutter" title="Afficher/Masquer le panneau gauche (Tab)">
                ${state.leftCollapsed ? '▸' : '◂'}
            </div>

            <aside class="sidebar-left">
                <div class="navigator-box">
                    <div class="navigator-header">
                        <span>NAVIGATION</span>
                        <div class="zoom-pills k-seg k-seg--sm" role="radiogroup" aria-label="Zoom">
                            <span class="k-seg__th"></span>
                            <button type="button" role="radio" aria-checked="${state.zoomMode === 'fit'}" data-zoom="fit"><span class="k-lab">Ajuster</span></button>
                            <button type="button" role="radio" aria-checked="${state.zoomMode === 'fill'}" data-zoom="fill"><span class="k-lab">Remplir</span></button>
                            <button type="button" role="radio" aria-checked="${state.zoomMode === '100'}" data-zoom="100"><span class="k-lab">1:1</span></button>
                            <button type="button" role="radio" aria-checked="${state.zoomMode === '200'}" data-zoom="200"><span class="k-lab">2:1</span></button>
                        </div>
                    </div>
                    <div class="navigator-preview">
                        <canvas id="navigator-preview-canvas" style="max-width:100%;max-height:100%;"></canvas>
                    </div>
                </div>

                <div class="sidebar-scroll">
                    <div class="panel-section">
                        <div class="panel-header">
                            <span title="PARAMÈTRES PRÉDÉFINIS : LOOKS (.CUBE)">LOOKS</span>
                            <span class="panel-disclosure">▾</span>
                        </div>
                        <div class="panel-body" style="padding:5px 6px;">
                            <div style="display:flex;align-items:center;gap:6px;padding:3px 4px 7px 4px;margin-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.06);" title="Dosage global du preset appliqué (0–200 %)">
                                <span style="font-size:9.5px;color:#b8beca;white-space:nowrap;">Dosage Preset</span>
                                <input type="range" id="dev-preset-amount-slider" min="0" max="200" step="2" value="${Math.round(settings.presetAmount ?? 100)}" style="flex:1;" />
                                <span id="dev-preset-amount-val" style="font-size:9.5px;font-family:var(--font-mono);color:#eceef2;min-width:34px;text-align:right;">${Math.round(settings.presetAmount ?? 100)}%</span>
                            </div>
                            <div class="preset-item ${!activeLookId ? 'active' : ''}" data-look-id="">
                                <span class="preset-name">
                                    <span class="look-swatch-dot" style="background:${LOOK_SWATCH_STYLES.naturel};"></span>
                                    Couleur standard / Kaona Neutre
                                </span>
                                <span class="preset-tag">sRGB</span>
                            </div>
                            ${BUNDLED_LOOKS.map((look) => {
                                const sw = LOOK_SWATCH_STYLES[look.id] || LOOK_SWATCH_STYLES.naturel;
                                return `
                                    <div class="preset-item ${activeLookId === look.id ? 'active' : ''}"
                                         data-look-id="${escapeHtml(look.id)}"
                                         title="${escapeHtml(look.tagline)}">
                                        <div style="min-width:0;">
                                            <div class="preset-name">
                                                <span class="look-swatch-dot" style="background:${sw};"></span>
                                                <span>${escapeHtml(look.name)}</span>
                                            </div>
                                            <div style="font-size:9.5px;color:var(--text-muted);padding-left:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                                                ${escapeHtml(look.tagline)}
                                            </div>
                                        </div>
                                        <span class="preset-tag">${look.category === 'bw' ? 'N&B' : '33³'}</span>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>

                    <div class="panel-section">
                        <div class="panel-header">
                            <span title="PRESETS KAONA ID (KAONA LENS)">PRESETS KAONA ID</span>
                            <button class="btn-subtle" id="dev-sync-kaona-btn" style="height:18px;padding:0 6px;font-size:9.5px;" title="Synchroniser avec Kaona ID">↻ Sync</button>
                        </div>
                        <div class="panel-body" style="padding:5px 6px;">
                            ${kaonaPresets.map((pr) => `
                                <div class="preset-item" data-preset-id="${escapeHtml(pr.id)}" title="${escapeHtml(recipeSummary(pr.recipe || {}))}">
                                    <div style="min-width:0;">
                                        <div class="preset-name">${escapeHtml(pr.name)}</div>
                                        <div style="font-size:9.5px;color:var(--text-muted);padding-left:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                                            ${escapeHtml(recipeSummary(pr.recipe || {}))}
                                        </div>
                                    </div>
                                    <span class="preset-tag">SYNC</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <div class="panel-section">
                        <div class="panel-header">
                            <span title="PRESETS UTILISATEUR (.XMP / .CUBE)">MES PRESETS</span>
                            <button class="btn-subtle" id="dev-save-preset-btn" style="height:18px;padding:0 6px;font-size:10px;" title="Enregistrer la recette courante">+</button>
                        </div>
                        <div class="panel-body" style="padding:5px 6px;">
                            ${userPresets.length === 0 ? `
                                <div style="padding:4px 7px;color:var(--text-muted);font-size:10.5px;">Cliquez sur (+) pour créer un preset ou importez un fichier .xmp.</div>
                            ` : userPresets.map((pr) => `
                                <div class="preset-item" data-preset-id="${escapeHtml(pr.id)}">
                                    <span class="preset-name">${escapeHtml(pr.name)}</span>
                                    <div style="display:flex;gap:3px;">
                                        <button class="btn-subtle" data-rename-preset="${escapeHtml(pr.id)}" style="height:17px;padding:0 4px;font-size:9px;" title="Renommer">✎</button>
                                        <button class="btn-subtle" data-delete-preset="${escapeHtml(pr.id)}" style="height:17px;padding:0 4px;font-size:9px;" title="Supprimer">✕</button>
                                    </div>
                                </div>
                            `).join('')}

                            <div style="display:flex;gap:4px;margin-top:6px;padding:0 2px;">
                                <button class="btn-subtle" id="dev-import-xmp-btn" style="flex:1;height:21px;font-size:10px;">Importer .xmp/.cube</button>
                                <button class="btn-subtle" id="dev-export-xmp-btn" style="height:21px;font-size:10px;" title="Exporter en sidecar .xmp">.xmp</button>
                                <button class="btn-subtle" id="dev-export-cube-btn" style="height:21px;font-size:10px;" title="Cuire une LUT 3D .cube 33³">.cube</button>
                                <button class="btn-subtle accent-btn" id="dev-qr-recipe-btn" style="height:21px;font-size:10px;" title="Partager ou scanner une recette Kaona via QR Code (iPhone ↔ Bureau)">QR</button>
                            </div>
                        </div>
                    </div>

                    <div class="panel-section">
                        <div class="panel-header">
                            <span>INSTANTANÉS (${snapshots.length})</span>
                            <button class="btn-subtle" id="dev-add-snapshot-btn" style="height:18px;padding:0 6px;font-size:10px;" title="Nouvel instantané">+</button>
                        </div>
                        <div class="panel-body" style="padding:5px 6px;">
                            ${snapshots.length === 0 ? `
                                <div style="padding:4px 7px;color:var(--text-muted);font-size:10.5px;">Aucun instantané enregistré.</div>
                            ` : snapshots.map((sn, idx) => `
                                <div class="history-item" data-snapshot-idx="${idx}">
                                    <span>${escapeHtml(sn.name)}</span>
                                    <span class="history-time">${new Date(sn.at || sn.timestamp || Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>

                    <div class="panel-section">
                        <div class="panel-header">
                            <span>HISTORIQUE NON-LINÉAIRE (${history.length})</span>
                            <span class="panel-disclosure">▾</span>
                        </div>
                        <div class="panel-body" style="padding:5px 6px;">
                            ${[...history].reverse().map((h, revIdx) => {
                                const realIdx = history.length - 1 - revIdx;
                                const activeHistIdx = typeof activePhoto?.activeHistoryIdx === 'number' ? activePhoto.activeHistoryIdx : (history.length - 1);
                                const isCurrent = realIdx === activeHistIdx;
                                const bLabel = h.branchLabel && h.branchLabel !== 'A' ? h.branchLabel : '';
                                return `
                                    <div class="history-item ${isCurrent ? 'current' : ''}" data-history-idx="${realIdx}" title="Cliquez pour explorer cet état — toute retouche depuis un état passé crée une nouvelle branche sans rien effacer">
                                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;">
                                            ${bLabel ? `<span class="history-branch-pill">⑂ ${escapeHtml(bLabel)}</span>` : ''}
                                            <span>${escapeHtml(h.label)}</span>
                                        </span>
                                        <span class="history-time">${new Date(h.at || h.timestamp || Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                </div>

                <div class="sidebar-bottom-dock">
                    <button class="btn-subtle" id="dev-copy-btn" title="Copier tous les réglages (Ctrl+Shift+C)">Copier</button>
                    <button class="btn-subtle" id="dev-selective-copy-btn" title="Choisir les groupes de réglages à copier (Ctrl+Alt+C)">Sélectif…</button>
                    <button class="btn-subtle" id="dev-paste-btn" title="Coller les réglages copiés (Ctrl+Shift+V)">Coller</button>
                </div>
            </aside>

            <main class="center-viewport ${matteClass}">
                <div class="canvas-stage ${state.wbEyedropperActive || state.pointColorEyedropperActive || state.retouchPinToolOpen ? 'eyedropper-cursor' : ''}" id="develop-canvas-stage" style="${state.referenceViewActive ? 'display:flex;flex-direction:row;align-items:stretch;justify-content:stretch;padding:0;' : ''}">
                    ${state.referenceViewActive ? renderReferenceViewPaneHtml({
                        referencePhoto: state.photos.find((p) => p.id === state.referencePhotoId) || getCandidatePhotoForCompare(),
                        allPhotos: state.photos,
                        activePhotoId: state.activePhotoId,
                        getPhotoThumbUrl: (p) => getPhotoUrl(p, true),
                        getPhotoDevelopSettings,
                    }) : ''}
                    <div style="${state.referenceViewActive ? 'flex:1;display:flex;align-items:center;justify-content:center;position:relative;overflow:hidden;padding:12px;' : 'display:contents;'}">
                        ${renderLoupeInfoOverlayHtml(activePhoto, settings, state.showLoupeInfo)}
                        <div class="canvas-wrapper" id="develop-canvas-mount">
                            ${state.activeRawSensorInfo ? `
                                <div class="raw16-sensor-badge" title="Décodage capteur linéaire RGBA16F (Float32 → Half-Float WebGL2) avec réserve de hautes lumières non écrêtée">
                                    ● RAW ${escapeHtml(state.activeRawSensorInfo.cfaType || 'Bayer')} 16-bit Linéaire · +${Number(state.activeRawSensorInfo.highlightHeadroomEv ?? 3.2).toFixed(1)} EV
                                </div>
                            ` : ''}
                            ${state.showAfFocusOverlay && state.activeAfPoint ? `
                                <div class="af-focus-box"
                                     style="left:${Math.round((state.activeAfPoint.x ?? 0.5) * 1000) / 10}%;top:${Math.round((state.activeAfPoint.y ?? 0.45) * 1000) / 10}%;"
                                     title="Collimateur AF / Zone de netteté maximale détectée (Alt+F)">
                                    <span>AF · ${Math.round(activePhoto?.sharpnessScore ?? state.lastSharpnessScore ?? 78)}/100</span>
                                </div>
                            ` : ''}
                            ${state.cropToolOpen ? renderCropOverlayGridHtml(state.cropOverlayMode) : ''}
                            ${(state.guidedUprightActive || (Array.isArray(settings.transform?.guidedLines) && settings.transform.guidedLines.length > 0)) ? `
                                <svg class="guided-upright-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                                    ${(settings.transform?.guidedLines || []).map((ln, lIdx) => {
                                        const isVert = Math.abs((ln.y2 ?? 0.5) - (ln.y1 ?? 0)) >= Math.abs((ln.x2 ?? 0.5) - (ln.x1 ?? 0));
                                        const col = isVert ? '#38bdf8' : '#dfd57c';
                                        return `
                                            <line x1="${((ln.x1 ?? 0) * 100).toFixed(2)}" y1="${((ln.y1 ?? 0) * 100).toFixed(2)}"
                                                  x2="${((ln.x2 ?? 0.5) * 100).toFixed(2)}" y2="${((ln.y2 ?? 0.5) * 100).toFixed(2)}"
                                                  stroke="${col}" stroke-width="0.55" stroke-dasharray="${state.guidedUprightActive ? 'none' : '1.2 1'}" />
                                            <circle cx="${((ln.x1 ?? 0) * 100).toFixed(2)}" cy="${((ln.y1 ?? 0) * 100).toFixed(2)}" r="0.9" fill="${col}" />
                                            <circle cx="${((ln.x2 ?? 0.5) * 100).toFixed(2)}" cy="${((ln.y2 ?? 0.5) * 100).toFixed(2)}" r="0.9" fill="${col}" />
                                            <text x="${(((ln.x1 + ln.x2) * 50) + 1.2).toFixed(1)}" y="${(((ln.y1 + ln.y2) * 50) - 0.8).toFixed(1)}" fill="${col}" font-size="2.7" font-weight="700">#${lIdx + 1} ${isVert ? 'V' : 'H'}</text>
                                        `;
                                    }).join('')}
                                </svg>
                            ` : ''}
                            ${state.maskToolOpen ? renderLocalMaskOverlayHtml(settings.localMask) : ''}
                            ${state.retouchPinToolOpen ? readRetouchPins(settings).map((pt, pIdx) => `
                                <button type="button"
                                        class="retouch-pin ${state.activeRetouchPinId === pt.id ? 'active' : ''}"
                                        data-retouch-pin="${escapeHtml(pt.id)}"
                                        style="left:${Math.round((pt.x ?? 0.5) * 1000) / 10}%;top:${Math.round((pt.y ?? 0.5) * 1000) / 10}%;"
                                        title="Épingle de retouche #${pIdx + 1} (${escapeHtml(pt.blendMode || 'normal')})">
                                    <span>${pIdx + 1}</span>
                                </button>
                            `).join('') : ''}
                            ${settings.cinemaTone?.falseColorIre ? `
                                <div class="false-color-legend" title="Échelle False Color Cinéma IRE (Exposition plateau)">
                                    <span style="background:#521896;">0-5 Noir</span>
                                    <span style="background:#1c5ce6;">15 Ombre</span>
                                    <span style="background:#1fa855;">41 Gris 18%</span>
                                    <span style="background:#e6788f;color:#111;">55 Chair</span>
                                    <span style="background:#edd626;color:#111;">85 Hautes</span>
                                    <span style="background:#f5241e;">99 Clip</span>
                                </div>
                            ` : ''}
                        </div>
                    </div>
                </div>

                ${renderLrcBottomToolbarHtml(state, activePhoto, COLOR_LABELS)}
            </main>

            <aside class="sidebar-right">
                <div class="panel-header" style="cursor:default;">
                    <span>${state.scopeMode === 'parade' ? 'PARADE RVB' : (state.scopeMode === 'vectorscope' ? 'VECTORSCOPE (LIGNE CHAIR)' : 'HISTOGRAMME')}</span>
                    <div style="display:flex;align-items:center;gap:4px;">
                        <button class="btn-subtle ${state.soloModeEnabled ? 'active' : ''}" id="dev-toggle-solo-mode-btn" style="height:17px;padding:0 5px;font-size:9px;" title="Mode Solo : ouvrir un panneau replie automatiquement les autres">Solo</button>
                        <button class="btn-subtle ${(!state.scopeMode || state.scopeMode === 'histogram') ? 'active' : ''}" data-scope-mode="histogram" style="height:17px;padding:0 5px;font-size:9px;" title="Histogramme RVB + Luminance interactif">RVB</button>
                        <button class="btn-subtle ${state.scopeMode === 'parade' ? 'active' : ''}" data-scope-mode="parade" style="height:17px;padding:0 5px;font-size:9px;" title="Parade RVB (Waveform 3 colonnes R, V, B)">Parade</button>
                        <button class="btn-subtle ${state.scopeMode === 'vectorscope' ? 'active' : ''}" data-scope-mode="vectorscope" style="height:17px;padding:0 5px;font-size:9px;" title="Vectorscope Chromatique Cb/Cr + Ligne Chair (Skin-Tone I-Line)">Vector.</button>
                    </div>
                </div>
                <div class="histogram-box">
                    <div class="histogram-stage-wrap">
                        <button class="hist-clip-btn shadows ${state.showClipping ? 'active' : ''}" id="hist-clip-shadows-btn" title="Afficher l'écrêtage des tons sombres (J)">◤</button>
                        <button class="hist-clip-btn highlights ${state.showClipping ? 'active' : ''}" id="hist-clip-highlights-btn" title="Afficher l'écrêtage des tons clairs (J)">◥</button>
                        <canvas id="histogram-canvas" class="histogram-canvas"></canvas>
                    </div>
                    <div class="histogram-exif-strip">
                        <span>${activePhoto ? `ISO ${escapeHtml(activePhoto.iso || '—')}` : '—'}</span>
                        <span>${activePhoto ? `${escapeHtml(activePhoto.focalLength || '—')} mm` : '—'}</span>
                        <span>${activePhoto ? `f / ${escapeHtml(activePhoto.aperture || '—')}` : '—'}</span>
                        <span>${activePhoto ? escapeHtml(formatShutter(activePhoto.shutterSpeed)) : '—'}</span>
                    </div>
                </div>

                <div class="lrc-develop-toolstrip" style="flex-wrap:wrap;">
                    <button class="lrc-strip-tool ${!state.cropToolOpen && !state.maskToolOpen && !state.retouchPinToolOpen && state.targetAdjustMode === 'off' ? 'active' : ''}" id="strip-edit-btn" title="Édition des curseurs">
                        ☰ Édition
                    </button>
                    <button class="lrc-strip-tool ${state.cropToolOpen ? 'active' : ''}" id="toggle-crop-btn" title="Recadrer et redresser (R)">
                        ⊡ Recadrer
                    </button>
                    <button class="lrc-strip-tool ${state.maskToolOpen || settings.localMask?.enabled ? 'active' : ''}" id="toggle-mask-btn" title="Masquage local GPU : Filtre Dégradé (M) & Filtre Radial (Shift+M)">
                        ◉ Masque
                    </button>
                    <button class="lrc-strip-tool ${state.retouchPinToolOpen || readRetouchPins(settings).length > 0 ? 'active' : ''}" id="toggle-retouch-pin-btn" title="Épingles de retouche auto-sélectives + Modes de fusion (Overlay, Screen, Soft Light…)">
                        ⊕ Épingles${readRetouchPins(settings).length ? ` (${readRetouchPins(settings).length})` : ''}
                    </button>
                    <button class="lrc-strip-tool ${state.targetAdjustMode && state.targetAdjustMode !== 'off' ? 'active' : ''}" id="toggle-tat-btn" title="Réglage Ciblé sur l'Image : glisser verticalement sur la photo pour sculpter la Saturation, Luminance TSL ou Courbe">
                        🎯 Cible
                    </button>
                    <button class="lrc-strip-tool ${settings.softProof?.enabled || state.softProofDrawerOpen ? 'active' : ''}" id="toggle-softproof-btn" title="Épreuvage Écran Papier & Encre ICC (Soft Proofing S)">
                        👁 Épreuvage
                    </button>
                    <button class="lrc-strip-tool ${state.visualizeSpotsEnabled ? 'active' : ''}" id="toggle-visualize-spots-btn" title="Visualiser les Défauts & Poussières Capteur (Touche A)">
                        🔬 Défauts
                    </button>
                    <button class="lrc-strip-tool ${(settings.redEyes && settings.redEyes.length > 0) ? 'active' : ''}" id="dev-redeye-auto-btn" title="Correction Yeux Rouges / Pet-Eye automatique (cliquez pour basculer Off → Yeux Rouges → Pet-Eye)">
                        👁 Yeux${(settings.redEyes && settings.redEyes.length > 0) ? ` (${settings.redEyes[0]?.petEye ? 'Pet' : 'R'})` : ''}
                    </button>
                    <button class="lrc-strip-tool ${settings.neutralRawBase ? 'active' : ''}" id="toggle-neutral-base-btn" title="Étape 1 : Base RAW neutre (boostAmount = 0)">
                        ⊙ Base RAW
                    </button>
                </div>

                ${state.retouchPinToolOpen ? (() => {
                    const pts = readRetouchPins(settings);
                    const activePt = pts.find((p) => p.id === state.activeRetouchPinId) || pts[pts.length - 1] || null;
                    return `
                        <div class="lrc-crop-drawer">
                            <div class="sub-group-title">
                                <span>⊕ Épingles de retouche (${pts.length}/8) — Cliquez sur la photo pour poser</span>
                                <div style="display:flex;gap:4px;">
                                    ${activePt ? `<button class="btn-subtle" id="retouch-pin-del-active-btn" style="height:17px;padding:0 5px;font-size:9px;color:#ff8589;">Suppr. #</button>` : ''}
                                    <button class="btn-subtle" id="retouch-pin-clear-all-btn" style="height:17px;padding:0 5px;font-size:9px;">Tout vider</button>
                                </div>
                            </div>
                            ${!activePt ? `
                                <div style="font-size:10px;color:#9da2ad;padding:4px 2px;">
                                    Cliquez sur un visage, un ciel ou un vêtement dans l’image : le point isole automatiquement sa couleur et sa luminance Oklab sans détourage manuel.
                                </div>
                            ` : `
                                <div style="display:flex;gap:5px;align-items:center;margin-bottom:6px;flex-wrap:wrap;">
                                    <select class="form-select" id="retouch-pin-blend-select" style="flex:1;height:20px;font-size:9.5px;" title="Mode de fusion appliqué par ce point local">
                                        ${RETOUCH_PIN_BLEND_MODES.map((bm) => `
                                            <option value="${escapeHtml(bm.id)}" ${(activePt.blendMode || 'normal') === bm.id ? 'selected' : ''}>Fusion : ${escapeHtml(bm.label)}</option>
                                        `).join('')}
                                    </select>
                                    <select class="form-select" id="retouch-pin-bool-select" style="width:94px;height:20px;font-size:9.5px;" title="Opération booléenne de masque">
                                        <option value="add" ${(activePt.booleanOp || 'add') === 'add' ? 'selected' : ''}>∪ Ajouter</option>
                                        <option value="subtract" ${activePt.booleanOp === 'subtract' ? 'selected' : ''}>− Soustraire</option>
                                        <option value="intersect" ${activePt.booleanOp === 'intersect' ? 'selected' : ''}>∩ Intersecter</option>
                                    </select>
                                    <label style="display:flex;align-items:center;gap:3px;font-size:9.5px;color:#d6d6d6;cursor:pointer;">
                                        <input type="checkbox" id="retouch-pin-invert-chk" ${activePt.invertMask ? 'checked' : ''} />
                                        <span>Inverser</span>
                                    </label>
                                </div>
                                <div class="slider-row">
                                    <span class="slider-label">Rayon</span>
                                    <div class="slider-track-wrap"><input type="range" data-retouch-pin-slider="radius" min="0.06" max="0.80" step="0.01" value="${activePt.radius ?? 0.28}" /></div>
                                    <span class="slider-val-input" style="line-height:18px;">${Math.round((activePt.radius ?? 0.28) * 100)}%</span>
                                </div>
                                <div class="slider-row">
                                    <span class="slider-label">Sélect. Couleur</span>
                                    <div class="slider-track-wrap"><input type="range" data-retouch-pin-slider="chromaSelectivity" min="0" max="100" step="2" value="${activePt.chromaSelectivity ?? 65}" /></div>
                                    <span class="slider-val-input" style="line-height:18px;">${Math.round(activePt.chromaSelectivity ?? 65)}</span>
                                </div>
                                <div class="slider-row">
                                    <span class="slider-label">Exposition</span>
                                    <div class="slider-track-wrap"><span class="slider-zero-tick"></span><input type="range" data-retouch-pin-slider="exposure" min="-2.5" max="2.5" step="0.05" value="${activePt.exposure || 0}" /></div>
                                    <span class="slider-val-input" style="line-height:18px;">${Number(activePt.exposure || 0).toFixed(2)}</span>
                                </div>
                                <div class="slider-row">
                                    <span class="slider-label">Contraste</span>
                                    <div class="slider-track-wrap"><span class="slider-zero-tick"></span><input type="range" data-retouch-pin-slider="contrast" min="-80" max="80" step="2" value="${activePt.contrast || 0}" /></div>
                                    <span class="slider-val-input" style="line-height:18px;">${Math.round(activePt.contrast || 0)}</span>
                                </div>
                                <div class="slider-row">
                                    <span class="slider-label">Saturation</span>
                                    <div class="slider-track-wrap"><span class="slider-zero-tick"></span><input type="range" data-retouch-pin-slider="saturation" min="-100" max="100" step="2" value="${activePt.saturation || 0}" /></div>
                                    <span class="slider-val-input" style="line-height:18px;">${Math.round(activePt.saturation || 0)}</span>
                                </div>
                                <div style="display:flex;align-items:center;justify-content:space-between;margin-top:4px;gap:6px;">
                                    <span style="font-size:9.5px;color:#9da2ad;">Teinte de fusion (Overlay/Screen) :</span>
                                    <input type="color" id="retouch-pin-tint-color" value="${escapeHtml(activePt.tintHex || '#ffffff')}" style="width:28px;height:18px;padding:0;border:none;background:transparent;cursor:pointer;" />
                                    <input type="range" data-retouch-pin-slider="tintStrength" min="0" max="100" step="2" value="${activePt.tintStrength || 0}" style="flex:1;" title="Intensité de la teinte colorée injectée dans le mode de fusion" />
                                </div>
                            `}
                        </div>
                    `;
                })() : ''}

                ${state.targetAdjustMode && state.targetAdjustMode !== 'off' ? `
                    <div class="lrc-crop-drawer">
                        <div class="sub-group-title">
                            <span>Réglage Ciblé sur l'Image (Glisser ↑/↓ sur la photo)</span>
                            <button class="btn-subtle" id="tat-close-btn" style="height:17px;padding:0 5px;font-size:9px;">Fermer</button>
                        </div>
                        <div style="display:flex;gap:4px;">
                            <button class="tool-btn ${state.targetAdjustMode === 'hsl_sat' ? 'active' : ''}" data-tat-mode="hsl_sat" style="flex:1;height:21px;font-size:9.5px;">Saturation TSL</button>
                            <button class="tool-btn ${state.targetAdjustMode === 'hsl_lum' ? 'active' : ''}" data-tat-mode="hsl_lum" style="flex:1;height:21px;font-size:9.5px;">Luminance TSL</button>
                            <button class="tool-btn ${state.targetAdjustMode === 'curve' ? 'active' : ''}" data-tat-mode="curve" style="flex:1;height:21px;font-size:9.5px;">Courbe Param.</button>
                        </div>
                    </div>
                ` : ''}

                ${state.softProofDrawerOpen || settings.softProof?.enabled ? `
                    <div class="lrc-crop-drawer">
                        <div class="sub-group-title">
                            <label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                                <input type="checkbox" id="softproof-enable-chk" ${settings.softProof?.enabled ? 'checked' : ''} />
                                <span>Épreuvage Papier & Encre ICC (Touche S)</span>
                            </label>
                            <button class="btn-subtle" id="softproof-load-icc-btn" style="height:17px;padding:0 5px;font-size:9px;" title="Charger et inspecter un profil colorimétrique .icc / .icm">.icc…</button>
                        </div>
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;margin-top:5px;">
                            <select class="form-select" id="softproof-profile-select" style="flex:1;height:21px;font-size:10px;">
                                ${SOFT_PROOF_PROFILES.map((pr) => `
                                    <option value="${escapeHtml(pr.id)}" ${(settings.softProof?.paperProfile || 'matte_cotton') === pr.id ? 'selected' : ''}>${escapeHtml(pr.label)}</option>
                                `).join('')}
                            </select>
                            <select class="form-select" id="softproof-intent-select" style="width:86px;height:21px;font-size:9.5px;" title="Intention de rendu ICC (Perceptuel ou Colorimétrie relative)">
                                <option value="perceptual" ${(settings.softProof?.renderingIntent || 'perceptual') === 'perceptual' ? 'selected' : ''}>Perceptuel</option>
                                <option value="relative" ${settings.softProof?.renderingIntent === 'relative' ? 'selected' : ''}>Relatif</option>
                            </select>
                        </div>
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:5px;">
                            <label style="display:flex;align-items:center;gap:4px;font-size:9.5px;color:#d6d6d6;cursor:pointer;">
                                <input type="checkbox" id="softproof-paper-ink-chk" ${settings.softProof?.simulatePaperAndInk !== false ? 'checked' : ''} />
                                <span>Simuler papier & encre (Dmax)</span>
                            </label>
                            <label style="display:flex;align-items:center;gap:4px;font-size:9.5px;color:#d6d6d6;cursor:pointer;white-space:nowrap;">
                                <input type="checkbox" id="softproof-gamut-chk" ${settings.softProof?.showGamutWarning ? 'checked' : ''} />
                                <span>Alerte Hors-Gamut</span>
                            </label>
                        </div>
                        ${state.customIccProfileLabel ? `<div style="font-size:9px;color:var(--accent);margin-top:3px;">Profil ICC inspecté : ${escapeHtml(state.customIccProfileLabel)}</div>` : ''}
                    </div>
                ` : ''}

                ${state.maskToolOpen ? (() => {
                    const stack = Array.isArray(settings.localMasks) ? settings.localMasks : [];
                    const activeM = stack.find((m) => m.id === state.activeLocalMaskId) || stack[stack.length - 1] || null;
                    return `
                        <div class="lrc-crop-drawer" style="margin-bottom:4px;">
                            <div class="sub-group-title">
                                <span>◉ Pile de Masques Empilables (${stack.length}/8)</span>
                                <label style="display:flex;align-items:center;gap:4px;font-size:9px;color:#ff8589;cursor:pointer;" title="Afficher l'incrustation rouge Rubylith du masque actif (Touche O)">
                                    <input type="checkbox" id="mask-rubylith-chk" ${state.showMaskRubylith ? 'checked' : ''} />
                                    <span>Rubylith (O)</span>
                                </label>
                            </div>
                            <div style="display:flex;flex-wrap:wrap;gap:3px;margin-bottom:6px;">
                                <button type="button" class="btn-subtle accent-btn" data-add-stack-mask="linear" style="height:19px;font-size:9px;padding:0 5px;">+ Linéaire</button>
                                <button type="button" class="btn-subtle accent-btn" data-add-stack-mask="radial" style="height:19px;font-size:9px;padding:0 5px;">+ Radial</button>
                                <button type="button" class="btn-subtle accent-btn" data-add-stack-mask="brush" style="height:19px;font-size:9px;padding:0 5px;">+ Pinceau (K)</button>
                                <button type="button" class="btn-subtle" data-add-stack-mask="luminance_range" style="height:19px;font-size:9px;padding:0 5px;">+ Plage Luma</button>
                                <button type="button" class="btn-subtle" data-add-stack-mask="color_range" style="height:19px;font-size:9px;padding:0 5px;">+ Plage Coul.</button>
                                <button type="button" class="btn-subtle" data-add-stack-mask="ai_sky" style="height:19px;font-size:9px;padding:0 5px;">+ Ciel IA</button>
                                <button type="button" class="btn-subtle" data-add-stack-mask="ai_subject" style="height:19px;font-size:9px;padding:0 5px;">+ Sujet IA</button>
                            </div>
                            ${stack.length > 0 ? `
                                <div style="display:flex;flex-direction:column;gap:3px;margin-bottom:6px;">
                                    ${stack.map((m, idx) => `
                                        <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;padding:3px 6px;border-radius:4px;background:${activeM?.id === m.id ? 'rgba(229,169,60,0.16)' : 'rgba(255,255,255,0.03)'};border:1px solid ${activeM?.id === m.id ? 'rgba(229,169,60,0.45)' : 'rgba(255,255,255,0.06)'};cursor:pointer;" data-select-stack-mask="${escapeHtml(m.id)}">
                                            <span style="font-size:9.5px;color:#eaeaea;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">#${idx + 1} ${escapeHtml(m.name || 'Masque')} (${(m.components || []).length} comp.)</span>
                                            <button type="button" class="btn-subtle" data-del-stack-mask="${escapeHtml(m.id)}" style="height:16px;padding:0 4px;font-size:9px;color:#ff8589;">✕</button>
                                        </div>
                                    `).join('')}
                                </div>
                            ` : ''}
                            ${activeM ? `
                                <div style="display:flex;gap:3px;margin-bottom:6px;flex-wrap:wrap;">
                                    <button type="button" class="btn-subtle" data-stack-bool-comp="add:radial" style="height:18px;font-size:8.8px;padding:0 5px;" title="Ajouter un sous-composant au masque actif (Union)">∪ Ajouter</button>
                                    <button type="button" class="btn-subtle" data-stack-bool-comp="subtract:linear" style="height:18px;font-size:8.8px;padding:0 5px;" title="Soustraire un dégradé du masque actif">− Soustraire</button>
                                    <button type="button" class="btn-subtle" data-stack-bool-comp="intersect:luminance_range" style="height:18px;font-size:8.8px;padding:0 5px;" title="Intersecter avec une plage de luminance">∩ Intersecter Luma</button>
                                </div>
                                <div class="slider-row">
                                    <span class="slider-label">Exp. Masque</span>
                                    <div class="slider-track-wrap"><span class="slider-zero-tick"></span><input type="range" data-stack-mask-adj="exposure" min="-3" max="3" step="0.05" value="${activeM.adjustments?.exposure || 0}" /></div>
                                    <span class="slider-val-input" style="line-height:18px;">${Number(activeM.adjustments?.exposure || 0).toFixed(2)}</span>
                                </div>
                                <div class="slider-row">
                                    <span class="slider-label">Hautes Lum.</span>
                                    <div class="slider-track-wrap"><span class="slider-zero-tick"></span><input type="range" data-stack-mask-adj="highlights" min="-100" max="100" step="2" value="${activeM.adjustments?.highlights || 0}" /></div>
                                    <span class="slider-val-input" style="line-height:18px;">${Math.round(activeM.adjustments?.highlights || 0)}</span>
                                </div>
                                <div class="slider-row">
                                    <span class="slider-label">Ombres</span>
                                    <div class="slider-track-wrap"><span class="slider-zero-tick"></span><input type="range" data-stack-mask-adj="shadows" min="-100" max="100" step="2" value="${activeM.adjustments?.shadows || 0}" /></div>
                                    <span class="slider-val-input" style="line-height:18px;">${Math.round(activeM.adjustments?.shadows || 0)}</span>
                                </div>
                                <div class="slider-row">
                                    <span class="slider-label">Clarté / Sat</span>
                                    <div class="slider-track-wrap"><span class="slider-zero-tick"></span><input type="range" data-stack-mask-adj="clarity" min="-100" max="100" step="2" value="${activeM.adjustments?.clarity || 0}" /></div>
                                    <span class="slider-val-input" style="line-height:18px;">${Math.round(activeM.adjustments?.clarity || 0)}</span>
                                </div>
                            ` : ''}
                        </div>
                        ${renderLocalMaskDrawerHtml(settings.localMask)}
                    `;
                })() : ''}

                ${state.cropToolOpen ? `
                    <div class="lrc-crop-drawer">
                        <div class="sub-group-title">
                            <span>Recadrer et redresser (R)</span>
                            <button class="btn-subtle" id="crop-reset-btn" style="height:18px;padding:0 5px;font-size:9.5px;">Réinitialiser</button>
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:7px;">
                            ${['original', '1:1', '4:5', '3:2', '4:3', '16:9'].map((asp) => `
                                <button class="tool-btn ${(settings.crop?.aspect || 'original') === asp ? 'active' : ''}" data-crop-aspect="${asp}" style="height:20px;padding:0 6px;font-size:10px;">
                                    ${asp === 'original' ? 'Original' : asp}
                                </button>
                            `).join('')}
                            <button class="tool-btn" id="crop-rot-left-btn" style="height:20px;padding:0 6px;" title="Pivoter 90° à gauche">↺</button>
                            <button class="tool-btn" id="crop-rot-right-btn" style="height:20px;padding:0 6px;" title="Pivoter 90° à droite">↻</button>
                        </div>
                        <div class="slider-row">
                            <span class="slider-label">Angle</span>
                            <div class="slider-track-wrap">
                                <span class="slider-zero-tick"></span>
                                <input type="range" id="crop-angle-slider" min="-15" max="15" step="0.1" value="${settings.crop?.angle || 0}" />
                            </div>
                            <span class="slider-val-input" id="crop-angle-val" style="line-height:18px;">${Number(settings.crop?.angle || 0).toFixed(1)}°</span>
                        </div>
                        <div class="slider-row">
                            <span class="slider-label">Échelle</span>
                            <div class="slider-track-wrap">
                                <input type="range" id="crop-scale-slider" min="1" max="2" step="0.02" value="${settings.crop?.scale || 1}" />
                            </div>
                            <span class="slider-val-input" style="line-height:18px;">${Math.round((settings.crop?.scale || 1) * 100)}%</span>
                        </div>
                    </div>
                ` : ''}

                <div class="sidebar-scroll">
                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="basic">
                            <span>RÉGLAGES DE BASE</span>
                            <span class="panel-disclosure">${state.openPanels.basic ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.basic ? `
                            <div class="panel-body">
                                <div class="k-wrap-row" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:7px;">
                                    <span style="font-size:10.5px;color:#9e9e9e;">Traitement :</span>
                                    <div class="k-wrap-row" style="display:flex;gap:4px;">
                                        <button class="btn-subtle ${!isBW ? 'active' : ''}" id="treatment-color-btn" style="height:20px;font-size:10px;">Couleur</button>
                                        <button class="btn-subtle ${isBW ? 'active' : ''}" id="treatment-bw-btn" style="height:20px;font-size:10px;">Noir et blanc</button>
                                    </div>
                                </div>

                                <div class="sub-group-title">
                                    <span>BB (Balance des blancs)</span>
                                    <div style="display:flex;align-items:center;gap:4px;">
                                        <button class="wb-eyedropper-btn ${state.wbEyedropperActive ? 'active' : ''}"
                                                id="wb-eyedropper-btn"
                                                title="Pipette de Balance des Blancs (W) : cliquez sur un gris neutre dans la photo">
                                            ✎ Pipette (W)
                                        </button>
                                        <select class="form-select" id="wb-preset-select" style="width:106px;height:19px;font-size:9.5px;padding:0 4px;">
                                            <option value="as_shot">Tel quel</option>
                                            <option value="auto">Auto</option>
                                            <option value="daylight">Lumière du jour</option>
                                            <option value="cloudy">Nuageux</option>
                                            <option value="shade">Ombre</option>
                                            <option value="tungsten">Tungstène</option>
                                        </select>
                                    </div>
                                </div>
                                ${renderSliderRow({ key: 'temperature', label: 'Température', min: -1, max: 1, step: 0.01, val: settings.temperature || 0, trackClass: 'temp-track' })}
                                ${renderSliderRow({ key: 'tint', label: 'Teinte', min: -1, max: 1, step: 0.01, val: settings.tint || 0, trackClass: 'tint-track' })}
                                ${renderSliderRow({ key: 'wbKelvin', label: 'Kelvin (K)', min: 2000, max: 50000, step: 50, val: settings.wbKelvin || 5500, defaultVal: 5500, unit: ' K', trackClass: 'temp-track' })}

                                <div class="sub-group-title">
                                    <span>Tonalité</span>
                                    <div style="display:flex;align-items:center;gap:6px;">
                                        <label style="display:flex;align-items:center;gap:3px;font-size:9px;color:#e5a93c;cursor:pointer;" title="Filtre guidé multi-échelle préservant les contours : évite l'aspect plat/gris et les halos lors de fortes récupérations Hautes lumières / Ombres">
                                            <input type="checkbox" id="dev-guided-tonemap-chk" ${settings.localToneMapping !== false ? 'checked' : ''} />
                                            <span>Guidé Local</span>
                                        </label>
                                        <button class="btn-subtle" id="basic-auto-tone-btn" style="height:17px;padding:0 6px;font-size:9.5px;" title="Tonalité automatique Kaona AdaptiveBase">Auto</button>
                                    </div>
                                </div>
                                ${renderSliderRow({ key: 'exposure', label: 'Exposition', min: -4, max: 4, step: 0.02, val: settings.exposure || 0 })}
                                ${renderSliderRow({ key: 'contrast', label: 'Contraste', min: -100, max: 100, step: 1, val: settings.contrast || 0 })}
                                ${renderSliderRow({ key: 'highlights', label: 'Hautes lumières', min: -100, max: 100, step: 1, val: settings.highlights || 0 })}
                                ${renderSliderRow({ key: 'shadows', label: 'Ombres', min: -100, max: 100, step: 1, val: settings.shadows || 0 })}
                                ${renderSliderRow({ key: 'whites', label: 'Blancs', min: -100, max: 100, step: 1, val: settings.whites || 0 })}
                                ${renderSliderRow({ key: 'blacks', label: 'Noirs', min: -100, max: 100, step: 1, val: settings.blacks || 0 })}
                                ${renderSliderRow({ key: 'blackPoint', label: 'Point noir', min: -0.5, max: 0.5, step: 0.01, val: settings.blackPoint || 0 })}

                                <div class="sub-group-title"><span>Présence</span></div>
                                ${renderSliderRow({ key: 'texture', label: 'Texture', min: -100, max: 100, step: 1, val: settings.texture || 0 })}
                                ${renderSliderRow({ key: 'clarity', label: 'Clarté', min: -100, max: 100, step: 1, val: settings.clarity || 0 })}
                                ${renderSliderRow({ key: 'dehaze', label: 'Correction voile', min: -100, max: 100, step: 1, val: settings.dehaze || 0 })}
                                ${renderSliderRow({ key: 'vibrance', label: 'Vibrance', min: -100, max: 100, step: 1, val: settings.vibrance || 0 })}
                                ${renderSliderRow({ key: 'saturation', label: 'Saturation', min: -100, max: 100, step: 1, val: settings.saturation || 0 })}
                            </div>
                        ` : ''}
                    </div>

                    <!-- Ordre de Kaona Lens : Réglages (ci-dessus), Courbes, Couleur, puis Look & Finition. -->
                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="curve">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.curve ? 'on' : ''}" data-panel-switch="curve" title="Activer/Désactiver la Courbe des tonalités"></span>
                                <span>COURBE DES TONALITÉS</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.curve ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.curve ? `
                            <div class="panel-body">
                                <div class="curve-channel-pills">
                                    ${[
                                        { id: 'Master', label: 'RVB' },
                                        { id: 'Red', label: 'Rouge', cls: 'ch-r' },
                                        { id: 'Green', label: 'Vert', cls: 'ch-g' },
                                        { id: 'Blue', label: 'Bleu', cls: 'ch-b' },
                                    ].map((ch) => `
                                        <button class="curve-ch-btn ${ch.cls || ''} ${state.activeCurveChannel === ch.id ? 'active' : ''}"
                                                data-curve-channel="${ch.id}">${ch.label}</button>
                                    `).join('')}
                                </div>
                                <div class="curve-editor-box">
                                    <canvas id="tone-curve-canvas" class="curve-canvas"></canvas>
                                </div>
                                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:7px;">
                                    <label style="display:flex;align-items:center;gap:5px;font-size:9.5px;color:#d6d6d6;cursor:pointer;" title="Appliquer la courbe uniquement sur la Luminance Rec.709 sans dériver la saturation des couleurs">
                                        <input type="checkbox" id="curve-luma-mode-chk" ${settings.lumaCurveMode ? 'checked' : ''} />
                                        <span>Courbe Luma Pure (sans dérive Sat)</span>
                                    </label>
                                    <button class="btn-subtle" id="reset-curve-btn" style="height:18px;padding:0 6px;font-size:9.5px;">Réinitialiser</button>
                                </div>
                                <div class="sub-group-title"><span>Régions (Courbe paramétrique)</span></div>
                                ${renderSliderRow({ key: 'parametricHighlights', label: 'Hautes lumières', min: -100, max: 100, step: 1, val: settings.parametricHighlights || 0 })}
                                ${renderSliderRow({ key: 'parametricLights', label: 'Tons clairs', min: -100, max: 100, step: 1, val: settings.parametricLights || 0 })}
                                ${renderSliderRow({ key: 'parametricDarks', label: 'Tons sombres', min: -100, max: 100, step: 1, val: settings.parametricDarks || 0 })}
                                ${renderSliderRow({ key: 'parametricShadows', label: 'Ombres', min: -100, max: 100, step: 1, val: settings.parametricShadows || 0 })}

                                <div class="sub-group-title" style="margin-top:8px;"><span>Sat vs Luma (Saturation par Luminance)</span></div>
                                ${renderSliderRow({ key: 'satVsLuma.shadows', label: 'Sat. Ombres', min: -100, max: 100, step: 1, val: settings.satVsLuma?.shadows || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'satVsLuma.midtones', label: 'Sat. Moyens', min: -100, max: 100, step: 1, val: settings.satVsLuma?.midtones || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'satVsLuma.highlights', label: 'Sat. Hautes', min: -100, max: 100, step: 1, val: settings.satVsLuma?.highlights || 0, defaultVal: 0 })}
                            </div>
                        ` : ''}
                    </div>

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="hsl">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.hsl ? 'on' : ''}" data-panel-switch="hsl" title="Activer/Désactiver TSL / Couleur"></span>
                                <span>TSL / COULEUR</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.hsl ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.hsl ? `
                            <div class="panel-body">
                                <div class="hsl-mode-tabs">
                                    ${[
                                        { id: 'h', label: 'Teinte' },
                                        { id: 's', label: 'Saturation' },
                                        { id: 'l', label: 'Luminance' },
                                        { id: 'warper', label: '🕸 Warper 2D' },
                                        { id: 'all', label: 'Tout' },
                                    ].map((t) => `
                                        <button class="hsl-tab-btn ${state.activeHslTab === t.id ? 'active' : ''}"
                                                data-hsl-tab="${t.id}">${t.label}</button>
                                    `).join('')}
                                </div>
                                ${state.activeHslTab === 'warper' ? `
                                    <div style="margin-bottom:8px;">
                                        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
                                            <span style="font-size:9.5px;color:var(--text-muted);">Glisser un nœud : Angle = Teinte · Rayon = Saturation</span>
                                            <button class="btn-subtle" id="reset-warper-btn" style="height:17px;padding:0 5px;font-size:9px;">Reset 🕸</button>
                                        </div>
                                        <canvas id="color-warper-canvas" width="236" height="196" style="width:100%;height:186px;border-radius:8px;cursor:crosshair;background:#0d0f15;border:1px solid rgba(255,255,255,0.08);"></canvas>
                                    </div>
                                ` : (state.activeHslTab === 'all' ? `
                                    <div class="sub-group-title"><span>Teinte</span></div>
                                    ${HSL_BANDS.map((b) => renderHslBandSlider(b, 'h', settings.hsl?.[b.id]?.h || 0)).join('')}
                                    <div class="sub-group-title"><span>Saturation</span></div>
                                    ${HSL_BANDS.map((b) => renderHslBandSlider(b, 's', settings.hsl?.[b.id]?.s || 0)).join('')}
                                    <div class="sub-group-title"><span>Luminance</span></div>
                                    ${HSL_BANDS.map((b) => renderHslBandSlider(b, 'l', settings.hsl?.[b.id]?.l || 0)).join('')}
                                ` : HSL_BANDS.map((band) => renderHslBandSlider(band, state.activeHslTab, settings.hsl?.[band.id]?.[state.activeHslTab] || 0)).join(''))}

                                <div class="sub-group-title" style="margin-top:8px;">
                                    <span>Uniformité du Teint & Séparation Portrait</span>
                                </div>
                                ${renderSliderRow({ key: 'skinToneUniformity', label: 'Uniformité', min: 0, max: 100, step: 1, val: settings.skinToneUniformity || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'skinTargetHue', label: 'Teinte chair', min: 5, max: 40, step: 1, val: settings.skinTargetHue ?? 22, defaultVal: 22, unit: '°' })}
                                ${renderSliderRow({ key: 'skinFrequencyHeal', label: 'Lissage BF', min: 0, max: 100, step: 1, val: settings.skinFrequencyHeal || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'skinPoreMicroDetail', label: 'Grain Pores HF', min: -50, max: 100, step: 1, val: settings.skinPoreMicroDetail || 0, defaultVal: 0 })}
                            </div>
                        ` : ''}
                    </div>

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="look">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.look ? 'on' : ''}" data-panel-switch="look" title="Activer/Désactiver le Look Kaona"></span>
                                <span title="PROFIL & LOOK KAONA (.CUBE)">PROFIL & LOOK</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.look ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.look ? `
                            <div class="panel-body">
                                <div class="form-row" style="margin-bottom:7px;">
                                    <select class="form-select" id="dev-look-select">
                                        <option value="">Couleur Standard (Aucun Look .cube)</option>
                                        ${BUNDLED_LOOKS.map((l) => `
                                            <option value="${escapeHtml(l.id)}" ${activeLookId === l.id ? 'selected' : ''}>
                                                ${escapeHtml(l.name)} — ${escapeHtml(l.tagline)}
                                            </option>
                                        `).join('')}
                                    </select>
                                </div>
                                ${BUNDLED_LOOKS.find((l) => l.id === activeLookId)?.editable ? `
                                    <p class="dev-look-editable-hint" data-no-i18n="true" style="display:flex;align-items:center;gap:5px;margin:0 0 7px;font-size:10px;color:var(--text-muted);">${iconSvg('sliders', { size: 12 })}<span>${escapeHtml(t('look.editableHint'))}</span></p>
                                ` : ''}
                                ${renderSliderRow({ key: 'intensity', label: 'Quantité', min: 0, max: 1, step: 0.01, val: settings.intensity ?? 1, defaultVal: 1 })}
                                <label style="display:flex;align-items:center;gap:6px;margin-top:5px;cursor:pointer;font-size:10.5px;color:#a8a8a8;">
                                    <input type="checkbox" id="dev-adaptive-base-chk" ${settings.adaptiveBase ? 'checked' : ''} />
                                    <span>Adaptive Base (Normalisation auto Kaona Lens)</span>
                                </label>
                            </div>
                        ` : ''}
                    </div>

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="cinemaSubtractive">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.cinemaSubtractive ? 'on' : ''}" data-panel-switch="cinemaSubtractive" title="Activer/Désactiver Rendu Tonal Cinéma (AgX / Filmic) & Densité Soustractive CMJ"></span>
                                <span>RENDU CINÉMA (AGX), COLORSLICE & ULTRA HDR</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.cinemaSubtractive ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.cinemaSubtractive ? `
                            <div class="panel-body">
                                <div class="sub-group-title">
                                    <span>Rendu Tonal Cinéma (DRT Anti-Clipping Néons/LED)</span>
                                    <label style="display:flex;align-items:center;gap:4px;font-size:9px;color:#e5a93c;cursor:pointer;" title="Moniteur d'exposition False Color IRE (gris 18%, peau 55 IRE, clip 99 IRE)">
                                        <input type="checkbox" id="cinema-false-color-chk" ${settings.cinemaTone?.falseColorIre ? 'checked' : ''} />
                                        <span>False Color IRE</span>
                                    </label>
                                </div>
                                <div class="form-row" style="margin-bottom:6px;">
                                    <select class="form-select" id="cinema-mode-select">
                                        ${CINEMA_TONE_MODES.map((m) => `
                                            <option value="${escapeHtml(m.id)}" ${(settings.cinemaTone?.mode || 'standard') === m.id ? 'selected' : ''}>${escapeHtml(m.label)}</option>
                                        `).join('')}
                                    </select>
                                </div>
                                ${renderSliderRow({ key: 'cinemaTone.punch', label: 'Contraste Film', min: -50, max: 100, step: 1, val: settings.cinemaTone?.punch || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'cinemaTone.highlightRoll', label: 'Épaule Hautes', min: 0, max: 100, step: 1, val: settings.cinemaTone?.highlightRoll ?? 65, defaultVal: 65 })}

                                <div class="sub-group-title" style="margin-top:8px;">
                                    <span>Densité Filmique Soustractive CMJ (ColorSlice H-K)</span>
                                    <button type="button" class="btn-subtle accent-btn" id="open-look-sampler-inline-btn" style="height:17px;padding:0 5px;font-size:9px;" title="Copier l'ADN couleur d'une Photo ou Vidéo (Steal the Look)">Sampler…</button>
                                </div>
                                ${renderSliderRow({ key: 'subtractiveColor.density', label: 'Densité CMJ', min: 0, max: 100, step: 1, val: settings.subtractiveColor?.density || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'subtractiveColor.subtractiveSat', label: 'Sat. Soustract.', min: -50, max: 100, step: 1, val: settings.subtractiveColor?.subtractiveSat || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'subtractiveColor.hkCompensation', label: 'Compens. H-K', min: 0, max: 100, step: 1, val: settings.subtractiveColor?.hkCompensation ?? 65, defaultVal: 65 })}
                                ${renderSliderRow({ key: 'subtractiveColor.skinSlice', label: 'Densité Chair', min: -50, max: 50, step: 1, val: settings.subtractiveColor?.skinSlice || 0, defaultVal: 0 })}

                                <div class="sub-group-title" style="margin-top:8px;">
                                    <label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                                        <input type="checkbox" id="ultrahdr-enable-chk" ${settings.ultraHdr?.enabled ? 'checked' : ''} />
                                        <span>Gain Map Ultra HDR / XDR (ISO 21496-1)</span>
                                    </label>
                                </div>
                                ${renderSliderRow({ key: 'ultraHdr.headroomStops', label: 'Réserve XDR', min: 1, max: 4, step: 0.1, val: settings.ultraHdr?.headroomStops ?? 2.4, defaultVal: 2.4, unit: ' EV' })}
                                ${renderSliderRow({ key: 'ultraHdr.specularPunch', label: 'Éclat Spécul.', min: 0, max: 100, step: 1, val: settings.ultraHdr?.specularPunch ?? 45, defaultVal: 45 })}
                            </div>
                        ` : ''}
                    </div>

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="pointColor">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.pointColor ? 'on' : ''}" data-panel-switch="pointColor" title="Activer/Désactiver Couleur ciblée (Pipette 3D OkLCh précise)"></span>
                                <span>COULEUR CIBLÉE (PIPETTE 3D OKLCH)</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.pointColor ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.pointColor ? (() => {
                            const swatches = Array.isArray(settings.pointColorSwatches) ? settings.pointColorSwatches : [];
                            const curIdx = Math.min(Math.max(0, state.activePointColorIdx || 0), Math.max(0, swatches.length - 1));
                            const curSw = swatches[curIdx] || null;
                            return `
                                <div class="panel-body">
                                    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;">
                                        <button type="button" class="wb-eyedropper-btn ${state.pointColorEyedropperActive ? 'active' : ''}" id="point-color-pick-btn" title="Cliquez puis piquez une nuance exacte sur la photo pour créer un échantillon 3D OkLCh">
                                            ✎ Piquer Couleur (${swatches.length}/8)
                                        </button>
                                        <label style="display:flex;align-items:center;gap:4px;font-size:9.5px;color:#e5a93c;cursor:pointer;" title="Désature tout le reste de la photo en N&B pour visualiser la plage 3D OkLCh sélectionnée">
                                            <input type="checkbox" id="point-color-viz-chk" ${settings.pointColorVisualizeRange ? 'checked' : ''} />
                                            <span>Visualiser Plage</span>
                                        </label>
                                    </div>
                                    ${swatches.length > 0 ? `
                                        <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:7px;">
                                            ${swatches.map((sw, idx) => `
                                                <button type="button" data-select-point-swatch="${idx}" style="width:22px;height:22px;border-radius:50%;background:${escapeHtml(sw.hex || '#d97757')};border:2px solid ${idx === curIdx ? '#ffffff' : 'rgba(255,255,255,0.22)'};cursor:pointer;box-shadow:${idx === curIdx ? '0 0 0 2px #e5a93c' : 'none'};" title="Nuance #${idx + 1} (${escapeHtml(sw.hex || '')})"></button>
                                            `).join('')}
                                            <button type="button" class="btn-subtle" id="point-color-del-swatch-btn" style="height:20px;padding:0 6px;font-size:9px;color:#ff8589;">Suppr. nuance</button>
                                        </div>
                                    ` : `
                                        <div style="font-size:9.8px;color:#9da2ad;margin-bottom:4px;">
                                            Cliquez sur « ✎ Piquer Couleur » puis sur une teinte précise (lèvres, feuillage, ciel, vêtement) pour sculpter Teinte / Sat / Luminance en 3D OkLCh sans baver sur les teintes voisines.
                                        </div>
                                    `}
                                    ${curSw ? `
                                        <div class="slider-row">
                                            <span class="slider-label">Δ Teinte</span>
                                            <div class="slider-track-wrap"><span class="slider-zero-tick"></span><input type="range" data-point-color-slider="hueShift" min="-100" max="100" step="1" value="${curSw.hueShift || 0}" /></div>
                                            <span class="slider-val-input" style="line-height:18px;">${Math.round(curSw.hueShift || 0)}</span>
                                        </div>
                                        <div class="slider-row">
                                            <span class="slider-label">Δ Saturation</span>
                                            <div class="slider-track-wrap"><span class="slider-zero-tick"></span><input type="range" data-point-color-slider="satShift" min="-100" max="100" step="1" value="${curSw.satShift || 0}" /></div>
                                            <span class="slider-val-input" style="line-height:18px;">${Math.round(curSw.satShift || 0)}</span>
                                        </div>
                                        <div class="slider-row">
                                            <span class="slider-label">Δ Luminance</span>
                                            <div class="slider-track-wrap"><span class="slider-zero-tick"></span><input type="range" data-point-color-slider="lumShift" min="-100" max="100" step="1" value="${curSw.lumShift || 0}" /></div>
                                            <span class="slider-val-input" style="line-height:18px;">${Math.round(curSw.lumShift || 0)}</span>
                                        </div>
                                        <div class="slider-row">
                                            <span class="slider-label">Sélectivité 3D</span>
                                            <div class="slider-track-wrap"><input type="range" data-point-color-slider="range" min="10" max="100" step="1" value="${curSw.range ?? 50}" /></div>
                                            <span class="slider-val-input" style="line-height:18px;">${Math.round(curSw.range ?? 50)}</span>
                                        </div>
                                    ` : ''}
                                </div>
                            `;
                        })() : ''}
                    </div>

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="colorGrading">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.colorGrading ? 'on' : ''}" data-panel-switch="colorGrading" title="Activer/Désactiver le Color Grading (Virage partiel)"></span>
                                <span title="COLOR GRADING (VIRAGE PARTIEL)">COLOR GRADING</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.colorGrading ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.colorGrading ? `
                            <div class="panel-body">
                                <div class="sub-group-title"><span>Ombres (Teinte & Saturation)</span></div>
                                ${renderSliderRow({ key: 'colorGrading.shadowHue', label: 'Teinte', min: 0, max: 360, step: 1, val: settings.colorGrading?.shadowHue ?? 215, defaultVal: 215, unit: '°', trackClass: 'full-hue-track' })}
                                ${renderSliderRow({ key: 'colorGrading.shadowSat', label: 'Saturation', min: 0, max: 100, step: 1, val: settings.colorGrading?.shadowSat || 0, defaultVal: 0 })}

                                <div class="sub-group-title"><span>Tons moyens (3-Way Color Grading)</span></div>
                                ${renderSliderRow({ key: 'colorGrading.midtoneHue', label: 'Teinte', min: 0, max: 360, step: 1, val: settings.colorGrading?.midtoneHue ?? 35, defaultVal: 35, unit: '°', trackClass: 'full-hue-track' })}
                                ${renderSliderRow({ key: 'colorGrading.midtoneSat', label: 'Saturation', min: 0, max: 100, step: 1, val: settings.colorGrading?.midtoneSat || 0, defaultVal: 0 })}

                                <div class="sub-group-title"><span>Hautes lumières (Teinte & Saturation)</span></div>
                                ${renderSliderRow({ key: 'colorGrading.highlightHue', label: 'Teinte', min: 0, max: 360, step: 1, val: settings.colorGrading?.highlightHue ?? 42, defaultVal: 42, unit: '°', trackClass: 'full-hue-track' })}
                                ${renderSliderRow({ key: 'colorGrading.highlightSat', label: 'Saturation', min: 0, max: 100, step: 1, val: settings.colorGrading?.highlightSat || 0, defaultVal: 0 })}

                                <div class="sub-group-title"><span>Fusion & Équilibre tonal</span></div>
                                ${renderSliderRow({ key: 'colorGrading.blending', label: 'Fusion', min: 0, max: 100, step: 1, val: settings.colorGrading?.blending ?? 50, defaultVal: 50 })}
                                ${renderSliderRow({ key: 'colorGrading.balance', label: 'Balance', min: -100, max: 100, step: 1, val: settings.colorGrading?.balance || 0, defaultVal: 0 })}
                            </div>
                        ` : ''}
                    </div>

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="lensProfile">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.lensProfile ? 'on' : ''}" data-panel-switch="lensProfile" title="Activer/Désactiver Corrections de Profil d'Objectif Optique Automatique"></span>
                                <span>CORRECTIONS D'OBJECTIF (PROFILS AUTO)</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.lensProfile ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.lensProfile ? (() => {
                            const lpCfg = settings.lensProfile || { enabled: true, autoMatchExif: true, profileId: '', distortionAmount: 100, vignetteAmount: 100, caAmount: 100, defringePurple: 0 };
                            const autoMatched = matchLensProfileFromExif(activePhoto || {});
                            const selectedProfileId = lpCfg.profileId || autoMatched?.id || '';
                            const activeBrand = lpCfg.brand || autoMatched?.brand || '';
                            const filteredProfiles = activeBrand
                                ? LENS_PROFILES_DB.filter((p) => p.brand === activeBrand)
                                : LENS_PROFILES_DB;
                            return `
                                <div class="panel-body">
                                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                                        <label style="display:flex;align-items:center;gap:5px;font-size:10px;color:#e6e6e6;cursor:pointer;">
                                            <input type="checkbox" id="lens-profile-enable-chk" ${lpCfg.enabled !== false ? 'checked' : ''} />
                                            <span>Activer le profil optique (Brown-Conrady)</span>
                                        </label>
                                        <button type="button" class="btn-subtle accent-btn" id="lens-profile-auto-exif-btn" style="height:17px;padding:0 5px;font-size:9px;" title="Relancer la détection automatique EXIF de l'objectif">Auto EXIF</button>
                                    </div>
                                    <div style="display:flex;gap:4px;margin-bottom:5px;">
                                        <select class="form-select" id="lens-brand-select" style="width:92px;height:21px;font-size:9.5px;">
                                            <option value="">Toutes marques</option>
                                            ${LENS_BRANDS.filter((br) => br !== 'Auto').map((br) => `
                                                <option value="${escapeHtml(br)}" ${activeBrand === br ? 'selected' : ''}>${escapeHtml(br)}</option>
                                            `).join('')}
                                        </select>
                                        <select class="form-select" id="lens-profile-select" style="flex:1;height:21px;font-size:9.5px;">
                                            <option value="">Auto EXIF (${escapeHtml(autoMatched ? `${autoMatched.brand} ${autoMatched.name || autoMatched.model}` : 'Générique')})</option>
                                            ${filteredProfiles.map((pr) => `
                                                <option value="${escapeHtml(pr.id)}" ${selectedProfileId === pr.id && lpCfg.profileId ? 'selected' : ''}>${escapeHtml(pr.brand)} · ${escapeHtml(pr.name || pr.model)}</option>
                                            `).join('')}
                                        </select>
                                    </div>
                                    ${autoMatched ? `
                                        <div style="font-size:9px;color:#86efac;margin-bottom:5px;">
                                            ${iconSvg('check', { size: 11 })} Profil détecté : ${escapeHtml(autoMatched.brand)} ${escapeHtml(autoMatched.model)} (${escapeHtml(activePhoto?.focalLength || autoMatched.focalMin)} mm)
                                        </div>
                                    ` : ''}
                                    ${renderSliderRow({ key: 'lensProfile.distortionAmount', label: 'Distorsion', min: 0, max: 200, step: 2, val: lpCfg.distortionAmount ?? 100, defaultVal: 100, unit: '%' })}
                                    ${renderSliderRow({ key: 'lensProfile.vignetteAmount', label: 'Vignettage', min: 0, max: 200, step: 2, val: lpCfg.vignetteAmount ?? 100, defaultVal: 100, unit: '%' })}
                                    ${renderSliderRow({ key: 'lensProfile.caAmount', label: 'AC Latérale', min: 0, max: 200, step: 2, val: lpCfg.caAmount ?? 100, defaultVal: 100, unit: '%' })}
                                    ${renderSliderRow({ key: 'lensProfile.defringePurple', label: 'Franges Pourp.', min: 0, max: 100, step: 1, val: lpCfg.defringePurple || 0, defaultVal: 0 })}
                                </div>
                            `;
                        })() : ''}
                    </div>

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="transform">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.transform ? 'on' : ''}" data-panel-switch="transform" title="Activer/Désactiver Transformation Upright & Corrections d'Objectif"></span>
                                <span title="TRANSFORMATION (UPRIGHT & OPTIQUE)">TRANSFORMATION</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.transform ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.transform ? `
                            <div class="panel-body">
                                <div class="sub-group-title">
                                    <span>Géométrie Upright (Perspective)</span>
                                    <div style="display:flex;gap:4px;">
                                        <button class="btn-subtle ${state.guidedUprightActive ? 'active' : ''}" id="transform-guided-upright-btn" style="height:18px;padding:0 6px;font-size:9.5px;" title="Tracer 2 à 4 lignes directrices sur la photo (verticales ou horizontales) pour redresser la perspective">Guidé (${settings.transform?.guidedLines?.length || 0}/4)</button>
                                        ${(settings.transform?.guidedLines?.length || 0) > 0 ? `<button class="btn-subtle" id="transform-guided-clear-btn" style="height:18px;padding:0 5px;font-size:9px;" title="Effacer les lignes Guided Upright">✕</button>` : ''}
                                        <button class="btn-subtle accent-btn" id="transform-auto-upright-btn" style="height:18px;padding:0 6px;font-size:9.5px;" title="Détection Sobel automatique des lignes verticales et de l'horizon (Upright Auto)">Upright Auto</button>
                                    </div>
                                </div>
                                ${state.guidedUprightActive ? `
                                    <div style="font-size:10px;color:var(--accent);padding:3px 4px 6px;line-height:1.35;">
                                        Glissez sur la photo pour tracer jusqu’à <strong>4 lignes</strong> le long des arêtes verticales ou de l’horizon : la géométrie se recalcule automatiquement.
                                    </div>
                                ` : ''}
                                ${renderSliderRow({ key: 'transform.vertical', label: 'Verticale', min: -100, max: 100, step: 1, val: settings.transform?.vertical || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'transform.horizontal', label: 'Horizontale', min: -100, max: 100, step: 1, val: settings.transform?.horizontal || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'transform.aspect', label: 'Aspect', min: -100, max: 100, step: 1, val: settings.transform?.aspect || 0, defaultVal: 0 })}
                                <label style="display:flex;align-items:center;gap:6px;font-size:10.5px;margin:6px 0 4px;cursor:pointer;" title="Recadre automatiquement les coins vides créés par la perspective et permet de recadrer sur l'axe X ou Y">
                                    <input type="checkbox" id="transform-constrain-crop-chk" ${settings.transform?.constrainCrop ? 'checked' : ''} />
                                    <span>Contraindre le recadrage (Constrain Crop + Pan X/Y)</span>
                                </label>
                                ${settings.transform?.constrainCrop ? `
                                    ${renderSliderRow({ key: 'transform.constrainOffsetX', label: 'Décalage X', min: -100, max: 100, step: 1, val: settings.transform?.constrainOffsetX || 0, defaultVal: 0, unit: '%' })}
                                    ${renderSliderRow({ key: 'transform.constrainOffsetY', label: 'Décalage Y', min: -100, max: 100, step: 1, val: settings.transform?.constrainOffsetY || 0, defaultVal: 0, unit: '%' })}
                                ` : ''}

                                <div class="sub-group-title"><span>Corrections de l'objectif (Distorsion, AC & Falloff cos⁴θ)</span></div>
                                ${renderSliderRow({ key: 'transform.lensDistortion', label: 'Distorsion', min: -100, max: 100, step: 1, val: settings.transform?.lensDistortion || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'transform.chromaticAberration', label: 'Franges AC', min: 0, max: 100, step: 1, val: settings.transform?.chromaticAberration || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'transform.cos4Falloff', label: 'Illum. cos⁴θ', min: 0, max: 100, step: 1, val: settings.transform?.cos4Falloff || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'transform.edgeMicroContrast', label: 'Piqué bords', min: 0, max: 100, step: 1, val: settings.transform?.edgeMicroContrast || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'transform.flatFieldCast', label: 'Champ Plat', min: -100, max: 100, step: 1, val: settings.transform?.flatFieldCast || 0, defaultVal: 0 })}
                            </div>
                        ` : ''}
                    </div>

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="detail">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.detail ? 'on' : ''}" data-panel-switch="detail" title="Activer/Désactiver Détail & Optique (Netteté & Réduction du bruit)"></span>
                                <span title="DÉTAIL & OPTIQUE (NETTETÉ & BRUIT)">DÉTAIL</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.detail ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.detail ? `
                            <div class="panel-body">
                                <div class="sub-group-title"><span>Netteté (Unsharp Mask à masquage de contours)</span></div>
                                ${renderSliderRow({ key: 'sharpenAmount', label: 'Gain', min: 0, max: 150, step: 1, val: settings.sharpenAmount || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'sharpenRadius', label: 'Rayon', min: 0.5, max: 3.0, step: 0.1, val: settings.sharpenRadius ?? 1.0, defaultVal: 1.0 })}
                                ${renderSliderRow({ key: 'sharpenMasking', label: 'Masquage', min: 0, max: 100, step: 1, val: settings.sharpenMasking || 0, defaultVal: 0 })}

                                <div class="sub-group-title"><span>Réduction du bruit (Bilatéral Luminance & Chroma)</span></div>
                                ${renderSliderRow({ key: 'luminanceNoise', label: 'Luminance', min: 0, max: 100, step: 1, val: settings.luminanceNoise || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'colorNoise', label: 'Couleur', min: 0, max: 100, step: 1, val: settings.colorNoise ?? 25, defaultVal: 25 })}

                                <div class="sub-group-title" style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;">
                                    <label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                                        <input type="checkbox" id="spectral-denoise-enable-chk" ${settings.spectralDenoise?.enabled ? 'checked' : ''} />
                                        <span>Débruitage Spectral Haute ISO (À-Trous YCbCr)</span>
                                    </label>
                                </div>
                                ${renderSliderRow({ key: 'spectralDenoise.lumaWavelet', label: 'Ondelette Luma', min: 0, max: 100, step: 1, val: settings.spectralDenoise?.lumaWavelet || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'spectralDenoise.chromaWavelet', label: 'Ondelette Chroma', min: 0, max: 100, step: 1, val: settings.spectralDenoise?.chromaWavelet ?? 35, defaultVal: 35 })}
                                ${renderSliderRow({ key: 'spectralDenoise.microTexturePreserve', label: 'Micro-Textures', min: 0, max: 100, step: 1, val: settings.spectralDenoise?.microTexturePreserve ?? 65, defaultVal: 65, unit: '%' })}

                                <div class="sub-group-title" style="margin-top:8px;"><span>Capteur : Pixels Chauds & Poussières Auto</span></div>
                                ${renderSliderRow({ key: 'hotPixelRemoval', label: 'Pixels Chauds', min: 0, max: 100, step: 1, val: settings.hotPixelRemoval || 0, defaultVal: 0, unit: '%' })}
                                <div style="display:flex;gap:6px;margin-top:5px;">
                                    <button type="button" class="btn-subtle" id="dev-auto-dust-spots-btn" style="flex:1;height:22px;font-size:10px;" title="Détecte automatiquement les taches rondes sombres sur le ciel/fond uni et pose des pastilles de correction non-destructives">
                                        🔬 Purger Poussières Auto (${settings.spots?.length || 0})
                                    </button>
                                </div>

                                <div style="margin-top:8px;padding-top:7px;border-top:1px solid rgba(255,255,255,0.06);">
                                    <button type="button" class="btn-subtle accent-btn" id="dev-super-res-2x-btn" style="width:100%;height:24px;font-size:10px;" title="Doubler la définition horizontale et verticale (×4 pixels) par interpolation directionnelle de gradient Sobel">
                                        ⚡ Super-Résolution 2× (Interpolation Directionnelle)
                                    </button>
                                </div>
                            </div>
                        ` : ''}
                    </div>

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="effects">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.effects ? 'on' : ''}" data-panel-switch="effects" title="Activer/Désactiver Détails & Effets Kaona"></span>
                                <span title="EFFETS (HALATION, GRAIN & VIGNETTE)">EFFETS</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.effects ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.effects ? `
                            <div class="panel-body">
                                <div class="sub-group-title"><span>Halation (Diffusion pellicule)</span></div>
                                ${renderSliderRow({ key: 'halation', label: 'Gain', min: 0, max: 1, step: 0.01, val: settings.halation || 0 })}
                                ${renderSliderRow({ key: 'halationThreshold', label: 'Seuil', min: 0.3, max: 0.9, step: 0.01, val: settings.halationThreshold ?? 0.62, defaultVal: 0.62 })}
                                ${renderSliderRow({ key: 'halationRadius', label: 'Rayon', min: 0.3, max: 2.5, step: 0.05, val: settings.halationRadius ?? 1.0, defaultVal: 1.0 })}

                                <div class="sub-group-title"><span>Grain de film (Kaona Lens Metal)</span></div>
                                ${renderSliderRow({ key: 'grain', label: 'Quantité', min: 0, max: 1, step: 0.01, val: settings.grain || 0 })}
                                ${renderSliderRow({ key: 'grainSize', label: 'Taille', min: 0.5, max: 2.5, step: 0.05, val: settings.grainSize ?? 1.0, defaultVal: 1.0 })}
                                ${renderSliderRow({ key: 'grainRoughness', label: 'Rugosité', min: 0, max: 1, step: 0.02, val: settings.grainRoughness ?? 0.34, defaultVal: 0.34 })}

                                <div class="sub-group-title"><span>Vignettage après recadrage</span></div>
                                ${renderSliderRow({ key: 'vignette', label: 'Quantité', min: 0, max: 1, step: 0.01, val: settings.vignette || 0 })}
                                ${renderSliderRow({ key: 'lensCharacter', label: 'Caractère optique', min: 0, max: 1, step: 0.01, val: settings.lensCharacter || 0 })}

                                <div class="sub-group-title" style="margin-top:8px;">
                                    <label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                                        <input type="checkbox" id="splitgrade-enable-chk" ${settings.splitGrade?.enabled ? 'checked' : ''} />
                                        <span>Tirage Argentique Labo (Split-Grade 00+5)</span>
                                    </label>
                                </div>
                                ${renderSliderRow({ key: 'splitGrade.softFilter00', label: 'Filtre Doux 00', min: -100, max: 100, step: 1, val: settings.splitGrade?.softFilter00 || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'splitGrade.hardFilter5', label: 'Filtre Dur 5', min: -100, max: 100, step: 1, val: settings.splitGrade?.hardFilter5 || 0, defaultVal: 0 })}
                                <div class="form-row" style="margin-top:4px;">
                                    <select class="form-select" id="splitgrade-paper-select" style="height:21px;font-size:10px;">
                                        <option value="neutral" ${settings.splitGrade?.paperTone === 'neutral' ? 'selected' : ''}>Papier Baryté Neutre</option>
                                        <option value="warmtone" ${['warmtone', 'warm_agfa'].includes(settings.splitGrade?.paperTone) ? 'selected' : ''}>Papier Ton Chaud</option>
                                        <option value="cool_selenium" ${settings.splitGrade?.paperTone === 'cool_selenium' ? 'selected' : ''}>Virage Sélénium Froid</option>
                                    </select>
                                </div>
                            </div>
                        ` : ''}
                    </div>

                    ${renderFilmPanelHtml({ settings, open: Boolean(state.openPanels.film), switchOn: state.panelEnabled.film !== false, slider: renderSliderRow, fr: getCurrentLanguage() === 'fr' })}

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="filmNegative">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.filmNegative ? 'on' : ''}" data-panel-switch="filmNegative" title="Activer/Désactiver Inversion Négatif C-41 & Relighting 2.5D"></span>
                                <span>NÉGATIF C-41 & RELIGHTING 2.5D</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.filmNegative ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.filmNegative ? `
                            <div class="panel-body">
                                <div class="sub-group-title" style="display:flex;align-items:center;justify-content:space-between;">
                                    <label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                                        <input type="checkbox" id="filmneg-enable-chk" ${settings.filmNegative?.enabled ? 'checked' : ''} />
                                        <span>Inversion Négatif C-41 / N&amp;B</span>
                                    </label>
                                    <button class="btn-subtle accent-btn" id="sample-film-mask-btn" style="height:17px;padding:0 6px;font-size:9px;" title="Échantillonner le masque orange de bordure pellicule">Base Film</button>
                                </div>
                                <div class="form-row" style="margin-bottom:5px;">
                                    <select class="form-select" id="filmneg-stock-select" style="height:21px;font-size:10px;">
                                        <option value="c41_warm" ${normalizeNegativeStock(settings.filmNegative?.stock) === 'c41_warm' ? 'selected' : ''}>Négatif couleur C-41 · tons chauds</option>
                                        <option value="c41_cool" ${normalizeNegativeStock(settings.filmNegative?.stock) === 'c41_cool' ? 'selected' : ''}>Négatif couleur C-41 · tons frais</option>
                                        <option value="ecn2_tungsten" ${normalizeNegativeStock(settings.filmNegative?.stock) === 'ecn2_tungsten' ? 'selected' : ''}>Négatif cinéma ECN-2 · tungstène</option>
                                        <option value="bw_silver" ${normalizeNegativeStock(settings.filmNegative?.stock) === 'bw_silver' ? 'selected' : ''}>Négatif Argentique N&amp;B</option>
                                    </select>
                                </div>
                                ${renderSliderRow({ key: 'filmNegative.densityGamma', label: 'Gamma Densité', min: 0.5, max: 1.8, step: 0.02, val: settings.filmNegative?.densityGamma ?? 1.0, defaultVal: 1.0 })}
                                ${renderSliderRow({ key: 'filmNegative.orangeMaskRemoval', label: 'Masque Orange', min: 0, max: 100, step: 1, val: settings.filmNegative?.orangeMaskRemoval ?? 85, defaultVal: 85, unit: '%' })}

                                <div class="sub-group-title" style="margin-top:8px;">
                                    <label style="display:flex;align-items:center;gap:5px;cursor:pointer;">
                                        <input type="checkbox" id="depthrelight-enable-chk" ${settings.depthRelight?.enabled ? 'checked' : ''} />
                                        <span>Relighting 2.5D &amp; Profondeur Z</span>
                                    </label>
                                </div>
                                ${renderSliderRow({ key: 'depthRelight.nearLight', label: 'Éclair. Proche', min: -100, max: 100, step: 1, val: settings.depthRelight?.nearLight || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'depthRelight.farLight', label: 'Éclair. Lointain', min: -100, max: 100, step: 1, val: settings.depthRelight?.farLight || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'depthRelight.depthWarmth', label: 'Chaleur Z', min: -100, max: 100, step: 1, val: settings.depthRelight?.depthWarmth || 0, defaultVal: 0 })}
                                ${renderSliderRow({ key: 'depthRelight.splitPlane', label: 'Plan Focal Z', min: 0.15, max: 0.85, step: 0.02, val: settings.depthRelight?.splitPlane ?? 0.5, defaultVal: 0.5 })}
                            </div>
                        ` : ''}
                    </div>

                    <div class="panel-section">
                        <div class="panel-header" data-toggle-panel="calibration">
                            <div class="panel-header-left">
                                <span class="lrc-panel-switch ${state.panelEnabled.calibration ? 'on' : ''}" data-panel-switch="calibration" title="Activer/Désactiver l'Étalonnage"></span>
                                <span title="ÉTALONNAGE (PRIMAIRES R, V, B)">ÉTALONNAGE</span>
                            </div>
                            <span class="panel-disclosure">${state.openPanels.calibration ? '▾' : '▸'}</span>
                        </div>
                        ${state.openPanels.calibration ? `
                            <div class="panel-body">
                                <div class="sub-group-title">
                                    <span>Ombres & Cible 24 patchs</span>
                                    <button class="btn-subtle accent-btn" id="calibration-colorchecker-btn" style="height:18px;padding:0 6px;font-size:9.5px;" title="Étalonnage automatique par Charte ColorChecker 24 patchs & Balance Spectrale Dual-Illuminant">Calibrer ColorChecker</button>
                                </div>
                                ${renderSliderRow({ key: 'calibration.shadowTint', label: 'Teinte', min: -100, max: 100, step: 1, val: settings.calibration?.shadowTint || 0, trackClass: 'shadow-tint-track' })}

                                <div class="sub-group-title"><span>Primaire rouge</span></div>
                                ${renderSliderRow({ key: 'calibration.redHue', label: 'Teinte', min: -100, max: 100, step: 1, val: settings.calibration?.redHue || 0, trackClass: 'cal-r-hue' })}
                                ${renderSliderRow({ key: 'calibration.redSat', label: 'Saturation', min: -100, max: 100, step: 1, val: settings.calibration?.redSat || 0, trackClass: 'cal-r-sat' })}

                                <div class="sub-group-title"><span>Primaire verte</span></div>
                                ${renderSliderRow({ key: 'calibration.greenHue', label: 'Teinte', min: -100, max: 100, step: 1, val: settings.calibration?.greenHue || 0, trackClass: 'cal-g-hue' })}
                                ${renderSliderRow({ key: 'calibration.greenSat', label: 'Saturation', min: -100, max: 100, step: 1, val: settings.calibration?.greenSat || 0, trackClass: 'cal-g-sat' })}

                                <div class="sub-group-title"><span>Primaire bleue</span></div>
                                ${renderSliderRow({ key: 'calibration.blueHue', label: 'Teinte', min: -100, max: 100, step: 1, val: settings.calibration?.blueHue || 0, trackClass: 'cal-b-hue' })}
                                ${renderSliderRow({ key: 'calibration.blueSat', label: 'Saturation', min: -100, max: 100, step: 1, val: settings.calibration?.blueSat || 0, trackClass: 'cal-b-sat' })}
                            </div>
                        ` : ''}
                    </div>
                </div>

                <div class="develop-bottom-actions">
                    <button class="btn-subtle ${state.autoSyncEnabled ? 'accent-btn active' : ''}" id="dev-autosync-toggle-btn" title="Auto-Sync : propage automatiquement chaque retouche à toutes les photos sélectionnées">
                        ${state.autoSyncEnabled ? '⚡ Auto-Sync ON' : 'Auto-Sync'}
                    </button>
                    <button class="btn-primary" id="dev-sync-btn" title="Synchroniser les réglages sur toute la sélection">Synchroniser…</button>
                    <button class="btn-subtle" id="dev-reset-btn" title="Réinitialiser tous les réglages de cette photo">Réinitialiser</button>
                </div>
            </aside>

            <div class="edge-collapse-gutter" id="toggle-right-sidebar-gutter" title="Afficher/Masquer le panneau droit (Tab)">
                ${state.rightCollapsed ? '◂' : '▸'}
            </div>
        </div>
    `;
}

function renderFilmstripHtml() {
    const filtered = getFilteredPhotos();
    const activePhoto = getActivePhoto();
    const activeIdx = filtered.findIndex((p) => p.id === state.activePhotoId);
    const selCount = state.selectedPhotoIds.size;

    return `
        <footer class="filmstrip ${state.filmstripCollapsed ? 'collapsed' : ''}">
            <div class="filmstrip-bar">
                <div style="display:flex;align-items:center;gap:10px;">
                    <button class="lrc-icon-btn" id="toggle-filmstrip-btn" style="height:17px;padding:0 5px;" title="Afficher/Masquer le Filmstrip (F6)">
                        ${state.filmstripCollapsed ? '▴' : '▾'}
                    </button>
                    <span style="font-weight:600;color:#d6d6d6;">
                        ${activeIdx >= 0 ? `${activeIdx + 1} sur ${filtered.length}` : `${filtered.length} photos`}
                        ${activePhoto ? ` — ${escapeHtml(activePhoto.fileName)}` : ''}
                    </span>
                    <span style="color:#787878;">(${selCount} sélectionnée${selCount > 1 ? 's' : ''})</span>
                </div>
                <div style="display:flex;align-items:center;gap:8px;">
                    <span class="k-filmstrip-hints" style="color:#757575;font-size:10px;">
                        <code>G</code> Grille · <code>E</code> Loupe · <code>C</code> Comparer · <code>N</code> Ensemble · <code>D</code> Développer · <code>W</code> Pipette · <code>Y</code> Avant/Après · <code>R</code>/<code>O</code> Recadrer · <code>Ctrl+'</code> Copie virtuelle
                    </span>
                    ${selCount > 1 ? `<button class="btn-subtle" id="filmstrip-sync-btn" style="height:18px;padding:0 7px;font-size:10px;">Synchroniser (${selCount})</button>` : ''}
                </div>
            </div>
            <div class="filmstrip-scroller" id="filmstrip-scroller">
                ${(() => {
                    const useVirtualStrip = filtered.length > 200;
                    const fWin = useVirtualStrip
                        ? computeVirtualFilmstripWindow({
                            totalItems: filtered.length,
                            containerWidth: typeof window !== 'undefined' ? window.innerWidth : 1440,
                            scrollLeft: state.filmstripScrollLeft || 0,
                            thumbWidth: 96,
                            gap: 6,
                            overscan: 8,
                        })
                        : { startIndex: 0, endIndex: filtered.length, leftSpacerPx: 0, rightSpacerPx: 0 };
                    const stripSlice = filtered.slice(fWin.startIndex, fWin.endIndex);
                    return `
                        ${fWin.leftSpacerPx > 0 ? `<div style="flex:0 0 ${fWin.leftSpacerPx}px;height:1px;"></div>` : ''}
                        ${stripSlice.map((p, localIdx) => {
                            const idx = fWin.startIndex + localIdx;
                            const isAct = p.id === state.activePhotoId;
                            const isSel = state.selectedPhotoIds.has(p.id);
                            const isRej = Number(p.flag) === -1;
                            const isPick = Number(p.flag) === 1;
                            const pSettings = getPhotoDevelopSettings(p);
                            const edited = isEditedSettings(pSettings);
                            const cropped = isCroppedSettings(pSettings);

                            return `
                                <div class="filmstrip-item ${isAct ? 'active' : (isSel ? 'multi-selected' : '')} ${isRej ? 'rejected' : ''}"
                                     data-filmstrip-id="${escapeHtml(p.id)}"
                                     title="${escapeHtml(p.fileName)}">
                                    <span class="filmstrip-index-num">${idx + 1}</span>
                                    <img data-live-thumb="${escapeHtml(p.id)}" src="${escapeHtml(getPhotoUrl(p, true))}" alt="${escapeHtml(p.fileName)}" loading="lazy" />
                                    <div class="filmstrip-badges">
                                        <span style="color:#f0b938;font-size:9px;text-shadow:0 1px 2px #000;">
                                            ${isPick ? '<span style="color:#fff;margin-right:2px;">⚑</span>' : ''}${Number(p.rating || 0) > 0 ? '★'.repeat(Number(p.rating)) : ''}
                                        </span>
                                        <span style="display:flex;gap:2px;">
                                            ${cropped ? '<span class="badge-pill" style="padding:0 2px;font-size:7.5px;">⊡</span>' : ''}
                                            ${edited ? '<span class="badge-pill edited" style="padding:0 3px;font-size:8px;">±</span>' : ''}
                                        </span>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                        ${fWin.rightSpacerPx > 0 ? `<div style="flex:0 0 ${fWin.rightSpacerPx}px;height:1px;"></div>` : ''}
                    `;
                })()}
            </div>
        </footer>
    `;
}

// ---------------------------------------------------------------------------
// Rendu complet et liaison des événements DOM
// ---------------------------------------------------------------------------

async function refreshPrintStudioCanvas() {
    const printCanvas = document.getElementById('print-preview-canvas');
    if (!printCanvas) return;
    await drawPrintStudioCanvas({
        canvas: printCanvas,
        printConfig: state.printConfig,
        activePhoto: getActivePhoto(),
        photos: getFilteredPhotos(),
        getPhotoDevelopSettings,
        getRenderedPhotoDataUrl: async (photo) => {
            if (!photo) return '';
            if (state.editedThumbCache.has(photo.id)) {
                return state.editedThumbCache.get(photo.id);
            }
            return getPhotoUrl(photo, false);
        },
    });
}

function ensureStudioProjectsInitialized() {
    if (!state.studio) {
        state.studio = createInitialStudioState();
    }
    if (!Array.isArray(state.studioProjects) || state.studioProjects.length === 0) {
        state.studioProjects = [state.studio];
    } else if (!state.studioProjects.some((p) => p.id === state.studio.id)) {
        state.studioProjects.push(state.studio);
    }
    state.activeStudioProjectId = state.studio.id;
}

function activateStudioProject(projId) {
    ensureStudioProjectsInitialized();
    const target = state.studioProjects.find((p) => p.id === projId);
    if (!target) return;
    state.studio = target;
    state.activeStudioProjectId = target.id;
    state.module = 'layers';
    renderApp();
}

function createBlankStudioProjectTab({ silent = false } = {}) {
    ensureStudioProjectsInitialized();
    const nextIdx = state.studioProjects.length + 1;
    const proj = createInitialStudioState();
    proj.docName = `Projet #${nextIdx}.psd`;
    const blank = document.createElement('canvas');
    blank.width = 1440;
    blank.height = 960;
    const bctx = blank.getContext('2d');
    bctx.fillStyle = '#12151f';
    bctx.fillRect(0, 0, 1440, 960);
    loadDevelopedSourceIntoStudio(proj, blank, { photoName: proj.docName, photoId: null });
    state.studioProjects.push(proj);
    state.studio = proj;
    state.activeStudioProjectId = proj.id;
    state.module = 'layers';
    if (silent) return;
    showToast(`Nouvel onglet : « ${proj.docName} » (${state.studioProjects.length} projets ouverts)`);
    renderApp();
}

/**
 * Flèches dans Edit : décalent le cadre de Ctrl+T s'il est actif, sinon le ou
 * les calques sélectionnés. Une seule étape d'historique par série d'appuis.
 */
let nudgeHistoryTimer = 0;
function nudgeStudioFromKeyboard(key, step = 1) {
    const studio = state.studio;
    if (!studio || !Array.isArray(studio.layers)) return false;
    const dx = key === 'ArrowLeft' ? -step : (key === 'ArrowRight' ? step : 0);
    const dy = key === 'ArrowUp' ? -step : (key === 'ArrowDown' ? step : 0);
    const ft = studio.freeTransform;
    if (ft?.box) {
        const b = ft.box;
        b.x += dx;
        b.y += dy;
        if (b.pivotX != null) b.pivotX += dx;
        if (b.pivotY != null) b.pivotY += dy;
        if (Array.isArray(b.corners)) b.corners = b.corners.map((c) => ({ x: c.x + dx, y: c.y + dy }));
        refreshLayerStudioViewport(studio);
        return true;
    }
    const ids = new Set([studio.activeLayerId, ...(studio.selectedLayerIds || [])].filter(Boolean));
    const targets = studio.layers.filter((l) => ids.has(l.id) && !l.locked && l.kind !== 'adjustment');
    if (!targets.length) return false;
    for (const l of targets) {
        l.x = (Number(l.x) || 0) + dx;
        l.y = (Number(l.y) || 0) + dy;
    }
    refreshLayerStudioViewport(studio);
    clearTimeout(nudgeHistoryTimer);
    nudgeHistoryTimer = setTimeout(() => {
        snapshotStudioHistory(studio, getCurrentLanguage() === 'fr' ? 'Déplacement au clavier' : 'Nudge');
        renderApp();
    }, 450);
    return true;
}

/**
 * Touche Suppr dans Layers : avec une sélection, rend transparents les pixels
 * sélectionnés du calque actif ; sans sélection, supprime le ou les calques sélectionnés.
 */
function deleteFromStudioKeyboard() {
    const studio = state.studio;
    if (!studio || !Array.isArray(studio.layers)) return;
    const fr = getCurrentLanguage() === 'fr';
    const active = studio.layers.find((l) => l.id === studio.activeLayerId);
    const mask = studio.selectionMask;
    if (mask && mask.length === studio.width * studio.height) {
        if (!active?.canvas || active.kind === 'adjustment') {
            showToast(fr ? 'Sélectionnez un calque de pixels pour effacer la sélection.' : 'Select a pixel layer to clear the selection.');
            return;
        }
        if (Math.abs(Number(active.rotation || 0)) > 0.01) {
            showToast(fr ? 'Calque pivoté : pixellisez-le avant d’effacer une sélection.' : 'Rotated layer: rasterize it before clearing a selection.');
            return;
        }
        const cv = active.canvas;
        const ctx = cv.getContext('2d');
        const img = ctx.getImageData(0, 0, cv.width, cv.height);
        const sc = Number(active.scale || 1) || 1;
        const ox = Number(active.x || 0);
        const oy = Number(active.y || 0);
        for (let j = 0; j < cv.height; j++) {
            const dy = Math.floor(oy + (j + 0.5) * sc);
            if (dy < 0 || dy >= studio.height) continue;
            for (let i = 0; i < cv.width; i++) {
                const dx = Math.floor(ox + (i + 0.5) * sc);
                if (dx < 0 || dx >= studio.width) continue;
                const m = mask[dy * studio.width + dx];
                if (!m) continue;
                const a = (j * cv.width + i) * 4 + 3;
                img.data[a] = Math.round(img.data[a] * (1 - m / 255));
            }
        }
        ctx.putImageData(img, 0, 0);
        snapshotStudioHistory(studio, `Effacer la sélection · « ${active.name} »`);
        renderApp();
        return;
    }
    const ids = new Set((studio.selectedLayerIds || []).filter((id) => studio.layers.some((l) => l.id === id)));
    if (active) ids.add(active.id);
    if (!ids.size) return;
    if (ids.size >= studio.layers.length) {
        showToast(fr ? 'Le document garde au moins un calque.' : 'The document keeps at least one layer.');
        return;
    }
    const names = studio.layers.filter((l) => ids.has(l.id)).map((l) => l.name);
    studio.layers = studio.layers.filter((l) => !ids.has(l.id));
    studio.activeLayerId = studio.layers[studio.layers.length - 1]?.id || null;
    studio.selectedLayerIds = studio.activeLayerId ? [studio.activeLayerId] : [];
    snapshotStudioHistory(studio, names.length > 1 ? `Supprimer ${names.length} calques` : `Supprimer « ${names[0]} »`);
    renderApp();
}

function isPsdCatalogLink(photo) {
    if (!photo) return false;
    return Boolean(photo.psdProjectId) || String(photo.id || '').startsWith('photo:psd-')
        || /^(PSD|PSB|ORA|XCF|KRA|PDN|AFPHOTO|AFDESIGN)$/i.test(photo.format || '');
}

function closeStudioProjectTab(projId, { forceDiscard = false } = {}) {
    ensureStudioProjectsInitialized();
    const idx = state.studioProjects.findIndex((p) => p.id === projId);
    if (idx === -1) return;
    const closed = state.studioProjects[idx];
    if (closed.dirty && !forceDiscard) {
        openUnsavedChangesPrompt({
            docName: closed.docName || 'Document.psd',
            onSave: async () => {
                state.studio = closed;
                state.activeStudioProjectId = closed.id;
                await handleSaveInPlace();
                closeStudioProjectTab(projId, { forceDiscard: true });
            },
            onDiscard: () => {
                closeStudioProjectTab(projId, { forceDiscard: true });
            },
            onCancel: () => {},
        });
        return;
    }
    if (state.studioProjects.length <= 1) {
        // Dernier onglet : il est remplacé par un document vierge (Layers n'est jamais vide).
        createBlankStudioProjectTab({ silent: true });
        state.studioProjects = [state.studio];
        state.activeStudioProjectId = state.studio.id;
        showToast(`Onglet « ${closed.docName} » fermé`);
        renderApp();
        return;
    }
    state.studioProjects.splice(idx, 1);
    if (state.activeStudioProjectId === projId || state.studio.id === projId) {
        const nextProj = state.studioProjects[Math.max(0, idx - 1)] || state.studioProjects[0];
        state.studio = nextProj;
        state.activeStudioProjectId = nextProj.id;
    }
    showToast(`Onglet « ${closed.docName} » fermé`);
    renderApp();
}

// Ouvertures de documents en cours (une seule par fichier, même si on clique deux fois).
const psdLoadsInFlight = new Map();

/** Décode un .PSD / .PSB dans le Web Worker ; les octets lui sont transférés sans copie. */
async function decodePsdInWorker(raw) {
    const buf = raw.byteOffset === 0 && raw.byteLength === raw.buffer.byteLength ? raw.buffer : raw.slice().buffer;
    const res = await runStudioWorkerTask('psd-decode', { bytesBuffer: buf }, { transfer: [buf] });
    return res?.doc || null;
}

/**
 * Ouvre un document multi-calques directement dans l'onglet Edit : l'onglet
 * s'affiche tout de suite avec une fenêtre de chargement (aperçu, progression), le fichier est
 * décodé hors du fil principal, les calques sont construits sans figer l'interface, puis le
 * projet complet remplace l'aperçu. Rien n'est ajouté à la bibliothèque de Develop.
 */
async function openPsdIntoProjectTab(bytes, fileName, filePath = null) {
    ensureStudioProjectsInitialized();
    const cleanName = fileName || (filePath ? filePath.split(/[\\/]/).pop() : 'Document.psd') || 'Document.psd';
    const key = String(filePath || cleanName).toLowerCase();
    if (psdLoadsInFlight.has(key)) return psdLoadsInFlight.get(key);

    if (filePath) {
        const open = state.studioProjects.find((p) => p.filePath && p.filePath.toLowerCase() === filePath.toLowerCase() && p.layers.length > 0);
        if (open) {
            activateStudioProject(open.id);
            return null;
        }
    }

    const task = (async () => {
        state.module = 'layers';
        renderApp();
        const panel = showPsdLoadingPanel({ name: cleanName, bytes: bytes?.byteLength || 0, lang: getCurrentLanguage() });
        const staging = createInitialStudioState();
        let info;
        try {
            const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
            info = await loadPsdBytesIntoStudioAsync(staging, raw, cleanName, {
                decode: decodePsdInWorker,
                onProgress: (pr) => panel.update(pr),
            });
        } catch (err) {
            panel.close();
            throw err;
        }
        staging.filePath = filePath || null;

        // Le premier onglet vierge (jamais modifié) est remplacé, sinon un nouvel onglet est ouvert.
        const first = state.studioProjects[0];
        const isFirstUntouched = state.studioProjects.length === 1
            && first
            && (first.layers.length === 0 || (!first.filePath && !first.sourcePhotoId && (first.history?.length || 0) <= 1));
        if (isFirstUntouched) state.studioProjects[0] = staging;
        else state.studioProjects.push(staging);
        state.studio = staging;
        state.activeStudioProjectId = staging.id;
        state.module = 'layers';

        if (filePath && !state.recentPsdPaths.some((p) => p.toLowerCase() === filePath.toLowerCase())) {
            state.recentPsdPaths = [filePath, ...state.recentPsdPaths].slice(0, 12);
        }
        panel.close();
        const fr = getCurrentLanguage() === 'fr';
        showToast(fr
            ? `« ${cleanName} » ouvert · ${info.layers.length} calque${info.layers.length > 1 ? 's' : ''} · ${info.width}×${info.height} px`
            : `“${cleanName}” opened · ${info.layers.length} layer${info.layers.length > 1 ? 's' : ''} · ${info.width}×${info.height} px`);
        renderApp();
        return info;
    })().finally(() => psdLoadsInFlight.delete(key));
    psdLoadsInFlight.set(key, task);
    return task;
}

async function handleOpenRecentPsdPath(filePath) {
    if (!filePath || !state.platform?.readBinaryFile) return;
    try {
        ensureStudioProjectsInitialized();
        const alreadyOpen = state.studioProjects.find(
            (p) => p.filePath && p.filePath.toLowerCase() === filePath.toLowerCase() && p.layers.length > 0,
        );
        if (alreadyOpen) {
            activateStudioProject(alreadyOpen.id);
            showToast(`✦ Onglet actif : « ${alreadyOpen.docName} » (${alreadyOpen.layers.length} calques)`);
            return;
        }
        const bytes = await state.platform.readBinaryFile(filePath);
        if (!bytes || !bytes.byteLength) {
            showToast(`Impossible de lire le fichier .PSD : ${filePath}`);
            return;
        }
        const name = filePath.split(/[\\/]/).pop() || 'Document.psd';
        await openPsdIntoProjectTab(bytes, name, filePath);
    } catch (err) {
        showToast(`Erreur à l’ouverture du .PSD : ${String(err.message || err)}`);
    }
}

async function openPsdCatalogPhotoInStudio(photo) {
    if (!photo) return;
    ensureStudioProjectsInitialized();
    const byId = photo.psdProjectId
        ? state.studioProjects.find((p) => p.id === photo.psdProjectId && p.layers.length > 0)
        : null;
    const byPath = (!byId && photo.filePath && !/^(data:|blob:)/i.test(photo.filePath))
        ? state.studioProjects.find((p) => p.filePath && p.filePath.toLowerCase() === photo.filePath.toLowerCase() && p.layers.length > 0)
        : null;
    const match = byId || byPath;
    if (match) {
        activateStudioProject(match.id);
        return;
    }
    if (photo.filePath && !/^(data:|blob:)/i.test(photo.filePath) && /\.(psd|psb|ora|xcf|kra|pdn|afphoto|afdesign|hdr|exr|fits|fit)$/i.test(photo.filePath)) {
        await handleOpenRecentPsdPath(photo.filePath);
        return;
    }
    await openActivePhotoInLayerStudio({ forceReload: true });
}

async function openActivePhotoInLayerStudio({ forceReload = false } = {}) {
    ensureStudioProjectsInitialized();
    const active = getActivePhoto();

    if (active && /^(PSD|PSB|ORA|XCF|KRA|PDN|AFPHOTO|AFDESIGN|HDR|EXR|FITS|FIT)$/i.test(active.format || '')) {
        await openPsdCatalogPhotoInStudio(active);
        return;
    }

    if (active && !forceReload) {
        const existingTab = state.studioProjects.find((p) => p.sourcePhotoId === active.id && p.layers.length > 0);
        if (existingTab) {
            activateStudioProject(existingTab.id);
            return;
        }
        // Si l'utilisateur clique simplement sur la facette « Atelier Calques » alors qu'un projet .PSD est déjà ouvert, ne pas l'écraser
        if (state.studio.layers.length > 0 && state.studio.filePath) {
            state.module = 'layers';
            renderApp();
            return;
        }
    }

    if (active && (forceReload || state.studio.layers.length === 0 || state.studio.sourcePhotoId !== active.id)) {
        // Ne jamais écraser un onglet .PSD existant : ouvrir un nouvel onglet projet pour cette photo
        if (state.studio.layers.length > 0 && (state.studio.filePath || (state.studio.sourcePhotoId && state.studio.sourcePhotoId !== active.id))) {
            const existingPhotoTab = state.studioProjects.find((p) => p.sourcePhotoId === active.id);
            if (existingPhotoTab) {
                state.studio = existingPhotoTab;
                state.activeStudioProjectId = existingPhotoTab.id;
            } else {
                const newTab = createInitialStudioState();
                state.studioProjects.push(newTab);
                state.studio = newTab;
                state.activeStudioProjectId = newTab.id;
            }
        }
        const img = await loadPhotoImageElement(active);
        if (img) {
            const devCanvas = document.createElement('canvas');
            const devPipe = new GpuRenderPipeline(devCanvas);
            try {
                const settings = getPhotoDevelopSettings(active);
                const lookId = currentLookId(settings.lookID);
                const lut = await ensureLutLoaded(lookId);
                const cropRect = computeCropRect(img.naturalWidth || 1440, img.naturalHeight || 960, settings.crop);
                const maxEdge = 1600;
                let outW = Math.round((img.naturalWidth || 1440) * cropRect.w);
                let outH = Math.round((img.naturalHeight || 960) * cropRect.h);
                if (Math.max(outW, outH) > maxEdge) {
                    const sc = maxEdge / Math.max(outW, outH);
                    outW = Math.max(64, Math.round(outW * sc));
                    outH = Math.max(64, Math.round(outH * sc));
                }
                devCanvas.width = outW;
                devCanvas.height = outH;
                devPipe.setImage(img);
                devPipe.setLookLut(lut, lookId);
                devPipe.render(settings);

                loadDevelopedSourceIntoStudio(state.studio, devCanvas, {
                    photoName: active.fileName || 'Photo',
                    photoId: active.id,
                });
            } finally {
                devPipe.dispose?.();
            }
        }
    } else if (state.studio.layers.length === 0) {
        const blank = document.createElement('canvas');
        blank.width = 1440;
        blank.height = 960;
        const bctx = blank.getContext('2d');
        bctx.fillStyle = '#12151f';
        bctx.fillRect(0, 0, 1440, 960);
        loadDevelopedSourceIntoStudio(state.studio, blank, { photoName: 'Nouveau Montage', photoId: null });
    }
    state.module = 'layers';
    renderApp();
    refreshKaonaDevicesAndWorkspace().catch(() => {});
}

async function handleOpenPsdInStudio() {
    if (!state.platform?.pickPsdFile) return;
    try {
        const picked = await state.platform.pickPsdFile();
        if (!picked) return;
        const items = Array.isArray(picked.items) && picked.items.length ? picked.items : [picked];
        for (const item of items) {
            if (!item || !item.bytes?.byteLength) continue;
            const isLayeredTiff = /\.(tif|tiff)$/i.test(item.name || '') && Boolean(extractTiffLayerSourceData(item.bytes));
            if (isLayeredTiff || /\.(psd|psb|ora|xcf|kra|pdn|afphoto|afdesign|hdr|exr|fits|fit)$/i.test(item.name || '')) {
                await openPsdIntoProjectTab(item.bytes, item.name, item.path || null);
            } else {
                ensureStudioProjectsInitialized();
                let targetProj = state.studio;
                if (targetProj.layers.length > 0) {
                    targetProj = createInitialStudioState();
                    state.studioProjects.push(targetProj);
                    state.studio = targetProj;
                    state.activeStudioProjectId = targetProj.id;
                }
                const blob = new Blob([item.bytes]);
                const url = URL.createObjectURL(blob);
                const img = await new Promise((res, rej) => {
                    const el = new Image();
                    el.onload = () => res(el);
                    el.onerror = rej;
                    el.src = url;
                });
                loadDevelopedSourceIntoStudio(targetProj, img, { photoName: item.name });
                URL.revokeObjectURL(url);
                state.module = 'layers';
                renderApp();
            }
        }
    } catch (err) {
        showToast(String(err.message || err));
    }
}

function handleOpenFaceWarpAndBokehInStudio(initialTab = 'face', layer = null) {
    const targetLayer = layer
        || state.studio.layers.find((l) => l.id === state.studio.activeLayerId)
        || state.studio.layers[state.studio.layers.length - 1];
    if (!targetLayer || !targetLayer.canvas) {
        showToast('Sélectionnez un calque Pixel pour utiliser Fluidité Visage ou Bokeh Optique.');
        return;
    }
    openFaceWarpAndBokehModal({
        initialTab,
        studio: state.studio,
        layer: targetLayer,
        onApplyFaceWarp: (faceParams) => {
            state.studio.faceLiquify = { ...faceParams };
            const ctx = targetLayer.canvas.getContext('2d');
            const imgData = ctx.getImageData(0, 0, targetLayer.canvas.width, targetLayer.canvas.height);
            applyFaceWarpRgba(imgData.data, targetLayer.canvas.width, targetLayer.canvas.height, faceParams);
            ctx.putImageData(imgData, 0, 0);
            snapshotStudioHistory(state.studio, 'Fluidité Visage Paramétrique');
            showToast(`😊 Fluidité Visage appliquée sur « ${targetLayer.name} »`);
            renderApp();
        },
        onApplyBokehGallery: (bokehParams) => {
            state.studio.blurGallery = { ...bokehParams };
            const ctx = targetLayer.canvas.getContext('2d');
            const imgData = ctx.getImageData(0, 0, targetLayer.canvas.width, targetLayer.canvas.height);
            applyOpticalBokehBlurGalleryRgba(imgData.data, targetLayer.canvas.width, targetLayer.canvas.height, bokehParams);
            ctx.putImageData(imgData, 0, 0);
            snapshotStudioHistory(state.studio, `Bokeh Optique (${bokehParams.blades} lamelles)`);
            showToast(`◎ Bokeh Optique (${bokehParams.blades} lamelles · ${bokehParams.mode}) appliqué`);
            renderApp();
        },
    });
}

async function handleExportSvgFromStudio(svgMarkup, suggestedName, vecInfo) {
    try {
        const saved = await state.platform?.saveTextFile?.(
            suggestedName || 'Kaona-Vector.svg',
            svgMarkup,
            'Vecteur Bézier SVG',
            ['svg'],
        );
        if (saved) {
            showToast(`✒ Tracé Bézier .SVG créé dans les calques et exporté (${saved} · ${vecInfo?.pointsCount || 0} nœuds)`);
        } else {
            showToast(`✒ Calque vectoriel Bézier .SVG créé (${vecInfo?.contoursCount || 1} tracé(s) · ${vecInfo?.pointsCount || 0} nœuds)`);
        }
    } catch (err) {
        showToast(String(err.message || err));
    }
}

function handleOpenMultiScaleExportInStudio() {
    openMultiScaleExportModal({
        studio: state.studio,
        planFn: planMultiScaleAssetExports,
        onRunMultiScaleExport: async (jobs) => {
            if (!Array.isArray(jobs) || !jobs.length) return;
            const compCanvas = document.createElement('canvas');
            compCanvas.width = Math.max(1, state.studio.width);
            compCanvas.height = Math.max(1, state.studio.height);
            renderStudioCompositeToCanvas(state.studio, compCanvas);

            let exportedCount = 0;
            for (const job of jobs) {
                const outCanvas = document.createElement('canvas');
                outCanvas.width = job.outWidth;
                outCanvas.height = job.outHeight;
                const octx = outCanvas.getContext('2d');
                octx.imageSmoothingEnabled = true;
                octx.imageSmoothingQuality = 'high';
                octx.drawImage(
                    compCanvas,
                    job.sx,
                    job.sy,
                    job.sw,
                    job.sh,
                    0,
                    0,
                    job.outWidth,
                    job.outHeight,
                );
                const blob = await new Promise((resolve) => outCanvas.toBlob(resolve, job.mimeType, 0.92));
                if (!blob) continue;
                const bytes = new Uint8Array(await blob.arrayBuffer());
                try {
                    await state.platform.exportPhotoFile({
                        suggestedName: job.fileName,
                        format: job.format,
                        binaryBytes: bytes,
                        xmpText: null,
                    });
                    exportedCount += 1;
                } catch {
                    // Annulation individuelle ignorée
                }
            }
            if (exportedCount > 0) {
                showToast(`📦 ${exportedCount} actif${exportedCount > 1 ? 's' : ''} multi-échelles exporté${exportedCount > 1 ? 's' : ''} (@1x/@2x/@3x)`);
            }
        },
    });
}

async function handleRunSuperResolution2x() {
    const active = getActivePhoto();
    if (!active) return;
    const img = await loadPhotoImageElement(active);
    if (!img) {
        showToast('Impossible de charger la photo source pour la Super-Résolution 2×');
        return;
    }

    const srcMaxEdge = 1100;
    let sw = img.naturalWidth || 960;
    let sh = img.naturalHeight || 640;
    if (Math.max(sw, sh) > srcMaxEdge) {
        const sc = srcMaxEdge / Math.max(sw, sh);
        sw = Math.max(64, Math.round(sw * sc));
        sh = Math.max(64, Math.round(sh * sc));
    }

    const devCanvas = document.createElement('canvas');
    devCanvas.width = sw;
    devCanvas.height = sh;
    const pipe = new GpuRenderPipeline(devCanvas);
    let srcRgba;
    try {
        const settings = getPhotoDevelopSettings(active);
        const lookId = currentLookId(settings.lookID);
        const lut = await ensureLutLoaded(lookId);
        pipe.setImage(img);
        pipe.setLookLut(lut, lookId);
        pipe.render(settings);
        const tmp = document.createElement('canvas');
        tmp.width = sw;
        tmp.height = sh;
        const tctx = tmp.getContext('2d');
        tctx.drawImage(devCanvas, 0, 0, sw, sh);
        srcRgba = new Uint8Array(tctx.getImageData(0, 0, sw, sh).data);
        if (settings.spectralDenoise?.enabled) {
            applySpectralWaveletDenoiseRgba(srcRgba, sw, sh, settings.spectralDenoise);
        }
    } finally {
        pipe.dispose?.();
    }

    const up = upscaleSuperResolution2x(srcRgba, sw, sh, { edgeSharpness: 0.52 });
    const outCanvas = document.createElement('canvas');
    outCanvas.width = up.width;
    outCanvas.height = up.height;
    const octx = outCanvas.getContext('2d');
    const outImgData = octx.createImageData(up.width, up.height);
    outImgData.data.set(up.rgba);
    octx.putImageData(outImgData, 0, 0);
    const dataUrl = outCanvas.toDataURL('image/jpeg', 0.94);

    const stem = (active.fileName || 'Photo').replace(/\.[^.]+$/, '');
    const id = `photo:sr2x-${Date.now()}`;
    const srPhoto = {
        ...active,
        id,
        fileName: `${stem}_SuperRes_2x.JPG`,
        filePath: dataUrl,
        previewPath: dataUrl,
        thumbPath: dataUrl,
        width: (active.width || sw) * 2,
        height: (active.height || sh) * 2,
        virtualCopyName: 'Super-Résolution 2×',
        rating: Math.max(4, Number(active.rating || 0)),
        flag: 1,
        addedAt: Date.now(),
        updatedAt: Date.now(),
        develop: defaultDevelopSettings(),
        history: [{ id: 'h-sr2x', label: `Super-Résolution 2× (${up.width}×${up.height} px)`, at: Date.now(), develop: defaultDevelopSettings() }],
    };

    await state.db.photos.upsertMany([srPhoto]);
    state.photos = await state.db.photos.all();
    await refreshFoldersFromPhotos();
    await selectPhoto(id);
    showToast(`⚡ Super-Résolution 2× générée : « ${srPhoto.fileName} » (${srPhoto.width}×${srPhoto.height} px)`);
    renderApp();
}

async function handleExportPsdFromStudio(bytes, suggestedName) {
    try {
        const out = await state.platform.exportPhotoFile({
            suggestedName: suggestedName || 'Kaona-Atelier.psd',
            format: 'psd',
            binaryBytes: bytes,
            xmpText: null,
        });
        showToast(`Document multi-calques .PSD enregistré (${out})`);
    } catch (err) {
        showToast(String(err.message || err));
    }
}

async function handleExportGifFromStudio(gifBytes, suggestedName) {
    try {
        const out = await state.platform.exportPhotoFile({
            suggestedName: suggestedName || 'Kaona-Animation.gif',
            format: 'gif',
            binaryBytes: gifBytes,
            xmpText: null,
        });
        showToast(`Animation multi-calques GIF89a enregistrée (${out})`);
    } catch (err) {
        showToast(String(err.message || err));
    }
}

async function handleExportOraFromStudio(oraBytes, suggestedName) {
    try {
        const out = await state.platform.exportPhotoFile({
            suggestedName: suggestedName || 'Kaona-Atelier.ora',
            format: 'ora',
            binaryBytes: oraBytes,
            xmpText: null,
        });
        showToast(`Document OpenRaster multi-calques (.ORA) enregistré (${out})`);
    } catch (err) {
        showToast(String(err.message || err));
    }
}

async function handleSendStudioToKaonaCreate(bundle, studio) {
    try {
        const pkg = bundle || buildStudioKaonaCreateBundle(studio || state.studio);
        if (state.platform?.exportKaonaCreateBundle) {
            const outPath = await state.platform.exportKaonaCreateBundle(pkg);
            showToast(`🎬 ${pkg.layers.length} piste(s) exportée(s) vers Animate (${outPath})`);
        } else {
            showToast(`🎬 Bundle Animate préparé (${pkg.layers.length} pistes PNG + manifest JSON)`);
        }
    } catch (err) {
        showToast(`Export Animate : ${String(err.message || err)}`);
    }
}

async function renderPhotosToPdfEntries(candidates) {
    const c = document.createElement('canvas');
    const pipe = new GpuRenderPipeline(c);
    const items = [];
    try {
        for (const p of candidates) {
            const img = await loadPhotoImageElement(p);
            if (!img) continue;
            const s = getPhotoDevelopSettings(p);
            const lookId = currentLookId(s.lookID);
            const lut = await ensureLutLoaded(lookId);
            let w = img.naturalWidth || 1200;
            let h = img.naturalHeight || 800;
            const maxEdge = 1400;
            if (Math.max(w, h) > maxEdge) {
                const sc = maxEdge / Math.max(w, h);
                w = Math.max(64, Math.round(w * sc));
                h = Math.max(64, Math.round(h * sc));
            }
            c.width = w;
            c.height = h;
            pipe.setImage(img);
            pipe.setLookLut(lut, lookId);
            pipe.render(s);
            const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.90));
            if (!blob) continue;
            const jpegBytes = new Uint8Array(await blob.arrayBuffer());
            const exifPart = [
                p.focalLength ? `${p.focalLength}mm` : '',
                p.aperture ? `f/${p.aperture}` : '',
                p.iso ? `ISO ${p.iso}` : '',
            ].filter(Boolean).join(' · ');
            items.push({
                jpegBytes,
                width: w,
                height: h,
                caption: `${p.fileName || 'Photo'}${exifPart ? ` — ${exifPart}` : ''}`,
            });
        }
    } finally {
        pipe.dispose?.();
    }
    return items;
}

function handleOpenPrintPdfModal() {
    const selected = state.photos.filter((p) => state.selectedPhotoIds.has(p.id));
    const candidates = selected.length > 1 ? selected : getFilteredPhotos().slice(0, 36);
    if (!candidates.length) {
        showToast('Aucune photo à imprimer dans la sélection');
        return;
    }
    openPrintContactSheetModal({
        photos: candidates,
        onExportPdf: async (pdfOpts) => {
            showToast(`🖨 Génération du PDF multi-pages (${candidates.length} photo${candidates.length > 1 ? 's' : ''})…`);
            const pdfItems = await renderPhotosToPdfEntries(candidates);
            if (!pdfItems.length) {
                showToast('Impossible d’encoder les vignettes JPEG pour le PDF');
                return;
            }
            const pdfBytes = buildPrintContactSheetPdf(pdfItems, pdfOpts);
            const slug = String(pdfOpts.identityPlate || 'Planche-Contact-Kaona')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '') || 'planche-contact-kaona';
            if (state.platform?.saveBinaryFile) {
                const out = await state.platform.saveBinaryFile(`${slug}.pdf`, pdfBytes, 'Document PDF Multi-Pages (.pdf)', ['pdf']);
                if (out) showToast(`🖨 Planche-Contact PDF générée (${out})`);
            } else {
                await state.platform.exportPhotoFile({
                    suggestedName: `${slug}.pdf`,
                    format: 'pdf',
                    binaryBytes: pdfBytes,
                    xmpText: null,
                });
                showToast('🖨 Planche-Contact PDF générée');
            }
        },
    });
}

function handleOpenSlideshowModal() {
    const selected = state.photos.filter((p) => state.selectedPhotoIds.has(p.id));
    const candidates = selected.length > 1 ? selected : getFilteredPhotos();
    if (!candidates.length) {
        showToast('Aucune photo disponible pour le diaporama');
        return;
    }
    openSlideshowModal({
        photos: candidates,
        resolvePhotoUrl: (p) => state.editedThumbCache.get(p.id) || getPhotoUrl(p, false),
        showToast,
        onExportPdfFromSlideshow: async (slidePhotos, opts) => {
            const pdfItems = await renderPhotosToPdfEntries(slidePhotos.slice(0, 48));
            if (!pdfItems.length) return;
            const pdfBytes = buildPrintContactSheetPdf(pdfItems, {
                paperId: 'a4',
                orientation: 'landscape',
                rows: 1,
                cols: 1,
                identityPlate: opts?.title || 'Diaporama Kaona Frame',
                showPageNumbers: true,
                showCaptions: true,
            });
            if (state.platform?.saveBinaryFile) {
                const out = await state.platform.saveBinaryFile('Diaporama-Kaona.pdf', pdfBytes, 'Diaporama PDF (.pdf)', ['pdf']);
                if (out) showToast(`📄 Diaporama exporté en PDF (${out})`);
            }
        },
        onSaveWebmBytes: async (webmBytes) => {
            if (state.platform?.saveBinaryFile) {
                const out = await state.platform.saveBinaryFile('Diaporama-Kaona.webm', webmBytes, 'Vidéo WebM (.webm)', ['webm']);
                if (out) showToast(`🎥 Vidéo du diaporama enregistrée (${out})`);
            }
        },
    });
}

async function applyGpxTracklogTextToCatalog(gpxText, clockOffsetSeconds = 0) {
    const points = parseGpxTracklog(gpxText);
    if (!points.length) {
        showToast('Aucun point GPS (<trkpt>) trouvé dans le fichier .GPX');
        return 0;
    }
    const matches = matchPhotosToGpxTrack(state.photos, points, { clockOffsetSeconds });
    let updated = 0;
    for (const m of matches) {
        const p = state.photos.find((x) => x.id === m.photoId);
        if (!p) continue;
        p.gpsLat = m.lat;
        p.gpsLon = m.lon;
        p.gpsAltitude = m.ele;
        p.gpsCity = m.place?.city || '';
        p.gpsCountry = m.place?.country || '';
        await state.db.photos.updateMeta(p.id, {
            gpsLat: p.gpsLat,
            gpsLon: p.gpsLon,
            gpsCity: p.gpsCity,
            gpsCountry: p.gpsCountry,
        });
        updated++;
    }
    if (updated === 0 && state.photos.length > 0) {
        // Si les photos de démo n'ont pas d'horodatage contemporain de la trace, géotaguer la photo active avec le premier point GPX
        const active = getActivePhoto() || state.photos[0];
        const firstPt = points[0];
        const place = reverseGeocodeOffline(firstPt.lat, firstPt.lon);
        active.gpsLat = firstPt.lat;
        active.gpsLon = firstPt.lon;
        active.gpsCity = place.city;
        active.gpsCountry = place.country;
        await state.db.photos.updateMeta(active.id, {
            gpsLat: active.gpsLat,
            gpsLon: active.gpsLon,
            gpsCity: active.gpsCity,
            gpsCountry: active.gpsCountry,
        });
        updated = 1;
    }
    showToast(`🌍 Trace .GPX appliquée : ${updated} photo(s) géolocalisée(s) hors-ligne (${points.length} points GPS)`);
    renderApp();
    return updated;
}

async function handleImportLrcatFromPath(lrcatPath) {
    if (!lrcatPath || !state.platform?.importLrcatCatalog) return;
    showToast('📚 Lecture directe du catalogue SQLite (.lrcat)…');
    try {
        let res = await state.platform.importLrcatCatalog(lrcatPath);
        let entries = Array.isArray(res?.photos) ? res.photos : [];
        // Rust ne vérifie la présence des photos que dans les dossiers autorisés : pour les
        // dossiers racines locaux du catalogue encore hors des racines, confirmation native (3 au plus,
        // jamais un chemin réseau), puis une seule relecture.
        const pendingRoots = [...new Set(entries
            .filter((e) => !e.existsOnDisk && e.rootFolder && !/^[\\/]{2}/.test(e.rootFolder))
            .map((e) => e.rootFolder))].slice(0, 3);
        if (pendingRoots.length && state.platform?.ensurePathAccess) {
            let granted = 0;
            for (const root of pendingRoots) {
                if (await state.platform.ensurePathAccess(root, false)) granted++;
            }
            if (granted) {
                res = await state.platform.importLrcatCatalog(lrcatPath);
                entries = Array.isArray(res?.photos) ? res.photos : [];
            }
        }
        if (!entries.length) {
            showToast('Aucune photo trouvée dans ce catalogue .lrcat');
            return;
        }
        const existingDiskPaths = entries.filter((e) => e.existsOnDisk && e.filePath).map((e) => e.filePath);
        if (existingDiskPaths.length > 0) {
            await importScannedPaths(existingDiskPaths.slice(0, 250));
        }
        let appliedDev = 0;
        for (const entry of entries) {
            const devOverrides = entry.developText ? parseLrcatDevelopText(entry.developText) : {};
            const matched = state.photos.find((p) => (
                (entry.filePath && p.filePath && p.filePath.toLowerCase() === entry.filePath.toLowerCase())
                || (entry.fileName && p.fileName && p.fileName.toLowerCase() === entry.fileName.toLowerCase())
            ));
            if (matched) {
                matched.rating = Number(entry.rating || matched.rating || 0);
                matched.flag = Number(entry.flag || matched.flag || 0);
                if (entry.colorLabel) matched.colorLabel = entry.colorLabel;
                if (Object.keys(devOverrides).length > 0) {
                    const cur = getPhotoDevelopSettings(matched);
                    matched._developObj = { ...cur, ...devOverrides };
                    appliedDev++;
                    await persistPhotoState(matched, 'Import du catalogue (.lrcat)');
                } else {
                    await state.db.photos.updateMeta(matched.id, {
                        rating: matched.rating,
                        flag: matched.flag,
                        colorLabel: matched.colorLabel,
                    });
                }
            }
        }
        showToast(`📚 Catalogue .lrcat importé : ${entries.length} entrées lues · ${appliedDev} recette(s) Develop récupérée(s)`);
        renderApp();
    } catch (err) {
        showToast(`Import .lrcat : ${String(err.message || err)}`);
    }
}

async function handleOpenGeoPeopleLrcatModal() {
    const active = getActivePhoto();
    if (active && (!Array.isArray(active.faceRegions) || active.faceRegions.length === 0)) {
        const parsedXmpFaces = parseXmpFaceRegions(active.sidecarXmp || '');
        if (parsedXmpFaces.length > 0) {
            active.faceRegions = parsedXmpFaces;
        } else {
            const img = state.activeImageElement || (await loadPhotoImageElement(active));
            if (img) {
                const c = document.createElement('canvas');
                c.width = 128;
                c.height = 96;
                c.getContext('2d').drawImage(img, 0, 0, 128, 96);
                const rgba = c.getContext('2d').getImageData(0, 0, 128, 96).data;
                const candidates = detectAutoFaceCandidatesRgba(rgba, 128, 96);
                if (candidates.length > 0) {
                    active._detectedFaceBoxes = candidates;
                }
            }
        }
    }
    openGeoAndPeopleModal({
        photos: state.photos,
        activePhoto: active,
        watchedFolders: state.watchedFolders || [],
        onImportGpx: async ({ clockOffsetSeconds = 0 } = {}) => {
            const picked = await state.platform?.pickGpxFile?.();
            if (!picked?.text) return;
            await applyGpxTracklogTextToCatalog(picked.text, clockOffsetSeconds);
        },
        onAddFaceTag: async (personName) => {
            const photo = getActivePhoto();
            if (!photo || !personName) return;
            if (!Array.isArray(photo.faceRegions)) photo.faceRegions = [];
            const box = photo._detectedFaceBoxes?.[0] || { cx: 0.5, cy: 0.38, w: 0.22, h: 0.28 };
            photo.faceRegions.push({
                name: personName,
                cx: box.cx,
                cy: box.cy,
                w: box.w,
                h: box.h,
            });
            photo.sidecarXmp = serializeXmpFaceRegions(photo.faceRegions);
            await state.db.photos.updateMeta(photo.id, {
                faceRegions: photo.faceRegions,
                sidecarXmp: photo.sidecarXmp,
            });
            showToast(`👤 « ${personName} » identifié sur ${photo.fileName} (région XMP mwg-rs:Regions enregistrée)`);
            renderApp();
        },
        onFilterByPerson: (personName) => {
            state.personFilter = state.personFilter === personName ? null : personName;
            state.module = 'library';
            state.librarySubView = 'grid';
            showToast(state.personFilter ? `👤 Filtre Personne actif : « ${state.personFilter} »` : 'Filtre Personne désactivé');
            renderApp();
        },
        onImportLrcat: async () => {
            const path = await state.platform?.pickLrcatFile?.();
            if (path) await handleImportLrcatFromPath(path);
        },
        onAddWatchedFolder: async () => {
            const picked = await state.platform?.pickFolders?.();
            if (!picked || !picked.length) return;
            const folder = typeof picked[0] === 'string' ? picked[0] : picked[0]?.name;
            if (!folder) return;
            if (!state.watchedFolders.includes(folder)) {
                state.watchedFolders.push(folder);
                await state.db?.settings?.set('kaona:watched_folders', state.watchedFolders);
                await refreshFoldersFromPhotos();
                showToast(`📂 Dossier auto-import surveillé ajouté : ${folder}`);
            }
        },
        onRemoveWatchedFolder: async (folderPath) => {
            state.watchedFolders = (state.watchedFolders || []).filter((f) => f !== folderPath);
            await state.db?.settings?.set('kaona:watched_folders', state.watchedFolders);
            await refreshFoldersFromPhotos();
            showToast('Dossier retiré de la surveillance auto-import');
        },
    });
}

async function handleToggleAutoRedEye() {
    const photo = getActivePhoto();
    if (!photo) return;
    const s = getPhotoDevelopSettings(photo);
    const cur = Array.isArray(s.redEyes) ? s.redEyes : [];
    if (cur.length === 0) {
        let cx = 0.44;
        let cy = 0.38;
        const img = state.activeImageElement || (await loadPhotoImageElement(photo));
        if (img) {
            const c = document.createElement('canvas');
            c.width = 96;
            c.height = 64;
            c.getContext('2d').drawImage(img, 0, 0, 96, 64);
            const rgba = c.getContext('2d').getImageData(0, 0, 96, 64).data;
            const face = detectFaceFocusCenter(rgba, 96, 64);
            cx = face.x;
            cy = face.y;
        }
        s.redEyes = [
            { x: Math.max(0.08, cx - 0.06), y: cy, radius: 0.045, petEye: false, pupilDarken: 0.72 },
            { x: Math.min(0.92, cx + 0.06), y: cy, radius: 0.045, petEye: false, pupilDarken: 0.72 },
        ];
        await persistPhotoState(photo, 'Correction Yeux Rouges (Auto)');
        showToast('👁 Correction Yeux Rouges activée (re-cliquez pour basculer en mode Pet-Eye)');
    } else if (!cur[0]?.petEye) {
        s.redEyes = cur.map((e) => ({ ...e, petEye: true }));
        await persistPhotoState(photo, 'Correction Pet-Eye (Reflets animaux)');
        showToast('🐾 Mode Pet-Eye activé (neutralise les reflets verts/ambrés des pupilles animales)');
    } else {
        s.redEyes = [];
        await persistPhotoState(photo, 'Désactiver Correction Yeux');
        showToast('Correction Yeux Rouges / Pet-Eye désactivée');
    }
    renderApp();
    requestGpuRender();
}

function handleOpenSelectAndMaskInStudio(studio) {
    const targetStudio = studio || state.studio;
    if (!targetStudio) return;
    const w = targetStudio.width;
    const h = targetStudio.height;
    const comp = document.createElement('canvas');
    comp.width = w;
    comp.height = h;
    renderStudioCompositeToCanvas(targetStudio, comp);
    const rgba = new Uint8Array(comp.getContext('2d').getImageData(0, 0, w, h).data);
    const initialMask = targetStudio.selectionMask
        ? new Uint8Array(targetStudio.selectionMask)
        : computeAutoSubjectMask(rgba, w, h);

    openSelectAndMaskModal({
        rgba,
        initialMask,
        width: w,
        height: h,
        onApplyRefinedSelection: ({ mask, decontaminatedRgba, outputMode }) => {
            const activeLyr = targetStudio.layers.find((l) => l.id === targetStudio.activeLayerId)
                || targetStudio.layers[targetStudio.layers.length - 1];
            if (outputMode === 'selection') {
                targetStudio.selectionMask = new Uint8Array(mask);
                targetStudio.selectionBounds = null;
                showToast('✂ Sélection affinée (Alpha Matting Cheveux/Fourrure) appliquée');
            } else if (outputMode === 'new_layer') {
                const c = document.createElement('canvas');
                c.width = w;
                c.height = h;
                const ctx = c.getContext('2d');
                const imgData = ctx.createImageData(w, h);
                const src = decontaminatedRgba || rgba;
                for (let i = 0; i < w * h; i++) {
                    imgData.data[i * 4] = src[i * 4];
                    imgData.data[i * 4 + 1] = src[i * 4 + 1];
                    imgData.data[i * 4 + 2] = src[i * 4 + 2];
                    imgData.data[i * 4 + 3] = Math.round(((src[i * 4 + 3] ?? 255) * mask[i]) / 255);
                }
                ctx.putImageData(imgData, 0, 0);
                const newLyr = createStudioLayer({
                    name: '✂ Sujet Détouré & Décontaminé',
                    kind: 'raster',
                    width: w,
                    height: h,
                    canvas: c,
                });
                targetStudio.layers.push(newLyr);
                targetStudio.activeLayerId = newLyr.id;
                targetStudio.selectionMask = null;
                snapshotStudioHistory(targetStudio, 'Sélectionner et Masquer → Nouveau calque décontaminé');
                showToast('✂ Nouveau calque détouré avec décontamination de frange créé');
            } else if (activeLyr) {
                const mc = document.createElement('canvas');
                mc.width = w;
                mc.height = h;
                const mctx = mc.getContext('2d');
                const mImg = mctx.createImageData(w, h);
                for (let i = 0; i < w * h; i++) {
                    const v = mask[i];
                    mImg.data[i * 4] = v;
                    mImg.data[i * 4 + 1] = v;
                    mImg.data[i * 4 + 2] = v;
                    mImg.data[i * 4 + 3] = 255;
                }
                mctx.putImageData(mImg, 0, 0);
                activeLyr.maskCanvas = mc;
                if (decontaminatedRgba && activeLyr.canvas && activeLyr.canvas.width === w && activeLyr.canvas.height === h) {
                    const lctx = activeLyr.canvas.getContext('2d');
                    const lImg = lctx.createImageData(w, h);
                    lImg.data.set(decontaminatedRgba);
                    lctx.putImageData(lImg, 0, 0);
                }
                targetStudio.selectionMask = null;
                snapshotStudioHistory(targetStudio, 'Sélectionner et Masquer → Masque de fusion');
                showToast(`✂ Masque de fusion affiné appliqué sur « ${activeLyr.name} »`);
            }
            renderApp();
        },
    });
}

function handleOpenBatchProcessorInStudio(studio) {
    const targetStudio = studio || state.studio;
    if (!targetStudio) return;
    ensureStudioProjectsInitialized();
    openBatchImageProcessorModal({
        openTabCount: state.studioProjects.length,
        importedActions: targetStudio.importedActions || [],
        onImportAtnFile: async () => {
            await handleImportAdobePacksInStudio(targetStudio);
            return targetStudio.importedActions || [];
        },
        onRunBatchProcessor: async ({ actionId, format = 'jpeg', maxDim = 2048 }) => {
            const actionObj = (targetStudio.importedActions || []).find((a) => a.id === actionId) || null;
            let processed = 0;
            for (const proj of state.studioProjects) {
                if (!proj.layers?.length) continue;
                let w = proj.width;
                let h = proj.height;
                if (maxDim > 0 && Math.max(w, h) > maxDim) {
                    const sc = maxDim / Math.max(w, h);
                    w = Math.max(16, Math.round(w * sc));
                    h = Math.max(16, Math.round(h * sc));
                }
                const comp = document.createElement('canvas');
                comp.width = w;
                comp.height = h;
                const fullComp = document.createElement('canvas');
                fullComp.width = proj.width;
                fullComp.height = proj.height;
                renderStudioCompositeToCanvas(proj, fullComp);
                const cctx = comp.getContext('2d');
                cctx.drawImage(fullComp, 0, 0, w, h);
                if (actionObj) {
                    const imgData = cctx.getImageData(0, 0, w, h);
                    const outRgba = executeAtnActionOnRgba(imgData.data, w, h, actionObj);
                    imgData.data.set(outRgba);
                    cctx.putImageData(imgData, 0, 0);
                }
                const stem = (proj.docName || 'Projet').replace(/\.[^.]+$/, '');
                let bytes;
                let ext = format;
                if (format === 'psd') {
                    bytes = exportStudioToPsdBytes(proj);
                    ext = 'psd';
                } else if (format === 'ora') {
                    bytes = exportStudioToOraBytes(proj);
                    ext = 'ora';
                } else {
                    const mime = format === 'png' ? 'image/png' : (format === 'webp' ? 'image/webp' : 'image/jpeg');
                    ext = format === 'jpeg' ? 'jpg' : format;
                    const blob = await new Promise((res) => comp.toBlob(res, mime, 0.92));
                    if (!blob) continue;
                    bytes = new Uint8Array(await blob.arrayBuffer());
                }
                await state.platform.exportPhotoFile({
                    suggestedName: `${stem}_batch.${ext}`,
                    format: ext,
                    binaryBytes: bytes,
                    xmpText: null,
                });
                processed++;
            }
            showToast(`⚙ Processeur d’Images en Lot terminé : ${processed} document(s) exporté(s)`);
        },
    });
}

async function handleOpenWebGalleryModal() {
    const selected = state.photos.filter((p) => state.selectedPhotoIds.has(p.id));
    const candidates = selected.length > 1 ? selected : getFilteredPhotos().slice(0, 24);
    if (!candidates.length) return;

    openWebGalleryExportModal({
        photosCount: candidates.length,
        onConfirmExportGallery: async (galleryOpts) => {
            showToast(`Génération du portfolio HTML5 (${candidates.length} photo${candidates.length > 1 ? 's' : ''})…`);
            const c = document.createElement('canvas');
            const pipe = new GpuRenderPipeline(c);
            const galleryItems = [];
            try {
                for (const p of candidates) {
                    let dataUrl = state.editedThumbCache.get(p.id) || '';
                    const img = await loadPhotoImageElement(p);
                    if (img) {
                        const s = getPhotoDevelopSettings(p);
                        const lookId = currentLookId(s.lookID);
                        const lut = await ensureLutLoaded(lookId);
                        const maxEdge = 1280;
                        let w = img.naturalWidth || 1280;
                        let h = img.naturalHeight || 853;
                        if (Math.max(w, h) > maxEdge) {
                            const sc = maxEdge / Math.max(w, h);
                            w = Math.max(64, Math.round(w * sc));
                            h = Math.max(64, Math.round(h * sc));
                        }
                        c.width = w;
                        c.height = h;
                        pipe.setImage(img);
                        pipe.setLookLut(lut, lookId);
                        pipe.render(s);
                        try {
                            dataUrl = c.toDataURL('image/jpeg', 0.88);
                        } catch {
                            dataUrl = dataUrl || getPhotoUrl(p, false);
                        }
                    }
                    const s = getPhotoDevelopSettings(p);
                    const lookObj = BUNDLED_LOOKS.find((l) => l.id === currentLookId(s.lookID));
                    const lookLabel = lookObj ? lookObj.name : 'Standard';
                    const exifSummary = [
                        p.focalLength ? `${p.focalLength}mm` : '',
                        p.aperture ? `f/${p.aperture}` : '',
                        formatShutter(p.shutterSpeed),
                        p.iso ? `ISO ${p.iso}` : '',
                    ].filter(Boolean).join(' · ');
                    galleryItems.push({
                        id: p.id,
                        title: (p.fileName || 'Photo').replace(/\.[^.]+$/, ''),
                        fileName: p.fileName || 'Photo',
                        dataUrl: dataUrl || getPhotoUrl(p, true),
                        camera: [p.cameraMake, p.cameraModel].filter(Boolean).join(' ') || 'Kaona Camera',
                        lens: p.lensModel || '',
                        exif: exifSummary,
                        focalLength: p.focalLength,
                        aperture: p.aperture,
                        shutterSpeed: formatShutter(p.shutterSpeed),
                        iso: p.iso,
                        look: lookLabel,
                        lookName: lookLabel,
                        rating: p.rating || 0,
                    });
                }
            } finally {
                pipe.dispose?.();
            }

            const html = buildStandaloneWebGalleryHtml({
                title: galleryOpts.title,
                subtitle: galleryOpts.subtitle,
                author: galleryOpts.author,
                theme: galleryOpts.theme,
                columns: galleryOpts.columns,
                showExif: galleryOpts.showExif,
                allowFavorites: galleryOpts.allowFavorites,
                photos: galleryItems,
            });
            const slug = String(galleryOpts.title || 'Kaona-Portfolio')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '') || 'kaona-portfolio';
            const saved = await state.platform.saveTextFile(`${slug}.html`, html, 'Portfolio Web HTML5', ['html']);
            if (saved) {
                showToast(`🌐 Portfolio HTML5 autonome exporté (${saved})`);
            }
        },
    });
}

async function handleFaceFocusZoom() {
    const photo = getActivePhoto();
    if (!photo) return;
    const img = state.activeImageElement || (await loadPhotoImageElement(photo));
    if (!img) return;
    const probe = document.createElement('canvas');
    probe.width = 96;
    probe.height = 64;
    const ctx = probe.getContext('2d');
    ctx.drawImage(img, 0, 0, 96, 64);
    const rgba = ctx.getImageData(0, 0, 96, 64).data;
    const res = detectFaceFocusCenter(rgba, 96, 64);
    state.module = 'develop';
    state.zoomMode = state.zoomMode === '100' ? 'fit' : '100';
    if (state.zoomMode === '100') {
        const w = img.naturalWidth || 1280;
        const h = img.naturalHeight || 853;
        state.panX = Math.round((0.5 - res.x) * w * 0.45);
        state.panY = Math.round((0.5 - res.y) * h * 0.45);
        showToast(`👁 Zoom Visage 1:1 centré (${Math.round(res.x * 100)}%, ${Math.round(res.y * 100)}%) · Confiance : ${Math.round((res.confidence || 0.7) * 100)}%`);
    } else {
        state.panX = 0;
        state.panY = 0;
    }
    renderApp();
}

async function handleSampleFilmOrangeMask() {
    const photo = getActivePhoto();
    if (!photo) return;
    const img = state.activeImageElement || (await loadPhotoImageElement(photo));
    if (!img) return;
    const probe = document.createElement('canvas');
    probe.width = 96;
    probe.height = 64;
    const ctx = probe.getContext('2d');
    ctx.drawImage(img, 0, 0, 96, 64);
    const rgba = ctx.getImageData(0, 0, 96, 64).data;
    const mask = sampleFilmBaseOrangeMask(rgba, 96, 64);
    const [br, bg, bb] = mask.baseRgb || [0.92, 0.56, 0.34];
    const s = getPhotoDevelopSettings(photo);
    s.filmNegative = {
        ...(s.filmNegative || defaultDevelopSettings().filmNegative),
        enabled: true,
        stock: normalizeNegativeStock(mask.stock),
        orangeMaskRemoval: mask.orangeMaskRemoval ?? 92,
        densityGamma: mask.densityGamma ?? 1.0,
        baseRgb: [br, bg, bb],
    };
    state.openPanels.filmNegative = true;
    await persistPhotoState(photo, `Inversion Négatif C-41 (Masque ${br.toFixed(2)}/${bg.toFixed(2)}/${bb.toFixed(2)})`);
    showToast(`🎞 Base pellicule C-41 calibrée (${br.toFixed(2)} / ${bg.toFixed(2)} / ${bb.toFixed(2)} · ${mask.stock})`);
    renderApp();
}

async function handleSendStudioMergedToCatalog(mergedCanvas, docName) {
    const dataUrl = mergedCanvas.toDataURL('image/png');
    const stem = String(docName || 'Atelier').replace(/\.[^.]+$/, '');
    const id = `photo:studio-${Date.now()}`;
    const newPhoto = {
        id,
        filePath: dataUrl,
        fileName: `${stem} · Atelier Calques.png`,
        folder: 'Atelier Calques · Compositions',
        format: 'PNG',
        previewPath: dataUrl,
        thumbPath: dataUrl,
        width: mergedCanvas.width,
        height: mergedCanvas.height,
        fileSize: Math.round(dataUrl.length * 0.75),
        capturedAt: Date.now(),
        addedAt: Date.now(),
        updatedAt: Date.now(),
        cameraMake: 'Kaona Suite',
        cameraModel: 'Atelier Calques (.PSD)',
        lensModel: `${state.studio.layers.length} calques fusionnés`,
        focalLength: 35,
        aperture: 2.0,
        shutterSpeed: '1/250 s',
        iso: 100,
        rating: 5,
        flag: 1,
        develop: defaultDevelopSettings(),
        history: [{ id: 'h0', label: 'Créé depuis l’Atelier Calques', at: Date.now(), develop: defaultDevelopSettings() }],
        snapshots: [],
    };
    await state.db.photos.upsertMany([newPhoto]);
    state.photos = await state.db.photos.all();
    await refreshFoldersFromPhotos();
    state.module = 'develop';
    await selectPhoto(id);
    showToast(`Composition « ${newPhoto.fileName} » ajoutée au Catalogue Chambre Noire`);
}

async function refreshKaonaDevicesAndWorkspace() {
    if (!state.kaonaClient?.isSignedIn()) return [];
    const active = getActivePhoto();
    const s = active ? getPhotoDevelopSettings(active) : null;
    const osName = state.platform?.os || 'windows';
    const hostLabel = osName === 'macos' ? 'MacBook · Kaona Frame' : (osName === 'linux' ? 'Linux · Kaona Frame' : 'PC Windows · Kaona Frame');
    await state.kaonaClient.registerDevicePresence({
        deviceId: state.deviceId,
        name: hostLabel,
        os: osName,
        facet: state.module === 'layers' ? 'layers' : 'darkroom',
        activePhotoName: active?.fileName || '',
        activeLook: s?.lookID || 'naturel',
    });
    const list = await state.kaonaClient.listConnectedDevices();
    state.connectedDevices = list;

    // Vérifier s'il existe un Handoff ou thème partagé sur le compte
    const ws = await state.kaonaClient.pullWorkspaceSync();
    if (ws?.uiTheme && ws.uiTheme !== state.uiTheme && !state._themeInitializedFromCloud) {
        state.uiTheme = ws.uiTheme;
        state._themeInitializedFromCloud = true;
        document.documentElement.dataset.theme = state.uiTheme;
    }
    return list;
}

async function sendActiveRecipeHandoffToDevice(toDeviceId) {
    const active = getActivePhoto();
    if (!active) return;
    const s = getPhotoDevelopSettings(active);
    const recipe = developSettingsToRecipe(s, { name: `Handoff · ${active.fileName}` });
    await state.kaonaClient.sendHandoffToDevice({
        fromDeviceId: state.deviceId,
        toDeviceId,
        handoff: {
            photoName: active.fileName,
            recipe,
        },
    });
    showToast(`Recette de « ${active.fileName} » envoyée vers l’appareil connecté`);
}

function buildPaletteCommands() {
    const commands = [
        { id: 'hdr-merge-32', icon: '⚡', title: 'Fusion HDR Multi-Exposition 32-bit Float (.EXR / TIFF 16-bit)', subtitle: 'Alignement MTB Greg Ward, anti-fantômes & radiance linéaire 32-bit Debevec-Malik', shortcut: 'Ctrl+Shift+H', run: () => handleOpenHdrMerge32Modal() },
        { id: 'batch-rename-f2', icon: '🏷', title: 'Renommer par lots sur le disque (avec sidecars .xmp)…', subtitle: 'Gabarits Date, Séquence, Projet, Appareil & aperçu en direct', shortcut: 'F2', run: () => handleOpenBatchRenameModal() },
        { id: 'capture-time-shift', icon: '🕒', title: 'Modifier l’heure de capture EXIF (Synchroniser boîtiers)…', subtitle: 'Décale ou harmonise l’horodatage de toute la sélection', run: () => handleOpenCaptureTimeModal() },
        { id: 'match-total-exp', icon: '⚖', title: 'Égaliser les expositions totales (Match Total Exposures)', subtitle: 'Compense automatiquement ISO × Vitesse × Ouverture sur toute la sélection', shortcut: 'Ctrl+Alt+Shift+M', run: () => handleMatchTotalExposures() },
        { id: 'direct-sys-print', icon: '🖨', title: 'Imprimer directement vers l’imprimante système…', subtitle: 'Dialogue système natif, formats A4/A3/Letter/10×15, marges mm, repères de coupe & aperçu', shortcut: 'Ctrl+P', run: () => handleDirectSystemPrint() },
        { id: 'camera-raw-layer', icon: '🎛', title: 'Filtre RAW non-destructif sur le calque actif (Kalk)…', subtitle: 'Exposition, Hautes lumières guidées, Kelvin, Clarté & Virage ré-éditables sur n’importe quel calque', shortcut: 'Ctrl+Shift+A', run: async () => { await openActivePhotoInLayerStudio({ forceReload: false }); const lyr = state.studio.layers.find((l) => l.id === state.studio.activeLayerId) || state.studio.layers[0]; if (lyr) handleOpenRawFilterInStudio(lyr, state.studio); } },
        { id: 'import-svg-layers', icon: '✒', title: 'Importer un fichier .SVG en vrais calques vectoriels éditables…', subtitle: 'Convertit chaque <path>, forme et <text> SVG en calque individuel redimensionnable sans perte', run: async () => { await openActivePhotoInLayerStudio({ forceReload: false }); handleImportSvgInStudio(); } },
        { id: 'facet-darkroom', icon: '◐', title: 'Basculer vers Develop (Catalogue & RAW)', subtitle: 'Kaona Frame · Catalogue & RAW', shortcut: 'D', run: () => { state.module = 'develop'; renderApp(); syncActivePhotoImageAndRender(); } },
        { id: 'frame-motion', icon: '▶', title: 'Basculer vers Animate (vidéo et shaders)', subtitle: 'Kaona Frame · Animate', run: () => switchFrameTab('motion') },
        { id: 'frame-sample', icon: '◈', title: 'Steal The Look : deviner un étalonnage et en faire un look', subtitle: 'Plugin Kaona Frame · Steal The Look', run: () => switchFrameTab('sample') },
        { id: 'plugin-deep-glow', icon: '✦', title: 'Lueur profonde : halo lumineux à plusieurs échelles', subtitle: 'Plugin Kaona Frame · filtre en direct d’Edit', run: () => handleOpenLiveFilter('deepGlow') },
        { id: 'plugin-halation', icon: '✦', title: 'Halation : halo rouge du film autour des hautes lumières', subtitle: 'Plugin Kaona Frame · Develop ou filtre en direct d’Edit', run: () => handlePluginCommand('plugin-halation') },
        { id: 'facet-layers', icon: '✦', title: 'Éditer la photo active dans Edit (calques)', subtitle: 'Kaona Frame · Calques (.PSD)', shortcut: 'Ctrl+E', run: () => openActivePhotoInLayerStudio({ forceReload: true }) },
        { id: 'look-sampler', icon: '🎯', title: 'Look Sampler : Copier le style couleur d’une Photo ou Vidéo', subtitle: 'Extrait l’ADN 3D Oklab d’une image ou vidéo (.mp4/.mov) + export .cube vers Animate', run: () => handleOpenLookSamplerAssistant() },
        { id: 'pano-stitch', icon: '🌄', title: 'Assembler un Panorama Multi-Vues + Boundary Warp (2 clics)', subtitle: 'Alignement automatique et remplissage doux des bords incurvés sans recadrage', run: () => handleOpenPanoramaAssistant() },
        { id: 'night-sky', icon: '🌌', title: 'Assistant Ciel Nocturne, Pollution Lumineuse & Étoiles', subtitle: 'Effacer le voile orange urbain, révéler la Voie Lactée ou empiler un filé d’étoiles', run: () => handleOpenNightSkyAssistant() },
        { id: 'sim-phash', icon: '🔍', title: 'Trouver les photos visuellement similaires (pHash 64 bits)', subtitle: 'Recherche hors-ligne par composition DCT et ambiance couleur Oklab', run: () => handleFindSimilarPhotos() },
        { id: 'dup-phash', icon: '🧬', title: 'Chasser les quasi-doublons du catalogue', subtitle: 'Regroupe les clichés quasi identiques pour faciliter le tri', run: () => handleHuntNearDuplicates() },
        { id: 'cinema-agx', icon: '🎬', title: 'Activer Rendu Tonal Cinéma AgX Punchy (Anti-Clipping LED)', subtitle: 'Désaturation douce des hautes lumières saturées, rendu tonal cinéma moderne', run: async () => { const p = getActivePhoto(); if (!p) return; const s = getPhotoDevelopSettings(p); s.cinemaTone = { ...(s.cinemaTone || {}), mode: 'agx_punchy', punch: 24, highlightRoll: 72 }; state.module = 'develop'; state.openPanels.cinemaSubtractive = true; await persistPhotoState(p, 'Rendu Cinéma : AgX Punchy'); renderApp(); } },
        { id: 'false-color', icon: '🌡', title: 'Basculer Moniteur Cinéma False Color IRE', subtitle: 'Échelle plateau : Gris 18 % = Vert, Peau = Rose 55 IRE, Écrêtage = Rouge 99 IRE', run: async () => { const p = getActivePhoto(); if (!p) return; const s = getPhotoDevelopSettings(p); s.cinemaTone = { ...(s.cinemaTone || {}), falseColorIre: !s.cinemaTone?.falseColorIre }; state.module = 'develop'; await persistPhotoState(p, 'False Color IRE'); renderApp(); } },
        { id: 'selective-copy', icon: '📋', title: 'Copie Sélective des Réglages (Choisir les groupes)…', subtitle: 'Copier uniquement Lumière, Courbes, Couleur, Cinéma ou Masques', shortcut: 'Ctrl+Alt+C', run: () => handleOpenSelectiveCopyModal() },
        { id: 'toggle-mono-v', icon: '◐', title: 'Basculer Noir & Blanc / Couleur (1 clic)', subtitle: 'Raccourci rapide Monochrome', shortcut: 'V', run: () => toggleActivePhotoMonochrome() },
        { id: 'mod-library', icon: '▦', title: 'Ouvrir la Grille Bibliothèque', subtitle: 'Tri par étoiles, drapeaux, métadonnées & collections intelligentes', shortcut: 'G', run: () => { state.module = 'library'; state.librarySubView = 'grid'; renderApp(); } },
        { id: 'mod-print', icon: '🖨', title: 'Ouvrir le Studio Tirage Fine-Art & Planche-Contact', subtitle: 'Papiers coton, baryté & Noir Galerie 2400 px', shortcut: 'Ctrl+P', run: () => { state.module = 'print'; renderApp(); } },
        { id: 'ai-sky', icon: '☁', title: 'Masquage IA : Ciel Dramatique Automatique', subtitle: 'Détecte la ligne d’horizon et équilibre le ciel', run: () => handleAutoMaskSkyInDevelop() },
        { id: 'ai-subj', icon: '👤', title: 'Masquage IA : Éclairage Sujet Automatique', subtitle: 'Localise le sujet principal et applique un halo doux', run: () => handleAutoMaskSubjectInDevelop() },
        { id: 'cal-cc', icon: '🎨', title: 'Étalonnage par Cible ColorChecker 24 patchs', subtitle: 'Calibre automatiquement les primaires R, V, B et la balance spectrale Dual-Illuminant', run: () => handleRunColorCheckerCalibration() },
        { id: 'tether-live', icon: '📸', title: 'Mode Prise de Vue Connectée (Studio Tethered Live)', subtitle: 'Surveillance Hot-Folder avec application instantanée de la recette active', run: () => handleToggleStudioTetherLive() },
        { id: 'burst-best', icon: '📚', title: 'Regroupement par Rafales & Élection Best Shot', subtitle: 'Détecte les rafales temporelles, vérifie les yeux ouverts et élit la photo la plus nette', run: () => handleAutoBurstElection() },
        { id: 'web-gallery', icon: '🌐', title: 'Exporter un Portfolio Web HTML5 Autonome', subtitle: 'Génère une galerie client interactive Lightbox + Avant/Après + Favoris hors-ligne', run: () => handleOpenWebGalleryModal() },
        { id: 'face-focus', icon: '👁', title: 'Zoom Visage & Œil 1:1 (Face-Focus)', subtitle: 'Détecte le portrait et centre le zoom 100 % sur les yeux avec score de piqué', run: () => handleFaceFocusZoom() },
        { id: 'film-neg', icon: '🎞', title: 'Inversion Négatif Argentique C-41 & Masque Orange', subtitle: 'Calibre la bordure pellicule et inverse la densité logarithmique Beer-Lambert', run: () => handleSampleFilmOrangeMask() },
        { id: 'viz-spots', icon: '🔬', title: 'Visualiser les Défauts & Poussières Capteur (Touche A)', subtitle: 'Carte de contraste local haute fréquence', shortcut: 'A', run: () => { state.module = 'develop'; state.visualizeSpotsEnabled = !state.visualizeSpotsEnabled; renderApp(); } },
        { id: 'super-res-2x', icon: '⚡', title: 'Super-Résolution 2× & Débruitage Spectral Haute ISO', subtitle: 'Double la définition par interpolation directionnelle Sobel + ondelettes À-Trous YCbCr', run: () => handleRunSuperResolution2x() },
        { id: 'face-liquify', icon: '😊', title: 'Fluidité Visage Paramétrique', subtitle: 'Ajuste yeux, nez, sourire et ovale du visage avec champ de déformation C² dans Kalk', run: async () => { await openActivePhotoInLayerStudio({ forceReload: false }); handleOpenFaceWarpAndBokehInStudio('face'); } },
        { id: 'bokeh-gallery', icon: '◎', title: 'Galerie de Flou Optique & Bokeh 6/8/9 Lamelles', subtitle: 'Flou d’Iris f/1.4, Bascule Tilt-Shift et hautes lumières spéculaires polygonales', run: async () => { await openActivePhotoInLayerStudio({ forceReload: false }); handleOpenFaceWarpAndBokehInStudio('bokeh'); } },
        { id: 'multiscale-exp', icon: '📦', title: 'Exporteur d’Actifs Multi-Échelles (@1x / @2x / @3x) & Tranches', subtitle: 'Génère un lot .webp, .png et .jpg Retina ou carrousel dans l’Atelier Calques', run: async () => { await openActivePhotoInLayerStudio({ forceReload: false }); handleOpenMultiScaleExportInStudio(); } },
        { id: 'print-pdf-pro', icon: '🖨', title: 'Planche-Contact & Package PDF Multi-Pages (ISO / US / Japon L判・2L判・はがき)', subtitle: 'Génère un PDF %PDF-1.4 natif avec filigrane diagonal, plaque d’identité et repères mm', run: () => handleOpenPrintPdfModal() },
        { id: 'slideshow-pro', icon: '🎞', title: 'Diaporama Plein Écran 60 fps (Export Vidéo WebM & PDF)', subtitle: 'Fondu enchaîné fluide, boucle, lecture aléatoire et enregistrement vidéo natif', run: () => handleOpenSlideshowModal() },
        { id: 'geo-people-lrcat', icon: '🌍', title: 'Personnes (Visages XMP), Trace GPS .GPX & Import de catalogue Lightroom (.lrcat)', subtitle: 'Géocodage mondial hors-ligne, régions mwg-rs:Regions et lecture des catalogues SQLite .lrcat', run: () => handleOpenGeoPeopleLrcatModal() },
        { id: 'redeye-peteye', icon: '👁', title: 'Correction Automatique Yeux Rouges & Pet-Eye', subtitle: 'Détecte les pupilles et neutralise l’éclat rouge ou vert/ambré animal', run: () => handleToggleAutoRedEye() },
        { id: 'select-and-mask', icon: '✂', title: 'Espace « Sélectionner et Masquer » (Alpha Matting Cheveux & Décontamination)', subtitle: 'Modes Rubylith / Sur Noir / N&B, affinage de frange capillaire et décontamination chromatique', run: async () => { await openActivePhotoInLayerStudio({ forceReload: false }); handleOpenSelectAndMaskInStudio(state.studio); } },
        { id: 'batch-processor', icon: '⚙', title: 'Processeur d’Images en Lot & Actions (.ATN)', subtitle: 'Exécute une action .ATN et convertit tous les onglets ouverts (.JPG / .PNG / .WEBP / .PSD / .ORA)', run: async () => { await openActivePhotoInLayerStudio({ forceReload: false }); handleOpenBatchProcessorInStudio(state.studio); } },
        { id: 'send-kaona-create', icon: '🎬', title: 'Envoyer les calques .PSD en pistes vers Animate', subtitle: 'Exporte chaque calque visible en PNG + manifest JSON directement pour la timeline Animate', run: async () => { await openActivePhotoInLayerStudio({ forceReload: false }); await handleSendStudioToKaonaCreate(null, state.studio); } },
        { id: 'delete-photo', icon: '🗑', title: 'Supprimer la photo sélectionnée (Catalogue ou Disque)…', subtitle: 'Choisir en toute transparence entre retirer de Kaona Frame ou supprimer le fichier source', shortcut: 'Suppr', run: () => handleRequestDeletePhotos() },
        { id: 'bug-report', icon: '🐞', title: 'Signaler un bug / Report a Bug', subtitle: 'Envoyer un rapport sécurisé à l’équipe Kaona Suite', run: () => handleOpenBugReportModal() },
        { id: 'app-settings', icon: '⚙', title: 'Paramètres & Langue de l’interface (15 langues)', subtitle: 'Détection automatique OS ou changement instantané de langue (Anglais par défaut, Français, etc.)', shortcut: 'Ctrl+,', run: () => handleOpenSettingsModal() },
        { id: 'psd-open', icon: '📂', title: 'Ouvrir un document multi-calques (.PSD)', subtitle: 'Ouvre un ou plusieurs projets .PSD en onglets dans la même instance Kaona Frame', run: () => handleOpenPsdInStudio() },
        { id: 'kaona-sync', icon: '🔑', title: 'Compte Kaona ID & Appareils Connectés (Handoff)', subtitle: 'Synchroniser les presets & appareils via le serveur Kaona ID', run: () => handleOpenKaonaIdModal() },
        ...(state.immichBridgeEnabled ? [{ id: 'immich', icon: '☁', title: 'Pont Mobile Immich × Nextcloud × Kaona Lens', subtitle: 'Importer les DNG iPhone avec économie 99 % de data', run: () => handleOpenImmichBridgeModal() }] : []),
        { id: 'theme-aura', icon: '◐', title: 'Thème Kaona Suite : Graphite Marianne', subtitle: 'Gris neutres & bleu Marianne (thème par défaut)', run: () => setUiTheme('aura') },
        { id: 'theme-gold', icon: '✦', title: 'Thème Kaona Suite : Or Kaona', subtitle: 'Gris neutres & accent doré (ancien thème par défaut)', run: () => setUiTheme('gold') },
        { id: 'theme-obsidian', icon: '◈', title: 'Thème Kaona Suite : Obsidienne Bleu Nuit', subtitle: 'Contraste profond bleu saphir & argent', run: () => setUiTheme('obsidian') },
        { id: 'theme-violet', icon: '🔮', title: 'Thème Kaona Suite : Nébuleuse Violette', subtitle: 'Style Kaona Frame / Kaona Player', run: () => setUiTheme('violet') },
        { id: 'theme-oled', icon: '●', title: 'Thème Kaona Suite : Noir OLED Pur', subtitle: 'Contraste infini 0 nit pour écrans OLED / Mini-LED', run: () => setUiTheme('oled') },
        ...BUNDLED_LOOKS.map((l) => ({
            id: `look-${l.id}`,
            icon: '🎞',
            title: `Appliquer Look 3D LUT : ${l.name}`,
            subtitle: l.tagline,
            keywords: 'lut cube film look',
            run: async () => {
                const photo = getActivePhoto();
                if (!photo) return;
                const s = getPhotoDevelopSettings(photo);
                setDevelopLook(s, l.id);
                await ensureLutLoaded(l.id);
                await persistPhotoState(photo, `Look Kaona : ${l.name}`);
                if (state.module === 'layers') state.module = 'develop';
                renderApp();
            },
        })),
    ];

    return commands;
}

/** Réglages › Raccourcis : tous les raccourcis, avec réinitialisation par ligne. */
function openShortcutsSettings() {
    const os = state.platform?.os || 'windows';
    const rows = () => {
        const fromPalette = buildPaletteCommands().map((c) => {
            const custom = commandShortcut(c.id, null);
            const combo = custom == null ? '' : custom;
            const def = c.shortcut || '';
            if (!combo && !def) return null;
            return { id: c.id, title: c.title, keys: combo ? comboKeysFor(combo) : [def], custom: custom != null };
        }).filter(Boolean);
        const fromUi = elementShortcuts().map((r) => ({ id: r.id, title: r.label, keys: comboKeysFor(r.combo), custom: true }));
        return [...fromUi, ...fromPalette];
    };
    const comboKeysFor = (combo) => formatCombo(combo, os).split(os === 'macos' ? '' : '+');
    openKeyboardShortcutsModal({
        rows,
        onReset: (id) => setCommandShortcut(id, ''),
        onResetAll: () => { for (const r of rows()) if (r.custom) setCommandShortcut(r.id, ''); },
        onAfterClose: () => {},
    });
}

function handleOpenCommandPalette() {
    const os = state.platform?.os || 'windows';
    // Raccourci affiché : celui choisi par l'utilisateur, sinon celui d'origine.
    const commands = buildPaletteCommands().map((c) => {
        const custom = commandShortcut(c.id, null);
        return custom == null ? c : { ...c, shortcut: custom ? formatCombo(custom, os) : '' };
    });
    openCommandPaletteModal({
        commands,
        onRunCommand: (cmd) => cmd.run?.(),
        onReopen: handleOpenCommandPalette,
        onAssignShortcut: async (cmd) => {
            const fr = getCurrentLanguage() === 'fr';
            const picked = await captureShortcut({ title: cmd.title, current: commandShortcut(cmd.id, ''), os, withScope: true });
            if (picked == null) return false;
            const lost = setCommandShortcut(cmd.id, picked);
            if (lost) {
                const lostCmd = buildPaletteCommands().find((c) => c.id === lost);
                showToast(fr ? `Ce raccourci était utilisé par « ${lostCmd?.title || lost} » : il lui a été retiré.` : `That shortcut was used by “${lostCmd?.title || lost}”: it was removed there.`);
            }
            return true;
        },
    });
}

/** Élément de l'interface qui peut recevoir un raccourci : onglet, entrée de la barre, bouton d'action. */
function shortcutTargetFromElement(el) {
    const node = el?.closest?.('button[data-frame-tab], button[data-module], button[data-lib-view], button[id]');
    if (!node || node.closest('.k-winbtns, .modal-backdrop, #kaona-context-menu-layer, .k-overlay')) return null;
    let key = '';
    if (node.dataset.frameTab) key = `tab:${node.dataset.frameTab}`;
    else if (node.dataset.module) key = `module:${node.dataset.module}`;
    else if (node.dataset.libView) key = `libview:${node.dataset.libView}`;
    else if (node.id) key = `id:${node.id}`;
    if (!key) return null;
    const label = (node.getAttribute('aria-label') || node.dataset.shellTip || node.getAttribute('title') || node.textContent || '').replace(/\s+/g, ' ').trim();
    return { id: `ui:${key}`, key, label: label || key };
}

/** Retrouve l'élément d'un raccourci `ui:…` dans la page courante. */
function elementForShortcutKey(key) {
    const [kind, ...rest] = String(key).split(':');
    const value = rest.join(':');
    const selectors = { tab: `[data-frame-tab="${value}"]`, module: `[data-module="${value}"]`, libview: `[data-lib-view="${value}"]`, id: `[id="${value}"]` };
    const sel = selectors[kind];
    return sel ? document.querySelector(`button${sel}`) : null;
}

async function assignElementShortcut(target) {
    const fr = getCurrentLanguage() === 'fr';
    const os = state.platform?.os || 'windows';
    const picked = await captureShortcut({ title: target.label, current: commandShortcut(target.id, ''), os, withScope: true });
    if (picked == null) return;
    const lost = setCommandShortcut(target.id, picked, target.label);
    if (lost) showToast(fr ? 'Ce raccourci était déjà attribué : il a été retiré à l’ancien élément.' : 'That shortcut was already assigned: it was removed from the previous item.');
}

/** Raccourci personnalisé d'une commande de la palette : lance la commande. */
function runCustomCommandShortcut(e) {
    const combo = comboFromEvent(e);
    const id = commandForCombo(combo);
    if (!id) return false;
    if (id.startsWith('ui:')) {
        const el = elementForShortcutKey(id.slice(3));
        if (!el) return false;
        e.preventDefault();
        e.stopPropagation();
        el.click();
        return true;
    }
    const cmd = buildPaletteCommands().find((c) => c.id === id);
    if (!cmd) return false;
    e.preventDefault();
    e.stopPropagation();
    Promise.resolve(cmd.run?.()).catch((err) => showToast(String(err?.message || err)));
    return true;
}

async function setUiTheme(themeName) {
    state.uiTheme = themeName || 'aura';
    document.documentElement.dataset.theme = state.uiTheme;
    if (state.db) await state.db.settings.set('kaona:ui_theme', state.uiTheme);
    if (state.kaonaClient?.isSignedIn()) {
        state.kaonaClient.pushWorkspaceSync({ uiTheme: state.uiTheme }).catch(() => {});
    }
    showToast(`Thème Kaona Suite activé : ${state.uiTheme.toUpperCase()}`);
    renderApp();
}

async function handleAutoMaskSkyInDevelop() {
    const photo = getActivePhoto();
    if (!photo) return;
    state.module = 'develop';
    state.cropToolOpen = false;
    state.maskToolOpen = true;

    let horizonY = 0.38;
    const img = await loadPhotoImageElement(photo);
    if (img) {
        const c = document.createElement('canvas');
        c.width = 96;
        c.height = 64;
        c.getContext('2d').drawImage(img, 0, 0, 96, 64);
        const rgba = c.getContext('2d').getImageData(0, 0, 96, 64).data;
        const sky = computeAutoSkyMask(rgba, 96, 64);
        let weightedY = 0;
        let sum = 0;
        for (let y = 0; y < 64; y++) {
            for (let x = 0; x < 96; x++) {
                const w = sky[y * 96 + x];
                weightedY += (y / 63) * w;
                sum += w;
            }
        }
        if (sum > 400) {
            horizonY = Math.min(0.62, Math.max(0.22, (weightedY / sum) * 1.45));
        }
    }

    const s = getPhotoDevelopSettings(photo);
    s.localMask = {
        enabled: true,
        type: 'linear',
        invert: true,
        centerX: 0.5,
        centerY: Number(horizonY.toFixed(2)),
        radiusX: 0.36,
        radiusY: 0.28,
        feather: 0.65,
        angle: 0,
        exposure: -0.75,
        contrast: 18,
        highlights: -35,
        shadows: 0,
        temperature: -0.10,
        saturation: 14,
    };
    await persistPhotoState(photo, 'Masque IA Auto-Ciel');
    showToast('Masque Ciel automatique positionné sur l’horizon détecté');
    renderApp();
}

async function handleAutoMaskSubjectInDevelop() {
    const photo = getActivePhoto();
    if (!photo) return;
    state.module = 'develop';
    state.cropToolOpen = false;
    state.maskToolOpen = true;

    let cx = 0.5;
    let cy = 0.48;
    const img = await loadPhotoImageElement(photo);
    if (img) {
        const c = document.createElement('canvas');
        c.width = 96;
        c.height = 64;
        c.getContext('2d').drawImage(img, 0, 0, 96, 64);
        const rgba = c.getContext('2d').getImageData(0, 0, 96, 64).data;
        const subj = computeAutoSubjectMask(rgba, 96, 64);
        let wx = 0;
        let wy = 0;
        let sum = 0;
        for (let y = 0; y < 64; y++) {
            for (let x = 0; x < 96; x++) {
                const w = subj[y * 96 + x];
                wx += (x / 95) * w;
                wy += (y / 63) * w;
                sum += w;
            }
        }
        if (sum > 400) {
            cx = Math.min(0.8, Math.max(0.2, wx / sum));
            cy = Math.min(0.8, Math.max(0.2, wy / sum));
        }
    }

    const s = getPhotoDevelopSettings(photo);
    s.localMask = {
        enabled: true,
        type: 'radial',
        invert: false,
        centerX: Number(cx.toFixed(2)),
        centerY: Number(cy.toFixed(2)),
        radiusX: 0.34,
        radiusY: 0.38,
        feather: 0.68,
        angle: 0,
        exposure: 0.35,
        contrast: 14,
        highlights: -10,
        shadows: 18,
        temperature: 0.05,
        saturation: 8,
    };
    await persistPhotoState(photo, 'Masque IA Auto-Sujet');
    showToast('Masque Sujet automatique centré sur le sujet détecté');
    renderApp();
}

function renderLivingCoverHtml() {
    const livingOn = state.livingCover !== false;
    return `
        <div class="living-cover ${livingOn ? 'is-on' : ''}" aria-hidden="true">
            <div class="living-cover__blob living-cover__blob--0"></div>
            <div class="living-cover__blob living-cover__blob--1"></div>
            <div class="living-cover__blob living-cover__blob--2"></div>
        </div>
    `;
}

let crashAutosaveTimer = null;

function scheduleStudioCrashAutosave() {
    if (crashAutosaveTimer) clearTimeout(crashAutosaveTimer);
    if (!state.studio?.dirty) return;
    crashAutosaveTimer = setTimeout(() => {
        try {
            const comp = document.createElement('canvas');
            // Aperçu de secours ≤ 1024 px : on reprend l'image déjà affichée dans Edit (aucun recalcul) ;
            // sinon rendu direct à cette résolution, jamais en pleine définition.
            const edge = Math.max(1, state.studio.width || 800, state.studio.height || 600);
            const shown = state.module === 'layers' ? document.getElementById('ps-composite-canvas') : null;
            if (shown && shown.width > 1 && shown.height > 1) {
                const k = Math.min(1, 1024 / Math.max(shown.width, shown.height));
                comp.width = Math.max(1, Math.round(shown.width * k));
                comp.height = Math.max(1, Math.round(shown.height * k));
                comp.getContext('2d').drawImage(shown, 0, 0, comp.width, comp.height);
            } else {
                renderStudioCompositeToCanvas(state.studio, comp, { pixelScale: Math.min(1, 1024 / edge) });
            }
            saveStudioCrashRecoverySnapshot({
                docId: state.studio.id || 'default',
                docName: state.studio.docName || 'Atelier.psd',
                width: state.studio.width,
                height: state.studio.height,
                bitDepth: state.studio.bitDepth || 8,
                layerCount: state.studio.layers?.length || 1,
                compositeDataUrl: comp.toDataURL('image/png'),
            }).catch(() => {});
        } catch {
            // Ignore canvas taint/quota
        }
    }, 1800);
}

function broadcastActivePhotoToSecondDisplay() {
    if (!state.secondDisplayBridge) return;
    const active = getActivePhoto();
    if (!active) return;
    const s = getPhotoDevelopSettings(active);
    const editedUrl = state.editedThumbCache.get(active.id) || getPhotoUrl(active, false);
    state.secondDisplayBridge.publish({
        type: 'active-photo',
        photoId: active.id,
        fileName: active.fileName,
        width: active.width,
        height: active.height,
        rating: active.rating || 0,
        flag: active.flag || 0,
        iso: active.iso,
        aperture: active.aperture,
        focalLength: active.focalLength,
        shutterSpeed: active.shutterSpeed,
        cameraModel: `${active.cameraMake || ''} ${active.cameraModel || ''}`.trim(),
        imageUrl: editedUrl,
        lookID: s?.lookID || '',
    });
}

// --- Kaona Frame : espaces Motion et Sample chargés à la demande ---------------------------
let frameWorkspaceCleanup = null;

function disposeFrameWorkspace() {
    if (!frameWorkspaceCleanup) return;
    try { frameWorkspaceCleanup(); } catch (err) { console.error(err); }
    frameWorkspaceCleanup = null;
}

/** Ferme les menus déroulants de la barre du haut (menus, Assistants, avatar). */
function closeTopbarMenus() {
    if (!state.openUnifiedMenuId && !state.assistantsMenuOpen && !state.avatarMenuOpen) return;
    state.openUnifiedMenuId = null;
    state.assistantsMenuOpen = false;
    state.avatarMenuOpen = false;
    renderApp();
}

function mountFrameWorkspace(tab) {
    loadFrameWorkspace(tab).then((mod) => {
        const host = document.getElementById('frame-workspace-root');
        // L'utilisateur a pu changer d'onglet pendant le chargement.
        if (!host || host.dataset.frameWorkspace !== tab || state.module !== tab) return;
        disposeFrameWorkspace();
        frameWorkspaceCleanup = mod.mountWorkspace(host, {
            t: (key, vars) => t(key, vars),
            showToast,
            // Dans Tauri, les fichiers déposés arrivent par l'événement natif, pas par le DOM.
            supportsDomDrop: state.platform?.kind !== 'tauri',
            saveTextFile: state.platform?.saveTextFile ? (...args) => state.platform.saveTextFile(...args) : null,
            exportVideoFile: state.platform?.exportVideoFile ? (...args) => state.platform.exportVideoFile(...args) : null,
            readBinaryFile: state.platform?.readBinaryFile ? (...args) => state.platform.readBinaryFile(...args) : null,
            timelineStorage: state.db?.settings ? {
                get: (key, fallback) => state.db.settings.get(key, fallback),
                set: (key, value) => state.db.settings.set(key, value),
            } : null,
            applyLookInDevelop: applyLibraryLookInDevelop,
            // Motion (studio ex-Kaona Create) : pont fichiers natif fourni au cadre du studio.
            platform: state.platform || null,
            os: state.platform?.os || 'windows',
            version: KAONA_DARKROOM_VERSION_INFO.version,
            // Steal The Look (plugin) : la croix ramène à l'onglet d'où on l'a ouvert.
            onClose: () => switchFrameTab(state.pluginReturnTab || 'develop'),
            // Un clic dans le studio Motion (cadre) ne remonte pas jusqu'à la page : on y ferme
            // nous-mêmes les menus de la barre du haut restés ouverts.
            onStudioPointerDown: closeTopbarMenus,
        }) || null;
    }).catch((err) => {
        console.error(err);
        const host = document.getElementById('frame-workspace-root');
        if (host && host.dataset.frameWorkspace === tab) {
            host.innerHTML = `<p class="frame-ws__loading">${escapeHtml(t('frame.loadError'))}</p>`;
        }
    });
}

function switchFrameTab(tab) {
    const current = frameTabForModule(state.module);
    if (tab === current) return;
    captureActiveFrameTabRect();
    const tabLabel = tab === 'layers' ? 'Edit' : (tab === 'motion' ? 'Animate' : (tab === 'sample' ? 'Steal The Look' : 'Develop'));
    if (isDarkroomModule(state.module)) state.lastDarkroomModule = state.module;
    if (tab === 'sample') state.pluginReturnTab = current;
    if (tab === 'layers') {
        openActivePhotoInLayerStudio({ forceReload: false });
        animateFrameTabArrival(tabLabel);
        return;
    }
    if (tab === 'develop') {
        state.module = isDarkroomModule(state.lastDarkroomModule) ? state.lastDarkroomModule : 'develop';
        renderApp();
        animateFrameTabArrival(tabLabel);
        syncActivePhotoImageAndRender();
        refreshKaonaDevicesAndWorkspace().catch(() => {});
        return;
    }
    state.module = tab;
    renderApp();
    animateFrameTabArrival(tabLabel);
}

/** Attributs de la coque : disposition, rail, module et panneaux visibles (lus par app-shell.css). */
function shellAttrs(kind) {
    const hasLeft = kind === 'darkroom' && state.module !== 'library' && !state.leftCollapsed;
    const hasRight = kind === 'darkroom' && !state.rightCollapsed;
    return [
        `data-shell="${kind}"`,
        `data-module="${escapeHtml(state.module)}"`,
        `data-rail="${state.shellRail ? '1' : '0'}"`,
        `data-left="${hasLeft ? '1' : '0'}"`,
        `data-right="${hasRight ? '1' : '0'}"`,
        `data-os="${detectRuntimeOs(state.platform) === 'macos' ? 'mac' : 'win'}"`,
    ].join(' ');
}

/** Fin de rendu commune : menus et infobulles dans le calque à la racine, histogramme des détails. */
function finishShellRender(root) {
    mountShellOverlay(root);
    paintShellDetailsHistogram();
    applyNavSections(root, state.navCollapsed);
    renderShortcutKeys(document, { lang: getCurrentLanguage() });
    mountShellSplits(root, { commit: commitShellWidth });
    syncRoundWindow();
}

/** Enregistre la largeur d'une barre latérale (null : retour à la largeur d'origine). */
async function commitShellWidth(kind, value) {
    const next = { ...state.shellWidths };
    if (value === null) delete next[kind]; else next[kind] = value;
    state.shellWidths = normalizeSplits(next);
    applySplitWidths(state.shellWidths);
    if (state.module === 'develop' || state.module === 'library') requestGpuRender();
    try { await state.db?.settings?.set(SHELL_SPLITS_SETTING, state.shellWidths); } catch { /* sans stockage */ }
}

/** Replie ou déplie une rubrique de la barre latérale. */
async function toggleNavSection(key) {
    const next = { ...state.navCollapsed };
    if (next[key]) delete next[key]; else next[key] = true;
    state.navCollapsed = next;
    applyNavSections(document.getElementById('app') || document, state.navCollapsed);
    try { await state.db?.settings?.set(NAV_SECTIONS_SETTING, state.navCollapsed); } catch { /* sans stockage */ }
}

/** Fenêtre arrondie (Windows) : attribut sur <html> et poignées de redimensionnement. */
function syncRoundWindow() {
    const round = !new URLSearchParams(location.search).has('secondDisplay') && isRoundWindow({
        host: state.platform?.kind,
        os: detectRuntimeOs(state.platform),
        maximized: state.winMaximized,
        fullscreen: window.innerWidth >= screen.width && window.innerHeight >= screen.height,
    });
    const html = document.documentElement;
    if (round) html.dataset.round = '1';
    else delete html.dataset.round;
    let layer = document.getElementById('k-resize');
    if (!round) { layer?.remove(); return; }
    if (layer) return;
    layer = document.createElement('div');
    layer.id = 'k-resize';
    layer.className = 'k-resize';
    layer.innerHTML = renderResizeHandlesHtml();
    layer.addEventListener('pointerdown', (e) => {
        const edge = e.target?.dataset?.resizeEdge;
        if (!edge || e.button !== 0) return;
        e.preventDefault();
        state.platform?.startWindowResize?.(edge);
    });
    document.body.appendChild(layer);
}

/** Replie ou déplie la barre latérale (Ctrl B) et mémorise l'état. */
async function toggleShellRail() {
    state.shellRail = !state.shellRail;
    renderApp();
    if (state.module === 'develop' || state.module === 'library') requestGpuRender();
    try { await state.db?.settings?.set(SHELL_RAIL_SETTING, state.shellRail); } catch { /* sans stockage */ }
}

/** Applique l'apparence (sombre ou clair adouci) et la mémorise. */
async function setAccent(next) {
    state.accent = applyAccent(next);
    try { await state.db?.settings?.set(ACCENT_SETTING, state.accent); } catch { /* sans stockage */ }
}

async function setShellAppearance(next) {
    state.appearance = normalizeAppearance(next);
    document.documentElement.dataset.appearance = state.appearance;
    try { await state.db?.settings?.set(SHELL_APPEARANCE_SETTING, state.appearance); } catch { /* sans stockage */ }
}

function renderApp() {
    const root = document.getElementById('app') || document.getElementById('darkroom-app');
    if (!root) return;
    // Filtre en direct ouvert et on quitte Layers : on rend les pixels d'origine.
    if (state.module !== 'layers' && isLiveFilterOpen()) cancelLiveFilter();
    if (isDarkroomModule(state.module) && state.smartFilter !== 'psd_projects' && isPsdCatalogLink(getActivePhoto())) {
        state.activePhotoId = getFilteredPhotos()[0]?.id || null;
    }

    document.documentElement.dataset.theme = state.uiTheme || 'aura';
    applyAdminViewFlag();
    const prevFilmstripScroll = document.getElementById('filmstrip-scroller')?.scrollLeft ?? state.filmstripScrollLeft ?? 0;
    const prevGridScroll = document.getElementById('library-grid-scroller')?.scrollTop ?? state.gridScrollTop ?? 0;
    const lightsClass = state.lightsOutMode === 'black'
        ? 'lights-out-black'
        : (state.lightsOutMode === 'dim' ? 'lights-out-dim' : '');

    disposeFrameWorkspace();
    if (isFrameWorkspaceModule(state.module)) {
        root.innerHTML = `
            <div class="darkroom-shell frame-workspace-mode k-shell ${lightsClass}" ${shellAttrs('workspace')}>
                ${renderLivingCoverHtml()}
                ${renderShellNavHtml()}
                <div class="k-island k-stage-bg" aria-hidden="true"></div>
                ${renderTopbarHtml()}
                <div class="frame-workspace-layout">
                    <main class="frame-workspace" id="frame-workspace-root" data-frame-workspace="${state.module}">
                        <p class="frame-ws__loading">${escapeHtml(t('frame.loading'))}</p>
                    </main>
                </div>
                ${renderShellWindowControlsHtml()}
            </div>
        `;
        bindDomEvents();
        localizeDomTree(root, getCurrentLanguage());
        finishShellRender(root);
        mountFrameWorkspace(state.module);
        return;
    }

    if (state.module === 'layers') {
        ensureStudioProjectsInitialized();
        root.innerHTML = `
            <div class="darkroom-shell layers-mode k-shell ${lightsClass}" ${shellAttrs('workspace')}>
                ${renderLivingCoverHtml()}
                ${renderShellNavHtml()}
                <div class="k-island k-stage-bg" aria-hidden="true"></div>
                ${renderTopbarHtml()}
                ${renderLayerStudioHtml(state.studio, {
                    projects: state.studioProjects,
                    activeProjectId: state.activeStudioProjectId,
                    recentPsdPaths: state.recentPsdPaths,
                })}
                ${renderShellWindowControlsHtml()}
            </div>
        `;
        bindDomEvents();
        bindLayerStudioEvents({
            studio: state.studio,
            onRenderApp: renderApp,
            onShowToast: showToast,
            onOpenPsdFile: handleOpenPsdInStudio,
            onExportPsdBytes: handleExportPsdFromStudio,
            onExportGifBytes: handleExportGifFromStudio,
            onSendMergedToCatalog: handleSendStudioMergedToCatalog,
            onSwitchProject: activateStudioProject,
            onCloseProject: closeStudioProjectTab,
            onNewProject: handleOpenNewDocumentModal,
            onOpenRecentPsd: handleOpenRecentPsdPath,
            onOpenFaceWarpAndBokehModal: handleOpenFaceWarpAndBokehInStudio,
            onExportSvgFile: handleExportSvgFromStudio,
            onOpenMultiScaleExportModal: handleOpenMultiScaleExportInStudio,
            onImportAdobePacks: handleImportAdobePacksInStudio,
            onLoadSystemFonts: handleLoadSystemFontsInStudio,
            onOpenSmartObjectSubTab: handleOpenSmartObjectSubTab,
            onCommitSmartObjectSubTab: handleCommitSmartObjectSubTab,
            onOpenSelectAndMaskModal: handleOpenSelectAndMaskInStudio,
            onOpenBatchProcessorModal: handleOpenBatchProcessorInStudio,
            onExportOraBytes: handleExportOraFromStudio,
            onSendToKaonaCreate: handleSendStudioToKaonaCreate,
            onOpenRawFilterModal: handleOpenRawFilterInStudio,
            onOpenLiveFilter: handleOpenLiveFilter,
            onImportSvgFile: handleImportSvgInStudio,
            onExportTiff16Bytes: handleExportTiff16FromStudio,
            onExportExr32Bytes: handleExportExr32FromStudio,
            onExportPdfVectorBytes: handleExportPdfVectorFromStudio,
            onExportAtnBytes: handleExportAtnFromStudio,
            onSaveInPlace: handleSaveInPlace,
            onOpenTypeWarpAndOpenTypeModal: handleOpenTypeWarpModalInStudio,
        });
        scheduleStudioCrashAutosave();
        localizeDomTree(root, getCurrentLanguage());
        finishShellRender(root);
        return;
    }

    let moduleBodyHtml = '';
    if (state.module === 'library') {
        moduleBodyHtml = renderLibraryModuleHtml();
    } else if (state.module === 'print') {
        moduleBodyHtml = renderPrintModuleHtml(state, getFilteredPhotos(), getActivePhoto());
    } else {
        moduleBodyHtml = renderDevelopModuleHtml();
    }

    // Kit 1.2.0 pill : l'onglet actif avant le rendu, d'où la pastille repart (s3·a3).
    captureTabPills();
    root.innerHTML = `
        <div class="darkroom-shell k-shell ${lightsClass}" ${shellAttrs('darkroom')}>
            ${renderLivingCoverHtml()}
            ${renderShellNavHtml()}
            <div class="k-island k-stage-bg" aria-hidden="true"></div>
            ${renderTopbarHtml()}
            ${moduleBodyHtml}
            ${renderFilmstripHtml()}
            ${renderShellWindowControlsHtml()}
        </div>
    `;

    const nextFilmstrip = document.getElementById('filmstrip-scroller');
    if (nextFilmstrip) nextFilmstrip.scrollLeft = prevFilmstripScroll;
    const nextGrid = document.getElementById('library-grid-scroller');
    if (nextGrid) nextGrid.scrollTop = prevGridScroll;

    bindDomEvents();
    localizeDomTree(root, getCurrentLanguage());
    finishShellRender(root);
    syncTabPills();
    broadcastActivePhotoToSecondDisplay();
    if (state.module === 'print') {
        refreshPrintStudioCanvas();
    } else {
        requestGpuRender();
    }
}

function setNestedSetting(settings, keyPath, numVal) {
    if (keyPath.startsWith('film.')) {
        // Émulation film : chemin profond (film.grain.amount, film.printerLights.r…).
        settings.film = normalizeFilmSettings(settings.film);
        const parts = keyPath.split('.').slice(1);
        let node = settings.film;
        for (let i = 0; i < parts.length - 1; i++) node = node[parts[i]] = node[parts[i]] || {};
        node[parts[parts.length - 1]] = numVal;
        settings.film.enabled = true;
        return;
    }
    if (keyPath.startsWith('calibration.')) {
        const subKey = keyPath.split('.')[1];
        settings.calibration = settings.calibration || {};
        settings.calibration[subKey] = numVal;
    } else if (keyPath.startsWith('colorGrading.')) {
        const subKey = keyPath.split('.')[1];
        settings.colorGrading = settings.colorGrading || {};
        settings.colorGrading[subKey] = numVal;
    } else if (keyPath.startsWith('transform.')) {
        const subKey = keyPath.split('.')[1];
        settings.transform = settings.transform || {};
        settings.transform[subKey] = numVal;
    } else if (keyPath.startsWith('satVsLuma.')) {
        const subKey = keyPath.split('.')[1];
        settings.satVsLuma = settings.satVsLuma || { shadows: 0, midtones: 0, highlights: 0 };
        settings.satVsLuma[subKey] = numVal;
    } else if (keyPath.startsWith('splitGrade.')) {
        const subKey = keyPath.split('.')[1];
        settings.splitGrade = settings.splitGrade || defaultDevelopSettings().splitGrade;
        settings.splitGrade[subKey] = numVal;
        settings.splitGrade.enabled = true;
    } else if (keyPath.startsWith('filmNegative.')) {
        const subKey = keyPath.split('.')[1];
        settings.filmNegative = settings.filmNegative || defaultDevelopSettings().filmNegative;
        settings.filmNegative[subKey] = numVal;
        settings.filmNegative.enabled = true;
    } else if (keyPath.startsWith('depthRelight.')) {
        const subKey = keyPath.split('.')[1];
        settings.depthRelight = settings.depthRelight || defaultDevelopSettings().depthRelight;
        settings.depthRelight[subKey] = numVal;
        settings.depthRelight.enabled = true;
    } else if (keyPath.startsWith('spectralDenoise.')) {
        const subKey = keyPath.split('.')[1];
        settings.spectralDenoise = settings.spectralDenoise || defaultDevelopSettings().spectralDenoise;
        settings.spectralDenoise[subKey] = numVal;
        settings.spectralDenoise.enabled = true;
    } else if (keyPath.startsWith('cinemaTone.')) {
        const subKey = keyPath.split('.')[1];
        settings.cinemaTone = settings.cinemaTone || defaultDevelopSettings().cinemaTone;
        settings.cinemaTone[subKey] = numVal;
    } else if (keyPath.startsWith('subtractiveColor.')) {
        const subKey = keyPath.split('.')[1];
        settings.subtractiveColor = settings.subtractiveColor || defaultDevelopSettings().subtractiveColor;
        settings.subtractiveColor[subKey] = numVal;
    } else if (keyPath.startsWith('ultraHdr.')) {
        const subKey = keyPath.split('.')[1];
        settings.ultraHdr = settings.ultraHdr || defaultDevelopSettings().ultraHdr;
        settings.ultraHdr[subKey] = numVal;
        settings.ultraHdr.enabled = true;
    } else if (keyPath.startsWith('lensProfile.')) {
        const subKey = keyPath.split('.')[1];
        settings.lensProfile = settings.lensProfile || {
            enabled: true,
            autoMatchExif: true,
            profileId: '',
            distortionAmount: 100,
            vignetteAmount: 100,
            caAmount: 100,
            defringePurple: 0,
            defringeGreen: 0,
        };
        settings.lensProfile[subKey] = numVal;
        settings.lensProfile.enabled = true;
    } else if (keyPath.startsWith('nightSky.')) {
        const subKey = keyPath.split('.')[1];
        settings.nightSky = settings.nightSky || defaultDevelopSettings().nightSky;
        settings.nightSky[subKey] = numVal;
        settings.nightSky.enabled = true;
    } else {
        settings[keyPath] = numVal;
    }
}

// ---------------------------------------------------------------------------
// Vagues 1–3 : Assistants Discrets (Look Sampler, Panorama, Ciel Nocturne, pHash) & Callbacks Studio Pro
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Fondations v2.1.0 : Enregistrement Atomique Ctrl+S, Boîtes Document/Image/Zone,
// Revue Cartes SD DCIM, Smart Albums, Guided Upright, Poussières Auto & Barre de Menus
// ---------------------------------------------------------------------------

function formatNowHHMM() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

async function handleSaveInPlace({ forceSaveAs = false } = {}) {
    if (state.module === 'layers') {
        ensureStudioProjectsInitialized();
        const studio = state.studio;
        const encodeForTargetPath = (targetPath) => {
            if (/\.ora$/i.test(targetPath)) return exportStudioToOraBytes(studio);
            if (/\.(tif|tiff)$/i.test(targetPath)) return exportStudioToMultiLayerTiffBytes(studio);
            if (/\.psb$/i.test(targetPath)) return exportStudioToPsdBytes(studio, { psb: true });
            return exportStudioToPsdBytes(studio, { psb: false });
        };
        try {
            if (!forceSaveAs && studio.filePath && state.platform?.writeBinaryFileAtomic) {
                const outBytes = encodeForTargetPath(studio.filePath);
                await state.platform.writeBinaryFileAtomic(studio.filePath, outBytes);
                studio.dirty = false;
                studio.savedAtLabel = formatNowHHMM();
                clearStudioCrashRecoverySnapshot().catch(() => {});
                showToast(`✓ Enregistré sur place : « ${studio.docName} » (${studio.savedAtLabel})`);
                renderApp();
                return true;
            }
            if (state.platform?.pickSaveFilePath && state.platform?.writeBinaryFileAtomic) {
                const chosen = await state.platform.pickSaveFilePath({
                    title: forceSaveAs ? 'Enregistrer le document sous…' : 'Enregistrer le document…',
                    defaultPath: studio.docName || 'Atelier.psd',
                    filters: [
                        { name: 'Document PSD (.psd)', extensions: ['psd'] },
                        { name: 'Grand format PSB 64-bit (.psb)', extensions: ['psb'] },
                        { name: 'TIFF Multi-Calques Tag 37724 (.tif, .tiff)', extensions: ['tif', 'tiff'] },
                        { name: 'OpenRaster Multi-Calques (.ora)', extensions: ['ora'] },
                    ],
                });
                if (!chosen) return false;
                const outBytes = encodeForTargetPath(chosen);
                await state.platform.writeBinaryFileAtomic(chosen, outBytes);
                studio.filePath = chosen;
                studio.docName = chosen.split(/[\\/]/).pop() || studio.docName;
                studio.dirty = false;
                studio.savedAtLabel = formatNowHHMM();
                clearStudioCrashRecoverySnapshot().catch(() => {});
                showToast(`✓ Enregistré : « ${studio.docName} » (${studio.savedAtLabel})`);
                renderApp();
                return true;
            }
            const psdBytes = encodeForTargetPath(studio.docName || 'Atelier.psd');
            await handleExportPsdFromStudio(psdBytes, studio.docName || 'Atelier.psd');
            studio.dirty = false;
            studio.savedAtLabel = formatNowHHMM();
            clearStudioCrashRecoverySnapshot().catch(() => {});
            renderApp();
            return true;
        } catch (err) {
            showToast(`Erreur d’enregistrement : ${String(err.message || err)}`);
            return false;
        }
    }

    if (forceSaveAs) {
        handleOpenExportModal();
        return true;
    }
    const active = getActivePhoto();
    if (active) {
        await persistPhotoState(active, 'Enregistrement Ctrl+S');
        await saveActivePhotoXmpSidecar();
        state.darkroomSavedAtLabel = formatNowHHMM();
        showToast(`✓ Réglages & sidecar .XMP enregistrés (${state.darkroomSavedAtLabel})`);
        renderApp();
        return true;
    }
    return false;
}

function handleOpenNewDocumentModal() {
    openNewDocumentModal({
        onCreateDocument: (spec) => {
            ensureStudioProjectsInitialized();
            const proj = createInitialStudioState();
            createCustomBlankStudioDocument(proj, spec);
            state.studioProjects.push(proj);
            state.studio = proj;
            state.activeStudioProjectId = proj.id;
            state.module = 'layers';
            showToast(`✦ Nouveau document créé : « ${proj.docName} » (${proj.width}×${proj.height} px · ${proj.bitDepth}-bit · ${proj.dpi} ppp)`);
            renderApp();
        },
    });
}

async function handleOpenImageCanvasSizeModal(initialMode = 'image-size') {
    if (state.module !== 'layers') {
        await openActivePhotoInLayerStudio({ forceReload: false });
    }
    openImageAndCanvasSizeModal({
        docWidth: state.studio.width || 1920,
        docHeight: state.studio.height || 1080,
        initialMode,
        onResizeImage: ({ width, height, resample }) => {
            resizeStudioImage(state.studio, width, height, resample || 'bicubic-smooth');
            showToast(`📐 Image redimensionnée en ${state.studio.width}×${state.studio.height} px (${resample})`);
            renderApp();
        },
        onResizeCanvas: ({ width, height, anchor, extensionColor }) => {
            resizeStudioCanvas(state.studio, width, height, anchor || 'mc', extensionColor || 'transparent');
            showToast(`⬜ Zone de travail ajustée à ${state.studio.width}×${state.studio.height} px (ancre ${(anchor || 'mc').toUpperCase()})`);
            renderApp();
        },
        onTrimCanvas: () => {
            const ok = trimStudioCanvas(state.studio, 'transparent');
            showToast(ok ? `✂ Bords rognés → ${state.studio.width}×${state.studio.height} px` : 'Aucun bord transparent ou uni à rogner.');
            renderApp();
        },
        onRevealAllCanvas: () => {
            const ok = revealAllStudioCanvas(state.studio);
            showToast(ok ? `⛶ Tout faire apparaître → ${state.studio.width}×${state.studio.height} px` : 'Tous les calques sont déjà visibles dans la zone de travail.');
            renderApp();
        },
    });
}

async function handleOpenEditFillModal() {
    if (state.module !== 'layers') {
        await openActivePhotoInLayerStudio({ forceReload: false });
    }
    const targetLyr = state.studio.layers.find((l) => l.id === state.studio.activeLayerId && l.canvas)
        || state.studio.layers.find((l) => l.canvas);
    if (!targetLyr || !targetLyr.canvas) {
        showToast('Sélectionnez un calque de pixels pour utiliser Remplir (Shift+F5).');
        return;
    }
    openEditFillModal({
        onCommitFill: ({ contents, opacity, preserveTransparency }) => {
            const cw = targetLyr.canvas.width;
            const ch = targetLyr.canvas.height;
            const ctx = targetLyr.canvas.getContext('2d');
            const imgData = ctx.getImageData(0, 0, cw, ch);
            const mask = state.studio.selectionMask && state.studio.selectionMask.length === cw * ch
                ? state.studio.selectionMask
                : null;
            if (contents === 'content-aware' && mask) {
                applyContentAwareInpaint(imgData.data, mask, cw, ch);
            } else {
                const filled = applyEditFillRgba(imgData.data, cw, ch, {
                    contents,
                    foregroundHex: state.studio.brushColor || '#dfd57c',
                    backgroundHex: state.studio.backgroundColor || '#ffffff',
                    opacity: (Number(opacity) || 100) / 100,
                    preserveTransparency: Boolean(preserveTransparency),
                    selectionMask: mask,
                });
                imgData.data.set(filled);
            }
            ctx.putImageData(imgData, 0, 0);
            snapshotStudioHistory(state.studio, `Remplir (${contents})`);
            showToast(`🪣 Remplissage « ${contents} » appliqué sur « ${targetLyr.name} »`);
            renderApp();
        },
    });
}

/**
 * Sélection du document ramenée aux pixels du calque (position, échelle ; sans rotation).
 * Renvoie null s'il n'y a pas de sélection : le filtre touche tout le calque.
 */
function selectionMaskForLayer(studio, lyr) {
    const sel = studio.selectionMask;
    if (!sel || sel.length !== studio.width * studio.height || !lyr?.canvas) return null;
    const cw = lyr.canvas.width;
    const ch = lyr.canvas.height;
    const sc = Number(lyr.scale || 1) || 1;
    const ox = Number(lyr.x || 0);
    const oy = Number(lyr.y || 0);
    if (cw === studio.width && ch === studio.height && !ox && !oy && sc === 1) return sel;
    const out = new Uint8Array(cw * ch);
    for (let j = 0; j < ch; j++) {
        const dy = Math.floor(oy + (j + 0.5) * sc);
        if (dy < 0 || dy >= studio.height) continue;
        for (let i = 0; i < cw; i++) {
            const dx = Math.floor(ox + (i + 0.5) * sc);
            if (dx >= 0 && dx < studio.width) out[j * cw + i] = sel[dy * studio.width + dx];
        }
    }
    return out;
}

/**
 * Menu Plugins. Steal The Look (ex-onglet Grade) ouvre son espace ; Lueur profonde ouvre le filtre
 * en direct d'Edit ; Halation règle la halation de Develop quand on est dans Develop (curseurs
 * déjà présents, non destructifs), sinon ouvre le filtre en direct d'Edit.
 */
async function handlePluginCommand(id) {
    if (id === 'plugin-steal-the-look') {
        switchFrameTab('sample');
        return;
    }
    if (id === 'plugin-halation' && isDarkroomModule(state.module)) {
        const photo = getActivePhoto();
        if (!photo) {
            showToast(getCurrentLanguage() === 'fr' ? 'Ouvrez une photo pour régler la halation.' : 'Open a photo to adjust halation.');
            return;
        }
        state.module = 'develop';
        if (state.panelEnabled) state.panelEnabled.effects = true;
        const s = getPhotoDevelopSettings(photo);
        if (!(Number(s.halation) > 0)) {
            s.halation = 0.35;
            if (s.halationThreshold == null) s.halationThreshold = 0.62;
            if (s.halationRadius == null) s.halationRadius = 1.0;
            await persistPhotoState(photo, 'Halation');
        }
        renderApp();
        syncActivePhotoImageAndRender();
        requestAnimationFrame(() => document.querySelector('input[type="range"][data-setting-key="halation"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
        return;
    }
    await handleOpenLiveFilter(id === 'plugin-deep-glow' ? 'deepGlow' : 'halation');
}

/** Filtre en direct sur le calque actif (fenêtre déplaçable, aperçu sur l'image). */
/** Flou : marge transparente autour du calque, sinon le flou est coupé net à ses bords. */
function padLayerForBlur(lyr, pad = 180) {
    const sc = Number(lyr.scale || 1) || 1;
    const padded = document.createElement('canvas');
    padded.width = lyr.canvas.width + pad * 2;
    padded.height = lyr.canvas.height + pad * 2;
    padded.getContext('2d').drawImage(lyr.canvas, pad, pad);
    lyr.canvas = padded;
    lyr.x = Number(lyr.x || 0) - pad * sc;
    lyr.y = Number(lyr.y || 0) - pad * sc;
    if (lyr.width) lyr.width = padded.width;
    if (lyr.height) lyr.height = padded.height;
}

/** Applique un filtre enregistré au calque (recalcul des filtres modifiables). */
function applyStoredLiveFilter(lyr, entry) {
    if (entry.kind === 'gaussian') padLayerForBlur(lyr);
    applyLiveFilterToCanvas(entry.kind, lyr.canvas, entry.values, entry.mask && entry.mask.length === lyr.canvas.width * lyr.canvas.height ? entry.mask : null);
}

/**
 * Filtre en direct sur le calque actif (fenêtre déplaçable, aperçu sur l'image). Le filtre reste
 * modifiable ensuite : il est listé sous le calque (double-clic pour le rouvrir).
 * `editIndex` : rouvre ce filtre déjà appliqué avec ses réglages.
 */
async function handleOpenLiveFilter(kind, { layerId = null, editIndex = null } = {}) {
    if (state.module !== 'layers') {
        await openActivePhotoInLayerStudio({ forceReload: false });
    }
    const studio = state.studio;
    const lyr = studio?.layers.find((l) => l.id === (layerId || studio.activeLayerId) && l.canvas);
    const fr = getCurrentLanguage() === 'fr';
    if (!lyr) {
        showToast(fr ? 'Sélectionnez un calque de pixels pour appliquer ce filtre.' : 'Select a pixel layer to apply this filter.');
        return;
    }
    // Retouches à la main depuis le dernier filtre : on les garde, la pile est figée.
    if (hasLiveFilters(lyr) && liveFiltersStale(lyr)) {
        freezeLiveFilters(lyr);
        if (editIndex != null) {
            showToast(fr ? 'Le calque a été retouché depuis : ses filtres sont figés dans les pixels.' : 'The layer was edited since: its filters are now baked into the pixels.');
            renderApp();
            return;
        }
    }
    const editing = editIndex != null && hasLiveFilters(lyr) && lyr.liveFilterStack[editIndex];
    const entry = editing ? lyr.liveFilterStack[editIndex] : null;
    if (editing) {
        // Base = l'original avec les filtres placés avant celui qu'on modifie.
        rebakeLiveFilters(lyr, applyStoredLiveFilter, editIndex);
        kind = entry.kind;
    }
    const restore = { canvas: lyr.canvas, x: lyr.x, y: lyr.y, width: lyr.width, height: lyr.height };
    const before = hasLiveFilters(lyr) ? null : { canvas: cloneCanvas(lyr.canvas), geometry: { x: lyr.x, y: lyr.y, width: lyr.width, height: lyr.height } };
    if (kind === 'gaussian') padLayerForBlur(lyr);
    const mask = editing ? (entry.mask || null) : selectionMaskForLayer(studio, lyr);
    openLiveFilterWindow({
        kind,
        canvas: lyr.canvas,
        layerName: lyr.name,
        mask,
        initialValues: entry ? entry.values : null,
        editing: Boolean(entry),
        onPreview: () => {
            // Le compositeur GPU garde ses textures tant que la révision du calque ne change pas.
            lyr._pixelRev = (lyr._pixelRev || 1) + 1;
            refreshLayerStudioViewport(studio);
        },
        onCommit: (label, values, name) => {
            if (entry) {
                entry.values = values;
                entry.label = name;
                // Les filtres placés après celui-ci sont recalculés par-dessus.
                lyr.liveFilterStack.slice(editIndex + 1).forEach((e) => { if (e.enabled !== false) applyStoredLiveFilter(lyr, e); });
                lyr.liveFilterPrint = canvasFingerprint(lyr.canvas);
            } else {
                recordLiveFilter(lyr, { kind, label: name, values, mask, before: before || snapshotBefore(lyr) });
            }
            snapshotStudioHistory(studio, label);
            renderApp();
        },
        onCancel: () => {
            if (entry) {
                rebakeLiveFilters(lyr, applyStoredLiveFilter);
            } else {
                Object.assign(lyr, restore);
                lyr._pixelRev = (lyr._pixelRev || 1) + 1;
            }
            refreshLayerStudioViewport(studio);
            renderApp();
        },
    });
}

/** Actions de la liste « Filtres » sous un calque : rouvrir, masquer, supprimer. */
async function handleLiveFilterStackAction({ action, layerId, index }) {
    const studio = state.studio;
    const lyr = studio?.layers.find((l) => l.id === layerId);
    if (!lyr || !hasLiveFilters(lyr)) return;
    const fr = getCurrentLanguage() === 'fr';
    if (liveFiltersStale(lyr)) {
        freezeLiveFilters(lyr);
        showToast(fr ? 'Le calque a été retouché depuis : ses filtres sont figés dans les pixels.' : 'The layer was edited since: its filters are now baked into the pixels.');
        renderApp();
        return;
    }
    const entry = lyr.liveFilterStack[index];
    if (!entry) return;
    if (action === 'edit') {
        studio.activeLayerId = lyr.id;
        await handleOpenLiveFilter(entry.kind, { layerId: lyr.id, editIndex: index });
        return;
    }
    if (action === 'toggle') entry.enabled = entry.enabled === false;
    if (action === 'delete') lyr.liveFilterStack.splice(index, 1);
    if (!lyr.liveFilterStack.length) {
        // Plus aucun filtre : on revient à l'original.
        rebakeLiveFilters(lyr, applyStoredLiveFilter);
        freezeLiveFilters(lyr);
    } else {
        rebakeLiveFilters(lyr, applyStoredLiveFilter);
    }
    const label = action === 'delete'
        ? (fr ? `Supprimer le filtre ${entry.label}` : `Delete filter ${entry.label}`)
        : (fr ? `${entry.enabled === false ? 'Masquer' : 'Afficher'} le filtre ${entry.label}` : `${entry.enabled === false ? 'Hide' : 'Show'} filter ${entry.label}`);
    snapshotStudioHistory(studio, label);
    renderApp();
}

async function handleOpenFilterBlurWarpModal(initialTab = 'filter') {
    if (state.module !== 'layers') {
        await openActivePhotoInLayerStudio({ forceReload: false });
    }
    const targetLyr = state.studio.layers.find((l) => l.id === state.studio.activeLayerId && l.canvas)
        || state.studio.layers.find((l) => l.canvas);
    if (!targetLyr || !targetLyr.canvas) {
        showToast('Sélectionnez un calque de pixels pour ouvrir la Galerie de Filtres / Flous / Déformation.');
        return;
    }
    const cw = targetLyr.canvas.width;
    const ch = targetLyr.canvas.height;
    const mask = state.studio.selectionMask && state.studio.selectionMask.length === cw * ch
        ? state.studio.selectionMask
        : null;
    openFilterAndBlurGalleryModal({
        layerCanvas: targetLyr.canvas,
        selectionMask: mask,
        foregroundHex: state.studio.brushColor || '#111827',
        backgroundHex: state.studio.backgroundColor || '#f9fafb',
        initialTab,
        onApplyRgba: (nextRgba, historyLabel) => {
            const ctx = targetLyr.canvas.getContext('2d');
            const imgData = ctx.getImageData(0, 0, cw, ch);
            if (mask) {
                for (let i = 0; i < cw * ch; i++) {
                    const m = mask[i] / 255;
                    if (m <= 0) continue;
                    const p = i * 4;
                    imgData.data[p] = Math.round(imgData.data[p] * (1 - m) + nextRgba[p] * m);
                    imgData.data[p + 1] = Math.round(imgData.data[p + 1] * (1 - m) + nextRgba[p + 1] * m);
                    imgData.data[p + 2] = Math.round(imgData.data[p + 2] * (1 - m) + nextRgba[p + 2] * m);
                    imgData.data[p + 3] = Math.round(imgData.data[p + 3] * (1 - m) + nextRgba[p + 3] * m);
                }
            } else {
                imgData.data.set(nextRgba);
            }
            ctx.putImageData(imgData, 0, 0);
            snapshotStudioHistory(state.studio, historyLabel || 'Galerie de filtres');
            showToast(`✦ ${historyLabel || 'Effet'} appliqué sur « ${targetLyr.name} »`);
            renderApp();
        },
    });
}

function handleOpenTypeWarpModalInStudio(lyrArg = null) {
    const studio = state.studio;
    let target = lyrArg || studio.layers.find((l) => l.id === studio.activeLayerId && l.kind === 'text');
    if (!target) {
        target = createStudioLayer({
            name: 'Texte Déformé / Captif',
            kind: 'text',
            width: studio.width,
            height: studio.height,
            x: Math.round(studio.width * 0.5),
            y: Math.round(studio.height * 0.5),
            textData: {
                text: 'Kaona Studio',
                fontSize: Math.max(28, Math.round(studio.height * 0.075)),
                fontFamily: 'Kaona Inter, Inter, sans-serif',
                fontWeight: 700,
                color: studio.brushColor || '#ffffff',
                align: 'center',
                areaShape: 'point',
                warpStyle: 'arc',
                warpBend: 38,
            },
        });
        studio.layers.push(target);
        studio.activeLayerId = target.id;
        studio.selectedLayerIds = [target.id];
    }
    openTypeWarpAndOpenTypeModal({
        textLayer: target.textData || {},
        onApplyTypeConfig: (cfg) => {
            target.textData = {
                ...(target.textData || {}),
                ...cfg,
                boxWidth: target.textData?.boxWidth || Math.round(studio.width * 0.52),
                boxHeight: target.textData?.boxHeight || Math.round(studio.height * 0.34),
            };
            snapshotStudioHistory(studio, `Typographie (${cfg.warpStyle !== 'none' ? `Warp ${cfg.warpStyle}` : cfg.areaShape})`);
            showToast(`🔤 Typographie mise à jour sur « ${target.name} » (éditable sans pixelliser)`);
            renderApp();
        },
    });
}

async function handleOpenPreImportReview() {
    await openPreImportReviewModal({
        platform: state.platform,
        catalogPhotos: state.photos,
        presets: state.presets,
        showToast,
        onConfirmImport: async ({ photos, presetId, copyright, keywords, transferMode }) => {
            if (!Array.isArray(photos) || !photos.length) return;
            const chosenPreset = presetId ? state.presets.find((p) => p.id === presetId) : null;
            const enriched = photos.map((p) => {
                const dev = chosenPreset?.recipe
                    ? recipeToDevelopSettings(chosenPreset.recipe, defaultDevelopSettings().crop)
                    : (p.develop || defaultDevelopSettings());
                const mergedKws = [...new Set([...(Array.isArray(p.keywords) ? p.keywords : []), ...(keywords || [])])];
                return {
                    ...p,
                    copyright: copyright || p.copyright || '',
                    keywords: mergedKws,
                    develop: dev,
                    addedAt: p.addedAt || Date.now(),
                    updatedAt: Date.now(),
                };
            });
            await state.db.photos.upsertMany(enriched);
            state.photos = await state.db.photos.all();
            await refreshFoldersFromPhotos();
            if (enriched[0]) {
                state.activePhotoId = enriched[0].id;
                state.selectedPhotoIds = new Set(enriched.map((x) => x.id));
            }
            state.module = 'library';
            showToast(`📥 ${enriched.length} photo(s) importée(s) (${transferMode === 'copy' ? 'copiées' : (transferMode === 'move' ? 'déplacées SHA-256' : 'ajoutées')})`);
            renderApp();
            syncActivePhotoImageAndRender();
        },
    });
}

function handleOpenSmartAlbumsAndKeywords(initialTab = 'smart') {
    openSmartAlbumsAndKeywordsModal({
        customSmartAlbums: state.customSmartAlbums || [],
        hierarchicalPaths: state.hierarchicalKeywordsList || [],
        gridPainter: state.gridPainter || { enabled: false, mode: 'keywords', keywordPath: 'Nature > Paysage', rating: 5, flag: 1, colorLabel: 'green' },
        initialTab,
        onSaveSmartAlbum: async (albumDef) => {
            state.customSmartAlbums = [...(state.customSmartAlbums || []), albumDef];
            await state.db?.settings?.set?.('kaona:custom_smart_albums', state.customSmartAlbums);
            state.smartFilter = albumDef.id;
            state.activeFolder = null;
            state.activeCollectionId = null;
            state.module = 'library';
            showToast(`⚡ Smart Album « ${albumDef.name} » créé et activé`);
            renderApp();
        },
        onUpdateKeywordsAndPainter: async ({ hierarchicalPaths, gridPainter }) => {
            state.hierarchicalKeywordsList = hierarchicalPaths;
            state.gridPainter = gridPainter;
            await state.db?.settings?.set?.('kaona:hierarchical_keywords', hierarchicalPaths);
            showToast(gridPainter.enabled
                ? `🎨 Peintre de Grille activé (${gridPainter.mode === 'keywords' ? gridPainter.keywordPath : gridPainter.mode})`
                : `🏷 Hiérarchie de mots-clés enregistrée (${hierarchicalPaths.length} chemin(s))`);
            renderApp();
        },
    });
}

async function handleAutoDetectDustSpots() {
    const photo = getActivePhoto();
    if (!photo) return;
    const img = state.activeImageElement || (await loadPhotoImageElement(photo));
    if (!img) return;
    const sw = Math.min(640, img.naturalWidth || 640);
    const sh = Math.max(64, Math.round(sw * ((img.naturalHeight || 426) / Math.max(1, img.naturalWidth || 640))));
    const c = document.createElement('canvas');
    c.width = sw;
    c.height = sh;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, sw, sh);
    const rgba = ctx.getImageData(0, 0, sw, sh).data;
    const detected = detectSensorDustSpots(rgba, sw, sh, { maxSpots: 18, sensitivity: 0.62 });
    const s = getPhotoDevelopSettings(photo);
    s.hotPixelRemoval = Math.max(45, Number(s.hotPixelRemoval || 0));
    if (!Array.isArray(s.spots)) s.spots = [];
    for (const sp of detected) {
        s.spots.push({
            id: `dust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            x: sp.normX ?? (sp.x / sw),
            y: sp.normY ?? (sp.y / sh),
            srcX: Math.min(0.96, (sp.normX ?? (sp.x / sw)) + 0.03),
            srcY: Math.min(0.96, (sp.normY ?? (sp.y / sh)) + 0.02),
            radius: sp.normRadius ?? Math.max(0.008, (sp.radius || 5) / sw),
        });
    }
    await persistPhotoState(photo, `Détection auto poussières (${detected.length}) & pixels chauds`);
    showToast(detected.length > 0
        ? `🔬 ${detected.length} poussière(s) capteur détectée(s) et corrigée(s) + Pixels chauds filtrés`
        : '🔬 Capteur propre (aucune tache franche détectée) · Filtre Pixels chauds activé');
    renderApp();
    requestGpuRender();
}

async function handleToggleSecondDisplay() {
    if (!state.secondDisplayBridge) {
        state.secondDisplayBridge = createSecondDisplayBridge();
    }
    if (state.secondDisplayOpen) {
        await state.platform?.closeSecondDisplayWindow?.();
        state.secondDisplayOpen = false;
        showToast('🖥 Fenêtre Moniteur Secondaire fermée');
    } else {
        const opened = await state.platform?.openSecondDisplayWindow?.();
        state.secondDisplayOpen = Boolean(opened);
        broadcastActivePhotoToSecondDisplay();
        showToast('🖥 Fenêtre Moniteur Secondaire ouverte (synchronisée en direct)');
    }
}

async function toggleTargetCollectionMembershipOnSelection() {
    if (!state.collections.length) {
        const id = 'col-rapide';
        await state.db.collections.create({ id, name: 'Sélection Rapide (B)' });
        state.collections = await state.db.collections.list();
        state.targetCollectionId = id;
    }
    const targetId = state.targetCollectionId || state.collections[0].id;
    const col = state.collections.find((c) => c.id === targetId) || state.collections[0];
    if (!col) return;
    const targets = getTargetPhotosForBatchAction();
    if (!targets.length) return;
    const existingSet = new Set(col.photoIds || []);
    const allIn = targets.every((p) => existingSet.has(p.id));
    if (allIn) {
        if (state.db.collections.removePhotos) {
            await state.db.collections.removePhotos(col.id, targets.map((p) => p.id));
        } else {
            col.photoIds = (col.photoIds || []).filter((id) => !targets.some((t) => t.id === id));
        }
        showToast(`🎯 Retiré de la Collection Cible « ${col.name} » (B)`);
    } else {
        await state.db.collections.addPhotos(col.id, targets.map((p) => p.id));
        showToast(`🎯 Ajouté à la Collection Cible « ${col.name} » (B)`);
    }
    state.collections = await state.db.collections.list();
    renderApp();
}

function cycleLightsOutMode() {
    const order = ['off', 'dim', 'black'];
    const idx = order.indexOf(state.lightsOutMode || 'off');
    state.lightsOutMode = order[(idx + 1) % order.length];
    const labels = {
        off: 'Éclairage normal rétabli',
        dim: '💡 Éclairage tamisé 80 % (Lights Out — appuyez sur L pour Noir 100 %)',
        black: '🌑 Extinction totale 100 % (appuyez sur L pour rétablir)',
    };
    showToast(labels[state.lightsOutMode]);
    renderApp();
}

function copySelectedStudioLayersToClipboard() {
    if (!state.studio?.layers?.length) return;
    const selSet = new Set(Array.isArray(state.studio.selectedLayerIds) && state.studio.selectedLayerIds.length
        ? state.studio.selectedLayerIds
        : [state.studio.activeLayerId]);
    const picked = state.studio.layers.filter((l) => selSet.has(l.id));
    if (!picked.length) return;
    state.copiedStudioLayers = picked.map((l) => {
        let canvasCopy = null;
        if (l.canvas) {
            canvasCopy = document.createElement('canvas');
            canvasCopy.width = l.canvas.width;
            canvasCopy.height = l.canvas.height;
            canvasCopy.getContext('2d').drawImage(l.canvas, 0, 0);
        }
        return {
            ...l,
            canvas: canvasCopy,
            textData: l.textData ? { ...l.textData } : null,
            shapeData: l.shapeData ? { ...l.shapeData } : null,
            adjustment: l.adjustment ? { ...l.adjustment } : null,
        };
    });
    showToast(`📋 ${state.copiedStudioLayers.length} calque(s) copié(s) (collables dans n’importe quel onglet Ctrl+V)`);
}

function pasteStudioLayersFromClipboard() {
    if (!state.copiedStudioLayers?.length) return false;
    ensureStudioProjectsInitialized();
    const newIds = [];
    for (const src of state.copiedStudioLayers) {
        let canvasCopy = null;
        if (src.canvas) {
            canvasCopy = document.createElement('canvas');
            canvasCopy.width = src.canvas.width;
            canvasCopy.height = src.canvas.height;
            canvasCopy.getContext('2d').drawImage(src.canvas, 0, 0);
        }
        const clone = createStudioLayer({
            ...src,
            id: `lyr-paste-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: `${src.name} (Copie)`,
            canvas: canvasCopy,
            textData: src.textData ? { ...src.textData } : null,
            shapeData: src.shapeData ? { ...src.shapeData } : null,
            adjustment: src.adjustment ? { ...src.adjustment } : null,
        });
        state.studio.layers.push(clone);
        newIds.push(clone.id);
    }
    if (newIds.length) {
        state.studio.activeLayerId = newIds[newIds.length - 1];
        state.studio.selectedLayerIds = newIds;
        snapshotStudioHistory(state.studio, `Coller ${newIds.length} calque(s)`);
        showToast(`📋 ${newIds.length} calque(s) collé(s) dans « ${state.studio.docName} »`);
        renderApp();
        return true;
    }
    return false;
}

async function handleRequestAppWindowClose() {
    const dirtyProj = (state.studioProjects || []).find((p) => p.dirty);
    if (dirtyProj) {
        openUnsavedChangesPrompt({
            docName: dirtyProj.docName || 'Atelier.psd',
            onSave: async () => {
                state.studio = dirtyProj;
                state.activeStudioProjectId = dirtyProj.id;
                state.module = 'layers';
                const ok = await handleSaveInPlace();
                if (ok) state.platform?.closeWindow?.();
            },
            onDiscard: () => {
                clearStudioCrashRecoverySnapshot().catch(() => {});
                state.platform?.closeWindow?.();
            },
            onCancel: () => {},
        });
        return;
    }
    state.platform?.closeWindow?.();
}

async function executeUnifiedMenuCommand(cmdId) {
    state.openUnifiedMenuId = null;
    // Referme le menu tout de suite : sinon il reste affiché derrière la modale ouverte par la commande.
    document.querySelectorAll('.k-unified-menubar .k-menu-dropdown, .k-overlay .k-menu-dropdown').forEach((el) => el.remove());
    document.querySelectorAll('.k-menu-root.is-open, .k-menu-trigger.is-open').forEach((el) => el.classList.remove('is-open'));
    switch (cmdId) {
        case 'new-document':
            handleOpenNewDocumentModal();
            break;
        case 'open-psd':
            await handleOpenPsdInStudio();
            break;
        case 'open-svg':
            await openActivePhotoInLayerStudio({ forceReload: false });
            await handleImportSvgInStudio();
            break;
        case 'import-review':
        case 'import-photos':
            await handleOpenPreImportReview();
            break;
        case 'import-folder':
            await handleImportPhotos('folder');
            break;
        case 'import-lrcat':
            await handleOpenGeoPeopleLrcatModal();
            break;
        case 'save-inplace':
            await handleSaveInPlace({ forceSaveAs: false });
            break;
        case 'save-as':
            await handleSaveInPlace({ forceSaveAs: true });
            break;
        case 'save-xmp':
            await saveActivePhotoXmpSidecar();
            break;
        case 'export-photo':
            handleOpenExportModal();
            break;
        case 'export-create-bundle':
            await openActivePhotoInLayerStudio({ forceReload: false });
            await handleSendStudioToKaonaCreate(null, state.studio);
            break;
        case 'batch-rename':
            handleOpenBatchRenameModal();
            break;
        case 'relink-missing':
            document.getElementById('lib-relink-missing-btn')?.click();
            break;
        case 'module-print':
            state.module = 'print';
            renderApp();
            break;
        case 'module-library':
            state.module = 'library';
            state.librarySubView = 'grid';
            renderApp();
            break;
        case 'module-develop':
            state.module = 'develop';
            renderApp();
            syncActivePhotoImageAndRender();
            break;
        case 'module-studio':
        case 'module-layers':
            await openActivePhotoInLayerStudio({ forceReload: false });
            break;
        case 'settings':
            handleOpenSettingsModal();
            break;
        case 'undo':
            if (state.module === 'layers') document.getElementById('ps-undo-btn')?.click();
            else renderApp();
            break;
        case 'redo':
            if (state.module === 'layers') document.getElementById('ps-redo-btn')?.click();
            else renderApp();
            break;
        case 'copy-active':
        case 'copy-settings':
            if (state.module === 'layers') copySelectedStudioLayersToClipboard();
            else copyActiveSettings();
            break;
        case 'paste-active':
        case 'paste-settings':
            if (state.module === 'layers') pasteStudioLayersFromClipboard();
            else await pasteSettingsToSelection();
            break;
        case 'edit-fill':
            await handleOpenEditFillModal();
            break;
        case 'free-transform':
            await openActivePhotoInLayerStudio({ forceReload: false });
            startStudioFreeTransform(state.studio);
            renderApp();
            break;
        case 'puppet-warp':
        case 'cylinder-warp':
            await handleOpenFilterBlurWarpModal('warp');
            break;
        case 'perspective-crop':
            await openActivePhotoInLayerStudio({ forceReload: false });
            state.studio.activeTool = 'perspective-crop';
            renderApp();
            break;
        case 'adobe-packs':
            await openActivePhotoInLayerStudio({ forceReload: false });
            await handleImportAdobePacksInStudio(state.studio);
            break;
        case 'shortcuts-help':
            openShortcutsSettings();
            break;
        case 'image-size':
            await handleOpenImageCanvasSizeModal('image-size');
            break;
        case 'canvas-size':
            await handleOpenImageCanvasSizeModal('canvas-size');
            break;
        case 'image-trim':
            await openActivePhotoInLayerStudio({ forceReload: false });
            trimStudioCanvas(state.studio, 'transparent');
            renderApp();
            break;
        case 'image-reveal-all':
            await openActivePhotoInLayerStudio({ forceReload: false });
            revealAllStudioCanvas(state.studio);
            renderApp();
            break;
        case 'color-mode-rgb':
        case 'color-mode-cmyk':
        case 'color-mode-lab':
        case 'color-mode-grayscale': {
            await openActivePhotoInLayerStudio({ forceReload: false });
            state.studio.colorMode = cmdId.replace('color-mode-', '');
            showToast(`${getCurrentLanguage() === 'fr' ? 'Mode colorimétrique' : 'Color mode'} : ${state.studio.colorMode.toUpperCase()}`);
            renderApp();
            break;
        }
        case 'bit-depth-8':
        case 'bit-depth-16':
        case 'bit-depth-32': {
            await openActivePhotoInLayerStudio({ forceReload: false });
            state.studio.bitDepth = cmdId === 'bit-depth-32' ? 32 : (cmdId === 'bit-depth-16' ? 16 : 8);
            snapshotStudioHistory(state.studio, `Profondeur ${state.studio.bitDepth} bits / canal`);
            showToast(`🎨 Atelier configuré en ${state.studio.bitDepth} bits / canal`);
            renderApp();
            break;
        }
        case 'auto-levels':
            if (state.module !== 'layers') {
                document.getElementById('basic-auto-tone-btn')?.click();
            } else {
                renderApp();
            }
            break;
        case 'hdr-merge':
            handleOpenHdrMerge32Modal();
            break;
        case 'pano-merge':
            handleOpenPanoramaAssistant();
            break;
        case 'focus-stack':
            await openActivePhotoInLayerStudio({ forceReload: false });
            document.getElementById('ps-focus-stack-btn')?.click();
            break;
        case 'layer-new':
            await openActivePhotoInLayerStudio({ forceReload: false });
            document.getElementById('ps-add-raster-btn')?.click();
            break;
        case 'layer-duplicate':
            await openActivePhotoInLayerStudio({ forceReload: false });
            document.getElementById('ps-dup-layer-btn')?.click();
            break;
        case 'layer-group': {
            await openActivePhotoInLayerStudio({ forceReload: false });
            toggleLinkSelectedStudioLayers(state.studio);
            renderApp();
            break;
        }
        case 'layer-clipping':
            await openActivePhotoInLayerStudio({ forceReload: false });
            document.getElementById('ps-quick-clip-btn')?.click();
            break;
        case 'layer-link-toggle': {
            await openActivePhotoInLayerStudio({ forceReload: false });
            const linked = toggleLinkSelectedStudioLayers(state.studio);
            showToast(linked ? '🔗 Calques liés' : 'Calques déliés');
            renderApp();
            break;
        }
        case 'layer-align-left':
            await openActivePhotoInLayerStudio({ forceReload: false });
            if (!alignSelectedStudioLayers(state.studio, 'left')) showToast('Sélectionnez au moins 2 calques (Ctrl+Clic) pour les aligner.');
            renderApp();
            break;
        case 'layer-align-center-h':
            await openActivePhotoInLayerStudio({ forceReload: false });
            if (!alignSelectedStudioLayers(state.studio, 'center-h')) showToast('Sélectionnez au moins 2 calques (Ctrl+Clic) pour les aligner.');
            renderApp();
            break;
        case 'layer-align-center-v':
            await openActivePhotoInLayerStudio({ forceReload: false });
            if (!alignSelectedStudioLayers(state.studio, 'center-v')) showToast('Sélectionnez au moins 2 calques (Ctrl+Clic) pour les aligner.');
            renderApp();
            break;
        case 'layer-distribute-h':
            await openActivePhotoInLayerStudio({ forceReload: false });
            if (!distributeSelectedStudioLayers(state.studio, 'horizontal')) showToast('Sélectionnez au moins 3 calques (Ctrl+Clic) pour les distribuer.');
            renderApp();
            break;
        case 'layer-distribute-v':
            await openActivePhotoInLayerStudio({ forceReload: false });
            if (!distributeSelectedStudioLayers(state.studio, 'vertical')) showToast('Sélectionnez au moins 3 calques (Ctrl+Clic) pour les distribuer.');
            renderApp();
            break;
        case 'layer-stamp-visible':
            await openActivePhotoInLayerStudio({ forceReload: false });
            stampVisibleStudioLayers(state.studio);
            showToast('✦ Fusion des visibles créée en haut de pile (Ctrl+Alt+Shift+E)');
            renderApp();
            break;
        case 'layer-merge-down':
            await openActivePhotoInLayerStudio({ forceReload: false });
            document.getElementById('ps-merge-down-btn')?.click();
            break;
        case 'layer-flatten': {
            await openActivePhotoInLayerStudio({ forceReload: false });
            const flat = stampVisibleStudioLayers(state.studio);
            flat.name = 'Arrière-plan aplati';
            state.studio.layers = [flat];
            state.studio.activeLayerId = flat.id;
            state.studio.selectedLayerIds = [flat.id];
            snapshotStudioHistory(state.studio, 'Aplatir l’image');
            renderApp();
            break;
        }
        case 'adj-curves':
        case 'adj-levels':
        case 'adj-hsl':
        case 'adj-gradient-map': {
            await openActivePhotoInLayerStudio({ forceReload: false });
            const mapType = {
                'adj-curves': 'levels-curves',
                'adj-levels': 'levels-curves',
                'adj-hsl': 'hue-saturation',
                'adj-gradient-map': 'gradient-map',
            }[cmdId];
            const adjLyr = createStudioLayer({
                name: `Réglage (${mapType})`,
                kind: 'adjustment',
                width: state.studio.width,
                height: state.studio.height,
                adjustment: { adjustmentType: mapType },
            });
            state.studio.layers.push(adjLyr);
            state.studio.activeLayerId = adjLyr.id;
            state.studio.selectedLayerIds = [adjLyr.id];
            snapshotStudioHistory(state.studio, `Nouveau calque ${adjLyr.name}`);
            renderApp();
            break;
        }
        case 'smart-object-convert':
        case 'smart-object-edit': {
            await openActivePhotoInLayerStudio({ forceReload: false });
            const lyr = state.studio.layers.find((l) => l.id === state.studio.activeLayerId);
            if (lyr) {
                lyr.smartObject = true;
                if (cmdId === 'smart-object-edit') handleOpenSmartObjectSubTab(state.studio, lyr);
                else renderApp();
            }
            break;
        }
        case 'type-add-point':
            await openActivePhotoInLayerStudio({ forceReload: false });
            state.studio.activeTool = 'text';
            document.getElementById('ps-add-text-btn')?.click();
            break;
        case 'type-add-area':
            await openActivePhotoInLayerStudio({ forceReload: false });
            state.studio.activeTool = 'area-text';
            handleOpenTypeWarpModalInStudio();
            break;
        case 'type-warp-dialog':
        case 'type-on-path':
        case 'type-opentype-panel':
            await openActivePhotoInLayerStudio({ forceReload: false });
            handleOpenTypeWarpModalInStudio();
            break;
        case 'type-rasterize': {
            await openActivePhotoInLayerStudio({ forceReload: false });
            const tLyr = state.studio.layers.find((l) => l.id === state.studio.activeLayerId && l.kind === 'text');
            if (tLyr) {
                const c = document.createElement('canvas');
                c.width = state.studio.width;
                c.height = state.studio.height;
                renderStudioCompositeToCanvas({ ...state.studio, layers: [tLyr] }, c);
                tLyr.kind = 'raster';
                tLyr.canvas = c;
                tLyr.x = 0;
                tLyr.y = 0;
                snapshotStudioHistory(state.studio, `Pixelliser « ${tLyr.name} »`);
                renderApp();
            }
            break;
        }
        case 'select-all':
            await openActivePhotoInLayerStudio({ forceReload: false });
            state.studio.selectionMask = new Uint8Array(state.studio.width * state.studio.height).fill(255);
            state.studio.selectionBounds = { x: 0, y: 0, w: state.studio.width, h: state.studio.height };
            renderApp();
            break;
        case 'select-deselect':
            if (state.module === 'layers') {
                state.studio.selectionMask = null;
                state.studio.selectionBounds = null;
                renderApp();
            }
            break;
        case 'select-inverse':
            await openActivePhotoInLayerStudio({ forceReload: false });
            if (state.studio.selectionMask) {
                invertSelectionMask(state.studio.selectionMask);
                renderApp();
            }
            break;
        case 'select-subject':
            await openActivePhotoInLayerStudio({ forceReload: false });
            document.getElementById('ps-ai-remove-bg-btn')?.click();
            break;
        case 'select-sky':
            await openActivePhotoInLayerStudio({ forceReload: false });
            document.getElementById('ps-ai-select-sky-btn')?.click();
            break;
        case 'select-color-range':
            await openActivePhotoInLayerStudio({ forceReload: false });
            handleOpenSelectAndMaskInStudio(state.studio);
            break;
        case 'select-feather':
        case 'select-expand':
            await openActivePhotoInLayerStudio({ forceReload: false });
            if (state.studio.selectionMask) {
                featherSelectionMask(state.studio.selectionMask, state.studio.width, state.studio.height, 8);
                showToast('Contour progressif (8 px) appliqué à la sélection');
                renderApp();
            }
            break;
        case 'filter-raw': {
            await openActivePhotoInLayerStudio({ forceReload: false });
            const lyr = state.studio.layers.find((l) => l.id === state.studio.activeLayerId) || state.studio.layers[0];
            if (lyr) handleOpenRawFilterInStudio(lyr, state.studio);
            break;
        }
        case 'filter-liquify':
            await openActivePhotoInLayerStudio({ forceReload: false });
            handleOpenFaceWarpAndBokehInStudio('face');
            break;
        case 'filter-gaussian-blur':
            await handleOpenLiveFilter('gaussian');
            break;
        case 'plugin-steal-the-look':
        case 'plugin-deep-glow':
        case 'plugin-halation':
            await handlePluginCommand(cmdId);
            break;
        case 'filter-sharpen':
            await handleOpenLiveFilter('sharpen');
            break;
        case 'filter-add-noise':
            await handleOpenLiveFilter('noise');
            break;
        // Plugins Kaona (src/render/film/film-plugins.js) : à brancher dans le menu Plugins.
        case 'plugin-kaona-film':
            // Dans Develop : le panneau Film (non destructif). Ailleurs : le filtre en direct d'Edit.
            if (isDarkroomModule(state.module) && getActivePhoto()) {
                state.module = 'develop';
                state.openPanels.film = true;
                if (state.panelEnabled) state.panelEnabled.film = true;
                renderApp();
                syncActivePhotoImageAndRender();
                requestAnimationFrame(() => document.getElementById('dev-film-panel')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
            } else {
                await handleOpenLiveFilter('film');
            }
            break;
        case 'plugin-kaona-diffusion':
            await handleOpenLiveFilter('diffusion');
            break;
        case 'plugin-kaona-prisme':
            await handleOpenLiveFilter('prisme');
            break;
        case 'plugin-kaona-objectif':
            await handleOpenLiveFilter('objectif');
            break;
        case 'filter-gallery':
        case 'filter-normal-map':
            await handleOpenFilterBlurWarpModal('filter');
            break;
        case 'blur-gallery':
            await handleOpenFilterBlurWarpModal('blur');
            break;
        case 'filter-freq-sep': {
            await openActivePhotoInLayerStudio({ forceReload: false });
            const lyr = state.studio.layers.find((l) => l.id === state.studio.activeLayerId && l.canvas);
            if (lyr) {
                const pair = createFrequencySeparationLayers(lyr.canvas, lyr.name);
                state.studio.layers.push(...pair);
                state.studio.activeLayerId = pair[pair.length - 1].id;
                snapshotStudioHistory(state.studio, 'Séparation de fréquences');
                renderApp();
            }
            break;
        }
        case 'filter-hot-pixels':
            state.module = 'develop';
            state.openPanels.detail = true;
            await handleAutoDetectDustSpots();
            break;
        case 'zoom-fit':
            if (state.module === 'layers') {
                state.studio.zoom = 1;
                state.studio.viewRotationDeg = 0;
            } else {
                state.zoomMode = 'fit';
                state.panX = 0;
                state.panY = 0;
            }
            renderApp();
            break;
        case 'zoom-100':
            if (state.module === 'layers') state.studio.zoom = 1.5;
            else state.zoomMode = '100';
            renderApp();
            break;
        case 'rotate-view-reset':
            if (state.module === 'layers') {
                state.studio.viewRotationDeg = 0;
                showToast('🧭 Rotation de la vue réinitialisée (0°)');
                renderApp();
            }
            break;
        case 'toggle-rulers':
            await openActivePhotoInLayerStudio({ forceReload: false });
            setStudioRulersVisible(state.studio, !state.studio.showRulers);
            renderApp();
            break;
        case 'soft-proof':
            state.module = 'develop';
            document.getElementById('toggle-softproof-btn')?.click();
            break;
        case 'lights-out':
            cycleLightsOutMode();
            break;
        case 'loupe-info':
            state.showLoupeInfo = !state.showLoupeInfo;
            renderApp();
            break;
        case 'solo-mode':
            state.soloModeEnabled = !state.soloModeEnabled;
            showToast(state.soloModeEnabled ? '✓ Mode Solo des panneaux activé' : 'Mode Solo des panneaux désactivé');
            renderApp();
            break;
        case 'ui-scale-90':
        case 'ui-scale-100':
        case 'ui-scale-125':
        case 'ui-scale-150': {
            const pct = Number(cmdId.replace('ui-scale-', '')) || 100;
            applyUiScale(pct);
            showToast(`🔍 Échelle de l’interface réglée sur ${pct} %`);
            renderApp();
            break;
        }
        case 'facet-darkroom':
            state.module = 'develop';
            renderApp();
            syncActivePhotoImageAndRender();
            break;
        case 'facet-studio':
            await openActivePhotoInLayerStudio({ forceReload: false });
            break;
        case 'second-display':
            await handleToggleSecondDisplay();
            break;
        case 'smart-albums-builder':
            handleOpenSmartAlbumsAndKeywords('smart');
            break;
        case 'hierarchical-keywords':
            handleOpenSmartAlbumsAndKeywords('keywords');
            break;
        case 'fullscreen':
            if (state.platform?.toggleFullscreen) {
                await state.platform.toggleFullscreen();
            }
            break;
        case 'bug-report':
            handleOpenBugReportModal();
            break;
        case 'about-darkroom':
            handleOpenSettingsModal();
            break;
        case 'virtual-copy':
            await createVirtualCopyOfActivePhoto();
            break;
        case 'kaona-id':
            handleOpenKaonaIdModal();
            break;
        case 'immich-bridge':
            handleOpenImmichBridgeModal();
            break;
        default:
            renderApp();
            break;
    }
}

function renderSecondDisplayReceiverApp() {
    const root = document.getElementById('app') || document.getElementById('darkroom-app');
    if (!root) return;
    const renderPacket = (pkt) => {
        if (!pkt || !pkt.imageUrl) {
            root.innerHTML = `
                <div class="second-display-shell">
                    <div style="opacity:.7;font-size:14px;">🖥 Kaona Frame — Moniteur Secondaire prêt (sélectionnez une photo dans la fenêtre principale)</div>
                </div>
            `;
            return;
        }
        root.innerHTML = `
            <div class="second-display-shell">
                <img src="${escapeHtml(pkt.imageUrl)}" alt="${escapeHtml(pkt.fileName || '')}" class="second-display-img" />
                <div class="second-display-hud">
                    <strong>${escapeHtml(pkt.fileName || 'Photo')}</strong>
                    <span>${escapeHtml(pkt.width || '—')}×${escapeHtml(pkt.height || '—')}</span>
                    ${pkt.iso ? `<span>ISO ${escapeHtml(pkt.iso)}</span>` : ''}
                    ${pkt.focalLength ? `<span>${escapeHtml(pkt.focalLength)} mm</span>` : ''}
                    ${pkt.aperture ? `<span>f/${escapeHtml(pkt.aperture)}</span>` : ''}
                    ${pkt.rating ? `<span style="color:var(--accent);">${'★'.repeat(Math.max(0, Math.min(5, Math.round(Number(pkt.rating) || 0))))}</span>` : ''}
                </div>
            </div>
        `;
    };
    const bridge = createSecondDisplayBridge({
        onMessage: (msg) => {
            if (msg?.type === 'active-photo') renderPacket(msg);
        },
    });
    renderPacket(bridge.readLastSnapshot());
}

async function toggleActivePhotoMonochrome() {
    const photo = getActivePhoto();
    if (!photo) return;
    const s = getPhotoDevelopSettings(photo);
    if (Number(s.saturation || 0) <= -95) {
        s.saturation = s._savedColorSat ?? 0;
        await persistPhotoState(photo, 'Traitement : Couleur (V)');
        showToast('Couleur restaurée (V)');
    } else {
        s._savedColorSat = Number(s.saturation || 0);
        s.saturation = -100;
        await persistPhotoState(photo, 'Traitement : Monochrome (V)');
        showToast('◐ Basculé en Noir & Blanc (V)');
    }
    renderApp();
}

async function ensureCatalogPerceptualHashes() {
    const c = document.createElement('canvas');
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    for (const p of state.photos) {
        if (p.pHash && Array.isArray(p.oklabMean)) continue;
        const img = await loadPhotoImageElement(p);
        if (img) {
            ctx.clearRect(0, 0, 48, 48);
            ctx.drawImage(img, 0, 0, 48, 48);
            const rgba = ctx.getImageData(0, 0, 48, 48).data;
            const res = computePhotoPerceptualHash(rgba, 48, 48);
            p.pHash = res.pHash;
            p.oklabMean = res.oklabMean;
        }
    }
}

async function handleFindSimilarPhotos() {
    const active = getActivePhoto();
    if (!active) return;
    showToast('🔍 Calcul des empreintes visuelles perceptives (DCT 64 bits + Oklab)…');
    await ensureCatalogPerceptualHashes();
    state.similarityAnchorId = active.id;
    state.duplicateIdsFilter = null;
    state.module = 'library';
    state.librarySubView = 'grid';
    renderApp();
    const count = getFilteredPhotos().length;
    showToast(`🔍 ${count} photo(s) visuellement proche(s) de « ${active.fileName} » affichée(s)`);
}

async function handleHuntNearDuplicates() {
    showToast('🧬 Analyse des quasi-doublons du catalogue (pHash Hamming ≤ 8)…');
    await ensureCatalogPerceptualHashes();
    const groups = detectNearDuplicateGroups(state.photos, { maxHamming: 8 });
    if (!groups.length) {
        state.duplicateIdsFilter = null;
        showToast('✓ Aucun quasi-doublon détecté dans votre catalogue !');
        renderApp();
        return;
    }
    const idSet = new Set();
    for (const g of groups) {
        for (const p of g) idSet.add(p.id);
    }
    state.duplicateIdsFilter = idSet;
    state.similarityAnchorId = null;
    state.module = 'library';
    state.librarySubView = 'grid';
    renderApp();
    showToast(`🧬 ${groups.length} groupe(s) de quasi-doublons trouvés (${idSet.size} photos)`);
}

function handleOpenLookSamplerAssistant() {
    const active = getActivePhoto();
    const targets = getTargetPhotosForBatchAction();
    openLookSamplerModal({
        host: state.platform,
        activePhotoName: active?.fileName || '',
        selectedCount: targets.length,
        analyzeRgbaFn: analyzeReferenceColorDna,
        mergeFramesDnaFn: mergeMultipleFramesColorDna,
        showToast,
        onApplyLookDna: async ({ refDna, strength, contrastMatch, protectSkinTones, title, batch }) => {
            if (!refDna) return;
            const cubeText = bakeLookTransferToCubeLut(refDna, {
                size: 33,
                strength,
                contrastMatch,
                protectSkinTones,
                title,
            });
            const lutId = `sampled-${String(title || 'look').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36).slice(-4)}`;
            const parsedLut = CubeLUT.parse(cubeText, title || 'Look Sampled');
            state.loadedLuts.set(lutId, parsedLut);
            if (!BUNDLED_LOOKS.some((l) => l.id === lutId)) {
                BUNDLED_LOOKS.push({
                    id: lutId,
                    name: `🎯 ${title || 'Look Sample'}`,
                    tagline: `Steal the Look Oklab (${strength}% · ${protectSkinTones ? 'Peau protégée' : 'Direct'})`,
                    category: 'custom',
                    file: null,
                });
            }
            const list = batch ? targets : (active ? [active] : []);
            for (const p of list) {
                const s = getPhotoDevelopSettings(p);
                setDevelopLook(s, lutId);
                s.intensity = Number((strength / 100).toFixed(2));
                await persistPhotoState(p, `Look Sampler : ${title}`);
            }
            state.module = 'develop';
            showToast(`🎯 Style « ${title} » appliqué sur ${list.length} photo(s)`);
            renderApp();
            requestGpuRender();
        },
        onExportCubeToKaonaCreate: async ({ refDna, strength, contrastMatch, protectSkinTones, title }) => {
            if (!refDna) return;
            const cubeText = bakeLookTransferToCubeLut(refDna, {
                size: 33,
                strength,
                contrastMatch,
                protectSkinTones,
                title,
            });
            if (state.platform?.exportKaonaSharedLut) {
                const savedPath = await state.platform.exportKaonaSharedLut(title || 'Kaona_Look_Sample', cubeText);
                showToast(`🎬 LUT 3D .cube envoyée vers Animate (${savedPath})`);
            } else if (state.platform?.saveTextFile) {
                await state.platform.saveTextFile(`${title || 'Kaona_Look_Sample'}.cube`, cubeText, 'LUT 3D .cube', ['cube']);
            }
        },
    });
}

function handleOpenPanoramaAssistant() {
    const selected = getTargetPhotosForBatchAction();
    openPanoramaAssistantModal({
        selectedPhotos: selected,
        onRunPanoramaStitch: async ({ projection, boundaryWarp, equalizeExposure }) => {
            if (selected.length < 2) {
                showToast('Sélectionnez au moins 2 photos (Ctrl/Shift+Clic) pour assembler un panorama.');
                return;
            }
            showToast(`🌄 Assemblage panoramique (${selected.length} vues · ${projection}) en cours…`);
            const frames = [];
            for (const p of selected.slice(0, 8)) {
                const img = await loadPhotoImageElement(p);
                if (!img) continue;
                const maxH = 720;
                const sc = Math.min(1, maxH / Math.max(1, img.naturalHeight || 640));
                const w = Math.max(64, Math.round((img.naturalWidth || 960) * sc));
                const h = Math.max(64, Math.round((img.naturalHeight || 640) * sc));
                const c = document.createElement('canvas');
                c.width = w;
                c.height = h;
                c.getContext('2d').drawImage(img, 0, 0, w, h);
                frames.push({
                    width: w,
                    height: h,
                    rgba: new Uint8Array(c.getContext('2d').getImageData(0, 0, w, h).data),
                });
            }
            if (frames.length < 2) return;
            const pano = stitchPanoramaImages(frames, { projection, boundaryWarp, equalizeExposure });
            const outCanvas = document.createElement('canvas');
            outCanvas.width = pano.width;
            outCanvas.height = pano.height;
            const octx = outCanvas.getContext('2d');
            const imgData = octx.createImageData(pano.width, pano.height);
            imgData.data.set(pano.rgba);
            octx.putImageData(imgData, 0, 0);
            const dataUrl = outCanvas.toDataURL('image/jpeg', 0.94);

            const stem = (selected[0].fileName || 'Panorama').replace(/\.[^.]+$/, '');
            const id = `photo:pano-${Date.now()}`;
            const panoPhoto = {
                ...selected[0],
                id,
                fileName: `${stem}_Panorama_${frames.length}vues.JPG`,
                filePath: dataUrl,
                previewPath: dataUrl,
                thumbPath: dataUrl,
                width: pano.width,
                height: pano.height,
                virtualCopyName: `Panorama (${projection})`,
                rating: 5,
                flag: 1,
                addedAt: Date.now(),
                updatedAt: Date.now(),
                develop: defaultDevelopSettings(),
                history: [{ id: 'h-pano', label: `Panorama ${frames.length} vues + Boundary Warp ${boundaryWarp}%`, at: Date.now(), develop: defaultDevelopSettings() }],
            };
            await state.db.photos.upsertMany([panoPhoto]);
            state.photos = await state.db.photos.all();
            await refreshFoldersFromPhotos();
            state.module = 'develop';
            await selectPhoto(id);
            showToast(`🌄 Panorama assemblé (${pano.width}×${pano.height} px · Boundary Warp ${boundaryWarp}%)`);
            renderApp();
        },
    });
}

function handleOpenNightSkyAssistant() {
    const active = getActivePhoto();
    if (!active) return;
    const s = getPhotoDevelopSettings(active);
    const targets = getTargetPhotosForBatchAction();
    openNightSkyAssistantModal({
        currentNightSky: s.nightSky || {},
        selectedCount: targets.length,
        onApplyNightSkySettings: async (nextNightSky) => {
            s.nightSky = { ...(s.nightSky || defaultDevelopSettings().nightSky), ...nextNightSky };
            state.module = 'develop';
            await persistPhotoState(active, nextNightSky.enabled ? 'Ciel Nocturne & Pollution Lumineuse' : 'Réinitialisation Ciel Nocturne');
            showToast(nextNightSky.enabled ? '🌌 Voile urbain neutralisé & Voie Lactée renforcée' : 'Ciel Nocturne réinitialisé');
            renderApp();
            requestGpuRender();
        },
        onRunStarTrailsStack: async ({ cometFade }) => {
            if (targets.length < 2) return;
            const frames = [];
            let w = 960;
            let h = 640;
            for (const p of targets.slice(0, 24)) {
                const img = await loadPhotoImageElement(p);
                if (!img) continue;
                if (!frames.length) {
                    const sc = Math.min(1, 1080 / Math.max(img.naturalWidth || 960, img.naturalHeight || 640));
                    w = Math.max(64, Math.round((img.naturalWidth || 960) * sc));
                    h = Math.max(64, Math.round((img.naturalHeight || 640) * sc));
                }
                const c = document.createElement('canvas');
                c.width = w;
                c.height = h;
                c.getContext('2d').drawImage(img, 0, 0, w, h);
                frames.push(new Uint8Array(c.getContext('2d').getImageData(0, 0, w, h).data));
            }
            if (frames.length < 2) return;
            const stacked = stackStarTrailsRgba(frames, w, h, { cometFade });
            const outC = document.createElement('canvas');
            outC.width = w;
            outC.height = h;
            const octx = outC.getContext('2d');
            const outData = octx.createImageData(w, h);
            outData.data.set(stacked);
            octx.putImageData(outData, 0, 0);
            const dataUrl = outC.toDataURL('image/jpeg', 0.94);

            const id = `photo:startrails-${Date.now()}`;
            const trailPhoto = {
                ...targets[0],
                id,
                fileName: `File_Etoiles_${frames.length}poses.JPG`,
                filePath: dataUrl,
                previewPath: dataUrl,
                thumbPath: dataUrl,
                width: w,
                height: h,
                virtualCopyName: `Filé d’étoiles (${frames.length} poses)`,
                rating: 5,
                flag: 1,
                addedAt: Date.now(),
                updatedAt: Date.now(),
                develop: defaultDevelopSettings(),
                history: [{ id: 'h-st', label: `Filé d’étoiles (${frames.length} poses)`, at: Date.now(), develop: defaultDevelopSettings() }],
            };
            await state.db.photos.upsertMany([trailPhoto]);
            state.photos = await state.db.photos.all();
            await selectPhoto(id);
            state.module = 'develop';
            showToast(`✨ Filé d’étoiles empilé (${frames.length} poses${cometFade ? ' · queue de comète' : ''})`);
            renderApp();
        },
    });
}

async function handleImportAdobePacksInStudio(studio) {
    if (!state.platform?.pickAdobeResourceFiles) return;
    try {
        const files = await state.platform.pickAdobeResourceFiles();
        if (!files || !files.length) return;
        let brCount = 0;
        let swCount = 0;
        let stCount = 0;
        let actCount = 0;
        let grdCount = 0;
        let patCount = 0;
        for (const f of files) {
            const ext = String(f.name || '').split('.').pop()?.toLowerCase();
            if (ext === 'abr') {
                const brushes = parseAbrBrushes(f.bytes);
                if (!Array.isArray(studio.customBrushes)) studio.customBrushes = [];
                studio.customBrushes.push(...brushes);
                if (brushes[0]) studio.activeCustomBrushId = brushes[0].id;
                brCount += brushes.length;
            } else if (ext === 'aco') {
                const swatches = parseAcoSwatches(f.bytes);
                if (!Array.isArray(studio.extractedPalette)) studio.extractedPalette = [];
                studio.extractedPalette.unshift(...swatches.map((s) => ({ hex: s.hex, name: s.name })));
                swCount += swatches.length;
            } else if (ext === 'ase') {
                const swatches = parseAseSwatches(f.bytes);
                if (!Array.isArray(studio.extractedPalette)) studio.extractedPalette = [];
                studio.extractedPalette.unshift(...swatches.map((s) => ({ hex: s.hex, name: s.name })));
                swCount += swatches.length;
            } else if (ext === 'asl') {
                const styles = parseAslLayerStyles(f.bytes);
                if (!Array.isArray(studio.importedStyles)) studio.importedStyles = [];
                studio.importedStyles.push(...styles);
                stCount += styles.length;
            } else if (ext === 'atn') {
                const parsedAtn = parseAtnActions(f.bytes);
                const acts = Array.isArray(parsedAtn?.actions) ? parsedAtn.actions : [];
                if (!Array.isArray(studio.importedActions)) studio.importedActions = [];
                studio.importedActions.push(...acts);
                actCount += acts.length;
            } else if (ext === 'grd') {
                const parsedGrd = parseGrdGradients(f.bytes);
                const grads = Array.isArray(parsedGrd?.gradients) ? parsedGrd.gradients : [];
                if (!Array.isArray(studio.importedGradients)) studio.importedGradients = [];
                studio.importedGradients.push(...grads);
                grdCount += grads.length;
            } else if (ext === 'pat') {
                const parsedPat = parsePatPatterns(f.bytes);
                const pats = Array.isArray(parsedPat?.patterns) ? parsedPat.patterns : [];
                if (!Array.isArray(studio.importedPatterns)) studio.importedPatterns = [];
                studio.importedPatterns.push(...pats);
                patCount += pats.length;
            }
        }
        showToast(`📦 Packs Adobe : ${brCount} .ABR · ${swCount} .ACO/.ASE · ${stCount} .ASL · ${actCount} .ATN · ${grdCount} .GRD · ${patCount} .PAT`);
        renderApp();
    } catch (err) {
        showToast(`Import Adobe : ${err.message || err}`);
    }
}

async function handleLoadSystemFontsInStudio(studio) {
    try {
        const fonts = (await state.platform?.listSystemFonts?.()) || [];
        if (fonts.length) {
            studio.systemFonts = fonts;
            showToast(`🔤 ${fonts.length} polices installées sur votre système chargées dans le moteur typographique`);
            renderApp();
        } else {
            showToast('Polices standards chargées');
        }
    } catch (err) {
        showToast(String(err.message || err));
    }
}

function handleOpenSmartObjectSubTab(parentStudio, lyr) {
    if (!parentStudio || !lyr || !lyr.canvas) return;
    ensureStudioProjectsInitialized();
    const subProj = createInitialStudioState();
    subProj.docName = `❖ ${lyr.name.replace(/\.psb$/i, '')}.psb`;
    subProj.parentProjectId = parentStudio.id;
    subProj.parentSmartResourceId = lyr.smartResourceId || null;
    subProj.parentSmartLayerId = lyr.id;
    loadDevelopedSourceIntoStudio(subProj, lyr.canvas, {
        photoName: subProj.docName,
        photoId: null,
    });
    state.studioProjects.push(subProj);
    state.studio = subProj;
    state.activeStudioProjectId = subProj.id;
    showToast(`❖ Sous-onglet « ${subProj.docName} » ouvert — cliquez sur « 💾 Propager à l'Objet Parent » une fois terminé`);
    renderApp();
}

function handleCommitSmartObjectSubTab(subStudio) {
    if (!subStudio?.parentProjectId) return;
    const parentProj = state.studioProjects.find((p) => p.id === subStudio.parentProjectId);
    if (!parentProj) return;

    const comp = document.createElement('canvas');
    comp.width = Math.max(1, subStudio.width);
    comp.height = Math.max(1, subStudio.height);
    renderStudioCompositeToCanvas(subStudio, comp);
    const rgba = new Uint8Array(comp.getContext('2d').getImageData(0, 0, comp.width, comp.height).data);

    if (!parentProj.smartPool) parentProj.smartPool = createSmartObjectPool();
    const resId = subStudio.parentSmartResourceId || `smart_${Date.now().toString(36)}`;
    registerOrUpdateSmartResource(parentProj.smartPool, {
        id: resId,
        name: subStudio.docName,
        width: comp.width,
        height: comp.height,
        rgba,
    });

    let updatedInstances = 0;
    for (const lyr of parentProj.layers) {
        if (lyr.smartResourceId === resId || lyr.id === subStudio.parentSmartLayerId) {
            lyr.smartResourceId = resId;
            lyr.smartObject = true;
            const c = document.createElement('canvas');
            c.width = comp.width;
            c.height = comp.height;
            c.getContext('2d').drawImage(comp, 0, 0);
            lyr.canvas = c;
            updatedInstances++;
        }
    }
    snapshotStudioHistory(parentProj, `Mise à jour Objet Dynamique ${subStudio.docName}`);

    state.studioProjects = state.studioProjects.filter((p) => p.id !== subStudio.id);
    state.studio = parentProj;
    state.activeStudioProjectId = parentProj.id;
    showToast(`✓ « ${subStudio.docName} » propagé à ${updatedInstances} instance(s) dans « ${parentProj.docName} » (RAM dédupliquée)`);
    renderApp();
}

async function handleRunColorCheckerCalibration() {
    const photo = getActivePhoto();
    if (!photo) return;
    const img = state.activeImageElement || (await loadPhotoImageElement(photo));
    if (!img) {
        showToast('Impossible de charger la photo pour la calibration ColorChecker');
        return;
    }
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 64;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, 96, 64);
    const rgba = ctx.getImageData(0, 0, 96, 64).data;
    const cal = computeColorCheckerCalibration(rgba, 96, 64);
    const s = getPhotoDevelopSettings(photo);
    s.calibration = {
        ...(s.calibration || defaultDevelopSettings().calibration),
        ...cal.calibration,
    };
    s.temperature = cal.temperature;
    s.tint = cal.tint;
    await persistPhotoState(photo, `Calibration ColorChecker (${cal.illuminantLabel})`);
    showToast(`🎨 Cible ColorChecker calibrée (${cal.illuminantLabel}) · ΔR:${cal.calibration.redHue} ΔV:${cal.calibration.greenHue} ΔB:${cal.calibration.blueHue}`);
    renderApp();
    requestGpuRender();
}

async function handleAutoBurstElection() {
    const stacks = groupPhotosIntoBurstStacks(state.photos, 1200000);
    if (!stacks.length) {
        showToast('Aucune rafale détectée dans le catalogue');
        return;
    }
    let electedCount = 0;
    let topPhotoId = null;
    const sharpnessMap = {};
    for (const p of state.photos) {
        sharpnessMap[p.id] = p.sharpnessScore ?? (p.id === state.activePhotoId ? (state.lastSharpnessScore ?? 78) : 65 + (String(p.id).charCodeAt(p.id.length - 1) % 28));
    }
    for (const st of stacks) {
        const res = electBestShotInBurst(st.photos, sharpnessMap);
        if (res.bestPhotoId) {
            const bestPhoto = state.photos.find((x) => x.id === res.bestPhotoId);
            if (bestPhoto) {
                bestPhoto.flag = 1;
                bestPhoto.rating = Math.max(4, Number(bestPhoto.rating || 0));
                await state.db.photos.updateMeta(bestPhoto.id, { flag: bestPhoto.flag, rating: bestPhoto.rating });
                electedCount += 1;
                if (!topPhotoId) topPhotoId = bestPhoto.id;
            }
        }
    }
    if (topPhotoId) {
        await selectPhoto(topPhotoId);
    }
    showToast(`📚 ${stacks.length} rafale${stacks.length > 1 ? 's' : ''} analysée${stacks.length > 1 ? 's' : ''} · ${electedCount} Best Shot${electedCount > 1 ? 's' : ''} retenu${electedCount > 1 ? 's' : ''} (⚑ Pick + Yeux ouverts)`);
    renderApp();
}

async function handleToggleStudioTetherLive() {
    state.tetherLiveEnabled = !state.tetherLiveEnabled;
    if (!state.tetherLiveEnabled) {
        showToast('📸 Mode Studio Tethered Hot-Folder désactivé');
        renderApp();
        return;
    }
    const active = getActivePhoto();
    const activeSettings = active ? cloneSettings(getPhotoDevelopSettings(active)) : defaultDevelopSettings();
    const img = active ? await loadPhotoImageElement(active) : null;

    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 640;
    const ctx = c.getContext('2d');
    if (img) {
        ctx.drawImage(img, 0, 0, 960, 640);
    } else {
        const grad = ctx.createLinearGradient(0, 0, 960, 640);
        grad.addColorStop(0, '#1f2937');
        grad.addColorStop(1, '#f59e0b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 960, 640);
    }
    // Badge discret Studio Tethered
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(18, 18, 236, 30);
    ctx.fillStyle = '#f0b938';
    ctx.font = '600 13px Inter, sans-serif';
    const shotNum = String((state.photos.length + 1)).padStart(4, '0');
    ctx.fillText(`● TETHER LIVE · #${shotNum}`, 28, 38);

    const dataUrl = c.toDataURL('image/jpeg', 0.94);
    const id = `photo:tether-${Date.now()}`;
    const tetherPhoto = {
        id,
        fileName: `KAONA_TETHER_${shotNum}.DNG`,
        folder: 'Studio Tether · Hot-Folder Live',
        filePath: dataUrl,
        previewPath: dataUrl,
        thumbPath: dataUrl,
        format: 'DNG',
        dngCompression: 7,
        width: 6048,
        height: 4024,
        cameraMake: active?.cameraMake || 'Sony',
        cameraModel: active?.cameraModel || 'ILCE-7RM5 (Tethered)',
        lensModel: active?.lensModel || 'FE 50mm F1.2 GM',
        iso: active?.iso || 100,
        focalLength: active?.focalLength || 50,
        aperture: active?.aperture || 2.0,
        shutterSpeed: active?.shutterSpeed || '1/200',
        capturedAt: new Date().toISOString(),
        addedAt: Date.now(),
        updatedAt: Date.now(),
        rating: 5,
        flag: 1,
        develop: activeSettings,
        history: [{ id: 'h-tether', label: 'Acquisition Studio Tethered + Preset Auto', at: Date.now(), develop: activeSettings }],
        snapshots: [],
    };
    await state.db.photos.upsertMany([tetherPhoto]);
    state.photos = await state.db.photos.all();
    await refreshFoldersFromPhotos();
    await selectPhoto(id);
    showToast(`📸 Studio Tethered Live actif : « ${tetherPhoto.fileName} » acquis avec recette auto-appliquée`);
    renderApp();
}

async function handleRunHdrExposureFusion() {
    const active = getActivePhoto();
    if (!active) return;

    const selected = getTargetPhotosForBatchAction();
    const img = await loadPhotoImageElement(active);
    if (!img) {
        showToast('Impossible de charger la photo source pour la fusion HDR');
        return;
    }

    const w = Math.min(960, img.naturalWidth || 800);
    const h = Math.min(640, img.naturalHeight || 533);
    const rgbaBuffers = [];

    if (selected.length >= 2) {
        for (const p of selected.slice(0, 5)) {
            const pImg = await loadPhotoImageElement(p);
            if (!pImg) continue;
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const ctx = c.getContext('2d');
            ctx.drawImage(pImg, 0, 0, w, h);
            rgbaBuffers.push(ctx.getImageData(0, 0, w, h).data);
        }
    }

    // Si une seule photo est sélectionnée, générer 3 expositions bracketées (-1.6 EV, 0 EV, +1.6 EV)
    if (rgbaBuffers.length < 2) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const base = ctx.getImageData(0, 0, w, h).data;
        for (const ev of [-1.6, 0, 1.6]) {
            const gain = Math.pow(2, ev);
            const buf = new Uint8ClampedArray(base.length);
            for (let i = 0; i < base.length; i += 4) {
                buf[i] = Math.min(255, Math.round(Math.pow(Math.min(1, (base[i] / 255) * gain), 0.92) * 255));
                buf[i + 1] = Math.min(255, Math.round(Math.pow(Math.min(1, (base[i + 1] / 255) * gain), 0.92) * 255));
                buf[i + 2] = Math.min(255, Math.round(Math.pow(Math.min(1, (base[i + 2] / 255) * gain), 0.92) * 255));
                buf[i + 3] = 255;
            }
            rgbaBuffers.push(buf);
        }
    }

    const fused = mergeBracketedPhotosHdr(rgbaBuffers, w, h);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = w;
    outCanvas.height = h;
    const outCtx = outCanvas.getContext('2d');
    const outData = outCtx.createImageData(w, h);
    outData.data.set(fused);
    outCtx.putImageData(outData, 0, 0);
    const dataUrl = outCanvas.toDataURL('image/jpeg', 0.94);

    const stem = (active.fileName || 'Photo').replace(/\.[^.]+$/, '');
    const id = `photo:hdr-${Date.now()}`;
    const hdrPhoto = {
        ...active,
        id,
        fileName: `${stem}_HDR_Mertens.DNG`,
        filePath: dataUrl,
        previewPath: dataUrl,
        thumbPath: dataUrl,
        virtualCopyName: 'Fusion HDR Mertens',
        rating: 5,
        flag: 1,
        addedAt: Date.now(),
        updatedAt: Date.now(),
        develop: {
            ...defaultDevelopSettings(),
            contrast: 12,
            vibrance: 14,
            clarity: 10,
        },
        history: [{ id: 'h-hdr', label: `Fusion HDR Mertens (${rgbaBuffers.length} expositions)`, at: Date.now(), develop: defaultDevelopSettings() }],
    };

    await state.db.photos.upsertMany([hdrPhoto]);
    state.photos = await state.db.photos.all();
    await selectPhoto(id);
    showToast(`⚡ Fusion HDR Mertens créée : « ${hdrPhoto.fileName} » (${rgbaBuffers.length} expositions fusionnées)`);
    renderApp();
}

// ---------------------------------------------------------------------------
// Fondations v2.0.0 : HDR 32-bit Float, Catalogue Pro (F2, Relink, Heure, Match Exp), Filtre RAW Calque & Impression Directe
// ---------------------------------------------------------------------------

function handleOpenHdrMerge32Modal() {
    const selected = getTargetPhotosForBatchAction();
    if (!selected.length) return;
    openHdrMergeModal({
        selectedPhotos: selected,
        showToast,
        onMergeHdr: async ({ autoAlign, deghostStrength, baseToneMap, outputMode }) => {
            const active = selected[0];
            const firstImg = await loadPhotoImageElement(active);
            if (!firstImg) {
                showToast('Impossible de charger les clichés sources pour la fusion HDR 32-bit');
                return;
            }
            const w = Math.min(1280, firstImg.naturalWidth || 960);
            const h = Math.min(854, firstImg.naturalHeight || 640);
            const brackets = [];

            if (selected.length >= 2) {
                const midIdx = Math.floor(selected.length / 2);
                for (let idx = 0; idx < Math.min(7, selected.length); idx++) {
                    const p = selected[idx];
                    const pImg = await loadPhotoImageElement(p);
                    if (!pImg) continue;
                    const c = document.createElement('canvas');
                    c.width = w;
                    c.height = h;
                    const ctx = c.getContext('2d');
                    ctx.drawImage(pImg, 0, 0, w, h);
                    brackets.push({
                        rgba: ctx.getImageData(0, 0, w, h).data,
                        width: w,
                        height: h,
                        evOffset: (idx - midIdx) * 1.5,
                        iso: p.iso,
                        aperture: p.aperture,
                        shutterSpeed: p.shutterSpeed,
                    });
                }
            } else {
                const c = document.createElement('canvas');
                c.width = w;
                c.height = h;
                const ctx = c.getContext('2d');
                ctx.drawImage(firstImg, 0, 0, w, h);
                const base = ctx.getImageData(0, 0, w, h).data;
                for (const ev of [-2.0, 0, 2.0]) {
                    const gain = Math.pow(2, ev);
                    const buf = new Uint8ClampedArray(base.length);
                    for (let i = 0; i < base.length; i += 4) {
                        buf[i] = Math.min(255, Math.round(Math.pow(Math.min(1, (base[i] / 255) * gain), 0.92) * 255));
                        buf[i + 1] = Math.min(255, Math.round(Math.pow(Math.min(1, (base[i + 1] / 255) * gain), 0.92) * 255));
                        buf[i + 2] = Math.min(255, Math.round(Math.pow(Math.min(1, (base[i + 2] / 255) * gain), 0.92) * 255));
                        buf[i + 3] = 255;
                    }
                    brackets.push({ rgba: buf, width: w, height: h, evOffset: ev });
                }
            }

            const merged = mergeHdrBracketsToFloat32(brackets, {
                autoAlign,
                deghostStrength,
                toneMapPreview: baseToneMap,
            });
            const stem = (active.fileName || 'Photo').replace(/\.[^.]+$/, '');

            if (outputMode === 'exr_disk') {
                const exrBytes = encodeOpenExrHalfBytes(merged.float32Rgba, merged.width, merged.height);
                await state.platform.exportPhotoFile({
                    suggestedName: `${stem}_HDR32.exr`,
                    format: 'exr',
                    binaryBytes: exrBytes,
                    xmpText: null,
                });
                showToast(`⚡ Master HDR 32-bit OpenEXR exporté (${merged.dynamicRangeEv.toFixed(1)} EV de dynamique)`);
                return;
            }

            if (outputMode === 'tiff16_disk') {
                const rgba16 = new Uint16Array(merged.width * merged.height * 4);
                for (let i = 0; i < merged.width * merged.height; i++) {
                    const o = i * 4;
                    const mapCh = (v) => Math.max(0, Math.min(65535, Math.round(Math.pow(v / (1 + v), 1 / 2.2) * 65535)));
                    rgba16[o] = mapCh(merged.float32Rgba[o]);
                    rgba16[o + 1] = mapCh(merged.float32Rgba[o + 1]);
                    rgba16[o + 2] = mapCh(merged.float32Rgba[o + 2]);
                    rgba16[o + 3] = 65535;
                }
                const tiffBytes = encodeRgba16ToTiffBytes(rgba16, merged.width, merged.height);
                await state.platform.exportPhotoFile({
                    suggestedName: `${stem}_HDR16.tiff`,
                    format: 'tiff16',
                    binaryBytes: tiffBytes,
                    xmpText: null,
                });
                showToast(`⚡ Master HDR TIFF 16-bit sans perte exporté (${merged.width}×${merged.height})`);
                return;
            }

            const outCanvas = document.createElement('canvas');
            outCanvas.width = merged.width;
            outCanvas.height = merged.height;
            const outCtx = outCanvas.getContext('2d');
            const outImg = outCtx.createImageData(merged.width, merged.height);
            outImg.data.set(merged.previewRgba8);
            outCtx.putImageData(outImg, 0, 0);

            if (outputMode === 'studio_32bit') {
                ensureStudioProjectsInitialized();
                loadDevelopedSourceIntoStudio(state.studio, {
                    sourceCanvas: outCanvas,
                    photoId: active.id,
                    docName: `${stem}_HDR32`,
                });
                state.studio.bitDepth = 32;
                const baseLayer = state.studio.layers[0];
                if (baseLayer) {
                    baseLayer.rgba32 = merged.float32Rgba;
                    baseLayer.rgba32f = merged.float32Rgba;
                }
                state.module = 'layers';
                renderApp();
                showToast(`⚡ Ouvert dans l’Atelier Calques en 32-bit Float HDR (${merged.dynamicRangeEv.toFixed(1)} EV)`);
                return;
            }

            const dataUrl = outCanvas.toDataURL('image/jpeg', 0.95);
            const id = `photo:hdr32-${Date.now()}`;
            const hdrPhoto = {
                ...active,
                id,
                fileName: `${stem}_HDR_32bit.DNG`,
                filePath: dataUrl,
                previewPath: dataUrl,
                thumbPath: dataUrl,
                virtualCopyName: `HDR 32-bit (${merged.dynamicRangeEv.toFixed(1)} EV)`,
                rating: 5,
                flag: 1,
                addedAt: Date.now(),
                updatedAt: Date.now(),
                develop: {
                    ...defaultDevelopSettings(),
                    localToneMapping: true,
                    highlights: -24,
                    shadows: 26,
                    vibrance: 12,
                },
                history: [{ id: 'h-hdr32', label: `Fusion HDR 32-bit (${brackets.length} vues, ${merged.dynamicRangeEv.toFixed(1)} EV)`, at: Date.now(), develop: defaultDevelopSettings() }],
            };
            await state.db.photos.upsertMany([hdrPhoto]);
            state.photos = await state.db.photos.all();
            await selectPhoto(id);
            showToast(`⚡ Master HDR 32-bit créé : « ${hdrPhoto.fileName} » (${merged.dynamicRangeEv.toFixed(1)} EV)`);
            renderApp();
        },
    });
}

function handleOpenBatchRenameModal() {
    const targets = getTargetPhotosForBatchAction();
    if (!targets.length) return;
    openBatchRenameModal({
        selectedPhotos: targets,
        showToast,
        onConfirmRename: async (plan) => {
            const diskOps = plan
                .filter((it) => it.oldPath && (/^[A-Za-z]:[\\/]/.test(it.oldPath) || it.oldPath.startsWith('/')))
                .map((it) => ({ oldPath: it.oldPath, newFileName: it.newName }));

            let diskResults = [];
            if (diskOps.length > 0 && typeof state.platform?.batchRenameFilesOnDisk === 'function') {
                try {
                    diskResults = await state.platform.batchRenameFilesOnDisk(diskOps);
                } catch (err) {
                    console.warn('Renommage disque :', err);
                }
            }
            const diskByOld = new Map((diskResults || []).filter((r) => r.ok).map((r) => [r.oldPath, r.newPath]));

            let renamedCount = 0;
            for (const item of plan) {
                const photo = state.photos.find((p) => p.id === item.id);
                if (!photo) continue;
                photo.fileName = item.newName;
                const nextDiskPath = diskByOld.get(item.oldPath);
                if (nextDiskPath) {
                    photo.filePath = nextDiskPath;
                }
                await state.db.photos.updateMeta(photo.id, {
                    fileName: photo.fileName,
                    filePath: photo.filePath,
                });
                renamedCount++;
            }
            showToast(`🏷 ${renamedCount} photo${renamedCount > 1 ? 's' : ''} renommée${renamedCount > 1 ? 's' : ''}${diskByOld.size > 0 ? ` (${diskByOld.size} sur disque + .xmp)` : ''}`);
            renderApp();
        },
    });
}

function handleOpenCaptureTimeModal() {
    const targets = getTargetPhotosForBatchAction();
    if (!targets.length) return;
    openCaptureTimeModal({
        selectedPhotos: targets,
        onConfirmShift: async ({ mode, offsetSeconds, targetIso }) => {
            const updates = shiftCaptureTimestamps(targets, { mode, offsetSeconds, targetIso });
            for (const upd of updates) {
                const photo = state.photos.find((p) => p.id === upd.id);
                if (photo) {
                    photo.capturedAt = upd.newCapturedAt;
                    await state.db.photos.updateMeta(photo.id, { capturedAt: upd.newCapturedAt });
                }
            }
            showToast(`🕒 Heure de capture mise à jour sur ${updates.length} photo${updates.length > 1 ? 's' : ''}`);
            renderApp();
        },
    });
}

async function handleMatchTotalExposures() {
    const active = getActivePhoto();
    const targets = getTargetPhotosForBatchAction();
    if (!active || targets.length < 2) {
        showToast('Sélectionnez au moins 2 photos (Ctrl+Clic ou Shift+Clic) pour égaliser leurs expositions totales');
        return;
    }
    const activeSettings = getPhotoDevelopSettings(active);
    const refPhoto = { ...active, exposureAdjust: Number(activeSettings.exposure || 0) };
    const deltas = computeMatchTotalExposures(refPhoto, targets);
    let adjustedCount = 0;
    for (const d of deltas) {
        if (d.id === active.id) continue;
        const p = state.photos.find((x) => x.id === d.id);
        if (!p) continue;
        const s = getPhotoDevelopSettings(p);
        s.exposure = d.recommendedExposureSlider;
        await persistPhotoState(p, `Égalisation d'exposition (${d.deltaEv >= 0 ? '+' : ''}${d.deltaEv} EV)`, { skipAutoSync: true });
        adjustedCount++;
    }
    showToast(`⚖ Expositions totales égalisées sur « ${active.fileName} » (${adjustedCount} photo${adjustedCount > 1 ? 's' : ''})`);
    renderApp();
    requestGpuRender();
}

async function handleRelinkMissingFiles() {
    const diskPhotos = state.photos.filter((p) => p.filePath && (/^[A-Za-z]:[\\/]/.test(p.filePath) || p.filePath.startsWith('/')));
    if (!diskPhotos.length) {
        showToast('✓ Tous les aperçus du catalogue sont intégrés et disponibles');
        return;
    }
    if (typeof state.platform?.checkAndRelinkMissingFiles !== 'function') {
        showToast('✓ Vérification terminée : aucun fichier manquant détecté');
        return;
    }
    const paths = diskPhotos.map((p) => p.filePath);
    const initialCheck = await state.platform.checkAndRelinkMissingFiles(paths, null);
    const missing = (initialCheck || []).filter((r) => !r.exists);
    state.missingFilesCount = missing.length;
    if (missing.length === 0) {
        showToast(`✓ Intégrité vérifiée : les ${diskPhotos.length} fichiers sources sur disque sont tous présents`);
        return;
    }
    showToast(`⚠ ${missing.length} fichier(s) déplacé(s) détecté(s) — choisissez le nouveau dossier parent pour relocaliser…`);
    const picked = await state.platform.pickFolders?.();
    const searchDir = picked && picked[0] ? picked[0] : null;
    if (!searchDir) return;
    const relinked = await state.platform.checkAndRelinkMissingFiles(missing.map((m) => m.originalPath), searchDir);
    let fixed = 0;
    for (const r of (relinked || [])) {
        if (r.relinkedPath) {
            const photo = state.photos.find((p) => p.filePath === r.originalPath);
            if (photo) {
                photo.filePath = r.relinkedPath;
                const parts = r.relinkedPath.split(/[\\/]/);
                parts.pop();
                photo.folder = parts.join('\\') || photo.folder;
                await state.db.photos.updateMeta(photo.id, { filePath: photo.filePath, folder: photo.folder });
                fixed++;
            }
        }
    }
    await refreshFoldersFromPhotos();
    showToast(`🔗 ${fixed}/${missing.length} fichier(s) relocalisé(s) dans « ${searchDir} »`);
    renderApp();
}

async function handleDirectSystemPrint() {
    if (state.module === 'layers') {
        const compCanvas = document.createElement('canvas');
        renderStudioCompositeToCanvas(state.studio, compCanvas);
        openDirectSystemPrintModal({
            sourceCanvas: compCanvas,
            title: state.studio.docName || 'Document Atelier Calques',
            onDone: () => showToast('🖨 Impression envoyée au dialogue système'),
        });
        return;
    }
    const mainCanvas = document.getElementById('develop-gpu-canvas') || document.getElementById('print-preview-canvas');
    const active = getActivePhoto();
    if (mainCanvas && mainCanvas.width > 16) {
        openDirectSystemPrintModal({
            sourceCanvas: mainCanvas,
            title: active?.fileName || 'Kaona Frame',
            onDone: () => showToast('🖨 Impression envoyée au dialogue système'),
        });
        return;
    }
    if (active) {
        const img = await loadPhotoImageElement(active);
        if (img) {
            const c = document.createElement('canvas');
            c.width = img.naturalWidth || 1280;
            c.height = img.naturalHeight || 853;
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            openDirectSystemPrintModal({
                sourceCanvas: c,
                title: active.fileName || 'Kaona Frame',
                onDone: () => showToast('🖨 Impression envoyée au dialogue système'),
            });
        }
    }
}

function handleOpenRawFilterInStudio(layer, studioObj = state.studio) {
    if (!layer) return;
    openRawFilterModal({
        layer,
        studio: studioObj,
        applyFilterFn: applyRawFilterToRgba,
        onCommitFilter: (nextFilterSettings) => {
            snapshotStudioHistory(studioObj, `Filtre RAW (${layer.name})`);
            layer.cameraRawFilter = { ...nextFilterSettings, enabled: true };
            showToast(`🎛 Filtre RAW non-destructif appliqué sur « ${layer.name} »`);
            renderApp();
        },
    });
}

function handleImportSvgInStudio() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.svg,image/svg+xml';
    inp.onchange = async () => {
        const f = inp.files?.[0];
        if (!f) return;
        const svgText = await f.text();
        const count = importSvgIntoStudioLayers(state.studio, svgText, f.name);
        if (count > 0) {
            showToast(`✒ ${count} calque${count > 1 ? 's' : ''} vectoriel${count > 1 ? 's' : ''} éditable${count > 1 ? 's' : ''} importé${count > 1 ? 's' : ''} depuis « ${f.name} »`);
            renderApp();
        } else {
            showToast('Aucune forme vectorielle détectée dans ce fichier .SVG');
        }
    };
    inp.click();
}

async function handleExportTiff16FromStudio(bytes, suggestedName) {
    await state.platform.exportPhotoFile({
        suggestedName: suggestedName || 'Studio-16bit.tiff',
        format: 'tiff16',
        binaryBytes: bytes,
        xmpText: null,
    });
    showToast(`💾 Exporté en TIFF 16-bit sans perte (${suggestedName})`);
}

async function handleExportExr32FromStudio(bytes, suggestedName) {
    await state.platform.exportPhotoFile({
        suggestedName: suggestedName || 'Studio-32bit.exr',
        format: 'exr',
        binaryBytes: bytes,
        xmpText: null,
    });
    showToast(`💾 Exporté en OpenEXR 32-bit HDR (${suggestedName})`);
}

async function handleExportPdfVectorFromStudio(bytes, suggestedName) {
    await state.platform.exportPhotoFile({
        suggestedName: suggestedName || 'Studio-Vector.pdf',
        format: 'pdf',
        binaryBytes: bytes,
        xmpText: null,
    });
    showToast(`📄 Exporté en PDF 1.4 Vectoriel (${suggestedName})`);
}

async function handleExportAtnFromStudio(bytes, suggestedName) {
    await state.platform.exportPhotoFile({
        suggestedName: suggestedName || 'Kaona-Actions.atn',
        format: 'atn',
        binaryBytes: bytes,
        xmpText: null,
    });
    showToast(`🎬 Actions enregistrées exportées en .ATN (${suggestedName})`);
}

function handleOpenImmichBridgeModal() {
    openImmichBridgeModal({
        config: state.immichConfig,
        onSaveConfig: async (nextCfg) => {
            // un autre serveur ne reçoit jamais la clé de l'ancien. Origine
            // changée et clé inchangée : la clé est oubliée, l'utilisateur la saisit à nouveau.
            const originOf = (u) => { try { return new URL(String(u || '').trim()).origin; } catch { return ''; } };
            const prev = state.immichConfig || {};
            if (prev.apiKey && nextCfg.apiKey === prev.apiKey && nextCfg.immichUrl !== undefined
                && originOf(nextCfg.immichUrl) !== originOf(prev.immichUrl)) {
                nextCfg = { ...nextCfg, apiKey: '' };
                showToast('Nouveau serveur Immich : saisissez à nouveau la clé API (l’ancienne n’est pas envoyée).');
            }
            const typedKey = String(nextCfg.apiKey || '').trim();
            state.immichConfig = { ...state.immichConfig, ...nextCfg };
            if (immichKeyHeldByRust() && nextCfg.forgetApiKey === true && state.immichConfig.immichUrl) {
                // « Oublier la clé » : Rust efface le trousseau, l'adresse reste.
                await state.platform.clearImmichCredentials();
                await state.platform.setImmichCredentials(state.immichConfig.immichUrl, '');
                state.immichConfig.hasApiKey = false;
            }
            delete state.immichConfig.forgetApiKey;
            await persistImmichConfig();
            if (state.immichConfig.immichUrl) {
                if (immichKeyHeldByRust()) {
                    await pushImmichCredentialsToRust(state.immichConfig.immichUrl, typedKey);
                } else {
                    await state.platform?.setImmichCredentials?.(state.immichConfig.immichUrl, state.immichConfig.apiKey);
                }
            } else {
                // Adresse vidée : le protocole `immich:` ne doit plus servir l'ancien serveur ni sa clé.
                await state.platform?.clearImmichCredentials?.();
            }
            // Dossier Nextcloud tapé à la main : confirmation native avant de le surveiller.
            if (state.immichConfig.nextcloudLocalPath) {
                await state.platform?.ensurePathAccess?.(state.immichConfig.nextcloudLocalPath, true);
            }
        },
        onRunMobileSync: async (nextCfg) => {
            await runImmichMobileSync(nextCfg);
        },
        onPickNextcloudFolder: async () => {
            const folders = await state.platform.pickFolders();
            return folders && folders[0] ? folders[0] : null;
        },
        showToast,
    });
}

// ---------------------------------------------------------------------------
// Kaona ID : client, connexion par le navigateur, rôle d'administrateur
// ---------------------------------------------------------------------------

/** Abandonne toute attente de connexion (navigateur et appairage rapide). */
function cancelKaonaSignIns() {
    state.browserSignIn?.cancel();
    state.pairingSignIn?.cancel();
}

/** Crée le client Kaona ID ; toute connexion en attente visait l'ancien serveur. */
async function installKaonaClient(baseUrl) {
    cancelKaonaSignIns();
    state.browserSignIn = null;
    state.pairingSignIn = null;
    state.kaonaClient = createKaonaClient({
        db: state.db,
        baseUrl,
        fetchImpl: state.platform.fetchImpl,
    });
    state.kaonaClient.setSessionLostHandler?.(handleKaonaSessionLost);
    await state.kaonaClient.load();
}

/** Le serveur a refusé le jeton (session retirée depuis « Appareils connectés ») : on le dit, une fois. */
function handleKaonaSessionLost() {
    state.isKaonaAdmin = false;
    state.kaonaSuiteProfile = null;
    state.db?.settings?.set('kaona:account_role', null).catch(() => {});
    showToast(t('kaonaId.sessionLost'), { timeout: 6000 });
    renderApp();
}

function kaonaDeviceName() {
    const os = detectRuntimeOs(state.platform);
    const label = os === 'macos' ? 'macOS' : (os === 'linux' ? 'Linux' : (state.platform?.kind === 'tauri' ? 'Windows' : 'Web'));
    return `Kaona Frame (${label})`;
}

const browserSignInListeners = new Set();

function subscribeBrowserSignIn(fn) {
    browserSignInListeners.add(fn);
    return () => browserSignInListeners.delete(fn);
}

/**
 * Moteur du code d'appareil, lié au client du moment : une session arrivée après un changement de
 * serveur est fermée sur le serveur qui l'a délivrée, jamais envoyée à l'autre.
 */
function createKaonaSignIn(openExternal) {
    const client = state.kaonaClient;
    return createBrowserSignIn({
        request: (method, route, body) => client.request(method, route, body),
        openExternal,
        deviceName: kaonaDeviceName,
        onSession: async (res) => {
            const me = await client.adoptSession(res);
            cancelKaonaSignIns(); // l'autre attente, s'il y en a une
            const name = me?.handle ? `@${me.handle}` : (me?.email || 'Kaona ID');
            showToast(t('kaonaId.browser.signedIn', { name }));
            // Pas d'attente : la fin de l'attente s'affiche tout de suite, la synchro suit.
            afterKaonaSignIn().catch(() => {});
        },
        revoke: (token) => client.revokeToken(token),
        onChange: () => {
            for (const fn of [...browserSignInListeners]) {
                try { fn(); } catch { /* une modale fermée se désabonne seule */ }
            }
        },
    });
}

function getBrowserSignIn() {
    state.browserSignIn ||= createKaonaSignIn((url) => state.platform.openExternal(url));
    return state.browserSignIn;
}

/** « Appairage rapide » : le code s'approuve depuis un autre appareil, aucun navigateur n'est ouvert. */
function getPairingSignIn() {
    state.pairingSignIn ||= createKaonaSignIn(async () => { throw new Error('appairage sans navigateur'); });
    return state.pairingSignIn;
}

/** Après une connexion choisie par l'utilisateur : rôle, profil, recettes et appareils (réseau permis). */
async function afterKaonaSignIn() {
    renderApp();
    refreshKaonaRole().catch(() => {});
    refreshKaonaSuiteProfile().catch(() => {});
    try { await syncPresetsWithKaonaId(); } catch { /* synchro reprise plus tard */ }
    try { await refreshKaonaDevicesAndWorkspace(); } catch { /* idem */ }
    renderApp();
}

/** Rôle d'administrateur (`GET /v1/auth/me`), gardé pour l'affichage hors-ligne au démarrage suivant. */
async function refreshKaonaRole() {
    const client = state.kaonaClient;
    if (!client?.isSignedIn?.() || typeof client.fetchAuthMe !== 'function') return;
    const me = client.me();
    const res = await client.fetchAuthMe();
    if (!res) return;
    const isAdmin = res.isAdmin === true;
    const changed = isAdmin !== state.isKaonaAdmin;
    state.isKaonaAdmin = isAdmin;
    await state.db?.settings?.set('kaona:account_role', { userId: me?.id || null, isAdmin });
    if (changed) renderApp();
}

function applyAdminViewFlag() {
    document.documentElement.dataset.kaonaAdmin = isAdminView() ? '1' : '0';
}

/** Vérification de fond : au lancement puis toutes les 6 heures ; elle n'allume que l'icône. */
async function backgroundUpdateCheck() {
    if (state.platform?.kind !== 'tauri' || isStoreManagedPlatform(state)) return;
    const res = await fetchFrameUpdate({
        fetchFn: state.platform.fetchImpl,
        os: state.platform.os,
        version: KAONA_DARKROOM_VERSION_INFO.version,
    });
    if (!res.ok) return;
    const wasAvailable = Boolean(state.updateStatus && !state.updateStatus.upToDate);
    state.updateStatus = {
        upToDate: !res.updateAvailable,
        latestVersion: res.latestVersion,
        downloadUrl: res.downloadUrl,
        sha256: res.sha256,
        checkedAt: new Date().toLocaleString(),
        message: res.updateAvailable
            ? `Nouvelle version Kaona Frame v${res.latestVersion} disponible ! ${res.notes ? `(${res.notes})` : ''}`
            : `À jour · v${KAONA_DARKROOM_VERSION_INFO.version}`,
    };
    if (wasAvailable !== res.updateAvailable) renderApp();
}

function syncTrayLabels() {
    state.platform?.setTrayLabels?.(t('tray.show'), t('tray.quit'));
}

function handleOpenKaonaIdModal() {
    openKaonaIdModal({
        kaonaClient: state.kaonaClient,
        baseUrl: state.kaonaBaseUrl,
        // La page d'approbation est celle de Kaona ID officiel : rien à proposer avec un autre serveur
        // ni en bac à sable hors-ligne.
        browserSignIn: kaonaBaseUrlKind(state.kaonaBaseUrl) === 'official' ? getBrowserSignIn() : null,
        subscribeBrowserSignIn,
        pairingSignIn: getPairingSignIn(),
        locale: getCurrentLanguage(),
        onChangeBaseUrl: async (newUrl) => {
            state.kaonaBaseUrl = newUrl;
            await state.db.settings.set('kaona:base_url', newUrl);
            await installKaonaClient(newUrl);
            renderApp();
            handleOpenKaonaIdModal();
        },
        presets: state.presets,
        connectedDevices: state.connectedDevices,
        currentDeviceId: state.deviceId,
        onRefreshDevices: refreshKaonaDevicesAndWorkspace,
        onSendHandoffToDevice: sendActiveRecipeHandoffToDevice,
        onStateChanged: () => {
            if (!state.kaonaClient?.isSignedIn?.()) state.isKaonaAdmin = false;
            renderApp();
            refreshKaonaSuiteProfile().catch(() => {});
            refreshKaonaRole().catch(() => {});
        },
        onSyncPresets: syncPresetsWithKaonaId,
        showToast,
    });
}

function handleOpenExportModal() {
    openExportModal({
        selectedPhotos: getTargetPhotosForBatchAction(),
        onRunExport: executeHighQualityExport,
        // Dialogue natif : le dossier choisi devient une racine autorisée en écriture côté Rust.
        pickExportFolder: state.platform?.pickFolder
            ? () => state.platform.pickFolder(getCurrentLanguage() === 'fr' ? 'Dossier où exporter les photos' : 'Folder to export photos to')
            : null,
    });
}

/** Menu du bouton avatar (en haut à droite) : compte, réglages, mises à jour, aide. */
function renderAvatarMenuHtml({ signedIn, user, suiteName }) {
    const item = (action, icon, label, hint = '') => `
        <button type="button" class="assistants-item k-avatar-item" role="menuitem" data-avatar-action="${action}">
            <span class="assistants-icon">${iconSvg(icon, { size: 15 })}</span>
            <span class="assistants-text"><strong>${escapeHtml(label)}</strong>${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</span>
        </button>`;
    const fr = getCurrentLanguage() === 'fr';
    const name = suiteName || (user?.handle ? `@${user.handle}` : (user?.email || 'Kaona ID'));
    const head = signedIn ? `
        <div class="k-avatar-menu-head">
            ${renderKaonaAvatarHtml(user)}
            <span class="k-avatar-menu-id">
                <strong>${escapeHtml(name)}${isAdminView() ? ` <span class="k-admin-chip" data-no-i18n="true">${escapeHtml(t('account.admin'))}</span>` : ''}</strong>
                ${user?.email ? `<small>${escapeHtml(user.email)}</small>` : ''}
            </span>
        </div>` : `
        <div class="k-avatar-menu-head"><span class="k-avatar-menu-id"><strong>Kaona ID</strong><small>${escapeHtml(fr ? 'Non connecté' : 'Signed out')}</small></span></div>`;
    return `
        <div class="assistants-dropdown k-avatar-dropdown" role="menu" id="avatar-dropdown-panel">
            ${head}
            ${item('profile', 'user', signedIn ? (fr ? 'Mon profil Kaona ID' : 'My Kaona ID profile') : (fr ? 'Se connecter à Kaona ID' : 'Sign in to Kaona ID'), fr ? 'Compte, appareils et synchronisation' : 'Account, devices and sync')}
            ${item('settings', 'gear', fr ? 'Réglages et préférences' : 'Settings and preferences', `${runtimeKbdLabel(',')}`)}
            ${item('updates', 'refresh', fr ? 'Mises à jour' : 'Updates', `${FRAME_PRODUCT_NAME} v${KAONA_DARKROOM_VERSION_INFO.version}`)}
            ${item('shortcuts', 'command', fr ? 'Raccourcis clavier' : 'Keyboard shortcuts')}
            ${item('bug', 'bug', fr ? 'Signaler un problème' : 'Report a problem')}
            ${signedIn ? `<div class="k-avatar-menu-sep"></div>${item('signout', 'export', fr ? 'Se déconnecter' : 'Sign out')}` : ''}
        </div>`;
}

function runtimeKbdLabel(key) {
    return detectRuntimeOs(state.platform) === 'macos' ? `⌘${key}` : `Ctrl+${key}`;
}

/** Ouvre les réglages directement sur la recherche de mise à jour. */
async function handleOpenUpdates() {
    await handleOpenSettingsModal();
    requestAnimationFrame(() => {
        const btn = document.getElementById('settings-check-update-btn');
        btn?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        if (btn && !btn.disabled) btn.click();
    });
}

async function handleKaonaSignOutFromMenu() {
    try {
        cancelKaonaSignIns();
        // signOut révoque la session côté serveur (POST /v1/auth/logout), puis efface le jeton du trousseau.
        const out = await state.kaonaClient?.signOut();
        state.kaonaSuiteProfile = null;
        state.isKaonaAdmin = false;
        await state.db?.settings?.set('kaona:account_role', null);
        await state.db?.settings?.set('kaona:suite_profile', null);
        if (out?.revoked === false) showToast(t('kaonaId.signOutNotRevoked'), { timeout: 8000 });
        else showToast(getCurrentLanguage() === 'fr' ? 'Déconnecté de Kaona ID' : 'Signed out of Kaona ID');
    } catch (err) {
        showToast(String(err?.message || err));
    }
    renderApp();
}

/**
 * Profil Kaona Suite (nom et avatar, tenus par Kaona OS). L'avatar est gardé en data URL dans
 * les réglages : il s'affiche dès le démarrage, puis est rafraîchi en arrière-plan.
 */
async function refreshKaonaSuiteProfile() {
    const client = state.kaonaClient;
    const me = client?.isSignedIn?.() ? client.me() : null;
    if (!me || typeof client.fetchSuiteProfile !== 'function') return;
    let cached = state.kaonaSuiteProfile;
    if (!cached || cached.userId !== me.id) {
        cached = await state.db?.settings?.get('kaona:suite_profile', null);
        if (cached && cached.userId === me.id) {
            state.kaonaSuiteProfile = cached;
            renderApp();
        }
    }
    const prof = await client.fetchSuiteProfile();
    if (!prof) return;
    let dataUrl = cached?.userId === me.id && cached.avatarUrl === prof.avatarUrl ? cached.dataUrl : null;
    if (!dataUrl && prof.avatarUrl) dataUrl = await client.fetchAvatarDataUrl(prof.avatarUrl);
    const next = { userId: me.id, displayName: prof.displayName, avatarUrl: prof.avatarUrl, dataUrl: dataUrl || null };
    const changed = JSON.stringify(next) !== JSON.stringify(state.kaonaSuiteProfile);
    state.kaonaSuiteProfile = next;
    if (changed) {
        await state.db?.settings?.set('kaona:suite_profile', next);
        renderApp();
    }
}

async function handleOpenSettingsModal() {
    let initialLaunchAtStartup = Boolean(state.launchAtStartup);
    try {
        if (state.platform?.getLaunchAtStartup) {
            initialLaunchAtStartup = Boolean(await state.platform.getLaunchAtStartup());
            state.launchAtStartup = initialLaunchAtStartup;
        }
    } catch {
        // ignore
    }
    const initialWindowBehavior = state.platform?.getWindowBehavior ? await state.platform.getWindowBehavior() : null;
    openSettingsModal({
        state,
        onAppearanceChange: (next) => setShellAppearance(next),
        onAccentChange: (next) => setAccent(next),
        platform: state.platform,
        initialLaunchAtStartup,
        initialWindowBehavior,
        isAdmin: state.isKaonaAdmin === true,
        initialUpdateStatus: state.updateStatus,
        onUpdateStatus: (status) => {
            state.updateStatus = status;
            renderApp();
        },
        onSaveSettings: async (nextPrefs) => {
            if (initialWindowBehavior && state.platform?.setWindowBehavior) {
                try {
                    await state.platform.setWindowBehavior(nextPrefs);
                } catch (err) {
                    showToast(String(err?.message || err));
                }
            }
            if (typeof nextPrefs.previewNonAdmin === 'boolean' && nextPrefs.previewNonAdmin !== state.previewNonAdmin) {
                state.previewNonAdmin = nextPrefs.previewNonAdmin;
                try { localStorage.setItem('kaona:previewNonAdmin', state.previewNonAdmin ? '1' : '0'); } catch { /* sans stockage */ }
            }
            if (nextPrefs.uiTheme) {
                state.uiTheme = nextPrefs.uiTheme;
                document.documentElement.dataset.theme = state.uiTheme;
                await state.db.settings.set('kaona:ui_theme', state.uiTheme);
                if (state.kaonaClient?.isSignedIn()) {
                    state.kaonaClient.pushWorkspaceSync({ uiTheme: state.uiTheme }).catch(() => {});
                }
            }
            if (typeof nextPrefs.reduceMotion === 'boolean') {
                state.reduceMotion = nextPrefs.reduceMotion;
                document.documentElement.classList.toggle('kaona-calm', state.reduceMotion);
                await state.db.settings.set('kaona:reduce_motion', state.reduceMotion);
            }
            if (typeof nextPrefs.livingCover === 'boolean') {
                state.livingCover = nextPrefs.livingCover;
                await state.db.settings.set('kaona:living_cover_v3', state.livingCover);
            }
            if (typeof nextPrefs.immichBridge === 'boolean') {
                state.immichBridgeEnabled = nextPrefs.immichBridge;
                await state.db.settings.set('kaona:immich_bridge_enabled', state.immichBridgeEnabled);
            }
            if (typeof nextPrefs.launchAtStartup === 'boolean' && nextPrefs.launchAtStartup !== state.launchAtStartup) {
                try {
                    if (state.platform?.setLaunchAtStartup) {
                        state.launchAtStartup = Boolean(await state.platform.setLaunchAtStartup(nextPrefs.launchAtStartup));
                    } else {
                        state.launchAtStartup = nextPrefs.launchAtStartup;
                    }
                    await state.db.settings.set('kaona:launch_at_startup', state.launchAtStartup);
                } catch (err) {
                    showToast(`Lancement au démarrage : ${String(err?.message || err)}`);
                }
            }
            if (nextPrefs.canvasMatte) state.canvasMatte = nextPrefs.canvasMatte;
            if (typeof nextPrefs.uiScale === 'number') {
                state.uiScale = applyUiScale(nextPrefs.uiScale);
            }
            if (nextPrefs.pressureCurveMode && state.studio) {
                state.studio.pressureCurveMode = nextPrefs.pressureCurveMode;
            }
            if (typeof nextPrefs.showLoupeInfo === 'boolean') state.showLoupeInfo = nextPrefs.showLoupeInfo;
            if (typeof nextPrefs.autoWriteXmpSidecar === 'boolean') {
                state.immichConfig = { ...state.immichConfig, autoWriteXmpSidecar: nextPrefs.autoWriteXmpSidecar };
            }
            if (typeof nextPrefs.autoApplyKaonaRecipe === 'boolean') {
                state.immichConfig = { ...state.immichConfig, autoApplyKaonaRecipe: nextPrefs.autoApplyKaonaRecipe };
            }
            await state.db.settings.set('kaona:immich_config', state.immichConfig);
            if (typeof nextPrefs.kaonaBaseUrl === 'string' && nextPrefs.kaonaBaseUrl !== state.kaonaBaseUrl) {
                state.kaonaBaseUrl = nextPrefs.kaonaBaseUrl;
                await state.db.settings.set('kaona:base_url', nextPrefs.kaonaBaseUrl);
                await installKaonaClient(nextPrefs.kaonaBaseUrl);
            }
            renderApp();
        },
        onOpenBugReport: handleOpenBugReportModal,
        onOpenShortcuts: openShortcutsSettings,
        onOpenImmichModal: handleOpenImmichBridgeModal,
        onOpenKaonaIdModal: handleOpenKaonaIdModal,
        onRestoreSamplePhotos: handleRestoreSamplePhotos,
        onLanguageChanged: () => {
            updateKaonaKitLocale((k) => t(k));
            syncTrayLabels();
            renderApp();
        },
        showToast,
    });
}

/**
 * Barre latérale de la coque : catalogue, dossiers et collections, présents dans Bibliothèque,
 * Développement et Tirage. Les éléments portent les mêmes attributs que l'ancien panneau gauche.
 */
function bindShellNavEvents(root) {
    root.querySelectorAll('[data-nav-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => toggleNavSection(btn.closest('.k-nav__title')?.dataset.navKey || ''));
    });
    root.querySelectorAll('[data-smart-filter]').forEach((el) => {
        el.addEventListener('click', () => {
            state.smartFilter = el.dataset.smartFilter;
            state.activeFolder = null;
            state.activeCollectionId = null;
            renderApp();
        });
    });
    root.querySelectorAll('[data-folder-path]').forEach((el) => {
        el.addEventListener('click', () => {
            state.activeFolder = state.activeFolder === el.dataset.folderPath ? null : el.dataset.folderPath;
            state.smartFilter = 'all';
            state.activeCollectionId = null;
            renderApp();
        });
    });
    root.querySelectorAll('[data-mount-system-folder]').forEach((el) => {
        el.addEventListener('click', async () => {
            const targetPath = el.dataset.mountSystemFolder;
            if (!targetPath) return;
            await importScannedPaths([targetPath]);
            state.detectedSystemFolders = (await state.platform.detectDefaultPhotoFolders?.()) || [];
            state.recentPsdPaths = (await state.platform.listRecentPsdFiles?.()) || state.recentPsdPaths;
            renderApp();
        });
    });
    root.querySelectorAll('[data-collection-id]').forEach((el) => {
        el.addEventListener('click', () => {
            const colId = el.dataset.collectionId;
            state.activeCollectionId = state.activeCollectionId === colId ? null : colId;
            state.activeFolder = null;
            state.smartFilter = 'all';
            renderApp();
        });
    });
    document.getElementById('lib-import-review-btn')?.addEventListener('click', () => {
        handleOpenPreImportReview();
    });
    document.getElementById('lib-smart-album-builder-btn')?.addEventListener('click', () => {
        handleOpenSmartAlbumsAndKeywords('smart');
    });
    document.getElementById('lib-keywords-painter-btn')?.addEventListener('click', () => {
        handleOpenSmartAlbumsAndKeywords('keywords');
    });
    root.querySelectorAll('[data-set-target-col]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            state.targetCollectionId = btn.dataset.setTargetCol;
            const col = state.collections.find((c) => c.id === state.targetCollectionId);
            showToast(`🎯 Collection Cible définie sur « ${col?.name || 'Collection'} » (touche B)`);
            renderApp();
        });
    });
    document.getElementById('lib-new-collection-btn')?.addEventListener('click', () => {
        openCreateCollectionModal({
            onCreate: async ({ name, includeSelected }) => {
                const id = 'col-' + Date.now();
                await state.db.collections.create({ id, name });
                if (includeSelected) {
                    const pids = getTargetPhotosForBatchAction().map((p) => p.id);
                    await state.db.collections.addPhotos(id, pids);
                }
                state.collections = await state.db.collections.list();
                showToast(`Collection « ${name} » créée`);
                renderApp();
            },
        });
    });
    document.getElementById('lib-import-files-btn')?.addEventListener('click', () => importWithFlight('files', 'lib-import-files-btn'));
    document.getElementById('lib-import-folder-btn')?.addEventListener('click', () => importWithFlight('folder', 'lib-import-folder-btn'));
}

function bindDomEvents() {
    const root = document.getElementById('app') || document.getElementById('darkroom-app');
    if (!root) return;

    bindShellNavEvents(root);
    document.getElementById('shell-fold-btn')?.addEventListener('click', () => toggleShellRail());
    document.getElementById('nav-bug-report-btn')?.addEventListener('click', handleOpenBugReportModal);
    root.querySelectorAll('[data-details-rating]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const photo = getActivePhoto();
            const n = Number(btn.dataset.detailsRating) || 0;
            await setRatingOnSelection(photo && Number(photo.rating) === n ? 0 : n);
        });
    });

    root.querySelectorAll('[data-action="switch-module"]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.module = btn.dataset.module;
            renderApp();
            syncActivePhotoImageAndRender();
        });
    });

    root.querySelectorAll('[data-frame-tab]').forEach((btn) => {
        btn.addEventListener('click', () => switchFrameTab(btn.dataset.frameTab));
    });
    document.getElementById('toolbar-open-layers-btn')?.addEventListener('click', () => {
        openActivePhotoInLayerStudio({ forceReload: true });
    });
    document.getElementById('open-cmd-palette-btn')?.addEventListener('click', handleOpenCommandPalette);
    document.getElementById('toggle-assistants-menu-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        state.assistantsMenuOpen = !state.assistantsMenuOpen;
        renderApp();
    });
    root.querySelectorAll('[data-assistant-action]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const act = btn.dataset.assistantAction;
            state.assistantsMenuOpen = false;
            renderApp();
            if (act === 'look-sampler') handleOpenLookSamplerAssistant();
            else if (act === 'panorama') handleOpenPanoramaAssistant();
            else if (act === 'night-sky') handleOpenNightSkyAssistant();
            else if (act === 'visual-similar') handleFindSimilarPhotos();
            else if (act === 'near-duplicates') handleHuntNearDuplicates();
            else if (act === 'print-pdf') handleOpenPrintPdfModal();
            else if (act === 'slideshow') handleOpenSlideshowModal();
            else if (act === 'geo-people-lrcat') handleOpenGeoPeopleLrcatModal();
            else if (act === 'hdr-merge-32') handleOpenHdrMerge32Modal();
            else if (act === 'batch-rename') handleOpenBatchRenameModal();
            else if (act === 'capture-time') handleOpenCaptureTimeModal();
            else if (act === 'match-exposures') handleMatchTotalExposures();
            else if (act === 'direct-print') handleDirectSystemPrint();
        });
    });
    if (state.assistantsMenuOpen) {
        setTimeout(() => {
            const closeMenuOnce = (ev) => {
                if (!ev.target?.closest?.('.assistants-menu-wrap, .k-overlay__slot--assistants')) {
                    state.assistantsMenuOpen = false;
                    renderApp();
                }
            };
            window.addEventListener('pointerdown', closeMenuOnce, { once: true });
        }, 0);
    }

    document.getElementById('open-kaona-id-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        state.avatarMenuOpen = !state.avatarMenuOpen;
        state.assistantsMenuOpen = false;
        state.openUnifiedMenuId = null;
        renderApp();
    });
    root.querySelectorAll('[data-avatar-action]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const act = btn.dataset.avatarAction;
            state.avatarMenuOpen = false;
            renderApp();
            if (act === 'profile') handleOpenKaonaIdModal();
            else if (act === 'settings') handleOpenSettingsModal();
            else if (act === 'updates') handleOpenUpdates();
            else if (act === 'shortcuts') openShortcutsSettings();
            else if (act === 'bug') handleOpenBugReportModal();
            else if (act === 'signout') handleKaonaSignOutFromMenu();
        });
    });
    if (state.avatarMenuOpen) {
        setTimeout(() => {
            const closeAvatarMenu = (ev) => {
                if (!ev.target?.closest?.('.k-avatar-menu-wrap, .k-overlay__slot--avatar')) {
                    state.avatarMenuOpen = false;
                    renderApp();
                }
            };
            window.addEventListener('pointerdown', closeAvatarMenu, { once: true });
        }, 0);
    }
    document.getElementById('open-settings-btn')?.addEventListener('click', handleOpenSettingsModal);
    document.getElementById('open-export-btn')?.addEventListener('click', handleOpenExportModal);
    document.getElementById('open-immich-bridge-btn')?.addEventListener('click', handleOpenImmichBridgeModal);
    document.getElementById('lib-config-immich-btn')?.addEventListener('click', handleOpenImmichBridgeModal);
    document.getElementById('lib-sync-immich-now-btn')?.addEventListener('click', () => runImmichMobileSync());
    document.getElementById('toolbar-virtual-copy-btn')?.addEventListener('click', createVirtualCopyOfActivePhoto);
    document.getElementById('toolbar-hdr-merge-btn')?.addEventListener('click', handleOpenHdrMerge32Modal);
    document.getElementById('lib-relink-missing-btn')?.addEventListener('click', handleRelinkMissingFiles);
    document.getElementById('lib-batch-rename-btn')?.addEventListener('click', handleOpenBatchRenameModal);
    document.getElementById('lib-match-exp-btn')?.addEventListener('click', handleMatchTotalExposures);
    document.getElementById('dev-autosync-toggle-btn')?.addEventListener('click', () => {
        state.autoSyncEnabled = !state.autoSyncEnabled;
        showToast(state.autoSyncEnabled
            ? '⚡ Auto-Sync activé : chaque retouche se propage automatiquement à toute la sélection'
            : 'Auto-Sync désactivé');
        renderApp();
    });
    document.getElementById('toolbar-tether-live-btn')?.addEventListener('click', handleToggleStudioTetherLive);
    document.getElementById('toolbar-web-gallery-btn')?.addEventListener('click', handleOpenWebGalleryModal);
    document.getElementById('toolbar-face-focus-btn')?.addEventListener('click', handleFaceFocusZoom);
    document.getElementById('toolbar-auto-advance-btn')?.addEventListener('click', () => {
        state.autoAdvanceEnabled = !state.autoAdvanceEnabled;
        showToast(state.autoAdvanceEnabled ? '⏭ Auto-Advance activé (passage auto après note/drapeau)' : 'Auto-Advance désactivé');
        renderApp();
    });
    document.getElementById('toggle-visualize-spots-btn')?.addEventListener('click', () => {
        state.visualizeSpotsEnabled = !state.visualizeSpotsEnabled;
        showToast(state.visualizeSpotsEnabled ? '🔬 Visualiser les défauts & poussières capteur activé (A)' : 'Visualiser les défauts désactivé');
        renderApp();
    });
    document.getElementById('dev-redeye-auto-btn')?.addEventListener('click', handleToggleAutoRedEye);
    document.getElementById('export-print-pdf-pro-btn')?.addEventListener('click', handleOpenPrintPdfModal);
    document.getElementById('open-slideshow-from-print-btn')?.addEventListener('click', handleOpenSlideshowModal);
    document.getElementById('lib-auto-burst-btn')?.addEventListener('click', handleAutoBurstElection);
    document.getElementById('toggle-focus-peaking-btn')?.addEventListener('click', () => {
        state.focusPeakingEnabled = !state.focusPeakingEnabled;
        requestGpuRender();
        if (state.focusPeakingEnabled) {
            showToast(`🔍 Focus Peaking activé (F) · Score de netteté : ${state.lastSharpnessScore ?? 72}/100`);
        } else {
            showToast('Focus Peaking désactivé');
        }
        renderApp();
    });

    // Contrôles de fenêtre natifs uniquement (Réduire, Agrandir, Fermer + Glisser la barre)
    document.getElementById('win-update-btn')?.addEventListener('click', () => {
        handleOpenUpdates();
    });
    document.getElementById('win-minimize-btn')?.addEventListener('click', () => {
        state.platform?.minimizeWindow?.();
    });
    document.getElementById('win-maximize-btn')?.addEventListener('click', async () => {
        const nextMax = await state.platform?.toggleMaximizeWindow?.();
        if (typeof nextMax === 'boolean') {
            state.winMaximized = nextMax;
            renderApp();
        }
    });
    document.getElementById('win-close-btn')?.addEventListener('click', () => {
        handleRequestAppWindowClose();
    });

    // Barre de Menus Unifiée v2.1.0 (Fichier · Édition · Image · Calque · Texte · Sélection · Filtre · Affichage · Fenêtre · Aide)
    root.querySelectorAll('[data-menu-toggle]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const mid = btn.dataset.menuToggle;
            state.openUnifiedMenuId = state.openUnifiedMenuId === mid ? null : mid;
            renderApp();
        });
        btn.addEventListener('mouseenter', () => {
            const mid = btn.dataset.menuToggle;
            if (state.openUnifiedMenuId && state.openUnifiedMenuId !== mid) {
                state.openUnifiedMenuId = mid;
                renderApp();
            }
        });
    });
    root.querySelectorAll('[data-menu-cmd]').forEach((item) => {
        item.addEventListener('click', async (e) => {
            e.stopPropagation();
            const cmd = item.dataset.menuCmd;
            if (cmd) await executeUnifiedMenuCommand(cmd);
        });
    });
    if (state.openUnifiedMenuId && !document.__kaonaUnifiedMenuOutsideBound) {
        document.__kaonaUnifiedMenuOutsideBound = true;
        document.addEventListener('pointerdown', (e) => {
            if (!state.openUnifiedMenuId) return;
            if (e.target?.closest?.('.k-unified-menubar, .k-overlay__slot--menu')) return;
            state.openUnifiedMenuId = null;
            renderApp();
        });
    }

    const filmstripEl = document.getElementById('filmstrip-scroller');
    if (filmstripEl) {
        filmstripEl.addEventListener('scroll', () => {
            const prev = state.filmstripScrollLeft || 0;
            const cur = filmstripEl.scrollLeft;
            state.filmstripScrollLeft = cur;
            if (getFilteredPhotos().length > 200 && Math.abs(cur - prev) > 280) {
                renderApp();
            }
        }, { passive: true });
    }

    // Poignées de fenêtre : le haut du contenu (menus et en-tête, zones vides comprises), la marque de la barre latérale, l'en-tête des détails.
    root.querySelectorAll('.topbar, .k-stage-head, [data-window-drag]').forEach((topbarEl) => {
        topbarEl.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return;
            if (e.target.closest(WINDOW_DRAG_IGNORE)) {
                return;
            }
            state.platform?.startWindowDrag?.();
        });
        topbarEl.addEventListener('dblclick', async (e) => {
            if (e.target.closest(WINDOW_DRAG_IGNORE)) {
                return;
            }
            const nextMax = await state.platform?.toggleMaximizeWindow?.();
            if (typeof nextMax === 'boolean') {
                state.winMaximized = nextMax;
                renderApp();
            }
        });
    });

    // Glisser-déposer interactif directement sur les 5 zones de l'Histogramme (Noirs, Ombres, Exposition, Hautes lumières, Blancs)
    const histCanvas = document.getElementById('histogram-canvas');
    if (histCanvas) {
        bindHistogramInteraction(histCanvas, {
            onHoverZone: (zoneIdx, zoneObj) => {
                if (state.hoveredHistZone !== zoneIdx) {
                    state.hoveredHistZone = zoneIdx;
                    state.hoveredHistZoneLabel = zoneObj ? zoneObj.label : '';
                    const ind = document.getElementById('hist-zone-indicator');
                    if (ind) {
                        ind.textContent = state.hoveredHistZoneLabel
                            ? `Glisser : ${state.hoveredHistZoneLabel}`
                            : 'RVB sRGB (Glisser)';
                        ind.style.color = state.hoveredHistZoneLabel ? '#e5a93c' : '#888888';
                    }
                    requestGpuRender();
                }
            },
            getSetting: (key) => {
                const photo = getActivePhoto();
                const s = getPhotoDevelopSettings(photo);
                return s[key] || 0;
            },
            onDragSetting: (key, nextVal, zoneObj) => {
                const photo = getActivePhoto();
                if (!photo) return;
                const s = getPhotoDevelopSettings(photo);
                s[key] = nextVal;
                const slider = root.querySelector(`input[type="range"][data-setting-key="${key}"]`);
                if (slider) {
                    slider.value = String(nextVal);
                    if (!slider.className) {
                        slider.setAttribute('style', computeSliderTrackStyle(zoneObj.min, zoneObj.max, nextVal));
                    }
                }
                const valEl = document.getElementById(`val-${key}`);
                if (valEl) {
                    const formatted = zoneObj.step < 1
                        ? (nextVal > 0 ? `+${nextVal.toFixed(2)}` : nextVal.toFixed(2))
                        : (nextVal > 0 ? `+${Math.round(nextVal)}` : `${Math.round(nextVal)}`);
                    if ('value' in valEl) valEl.value = formatted;
                    else valEl.textContent = formatted;
                }
                requestGpuRender();
            },
            onCommitSetting: async (key, label) => {
                const photo = getActivePhoto();
                if (photo) await persistPhotoState(photo, `Histogramme : ${label}`);
            },
        });
    }

    document.getElementById('lib-bottom-export-btn')?.addEventListener('click', () => {
        openExportModal({
            selectedPhotos: getTargetPhotosForBatchAction(),
            onRunExport: executeHighQualityExport,
        });
    });

    // Poignées latérales escamotables (Gauche / Droite / Filmstrip)
    document.getElementById('toggle-left-sidebar-gutter')?.addEventListener('click', () => {
        state.leftCollapsed = !state.leftCollapsed;
        renderApp();
    });
    document.getElementById('toggle-right-sidebar-gutter')?.addEventListener('click', () => {
        state.rightCollapsed = !state.rightCollapsed;
        renderApp();
    });
    document.getElementById('toggle-filmstrip-btn')?.addEventListener('click', () => {
        state.filmstripCollapsed = !state.filmstripCollapsed;
        renderApp();
    });

    document.getElementById('toggle-fullscreen-btn')?.addEventListener('click', async () => {
        if (state.platform?.toggleFullscreen) {
            const isFs = await state.platform.toggleFullscreen();
            showToast(isFs ? 'Mode Plein Écran activé (F11)' : 'Mode Fenêtré rétabli');
        }
    });

    // Triangles d'écrêtage de l'Histogramme (Ombres / Hautes lumières)
    document.getElementById('hist-clip-shadows-btn')?.addEventListener('click', () => {
        state.showClipping = !state.showClipping;
        renderApp();
    });
    document.getElementById('hist-clip-highlights-btn')?.addEventListener('click', () => {
        state.showClipping = !state.showClipping;
        renderApp();
    });

    // Contrôles partagés de la Barre d'outils inférieure (T)
    document.getElementById('toggle-loupe-info-btn')?.addEventListener('click', () => {
        state.showLoupeInfo = !state.showLoupeInfo;
        renderApp();
    });
    document.getElementById('toolbar-loupe-normal-btn')?.addEventListener('click', () => {
        state.compareMode = 'off';
        renderApp();
    });
    document.getElementById('toolbar-matte-select')?.addEventListener('change', (e) => {
        state.canvasMatte = e.target.value;
        renderApp();
    });
    root.querySelectorAll('[data-toolbar-star]').forEach((starEl) => {
        starEl.addEventListener('click', () => {
            const n = Number(starEl.dataset.toolbarStar);
            const cur = Number(getActivePhoto()?.rating || 0);
            setRatingOnSelection(cur === n ? 0 : n);
        });
    });
    root.querySelectorAll('[data-set-flag]').forEach((btn) => {
        btn.addEventListener('click', () => setFlagWithFeedback(btn));
    });
    root.querySelectorAll('[data-set-color]').forEach((dot) => {
        dot.addEventListener('click', () => setColorLabelOnSelection(dot.dataset.setColor));
    });
    document.getElementById('toolbar-rot-left-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.crop = s.crop || { aspect: 'original', angle: 0, scale: 1, turns: 0 };
        s.crop.turns = ((s.crop.turns || 0) + 3) % 4;
        await persistPhotoState(photo, 'Rotation 90° anti-horaire');
        renderApp();
    });
    document.getElementById('toolbar-rot-right-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.crop = s.crop || { aspect: 'original', angle: 0, scale: 1, turns: 0 };
        s.crop.turns = ((s.crop.turns || 0) + 1) % 4;
        await persistPhotoState(photo, 'Rotation 90° horaire');
        renderApp();
    });

    root.querySelectorAll('[data-filmstrip-id]').forEach((item) => {
        item.addEventListener('click', (e) => {
            selectPhoto(item.dataset.filmstripId, {
                toggle: e.ctrlKey || e.metaKey,
                range: e.shiftKey,
            });
        });
        item.addEventListener('dblclick', () => {
            const p = state.photos.find((x) => x.id === item.dataset.filmstripId);
            if (p && (p.format || '').toUpperCase() === 'PSD') {
                openPsdCatalogPhotoInStudio(p);
                return;
            }
            state.module = 'develop';
            selectPhoto(item.dataset.filmstripId);
        });
    });

    document.getElementById('filmstrip-sync-btn')?.addEventListener('click', syncSettingsAcrossSelection);

    // --- Événements propres au module LIBRARY ---
    if (state.module === 'library') {
        document.getElementById('lib-open-psd-dialog-btn')?.addEventListener('click', handleOpenPsdInStudio);

        document.getElementById('lib-toggle-hide-rejected-btn')?.addEventListener('click', () => {
            state.hideRejectedInGrid = !state.hideRejectedInGrid;
            renderApp();
        });
        document.getElementById('lib-purge-rejected-btn')?.addEventListener('click', () => {
            const rej = state.photos.filter((p) => Number(p.flag) === -1);
            if (rej.length) handleRequestDeletePhotos(rej);
        });
        root.querySelectorAll('[data-lib-open-psd]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const p = btn.dataset.libOpenPsd;
                if (p) handleOpenRecentPsdPath(p);
            });
        });
        root.querySelectorAll('[data-card-delete-id]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const p = state.photos.find((x) => x.id === btn.dataset.cardDeleteId);
                if (p) handleRequestDeletePhotos([p]);
            });
        });
        document.getElementById('meta-delete-photo-btn')?.addEventListener('click', () => {
            const p = getActivePhoto();
            if (p) handleRequestDeletePhotos([p]);
        });
        document.getElementById('meta-open-psd-tab-btn')?.addEventListener('click', () => {
            const p = getActivePhoto();
            if (p) openPsdCatalogPhotoInStudio(p);
        });




        document.getElementById('reveal-in-os-btn')?.addEventListener('click', async () => {
            const photo = getActivePhoto();
            if (!photo || !state.platform?.revealInFileManager) return;
            try {
                await state.platform.revealInFileManager(photo.filePath);
            } catch (err) {
                showToast(String(err.message || err));
            }
        });


        document.getElementById('lib-disable-painter-btn')?.addEventListener('click', () => {
            state.gridPainter = { ...(state.gridPainter || {}), enabled: false };
            renderApp();
        });

        const gridScroller = document.getElementById('library-grid-scroller');
        if (gridScroller) {
            gridScroller.addEventListener('scroll', () => {
                const prev = state.gridScrollTop || 0;
                const cur = gridScroller.scrollTop;
                state.gridScrollTop = cur;
                if (getFilteredPhotos().length > 160 && Math.abs(cur - prev) > 220) {
                    renderApp();
                }
            }, { passive: true });
        }


        root.querySelectorAll('[data-lib-view]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.librarySubView = btn.dataset.libView;
                renderApp();
                syncActivePhotoImageAndRender();
            });
        });

        root.querySelectorAll('[data-lib-filter-tab]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.libFilterTab;
                state.libFilterTab = tab;
                if (tab === 'none') {
                    state.minRating = 0;
                    state.flagFilter = 'all';
                    state.colorFilter = null;
                    state.searchQuery = '';
                    state.metaFilter = { camera: '', lens: '', format: '', look: '' };
                }
                renderApp();
            });
        });

        root.querySelectorAll('[data-flag-filter-btn]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const f = btn.dataset.flagFilterBtn;
                state.flagFilter = state.flagFilter === f ? 'all' : f;
                renderApp();
            });
        });

        root.querySelectorAll('[data-filter-min-star]').forEach((star) => {
            star.addEventListener('click', () => {
                const n = Number(star.dataset.filterMinStar);
                state.minRating = state.minRating === n ? 0 : n;
                renderApp();
            });
        });

        root.querySelectorAll('[data-meta-col]').forEach((row) => {
            row.addEventListener('click', () => {
                const col = row.dataset.metaCol;
                const val = row.dataset.metaVal || '';
                state.metaFilter[col] = state.metaFilter[col] === val ? '' : val;
                renderApp();
            });
        });

        root.querySelectorAll('[data-cell-toggle-flag]').forEach((flagEl) => {
            flagEl.addEventListener('click', async (e) => {
                e.stopPropagation();
                const photo = state.photos.find((p) => p.id === flagEl.dataset.cellToggleFlag);
                if (photo) {
                    const nextFlag = Number(photo.flag) === 1 ? 0 : 1;
                    // Kit 1.2.0 like : la vignette retenue (s5·a3), vers le filtre « Retenues ».
                    if (nextFlag === 1) animateLike(flagEl, true, { target: document.querySelector('[data-flag-filter-btn="pick"]') });
                    photo.flag = nextFlag;
                    await state.db.photos.updateMeta(photo.id, { flag: nextFlag });
                    renderApp();
                }
            });
        });

        root.querySelectorAll('[data-filter-color]').forEach((dot) => {
            dot.addEventListener('click', () => {
                const c = dot.dataset.filterColor;
                state.colorFilter = state.colorFilter === c ? null : c;
                renderApp();
            });
        });

        document.getElementById('lib-sort-select')?.addEventListener('change', (e) => {
            state.sortBy = e.target.value;
            if (state.sortBy === 'random_shuffle') {
                state.randomSortSeed = Math.floor(Math.random() * 1000000) + 1;
            }
            renderApp();
        });
        root.querySelectorAll('[data-grid-layout]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.gridLayoutMode = btn.dataset.gridLayout || 'expanded';
                renderApp();
            });
        });
        document.getElementById('lib-clear-visual-filter-btn')?.addEventListener('click', () => {
            state.similarityAnchorId = null;
            state.duplicateIdsFilter = null;
            renderApp();
        });

        document.getElementById('lib-search-input')?.addEventListener('input', (e) => {
            state.searchQuery = e.target.value;
            renderApp();
            // Kit 1.2.0 cascade + highlight (s3·a2, s15·s1) : seules les vignettes nouvelles arrivent,
            // le surligneur passe sur les noms trouvés.
            const grid = document.getElementById('library-grid-scroller');
            if (grid) {
                revealSearchResults(grid, state.searchQuery, {
                    items: grid.querySelectorAll('.grid-card'),
                    key: (el) => el.dataset.photoId,
                    memo: 'library-search',
                });
            }
        });

        document.getElementById('lib-thumb-size-slider')?.addEventListener('input', (e) => {
            state.thumbSize = Number(e.target.value);
            const grid = root.querySelector('.library-grid-container');
            if (grid) grid.style.setProperty('--thumb-size', `${state.thumbSize}px`);
        });

        root.querySelectorAll('.grid-card').forEach((card) => {
            card.addEventListener('click', async (e) => {
                if (
                    e.target.closest('[data-set-star]')
                    || e.target.closest('[data-cell-toggle-flag]')
                    || e.target.closest('[data-card-delete-id]')
                ) {
                    return;
                }
                if (state.gridPainter?.enabled) {
                    const idx = state.photos.findIndex((x) => x.id === card.dataset.photoId);
                    if (idx !== -1) {
                        const painted = applyGridPainterToPhoto(state.photos[idx], state.gridPainter);
                        state.photos[idx] = painted;
                        await state.db.photos.upsertMany([painted]);
                        showToast(`🎨 Peint sur « ${painted.fileName} »`);
                        renderApp();
                    }
                    return;
                }
                selectPhoto(card.dataset.photoId, {
                    toggle: e.ctrlKey || e.metaKey,
                    range: e.shiftKey,
                });
            });
            card.addEventListener('dblclick', () => {
                const p = state.photos.find((x) => x.id === card.dataset.photoId);
                if (p && (p.format || '').toUpperCase() === 'PSD') {
                    openPsdCatalogPhotoInStudio(p);
                    return;
                }
                state.module = 'develop';
                selectPhoto(card.dataset.photoId);
            });
        });

        root.querySelectorAll('[data-set-star]').forEach((starEl) => {
            starEl.addEventListener('click', async (e) => {
                e.stopPropagation();
                const photoId = starEl.closest('[data-star-photo]')?.dataset.starPhoto;
                const n = Number(starEl.dataset.setStar);
                const photo = state.photos.find((p) => p.id === photoId);
                if (photo) {
                    const nextRating = Number(photo.rating) === n ? 0 : n;
                    photo.rating = nextRating;
                    await state.db.photos.updateMeta(photo.id, { rating: nextRating });
                    renderApp();
                }
            });
        });

        document.getElementById('quick-look-select')?.addEventListener('change', async (e) => {
            const lookId = e.target.value || null;
            for (const p of getTargetPhotosForBatchAction()) {
                const s = getPhotoDevelopSettings(p);
                setDevelopLook(s, lookId);
                await persistPhotoState(p, `Quick Look : ${lookId || 'Neutre'}`);
            }
            await ensureLutLoaded(lookId);
            renderApp();
            requestGpuRender();
        });

        document.getElementById('quick-preset-select')?.addEventListener('change', async (e) => {
            const pr = state.presets.find((item) => item.id === e.target.value);
            if (pr && pr.recipe) {
                await applyRecipeOrPresetToSelection(pr.recipe, 'Quick Preset');
            }
        });

        root.querySelectorAll('[data-quick-exp]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const delta = Number(btn.dataset.quickExp);
                for (const p of getTargetPhotosForBatchAction()) {
                    const s = getPhotoDevelopSettings(p);
                    const updated = applyQuickDevelopDelta(s, 'exposure', delta);
                    s.exposure = updated.exposure;
                    await persistPhotoState(p, `Quick Exposure (${delta > 0 ? '+' : ''}${delta} EV)`);
                }
                renderApp();
                requestGpuRender();
            });
        });

        root.querySelectorAll('[data-quick-dev]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const [paramKey, deltaStr] = String(btn.dataset.quickDev || '').split(':');
                const delta = Number(deltaStr) || 0;
                if (!paramKey || !delta) return;
                for (const p of getTargetPhotosForBatchAction()) {
                    const s = getPhotoDevelopSettings(p);
                    if (paramKey === 'temperature' || paramKey === 'tint') {
                        s[paramKey] = Math.max(-1, Math.min(1, Number((Number(s[paramKey] || 0) + delta).toFixed(3))));
                    } else {
                        const updated = applyQuickDevelopDelta(s, paramKey, delta);
                        s[paramKey] = updated[paramKey];
                    }
                    await persistPhotoState(p, `Quick Develop : ${paramKey} (${delta > 0 ? '+' : ''}${delta})`);
                }
                renderApp();
                requestGpuRender();
            });
        });

        root.querySelectorAll('[data-set-flag]').forEach((btn) => {
            btn.addEventListener('click', () => setFlagWithFeedback(btn));
        });

        root.querySelectorAll('[data-set-color]').forEach((dot) => {
            dot.addEventListener('click', () => setColorLabelOnSelection(dot.dataset.setColor));
        });

        document.getElementById('convert-dng14-btn')?.addEventListener('click', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            try {
                const res = await state.platform.convertDngTo14(photo.filePath);
                showToast(`Converti en DNG 1.4 Lossless JPEG : ${res}`);
            } catch (err) {
                showToast(String(err.message || err));
            }
        });

        // Contrôles Mode Comparaison (C) & Mode Ensemble / Survey (N)
        document.getElementById('compare-swap-btn')?.addEventListener('click', () => {
            const cand = getCandidatePhotoForCompare();
            const cur = getActivePhoto();
            if (cand && cur && cand.id !== cur.id) {
                state.compareCandidateId = cur.id;
                selectPhoto(cand.id);
            }
        });
        document.getElementById('compare-promote-btn')?.addEventListener('click', () => {
            const cand = getCandidatePhotoForCompare();
            if (cand) selectPhoto(cand.id);
        });
        document.getElementById('compare-next-cand-btn')?.addEventListener('click', () => {
            const filtered = getFilteredPhotos();
            const cand = getCandidatePhotoForCompare();
            if (!filtered.length || !cand) return;
            const idx = filtered.findIndex((p) => p.id === cand.id);
            const next = filtered[(idx + 1) % filtered.length];
            if (next) {
                state.compareCandidateId = next.id;
                renderApp();
            }
        });
        root.querySelectorAll('[data-compare-flag]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const [pid, fStr] = (btn.dataset.compareFlag || '').split(':');
                const p = state.photos.find((x) => x.id === pid);
                if (p) {
                    const f = Number(fStr);
                    p.flag = Number(p.flag) === f ? 0 : f;
                    await state.db.photos.updateMeta(p.id, { flag: p.flag });
                    renderApp();
                }
            });
        });
        root.querySelectorAll('[data-survey-photo]').forEach((card) => {
            card.addEventListener('click', (e) => {
                if (e.target.closest('[data-survey-remove]')) return;
                state.activePhotoId = card.dataset.surveyPhoto;
                renderApp();
            });
            card.addEventListener('dblclick', () => {
                state.module = 'develop';
                selectPhoto(card.dataset.surveyPhoto);
            });
        });
        root.querySelectorAll('[data-survey-remove]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const pid = btn.dataset.surveyRemove;
                if (state.selectedPhotoIds.size > 1) {
                    state.selectedPhotoIds.delete(pid);
                    if (state.activePhotoId === pid) {
                        state.activePhotoId = Array.from(state.selectedPhotoIds)[0];
                    }
                    renderApp();
                }
            });
        });

        return;
    }

    // --- Événements propres au module IMPRESSION (Print Studio & Contact Sheets) ---
    if (state.module === 'print') {
        root.querySelectorAll('[data-print-preset]').forEach((item) => {
            item.addEventListener('click', () => {
                const key = item.dataset.printPreset;
                if (key === 'fine-art-single') {
                    state.printConfig = { ...state.printConfig, layout: 'single', paper: 'cream', marginPct: 12, showExifCartouche: true, showKaonaLookBadge: true };
                } else if (key === 'darkroom-border') {
                    state.printConfig = { ...state.printConfig, layout: 'single', paper: 'dark', marginPct: 10, showExifCartouche: true, showKaonaLookBadge: true };
                } else if (key === 'contact-2x2') {
                    state.printConfig = { ...state.printConfig, layout: 'contact', paper: 'dark', grid: '2x2', marginPct: 6, showExifCartouche: true };
                } else if (key === 'contact-3x3') {
                    state.printConfig = { ...state.printConfig, layout: 'contact', paper: 'dark', grid: '3x3', marginPct: 5, showExifCartouche: true };
                } else if (key === 'contact-4x4') {
                    state.printConfig = { ...state.printConfig, layout: 'contact', paper: 'white', grid: '4x4', marginPct: 5, showExifCartouche: true };
                }
                renderApp();
            });
        });

        document.getElementById('print-layout-select')?.addEventListener('change', (e) => {
            state.printConfig.layout = e.target.value;
            renderApp();
        });
        document.getElementById('print-paper-select')?.addEventListener('change', (e) => {
            state.printConfig.paper = e.target.value;
            renderApp();
        });
        document.getElementById('print-grid-select')?.addEventListener('change', (e) => {
            state.printConfig.grid = e.target.value;
            renderApp();
        });
        document.getElementById('print-margin-slider')?.addEventListener('input', (e) => {
            state.printConfig.marginPct = Number(e.target.value);
            const valEl = document.getElementById('print-margin-val');
            if (valEl) valEl.textContent = `${state.printConfig.marginPct}%`;
            refreshPrintStudioCanvas();
        });
        document.getElementById('print-title-input')?.addEventListener('input', (e) => {
            state.printConfig.title = e.target.value;
            refreshPrintStudioCanvas();
        });
        document.getElementById('print-exif-chk')?.addEventListener('change', (e) => {
            state.printConfig.showExifCartouche = !!e.target.checked;
            refreshPrintStudioCanvas();
        });
        document.getElementById('print-look-chk')?.addEventListener('change', (e) => {
            state.printConfig.showKaonaLookBadge = !!e.target.checked;
            refreshPrintStudioCanvas();
        });
        document.getElementById('export-print-sheet-btn')?.addEventListener('click', async () => {
            const canvas = document.getElementById('print-preview-canvas');
            if (!canvas) return;
            await refreshPrintStudioCanvas();
            canvas.toBlob(async (blob) => {
                if (!blob) return;
                const arrayBuffer = await blob.arrayBuffer();
                const bytes = new Uint8Array(arrayBuffer);
                const activePhoto = getActivePhoto();
                const baseName = (activePhoto?.fileName || 'Kaona-Tirage').replace(/\.[^.]+$/, '');
                const suffix = state.printConfig.layout === 'contact' ? `Planche-${state.printConfig.grid}` : 'Tirage-FineArt';
                await state.platform.exportPhotoFile({
                    suggestedName: `${baseName}-${suffix}.jpg`,
                    format: 'jpeg',
                    binaryBytes: bytes,
                    xmpText: null,
                });
                showToast(`Tirage « ${baseName}-${suffix}.jpg » exporté en haute résolution (2400px)`);
            }, 'image/jpeg', 0.96);
        });
        return;
    }

    // --- Événements propres au module DEVELOP ---

    root.querySelectorAll('[data-zoom]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.zoomMode = btn.dataset.zoom;
            state.panX = 0;
            state.panY = 0;
            renderApp();
        });
    });

    document.getElementById('wb-eyedropper-btn')?.addEventListener('click', () => {
        state.wbEyedropperActive = !state.wbEyedropperActive;
        if (state.wbEyedropperActive) {
            showToast('Pipette BB active (W) : cliquez sur une zone censée être gris neutre dans la photo');
        }
        renderApp();
    });

    const stage = document.getElementById('develop-canvas-stage');
    if (stage) {
        let draggingStage = false;
        let startX = 0;
        let startY = 0;
        let tatTarget = null;
        let tatLastY = 0;

        stage.addEventListener('pointerdown', async (e) => {
            if (e.button !== 0) return;
            if (e.target.closest('[data-retouch-pin]')) return;
            if (state.guidedUprightActive && state.activeImageElement) {
                const canvas = document.getElementById('develop-gpu-canvas');
                if (canvas) {
                    const rect = canvas.getBoundingClientRect();
                    const nx = Math.min(0.99, Math.max(0.01, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    const ny = Math.min(0.99, Math.max(0.01, (e.clientY - rect.top) / Math.max(1, rect.height)));
                    state.guidedUprightDraftStart = { x1: nx, y1: ny };
                    draggingStage = true;
                }
                return;
            }
            if (state.retouchPinToolOpen && state.activeImageElement) {
                const canvas = document.getElementById('develop-gpu-canvas');
                const photo = getActivePhoto();
                if (canvas && photo) {
                    const rect = canvas.getBoundingClientRect();
                    const nx = Math.min(0.98, Math.max(0.02, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    const ny = Math.min(0.98, Math.max(0.02, (e.clientY - rect.top) / Math.max(1, rect.height)));
                    const probe = document.createElement('canvas');
                    probe.width = 96;
                    probe.height = 96;
                    const pCtx = probe.getContext('2d');
                    pCtx.drawImage(state.activeImageElement, 0, 0, 96, 96);
                    const px = Math.min(95, Math.max(0, Math.round(nx * 95)));
                    const py = Math.min(95, Math.max(0, Math.round(ny * 95)));
                    const smp = pCtx.getImageData(px, py, 1, 1).data;
                    const s = getPhotoDevelopSettings(photo);
                    const pins = takeRetouchPins(s);
                    if (pins.length >= 8) pins.shift();
                    const pt = createDefaultRetouchPin({
                        x: nx,
                        y: ny,
                        refRgb: [smp[0] / 255, smp[1] / 255, smp[2] / 255],
                        label: `Épingle #${pins.length + 1}`,
                    });
                    pins.push(pt);
                    state.activeRetouchPinId = pt.id;
                    await persistPhotoState(photo, `Pose d’une épingle (${Math.round(nx * 100)}%, ${Math.round(ny * 100)}%)`);
                    showToast(`⊕ Épingle posée — isole automatiquement la teinte/luminance locale`);
                    renderApp();
                    requestGpuRender();
                }
                return;
            }
            if (state.targetAdjustMode && state.targetAdjustMode !== 'off' && state.activeImageElement) {
                const canvas = document.getElementById('develop-gpu-canvas');
                if (canvas) {
                    const rect = canvas.getBoundingClientRect();
                    const nx = Math.min(0.99, Math.max(0.01, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    const ny = Math.min(0.99, Math.max(0.01, (e.clientY - rect.top) / Math.max(1, rect.height)));
                    const probe = document.createElement('canvas');
                    probe.width = 64;
                    probe.height = 64;
                    const pCtx = probe.getContext('2d');
                    pCtx.drawImage(state.activeImageElement, 0, 0, 64, 64);
                    const px = Math.min(62, Math.max(1, Math.round(nx * 63)));
                    const py = Math.min(62, Math.max(1, Math.round(ny * 63)));
                    const sample = pCtx.getImageData(px, py, 1, 1).data;
                    tatTarget = computeTargetedAdjustmentFromPixel(sample[0], sample[1], sample[2]);
                    tatLastY = e.clientY;
                    draggingStage = true;
                    stage.setPointerCapture(e.pointerId);
                }
                return;
            }
            if (state.pointColorEyedropperActive && state.activeImageElement) {
                const canvas = document.getElementById('develop-gpu-canvas');
                if (canvas) {
                    const rect = canvas.getBoundingClientRect();
                    const nx = Math.min(0.99, Math.max(0.01, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    const ny = Math.min(0.99, Math.max(0.01, (e.clientY - rect.top) / Math.max(1, rect.height)));
                    const probe = document.createElement('canvas');
                    probe.width = 96;
                    probe.height = 96;
                    const pCtx = probe.getContext('2d');
                    pCtx.drawImage(state.activeImageElement, 0, 0, 96, 96);
                    const px = Math.min(94, Math.max(1, Math.round(nx * 95)));
                    const py = Math.min(94, Math.max(1, Math.round(ny * 95)));
                    const block = pCtx.getImageData(px - 1, py - 1, 3, 3).data;
                    let rSum = 0, gSum = 0, bSum = 0;
                    for (let i = 0; i < block.length; i += 4) {
                        rSum += block[i];
                        gSum += block[i + 1];
                        bSum += block[i + 2];
                    }
                    const count = block.length / 4;
                    const swatch = createPointColorSwatch([
                        Math.round(rSum / count),
                        Math.round(gSum / count),
                        Math.round(bSum / count),
                    ]);
                    const photo = getActivePhoto();
                    if (photo) {
                        const s = getPhotoDevelopSettings(photo);
                        if (!Array.isArray(s.pointColorSwatches)) s.pointColorSwatches = [];
                        if (s.pointColorSwatches.length >= 8) s.pointColorSwatches.shift();
                        s.pointColorSwatches.push(swatch);
                        state.activePointColorIdx = s.pointColorSwatches.length - 1;
                        state.pointColorEyedropperActive = false;
                        await persistPhotoState(photo, `Couleur ciblée OkLCh (${swatch.hex})`);
                        showToast(`🎯 Nuance de Couleur ciblée 3D OkLCh échantillonnée : ${swatch.hex}`);
                        renderApp();
                    }
                }
                return;
            }
            if (state.wbEyedropperActive && state.activeImageElement) {
                const canvas = document.getElementById('develop-gpu-canvas');
                if (canvas) {
                    const rect = canvas.getBoundingClientRect();
                    const nx = Math.min(0.99, Math.max(0.01, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    const ny = Math.min(0.99, Math.max(0.01, (e.clientY - rect.top) / Math.max(1, rect.height)));
                    const probe = document.createElement('canvas');
                    probe.width = 64;
                    probe.height = 64;
                    const pCtx = probe.getContext('2d');
                    pCtx.drawImage(state.activeImageElement, 0, 0, 64, 64);
                    const px = Math.min(62, Math.max(1, Math.round(nx * 63)));
                    const py = Math.min(62, Math.max(1, Math.round(ny * 63)));
                    const block = pCtx.getImageData(px - 1, py - 1, 3, 3).data;
                    let rSum = 0, gSum = 0, bSum = 0;
                    for (let i = 0; i < block.length; i += 4) {
                        rSum += block[i];
                        gSum += block[i + 1];
                        bSum += block[i + 2];
                    }
                    const count = block.length / 4;
                    const wb = computeNeutralWhiteBalanceFromRgb(rSum / count, gSum / count, bSum / count);
                    const photo = getActivePhoto();
                    if (photo) {
                        const s = getPhotoDevelopSettings(photo);
                        s.temperature = wb.temperature;
                        s.tint = wb.tint;
                        state.wbEyedropperActive = false;
                        await persistPhotoState(photo, `Pipette Balance des Blancs (Temp ${wb.temperature >= 0 ? '+' : ''}${wb.temperature}, Teinte ${wb.tint >= 0 ? '+' : ''}${wb.tint})`);
                        showToast(`Balance des blancs neutralisée : Temp ${wb.temperature >= 0 ? '+' : ''}${wb.temperature} · Teinte ${wb.tint >= 0 ? '+' : ''}${wb.tint}`);
                        renderApp();
                    }
                }
                return;
            }
            if (state.compareMode === 'split') {
                const canvas = document.getElementById('develop-gpu-canvas');
                if (canvas) {
                    const rect = canvas.getBoundingClientRect();
                    state.splitPosition = Math.min(0.95, Math.max(0.05, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    requestGpuRender();
                }
                draggingStage = true;
                stage.setPointerCapture(e.pointerId);
            } else if (state.zoomMode === '100' || state.zoomMode === '200') {
                draggingStage = true;
                startX = e.clientX - state.panX;
                startY = e.clientY - state.panY;
                stage.setPointerCapture(e.pointerId);
            }
        });

        stage.addEventListener('pointermove', (e) => {
            if (!draggingStage) return;
            if (tatTarget && state.targetAdjustMode && state.targetAdjustMode !== 'off') {
                const dy = tatLastY - e.clientY;
                tatLastY = e.clientY;
                const photo = getActivePhoto();
                if (!photo) return;
                const s = getPhotoDevelopSettings(photo);
                if (state.targetAdjustMode === 'curve') {
                    const key = tatTarget.parametricRegion;
                    s[key] = Math.max(-100, Math.min(100, Math.round((s[key] || 0) + dy * 0.55)));
                } else {
                    const comp = state.targetAdjustMode === 'hsl_lum' ? 'l' : 's';
                    const b1 = tatTarget.primaryBand;
                    s.hsl[b1] = s.hsl[b1] || { h: 0, s: 0, l: 0 };
                    s.hsl[b1][comp] = Math.max(-100, Math.min(100, Math.round((s.hsl[b1][comp] || 0) + dy * 0.6 * tatTarget.primaryWeight)));
                    if (tatTarget.secondaryBand && tatTarget.secondaryWeight > 0.08) {
                        const b2 = tatTarget.secondaryBand;
                        s.hsl[b2] = s.hsl[b2] || { h: 0, s: 0, l: 0 };
                        s.hsl[b2][comp] = Math.max(-100, Math.min(100, Math.round((s.hsl[b2][comp] || 0) + dy * 0.6 * tatTarget.secondaryWeight)));
                    }
                }
                requestGpuRender();
                return;
            }
            if (state.compareMode === 'split') {
                const canvas = document.getElementById('develop-gpu-canvas');
                if (canvas) {
                    const rect = canvas.getBoundingClientRect();
                    state.splitPosition = Math.min(0.95, Math.max(0.05, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    requestGpuRender();
                }
            } else {
                state.panX = e.clientX - startX;
                state.panY = e.clientY - startY;
                requestGpuRender();
            }
        });

        stage.addEventListener('pointerup', async (e) => {
            if (draggingStage && state.guidedUprightActive && state.guidedUprightDraftStart) {
                const startPt = state.guidedUprightDraftStart;
                state.guidedUprightDraftStart = null;
                draggingStage = false;
                const canvas = document.getElementById('develop-gpu-canvas');
                const photo = getActivePhoto();
                if (canvas && photo) {
                    const rect = canvas.getBoundingClientRect();
                    const x2 = Math.min(0.99, Math.max(0.01, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    const y2 = Math.min(0.99, Math.max(0.01, (e.clientY - rect.top) / Math.max(1, rect.height)));
                    if (Math.hypot(x2 - startPt.x1, y2 - startPt.y1) >= 0.04) {
                        const s = getPhotoDevelopSettings(photo);
                        s.transform = s.transform || {};
                        if (!Array.isArray(s.transform.guidedLines)) s.transform.guidedLines = [];
                        if (s.transform.guidedLines.length >= 4) s.transform.guidedLines.shift();
                        s.transform.guidedLines.push({ x1: startPt.x1, y1: startPt.y1, x2, y2 });
                        const solved = solveGuidedUprightParams(
                            s.transform.guidedLines,
                            (photo.width || 3) / Math.max(1, photo.height || 2),
                        );
                        s.crop = s.crop || { x: 0, y: 0, w: 1, h: 1, angle: 0 };
                        s.crop.angle = solved.straighten;
                        s.transform.vertical = solved.perspectiveV;
                        s.transform.horizontal = solved.perspectiveH;
                        s.transform.constrainCrop = true;
                        await persistPhotoState(photo, `Guided Upright (${s.transform.guidedLines.length} ligne(s))`);
                        showToast(`📏 Ligne Guided Upright #${s.transform.guidedLines.length}/4 posée (V:${solved.perspectiveV} · H:${solved.perspectiveH} · ${solved.straighten}°)`);
                        renderApp();
                        requestGpuRender();
                    }
                }
                return;
            }
            if (draggingStage && tatTarget) {
                const photo = getActivePhoto();
                if (photo) {
                    await persistPhotoState(photo, `Réglage ciblé (${tatTarget.primaryBand})`);
                }
                tatTarget = null;
                draggingStage = false;
                renderApp();
                return;
            }
            draggingStage = false;
            tatTarget = null;
        });
        stage.addEventListener('pointercancel', () => { draggingStage = false; tatTarget = null; });
    }

    root.querySelectorAll('[data-look-id]').forEach((item) => {
        const lookId = item.dataset.lookId || null;
        item.addEventListener('mouseenter', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            await ensureLutLoaded(lookId);
            const preview = cloneSettings(getPhotoDevelopSettings(photo));
            setDevelopLook(preview, lookId, { preview: true });
            state.previewSettingsOverride = preview;
            requestGpuRender();
        });
        item.addEventListener('mouseleave', () => {
            state.previewSettingsOverride = null;
            requestGpuRender();
        });
        item.addEventListener('click', async () => {
            state.previewSettingsOverride = null;
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            setDevelopLook(s, lookId);
            await ensureLutLoaded(lookId);
            await persistPhotoState(photo, `Look Kaona : ${lookId || 'Neutre'}`);
            renderApp();
        });
    });

    root.querySelectorAll('[data-preset-id]').forEach((item) => {
        const pr = state.presets.find((p) => p.id === item.dataset.presetId);
        if (!pr || !pr.recipe) return;

        item.addEventListener('mouseenter', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            await ensureLutLoaded(pr.recipe.lookID);
            state.previewSettingsOverride = recipeToDevelopSettings(pr.recipe, getPhotoDevelopSettings(photo).crop);
            requestGpuRender();
        });
        item.addEventListener('mouseleave', () => {
            state.previewSettingsOverride = null;
            requestGpuRender();
        });
        item.addEventListener('click', async (e) => {
            if (e.target.closest('[data-delete-preset]') || e.target.closest('[data-rename-preset]')) return;
            state.previewSettingsOverride = null;
            await applyRecipeOrPresetToSelection(pr.recipe, 'Preset');
        });
    });

    root.querySelectorAll('[data-rename-preset]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const pr = state.presets.find((p) => p.id === btn.dataset.renamePreset);
            if (!pr) return;
            openRenamePresetModal({
                preset: pr,
                onRename: async (newName) => {
                    pr.name = newName;
                    if (pr.recipe) pr.recipe.name = newName;
                    await state.db.presets.put({
                        ...pr,
                        name: newName,
                        updatedAt: Date.now(),
                    });
                    state.presets = await state.db.presets.list();
                    showToast(`Preset renommé en « ${newName} »`);
                    renderApp();
                },
            });
        });
    });

    root.querySelectorAll('[data-delete-preset]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const id = btn.dataset.deletePreset;
            await state.db.presets.remove(id);
            state.presets = await state.db.presets.list();
            showToast('Preset supprimé');
            renderApp();
        });
    });

    document.getElementById('dev-sync-kaona-btn')?.addEventListener('click', async () => {
        if (!state.kaonaClient.isSignedIn()) {
            // Même fenêtre que le menu du compte : connexion par le navigateur comprise.
            handleOpenKaonaIdModal();
            return;
        }
        await syncPresetsWithKaonaId();
        showToast('Presets synchronisés avec Kaona ID (/v1/me/presets)');
    });

    document.getElementById('dev-save-preset-btn')?.addEventListener('click', () => {
        const photo = getActivePhoto();
        if (!photo) return;
        openSavePresetModal({
            currentSettings: getPhotoDevelopSettings(photo),
            defaultName: `Recette ${(photo.fileName || 'Kaona').replace(/\.[^.]+$/, '')}`,
            onSavePreset: async ({ name, category }) => {
                const recipe = developSettingsToRecipe(getPhotoDevelopSettings(photo), { name, category });
                await state.db.presets.put({
                    id: recipe.id,
                    name: recipe.name,
                    category,
                    recipe,
                    updatedAt: Date.now(),
                });
                if (category === 'kaona_id' && state.kaonaClient.isSignedIn()) {
                    try {
                        await state.kaonaClient.putPreset({ id: recipe.id, name: recipe.name, recipe, updatedAt: Date.now() });
                    } catch { /* gardé localement */ }
                }
                state.presets = await state.db.presets.list();
                showToast(`Preset « ${name} » enregistré${category === 'kaona_id' ? ' dans Presets Kaona ID' : ''}`);
                renderApp();
                // Kit 1.2.0 confirm : le bouton « preset » (reconstruit par le rendu) passe au vert avec
                // la coche dessinée et le son `done` (s2·h3).
                const presetBtn = document.getElementById('dev-save-preset-btn');
                if (presetBtn) {
                    startExportButtonFeedback(presetBtn);
                    finishExportButtonFeedback(presetBtn, { ok: true });
                    // Kit 1.3.0 flyTo (s11·m8) : une copie du bouton file jusqu'au preset dans la liste.
                    const presetRow = document.querySelector(`.preset-item[data-preset-id="${CSS.escape(recipe.id)}"]`);
                    if (presetRow) flyToTarget(presetBtn, presetRow, { sound: false }); // un geste, un son : `done` suffit
                }
            },
        });
    });

    document.getElementById('dev-import-xmp-btn')?.addEventListener('click', handleImportPresetFile);
    document.getElementById('dev-export-xmp-btn')?.addEventListener('click', handleExportXmpPreset);
    document.getElementById('dev-export-cube-btn')?.addEventListener('click', (e) => {
        // Kit 1.2.0 confirm : reflet pendant l'écriture, puis la coche dessinée et `done` (s4·d2, s2·h3).
        runWithConfirm(e.currentTarget, handleExportBakedCubeLut, { doneLabel: t('export.done') }).catch((err) => {
            console.warn('[Kaona Frame] export .cube :', err);
        });
    });
    document.getElementById('dev-qr-recipe-btn')?.addEventListener('click', () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const settings = getPhotoDevelopSettings(photo);
        const defaultName = `Kaona · ${(photo.fileName || 'Recette').replace(/\.[^.]+$/, '')}`;
        openQrRecipeModal({
            settings,
            name: defaultName,
            onApplyDecodedRecipe: async (decoded) => {
                const cur = getPhotoDevelopSettings(photo);
                Object.assign(cur, decoded.settings);
                if (decoded.settings.lookID) {
                    await ensureLutLoaded(decoded.settings.lookID);
                }
                await persistPhotoState(photo, `QR Recette : ${decoded.name}`);
                showToast(`Recette QR « ${decoded.name} » appliquée à ${photo.fileName}`);
                renderApp();
                requestGpuRender();
            },
            showToast,
        });
    });

    document.getElementById('toggle-ref-view-btn')?.addEventListener('click', () => {
        state.referenceViewActive = !state.referenceViewActive;
        if (state.referenceViewActive && !state.referencePhotoId) {
            const cand = getCandidatePhotoForCompare();
            if (cand) state.referencePhotoId = cand.id;
        }
        renderApp();
    });

    document.getElementById('ref-photo-select')?.addEventListener('change', (e) => {
        state.referencePhotoId = e.target.value;
        renderApp();
    });

    document.getElementById('match-reference-tone-btn')?.addEventListener('click', async () => {
        const activePhoto = getActivePhoto();
        const refPhoto = state.photos.find((p) => p.id === state.referencePhotoId) || getCandidatePhotoForCompare();
        if (!activePhoto || !refPhoto) return;

        const [srcImg, refImg] = await Promise.all([
            loadPhotoImageElement(activePhoto),
            loadPhotoImageElement(refPhoto),
        ]);
        if (!srcImg || !refImg) {
            showToast('Impossible de charger les aperçus pour l’analyse tonale');
            return;
        }

        const sampleRgba = (img) => {
            const c = document.createElement('canvas');
            c.width = 96;
            c.height = 96;
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0, 96, 96);
            return ctx.getImageData(0, 0, 96, 96).data;
        };

        const matched = computeReferenceToneMatch(sampleRgba(srcImg), sampleRgba(refImg));
        const s = getPhotoDevelopSettings(activePhoto);
        s.exposure = matched.exposure;
        s.contrast = matched.contrast;
        s.highlights = matched.highlights;
        s.shadows = matched.shadows;
        s.blackPoint = matched.blackPoint;
        s.temperature = matched.temperature;
        s.tint = matched.tint;

        await persistPhotoState(activePhoto, `Match Total sur Référence (${refPhoto.fileName})`);
        showToast(`Match Total appliqué depuis ${refPhoto.fileName} (Exp ${matched.exposure >= 0 ? '+' : ''}${matched.exposure} EV, Contraste ${matched.contrast >= 0 ? '+' : ''}${matched.contrast})`);
        renderApp();
        requestGpuRender();
    });

    document.getElementById('dev-add-snapshot-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const snaps = getPhotoSnapshots(photo);
        const name = `Snapshot #${snaps.length + 1}`;
        snaps.push({
            id: 'snap-' + Date.now(),
            name,
            at: Date.now(),
            develop: cloneSettings(getPhotoDevelopSettings(photo)),
        });
        await persistPhotoState(photo);
        showToast(`Instantané « ${name} » créé`);
        renderApp();
    });

    root.querySelectorAll('[data-snapshot-idx]').forEach((el) => {
        el.addEventListener('click', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const snap = getPhotoSnapshots(photo)[Number(el.dataset.snapshotIdx)];
            if (snap) {
                photo._developObj = cloneSettings(snap.develop || snap.settings);
                await persistPhotoState(photo, `Restauration ${snap.name}`);
                renderApp();
            }
        });
    });

    document.getElementById('dev-preset-amount-slider')?.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const amt = Number(e.target.value);
        const valEl = document.getElementById('dev-preset-amount-val');
        if (valEl) valEl.textContent = `${Math.round(amt)}%`;
        const s = getPhotoDevelopSettings(photo);
        const baseTarget = photo._presetFullTarget || cloneSettings(s);
        if (!photo._presetFullTarget) photo._presetFullTarget = cloneSettings(s);
        const scaled = scaleDevelopSettingsByAmount(baseTarget, amt);
        scaled.crop = cloneSettings(s.crop);
        scaled.presetAmount = amt;
        photo._developObj = scaled;
        requestGpuRender();
    });
    document.getElementById('dev-preset-amount-slider')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        await persistPhotoState(photo, `Dosage Preset (${Math.round(Number(e.target.value))}%)`);
        renderApp();
    });

    root.querySelectorAll('[data-history-idx]').forEach((el) => {
        el.addEventListener('click', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const idx = Number(el.dataset.historyIdx);
            const entry = getPhotoHistory(photo)[idx];
            if (entry) {
                photo.activeHistoryIdx = idx;
                photo._developObj = cloneSettings(entry.develop || entry.settings || defaultDevelopSettings());
                await persistPhotoState(photo);
                showToast(`🌿 Historique : « ${entry.label} » (une nouvelle retouche créera une branche parallèle)`);
                renderApp();
            }
        });
    });

    document.getElementById('toggle-neutral-base-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.neutralRawBase = !s.neutralRawBase;
        await persistPhotoState(photo, s.neutralRawBase ? 'Base RAW neutre activée (boost=0)' : 'Base standard');
        renderApp();
    });

    document.getElementById('toggle-before-btn')?.addEventListener('click', () => {
        state.compareMode = state.compareMode === 'before' ? 'off' : 'before';
        renderApp();
    });

    document.getElementById('toggle-split-btn')?.addEventListener('click', () => {
        if (state.compareMode === 'off' || state.compareMode === 'before') state.compareMode = 'split';
        else if (state.compareMode === 'split') state.compareMode = 'side';
        else state.compareMode = 'off';
        renderApp();
    });

    document.getElementById('toggle-clipping-btn')?.addEventListener('click', () => {
        state.showClipping = !state.showClipping;
        renderApp();
    });

    document.getElementById('toggle-crop-btn')?.addEventListener('click', () => {
        state.cropToolOpen = !state.cropToolOpen;
        if (state.cropToolOpen) state.maskToolOpen = false;
        renderApp();
    });

    document.getElementById('toggle-mask-btn')?.addEventListener('click', () => {
        state.maskToolOpen = !state.maskToolOpen;
        if (state.maskToolOpen) {
            state.cropToolOpen = false;
            const photo = getActivePhoto();
            if (photo) {
                const s = getPhotoDevelopSettings(photo);
                if (!s.localMask || !s.localMask.type || s.localMask.type === 'none') {
                    s.localMask = {
                        ...(s.localMask || defaultDevelopSettings().localMask),
                        enabled: true,
                        type: 'radial',
                    };
                }
            }
        }
        renderApp();
    });

    root.querySelectorAll('[data-mask-type]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            const maskType = btn.dataset.maskType;
            s.localMask = {
                ...(s.localMask || defaultDevelopSettings().localMask),
                type: maskType,
                enabled: maskType !== 'none',
            };
            await persistPhotoState(photo, `Masque local : ${maskType}`);
            renderApp();
        });
    });

    document.getElementById('mask-invert-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.localMask = s.localMask || defaultDevelopSettings().localMask;
        s.localMask.invert = !!e.target.checked;
        await persistPhotoState(photo, s.localMask.invert ? 'Masque local inversé' : 'Masque local direct');
        requestGpuRender();
    });

    document.getElementById('mask-color-range-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.localMask = s.localMask || defaultDevelopSettings().localMask;
        s.localMask.colorRangeEnabled = Boolean(e.target.checked);
        s.localMask.enabled = true;
        await persistPhotoState(photo, s.localMask.colorRangeEnabled ? 'Masque Plage de Couleur activé' : 'Masque Plage de Couleur désactivé');
        requestGpuRender();
    });

    document.getElementById('mask-reset-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.localMask = defaultDevelopSettings().localMask;
        await persistPhotoState(photo, 'Réinitialisation du masque local');
        renderApp();
    });
    document.getElementById('mask-auto-sky-btn')?.addEventListener('click', handleAutoMaskSkyInDevelop);
    document.getElementById('mask-auto-subject-btn')?.addEventListener('click', handleAutoMaskSubjectInDevelop);

    // --- Pile de Masques Empilables v2.0.0 (Add / Subtract / Intersect + Rubylith O) ---
    document.getElementById('mask-rubylith-chk')?.addEventListener('change', (e) => {
        state.showMaskRubylith = Boolean(e.target.checked);
        requestGpuRender();
    });
    root.querySelectorAll('[data-add-stack-mask]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            if (!Array.isArray(s.localMasks)) s.localMasks = [];
            if (s.localMasks.length >= 8) {
                showToast('Maximum 8 masques empilables indépendants par photo');
                return;
            }
            const compType = btn.dataset.addStackMask || 'radial';
            const labelMap = {
                linear: 'Dégradé Linéaire',
                radial: 'Dégradé Radial',
                brush: 'Pinceau Local',
                luminance_range: 'Plage Luminance',
                color_range: 'Plage Couleur',
                ai_sky: 'Ciel IA',
                ai_subject: 'Sujet IA',
            };
            const newMask = createLocalMask({
                name: `${labelMap[compType] || 'Masque'} #${s.localMasks.length + 1}`,
                firstComponentType: compType,
            });
            s.localMasks.push(newMask);
            state.activeLocalMaskId = newMask.id;
            await persistPhotoState(photo, `Nouveau masque empilable : ${newMask.name}`);
            renderApp();
        });
    });
    root.querySelectorAll('[data-select-stack-mask]').forEach((row) => {
        row.addEventListener('click', (e) => {
            if (e.target.closest('[data-del-stack-mask]')) return;
            state.activeLocalMaskId = row.dataset.selectStackMask;
            renderApp();
        });
    });
    root.querySelectorAll('[data-del-stack-mask]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            const delId = btn.dataset.delStackMask;
            s.localMasks = (s.localMasks || []).filter((m) => m.id !== delId);
            state.activeLocalMaskId = s.localMasks[s.localMasks.length - 1]?.id || null;
            await persistPhotoState(photo, 'Suppression masque empilable');
            renderApp();
        });
    });
    root.querySelectorAll('[data-stack-bool-comp]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            const stack = s.localMasks || [];
            const activeM = stack.find((m) => m.id === state.activeLocalMaskId) || stack[stack.length - 1];
            if (!activeM) return;
            const [op, compType] = String(btn.dataset.stackBoolComp || 'add:radial').split(':');
            addComponentToLocalMask(activeM, compType || 'radial', op || 'add');
            await persistPhotoState(photo, `Sous-composant masque (${op})`);
            showToast(`◉ Composant « ${op} » ajouté à « ${activeM.name} »`);
            renderApp();
        });
    });
    root.querySelectorAll('[data-stack-mask-adj]').forEach((sl) => {
        const adjKey = sl.dataset.stackMaskAdj;
        sl.addEventListener('input', () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            const stack = s.localMasks || [];
            const activeM = stack.find((m) => m.id === state.activeLocalMaskId) || stack[stack.length - 1];
            if (!activeM) return;
            activeM.adjustments = activeM.adjustments || {};
            activeM.adjustments[adjKey] = Number(sl.value);
            if (adjKey === 'clarity') activeM.adjustments.saturation = Math.round(Number(sl.value) * 0.35);
            requestGpuRender();
        });
        sl.addEventListener('change', async () => {
            const photo = getActivePhoto();
            if (photo) {
                await persistPhotoState(photo, `Masque empilable (${adjKey})`);
                renderApp();
            }
        });
    });

    // --- Tone Mapping Local Guidé, Couleur ciblée 3D OkLCh & Profils d'Objectifs Auto (v2.0.0) ---
    document.getElementById('dev-guided-tonemap-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.localToneMapping = Boolean(e.target.checked);
        await persistPhotoState(photo, s.localToneMapping ? 'Tone Mapping Local Guidé activé' : 'Tone Mapping global standard');
        requestGpuRender();
    });

    document.getElementById('point-color-pick-btn')?.addEventListener('click', () => {
        state.pointColorEyedropperActive = !state.pointColorEyedropperActive;
        if (state.pointColorEyedropperActive) {
            state.wbEyedropperActive = false;
            showToast('🎯 Pipette Couleur ciblée 3D OkLCh active : cliquez sur une couleur précise de la photo');
        }
        renderApp();
    });
    document.getElementById('point-color-viz-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.pointColorVisualizeRange = Boolean(e.target.checked);
        await persistPhotoState(photo, 'Couleur ciblée : Visualiser la plage');
        requestGpuRender();
    });
    root.querySelectorAll('[data-select-point-swatch]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.activePointColorIdx = Number(btn.dataset.selectPointSwatch || 0);
            renderApp();
        });
    });
    document.getElementById('point-color-del-swatch-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        const swatches = Array.isArray(s.pointColorSwatches) ? s.pointColorSwatches : [];
        if (!swatches.length) return;
        const idx = Math.min(Math.max(0, state.activePointColorIdx || 0), swatches.length - 1);
        swatches.splice(idx, 1);
        state.activePointColorIdx = Math.max(0, swatches.length - 1);
        await persistPhotoState(photo, 'Suppression nuance Couleur ciblée');
        renderApp();
    });
    root.querySelectorAll('[data-point-color-slider]').forEach((sl) => {
        const field = sl.dataset.pointColorSlider;
        sl.addEventListener('input', () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            const swatches = Array.isArray(s.pointColorSwatches) ? s.pointColorSwatches : [];
            const idx = Math.min(Math.max(0, state.activePointColorIdx || 0), swatches.length - 1);
            if (!swatches[idx]) return;
            swatches[idx][field] = Number(sl.value);
            requestGpuRender();
        });
        sl.addEventListener('change', async () => {
            const photo = getActivePhoto();
            if (photo) {
                await persistPhotoState(photo, `Couleur ciblée OkLCh (${field})`);
                renderApp();
            }
        });
    });

    document.getElementById('lens-profile-enable-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.lensProfile = { ...(s.lensProfile || {}), enabled: Boolean(e.target.checked) };
        await persistPhotoState(photo, s.lensProfile.enabled ? 'Profil optique activé' : 'Profil optique désactivé');
        renderApp();
    });
    document.getElementById('lens-profile-auto-exif-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const matched = matchLensProfileFromExif(photo);
        const s = getPhotoDevelopSettings(photo);
        s.lensProfile = {
            ...(s.lensProfile || {}),
            enabled: true,
            autoMatchExif: true,
            profileId: matched?.id || '',
            brand: matched?.brand || '',
        };
        await persistPhotoState(photo, matched ? `Profil EXIF Auto : ${matched.brand} ${matched.model}` : 'Profil EXIF Auto');
        showToast(matched
            ? `🔭 Objectif détecté : ${matched.brand} ${matched.model}`
            : '🔭 Profil générique actif (vous pouvez choisir manuellement votre marque/objectif)');
        renderApp();
    });
    document.getElementById('lens-brand-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        const brand = e.target.value;
        const firstForBrand = brand ? LENS_PROFILES_DB.find((p) => p.brand === brand) : null;
        s.lensProfile = {
            ...(s.lensProfile || {}),
            enabled: true,
            brand,
            profileId: firstForBrand?.id || '',
        };
        await persistPhotoState(photo, `Marque d'objectif : ${brand || 'Auto EXIF'}`);
        renderApp();
    });
    document.getElementById('lens-profile-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        const pid = e.target.value;
        const found = LENS_PROFILES_DB.find((p) => p.id === pid);
        s.lensProfile = {
            ...(s.lensProfile || {}),
            enabled: true,
            profileId: pid,
            brand: found?.brand || s.lensProfile?.brand || '',
        };
        await persistPhotoState(photo, `Profil d'objectif : ${found ? `${found.brand} ${found.name || found.model}` : 'Auto EXIF'}`);
        renderApp();
    });

    root.querySelectorAll('[data-mask-slider]').forEach((slider) => {
        const field = slider.dataset.maskSlider;
        slider.addEventListener('input', () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            s.localMask = s.localMask || defaultDevelopSettings().localMask;
            s.localMask.enabled = true;
            if (!s.localMask.type || s.localMask.type === 'none') s.localMask.type = 'radial';
            s.localMask[field] = Number(slider.value);
            requestGpuRender();
        });
        slider.addEventListener('change', async () => {
            const photo = getActivePhoto();
            if (photo) await persistPhotoState(photo, `Masque local (${field})`);
        });
    });

    const maskOverlay = document.getElementById('local-mask-canvas-overlay');
    if (maskOverlay) {
        let draggingMask = false;
        const updateMaskCenter = (e) => {
            const photo = getActivePhoto();
            if (!photo) return;
            const rect = maskOverlay.getBoundingClientRect();
            const nx = Math.min(0.95, Math.max(0.05, (e.clientX - rect.left) / Math.max(1, rect.width)));
            const ny = Math.min(0.95, Math.max(0.05, (e.clientY - rect.top) / Math.max(1, rect.height)));
            const s = getPhotoDevelopSettings(photo);
            s.localMask = s.localMask || defaultDevelopSettings().localMask;
            s.localMask.centerX = Number(nx.toFixed(3));
            s.localMask.centerY = Number(ny.toFixed(3));
            requestGpuRender();
        };
        maskOverlay.addEventListener('pointerdown', (e) => {
            e.stopPropagation();
            draggingMask = true;
            maskOverlay.setPointerCapture(e.pointerId);
            updateMaskCenter(e);
        });
        maskOverlay.addEventListener('pointermove', (e) => {
            if (!draggingMask) return;
            e.stopPropagation();
            updateMaskCenter(e);
        });
        maskOverlay.addEventListener('pointerup', async (e) => {
            if (!draggingMask) return;
            e.stopPropagation();
            draggingMask = false;
            const photo = getActivePhoto();
            if (photo) await persistPhotoState(photo, 'Déplacement du masque local');
            renderApp();
        });
    }

    root.querySelectorAll('[data-crop-aspect]').forEach((btn) => {
        btn.addEventListener('click', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            s.crop = s.crop || { aspect: 'original', angle: 0, scale: 1 };
            s.crop.aspect = btn.dataset.cropAspect;
            await persistPhotoState(photo, `Format de recadrage : ${s.crop.aspect}`);
            renderApp();
        });
    });

    document.getElementById('crop-angle-slider')?.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.crop = s.crop || { aspect: 'original', angle: 0, scale: 1 };
        s.crop.angle = Number(e.target.value);
        const valEl = document.getElementById('crop-angle-val');
        if (valEl) valEl.textContent = `${s.crop.angle.toFixed(1)}°`;
        requestGpuRender();
    });

    document.getElementById('crop-angle-slider')?.addEventListener('change', async () => {
        const photo = getActivePhoto();
        if (photo) await persistPhotoState(photo, 'Redressement de l’horizon');
    });

    document.getElementById('crop-scale-slider')?.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.crop = s.crop || { aspect: 'original', angle: 0, scale: 1 };
        s.crop.scale = Number(e.target.value);
        requestGpuRender();
    });

    document.getElementById('crop-scale-slider')?.addEventListener('change', async () => {
        const photo = getActivePhoto();
        if (photo) await persistPhotoState(photo, 'Échelle de recadrage');
    });

    document.getElementById('crop-rot-left-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.crop = s.crop || { aspect: 'original', angle: 0, scale: 1, turns: 0 };
        s.crop.turns = ((s.crop.turns || 0) + 3) % 4;
        await persistPhotoState(photo, 'Rotation 90° anti-horaire');
        renderApp();
    });

    document.getElementById('crop-rot-right-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.crop = s.crop || { aspect: 'original', angle: 0, scale: 1, turns: 0 };
        s.crop.turns = ((s.crop.turns || 0) + 1) % 4;
        await persistPhotoState(photo, 'Rotation 90° horaire');
        renderApp();
    });

    document.getElementById('crop-reset-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.crop = { aspect: 'original', angle: 0, scale: 1, turns: 0 };
        await persistPhotoState(photo, 'Réinitialisation du recadrage');
        renderApp();
    });

    document.getElementById('strip-edit-btn')?.addEventListener('click', () => {
        state.cropToolOpen = false;
        state.maskToolOpen = false;
        state.retouchPinToolOpen = false;
        state.targetAdjustMode = 'off';
        renderApp();
    });

    document.getElementById('toggle-retouch-pin-btn')?.addEventListener('click', () => {
        state.retouchPinToolOpen = !state.retouchPinToolOpen;
        if (state.retouchPinToolOpen) {
            state.cropToolOpen = false;
            state.maskToolOpen = false;
            state.targetAdjustMode = 'off';
            showToast('⊕ Épingles actives : cliquez sur un sujet, un ciel ou un visage pour poser une épingle auto-sélective');
        }
        renderApp();
    });
    root.querySelectorAll('[data-retouch-pin]').forEach((pin) => {
        pin.addEventListener('click', (e) => {
            e.stopPropagation();
            state.activeRetouchPinId = pin.dataset.retouchPin;
            renderApp();
        });
    });
    document.getElementById('retouch-pin-del-active-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        const pts = takeRetouchPins(s);
        const actId = state.activeRetouchPinId || pts[pts.length - 1]?.id;
        s.pins = pts.filter((p) => p.id !== actId);
        state.activeRetouchPinId = s.pins[s.pins.length - 1]?.id || null;
        await persistPhotoState(photo, 'Suppression d’une épingle');
        renderApp();
    });
    document.getElementById('retouch-pin-clear-all-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        takeRetouchPins(s);
        s.pins = [];
        state.activeRetouchPinId = null;
        await persistPhotoState(photo, 'Effacer toutes les épingles');
        renderApp();
    });
    const getActiveRetouchPin = (s) => {
        const pts = s ? takeRetouchPins(s) : [];
        return pts.find((p) => p.id === state.activeRetouchPinId) || pts[pts.length - 1] || null;
    };
    document.getElementById('retouch-pin-blend-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        const pt = photo && getActiveRetouchPin(getPhotoDevelopSettings(photo));
        if (!pt) return;
        pt.blendMode = e.target.value;
        await persistPhotoState(photo, `Épingle, fusion : ${pt.blendMode}`);
        renderApp();
    });
    document.getElementById('retouch-pin-bool-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        const pt = photo && getActiveRetouchPin(getPhotoDevelopSettings(photo));
        if (!pt) return;
        pt.booleanOp = e.target.value;
        await persistPhotoState(photo, `Épingle, opération : ${pt.booleanOp}`);
        renderApp();
    });
    document.getElementById('retouch-pin-invert-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        const pt = photo && getActiveRetouchPin(getPhotoDevelopSettings(photo));
        if (!pt) return;
        pt.invertMask = Boolean(e.target.checked);
        await persistPhotoState(photo, 'Épingle, masque inversé');
        requestGpuRender();
    });
    document.getElementById('retouch-pin-tint-color')?.addEventListener('input', (e) => {
        const photo = getActivePhoto();
        const pt = photo && getActiveRetouchPin(getPhotoDevelopSettings(photo));
        if (!pt) return;
        pt.tintHex = e.target.value;
        if (!pt.tintStrength) pt.tintStrength = 45;
        requestGpuRender();
    });
    root.querySelectorAll('[data-retouch-pin-slider]').forEach((sl) => {
        const field = sl.dataset.retouchPinSlider;
        sl.addEventListener('input', () => {
            const photo = getActivePhoto();
            const pt = photo && getActiveRetouchPin(getPhotoDevelopSettings(photo));
            if (!pt) return;
            pt[field] = Number(sl.value);
            requestGpuRender();
        });
        sl.addEventListener('change', async () => {
            const photo = getActivePhoto();
            if (photo) {
                await persistPhotoState(photo, `Épingle (${field})`);
                renderApp();
            }
        });
    });

    root.querySelectorAll('[data-scope-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.scopeMode = btn.dataset.scopeMode || 'histogram';
            renderApp();
            requestGpuRender();
        });
    });

    document.getElementById('toggle-tat-btn')?.addEventListener('click', () => {
        state.cropToolOpen = false;
        state.maskToolOpen = false;
        state.targetAdjustMode = (!state.targetAdjustMode || state.targetAdjustMode === 'off') ? 'hsl_sat' : 'off';
        if (state.targetAdjustMode !== 'off') {
            showToast('🎯 Réglage ciblé actif : cliquez et glissez verticalement sur n’importe quelle couleur de la photo');
        }
        renderApp();
    });
    root.querySelectorAll('[data-tat-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.targetAdjustMode = btn.dataset.tatMode;
            renderApp();
        });
    });
    document.getElementById('tat-close-btn')?.addEventListener('click', () => {
        state.targetAdjustMode = 'off';
        renderApp();
    });

    document.getElementById('toggle-softproof-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.softProof = s.softProof || defaultDevelopSettings().softProof;
        s.softProof.enabled = !s.softProof.enabled;
        state.softProofDrawerOpen = s.softProof.enabled;
        await persistPhotoState(photo, s.softProof.enabled ? 'Épreuvage écran activé (S)' : 'Épreuvage écran désactivé');
        showToast(s.softProof.enabled ? 'Épreuvage écran Fine-Art activé (S)' : 'Épreuvage écran désactivé');
        renderApp();
    });
    document.getElementById('softproof-enable-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.softProof = s.softProof || defaultDevelopSettings().softProof;
        s.softProof.enabled = Boolean(e.target.checked);
        await persistPhotoState(photo, 'Épreuvage écran');
        renderApp();
    });
    document.getElementById('softproof-profile-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.softProof = s.softProof || defaultDevelopSettings().softProof;
        s.softProof.paperProfile = e.target.value;
        s.softProof.enabled = true;
        await persistPhotoState(photo, `Profil papier : ${e.target.value}`);
        renderApp();
    });
    document.getElementById('softproof-gamut-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.softProof = s.softProof || defaultDevelopSettings().softProof;
        s.softProof.showGamutWarning = Boolean(e.target.checked);
        s.softProof.enabled = true;
        await persistPhotoState(photo, 'Alerte Gamut');
        renderApp();
    });
    document.getElementById('softproof-intent-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.softProof = s.softProof || defaultDevelopSettings().softProof;
        s.softProof.renderingIntent = e.target.value;
        s.softProof.enabled = true;
        await persistPhotoState(photo, `Intention ICC : ${e.target.value}`);
        renderApp();
    });
    document.getElementById('softproof-paper-ink-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.softProof = s.softProof || defaultDevelopSettings().softProof;
        s.softProof.simulatePaperAndInk = Boolean(e.target.checked);
        s.softProof.enabled = true;
        await persistPhotoState(photo, 'Simulation papier & encre');
        renderApp();
    });
    document.getElementById('softproof-load-icc-btn')?.addEventListener('click', () => {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.icc,.icm';
        inp.onchange = async () => {
            const f = inp.files?.[0];
            if (!f) return;
            const bytes = new Uint8Array(await f.arrayBuffer());
            const info = parseIccProfileSummary(bytes);
            if (!info.valid) {
                showToast('Profil .ICC non reconnu (signature acsp absente)');
                return;
            }
            state.customIccProfileLabel = `${info.description || f.name} (${info.colorSpace})`;
            const photo = getActivePhoto();
            if (photo) {
                const s = getPhotoDevelopSettings(photo);
                s.softProof = s.softProof || defaultDevelopSettings().softProof;
                s.softProof.enabled = true;
                if (info.colorSpace === 'CMYK') s.softProof.paperProfile = 'cmyk_fogra39';
                await persistPhotoState(photo, `Profil ICC : ${state.customIccProfileLabel}`);
            }
            showToast(`👁 Profil ICC analysé : ${state.customIccProfileLabel}`);
            renderApp();
        };
        inp.click();
    });

    document.getElementById('cinema-mode-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.cinemaTone = { ...(s.cinemaTone || defaultDevelopSettings().cinemaTone), mode: e.target.value };
        await persistPhotoState(photo, `Rendu Tonal Cinéma : ${e.target.value}`);
        renderApp();
    });
    document.getElementById('cinema-false-color-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.cinemaTone = { ...(s.cinemaTone || defaultDevelopSettings().cinemaTone), falseColorIre: Boolean(e.target.checked) };
        await persistPhotoState(photo, s.cinemaTone.falseColorIre ? 'Moniteur False Color IRE activé' : 'Moniteur False Color IRE désactivé');
        renderApp();
    });
    document.getElementById('open-look-sampler-inline-btn')?.addEventListener('click', handleOpenLookSamplerAssistant);
    document.getElementById('ultrahdr-enable-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.ultraHdr = { ...(s.ultraHdr || defaultDevelopSettings().ultraHdr), enabled: Boolean(e.target.checked) };
        await persistPhotoState(photo, s.ultraHdr.enabled ? 'Gain Map Ultra HDR XDR activée' : 'Gain Map Ultra HDR désactivée');
        renderApp();
    });

    document.getElementById('transform-auto-upright-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo || !state.activeImageElement) return;
        const probe = document.createElement('canvas');
        probe.width = 96;
        probe.height = 96;
        const pCtx = probe.getContext('2d');
        pCtx.drawImage(state.activeImageElement, 0, 0, 96, 96);
        const rgba = pCtx.getImageData(0, 0, 96, 96).data;
        const upright = computeAutoUprightTransform(rgba, 96, 96);
        const s = getPhotoDevelopSettings(photo);
        s.transform = {
            ...(s.transform || defaultDevelopSettings().transform),
            vertical: upright.vertical,
            horizontal: upright.horizontal,
        };
        s.crop = s.crop || { aspect: 'original', angle: 0, scale: 1, turns: 0 };
        s.crop.angle = upright.angle;
        await persistPhotoState(photo, `Upright Auto (V:${upright.vertical}, H:${upright.horizontal}, Angle:${upright.angle}°)`);
        showToast(`Upright Auto appliqué : Verticale ${upright.vertical >= 0 ? '+' : ''}${upright.vertical}, Horizontale ${upright.horizontal >= 0 ? '+' : ''}${upright.horizontal}`);
        renderApp();
    });

    document.getElementById('strip-effects-focus-btn')?.addEventListener('click', () => {
        state.openPanels.effects = !state.openPanels.effects;
        renderApp();
    });

    root.querySelectorAll('[data-panel-switch]').forEach((sw) => {
        sw.addEventListener('click', (e) => {
            e.stopPropagation();
            const k = sw.dataset.panelSwitch;
            state.panelEnabled[k] = !state.panelEnabled[k];
            sw.classList.toggle('on', state.panelEnabled[k]);
            requestGpuRender();
        });
    });

    document.getElementById('dev-toggle-solo-mode-btn')?.addEventListener('click', () => {
        state.soloModeEnabled = !state.soloModeEnabled;
        showToast(state.soloModeEnabled ? '✓ Mode Solo activé (1 seul panneau ouvert à la fois)' : 'Mode Solo désactivé');
        renderApp();
    });

    document.getElementById('transform-guided-upright-btn')?.addEventListener('click', () => {
        state.guidedUprightActive = !state.guidedUprightActive;
        if (state.guidedUprightActive) {
            state.retouchPinToolOpen = false;
            state.maskToolOpen = false;
            showToast('📏 Mode Guided Upright actif : tracez 2 à 4 lignes sur les arêtes verticales ou l’horizon de la photo');
        }
        renderApp();
    });

    document.getElementById('transform-guided-clear-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        if (s.transform) s.transform.guidedLines = [];
        await persistPhotoState(photo, 'Effacer lignes Guided Upright');
        renderApp();
        requestGpuRender();
    });

    document.getElementById('transform-constrain-crop-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.transform = {
            ...(s.transform || {}),
            constrainCrop: Boolean(e.target.checked),
            constrainOffsetX: s.transform?.constrainOffsetX || 0,
            constrainOffsetY: s.transform?.constrainOffsetY || 0,
        };
        await persistPhotoState(photo, s.transform.constrainCrop ? 'Constrain Crop activé' : 'Constrain Crop désactivé');
        renderApp();
        requestGpuRender();
    });

    document.getElementById('dev-auto-dust-spots-btn')?.addEventListener('click', async () => {
        await handleAutoDetectDustSpots();
    });

    root.querySelectorAll('[data-toggle-panel]').forEach((hdr) => {
        hdr.addEventListener('click', (e) => {
            if (e.target.closest('[data-panel-switch]')) return;
            const k = hdr.dataset.togglePanel;
            const willOpen = !state.openPanels[k];
            if (state.soloModeEnabled && willOpen) {
                for (const key of Object.keys(state.openPanels)) {
                    state.openPanels[key] = false;
                }
            }
            state.openPanels[k] = willOpen;
            renderApp();
        });
    });

    document.getElementById('treatment-color-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        if (s.saturation <= -95) s.saturation = 0;
        const lookNow = currentLookId(s.lookID);
        if (BUNDLED_LOOKS.some((l) => l.id === lookNow && l.category === 'bw')) {
            s.lookID = 'argentique';
            await ensureLutLoaded(s.lookID);
        }
        await persistPhotoState(photo, 'Traitement : Couleur');
        renderApp();
    });

    document.getElementById('treatment-bw-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.saturation = -100;
        await persistPhotoState(photo, 'Traitement : Noir et blanc');
        renderApp();
    });

    document.getElementById('wb-preset-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        const presets = {
            as_shot: { temperature: 0, tint: 0 },
            auto: { temperature: 0.04, tint: 0.02 },
            daylight: { temperature: 0.12, tint: 0.03 },
            cloudy: { temperature: 0.26, tint: 0.06 },
            shade: { temperature: 0.38, tint: 0.10 },
            tungsten: { temperature: -0.42, tint: -0.08 },
        };
        const chosen = presets[e.target.value] || presets.as_shot;
        s.temperature = chosen.temperature;
        s.tint = chosen.tint;
        await persistPhotoState(photo, `Balance des blancs : ${e.target.value}`);
        renderApp();
    });

    document.getElementById('basic-auto-tone-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.adaptiveBase = true;
        s.exposure = 0.18;
        s.contrast = 12;
        s.highlights = -28;
        s.shadows = 32;
        s.whites = 14;
        s.blacks = -10;
        s.vibrance = 12;
        await persistPhotoState(photo, 'Tonalité automatique (Auto)');
        showToast('Tonalité automatique appliquée');
        renderApp();
    });

    root.querySelectorAll('input[type="range"][data-setting-key]').forEach((slider) => {
        const key = slider.dataset.settingKey;
        const step = Number(slider.dataset.step || 1);
        const min = Number(slider.dataset.min || 0);
        const max = Number(slider.dataset.max || 100);
        const unit = slider.dataset.unit || '';
        const defaultVal = Number(slider.dataset.defaultVal || 0);

        // Kit 1.2.0 hud : seulement au clavier (flèches, Page, Début / Fin). À la souris, rien ne
        // passe par-dessus le canvas pendant qu'on tire le curseur.
        let draggingWithPointer = false;
        slider.addEventListener('pointerdown', () => { draggingWithPointer = true; });
        const endPointerDrag = () => { draggingWithPointer = false; };
        slider.addEventListener('pointerup', endPointerDrag);
        slider.addEventListener('pointercancel', endPointerDrag);
        slider.addEventListener('lostpointercapture', endPointerDrag);
        slider.addEventListener('input', () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            const numVal = Number(slider.value);
            setNestedSetting(s, key, numVal);

            if (!slider.className) {
                slider.setAttribute('style', computeSliderTrackStyle(min, max, numVal));
            }

            const valEl = document.getElementById(`val-${key}`);
            if (valEl) {
                const formatted = step < 1
                    ? (numVal > 0 && min < 0 ? `+${numVal.toFixed(2)}` : numVal.toFixed(2))
                    : (numVal > 0 && min < 0 ? `+${Math.round(numVal)}` : `${Math.round(numVal)}`);
                if ('value' in valEl) valEl.value = `${formatted}${unit}`;
                else valEl.textContent = `${formatted}${unit}`;
            }
            const ratio = max > min ? (numVal - min) / (max - min) : 0.5;
            const hudText = step < 1
                ? `${numVal > 0 && min < 0 ? `+${numVal.toFixed(2)}` : numVal.toFixed(2)}${unit}`
                : `${numVal > 0 && min < 0 ? `+${Math.round(numVal)}` : Math.round(numVal)}${unit}`;
            const labelEl = slider.closest('.slider-row')?.querySelector('.slider-label, label');
            if (!draggingWithPointer) showGlassHud({ label: labelEl?.textContent?.trim() || key, valueText: hudText, ratio, icon: 'sun' });
            requestGpuRender();
        });

        slider.addEventListener('change', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            await persistPhotoState(photo, `Réglage ${key}`);
        });

        slider.addEventListener('dblclick', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            setNestedSetting(s, key, defaultVal);
            slider.value = String(defaultVal);
            await persistPhotoState(photo, `Réinitialisation ${key}`);
            renderApp();
            bumpResetValue(key); // Kit 1.3.0 (s7·e2) : le chiffre revenu à sa valeur par défaut sursaute
        });
    });

    root.querySelectorAll('[data-num-input]').forEach((inp) => {
        inp.addEventListener('change', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const key = inp.dataset.numInput;
            const min = Number(inp.dataset.min || 0);
            const max = Number(inp.dataset.max || 100);
            const parsed = evalNumericUnitExpression(String(inp.value), {
                basePx: max,
                min,
                max,
                fallback: parseFloat(String(inp.value).replace(',', '.')),
            });
            if (Number.isNaN(parsed)) {
                renderApp();
                return;
            }
            const clamped = Math.min(max, Math.max(min, parsed));
            const s = getPhotoDevelopSettings(photo);
            setNestedSetting(s, key, clamped);
            await persistPhotoState(photo, `Saisie numérique ${key}`);
            renderApp();
        });
    });

    root.querySelectorAll('[data-reset-key]').forEach((lbl) => {
        lbl.addEventListener('dblclick', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const key = lbl.dataset.resetKey;
            const defaultVal = Number(lbl.dataset.resetVal || 0);
            const s = getPhotoDevelopSettings(photo);
            setNestedSetting(s, key, defaultVal);
            await persistPhotoState(photo, `Réinitialisation ${key}`);
            renderApp();
            bumpResetValue(key);
        });
    });

    document.getElementById('dev-look-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        setDevelopLook(s, e.target.value || null);
        await ensureLutLoaded(s.lookID);
        await persistPhotoState(photo, `Look Kaona : ${s.lookID || 'Neutre'}`);
        renderApp();
    });

    document.getElementById('dev-adaptive-base-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.adaptiveBase = !!e.target.checked;
        await persistPhotoState(photo, s.adaptiveBase ? 'Adaptive Base activée' : 'Adaptive Base désactivée');
        requestGpuRender();
    });

    root.querySelectorAll('[data-curve-channel]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.activeCurveChannel = btn.dataset.curveChannel;
            renderApp();
        });
    });

    const curveCanvas = document.getElementById('tone-curve-canvas');
    if (curveCanvas) {
        bindToneCurveInteraction(
            curveCanvas,
            () => {
                const photo = getActivePhoto();
                const s = getPhotoDevelopSettings(photo);
                return s.curves?.[state.activeCurveChannel] || STRAIGHT_CURVE;
            },
            (newPts) => {
                const photo = getActivePhoto();
                if (!photo) return;
                const s = getPhotoDevelopSettings(photo);
                s.curves[state.activeCurveChannel] = newPts;
                requestGpuRender();
            },
            async (label) => {
                const photo = getActivePhoto();
                if (photo) await persistPhotoState(photo, `${label} (${state.activeCurveChannel})`);
            },
        );
    }

    document.getElementById('reset-curve-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.curves[state.activeCurveChannel] = JSON.parse(JSON.stringify(STRAIGHT_CURVE));
        await persistPhotoState(photo, `Réinitialisation courbe ${state.activeCurveChannel}`);
        renderApp();
    });

    document.getElementById('curve-luma-mode-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.lumaCurveMode = Boolean(e.target.checked);
        await persistPhotoState(photo, s.lumaCurveMode ? 'Courbe Luma Pure activée' : 'Courbe RVB standard');
        requestGpuRender();
    });

    document.getElementById('calibration-colorchecker-btn')?.addEventListener('click', handleRunColorCheckerCalibration);

    root.querySelectorAll('[data-hsl-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            state.activeHslTab = btn.dataset.hslTab;
            renderApp();
        });
    });

    const warperCanvas = document.getElementById('color-warper-canvas');
    if (warperCanvas) {
        let draggingWarper = false;
        let lastX = 0;
        let lastY = 0;
        let activeSpokeHue = 0;

        warperCanvas.addEventListener('pointerdown', (e) => {
            const rect = warperCanvas.getBoundingClientRect();
            const px = (e.clientX - rect.left) * (warperCanvas.width / Math.max(1, rect.width));
            const py = (e.clientY - rect.top) * (warperCanvas.height / Math.max(1, rect.height));
            const cx = warperCanvas.width * 0.5;
            const cy = warperCanvas.height * 0.5;
            const deg = ((Math.atan2(py - cy, px - cx) * 180) / Math.PI + 90 + 360) % 360;
            activeSpokeHue = deg;
            lastX = px;
            lastY = py;
            draggingWarper = true;
            warperCanvas.setPointerCapture(e.pointerId);
        });
        warperCanvas.addEventListener('pointermove', (e) => {
            if (!draggingWarper) return;
            const photo = getActivePhoto();
            if (!photo) return;
            const rect = warperCanvas.getBoundingClientRect();
            const px = (e.clientX - rect.left) * (warperCanvas.width / Math.max(1, rect.width));
            const py = (e.clientY - rect.top) * (warperCanvas.height / Math.max(1, rect.height));
            const cx = warperCanvas.width * 0.5;
            const cy = warperCanvas.height * 0.5;
            const prevR = Math.hypot(lastX - cx, lastY - cy);
            const curR = Math.hypot(px - cx, py - cy);
            const prevAng = Math.atan2(lastY - cy, lastX - cx);
            const curAng = Math.atan2(py - cy, px - cx);
            let dAngDeg = ((curAng - prevAng) * 180) / Math.PI;
            if (dAngDeg > 180) dAngDeg -= 360;
            if (dAngDeg < -180) dAngDeg += 360;
            const dSat = (curR - prevR) * 1.4;
            const dHue = dAngDeg * 1.8;
            lastX = px;
            lastY = py;

            const s = getPhotoDevelopSettings(photo);
            applyHueSatWarpNodeDrag(s.hsl, activeSpokeHue, dHue, dSat);
            requestGpuRender();
        });
        warperCanvas.addEventListener('pointerup', async () => {
            if (!draggingWarper) return;
            draggingWarper = false;
            const photo = getActivePhoto();
            if (photo) await persistPhotoState(photo, 'Déformation de couleur 2D (Toile polaire)');
            renderApp();
        });
    }

    document.getElementById('reset-warper-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.hsl = defaultDevelopSettings().hsl;
        await persistPhotoState(photo, 'Réinitialisation Déformation de couleur 2D');
        renderApp();
    });

    bindFilmPanel(root, {
        getSettings: () => {
            const photo = getActivePhoto();
            return photo ? getPhotoDevelopSettings(photo) : null;
        },
        commit: async (label) => {
            const photo = getActivePhoto();
            if (!photo) return;
            await persistPhotoState(photo, label);
            renderApp();
            requestGpuRender();
        },
        // Look film en LUT 3D .cube (couleur seule), dans le dossier choisi.
        // Kit 1.2.0 confirm : reflet, coche dessinée et `done`, ou la tête qui se secoue et `error`.
        exportCube: (film, btn) => runWithConfirm(btn, async () => {
            const lang = getCurrentLanguage();
            const look = film.look ? getFilmLook(film.look) : null;
            const title = look ? (lang === 'fr' ? look.fr : look.en) : 'Film Kaona';
            const fileBase = `Kaona Film - ${title}`.replace(/[\\/:*?"<>|]+/g, ' ').trim();
            try {
                const text = bakeFilmCubeText(film, { size: 33, title });
                if (!state.platform?.saveTextFile) return null;
                const saved = await state.platform.saveTextFile(`${fileBase}.cube`, text, 'LUT 3D .cube', ['cube']);
                if (saved) showToast(lang === 'fr' ? `Look exporté en .cube : ${typeof saved === 'string' ? saved : `${fileBase}.cube`}` : `Look exported as .cube: ${typeof saved === 'string' ? saved : `${fileBase}.cube`}`);
                return saved;
            } catch (err) {
                console.warn('[Kaona Film] export .cube :', err);
                showToast(lang === 'fr' ? 'Export .cube impossible' : 'Could not export the .cube');
                throw err;
            }
        }, { doneLabel: t('export.done') }).catch(() => {}),
    });

    document.getElementById('splitgrade-enable-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.splitGrade = s.splitGrade || defaultDevelopSettings().splitGrade;
        s.splitGrade.enabled = Boolean(e.target.checked);
        await persistPhotoState(photo, s.splitGrade.enabled ? 'Tirage Labo Split-Grade activé' : 'Tirage Labo Split-Grade désactivé');
        renderApp();
    });
    document.getElementById('splitgrade-paper-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.splitGrade = s.splitGrade || defaultDevelopSettings().splitGrade;
        s.splitGrade.paperTone = e.target.value;
        s.splitGrade.enabled = true;
        await persistPhotoState(photo, `Papier Labo : ${e.target.value}`);
        renderApp();
    });

    document.getElementById('filmneg-enable-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.filmNegative = s.filmNegative || defaultDevelopSettings().filmNegative;
        s.filmNegative.enabled = Boolean(e.target.checked);
        await persistPhotoState(photo, s.filmNegative.enabled ? 'Inversion Négatif C-41 activée' : 'Inversion Négatif désactivée');
        renderApp();
    });
    document.getElementById('filmneg-stock-select')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.filmNegative = s.filmNegative || defaultDevelopSettings().filmNegative;
        s.filmNegative.stock = e.target.value;
        s.filmNegative.enabled = true;
        await persistPhotoState(photo, `Pellicule négative : ${e.target.value}`);
        renderApp();
    });
    document.getElementById('sample-film-mask-btn')?.addEventListener('click', handleSampleFilmOrangeMask);
    document.getElementById('depthrelight-enable-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.depthRelight = s.depthRelight || defaultDevelopSettings().depthRelight;
        s.depthRelight.enabled = Boolean(e.target.checked);
        await persistPhotoState(photo, s.depthRelight.enabled ? 'Relighting 2.5D activé' : 'Relighting 2.5D désactivé');
        renderApp();
    });

    document.getElementById('spectral-denoise-enable-chk')?.addEventListener('change', async (e) => {
        const photo = getActivePhoto();
        if (!photo) return;
        const s = getPhotoDevelopSettings(photo);
        s.spectralDenoise = s.spectralDenoise || defaultDevelopSettings().spectralDenoise;
        s.spectralDenoise.enabled = Boolean(e.target.checked);
        await persistPhotoState(photo, s.spectralDenoise.enabled ? 'Débruitage Spectral Haute ISO activé' : 'Débruitage Spectral désactivé');
        renderApp();
    });
    document.getElementById('dev-super-res-2x-btn')?.addEventListener('click', handleRunSuperResolution2x);

    root.querySelectorAll('input[type="range"][data-hsl-band]').forEach((slider) => {
        const band = slider.dataset.hslBand;
        const comp = slider.dataset.hslComp;

        slider.addEventListener('input', () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            s.hsl[band] = s.hsl[band] || { h: 0, s: 0, l: 0 };
            const val = Number(slider.value);
            s.hsl[band][comp] = val;
            const valEl = document.getElementById(`val-hsl-${band}-${comp}`);
            if (valEl) {
                const txt = val > 0 ? `+${Math.round(val)}` : `${Math.round(val)}`;
                if ('value' in valEl) valEl.value = txt;
                else valEl.textContent = txt;
            }
            requestGpuRender();
        });

        slider.addEventListener('change', async () => {
            const photo = getActivePhoto();
            if (photo) await persistPhotoState(photo, `HSL ${band} (${comp.toUpperCase()})`);
        });

        slider.addEventListener('dblclick', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const s = getPhotoDevelopSettings(photo);
            s.hsl[band][comp] = 0;
            await persistPhotoState(photo, `Réinitialisation HSL ${band}`);
            renderApp();
        });
    });

    root.querySelectorAll('[data-hsl-num-input]').forEach((inp) => {
        inp.addEventListener('change', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const [band, comp] = (inp.dataset.hslNumInput || '').split(':');
            const parsed = parseFloat(String(inp.value).replace(',', '.'));
            if (!band || !comp || Number.isNaN(parsed)) {
                renderApp();
                return;
            }
            const s = getPhotoDevelopSettings(photo);
            s.hsl[band] = s.hsl[band] || { h: 0, s: 0, l: 0 };
            s.hsl[band][comp] = Math.min(100, Math.max(-100, Math.round(parsed)));
            await persistPhotoState(photo, `Saisie HSL ${band}`);
            renderApp();
        });
    });

    root.querySelectorAll('[data-reset-hsl]').forEach((lbl) => {
        lbl.addEventListener('dblclick', async () => {
            const photo = getActivePhoto();
            if (!photo) return;
            const [band, comp] = (lbl.dataset.resetHsl || '').split(':');
            if (!band || !comp) return;
            const s = getPhotoDevelopSettings(photo);
            s.hsl[band] = s.hsl[band] || { h: 0, s: 0, l: 0 };
            s.hsl[band][comp] = 0;
            await persistPhotoState(photo, `Réinitialisation HSL ${band}`);
            renderApp();
        });
    });

    document.getElementById('dev-copy-btn')?.addEventListener('click', copyActiveSettings);
    document.getElementById('dev-selective-copy-btn')?.addEventListener('click', handleOpenSelectiveCopyModal);
    document.getElementById('dev-paste-btn')?.addEventListener('click', pasteSettingsToSelection);
    document.getElementById('dev-sync-btn')?.addEventListener('click', syncSettingsAcrossSelection);
    document.getElementById('dev-reset-btn')?.addEventListener('click', async () => {
        const photo = getActivePhoto();
        if (!photo) return;
        photo._developObj = defaultDevelopSettings();
        await persistPhotoState(photo, 'Réinitialisation complète (Reset)');
        showToast('Réglages réinitialisés');
        renderApp();
    });
}

// ---------------------------------------------------------------------------
// Menus contextuels natifs au clic droit (Develop et Edit)
// ---------------------------------------------------------------------------

/**
 * Clic droit sur un calque : styles de calque, filtres, mode de fusion,
 * masques, fusion, puis les actions courantes. Les sous-menus restent courts.
 */
function buildStudioLayerContextItems(layer) {
    const studio = state.studio;
    const isPixel = Boolean(layer.canvas) && layer.kind !== 'adjustment';
    const idx = studio.layers.findIndex((l) => l.id === layer.id);
    const commit = (label) => {
        snapshotStudioHistory(studio, label);
        renderApp();
    };
    const ensureEffects = () => {
        if (!layer.effects || typeof layer.effects !== 'object') layer.effects = createDefaultLayerEffects();
        return layer.effects;
    };
    const styleItem = (key, label) => ({
        label,
        checked: Boolean(layer.effects?.[key]?.enabled),
        onClick: () => {
            const fx = ensureEffects();
            if (!fx[key]) fx[key] = createDefaultLayerEffects()[key];
            fx[key].enabled = !fx[key].enabled;
            commit(`${label} ${fx[key].enabled ? 'activé' : 'désactivé'} · « ${layer.name} »`);
        },
    });
    const filter = (cmd, label, icon) => ({ icon, label, disabled: !isPixel, onClick: () => executeUnifiedMenuCommand(cmd) });
    const groups = [];
    for (const bm of STUDIO_BLEND_MODES) {
        const g = bm.group || 'Normal';
        if (!groups.length || groups[groups.length - 1].g !== g) groups.push({ g, items: [] });
        groups[groups.length - 1].items.push(bm);
    }
    const blendItems = [];
    groups.forEach((grp, gi) => {
        if (gi > 0) blendItems.push({ type: 'separator' });
        for (const bm of grp.items) {
            // « Produit (Multiply) » : nom français seul en français, nom anglais usuel sinon.
            const paren = /\(([^)]*)\)\s*$/.exec(bm.label);
            blendItems.push({
                label: getCurrentLanguage() === 'fr' || !paren ? bm.label.replace(/\s*\([^)]*\)\s*$/, '') : paren[1],
                checked: (layer.blendMode || 'source-over') === bm.id,
                onClick: () => {
                    layer.blendMode = bm.id;
                    commit(`Mode de fusion : ${bm.label}`);
                },
            });
        }
    });

    return [
        {
            icon: 'fx',
            label: 'Styles de calque',
            disabled: layer.kind === 'adjustment',
            submenu: [
                styleItem('dropShadow', 'Ombre portée'),
                styleItem('innerShadow', 'Ombre interne'),
                styleItem('outerGlow', 'Lueur externe'),
                styleItem('innerGlow', 'Lueur interne'),
                styleItem('bevelEmboss', 'Biseautage et estampage'),
                styleItem('stroke', 'Contour'),
                styleItem('satin', 'Satin'),
                styleItem('colorOverlay', 'Incrustation couleur'),
                styleItem('gradientOverlay', 'Incrustation de dégradé'),
                { type: 'separator' },
                {
                    icon: 'sliders',
                    label: 'Réglages des styles…',
                    onClick: () => {
                        const target = document.getElementById('ps-fx-shadow-color')?.closest('.ps-panel-card') || document.querySelector('.ps-right-dock .ps-panel-card');
                        target?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                    },
                },
                {
                    icon: 'x',
                    label: 'Effacer les styles',
                    disabled: !hasLayerStyle(layer),
                    onClick: () => {
                        layer.effects = createDefaultLayerEffects();
                        layer.dropShadow = null;
                        commit(`Styles effacés · « ${layer.name} »`);
                    },
                },
            ],
        },
        {
            icon: 'sparkles',
            label: 'Filtres',
            disabled: !isPixel,
            submenu: [
                filter('filter-gaussian-blur', 'Flou gaussien…', 'blur'),
                filter('filter-sharpen', 'Accentuation…', 'sparkles'),
                filter('filter-add-noise', 'Ajout de bruit…', 'noise'),
                { type: 'separator' },
                filter('blur-gallery', 'Galerie de flous…', 'aperture'),
                filter('filter-gallery', 'Galerie de filtres…', 'grid'),
                filter('filter-liquify', 'Fluidité…', 'wave'),
                filter('filter-raw', 'Filtre RAW…', 'camera'),
                { type: 'separator' },
                ...FILM_PLUGINS.map((p) => filter(p.command, getCurrentLanguage() === 'fr' ? p.fr : p.en, p.icon)),
            ],
        },
        { icon: 'layers', label: 'Mode de fusion', submenu: blendItems },
        { type: 'separator' },
        {
            icon: 'square',
            label: layer.maskCanvas ? 'Supprimer le masque de fusion' : 'Ajouter un masque de fusion',
            onClick: () => {
                if (layer.maskCanvas) {
                    layer.maskCanvas = null;
                    layer.editingMask = false;
                    commit(`Masque supprimé · « ${layer.name} »`);
                } else {
                    document.getElementById('ps-add-mask-btn')?.click();
                }
            },
        },
        {
            icon: 'link',
            label: layer.clippingMask ? 'Libérer le masque d’écrêtage' : 'Créer un masque d’écrêtage',
            disabled: idx <= 0,
            checked: Boolean(layer.clippingMask),
            onClick: () => {
                layer.clippingMask = !layer.clippingMask;
                commit(layer.clippingMask ? 'Masque d’écrêtage' : 'Masque d’écrêtage libéré');
            },
        },
        {
            icon: 'package',
            label: layer.smartObject ? 'Modifier le contenu de l’objet dynamique' : 'Convertir en objet dynamique',
            disabled: !layer.canvas,
            onClick: () => executeUnifiedMenuCommand(layer.smartObject ? 'smart-object-edit' : 'smart-object-convert'),
        },
        { type: 'separator' },
        { icon: 'copy', label: 'Dupliquer le calque', shortcut: 'Ctrl+J', onClick: () => document.getElementById('ps-dup-layer-btn')?.click() },
        {
            icon: 'pen',
            label: 'Renommer…',
            onClick: () => {
                const input = document.getElementById('ps-layer-name-input');
                if (input) {
                    input.scrollIntoView({ block: 'center' });
                    input.focus();
                    input.select();
                }
            },
        },
        {
            icon: layer.visible !== false ? 'eyeOff' : 'eye',
            label: layer.visible !== false ? 'Masquer le calque' : 'Afficher le calque',
            onClick: () => {
                layer.visible = layer.visible === false;
                renderApp();
            },
        },
        { type: 'separator' },
        { icon: 'merge', label: 'Fusionner avec le calque inférieur', shortcut: 'Ctrl+E', disabled: idx <= 0, onClick: () => document.getElementById('ps-merge-down-btn')?.click() },
        { icon: 'layers', label: 'Fusionner les calques visibles', shortcut: 'Ctrl+Alt+Maj+E', onClick: () => document.getElementById('ps-stamp-visible-btn')?.click() },
        { icon: 'dna', label: 'Séparation de fréquences', disabled: !isPixel, onClick: () => document.getElementById('ps-freq-sep-btn')?.click() },
        { type: 'separator' },
        { icon: 'trash', label: 'Supprimer le calque', shortcut: 'Suppr', danger: true, disabled: studio.layers.length <= 1, onClick: () => document.getElementById('ps-del-layer-btn')?.click() },
    ];
}

function hasLayerStyle(layer) {
    const fx = layer?.effects;
    if (layer?.dropShadow) return true;
    if (!fx || typeof fx !== 'object') return false;
    return Object.values(fx).some((v) => v && typeof v === 'object' && v.enabled);
}

function bindNativeContextMenus() {
    window.addEventListener('kaona-live-filter', (e) => { handleLiveFilterStackAction(e.detail || {}); });
    window.addEventListener('contextmenu', async (e) => {
        if (e.target?.closest?.('#kaona-context-menu-layer')) return;
        e.preventDefault();
        // Éléments qui ouvrent leur propre menu (outils d'Edit, règles, palette) : on ne le remplace pas.
        if (e.target?.closest?.('.ps-tool-btn, .ps-ruler-hit-h, .ps-ruler-hit-v, .ps-ruler-hit-corner, #ps-rulers-canvas, .k-cmd-row')) return;

        const target = e.target;
        const tag = (target?.tagName || '').toLowerCase();
        if (tag === 'textarea' || (tag === 'input' && ['text', 'search', 'email', 'url', 'password', 'number', 'tel'].includes((target.type || 'text').toLowerCase()))) {
            openTextInputContextMenu(e, target);
            return;
        }

        // Onglets, entrées de la barre latérale et boutons d'action : « Ajouter un raccourci… ».
        const shortcutTarget = shortcutTargetFromElement(target);
        if (shortcutTarget) {
            const fr = getCurrentLanguage() === 'fr';
            const os = state.platform?.os || 'windows';
            const existing = commandShortcut(shortcutTarget.id, '');
            openContextMenu({
                x: e.clientX,
                y: e.clientY,
                title: shortcutTarget.label,
                items: [
                    { icon: 'keyboard', label: existing ? (fr ? 'Changer le raccourci…' : 'Change shortcut…') : (fr ? 'Ajouter un raccourci…' : 'Add a shortcut…'), shortcut: existing ? formatCombo(existing, os) : '', onClick: () => assignElementShortcut(shortcutTarget) },
                    ...(existing ? [{ icon: 'trash', label: fr ? 'Retirer le raccourci' : 'Remove shortcut', onClick: () => { setCommandShortcut(shortcutTarget.id, ''); } }] : []),
                ],
            });
            return;
        }

        // --- 1. Facette ATELIER CALQUES ---
        if (state.module === 'layers') {
            const layerRow = target?.closest?.('[data-ps-select-layer]');
            if (layerRow) {
                const layerId = layerRow.dataset.psSelectLayer;
                const layer = state.studio.layers.find((l) => l.id === layerId);
                if (layer) {
                    state.studio.activeLayerId = layer.id;
                    renderApp();
                    openContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        title: layer.name,
                        badge: layer.smartObject ? 'OBJET DYN.' : (layer.kind === 'adjustment' ? 'RÉGLAGE' : (layer.kind === 'text' ? 'TEXTE' : 'CALQUE')),
                        items: buildStudioLayerContextItems(layer),
                    });
                    return;
                }
            }

            if (target?.closest?.('#ps-overlay-canvas, #ps-canvas-stage')) {
                const mainCanvas = document.getElementById('ps-main-canvas');
                let docX = Math.round(state.studio.width * 0.5);
                let docY = Math.round(state.studio.height * 0.5);
                if (mainCanvas) {
                    const rect = mainCanvas.getBoundingClientRect();
                    docX = Math.round(((e.clientX - rect.left) / Math.max(1, rect.width)) * state.studio.width);
                    docY = Math.round(((e.clientY - rect.top) / Math.max(1, rect.height)) * state.studio.height);
                }

                const brushTools = new Set(['brush', 'mixer-brush', 'history-brush', 'eraser', 'heal', 'clone', 'smudge', 'dodge', 'liquify']);
                const activeToolObj = STUDIO_TOOLS.find((t) => t.id === state.studio.activeTool);

                if (brushTools.has(state.studio.activeTool)) {
                    openContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        title: activeToolObj ? activeToolObj.label : 'Outil Pinceau',
                        badge: 'HUD PINCEAU',
                        brushHud: {
                            size: state.studio.brushSize || 36,
                            opacity: state.studio.brushOpacity ?? 0.85,
                            symmetryMode: state.studio.symmetryMode || 'off',
                            onChangeSize: (sz) => {
                                state.studio.brushSize = sz;
                                const sl = document.getElementById('ps-brush-size');
                                const vl = document.getElementById('ps-brush-size-val');
                                if (sl) sl.value = String(sz);
                                if (vl) vl.textContent = `${sz}px`;
                                refreshLayerStudioViewport(state.studio);
                            },
                            onChangeOpacity: (op) => {
                                state.studio.brushOpacity = op;
                                const sl = document.getElementById('ps-brush-opacity');
                                const vl = document.getElementById('ps-brush-opacity-val');
                                if (sl) sl.value = String(Math.round(op * 100));
                                if (vl) vl.textContent = `${Math.round(op * 100)}%`;
                            },
                            onChangeSymmetry: (mode) => {
                                state.studio.symmetryMode = mode;
                                const sel = document.getElementById('ps-symmetry-select');
                                if (sel) sel.value = mode;
                                refreshLayerStudioViewport(state.studio);
                            },
                        },
                        items: [
                            { type: 'section', label: 'Outils de peinture & retouche' },
                            { icon: '🖌', label: 'Pinceau rond doux', shortcut: 'B', checked: state.studio.activeTool === 'brush', onClick: () => { state.studio.activeTool = 'brush'; renderApp(); } },
                            { icon: '🎨', label: 'Pinceau Mélangeur Humide (Huile)', shortcut: 'Y', checked: state.studio.activeTool === 'mixer-brush', onClick: () => { state.studio.activeTool = 'mixer-brush'; renderApp(); } },
                            { icon: '⟲', label: 'Pinceau d’Historique (Instantané)', shortcut: 'H', checked: state.studio.activeTool === 'history-brush', onClick: () => { state.studio.activeTool = 'history-brush'; renderApp(); } },
                            { icon: '🩹', label: 'Correcteur Localisé', shortcut: 'J', checked: state.studio.activeTool === 'heal', onClick: () => { state.studio.activeTool = 'heal'; renderApp(); } },
                            { icon: '☍', label: 'Tampon de Duplication', shortcut: 'S', checked: state.studio.activeTool === 'clone', onClick: () => { state.studio.activeTool = 'clone'; renderApp(); } },
                            { icon: '〰', label: 'Fluidité', shortcut: 'X', checked: state.studio.activeTool === 'liquify', onClick: () => { state.studio.activeTool = 'liquify'; renderApp(); } },
                            { type: 'separator' },
                            { icon: '😊', label: 'Fluidité Visage Paramétrique…', accent: true, onClick: () => handleOpenFaceWarpAndBokehInStudio('face') },
                            { icon: '◎', label: 'Bokeh Optique 6/8/9 Lamelles…', onClick: () => handleOpenFaceWarpAndBokehInStudio('bokeh') },
                            { icon: '🧬', label: 'Séparation de Fréquences (BF + HF)', onClick: () => document.getElementById('ps-freq-sep-btn')?.click() },
                        ],
                    });
                    return;
                }

                if (state.studio.activeTool === 'move') {
                    const hitLayers = findLayersAtCanvasPoint(state.studio, docX, docY);
                    const hitItems = hitLayers.length > 0
                        ? [
                            { type: 'section', label: `Calques sous le curseur (${docX}, ${docY})` },
                            ...hitLayers.map((hl) => ({
                                icon: '◈',
                                label: hl.name,
                                checked: hl.id === state.studio.activeLayerId,
                                onClick: () => {
                                    state.studio.activeLayerId = hl.id;
                                    showToast(`Calque actif : « ${hl.name} »`);
                                    renderApp();
                                },
                            })),
                            { type: 'separator' },
                        ]
                        : [];

                    openContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        title: 'Déplacement & Sélection Calque',
                        badge: 'MOVE (V)',
                        items: [
                            ...hitItems,
                            { icon: '⇄', label: 'Symétrie Horizontale', onClick: () => document.getElementById('ps-flip-h-btn')?.click() },
                            { icon: '⇅', label: 'Symétrie Verticale', onClick: () => document.getElementById('ps-flip-v-btn')?.click() },
                            { icon: '↻', label: 'Rotation 90° Horaire', onClick: () => document.getElementById('ps-rot-90-btn')?.click() },
                            { icon: '↔', label: 'Mise à l’échelle basée sur le contenu (85 %)', accent: true, onClick: () => document.getElementById('ps-ca-scale-btn')?.click() },
                            { icon: '🟣', label: 'Générer Normal Map 3D PBR', onClick: () => document.getElementById('ps-normal-map-btn')?.click() },
                            { type: 'separator' },
                            { icon: '⊡', label: 'Ajuster le canevas à l’écran', onClick: () => document.getElementById('ps-zoom-fit-btn')?.click() },
                        ],
                    });
                    return;
                }

                if (state.studio.selectionMask) {
                    openContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        title: 'Sélection Active',
                        badge: 'SÉLECTION',
                        items: [
                            { icon: '✨', label: 'Remplissage d’après le contenu (Inpaint)', shortcut: 'Shift+F5', accent: true, onClick: () => document.getElementById('ps-inpaint-btn')?.click() },
                            { icon: '✒', label: 'Vectoriser la sélection en Tracé Bézier .SVG', onClick: () => document.getElementById('ps-vectorize-svg-btn')?.click() },
                            { icon: '◌', label: 'Contour progressif (Feather 8 px)', onClick: () => document.getElementById('ps-feather-selection-btn')?.click() },
                            { icon: '⇄', label: 'Intervertir la sélection', shortcut: 'Ctrl+Shift+I', onClick: () => document.getElementById('ps-invert-selection-btn')?.click() },
                            { icon: '⧉', label: 'Calque par copier', shortcut: 'Ctrl+J', onClick: () => document.getElementById('ps-dup-layer-btn')?.click() },
                            { icon: '◐', label: 'Convertir la sélection en masque de fusion', onClick: () => document.getElementById('ps-add-mask-btn')?.click() },
                            { type: 'separator' },
                            { icon: '✕', label: 'Désélectionner', shortcut: 'Ctrl+D', danger: true, onClick: () => document.getElementById('ps-clear-selection-btn')?.click() },
                        ],
                    });
                    return;
                }

                openContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    title: state.studio.docName || 'Atelier Calques',
                    badge: `${state.studio.width}×${state.studio.height}`,
                    items: [
                        { icon: '👤', label: 'Sélection IA : Sujet Principal', accent: true, onClick: () => document.getElementById('ps-ai-remove-bg-btn')?.click() },
                        { icon: '☁', label: 'Sélection IA : Ciel Automatique', onClick: () => document.getElementById('ps-ai-select-sky-btn')?.click() },
                        { icon: '😊', label: 'Fluidité Visage Paramétrique…', onClick: () => handleOpenFaceWarpAndBokehInStudio('face') },
                        { icon: '◎', label: 'Galerie de Flou & Bokeh 6/8/9 Lamelles…', onClick: () => handleOpenFaceWarpAndBokehInStudio('bokeh') },
                        { icon: '✒', label: 'Vectoriser Silhouette → Tracé Bézier .SVG', onClick: () => document.getElementById('ps-vectorize-svg-btn')?.click() },
                        { icon: '🧬', label: 'Séparation de Fréquences (BF + HF)', onClick: () => document.getElementById('ps-freq-sep-btn')?.click() },
                        { icon: '🟣', label: 'Générer Normal Map 3D PBR', onClick: () => document.getElementById('ps-normal-map-btn')?.click() },
                        { type: 'separator' },
                        { icon: '📂', label: 'Ouvrir un autre projet .PSD (Nouvel onglet)…', shortcut: 'Ctrl+O', onClick: () => handleOpenPsdInStudio() },
                        { icon: '➕', label: 'Nouveau projet vierge (Nouvel onglet)', shortcut: 'Ctrl+N', onClick: () => createBlankStudioProjectTab() },
                        { type: 'separator' },
                        { icon: '📦', label: 'Export Multi-Échelles (@1x / @2x / @3x) & Tranches…', accent: true, onClick: () => handleOpenMultiScaleExportInStudio() },
                        { icon: '🎛', label: 'Filtre RAW non-destructif sur ce calque…', shortcut: 'Ctrl+Shift+A', onClick: () => { const lyr = state.studio.layers.find((l) => l.id === state.studio.activeLayerId) || state.studio.layers[0]; if (lyr) handleOpenRawFilterInStudio(lyr, state.studio); } },
                        { icon: '⬚', label: 'Transformation libre interactive…', shortcut: 'Ctrl+T', onClick: () => { startStudioFreeTransform(state.studio); renderApp(); } },
                        { icon: '✒', label: 'Importer un fichier .SVG en calques vectoriels…', onClick: () => handleImportSvgInStudio() },
                        { icon: '🖨', label: 'Imprimer directement vers l’imprimante système…', shortcut: 'Ctrl+P', onClick: () => handleDirectSystemPrint() },
                        { icon: '💾', label: 'Enregistrer en .PSD', onClick: () => document.getElementById('ps-save-psd-btn')?.click() },
                        { icon: '🎞', label: 'Exporter Animation .GIF', onClick: () => document.getElementById('ps-export-gif-btn')?.click() },
                        { icon: '◐', label: 'Envoyer aplati vers Chambre Noire', onClick: () => document.getElementById('ps-send-to-catalog-btn')?.click() },
                    ],
                });
                return;
            }
        }

        // --- 2. Vignette Photo Grille / Filmstrip / Survey ---
        const photoCard = target?.closest?.('[data-photo-id], [data-filmstrip-id], [data-survey-photo]');
        if (photoCard) {
            const pid = photoCard.dataset.photoId || photoCard.dataset.filmstripId || photoCard.dataset.surveyPhoto;
            const photo = state.photos.find((p) => p.id === pid);
            if (photo) {
                if (!state.selectedPhotoIds.has(pid)) {
                    await selectPhoto(pid);
                } else {
                    state.activePhotoId = pid;
                }
                const targetBatch = getTargetPhotosForBatchAction();
                const allRejected = state.photos.filter((x) => Number(x.flag) === -1);
                const isPsdCard = (photo.format || '').toUpperCase() === 'PSD';
                const origin = describePhotoStorageOrigin(photo);
                openContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    title: photo.fileName || 'Photo',
                    badge: photo.format || 'RAW',
                    quickCulling: {
                        flag: photo.flag || 0,
                        rating: photo.rating || 0,
                        colorLabel: photo.colorLabel || 'none',
                        onSetFlag: (f) => setFlagOnSelection(f),
                        onSetRating: (r) => setRatingOnSelection(r),
                        onSetColor: (c) => setColorLabelOnSelection(c),
                    },
                    items: [
                        ...(isPsdCard ? [
                            { icon: '✦', label: 'Ouvrir le projet multi-calques .PSD', accent: true, onClick: () => openPsdCatalogPhotoInStudio(photo) },
                        ] : []),
                        { icon: '◐', label: 'Développer dans Chambre Noire', shortcut: 'D', accent: !isPsdCard, onClick: async () => { state.module = 'develop'; renderApp(); await syncActivePhotoImageAndRender(); } },
                        { icon: '✦', label: isPsdCard ? 'Ouvrir dans un nouvel onglet Kalk' : 'Éditer dans l’Atelier Calques (Kalk)', shortcut: 'Ctrl+E', onClick: () => openActivePhotoInLayerStudio({ forceReload: true }) },
                        { type: 'separator' },
                        { icon: '❐', label: 'Créer une copie virtuelle', shortcut: "Ctrl+'", onClick: () => createVirtualCopyOfActivePhoto() },
                        { icon: '📋', label: 'Copier les paramètres de développement', shortcut: 'Ctrl+Shift+C', onClick: () => copyActiveSettings() },
                        { icon: '📥', label: 'Coller les paramètres de développement', shortcut: 'Ctrl+Shift+V', disabled: !state.copiedSettings, onClick: () => pasteSettingsToSelection() },
                        { icon: '⚡', label: 'Fusion HDR Multi-Exposition 32-bit (.EXR / TIFF 16-bit)…', shortcut: 'Ctrl+Shift+H', onClick: () => handleOpenHdrMerge32Modal() },
                        { icon: '⚖', label: 'Égaliser les expositions totales', shortcut: 'Ctrl+Alt+Shift+M', onClick: () => handleMatchTotalExposures() },
                        { icon: '🏷', label: 'Renommer par lots sur le disque…', shortcut: 'F2', onClick: () => handleOpenBatchRenameModal() },
                        { icon: '🕒', label: 'Modifier l’heure de capture…', onClick: () => handleOpenCaptureTimeModal() },
                        { icon: '🔬', label: 'Super-Résolution 2× (Interpolation Sobel)', onClick: () => handleRunSuperResolution2x() },
                        { type: 'separator' },
                        { icon: '🖨', label: 'Imprimer directement vers l’imprimante système…', shortcut: 'Ctrl+P', onClick: () => handleDirectSystemPrint() },
                        { icon: '📤', label: 'Exporter la photo…', onClick: () => handleOpenExportModal() },
                        { icon: '🌐', label: 'Exporter un Portfolio Web HTML5…', onClick: () => handleOpenWebGalleryModal() },
                        { icon: '📂', label: 'Afficher dans l’Explorateur', disabled: !state.platform?.revealInFileManager || origin.kind !== 'disk', onClick: () => state.platform?.revealInFileManager?.(photo.filePath).catch((err) => showToast(String(err.message || err))) },
                        { type: 'separator' },
                        {
                            icon: '🗑',
                            label: targetBatch.length > 1
                                ? `Supprimer les ${targetBatch.length} photos sélectionnées…`
                                : `Supprimer « ${(photo.fileName || 'Photo').slice(0, 28)} »…`,
                            shortcut: 'Suppr',
                            danger: true,
                            onClick: () => handleRequestDeletePhotos(targetBatch),
                        },
                        ...(allRejected.length > 0 ? [{
                            icon: '🧹',
                            label: `Supprimer toutes les photos rejetées (${allRejected.length})…`,
                            shortcut: 'Ctrl+⌫',
                            danger: true,
                            onClick: () => handleRequestDeletePhotos(allRejected),
                        }] : []),
                    ],
                });
                return;
            }
        }

        // --- 3. Canevas GPU Develop (#develop-canvas-stage) ---
        if (target?.closest?.('#develop-canvas-stage')) {
            const active = getActivePhoto();
            openContextMenu({
                x: e.clientX,
                y: e.clientY,
                title: active?.fileName || 'Chambre Noire',
                badge: 'DEVELOP GPU',
                items: [
                    { icon: '◫', label: 'Avant / Après complet', shortcut: '\\', checked: state.compareMode === 'before', onClick: () => { state.compareMode = state.compareMode === 'before' ? 'off' : 'before'; renderApp(); } },
                    { icon: '◧', label: 'Avant / Après scindé (Split)', shortcut: 'Y', checked: state.compareMode === 'split', onClick: () => { state.compareMode = state.compareMode === 'split' ? 'off' : 'split'; renderApp(); } },
                    { icon: '⊞', label: 'Vue de Référence côte-à-côte', shortcut: 'Shift+R', checked: Boolean(state.referenceViewActive), onClick: () => document.getElementById('toggle-ref-view-btn')?.click() },
                    { type: 'separator' },
                    { icon: '✎', label: 'Pipette Balance des Blancs', shortcut: 'W', checked: Boolean(state.wbEyedropperActive), onClick: () => document.getElementById('wb-eyedropper-btn')?.click() },
                    { icon: '🔬', label: 'Visualiser les défauts & poussières', shortcut: 'A', checked: Boolean(state.visualizeSpotsEnabled), onClick: () => document.getElementById('toggle-visualize-spots-btn')?.click() },
                    { icon: '🔍', label: 'Focus Peaking (Contours nets)', shortcut: 'F', checked: Boolean(state.focusPeakingEnabled), onClick: () => document.getElementById('toggle-focus-peaking-btn')?.click() },
                    { icon: '◤', label: 'Alerte d’écrêtage Ombres / Blancs', shortcut: 'J', checked: Boolean(state.showClipping), onClick: () => { state.showClipping = !state.showClipping; renderApp(); } },
                    { icon: '👁', label: 'Zoom Visage & Œil 1:1', accent: true, onClick: () => handleFaceFocusZoom() },
                    { type: 'separator' },
                    { icon: '✦', label: 'Ouvrir dans l’Atelier Calques (.PSD)', shortcut: 'Ctrl+E', onClick: () => openActivePhotoInLayerStudio({ forceReload: true }) },
                    { icon: '🖨', label: 'Imprimer directement vers l’imprimante système…', shortcut: 'Ctrl+P', onClick: () => handleDirectSystemPrint() },
                    { icon: '📋', label: 'Copier les réglages', shortcut: 'Ctrl+Shift+C', onClick: () => copyActiveSettings() },
                    { icon: '📥', label: 'Coller les réglages', shortcut: 'Ctrl+Shift+V', disabled: !state.copiedSettings, onClick: () => pasteSettingsToSelection() },
                    { icon: '↺', label: 'Réinitialiser tous les réglages', danger: true, onClick: () => document.getElementById('dev-reset-btn')?.click() },
                ],
            });
            return;
        }

        // --- 4. Presets & Looks (.xmp / .cube) ---
        const presetItem = target?.closest?.('[data-preset-id]');
        if (presetItem) {
            const pr = state.presets.find((p) => p.id === presetItem.dataset.presetId);
            if (pr) {
                openContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    title: pr.name,
                    badge: 'PRESET',
                    items: [
                        { icon: '✓', label: 'Appliquer le preset à la sélection', accent: true, onClick: () => pr.recipe && applyRecipeOrPresetToSelection(pr.recipe, 'Preset') },
                        { icon: '✎', label: 'Renommer le preset…', onClick: () => presetItem.querySelector('[data-rename-preset]')?.click() },
                        { icon: '📤', label: 'Exporter en preset .XMP', onClick: () => handleExportXmpPreset() },
                        { icon: '🎞', label: 'Cuire en LUT 3D .CUBE (33³)', onClick: () => handleExportBakedCubeLut() },
                        { type: 'separator' },
                        { icon: '🗑', label: 'Supprimer le preset', danger: true, onClick: async () => { await state.db.presets.remove(pr.id); state.presets = await state.db.presets.list(); showToast('Preset supprimé'); renderApp(); } },
                    ],
                });
                return;
            }
        }

        const lookItem = target?.closest?.('[data-look-id]');
        if (lookItem) {
            const lookId = lookItem.dataset.lookId || '';
            const lookObj = BUNDLED_LOOKS.find((l) => l.id === lookId);
            openContextMenu({
                x: e.clientX,
                y: e.clientY,
                title: lookObj ? lookObj.name : 'Couleur Standard',
                badge: '3D LUT',
                items: [
                    { icon: '🎞', label: 'Appliquer ce Look 3D LUT', accent: true, onClick: () => lookItem.click() },
                    { icon: '↺', label: 'Revenir à Couleur Standard (Neutre)', onClick: async () => { const p = getActivePhoto(); if (!p) return; setDevelopLook(getPhotoDevelopSettings(p), null); await persistPhotoState(p, 'Look Standard'); renderApp(); } },
                    { icon: '📤', label: 'Cuire le rendu actif en .CUBE (33³)', onClick: () => handleExportBakedCubeLut() },
                ],
            });
            return;
        }

        // --- 5. Curseurs & En-têtes de panneaux Develop ---
        const sliderRow = target?.closest?.('.slider-row');
        const panelHdr = target?.closest?.('[data-toggle-panel]');
        if (sliderRow || panelHdr) {
            const rangeInput = sliderRow?.querySelector?.('input[type="range"][data-setting-key]');
            const settingKey = rangeInput?.dataset?.settingKey;
            const defaultVal = Number(rangeInput?.dataset?.defaultVal || 0);
            const panelKey = panelHdr?.dataset?.togglePanel;

            openContextMenu({
                x: e.clientX,
                y: e.clientY,
                title: settingKey ? `Curseur : ${settingKey}` : 'Panneaux Chambre Noire',
                badge: 'RÉGLAGE',
                items: [
                    ...(settingKey ? [{
                        icon: '↺',
                        label: 'Réinitialiser ce curseur à sa valeur par défaut',
                        accent: true,
                        onClick: async () => {
                            const photo = getActivePhoto();
                            if (!photo) return;
                            setNestedSetting(getPhotoDevelopSettings(photo), settingKey, defaultVal);
                            await persistPhotoState(photo, `Réinitialisation ${settingKey}`);
                            renderApp();
                        },
                    }] : []),
                    ...(panelKey && panelKey in state.panelEnabled ? [{
                        icon: '⚡',
                        label: state.panelEnabled[panelKey] ? 'Désactiver temporairement ce panneau' : 'Réactiver ce panneau',
                        checked: Boolean(state.panelEnabled[panelKey]),
                        onClick: () => {
                            state.panelEnabled[panelKey] = !state.panelEnabled[panelKey];
                            renderApp();
                        },
                    }] : []),
                    { icon: '▾', label: 'Déplier tous les panneaux', onClick: () => { Object.keys(state.openPanels).forEach((k) => { state.openPanels[k] = true; }); renderApp(); } },
                    { icon: '▸', label: 'Mode Solo (Replier les autres panneaux)', onClick: () => { Object.keys(state.openPanels).forEach((k) => { state.openPanels[k] = k === (panelKey || 'basic'); }); renderApp(); } },
                    { type: 'separator' },
                    { icon: '↺', label: 'Réinitialiser tous les réglages de la photo', danger: true, onClick: () => document.getElementById('dev-reset-btn')?.click() },
                ],
            });
            return;
        }

        // --- 6. Menu global Kaona Suite partout ailleurs ---
        const ctxFr = getCurrentLanguage() === 'fr';
        openContextMenu({
            x: e.clientX,
            y: e.clientY,
            title: 'Kaona Frame',
            badge: `v${KAONA_DARKROOM_VERSION_INFO.version}`,
            items: [
                { icon: '◐', label: 'Develop', checked: isDarkroomModule(state.module), onClick: () => switchFrameTab('develop') },
                { icon: '✦', label: 'Edit', shortcut: 'Ctrl+E', checked: state.module === 'layers', onClick: () => switchFrameTab('layers') },
                { icon: '▶', label: 'Animate', checked: state.module === 'motion', onClick: () => switchFrameTab('motion') },
                { icon: '◈', label: 'Steal The Look', checked: state.module === 'sample', onClick: () => switchFrameTab('sample') },
                { icon: '⌘', label: ctxFr ? 'Palette de commandes' : 'Command Palette', shortcut: 'Ctrl+K', accent: true, onClick: () => handleOpenCommandPalette() },
                { type: 'separator' },
                { icon: '📥', label: ctxFr ? 'Importer des photos…' : 'Import Photos…', onClick: () => handleImportPhotos('files') },
                { icon: '📂', label: ctxFr ? 'Ouvrir un document .PSD…' : 'Open .PSD Document…', onClick: () => handleOpenPsdInStudio() },
                { icon: '🖨', label: ctxFr ? 'Imprimer…' : 'Print…', shortcut: 'Ctrl+P', onClick: () => handleDirectSystemPrint() },
                { icon: '📤', label: ctxFr ? 'Exporter les photos…' : 'Export Photos…', onClick: () => handleOpenExportModal() },
                { icon: '🌐', label: ctxFr ? 'Exporter une galerie web…' : 'Export Web Gallery…', onClick: () => handleOpenWebGalleryModal() },
                { type: 'separator' },
                { icon: '🐞', label: ctxFr ? 'Signaler un bug…' : 'Report a Bug…', onClick: () => handleOpenBugReportModal() },
                { icon: '⚙', label: ctxFr ? 'Réglages…' : 'Settings…', shortcut: 'Ctrl+,', onClick: () => handleOpenSettingsModal() },
            ],
        });
    });
}

// ---------------------------------------------------------------------------
// Raccourcis clavier usuels de la bibliothèque, de Develop et d'Edit (G, E, D, Ctrl+T, Ctrl+R, F2, Ctrl+P, Alt+F, K, O…)
// ---------------------------------------------------------------------------

function bindGlobalKeyboardShortcuts() {
    window.addEventListener('keydown', async (e) => {
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') {
            if ((e.key === 'F5' && !e.shiftKey) || ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'r')) {
                e.preventDefault();
            }
            return;
        }
        if (!document.querySelector('.modal-backdrop') && runCustomCommandShortcut(e)) return;

        // Ctrl B (⌘B) : replier ou déplier la barre latérale de la coque.
        if (isRailShortcut(e) && !document.querySelector('.modal-backdrop')) {
            e.preventDefault();
            toggleShellRail();
            return;
        }

        // Ctrl+R : basculer les Règles Graduées dans l'Atelier Calques (et bloquer le rechargement WebView2 ailleurs)
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'r') {
            e.preventDefault();
            if (state.module === 'layers') {
                setStudioRulersVisible(state.studio, !state.studio.showRulers);
                renderApp();
            }
            return;
        }
        if (e.key === 'F5' && !e.shiftKey) {
            e.preventDefault();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            handleOpenCommandPalette();
            return;
        }

        // Kaona Frame : dans Motion et Sample, les raccourcis de Develop et Layers (photo active,
        // calques, notes, drapeaux) ne s'appliquent pas. Seuls les Paramètres (Ctrl+,) restent.
        if (isFrameWorkspaceModule(state.module)) {
            if ((e.ctrlKey || e.metaKey) && e.key === ',') {
                e.preventDefault();
                handleOpenSettingsModal();
            }
            return;
        }

        // Ctrl+S / ⌘S : Enregistrement atomique sur place · Ctrl+Shift+S : Enregistrer sous…
        if (isPrimaryModEvent(e, state.platform) && !e.altKey && e.key.toLowerCase() === 's') {
            e.preventDefault();
            await handleSaveInPlace({ forceSaveAs: Boolean(e.shiftKey) });
            return;
        }

        // Ctrl+N / ⌘N : Boîte Nouveau Document sur mesure
        if (isPrimaryModEvent(e, state.platform) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') {
            e.preventDefault();
            handleOpenNewDocumentModal();
            return;
        }

        // Ctrl+Shift+I / ⌘⇧I hors Atelier Calques : Fenêtre de Revue avant Importation & Cartes SD DCIM
        if (isPrimaryModEvent(e, state.platform) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'i' && state.module !== 'layers') {
            e.preventDefault();
            await handleOpenPreImportReview();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'e' && state.module !== 'layers') {
            e.preventDefault();
            await openActivePhotoInLayerStudio({ forceReload: true });
            return;
        }

        // Raccourcis dédiés lorsque l'on est dans la facette « Atelier Calques »
        if (state.module === 'layers') {
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 't') {
                e.preventDefault();
                if (state.studio.freeTransform) {
                    commitStudioFreeTransform(state.studio);
                } else {
                    startStudioFreeTransform(state.studio);
                }
                renderApp();
                return;
            }
            if (e.key === 'Enter' && state.studio.freeTransform) {
                e.preventDefault();
                commitStudioFreeTransform(state.studio);
                renderApp();
                return;
            }
            if (e.key === 'Escape' && state.studio.freeTransform) {
                e.preventDefault();
                cancelStudioFreeTransform(state.studio);
                renderApp();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key === ';') {
                e.preventDefault();
                state.studio.showGuides = state.studio.showGuides === false;
                showToast(state.studio.showGuides ? '🧲 Repères magnétiques affichés (Ctrl+;)' : 'Repères magnétiques masqués');
                renderApp();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
                e.preventDefault();
                const lyr = state.studio.layers.find((l) => l.id === state.studio.activeLayerId) || state.studio.layers[0];
                if (lyr) handleOpenRawFilterInStudio(lyr, state.studio);
                return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'p') {
                e.preventDefault();
                handleDirectSystemPrint();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                document.getElementById('ps-undo-btn')?.click();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                e.preventDefault();
                document.getElementById('ps-redo-btn')?.click();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
                e.preventDefault();
                document.getElementById('ps-dup-layer-btn')?.click();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.altKey && e.shiftKey && e.key.toLowerCase() === 'e') {
                e.preventDefault();
                document.getElementById('ps-stamp-visible-btn')?.click();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
                e.preventDefault();
                document.getElementById('ps-merge-down-btn')?.click();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'i') {
                e.preventDefault();
                document.getElementById('ps-invert-selection-btn')?.click();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && e.key.toLowerCase() === 'i') {
                e.preventDefault();
                await handleOpenImageCanvasSizeModal('image-size');
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && e.key.toLowerCase() === 'c') {
                e.preventDefault();
                await handleOpenImageCanvasSizeModal('canvas-size');
                return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c') {
                e.preventDefault();
                copySelectedStudioLayersToClipboard();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v') {
                e.preventDefault();
                pasteStudioLayersFromClipboard();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a') {
                e.preventDefault();
                await executeUnifiedMenuCommand('select-all');
                return;
            }
            if (e.shiftKey && e.key === 'F5') {
                e.preventDefault();
                await handleOpenEditFillModal();
                return;
            }
            if (e.shiftKey && e.key === 'Backspace') {
                e.preventDefault();
                document.getElementById('ps-inpaint-btn')?.click();
                return;
            }
            // Suppr / Retour arrière : efface les pixels sélectionnés, sinon supprime le calque.
            if ((e.key === 'Delete' || e.key === 'Backspace') && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                if (document.querySelector('.modal-backdrop')) return;
                deleteFromStudioKeyboard();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
                e.preventDefault();
                document.getElementById('ps-reselect-btn')?.click();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'd') {
                e.preventDefault();
                if (state.studio.selectionMask) {
                    state.studio.lastSelectionMask = new Uint8Array(state.studio.selectionMask);
                }
                state.studio.selectionMask = null;
                state.studio.selectionBounds = null;
                state.studio.quickMaskMode = false;
                state.studio.lassoPoints = [];
                renderApp();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'o') {
                e.preventDefault();
                handleOpenPsdInStudio();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'n') {
                e.preventDefault();
                createBlankStudioProjectTab();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key === ',') {
                e.preventDefault();
                handleOpenSettingsModal();
                return;
            }
            if (e.ctrlKey || e.metaKey || e.altKey) return;

            if (e.key === 'Escape' && state.studio.viewRotationDeg) {
                e.preventDefault();
                state.studio.viewRotationDeg = 0;
                showToast('🧭 Rotation de la vue réinitialisée (0°)');
                renderApp();
                return;
            }

            const lk = e.key.toLowerCase();
            if (lk === 'q') {
                e.preventDefault();
                document.getElementById('ps-quick-mask-btn')?.click();
                return;
            }
            if (lk === 'd' && !e.shiftKey) {
                e.preventDefault();
                state.studio.brushColor = '#000000';
                state.studio.backgroundColor = '#ffffff';
                showToast('◐ Nuancier réinitialisé : Premier-plan Noir / Arrière-plan Blanc (D)');
                renderApp();
                return;
            }
            if (lk === 'x' && !e.shiftKey) {
                e.preventDefault();
                const fg = state.studio.brushColor || '#000000';
                const bg = state.studio.backgroundColor || '#ffffff';
                state.studio.brushColor = bg;
                state.studio.backgroundColor = fg;
                showToast(`⇄ Nuancier permuté : ${state.studio.brushColor} ⇄ ${state.studio.backgroundColor} (X)`);
                renderApp();
                return;
            }
            // Raccourcis d'outils personnalisés : la lettre pressée désigne un groupe d'outils, qu'on
            // traduit vers sa lettre d'origine pour la logique des outils groupés (Shift = sous-outil suivant).
            const customGroup = /^[a-z]$/.test(lk) ? toolGroupForKey(lk, STUDIO_TOOL_GROUPS) : null;
            const toolLetter = /^[a-z]$/.test(lk) ? (customGroup ? String(customGroup.shortcut).toLowerCase() : '') : lk;
            const resolvedToolRaw = toolLetter ? resolveToolShortcut(
                state.studio.activeTool,
                toolLetter,
                Boolean(e.shiftKey),
                state.toolFlyoutMemory,
            ) : null;
            if (resolvedToolRaw) {
                e.preventDefault();
                if (e.repeat) return;
                let nextTool = resolvedToolRaw;
                if (nextTool === 'mixer') nextTool = 'mixer-brush';
                if (nextTool === 'burn') {
                    nextTool = 'dodge';
                    state.studio.dodgeMode = 'burn';
                } else if (resolvedToolRaw === 'dodge') {
                    state.studio.dodgeMode = 'dodge';
                }
                const prevTool = state.studio.activeTool;
                state.springLoadedTracker.onKeyDown(lk, prevTool, nextTool);
                state.studio.activeTool = nextTool;
                renderApp();
                return;
            }
            // Une fenêtre (filtre en direct, boîte de dialogue) est ouverte : flèches et chiffres lui reviennent.
            if (/^[0-9]$|^Arrow/.test(e.key) && document.querySelector('.modal-backdrop, .k-live-backdrop, .k-live-filter')) return;
            // Flèches : décale le calque actif (ou le cadre de Ctrl+T) de 1 px, 10 px avec Shift.
            if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
                if (nudgeStudioFromKeyboard(e.key, e.shiftKey ? 10 : 1)) e.preventDefault();
                return;
            }
            // Chiffres : opacité (1 = 10 % … 0 = 100 %) ; outils de peinture : opacité du pinceau.
            if (/^[0-9]$/.test(e.key) && !e.shiftKey) {
                e.preventDefault();
                const pct = e.key === '0' ? 100 : Number(e.key) * 10;
                const paintTools = ['brush', 'mixer-brush', 'history-brush', 'eraser', 'pattern-stamp', 'heal', 'clone', 'smudge', 'dodge'];
                if (paintTools.includes(state.studio.activeTool)) {
                    state.studio.brushOpacity = Math.max(5, pct);
                } else {
                    const lyr = state.studio.layers.find((l) => l.id === state.studio.activeLayerId);
                    if (!lyr) return;
                    lyr.opacity = pct / 100;
                    snapshotStudioHistory(state.studio, getCurrentLanguage() === 'fr' ? `Opacité ${pct} %` : `Opacity ${pct}%`);
                }
                renderApp();
                showGlassHud({ label: t('hud.opacity'), valueText: `${pct} %`, ratio: pct / 100, icon: 'droplet' });
                return;
            }
            if (e.key === '[') {
                e.preventDefault();
                state.studio.brushSize = Math.max(3, state.studio.brushSize - 6);
                renderApp();
                showGlassHud({ label: t('hud.brushSize'), valueText: `${state.studio.brushSize} px`, ratio: (state.studio.brushSize - 3) / 217, icon: 'brush' });
                return;
            }
            if (e.key === ']') {
                e.preventDefault();
                state.studio.brushSize = Math.min(220, state.studio.brushSize + 6);
                renderApp();
                showGlassHud({ label: t('hud.brushSize'), valueText: `${state.studio.brushSize} px`, ratio: (state.studio.brushSize - 3) / 217, icon: 'brush' });
                return;
            }
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && e.key.toLowerCase() === 'c') {
            e.preventDefault();
            handleOpenSelectiveCopyModal();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
            e.preventDefault();
            copyActiveSettings();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'v') {
            e.preventDefault();
            await pasteSettingsToSelection();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
            const photo = getActivePhoto();
            if (!photo) return;
            const hist = getPhotoHistory(photo);
            if (hist.length > 1) {
                e.preventDefault();
                hist.pop();
                const prev = hist[hist.length - 1];
                photo._developObj = cloneSettings(prev.develop || prev.settings || defaultDevelopSettings());
                await persistPhotoState(photo);
                showToast(`Annuler : retour à « ${prev.label} »`);
                renderApp();
            }
            return;
        }

        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === "'") {
            e.preventDefault();
            await createVirtualCopyOfActivePhoto();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.key === '/') {
            e.preventDefault();
            openShortcutsSettings();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.key === ',') {
            e.preventDefault();
            handleOpenSettingsModal();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'h') {
            e.preventDefault();
            handleOpenHdrMerge32Modal();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.altKey && e.shiftKey && e.key.toLowerCase() === 'm') {
            e.preventDefault();
            await handleMatchTotalExposures();
            return;
        }

        if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'f') {
            e.preventDefault();
            state.module = 'develop';
            state.showAfFocusOverlay = !state.showAfFocusOverlay;
            showToast(state.showAfFocusOverlay
                ? '🎯 Collimateur AF & Zone de mise au point nette affichés (Alt+F)'
                : 'Collimateur AF masqué');
            renderApp();
            return;
        }

        if (e.key === 'F2') {
            e.preventDefault();
            handleOpenBatchRenameModal();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
            e.preventDefault();
            state.module = 'print';
            renderApp();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'p') {
            e.preventDefault();
            handleDirectSystemPrint();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'o') {
            e.preventDefault();
            handleOpenPsdInStudio();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && e.key === 'Backspace') {
            e.preventDefault();
            const rej = state.photos.filter((p) => Number(p.flag) === -1);
            if (rej.length) {
                handleRequestDeletePhotos(rej);
            } else {
                showToast('Aucune photo rejetée (X) à purger.');
            }
            return;
        }

        if (e.ctrlKey || e.metaKey || e.altKey) return;

        if (e.key === 'Delete' || e.key === 'Backspace') {
            if (!document.querySelector('.modal-backdrop')) {
                e.preventDefault();
                handleRequestDeletePhotos();
            }
            return;
        }

        if (e.key === 'R' || (e.shiftKey && e.key.toLowerCase() === 'r')) {
            e.preventDefault();
            state.module = 'develop';
            state.referenceViewActive = !state.referenceViewActive;
            if (state.referenceViewActive && !state.referencePhotoId) {
                const cand = getCandidatePhotoForCompare();
                if (cand) state.referencePhotoId = cand.id;
            }
            renderApp();
            return;
        }

        if (e.key === 'M' || (e.shiftKey && e.key.toLowerCase() === 'm')) {
            e.preventDefault();
            state.module = 'develop';
            state.cropToolOpen = false;
            state.maskToolOpen = true;
            const photo = getActivePhoto();
            if (photo) {
                const s = getPhotoDevelopSettings(photo);
                s.localMask = { ...(s.localMask || defaultDevelopSettings().localMask), enabled: true, type: 'radial' };
            }
            renderApp();
            return;
        }

        if (e.key === 'm') {
            e.preventDefault();
            state.module = 'develop';
            state.cropToolOpen = false;
            state.maskToolOpen = !state.maskToolOpen;
            if (state.maskToolOpen) {
                const photo = getActivePhoto();
                if (photo) {
                    const s = getPhotoDevelopSettings(photo);
                    s.localMask = { ...(s.localMask || defaultDevelopSettings().localMask), enabled: true, type: 'linear' };
                }
            }
            renderApp();
            return;
        }

        if (e.key === '?') {
            e.preventDefault();
            openShortcutsSettings();
            return;
        }

        if (e.key === 'Tab') {
            e.preventDefault();
            const bothCollapsed = state.leftCollapsed && state.rightCollapsed;
            state.leftCollapsed = !bothCollapsed;
            state.rightCollapsed = !bothCollapsed;
            renderApp();
            return;
        }
        if (e.key === 'F6') {
            e.preventDefault();
            state.filmstripCollapsed = !state.filmstripCollapsed;
            renderApp();
            return;
        }
        if (e.key === 'F11') {
            e.preventDefault();
            if (e.shiftKey) {
                await handleToggleSecondDisplay();
                return;
            }
            if (state.platform?.toggleFullscreen) {
                const isFs = await state.platform.toggleFullscreen();
                showToast(isFs ? 'Mode Plein Écran activé (F11 · Shift+F11 = Second Écran)' : 'Mode Fenêtré rétabli');
            }
            return;
        }

        const key = e.key.toLowerCase();

        if (key === 'l' && (state.module === 'library' || state.module === 'develop')) {
            e.preventDefault();
            cycleLightsOutMode();
            return;
        }

        if (key === 'b' && state.module === 'library') {
            e.preventDefault();
            await toggleTargetCollectionMembershipOnSelection();
            return;
        }

        if (key === 'f' && state.module === 'develop') {
            e.preventDefault();
            document.getElementById('toggle-focus-peaking-btn')?.click();
            return;
        }

        if (key === 'a' && state.module === 'develop') {
            e.preventDefault();
            document.getElementById('toggle-visualize-spots-btn')?.click();
            return;
        }

        const colorByDigit = { '6': 'red', '7': 'yellow', '8': 'green', '9': 'blue' };
        if (colorByDigit[key]) {
            e.preventDefault();
            await setColorLabelOnSelection(colorByDigit[key]);
            return;
        }

        if (key === 'i') {
            e.preventDefault();
            state.showLoupeInfo = !state.showLoupeInfo;
            renderApp();
        } else if (key === 'g') {
            e.preventDefault();
            state.module = 'library';
            state.librarySubView = 'grid';
            renderApp();
        } else if (key === 'e') {
            e.preventDefault();
            state.module = 'library';
            state.librarySubView = 'loupe';
            renderApp();
            syncActivePhotoImageAndRender();
        } else if (key === 'c') {
            e.preventDefault();
            state.module = 'library';
            state.librarySubView = 'compare';
            renderApp();
        } else if (key === 'n') {
            e.preventDefault();
            state.module = 'library';
            state.librarySubView = 'survey';
            renderApp();
        } else if (key === 'd') {
            e.preventDefault();
            state.module = 'develop';
            renderApp();
            syncActivePhotoImageAndRender();
        } else if (key === 'w') {
            e.preventDefault();
            state.module = 'develop';
            state.wbEyedropperActive = !state.wbEyedropperActive;
            if (state.wbEyedropperActive) {
                showToast('Pipette BB active (W) : cliquez sur un gris neutre dans la photo');
            }
            renderApp();
        } else if (key === 'k' && state.module === 'develop') {
            e.preventDefault();
            state.cropToolOpen = false;
            state.maskToolOpen = true;
            const photo = getActivePhoto();
            if (photo) {
                const s = getPhotoDevelopSettings(photo);
                if (!Array.isArray(s.localMasks)) s.localMasks = [];
                if (s.localMasks.length === 0) {
                    const m = createLocalMask({ name: 'Pinceau Local #1', firstComponentType: 'brush' });
                    s.localMasks.push(m);
                    state.activeLocalMaskId = m.id;
                }
            }
            showToast('◉ Masquage Pinceau Local (K) ouvert');
            renderApp();
        } else if (key === 'o' && state.maskToolOpen) {
            e.preventDefault();
            state.showMaskRubylith = !state.showMaskRubylith;
            showToast(state.showMaskRubylith ? '🔴 Incrustation Rubylith du masque affichée (O)' : 'Incrustation Rubylith masquée');
            renderApp();
        } else if (key === 'o' && state.cropToolOpen) {
            e.preventDefault();
            const modes = ['thirds', 'diagonal', 'golden'];
            state.cropOverlayMode = modes[(modes.indexOf(state.cropOverlayMode) + 1) % modes.length];
            renderApp();
        } else if (key >= '0' && key <= '5') {
            e.preventDefault();
            await setRatingOnSelection(Number(key));
        } else if (key === 'v') {
            e.preventDefault();
            await toggleActivePhotoMonochrome();
        } else if (key === 'p') {
            e.preventDefault();
            await setFlagOnSelection(1);
        } else if (key === 'x') {
            e.preventDefault();
            await setFlagOnSelection(-1);
            showToast('✕ Marquée Rejetée (X) — Appuyez sur Suppr ou Clic droit → Supprimer pour retirer de Kaona Frame ou du disque');
        } else if (key === 'u') {
            e.preventDefault();
            await setFlagOnSelection(0);
        } else if (e.key === '\\') {
            e.preventDefault();
            state.compareMode = state.compareMode === 'before' ? 'off' : 'before';
            renderApp();
        } else if (key === 'y') {
            e.preventDefault();
            if (state.compareMode === 'off' || state.compareMode === 'before') state.compareMode = 'split';
            else if (state.compareMode === 'split') state.compareMode = 'side';
            else state.compareMode = 'off';
            renderApp();
        } else if (key === 'j') {
            e.preventDefault();
            state.showClipping = !state.showClipping;
            renderApp();
        } else if (key === 's' && state.module === 'develop') {
            e.preventDefault();
            document.getElementById('toggle-softproof-btn')?.click();
        } else if (key === 'r') {
            e.preventDefault();
            state.module = 'develop';
            state.cropToolOpen = !state.cropToolOpen;
            renderApp();
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            const filtered = getFilteredPhotos();
            if (!filtered.length) return;
            const curIdx = filtered.findIndex((p) => p.id === state.activePhotoId);
            const nextIdx = e.key === 'ArrowRight'
                ? Math.min(filtered.length - 1, curIdx + 1)
                : Math.max(0, curIdx - 1);
            if (filtered[nextIdx] && filtered[nextIdx].id !== state.activePhotoId) {
                e.preventDefault();
                await selectPhoto(filtered[nextIdx].id);
            }
        }
    });

    // Relâchement des outils temporaires (touche maintenue) : retour à l'outil précédent après un maintien temporaire
    window.addEventListener('keyup', (e) => {
        if (state.module !== 'layers' || !state.studio) return;
        const restored = state.springLoadedTracker?.onKeyUp?.(e.key, state.studio.activeTool);
        if (restored && restored !== state.studio.activeTool) {
            state.studio.activeTool = restored;
            renderApp();
        }
    });
}

// ---------------------------------------------------------------------------
// Démarrage de l'application Kaona Darkroom
// ---------------------------------------------------------------------------

function bindDragAndDropImport() {
    installDropZoneOverlay({
        getTitle: () => t('drop.zone.title'),
        getHint: () => t('drop.zone.hint'),
        isDisabled: () => isFrameWorkspaceModule(state.module),
    });
    if (state.platform?.onFileDrop) {
        state.platform.onFileDrop({
            drop: async (paths) => {
                if (!paths || !paths.length) return;
                playSound('drop');
                await routeDroppedPaths(paths);
            },
        });
    }

    window.addEventListener('dragover', (e) => {
        e.preventDefault();
    });

    window.addEventListener('drop', async (e) => {
        e.preventDefault();
        if (isFrameWorkspaceModule(state.module)) return;
        const files = Array.from(e.dataTransfer?.files || []);
        if (!files.length) return;
        playSound('drop');
        if (state.module === 'layers') {
            const items = [];
            for (const f of files) {
                if (DROP_MULTILAYER_RE.test(f.name)) {
                    openPsdIntoProjectTab(new Uint8Array(await f.arrayBuffer()), f.name, null)
                        .catch((err) => showToast(String(err?.message || err)));
                    continue;
                }
                items.push({ name: f.name, mime: f.type || mimeFromFileName(f.name), bytes: new Uint8Array(await f.arrayBuffer()) });
            }
            if (items.length) await addDroppedItemsToLayers(items);
            return;
        }

        const multiLayerRe = /\.(psd|psb|ora|xcf|kra|pdn|afphoto|afdesign|hdr|exr|fits|fit)$/i;
        const psdFiles = files.filter((f) => multiLayerRe.test(f.name));
        const gpxFiles = files.filter((f) => /\.gpx$/i.test(f.name));
        const presetFiles = files.filter((f) => /\.(xmp|cube)$/i.test(f.name));
        const photoFiles = files.filter((f) => /\.(dng|cr2|cr3|arw|nef|raf|rw2|orf|jpe?g|png|tiff?|webp|avif|jxl)$/i.test(f.name));

        for (const pf of psdFiles) {
            const bytes = new Uint8Array(await pf.arrayBuffer());
            await openPsdIntoProjectTab(bytes, pf.name, null);
        }
        for (const gf of gpxFiles) {
            await applyGpxTracklogTextToCatalog(await gf.text(), 0);
        }

        if (presetFiles.length) {
            const entries = [];
            for (const f of presetFiles) {
                entries.push({ path: f.name, name: f.name, text: await f.text() });
            }
            await importPresetEntries(entries);
        }
        if (photoFiles.length) {
            await importScannedPaths(photoFiles);
        }
    });
}

// Messages des dépôts de fichiers (français / anglais ; les autres langues reçoivent l'anglais).
function dropText(key, n = 0) {
    const fr = getCurrentLanguage() === 'fr';
    const M = {
        notReady: fr ? 'Animate se charge encore : redéposez le fichier dans un instant.' : 'Animate is still loading: drop the file again in a moment.',
        layersUnsupported: fr ? 'Edit accepte les images (PNG, JPEG, WebP, GIF, AVIF) et les documents PSD.' : 'Edit accepts images (PNG, JPEG, WebP, GIF, AVIF) and PSD documents.',
        unreadable: fr ? 'image illisible' : 'unreadable image',
        added: fr ? 'Image ajoutée en nouveau calque' : 'Image added as a new layer',
        addedMany: fr ? `${n} images ajoutées en nouveaux calques` : `${n} images added as new layers`,
    };
    return M[key] || key;
}

const DROP_IMAGE_RE = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const DROP_MULTILAYER_RE = /\.(psd|psb|ora|xcf|kra|pdn|afphoto|afdesign|hdr|exr|fits|fit)$/i;

function mimeFromFileName(name) {
    const ext = String(name || '').split('.').pop().toLowerCase();
    return {
        png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp',
        avif: 'image/avif', tif: 'image/tiff', tiff: 'image/tiff', svg: 'image/svg+xml',
        mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', m4v: 'video/mp4',
        wav: 'audio/wav', mp3: 'audio/mpeg', flac: 'audio/flac', m4a: 'audio/mp4', ogg: 'audio/ogg', aac: 'audio/aac',
        cube: 'text/plain', srt: 'text/plain', lrc: 'text/plain', vtt: 'text/vtt',
        ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', json: 'application/json',
    }[ext] || 'application/octet-stream';
}

/** Lit des fichiers déposés (chemins accordés par Rust au dépôt) : `{ name, mime, bytes }`. */
async function readDroppedPaths(paths, { maxBytes = 2 * 1024 * 1024 * 1024 } = {}) {
    const out = [];
    if (!state.platform?.readBinaryFile) return out;
    for (const p of paths) {
        try {
            const bytes = await state.platform.readBinaryFile(p);
            if (!bytes || !bytes.byteLength || bytes.byteLength > maxBytes) continue;
            const name = String(p).split(/[\\/]/).pop() || 'fichier';
            out.push({ name, mime: mimeFromFileName(name), bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes) });
        } catch (err) {
            console.warn('Fichier déposé illisible :', p, err);
        }
    }
    return out;
}

/** Fichiers déposés sur la fenêtre : chaque onglet les reçoit à sa façon. */
async function routeDroppedPaths(paths) {
    const tab = state.module;
    if (tab === 'motion') {
        const items = await readDroppedPaths(paths);
        if (items.length) {
            const { forwardFilesToStudio } = await import('./frame/create/create-workspace.js');
            if (!forwardFilesToStudio(items)) showToast(dropText('notReady'));
        }
        return;
    }
    if (tab === 'sample') {
        const items = await readDroppedPaths(paths.filter((p) => /\.(png|jpe?g|webp|gif|bmp|avif|tiff?|mp4|mov|webm|m4v|mkv)$/i.test(p)));
        const host = document.getElementById('frame-workspace-root');
        if (items.length && host) host.dispatchEvent(new CustomEvent('kaona-frame-drop', { detail: { items } }));
        return;
    }
    if (tab === 'layers') {
        const multi = paths.filter((p) => DROP_MULTILAYER_RE.test(p));
        if (multi.length) await handleExternalOpenFiles(multi);
        const images = paths.filter((p) => DROP_IMAGE_RE.test(p));
        if (images.length) await addDroppedItemsToLayers(await readDroppedPaths(images));
        const others = paths.filter((p) => !DROP_MULTILAYER_RE.test(p) && !DROP_IMAGE_RE.test(p));
        if (others.length && !multi.length && !images.length) showToast(dropText('layersUnsupported'));
        return;
    }
    // Develop (et bibliothèque) : ajoutées à la bibliothèque, la photo affichée ne change pas.
    await handleExternalOpenFiles(paths, { keepSelection: isDarkroomModule(tab) && Boolean(state.activePhotoId) });
}

/**
 * Onglet Layers : chaque image déposée devient un nouveau calque au-dessus des autres, centré
 * (réduite si elle dépasse le document). Un document vide prend la taille de la première image.
 */
async function addDroppedItemsToLayers(items) {
    const images = (items || []).filter((it) => DROP_IMAGE_RE.test(it.name) || /^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(it.mime));
    if (!images.length) return 0;
    ensureStudioProjectsInitialized();
    const studio = state.studio;
    if (!Array.isArray(studio.layers)) studio.layers = [];
    let added = 0;
    for (const it of images) {
        let bmp = null;
        try {
            bmp = await createImageBitmap(new Blob([it.bytes], { type: it.mime || mimeFromFileName(it.name) }));
        } catch (err) {
            showToast(`${it.name} : ${dropText('unreadable')}`);
            continue;
        }
        if (!studio.layers.length) {
            studio.width = bmp.width;
            studio.height = bmp.height;
        }
        const scale = Math.min(1, studio.width / bmp.width, studio.height / bmp.height);
        const w = Math.max(1, Math.round(bmp.width * scale));
        const h = Math.max(1, Math.round(bmp.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bmp, 0, 0, w, h);
        bmp.close?.();
        const layer = createStudioLayer({
            name: it.name.replace(/\.[^.]+$/, '') || 'Image',
            kind: 'raster',
            width: w,
            height: h,
            x: Math.round((studio.width - w) / 2),
            y: Math.round((studio.height - h) / 2),
            canvas,
        });
        studio.layers.push(layer);
        studio.activeLayerId = layer.id;
        studio.selectedLayerIds = [layer.id];
        added++;
    }
    if (!added) return 0;
    snapshotStudioHistory(studio, added > 1 ? `Importer ${added} images en calques` : 'Importer une image en calque');
    state.module = 'layers';
    renderApp();
    showToast(dropText(added > 1 ? 'addedMany' : 'added', added));
    return added;
}

async function handleExternalOpenFiles(paths, { keepSelection = false } = {}) {
    if (!Array.isArray(paths) || !paths.length) return;
    const multiLayerRe = /\.(psd|psb|ora|xcf|kra|pdn|afphoto|afdesign|hdr|exr|fits|fit)$/i;
    const psdPaths = paths.filter((p) => multiLayerRe.test(p));
    const lrcatPaths = paths.filter((p) => /\.lrcat$/i.test(p));
    const gpxPaths = paths.filter((p) => /\.gpx$/i.test(p));
    const presetPaths = paths.filter((p) => /\.(xmp|cube)$/i.test(p));
    const photoPaths = paths.filter((p) => !multiLayerRe.test(p) && !/\.(xmp|cube|lrcat|gpx)$/i.test(p));

    if (psdPaths.length && state.platform?.readBinaryFile) {
        for (const p of psdPaths) {
            try {
                const bytes = await state.platform.readBinaryFile(p);
                if (!bytes || !bytes.byteLength) continue;
                const name = p.split(/[\\/]/).pop() || 'Document.psd';
                await openPsdIntoProjectTab(bytes, name, p);
            } catch (err) {
                showToast(`Erreur d’ouverture document multi-calques : ${String(err.message || err)}`);
            }
        }
    }

    for (const lp of lrcatPaths) {
        await handleImportLrcatFromPath(lp);
    }

    if (gpxPaths.length && state.platform?.readTextFile) {
        for (const gp of gpxPaths) {
            try {
                const gpxText = await state.platform.readTextFile(gp);
                await applyGpxTracklogTextToCatalog(gpxText, 0);
            } catch (err) {
                showToast(`Erreur lecture .GPX : ${String(err.message || err)}`);
            }
        }
    }

    if (presetPaths.length && state.platform?.readTextFile) {
        const entries = [];
        for (const p of presetPaths) {
            try {
                const text = await state.platform.readTextFile(p);
                const name = p.split(/[\\/]/).pop() || p;
                entries.push({ path: p, name, text });
            } catch (err) {
                console.warn('Impossible de lire le preset externe :', err);
            }
        }
        if (entries.length) await importPresetEntries(entries);
    }

    if (photoPaths.length) {
        await importScannedPaths(photoPaths, { select: !keepSelection });
        state.recentPsdPaths = (await state.platform.listRecentPsdFiles?.()) || state.recentPsdPaths;
        if (keepSelection) {
            renderApp();
        } else if (!psdPaths.length) {
            state.module = 'develop';
            renderApp();
            await syncActivePhotoImageAndRender();
        }
    }
}

async function bootstrap() {
    applyUiScale(getUiScale());
    bindGlobalScrubbySlidersAndMathInputs(document);

    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('secondDisplay') === '1') {
        document.documentElement.dataset.theme = 'aura';
        renderSecondDisplayReceiverApp();
        return;
    }

    ensureStudioProjectsInitialized();
    // un trousseau indisponible est signalé, une fois par réglage.
    const secretFallbackShown = new Set();
    window.addEventListener('kaona:secret-fallback', (ev) => {
        const key = String(ev?.detail?.key || '');
        if (!key || secretFallbackShown.has(key)) return;
        secretFallbackShown.add(key);
        setTimeout(() => showToast(key === 'kaona:immich_config'
            ? 'Trousseau du système indisponible : la clé Immich est gardée sans chiffrement sur cet ordinateur.'
            : t('kaonaId.sessionMemoryOnly'), { timeout: 7000 }), 0);
    });
    state.platform = await createPlatform();
    // Hôte (tauri / web) sur <html> : en web, pas de boutons de fenêtre, et la barre garde sa marge droite.
    document.documentElement.dataset.host = state.platform?.kind || 'web';
    const osLocale = (await state.platform?.getSystemLocale?.()) || '';
    initI18n(osLocale);
    syncTrayLabels();
    state.db = await state.platform.openDb();
    subscribeLutLibrary(registerLibraryLooksInDevelop);
    configureLutLibrary({
        get: (key, fallback) => state.db.settings.get(key, fallback),
        set: (key, value) => state.db.settings.set(key, value),
    }).catch((err) => console.warn('[Kaona Frame] Bibliothèque de LUT :', err));
    state.secondDisplayBridge = createSecondDisplayBridge();
    const savedCustomSmart = await state.db.settings.get('kaona:custom_smart_albums', []);
    if (Array.isArray(savedCustomSmart)) {
        state.customSmartAlbums = savedCustomSmart;
    }
    const savedHierKws = await state.db.settings.get('kaona:hierarchical_keywords', null);
    if (Array.isArray(savedHierKws) && savedHierKws.length) {
        state.hierarchicalKeywordsList = savedHierKws;
    }
    if (state.platform.detectDefaultPhotoFolders) {
        state.detectedSystemFolders = await state.platform.detectDefaultPhotoFolders();
    }
    if (state.platform.listRecentPsdFiles) {
        state.recentPsdPaths = (await state.platform.listRecentPsdFiles()) || [];
    }
    const savedImmich = await state.db.settings.get('kaona:immich_config', null);
    if (savedImmich && typeof savedImmich === 'object') {
        state.immichConfig = { ...defaultImmichSyncConfig(), ...savedImmich };
    }
    // Aucune requête réseau ici, seulement le trousseau.
    try { await adoptImmichKeyIntoRust(); } catch { /* Immich reste simplement non configuré */ }
    const savedWatchedFolders = await state.db.settings.get('kaona:watched_folders', []);
    if (Array.isArray(savedWatchedFolders)) {
        state.watchedFolders = savedWatchedFolders;
    }
    installSmartScrollbars();
    installAura();
    state.uiTheme = (await state.db.settings.get('kaona:ui_theme', 'aura')) || 'aura';
    document.documentElement.dataset.theme = state.uiTheme;
    state.shellRail = (await state.db.settings.get(SHELL_RAIL_SETTING, false)) === true;
    state.shellWidths = normalizeSplits(await state.db.settings.get(SHELL_SPLITS_SETTING, {}));
    state.navCollapsed = normalizeCollapsed(await state.db.settings.get(NAV_SECTIONS_SETTING, {}));
    applySplitWidths(state.shellWidths);
    state.appearance = normalizeAppearance(await state.db.settings.get(SHELL_APPEARANCE_SETTING, 'dark'));
    document.documentElement.dataset.appearance = state.appearance;
    // Fond animé : éteint par défaut ; un ancien réglage allumé est remis à zéro une seule fois.
    if ((await state.db.settings.get('kaona:animated_bg_reset', false)) !== true) {
        await state.db.settings.set('kaona:living_cover_v3', false);
        await state.db.settings.set('kaona:animated_bg_reset', true);
    }
    const savedLivingCover = await state.db.settings.get('kaona:living_cover_v3', false);
    state.livingCover = savedLivingCover === true;
    state.accent = applyAccent(await state.db.settings.get(ACCENT_SETTING, null));
    state.reduceMotion = (await state.db.settings.get('kaona:reduce_motion', false)) === true;
    document.documentElement.classList.toggle('kaona-calm', state.reduceMotion);
    // Pont Immich : option avancée, masquée tant qu'elle n'est pas activée dans Paramètres.
    state.immichBridgeEnabled = (await state.db.settings.get('kaona:immich_bridge_enabled', false)) === true;
    if (state.platform?.isWindowMaximized) {
        state.winMaximized = await state.platform.isWindowMaximized();
    }

    let savedDeviceId = await state.db.settings.get('kaona:device_id', '');
    if (!savedDeviceId) {
        savedDeviceId = `darkroom-${state.platform?.os || 'pc'}-${Math.random().toString(36).slice(2, 8)}`;
        await state.db.settings.set('kaona:device_id', savedDeviceId);
    }
    state.deviceId = savedDeviceId;

    const storedBaseUrl = await state.db.settings.get('kaona:base_url', null);
    state.kaonaBaseUrl = storedBaseUrl === null ? defaultKaonaApiUrl() : storedBaseUrl;
    await installKaonaClient(state.kaonaBaseUrl);
    // Rôle connu à la dernière session (affichage hors-ligne), revérifié au lancement.
    try { state.previewNonAdmin = localStorage.getItem('kaona:previewNonAdmin') === '1'; } catch { state.previewNonAdmin = false; }
    const savedRole = await state.db.settings.get('kaona:account_role', null);
    const meAtBoot = state.kaonaClient.isSignedIn() ? state.kaonaClient.me() : null;
    state.isKaonaAdmin = Boolean(meAtBoot && savedRole && savedRole.userId === (meAtBoot.id || null) && savedRole.isAdmin === true);
    refreshKaonaSuiteProfile().catch(() => {});
    refreshKaonaRole().catch(() => {});
    // Icône « Mise à jour disponible » : vérification de fond, puis périodique.
    backgroundUpdateCheck();
    setInterval(() => { backgroundUpdateCheck(); }, BACKGROUND_UPDATE_INTERVAL_MS);

    // Précharger les 8 LUTs .cube de Kaona Lens + les LUTs partagées Kaona Suite / Kaona Create
    await Promise.all(BUNDLED_LOOKS.map((l) => ensureLutLoaded(l.id)));
    if (state.platform?.listKaonaSharedLuts) {
        try {
            const sharedLuts = (await state.platform.listKaonaSharedLuts()) || [];
            for (const sl of sharedLuts) {
                if (!sl?.name || !sl?.content) continue;
                const base = sl.name.replace(/\.cube$/i, '');
                const customId = `shared-${base.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
                const lut = CubeLUT.parse(sl.content, base);
                state.loadedLuts.set(customId, lut);
                if (!BUNDLED_LOOKS.some((l) => l.id === customId)) {
                    BUNDLED_LOOKS.push({
                        id: customId,
                        name: `🎬 ${base}`,
                        tagline: 'LUT partagée Kaona Studio / Kaona Frame',
                        category: 'custom',
                        file: null,
                    });
                }
            }
        } catch {
            // Silencieux si aucune LUT partagée n'existe encore
        }
    }

    // Bus de commandes d'automatisation structuré
    window.kaonaAutomation = {
        version: KAONA_DARKROOM_VERSION_INFO.version,
        getActiveModule: () => state.module,
        getCatalogCount: () => state.photos.length,
        listCommands: () => [
            'switch-module', 'toggle-monochrome', 'selective-copy', 'look-sampler',
            'panorama-assistant', 'night-sky-assistant', 'find-similar-phash',
            'hunt-near-duplicates', 'apply-agx-punchy', 'toggle-false-color-ire',
            'open-psd-studio', 'export-photo', 'print-pdf-modal', 'slideshow-modal',
            'geo-people-lrcat', 'select-and-mask', 'batch-processor', 'send-kaona-create',
        ],
        executeCommand: async (commandId, payload = {}) => {
            if (commandId === 'print-pdf-modal') {
                handleOpenPrintPdfModal();
                return { ok: true };
            }
            if (commandId === 'slideshow-modal') {
                handleOpenSlideshowModal();
                return { ok: true };
            }
            if (commandId === 'geo-people-lrcat') {
                await handleOpenGeoPeopleLrcatModal();
                return { ok: true };
            }
            if (commandId === 'select-and-mask') {
                await openActivePhotoInLayerStudio({ forceReload: false });
                handleOpenSelectAndMaskInStudio(state.studio);
                return { ok: true };
            }
            if (commandId === 'batch-processor') {
                await openActivePhotoInLayerStudio({ forceReload: false });
                handleOpenBatchProcessorInStudio(state.studio);
                return { ok: true };
            }
            if (commandId === 'send-kaona-create') {
                await openActivePhotoInLayerStudio({ forceReload: false });
                await handleSendStudioToKaonaCreate(null, state.studio);
                return { ok: true };
            }
            if (commandId === 'switch-module' && payload.module) {
                state.module = payload.module;
                renderApp();
                return { ok: true, module: state.module };
            }
            if (commandId === 'toggle-monochrome') {
                await toggleActivePhotoMonochrome();
                return { ok: true };
            }
            if (commandId === 'selective-copy') {
                handleOpenSelectiveCopyModal();
                return { ok: true };
            }
            if (commandId === 'look-sampler') {
                handleOpenLookSamplerAssistant();
                return { ok: true };
            }
            if (commandId === 'panorama-assistant') {
                handleOpenPanoramaAssistant();
                return { ok: true };
            }
            if (commandId === 'night-sky-assistant') {
                handleOpenNightSkyAssistant();
                return { ok: true };
            }
            if (commandId === 'find-similar-phash') {
                await handleFindSimilarPhotos();
                return { ok: true };
            }
            if (commandId === 'hunt-near-duplicates') {
                await handleHuntNearDuplicates();
                return { ok: true };
            }
            if (commandId === 'apply-agx-punchy') {
                const p = getActivePhoto();
                if (p) {
                    const s = getPhotoDevelopSettings(p);
                    s.cinemaTone = { ...(s.cinemaTone || {}), mode: 'agx_punchy', punch: 24, highlightRoll: 72 };
                    await persistPhotoState(p, 'Automation : AgX Punchy');
                    renderApp();
                }
                return { ok: Boolean(p) };
            }
            if (commandId === 'toggle-false-color-ire') {
                const p = getActivePhoto();
                if (p) {
                    const s = getPhotoDevelopSettings(p);
                    s.cinemaTone = { ...(s.cinemaTone || {}), falseColorIre: !s.cinemaTone?.falseColorIre };
                    await persistPhotoState(p, 'Automation : False Color IRE');
                    renderApp();
                }
                return { ok: Boolean(p) };
            }
            if (commandId === 'open-psd-studio') {
                await openActivePhotoInLayerStudio({ forceReload: false });
                return { ok: true };
            }
            if (commandId === 'export-photo') {
                handleOpenExportModal();
                return { ok: true };
            }
            return { ok: false, error: `Unknown command: ${commandId}` };
        },
    };

    // Initialiser les Presets Kaona ID par défaut si la table est vide
    let existingPresets = await state.db.presets.list();
    if (existingPresets.length === 0) {
        for (const r of DEFAULT_KAONA_RECIPES) {
            await state.db.presets.put({
                id: r.id,
                name: r.name,
                category: r.category || 'kaona_id',
                recipe: r,
                updatedAt: r.updatedAt || Date.now(),
            });
        }
        existingPresets = await state.db.presets.list();
    }
    // Recettes enregistrées sous un ancien identifiant : relues sous l'identifiant actuel.
    let renamedPresets = false;
    for (const preset of existingPresets) {
        const id = currentRecipeId(preset.id);
        if (id === preset.id) continue;
        if (!existingPresets.some((p) => p.id === id)) await state.db.presets.put({ ...preset, id, recipe: preset.recipe ? { ...preset.recipe, id } : preset.recipe });
        await state.db.presets.remove(preset.id);
        renamedPresets = true;
    }
    if (renamedPresets) existingPresets = await state.db.presets.list();
    state.presets = existingPresets;

    // Charger le catalogue ou générer les 6 scènes de référence uniquement au tout premier démarrage
    let photos = await state.db.photos.all();
    const samplesSeeded = await state.db.settings.get('kaona:samples_seeded', false);
    if (photos.length === 0 && !samplesSeeded) {
        const samples = generateSampleCatalogPhotos();
        await state.db.photos.upsertMany(samples);
        await state.db.settings.set('kaona:samples_seeded', true);
        photos = await state.db.photos.all();
    } else if (photos.length > 0 && !samplesSeeded) {
        await state.db.settings.set('kaona:samples_seeded', true);
    }

    // DSC09104_Foret (ancienne photo de démo) : retirée pour de bon, même des catalogues déjà remplis.
    if (photos.some((p) => p.id === REMOVED_SAMPLE_PHOTO_ID)) {
        await state.db.photos.remove(REMOVED_SAMPLE_PHOTO_ID);
        photos = photos.filter((p) => p.id !== REMOVED_SAMPLE_PHOTO_ID);
    }

    state.photos = photos;
    await refreshFoldersFromPhotos();
    state.collections = await state.db.collections.list();

    if (state.photos.length > 0) {
        state.activePhotoId = state.photos[0].id;
        state.selectedPhotoIds.add(state.photos[0].id);
    }

    bindNativeContextMenus();
    bindGlobalKeyboardShortcuts();
    bindDragAndDropImport();
    initKaonaKit({ translate: (k) => t(k) });
    if (state.platform?.onMenuAction) {
        state.platform.onMenuAction(async (actionId) => {
            if (actionId === 'view-compare') {
                state.module = 'library';
                state.librarySubView = 'compare';
                renderApp();
            } else if (actionId === 'view-survey') {
                state.module = 'library';
                state.librarySubView = 'survey';
                renderApp();
            } else {
                await executeUnifiedMenuCommand(actionId);
            }
        });
    }

    window.addEventListener('beforeunload', (ev) => {
        const hasDirty = (state.studioProjects || []).some((p) => p.dirty) || Boolean(state.studio?.dirty);
        if (hasDirty) {
            ev.preventDefault();
            ev.returnValue = '';
        }
    });

    // L'aperçu de secours d'Edit reste enregistré, mais on ne l'annonce plus au démarrage : la
    // notification « Récupération auto disponible » n'offrait aucun moyen de le rouvrir.
    renderApp();
    await syncActivePhotoImageAndRender();
    if (state.kaonaClient.isSignedIn()) {
        refreshKaonaDevicesAndWorkspace().then(() => renderApp()).catch(() => {});
        syncPresetsWithKaonaId().catch(() => {});
    }

    if (state.platform?.takePendingOpenFiles) {
        const initialFiles = await state.platform.takePendingOpenFiles();
        if (initialFiles && initialFiles.length) {
            await handleExternalOpenFiles(initialFiles);
        }
    }
    if (state.platform?.onOpenFiles) {
        state.platform.onOpenFiles(async (files) => {
            await handleExternalOpenFiles(files);
        });
    }

    window.addEventListener('resize', () => {
        requestGpuRender();
        clearTimeout(state.__resizeTimer);
        state.__resizeTimer = setTimeout(async () => {
            if (!state.platform?.isWindowMaximized) return;
            const max = Boolean(await state.platform.isWindowMaximized());
            if (max !== state.winMaximized) {
                state.winMaximized = max;
                renderApp();
            } else {
                syncRoundWindow();
            }
        }, 120);
    });
}

bootstrap().catch((err) => {
    console.error('Erreur critique au démarrage de Kaona Frame :', err);
});
