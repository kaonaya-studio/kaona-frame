// =============================================================================
// livePerformance.js — Live Performance Macros, WebMIDI Controller & Automation
// Curve Recorder (Ramer-Douglas-Peucker Keyframe Simplification) for Kaona Create.
// Pure JavaScript (zero JSX) so Node/TSX test suites and React share the exact engine.
// =============================================================================

import { getParamKeyframes, upsertKeyframe } from './timeline';

export const MIDI_MAP_STORAGE_KEY = 'kaona:create:midi-map-v1';

export const DEFAULT_PERFORMANCE_PADS = [
    { pad: 1, key: '1', effectType: 'zoom', paramKey: 'mix', idleValue: 0, activeValue: 0.85, label: 'Zoom Impact', color: '#f43f5e' },
    { pad: 2, key: '2', effectType: 'glitch', paramKey: 'mix', idleValue: 0, activeValue: 0.9, label: 'Glitch Slice', color: '#fb923c' },
    { pad: 3, key: '3', effectType: 'datamosh', paramKey: 'mix', idleValue: 0, activeValue: 0.85, label: 'Datamosh', color: '#a855f7' },
    { pad: 4, key: '4', effectType: 'halation', paramKey: 'mix', idleValue: 0, activeValue: 0.92, label: 'Flash Halation', color: '#fbbf24' },
    { pad: 5, key: '5', effectType: 'chroma', paramKey: 'mix', idleValue: 0, activeValue: 0.9, label: 'Chroma Split', color: '#38bdf8' },
    { pad: 6, key: '6', effectType: 'kaleido', paramKey: 'mix', idleValue: 0, activeValue: 0.85, label: 'Kaleido Spin', color: '#34d399' },
    { pad: 7, key: '7', effectType: 'crt', paramKey: 'mix', idleValue: 0, activeValue: 0.85, label: 'CRT Club', color: '#818cf8' },
    { pad: 8, key: '8', effectType: 'thermal', paramKey: 'mix', idleValue: 0, activeValue: 0.9, label: 'Thermal Vision', color: '#f472b6' },
];

/**
 * Perpendicular distance of point `pt` from line segment `[start, end]`
 * in normalized `(time / timeSpan, value / valueSpan)` space.
 */
function perpendicularDistanceNormalized(pt, start, end, timeSpan, valueSpan) {
    const x0 = pt.t / timeSpan;
    const y0 = pt.value / valueSpan;
    const x1 = start.t / timeSpan;
    const y1 = start.value / valueSpan;
    const x2 = end.t / timeSpan;
    const y2 = end.value / valueSpan;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-12) {
        return Math.hypot(x0 - x1, y0 - y1);
    }
    const proj = Math.max(0, Math.min(1, ((x0 - x1) * dx + (y0 - y1) * dy) / lenSq));
    const px = x1 + proj * dx;
    const py = y1 + proj * dy;
    return Math.hypot(x0 - px, y0 - py);
}

/**
 * Simplifies a dense 60 Hz recorded stream of `{ t, value }` automation samples
 * into clean, smooth Timeline Keyframes using Ramer-Douglas-Peucker (RDP).
 *
 * @param {Array<{t: number, value: number, curve?: string}>} samples
 * @param {object} options
 * @param {number} [options.epsilon=0.018] Normalized tolerance (0..1)
 * @param {number} [options.valueSpan=1] Full parameter range (max - min)
 * @param {number} [options.maxPoints=48] Upper bound on emitted keyframes
 * @param {string} [options.curve='ease'] Default interpolation curve
 */
