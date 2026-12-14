// Kaona Create v1.8.0 — Seamless Loop Forger ("Forgeur de Boucles Parfaites")
// & "Trouver le meilleur raccord" (Spotify Canvas 3–8 s & boucles infinies /visuals).
//
// Deux moteurs complémentaires :
//   1. `findLoopEnd` (rapide, rétrocompatible) : garde `inP` fixe et cherche la meilleure fin `outP`.
//   2. `forgeSeamlessLoop` (Forgeur 2D complet) : décode le rush en vignettes RVB + mouvement
//      et recherche simultanément le meilleur couple `(in, out)` selon un format cible
//      (ex: Spotify Canvas 3–8 s, Boucle courte 2–5 s, Boucle cinéma 5–12 s, ou libre),
//      en évaluant à la fois la similarité chromatique/luminance ET la continuité du vecteur
//      de vitesse sur toute la fenêtre de fondu/morphing Optical Flow.

const RATE = 12; // images comparées par seconde de rush
const W = 48;
const H = 27;

export const LOOP_FORGER_PRESETS = [
    {
        id: 'spotifyCanvas',
        label: 'Spotify Canvas (3 s – 8 s · 9:16)',
        minLoopSec: 3.0,
        maxLoopSec: 8.0,
        recommendedFade: 0.65,
        aspectHint: '9:16',
    },
    {
        id: 'hypnoticShort',
        label: 'Boucle Courte Hypnotique (2 s – 5 s)',
        minLoopSec: 2.0,
        maxLoopSec: 5.0,
        recommendedFade: 0.5,
        aspectHint: null,
    },
    {
        id: 'cinematicMedium',
        label: 'Boucle Cinéma Fluide (5 s – 12 s)',
        minLoopSec: 5.0,
        maxLoopSec: 12.0,
        recommendedFade: 0.85,
        aspectHint: null,
    },
    {
        id: 'ambientLong',
        label: 'Boucle Longue Atmosphérique (10 s – 24 s)',
        minLoopSec: 10.0,
        maxLoopSec: 24.0,
        recommendedFade: 1.2,
        aspectHint: null,
    },
    {
        id: 'fullFree',
        label: 'Tout le rush (Meilleur couple Début/Fin libre)',
        minLoopSec: 2.5,
        maxLoopSec: 60.0,
        recommendedFade: 0.8,
        aspectHint: null,
    },
];

function lumaOf(canvas) {
    const data = canvas.getContext('2d').getImageData(0, 0, W, H).data;
    const out = new Float32Array(W * H);
    for (let i = 0; i < out.length; i++) {
        out[i] = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
    }
    return out;
}

function rgbNormalizedOf(canvas, w = W, h = H) {
    const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    const pixels = w * h;
    const out = new Float32Array(pixels * 3);
    for (let i = 0; i < pixels; i++) {
        const s = i * 4;
        const d = i * 3;
        out[d] = data[s] / 255;
        out[d + 1] = data[s + 1] / 255;
        out[d + 2] = data[s + 2] / 255;
    }
    return out;
}

function distance(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s / a.length / 255;
}

/**
 * Construit un descripteur grossier à 16 composantes (grille 2×2 RVB + mouvement 2×2)
 * permettant de pré-filtrer des centaines de milliers de couples `(in, out)` en < 10 ms.
 */
export function buildCoarseFrameDescriptors(rgbFrames, w = W, h = H) {
    const n = rgbFrames.length;
    const stride = 16;
    const out = new Float32Array(n * stride);
    const halfX = Math.max(1, Math.floor(w / 2));
    const halfY = Math.max(1, Math.floor(h / 2));

    for (let idx = 0; idx < n; idx++) {
        const f = rgbFrames[idx];
        const prev = idx > 0 ? rgbFrames[idx - 1] : f;
        const base = idx * stride;
        if (!f) continue;

        const counts = [0, 0, 0, 0];
        for (let y = 0; y < h; y++) {
            const qy = y < halfY ? 0 : 2;
            for (let x = 0; x < w; x++) {
                const q = qy + (x < halfX ? 0 : 1);
                const p = (y * w + x) * 3;
                const r = f[p];
                const g = f[p + 1];
                const b = f[p + 2];
                out[base + q * 3] += r;
                out[base + q * 3 + 1] += g;
                out[base + q * 3 + 2] += b;
                if (prev) {
                    const lumCur = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                    const lumPrev = 0.2126 * prev[p] + 0.7152 * prev[p + 1] + 0.0722 * prev[p + 2];
                    out[base + 12 + q] += (lumCur - lumPrev) * 3.5;
                }
                counts[q] += 1;
            }
        }
        for (let q = 0; q < 4; q++) {
            const inv = 1 / Math.max(1, counts[q]);
            out[base + q * 3] *= inv;
            out[base + q * 3 + 1] *= inv;
            out[base + q * 3 + 2] *= inv;
            out[base + 12 + q] *= inv;
        }
    }
    return out;
}

