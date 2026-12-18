import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

import {
    GENERATOR_GRADIENT_PRESETS,
    GENERATOR_MODES,
    SPEED_RAMP_PRESETS,
    TRACK_MATTE_MODES,
    TRANSITION_TYPES,
    applyFadeCurve,
    applyKeyframeCurve,
    applySpeedRampPreset,
    audioClipGainAt,
    autoSequenceLayers,
    buildSynthesizedVideoAudioTracks,
    cloneAudioClip,
    cloneTimelineSegment,
    cloneVisualEffect,
    computeTrackCrossfades,
    createAudioClip,
    createAudioTrack,
    createSegmentCrossfade,
    dbToLinear,
    effectTemporalWeight,
    evaluateKeyframesAt,
    evaluateAudioMod,
    formatTimecode,
    getEffectiveAudioTracks,
    getGeneratorModeIndex,
    getLayerSegments,
    getTrackMatteModeIndex,
    getTransitionTypeIndex,
    hasActiveAudioClips,
    hasActiveAudioOrTriggerClips,
    hasLayerTimelineEdits,
    integrateLayerSpeed,
    isAudioTrackAudible,
    isVisualLayerRendered,
    layerTemporalState,
    linearToDb,
    resolveEffectAtTime,
    resolveLayerAtTime,
    splitAudioClipAtTime,
    splitEntityAtTime,
    upsertKeyframe,
    POSTERIZE_FPS_PRESETS,
    quantizeLayerTime,
    computeEchoGhostState,
} from '../src/components/emptyheaded/timeline.js';
import {
    computeDepthParallaxOffset,
    decodeDepthMapToRgba,
    estimateDepthMapFromPixels,
} from '../src/components/emptyheaded/depthParallaxEngine.js';
import {
    computeLabStatsFromPixels,
    generateColorMatchCubeLut,
} from '../src/components/emptyheaded/colorMatchEngine.js';
import {
    generateEffectVariations,
} from '../src/components/emptyheaded/variationsEngine.js';
import {
    applyPaletteToProject,
    extractHarmonicPaletteFromPixels,
} from '../src/components/emptyheaded/paletteExtractor.js';

import {
    computeAudioBandsTimeline,
    computeAudioLoudnessStats,
    decodeWavPcmFallback,
    detectAudioBpmAndBeats,
    extractWaveformPeaks,
    mixAudioTracksDsp,
    renderOfflineAudioMix,
    sampleAudioBandsAt,
} from '../src/components/emptyheaded/audioEngine.js';

import {
    DEFAULT_FALLBACK_LANG,
    LANG_STORAGE_KEY,
    SUPPORTED_LANGUAGES,
    detectSystemLanguage,
    normalizeLocaleToLang,
    t,
    trLabel,
} from '../src/components/emptyheaded/i18n.js';

import {
    BUG_REPORT_APP_VERSION,
    bugReportEndpoint,
    buildBugReportPayload,
    validateBugReportInput,
} from '../src/components/emptyheaded/bugReportApi.js';
import { setServices } from '../src/config/services.js';
import {
    STEM_DEFINITIONS,
    applyAutoStemAudioModToProject,
    encodeStereoWavBytes,
    separateAudioStems,
} from '../src/components/emptyheaded/stemSeparator.js';
import {
    DEFAULT_PERFORMANCE_PADS,
    commitRecordedAutomationToProject,
    parseMidiMessage,
    simplifyKeyframesRDP,
} from '../src/components/emptyheaded/livePerformance.js';
import {
    CAMERA_AUTOMATABLE_PARAMS,
    normalizeCamera25D,
    projectLayerWithCamera25D,
    resolveCameraAtTime,
} from '../src/components/emptyheaded/camera25d.js';
import {
    LYRIC_STYLES,
    LYRIC_TRANSITIONS,
    evaluateLyricsAtTime,
    parseSubtitlesText,
    serializeCuesToLrc,
    serializeCuesToSrt,
} from '../src/components/emptyheaded/lyricsEngine.js';
import {
    AUDIO_MOD_FALLOFF_MODES,
    AUDIO_MOD_PRESETS,
    bakeAudioModToKeyframes,
    computeAudioModEnvelope,
    eraseKeyframesSpikesInRange,
    evaluateAudioModPro,
    evaluateZonesMultiplierAt,
    normalizeAudioModZones,
    scaleKeyframesPeaksInRange,
    smoothKeyframesRange,
} from '../src/components/emptyheaded/audioModEngine.js';
import {
    AUDIO_TEX_HEIGHT,
    AUDIO_TEX_WIDTH,
    VISUALIZER_MODES,
    computeVisualizerTextureBytes,
    getVisualizerModeIndex,
} from '../src/components/emptyheaded/visualizerEngine.js';
import { isLikelyCaptureCard } from '../src/components/emptyheaded/liveSourceManager.js';

import { layerClipTimes } from '../src/components/emptyheaded/engine.js';
import { EFFECT_BY_TYPE, EFFECT_TYPES, RENAMED_EFFECT_TYPES, canonicalEffectType, newEffect, splitParams } from '../src/components/emptyheaded/effects.js';
import {
    LOOP_FORGER_PRESETS,
    applyForgedLoopToProject,
    findBestLoopPairsFromFrames,
    scoreLoopPair,
} from '../src/components/emptyheaded/loopFinder.js';
import {
    AI_CUTOUT_MODES,
    segmentRgbaBuffer,
} from '../src/components/emptyheaded/aiSegmentation.js';
import {
    evaluateRotoVerticesAtTime,
    upsertRotoKeyframe,
} from '../src/components/emptyheaded/rotoMaskEngine.js';
import {
    HANDHELD_SHAKE_PRESETS,
    computeMatchMoveOffset,
    computeStabilizationTransform,
    evaluateHandheldCameraShake,
} from '../src/components/emptyheaded/motionTracker.js';
import {
    MODEL3D_MATERIALS,
    MODEL3D_PRIMITIVES,
    isModel3DFileName,
    parseModel3DFileBytes,
} from '../src/components/emptyheaded/model3dEngine.js';
import {
    AUTO_CUT_DIVISIONS,
    applyBeatAutoCut,
    extractBeatGrid,
} from '../src/components/emptyheaded/autoCutEngine.js';
import { CANONICAL_LUT_SIZE, base64ToUint8, parseCubeFileText } from '../src/components/emptyheaded/lutParser.js';
import {
    ZONE_MASK_SHAPES,
    VISUAL_SIGNATURE_RECIPES,
    appendVisualSignatureRecipe,
    computeScopeMetrics,
    normalizeZoneMask,
    RENAMED_VISUAL_RECIPES,
    upgradeSavedEffect,
} from '../src/components/emptyheaded/visualRecipes.js';
import {
    EXPORT_CONTAINERS,
    FORMATS,
    FPS_PRESETS,
    RELEASE_EXPORT_PRESETS,
    RELEASE_PRESET_BY_ID,
    resolveOutputFormat,
    resolveOutputFps,
    sanitizeDimension,
    validatePlatformPreset,
} from '../src/components/emptyheaded/exporter.js';
import {
    AUDIO_FX_BY_TYPE,
    AUDIO_FX_CATEGORIES,
    AUDIO_FX_TYPES,
    AUDIO_SIGNATURE_CHAINS,
    RENAMED_AUDIO_CHAINS,
    appendSignatureAudioChain,
    applyAudioEffectsChainDsp,
    canonicalAudioChainId,
    computeEq3ResponseAtFreq,
    computePumpEnvelopeAtPhase,
    getGatePatternSteps,
    newAudioEffect,
    upgradeSavedAudioEffect,
    upgradeSavedAudioEffects,
} from '../src/components/emptyheaded/audioStudioEffects.js';
import { legacyFingerprint } from '../../src/render/legacy-id.js';
import { encodePcmToWavBuffer } from '../src/components/emptyheaded/videoAudioExtractor.js';
import {
    BUILTIN_FONT_OPTIONS,
    TITLE_ANIM_PRESETS,
    parseFontFamilyFromBytes,
} from '../src/components/emptyheaded/fontManager.js';
import {
    MULTI_LAYER_SPLIT_PRESETS,
    SINGLE_LAYER_FRAMING_PRESETS,
    applySplitScreenLayoutToLayers,
} from '../src/components/emptyheaded/splitScreenPresets.js';
import { createGifEncoder, muxAnimatedWebP } from '../src/components/emptyheaded/gifEncoder.js';
import {
    CAPTION_DENSITIES,
    alignLyricsToVocalAudio,
    detectVocalPhrasesAndSyllables,
    prepareVocalMono16k,
    regroupWordsIntoCues,
} from '../src/components/emptyheaded/autoCaptionsEngine.js';
import {
    copyEffectsToClipboard,
    getEffectsFromClipboard,
} from '../src/components/emptyheaded/effectThumbnails.js';
import {
    classifyStudioDroppedFile,
    computeCrc32,
    packKaonaProjectArchiveBytes,
    unpackKaonaProjectArchive,
} from '../src/components/emptyheaded/projectArchive.js';
import {
    SMART_REFRAME_TARGETS,
    smartReframeProject,
} from '../src/components/emptyheaded/smartReframe.js';
import {
    MAX_RECOVERY_SNAPSHOTS,
    clearDraftRecoverySnapshots,
    listDraftRecoverySnapshots,
    loadDraftFromStore,
    resetDraftPersistenceMemoryForTests,
    restoreDraftRecoverySnapshot,
    saveDraftToStore,
} from '../src/components/emptyheaded/draftPersistence.js';
import {
    SAFE_ZONE_BY_ID,
    SAFE_ZONE_PRESETS,
    computeLayerStageBounds,
    hitTestStageLayers,
    normalizeAngleDeg,
    pointInLayerStageBounds,
    snapLayerPosition,
    snapRotationDegrees,
} from '../src/components/emptyheaded/canvasTransformEngine.js';

console.log('=== Kaona Create — Suite de Vérification & Tests ===');

// 1. Legacy project backward compatibility
{
    const loop = 120;
    const legacyLayer = {
        id: 'layer-legacy',
        kind: 'video',
        name: 'clip.mp4',
        visible: true,
        opacity: 0.85,
        blend: 'screen',
    };
    assert.equal(hasLayerTimelineEdits(legacyLayer, loop), false, 'Legacy layer has no timeline edits');
    for (const t of [0, 0.5, 30, 60, 119.9]) {
        const st = layerTemporalState(legacyLayer, t, loop);
        assert.equal(st.visible, true, `Legacy layer visible at t=${t}`);
        assert.equal(st.gain, 1, `Legacy layer gain=1 at t=${t}`);
    }

    const legacyFx = newEffect('bloom', true);
    const def = EFFECT_BY_TYPE.bloom;
    const resolved = resolveEffectAtTime(legacyFx, def, 45, loop, null);
    assert.equal(resolved.active, true, 'Legacy effect active across full loop');
    assert.equal(resolved.effectiveMix, 1, 'Legacy effect mix=1');
    console.log('✓ 1. Rétrocompatibilité des anciens projets /visuals vérifiée (start=0, end=loop, fadeIn=0, fadeOut=0)');
}

// 2. Visual Layer Timeline NLE: placement, Fade-In/Out, Split (S), and X Crossfade
{
    const loop = 60;
    const layer = {
        id: 'layer-1',
        kind: 'video',
        name: 'intro.mp4',
        visible: true,
        opacity: 1,
        timelineStart: 10,
        timelineEnd: 30,
        fadeInSec: 4,
        fadeOutSec: 4,
        fadeCurve: 'linear',
    };

    assert.equal(layerTemporalState(layer, 5, loop).visible, false, 'Hidden before timelineStart');
    assert.equal(layerTemporalState(layer, 35, loop).visible, false, 'Hidden after timelineEnd');

    const midFadeIn = layerTemporalState(layer, 12, loop);
    assert.equal(midFadeIn.visible, true);
    assert.ok(Math.abs(midFadeIn.gain - 0.5) < 1e-6, `Linear fade-in at midpoint should be 0.5, got ${midFadeIn.gain}`);

    const fullMid = layerTemporalState(layer, 20, loop);
    assert.equal(fullMid.gain, 1, 'Full gain in plateau');

    const midFadeOut = layerTemporalState(layer, 28, loop);
    assert.ok(Math.abs(midFadeOut.gain - 0.5) < 1e-6, `Linear fade-out at midpoint should be 0.5, got ${midFadeOut.gain}`);

    // Split at playhead t=20s
    const splitLayer = splitEntityAtTime(layer, 20, loop);
    assert.ok(Array.isArray(splitLayer.segments) && splitLayer.segments.length === 2, 'Layer split into 2 segments at playhead');
    assert.equal(splitLayer.segments[0].start, 10);
    assert.equal(splitLayer.segments[0].end, 20);
    assert.equal(splitLayer.segments[1].start, 20);
    assert.equal(splitLayer.segments[1].end, 30);

    // Create 2s X crossfade at seam
    const xfadeLayer = createSegmentCrossfade(splitLayer, splitLayer.segments[0].id, 2, loop);
    const xfades = computeTrackCrossfades(getLayerSegments(xfadeLayer, loop));
    assert.equal(xfades.length, 1, 'One X crossfade detected between overlapping segments');
    const atSeam = layerTemporalState(xfadeLayer, 20, loop);
    assert.equal(atSeam.visible, true);
    assert.ok(Math.abs(atSeam.gain - 1) < 1e-5, `Sum of linear X-crossfade gains at seam should be 1.0, got ${atSeam.gain}`);

    // Video clip time shift check
    const clipTimes = layerClipTimes(layer, 20, 15, loop);
    assert.ok(Math.abs(clipTimes.head - 5) < 1e-5, `Video clip time at t=15s with start=10s should be 5s, got ${clipTimes.head}`);
    console.log('✓ 2. Pistes des Calques Visuels (Placement, Fondus , Découpe Playhead S, Crossfade X) vérifiées');
}

// 3. Temporal Effect Envelopes & Audio-Reactive Modulation
{
    const loop = 60;
    const def = EFFECT_BY_TYPE.halation;
    const primaryParamKey = def.params[0].key;
    const fx = {
        ...newEffect('halation', true),
        mix: 0.8,
        timelineStart: 5,
        timelineEnd: 15,
        fadeInSec: 2,
        fadeOutSec: 2,
        fadeCurve: 'linear',
        audioMod: {
            enabled: true,
            band: 'bass',
            target: primaryParamKey,
            amount: 0.5,
            threshold: 0.1,
        },
    };

    // Outside temporal range -> inactive
    assert.equal(resolveEffectAtTime(fx, def, 2, loop, { bass: 0.9 }).active, false);
    assert.equal(resolveEffectAtTime(fx, def, 18, loop, { bass: 0.9 }).active, false);

    // At t=6s (halfway through 2s fade-in): temporalWeight = 0.5 -> effectiveMix = 0.8 * 0.5 = 0.4
    const resMidFade = resolveEffectAtTime(fx, def, 6, loop, { bass: 0.9 });
    assert.equal(resMidFade.active, true);
    assert.ok(Math.abs(resMidFade.effectiveMix - 0.4) < 1e-5, `Effective mix at fade midpoint should be 0.4, got ${resMidFade.effectiveMix}`);
    assert.ok(resMidFade.params[primaryParamKey] > fx.params[primaryParamKey], `Audio bass energy boosted effect ${primaryParamKey} parameter`);
    console.log('✓ 3. Enveloppes temporelles d’effets & Réactivité Audio → Shader vérifiées');
}

// 4. Modular Audio Tracks, Equal-Power Crossfade & 48 kHz Stereo Offline Mix
{
    const loop = 10;
    const track = createAudioTrack(0, 'Audio 1');
    const clipA = createAudioClip({ name: 'beatA.wav', duration: 6, start: 0, loop });
    const clipB = createAudioClip({ name: 'beatB.wav', duration: 6, start: 4, loop });
    track.clips = [clipA, clipB]; // Overlap on [4, 6] -> 2s Equal-Power crossfade!

    // At t=5s (midpoint of [4, 6] overlap), Equal-Power crossfade gives cos(pi/4) and sin(pi/4) = sqrt(0.5) ≈ 0.70710678
    const gainA = audioClipGainAt(track, clipA, 5, [track]);
    const gainB = audioClipGainAt(track, clipB, 5, [track]);
    const powerSum = gainA * gainA + gainB * gainB;
    assert.ok(Math.abs(gainA - Math.SQRT1_2) < 1e-5, `Equal-power gain A at midpoint ≈ 0.7071, got ${gainA}`);
    assert.ok(Math.abs(gainB - Math.SQRT1_2) < 1e-5, `Equal-power gain B at midpoint ≈ 0.7071, got ${gainB}`);
    assert.ok(Math.abs(powerSum - 1) < 1e-5, `Equal-power sum of squares = 1.0, got ${powerSum}`);

    // Split audio clip at playhead
    const splitTrack = splitAudioClipAtTime({ ...track, clips: [clipA] }, clipA.id, 3);
    assert.equal(splitTrack.clips.length, 2, 'Audio clip split into 2 clips at t=3s');
    assert.equal(splitTrack.clips[1].offset, 3, 'Second half of split audio clip has offset=3s');

    // Generate synthetic 100 Hz sine wave (Bass) and test offline 48 kHz stereo mixer + band analyzer
    const sampleRate = 48000;
    const frames = sampleRate * 6;
    const chL = new Float32Array(frames);
    const chR = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
        const s = Math.sin((2 * Math.PI * 100 * i) / sampleRate) * 0.8;
        chL[i] = s;
        chR[i] = s;
    }
    const peaks = extractWaveformPeaks({ left: chL, right: chR }, 120);
    assert.equal(peaks.length, 240);
    assert.ok(peaks[61] > 0.75, 'Waveform peaks accurately reflect signal amplitude');

    const decodedMap = new Map([
        [clipA.id, { sampleRate, duration: 6, left: chL, right: chR }],
        [clipB.id, { sampleRate, duration: 6, left: chL, right: chR }],
    ]);
    const projectWithAudio = { loop, audioTracks: [track] };
    assert.equal(hasActiveAudioClips(projectWithAudio), true);

    const mixed = mixAudioTracksDsp(projectWithAudio, decodedMap, sampleRate);
    assert.ok(mixed, '48 kHz stereo mix produced');
    assert.equal(mixed.sampleRate, 48000);
    assert.equal(mixed.left.length, loop * 48000);
    assert.equal(mixed.right.length, loop * 48000);

    const bandsTl = computeAudioBandsTimeline(mixed.left, mixed.right, sampleRate, 60);
    const bandsAt2s = sampleAudioBandsAt(bandsTl, 2, loop);
    assert.ok(bandsAt2s.bass > 0.2, `100 Hz signal detected in Bass band (got ${bandsAt2s.bass})`);
    assert.ok(bandsAt2s.rms > 0.2, `Signal detected in RMS band (got ${bandsAt2s.rms})`);
    console.log('✓ 4. Pistes Audio Modulaires, Forme d’onde, Crossfade Equal-Power (cos/sin) & Mixage 48 kHz Stéréo vérifiés');
}

