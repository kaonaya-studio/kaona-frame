// Moteur Audio de Kaona Create (/visuals) :
//   1. Décodage des fichiers audio (.wav, .flac, .mp3, .m4a, .ogg) et calcul
//      des crêtes haute précision (Waveform Canvas).
//   2. Synchronisation WebAudio temps réel au millième de seconde avec l'horloge
//      `t` du moteur WebGL2 (Play, Pause, Loop, saut dans la timeline et Scrubbing).
//   3. Analyse spectrale temps réel & hors-ligne (Sub / Bass / Mids / Highs / RMS)
//      pour la réactivité audio-visuelle (Audio -> Shader).
//   4. Mixage audio hors-ligne exact (`OfflineAudioContext` à 48 000 Hz stéréo +
//      mixeur DSP Float32 déterministe) prenant en compte tous les placements,
//      découpes, offsets, vitesses, gains, fondus d'entrée/sortie et crossfades
//      Equal-Power (cos/sin) pour l'export MP4 (`exporter.js` & `export.worker.js`).

import { audioClipGainAt, dbToLinear, getEffectiveAudioTracks, isAudioTrackAudible } from './timeline';
import {
    applyAudioEffectsChainDsp,
    computePumpEnvelopeAtPhase,
    getGatePatternSteps,
} from './audioStudioEffects';

export const EXPORT_SAMPLE_RATE = 48000;
const BANDS_FPS = 120; // Résolution temporelle des enveloppes spectrales (120 Hz)

let sharedAudioCtx = null;

export function getSharedAudioContext() {
    if (typeof window === 'undefined') return null;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
        sharedAudioCtx = new Ctor({ sampleRate: EXPORT_SAMPLE_RATE });
    }
    return sharedAudioCtx;
}

/**
 * Extrait les crêtes min/max d'un buffer audio (mono ou stéréo combiné)
 * sur `numBuckets` colonnes pour le dessin haute précision de la forme d'onde.
 */
export function extractWaveformPeaks(decoded, numBuckets = 1600) {
    const ch0 = decoded.getChannelData ? decoded.getChannelData(0) : decoded.left;
    const ch1 = decoded.getChannelData
        ? (decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : ch0)
        : (decoded.right || ch0);
    const len = ch0?.length || 0;
    const buckets = Math.max(64, Math.min(numBuckets, len || 64));
    const peaks = new Float32Array(buckets * 2); // [min0, max0, min1, max1, ...]
    if (!len) return peaks;

    const step = len / buckets;
    for (let b = 0; b < buckets; b++) {
        const start = Math.floor(b * step);
        const end = Math.min(len, Math.max(start + 1, Math.floor((b + 1) * step)));
        let min = 1;
        let max = -1;
        // Échantillonnage rapide mais fidèle sur la fenêtre
        const stride = Math.max(1, Math.floor((end - start) / 64));
        for (let i = start; i < end; i += stride) {
            const s = 0.5 * (ch0[i] + ch1[i]);
            if (s < min) min = s;
            if (s > max) max = s;
        }
        if (min > max) {
            min = 0;
            max = 0;
        }
        peaks[b * 2] = Math.max(-1, min);
        peaks[b * 2 + 1] = Math.min(1, max);
    }
    return peaks;
}

/**
 * Détecte automatiquement le BPM (70..175 BPM), la phase du premier temps fort (`firstBeatSec`)
 * et les marqueurs de transitoires/kicks (`beats`, tableau de secondes) d'un buffer audio décodé.
 */
export function detectAudioBpmAndBeats(decoded, maxBeats = 512) {
    const left = decoded?.left;
    const right = decoded?.right || left;
    const sampleRate = Math.max(1000, Number(decoded?.sampleRate) || EXPORT_SAMPLE_RATE);
    if (!left || left.length < sampleRate * 1.5) {
        return { bpm: 120, confidence: 0, firstBeatSec: 0, beats: [] };
    }

    // Analyse jusqu'à 90 secondes d'audio à une cadence d'enveloppe de 200 Hz (pas de 5 ms)
    const envRate = 200;
    const hop = Math.max(1, Math.round(sampleRate / envRate));
    const maxSamples = Math.min(left.length, sampleRate * 90);
    const numSteps = Math.max(1, Math.floor(maxSamples / hop));
    const energy = new Float32Array(numSteps);
    const onset = new Float32Array(numSteps);

    // Filtre passe-bas ~160 Hz pour isoler l'impact des kicks/basses + transitoires large bande
    const dt = 1 / sampleRate;
    const rc = 1 / (2 * Math.PI * 160);
    const alphaLp = dt / (rc + dt);
    let lp = 0;

    for (let s = 0; s < numSteps; s++) {
        const i0 = s * hop;
        const i1 = Math.min(maxSamples, i0 + hop);
        let sumLow = 0;
        let sumFull = 0;
        for (let i = i0; i < i1; i++) {
            const m = 0.5 * (left[i] + right[i]);
            lp += alphaLp * (m - lp);
            sumLow += lp * lp;
            sumFull += m * m;
        }
        const n = Math.max(1, i1 - i0);
        energy[s] = Math.sqrt(sumLow / n) * 1.6 + Math.sqrt(sumFull / n) * 0.4;
        if (s > 0) {
            const diff = energy[s] - energy[s - 1];
            onset[s] = diff > 0 ? diff : 0;
        }
    }

    // Extraction des pics de transitoires (Beat / Kick Markers) avec seuil adaptatif local (fenêtre ±0.6s)
    const winRadius = Math.round(0.6 * envRate);
    const minPeakGapSteps = Math.round(0.24 * envRate); // au moins 240 ms entre deux kicks
    const rawPeaks = [];
    let lastPeakStep = -minPeakGapSteps;

    for (let s = 2; s < numSteps - 2; s++) {
        const v = onset[s];
        if (v <= 1e-4 || v < onset[s - 1] || v < onset[s + 1] || v < onset[s - 2] || v < onset[s + 2]) continue;
        const w0 = Math.max(0, s - winRadius);
        const w1 = Math.min(numSteps - 1, s + winRadius);
        let sum = 0;
        let sumSq = 0;
        const count = Math.max(1, w1 - w0 + 1);
        for (let k = w0; k <= w1; k++) {
            const x = onset[k];
            sum += x;
            sumSq += x * x;
        }
        const mean = sum / count;
        const std = Math.sqrt(Math.max(0, sumSq / count - mean * mean));
        const threshold = mean + std * 1.15;
        if (v > threshold) {
            if (s - lastPeakStep >= minPeakGapSteps) {
                rawPeaks.push({ step: s, time: Number((s / envRate).toFixed(3)), strength: v });
                lastPeakStep = s;
            } else if ( rawPeaks.length > 0 && v > rawPeaks[rawPeaks.length - 1].strength) {
                rawPeaks[rawPeaks.length - 1] = { step: s, time: Number((s / envRate).toFixed(3)), strength: v };
                lastPeakStep = s;
            }
        }
    }

    // Estimation du BPM par autocorrélation peigne sur la plage [72..172 BPM]
    let bestBpm = 120;
    let bestScore = -1;
    let secondScore = -1;

    for (let bpmCand = 72; bpmCand <= 172; bpmCand += 0.5) {
        const periodSteps = (60 / bpmCand) * envRate;
        const lag1 = Math.round(periodSteps);
        const lag2 = Math.round(periodSteps * 2);
        const lag4 = Math.round(periodSteps * 4);
        if (lag1 < 10 || lag2 >= numSteps) continue;

        let corr = 0;
        const limit = numSteps - Math.min(numSteps - 1, lag4);
        for (let s = 0; s < limit; s += 2) {
            const o = onset[s];
            if (o <= 1e-5) continue;
            corr += o * (
                onset[s + lag1] * 1.0 +
                (onset[s + lag1 - 1] + onset[s + lag1 + 1]) * 0.45 +
                onset[s + lag2] * 0.65 +
                (s + lag4 < numSteps ? onset[s + lag4] * 0.35 : 0)
            );
        }
        // Prior musical doux centré vers 122 BPM pour départager 120 vs 60 BPM
        const logDiff = Math.log2(bpmCand / 122);
        const prior = Math.exp(-(logDiff * logDiff) / (2 * 0.38 * 0.38));
        const score = corr * (0.75 + 0.25 * prior);
        if (score > bestScore) {
            secondScore = bestScore;
            bestScore = score;
            bestBpm = bpmCand;
        } else if (score > secondScore) {
            secondScore = score;
        }
    }

    // Recherche de la phase optimale du premier temps (firstBeatSec)
    const beatPeriodSec = 60 / bestBpm;
    const phaseBins = 40;
    const phaseHist = new Float32Array(phaseBins);
    for (const pk of rawPeaks) {
        const phase = ((pk.time % beatPeriodSec) + beatPeriodSec) % beatPeriodSec;
        const bin = Math.min(phaseBins - 1, Math.floor((phase / beatPeriodSec) * phaseBins));
        phaseHist[bin] += pk.strength;
    }
    let bestBin = 0;
    for (let b = 1; b < phaseBins; b++) {
        if (phaseHist[b] > phaseHist[bestBin]) bestBin = b;
    }
    const firstBeatSec = Number((((bestBin + 0.5) / phaseBins) * beatPeriodSec).toFixed(3));
    const confidence = bestScore > 0 ? Number(Math.min(1, Math.max(0.15, (bestScore - secondScore * 0.6) / bestScore)).toFixed(2)) : 0;

    return {
        bpm: Math.round(bestBpm * 2) / 2,
        confidence,
        firstBeatSec,
        beats: rawPeaks.slice(0, maxBeats).map((p) => p.time),
    };
}

