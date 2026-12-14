// Timeline de Motion : une piste vidéo de clips mis bout à bout (Lot 2 de Kaona Frame).
// Logique pure, sans DOM : testée par `npm run check`.
//
// Un clip :
//   { id, kind: 'video' | 'image', name, url, width, height,
//     sourceDuration (vidéo), inPoint, outPoint (vidéo, secondes dans la source),
//     duration (image, secondes à l'écran) }

import { sanitizeEffectParams, sanitizeFilmLook } from './motion-effects.js';
import { FILM_LOOKS } from '../../render/film/film-looks.js';

export const MIN_CLIP_SECONDS = 0.2;
export const DEFAULT_IMAGE_SECONDS = 3;
export const MAX_IMAGE_SECONDS = 60;

let nextId = 1;

export function createClip({ kind, name = '', url = '', filePath = '', width = 0, height = 0, sourceDuration = 0, offline = false }) {
    if (kind !== 'video' && kind !== 'image') throw new Error(`Type de clip inconnu : ${kind}`);
    const clip = {
        id: `clip-${Date.now().toString(36)}-${nextId++}`,
        kind,
        name: String(name),
        url,
        filePath: String(filePath || ''),
        offline: Boolean(offline),
        width: Math.max(0, Math.round(width) || 0),
        height: Math.max(0, Math.round(height) || 0),
    };
    if (kind === 'video') {
        const d = Math.max(MIN_CLIP_SECONDS, Number(sourceDuration) || 0);
        Object.assign(clip, { sourceDuration: d, inPoint: 0, outPoint: d });
    } else {
        clip.duration = DEFAULT_IMAGE_SECONDS;
    }
    return clip;
}

export function clipDuration(clip) {
    if (!clip) return 0;
    if (clip.kind === 'image') return Math.max(MIN_CLIP_SECONDS, Number(clip.duration) || DEFAULT_IMAGE_SECONDS);
    return Math.max(MIN_CLIP_SECONDS, (Number(clip.outPoint) || 0) - (Number(clip.inPoint) || 0));
}

export function timelineDuration(clips) {
    return clips.reduce((sum, c) => sum + clipDuration(c), 0);
}

/** Début de chaque clip sur la timeline. */
export function clipStarts(clips) {
    const starts = [];
    let t = 0;
    for (const c of clips) {
        starts.push(t);
        t += clipDuration(c);
    }
    return starts;
}

/**
 * Clip affiché au temps `t` (secondes de timeline) et temps correspondant dans la source.
 * Au-delà de la fin, renvoie la dernière image du dernier clip.
 */
export function locate(clips, t) {
    if (!clips.length) return null;
    const time = Math.max(0, Number(t) || 0);
    let start = 0;
    for (let i = 0; i < clips.length; i++) {
        const clip = clips[i];
        const d = clipDuration(clip);
        const isLast = i === clips.length - 1;
        if (time < start + d || isLast) {
            const local = Math.min(d, time - start);
            const sourceTime = clip.kind === 'video'
                ? Math.min(clip.outPoint, clip.inPoint + local)
                : 0;
            return { index: i, clip, clipStart: start, local, sourceTime };
        }
        start += d;
    }
    return null;
}

/** Découpe d'un clip vidéo (bornée à la source, durée minimale garantie). */
export function setTrim(clip, { inPoint = clip.inPoint, outPoint = clip.outPoint } = {}) {
    if (clip.kind !== 'video') return clip;
    const max = clip.sourceDuration;
    let a = Math.min(Math.max(0, Number(inPoint) || 0), max - MIN_CLIP_SECONDS);
    let b = Math.min(Math.max(Number(outPoint) || 0, MIN_CLIP_SECONDS), max);
    if (b - a < MIN_CLIP_SECONDS) {
        if (inPoint !== clip.inPoint) a = b - MIN_CLIP_SECONDS;
        else b = a + MIN_CLIP_SECONDS;
    }
    return { ...clip, inPoint: Math.max(0, a), outPoint: Math.min(max, b) };
}

export function setImageDuration(clip, seconds) {
    if (clip.kind !== 'image') return clip;
    const d = Math.min(MAX_IMAGE_SECONDS, Math.max(MIN_CLIP_SECONDS, Number(seconds) || DEFAULT_IMAGE_SECONDS));
    return { ...clip, duration: d };
}

export function moveClip(clips, id, delta) {
    const i = clips.findIndex((c) => c.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= clips.length) return clips;
    const next = clips.slice();
    [next[i], next[j]] = [next[j], next[i]];
    return next;
}

export function removeClip(clips, id) {
    return clips.filter((c) => c.id !== id);
}

/** Taille de sortie (paire, multiple de 2 pour l'encodeur H.264). */
export const OUTPUT_FORMATS = Object.freeze({
    '16:9': { width: 1920, height: 1080 },
    '9:16': { width: 1080, height: 1920 },
    '1:1': { width: 1080, height: 1080 },
    '4:3': { width: 1440, height: 1080 },
});

/** Nombre d'images et horodatage de chaque image à exporter. */
export function exportFrameTimes(duration, fps) {
    const rate = Math.max(1, Math.min(120, Math.round(fps) || 30));
    const count = Math.max(1, Math.ceil(Math.max(0, duration) * rate - 1e-6));
    return { fps: rate, count, frameDuration: 1 / rate };
}

export function formatTimecode(seconds) {
    const s = Math.max(0, Number(seconds) || 0);
    const m = Math.floor(s / 60);
    const rest = s - m * 60;
    return `${m}:${rest.toFixed(1).padStart(4, '0')}`;
}

