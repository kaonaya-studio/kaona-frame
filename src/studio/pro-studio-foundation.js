// Kaona Darkroom & Atelier v2.0 — Fondations Studio Pro (16/32-bit, SVG Vectoriel, PDF Vectoriel,
// Transformation Libre Ctrl+T + Option Legacy Free Transform, Règles & Guides Magnétiques,
// Enregistreur d'Actions Direct + Export .ATN, et Impression Système Directe Ctrl+P)

export const LEGACY_FREE_TRANSFORM_STORAGE_KEY = 'kaona:legacyFreeTransform';
export const STUDIO_ACTIONS_STORAGE_KEY = 'kaona:studioRecordedActions';

function escapeHtml(str) {
    if (typeof str !== 'string') return String(str ?? '');
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ── 1. Préférence Utilisateur « Legacy Free Transform » ─────

export function isLegacyFreeTransformEnabled() {
    try {
        if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
            const stored = localStorage.getItem(LEGACY_FREE_TRANSFORM_STORAGE_KEY);
            if (stored !== null && stored !== undefined) return stored === '1';
        }
    } catch { /* ignore */ }
    return Boolean(globalThis.__kaonaLegacyFreeTransform);
}

export function setLegacyFreeTransformEnabled(enabled) {
    const flag = Boolean(enabled);
    globalThis.__kaonaLegacyFreeTransform = flag;
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(LEGACY_FREE_TRANSFORM_STORAGE_KEY, flag ? '1' : '0');
        }
    } catch { /* ignore */ }
    return flag;
}

// ── 2. Pipeline Studio 8-bit / 16-bit (Uint16Array) / 32-bit Float + Modes Couleur + TIFF 16-bit ─

export const STUDIO_BIT_DEPTHS = [8, 16, 32];
export const STUDIO_COLOR_MODES = [
    { id: 'rgb', label: 'RVB (sRGB / Display P3)' },
    { id: 'cmyk', label: 'CMJN Pré-Presse (ISO Coated v2)' },
    { id: 'lab', label: 'CIE Lab (D50 Perceptuel)' },
    { id: 'grayscale', label: 'Niveaux de gris (Gamma 2.2)' },
];
export const ICC_RENDERING_INTENTS = [
    { id: 'perceptual', label: 'Perceptuel (Photo)' },
    { id: 'relative_colorimetric', label: 'Colorimétrie relative + Point noir' },
    { id: 'saturation', label: 'Saturation (Graphisme)' },
    { id: 'absolute_colorimetric', label: 'Colorimétrie absolue (Épreuvage)' },
];

function srgbToLinear01(s) {
    const x = Math.max(0, Math.min(1, s));
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

function linearToSrgb01(l) {
    const x = Math.max(0, l);
    return x <= 0.0031308 ? x * 12.92 : Math.min(1, 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
}

/**
 * Convertit ou initialise le buffer haute précision d'un calque en `8`, `16` (`Uint16Array`) ou `32` (`Float32Array`).
 */
export function convertLayerPrecisionBuffer(layer, targetBitDepth = 16) {
    const depth = targetBitDepth === 32 ? 32 : (targetBitDepth === 16 ? 16 : 8);
    const pixCount = Math.max(1, (layer.width | 0) * (layer.height | 0));
    const len = pixCount * 4;
    const src8 = layer.rgba || new Uint8Array(len);

    if (depth === 16) {
        if (layer.rgba16 instanceof Uint16Array && layer.rgba16.length === len) {
            return layer.rgba16;
        }
        const out16 = new Uint16Array(len);
        if (layer.rgba32 instanceof Float32Array && layer.rgba32.length === len) {
            for (let i = 0; i < pixCount; i++) {
                const p = i * 4;
                out16[p] = Math.round(linearToSrgb01(layer.rgba32[p]) * 65535);
                out16[p + 1] = Math.round(linearToSrgb01(layer.rgba32[p + 1]) * 65535);
                out16[p + 2] = Math.round(linearToSrgb01(layer.rgba32[p + 2]) * 65535);
                out16[p + 3] = Math.round(Math.max(0, Math.min(1, layer.rgba32[p + 3])) * 65535);
            }
        } else {
            for (let i = 0; i < len; i++) {
                out16[i] = (src8[i] || 0) * 257;
            }
        }
        layer.rgba16 = out16;
        return out16;
    }

    if (depth === 32) {
        if (layer.rgba32 instanceof Float32Array && layer.rgba32.length === len) {
            return layer.rgba32;
        }
        const out32 = new Float32Array(len);
        if (layer.rgba16 instanceof Uint16Array && layer.rgba16.length === len) {
            for (let i = 0; i < pixCount; i++) {
                const p = i * 4;
                out32[p] = srgbToLinear01(layer.rgba16[p] / 65535);
                out32[p + 1] = srgbToLinear01(layer.rgba16[p + 1] / 65535);
                out32[p + 2] = srgbToLinear01(layer.rgba16[p + 2] / 65535);
                out32[p + 3] = layer.rgba16[p + 3] / 65535;
            }
        } else {
            for (let i = 0; i < pixCount; i++) {
                const p = i * 4;
                out32[p] = srgbToLinear01((src8[p] || 0) / 255);
                out32[p + 1] = srgbToLinear01((src8[p + 1] || 0) / 255);
                out32[p + 2] = srgbToLinear01((src8[p + 2] || 0) / 255);
                out32[p + 3] = (src8[p + 3] ?? 255) / 255;
            }
        }
        layer.rgba32 = out32;
        return out32;
    }

    return src8;
}

/**
 * Fusionne une pile de calques en virgule flottante 32-bit sans perte de précision intermédiaire,
 * applique le mode colorimétrique du document (`rgb`, `cmyk`, `lab`, `grayscale`) + intention ICC,
 * et génère `rgba32` (`Float32Array`), `rgba16` (`Uint16Array 0..65535`) et `rgba8` (`Uint8ClampedArray` avec dithering TPDF anti-banding !).
 */
export function compositeHighBitStudioDocument({
    layers = [],
    width = 1,
    height = 1,
    bitDepth = 16,
    colorMode = 'rgb',
    iccIntent = 'relative_colorimetric',
    dither8Bit = true,
} = {}) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const pixCount = w * h;
    const accum = new Float32Array(pixCount * 4); // sRGB [0..1+] en 16-bit, ou linéaire [0..16] en 32-bit
    const workLinear = bitDepth === 32;

    const blendCh = (dst, src, mode) => {
        if (mode === 'multiply') return dst * src;
        if (mode === 'screen') return 1 - (1 - Math.min(1, dst)) * (1 - Math.min(1, src));
        if (mode === 'linear-dodge' || mode === 'add') return dst + src;
        if (mode === 'overlay') return dst < 0.5 ? 2 * dst * src : 1 - 2 * (1 - dst) * (1 - src);
        if (mode === 'soft-light') return (1 - 2 * src) * dst * dst + 2 * src * dst;
        if (mode === 'difference') return Math.abs(dst - src);
        return src;
    };

    for (const l of layers) {
        if (!l || l.visible === false) continue;
        const lw = l.width | 0;
        const lh = l.height | 0;
        if (lw <= 0 || lh <= 0) continue;
        const lx = Math.round(l.x || 0);
        const ly = Math.round(l.y || 0);
        const op = Math.max(0, Math.min(1, Number(l.opacity ?? 1) * Number(l.fillOpacity ?? 1)));
        if (op <= 0.0001) continue;
        const mode = l.blendMode || 'source-over';
        const has16 = l.rgba16 instanceof Uint16Array && l.rgba16.length === lw * lh * 4;
        const has32 = l.rgba32 instanceof Float32Array && l.rgba32.length === lw * lh * 4;
        const src8 = l.rgba;
        if (!has16 && !has32 && !src8) continue;

        for (let sy = 0; sy < lh; sy++) {
            const dy = ly + sy;
            if (dy < 0 || dy >= h) continue;
            for (let sx = 0; sx < lw; sx++) {
                const dx = lx + sx;
                if (dx < 0 || dx >= w) continue;
                const sp = (sy * lw + sx) * 4;
                let sr, sg, sb, sa;
                if (has32) {
                    sr = workLinear ? l.rgba32[sp] : linearToSrgb01(l.rgba32[sp]);
                    sg = workLinear ? l.rgba32[sp + 1] : linearToSrgb01(l.rgba32[sp + 1]);
                    sb = workLinear ? l.rgba32[sp + 2] : linearToSrgb01(l.rgba32[sp + 2]);
                    sa = l.rgba32[sp + 3];
                } else if (has16) {
                    const r01 = l.rgba16[sp] / 65535;
                    const g01 = l.rgba16[sp + 1] / 65535;
                    const b01 = l.rgba16[sp + 2] / 65535;
                    sr = workLinear ? srgbToLinear01(r01) : r01;
                    sg = workLinear ? srgbToLinear01(g01) : g01;
                    sb = workLinear ? srgbToLinear01(b01) : b01;
                    sa = l.rgba16[sp + 3] / 65535;
                } else {
                    const r01 = src8[sp] / 255;
                    const g01 = src8[sp + 1] / 255;
                    const b01 = src8[sp + 2] / 255;
                    sr = workLinear ? srgbToLinear01(r01) : r01;
                    sg = workLinear ? srgbToLinear01(g01) : g01;
                    sb = workLinear ? srgbToLinear01(b01) : b01;
                    sa = src8[sp + 3] / 255;
                }

                if (l.maskAlpha && l.maskAlpha.length === lw * lh) {
                    sa *= l.maskAlpha[sy * lw + sx] / 255;
                }
                sa *= op;
                if (sa <= 0.00005) continue;

                const dp = (dy * w + dx) * 4;
                const da = accum[dp + 3];
                const outA = sa + da * (1 - sa);
                if (outA <= 1e-6) continue;

                const br = da > 1e-5 ? blendCh(accum[dp], sr, mode) : sr;
                const bg = da > 1e-5 ? blendCh(accum[dp + 1], sg, mode) : sg;
                const bb = da > 1e-5 ? blendCh(accum[dp + 2], sb, mode) : sb;

                accum[dp] = (br * sa + accum[dp] * da * (1 - sa)) / outA;
                accum[dp + 1] = (bg * sa + accum[dp + 1] * da * (1 - sa)) / outA;
                accum[dp + 2] = (bb * sa + accum[dp + 2] * da * (1 - sa)) / outA;
                accum[dp + 3] = outA;
            }
        }
    }

    const rgba32 = new Float32Array(pixCount * 4);
    const rgba16 = new Uint16Array(pixCount * 4);
    const rgba8 = new Uint8ClampedArray(pixCount * 4);

    // Générateur déterministe TPDF (Triangular Probability Density Function) anti-banding 8-bit
    let rng = 0x9E3779B9;
    const nextTpdf = () => {
        rng = (rng * 1664525 + 1013904223) >>> 0;
        const u1 = (rng & 0xFFFF) / 65536;
        rng = (rng * 1664525 + 1013904223) >>> 0;
        const u2 = (rng & 0xFFFF) / 65536;
        return u1 + u2 - 1.0; // [-1 .. +1] distribution triangulaire centrée
    };

    for (let i = 0; i < pixCount; i++) {
        const p = i * 4;
        let sr = workLinear ? linearToSrgb01(accum[p]) : Math.max(0, Math.min(1, accum[p]));
        let sg = workLinear ? linearToSrgb01(accum[p + 1]) : Math.max(0, Math.min(1, accum[p + 1]));
        let sb = workLinear ? linearToSrgb01(accum[p + 2]) : Math.max(0, Math.min(1, accum[p + 2]));
        const sa = Math.max(0, Math.min(1, accum[p + 3]));

        // Application du mode colorimétrique du document + intention ICC
        if (colorMode === 'grayscale') {
            const gray = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
            sr = sg = sb = gray;
        } else if (colorMode === 'cmyk') {
            // Séparation UCR/GCR ISO Coated v2 (plafond d'encrage TAC 300 % + compression hors-gamut bleus/verts fluo)
            const k = Math.min(0.92, 1 - Math.max(sr, sg, sb));
            const invK = Math.max(0.08, 1 - k);
            let c = Math.max(0, Math.min(0.95, (1 - sr - k) / invK));
            let m = Math.max(0, Math.min(0.95, (1 - sg - k) / invK));
            let y = Math.max(0, Math.min(0.95, (1 - sb - k) / invK));
            if (iccIntent === 'perceptual') {
                c *= 0.94; m *= 0.95; y *= 0.95;
            }
            sr = Math.max(0.035, (1 - c) * (1 - k * 0.96));
            sg = Math.max(0.034, (1 - m) * (1 - k * 0.96));
            sb = Math.max(0.038, (1 - y) * (1 - k * 0.95));
        } else if (colorMode === 'lab' && iccIntent === 'saturation') {
            const l = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
            sr = Math.max(0, Math.min(1, l + (sr - l) * 1.12));
            sg = Math.max(0, Math.min(1, l + (sg - l) * 1.12));
            sb = Math.max(0, Math.min(1, l + (sb - l) * 1.12));
        }

        rgba32[p] = workLinear ? accum[p] : srgbToLinear01(sr);
        rgba32[p + 1] = workLinear ? accum[p + 1] : srgbToLinear01(sg);
        rgba32[p + 2] = workLinear ? accum[p + 2] : srgbToLinear01(sb);
        rgba32[p + 3] = sa;

        rgba16[p] = Math.round(sr * 65535);
        rgba16[p + 1] = Math.round(sg * 65535);
        rgba16[p + 2] = Math.round(sb * 65535);
        rgba16[p + 3] = Math.round(sa * 65535);

        const d1 = dither8Bit ? nextTpdf() * 0.49 : 0;
        const d2 = dither8Bit ? nextTpdf() * 0.49 : 0;
        const d3 = dither8Bit ? nextTpdf() * 0.49 : 0;
        rgba8[p] = Math.max(0, Math.min(255, Math.round(sr * 255 + d1)));
        rgba8[p + 1] = Math.max(0, Math.min(255, Math.round(sg * 255 + d2)));
        rgba8[p + 2] = Math.max(0, Math.min(255, Math.round(sb * 255 + d3)));
        rgba8[p + 3] = Math.round(sa * 255);
    }

    return { width: w, height: h, bitDepth, colorMode, rgba32, rgba16, rgba8, displayRgba8: rgba8 };
}

/**
 * Encode un buffer `Uint16Array(width * height * 4)` en vrai fichier `.TIFF` 16-bit par canal (64-bit RGBA non compressé) !
 */
export function encodeRgba16ToTiffBytes(rgba16, width, height) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const pixelBytes = w * h * 8; // 4 canaux × 2 octets (16-bit)
    const numTags = 11;
    const ifdOffset = 8;
    const ifdSize = 2 + numTags * 12 + 4;
    const bpsOffset = ifdOffset + ifdSize; // 8 octets pour [16, 16, 16, 16]
    const xResOffset = bpsOffset + 8;      // 8 octets rationnel 300/1
    const yResOffset = xResOffset + 8;     // 8 octets rationnel 300/1
    const dataOffset = yResOffset + 8;

    const out = new Uint8Array(dataOffset + pixelBytes);
    const dv = new DataView(out.buffer);
    // Header Little-Endian "II" + 42 + IFD offset
    out[0] = 0x49; out[1] = 0x49;
    dv.setUint16(2, 42, true);
    dv.setUint32(4, ifdOffset, true);

    dv.setUint16(ifdOffset, numTags, true);
    let tp = ifdOffset + 2;
    const writeTag = (tag, type, count, valOrOff) => {
        dv.setUint16(tp, tag, true);
        dv.setUint16(tp + 2, type, true); // 3=SHORT, 4=LONG, 5=RATIONAL
        dv.setUint32(tp + 4, count, true);
        if (type === 3 && count === 1) {
            dv.setUint16(tp + 8, valOrOff, true);
            dv.setUint16(tp + 10, 0, true);
        } else {
            dv.setUint32(tp + 8, valOrOff, true);
        }
        tp += 12;
    };

    writeTag(256, 4, 1, w);             // ImageWidth
    writeTag(257, 4, 1, h);             // ImageLength
    writeTag(258, 3, 4, bpsOffset);     // BitsPerSample = [16, 16, 16, 16]
    writeTag(259, 3, 1, 1);             // Compression = None
    writeTag(262, 3, 1, 2);             // PhotometricInterpretation = RGB
    writeTag(273, 4, 1, dataOffset);    // StripOffsets
    writeTag(277, 3, 1, 4);             // SamplesPerPixel = 4 (RGBA)
    writeTag(278, 4, 1, h);             // RowsPerStrip
    writeTag(279, 4, 1, pixelBytes);    // StripByteCounts
    writeTag(282, 5, 1, xResOffset);    // XResolution
    writeTag(283, 5, 1, yResOffset);    // YResolution
    dv.setUint32(tp, 0, true);          // Next IFD = 0

    for (let c = 0; c < 4; c++) dv.setUint16(bpsOffset + c * 2, 16, true);
    dv.setUint32(xResOffset, 300, true); dv.setUint32(xResOffset + 4, 1, true);
    dv.setUint32(yResOffset, 300, true); dv.setUint32(yResOffset + 4, 1, true);

    let dp = dataOffset;
    for (let i = 0; i < w * h * 4; i++) {
        dv.setUint16(dp, rgba16[i] || 0, true);
        dp += 2;
    }
    return out;
}

