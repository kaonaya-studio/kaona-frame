// The page's side of the Kaona Create (/visuals) export: which formats and
// codecs the browser offers, where the file goes, offline 48 kHz stereo audio
// mixing (OfflineAudioContext), and the worker that does the work
// (export.worker.js: hardware decoding, WebGL2 rendering, hardware video +
// AAC/Opus audio encoding, written straight to disk).

import { Quality, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { EXPORT_SAMPLE_RATE, renderOfflineAudioMix } from './audioEngine';
import { hasActiveAudioClips, hasActiveAudioOrTriggerClips } from './timeline';
import { collectProjectFontPayloads } from './fontManager';
import { encodePcmToWavBuffer } from './videoAudioExtractor';

export const EXPORT_CONTAINERS = [
    { id: 'mp4', ext: 'mp4', mime: 'video/mp4', label: 'MP4 (H.264 / HEVC / AV1)', badge: 'MP4', supportsAlpha: false, supportsAudio: true },
    { id: 'webm-alpha', ext: 'webm', mime: 'video/webm', label: 'WebM VP9 + Canal Alpha (Transparent)', badge: 'ALPHA', supportsAlpha: true, supportsAudio: true },
    { id: 'webp', ext: 'webp', mime: 'image/webp', label: 'WebP Animé (24-bit + Alpha Lisse)', badge: 'WEBP', supportsAlpha: true, supportsAudio: false },
    { id: 'gif', ext: 'gif', mime: 'image/gif', label: 'GIF Bouclé (256 couleurs)', badge: 'GIF', supportsAlpha: true, supportsAudio: false },
    { id: 'wav', ext: 'wav', mime: 'audio/wav', label: 'Audio Master .WAV (48 kHz · 24-bit)', badge: 'WAV', supportsAlpha: false, supportsAudio: true, audioOnly: true },
];
export const EXPORT_CONTAINER_BY_ID = Object.fromEntries(EXPORT_CONTAINERS.map((c) => [c.id, c]));

export const FORMATS = [
    { id: 'sq2160', label: 'Carré 2160 × 2160 (4K)', width: 2160, height: 2160 },
    { id: 'uhd', label: '16:9 3840 × 2160 (4K UHD)', width: 3840, height: 2160 },
    { id: 'qhd', label: '16:9 2560 × 1440 (2K QHD)', width: 2560, height: 1440 },
    { id: 'hd', label: '16:9 1920 × 1080 (Full HD)', width: 1920, height: 1080 },
    { id: 'vert', label: '9:16 2160 × 3840 (Vertical 4K)', width: 2160, height: 3840 },
    { id: 'vert1080', label: '9:16 1080 × 1920 (Vertical HD)', width: 1080, height: 1920 },
    { id: 'inst45', label: '4:5 1080 × 1350 (Portrait Social)', width: 1080, height: 1350 },
    { id: 'inst45_2k', label: '4:5 2160 × 2700 (Portrait 4K)', width: 2160, height: 2700 },
    { id: 'cinema4k', label: '21:9 3840 × 1644 (Cinéma Scope)', width: 3840, height: 1644 },
    { id: 'sq3840', label: 'Carré 3840 × 3840 (HEVC/AV1)', width: 3840, height: 3840 },
    { id: 'sq1080', label: 'Carré 1080 × 1080 (HD)', width: 1080, height: 1080 },
    { id: 'custom', label: 'Personnalisé (L × H)…', width: 1920, height: 1080, custom: true },
];
export const FORMAT_BY_ID = Object.fromEntries(FORMATS.map((f) => [f.id, f]));

export const FPS_PRESETS = [
    { fps: 24, value: 24, label: '24 i/s (Cinéma)' },
    { fps: 25, value: 25, label: '25 i/s (PAL)' },
    { fps: 30, value: 30, label: '30 i/s' },
    { fps: 50, value: 50, label: '50 i/s' },
    { fps: 60, value: 60, label: '60 i/s' },
    { fps: 120, value: 120, label: '120 i/s' },
];

/**
 * Clamps a resolution dimension to [128, 4096] and rounds to an even integer
 * (required by hardware YUV420 H.264/HEVC/AV1 video encoders).
 */
export function sanitizeDimension(val, fallback = 1920) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    const clamped = Math.max(128, Math.min(4096, Math.round(n)));
    return clamped % 2 === 0 ? clamped : clamped + 1;
}

/**
 * Resolves the effective `{ id, label, width, height, custom }` format object
 * from `project.output` (supporting both preset IDs and custom `width × height`).
 */