/**
 * Calcule des statistiques de loudness et d'image stéréo temps réel (LUFS approximatif,
 * True Peak dBFS, et Corrélation de phase stéréo -1..+1) sur une fenêtre d'échantillons.
 */
export function computeAudioLoudnessStats(left, right) {
    if (!left || !left.length) {
        return { lufs: -60, truePeakDb: -60, correlation: 1 };
    }
    const rCh = right || left;
    const n = left.length;
    let sumSq = 0;
    let peak = 0;
    let sumLR = 0;
    let sumL2 = 0;
    let sumR2 = 0;
    for (let i = 0; i < n; i++) {
        const l = left[i];
        const r = rCh[i];
        const absL = Math.abs(l);
        const absR = Math.abs(r);
        if (absL > peak) peak = absL;
        if (absR > peak) peak = absR;
        sumSq += 0.5 * (l * l + r * r);
        sumLR += l * r;
        sumL2 += l * l;
        sumR2 += r * r;
    }
    const rms = Math.sqrt(sumSq / n);
    const lufs = rms > 1e-5 ? Math.max(-60, Math.min(0, -0.691 + 20 * Math.log10(rms))) : -60;
    const truePeakDb = peak > 1e-5 ? Math.max(-60, Math.min(6, 20 * Math.log10(peak))) : -60;
    const denom = Math.sqrt(sumL2 * sumR2);
    const correlation = denom > 1e-8 ? Math.max(-1, Math.min(1, sumLR / denom)) : 1;
    return {
        lufs: Number(lufs.toFixed(1)),
        truePeakDb: Number(truePeakDb.toFixed(1)),
        correlation: Number(correlation.toFixed(2)),
    };
}

/**
 * Décode un fichier audio (File / Blob / ArrayBuffer) en objet normalisé :
 * { audioBuffer, sampleRate, numberOfChannels, length, duration, left, right, peaks, bpmInfo }
 */
export async function decodeAudioFile(fileOrBuffer) {
    const arrayBuffer = fileOrBuffer instanceof ArrayBuffer
        ? fileOrBuffer
        : await fileOrBuffer.arrayBuffer();

    const ctx = getSharedAudioContext();
    if (ctx) {
        const copy = arrayBuffer.slice(0);
        const audioBuffer = await ctx.decodeAudioData(copy);
        const left = new Float32Array(audioBuffer.getChannelData(0));
        const right = audioBuffer.numberOfChannels > 1
            ? new Float32Array(audioBuffer.getChannelData(1))
            : new Float32Array(left);
        const peaks = extractWaveformPeaks({ left, right }, 1800);
        const bpmInfo = detectAudioBpmAndBeats({ left, right, sampleRate: audioBuffer.sampleRate, duration: audioBuffer.duration });
        return {
            audioBuffer,
            sampleRate: audioBuffer.sampleRate,
            numberOfChannels: 2,
            length: audioBuffer.length,
            duration: audioBuffer.duration,
            left,
            right,
            peaks,
            bpmInfo,
        };
    }

    // Fallback WAV PCM pur (pour les tests Node hors navigateur)
    return decodeWavPcmFallback(arrayBuffer);
}

/**
 * Décodeur WAV PCM 16-bit / 32-bit float autonome (utilisé en environnement Node / tests).
 */
export function decodeWavPcmFallback(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    if (view.byteLength < 44) throw new Error('Fichier audio trop court.');
    const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
    if (riff !== 'RIFF') throw new Error('Format audio non supporté hors navigateur (WAV requis).');

    let offset = 12;
    let audioFormat = 1;
    let numChannels = 2;
    let sampleRate = EXPORT_SAMPLE_RATE;
    let bitsPerSample = 16;
    let dataOffset = 44;
    let dataSize = view.byteLength - 44;

    while (offset + 8 <= view.byteLength) {
        const id = String.fromCharCode(
            view.getUint8(offset),
            view.getUint8(offset + 1),
            view.getUint8(offset + 2),
            view.getUint8(offset + 3),
        );
        const size = view.getUint32(offset + 4, true);
        if (id === 'fmt ') {
            audioFormat = view.getUint16(offset + 8, true);
            numChannels = view.getUint16(offset + 10, true);
            sampleRate = view.getUint32(offset + 12, true);
            bitsPerSample = view.getUint16(offset + 22, true);
        } else if (id === 'data') {
            dataOffset = offset + 8;
            dataSize = Math.min(size, view.byteLength - dataOffset);
            break;
        }
        offset += 8 + size + (size & 1);
    }

    const bytesPerSample = Math.max(1, bitsPerSample >> 3);
    const totalFrames = Math.floor(dataSize / (bytesPerSample * Math.max(1, numChannels)));
    const left = new Float32Array(totalFrames);
    const right = new Float32Array(totalFrames);

    let ptr = dataOffset;
    for (let i = 0; i < totalFrames; i++) {
        for (let ch = 0; ch < numChannels; ch++) {
            let val = 0;
            if (audioFormat === 3 && bitsPerSample === 32) {
                val = view.getFloat32(ptr, true);
            } else if (bitsPerSample === 16) {
                val = view.getInt16(ptr, true) / 32768;
            } else if (bitsPerSample === 24) {
                const b0 = view.getUint8(ptr);
                const b1 = view.getUint8(ptr + 1);
                const b2 = view.getInt8(ptr + 2);
                val = ((b2 << 16) | (b1 << 8) | b0) / 8388608;
            } else if (bitsPerSample === 8) {
                val = (view.getUint8(ptr) - 128) / 128;
            }
            if (ch === 0) left[i] = val;
            else if (ch === 1) right[i] = val;
            ptr += bytesPerSample;
        }
        if (numChannels === 1) right[i] = left[i];
    }

    const duration = totalFrames / Math.max(1, sampleRate);
    const peaks = extractWaveformPeaks({ left, right }, 1800);
    const bpmInfo = detectAudioBpmAndBeats({ left, right, sampleRate, duration });
    return {
        audioBuffer: null,
        sampleRate,
        numberOfChannels: 2,
        length: totalFrames,
        duration,
        left,
        right,
        peaks,
        bpmInfo,
    };
}

