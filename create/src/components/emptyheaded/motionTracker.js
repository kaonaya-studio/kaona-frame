// Kaona Create v1.8.0 — Point Motion Tracker, Optical Stabilizer & Inverse Handheld Camera Shake
// 1. Point Motion Tracker: Coarse-to-fine ZNCC/SAD + 2D Parabolic Sub-Pixel Feature Tracking
// 2. Optical Stabilization: Gaussian Trajectory Smoothing + Tripod Lock + Borderless Auto-Zoom
// 3. Match-Move Parenting: Lock any text/3D/visual layer onto a tracked feature trajectory
// 4. Inverse Stabilization (Camera Shake OFX): 6 Authentic Handheld Presets + Loop-Seamless Synthesis

export const HANDHELD_SHAKE_PRESETS = [
    {
        id: 'doc16mm',
        label: 'Caméra Épaule 16mm Documentaire',
        intensity: 0.55,
        speed: 0.95,
        panAmp: 0.036,
        tiltAmp: 0.028,
        rollAmp: 1.35,
        zoomAmp: 0.015,
        audioReact: 0.15,
        autoZoomBorder: true,
    },
    {
        id: 'steadicam35mm',
        label: 'Steadicam 35mm Cinéma Flottant',
        intensity: 0.45,
        speed: 0.42,
        panAmp: 0.045,
        tiltAmp: 0.032,
        rollAmp: 0.85,
        zoomAmp: 0.012,
        audioReact: 0.0,
        autoZoomBorder: true,
    },
    {
        id: 'newsHandheld',
        label: 'Reportage Nerveux / Poing Vivant',
        intensity: 0.85,
        speed: 1.65,
        panAmp: 0.056,
        tiltAmp: 0.048,
        rollAmp: 2.6,
        zoomAmp: 0.028,
        audioReact: 0.2,
        autoZoomBorder: true,
    },
    {
        id: 'actionCam',
        label: 'Action Cam / Course Intense',
        intensity: 1.15,
        speed: 2.35,
        panAmp: 0.078,
        tiltAmp: 0.068,
        rollAmp: 4.2,
        zoomAmp: 0.042,
        audioReact: 0.35,
        autoZoomBorder: true,
    },
    {
        id: 'breathSubtle',
        label: 'Respiration Humaine Subtile',
        intensity: 0.3,
        speed: 0.32,
        panAmp: 0.016,
        tiltAmp: 0.022,
        rollAmp: 0.45,
        zoomAmp: 0.008,
        audioReact: 0.0,
        autoZoomBorder: true,
    },
    {
        id: 'bassQuake',
        label: 'Impact Basses & Club Handheld',
        intensity: 0.78,
        speed: 1.35,
        panAmp: 0.042,
        tiltAmp: 0.042,
        rollAmp: 2.1,
        zoomAmp: 0.038,
        audioReact: 0.85,
        autoZoomBorder: true,
    },
];

export const DEFAULT_HANDHELD_SHAKE = Object.freeze({
    enabled: false,
    preset: 'doc16mm',
    intensity: 0.55,      // Motion Scale (0..2.5)
    speed: 0.95,          // Speed Scale (0.1..4.0)
    panAmp: 0.036,        // Horizontal sway
    tiltAmp: 0.028,       // Vertical sway
    rollAmp: 1.35,        // Dutch tilt degrees
    zoomAmp: 0.015,       // Focal breathing
    audioReact: 0.15,     // Bass impact coupling
    autoZoomBorder: true, // Crop blanking edges automatically
    seed: 17,
});

export const DEFAULT_STABILIZE_CONFIG = Object.freeze({
    enabled: false,
    smoothness: 0.65,     // 0 = raw, 1 = ultra-smooth cinematic glide
    strength: 1.0,        // 0..1 stabilization blend
    tripodLock: false,    // Camera Lock (zeroes low-frequency pan/tilt completely)
    autoZoom: true,       // Automatic borderless zoom so edges never show black bars
});

