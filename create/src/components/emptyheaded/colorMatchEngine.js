// =============================================================================
// colorMatchEngine.js — Color Match depuis une image de référence → LUT 3D .cube
// Calcule le transfert colorimétrique en espace CIE Lab (Reinhard mean/std +
// balance de luminance) et génère une vraie LUT 3D 17×17×17 compatible avec
// l'effet `colorWheels` (aperçu GPU WebGL2, export MP4 4K et export `.cube`).
// =============================================================================

function srgbToLinear(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c) {
    const v = Math.max(0, Math.min(1, c));
    return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

export function rgbToLab(r, g, b) {
    const rl = srgbToLinear(r);
    const gl = srgbToLinear(g);
    const bl = srgbToLinear(b);

    // sRGB -> XYZ (D65)
    const x = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
    const y = (0.2126729 * rl + 0.7151522 * gl + 0.0721750 * bl) / 1.0;
    const z = (0.0193339 * rl + 0.1191920 * gl + 0.9503041 * bl) / 1.08883;

    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const fx = f(x);
    const fy = f(y);
    const fz = f(z);

    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function labToRgb(L, a, b) {
    const fy = (L + 16) / 116;
    const fx = a / 500 + fy;
    const fz = fy - b / 200;

    const finv = (t) => (t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787);
    const x = 0.95047 * finv(fx);
    const y = 1.0 * finv(fy);
    const z = 1.08883 * finv(fz);

    const rl = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
    const gl = -0.9692660 * x + 1.8760108 * y + 0.0415560 * z;
    const bl = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;

    return [linearToSrgb(rl), linearToSrgb(gl), linearToSrgb(bl)];
}

export function computeLabStatsFromPixels(rgba, stride = 1) {
    const totalPx = Math.floor((rgba?.length || 0) / 4);
    if (totalPx === 0) {
        return { meanL: 50, meanA: 0, meanB: 0, stdL: 22, stdA: 12, stdB: 12 };
    }
    const step = Math.max(1, stride);
    let n = 0;
    let sumL = 0;
    let sumA = 0;
    let sumB = 0;
    for (let i = 0; i < totalPx; i += step) {
        const p = i * 4;
        if (rgba[p + 3] < 24) continue;
        const [L, a, b] = rgbToLab(rgba[p] / 255, rgba[p + 1] / 255, rgba[p + 2] / 255);
        sumL += L;
        sumA += a;
        sumB += b;
        n++;
    }
    if (n === 0) {
        return { meanL: 50, meanA: 0, meanB: 0, stdL: 22, stdA: 12, stdB: 12 };
    }
    const meanL = sumL / n;
    const meanA = sumA / n;
    const meanB = sumB / n;

    let varL = 0;
    let varA = 0;
    let varB = 0;
    for (let i = 0; i < totalPx; i += step) {
        const p = i * 4;
        if (rgba[p + 3] < 24) continue;
        const [L, a, b] = rgbToLab(rgba[p] / 255, rgba[p + 1] / 255, rgba[p + 2] / 255);
        varL += (L - meanL) * (L - meanL);
        varA += (a - meanA) * (a - meanA);
        varB += (b - meanB) * (b - meanB);
    }

    return {
        meanL,
        meanA,
        meanB,
        stdL: Math.max(6, Math.sqrt(varL / n)),
        stdA: Math.max(3, Math.sqrt(varA / n)),
        stdB: Math.max(3, Math.sqrt(varB / n)),
    };
}

/**
 * Génère une LUT 3D `.cube` + `dataB64` (format strip RGBA8 `size*size × size` attendu par `engine.js`)
 * transférant l'ambiance colorimétrique `sourceStats` → `targetStats`.
 */
export function generateColorMatchCubeLut(
    sourceStats,
    targetStats,
    { size = 17, strength = 1.0, name = 'Color Match' } = {},
) {
    const N = Math.max(8, Math.min(33, Math.round(size)));
    const scaleL = Math.max(0.45, Math.min(1.85, targetStats.stdL / Math.max(6, sourceStats.stdL)));
    const scaleA = Math.max(0.4, Math.min(2.1, targetStats.stdA / Math.max(3, sourceStats.stdA)));
    const scaleB = Math.max(0.4, Math.min(2.1, targetStats.stdB / Math.max(3, sourceStats.stdB)));
    const mixAmt = Math.max(0, Math.min(1, Number(strength) ?? 1));

    const strip = new Uint8Array(N * N * N * 4);
    const lines = [
        `TITLE "${String(name || 'Color Match').replace(/"/g, '')}"`,
        `LUT_3D_SIZE ${N}`,
    ];

    for (let bIdx = 0; bIdx < N; bIdx++) {
        const bf = bIdx / (N - 1);
        for (let gIdx = 0; gIdx < N; gIdx++) {
            const gf = gIdx / (N - 1);
            for (let rIdx = 0; rIdx < N; rIdx++) {
                const rf = rIdx / (N - 1);
                const [L, a, b] = rgbToLab(rf, gf, bf);
                const mL = Math.max(0, Math.min(100, (L - sourceStats.meanL) * scaleL + targetStats.meanL));
                const mA = Math.max(-110, Math.min(110, (a - sourceStats.meanA) * scaleA + targetStats.meanA));
                const mB = Math.max(-110, Math.min(110, (b - sourceStats.meanB) * scaleB + targetStats.meanB));
                const [mr, mg, mb] = labToRgb(mL, mA, mB);

                const outR = rf + (mr - rf) * mixAmt;
                const outG = gf + (mg - gf) * mixAmt;
                const outB = bf + (mb - bf) * mixAmt;

                lines.push(`${outR.toFixed(6)} ${outG.toFixed(6)} ${outB.toFixed(6)}`);

                // Engine strip layout: x = rIdx + bIdx * N, y = gIdx
                const texIdx = (gIdx * (N * N) + (bIdx * N + rIdx)) * 4;
                strip[texIdx] = Math.max(0, Math.min(255, Math.round(outR * 255)));
                strip[texIdx + 1] = Math.max(0, Math.min(255, Math.round(outG * 255)));
                strip[texIdx + 2] = Math.max(0, Math.min(255, Math.round(outB * 255)));
                strip[texIdx + 3] = 255;
            }
        }
    }

    let bin = '';
    for (let i = 0; i < strip.length; i++) {
        bin += String.fromCharCode(strip[i]);
    }
    const dataB64 = typeof btoa === 'function'
        ? btoa(bin)
        : Buffer.from(strip).toString('base64');

    return {
        name,
        size: N,
        dataB64,
        cubeText: `${lines.join('\n')}\n`,
    };
}

/**
 * Lit un fichier image de référence (File / Blob / URL) dans le navigateur et calcule ses stats Lab.
 */
export async function computeLabStatsFromImageFile(file) {
    if (!file || typeof document === 'undefined') return null;
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = reject;
            el.src = url;
        });
        const w = 128;
        const h = Math.max(32, Math.round((w * (img.naturalHeight || 9)) / Math.max(1, img.naturalWidth || 16)));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0, w, h);
        const px = ctx.getImageData(0, 0, w, h);
        return computeLabStatsFromPixels(px.data, 1);
    } finally {
        URL.revokeObjectURL(url);
    }
}
