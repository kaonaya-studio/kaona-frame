// Moteur de Masques Locaux Empilables (`Add / Subtract / Intersect`) :
// - Dégradé Linéaire (`M`), Dégradé Radial (`Shift+M`), Pinceau Local (`K`),
//   Plage de Luminance, Plage de Couleur, Ciel / Sujet / Arrière-plan IA local.
// - Couleur ciblée 3D (en espace perceptuel `OkLCh` avec `Visualiser la plage`).
// - Outil de Réglage Ciblé sur l'image (`TAT` — Courbe, TSL Teinte/Sat/Lum, N&B) & Zones Histogramme.

export function defaultLocalMaskAdjustments() {
    return {
        exposure: 0,      // -4.0 .. +4.0 EV
        contrast: 0,      // -100 .. +100
        highlights: 0,    // -100 .. +100
        shadows: 0,       // -100 .. +100
        whites: 0,        // -100 .. +100
        blacks: 0,        // -100 .. +100
        temperature: 0,   // -100 .. +100
        tint: 0,          // -100 .. +100
        saturation: 0,    // -100 .. +100
        clarity: 0,       // -100 .. +100
        dehaze: 0,        // -100 .. +100
        sharpness: 0,     // -100 .. +100
    };
}

export function createMaskComponentByType(compType = 'radial', op = 'add') {
    const normalizedKind = compType === 'luminance_range'
        ? 'luminance'
        : compType === 'color_range'
            ? 'color'
            : compType;
    const id = `comp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (normalizedKind === 'linear') {
        return { id, kind: 'linear', op, enabled: true, x1: 0.5, y1: 0.15, x2: 0.5, y2: 0.62, invert: false };
    }
    if (normalizedKind === 'brush') {
        return {
            id,
            kind: 'brush',
            op,
            enabled: true,
            strokes: [{ points: [[0.5, 0.5], [0.54, 0.48]], radius: 0.16, feather: 65, flow: 90, erase: false }],
        };
    }
    if (normalizedKind === 'luminance') {
        return { id, kind: 'luminance', op, enabled: true, minLum: 0.55, maxLum: 1.0, falloff: 0.15 };
    }
    if (normalizedKind === 'color') {
        return { id, kind: 'color', op, enabled: true, refRgb: [70, 130, 210], tolerance: 35 };
    }
    if (normalizedKind === 'ai_sky' || normalizedKind === 'ai_subject' || normalizedKind === 'ai_background') {
        return { id, kind: normalizedKind, op, enabled: true };
    }
    return {
        id,
        kind: 'radial',
        op,
        enabled: true,
        cx: 0.5,
        cy: 0.48,
        rx: 0.32,
        ry: 0.26,
        feather: 58,
        angleDeg: 0,
        invert: false,
    };
}

export function createLocalMaskLayer({
    id = `lmask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name = 'Masque 1',
    firstComponentType = null,
    initialComponent = null,
    adjustments = {},
} = {}) {
    const comp = initialComponent || createMaskComponentByType(firstComponentType || 'linear', 'add');
    return {
        id,
        name,
        enabled: true,
        invert: false,
        amount: 100, // 0..200 %
        components: [comp],
        adjustments: {
            ...defaultLocalMaskAdjustments(),
            ...adjustments,
        },
    };
}

export function createLocalMask({
    id,
    name = 'Masque 1',
    firstComponentType = 'radial',
    initialComponent = null,
    adjustments = {},
} = {}) {
    return createLocalMaskLayer({
        id,
        name,
        firstComponentType,
        initialComponent,
        adjustments,
    });
}

export function addComponentToLocalMask(mask, compType = 'radial', op = 'add') {
    if (!mask) return null;
    if (!Array.isArray(mask.components)) mask.components = [];
    const comp = createMaskComponentByType(compType, op);
    mask.components.push(comp);
    return comp;
}

function smoothstep(edge0, edge1, x) {
    const span = edge1 - edge0;
    if (Math.abs(span) < 1e-6) return x >= edge1 ? 1 : 0;
    const t = Math.max(0, Math.min(1, (x - edge0) / span));
    return t * t * (3 - 2 * t);
}