// 5. Desktop App & Branding Files Check
{
    const root = process.cwd();
    const requiredFiles = [
        'build/orb-master-512.png',
        'build/icon.ico',
        'build/icon.icns',
        'build/icon.png',
        'electron/icon.ico',
        'electron/icon.png',
        'public/app-icon.png',
        'public/kaona-create-icon.png',
        'public/favicon.png',
        'public/favicon.ico',
        'electron/main.cjs',
        'electron/preload.cjs',
        'Lancer Kaona Create.bat',
        'Lancer Kaona Create (Silencieux).vbs',
    ];
    for (const rel of requiredFiles) {
        assert.ok(fs.existsSync(path.join(root, rel)), `Fichier requis manquant : ${rel}`);
    }
    // Verify canonical 512x512 Kaona Suite Orb dimensions (PNG IHDR width=512, height=512)
    for (const pngRel of ['build/orb-master-512.png', 'build/icon.png', 'electron/icon.png', 'public/app-icon.png']) {
        const hdr = fs.readFileSync(path.join(root, pngRel));
        assert.equal(hdr.readUInt32BE(16), 512, `${pngRel} width must be 512px`);
        assert.equal(hdr.readUInt32BE(20), 512, `${pngRel} height must be 512px`);
    }
    console.log('✓ 5. Icônes Kaona Create (.ico, .icns, .png), Electron et lanceurs (.bat, .vbs) vérifiés');
}

// 6. v1.2.0 Pro Suite: Audio Modulation, Keyframes & Courbes, Datamosh/Optical Flow, Fluid & Dust, Color Wheels & .cube 3D LUT
{
    for (const fxType of ['colorWheels', 'datamosh', 'opticalSmear', 'fluidDust']) {
        assert.ok(EFFECT_BY_TYPE[fxType], `Nouvel effet ${fxType} présent dans EFFECT_BY_TYPE`);
    }

    // Keyframes & Courbes d'Automation (Ease S-curve + Hold)
    let fx = newEffect('datamosh', true);
    fx = upsertKeyframe(fx, 'amount', 0, 0.2, 'ease');
    fx = upsertKeyframe(fx, 'amount', 10, 0.8, 'hold');
    fx = upsertKeyframe(fx, 'amount', 20, 0.1, 'linear');
    const def = EFFECT_BY_TYPE.datamosh;
    const resMid = resolveEffectAtTime(fx, def, 5, 30, null);
    assert.ok(Math.abs(resMid.params.amount - 0.5) < 1e-4, `Smooth S-curve midpoint at t=5s should be 0.5, got ${resMid.params.amount}`);
    const resHold = resolveEffectAtTime(fx, def, 15, 30, null);
    assert.ok(Math.abs(resHold.params.amount - 0.8) < 1e-4, `Hold keyframe at t=15s should stay at 0.8, got ${resHold.params.amount}`);

    // Audio Modulation Range Gate (threshold..ceiling) & modes (instant, pulse, accumulate)
    const modInstant = { band: 'bass', target: 'mix', mode: 'instant', threshold: 0.2, ceiling: 0.6, amount: 1 };
    assert.equal(evaluateAudioMod(modInstant, { bass: 0.15 }, 1), 0, 'Below Range Gate threshold -> 0');
    assert.ok(Math.abs(evaluateAudioMod(modInstant, { bass: 0.4 }, 1) - 0.5) < 1e-5, 'Midway in Range Gate [0.2..0.6] at 0.4 -> 0.5');
    assert.equal(evaluateAudioMod(modInstant, { bass: 0.9 }, 1), 1, 'Above Range Gate ceiling -> 1');

    // Layer Keyframes + Audio Modulation resolution
    let layer = { id: 'l-part', kind: 'particles', name: 'Particules', visible: true, opacity: 0.5, scale: 1, rotation: 0, x: 0, y: 0 };
    layer = upsertKeyframe(layer, 'scale', 0, 1, 'linear');
    layer = upsertKeyframe(layer, 'scale', 10, 2, 'linear');
    layer.audioMods = [{ id: 'sk-1', band: 'sub', target: 'opacity', mode: 'instant', threshold: 0.1, ceiling: 0.9, amount: 0.5 }];
    const resolvedLayer = resolveLayerAtTime(layer, 5, 20, { sub: 0.9 });
    assert.ok(Math.abs(resolvedLayer.scale - 1.5) < 1e-4, `Layer scale keyframe at t=5s should be 1.5, got ${resolvedLayer.scale}`);
    assert.ok(Math.abs(resolvedLayer.opacity - 1.0) < 1e-4, `Layer opacity boosted by Audio Modulation Sub to 1.0, got ${resolvedLayer.opacity}`);

    // .cube 3D LUT parser & trilinear resampler (2x2x2 identity cube -> 16x16x16 RGBA8 strip)
    const cubeText = [
        'TITLE "Test Identity 2x2x2"',
        'LUT_3D_SIZE 2',
        '0.0 0.0 0.0',
        '1.0 0.0 0.0',
        '0.0 1.0 0.0',
        '1.0 1.0 0.0',
        '0.0 0.0 1.0',
        '1.0 0.0 1.0',
        '0.0 1.0 1.0',
        '1.0 1.0 1.0',
    ].join('\n');
    const parsedLut = parseCubeFileText(cubeText, 'identity.cube');
    assert.equal(parsedLut.size, CANONICAL_LUT_SIZE);
    const bytes = base64ToUint8(parsedLut.b64);
    assert.equal(bytes.length, CANONICAL_LUT_SIZE * CANONICAL_LUT_SIZE * CANONICAL_LUT_SIZE * 4, 'Canonical 16^3 RGBA8 LUT byte length');
    // First voxel (0,0,0) = black (0,0,0,255), last voxel (15,15,15) = white (255,255,255,255)
    assert.equal(bytes[0], 0);
    assert.equal(bytes[1], 0);
    assert.equal(bytes[2], 0);
    assert.equal(bytes[bytes.length - 4], 255);
    assert.equal(bytes[bytes.length - 3], 255);
    assert.equal(bytes[bytes.length - 2], 255);
    console.log('✓ 6. Suite Pro v1.2.0 (Audio Modulation, Keyframes & Courbes, Datamosh/Optical Flow, Fluid & Dust, Roues Chromatiques & LUT .cube) vérifiée');
}

// 7. Kaona Create v1.3.0 : Kaona Audio Studio Audio FX, Custom Resolution/FPS & PCG 32-bit ihash
{
    // 7a. Custom Resolution & FPS
    assert.equal(sanitizeDimension(1921, 1920), 1922, 'Dimensions are rounded to even integers for hardware encoders');
    assert.equal(sanitizeDimension(50, 1920), 128, 'Minimum dimension is clamped to 128');
    assert.equal(sanitizeDimension(99999, 1920), 4096, 'Maximum dimension is clamped to 4096');

    const customFmt = resolveOutputFormat({ format: 'custom', customWidth: 1440, customHeight: 1800 });
    assert.equal(customFmt.width, 1440);
    assert.equal(customFmt.height, 1800);
    assert.equal(customFmt.id, 'custom');

    const presetFmt = resolveOutputFormat({ format: 'cinema4k' });
    assert.equal(presetFmt.width, 3840);
    assert.equal(presetFmt.height, 1644);
    assert.ok(FORMATS.some((f) => f.id === 'custom'));
    assert.ok(FPS_PRESETS.some((p) => p.fps === 24) && FPS_PRESETS.some((p) => p.fps === 120));
    assert.equal(resolveOutputFps({ fps: 24 }), 24);
    assert.equal(resolveOutputFps({ fps: 90 }), 90);

    // 7b. Kaona Audio Studio Audio Effects & Signature Chains
    assert.equal(AUDIO_FX_CATEGORIES.length, 6, '6 official audio studio categories');
    assert.equal(AUDIO_FX_TYPES.length, 17, '17 official audio studio hardware models');
    assert.equal(AUDIO_SIGNATURE_CHAINS.length, 4, '4 Signature Chains');

    for (const def of AUDIO_FX_TYPES) {
        const inst = newAudioEffect(def.type);
        assert.ok(inst && inst.id && inst.type === def.type, `Audio FX ${def.type} (${def.model}) instantiated`);
        assert.ok(AUDIO_FX_BY_TYPE[def.type]);
    }

    const masterChain = appendSignatureAudioChain([], 'studio-master-glue');
    assert.equal(masterChain.length, 4, 'Studio Master Glue adds EQ-3, VCA-3630, SAT-73, PL-2');
    assert.equal(masterChain[0].type, 'eq3');
    assert.equal(masterChain[3].type, 'limiter');

    // 7b-bis. Renamed signature chains: effects saved with an old chain id still load, under the new
    // id and name. Old ids are kept as fingerprints only (src/render/legacy-id.js): 16 hex digits.
    for (const [key, newId] of Object.entries(RENAMED_AUDIO_CHAINS)) {
        assert.match(key, /^[0-9a-f]{16}$/);
        assert.ok(AUDIO_SIGNATURE_CHAINS.some((c) => c.id === newId), `Renamed chain "${newId}" exists`);
        assert.equal(canonicalAudioChainId(newId), newId);
    }
    assert.equal(RENAMED_AUDIO_CHAINS['6997d3889f73826f'], 'studio-master-glue', 'Old master chain fingerprint maps to the new id');
    // Migration by fingerprint, exercised with a made-up old id (the real ones are not written here).
    const madeUpOldId = 'ancienne-chaine-essai';
    const madeUpTable = { [legacyFingerprint(madeUpOldId)]: 'studio-master-glue' };
    const savedOld = { id: 'afx-eq3-ab12cd', type: 'eq3', enabled: true, mix: 1, params: {}, recipeId: `${madeUpOldId}-x1y2`, recipeName: 'Ancien nom' };
    const migrated = upgradeSavedAudioEffect(savedOld, madeUpTable);
    assert.equal(migrated.recipeId, 'studio-master-glue-x1y2', 'Old chain tag read under the new id');
    assert.equal(migrated.recipeName, 'Studio Master Glue', 'Old chain name replaced by the new one');
    assert.equal(migrated.params, savedOld.params, 'Effect settings kept');
    assert.equal(upgradeSavedAudioEffect(savedOld), savedOld, 'Unknown chain ids are returned unchanged');
    assert.equal(upgradeSavedAudioEffect(masterChain[0]), masterChain[0], 'Current chain effects unchanged');
    assert.equal(upgradeSavedAudioEffects(masterChain), masterChain, 'Unchanged list keeps its identity');
    assert.equal(appendSignatureAudioChain([], 'unknown-chain').length, 0);

    // EQ-3 SVG response curve
    const eqBoostLow = computeEq3ResponseAtFreq({ lowGain: 6, midGain: 0, highGain: -3, midFreq: 1000, lowCut: 20 }, 60);
    assert.ok(eqBoostLow > 4.5, `EQ-3 low shelf boost at 60 Hz should be > +4.5 dB, got ${eqBoostLow}`);

    // PUMP-4 envelope & TG-16 gate steps
    assert.ok(computePumpEnvelopeAtPhase({ depth: 0.9, shape: 0 }, 0.04) < 0.2, 'PUMP-4 ducks at beat attack minimum');
    assert.ok(computePumpEnvelopeAtPhase({ depth: 0.9, shape: 0 }, 0.95) > 0.9, 'PUMP-4 recovers at end of beat');
    assert.equal(getGatePatternSteps(0).length, 16, 'TG-16 has 16 steps');

    // DSP processing of all 17 Audio FX on a stereo buffer
    const sr = 48000;
    const frames = 2400; // 50 ms
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
        const s = Math.sin((2 * Math.PI * 220 * i) / sr) * 0.5;
        left[i] = s;
        right[i] = s;
    }
    const allFx = AUDIO_FX_TYPES.map((d) => newAudioEffect(d.type, true));
    applyAudioEffectsChainDsp(left, right, sr, allFx, frames);
    let finiteOk = true;
    let energy = 0;
    for (let i = 0; i < frames; i++) {
        if (!Number.isFinite(left[i]) || !Number.isFinite(right[i])) finiteOk = false;
        energy += Math.abs(left[i]) + Math.abs(right[i]);
    }
    assert.ok(finiteOk, 'All 17 audio studio FX produce finite stereo samples');
    assert.ok(energy > 1, 'Processed audio signal retains audible energy');

    // Offline mix with track FX + Master Bus FX
    const srcSamples = new Float32Array(sr);
    for (let i = 0; i < sr; i++) srcSamples[i] = Math.sin((2 * Math.PI * 110 * i) / sr) * 0.6;
    const decodedMap = new Map([
        ['clip-fx-test', { sampleRate: sr, duration: 1, left: srcSamples, right: srcSamples }],
    ]);
    const mixRes = mixAudioTracksDsp({
        loop: 1,
        masterGainDb: 1.5,
        masterAudioEffects: masterChain,
        audioTracks: [
            {
                id: 'tr-1',
                name: 'Synth',
                muted: false,
                solo: false,
                gainDb: 0,
                pan: -0.25,
                effects: [newAudioEffect('chorus'), newAudioEffect('pump')],
                clips: [{ id: 'clip-fx-test', start: 0, end: 1, offset: 0, gainDb: 0, speed: 1 }],
            },
        ],
    }, decodedMap, sr);
    assert.equal(mixRes.totalFrames, sr);
    assert.ok(mixRes.left.some((v) => Math.abs(v) > 0.05), 'Mix with track + master FX outputs audio');

    // 7c. Verify engine.js and effects.js use decorrelated PCG ihash(gl_FragCoord.xy, u_frame)
    const stripComments = (s: string) => s.replace(/\/\/.*$/gm, '');
    const engineSrc = stripComments(fs.readFileSync(path.resolve('src/components/emptyheaded/engine.js'), 'utf8'));
    const effectsSrc = stripComments(fs.readFileSync(path.resolve('src/components/emptyheaded/effects.js'), 'utf8'));
    assert.ok(!engineSrc.includes('hash(gl_FragCoord.xy + u_frame)'), 'engine.js uses decorrelated PCG ihash');
    assert.ok(!effectsSrc.includes('hash(gl_FragCoord.xy + u_frame)'), 'effects.js uses decorrelated PCG ihash');
    assert.ok(engineSrc.includes('ihash(gl_FragCoord.xy, u_frame)'), 'engine.js PRESENT_FRAG uses ihash');

    console.log('✓ 7. Kaona Create v1.3.0 (Audio FX du studio, Résolution/FPS sur-mesure & PCG ihash sans vagues) vérifié');
}

