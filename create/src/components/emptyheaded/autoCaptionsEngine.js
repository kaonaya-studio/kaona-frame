// =============================================================================
// autoCaptionsEngine.js — Chantier #5 (Kaona Create v1.9)
// Moteur de Transcription & Synchronisation Vocale Mot-par-Mot :
//   1. Pré-filtrage d'isolation vocale Mid/Side + passe-bande harmonique 180–4200 Hz (16 kHz)
//   2. Pipeline ASR 3-niveaux :
//        a) Pont local Kaona Speech (Whisper GPU local s'il tourne sur le PC)
//        b) Worker IA embarqué Whisper WebGPU/WASM (`whisper.worker.js`, 99 langues)
//        c) Fallback hors-ligne Windows System.Speech (0 Mo requis)
//   3. Aligneur Acoustique Forcé instantané (`alignLyricsToVocalAudio`) : cale n'importe
//      quelles paroles collées mot-par-mot sur les syllabes et respirations de la voix (< 200 ms)
//   4. Découpage dynamique (1 mot punchy, 2–3 mots TikTok/Reels, ou phrases complètes)
// =============================================================================

import { EXPORT_SAMPLE_RATE, renderOfflineAudioMix } from './audioEngine';
import { encodePcmToWavBuffer, resampleChannelLinear } from './videoAudioExtractor';

export const WHISPER_SAMPLE_RATE = 16000;

export const CAPTION_DENSITIES = [
    { id: 'punchy1', label: '1 Mot Punchy (TikTok / Shorts)', maxWords: 1, maxChars: 16 },
    { id: 'reels3', label: '2–3 Mots Dynamiques', maxWords: 3, maxChars: 24 },
    { id: 'balanced5', label: '4–6 Mots Équilibrés (Clip Musical)', maxWords: 5, maxChars: 38 },
    { id: 'cinema8', label: 'Phrases Complètes (Cinéma / Karaoké)', maxWords: 9, maxChars: 58 },
];

export const CAPTION_LANGUAGES = [
    { code: 'auto', label: 'Détection Automatique' },
    { code: 'fr', label: 'Français' },
    { code: 'en', label: 'English' },
    { code: 'es', label: 'Español' },
    { code: 'de', label: 'Deutsch' },
    { code: 'it', label: 'Italiano' },
    { code: 'pt', label: 'Português' },
    { code: 'nl', label: 'Nederlands' },
    { code: 'pl', label: 'Polski' },
    { code: 'tr', label: 'Türkçe' },
    { code: 'ru', label: 'Русский' },
    { code: 'ar', label: 'العربية' },
    { code: 'sv', label: 'Svenska' },
    { code: 'ja', label: '日本語' },
    { code: 'ko', label: '한국어' },
    { code: 'zh', label: '简体中文' },
];

function estimateSyllablesInWord(word) {
    const clean = String(word || '').toLowerCase().replace(/[^a-zàâäéèêëîïôöùûüÿçœæа-яё0-9]/gi, '');
    if (!clean) return 1;
    const vowelGroups = clean.match(/[aeiouyàâäéèêëîïôöùûüÿœæаеёиоуыэюя]+/gi);
    return Math.max(1, vowelGroups ? vowelGroups.length : Math.ceil(clean.length / 3));
}

/**
 * Extrait un signal mono 16 kHz centré sur la voix humaine (suppression du Side stéréo
 * + passe-haut 180 Hz anti-kick/basse + passe-bas 4200 Hz anti-cymbales + normalisation).
 */