const clampNum = (v, lo, hi, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};

/**
 * Sérialise l'état de la timeline Motion en JSON sûr et compact pour la persistance catalogue.
 * Les URL blob éphémères ne sont pas persistées ; seul `filePath` (Tauri) + métadonnées le sont.
 */
export function serializeTimelineState(session) {
    if (!session || typeof session !== 'object') return null;
    const format = OUTPUT_FORMATS[session.format] ? session.format : '16:9';
    const fps = [24, 25, 30, 60].includes(Number(session.fps)) ? Number(session.fps) : 30;
    const p = session.params || {};
    const clips = (Array.isArray(session.clips) ? session.clips : [])
        .filter((c) => c && (c.kind === 'video' || c.kind === 'image'))
        .slice(0, 200)
        .map((c) => {
            const base = {
                id: String(c.id || '').slice(0, 64),
                kind: c.kind,
                name: String(c.name || '').slice(0, 240),
                filePath: String(c.filePath || '').slice(0, 1024),
                width: Math.max(0, Math.round(Number(c.width) || 0)),
                height: Math.max(0, Math.round(Number(c.height) || 0)),
            };
            if (c.kind === 'video') {
                const sd = Math.max(MIN_CLIP_SECONDS, clampNum(c.sourceDuration, MIN_CLIP_SECONDS, 86400, MIN_CLIP_SECONDS));
                const trimmed = setTrim({ ...base, kind: 'video', sourceDuration: sd, inPoint: c.inPoint, outPoint: c.outPoint }, { inPoint: c.inPoint, outPoint: c.outPoint });
                return { ...base, sourceDuration: sd, inPoint: trimmed.inPoint, outPoint: trimmed.outPoint };
            }
            return { ...base, duration: clampNum(c.duration, MIN_CLIP_SECONDS, MAX_IMAGE_SECONDS, DEFAULT_IMAGE_SECONDS) };
        });

    const a = session.audioTrack;
    const audioTrack = a && typeof a === 'object' && a.name
        ? {
            name: String(a.name).slice(0, 240),
            filePath: String(a.filePath || '').slice(0, 1024),
            durationSec: Math.max(0, clampNum(a.durationSec, 0, 86400, 0)),
            gain: clampNum(a.gain, 0, 2, 1),
            offsetSec: clampNum(a.offsetSec, 0, 86400, 0),
            trimInSec: clampNum(a.trimInSec, 0, 86400, 0),
        }
        : null;

    return {
        version: 1,
        savedAt: Date.now(),
        format,
        fps,
        lutChoice: typeof session.lutChoice === 'string' && !session.lutChoice.startsWith('imported:')
            ? session.lutChoice.slice(0, 128)
            : 'none',
        params: {
            lutMix: clampNum(p.lutMix, 0, 1, 1),
            bloom: clampNum(p.bloom, 0, 1.5, 0),
            halation: clampNum(p.halation, 0, 2, 0),
            grain: clampNum(p.grain, 0, 0.3, 0),
            ...sanitizeEffectParams(p),
            filmLook: sanitizeFilmLook(p.filmLook, FILM_LOOKS.map((l) => l.id)),
        },
        clips,
        audioTrack,
    };
}

/**
 * Reconstruit un état de timeline Motion depuis les données persistées.
 * Les clips rechargés sont marqués `offline: true` tant que leur média n'a pas été réouvert.
 */
export function deserializeTimelineState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const clean = serializeTimelineState(raw);
    if (!clean) return null;
    clean.clips = clean.clips.map((c) => ({
        ...c,
        url: '',
        offline: true,
    }));
    if (clean.audioTrack) {
        clean.audioTrack = {
            ...clean.audioTrack,
            buffer: null,
            offline: true,
        };
    }
    return clean;
}

/**
 * Découpe et cale les canaux PCM Float32 d'une piste audio sur la durée exacte de la timeline,
 * avec gain et fondu d'entrée/sortie de 5 ms (zéro clic) à l'export vidéo.
 */
export function sliceAudioTrackPcm({
    channels,
    sampleRate = 48000,
    timelineSeconds = 0,
    trimInSec = 0,
    offsetSec = 0,
    gain = 1,
} = {}) {
    if (!Array.isArray(channels) || !channels.length || timelineSeconds <= 0) return [];
    const sr = Math.max(8000, Math.round(Number(sampleRate) || 48000));
    const totalFrames = Math.max(1, Math.ceil(timelineSeconds * sr));
    const startOutFrame = Math.max(0, Math.round((Number(offsetSec) || 0) * sr));
    const startSrcFrame = Math.max(0, Math.round((Number(trimInSec) || 0) * sr));
    const g = Math.max(0, Math.min(2, Number(gain) ?? 1));
    const fadeSamples = Math.min(Math.round(sr * 0.005), Math.floor(totalFrames / 4));

    return channels.map((src) => {
        const out = new Float32Array(totalFrames);
        if (!src || !src.length || startOutFrame >= totalFrames || startSrcFrame >= src.length) {
            return out;
        }
        const copyLen = Math.min(totalFrames - startOutFrame, src.length - startSrcFrame);
        for (let i = 0; i < copyLen; i++) {
            let amp = g;
            if (fadeSamples > 0) {
                if (i < fadeSamples) amp *= i / fadeSamples;
                else if (i >= copyLen - fadeSamples) amp *= (copyLen - 1 - i) / fadeSamples;
            }
            out[startOutFrame + i] = Math.max(-1, Math.min(1, src[startSrcFrame + i] * amp));
        }
        return out;
    });
}