export function normalizeHandheldShake(cfg) {
    const c = cfg && typeof cfg === 'object' ? cfg : {};
    const preset = HANDHELD_SHAKE_PRESETS.some((p) => p.id === c.preset) ? c.preset : 'doc16mm';
    return {
        enabled: Boolean(c.enabled),
        preset,
        intensity: Math.max(0, Math.min(2.5, Number(c.intensity ?? 0.55))),
        speed: Math.max(0.1, Math.min(4.0, Number(c.speed ?? 0.95))),
        panAmp: Math.max(0, Math.min(0.25, Number(c.panAmp ?? 0.036))),
        tiltAmp: Math.max(0, Math.min(0.25, Number(c.tiltAmp ?? 0.028))),
        rollAmp: Math.max(0, Math.min(18, Number(c.rollAmp ?? 1.35))),
        zoomAmp: Math.max(0, Math.min(0.25, Number(c.zoomAmp ?? 0.015))),
        audioReact: Math.max(0, Math.min(2.0, Number(c.audioReact ?? 0.15))),
        autoZoomBorder: c.autoZoomBorder !== false,
        seed: Number.isFinite(Number(c.seed)) ? Number(c.seed) : 17,
    };
}

export function applyHandheldPreset(currentCfg, presetId) {
    const found = HANDHELD_SHAKE_PRESETS.find((p) => p.id === presetId) || HANDHELD_SHAKE_PRESETS[0];
    return normalizeHandheldShake({
        ...(currentCfg || {}),
        enabled: true,
        preset: found.id,
        intensity: found.intensity,
        speed: found.speed,
        panAmp: found.panAmp,
        tiltAmp: found.tiltAmp,
        rollAmp: found.rollAmp,
        zoomAmp: found.zoomAmp,
        audioReact: found.audioReact,
        autoZoomBorder: found.autoZoomBorder,
    });
}

export function normalizeStabilizeConfig(cfg) {
    const c = cfg && typeof cfg === 'object' ? cfg : {};
    return {
        enabled: Boolean(c.enabled),
        smoothness: Math.max(0, Math.min(1, Number(c.smoothness ?? 0.65))),
        strength: Math.max(0, Math.min(1, Number(c.strength ?? 1.0))),
        tripodLock: Boolean(c.tripodLock),
        autoZoom: c.autoZoom !== false,
    };
}

/**
 * Synthesizes realistic handheld camera operator motion
 * (low-frequency shoulder sway + mid-frequency wrist correction + micro-tremor)
 * using loop-periodic integer harmonics so exported video loops remain 100% seamless!
 */
export function evaluateHandheldCameraShake(cfg, t = 0, loop = 12, audioBands = null) {
    const h = normalizeHandheldShake(cfg);
    if (!h.enabled || h.intensity <= 1e-4) {
        return { dx: 0, dy: 0, dRot: 0, scaleMul: 1 };
    }

    const safeLoop = Math.max(0.5, Number(loop) || 12);
    // Base integer cycles per loop so f(0) === f(loop) identically!
    const baseCycles = Math.max(1, Math.round((safeLoop * 0.42 * h.speed)));
    const w0 = (2 * Math.PI * baseCycles) / safeLoop;
    const s = h.seed * 1.371;

    const bassVal = Number(audioBands?.bass || 0) * 0.7 + Number(audioBands?.sub || 0) * 0.5;
    const audioBoost = 1.0 + h.audioReact * bassVal * 1.35;
    const amp = h.intensity * audioBoost;

    // Multi-harmonic organic camera operator drift + micro-jitter
    const swayX = 0.54 * Math.sin(w0 * t + s)
        + 0.28 * Math.sin(2 * w0 * t + s * 2.3 + 1.1)
        + 0.13 * Math.cos(5 * w0 * t + s * 3.7)
        + 0.05 * Math.sin(11 * w0 * t + s * 5.1);

    const swayY = 0.52 * Math.cos(w0 * t + s * 1.7 + 0.6)
        + 0.30 * Math.sin(3 * w0 * t + s * 2.9 + 2.2)
        + 0.12 * Math.sin(7 * w0 * t + s * 4.1)
        + 0.06 * Math.cos(13 * w0 * t + s * 6.3);

    const swayRoll = 0.60 * Math.sin(w0 * t + s * 0.9 + 2.4)
        + 0.27 * Math.cos(2 * w0 * t + s * 3.1)
        + 0.13 * Math.sin(6 * w0 * t + s * 4.7);

    const swayZoom = 0.65 * Math.sin(w0 * t + s * 2.1 + 0.4)
        + 0.35 * Math.cos(3 * w0 * t + s * 1.3);

    const dx = swayX * h.panAmp * amp * 2.0;
    const dy = swayY * h.tiltAmp * amp * 2.0;
    const dRot = swayRoll * h.rollAmp * amp;

    // Automatic border blanking compensation
    let baseZoom = 1.0;
    if (h.autoZoomBorder) {
        const maxPanShift = (h.panAmp + h.tiltAmp) * h.intensity * (1 + h.audioReact * 0.6) * 1.85;
        const maxRotShift = (Math.abs(h.rollAmp) * h.intensity * Math.PI) / 180 * 0.95;
        baseZoom = 1.0 + Math.min(0.45, maxPanShift + maxRotShift + h.zoomAmp * h.intensity * 0.7);
    }
    const scaleMul = Math.max(0.5, baseZoom + swayZoom * h.zoomAmp * amp);

    return { dx, dy, dRot, scaleMul };
}