export function prepareVocalMono16k(left, right = null, sampleRate = EXPORT_SAMPLE_RATE, { isolateVocals = true } = {}) {
    const srcL = left instanceof Float32Array ? left : new Float32Array(left || 0);
    const srcR = right instanceof Float32Array ? right : srcL;
    const n = srcL.length;
    if (n === 0) return new Float32Array(0);

    const mono = new Float32Array(n);
    if (isolateVocals && right && srcR.length === n) {
        // Center-channel Mid extraction weighted against wide stereo Side instruments
        for (let i = 0; i < n; i++) {
            const mid = 0.5 * (srcL[i] + srcR[i]);
            const side = 0.5 * Math.abs(srcL[i] - srcR[i]);
            const centerWeight = Math.abs(mid) / (Math.abs(mid) + side * 0.85 + 1e-5);
            mono[i] = mid * (0.35 + 0.65 * centerWeight);
        }
    } else {
        for (let i = 0; i < n; i++) {
            mono[i] = 0.5 * (srcL[i] + (srcR[i] ?? srcL[i]));
        }
    }

    const resampled = resampleChannelLinear(mono, sampleRate, WHISPER_SAMPLE_RATE);
    if (!isolateVocals || resampled.length < 32) {
        return normalizePeak(resampled);
    }

    // 1st-order High-Pass (180 Hz) + Low-Pass (4200 Hz) at 16 kHz to isolate vocal formants
    const hpAlpha = Math.exp((-2 * Math.PI * 180) / WHISPER_SAMPLE_RATE);
    const lpAlpha = 1 - Math.exp((-2 * Math.PI * 4200) / WHISPER_SAMPLE_RATE);
    const filtered = new Float32Array(resampled.length);
    let prevIn = 0;
    let hpState = 0;
    let lpState = 0;
    for (let i = 0; i < resampled.length; i++) {
        const x = resampled[i];
        hpState = hpAlpha * (hpState + x - prevIn);
        prevIn = x;
        lpState += lpAlpha * (hpState - lpState);
        filtered[i] = lpState;
    }

    return normalizePeak(filtered);
}

function normalizePeak(arr) {
    let peak = 0;
    for (let i = 0; i < arr.length; i++) {
        const a = Math.abs(arr[i]);
        if (a > peak) peak = a;
    }
    if (peak > 1e-4 && peak !== 0.92) {
        const g = 0.92 / peak;
        for (let i = 0; i < arr.length; i++) arr[i] *= g;
    }
    return arr;
}

/**
 * Détecte les îlots vocaux (phrases entre respirations) et les pics syllabiques
 * sur un signal vocal mono 16 kHz (pas temporel = 10 ms).
 */
export function detectVocalPhrasesAndSyllables(mono16k, sampleRate = WHISPER_SAMPLE_RATE) {
    const hop = Math.max(1, Math.round(sampleRate * 0.01)); // 10 ms
    const win = hop * 3; // 30 ms
    const nFrames = Math.floor(mono16k.length / hop);
    if (nFrames < 4) return { phrases: [], peaksSec: [], duration: mono16k.length / sampleRate };

    const env = new Float32Array(nFrames);
    const onset = new Float32Array(nFrames);
    for (let f = 0; f < nFrames; f++) {
        const start = f * hop;
        const end = Math.min(mono16k.length, start + win);
        let sumSq = 0;
        for (let i = start; i < end; i++) sumSq += mono16k[i] * mono16k[i];
        env[f] = Math.sqrt(sumSq / Math.max(1, end - start));
        if (f > 0) onset[f] = Math.max(0, env[f] - env[f - 1]);
    }

    // Smooth envelope (50 ms moving average)
    const smooth = new Float32Array(nFrames);
    for (let f = 0; f < nFrames; f++) {
        let s = 0, c = 0;
        for (let k = -2; k <= 2; k++) {
            const idx = f + k;
            if (idx >= 0 && idx < nFrames) {
                s += env[idx];
                c++;
            }
        }
        smooth[f] = s / c;
    }

    // Compute adaptive threshold between noise floor (20th percentile) and vocal level (85th percentile)
    const sorted = Array.from(smooth).sort((a, b) => a - b);
    const p20 = sorted[Math.floor(sorted.length * 0.20)] || 0;
    const p85 = sorted[Math.floor(sorted.length * 0.85)] || 0.05;
    const gate = Math.max(0.012, p20 + (p85 - p20) * 0.24);

    // Extract active voice segments, bridging brief consonant dips (< 200 ms = 20 frames)
    const rawSegs = [];
    let inVoice = false;
    let segStart = 0;
    let silenceRun = 0;
    const maxGapFrames = 20;

    for (let f = 0; f < nFrames; f++) {
        if (smooth[f] >= gate) {
            if (!inVoice) {
                inVoice = true;
                segStart = Math.max(0, f - 3);
            }
            silenceRun = 0;
        } else if (inVoice) {
            silenceRun++;
            if (silenceRun >= maxGapFrames) {
                const segEnd = Math.max(segStart + 6, f - silenceRun + 3);
                rawSegs.push({ startFrame: segStart, endFrame: segEnd });
                inVoice = false;
                silenceRun = 0;
            }
        }
    }
    if (inVoice) {
        rawSegs.push({ startFrame: segStart, endFrame: nFrames - 1 });
    }

    // Filter out tiny clicks (< 110 ms) & detect syllable peaks inside each phrase
    const phrases = [];
    const allPeaksSec = [];
    for (const seg of rawSegs) {
        if (seg.endFrame - seg.startFrame < 11) continue;
        const startSec = (seg.startFrame * hop) / sampleRate;
        const endSec = Math.min(mono16k.length / sampleRate, (seg.endFrame * hop) / sampleRate);
        const peaks = [];
        let lastPeakF = seg.startFrame - 8;
        for (let f = seg.startFrame + 1; f < seg.endFrame - 1; f++) {
            const score = smooth[f] + onset[f] * 2.2;
            const prevS = smooth[f - 1] + onset[f - 1] * 2.2;
            const nextS = smooth[f + 1] + onset[f + 1] * 2.2;
            if (score > prevS && score >= nextS && smooth[f] >= gate * 0.9 && f - lastPeakF >= 9) {
                const tSec = (f * hop) / sampleRate;
                peaks.push(tSec);
                allPeaksSec.push(tSec);
                lastPeakF = f;
            }
        }
        phrases.push({ start: Number(startSec.toFixed(3)), end: Number(endSec.toFixed(3)), peaks });
    }

    return {
        phrases,
        peaksSec: allPeaksSec,
        duration: mono16k.length / sampleRate,
    };
}

