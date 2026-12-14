// Timeline NLE multipiste modulaire de Kaona Create (/visuals).
//
// Ce module contient toute la logique temporelle pure et déterministe partagée
// entre l'aperçu temps réel (Studio.js), le moteur WebGL2 (engine.js), le
// moteur WebAudio (audioEngine.js) et le worker d'export MP4 (export.worker.js) :
//   - Rétrocompatibilité à 100 % : un calque ou un effet sans métadonnées de
//     timeline couvre [0, loop] avec fadeIn = 0 et fadeOut = 0 (gain = 1).
//   - Segments temporels par calque visuel (déplacement, rognage, découpe S/Ctrl+K
//     au Playhead, fondus d'entrée/sortie, et Crossfades en X).
//   - Enveloppes temporelles d'activation par effet (plage [start, end] et
//     Fade-In / Fade-Out progressifs sur u_mix).
//   - Pistes audio modulaires (clips multiples, découpe, offset, gain -∞ dB à +12 dB,
//     Mute/Solo, vitesse/pitch, Fade-In/Out et Crossfade Audio automatique Equal-Power cos/sin).
//   - Magnétisme temporel (Snapping) sur la tête de lecture, les bords de clips et la grille BPM.

import {
    computeMatchMoveOffset,
    computeStabilizationTransform,
    evaluateHandheldCameraShake,
} from './motionTracker';
import { evaluateAudioModPro } from './audioModEngine';

export const FADE_CURVES = [
    { value: 'ease', label: 'Courbe en S (Ease-In/Out)' },
    { value: 'linear', label: 'Linéaire' },
    { value: 'cos', label: 'Puissance constante (Cos/Sin)' },
];

export const AUDIO_TRACK_COLORS = [
    '#38bdf8', // cyan
    '#34d399', // emerald
    '#f472b6', // pink
    '#fbbf24', // amber
    '#a78bfa', // violet
    '#fb923c', // orange
];

export const AUDIO_REACTIVE_BANDS = [
    { value: 'off', label: 'Désactivé (aucune réactivité audio)' },
    { value: 'sub', label: 'Sub-Basses (20 – 60 Hz · Sub / 808)' },
    { value: 'bass', label: 'Basses (60 – 250 Hz · Kick & Basse)' },
    { value: 'mids', label: 'Médiums (250 – 2 000 Hz · Snare, Voix & Synthés)' },
    { value: 'highs', label: 'Aigus (2 – 16 kHz · Hi-Hats & Air)' },
    { value: 'rms', label: 'Niveau global (RMS Master)' },
];

export const AUDIO_MOD_MODES = [
    { value: 'instant', label: 'Direct / Enveloppe (Instant)' },
    { value: 'pulse', label: 'Impulsion / Transitoire (Peak Trigger)' },
    { value: 'accumulate', label: 'Intégrateur / Accumulate (Avance sur le beat)' },
];

export const KEYFRAME_CURVES = [
    { value: 'ease', label: 'Courbe en S (Smooth Bézier)' },
    { value: 'linear', label: 'Linéaire' },
    { value: 'easeOut', label: 'Décélération (Ease-Out)' },
    { value: 'easeIn', label: 'Accélération (Ease-In)' },
    { value: 'bezier', label: 'Bézier tendu (S-Curve forte)' },
    { value: 'snap', label: 'Impact Sec (Snap Punch)' },
    { value: 'expoIn', label: 'Montée Drop (Expo-In)' },
    { value: 'elastic', label: 'Rebond Souple (Overshoot)' },
    { value: 'hold', label: 'Palier (Hold / Constant)' },
];

export const GENERATOR_MODES = [
    {
        id: 'plasma',
        index: 0,
        label: 'Plasma Organique (Liquid Silk)',
        colors: ['#bdabe8', '#38bdf8', '#0d061f'],
    },
    {
        id: 'terrain3d',
        index: 1,
        label: 'Terrain Filaire 3D (Synth Canyon)',
        colors: ['#f472b6', '#38bdf8', '#070412'],
    },
    {
        id: 'nebula',
        index: 2,
        label: 'Nébuleuse Raymarching (Cosmic Cloud)',
        colors: ['#c084fc', '#22d3ee', '#05030d'],
    },
    {
        id: 'kineticType',
        index: 3,
        label: 'Typographie Cinétique Audio-Réactive',
        colors: ['#ffffff', '#bdabe8', '#090614'],
    },
    {
        id: 'laserClub',
        index: 4,
        label: 'Grille Laser Club (Volumetric Beams)',
        colors: ['#34d399', '#818cf8', '#04060d'],
    },
    {
        id: 'voronoiCaustics',
        index: 5,
        label: 'Cristaux & Caustiques Voronoi',
        colors: ['#67e8f9', '#a78bfa', '#060c18'],
    },
    {
        id: 'vjTunnel',
        index: 6,
        label: 'Néon · Tunnel infini 3D',
        colors: ['#38bdf8', '#f472b6', '#060312'],
    },
    {
        id: 'kaleidoMandala',
        index: 7,
        label: 'Scène · Mandala kaléidoscopique',
        colors: ['#c084fc', '#fb923c', '#070414'],
    },
    {
        id: 'liquidLight70s',
        index: 8,
        label: 'Liquid Light Show 70s (Huiles & Encres)',
        colors: ['#fb923c', '#ec4899', '#120726'],
    },
    {
        id: 'auroraMesh',
        index: 9,
        label: 'Aurora Gradient Mesh (Voile Soyeux & Duotone)',
        colors: ['#fbbf24', '#f97316', '#0b0a16'],
    },
];

export const GENERATOR_GRADIENT_PRESETS = [
    {
        id: 'duotoneAmberNight',
        kind: 'duotone',
        label: 'Duotone · Ambre & Nuit',
        colors: ['#fbbf24', '#f97316', '#0b0a16'],
    },
    {
        id: 'duotoneCrimsonInk',
        kind: 'duotone',
        label: 'Duotone · Carmin & Encre',
        colors: ['#fb7185', '#e11d48', '#09060d'],
    },
    {
        id: 'duotoneCobaltCream',
        kind: 'duotone',
        label: 'Duotone · Cobalt & Crème',
        colors: ['#fef3c7', '#3b82f6', '#060c1f'],
    },
    {
        id: 'duotoneEmeraldGold',
        kind: 'duotone',
        label: 'Duotone · Émeraude & Or',
        colors: ['#fde68a', '#10b981', '#04120e'],
    },
    {
        id: 'duotoneLavenderPlum',
        kind: 'duotone',
        label: 'Duotone · Lavande & Prune',
        colors: ['#e9d5ff', '#8b5cf6', '#0d061a'],
    },
    {
        id: 'monochromeSilver',
        kind: 'duotone',
        label: 'Duotone · Platine & Graphite',
        colors: ['#f8fafc', '#64748b', '#090b10'],
    },
    {
        id: 'sunsetGolden',
        kind: 'mesh',
        label: 'Analog · Couchant doré',
        colors: ['#fde68a', '#ea580c', '#1c0b19'],
    },
    {
        id: 'liquidPsyche70s',
        kind: 'mesh',
        label: '70s Oil · Mandarine & Magenta',
        colors: ['#fb923c', '#ec4899', '#120726'],
    },
    {
        id: 'auroraBoreal',
        kind: 'mesh',
        label: 'Aurora · Céladon & Violet',
        colors: ['#5eead4', '#a855f7', '#050914'],
    },
    {
        id: 'peachRoseMesh',
        kind: 'mesh',
        label: 'Mesh · Pêche & Rose Poudré',
        colors: ['#fed7aa', '#f472b6', '#180916'],
    },
];

export function getGeneratorModeIndex(mode) {
    if (typeof mode === 'number' && Number.isFinite(mode)) {
        return Math.max(0, Math.min(GENERATOR_MODES.length - 1, Math.round(mode)));
    }
    const found = GENERATOR_MODES.find((m) => m.id === mode);
    return found ? found.index : 0;
}

export const TRANSITION_TYPES = [
    { id: 'dissolve', index: 0, label: 'Fondu enchaîné (Dissolve)', badge: '⇄ X' },
    { id: 'whipPan', index: 1, label: 'Whip Pan (Motion Blur)', badge: 'Whip' },
    { id: 'flashHalation', index: 2, label: 'Flash Halation', badge: 'Flash' },
    { id: 'lumaMelt', index: 3, label: 'Luma Melt (Fonte Liquide)', badge: 'Melt' },
    { id: 'glitchCut', index: 4, label: 'Glitch Cut (Cyber Slice)', badge: 'Glitch' },
    { id: 'datamoshBridge', index: 5, label: 'Datamosh Bridge (P-Frame)', badge: 'Mosh' },
    { id: 'zoomPortal', index: 6, label: 'Zoom Portal (Hyper-Lens)', badge: 'Portal' },
    { id: 'prismWipe', index: 7, label: 'Prisme & Verre Liquide', badge: 'Prisme' },
];

export function getTransitionTypeIndex(type) {
    if (typeof type === 'number' && Number.isFinite(type)) {
        return Math.max(0, Math.min(TRANSITION_TYPES.length - 1, Math.round(type)));
    }
    const found = TRANSITION_TYPES.find((tr) => tr.id === type);
    return found ? found.index : 0;
}

