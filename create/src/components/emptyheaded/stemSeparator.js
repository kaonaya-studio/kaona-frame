// =============================================================================
// stemSeparator.js — Local Offline STFT Harmonic-Percussive & Azimuth Stem Separator
// Pure JavaScript / TypedArrays (zero external API, works offline in Desktop,
// Web /visuals, and Node/TSX tests).
//
// Separates any stereo audio clip into 4 isolated Ghost Trigger (👻) stems for
// surgical audio-driven visual modulation:
//   1. kick   — Percussive STFT mask × Onset Flux × 26–155 Hz
//   2. drums  — Percussive STFT mask × 145–16 500 Hz (Snare, Clap, Hi-Hats)
//   3. bass   — Harmonic STFT mask × 24–240 Hz (Sustained Basslines & 808s)
//   4. vocals — Harmonic STFT mask × Stereo Center Azimuth × 195–5 800 Hz
// =============================================================================

import { detectAudioBpmAndBeats, extractWaveformPeaks } from './audioEngine';

export const STEM_DEFINITIONS = [
    {
        key: 'kick',
        label: 'Stem · Kick',
        shortLabel: 'Kick',
        color: '#f43f5e',
        defaultBand: 'bass',
        defaultMode: 'pulse',
    },
    {
        key: 'drums',
        label: 'Stem · Drums & Percs',
        shortLabel: 'Drums',
        color: '#fb923c',
        defaultBand: 'highs',
        defaultMode: 'pulse',
    },
    {
        key: 'bass',
        label: 'Stem · Bassline',
        shortLabel: 'Bass',
        color: '#38bdf8',
        defaultBand: 'sub',
        defaultMode: 'instant',
    },
    {
        key: 'vocals',
        label: 'Stem · Vocals / Lead',
        shortLabel: 'Vocals',
        color: '#c084fc',
        defaultBand: 'mids',
        defaultMode: 'instant',
    },
];

// Cached radix-2 FFT tables by size N
const fftCache = new Map();

function getFftTables(N) {
    let entry = fftCache.get(N);
    if (entry) return entry;

    const levels = Math.round(Math.log2(N));
    const bitRev = new Uint32Array(N);
    for (let i = 0; i < N; i++) {
        let x = i;
        let y = 0;
        for (let j = 0; j < levels; j++) {
            y = (y << 1) | (x & 1);
            x >>= 1;
        }
        bitRev[i] = y;
    }

    const half = N >> 1;
    const cos = new Float32Array(half);
    const sin = new Float32Array(half);
    for (let i = 0; i < half; i++) {
        const angle = (-2 * Math.PI * i) / N;
        cos[i] = Math.cos(angle);
        sin[i] = Math.sin(angle);
    }

    const hann = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / N));
    }

    entry = { N, bitRev, cos, sin, hann };
    fftCache.set(N, entry);
    return entry;
}

function fftInPlace(re, im, inverse, tables) {
    const { N, bitRev, cos, sin } = tables;
    for (let i = 0; i < N; i++) {
        const j = bitRev[i];
        if (j > i) {
            const tr = re[i]; re[i] = re[j]; re[j] = tr;
            const ti = im[i]; im[i] = im[j]; im[j] = ti;
        }
    }

    const sign = inverse ? -1 : 1;
    for (let size = 2; size <= N; size <<= 1) {
        const half = size >> 1;
        const step = N / size;
        for (let i = 0; i < N; i += size) {
            let k = 0;
            for (let j = i; j < i + half; j++) {
                const c = cos[k];
                const s = sin[k] * sign;
                const l = j + half;
                const tre = re[l] * c - im[l] * s;
                const tim = re[l] * s + im[l] * c;
                re[l] = re[j] - tre;
                im[l] = im[j] - tim;
                re[j] += tre;
                im[j] += tim;
                k += step;
            }
        }
    }

    if (inverse) {
        const invN = 1 / N;
        for (let i = 0; i < N; i++) {
            re[i] *= invN;
            im[i] *= invN;
        }
    }
}