/**
 * Regroupe un flux de mots horodatés `[{ text, start, end }]` en sous-titres 
 * parfaitement rythmés selon la densité choisie (1 mot, 2-3 mots, 4-6 mots, phrases).
 */
export function regroupWordsIntoCues(words = [], { maxWordsPerCue = 3, maxCharsPerCue = 26, pauseBreakSec = 0.36 } = {}) {
    const cleanWords = (words || [])
        .map((w) => ({
            text: String(w?.text || '').trim(),
            start: Math.max(0, Number(w?.start) || 0),
            end: Math.max(0, Number(w?.end) || 0),
        }))
        .filter((w) => w.text.length > 0)
        .sort((a, b) => a.start - b.start);

    if (cleanWords.length === 0) return [];

    // Ensure strictly positive, non-overlapping word spans
    for (let i = 0; i < cleanWords.length; i++) {
        if (cleanWords[i].end <= cleanWords[i].start + 0.03) {
            cleanWords[i].end = cleanWords[i].start + 0.18;
        }
        if (i + 1 < cleanWords.length && cleanWords[i].end > cleanWords[i + 1].start) {
            cleanWords[i].end = Math.max(cleanWords[i].start + 0.02, cleanWords[i + 1].start - 0.01);
        }
    }

    const cues = [];
    let bucket = [];
    let charLen = 0;

    const flush = () => {
        if (!bucket.length) return;
        const start = Number(bucket[0].start.toFixed(3));
        const end = Number(Math.max(start + 0.12, bucket[bucket.length - 1].end).toFixed(3));
        cues.push({
            id: `cue-${cues.length}-${Math.round(start * 100)}`,
            start,
            end,
            text: bucket.map((w) => w.text).join(' '),
            words: bucket.map((w) => ({
                text: w.text,
                start: Number(w.start.toFixed(3)),
                end: Number(Math.max(w.start + 0.02, w.end).toFixed(3)),
            })),
        });
        bucket = [];
        charLen = 0;
    };

    for (let i = 0; i < cleanWords.length; i++) {
        const w = cleanWords[i];
        const prev = bucket[bucket.length - 1];
        const gap = prev ? w.start - prev.end : 0;
        const endsSentence = prev && /[.!?…]$/.test(prev.text);

        if (
            bucket.length > 0 && (
                bucket.length >= maxWordsPerCue
                || (charLen + 1 + w.text.length > maxCharsPerCue && bucket.length >= 1)
                || gap >= pauseBreakSec
                || endsSentence
            )
        ) {
            flush();
        }
        bucket.push(w);
        charLen += (charLen > 0 ? 1 : 0) + w.text.length;
    }
    flush();

    return cues;
}

