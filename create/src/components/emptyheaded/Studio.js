'use client';

/* eslint-disable @next/next/no-html-link-for-pages -- the studio and its
   library are entered and left by full page loads, on purpose: the studio
   holds a WebGL context, video decoders, an export worker, a live broadcast,
   all of which go cleanly with the page and not always with a client-side
   route change. */

// /visuals: a small live video compositor, in the spirit of the live VJ tools or
// TouchDesigner, first built for the "Empty-headed" artwork (and at
// /empty-headed until October 2026: the names kept in the browser and on
// the disk, below and in projectFolder.js and library.js, still say so, or
// the working copy, the drafts and the remembered files would be lost). The
// picture fills the screen; the tools float over it.
//
//   Calques  videos and images from the computer (never uploaded: they are
//            read where they are), plus generated gradients; stacked, with
//            opacity, blend mode, placement, speed. A layer's file can be
//            swapped for another (Remplacer…, or a file dropped on its row)
//            and the layer keeps everything else.
//   Effets   deformations, blurs, light, colour, texture, trails: on or off,
//            in any order, each with its own settings, period and mix.
//            Each layer has a colour, and each effect a chip per layer: an
//            effect works on the whole picture (every chip lit) or on the
//            layers whose chips are lit, before they are mixed.
//   Export   the whole loop as an MP4 (up to 4K 60 i/s), rendered in a
//            worker on the graphics card (export.worker.js).
//
// Keys: Space play/pause · H tools · F full screen · B compare (effects off)
//       Ctrl+Z / Ctrl+Shift+Z undo / redo.
// The project being worked on is kept in this browser's storage. Saved to
// the site's library (library.js), it gets its own address
// (/visuals?projet=<id>), every change is saved there a moment later, and
// /visuals/projets lists them all, each with a thumbnail of what the
// preview last showed; a .json file still works too. Undo reaches back to
// the opening of the page; Versions… beyond, to the states the site kept.
// The media never leave the computer: with a project folder
// (projectFolder.js) they are copied there and found again by name; without
// one, each video asks to be picked again. Diffuser streams the preview live
// to anyone holding the link (broadcast.js). Keys: Ctrl+S saves now.

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BLEND_MODES, createEngine, layerClipTimes, layerEffectiveSpeed, layerFade, layerSection } from './engine';
import { CATEGORIES, EFFECT_BY_TYPE, EFFECT_TYPES, effectivePeriod, newEffect } from './effects';
import {
    CODECS, EXPORT_CONTAINERS, EXPORT_CONTAINER_BY_ID, FORMATS, FORMAT_BY_ID, FPS_PRESETS, chooseDestination,
    exportSupported, probeCodecs, resolveCodec, resolveOutputFormat, resolveOutputFps, runExport, sanitizeDimension,
} from './exporter';
import {
    PROJECT_FILE, filePermission, filePickerSupported, folderPermission, folderSupported, forgetFile,
    handleFromFile, isAudioFileName, listMedia, makeDesktopFileHandle, pickAudioFiles, pickFolder,
    pickMediaFiles, readFromFolder, rememberFile, rememberedFile, rememberedFolder, smartLocateMedia,
    storeInFolder, writeText,
} from './projectFolder';
import { findLoopEnd } from './loopFinder';
import { startBroadcast } from './broadcast';
import {
    addDraft, canonical, canvasThumb, createProject, fetchProject, fetchVersion, listVersions, projectLink, readDoc, readDrafts,
    removeDraft, renameProject, saveProject, uploadThumb, versionThumbUrl, writeDoc,
} from './library';
import {
    AUDIO_REACTIVE_BANDS, GENERATOR_MODES, TRANSITION_TYPES, cloneVisualEffect, countEntityKeyframes, createAudioClip, createAudioTrack,
    formatTimecode, getEntityAudioMods, getTrackMatteModeIndex, hasActiveAudioClips, hasActiveAudioOrTriggerClips,
    hasEffectTimelineEdits, hasKeyframes, hasLayerTimelineEdits, isVisualLayerRendered, syncSegmentsToEntity,
} from './timeline';
import {
    computeAudioBandsTimeline, createRealtimeAudioController, decodeAudioFile, extractWaveformPeaks,
    getSharedAudioContext, sampleAudioBandsAt,
} from './audioEngine';
import { appendSignatureAudioChain, newAudioEffect, upgradeSavedAudioEffects } from './audioStudioEffects';
import TimelineDrawer from './TimelineDrawer';
import KaonaWindowBar from './KaonaWindowBar';
import LivePerformanceDock from './LivePerformanceDock';
import {
    STEM_DEFINITIONS, applyAutoStemAudioModToProject, encodeStereoWavBytes, separateAudioStems,
} from './stemSeparator';
import {
    DEFAULT_PERFORMANCE_PADS, commitRecordedAutomationToProject, parseMidiMessage,
    readStoredMidiBindings, writeStoredMidiBindings,
} from './livePerformance';
import { ColorWheelsPanel, KeyframeControls, AudioModPanel } from './StudioProControls';
import { AudioEffectsSidebarContent, AudioTracksSidebarContent, SidebarModeSwitch } from './AudioStudioSidebars';
import { BatchExportPopover, ZoneMaskInspector, ScopesMonitor } from './ScopesMonitor';
import {
    VISUAL_SIGNATURE_RECIPES, appendUserVisualRecipe, appendVisualSignatureRecipe, upgradeSavedEffect,
    computeScopeMetrics, deleteUserVisualRecipe, getUserVisualRecipes, saveUserVisualRecipe,
} from './visualRecipes';
import { getKaonaSession, initKaonaSession } from './kaonaAccount';
import { getBcp47Locale, getEffectiveLang, trLabel as trStaticLabel, tx as txStatic, useI18n } from './i18n';
import {
    CanvasStageGizmo, EffectBrowserPopover, SafeZonesStageOverlay,
} from './StudioCommandModals';
import { SAFE_ZONE_PRESETS } from './canvasTransformEngine';
import {
    clearDraftRecoverySnapshots,
    listDraftRecoverySnapshots,
    loadDraftFromStore,
    restoreDraftRecoverySnapshot,
    saveDraftToStore,
} from './draftPersistence';
import { parseCubeFileText } from './lutParser';
import { normalizeCamera25D } from './camera25d';
import { parseSubtitlesText } from './lyricsEngine';
import { computeVisualizerTextureBytes } from './visualizerEngine';
import { createLiveSourceManager } from './liveSourceManager';
import {
    Camera25DPanel,
    LayerCompositingAndTimePanel,
    LiveLayerInspector,
    LyricsInspectorPanel,
    VisualizerInspectorPanel,
} from './StudioV17Panels';
import {
    MODEL3D_PRIMITIVES,
    isModel3DFileName,
    parseModel3DFileBytes,
} from './model3dEngine';
import {
    GradientPalettePresetsStrip,
    LayerMatteAndRotoPanel,
    LayerMotionAndCameraShakePanel,
    Model3DLayerInspector,
    RotoCanvasStageOverlay,
    SeamlessLoopForgerPanel,
} from './StudioV18Panels';
import {
    ColorMatchLutControls,
    DepthParallaxControls,
    PaletteHarmonyPopover,
    VariationsExplorerModal,
    applyPaletteToProject,
} from './StudioV20Panels';
import { extractAudioFromVideoFile, probeVideoHasAudio } from './videoAudioExtractor';
import {
    collectProjectFontPayloads,
    hydratePersistedCustomFonts,
    registerCustomFontBytes,
    registerCustomFontFile,
} from './fontManager';
import { applySplitScreenLayoutToLayers } from './splitScreenPresets';
import { copyEffectsToClipboard, getEffectsFromClipboard } from './effectThumbnails';
import {
    classifyStudioDroppedFile,
    isKaonaArchiveFileName,
    isZipMagicBytes,
    packKaonaProjectArchiveBlob,
    unpackKaonaProjectArchive,
} from './projectArchive';
import { smartReframeProject } from './smartReframe';
import { flashElements, installStudioSounds, mirrorParentGuards, revealNewRows, startExportConfirm } from './kaonaKit.js';
import {
    FontPickerControl,
    LayerFramingAndCropPanel,
    ProTitleStyleControls,
    SmartReframePopover,
    SplitCompareStageOverlay,
    VideoNativeAudioStrip,
} from './StudioV19Panels';
import { DETECTION_DEFAULTS, DETECTION_MAX_COUNT } from './detectionEngine.js';
import MotionTemplateGallery from './MotionTemplateGallery.js';
import NodeGraphOverlay from './NodeGraphOverlay.js';
import { TEMPLATE_BY_ID, buildTemplateProject, isUntouchedDefaultProject } from './motionTemplates.js';
import { IS_FRAME_EMBED, publicAsset } from './frameEmbed.js';
import { StudioIcon } from './StudioIcon.js';

// Lazy-loaded heavy modals (Chantier #6 — Faster initial Studio boot & lower idle JS parse cost)
const SettingsModal = lazy(() => import('./SettingsModal'));
const BugReportModal = lazy(() => import('./BugReportModal'));
const CommandPaletteModal = lazy(() => import('./StudioCommandModals').then((m) => ({ default: m.CommandPaletteModal })));
const ShortcutsGuideModal = lazy(() => import('./StudioCommandModals').then((m) => ({ default: m.ShortcutsGuideModal })));
const LiveSourcePickerModal = lazy(() => import('./StudioV17Panels').then((m) => ({ default: m.LiveSourcePickerModal })));
const AutoCutMagicModal = lazy(() => import('./StudioV18Panels').then((m) => ({ default: m.AutoCutMagicModal })));
const AutoCaptionsModal = lazy(() => import('./StudioV19Panels').then((m) => ({ default: m.AutoCaptionsModal })));

const STORAGE_KEY = 'empty-headed-project-v1';

// Where the working copy stands with the library, as the top bar says it.
const SAVE_STYLE = {
    local: 'text-white/40',
    saving: 'text-white/50',
    saved: 'text-emerald-300/80',
    dirty: 'text-white/50',
    error: 'text-amber-300',
    login: 'text-amber-300',
    conflict: 'text-amber-300',
    missing: 'text-amber-300',
};

const dateName = (bcp47) => {
    const loc = bcp47 || getBcp47Locale(getEffectiveLang());
    const stamp = new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date());
    return `${txStatic('Projet du', 'Project')} ${stamp}`;
};
const versionDate = (iso, bcp47) => {
    const loc = bcp47 || getBcp47Locale(getEffectiveLang());
    const d = new Date(iso);
    const year = d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {};
    return new Intl.DateTimeFormat(loc, { weekday: 'short', day: 'numeric', month: 'short', ...year, hour: '2-digit', minute: '2-digit' }).format(d);
};
const ago = (iso) => {
    const s = (Date.now() - Date.parse(iso)) / 1000;
    if (s < 90) return txStatic('à l’instant', 'just now');
    if (s < 3600) return txStatic(`il y a ${Math.round(s / 60)} min`, `${Math.round(s / 60)}m ago`);
    if (s < 36 * 3600) return txStatic(`il y a ${Math.round(s / 3600)} h`, `${Math.round(s / 3600)}h ago`);
    return txStatic(`il y a ${Math.round(s / 86400)} j`, `${Math.round(s / 86400)}d ago`);
};
const fileSlug = (name) => (name || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
const uid = (p) => `${p}-${Math.random().toString(36).slice(2, 9)}`;

const BLEND_LABELS = {
    normal: 'Normal', add: 'Addition', screen: 'Écran', multiply: 'Produit', overlay: 'Incrustation',
    softlight: 'Lumière douce', hardlight: 'Lumière crue', dodge: 'Densité couleur −', burn: 'Densité couleur +',
    linearburn: 'Densité linéaire +', subtract: 'Soustraction', divide: 'Division', difference: 'Différence',
    exclusion: 'Exclusion', lighten: 'Éclaircir', darken: 'Assombrir', hue: 'Teinte', saturation: 'Saturation',
    color: 'Couleur', luminosity: 'Luminosité',
};
const PLAY_MODES = [
    { value: 'loop', label: 'En boucle (coupe franche)' },
    { value: 'crossfade', label: 'Boucle fondue (sans raccord)' },
    { value: 'bounce', label: 'Aller-retour (aperçu saccadé)' },
];

const LOOP_PRESETS = [
    { s: 10, label: '10 s' }, { s: 30, label: '30 s' }, { s: 60, label: '1 min' }, { s: 120, label: '2 min' }, { s: 300, label: '5 min' },
];
const PREVIEW_SIZES = [
    // As many pixels as the screen shows (capped at the output's): a 1080
    // preview stretched over a larger window looked softer than the video.
    { id: 'screen', label: 'Aperçu net (taille de l’écran)', long: 'screen' },
    { id: 'draft', label: 'Aperçu léger (720)', long: 720 },
    { id: 'normal', label: 'Aperçu (1080)', long: 1080 },
    { id: 'full', label: 'Pleine résolution', long: Infinity },
];
const LAYER_DEFAULTS = { opacity: 1, scale: 1, rotation: 0, x: 0, y: 0, speed: 1, offset: 0, period: 20, keyLow: 0.08, keySoft: 0.15 };

// The layers' colours, in the order new layers take them (the first one
// no other layer has). An effect's chips use them (engine.js: effect.layers).
const LAYER_COLORS = [
    { hex: '#fb923c', name: 'orange' }, { hex: '#60a5fa', name: 'bleu' }, { hex: '#4ade80', name: 'vert' },
    { hex: '#f472b6', name: 'rose' }, { hex: '#facc15', name: 'jaune' }, { hex: '#a78bfa', name: 'violet' },
    { hex: '#22d3ee', name: 'cyan' }, { hex: '#f87171', name: 'rouge' }, { hex: '#a3e635', name: 'anis' },
    { hex: '#e5e7eb', name: 'gris' },
];

// A colour for every layer without one (new layers, older projects).
function withLayerColors(project) {
    if (project.layers.every((l) => l.color)) return project;
    const used = new Set(project.layers.map((l) => l.color).filter(Boolean));
    const layers = project.layers.map((l, i) => {
        if (l.color) return l;
        const color = (LAYER_COLORS.find((c) => !used.has(c.hex)) || LAYER_COLORS[i % LAYER_COLORS.length]).hex;
        used.add(color);
        return { ...l, color };
    });
    return { ...project, layers };
}

const isProceduralLayer = (l) =>
    l.kind === 'gradient'
    || l.kind === 'solid'
    || l.kind === 'particles'
    || l.kind === 'generator'
    || l.kind === 'lyrics'
    || l.kind === 'detection'
    || l.kind === 'live'
    || (l.kind === 'visualizer' && !l.file)
    || (l.kind === 'model3d' && !l.file);

const cleanMediaName = (name) => (!name || typeof name !== 'string' ? '' : name.replace(/^.*[\\\/]/, '').trim());

const PARTICLE_LAYER_MODES = [
    { value: 0, label: 'Poussières d’objectif (Real Lens Dust)' },
    { value: 1, label: 'Bokeh & Auras Lumineuses (Orbs)' },
    { value: 2, label: 'Fluide & Fumée (Curl Noise)' },
    { value: 3, label: 'Champ de Vecteurs (Lignes de flux)' },
    { value: 4, label: 'Braises & Poussière d’Étoiles' },
    { value: 5, label: 'Constellations & Bokeh Eco-GPU (Plexus)' },
];

const FONT_OPTIONS = [
    { value: 'Inter, system-ui, sans-serif', label: 'Inter / Sans-serif' },
    { value: 'Georgia, "Times New Roman", serif', label: 'Serif éditorial' },
    { value: '"JetBrains Mono", "Fira Code", monospace', label: 'Monospace technique' },
    { value: 'Impact, "Arial Black", sans-serif', label: 'Display condensé' },
];

function gradientLayer() {
    return {
        id: uid('layer'), kind: 'gradient', name: 'Dégradé', visible: true, opacity: 1, blend: 'normal',
        scale: 1, rotation: 0, x: 0, y: 0, fit: 'cover', edge: 'mirror', period: 20,
        colors: ['#1b0f3a', '#7c3aed', '#f472b6'],
    };
}

function generatorLayer(modeId = 'plasma') {
    const mode = GENERATOR_MODES.find((m) => m.id === modeId) || GENERATOR_MODES[0];
    return {
        id: uid('layer'),
        kind: 'generator',
        name: mode ? trStaticLabel(mode.label).split(' (')[0] : 'Synthé GPU',
        visible: true,
        opacity: 1,
        blend: 'normal',
        scale: 1,
        rotation: 0,
        x: 0,
        y: 0,
        fit: 'cover',
        edge: 'mirror',
        period: 16,
        generatorMode: mode ? mode.id : 'plasma',
        generatorComplexity: 1.0,
        generatorSpeed: 1.0,
        generatorAudio: 0.85,
        colors: ['#7c3aed', '#22d3ee', '#f472b6'],
        text: 'KAONA CREATE',
        subtext: 'AUDIO REACTIVE SYNTH',
        textColor: '#ffffff',
        fontFamily: FONT_OPTIONS[0].value,
        fontSize: 0.14,
        fontWeight: 900,
        letterSpacing: 0.08,
        textAlign: 'center',
        textShadow: 0.65,
    };
}

function particlesLayer() {
    return {
        id: uid('layer'), kind: 'particles', name: 'Particules / Fluid', visible: true, opacity: 0.9, blend: 'screen',
        scale: 1, rotation: 0, x: 0, y: 0, fit: 'cover', edge: 'mirror', period: 16,
        colors: ['#f5d0fe', '#38bdf8', '#a855f7'],
        particleMode: 0, particleDensity: 1.0, particleSize: 1.0, particleTurbulence: 0.85, particleAudio: 0.5,
    };
}

function solidLayer() {
    return {
        id: uid('layer'), kind: 'solid', name: 'Titre / Solide', visible: true, opacity: 1, blend: 'normal',
        scale: 1, rotation: 0, x: 0, y: 0, fit: 'cover', edge: 'transparent',
        colorHex: '#1a102b', bgOpacity: 0.35, text: 'KAONA CREATE', subtext: '',
        textColor: '#ffffff', fontFamily: FONT_OPTIONS[0].value, fontSize: 0.08,
        fontWeight: 700, letterSpacing: 0.08, textAlign: 'center', textShadow: 0.6,
    };
}

function detectionLayer() {
    return {
        id: uid('layer'),
        kind: 'detection',
        name: txStatic('Détection', 'Detection'),
        visible: true,
        opacity: 1,
        blend: 'normal',
        scale: 1,
        rotation: 0,
        x: 0,
        y: 0,
        fit: 'cover',
        edge: 'transparent',
        ...DETECTION_DEFAULTS,
    };
}

function lyricsLayer(loop = 30) {
    const sampleRaw = 'KAONA CREATE STUDIO\nMOTEUR CINÉTIQUE TEMPS RÉEL\nAUDIO REACTIVE VISUALS';
    return {
        id: uid('layer'),
        kind: 'lyrics',
        name: txStatic('Paroles / Sous-titres', 'Kinetic Lyrics'),
        visible: true,
        opacity: 1,
        blend: 'normal',
        scale: 1,
        rotation: 0,
        x: 0,
        y: 0,
        fit: 'cover',
        edge: 'transparent',
        lyricStyle: 'popWord',
        lyricTransition: 'springUp',
        textColor: '#ffffff',
        accentColor: '#f472b6',
        fontFamily: FONT_OPTIONS[0].value,
        fontSize: 0.062,
        posY: 0.80,
        pillBgOpacity: 0.42,
        uppercase: true,
        lyricsRaw: sampleRaw,
        cues: parseSubtitlesText(sampleRaw, loop),
    };
}

function visualizerLayer() {
    return {
        id: uid('layer'),
        kind: 'visualizer',
        name: 'Audio Visualizer',
        visible: true,
        opacity: 1,
        blend: 'screen',
        scale: 1,
        rotation: 0,
        x: 0,
        y: 0,
        fit: 'cover',
        edge: 'transparent',
        visualizerMode: 'radialVinyl',
        audioSource: 'master',
        visScale: 1.0,
        visThickness: 1.0,
        visGlow: 0.65,
        colors: ['#22d3ee', '#a855f7', '#f472b6'],
    };
}

function liveLayer(label = '') {
    return {
        id: uid('layer'),
        kind: 'live',
        name: label || txStatic('Source Live', 'Live Source'),
        visible: true,
        opacity: 1,
        blend: 'normal',
        scale: 1,
        rotation: 0,
        x: 0,
        y: 0,
        fit: 'cover',
        edge: 'transparent',
    };
}

function model3dLayer(primitiveId = 'torusKnot', fileName = undefined) {
    const prim = MODEL3D_PRIMITIVES.find((p) => p.id === primitiveId) || MODEL3D_PRIMITIVES[0];
    return {
        id: uid('layer'),
        kind: 'model3d',
        name: fileName || `${trStaticLabel(prim.label).split(' (')[0]}`,
        ...(fileName ? { file: fileName } : {}),
        visible: true,
        opacity: 1,
        blend: 'normal',
        scale: 1,
        rotation: 0,
        x: 0,
        y: 0,
        fit: 'contain',
        edge: 'transparent',
        model3dPrimitive: prim.id,
        model3dMaterial: 'liquidChrome',
        model3dRotX: 18,
        model3dRotY: 28,
        model3dRotZ: 0,
        model3dSpinX: 0,
        model3dSpinY: 1,
        model3dSpinZ: 0,
        model3dCameraDist: 2.85,
        model3dFov: 44,
        model3dWireOverlay: 0.15,
        model3dAudioDeform: 0.35,
        colors: ['#bdabe8', '#38bdf8', '#140926'],
    };
}

function mediaLayer(kind, name) {
    return {
        id: uid('layer'), kind, name, file: name, visible: true, opacity: 1, blend: 'normal',
        scale: 1, rotation: 0, x: 0, y: 0, fit: 'cover', edge: 'mirror',
        speed: 1, offset: 0, mode: 'loop', fitLoop: true,
    };
}

function defaultProject() {
    return withLayerColors({
        version: 1,
        loop: 30,
        background: '#000000',
        output: { format: 'hd', fps: 60, bitrate: 60, preview: 'screen', codec: 'auto', includeAudio: true },
        layers: [gradientLayer()],
        effects: [
            newEffect('drift', true), newEffect('twirl', true), newEffect('warp', true), newEffect('orbit'),
            newEffect('halation'), newEffect('bloom'), newEffect('trails'), newEffect('grain', true),
        ],
    });
}

// A project from storage or a file, completed with today's defaults (an
// effect keeps its keys' order: read back, a saved project writes the same).
function normalizeProject(data) {
    const base = defaultProject();
    return withLayerColors({
        ...base,
        ...data,
        output: { ...base.output, ...data.output },
        camera: data.camera ? normalizeCamera25D(data.camera) : undefined,
        effects: data.effects.map(upgradeSavedEffect).filter((e) => EFFECT_BY_TYPE[e?.type]).map((e) => (e.mix === undefined ? { ...e, mix: 1 } : e)),
        audioTracks: Array.isArray(data.audioTracks)
            ? data.audioTracks.map((tr) => {
                const effects = upgradeSavedAudioEffects(tr?.effects);
                return effects === tr?.effects ? tr : { ...tr, effects };
            })
            : undefined,
        masterAudioEffects: Array.isArray(data.masterAudioEffects) ? upgradeSavedAudioEffects(data.masterAudioEffects) : undefined,
        masterGainDb: data.masterGainDb !== undefined ? Number(data.masterGainDb) : undefined,
    });
}

// Whether `project` differs from what the library holds (`d.saved`, the JSON
// last saved). Compared setting by setting when the texts differ: the same
// settings in another order are no change to save, nor one to keep the
// site's newer copy from replacing them (refreshFromLibrary).
const savedCanon = { text: null, canon: '' };
function unsaved(d, project) {
    if (!d?.saved) return true;
    if (JSON.stringify(project) === d.saved) return false;
    if (savedCanon.text !== d.saved) {
        try {
            savedCanon.canon = canonical(JSON.parse(d.saved));
        } catch {
            savedCanon.canon = '';
        }
        savedCanon.text = d.saved;
    }
    return canonical(project) !== savedCanon.canon;
}

// Démarrage sans échec (application de bureau). Un témoin est posé à chaque démarrage et
// retiré à la fermeture normale ou après 20 s de fonctionnement. S'il est encore là au
// démarrage suivant, c'est que le précédent a planté : on repart d'un projet vierge
// au lieu de recharger celui qui a pu provoquer le plantage. Rien n'est perdu : il est
// mis de côté dans les brouillons, et ses points de restauration restent disponibles.
const BOOT_GUARD_KEY = 'kaona-create:boot-guard-v1';
let safeBootState = null;

function isSafeBoot() {
    if (safeBootState !== null) return safeBootState;
    safeBootState = false;
    if (typeof window === 'undefined' || !window.kaonaCreateDesktop?.isDesktop) return safeBootState;
    try {
        safeBootState = Boolean(localStorage.getItem(BOOT_GUARD_KEY));
        localStorage.setItem(BOOT_GUARD_KEY, String(Date.now()));
        const clear = () => {
            try {
                localStorage.removeItem(BOOT_GUARD_KEY);
            } catch {
                // Ignore
            }
        };
        window.addEventListener('pagehide', clear);
        setTimeout(clear, 20000);
    } catch {
        safeBootState = false;
    }
    return safeBootState;
}

function loadProject() {
    if (isSafeBoot()) {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
            if (saved && Array.isArray(saved.layers)) {
                addDraft({ name: 'Projet mis de côté après un plantage', project: saved, from: null });
            }
        } catch {
            // Too big for the drafts list: still in the recovery snapshots.
        }
        return defaultProject();
    }
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        if (saved && saved.version === 1 && Array.isArray(saved.layers) && Array.isArray(saved.effects)) return normalizeProject(saved);
    } catch {
        // Storage refused or garbled: a fresh project.
    }
    return defaultProject();
}

const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const fmtDuration = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`);
const fmtSec = (s) => `${Number(s).toFixed(2)} s`;
const fmtNumber = (v, step) => {
    if (step >= 1) return String(Math.round(v));
    const decimals = Math.min(4, Math.max(1, Math.ceil(-Math.log10(step))));
    return Number(v).toFixed(decimals).replace(/0+$/, '').replace(/\.$/, '');
};

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

const panelCls = 'pointer-events-auto rounded-xl border border-white/10 bg-(--k-surface)/72 shadow-2xl backdrop-blur-md text-[12px] text-white/90';
const btnCls = 'rounded-md border border-white/15 px-2 py-1 text-[11px] text-white/80 hover:border-(--k-accent)/60 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent)';
const iconBtn = 'flex h-6 w-6 items-center justify-center rounded text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent)';
const selectCls = 'w-full rounded-md border border-white/15 bg-(--k-surface) px-1.5 py-1 text-[11px] text-white/90';

// A slider that follows the pointer while the button is held (Shift: ten
// times finer), with the value typed in by clicking it, and the default
// back by double-clicking the label. Arrow keys step (Shift: ×10).
function Slider({ label, value, min, max, step, onChange, defaultValue, format, rightAddon }) {
    const trackRef = useRef(null);
    const dragRef = useRef(null);
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState('');
    const snap = (v) => {
        const q = Math.round((v - min) / step) * step + min;
        return Number(Math.min(max, Math.max(min, q)).toFixed(6));
    };
    const atX = (x) => {
        const r = trackRef.current.getBoundingClientRect();
        return min + Math.min(1, Math.max(0, (x - r.left) / r.width)) * (max - min);
    };
    const onPointerDown = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        trackRef.current.setPointerCapture(e.pointerId);
        trackRef.current.focus({ preventScroll: true });
        const v = e.shiftKey ? value : atX(e.clientX);
        dragRef.current = { id: e.pointerId, x: e.clientX, v };
        if (!e.shiftKey) onChange(snap(v));
    };
    const onPointerMove = (e) => {
        const d = dragRef.current;
        if (!d || d.id !== e.pointerId) return;
        const width = trackRef.current.getBoundingClientRect().width || 1;
        d.v = e.shiftKey ? d.v + ((e.clientX - d.x) / width) * (max - min) * 0.1 : atX(e.clientX);
        d.x = e.clientX;
        onChange(snap(d.v));
    };
    const onPointerUp = (e) => {
        if (dragRef.current?.id === e.pointerId) dragRef.current = null;
    };
    const onKeyDown = (e) => {
        const big = e.shiftKey ? 10 : 1;
        let next = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = value + step * big;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = value - step * big;
        else if (e.key === 'Home') next = min;
        else if (e.key === 'End') next = max;
        if (next === null) return;
        e.preventDefault();
        e.stopPropagation();
        onChange(snap(next));
    };
    const commit = () => {
        const v = Number(String(draft).replace(',', '.'));
        if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
        setEditing(false);
    };
    const frac = (Math.min(max, Math.max(min, value)) - min) / (max - min || 1);
    const zero = min < 0 && max > 0 ? -min / (max - min) : 0;
    const shown = format ? format(value) : fmtNumber(value, step);
    return (
        <div className="py-[3px]">
            <div className="flex items-center justify-between gap-1 text-[10.5px]">
                <span
                    className="min-w-0 truncate cursor-default text-white/55"
                    onDoubleClick={() => defaultValue !== undefined && onChange(defaultValue)}
                    title={defaultValue !== undefined ? txStatic('Double-clic : valeur par défaut', 'Double-click: reset to default') : undefined}
                >
                    {trStaticLabel(label)}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                    {rightAddon}
                    {editing ? (
                        <input
                            autoFocus
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onBlur={commit}
                            onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === 'Enter') commit();
                                if (e.key === 'Escape') setEditing(false);
                            }}
                            className="w-16 rounded border border-(--k-accent)/50 bg-black/50 px-1 text-right text-[10.5px] tabular-nums text-white outline-none"
                        />
                    ) : (
                        <button
                            type="button"
                            className="rounded px-1 tabular-nums text-white/75 hover:bg-white/10 hover:text-white"
                            onClick={() => {
                                setDraft(String(value));
                                setEditing(true);
                            }}
                            title={txStatic('Cliquer pour saisir une valeur', 'Click to type a value')}
                        >
                            {shown}
                        </button>
                    )}
                </div>
            </div>
            <div
                ref={trackRef}
                role="slider"
                tabIndex={0}
                aria-label={label}
                aria-valuemin={min}
                aria-valuemax={max}
                aria-valuenow={value}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onKeyDown={onKeyDown}
                className="group relative h-4 cursor-ew-resize touch-none rounded outline-none focus-visible:ring-1 focus-visible:ring-(--k-accent)"
            >
                <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded bg-white/15" />
                <div
                    className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded bg-(--k-accent)"
                    style={{ left: `${Math.min(zero, frac) * 100}%`, width: `${Math.abs(frac - zero) * 100}%` }}
                />
                <div
                    className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow transition-transform group-active:scale-125"
                    style={{ left: `${frac * 100}%` }}
                />
            </div>
        </div>
    );
}

function ColorField({ label, value, onChange }) {
    return (
        <label className="flex items-center justify-between py-0.5 text-[10.5px] text-white/55">
            <span>{trStaticLabel(label)}</span>
            <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-5 w-10 cursor-pointer rounded border border-white/20 bg-transparent" />
        </label>
    );
}

function Choice({ label, value, options, onChange }) {
    return (
        <label className="block py-0.5 text-[10.5px] text-white/55">{trStaticLabel(label)}
            <select className={selectCls} value={value} onChange={(e) => onChange(e.target.value)}>
                {options.map((o) => <option key={o.value} value={o.value}>{trStaticLabel(o.label)}</option>)}
            </select>
        </label>
    );
}

// Calque Détection : ce qui est dessiné sur chaque cible (cadres, points, étiquettes, liaisons)
// et son allure. Chaque réglage est lu par detectionSettings() (detectionEngine.js), donc par
// l'aperçu comme par l'export.
function DetectionDisplayControls({ layer, tx, setLayer }) {
    const D = DETECTION_DEFAULTS;
    const val = (key) => (layer[key] ?? D[key]);
    const on = (key) => (layer[key] !== undefined ? Boolean(layer[key]) : D[key]);
    const set = (key, slot) => (v) => setLayer(layer.id, { [key]: v }, slot ? `layer:${layer.id}:${slot}` : undefined);
    const check = (k, label, { indent = false, disabled = false } = {}) => (
        <label className={`flex items-center gap-2 py-0.5 text-[10.5px] ${disabled ? 'text-white/30' : 'text-white/70'} ${indent ? 'pl-4' : ''}`}>
            <input type="checkbox" className="accent-(--k-accent)" checked={on(k)} disabled={disabled} onChange={(e) => setLayer(layer.id, { [k]: e.target.checked })} data-detect-option={k} />
            {label}
        </label>
    );
    const sub = 'mt-2 mb-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-white/40';
    const labelsOn = on('detectLabels');
    return (
        <div data-detection-display>
            <Slider label={tx('Taille minimale', 'Minimum size')} value={val('detectMinSize')} min={0} max={0.2} step={0.005} defaultValue={D.detectMinSize} onChange={set('detectMinSize', 'dMin')} />

            <p className={sub}>{tx('Cadres et points', 'Boxes and points')}</p>
            {check('detectBoxes', tx('Cadres de visée', 'Target boxes'))}
            <Choice
                label={tx('Forme des cadres', 'Box style')}
                value={val('detectBoxStyle')}
                onChange={set('detectBoxStyle')}
                options={[
                    { value: 'mixed', label: tx('Variée', 'Mixed') },
                    { value: 'corners', label: tx('Coins (viseur)', 'Corners (viewfinder)') },
                    { value: 'frame', label: tx('Cadre plein', 'Full frame') },
                    { value: 'satellites', label: tx('Cadre et satellites', 'Frame and satellites') },
                ]}
            />
            <Slider label={tx('Taille des cadres', 'Box size')} value={val('detectBoxScale')} min={0.5} max={2.5} step={0.05} defaultValue={D.detectBoxScale} onChange={set('detectBoxScale', 'dBox')} />
            {check('detectPoints', tx('Point central', 'Centre point'))}
            <Slider label={tx('Taille des points', 'Point size')} value={val('detectPointSize')} min={0.5} max={5} step={0.1} defaultValue={D.detectPointSize} onChange={set('detectPointSize', 'dPt')} />
            <Slider label={tx('Épaisseur des traits', 'Line thickness')} value={val('detectLineWidth')} min={0.25} max={5} step={0.05} defaultValue={D.detectLineWidth} onChange={set('detectLineWidth', 'dLw')} />

            <p className={sub}>{tx('Étiquettes', 'Labels')}</p>
            {check('detectLabels', tx('Afficher les étiquettes', 'Show labels'))}
            {check('detectLabelName', tx('Nom de classe', 'Class name'), { indent: true, disabled: !labelsOn })}
            {check('detectLabelId', tx('Identifiant (ID)', 'Identifier (ID)'), { indent: true, disabled: !labelsOn })}
            {check('detectLabelConf', tx('Confiance (%)', 'Confidence (%)'), { indent: true, disabled: !labelsOn })}
            {check('detectLabelCoords', tx('Coordonnées', 'Coordinates'), { indent: true, disabled: !labelsOn })}
            <Slider label={tx('Taille du texte', 'Label size')} value={val('detectFontSize')} min={0.5} max={3} step={0.05} defaultValue={D.detectFontSize} onChange={set('detectFontSize', 'dFont')} />

            <p className={sub}>{tx('Liaisons', 'Links')}</p>
            {check('detectLinks', tx('Liaisons entre les cibles', 'Links between targets'))}
            <Choice
                label={tx('Tracé des liaisons', 'Link pattern')}
                value={val('detectLinkMode')}
                onChange={set('detectLinkMode')}
                options={[
                    { value: 'chain', label: tx('Chaîne (ordre d’apparition)', 'Chain (order of appearance)') },
                    { value: 'nearest', label: tx('Cible la plus proche', 'Nearest target') },
                    { value: 'mesh', label: tx('Toutes les cibles (maillage)', 'All targets (mesh)') },
                ]}
            />

            <p className={sub}>{tx('Rendu', 'Look')}</p>
            <Slider label={tx('Opacité', 'Opacity')} value={val('detectOpacity')} min={0.05} max={1} step={0.01} defaultValue={D.detectOpacity} onChange={set('detectOpacity', 'dOp')} />
            <Slider label={tx('Lueur', 'Glow')} value={val('detectGlow')} min={0} max={3} step={0.05} defaultValue={D.detectGlow} onChange={set('detectGlow', 'dGlow')} />
        </div>
    );
}

// Two handles on one track: the start and the end of a video layer's
// section. While a handle is held, onScrub(time) has the preview show that
// frame, so the cut can be placed by eye; onScrub(null) on release.
function RangeSlider({ label, min, max, step, value, onChange, onScrub, format }) {
    const trackRef = useRef(null);
    const dragRef = useRef(null);
    const [a, b] = value;
    const span = max - min || 1;
    const gap = Math.min(0.05, span);
    const atX = (x) => {
        const r = trackRef.current.getBoundingClientRect();
        return min + Math.min(1, Math.max(0, (x - r.left) / r.width)) * span;
    };
    const snap = (v) => Number((Math.round((v - min) / step) * step + min).toFixed(4));
    const set = (which, v) => {
        const lo = which === 0 ? Math.max(min, Math.min(snap(v), b - gap)) : a;
        const hi = which === 1 ? Math.min(max, Math.max(snap(v), a + gap)) : b;
        onChange([lo, hi]);
        onScrub?.(which === 0 ? lo : hi);
    };
    const onPointerDown = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        trackRef.current.setPointerCapture(e.pointerId);
        const v = atX(e.clientX);
        const which = Math.abs(v - a) <= Math.abs(v - b) ? 0 : 1;
        dragRef.current = { id: e.pointerId, which };
        set(which, v);
    };
    const onPointerMove = (e) => {
        const d = dragRef.current;
        if (d && d.id === e.pointerId) set(d.which, atX(e.clientX));
    };
    const onPointerUp = (e) => {
        if (dragRef.current?.id !== e.pointerId) return;
        dragRef.current = null;
        onScrub?.(null);
    };
    const onKey = (which) => (e) => {
        const big = e.shiftKey ? 10 : 1;
        const cur = which === 0 ? a : b;
        let next = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = cur + step * big;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = cur - step * big;
        if (next === null) return;
        e.preventDefault();
        e.stopPropagation();
        set(which, next);
    };
    const pa = ((a - min) / span) * 100;
    const pb = ((b - min) / span) * 100;
    return (
        <div className="py-[3px]">
            <div className="flex items-center justify-between text-[10.5px]">
                <span className="text-white/55">{trStaticLabel(label)}</span>
                <span className="tabular-nums text-white/75">{format ? format(a, b) : `${a} → ${b}`}</span>
            </div>
            <div
                ref={trackRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                className="relative h-5 cursor-ew-resize touch-none"
            >
                <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded bg-white/15" />
                <div className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded bg-(--k-accent)" style={{ left: `${pa}%`, width: `${pb - pa}%` }} />
                {[pa, pb].map((p, i) => (
                    <div
                        key={i}
                        role="slider"
                        tabIndex={0}
                        aria-label={`${label} : ${i === 0 ? 'début' : 'fin'}`}
                        aria-valuemin={min}
                        aria-valuemax={max}
                        aria-valuenow={i === 0 ? a : b}
                        onKeyDown={onKey(i)}
                        className="absolute top-1/2 h-4 w-2 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-white shadow outline-none focus-visible:ring-1 focus-visible:ring-(--k-accent)"
                        style={{ left: `${p}%` }}
                    />
                ))}
            </div>
        </div>
    );
}

// Drag to reorder, from the handle only: the rest of the row (sliders,
// fields) stays free. While dragging, a bar shows where the row will land:
// above or below the row under the pointer, by which half of it it is in.
function useReorder(onMove) {
    const [over, setOver] = useState(null); // { index, after }
    const below = (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        return e.clientY > r.top + r.height / 2;
    };
    const handle = (index) => ({
        draggable: true,
        onDragStart: (e) => {
            e.dataTransfer.setData('text/x-eh-index', String(index));
            e.dataTransfer.effectAllowed = 'move';
            const row = e.currentTarget.closest('li');
            if (row) e.dataTransfer.setDragImage(row, 16, 14);
        },
        onDragEnd: () => setOver(null),
    });
    const target = (index) => ({
        onDragOver: (e) => {
            if (!e.dataTransfer.types.includes('text/x-eh-index')) return;
            e.preventDefault();
            const after = below(e);
            setOver((o) => (o && o.index === index && o.after === after ? o : { index, after }));
        },
        onDragLeave: (e) => {
            if (e.currentTarget.contains(e.relatedTarget)) return;
            setOver((o) => (o?.index === index ? null : o));
        },
        onDrop: (e) => {
            setOver(null);
            // Files dropped here are not a row moving (getData would give
            // '', read as row 0): left to whoever takes files.
            if (!e.dataTransfer.types.includes('text/x-eh-index')) return;
            const from = Number(e.dataTransfer.getData('text/x-eh-index'));
            const after = below(e);
            if (Number.isInteger(from)) {
                e.preventDefault();
                e.stopPropagation();
                onMove(from, index, after);
            }
        },
    });
    return { over, handle, target };
}

// What an effect works on, small enough for its row whatever the number
// of layers (a dot per layer made the names unreadable): "tout" for the
// whole picture, the dots of the layers it is limited to (three, then +n),
// or "aucun". A click opens the full list (FxTargetPicker).
function FxTargetBadge({ fx, layers, open, onClick }) {
    const all = !Array.isArray(fx.layers);
    const lit = all ? [] : layers.filter((l) => fx.layers.includes(l.id));
    const what = all ? txStatic('Toute l’image', 'Full image') : lit.length ? lit.map((l) => l.name).join(', ') : txStatic('Aucun calque', 'No layer');
    return (
        <button
            type="button"
            onClick={onClick}
            aria-expanded={open}
            aria-label={`${txStatic('Calques touchés', 'Target layers')}: ${what}`}
            title={`${what} (${txStatic('clic : choisir les calques', 'click: choose layers')})`}
            className={`flex h-5 shrink-0 items-center rounded-full border px-1.5 text-[9.5px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent) ${open ? 'border-(--k-accent) text-white' : 'border-white/15 text-white/55 hover:border-white/40 hover:text-white'}`}
        >
            {all ? txStatic('tout', 'all') : lit.length === 0 ? <span className="text-amber-300">{txStatic('aucun', 'none')}</span> : (
                <span className="flex items-center">
                    {lit.slice(0, 3).map((l, k) => (
                        <span key={l.id} className="block h-2.5 w-2.5 rounded-full border border-(--k-surface)" style={{ background: l.color, marginLeft: k ? -3 : 0 }} />
                    ))}
                    {lit.length > 3 && <span className="ml-1">+{lit.length - 3}</span>}
                </span>
            )}
        </button>
    );
}

function FxTargetPicker({ fx, layers, onToggle, onAll }) {
    const all = !Array.isArray(fx.layers);
    return (
        <div className="flex flex-wrap gap-1 px-2 pb-1.5">
            <button
                type="button"
                onClick={onAll}
                aria-pressed={all}
                className={`rounded-full border px-2 py-0.5 text-[10px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent) ${all ? 'border-white/60 bg-white/10 text-white' : 'border-white/15 text-white/45 hover:text-white'}`}
            >
                {txStatic('Toute l’image', 'Full image')}
            </button>
            {layers.map((layer) => {
                const on = all || fx.layers.includes(layer.id);
                return (
                    <button
                        key={layer.id}
                        type="button"
                        onClick={(e) => onToggle(layer.id, e.altKey)}
                        aria-pressed={on}
                        aria-label={`${layer.name} : ${on ? 'effet appliqué' : 'effet non appliqué'}`}
                        title={`${layer.name} (clic : basculer · Alt+clic : ce calque seul)`}
                        className={`flex max-w-[9.5rem] items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent) ${on ? 'text-white' : 'text-white/40 hover:text-white/75'}`}
                        style={{ borderColor: on ? layer.color : 'rgba(255,255,255,0.12)', background: on ? `${layer.color}22` : 'transparent' }}
                    >
                        <span className="block h-2 w-2 shrink-0 rounded-full border-[1.5px]" style={{ background: on ? layer.color : 'transparent', borderColor: layer.color }} />
                        <span className="truncate">{layer.name}</span>
                    </button>
                );
            })}
        </div>
    );
}

// A layer at a glance, 16:9: its video as it plays (redrawn four times a
// second from the preview's own player), its image, or its gradient.
function LayerThumb({ layer, source, onClick }) {
    const ref = useRef(null);
    useEffect(() => {
        const c = ref.current;
        if (!c || !source) return undefined;
        const ctx = c.getContext('2d');
        const video = source instanceof HTMLVideoElement;
        const draw = () => {
            const w = source.videoWidth || source.naturalWidth;
            const h = source.videoHeight || source.naturalHeight;
            if (!w || !h || (video && source.readyState < 2)) return;
            const k = Math.max(c.width / w, c.height / h);
            ctx.drawImage(source, (c.width - w * k) / 2, (c.height - h * k) / 2, w * k, h * k);
        };
        draw();
        const id = setInterval(draw, video ? 250 : 1000);
        return () => clearInterval(id);
    }, [source]);
    const box = 'h-[27px] w-12 shrink-0 overflow-hidden rounded-[3px] border border-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent)';
    if (layer.kind === 'gradient') {
        const [a, b, c] = layer.colors || [];
        return <button type="button" onClick={onClick} className={box} style={{ background: `linear-gradient(135deg, ${a}, ${b}, ${c})` }} aria-label={`Réglages de ${layer.name}`} />;
    }
    if (layer.kind === 'particles') {
        const [a = '#f5d0fe', b = '#38bdf8'] = layer.colors || [];
        return (
            <button
                type="button"
                onClick={onClick}
                className={`${box} flex items-center justify-center px-1 text-[8.5px] font-bold tracking-wider text-white`}
                style={{ background: `radial-gradient(circle at 30% 40%, ${a}88 0%, ${b}55 55%, #090612 100%)` }}
                aria-label={`Réglages de ${layer.name}`}
            >
                <span className="truncate drop-shadow">✦ DUST</span>
            </button>
        );
    }
    if (layer.kind === 'generator') {
        const [a = '#7c3aed', b = '#22d3ee', c = '#f472b6'] = layer.colors || [];
        return (
            <button
                type="button"
                onClick={onClick}
                className={`${box} flex items-center justify-center px-1 text-[8px] font-bold tracking-wider text-white`}
                style={{ background: `linear-gradient(125deg, ${a} 0%, ${b} 52%, ${c} 100%)` }}
                aria-label={`Réglages de ${layer.name}`}
            >
                <span className="truncate rounded bg-black/45 px-1 py-0.2 drop-shadow">SYNTH</span>
            </button>
        );
    }
    if (layer.kind === 'solid') {
        const bgOp = layer.bgOpacity ?? (layer.text ? 0.35 : 1);
        return (
            <button
                type="button"
                onClick={onClick}
                className={`${box} flex items-center justify-center px-1 text-[8.5px] font-bold tracking-wider`}
                style={{
                    background: bgOp > 0.05 ? layer.colorHex || '#1a102b' : '#0b0714',
                    color: layer.textColor || '#ffffff',
                }}
                aria-label={`Réglages de ${layer.name}`}
            >
                <span className="truncate">{layer.text ? layer.text.slice(0, 7) : 'SOLIDE'}</span>
            </button>
        );
    }
    if (layer.kind === 'detection') {
        return (
            <button
                type="button"
                onClick={onClick}
                className={`${box} relative flex items-center justify-center bg-(--k-surface-2) px-1 text-[8px] font-bold tracking-wider`}
                style={{ color: layer.detectColor || '#ecf2ff' }}
                aria-label={`Réglages de ${layer.name}`}
            >
                <span className="pointer-events-none absolute inset-[5px] border border-current opacity-60" />
                <span className="truncate">SCAN</span>
            </button>
        );
    }
    if (layer.kind === 'lyrics') {
        return (
            <button
                type="button"
                onClick={onClick}
                className={`${box} flex items-center justify-center bg-gradient-to-br from-fuchsia-900/70 via-(--k-surface-2) to-pink-700/60 px-1 text-[8px] font-bold tracking-wider text-fuchsia-100`}
                aria-label={`Réglages de ${layer.name}`}
            >
                <span className="truncate"><StudioIcon glyph="🎤" className="mr-1" />SRT</span>
            </button>
        );
    }
    if (layer.kind === 'visualizer') {
        const [a = '#22d3ee', b = '#a855f7'] = layer.colors || [];
        return (
            <button
                type="button"
                onClick={onClick}
                className={`${box} flex items-center justify-center px-1 text-[8px] font-bold tracking-wider text-white`}
                style={{ background: `linear-gradient(135deg, ${a}66 0%, #090612 50%, ${b}77 100%)` }}
                aria-label={`Réglages de ${layer.name}`}
            >
                <span className="truncate"><StudioIcon glyph="📊" className="mr-1" />VIS</span>
            </button>
        );
    }
    if (layer.kind === 'live' && !source) {
        return (
            <button
                type="button"
                onClick={onClick}
                className={`${box} flex items-center justify-center bg-rose-950/60 px-1 text-[8px] font-bold tracking-wider text-rose-200`}
                aria-label={`Réglages de ${layer.name}`}
            >
                <span className="truncate"><StudioIcon glyph="🔴" className="mr-1" />LIVE</span>
            </button>
        );
    }
    if (layer.kind === 'model3d') {
        const [a = '#bdabe8', b = '#38bdf8'] = layer.colors || [];
        return (
            <button
                type="button"
                onClick={onClick}
                className={`${box} flex items-center justify-center px-1 text-[8px] font-bold tracking-wider text-indigo-100`}
                style={{ background: `linear-gradient(135deg, ${a}66 0%, #100c24 55%, ${b}66 100%)` }}
                aria-label={`Réglages de ${layer.name}`}
            >
                <span className="truncate"><StudioIcon glyph="🧊" className="mr-1" />3D</span>
            </button>
        );
    }
    return (
        <button type="button" onClick={onClick} className={`${box} bg-black`} aria-label={`Réglages de ${layer.name}`}>
            {source
                ? <canvas ref={ref} width={96} height={54} className="block h-full w-full" />
                : <span className="flex h-full items-center justify-center text-[10px] text-amber-300/80">?</span>}
        </button>
    );
}

// The insertion bar between two rows (useReorder's `over`).
function DropBar({ over, index }) {
    if (over?.index !== index) return null;
    return (
        <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-2 z-10 h-[2px] rounded-full bg-(--k-accent) shadow-[0_0_8px_rgba(189,171,232,0.9)] ${over.after ? '-bottom-[3px]' : '-top-[3px]'}`}
        />
    );
}

// The arrow that opens a row's settings.
function Chevron({ open, onClick, label }) {
    return (
        <button type="button" className={iconBtn} onClick={onClick} aria-expanded={open} title={open ? `Replier ${label}` : `Déplier ${label}`}>
            <span aria-hidden="true" className={`inline-block text-[9px] transition-transform duration-150 ${open ? 'rotate-90' : ''}`}>▶</span>
        </button>
    );
}

const moveItem = (list, from, to) => {
    const next = list.slice();
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
};

// Moves the item at `from` next to the one at `index`: before it, or after.
const moveTo = (list, from, index, after) => {
    let to = after ? index + 1 : index;
    if (from < to) to -= 1;
    return to === from ? list : moveItem(list, from, to);
};

// Each player's seeks: how long one takes (s, smoothed), when the one under
// way began, until when the player is left to settle after one (ms).
const seekCosts = new WeakMap();

// Keeps a <video> on the loop's clock. Playing forward, natively, sped
// up or slowed down a little to stay on time, and only sought when far off
// (or out of its section): it used to be left up to 0.15 s adrift, so at a
// loop's seam, where the second player takes over exactly on time, the
// picture jumped by as much and the loop showed. Otherwise (paused,
// backwards, a section handle being dragged) a seek per frame.
//
// A seek is aimed where the clock will be when it lands, by what this
// player's seeks take, and the player is then left to catch up by speed for
// a moment. Until 06/10/2026 it was sought again as soon as it was 0.3 s
// off, which a seek of more than 0.3 s always is by the time it lands (a
// long-GOP HD clip far into its file, a 4K one, a 10-hour one): those
// players sought forever and never gave the preview a frame, so the preview
// went without layers that the export showed.
function follow(el, target, native, rate, limit = Infinity) {
    if (native) {
        let s = seekCosts.get(el);
        if (!s) {
            s = { cost: 0.2, at: 0, settle: 0, rateAt: 0 };
            seekCosts.set(el, s);
            el.addEventListener('seeked', () => {
                if (s.at) s.cost = Math.min(5, 0.6 * s.cost + 0.4 * ((performance.now() - s.at) / 1000));
                s.at = 0;
                s.settle = performance.now() + 600;
            });
        }
        const now = performance.now();
        const drift = target - el.currentTime; // > 0: behind
        // A seek stuck for 4 s is tried again.
        const stuck = el.seeking && s.at && now - s.at > 4000;
        if (stuck || (!el.seeking && now > s.settle && Math.abs(drift) > Math.max(0.35, 1.5 * s.cost * rate))) {
            s.at = now;
            el.currentTime = Math.min(limit, target + s.cost * rate);
        }
        // Deadzone of 75 ms scaled by rate: inside this window the hardware
        // video decoder is in lockstep with the loop clock and runs at its
        // exact nominal `rate` without mutating playbackRate (mutating
        // playbackRate every frame causes Chromium media clock micro-stutters).
        const deadzone = 0.075 * Math.max(1, rate);
        const correction = Math.abs(drift) <= deadzone
            ? 0
            : Math.max(-0.12, Math.min(0.12, (drift - Math.sign(drift) * deadzone) * 0.9));
        const want = Math.min(16, Math.max(0.0625, rate * (1 + correction)));
        const tol = want === rate ? 0.002 : 0.025;
        if (Math.abs(el.playbackRate - want) > tol && (want === rate || now - (s.rateAt || 0) > 250)) {
            el.playbackRate = want;
            s.rateAt = now;
        }
        if (el.paused) el.play().catch(() => {});
    } else {
        if (!el.paused) el.pause();
        if (!el.seeking && Math.abs(el.currentTime - target) > 1 / 50) el.currentTime = target;
    }
}

// A second player on the same file, for the frames fading out of a
// cross-faded loop.
function cloneVideo(el) {
    const v = document.createElement('video');
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = el.src;
    return v;
}

const downloadBlob = (blob, name) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};

// ---------------------------------------------------------------------------
// Studio
// ---------------------------------------------------------------------------

// Barre du haut : boutons-icônes (libellé et raccourci en infobulle), séparateurs et lignes
// du menu « Affichage ».
function TbIcon({ icon, label, kbd = null, toggle = false, active = false, danger = false, className = '', ...rest }) {
    const on = toggle && active;
    return (
        <button
            type="button"
            aria-label={label}
            title={kbd ? `${label} (${kbd})` : label}
            aria-pressed={toggle ? Boolean(active) : undefined}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent) ${
                on
                    ? (danger ? 'border-rose-400/70 bg-rose-500/25 text-rose-100' : 'border-(--k-accent)/70 bg-(--k-accent)/20 text-white')
                    : 'border-transparent text-white/70 hover:border-white/15 hover:bg-white/[0.06] hover:text-white'
            } ${className}`}
            {...rest}
        >
            <StudioIcon name={icon} size={15} />
        </button>
    );
}

function TbSep() {
    return <span className="mx-0.5 h-4 w-px bg-white/10" aria-hidden="true" />;
}

function ViewToggle({ checked = false, onChange, label, hint = null, kbd = null, radio = false, action = false, ...rest }) {
    return (
        <button
            type="button"
            role={action ? 'menuitem' : (radio ? 'menuitemradio' : 'menuitemcheckbox')}
            aria-checked={action ? undefined : checked}
            onClick={onChange}
            className="flex w-full items-start gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[11.5px] text-white/85 hover:bg-white/[0.06]"
            {...rest}
        >
            <span className={`mt-[1px] flex h-3.5 w-3.5 shrink-0 items-center justify-center ${radio ? 'rounded-full' : 'rounded'} border ${checked ? 'border-(--k-accent) bg-(--k-accent) text-white' : (action ? 'border-transparent' : 'border-white/25')}`}>
                {checked && !radio && <StudioIcon name="check" size={10} />}
                {checked && radio && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block">{label}</span>
                {hint && <span className="mt-0.5 block text-[10px] leading-snug text-white/45">{hint}</span>}
            </span>
            {kbd && <span className="text-[10px] text-white/40">{kbd}</span>}
        </button>
    );
}

export default function Studio() {
    const { lang, bcp47, t, tx, trLabel, trVisualCategory } = useI18n();
    const [project, setProject] = useState(loadProject);
    const projectRef = useRef(project);
    const historyRef = useRef({ past: [], future: [], key: null, at: 0 });
    const [hist, setHist] = useState({ undo: 0, redo: 0 });
    const canvasRef = useRef(null);
    const engineRef = useRef(null);
    const sourcesRef = useRef(new Map()); // layer id -> <video> | <img>
    const filesRef = useRef(new Map()); // layer id -> File (for the export worker)
    const [mediaInfo, setMediaInfo] = useState({}); // layer id -> { duration, w, h }
    const [linked, setLinked] = useState({}); // layer id -> true once a file is attached
    const [engineError, setEngineError] = useState('');
    const [gpu, setGpu] = useState('');
    const [ui, setUi] = useState(true);
    const [playing, setPlaying] = useState(true);
    const playingRef = useRef(true);
    // Kaona Kit 1.3.0 : bouton Exporter (confirm), liste des calques (cascade), garde-fous et sons de Frame.
    const exportBtnRef = useRef(null);
    const layerListRef = useRef(null);
    useEffect(() => {
        const stopGuards = mirrorParentGuards();
        const stopSounds = installStudioSounds({ isPlaying: () => playingRef.current });
        return () => {
            stopGuards();
            stopSounds();
        };
    }, []);
    const [bypass, setBypass] = useState(false);
    const bypassRef = useRef(false);
    const timeRef = useRef(0);
    const [timeShown, setTimeShown] = useState(0);
    const [selectedLayer, setSelectedLayer] = useState(null);
    const [openEffect, setOpenEffect] = useState(null);
    const [targetsOpen, setTargetsOpen] = useState(null); // the effect whose layer list is shown
    const [handlesWaiting, setHandlesWaiting] = useState([]); // layers whose file is a click away
    const [loopSearch, setLoopSearch] = useState(null); // { id, progress }: a raccord being searched
    const [loopNote, setLoopNote] = useState(null); // { id, text }
    const [exporting, setExporting] = useState(null); // { done, total, fps, etaS, warming }
    const [exportMsg, setExportMsg] = useState('');
    const [codecs, setCodecs] = useState(null);
    const exportAbortRef = useRef(null);
    const exportingRef = useRef(false);
    const thumbRef = useRef(null);
    const [viewport, setViewport] = useState({ w: 1280, h: 800 });
    const fileInputRef = useRef(null);
    const relinkRef = useRef(null);
    const relinkTarget = useRef(null);
    // A layer's files before and after a replacement, so that Ctrl+Z puts
    // the former back (`${layer id}|${file}` -> { file, handle }), and, for
    // a layer replaced at least once, the `file` whose media it shows.
    const mediaCacheRef = useRef(new Map());
    const shownFileRef = useRef(new Map());
    const [dropOn, setDropOn] = useState(null); // the layer a file is dragged onto
    // How each visible video layer fares in the preview, measured every 2 s
    // (layer id -> { issue, rs, t, seeking, paused, err }). issue: 'error',
    // the player gave up; 'nopicture', no frame for 6 s; 'lag', late (still
    // seeking, or no frame yet) over a quarter of the frames while playing.
    // The preview then shows an old picture of the layer, or none, while the
    // export, decoding the file itself, shows it as set. The player's state
    // is shown in the layer's settings.
    const [health, setHealth] = useState({});
    const healthRef = useRef({ counts: new Map(), ok: new Map(), at: 0, key: '' });
    const [fileNote, setFileNote] = useState(null); // { id, text }: how a replacement went
    const projectFileRef = useRef(null);
    const scrubRef = useRef(null); // { id, time } while a section handle is held
    // The project folder (projectFolder.js).
    const dirRef = useRef(null);
    const [folder, setFolder] = useState({ status: 'none', name: '' }); // unsupported | none | prompt | ready
    const folderStatusRef = useRef('none'); // the same, for callbacks
    const [folderFiles, setFolderFiles] = useState([]);
    const [folderNote, setFolderNote] = useState('');
    const [menu, setMenu] = useState(null); // 'folder' | 'live' | null
    // Un menu ouvert se ferme au clic en dehors de la barre et des panneaux, et avec Échap.
    useEffect(() => {
        if (!menu) return undefined;
        const onPointerDown = (e) => {
            if (e.target?.closest?.('.menu-zone')) return;
            setMenu(null);
        };
        const onKeyDown = (e) => {
            if (e.key === 'Escape') setMenu(null);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [menu]);
    // The live broadcast (broadcast.js).
    const liveRef = useRef(null);
    const [live, setLive] = useState({ status: 'off' }); // off | starting | on | error
    const [liveBitrate, setLiveBitrate] = useState(8);
    // The library (library.js): which saved project the working copy is
    // ({ id, name, version, saved }, saved being the project as last saved,
    // JSON; id null before the first save), and how saving it goes.
    const [doc, setDocState] = useState(null);
    const docRef = useRef(null);
    const [docReady, setDocReady] = useState(false);
    const [save, setSave] = useState({ state: 'local' });
    const [conflict, setConflict] = useState(null); // the site's copy, when it moved meanwhile
    const [opening, setOpening] = useState(null); // { id, error? }: a project from the address
    const [nameDraft, setNameDraft] = useState('');
    const [linkCopied, setLinkCopied] = useState(false);
    const savingRef = useRef(false);
    const blockedRef = useRef(false); // saving paused until a conflict, a login… is dealt with
    // The library's thumbnail (sendThumb): when one was last sent, the one
    // waiting to be, and for each layer when its file was attached and
    // whether the preview has drawn a picture of it since.
    const thumbAtRef = useRef(0);
    const thumbTimerRef = useRef(0);
    const pictureRef = useRef(new Map()); // layer id -> { at, seen }
    // The next save keeps the state it replaces as a version (a version put back).
    const keepVersionRef = useRef(false);
    const [versions, setVersions] = useState({ list: null }); // the Versions panel: { list, error, busy, note }
    const [startParams] = useState(() => new URLSearchParams(window.location.search)); // the address opened
    const openedRef = useRef(false);

    // ---- NLE Timeline & Modular Audio state
    const [timelineOpen, setTimelineOpen] = useState(true);
    const [openCurveTarget, setOpenCurveTarget] = useState(null); // { kind: 'layer'|'fx', ownerId, paramKey } | null
    const [settingsOpen, setSettingsOpen] = useState(false);
    // Galerie de modèles Motion : ouverte d'office sur un projet neuf, ou par le bouton « Modèles ».
    const [templatesOpen, setTemplatesOpen] = useState(false);
    // Vue « Nodes » : les effets en fenêtres reliées, par-dessus la création.
    const [nodesOpen, setNodesOpen] = useState(false);
    const templatesDismissedRef = useRef(false);
    const [kaonaSession, setKaonaSessionState] = useState(() => getKaonaSession());
    const [smartLocating, setSmartLocating] = useState(null); // null | 'all' | layerId
    const [timelineHeight, setTimelineHeight] = useState(270);
    const [timelineZoom, setTimelineZoom] = useState(1);
    const [timelineSnap, setTimelineSnap] = useState(true);
    const [timelineBpm, setTimelineBpm] = useState(0);
    const [selectedAudioClipId, setSelectedAudioClipId] = useState(null);
    const audioInputRef = useRef(null);
    const audioTargetTrackRef = useRef(null);
    const audioFilesRef = useRef(new Map()); // clipId -> File
    const audioDecodedRef = useRef(new Map()); // clipId -> { sampleRate, duration, channels, audioBuffer }
    const [audioPeaks, setAudioPeaks] = useState({}); // clipId -> Float32Array
    const [audioLinked, setAudioLinked] = useState({}); // clipId -> boolean
    const audioCtrlRef = useRef(null);
    const audioBandsTimelineRef = useRef(null);
    const [liveAudioBands, setLiveAudioBands] = useState({ sub: 0, bass: 0, mids: 0, highs: 0, rms: 0 });
    const [sidebarMode, setSidebarMode] = useState('visual'); // 'visual' | 'audio'
    const [selectedAudioTarget, setSelectedAudioTarget] = useState('master'); // 'master' | trackId
    const [openAudioFxId, setOpenAudioFxId] = useState(null);
    const [customFpsOpen, setCustomFpsOpen] = useState(false);
    const [scopesOpen, setScopesOpen] = useState(false);
    const [batchExportOpen, setBatchExportOpen] = useState(false);
    const [audioBpmMap, setAudioBpmMap] = useState({}); // clipId -> bpmInfo
    const [beatMarkers, setBeatMarkers] = useState([]); // number[]
    const [userVisualRecipes, setUserVisualRecipes] = useState(() => getUserVisualRecipes());
    const [recipeSaveOpen, setRecipeSaveOpen] = useState(false);
    const [recipeNameDraft, setRecipeNameDraft] = useState('');

    // ---- Ergonomic Workspace & Studio v1.5 state
    const [leftCollapsed, setLeftCollapsed] = useState(false);
    const [rightCollapsed, setRightCollapsed] = useState(false);
    const [fitStage, setFitStage] = useState(true);
    const [gizmoEnabled, setGizmoEnabled] = useState(true);
    const [fxBrowserOpen, setFxBrowserOpen] = useState(false);
    const [variationsOpen, setVariationsOpen] = useState(false);
    const [paletteOpen, setPaletteOpen] = useState(false);
    const [cmdPaletteOpen, setCmdPaletteOpen] = useState(false);
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    const holdBypassRef = useRef(false);
    const relinkAudioTargetRef = useRef(null);

    // ---- Studio v1.6.0: Bug Report, Local STFT Stems & Live Performance / WebMIDI state
    const [bugReportOpen, setBugReportOpen] = useState(false);
    const [stemExtractingClipId, setStemExtractingClipId] = useState(null);
    const [stemExtractProgress, setStemExtractProgress] = useState(0);
    const [lastStemTrackIds, setLastStemTrackIds] = useState(null);
    const [liveDockOpen, setLiveDockOpen] = useState(false);
    const [recArmed, setRecArmed] = useState(false);
    const recArmedRef = useRef(false);
    const recTracksRef = useRef(new Map());
    const [recordedSampleCount, setRecordedSampleCount] = useState(0);
    const [activePads, setActivePads] = useState({});
    const [midiDevices, setMidiDevices] = useState([]);
    const [midiBindings, setMidiBindings] = useState(() => readStoredMidiBindings());
    const midiBindingsRef = useRef(midiBindings);
    const [learningTarget, setLearningTarget] = useState(null);
    const learningTargetRef = useRef(null);

    useEffect(() => {
        midiBindingsRef.current = midiBindings;
    }, [midiBindings]);

    useEffect(() => {
        learningTargetRef.current = learningTarget;
    }, [learningTarget]);

    // ---- Studio v1.7.0: 2.5D Camera, Kinetic Lyrics, Visualizer & Live Real-Time Sources state
    const [cameraOpen, setCameraOpen] = useState(false);
    const [cameraGizmoMode, setCameraGizmoMode] = useState(false);
    const [livePickerOpen, setLivePickerOpen] = useState(false);
    const [liveTargetLayerId, setLiveTargetLayerId] = useState(null);
    const [liveState, setLiveState] = useState({ byLayer: {}, liveAudioActive: false, liveAudioLabel: '' });
    const liveMgrRef = useRef(null);
    const coverArtInputRef = useRef(null);
    const coverArtTargetLayerRef = useRef(null);

    // ---- Studio v1.8.0: Auto-Cut, Pen Roto, Point Motion Tracker & 3D (.GLB/.OBJ) state
    const [autoCutOpen, setAutoCutOpen] = useState(false);
    const [rotoEditingLayerId, setRotoEditingLayerId] = useState(null);
    const [pickingTrackLayerId, setPickingTrackLayerId] = useState(null);
    const [model3dStats, setModel3dStats] = useState({});
    const model3dInputRef = useRef(null);
    const model3dTargetLayerRef = useRef(null);

    // ---- Studio v1.9.0: Video Native Audio, Custom Fonts, Auto-Captions, Split Wipe A/B, Smart Reframe & .kaonacreate
    const [autoCaptionsOpen, setAutoCaptionsOpen] = useState(false);
    const [videoAudioProbes, setVideoAudioProbes] = useState({});
    const [extractingVideoAudioId, setExtractingVideoAudioId] = useState(null);
    const [splitCompare, setSplitCompare] = useState({ enabled: false, pos: 0.5, vertical: true });
    const splitCompareRef = useRef({ enabled: false, pos: 0.5, vertical: true });
    const [referenceSnapshots, setReferenceSnapshots] = useState([]);
    const [activeSnapshotId, setActiveSnapshotId] = useState(null);
    const activeSnapshotIdRef = useRef(null);
    const [smartReframeOpen, setSmartReframeOpen] = useState(false);
    const [archivingBusy, setArchivingBusy] = useState(false);
    const [fxClipboardCount, setFxClipboardCount] = useState(0);

    // ---- Studio v1.11.0: Safe Zones, Unlimited IndexedDB Snapshots, GPU Recovery & Release Export
    const [safeZoneId, setSafeZoneId] = useState('off');
    const [recoverySnapshots, setRecoverySnapshots] = useState([]);
    const [lastExportSavedPath, setLastExportSavedPath] = useState(null);
    const [webglRestoring, setWebglRestoring] = useState(false);
    const previewSizeRef = useRef({ w: 1280, h: 720 });

    useEffect(() => {
        listDraftRecoverySnapshots().then(setRecoverySnapshots).catch(() => {});
    }, []);

    // Échap ferme la fenêtre ou la bulle ouverte la plus récente (jamais l'AutoCaptions en cours d'analyse : elle a son propre garde-fou).
    useEffect(() => {
        const layers = [
            [livePickerOpen, setLivePickerOpen],
            [autoCutOpen, setAutoCutOpen],
            [variationsOpen, setVariationsOpen],
            [paletteOpen, setPaletteOpen],
            [fxBrowserOpen, setFxBrowserOpen],
            [smartReframeOpen, setSmartReframeOpen],
            [batchExportOpen, setBatchExportOpen],
        ].filter(([open]) => open);
        if (!layers.length) return undefined;
        const onKeyDown = (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;
            layers[layers.length - 1][1](false);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [livePickerOpen, autoCutOpen, variationsOpen, paletteOpen, fxBrowserOpen, smartReframeOpen, batchExportOpen]);

    useEffect(() => {
        splitCompareRef.current = splitCompare;
    }, [splitCompare]);

    useEffect(() => {
        activeSnapshotIdRef.current = activeSnapshotId;
    }, [activeSnapshotId]);

    useEffect(() => {
        hydratePersistedCustomFonts().catch(() => {});
    }, []);

    useEffect(() => {
        const mgr = createLiveSourceManager({
            onStateChange: (snap) => setLiveState(snap),
        });
        liveMgrRef.current = mgr;
        return () => {
            mgr.dispose();
            liveMgrRef.current = null;
        };
    }, []);

    // Every change goes through here: kept for undo, a burst of changes to
    // the same setting (a slider being dragged) counting as one step.
    const update = useCallback((fn, key = null) => {
        const prev = projectRef.current;
        let next = fn(prev);
        if (next === prev) return;
        next = withLayerColors(next);
        const h = historyRef.current;
        const now = Date.now();
        if (!(key && h.key === key && now - h.at < 1200)) {
            h.past.push(prev);
            if (h.past.length > 200) h.past.shift();
        }
        h.key = key;
        h.at = now;
        h.future = [];
        projectRef.current = next;
        setProject(next);
        setHist({ undo: h.past.length, redo: 0 });
    }, []);

    const undo = useCallback(() => {
        const h = historyRef.current;
        if (!h.past.length) return;
        h.future.push(projectRef.current);
        const prev = h.past.pop();
        h.key = null;
        projectRef.current = prev;
        setProject(prev);
        setHist({ undo: h.past.length, redo: h.future.length });
    }, []);

    const redo = useCallback(() => {
        const h = historyRef.current;
        if (!h.future.length) return;
        h.past.push(projectRef.current);
        const next = h.future.pop();
        h.key = null;
        projectRef.current = next;
        setProject(next);
        setHist({ undo: h.past.length, redo: h.future.length });
    }, []);

    // A change that completes the step just taken rather than being one of
    // its own, so undone with it: the name a file got in the project folder,
    // the section of a video swapped for another.
    const amend = useCallback((fn) => {
        const prev = projectRef.current;
        const next = fn(prev);
        if (next === prev) return;
        projectRef.current = next;
        setProject(next);
    }, []);

    // Saved a moment after the last change (Unlimited IndexedDB + < 1.4 MB localStorage mirror + 5 auto recovery snapshots).
    useEffect(() => {
        const id = setTimeout(() => {
            saveDraftToStore(project, {
                name: docRef.current?.name || '',
                docId: docRef.current?.id || null,
            })
                .then((res) => {
                    if (res?.snapshotCreated) {
                        listDraftRecoverySnapshots().then(setRecoverySnapshots).catch(() => {});
                    }
                })
                .catch(() => {});
        }, 400);
        return () => clearTimeout(id);
    }, [project]);

    const format = useMemo(() => resolveOutputFormat(project.output), [project.output]);
    const outputFps = useMemo(() => resolveOutputFps(project.output), [project.output]);
    const preview = PREVIEW_SIZES.find((p) => p.id === project.output.preview) || PREVIEW_SIZES[2];

    // Stage bounding box: when `ui && fitStage`, fits 100% of the canvas inside
    // the unobstructed area between Sidebars, Top Bar, and Timeline/Transport!
    const stageBox = useMemo(() => {
        if (!ui || !fitStage) {
            return { left: 0, top: 0, width: viewport.w, height: viewport.h };
        }
        const leftPad = leftCollapsed ? 48 : 340;
        const rightPad = rightCollapsed ? 48 : 372;
        const topPad = 60;
        const bottomPad = (timelineOpen ? timelineHeight + 12 : 0) + (liveDockOpen ? 124 : 0) + 74;
        const width = Math.max(240, viewport.w - leftPad - rightPad);
        const height = Math.max(180, viewport.h - topPad - bottomPad);
        return { left: leftPad, top: topPad, width, height };
    }, [ui, fitStage, viewport, leftCollapsed, rightCollapsed, timelineOpen, timelineHeight, liveDockOpen]);

    // On-screen size: fits inside `stageBox` preserving exact project aspect ratio.
    const displaySize = useMemo(() => {
        const k = Math.min(stageBox.width / format.width, stageBox.height / format.height);
        return { w: Math.max(64, Math.floor(format.width * k)), h: Math.max(64, Math.floor(format.height * k)) };
    }, [stageBox, format]);

    const canvasStageRect = useMemo(() => ({
        left: Math.round(stageBox.left + (stageBox.width - displaySize.w) / 2),
        top: Math.round(stageBox.top + (stageBox.height - displaySize.h) / 2),
        width: displaySize.w,
        height: displaySize.h,
    }), [stageBox, displaySize]);

    // Render size of the preview: the output's shape, its long side capped
    // (for 'screen', at what the screen shows, in steps of 64 pixels so a
    // resized window does not reallocate at every step).
    const previewSize = useMemo(() => {
        const long = Math.max(format.width, format.height);
        const want = preview.long === 'screen'
            ? Math.ceil((Math.max(displaySize.w, displaySize.h) * (window.devicePixelRatio || 1)) / 64) * 64
            : preview.long;
        const k = Math.min(1, want / long);
        return { w: Math.round(format.width * k), h: Math.round(format.height * k) };
    }, [format, preview, displaySize]);

    useEffect(() => {
        initKaonaSession().then((s) => {
            if (s) setKaonaSessionState(s);
        });
    }, []);

    useEffect(() => {
        const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
        onResize();
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    // The engine, once — with transparent WebGL2 context loss / restore recovery (Chantier #1).
    useEffect(() => {
        const canvasEl = canvasRef.current;
        try {
            const engine = createEngine(canvasEl);
            if (!engine) {
                setEngineError('WebGL2 indisponible dans ce navigateur.');
                return undefined;
            }
            engineRef.current = engine;
            setGpu(engine.renderer || '');
        } catch (err) {
            setEngineError(`Le moteur n’a pas démarré : ${err.message}`);
        }
        const onContextLost = (e) => {
            e.preventDefault();
            setWebglRestoring(true);
            setEngineError('');
        };
        const onContextRestored = () => {
            try {
                const restored = createEngine(canvasEl);
                if (restored) {
                    engineRef.current = restored;
                    setGpu(restored.renderer || '');
                    const sz = previewSizeRef.current;
                    if (sz?.w && sz?.h && !exportingRef.current) restored.setSize(sz.w, sz.h);
                    for (const [lid, f] of filesRef.current.entries()) {
                        if (f && isModel3DFileName(f.name)) {
                            f.arrayBuffer()
                                .then((buf) => restored.setModel3DMesh(lid, parseModel3DFileBytes(buf, f.name)))
                                .catch(() => {});
                        }
                    }
                    setWebglRestoring(false);
                    setEngineError('');
                    setExportMsg(txStatic(
                        'Contexte GPU WebGL2 restauré automatiquement — zéro perte sur votre projet.',
                        'WebGL2 GPU context automatically restored — zero project loss.',
                    ));
                }
            } catch (err) {
                setWebglRestoring(false);
                setEngineError(`Restauration GPU impossible : ${err?.message || err}`);
            }
        };
        canvasEl?.addEventListener('webglcontextlost', onContextLost);
        canvasEl?.addEventListener('webglcontextrestored', onContextRestored);
        const audioCtrl = createRealtimeAudioController();
        audioCtrlRef.current = audioCtrl;
        const sources = sourcesRef.current;
        return () => {
            canvasEl?.removeEventListener('webglcontextlost', onContextLost);
            canvasEl?.removeEventListener('webglcontextrestored', onContextRestored);
            audioCtrl.dispose();
            for (const el of sources.values()) {
                if (el instanceof HTMLVideoElement) el.pause();
                URL.revokeObjectURL(el.src);
            }
            sources.clear();
        };
    }, []);

    const videoAudioSig = useMemo(
        () => (project.layers || [])
            .map((l) => (l.kind === 'video' && l.videoAudioEnabled ? `${l.id}:${l.videoAudioGainDb ?? 0}:${l.speed ?? 1}:${l.in ?? 0}:${l.out ?? 0}` : ''))
            .filter(Boolean)
            .join('|'),
        [project.layers],
    );

    // Precompute deterministic 60 Hz audio energy bands whenever audioTracks, video native audio, audio FX or linked audio files change.
    useEffect(() => {
        if (!hasActiveAudioOrTriggerClips(project) || audioDecodedRef.current.size === 0) {
            audioBandsTimelineRef.current = null;
            return undefined;
        }
        const timer = setTimeout(() => {
            try {
                audioBandsTimelineRef.current = computeAudioBandsTimeline(project, audioDecodedRef.current, project.loop, 60);
            } catch {
                audioBandsTimelineRef.current = null;
            }
        }, 120);
        return () => clearTimeout(timer);
    }, [project.audioTracks, project.masterAudioEffects, project.masterGainDb, project.loop, audioLinked, videoAudioSig]);

    useEffect(() => {
        previewSizeRef.current = previewSize;
        if (!exportingRef.current) engineRef.current?.setSize(previewSize.w, previewSize.h);
    }, [previewSize]);

    // Which codecs the graphics card encodes at the chosen size.
    useEffect(() => {
        if (!exportSupported()) return undefined;
        let cancelled = false;
        probeCodecs({ width: format.width, height: format.height, fps: outputFps, bitrate: project.output.bitrate * 1e6 })
            .then((r) => {
                if (!cancelled) setCodecs(r);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [format, outputFps, project.output.bitrate]);

    // The preview loop.
    useEffect(() => {
        let raf = 0;
        let last = performance.now();
        let lastShown = 0;
        const tick = (now) => {
            raf = requestAnimationFrame(tick);
            const dt = Math.min(0.1, (now - last) / 1000);
            last = now;
            const engine = engineRef.current;
            if (!engine || exportingRef.current) return;
            const p = projectRef.current;
            const loop = Math.max(1, p.loop);
            if (playingRef.current) timeRef.current = (timeRef.current + dt) % loop;
            const t = timeRef.current;
            // Sync real-time WebAudio playback with WebGL clock t
            if (audioCtrlRef.current) {
                audioCtrlRef.current.sync({
                    project: p,
                    decodedMap: audioDecodedRef.current,
                    t,
                    playing: playingRef.current && !exportingRef.current,
                    loop,
                });
            }
            const liveB = audioCtrlRef.current?.getLiveBands();
            const liveExt = liveMgrRef.current?.sampleLiveAudio();
            const preB = sampleAudioBandsAt(audioBandsTimelineRef.current, t);
            const audioBands = {
                sub: Math.max(liveB?.sub || 0, liveExt?.bands?.sub || 0, preB.sub || 0),
                bass: Math.max(liveB?.bass || 0, liveExt?.bands?.bass || 0, preB.bass || 0),
                mids: Math.max(liveB?.mids || 0, liveExt?.bands?.mids || 0, preB.mids || 0),
                highs: Math.max(liveB?.highs || 0, liveExt?.bands?.highs || 0, preB.highs || 0),
                rms: Math.max(liveB?.rms || 0, liveExt?.bands?.rms || 0, preB.rms || 0),
                byTrack: preB.byTrack || {},
                loudness: preB.loudness || null,
            };
            if (audioBandsTimelineRef.current && !((liveExt?.bands?.rms || 0) > 0.01 && !(preB.rms > 0.001))) {
                Object.defineProperty(audioBands, '_timeline', {
                    value: preB._timeline || audioBandsTimelineRef.current,
                    enumerable: false,
                });
            }
            // Videos follow the loop's clock (layerClipTimes): the frame of
            // their section for this moment, and in a cross-faded loop or
            // Optical Flow slow-motion, the adjacent frame on a second player.
            const xfade = new Map();
            const optFlow = new Map();
            const scrub = scrubRef.current;
            for (let lIdx = 0; lIdx < p.layers.length; lIdx++) {
                const layer = p.layers[lIdx];
                if (layer.kind !== 'video') continue;
                const usedAsStencil = lIdx > 0 && isVisualLayerRendered(p.layers[lIdx - 1], p.layers) && getTrackMatteModeIndex(p.layers[lIdx - 1]?.trackMatte) > 0;
                const el = sourcesRef.current.get(layer.id);
                if (el && el.readyState >= 2) {
                    healthRef.current.ok.set(layer.id, now);
                    const pic = pictureRef.current.get(layer.id);
                    if (pic) pic.seen = true;
                }
                if (!el || !(el.duration > 0)) continue;
                const el2 = sourcesRef.current.get(`${layer.id}#b`);
                if (!isVisualLayerRendered(layer, p.layers) && !usedAsStencil) {
                    if (!el.paused) el.pause();
                    if (el2 && !el2.paused) el2.pause();
                    continue;
                }
                if (scrub && scrub.id === layer.id) {
                    follow(el, scrub.time, false, 1);
                    continue;
                }
                const c = layerClipTimes(layer, el.duration, t, loop);
                const hasSpeedCurve = Array.isArray(layer.keyframes?.speed) && layer.keyframes.speed.length > 0;
                const native = playingRef.current && layer.mode !== 'bounce' && !layer.reverse && !hasSpeedCurve && !layer.opticalFlow;
                const rate = layerEffectiveSpeed(layer, el.duration, loop);
                // A seek aimed ahead stops at the section's end.
                const end = layerSection(layer, el.duration).outP;
                follow(el, c.head, native, rate, end);
                if (playingRef.current) {
                    const n = healthRef.current.counts.get(layer.id) || { frames: 0, late: 0 };
                    n.frames += 1;
                    if (el.seeking || el.readyState < 2) n.late += 1;
                    healthRef.current.counts.set(layer.id, n);
                }
                const hasSplitSegments = Array.isArray(layer.segments) && layer.segments.length > 1;
                if (layer.mode === 'crossfade' || hasSplitSegments || layer.opticalFlow) {
                    let tail = el2;
                    if (!tail) {
                        tail = cloneVideo(el);
                        sourcesRef.current.set(`${layer.id}#b`, tail);
                    }
                    if (c.tail !== null && c.tail !== undefined) {
                        follow(tail, c.tail, layer.opticalFlow ? false : native, rate, end);
                        xfade.set(layer.id, c.xfade || 0);
                        if (c.optFlow) optFlow.set(layer.id, c.optFlow);
                    } else if (layer.mode === 'crossfade' && native && c.rest - c.head < 0.4 * rate) {
                        // Just before the seam: already rolling in step with
                        // the first player, so it takes over without a start.
                        follow(tail, c.head, true, rate, end);
                    } else if (layer.mode === 'crossfade') {
                        // Waits, paused, where the next fade begins.
                        follow(tail, c.rest, false, rate);
                    } else if (!tail.paused) {
                        tail.pause();
                    }
                } else if (el2 && !el2.paused) {
                    el2.pause();
                }
            }
            let visualizerData = null;
            if (p.layers.some((l) => l.kind === 'visualizer')) {
                const pcm = audioBandsTimelineRef.current?.pcm || null;
                const byTrack = {};
                let masterBytes = null;
                const liveBytes = liveExt?.visInput ? computeVisualizerTextureBytes(liveExt.visInput) : null;
                if (liveBytes) byTrack.live = liveBytes;
                for (const vl of p.layers) {
                    if (vl.kind !== 'visualizer') continue;
                    const srcKey = vl.audioSource || 'master';
                    if (srcKey === 'master') {
                        if (!masterBytes) {
                            if (pcm?.left?.length) {
                                masterBytes = computeVisualizerTextureBytes({ left: pcm.left, right: pcm.right, sampleRate: pcm.sampleRate, t });
                            } else if (liveBytes) {
                                masterBytes = liveBytes;
                            }
                        }
                    } else if (srcKey !== 'live' && pcm?.byTrack?.[srcKey] && !byTrack[srcKey]) {
                        const tr = pcm.byTrack[srcKey];
                        byTrack[srcKey] = computeVisualizerTextureBytes({ left: tr.left, right: tr.right, sampleRate: pcm.sampleRate, t });
                    }
                }
                visualizerData = { master: masterBytes || liveBytes, byTrack };
            }
            // dt: what the trails do from one picture to the next follows the
            // time it stands for, so the preview shows what the export will,
            // whatever rate the card manages (engine.js, paramsForStep).
            engine.render(p, t, sourcesRef.current, {
                bypass: bypassRef.current,
                xfade,
                optFlow,
                visualizerData,
                dt: playingRef.current ? dt : 0,
                audioBands,
                splitCompare: splitCompareRef.current.enabled && !activeSnapshotIdRef.current ? splitCompareRef.current : null,
            });
            if (now - lastShown > 120) {
                lastShown = now;
                setTimeShown(t);
                if (hasActiveAudioOrTriggerClips(p) || liveExt) setLiveAudioBands(audioBands);
            }
            // Every 2 s: how each visible video layer fares (see `health`).
            const h = healthRef.current;
            if (now - h.at > 2000) {
                const next = {};
                for (const layer of p.layers) {
                    if (layer.kind !== 'video' || !layer.visible) continue;
                    const el = sourcesRef.current.get(layer.id);
                    if (!el) continue;
                    const n = h.counts.get(layer.id);
                    let issue = null;
                    if (el.error) issue = 'error';
                    else if (now - (h.ok.get(layer.id) ?? now) > 6000) issue = 'nopicture';
                    else if (n && n.frames >= 30 && n.late / n.frames > 0.25) issue = 'lag';
                    next[layer.id] = {
                        issue,
                        rs: el.readyState,
                        t: Math.round((el.currentTime || 0) * 10) / 10,
                        seeking: el.seeking,
                        paused: el.paused,
                        code: el.error?.code || 0,
                        err: el.error ? `${el.error.code} ${el.error.message || ''}`.trim() : '',
                    };
                }
                const key = JSON.stringify(next);
                if (key !== h.key) {
                    h.key = key;
                    setHealth(next);
                }
                h.counts.clear();
                h.at = now;
            }
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, []);

    // ---- media

    // `handle`, when the file came with one: remembered, so the layer finds
    // its file again next time (projectFolder.js).
    const attachMedia = useCallback((layerId, file, handle = null) => {
        if (handle) rememberFile(layerId, handle);
        const is3d = isModel3DFileName(file.name);
        const old = sourcesRef.current.get(layerId);
        if (old) {
            if (old instanceof HTMLVideoElement) old.pause();
            if (old.src) URL.revokeObjectURL(old.src);
            sourcesRef.current.delete(layerId);
            engineRef.current?.forgetSource(layerId);
        }
        const oldTail = sourcesRef.current.get(`${layerId}#b`);
        if (oldTail) {
            oldTail.pause();
            sourcesRef.current.delete(`${layerId}#b`);
            engineRef.current?.forgetSource(`${layerId}#b`);
        }
        filesRef.current.set(layerId, file);
        // A new file has six seconds to show a picture before it counts as without one.
        healthRef.current.ok.set(layerId, performance.now());
        pictureRef.current.set(layerId, { at: performance.now(), seen: is3d });
        setLinked((m) => ({ ...m, [layerId]: true }));
        if (is3d) {
            file.arrayBuffer()
                .then((buf) => {
                    const mesh = parseModel3DFileBytes(buf, file.name);
                    engineRef.current?.setModel3DMesh(layerId, mesh);
                    setModel3dStats((prev) => ({
                        ...prev,
                        [layerId]: {
                            triangleCount: mesh?.triangleCount || 0,
                            vertexCount: mesh?.vertexCount || 0,
                        },
                    }));
                })
                .catch((err) => {
                    setFileNote({ id: layerId, text: `Maillage 3D illisible : ${err?.message || err}` });
                });
            return;
        }
        const url = URL.createObjectURL(file);
        const isVideo = file.type.startsWith('video/');
        if (isVideo) {
            const v = document.createElement('video');
            v.muted = true;
            v.loop = true;
            v.playsInline = true;
            v.preload = 'auto';
            v.src = url;
            v.addEventListener('loadedmetadata', () => {
                setMediaInfo((m) => ({ ...m, [layerId]: { duration: v.duration, w: v.videoWidth, h: v.videoHeight } }));
            }, { once: true });
            sourcesRef.current.set(layerId, v);

            // Chantier #1: probe native audio stream asynchronously (~5 ms) and auto-decode if already enabled
            probeVideoHasAudio(file)
                .then((pInfo) => {
                    setVideoAudioProbes((prev) => ({ ...prev, [layerId]: Boolean(pInfo?.hasAudio) }));
                    const curLayer = (projectRef.current?.layers || []).find((x) => x.id === layerId);
                    if (pInfo?.hasAudio && curLayer?.videoAudioEnabled) {
                        extractAudioFromVideoFile(file, { makeWavFile: false })
                            .then(({ decoded }) => {
                                if (decoded) {
                                    audioDecodedRef.current.set(`video:${layerId}`, decoded);
                                    setAudioLinked((prev) => ({ ...prev, [`video:${layerId}`]: true }));
                                }
                            })
                            .catch(() => {});
                    }
                })
                .catch(() => {});
        } else {
            const img = new Image();
            img.src = url;
            img.decode().then(() => {
                setMediaInfo((m) => ({ ...m, [layerId]: { duration: 0, w: img.naturalWidth, h: img.naturalHeight } }));
            }).catch(() => {});
            sourcesRef.current.set(layerId, img);
        }
    }, []);

    // Layer `layerId` without a file again (the one it held is not the one
    // its project asks for): it looks for its own (relinkFrom…).
    const releaseMedia = useCallback((layerId) => {
        liveMgrRef.current?.closeLayerStream(layerId);
        for (const key of [layerId, `${layerId}#b`]) {
            const el = sourcesRef.current.get(key);
            if (!el) continue;
            if (el instanceof HTMLVideoElement) el.pause();
            if (el.src) URL.revokeObjectURL(el.src);
            sourcesRef.current.delete(key);
            engineRef.current?.forgetSource(key);
        }
        filesRef.current.delete(layerId);
        audioDecodedRef.current.delete(`video:${layerId}`);
        pictureRef.current.delete(layerId);
        shownFileRef.current.delete(layerId);
        engineRef.current?.setModel3DMesh(layerId, null);
        setLinked((m) => {
            const next = { ...m };
            delete next[layerId];
            return next;
        });
    }, []);

    // Attach and decode an audio file for a clip on the NLE Timeline.
    const attachAudioClip = useCallback(async (clipId, file, handle = null) => {
        if (handle) rememberFile(clipId, handle);
        audioFilesRef.current.set(clipId, file);
        try {
            const decoded = await decodeAudioFile(file);
            audioDecodedRef.current.set(clipId, decoded);
            if (file?.name) audioDecodedRef.current.set(file.name, decoded);
            const peaks = decoded.peaks || extractWaveformPeaks(decoded, 320);
            setAudioPeaks((prev) => ({
                ...prev,
                [clipId]: peaks,
                ...(file?.name ? { [file.name]: peaks } : {}),
            }));
            setAudioLinked((prev) => ({
                ...prev,
                [clipId]: true,
                ...(file?.name ? { [file.name]: true } : {}),
            }));
            if (decoded.bpmInfo) {
                setAudioBpmMap((prev) => ({
                    ...prev,
                    [clipId]: decoded.bpmInfo,
                    ...(file?.name ? { [file.name]: decoded.bpmInfo } : {}),
                }));
                setBeatMarkers((prev) => (prev.length > 0 ? prev : (decoded.bpmInfo.beats || [])));
                setTimelineBpm((prev) => (prev > 0 ? prev : decoded.bpmInfo.bpm));
            }
            // Update clip duration & end if it was initialized with a placeholder duration
            amend((p) => {
                if (!Array.isArray(p.audioTracks)) return p;
                return {
                    ...p,
                    audioTracks: p.audioTracks.map((tr) => ({
                        ...tr,
                        clips: (tr.clips || []).map((c) => {
                            if (c.id !== clipId) return c;
                            const dur = decoded.duration || c.duration || p.loop;
                            const start = c.start ?? c.timelineStart ?? 0;
                            const curEnd = c.end ?? c.timelineEnd ?? p.loop;
                            const end = c.userTrimmedEnd ? Math.min(p.loop, curEnd) : Math.min(p.loop, start + dur / (c.speed || 1));
                            const validEnd = Math.max(start + 0.1, end);
                            return { ...c, duration: dur, start, end: validEnd, timelineStart: start, timelineEnd: validEnd };
                        }),
                    })),
                };
            });
        } catch (err) {
            setFolderNote(`${tx('Décodage audio impossible pour', 'Audio decode failed for')} ${file.name}: ${err.message}`);
        }
    }, [amend, tx]);

    const relinkSingleAudioClip = useCallback(async (trackId, clip) => {
        if (!clip?.id) return;
        if (!filePickerSupported()) {
            relinkAudioTargetRef.current = { trackId, clipId: clip.id };
            audioInputRef.current?.click();
            return;
        }
        try {
            const [picked] = await pickAudioFiles({
                multiple: false,
                startIn: folderStatusRef.current === 'ready' ? dirRef.current : undefined,
            });
            if (!picked) return;
            update((p) => ({
                ...p,
                audioTracks: (p.audioTracks || []).map((tr) => (
                    tr.id === trackId
                        ? {
                            ...tr,
                            clips: (tr.clips || []).map((c) => (
                                c.id === clip.id ? { ...c, name: picked.file.name, file: picked.file.name } : c
                            )),
                        }
                        : tr
                )),
            }));
            await attachAudioClip(clip.id, picked.file, picked.handle);
        } catch (err) {
            if (err?.name !== 'AbortError') {
                setFolderNote(`${tx('Fichier audio inaccessible', 'Audio file unreachable')}: ${err.message}`);
            }
        }
    }, [attachAudioClip, update, tx]);

    // Synchronise la grille BPM de la Timeline, les marqueurs de transients (Beat Markers)
    // et la cadence des effets Sidechain Pump / Gate sur le BPM détecté d'un clip audio.
    const syncProjectToBpm = useCallback((bpmInfo, clip = null) => {
        if (!bpmInfo || !bpmInfo.bpm) return;
        const bpm = Number(bpmInfo.bpm);
        setTimelineBpm(bpm);
        const offset = Number(clip?.start ?? clip?.timelineStart ?? 0) || 0;
        const speed = Math.max(0.1, Number(clip?.speed) || 1);
        const inOffset = Number(clip?.offset ?? clip?.inOffset) || 0;
        if (Array.isArray(bpmInfo.beats) && bpmInfo.beats.length > 0) {
            const mapped = bpmInfo.beats
                .map((b) => offset + (b - inOffset) / speed)
                .filter((bt) => bt >= 0 && bt <= (projectRef.current.loop || 30));
            setBeatMarkers(mapped);
        }
        const pumpRate = Number((bpm / 60).toFixed(3));
        const gateRate = Number(((bpm / 60) * 4).toFixed(3));
        const syncFxList = (list = []) => list.map((fx) => {
            if (fx.type === 'pump') return { ...fx, params: { ...fx.params, rateHz: pumpRate } };
            if (fx.type === 'gate') return { ...fx, params: { ...fx.params, rateHz: gateRate } };
            return fx;
        });
        update((p) => ({
            ...p,
            masterAudioEffects: syncFxList(p.masterAudioEffects || []),
            audioTracks: (p.audioTracks || []).map((tr) => ({
                ...tr,
                effects: syncFxList(tr.effects || []),
            })),
        }), 'bpmSync');
        setExportMsg(tx(
            `Grille BPM calée sur ${bpm} BPM (${(bpmInfo.beats || []).length} transients · Sidechain Pump à ${pumpRate} Hz, Gate 1/16 à ${gateRate} Hz).`,
            `BPM Grid synced to ${bpm} BPM (${(bpmInfo.beats || []).length} transients · Sidechain Pump at ${pumpRate} Hz, 1/16 Gate at ${gateRate} Hz).`,
        ));
    }, [update, tx]);

    // Séparation locale hors-ligne en 4 Stems STFT (Kick, Drums, Bass, Vocals) -> Pistes Ghost Triggers 👻
    const extractStemsFromClip = useCallback(async (track, clip) => {
        if (!clip?.id || stemExtractingClipId) return;
        let decoded = audioDecodedRef.current.get(clip.id)
            || (clip.file ? audioDecodedRef.current.get(clip.file) : null)
            || (clip.name ? audioDecodedRef.current.get(clip.name) : null);

        if (!decoded) {
            const rawFile = audioFilesRef.current.get(clip.id);
            if (rawFile) {
                try {
                    decoded = await decodeAudioFile(rawFile);
                    audioDecodedRef.current.set(clip.id, decoded);
                } catch {
                    decoded = null;
                }
            }
        }
        if (!decoded) {
            setExportMsg(tx(
                'Rechargez d’abord ce fichier audio avant d’extraire ses 4 Stems.',
                'Relink this audio clip first before extracting its 4 Stems.',
            ));
            return;
        }

        setStemExtractingClipId(clip.id);
        setStemExtractProgress(0);
        try {
            const stems = await separateAudioStems(decoded, {
                onProgress: (p) => setStemExtractProgress(p),
                yieldChunks: true,
            });

            const baseSlug = fileSlug((clip.name || 'audio').replace(/\.[^.]+$/, '')) || 'track';
            const ctx = getSharedAudioContext();
            const createdTracks = [];
            const trackIdMap = {};
            const newPeaks = {};
            const newLinked = {};
            const newBpm = {};
            const filesToStore = [];

            for (let idx = 0; idx < STEM_DEFINITIONS.length; idx++) {
                const def = STEM_DEFINITIONS[idx];
                const st = stems[def.key];
                if (!st) continue;

                const stemFileName = `${baseSlug}-stem-${def.key}.wav`;
                const wavBytes = encodeStereoWavBytes(st.left, st.right, st.sampleRate);
                const stemFile = new File([wavBytes], stemFileName, { type: 'audio/wav' });

                let audioBuffer = null;
                if (ctx && st.left.length > 0) {
                    try {
                        audioBuffer = ctx.createBuffer(2, st.left.length, st.sampleRate);
                        audioBuffer.getChannelData(0).set(st.left);
                        audioBuffer.getChannelData(1).set(st.right);
                    } catch {
                        audioBuffer = null;
                    }
                }

                const bpmInfo = {
                    bpm: st.bpm || 120,
                    confidence: 0.9,
                    firstBeatSec: 0,
                    beats: st.beats || [],
                };

                const stemDecoded = {
                    audioBuffer,
                    sampleRate: st.sampleRate,
                    numberOfChannels: 2,
                    length: st.left.length,
                    duration: st.duration,
                    left: st.left,
                    right: st.right,
                    peaks: st.peaks,
                    bpmInfo,
                };

                const ghostTrack = {
                    ...createAudioTrack((projectRef.current.audioTracks?.length || 1) + idx),
                    name: `${def.label} (${(clip.name || '').replace(/\.[^.]+$/, '').slice(0, 14)})`,
                    color: def.color,
                    ghostTrigger: true,
                };
                const ghostClip = {
                    ...createAudioClip({
                        name: stemFileName,
                        file: stemFileName,
                        duration: st.duration,
                        start: clip.start ?? clip.timelineStart ?? 0,
                        loop: projectRef.current.loop,
                    }),
                    start: clip.start ?? clip.timelineStart ?? 0,
                    end: clip.end ?? clip.timelineEnd ?? projectRef.current.loop,
                    timelineStart: clip.start ?? clip.timelineStart ?? 0,
                    timelineEnd: clip.end ?? clip.timelineEnd ?? projectRef.current.loop,
                    offset: clip.offset ?? 0,
                    speed: clip.speed ?? 1,
                    loopClip: Boolean(clip.loopClip),
                    userTrimmedEnd: true,
                };
                ghostTrack.clips = [ghostClip];

                audioFilesRef.current.set(ghostClip.id, stemFile);
                audioDecodedRef.current.set(ghostClip.id, stemDecoded);
                audioDecodedRef.current.set(stemFileName, stemDecoded);
                newPeaks[ghostClip.id] = st.peaks;
                newPeaks[stemFileName] = st.peaks;
                newLinked[ghostClip.id] = true;
                newLinked[stemFileName] = true;
                newBpm[ghostClip.id] = bpmInfo;
                newBpm[stemFileName] = bpmInfo;

                createdTracks.push(ghostTrack);
                trackIdMap[def.key] = ghostTrack.id;
                filesToStore.push({ clipId: ghostClip.id, file: stemFile });
            }

            setAudioPeaks((prev) => ({ ...prev, ...newPeaks }));
            setAudioLinked((prev) => ({ ...prev, ...newLinked }));
            setAudioBpmMap((prev) => ({ ...prev, ...newBpm }));

            update((p) => ({
                ...p,
                audioTracks: [...(p.audioTracks || []), ...createdTracks],
            }), 'extractStems');

            setLastStemTrackIds(trackIdMap);
            setTimelineOpen(true);
            setExportMsg(tx(
                '4 Stems STFT extraits localement (Kick, Drums, Bass, Vocals) en pistes Ghost Triggers ! Cliquez sur « Auto-Mapper Stems » pour animer vos effets.',
                '4 local STFT Stems extracted (Kick, Drums, Bass, Vocals) as Ghost Trigger tracks! Click "Auto-Map Stems" to drive your visual effects.',
            ));

            const dir = dirRef.current;
            if (dir && folderStatusRef.current === 'ready') {
                for (const item of filesToStore) {
                    storeInFolder(dir, item.file).catch(() => {});
                }
            }
        } catch (err) {
            setExportMsg(`${tx('Échec de la séparation STFT', 'STFT Stem separation failed')}: ${err?.message || err}`);
        } finally {
            setStemExtractingClipId(null);
            setStemExtractProgress(0);
        }
    }, [stemExtractingClipId, update, tx]);

    const autoMapExtractedStems = useCallback(() => {
        if (!lastStemTrackIds) return;
        update((p) => applyAutoStemAudioModToProject(p, lastStemTrackIds, newEffect), 'autoMapStems');
        setSidebarMode('visual');
        setRightCollapsed(false);
        setExportMsg(tx(
            'Stems Ghost Triggers routés vers la Modulation audio : Kick → Aberration Chromatique, Drums → Glitch, Bass → Warp, Vocals → Halation !',
            'Ghost Trigger Stems routed to Audio Modulation: Kick → Chromatic Aberration, Drums → Glitch, Bass → Warp, Vocals → Halation!',
        ));
    }, [lastStemTrackIds, update, tx]);

    // Add one or more audio files as clips on an audio track (creating a track if none exists).
    const addAudioFiles = useCallback((files, { trackId = null, startTime = 0, startSec = 0, fromFolder = false, handles = [] } = {}) => {
        const picked = [...files]
            .map((f, i) => ({ f, h: handles[i] || null }))
            .filter(({ f }) => f.type.startsWith('audio/') || isAudioFileName(f.name));
        if (!picked.length) return;
        const createdClips = [];
        update((p) => {
            const tracks = Array.isArray(p.audioTracks) && p.audioTracks.length
                ? p.audioTracks.map((t) => ({ ...t, clips: [...(t.clips || [])] }))
                : [createAudioTrack(0)];
            let targetIdx = trackId ? tracks.findIndex((t) => t.id === trackId) : 0;
            if (targetIdx < 0) targetIdx = 0;
            let cursor = Math.max(0, Math.min(p.loop - 0.5, Number(startSec || startTime) || 0));
            picked.forEach(({ f, h }) => {
                const clip = createAudioClip({
                    name: f.name,
                    file: f.name,
                    duration: p.loop,
                    start: cursor,
                    loop: p.loop,
                });
                tracks[targetIdx].clips.push(clip);
                createdClips.push({ clip, f, h });
                cursor = Math.min(p.loop - 0.5, cursor + 4);
            });
            return { ...p, audioTracks: tracks };
        });
        setTimelineOpen(true);
        if (createdClips.length) setSelectedAudioClipId(createdClips[createdClips.length - 1].clip.id);
        createdClips.forEach(({ clip, f, h }) => {
            attachAudioClip(clip.id, f, h);
        });
        const dir = dirRef.current;
        if (!dir || fromFolder || folderStatusRef.current !== 'ready') return;
        createdClips.forEach(({ clip, f, h }) => {
            if (h) return;
            storeInFolder(dir, f)
                .then((name) => {
                    if (name !== clip.file) {
                        amend((p) => ({
                            ...p,
                            audioTracks: (p.audioTracks || []).map((tr) => ({
                                ...tr,
                                clips: (tr.clips || []).map((c) => (c.id === clip.id ? { ...c, file: name } : c)),
                            })),
                        }));
                    }
                    listMedia(dir).then(setFolderFiles).catch(() => {});
                })
                .catch(() => {});
        });
    }, [attachAudioClip, update, amend]);

    const addAudioFromPicker = async (trackId = null) => {
        audioTargetTrackRef.current = trackId;
        if (!filePickerSupported()) {
            audioInputRef.current?.click();
            return;
        }
        try {
            const picked = await pickAudioFiles({ startIn: folderStatusRef.current === 'ready' ? dirRef.current : undefined });
            if (picked.length) {
                addAudioFiles(picked.map((x) => x.file), { trackId, handles: picked.map((x) => x.handle) });
            }
        } catch (err) {
            if (err?.name !== 'AbortError') setFolderNote(`Fichiers audio inaccessibles : ${err.message}`);
        }
    };

    const importLocalAudioPath = useCallback(async (itemOrPath, trackId = null) => {
        const diskPath = typeof itemOrPath === 'string' ? itemOrPath : itemOrPath?.path;
        const fallbackName = (typeof itemOrPath === 'object' && itemOrPath?.name) || (diskPath ? diskPath.split(/[\\/]/).pop() : 'audio.wav');
        if (!diskPath || typeof window === 'undefined' || !window.kaonaCreateDesktop?.readLocalFile) return;
        try {
            const res = await window.kaonaCreateDesktop.readLocalFile(diskPath);
            if (!res?.ok || !res.buffer) {
                setFolderNote(`${tx('Lecture impossible', 'Cannot read file')}: ${res?.error || fallbackName}`);
                return;
            }
            const finalName = res.name || fallbackName;
            const file = new File([res.buffer], finalName, {
                type: res.mime || 'audio/wav',
                lastModified: res.mtime || Date.now(),
            });
            const handle = makeDesktopFileHandle(diskPath, finalName);
            addAudioFiles([file], { trackId, handles: [handle] });
        } catch (err) {
            setFolderNote(`${tx('Import audio impossible', 'Audio import failed')}: ${err.message}`);
        }
    }, [addAudioFiles, tx]);

    // New layers for these files. A file that came with a handle stays where
    // it is: the layer finds it again through the handle, so a video of
    // several GB is never kept twice. Only a file without one (the plain
    // file input) is copied into the project folder, which is then the only
    // way to find it again; the layer keeps the name it has there.
    const addFiles = useCallback((files, { fromFolder = false, handles = [] } = {}) => {
        const all = [...files].map((f, i) => ({ f, h: handles[i] || null }));

        // Chantier #2: polices .ttf / .otf / .woff / .woff2 déposées directement dans la fenêtre
        const fontPicked = all.filter(({ f }) => /\.(ttf|otf|woff2?)$/i.test(f.name || ''));
        if (fontPicked.length) {
            Promise.all(fontPicked.map(({ f }) => registerCustomFontFile(f)))
                .then((entries) => {
                    const valid = entries.filter(Boolean);
                    if (valid.length) {
                        setExportMsg(tx(
                            `✦ Police importée : ${valid.map((e) => e.family).join(', ')}`,
                            `✦ Font imported: ${valid.map((e) => e.family).join(', ')}`,
                        ));
                    }
                })
                .catch(() => {});
        }

        const audioPicked = all.filter(({ f }) => f.type.startsWith('audio/') || isAudioFileName(f.name));
        if (audioPicked.length) {
            addAudioFiles(audioPicked.map((x) => x.f), { fromFolder, handles: audioPicked.map((x) => x.h) });
        }
        const picked = all.filter(({ f }) => f.type.startsWith('video/') || f.type.startsWith('image/') || isModel3DFileName(f.name));
        if (!picked.length) return;
        const layers = picked.map(({ f, h }) => {
            const layer = isModel3DFileName(f.name)
                ? model3dLayer('torusKnot', f.name)
                : mediaLayer(f.type.startsWith('video/') ? 'video' : 'image', f.name);
            attachMedia(layer.id, f, h);
            return layer;
        });
        update((p) => ({ ...p, layers: [...p.layers, ...layers] }));
        setSelectedLayer(layers[layers.length - 1].id);
        const dir = dirRef.current;
        if (!dir || fromFolder || folderStatusRef.current !== 'ready') return;
        layers.forEach((layer, i) => {
            const { f, h } = picked[i];
            if (h) return;
            setFolderNote(`Copie de ${f.name} dans « ${dir.name} »…`);
            storeInFolder(dir, f)
                .then((name) => {
                    if (name !== layer.file) {
                        // The file held is the one now named so in the
                        // folder: part of adding it, undone with it.
                        shownFileRef.current.set(layer.id, name);
                        amend((p) => ({ ...p, layers: p.layers.map((l) => (l.id === layer.id ? { ...l, file: name } : l)) }));
                    }
                    setFolderNote(`${name} est dans « ${dir.name} ».`);
                    listMedia(dir).then(setFolderFiles).catch(() => {});
                })
                .catch((err) => setFolderNote(`Copie impossible de ${f.name} : ${err.message}`));
        });
    }, [attachMedia, addAudioFiles, update, amend]);

    // ---- project folder

    // Every layer and audio clip without its file finds it in the folder, by name (including subfolders).
    const relinkFromFolder = useCallback(async (dir) => {
        let found = 0;
        const stillMissing = [];
        const rejectedPaths = [];
        for (const layer of projectRef.current.layers) {
            if (isProceduralLayer(layer) || filesRef.current.has(layer.id)) continue;
            const rawWanted = String(layer.file || layer.name || '').trim();
            const wanted = cleanMediaName(rawWanted);
            if (rawWanted && (rawWanted !== wanted || rawWanted === '.' || rawWanted === '..')) {
                rejectedPaths.push(wanted || rawWanted);
                continue;
            }
            const file = await readFromFolder(dir, wanted);
            if (file) {
                attachMedia(layer.id, file);
                found++;
            } else if (wanted) {
                stillMissing.push({ kind: 'layer', id: layer.id, name: wanted });
            }
        }
        for (const track of projectRef.current.audioTracks || []) {
            for (const clip of track.clips || []) {
                if (audioFilesRef.current.has(clip.id)) continue;
                const rawWanted = String(clip.file || clip.name || '').trim();
                const wanted = cleanMediaName(rawWanted);
                if (rawWanted && (rawWanted !== wanted || rawWanted === '.' || rawWanted === '..')) {
                    rejectedPaths.push(wanted || rawWanted);
                    continue;
                }
                const file = await readFromFolder(dir, wanted);
                if (file) {
                    await attachAudioClip(clip.id, file);
                    found++;
                } else if (wanted) {
                    stillMissing.push({ kind: 'audio', id: clip.id, name: wanted });
                }
            }
        }
        if (rejectedPaths.length > 0) {
            setFolderNote(tx(
                `Chemin de média non autorisé hors du dossier projet ignoré : ${rejectedPaths.join(', ')}`,
                `Media path outside project folder ignored: ${rejectedPaths.join(', ')}`,
            ));
        }
        // Also scan subdirectories of `dir` for any remaining missing files
        if (stillMissing.length > 0 && dir) {
            try {
                const subRes = await smartLocateMedia(
                    stillMissing.map((m) => m.name),
                    { chooseFolder: false, promptIfNotFound: false, startIn: dir },
                );
                for (const item of stillMissing) {
                    const hit = subRes.found.get(item.name);
                    if (!hit) continue;
                    if (item.kind === 'layer') {
                        attachMedia(item.id, hit.file, hit.handle);
                        found++;
                    } else {
                        await attachAudioClip(item.id, hit.file, hit.handle);
                        found++;
                    }
                }
            } catch {
                // Ignore subfolder scan error
            }
        }
        return found;
    }, [attachMedia, attachAudioClip, tx]);

    // Smart Locate: scans folders & subfolders recursively to find missing media files
    const runSmartLocate = useCallback(async ({ targetLayerId = null, chooseFolder = false, silent = false } = {}) => {
        const missingItems = [];
        for (const layer of projectRef.current.layers) {
            if (isProceduralLayer(layer) || filesRef.current.has(layer.id)) continue;
            const wanted = cleanMediaName(layer.file || layer.name);
            if (wanted) missingItems.push({ kind: 'layer', id: layer.id, name: wanted });
        }
        for (const track of projectRef.current.audioTracks || []) {
            for (const clip of track.clips || []) {
                if (audioFilesRef.current.has(clip.id)) continue;
                const wanted = cleanMediaName(clip.file || clip.name);
                if (wanted) missingItems.push({ kind: 'audio', id: clip.id, name: wanted });
            }
        }
        if (missingItems.length === 0) return 0;

        // Put targetLayerId's file first if clicked from a specific layer row
        if (targetLayerId) {
            missingItems.sort((a, b) => (a.id === targetLayerId ? -1 : b.id === targetLayerId ? 1 : 0));
        }

        if (!silent) setSmartLocating(targetLayerId || 'all');
        try {
            const { found, scannedDir } = await smartLocateMedia(
                missingItems.map((m) => m.name),
                {
                    chooseFolder,
                    promptIfNotFound: !silent,
                    startIn: folderStatusRef.current === 'ready' ? dirRef.current : null,
                },
            );
            let relinked = 0;
            for (const item of missingItems) {
                const hit = found.get(item.name);
                if (!hit) continue;
                if (item.kind === 'layer') {
                    attachMedia(item.id, hit.file, hit.handle);
                    relinked++;
                    if (item.id === targetLayerId) {
                        setFileNote({ id: item.id, text: `✦ ${hit.file.name} localisé automatiquement.` });
                    }
                } else {
                    await attachAudioClip(item.id, hit.file, hit.handle);
                    relinked++;
                }
            }
            if (relinked > 0) {
                const where = scannedDir ? ` dans « ${scannedDir} »` : '';
                setFolderNote(`✦ Smart Locate : ${relinked} fichier${relinked > 1 ? 's' : ''} retrouvé${relinked > 1 ? 's' : ''} et relié${relinked > 1 ? 's' : ''}${where}.`);
            } else if (!silent) {
                setFolderNote('Smart Locate : aucun fichier correspondant trouvé dans ce dossier. Essaie un dossier parent ou un disque (ex. D:\\).');
            }
            return relinked;
        } catch (err) {
            if (!silent && err?.name !== 'AbortError') {
                setFolderNote(`Smart Locate : ${err?.message || 'scan annulé'}`);
            }
            return 0;
        } finally {
            if (!silent) setSmartLocating(null);
        }
    }, [attachMedia, attachAudioClip]);

    // Every layer and audio clip without its file reads it through the handle it
    // remembers: at once when the browser allows it, else the layer waits
    // for one click (`ask`, within that click).
    const relinkFromHandles = useCallback(async (ask = false) => {
        const waiting = [];
        let found = 0;
        for (const layer of projectRef.current.layers) {
            if (isProceduralLayer(layer) || filesRef.current.has(layer.id)) continue;
            const wanted = cleanMediaName(layer.file || layer.name);
            const handle = await rememberedFile(layer.id, wanted);
            if (!handle) continue;
            const perm = await filePermission(handle, ask);
            if (perm !== 'granted') {
                if (perm === 'prompt') waiting.push(layer.id);
                continue;
            }
            try {
                attachMedia(layer.id, await handle.getFile());
                found++;
            } catch {
                // Moved or deleted since: the layer asks for its file.
            }
        }
        for (const track of projectRef.current.audioTracks || []) {
            for (const clip of track.clips || []) {
                if (audioFilesRef.current.has(clip.id)) continue;
                const handle = await rememberedFile(clip.id, clip.file || clip.name);
                if (!handle) continue;
                const perm = await filePermission(handle, ask);
                if (perm !== 'granted') {
                    if (perm === 'prompt') waiting.push(clip.id);
                    continue;
                }
                try {
                    await attachAudioClip(clip.id, await handle.getFile());
                    found++;
                } catch {
                    // Moved or deleted since.
                }
            }
        }
        setHandlesWaiting(waiting);
        return found;
    }, [attachMedia, attachAudioClip]);

    // Files picked in the browser's dialog, which hands back handles to
    // remember (the plain file input, where there is no such dialog).
    const addFromPicker = async () => {
        if (!filePickerSupported()) {
            fileInputRef.current?.click();
            return;
        }
        try {
            const picked = await pickMediaFiles({ startIn: folderStatusRef.current === 'ready' ? dirRef.current : undefined });
            addFiles(picked.map((x) => x.file), { handles: picked.map((x) => x.handle) });
        } catch (err) {
            if (err?.name !== 'AbortError') setFolderNote(`Fichiers inaccessibles : ${err.message}`);
        }
    };

    // Another file for a layer: the same place, settings and effects. Its
    // section too when the new video lasts as long as the old one (a new
    // render of the same clip); otherwise the whole new video plays. A layer
    // whose file is missing gets it back the same way. One step for Ctrl+Z,
    // which brings the former file back.
    const replaceLayerFile = useCallback(async (id, file, handle = null) => {
        const layer = projectRef.current.layers.find((l) => l.id === id);
        if (!layer || !file) return;
        const is3d = isModel3DFileName(file.name);
        if (isProceduralLayer(layer) && layer.kind !== 'model3d') return;
        if (!file.type.startsWith('video/') && !file.type.startsWith('image/') && !is3d) {
            setFileNote({ id, text: `${file.name} n’est ni une vidéo, ni une image, ni un objet 3D (.glb/.obj).` });
            return;
        }
        const kind = is3d ? 'model3d' : (file.type.startsWith('video/') ? 'video' : 'image');
        const cache = mediaCacheRef.current;
        const oldKey = layer.file || layer.name;
        const oldFile = filesRef.current.get(id);
        const oldEl = sourcesRef.current.get(id);
        const oldDuration = oldFile && oldEl instanceof HTMLVideoElement ? oldEl.duration : NaN;
        if (oldFile && !cache.has(`${id}|${oldKey}`)) cache.set(`${id}|${oldKey}`, { file: oldFile, handle: await rememberedFile(id, oldKey) });
        // Named after its new file, unless another layer already is.
        const taken = new Set(projectRef.current.layers.filter((l) => l.id !== id).map((l) => l.name));
        let name = file.name;
        for (let n = 2; taken.has(name); n++) name = `${file.name} (${n})`;
        cache.set(`${id}|${file.name}`, { file, handle });
        shownFileRef.current.set(id, file.name);
        attachMedia(id, file, handle);
        // Without a handle, the former one would open the former file next time.
        if (!handle) forgetFile(id);
        update((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? { ...l, kind, name, file: file.name } : l)) }));
        setLoopNote((n) => (n?.id === id ? null : n));
        const said = oldFile ? `${file.name} à la place de ${oldFile.name}.` : `${file.name} retrouvé.`;
        setFileNote({ id, text: said });
        const hasSection = [layer.in, layer.out].some((v) => v !== undefined && v !== null);
        if (kind === 'video' && oldFile && hasSection) {
            const v = sourcesRef.current.get(id);
            v.addEventListener('loadedmetadata', () => {
                if (!(oldDuration > 0) || Math.abs(v.duration - oldDuration) < 0.1) {
                    setFileNote({ id, text: `${said} Même durée : section gardée.` });
                    return;
                }
                amend((p) => ({
                    ...p,
                    layers: p.layers.map((l) => (l.id === id && cache.get(`${id}|${l.file}`)?.file === file ? { ...l, in: undefined, out: undefined } : l)),
                }));
                setFileNote({ id, text: `${said} Autre durée : la section reprend toute la vidéo.` });
            }, { once: true });
        }
        // With a project folder, copied there only when it came without a
        // handle, as a file added is.
        const dir = dirRef.current;
        if (handle || !dir || folderStatusRef.current !== 'ready') return;
        setFolderNote(`Copie de ${file.name} dans « ${dir.name} »…`);
        try {
            const stored = await storeInFolder(dir, file);
            if (stored !== file.name) {
                cache.set(`${id}|${stored}`, { file, handle });
                if (shownFileRef.current.get(id) === file.name) shownFileRef.current.set(id, stored);
                amend((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id && l.file === file.name ? { ...l, file: stored } : l)) }));
            }
            setFolderNote(`${stored} est dans « ${dir.name} ».`);
            listMedia(dir).then(setFolderFiles).catch(() => {});
        } catch (err) {
            setFolderNote(`Copie impossible de ${file.name} : ${err.message}`);
        }
    }, [attachMedia, update, amend]);

    // Each layer shows the file its `file` names (its name, for older ones).
    // After an undo or a redo across a replacement, the one replaceLayerFile
    // kept at hand is put back. A layer holding another file (a project or
    // a version opened over one whose layers have the same ids, as copies
    // do, but other files) lets it go and looks for its own.
    useEffect(() => {
        let released = false;
        for (const l of project.layers) {
            const file = filesRef.current.get(l.id);
            const want = l.file || l.name;
            const shown = shownFileRef.current.get(l.id) ?? file?.name;
            if (isProceduralLayer(l) || !file || shown === want) continue;
            const media = mediaCacheRef.current.get(`${l.id}|${want}`);
            if (media) {
                shownFileRef.current.set(l.id, want);
                if (file === media.file) continue;
                attachMedia(l.id, media.file, media.handle);
                if (!media.handle) forgetFile(l.id);
                continue;
            }
            releaseMedia(l.id);
            released = true;
        }
        if (!released) return;
        relinkFromHandles();
        if (folderStatusRef.current === 'ready' && dirRef.current) relinkFromFolder(dirRef.current);
    }, [project, attachMedia, releaseMedia, relinkFromHandles, relinkFromFolder]);

    useEffect(() => {
        if (!fileNote) return undefined;
        const t = setTimeout(() => setFileNote(null), 9000);
        return () => clearTimeout(t);
    }, [fileNote]);

    // A file picked for one layer: another in place of its own, or its own
    // found again (replaceLayerFile).
    const pickFileFor = async (id) => {
        if (!filePickerSupported()) {
            relinkTarget.current = id;
            relinkRef.current?.click();
            return;
        }
        try {
            const [picked] = await pickMediaFiles({ multiple: false, startIn: folderStatusRef.current === 'ready' ? dirRef.current : undefined });
            if (picked) replaceLayerFile(id, picked.file, picked.handle);
        } catch (err) {
            if (err?.name !== 'AbortError') setFolderNote(`Fichier inaccessible : ${err.message}`);
        }
    };

    const connectFolder = useCallback(async (dir) => {
        folderStatusRef.current = 'ready';
        setFolder({ status: 'ready', name: dir.name });
        const found = await relinkFromFolder(dir);
        if (found) setFolderNote(`${found} fichier${found > 1 ? 's' : ''} retrouvé${found > 1 ? 's' : ''} dans « ${dir.name} ».`);
        listMedia(dir).then(setFolderFiles).catch(() => {});
    }, [relinkFromFolder]);

    // The folder of the last visit, if any: connected at once when the
    // browser still allows it, else a click away.
    useEffect(() => {
        let cancelled = false;
        (async () => {
            if (!folderSupported()) {
                if (!cancelled) setFolder({ status: 'unsupported', name: '' });
                return;
            }
            const dir = await rememberedFolder();
            if (!dir || cancelled) return;
            dirRef.current = dir;
            const perm = await folderPermission(dir);
            if (cancelled) return;
            if (perm === 'granted') connectFolder(dir);
            else setFolder({ status: 'prompt', name: dir.name });
        })();
        return () => {
            cancelled = true;
        };
    }, [connectFolder]);

    const chooseFolder = async () => {
        try {
            const dir = await pickFolder();
            dirRef.current = dir;
            await connectFolder(dir);
        } catch (err) {
            if (err?.name !== 'AbortError') setFolderNote(`Dossier inaccessible : ${err.message}`);
        }
    };

    const allowFolder = async () => {
        const dir = dirRef.current;
        if (!dir) return;
        if ((await folderPermission(dir, true)) === 'granted') connectFolder(dir);
    };

    const addFromFolder = async (name) => {
        const dir = dirRef.current;
        const file = dir && (await readFromFolder(dir, name));
        if (file) addFiles([file], { fromFolder: true });
        setMenu(null);
    };

    // The project written into the folder a moment after each change.
    useEffect(() => {
        if (folder.status !== 'ready' || !dirRef.current) return undefined;
        const dir = dirRef.current;
        const id = setTimeout(() => {
            writeText(dir, PROJECT_FILE, JSON.stringify(project, null, 2)).catch(() => {});
        }, 2000);
        return () => clearTimeout(id);
    }, [project, folder.status]);

    // ---- project library (library.js)

    const setDoc = useCallback((d) => {
        docRef.current = d;
        setDocState(d);
        writeDoc(d);
    }, []);

    // Whether the canvas shows the project as it is, to be its thumbnail:
    // drawn by the preview (not frozen by an export, not the comparison
    // without effects), every visible layer with its file at hand (opened on
    // a computer without its videos, the project would leave a black
    // picture over a good one) and its picture drawn. A layer still without
    // one 15 s after its file came is let go: the preview shows it so.
    const thumbWorthy = useCallback(() => {
        if (!engineRef.current || exportingRef.current || bypassRef.current) return false;
        const now = performance.now();
        for (const l of projectRef.current.layers) {
            if (!l.visible || isProceduralLayer(l)) continue;
            const el = sourcesRef.current.get(l.id);
            const pic = pictureRef.current.get(l.id);
            if (!el || !pic) return false;
            const drawn = el instanceof HTMLVideoElement ? pic.seen : el.complete && el.naturalWidth > 0;
            if (!drawn && now - pic.at < 15000) return false;
        }
        return true;
    }, []);

    // The preview as it is, as library project `id`'s thumbnail (keepalive:
    // from a page being left).
    const sendThumb = useCallback((id, { keepalive = false } = {}) => {
        thumbAtRef.current = Date.now();
        clearTimeout(thumbTimerRef.current);
        const blob = canvasThumb(canvasRef.current);
        return blob ? uploadThumb(id, blob, { keepalive }).catch(() => false) : Promise.resolve(false);
    }, []);

    // The thumbnail `delay` ms from now, or as soon after as the preview is
    // worth one (tried for 20 s more). A later call replaces a waiting one.
    const thumbSoon = useCallback((delay = 3000) => {
        clearTimeout(thumbTimerRef.current);
        const until = Date.now() + delay + 20000;
        const attempt = () => {
            const d = docRef.current;
            if (!d?.id || blockedRef.current) return;
            if (thumbWorthy()) sendThumb(d.id);
            else if (Date.now() < until) thumbTimerRef.current = setTimeout(attempt, 1000);
        };
        thumbTimerRef.current = setTimeout(attempt, delay);
    }, [thumbWorthy, sendThumb]);

    // The working copy written over its library project, if it changed.
    const saveNow = useCallback(async ({ force = false, thumb = false } = {}) => {
        const d = docRef.current;
        if (!d?.id || savingRef.current) return;
        const snapshot = projectRef.current;
        const text = JSON.stringify(snapshot);
        if (!force && !unsaved(d, snapshot)) {
            if (thumb) thumbSoon(0);
            return;
        }
        savingRef.current = true;
        setSave({ state: 'saving' });
        const keep = keepVersionRef.current;
        try {
            const res = await saveProject(d.id, { project: snapshot, base: d.version, force, snapshot: keep });
            if (keep) keepVersionRef.current = false;
            if (docRef.current?.id === d.id) setDoc({ ...docRef.current, name: res.name, version: res.version, saved: text });
            blockedRef.current = false;
            setConflict(null);
            setSave({ state: 'saved' });
            // The thumbnail follows, once the change shows.
            thumbSoon(thumb ? 0 : 2500);
        } catch (err) {
            const current = err.data?.current;
            if (err.status === 409 && current && canonical(current.project) === canonical(snapshot)) {
                // The site already holds exactly this (a save sent as the page closed).
                setDoc({ ...d, version: current.version, saved: text });
                setSave({ state: 'saved' });
            } else if (err.status === 409) {
                blockedRef.current = true;
                setConflict(current || null);
                setSave({ state: 'conflict' });
            } else if (err.status === 401 || err.status === 404) {
                blockedRef.current = true;
                setSave({ state: err.status === 401 ? 'login' : 'missing' });
            } else {
                setSave({ state: 'error', error: err.message });
            }
        } finally {
            savingRef.current = false;
        }
    }, [setDoc, thumbSoon]);

    // The library project's last changes, sent before something replaces it.
    const flushSave = useCallback(async () => {
        const d = docRef.current;
        if (d?.id && !blockedRef.current && unsaved(d, projectRef.current)) await saveNow();
    }, [saveNow]);

    // `next` in place of the working copy. Whatever the working copy held
    // that the library does not is set aside first, as a draft that the
    // library page offers back.
    const replaceWorkingCopy = useCallback((next, nextDoc) => {
        const cur = projectRef.current;
        const d = docRef.current;
        if (!d || unsaved(d, cur)) addDraft({ name: d?.name || '', project: cur, from: d?.id || null });
        const h = historyRef.current;
        h.past = [];
        h.future = [];
        h.key = null;
        setHist({ undo: 0, redo: 0 });
        projectRef.current = next;
        setProject(next);
        setDoc({ name: '', version: '', ...nextDoc, saved: nextDoc.saved === undefined ? JSON.stringify(next) : nextDoc.saved });
        blockedRef.current = false;
        setConflict(null);
        setSave({ state: nextDoc.id ? 'saved' : 'local' });
        // Chantier #6: release & revoke blob: URLs / WebGL textures for layers not in the new project.
        const nextIds = new Set((next.layers || []).map((l) => l.id));
        const seenBaseIds = new Set();
        for (const key of [...sourcesRef.current.keys(), ...filesRef.current.keys()]) {
            const baseId = String(key).replace(/#b$/, '');
            if (!nextIds.has(baseId) && !seenBaseIds.has(baseId)) {
                seenBaseIds.add(baseId);
                releaseMedia(baseId);
            }
        }
        // Stop and clear previous project's audio buffers & spectral timelines so nothing leaks across projects.
        audioCtrlRef.current?.stopAll();
        audioFilesRef.current.clear();
        audioDecodedRef.current.clear();
        audioBandsTimelineRef.current = null;
        setAudioLinked({});
        setAudioPeaks({});
        setAudioBpmMap({});
        setBeatMarkers([]);
        setTimelineBpm(0);
        setLiveAudioBands({ sub: 0, bass: 0, mids: 0, highs: 0, rms: 0 });
        relinkFromHandles();
        if (folderStatusRef.current === 'ready' && dirRef.current) relinkFromFolder(dirRef.current);
        // The library's thumbnail redone from what the preview now shows
        // (it may have been taken while videos were still loading).
        if (nextDoc.id) thumbSoon(4000);
    }, [setDoc, releaseMedia, relinkFromFolder, relinkFromHandles, thumbSoon]);

    const openFromLibrary = useCallback(async (id) => {
        setOpening({ id });
        try {
            const res = await fetchProject(id);
            await flushSave();
            replaceWorkingCopy(normalizeProject(res.project), { id: res.id, name: res.name, version: res.version });
            setOpening(null);
        } catch (err) {
            setOpening({ id, error: err.status === 401 ? 'login' : err.status === 404 ? 'missing' : err.message });
        }
    }, [flushSave, replaceWorkingCopy]);

    // A library project with nothing unsaved here: the site's copy taken
    // instead if it changed since (saved from another tab or computer).
    const refreshFromLibrary = useCallback(async (d) => {
        if (!d?.id || unsaved(d, projectRef.current)) return;
        try {
            const res = await fetchProject(d.id);
            if (docRef.current?.id !== d.id) return;
            if (res.version !== d.version) replaceWorkingCopy(normalizeProject(res.project), { id: res.id, name: res.name, version: res.version });
            else if (res.name !== d.name) setDoc({ ...docRef.current, name: res.name });
        } catch (err) {
            if (err.status === 404) {
                blockedRef.current = true;
                setSave({ state: 'missing' });
            }
        }
    }, [replaceWorkingCopy, setDoc]);

    // Once: what the address asks for (?projet=<id>, ?nouveau, ?brouillon=<date>),
    // else the working copy as it was left.
    useEffect(() => {
        if (openedRef.current) return;
        openedRef.current = true;
        const params = startParams;
        const safeBoot = isSafeBoot();
        // After a crash, start detached from the library project too, so the blank
        // project is never saved over it.
        const stored = safeBoot ? null : readDoc();
        if (safeBoot) {
            setFolderNote('Kaona Frame s’est fermé brutalement au dernier lancement : le projet en cours a été mis de côté (Bibliothèque › brouillons, ou Points de restauration).');
        }
        setDoc(stored && typeof stored === 'object' ? stored : { id: null, name: '', version: '', saved: null });
        if (stored?.id) setSave({ state: 'saved' });
        const wanted = params.get('projet');
        const draftAt = params.get('brouillon');
        (async () => {
            if (params.has('nouveau')) {
                await flushSave();
                replaceWorkingCopy(defaultProject(), { id: null });
            } else if (draftAt) {
                const draft = readDrafts().find((x) => x.at === draftAt);
                if (draft) {
                    await flushSave();
                    replaceWorkingCopy(normalizeProject(draft.project), { id: null, name: draft.name || '', saved: null });
                    removeDraft(draftAt);
                }
            } else if (wanted && wanted !== stored?.id) {
                await openFromLibrary(wanted);
            } else if (stored?.id) {
                refreshFromLibrary(stored);
            } else if (!safeBoot) {
                // Chantier #1: Hydrate unlimited IndexedDB working draft when JSON exceeded 5 MB localStorage quota
                try {
                    const idbDraft = await loadDraftFromStore();
                    if (idbDraft?.project && idbDraft.source === 'indexeddb') {
                        const norm = normalizeProject(idbDraft.project);
                        projectRef.current = norm;
                        setProject(norm);
                    }
                } catch {
                    // Fallback to initial loadProject() state
                }
            }
            setDocReady(true);
            // The working copy as it was left: its thumbnail redone too.
            thumbSoon(4000);
        })();
    }, [startParams, setDoc, flushSave, replaceWorkingCopy, openFromLibrary, refreshFromLibrary, thumbSoon]);

    // Once the project to work on is settled: its layers' files, from where
    // they were picked (and on Desktop, Smart Locate automatically scans for any moved files).
    useEffect(() => {
        if (!docReady) return;
        (async () => {
            await relinkFromHandles();
            if (typeof window !== 'undefined' && window.kaonaCreateDesktop?.isDesktop) {
                await runSmartLocate({ chooseFolder: false, silent: true });
            }
        })();
    }, [docReady, doc?.id, relinkFromHandles, runSmartLocate]);

    // The address names the project: /visuals?projet=<id>, or plain
    // /visuals for one not in the library yet.
    useEffect(() => {
        if (!docReady) return;
        if (typeof window !== 'undefined' && (window.location.protocol === 'file:' || window.kaonaCreateDesktop?.isDesktop)) return;
        try {
            const want = doc?.id ? `/visuals?projet=${encodeURIComponent(doc.id)}` : '/visuals';
            if (`${window.location.pathname}${window.location.search}` !== want) window.history.replaceState(null, '', want);
        } catch {
            // Ignore history replaceState on non-HTTP origins
        }
    }, [docReady, doc?.id]);

    // Saved to the library a moment after each change.
    useEffect(() => {
        const d = docRef.current;
        if (!docReady || !d?.id || blockedRef.current) return undefined;
        if (!unsaved(d, project)) {
            setSave((s) => (s.state === 'dirty' ? { state: 'saved' } : s));
            return undefined;
        }
        setSave((s) => (s.state === 'saving' ? s : { state: 'dirty' }));
        const id = setTimeout(() => saveNow(), 1500);
        return () => clearTimeout(id);
    }, [project, doc, docReady, saveNow]);

    // Leaving the page: the last changes kept in Unlimited IndexedDB (+ snapshot) and sent to
    // the library anyway (keepalive), rather than lost with their timers.
    useEffect(() => {
        const flush = () => {
            saveDraftToStore(projectRef.current, {
                name: docRef.current?.name || '',
                docId: docRef.current?.id || null,
                forceSnapshot: true,
                reason: 'pagehide',
            }).catch(() => {});
            const d = docRef.current;
            if (!d?.id || blockedRef.current) return;
            const text = JSON.stringify(projectRef.current);
            if (!unsaved(d, projectRef.current) || text.length > 60000) return;
            saveProject(d.id, { project: projectRef.current, base: d.version, snapshot: keepVersionRef.current, keepalive: true }).catch(() => {});
        };
        window.addEventListener('pagehide', flush);
        return () => window.removeEventListener('pagehide', flush);
    }, []);

    // Chantier #1: Accidental window-close guard while an export or batch export is active.
    useEffect(() => {
        const busy = Boolean(exporting);
        if (typeof window !== 'undefined') {
            window.kaonaCreateDesktop?.setExportBusy?.(busy, exporting?.batchLabel || '');
        }
        if (!busy) return undefined;
        const onBeforeUnload = (e) => {
            e.preventDefault();
            e.returnValue = '';
            return '';
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => {
            window.removeEventListener('beforeunload', onBeforeUnload);
        };
    }, [exporting]);

    useEffect(() => () => {
        if (typeof window !== 'undefined') {
            window.kaonaCreateDesktop?.setExportBusy?.(false, '');
        }
    }, []);

    // Leaving the page or hiding it (another tab, another window over it):
    // the library's thumbnail becomes what was last seen here.
    useEffect(() => {
        const leave = () => {
            const d = docRef.current;
            if (!d?.id || blockedRef.current || Date.now() - thumbAtRef.current < 2000 || !thumbWorthy()) return;
            sendThumb(d.id, { keepalive: true });
        };
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') leave();
        };
        window.addEventListener('pagehide', leave);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            window.removeEventListener('pagehide', leave);
            document.removeEventListener('visibilitychange', onVisibility);
            clearTimeout(thumbTimerRef.current);
        };
    }, [thumbWorthy, sendThumb]);

    // To the library in this tab: the last changes and the thumbnail sent
    // before going, or the library could list the project before they
    // arrive (a page being left only sends them on their way).
    const toLibrary = async (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        const rawHref = e.currentTarget.getAttribute('href') || '/visuals/projets';
        const href = e.currentTarget.href;
        const sent = (async () => {
            await flushSave();
            const d = docRef.current;
            if (d?.id && !blockedRef.current && thumbWorthy()) await sendThumb(d.id);
        })();
        await Promise.race([sent, new Promise((r) => setTimeout(r, 3000))]);
        if (typeof window !== 'undefined' && typeof window.__kaonaNavigate === 'function') {
            window.__kaonaNavigate(rawHref);
        } else {
            window.location.href = href;
        }
    };

    // Into the library, as a new project (asCopy: under a copy's name).
    const saveToLibrary = async (asCopy = false) => {
        const d = docRef.current;
        const snapshot = projectRef.current;
        // A name still in the menu's field counts, whether or not the field
        // was left (which is what commits it otherwise).
        const typed = menu === 'project' ? nameDraft.trim() : '';
        const name = asCopy ? `${d?.name || 'Sans titre'} (copie)` : typed || (d?.name || '').trim() || dateName();
        setSave({ state: 'saving' });
        try {
            const res = await createProject(name, snapshot);
            setDoc({ id: res.id, name: res.name, version: res.version, saved: JSON.stringify(snapshot) });
            setNameDraft(res.name);
            blockedRef.current = false;
            setConflict(null);
            setSave({ state: 'saved' });
            thumbSoon(0);
        } catch (err) {
            setSave(err.status === 401 ? { state: 'login' } : { state: 'error', error: err.message });
        }
    };

    const renameDoc = async (name) => {
        const d = docRef.current;
        const clean = name.trim().slice(0, 120);
        if (!d || clean === (d.name || '')) return;
        if (!d.id) {
            setDoc({ ...d, name: clean });
            return;
        }
        try {
            const res = await renameProject(d.id, clean || 'Sans titre');
            setDoc({ ...docRef.current, name: res.name });
            setNameDraft(res.name);
        } catch (err) {
            setSave(err.status === 401 ? { state: 'login' } : { state: 'error', error: err.message });
        }
    };

    const newProject = async () => {
        setMenu(null);
        await flushSave();
        replaceWorkingCopy(defaultProject(), { id: null });
        setNameDraft('');
    };

    // After a login, or to settle a conflict.
    const retrySave = () => {
        blockedRef.current = false;
        if (docRef.current?.id) saveNow({ thumb: true });
        else saveToLibrary();
    };
    const keepMine = () => {
        blockedRef.current = false;
        saveNow({ force: true, thumb: true });
    };
    const takeTheirs = () => {
        if (!conflict) return;
        replaceWorkingCopy(normalizeProject(conflict.project), { id: conflict.id, name: conflict.name, version: conflict.version });
    };

    // ---- versions: the earlier states the site kept (library.js)

    const loadVersions = useCallback(async () => {
        const d = docRef.current;
        if (!d?.id) return;
        try {
            const list = await listVersions(d.id);
            if (docRef.current?.id === d.id) setVersions((s) => ({ ...s, list }));
        } catch (err) {
            setVersions((s) => ({ ...s, list: s.list || [], error: err.status === 401 ? 'login' : err.message }));
        }
    }, []);

    const toggleVersions = () => {
        if (menu === 'versions') {
            setMenu(null);
            return;
        }
        setMenu('versions');
        setVersions({ list: null });
        loadVersions();
    };

    // A version in place of the working copy: a change like any other,
    // which Annuler takes back, saved at once, the state it replaces kept
    // as a version first. The preview's quality stays as it is: a matter
    // of this computer, not of the version.
    const putVersionBack = async (v) => {
        const d = docRef.current;
        if (!d?.id) return;
        setVersions((s) => ({ ...s, busy: v.id, error: '', note: '' }));
        try {
            const res = await fetchVersion(d.id, v.id);
            if (docRef.current?.id !== d.id) return;
            update((p) => {
                const next = normalizeProject(res.project);
                return { ...next, output: { ...next.output, preview: p.output.preview } };
            });
            keepVersionRef.current = true;
            relinkFromHandles();
            if (folderStatusRef.current === 'ready' && dirRef.current) relinkFromFolder(dirRef.current);
            await saveNow();
            setVersions((s) => ({ ...s, busy: null, note: `Revenu à l’état du ${versionDate(v.savedAt)}. « Annuler » remet le projet comme il était juste avant.` }));
            loadVersions();
        } catch (err) {
            setVersions((s) => ({ ...s, busy: null, error: err.status === 401 ? 'login' : err.message }));
        }
    };

    // ---- live broadcast

    const startLive = async () => {
        setLive({ status: 'starting' });
        try {
            const controller = await startBroadcast({
                canvas: canvasRef.current,
                bitrate: liveBitrate * 1e6,
                onChange: ({ viewers, connected }) => setLive((l) => (l.status === 'on' ? { ...l, viewers, connected } : l)),
                onEnded: () => {
                    liveRef.current = null;
                    setLive({ status: 'error', error: 'Le serveur a perdu ce direct (redémarrage ?). Relance-le pour obtenir un nouveau lien.' });
                },
            });
            liveRef.current = controller;
            setLive({ status: 'on', link: controller.link, viewers: 0, connected: 0 });
        } catch (err) {
            setLive({ status: 'error', error: err.status === 401 ? 'login' : err.message });
        }
    };

    const stopLive = () => {
        liveRef.current?.stop();
        liveRef.current = null;
        setLive({ status: 'off' });
    };

    // Closing or leaving the page ends the broadcast, so its viewers are
    // told at once instead of waiting on "en pause" for the session to expire.
    useEffect(() => {
        const end = () => {
            if (!liveRef.current) return;
            liveRef.current.stop();
            liveRef.current = null;
            setLive({ status: 'off' });
        };
        window.addEventListener('pagehide', end);
        return () => {
            window.removeEventListener('pagehide', end);
            liveRef.current?.stop();
        };
    }, []);

    const removeLayer = (id) => {
        const el = sourcesRef.current.get(id);
        if (el instanceof HTMLVideoElement) el.pause();
        engineRef.current?.forgetSource(id);
        engineRef.current?.forgetSource(`${id}#b`);
        update((p) => ({
            ...p,
            layers: p.layers.filter((l) => l.id !== id),
            effects: p.effects.map((e) => (Array.isArray(e.layers) && e.layers.includes(id) ? { ...e, layers: e.layers.filter((x) => x !== id) } : e)),
        }));
    };

    const duplicateLayer = useCallback((id) => {
        const src = projectRef.current.layers.find((l) => l.id === id);
        if (!src) return;
        const base = src.name.replace(/ \(\d+\)$/, '');
        const names = new Set(projectRef.current.layers.map((l) => l.name));
        let n = 2;
        while (names.has(`${base} (${n})`)) n++;
        const copy = {
            ...src,
            id: uid('layer'),
            name: `${base} (${n})`,
            file: src.file || src.name,
            color: undefined,
            segments: Array.isArray(src.segments) ? JSON.parse(JSON.stringify(src.segments)) : undefined,
            keyframes: src.keyframes ? JSON.parse(JSON.stringify(src.keyframes)) : undefined,
            audioMods: Array.isArray(src.audioMods) ? JSON.parse(JSON.stringify(src.audioMods)) : undefined,
            rotoMask: src.rotoMask ? JSON.parse(JSON.stringify(src.rotoMask)) : undefined,
            cues: Array.isArray(src.cues) ? JSON.parse(JSON.stringify(src.cues)) : undefined,
            motionTrack: src.motionTrack ? JSON.parse(JSON.stringify(src.motionTrack)) : undefined,
            colors: Array.isArray(src.colors) ? [...src.colors] : src.colors,
        };
        const file = filesRef.current.get(id);
        if (file) attachMedia(copy.id, file);
        rememberedFile(id, src.file || src.name)
            .then((h) => { if (h) rememberFile(copy.id, h); })
            .catch(() => {});
        update((p) => {
            const at = p.layers.findIndex((l) => l.id === id);
            if (at < 0) return p;
            const layers = p.layers.slice();
            layers.splice(at + 1, 0, copy);
            return {
                ...p,
                layers,
                effects: p.effects.map((e) => (Array.isArray(e.layers) && e.layers.includes(id) ? { ...e, layers: [...e.layers, copy.id] } : e)),
            };
        });
        setSelectedLayer(copy.id);
    }, [attachMedia, update]);

    const duplicateEffectById = useCallback((fxId) => {
        const srcFx = projectRef.current.effects.find((e) => e.id === fxId);
        if (!srcFx) return;
        const cloned = cloneVisualEffect(srcFx, uid('fx'));
        if (!cloned) return;
        update((p) => {
            const at = p.effects.findIndex((e) => e.id === fxId);
            if (at < 0) return p;
            const next = p.effects.slice();
            next.splice(at + 1, 0, cloned);
            return { ...p, effects: next };
        });
        setOpenEffect(cloned.id);
    }, [update]);

    // The section's end moved to where its picture comes back nearest its
    // start (loopFinder.js); Ctrl+Z puts it back.
    const findBestLoop = async (id) => {
        const layer = projectRef.current.layers.find((l) => l.id === id);
        const file = filesRef.current.get(id);
        const info = mediaInfo[id];
        if (!layer || !file || !info) return;
        const sec = layerSection(layer, info.duration);
        const fade = layer.mode === 'crossfade' ? layerFade(layer, sec.length) : 0;
        setLoopSearch({ id, progress: 0 });
        setLoopNote(null);
        try {
            const r = await findLoopEnd(file, { inP: sec.inP, outP: sec.outP, fade, onProgress: (progress) => setLoopSearch({ id, progress }) });
            setLayer(id, { out: Number(r.out.toFixed(3)) });
            const pct = (x) => `${(x * 100).toFixed(1)} %`;
            setLoopNote({
                id,
                text: `Fin placée à ${fmtSec(r.out)} : écart de ${pct(r.score)} entre les images du raccord${r.before !== null ? `, contre ${pct(r.before)} avant` : ''}. Ctrl+Z pour revenir.`,
            });
        } catch (err) {
            setLoopNote({ id, text: `Recherche impossible : ${err.message}` });
        } finally {
            setLoopSearch(null);
        }
    };

    const setFxAll = (fxId) => update((p) => ({ ...p, effects: p.effects.map((e) => (e.id === fxId ? { ...e, layers: null } : e)) }));

    // An effect's chip clicked: the effect on that layer or not; with Alt, on
    // that layer only (again: back to every layer). Every chip lit is the
    // whole picture, layers added later included.
    const toggleFxLayer = (fxId, layerId, solo) => update((p) => {
        const ids = p.layers.map((l) => l.id);
        return {
            ...p,
            effects: p.effects.map((e) => {
                if (e.id !== fxId) return e;
                const current = Array.isArray(e.layers) ? e.layers.filter((id) => ids.includes(id)) : ids;
                let next;
                if (solo) next = current.length === 1 && current[0] === layerId ? ids : [layerId];
                else next = current.includes(layerId) ? current.filter((id) => id !== layerId) : [...current, layerId];
                return { ...e, layers: ids.every((id) => next.includes(id)) ? null : next };
            }),
        };
    });

    const recordAutomationSample = useCallback((trackKey, value, { isPad = false, prevValue = null } = {}) => {
        if (!recArmedRef.current || !playingRef.current || exportingRef.current) return;
        const numVal = Number(value);
        if (!Number.isFinite(numVal)) return;
        const nowT = Number(timeRef.current) || 0;
        let entry = recTracksRef.current.get(trackKey);
        if (!entry) {
            entry = { isPad, samples: [] };
            recTracksRef.current.set(trackKey, entry);
        }
        if (isPad) entry.isPad = true;
        if (isPad && prevValue !== null && Number.isFinite(Number(prevValue))) {
            const stepT = Math.max(0, nowT - 0.012);
            if (entry.samples.length === 0 || nowT - entry.samples[entry.samples.length - 1].t > 0.025) {
                entry.samples.push({ t: stepT, value: Number(prevValue) });
            }
        }
        entry.samples.push({ t: nowT, value: numVal });
        let total = 0;
        for (const trk of recTracksRef.current.values()) total += trk.samples.length;
        setRecordedSampleCount(total);
    }, []);

    const commitRecIfAny = useCallback(() => {
        if (recTracksRef.current.size === 0) {
            setRecordedSampleCount(0);
            return;
        }
        const snapshotMap = new Map(recTracksRef.current);
        recTracksRef.current.clear();
        setRecordedSampleCount(0);
        let committedInfo = { committedCount: 0, totalKeyframes: 0 };
        update((p) => {
            const res = commitRecordedAutomationToProject(p, snapshotMap, EFFECT_BY_TYPE);
            committedInfo = res;
            return res.committedCount > 0 ? res.project : p;
        }, 'liveRecCommit');
        if (committedInfo.committedCount > 0) {
            setTimelineOpen(true);
            setExportMsg(tx(
                `● REC terminé : ${committedInfo.committedCount} courbe(s) d’automation enregistrée(s) (${committedInfo.totalKeyframes} Keyframes lissées par Ramer-Douglas-Peucker).`,
                `● REC committed: ${committedInfo.committedCount} automation curve(s) recorded (${committedInfo.totalKeyframes} Ramer-Douglas-Peucker smoothed Keyframes).`,
            ));
        }
    }, [update, tx]);

    const toggleRecArmed = useCallback(() => {
        if (recArmedRef.current) {
            recArmedRef.current = false;
            setRecArmed(false);
            commitRecIfAny();
        } else {
            recTracksRef.current.clear();
            setRecordedSampleCount(0);
            recArmedRef.current = true;
            setRecArmed(true);
            setLiveDockOpen(true);
            if (!playingRef.current) {
                playingRef.current = true;
                setPlaying(true);
            }
        }
    }, [commitRecIfAny]);

    const setLayer = (id, patch, key = null) => {
        if (recArmedRef.current && playingRef.current && patch) {
            for (const f of ['opacity', 'scale', 'rotation', 'x', 'y']) {
                if (patch[f] !== undefined && Number.isFinite(Number(patch[f]))) {
                    recordAutomationSample(`layer:${id}:${f}`, Number(patch[f]));
                }
            }
        }
        update((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }), key);
    };
    const setEffect = (id, patch, key = null) => {
        if (recArmedRef.current && playingRef.current && patch?.mix !== undefined && Number.isFinite(Number(patch.mix))) {
            recordAutomationSample(`fx:${id}:mix`, Number(patch.mix));
        }
        update((p) => ({ ...p, effects: p.effects.map((e) => (e.id === id ? { ...e, ...patch } : e)) }), key);
    };
    const setEffectParam = (id, k, value) => {
        if (recArmedRef.current && playingRef.current && typeof value === 'number' && Number.isFinite(value)) {
            recordAutomationSample(`fx:${id}:${k}`, value);
        }
        update((p) => ({
            ...p, effects: p.effects.map((e) => (e.id === id ? { ...e, params: { ...e.params, [k]: value } } : e)),
        }), `fx:${id}:${k}`);
    };
    const setOutput = (patch) => update((p) => ({ ...p, output: { ...p.output, ...patch } }), `out:${Object.keys(patch).join()}`);

    const triggerPerformancePad = useCallback((padDef, pressed, normVal = null) => {
        if (!padDef) return;
        setActivePads((prev) => ({ ...prev, [padDef.pad]: Boolean(pressed) }));
        const targetVal = pressed
            ? (normVal !== null ? Number(Math.min(1, Math.max(0.1, normVal)).toFixed(3)) : padDef.activeValue)
            : padDef.idleValue;

        let targetFxId = null;
        let prevMix = padDef.idleValue;
        const curEffects = projectRef.current.effects || [];
        const existing = curEffects.find((e) => e.type === padDef.effectType);
        if (existing) {
            targetFxId = existing.id;
            prevMix = Number.isFinite(existing.mix) ? existing.mix : 1;
            update((p) => ({
                ...p,
                effects: p.effects.map((e) => (
                    e.id === existing.id
                        ? { ...e, enabled: pressed ? true : e.enabled, mix: targetVal }
                        : e
                )),
            }), `pad:${padDef.pad}`);
        } else if (pressed) {
            const created = newEffect(padDef.effectType, true);
            created.mix = targetVal;
            targetFxId = created.id;
            prevMix = 0;
            update((p) => ({ ...p, effects: [...p.effects, created] }), `pad:${padDef.pad}`);
        }

        if (targetFxId && recArmedRef.current && playingRef.current) {
            recordAutomationSample(`fx:${targetFxId}:mix`, targetVal, { isPad: true, prevValue: prevMix });
        }
    }, [update, recordAutomationSample]);

    // WebMIDI controller listener & MIDI Learn
    useEffect(() => {
        if (typeof navigator === 'undefined' || typeof navigator.requestMIDIAccess !== 'function') return undefined;
        let midiAccess = null;
        let disposed = false;

        const handleMidiMessage = (ev) => {
            const msg = parseMidiMessage(ev.data);
            if (!msg) return;

            const learn = learningTargetRef.current;
            if (learn) {
                if (msg.kind === 'note' && !msg.pressed) return;
                setMidiBindings((prev) => {
                    const cleaned = Object.fromEntries(Object.entries(prev || {}).filter(([, v]) => v?.target !== learn));
                    const next = { ...cleaned, [msg.id]: { target: learn, label: msg.label } };
                    writeStoredMidiBindings(next);
                    return next;
                });
                setLearningTarget(null);
                return;
            }

            const bound = midiBindingsRef.current?.[msg.id];
            if (!bound?.target) return;
            if (bound.target.startsWith('pad:')) {
                const padNum = Number(bound.target.split(':')[1]);
                const padDef = DEFAULT_PERFORMANCE_PADS.find((p) => p.pad === padNum);
                if (!padDef) return;
                if (msg.kind === 'cc') {
                    triggerPerformancePad(padDef, msg.normalized > 0.04, msg.normalized);
                } else {
                    triggerPerformancePad(padDef, Boolean(msg.pressed), msg.normalized);
                }
            }
        };

        const syncInputs = () => {
            if (!midiAccess || disposed) return;
            const names = [];
            for (const input of midiAccess.inputs.values()) {
                if (input.name) names.push(input.name);
                input.onmidimessage = handleMidiMessage;
            }
            setMidiDevices(names);
        };

        navigator.requestMIDIAccess({ sysex: false })
            .then((access) => {
                if (disposed) return;
                midiAccess = access;
                syncInputs();
                access.onstatechange = syncInputs;
            })
            .catch(() => {});

        return () => {
            disposed = true;
            if (midiAccess) {
                midiAccess.onstatechange = null;
                for (const input of midiAccess.inputs.values()) {
                    input.onmidimessage = null;
                }
            }
        };
    }, [triggerPerformancePad]);

    // The layer list shows the front layer first.
    const layersTopFirst = [...project.layers].reverse();
    // Kit 1.3.0 cascade (s7·e3) : seul le calque qui vient d'arriver monte dans la liste ; rien pendant la lecture.
    const layerIdsKey = project.layers.map((l) => l.id).join('|');
    useEffect(() => {
        revealNewRows(layerListRef.current, { playing: playingRef.current });
    }, [layerIdsKey]);
    const layerReorder = useReorder((from, index, after) => update((p) => ({
        ...p, layers: moveTo([...p.layers].reverse(), from, index, after).reverse(),
    })));
    const effectReorder = useReorder((from, index, after) => update((p) => ({ ...p, effects: moveTo(p.effects, from, index, after) })));

    // A file dragged onto a media layer's row replaces its file; the rows
    // still move by their handle, and files dropped anywhere else (or
    // several at once) become new layers.
    const rowDrop = (index, layer) => {
        const reorder = layerReorder.target(index);
        if (isProceduralLayer(layer)) return reorder;
        const oneFile = (e) => e.dataTransfer?.types?.includes('Files') && e.dataTransfer.items?.length === 1;
        return {
            onDragOver: (e) => {
                if (!oneFile(e)) {
                    reorder.onDragOver(e);
                    return;
                }
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (dropOn !== layer.id) setDropOn(layer.id);
            },
            onDragLeave: (e) => {
                reorder.onDragLeave(e);
                if (!e.currentTarget.contains(e.relatedTarget)) setDropOn((d) => (d === layer.id ? null : d));
            },
            onDrop: (e) => {
                setDropOn(null);
                if (!oneFile(e) || !e.dataTransfer.files?.length) {
                    reorder.onDrop(e);
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                const file = e.dataTransfer.files[0];
                // The handle must be asked for during the event, as for a new layer.
                const item = e.dataTransfer.items[0];
                const pending = item?.getAsFileSystemHandle ? item.getAsFileSystemHandle().catch(() => null) : Promise.resolve(null);
                pending.then((h) => replaceLayerFile(layer.id, file, handleFromFile(file, h?.kind === 'file' ? h : null)));
            },
        };
    };

    const applyAutoGradeFromScopes = useCallback(() => {
        const sample = engineRef.current?.sampleScopePixels?.(96, 54);
        if (!sample?.data) return;
        const metrics = computeScopeMetrics(sample.data, sample.w ?? sample.width ?? 96, sample.h ?? sample.height ?? 54);
        if (!metrics?.paradeR) return;
        let sumR = 0; let sumG = 0; let sumB = 0;
        const n = sample.data.length / 4 || 1;
        for (let i = 0; i < sample.data.length; i += 4) {
            sumR += sample.data[i];
            sumG += sample.data[i + 1];
            sumB += sample.data[i + 2];
        }
        const avgR = sumR / (n * 255);
        const avgG = sumG / (n * 255);
        const avgB = sumB / (n * 255);
        const avgAll = (avgR + avgG + avgB) / 3;
        const tempAdj = Number(Math.max(-0.4, Math.min(0.4, (avgB - avgR) * 1.15)).toFixed(3));
        const tintAdj = Number(Math.max(-0.35, Math.min(0.35, (avgAll - avgG) * 1.1)).toFixed(3));
        const gammaMaster = Number(Math.max(-0.25, Math.min(0.25, (0.48 - metrics.avgLuma) * 0.55)).toFixed(3));
        update((p) => {
            const idx = p.effects.findIndex((e) => e.type === 'colorWheels');
            if (idx >= 0) {
                return {
                    ...p,
                    effects: p.effects.map((e, i) => (
                        i === idx
                            ? {
                                ...e,
                                enabled: true,
                                params: {
                                    ...e.params,
                                    temperature: tempAdj,
                                    tint: tintAdj,
                                    gammaMaster,
                                    contrast: Number(Math.max(0.95, Math.min(1.22, (e.params.contrast ?? 1) + 0.04)).toFixed(3)),
                                },
                            }
                            : e
                    )),
                };
            }
            const fx = newEffect('colorWheels', true);
            fx.params = { ...fx.params, temperature: tempAdj, tint: tintAdj, gammaMaster, contrast: 1.06 };
            setOpenEffect(fx.id);
            return { ...p, effects: [...p.effects, fx] };
        }, 'autoGrade');
        setSidebarMode('visual');
        setRightCollapsed(false);
        setExportMsg(tx(
            'Auto-Grade Color Wheels appliqué d’après la Parade RGB & la Luminance.',
            'Auto-Grade Color Wheels applied from live RGB Parade & Luma balance.',
        ));
    }, [update, tx]);

    // ---- transport

    const togglePlay = useCallback(() => {
        const nextPlaying = !playingRef.current;
        playingRef.current = nextPlaying;
        setPlaying(nextPlaying);
        if (!nextPlaying && recArmedRef.current) {
            recArmedRef.current = false;
            setRecArmed(false);
            commitRecIfAny();
        }
    }, [commitRecIfAny]);

    const toggleBypass = useCallback(() => {
        bypassRef.current = !bypassRef.current;
        setBypass(bypassRef.current);
    }, []);

    const seekTo = useCallback((t) => {
        const nextT = Math.max(0, Math.min(projectRef.current.loop - 1e-3, t));
        timeRef.current = nextT;
        setTimeShown(nextT);
        if (!playingRef.current) {
            audioCtrlRef.current?.scrub(projectRef.current, audioDecodedRef.current, nextT);
        }
    }, []);

    const toggleFullscreen = useCallback(() => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else document.documentElement.requestFullscreen().catch(() => {});
    }, []);

    const selectionRef = useRef({ selectedLayer: null, openEffect: null });
    useEffect(() => {
        selectionRef.current = { selectedLayer, openEffect };
    }, [selectedLayer, openEffect]);

    useEffect(() => {
        const resolvePadForKey = (ev) => {
            if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;
            if (ev.key >= '1' && ev.key <= '8') {
                return DEFAULT_PERFORMANCE_PADS.find((p) => p.key === ev.key) || null;
            }
            if (!ev.shiftKey && typeof ev.code === 'string' && /^Digit[1-8]$/.test(ev.code)) {
                const digit = ev.code.slice(-1);
                return DEFAULT_PERFORMANCE_PADS.find((p) => p.key === digit) || null;
            }
            return null;
        };

        const onKey = (e) => {
            if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
                e.preventDefault();
                setCmdPaletteOpen((o) => !o);
                return;
            }
            if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
                e.preventDefault();
                if (docRef.current?.id) saveNow({ thumb: true });
                else setMenu('project');
                return;
            }
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
            const mod = e.ctrlKey || e.metaKey;
            if (mod && (e.key === 'z' || e.key === 'Z')) {
                e.preventDefault();
                if (e.shiftKey) redo();
                else undo();
            } else if (mod && (e.key === 'y' || e.key === 'Y')) {
                e.preventDefault();
                redo();
            } else if (mod && (e.key === 'd' || e.key === 'D')) {
                // Chantier #5: Ctrl/⌘ + D duplicates the selected visual layer or open visual effect
                e.preventDefault();
                const sel = selectionRef.current;
                if (sel.selectedLayer && projectRef.current.layers.some((l) => l.id === sel.selectedLayer)) {
                    duplicateLayer(sel.selectedLayer);
                } else if (sel.openEffect && projectRef.current.effects.some((fx) => fx.id === sel.openEffect)) {
                    duplicateEffectById(sel.openEffect);
                }
            } else if (mod) {
                // Leave browser/timeline modifier shortcuts alone.
            } else if (!e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                // Chantier #2: Pixel-precise keyboard nudging for the selected visual layer
                const selId = selectionRef.current.selectedLayer;
                const layer = selId ? projectRef.current.layers.find((l) => l.id === selId) : null;
                if (layer) {
                    e.preventDefault();
                    const step = e.shiftKey ? 0.025 : 0.005;
                    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
                    const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
                    setLayer(layer.id, {
                        x: Number(((Number(layer.x) || 0) + dx).toFixed(4)),
                        y: Number(((Number(layer.y) || 0) + dy).toFixed(4)),
                    }, `layer:${layer.id}:nudge`);
                }
            } else {
                const padHit = resolvePadForKey(e);
                if (padHit) {
                    e.preventDefault();
                    if (!e.repeat) triggerPerformancePad(padHit, true);
                    return;
                }
                if (e.key === '?') {
                    e.preventDefault();
                    setShortcutsOpen((o) => !o);
                } else if (e.key === '[') {
                    e.preventDefault();
                    setLeftCollapsed((c) => !c);
                } else if (e.key === ']') {
                    e.preventDefault();
                    setRightCollapsed((c) => !c);
                } else if (e.key === '\\') {
                    if (!e.repeat && !bypassRef.current) {
                        holdBypassRef.current = true;
                        bypassRef.current = true;
                        setBypass(true);
                    }
                } else if (e.key === 'p' || e.key === 'P') {
                    e.preventDefault();
                    setLiveDockOpen((o) => !o);
                } else if (e.key === 'r' || e.key === 'R') {
                    e.preventDefault();
                    toggleRecArmed();
                } else if (e.key === 'h' || e.key === 'H') setUi((u) => !u);
                else if (e.key === 't' || e.key === 'T') setTimelineOpen((o) => !o);
                else if (e.key === 'a' || e.key === 'A') setSidebarMode((m) => (m === 'audio' ? 'visual' : 'audio'));
                else if (e.key === 'w' || e.key === 'W') setScopesOpen((o) => !o);
                else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
                else if (e.key === 'b' || e.key === 'B') toggleBypass();
                else if (e.key === ' ') {
                    e.preventDefault();
                    togglePlay();
                }
            }
        };
        const onKeyUp = (e) => {
            if (e.key === '\\' && holdBypassRef.current) {
                holdBypassRef.current = false;
                bypassRef.current = false;
                setBypass(false);
            }
            const padHit = resolvePadForKey(e);
            if (padHit) {
                triggerPerformancePad(padHit, false);
            }
        };
        window.addEventListener('keydown', onKey);
        window.addEventListener('keyup', onKeyUp);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('keyup', onKeyUp);
        };
    }, [togglePlay, toggleFullscreen, toggleBypass, toggleRecArmed, triggerPerformancePad, undo, redo, saveNow, duplicateLayer, duplicateEffectById, setLayer]);

    // Chantier #3: Universal Smart Drag & Drop Router (.kaonacreate, .json, .srt/.vtt/.lrc, .cube, .ttf/.otf/.woff2, audio, 3D, video/image)
    useEffect(() => {
        const over = (e) => {
            if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
        };
        const drop = (e) => {
            setDropOn(null);
            if (!e.dataTransfer?.files?.length) return;
            e.preventDefault();
            const files = [...e.dataTransfer.files];
            const projectCandidate = files.find((f) => {
                const kind = classifyStudioDroppedFile(f.name, f.type);
                return kind === 'archive' || kind === 'projectJson';
            });
            if (projectCandidate && files.length === 1) {
                openProjectFile(projectCandidate);
                return;
            }

            // Capture FileSystemFileHandles synchronously while DataTransferItems are live
            const pendingHandles = [...(e.dataTransfer.items || [])]
                .filter((item) => item.kind === 'file')
                .map((item) => (item.getAsFileSystemHandle ? item.getAsFileSystemHandle().catch(() => null) : Promise.resolve(null)));

            (async () => {
                const rawHandles = await Promise.all(pendingHandles);
                const passthroughFiles = [];
                const passthroughHandles = [];

                for (let idx = 0; idx < files.length; idx++) {
                    const f = files[idx];
                    const kind = classifyStudioDroppedFile(f.name, f.type);
                    if (kind === 'archive' || kind === 'projectJson') {
                        await openProjectFile(f);
                        continue;
                    }
                    if (kind === 'subtitles') {
                        try {
                            const text = await f.text();
                            const cues = parseSubtitlesText(text, projectRef.current.loop);
                            if (cues.length > 0) {
                                const selId = selectionRef.current.selectedLayer;
                                update((p) => {
                                    const existingIdx = p.layers.findIndex((l) => l.id === selId && l.kind === 'lyrics');
                                    if (existingIdx >= 0) {
                                        return {
                                            ...p,
                                            layers: p.layers.map((l, i) => (
                                                i === existingIdx ? { ...l, cues, lyricsRaw: cues.map((c) => c.text).join('\n') } : l
                                            )),
                                        };
                                    }
                                    const lyr = {
                                        ...lyricsLayer(p.loop),
                                        name: `${f.name.replace(/\.[^.]+$/, '')}`,
                                        cues,
                                        lyricsRaw: cues.map((c) => c.text).join('\n'),
                                        lyricStyle: 'capcutBox',
                                        lyricTransition: 'springUp',
                                    };
                                    setSelectedLayer(lyr.id);
                                    return { ...p, layers: [...p.layers, lyr] };
                                }, 'drop:subtitles');
                                setSidebarMode('visual');
                                setLeftCollapsed(false);
                                setExportMsg(txStatic(
                                    `Sous-titres importés : ${cues.length} réplique(s) depuis « ${f.name} ».`,
                                    `Subtitles imported: ${cues.length} cue(s) from "${f.name}".`,
                                ));
                            }
                        } catch (err) {
                            setExportMsg(`Import sous-titres impossible : ${err?.message || err}`);
                        }
                        continue;
                    }
                    if (kind === 'lut') {
                        try {
                            const text = await f.text();
                            const parsed = parseCubeFileText(text, f.name);
                            const lutData = { name: parsed.name, size: parsed.size, dataB64: parsed.dataB64 };
                            let targetFxId = null;
                            update((p) => {
                                const openId = selectionRef.current.openEffect;
                                const cwIdx = p.effects.findIndex((fx) => fx.type === 'colorWheels' && fx.id === openId);
                                const anyCwIdx = cwIdx >= 0 ? cwIdx : p.effects.findIndex((fx) => fx.type === 'colorWheels');
                                if (anyCwIdx >= 0) {
                                    targetFxId = p.effects[anyCwIdx].id;
                                    return {
                                        ...p,
                                        effects: p.effects.map((fx, i) => (
                                            i === anyCwIdx
                                                ? { ...fx, enabled: true, lutData, params: { ...fx.params, lutStrength: fx.params?.lutStrength ?? 1.0 } }
                                                : fx
                                        )),
                                    };
                                }
                                const created = {
                                    ...newEffect('colorWheels', true),
                                    lutData,
                                };
                                created.params = { ...created.params, lutStrength: 1.0 };
                                targetFxId = created.id;
                                return { ...p, effects: [...p.effects, created] };
                            }, 'drop:lut');
                            if (targetFxId) setOpenEffect(targetFxId);
                            setSidebarMode('visual');
                            setRightCollapsed(false);
                            setExportMsg(txStatic(
                                `LUT 3D .cube appliquée : « ${parsed.name} ».`,
                                `3D .cube LUT applied: "${parsed.name}".`,
                            ));
                        } catch (err) {
                            setExportMsg(`LUT .cube invalide : ${err?.message || err}`);
                        }
                        continue;
                    }
                    if (kind === 'font') {
                        try {
                            const entry = await registerCustomFontFile(f);
                            if (entry?.family) {
                                const selId = selectionRef.current.selectedLayer;
                                const selLayer = selId ? projectRef.current.layers.find((l) => l.id === selId) : null;
                                if (selLayer && (selLayer.kind === 'solid' || selLayer.kind === 'lyrics' || selLayer.kind === 'kineticType')) {
                                    setLayer(selLayer.id, { fontFamily: entry.family }, `layer:${selLayer.id}:font`);
                                }
                                setExportMsg(txStatic(
                                    `✦ Police importée : ${entry.family}`,
                                    `✦ Font imported: ${entry.family}`,
                                ));
                            }
                        } catch {
                            // Ignore malformed font
                        }
                        continue;
                    }
                    passthroughFiles.push(f);
                    passthroughHandles.push(handleFromFile(f, rawHandles[idx]?.kind === 'file' ? rawHandles[idx] : null));
                }

                if (passthroughFiles.length > 0) {
                    addFiles(passthroughFiles, { handles: passthroughHandles });
                }
            })();
        };
        window.addEventListener('dragover', over);
        window.addEventListener('drop', drop);
        return () => {
            window.removeEventListener('dragover', over);
            window.removeEventListener('drop', drop);
        };
    }, [addFiles, setLayer, update]);

    // ---- project files

    const saveProjectFile = () => {
        const blob = new Blob([JSON.stringify(projectRef.current, null, 2)], { type: 'application/json' });
        downloadBlob(blob, `${fileSlug(docRef.current?.name) || 'kaona-create-projet'}.json`);
    };

    const savePortableArchive = async () => {
        if (archivingBusy) return;
        setArchivingBusy(true);
        setExportMsg(tx('Création de l’archive portable .kaonacreate…', 'Packing portable .kaonacreate archive…'));
        try {
            const fontPayloads = await collectProjectFontPayloads(projectRef.current);
            const archiveBlob = await packKaonaProjectArchiveBlob({
                project: projectRef.current,
                filesMap: filesRef.current,
                audioFilesMap: audioFilesRef.current,
                fontPayloads,
                title: docRef.current?.name || 'Kaona Frame Project',
            });
            const suggestedName = `${fileSlug(docRef.current?.name) || 'kaona-create-projet'}.kaonacreate`;
            if (typeof window !== 'undefined' && window.kaonaCreateDesktop?.chooseSaveFile) {
                const picked = await window.kaonaCreateDesktop.chooseSaveFile({
                    suggestedName,
                    defaultDir: folder.status === 'ready' ? (dirRef.current?.desktopPath || null) : null,
                });
                const filePath = typeof picked === 'string' ? picked : picked?.path;
                if (filePath) {
                    const streamId = await window.kaonaCreateDesktop.openWriteStream(filePath);
                    const ab = await archiveBlob.arrayBuffer();
                    await window.kaonaCreateDesktop.writeStreamChunk(streamId, new Uint8Array(ab), 0);
                    await window.kaonaCreateDesktop.closeWriteStream(streamId);
                    setLastExportSavedPath(filePath);
                    setExportMsg(tx(
                        `Archive portable enregistrée : ${suggestedName} (${(archiveBlob.size / (1024 * 1024)).toFixed(1)} Mo — médias + audio + polices inclus).`,
                        `Portable archive saved: ${suggestedName} (${(archiveBlob.size / (1024 * 1024)).toFixed(1)} MB — media + audio + fonts bundled).`,
                    ));
                } else {
                    setExportMsg('');
                }
            } else {
                downloadBlob(archiveBlob, suggestedName);
                setExportMsg(tx(
                    `Archive portable téléchargée : ${suggestedName} (${(archiveBlob.size / (1024 * 1024)).toFixed(1)} Mo).`,
                    `Portable archive downloaded: ${suggestedName} (${(archiveBlob.size / (1024 * 1024)).toFixed(1)} MB).`,
                ));
            }
        } catch (err) {
            setExportMsg(`${tx('Échec de création de l’archive', 'Archive creation failed')}: ${err?.message || err}`);
        } finally {
            setArchivingBusy(false);
        }
    };

    const openProjectFile = async (file) => {
        try {
            const headBuf = await file.slice(0, 4).arrayBuffer();
            if (isKaonaArchiveFileName(file.name) || isZipMagicBytes(new Uint8Array(headBuf))) {
                setExportMsg(tx('Ouverture de l’archive .kaonacreate…', 'Unpacking .kaonacreate archive…'));
                const unpacked = await unpackKaonaProjectArchive(file);
                for (const fp of unpacked.fonts || []) {
                    await registerCustomFontBytes(fp.bytes, fp.fileName, { explicitFamily: fp.family, persist: false, source: 'project' });
                }
                const cleanName = file.name.replace(/\.(kaonacreate|zip)$/i, '');
                await flushSave();
                const normProj = normalizeProject(unpacked.project);
                replaceWorkingCopy(normProj, { id: null, name: cleanName, saved: null });
                setNameDraft(cleanName);
                for (const [layerId, mediaFile] of unpacked.mediaFiles.entries()) {
                    attachMedia(layerId, mediaFile);
                }
                for (const [clipId, audioFile] of unpacked.audioFiles.entries()) {
                    await attachAudioClip(clipId, audioFile);
                }
                setExportMsg(tx(
                    `Archive ouverte : ${file.name} (${unpacked.mediaFiles.size} média(s), ${unpacked.audioFiles.size} audio, ${(unpacked.fonts || []).length} police(s) restaurés !).`,
                    `Archive opened: ${file.name} (${unpacked.mediaFiles.size} media, ${unpacked.audioFiles.size} audio, ${(unpacked.fonts || []).length} font(s) restored!).`,
                ));
                return;
            }

            const data = JSON.parse(await file.text());
            if (data?.version !== 1 || !Array.isArray(data.layers) || !Array.isArray(data.effects)) throw new Error('format');
            // A project of its own, not yet in the library: the one being
            // worked on is not written over.
            await flushSave();
            replaceWorkingCopy(normalizeProject(data), { id: null, name: file.name.replace(/\.json$/i, ''), saved: null });
            setNameDraft(file.name.replace(/\.json$/i, ''));
            setExportMsg(`Projet ouvert : ${file.name} (pas encore dans la bibliothèque). Recharge les vidéos marquées « à recharger ».`);
        } catch (err) {
            setExportMsg(`${tx('Ce fichier n’est pas un projet valide (.kaonacreate ou .json)', 'Invalid project file (.kaonacreate or .json)')}${err?.message && err.message !== 'format' ? ` : ${err.message}` : ''}.`);
        }
    };

    const openProjectFileRef = useRef(null);
    openProjectFileRef.current = openProjectFile;

    // Chantier #3: Native OS double-click / Open-With .kaonacreate on Windows, macOS & Ubuntu
    useEffect(() => {
        if (!docReady || typeof window === 'undefined' || !window.kaonaCreateDesktop) return undefined;
        let cancelled = false;
        const loadArchiveFromDisk = async (diskPath) => {
            if (!diskPath || cancelled || !window.kaonaCreateDesktop?.readLocalFile) return;
            try {
                const res = await window.kaonaCreateDesktop.readLocalFile(diskPath);
                if (!res?.ok || !res.buffer || cancelled) return;
                const finalName = res.name || String(diskPath).split(/[\\/]/).pop() || 'projet.kaonacreate';
                const f = new File([res.buffer], finalName, {
                    type: 'application/octet-stream',
                    lastModified: res.mtime || Date.now(),
                });
                await openProjectFileRef.current?.(f);
            } catch (err) {
                setExportMsg(`Ouverture .kaonacreate impossible : ${err?.message || err}`);
            }
        };
        window.kaonaCreateDesktop.consumeStartupArchive?.()
            .then((startupPath) => {
                if (startupPath) loadArchiveFromDisk(startupPath);
            })
            .catch(() => {});
        const unsubscribe = window.kaonaCreateDesktop.onOpenArchiveFile?.((payload) => {
            const p = typeof payload === 'string' ? payload : payload?.path;
            if (p) loadArchiveFromDisk(p);
        });
        return () => {
            cancelled = true;
            if (typeof unsubscribe === 'function') unsubscribe();
        };
    }, [docReady]);

    // ---- export

    const isLayerNeededForRender = (layer, idx, list) => (
        isVisualLayerRendered(layer, list)
        || (idx > 0 && isVisualLayerRendered(list[idx - 1], list) && getTrackMatteModeIndex(list[idx - 1]?.trackMatte) > 0)
    );
    const anyLayerSolo = useMemo(() => (project.layers || []).some((l) => Boolean(l?.solo)), [project.layers]);

    const missing = project.layers.filter((l, idx, arr) => isLayerNeededForRender(l, idx, arr) && !isProceduralLayer(l) && !linked[l.id]);
    const missingAudioClips = (project.audioTracks || []).flatMap((tr) => (
        (tr.clips || []).filter((c) => !audioLinked[c.id] && !(c.file && audioLinked[c.file]) && !(c.name && audioLinked[c.name]))
    ));
    const totalMissingCount = missing.length + missingAudioClips.length;
    // The layers the preview does not show as the export will: too fast for
    // a player (over ×16), or not kept up with while playing.
    const unfollowed = project.layers.filter((l, idx, arr) => isLayerNeededForRender(l, idx, arr) && l.kind === 'video' && linked[l.id]
        && (health[l.id]?.issue || (mediaInfo[l.id] && layerEffectiveSpeed(l, mediaInfo[l.id].duration, project.loop) > 16)));
    const totalFrames = Math.round(project.loop * outputFps);
    const estBytes = ((project.output.bitrate * 1e6) / 8) * project.loop;
    const chosen = codecs ? resolveCodec(project.output.codec, codecs, format) : null;

    const startExport = async () => {
        setExportMsg('');
        setLastExportSavedPath(null);
        const container = project.output.container || 'mp4';
        const cInfo = EXPORT_CONTAINER_BY_ID[container] || EXPORT_CONTAINERS[0];

        if (cInfo.audioOnly) {
            if (!hasActiveAudioClips(project)) {
                setExportMsg(tx(
                    'Aucune piste audio active à exporter en .WAV (ajoute une musique ou active le son d’une vidéo).',
                    'No active audio tracks to export as .WAV (add music or unmute a video layer first).',
                ));
                return;
            }
        } else {
            if (!exportSupported()) {
                setExportMsg('Ce navigateur ne sait pas encoder de vidéo ici. Utilise Chrome ou Edge.');
                return;
            }
            if (missing.length) {
                setExportMsg(`Fichier manquant : ${missing.map((l) => l.name).join(', ')}. Recharge-le ou masque le calque.`);
                return;
            }
            const unreadable = project.layers.filter((l, idx, arr) => isLayerNeededForRender(l, idx, arr) && health[l.id]?.code === 4);
            if (unreadable.length) {
                setExportMsg(`Format que Chrome ne sait pas lire : ${unreadable.map((l) => l.name).join(', ')}. Masque le calque, ou convertis la vidéo en H.264 ou H.265.`);
                return;
            }
            if (container === 'mp4' && !chosen) {
                setExportMsg(`Aucun encodeur de ce navigateur n’accepte ${format.width} × ${format.height} à ${outputFps} i/s.`);
                return;
            }
        }

        const baseSlugName = fileSlug(docRef.current?.name) || 'kaona-create';
        const name = cInfo.audioOnly
            ? `${baseSlugName}-48kHz-24bit-${Math.round(project.loop)}s.wav`
            : `${baseSlugName}-${format.width}x${format.height}-${outputFps}fps-${Math.round(project.loop)}s.${cInfo.ext}`;
        let destination;
        try {
            destination = await chooseDestination(name, folder.status === 'ready' ? dirRef.current : null, container);
        } catch (err) {
            setExportMsg(`Enregistrement impossible : ${err.message}`);
            return;
        }
        if (!destination) return;

        const snapshot = projectRef.current;
        const files = {};
        for (let lIdx = 0; lIdx < snapshot.layers.length; lIdx++) {
            const layer = snapshot.layers[lIdx];
            if (isLayerNeededForRender(layer, lIdx, snapshot.layers) && !isProceduralLayer(layer) && filesRef.current.has(layer.id)) {
                files[layer.id] = filesRef.current.get(layer.id);
            }
        }
        // The preview steps aside: the graphics card is the export's.
        exportingRef.current = true;
        audioCtrlRef.current?.stopAll();
        for (const el of sourcesRef.current.values()) if (el instanceof HTMLVideoElement) el.pause();
        const ctrl = new AbortController();
        exportAbortRef.current = ctrl;
        setExporting({ done: 0, total: cInfo.audioOnly ? 1 : totalFrames, warming: true });
        const kitExport = startExportConfirm(exportBtnRef.current);
        const started = performance.now();
        try {
            const effCodec = container === 'mp4' ? chosen.codec : 'vp9';
            const effHw = container === 'mp4' ? chosen.hardware : true;
            const res = await runExport({
                project: snapshot,
                files,
                audioBuffers: audioDecodedRef.current,
                includeAudio: project.output.includeAudio !== false,
                container,
                wavBitDepth: 24,
                format,
                fps: outputFps,
                bitrateMbps: project.output.bitrate,
                codec: effCodec,
                hardware: effHw,
                destination,
                signal: ctrl.signal,
                onProgress: (p) => {
                    setExporting(p);
                    kitExport?.progress(p?.done || 0, p?.total || 0);
                },
                onThumb: (bitmap) => {
                    const c = thumbRef.current;
                    if (c) {
                        c.width = bitmap.width;
                        c.height = bitmap.height;
                        c.getContext('2d').drawImage(bitmap, 0, 0);
                    }
                    bitmap.close();
                },
            });
            if (res.blob) downloadBlob(res.blob, name);
            if (res.savedPath) setLastExportSavedPath(res.savedPath);
            kitExport?.done();
            const mbStr = res.bytesWritten > 0 ? ` · ${(res.bytesWritten / (1024 * 1024)).toFixed(1)} Mo` : '';
            const took = (performance.now() - started) / 1000;
            if (cInfo.audioOnly) {
                setExportMsg(tx(
                    `Master Audio .WAV exporté en ${fmtDuration(took)} : ${name} (48 kHz · 24-bit PCM Studio${mbStr}).`,
                    `Studio Master .WAV exported in ${fmtDuration(took)}: ${name} (48 kHz · 24-bit PCM${mbStr}).`,
                ));
            } else {
                const audioLabel = res.hasAudio ? ` + Audio (${res.audioCodec?.toUpperCase() || 'AAC'} 48 kHz)` : '';
                const codecLabel = container === 'mp4'
                    ? (CODECS.find((c) => c.id === effCodec)?.label || 'H.264')
                    : cInfo.badge;
                setExportMsg(`Export terminé en ${fmtDuration(took)} : ${name} (${codecLabel}${audioLabel}${mbStr}, ${(totalFrames / Math.max(0.01, took)).toFixed(1)} i/s en moyenne).`);
            }
        } catch (err) {
            if (err?.name === 'AbortError') kitExport?.cancel();
            else kitExport?.fail();
            setExportMsg(err?.name === 'AbortError' ? 'Export arrêté (le fichier est incomplet).' : `Échec de l’export : ${err?.message || err}`);
        } finally {
            exportingRef.current = false;
            setExporting(null);
        }
    };

    const runBatchExport = async (formatsList = [], batchOpts = {}) => {
        if (!Array.isArray(formatsList) || formatsList.length === 0) return;
        const useSmartReframe = batchOpts?.smartReframe !== false;
        setExportMsg('');
        setLastExportSavedPath(null);
        if (!exportSupported()) {
            setExportMsg('Ce navigateur ne sait pas encoder de vidéo ici.');
            return;
        }
        if (missing.length) {
            setExportMsg(`Fichier manquant : ${missing.map((l) => l.name).join(', ')}. Recharge-le ou masque le calque.`);
            return;
        }
        const snapshot = projectRef.current;
        const files = {};
        for (let lIdx = 0; lIdx < snapshot.layers.length; lIdx++) {
            const layer = snapshot.layers[lIdx];
            if (isLayerNeededForRender(layer, lIdx, snapshot.layers) && !isProceduralLayer(layer) && filesRef.current.has(layer.id)) {
                files[layer.id] = filesRef.current.get(layer.id);
            }
        }
        exportingRef.current = true;
        audioCtrlRef.current?.stopAll();
        for (const el of sourcesRef.current.values()) if (el instanceof HTMLVideoElement) el.pause();
        const ctrl = new AbortController();
        exportAbortRef.current = ctrl;
        const started = performance.now();
        const exportedNames = [];
        let totalBatchBytes = 0;
        let lastSavedDiskPath = null;
        try {
            for (let idx = 0; idx < formatsList.length; idx++) {
                if (ctrl.signal.aborted) break;
                const fmt = formatsList[idx];
                const itemFps = Number(fmt.fps) > 0 ? Number(fmt.fps) : outputFps;
                const itemBitrate = Number(fmt.bitrateMbps) > 0 ? Number(fmt.bitrateMbps) : project.output.bitrate;
                const itemIncludeAudio = fmt.includeAudio !== undefined ? Boolean(fmt.includeAudio) : (project.output.includeAudio !== false);
                const targetFmtId = FORMAT_BY_ID[fmt.formatId] ? fmt.formatId : (FORMAT_BY_ID[fmt.id] ? fmt.id : null);
                let itemProject = useSmartReframe && targetFmtId ? smartReframeProject(snapshot, targetFmtId) : snapshot;
                if (Number(fmt.maxDurationSec) > 0 && itemProject.loop > Number(fmt.maxDurationSec)) {
                    itemProject = { ...itemProject, loop: Number(fmt.maxDurationSec) };
                }
                const itemFrames = Math.max(1, Math.round(itemProject.loop * itemFps));
                const probed = await probeCodecs({
                    width: fmt.width,
                    height: fmt.height,
                    fps: itemFps,
                    bitrate: itemBitrate * 1e6,
                });
                const fmtChosen = resolveCodec(project.output.codec, probed, fmt) || chosen;
                if (!fmtChosen) continue;
                const slugSuffix = fmt.suffix || `${fmt.width}x${fmt.height}-${itemFps}fps`;
                const name = `${fileSlug(docRef.current?.name) || 'kaona-create'}-${slugSuffix}-${Math.round(itemProject.loop)}s.mp4`;
                const batchTag = `${idx + 1}/${formatsList.length} (${fmt.label || `${fmt.width}×${fmt.height}`})`;
                setExporting({ done: 0, total: itemFrames, warming: true, batchLabel: batchTag });
                const res = await runExport({
                    project: itemProject,
                    files,
                    audioBuffers: audioDecodedRef.current,
                    includeAudio: itemIncludeAudio,
                    format: { id: fmt.id, label: fmt.label, width: fmt.width, height: fmt.height },
                    fps: itemFps,
                    bitrateMbps: itemBitrate,
                    codec: fmtChosen.codec,
                    hardware: fmtChosen.hardware,
                    destination: 'memory',
                    signal: ctrl.signal,
                    onProgress: (p) => setExporting({ ...p, batchLabel: batchTag }),
                    onThumb: (bitmap) => {
                        const c = thumbRef.current;
                        if (c) {
                            c.width = bitmap.width;
                            c.height = bitmap.height;
                            c.getContext('2d').drawImage(bitmap, 0, 0);
                        }
                        bitmap.close();
                    },
                });
                if (res.blob) {
                    totalBatchBytes += res.bytesWritten || res.blob.size || 0;
                    if (folder.status === 'ready' && dirRef.current) {
                        try {
                            const outFile = new File([res.blob], name, { type: 'video/mp4' });
                            await storeInFolder(dirRef.current, outFile);
                            if (dirRef.current.desktopPath) {
                                lastSavedDiskPath = `${dirRef.current.desktopPath}/${name}`;
                            }
                        } catch {
                            downloadBlob(res.blob, name);
                        }
                    } else {
                        downloadBlob(res.blob, name);
                    }
                    exportedNames.push(fmt.label ? `${fmt.label} (${fmt.width}×${fmt.height})` : `${fmt.width}×${fmt.height}`);
                }
            }
            if (lastSavedDiskPath) setLastExportSavedPath(lastSavedDiskPath);
            const took = (performance.now() - started) / 1000;
            const totalMb = totalBatchBytes > 0 ? ` · ${(totalBatchBytes / (1024 * 1024)).toFixed(1)} Mo` : '';
            setExportMsg(tx(
                `Pack Multi-Plateformes exporté en ${fmtDuration(took)} (${exportedNames.length} rendus${totalMb} : ${exportedNames.join(', ')}).`,
                `Multi-Platform Pack exported in ${fmtDuration(took)} (${exportedNames.length} renders${totalMb}: ${exportedNames.join(', ')}).`,
            ));
        } catch (err) {
            setExportMsg(err?.name === 'AbortError' ? tx('Batch Export arrêté.', 'Batch Export cancelled.') : `${tx('Échec du Batch Export', 'Batch Export failed')}: ${err?.message || err}`);
        } finally {
            exportingRef.current = false;
            setExporting(null);
        }
    };

    // ---- v1.7.0 Helpers: 2.5D Camera, Kinetic Lyrics, Visualizer & Live Sources
    const updateCamera = useCallback((patchOrUpdater) => {
        update((p) => {
            const cur = normalizeCamera25D(p.camera);
            const next = typeof patchOrUpdater === 'function' ? patchOrUpdater(cur) : { ...cur, ...patchOrUpdater };
            return { ...p, camera: normalizeCamera25D(next) };
        }, 'camera:update');
    }, [update]);

    const templateFactories = useMemo(() => ({
        generator: (mode) => generatorLayer(mode),
        gradient: () => gradientLayer(),
        particles: () => particlesLayer(),
        solid: () => solidLayer(),
        detection: () => detectionLayer(),
    }), []);
    const buildProjectFromTemplate = useCallback((tpl) => {
        const built = buildTemplateProject(tpl, { factories: templateFactories, newEffect, effectDefs: EFFECT_BY_TYPE });
        return withLayerColors({ ...defaultProject(), ...built });
    }, [templateFactories]);
    const applyTemplate = useCallback((templateId) => {
        const tpl = TEMPLATE_BY_ID[templateId];
        if (!tpl) return;
        const built = buildTemplateProject(tpl, { factories: templateFactories, newEffect, effectDefs: EFFECT_BY_TYPE });
        update((p) => withLayerColors({ ...p, layers: built.layers, effects: built.effects }), 'template:apply');
        setSelectedLayer(built.layers[built.layers.length - 1]?.id || null);
        templatesDismissedRef.current = true;
        setTemplatesOpen(false);
    }, [templateFactories, update]);
    // Vue Nodes : la timeline est repliée le temps de la vue (plus de place pour les fenêtres),
    // puis remise comme elle était.
    const nodesTimelineRef = useRef(null);
    useEffect(() => {
        if (nodesOpen) {
            nodesTimelineRef.current = timelineOpen;
            if (timelineOpen) setTimelineOpen(false);
        } else if (nodesTimelineRef.current !== null) {
            if (nodesTimelineRef.current) setTimelineOpen(true);
            nodesTimelineRef.current = null;
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [nodesOpen]);
    const projectIsUntouched = useMemo(
        () => isUntouchedDefaultProject(project, defaultProject().effects),
        [project],
    );
    useEffect(() => {
        if (!projectIsUntouched) {
            templatesDismissedRef.current = false;
            return;
        }
        if (!templatesDismissedRef.current) setTemplatesOpen(true);
    }, [projectIsUntouched]);
    const closeTemplates = useCallback(() => {
        templatesDismissedRef.current = true;
        setTemplatesOpen(false);
    }, []);
    // Dans Kaona Frame, la galerie s'ouvre à chaque arrivée sur l'onglet Animate, projet rempli
    // ou non : c'est un sélecteur que l'on referme pour continuer (« Garder mon projet », Échap),
    // et choisir un modèle sur un projet rempli demande une confirmation (annulable par Ctrl+Z).
    // Frame appelle `__kaonaFrameShowTemplates` (create-workspace.js) ; la toute première arrivée,
    // avant que le studio soit prêt, est relevée ici via `__kaonaFrameTakeTemplateRequest`.
    useEffect(() => {
        if (!IS_FRAME_EMBED || typeof window === 'undefined') return undefined;
        const show = () => setTemplatesOpen(true);
        window.__kaonaFrameShowTemplates = show;
        try {
            if (window.__kaonaFrameTakeTemplateRequest?.()) show();
        } catch { /* hôte indisponible */ }
        return () => {
            if (window.__kaonaFrameShowTemplates === show) delete window.__kaonaFrameShowTemplates;
        };
    }, []);

    const addDetectionToProject = useCallback(() => {
        const l = detectionLayer();
        update((p) => ({ ...p, layers: [...p.layers, l] }));
        setSelectedLayer(l.id);
        setSidebarMode('visual');
        setLeftCollapsed(false);
    }, [update]);

    const addLyricsToProject = useCallback(() => {
        const l = lyricsLayer(projectRef.current.loop);
        update((p) => ({ ...p, layers: [...p.layers, l] }));
        setSelectedLayer(l.id);
        setSidebarMode('visual');
        setLeftCollapsed(false);
    }, [update]);

    const addVisualizerToProject = useCallback(() => {
        const l = visualizerLayer();
        update((p) => ({ ...p, layers: [...p.layers, l] }));
        setSelectedLayer(l.id);
        setSidebarMode('visual');
        setLeftCollapsed(false);
    }, [update]);

    const openLivePickerForLayer = useCallback((existingLayerId = null) => {
        setLiveTargetLayerId(existingLayerId);
        setLivePickerOpen(true);
    }, []);

    const handleConnectLiveVideoSource = useCallback(async (srcConfig) => {
        if (!liveMgrRef.current) return;
        let targetId = liveTargetLayerId;
        if (!targetId || !projectRef.current.layers.some((l) => l.id === targetId && l.kind === 'live')) {
            const l = liveLayer(srcConfig.sourceName || tx('Source Live', 'Live Source'));
            targetId = l.id;
            update((p) => ({ ...p, layers: [...p.layers, l] }));
            setSelectedLayer(l.id);
            setSidebarMode('visual');
            setLeftCollapsed(false);
        }
        try {
            const entry = await liveMgrRef.current.openLayerStream(targetId, {
                ...srcConfig,
                width: format.width <= 1920 ? format.width : 1920,
                height: format.height <= 1080 ? format.height : 1080,
                fps: Math.min(60, outputFps),
            });
            if (entry?.videoEl) {
                sourcesRef.current.set(targetId, entry.videoEl);
                setMediaInfo((m) => ({
                    ...m,
                    [targetId]: { duration: 0, w: entry.sourceInfo.width, h: entry.sourceInfo.height },
                }));
                if (entry.sourceInfo?.label) {
                    setLayer(targetId, { name: `${entry.sourceInfo.label.slice(0, 26)}` });
                }
            }
        } catch (err) {
            if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') {
                setExportMsg(`${tx('Flux live indisponible', 'Live feed failed')}: ${err?.message || err}`);
            }
        }
    }, [liveTargetLayerId, format.width, format.height, outputFps, update, setLayer, tx]);

    const handleConnectLiveAudioOnly = useCallback(async (audioOpts) => {
        if (!liveMgrRef.current) return;
        try {
            await liveMgrRef.current.openLiveAudioInput(audioOpts);
        } catch (err) {
            if (err?.name !== 'NotAllowedError' && err?.name !== 'AbortError') {
                setExportMsg(`${tx('Audio live indisponible', 'Live audio failed')}: ${err?.message || err}`);
            }
        }
    }, [tx]);

    const addModel3DToProject = useCallback(() => {
        const l = model3dLayer('torusKnot');
        update((p) => ({ ...p, layers: [...p.layers, l] }), 'layer:addModel3d');
        setSelectedLayer(l.id);
        setSidebarMode('visual');
        setLeftCollapsed(false);
    }, [update]);

    const createSubjectBehindText = useCallback((layerId) => {
        const curLayers = projectRef.current?.layers || [];
        const idx = curLayers.findIndex((x) => x.id === layerId);
        if (idx < 0) return;
        const src = curLayers[idx];
        const titleBetween = {
            ...solidLayer(),
            name: tx('Titre derrière Sujet', 'Title Behind Subject'),
            text: 'KAONA CREATE',
            fontSize: 0.14,
            fontWeight: 900,
            bgOpacity: 0,
            textShadow: 0.72,
        };
        const fgCutout = {
            ...src,
            id: uid('layer'),
            color: undefined,
            name: `${src.name} · ${tx('Sujet IA', 'AI Subject')}`,
            aiCutout: {
                enabled: true,
                mode: 'auto',
                threshold: 0.46,
                softness: 0.22,
                feather: 0.16,
                choke: 0,
                invert: false,
                bgDim: 0,
                edgeSnap: 0.65,
                temporalSmooth: 0.32,
                cleanPlateSig: null,
            },
        };
        const srcFile = filesRef.current.get(layerId);
        if (srcFile) {
            rememberedFile(layerId)
                .then((h) => attachMedia(fgCutout.id, srcFile, h || null))
                .catch(() => attachMedia(fgCutout.id, srcFile));
        }
        update((p) => {
            const pos = p.layers.findIndex((x) => x.id === layerId);
            if (pos < 0) return p;
            const nextLayers = [...p.layers];
            nextLayers.splice(pos + 1, 0, titleBetween, fgCutout);
            return withLayerColors({ ...p, layers: nextLayers });
        }, `layer:${layerId}:subjectBehindText`);
        setSelectedLayer(titleBetween.id);
    }, [attachMedia, tx, update]);

    // ---- v1.9.0 Helpers: Video Native Audio, Reference Snapshots, Auto-Captions & Smart Reframe
    const toggleVideoNativeAudio = useCallback(async (layerId, nextEnabled) => {
        setLayer(layerId, { videoAudioEnabled: Boolean(nextEnabled) }, `layer:${layerId}:vAudio`);
        if (!nextEnabled) return;
        const key = `video:${layerId}`;
        if (audioDecodedRef.current.has(key)) return;
        const file = filesRef.current.get(layerId);
        if (!file) return;
        try {
            const { decoded } = await extractAudioFromVideoFile(file, { makeWavFile: false });
            if (decoded) {
                audioDecodedRef.current.set(key, decoded);
                setAudioLinked((prev) => ({ ...prev, [key]: true }));
                if (decoded.bpmInfo) {
                    setBeatMarkers((prev) => (prev.length > 0 ? prev : (decoded.bpmInfo.beats || [])));
                    setTimelineBpm((prev) => (prev > 0 ? prev : decoded.bpmInfo.bpm));
                }
            }
        } catch (err) {
            setLayer(layerId, { videoAudioEnabled: false });
            setExportMsg(`${tx('Aucune piste audio exploitable dans cette vidéo', 'No usable audio track in this video')}: ${err?.message || err}`);
        }
    }, [setLayer, tx]);

    const extractVideoAudioToTimeline = useCallback(async (layerId) => {
        if (extractingVideoAudioId) return;
        const layer = (projectRef.current?.layers || []).find((l) => l.id === layerId);
        const file = filesRef.current.get(layerId);
        if (!layer || !file) return;
        setExtractingVideoAudioId(layerId);
        try {
            const { decoded, wavFile } = await extractAudioFromVideoFile(file, { makeWavFile: true });
            const newTrack = {
                ...createAudioTrack((projectRef.current.audioTracks?.length || 0)),
                name: `${(layer.name || file.name || 'Vidéo').replace(/\.[^.]+$/, '').slice(0, 22)}`,
            };
            const inSec = Math.max(0, Number(layer.in) || 0);
            const outSec = Number(layer.out) > inSec ? Number(layer.out) : decoded.duration;
            const seg0 = Array.isArray(layer.segments) && layer.segments.length > 0 ? layer.segments[0] : null;
            const startOnTl = seg0 ? Math.max(0, Number(seg0.start) || 0) : 0;
            const endOnTl = seg0
                ? Math.min(projectRef.current.loop, Math.max(startOnTl + 0.1, Number(seg0.end) || projectRef.current.loop))
                : Math.min(projectRef.current.loop, Math.max(0.2, (outSec - inSec) / Math.max(0.1, Number(layer.speed) || 1)));

            const clip = {
                ...createAudioClip({
                    name: wavFile.name,
                    file: wavFile.name,
                    duration: decoded.duration,
                    start: startOnTl,
                    loop: projectRef.current.loop,
                }),
                start: startOnTl,
                end: endOnTl,
                timelineStart: startOnTl,
                timelineEnd: endOnTl,
                offset: inSec,
                speed: Number(layer.speed) || 1,
                gainDb: Number(layer.videoAudioGainDb ?? 0),
                loopClip: layer.mode !== 'once',
                userTrimmedEnd: true,
            };
            newTrack.clips = [clip];

            audioFilesRef.current.set(clip.id, wavFile);
            audioDecodedRef.current.set(clip.id, decoded);
            audioDecodedRef.current.set(wavFile.name, decoded);
            const peaks = decoded.peaks || extractWaveformPeaks(decoded, 320);
            setAudioPeaks((prev) => ({ ...prev, [clip.id]: peaks, [wavFile.name]: peaks }));
            setAudioLinked((prev) => ({ ...prev, [clip.id]: true, [wavFile.name]: true }));
            if (decoded.bpmInfo) {
                setAudioBpmMap((prev) => ({ ...prev, [clip.id]: decoded.bpmInfo, [wavFile.name]: decoded.bpmInfo }));
                setBeatMarkers((prev) => (prev.length > 0 ? prev : (decoded.bpmInfo.beats || [])));
                setTimelineBpm((prev) => (prev > 0 ? prev : decoded.bpmInfo.bpm));
            }

            update((p) => ({
                ...p,
                layers: p.layers.map((l) => (l.id === layerId ? { ...l, videoAudioEnabled: false } : l)),
                audioTracks: [...(p.audioTracks || []), newTrack],
            }), `layer:${layerId}:extractAudio`);
            setTimelineOpen(true);
            setExportMsg(tx(
                `Bande-son extraite vers la Timeline : « ${newTrack.name} » (${decoded.duration.toFixed(1)}s · 48 kHz).`,
                `Soundtrack extracted to Timeline: "${newTrack.name}" (${decoded.duration.toFixed(1)}s · 48 kHz).`,
            ));
        } catch (err) {
            setExportMsg(`${tx('Extraction audio impossible', 'Audio extraction failed')}: ${err?.message || err}`);
        } finally {
            setExtractingVideoAudioId(null);
        }
    }, [extractingVideoAudioId, tx, update]);

    const captureReferenceSnapshot = useCallback(() => {
        const c = canvasRef.current;
        if (!c) return;
        try {
            const dataUrl = c.toDataURL('image/jpeg', 0.9);
            const id = `snap-${Date.now()}`;
            const label = `Snap #${referenceSnapshots.length + 1} (${fmtTime(timeRef.current)})`;
            setReferenceSnapshots((prev) => [{ id, label, dataUrl }, ...prev].slice(0, 6));
            setActiveSnapshotId(id);
            setSplitCompare((prev) => ({ ...prev, enabled: true }));
        } catch {
            // Ignore tainted canvas errors
        }
    }, [referenceSnapshots.length]);

    const handleApplyAutoCaptions = useCallback(({ cues, lyricStyle, lyricTransition, fontFamily }) => {
        if (!Array.isArray(cues) || cues.length === 0) return;
        update((p) => {
            const existingIdx = p.layers.findIndex((l) => l.id === selectedLayer && l.kind === 'lyrics');
            if (existingIdx >= 0) {
                return {
                    ...p,
                    layers: p.layers.map((l, i) => (
                        i === existingIdx
                            ? {
                                ...l,
                                cues,
                                lyricsRaw: cues.map((c) => c.text).join('\n'),
                                lyricStyle: lyricStyle || l.lyricStyle,
                                lyricTransition: lyricTransition || l.lyricTransition,
                                fontFamily: fontFamily || l.fontFamily,
                            }
                            : l
                    )),
                };
            }
            const lyr = {
                ...lyricsLayer(p.loop),
                name: tx('Sous-Titres Auto', 'Auto-Captions'),
                cues,
                lyricsRaw: cues.map((c) => c.text).join('\n'),
                lyricStyle: lyricStyle || 'capcutBox',
                lyricTransition: lyricTransition || 'springUp',
                fontFamily: fontFamily || 'Impact, "Arial Black", sans-serif',
            };
            setSelectedLayer(lyr.id);
            return { ...p, layers: [...p.layers, lyr] };
        }, 'captions:auto');
        setSidebarMode('visual');
        setLeftCollapsed(false);
    }, [selectedLayer, tx, update]);

    const handleApplySmartReframe = useCallback((targetFormatId, opts = {}) => {
        update((p) => smartReframeProject(p, targetFormatId, opts), `reframe:${targetFormatId}`);
        const fmtObj = FORMAT_BY_ID[targetFormatId];
        if (fmtObj) {
            setExportMsg(tx(
                `Smart Reframe appliqué → ${fmtObj.label} (titres, sous-titres & calques adaptés).`,
                `Smart Reframe applied → ${fmtObj.label} (titles, captions & layers adapted).`,
            ));
        }
    }, [tx, update]);

    // A still at the output's full size, as PNG.
    const exportStill = () => {
        const engine = engineRef.current;
        if (!engine) return;
        exportingRef.current = true;
        engine.setSize(format.width, format.height);
        const tNow = timeRef.current;
        const pcm = audioBandsTimelineRef.current?.pcm || null;
        const visualizerData = pcm?.left?.length
            ? { master: computeVisualizerTextureBytes({ left: pcm.left, right: pcm.right, sampleRate: pcm.sampleRate, t: tNow }), byTrack: {} }
            : null;
        engine.render(projectRef.current, tNow, sourcesRef.current, {
            bypass: bypassRef.current,
            visualizerData,
            audioBands: liveAudioBands,
        });
        engine.gl.canvas.toBlob((blob) => {
            if (blob) downloadBlob(blob, `${fileSlug(docRef.current?.name) || 'visuals'}-${format.width}x${format.height}-${fmtTime(timeRef.current).replace(':', 'm')}s.png`);
            engine.setSize(previewSize.w, previewSize.h);
            engine.resetHistory();
            exportingRef.current = false;
        }, 'image/png');
    };

    // ---- render

    const effectGroups = CATEGORIES.map((c) => ({ ...c, types: EFFECT_TYPES.filter((d) => d.category === c.id) }));

    const selectedLayerObj = project.layers.find((l) => l.id === selectedLayer) || project.layers[project.layers.length - 1] || null;
    const activeEffectObj = project.effects.find((e) => e.id === openEffect) || null;
    const existingEffectTypes = new Set(project.effects.map((e) => e.type));

    const commandActions = [
        { id: 'play', icon: playing ? 'pause' : 'play', label: playing ? t('top.pause') : t('top.play'), shortcut: 'Space', run: togglePlay },
        { id: 'timeline', icon: '🎞️', label: t('top.timeline'), shortcut: 'T', run: () => setTimelineOpen((o) => !o) },
        { id: 'live-perf', icon: '🎹', label: tx('Console Live Performance & WebMIDI', 'Live Performance & WebMIDI Console'), shortcut: 'P', run: () => setLiveDockOpen((o) => !o) },
        { id: 'live-rec', icon: '●', label: tx('Enregistrer Automation Live (REC)', 'Record Live Automation (REC)'), shortcut: 'R', run: toggleRecArmed },
        { id: 'audio-mode', icon: '🎚️', label: t('top.audioStudio'), shortcut: 'A', run: () => setSidebarMode((m) => (m === 'audio' ? 'visual' : 'audio')) },
        { id: 'fit-stage', icon: fitStage ? 'expand' : 'grid', label: fitStage ? t('top.fullStage') : t('top.fitStage'), run: () => setFitStage((v) => !v) },
        { id: 'scopes', icon: '📊', label: t('top.scopes'), shortcut: 'W', run: () => setScopesOpen((o) => !o) },
        { id: 'camera-25d', icon: '🎥', label: t('camera.title'), run: () => setCameraOpen((o) => !o) },
        { id: 'auto-grade', icon: '✨', label: tx('Auto-Grade Couleurs (Parade RGB)', 'Auto-Grade Color Wheels (from Scopes)'), run: applyAutoGradeFromScopes },
        { id: 'add-media', icon: '🎬', label: t('layers.addMedia'), run: addFromPicker },
        { id: 'add-generator', icon: '🎛️', label: t('layers.addGenerator'), run: () => { const l = generatorLayer('plasma'); update((p) => ({ ...p, layers: [...p.layers, l] })); setSelectedLayer(l.id); setSidebarMode('visual'); setLeftCollapsed(false); } },
        { id: 'add-model3d', icon: '🧊', label: t('layers.addModel3d'), run: addModel3DToProject },
        { id: 'add-visualizer', icon: '📊', label: t('layers.addVisualizer'), run: addVisualizerToProject },
        { id: 'add-lyrics', icon: '🎤', label: t('layers.addLyrics'), run: addLyricsToProject },
        { id: 'nodes', icon: 'nodes', label: tx('Vue Nodes (effets reliés)', 'Nodes view (linked effects)'), run: () => setNodesOpen((v) => !v) },
        { id: 'templates', icon: 'grid', label: tx('Galerie de modèles de projet', 'Project template gallery'), run: () => setTemplatesOpen(true) },
        { id: 'add-detection', icon: 'target', label: tx('Ajouter un calque Détection (cadres de visée)', 'Add a Detection layer (targeting frames)'), run: addDetectionToProject },
        { id: 'add-live', icon: '🔴', label: t('layers.addLive'), run: () => openLivePickerForLayer(null) },
        { id: 'add-music', icon: '🎵', label: t('transport.addMusic'), run: () => addAudioFromPicker(null) },
        { id: 'add-particles', icon: '✨', label: t('layers.addParticles'), run: () => { const l = particlesLayer(); update((p) => ({ ...p, layers: [...p.layers, l] })); setSelectedLayer(l.id); } },
        { id: 'add-title', icon: '🔤', label: t('layers.addTitle'), run: () => { const l = solidLayer(); update((p) => ({ ...p, layers: [...p.layers, l] })); setSelectedLayer(l.id); } },
        { id: 'auto-cut', icon: '🪄', label: t('autoCut.title'), run: () => setAutoCutOpen(true) },
        { id: 'auto-captions', icon: '💬', label: tx('Sous-Titres Auto IA & Alignement Voix', 'AI Auto-Captions & Vocal Sync'), run: () => setAutoCaptionsOpen(true) },
        { id: 'split-ab', icon: '🌗', label: tx('Comparateur Split-Screen Avant/Après (A/B Wipe)', 'Before/After Split-Screen Wipe Comparator'), run: () => setSplitCompare((s) => ({ ...s, enabled: !s.enabled })) },
        { id: 'smart-reframe', icon: '📐', label: tx('Smart Reframe (Convertir 16:9 ↔ 9:16 ↔ 1:1)', 'Smart Reframe (Convert 16:9 ↔ 9:16 ↔ 1:1)'), run: () => setSmartReframeOpen(true) },
        { id: 'safe-zones', icon: '📱', label: tx('Guides Safe Zones (TikTok / Reels / Shorts / Spotify Canvas)', 'Safe Zone Guides (TikTok / Reels / Shorts / Spotify Canvas)'), run: () => setSafeZoneId((cur) => (cur === 'off' ? 'tiktok' : 'off')) },
        { id: 'duplicate-sel', icon: '⧉', label: tx('Dupliquer le calque ou l’effet sélectionné', 'Duplicate selected layer or effect'), shortcut: 'Ctrl+D', run: () => { if (selectedLayer) duplicateLayer(selectedLayer); else if (openEffect) duplicateEffectById(openEffect); } },
        { id: 'transparent-bg', icon: '🏁', label: tx('Activer/Désactiver Fond Transparent (Canal Alpha)', 'Toggle Transparent Background (Alpha Channel)'), run: () => update((p) => ({ ...p, transparentBg: !p.transparentBg }), 'transparentBg') },
        { id: 'save-archive', icon: '📦', label: tx('Exporter Archive Portable (.kaonacreate)', 'Export Portable Archive (.kaonacreate)'), run: savePortableArchive },
        { id: 'smart-locate', icon: '✦', label: totalMissingCount > 0 ? t('window.smartLocate', { count: totalMissingCount }) : tx('Smart Locate — Relocaliser les médias', 'Smart Locate — Relink Media'), run: () => runSmartLocate({ chooseFolder: false }) },
        { id: 'export-mp4', icon: '🚀', label: t('transport.export'), run: startExport },
        { id: 'export-batch', icon: '📦', label: t('transport.multiFormat'), run: () => setBatchExportOpen(true) },
        { id: 'export-png', icon: '🖼️', label: t('transport.stillPng'), run: exportStill },
        { id: 'report-bug', icon: '🐞', label: t('window.reportBug'), run: () => setBugReportOpen(true) },
        { id: 'settings', icon: '⚙️', label: t('window.settings'), run: () => setSettingsOpen(true) },
        { id: 'shortcuts', icon: '⌨️', label: t('shortcuts.title'), shortcut: '?', run: () => setShortcutsOpen(true) },
    ];

    const saveStatusText = save.state === 'local' ? t('save.local')
        : save.state === 'saving' ? t('save.saving')
        : save.state === 'saved' ? t('save.saved')
        : save.state === 'dirty' ? t('save.dirty')
        : save.state === 'login' ? t('save.login')
        : save.state === 'conflict' ? t('save.conflict')
        : save.state === 'missing' ? t('save.missing')
        : t('save.error');

    return (
        <div dir="ltr" className="fixed inset-0 z-[60] overflow-hidden bg-[var(--k-bg)] text-white select-none">
            <div
                style={{ left: stageBox.left, top: stageBox.top, width: stageBox.width, height: stageBox.height }}
                className="absolute flex items-center justify-center transition-[left,top,width,height] duration-150"
            >
                <canvas
                    ref={canvasRef}
                    style={{
                        width: displaySize.w,
                        height: displaySize.h,
                        ...(project.transparentBg
                            ? {
                                backgroundImage: 'repeating-conic-gradient(#1e182b 0% 25%, #0d0a14 0% 50%)',
                                backgroundSize: '20px 20px',
                            }
                            : {}),
                    }}
                    className={`block ${project.transparentBg ? '' : 'bg-black'} ${ui && fitStage ? 'rounded-lg shadow-[0_12px_50px_rgba(0,0,0,0.85)] ring-1 ring-white/10' : ''}`}
                    onDoubleClick={toggleFullscreen}
                />
                {splitCompare.enabled && (
                    <div
                        style={{ width: displaySize.w, height: displaySize.h }}
                        className="pointer-events-none absolute"
                    >
                        <SplitCompareStageOverlay
                            splitCompare={splitCompare}
                            onChangeSplitCompare={setSplitCompare}
                            snapshots={referenceSnapshots}
                            activeSnapshotId={activeSnapshotId}
                            onSelectSnapshot={setActiveSnapshotId}
                            onCaptureSnapshot={captureReferenceSnapshot}
                            onDeleteSnapshot={(id) => {
                                setReferenceSnapshots((prev) => prev.filter((s) => s.id !== id));
                                if (activeSnapshotId === id) setActiveSnapshotId(null);
                            }}
                        />
                    </div>
                )}
            </div>

            {nodesOpen && ui && (
                <div
                    style={{ left: stageBox.left, top: stageBox.top, width: stageBox.width, height: stageBox.height }}
                    className="absolute z-[5]"
                >
                    <NodeGraphOverlay
                        effects={project.effects}
                        layers={project.layers}
                        output={project.output}
                        layout={project.nodeLayout || null}
                        lang={lang}
                        trLabel={trLabel}
                        onLayout={(next) => update((p) => {
                            const { nodeLayout, ...rest } = p;
                            return next ? { ...rest, nodeLayout: next } : rest;
                        }, 'nodes:layout')}
                        onEffects={(fn, freezeLayout) => update((p) => ({ ...p, effects: fn(p.effects), ...(freezeLayout ? { nodeLayout: freezeLayout } : {}) }))}
                        onParam={(id, k, v) => setEffectParam(id, k, v)}
                        onMix={(id, v) => setEffect(id, { mix: v }, `fx:${id}:mix`)}
                        onOpenEffect={(id) => { setOpenEffect(id); setRightCollapsed(false); }}
                        onAddEffect={() => { setRightCollapsed(false); setFxBrowserOpen(true); }}
                        onClose={() => setNodesOpen(false)}
                    />
                </div>
            )}

            <SafeZonesStageOverlay
                stageRect={canvasStageRect}
                safeZoneId={safeZoneId}
                uiHidden={!ui}
            />

            <CanvasStageGizmo
                stageRect={canvasStageRect}
                gizmoEnabled={gizmoEnabled && !nodesOpen && !(selectedLayerObj && (rotoEditingLayerId === selectedLayerObj.id || pickingTrackLayerId === selectedLayerObj.id))}
                cameraGizmoMode={cameraGizmoMode}
                cameraObj={project.camera || null}
                uiHidden={!ui}
                layers={project.layers}
                mediaInfo={mediaInfo}
                selectedLayerObj={selectedLayerObj}
                activeEffectObj={activeEffectObj}
                onSelectLayer={setSelectedLayer}
                onUpdateLayer={setLayer}
                onUpdateCamera={updateCamera}
                onUpdateEffectMask={(fxId, mask) => setEffect(fxId, { mask }, `fx:${fxId}:mask`)}
                onPickMedia={addFromPicker}
                onPickAudio={() => addAudioFromPicker(null)}
                onAddParticles={() => {
                    const l = particlesLayer();
                    update((p) => ({ ...p, layers: [...p.layers, l] }));
                    setSelectedLayer(l.id);
                }}
                onAddGenerator={() => {
                    const l = generatorLayer('plasma');
                    update((p) => ({ ...p, layers: [...p.layers, l] }));
                    setSelectedLayer(l.id);
                }}
                onAddLyrics={addLyricsToProject}
                onAddVisualizer={addVisualizerToProject}
                onAddLiveSource={() => openLivePickerForLayer(null)}
                onAddSolidTitle={() => {
                    const l = solidLayer();
                    update((p) => ({ ...p, layers: [...p.layers, l] }));
                    setSelectedLayer(l.id);
                }}
                onOpenRecipes={() => {
                    setSidebarMode('visual');
                    setRightCollapsed(false);
                }}
            />

            <RotoCanvasStageOverlay
                stageRect={canvasStageRect}
                selectedLayer={selectedLayerObj}
                timeShown={timeShown}
                rotoEditing={Boolean(selectedLayerObj && rotoEditingLayerId === selectedLayerObj.id)}
                pickingTrackPoint={Boolean(selectedLayerObj && pickingTrackLayerId === selectedLayerObj.id)}
                onUpdateRotoMask={(rotoMask) => selectedLayerObj && setLayer(selectedLayerObj.id, { rotoMask }, `layer:${selectedLayerObj.id}:rotoPts`)}
                onFinishRotoEditing={() => setRotoEditingLayerId(null)}
                onPickTrackPoint={(ux, uy) => {
                    if (selectedLayerObj && ux !== null && uy !== null) {
                        setLayer(selectedLayerObj.id, {
                            motionTrack: { ...(selectedLayerObj.motionTrack || {}), anchorX: ux, anchorY: uy },
                        }, `layer:${selectedLayerObj.id}:trackAnchor`);
                    }
                    setPickingTrackLayerId(null);
                }}
            />

            {bypass && (
                <p className="pointer-events-none absolute left-1/2 top-3 z-40 -translate-x-1/2 rounded-full border border-(--k-accent)/40 bg-black/75 px-3 py-1 text-[11px] text-white/90 shadow-lg">
                    {t('top.effectsBypassed')}
                </p>
            )}

            {anyLayerSolo && !bypass && (
                <button
                    type="button"
                    onClick={() => update((p) => ({ ...p, layers: p.layers.map((l) => (l.solo ? { ...l, solo: false } : l)) }), 'solo:clear')}
                    className="pointer-events-auto absolute left-1/2 top-3 z-40 -translate-x-1/2 rounded-full border border-amber-400/55 bg-amber-500/20 px-3 py-1 text-[10.5px] font-semibold text-amber-100 shadow-lg backdrop-blur-md hover:bg-amber-500/35"
                    title={tx('Désactiver le mode Solo sur tous les calques', 'Disable Solo on all layers')}
                >
                    <StudioIcon glyph="🎯" className="mr-1" />{tx('Mode Solo actif · Cliquer pour tout réafficher', 'Solo mode active · Click to unsolo all')}
                </button>
            )}

            {webglRestoring && (
                <p role="status" className="pointer-events-none absolute left-1/2 top-12 z-40 -translate-x-1/2 rounded-full border border-sky-400/50 bg-sky-950/85 px-3 py-1 text-[11px] text-sky-100 shadow-lg">
                    <StudioIcon glyph="🛡" className="mr-1" />{tx('Récupération automatique du moteur GPU WebGL2…', 'Auto-restoring WebGL2 GPU engine…')}
                </p>
            )}

            {engineError && (
                <p role="alert" className="absolute left-1/2 top-1/2 z-40 -translate-x-1/2 -translate-y-1/2 rounded-lg bg-red-900/70 px-4 py-3 text-sm">{engineError}</p>
            )}

            <input
                ref={coverArtInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    const lid = coverArtTargetLayerRef.current;
                    if (f && lid) {
                        attachMedia(lid, f);
                        setLayer(lid, { file: f.name });
                    }
                }}
            />
            <input
                ref={fileInputRef}
                type="file"
                accept="video/*,image/*,.glb,.gltf,.obj"
                multiple
                className="hidden"
                onChange={(e) => {
                    addFiles(e.target.files);
                    e.target.value = '';
                }}
            />
            <input
                ref={relinkRef}
                type="file"
                accept="video/*,image/*,.glb,.gltf,.obj"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    const id = relinkTarget.current;
                    e.target.value = '';
                    if (f && id) replaceLayerFile(id, f);
                }}
            />
            <input
                ref={model3dInputRef}
                type="file"
                accept=".glb,.gltf,.obj"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    const lid = model3dTargetLayerRef.current;
                    if (f && lid) {
                        attachMedia(lid, f);
                        setLayer(lid, { file: f.name, name: `${f.name}` });
                    }
                }}
            />
            <input
                ref={projectFileRef}
                type="file"
                accept=".kaonacreate,application/json,.json"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) openProjectFile(f);
                }}
            />
            <input
                ref={audioInputRef}
                type="file"
                accept="audio/*,.wav,.flac,.mp3,.m4a,.ogg,.aac"
                multiple
                className="hidden"
                onChange={(e) => {
                    if (e.target.files?.length) {
                        const relinkTargetAudio = relinkAudioTargetRef.current;
                        relinkAudioTargetRef.current = null;
                        if (relinkTargetAudio?.clipId) {
                            const f = e.target.files[0];
                            update((p) => ({
                                ...p,
                                audioTracks: (p.audioTracks || []).map((tr) => (
                                    tr.id === relinkTargetAudio.trackId
                                        ? {
                                            ...tr,
                                            clips: (tr.clips || []).map((c) => (
                                                c.id === relinkTargetAudio.clipId ? { ...c, name: f.name, file: f.name } : c
                                            )),
                                        }
                                        : tr
                                )),
                            }));
                            attachAudioClip(relinkTargetAudio.clipId, f);
                        } else {
                            addAudioFiles(e.target.files, { trackId: audioTargetTrackRef.current });
                        }
                    }
                    e.target.value = '';
                }}
            />

            <KaonaWindowBar uiHidden={!ui} />

            {!ui && (
                <button
                    type="button"
                    onClick={() => setUi(true)}
                    className={`absolute ${typeof window !== 'undefined' && (!IS_FRAME_EMBED && window.kaonaCreateDesktop?.platform === 'darwin') ? 'left-[86px]' : 'left-3'} top-3 z-40 rounded-md bg-black/55 px-2.5 py-1 text-[11px] text-white/60 hover:text-white`}
                    title={t('top.showTools')}
                >
                    {t('top.tools')}
                </button>
            )}

            {ui && (
                <div className="pointer-events-none absolute inset-0 z-20 flex flex-col gap-2.5 p-3">
                    {/* Top bar */}
                    <div className={`${panelCls} menu-zone ${typeof window !== 'undefined' && (!IS_FRAME_EMBED && window.kaonaCreateDesktop?.platform === 'darwin') ? 'ml-[74px]' : ''} flex max-w-[calc(100vw-160px)] flex-wrap items-center gap-1.5 self-start px-3 py-1.5`}>
                        {leftCollapsed && (
                            <>
                                <span className="brand text-[16px]">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={publicAsset('kaona-create-icon.png')} alt="Kaona Frame" className="h-5 w-5 rounded-[5px] object-cover" />
                                    <span className="brand__name">{IS_FRAME_EMBED ? <>Animate</> : <>Kaona <span className="brand__light">Create</span></>}</span>
                                </span>
                                <span className="text-white/25">|</span>
                            </>
                        )}
                        {totalMissingCount > 0 && (
                            <button
                                type="button"
                                onClick={() => runSmartLocate({ chooseFolder: false })}
                                disabled={Boolean(smartLocating)}
                                title={t('window.smartLocateTitle', { count: totalMissingCount })}
                                className="rounded-md border border-amber-400/50 bg-amber-400/15 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/25 disabled:opacity-50"
                            >
                                ✦ {smartLocating ? 'Scan…' : t('window.smartLocate', { count: totalMissingCount })}
                            </button>
                        )}
                        <TbIcon icon={playing ? 'pause' : 'play'} label={playing ? t('top.pause') : t('top.play')} kbd={tx('Espace', 'Space')} onClick={togglePlay} />
                        <TbIcon icon="eye" label={t('top.compare')} kbd="B" toggle active={bypass} onClick={toggleBypass} />
                        <TbIcon
                            icon="columns"
                            label={tx('Comparateur avant / après à volet', 'Before / after wipe comparator')}
                            toggle
                            active={splitCompare.enabled}
                            onClick={() => setSplitCompare((s) => ({ ...s, enabled: !s.enabled }))}
                        />
                        <TbSep />
                        <TbIcon icon="film" label={t('top.timeline')} kbd="T" toggle active={timelineOpen} onClick={() => setTimelineOpen((o) => !o)} />
                        <TbIcon icon="keyboard" label={tx('Console live : pads FX et MIDI', 'Live console: FX pads and MIDI')} kbd="P" toggle active={liveDockOpen} onClick={() => setLiveDockOpen((o) => !o)} />
                        <TbIcon icon="record" label={tx('Enregistrer l’automation en direct', 'Record live automation')} kbd="R" toggle danger active={recArmed} onClick={toggleRecArmed} />
                        <TbIcon icon="headphones" label={t('top.audioStudio')} kbd="A" toggle active={sidebarMode === 'audio'} onClick={() => setSidebarMode((m) => (m === 'audio' ? 'visual' : 'audio'))} />
                        <TbIcon icon="chart" label={t('top.scopes')} kbd="W" toggle active={scopesOpen} onClick={() => setScopesOpen((o) => !o)} />
                        <button
                            type="button"
                            onClick={() => setNodesOpen((v) => !v)}
                            aria-pressed={nodesOpen}
                            data-toggle-nodes
                            className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[11px] transition-colors ${nodesOpen ? 'border-(--k-accent)/70 bg-(--k-accent)/20 text-white' : 'border-transparent text-white/75 hover:border-white/15 hover:bg-white/[0.06] hover:text-white'}`}
                            title={tx('Vue Nodes : les effets en fenêtres reliées par des câbles, par-dessus la création', 'Nodes view: effects as windows linked by cables, over your creation')}
                        >
                            <StudioIcon name="nodes" size={14} />
                            Nodes
                        </button>
                        <TbSep />
                        <TbIcon icon="search" label={t('top.commandPalette')} kbd="Ctrl+K" onClick={() => setCmdPaletteOpen(true)} />
                        <TbIcon icon="undo" label={t('top.undo')} kbd="Ctrl+Z" onClick={undo} disabled={!hist.undo} />
                        <TbIcon icon="redo" label={t('top.redo')} kbd="Ctrl+Y" onClick={redo} disabled={!hist.redo} />
                        <TbIcon icon="history" label={t('top.versions')} toggle active={menu === 'versions'} onClick={toggleVersions} />
                        <TbSep />
                        <button
                            type="button"
                            className={`${btnCls} max-w-[14rem] truncate ${menu === 'project' ? 'border-(--k-accent) text-white' : ''}`}
                            onClick={() => {
                                setNameDraft(doc?.name || '');
                                const nextOpen = menu !== 'project';
                                setMenu(nextOpen ? 'project' : null);
                                if (nextOpen) {
                                    listDraftRecoverySnapshots().then(setRecoverySnapshots).catch(() => {});
                                }
                            }}
                            aria-expanded={menu === 'project'}
                        >
                            {doc?.name || t('top.untitled')} ▾
                        </button>
                        <span role="status" className={`text-[10.5px] ${SAVE_STYLE[save.state] || 'text-white/40'}`} title={save.error || ''}>
                            {opening && !opening.error ? t('save.opening') : saveStatusText}
                        </span>
                        <button type="button" className={`${btnCls} inline-flex items-center gap-1.5`} onClick={() => setTemplatesOpen(true)} data-open-templates title={tx('Galerie de modèles de projet', 'Project template gallery')}>
                            <StudioIcon name="grid" size={13} />
                            {tx('Modèles', 'Templates')}
                        </button>
                        {!IS_FRAME_EMBED && (<a className={btnCls} href="/visuals/projets" onClick={toLibrary}>{t('top.library')}</a>)}
                        {folder.status === 'none' && (
                            <button type="button" className={btnCls} onClick={chooseFolder}>{t('top.projectFolder')}</button>
                        )}
                        {folder.status === 'prompt' && (
                            <button type="button" className={`${btnCls} border-amber-300/50 text-amber-200`} onClick={allowFolder}>
                                {t('top.openFolder')} « {folder.name} »
                            </button>
                        )}
                        {folder.status === 'ready' && (
                            <button type="button" className={`${btnCls} ${menu === 'folder' ? 'border-(--k-accent) text-white' : ''}`} onClick={() => setMenu(menu === 'folder' ? null : 'folder')} aria-expanded={menu === 'folder'}>
                                {t('top.folderReady')}: {folder.name} ▾
                            </button>
                        )}
                        <TbSep />
                        <button
                            type="button"
                            className={`${btnCls} inline-flex items-center gap-1.5 ${menu === 'view' ? 'border-(--k-accent) text-white' : ''}`}
                            onClick={() => setMenu(menu === 'view' ? null : 'view')}
                            aria-expanded={menu === 'view'}
                            data-view-menu
                        >
                            <StudioIcon name="monitor" size={13} />
                            {tx('Affichage', 'View')} ▾
                        </button>
                        {liveState.liveAudioActive && (
                            <TbIcon icon="mic" label={liveState.liveAudioLabel || 'Live'} toggle active onClick={() => openLivePickerForLayer(null)} />
                        )}
                        <TbIcon
                            icon="globe"
                            label={live.status === 'on' ? `${t('top.liveOn')} · ${live.connected || 0}` : t('top.broadcast')}
                            toggle
                            danger={live.status === 'on'}
                            active={live.status === 'on' || menu === 'live'}
                            onClick={() => setMenu(menu === 'live' ? null : 'live')}
                        />
                        <TbIcon icon="command" label={t('shortcuts.title')} kbd="?" onClick={() => setShortcutsOpen(true)} />
                    </div>

                    {scopesOpen && (
                        <div className="pointer-events-auto absolute right-3 top-14 z-30">
                            <ScopesMonitor
                                open={scopesOpen}
                                onClose={() => setScopesOpen(false)}
                                engineRef={engineRef}
                                liveAudioBands={liveAudioBands}
                                audioLoudness={audioBandsTimelineRef.current?.loudness || liveAudioBands?.loudness}
                                audioTracks={project.audioTracks || []}
                                sidebarMode={sidebarMode}
                                onAutoGrade={applyAutoGradeFromScopes}
                            />
                        </div>
                    )}

                    {cameraOpen && (
                        <div className="pointer-events-auto absolute right-3 top-14 z-30">
                            <Camera25DPanel
                                camera={project.camera}
                                loop={project.loop}
                                timeShown={timeShown}
                                audioTracks={project.audioTracks || []}
                                liveAudioBands={liveAudioBands}
                                bandsTimeline={audioBandsTimelineRef.current}
                                cameraGizmoActive={cameraGizmoMode}
                                onToggleCameraGizmo={() => {
                                    setGizmoEnabled(true);
                                    setCameraGizmoMode((m) => !m);
                                }}
                                onUpdateCamera={updateCamera}
                                onSeek={(targetSec) => {
                                    timeRef.current = Math.max(0, Math.min(project.loop, targetSec));
                                    setTimeShown(timeRef.current);
                                }}
                                onClose={() => {
                                    setCameraOpen(false);
                                    setCameraGizmoMode(false);
                                }}
                            />
                        </div>
                    )}

                    {menu === 'folder' && folder.status === 'ready' && (
                        <div className={`${panelCls} menu-zone absolute left-3 top-16 z-20 w-80 p-3`}>
                            <p className="text-[11px] text-white/60">
                                {tx(
                                    `Les fichiers ajoutés aux calques sont copiés dans « ${folder.name} », et le projet y est enregistré (${PROJECT_FILE}).`,
                                    `Files added to layers are copied into "${folder.name}", along with the saved project (${PROJECT_FILE}).`,
                                )}
                            </p>
                            <p className="mt-2 text-[10.5px] font-bold uppercase tracking-[0.18em] text-(--k-accent)">{tx('Ajouter depuis le dossier', 'Add from folder')}</p>
                            <ul className="mt-1 max-h-56 overflow-y-auto">
                                {folderFiles.map((name) => (
                                    <li key={name}>
                                        <button type="button" className="w-full truncate rounded px-2 py-1 text-left text-[11.5px] hover:bg-white/10" onClick={() => addFromFolder(name)} title={name}>{name}</button>
                                    </li>
                                ))}
                                {folderFiles.length === 0 && <li className="px-2 py-1 text-[11px] text-white/40">{tx('Aucune vidéo ni image dans ce dossier.', 'No video or image files in this folder.')}</li>}
                            </ul>
                            <div className="mt-2 flex gap-2">
                                <button type="button" className={btnCls} onClick={async () => { const f = await readFromFolder(dirRef.current, PROJECT_FILE); if (f) { await openProjectFile(f); relinkFromFolder(dirRef.current); } else setFolderNote(tx('Pas encore de projet enregistré dans ce dossier.', 'No project saved in this folder yet.')); setMenu(null); }}>{tx('Charger le projet du dossier', 'Load folder project')}</button>
                                <button type="button" className={btnCls} onClick={() => { setMenu(null); chooseFolder(); }}>{tx('Changer de dossier', 'Change folder')}</button>
                            </div>
                        </div>
                    )}
                    {menu === 'project' && (
                        <div className={`${panelCls} menu-zone absolute left-3 top-16 z-20 w-96 p-3`}>
                            <p className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-(--k-accent)">{tx('Projet', 'Project')}</p>
                            <label className="mt-2 block text-[10.5px] text-white/55">{tx('Nom', 'Name')}
                                <input
                                    value={nameDraft}
                                    maxLength={120}
                                    placeholder={doc?.id ? '' : dateName()}
                                    onChange={(e) => setNameDraft(e.target.value)}
                                    onBlur={() => renameDoc(nameDraft)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') e.currentTarget.blur();
                                    }}
                                    className="mt-0.5 w-full rounded-md border border-white/15 bg-black/40 px-2 py-1 text-[12px] text-white"
                                />
                            </label>
                            {doc?.id ? (
                                <>
                                    <p className="mt-2 text-[11px] text-white/60">{tx('Dans la bibliothèque : chaque modification y est enregistrée. Son adresse :', 'Saved in Library: every edit is auto-saved. Direct link:')}</p>
                                    <div className="mt-1 flex gap-2">
                                        <input readOnly value={projectLink(doc.id)} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-[11px] text-white/85" />
                                        <button
                                            type="button"
                                            className={btnCls}
                                            onClick={() => navigator.clipboard?.writeText(projectLink(doc.id)).then(() => {
                                                setLinkCopied(true);
                                                setTimeout(() => setLinkCopied(false), 1500);
                                            }).catch(() => {})}
                                        >
                                            {linkCopied ? tx('Copié', 'Copied') : tx('Copier', 'Copy')}
                                        </button>
                                    </div>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                        <button type="button" className={btnCls} onClick={() => saveNow({ thumb: true })}>{tx('Enregistrer maintenant', 'Save now')}</button>
                                        <button type="button" className={btnCls} onClick={() => saveToLibrary(true)}>{tx('Enregistrer une copie', 'Save a copy')}</button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <p className="mt-2 text-[11px] text-white/60">
                                        {tx(
                                            'Pas encore dans la bibliothèque. Enregistré, le projet a sa propre adresse, et chaque modification y est enregistrée. Les vidéos restent sur cet ordinateur.',
                                            'Not in your Library yet. Once saved, this project gets its own entry and every edit is saved automatically while media stays local on disk.',
                                        )}
                                    </p>
                                    <button type="button" onClick={() => saveToLibrary()} disabled={save.state === 'saving'} className="mt-2 rounded-md bg-(--k-accent) px-3 py-1 text-[11px] font-bold text-(--k-surface-2) hover:bg-white disabled:opacity-50">
                                        {tx('Enregistrer dans la bibliothèque', 'Save to Library')}
                                    </button>
                                </>
                            )}
                            {save.state === 'login' && (
                                <p className="mt-2 text-[11px] text-amber-300">
                                    {tx('La bibliothèque demande d’être connecté :', 'Sign in required for Cloud Library:')}{' '}
                                    <button type="button" className="underline font-semibold" onClick={() => { setMenu(null); setSettingsOpen(true); }}>
                                        {tx('se connecter avec son Compte Kaona', 'sign in with Kaona ID')}
                                    </button>{' '}
                                    ({tx('ou', 'or')} <a className="underline" href="/admin" target="_blank" rel="noreferrer">/admin</a>), {tx('puis', 'then')}{' '}
                                    <button type="button" className="underline" onClick={retrySave}>{tx('réessayer', 'retry')}</button>.
                                </p>
                            )}
                            {save.state === 'error' && <p className="mt-2 text-[11px] text-amber-300">{save.error}</p>}
                            <div className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                                <button type="button" className={btnCls} onClick={newProject}>{tx('Nouveau projet', 'New project')}</button>
                                {!IS_FRAME_EMBED && (<a className={btnCls} href="/visuals/projets" onClick={toLibrary}>{tx('Bibliothèque des projets', 'Project Library')}</a>)}
                                <button
                                    type="button"
                                    disabled={archivingBusy}
                                    onClick={savePortableArchive}
                                    className="rounded-md border border-(--k-accent)/60 bg-(--k-accent)/20 px-2.5 py-1 text-[11px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/35 disabled:opacity-50"
                                    title={tx('Empaqueter le projet, ses vidéos, pistes audio et polices dans un seul fichier .kaonacreate portable', 'Bundle project, videos, audio tracks & custom fonts into a single portable .kaonacreate archive')}
                                >
                                    {archivingBusy ? '…' : tx('Archive Portable (.kaonacreate)', 'Portable Archive (.kaonacreate)')}
                                </button>
                                <button type="button" className={btnCls} onClick={saveProjectFile} title={tx('Une copie des réglages seuls, dans un fichier .json', 'Export project settings only as a lightweight .json file')}>{tx('Exporter en .json', 'Export .json')}</button>
                                <button type="button" className={btnCls} onClick={() => projectFileRef.current?.click()}>
                                    {tx('Ouvrir .kaonacreate / .json', 'Open .kaonacreate / .json')}
                                </button>
                            </div>
                            <div className="mt-3 border-t border-white/10 pt-2.5">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-(--k-accent)">
                                        {t('v111.recoveryTitle')}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            saveDraftToStore(projectRef.current, {
                                                name: docRef.current?.name || '',
                                                docId: docRef.current?.id || null,
                                                forceSnapshot: true,
                                                reason: 'manual',
                                            })
                                                .then(() => listDraftRecoverySnapshots())
                                                .then(setRecoverySnapshots)
                                                .catch(() => {});
                                        }}
                                        className="rounded border border-(--k-accent)/35 bg-(--k-accent)/12 px-2 py-0.5 text-[9.5px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/25"
                                    >
                                        ＋ {tx('Capturer maintenant', 'Snapshot now')}
                                    </button>
                                </div>
                                {recoverySnapshots.length === 0 ? (
                                    <p className="mt-1 text-[10px] text-white/40">
                                        {tx('Jusqu’à 5 points de restauration automatiques sans limite de taille (LUTs, courbes, sous-titres).', 'Up to 5 automatic crash-recovery points with no 5 MB quota cap.')}
                                    </p>
                                ) : (
                                    <ul className="mt-1.5 max-h-36 space-y-1 overflow-y-auto pr-0.5">
                                        {recoverySnapshots.map((snap) => (
                                            <li key={snap.id} className="flex items-center justify-between gap-2 rounded border border-white/8 bg-white/[0.03] px-2 py-1 text-[10px]">
                                                <div className="min-w-0 truncate">
                                                    <span className="font-medium text-white/85">
                                                        {new Date(snap.savedAt).toLocaleTimeString(getBcp47Locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                                                    </span>
                                                    <span className="ml-1.5 text-white/45">
                                                        {snap.layersCount} {tx('calque(s)', 'layer(s)')} · {snap.effectsCount} FX · {(((snap.sizeBytes || snap.approxBytes || 0)) / 1024).toFixed(0)} {tx('Ko', 'KB')}
                                                    </span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        const full = await restoreDraftRecoverySnapshot(snap.id);
                                                        if (full?.project) {
                                                            update(() => normalizeProject(full.project), 'restore:snapshot');
                                                            setMenu(null);
                                                            setExportMsg(tx(
                                                                'Point de récupération restauré (Ctrl+Z pour annuler).',
                                                                'Recovery point restored (Ctrl+Z to undo).',
                                                            ));
                                                        }
                                                    }}
                                                    className="shrink-0 rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
                                                >
                                                    {t('v111.restorePoint')}
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>
                    )}
                    {menu === 'versions' && (
                        <div className={`${panelCls} menu-zone absolute left-3 top-16 z-20 flex max-h-[calc(100vh-6rem)] w-[28rem] max-w-[calc(100vw-1.5rem)] flex-col p-3`}>
                            <div className="flex items-center">
                                <p className="mr-auto text-[10.5px] font-bold uppercase tracking-[0.18em] text-(--k-accent)">{tx('Versions précédentes', 'Version History')}</p>
                                <button type="button" className={iconBtn} onClick={() => setMenu(null)} aria-label={t('window.close')}>✕</button>
                            </div>
                            {!doc?.id ? (
                                <p className="mt-2 text-[11px] text-white/60">
                                    {tx(
                                        'La bibliothèque garde l’historique des projets enregistrés (« Projet » → « Enregistrer dans la bibliothèque »). D’ici là, « Annuler » + les 5 Points de récupération auto protègent chaque étape.',
                                        'Version history is kept for saved Library projects ("Project" → "Save to Library"). Meanwhile, Undo + your 5 Auto-Recovery Points protect every edit.',
                                    )}
                                </p>
                            ) : (
                                <>
                                    <p className="mt-1 text-[11px] text-white/55">
                                        {tx(
                                            'L’état du projet avant chaque séance de modifications, et toutes les demi-heures pendant une longue séance (les 60 dernières).',
                                            'Snapshots saved automatically before each editing session and every 30 minutes during long sessions (last 60 versions).',
                                        )}
                                    </p>
                                    {versions.note && <p role="status" className="mt-2 text-[11px] text-emerald-300/90">{versions.note}</p>}
                                    {versions.error === 'login' ? (
                                        <p className="mt-2 text-[11px] text-amber-300">
                                            {tx('Connexion requise :', 'Sign-in required:')} <a className="underline" href="/admin" target="_blank" rel="noreferrer">{tx('se connecter', 'sign in')}</a>.
                                        </p>
                                    ) : versions.error ? (
                                        <p role="alert" className="mt-2 text-[11px] text-amber-300">{versions.error}</p>
                                    ) : null}
                                    {versions.list === null ? (
                                        <p className="mt-2 text-[11px] text-white/45">…</p>
                                    ) : versions.list.length === 0 ? (
                                        <p className="mt-2 text-[11px] text-white/45">{tx('Pas encore de version gardée : la première le sera à la prochaine modification.', 'No snapshot saved yet: the first one will be created on your next edit.')}</p>
                                    ) : (
                                        <ul className="mt-2 min-h-0 flex-1 overflow-y-auto pr-1">
                                            {versions.list.map((v) => (
                                                <li key={v.id} className="flex items-center gap-2 border-t border-white/5 py-1.5 first:border-t-0">
                                                    {v.thumb ? (
                                                        // eslint-disable-next-line @next/next/no-img-element
                                                        <img src={versionThumbUrl(doc.id, v.id)} alt="" className="h-[45px] w-20 shrink-0 rounded bg-black object-cover" loading="lazy" />
                                                    ) : (
                                                        <span className="h-[45px] w-20 shrink-0 rounded bg-white/5" />
                                                    )}
                                                    <div className="min-w-0 flex-1">
                                                        <p className="text-[11.5px] text-white/85">{versionDate(v.savedAt)}</p>
                                                        <p className="text-[10.5px] text-white/45">
                                                            {ago(v.savedAt)} · {v.layers} {tx('calque(s)', 'layer(s)')} · {v.effects} FX
                                                        </p>
                                                    </div>
                                                    <button type="button" className={btnCls} disabled={!!versions.busy || !!exporting} onClick={() => putVersionBack(v)}>
                                                        {versions.busy === v.id ? '…' : tx('Restaurer', 'Restore')}
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </>
                            )}
                        </div>
                    )}
                    {(save.state === 'conflict' || save.state === 'missing' || opening?.error) && (
                        <div role="alert" className={`${panelCls} absolute left-1/2 top-16 z-30 w-[26rem] max-w-[calc(100vw-1.5rem)] -translate-x-1/2 border-amber-300/40 p-3`}>
                            {opening?.error ? (
                                <>
                                    <p className="text-[11.5px] text-amber-200">
                                        {opening.error === 'login'
                                            ? tx('Ce projet est dans la bibliothèque du site : il faut être connecté pour l’ouvrir.', 'This project is in your Cloud Library: sign in to open it.')
                                            : opening.error === 'missing'
                                                ? tx('Ce projet n’existe pas, ou plus : il a peut-être été mis à la corbeille.', 'This project was not found or has been deleted.')
                                                : `${tx('Ouverture impossible', 'Could not open project')}: ${opening.error}`}
                                    </p>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                        {opening.error === 'login' && <a className={btnCls} href="/admin" target="_blank" rel="noreferrer">{tx('Se connecter', 'Sign in')}</a>}
                                        {opening.error !== 'missing' && <button type="button" className={btnCls} onClick={() => openFromLibrary(opening.id)}>{tx('Réessayer', 'Retry')}</button>}
                                        {!IS_FRAME_EMBED && (<a className={btnCls} href="/visuals/projets" onClick={toLibrary}>{t('top.library')}</a>)}
                                        <button type="button" className={btnCls} onClick={() => setOpening(null)}>{t('window.close')}</button>
                                    </div>
                                </>
                            ) : save.state === 'conflict' ? (
                                <>
                                    <p className="text-[11.5px] text-amber-200">
                                        {tx('Ce projet a été enregistré ailleurs (autre onglet, autre appareil) depuis son ouverture ici. Rien n’est écrasé tant que tu n’as pas choisi.', 'This project was updated from another tab or device. Nothing is overwritten until you choose.')}
                                    </p>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                        <button type="button" className={btnCls} onClick={keepMine}>{tx('Garder ma version', 'Keep my version')}</button>
                                        <button type="button" className={btnCls} onClick={takeTheirs} disabled={!conflict}>{tx('Prendre l’autre version', 'Take remote version')}</button>
                                        <button type="button" className={btnCls} onClick={() => saveToLibrary(true)}>{tx('Enregistrer comme copie', 'Save mine as copy')}</button>
                                    </div>
                                    <p className="mt-2 text-[10.5px] text-white/45">{tx('Prendre l’autre version met la tienne de côté, en brouillon, dans la bibliothèque.', 'Taking the remote version keeps yours safely as a draft in the Library.')}</p>
                                </>
                            ) : (
                                <>
                                    <p className="text-[11.5px] text-amber-200">{tx('Ce projet n’est plus dans la bibliothèque. Ce qui est à l’écran n’est pas encore réenregistré.', 'This project is no longer in the Library.')}</p>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                        <button type="button" className={btnCls} onClick={() => saveToLibrary()}>{tx('L’enregistrer à nouveau', 'Save again')}</button>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                    {menu === 'view' && (
                        <div className={`${panelCls} menu-zone absolute left-3 top-16 z-20 w-80 p-1.5`} data-view-panel role="menu">
                            <ViewToggle
                                checked={fitStage}
                                onChange={() => setFitStage((v) => !v)}
                                label={tx('Ajuster la scène à la fenêtre', 'Fit stage to window')}
                                hint={t('top.fitStageTitle')}
                            />
                            <ViewToggle
                                checked={gizmoEnabled}
                                onChange={() => setGizmoEnabled((v) => !v)}
                                label={tx('Poignées de transformation', 'Transform handles')}
                                hint={tx('Glisser sur l’image déplace le calque ou le masque sélectionné ; Alt + molette change l’échelle.', 'Drag on the image to move the selected layer or mask; Alt + wheel scales it.')}
                                data-view-gizmo
                            />
                            <ViewToggle
                                checked={Boolean(project.camera?.enabled) || cameraOpen}
                                onChange={() => setCameraOpen((v) => !v)}
                                label={t('camera.title')}
                            />
                            <p className="px-2.5 pb-1 pt-2 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-white/40">{tx('Repères de cadrage', 'Framing guides')}</p>
                            {SAFE_ZONE_PRESETS.map((sz) => (
                                <ViewToggle
                                    key={sz.id}
                                    radio
                                    checked={safeZoneId === sz.id}
                                    onChange={() => setSafeZoneId(sz.id)}
                                    label={tx(sz.labelFr, sz.labelEn)}
                                />
                            ))}
                            <div className="my-1 border-t border-white/[0.07]" />
                            <ViewToggle action onChange={() => { setMenu(null); toggleFullscreen(); }} label={t('top.fullscreen')} kbd="F" />
                            <ViewToggle action onChange={() => { setMenu(null); setUi(false); }} label={t('top.hide')} kbd="H" />
                        </div>
                    )}
                    {menu === 'live' && (
                        <div className={`${panelCls} menu-zone absolute left-3 top-16 z-20 w-96 p-3`}>
                            <p className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-(--k-accent)">{tx('Diffusion en direct', 'Live WebRTC Broadcast')}</p>
                            {live.status !== 'on' ? (
                                <>
                                    <p className="mt-1 text-[11px] text-white/60">
                                        {tx(
                                            'L’aperçu est envoyé en direct, depuis cet ordinateur, à toute personne qui ouvre le lien.',
                                            'Stream your live studio canvas directly from this computer to anyone with the link.',
                                        )}
                                    </p>
                                    <label className="mt-2 flex items-center gap-2 text-[11px] text-white/60">{tx('Débit par spectateur', 'Bitrate per viewer')}
                                        <select className="rounded-md border border-white/15 bg-(--k-surface) px-1.5 py-1 text-[11px]" value={liveBitrate} onChange={(e) => setLiveBitrate(Number(e.target.value))}>
                                            {[3, 5, 8, 12, 20].map((m) => <option key={m} value={m}>{m} Mb/s</option>)}
                                        </select>
                                    </label>
                                    {live.status === 'error' && (
                                        <p className="mt-2 text-[11px] text-amber-300">
                                            {live.error === 'login'
                                                ? <>{tx('Diffuser demande d’être connecté :', 'Sign in required to broadcast:')} <a className="underline" href="/admin?next=/visuals" target="_blank" rel="noreferrer">{tx('se connecter', 'sign in')}</a>.</>
                                                : live.error}
                                        </p>
                                    )}
                                    <button type="button" onClick={startLive} disabled={live.status === 'starting'} className="mt-3 rounded-md bg-red-400/90 px-3 py-1 text-[11px] font-bold text-(--k-surface-2) hover:bg-red-300 disabled:opacity-50">
                                        {live.status === 'starting' ? '…' : tx('Démarrer le direct', 'Start Live Stream')}
                                    </button>
                                </>
                            ) : (
                                <>
                                    <p className="mt-1 text-[11px] text-white/60">{tx('Lien à partager :', 'Shareable link:')}</p>
                                    <div className="mt-1 flex gap-2">
                                        <input readOnly value={live.link} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-[11px] text-white/85" />
                                        <button type="button" className={btnCls} onClick={() => navigator.clipboard?.writeText(live.link)}>{tx('Copier', 'Copy')}</button>
                                        <a className={btnCls} href={live.link} target="_blank" rel="noreferrer">{t('lib.open')}</a>
                                    </div>
                                    <p className="mt-2 text-[11px] text-white/60">
                                        {live.connected || 0} {tx('spectateur(s)', 'viewer(s)')} · {liveBitrate} Mb/s · {previewSize.w} × {previewSize.h}
                                    </p>
                                    <button type="button" onClick={stopLive} className="mt-3 rounded-md border border-red-400/60 px-3 py-1 text-[11px] text-red-200 hover:bg-red-400/10">{tx('Arrêter le direct', 'Stop Live Stream')}</button>
                                </>
                            )}
                        </div>
                    )}

                    <div className="flex min-h-0 flex-1 justify-between gap-3">
                        {/* Left Sidebar: Layers / Audio Tracks */}
                        {leftCollapsed ? (
                            <div className="flex flex-col items-center gap-2 self-start">
                                <button
                                    type="button"
                                    onClick={() => setLeftCollapsed(false)}
                                    className={`${panelCls} flex flex-col items-center gap-2 px-2 py-3 text-[11px] font-semibold text-white/80 hover:border-(--k-accent)/60 hover:text-white`}
                                    title={`${t('sidebar.expand')} ([)`}
                                >
                                    <span className="text-(--k-accent)">▶</span>
                                    <span className="[writing-mode:vertical-rl] rotate-180 tracking-wider">
                                        {sidebarMode === 'audio' ? t('sidebar.audioTracks') : t('sidebar.layers')} ({sidebarMode === 'audio' ? (project.audioTracks || []).length : project.layers.length})
                                    </span>
                                    {totalMissingCount > 0 && (
                                        <span className="rounded-full bg-amber-400/25 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">{totalMissingCount}</span>
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setSettingsOpen(true)}
                                    className={`${panelCls} relative grid h-9 w-9 place-items-center text-white/70 hover:border-(--k-accent)/60 hover:text-white`}
                                    title={t('top.settings')}
                                    aria-label={t('top.settings')}
                                >
                                    <svg viewBox="0 0 11 11" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1" className="block">
                                        <circle cx="5.5" cy="5.5" r="1.7" />
                                        <circle cx="5.5" cy="5.5" r="3.5" />
                                        <path d="M5.5 0.3v1.7M5.5 9v1.7M0.3 5.5H2M9 5.5h1.7M1.8 1.8l1.2 1.2M8 8l1.2 1.2M1.8 9.2 3 8M8 3l1.2-1.2" />
                                    </svg>
                                    {kaonaSession?.token && (
                                        <span className="pointer-events-none absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.9)]" />
                                    )}
                                </button>
                            </div>
                        ) : (
                        <section aria-label={sidebarMode === 'audio' ? t('sidebar.audioTracks') : t('sidebar.layers')} className={`${panelCls} flex max-h-full min-h-0 w-80 flex-col self-start`}>
                            {/* Unified Kaona Suite Wordmark (top-left of sidebar, matching Kaona Player & Kaona Capture) */}
                            <div className="flex items-center justify-between border-b border-white/10 px-3 py-2.5">
                                <div className="brand">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={publicAsset('kaona-create-icon.png')}
                                        alt="Kaona Frame"
                                        className="brand__dot"
                                    />
                                    <span className="brand__name">
                                        {IS_FRAME_EMBED ? <>Animate</> : <>Kaona <span className="brand__light">Create</span></>}
                                    </span>
                                </div>
                            </div>
                            <SidebarModeSwitch
                                mode={sidebarMode}
                                onChangeMode={setSidebarMode}
                                visualLabel={`${t('sidebar.layers')}`}
                                audioLabel={`${t('sidebar.audioTracks')}`}
                                visualCount={project.layers.length}
                                audioCount={(project.audioTracks || []).length}
                                onCollapse={() => setLeftCollapsed(true)}
                                collapseSide="left"
                            />
                            {sidebarMode === 'audio' ? (
                                <AudioTracksSidebarContent
                                    project={project}
                                    onUpdateProject={update}
                                    selectedAudioTarget={selectedAudioTarget}
                                    onSelectAudioTarget={setSelectedAudioTarget}
                                    onAddAudioFromPicker={(trackId) => addAudioFromPicker(trackId)}
                                    onRelinkAudioClip={relinkSingleAudioClip}
                                    onOpenTimeline={() => setTimelineOpen(true)}
                                    liveAudioBands={liveAudioBands}
                                    audioLinked={audioLinked}
                                    audioBpmMap={audioBpmMap}
                                    onAutoSyncBpm={syncProjectToBpm}
                                    onSyncProjectToBpm={syncProjectToBpm}
                                    onExtractStems={extractStemsFromClip}
                                    stemExtractingClipId={stemExtractingClipId}
                                    onImportLocalAudioPath={(item, trackId) => importLocalAudioPath(item, trackId)}
                                    SliderComponent={Slider}
                                    btnCls={btnCls}
                                    iconBtn={iconBtn}
                                />
                            ) : (
                                <>
                            <header className="border-b border-white/10 px-3 pb-2.5 pt-2" data-layer-add-panel>
                                <div className="mb-2 flex items-baseline gap-1.5">
                                    <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/80">{t('layers.title')}</h2>
                                    <span className="text-[9.5px] text-white/35">{t('layers.frontHint')}</span>
                                </div>
                                <div className="grid grid-cols-5 gap-1">
                                    {[
                                        { id: 'media', icon: 'film', label: t('layers.addMedia'), run: addFromPicker },
                                        {
                                            id: 'generator',
                                            icon: 'sparkles',
                                            label: t('layers.addGenerator'),
                                            title: tx('Synthétiseur visuel GPU sans média (Plasma, Terrain 3D, Nébuleuse, Typo cinétique, Lasers, Caustiques)', 'Media-free GPU visual synthesizer (Plasma, 3D Terrain, Nebula, Kinetic Type, Lasers, Caustics)'),
                                            run: () => {
                                                const l = generatorLayer('plasma');
                                                update((p) => ({ ...p, layers: [...p.layers, l] }));
                                                setSelectedLayer(l.id);
                                            },
                                        },
                                        { id: 'gradient', icon: 'palette', label: t('layers.addGradient'), run: () => update((p) => ({ ...p, layers: [...p.layers, gradientLayer()] })) },
                                        {
                                            id: 'particles',
                                            icon: 'droplet',
                                            label: t('layers.addParticles'),
                                            run: () => {
                                                const l = particlesLayer();
                                                update((p) => ({ ...p, layers: [...p.layers, l] }));
                                                setSelectedLayer(l.id);
                                            },
                                        },
                                        {
                                            id: 'title',
                                            icon: 'tag',
                                            label: t('layers.addTitle'),
                                            run: () => {
                                                const l = solidLayer();
                                                update((p) => ({ ...p, layers: [...p.layers, l] }));
                                                setSelectedLayer(l.id);
                                            },
                                        },
                                        {
                                            id: 'detection',
                                            icon: 'target',
                                            label: tx('Détection', 'Detection'),
                                            title: tx('Repère les zones lumineuses des calques en dessous et les suit avec des cadres de visée et des étiquettes', 'Finds the bright areas of the layers below and tracks them with targeting frames and labels'),
                                            run: addDetectionToProject,
                                        },
                                        { id: 'model3d', icon: 'cube', label: t('layers.addModel3d'), run: addModel3DToProject },
                                        { id: 'lyrics', icon: 'mic', label: t('layers.addLyrics'), run: addLyricsToProject },
                                        { id: 'visualizer', icon: 'wave', label: t('layers.addVisualizer'), run: addVisualizerToProject },
                                        { id: 'live', icon: 'record', label: t('layers.addLive'), run: () => openLivePickerForLayer(null) },
                                    ].map((item) => {
                                        const label = String(item.label || '').replace(/^\+\s*/, '');
                                        return (
                                            <button
                                                key={item.id}
                                                type="button"
                                                data-add-layer={item.id}
                                                onClick={item.run}
                                                title={item.title || label}
                                                aria-label={label}
                                                className="group flex min-w-0 flex-col items-center gap-1 rounded-md border border-white/[0.07] bg-white/[0.025] px-0.5 pb-1 pt-1.5 text-white/65 transition-colors hover:border-white/20 hover:bg-white/[0.06] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent)"
                                            >
                                                <StudioIcon name={item.icon} size={15} className="text-white/55 group-hover:text-(--k-accent)" />
                                                <span className="w-full truncate text-center text-[9.5px] leading-tight">{label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                                <div className="mt-1.5 flex gap-1">
                                    <button
                                        type="button"
                                        className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-white/[0.07] px-2 py-1 text-[10.5px] text-white/65 hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
                                        onClick={() => setAutoCutOpen(true)}
                                        title={t('autoCut.title')}
                                        data-tool="auto-cut"
                                    >
                                        <StudioIcon name="scissors" size={13} />
                                        {t('autoCut.btn')}
                                    </button>
                                    <button
                                        type="button"
                                        className="flex flex-1 items-center justify-center gap-1.5 rounded-md border border-white/[0.07] px-2 py-1 text-[10.5px] text-white/65 hover:border-white/20 hover:bg-white/[0.05] hover:text-white"
                                        onClick={() => setAutoCaptionsOpen(true)}
                                        title={tx('Générer des sous-titres automatiques mot-par-mot (IA Whisper / Kaona Flow) ou aligner tes paroles sur le chant', 'Generate word-by-word AI Auto-Captions (Whisper / Kaona Flow) or lock lyrics onto vocals')}
                                        data-tool="auto-captions"
                                    >
                                        <StudioIcon name="captions" size={13} />
                                        {tx('Sous-titres auto', 'Auto-captions')}
                                    </button>
                                </div>
                            </header>
                            {handlesWaiting.length > 0 && (
                                <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-1.5 text-[10.5px] text-amber-200">
                                    <span>
                                        {handlesWaiting.length} {tx('fichier(s) à rouvrir', 'file(s) waiting for permission')}
                                    </span>
                                    <button type="button" className={btnCls} onClick={() => relinkFromHandles(true)}>
                                        {t('layers.allowAccess')}
                                    </button>
                                </div>
                            )}
                            {totalMissingCount > 0 && (
                                <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-amber-400/20 bg-amber-500/[0.07] px-3 py-1.5 text-[10.5px] text-amber-200">
                                    <span className="font-medium">
                                        {totalMissingCount} {t('layers.missingMedia')}
                                    </span>
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            disabled={Boolean(smartLocating)}
                                            onClick={() => runSmartLocate({ chooseFolder: false })}
                                            className="rounded-md border border-(--k-accent)/60 bg-(--k-accent)/20 px-2 py-0.5 text-[10.5px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/35 disabled:opacity-50"
                                        >
                                            {smartLocating ? t('window.smartLocateScanning') : `✦ ${t('layers.smartLocate')}`}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={Boolean(smartLocating)}
                                            onClick={() => runSmartLocate({ chooseFolder: true })}
                                            className={btnCls}
                                        >
                                            {t('layers.chooseFolder')}
                                        </button>
                                    </div>
                                </div>
                            )}
                            <ul ref={layerListRef} className="min-h-0 overflow-y-auto p-1.5">
                                {layersTopFirst.map((layer, i) => {
                                    const info = mediaInfo[layer.id];
                                    const isMissing = !isProceduralLayer(layer) && !linked[layer.id];
                                    // A player cannot go past ×16 (follow): a long clip squeezed
                                    // into the loop (Caler sur la boucle) can need ×100.
                                    const realSpeed = layer.kind === 'video' && info ? layerEffectiveSpeed(layer, info.duration, project.loop) : 1;
                                    const tooFast = realSpeed > 16;
                                    const state = health[layer.id];
                                    const notFollowed = layer.visible && !isMissing && (tooFast || !!state?.issue);
                                    const whyNot = tooFast
                                        ? `Vitesse réelle ×${Math.round(realSpeed)} : l’aperçu ne lit pas une vidéo au-delà de ×16, il en montre des images figées ou rien. L’export, lui, la rendra à ×${Math.round(realSpeed)}. Une section plus courte, ou « Caler sur la boucle » décoché, la ramène à une vitesse que l’aperçu peut suivre.`
                                        : state?.issue === 'error' && state.code === 4
                                            // MEDIA_ERR_SRC_NOT_SUPPORTED: the export's decoder is Chrome's too.
                                            ? `Chrome ne sait pas lire ce format vidéo (un .mov ProRes, par exemple) : ni l’aperçu ni l’export ne peuvent s’en servir, l’export s’arrêterait sur ce calque. Convertie en H.264 ou H.265 (HandBrake, Resolve…), la vidéo le pourra.`
                                            : state?.issue === 'error'
                                                ? `Chrome n’arrive pas à lire cette vidéo (${state.err}) : elle n’apparaît pas dans l’aperçu. L’export, qui la décode lui-même, la montrera.`
                                                : state?.issue === 'nopicture'
                                                    ? 'Chrome ne donne aucune image de cette vidéo à l’aperçu : elle n’y apparaît pas. L’export, qui la décode lui-même, la montrera. Recharger la page, ou masquer puis réafficher le calque, relance son lecteur.'
                                                    : `L’aperçu n’arrive pas à suivre cette vidéo${info?.w ? ` (${info.w} × ${info.h})` : ''}, trop lourde ou trop rapide à décoder avec les autres : il en montre des images figées, ou rien. « Aperçu léger » allège le dessin, pas la lecture : Chrome décode toujours les vidéos à leur taille. L’export, lui, la rendra telle qu’elle est réglée.`;
                                    const open = selectedLayer === layer.id;
                                    const hasTlEdits = hasLayerTimelineEdits(layer, project.loop);
                                    const layerKfCount = countEntityKeyframes(layer);
                                    const layerAudioMods = getEntityAudioMods(layer).filter((m) => m.band && m.band !== 'off');
                                    const automatableFields = new Set(['opacity', 'scale', 'rotation', 'x', 'y']);
                                    const L = (field, label, min, max, step, format) => {
                                        const curVal = layer[field] ?? LAYER_DEFAULTS[field];
                                        const isAuto = automatableFields.has(field);
                                        return (
                                            <Slider
                                                label={label}
                                                value={curVal}
                                                min={min}
                                                max={max}
                                                step={step}
                                                defaultValue={LAYER_DEFAULTS[field]}
                                                format={format}
                                                rightAddon={isAuto ? (
                                                    <KeyframeControls
                                                        entity={layer}
                                                        paramKey={field}
                                                        currentValue={curVal}
                                                        timeShown={timeShown}
                                                        onSeek={seekTo}
                                                        onUpdateEntity={(updater) => update((p) => ({
                                                            ...p,
                                                            layers: p.layers.map((l) => (l.id === layer.id ? updater(l) : l)),
                                                        }), `layer:${layer.id}:kf:${field}`)}
                                                        onOpenCurveEditor={() => {
                                                            setTimelineOpen(true);
                                                            setOpenCurveTarget({ kind: 'layer', ownerId: layer.id, paramKey: field });
                                                        }}
                                                    />
                                                ) : null}
                                                onChange={(v) => setLayer(layer.id, { [field]: v }, `layer:${layer.id}:${field}`)}
                                            />
                                        );
                                    };
                                    return (
                                        <li
                                            key={layer.id}
                                            data-kaona-key={layer.id}
                                            {...rowDrop(i, layer)}
                                            className={`relative mb-1 rounded-lg border ${dropOn === layer.id ? 'border-(--k-accent)' : open ? 'border-white/20 bg-white/[0.04]' : 'border-transparent'} ${anyLayerSolo && !layer.solo ? 'opacity-55' : ''}`}
                                        >
                                            <DropBar over={layerReorder.over} index={i} />
                                            {dropOn === layer.id && (
                                                <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-(--k-surface)/85 text-[11px] text-(--k-accent)">
                                                    Déposer pour remplacer son fichier
                                                </span>
                                            )}
                                            <div className="flex items-center gap-1 px-1.5 py-1">
                                                <span {...layerReorder.handle(i)} className="cursor-grab px-0.5 text-white/35 hover:text-white active:cursor-grabbing" title="Glisser pour réordonner">⋮⋮</span>
                                                <Chevron open={open} onClick={() => setSelectedLayer(open ? null : layer.id)} label={layer.name} />
                                                <button type="button" className={iconBtn} style={{ color: layer.color }} onClick={() => setLayer(layer.id, { visible: !layer.visible })} aria-pressed={layer.visible} title={layer.visible ? 'Masquer' : 'Afficher'}>
                                                    {layer.visible ? '●' : '○'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setLayer(layer.id, { solo: !layer.solo })}
                                                    aria-pressed={Boolean(layer.solo)}
                                                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded text-[9px] font-bold transition-colors ${
                                                        layer.solo
                                                            ? 'border border-amber-400/50 bg-amber-400/25 text-amber-200 shadow-[0_0_6px_rgba(251,191,36,0.3)]'
                                                            : 'text-white/30 hover:bg-white/10 hover:text-white'
                                                    }`}
                                                    title={tx('Solo visuel : isoler ce calque sur le canevas et à l’export', 'Visual Solo: isolate this layer on stage & export')}
                                                >
                                                    S
                                                </button>
                                                <LayerThumb layer={layer} source={linked[layer.id] ? sourcesRef.current.get(layer.id) : null} onClick={() => setSelectedLayer(open ? null : layer.id)} />
                                                <button type="button" className="min-w-0 flex-1 truncate text-left text-[12px] hover:text-white" onClick={() => setSelectedLayer(open ? null : layer.id)} title={layer.name}>
                                                    {layer.name}
                                                    {layerKfCount > 0 && <span className="ml-1 text-[9.5px] text-amber-300" title={`${layerKfCount} Keyframe(s) d'automation`}>◆</span>}
                                                    {layerAudioMods.length > 0 && <span className="ml-1 text-[9.5px] text-emerald-300" title="Modulation audio activée"><StudioIcon glyph="♫" /></span>}
                                                </button>
                                                {hasTlEdits && (
                                                    <span
                                                        className="rounded bg-(--k-accent)/20 px-1 py-0.5 text-[8.5px] font-semibold text-(--k-accent-soft)"
                                                        title="Plage temporelle ou fondus définis sur la Timeline"
                                                    >
                                                        <StudioIcon glyph="⏱" />
                                                    </span>
                                                )}
                                                {notFollowed && (
                                                    <span
                                                        className="shrink-0 cursor-help text-[11px] text-amber-300"
                                                        title={whyNot}
                                                        aria-label="L’aperçu ne suit pas ce calque"
                                                    >
                                                        <StudioIcon glyph="⚠" />
                                                    </span>
                                                )}
                                                <button type="button" className={iconBtn} disabled={i === 0} onClick={() => update((p) => { const n = p.layers.length; return { ...p, layers: moveItem(p.layers, n - 1 - i, n - i) }; })} title="Monter">↑</button>
                                                <button type="button" className={iconBtn} disabled={i === layersTopFirst.length - 1} onClick={() => update((p) => { const n = p.layers.length; return { ...p, layers: moveItem(p.layers, n - 1 - i, n - 2 - i) }; })} title="Descendre">↓</button>
                                                <button type="button" className={iconBtn} onClick={() => duplicateLayer(layer.id)} title="Dupliquer">⧉</button>
                                                <button type="button" className={`${iconBtn} hover:text-red-300`} onClick={() => removeLayer(layer.id)} title="Supprimer (Ctrl+Z pour annuler)">✕</button>
                                            </div>
                                            {isMissing && (
                                                <div className="flex items-center justify-between gap-1.5 px-2 pb-1.5 text-[10.5px] text-amber-300">
                                                    <span className="truncate">{handlesWaiting.includes(layer.id) ? 'Fichier à rouvrir' : 'Fichier à recharger'}</span>
                                                    <div className="flex shrink-0 items-center gap-1">
                                                        {handlesWaiting.includes(layer.id) ? (
                                                            <button type="button" className={btnCls} onClick={() => relinkFromHandles(true)}>Autoriser</button>
                                                        ) : (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    disabled={Boolean(smartLocating)}
                                                                    className="rounded-md border border-(--k-accent)/55 bg-(--k-accent)/20 px-2 py-0.5 text-[10.5px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/35 disabled:opacity-50"
                                                                    onClick={() => runSmartLocate({ targetLayerId: layer.id, chooseFolder: false })}
                                                                    title="Smart Locate : scanner vos dossiers et sous-dossiers pour retrouver automatiquement ce fichier"
                                                                >
                                                                    {smartLocating === layer.id || smartLocating === 'all' ? 'Scan…' : '✦ Smart Locate'}
                                                                </button>
                                                                <button type="button" className={btnCls} onClick={() => pickFileFor(layer.id)}>Choisir…</button>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                            {fileNote?.id === layer.id && <p role="status" className="px-2 pb-1.5 text-[10.5px] text-(--k-accent)/90">{fileNote.text}</p>}
                                            {open && (
                                                <div className="border-t border-white/10 px-2.5 pb-2 pt-1.5">
                                                    {!isProceduralLayer(layer) && (
                                                        <div className="flex items-center justify-between gap-2 py-0.5 text-[10.5px] text-white/55">
                                                            <span className="min-w-0 truncate" title={layer.file || layer.name}>
                                                                Fichier <span className="text-white/80">{layer.file || layer.name}</span>
                                                            </span>
                                                            <div className="flex shrink-0 items-center gap-1">
                                                                {isMissing && (
                                                                    <button
                                                                        type="button"
                                                                        disabled={Boolean(smartLocating)}
                                                                        className="rounded-md border border-(--k-accent)/55 bg-(--k-accent)/20 px-2 py-0.5 text-[10.5px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/35 disabled:opacity-50"
                                                                        onClick={() => runSmartLocate({ targetLayerId: layer.id, chooseFolder: true })}
                                                                        title="Choisir un dossier parent à scanner récursivement"
                                                                    >
                                                                        ✦ Smart Locate
                                                                    </button>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    className={btnCls}
                                                                    onClick={() => pickFileFor(layer.id)}
                                                                    title="Une autre vidéo ou image à sa place, avec les mêmes réglages et effets (ou glisse le fichier sur le calque)"
                                                                >
                                                                    Remplacer…
                                                                </button>
                                                            </div>
                                                        </div>
                                                    )}
                                                    {layer.kind === 'video' && state && (
                                                        <p className={`pb-0.5 text-[10px] ${state.issue ? 'text-amber-300/80' : 'text-white/35'}`} title="Le lecteur de Chrome pour ce calque, relevé toutes les 2 s">
                                                            Aperçu : {state.rs >= 2 ? 'image reçue' : 'aucune image'} · lecteur à {state.t.toFixed(1)} s
                                                            {state.seeking ? ' · en recherche' : ''}{state.paused ? ' · à l’arrêt' : ''}{state.err ? ` · erreur ${state.err}` : ''} · état {state.rs}/4
                                                        </p>
                                                    )}
                                                    <div className="flex items-center justify-between gap-2 py-0.5 text-[10.5px] text-white/55">
                                                        <span title="La couleur de ses pastilles dans la liste des effets et sur la Timeline">Couleur</span>
                                                        <span className="flex flex-wrap justify-end gap-1">
                                                            {LAYER_COLORS.map((c) => (
                                                                <button
                                                                    key={c.hex}
                                                                    type="button"
                                                                    onClick={() => setLayer(layer.id, { color: c.hex })}
                                                                    aria-label={`Couleur ${c.name}`}
                                                                    aria-pressed={layer.color === c.hex}
                                                                    title={c.name}
                                                                    className={`h-3.5 w-3.5 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent) ${layer.color === c.hex ? 'ring-2 ring-white/80 ring-offset-1 ring-offset-(--k-surface)' : 'opacity-70 hover:opacity-100'}`}
                                                                    style={{ background: c.hex }}
                                                                />
                                                            ))}
                                                        </span>
                                                    </div>
                                                    {L('opacity', 'Opacité', 0, 1, 0.01)}
                                                    <Choice
                                                        label="Fusion"
                                                        value={layer.blend}
                                                        options={BLEND_MODES.map((m) => ({ value: m, label: BLEND_LABELS[m] }))}
                                                        onChange={(v) => setLayer(layer.id, { blend: v })}
                                                    />
                                                    {L('scale', 'Échelle', 0.1, 4, 0.01)}
                                                    {L('rotation', 'Rotation (°)', -180, 180, 1)}
                                                    {L('x', 'Position X', -1, 1, 0.005)}
                                                    {L('y', 'Position Y', -1, 1, 0.005)}
                                                    {!isProceduralLayer(layer) && (
                                                        <div className="grid grid-cols-2 gap-2">
                                                            <Choice label="Cadrage" value={layer.fit} options={[{ value: 'cover', label: 'Remplir' }, { value: 'contain', label: 'Contenir' }]} onChange={(v) => setLayer(layer.id, { fit: v })} />
                                                            <Choice label="Bords" value={layer.edge} options={[{ value: 'mirror', label: 'Miroir' }, { value: 'transparent', label: 'Transparents' }]} onChange={(v) => setLayer(layer.id, { edge: v })} />
                                                        </div>
                                                    )}
                                                    {layer.kind === 'solid' && (
                                                        <div className="mt-1 rounded-md border border-white/10 bg-black/25 p-2">
                                                            <p className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-(--k-accent)">Titre Typographique & Solide</p>
                                                            <label className="block py-0.5 text-[10.5px] text-white/55">
                                                                Texte principal
                                                                <input
                                                                    type="text"
                                                                    value={layer.text ?? ''}
                                                                    placeholder="Titre (vide = couleur unie)"
                                                                    onChange={(e) => {
                                                                        const text = e.target.value;
                                                                        setLayer(layer.id, { text, name: text.trim() ? `Titre : ${text.trim().slice(0, 18)}` : 'Solide' }, `layer:${layer.id}:text`);
                                                                    }}
                                                                    className="mt-0.5 w-full rounded border border-white/15 bg-black/50 px-1.5 py-1 text-[11px] text-white outline-none focus:border-(--k-accent)"
                                                                />
                                                            </label>
                                                            <label className="block py-0.5 text-[10.5px] text-white/55">
                                                                Sous-titre
                                                                <input
                                                                    type="text"
                                                                    value={layer.subtext ?? ''}
                                                                    placeholder="Sous-titre optionnel"
                                                                    onChange={(e) => setLayer(layer.id, { subtext: e.target.value }, `layer:${layer.id}:subtext`)}
                                                                    className="mt-0.5 w-full rounded border border-white/15 bg-black/50 px-1.5 py-1 text-[11px] text-white outline-none focus:border-(--k-accent)"
                                                                />
                                                            </label>
                                                            <FontPickerControl
                                                                label={tx('Police (.TTF / .OTF / Polices PC)', 'Font (.TTF / .OTF / System Fonts)')}
                                                                value={layer.fontFamily || FONT_OPTIONS[0].value}
                                                                onChange={(v) => setLayer(layer.id, { fontFamily: v })}
                                                            />
                                                            <div className="grid grid-cols-2 gap-2">
                                                                <Choice
                                                                    label="Alignement"
                                                                    value={layer.textAlign || 'center'}
                                                                    options={[
                                                                        { value: 'center', label: 'Centré' },
                                                                        { value: 'left', label: 'Gauche' },
                                                                        { value: 'right', label: 'Droite' },
                                                                    ]}
                                                                    onChange={(v) => setLayer(layer.id, { textAlign: v })}
                                                                />
                                                                <Choice
                                                                    label="Graisse"
                                                                    value={String(layer.fontWeight || 700)}
                                                                    options={[
                                                                        { value: '400', label: 'Regular (400)' },
                                                                        { value: '600', label: 'Semi-Bold (600)' },
                                                                        { value: '700', label: 'Bold (700)' },
                                                                        { value: '900', label: 'Black (900)' },
                                                                    ]}
                                                                    onChange={(v) => setLayer(layer.id, { fontWeight: Number(v) })}
                                                                />
                                                            </div>
                                                            <Slider
                                                                label="Taille du texte"
                                                                value={layer.fontSize ?? 0.08}
                                                                min={0.02}
                                                                max={0.28}
                                                                step={0.005}
                                                                defaultValue={0.08}
                                                                format={(v) => `${Math.round(v * 1000)} pt`}
                                                                onChange={(v) => setLayer(layer.id, { fontSize: v }, `layer:${layer.id}:fontSize`)}
                                                            />
                                                            <Slider
                                                                label="Espacement lettres"
                                                                value={layer.letterSpacing ?? 0.08}
                                                                min={-0.05}
                                                                max={0.5}
                                                                step={0.01}
                                                                defaultValue={0.08}
                                                                format={(v) => `${Math.round(v * 100)} %`}
                                                                onChange={(v) => setLayer(layer.id, { letterSpacing: v }, `layer:${layer.id}:letterSpacing`)}
                                                            />
                                                            <Slider
                                                                label="Ombre portée"
                                                                value={layer.textShadow ?? 0.6}
                                                                min={0}
                                                                max={1}
                                                                step={0.05}
                                                                defaultValue={0.6}
                                                                format={(v) => `${Math.round(v * 100)} %`}
                                                                onChange={(v) => setLayer(layer.id, { textShadow: v }, `layer:${layer.id}:textShadow`)}
                                                            />
                                                            <ColorField label="Couleur du texte" value={layer.textColor || '#ffffff'} onChange={(v) => setLayer(layer.id, { textColor: v })} />
                                                            <ColorField label="Couleur du fond solide" value={layer.colorHex || '#1a102b'} onChange={(v) => setLayer(layer.id, { colorHex: v })} />
                                                            <Slider
                                                                label="Opacité du fond solide"
                                                                value={layer.bgOpacity ?? (layer.text ? 0.35 : 1)}
                                                                min={0}
                                                                max={1}
                                                                step={0.01}
                                                                defaultValue={0.35}
                                                                format={(v) => `${Math.round(v * 100)} %`}
                                                                onChange={(v) => setLayer(layer.id, { bgOpacity: v }, `layer:${layer.id}:bgOpacity`)}
                                                            />
                                                            <ProTitleStyleControls
                                                                layer={layer}
                                                                onPatchLayer={(patch) => setLayer(layer.id, patch, `layer:${layer.id}:proTitle`)}
                                                            />
                                                        </div>
                                                    )}
                                                    {layer.kind === 'video' && (
                                                        <VideoNativeAudioStrip
                                                            layer={layer}
                                                            hasAudioProbe={videoAudioProbes[layer.id]}
                                                            extracting={extractingVideoAudioId === layer.id}
                                                            onToggleAudio={(nextOn) => toggleVideoNativeAudio(layer.id, nextOn)}
                                                            onChangeGainDb={(gainDb) => setLayer(layer.id, { videoAudioGainDb: gainDb }, `layer:${layer.id}:vGain`)}
                                                            onExtractToTimeline={() => extractVideoAudioToTimeline(layer.id)}
                                                        />
                                                    )}
                                                    {layer.kind === 'video' && info && (() => {
                                                        const sec = layerSection(layer, info.duration);
                                                        return (
                                                            <>
                                                                <RangeSlider
                                                                    label="Section"
                                                                    min={0}
                                                                    max={info.duration}
                                                                    step={0.01}
                                                                    value={[sec.inP, sec.outP]}
                                                                    format={(a, b) => `${fmtSec(a)} → ${fmtSec(b)} · ${fmtSec(b - a)}`}
                                                                    onChange={([a, b]) => setLayer(layer.id, { in: a, out: b }, `layer:${layer.id}:section`)}
                                                                    onScrub={(time) => {
                                                                        scrubRef.current = time === null ? null : { id: layer.id, time };
                                                                    }}
                                                                />
                                                                <Choice label="Lecture de la section" value={layer.mode || 'loop'} options={PLAY_MODES} onChange={(v) => setLayer(layer.id, { mode: v })} />
                                                                {(layer.mode || 'loop') !== 'bounce' && (
                                                                    <div className="py-1">
                                                                        <button
                                                                            type="button"
                                                                            className={btnCls}
                                                                            disabled={!linked[layer.id] || !!loopSearch}
                                                                            onClick={() => findBestLoop(layer.id)}
                                                                            title="Place la fin de la section là où l’image revient au plus près de son début"
                                                                        >
                                                                            {loopSearch?.id === layer.id ? `Analyse de la vidéo… ${Math.round(loopSearch.progress * 100)} %` : 'Trouver le meilleur raccord'}
                                                                        </button>
                                                                        {loopNote?.id === layer.id && <p className="mt-1 text-[10px] text-white/50">{loopNote.text}</p>}
                                                                    </div>
                                                                )}
                                                                <SeamlessLoopForgerPanel
                                                                    layer={layer}
                                                                    videoFile={filesRef.current.get(layer.id)}
                                                                    videoDuration={info.duration}
                                                                    projectLoop={project.loop}
                                                                    outputFormat={project.output.format}
                                                                    SliderComponent={Slider}
                                                                    ChoiceComponent={Choice}
                                                                    onPatchLayer={(patch) => setLayer(layer.id, patch, `layer:${layer.id}:loopForge`)}
                                                                    onApplyForgedProject={(fn) => update(fn, `layer:${layer.id}:forged`)}
                                                                    onSetSpotifyCanvasFormat={() => setOutput({ format: 'vert1080' })}
                                                                />
                                                                {layer.mode === 'crossfade' && (
                                                                    <Slider
                                                                        label="Durée du fondu (s)"
                                                                        value={layerFade(layer, sec.length)}
                                                                        min={0.05}
                                                                        max={Math.max(0.06, sec.length / 2)}
                                                                        step={0.01}
                                                                        defaultValue={1}
                                                                        onChange={(v) => setLayer(layer.id, { fade: v }, `layer:${layer.id}:fade`)}
                                                                    />
                                                                )}
                                                                {L('speed', 'Vitesse', 0.1, 4, 0.01)}
                                                                {L('offset', 'Décalage dans la section (s)', 0, Math.max(0.05, sec.length), 0.01)}
                                                                <label className="flex items-center gap-2 py-0.5 text-[10.5px] text-white/70">
                                                                    <input type="checkbox" className="accent-(--k-accent)" checked={!!layer.fitLoop} onChange={(e) => setLayer(layer.id, { fitLoop: e.target.checked })} />
                                                                    Caler sur la boucle
                                                                </label>
                                                                <p className="text-[10px] text-white/40">
                                                                    {info.w} × {info.h} · {fmtSec(info.duration)} · vitesse réelle <span className={tooFast ? 'text-amber-300' : ''}>{realSpeed.toFixed(3)}×</span>
                                                                </p>
                                                                {notFollowed && <p className="mt-0.5 text-[10px] leading-snug text-amber-300/90">{whyNot}</p>}
                                                            </>
                                                        );
                                                    })()}
                                                    {!isProceduralLayer(layer) && (
                                                        <>
                                                            <label className="mt-1 flex items-center gap-2 py-0.5 text-[10.5px] text-white/70">
                                                                <input type="checkbox" className="accent-(--k-accent)" checked={!!layer.key} onChange={(e) => setLayer(layer.id, { key: e.target.checked })} />
                                                                Clé de luminance (le noir devient transparent)
                                                            </label>
                                                            {layer.key && (
                                                                <>
                                                                    {L('keyLow', 'Seuil', 0, 1, 0.01)}
                                                                    {L('keySoft', 'Douceur', 0, 0.5, 0.005)}
                                                                    <label className="flex items-center gap-2 py-0.5 text-[10.5px] text-white/70">
                                                                        <input type="checkbox" className="accent-(--k-accent)" checked={!!layer.keyInvert} onChange={(e) => setLayer(layer.id, { keyInvert: e.target.checked })} />
                                                                        Inverser (le blanc devient transparent)
                                                                    </label>
                                                                </>
                                                            )}
                                                        </>
                                                    )}
                                                    {layer.kind === 'gradient' && (
                                                        <>
                                                            <GradientPalettePresetsStrip
                                                                colors={layer.colors || []}
                                                                onApplyColors={(colors) => setLayer(layer.id, { colors }, `layer:${layer.id}:pal`)}
                                                            />
                                                            {(layer.colors || []).map((c, ci) => (
                                                                <ColorField key={ci} label={`Couleur ${ci + 1}`} value={c} onChange={(v) => setLayer(layer.id, { colors: layer.colors.map((x, xi) => (xi === ci ? v : x)) }, `layer:${layer.id}:color${ci}`)} />
                                                            ))}
                                                            {L('period', 'Période (s)', 1, 120, 0.5, (v) => `${v} → ${effectivePeriod(v, project.loop).toFixed(2)}`)}
                                                        </>
                                                    )}
                                                    {layer.kind === 'particles' && (
                                                        <div className="mt-1 rounded-md border border-(--k-accent)/25 bg-(--k-surface)/60 p-2">
                                                            <p className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-(--k-accent-soft)">✦ Générateur GPU · Fluid & Dust</p>
                                                            <Choice
                                                                label="Type de particules / fluide"
                                                                value={layer.particleMode ?? 0}
                                                                options={PARTICLE_LAYER_MODES}
                                                                onChange={(v) => setLayer(layer.id, { particleMode: Number(v) })}
                                                            />
                                                            <Slider
                                                                label="Densité / Quantité"
                                                                value={layer.particleDensity ?? 1}
                                                                min={0.1}
                                                                max={2.5}
                                                                step={0.05}
                                                                defaultValue={1}
                                                                onChange={(v) => setLayer(layer.id, { particleDensity: v }, `layer:${layer.id}:pDens`)}
                                                            />
                                                            <Slider
                                                                label="Taille / Bokeh"
                                                                value={layer.particleSize ?? 1}
                                                                min={0.2}
                                                                max={3}
                                                                step={0.05}
                                                                defaultValue={1}
                                                                onChange={(v) => setLayer(layer.id, { particleSize: v }, `layer:${layer.id}:pSize`)}
                                                            />
                                                            <Slider
                                                                label="Turbulence / Vorticité (Curl)"
                                                                value={layer.particleTurbulence ?? 0.85}
                                                                min={0}
                                                                max={2.5}
                                                                step={0.05}
                                                                defaultValue={0.85}
                                                                onChange={(v) => setLayer(layer.id, { particleTurbulence: v }, `layer:${layer.id}:pTurb`)}
                                                            />
                                                            <Slider
                                                                label="Impulsion Audio directe (Sub+Bass)"
                                                                value={layer.particleAudio ?? 0.5}
                                                                min={0}
                                                                max={2}
                                                                step={0.05}
                                                                defaultValue={0.5}
                                                                onChange={(v) => setLayer(layer.id, { particleAudio: v }, `layer:${layer.id}:pAudio`)}
                                                            />
                                                            {(layer.colors || ['#f5d0fe', '#38bdf8']).slice(0, 2).map((c, ci) => (
                                                                <ColorField
                                                                    key={ci}
                                                                    label={ci === 0 ? 'Couleur primaire' : 'Couleur secondaire'}
                                                                    value={c}
                                                                    onChange={(v) => {
                                                                        const baseColors = layer.colors || ['#f5d0fe', '#38bdf8', '#a855f7'];
                                                                        setLayer(layer.id, { colors: baseColors.map((x, xi) => (xi === ci ? v : x)) }, `layer:${layer.id}:pCol${ci}`);
                                                                    }}
                                                                />
                                                            ))}
                                                            {L('period', 'Période du flux (s)', 1, 120, 0.5, (v) => `${v} → ${effectivePeriod(v, project.loop).toFixed(2)}`)}
                                                        </div>
                                                    )}
                                                    {layer.kind === 'generator' && (
                                                        <div className="mt-1 rounded-md border border-fuchsia-400/30 bg-(--k-surface-2)/70 p-2">
                                                            <p className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-fuchsia-200">
                                                                <StudioIcon glyph="🎛" className="mr-1" />{tx('Synthétiseur Visuel GPU (Sans Média)', 'Media-Free GPU Visual Synthesizer')}
                                                            </p>
                                                            <Choice
                                                                label={tx('Moteur procédural', 'Procedural Engine')}
                                                                value={layer.generatorMode || 'plasma'}
                                                                options={GENERATOR_MODES.map((m) => ({ value: m.id, label: trLabel(m.label) }))}
                                                                onChange={(v) => {
                                                                    const modeObj = GENERATOR_MODES.find((m) => m.id === v);
                                                                    const shortTitle = modeObj ? trLabel(modeObj.label).split(' (')[0] : layer.name;
                                                                    setLayer(layer.id, { generatorMode: v, name: shortTitle });
                                                                }}
                                                            />
                                                            <Slider
                                                                label={tx('Complexité / Détail', 'Complexity / Detail')}
                                                                value={layer.generatorComplexity ?? 1}
                                                                min={0.15}
                                                                max={2.5}
                                                                step={0.05}
                                                                defaultValue={1}
                                                                onChange={(v) => setLayer(layer.id, { generatorComplexity: v }, `layer:${layer.id}:genComp`)}
                                                            />
                                                            <Slider
                                                                label={tx('Vitesse d’animation', 'Animation Speed')}
                                                                value={layer.generatorSpeed ?? 1}
                                                                min={0.1}
                                                                max={3}
                                                                step={0.05}
                                                                defaultValue={1}
                                                                onChange={(v) => setLayer(layer.id, { generatorSpeed: v }, `layer:${layer.id}:genSpd`)}
                                                            />
                                                            <Slider
                                                                label={tx('Réactivité Audio directe (Kick/Bass/Highs)', 'Direct Audio Reactivity (Kick/Bass/Highs)')}
                                                                value={layer.generatorAudio ?? 0.85}
                                                                min={0}
                                                                max={2}
                                                                step={0.05}
                                                                defaultValue={0.85}
                                                                onChange={(v) => setLayer(layer.id, { generatorAudio: v }, `layer:${layer.id}:genAud`)}
                                                            />
                                                            {layer.generatorMode === 'kineticType' && (
                                                                <div className="my-1.5 rounded border border-white/10 bg-black/35 p-1.5">
                                                                    <label className="block py-0.5 text-[10.5px] text-white/60">
                                                                        {tx('Texte cinétique', 'Kinetic Headline')}
                                                                        <input
                                                                            type="text"
                                                                            value={layer.text ?? ''}
                                                                            onChange={(e) => setLayer(layer.id, { text: e.target.value }, `layer:${layer.id}:genTxt`)}
                                                                            className="mt-0.5 w-full rounded border border-white/15 bg-black/50 px-1.5 py-1 text-[11px] text-white outline-none focus:border-fuchsia-300"
                                                                        />
                                                                    </label>
                                                                    <label className="block py-0.5 text-[10.5px] text-white/60">
                                                                        {tx('Sous-titre', 'Subtitle')}
                                                                        <input
                                                                            type="text"
                                                                            value={layer.subtext ?? ''}
                                                                            onChange={(e) => setLayer(layer.id, { subtext: e.target.value }, `layer:${layer.id}:genSub`)}
                                                                            className="mt-0.5 w-full rounded border border-white/15 bg-black/50 px-1.5 py-1 text-[11px] text-white outline-none focus:border-fuchsia-300"
                                                                        />
                                                                    </label>
                                                                    <Slider
                                                                        label={tx('Taille typographique', 'Font Size')}
                                                                        value={layer.fontSize ?? 0.14}
                                                                        min={0.04}
                                                                        max={0.28}
                                                                        step={0.005}
                                                                        defaultValue={0.14}
                                                                        format={(v) => `${Math.round(v * 1000)} pt`}
                                                                        onChange={(v) => setLayer(layer.id, { fontSize: v }, `layer:${layer.id}:genFs`)}
                                                                    />
                                                                </div>
                                                            )}
                                                            <GradientPalettePresetsStrip
                                                                colors={layer.colors || []}
                                                                onApplyColors={(colors) => setLayer(layer.id, { colors }, `layer:${layer.id}:genPal`)}
                                                            />
                                                            {(layer.colors || ['#7c3aed', '#22d3ee', '#f472b6']).slice(0, 3).map((c, ci) => (
                                                                <ColorField
                                                                    key={ci}
                                                                    label={`${tx('Couleur', 'Color')} ${ci + 1}`}
                                                                    value={c}
                                                                    onChange={(v) => {
                                                                        const baseColors = layer.colors || ['#7c3aed', '#22d3ee', '#f472b6'];
                                                                        setLayer(layer.id, { colors: baseColors.map((x, xi) => (xi === ci ? v : x)) }, `layer:${layer.id}:genCol${ci}`);
                                                                    }}
                                                                />
                                                            ))}
                                                            {L('period', 'Période de boucle (s)', 1, 120, 0.5, (v) => `${v} → ${effectivePeriod(v, project.loop).toFixed(2)}`)}
                                                        </div>
                                                    )}
                                                    {layer.kind === 'model3d' && (
                                                        <Model3DLayerInspector
                                                            layer={layer}
                                                            meshStats={model3dStats[layer.id] || null}
                                                            SliderComponent={Slider}
                                                            ChoiceComponent={Choice}
                                                            ColorFieldComponent={ColorField}
                                                            onPatchLayer={(patch) => setLayer(layer.id, patch, `layer:${layer.id}:m3d`)}
                                                            onPickModel3DFile={() => {
                                                                model3dTargetLayerRef.current = layer.id;
                                                                model3dInputRef.current?.click();
                                                            }}
                                                            onClearCustomMesh={() => {
                                                                releaseMedia(layer.id);
                                                                engineRef.current?.setModel3DMesh(layer.id, null);
                                                                setLayer(layer.id, { file: undefined });
                                                            }}
                                                        />
                                                    )}
                                                    {layer.kind === 'detection' && (
                                                        <div className="mt-1 rounded-md border border-(--k-accent)/25 bg-(--k-surface)/60 p-2" data-detection-inspector>
                                                            <p className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-(--k-accent-soft)">
                                                                {tx('Détection · balayage des calques en dessous', 'Detection · scans the layers below')}
                                                            </p>
                                                            <Slider
                                                                label={tx('Cibles', 'Targets')}
                                                                value={layer.detectCount ?? DETECTION_DEFAULTS.detectCount}
                                                                min={1}
                                                                max={DETECTION_MAX_COUNT}
                                                                step={1}
                                                                defaultValue={DETECTION_DEFAULTS.detectCount}
                                                                onChange={(v) => setLayer(layer.id, { detectCount: v }, `layer:${layer.id}:dCount`)}
                                                            />
                                                            <Slider
                                                                label={tx('Sensibilité', 'Sensitivity')}
                                                                value={layer.detectSensitivity ?? DETECTION_DEFAULTS.detectSensitivity}
                                                                min={0}
                                                                max={1}
                                                                step={0.01}
                                                                defaultValue={DETECTION_DEFAULTS.detectSensitivity}
                                                                onChange={(v) => setLayer(layer.id, { detectSensitivity: v }, `layer:${layer.id}:dSens`)}
                                                            />
                                                            <Slider
                                                                label={tx('Mémoire (s)', 'Hold (s)')}
                                                                value={layer.detectHold ?? DETECTION_DEFAULTS.detectHold}
                                                                min={0.1}
                                                                max={2}
                                                                step={0.05}
                                                                defaultValue={DETECTION_DEFAULTS.detectHold}
                                                                onChange={(v) => setLayer(layer.id, { detectHold: v }, `layer:${layer.id}:dHold`)}
                                                            />
                                                            <ColorField
                                                                label={tx('Couleur', 'Colour')}
                                                                value={layer.detectColor || DETECTION_DEFAULTS.detectColor}
                                                                onChange={(v) => setLayer(layer.id, { detectColor: v }, `layer:${layer.id}:dCol`)}
                                                            />
                                                            <DetectionDisplayControls layer={layer} tx={tx} setLayer={setLayer} />
                                                            <p className="mt-1 text-[9.5px] leading-snug text-white/45">
                                                                {tx('Placez ce calque au-dessus des médias à analyser.', 'Place this layer above the media to analyse.')}
                                                            </p>
                                                        </div>
                                                    )}
                                                    {layer.kind === 'lyrics' && (
                                                        <LyricsInspectorPanel
                                                            layer={layer}
                                                            loop={project.loop}
                                                            timeShown={timeShown}
                                                            onPatchLayer={(patch) => setLayer(layer.id, patch, `layer:${layer.id}:lyrics`)}
                                                            onOpenAutoCaptions={() => setAutoCaptionsOpen(true)}
                                                            onSeek={(targetSec) => {
                                                                timeRef.current = Math.max(0, Math.min(project.loop, targetSec));
                                                                setTimeShown(timeRef.current);
                                                            }}
                                                        />
                                                    )}
                                                    {layer.kind === 'visualizer' && (
                                                        <VisualizerInspectorPanel
                                                            layer={layer}
                                                            audioTracks={project.audioTracks || []}
                                                            liveAudioActive={liveState.liveAudioActive}
                                                            hasCoverArt={Boolean(linked[layer.id] || filesRef.current.has(layer.id))}
                                                            onPatchLayer={(patch) => setLayer(layer.id, patch, `layer:${layer.id}:vis`)}
                                                            onPickCoverArt={() => {
                                                                coverArtTargetLayerRef.current = layer.id;
                                                                coverArtInputRef.current?.click();
                                                            }}
                                                            onClearCoverArt={() => {
                                                                releaseMedia(layer.id);
                                                                setLayer(layer.id, { file: undefined });
                                                            }}
                                                        />
                                                    )}
                                                    {layer.kind === 'live' && (
                                                        <LiveLayerInspector
                                                            layer={layer}
                                                            liveState={liveState}
                                                            onOpenPicker={() => openLivePickerForLayer(layer.id)}
                                                            onStartCaptureClip={() => {
                                                                liveMgrRef.current?.startRecordingClip(layer.id);
                                                            }}
                                                            onStopCaptureClip={async () => {
                                                                const recordedFile = await liveMgrRef.current?.stopRecordingClip(layer.id);
                                                                if (recordedFile) {
                                                                    addFiles([recordedFile]);
                                                                }
                                                            }}
                                                        />
                                                    )}
                                                    {(layer.kind === 'video' || layer.kind === 'image' || layer.kind === 'live' || layer.kind === 'model3d') && (
                                                        <LayerMatteAndRotoPanel
                                                            layer={layer}
                                                            sourceEl={sourcesRef.current.get(layer.id)}
                                                            timeShown={timeShown}
                                                            rotoEditing={rotoEditingLayerId === layer.id}
                                                            onToggleRotoEditing={(on) => {
                                                                setPickingTrackLayerId(null);
                                                                setRotoEditingLayerId(on ? layer.id : null);
                                                            }}
                                                            SliderComponent={Slider}
                                                            ChoiceComponent={Choice}
                                                            onPatchLayer={(patch) => setLayer(layer.id, patch, `layer:${layer.id}:matteRoto`)}
                                                            onCreateSubjectBehindText={
                                                                (layer.kind === 'video' || layer.kind === 'image')
                                                                    ? () => createSubjectBehindText(layer.id)
                                                                    : undefined
                                                            }
                                                            onSeek={seekTo}
                                                        />
                                                    )}
                                                    {(layer.kind === 'image' || layer.kind === 'video' || layer.kind === 'live') && (
                                                        <DepthParallaxControls
                                                            layer={layer}
                                                            sourceEl={sourcesRef.current.get(layer.id)}
                                                            onPatchLayer={(patch) => setLayer(layer.id, patch, `layer:${layer.id}:depth`)}
                                                        />
                                                    )}
                                                    <LayerMotionAndCameraShakePanel
                                                        layer={layer}
                                                        allLayers={project.layers}
                                                        videoEl={layer.kind === 'video' ? sourcesRef.current.get(layer.id) : null}
                                                        videoDuration={info?.duration || 0}
                                                        pickingTrackPoint={pickingTrackLayerId === layer.id}
                                                        onTogglePickTrackPoint={(on) => {
                                                            setRotoEditingLayerId(null);
                                                            setPickingTrackLayerId(on ? layer.id : null);
                                                        }}
                                                        SliderComponent={Slider}
                                                        ChoiceComponent={Choice}
                                                        onPatchLayer={(patch) => setLayer(layer.id, patch, `layer:${layer.id}:motion`)}
                                                    />
                                                    <LayerFramingAndCropPanel
                                                        layer={layer}
                                                        stageAspect={format.width / Math.max(1, format.height)}
                                                        timeShown={timeShown}
                                                        onPatchLayer={(patch) => setLayer(layer.id, patch, `layer:${layer.id}:framing`)}
                                                        onUpdateLayerEntity={(updater) =>
                                                            update((p) => ({
                                                                ...p,
                                                                layers: p.layers.map((x) => (x.id === layer.id ? updater(x) : x)),
                                                            }), `layer:${layer.id}:framingKf`)
                                                        }
                                                        onApplySplitLayout={(presetId) => {
                                                            update((p) => {
                                                                const prevIds = new Set(p.layers.map((l) => l.id));
                                                                const nextLayers = applySplitScreenLayoutToLayers(
                                                                    p.layers,
                                                                    presetId,
                                                                    format.width / Math.max(1, format.height),
                                                                );
                                                                // Re-attach media for any cloned split-screen slot layers
                                                                for (const nl of nextLayers) {
                                                                    if (!prevIds.has(nl.id)) {
                                                                        const baseId = nl.id.split('-split-')[0];
                                                                        const srcFile = filesRef.current.get(baseId);
                                                                        if (srcFile) attachMedia(nl.id, srcFile);
                                                                    }
                                                                }
                                                                return withLayerColors({ ...p, layers: nextLayers });
                                                            }, `split:${presetId}`);
                                                        }}
                                                        onSeek={seekTo}
                                                    />
                                                    <LayerCompositingAndTimePanel
                                                        layer={layer}
                                                        layerIndex={project.layers.findIndex((x) => x.id === layer.id)}
                                                        allLayers={project.layers}
                                                        loop={project.loop}
                                                        timeShown={timeShown}
                                                        cameraEnabled={Boolean(project.camera?.enabled)}
                                                        onPatchLayer={(patch) => setLayer(layer.id, patch, `layer:${layer.id}:comp`)}
                                                        onUpdateLayer={(updater) =>
                                                            update((p) => ({
                                                                ...p,
                                                                layers: p.layers.map((x) => (x.id === layer.id ? updater(x) : x)),
                                                            }), `layer:${layer.id}:kf`)
                                                        }
                                                        onEnableCamera={() => {
                                                            updateCamera({ enabled: true });
                                                            setCameraOpen(true);
                                                        }}
                                                        onSeek={(targetSec) => {
                                                            timeRef.current = Math.max(0, Math.min(project.loop, targetSec));
                                                            setTimeShown(timeRef.current);
                                                        }}
                                                        onOpenSpeedCurve={() => {
                                                            setTimelineOpen(true);
                                                        }}
                                                    />
                                                    {/* Placement temporel & Fondus (Timeline NLE) */}
                                                    <div className="mt-2 border-t border-white/10 pt-1.5">
                                                        <div className="flex items-center justify-between">
                                                            <span className="text-[9.5px] font-bold uppercase tracking-wider text-(--k-accent)">Placement temporel & Transitions GPU</span>
                                                            <button
                                                                type="button"
                                                                className="text-[9.5px] text-white/50 hover:text-white"
                                                                onClick={() => setTimelineOpen(true)}
                                                            >
                                                                Ouvrir Timeline (T)
                                                            </button>
                                                        </div>
                                                        <RangeSlider
                                                            label="Plage sur la boucle"
                                                            min={0}
                                                            max={project.loop}
                                                            step={0.05}
                                                            value={[layer.timelineStart ?? 0, layer.timelineEnd ?? project.loop]}
                                                            format={(a, b) => `${fmtSec(a)} → ${fmtSec(b)}`}
                                                            onChange={([a, b]) => setLayer(layer.id, { timelineStart: a, timelineEnd: b, segments: undefined }, `layer:${layer.id}:tlRange`)}
                                                        />
                                                        <Choice
                                                            label={`${t('tl.transition')}`}
                                                            value={layer.transitionIn || 'dissolve'}
                                                            options={TRANSITION_TYPES.map((tr) => ({ value: tr.id, label: trLabel(tr.label) }))}
                                                            onChange={(v) => {
                                                                const curFi = Number(layer.fadeInSec) || 0;
                                                                const nextFi = v !== 'dissolve' && curFi < 0.05 ? 0.85 : curFi;
                                                                setLayer(layer.id, { transitionIn: v, fadeInSec: nextFi, segments: undefined }, `layer:${layer.id}:transIn`);
                                                            }}
                                                        />
                                                        <div className="grid grid-cols-2 gap-2">
                                                            <Slider
                                                                label="Fondu entrée (s)"
                                                                value={layer.fadeInSec ?? 0}
                                                                min={0}
                                                                max={Math.max(0.1, ((layer.timelineEnd ?? project.loop) - (layer.timelineStart ?? 0)) / 2)}
                                                                step={0.05}
                                                                defaultValue={0}
                                                                onChange={(v) => setLayer(layer.id, { fadeInSec: v, segments: undefined }, `layer:${layer.id}:fadeIn`)}
                                                            />
                                                            <Slider
                                                                label="Fondu sortie (s)"
                                                                value={layer.fadeOutSec ?? 0}
                                                                min={0}
                                                                max={Math.max(0.1, ((layer.timelineEnd ?? project.loop) - (layer.timelineStart ?? 0)) / 2)}
                                                                step={0.05}
                                                                defaultValue={0}
                                                                onChange={(v) => setLayer(layer.id, { fadeOutSec: v, segments: undefined }, `layer:${layer.id}:fadeOut`)}
                                                            />
                                                        </div>
                                                    </div>
                                                    {/* Modulation audio pour ce Calque */}
                                                    <AudioModPanel
                                                        entity={layer}
                                                        entityKind="layer"
                                                        targetOptions={[
                                                            { value: 'opacity', label: 'Opacité du calque' },
                                                            { value: 'scale', label: 'Échelle (Zoom)' },
                                                            { value: 'rotation', label: 'Rotation (°)' },
                                                            { value: 'x', label: 'Position X' },
                                                            { value: 'y', label: 'Position Y' },
                                                            { value: 'zDepth', label: 'Profondeur Z (2.5D)' },
                                                        ]}
                                                        liveAudioBands={liveAudioBands}
                                                        bandsTimeline={audioBandsTimelineRef.current}
                                                        loop={project.loop}
                                                        audioTracks={project.audioTracks || []}
                                                        timeShown={timeShown}
                                                        onSeek={seekTo}
                                                        SliderComponent={Slider}
                                                        ChoiceComponent={Choice}
                                                        onChangeMods={(nextMods) => setLayer(layer.id, {
                                                            audioMods: nextMods,
                                                            audioMod: nextMods[0] || { band: 'off' },
                                                        }, `layer:${layer.id}:audioMod`)}
                                                        onBakeKeyframes={({ nextKeyframes, nextMods }) => setLayer(layer.id, {
                                                            keyframes: nextKeyframes,
                                                            audioMods: nextMods,
                                                            audioMod: nextMods[0] || { band: 'off' },
                                                        }, `layer:${layer.id}:bakeAudioMod`)}
                                                        onOpenCurveInTimeline={(paramKey) => {
                                                            setTimelineOpen(true);
                                                            setOpenCurveTarget({ kind: 'layer', ownerId: layer.id, paramKey });
                                                        }}
                                                    />
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                                {project.layers.length === 0 && (
                                    <li className="px-2 py-3 text-white/45">{t('layers.emptySub')}</li>
                                )}
                            </ul>
                            <p className="border-t border-white/10 px-3 py-1.5 text-[10px] text-white/35">
                                {tx('Haut de la liste = devant (premier plan). ⋮⋮ pour réordonner, ▶ pour les réglages.', 'Top of list = foreground. Drag ⋮⋮ to reorder, click ▶ to inspect.')}
                            </p>
                                </>
                            )}
                            {/* Unified Kaona Suite Settings button pinned at bottom-left of sidebar (full-width, clean & sober) */}
                            <div className="shrink-0 border-t border-white/10 p-2">
                                <button
                                    type="button"
                                    onClick={() => setSettingsOpen(true)}
                                    aria-label={t('top.settings')}
                                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-[12px] font-medium transition-colors ${
                                        settingsOpen
                                            ? 'border-(--k-accent)/50 bg-(--k-accent)/15 text-white'
                                            : 'border-white/10 bg-white/[0.03] text-white/75 hover:border-white/25 hover:bg-white/[0.07] hover:text-white'
                                    }`}
                                >
                                    <span className="flex items-center gap-2">
                                        <svg viewBox="0 0 11 11" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1" className="block opacity-80">
                                            <circle cx="5.5" cy="5.5" r="1.7" />
                                            <circle cx="5.5" cy="5.5" r="3.5" />
                                            <path d="M5.5 0.3v1.7M5.5 9v1.7M0.3 5.5H2M9 5.5h1.7M1.8 1.8l1.2 1.2M8 8l1.2 1.2M1.8 9.2 3 8M8 3l1.2-1.2" />
                                        </svg>
                                        <span>{t('top.settings')}</span>
                                    </span>
                                    {kaonaSession?.token && (
                                        <span
                                            className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.85)]"
                                            title={kaonaSession?.user?.handle ? `@${kaonaSession.user.handle}` : (kaonaSession?.user?.email || 'Kaona ID')}
                                        />
                                    )}
                                </button>
                            </div>
                        </section>
                        )}

                        {/* Right Sidebar: Visual Effects / Audio Effects Rack */}
                        {rightCollapsed ? (
                            <button
                                type="button"
                                onClick={() => setRightCollapsed(false)}
                                className={`${panelCls} ml-auto flex flex-col items-center gap-2 self-start px-2 py-3 text-[11px] font-semibold text-white/80 hover:border-(--k-accent)/60 hover:text-white`}
                                title={`${t('sidebar.expand')} (])`}
                            >
                                <span className="text-(--k-accent)">◀</span>
                                <span className="[writing-mode:vertical-rl] tracking-wider">
                                    {sidebarMode === 'audio' ? t('sidebar.audioFx') : t('sidebar.effects')} ({sidebarMode === 'audio'
                                        ? (project.masterAudioEffects || []).length + (project.audioTracks || []).reduce((acc, tr) => acc + ((tr.effects || []).length), 0)
                                        : project.effects.length})
                                </span>
                            </button>
                        ) : (
                        <section aria-label={sidebarMode === 'audio' ? t('sidebar.audioFx') : t('sidebar.effects')} className={`${panelCls} ml-auto flex max-h-full min-h-0 w-[22rem] flex-col self-start`}>
                            <SidebarModeSwitch
                                mode={sidebarMode}
                                onChangeMode={setSidebarMode}
                                visualLabel={`${t('sidebar.effects')}`}
                                audioLabel={`${t('sidebar.audioFx')}`}
                                visualCount={project.effects.length}
                                audioCount={
                                    (project.masterAudioEffects || []).length
                                    + (project.audioTracks || []).reduce((acc, tr) => acc + ((tr.effects || []).length), 0)
                                }
                                onCollapse={() => setRightCollapsed(true)}
                                collapseSide="right"
                            />
                            {sidebarMode === 'audio' ? (
                                <AudioEffectsSidebarContent
                                    project={project}
                                    onUpdateProject={update}
                                    selectedAudioTarget={selectedAudioTarget}
                                    onSelectAudioTarget={setSelectedAudioTarget}
                                    openAudioFxId={openAudioFxId}
                                    onSelectOpenAudioFx={setOpenAudioFxId}
                                    timeShown={timeShown}
                                    SliderComponent={Slider}
                                    ChoiceComponent={Choice}
                                    btnCls={btnCls}
                                    iconBtn={iconBtn}
                                />
                            ) : (
                                <>
                            <header className="relative flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
                                <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-(--k-accent)">{t('fx.title')}</h2>
                                <div className="flex items-center gap-1">
                                    {project.effects.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const cnt = copyEffectsToClipboard(project.effects);
                                                setFxClipboardCount(cnt);
                                                setExportMsg(tx(`${cnt} effet(s) copié(s) dans le presse-papiers FX.`, `${cnt} effect(s) copied to FX clipboard.`));
                                            }}
                                            className="rounded-md border border-white/15 bg-white/5 px-1.5 py-1 text-[10px] text-white/70 hover:border-white/35 hover:text-white"
                                            title={tx('Copier toute la pile d’effets actuelle', 'Copy entire current FX stack')}
                                        >
                                            <StudioIcon glyph="📋" />
                                        </button>
                                    )}
                                    {fxClipboardCount > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const pasted = getEffectsFromClipboard();
                                                if (pasted.length) {
                                                    update((p) => ({ ...p, effects: [...p.effects, ...pasted] }), 'fx:paste');
                                                }
                                            }}
                                            className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-1 text-[10px] font-semibold text-emerald-100 hover:bg-emerald-500/25"
                                            title={tx('Coller les effets copiés', 'Paste copied FX')}
                                        >
                                            <StudioIcon glyph="📥" className="mr-1" />+{fxClipboardCount}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setPaletteOpen((o) => !o)}
                                        aria-expanded={paletteOpen}
                                        className={`rounded-md border px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                                            paletteOpen
                                                ? 'border-amber-300/70 bg-amber-400/20 text-amber-100'
                                                : 'border-white/15 bg-white/5 text-white/75 hover:border-amber-300/50 hover:text-white'
                                        }`}
                                        title={tx('Extraire 5 couleurs dominantes et harmoniser le projet', 'Extract 5 dominant colors & harmonize project')}
                                    >
                                        <StudioIcon glyph="🎨" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setVariationsOpen(true)}
                                        className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10.5px] font-semibold text-white/80 hover:border-(--k-accent)/60 hover:text-white"
                                        title={tx('Explorateur de 6 Variations Créatives (Mutate / Dice)', 'Creative 6-Variation Explorer (Mutate / Dice)')}
                                    >
                                        <StudioIcon glyph="🎲" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFxBrowserOpen((o) => !o)}
                                        aria-expanded={fxBrowserOpen}
                                        className="rounded-md border border-(--k-accent)/45 bg-(--k-accent)/15 px-2.5 py-1 text-[11px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/28"
                                    >
                                        <StudioIcon glyph="🔍" className="mr-1" />{t('fx.addEffect')}
                                    </button>
                                </div>
                                <PaletteHarmonyPopover
                                    open={paletteOpen}
                                    onClose={() => setPaletteOpen(false)}
                                    engineRef={engineRef}
                                    onApplyPalette={(pal, scope) => update((p) => applyPaletteToProject(p, pal, scope), `palette:${scope}`)}
                                />
                                <EffectBrowserPopover
                                    open={fxBrowserOpen}
                                    onClose={() => setFxBrowserOpen(false)}
                                    existingTypes={existingEffectTypes}
                                    stageCanvasRef={canvasRef}
                                    onAddEffect={(type) => {
                                        const fx = newEffect(type, true);
                                        update((p) => ({ ...p, effects: [...p.effects, fx] }));
                                        setOpenEffect(fx.id);
                                    }}
                                />
                            </header>
                            {/* Recettes Visuelles Signature (1 clic) & Bibliothèque de Presets Utilisateur */}
                            <div className="border-b border-white/10 bg-white/[0.02] px-2.5 py-1.5">
                                <div className="mb-1 flex items-center justify-between gap-1">
                                    <span className="text-[9px] font-bold uppercase tracking-wider text-white/45">
                                        ✦ {t('fx.recipes')}
                                    </span>
                                    {project.effects.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => setRecipeSaveOpen((o) => !o)}
                                            className="rounded border border-(--k-accent)/35 bg-(--k-accent)/15 px-1.5 py-0.5 text-[9px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/25"
                                        >
                                            {t('fx.saveStack')} ({project.effects.length})
                                        </button>
                                    )}
                                </div>
                                {recipeSaveOpen && (
                                    <div className="mb-1.5 flex items-center gap-1 rounded border border-(--k-accent)/30 bg-black/50 p-1">
                                        <input
                                            type="text"
                                            value={recipeNameDraft}
                                            onChange={(e) => setRecipeNameDraft(e.target.value)}
                                            placeholder="Nom de ma recette visuelle…"
                                            className="min-w-0 flex-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white focus:outline-none"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const saved = saveUserVisualRecipe(recipeNameDraft || 'Mon Preset Visuel', project.effects);
                                                if (saved) {
                                                    setUserVisualRecipes(getUserVisualRecipes());
                                                    setRecipeNameDraft('');
                                                    setRecipeSaveOpen(false);
                                                }
                                            }}
                                            className="rounded bg-(--k-accent) px-2 py-0.5 text-[9.5px] font-bold text-(--k-surface-2) hover:bg-white"
                                        >
                                            OK
                                        </button>
                                    </div>
                                )}
                                <div className="flex flex-wrap gap-1">
                                    {VISUAL_SIGNATURE_RECIPES.map((r) => (
                                        <button
                                            key={r.id}
                                            type="button"
                                            onClick={() => update((p) => ({
                                                ...p,
                                                effects: appendVisualSignatureRecipe(p.effects, r.id),
                                            }), `recipe:${r.id}`)}
                                            className="rounded border border-(--k-accent)/25 bg-(--k-accent)/10 px-1.5 py-0.5 text-[9.5px] text-(--k-accent-soft) hover:bg-(--k-accent)/25"
                                            title={r.description}
                                        >
                                            {r.shortLabel}
                                        </button>
                                    ))}
                                    {userVisualRecipes.map((ur) => (
                                        <span key={ur.id} className="inline-flex items-center rounded border border-emerald-400/35 bg-emerald-500/15">
                                            <button
                                                type="button"
                                                onClick={() => update((p) => ({
                                                    ...p,
                                                    effects: appendUserVisualRecipe(p.effects, ur),
                                                }), `userRecipe:${ur.id}`)}
                                                className="px-1.5 py-0.5 text-[9.5px] font-medium text-emerald-200 hover:text-white"
                                                title={`Ajouter mon preset « ${ur.label} » (${(ur.effects || []).length} effets)`}
                                            >
                                                <StudioIcon glyph="★" className="mr-1" />{ur.label}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setUserVisualRecipes(deleteUserVisualRecipe(ur.id))}
                                                className="border-l border-emerald-400/25 px-1 py-0.5 text-[8.5px] text-emerald-200/60 hover:text-red-300"
                                                title="Supprimer ce preset"
                                            >
                                                ✕
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            </div>
                            <ol className="min-h-0 overflow-y-auto p-1.5">
                                {project.effects.map((fx, i) => {
                                    const def = EFFECT_BY_TYPE[fx.type];
                                    if (!def) return null;
                                    const open = openEffect === fx.id;
                                    const eff = effectivePeriod(fx.period, project.loop);
                                    const hasFxTl = hasEffectTimelineEdits(fx, project.loop) || Boolean(fx.showInTimeline);
                                    const fxKfCount = countEntityKeyframes(fx);
                                    const fxAudioMods = getEntityAudioMods(fx).filter((m) => m.band && m.band !== 'off');
                                    const hasAudioMod = fxAudioMods.length > 0;
                                    const hasMask = Boolean(fx.mask?.enabled && fx.mask?.shape && fx.mask.shape !== 'off');
                                    const numericParams = def.params.filter((p) => !p.color && !p.options);
                                    return (
                                        <li
                                            key={fx.id}
                                            {...effectReorder.target(i)}
                                            className={`relative mb-1 rounded-lg border ${open ? 'border-white/20 bg-white/[0.04]' : 'border-transparent'}`}
                                        >
                                            <DropBar over={effectReorder.over} index={i} />
                                            <div className="flex items-center gap-1 px-1.5 py-1">
                                                <span {...effectReorder.handle(i)} className="cursor-grab px-0.5 text-white/35 hover:text-white active:cursor-grabbing" title="Glisser pour réordonner">⋮⋮</span>
                                                <Chevron open={open} onClick={() => setOpenEffect(open ? null : fx.id)} label={trLabel(def.name)} />
                                                <input type="checkbox" className="accent-(--k-accent)" checked={fx.enabled} onChange={(e) => setEffect(fx.id, { enabled: e.target.checked })} aria-label={trLabel(def.name)} />
                                                <button type="button" className={`min-w-0 flex-1 truncate text-left text-[12px] ${fx.enabled ? 'text-white' : 'text-white/45'}`} onClick={() => setOpenEffect(open ? null : fx.id)} title={trLabel(def.name)}>
                                                    {trLabel(def.name)}
                                                    {fx.enabled && (fx.mix ?? 1) < 1 && <span className="ml-1 text-[10px] text-white/40">{Math.round((fx.mix ?? 1) * 100)} %</span>}
                                                    {fxKfCount > 0 && <span className="ml-1 text-[9.5px] text-amber-300" title={`${fxKfCount} Keyframe(s) d'automation`}>◆</span>}
                                                    {hasAudioMod && <span className="ml-1 text-[9.5px] text-emerald-300" title="Modulation audio activée"><StudioIcon glyph="♫" /></span>}
                                                    {hasMask && <span className="ml-1 text-[9.5px] text-(--k-accent-soft)" title={`Zone Mask active (${fx.mask.shape})`}><StudioIcon glyph="🎭" /></span>}
                                                    {fx.lutData?.name && <span className="ml-1 text-[9px] text-amber-200/80" title={`LUT 3D active : ${fx.lutData.name}`}>LUT</span>}
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`flex h-5 w-5 items-center justify-center rounded text-[10px] ${hasFxTl ? 'bg-(--k-accent)/25 text-(--k-accent-soft)' : 'text-white/35 hover:bg-white/10 hover:text-white'}`}
                                                    onClick={() => {
                                                        const nextShow = !fx.showInTimeline;
                                                        setEffect(fx.id, { showInTimeline: nextShow });
                                                        if (nextShow) setTimelineOpen(true);
                                                    }}
                                                    title="Afficher / masquer la barre d’activation temporelle et les courbes de cet effet dans la Timeline NLE"
                                                >
                                                    <StudioIcon glyph="⏱" />
                                                </button>
                                                {layersTopFirst.length > 0 && (
                                                    <FxTargetBadge fx={fx} layers={layersTopFirst} open={targetsOpen === fx.id || open} onClick={() => setTargetsOpen(targetsOpen === fx.id ? null : fx.id)} />
                                                )}
                                                <button type="button" className={iconBtn} disabled={i === 0} onClick={() => update((p) => ({ ...p, effects: moveItem(p.effects, i, i - 1) }))} title="Monter">↑</button>
                                                <button type="button" className={iconBtn} disabled={i === project.effects.length - 1} onClick={() => update((p) => ({ ...p, effects: moveItem(p.effects, i, i + 1) }))} title="Descendre">↓</button>
                                                <button type="button" className={iconBtn} onClick={() => update((p) => { const copy = { ...newEffect(fx.type, fx.enabled), period: fx.period, mix: fx.mix, params: { ...fx.params }, layers: fx.layers ?? null, timelineStart: fx.timelineStart, timelineEnd: fx.timelineEnd, fadeInSec: fx.fadeInSec, fadeOutSec: fx.fadeOutSec, lutData: fx.lutData ? { ...fx.lutData } : undefined, mask: fx.mask ? { ...fx.mask } : undefined, keyframes: fx.keyframes ? JSON.parse(JSON.stringify(fx.keyframes)) : undefined, audioMods: fx.audioMods ? JSON.parse(JSON.stringify(fx.audioMods)) : undefined, audioMod: fx.audioMod ? { ...fx.audioMod } : undefined }; const next = p.effects.slice(); next.splice(i + 1, 0, copy); return { ...p, effects: next }; })} title="Dupliquer">⧉</button>
                                                <button type="button" className={`${iconBtn} hover:text-red-300`} onClick={() => update((p) => ({ ...p, effects: p.effects.filter((e) => e.id !== fx.id) }))} title="Retirer (Ctrl+Z pour annuler)">✕</button>
                                            </div>
                                            {(targetsOpen === fx.id || open) && layersTopFirst.length > 0 && (
                                                <FxTargetPicker fx={fx} layers={layersTopFirst} onToggle={(layerId, solo) => toggleFxLayer(fx.id, layerId, solo)} onAll={() => setFxAll(fx.id)} />
                                            )}
                                            {open && (
                                                <div className="border-t border-white/10 px-2.5 pb-2 pt-1.5">
                                                    <p className="pb-1 text-[10.5px] text-white/50">
                                                        {!Array.isArray(fx.layers)
                                                            ? 'Sur toute l’image, après le mélange des calques.'
                                                            : fx.layers.length === 0
                                                                ? 'Sur aucun calque : choisis-en un ci-dessus.'
                                                                : 'Sur ces calques seulement, avant leur mélange.'}
                                                    </p>
                                                    <Slider
                                                        label="Opacité (Mix)"
                                                        value={fx.mix ?? 1}
                                                        min={0}
                                                        max={1}
                                                        step={0.01}
                                                        defaultValue={1}
                                                        format={(v) => `${Math.round(v * 100)} %`}
                                                        rightAddon={(
                                                            <KeyframeControls
                                                                entity={fx}
                                                                paramKey="mix"
                                                                currentValue={fx.mix ?? 1}
                                                                timeShown={timeShown}
                                                                onSeek={seekTo}
                                                                onUpdateEntity={(updater) => update((p) => ({
                                                                    ...p,
                                                                    effects: p.effects.map((x) => (x.id === fx.id ? updater(x) : x)),
                                                                }), `fx:${fx.id}:kf:mix`)}
                                                                onOpenCurveEditor={() => {
                                                                    setEffect(fx.id, { showInTimeline: true });
                                                                    setTimelineOpen(true);
                                                                    setOpenCurveTarget({ kind: 'fx', ownerId: fx.id, paramKey: 'mix' });
                                                                }}
                                                            />
                                                        )}
                                                        onChange={(v) => setEffect(fx.id, { mix: v }, `fx:${fx.id}:mix`)}
                                                    />
                                                    {!def.timeless && (
                                                        <Slider
                                                            label="Période (s)"
                                                            value={fx.period}
                                                            min={0.5}
                                                            max={120}
                                                            step={0.5}
                                                            defaultValue={def.period}
                                                            onChange={(v) => setEffect(fx.id, { period: v }, `fx:${fx.id}:period`)}
                                                            format={(v) => (Math.abs(eff - v) > 0.005 ? `${v} → ${eff.toFixed(2)}` : `${v}`)}
                                                        />
                                                    )}
                                                    {def.customUI === 'colorWheels' && (
                                                        <>
                                                            <ColorWheelsPanel
                                                                fx={fx}
                                                                onChangeParam={(key, val) => setEffectParam(fx.id, key, val)}
                                                                onChangeEffect={(patch) => setEffect(fx.id, patch, `fx:${fx.id}:colorWheels`)}
                                                            />
                                                            <ColorMatchLutControls
                                                                fx={fx}
                                                                engineRef={engineRef}
                                                                onApplyLut={(lutData) => setEffect(fx.id, {
                                                                    enabled: true,
                                                                    lutData,
                                                                    params: { ...fx.params, lutStrength: fx.params?.lutStrength ?? 1.0 },
                                                                }, `fx:${fx.id}:colorMatch`)}
                                                            />
                                                        </>
                                                    )}
                                                    {def.params.map((prm) => {
                                                        const value = fx.params[prm.key] ?? prm.value;
                                                        if (prm.color) {
                                                            return <ColorField key={prm.key} label={prm.label} value={value} onChange={(v) => setEffectParam(fx.id, prm.key, v)} />;
                                                        }
                                                        if (prm.options) {
                                                            return (
                                                                <Choice
                                                                    key={prm.key}
                                                                    label={prm.label}
                                                                    value={value}
                                                                    options={prm.options.map((o, oi) => ({ value: oi, label: o }))}
                                                                    onChange={(v) => setEffectParam(fx.id, prm.key, Number(v))}
                                                                />
                                                            );
                                                        }
                                                        return (
                                                            <Slider
                                                                key={prm.key}
                                                                label={prm.label}
                                                                value={value}
                                                                min={prm.min}
                                                                max={prm.max}
                                                                step={prm.step}
                                                                defaultValue={prm.value}
                                                                rightAddon={(
                                                                    <KeyframeControls
                                                                        entity={fx}
                                                                        paramKey={prm.key}
                                                                        currentValue={value}
                                                                        timeShown={timeShown}
                                                                        onSeek={seekTo}
                                                                        onUpdateEntity={(updater) => update((p) => ({
                                                                            ...p,
                                                                            effects: p.effects.map((x) => (x.id === fx.id ? updater(x) : x)),
                                                                        }), `fx:${fx.id}:kf:${prm.key}`)}
                                                                        onOpenCurveEditor={() => {
                                                                            setEffect(fx.id, { showInTimeline: true });
                                                                            setTimelineOpen(true);
                                                                            setOpenCurveTarget({ kind: 'fx', ownerId: fx.id, paramKey: prm.key });
                                                                        }}
                                                                    />
                                                                )}
                                                                onChange={(v) => setEffectParam(fx.id, prm.key, v)}
                                                            />
                                                        );
                                                    })}
                                                    {/* Enveloppe temporelle de l'effet */}
                                                    <div className="mt-2 border-t border-white/10 pt-1.5">
                                                        <div className="flex items-center justify-between">
                                                            <span className="text-[9.5px] font-bold uppercase tracking-wider text-(--k-accent)">Enveloppe temporelle (<StudioIcon glyph="⏱" className="mr-1" />)</span>
                                                            <button
                                                                type="button"
                                                                className="text-[9.5px] text-white/50 hover:text-white"
                                                                onClick={() => {
                                                                    setEffect(fx.id, { showInTimeline: true });
                                                                    setTimelineOpen(true);
                                                                }}
                                                            >
                                                                Voir dans Timeline
                                                            </button>
                                                        </div>
                                                        <RangeSlider
                                                            label="Activation (s)"
                                                            min={0}
                                                            max={project.loop}
                                                            step={0.05}
                                                            value={[fx.timelineStart ?? 0, fx.timelineEnd ?? project.loop]}
                                                            format={(a, b) => `${fmtSec(a)} → ${fmtSec(b)}`}
                                                            onChange={([a, b]) => setEffect(fx.id, { timelineStart: a, timelineEnd: b, showInTimeline: true, segments: undefined }, `fx:${fx.id}:tlRange`)}
                                                        />
                                                        <div className="grid grid-cols-2 gap-2">
                                                            <Slider
                                                                label="Fade-In (s)"
                                                                value={fx.fadeInSec ?? 0}
                                                                min={0}
                                                                max={Math.max(0.1, ((fx.timelineEnd ?? project.loop) - (fx.timelineStart ?? 0)) / 2)}
                                                                step={0.05}
                                                                defaultValue={0}
                                                                onChange={(v) => setEffect(fx.id, { fadeInSec: v, showInTimeline: true, segments: undefined }, `fx:${fx.id}:fadeIn`)}
                                                            />
                                                            <Slider
                                                                label="Fade-Out (s)"
                                                                value={fx.fadeOutSec ?? 0}
                                                                min={0}
                                                                max={Math.max(0.1, ((fx.timelineEnd ?? project.loop) - (fx.timelineStart ?? 0)) / 2)}
                                                                step={0.05}
                                                                defaultValue={0}
                                                                onChange={(v) => setEffect(fx.id, { fadeOutSec: v, showInTimeline: true, segments: undefined }, `fx:${fx.id}:fadeOut`)}
                                                            />
                                                        </div>
                                                    </div>
                                                    {/* Zone Mask (spatial / luminance) */}
                                                    <ZoneMaskInspector
                                                        mask={fx.mask}
                                                        onChange={(mask) => setEffect(fx.id, { mask }, `fx:${fx.id}:mask`)}
                                                        SliderComponent={Slider}
                                                    />
                                                    {/* Modulation audio (multi-modulateurs) */}
                                                    <AudioModPanel
                                                        entity={fx}
                                                        entityKind="fx"
                                                        paramDefs={numericParams}
                                                        targetOptions={[
                                                            { value: 'mix', label: 'Opacité / Mix de l’effet' },
                                                            ...numericParams.map((p) => ({ value: p.key, label: p.label })),
                                                        ]}
                                                        liveAudioBands={liveAudioBands}
                                                        bandsTimeline={audioBandsTimelineRef.current}
                                                        loop={project.loop}
                                                        audioTracks={project.audioTracks || []}
                                                        timeShown={timeShown}
                                                        onSeek={seekTo}
                                                        SliderComponent={Slider}
                                                        ChoiceComponent={Choice}
                                                        onChangeMods={(nextMods) => setEffect(fx.id, {
                                                            audioMods: nextMods,
                                                            audioMod: nextMods[0] || { band: 'off' },
                                                        }, `fx:${fx.id}:audioMod`)}
                                                        onBakeKeyframes={({ nextKeyframes, nextMods }) => setEffect(fx.id, {
                                                            keyframes: nextKeyframes,
                                                            showInTimeline: true,
                                                            audioMods: nextMods,
                                                            audioMod: nextMods[0] || { band: 'off' },
                                                        }, `fx:${fx.id}:bakeAudioMod`)}
                                                        onOpenCurveInTimeline={(paramKey) => {
                                                            setTimelineOpen(true);
                                                            setOpenCurveTarget({ kind: 'fx', ownerId: fx.id, paramKey });
                                                        }}
                                                    />
                                                    <button
                                                        type="button"
                                                        className={`${btnCls} mt-2`}
                                                        onClick={() => setEffect(fx.id, {
                                                            period: def.period,
                                                            mix: 1,
                                                            params: newEffect(fx.type).params,
                                                            lutData: undefined,
                                                            mask: undefined,
                                                            keyframes: undefined,
                                                            timelineStart: undefined,
                                                            timelineEnd: undefined,
                                                            fadeInSec: undefined,
                                                            fadeOutSec: undefined,
                                                            segments: undefined,
                                                            audioMods: undefined,
                                                            audioMod: undefined,
                                                        })}
                                                    >
                                                        Réglages par défaut
                                                    </button>
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ol>
                            <p className="border-t border-white/10 px-3 py-1.5 text-[10px] text-white/35">
                                {tx(
                                    'Appliqués de haut en bas. « tout » ou les pastilles : les calques que l’effet touche (Alt+clic : un seul calque). : plage temporelle sur la Timeline.',
                                    'Applied top to bottom. Click "all" or chips to target specific layers (Alt+click: solo layer). : Timeline envelope & curves.',
                                )}
                            </p>
                                </>
                            )}
                        </section>
                        )}
                    </div>

                    <LivePerformanceDock
                        open={liveDockOpen}
                        onClose={() => setLiveDockOpen(false)}
                        recArmed={recArmed}
                        onToggleRec={toggleRecArmed}
                        activePads={activePads}
                        onPadDown={(padDef) => triggerPerformancePad(padDef, true)}
                        onPadUp={(padDef) => triggerPerformancePad(padDef, false)}
                        midiDevices={midiDevices}
                        midiBindings={midiBindings}
                        learningTarget={learningTarget}
                        onStartMidiLearn={(target) => setLearningTarget(target)}
                        onClearMidiBindings={() => {
                            setMidiBindings({});
                            writeStoredMidiBindings({});
                            setLearningTarget(null);
                        }}
                        recordedSampleCount={recordedSampleCount}
                    />

                    {/* Transport and export (Playing Bar) */}
                    <div className={`${panelCls} flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2`}>
                        <button type="button" className={btnCls} onClick={togglePlay}>{playing ? '❚❚' : '▶'}</button>
                        <span className="font-mono text-[11.5px] tabular-nums text-white/80" title="Timecode (mm:ss.ff)">
                            {formatTimecode(timeShown, outputFps)} <span className="text-white/40">/ {fmtTime(project.loop)}</span>
                        </span>
                        <div className="min-w-[160px] flex-1">
                            <Slider label={t('transport.position')} value={timeShown} min={0} max={project.loop} step={1 / 60} format={(v) => fmtTime(v)} onChange={seekTo} />
                        </div>
                        <button
                            type="button"
                            onClick={() => setTimelineOpen((o) => !o)}
                            aria-expanded={timelineOpen}
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                timelineOpen
                                    ? 'border-(--k-accent) bg-(--k-accent)/20 text-white'
                                    : 'border-white/20 bg-white/5 text-white/85 hover:border-(--k-accent)/60 hover:text-white'
                            }`}
                        >
                            {timelineOpen ? `▾ ${t('top.timeline')}` : `▴ ${t('top.timeline')}`} <span className="text-[10px] text-white/45">(T)</span>
                        </button>
                        <button
                            type="button"
                            className="rounded-md border border-sky-400/45 bg-sky-400/15 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-400/25"
                            onClick={() => addAudioFromPicker(null)}
                        >
                            <StudioIcon glyph="🎵" className="mr-1" />{t('transport.addMusic')}
                        </button>
                        <label className="flex items-center gap-1.5 text-white/55">{t('transport.loop')}
                            <select className="rounded-md border border-white/15 bg-(--k-surface) px-1.5 py-1 text-[11px]" value={project.loop} onChange={(e) => { const v = Number(e.target.value); update((p) => ({ ...p, loop: v })); timeRef.current %= v; }}>
                                {LOOP_PRESETS.map((l) => <option key={l.s} value={l.s}>{l.label}</option>)}
                            </select>
                        </label>
                        <label className="flex items-center gap-1.5 text-white/55">{t('transport.background')}
                            <input
                                type="color"
                                value={project.background}
                                disabled={Boolean(project.transparentBg)}
                                onChange={(e) => update((p) => ({ ...p, background: e.target.value }), 'background')}
                                className="h-5 w-8 cursor-pointer rounded border border-white/20 bg-transparent disabled:opacity-30"
                            />
                        </label>
                        <button
                            type="button"
                            onClick={() => update((p) => ({
                                ...p,
                                transparentBg: !p.transparentBg,
                                output: !p.transparentBg && (!p.output.container || p.output.container === 'mp4')
                                    ? { ...p.output, container: 'webm-alpha' }
                                    : p.output,
                            }), 'transparentBg')}
                            aria-pressed={Boolean(project.transparentBg)}
                            className={`rounded-md border px-2 py-1 text-[10.5px] font-semibold transition ${
                                project.transparentBg
                                    ? 'border-cyan-300/75 bg-cyan-500/25 text-cyan-100'
                                    : 'border-white/15 bg-white/5 text-white/70 hover:border-cyan-300/50 hover:text-white'
                            }`}
                            title={tx('Fond Transparent (Canal Alpha 32-bit pour overlays OBS, logiciels de montage, WebM VP9 Alpha, PNG & WebP)', 'Transparent Background (32-bit Straight Alpha for OBS, editing software, WebM VP9 Alpha, PNG & WebP)')}
                        >
                            <StudioIcon glyph="🏁" className="mr-1" />Alpha
                        </button>
                        <select className="rounded-md border border-white/15 bg-(--k-surface) px-1.5 py-1 text-[11px]" value={project.output.preview} onChange={(e) => setOutput({ preview: e.target.value })} aria-label={t('transport.previewQuality')}>
                            {PREVIEW_SIZES.map((s) => <option key={s.id} value={s.id}>{trLabel(s.label)}</option>)}
                        </select>
                        <span className="text-white/25">|</span>
                        <div className="flex items-center gap-1">
                            <select
                                className="rounded-md border border-white/15 bg-(--k-surface) px-1.5 py-1 text-[11px]"
                                value={project.output.format}
                                onChange={(e) => {
                                    const nextFmt = e.target.value;
                                    if (nextFmt === 'custom') {
                                        setOutput({
                                            format: 'custom',
                                            customWidth: project.output.customWidth || format.width || 1920,
                                            customHeight: project.output.customHeight || format.height || 1080,
                                        });
                                    } else {
                                        setOutput({ format: nextFmt });
                                    }
                                }}
                                aria-label="Format"
                                disabled={!!exporting}
                            >
                                {FORMATS.map((f) => (
                                    <option key={f.id} value={f.id}>
                                        {f.id === 'custom' && project.output.format === 'custom'
                                            ? `${t('transport.custom')} (${format.width} × ${format.height})`
                                            : trLabel(f.label)}
                                    </option>
                                ))}
                            </select>
                            {project.output.format === 'custom' ? (
                                <div className="flex items-center gap-1 rounded-md border border-(--k-accent)/40 bg-(--k-surface) px-1.5 py-0.5 text-[11px]">
                                    <input
                                        type="number"
                                        min={256}
                                        max={7680}
                                        step={2}
                                        value={project.output.customWidth ?? format.width}
                                        onChange={(e) => setOutput({ customWidth: sanitizeDimension(e.target.value, format.width) })}
                                        aria-label="Width (px)"
                                        className="w-14 bg-transparent text-center font-mono text-[11px] text-white focus:outline-none"
                                        disabled={!!exporting}
                                    />
                                    <span className="text-white/40">×</span>
                                    <input
                                        type="number"
                                        min={256}
                                        max={7680}
                                        step={2}
                                        value={project.output.customHeight ?? format.height}
                                        onChange={(e) => setOutput({ customHeight: sanitizeDimension(e.target.value, format.height) })}
                                        aria-label="Height (px)"
                                        className="w-14 bg-transparent text-center font-mono text-[11px] text-white focus:outline-none"
                                        disabled={!!exporting}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setOutput({
                                            customWidth: sanitizeDimension(project.output.customHeight ?? format.height, 1080),
                                            customHeight: sanitizeDimension(project.output.customWidth ?? format.width, 1920),
                                        })}
                                        className="rounded px-1 text-[10px] text-(--k-accent) hover:bg-white/10 hover:text-white"
                                        disabled={!!exporting}
                                    >
                                        ⇄
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setOutput({
                                        format: 'custom',
                                        customWidth: format.width,
                                        customHeight: format.height,
                                    })}
                                    className="rounded-md border border-white/15 bg-white/5 px-1.5 py-1 text-[10px] text-white/65 hover:border-(--k-accent)/50 hover:text-white"
                                    disabled={!!exporting}
                                >
                                    W×H
                                </button>
                            )}
                            <div className="relative">
                                <button
                                    type="button"
                                    disabled={!!exporting}
                                    onClick={() => setSmartReframeOpen((o) => !o)}
                                    className={`rounded-md border px-1.5 py-1 text-[10.5px] font-semibold transition ${
                                        smartReframeOpen
                                            ? 'border-amber-300 bg-amber-400/20 text-amber-100'
                                            : 'border-amber-300/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/25 hover:text-white'
                                    }`}
                                    title={tx('Smart Reframe : convertir intelligemment le projet entre 16:9, 9:16, 1:1 et 4:5 en 1 clic', 'Smart Reframe: intelligently convert project between 16:9, 9:16, 1:1 & 4:5 in 1 click')}
                                >
                                    <StudioIcon glyph="🪄" className="mr-1" />Reframe
                                </button>
                                {smartReframeOpen && (
                                    <div className="absolute bottom-full left-0 z-50 mb-2">
                                        <SmartReframePopover
                                            project={project}
                                            onApplyReframe={handleApplySmartReframe}
                                            onClose={() => setSmartReframeOpen(false)}
                                        />
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="flex items-center gap-1">
                            <select
                                className="rounded-md border border-white/15 bg-(--k-surface) px-1.5 py-1 text-[11px]"
                                value={!customFpsOpen && FPS_PRESETS.some((p) => p.fps === outputFps) ? String(outputFps) : 'custom'}
                                onChange={(e) => {
                                    if (e.target.value === 'custom') {
                                        setCustomFpsOpen(true);
                                    } else {
                                        setCustomFpsOpen(false);
                                        setOutput({ fps: Number(e.target.value) });
                                    }
                                }}
                                aria-label="FPS"
                                disabled={!!exporting}
                            >
                                {FPS_PRESETS.map((p) => (
                                    <option key={p.fps} value={String(p.fps)}>{trLabel(p.label)}</option>
                                ))}
                                <option value="custom">
                                    {!FPS_PRESETS.some((p) => p.fps === outputFps) ? `${t('transport.custom')} (${outputFps} fps)…` : `${t('transport.custom')} (fps)…`}
                                </option>
                            </select>
                            {(customFpsOpen || !FPS_PRESETS.some((p) => p.fps === outputFps)) && (
                                <label className="flex items-center gap-1 rounded-md border border-(--k-accent)/40 bg-(--k-surface) px-1.5 py-0.5 text-[11px] text-white/75">
                                    <input
                                        type="number"
                                        min={1}
                                        max={240}
                                        step={1}
                                        value={outputFps}
                                        onChange={(e) => setOutput({ fps: Math.max(1, Math.min(240, Math.round(Number(e.target.value) || 60))) })}
                                        aria-label="Custom FPS"
                                        className="w-11 bg-transparent text-center font-mono text-[11px] text-white focus:outline-none"
                                        disabled={!!exporting}
                                    />
                                    <span className="text-[10px] text-white/45">fps</span>
                                </label>
                            )}
                        </div>
                        <select
                            className="rounded-md border border-(--k-accent)/40 bg-(--k-surface) px-1.5 py-1 text-[11px] font-semibold text-(--k-accent-soft)"
                            value={project.output.container || 'mp4'}
                            onChange={(e) => {
                                const nextCont = e.target.value;
                                setOutput({ container: nextCont });
                                if (nextCont === 'webm-alpha' && !project.transparentBg) {
                                    update((p) => ({ ...p, transparentBg: true, output: { ...p.output, container: nextCont } }), 'containerAlpha');
                                }
                            }}
                            aria-label={tx('Conteneur d’export', 'Export container')}
                            disabled={!!exporting}
                        >
                            {EXPORT_CONTAINERS.map((c) => (
                                <option key={c.id} value={c.id}>{trLabel(c.label)}</option>
                            ))}
                        </select>
                        {(!project.output.container || project.output.container === 'mp4') && (
                            <select className="rounded-md border border-white/15 bg-(--k-surface) px-1.5 py-1 text-[11px]" value={project.output.codec || 'auto'} onChange={(e) => setOutput({ codec: e.target.value })} aria-label="Codec" disabled={!!exporting}>
                                <option value="auto">{t('transport.codecAuto')}{chosen ? ` (${CODECS.find((c) => c.id === chosen.codec)?.label})` : ''}</option>
                                {CODECS.map((c) => {
                                    const s = codecs?.[c.id];
                                    return (
                                        <option key={c.id} value={c.id} disabled={codecs ? !s?.ok : false}>
                                            {c.label}{codecs ? (s?.hw ? ` · ${t('transport.gpuHw')}` : s?.ok ? ` · ${t('transport.cpuSw')}` : '') : ''}
                                        </option>
                                    );
                                })}
                            </select>
                        )}
                        {(!project.output.container || project.output.container === 'mp4' || project.output.container === 'webm-alpha') && (
                            <label className="flex items-center gap-1.5 text-white/55">{t('transport.bitrate')}
                                <input type="number" min={5} max={400} step={5} value={project.output.bitrate} onChange={(e) => setOutput({ bitrate: Math.max(5, Math.min(400, Number(e.target.value) || 60)) })} className="w-14 rounded-md border border-white/15 bg-(--k-surface) px-1.5 py-1 text-[11px]" disabled={!!exporting} />
                                Mb/s
                            </label>
                        )}
                        {hasActiveAudioClips(project) && (
                            <label className="flex items-center gap-1.5 text-[11px] text-emerald-300/90">
                                <input
                                    type="checkbox"
                                    className="accent-emerald-400"
                                    checked={project.output.includeAudio !== false}
                                    onChange={(e) => setOutput({ includeAudio: e.target.checked })}
                                    disabled={!!exporting}
                                />
                                {t('transport.includeAudio')}
                            </label>
                        )}
                        <span className="text-[10.5px] text-white/40">≈ {(estBytes / 1e9).toFixed(2)} GB · {totalFrames} {t('transport.frames')}</span>
                        <button type="button" className={btnCls} onClick={exportStill} disabled={!!exporting}>{t('transport.stillPng')}</button>
                        {!exporting && unfollowed.length > 0 && (
                            <span
                                className="cursor-help text-[10.5px] text-amber-300"
                                title={unfollowed.map((l) => l.name).join(', ')}
                            >
                                <StudioIcon glyph="⚠" className="mr-1" />{unfollowed.length} {tx('calque(s) hors cadence aperçu', 'layer(s) lagging in preview')}
                            </span>
                        )}
                        {/* Kit 1.3.0 confirm (s6·c4, s2·h3) : le bouton Exporter reste là pendant l'export, se remplit avec
                            la progression, puis la coche et `done` (ou la tête qui se secoue et `error`). */}
                            <div className="relative flex items-center gap-1.5">
                                <button
                                    type="button"
                                    ref={exportBtnRef}
                                    data-kaona-export
                                    onClick={() => { if (!exporting) startExport(); }}
                                    aria-disabled={exporting ? 'true' : undefined}
                                    className="rounded-md bg-(--k-accent) px-3 py-1 text-[11px] font-bold text-(--k-surface-2) hover:bg-white"
                                >
                                    {t('transport.export')}
                                </button>
                                {!exporting && (<>
                                <button
                                    type="button"
                                    onClick={() => setBatchExportOpen((o) => !o)}
                                    className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                                        batchExportOpen
                                            ? 'border-(--k-accent) bg-(--k-accent)/20 text-white'
                                            : 'border-white/20 bg-white/5 text-white/80 hover:border-(--k-accent)/50 hover:text-white'
                                    }`}
                                >
                                    {t('transport.multiFormat')}
                                </button>
                                <BatchExportPopover
                                    open={batchExportOpen}
                                    onClose={() => setBatchExportOpen(false)}
                                    project={project}
                                    onClampLoopSec={(sec) => update((p) => ({ ...p, loop: sec }), 'loop:canvas')}
                                    onStartBatch={(list, opts) => runBatchExport(list, opts)}
                                    onRunBatchExport={(list, opts) => runBatchExport(list, opts)}
                                    disabled={!!exporting}
                                />
                                </>)}
                            </div>
                        {exporting && (
                            <div className="flex items-center gap-2">
                                <canvas ref={thumbRef} className="h-12 w-auto rounded border border-white/15 bg-black" aria-hidden="true" />
                                <div className="h-1.5 w-40 overflow-hidden rounded bg-white/10">
                                    <div className="h-full bg-(--k-accent)" style={{ width: `${(100 * exporting.done) / Math.max(1, exporting.total)}%` }} />
                                </div>
                                <span className="tabular-nums text-white/70">
                                    {exporting.batchLabel ? `[${exporting.batchLabel}] ` : ''}
                                    {exporting.warming ? t('transport.warming') : `${exporting.done}/${exporting.total} · ${exporting.fps?.toFixed(1)} fps · ${fmtDuration(exporting.etaS || 0)}`}
                                </span>
                                <button type="button" className={btnCls} data-kaona-no-click-sound onClick={() => exportAbortRef.current?.abort()}>{t('transport.stop')}</button>
                            </div>
                        )}
                        {(gpu || chosen) && (
                            <span className="basis-full text-[10px] text-white/35">
                                {gpu && `GPU: ${gpu.replace(/^ANGLE \(|\)$/g, '')}`}
                                {chosen && ` · Codec: ${CODECS.find((c) => c.id === chosen.codec)?.label} · `}
                                {chosen && (chosen.hardware ? t('transport.gpuHw') : <span className="text-amber-300">{t('transport.cpuSw')}</span>)}
                            </span>
                        )}
                        {stemExtractingClipId && (
                            <span className="basis-full flex items-center gap-2 text-[11px] font-medium text-fuchsia-200">
                                <span><StudioIcon glyph="🪄" className="mr-1" />{tx('Séparation STFT 4 Stems en cours…', 'Separating 4 STFT Stems…')} {Math.round(stemExtractProgress * 100)} %</span>
                                <span className="h-1.5 w-32 overflow-hidden rounded bg-white/10">
                                    <span className="block h-full bg-fuchsia-400 transition-all" style={{ width: `${Math.round(stemExtractProgress * 100)}%` }} />
                                </span>
                            </span>
                        )}
                        {exportMsg && (
                            <span role="status" className="basis-full flex flex-wrap items-center gap-2 text-[11px] text-(--k-accent-soft)">
                                <span>{exportMsg}</span>
                                {lastExportSavedPath && typeof window !== 'undefined' && window.kaonaCreateDesktop?.revealInFolder && (
                                    <button
                                        type="button"
                                        onClick={() => window.kaonaCreateDesktop.revealInFolder(lastExportSavedPath)}
                                        className="rounded-md border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-100 hover:bg-emerald-500/35"
                                    >
                                        <StudioIcon glyph="📂" className="mr-1" />{tx('Afficher dans le dossier', 'Reveal in folder')}
                                    </button>
                                )}
                                {lastStemTrackIds && (
                                    <button
                                        type="button"
                                        onClick={autoMapExtractedStems}
                                        className="rounded-md border border-fuchsia-400/55 bg-fuchsia-500/25 px-2.5 py-0.5 text-[10.5px] font-bold text-fuchsia-100 hover:bg-fuchsia-500/40"
                                    >
                                        {t('audio.autoMapStems')}
                                    </button>
                                )}
                            </span>
                        )}
                        {folderNote && <span className="basis-full text-[10.5px] text-white/45">{folderNote}</span>}
                    </div>

                    {/* Modular Multitrack NLE Timeline Drawer right below the Playing Bar */}
                    {timelineOpen && (
                        <TimelineDrawer
                            project={project}
                            timeShown={timeShown}
                            playing={playing}
                            onTogglePlay={togglePlay}
                            onSeek={seekTo}
                            onUpdateProject={update}
                            selectedLayer={selectedLayer}
                            onSelectLayer={setSelectedLayer}
                            openEffect={openEffect}
                            onSelectEffect={setOpenEffect}
                            openCurveTarget={openCurveTarget}
                            onChangeCurveTarget={setOpenCurveTarget}
                            filesMap={filesRef.current}
                            audioDecodedMap={audioDecodedRef.current}
                            bandsTimeline={audioBandsTimelineRef.current}
                            audioLinked={audioLinked}
                            onRelinkAudioClip={relinkSingleAudioClip}
                            onAddAudioFiles={(files, opts) => addAudioFiles(files, opts)}
                            onPickAudioFiles={(trackId) => addAudioFromPicker(trackId)}
                            onOpenAudioStudioTrack={(targetId) => {
                                setSelectedAudioTarget(targetId || 'master');
                                setSidebarMode('audio');
                                setLeftCollapsed(false);
                                setRightCollapsed(false);
                            }}
                            onExtractStems={extractStemsFromClip}
                            stemExtractingClipId={stemExtractingClipId}
                            height={timelineHeight}
                            onChangeHeight={setTimelineHeight}
                            zoom={timelineZoom}
                            onChangeZoom={setTimelineZoom}
                            snapEnabled={timelineSnap}
                            onChangeSnap={setTimelineSnap}
                            bpmOverride={timelineBpm}
                            onChangeBpmOverride={setTimelineBpm}
                            beatMarkers={beatMarkers}
                            onAutoSyncBpm={() => {
                                const first = Object.values(audioBpmMap)[0];
                                if (first) syncProjectToBpm(first);
                            }}
                            onClose={() => setTimelineOpen(false)}
                        />
                    )}
                </div>
            )}

            <Suspense fallback={null}>
                {cmdPaletteOpen && (
                    <CommandPaletteModal
                        open={cmdPaletteOpen}
                        onClose={() => setCmdPaletteOpen(false)}
                        actions={commandActions}
                        onAddVisualFx={(type) => {
                            const fx = newEffect(type, true);
                            update((p) => ({ ...p, effects: [...p.effects, fx] }));
                            setOpenEffect(fx.id);
                            setSidebarMode('visual');
                            setRightCollapsed(false);
                        }}
                        onAddAudioFx={(type) => {
                            const afx = newAudioEffect(type, true);
                            if (!afx) return;
                            update((p) => {
                                if (selectedAudioTarget === 'master' || !(p.audioTracks || []).some((tr) => tr.id === selectedAudioTarget)) {
                                    return { ...p, masterAudioEffects: [...(p.masterAudioEffects || []), afx] };
                                }
                                return {
                                    ...p,
                                    audioTracks: (p.audioTracks || []).map((tr) => (
                                        tr.id === selectedAudioTarget ? { ...tr, effects: [...(tr.effects || []), afx] } : tr
                                    )),
                                };
                            });
                            setOpenAudioFxId(afx.id);
                            setSidebarMode('audio');
                            setRightCollapsed(false);
                        }}
                        onApplyVisualRecipe={(recipeId) => {
                            update((p) => ({
                                ...p,
                                effects: appendVisualSignatureRecipe(p.effects, recipeId),
                            }), `recipe:${recipeId}`);
                            setSidebarMode('visual');
                            setRightCollapsed(false);
                        }}
                        onApplyAudioChain={(chainId) => {
                            update((p) => {
                                if (selectedAudioTarget === 'master' || !(p.audioTracks || []).some((tr) => tr.id === selectedAudioTarget)) {
                                    return { ...p, masterAudioEffects: appendSignatureAudioChain(p.masterAudioEffects || [], chainId) };
                                }
                                return {
                                    ...p,
                                    audioTracks: (p.audioTracks || []).map((tr) => (
                                        tr.id === selectedAudioTarget
                                            ? { ...tr, effects: appendSignatureAudioChain(tr.effects || [], chainId) }
                                            : tr
                                    )),
                                };
                            }, `audioChain:${chainId}`);
                            setSidebarMode('audio');
                            setRightCollapsed(false);
                        }}
                    />
                )}

                {shortcutsOpen && (
                    <ShortcutsGuideModal
                        open={shortcutsOpen}
                        onClose={() => setShortcutsOpen(false)}
                    />
                )}

                {livePickerOpen && (
                    <LiveSourcePickerModal
                        open={livePickerOpen}
                        onClose={() => setLivePickerOpen(false)}
                        onSelectVideoSource={handleConnectLiveVideoSource}
                        onSelectAudioInputOnly={handleConnectLiveAudioOnly}
                        liveAudioActive={liveState.liveAudioActive}
                        liveAudioLabel={liveState.liveAudioLabel}
                        onStopLiveAudio={() => liveMgrRef.current?.stopLiveAudioInput()}
                    />
                )}

                {autoCaptionsOpen && (
                    <AutoCaptionsModal
                        open={autoCaptionsOpen}
                        onClose={() => setAutoCaptionsOpen(false)}
                        project={project}
                        audioDecodedMap={audioDecodedRef.current}
                        onApplyCaptions={handleApplyAutoCaptions}
                    />
                )}

                {autoCutOpen && (
                    <AutoCutMagicModal
                        open={autoCutOpen}
                        onClose={() => setAutoCutOpen(false)}
                        project={project}
                        mediaInfo={mediaInfo}
                        beatMarkers={beatMarkers}
                        bandsTimeline={audioBandsTimelineRef.current}
                        defaultBpm={timelineBpm || Object.values(audioBpmMap)[0]?.bpm || 120}
                        onApplyAutoCutProject={(res) => {
                            if (res?.project && res.cutCount > 0) {
                                update(() => res.project, 'autoCut');
                                setTimelineOpen(true);
                                setExportMsg(tx(
                                    `Montage Auto-Cut appliqué : ${res.cutCount} plans calés sur la grille musicale !`,
                                    `Beat Auto-Cut applied: ${res.cutCount} shots synced to the musical grid!`,
                                ));
                            }
                        }}
                    />
                )}

                {variationsOpen && (
                    <VariationsExplorerModal
                        open={variationsOpen}
                        onClose={() => setVariationsOpen(false)}
                        project={project}
                        timeShown={timeShown}
                        sourcesMap={sourcesRef.current}
                        onApplyEffects={(nextEffects) => update((p) => ({ ...p, effects: nextEffects }), 'fx:variation')}
                    />
                )}

                {bugReportOpen && (
                    <BugReportModal
                        open={bugReportOpen}
                        onClose={() => setBugReportOpen(false)}
                        kaonaSession={kaonaSession}
                        diagnostics={{
                            gpu,
                            format: `${format.width}x${format.height}@${outputFps}fps`,
                            layersCount: project.layers.length,
                            effectsCount: project.effects.length,
                            audioTracksCount: (project.audioTracks || []).length,
                            missingCount: totalMissingCount,
                        }}
                    />
                )}

                <MotionTemplateGallery
                    open={templatesOpen}
                    lang={lang}
                    hasContent={!projectIsUntouched}
                    buildProject={buildProjectFromTemplate}
                    onApply={applyTemplate}
                    onClose={closeTemplates}
                />

                {settingsOpen && (
                    <SettingsModal
                        open={settingsOpen}
                        onClose={() => setSettingsOpen(false)}
                        onOpenBugReport={() => setBugReportOpen(true)}
                        onOpenShortcuts={() => setShortcutsOpen(true)}
                        onSessionChange={(s) => {
                            setKaonaSessionState(s);
                            if (s?.token && save.state === 'login') {
                                retrySave();
                            }
                            if (s?.token && opening?.error === 'login' && opening?.id) {
                                openFromLibrary(opening.id);
                            }
                        }}
                        onProjectsSynced={() => {
                            if (docRef.current?.id) refreshFromLibrary(docRef.current);
                        }}
                        timelineOpen={timelineOpen}
                        onToggleTimeline={() => setTimelineOpen((o) => !o)}
                        snapEnabled={timelineSnap}
                        onToggleSnap={() => setTimelineSnap((s) => !s)}
                        bpmEnabled={timelineBpm > 0}
                        onToggleBpm={() => setTimelineBpm((b) => (b > 0 ? 0 : 120))}
                        bpm={timelineBpm || 120}
                        onChangeBpm={(v) => setTimelineBpm(v)}
                    />
                )}
            </Suspense>
        </div>
    );
}
