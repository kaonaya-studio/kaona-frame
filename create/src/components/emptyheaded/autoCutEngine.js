// Kaona Create v1.8.0 — 🪄 Auto-Cut Beat Sync (Magic Wand Automatic Musical Montage Engine)
// Slices and alternates visual layers on musical beats / transients / drops, stepping clip source
// offsets (golden-ratio shot variety), optional GPU NLE transitions, and punchy beat Speed-Ramps!

export const AUTO_CUT_DIVISIONS = [
    { id: 'beat1', beats: 1, label: 'Chaque Temps (1/4 · Montage Rapide)' },
    { id: 'beat2', beats: 2, label: 'Demi-Mesure (1/2 · Rythme Clip)' },
    { id: 'beat4', beats: 4, label: 'Mesure Entière (1 Bar · Cinématique)' },
    { id: 'drops', beats: 'drops', label: 'Adaptatif sur les Drops & Transitoires' },
];

export const AUTO_CUT_TRANSITION_MODES = [
    { id: 'hard', label: 'Cut Franc sur le Temps (Hard Cut)' },
    { id: 'whipPan', label: 'Whip Pan Nerveux (GPU)' },
    { id: 'flashHalation', label: 'Flash Pellicule & Halation' },
    { id: 'glitchCut', label: 'Glitch & Découpe Numérique' },
    { id: 'zoomPortal', label: 'Portail Zoom Dynamique' },
    { id: 'cyclePro', label: 'Alternance VJ Dynamique (Cycle)' },
];

const CYCLE_GPU_TRANSITIONS = ['whipPan', 'flashHalation', 'glitchCut', 'zoomPortal', 'prismWipe'];
const GOLDEN_STEP = 0.38196601125;

/**
 * Resolves the sorted array of cut timestamps `[0, t1, t2, ..., loop]` from:
 * 1. Explicit `beatMarkers` (detected BPM transients / user beat grid),
 * 2. Spectral `bandsTimeline` bass/RMS onset peaks (when markers aren't computed yet),
 * 3. Musical `bpm` grid fallback (default 120 BPM).
 */
export function extractBeatGrid(project, options = {}) {
    const loop = Math.max(1, Number(project?.loop) || 12);
    const division = options.division || 'beat2';
    const minCutDur = Math.max(0.18, Number(options.minCutDurationSec) || 0.24);
    const bpm = Math.max(45, Math.min(220, Number(options.bpm || project?.bpm || 120)));

    let rawBeats = [];
    if (Array.isArray(options.beatMarkers) && options.beatMarkers.length >= 2) {
        rawBeats = options.beatMarkers
            .map((b) => Number(typeof b === 'object' ? b.t : b))
            .filter((t) => Number.isFinite(t) && t > 0.05 && t < loop - 0.05)
            .sort((a, b) => a - b);
    } else if (options.bandsTimeline && Array.isArray(options.bandsTimeline.bass) && options.bandsTimeline.bass.length > 8) {
        const bass = options.bandsTimeline.bass;
        const fps = Math.max(10, Number(options.bandsTimeline.fps) || 60);
        for (let i = 2; i < bass.length - 2; i++) {
            const cur = bass[i];
            const prev = (bass[i - 1] + bass[i - 2]) * 0.5;
            if (cur > 0.28 && cur - prev > 0.1 && cur >= bass[i - 1] && cur >= bass[i + 1]) {
                const t = i / fps;
                if (t > 0.1 && t < loop - 0.1 && (!rawBeats.length || t - rawBeats[rawBeats.length - 1] >= 0.26)) {
                    rawBeats.push(t);
                }
            }
        }
    }

    if (rawBeats.length < 2) {
        const beatSec = 60 / bpm;
        for (let t = beatSec; t < loop - 0.08; t += beatSec) {
            rawBeats.push(Number(t.toFixed(4)));
        }
    }

    // Group beats according to musical division
    let selectedCuts = [];
    if (division === 'drops') {
        const bassArr = options.bandsTimeline?.bass;
        const fps = Math.max(10, Number(options.bandsTimeline?.fps) || 60);
        for (let i = 0; i < rawBeats.length; i++) {
            const t = rawBeats[i];
            let localEnergy = 0.5;
            if (Array.isArray(bassArr) && bassArr.length) {
                const bIdx = Math.min(bassArr.length - 1, Math.max(0, Math.round(t * fps)));
                localEnergy = bassArr[bIdx] || 0;
            }
            // High energy drop: cut every beat; mid energy: every 2 beats; calm intro/outro: every 4 beats
            const stride = localEnergy > 0.58 ? 1 : localEnergy > 0.3 ? 2 : 4;
            if (i % stride === 0) {
                selectedCuts.push(t);
            }
        }
    } else {
        const step = division === 'beat1' ? 1 : division === 'beat4' ? 4 : 2;
        for (let i = step - 1; i < rawBeats.length; i += step) {
            selectedCuts.push(rawBeats[i]);
        }
    }

    // Enforce minimum cut duration and include [0 ... loop] boundaries
    const bounds = [0];
    for (const c of selectedCuts) {
        if (c - bounds[bounds.length - 1] >= minCutDur && loop - c >= minCutDur) {
            bounds.push(Number(c.toFixed(3)));
        }
    }
    bounds.push(Number(loop.toFixed(3)));
    return bounds;
}

/**
 * Pure, undo-friendly 🪄 Auto-Cut Beat Sync montage generator.
 * - If multiple visual layers are eligible: alternates rhythmically across layers without back-to-back repeats,
 *   assigning each layer a clean `segments` array of cuts (+ small transition overlap when GPU transitions are active).
 * - If a single video layer is eligible: slices that single layer into rhythmic jump-cuts on the beat,
 *   stepping `clipOffset` across the source video duration so every beat jumps to a fresh angle/moment!
 */