/**
 * Aligneur Acoustique Forcé (< 200 ms, 100 % hors-ligne) :
 * Prend des paroles brutes collées par l'utilisateur et cale chaque phrase et chaque mot
 * directement sur les îlots vocaux et les attaques syllabiques détectés dans la piste audio !
 */
export function alignLyricsToVocalAudio(
    rawLyricsText,
    left,
    right = null,
    sampleRate = EXPORT_SAMPLE_RATE,
    { maxWordsPerCue = 5, maxCharsPerCue = 38, isolateVocals = true, fallbackDuration = 16 } = {},
) {
    const lines = String(rawLyricsText || '')
        .replace(/\r\n/g, '\n')
        .split('\n')
        .map((l) => l.replace(/^\[[^\]]+\]\s*/, '').trim())
        .filter(Boolean);
    if (!lines.length) return [];

    const mono16k = prepareVocalMono16k(left, right, sampleRate, { isolateVocals });
    const vad = detectVocalPhrasesAndSyllables(mono16k, WHISPER_SAMPLE_RATE);
    const totalDuration = Math.max(1, vad.duration || fallbackDuration);

    // Flatten all words with syllable weights & line boundaries
    const lineTokens = lines.map((line) => {
        const words = line.split(/\s+/).filter(Boolean);
        const syllables = words.reduce((s, w) => s + estimateSyllablesInWord(w), 0);
        return { line, words, syllables: Math.max(1, syllables) };
    });

    const phrases = vad.phrases.length > 0
        ? vad.phrases
        : [{ start: 0.15, end: Math.max(0.5, totalDuration - 0.15), peaks: [] }];

    const alignedWords = [];

    if (phrases.length >= lineTokens.length) {
        // Distribute phrases across lines monotonically proportional to syllable counts
        const totalSyl = lineTokens.reduce((s, lt) => s + lt.syllables, 0);
        let pCursor = 0;
        lineTokens.forEach((lt, lineIdx) => {
            const remLines = lineTokens.length - lineIdx;
            const remPhrases = phrases.length - pCursor;
            const share = lineIdx === lineTokens.length - 1
                ? remPhrases
                : Math.max(1, Math.min(remPhrases - (remLines - 1), Math.round((lt.syllables / Math.max(1, totalSyl)) * phrases.length)));
            const assigned = phrases.slice(pCursor, pCursor + share);
            pCursor += share;

            const spanStart = assigned[0].start;
            const spanEnd = assigned[assigned.length - 1].end;
            const localPeaks = assigned.flatMap((p) => p.peaks);
            alignedWords.push(...distributeWordsAcrossSpan(lt.words, spanStart, spanEnd, localPeaks));
        });
    } else {
        // More lyric lines than detected breath pauses: partition phrases proportionally by syllable weight
        const totalSyl = lineTokens.reduce((s, lt) => s + lt.syllables, 0);
        const totalVoicedDur = phrases.reduce((s, p) => s + Math.max(0.1, p.end - p.start), 0);
        let voicedCursor = 0;

        const mapVoicedTimeToReal = (vSec) => {
            let acc = 0;
            for (const p of phrases) {
                const dur = Math.max(0.05, p.end - p.start);
                if (vSec <= acc + dur + 1e-5) {
                    return p.start + Math.max(0, Math.min(dur, vSec - acc));
                }
                acc += dur;
            }
            return phrases[phrases.length - 1].end;
        };

        for (const lt of lineTokens) {
            const vDur = (lt.syllables / Math.max(1, totalSyl)) * totalVoicedDur;
            const realStart = mapVoicedTimeToReal(voicedCursor);
            const realEnd = Math.max(realStart + 0.15, mapVoicedTimeToReal(voicedCursor + vDur) - 0.03);
            voicedCursor += vDur;
            const localPeaks = vad.peaksSec.filter((pk) => pk >= realStart && pk <= realEnd);
            alignedWords.push(...distributeWordsAcrossSpan(lt.words, realStart, realEnd, localPeaks));
        }
    }

    return regroupWordsIntoCues(alignedWords, { maxWordsPerCue, maxCharsPerCue });
}