function medianOfScratch(arr, count) {
    // Insertion sort on small fixed window (count <= 17) — zero allocations!
    for (let i = 1; i < count; i++) {
        const v = arr[i];
        let j = i - 1;
        while (j >= 0 && arr[j] > v) {
            arr[j + 1] = arr[j];
            j--;
        }
        arr[j + 1] = v;
    }
    return arr[count >> 1];
}

function smoothBandWeight(freq, lowHz, highHz) {
    if (freq <= lowHz * 0.65 || freq >= highHz * 1.45) return 0;
    let w = 1;
    if (freq < lowHz) {
        const u = Math.max(0, (freq - lowHz * 0.65) / Math.max(1, lowHz * 0.35));
        w *= u * u * (3 - 2 * u);
    }
    if (freq > highHz) {
        const u = Math.max(0, 1 - (freq - highHz) / Math.max(1, highHz * 0.45));
        w *= u * u * (3 - 2 * u);
    }
    return w;
}

function gentleNormalizeStem(left, right) {
    let peak = 0;
    for (let i = 0; i < left.length; i++) {
        const al = Math.abs(left[i]);
        const ar = Math.abs(right[i]);
        if (al > peak) peak = al;
        if (ar > peak) peak = ar;
    }
    if (peak > 0.025 && peak < 0.85) {
        const gain = Math.min(2.4, 0.88 / peak);
        for (let i = 0; i < left.length; i++) {
            left[i] *= gain;
            right[i] *= gain;
        }
    } else if (peak > 0.98) {
        const gain = 0.95 / peak;
        for (let i = 0; i < left.length; i++) {
            left[i] *= gain;
            right[i] *= gain;
        }
    }
}

/**
 * Encodes stereo Float32Arrays into a standard 16-bit PCM RIFF WAV Uint8Array.
 */
export function encodeStereoWavBytes(left, right, sampleRate = 48000) {
    const length = Math.min(left.length, right.length);
    const numChannels = 2;
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const dataSize = length * blockAlign;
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
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true);  // PCM format = 1
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true); // 16-bit
    writeAscii(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < length; i++) {
        const sl = Math.max(-1, Math.min(1, left[i]));
        const sr = Math.max(-1, Math.min(1, right[i]));
        view.setInt16(offset, sl < 0 ? sl * 0x8000 : sl * 0x7fff, true);
        view.setInt16(offset + 2, sr < 0 ? sr * 0x8000 : sr * 0x7fff, true);
        offset += 4;
    }

    return new Uint8Array(buffer);
}

/**
 * Separates a decoded audio clip (`{ left, right, sampleRate }` or `AudioBuffer`)
 * into 4 isolated stereo stems (`kick`, `drums`, `bass`, `vocals`) in padded chunks
 * so peak RAM stays tiny (< 8 MB) and UI progress updates smoothly.
 */
