// The Kaona Create (/visuals) export, in a worker of its own.
//
// Why a worker: the page's main thread draws the preview, runs React and,
// in a background tab, gets its timers slowed to once a minute; none of that
// may slow a 20-minute export. Here everything runs back to back, and every
// heavy step is on the graphics card:
//   decoding   each source video is read by mediabunny and decoded by the
//              browser's hardware decoder (WebCodecs), frames in order, a few
//              decoded ahead; no <video> seeking, which decoded every frame
//              again from the previous key frame (played backward, frames
//              are fetched a lot at a time, see BACKWARD_POOL_BYTES);
//   rendering  the same WebGL2 engine as the preview, on an OffscreenCanvas,
//              applying the exact NLE timeline envelopes (timelineStart,
//              timelineEnd, fadeInSec, fadeOutSec, crossfades) and audio-reactive
//              shader modulations;
//   encoding   WebCodecs VideoEncoder ('prefer-hardware', NVENC) + WebCodecs
//              AudioEncoder (AAC mp4a.40.2 at 256 kbps or Opus at 48 000 Hz
//              stereo), muxed in lockstep frame-by-frame to MP4 and written
//              straight into the file on disk.

import {
    ALL_FORMATS, AudioSample, AudioSampleSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input,
    Mp4OutputFormat, Output, Quality, StreamTarget, VideoSampleSink, WebMOutputFormat,
} from 'mediabunny';
import { sampleAudioBandsAt } from './audioEngine';
import { createEngine, layerClipTimes } from './engine';
import { EFFECT_BY_TYPE } from './effects';
import { getTrackMatteModeIndex, isVisualLayerRendered } from './timeline';
import { computeVisualizerTextureBytes } from './visualizerEngine';
import { parseModel3DFileBytes } from './model3dEngine';
import { createGifEncoder, muxAnimatedWebP } from './gifEncoder';

const HW_DECLARED_FPS = 30;
const BACKWARD_POOL_BYTES = 512 * 1024 * 1024;

let aborted = false;
let writableWaiter = null;

self.onmessage = (e) => {
    const msg = e.data || {};
    if (msg.type === 'start') run(msg.job).catch((err) => self.postMessage({ type: 'error', message: err?.message || String(err) }));
    else if (msg.type === 'abort') aborted = true;
    else if (msg.type === 'writable' && writableWaiter) writableWaiter(msg.writable);
};

async function openWritable(handle) {
    try {
        if (handle && typeof handle.createWritable === 'function') {
            return await handle.createWritable();
        }
    } catch {
        // Handed over by the page below.
    }
    return new Promise((resolve) => {
        writableWaiter = resolve;
        self.postMessage({ type: 'need-writable' });
    });
}

function stretches(list) {
    const out = [];
    let start = 0;
    let i = 0;
    while (i < list.length - 1) {
        if (!(list[i + 1] < list[i])) {
            i++;
            continue;
        }
        let j = i + 1;
        let downs = 1;
        while (j < list.length - 1 && list[j + 1] <= list[j]) {
            if (list[j + 1] < list[j]) downs++;
            j++;
        }
        if (downs >= 2) {
            if (i + 1 > start) out.push({ backward: false, times: list.slice(start, i + 1) });
            out.push({ backward: true, times: list.slice(i + 1, j + 1) });
            start = j + 1;
        }
        i = j;
    }
    if (start < list.length) out.push({ backward: false, times: list.slice(start) });
    return out;
}