function distributeWordsAcrossSpan(words, startSec, endSec, syllablePeaks = []) {
    if (!words.length) return [];
    const span = Math.max(0.08, endSec - startSec);
    const weights = words.map((w) => estimateSyllablesInWord(w));
    const totalW = Math.max(1, weights.reduce((a, b) => a + b, 0));

    let cursor = startSec;
    return words.map((word, idx) => {
        const rawDur = (weights[idx] / totalW) * span;
        let wStart = cursor;
        let wEnd = idx === words.length - 1 ? endSec : Math.min(endSec, cursor + rawDur);

        // Snap word onset gently toward nearby vocal syllable peak if within ±90ms
        if (syllablePeaks.length > 0 && idx > 0) {
            let nearest = null;
            let bestDist = 0.09;
            for (const pk of syllablePeaks) {
                const d = Math.abs(pk - wStart);
                if (d < bestDist && pk > cursor - 0.04 && pk < wEnd - 0.03) {
                    bestDist = d;
                    nearest = pk;
                }
            }
            if (nearest !== null) wStart = nearest;
        }
        cursor = wEnd;
        return {
            text: word,
            start: Number(wStart.toFixed(3)),
            end: Number(Math.max(wStart + 0.04, wEnd - 0.01).toFixed(3)),
        };
    });
}

/**
 * Convertit les différents formats de sortie Whisper (Transformers.js `chunks`, OpenAI `words`/`segments`,
 * ou SAPI `segments`) en liste uniforme de mots `[{ text, start, end }]`.
 */
export function normalizeWhisperResultToWords(data, maxDuration = 600) {
    if (!data) return [];
    const out = [];

    // 1. OpenAI verbose_json top-level `words`
    if (Array.isArray(data.words) && data.words.length > 0) {
        for (const w of data.words) {
            const text = String(w.word ?? w.text ?? '').trim();
            if (!text) continue;
            const s = Number(w.start ?? w.timestamp?.[0] ?? 0);
            const e = Number(w.end ?? w.timestamp?.[1] ?? (s + 0.24));
            out.push({ text, start: s, end: Math.min(maxDuration, Math.max(s + 0.04, e)) });
        }
        if (out.length > 0) return out;
    }

    // 2. Transformers.js `chunks: [{ text, timestamp: [start, end] }]`
    if (Array.isArray(data.chunks) && data.chunks.length > 0) {
        for (const ch of data.chunks) {
            const raw = String(ch.text || '').trim();
            if (!raw) continue;
            const s = Number(ch.timestamp?.[0] ?? 0);
            const e = Number(ch.timestamp?.[1] ?? (s + 0.35));
            const subTokens = raw.split(/\s+/).filter(Boolean);
            if (subTokens.length === 1) {
                out.push({ text: subTokens[0], start: s, end: Math.min(maxDuration, Math.max(s + 0.04, e)) });
            } else {
                out.push(...distributeWordsAcrossSpan(subTokens, s, Math.min(maxDuration, Math.max(s + 0.1, e)), []));
            }
        }
        if (out.length > 0) return out;
    }

    // 3. Segments list (`data.segments`)
    if (Array.isArray(data.segments) && data.segments.length > 0) {
        for (const seg of data.segments) {
            if (Array.isArray(seg.words) && seg.words.length > 0) {
                for (const w of seg.words) {
                    const t = String(w.word ?? w.text ?? '').trim();
                    if (!t) continue;
                    const s = Number(w.start ?? 0);
                    const e = Number(w.end ?? (s + 0.22));
                    out.push({ text: t, start: s, end: Math.min(maxDuration, Math.max(s + 0.04, e)) });
                }
            } else {
                const tokens = String(seg.text || '').trim().split(/\s+/).filter(Boolean);
                if (tokens.length > 0) {
                    const s = Number(seg.start ?? 0);
                    const e = Number(seg.end ?? (s + 1.2));
                    out.push(...distributeWordsAcrossSpan(tokens, s, Math.min(maxDuration, Math.max(s + 0.15, e)), []));
                }
            }
        }
        if (out.length > 0) return out;
    }

    // 4. Plain text fallback
    if (typeof data.text === 'string' && data.text.trim()) {
        const tokens = data.text.trim().split(/\s+/).filter(Boolean);
        return distributeWordsAcrossSpan(tokens, 0.1, Math.max(1, maxDuration - 0.1), []);
    }

    return [];
}