export function applyBeatAutoCut(project, options = {}) {
    if (!project || !Array.isArray(project.layers) || project.layers.length === 0) {
        return { project, cutCount: 0, affectedLayerIds: [] };
    }

    const loop = Math.max(1, Number(project.loop) || 12);
    const transitionMode = options.transitionMode || 'hard';
    const addSpeedRamp = Boolean(options.addSpeedRamp);
    const varyOffsets = options.varyOffsets !== false;
    const mediaInfo = options.mediaInfo || {};

    const targetSet = Array.isArray(options.targetLayerIds) && options.targetLayerIds.length > 0
        ? new Set(options.targetLayerIds)
        : null;

    // Eligible layers: user-picked IDs, or visible footage/generator/model3d layers (leave Lyrics/Visualizer overlays untouched by default!)
    let candidates = project.layers.filter((l) => {
        if (targetSet) return targetSet.has(l.id);
        if (l.visible === false) return false;
        return l.kind === 'video' || l.kind === 'image' || l.kind === 'generator' || l.kind === 'model3d' || l.kind === 'live';
    });
    if (candidates.length === 0) {
        candidates = project.layers.filter((l) => l.visible !== false);
    }
    if (candidates.length === 0) {
        return { project, cutCount: 0, affectedLayerIds: [] };
    }

    const bounds = extractBeatGrid(project, options);
    const intervalCount = bounds.length - 1;
    if (intervalCount < 1) {
        return { project, cutCount: 0, affectedLayerIds: [] };
    }

    const segmentsByLayerId = new Map(candidates.map((l) => [l.id, []]));
    const shotCountByLayerId = new Map(candidates.map((l) => [l.id, 0]));
    const speedKfsByLayerId = new Map(candidates.map((l) => [l.id, []]));

    const isHardCut = transitionMode === 'hard';

    for (let i = 0; i < intervalCount; i++) {
        const segStart = bounds[i];
        const segEnd = bounds[i + 1];
        const segDur = segEnd - segStart;
        const chosenLayer = candidates[i % candidates.length];
        const shotIdx = shotCountByLayerId.get(chosenLayer.id) || 0;
        shotCountByLayerId.set(chosenLayer.id, shotIdx + 1);

        const transType = isHardCut
            ? 'dissolve'
            : transitionMode === 'cyclePro'
                ? CYCLE_GPU_TRANSITIONS[i % CYCLE_GPU_TRANSITIONS.length]
                : transitionMode;

        const overlap = (!isHardCut && candidates.length > 1 && i > 0)
            ? Math.min(0.22, segDur * 0.28)
            : 0;
        const fadeInSec = (!isHardCut && i > 0)
            ? Number(Math.min(0.24, Math.max(0.08, segDur * 0.28)).toFixed(3))
            : 0;

        // Compute varied source clipOffset so each cut reveals a distinct part of the source video!
        let clipOffset = 0;
        if (varyOffsets && chosenLayer.kind === 'video') {
            const infoDur = Number(mediaInfo[chosenLayer.id]?.duration || chosenLayer.sourceDuration || 0);
            if (infoDur > segDur + 0.5) {
                const maxStart = Math.max(0.2, infoDur - segDur - 0.15);
                clipOffset = Number((((shotIdx * GOLDEN_STEP) % 1) * maxStart).toFixed(3));
            } else {
                // Even without metadata duration, step by 1.35s per cut (wrapped cleanly by layerClipTimes!)
                clipOffset = Number(((shotIdx * 1.35) % 16).toFixed(3));
            }
        }

        segmentsByLayerId.get(chosenLayer.id).push({
            id: `acut-${chosenLayer.id}-${i}`,
            start: Number(Math.max(0, segStart - overlap).toFixed(3)),
            end: Number(segEnd.toFixed(3)),
            fadeInSec,
            fadeOutSec: 0,
            fadeCurve: 'smooth',
            transitionIn: transType,
            clipOffset,
        });

        if (addSpeedRamp && chosenLayer.kind === 'video' && segDur >= 0.25) {
            const kfs = speedKfsByLayerId.get(chosenLayer.id);
            kfs.push(
                { t: Number((segStart + 0.01).toFixed(3)), v: 1.85, curve: 'ease' },
                { t: Number((segStart + segDur * 0.45).toFixed(3)), v: 0.72, curve: 'ease' },
                { t: Number((segEnd - 0.02).toFixed(3)), v: 1.15, curve: 'linear' },
            );
        }
    }

    const affectedIds = [];
    const nextLayers = project.layers.map((layer) => {
        if (!segmentsByLayerId.has(layer.id)) return layer;
        const segs = segmentsByLayerId.get(layer.id);
        if (!segs || !segs.length) return layer;
        affectedIds.push(layer.id);

        const nextLayer = {
            ...layer,
            visible: true,
            fitLoop: layer.kind === 'video' && varyOffsets ? false : layer.fitLoop,
            timelineStart: segs[0].start,
            timelineEnd: segs[segs.length - 1].end,
            segments: segs,
        };

        if (addSpeedRamp && layer.kind === 'video') {
            const kfs = speedKfsByLayerId.get(layer.id) || [];
            if (kfs.length) {
                nextLayer.fitLoop = false;
                nextLayer.keyframes = {
                    ...(layer.keyframes || {}),
                    speed: kfs.sort((a, b) => a.t - b.t),
                };
            }
        }
        return nextLayer;
    });

    return {
        project: {
            ...project,
            layers: nextLayers,
        },
        cutCount: intervalCount,
        affectedLayerIds: affectedIds,
        beatBounds: bounds,
    };
}