// 8. Kaona Create v1.4.0 : Auto-BPM & Transients, Ghost Trigger Multi-Track Audio Modulation, Zone Masks, Scopes Pro & Recettes Visuelles
{
    // 8a. Auto-BPM & Transient Beat Detection on a synthetic 120 BPM kick track (2 beats/sec = every 0.5s)
    const sr = 48000;
    const dur = 6;
    const total = sr * dur;
    const kickL = new Float32Array(total);
    const kickR = new Float32Array(total);
    for (let beat = 0; beat < 12; beat++) {
        const startIdx = Math.floor(beat * 0.5 * sr);
        for (let i = 0; i < Math.floor(0.08 * sr) && startIdx + i < total; i++) {
            const env = Math.exp(-i / (0.018 * sr));
            const s = Math.sin((2 * Math.PI * 65 * i) / sr) * env * 0.95;
            kickL[startIdx + i] = s;
            kickR[startIdx + i] = s;
        }
    }
    const bpmInfo = detectAudioBpmAndBeats({ sampleRate: sr, duration: dur, left: kickL, right: kickR });
    assert.ok(Math.abs(bpmInfo.bpm - 120) <= 2, `Expected ~120 BPM on 0.5s kick train, got ${bpmInfo.bpm}`);
    assert.ok(bpmInfo.beats.length >= 6, `Expected transient beat markers, got ${bpmInfo.beats.length}`);

    // 8b. Ghost Trigger track (silent in Master mix, active in per-track Audio Modulation)
    const ghostTrack = {
        id: 'tr-ghost-kick',
        name: 'Kick Trigger',
        muted: false,
        solo: false,
        ghostTrigger: true,
        gainDb: 0,
        pan: 0,
        clips: [{ id: 'clip-kick', start: 0, end: dur, offset: 0, gainDb: 0, speed: 1 }],
    };
    assert.equal(isAudioTrackAudible(ghostTrack, [ghostTrack]), false, 'Ghost Trigger track is silent in Master output');
    const ghostProject = { loop: dur, audioTracks: [ghostTrack] };
    assert.equal(hasActiveAudioClips(ghostProject), false, 'No audible Master clips when only Ghost Trigger exists');
    assert.equal(hasActiveAudioOrTriggerClips(ghostProject), true, 'hasActiveAudioOrTriggerClips detects Ghost Trigger track');

    const decodedGhostMap = new Map([
        ['clip-kick', { sampleRate: sr, duration: dur, left: kickL, right: kickR }],
    ]);
    const ghostBandsTl = computeAudioBandsTimeline(ghostProject, decodedGhostMap, dur, 60);
    assert.ok(ghostBandsTl.byTrack['tr-ghost-kick'], 'Per-track spectral timeline computed for Ghost Trigger track');
    const sampledAtBeat = sampleAudioBandsAt(ghostBandsTl, 0.52, dur);
    assert.equal(sampledAtBeat.bass, 0, 'Master bass is 0 because Ghost Trigger is not routed to Master');
    assert.ok(sampledAtBeat.byTrack['tr-ghost-kick'].bass > 0.15, 'Ghost Trigger track bass energy is > 0.15 on kick impact');

    const modFromGhost = {
        band: 'bass',
        source: 'tr-ghost-kick',
        target: 'mix',
        mode: 'instant',
        threshold: 0.05,
        ceiling: 0.8,
        amount: 1,
    };
    const modVal = evaluateAudioMod(modFromGhost, 0.52, sampledAtBeat);
    assert.ok(modVal > 0.1, `Audio modulator driven by Ghost Trigger track outputs ${modVal}`);

    // 8c. Zone Masks (spatial & luminance masks)
    assert.equal(ZONE_MASK_SHAPES.length, 5, '5 Zone Mask shapes (off, ellipse, linear, band, luma)');
    const pw = normalizeZoneMask({ shape: 'ellipse', x: 0.35, y: 0.65, radiusX: 0.4, radiusY: 0.25, feather: 0.2, invert: true });
    assert.equal(pw.enabled, true);
    assert.equal(pw.shape, 'ellipse');
    assert.equal(pw.invert, true);
    const engineCode = fs.readFileSync(path.resolve('src/components/emptyheaded/engine.js'), 'utf8');
    assert.ok(engineCode.includes('MASK_FRAG') && engineCode.includes('sampleScopePixels'), 'engine.js includes MASK_FRAG and sampleScopePixels');

    // 8d. Visual Signature Recipes
    assert.equal(VISUAL_SIGNATURE_RECIPES.length, 10, '10 curated Visual Signature Recipes');
    const vhsStack = appendVisualSignatureRecipe([], 'analog-vhs-tape');
    assert.ok(vhsStack.length >= 3, 'Analog VHS Tape recipe appends shader stack');
    assert.equal(RENAMED_VISUAL_RECIPES['41bc449f173f9c3f'], 'analog-vhs-tape', 'Old VHS recipe fingerprint maps to the new id');

    // 8e. Scopes Pro (RGB Parade + Luma Histogram + Audio Loudness LUFS/True Peak/Phase)
    const testPixels = new Uint8Array(16 * 8 * 4);
    for (let i = 0; i < testPixels.length; i += 4) {
        testPixels[i] = 200;     // R
        testPixels[i + 1] = 120; // G
        testPixels[i + 2] = 60;  // B
        testPixels[i + 3] = 255; // A
    }
    const scopeMetrics = computeScopeMetrics(testPixels, 16, 8);
    assert.ok(scopeMetrics, 'computeScopeMetrics returns parade & luma histogram');
    assert.equal(scopeMetrics.cols, 16);
    assert.equal(scopeMetrics.rows, 8);
    assert.ok(Math.abs(scopeMetrics.avgLuma - 0.517) < 0.05, `Expected avgLuma ~0.52, got ${scopeMetrics.avgLuma}`);

    const loudness = computeAudioLoudnessStats(kickL, kickR);
    assert.ok(Number.isFinite(loudness.lufs), 'LUFS loudness is finite');
    assert.ok(loudness.truePeakDb > -3 && loudness.truePeakDb <= 0, `True Peak dBFS around -0.4 dB, got ${loudness.truePeakDb}`);
    assert.ok(loudness.correlation > 0.99, `Mono-compatible kick has stereo phase correlation ~1.0, got ${loudness.correlation}`);

    console.log('✓ 8. Kaona Create v1.4.0 (Auto-BPM & Transients, Ghost Trigger Audio Modulation, Zone Masks, Scopes Pro & Recettes Visuelles) vérifié');
}

// ============================================================================
// 9. KAONA CREATE v1.5.0 : MULTILINGUAL I18N (14 LANGS + NSIS INSTALLER LCID),
//    RECIPE PARAM INTEGRITY, OFFLINE GHOST-TRIGGER MIX & ENGINE FIXES
// ============================================================================
{
    // 9a. Multilingual i18n (English base fallback + 14 languages + NSIS LCID auto-detection)
    assert.equal(DEFAULT_FALLBACK_LANG, 'en', 'Base software fallback language is English (en)');
    assert.equal(SUPPORTED_LANGUAGES.length, 15, '15 official Kaona Suite languages supported');
    assert.equal(normalizeLocaleToLang('1033'), 'en');
    assert.equal(normalizeLocaleToLang('1036'), 'fr');
    assert.equal(normalizeLocaleToLang('1041'), 'ja');
    assert.equal(normalizeLocaleToLang('2052'), 'zh');
    assert.equal(normalizeLocaleToLang('1031'), 'de');
    assert.equal(normalizeLocaleToLang('pt-BR'), 'pt');

    // Installer language takes priority over OS / browser language; unknown falls back to 'en'
    assert.equal(
        detectSystemLanguage({ installerLocale: '1036', osLocale: 'en-US', navigatorLanguage: 'es-ES' }),
        'fr',
        'NSIS installer language (1036 -> fr) takes priority over OS locale',
    );
    assert.equal(
        detectSystemLanguage({ installerLocale: '', osLocale: 'ja-JP', navigatorLanguage: 'en-US' }),
        'ja',
        'OS locale used when installer locale is absent',
    );
    assert.equal(
        detectSystemLanguage({ installerLocale: '', osLocale: 'xx-YY', navigatorLanguage: '' }),
        'en',
        'Unrecognized locale falls back cleanly to English (en)',
    );

    for (const langMeta of SUPPORTED_LANGUAGES) {
        const exportLabel = t('transport.export', {}, langMeta.code);
        assert.ok(typeof exportLabel === 'string' && exportLabel.length > 0, `Missing transport.export in ${langMeta.code}`);
        const langSettingLabel = t('settings.languageTitle', {}, langMeta.code);
        assert.ok(typeof langSettingLabel === 'string' && langSettingLabel.length > 0, `Missing settings.languageTitle in ${langMeta.code}`);
    }
    assert.equal(trLabel('Roues Chromatiques & LUT', 'en'), 'Color Wheels & 3D LUT');
    assert.equal(trLabel('Roues Chromatiques & LUT', 'fr'), 'Roues Chromatiques & LUT');
    assert.equal(trLabel('Particules GPU · Fluid & Dust', 'en'), 'GPU Particles · Fluid & Dust');

    // 9b. Every effect & param key in VISUAL_SIGNATURE_RECIPES exists in EFFECT_BY_TYPE
    for (const rec of VISUAL_SIGNATURE_RECIPES) {
        for (const item of rec.effects) {
            const def = EFFECT_BY_TYPE[item.type];
            assert.ok(def, `Recipe ${rec.id} references unknown effect type ${item.type}`);
            const validParamKeys = new Set(def.params.map((p) => p.key));
            for (const pk of Object.keys(item.params || {})) {
                assert.ok(validParamKeys.has(pk), `Recipe ${rec.id} effect ${item.type} uses invalid param key "${pk}"`);
            }
        }
    }

    // 9c. Offline audio mix computes Ghost Trigger `byTrack` spectral timeline even when Master is silent
    const sr = 24000;
    const dur = 2.0;
    const kickBuf = new Float32Array(sr * dur);
    for (let n = 0; n < sr * 0.2; n++) {
        kickBuf[Math.floor(0.5 * sr) + n] = Math.sin(2 * Math.PI * 55 * (n / sr)) * 0.9;
    }
    const ghostOnlyProj = {
        loop: dur,
        audioTracks: [{
            id: 'ghost-tr',
            name: 'Kick Trigger',
            routing: 'trigger',
            clips: [{ id: 'c1', start: 0, end: dur, offset: 0, gainDb: 0, speed: 1 }],
        }],
    };
    const mixOut = await renderOfflineAudioMix(
        ghostOnlyProj,
        new Map([['c1', { sampleRate: sr, duration: dur, left: kickBuf, right: kickBuf }]]),
        sr,
    );
    assert.ok(mixOut.bandsTimeline?.byTrack?.['ghost-tr'], 'renderOfflineAudioMix preserves Ghost Trigger byTrack bands');
    const sampled = sampleAudioBandsAt(mixOut.bandsTimeline, 0.55, dur);
    assert.ok(sampled.byTrack['ghost-tr'].bass > 0.1, 'Offline export Ghost Trigger bass band > 0.1 on transient');

    // 9d. Zone Mask shader radius & NSIS multilingual installer script checks
    const engineSrc = fs.readFileSync(path.resolve('src/components/emptyheaded/engine.js'), 'utf8');
    assert.ok(engineSrc.includes('u_maskRadius * 0.5'), 'Zone Mask MASK_FRAG converts diameter to half-extent radius');
    const nsisBuilderSrc = fs.readFileSync(path.resolve('scripts/build-windows-installer.mjs'), 'utf8');
    assert.ok(nsisBuilderSrc.includes('MUI_LANGDLL_DISPLAY') && nsisBuilderSrc.includes('installer-lang.txt'), 'NSIS installer persists chosen installation language');

    console.log('✓ 9. Kaona Create v1.5.0 (i18n 15 langues + NSIS auto-detect, intégrité Recettes, Ghost Trigger Offline & Ergonomie) vérifié');
}

// ============================================================================
// 10. KAONA CREATE v1.6.0 : SYNTHÉTISEURS GPU SANS MÉDIA, TRANSITIONS NLE GPU,
//     SÉPARATION STFT LOCALE 4 STEMS, LIVE PERFORMANCE MIDI/RDP & BUG REPORT KAONAIA
// ============================================================================
{
    // 10a. Kaona Suite Transverse Standards: 15 official languages + `kaona:locale` + Bug Report relay security
    const expected15Codes = ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv', 'ja', 'ko', 'zh'];
    assert.deepEqual(
        SUPPORTED_LANGUAGES.map((l) => l.code),
        expected15Codes,
        'Exact 15 official Kaona Suite languages in order',
    );
    assert.equal(LANG_STORAGE_KEY, 'kaona:locale', 'Language preference stored under canonical kaona:locale key');
    assert.equal(normalizeLocaleToLang('1053'), 'sv', 'Windows Swedish LCID 1053 maps to sv');
    assert.equal(normalizeLocaleToLang('sv-SE'), 'sv', 'BCP-47 sv-SE maps to sv');
    for (const langMeta of SUPPORTED_LANGUAGES) {
        const bugLabel = t('window.reportBug', {}, langMeta.code);
        assert.ok(typeof bugLabel === 'string' && bugLabel.length > 0, `Missing window.reportBug in ${langMeta.code}`);
    }

    setServices({ os: '' });
    assert.equal(bugReportEndpoint(), '', 'Sans relais configuré, aucune adresse (le rapport n’est pas envoyé)');
    setServices({ os: 'https://os.example.com' });
    assert.equal(bugReportEndpoint(), 'https://os.example.com/api/kaona-os/bug-report');
    assert.equal(validateBugReportInput({ category: 'bug', message: 'short' }).ok, false, 'Rejects < 8 char bug messages');
    assert.equal(validateBugReportInput({ category: 'bug', message: 'Problème d’affichage reproductible sur calque.' }).ok, true);
    const builtBug = buildBugReportPayload({
        category: 'ui',
        message: 'Petit décalage visuel testé avec succès.',
        contact: '@exemple',
        locale: 'fr',
        version: '1.6.0',
    });
    assert.equal(builtBug.ok, true);
    assert.equal(builtBug.payload?.app, 'Kaona Create');
    assert.equal(builtBug.payload?.version, '1.6.0');
    assert.equal(builtBug.payload?.category, 'ui');

    // Security check: zero raw Discord webhook URLs anywhere in src/ or electron/
    const scanForDiscordWebhook = (dirPath: string): string[] => {
        const hits: string[] = [];
        for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
            const full = path.join(dirPath, entry.name);
            if (entry.isDirectory()) {
                hits.push(...scanForDiscordWebhook(full));
            } else if (/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(entry.name)) {
                const txt = fs.readFileSync(full, 'utf8');
                if (/discord(?:app)?\.com\/api\/webhooks/i.test(txt)) hits.push(full);
            }
        }
        return hits;
    };
    assert.deepEqual(
        [...scanForDiscordWebhook(path.resolve('src')), ...scanForDiscordWebhook(path.resolve('electron'))],
        [],
        'Zero raw Discord webhook URLs embedded in client/Electron code',
    );

    // 10b. Media-Free GPU Procedural Generators (10 modes) & Export Worker compatibility
    assert.equal(GENERATOR_MODES.length, 10, '10 procedural GPU synthesizer modes available');
    assert.equal(getGeneratorModeIndex('plasma'), 0);
    assert.equal(getGeneratorModeIndex('kineticType'), 3);
    assert.equal(getGeneratorModeIndex('voronoiCaustics'), 5);
    const engineCode = fs.readFileSync(path.resolve('src/components/emptyheaded/engine.js'), 'utf8');
    assert.ok(engineCode.includes('u_kind == 4') && engineCode.includes('u_genParams'), 'engine.js implements u_kind == 4 GPU procedural synthesizer');
    const workerCode = fs.readFileSync(path.resolve('src/components/emptyheaded/export.worker.js'), 'utf8');
    assert.ok(workerCode.includes("layer.kind === 'generator'"), 'export.worker.js skips media file decoding for procedural generator layers');

    // 10c. GPU NLE Transitions (8 modes) & 1-Click Auto-Sequence Arranger
    assert.equal(TRANSITION_TYPES.length, 8, '8 NLE transition types (dissolve + 7 GPU shaders)');
    assert.equal(getTransitionTypeIndex('dissolve'), 0);
    assert.equal(getTransitionTypeIndex('whipPan'), 1);
    assert.equal(getTransitionTypeIndex('prismWipe'), 7);
    assert.ok(engineCode.includes('TRANSITION_FRAG') && engineCode.includes('progs.transition'), 'engine.js compiles TRANSITION_FRAG program');

    const seqLayers = autoSequenceLayers([
        { id: 'l1', kind: 'video', visible: true, opacity: 1 },
        { id: 'l2', kind: 'generator', visible: true, opacity: 1 },
        { id: 'l3', kind: 'image', visible: true, opacity: 1 },
    ], 30, { overlapSec: 1.5, transitionType: 'whipPan' });
    assert.equal(seqLayers.length, 3);
    assert.equal(seqLayers[0].timelineStart, 0);
    assert.ok(seqLayers[1].timelineStart < seqLayers[0].timelineEnd, 'Auto-sequenced layers overlap smoothly');
    assert.equal(seqLayers[1].transitionIn, 'whipPan');
    const midTransT = seqLayers[1].timelineStart + 0.5;
    const tState = layerTemporalState(seqLayers[1], midTransT, 30);
    assert.equal(tState.transitionType, 'whipPan', 'layerTemporalState reports active GPU transitionType');
    assert.ok(tState.transitionProgress > 0 && tState.transitionProgress < 1, 'transitionProgress interpolates smoothly inside fadeInSec');

    // 10d. Local Offline STFT 4-Stem Separator (Kick, Drums, Bass, Vocals)
    assert.equal(STEM_DEFINITIONS.length, 4, '4 Ghost Trigger stem definitions');
    const sr = 24000;
    const durSec = 2.4;
    const totalN = Math.round(sr * durSec);
    const mixL = new Float32Array(totalN);
    const mixR = new Float32Array(totalN);
    // Inject 4 punchy 58 Hz kick transients every 0.5s + continuous 440 Hz center vocal sine
    for (let i = 0; i < totalN; i++) {
        const tSec = i / sr;
        const beatPhase = tSec % 0.5;
        const kickEnv = beatPhase < 0.085 ? Math.exp(-beatPhase * 38) : 0;
        const kickSig = Math.sin(2 * Math.PI * 58 * tSec) * kickEnv * 0.85;
        const vocalSig = Math.sin(2 * Math.PI * 440 * tSec) * 0.35;
        mixL[i] = kickSig + vocalSig;
        mixR[i] = kickSig + vocalSig;
    }
    const stems = await separateAudioStems(
        { left: mixL, right: mixR, sampleRate: sr, duration: durSec },
        { yieldChunks: false },
    );
    assert.ok(stems.kick && stems.drums && stems.bass && stems.vocals, 'All 4 stereo stems produced');
    assert.ok(stems.kick.rms > 0.01, `Kick stem captures low percussive transients (rms=${stems.kick.rms})`);
    assert.ok(stems.vocals.rms > stems.drums.rms, `Sustained 440 Hz center tone routes predominantly to vocals (${stems.vocals.rms}) over drums (${stems.drums.rms})`);

    const wavBytes = encodeStereoWavBytes(stems.kick.left, stems.kick.right, sr);
    const decodedWav = decodeWavPcmFallback(wavBytes.buffer);
    assert.equal(decodedWav.sampleRate, sr, 'Encoded stem WAV preserves sampleRate');
    assert.equal(decodedWav.length, totalN, 'Encoded stem WAV preserves exact sample count');

    const routedProj = applyAutoStemAudioModToProject(
        { loop: 30, layers: [], effects: [] },
        { kick: 'tr-k', drums: 'tr-d', bass: 'tr-b', vocals: 'tr-v' },
        newEffect,
    );
    assert.equal(routedProj.effects.length, 4, 'Auto-Mapper creates 4 Audio Modulation visual effects');
    for (const fx of routedProj.effects) {
        assert.ok(EFFECT_BY_TYPE[fx.type], `Auto-mapped effect ${fx.type} exists in EFFECT_BY_TYPE`);
    }

    // 10e. Live Performance Pads, WebMIDI Parser & Ramer-Douglas-Peucker Keyframe Recorder
    assert.equal(DEFAULT_PERFORMANCE_PADS.length, 8, '8 Live Performance punch-in FX pads');
    for (const pad of DEFAULT_PERFORMANCE_PADS) {
        assert.ok(EFFECT_BY_TYPE[pad.effectType], `Performance pad ${pad.pad} references valid effect "${pad.effectType}"`);
    }
    const midiNoteOn = parseMidiMessage(new Uint8Array([0x90, 36, 100]));
    assert.equal(midiNoteOn?.kind, 'note');
    assert.equal(midiNoteOn?.pressed, true);
    const midiCc = parseMidiMessage(new Uint8Array([0xb0, 74, 64]));
    assert.equal(midiCc?.kind, 'cc');
    assert.ok(Math.abs((midiCc?.normalized || 0) - 64 / 127) < 1e-6);

    const denseSamples = [];
    for (let i = 0; i <= 150; i++) {
        const tS = (i / 150) * 5.0;
        denseSamples.push({ t: tS, value: 0.5 + 0.45 * Math.sin(tS * Math.PI * 0.8) });
    }
    const rdpKfs = simplifyKeyframesRDP(denseSamples, { epsilon: 0.02, valueSpan: 1 });
    assert.ok(rdpKfs.length >= 3 && rdpKfs.length <= 24, `RDP simplified 151 samples down to ${rdpKfs.length} clean keyframes`);

    const fxForOverdub = upsertKeyframe(newEffect('zoom', true), 'mix', 18.0, 0.77, 'ease', 30);
    const recMap = new Map([
        [`fx:${fxForOverdub.id}:mix`, { isPad: false, samples: denseSamples }],
    ]);
    const overdubbed = commitRecordedAutomationToProject(
        { loop: 30, layers: [], effects: [fxForOverdub] },
        recMap,
        EFFECT_BY_TYPE,
    );
    assert.equal(overdubbed.committedCount, 1);
    const finalKfs = overdubbed.project.effects[0].keyframes.mix;
    assert.ok(finalKfs.some((k: { t: number; v: number }) => Math.abs(k.t - 18.0) < 0.01 && Math.abs(k.v - 0.77) < 0.01), 'Keyframes outside overdub window [0..5s] are preserved intact');

    console.log('✓ 10. Kaona Create v1.6.0 (15 langues + Bug Report sécurisé, Synthés GPU, Transitions GPU, Stems STFT & Live MIDI/RDP) vérifié');
}