/**
 * Convertit un score d'erreur [0..1] en pourcentage de fluidité lisible [0..100 %].
 */
export function mismatchToMatchPct(mismatch) {
    if (!Number.isFinite(mismatch) || mismatch < 0) return 0;
    return Math.max(1, Math.min(100, Math.round(100 * Math.exp(-mismatch * 5.0))));
}

/**
 * Évalue précisément la discontinuité visuelle ET cinétique entre la fenêtre de début
 * `[startIdx .. startIdx + fadeFrames]` et la fenêtre de fin `[endIdx - fadeFrames .. endIdx]`.
 * Plus le score retourné est proche de 0, plus la boucle est invisible.
 */
export function scoreLoopPair(rgbFrames, startIdx, endIdx, fadeFrames = 6) {
    const f = Math.max(1, Math.round(fadeFrames));
    if (startIdx < 0 || endIdx >= rgbFrames.length || endIdx - startIdx <= f) {
        return Infinity;
    }
    let totalErr = 0;
    let validPairs = 0;

    for (let j = 0; j <= f; j++) {
        const idxA = startIdx + j;
        const idxB = endIdx - f + j;
        const frameA = rgbFrames[idxA];
        const frameB = rgbFrames[idxB];
        if (!frameA || !frameB || frameA.length !== frameB.length) continue;

        const prevA = idxA > 0 && rgbFrames[idxA - 1] ? rgbFrames[idxA - 1] : frameA;
        const prevB = idxB > 0 && rgbFrames[idxB - 1] ? rgbFrames[idxB - 1] : frameB;

        let colorDiff = 0;
        let velDiff = 0;
        const len = frameA.length;
        for (let k = 0; k < len; k += 3) {
            const dr = Math.abs(frameA[k] - frameB[k]);
            const dg = Math.abs(frameA[k + 1] - frameB[k + 1]);
            const db = Math.abs(frameA[k + 2] - frameB[k + 2]);
            colorDiff += 0.28 * dr + 0.54 * dg + 0.18 * db;

            const vA = (frameA[k + 1] - prevA[k + 1]);
            const vB = (frameB[k + 1] - prevB[k + 1]);
            velDiff += Math.abs(vA - vB);
        }
        const nPix = len / 3;
        // Pondération plus forte au milieu du fondu (là où les deux têtes sont à 50 % / 50 %)
        const u = j / Math.max(1, f);
        const bell = 0.55 + 0.9 * Math.sin(u * Math.PI);
        const frameScore = ((colorDiff / nPix) * 0.72 + (velDiff / nPix) * 0.85 * 0.28) * bell;
        totalErr += frameScore;
        validPairs += bell;
    }

    return validPairs > 0 ? totalErr / validPairs : Infinity;
}

/**
 * Algorithme pur de recherche 2D Coarse-to-Fine des meilleurs couples `(in, out)`
 * dans une séquence de vignettes RVB normalisées (`Float32Array[]`).
 * Testable directement sous Node sans navigateur ni WebCodecs.
 */