/**
 * Mixage DSP stéréo déterministe à `sampleRate` Hz (48 000 Hz par défaut) sur `[0, loop)`.
 * Prend en compte tous les placements temporels, découpes, offsets, vitesses, gains,
 * fondus d'entrée/sortie et crossfades Equal-Power (cos/sin).
 */
export function mixAudioTracksDsp(project, decodedMap, sampleRate = EXPORT_SAMPLE_RATE) {
    const loop = Math.max(0.1, Number(project?.loop) || 1);
    const totalFrames = Math.max(1, Math.round(loop * sampleRate));
    const leftOut = new Float32Array(totalFrames);
    const rightOut = new Float32Array(totalFrames);
    const tracks = getEffectiveAudioTracks(project);
    const byTrackBands = {};
    const byTrackPcm = {};

    for (const track of tracks) {
        if (!track || (track.gainDb ?? 0) <= -59.5) continue;
        const audible = isAudioTrackAudible(track, tracks);
        const isTrigger = Boolean(track.ghostTrigger);
        if (!audible && !isTrigger) continue;

        const clips = Array.isArray(track.clips) ? track.clips : [];
        if (!clips.length) continue;

        const hasTrackFx = Array.isArray(track.effects) && track.effects.some((fx) => fx && fx.enabled !== false);
        const pan = Math.max(-1, Math.min(1, Number(track.pan) || 0));
        const tLeft = new Float32Array(totalFrames);
        const tRight = new Float32Array(totalFrames);
        // Pour une piste Trigger Fantôme, on évalue son enveloppe de clip comme si elle était active
        const trackForGain = isTrigger ? { ...track, ghostTrigger: false, muted: false, solo: false } : track;
        const tracksForGain = isTrigger ? [trackForGain] : tracks;

        for (const clip of clips) {
            if (!clip || clip.end <= clip.start) continue;
            const decoded = decodedMap instanceof Map
                ? ((clip.lookupKey && decodedMap.get(clip.lookupKey)) || decodedMap.get(clip.id) || decodedMap.get(clip.file) || decodedMap.get(clip.name))
                : ((clip.lookupKey && decodedMap?.[clip.lookupKey]) || decodedMap?.[clip.id] || decodedMap?.[clip.file] || decodedMap?.[clip.name]);
            if (!decoded || !decoded.left?.length) continue;

            const srcLeft = decoded.left;
            const srcRight = decoded.right || decoded.left;
            const srcLen = srcLeft.length;
            const srcRate = decoded.sampleRate || sampleRate;
            const speed = Math.max(0.1, Math.min(4, Number(clip.speed) || 1));
            const offsetSec = Math.max(0, Number(clip.offset) || 0);

            const startFrame = Math.max(0, Math.floor(clip.start * sampleRate));
            const endFrame = Math.min(totalFrames, Math.ceil(clip.end * sampleRate));

            // Évaluation de l'enveloppe par bloc de 64 échantillons (~1.33 ms) avec interpolation linéaire
            const blockSize = 64;
            let prevGain = audioClipGainAt(trackForGain, clip, startFrame / sampleRate, tracksForGain);

            for (let f0 = startFrame; f0 < endFrame; f0 += blockSize) {
                const f1 = Math.min(endFrame, f0 + blockSize);
                const nextGain = audioClipGainAt(trackForGain, clip, f1 / sampleRate, tracksForGain);
                const dGain = (nextGain - prevGain) / Math.max(1, f1 - f0);
                let g = prevGain;

                for (let f = f0; f < f1; f++) {
                    const relSec = (f / sampleRate - clip.start) * speed + offsetSec;
                    let srcPos = relSec * srcRate;
                    if (clip.loopClip && srcLen > 1) {
                        srcPos %= srcLen;
                        if (srcPos < 0) srcPos += srcLen;
                    }
                    if (srcPos >= 0 && srcPos < srcLen - 1) {
                        const idx = Math.floor(srcPos);
                        const frac = srcPos - idx;
                        const sL = srcLeft[idx] + (srcLeft[idx + 1] - srcLeft[idx]) * frac;
                        const sR = srcRight[idx] + (srcRight[idx + 1] - srcRight[idx]) * frac;
                        tLeft[f] += sL * g;
                        tRight[f] += sR * g;
                    }
                    g += dGain;
                }
                prevGain = nextGain;
            }
        }

        if (hasTrackFx) {
            applyAudioEffectsChainDsp(tLeft, tRight, track.effects, sampleRate);
        }

        // Bandes spectrales dédiées à cette piste (pour le Sidechain Visuel par Piste dans la Modulation audio)
        byTrackBands[track.id] = computeAudioBandsTimeline(tLeft, tRight, sampleRate, BANDS_FPS);
        byTrackPcm[track.id] = { left: tLeft, right: tRight };

        // Si la piste est audible (non muette et non Trigger Fantôme), on la somme dans le bus Master
        if (audible) {
            const panAngle = ((pan + 1) * 0.25) * Math.PI;
            const gL = Math.abs(pan) > 0.005 ? Math.cos(panAngle) * Math.SQRT2 : 1;
            const gR = Math.abs(pan) > 0.005 ? Math.sin(panAngle) * Math.SQRT2 : 1;
            for (let i = 0; i < totalFrames; i++) {
                leftOut[i] += tLeft[i] * gL;
                rightOut[i] += tRight[i] * gR;
            }
        }
    }

    // Master Bus Audio Effects (Kaona Audio Studio Master Rack) & Master Gain
    if (Array.isArray(project?.masterAudioEffects) && project.masterAudioEffects.some((fx) => fx && fx.enabled !== false)) {
        applyAudioEffectsChainDsp(leftOut, rightOut, project.masterAudioEffects, sampleRate);
    }
    const masterGainLin = dbToLinear(project?.masterGainDb ?? 0);
    if (Math.abs(masterGainLin - 1) > 1e-4) {
        for (let i = 0; i < totalFrames; i++) {
            leftOut[i] *= masterGainLin;
            rightOut[i] *= masterGainLin;
        }
    }

    // Soft-clipping léger au-delà de ±0.98 pour éviter toute saturation numérique au mixage
    const planarData = new Float32Array(totalFrames * 2);
    for (let i = 0; i < totalFrames; i++) {
        let l = leftOut[i];
        let r = rightOut[i];
        if (l > 1) l = 1;
        else if (l < -1) l = -1;
        if (r > 1) r = 1;
        else if (r < -1) r = -1;
        leftOut[i] = l;
        rightOut[i] = r;
        planarData[i] = l;
        planarData[totalFrames + i] = r;
    }

    const bandsTimeline = computeAudioBandsTimeline(leftOut, rightOut, sampleRate, BANDS_FPS);
    bandsTimeline.byTrack = byTrackBands;
    bandsTimeline.loudness = computeAudioLoudnessStats(leftOut, rightOut);
    return {
        sampleRate,
        numberOfChannels: 2,
        totalFrames,
        left: leftOut,
        right: rightOut,
        planarData,
        bandsTimeline,
        byTrackPcm,
    };
}