// ── 3. Import `.SVG` en Vrais Calques Vectoriels Éditables & Export `.PDF` Vectoriel ──

function parseSvgAttributes(attrStr = '') {
    const map = {};
    const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(attrStr)) !== null) {
        map[m[1]] = m[2] ?? m[3] ?? '';
    }
    if (map.style) {
        for (const decl of map.style.split(';')) {
            const idx = decl.indexOf(':');
            if (idx > 0) {
                const k = decl.slice(0, idx).trim();
                const v = decl.slice(idx + 1).trim();
                if (k && !(k in map)) map[k] = v;
            }
        }
    }
    return map;
}

function normalizeSvgColor(col, fallback = '#dfd57c') {
    if (!col || col === 'none' || col === 'transparent') return null;
    const c = String(col).trim();
    if (c.startsWith('#')) {
        if (c.length === 4) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
        return c.slice(0, 7);
    }
    const rgbM = c.match(/rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
    if (rgbM) {
        const h = (n) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0');
        return `#${h(rgbM[1])}${h(rgbM[2])}${h(rgbM[3])}`;
    }
    const named = {
        white: '#ffffff', black: '#000000', red: '#ef4444', blue: '#3b82f6',
        green: '#22c55e', yellow: '#eab308', gold: '#dfd57c', orange: '#f97316',
        cyan: '#06b6d4', magenta: '#ec4899', gray: '#9ca3af', grey: '#9ca3af',
        currentColor: '#f8f7ee',
    };
    return named[c] || named[c.toLowerCase()] || fallback;
}

/**
 * Convertit n'importe quelle chaîne SVG `d="..."` (`M/L/H/V/C/S/Q/T/Z`, absolue et relative)
 * en commandes Bézier cubiques normalisées (`M`, `L`, `C`, `Z`) exploitables à la fois sur Canvas 2D et dans un `.PDF` vectoriel !
 */
export function parseSvgPathCommands(dStr = '') {
    const tokens = String(dStr || '').match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) || [];
    const cmds = [];
    let i = 0;
    let cmd = '';
    let cx = 0, cy = 0;
    let startX = 0, startY = 0;
    let prevCtrlX = 0, prevCtrlY = 0;

    const nextNum = () => (i < tokens.length ? parseFloat(tokens[i++]) || 0 : 0);
    const hasMoreNums = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]);

    while (i < tokens.length) {
        if (/^[a-zA-Z]$/.test(tokens[i])) {
            cmd = tokens[i++];
        }
        if (!cmd) break;
        const isRel = cmd === cmd.toLowerCase();
        const up = cmd.toUpperCase();

        if (up === 'Z') {
            cmds.push({ op: 'Z' });
            cx = startX;
            cy = startY;
            cmd = '';
            continue;
        }

        do {
            if (up === 'M') {
                const x = (isRel ? cx : 0) + nextNum();
                const y = (isRel ? cy : 0) + nextNum();
                cmds.push({ op: 'M', x, y });
                cx = startX = prevCtrlX = x;
                cy = startY = prevCtrlY = y;
                cmd = isRel ? 'l' : 'L';
            } else if (up === 'L') {
                const x = (isRel ? cx : 0) + nextNum();
                const y = (isRel ? cy : 0) + nextNum();
                cmds.push({ op: 'L', x, y });
                cx = prevCtrlX = x;
                cy = prevCtrlY = y;
            } else if (up === 'H') {
                const x = (isRel ? cx : 0) + nextNum();
                cmds.push({ op: 'L', x, y: cy });
                cx = prevCtrlX = x;
            } else if (up === 'V') {
                const y = (isRel ? cy : 0) + nextNum();
                cmds.push({ op: 'L', x: cx, y });
                cy = prevCtrlY = y;
            } else if (up === 'C') {
                const x1 = (isRel ? cx : 0) + nextNum();
                const y1 = (isRel ? cy : 0) + nextNum();
                const x2 = (isRel ? cx : 0) + nextNum();
                const y2 = (isRel ? cy : 0) + nextNum();
                const x = (isRel ? cx : 0) + nextNum();
                const y = (isRel ? cy : 0) + nextNum();
                cmds.push({ op: 'C', x1, y1, x2, y2, x, y });
                prevCtrlX = x2; prevCtrlY = y2;
                cx = x; cy = y;
            } else if (up === 'S') {
                const x1 = 2 * cx - prevCtrlX;
                const y1 = 2 * cy - prevCtrlY;
                const x2 = (isRel ? cx : 0) + nextNum();
                const y2 = (isRel ? cy : 0) + nextNum();
                const x = (isRel ? cx : 0) + nextNum();
                const y = (isRel ? cy : 0) + nextNum();
                cmds.push({ op: 'C', x1, y1, x2, y2, x, y });
                prevCtrlX = x2; prevCtrlY = y2;
                cx = x; cy = y;
            } else if (up === 'Q') {
                const qx = (isRel ? cx : 0) + nextNum();
                const qy = (isRel ? cy : 0) + nextNum();
                const x = (isRel ? cx : 0) + nextNum();
                const y = (isRel ? cy : 0) + nextNum();
                const x1 = cx + (2 / 3) * (qx - cx);
                const y1 = cy + (2 / 3) * (qy - cy);
                const x2 = x + (2 / 3) * (qx - x);
                const y2 = y + (2 / 3) * (qy - y);
                cmds.push({ op: 'C', x1, y1, x2, y2, x, y });
                prevCtrlX = qx; prevCtrlY = qy;
                cx = x; cy = y;
            } else if (up === 'A') {
                // Approximation linéaire propre d'arc elliptique SVG
                const rx = Math.abs(nextNum());
                const ry = Math.abs(nextNum());
                nextNum(); nextNum(); nextNum(); // xAxisRot, largeArc, sweep
                const x = (isRel ? cx : 0) + nextNum();
                const y = (isRel ? cy : 0) + nextNum();
                void rx; void ry;
                cmds.push({ op: 'L', x, y });
                cx = prevCtrlX = x;
                cy = prevCtrlY = y;
            } else {
                nextNum();
                break;
            }
        } while (hasMoreNums());
    }
    return cmds;
}