// ============================================================================
// Point Motion Tracker (Sub-Pixel ZNCC / SAD Template Matcher)
// ============================================================================

export function rgbaToGrayFloat(rgba, width, height) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const gray = new Float32Array(w * h);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
        gray[i] = 0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2];
    }
    return gray;
}

function sampleGrayBilinear(gray, w, h, fx, fy) {
    const cx = Math.max(0, Math.min(w - 1, fx));
    const cy = Math.max(0, Math.min(h - 1, fy));
    const x0 = Math.floor(cx);
    const y0 = Math.floor(cy);
    const x1 = Math.min(w - 1, x0 + 1);
    const y1 = Math.min(h - 1, y0 + 1);
    const tx = cx - x0;
    const ty = cy - y0;
    const top = gray[y0 * w + x0] * (1 - tx) + gray[y0 * w + x1] * tx;
    const bot = gray[y1 * w + x0] * (1 - tx) + gray[y1 * w + x1] * tx;
    return top * (1 - ty) + bot * ty;
}

export function extractNormalizedPatch(gray, w, h, cx, cy, patchRadius = 7) {
    const side = patchRadius * 2 + 1;
    const patch = new Float32Array(side * side);
    let sum = 0;
    let k = 0;
    for (let dy = -patchRadius; dy <= patchRadius; dy++) {
        for (let dx = -patchRadius; dx <= patchRadius; dx++) {
            const v = sampleGrayBilinear(gray, w, h, cx + dx, cy + dy);
            patch[k++] = v;
            sum += v;
        }
    }
    const mean = sum / patch.length;
    let sq = 0;
    for (let i = 0; i < patch.length; i++) {
        patch[i] -= mean;
        sq += patch[i] * patch[i];
    }
    const invStd = 1.0 / Math.max(4.0, Math.sqrt(sq));
    for (let i = 0; i < patch.length; i++) {
        patch[i] *= invStd;
    }
    return patch;
}

function patchErrorScore(gray, w, h, cx, cy, patchRadius, prevPatch, refPatch) {
    const side = patchRadius * 2 + 1;
    const n = side * side;
    let sum = 0;
    const cand = new Float32Array(n);
    let k = 0;
    for (let dy = -patchRadius; dy <= patchRadius; dy++) {
        const py = cy + dy;
        for (let dx = -patchRadius; dx <= patchRadius; dx++) {
            const v = sampleGrayBilinear(gray, w, h, cx + dx, py);
            cand[k++] = v;
            sum += v;
        }
    }
    const mean = sum / n;
    let sq = 0;
    for (let i = 0; i < n; i++) {
        cand[i] -= mean;
        sq += cand[i] * cand[i];
    }
    const invStd = 1.0 / Math.max(4.0, Math.sqrt(sq));
    let errPrev = 0;
    let errRef = 0;
    for (let i = 0; i < n; i++) {
        const cn = cand[i] * invStd;
        const dp = cn - prevPatch[i];
        errPrev += dp * dp;
        if (refPatch) {
            const dr = cn - refPatch[i];
            errRef += dr * dr;
        }
    }
    return refPatch ? errPrev * 0.68 + errRef * 0.32 : errPrev;
}