export function findBestLoopPairsFromFrames(rgbFrames, {
    rate = RATE,
    timeOrigin = 0,
    minLoopSec = 3.0,
    maxLoopSec = 8.0,
    fadeSec = 0.65,
    maxCandidates = 4,
    w = W,
    h = H,
} = {}) {
    const n = Array.isArray(rgbFrames) ? rgbFrames.length : 0;
    if (n < 6) return [];

    const clipDur = (n - 1) / rate;
    const clampedFade = Math.max(0.12, Math.min(fadeSec, clipDur * 0.35));
    const fFrames = Math.max(2, Math.round(clampedFade * rate));

    // En mode 'crossfade', une passe complète dure `(out - in) - fade`.
    // Pour obtenir une boucle finale de durée `L` dans [minLoopSec, maxLoopSec],
    // la section `(out - in)` doit mesurer `L + fade` !
    const minSectionFrames = Math.max(
        fFrames * 2 + 2,
        Math.round((Math.max(0.5, minLoopSec) + clampedFade) * rate),
    );
    const maxSectionFrames = Math.min(
        n - 1,
        Math.max(minSectionFrames, Math.round((Math.max(minLoopSec, maxLoopSec) + clampedFade) * rate)),
    );

    if (minSectionFrames >= n) {
        // Rush plus court que la cible minimale : utiliser presque tout le rush et affiner les bords
        const fallbackFade = Math.min(clampedFade, clipDur * 0.25);
        const ff = Math.max(1, Math.round(fallbackFade * rate));
        const m = scoreLoopPair(rgbFrames, 0, n - 1, ff);
        const secLen = (n - 1) / rate;
        const loopDur = Math.max(0.2, secLen - fallbackFade);
        const matchPct = mismatchToMatchPct(m);
        return [{
            in: Number(timeOrigin.toFixed(3)),
            out: Number((timeOrigin + secLen).toFixed(3)),
            sectionLength: Number(secLen.toFixed(3)),
            loopDuration: Number(loopDur.toFixed(3)),
            fade: Number(fallbackFade.toFixed(3)),
            mismatch: Number.isFinite(m) ? Number(m.toFixed(5)) : 0.25,
            matchPct,
            quality: matchPct >= 88 ? 'excellent' : matchPct >= 72 ? 'good' : 'morph',
        }];
    }

    const desc = buildCoarseFrameDescriptors(rgbFrames, w, h);
    const stride = 16;

    const coarsePairErr = (sIdx, eIdx) => {
        // Compare début, milieu et fin de la zone de recouvrement sur le descripteur 16D
        const half = Math.floor(fFrames / 2);
        const offsets = [0, half, fFrames];
        let sum = 0;
        for (let oi = 0; oi < 3; oi++) {
            const j = offsets[oi];
            const bA = (sIdx + j) * stride;
            const bB = (eIdx - fFrames + j) * stride;
            let d = 0;
            for (let k = 0; k < 12; k++) d += Math.abs(desc[bA + k] - desc[bB + k]);
            let dv = 0;
            for (let k = 12; k < 16; k++) dv += Math.abs(desc[bA + k] - desc[bB + k]);
            sum += (d / 12) * 0.72 + (dv / 4) * 0.28;
        }
        return sum / 3;
    };

    // Étape 1 : Balayage grossier exhaustif (pas de 1 ou 2 frames selon la durée)
    const step = n > 900 ? 2 : 1;
    const coarsePool = [];
    const maxPool = 32;
    const minSepFrames = Math.max(4, Math.round(rate * 0.65));

    for (let s = 0; s + minSectionFrames < n; s += step) {
        const eMax = Math.min(n - 1, s + maxSectionFrames);
        for (let e = s + minSectionFrames; e <= eMax; e += step) {
            const cScore = coarsePairErr(s, e);
            if (coarsePool.length < maxPool || cScore < coarsePool[coarsePool.length - 1].cScore) {
                const nearIdx = coarsePool.findIndex(
                    (p) => Math.abs(p.s - s) < minSepFrames && Math.abs(p.e - e) < minSepFrames,
                );
                if (nearIdx >= 0) {
                    if (cScore < coarsePool[nearIdx].cScore) {
                        coarsePool[nearIdx] = { s, e, cScore };
                        coarsePool.sort((a, b) => a.cScore - b.cScore);
                    }
                } else {
                    coarsePool.push({ s, e, cScore });
                    coarsePool.sort((a, b) => a.cScore - b.cScore);
                    if (coarsePool.length > maxPool) coarsePool.pop();
                }
            }
        }
    }

    // Étape 2 : Affinage local haute précision sur les vignettes RVB complètes
    const refined = [];
    const radius = step > 1 ? 2 : 1;
    for (const cand of coarsePool) {
        let bestLocal = { s: cand.s, e: cand.e, m: Infinity };
        for (let ds = -radius; ds <= radius; ds++) {
            const s = cand.s + ds;
            if (s < 0) continue;
            for (let de = -radius; de <= radius; de++) {
                const e = cand.e + de;
                const span = e - s;
                if (e >= n || span < minSectionFrames || span > maxSectionFrames) continue;
                const m = scoreLoopPair(rgbFrames, s, e, fFrames);
                if (m < bestLocal.m) {
                    bestLocal = { s, e, m };
                }
            }
        }
        if (Number.isFinite(bestLocal.m)) {
            refined.push(bestLocal);
        }
    }

    refined.sort((a, b) => a.m - b.m);

    // Déduplication finale pour proposer des options distinctes à l'utilisateur
    const distinctSep = Math.max(6, Math.round(rate * 0.9));
    const picked = [];
    for (const r of refined) {
        const tooClose = picked.some(
            (p) => Math.abs(p.s - r.s) < distinctSep && Math.abs(p.e - r.e) < distinctSep,
        );
        if (!tooClose) {
            picked.push(r);
            if (picked.length >= maxCandidates) break;
        }
    }

    return picked.map((item, rank) => {
        const inSec = timeOrigin + item.s / rate;
        const outSec = timeOrigin + item.e / rate;
        const sectionLength = outSec - inSec;
        const effectiveFade = Math.min(clampedFade, sectionLength * 0.45);
        const loopDuration = Math.max(0.1, sectionLength - effectiveFade);
        const matchPct = mismatchToMatchPct(item.m);
        return {
            rank: rank + 1,
            in: Number(inSec.toFixed(3)),
            out: Number(outSec.toFixed(3)),
            sectionLength: Number(sectionLength.toFixed(3)),
            loopDuration: Number(loopDuration.toFixed(3)),
            fade: Number(effectiveFade.toFixed(3)),
            mismatch: Number(item.m.toFixed(5)),
            matchPct,
            quality: matchPct >= 88 ? 'excellent' : matchPct >= 72 ? 'good' : 'morph',
        };
    });
}

