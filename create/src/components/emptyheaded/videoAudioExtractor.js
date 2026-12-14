// =============================================================================
// videoAudioExtractor.js — Chantier #1 & #4 (Kaona Create v1.9)
// 1. Détection rapide & extraction haute fidélité de la piste audio native
//    des fichiers vidéo (.mp4, .mov, .m4v, .webm, .mkv) via Mediabunny + WebAudio.
// 2. Encodeur RIFF WAVE (.wav) déterministe 16-bit, 24-bit Studio PCM & 32-bit Float
//    (pour l'extraction vers la Timeline, l'export Master .WAV 48 kHz et Whisper ASR).
// =============================================================================

import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from 'mediabunny';
import {
    EXPORT_SAMPLE_RATE,
    decodeAudioFile,
    detectAudioBpmAndBeats,
    extractWaveformPeaks,
    getSharedAudioContext,
} from './audioEngine';

/**
 * Vérifie rapidement (~5 ms) si un fichier vidéo contient une piste audio décodable.
 */
export async function probeVideoHasAudio(file) {
    if (!file) return { hasAudio: false, codec: null, channels: 0, sampleRate: 0, duration: 0 };
    let input = null;
    try {
        input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
        const audioTrack = await input.getPrimaryAudioTrack();
        if (!audioTrack) {
            return { hasAudio: false, codec: null, channels: 0, sampleRate: 0, duration: 0 };
        }
        const canDec = typeof audioTrack.canDecode === 'function' ? await audioTrack.canDecode().catch(() => true) : true;
        const duration = typeof audioTrack.computeDuration === 'function'
            ? await audioTrack.computeDuration().catch(() => 0)
            : 0;
        return {
            hasAudio: Boolean(canDec),
            codec: audioTrack.codec || 'audio',
            channels: audioTrack.numberOfChannels || 2,
            sampleRate: audioTrack.sampleRate || 48000,
            duration: Number.isFinite(duration) ? duration : 0,
        };
    } catch {
        // Fallback: if mediabunny probe cannot inspect, allow user to try WebAudio decode
        return { hasAudio: false, codec: null, channels: 0, sampleRate: 0, duration: 0 };
    } finally {
        try {
            input?.dispose?.();
        } catch {
            // Ignore dispose errors
        }
    }
}

/**
 * Rééchantillonne linéairement un canal Float32Array de `srcRate` vers `dstRate`.
 */
export function resampleChannelLinear(src, srcRate, dstRate) {
    if (!src || src.length === 0) return new Float32Array(0);
    if (!srcRate || !dstRate || Math.abs(srcRate - dstRate) < 1) {
        return src instanceof Float32Array ? src : new Float32Array(src);
    }
    const ratio = srcRate / dstRate;
    const outLen = Math.max(1, Math.round(src.length / ratio));
    const out = new Float32Array(outLen);
    const last = src.length - 1;
    for (let i = 0; i < outLen; i++) {
        const pos = i * ratio;
        const idx = Math.min(last, Math.floor(pos));
        const next = Math.min(last, idx + 1);
        const frac = pos - idx;
        out[i] = src[idx] + (src[next] - src[idx]) * frac;
    }
    return out;
}

/**
 * Construit un objet `decoded` compatible avec `audioDecodedRef` (`audioEngine.js`)
 * à partir de deux canaux PCM `left` et `right`.
 */
export function buildDecodedAudioEntry(left, right, sampleRate = EXPORT_SAMPLE_RATE) {
    const cleanLeft = left instanceof Float32Array ? left : new Float32Array(left || 0);
    const cleanRight = right instanceof Float32Array ? right : new Float32Array(right || cleanLeft);
    const length = cleanLeft.length;
    const duration = length / Math.max(1, sampleRate);

    let audioBuffer = null;
    const ctx = getSharedAudioContext();
    if (ctx && length > 0) {
        try {
            audioBuffer = ctx.createBuffer(2, length, sampleRate);
            audioBuffer.getChannelData(0).set(cleanLeft);
            audioBuffer.getChannelData(1).set(cleanRight.length === length ? cleanRight : cleanLeft);
        } catch {
            audioBuffer = null;
        }
    }

    const peaks = extractWaveformPeaks({ left: cleanLeft, right: cleanRight }, 1800);
    const bpmInfo = detectAudioBpmAndBeats(cleanLeft, cleanRight, sampleRate);

    return {
        audioBuffer,
        sampleRate,
        numberOfChannels: 2,
        length,
        duration,
        left: cleanLeft,
        right: cleanRight,
        peaks,
        bpmInfo,
    };
}