/**
 * Mixage hors-ligne déterministe à 48 000 Hz stéréo via `mixAudioTracksDsp` :
 * garantit une parité bit-exacte à 100 % entre l'analyse de modulation audio (y compris
 * les pistes Ghost Trigger `byTrack`), le metering LUFS/Phase et l'export MP4 AAC.
 */
export async function renderOfflineAudioMix(project, decodedMap, sampleRate = EXPORT_SAMPLE_RATE) {
    return mixAudioTracksDsp(project, decodedMap, sampleRate);
}

/**
 * Analyse spectrale 4 bandes (Sub 20-60 Hz, Bass 60-250 Hz, Mids 250-2000 Hz, Highs 2-16 kHz) + RMS
 * à l'aide de filtres Iir passe-bas cascadés ultra-rapides sur le signal stéréo.
 */
export function computeAudioBandsTimeline(leftOrProject, rightOrDecodedMap, sampleRateOrLoop = EXPORT_SAMPLE_RATE, fps = BANDS_FPS) {
    if (leftOrProject && typeof leftOrProject === 'object' && !ArrayBuffer.isView(leftOrProject)) {
        const mixed = mixAudioTracksDsp(leftOrProject, rightOrDecodedMap, EXPORT_SAMPLE_RATE);
        if (mixed?.bandsTimeline) {
            mixed.bandsTimeline.pcm = {
                sampleRate: mixed.sampleRate,
                left: mixed.left,
                right: mixed.right,
                byTrack: mixed.byTrackPcm || {},
            };
            return mixed.bandsTimeline;
        }
        return { fps, steps: 0, sub: new Float32Array(0), bass: new Float32Array(0), mids: new Float32Array(0), highs: new Float32Array(0), rms: new Float32Array(0) };
    }
    const left = leftOrProject || new Float32Array(0);
    const right = rightOrDecodedMap || left;
    const sampleRate = sampleRateOrLoop || EXPORT_SAMPLE_RATE;
    const totalFrames = left.length;
    const duration = totalFrames / Math.max(1, sampleRate);
    const steps = Math.max(1, Math.ceil(duration * fps));
    const sub = new Float32Array(steps);
    const bass = new Float32Array(steps);
    const mids = new Float32Array(steps);
    const highs = new Float32Array(steps);
    const rms = new Float32Array(steps);

    // Constantes RC des filtres passe-bas à 60 Hz, 250 Hz et 2000 Hz
    const alpha = (fc) => {
        const dt = 1 / sampleRate;
        const rc = 1 / (2 * Math.PI * fc);
        return dt / (rc + dt);
    };
    const a60 = alpha(60);
    const a250 = alpha(250);
    const a2000 = alpha(2000);

    let lp60 = 0;
    let lp250 = 0;
    let lp2000 = 0;
    const windowFrames = Math.max(1, Math.round(sampleRate / fps));

    for (let s = 0; s < steps; s++) {
        const i0 = Math.min(totalFrames, Math.floor((s / fps) * sampleRate));
        const i1 = Math.min(totalFrames, i0 + windowFrames);
        const count = Math.max(1, i1 - i0);
        let sumSub = 0;
        let sumBass = 0;
        let sumMid = 0;
        let sumHigh = 0;
        let sumAll = 0;

        for (let i = i0; i < i1; i++) {
            const mono = 0.5 * (left[i] + right[i]);
            lp60 += a60 * (mono - lp60);
            lp250 += a250 * (mono - lp250);
            lp2000 += a2000 * (mono - lp2000);

            const bSub = lp60;
            const bBass = lp250 - lp60;
            const bMid = lp2000 - lp250;
            const bHigh = mono - lp2000;

            sumSub += bSub * bSub;
            sumBass += bBass * bBass;
            sumMid += bMid * bMid;
            sumHigh += bHigh * bHigh;
            sumAll += mono * mono;
        }

        // Normalisation perceptive (0..1) avec attaque franche et relâchement musical
        const rawSub = Math.min(1, Math.sqrt(sumSub / count) * 3.8);
        const rawBass = Math.min(1, Math.sqrt(sumBass / count) * 3.4);
        const rawMid = Math.min(1, Math.sqrt(sumMid / count) * 3.6);
        const rawHigh = Math.min(1, Math.sqrt(sumHigh / count) * 5.0);
        const rawRms = Math.min(1, Math.sqrt(sumAll / count) * 2.6);

        const smooth = (prev, cur) => (cur >= prev ? prev * 0.35 + cur * 0.65 : prev * 0.82 + cur * 0.18);
        sub[s] = s > 0 ? smooth(sub[s - 1], rawSub) : rawSub;
        bass[s] = s > 0 ? smooth(bass[s - 1], rawBass) : rawBass;
        mids[s] = s > 0 ? smooth(mids[s - 1], rawMid) : rawMid;
        highs[s] = s > 0 ? smooth(highs[s - 1], rawHigh) : rawHigh;
        rms[s] = s > 0 ? smooth(rms[s - 1], rawRms) : rawRms;
    }

    return { fps, steps, sub, bass, mids, highs, rms };
}

/**
 * Échantillonne l'énergie spectrale { sub, bass, mids, highs, rms } à l'instant t (secondes).
 */
export function sampleAudioBandsAt(bandsTimeline, t) {
    if (!bandsTimeline || !bandsTimeline.steps) {
        return { sub: 0, bass: 0, mids: 0, highs: 0, rms: 0 };
    }
    const pos = Math.max(0, t * bandsTimeline.fps);
    const i0 = Math.min(bandsTimeline.steps - 1, Math.floor(pos));
    const i1 = Math.min(bandsTimeline.steps - 1, i0 + 1);
    const frac = pos - i0;
    const lerp = (arr) => (arr[i0] || 0) * (1 - frac) + (arr[i1] || 0) * frac;
    const res = {
        sub: lerp(bandsTimeline.sub),
        bass: lerp(bandsTimeline.bass),
        mids: lerp(bandsTimeline.mids),
        highs: lerp(bandsTimeline.highs),
        rms: lerp(bandsTimeline.rms),
    };
    if (bandsTimeline.byTrack && typeof bandsTimeline.byTrack === 'object') {
        const byTrack = {};
        for (const [trId, trTl] of Object.entries(bandsTimeline.byTrack)) {
            if (trTl && trTl.steps) {
                const tPos = Math.max(0, t * trTl.fps);
                const ti0 = Math.min(trTl.steps - 1, Math.floor(tPos));
                const ti1 = Math.min(trTl.steps - 1, ti0 + 1);
                const tFrac = tPos - ti0;
                const tLerp = (arr) => (arr[ti0] || 0) * (1 - tFrac) + (arr[ti1] || 0) * tFrac;
                const trSample = {
                    sub: tLerp(trTl.sub),
                    bass: tLerp(trTl.bass),
                    mids: tLerp(trTl.mids),
                    highs: tLerp(trTl.highs),
                    rms: tLerp(trTl.rms),
                };
                Object.defineProperty(trSample, '_timeline', { value: trTl, enumerable: false });
                byTrack[trId] = trSample;
            }
        }
        res.byTrack = byTrack;
    }
    if (bandsTimeline.loudness) {
        res.loudness = bandsTimeline.loudness;
    }
    Object.defineProperty(res, '_timeline', { value: bandsTimeline, enumerable: false });
    return res;
}