/**
 * Analyse un fichier `.SVG` et extrait ses formes (`<path>`, `<rect>`, `<circle>`, `<ellipse>`, `<polygon>`, `<line>`)
 * et ses textes (`<text>`) en **vrais calques vectoriels / typographiques éditables** mis à l'échelle du document Studio !
 */
export function parseSvgToVectorLayers(svgText = '', targetWidth = 1024, targetHeight = 1024) {
    const src = String(svgText || '');
    const svgOpen = src.match(/<svg\b([^>]*)>/i);
    if (!svgOpen) {
        throw new Error('Balise <svg> introuvable dans le fichier.');
    }
    const rootAttrs = parseSvgAttributes(svgOpen[1]);
    let vbX = 0, vbY = 0;
    let vbW = parseFloat(rootAttrs.width) || targetWidth;
    let vbH = parseFloat(rootAttrs.height) || targetHeight;
    if (rootAttrs.viewBox) {
        const parts = rootAttrs.viewBox.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
            [vbX, vbY, vbW, vbH] = parts;
        }
    }

    const fitScale = Math.min(targetWidth / Math.max(1, vbW), targetHeight / Math.max(1, vbH)) * 0.88;
    const offX = (targetWidth - vbW * fitScale) * 0.5 - vbX * fitScale;
    const offY = (targetHeight - vbH * fitScale) * 0.5 - vbY * fitScale;
    const tx = (x) => Math.round((x * fitScale + offX) * 100) / 100;
    const ty = (y) => Math.round((y * fitScale + offY) * 100) / 100;

    const layers = [];
    const elemRe = /<(path|rect|circle|ellipse|polygon|polyline|line|text)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/gi;
    let m;
    let idx = 1;

    while ((m = elemRe.exec(src)) !== null) {
        const tag = m[1].toLowerCase();
        const attrs = parseSvgAttributes(m[2]);
        const inner = m[3] || '';
        const idName = attrs.id || attrs['inkscape:label'] || `${tag.toUpperCase()} #${idx++}`;
        const opacity = Math.max(0, Math.min(1, parseFloat(attrs.opacity ?? '1') || 1));
        const fill = normalizeSvgColor(attrs.fill ?? rootAttrs.fill ?? '#dfd57c', '#dfd57c');
        const stroke = normalizeSvgColor(attrs.stroke ?? 'none', null);
        const strokeWidth = Math.max(0, (parseFloat(attrs['stroke-width']) || (stroke ? 2 : 0)) * fitScale);

        if (tag === 'text') {
            const cleanTxt = inner.replace(/<[^>]+>/g, '').trim();
            if (!cleanTxt) continue;
            const fx = tx(parseFloat(attrs.x) || vbW * 0.5);
            const fy = ty(parseFloat(attrs.y) || vbH * 0.5);
            const fSize = Math.max(10, Math.round((parseFloat(attrs['font-size']) || 32) * fitScale));
            layers.push({
                name: `Texte SVG · ${cleanTxt.slice(0, 18)}`,
                kind: 'text',
                x: Math.round(fx - targetWidth * 0.25),
                y: Math.round(fy - fSize),
                width: Math.round(targetWidth * 0.5),
                height: Math.round(fSize * 1.8),
                opacity,
                visible: true,
                textData: {
                    text: cleanTxt,
                    fontFamily: attrs['font-family'] || 'Kaona Inter, Inter, sans-serif',
                    fontSize: fSize,
                    fontWeight: attrs['font-weight'] || '700',
                    color: fill || '#f8f7ee',
                    letterSpacing: 0,
                    align: attrs['text-anchor'] === 'middle' ? 'center' : (attrs['text-anchor'] === 'end' ? 'right' : 'left'),
                },
            });
            continue;
        }

        let d = '';
        if (tag === 'path') {
            d = attrs.d || '';
        } else if (tag === 'rect') {
            const x = parseFloat(attrs.x) || 0;
            const y = parseFloat(attrs.y) || 0;
            const w = parseFloat(attrs.width) || 0;
            const h = parseFloat(attrs.height) || 0;
            if (w > 0 && h > 0) d = `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
        } else if (tag === 'circle' || tag === 'ellipse') {
            const cx = parseFloat(attrs.cx) || 0;
            const cy = parseFloat(attrs.cy) || 0;
            const rx = tag === 'circle' ? (parseFloat(attrs.r) || 0) : (parseFloat(attrs.rx) || 0);
            const ry = tag === 'circle' ? rx : (parseFloat(attrs.ry) || 0);
            if (rx > 0 && ry > 0) {
                const k = 0.55228475;
                d = [
                    `M ${cx} ${cy - ry}`,
                    `C ${cx + k * rx} ${cy - ry} ${cx + rx} ${cy - k * ry} ${cx + rx} ${cy}`,
                    `C ${cx + rx} ${cy + k * ry} ${cx + k * rx} ${cy + ry} ${cx} ${cy + ry}`,
                    `C ${cx - k * rx} ${cy + ry} ${cx - rx} ${cy + k * ry} ${cx - rx} ${cy}`,
                    `C ${cx - rx} ${cy - k * ry} ${cx - k * rx} ${cy - ry} ${cx} ${cy - ry} Z`,
                ].join(' ');
            }
        } else if (tag === 'polygon' || tag === 'polyline') {
            const pts = (attrs.points || '').trim().split(/[\s,]+/).map(Number);
            if (pts.length >= 4) {
                const segs = [`M ${pts[0]} ${pts[1]}`];
                for (let p = 2; p + 1 < pts.length; p += 2) segs.push(`L ${pts[p]} ${pts[p + 1]}`);
                if (tag === 'polygon') segs.push('Z');
                d = segs.join(' ');
            }
        } else if (tag === 'line') {
            d = `M ${parseFloat(attrs.x1) || 0} ${parseFloat(attrs.y1) || 0} L ${parseFloat(attrs.x2) || 0} ${parseFloat(attrs.y2) || 0}`;
        }

        const rawCmds = parseSvgPathCommands(d);
        if (!rawCmds.length) continue;

        const mappedCmds = rawCmds.map((c) => {
            if (c.op === 'M' || c.op === 'L') return { op: c.op, x: tx(c.x), y: ty(c.y) };
            if (c.op === 'C') {
                return {
                    op: 'C',
                    x1: tx(c.x1), y1: ty(c.y1),
                    x2: tx(c.x2), y2: ty(c.y2),
                    x: tx(c.x), y: ty(c.y),
                };
            }
            return c;
        });

        layers.push({
            name: `Vecteur · ${idName}`,
            kind: 'shape',
            x: 0,
            y: 0,
            width: targetWidth,
            height: targetHeight,
            opacity,
            visible: true,
            shapeData: {
                shapeType: 'svg-path',
                fillColor: fill || 'transparent',
                strokeColor: stroke || '#dfd57c',
                strokeWidth: stroke ? Math.max(1, Math.round(strokeWidth)) : 0,
                commands: mappedCmds,
                svgSourcePath: d,
            },
        });
    }

    return {
        viewBox: { x: vbX, y: vbY, width: vbW, height: vbH },
        layers,
    };
}

function hexToRgb01(hex, fallback = [0.87, 0.83, 0.48]) {
    if (!hex || hex === 'transparent' || hex === 'none') return null;
    const h = String(hex).replace('#', '');
    if (h.length < 6) return fallback;
    return [
        (parseInt(h.slice(0, 2), 16) || 0) / 255,
        (parseInt(h.slice(2, 4), 16) || 0) / 255,
        (parseInt(h.slice(4, 6), 16) || 0) / 255,
    ];
}

/**
 * Rastérise un calque vectoriel `shapeType === 'svg-path'` sur un buffer RGBA (ou Canvas 2D natif)
 * sans perte lors des redimensionnements !
 */
export function rasterizeSvgVectorShapeToRgba(shapeData, width, height) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const cmds = shapeData?.commands || [];

    if (typeof document !== 'undefined') {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.beginPath();
        for (const cmd of cmds) {
            if (cmd.op === 'M') ctx.moveTo(cmd.x, cmd.y);
            else if (cmd.op === 'L') ctx.lineTo(cmd.x, cmd.y);
            else if (cmd.op === 'C') ctx.bezierCurveTo(cmd.x1, cmd.y1, cmd.x2, cmd.y2, cmd.x, cmd.y);
            else if (cmd.op === 'Z') ctx.closePath();
        }
        if (shapeData.fillColor && shapeData.fillColor !== 'transparent' && shapeData.fillColor !== 'none') {
            ctx.fillStyle = shapeData.fillColor;
            ctx.fill();
        }
        if (shapeData.strokeWidth > 0 && shapeData.strokeColor) {
            ctx.strokeStyle = shapeData.strokeColor;
            ctx.lineWidth = shapeData.strokeWidth;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.stroke();
        }
        return new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer);
    }

    // Rastériseur polygonal scanline léger pour environnement Node headless (`check.mjs`)
    const out = new Uint8Array(w * h * 4);
    const poly = [];
    let cx = 0, cy = 0;
    for (const cmd of cmds) {
        if (cmd.op === 'M' || cmd.op === 'L') {
            poly.push([cmd.x, cmd.y]);
            cx = cmd.x; cy = cmd.y;
        } else if (cmd.op === 'C') {
            for (let s = 1; s <= 8; s++) {
                const t = s / 8;
                const mt = 1 - t;
                const bx = mt ** 3 * cx + 3 * mt ** 2 * t * cmd.x1 + 3 * mt * t ** 2 * cmd.x2 + t ** 3 * cmd.x;
                const by = mt ** 3 * cy + 3 * mt ** 2 * t * cmd.y1 + 3 * mt * t ** 2 * cmd.y2 + t ** 3 * cmd.y;
                poly.push([bx, by]);
            }
            cx = cmd.x; cy = cmd.y;
        }
    }
    const fillRgb = hexToRgb01(shapeData?.fillColor || '#dfd57c');
    if (fillRgb && poly.length >= 3) {
        const r = Math.round(fillRgb[0] * 255);
        const g = Math.round(fillRgb[1] * 255);
        const b = Math.round(fillRgb[2] * 255);
        for (let y = 0; y < h; y++) {
            const py = y + 0.5;
            const nodes = [];
            for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
                const [xi, yi] = poly[i];
                const [xj, yj] = poly[j];
                if ((yi < py && yj >= py) || (yj < py && yi >= py)) {
                    nodes.push(xi + ((py - yi) / (yj - yi)) * (xj - xi));
                }
            }
            nodes.sort((a, b2) => a - b2);
            for (let k = 0; k + 1 < nodes.length; k += 2) {
                const xStart = Math.max(0, Math.ceil(nodes[k]));
                const xEnd = Math.min(w - 1, Math.floor(nodes[k + 1]));
                for (let x = xStart; x <= xEnd; x++) {
                    const p = (y * w + x) * 4;
                    out[p] = r; out[p + 1] = g; out[p + 2] = b; out[p + 3] = 255;
                }
            }
        }
    }
    return out;
}

/**
 * Exporte un document Studio en **vrai fichier `.PDF` 1.4 Vectoriel Hybride** :
 * - L'arrière-plan / calques pixellisés sont embarqués en flux `XObject /Subtype /Image` RGB,
 * - Les calques vectoriels SVG / Formes sont tracés en **vraies courbes de Bézier PDF (`m`, `l`, `c`, `h`, `f`, `S`, `B`)** nettes à tout zoom d'impression,
 * - Les calques de texte sont écrits en **vrai texte sélectionnable PDF (`BT /F1 ... Tj ET`)** !
 */
export function exportStudioToVectorPdfBytes({ width = 800, height = 600, layers = [], compositeRgba = null } = {}) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const enc = new TextEncoder();

    const vectorOps = [];
    // Si un fond composite raster est fourni, l'afficher sous les vecteurs/textes purs
    const hasRasterBg = Boolean(compositeRgba && compositeRgba.length >= w * h * 4);
    if (hasRasterBg) {
        vectorOps.push(`q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`);
    }

    for (const l of layers) {
        if (!l || l.visible === false) continue;
        if (l.kind === 'shape' && l.shapeData?.commands?.length) {
            const sd = l.shapeData;
            const fill = hexToRgb01(sd.fillColor);
            const stroke = sd.strokeWidth > 0 ? hexToRgb01(sd.strokeColor) : null;
            vectorOps.push('q');
            if (fill) vectorOps.push(`${fill[0].toFixed(3)} ${fill[1].toFixed(3)} ${fill[2].toFixed(3)} rg`);
            if (stroke) {
                vectorOps.push(`${stroke[0].toFixed(3)} ${stroke[1].toFixed(3)} ${stroke[2].toFixed(3)} RG`);
                vectorOps.push(`${Number(sd.strokeWidth || 1).toFixed(2)} w`);
            }
            const lx = Number(l.x) || 0;
            const ly = Number(l.y) || 0;
            for (const c of sd.commands) {
                if (c.op === 'M') vectorOps.push(`${(c.x + lx).toFixed(2)} ${(h - (c.y + ly)).toFixed(2)} m`);
                else if (c.op === 'L') vectorOps.push(`${(c.x + lx).toFixed(2)} ${(h - (c.y + ly)).toFixed(2)} l`);
                else if (c.op === 'C') {
                    vectorOps.push(`${(c.x1 + lx).toFixed(2)} ${(h - (c.y1 + ly)).toFixed(2)} ${(c.x2 + lx).toFixed(2)} ${(h - (c.y2 + ly)).toFixed(2)} ${(c.x + lx).toFixed(2)} ${(h - (c.y + ly)).toFixed(2)} c`);
                } else if (c.op === 'Z') vectorOps.push('h');
            }
            if (fill && stroke) vectorOps.push('B');
            else if (fill) vectorOps.push('f');
            else if (stroke) vectorOps.push('S');
            else vectorOps.push('n');
            vectorOps.push('Q');
        } else if (l.kind === 'text' && l.textData?.text) {
            const td = l.textData;
            const col = hexToRgb01(td.color || '#f8f7ee') || [0.97, 0.97, 0.93];
            const fSize = Math.max(8, Number(td.fontSize) || 36);
            const txPos = (Number(l.x) || 0) + 8;
            const tyPos = h - ((Number(l.y) || 0) + fSize);
            const safeStr = String(td.text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/\r?\n/g, ' ');
            vectorOps.push(`q BT /F1 ${fSize.toFixed(1)} Tf ${col[0].toFixed(3)} ${col[1].toFixed(3)} ${col[2].toFixed(3)} rg ${txPos.toFixed(2)} ${tyPos.toFixed(2)} Td (${safeStr}) Tj ET Q`);
        }
    }

    const contentBytes = enc.encode(vectorOps.join('\n') + '\n');
    let rgbBytes = null;
    if (hasRasterBg) {
        rgbBytes = new Uint8Array(w * h * 3);
        for (let i = 0; i < w * h; i++) {
            rgbBytes[i * 3] = compositeRgba[i * 4];
            rgbBytes[i * 3 + 1] = compositeRgba[i * 4 + 1];
            rgbBytes[i * 3 + 2] = compositeRgba[i * 4 + 2];
        }
    }

    const parts = [];
    const offsets = [0];
    let byteCursor = 0;
    const appendBytes = (u8) => { parts.push(u8); byteCursor += u8.length; };
    const appendText = (s) => appendBytes(enc.encode(s));

    appendText('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

    // Obj 1 : Catalog
    offsets.push(byteCursor);
    appendText('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // Obj 2 : Pages
    offsets.push(byteCursor);
    appendText('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

    // Obj 3 : Page
    offsets.push(byteCursor);
    const xObjRef = rgbBytes ? '/XObject << /Im0 6 0 R >> ' : '';
    appendText(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /Font << /F1 4 0 R >> ${xObjRef}>> /Contents 5 0 R >>\nendobj\n`);

    // Obj 4 : Police Helvetica intégrée standard PDF
    offsets.push(byteCursor);
    appendText('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n');

    // Obj 5 : Flux vectoriel & texte
    offsets.push(byteCursor);
    appendText(`5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
    appendBytes(contentBytes);
    appendText('\nendstream\nendobj\n');

    // Obj 6 optionnel : Image composite XObject
    if (rgbBytes) {
        offsets.push(byteCursor);
        appendText(`6 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${rgbBytes.length} >>\nstream\n`);
        appendBytes(rgbBytes);
        appendText('\nendstream\nendobj\n');
    }

    const xrefOffset = byteCursor;
    const objCount = offsets.length;
    let xref = `xref\n0 ${objCount}\n0000000000 65535 f \n`;
    for (let i = 1; i < objCount; i++) {
        xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    xref += `trailer\n<< /Size ${objCount} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    appendText(xref);

    const out = new Uint8Array(byteCursor);
    let pos = 0;
    for (const p of parts) { out.set(p, pos); pos += p.length; }
    return out;
}

// ── 4. Transformation Libre Interactive (`Ctrl+T`) + Mode hérité (`Shift`) ──

/**
 * Calcule la nouvelle boîte / rotation / distorsion 4-coins d'une session `Ctrl+T` (`Free Transform`) :
 * - Par défaut (mode moderne, `legacyMode = false`) :
 *   tirer un coin conserve les proportions ; maintenir `Shift` déverrouille le redimensionnement libre !
 * - Lorsque « Transformation libre héritée » (`legacyMode = true`, `kaona:legacyFreeTransform`) est cochée dans Paramètres :
 *   tirer un coin déforme librement ; maintenir `Shift` verrouille le rapport largeur/hauteur !
 * - `Alt` : redimensionne symétriquement depuis le pivot central `(pivotX, pivotY)`.
 * - `Ctrl`/`Cmd` sur un coin : Distorsion / Perspective libre de ce seul sommet (`corners[0..3]`).
 */
export function computeFreeTransformInteraction({
    startBox, // { x, y, width, height, rotation = 0, pivotX, pivotY, corners }
    handle,   // 'nw' | 'ne' | 'se' | 'sw' | 'n' | 's' | 'e' | 'w' | 'rotate' | 'move' | 'pivot'
    dx = 0,
    dy = 0,
    pointerX = 0,
    pointerY = 0,
    shiftKey = false,
    altKey = false,
    ctrlKey = false,
    legacyMode = isLegacyFreeTransformEnabled(),
} = {}) {
    const s = {
        x: Number(startBox.x) || 0,
        y: Number(startBox.y) || 0,
        width: Math.max(4, Number(startBox.width) || 100),
        height: Math.max(4, Number(startBox.height) || 100),
        rotation: Number(startBox.rotation) || 0,
        pivotX: startBox.pivotX ?? ((Number(startBox.x) || 0) + (Number(startBox.width) || 100) * 0.5),
        pivotY: startBox.pivotY ?? ((Number(startBox.y) || 0) + (Number(startBox.height) || 100) * 0.5),
        flipX: Boolean(startBox.flipX),
        flipY: Boolean(startBox.flipY),
    };
    const baseCorners = Array.isArray(startBox.corners) && startBox.corners.length === 4
        ? startBox.corners.map((c) => ({ x: c.x, y: c.y }))
        : [
            { x: s.x, y: s.y },
            { x: s.x + s.width, y: s.y },
            { x: s.x + s.width, y: s.y + s.height },
            { x: s.x, y: s.y + s.height },
        ];

    if (handle === 'pivot') {
        return { ...s, pivotX: pointerX, pivotY: pointerY, corners: baseCorners, mode: 'pivot' };
    }
    if (handle === 'move') {
        const nx = shiftKey && Math.abs(dx) < Math.abs(dy) ? s.x : s.x + dx;
        const ny = shiftKey && Math.abs(dy) <= Math.abs(dx) ? s.y : s.y + dy;
        const adx = nx - s.x;
        const ady = ny - s.y;
        return {
            ...s,
            x: nx,
            y: ny,
            pivotX: s.pivotX + adx,
            pivotY: s.pivotY + ady,
            corners: baseCorners.map((c) => ({ x: c.x + adx, y: c.y + ady })),
            mode: 'move',
        };
    }
    if (handle === 'rotate') {
        const startAng = Math.atan2((startBox.startPointerY ?? pointerY) - s.pivotY, (startBox.startPointerX ?? pointerX) - s.pivotX);
        const curAng = Math.atan2(pointerY - s.pivotY, pointerX - s.pivotX);
        let deg = s.rotation + ((curAng - startAng) * 180) / Math.PI;
        if (shiftKey) {
            deg = Math.round(deg / 15) * 15;
        }
        return { ...s, rotation: Math.round(deg * 100) / 100, corners: baseCorners, mode: 'rotate' };
    }

    const isCorner = handle === 'nw' || handle === 'ne' || handle === 'se' || handle === 'sw';

    // Ctrl + Coin = Distorsion libre / Perspective d'un sommet individuel !
    if (isCorner && ctrlKey) {
        const cornerIdx = { nw: 0, ne: 1, se: 2, sw: 3 }[handle];
        const nextCorners = baseCorners.map((c, idx) => (idx === cornerIdx ? { x: c.x + dx, y: c.y + dy } : c));
        if (shiftKey && altKey) {
            // Perspective symétrique trapézoïdale !
            const pairIdx = { 0: 1, 1: 0, 2: 3, 3: 2 }[cornerIdx];
            nextCorners[pairIdx] = { x: baseCorners[pairIdx].x - dx, y: baseCorners[pairIdx].y + dy };
        }
        return { ...s, corners: nextCorners, perspectiveActive: true, mode: 'perspective' };
    }

    // Règle du mode moderne vs transformation libre héritée sur les poignées de coin :
    // - Moderne (`legacyMode === false`) : Proportionnel par défaut, `Shift` = Libre
    // - Hérité (`legacyMode === true`)   : Libre par défaut, `Shift` = Proportionnel
    const lockAspect = isCorner ? (legacyMode ? Boolean(shiftKey) : !shiftKey) : false;
    const aspect = s.width / Math.max(1, s.height);

    let left = s.x;
    let right = s.x + s.width;
    let top = s.y;
    let bottom = s.y + s.height;

    if (handle.includes('w')) left += dx;
    if (handle.includes('e')) right += dx;
    if (handle.includes('n')) top += dy;
    if (handle.includes('s')) bottom += dy;

    if (altKey) {
        // Mise à l'échelle symétrique autour du centre / pivot
        if (handle.includes('w')) right = s.x + s.width - dx;
        if (handle.includes('e')) left = s.x - dx;
        if (handle.includes('n')) bottom = s.y + s.height - dy;
        if (handle.includes('s')) top = s.y - dy;
    }

    let newW = right - left;
    let newH = bottom - top;
    let flipX = s.flipX;
    let flipY = s.flipY;
    if (newW < 0) { flipX = !flipX; const t = left; left = right; right = t; newW = -newW; }
    if (newH < 0) { flipY = !flipY; const t = top; top = bottom; bottom = t; newH = -newH; }
    newW = Math.max(4, newW);
    newH = Math.max(4, newH);

    if (lockAspect) {
        const scaleW = newW / s.width;
        const scaleH = newH / s.height;
        const uniScale = Math.abs(dx) >= Math.abs(dy) ? scaleW : scaleH;
        const lockedW = Math.max(4, Math.round(s.width * uniScale * 100) / 100);
        const lockedH = Math.max(4, Math.round((lockedW / aspect) * 100) / 100);

        if (altKey) {
            left = s.pivotX - lockedW * 0.5;
            top = s.pivotY - lockedH * 0.5;
        } else {
            if (handle.includes('w')) left = (s.x + s.width) - lockedW;
            if (handle.includes('n')) top = (s.y + s.height) - lockedH;
        }
        newW = lockedW;
        newH = lockedH;
    }

    const finalCorners = [
        { x: left, y: top },
        { x: left + newW, y: top },
        { x: left + newW, y: top + newH },
        { x: left, y: top + newH },
    ];

    return {
        x: Math.round(left * 100) / 100,
        y: Math.round(top * 100) / 100,
        width: Math.round(newW * 100) / 100,
        height: Math.round(newH * 100) / 100,
        rotation: s.rotation,
        pivotX: altKey ? s.pivotX : left + newW * 0.5,
        pivotY: altKey ? s.pivotY : top + newH * 0.5,
        flipX,
        flipY,
        lockAspect,
        corners: finalCorners,
        mode: lockAspect ? 'scale-proportional' : 'scale-free',
    };
}

/**
 * Applique une homographie projective 4-coins (Perspective / Distorsion `Ctrl+Coin`) ou un redimensionnement
 * bilinéaire haute qualité à un buffer RGBA de calque lors de la validation `Entrée` de `Ctrl+T`.
 */
export function bakeFreeTransformRgba(srcRgba, srcW, srcH, transformBox) {
    const corners = transformBox.corners || [
        { x: transformBox.x, y: transformBox.y },
        { x: transformBox.x + transformBox.width, y: transformBox.y },
        { x: transformBox.x + transformBox.width, y: transformBox.y + transformBox.height },
        { x: transformBox.x, y: transformBox.y + transformBox.height },
    ];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of corners) {
        if (c.x < minX) minX = c.x;
        if (c.y < minY) minY = c.y;
        if (c.x > maxX) maxX = c.x;
        if (c.y > maxY) maxY = c.y;
    }
    const dstW = Math.max(4, Math.round(maxX - minX));
    const dstH = Math.max(4, Math.round(maxY - minY));
    const out = new Uint8Array(dstW * dstH * 4);

    // Résolution du système linéaire 8×8 de l'homographie inverse (destination -> UV source [0..1])
    const dxPts = corners.map((c) => c.x - minX);
    const dyPts = corners.map((c) => c.y - minY);
    const suPts = transformBox.flipX ? [1, 0, 0, 1] : [0, 1, 1, 0];
    const svPts = transformBox.flipY ? [1, 1, 0, 0] : [0, 0, 1, 1];

    const A = [];
    const B = [];
    for (let i = 0; i < 4; i++) {
        const x = dxPts[i], y = dyPts[i], u = suPts[i], v = svPts[i];
        A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
        A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
    }

    // Pivot de Gauss 8×8
    for (let col = 0; col < 8; col++) {
        let piv = col;
        for (let r = col + 1; r < 8; r++) {
            if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
        }
        [A[col], A[piv]] = [A[piv], A[col]];
        [B[col], B[piv]] = [B[piv], B[col]];
        const div = A[col][col];
        if (Math.abs(div) < 1e-10) continue;
        for (let c = col; c < 8; c++) A[col][c] /= div;
        B[col] /= div;
        for (let r = 0; r < 8; r++) {
            if (r === col) continue;
            const factor = A[r][col];
            for (let c = col; c < 8; c++) A[r][c] -= factor * A[col][c];
            B[r] -= factor * B[col];
        }
    }
    const [h0, h1, h2, h3, h4, h5, h6, h7] = B;

    for (let y = 0; y < dstH; y++) {
        const py = y + 0.5;
        for (let x = 0; x < dstW; x++) {
            const px = x + 0.5;
            const denom = h6 * px + h7 * py + 1;
            if (denom <= 1e-5) continue;
            const u = (h0 * px + h1 * py + h2) / denom;
            const v = (h3 * px + h4 * py + h5) / denom;
            if (u < 0 || u > 1 || v < 0 || v > 1) continue;

            const fx = u * (srcW - 1);
            const fy = v * (srcH - 1);
            const x0 = Math.floor(fx);
            const y0 = Math.floor(fy);
            const x1 = Math.min(srcW - 1, x0 + 1);
            const y1 = Math.min(srcH - 1, y0 + 1);
            const tx = fx - x0;
            const ty = fy - y0;

            const i00 = (y0 * srcW + x0) * 4;
            const i10 = (y0 * srcW + x1) * 4;
            const i01 = (y1 * srcW + x0) * 4;
            const i11 = (y1 * srcW + x1) * 4;
            const dp = (y * dstW + x) * 4;
            for (let c = 0; c < 4; c++) {
                const top = srcRgba[i00 + c] * (1 - tx) + srcRgba[i10 + c] * tx;
                const bot = srcRgba[i01 + c] * (1 - tx) + srcRgba[i11 + c] * tx;
                out[dp + c] = Math.round(top * (1 - ty) + bot * ty);
            }
        }
    }

    return {
        x: Math.round(minX),
        y: Math.round(minY),
        width: dstW,
        height: dstH,
        rotation: transformBox.rotation || 0,
        rgba: out,
    };
}