export function resolveOutputFormat(output) {
    if (output?.format === 'custom') {
        const width = sanitizeDimension(output.customWidth, 1920);
        const height = sanitizeDimension(output.customHeight, 1080);
        return {
            id: 'custom',
            label: `Personnalisé ${width} × ${height}`,
            width,
            height,
            custom: true,
        };
    }
    const preset = FORMAT_BY_ID[output?.format];
    if (preset && !preset.custom) return preset;
    return FORMATS[0];
}

/**
 * Resolves the effective project frame rate (1..240 fps).
 */
export function resolveOutputFps(output) {
    const n = Number(output?.fps);
    if (!Number.isFinite(n) || n <= 0) return 60;
    return Math.max(1, Math.min(240, Math.round(n * 100) / 100));
}

export const CODECS = [
    { id: 'avc', label: 'H.264' },
    { id: 'hevc', label: 'HEVC (H.265)' },
    { id: 'av1', label: 'AV1' },
    { id: 'vp9', label: 'VP9' },
];

export const AUDIO_EXPORT_BITRATE = 256000; // 256 kbps AAC / Opus

// Presets Plateformes & « Pack Sortie Musicale » (Chantier #4 — Kaona Create v1.11.0)
export const RELEASE_EXPORT_PRESETS = [
    {
        id: 'spotify_canvas',
        label: 'Spotify Canvas (9:16 · Muet · 3–8s)',
        shortLabel: 'Spotify Canvas',
        formatId: 'vert1080',
        width: 1080,
        height: 1920,
        fps: 30,
        bitrateMbps: 16,
        includeAudio: false,
        minLoopSec: 3,
        maxLoopSec: 8,
        suffix: 'spotify-canvas',
    },
    {
        id: 'reels_tiktok',
        label: 'Reels / TikTok / Shorts (9:16 · 60 i/s)',
        shortLabel: 'Reels / TikTok',
        formatId: 'vert1080',
        width: 1080,
        height: 1920,
        fps: 60,
        bitrateMbps: 30,
        includeAudio: true,
        suffix: 'reels-tiktok-9x16',
    },
    {
        id: 'youtube_4k',
        label: 'YouTube Master 4K UHD (16:9 · 60 i/s)',
        shortLabel: 'YouTube 4K',
        formatId: 'uhd',
        width: 3840,
        height: 2160,
        fps: 60,
        bitrateMbps: 65,
        includeAudio: true,
        suffix: 'youtube-4k-16x9',
    },
    {
        id: 'square_cover',
        label: 'Cover Animée Carrée (1:1 · 1080p)',
        shortLabel: 'Cover 1:1',
        formatId: 'sq1080',
        width: 1080,
        height: 1080,
        fps: 60,
        bitrateMbps: 24,
        includeAudio: true,
        suffix: 'cover-1x1',
    },
    {
        id: 'portrait_feed',
        label: 'Feed Social Portrait (4:5 · 1080×1350)',
        shortLabel: 'Feed 4:5',
        formatId: 'inst45',
        width: 1080,
        height: 1350,
        fps: 60,
        bitrateMbps: 25,
        includeAudio: true,
        suffix: 'feed-4x5',
    },
];
export const RELEASE_PRESET_BY_ID = Object.fromEntries(RELEASE_EXPORT_PRESETS.map((p) => [p.id, p]));

/**
 * Vérifie la conformité d'un preset plateforme (ex. Spotify Canvas exige une boucle muette de 3s à 8s).
 */
export function validatePlatformPreset(presetId, project) {
    const preset = RELEASE_PRESET_BY_ID[presetId];
    if (!preset) return { valid: true, warning: false };
    const loop = Number(project?.loop) || 0;
    if (preset.minLoopSec && preset.maxLoopSec && (loop < preset.minLoopSec || loop > preset.maxLoopSec)) {
        return {
            valid: false,
            warning: true,
            code: 'spotify_canvas_duration',
            recommendedLoop: Math.min(preset.maxLoopSec, Math.max(preset.minLoopSec, Math.round(loop) || 8)),
            messageFr: `Spotify Canvas exige une boucle entre ${preset.minLoopSec}s et ${preset.maxLoopSec}s (actuellement ${loop.toFixed(1)}s). Piste audio automatiquement coupée.`,
            messageEn: `Spotify Canvas requires a ${preset.minLoopSec}s–${preset.maxLoopSec}s loop (currently ${loop.toFixed(1)}s). Audio track is automatically muted.`,
        };
    }
    return { valid: true, warning: false };
}