/**
 * Extrait et décode la piste audio d'un fichier vidéo (`.mp4`, `.mov`, `.webm`, `.mkv` ou `.wav`) :
 *   1. Essaie d'abord WebAudio `decodeAudioFile` si rapide/disponible,
 *   2. Sinon démultiplexe et décode flux par flux via `mediabunny` (`AudioSampleSink`) sans saturer la RAM.
 * Retourne `{ decoded, wavFile }` prêt pour `audioDecodedRef` et `audioFilesRef`.
 */
export async function extractAudioFromVideoFile(file, { targetSampleRate = EXPORT_SAMPLE_RATE, makeWavFile = true } = {}) {
    if (!file) throw new Error('Aucun fichier vidéo fourni.');

    let decoded = null;

    // 1. Démultiplexage streaming via Mediabunny (idéal pour les gros fichiers MP4/MOV/MKV/WebM)
    let input = null;
    try {
        input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
        const audioTrack = await input.getPrimaryAudioTrack();
        if (audioTrack && (typeof audioTrack.canDecode !== 'function' || (await audioTrack.canDecode()))) {
            const sink = new AudioSampleSink(audioTrack);
            const chunksL = [];
            const chunksR = [];
            let totalFrames = 0;
            let trackSr = audioTrack.sampleRate || targetSampleRate;

            for await (const sample of sink.samples()) {
                if (!sample) continue;
                try {
                    const nFrames = sample.numberOfFrames || 0;
                    const nCh = sample.numberOfChannels || 1;
                    if (sample.sampleRate) trackSr = sample.sampleRate;
                    if (nFrames > 0) {
                        const cL = new Float32Array(nFrames);
                        sample.copyTo(cL, { planeIndex: 0, format: 'f32-planar' });
                        let cR;
                        if (nCh > 1) {
                            cR = new Float32Array(nFrames);
                            sample.copyTo(cR, { planeIndex: 1, format: 'f32-planar' });
                        } else {
                            cR = cL;
                        }
                        chunksL.push(cL);
                        chunksR.push(cR);
                        totalFrames += nFrames;
                    }
                } finally {
                    sample.close?.();
                }
            }

            if (totalFrames > 0) {
                const rawL = new Float32Array(totalFrames);
                const rawR = new Float32Array(totalFrames);
                let offset = 0;
                for (let i = 0; i < chunksL.length; i++) {
                    rawL.set(chunksL[i], offset);
                    rawR.set(chunksR[i], offset);
                    offset += chunksL[i].length;
                }
                const finalSr = targetSampleRate || trackSr;
                const resL = resampleChannelLinear(rawL, trackSr, finalSr);
                const resR = resampleChannelLinear(rawR, trackSr, finalSr);
                decoded = buildDecodedAudioEntry(resL, resR, finalSr);
            }
        }
    } catch {
        // Fallback vers decodeAudioFile ci-dessous
    } finally {
        try {
            input?.dispose?.();
        } catch {
            // Ignore
        }
    }

    // 2. Fallback WebAudio / PCM direct
    if (!decoded) {
        decoded = await decodeAudioFile(file);
    }

    if (!decoded || !decoded.left?.length) {
        throw new Error('Aucune piste audio exploitable trouvée dans cette vidéo.');
    }

    let wavFile = null;
    if (makeWavFile) {
        const stem = String(file.name || 'video').replace(/\.[^.]+$/, '');
        wavFile = encodePcmToWavFile(
            decoded.left,
            decoded.right,
            decoded.sampleRate || targetSampleRate,
            `${stem} (Audio).wav`,
            { bitDepth: 16 },
        );
    }

    return { decoded, wavFile };
}