function runWhisperInWorker(pcm16k, { language = 'auto', modelSize = 'tiny', onProgress, signal } = {}) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./whisper.worker.js', import.meta.url), { type: 'module' });
        const id = `wh-${Date.now()}`;
        const cleanup = () => {
            worker.terminate();
            signal?.removeEventListener('abort', onAbort);
        };
        const onAbort = () => {
            cleanup();
            const err = new Error('Transcription annulée.');
            err.name = 'AbortError';
            reject(err);
        };
        signal?.addEventListener('abort', onAbort);

        worker.onmessage = (e) => {
            const msg = e.data || {};
            if (msg.id !== id) return;
            if (msg.type === 'progress') {
                onProgress?.({ stage: msg.stage, progress: msg.progress });
            } else if (msg.type === 'done') {
                cleanup();
                resolve(msg.output);
            } else if (msg.type === 'error') {
                cleanup();
                reject(new Error(msg.message || 'Erreur du worker Whisper.'));
            }
        };
        worker.onerror = (e) => {
            cleanup();
            reject(new Error(e.message || 'Échec du worker Whisper.'));
        };

        const copy = pcm16k.slice();
        worker.postMessage({ type: 'transcribe', id, pcm16k: copy, language, modelSize }, [copy.buffer]);
    });
}

/**
 * Pipeline principal Auto-Captions :
 * Extrait le signal de la source choisie (`master`, piste spécifique, ou calque vidéo),
 * isole la voix si souhaité, et génère les sous-titres synchronisés mot-par-mot.
 */