/**
 * Tracks a 2D point `(prevPt.x, prevPt.y)` (in pixel coordinates `[0..w)×[0..h)`)
 * from `prevGray` to `currGray` with coarse-to-fine ZNCC search + 2D parabolic sub-pixel refinement!
 */
export function trackPointBetweenFrames(
    prevGray,
    currGray,
    width,
    height,
    prevPt,
    refPatch = null,
    options = {},
) {
    const w = Math.max(16, Math.round(width));
    const h = Math.max(16, Math.round(height));
    const patchRadius = Math.max(3, Math.round(options.patchRadius ?? 7));
    const searchRadius = Math.max(4, Math.round(options.searchRadius ?? 22));
    const margin = patchRadius + 1;

    const startX = Math.max(margin, Math.min(w - 1 - margin, Number(prevPt?.x ?? w * 0.5)));
    const startY = Math.max(margin, Math.min(h - 1 - margin, Number(prevPt?.y ?? h * 0.5)));
    const prevPatch = extractNormalizedPatch(prevGray, w, h, startX, startY, patchRadius);

    // Stage 1: Coarse search (step = 2 px)
    let bestX = startX;
    let bestY = startY;
    let bestErr = patchErrorScore(currGray, w, h, startX, startY, patchRadius, prevPatch, refPatch);

    for (let dy = -searchRadius; dy <= searchRadius; dy += 2) {
        const cy = startY + dy;
        if (cy < margin || cy > h - 1 - margin) continue;
        for (let dx = -searchRadius; dx <= searchRadius; dx += 2) {
            const cx = startX + dx;
            if (cx < margin || cx > w - 1 - margin) continue;
            const err = patchErrorScore(currGray, w, h, cx, cy, patchRadius, prevPatch, refPatch);
            if (err < bestErr) {
                bestErr = err;
                bestX = cx;
                bestY = cy;
            }
        }
    }

    // Stage 2: Fine 1-pixel refinement around coarse winner
    const fineCenterX = bestX;
    const fineCenterY = bestY;
    for (let dy = -2; dy <= 2; dy++) {
        const cy = fineCenterY + dy;
        if (cy < margin || cy > h - 1 - margin) continue;
        for (let dx = -2; dx <= 2; dx++) {
            const cx = fineCenterX + dx;
            if (cx < margin || cx > w - 1 - margin) continue;
            const err = patchErrorScore(currGray, w, h, cx, cy, patchRadius, prevPatch, refPatch);
            if (err < bestErr) {
                bestErr = err;
                bestX = cx;
                bestY = cy;
            }
        }
    }

    // Stage 3: 2D Parabolic Sub-Pixel Refinement
    if (bestX > margin && bestX < w - 1 - margin && bestY > margin && bestY < h - 1 - margin) {
        const eL = patchErrorScore(currGray, w, h, bestX - 1, bestY, patchRadius, prevPatch, refPatch);
        const eR = patchErrorScore(currGray, w, h, bestX + 1, bestY, patchRadius, prevPatch, refPatch);
        const eU = patchErrorScore(currGray, w, h, bestX, bestY - 1, patchRadius, prevPatch, refPatch);
        const eD = patchErrorScore(currGray, w, h, bestX, bestY + 1, patchRadius, prevPatch, refPatch);

        const denomX = 2 * (eL - 2 * bestErr + eR);
        if (Math.abs(denomX) > 1e-6 && eL >= bestErr && eR >= bestErr) {
            bestX += Math.max(-0.5, Math.min(0.5, (eL - eR) / denomX));
        }
        const denomY = 2 * (eU - 2 * bestErr + eD);
        if (Math.abs(denomY) > 1e-6 && eU >= bestErr && eD >= bestErr) {
            bestY += Math.max(-0.5, Math.min(0.5, (eU - eD) / denomY));
        }
    }

    // ZNCC squared error in [0..4]; confidence = 1 for exact match, 0 for uncorrelated
    const confidence = Number(Math.max(0, Math.min(1, 1 - bestErr * 0.5)).toFixed(3));
    return {
        x: bestX,
        y: bestY,
        confidence,
    };
}

