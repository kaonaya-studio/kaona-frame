// =============================================================================
// gifEncoder.js — Chantier #4 (Kaona Create v1.9)
// 1. Encodeur GIF89a haute vitesse autonome (Quantification Median-Cut 256 couleurs
//    avec tramage Bayer 4×4 doux, boucle infinie Netscape 2.0, canal transparent 1-bit
//    et compression LZW rapide sans dépendance externe — tourne dans `export.worker.js`).
// 2. Multiplexeur RIFF Animated WebP (`VP8X` + `ANIM` + `ANMF`) assemblant des frames
//    WebP RGBA 32-bit natives (`OffscreenCanvas.convertToBlob`) avec Alpha 8-bit lisse.
// =============================================================================

const BAYER_4X4 = [
    -7.5, 0.5, -5.5, 2.5,
    4.5, -3.5, 6.5, -1.5,
    -4.5, 3.5, -6.5, 1.5,
    7.5, -0.5, 5.5, -2.5,
];

/**
 * Quantifie une image RGBA (`Uint8Array` ou `Uint8ClampedArray`) en palette 256 couleurs
 * via Median-Cut sur histogramme RGB555 + tramage ordonné léger anti-banding.
 */
export function quantizeRgbaFrame(rgba, width, height, { transparent = false, dither = true } = {}) {
    const pixelCount = width * height;
    const maxColors = transparent ? 255 : 256;
    const transIndex = 255;

    // 1. Build RGB555 histogram (32768 bins) — sample stride on huge frames for speed
    const hist = new Uint32Array(32768);
    const stride = pixelCount > 500000 ? 4 : pixelCount > 180000 ? 2 : 1;
    let opaqueSamples = 0;

    for (let i = 0; i < pixelCount; i += stride) {
        const off = i * 4;
        if (transparent && rgba[off + 3] < 128) continue;
        const c555 = ((rgba[off] >> 3) << 10) | ((rgba[off + 1] >> 3) << 5) | (rgba[off + 2] >> 3);
        hist[c555]++;
        opaqueSamples++;
    }

    const palette = new Uint8Array(256 * 3);
    if (opaqueSamples === 0) {
        const indices = new Uint8Array(pixelCount);
        if (transparent) indices.fill(transIndex);
        return { palette, indices, transparentIndex: transparent ? transIndex : -1 };
    }

    const activeBins = [];
    for (let c = 0; c < 32768; c++) {
        if (hist[c] > 0) activeBins.push(c);
    }

    // Helper to compute bounding box of a subset of RGB555 bins
    const makeBox = (bins) => {
        let rMin = 31, rMax = 0, gMin = 31, gMax = 0, bMin = 31, bMax = 0, count = 0;
        for (let i = 0; i < bins.length; i++) {
            const c = bins[i];
            const w = hist[c];
            const r = (c >> 10) & 31;
            const g = (c >> 5) & 31;
            const b = c & 31;
            if (r < rMin) rMin = r;
            if (r > rMax) rMax = r;
            if (g < gMin) gMin = g;
            if (g > gMax) gMax = g;
            if (b < bMin) bMin = b;
            if (b > bMax) bMax = b;
            count += w;
        }
        return { bins, rMin, rMax, gMin, gMax, bMin, bMax, count };
    };

    const boxes = [makeBox(activeBins)];
    while (boxes.length < maxColors) {
        let bestIdx = -1;
        let bestScore = 0;
        for (let i = 0; i < boxes.length; i++) {
            const bx = boxes[i];
            if (bx.bins.length < 2) continue;
            const rSpan = (bx.rMax - bx.rMin) * 3;
            const gSpan = (bx.gMax - bx.gMin) * 4;
            const bSpan = (bx.bMax - bx.bMin) * 2;
            const maxSpan = Math.max(rSpan, gSpan, bSpan);
            if (maxSpan === 0) continue;
            const score = maxSpan * Math.sqrt(bx.count);
            if (score > bestScore) {
                bestScore = score;
                bestIdx = i;
            }
        }
        if (bestIdx < 0) break;

        const target = boxes[bestIdx];
        const rSpan = (target.rMax - target.rMin) * 3;
        const gSpan = (target.gMax - target.gMin) * 4;
        const bSpan = (target.bMax - target.bMin) * 2;
        const axis = gSpan >= rSpan && gSpan >= bSpan ? 1 : (rSpan >= bSpan ? 0 : 2);

        target.bins.sort((a, b) => {
            const va = axis === 0 ? ((a >> 10) & 31) : axis === 1 ? ((a >> 5) & 31) : (a & 31);
            const vb = axis === 0 ? ((b >> 10) & 31) : axis === 1 ? ((b >> 5) & 31) : (b & 31);
            return va - vb;
        });

        let halfCount = target.count * 0.5;
        let acc = 0;
        let splitAt = 1;
        for (let i = 0; i < target.bins.length - 1; i++) {
            acc += hist[target.bins[i]];
            if (acc >= halfCount) {
                splitAt = i + 1;
                break;
            }
        }
        const leftBins = target.bins.slice(0, splitAt);
        const rightBins = target.bins.slice(splitAt);
        boxes[bestIdx] = makeBox(leftBins);
        boxes.push(makeBox(rightBins));
    }

    const usedColors = Math.min(maxColors, boxes.length);
    for (let i = 0; i < usedColors; i++) {
        const bx = boxes[i];
        let rSum = 0, gSum = 0, bSum = 0, total = 0;
        for (let k = 0; k < bx.bins.length; k++) {
            const c = bx.bins[k];
            const w = hist[c];
            rSum += (((c >> 10) & 31) * 255 / 31) * w;
            gSum += (((c >> 5) & 31) * 255 / 31) * w;
            bSum += ((c & 31) * 255 / 31) * w;
            total += w;
        }
        const inv = 1 / Math.max(1, total);
        palette[i * 3] = Math.round(rSum * inv);
        palette[i * 3 + 1] = Math.round(gSum * inv);
        palette[i * 3 + 2] = Math.round(bSum * inv);
    }

    // Nearest palette lookup cache on RGB555 (lazy filled -> max 32768 lookups regardless of resolution)
    const lut = new Int16Array(32768);
    lut.fill(-1);

    const nearestIndex = (c555) => {
        const hit = lut[c555];
        if (hit >= 0) return hit;
        const r = Math.round(((c555 >> 10) & 31) * 255 / 31);
        const g = Math.round(((c555 >> 5) & 31) * 255 / 31);
        const b = Math.round((c555 & 31) * 255 / 31);
        let best = 0;
        let bestDist = Infinity;
        for (let i = 0; i < usedColors; i++) {
            const dr = r - palette[i * 3];
            const dg = g - palette[i * 3 + 1];
            const db = b - palette[i * 3 + 2];
            const d = dr * dr * 3 + dg * dg * 4 + db * db * 2;
            if (d < bestDist) {
                bestDist = d;
                best = i;
                if (d === 0) break;
            }
        }
        lut[c555] = best;
        return best;
    };

    const indices = new Uint8Array(pixelCount);
    let p = 0;
    for (let y = 0; y < height; y++) {
        const rowOff = (y & 3) * 4;
        for (let x = 0; x < width; x++, p++) {
            const off = p * 4;
            if (transparent && rgba[off + 3] < 128) {
                indices[p] = transIndex;
                continue;
            }
            let r = rgba[off];
            let g = rgba[off + 1];
            let b = rgba[off + 2];
            if (dither) {
                const d = BAYER_4X4[rowOff + (x & 3)] * 0.55;
                r = Math.max(0, Math.min(255, Math.round(r + d)));
                g = Math.max(0, Math.min(255, Math.round(g + d)));
                b = Math.max(0, Math.min(255, Math.round(b + d)));
            }
            const c555 = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
            indices[p] = nearestIndex(c555);
        }
    }

    return { palette, indices, transparentIndex: transparent ? transIndex : -1 };
}