export async function transcribeProjectAudioToCues({
    project,
    audioBuffers,
    sourceId = 'master',
    isolateVocals = true,
    language = 'auto',
    modelSize = 'tiny',
    densityId = 'reels3',
    rawLyricsHint = '',
    onProgress,
    signal,
} = {}) {
    const density = CAPTION_DENSITIES.find((d) => d.id === densityId) || CAPTION_DENSITIES[1];
    onProgress?.({ stage: 'Analyse et isolation de la piste vocale…', progress: 0.05 });

    let left = null;
    let right = null;
    let sr = EXPORT_SAMPLE_RATE;

    if (sourceId && sourceId !== 'master' && audioBuffers instanceof Map && audioBuffers.has(sourceId)) {
        const dec = audioBuffers.get(sourceId);
        left = dec.left;
        right = dec.right || dec.left;
        sr = dec.sampleRate || EXPORT_SAMPLE_RATE;
    } else {
        const mixed = await renderOfflineAudioMix(project, audioBuffers || new Map(), EXPORT_SAMPLE_RATE);
        if (sourceId && sourceId !== 'master' && mixed.byTrackPcm?.[sourceId]) {
            left = mixed.byTrackPcm[sourceId].left;
            right = mixed.byTrackPcm[sourceId].right;
            sr = mixed.sampleRate;
        } else {
            left = mixed.left;
            right = mixed.right;
            sr = mixed.sampleRate;
        }
    }

    if (!left || left.length === 0) {
        throw new Error('Aucun signal audio détecté. Ajoute une piste musicale ou active le son d’une vidéo d’abord.');
    }

    // Check that signal isn't pure digital silence
    let maxAmp = 0;
    for (let i = 0; i < left.length; i += 16) {
        const a = Math.max(Math.abs(left[i] || 0), Math.abs(right?.[i] || 0));
        if (a > maxAmp) maxAmp = a;
    }
    if (maxAmp < 1e-4) {
        throw new Error('La piste audio sélectionnée est silencieuse (vérifie que la piste n’est pas muette ou que le son de la vidéo est extrait/activé).');
    }

    // Mode A : Synchronisation Acoustique Forcée sur des paroles fournies (instantané, 100% hors-ligne)
    if (String(rawLyricsHint || '').trim().length > 0) {
        onProgress?.({ stage: 'Alignement syllabique sur la voix en cours…', progress: 0.55 });
        const cues = alignLyricsToVocalAudio(rawLyricsHint, left, right, sr, {
            maxWordsPerCue: density.maxWords,
            maxCharsPerCue: density.maxChars,
            isolateVocals,
            fallbackDuration: project?.loop || 16,
        });
        onProgress?.({ stage: 'Synchronisation terminée !', progress: 1 });
        return { cues, engine: 'forced-vocal-align' };
    }

    // Mode B : Reconnaissance Vocale IA (Whisper Local / WebGPU / SAPI)
    const mono16k = prepareVocalMono16k(left, right, sr, { isolateVocals });
    const durationSec = mono16k.length / WHISPER_SAMPLE_RATE;
    const desktop = typeof window !== 'undefined' ? window.kaonaCreateDesktop : null;

    // Tier 1 : Pont local Kaona Speech (Whisper GPU local)
    if (desktop?.transcribeAudio) {
        onProgress?.({ stage: 'Vérification du moteur local Kaona Flow…', progress: 0.12 });
        const wav16k = new Uint8Array(encodePcmToWavBuffer(mono16k, null, WHISPER_SAMPLE_RATE, { bitDepth: 16, mono: true }));
        const bridgeRes = await desktop.transcribeAudio({ wavBytes: wav16k, language, preferOfflineWindows: false }).catch(() => null);
        if (bridgeRes?.ok && bridgeRes.engine === 'kaona-speech' && bridgeRes.data) {
            const words = normalizeWhisperResultToWords(bridgeRes.data, durationSec);
            if (words.length > 0) {
                const cues = regroupWordsIntoCues(words, { maxWordsPerCue: density.maxWords, maxCharsPerCue: density.maxChars });
                onProgress?.({ stage: 'Transcription Kaona Flow terminée !', progress: 1 });
                return { cues, engine: 'kaona-speech' };
            }
        }
    }

    // Tier 2 : Worker IA embarqué Whisper (WebGPU / WASM)
    let whisperErr = null;
    if (typeof Worker !== 'undefined') {
        try {
            const output = await runWhisperInWorker(mono16k, { language, modelSize, onProgress, signal });
            const words = normalizeWhisperResultToWords(output, durationSec);
            if (words.length > 0) {
                const cues = regroupWordsIntoCues(words, { maxWordsPerCue: density.maxWords, maxCharsPerCue: density.maxChars });
                onProgress?.({ stage: 'Transcription IA Whisper terminée !', progress: 1 });
                return { cues, engine: `whisper-${modelSize}` };
            }
        } catch (err) {
            if (err?.name === 'AbortError') throw err;
            whisperErr = err;
        }
    }

    // Tier 3 : Fallback hors-ligne Windows System.Speech
    if (desktop?.transcribeAudio) {
        onProgress?.({ stage: 'Essai du moteur vocal hors-ligne Windows…', progress: 0.72 });
        const wav16k = new Uint8Array(encodePcmToWavBuffer(mono16k, null, WHISPER_SAMPLE_RATE, { bitDepth: 16, mono: true }));
        const winRes = await desktop.transcribeAudio({ wavBytes: wav16k, language, preferOfflineWindows: true }).catch(() => null);
        if (winRes?.ok && winRes.data) {
            const words = normalizeWhisperResultToWords(winRes.data, durationSec);
            if (words.length > 0) {
                const cues = regroupWordsIntoCues(words, { maxWordsPerCue: density.maxWords, maxCharsPerCue: density.maxChars });
                onProgress?.({ stage: 'Transcription hors-ligne terminée !', progress: 1 });
                return { cues, engine: 'windows-sapi' };
            }
        }
    }

    throw new Error(
        whisperErr?.message
        || 'Aucune parole intelligible détectée sur cet extrait (astuce : colle les paroles dans l’onglet « Texte → Voix » pour forcer l’alignement sur du chant !).',
    );
}