export function simplifyKeyframesRDP(samples, {
    epsilon = 0.018,
    valueSpan = 1,
    maxPoints = 48,
    curve = 'ease',
} = {}) {
    if (!Array.isArray(samples) || samples.length === 0) return [];
    const sorted = [...samples]
        .filter((s) => s && Number.isFinite(s.t) && Number.isFinite(s.value))
        .sort((a, b) => a.t - b.t);
    if (sorted.length <= 2) {
        return sorted.map((s, idx) => ({
            id: `kf-rec-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            t: Number(s.t.toFixed(4)),
            value: Number(s.value.toFixed(4)),
            curve: s.curve || curve,
        }));
    }

    // Deduplicate near-identical timestamps (< 6 ms apart)
    const dedup = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
        const prev = dedup[dedup.length - 1];
        if (sorted[i].t - prev.t >= 0.006) {
            dedup.push(sorted[i]);
        } else {
            dedup[dedup.length - 1] = sorted[i];
        }
    }
    if (dedup.length <= 2) {
        return dedup.map((s, idx) => ({
            id: `kf-rec-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            t: Number(s.t.toFixed(4)),
            value: Number(s.value.toFixed(4)),
            curve: s.curve || curve,
        }));
    }

    const timeSpan = Math.max(0.1, dedup[dedup.length - 1].t - dedup[0].t);
    const vSpan = Math.max(1e-4, Math.abs(Number(valueSpan) || 1));

    const runRdp = (tol) => {
        const keep = new Uint8Array(dedup.length);
        keep[0] = 1;
        keep[dedup.length - 1] = 1;
        const stack = [[0, dedup.length - 1]];

        while (stack.length > 0) {
            const [first, last] = stack.pop();
            if (last <= first + 1) continue;
            let maxDist = -1;
            let splitIdx = -1;
            for (let i = first + 1; i < last; i++) {
                const d = perpendicularDistanceNormalized(dedup[i], dedup[first], dedup[last], timeSpan, vSpan);
                if (d > maxDist) {
                    maxDist = d;
                    splitIdx = i;
                }
            }
            if (maxDist > tol && splitIdx !== -1) {
                keep[splitIdx] = 1;
                stack.push([first, splitIdx], [splitIdx, last]);
            }
        }

        const out = [];
        for (let i = 0; i < dedup.length; i++) {
            if (keep[i]) out.push(dedup[i]);
        }
        return out;
    };

    let tol = Math.max(0.002, Number(epsilon) || 0.018);
    let simplified = runRdp(tol);
    let guard = 0;
    while (simplified.length > maxPoints && guard < 8) {
        tol *= 1.55;
        simplified = runRdp(tol);
        guard++;
    }

    return simplified.map((s, idx) => ({
        id: `kf-rec-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        t: Number(s.t.toFixed(4)),
        value: Number(s.value.toFixed(4)),
        curve: s.curve || curve,
    }));
}

/**
 * Merges a batch of recorded automation tracks into `project` (effects & layers),
 * replacing existing keyframes inside each recorded `[tMin, tMax]` overdub window
 * while keeping keyframes outside that window intact!
 *
 * Track key format:
 *   - `fx:<effectId>:<paramKey>`
 *   - `layer:<layerId>:<paramKey>`
 */
export function commitRecordedAutomationToProject(project, recordedTracksMap, effectDefsByType = {}) {
    if (!project || !recordedTracksMap || recordedTracksMap.size === 0) {
        return { project, committedCount: 0, totalKeyframes: 0 };
    }

    let nextLayers = [...(project.layers || [])];
    let nextEffects = [...(project.effects || [])];
    let committedCount = 0;
    let totalKeyframes = 0;
    const loop = Math.max(0.1, Number(project.loop) || 60);

    for (const [trackKey, trackData] of recordedTracksMap.entries()) {
        const samples = trackData?.samples;
        if (!Array.isArray(samples) || samples.length < 2) continue;

        const [scope, entityId, paramKey] = String(trackKey).split(':');
        if (!scope || !entityId || !paramKey) continue;

        let valueSpan = Number(trackData.valueSpan) || 1;
        if (scope === 'fx' && paramKey !== 'mix') {
            const fxObj = nextEffects.find((e) => e.id === entityId);
            const def = fxObj ? effectDefsByType[fxObj.type] : null;
            const pDef = def?.params?.find((p) => p.key === paramKey);
            if (pDef && Number.isFinite(pDef.max - pDef.min)) {
                valueSpan = Math.max(1e-4, pDef.max - pDef.min);
            }
        } else if (scope === 'layer') {
            if (paramKey === 'rotation') valueSpan = 360;
            else if (paramKey === 'scale') valueSpan = 3.9;
            else if (paramKey === 'x' || paramKey === 'y') valueSpan = 2;
        }

        const simplified = simplifyKeyframesRDP(samples, {
            epsilon: trackData.isPad ? 0.008 : 0.018,
            valueSpan,
            maxPoints: 56,
            curve: trackData.isPad ? 'linear' : 'ease',
        });
        if (simplified.length === 0) continue;

        const tMin = simplified[0].t;
        const tMax = simplified[simplified.length - 1].t;

        const applyOverdub = (entity) => {
            const existing = getParamKeyframes(entity, paramKey).filter((kf) => kf.t < tMin - 0.02 || kf.t > tMax + 0.02);
            let updated = {
                ...entity,
                showInTimeline: true,
                keyframes: {
                    ...(entity.keyframes || {}),
                    [paramKey]: existing,
                },
            };
            for (const kf of simplified) {
                updated = upsertKeyframe(updated, paramKey, kf.t, kf.value, kf.curve, loop);
            }
            return updated;
        };

        if (scope === 'fx') {
            const idx = nextEffects.findIndex((e) => e.id === entityId);
            if (idx >= 0) {
                nextEffects[idx] = applyOverdub(nextEffects[idx]);
                committedCount += 1;
                totalKeyframes += simplified.length;
            }
        } else if (scope === 'layer') {
            const idx = nextLayers.findIndex((l) => l.id === entityId);
            if (idx >= 0) {
                nextLayers[idx] = applyOverdub(nextLayers[idx]);
                committedCount += 1;
                totalKeyframes += simplified.length;
            }
        }
    }

    return {
        project: {
            ...project,
            layers: nextLayers,
            effects: nextEffects,
        },
        committedCount,
        totalKeyframes,
    };
}

export function readStoredMidiBindings() {
    try {
        if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(MIDI_MAP_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') return parsed;
            }
        }
    } catch {
        // Ignore storage error
    }
    return {};
}

export function writeStoredMidiBindings(bindings) {
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(MIDI_MAP_STORAGE_KEY, JSON.stringify(bindings || {}));
        }
    } catch {
        // Ignore storage error
    }
}

/**
 * Parses a standard 3-byte WebMIDI message (`Uint8Array`) into a normalized descriptor.
 */
export function parseMidiMessage(data) {
    if (!data || data.length < 2) return null;
    const status = data[0] & 0xf0;
    const channel = (data[0] & 0x0f) + 1;
    const d1 = data[1] & 0x7f;
    const d2 = data.length > 2 ? (data[2] & 0x7f) : 0;

    if (status === 0xb0) {
        // Control Change (Knob / Fader)
        return {
            kind: 'cc',
            channel,
            code: d1,
            id: `cc:${channel}:${d1}`,
            label: `CC ${d1} (Ch ${channel})`,
            normalized: d2 / 127,
        };
    }
    if (status === 0x90 && d2 > 0) {
        // Note On (Pad)
        return {
            kind: 'note',
            channel,
            code: d1,
            id: `note:${channel}:${d1}`,
            label: `Note ${d1} (Ch ${channel})`,
            normalized: Math.max(0.25, d2 / 127),
            pressed: true,
        };
    }
    if (status === 0x80 || (status === 0x90 && d2 === 0)) {
        // Note Off
        return {
            kind: 'note',
            channel,
            code: d1,
            id: `note:${channel}:${d1}`,
            label: `Note ${d1} (Ch ${channel})`,
            normalized: 0,
            pressed: false,
        };
    }
    return null;
}