// ============================================================================
// 11. Kaona Create v1.7.0 — Caméra 2.5D & Bokeh DOF, Paroles Cinétiques (.SRT/.LRC),
//     Track Mattes & Chroma Key Pro, Audio Visualizer GPU, Sources Live & Speed Ramps
// ============================================================================
{
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
    assert.equal(pkg.version, '1.11.0', 'package.json version must be 1.11.0');

    // 11a. 15 Official Languages all cover v1.7.0 UI keys
    const v17Keys = [
        'camera.btn',
        'camera.title',
        'camera.zDepth',
        'layers.addLyrics',
        'layers.addVisualizer',
        'layers.addLive',
        'matte.label',
        'chroma.label',
        'speed.reverse',
        'speed.opticalFlow',
        'speed.rampPresets',
    ];
    for (const lang of SUPPORTED_LANGUAGES) {
        for (const k of v17Keys) {
            const val = t(k, undefined, lang.code);
            assert.ok(typeof val === 'string' && val.length > 0 && val !== k, `Missing v1.7.0 i18n key "${k}" in ${lang.code}`);
        }
    }

    // 11b. Virtual 2.5D Multiplane Camera, Z-Parallax & Vogel Bokeh DOF Circle of Confusion
    assert.ok(CAMERA_AUTOMATABLE_PARAMS.length >= 6, 'Camera exposes automatable parameters');
    const camCfg = normalizeCamera25D({
        enabled: true,
        x: 0.4,
        y: -0.2,
        zoom: 1.5,
        roll: 12,
        focusZ: -0.3,
        dofStrength: 0.8,
        parallaxStrength: 1.0,
    });
    const resolvedCam = resolveCameraAtTime(camCfg, 2.5, 16, { bass: 0.5 });
    assert.equal(resolvedCam.enabled, true);

    const fgLayer = { id: 'fg', x: 0, y: 0, scale: 1, rotation: 0, zDepth: -0.3 }; // On focal plane!
    const bgLayer = { id: 'bg', x: 0, y: 0, scale: 1, rotation: 0, zDepth: 0.7 };  // Far behind focal plane!
    const projFg = projectLayerWithCamera25D(fgLayer, resolvedCam);
    const projBg = projectLayerWithCamera25D(bgLayer, resolvedCam);
    assert.ok(projFg.scale > projBg.scale, `Foreground plane (z=-0.3 -> scale ${projFg.scale}) magnifies more than background plane (z=+0.7 -> scale ${projBg.scale})`);
    assert.ok(Math.abs(projFg.x) > Math.abs(projBg.x), 'Foreground plane shifts with stronger parallax than far plane');
    assert.ok(projFg.cocRadiusPx < 0.05, `Focal plane layer has near-zero Bokeh CoC (${projFg.cocRadiusPx})`);
    assert.ok(projBg.cocRadiusPx > 10, `Out-of-focus far layer receives strong Bokeh CoC blur (${projBg.cocRadiusPx}px)`);

    // 11c. Kinetic Lyrics & Subtitles Engine (.SRT, .VTT, .LRC word-level tags, raw lines & .SRT export)
    assert.equal(LYRIC_STYLES.length, 9, '9 Kinetic & Lyric motion styles');
    assert.equal(LYRIC_TRANSITIONS.length, 5, '5 Kinetic Lyric entry transitions');

    const sampleSrt = [
        '1',
        '00:00:01,000 --> 00:00:03,500',
        'Première ligne cinétique',
        '',
        '2',
        '00:00:04,000 --> 00:00:07,250',
        'Deuxième ligne sur le drop',
    ].join('\n');
    const parsedSrt = parseSubtitlesText(sampleSrt, 12);
    assert.equal(parsedSrt.length, 2, 'Parsed 2 cues from .SRT');
    assert.equal(parsedSrt[0].start, 1.0);
    assert.equal(parsedSrt[1].end, 7.25);

    const roundTripSrt = serializeCuesToSrt(parsedSrt);
    assert.ok(roundTripSrt.includes('00:00:01,000 --> 00:00:03,500'), 'SRT serializer formats timestamps accurately');

    const sampleLrc = '[00:02.00]<00:02.00>Kaona <00:02.80>Create <00:03.60>Live\n[00:05.00]Next verse';
    const parsedLrc = parseSubtitlesText(sampleLrc, 10);
    assert.equal(parsedLrc.length, 2, 'Parsed .LRC cues');
    assert.equal(parsedLrc[0].words.length, 3, 'Extracted 3 word-level karaoke timestamps from enhanced .LRC');
    const evalLyr = evaluateLyricsAtTime(parsedLrc, 3.0);
    assert.equal(evalLyr?.activeWordIndex, 1, 'Word #1 ("Create") is active at t=3.0s');

    // 11d. Dedicated GPU Audio Visualizer & 1024-pt Hann FFT + Zero-Crossing Waveform Texture
    assert.equal(VISUALIZER_MODES.length, 6, '6 GPU Visualizer modes');
    assert.equal(getVisualizerModeIndex('radialVinyl'), 3, 'radialVinyl maps to shader mode 3');
    assert.equal(getVisualizerModeIndex('spotifyCanvas'), 4, 'spotifyCanvas maps to shader mode 4');

    const visSr = 48000;
    const visLen = visSr * 2;
    const toneL = new Float32Array(visLen);
    const toneR = new Float32Array(visLen);
    for (let i = 0; i < visLen; i++) {
        toneL[i] = Math.sin((2 * Math.PI * 440 * i) / visSr) * 0.8;
        toneR[i] = Math.cos((2 * Math.PI * 440 * i) / visSr) * 0.8;
    }
    const visBytes = computeVisualizerTextureBytes({ left: toneL, right: toneR, sampleRate: visSr, t: 1.0 });
    assert.equal(visBytes.length, AUDIO_TEX_WIDTH * AUDIO_TEX_HEIGHT * 4, 'Visualizer RGBA8 texture is 256x2x4 = 2048 bytes');
    let maxSpecBin = 0;
    for (let x = 0; x < AUDIO_TEX_WIDTH; x++) {
        if (visBytes[x * 4] > maxSpecBin) maxSpecBin = visBytes[x * 4];
    }
    assert.ok(maxSpecBin > 120, `440 Hz sine produces strong FFT peak in row 0 (max=${maxSpecBin})`);

    // 11e. Track Mattes, Chroma Key Pro, Live Capture Detection & Time-Remapping / Reverse / Optical Flow
    assert.equal(TRACK_MATTE_MODES.length, 5, '5 Track Matte modes (none, alpha, alphaInverted, luma, lumaInverted)');
    assert.equal(getTrackMatteModeIndex('alpha'), 1);
    assert.equal(getTrackMatteModeIndex('lumaInverted'), 4);
    assert.equal(isLikelyCaptureCard('Elgato Cam Link 4K'), true, 'Detects HDMI capture card labels');
    assert.equal(isLikelyCaptureCard('Integrated Webcam'), false);

    assert.equal(SPEED_RAMP_PRESETS.length, 4, '4 Speed Ramp presets available');
    const rampedLayer = applySpeedRampPreset({ id: 'v1', kind: 'video', speed: 1, fitLoop: false }, 'slowMoValley', 10);
    assert.ok((rampedLayer.keyframes?.speed?.length || 0) >= 4, 'Speed Ramp preset generates speed keyframes');
    const phaseMid = integrateLayerSpeed(rampedLayer, 0, 5, 1);
    const phaseEnd = integrateLayerSpeed(rampedLayer, 0, 10, 1);
    assert.ok(phaseEnd > phaseMid && phaseMid > 0, `Simpson speed integration advances monotonically (${phaseMid.toFixed(2)}s -> ${phaseEnd.toFixed(2)}s)`);

    // Reverse + Optical Flow sub-frame interpolation in layerClipTimes
    const revFlowLayer = {
        id: 'vf',
        kind: 'video',
        speed: 0.25,
        fitLoop: false,
        reverse: true,
        opticalFlow: true,
        opticalFlowStrength: 1.0,
        mode: 'loop',
    };
    const clipA = layerClipTimes(revFlowLayer, 8.0, 1.05, 10.0);
    const clipB = layerClipTimes(revFlowLayer, 8.0, 2.05, 10.0);
    assert.ok(clipB.head < clipA.head, `Reverse playback moves clip head backward (${clipA.head.toFixed(3)} -> ${clipB.head.toFixed(3)})`);
    assert.ok(clipA.tail !== null && clipA.optFlow > 0, 'Optical Flow provides adjacent frame tail and positive optFlow weight');

    const engineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/engine.js'), 'utf8');
    assert.ok(engineSrc.includes('u_optFlow') && engineSrc.includes('u_chromaOn') && engineSrc.includes('u_audioTex'), 'engine.js includes Optical Flow, Chroma Key Pro & Audio Visualizer shaders');

    console.log('✓ 11. Kaona Create v1.7.0 (Caméra 2.5D & Bokeh, Paroles .SRT/.LRC, Track Mattes & Chroma Key Pro, Visualizer GPU, Live Sources & Speed Ramps Optical Flow) vérifié');
}