export function exportSupported() {
    return typeof window !== 'undefined' && 'VideoEncoder' in window && 'OffscreenCanvas' in window && 'Worker' in window;
}

/**
 * Probes which audio codec (AAC mp4a.40.2 at 256 kbps first, then Opus) the
 * browser's AudioEncoder supports at 48 000 Hz stereo for MP4 muxing.
 */
export async function probeAudioCodec(sampleRate = EXPORT_SAMPLE_RATE, bitrate = AUDIO_EXPORT_BITRATE, container = 'mp4') {
    if (typeof window === 'undefined' || !('AudioEncoder' in window)) return null;
    const candidates = container === 'webm-alpha' || container === 'webm' ? ['opus'] : ['aac', 'opus'];
    for (const codec of candidates) {
        try {
            const ok = await canEncodeAudio(codec, {
                numberOfChannels: 2,
                sampleRate,
                quality: new Quality({ bitrate }),
            });
            if (ok) return codec;
        } catch {
            // Try next codec
        }
    }
    return null;
}

/**
 * For each codec: whether the graphics card can encode it at this size
 * (hw), and whether the browser can at all (ok). The card is asked at
 * 30 i/s at most, the rate the worker declares to it (see export.worker.js).
 */
export async function probeCodecs({ width, height, fps, bitrate }) {
    const out = {};
    for (const c of CODECS) {
        const options = { width, height, frameRate: fps, quality: new Quality({ bitrate }) };
        let hw = false;
        let ok = false;
        try {
            hw = await canEncodeVideo(c.id, { ...options, frameRate: Math.min(fps, 30), hardwareAcceleration: 'prefer-hardware' });
            ok = hw || (await canEncodeVideo(c.id, options));
        } catch {
            // Not this one.
        }
        out[c.id] = { hw, ok };
    }
    return out;
}

const AUTO_ORDER_SMALL = ['avc', 'hevc', 'av1', 'vp9'];
const AUTO_ORDER_LARGE = ['hevc', 'av1', 'avc', 'vp9'];

/** The codec to use: the one chosen, else the best the GPU encodes at this size, else the first that works. */
export function resolveCodec(choice, support, format) {
    if (choice && choice !== 'auto' && support?.[choice]?.ok) return { codec: choice, hardware: support[choice].hw };
    const order = format && format.width * format.height > 2160 * 2160 ? AUTO_ORDER_LARGE : AUTO_ORDER_SMALL;
    const hw = order.find((id) => support?.[id]?.hw);
    if (hw) return { codec: hw, hardware: true };
    const ok = order.find((id) => support?.[id]?.ok);
    return ok ? { codec: ok, hardware: false } : null;
}

/**
 * Asks where to save, before anything else (the browser only opens the
 * dialog within the click). In the Kaona Create desktop app, uses the native
 * OS save dialog and returns `{ desktopPath }` for direct disk writing.
 */
export async function chooseDestination(suggestedName, startIn = null, container = 'mp4') {
    const cInfo = EXPORT_CONTAINER_BY_ID[container] || EXPORT_CONTAINERS[0];
    if (typeof window !== 'undefined' && window.kaonaCreateDesktop?.chooseSaveFile) {
        const defaultDir = startIn?.desktopPath || null;
        const picked = await window.kaonaCreateDesktop.chooseSaveFile({ suggestedName, defaultDir });
        const filePath = typeof picked === 'string' ? picked : picked?.path;
        if (!filePath) return null;
        return { desktopPath: filePath };
    }
    if (typeof window.showSaveFilePicker !== 'function') return 'memory';
    try {
        return await window.showSaveFilePicker({
            suggestedName,
            ...(startIn && !startIn.desktopPath ? { startIn } : {}),
            types: [{ description: cInfo.label, accept: { [cInfo.mime]: [`.${cInfo.ext}`] } }],
        });
    } catch (err) {
        if (err?.name === 'AbortError') return null;
        throw err;
    }
}

/**
 * Creates a WritableStream that writes directly to a native disk file in the
 * Kaona Create desktop application.
 */