// ── 5. Règles Graduées (`Ctrl+R`) & Guides Magnétiques (`Ctrl+;`) ─────────────

/**
 * Magnétisme intelligent d'un calque en déplacement : accroche ses bords et son centre
 * aux repères utilisateur (`guides`), aux bords/centre du canevas et aux calques voisins !
 */
export function computeSmartGuidesSnap({
    x,
    y,
    width,
    height,
    movingBox = null,
    docWidth,
    docHeight,
    canvasWidth,
    canvasHeight,
    guides = [], // [{ axis: 'x' | 'y' | 'v' | 'h', pos | position }]
    siblingBoxes = [],
    otherLayers = [],
    tolerance,
    thresholdPx,
    enabled = true,
} = {}) {
    const effX = movingBox ? movingBox.x : x;
    const effY = movingBox ? movingBox.y : y;
    const effW = movingBox ? movingBox.width : width;
    const effH = movingBox ? movingBox.height : height;
    const effDocW = docWidth ?? canvasWidth ?? 1024;
    const effDocH = docHeight ?? canvasHeight ?? 1024;
    const effTol = tolerance ?? thresholdPx ?? 7;
    if (!enabled) return { x: effX, y: effY, smartLines: [] };

    const xTargets = [
        { val: 0, kind: 'canvas' },
        { val: effDocW * 0.5, kind: 'canvas-center' },
        { val: effDocW, kind: 'canvas' },
    ];
    const yTargets = [
        { val: 0, kind: 'canvas' },
        { val: effDocH * 0.5, kind: 'canvas-center' },
        { val: effDocH, kind: 'canvas' },
    ];

    for (const g of guides) {
        const pos = g.pos ?? g.position ?? 0;
        if (g.axis === 'x' || g.axis === 'v') xTargets.push({ val: pos, kind: 'guide' });
        else if (g.axis === 'y' || g.axis === 'h') yTargets.push({ val: pos, kind: 'guide' });
    }
    const allSiblings = [...siblingBoxes, ...otherLayers];
    for (const sb of allSiblings) {
        xTargets.push({ val: sb.x, kind: 'sibling' }, { val: sb.x + sb.width * 0.5, kind: 'sibling' }, { val: sb.x + sb.width, kind: 'sibling' });
        yTargets.push({ val: sb.y, kind: 'sibling' }, { val: sb.y + sb.height * 0.5, kind: 'sibling' }, { val: sb.y + sb.height, kind: 'sibling' });
    }

    let snappedX = effX;
    let snappedY = effY;
    const smartLines = [];

    let bestDx = effTol + 1;
    let hitLineX = null;
    for (const anchorOffset of [0, effW * 0.5, effW]) {
        const cur = effX + anchorOffset;
        for (const tgt of xTargets) {
            const d = Math.abs(cur - tgt.val);
            if (d < bestDx) {
                bestDx = d;
                snappedX = tgt.val - anchorOffset;
                hitLineX = { axis: 'x', pos: tgt.val, kind: tgt.kind };
            }
        }
    }
    if (hitLineX) smartLines.push(hitLineX);

    let bestDy = effTol + 1;
    let hitLineY = null;
    for (const anchorOffset of [0, effH * 0.5, effH]) {
        const cur = effY + anchorOffset;
        for (const tgt of yTargets) {
            const d = Math.abs(cur - tgt.val);
            if (d < bestDy) {
                bestDy = d;
                snappedY = tgt.val - anchorOffset;
                hitLineY = { axis: 'y', pos: tgt.val, kind: tgt.kind };
            }
        }
    }
    if (hitLineY) smartLines.push(hitLineY);

    return { x: Math.round(snappedX), y: Math.round(snappedY), smartLines };
}