// ============================================================================
// 12. Kaona Create v1.8.0 — Forgeur de Boucles Parfaites (Spotify Canvas),
//     CRT/VHS Chaleureux, Voile de diffusion, Plexus Eco-GPU, Shaders Scène/Néon,
//     Liquid Light Show & Aurora Mesh, Détourage IA & Roto, Tracker/Stabilisation,
//     Objets 3D (.GLB/.OBJ) & Baguette Magique Auto-Cut
// ============================================================================
{
    // 12a. All 80 GPU Shaders & 13 New Creation Shaders (Uniform Limits & GLSL Signature)
    assert.equal(EFFECT_TYPES.length, 80, '80 total WebGL2 GPU visual effects');
    const v18Shaders = [
        'diffusionVeil',
        'crtTube',
        'crtWarmTube',
        'vhsComposite',
        'camcorder90s',
        'constellationPlexus',
        'pixelSort',
        'heatHaze',
        'brokenGlass',
        'tileTimeOffset',
        'liquidChrome',
        'warmBulbWall',
        'colorPass',
    ];
    for (const type of v18Shaders) {
        const def = EFFECT_BY_TYPE[type];
        assert.ok(def, `v1.8.0 shader "${type}" is registered in EFFECT_BY_TYPE`);
        assert.ok(def.glsl.includes('vec4 effect(vec2 uv)'), `Shader "${type}" defines vec4 effect(vec2 uv)`);
        const fx = newEffect(type, true);
        const { nums, cols } = splitParams(def, fx.params);
        assert.ok(nums.length <= 8, `Shader "${type}" respects WebGL uniform limit nums <= 8 (got ${nums.length})`);
        assert.ok(cols.length <= 4, `Shader "${type}" respects WebGL uniform limit cols <= 4 (got ${cols.length})`);
    }

    // 12b. Signature Visual Recipes (including diffusion veil & wide glow, CRT tube & VHS, Liquid Chrome)
    for (const recipeId of ['cinema-diffusion-halation', 'crt-tube-90s-warm', 'liquid-chrome-prism', 'club-stage-vj', 'neon-tunnel-fest']) {
        const stack = appendVisualSignatureRecipe([], recipeId);
        assert.ok(stack.length >= 2, `Signature recipe "${recipeId}" appends ${stack.length} valid GPU effects`);
    }

    // 12b-bis. Renamed effect types & signature recipes: saved projects, drafts and user recipes still load.
    // Old ids are kept as fingerprints only (src/render/legacy-id.js): keys are 16 hex digits.
    for (const [key, newType] of Object.entries(RENAMED_EFFECT_TYPES)) {
        assert.match(key, /^[0-9a-f]{16}$/);
        assert.ok(EFFECT_BY_TYPE[newType], `Renamed effect type ${newType}`);
        assert.equal(canonicalEffectType(newType), newType);
        const savedFx = { id: 'fx-new', type: newType, enabled: true, mix: 0.7, params: { ...newEffect(newType, true).params } };
        assert.equal(upgradeSavedEffect(savedFx), savedFx, `Current "${newType}" effect unchanged`);
    }
    for (const [key, newId] of Object.entries(RENAMED_VISUAL_RECIPES)) {
        assert.match(key, /^[0-9a-f]{16}$/);
        const fresh = appendVisualSignatureRecipe([], newId);
        assert.ok(fresh.length >= 2 && fresh.every((fx) => fx.recipeId.startsWith(`${newId}-`)), `Recipe "${newId}" applies`);
        assert.equal(upgradeSavedEffect(fresh[0]), fresh[0]);
    }
    assert.equal(canonicalEffectType('unknownEffect'), 'unknownEffect');
    assert.equal(canonicalEffectType(undefined), undefined);
    assert.equal(appendVisualSignatureRecipe([], 'unknown-recipe').length, 0);
    assert.equal(canonicalEffectType('bloom'), 'bloom');
    const untouched = { id: 'fx-b', type: 'bloom', recipeId: 'urecipe-x1-ab12' };
    assert.equal(upgradeSavedEffect(untouched), untouched, 'Other effects are returned unchanged');

    // 12b-ter. Renamed effect labels translate (EN) and no third-party product name remains in any label.
    // Names are compared by fingerprint (first 16 hex digits of SHA-256, as src/render/legacy-id.js):
    // each word (split on separators and inner capitals) and each pair of neighbouring words joined
    // when only a space or a hyphen (or an inner capital) separates them.
    const thirdPartyFps = new Set(['15092f0a0536ae81', '2d33ebdec0cdd66b', '2fcb7dd46bb303a9', '37e8068ae2c4e09e', '3b495d9bf17f1fe4', '3ebf344ea048c4ca', '587d392b6c7680ec', '5e815696d5d841e5', '71808b41bbf7f3e7', '84572b3cd058b473', '86fefbcfbf873a3f', '9fbe6930def59a49', 'c04c0a3f152ace28', 'cbb12bbec4535dff', 'd544f37f25e07333', 'eeea394806ada305', 'fd502ed26277ca3d']);
    const fp16 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 16);
    const thirdParty = {
        test(text: string) {
            const t = String(text).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
            const words = [...t.matchAll(/[a-z0-9]+/g)];
            return words.some((m, i) => {
                if (thirdPartyFps.has(fp16(m[0]))) return true;
                const next = words[i + 1];
                return !!next && /^[ -]?$/.test(t.slice(m.index! + m[0].length, next.index)) && thirdPartyFps.has(fp16(m[0] + next[0]));
            });
        },
    };
    // Witness: an invented word added to the list is found joined, split or in camelCase.
    thirdPartyFps.add(fp16('kaonatemoin'));
    for (const t of ['kaona-temoin', 'kaona temoin', 'kaonaTemoin']) assert.ok(thirdParty.test(t), `witness: ${t}`);
    thirdPartyFps.delete(fp16('kaonatemoin'));
    for (const def of EFFECT_TYPES) {
        for (const lang of ['fr', 'en']) {
            const label = trLabel(def.name, lang);
            assert.ok(!thirdParty.test(label), `${def.type} (${lang}) : « ${label} »`);
            for (const prm of def.params || []) {
                assert.ok(!thirdParty.test(trLabel(prm.label, lang)), `${def.type}.${prm.key} (${lang})`);
                for (const opt of prm.options || []) assert.ok(!thirdParty.test(trLabel(opt, lang)), `${def.type}.${prm.key} option (${lang})`);
            }
        }
    }
    for (const rec of VISUAL_SIGNATURE_RECIPES) {
        assert.ok(!thirdParty.test(`${rec.id} ${rec.name} ${rec.shortLabel} ${rec.badge} ${rec.description}`), `Recipe ${rec.id}`);
    }
    assert.equal(trLabel('Cinéma · Voile de diffusion & Halation', 'en'), 'Cinema · Diffusion Veil & Halation');
    assert.equal(trLabel('Tube cathodique 90s (moniteur studio)', 'en'), '90s CRT Tube (Studio Monitor)');
    assert.equal(trLabel('Scène · Sphère pulsée 3D', 'en'), 'Stage · Pulsing 3D Sphere');
    assert.equal(trLabel('Néon · Tunnel 3D', 'en'), 'Neon · 3D Tunnel');
    assert.equal(trLabel('Teinte du voile de diffusion', 'en'), 'Diffusion Veil Tint');

    // 12c. Liquid Light Show 70s & Aurora Gradient Mesh + 10 Duotone/Mesh Palettes
    assert.equal(getGeneratorModeIndex('liquidLight70s'), 8);
    assert.equal(getGeneratorModeIndex('auroraMesh'), 9);
    assert.equal(GENERATOR_GRADIENT_PRESETS.length, 10, '10 curated Duotone & Mesh palettes');
    for (const pal of GENERATOR_GRADIENT_PRESETS) {
        assert.equal(pal.colors.length, 3, `Palette "${pal.id}" has 3 hex colors`);
        for (const hex of pal.colors) {
            assert.match(hex, /^#[0-9a-fA-F]{6}$/, `Valid hex color ${hex} in palette "${pal.id}"`);
        }
    }

    // 12d. Seamless Loop Forger (RGB + Motion Velocity Seam Finder & Optical Flow Morph)
    assert.equal(LOOP_FORGER_PRESETS.length, 5, '5 Loop Forger presets (Spotify Canvas, Short, Cinema, Long, Free)');
    const synthRate = 10;
    const synthW = 8;
    const synthH = 6;
    const synthFrames: Float32Array[] = [];
    // Periodic 4.0-second oscillation over a 9.5-second synthetic clip -> true period = 4.0s!
    for (let fIdx = 0; fIdx <= 95; fIdx++) {
        const tSec = fIdx / synthRate;
        const phase = (2 * Math.PI * tSec) / 4.0;
        const buf = new Float32Array(synthW * synthH * 3);
        const rVal = 0.5 + 0.45 * Math.sin(phase);
        const gVal = 0.5 + 0.45 * Math.cos(phase);
        for (let k = 0; k < buf.length; k += 3) {
            buf[k] = rVal;
            buf[k + 1] = gVal;
            buf[k + 2] = 0.35;
        }
        synthFrames.push(buf);
    }
    const exactMatchErr = scoreLoopPair(synthFrames, 5, 5 + 40, 6); // 4.0s exact phase + velocity match (when fade=6 -> e-f = s+34? Wait: overlap compares s+j with e-f+j, so s === e-f mod 40 => e - f = s + 40 => e = 5 + 40 + 6 = 51!)
    const exactSeamlessErr = scoreLoopPair(synthFrames, 5, 5 + 40 + 6, 6);
    const oppositePhaseErr = scoreLoopPair(synthFrames, 5, 5 + 20 + 6, 6);
    assert.ok(exactSeamlessErr < 1e-5, `Identical phase+velocity seam scores ~0 error (${exactSeamlessErr})`);
    assert.ok(oppositePhaseErr > 0.25, `Opposite phase seam scores high error (${oppositePhaseErr})`);
    assert.ok(exactMatchErr >= 0);

    const bestPairs = findBestLoopPairsFromFrames(synthFrames, {
        rate: synthRate,
        minLoopSec: 3.2,
        maxLoopSec: 5.2,
        fadeSec: 0.6,
        w: synthW,
        h: synthH,
    });
    assert.ok(bestPairs.length >= 1, 'Loop Forger discovers top loop candidates');
    assert.ok(bestPairs[0].matchPct >= 95, `Best forged loop achieves >=95% seamless match (got ${bestPairs[0].matchPct}%)`);
    assert.ok(Math.abs(bestPairs[0].loopDuration - 4.0) < 0.25, `Forged loop locks onto true 4.0s period (got ${bestPairs[0].loopDuration}s)`);

    const forgedProj = applyForgedLoopToProject(
        {
            loop: 12,
            layers: [{ id: 'vid-1', kind: 'video', mode: 'loop', in: 0, out: 9.5 }],
            audioTracks: [{ id: 'at-1', clips: [{ id: 'ac-1', start: 0, end: 12, loopClip: true }] }],
        },
        'vid-1',
        bestPairs[0],
        { enableOpticalFlow: true, syncProjectLoop: true },
    );
    assert.equal(forgedProj.layers[0].mode, 'crossfade');
    assert.equal(forgedProj.layers[0].loopMorph, true);
    assert.equal(forgedProj.loop, bestPairs[0].loopDuration);

    // Crossfade + loopMorph activates dual-head GPU Optical Flow in layerClipTimes
    const morphedTimes = layerClipTimes(forgedProj.layers[0], 9.5, 0.2, forgedProj.loop);
    assert.ok(morphedTimes.tail !== null && morphedTimes.optFlow > 0, 'loopMorph activates GPU Optical Flow across crossfade seam');

    // 12e. AI Subject Cutout Without Green Screen & Keyframed Pen-Tool Rotoscoping
    assert.equal(AI_CUTOUT_MODES.length, 4, '4 AI Subject Cutout modes');
    const testW = 32;
    const testH = 24;
    const fakeRgba = new Uint8ClampedArray(testW * testH * 4);
    for (let y = 0; y < testH; y++) {
        for (let x = 0; x < testW; x++) {
            const idx = (y * testW + x) * 4;
            const inCenter = x >= 11 && x <= 20 && y >= 5 && y <= 19;
            // Cool blue studio wall border vs warm human portrait subject in center
            fakeRgba[idx] = inCenter ? 215 : 24;
            fakeRgba[idx + 1] = inCenter ? 158 : 42;
            fakeRgba[idx + 2] = inCenter ? 132 : 118;
            fakeRgba[idx + 3] = 255;
        }
    }
    const alphaMatte = segmentRgbaBuffer(fakeRgba, testW, testH, { enabled: true, mode: 'auto', threshold: 0.45 });
    const centerAlpha = alphaMatte[12 * testW + 15];
    const cornerAlpha = alphaMatte[1 * testW + 1];
    assert.ok(centerAlpha > 0.7 && cornerAlpha < 0.25, `AI Subject Cutout isolates center subject (${centerAlpha.toFixed(2)}) from background (${cornerAlpha.toFixed(2)})`);

    let roto = upsertRotoKeyframe({ enabled: true, closed: true }, 0.0, [
        { x: 0.2, y: 0.2 }, { x: 0.6, y: 0.2 }, { x: 0.6, y: 0.8 }, { x: 0.2, y: 0.8 },
    ]);
    roto = upsertRotoKeyframe(roto, 4.0, [
        { x: 0.4, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.8, y: 0.8 }, { x: 0.4, y: 0.8 },
    ]);
    const midVerts = evaluateRotoVerticesAtTime(roto, 2.0);
    assert.equal(midVerts.length, 4);
    assert.ok(Math.abs(midVerts[0].x - 0.3) < 0.05, `Roto spline keyframes interpolate smoothly at t=2.0s (x=${midVerts[0].x})`);

    // 12f. Optical Stabilizer, Match-Move & Loop-Seamless Handheld Camera Shake
    assert.equal(HANDHELD_SHAKE_PRESETS.length, 6, '6 Handheld Camera Shake presets');
    const shakeStart = evaluateHandheldCameraShake({ enabled: true, intensity: 0.8, speed: 1.0 }, 0, 10);
    const shakeEnd = evaluateHandheldCameraShake({ enabled: true, intensity: 0.8, speed: 1.0 }, 10, 10);
    assert.ok(Math.abs(shakeStart.dx - shakeEnd.dx) < 1e-6 && Math.abs(shakeStart.dy - shakeEnd.dy) < 1e-6, 'Handheld Camera Shake is 100% loop-periodic at t=0 and t=loop');

    const mockTrack = {
        srcAspect: 16 / 9,
        samples: [
            { t: 0, dx: 0, dy: 0, confidence: 0.95 },
            { t: 1, dx: 0.05, dy: -0.03, confidence: 0.92 },
            { t: 2, dx: -0.04, dy: 0.02, confidence: 0.94 },
        ],
    };
    const tripodStab = computeStabilizationTransform(mockTrack, { enabled: true, tripodLock: true, strength: 1, autoZoom: true }, 1.0);
    assert.ok(tripodStab.corrX < 0 && tripodStab.scaleMul > 1.0, 'Tripod Optical Stabilization counteracts positive camera drift and auto-zooms borders');
    const matchOff = computeMatchMoveOffset({ scale: 1, fit: 'cover', motionTrack: mockTrack }, 1.0, 16 / 9);
    assert.ok(matchOff.dx > 0 && matchOff.dy > 0, 'Match-Move follower tracks parent feature trajectory');

    // 12g. 3D Objects (.GLB / .GLTF / .OBJ) Parser & 8 Primitives / 6 Materials
    assert.equal(MODEL3D_PRIMITIVES.length, 8, '8 procedural 3D primitives');
    assert.equal(MODEL3D_MATERIALS.length, 6, '6 3D shader materials');
    assert.equal(isModel3DFileName('statue.glb'), true);
    assert.equal(isModel3DFileName('mesh.OBJ'), true);
    assert.equal(isModel3DFileName('clip.mp4'), false);
    const cubeObjText = [
        'v -1 -1  1',
        'v  1 -1  1',
        'v  1  1  1',
        'v -1  1  1',
        'f 1 2 3 4',
    ].join('\n');
    const parsedQuadMesh = parseModel3DFileBytes(new TextEncoder().encode(cubeObjText).buffer, 'quad.obj');
    assert.equal(parsedQuadMesh.triangleCount, 2, 'Wavefront .OBJ quad face triangulates cleanly into 2 triangles');
    assert.equal(parsedQuadMesh.vertexCount, 6);

    // 12h. Magic Wand Beat Auto-Cut Engine & 15-Language v1.8.0 i18n Coverage
    assert.equal(AUTO_CUT_DIVISIONS.length, 4);
    const beatGrid = extractBeatGrid({ loop: 8 }, { bpm: 120, division: 'beat2' });
    assert.ok(beatGrid.length >= 4, `Beat grid at 120 BPM extracts ${beatGrid.length} musical cut points`);
    const autoCutRes = applyBeatAutoCut(
        {
            loop: 8,
            layers: [
                { id: 'c1', kind: 'video', name: 'Rush A', visible: true },
                { id: 'c2', kind: 'video', name: 'Rush B', visible: true },
            ],
        },
        { bpm: 120, division: 'beat2', transitionMode: 'hard', varyOffsets: true },
    );
    assert.ok(autoCutRes.cutCount >= 4, `Auto-Cut slices alternating shots across ${autoCutRes.cutCount} musical cuts`);

    const v18Keys = [
        'layers.addModel3d',
        'autoCut.btn',
        'autoCut.title',
        'aiCutout.title',
        'aiCutout.subjectBehindText',
        'roto.title',
        'roto.editBtn',
        'tracker.title',
        'handheld.title',
    ];
    for (const lang of SUPPORTED_LANGUAGES) {
        for (const k of v18Keys) {
            const val = t(k, undefined, lang.code);
            assert.ok(typeof val === 'string' && val.length > 0 && val !== k, `Missing v1.8.0 i18n key "${k}" in ${lang.code}`);
        }
    }

    console.log('✓ 12. Kaona Create v1.8.0 (Loop Forger Spotify Canvas, 80 Shaders dont Voile de diffusion/CRT/Scène/Néon, Liquid Light & Aurora Mesh, Détourage IA & Roto, Tracker/Handheld, 3D .GLB/.OBJ & Auto-Cut) vérifié');
}