/**
 * Évalue une courbe d'interpolation entre deux keyframes sur u dans [0, 1].
 */
export function applyKeyframeCurve(u, curve = 'ease') {
    const x = Math.min(1, Math.max(0, Number(u) || 0));
    if (curve === 'hold') return x >= 0.9999 ? 1 : 0;
    if (curve === 'linear') return x;
    if (curve === 'easeIn') return x * x * x;
    if (curve === 'easeOut') {
        const inv = 1 - x;
        return 1 - inv * inv * inv;
    }
    if (curve === 'snap') {
        const inv = 1 - x;
        return 1 - inv * inv * inv * inv * inv;
    }
    if (curve === 'expoIn') {
        return x <= 0 ? 0 : (Math.pow(2, 8 * x) - 1) / 255;
    }
    if (curve === 'elastic') {
        if (x <= 0 || x >= 1) return x;
        return 1 - Math.pow(2, -8 * x) * Math.cos(x * Math.PI * 2.5);
    }
    if (curve === 'bezier') {
        // Smootherstep quintique (pente nulle et courbure nulle aux bornes, transition franche au milieu)
        return x * x * x * (x * (x * 6 - 15) + 10);
    }
    // Courbe en S (Hermite cubique lisse) par défaut
    return x * x * (3 - 2 * x);
}

/**
 * Retourne la liste triée des keyframes d'un paramètre donné sur un calque ou un effet.
 */
export function getParamKeyframes(entity, paramKey) {
    const list = entity?.keyframes?.[paramKey];
    if (!Array.isArray(list) || list.length === 0) return [];
    return [...list]
        .filter((k) => k && Number.isFinite(Number(k.t)) && Number.isFinite(Number(k.value ?? k.v)))
        .map((k, idx) => {
            const val = Number(k.value ?? k.v);
            return {
                id: k.id || `kf-${paramKey}-${idx}`,
                t: Math.max(0, Number(k.t)),
                value: val,
                v: val,
                curve: k.curve === 'smooth' ? 'ease' : (k.curve || 'ease'),
            };
        })
        .sort((a, b) => a.t - b.t);
}

/**
 * Indique si une entité possède des keyframes (sur un paramètre précis ou sur n'importe quel paramètre).
 */
export function hasKeyframes(entity, paramKey = null) {
    if (!entity?.keyframes || typeof entity.keyframes !== 'object') return false;
    if (paramKey) {
        return Array.isArray(entity.keyframes[paramKey]) && entity.keyframes[paramKey].length > 0;
    }
    return Object.values(entity.keyframes).some((arr) => Array.isArray(arr) && arr.length > 0);
}

/**
 * Compte le nombre total de keyframes sur une entité.
 */
export function countEntityKeyframes(entity) {
    if (!entity?.keyframes || typeof entity.keyframes !== 'object') return 0;
    let total = 0;
    for (const arr of Object.values(entity.keyframes)) {
        if (Array.isArray(arr)) total += arr.length;
    }
    return total;
}

/**
 * Évalue la valeur interpolée d'une piste de keyframes à l'instant t.
 */
export function evaluateKeyframesAt(keyframesList, t, fallbackValue = 0) {
    if (!Array.isArray(keyframesList) || keyframesList.length === 0) return fallbackValue;
    const sorted = keyframesList.length > 1
        ? [...keyframesList].sort((a, b) => a.t - b.t)
        : keyframesList;
    if (t <= sorted[0].t) return Number(sorted[0].value);
    const last = sorted[sorted.length - 1];
    if (t >= last.t) return Number(last.value);

    for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        if (t >= a.t && t <= b.t) {
            const span = Math.max(1e-5, b.t - a.t);
            const u = (t - a.t) / span;
            const w = applyKeyframeCurve(u, a.curve || 'ease');
            return Number(a.value) + (Number(b.value) - Number(a.value)) * w;
        }
    }
    return Number(last.value);
}

/**
 * Ajoute ou met à jour un keyframe à l'instant t sur `entity.keyframes[paramKey]`.
 */
export function upsertKeyframe(entity, paramKey, t, value, curve = 'ease') {
    const time = Number(Math.max(0, Number(t) || 0).toFixed(4));
    const val = Number(Number(value).toFixed(6));
    const existing = getParamKeyframes(entity, paramKey);
    const nearIdx = existing.findIndex((k) => Math.abs(k.t - time) <= 0.035);
    let nextList;
    if (nearIdx >= 0) {
        nextList = existing.map((k, i) => (
            i === nearIdx
                ? { ...k, t: time, value: val, curve: curve || k.curve || 'ease' }
                : k
        ));
    } else {
        nextList = [
            ...existing,
            {
                id: `kf-${paramKey}-${Math.random().toString(36).slice(2, 8)}`,
                t: time,
                value: val,
                curve: curve || 'ease',
            },
        ].sort((a, b) => a.t - b.t);
    }
    return {
        ...entity,
        keyframes: {
            ...(entity.keyframes || {}),
            [paramKey]: nextList,
        },
    };
}

/**
 * Supprime un keyframe par son ID (ou proche de l'instant t) sur `entity.keyframes[paramKey]`.
 */
export function deleteKeyframe(entity, paramKey, kfIdOrTime) {
    const existing = getParamKeyframes(entity, paramKey);
    const nextList = existing.filter((k) => {
        if (typeof kfIdOrTime === 'string') return k.id !== kfIdOrTime;
        return Math.abs(k.t - Number(kfIdOrTime)) > 0.04;
    });
    const nextMap = { ...(entity.keyframes || {}) };
    if (nextList.length > 0) {
        nextMap[paramKey] = nextList;
    } else {
        delete nextMap[paramKey];
    }
    return {
        ...entity,
        keyframes: Object.keys(nextMap).length > 0 ? nextMap : undefined,
    };
}

/**
 * Évalue un modulateur audio :
 *   - Filtre par plage [threshold (Min Gate) .. ceiling (Max Peak)]
 *   - Supporte les modes 'instant', 'pulse' et 'accumulate'
 *   - Supporte le profilage temporel complet (punch, transientBoost, attackMs, releaseMs,
 *     falloffMode, smoothMs zéro-phase) ainsi que les zones sculptées (gommer pic / booster drop)
 */
export function evaluateAudioMod(mod, a, b, explicitBandsTimeline = null) {
    const isObjA = a && typeof a === 'object';
    const audioBands = isObjA ? a : b;
    const t = isObjA ? (Number(b) || 0) : (Number(a) || 0);
    return evaluateAudioModPro(mod, t, audioBands, explicitBandsTimeline);
}

/**
 * Normalise la liste des modulateurs audio d'un effet ou d'un calque
 * (compatible avec `audioMod` simple et `audioMods` multiple).
 */
export function getEntityAudioMods(entity, defaultTarget = 'mix') {
    const out = [];
    if (Array.isArray(entity?.audioMods) && entity.audioMods.length > 0) {
        for (const m of entity.audioMods) {
            if (m && m.band && m.band !== 'off') out.push(m);
        }
    } else if (entity?.audioMod && entity.audioMod.band && entity.audioMod.band !== 'off') {
        out.push({
            target: defaultTarget,
            ...entity.audioMod,
        });
    }
    return out;
}

/**
 * Évalue une courbe de fondu normalisée sur u dans [0, 1].
 */
export function applyFadeCurve(u, curve = 'ease') {
    const x = Math.min(1, Math.max(0, Number(u) || 0));
    if (curve === 'linear') return x;
    if (curve === 'cos') return Math.sin(x * Math.PI * 0.5);
    // Courbe en S (Hermite cubique lisse) par défaut
    return x * x * (3 - 2 * x);
}

/**
 * Convertit un gain en décibels (-60..+12 dB) en facteur d'amplitude linéaire.
 * En dessous de -59.5 dB, considéré comme -∞ dB (silence total = 0).
 */
export function dbToLinear(db) {
    const v = Number(db);
    if (!Number.isFinite(v)) return 1;
    if (v <= -59.5) return 0;
    return Math.pow(10, Math.min(12, v) / 20);
}

/**
 * Convertit un facteur linéaire en dB (-60 à +12).
 */
export function linearToDb(lin) {
    const v = Number(lin);
    if (!Number.isFinite(v) || v <= 0.001) return -60;
    return Math.max(-60, Math.min(12, 20 * Math.log10(v)));
}

/**
 * Formate un gain en dB pour l'interface (« -∞ dB », « 0.0 dB », « +3.5 dB »).
 */
export function formatDb(db) {
    const v = Number(db ?? 0);
    if (!Number.isFinite(v) || v <= -59.5) return '-∞ dB';
    return `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`;
}

/**
 * Formate un temps en secondes au format timecode NLE `mm:ss:ff`.
 */
export function formatTimecode(sec, fps = 60) {
    const s = Math.max(0, Number(sec) || 0);
    const rate = Math.max(1, Math.round(Number(fps) || 60));
    const totalFrames = Math.floor(s * rate + 1e-4);
    const ff = totalFrames % rate;
    const totalSec = Math.floor(totalFrames / rate);
    const ss = totalSec % 60;
    const mm = Math.floor(totalSec / 60);
    return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
}