export async function separateAudioStems(decodedInput, {
    onProgress = null,
    yieldChunks = true,
    maxDurationSec = 420,
} = {}) {
    if (!decodedInput) throw new Error('Audio input missing for stem separation.');

    const sampleRate = Math.max(8000, Math.round(Number(decodedInput.sampleRate) || 48000));
    let srcL = decodedInput.left || (decodedInput.getChannelData ? decodedInput.getChannelData(0) : null);
    let srcR = decodedInput.right || (
        decodedInput.getChannelData
            ? (decodedInput.numberOfChannels > 1 ? decodedInput.getChannelData(1) : decodedInput.getChannelData(0))
            : srcL
    );
    if (!srcL || srcL.length === 0) {
        throw new Error('Decoded audio buffer contains no samples.');
    }
    if (!srcR || srcR.length !== srcL.length) srcR = srcL;

    const totalSamples = Math.min(srcL.length, Math.round(maxDurationSec * sampleRate));
    const N = 2048;
    const hop = 512;
    const numBins = (N >> 1) + 1;
    const tables = getFftTables(N);
    const { hann } = tables;

    // Precompute smooth frequency band weights per FFT bin
    const wKickBand = new Float32Array(numBins);
    const wDrumsBand = new Float32Array(numBins);
    const wBassBand = new Float32Array(numBins);
    const wVocalsBand = new Float32Array(numBins);
    for (let k = 0; k < numBins; k++) {
        const freq = (k * sampleRate) / N;
        wKickBand[k] = smoothBandWeight(freq, 26, 155);
        wDrumsBand[k] = smoothBandWeight(freq, 145, 16500);
        wBassBand[k] = smoothBandWeight(freq, 24, 240);
        wVocalsBand[k] = smoothBandWeight(freq, 195, 5800);
    }

    const outStems = {
        kick: { left: new Float32Array(totalSamples), right: new Float32Array(totalSamples) },
        drums: { left: new Float32Array(totalSamples), right: new Float32Array(totalSamples) },
        bass: { left: new Float32Array(totalSamples), right: new Float32Array(totalSamples) },
        vocals: { left: new Float32Array(totalSamples), right: new Float32Array(totalSamples) },
    };
    const normWin = new Float32Array(totalSamples);

    const totalFrames = Math.max(1, Math.ceil(Math.max(1, totalSamples - N) / hop) + 1);
    const chunkCoreFrames = 900; // ~9.6s per chunk at 48 kHz
    const tRadius = 7;           // 15-frame temporal median (~160 ms)
    const fRadius = 6;           // 13-bin spectral median (~300 Hz)
    const medianScratch = new Float32Array(32);

    const reL = new Float32Array(N);
    const imL = new Float32Array(N);
    const reR = new Float32Array(N);
    const imR = new Float32Array(N);
    const synReL = new Float32Array(N);
    const synImL = new Float32Array(N);
    const synReR = new Float32Array(N);
    const synImR = new Float32Array(N);

    for (let coreStart = 0; coreStart < totalFrames; coreStart += chunkCoreFrames) {
        const coreEnd = Math.min(totalFrames, coreStart + chunkCoreFrames);
        const padStart = Math.max(0, coreStart - tRadius - 2);
        const padEnd = Math.min(totalFrames, coreEnd + tRadius + 2);
        const F = padEnd - padStart;

        const specLRe = new Float32Array(F * numBins);
        const specLIm = new Float32Array(F * numBins);
        const specRRe = new Float32Array(F * numBins);
        const specRIm = new Float32Array(F * numBins);
        const mag = new Float32Array(F * numBins);
        const centerAzimuth = new Float32Array(F * numBins);

        // 1. Forward stereo STFT on padded chunk
        for (let lf = 0; lf < F; lf++) {
            const globalFrame = padStart + lf;
            const baseIdx = globalFrame * hop;
            for (let n = 0; n < N; n++) {
                const idx = baseIdx + n;
                const w = hann[n];
                reL[n] = idx < totalSamples ? srcL[idx] * w : 0;
                imL[n] = 0;
                reR[n] = idx < totalSamples ? srcR[idx] * w : 0;
                imR[n] = 0;
            }
            fftInPlace(reL, imL, false, tables);
            fftInPlace(reR, imR, false, tables);

            const rowOff = lf * numBins;
            for (let k = 0; k < numBins; k++) {
                const lr = reL[k]; const li = imL[k];
                const rr = reR[k]; const ri = imR[k];
                specLRe[rowOff + k] = lr;
                specLIm[rowOff + k] = li;
                specRRe[rowOff + k] = rr;
                specRIm[rowOff + k] = ri;

                const m = Math.hypot(lr, li, rr, ri);
                mag[rowOff + k] = m;

                const midM = 0.5 * Math.hypot(lr + rr, li + ri);
                const sideM = 0.5 * Math.hypot(lr - rr, li - ri);
                const cRatio = Math.max(0, Math.min(1, 1 - 1.25 * (sideM / (midM + 1e-9))));
                centerAzimuth[rowOff + k] = cRatio * Math.sqrt(cRatio);
            }
        }

        // 2. Compute HPSS masks + Azimuth masks and synthesize core frames
        const stemKeys = ['kick', 'drums', 'bass', 'vocals'];
        const masksKick = new Float32Array(numBins);
        const masksDrums = new Float32Array(numBins);
        const masksBass = new Float32Array(numBins);
        const masksVocals = new Float32Array(numBins);

        for (let globalFrame = coreStart; globalFrame < coreEnd; globalFrame++) {
            const lf = globalFrame - padStart;
            const rowOff = lf * numBins;
            const prevLf = Math.max(0, lf - 2);
            const prevOff = prevLf * numBins;

            for (let k = 0; k < numBins; k++) {
                // Temporal median H (sustained harmonic energy)
                let cntT = 0;
                const t0 = Math.max(0, lf - tRadius);
                const t1 = Math.min(F - 1, lf + tRadius);
                for (let tf = t0; tf <= t1; tf++) {
                    medianScratch[cntT++] = mag[tf * numBins + k];
                }
                const H = medianOfScratch(medianScratch, cntT);

                // Spectral median P (broadband vertical transient energy)
                let cntF = 0;
                const k0 = Math.max(0, k - fRadius);
                const k1 = Math.min(numBins - 1, k + fRadius);
                for (let kf = k0; kf <= k1; kf++) {
                    medianScratch[cntF++] = mag[rowOff + kf];
                }
                const Pmed = medianOfScratch(medianScratch, cntF);

                // Fast onset flux helps capture sub-bass punch transients on kicks
                const curM = mag[rowOff + k];
                const flux = Math.max(0, curM - 0.88 * mag[prevOff + k]);
                const P = Math.max(Pmed, flux * 1.35);

                const h2 = H * H;
                const p2 = P * P;
                const denom = h2 + p2 + 1e-12;
                const mHarm = h2 / denom;
                const mPerc = p2 / denom;

                masksKick[k] = mPerc * wKickBand[k];
                masksDrums[k] = mPerc * wDrumsBand[k];
                masksBass[k] = mHarm * wBassBand[k];
                masksVocals[k] = mHarm * centerAzimuth[rowOff + k] * wVocalsBand[k];
            }

            const maskArrays = [masksKick, masksDrums, masksBass, masksVocals];
            const baseIdx = globalFrame * hop;
            const maxN = Math.min(N, totalSamples - baseIdx);

            for (let n = 0; n < maxN; n++) {
                const w = hann[n];
                normWin[baseIdx + n] += w * w;
            }

            for (let sIdx = 0; sIdx < 4; sIdx++) {
                const mArr = maskArrays[sIdx];
                const target = outStems[stemKeys[sIdx]];

                for (let k = 0; k < numBins; k++) {
                    const mk = mArr[k];
                    synReL[k] = specLRe[rowOff + k] * mk;
                    synImL[k] = specLIm[rowOff + k] * mk;
                    synReR[k] = specRRe[rowOff + k] * mk;
                    synImR[k] = specRIm[rowOff + k] * mk;
                }
                // Conjugate symmetry for real IFFT
                for (let k = 1; k < numBins - 1; k++) {
                    const conjIdx = N - k;
                    synReL[conjIdx] = synReL[k];
                    synImL[conjIdx] = -synImL[k];
                    synReR[conjIdx] = synReR[k];
                    synImR[conjIdx] = -synImR[k];
                }

                fftInPlace(synReL, synImL, true, tables);
                fftInPlace(synReR, synImR, true, tables);

                const outL = target.left;
                const outR = target.right;
                for (let n = 0; n < maxN; n++) {
                    const w = hann[n];
                    outL[baseIdx + n] += synReL[n] * w;
                    outR[baseIdx + n] += synReR[n] * w;
                }
            }
        }

        if (onProgress) {
            onProgress(Math.min(0.95, coreEnd / totalFrames));
        }
        if (yieldChunks && coreEnd < totalFrames) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
    }

    // 3. COLA window normalization + gentle peak conditioning + metadata extraction
    for (let i = 0; i < totalSamples; i++) {
        const w = normWin[i] > 1e-4 ? 1 / normWin[i] : 0;
        outStems.kick.left[i] *= w; outStems.kick.right[i] *= w;
        outStems.drums.left[i] *= w; outStems.drums.right[i] *= w;
        outStems.bass.left[i] *= w; outStems.bass.right[i] *= w;
        outStems.vocals.left[i] *= w; outStems.vocals.right[i] *= w;
    }

    const duration = totalSamples / sampleRate;
    const result = {};
    for (const def of STEM_DEFINITIONS) {
        const st = outStems[def.key];
        gentleNormalizeStem(st.left, st.right);
        const mono = new Float32Array(totalSamples);
        let rmsAcc = 0;
        for (let i = 0; i < totalSamples; i++) {
            const m = 0.5 * (st.left[i] + st.right[i]);
            mono[i] = m;
            rmsAcc += m * m;
        }
        const rms = Math.sqrt(rmsAcc / Math.max(1, totalSamples));
        const pseudoBuffer = {
            duration,
            sampleRate,
            numberOfChannels: 2,
            length: totalSamples,
            getChannelData: (c) => (c === 0 ? st.left : st.right),
        };
        const peaks = extractWaveformPeaks(pseudoBuffer, 600);
        const beatInfo = detectAudioBpmAndBeats(pseudoBuffer);
        result[def.key] = {
            ...def,
            left: st.left,
            right: st.right,
            sampleRate,
            duration,
            rms,
            peaks,
            bpm: beatInfo.bpm,
            beats: beatInfo.beats,
        };
    }

    if (onProgress) onProgress(1);
    return result;
}