// ============================================================================
// 13. Kaona Create v1.9.0 — Audio Natif Vidéo & Extraction 1-Clic, Typographie Pro
//     & Polices Perso (.TTF/.OTF/.WOFF2), Crop/Coins/Bordure/Ombre GPU & Split-Screen,
//     Export Alpha Transparent (WebM VP9 / GIF / WebP Animé / .WAV Master),
//     Sous-Titres Auto Mot-par-Mot, Aperçus Shaders & Split Wipe A/B,
//     Archive Portable .kaonacreate, Vignettes Filmstrip & Smart Reframe
// ============================================================================
{
    // 13a. Chantier #1 — Native Video Audio Tracks & 16/24/32-bit RIFF WAVE Encoder
    const sr = 48000;
    const testFrames = 480;
    const sinL = new Float32Array(testFrames);
    const cosR = new Float32Array(testFrames);
    for (let i = 0; i < testFrames; i++) {
        sinL[i] = Math.sin((2 * Math.PI * 440 * i) / sr) * 0.5;
        cosR[i] = Math.cos((2 * Math.PI * 440 * i) / sr) * 0.5;
    }
    const wav16 = encodePcmToWavBuffer(sinL, cosR, sr, { bitDepth: 16 });
    const wav24 = encodePcmToWavBuffer(sinL, cosR, sr, { bitDepth: 24 });
    const wav32 = encodePcmToWavBuffer(sinL, cosR, sr, { bitDepth: 32 });
    assert.equal(wav16.byteLength, 44 + testFrames * 2 * 2, '16-bit stereo WAV byteLength matches header + 4B/frame');
    assert.equal(wav24.byteLength, 44 + testFrames * 2 * 3, '24-bit stereo Master WAV byteLength matches header + 6B/frame');
    assert.equal(wav32.byteLength, 44 + testFrames * 2 * 4, '32-bit IEEE Float WAV byteLength matches header + 8B/frame');
    assert.equal(new DataView(wav32).getUint16(20, true), 3, '32-bit Float WAV uses IEEE Float formatTag = 3');
    const decodedWav16 = decodeWavPcmFallback(wav16);
    assert.ok(decodedWav16 && decodedWav16.left.length === testFrames, '16-bit WAV decodes cleanly via decodeWavPcmFallback');

    const projWithVideoAudio = {
        loop: 8,
        layers: [
            { id: 'v-live', kind: 'video', name: 'Concert Rush', visible: true, videoAudioEnabled: true, videoAudioGainDb: -3 },
            { id: 'v-muted', kind: 'video', name: 'B-Roll', visible: true, videoAudioEnabled: false, videoAudioGainDb: 0 },
        ],
        audioTracks: [],
    };
    const synthTracks = buildSynthesizedVideoAudioTracks(projWithVideoAudio);
    assert.equal(synthTracks.length, 1, 'Only video layers with videoAudioEnabled=true synthesize virtual audio tracks');
    assert.equal(synthTracks[0].clips[0].lookupKey, 'video:v-live', 'Synthesized video clip binds lookupKey="video:<layerId>"');
    const effTracks = getEffectiveAudioTracks(projWithVideoAudio);
    assert.equal(effTracks.length, 1);
    const mixedVidAudio = mixAudioTracksDsp(
        projWithVideoAudio,
        { 'video:v-live': { left: sinL, right: cosR, sampleRate: sr, duration: testFrames / sr } },
        sr,
        testFrames,
    );
    let maxVidSample = 0;
    for (let i = 0; i < mixedVidAudio.left.length; i++) {
        if (Math.abs(mixedVidAudio.left[i]) > maxVidSample) maxVidSample = Math.abs(mixedVidAudio.left[i]);
    }
    assert.ok(maxVidSample > 0.25, `Native video audio mixes cleanly through DSP engine (peak=${maxVidSample.toFixed(3)})`);

    // 13b. Chantier #2 — Pro Typography Engine, Binary OpenType `name` Parser, Styles & Enhanced .LRC Export
    assert.equal(BUILTIN_FONT_OPTIONS.length, 14, '14 Studio built-in font stacks');
    assert.equal(TITLE_ANIM_PRESETS.length, 7, '7 Kinetic Title animation presets');
    assert.equal(LYRIC_STYLES.length, 9, '9 Kinetic & Lyric styles');

    // Build a minimal valid OpenType/TrueType sfnt header with a `name` table containing UTF-16BE family "Kaona Grotesk"
    const familyText = 'Kaona Grotesk';
    const utf16Bytes = new Uint8Array(familyText.length * 2);
    for (let i = 0; i < familyText.length; i++) {
        utf16Bytes[i * 2] = 0;
        utf16Bytes[i * 2 + 1] = familyText.charCodeAt(i);
    }
    // sfnt(12) + 1 table record(16) = 28 -> name table header(6) + 1 nameRecord(12) + stringStorage
    const sfntBuf = new ArrayBuffer(28 + 18 + utf16Bytes.length);
    const sv = new DataView(sfntBuf);
    const su8 = new Uint8Array(sfntBuf);
    sv.setUint32(0, 0x00010000, false); // TrueType version 1.0
    sv.setUint16(4, 1, false);          // numTables = 1
    // Table record 'name' at offset 12
    su8.set([0x6e, 0x61, 0x6d, 0x65], 12);
    sv.setUint32(20, 28, false);        // offset = 28
    sv.setUint32(24, 18 + utf16Bytes.length, false);
    // `name` table at 28
    sv.setUint16(28, 0, false);         // format = 0
    sv.setUint16(30, 1, false);         // count = 1
    sv.setUint16(32, 18, false);        // stringOffset = 18
    // NameRecord #0 at 34: platformID=3 (Windows), encodingID=1 (Unicode BMP), languageID=0x0409, nameID=1 (Font Family)
    sv.setUint16(34, 3, false);
    sv.setUint16(36, 1, false);
    sv.setUint16(38, 0x0409, false);
    sv.setUint16(40, 1, false);
    sv.setUint16(42, utf16Bytes.length, false);
    sv.setUint16(44, 0, false);
    su8.set(utf16Bytes, 46);
    assert.equal(parseFontFamilyFromBytes(su8, 'fallback.ttf'), 'Kaona Grotesk', 'Parses OpenType/TrueType binary `name` table accurately');

    const lrcOut = serializeCuesToLrc([
        {
            start: 1.5,
            end: 3.2,
            text: 'Kaona Create Pro',
            words: [
                { text: 'Kaona', start: 1.5, end: 2.0 },
                { text: 'Create', start: 2.05, end: 2.6 },
                { text: 'Pro', start: 2.65, end: 3.2 },
            ],
        },
    ]);
    assert.ok(lrcOut.includes('[00:01.50]<00:01.50> Kaona <00:02.05> Create <00:02.65> Pro'), `Enhanced .LRC serializer outputs word-level karaoke tags: ${lrcOut.trim()}`);

    // 13c. Chantier #3 — Per-Layer GPU Crop, Rounded Corners, Border, Drop Shadow Keyframes & Split-Screen Grids
    assert.equal(SINGLE_LAYER_FRAMING_PRESETS.length, 6, '6 single-layer framing presets');
    assert.equal(MULTI_LAYER_SPLIT_PRESETS.length, 4, '4 multi-layer split-screen / collage presets');

    let framedLayer: any = {
        id: 'card-1',
        kind: 'image',
        cornerRadius: 0,
        cropTop: 0,
        dropShadow: 0,
        keyframes: {},
    };
    framedLayer = upsertKeyframe(framedLayer, 'cornerRadius', 0, 0.0, 'linear');
    framedLayer = upsertKeyframe(framedLayer, 'cornerRadius', 4, 0.2, 'linear');
    framedLayer = upsertKeyframe(framedLayer, 'dropShadow', 0, 0.0, 'linear');
    framedLayer = upsertKeyframe(framedLayer, 'dropShadow', 4, 0.8, 'linear');
    const resolvedMidCard = resolveLayerAtTime(framedLayer, 2.0, 8.0, null);
    assert.ok(Math.abs(resolvedMidCard.cornerRadius - 0.1) < 1e-3, `cornerRadius keyframes interpolate cleanly (${resolvedMidCard.cornerRadius})`);
    assert.ok(Math.abs(resolvedMidCard.dropShadow - 0.4) < 1e-3, `dropShadow keyframes interpolate cleanly (${resolvedMidCard.dropShadow})`);

    const grid2x2Layers = applySplitScreenLayoutToLayers(
        [{ id: 'base-v', kind: 'video', name: 'Cam A', visible: true, scale: 1, x: 0, y: 0 }],
        'grid2x2',
        16 / 9,
    );
    assert.equal(grid2x2Layers.length, 4, '2x2 Collage Grid auto-clones single media layer into 4 framed slots');
    assert.ok(grid2x2Layers[0].x !== grid2x2Layers[1].x && grid2x2Layers[0].y !== grid2x2Layers[2].y, 'Grid 2x2 places 4 quadrants in distinct positions');

    // 13d. Chantier #4 — Multi-Container Export (MP4, WebM VP9+Alpha, Animated WebP, Looping GIF89a, Master .WAV)
    assert.deepEqual(
        EXPORT_CONTAINERS.map((c) => c.id),
        ['mp4', 'webm-alpha', 'webp', 'gif', 'wav'],
        'All 5 production export containers are registered',
    );
    const gifEnc = createGifEncoder({ width: 8, height: 6, loopCount: 0, transparent: true, dither: true });
    for (let f = 0; f < 2; f++) {
        const rgba = new Uint8ClampedArray(8 * 6 * 4);
        for (let p = 0; p < 8 * 6; p++) {
            const isTransparentCorner = p < 4;
            rgba[p * 4] = f === 0 ? 240 : 40;
            rgba[p * 4 + 1] = 120;
            rgba[p * 4 + 2] = f === 0 ? 80 : 230;
            rgba[p * 4 + 3] = isTransparentCorner ? 0 : 255;
        }
        gifEnc.addFrame(rgba, { delayMs: 40 });
    }
    const gifBytes = gifEnc.finish();
    assert.equal(String.fromCharCode(...gifBytes.subarray(0, 6)), 'GIF89a', 'GIF encoder emits valid GIF89a header');
    assert.equal(gifBytes[gifBytes.length - 1], 0x3b, 'GIF encoder terminates with standard 0x3B trailer');

    // Minimal synthetic RIFF WEBP single-frame (VP8L with alpha bit set) -> muxAnimatedWebP
    const makeDummyStaticWebP = (alphaBit: boolean) => {
        const vp8lPayload = new Uint8Array([0x2f, 0x07, 0x00, 0x00, alphaBit ? 0x10 : 0x00, 0x00]);
        const chunkLen = vp8lPayload.length;
        const riffBody = 4 + 8 + chunkLen;
        const buf = new Uint8Array(8 + riffBody);
        const dv = new DataView(buf.buffer);
        buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
        dv.setUint32(4, riffBody, true);
        buf.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
        buf.set([0x56, 0x50, 0x38, 0x4c], 12); // VP8L
        dv.setUint32(16, chunkLen, true);
        buf.set(vp8lPayload, 20);
        return buf;
    };
    const animWebp = muxAnimatedWebP({
        width: 8,
        height: 6,
        loopCount: 0,
        frames: [
            { bytes: makeDummyStaticWebP(true), durationMs: 40 },
            { bytes: makeDummyStaticWebP(true), durationMs: 40 },
        ],
    });
    const webpStr = new TextDecoder('latin1').decode(animWebp);
    assert.ok(
        webpStr.startsWith('RIFF') && webpStr.includes('WEBP') && webpStr.includes('VP8X') && webpStr.includes('ANIM') && webpStr.includes('ANMF'),
        'muxAnimatedWebP emits RIFF WEBP with VP8X + ANIM + ANMF animation chunks',
    );
    assert.ok((animWebp[20] & 0x12) === 0x12, 'VP8X flags set both Animation (0x02) and Alpha (0x10) bits');

    // 13e. Chantier #5 — Vocal VAD, Forced Syllable Aligner & Dynamic Caption Densities
    assert.equal(CAPTION_DENSITIES.length, 4, '4 caption density presets');
    const vSr = 16000;
    const vDurSec = 4.0;
    const synthVocal = new Float32Array(vSr * vDurSec);
    // Two distinct sung vocal phrases: [0.4s..1.6s] and [2.2s..3.5s] with 3 syllable bursts each
    const burstWindows = [
        [0.45, 0.78], [0.84, 1.16], [1.22, 1.56],
        [2.25, 2.60], [2.68, 3.02], [3.10, 3.48],
    ];
    for (const [b0, b1] of burstWindows) {
        const i0 = Math.floor(b0 * vSr);
        const i1 = Math.floor(b1 * vSr);
        for (let i = i0; i < i1 && i < synthVocal.length; i++) {
            const envWin = Math.sin((Math.PI * (i - i0)) / Math.max(1, i1 - i0));
            synthVocal[i] = Math.sin((2 * Math.PI * 520 * i) / vSr) * 0.8 * envWin;
        }
    }
    const mono16k = prepareVocalMono16k(synthVocal, synthVocal, vSr, { isolateVocals: true });
    const vadRes = detectVocalPhrasesAndSyllables(mono16k, vSr);
    assert.equal(vadRes.phrases.length, 2, `VAD isolates the 2 vocal phrases cleanly (got ${vadRes.phrases.length})`);
    assert.ok(vadRes.peaksSec.length >= 4, `VAD detects syllable onset peaks (${vadRes.peaksSec.length})`);

    const alignedReels = alignLyricsToVocalAudio(
        'Dans la nuit néon\nBrille le studio',
        synthVocal,
        synthVocal,
        vSr,
        { maxWordsPerCue: 3, maxCharsPerCue: 24 },
    );
    assert.ok(alignedReels.length >= 2, 'Forced vocal aligner builds timed cues');
    assert.ok(alignedReels[0].start >= 0.25 && alignedReels[0].start <= 0.7, `First lyric cue locks onto first vocal phrase onset (${alignedReels[0].start}s)`);
    const flatWords = alignedReels.flatMap((c) => c.words);
    assert.equal(flatWords.length, 7, 'All 7 lyric words receive individual monotonic timestamps');
    for (let i = 1; i < flatWords.length; i++) {
        assert.ok(flatWords[i].start >= flatWords[i - 1].start, 'Word timestamps advance monotonically');
    }
    const punchy1Cues = regroupWordsIntoCues(flatWords, { maxWordsPerCue: 1, maxCharsPerCue: 16 });
    assert.equal(punchy1Cues.length, 7, '"1 Mot Punchy" density emits 1 cue per word');

    // 13f. Chantier #6 — Visual Shader Preview Browser, FX Clipboard & Split-Screen Wipe A/B Wiring
    const fxSample = [newEffect('diffusionVeil', true), newEffect('crtTube', true)];
    assert.equal(copyEffectsToClipboard(fxSample), 2, 'Copies 2 GPU effects to FX clipboard');
    const pastedA = getEffectsFromClipboard();
    const pastedB = getEffectsFromClipboard();
    assert.equal(pastedA.length, 2);
    assert.notEqual(pastedA[0].id, fxSample[0].id, 'Pasted effects receive fresh unique IDs');
    assert.notEqual(pastedA[0].id, pastedB[0].id, 'Multiple pastes never collide on effect IDs');

    const studioSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/Studio.js'), 'utf8');
    const engineFullSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/engine.js'), 'utf8');
    assert.ok(
        engineFullSrc.includes('u_splitPos')
            && engineFullSrc.includes('u_frameStyle')
            && engineFullSrc.includes('u_shadowParams')
            && engineFullSrc.includes('u_keepAlpha'),
        'engine.js includes Split A/B Wipe, Straight-Alpha & GPU SDF Crop/Corner/Shadow uniforms',
    );
    assert.ok(studioSrc.includes('SplitCompareStageOverlay') && studioSrc.includes('AutoCaptionsModal') && studioSrc.includes('SmartReframePopover'), 'Studio.js mounts SplitCompareStageOverlay, AutoCaptionsModal & SmartReframePopover');

    // 13g. Chantier #7 — Portable `.kaonacreate` PKZIP Archive Round-Trip, Smart Reframe & 15-Language v1.9.0 i18n
    const mediaPayload = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32]);
    const audioPayload = new Uint8Array(wav16);
    const archiveProject = {
        version: 4,
        title: 'Test Portable v1.9',
        loop: 8,
        transparentBg: true,
        output: { format: 'hd', fps: 60 },
        layers: [
            { id: 'lay-vid', kind: 'video', name: 'Clip.mp4', file: 'Clip.mp4', visible: true, fit: 'cover', scale: 1, x: 0, y: 0, motionTrack: { samples: [{ u: 0.78, v: 0.5 }] } },
            { id: 'lay-pip', kind: 'image', name: 'Cover', visible: true, fit: 'contain', scale: 0.35, x: 0.55, y: -0.25, cornerRadius: 0.08 },
            { id: 'lay-sub', kind: 'lyrics', name: 'Lyrics', visible: true, fontSize: 0.064, posY: 0.84, x: 0, cues: alignedReels },
            { id: 'lay-tit', kind: 'solid', name: 'Titre', visible: true, text: 'KAONA 1.9', fontSize: 0.09, x: 0 },
        ],
        audioTracks: [
            { id: 'at-main', name: 'Master Song', clips: [{ id: 'ac-main', name: 'Theme.wav', file: 'Theme.wav', start: 0, end: 8 }] },
        ],
        effects: fxSample,
    };

    const mediaMap = new Map<string, any>([
        ['lay-vid', new File([mediaPayload], 'Clip.mp4', { type: 'video/mp4' })],
    ]);
    const audioMap = new Map<string, any>([
        ['ac-main', new File([audioPayload], 'Theme.wav', { type: 'audio/wav' })],
    ]);
    const archiveBytes = await packKaonaProjectArchiveBytes({
        project: archiveProject,
        filesMap: mediaMap,
        audioFilesMap: audioMap,
        fontPayloads: [{ family: 'Kaona Grotesk', fileName: 'KaonaGrotesk.ttf', mimeType: 'font/ttf', bytes: su8 }],
        title: 'Test Portable v1.9',
    });
    assert.ok(archiveBytes[0] === 0x50 && archiveBytes[1] === 0x4b && archiveBytes[2] === 0x03 && archiveBytes[3] === 0x04, '.kaonacreate archive starts with PKZIP magic 0x04034B50');

    const unpacked = await unpackKaonaProjectArchive(archiveBytes);
    assert.equal(unpacked.project.title, 'Test Portable v1.9');
    assert.equal(unpacked.project.transparentBg, true);
    assert.equal(unpacked.mediaFiles.size, 1, 'Restores embedded video media File in mediaFiles map');
    assert.equal(unpacked.audioFiles.size, 1, 'Restores embedded audio stem File in audioFiles map');
    assert.equal(unpacked.fonts.length, 1, 'Restores embedded custom font payload');
    const restoredVidBytes = new Uint8Array(await unpacked.mediaFiles.get('lay-vid').arrayBuffer());
    assert.equal(computeCrc32(restoredVidBytes), computeCrc32(mediaPayload), 'Embedded video bytes survive .kaonacreate round-trip bit-for-bit');
    assert.equal(computeCrc32(unpacked.fonts[0].bytes), computeCrc32(su8), 'Embedded custom font bytes survive .kaonacreate round-trip bit-for-bit');

    // Smart Reframe: 16:9 ('hd') -> 9:16 ('vert1080')
    assert.equal(SMART_REFRAME_TARGETS.length, 7, '7 Smart Reframe aspect targets');
    const reframedVert = smartReframeProject(archiveProject, 'vert1080');
    assert.equal(reframedVert.output.format, 'vert1080');
    const rfBg = reframedVert.layers.find((l: any) => l.id === 'lay-vid');
    const rfPip = reframedVert.layers.find((l: any) => l.id === 'lay-pip');
    const rfSub = reframedVert.layers.find((l: any) => l.id === 'lay-sub');
    const rfTit = reframedVert.layers.find((l: any) => l.id === 'lay-tit');
    assert.ok(rfBg.x < 0, `Tracked right-side subject (u=0.78) pans background left to center subject in 9:16 (x=${rfBg.x})`);
    assert.ok(Math.abs(rfPip.x) <= 0.45 * (9 / 16) + 1e-3, `Floating PIP x (${rfPip.x}) stays safely inside 9:16 horizontal bounds`);
    assert.equal(rfSub.posY, 0.74, 'Lyrics posY lifts from 0.84 into TikTok/Reels safe zone (0.74) in 9:16');
    assert.ok(rfTit.fontSize < 0.09, `Title fontSize scales down gracefully for narrow 9:16 stage (${rfTit.fontSize})`);

    // Verify all 15 official languages define all v1.9.0 i18n keys
    const v19Keys = [
        'v19.nativeVideoAudio',
        'v19.extractAudio',
        'v19.customFonts',
        'v19.cropFraming',
        'v19.transparentAlpha',
        'v19.autoCaptions',
        'v19.splitCompare',
        'v19.smartReframe',
        'v19.portableArchive',
    ];
    for (const lang of SUPPORTED_LANGUAGES) {
        for (const k of v19Keys) {
            const val = t(k, undefined, lang.code);
            assert.ok(typeof val === 'string' && val.length > 0 && val !== k, `Missing v1.9.0 i18n key "${k}" in ${lang.code}`);
        }
    }

    console.log('✓ 13. Kaona Create v1.9.0 (Audio Natif Vidéo & .WAV 24/32-bit, Typographie Pro & Polices .TTF/.OTF, Crop/Ombre GPU & Split-Screen, Export Alpha WebM/GIF/WebP, Sous-Titres Auto , Aperçus Shaders & Split A/B, Archive .kaonacreate & Smart Reframe) vérifié');
}