/**
 * Indique si un calque possède une découpe ou enveloppe temporelle personnalisée.
 */
export function hasLayerTimelineEdits(layer, loop) {
    if (!layer) return false;
    if (Array.isArray(layer.segments) && layer.segments.length > 0) return true;
    const L = Math.max(0.1, Number(loop) || 1);
    const start = Number(layer.timelineStart) || 0;
    const end = layer.timelineEnd === undefined || layer.timelineEnd === null ? L : Number(layer.timelineEnd);
    const fi = Number(layer.fadeInSec) || 0;
    const fo = Number(layer.fadeOutSec) || 0;
    const hasGpuTrans = Boolean(layer.transitionIn && layer.transitionIn !== 'dissolve' && fi > 1e-4);
    return start > 1e-4 || Math.abs(end - L) > 1e-4 || fi > 1e-4 || fo > 1e-4 || hasGpuTrans;
}

/**
 * Retourne la liste normalisée des segments temporels d'un calque sur [0, loop].
 */
export function getLayerSegments(layer, loop) {
    const L = Math.max(0.1, Number(loop) || 1);
    if (Array.isArray(layer?.segments) && layer.segments.length > 0) {
        return layer.segments.map((seg, idx) => {
            const start = Math.max(0, Math.min(L - 0.02, Number(seg.start) || 0));
            const rawEnd = seg.end === undefined || seg.end === null ? L : Number(seg.end);
            const end = Math.max(start + 0.02, Math.min(L, Number.isFinite(rawEnd) ? rawEnd : L));
            const span = end - start;
            const fadeInSec = Math.max(0, Math.min(span, Number(seg.fadeInSec) || 0));
            const fadeOutSec = Math.max(0, Math.min(span, Number(seg.fadeOutSec) || 0));
            return {
                id: seg.id || `${layer.id || 'layer'}-seg-${idx}`,
                start,
                end,
                fadeInSec,
                fadeOutSec,
                fadeCurve: seg.fadeCurve || layer.fadeCurve || 'ease',
                transitionIn: seg.transitionIn || (idx === 0 ? layer.transitionIn : null) || 'dissolve',
                clipOffset: Number(seg.clipOffset) || 0,
            };
        });
    }
    const start = Math.max(0, Math.min(L - 0.02, Number(layer?.timelineStart) || 0));
    const rawEnd = layer?.timelineEnd === undefined || layer?.timelineEnd === null ? L : Number(layer.timelineEnd);
    const end = Math.max(start + 0.02, Math.min(L, Number.isFinite(rawEnd) ? rawEnd : L));
    const span = end - start;
    const fadeInSec = Math.max(0, Math.min(span, Number(layer?.fadeInSec) || 0));
    const fadeOutSec = Math.max(0, Math.min(span, Number(layer?.fadeOutSec) || 0));
    return [{
        id: `${layer?.id || 'layer'}-seg-0`,
        start,
        end,
        fadeInSec,
        fadeOutSec,
        fadeCurve: layer?.fadeCurve || 'ease',
        transitionIn: layer?.transitionIn || 'dissolve',
        clipOffset: 0,
    }];
}

/**
 * Synchronise les propriétés de premier niveau (`timelineStart`, `timelineEnd`,
 * `fadeInSec`, `fadeOutSec`, `fadeCurve`, `transitionIn`) avec `segments` sur un calque ou un effet.
 */
export function syncSegmentsToEntity(entity, segments, loop) {
    const L = Math.max(0.1, Number(loop) || 1);
    if (!Array.isArray(segments) || segments.length === 0) {
        return {
            ...entity,
            timelineStart: 0,
            timelineEnd: null,
            fadeInSec: 0,
            fadeOutSec: 0,
            transitionIn: 'dissolve',
            segments: undefined,
        };
    }
    const sorted = [...segments].sort((a, b) => a.start - b.start);
    if (sorted.length === 1 && !(sorted[0].clipOffset > 1e-4)) {
        const s = sorted[0];
        const trans = s.transitionIn || entity.transitionIn || 'dissolve';
        const isFull = s.start <= 1e-4 && Math.abs(s.end - L) <= 1e-3 && s.fadeInSec <= 1e-4 && s.fadeOutSec <= 1e-4 && trans === 'dissolve';
        return {
            ...entity,
            timelineStart: isFull ? 0 : Number(s.start.toFixed(4)),
            timelineEnd: Math.abs(s.end - L) <= 1e-3 ? null : Number(s.end.toFixed(4)),
            fadeInSec: Number((s.fadeInSec || 0).toFixed(4)),
            fadeOutSec: Number((s.fadeOutSec || 0).toFixed(4)),
            fadeCurve: s.fadeCurve || entity.fadeCurve || 'ease',
            transitionIn: trans,
            segments: undefined,
        };
    }
    return {
        ...entity,
        timelineStart: Number(sorted[0].start.toFixed(4)),
        timelineEnd: Number(sorted[sorted.length - 1].end.toFixed(4)),
        fadeInSec: Number((sorted[0].fadeInSec || 0).toFixed(4)),
        fadeOutSec: Number((sorted[sorted.length - 1].fadeOutSec || 0).toFixed(4)),
        transitionIn: sorted[0].transitionIn || entity.transitionIn || 'dissolve',
        segments: sorted.map((s) => ({
            ...s,
            start: Number(s.start.toFixed(4)),
            end: Number(s.end.toFixed(4)),
            fadeInSec: Number((s.fadeInSec || 0).toFixed(4)),
            fadeOutSec: Number((s.fadeOutSec || 0).toFixed(4)),
            transitionIn: s.transitionIn || 'dissolve',
            clipOffset: Number((s.clipOffset || 0).toFixed(4)),
        })),
    };
}

/**
 * Calcule les zones de chevauchement (Crossfade en X / Transition GPU) entre segments ou clips d'une même piste.
 */
export function computeTrackCrossfades(items) {
    if (!Array.isArray(items) || items.length < 2) return [];
    const sorted = [...items].sort((a, b) => a.start - b.start);
    const out = [];
    for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        if (a.end > b.start + 1e-4) {
            const start = b.start;
            const end = Math.min(a.end, b.end);
            if (end > start + 1e-4) {
                const trans = b.transitionIn || 'dissolve';
                const trMeta = TRANSITION_TYPES.find((tr) => tr.id === trans) || TRANSITION_TYPES[0];
                out.push({
                    id: `xfade-${a.id}-${b.id}`,
                    fromId: a.id,
                    toId: b.id,
                    start,
                    end,
                    duration: end - start,
                    transition: trans,
                    badge: trMeta.badge,
                });
            }
        }
    }
    return out;
}

/**
 * Gain interne d'un segment isolé (Fade-In et Fade-Out aux poignées supérieures).
 */
export function segmentEnvelopeGain(seg, t) {
    if (!seg || t < seg.start || t > seg.end) return 0;
    const span = Math.max(1e-4, seg.end - seg.start);
    const curve = seg.fadeCurve || 'ease';
    let gain = 1;
    const fi = Math.min(span, Math.max(0, Number(seg.fadeInSec) || 0));
    const fo = Math.min(span, Math.max(0, Number(seg.fadeOutSec) || 0));
    if (fi > 1e-4 && t - seg.start < fi) {
        gain *= applyFadeCurve((t - seg.start) / fi, curve);
    }
    if (fo > 1e-4 && seg.end - t < fo) {
        gain *= applyFadeCurve((seg.end - t) / fo, curve);
    }
    return Math.min(1, Math.max(0, gain));
}

/**
 * Évalue une liste de segments temporels à l'instant t dans [0, loop).
 * Gère les fondus d'entrée/sortie et les Crossfades en X lorsque deux segments se chevauchent.
 */