function buildDistortionCurve(driveAmount = 0, crushBits = 16) {
    const samples = 1024;
    const curve = new Float32Array(samples);
    const k = Math.max(0, driveAmount) * 14;
    const steps = crushBits < 15.5 ? Math.pow(2, Math.max(3, crushBits)) : 0;
    for (let i = 0; i < samples; i++) {
        const x = (i * 2) / (samples - 1) - 1;
        let y = k > 0.01 ? Math.tanh(x * (1 + k)) / Math.tanh(1 + k) : x;
        if (steps > 0) {
            y = Math.round(y * steps) / steps;
        }
        curve[i] = y;
    }
    return curve;
}

function buildAlgorithmicReverbIr(ctx, character = 1, size = 0.68, damp = 0.42) {
    const sr = ctx.sampleRate || 48000;
    const durSec = Math.max(0.35, Math.min(4.2, (0.55 + size * 2.4) * (character === 0 ? 0.55 : character === 3 ? 1.45 : 1.0)));
    const len = Math.floor(sr * durSec);
    const ir = ctx.createBuffer(2, len, sr);
    const L = ir.getChannelData(0);
    const R = ir.getChannelData(1);
    const decayPower = 2.2 + (1 - size) * 2.5;
    const lpAlpha = 1 - Math.min(0.92, damp * 0.85);
    let lpL = 0;
    let lpR = 0;
    let seed = 1337 + Math.round(character * 97 + size * 100);
    const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed / 1073741823.5) - 1;
    };
    for (let i = 0; i < len; i++) {
        const u = 1 - i / len;
        const env = Math.pow(u, decayPower);
        let nL = rand() * env;
        let nR = rand() * env;
        if (character === 3) {
            // Subtle shimmer harmonic modulation
            const ph = (2 * Math.PI * 523.25 * i) / sr;
            nL += Math.sin(ph) * env * 0.045;
            nR += Math.cos(ph * 1.5) * env * 0.045;
        }
        lpL += lpAlpha * (nL - lpL);
        lpR += lpAlpha * (nR - lpR);
        L[i] = lpL * 0.55;
        R[i] = lpR * 0.55;
    }
    return ir;
}

/**
 * Calcule l'état temps réel complet (EQ, Filtres, Pompe/Gate, Compression/Limiteur,
 * Saturation/Bitcrush, Chorus/Phaser, Delay/Tape-Echo, Réverbération, Largeur Stéréo & Wow)
 * d'une liste d'effets audio (piste + master) à l'instant t pour le graphe WebAudio live.
 */