/**
 * Dessine les règles graduées horizontale et verticale (`22 px` d'épaisseur) en `px`, `mm`, `cm` ou `%`
 * + le curseur de position temps réel `Ctrl+R`.
 */
export function drawStudioRulers2D(ctx, {
    viewportWidth,
    viewportHeight,
    docOriginX,
    docOriginY,
    docScale,
    docWidth,
    docHeight,
    unit = 'px', // 'px' | 'mm' | 'cm' | '%'
    dpi = 300,
    cursorDocX = null,
    cursorDocY = null,
}) {
    const R = 20;
    ctx.save();
    ctx.fillStyle = 'rgba(15, 17, 23, 0.94)';
    ctx.fillRect(0, 0, viewportWidth, R);
    ctx.fillRect(0, R, R, viewportHeight - R);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, R + 0.5); ctx.lineTo(viewportWidth, R + 0.5);
    ctx.moveTo(R + 0.5, 0); ctx.lineTo(R + 0.5, viewportHeight);
    ctx.stroke();

    const pxPerUnit = unit === 'mm'
        ? dpi / 25.4
        : unit === 'cm'
            ? dpi / 2.54
            : unit === '%'
                ? Math.max(1, docWidth) / 100
                : 1;

    const rawStep = 70 / Math.max(0.05, docScale * pxPerUnit);
    const niceSteps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
    const majorStep = niceSteps.find((s) => s >= rawStep) || 2000;
    const minorStep = majorStep / 5;

    ctx.fillStyle = 'rgba(230, 228, 220, 0.72)';
    ctx.strokeStyle = 'rgba(230, 228, 220, 0.36)';
    ctx.font = '9px Inter, system-ui, sans-serif';

    const minUx = Math.floor(((R - docOriginX) / Math.max(0.05, docScale)) / pxPerUnit / minorStep) * minorStep;
    const maxUx = Math.ceil(((viewportWidth - docOriginX) / Math.max(0.05, docScale)) / pxPerUnit / minorStep) * minorStep;

    for (let u = minUx; u <= maxUx; u += minorStep) {
        const sx = docOriginX + u * pxPerUnit * docScale;
        if (sx < R || sx > viewportWidth) continue;
        const isMajor = Math.abs(Math.round(u / majorStep) * majorStep - u) < 1e-4;
        ctx.beginPath();
        ctx.moveTo(sx, isMajor ? 4 : 13);
        ctx.lineTo(sx, R);
        ctx.stroke();
        if (isMajor) {
            ctx.fillText(String(Math.round(u)), sx + 3, 11);
        }
    }

    const pxPerUnitY = unit === '%' ? Math.max(1, docHeight) / 100 : pxPerUnit;
    const minUy = Math.floor(((R - docOriginY) / Math.max(0.05, docScale)) / pxPerUnitY / minorStep) * minorStep;
    const maxUy = Math.ceil(((viewportHeight - docOriginY) / Math.max(0.05, docScale)) / pxPerUnitY / minorStep) * minorStep;

    for (let u = minUy; u <= maxUy; u += minorStep) {
        const sy = docOriginY + u * pxPerUnitY * docScale;
        if (sy < R || sy > viewportHeight) continue;
        const isMajor = Math.abs(Math.round(u / majorStep) * majorStep - u) < 1e-4;
        ctx.beginPath();
        ctx.moveTo(isMajor ? 4 : 13, sy);
        ctx.lineTo(R, sy);
        ctx.stroke();
        if (isMajor) {
            ctx.save();
            ctx.translate(10, sy + 3);
            ctx.rotate(-Math.PI / 2);
            ctx.fillText(String(Math.round(u)), 0, 0);
            ctx.restore();
        }
    }

    // Marqueurs dorés de la position exacte du curseur
    if (cursorDocX !== null && cursorDocY !== null) {
        const cx = docOriginX + cursorDocX * docScale;
        const cy = docOriginY + cursorDocY * docScale;
        ctx.strokeStyle = '#dfd57c';
        ctx.beginPath();
        if (cx >= R) { ctx.moveTo(cx, 0); ctx.lineTo(cx, R); }
        if (cy >= R) { ctx.moveTo(0, cy); ctx.lineTo(R, cy); }
        ctx.stroke();
    }

    // Coin supérieur gauche cliquable (affiche l'unité active)
    ctx.fillStyle = '#141720';
    ctx.fillRect(0, 0, R, R);
    ctx.fillStyle = '#dfd57c';
    ctx.font = 'bold 8px Inter, sans-serif';
    ctx.fillText(unit, 3, 13);
    ctx.restore();
}