async function openVideo(layer, file) {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error(`${layer.name} : aucune piste vidéo lisible.`);
    if (!(await track.canDecode())) throw new Error(`${layer.name} : ce navigateur ne sait pas décoder ce format vidéo.`);
    const first = await track.getFirstTimestamp();
    const end = await track.computeDuration();
    const upright = (await track.getRotation()) === 0 && !(await track.getFlip());
    const pixels = (await track.getDisplayWidth()) * (await track.getDisplayHeight());
    const lotSize = Math.max(8, Math.min(120, Math.floor(BACKWARD_POOL_BYTES / (4 * Math.max(1, pixels)))));
    const forward = (times) => {
        if (upright) {
            const it = new VideoSampleSink(track).samplesAtTimestamps(times);
            return (async function* () {
                for await (const sample of it) {
                    if (!sample) {
                        yield null;
                        continue;
                    }
                    const frame = sample.toVideoFrame();
                    sample.close();
                    yield frame;
                }
            })();
        }
        const it = new CanvasSink(track, { poolSize: 4 }).canvasesAtTimestamps(times);
        return (async function* () {
            for await (const wrapped of it) yield wrapped ? wrapped.canvas : null;
        })();
    };
    let pool = null;
    async function* backward(times) {
        pool ||= new CanvasSink(track, { poolSize: lotSize });
        for (let k = 0; k < times.length; k += lotSize) {
            const lot = [];
            for await (const wrapped of pool.canvasesAtTimestamps(times.slice(k, k + lotSize).reverse())) lot.push(wrapped ? wrapped.canvas : null);
            for (let n = lot.length - 1; n >= 0; n--) yield lot[n];
        }
    }
    const frames = (times) => {
        const parts = stretches(Array.from(times));
        return (async function* () {
            for (const part of parts) yield* (part.backward ? backward(part.times) : forward(part.times));
        })();
    };
    return { input, frames, first, duration: Math.max(1 / 60, end - first) };
}