/**
 * Compresse un tableau d'indices 8-bit avec LZW GIF standard (minCodeSize = 8).
 */
function lzwEncodeGif(indices) {
    const minCodeSize = 8;
    const clearCode = 256;
    const eoiCode = 257;

    // Hash table 4096 × 256 via flat Int32Array (~4 MB reused per call -> O(1) transitions!)
    const nextTable = new Int32Array(4096 * 256);
    nextTable.fill(-1);

    const out = [];
    out.push(minCodeSize);

    let subBlock = new Uint8Array(255);
    let subLen = 0;
    let bitBuf = 0;
    let bitCount = 0;
    let codeSize = 9;
    let nextCode = 258;

    const flushSubBlock = () => {
        if (subLen > 0) {
            out.push(subLen);
            for (let i = 0; i < subLen; i++) out.push(subBlock[i]);
            subLen = 0;
        }
    };

    const emitCode = (code) => {
        bitBuf |= code << bitCount;
        bitCount += codeSize;
        while (bitCount >= 8) {
            subBlock[subLen++] = bitBuf & 0xff;
            if (subLen === 255) flushSubBlock();
            bitBuf >>= 8;
            bitCount -= 8;
        }
    };

    emitCode(clearCode);
    if (indices.length > 0) {
        let prefix = indices[0];
        for (let i = 1; i < indices.length; i++) {
            const k = indices[i];
            const key = (prefix << 8) | k;
            const hit = nextTable[key];
            if (hit !== -1) {
                prefix = hit;
            } else {
                emitCode(prefix);
                if (nextCode < 4096) {
                    nextTable[key] = nextCode;
                    if (nextCode === (1 << codeSize) && codeSize < 12) {
                        codeSize++;
                    }
                    nextCode++;
                } else {
                    emitCode(clearCode);
                    nextTable.fill(-1);
                    codeSize = 9;
                    nextCode = 258;
                }
                prefix = k;
            }
        }
        emitCode(prefix);
    }
    emitCode(eoiCode);
    if (bitCount > 0) {
        subBlock[subLen++] = bitBuf & 0xff;
    }
    flushSubBlock();
    out.push(0); // Block terminator
    return new Uint8Array(out);
}