/**
 * Analyzes an HTMLVideoElement across `[inP..outP]` to build a `motionTrack` trajectory
 * for `(anchorX, anchorY)` in normalized `[0..1]×[0..1]` coordinates.
 */
export async function analyzeVideoLayerMotionTrack(videoEl, layer = {}, options = {}, onProgress = null) {
    if (!videoEl || typeof document === 'undefined') {
        throw new Error('Source vidéo indisponible pour le suivi de mouvement.');
    }

    const dur = Math.max(0.2, Number(videoEl.duration || layer.sourceDuration || 5));
    const inP = Math.max(0, Math.min(dur - 0.05, (Number(layer.inP ?? 0)) * dur));
    const outP = Math.max(inP + 0.1, Math.min(dur, (Number(layer.outP ?? 1)) * dur));
    const span = Math.min(24, outP - inP); // Cap analysis window cleanly for responsiveness
    const fps = Math.max(8, Math.min(30, Number(options.fps ?? 20)));
    const steps = Math.max(2, Math.min(360, Math.round(span * fps)));

    const anchorU = Math.max(0.05, Math.min(0.95, Number(options.anchorX ?? layer?.motionTrack?.anchorX ?? 0.5)));
    const anchorV = Math.max(0.05, Math.min(0.95, Number(options.anchorY ?? layer?.motionTrack?.anchorY ?? 0.5)));

    const trackW = 256;
    const aspect = (videoEl.videoWidth || 16) / Math.max(1, videoEl.videoHeight || 9);
    const trackH = Math.max(96, Math.round(trackW / Math.max(0.4, aspect)));

    const canvas = typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(trackW, trackH)
        : Object.assign(document.createElement('canvas'), { width: trackW, height: trackH });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    // Clone video element or temporarily seek paused element and restore currentTime afterwards
    const wasPaused = videoEl.paused;
    const savedTime = videoEl.currentTime;
    if (!wasPaused) videoEl.pause();

    const seekTo = (timeSec) => new Promise((resolve) => {
        if (Math.abs(videoEl.currentTime - timeSec) < 0.004 && videoEl.readyState >= 2) {
            resolve();
            return;
        }
        let done = false;
        const finish = () => {
            if (done) return;
            done = true;
            videoEl.removeEventListener('seeked', finish);
            clearTimeout(timer);
            resolve();
        };
        const timer = setTimeout(finish, 260);
        videoEl.addEventListener('seeked', finish, { once: true });
        try {
            videoEl.currentTime = timeSec;
        } catch {
            finish();
        }
    });

    const samples = [];
    let prevGray = null;
    let refPatch = null;
    let curPt = { x: anchorU * trackW, y: anchorV * trackH };

    try {
        for (let i = 0; i <= steps; i++) {
            const clipT = inP + (i / steps) * span;
            await seekTo(clipT);
            ctx.drawImage(videoEl, 0, 0, trackW, trackH);
            const rgba = ctx.getImageData(0, 0, trackW, trackH).data;
            const gray = rgbaToGrayFloat(rgba, trackW, trackH);

            let confidence = 1.0;
            if (i === 0) {
                refPatch = extractNormalizedPatch(gray, trackW, trackH, curPt.x, curPt.y, 7);
            } else if (prevGray) {
                const tracked = trackPointBetweenFrames(prevGray, gray, trackW, trackH, curPt, refPatch, {
                    patchRadius: 7,
                    searchRadius: 24,
                });
                curPt = { x: tracked.x, y: tracked.y };
                confidence = tracked.confidence;
            }
            prevGray = gray;

            const u = curPt.x / trackW;
            const v = curPt.y / trackH;
            samples.push({
                t: Number(clipT.toFixed(4)),
                x: Number(u.toFixed(5)),
                y: Number(v.toFixed(5)),
                dx: Number((u - anchorU).toFixed(5)),
                dy: Number((v - anchorV).toFixed(5)),
                confidence,
            });

            if (typeof onProgress === 'function' && (i % 3 === 0 || i === steps)) {
                onProgress((i + 1) / (steps + 1));
            }
        }
    } finally {
        await seekTo(savedTime);
        if (!wasPaused) {
            videoEl.play().catch(() => {});
        }
    }

    return {
        anchorX: Number(anchorU.toFixed(4)),
        anchorY: Number(anchorV.toFixed(4)),
        inP: Number(inP.toFixed(3)),
        outP: Number((inP + span).toFixed(3)),
        fps,
        srcAspect: Number(aspect.toFixed(4)),
        samples,
    };
}

