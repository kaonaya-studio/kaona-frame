// Export vidéo de Motion (Lot 2 de Kaona Frame).
//
// Chaque image de la timeline est rendue par le même shader que l'aperçu (LUT, bloom, halation,
// grain, glitch, cathodique, tunnel, calque de détection), sur un canvas dédié à la taille de sortie, puis encodée par WebCodecs et multiplexée
// par mediabunny : H.264 dans un .mp4 si l'ordinateur sait l'encoder, sinon VP9 / AV1 / VP8
// dans un .webm. Les vidéos sources sont lues image par image (positionnement exact), donc
// l'export est déterministe et ne dépend pas de la fluidité de l'aperçu.
//
// Limites connues : fichier assemblé en mémoire avant l'enregistrement.

import {
    AudioBufferSource,
    BufferTarget,
    CanvasSource,
    Mp4OutputFormat,
    Output,
    QUALITY_HIGH,
    WebMOutputFormat,
    getFirstEncodableAudioCodec,
    getFirstEncodableVideoCodec,
} from 'mediabunny';
import { createDetectionLayer } from './motion-effects.js';
import { createMotionRenderer } from './motion-renderer.js';
import { exportFrameTimes, locate, sliceAudioTrackPcm, timelineDuration } from './timeline.js';

const CODEC_PREFERENCE = ['avc', 'vp9', 'av1', 'vp8'];

/** Codec et conteneur utilisables sur cet ordinateur, ou `null` si WebCodecs est absent. */
export async function pickExportCodec(width, height) {
    if (typeof VideoEncoder === 'undefined') return null;
    try {
        const codec = await getFirstEncodableVideoCodec(CODEC_PREFERENCE, { width, height });
        if (!codec) return null;
        return { codec, container: codec === 'avc' ? 'mp4' : 'webm' };
    } catch {
        return null;
    }
}

function waitForEvent(target, event, timeoutMs) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { cleanup(); reject(new Error(`délai dépassé (${event})`)); }, timeoutMs);
        const ok = () => { cleanup(); resolve(); };
        const fail = () => { cleanup(); reject(new Error('lecture impossible')); };
        const cleanup = () => {
            clearTimeout(timer);
            target.removeEventListener(event, ok);
            target.removeEventListener('error', fail);
        };
        target.addEventListener(event, ok, { once: true });
        target.addEventListener('error', fail, { once: true });
    });
}

async function loadClipMedia(clip) {
    if (clip.kind === 'image') {
        const img = new Image();
        img.src = clip.url;
        await img.decode();
        return img;
    }
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    const loaded = waitForEvent(video, 'loadeddata', 15000);
    video.src = clip.url;
    await loaded;
    return video;
}

async function seekExact(video, time) {
    const target = Math.max(0, Math.min(time, (video.duration || time) - 0.001));
    if (Math.abs(video.currentTime - target) < 0.0005 && video.readyState >= 2) return;
    const seeked = waitForEvent(video, 'seeked', 10000);
    video.currentTime = target;
    await seeked;
    // L'image décodée peut arriver juste après « seeked » : on attend sa présentation si possible.
    if (typeof video.requestVideoFrameCallback === 'function') {
        await Promise.race([
            new Promise((resolve) => video.requestVideoFrameCallback(() => resolve())),
            new Promise((resolve) => setTimeout(resolve, 120)),
        ]);
    }
}

function releaseMedia(el) {
    if (el && typeof el.pause === 'function') {
        el.pause();
        el.removeAttribute('src');
        el.load();
    }
}

/** Codec audio compatible avec le conteneur et WebCodecs, ou `null` si indisponible. */
export async function pickAudioCodec(container, { numberOfChannels = 2, sampleRate = 48000 } = {}) {
    if (typeof AudioEncoder === 'undefined') return null;
    const prefs = container === 'mp4' ? ['aac', 'opus'] : ['opus', 'aac'];
    try {
        return await getFirstEncodableAudioCodec(prefs, { numberOfChannels, sampleRate });
    } catch {
        return null;
    }
}