/**
 * Encodeur GIF89a incrémental (streaming par frame).
 */
export function createGifEncoder({ width, height, loopCount = 0, transparent = false, dither = true } = {}) {
    const chunks = [];
    const w = Math.max(1, Math.min(4096, Math.round(width)));
    const h = Math.max(1, Math.min(4096, Math.round(height)));

    // Header GIF89a + Logical Screen Descriptor (no global color table; each frame carries an exact local 256 palette)
    const header = new Uint8Array([
        0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // "GIF89a"
        w & 0xff, (w >> 8) & 0xff,
        h & 0xff, (h >> 8) & 0xff,
        0x70, // GCT=0, color resolution=7 (8-bit), sort=0, size=0
        0x00, // bg color index
        0x00, // pixel aspect ratio
        // Netscape 2.0 Looping Extension
        0x21, 0xff, 0x0b,
        0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30, // "NETSCAPE2.0"
        0x03, 0x01,
        loopCount & 0xff, (loopCount >> 8) & 0xff,
        0x00,
    ]);
    chunks.push(header);

    return {
        addFrame(rgbaBytes, { delayMs = 40 } = {}) {
            const { palette, indices, transparentIndex } = quantizeRgbaFrame(rgbaBytes, w, h, { transparent, dither });
            const delayCs = Math.max(2, Math.round(delayMs / 10)); // GIF delay is in 1/100s
            const hasTrans = transparentIndex >= 0;
            // Disposal = 2 (restore to background) when transparent so old frames never ghost behind alpha; else 1
            const gcePacked = hasTrans ? ((2 << 2) | 0x01) : (1 << 2);

            const gceAndImgDesc = new Uint8Array([
                // Graphic Control Extension
                0x21, 0xf9, 0x04,
                gcePacked,
                delayCs & 0xff, (delayCs >> 8) & 0xff,
                hasTrans ? transparentIndex : 0x00,
                0x00,
                // Image Descriptor
                0x2c,
                0x00, 0x00, 0x00, 0x00, // left=0, top=0
                w & 0xff, (w >> 8) & 0xff,
                h & 0xff, (h >> 8) & 0xff,
                0x87, // LCT=1, interlace=0, sort=0, LCT size=7 (2^(7+1) = 256 colors)
            ]);
            chunks.push(gceAndImgDesc);
            chunks.push(palette);
            chunks.push(lzwEncodeGif(indices));
        },
        finish() {
            chunks.push(new Uint8Array([0x3b])); // GIF Trailer
            const total = chunks.reduce((acc, c) => acc + c.byteLength, 0);
            const merged = new Uint8Array(total);
            let offset = 0;
            for (const c of chunks) {
                merged.set(c, offset);
                offset += c.byteLength;
            }
            return merged;
        },
    };
}