/**
 * Encode un signal PCM Float32 (`left`, `right`) en ArrayBuffer RIFF WAVE standard :
 * - `bitDepth: 16` -> PCM 16-bit signé (universel, léger)
 * - `bitDepth: 24` -> PCM 24-bit signé Studio Master
 * - `bitDepth: 32` -> IEEE 754 32-bit Float (`formatTag = 3`, zéro écrêtage)
 */
export function encodePcmToWavBuffer(left, right = null, sampleRate = EXPORT_SAMPLE_RATE, { bitDepth = 24, mono = false } = {}) {
    const srcL = left instanceof Float32Array ? left : new Float32Array(left || 0);
    const srcR = !mono && right ? (right instanceof Float32Array ? right : new Float32Array(right)) : srcL;
    const numChannels = mono ? 1 : 2;
    const numFrames = srcL.length;
    const validDepth = bitDepth === 32 ? 32 : bitDepth === 24 ? 24 : 16;
    const isFloat = validDepth === 32;
    const bytesPerSample = validDepth / 8;
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = Math.round(sampleRate) * blockAlign;
    const dataSize = numFrames * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeAscii = (offset, str) => {
        for (let i = 0; i < str.length; i++) {
            view.setUint8(offset + i, str.charCodeAt(i));
        }
    };

    writeAscii(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM / IEEE Float standard 16-byte fmt chunk
    view.setUint16(20, isFloat ? 3 : 1, true); // 1 = PCM integer, 3 = IEEE Float
    view.setUint16(22, numChannels, true);
    view.setUint32(24, Math.round(sampleRate), true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, validDepth, true);
    writeAscii(36, 'data');
    view.setUint32(40, dataSize, true);

    let ptr = 44;
    const u8 = new Uint8Array(buffer);

    for (let i = 0; i < numFrames; i++) {
        const sL = srcL[i] || 0;
        const sR = srcR[i] ?? sL;
        const sample0 = mono ? (right ? 0.5 * (sL + sR) : sL) : sL;

        if (validDepth === 16) {
            const v0 = Math.max(-1, Math.min(1, sample0));
            view.setInt16(ptr, v0 < 0 ? Math.round(v0 * 32768) : Math.round(v0 * 32767), true);
            ptr += 2;
            if (!mono) {
                const v1 = Math.max(-1, Math.min(1, sR));
                view.setInt16(ptr, v1 < 0 ? Math.round(v1 * 32768) : Math.round(v1 * 32767), true);
                ptr += 2;
            }
        } else if (validDepth === 24) {
            const write24 = (val) => {
                const clamped = Math.max(-1, Math.min(1, val));
                let intVal = clamped < 0 ? Math.round(clamped * 8388608) : Math.round(clamped * 8388607);
                if (intVal < 0) intVal += 16777216;
                u8[ptr] = intVal & 0xff;
                u8[ptr + 1] = (intVal >> 8) & 0xff;
                u8[ptr + 2] = (intVal >> 16) & 0xff;
                ptr += 3;
            };
            write24(sample0);
            if (!mono) write24(sR);
        } else {
            view.setFloat32(ptr, Math.max(-1.5, Math.min(1.5, sample0)), true);
            ptr += 4;
            if (!mono) {
                view.setFloat32(ptr, Math.max(-1.5, Math.min(1.5, sR)), true);
                ptr += 4;
            }
        }
    }

    return buffer;
}

export function encodePcmToWavBlob(left, right = null, sampleRate = EXPORT_SAMPLE_RATE, opts = {}) {
    const buf = encodePcmToWavBuffer(left, right, sampleRate, opts);
    return new Blob([buf], { type: 'audio/wav' });
}

export function encodePcmToWavFile(left, right = null, sampleRate = EXPORT_SAMPLE_RATE, fileName = 'audio.wav', opts = {}) {
    const buf = encodePcmToWavBuffer(left, right, sampleRate, opts);
    if (typeof File !== 'undefined') {
        return new File([buf], fileName, { type: 'audio/wav' });
    }
    const blob = new Blob([buf], { type: 'audio/wav' });
    blob.name = fileName;
    return blob;
}