// ── Conversion sRGB <-> Oklab / OkLCh ─────────────────────────────────────────

export function srgbToLinearChannel(u8Val) {
    const c = Math.max(0, Math.min(255, u8Val)) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSrgbChannel(lin) {
    const c = Math.max(0, Math.min(1, lin));
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.round(s * 255);
}

export function rgbToOklch(r255, g255, b255) {
    const r = srgbToLinearChannel(r255);
    const g = srgbToLinearChannel(g255);
    const b = srgbToLinearChannel(b255);

    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

    const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    const bLab = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;

    const C = Math.hypot(a, bLab);
    let h = Math.atan2(bLab, a) * (180 / Math.PI);
    if (h < 0) h += 360;
    return { L, C, h, a, b: bLab };
}

export function oklchToRgb(L, C, hDeg) {
    const rad = (hDeg * Math.PI) / 180;
    const a = C * Math.cos(rad);
    const bLab = C * Math.sin(rad);

    const l_ = L + 0.3963377774 * a + 0.2158037573 * bLab;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * bLab;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * bLab;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    const r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

    return [
        linearToSrgbChannel(r),
        linearToSrgbChannel(g),
        linearToSrgbChannel(b),
    ];
}

// ── Évaluation des Composants de Masque ───────────────────────────────────────

export function evaluateLinearGradientComponent(comp, nx, ny) {
    const dx = (comp.x2 ?? 0.5) - (comp.x1 ?? 0.5);
    const dy = (comp.y2 ?? 0.7) - (comp.y1 ?? 0.2);
    const len2 = dx * dx + dy * dy;
    if (len2 < 1e-6) return 1.0;
    const proj = ((nx - (comp.x1 ?? 0.5)) * dx + (ny - (comp.y1 ?? 0.2)) * dy) / len2;
    const v = 1.0 - smoothstep(0.0, 1.0, proj);
    return comp.invert ? (1.0 - v) : v;
}

export function evaluateRadialGradientComponent(comp, nx, ny) {
    const cx = comp.cx ?? 0.5;
    const cy = comp.cy ?? 0.5;
    const rx = Math.max(0.01, comp.rx ?? 0.28);
    const ry = Math.max(0.01, comp.ry ?? 0.22);
    const rad = ((comp.angleDeg || 0) * Math.PI) / 180;
    const cosA = Math.cos(-rad);
    const sinA = Math.sin(-rad);
    const dx = nx - cx;
    const dy = ny - cy;
    const lx = (dx * cosA - dy * sinA) / rx;
    const ly = (dx * sinA + dy * cosA) / ry;
    const dist = Math.hypot(lx, ly);
    const feather = Math.max(0.02, Math.min(1.0, (comp.feather ?? 55) / 100));
    const inner = Math.max(0, 1.0 - feather);
    let v = 1.0 - smoothstep(inner, 1.0, dist);
    if (comp.invert) v = 1.0 - v;
    return v;
}

function distancePointToSegment(px, py, ax, ay, bx, by) {
    const vx = bx - ax;
    const vy = by - ay;
    const wx = px - ax;
    const wy = py - ay;
    const c1 = vx * wx + vy * wy;
    if (c1 <= 0) return Math.hypot(px - ax, py - ay);
    const c2 = vx * vx + vy * vy;
    if (c2 <= c1) return Math.hypot(px - bx, py - by);
    const b = c1 / c2;
    return Math.hypot(px - (ax + b * vx), py - (ay + b * vy));
}

export function evaluateBrushComponentBuffer(comp, width, height) {
    const buf = new Float32Array(width * height);
    const strokes = Array.isArray(comp.strokes) ? comp.strokes : [];
    for (const stroke of strokes) {
        const pts = stroke.points || [];
        if (!pts.length) continue;
        const radNorm = Math.max(0.005, stroke.radius ?? 0.06);
        const feather = Math.max(0.05, Math.min(1.0, (stroke.feather ?? 60) / 100));
        const flow = Math.max(0.05, Math.min(1.0, (stroke.flow ?? 85) / 100));
        const isErase = Boolean(stroke.erase);

        let minX = 1, maxX = 0, minY = 1, maxY = 0;
        for (const p of pts) {
            const px = Array.isArray(p) ? p[0] : p.x;
            const py = Array.isArray(p) ? p[1] : p.y;
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
        }
        const x0 = Math.max(0, Math.floor((minX - radNorm * 1.15) * width));
        const x1 = Math.min(width - 1, Math.ceil((maxX + radNorm * 1.15) * width));
        const y0 = Math.max(0, Math.floor((minY - radNorm * 1.15) * height));
        const y1 = Math.min(height - 1, Math.ceil((maxY + radNorm * 1.15) * height));
        const innerR = radNorm * (1.0 - feather * 0.85);

        for (let y = y0; y <= y1; y++) {
            const ny = (y + 0.5) / height;
            for (let x = x0; x <= x1; x++) {
                const nx = (x + 0.5) / width;
                let minDist = Infinity;
                if (pts.length === 1) {
                    const p0 = pts[0];
                    minDist = Math.hypot(nx - (Array.isArray(p0) ? p0[0] : p0.x), ny - (Array.isArray(p0) ? p0[1] : p0.y));
                } else {
                    for (let i = 0; i < pts.length - 1; i++) {
                        const a = pts[i];
                        const b = pts[i + 1];
                        const ax = Array.isArray(a) ? a[0] : a.x;
                        const ay = Array.isArray(a) ? a[1] : a.y;
                        const bx = Array.isArray(b) ? b[0] : b.x;
                        const by = Array.isArray(b) ? b[1] : b.y;
                        const d = distancePointToSegment(nx, ny, ax, ay, bx, by);
                        if (d < minDist) minDist = d;
                    }
                }
                if (minDist <= radNorm) {
                    const fall = 1.0 - smoothstep(innerR, radNorm, minDist);
                    const idx = y * width + x;
                    if (isErase) {
                        buf[idx] = Math.max(0, buf[idx] - fall * flow);
                    } else {
                        buf[idx] = Math.min(1, buf[idx] + fall * flow * (1 - buf[idx] * 0.35));
                    }
                }
            }
        }
    }
    return buf;
}

/**
 * Rastérise un masque complet (combinaison booléenne `add / subtract / intersect` de tous ses composants)
 * dans un `Float32Array(width * height)` `[0..1]`.
 * Si `refRgba` (`Uint8Array` / `Uint8ClampedArray` de taille `width*height*4`) est fourni,
 * les composants `luminance`, `color`, `ai_sky`, `ai_subject` et `ai_background` exploitent les vrais pixels !
 */
export function rasterizeSingleLocalMask(mask, width = 256, height = 256, refRgba = null) {
    const total = width * height;
    const accum = new Float32Array(total);
    if (!mask || mask.enabled === false) return accum;

    const comps = Array.isArray(mask.components) ? mask.components : [];
    for (let ci = 0; ci < comps.length; ci++) {
        const comp = comps[ci];
        if (!comp || comp.enabled === false) continue;
        const op = ci === 0 && comp.op === 'subtract' ? 'add' : (comp.op || 'add');
        let compBuf = null;

        if (comp.kind === 'brush') {
            compBuf = evaluateBrushComponentBuffer(comp, width, height);
        } else {
            compBuf = new Float32Array(total);
            const minLum = (comp.minLum ?? 0.55);
            const maxLum = (comp.maxLum ?? 1.0);
            const falloff = Math.max(0.02, comp.falloff ?? 0.15);
            const refColor = comp.refRgb || [70, 130, 210];
            const refOklch = rgbToOklch(refColor[0], refColor[1], refColor[2]);
            const colTol = Math.max(0.03, ((comp.tolerance ?? 35) / 100) * 0.38);

            for (let y = 0; y < height; y++) {
                const ny = (y + 0.5) / height;
                for (let x = 0; x < width; x++) {
                    const nx = (x + 0.5) / width;
                    const idx = y * width + x;
                    let v = 0;

                    if (comp.kind === 'linear') {
                        v = evaluateLinearGradientComponent(comp, nx, ny);
                    } else if (comp.kind === 'radial') {
                        v = evaluateRadialGradientComponent(comp, nx, ny);
                    } else if (comp.kind === 'luminance' && refRgba) {
                        const p = idx * 4;
                        const lum = (0.2126 * refRgba[p] + 0.7152 * refRgba[p + 1] + 0.0722 * refRgba[p + 2]) / 255;
                        const inLow = smoothstep(minLum - falloff, minLum, lum);
                        const inHigh = 1.0 - smoothstep(maxLum, maxLum + falloff, lum);
                        v = inLow * inHigh;
                    } else if (comp.kind === 'color' && refRgba) {
                        const p = idx * 4;
                        const pxOk = rgbToOklch(refRgba[p], refRgba[p + 1], refRgba[p + 2]);
                        const dL = (pxOk.L - refOklch.L) * 0.7;
                        const da = pxOk.a - refOklch.a;
                        const db = pxOk.b - refOklch.b;
                        const dist = Math.sqrt(dL * dL + da * da + db * db);
                        v = 1.0 - smoothstep(colTol * 0.55, colTol * 1.35, dist);
                    } else if ((comp.kind === 'ai_sky' || comp.kind === 'ai_subject' || comp.kind === 'ai_background') && refRgba) {
                        const p = idx * 4;
                        const r = refRgba[p] / 255;
                        const g = refRgba[p + 1] / 255;
                        const b = refRgba[p + 2] / 255;
                        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
                        // Heuristique locale spatiale + chromatique sans cloud
                        const skyLikelihood = smoothstep(0.68, 0.12, ny) * smoothstep(0.28, 0.62, lum) * smoothstep(-0.08, 0.06, b - r * 0.85);
                        const centerWeight = 1.0 - smoothstep(0.18, 0.56, Math.hypot(nx - 0.5, ny - 0.52));
                        const skinWarmth = smoothstep(-0.02, 0.12, r - b);
                        const subjLikelihood = Math.min(1, centerWeight * (0.65 + 0.35 * skinWarmth) * (1.0 - skyLikelihood * 0.8));
                        if (comp.kind === 'ai_sky') v = skyLikelihood;
                        else if (comp.kind === 'ai_subject') v = subjLikelihood;
                        else v = Math.max(0, 1.0 - subjLikelihood);
                    } else if (comp.kind === 'ai_sky') {
                        v = smoothstep(0.62, 0.18, ny);
                    } else if (comp.kind === 'ai_subject') {
                        v = 1.0 - smoothstep(0.16, 0.48, Math.hypot(nx - 0.5, ny - 0.5));
                    } else if (comp.kind === 'ai_background') {
                        v = smoothstep(0.18, 0.50, Math.hypot(nx - 0.5, ny - 0.5));
                    }
                    compBuf[idx] = Math.max(0, Math.min(1, v));
                }
            }
        }

        for (let i = 0; i < total; i++) {
            const cv = compBuf[i];
            if (op === 'subtract') {
                accum[i] = Math.max(0, accum[i] - cv);
            } else if (op === 'intersect') {
                accum[i] = ci === 0 ? cv : (accum[i] * cv);
            } else {
                // union douce (screen/max)
                accum[i] = Math.max(accum[i], Math.min(1, accum[i] + cv * (1 - accum[i] * 0.5)));
            }
        }
    }

    const scale = Math.max(0, Math.min(2, (mask.amount ?? 100) / 100));
    for (let i = 0; i < total; i++) {
        let v = accum[i];
        if (mask.invert) v = 1.0 - v;
        accum[i] = Math.max(0, Math.min(1, v * scale));
    }
    return accum;
}

/**
 * Compile jusqu'à 4 masques locaux actifs dans un atlas `Uint8Array(width * height * 4)` (canaux R, G, B, A)
 * prêt à être téléversé dans une texture WebGL2 `u_localMaskAtlas` !
 */
export function buildLocalMasksAtlasRgba(masks = [], width = 256, height = 256, refRgba = null) {
    const active = (Array.isArray(masks) ? masks : []).filter((m) => m && m.enabled !== false).slice(0, 4);
    const atlas = new Uint8Array(width * height * 4);
    const maskUniforms = [];

    for (let ch = 0; ch < active.length; ch++) {
        const m = active[ch];
        const field = rasterizeSingleLocalMask(m, width, height, refRgba);
        for (let i = 0; i < width * height; i++) {
            atlas[i * 4 + ch] = Math.round(Math.max(0, Math.min(1, field[i])) * 255);
        }
        const adj = m.adjustments || {};
        maskUniforms.push({
            exposure: Number(adj.exposure) || 0,
            contrast: (Number(adj.contrast) || 0) / 100,
            highlights: (Number(adj.highlights) || 0) / 100,
            shadows: (Number(adj.shadows) || 0) / 100,
            temperature: (Number(adj.temperature) || 0) / 100,
            tint: (Number(adj.tint) || 0) / 100,
            saturation: (Number(adj.saturation) || 0) / 100,
            clarityDehaze: ((Number(adj.clarity) || 0) + (Number(adj.dehaze) || 0)) / 100,
        });
    }

    return {
        count: active.length,
        width,
        height,
        atlas,
        maskUniforms,
    };
}

// ── Couleur ciblée 3D (OkLCh) ────────────────────────────────────────────────────

export function createPointColorSwatch(arg = {}) {
    const opts = Array.isArray(arg) ? { refRgb: arg } : (arg || {});
    const rawRgb = Array.isArray(opts.refRgb) && opts.refRgb.length >= 3 ? opts.refRgb : [68, 128, 210];
    const refRgb = [
        Math.max(0, Math.min(255, Math.round(Number(rawRgb[0]) || 0))),
        Math.max(0, Math.min(255, Math.round(Number(rawRgb[1]) || 0))),
        Math.max(0, Math.min(255, Math.round(Number(rawRgb[2]) || 0))),
    ];
    const hex = '#' + refRgb.map((c) => c.toString(16).padStart(2, '0')).join('');
    return {
        id: `ptcol-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        enabled: true,
        refRgb,
        hex,
        hueShift: Number(opts.hueShift) || 0,
        satShift: Number(opts.satShift) || 0,
        lumShift: Number(opts.lumShift) || 0,
        range: opts.range ?? 50,
        hueRange: opts.hueRange ?? 50,
        satRange: opts.satRange ?? 50,
        lumRange: opts.lumRange ?? 50,
    };
}

/**
 * Applique jusqu'à 8 échantillons de Couleur ciblée 3D (OkLCh) sur un buffer RGBA 8-bit
 * (exactement la même équation que celle injectée en GLSL dans `gpu-pipeline.js`).
 */
export function applyPointColorSwatchesRgba(srcRgba, width, height, swatches = [], { visualizeSwatchIndex = -1 } = {}) {
    const active = (Array.isArray(swatches) ? swatches : []).filter((s) => s && s.enabled !== false).slice(0, 8);
    if (!active.length && visualizeSwatchIndex < 0) return new Uint8ClampedArray(srcRgba);

    const prepared = active.map((sw) => {
        const ref = rgbToOklch(sw.refRgb[0], sw.refRgb[1], sw.refRgb[2]);
        const masterR = Math.max(0.1, (sw.range ?? 50) / 50);
        return {
            ref,
            dHueDeg: ((sw.hueShift || 0) / 100) * 60,     // +-60° en OkLCh
            dSatScale: ((sw.satShift || 0) / 100) * 0.85, // +-85 % de chroma
            dLumShift: ((sw.lumShift || 0) / 100) * 0.25, // +-0.25 L
            hTolDeg: Math.max(8, ((sw.hueRange ?? 50) / 50) * 32 * masterR),
            cTol: Math.max(0.025, ((sw.satRange ?? 50) / 50) * 0.11 * masterR),
            lTol: Math.max(0.06, ((sw.lumRange ?? 50) / 50) * 0.28 * masterR),
        };
    });

    const out = new Uint8ClampedArray(srcRgba.length);
    for (let i = 0; i < width * height; i++) {
        const p = i * 4;
        const ok = rgbToOklch(srcRgba[p], srcRgba[p + 1], srcRgba[p + 2]);
        let L = ok.L;
        let C = ok.C;
        let h = ok.h;
        let visWeight = 0;

        for (let si = 0; si < prepared.length; si++) {
            const sw = prepared[si];
            let dh = Math.abs(h - sw.ref.h);
            if (dh > 180) dh = 360 - dh;
            const dC = Math.abs(C - sw.ref.C);
            const dL = Math.abs(L - sw.ref.L);

            const normDist = Math.sqrt(
                (dh / sw.hTolDeg) ** 2 +
                (dC / sw.cTol) ** 2 +
                (dL / sw.lTol) ** 2
            );
            const w = 1.0 - smoothstep(0.35, 1.25, normDist);
            if (si === visualizeSwatchIndex) visWeight = w;
            if (w > 1e-4) {
                h = (h + sw.dHueDeg * w + 360) % 360;
                C = Math.max(0, C * (1.0 + sw.dSatScale * w));
                L = Math.max(0, Math.min(1, L + sw.dLumShift * w));
            }
        }

        if (visualizeSwatchIndex >= 0 && visualizeSwatchIndex < prepared.length) {
            C *= visWeight;
        }

        const [nr, ng, nb] = oklchToRgb(L, C, h);
        out[p] = nr;
        out[p + 1] = ng;
        out[p + 2] = nb;
        out[p + 3] = srcRgba[p + 3];
    }
    return out;
}

// ── Outil de Réglage Ciblé sur l'Image (`TAT`) & Zones Histogramme ────────────

const HSL_BAND_CENTERS_DEG = [
    { name: 'Red', deg: 0 },
    { name: 'Orange', deg: 30 },
    { name: 'Yellow', deg: 60 },
    { name: 'Green', deg: 120 },
    { name: 'Aqua', deg: 180 },
    { name: 'Blue', deg: 240 },
    { name: 'Purple', deg: 280 },
    { name: 'Magenta', deg: 325 },
];

export function computeTatBandWeightsFromRgb(r255, g255, b255) {
    const r = r255 / 255;
    const g = g255 / 255;
    const b = b255 / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let hue = 0;
    if (d > 1e-4) {
        if (max === r) hue = ((g - b) / d) % 6;
        else if (max === g) hue = (b - r) / d + 2;
        else hue = (r - g) / d + 4;
        hue = (hue * 60 + 360) % 360;
    }

    const weights = {};
    let total = 0;
    for (const band of HSL_BAND_CENTERS_DEG) {
        let diff = Math.abs(hue - band.deg);
        if (diff > 180) diff = 360 - diff;
        const w = Math.max(0, 1 - diff / 48);
        if (w > 0.02) {
            weights[band.name] = w;
            total += w;
        }
    }
    if (total > 0) {
        for (const k of Object.keys(weights)) weights[k] /= total;
    } else {
        weights.Orange = 1.0;
    }

    return { hueDeg: hue, luma01: luma, luma255: Math.round(luma * 255), weights };
}

export function mapHistogramXToToneSlider(normX) {
    const x = Math.max(0, Math.min(1, Number(normX) || 0));
    if (x < 0.16) return { key: 'blacks', label: 'Noirs', min: -100, max: 100, stepScale: 0.45 };
    if (x < 0.38) return { key: 'shadows', label: 'Ombres', min: -100, max: 100, stepScale: 0.55 };
    if (x < 0.62) return { key: 'exposure', label: 'Exposition', min: -4, max: 4, stepScale: 0.015 };
    if (x < 0.84) return { key: 'highlights', label: 'Hautes lumières', min: -100, max: 100, stepScale: 0.55 };
    return { key: 'whites', label: 'Blancs', min: -100, max: 100, stepScale: 0.45 };
}