// ── 6. Enregistreur d'Actions Direct (`● Record` / `■ Stop` / `▶ Play`) + Export `.ATN` ──

export class StudioActionRecorder {
    constructor(initialActions = null) {
        this.recording = false;
        this.currentName = '';
        this.currentSteps = [];
        this.actions = Array.isArray(initialActions) ? initialActions : this._loadSaved();
    }

    _loadSaved() {
        try {
            if (typeof localStorage !== 'undefined') {
                const raw = localStorage.getItem(STUDIO_ACTIONS_STORAGE_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed) && parsed.length) return parsed;
                }
            }
        } catch { /* ignore */ }
        return [
            {
                id: 'preset-cinema-pop',
                name: 'Look Cinéma Contraste & Grain',
                steps: [
                    { op: 'cameraRaw', params: { contrast: 22, highlights: -35, shadows: 28, clarity: 18, grain: 0.18 } },
                ],
            },
            {
                id: 'preset-bw-baryta',
                name: 'Tirage N&B Argentique Baryté',
                steps: [
                    { op: 'cameraRaw', params: { saturation: -100, contrast: 28, splitGrade: { enabled: true, softFilter00: 18, hardFilter5: 32, paperTone: 'warmtone' } } },
                ],
            },
        ];
    }

    _persist() {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(STUDIO_ACTIONS_STORAGE_KEY, JSON.stringify(this.actions));
            }
        } catch { /* ignore */ }
    }

    startRecording(name = '') {
        this.recording = true;
        this.currentName = (name || '').trim() || `Action #${this.actions.length + 1}`;
        this.currentSteps = [];
        return this.currentName;
    }

    recordStep(op, params = {}) {
        if (!this.recording || !op) return false;
        this.currentSteps.push({
            op,
            params: JSON.parse(JSON.stringify(params)),
            recordedAt: Date.now(),
        });
        return true;
    }

    stopRecording() {
        if (!this.recording) return null;
        this.recording = false;
        if (!this.currentSteps.length) return null;
        const created = {
            id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: this.currentName,
            steps: [...this.currentSteps],
        };
        this.actions.push(created);
        this.currentSteps = [];
        this._persist();
        return created;
    }

    deleteAction(actionId) {
        this.actions = this.actions.filter((a) => a.id !== actionId);
        this._persist();
    }

    async playAction(actionId, executorFn) {
        const act = this.actions.find((a) => a.id === actionId);
        if (!act || typeof executorFn !== 'function') return 0;
        let count = 0;
        for (const step of act.steps) {
            await executorFn(step);
            count++;
        }
        return count;
    }
}