export function evaluateSegmentsAt(segments, t) {
    if (!Array.isArray(segments) || segments.length === 0) {
        return {
            active: true,
            visible: true,
            gain: 1,
            primary: null,
            secondary: null,
            crossfadeMix: 0,
            transitionType: 'dissolve',
            transitionProgress: 0,
        };
    }
    const hits = segments.filter((s) => t >= s.start && t <= s.end);
    if (hits.length === 0) {
        return {
            active: false,
            visible: false,
            gain: 0,
            primary: null,
            secondary: null,
            crossfadeMix: 0,
            transitionType: 'dissolve',
            transitionProgress: 0,
        };
    }
    if (hits.length === 1) {
        const seg = hits[0];
        const trans = seg.transitionIn || 'dissolve';
        const span = Math.max(1e-4, seg.end - seg.start);
        const curve = seg.fadeCurve || 'ease';
        const fi = Math.min(span, Math.max(0, Number(seg.fadeInSec) || 0));
        const fo = Math.min(span, Math.max(0, Number(seg.fadeOutSec) || 0));
        const inFadeIn = fi > 1e-4 && t - seg.start < fi;

        if (trans !== 'dissolve' && inFadeIn) {
            // GPU shader transition handles the entry progression; keep layer opaque (modulo fadeOut)
            const foGain = fo > 1e-4 && seg.end - t < fo ? applyFadeCurve((seg.end - t) / fo, curve) : 1;
            const prog = applyFadeCurve((t - seg.start) / fi, curve);
            const active = foGain > 1e-5 && prog > 1e-5;
            return {
                active,
                visible: active,
                gain: Math.min(1, Math.max(0, foGain)),
                primary: seg,
                secondary: null,
                crossfadeMix: 0,
                transitionType: trans,
                transitionProgress: prog,
            };
        }

        const gain = segmentEnvelopeGain(seg, t);
        const active = gain > 1e-5;
        return {
            active,
            visible: active,
            gain,
            primary: seg,
            secondary: null,
            crossfadeMix: 0,
            transitionType: 'dissolve',
            transitionProgress: 0,
        };
    }
    // Deux segments qui se chevauchent : Crossfade en X / Transition GPU entre le segment sortant (a) et le segment entrant (b)
    hits.sort((a, b) => a.start - b.start);
    const a = hits[0];
    const b = hits[1];
    const ovStart = b.start;
    const ovEnd = Math.min(a.end, b.end);
    const ovSpan = Math.max(1e-4, ovEnd - ovStart);
    const u = Math.min(1, Math.max(0, (t - ovStart) / ovSpan));
    const mix = applyFadeCurve(u, b.fadeCurve || a.fadeCurve || 'ease');
    const trans = b.transitionIn || 'dissolve';
    // Pendant le crossfade, l'opacité globale du calque combine les enveloppes hors raccord
    const envA = a.fadeInSec > 1e-4 && t - a.start < a.fadeInSec ? applyFadeCurve((t - a.start) / a.fadeInSec, a.fadeCurve) : 1;
    const envB = b.fadeOutSec > 1e-4 && b.end - t < b.fadeOutSec ? applyFadeCurve((b.end - t) / b.fadeOutSec, b.fadeCurve) : 1;
    const gain = Math.min(1, Math.max(0, envA * (1 - mix) + envB * mix));
    const active = gain > 1e-5;
    return {
        active,
        visible: active,
        gain,
        primary: a,
        secondary: b,
        crossfadeMix: mix,
        transitionType: trans,
        transitionProgress: mix,
    };
}

/**
 * État temporel complet d'un calque visuel à l'instant t dans [0, loop).
 * Retourne { active, visible, gain, primary, secondary, crossfadeMix }.
 */
export function layerTemporalState(layer, t, loop) {
    if (!layer) return { active: false, visible: false, gain: 0, primary: null, secondary: null, crossfadeMix: 0 };
    if (!hasLayerTimelineEdits(layer, loop)) {
        return { active: true, visible: true, gain: 1, primary: null, secondary: null, crossfadeMix: 0 };
    }
    const segs = getLayerSegments(layer, loop);
    return evaluateSegmentsAt(segs, t);
}

/**
 * Indique si un effet possède une enveloppe temporelle personnalisée.
 */
export function hasEffectTimelineEdits(fx, loop) {
    if (!fx) return false;
    if (Array.isArray(fx.segments) && fx.segments.length > 0) return true;
    const L = Math.max(0.1, Number(loop) || 1);
    const start = Number(fx.timelineStart) || 0;
    const end = fx.timelineEnd === undefined || fx.timelineEnd === null ? L : Number(fx.timelineEnd);
    const fi = Number(fx.fadeInSec) || 0;
    const fo = Number(fx.fadeOutSec) || 0;
    return start > 1e-4 || Math.abs(end - L) > 1e-4 || fi > 1e-4 || fo > 1e-4;
}

/**
 * Retourne les segments temporels d'un effet sur [0, loop].
 */
export function getEffectSegments(fx, loop) {
    return getLayerSegments(fx, loop);
}

/**
 * Poids temporel (0..1) d'un effet à l'instant t dans [0, loop), multiplié avec `fx.mix` (`u_mix`).
 */
export function effectTemporalWeight(fx, t, loop) {
    if (!fx) return 0;
    if (!hasEffectTimelineEdits(fx, loop)) return 1;
    const segs = getEffectSegments(fx, loop);
    return evaluateSegmentsAt(segs, t).gain;
}

/**
 * Calcule le mix effectif et les paramètres modulés d'un effet à l'instant t,
 * en combinant :
 *   1. son enveloppe temporelle (segments / Fade-In / Fade-Out)
 *   2. ses courbes d'automation par Keyframes (`fx.keyframes`)
 *   3. ses modulateurs audio temps réel (`fx.audioMod` / `fx.audioMods`)
 */
export function resolveEffectAtTime(fx, def, t, loop, audioBands = null) {
    const env = effectTemporalWeight(fx, t, loop);
    let baseMix = Math.min(1, Math.max(0, Number(fx?.mix ?? 1)));
    if (hasKeyframes(fx, 'mix')) {
        baseMix = Math.min(1, Math.max(0, evaluateKeyframesAt(getParamKeyframes(fx, 'mix'), t, baseMix)));
    }
    let effectiveMix = baseMix * env;

    const baseParams = {
        ...Object.fromEntries((def?.params || []).map((p) => [p.key, p.value])),
        ...(fx?.params || {}),
    };

    // 1. Évaluation des Keyframes par paramètre
    if (fx?.keyframes && typeof fx.keyframes === 'object') {
        for (const prm of def?.params || []) {
            if (prm.color || prm.options) continue;
            const kfs = getParamKeyframes(fx, prm.key);
            if (kfs.length > 0) {
                const v = evaluateKeyframesAt(kfs, t, Number(baseParams[prm.key] ?? prm.value));
                baseParams[prm.key] = Math.min(prm.max, Math.max(prm.min, v));
            }
        }
    }

    // 2. Évaluation des modulateurs audio (audioMod + audioMods)
    const mods = getEntityAudioMods(fx, 'mix');
    for (const mod of mods) {
        if (!audioBands || mod.enabled === false) continue;
        const energy = evaluateAudioMod(mod, t, audioBands);
        const amount = Number(mod.amount ?? 0.6) || 0;
        const target = mod.target || 'mix';
        if (target === 'mix') {
            effectiveMix = Math.min(1, Math.max(0, (effectiveMix + energy * amount * env)));
        } else {
            const prmDef = (def?.params || []).find((p) => p.key === target && !p.color && !p.options);
            if (prmDef) {
                const span = prmDef.max - prmDef.min;
                const nextVal = Number(baseParams[target]) + span * energy * amount * 0.55;
                baseParams[target] = Math.min(prmDef.max, Math.max(prmDef.min, nextVal));
            } else {
                effectiveMix = Math.min(1, Math.max(0, (effectiveMix + energy * amount * env)));
            }
        }
    }

    return {
        active: effectiveMix > 1e-5,
        mix: effectiveMix,
        effectiveMix,
        params: baseParams,
    };
}

export const TRACK_MATTE_MODES = [
    { id: 'none', value: 'none', index: 0, label: 'Aucun cache (Normal)', badge: '' },
    { id: 'alpha', value: 'alpha', index: 1, label: 'Alpha du calque supérieur', badge: 'Alpha' },
    { id: 'alphaInverted', value: 'alphaInverted', index: 2, label: 'Alpha inversé du calque supérieur', badge: 'Alpha Inv' },
    { id: 'luma', value: 'luma', index: 3, label: 'Luminance (Luma) du calque supérieur', badge: 'Luma' },
    { id: 'lumaInverted', value: 'lumaInverted', index: 4, label: 'Luminance inversée du calque supérieur', badge: 'Luma Inv' },
];

export function getTrackMatteModeIndex(mode) {
    if (typeof mode === 'number' && Number.isFinite(mode)) {
        return Math.max(0, Math.min(TRACK_MATTE_MODES.length - 1, Math.round(mode)));
    }
    const found = TRACK_MATTE_MODES.find((m) => m.id === mode);
    return found ? found.index : 0;
}

export const SPEED_RAMP_PRESETS = [
    {
        id: 'slowMoValley',
        label: 'Ralenti Cinéma 20 % au Cœur (Valley)',
        badge: 'Slow-Mo',
        enableOpticalFlow: true,
    },
    {
        id: 'beatSyncRamp',
        label: 'Impulsions Rythmiques sur les Temps (Beat Ramp)',
        badge: 'Beat Ramp',
        enableOpticalFlow: true,
    },
    {
        id: 'whipFreeze',
        label: 'Entrée Rapide 3× & Gel Bullet-Time 10 %',
        badge: '❄️ Freeze',
        enableOpticalFlow: true,
    },
    {
        id: 'heroTimelapse',
        label: 'Hyperlapse 4× → Atterrissage Doux 0.5×',
        badge: 'Timelapse',
        enableOpticalFlow: false,
    },
];

/**
 * Intègre exactement la courbe de vitesse `layer.keyframes.speed` sur `[tStart, tEnd]`
 * ($\int_{t_{\text{start}}}^{t_{\text{end}}} v(\tau)\,d\tau$) par quadrature de Simpson par morceaux.
 * Garantit une continuité temporelle C1 parfaite (zéro saut d'image quand la vitesse accélère ou ralentit).
 */