// ============================================================================
// 14. Kaona Create v1.10.0 — Audio Modulation Pro (Live Curve Preview, Smooth vs Hard Impact,
//     Spike Erasure, Drop Boost & Bake to Keyframes) + Compatibilité macOS & Ubuntu
// ============================================================================
{
    assert.equal(AUDIO_MOD_PRESETS.length, 5, '5 Audio Modulation Pro presets');
    assert.equal(AUDIO_MOD_FALLOFF_MODES.length, 4, '4 Audio Modulation falloff modes');

    // Construire une timeline spectrale synthétique de 8.0s @ 60 Hz avec :
    //   - un pic parasite isolé à t = 1.50s (bass = 0.95)
    //   - un couplet modéré sur [2.2s..3.8s] (bass = 0.48)
    //   - un gros Drop sur [5.0s..7.0s] (kicks périodiques bass = 0.88)
    const fps = 60;
    const loop = 8;
    const steps = loop * fps;
    const bass = new Float32Array(steps);
    const empty = new Float32Array(steps);
    bass[Math.round(1.5 * fps)] = 0.95; // Pic parasite d'1 frame !
    bass[Math.round(1.5 * fps) + 1] = 0.85;
    for (let i = Math.round(2.2 * fps); i <= Math.round(3.8 * fps); i++) {
        bass[i] = 0.45 + 0.08 * Math.sin(i * 0.4);
    }
    for (const kickSec of [5.0, 5.5, 6.0, 6.5]) {
        const ki = Math.round(kickSec * fps);
        for (let d = 0; d < 4 && ki + d < steps; d++) {
            bass[ki + d] = 0.9 - d * 0.12;
        }
    }
    const syntheticTimeline = {
        fps,
        steps,
        sub: empty,
        bass,
        mids: empty,
        highs: empty,
        rms: bass,
    };

    // 14a. sampleAudioBandsAt attache _timeline non-énumérable (zéro pollution JSON/Object.keys)
    const sampledAtKick = sampleAudioBandsAt(syntheticTimeline, 5.0);
    assert.deepEqual(Object.keys(sampledAtKick).sort(), ['bass', 'highs', 'mids', 'rms', 'sub']);
    assert.equal((sampledAtKick as any)._timeline, syntheticTimeline, 'sampleAudioBandsAt attaches non-enumerable _timeline');

    // 14b. Impact Fort (punch = 2.8) écrase le couplet modéré tout en gardant les vrais impacts forts
    const rawMod = { band: 'bass', mode: 'instant', threshold: 0.05, ceiling: 0.95, punch: 1.0, smoothMs: 0, releaseMs: 0 };
    const hardMod = { ...rawMod, punch: 2.8, transientBoost: 0.5 };
    const verseLinear = evaluateAudioMod(rawMod, 3.0, sampledAtKick);
    const verseHard = evaluateAudioMod(hardMod, 3.0, sampledAtKick);
    const kickHard = evaluateAudioMod(hardMod, 5.0, sampledAtKick);
    assert.ok(verseHard < verseLinear * 0.5, `Hard punch suppresses mid-level verse chatter (${verseHard.toFixed(3)} < ${(verseLinear * 0.5).toFixed(3)})`);
    assert.ok(kickHard > 0.85, `Hard punch + transient boost hits strongly on real kick (${kickHard.toFixed(3)})`);

    // 14c. Lissage zéro-phase (smoothMs = 260ms) : adoucit un pic brutal SANS décaler le centre temporel du pic !
    const smoothMod = { ...rawMod, smoothMs: 260 };
    const envRaw = computeAudioModEnvelope(rawMod, syntheticTimeline)!;
    const envSmooth = computeAudioModEnvelope(smoothMod, syntheticTimeline)!;
    const spikeIdx = Math.round(1.5 * fps);
    assert.ok(envSmooth.envelope[spikeIdx] < envRaw.envelope[spikeIdx] * 0.35, 'Zero-phase smoothing strongly softens 2-frame spike');
    assert.ok(envSmooth.envelope[spikeIdx - 3] > 0.01 && envSmooth.envelope[spikeIdx + 3] > 0.01, 'Zero-phase smoothing spreads symmetrically before AND after peak');

    // 14d. Falloff (releaseMs = 400ms, exponential vs instant) maintient l'énergie après un impact
    const falloffMod = { ...rawMod, releaseMs: 400, falloffMode: 'exponential' };
    const afterKickInstant = evaluateAudioMod(rawMod, 5.15, sampledAtKick);
    const afterKickFalloff = evaluateAudioMod(falloffMod, 5.15, sampledAtKick);
    assert.equal(afterKickInstant, 0, 'Instant falloff drops back to 0 right after short kick');
    assert.ok(afterKickFalloff > 0.25, `Exponential falloff sustains smooth tail after kick (${afterKickFalloff.toFixed(3)})`);

    // 14e. Sculpture directe sur Audio Modulation : Gommer le pic parasite à 1.5s & Booster uniquement le Drop [4.9..7.1s]
    const sculptedZones = normalizeAudioModZones([
        { id: 'z-erase', start: 1.35, end: 1.7, gain: 0, kind: 'erase' },
        { id: 'z-drop', start: 4.85, end: 7.1, gain: 1.9, kind: 'boost' },
    ]);
    assert.equal(evaluateZonesMultiplierAt(sculptedZones, 1.5), 0, 'Erase zone zeroes out unwanted spike at 1.5s');
    assert.ok(Math.abs(evaluateZonesMultiplierAt(sculptedZones, 5.5) - 1.9) < 1e-4, 'Boost zone multiplies drop at 5.5s by 1.9x');
    assert.equal(evaluateZonesMultiplierAt(sculptedZones, 3.0), 1, 'Outside zones, multiplier remains 1.0');

    const sculptedMod = { ...falloffMod, zones: sculptedZones };
    assert.equal(evaluateAudioMod(sculptedMod, 1.5, sampledAtKick), 0, 'Unwanted spike at 1.5s is completely erased in Audio Modulation output');
    const unboostedDrop = evaluateAudioMod(falloffMod, 5.02, sampledAtKick);
    const boostedDrop = evaluateAudioMod(sculptedMod, 5.02, sampledAtKick);
    assert.ok(boostedDrop > unboostedDrop * 1.7, `Drop is boosted >1.7x while verse stays untouched (${boostedDrop.toFixed(3)} vs ${unboostedDrop.toFixed(3)})`);

    // 14f. Bake Audio -> Keyframes & Outils de sculpture Timeline + Nouvelles courbes ('snap', 'expoIn', 'elastic')
    const fxDummy = { id: 'fx-glow', type: 'diffusionVeil', mix: 0.2, params: { strength: 0.3 } };
    const baked = bakeAudioModToKeyframes({
        entity: fxDummy,
        entityKind: 'fx',
        mod: { ...sculptedMod, target: 'mix', amount: 0.8 },
        bandsTimeline: syntheticTimeline,
        loop,
        fidelity: 'balanced',
    });
    assert.equal(baked.target, 'mix');
    assert.ok(baked.count >= 4 && baked.count < 160, `RDP-simplified baked keyframes count is compact and editable (${baked.count})`);
    const atErased = evaluateKeyframesAt(baked.keyframes, 1.5, 0.2);
    const atDrop = evaluateKeyframesAt(baked.keyframes, 5.02, 0.2);
    assert.ok(Math.abs(atErased - 0.2) < 0.03, `Baked curve preserves spike erasure near baseline 0.2 (${atErased.toFixed(3)})`);
    assert.ok(atDrop > 0.75, `Baked curve captures strong drop peak (${atDrop.toFixed(3)})`);

    // Outils de sculpture sur Keyframes (eraseKeyframesSpikesInRange, smoothKeyframesRange, scaleKeyframesPeaksInRange)
    const spikedKfs = [
        { id: 'k0', t: 0, value: 0.2, v: 0.2, curve: 'ease' },
        { id: 'k1', t: 1, value: 0.22, v: 0.22, curve: 'ease' },
        { id: 'k2', t: 2, value: 0.98, v: 0.98, curve: 'ease' }, // Pic indésirable !
        { id: 'k3', t: 3, value: 0.21, v: 0.21, curve: 'ease' },
        { id: 'k4', t: 4, value: 0.6, v: 0.6, curve: 'ease' },
    ];
    const deSpiked = eraseKeyframesSpikesInRange(spikedKfs, 1.5, 2.5, 0.2);
    assert.ok(deSpiked[2].value < 0.45, `eraseKeyframesSpikesInRange pulls down outlier spike from 0.98 to ${deSpiked[2].value}`);
    const smoothedKfs = smoothKeyframesRange(spikedKfs, 0, 4, 0.8);
    assert.ok(smoothedKfs[2].value < 0.75, `smoothKeyframesRange softens sharp peak from 0.98 to ${smoothedKfs[2].value}`);
    const boostedKfs = scaleKeyframesPeaksInRange(spikedKfs, 3.5, 4.5, 1.5, 0, 1, 0.2);
    assert.ok(Math.abs(boostedKfs[4].value - 0.8) < 1e-3, `scaleKeyframesPeaksInRange boosts drop peak from 0.6 to ${boostedKfs[4].value}`);

    // Nouvelles courbes d'interpolation Keyframe
    assert.ok(applyKeyframeCurve(0.25, 'snap') > 0.7, 'snap curve rises rapidly on impact');
    assert.ok(applyKeyframeCurve(0.25, 'expoIn') < 0.05, 'expoIn curve builds tension slowly then surges');
    assert.ok(applyKeyframeCurve(0.45, 'elastic') > 1.0, 'elastic curve overshoots 1.0 smoothly before settling');
    assert.equal(applyKeyframeCurve(1, 'elastic'), 1, 'elastic curve lands exactly at 1.0');

    // 14g. Audit de compatibilité native macOS (darwin) & Ubuntu/Linux (linux)
    const pkgFull = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
    assert.ok(pkgFull.scripts['dist:mac'] && pkgFull.scripts['dist:linux'], 'package.json defines dist:mac and dist:linux build scripts');
    assert.ok(pkgFull.build?.mac?.icon === 'build/icon.icns', 'macOS build uses build/icon.icns');
    assert.ok(pkgFull.build?.linux?.icon === 'build/icon.png', 'Ubuntu/Linux build uses build/icon.png');
    const macEntitlementsPath = path.resolve(process.cwd(), pkgFull.build.mac.entitlements);
    assert.ok(fs.existsSync(macEntitlementsPath), 'build/entitlements.mac.plist exists on disk');
    const plistText = fs.readFileSync(macEntitlementsPath, 'utf8');
    assert.ok(plistText.includes('com.apple.security.device.audio-input') && plistText.includes('com.apple.security.cs.allow-jit'), 'macOS entitlements allow JIT & audio input');

    const mainCjsText = fs.readFileSync(path.resolve(process.cwd(), 'electron/main.cjs'), 'utf8');
    const preloadCjsText = fs.readFileSync(path.resolve(process.cwd(), 'electron/preload.cjs'), 'utf8');
    const winBarText = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/KaonaWindowBar.js'), 'utf8');
    const exporterText = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/exporter.js'), 'utf8');

    assert.equal(pkgFull.version, '1.11.0', 'package.json version bumped to 1.11.0');
    assert.ok(preloadCjsText.includes("version: '1.11.0'") && preloadCjsText.includes('platform: process.platform'), 'preload.cjs exposes version 1.11.0 and process.platform');
    assert.ok(mainCjsText.includes('WebRTCPipeWireCapturer'), 'main.cjs enables PipeWire screen capture for Ubuntu Wayland');
    assert.ok(mainCjsText.includes('trafficLightPosition') && mainCjsText.includes('setupApplicationMenu'), 'main.cjs configures macOS native Traffic Lights & Edit/Window Menu');
    assert.ok(mainCjsText.includes('collectFontFilesRecursive') && mainCjsText.includes('/System/Library/Fonts/Supplemental'), 'main.cjs indexes macOS Supplemental & Ubuntu nested subdirectories recursively');
    assert.ok(mainCjsText.includes('Application Support') && mainCjsText.includes('XDG_CONFIG_HOME'), 'main.cjs resolves Kaona Suite paths across Windows, macOS & Linux XDG');
    assert.ok(winBarText.includes("api?.platform === 'darwin'"), 'KaonaWindowBar adapts top drag strip & hides duplicate Win32 buttons on macOS');
    assert.ok(exporterText.includes("{ id: 'vp9'"), 'exporter.js includes VP9 fallback codec for Linux/Ubuntu');

    // Verify all 15 official languages define all v1.10.0 i18n keys
    const v110Keys = [
        'v110.liveCurve',
        'v110.smoothing',
        'v110.impactPunch',
        'v110.eraseSpike',
        'v110.boostDrop',
        'v110.bakeKeyframes',
    ];
    for (const lang of SUPPORTED_LANGUAGES) {
        for (const k of v110Keys) {
            const val = t(k, undefined, lang.code);
            assert.ok(typeof val === 'string' && val.length > 0 && val !== k, `Missing v1.10.0 i18n key "${k}" in ${lang.code}`);
        }
    }

    console.log('✓ 14. Kaona Create v1.10.0 (Audio Modulation Pro : Aperçu Courbe, Smooth zéro-phase, Punch, Falloff, Gomme de Pics, Boost Drop, Bake en Keyframes + Compatibilité native macOS & Ubuntu) vérifié');
}