/**
 * Builds a 1-click audio-modulated visual FX routing from separated Ghost Trigger track IDs
 * (`{ kick, drums, bass, vocals }`), adding or updating musical audio-reactive shaders!
 */
export function applyAutoStemAudioModToProject(project, stemTrackIds, createFxFn) {
    if (!project || !stemTrackIds) return project;
    const nextEffects = [...(project.effects || [])];

    const bindOrCreate = (type, modSpec, baseMix = 0.15) => {
        const idx = nextEffects.findIndex((e) => e.type === type);
        if (idx >= 0) {
            const existing = nextEffects[idx];
            const prevMods = Array.isArray(existing.audioMods) ? existing.audioMods : [];
            nextEffects[idx] = {
                ...existing,
                enabled: true,
                audioMod: modSpec,
                audioMods: [...prevMods.filter((m) => m?.source !== modSpec.source), modSpec],
            };
        } else if (typeof createFxFn === 'function') {
            const fx = createFxFn(type, true);
            fx.mix = baseMix;
            fx.audioMod = modSpec;
            fx.audioMods = [modSpec];
            nextEffects.push(fx);
        }
    };

    if (stemTrackIds.kick) {
        bindOrCreate('chroma', {
            enabled: true,
            source: stemTrackIds.kick,
            band: 'bass',
            mode: 'pulse',
            target: 'mix',
            amount: 0.85,
            threshold: 0.12,
            ceiling: 0.9,
        }, 0.05);
    }
    if (stemTrackIds.drums) {
        bindOrCreate('glitch', {
            enabled: true,
            source: stemTrackIds.drums,
            band: 'highs',
            mode: 'pulse',
            target: 'mix',
            amount: 0.65,
            threshold: 0.18,
            ceiling: 0.92,
        }, 0.0);
    }
    if (stemTrackIds.bass) {
        bindOrCreate('warp', {
            enabled: true,
            source: stemTrackIds.bass,
            band: 'sub',
            mode: 'instant',
            target: 'mix',
            amount: 0.55,
            threshold: 0.08,
            ceiling: 0.9,
        }, 0.08);
    }
    if (stemTrackIds.vocals) {
        bindOrCreate('halation', {
            enabled: true,
            source: stemTrackIds.vocals,
            band: 'mids',
            mode: 'instant',
            target: 'mix',
            amount: 0.75,
            threshold: 0.08,
            ceiling: 0.88,
        }, 0.12);
    }

    return {
        ...project,
        effects: nextEffects,
    };
}
