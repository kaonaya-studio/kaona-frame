// =============================================================================
// depthParallaxEngine.js — Photo / Cover → Parallaxe 3D instantanée (Depth-Map)
// Estime localement une carte de profondeur perceptuelle multi-indices (perspective
// verticale, saillance centrale, luminance chaude & lissage préservant les contours)
// puis pilote un déplacement 3D en boucle parfaite + Caméra 2.5D + Modulation audio.
// =============================================================================

/**
 * Estime une carte de profondeur perceptuelle [0..255] depuis un tampon RGBA8.
 * 0 = arrière-plan lointain, 255 = sujet au premier plan.
 */
export function estimateDepthMapFromPixels(rgba, width, height) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const total = w * h;
    const raw = new Float32Array(total);
    if (!rgba || rgba.length < total * 4) {
        return new Uint8Array(total);
    }

    // 1. Multi-cue perceptual depth:
    //    - Vertical perspective (lower = closer)
    //    - Center-weighted subject salience
    //    - Warm/bright foreground pop + edge-contrast prominence
    for (let y = 0; y < h; y++) {
        const ny = y / Math.max(1, h - 1); // 0 top .. 1 bottom
        const vPersp = ny * 0.36;
        const dy = (ny - 0.46) * 1.45;
        for (let x = 0; x < w; x++) {
            const idx = y * w + x;
            const p = idx * 4;
            const r = rgba[p] / 255;
            const g = rgba[p + 1] / 255;
            const b = rgba[p + 2] / 255;
            const a = rgba[p + 3] / 255;

            const luma = 0.299 * r + 0.587 * g + 0.114 * b;
            const warmth = Math.max(-0.2, Math.min(0.25, (r - b) * 0.35));
            const dx = (x / Math.max(1, w - 1) - 0.5) * 1.5;
            const salience = Math.exp(-(dx * dx + dy * dy) * 1.35) * 0.42;

            // Local gradient magnitude (sharp foreground edges pop forward)
            const xPrev = Math.max(0, x - 1);
            const yPrev = Math.max(0, y - 1);
            const pL = (y * w + xPrev) * 4;
            const pU = (yPrev * w + x) * 4;
            const lumaL = (0.299 * rgba[pL] + 0.587 * rgba[pL + 1] + 0.114 * rgba[pL + 2]) / 255;
            const lumaU = (0.299 * rgba[pU] + 0.587 * rgba[pU + 1] + 0.114 * rgba[pU + 2]) / 255;
            const edge = Math.min(0.25, (Math.abs(luma - lumaL) + Math.abs(luma - lumaU)) * 0.9);

            const d = (vPersp + salience + luma * 0.22 + warmth + edge) * (0.2 + 0.8 * a);
            raw[idx] = d;
        }
    }

    // 2. Separable 2-pass smoothing so depth transitions are silky without UV tearing
    const tmp = new Float32Array(total);
    const radius = Math.max(2, Math.round(Math.min(w, h) * 0.035));
    for (let pass = 0; pass < 2; pass++) {
        const src = pass === 0 ? raw : raw;
        for (let y = 0; y < h; y++) {
            const rowOff = y * w;
            for (let x = 0; x < w; x++) {
                let sum = 0;
                let cnt = 0;
                const x0 = Math.max(0, x - radius);
                const x1 = Math.min(w - 1, x + radius);
                for (let k = x0; k <= x1; k++) {
                    sum += src[rowOff + k];
                    cnt++;
                }
                tmp[rowOff + x] = sum / Math.max(1, cnt);
            }
        }
        for (let y = 0; y < h; y++) {
            const y0 = Math.max(0, y - radius);
            const y1 = Math.min(h - 1, y + radius);
            for (let x = 0; x < w; x++) {
                let sum = 0;
                let cnt = 0;
                for (let k = y0; k <= y1; k++) {
                    sum += tmp[k * w + x];
                    cnt++;
                }
                raw[y * w + x] = sum / Math.max(1, cnt);
            }
        }
    }

    // 3. Normalize cleanly to [0..255]
    let minV = Infinity;
    let maxV = -Infinity;
    for (let i = 0; i < total; i++) {
        if (raw[i] < minV) minV = raw[i];
        if (raw[i] > maxV) maxV = raw[i];
    }
    const span = Math.max(1e-5, maxV - minV);
    const out = new Uint8Array(total);
    for (let i = 0; i < total; i++) {
        out[i] = Math.max(0, Math.min(255, Math.round(((raw[i] - minV) / span) * 255)));
    }
    return out;
}