export function integrateLayerSpeed(layer, tStart = 0, tEnd = 0, fallbackSpeed = 1) {
    if (!(tEnd > tStart)) {
        if (tEnd < tStart) return -integrateLayerSpeed(layer, tEnd, tStart, fallbackSpeed);
        return 0;
    }
    const baseSpeed = Math.max(0.02, Number(fallbackSpeed) || 1);
    if (!hasKeyframes(layer, 'speed')) {
        return (tEnd - tStart) * baseSpeed;
    }
    const kfs = getParamKeyframes(layer, 'speed');
    if (kfs.length === 0) return (tEnd - tStart) * baseSpeed;
    if (kfs.length === 1) return (tEnd - tStart) * Math.max(0.02, Number(kfs[0].value) || baseSpeed);

    const knots = [tStart];
    for (const k of kfs) {
        if (k.t > tStart + 1e-6 && k.t < tEnd - 1e-6) knots.push(k.t);
    }
    knots.push(tEnd);

    let accum = 0;
    const steps = 8; // Simpson 8 sous-intervalles : exact pour tous les polynômes cubiques (linear, ease, easeIn, easeOut)
    for (let i = 0; i < knots.length - 1; i++) {
        const a = knots[i];
        const b = knots[i + 1];
        const dt = b - a;
        if (dt <= 1e-8) continue;
        const h = dt / steps;
        let sum = Math.max(0.02, evaluateKeyframesAt(kfs, a, baseSpeed)) + Math.max(0.02, evaluateKeyframesAt(kfs, b, baseSpeed));
        for (let s = 1; s < steps; s++) {
            const v = Math.max(0.02, evaluateKeyframesAt(kfs, a + s * h, baseSpeed));
            sum += (s % 2 === 1 ? 4 : 2) * v;
        }
        accum += (h / 3) * sum;
    }
    return accum;
}

/**
 * Applique un préréglage de courbe de vitesse (Speed Ramp) sur un calque vidéo.
 */
