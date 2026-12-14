// =============================================================================
// visualizerEngine.js — Générateur de Texture Spectrale & Oscilloscope (256 × 2)
// Produit une texture RGBA8 déterministe de 256 × 2 pixels :
//   - Ligne 0 (y=0) : 256 bandes FFT logarithmiques (24 Hz → 16 kHz)
//                     R = magnitude lissée, G = crête instantanée, B = balance L/R
//   - Ligne 1 (y=1) : 256 échantillons d'onde stéréo stabilisée (Zero-Crossing Trigger)
//                     R = Canal Gauche (0..255, 128=0), G = Canal Droit (0..255), B = Mono
// Utilisé à l'identique en temps réel (WebAudio / Live Mic / Stems) et dans export.worker.js.
// =============================================================================

export const VISUALIZER_MODES = [
    {
        id: 'oscilloscope',
        index: 0,
        label: 'Oscilloscope Analogique Néon',
        badge: '〰️ Oscillo',
        colors: ['#38bdf8', '#bdabe8', '#05030c'],
    },
    {
        id: 'lissajous',
        index: 1,
        label: 'Vectorscope XY Lissajous Stéréo',
        badge: '◯ XY Stéréo',
        colors: ['#34d399', '#38bdf8', '#04080e'],
    },
    {
        id: 'spectrumBars',
        index: 2,
        label: 'Barres Spectrales Symétriques',
        badge: 'Spectre',
        colors: ['#bdabe8', '#f472b6', '#080514'],
    },
    {
        id: 'radialVinyl',
        index: 3,
        label: 'Vinyle Radial & Spectre (YouTube)',
        badge: 'YouTube',
        colors: ['#f472b6', '#38bdf8', '#070412'],
    },
    {
        id: 'spotifyCanvas',
        index: 4,
        label: 'Anneau & Onde Spotify Canvas (9:16)',
        badge: 'Canvas 9:16',
        colors: ['#34d399', '#a78bfa', '#050910'],
    },
    {
        id: 'ribbonWave',
        index: 5,
        label: 'Rubans Spectraux 3D',
        badge: 'Rubans 3D',
        colors: ['#67e8f9', '#c084fc', '#060412'],
    },
];

export function getVisualizerModeIndex(mode) {
    if (typeof mode === 'number' && Number.isFinite(mode)) {
        return Math.max(0, Math.min(VISUALIZER_MODES.length - 1, Math.round(mode)));
    }
    const found = VISUALIZER_MODES.find((m) => m.id === mode);
    return found ? found.index : 0;
}

export const AUDIO_TEX_WIDTH = 256;
export const AUDIO_TEX_HEIGHT = 2;

const FFT_N = 1024;
const HANN_WIN = (() => {
    const w = new Float32Array(FFT_N);
    for (let i = 0; i < FFT_N; i++) {
        w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_N - 1)));
    }
    return w;
})();

const BIT_REV = (() => {
    const rev = new Uint16Array(FFT_N);
    const bits = 10; // 2^10 = 1024
    for (let i = 0; i < FFT_N; i++) {
        let x = i;
        let r = 0;
        for (let b = 0; b < bits; b++) {
            r = (r << 1) | (x & 1);
            x >>= 1;
        }
        rev[i] = r;
    }
    return rev;
})();

function fftRadix2InPlace(re, im) {
    for (let i = 0; i < FFT_N; i++) {
        const j = BIT_REV[i];
        if (j > i) {
            const tr = re[i]; re[i] = re[j]; re[j] = tr;
            const ti = im[i]; im[i] = im[j]; im[j] = ti;
        }
    }
    for (let size = 2; size <= FFT_N; size <<= 1) {
        const half = size >> 1;
        const stepAngle = (-2 * Math.PI) / size;
        const wStepR = Math.cos(stepAngle);
        const wStepI = Math.sin(stepAngle);
        for (let i = 0; i < FFT_N; i += size) {
            let wr = 1;
            let wi = 0;
            for (let k = 0; k < half; k++) {
                const even = i + k;
                const odd = even + half;
                const tr = wr * re[odd] - wi * im[odd];
                const ti = wr * im[odd] + wi * re[odd];
                re[odd] = re[even] - tr;
                im[odd] = im[even] - ti;
                re[even] += tr;
                im[even] += ti;
                const nextWr = wr * wStepR - wi * wStepI;
                wi = wr * wStepI + wi * wStepR;
                wr = nextWr;
            }
        }
    }
}