async function run(job) {
    aborted = false;
    const {
        project, files, container = 'mp4', transparentBg = false, fontPayloads = [],
        width, height, fps: rawFps, bitrate, codec, hardware, handle, memory, audio, visAudio, bandsTimeline,
    } = job;
    const isGif = container === 'gif';
    const isWebp = container === 'webp';
    const isWebmAlpha = container === 'webm-alpha';
    const keepAlpha = Boolean(transparentBg || isWebmAlpha);
    // GIF delays use centiseconds (1/100s), so 20-25 fps gives smooth, exact cadence and compact files
    const fps = isGif ? Math.min(25, Math.max(8, Math.round(rawFps))) : isWebp ? Math.min(30, Math.max(8, Math.round(rawFps))) : rawFps;
    const loop = project.loop;
    const total = Math.max(1, Math.round(loop * fps));
    const feedback = project.effects.some((e) => e.enabled && EFFECT_BY_TYPE[e.type]?.feedback);
    const warm = feedback ? Math.min(Math.round(4 * fps), total) : 0;

    // Register custom / system font binaries inside OffscreenCanvas Worker
    if (Array.isArray(fontPayloads) && fontPayloads.length > 0 && typeof FontFace !== 'undefined' && self.fonts) {
        for (const fp of fontPayloads) {
            try {
                if (!fp?.family || !fp?.bytes) continue;
                const u8 = fp.bytes instanceof Uint8Array ? fp.bytes : new Uint8Array(fp.bytes);
                const face = new FontFace(fp.family, u8.slice().buffer);
                await face.load();
                self.fonts.add(face);
            } catch {
                // Ignore unsupported font variant in worker
            }
        }
    }

    const canvas = new OffscreenCanvas(width, height);
    const engine = createEngine(canvas, { halfFloat: feedback, alpha: keepAlpha });
    if (!engine) throw new Error('WebGL2 indisponible dans le worker d’export.');
    engine.setSize(width, height);
    const handoff = new OffscreenCanvas(width, height);
    const handoffCtx = handoff.getContext('2d', { alpha: keepAlpha, willReadFrequently: isGif });

    const sources = new Map();
    const videos = [];
    const inputs = [];
    const layersList = Array.isArray(project.layers) ? project.layers : [];
    const visAudioSourcesNeeded = new Set();

    for (let idx = 0; idx < layersList.length; idx++) {
        const layer = layersList[idx];
        const usedAsMatteStencil = idx > 0 && isVisualLayerRendered(layersList[idx - 1], layersList) && getTrackMatteModeIndex(layersList[idx - 1]?.trackMatte) > 0;
        if (!layer || (!isVisualLayerRendered(layer, layersList) && !usedAsMatteStencil)) continue;
        if (layer.kind === 'visualizer') {
            visAudioSourcesNeeded.add(layer.audioSource || 'master');
            const artFile = files?.[layer.id];
            if (artFile) {
                sources.set(layer.id, await createImageBitmap(artFile));
            }
            continue;
        }
        if (layer.kind === 'model3d') {
            const mFile = files?.[layer.id];
            if (mFile && typeof mFile.arrayBuffer === 'function') {
                try {
                    const ab = await mFile.arrayBuffer();
                    const mesh = parseModel3DFileBytes(ab, mFile.name || layer.file || '');
                    if (mesh && mesh.vertexCount > 0) {
                        engine.setModel3DMesh(layer.id, mesh);
                    }
                } catch {
                    // Fallback to procedural 3D primitive
                }
            }
            continue;
        }
        if (
            layer.kind === 'gradient'
            || layer.kind === 'solid'
            || layer.kind === 'particles'
            || layer.kind === 'generator'
            || layer.kind === 'lyrics'
            || layer.kind === 'detection'
            || layer.kind === 'live'
        ) {
            continue;
        }
        const file = files?.[layer.id];
        if (!file) continue;
        if (layer.kind === 'image') {
            sources.set(layer.id, await createImageBitmap(file));
            continue;
        }
        const v = await openVideo(layer, file);
        inputs.push(v.input);
        const clip = (i) => layerClipTimes(layer, v.duration, i < 0 ? loop + i / fps : i / fps, loop);
        function* heads() {
            for (let i = -warm; i < total; i++) yield v.first + clip(i).head;
        }
        function* tails() {
            for (let i = -warm; i < total; i++) {
                const c = clip(i);
                yield v.first + (c.tail ?? c.rest ?? c.head);
            }
        }
        const hasSplitOverlap = Array.isArray(layer.segments) && layer.segments.length > 1;
        videos.push({
            layer,
            clip,
            frames: v.frames(heads()),
            tails: layer.mode === 'crossfade' || hasSplitOverlap || layer.opticalFlow || layer.loopMorph ? v.frames(tails()) : null,
        });
    }

    // Prepare stereo PCM views for deterministic offline Visualizer rendering
    let masterVisLeft = null;
    let masterVisRight = null;
    const masterVisSr = audio?.sampleRate || visAudio?.sampleRate || 48000;
    const masterPlanar = audio?.planarData || visAudio?.planarData || null;
    const masterTotalFrames = audio?.totalFrames || visAudio?.totalFrames || 0;
    if (masterPlanar && masterTotalFrames > 0) {
        masterVisLeft = masterPlanar.subarray(0, masterTotalFrames);
        masterVisRight = masterPlanar.subarray(masterTotalFrames, masterTotalFrames * 2);
    }

    let writable = null;
    let target = null;
    let output = null;
    let source = null;
    let audioSource = null;
    let gifEncoder = null;
    const webpFrames = [];

    if (isGif) {
        if (!memory) writable = await openWritable(handle);
        gifEncoder = createGifEncoder({ width, height, loopCount: 0, transparent: keepAlpha, dither: true });
    } else if (isWebp) {
        if (!memory) writable = await openWritable(handle);
    } else {
        target = memory ? new BufferTarget() : new StreamTarget((writable = await openWritable(handle)), { chunked: true });
        const outFormat = isWebmAlpha
            ? new WebMOutputFormat()
            : new Mp4OutputFormat({ fastStart: memory ? 'in-memory' : false });
        output = new Output({ format: outFormat, target });
        source = new CanvasSource(handoff, {
            codec: isWebmAlpha ? 'vp9' : codec,
            alpha: keepAlpha ? 'keep' : 'discard',
            quality: new Quality({ bitrate }),
            keyFrameInterval: 2,
            latencyMode: 'quality',
            hardwareAcceleration: (!isWebmAlpha && hardware) ? 'prefer-hardware' : 'no-preference',
            onEncoderConfig: (config) => {
                if (isWebmAlpha || !hardware || fps <= HW_DECLARED_FPS) return;
                config.framerate = HW_DECLARED_FPS;
                if (config.bitrate) config.bitrate = Math.round((config.bitrate * HW_DECLARED_FPS) / fps);
            },
        });
        output.addVideoTrack(source, { frameRate: fps });

        if (audio && audio.planarData && audio.totalFrames > 0) {
            audioSource = new AudioSampleSource({
                codec: isWebmAlpha ? 'opus' : (audio.codec || 'aac'),
                quality: new Quality({ bitrate: audio.bitrate || 256000 }),
            });
            output.addAudioTrack(audioSource);
        }

        await output.start();
    }

    const report = { started: 0, lastThumb: 0, lastProgress: 0 };
    const xfade = new Map();
    const optFlow = new Map();
    const release = () => {
        for (const s of sources.values()) {
            if (typeof VideoFrame !== 'undefined' && s instanceof VideoFrame) s.close();
            else if (typeof ImageBitmap !== 'undefined' && s instanceof ImageBitmap) s.close();
        }
        sources.clear();
        for (const input of inputs) input.dispose?.();
    };
    try {
        for (let i = -warm; i < total; i++) {
            if (aborted) throw new DOMException('Export arrêté', 'AbortError');
            const t = i < 0 ? loop + i / fps : i / fps;
            const t0 = performance.now();
            const take = (key, value) => {
                if (!value) return;
                const old = sources.get(key);
                sources.set(key, value);
                if (old && old !== value && typeof VideoFrame !== 'undefined' && old instanceof VideoFrame) old.close();
            };
            for (const v of videos) {
                take(v.layer.id, (await v.frames.next()).value);
                if (v.tails) {
                    take(`${v.layer.id}#b`, (await v.tails.next()).value);
                    const c = v.clip(i);
                    xfade.set(v.layer.id, c.xfade || 0);
                    optFlow.set(v.layer.id, c.optFlow || 0);
                } else {
                    xfade.set(v.layer.id, 0);
                    optFlow.set(v.layer.id, 0);
                }
            }
            const t1 = performance.now();
            const audioBands = bandsTimeline ? sampleAudioBandsAt(bandsTimeline, t) : null;
            let visualizerData = null;
            if (visAudioSourcesNeeded.size > 0) {
                const byTrack = {};
                let masterBytes = null;
                for (const srcKey of visAudioSourcesNeeded) {
                    if (srcKey === 'master' || srcKey === 'live') {
                        if (!masterBytes && masterVisLeft) {
                            masterBytes = computeVisualizerTextureBytes({
                                left: masterVisLeft,
                                right: masterVisRight,
                                sampleRate: masterVisSr,
                                t,
                            });
                        }
                    } else if (visAudio?.byTrack?.[srcKey]) {
                        const tr = visAudio.byTrack[srcKey];
                        byTrack[srcKey] = computeVisualizerTextureBytes({
                            left: tr.left,
                            right: tr.right,
                            sampleRate: masterVisSr,
                            t,
                        });
                    }
                }
                if (!masterBytes && masterVisLeft) {
                    masterBytes = computeVisualizerTextureBytes({
                        left: masterVisLeft,
                        right: masterVisRight,
                        sampleRate: masterVisSr,
                        t,
                    });
                }
                visualizerData = { master: masterBytes, byTrack };
            }
            engine.render(project, t, sources, { xfade, optFlow, visualizerData, dt: 1 / fps, audioBands, transparentBg: keepAlpha });
            const t2 = performance.now();
            if (i < 0) {
                if (i % 30 === 0) self.postMessage({ type: 'progress', done: 0, total, warming: true });
                continue;
            }
            if (i === 0) report.started = performance.now();
            if (keepAlpha) handoffCtx.clearRect(0, 0, width, height);
            handoffCtx.drawImage(canvas, 0, 0);

            if (isGif) {
                const imgData = handoffCtx.getImageData(0, 0, width, height);
                gifEncoder.addFrame(imgData.data, { delayMs: 1000 / fps });
            } else if (isWebp) {
                const frameBlob = await handoff.convertToBlob({ type: 'image/webp', quality: 0.92 });
                webpFrames.push({ bytes: new Uint8Array(await frameBlob.arrayBuffer()), durationMs: Math.round(1000 / fps) });
            } else {
                await source.add(i / fps, 1 / fps);
            }

            // Feed the exact stereo 48 kHz audio slice for frame i in lockstep with VideoEncoder
            if (audioSource && audio) {
                const sr = audio.sampleRate || 48000;
                const afTotal = audio.totalFrames;
                const s0 = Math.min(afTotal, Math.round((i / fps) * sr));
                const s1 = i === total - 1
                    ? afTotal
                    : Math.min(afTotal, Math.round(((i + 1) / fps) * sr));
                const nFrames = s1 - s0;
                if (nFrames > 0) {
                    const chunk = new Float32Array(nFrames * 2);
                    chunk.set(audio.planarData.subarray(s0, s1), 0);
                    chunk.set(audio.planarData.subarray(afTotal + s0, afTotal + s1), nFrames);
                    const sample = new AudioSample({
                        format: 'f32-planar',
                        sampleRate: sr,
                        numberOfFrames: nFrames,
                        numberOfChannels: 2,
                        timestamp: s0 / sr,
                        data: chunk,
                    });
                    await audioSource.add(sample);
                    sample.close();
                }
            }

            const t3 = performance.now();
            report.dec = (report.dec || 0) + (t1 - t0);
            report.ren = (report.ren || 0) + (t2 - t1);
            report.enc = (report.enc || 0) + (t3 - t2);
            report.n = (report.n || 0) + 1;

            const now = performance.now();
            if (now - report.lastProgress > 250 || i === total - 1) {
                report.lastProgress = now;
                const elapsed = (now - report.started) / 1000;
                const rate = (i + 1) / Math.max(elapsed, 1e-3);
                self.postMessage({
                    type: 'progress', done: i + 1, total, fps: rate, etaS: (total - i - 1) / Math.max(rate, 1e-3),
                    ms: { decode: report.dec / report.n, render: report.ren / report.n, encode: report.enc / report.n },
                });
            }
            if (now - report.lastThumb > 1500) {
                report.lastThumb = now;
                const w = 360;
                const bitmap = await createImageBitmap(handoff, { resizeWidth: w, resizeHeight: Math.round((w * height) / width), resizeQuality: 'low' });
                self.postMessage({ type: 'thumb', bitmap }, [bitmap]);
            }
        }
        if (isGif || isWebp) {
            const finalBytes = isGif
                ? gifEncoder.finish()
                : muxAnimatedWebP({ width, height, frames: webpFrames, loopCount: 0 });
            release();
            if (memory) {
                const buf = finalBytes.buffer.slice(finalBytes.byteOffset, finalBytes.byteOffset + finalBytes.byteLength);
                self.postMessage({ type: 'done', buffer: buf }, [buf]);
            } else {
                const writer = writable.getWriter();
                await writer.write(finalBytes);
                await writer.close();
                self.postMessage({ type: 'done' });
            }
        } else {
            await output.finalize();
            release();
            if (memory) {
                const buffer = target.buffer;
                self.postMessage({ type: 'done', buffer }, [buffer]);
            } else {
                self.postMessage({ type: 'done' });
            }
        }
    } catch (err) {
        try {
            await output?.cancel();
        } catch {
            // Already gone.
        }
        if (writable) {
            try {
                await writable.abort();
            } catch {
                // Locked or closed by the cancel.
            }
        }
        release();
        if (err?.name === 'AbortError') self.postMessage({ type: 'error', aborted: true, message: 'Export arrêté (le fichier est incomplet).' });
        else throw err;
    }
}