export function applySpeedRampPreset(layer, presetId, loop = 8, beatMarkers = []) {
    const L = Math.max(0.5, Number(loop) || 8);
    let points = [];
    let enableFlow = Boolean(layer?.opticalFlow);

    if (presetId === 'slowMoValley') {
        points = [
            { t: 0, value: 1.65, curve: 'ease' },
            { t: L * 0.32, value: 0.2, curve: 'ease' },
            { t: L * 0.68, value: 0.2, curve: 'ease' },
            { t: L, value: 1.65, curve: 'ease' },
        ];
        enableFlow = true;
    } else if (presetId === 'beatSyncRamp') {
        const beats = Array.isArray(beatMarkers) && beatMarkers.length >= 2
            ? beatMarkers.filter((b) => b >= 0 && b <= L).slice(0, 16)
            : [0, L * 0.25, L * 0.5, L * 0.75];
        for (const b of beats) {
            points.push({ t: Math.max(0, b), value: 2.5, curve: 'easeOut' });
            const valley = Math.min(L, b + Math.min(0.45, L / (beats.length * 2)));
            if (valley < L - 0.05) {
                points.push({ t: valley, value: 0.32, curve: 'easeIn' });
            }
        }
        points.push({ t: L, value: 1.0, curve: 'ease' });
        enableFlow = true;
    } else if (presetId === 'whipFreeze') {
        points = [
            { t: 0, value: 3.0, curve: 'easeOut' },
            { t: L * 0.22, value: 0.08, curve: 'ease' },
            { t: L * 0.72, value: 0.12, curve: 'easeIn' },
            { t: L, value: 1.4, curve: 'ease' },
        ];
        enableFlow = true;
    } else if (presetId === 'heroTimelapse') {
        points = [
            { t: 0, value: 4.0, curve: 'easeOut' },
            { t: L * 0.65, value: 1.0, curve: 'ease' },
            { t: L, value: 0.5, curve: 'ease' },
        ];
    } else if (presetId === 'clear') {
        const nextMap = { ...(layer?.keyframes || {}) };
        delete nextMap.speed;
        return {
            ...layer,
            speed: 1,
            keyframes: Object.keys(nextMap).length > 0 ? nextMap : undefined,
        };
    } else {
        return layer;
    }

    const sorted = points
        .map((p, idx) => ({
            id: `kf-speed-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            t: Number(Math.max(0, Math.min(L, p.t)).toFixed(4)),
            value: Number(p.value.toFixed(4)),
            v: Number(p.value.toFixed(4)),
            curve: p.curve || 'ease',
        }))
        .sort((a, b) => a.t - b.t);

    return {
        ...layer,
        fitLoop: false,
        opticalFlow: enableFlow,
        opticalFlowStrength: layer?.opticalFlowStrength ?? 0.85,
        keyframes: {
            ...(layer?.keyframes || {}),
            speed: sorted,
        },
    };
}

export const LAYER_AUTOMATABLE_PARAMS = [
    { key: 'opacity', label: 'Opacité', min: 0, max: 1, defaultValue: 1 },
    { key: 'scale', label: 'Taille (Échelle)', min: 0.1, max: 4, defaultValue: 1 },
    { key: 'rotation', label: 'Rotation (°)', min: -180, max: 180, defaultValue: 0 },
    { key: 'x', label: 'Horizontal (X)', min: -1, max: 1, defaultValue: 0 },
    { key: 'y', label: 'Vertical (Y)', min: -1, max: 1, defaultValue: 0 },
    { key: 'zDepth', label: 'Profondeur Z (2.5D)', min: -1, max: 0.85, defaultValue: 0 },
    { key: 'speed', label: 'Vitesse (Speed Ramp)', min: 0.05, max: 8, defaultValue: 1 },
    { key: 'cornerRadius', label: 'Coins arrondis', min: 0, max: 0.5, defaultValue: 0 },
    { key: 'cropTop', label: 'Rognage Haut', min: 0, max: 0.9, defaultValue: 0 },
    { key: 'cropBottom', label: 'Rognage Bas', min: 0, max: 0.9, defaultValue: 0 },
    { key: 'cropLeft', label: 'Rognage Gauche', min: 0, max: 0.9, defaultValue: 0 },
    { key: 'cropRight', label: 'Rognage Droite', min: 0, max: 0.9, defaultValue: 0 },
    { key: 'edgeFeather', label: 'Contour progressif', min: 0, max: 0.25, defaultValue: 0 },
    { key: 'dropShadow', label: 'Ombre portée', min: 0, max: 1, defaultValue: 0 },
];

/**
 * Calcule l'état complet d'un calque à l'instant t (segments temporels, keyframes, Modulation audio,
 * stabilisation optique par suivi de point, Match-Move et simulation Caméra Épaule / Handheld Shake).
 */
export function resolveLayerAtTime(layer, t, loop, audioBands = null, context = null) {
    const tState = layerTemporalState(layer, t, loop);
    let opacity = Number(layer?.opacity ?? 1);
    let scale = Number(layer?.scale ?? 1);
    let rotation = Number(layer?.rotation ?? 0);
    let x = Number(layer?.x ?? 0);
    let y = Number(layer?.y ?? 0);
    let zDepth = Number(layer?.zDepth ?? 0);
    let cropTop = Math.min(0.94, Math.max(0, Number(layer?.cropTop ?? 0)));
    let cropBottom = Math.min(0.94, Math.max(0, Number(layer?.cropBottom ?? 0)));
    let cropLeft = Math.min(0.94, Math.max(0, Number(layer?.cropLeft ?? 0)));
    let cropRight = Math.min(0.94, Math.max(0, Number(layer?.cropRight ?? 0)));
    let cornerRadius = Math.min(0.5, Math.max(0, Number(layer?.cornerRadius ?? 0)));
    let edgeFeather = Math.min(0.3, Math.max(0, Number(layer?.edgeFeather ?? 0)));
    let borderWidth = Math.min(0.1, Math.max(0, Number(layer?.borderWidth ?? 0)));
    let dropShadow = Math.min(1, Math.max(0, Number(layer?.dropShadow ?? 0)));

    if (layer?.keyframes && typeof layer.keyframes === 'object') {
        if (hasKeyframes(layer, 'opacity')) opacity = Math.min(1, Math.max(0, evaluateKeyframesAt(getParamKeyframes(layer, 'opacity'), t, opacity)));
        if (hasKeyframes(layer, 'scale')) scale = Math.min(4, Math.max(0.05, evaluateKeyframesAt(getParamKeyframes(layer, 'scale'), t, scale)));
        if (hasKeyframes(layer, 'rotation')) rotation = Math.min(360, Math.max(-360, evaluateKeyframesAt(getParamKeyframes(layer, 'rotation'), t, rotation)));
        if (hasKeyframes(layer, 'x')) x = Math.min(2, Math.max(-2, evaluateKeyframesAt(getParamKeyframes(layer, 'x'), t, x)));
        if (hasKeyframes(layer, 'y')) y = Math.min(2, Math.max(-2, evaluateKeyframesAt(getParamKeyframes(layer, 'y'), t, y)));
        if (hasKeyframes(layer, 'zDepth')) zDepth = Math.min(0.85, Math.max(-1.2, evaluateKeyframesAt(getParamKeyframes(layer, 'zDepth'), t, zDepth)));
        if (hasKeyframes(layer, 'cornerRadius')) cornerRadius = Math.min(0.5, Math.max(0, evaluateKeyframesAt(getParamKeyframes(layer, 'cornerRadius'), t, cornerRadius)));
        if (hasKeyframes(layer, 'cropTop')) cropTop = Math.min(0.94, Math.max(0, evaluateKeyframesAt(getParamKeyframes(layer, 'cropTop'), t, cropTop)));
        if (hasKeyframes(layer, 'cropBottom')) cropBottom = Math.min(0.94, Math.max(0, evaluateKeyframesAt(getParamKeyframes(layer, 'cropBottom'), t, cropBottom)));
        if (hasKeyframes(layer, 'cropLeft')) cropLeft = Math.min(0.94, Math.max(0, evaluateKeyframesAt(getParamKeyframes(layer, 'cropLeft'), t, cropLeft)));
        if (hasKeyframes(layer, 'cropRight')) cropRight = Math.min(0.94, Math.max(0, evaluateKeyframesAt(getParamKeyframes(layer, 'cropRight'), t, cropRight)));
        if (hasKeyframes(layer, 'edgeFeather')) edgeFeather = Math.min(0.3, Math.max(0, evaluateKeyframesAt(getParamKeyframes(layer, 'edgeFeather'), t, edgeFeather)));
        if (hasKeyframes(layer, 'borderWidth')) borderWidth = Math.min(0.1, Math.max(0, evaluateKeyframesAt(getParamKeyframes(layer, 'borderWidth'), t, borderWidth)));
        if (hasKeyframes(layer, 'dropShadow')) dropShadow = Math.min(1, Math.max(0, evaluateKeyframesAt(getParamKeyframes(layer, 'dropShadow'), t, dropShadow)));
    }

    const mods = getEntityAudioMods(layer, 'scale');
    for (const mod of mods) {
        if (!audioBands || mod.enabled === false) continue;
        const energy = evaluateAudioMod(mod, t, audioBands);
        const amount = Number(mod.amount ?? 0.5) || 0;
        const target = mod.target || 'scale';
        if (target === 'opacity') opacity = Math.min(1, Math.max(0, opacity + energy * amount));
        else if (target === 'scale') scale = Math.min(4, Math.max(0.05, scale + energy * amount * 0.8));
        else if (target === 'rotation') rotation += energy * amount * 90;
        else if (target === 'x') x += energy * amount * 0.4;
        else if (target === 'y') y += energy * amount * 0.4;
        else if (target === 'zDepth') zDepth = Math.min(0.85, Math.max(-1.2, zDepth + energy * amount * 0.5));
    }

    const stageAspect = Math.max(0.2, Number(context?.stageAspect || 16 / 9));

    // 1. Optical Stabilization (point-tracked smoothing + borderless Auto-Zoom)
    if (layer?.stabilize?.enabled && layer?.motionTrack?.samples?.length >= 2) {
        const clipTime = context?.clipTimesMap?.[layer.id] ?? t;
        const stab = computeStabilizationTransform(layer.motionTrack, layer.stabilize, clipTime, {
            stageAspect,
            srcAspect: context?.srcAspectsMap?.[layer.id] || layer.motionTrack.srcAspect || stageAspect,
            fitContain: layer.fit === 'contain',
        });
        x += stab.corrX * scale;
        y += stab.corrY * scale;
        scale = Math.min(4.5, scale * stab.scaleMul);
    }

    // 2. Match-Move Parenting (attach text, 3D object, or overlay onto another layer's tracked point)
    if (layer?.parentTrackLayerId && layer.parentTrackLayerId !== layer.id && Array.isArray(context?.layers)) {
        const parentLayer = context.layers.find((l) => l.id === layer.parentTrackLayerId);
        if (parentLayer?.motionTrack?.samples?.length) {
            const parentClipTime = context?.clipTimesMap?.[parentLayer.id] ?? t;
            const mm = computeMatchMoveOffset(parentLayer, parentClipTime, stageAspect);
            x += mm.dx;
            y += mm.dy;
        }
    }

    // 3. Inverse Stabilization: Handheld Camera Shake Simulator
    if (layer?.handheldShake?.enabled) {
        const shake = evaluateHandheldCameraShake(layer.handheldShake, t, loop, audioBands);
        x += shake.dx;
        y += shake.dy;
        rotation += shake.dRot;
        scale = Math.min(4.5, scale * shake.scaleMul);
    }

    // Clamp opposing crops so a minimum 2% aperture remains valid
    if (cropLeft + cropRight > 0.96) {
        const s = 0.96 / (cropLeft + cropRight);
        cropLeft *= s;
        cropRight *= s;
    }
    if (cropTop + cropBottom > 0.96) {
        const s = 0.96 / (cropTop + cropBottom);
        cropTop *= s;
        cropBottom *= s;
    }

    const effectiveOpacity = Math.min(1, Math.max(0, opacity * tState.gain));
    return {
        ...tState,
        active: tState.active && effectiveOpacity > 1e-5,
        opacity: effectiveOpacity,
        scale,
        rotation,
        x,
        y,
        zDepth,
        cropTop,
        cropBottom,
        cropLeft,
        cropRight,
        cornerRadius,
        edgeFeather,
        borderWidth,
        dropShadow,
    };
}

/**
 * Coupe un calque (ou effet) à la tête de lecture t (`S` ou `Ctrl+K`).
 */
export function splitEntityAtTime(entity, t, loop) {
    const segs = getLayerSegments(entity, loop);
    const idx = segs.findIndex((s) => t > s.start + 0.05 && t < s.end - 0.05);
    if (idx < 0) return entity;
    const target = segs[idx];
    const cut = Number(t.toFixed(4));
    const speed = Number(entity.speed) || 1;
    const first = {
        ...target,
        id: `${entity.id}-seg-${Math.random().toString(36).slice(2, 7)}`,
        end: cut,
        fadeOutSec: 0,
    };
    const second = {
        ...target,
        id: `${entity.id}-seg-${Math.random().toString(36).slice(2, 7)}`,
        start: cut,
        fadeInSec: 0,
        clipOffset: Number(((target.clipOffset || 0) + (cut - target.start) * speed).toFixed(4)),
    };
    const nextSegs = [...segs.slice(0, idx), first, second, ...segs.slice(idx + 1)];
    return syncSegmentsToEntity(entity, nextSegs, loop);
}

/**
 * Crée un fondu enchaîné (Crossfade en X ou Transition GPU) entre deux segments adjacents d'un calque.
 */
export function createSegmentCrossfade(entity, segIndexOrId, overlapSec = 1.0, loop = 60, transitionIn = null) {
    const segs = getLayerSegments(entity, loop);
    const segIndex = typeof segIndexOrId === 'string'
        ? segs.findIndex((s) => s.id === segIndexOrId)
        : Number(segIndexOrId);
    if (segIndex < 0 || segIndex >= segs.length - 1) return entity;
    const a = segs[segIndex];
    const b = segs[segIndex + 1];
    const maxOverlap = Math.min((a.end - a.start) * 0.45, (b.end - b.start) * 0.45, 5);
    const half = Math.max(0.05, Math.min(maxOverlap, overlapSec) / 2);
    const mid = (a.end + b.start) / 2;
    const nextA = {
        ...a,
        end: Math.min(loop, mid + half),
        fadeOutSec: Number((half * 2).toFixed(4)),
    };
    const nextB = {
        ...b,
        start: Math.max(0, mid - half),
        fadeInSec: Number((half * 2).toFixed(4)),
        transitionIn: transitionIn || b.transitionIn || 'dissolve',
    };
    const nextSegs = segs.map((s, i) => (i === segIndex ? nextA : i === segIndex + 1 ? nextB : s));
    return syncSegmentsToEntity(entity, nextSegs, loop);
}

/**
 * Assemble automatiquement une liste de calques en séquence dynamique sur [0, loop]
 * avec chevauchements réguliers et Transitions GPU (ex: whipPan, flashHalation, lumaMelt…).
 */
export function autoSequenceLayers(layers, loop = 60, { overlapSec = 0.85, transitionIn = 'whipPan' } = {}) {
    if (!Array.isArray(layers) || layers.length === 0) return layers;
    const L = Math.max(1, Number(loop) || 60);
    const visibleIndices = layers
        .map((l, idx) => (l && l.visible !== false ? idx : -1))
        .filter((idx) => idx >= 0);
    if (visibleIndices.length < 2) return layers;

    const N = visibleIndices.length;
    const ov = Math.min(Math.max(0.15, Number(overlapSec) || 0.85), (L / N) * 0.45);
    // N clips of duration D with (N - 1) overlaps of ov span total L => N*D - (N - 1)*ov = L
    const clipDur = (L + (N - 1) * ov) / N;
    const gpuCycle = ['whipPan', 'flashHalation', 'lumaMelt', 'zoomPortal', 'prismWipe', 'glitchCut', 'datamoshBridge'];

    return layers.map((layer, idx) => {
        const order = visibleIndices.indexOf(idx);
        if (order < 0) return layer;
        const start = Math.max(0, order * (clipDur - ov));
        const end = Math.min(L, start + clipDur);
        const chosenTrans = transitionIn === 'cycle'
            ? gpuCycle[(order - 1 + gpuCycle.length) % gpuCycle.length]
            : (transitionIn || 'whipPan');
        return syncSegmentsToEntity(
            layer,
            [{
                id: `${layer.id}-seg-0`,
                start,
                end,
                fadeInSec: order === 0 ? 0 : ov,
                fadeOutSec: order === N - 1 ? 0 : 0.05,
                fadeCurve: 'ease',
                transitionIn: order === 0 ? 'dissolve' : chosenTrans,
                clipOffset: 0,
            }],
            L,
        );
    });
}

// ---------------------------------------------------------------------------
// Pistes Audio Modulaires
// ---------------------------------------------------------------------------

/**
 * Crée une nouvelle piste audio vide.
 */
export function createAudioTrack(index = 0, name = null) {
    const id = `atrack-${Math.random().toString(36).slice(2, 9)}`;
    return {
        id,
        name: name || `Audio ${index + 1}`,
        color: AUDIO_TRACK_COLORS[index % AUDIO_TRACK_COLORS.length],
        muted: false,
        solo: false,
        locked: false,
        gainDb: 0,
        clips: [],
    };
}

/**
 * Crée un clip audio sur une piste.
 */
export function createAudioClip({ name, file, duration = 10, start = 0, loop = 60 }) {
    const id = `aclip-${Math.random().toString(36).slice(2, 9)}`;
    const d = Math.max(0.1, Number(duration) || 10);
    const s = Math.max(0, Math.min(loop - 0.05, Number(start) || 0));
    const end = Math.min(loop, s + d);
    return {
        id,
        name: name || file || 'Clip audio',
        file: file || name || 'audio.wav',
        start: Number(s.toFixed(4)),
        end: Number(Math.max(s + 0.05, end).toFixed(4)),
        offset: 0,
        duration: Number(d.toFixed(4)),
        gainDb: 0,
        speed: 1,
        fadeInSec: 0,
        fadeOutSec: 0,
        fadeCurve: 'ease',
        loopClip: false,
    };
}

/**
 * Indique si une piste audio est audible compte tenu des boutons Mute, Solo et Trigger Fantôme (`ghostTrigger`).
 */
export function isAudioTrackAudible(track, allTracks = []) {
    if (!track || track.muted || track.ghostTrigger) return false;
    if ((track.gainDb ?? 0) <= -59.5) return false;
    const anySolo = Array.isArray(allTracks) && allTracks.some((t) => t && t.solo);
    if (anySolo && !track.solo) return false;
    return true;
}

/**
 * Synthétise des pistes audio virtuelles pour tout calque vidéo (`kind === 'video'`)
 * dont l'audio natif direct est activé (`videoAudioEnabled === true`), synchronisées
 * sur ses segments NLE, son offset, sa vitesse et son volume (`videoAudioGainDb`).
 */
export function buildSynthesizedVideoAudioTracks(project) {
    const layers = Array.isArray(project?.layers) ? project.layers : [];
    const loop = Math.max(0.1, Number(project?.loop) || 1);
    const out = [];
    for (const layer of layers) {
        if (!layer || layer.kind !== 'video' || layer.visible === false || !layer.videoAudioEnabled) continue;
        const gainDb = Number(layer.videoAudioGainDb ?? 0);
        if (gainDb <= -59.5) continue;
        const segs = getLayerSegments(layer, loop);
        if (!segs.length) continue;
        const speed = Math.max(0.1, Math.min(4, Math.abs(Number(layer.speed) || 1)));
        const baseOffset = Math.max(0, Number(layer.offset) || 0);
        const loopClip = layer.mode !== 'once';
        const clips = segs
            .filter((s) => s && s.end > s.start)
            .map((s, idx) => ({
                id: `video:${layer.id}:seg:${idx}`,
                lookupKey: `video:${layer.id}`,
                name: layer.name || layer.file || 'Vidéo',
                file: layer.file || '',
                start: Math.max(0, Number(s.start) || 0),
                end: Math.min(loop, Number(s.end) || loop),
                offset: baseOffset + Math.max(0, Number(s.clipOffset) || 0),
                duration: loop,
                gainDb: 0,
                speed,
                fadeInSec: Math.max(0, Number(s.fadeInSec) || 0),
                fadeOutSec: Math.max(0, Number(s.fadeOutSec) || 0),
                fadeCurve: s.fadeCurve || 'ease',
                loopClip,
            }));
        if (!clips.length) continue;
        out.push({
            id: `vtrack:${layer.id}`,
            name: `${layer.name || 'Audio Vidéo'}`,
            gainDb,
            pan: Number(layer.videoAudioPan ?? 0) || 0,
            muted: false,
            solo: false,
            ghostTrigger: false,
            isVideoLayerAudio: true,
            sourceLayerId: layer.id,
            effects: [],
            clips,
        });
    }
    return out;
}

/**
 * Retourne la liste complète des pistes audio effectives du projet (`audioTracks` + calques vidéo sonores).
 */
export function getEffectiveAudioTracks(project) {
    const explicit = Array.isArray(project?.audioTracks) ? project.audioTracks : [];
    const synth = buildSynthesizedVideoAudioTracks(project);
    return synth.length > 0 ? [...explicit, ...synth] : explicit;
}

/**
 * Indique si le projet possède au moins un clip audio audible sur la timeline
 * (pistes audio dédiées OU calques vidéo avec son natif activé).
 */
export function hasActiveAudioClips(project) {
    const tracks = getEffectiveAudioTracks(project);
    if (!Array.isArray(tracks) || tracks.length === 0) return false;
    const loop = Math.max(0.1, Number(project?.loop) || 1);
    return tracks.some((track) => {
        if (!isAudioTrackAudible(track, tracks)) return false;
        return Array.isArray(track.clips) && track.clips.some((c) => c && c.end > c.start && c.start < loop && c.end > 0 && (c.gainDb ?? 0) > -59.5);
    });
}

/**
 * Indique si le projet possède au moins un clip audio actif (audible OU piste Trigger Fantôme pour la modulation audio).
 */
export function hasActiveAudioOrTriggerClips(project) {
    const tracks = getEffectiveAudioTracks(project);
    if (!Array.isArray(tracks) || tracks.length === 0) return false;
    const loop = Math.max(0.1, Number(project?.loop) || 1);
    return tracks.some((track) => (
        track &&
        (track.gainDb ?? 0) > -59.5 &&
        Array.isArray(track.clips) &&
        track.clips.some((c) => c && c.end > c.start && c.start < loop && c.end > 0 && (c.gainDb ?? 0) > -59.5)
    ));
}

/**
 * Calcule le gain linéaire exact (0..~16) d'un clip audio à l'instant t de la timeline,
 * en prenant en compte :
 *   1. le gain de la piste (track.gainDb)
 *   2. le gain du clip (clip.gainDb)
 *   3. les poignées de Fade-In et Fade-Out du clip (clip.fadeInSec, clip.fadeOutSec, clip.fadeCurve)
 *   4. le Crossfade Audio automatique Equal-Power (cos / sin) si un autre clip de la même piste
 *      chevauche ce clip à l'instant t !
 */
export function audioClipGainAt(track, clip, t, allTracks = null) {
    if (!track || !clip) return 0;
    if (allTracks && !isAudioTrackAudible(track, allTracks)) return 0;
    if (!allTracks && track.muted) return 0;
    if (t < clip.start || t > clip.end) return 0;

    const trackLin = dbToLinear(track.gainDb ?? 0);
    const clipLin = dbToLinear(clip.gainDb ?? 0);
    if (trackLin <= 0 || clipLin <= 0) return 0;

    const span = Math.max(1e-4, clip.end - clip.start);
    const curve = clip.fadeCurve || 'ease';
    let env = 1;

    const fi = Math.min(span, Math.max(0, Number(clip.fadeInSec) || 0));
    const fo = Math.min(span, Math.max(0, Number(clip.fadeOutSec) || 0));
    if (fi > 1e-4 && t - clip.start < fi) {
        env *= applyFadeCurve((t - clip.start) / fi, curve);
    }
    if (fo > 1e-4 && clip.end - t < fo) {
        env *= applyFadeCurve((clip.end - t) / fo, curve);
    }

    // Vérifier les chevauchements (Crossfade Equal-Power cos/sin) avec les autres clips de la piste
    const peers = Array.isArray(track.clips) ? track.clips : [];
    for (const other of peers) {
        if (!other || other.id === clip.id) continue;
        if (t < other.start || t > other.end) continue;
        // Deux clips actifs en même temps sur la même piste
        const clipIsEarlier = clip.start < other.start || (clip.start === other.start && String(clip.id) < String(other.id));
        const ovStart = Math.max(clip.start, other.start);
        const ovEnd = Math.min(clip.end, other.end);
        const ovSpan = Math.max(1e-4, ovEnd - ovStart);
        const u = Math.min(1, Math.max(0, (t - ovStart) / ovSpan));
        // Equal-Power Crossfade : cos(u * pi/2) pour le clip sortant, sin(u * pi/2) pour le clip entrant
        if (clipIsEarlier) {
            env *= Math.cos(u * Math.PI * 0.5);
        } else {
            env *= Math.sin(u * Math.PI * 0.5);
        }
    }

    return trackLin * clipLin * env;
}

/**
 * Coupe un clip audio à l'instant t du Playhead (`S` ou `Ctrl+K`).
 */
export function splitAudioClipAtTime(track, clipId, t) {
    if (!track || !Array.isArray(track.clips)) return track;
    const idx = track.clips.findIndex((c) => (clipId ? c.id === clipId : true) && t > c.start + 0.05 && t < c.end - 0.05);
    if (idx < 0) return track;
    const clip = track.clips[idx];
    const cut = Number(t.toFixed(4));
    const speed = Math.max(0.1, Number(clip.speed) || 1);
    const leftClip = {
        ...clip,
        id: `aclip-${Math.random().toString(36).slice(2, 9)}`,
        end: cut,
        fadeOutSec: 0,
    };
    const rightClip = {
        ...clip,
        id: `aclip-${Math.random().toString(36).slice(2, 9)}`,
        start: cut,
        offset: Number(((Number(clip.offset) || 0) + (cut - clip.start) * speed).toFixed(4)),
        fadeInSec: 0,
    };
    const nextClips = [...track.clips.slice(0, idx), leftClip, rightClip, ...track.clips.slice(idx + 1)];
    return { ...track, clips: nextClips };
}

/**
 * Magnétisme temporel (Snapping) sur la tête de lecture, 0, loop, les bords des clips
 * et la grille BPM optionnelle.
 */
export function snapTimelineTime(targetSec, {
    loop = 60,
    playhead = 0,
    layers = [],
    effects = [],
    audioTracks = [],
    bpm = 120,
    bpmEnabled = false,
    snapEnabled = true,
    toleranceSec = 0.25,
    excludeId = null,
} = {}) {
    const clamped = Math.max(0, Math.min(loop, Number(targetSec) || 0));
    if (!snapEnabled) return Number(clamped.toFixed(4));

    const candidates = [0, loop, playhead];
    for (const l of layers) {
        for (const s of getLayerSegments(l, loop)) {
            if (s.id === excludeId || l.id === excludeId) continue;
            candidates.push(s.start, s.end);
        }
    }
    for (const fx of effects) {
        if (!hasEffectTimelineEdits(fx, loop) && !fx.showInTimeline) continue;
        for (const s of getEffectSegments(fx, loop)) {
            if (s.id === excludeId || fx.id === excludeId) continue;
            candidates.push(s.start, s.end);
        }
    }
    for (const tr of audioTracks) {
        for (const c of tr.clips || []) {
            if (c.id === excludeId) continue;
            candidates.push(c.start, c.end);
        }
    }
    if (bpmEnabled && bpm > 0) {
        const beatSec = 60 / bpm;
        const nearestBeat = Math.round(clamped / beatSec) * beatSec;
        if (nearestBeat >= 0 && nearestBeat <= loop) candidates.push(nearestBeat);
    }

    let best = clamped;
    let bestDist = toleranceSec;
    for (const pt of candidates) {
        const d = Math.abs(clamped - pt);
        if (d <= bestDist) {
            bestDist = d;
            best = pt;
        }
    }
    return Number(Math.max(0, Math.min(loop, best)).toFixed(4));
}

// ============================================================================
// Productivité Timeline & Calques (Chantier #5 — Kaona Create v1.11.0)
//   - Solo visuel (`layer.solo`) compatible avec Track Mattes & Export Worker
//   - Duplication profonde d'effet visuel (`cloneVisualEffect`)
//   - Clonage de segment / clip audio par `Alt + Glisser` (`cloneTimelineSegment`, `cloneAudioClip`)
// ============================================================================

/**
 * Indique si un calque visuel doit être dessiné compte tenu de `visible` et du mode `Solo` (`layer.solo`).
 * Si au moins un calque visible de `layersList` a `solo === true`, seuls les calques visibles avec `solo === true`
 * sont rendus en direct comme à l'export.
 */
export function isVisualLayerRendered(layer, layersList = []) {
    if (!layer || !layer.visible) return false;
    const anySolo = Array.isArray(layersList) && layersList.some((l) => Boolean(l?.visible && l?.solo));
    if (anySolo) return Boolean(layer.solo);
    return true;
}

/**
 * Clone intégralement un effet visuel (paramètres, enveloppe temporelle, segments, keyframes, Modulation audio, LUT, masque).
 */
export function cloneVisualEffect(fx, explicitId = null) {
    if (!fx || typeof fx !== 'object') return null;
    const id = explicitId || `fx-${Math.random().toString(36).slice(2, 9)}`;
    return {
        ...fx,
        id,
        params: fx.params ? { ...fx.params } : {},
        layers: Array.isArray(fx.layers) ? [...fx.layers] : null,
        segments: Array.isArray(fx.segments)
            ? fx.segments.map((s, idx) => ({ ...s, id: `${id}-seg-${idx + 1}` }))
            : undefined,
        lutData: fx.lutData ? { ...fx.lutData } : undefined,
        mask: fx.mask ? { ...fx.mask } : undefined,
        keyframes: fx.keyframes ? JSON.parse(JSON.stringify(fx.keyframes)) : undefined,
        audioMods: fx.audioMods ? JSON.parse(JSON.stringify(fx.audioMods)) : undefined,
        audioMod: fx.audioMod ? JSON.parse(JSON.stringify(fx.audioMod)) : undefined,
    };
}

/**
 * Crée un clone d'un segment de calque ou d'effet pour l'interaction `Alt + Glisser` sur la Timeline.
 */
export function cloneTimelineSegment(seg, newStart, newEnd, idPrefix = 'seg') {
    if (!seg || typeof seg !== 'object') return null;
    const s = Math.max(0, Number(newStart) || 0);
    const e = Math.max(s + 0.05, Number(newEnd) || (s + 1));
    return {
        ...seg,
        id: `${idPrefix}-${Math.random().toString(36).slice(2, 9)}`,
        start: Number(s.toFixed(4)),
        end: Number(e.toFixed(4)),
    };
}

/**
 * Crée un clone d'un clip audio pour l'interaction `Alt + Glisser` sur la Timeline.
 */
export function cloneAudioClip(clip, newStart, newEnd) {
    if (!clip || typeof clip !== 'object') return null;
    const s = Math.max(0, Number(newStart) || 0);
    const e = Math.max(s + 0.05, Number(newEnd) || (s + 1));
    return {
        ...clip,
        id: `aclip-${Math.random().toString(36).slice(2, 9)}`,
        start: Number(s.toFixed(4)),
        end: Number(e.toFixed(4)),
        timelineStart: Number(s.toFixed(4)),
        timelineEnd: Number(e.toFixed(4)),
    };
}

// ============================================================================
// Effets Temporels Cinéma par Calque : Step-Frame (Posterize Time) & Echo Ghost
// ============================================================================
export const POSTERIZE_FPS_PRESETS = [
    { value: 0, label: 'Fluide (Natif 60 i/s)' },
    { value: 24, label: '24 i/s (Cinéma)' },
    { value: 15, label: '15 i/s (Animation)' },
    { value: 12, label: '12 i/s (Clip / Anime)' },
    { value: 8, label: '8 i/s (Wong Kar-wai)' },
    { value: 6, label: '6 i/s (Stop-Motion)' },
    { value: 4, label: '4 i/s (Stroboscope)' },
];

/**
 * Quantifie le temps d'un calque selon sa cadence `posterizeFps` (Step-Frame),
 * permettant de saccader un sujet à 8–12 i/s tout en gardant la caméra et les
 * autres calques fluides à 60 i/s.
 */
export function quantizeLayerTime(t, posterizeFps = 0, loop = 60) {
    const fps = Number(posterizeFps) || 0;
    const clamped = Math.max(0, Number(t) || 0);
    if (fps <= 0) return clamped;
    const quantized = Math.floor(clamped * fps + 1e-6) / fps;
    return loop > 0 ? Math.min(loop, quantized) : quantized;
}

/**
 * Calcule les paramètres effectifs de l'effet Echo Ghost Freeze d'un calque,
 * avec modulation optionnelle sur les transitoires audio (kick/snare).
 */
export function computeEchoGhostState(layer, audioBands = null) {
    if (!layer?.echoGhostEnabled) {
        return { enabled: false, count: 0, decay: 0, spreadSec: 0.12, boost: 0 };
    }
    const count = Math.max(1, Math.min(6, Math.round(Number(layer.echoGhostCount ?? 4))));
    const baseDecay = Math.max(0.1, Math.min(0.92, Number(layer.echoGhostDecay ?? 0.58)));
    const spreadSec = Math.max(0.03, Math.min(0.45, Number(layer.echoGhostSpreadSec ?? 0.11)));
    const trigBand = layer.echoGhostAudioBand || 'off';
    const audioEnergy = trigBand !== 'off' && audioBands
        ? Math.max(0, Math.min(1.5, Number(audioBands[trigBand]) || 0))
        : 0;
    const decay = Math.min(0.95, baseDecay * (trigBand !== 'off' ? (0.45 + 0.75 * audioEnergy) : 1.0));
    return {
        enabled: decay > 0.04,
        count,
        decay,
        spreadSec,
        boost: audioEnergy,
    };
}