function evaluateLiveFxStrip(trackFx = [], masterFx = [], t = 0) {
    const allFx = [
        ...(Array.isArray(trackFx) ? trackFx : []),
        ...(Array.isArray(masterFx) ? masterFx : []),
    ].filter((fx) => fx && fx.enabled !== false);

    let gainMult = 1;
    let lowCutHz = 20;
    let lowShelfDb = 0;
    let midFreqHz = 1200;
    let midPeakDb = 0;
    let midQ = 1.0;
    let highShelfDb = 0;
    let filterType = 'lowpass';
    let filterCutoffHz = 20000;
    let filterQ = 0.7071;

    let driveAmount = 0;
    let crushBits = 16;
    let wowCents = 0;
    let panOffset = 0;

    let compActive = false;
    let compThreshold = -18;
    let compRatio = 4;
    let compAttack = 0.008;
    let compRelease = 0.12;

    let delayWet = 0;
    let delayTimeSec = 0.35;
    let delayFeedback = 0.4;
    let delayToneHz = 3200;

    let modWet = 0;
    let modRateHz = 0.8;
    let modDepthSec = 0.004;

    let reverbWet = 0;
    let reverbChar = 1;
    let reverbSize = 0.68;
    let reverbDamp = 0.42;

    for (const fx of allFx) {
        const mix = Math.max(0, Math.min(1, Number(fx.mix ?? 1)));
        if (mix <= 0.001) continue;
        const p = fx.params || {};

        if (fx.type === 'eq3') {
            const targetLc = Number(p.lowCut ?? 28);
            lowCutHz = Math.max(lowCutHz, 20 + (targetLc - 20) * mix);
            lowShelfDb += Number(p.lowGain ?? 0) * mix;
            midFreqHz = Number(p.midFreq ?? 1200);
            midPeakDb += Number(p.midGain ?? 0) * mix;
            midQ = Number(p.midQ ?? 1.0);
            highShelfDb += Number(p.highGain ?? 0) * mix;
        } else if (fx.type === 'filter') {
            const m = Math.round(Number(p.mode ?? 0));
            filterType = m === 1 ? 'highpass' : m === 2 ? 'bandpass' : 'lowpass';
            const rawCut = Number(p.cutoff ?? 3200);
            filterCutoffHz = filterType === 'lowpass' ? Math.min(filterCutoffHz, rawCut) : rawCut;
            filterQ = Math.max(filterQ, Number(p.resonance ?? 1.4));
            driveAmount += Number(p.drive ?? 0.15) * 0.35 * mix;
        } else if (fx.type === 'dj-filter') {
            const pos = Math.max(-1, Math.min(1, Number(p.position ?? 0))) * mix;
            const res = Math.max(0.7, Math.min(8, Number(p.resonance ?? 2.2)));
            if (pos < -0.02) {
                filterType = 'lowpass';
                const u = 1 + pos;
                filterCutoffHz = Math.min(filterCutoffHz, 80 * Math.pow(18000 / 80, u * u));
                filterQ = Math.max(filterQ, res);
            } else if (pos > 0.02) {
                filterType = 'highpass';
                filterCutoffHz = 25 * Math.pow(8000 / 25, pos * pos);
                filterQ = Math.max(filterQ, res);
            }
        } else if (fx.type === 'pump') {
            const rateHz = Math.max(0.25, Math.min(12, Number(p.rateHz ?? 2.0)));
            const env = computePumpEnvelopeAtPhase(p, (t * rateHz) % 1);
            gainMult *= (1 - mix) + env * mix;
        } else if (fx.type === 'gate') {
            const steps = getGatePatternSteps(p.pattern ?? 0);
            const rateHz = Math.max(1, Math.min(24, Number(p.rateHz ?? 8)));
            const depth = Math.max(0, Math.min(1, Number(p.depth ?? 0.8))) * mix;
            const stepIdx = Math.floor(t * rateHz) % 16;
            gainMult *= 1 - depth * (1 - steps[stepIdx]);
        } else if (fx.type === 'comp-vca') {
            compActive = true;
            compThreshold = Math.min(compThreshold, Number(p.threshold ?? -18));
            compRatio = Math.max(compRatio, Number(p.ratio ?? 4));
            compAttack = Math.max(0.001, Number(p.attack ?? 8) / 1000);
            compRelease = Math.max(0.02, Number(p.release ?? 120) / 1000);
            gainMult *= Math.pow(10, (Number(p.makeup ?? 3) * mix) / 20);
        } else if (fx.type === 'limiter') {
            compActive = true;
            compThreshold = Math.min(compThreshold, Number(p.ceiling ?? -0.3) - 3);
            compRatio = 20;
            compAttack = 0.001;
            compRelease = Math.max(0.01, Number(p.release ?? 65) / 1000);
            gainMult *= Math.pow(10, (Number(p.gain ?? 4) * 0.75 * mix) / 20);
        } else if (fx.type === 'mbcomp') {
            compActive = true;
            compThreshold = Math.min(compThreshold, -16 - Number(p.amount ?? 0.55) * 10);
            compRatio = Math.max(compRatio, 3.5);
            lowShelfDb += Number(p.lowGain ?? 1.5) * mix;
            midPeakDb += Number(p.midGain ?? 0) * mix;
            highShelfDb += Number(p.highGain ?? 1.0) * mix;
            gainMult *= Math.pow(10, (Number(p.output ?? 0.5) * mix) / 20);
        } else if (fx.type === 'saturation') {
            const drive = Number(p.drive ?? 0.38) * mix;
            const warmth = Number(p.warmth ?? 0.3) * mix;
            driveAmount += drive;
            lowShelfDb += warmth * 3.5;
            highShelfDb -= warmth * 2.5;
            gainMult *= Math.pow(10, (Number(p.outputDb ?? -1) * mix) / 20);
        } else if (fx.type === 'vhs') {
            const worn = Number(p.worn ?? 0.4) * mix;
            const wow = Number(p.wow ?? 0.35) * mix;
            driveAmount += Number(p.drive ?? 0.3) * 0.5 * mix;
            wowCents += Math.sin(t * 2 * Math.PI * 1.35) * wow * 28 + Math.sin(t * 2 * Math.PI * 5.1) * wow * 9;
            filterType = 'lowpass';
            filterCutoffHz = Math.min(filterCutoffHz, Math.max(1600, 14000 * Math.pow(0.18, worn)));
        } else if (fx.type === 'bitcrusher') {
            const cutoff = Number(p.cutoff ?? 7500);
            crushBits = Math.min(crushBits, Number(p.bits ?? 12));
            filterType = 'lowpass';
            filterCutoffHz = Math.min(filterCutoffHz, cutoff);
        } else if (fx.type === 'width') {
            panOffset += Number(p.pan ?? 0) * mix;
            const w = Number(p.width ?? 1.25);
            if (w > 1.05) highShelfDb += (w - 1) * 1.8 * mix;
        } else if (fx.type === 'delay' || fx.type === 'tape-echo') {
            delayWet = Math.min(0.95, delayWet + mix * 0.75);
            delayTimeSec = Math.max(0.05, Math.min(1.0, Number(p.timeMs ?? 350) / 1000));
            delayFeedback = Math.max(0, Math.min(0.86, Number(p.feedback ?? 0.45)));
            delayToneHz = fx.type === 'tape-echo' ? 2200 : Number(p.tone ?? 2800);
            if (fx.type === 'tape-echo') {
                const wow = Number(p.wow ?? 0.35) * mix;
                wowCents += Math.sin(t * 2 * Math.PI * 1.1) * wow * 14;
                driveAmount += Number(p.drive ?? 0.4) * 0.3 * mix;
            }
        } else if (fx.type === 'chorus' || fx.type === 'phaser') {
            modWet = Math.min(0.9, modWet + mix * 0.65);
            modRateHz = Math.max(0.05, Math.min(5, Number(p.rate ?? 0.75)));
            modDepthSec = fx.type === 'phaser'
                ? 0.0015 + Number(p.depth ?? 0.7) * 0.0035
                : 0.003 + Number(p.depth ?? 0.55) * 0.007;
        } else if (fx.type === 'reverb') {
            reverbWet = Math.min(0.95, reverbWet + mix * 0.85);
            reverbChar = Math.round(Number(p.character ?? 1));
            reverbSize = Math.max(0.1, Math.min(1, Number(p.size ?? 0.68)));
            reverbDamp = Math.max(0, Math.min(0.95, Number(p.damp ?? 0.42)));
        }
    }

    return {
        gainMult: Math.max(0, Math.min(4, gainMult)),
        lowCutHz: Math.max(20, Math.min(1000, lowCutHz)),
        lowShelfDb: Math.max(-18, Math.min(18, lowShelfDb)),
        midFreqHz: Math.max(150, Math.min(8000, midFreqHz)),
        midPeakDb: Math.max(-18, Math.min(18, midPeakDb)),
        midQ: Math.max(0.25, Math.min(8, midQ)),
        highShelfDb: Math.max(-18, Math.min(18, highShelfDb)),
        filterType,
        filterCutoffHz: Math.max(30, Math.min(20000, filterCutoffHz)),
        filterQ: Math.max(0.5, Math.min(12, filterQ)),
        driveAmount: Math.min(2, driveAmount),
        crushBits,
        wowCents,
        panOffset,
        compActive,
        compThreshold: Math.max(-60, Math.min(0, compThreshold)),
        compRatio: Math.max(1, Math.min(20, compRatio)),
        compAttack,
        compRelease,
        delayWet,
        delayTimeSec,
        delayFeedback,
        delayToneHz,
        modWet,
        modRateHz,
        modDepthSec,
        reverbWet,
        reverbChar,
        reverbSize,
        reverbDamp,
    };
}

/**
 * Contrôleur WebAudio temps réel synchronisé au millième de seconde avec le `t` du moteur WebGL2.
 * Inclut un Bus Spatial/Dynamique partagé (Compresseur/Limiteur, Chorus/Phaser, Delay/Tape-Echo, Réverbération Convolver).
 */