function buildPreparedAudioBuffer(audioBuffer, timelineSeconds, { gain = 1, trimInSec = 0, offsetSec = 0 } = {}) {
    if (!audioBuffer || typeof AudioBuffer === 'undefined' || timelineSeconds <= 0) return null;
    const numCh = Math.max(1, Math.min(2, audioBuffer.numberOfChannels || 1));
    const sr = audioBuffer.sampleRate || 48000;
    const rawChannels = [];
    for (let c = 0; c < numCh; c++) rawChannels.push(audioBuffer.getChannelData(c));
    const sliced = sliceAudioTrackPcm({
        channels: rawChannels,
        sampleRate: sr,
        timelineSeconds,
        trimInSec,
        offsetSec,
        gain,
    });
    if (!sliced.length || !sliced[0].length) return null;
    const outBuf = new AudioBuffer({ length: sliced[0].length, numberOfChannels: numCh, sampleRate: sr });
    for (let c = 0; c < numCh; c++) outBuf.copyToChannel(sliced[c], c);
    return outBuf;
}

/**
 * Exporte la timeline. Renvoie `{ bytes, container, codec, audioCodec, hasAudio, frames }`.
 * `signal` (AbortSignal) interrompt l'export entre deux images.
 */
export async function exportTimeline({
    clips,
    width,
    height,
    fps = 30,
    lut = null,
    params = {},
    audioBuffer = null,
    audioGain = 1,
    audioTrimInSec = 0,
    audioOffsetSec = 0,
    onProgress,
    signal,
}) {
    if (!clips?.length) throw new Error('Timeline vide.');
    if (clips.some((c) => c.offline || !c.url)) {
        throw new Error('Un ou plusieurs clips sont hors-ligne : relocalisez-les avant l’export.');
    }
    const choice = await pickExportCodec(width, height);
    if (!choice) {
        const err = new Error('Aucun encodeur vidéo disponible.');
        err.code = 'NO_ENCODER';
        throw err;
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const renderer = createMotionRenderer(canvas, { preserveDrawingBuffer: true });
    if (!renderer) {
        const err = new Error('WebGL2 indisponible.');
        err.code = 'NO_WEBGL';
        throw err;
    }
    renderer.setLut(lut);
    renderer.setParams(params);
    renderer.setFps?.(fps);
    const detection = createDetectionLayer();

    const output = new Output({
        format: choice.container === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
        target: new BufferTarget(),
    });
    const source = new CanvasSource(canvas, { codec: choice.codec, quality: QUALITY_HIGH });
    const totalSec = timelineDuration(clips);
    const { count, frameDuration, fps: rate } = exportFrameTimes(totalSec, fps);
    output.addVideoTrack(source, { frameRate: rate });

    let audioSource = null;
    let audioCodec = null;
    const preparedAudio = audioBuffer
        ? buildPreparedAudioBuffer(audioBuffer, totalSec, { gain: audioGain, trimInSec: audioTrimInSec, offsetSec: audioOffsetSec })
        : null;
    if (preparedAudio) {
        audioCodec = await pickAudioCodec(choice.container, {
            numberOfChannels: preparedAudio.numberOfChannels,
            sampleRate: preparedAudio.sampleRate,
        });
        if (audioCodec) {
            audioSource = new AudioBufferSource({ codec: audioCodec, bitrate: QUALITY_HIGH });
            output.addAudioTrack(audioSource);
        }
    }

    await output.start();
    if (audioSource && preparedAudio) {
        await audioSource.add(preparedAudio);
        if (typeof audioSource.close === 'function') audioSource.close();
    }

    const media = new Map();
    let currentIndex = -1;
    let finished = false;
    try {
        for (let i = 0; i < count; i++) {
            if (signal?.aborted) throw new DOMException('Export annulé', 'AbortError');
            const t = i * frameDuration;
            const loc = locate(clips, t);
            if (loc.index !== currentIndex) {
                // Un seul clip décodé à la fois : la mémoire reste bornée sur une longue timeline.
                for (const [id, el] of media) {
                    if (id !== loc.clip.id) { releaseMedia(el); media.delete(id); }
                }
                currentIndex = loc.index;
            }
            let el = media.get(loc.clip.id);
            if (!el) {
                el = await loadClipMedia(loc.clip);
                media.set(loc.clip.id, el);
            }
            if (loc.clip.kind === 'video') await seekExact(el, loc.sourceTime);
            renderer.uploadSource(el);
            renderer.setOverlay(detection.update(el, t, width, height, params));
            renderer.render(t);
            await source.add(t, frameDuration);
            onProgress?.(i + 1, count);
        }
        await output.finalize();
        finished = true;
        return {
            bytes: new Uint8Array(output.target.buffer),
            container: choice.container,
            codec: choice.codec,
            audioCodec,
            hasAudio: Boolean(audioSource),
            frames: count,
        };
    } finally {
        if (!finished) await output.cancel().catch(() => {});
        for (const el of media.values()) releaseMedia(el);
        renderer.dispose();
    }
}