/**
 * Analyse un fichier vidéo complet avec `mediabunny` pour forger les meilleures
 * boucles sans couture possibles (`Spotify Canvas 3–8 s` ou durée personnalisée).
 */
export async function forgeSeamlessLoop(file, {
    presetId = 'spotifyCanvas',
    minLoopSec = null,
    maxLoopSec = null,
    fadeSec = null,
    maxAnalyzeDurationSec = 90,
    onProgress,
} = {}) {
    const preset = LOOP_FORGER_PRESETS.find((p) => p.id === presetId) || LOOP_FORGER_PRESETS[0];
    const targetMin = Number.isFinite(Number(minLoopSec)) && Number(minLoopSec) > 0
        ? Number(minLoopSec)
        : preset.minLoopSec;
    const targetMax = Number.isFinite(Number(maxLoopSec)) && Number(maxLoopSec) >= targetMin
        ? Number(maxLoopSec)
        : Math.max(targetMin + 0.5, preset.maxLoopSec);
    const targetFade = Number.isFinite(Number(fadeSec)) && Number(fadeSec) > 0.05
        ? Number(fadeSec)
        : preset.recommendedFade;

    const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny');
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
        const track = await input.getPrimaryVideoTrack();
        if (!track || !(await track.canDecode())) {
            throw new Error('Ce navigateur ne sait pas décoder cette vidéo.');
        }
        const first = await track.getFirstTimestamp();
        const rawDuration = (await track.computeDuration()) - first;
        const analyzeEnd = Math.min(rawDuration, Math.max(10, maxAnalyzeDurationSec));
        if (!(analyzeEnd > 0.6)) {
            throw new Error('Vidéo trop courte pour forger une boucle.');
        }

        const times = [];
        for (let t = 0; t < analyzeEnd - 1 / 120; t += 1 / RATE) {
            times.push(first + t);
        }
        const sink = new CanvasSink(track, { width: W, height: H, fit: 'fill', poolSize: 0 });
        const rgbFrames = [];
        for await (const wrapped of sink.canvasesAtTimestamps(times)) {
            rgbFrames.push(wrapped ? rgbNormalizedOf(wrapped.canvas, W, H) : null);
            if (rgbFrames.length % 6 === 0) {
                onProgress?.(Math.min(0.92, (rgbFrames.length / Math.max(1, times.length)) * 0.92));
            }
        }

        const candidates = findBestLoopPairsFromFrames(rgbFrames, {
            rate: RATE,
            timeOrigin: 0,
            minLoopSec: targetMin,
            maxLoopSec: targetMax,
            fadeSec: targetFade,
            maxCandidates: 4,
            w: W,
            h: H,
        });
        onProgress?.(1);

        if (!candidates.length) {
            throw new Error('Aucun raccord exploitable trouvé sur cette plage.');
        }
        return {
            duration: Number(rawDuration.toFixed(3)),
            analyzedDuration: Number(analyzeEnd.toFixed(3)),
            presetId: preset.id,
            candidates,
            best: candidates[0],
        };
    } finally {
        input.dispose();
    }
}

/**
 * Applique en 1 clic une boucle forgée sur un projet Kaona Create :
 *   - configure `in`, `out`, `mode: 'crossfade'`, `fade`, `fitLoop: true`, `offset: 0`, `speed: 1`,
 *   - active `loopMorph: true` (interpolation Optical Flow GPU bidirectionnelle sur la couture de boucle),
 *   - synchronise `project.loop` sur la période exacte `loopDuration` pour zéro saut d'image à `0:00`,
 *   - adoucit optionnellement les extrémités des clips audio (`cos` anti-clic).
 */