/**
 * Extrait les sous-chunks élémentaires (`ALPH`, `VP8 `, `VP8L`) d'une image WebP statique RIFF.
 */
function extractWebPFramePayload(webpBytes) {
    const u8 = webpBytes instanceof Uint8Array ? webpBytes : new Uint8Array(webpBytes);
    if (u8.byteLength < 16) throw new Error('Image WebP invalide.');
    const magicRiff = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
    const magicWebp = String.fromCharCode(u8[8], u8[9], u8[10], u8[11]);
    if (magicRiff !== 'RIFF' || magicWebp !== 'WEBP') {
        throw new Error('En-tête RIFF WEBP manquant.');
    }
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const kept = [];
    let hasAlpha = false;
    let pos = 12;

    while (pos + 8 <= u8.byteLength) {
        const fourCC = String.fromCharCode(u8[pos], u8[pos + 1], u8[pos + 2], u8[pos + 3]);
        const chunkLen = view.getUint32(pos + 4, true);
        const paddedLen = chunkLen + (chunkLen & 1);
        const end = Math.min(u8.byteLength, pos + 8 + paddedLen);

        if (fourCC === 'ALPH') {
            hasAlpha = true;
            kept.push(u8.subarray(pos, end));
        } else if (fourCC === 'VP8 ' || fourCC === 'VP8L') {
            if (fourCC === 'VP8L' && pos + 13 <= u8.byteLength) {
                // VP8L bit 28 (4th byte bit 4) indicates alpha_is_used
                if ((u8[pos + 12] & 0x10) !== 0) hasAlpha = true;
            }
            kept.push(u8.subarray(pos, end));
        }
        pos += 8 + paddedLen;
    }

    const total = kept.reduce((s, c) => s + c.byteLength, 0);
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of kept) {
        out.set(c, off);
        off += c.byteLength;
    }
    return { payload: out, hasAlpha };
}

/**
 * Assemble une séquence de frames WebP individuelles (`{ bytes, durationMs }`)
 * en un conteneur RIFF Animated WebP (`VP8X` + `ANIM` + `ANMF*`) supportant
 * les couleurs 24-bit ET le canal Alpha 8-bit lisse en boucle infinie.
 */