/**
 * Samples a recorded `motionTrack` at a given `clipTime` (seconds in source clip, or loop fallback).
 */
export function sampleMotionTrackAtClipTime(motionTrack, clipTime = 0) {
    const samples = motionTrack?.samples;
    if (!Array.isArray(samples) || !samples.length) {
        return { x: 0.5, y: 0.5, dx: 0, dy: 0, confidence: 0 };
    }
    if (samples.length === 1 || clipTime <= samples[0].t) return samples[0];
    const last = samples[samples.length - 1];
    if (clipTime >= last.t) return last;

    // Binary search for bracketing sample pair
    let lo = 0;
    let hi = samples.length - 1;
    while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (samples[mid].t <= clipTime) lo = mid;
        else hi = mid;
    }
    const a = samples[lo];
    const b = samples[hi];
    const f = Math.max(0, Math.min(1, (clipTime - a.t) / Math.max(1e-6, b.t - a.t)));
    return {
        t: clipTime,
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        dx: a.dx + (b.dx - a.dx) * f,
        dy: a.dy + (b.dy - a.dy) * f,
        confidence: a.confidence + (b.confidence - a.confidence) * f,
    };
}

/**
 * Computes the optical stabilization correction `{ corrX, corrY, scaleMul }` in Kaona Create
 * stage coordinates for a `motionTrack` at `clipTime`.
 * Matches `LAYER_FRAG` coordinate space:
 *   stageX = +dxUv * srcAspect * h * layerScale
 *   stageY = -dyUv * h * layerScale
 */