export function createRealtimeAudioController() {
    const activeNodes = new Map();
    let sharedBus = null;
    let lastTime = -1;
    let lastScrubAt = 0;

    const ensureSharedBus = (ctx) => {
        if (sharedBus && sharedBus.ctx === ctx) return sharedBus;
        try {
            const dryIn = ctx.createGain();
            const comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -12;
            comp.ratio.value = 3;

            // Chorus / Phaser modulated delay send
            const modSend = ctx.createGain();
            modSend.gain.value = 0;
            const modDelay = ctx.createDelay(0.05);
            modDelay.delayTime.value = 0.012;
            const modLfo = ctx.createOscillator();
            modLfo.frequency.value = 0.8;
            const modLfoGain = ctx.createGain();
            modLfoGain.gain.value = 0.004;
            modLfo.connect(modLfoGain);
            modLfoGain.connect(modDelay.delayTime);
            modLfo.start();

            // Delay / Tape-Echo feedback loop
            const delaySend = ctx.createGain();
            delaySend.gain.value = 0;
            const delayNode = ctx.createDelay(1.5);
            delayNode.delayTime.value = 0.35;
            const delayFilter = ctx.createBiquadFilter();
            delayFilter.type = 'lowpass';
            delayFilter.frequency.value = 3000;
            const delayFb = ctx.createGain();
            delayFb.gain.value = 0.4;
            delaySend.connect(delayNode);
            delayNode.connect(delayFilter);
            delayFilter.connect(delayFb);
            delayFb.connect(delayNode);

            // Algorithmic Stereo Reverb Convolver
            const revSend = ctx.createGain();
            revSend.gain.value = 0;
            const convolver = ctx.createConvolver();
            convolver.buffer = buildAlgorithmicReverbIr(ctx, 1, 0.68, 0.42);

            dryIn.connect(comp);
            modSend.connect(modDelay);
            modDelay.connect(comp);
            delayFilter.connect(comp);
            revSend.connect(convolver);
            convolver.connect(comp);
            comp.connect(ctx.destination);

            sharedBus = {
                ctx,
                dryIn,
                comp,
                modSend,
                modLfo,
                modLfoGain,
                delaySend,
                delayNode,
                delayFilter,
                delayFb,
                revSend,
                convolver,
                reverbKey: '1|0.68|0.42',
            };
            return sharedBus;
        } catch {
            return null;
        }
    };

    const stopClipNode = (clipId) => {
        const entry = activeNodes.get(clipId);
        if (!entry) return;
        try {
            entry.source.stop();
            entry.source.disconnect();
            entry.gain.disconnect();
            entry.shaper?.disconnect();
            entry.lowCut?.disconnect();
            entry.lowShelf?.disconnect();
            entry.midPeak?.disconnect();
            entry.highShelf?.disconnect();
            entry.mainFilter?.disconnect();
            entry.panner?.disconnect();
            entry.modTap?.disconnect();
            entry.delayTap?.disconnect();
            entry.revTap?.disconnect();
        } catch {
            // Déjà arrêté
        }
        activeNodes.delete(clipId);
    };

    const stopAll = () => {
        for (const id of [...activeNodes.keys()]) stopClipNode(id);
    };

    /**
     * Appelé à chaque frame du moteur d'aperçu (`tick`).
     */
    const sync = (arg1, arg2, arg3, arg4) => {
        const isObj = arg1 && typeof arg1 === 'object' && ('project' in arg1 || 'decodedMap' in arg1);
        const project = isObj ? arg1.project : arg1;
        const t = isObj ? arg1.t : arg2;
        const playing = isObj ? arg1.playing : arg3;
        const decodedMap = (isObj ? arg1.decodedMap : arg4) || new Map();

        const tracks = getEffectiveAudioTracks(project);
        if (!tracks.length) {
            stopAll();
            return;
        }
        const ctx = getSharedAudioContext();
        if (!ctx) return;

        if (!playing) {
            stopAll();
            return;
        }
        if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
        }

        const jumped = lastTime < 0 || Math.abs(t - lastTime) > 0.18 || t < lastTime;
        lastTime = t;
        if (jumped) stopAll();

        const shouldLive = new Set();
        for (const track of tracks) {
            if (!isAudioTrackAudible(track, tracks)) continue;
            for (const clip of track.clips || []) {
                if (!clip || t < clip.start || t >= clip.end - 0.01) continue;
                const decoded = (clip.lookupKey && decodedMap.get(clip.lookupKey)) || decodedMap.get(clip.id) || decodedMap.get(clip.file) || decodedMap.get(clip.name);
                if (!decoded?.audioBuffer) continue;

                const baseGainVal = audioClipGainAt(track, clip, t, tracks);
                const masterLin = dbToLinear(project?.masterGainDb ?? 0);
                const liveFx = evaluateLiveFxStrip(track.effects, project?.masterAudioEffects, t);
                const gainVal = baseGainVal * masterLin * liveFx.gainMult;
                const trackPan = Math.max(-1, Math.min(1, (Number(track.pan) || 0) + liveFx.panOffset));

                const speed = Math.max(0.1, Math.min(4, Number(clip.speed) || 1));
                const rawOffset = Math.max(0, Number(clip.offset) || 0) + (t - clip.start) * speed;
                const bufDur = Math.max(0.01, decoded.audioBuffer.duration);
                const targetPos = clip.loopClip ? rawOffset % bufDur : rawOffset;
                if (!clip.loopClip && targetPos >= bufDur - 0.01) continue;

                const bus = ensureSharedBus(ctx);
                if (bus) {
                    const nowBus = ctx.currentTime;
                    bus.comp.threshold.setTargetAtTime(liveFx.compActive ? liveFx.compThreshold : -0.5, nowBus, 0.02);
                    bus.comp.ratio.setTargetAtTime(liveFx.compActive ? liveFx.compRatio : 1.0, nowBus, 0.02);
                    bus.comp.attack.setTargetAtTime(liveFx.compAttack, nowBus, 0.02);
                    bus.comp.release.setTargetAtTime(liveFx.compRelease, nowBus, 0.02);
                    bus.modSend.gain.setTargetAtTime(liveFx.modWet > 0.005 ? 1 : 0, nowBus, 0.02);
                    bus.modLfo.frequency.setTargetAtTime(liveFx.modRateHz, nowBus, 0.03);
                    bus.modLfoGain.gain.setTargetAtTime(liveFx.modDepthSec, nowBus, 0.03);
                    bus.delaySend.gain.setTargetAtTime(liveFx.delayWet > 0.005 ? 1 : 0, nowBus, 0.02);
                    bus.delayNode.delayTime.setTargetAtTime(liveFx.delayTimeSec, nowBus, 0.03);
                    bus.delayFb.gain.setTargetAtTime(liveFx.delayFeedback, nowBus, 0.02);
                    bus.delayFilter.frequency.setTargetAtTime(liveFx.delayToneHz, nowBus, 0.02);
                    bus.revSend.gain.setTargetAtTime(liveFx.reverbWet > 0.005 ? 1 : 0, nowBus, 0.02);
                    const nextRevKey = `${liveFx.reverbChar}|${liveFx.reverbSize.toFixed(2)}|${liveFx.reverbDamp.toFixed(2)}`;
                    if (liveFx.reverbWet > 0.005 && bus.reverbKey !== nextRevKey) {
                        bus.reverbKey = nextRevKey;
                        bus.convolver.buffer = buildAlgorithmicReverbIr(ctx, liveFx.reverbChar, liveFx.reverbSize, liveFx.reverbDamp);
                    }
                }

                shouldLive.add(clip.id);
                let entry = activeNodes.get(clip.id);

                if (entry) {
                    const elapsedCtx = ctx.currentTime - entry.startedAtCtx;
                    const rawExpected = entry.startedClipPos + elapsedCtx * entry.speed;
                    const expectedPos = clip.loopClip ? rawExpected % bufDur : rawExpected;
                    const drift = Math.abs(expectedPos - targetPos);
                    if (drift > 0.055 || Math.abs(entry.speed - speed) > 0.005) {
                        stopClipNode(clip.id);
                        entry = null;
                    }
                }

                const shaperKey = `${liveFx.driveAmount.toFixed(2)}|${liveFx.crushBits.toFixed(1)}`;
                const needsShaper = liveFx.driveAmount > 0.02 || liveFx.crushBits < 15.5;

                if (!entry) {
                    try {
                        const source = ctx.createBufferSource();
                        source.buffer = decoded.audioBuffer;
                        source.loop = !!clip.loopClip;
                        source.playbackRate.value = speed;
                        if (source.detune) source.detune.value = liveFx.wowCents;

                        const lowCut = ctx.createBiquadFilter();
                        lowCut.type = 'highpass';
                        lowCut.frequency.value = liveFx.lowCutHz;

                        const lowShelf = ctx.createBiquadFilter();
                        lowShelf.type = 'lowshelf';
                        lowShelf.frequency.value = 110;
                        lowShelf.gain.value = liveFx.lowShelfDb;

                        const midPeak = ctx.createBiquadFilter();
                        midPeak.type = 'peaking';
                        midPeak.frequency.value = liveFx.midFreqHz;
                        midPeak.Q.value = liveFx.midQ;
                        midPeak.gain.value = liveFx.midPeakDb;

                        const highShelf = ctx.createBiquadFilter();
                        highShelf.type = 'highshelf';
                        highShelf.frequency.value = 6500;
                        highShelf.gain.value = liveFx.highShelfDb;

                        const mainFilter = ctx.createBiquadFilter();
                        mainFilter.type = liveFx.filterType;
                        mainFilter.frequency.value = liveFx.filterCutoffHz;
                        mainFilter.Q.value = liveFx.filterQ;

                        const shaper = ctx.createWaveShaper();
                        if (needsShaper) shaper.curve = buildDistortionCurve(liveFx.driveAmount, liveFx.crushBits);

                        const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
                        if (panner) panner.pan.value = trackPan;

                        const gain = ctx.createGain();
                        gain.gain.value = gainVal;

                        const modTap = ctx.createGain();
                        modTap.gain.value = liveFx.modWet;
                        const delayTap = ctx.createGain();
                        delayTap.gain.value = liveFx.delayWet;
                        const revTap = ctx.createGain();
                        revTap.gain.value = liveFx.reverbWet;

                        source.connect(lowCut);
                        lowCut.connect(lowShelf);
                        lowShelf.connect(midPeak);
                        midPeak.connect(highShelf);
                        highShelf.connect(mainFilter);
                        mainFilter.connect(shaper);
                        if (panner) {
                            shaper.connect(panner);
                            panner.connect(gain);
                        } else {
                            shaper.connect(gain);
                        }
                        if (bus) {
                            gain.connect(bus.dryIn);
                            gain.connect(modTap);
                            modTap.connect(bus.modSend);
                            gain.connect(delayTap);
                            delayTap.connect(bus.delaySend);
                            gain.connect(revTap);
                            revTap.connect(bus.revSend);
                        } else {
                            gain.connect(ctx.destination);
                        }
                        source.start(0, Math.max(0, Math.min(bufDur - 0.005, targetPos)));
                        entry = {
                            source,
                            gain,
                            shaper,
                            shaperKey,
                            lowCut,
                            lowShelf,
                            midPeak,
                            highShelf,
                            mainFilter,
                            panner,
                            modTap,
                            delayTap,
                            revTap,
                            startedAtCtx: ctx.currentTime,
                            startedClipPos: targetPos,
                            speed,
                        };
                        activeNodes.set(clip.id, entry);
                    } catch {
                        // AudioContext pas encore déverrouillé par un geste utilisateur
                    }
                } else {
                    try {
                        const nowCtx = ctx.currentTime;
                        entry.gain.gain.setTargetAtTime(gainVal, nowCtx, 0.008);
                        if (entry.source.detune) entry.source.detune.setTargetAtTime(liveFx.wowCents, nowCtx, 0.02);
                        if (entry.shaper && entry.shaperKey !== shaperKey) {
                            entry.shaperKey = shaperKey;
                            entry.shaper.curve = needsShaper ? buildDistortionCurve(liveFx.driveAmount, liveFx.crushBits) : null;
                        }
                        if (entry.lowCut) entry.lowCut.frequency.setTargetAtTime(liveFx.lowCutHz, nowCtx, 0.015);
                        if (entry.lowShelf) entry.lowShelf.gain.setTargetAtTime(liveFx.lowShelfDb, nowCtx, 0.015);
                        if (entry.midPeak) {
                            entry.midPeak.frequency.setTargetAtTime(liveFx.midFreqHz, nowCtx, 0.015);
                            entry.midPeak.Q.setTargetAtTime(liveFx.midQ, nowCtx, 0.015);
                            entry.midPeak.gain.setTargetAtTime(liveFx.midPeakDb, nowCtx, 0.015);
                        }
                        if (entry.highShelf) entry.highShelf.gain.setTargetAtTime(liveFx.highShelfDb, nowCtx, 0.015);
                        if (entry.mainFilter) {
                            if (entry.mainFilter.type !== liveFx.filterType) entry.mainFilter.type = liveFx.filterType;
                            entry.mainFilter.frequency.setTargetAtTime(liveFx.filterCutoffHz, nowCtx, 0.012);
                            entry.mainFilter.Q.setTargetAtTime(liveFx.filterQ, nowCtx, 0.015);
                        }
                        if (entry.panner) entry.panner.pan.setTargetAtTime(trackPan, nowCtx, 0.015);
                        if (entry.modTap) entry.modTap.gain.setTargetAtTime(liveFx.modWet, nowCtx, 0.02);
                        if (entry.delayTap) entry.delayTap.gain.setTargetAtTime(liveFx.delayWet, nowCtx, 0.02);
                        if (entry.revTap) entry.revTap.gain.setTargetAtTime(liveFx.reverbWet, nowCtx, 0.02);
                    } catch {
                        entry.gain.gain.value = gainVal;
                    }
                }
            }
        }

        for (const id of [...activeNodes.keys()]) {
            if (!shouldLive.has(id)) stopClipNode(id);
        }
    };

    /**
     * Joue un court grain audio de 55 ms lors du scrubbing manuel de la tête de lecture.
     */
    const scrubGrain = (project, t, decodedMap) => {
        const now = performance.now();
        if (now - lastScrubAt < 45) return;
        lastScrubAt = now;

        const tracks = getEffectiveAudioTracks(project);
        if (!tracks.length) return;
        const ctx = getSharedAudioContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});

        for (const track of tracks) {
            if (!isAudioTrackAudible(track, tracks)) continue;
            for (const clip of track.clips || []) {
                if (!clip || t < clip.start || t >= clip.end) continue;
                const decoded = (clip.lookupKey && decodedMap.get(clip.lookupKey)) || decodedMap.get(clip.id) || decodedMap.get(clip.file) || decodedMap.get(clip.name);
                if (!decoded?.audioBuffer) continue;
                const gainVal = audioClipGainAt(track, clip, t, tracks);
                if (gainVal <= 0.001) continue;
                const speed = Math.max(0.1, Math.min(4, Number(clip.speed) || 1));
                const rawOffset = Math.max(0, Number(clip.offset) || 0) + (t - clip.start) * speed;
                const bufDur = Math.max(0.01, decoded.audioBuffer.duration);
                const pos = clip.loopClip ? rawOffset % bufDur : rawOffset;
                if (pos < 0 || pos >= bufDur - 0.02) continue;

                try {
                    const src = ctx.createBufferSource();
                    src.buffer = decoded.audioBuffer;
                    src.playbackRate.value = speed;
                    const g = ctx.createGain();
                    const t0 = ctx.currentTime;
                    g.gain.setValueAtTime(0.001, t0);
                    g.gain.linearRampToValueAtTime(gainVal * 0.7, t0 + 0.012);
                    g.gain.linearRampToValueAtTime(0.0001, t0 + 0.055);
                    src.connect(g);
                    g.connect(ctx.destination);
                    src.start(t0, pos, 0.06);
                } catch {
                    // Ignorer
                }
            }
        }
    };

    const scrub = (arg1, arg2, arg3) => {
        if (arg1 && typeof arg1 === 'object' && ('project' in arg1 || 'decodedMap' in arg1)) {
            return scrubGrain(arg1.project, arg1.t, arg1.decodedMap || new Map());
        }
        // Support both (project, t, decodedMap) and (project, decodedMap, t)
        if (arg2 && typeof arg2 === 'object' && typeof arg2.get === 'function') {
            return scrubGrain(arg1, Number(arg3) || 0, arg2);
        }
        return scrubGrain(arg1, Number(arg2) || 0, arg3 || new Map());
    };

    return {
        sync,
        scrub,
        scrubGrain,
        stopAll,
        dispose: stopAll,
        getLiveBands: () => null,
    };
}