const scratchRe = new Float32Array(FFT_N);
const scratchIm = new Float32Array(FFT_N);
const scratchMag = new Float32Array(FFT_N >> 1);

function clampByte(v) {
    return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

/**
 * Génère les octets RGBA (256 × 2 × 4 = 2048 octets) pour `u_audioTex`.
 * Supporte soit une paire de tampons PCM `{ left, right, sampleRate, t }`,
 * soit les tableaux temps réel d'un `AnalyserNode` (`liveFreqBytes`, `liveTimeLeft`, `liveTimeRight`).
 */
export function computeVisualizerTextureBytes({
    left = null,
    right = null,
    sampleRate = 48000,
    t = 0,
    gain = 1,
    smoothing = 0.62,
    prevSpectrum = null,
    liveFreqBytes = null,
    liveTimeLeft = null,
    liveTimeRight = null,
} = {}) {
    const bytes = new Uint8Array(AUDIO_TEX_WIDTH * AUDIO_TEX_HEIGHT * 4);
    const hasPrev = prevSpectrum instanceof Float32Array && prevSpectrum.length === AUDIO_TEX_WIDTH;
    const nextSpectrum = hasPrev ? prevSpectrum : new Float32Array(AUDIO_TEX_WIDTH);
    const gMult = Math.max(0.1, Math.min(4, Number(gain) || 1));
    const sm = Math.max(0, Math.min(0.94, Number(smoothing ?? 0.62)));

    // --- Cas 1 : Entrée Live (Microphone / Loopback Système via AnalyserNode) ---
    if (liveFreqBytes && liveFreqBytes.length > 0) {
        const nBins = liveFreqBytes.length;
        for (let x = 0; x < AUDIO_TEX_WIDTH; x++) {
            const u = x / (AUDIO_TEX_WIDTH - 1);
            const fIdx = Math.min(nBins - 1, Math.pow(u, 2.15) * (nBins * 0.72));
            const i0 = Math.floor(fIdx);
            const i1 = Math.min(nBins - 1, i0 + 1);
            const frac = fIdx - i0;
            const raw = ((liveFreqBytes[i0] * (1 - frac) + liveFreqBytes[i1] * frac) / 255) * gMult;
            const clamped = Math.min(1, Math.max(0, raw));
            const smoothed = !hasPrev
                ? clamped
                : clamped >= nextSpectrum[x]
                    ? nextSpectrum[x] * (sm * 0.45) + clamped * (1 - sm * 0.45)
                    : nextSpectrum[x] * sm + clamped * (1 - sm);
            nextSpectrum[x] = smoothed;
            const off = x * 4;
            bytes[off] = clampByte(smoothed * 255);
            bytes[off + 1] = clampByte(clamped * 255);
            bytes[off + 2] = 128;
            bytes[off + 3] = 255;
        }

        const waveL = liveTimeLeft || new Float32Array(0);
        const waveR = liveTimeRight || waveL;
        let trigger = 0;
        for (let i = 8; i < Math.min(waveL.length >> 1, 256); i++) {
            if (waveL[i - 1] <= 0 && waveL[i] > 0) {
                trigger = i;
                break;
            }
        }
        for (let x = 0; x < AUDIO_TEX_WIDTH; x++) {
            const idx = Math.min(Math.max(0, waveL.length - 1), trigger + x * 2);
            const sL = waveL.length ? Math.max(-1, Math.min(1, waveL[idx] * gMult)) : 0;
            const sR = waveR.length ? Math.max(-1, Math.min(1, waveR[Math.min(waveR.length - 1, idx)] * gMult)) : sL;
            const row1Off = (AUDIO_TEX_WIDTH + x) * 4;
            bytes[row1Off] = clampByte((sL * 0.5 + 0.5) * 255);
            bytes[row1Off + 1] = clampByte((sR * 0.5 + 0.5) * 255);
            bytes[row1Off + 2] = clampByte((0.25 * (sL + sR) + 0.5) * 255);
            bytes[row1Off + 3] = 255;
        }
        return bytes;
    }

    // --- Cas 2 : Tampons PCM déterministes (Piste Master, Stem Ghost Trigger, ou Export 4K) ---
    const chL = left;
    const chR = right || left;
    const len = chL?.length || 0;
    if (!len) {
        // Texture neutre (silence propre : spectre à 0, onde centrée à 128)
        for (let x = 0; x < AUDIO_TEX_WIDTH; x++) {
            nextSpectrum[x] = hasPrev ? nextSpectrum[x] * sm : 0;
            const off0 = x * 4;
            bytes[off0] = clampByte(nextSpectrum[x] * 255);
            bytes[off0 + 1] = 0;
            bytes[off0 + 2] = 128;
            bytes[off0 + 3] = 255;
            const off1 = (AUDIO_TEX_WIDTH + x) * 4;
            bytes[off1] = 128;
            bytes[off1 + 1] = 128;
            bytes[off1 + 2] = 128;
            bytes[off1 + 3] = 255;
        }
        return bytes;
    }

    const sr = Math.max(8000, Number(sampleRate) || 48000);
    const centerSample = Math.max(0, Math.min(len - 1, Math.round(t * sr)));
    const startFft = Math.max(0, Math.min(len - FFT_N, centerSample - (FFT_N >> 1)));

    for (let i = 0; i < FFT_N; i++) {
        const idx = startFft + i;
        const mono = idx < len ? 0.5 * (chL[idx] + chR[idx]) : 0;
        scratchRe[i] = mono * HANN_WIN[i];
        scratchIm[i] = 0;
    }
    fftRadix2InPlace(scratchRe, scratchIm);

    const halfN = FFT_N >> 1;
    for (let b = 0; b < halfN; b++) {
        const re = scratchRe[b];
        const im = scratchIm[b];
        scratchMag[b] = Math.sqrt(re * re + im * im) / (FFT_N * 0.22);
    }

    const minHz = 26;
    const maxHz = Math.min(16500, sr * 0.46);
    const logRatio = Math.log(maxHz / minHz);

    for (let x = 0; x < AUDIO_TEX_WIDTH; x++) {
        const u = x / (AUDIO_TEX_WIDTH - 1);
        const hz = minHz * Math.exp(u * logRatio);
        const binFloat = Math.max(1, Math.min(halfN - 2, (hz * FFT_N) / sr));
        const b0 = Math.floor(binFloat);
        const frac = binFloat - b0;
        const mag = scratchMag[b0] * (1 - frac) + scratchMag[b0 + 1] * frac;
        // Compensation psychoacoustique douce (+3 dB/oct sur le haut du spectre)
        const tilt = 0.8 + u * 1.65;
        const norm = Math.min(1, Math.pow(Math.max(0, mag * tilt * gMult), 0.62));
        const smoothed = !hasPrev
            ? norm
            : norm >= nextSpectrum[x]
                ? nextSpectrum[x] * (sm * 0.4) + norm * (1 - sm * 0.4)
                : nextSpectrum[x] * sm + norm * (1 - sm);
        nextSpectrum[x] = smoothed;

        const off0 = x * 4;
        bytes[off0] = clampByte(smoothed * 255);
        bytes[off0 + 1] = clampByte(norm * 255);
        bytes[off0 + 2] = 128;
        bytes[off0 + 3] = 255;
    }

    // Stabilisation Zero-Crossing de l'oscilloscope autour de `centerSample`
    const searchSpan = Math.min(512, Math.floor(sr / 45));
    const waveStartBase = Math.max(0, Math.min(len - AUDIO_TEX_WIDTH * 2 - searchSpan, centerSample - AUDIO_TEX_WIDTH));
    let triggerOffset = 0;
    for (let s = 1; s < searchSpan; s++) {
        const idx = waveStartBase + s;
        if (idx < len && chL[idx - 1] <= 0 && chL[idx] > 0) {
            triggerOffset = s;
            break;
        }
    }

    const waveStart = waveStartBase + triggerOffset;
    for (let x = 0; x < AUDIO_TEX_WIDTH; x++) {
        const idx = Math.min(len - 1, waveStart + x * 2);
        const sL = Math.max(-1, Math.min(1, (chL[idx] || 0) * gMult));
        const sR = Math.max(-1, Math.min(1, (chR[idx] || 0) * gMult));
        const off1 = (AUDIO_TEX_WIDTH + x) * 4;
        bytes[off1] = clampByte((sL * 0.5 + 0.5) * 255);
        bytes[off1 + 1] = clampByte((sR * 0.5 + 0.5) * 255);
        bytes[off1 + 2] = clampByte((0.25 * (sL + sR) + 0.5) * 255);
        bytes[off1 + 3] = 255;
    }

    return bytes;
}