export function computeStabilizationTransform(
    motionTrack,
    stabilizeCfg = DEFAULT_STABILIZE_CONFIG,
    clipTime = 0,
    options = {},
) {
    const cfg = normalizeStabilizeConfig(stabilizeCfg);
    const samples = motionTrack?.samples;
    if (!cfg.enabled || !Array.isArray(samples) || samples.length < 2) {
        return { corrX: 0, corrY: 0, scaleMul: 1 };
    }

    const stageAspect = Math.max(0.2, Number(options.stageAspect || 16 / 9));
    const srcAspect = Math.max(0.2, Number(motionTrack.srcAspect || options.srcAspect || stageAspect));
    const fitContain = Boolean(options.fitContain);
    const h = fitContain ? Math.min(1.0, stageAspect / srcAspect) : Math.max(1.0, stageAspect / srcAspect);
    const scaleX = srcAspect * h;
    const scaleY = h;

    // Build smoothed trajectory across samples (Gaussian kernel or Tripod Lock = 0)
    const n = samples.length;
    const radius = cfg.tripodLock ? 0 : Math.max(1, Math.round(cfg.smoothness * Math.min(48, Math.floor(n * 0.45))));
    const sigma = Math.max(0.8, radius * 0.48);

    const getResAtIndex = (idx) => {
        const raw = samples[idx];
        if (cfg.tripodLock) {
            return {
                resU: -raw.dx * cfg.strength,
                resV: -raw.dy * cfg.strength,
            };
        }
        let sumW = 0;
        let smX = 0;
        let smY = 0;
        const jMin = Math.max(0, idx - radius);
        const jMax = Math.min(n - 1, idx + radius);
        for (let j = jMin; j <= jMax; j++) {
            const d = (j - idx) / sigma;
            const wgt = Math.exp(-0.5 * d * d);
            sumW += wgt;
            smX += samples[j].dx * wgt;
            smY += samples[j].dy * wgt;
        }
        const targetDx = sumW > 1e-6 ? smX / sumW : raw.dx;
        const targetDy = sumW > 1e-6 ? smY / sumW : raw.dy;
        return {
            resU: (targetDx - raw.dx) * cfg.strength,
            resV: (targetDy - raw.dy) * cfg.strength,
        };
    };

    // Interpolate residual at clipTime
    let resU = 0;
    let resV = 0;
    if (clipTime <= samples[0].t) {
        const r = getResAtIndex(0);
        resU = r.resU;
        resV = r.resV;
    } else if (clipTime >= samples[n - 1].t) {
        const r = getResAtIndex(n - 1);
        resU = r.resU;
        resV = r.resV;
    } else {
        let lo = 0;
        let hi = n - 1;
        while (lo + 1 < hi) {
            const mid = (lo + hi) >> 1;
            if (samples[mid].t <= clipTime) lo = mid;
            else hi = mid;
        }
        const f = Math.max(0, Math.min(1, (clipTime - samples[lo].t) / Math.max(1e-6, samples[hi].t - samples[lo].t)));
        const rA = getResAtIndex(lo);
        const rB = getResAtIndex(hi);
        resU = rA.resU + (rB.resU - rA.resU) * f;
        resV = rA.resV + (rB.resV - rA.resV) * f;
    }

    // Compute maximum UV excursion across clip for seamless borderless Auto-Zoom
    let scaleMul = 1.0;
    if (cfg.autoZoom) {
        let maxShiftUv = 0;
        const stride = Math.max(1, Math.floor(n / 60));
        for (let i = 0; i < n; i += stride) {
            const r = getResAtIndex(i);
            const m = Math.max(Math.abs(r.resU), Math.abs(r.resV));
            if (m > maxShiftUv) maxShiftUv = m;
        }
        // Shifting UV by `maxShiftUv` requires zooming by `1 / (1 - 2*maxShiftUv)` so [0..1] stays inside frame!
        scaleMul = Math.min(1.85, 1.0 / Math.max(0.55, 1.0 - maxShiftUv * 2.12));
    }

    // In LAYER_FRAG, +resU moves frame right (+stageX), +resV moves frame down (-stageY)
    return {
        corrX: resU * scaleX,
        corrY: -resV * scaleY,
        scaleMul,
    };
}

/**
 * Computes the Match-Move offset `{ dx, dy }` in stage coordinates for a follower layer
 * parented to `trackedParentLayer`.
 */
export function computeMatchMoveOffset(trackedParentLayer, clipTime = 0, stageAspect = 16 / 9) {
    const mt = trackedParentLayer?.motionTrack;
    if (!mt || !Array.isArray(mt.samples) || !mt.samples.length) {
        return { dx: 0, dy: 0 };
    }
    const sample = sampleMotionTrackAtClipTime(mt, clipTime);
    const srcAspect = Math.max(0.2, Number(mt.srcAspect || stageAspect));
    const fitContain = trackedParentLayer?.fit === 'contain';
    const h = fitContain ? Math.min(1.0, stageAspect / srcAspect) : Math.max(1.0, stageAspect / srcAspect);
    const parentScale = Math.max(0.05, Number(trackedParentLayer?.scale ?? 1));

    return {
        dx: sample.dx * srcAspect * h * parentScale,
        dy: -sample.dy * h * parentScale,
    };
}