export function muxAnimatedWebP({ width, height, frames, loopCount = 0 } = {}) {
    if (!Array.isArray(frames) || frames.length === 0) {
        throw new Error('Aucune image fournie pour l’assemblage WebP animé.');
    }
    const wMinus1 = Math.max(0, Math.round(width) - 1);
    const hMinus1 = Math.max(0, Math.round(height) - 1);
    let anyAlpha = false;
    const anmfChunks = [];

    for (const f of frames) {
        const { payload, hasAlpha } = extractWebPFramePayload(f.bytes || f);
        if (hasAlpha) anyAlpha = true;
        const dur = Math.max(10, Math.min(0xffffff, Math.round(f.durationMs ?? 33)));
        const anmfDataLen = 16 + payload.byteLength;
        const paddedLen = anmfDataLen + (anmfDataLen & 1);
        const chunk = new Uint8Array(8 + paddedLen);
        const v = new DataView(chunk.buffer);
        // 'ANMF'
        chunk[0] = 0x41; chunk[1] = 0x4e; chunk[2] = 0x4d; chunk[3] = 0x46;
        v.setUint32(4, anmfDataLen, true);
        // frameX=0 (3B), frameY=0 (3B)
        // frameWidth-1 (24-bit LE at +14), frameHeight-1 (24-bit LE at +17)
        chunk[14] = wMinus1 & 0xff;
        chunk[15] = (wMinus1 >> 8) & 0xff;
        chunk[16] = (wMinus1 >> 16) & 0xff;
        chunk[17] = hMinus1 & 0xff;
        chunk[18] = (hMinus1 >> 8) & 0xff;
        chunk[19] = (hMinus1 >> 16) & 0xff;
        // durationMs (24-bit LE at +20)
        chunk[20] = dur & 0xff;
        chunk[21] = (dur >> 8) & 0xff;
        chunk[22] = (dur >> 16) & 0xff;
        // Flags at +23: bit 1 = Do not blend (0x02), bit 0 = Dispose to background 0,0,0,0 (0x01) -> 0x03
        chunk[23] = 0x03;
        chunk.set(payload, 24);
        anmfChunks.push(chunk);
    }

    // VP8X chunk (18 bytes total: 'VP8X' + len=10 + flags(4B) + canvasW-1(3B) + canvasH-1(3B))
    const vp8x = new Uint8Array(18);
    const vxView = new DataView(vp8x.buffer);
    vp8x[0] = 0x56; vp8x[1] = 0x50; vp8x[2] = 0x38; vp8x[3] = 0x58; // 'VP8X'
    vxView.setUint32(4, 10, true);
    vp8x[8] = 0x02 | (anyAlpha ? 0x10 : 0x00); // Animation bit (0x02) + Alpha bit (0x10)
    vp8x[12] = wMinus1 & 0xff;
    vp8x[13] = (wMinus1 >> 8) & 0xff;
    vp8x[14] = (wMinus1 >> 16) & 0xff;
    vp8x[15] = hMinus1 & 0xff;
    vp8x[16] = (hMinus1 >> 8) & 0xff;
    vp8x[17] = (hMinus1 >> 16) & 0xff;

    // ANIM chunk (14 bytes total: 'ANIM' + len=6 + bgColor BGRA(4B = 0,0,0,0) + loopCount(2B LE))
    const anim = new Uint8Array(14);
    const anView = new DataView(anim.buffer);
    anim[0] = 0x41; anim[1] = 0x4e; anim[2] = 0x49; anim[3] = 0x4d; // 'ANIM'
    anView.setUint32(4, 6, true);
    anView.setUint16(12, loopCount & 0xffff, true);

    const bodySize = 4 + vp8x.byteLength + anim.byteLength + anmfChunks.reduce((s, c) => s + c.byteLength, 0);
    const out = new Uint8Array(8 + bodySize);
    const outView = new DataView(out.buffer);
    out[0] = 0x52; out[1] = 0x49; out[2] = 0x46; out[3] = 0x46; // 'RIFF'
    outView.setUint32(4, bodySize, true);
    out[8] = 0x57; out[9] = 0x45; out[10] = 0x42; out[11] = 0x50; // 'WEBP'

    let ptr = 12;
    out.set(vp8x, ptr); ptr += vp8x.byteLength;
    out.set(anim, ptr); ptr += anim.byteLength;
    for (const c of anmfChunks) {
        out.set(c, ptr);
        ptr += c.byteLength;
    }
    return out;
}