async function createDesktopWritableStream(filePath, byteStats = null) {
    const api = window.kaonaCreateDesktop;
    const streamId = await api.openWriteStream(filePath);
    let cursor = 0;
    return new WritableStream({
        async write(chunk) {
            // StreamTarget passes { type: 'write', data: Uint8Array, position: number } or Uint8Array
            if (chunk && typeof chunk === 'object' && chunk.type === 'write' && chunk.data) {
                const len = chunk.data.byteLength ?? chunk.data.length ?? 0;
                const pos = Number.isFinite(chunk.position) ? chunk.position : cursor;
                cursor = pos + len;
                if (byteStats) byteStats.bytesWritten = Math.max(byteStats.bytesWritten || 0, cursor);
                await api.writeStreamChunk(streamId, chunk.data, chunk.position);
            } else if (chunk instanceof Uint8Array || chunk instanceof ArrayBuffer) {
                const len = chunk.byteLength ?? chunk.length ?? 0;
                cursor += len;
                if (byteStats) byteStats.bytesWritten = Math.max(byteStats.bytesWritten || 0, cursor);
                await api.writeStreamChunk(streamId, chunk, null);
            }
        },
        async close() {
            await api.closeWriteStream(streamId);
        },
        async abort() {
            await api.abortWriteStream(streamId);
        },
    });
}

/**
 * Runs the export in its worker. If active audio clips are present on the
 * Timeline (and `includeAudio !== false`), mixes the stereo 48 000 Hz audio
 * offline via `OfflineAudioContext` and sends it to `export.worker.js` to be
 * encoded (`mp4a.40.2` AAC 256 kbps or Opus) and muxed frame-by-frame with the
 * video track.
 */