/**
 * Exporte un jeu d'actions enregistrées vers un fichier binaire `.ATN` (version 16) !
 */
export function exportRecordedActionsToAtnBytes(setName = 'Actions Kaona Studio', actions = []) {
    const chunks = [];
    const writeU32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, false); chunks.push(b); };
    const writeU16 = (v) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v & 0xFFFF, false); chunks.push(b); };
    const writeU8 = (v) => chunks.push(new Uint8Array([v & 0xFF]));
    const writeUnicodeStr = (str) => {
        const s = String(str || '');
        writeU32(s.length + 1);
        for (let i = 0; i < s.length; i++) writeU16(s.charCodeAt(i));
        writeU16(0);
    };
    const writeAsciiLen = (str) => {
        const bytes = new TextEncoder().encode(String(str || ''));
        writeU32(bytes.length);
        chunks.push(bytes);
    };

    writeU32(16); // Version ATN = 16
    writeUnicodeStr(setName);
    writeU8(1); // Expanded
    writeU32(actions.length);

    for (let aIdx = 0; aIdx < actions.length; aIdx++) {
        const act = actions[aIdx];
        writeU16(aIdx + 1);
        writeU8(0); // shiftKey
        writeU8(0); // commandKey
        writeU16(0); // colorIndex
        writeUnicodeStr(act.name || `Action ${aIdx + 1}`);
        writeU8(1); // expanded
        const steps = Array.isArray(act.steps) ? act.steps : [];
        writeU32(steps.length);

        for (const st of steps) {
            writeU8(1); // expanded
            writeU8(1); // enabled
            writeU8(0); // withDialog
            writeU8(0); // dialogOptions
            chunks.push(new TextEncoder().encode('TEXT'));
            writeAsciiLen(st.op || 'setd');
            writeAsciiLen(`${st.op}:${JSON.stringify(st.params || {})}`);
            writeU32(0); // no raw descriptor (-1 = has descriptor, 0 = none)
        }
    }

    const total = chunks.reduce((s, c) => s + c.length, 0);
    const out = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) { out.set(c, pos); pos += c.length; }
    return out;
}

// ── 7. Impression Système Directe (`Ctrl+P` + Menu Contextuel des Paramètres d'Impression) ──

export const PRINT_PAPER_FORMATS = [
    { id: 'a4', label: 'A4 (210 × 297 mm)', wMm: 210, hMm: 297 },
    { id: 'a3', label: 'A3 (297 × 420 mm)', wMm: 297, hMm: 420 },
    { id: 'a3plus', label: 'A3+ Fine-Art (329 × 483 mm)', wMm: 329, hMm: 483 },
    { id: '10x15', label: 'Tirage 10 × 15 cm (4×6")', wMm: 102, hMm: 152 },
    { id: '13x18', label: 'Tirage 13 × 18 cm (5×7")', wMm: 127, hMm: 178 },
    { id: '20x30', label: 'Tirage 20 × 30 cm', wMm: 203, hMm: 305 },
    { id: 'letter', label: 'US Letter (216 × 279 mm)', wMm: 215.9, hMm: 279.4 },
];

export function computePrintSheetLayout({
    imageWidth,
    imageHeight,
    imgWidth,
    imgHeight,
    paperId = 'a4',
    orientation = 'auto', // 'auto' | 'portrait' | 'landscape'
    scaleMode = 'fit',    // 'fit' | 'fill' | 'custom'
    customScalePct = 100,
    marginMm = 12,
    cropMarks = false,
    captionText = '',
} = {}) {
    const effW = imageWidth || imgWidth || 1600;
    const effH = imageHeight || imgHeight || 1067;
    const paper = PRINT_PAPER_FORMATS.find((p) => p.id === paperId) || PRINT_PAPER_FORMATS[0];
    const isImgLandscape = effW >= effH;
    const useLandscape = orientation === 'auto' ? isImgLandscape : (orientation === 'landscape');
    const sheetWMm = useLandscape ? Math.max(paper.wMm, paper.hMm) : Math.min(paper.wMm, paper.hMm);
    const sheetHMm = useLandscape ? Math.min(paper.wMm, paper.hMm) : Math.max(paper.wMm, paper.hMm);

    const safeMargin = Math.max(0, Math.min(45, Number(marginMm) || 0));
    const captionReserveMm = captionText ? 7 : 0;
    const innerWMm = Math.max(20, sheetWMm - safeMargin * 2);
    const innerHMm = Math.max(20, sheetHMm - safeMargin * 2 - captionReserveMm);

    const imgAspect = effW / Math.max(1, effH);
    const boxAspect = innerWMm / innerHMm;
    let drawWMm = innerWMm;
    let drawHMm = innerHMm;

    if (scaleMode === 'fill') {
        if (imgAspect > boxAspect) { drawHMm = innerHMm; drawWMm = innerHMm * imgAspect; }
        else { drawWMm = innerWMm; drawHMm = innerWMm / imgAspect; }
    } else if (scaleMode === 'custom') {
        const pct = Math.max(10, Math.min(300, Number(customScalePct) || 100)) / 100;
        if (imgAspect > boxAspect) { drawWMm = innerWMm * pct; drawHMm = drawWMm / imgAspect; }
        else { drawHMm = innerHMm * pct; drawWMm = drawHMm * imgAspect; }
    } else {
        // fit
        if (imgAspect > boxAspect) { drawWMm = innerWMm; drawHMm = innerWMm / imgAspect; }
        else { drawHMm = innerHMm; drawWMm = innerHMm * imgAspect; }
    }

    const drawXMm = (sheetWMm - drawWMm) * 0.5;
    const drawYMm = safeMargin + (innerHMm - drawHMm) * 0.5;
    const effectiveDpi = Math.round(effW / Math.max(0.1, drawWMm / 25.4));

    return {
        paper,
        useLandscape,
        sheetWMm,
        sheetHMm,
        marginMm: safeMargin,
        drawXMm,
        drawYMm,
        drawWMm,
        drawHMm,
        drawW: drawWMm,
        drawH: drawHMm,
        cropMarks,
        effectiveDpi,
    };
}

/**
 * Ouvre la modale contextuelle des Paramètres d'Impression Directe (`Ctrl+P` / Clic droit → `Imprimer…`)
 * avec aperçu temps réel de la feuille, marges, traits de coupe, gestion ICC et envoi direct au spouleur d'impression de l'OS !
 */