/**
 * Génère une carte de profondeur compacte (Base64 RGBA8) depuis un élément média
 * HTMLImageElement / HTMLVideoElement / HTMLCanvasElement pour sauvegarde dans le projet
 * et parité 100 % dans `export.worker.js`.
 */
export function buildDepthMapDataFromSource(sourceEl, targetW = 160, targetH = 90) {
    if (!sourceEl || typeof document === 'undefined') return null;
    try {
        const sw = sourceEl.videoWidth || sourceEl.naturalWidth || sourceEl.width || 0;
        const sh = sourceEl.videoHeight || sourceEl.naturalHeight || sourceEl.height || 0;
        if (!sw || !sh) return null;
        const aspect = sw / sh;
        const w = targetW;
        const h = Math.max(24, Math.min(180, Math.round(targetW / Math.max(0.25, aspect)) || targetH));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(sourceEl, 0, 0, w, h);
        const img = ctx.getImageData(0, 0, w, h);
        const depth = estimateDepthMapFromPixels(img.data, w, h);

        // Pack into Base64 grayscale bytes (1 byte/pixel -> ~14 KB)
        let bin = '';
        for (let i = 0; i < depth.length; i++) {
            bin += String.fromCharCode(depth[i]);
        }
        return {
            width: w,
            height: h,
            dataB64: btoa(bin),
        };
    } catch {
        return null;
    }
}

/**
 * Décode `layer.depthMapData.dataB64` en RGBA8 Uint8Array prêt pour `gl.texImage2D`.
 */
export function decodeDepthMapToRgba(depthMapData) {
    if (!depthMapData?.dataB64 || !depthMapData?.width || !depthMapData?.height) return null;
    try {
        const bin = atob(depthMapData.dataB64);
        const w = Math.max(1, Number(depthMapData.width) || 1);
        const h = Math.max(1, Number(depthMapData.height) || 1);
        const expected = w * h;
        if (bin.length < expected) return null;
        const rgba = new Uint8Array(expected * 4);
        for (let i = 0; i < expected; i++) {
            const v = bin.charCodeAt(i) & 0xff;
            const p = i * 4;
            rgba[p] = v;
            rgba[p + 1] = v;
            rgba[p + 2] = v;
            rgba[p + 3] = 255;
        }
        return { width: w, height: h, rgba };
    } catch {
        return null;
    }
}

/**
 * Calcule le vecteur de parallaxe 3D (boucle parfaite sur `loop`, Caméra 2.5D & Audio).
 */
export function computeDepthParallaxOffset(layer, t = 0, loop = 12, camera = null, audioBands = null) {
    if (!layer?.depthParallaxEnabled) {
        return { strength: 0, focusPlane: 0.45, shiftX: 0, shiftY: 0 };
    }
    const L = Math.max(0.1, Number(loop) || 12);
    const phase = (2 * Math.PI * (Number(t) || 0)) / L;
    const sway = Number(layer.depthAutoSway ?? 0.65);
    const audioBand = layer.depthAudioBand || 'off';
    const audioEnergy = audioBand !== 'off' && audioBands ? Math.max(0, Math.min(1.5, Number(audioBands[audioBand]) || 0)) : 0;

    const camX = camera?.enabled ? Number(camera.x || 0) * 1.4 : 0;
    const camY = camera?.enabled ? Number(camera.y || 0) * 1.4 : 0;

    const shiftX = Math.cos(phase) * sway + camX + Math.sin(phase * 2) * audioEnergy * 0.55;
    const shiftY = Math.sin(phase) * sway * 0.55 + camY + Math.cos(phase * 2) * audioEnergy * 0.35;

    return {
        strength: Number(layer.depthParallaxStrength ?? 0.045) * (1 + audioEnergy * 0.8),
        focusPlane: Number(layer.depthFocusPlane ?? 0.45),
        shiftX,
        shiftY,
    };
}