// ============================================================================
// 15. Kaona Create v1.11.0 — 6 Chantiers Production & Stabilité Critique
// ============================================================================
await (async () => {
    // 15a. Chantier #1 — Persistance illimitée IndexedDB + 5 Points de Restauration Anti-Crash + Récupération WebGL2 + Garde Export
    resetDraftPersistenceMemoryForTests();
    const bigPayload = 'L'.repeat(2_000_000); // > 1.4 MB localStorage mirror threshold
    const baseProj = {
        version: 1,
        loop: 7.5,
        output: { format: 'vert1080', fps: 60 },
        layers: [{ id: 'l1', kind: 'generator', name: 'Aurora', visible: true, scale: 1, x: 0, y: 0 }],
        effects: [{ id: 'fx1', type: 'deepGlow', enabled: true, lutPayload: bigPayload }],
        audioTracks: [],
    };
    const saveRes1 = await saveDraftToStore(baseProj, {
        name: 'Projet Lourd LUT',
        docId: 'doc-heavy-1',
        forceSnapshot: true,
        reason: 'initial',
        nowMs: 1_000_000,
    });
    assert.ok(saveRes1.ok && saveRes1.snapshotCreated && saveRes1.sizeBytes > 2_000_000, 'IndexedDB draft store saves >2 MB payloads without 5 MB localStorage failure');

    const loadedHeavy = await loadDraftFromStore();
    assert.ok(loadedHeavy && loadedHeavy.project.loop === 7.5 && loadedHeavy.name === 'Projet Lourd LUT', 'loadDraftFromStore restores full >2 MB working draft cleanly');

    // Create 6 more distinct snapshots -> rolling cap must stay at MAX_RECOVERY_SNAPSHOTS (5)
    for (let i = 1; i <= 6; i++) {
        await saveDraftToStore(
            { ...baseProj, loop: 4 + i, layers: [{ id: `l-${i}`, kind: 'video', visible: true }] },
            { name: `Étape ${i}`, forceSnapshot: true, reason: 'step', nowMs: 1_000_000 + i * 100_000 },
        );
    }
    const snaps = await listDraftRecoverySnapshots();
    assert.equal(snaps.length, MAX_RECOVERY_SNAPSHOTS, `Recovery snapshots capped at ${MAX_RECOVERY_SNAPSHOTS} rolling points`);
    assert.equal(snaps[0].name, 'Étape 6', 'Newest recovery snapshot is first in list');
    assert.equal(snaps[snaps.length - 1].name, 'Étape 2', 'Oldest snapshots beyond 5 are rotated out');

    const restoredSnap = await restoreDraftRecoverySnapshot(snaps[2].id);
    assert.ok(restoredSnap && restoredSnap.project.loop === 8, 'restoreDraftRecoverySnapshot returns deep-cloned project from chosen snapshot');
    await clearDraftRecoverySnapshots();
    assert.equal((await listDraftRecoverySnapshots()).length, 0, 'clearDraftRecoverySnapshots empties recovery snapshot history');

    const studioSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/Studio.js'), 'utf8');
    const engineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/engine.js'), 'utf8');
    const mainSrc = fs.readFileSync(path.resolve(process.cwd(), 'electron/main.cjs'), 'utf8');
    assert.ok(
        studioSrc.includes('webglcontextlost') && studioSrc.includes('webglcontextrestored') && engineSrc.includes('isContextLost'),
        'WebGL2 context loss & transparent restoration wired in Studio.js and engine.js',
    );
    assert.ok(
        mainSrc.includes("'kaona-create:set-export-busy'") && studioSrc.includes('setExportBusy'),
        'Window close guard during active video export wired between Studio.js and Electron main.cjs',
    );

    // 15b. Chantier #2 — Manipulation Directe sur le Canevas (OBB, Hit-Test, Poignées, Magnétisme) & Safe Zones
    assert.equal(SAFE_ZONE_PRESETS.length, 7, '7 Safe Zone presets available (off, tiktok, reels, shorts, spotifyCanvas, thirds, broadcast)');
    assert.ok(SAFE_ZONE_BY_ID.tiktok.dangerZones.length === 3 && SAFE_ZONE_BY_ID.spotifyCanvas.dangerZones.length === 2, 'TikTok and Spotify Canvas danger zones defined');

    const centerBounds = computeLayerStageBounds(
        { id: 'lay-a', kind: 'video', visible: true, x: 0, y: 0, scale: 1, rotation: 0 },
        1920,
        1080,
    );
    assert.ok(centerBounds && Math.abs(centerBounds.cxPx - 960) < 0.01 && Math.abs(centerBounds.cyPx - 540) < 0.01, 'Centered layer maps to exact stage center (960, 540)');
    assert.ok(pointInLayerStageBounds(960, 540, centerBounds, 0), 'Point inside OBB hits layer');

    const smallTopLayer = { id: 'top-logo', kind: 'image', visible: true, x: 0.4, y: 0.25, scale: 0.25, rotation: 30 };
    const bgLayer = { id: 'bg-vid', kind: 'video', visible: true, x: 0, y: 0, scale: 1, rotation: 0 };
    const topBounds = computeLayerStageBounds(smallTopLayer, 1920, 1080);
    assert.ok(topBounds !== null, 'Rotated top layer bounds computed');
    const hitAtLogo = hitTestStageLayers([bgLayer, smallTopLayer], topBounds.cxPx, topBounds.cyPx, 1920, 1080, {
        isRenderedFn: isVisualLayerRendered,
    });
    assert.equal(hitAtLogo?.id, 'top-logo', 'Click hit-test selects topmost rendered layer at its rotated center');
    const hitAtCorner = hitTestStageLayers([bgLayer, smallTopLayer], 120, 920, 1920, 1080, {
        isRenderedFn: isVisualLayerRendered,
    });
    assert.equal(hitAtCorner?.id, 'bg-vid', 'Click outside top logo falls through to background layer');

    // Solo respected during canvas hit-testing
    const soloBgHit = hitTestStageLayers(
        [{ ...bgLayer, solo: true }, smallTopLayer],
        topBounds.cxPx,
        topBounds.cyPx,
        1920,
        1080,
        { isRenderedFn: isVisualLayerRendered },
    );
    assert.equal(soloBgHit?.id, 'bg-vid', 'Non-soloed top layer is ignored by hit-test when background layer is Solo');

    const snappedCenter = snapLayerPosition(0.012, -0.015, 16 / 9);
    assert.ok(snappedCenter.x === 0 && snappedCenter.y === 0 && snappedCenter.guideU === 0.5 && snappedCenter.guideV === 0.5, 'snapLayerPosition snaps near-center coordinates to (0,0) with 0.5 center guides');
    const snappedThird = snapLayerPosition((16 / 9) / 6 + 0.01, 1 / 6 - 0.008, 16 / 9);
    assert.ok(Math.abs(snappedThird.guideU! - 2 / 3) < 1e-4 && Math.abs(snappedThird.guideV! - 1 / 3) < 1e-4, 'snapLayerPosition snaps to Rule-of-Thirds intersections');
    assert.deepEqual(snapRotationDegrees(46.8), { deg: 45, snapped: true }, 'snapRotationDegrees snaps near 45°');
    assert.equal(normalizeAngleDeg(270), -90, 'normalizeAngleDeg wraps 270° to -90°');

    // 15c. Chantier #3 — Association Native `.kaonacreate`, Instance Unique Electron & Routeur Universel Drag & Drop
    assert.equal(classifyStudioDroppedFile('clip-master.kaonacreate'), 'archive');
    assert.equal(classifyStudioDroppedFile('paroles-refrain.lrc'), 'subtitles');
    assert.equal(classifyStudioDroppedFile('couplet.srt'), 'subtitles');
    assert.equal(classifyStudioDroppedFile('BebasNeue-Regular.otf'), 'font');
    assert.equal(classifyStudioDroppedFile('Projection_Print.CUBE'), 'lut');
    assert.equal(classifyStudioDroppedFile('helmet.glb'), 'model3d');
    assert.equal(classifyStudioDroppedFile('preset-scene.json'), 'projectJson');
    assert.equal(classifyStudioDroppedFile('master-24bit.wav'), 'audio');
    assert.equal(classifyStudioDroppedFile('rush-camera.mov'), 'visual');
    assert.equal(classifyStudioDroppedFile('notes.txt'), 'unknown');

    const pkgCheck = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));
    assert.equal(pkgCheck.build?.fileAssociations?.[0]?.ext, 'kaonacreate', 'package.json registers .kaonacreate native OS file association');
    const nsisBuilderSrc = fs.readFileSync(path.resolve(process.cwd(), 'scripts/build-windows-installer.mjs'), 'utf8');
    assert.ok(
        nsisBuilderSrc.includes('Software\\\\Classes\\\\.kaonacreate') && nsisBuilderSrc.includes('SHChangeNotify'),
        'NSIS Windows installer registers HKCU .kaonacreate file association & refreshes Explorer shell icons',
    );
    assert.ok(
        mainSrc.includes('requestSingleInstanceLock')
        && mainSrc.includes("'second-instance'")
        && mainSrc.includes("'open-file'")
        && mainSrc.includes("'kaona-create:consume-startup-archive'"),
        'Electron main.cjs handles single-instance lock, Windows/Linux argv & macOS open-file for .kaonacreate',
    );

    // 15d. Chantier #4 — Export « Pack Release Musicale » + Smart Reframe Auto + Validation Spotify Canvas + Afficher dans le dossier
    assert.equal(RELEASE_EXPORT_PRESETS.length, 5, '5 Release Export Presets configured');
    assert.equal(RELEASE_PRESET_BY_ID.spotify_canvas.includeAudio, false, 'Spotify Canvas preset automatically mutes audio');
    const invalidCanvasCheck = validatePlatformPreset('spotify_canvas', { loop: 24 });
    assert.ok(!invalidCanvasCheck.valid && invalidCanvasCheck.warning && invalidCanvasCheck.recommendedLoop === 8, 'Spotify Canvas flags >8s loop and recommends 8s clamp');
    const validCanvasCheck = validatePlatformPreset('spotify_canvas', { loop: 7.2 });
    assert.ok(validCanvasCheck.valid && !validCanvasCheck.warning, 'Spotify Canvas accepts 7.2s loop');
    assert.ok(
        studioSrc.includes('smartReframeProject') && studioSrc.includes('runBatchExport') && mainSrc.includes("'kaona-create:reveal-in-folder'"),
        'Batch Export integrates Smart Reframe per target ratio and native reveal-in-folder IPC',
    );

    // 15e. Chantier #5 — Productivité Timeline & Calques : Solo Visuel, Duplication Effet/Calque (Ctrl+D) & Alt+Glisser
    const layersForSolo = [
        { id: 'v1', visible: true, solo: false },
        { id: 'v2', visible: true, solo: true },
        { id: 'v3', visible: false, solo: true },
    ];
    assert.equal(isVisualLayerRendered(layersForSolo[0], layersForSolo), false, 'Non-soloed layer hidden when another visible layer is Solo');
    assert.equal(isVisualLayerRendered(layersForSolo[1], layersForSolo), true, 'Visible Solo layer is rendered');
    assert.equal(isVisualLayerRendered(layersForSolo[2], layersForSolo), false, 'Muted/hidden layer stays hidden even with solo flag');

    const origFx = {
        id: 'fx-orig',
        type: 'halation',
        enabled: true,
        params: { intensity: 0.72, radius: 0.4 },
        keyframes: { intensity: [{ id: 'k1', t: 0, value: 0.2, v: 0.2, curve: 'ease' }] },
        audioMods: { intensity: { enabled: true, band: 'bass', amount: 0.5 } },
    };
    const dupFx = cloneVisualEffect(origFx);
    assert.ok(dupFx && dupFx.id !== origFx.id && dupFx.params.intensity === 0.72, 'cloneVisualEffect creates distinct effect ID with preserved params');
    dupFx.params.intensity = 0.1;
    dupFx.keyframes.intensity[0].value = 0.99;
    assert.equal(origFx.params.intensity, 0.72, 'cloneVisualEffect deep-clones params without mutating source');
    assert.equal(origFx.keyframes.intensity[0].value, 0.2, 'cloneVisualEffect deep-clones keyframes without mutating source');

    const origSeg = { id: 'seg-1', start: 0.5, end: 2.5, fadeIn: 0.2, fadeOut: 0.2 };
    const clonedSeg = cloneTimelineSegment(origSeg, 3.0, 5.0);
    assert.ok(clonedSeg && clonedSeg.id !== origSeg.id && clonedSeg.start === 3 && clonedSeg.end === 5 && clonedSeg.fadeIn === 0.2, 'cloneTimelineSegment creates independent shifted segment for Alt+Drag');

    const origClip = createAudioClip({ id: 'ac-1', name: 'Kick.wav', start: 0, end: 2, duration: 2 });
    const clonedClip = cloneAudioClip(origClip, 4, 6);
    assert.ok(clonedClip && clonedClip.id !== origClip.id && clonedClip.start === 4 && clonedClip.end === 6, 'cloneAudioClip creates independent shifted audio clip for Alt+Drag');

    // 15f. Chantier #6 — Code-Splitting Vite, Lazy Modals, Libération RAM & Pack 15 Langues v1.11.0
    const viteCfgSrc = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.js'), 'utf8');
    const appJsxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.jsx'), 'utf8');
    assert.ok(viteCfgSrc.includes('manualChunks') && viteCfgSrc.includes('i18n-catalog') && viteCfgSrc.includes('vendor-mediabunny'), 'vite.config.js configures modular manualChunks code-splitting');
    assert.ok(appJsxSrc.includes('lazy(') && studioSrc.includes('Suspense'), 'App.jsx and Studio.js lazy-load heavy views and modals on demand');
    assert.ok(studioSrc.includes('releaseMedia(baseId)'), 'replaceWorkingCopy revokes unused Blob URLs to prevent RAM leaks');

    const v111Keys = [
        'v111.safeZones',
        'v111.recoveryTitle',
        'v111.restorePoint',
        'v111.revealInFolder',
        'v111.releasePack',
        'v111.soloActive',
        'v111.gpuRestored',
    ];
    for (const lang of SUPPORTED_LANGUAGES) {
        for (const k of v111Keys) {
            const val = t(k, undefined, lang.code);
            assert.ok(typeof val === 'string' && val.length > 0 && val !== k, `Missing v1.11.0 i18n key "${k}" in ${lang.code}`);
        }
    }

    // 15g. Garde Globale QA : Zéro clé t('...') orpheline sur tout src/, SAFE_ZONE_PRESETS, TRACK_MATTE_MODES, BugReportModal & Version 1.11.0
    assert.equal(BUG_REPORT_APP_VERSION, '1.11.0', 'BUG_REPORT_APP_VERSION matches 1.11.0');
    for (const sz of SAFE_ZONE_PRESETS) {
        assert.ok(
            typeof sz.icon === 'string' && sz.icon.length > 0 &&
            typeof sz.labelFr === 'string' && sz.labelFr.length > 0 &&
            typeof sz.labelEn === 'string' && sz.labelEn.length > 0,
            `SAFE_ZONE_PRESETS[${sz.id}] defines icon, labelFr and labelEn`,
        );
    }
    for (const tm of TRACK_MATTE_MODES) {
        assert.ok(tm.id && tm.value === tm.id && tm.label, `TRACK_MATTE_MODES[${tm.id}] defines consistent id, value and label`);
    }

    const projLibSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/ProjectLibrary.js'), 'utf8');
    assert.ok(
        projLibSrc.includes('BugReportModal') && projLibSrc.includes('onOpenBugReport'),
        'ProjectLibrary.js mounts BugReportModal and wires onOpenBugReport into SettingsModal',
    );
    const cmdModalsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/StudioCommandModals.js'), 'utf8');
    assert.ok(
        cmdModalsSrc.includes('const { t, tx, trLabel, trVisualCategory, trAudioCategory } = useI18n()'),
        'CommandPaletteDialog destructures tx from useI18n()',
    );

    // 15h. Standard UI Unifié Kaona Player / Kaona Capture (Kaona Inter, Wordmark, Barre 3 contrôles, Paramètres bas-gauche, Bug Report haut-droite Paramètres & Lancer au démarrage)
    assert.ok(fs.existsSync(path.resolve(process.cwd(), 'src/assets/fonts/inter-latin.woff2')), 'inter-latin.woff2 embedded in src/assets/fonts/');
    assert.ok(fs.existsSync(path.resolve(process.cwd(), 'src/assets/fonts/inter-latin-ext.woff2')), 'inter-latin-ext.woff2 embedded in src/assets/fonts/');
    const indexCssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    assert.ok(
        indexCssSrc.includes('font-family: "Kaona Inter"') && indexCssSrc.includes('--k-font:') && indexCssSrc.includes('.brand__light'),
        'src/index.css declares Kaona Inter @font-face, --k-font and .brand__light wordmark classes',
    );
    const winBarSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/KaonaWindowBar.js'), 'utf8');
    assert.ok(
        !winBarSrc.includes('onOpenSettings') && !winBarSrc.includes('onOpenBugReport') && !winBarSrc.includes('langMenuOpen'),
        'KaonaWindowBar.js contains ONLY the 3 native window controls (no utility buttons)',
    );
    const settingsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/emptyheaded/SettingsModal.js'), 'utf8');
    assert.ok(
        settingsSrc.includes('onOpenBugReport') && settingsSrc.includes('launchAtStartup') && settingsSrc.includes('handleThemeChange'),
        'SettingsModal.js hosts Report a Bug (top-right), Theme selector, Shortcuts and Launch at startup',
    );
    assert.ok(
        mainSrc.includes("'kaona-create:get-launch-at-startup'") && mainSrc.includes("'kaona-create:set-launch-at-startup'"),
        'Electron main.cjs handles OS Launch-at-Startup IPC (Windows/macOS/Linux)',
    );

    const collectJsFiles = (dir: string): string[] => {
        const out: string[] = [];
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) out.push(...collectJsFiles(full));
            else if (/\.(js|jsx|mjs|ts|tsx)$/.test(ent.name)) out.push(full);
        }
        return out;
    };
    const allSrcFiles = collectJsFiles(path.resolve(process.cwd(), 'src'));
    const usedI18nKeys = new Set<string>();
    const keyRe = /\bt\(\s*['"]([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+)['"]/g;
    for (const file of allSrcFiles) {
        const txt = fs.readFileSync(file, 'utf8');
        let m: RegExpExecArray | null;
        while ((m = keyRe.exec(txt)) !== null) {
            usedI18nKeys.add(m[1]);
        }
    }
    assert.ok(usedI18nKeys.size >= 150, `Collected ${usedI18nKeys.size} t('...') keys across src/`);
    for (const lang of SUPPORTED_LANGUAGES) {
        for (const k of usedI18nKeys) {
            const resolved = t(k, undefined, lang.code);
            assert.ok(
                typeof resolved === 'string' && resolved.length > 0 && resolved !== k,
                `Unresolved t('${k}') key in language "${lang.code}"`,
            );
        }
    }

    console.log(`✓ 15. Kaona Create v1.11.0 (Auto-Save IndexedDB & 5 Snapshots, Gizmo Canevas & Safe Zones, .kaonacreate Natif & Smart Drop, Pack Release Musicale, Solo/Ctrl+D/Alt+Drag, Code-Splitting, RAM & ${usedI18nKeys.size} clés i18n × 15 langues) vérifié`);
})();

// ============================================================================
// 16. 5 Nouvelles Fonctionnalités Créatives (Parallaxe 3D, Color Match LUT, Variations 🎲, Palette Auto & Step-Frame/Echo Ghost)
// ============================================================================
{
    // 16a. Parallaxe 3D Depth-Map
    const w = 16;
    const h = 12;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const p = (y * w + x) * 4;
            rgba[p] = Math.round((x / w) * 255);
            rgba[p + 1] = Math.round((y / h) * 255);
            rgba[p + 2] = 180;
            rgba[p + 3] = 255;
        }
    }
    const depth = estimateDepthMapFromPixels(rgba, w, h);
    assert.equal(depth.length, w * h, 'Depth map matches pixel dimensions');
    const b64 = Buffer.from(depth).toString('base64');
    const decoded = decodeDepthMapToRgba({ width: w, height: h, dataB64: b64 });
    assert.ok(decoded && decoded.rgba.length === w * h * 4, 'decodeDepthMapToRgba restores RGBA8 texture buffer');
    const offset = computeDepthParallaxOffset(
        { depthParallaxEnabled: true, depthParallaxStrength: 0.05, depthAutoSway: 0.8, depthAudioBand: 'bass' },
        3,
        12,
        { enabled: true, x: 0.2, y: -0.1 },
        { bass: 0.5 },
    );
    assert.ok(offset.strength > 0.05 && Number.isFinite(offset.shiftX) && Number.isFinite(offset.shiftY), 'computeDepthParallaxOffset drives 3D relief from loop, camera & audio');

    // 16b. Color Match -> .cube 3D LUT
    const srcStats = computeLabStatsFromPixels(rgba, 1);
    const warmRgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
        warmRgba[i * 4] = 235;
        warmRgba[i * 4 + 1] = 150;
        warmRgba[i * 4 + 2] = 75;
        warmRgba[i * 4 + 3] = 255;
    }
    const tgtStats = computeLabStatsFromPixels(warmRgba, 1);
    const matchLut = generateColorMatchCubeLut(srcStats, tgtStats, { size: 17, strength: 1.0, name: 'Warm Film' });
    assert.equal(matchLut.size, 17, 'Color Match generates 17x17x17 3D LUT');
    assert.ok(matchLut.cubeText.includes('LUT_3D_SIZE 17') && matchLut.dataB64.length > 100, 'Color Match exports valid .cube text and GPU dataB64');

    // 16c. Explorateur de Variations (6 pistes)
    const vars = generateEffectVariations([], 42);
    assert.equal(vars.length, 6, 'Variations Explorer produces 6 distinct creative variations');
    assert.ok(vars.every((v) => Array.isArray(v.effects) && v.effects.length > 0), 'Every variation contains a valid effects stack');

    // 16d. Extraction de Palette & Harmonisation Projet
    const palette = extractHarmonicPaletteFromPixels(rgba, w, h);
    assert.equal(palette.colors.length, 5, 'extractHarmonicPaletteFromPixels extracts 5 harmonic colors');
    const harmonized = applyPaletteToProject(
        {
            layers: [
                { id: 'v1', kind: 'visualizer', colors: ['#000000', '#111111', '#222222'] },
                { id: 'p1', kind: 'particles', colors: ['#000000', '#111111', '#222222'] },
                { id: 't1', kind: 'lyrics', textColor: '#ffffff', accentColor: '#ff0000' },
            ],
            effects: [],
        },
        palette,
        'all',
    );
    assert.equal(harmonized.layers[0].colors[0], palette.primary, 'Harmonizer updates visualizer primary color');
    assert.equal(harmonized.layers[2].accentColor, palette.accent, 'Harmonizer updates lyrics active word accent color');

    // 16e. Step-Frame (Posterize Time) & Echo Ghost Freeze
    assert.ok(POSTERIZE_FPS_PRESETS.some((p) => p.value === 8), '8 fps Wong Kar-wai preset present');
    assert.equal(quantizeLayerTime(0.31, 8, 10), 0.25, 'quantizeLayerTime snaps 0.31s to 0.25s at 8 fps');
    assert.equal(quantizeLayerTime(0.31, 0, 10), 0.31, 'quantizeLayerTime preserves smooth time when posterizeFps=0');
    const echo = computeEchoGhostState({ echoGhostEnabled: true, echoGhostCount: 5, echoGhostDecay: 0.6, echoGhostAudioBand: 'bass' }, { bass: 0.9 });
    assert.ok(echo.enabled && echo.count === 5 && echo.decay > 0.5, 'computeEchoGhostState evaluates audio-triggered ghost persistence');

    console.log('✓ 16. 5 Nouvelles Fonctionnalités Créatives (Parallaxe 3D Depth-Map, Color Match LUT .cube, Variations 🎲, Palette Auto & Step-Frame/Echo Ghost) vérifié');
}

console.log('=== TOUS LES TESTS KAONA CREATE SONT PASSÉS AVEC SUCCÈS ===');