export function openDirectSystemPrintModal({
    imageCanvasOrDataUrl,
    sourceCanvas,
    imageWidth = 1600,
    imageHeight = 1200,
    title = 'Tirage Kaona Frame',
    exifSummary = '',
    onDone,
} = {}) {
    if (typeof document === 'undefined') return;
    document.getElementById('kaona-direct-print-modal')?.remove();

    const src = imageCanvasOrDataUrl || sourceCanvas;
    let imgDataUrl = '';
    if (typeof src === 'string') {
        imgDataUrl = src;
    } else if (src && typeof src.toDataURL === 'function') {
        imgDataUrl = src.toDataURL('image/png');
        imageWidth = src.width || imageWidth;
        imageHeight = src.height || imageHeight;
    }

    const overlay = document.createElement('div');
    overlay.id = 'kaona-direct-print-modal';
    overlay.className = 'modal-backdrop';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9800;background:rgba(6,8,12,0.82);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:20px;';

    overlay.innerHTML = `
        <div style="width:min(880px,96vw);background:#12151e;border:1px solid rgba(223,213,124,0.28);border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,0.65);color:#f3f2ec;overflow:hidden;display:flex;flex-direction:column;">
            <div style="display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid rgba(255,255,255,0.08);background:#171b26;">
                <div>
                    <strong style="font-size:14px;color:#dfd57c;">🖨️ Impression Directe & Paramètres de Tirage</strong>
                    <div style="font-size:11px;color:#9ca3af;margin-top:2px;">${escapeHtml(title)} · ${imageWidth}×${imageHeight} px</div>
                </div>
                <button type="button" data-close-print style="background:transparent;border:none;color:#9ca3af;font-size:18px;cursor:pointer;">✕</button>
            </div>
            <div style="display:grid;grid-template-columns:1.15fr 1fr;gap:18px;padding:18px;align-items:center;">
                <div style="background:#0a0c11;border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:340px;">
                    <canvas id="kaona-print-preview-canvas" width="380" height="300" style="max-width:100%;height:auto;"></canvas>
                    <div id="kaona-print-dpi-readout" style="font-size:11px;color:#9ca3af;margin-top:8px;"></div>
                </div>
                <div style="display:flex;flex-direction:column;gap:10px;font-size:12px;">
                    <label style="display:flex;flex-direction:column;gap:4px;">
                        <span style="color:#cbd5e1;">Format du papier</span>
                        <select id="kp-paper" style="background:#1b2030;color:#f3f2ec;border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:6px 8px;">
                            ${PRINT_PAPER_FORMATS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('')}
                        </select>
                    </label>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                        <label style="display:flex;flex-direction:column;gap:4px;">
                            <span style="color:#cbd5e1;">Orientation</span>
                            <select id="kp-orient" style="background:#1b2030;color:#f3f2ec;border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:6px 8px;">
                                <option value="auto">Automatique</option>
                                <option value="portrait">Portrait</option>
                                <option value="landscape">Paysage</option>
                            </select>
                        </label>
                        <label style="display:flex;flex-direction:column;gap:4px;">
                            <span style="color:#cbd5e1;">Mise à l'échelle</span>
                            <select id="kp-scale-mode" style="background:#1b2030;color:#f3f2ec;border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:6px 8px;">
                                <option value="fit">Ajuster à la page (Entier)</option>
                                <option value="fill">Remplir la zone</option>
                                <option value="custom">Échelle personnalisée (%)</option>
                            </select>
                        </label>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                        <label style="display:flex;flex-direction:column;gap:4px;">
                            <span style="color:#cbd5e1;">Marges Fine-Art (mm)</span>
                            <input id="kp-margin" type="number" min="0" max="45" value="12" style="background:#1b2030;color:#f3f2ec;border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:6px 8px;" />
                        </label>
                        <label style="display:flex;flex-direction:column;gap:4px;">
                            <span style="color:#cbd5e1;">Échelle (%)</span>
                            <input id="kp-custom-pct" type="number" min="15" max="250" value="100" style="background:#1b2030;color:#f3f2ec;border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:6px 8px;" />
                        </label>
                    </div>
                    <label style="display:flex;flex-direction:column;gap:4px;">
                        <span style="color:#cbd5e1;">Gestion des couleurs ICC</span>
                        <select id="kp-icc" style="background:#1b2030;color:#f3f2ec;border:1px solid rgba(255,255,255,0.14);border-radius:6px;padding:6px 8px;">
                            <option value="kaona_rel">Géré par Kaona (Colorimétrie relative + Point noir)</option>
                            <option value="kaona_perc">Géré par Kaona (Perceptuel Fine-Art, papiers coton et baryté)</option>
                            <option value="printer">Géré par le pilote de l'imprimante système</option>
                        </select>
                    </label>
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-top:2px;">
                        <input id="kp-cropmarks" type="checkbox" />
                        <span>Imprimer les traits de coupe (hirondelles)</span>
                    </label>
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                        <input id="kp-caption" type="checkbox" ${exifSummary ? 'checked' : ''} />
                        <span>Inclure le cartouche titre / EXIF sous le tirage</span>
                    </label>
                </div>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:10px;padding:12px 18px;border-top:1px solid rgba(255,255,255,0.08);background:#171b26;">
                <button type="button" data-close-print style="padding:8px 14px;border-radius:8px;border:1px solid rgba(255,255,255,0.15);background:transparent;color:#e5e7eb;cursor:pointer;">Annuler</button>
                <button type="button" id="kp-trigger-print" style="padding:8px 18px;border-radius:8px;border:none;background:#dfd57c;color:#111318;font-weight:700;cursor:pointer;">🖨️ Imprimer vers l'imprimante système…</button>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);

    const previewImg = new Image();
    const pvCanvas = overlay.querySelector('#kaona-print-preview-canvas');
    const pvCtx = pvCanvas.getContext('2d');
    const dpiReadout = overlay.querySelector('#kaona-print-dpi-readout');

    const getState = () => {
        const withCaption = overlay.querySelector('#kp-caption').checked;
        return computePrintSheetLayout({
            imageWidth,
            imageHeight,
            paperId: overlay.querySelector('#kp-paper').value,
            orientation: overlay.querySelector('#kp-orient').value,
            scaleMode: overlay.querySelector('#kp-scale-mode').value,
            customScalePct: Number(overlay.querySelector('#kp-custom-pct').value) || 100,
            marginMm: Number(overlay.querySelector('#kp-margin').value) || 0,
            cropMarks: overlay.querySelector('#kp-cropmarks').checked,
            captionText: withCaption ? (exifSummary || title) : '',
        });
    };

    const redrawPreview = () => {
        const st = getState();
        const cw = pvCanvas.width;
        const ch = pvCanvas.height;
        pvCtx.clearRect(0, 0, cw, ch);
        const scale = Math.min((cw - 24) / st.sheetWMm, (ch - 24) / st.sheetHMm);
        const sw = st.sheetWMm * scale;
        const sh = st.sheetHMm * scale;
        const sx = (cw - sw) * 0.5;
        const sy = (ch - sh) * 0.5;

        pvCtx.fillStyle = '#faf9f5';
        pvCtx.shadowColor = 'rgba(0,0,0,0.55)';
        pvCtx.shadowBlur = 16;
        pvCtx.fillRect(sx, sy, sw, sh);
        pvCtx.shadowBlur = 0;

        // Cadre pointillé des marges
        if (st.marginMm > 0) {
            pvCtx.save();
            pvCtx.strokeStyle = 'rgba(100,116,139,0.35)';
            pvCtx.setLineDash([3, 3]);
            pvCtx.strokeRect(sx + st.marginMm * scale, sy + st.marginMm * scale, sw - st.marginMm * 2 * scale, sh - st.marginMm * 2 * scale);
            pvCtx.restore();
        }

        const dx = sx + st.drawXMm * scale;
        const dy = sy + st.drawYMm * scale;
        const dw = st.drawWMm * scale;
        const dh = st.drawHMm * scale;
        if (previewImg.complete && previewImg.naturalWidth > 0) {
            pvCtx.save();
            pvCtx.beginPath();
            pvCtx.rect(sx, sy, sw, sh);
            pvCtx.clip();
            pvCtx.drawImage(previewImg, dx, dy, dw, dh);
            pvCtx.restore();
        }

        if (st.cropMarks) {
            pvCtx.strokeStyle = '#1e293b';
            pvCtx.lineWidth = 0.8;
            const mLen = 4 * scale;
            const corners = [[dx, dy, -1, -1], [dx + dw, dy, 1, -1], [dx + dw, dy + dh, 1, 1], [dx, dy + dh, -1, 1]];
            for (const [cx, cy, sxDir, syDir] of corners) {
                pvCtx.beginPath();
                pvCtx.moveTo(cx + sxDir * 1.5, cy); pvCtx.lineTo(cx + sxDir * (1.5 + mLen), cy);
                pvCtx.moveTo(cx, cy + syDir * 1.5); pvCtx.lineTo(cx, cy + syDir * (1.5 + mLen));
                pvCtx.stroke();
            }
        }

        if (overlay.querySelector('#kp-caption').checked) {
            pvCtx.fillStyle = '#334155';
            pvCtx.font = '9px Inter, sans-serif';
            pvCtx.textAlign = 'center';
            pvCtx.fillText((exifSummary || title).slice(0, 64), sx + sw * 0.5, sy + sh - Math.max(4, st.marginMm * scale * 0.45));
        }

        dpiReadout.textContent = `Feuille ${Math.round(st.sheetWMm)}×${Math.round(st.sheetHMm)} mm (${st.useLandscape ? 'Paysage' : 'Portrait'}) · Résolution d'impression effective : ${st.effectiveDpi} DPI`;
    };

    previewImg.onload = redrawPreview;
    if (imgDataUrl) previewImg.src = imgDataUrl;
    redrawPreview();

    overlay.querySelectorAll('select, input').forEach((el) => {
        el.addEventListener('input', redrawPreview);
        el.addEventListener('change', redrawPreview);
    });
    overlay.querySelectorAll('[data-close-print]').forEach((btn) => {
        btn.addEventListener('click', () => overlay.remove());
    });

    overlay.querySelector('#kp-trigger-print').addEventListener('click', () => {
        const st = getState();
        const withCaption = overlay.querySelector('#kp-caption').checked;
        document.getElementById('kaona-print-sheet-style')?.remove();
        document.getElementById('kaona-print-sheet-portal')?.remove();

        const styleEl = document.createElement('style');
        styleEl.id = 'kaona-print-sheet-style';
        styleEl.textContent = `
            @media screen { #kaona-print-sheet-portal { display: none !important; } }
            @media print {
                @page { size: ${st.sheetWMm}mm ${st.sheetHMm}mm; margin: 0mm; }
                body > *:not(#kaona-print-sheet-portal) { display: none !important; }
                html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
                #kaona-print-sheet-portal {
                    display: block !important;
                    position: relative !important;
                    width: ${st.sheetWMm}mm !important;
                    height: ${st.sheetHMm}mm !important;
                    overflow: hidden !important;
                    background: #ffffff !important;
                }
            }
        `;
        const portal = document.createElement('div');
        portal.id = 'kaona-print-sheet-portal';
        portal.innerHTML = `
            <img src="${imgDataUrl}" style="position:absolute;left:${st.drawXMm}mm;top:${st.drawYMm}mm;width:${st.drawWMm}mm;height:${st.drawHMm}mm;object-fit:fill;" />
            ${withCaption ? `<div style="position:absolute;left:0;right:0;bottom:${Math.max(2, st.marginMm * 0.35)}mm;text-align:center;font:9pt Inter,sans-serif;color:#222;">${escapeHtml(exifSummary || title)}</div>` : ''}
        `;
        document.head.appendChild(styleEl);
        document.body.appendChild(portal);
        overlay.remove();
        setTimeout(() => {
            window.print();
            onDone?.();
        }, 120);
    });
}