export function applyForgedLoopToProject(project, layerId, candidate, {
    syncProjectLoop = true,
    enableOpticalFlowMorph = true,
    setSpotifyCanvasAspect = false,
    smoothAudioLoop = true,
} = {}) {
    if (!project || !candidate) return project;
    const forgedLoop = Math.max(0.5, Number(candidate.loopDuration) || 6);
    const nextLoop = syncProjectLoop ? Number(forgedLoop.toFixed(3)) : project.loop;

    const nextLayers = (project.layers || []).map((l) => {
        if (!l || l.id !== layerId) return l;
        const updated = {
            ...l,
            in: candidate.in,
            out: candidate.out,
            mode: 'crossfade',
            fade: candidate.fade,
            speed: 1,
            reverse: false,
            offset: 0,
            fitLoop: true,
            loopMorph: Boolean(enableOpticalFlowMorph),
            opticalFlowStrength: l.opticalFlowStrength ?? 0.85,
        };
        // Réaligner la plage NLE si le calque avait été découpé/rogné sur l'ancienne durée
        delete updated.segments;
        delete updated.timelineStart;
        delete updated.timelineEnd;
        return updated;
    });

    let nextAudioTracks = project.audioTracks;
    if (smoothAudioLoop && Array.isArray(project.audioTracks)) {
        nextAudioTracks = project.audioTracks.map((tr) => {
            if (!tr || !Array.isArray(tr.clips)) return tr;
            return {
                ...tr,
                clips: tr.clips.map((cl) => {
                    if (!cl) return cl;
                    const clampedEnd = syncProjectLoop ? Math.min(nextLoop, Number(cl.end) || nextLoop) : cl.end;
                    const span = Math.max(0.1, clampedEnd - (Number(cl.start) || 0));
                    const minMicroFade = Math.min(0.08, span * 0.15);
                    return {
                        ...cl,
                        end: Number(clampedEnd.toFixed(4)),
                        fadeInSec: Math.max(Number(cl.fadeInSec) || 0, Number(minMicroFade.toFixed(3))),
                        fadeOutSec: Math.max(Number(cl.fadeOutSec) || 0, Number(minMicroFade.toFixed(3))),
                        fadeCurve: cl.fadeCurve || 'cos',
                    };
                }),
            };
        });
    }

    return {
        ...project,
        loop: nextLoop,
        aspect: setSpotifyCanvasAspect ? '9:16' : project.aspect,
        layers: nextLayers,
        audioTracks: nextAudioTracks,
    };
}

/**
 * Searches the end of a section starting at `inP` (seconds) in `file`, for a
 * fade of `fade` seconds (0: a cut). Resolves to { out, score, before }:
 * the best end, its mismatch (0: identical pictures, 1: opposite), and the
 * mismatch of the current end `outP`. onProgress(0..1) while decoding.
 */
export async function findLoopEnd(file, { inP, outP, fade, onProgress }) {
    const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny');
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
        const track = await input.getPrimaryVideoTrack();
        if (!track || !(await track.canDecode())) throw new Error('ce navigateur ne sait pas décoder cette vidéo');
        const first = await track.getFirstTimestamp();
        const end = (await track.computeDuration()) - first;
        const times = [];
        for (let t = inP; t < end - 1 / 120; t += 1 / RATE) times.push(first + t);
        const sink = new CanvasSink(track, { width: W, height: H, fit: 'fill', poolSize: 0 });
        const frames = [];
        for await (const wrapped of sink.canvasesAtTimestamps(times)) {
            frames.push(wrapped ? lumaOf(wrapped.canvas) : null);
            if (frames.length % 6 === 0) onProgress?.(frames.length / times.length);
        }

        // Frame j of the start against frame o - f + j of the candidate end.
        const f = Math.max(2, Math.round(fade * RATE));
        const mismatch = (o) => {
            let s = 0;
            let n = 0;
            for (let j = 0; j <= f; j++) {
                const a = frames[o - f + j];
                const b = frames[j];
                if (a && b) {
                    s += distance(a, b);
                    n++;
                }
            }
            return n ? s / n : Infinity;
        };
        const last = frames.length - 1;
        const current = Math.min(last, Math.round((outP - inP) * RATE));
        const shortest = Math.max(f, Math.ceil(Math.max(2 * fade, 1.5) * RATE), Math.round(0.75 * current));
        let best = null;
        for (let o = shortest; o <= last; o++) {
            const m = mismatch(o);
            if (!best || m < best.m) best = { o, m };
        }
        if (!best) throw new Error('section trop courte pour chercher un raccord');
        return { out: inP + best.o / RATE, score: best.m, before: current >= shortest ? mismatch(current) : null };
    } finally {
        input.dispose();
    }
}