export async function runExport({
    project,
    files,
    audioBuffers = null,
    includeAudio = true,
    container = 'mp4',
    wavBitDepth = 24,
    format,
    fps,
    bitrateMbps,
    codec,
    hardware,
    destination,
    onProgress,
    onThumb,
    signal,
}) {
    const cInfo = EXPORT_CONTAINER_BY_ID[container] || EXPORT_CONTAINERS[0];
    const memory = destination === 'memory';
    const isDesktopDest = destination && typeof destination === 'object' && !!destination.desktopPath;

    // Fast path: Audio-only Studio Master .WAV export (48 kHz, 24-bit PCM or 32-bit Float)
    if (cInfo.audioOnly) {
        onProgress?.({ done: 0, total: 1, warming: true, stage: 'Mixage Master WAV 48 kHz…' });
        const mixed = await renderOfflineAudioMix(project, audioBuffers || new Map(), EXPORT_SAMPLE_RATE);
        if (signal?.aborted) {
            const err = new Error('Export arrêté');
            err.name = 'AbortError';
            throw err;
        }
        const wavBuf = encodePcmToWavBuffer(mixed.left, mixed.right, mixed.sampleRate, { bitDepth: wavBitDepth });
        onProgress?.({ done: 1, total: 1, fps: 0, etaS: 0 });
        if (memory) {
            return {
                blob: new Blob([wavBuf], { type: 'audio/wav' }),
                bytesWritten: wavBuf.byteLength,
                savedPath: null,
                audioCodec: `pcm-${wavBitDepth}`,
                hasAudio: true,
            };
        }
        const wavStats = { bytesWritten: 0 };
        const writable = isDesktopDest
            ? await createDesktopWritableStream(destination.desktopPath, wavStats)
            : await destination.createWritable();
        const writer = writable.getWriter();
        await writer.write(new Uint8Array(wavBuf));
        await writer.close();
        return {
            audioCodec: `pcm-${wavBitDepth}`,
            hasAudio: true,
            bytesWritten: wavBuf.byteLength || wavStats.bytesWritten,
            savedPath: isDesktopDest ? destination.desktopPath : null,
        };
    }

    const bitrate = Math.round(bitrateMbps * 1e6);
    if (memory && (bitrate / 8) * project.loop > 1.5e9) {
        throw new Error('Ce navigateur ne sait pas écrire sur le disque : un export aussi long ne tiendrait pas en mémoire. Utilise Chrome, Edge ou l’application de bureau Kaona Frame.');
    }

    // Collect custom/system font binaries so OffscreenCanvas inside export.worker.js renders identical typography
    const fontPayloads = await collectProjectFontPayloads(project).catch(() => []);

    const hasBuffers = Boolean(audioBuffers && (audioBuffers.size > 0 || Object.keys(audioBuffers).length > 0));
    const hasAudibleAudio = hasBuffers && hasActiveAudioClips(project);
    const hasAudioOrTrigger = hasBuffers && hasActiveAudioOrTriggerClips(project);
    const visLayers = (project?.layers || []).filter((l) => l && l.kind === 'visualizer');
    const hasVisualizerLayer = visLayers.length > 0 && hasAudioOrTrigger;
    const wantsAudioTrack = cInfo.supportsAudio && includeAudio !== false && hasAudibleAudio;
    const needsAudioReactiveBands = hasAudioOrTrigger;

    let audioPayload = null;
    let visAudioPayload = null;
    let bandsTimeline = null;
    const transferList = [];

    if (wantsAudioTrack || needsAudioReactiveBands || hasVisualizerLayer) {
        onProgress?.({ done: 0, total: Math.round(project.loop * fps), warming: true, stage: 'Mixage audio 48 kHz…' });
        const mixed = await renderOfflineAudioMix(project, audioBuffers, EXPORT_SAMPLE_RATE);
        bandsTimeline = mixed.bandsTimeline;

        if (wantsAudioTrack) {
            const audioCodec = await probeAudioCodec(EXPORT_SAMPLE_RATE, AUDIO_EXPORT_BITRATE, container);
            if (audioCodec) {
                audioPayload = {
                    codec: audioCodec,
                    sampleRate: mixed.sampleRate,
                    numberOfChannels: 2,
                    totalFrames: mixed.totalFrames,
                    bitrate: AUDIO_EXPORT_BITRATE,
                    planarData: mixed.planarData,
                };
                transferList.push(mixed.planarData.buffer);
            }
        }

        if (hasVisualizerLayer) {
            const byTrack = {};
            for (const vl of visLayers) {
                const src = vl.audioSource || 'master';
                if (src !== 'master' && src !== 'live' && mixed.byTrackPcm?.[src] && !byTrack[src]) {
                    const tr = mixed.byTrackPcm[src];
                    byTrack[src] = { left: tr.left, right: tr.right };
                    transferList.push(tr.left.buffer, tr.right.buffer);
                }
            }
            const needsMasterVisPlanar = !audioPayload;
            visAudioPayload = {
                sampleRate: mixed.sampleRate,
                totalFrames: mixed.totalFrames,
                planarData: needsMasterVisPlanar ? mixed.planarData : null,
                byTrack,
            };
            if (needsMasterVisPlanar && mixed.planarData?.buffer) {
                transferList.push(mixed.planarData.buffer);
            }
        }
    }

    const streamByteStats = { bytesWritten: 0 };
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./export.worker.js', import.meta.url), { type: 'module' });
        const finish = (fn) => {
            worker.terminate();
            signal?.removeEventListener('abort', onAbort);
            fn();
        };
        const onAbort = () => worker.postMessage({ type: 'abort' });
        signal?.addEventListener('abort', onAbort);
        worker.onmessage = async (e) => {
            const msg = e.data || {};
            if (msg.type === 'progress') onProgress?.(msg);
            else if (msg.type === 'thumb') onThumb?.(msg.bitmap);
            else if (msg.type === 'need-writable') {
                try {
                    const writable = isDesktopDest
                        ? await createDesktopWritableStream(destination.desktopPath, streamByteStats)
                        : await destination.createWritable();
                    worker.postMessage({ type: 'writable', writable }, [writable]);
                } catch (err) {
                    finish(() => reject(err));
                }
            } else if (msg.type === 'done') {
                const outBlob = msg.buffer ? new Blob([msg.buffer], { type: cInfo.mime }) : null;
                finish(() => resolve({
                    ...(outBlob ? { blob: outBlob } : {}),
                    bytesWritten: outBlob ? outBlob.size : streamByteStats.bytesWritten,
                    savedPath: isDesktopDest ? destination.desktopPath : null,
                    audioCodec: audioPayload?.codec || null,
                    hasAudio: Boolean(audioPayload),
                    container: cInfo.id,
                }));
            } else if (msg.type === 'error') {
                const err = new Error(msg.message);
                if (msg.aborted) err.name = 'AbortError';
                finish(() => reject(err));
            }
        };
        worker.onerror = (e) => finish(() => reject(new Error(e.message || 'Le worker d’export a planté.')));
        worker.postMessage({
            type: 'start',
            job: {
                project,
                files,
                container: cInfo.id,
                transparentBg: cInfo.id === 'webm-alpha' ? true : Boolean(project?.transparentBg),
                fontPayloads,
                width: format.width,
                height: format.height,
                fps,
                bitrate,
                codec: cInfo.id === 'webm-alpha' ? 'vp9' : codec,
                hardware: cInfo.id === 'webm-alpha' ? false : hardware,
                handle: memory || isDesktopDest ? null : destination,
                memory,
                audio: audioPayload,
                visAudio: visAudioPayload,
                bandsTimeline,
            },
        }, transferList);
    });
}
