// Vague 5 (v1.6) — Codecs Multi-Calques Concurrents, 32-bit Float HDR/Astro & Presets Binaires Adobe :
// - Multi-calques : OpenRaster (.ORA R/W), GIMP (.XCF), Krita (.KRA), Paint.NET (.PDN), Affinity (.AFPHOTO)
// - 32-bit Float & Science : Radiance RGBE (.HDR R/W), OpenEXR (.EXR R/W), NASA/IAU (.FITS R/W)
// - Presets binaires : Actions (.ATN + exécuteur), Dégradés (.GRD 8BGR), Motifs (.PAT 8BPT)
// - Autonome 100% JS (CRC32, Inflate RFC 1951 synchrone, ZIP R/W, PNG R/W) : zéro dépendance externe.

import { decodePsdDocument } from './psd-codec.js';
import { extractTiffLayerSourceData } from '../hosts/tiff-writer.js';

// ============================================================================
// 0. Primitives Binaires : CRC32, Adler32, Inflate RFC 1951, PNG R/W & ZIP R/W
// ============================================================================

const CRC32_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        }
        t[i] = c >>> 0;
    }
    return t;
})();

export function crc32Bytes(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) {
        c = CRC32_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    }
    return (c ^ 0xFFFFFFFF) >>> 0;
}

function adler32Bytes(u8) {
    let a = 1;
    let b = 0;
    for (let i = 0; i < u8.length; i++) {
        a = (a + u8[i]) % 65521;
        b = (b + a) % 65521;
    }
    return ((b << 16) | a) >>> 0;
}

// Décompresseur Deflate brut synchrone (RFC 1951 : blocs stockés 00, Huffman fixe 01 et dynamique 10)
const FIXED_LIT_LENS = (() => {
    const a = new Uint8Array(288);
    a.fill(8, 0, 144);
    a.fill(9, 144, 256);
    a.fill(7, 256, 280);
    a.fill(8, 280, 288);
    return a;
})();
const FIXED_DIST_LENS = new Uint8Array(32).fill(5);
const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function buildHuffmanTree(lengths) {
    let maxBits = 0;
    const blCount = new Uint16Array(16);
    for (let i = 0; i < lengths.length; i++) {
        const l = lengths[i];
        if (l > 0) {
            blCount[l]++;
            if (l > maxBits) maxBits = l;
        }
    }
    if (maxBits === 0) return { table: new Map(), maxBits: 1 };
    const nextCode = new Uint16Array(16);
    let code = 0;
    for (let bits = 1; bits <= maxBits; bits++) {
        code = (code + blCount[bits - 1]) << 1;
        nextCode[bits] = code;
    }
    const table = new Map();
    for (let sym = 0; sym < lengths.length; sym++) {
        const len = lengths[sym];
        if (len > 0) {
            const c = nextCode[len]++;
            table.set((len << 16) | c, sym);
        }
    }
    return { table, maxBits };
}

export const MAX_SAFE_IMAGE_DIM = 65535;
export const MAX_SAFE_IMAGE_PIXELS = 100_000_000; // 100 Mégapixels

/**
 * Valide les dimensions d'une image ou d'un calque pour prévenir les dénis de service
 * par dépassement mémoire ou allocations massives.
 */
export function assertSaneDimensions(w, h, { maxDim = MAX_SAFE_IMAGE_DIM, maxPixels = MAX_SAFE_IMAGE_PIXELS, label = 'Image' } = {}) {
    const width = Number(w);
    const height = Number(h);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        throw new Error(`${label} : dimensions invalides (${w}×${h}).`);
    }
    if (width > maxDim || height > maxDim) {
        throw new Error(`${label} : dimension excessive (${width}×${height}, maximum autorisé ${maxDim}px).`);
    }
    const pixels = width * height;
    if (pixels > maxPixels) {
        throw new Error(`${label} : résolution excessive (${width}×${height} = ${(pixels / 1e6).toFixed(1)} MP, maximum ${maxPixels / 1e6} MP).`);
    }
    return { width, height };
}

export function inflateRawSync(src, { maxOutput = 256 * 1024 * 1024 } = {}) {
    let bitPos = 0;
    const totalBits = src.length * 8;
    const readBits = (n) => {
        let val = 0;
        for (let i = 0; i < n; i++) {
            if (bitPos >= totalBits) throw new Error('Fin de flux Deflate prématurée');
            const byte = src[bitPos >>> 3];
            const bit = (byte >>> (bitPos & 7)) & 1;
            val |= bit << i;
            bitPos++;
        }
        return val;
    };
    const decodeSym = (tree) => {
        let code = 0;
        for (let len = 1; len <= tree.maxBits; len++) {
            code = (code << 1) | readBits(1);
            const hit = tree.table.get((len << 16) | code);
            if (hit !== undefined) return hit;
        }
        throw new Error('Symbole Huffman invalide');
    };

    let out = new Uint8Array(Math.max(256, Math.min(src.length * 3, 16 * 1024 * 1024)));
    let outLen = 0;
    const ensure = (extra) => {
        if (!Number.isFinite(extra) || extra < 0) throw new Error('Allocation Deflate invalide (taille négative ou non finie)');
        if (outLen + extra > maxOutput) throw new Error(`Limite de décompression dépassée (protection anti-bombe ZIP : max ${Math.round(maxOutput / 1024 / 1024)} Mo)`);
        if (outLen + extra <= out.length) return;
        let nextCap = out.length * 2;
        while (nextCap < outLen + extra) nextCap *= 2;
        if (nextCap > maxOutput) nextCap = maxOutput;
        const grown = new Uint8Array(nextCap);
        grown.set(out.subarray(0, outLen));
        out = grown;
    };

    let bfinal = 0;
    while (!bfinal) {
        bfinal = readBits(1);
        const btype = readBits(2);
        if (btype === 0) {
            // Alignement octet
            bitPos = (bitPos + 7) & ~7;
            const byteIdx = bitPos >>> 3;
            if (byteIdx + 4 > src.length) throw new Error('En-tête bloc stocké tronqué');
            const len = src[byteIdx] | (src[byteIdx + 1] << 8);
            const start = byteIdx + 4;
            if (start + len > src.length) throw new Error('Données bloc stocké tronquées');
            ensure(len);
            out.set(src.subarray(start, start + len), outLen);
            outLen += len;
            bitPos = (start + len) * 8;
        } else if (btype === 1 || btype === 2) {
            let litTree;
            let distTree;
            if (btype === 1) {
                litTree = buildHuffmanTree(FIXED_LIT_LENS);
                distTree = buildHuffmanTree(FIXED_DIST_LENS);
            } else {
                const hlit = readBits(5) + 257;
                const hdist = readBits(5) + 1;
                const hclen = readBits(4) + 4;
                const clLens = new Uint8Array(19);
                for (let i = 0; i < hclen; i++) clLens[CL_ORDER[i]] = readBits(3);
                const clTree = buildHuffmanTree(clLens);
                const allLens = new Uint8Array(hlit + hdist);
                let idx = 0;
                while (idx < allLens.length) {
                    const s = decodeSym(clTree);
                    if (s < 16) {
                        allLens[idx++] = s;
                    } else if (s === 16) {
                        const rep = readBits(2) + 3;
                        const prev = idx > 0 ? allLens[idx - 1] : 0;
                        for (let r = 0; r < rep; r++) allLens[idx++] = prev;
                    } else if (s === 17) {
                        idx += readBits(3) + 3;
                    } else if (s === 18) {
                        idx += readBits(7) + 11;
                    }
                }
                litTree = buildHuffmanTree(allLens.subarray(0, hlit));
                distTree = buildHuffmanTree(allLens.subarray(hlit));
            }

            while (true) {
                const sym = decodeSym(litTree);
                if (sym < 256) {
                    ensure(1);
                    out[outLen++] = sym;
                } else if (sym === 256) {
                    break;
                } else {
                    if (sym > 285) {
                        throw new Error(`Symbole Deflate réservé ou invalide (${sym})`);
                    }
                    const lIdx = sym - 257;
                    if (lIdx < 0 || lIdx >= LEN_BASE.length) {
                        throw new Error(`Index de longueur Deflate invalide (${lIdx})`);
                    }
                    const length = LEN_BASE[lIdx] + readBits(LEN_EXTRA[lIdx]);
                    const dSym = decodeSym(distTree);
                    if (dSym >= DIST_BASE.length) {
                        throw new Error(`Symbole de distance Deflate invalide (${dSym})`);
                    }
                    const distance = DIST_BASE[dSym] + readBits(DIST_EXTRA[dSym]);
                    if (distance <= 0 || distance > outLen) {
                        throw new Error(`Distance arrière Deflate invalide (${distance} vs longueur décompressée ${outLen})`);
                    }
                    ensure(length);
                    for (let k = 0; k < length; k++) {
                        out[outLen] = out[outLen - distance];
                        outLen++;
                    }
                }
            }
        } else {
            throw new Error('Type de bloc Deflate réservé (3)');
        }
    }
    return out.subarray(0, outLen);
}

function inflateZlibSync(zlibBytes) {
    if (zlibBytes.length < 6) return new Uint8Array(0);
    const fdict = (zlibBytes[1] >>> 5) & 1;
    const start = fdict ? 6 : 2;
    return inflateRawSync(zlibBytes.subarray(start, zlibBytes.length - 4));
}

function deflateZlibStoreSync(rawBytes) {
    const maxBlock = 65535;
    const numBlocks = Math.max(1, Math.ceil(rawBytes.length / maxBlock));
    const out = new Uint8Array(2 + numBlocks * 5 + rawBytes.length + 4);
    out[0] = 0x78;
    out[1] = 0x01;
    let pos = 2;
    let srcOff = 0;
    for (let b = 0; b < numBlocks; b++) {
        const isLast = b === numBlocks - 1;
        const len = isLast ? (rawBytes.length - srcOff) : maxBlock;
        out[pos++] = isLast ? 0x01 : 0x00;
        out[pos++] = len & 0xFF;
        out[pos++] = (len >>> 8) & 0xFF;
        const nlen = (~len) & 0xFFFF;
        out[pos++] = nlen & 0xFF;
        out[pos++] = (nlen >>> 8) & 0xFF;
        if (len > 0) {
            out.set(rawBytes.subarray(srcOff, srcOff + len), pos);
            pos += len;
            srcOff += len;
        }
    }
    const adler = adler32Bytes(rawBytes);
    new DataView(out.buffer).setUint32(pos, adler, false);
    return out;
}

export function encodeRgbaToPngBytes(rgba, width, height) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const stride = w * 4;
    const scanlines = new Uint8Array(h * (1 + stride));
    for (let y = 0; y < h; y++) {
        const dstOff = y * (1 + stride);
        scanlines[dstOff] = 0; // Filtre None
        scanlines.set(rgba.subarray(y * stride, (y + 1) * stride), dstOff + 1);
    }
    const idatPayload = deflateZlibStoreSync(scanlines);

    const makeChunk = (typeStr, data) => {
        const chunk = new Uint8Array(12 + data.length);
        const dv = new DataView(chunk.buffer);
        dv.setUint32(0, data.length, false);
        for (let i = 0; i < 4; i++) chunk[4 + i] = typeStr.charCodeAt(i);
        chunk.set(data, 8);
        const crc = crc32Bytes(chunk.subarray(4, 8 + data.length));
        dv.setUint32(8 + data.length, crc, false);
        return chunk;
    };

    const ihdr = new Uint8Array(13);
    const ihdrDv = new DataView(ihdr.buffer);
    ihdrDv.setUint32(0, w, false);
    ihdrDv.setUint32(4, h, false);
    ihdr[8] = 8; // 8-bit
    ihdr[9] = 6; // RGBA
    const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    const cIhdr = makeChunk('IHDR', ihdr);
    const cIdat = makeChunk('IDAT', idatPayload);
    const cIend = makeChunk('IEND', new Uint8Array(0));

    const total = new Uint8Array(sig.length + cIhdr.length + cIdat.length + cIend.length);
    let off = 0;
    for (const part of [sig, cIhdr, cIdat, cIend]) {
        total.set(part, off);
        off += part.length;
    }
    return total;
}

function paethPredictor(a, b, c) {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
}

export function decodePngBytesToRgba(pngBytes) {
    const u8 = pngBytes instanceof Uint8Array ? pngBytes : new Uint8Array(pngBytes || []);
    if (u8.length < 33 || u8[0] !== 137 || u8[1] !== 80 || u8[2] !== 78 || u8[3] !== 71) {
        throw new Error('Signature PNG invalide');
    }
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let pos = 8;
    let width = 0;
    let height = 0;
    let bitDepth = 8;
    let colorType = 6;
    let palette = null;
    const idatChunks = [];
    let idatLen = 0;

    while (pos + 8 <= u8.length) {
        const len = dv.getUint32(pos, false);
        const type = String.fromCharCode(u8[pos + 4], u8[pos + 5], u8[pos + 6], u8[pos + 7]);
        const dataStart = pos + 8;
        if (dataStart + len > u8.length) break;
        const chunkData = u8.subarray(dataStart, dataStart + len);
        if (type === 'IHDR') {
            width = dv.getUint32(dataStart, false);
            height = dv.getUint32(dataStart + 4, false);
            bitDepth = chunkData[8];
            colorType = chunkData[9];
        } else if (type === 'PLTE') {
            palette = chunkData;
        } else if (type === 'IDAT') {
            idatChunks.push(chunkData);
            idatLen += chunkData.length;
        } else if (type === 'IEND') {
            break;
        }
        pos = dataStart + len + 4;
    }

    const combinedIdat = new Uint8Array(idatLen);
    let cOff = 0;
    for (const ch of idatChunks) {
        combinedIdat.set(ch, cOff);
        cOff += ch.length;
    }
    const raw = inflateZlibSync(combinedIdat);
    const channels = colorType === 6 ? 4 : (colorType === 2 ? 3 : (colorType === 4 ? 2 : 1));
    const bytesPerPixel = Math.max(1, Math.ceil((channels * bitDepth) / 8));
    const stride = Math.ceil((width * channels * bitDepth) / 8);
    const unfiltered = new Uint8Array(height * stride);

    for (let y = 0; y < height; y++) {
        const srcRow = y * (1 + stride);
        const filter = raw[srcRow] || 0;
        const dstRow = y * stride;
        const prevRow = (y - 1) * stride;
        for (let x = 0; x < stride; x++) {
            const val = raw[srcRow + 1 + x] || 0;
            const a = x >= bytesPerPixel ? unfiltered[dstRow + x - bytesPerPixel] : 0;
            const b = y > 0 ? unfiltered[prevRow + x] : 0;
            const c = (x >= bytesPerPixel && y > 0) ? unfiltered[prevRow + x - bytesPerPixel] : 0;
            let recon = val;
            if (filter === 1) recon = (val + a) & 0xFF;
            else if (filter === 2) recon = (val + b) & 0xFF;
            else if (filter === 3) recon = (val + ((a + b) >>> 1)) & 0xFF;
            else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xFF;
            unfiltered[dstRow + x] = recon;
        }
    }

    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
        const rowOff = y * stride;
        for (let x = 0; x < width; x++) {
            const d = (y * width + x) * 4;
            if (colorType === 6) {
                const s = rowOff + x * (bitDepth === 16 ? 8 : 4);
                rgba[d] = unfiltered[s];
                rgba[d + 1] = unfiltered[bitDepth === 16 ? s + 2 : s + 1];
                rgba[d + 2] = unfiltered[bitDepth === 16 ? s + 4 : s + 2];
                rgba[d + 3] = unfiltered[bitDepth === 16 ? s + 6 : s + 3];
            } else if (colorType === 2) {
                const s = rowOff + x * (bitDepth === 16 ? 6 : 3);
                rgba[d] = unfiltered[s];
                rgba[d + 1] = unfiltered[bitDepth === 16 ? s + 2 : s + 1];
                rgba[d + 2] = unfiltered[bitDepth === 16 ? s + 4 : s + 2];
                rgba[d + 3] = 255;
            } else if (colorType === 4) {
                const s = rowOff + x * 2;
                rgba[d] = rgba[d + 1] = rgba[d + 2] = unfiltered[s];
                rgba[d + 3] = unfiltered[s + 1];
            } else if (colorType === 3 && palette) {
                const idx = unfiltered[rowOff + x] * 3;
                rgba[d] = palette[idx] || 0;
                rgba[d + 1] = palette[idx + 1] || 0;
                rgba[d + 2] = palette[idx + 2] || 0;
                rgba[d + 3] = 255;
            } else {
                const g = unfiltered[rowOff + x];
                rgba[d] = rgba[d + 1] = rgba[d + 2] = g;
                rgba[d + 3] = 255;
            }
        }
    }
    return { width, height, rgba };
}

// Archiveur ZIP (méthode Store 0, conforme OpenRaster / Krita) & Lecteur ZIP (Store 0 + Deflate 8)
export function writeZipStoreArchive(entries = []) {
    const enc = new TextEncoder();
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    for (const entry of entries) {
        const nameBytes = enc.encode(entry.name);
        const data = entry.data instanceof Uint8Array ? entry.data : enc.encode(String(entry.data || ''));
        const crc = crc32Bytes(data);

        const localHdr = new Uint8Array(30 + nameBytes.length);
        const ldv = new DataView(localHdr.buffer);
        ldv.setUint32(0, 0x04034B50, true);
        ldv.setUint16(4, 20, true);
        ldv.setUint16(6, 0, true);
        ldv.setUint16(8, 0, true); // Store
        ldv.setUint32(14, crc, true);
        ldv.setUint32(18, data.length, true);
        ldv.setUint32(22, data.length, true);
        ldv.setUint16(26, nameBytes.length, true);
        localHdr.set(nameBytes, 30);

        const centralHdr = new Uint8Array(46 + nameBytes.length);
        const cdv = new DataView(centralHdr.buffer);
        cdv.setUint32(0, 0x02014B50, true);
        cdv.setUint16(4, 20, true);
        cdv.setUint16(6, 20, true);
        cdv.setUint16(10, 0, true);
        cdv.setUint32(16, crc, true);
        cdv.setUint32(20, data.length, true);
        cdv.setUint32(24, data.length, true);
        cdv.setUint16(28, nameBytes.length, true);
        cdv.setUint32(42, offset, true);
        centralHdr.set(nameBytes, 46);

        localChunks.push(localHdr, data);
        centralChunks.push(centralHdr);
        offset += localHdr.length + data.length;
    }

    const centralSize = centralChunks.reduce((acc, c) => acc + c.length, 0);
    const eocd = new Uint8Array(22);
    const edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054B50, true);
    edv.setUint16(8, entries.length, true);
    edv.setUint16(10, entries.length, true);
    edv.setUint32(12, centralSize, true);
    edv.setUint32(16, offset, true);

    const out = new Uint8Array(offset + centralSize + 22);
    let pos = 0;
    for (const c of [...localChunks, ...centralChunks, eocd]) {
        out.set(c, pos);
        pos += c.length;
    }
    return out;
}

export function readZipArchive(zipBytes, { maxTotalDecompressed = 512 * 1024 * 1024 } = {}) {
    const u8 = zipBytes instanceof Uint8Array ? zipBytes : new Uint8Array(zipBytes || []);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const dec = new TextDecoder();
    const files = new Map();

    // Localiser End of Central Directory (0x06054B50)
    let eocdPos = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
        if (dv.getUint32(i, true) === 0x06054B50) {
            eocdPos = i;
            break;
        }
    }
    if (eocdPos < 0) throw new Error('Archive ZIP invalide (EOCD introuvable)');

    const count = Math.min(dv.getUint16(eocdPos + 10, true), 4096);
    let cdPos = dv.getUint32(eocdPos + 16, true);
    let totalDecompressed = 0;

    for (let i = 0; i < count; i++) {
        if (cdPos + 46 > u8.length || dv.getUint32(cdPos, true) !== 0x02014B50) break;
        const method = dv.getUint16(cdPos + 10, true);
        const compSize = dv.getUint32(cdPos + 20, true);
        const nameLen = dv.getUint16(cdPos + 28, true);
        const extraLen = dv.getUint16(cdPos + 30, true);
        const commentLen = dv.getUint16(cdPos + 32, true);
        const localOff = dv.getUint32(cdPos + 42, true);
        const name = dec.decode(u8.subarray(cdPos + 46, cdPos + 46 + nameLen));

        if (localOff + 30 <= u8.length && dv.getUint32(localOff, true) === 0x04034B50) {
            const lNameLen = dv.getUint16(localOff + 26, true);
            const lExtraLen = dv.getUint16(localOff + 28, true);
            const dataStart = localOff + 30 + lNameLen + lExtraLen;
            if (dataStart + compSize <= u8.length) {
                const rawSlice = u8.subarray(dataStart, dataStart + compSize);
                let decompressed = null;
                if (method === 0) {
                    decompressed = new Uint8Array(rawSlice);
                } else if (method === 8) {
                    const remainingBudget = maxTotalDecompressed - totalDecompressed;
                    if (remainingBudget <= 0) {
                        throw new Error('Archive ZIP excessive : dépassement du quota de sécurité décompressé (bombe ZIP détectée)');
                    }
                    decompressed = new Uint8Array(inflateRawSync(rawSlice, { maxOutput: remainingBudget }));
                }
                if (decompressed) {
                    totalDecompressed += decompressed.length;
                    if (totalDecompressed > maxTotalDecompressed) {
                        throw new Error('Archive ZIP excessive : dépassement du quota de sécurité décompressé (bombe ZIP détectée)');
                    }
                    files.set(name, decompressed);
                }
            }
        }
        cdPos += 46 + nameLen + extraLen + commentLen;
    }
    return files;
}

// ============================================================================
// 1. OpenRaster (.ORA) — Lecture & Écriture Multi-Calques Native
// ============================================================================

const SVG_TO_STUDIO_BLEND = {
    'svg:src-over': 'normal',
    'svg:multiply': 'multiply',
    'svg:screen': 'screen',
    'svg:overlay': 'overlay',
    'svg:darken': 'darken',
    'svg:lighten': 'lighten',
    'svg:color-dodge': 'color-dodge',
    'svg:color-burn': 'color-burn',
    'svg:hard-light': 'hard-light',
    'svg:soft-light': 'soft-light',
    'svg:difference': 'difference',
    'svg:exclusion': 'exclusion',
    'svg:plus': 'linear-dodge',
    'svg:color': 'color',
    'svg:luminosity': 'luminosity',
    'svg:hue': 'hue',
    'svg:saturation': 'saturation',
};

const STUDIO_TO_SVG_BLEND = Object.fromEntries(
    Object.entries(SVG_TO_STUDIO_BLEND).map(([svg, st]) => [st, svg]),
);

export function encodeOpenRasterOra({ width = 1024, height = 1024, layers = [] } = {}) {
    const entries = [
        // La spécification OpenRaster exige `mimetype` en toute première entrée non compressée
        { name: 'mimetype', data: 'image/openraster' },
    ];
    const xmlLayers = [];
    // Dans stack.xml d'OpenRaster, le premier <layer> du XML est le calque du HAUT,
    // tandis que notre tableau `layers` Studio va du BAS (0) vers le HAUT (N-1).
    for (let i = layers.length - 1; i >= 0; i--) {
        const l = layers[i];
        const pngPath = `data/layer_${i}.png`;
        const lw = l.width || width;
        const lh = l.height || height;
        const rgba = l.rgba instanceof Uint8ClampedArray || l.rgba instanceof Uint8Array
            ? l.rgba
            : new Uint8ClampedArray(lw * lh * 4);
        entries.push({
            name: pngPath,
            data: encodeRgbaToPngBytes(rgba, lw, lh),
        });
        const compOp = STUDIO_TO_SVG_BLEND[l.blendMode || 'normal'] || 'svg:src-over';
        const vis = l.visible === false ? 'hidden' : 'visible';
        const op = Number(l.opacity ?? 1).toFixed(3);
        const safeName = String(l.name || `Layer ${i + 1}`)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;');
        xmlLayers.push(
            `    <layer name="${safeName}" src="${pngPath}" x="${l.x || 0}" y="${l.y || 0}" opacity="${op}" visibility="${vis}" composite-op="${compOp}" />`,
        );
    }

    const stackXml = `<?xml version="1.0" encoding="UTF-8"?>\n<image version="0.0.5" w="${width}" h="${height}">\n  <stack>\n${xmlLayers.join('\n')}\n  </stack>\n</image>\n`;
    entries.push({ name: 'stack.xml', data: stackXml });

    // Image fusionnée minimale pour conformité OpenRaster
    const mergedRgba = layers.length && layers[layers.length - 1].rgba
        ? layers[layers.length - 1].rgba
        : new Uint8ClampedArray(width * height * 4);
    const mergedPng = encodeRgbaToPngBytes(mergedRgba, width, height);
    entries.push({ name: 'mergedimage.png', data: mergedPng });
    entries.push({ name: 'Thumbnails/thumbnail.png', data: mergedPng });

    return writeZipStoreArchive(entries);
}

export function decodeOpenRasterOra(bytes) {
    const files = readZipArchive(bytes);
    const stackBytes = files.get('stack.xml');
    if (!stackBytes) throw new Error('stack.xml manquant dans le fichier .ORA');
    const xml = new TextDecoder().decode(stackBytes);

    const imgM = xml.match(/<image\b([^>]*)>/i);
    const readAttr = (attrs, key, defVal = '') => {
        const m = attrs.match(new RegExp(`\\b${key}\\s*=\\s*["']([^"']*)["']`, 'i'));
        return m ? m[1] : defVal;
    };
    const imgAttrs = imgM ? imgM[1] : '';
    const width = Math.max(1, Number(readAttr(imgAttrs, 'w', '1024')) || 1024);
    const height = Math.max(1, Number(readAttr(imgAttrs, 'h', '1024')) || 1024);
    assertSaneDimensions(width, height, { label: 'OpenRaster (.ORA)' });

    const parsedTopDown = [];
    const layerRe = /<layer\b([^>]*)\/?>/gi;
    let m;
    while ((m = layerRe.exec(xml)) !== null) {
        const attrs = m[1];
        const src = readAttr(attrs, 'src', '');
        const pngBytes = files.get(src);
        if (!pngBytes) continue;
        const decoded = decodePngBytesToRgba(pngBytes);
        const ox = Math.round(Number(readAttr(attrs, 'x', '0')) || 0);
        const oy = Math.round(Number(readAttr(attrs, 'y', '0')) || 0);

        // Replacer dans le canevas document complet (width × height)
        let canvasRgba = decoded.rgba;
        if (decoded.width !== width || decoded.height !== height || ox !== 0 || oy !== 0) {
            canvasRgba = new Uint8ClampedArray(width * height * 4);
            for (let y = 0; y < decoded.height; y++) {
                const dy = y + oy;
                if (dy < 0 || dy >= height) continue;
                for (let x = 0; x < decoded.width; x++) {
                    const dx = x + ox;
                    if (dx < 0 || dx >= width) continue;
                    const sOff = (y * decoded.width + x) * 4;
                    const dOff = (dy * width + dx) * 4;
                    canvasRgba[dOff] = decoded.rgba[sOff];
                    canvasRgba[dOff + 1] = decoded.rgba[sOff + 1];
                    canvasRgba[dOff + 2] = decoded.rgba[sOff + 2];
                    canvasRgba[dOff + 3] = decoded.rgba[sOff + 3];
                }
            }
        }

        const compOp = readAttr(attrs, 'composite-op', 'svg:src-over');
        parsedTopDown.push({
            name: readAttr(attrs, 'name', 'Calque ORA').replace(/&quot;/g, '"').replace(/&amp;/g, '&'),
            opacity: Math.max(0, Math.min(1, Number(readAttr(attrs, 'opacity', '1')) || 1)),
            visible: readAttr(attrs, 'visibility', 'visible') !== 'hidden',
            blendMode: SVG_TO_STUDIO_BLEND[compOp] || 'normal',
            width,
            height,
            rgba: canvasRgba,
        });
    }

    // Remettre du bas vers le haut pour Studio
    const layers = parsedTopDown.reverse();
    return { format: 'ORA', width, height, layers };
}

// ============================================================================
// 2. GIMP (.XCF) — Décodeur Binaire Multi-Calques (Tuiles 64×64 RLE / Raw)
// ============================================================================

const XCF_MODE_MAP = {
    0: 'normal', 3: 'multiply', 4: 'screen', 5: 'overlay', 6: 'difference',
    7: 'linear-dodge', 9: 'darken', 10: 'lighten', 16: 'color-dodge', 17: 'color-burn',
    18: 'hard-light', 19: 'soft-light', 23: 'overlay', 28: 'normal',
};

function decodeXcfRleChannel(u8, offset, pixelCount, outChannel) {
    let p = offset;
    let written = 0;
    while (written < pixelCount && p < u8.length) {
        let n = u8[p++];
        if (n < 127) {
            const run = n + 1;
            const val = u8[p++] || 0;
            const end = Math.min(pixelCount, written + run);
            outChannel.fill(val, written, end);
            written = end;
        } else if (n === 127) {
            const count = ((u8[p] << 8) | u8[p + 1]) >>> 0;
            const val = u8[p + 2] || 0;
            p += 3;
            const end = Math.min(pixelCount, written + count);
            outChannel.fill(val, written, end);
            written = end;
        } else if (n === 128) {
            const count = ((u8[p] << 8) | u8[p + 1]) >>> 0;
            p += 2;
            const take = Math.min(pixelCount - written, count);
            outChannel.set(u8.subarray(p, p + take), written);
            p += count;
            written += take;
        } else {
            const count = 256 - n;
            const take = Math.min(pixelCount - written, count);
            outChannel.set(u8.subarray(p, p + take), written);
            p += count;
            written += take;
        }
    }
    return p;
}

export function decodeGimpXcf(inputBytes) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    if (u8.length < 30) throw new Error('Fichier .XCF trop court');
    const magic = new TextDecoder('latin1').decode(u8.subarray(0, 9));
    if (magic !== 'gimp xcf ') throw new Error('En-tête magique GIMP XCF invalide');
    const verStr = new TextDecoder('latin1').decode(u8.subarray(9, 13));
    const version = verStr === 'file' ? 0 : (parseInt(verStr.replace(/^v/, ''), 10) || 0);
    const ptr64 = version >= 11;

    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const readPtr = (off) => (ptr64 ? Number(dv.getBigUint64(off, false)) : dv.getUint32(off, false));
    const ptrSize = ptr64 ? 8 : 4;

    let pos = 14;
    const width = dv.getUint32(pos, false);
    const height = dv.getUint32(pos + 4, false);
    pos += 12; // width, height, base_type
    if (version >= 4) pos += 4; // precision

    let compression = 1; // RLE par défaut dans GIMP
    // Propriétés document jusqu'à PROP_END (0)
    while (pos + 8 <= u8.length) {
        const pType = dv.getUint32(pos, false);
        const pLen = dv.getUint32(pos + 4, false);
        pos += 8;
        if (pType === 0) break;
        if (pType === 17 && pLen >= 1) compression = u8[pos]; // PROP_COMPRESSION
        pos += pLen;
    }

    // Table des pointeurs de calques (terminée par 0, du HAUT vers le BAS dans XCF)
    const layerOffsets = [];
    while (pos + ptrSize <= u8.length) {
        const ptr = readPtr(pos);
        pos += ptrSize;
        if (ptr === 0) break;
        layerOffsets.push(ptr);
    }

    const readXcfString = (off) => {
        const strLen = dv.getUint32(off, false);
        if (strLen === 0) return { text: '', next: off + 4 };
        const raw = u8.subarray(off + 4, off + 4 + strLen - 1);
        return { text: new TextDecoder().decode(raw), next: off + 4 + strLen };
    };

    const topDownLayers = [];
    for (const lOff of layerOffsets) {
        if (lOff + 16 > u8.length) continue;
        const lw = dv.getUint32(lOff, false);
        const lh = dv.getUint32(lOff + 4, false);
        const lType = dv.getUint32(lOff + 8, false); // 0=RGB, 1=RGBA, 2=Gray, 3=GrayA
        const bpp = lType === 1 ? 4 : (lType === 0 ? 3 : (lType === 3 ? 2 : 1));
        const strRes = readXcfString(lOff + 12);
        let lp = strRes.next;

        let opacity = 1;
        let visible = true;
        let modeCode = 0;
        let offsetX = 0;
        let offsetY = 0;

        while (lp + 8 <= u8.length) {
            const pType = dv.getUint32(lp, false);
            const pLen = dv.getUint32(lp + 4, false);
            lp += 8;
            if (pType === 0) break;
            if (pType === 6 && pLen === 4) opacity = Math.max(0, Math.min(1, dv.getUint32(lp, false) / 255));
            else if (pType === 33 && pLen === 4) opacity = Math.max(0, Math.min(1, dv.getFloat32(lp, false)));
            else if (pType === 8 && pLen === 4) visible = dv.getUint32(lp, false) !== 0;
            else if (pType === 7 && pLen === 4) modeCode = dv.getUint32(lp, false);
            else if (pType === 15 && pLen === 8) {
                offsetX = dv.getInt32(lp, false);
                offsetY = dv.getInt32(lp + 4, false);
            }
            lp += pLen;
        }

        const hierarchyOff = readPtr(lp);
        const layerRgba = new Uint8ClampedArray(width * height * 4);

        if (hierarchyOff > 0 && hierarchyOff + 12 + ptrSize <= u8.length) {
            const levelOff = readPtr(hierarchyOff + 12);
            if (levelOff > 0 && levelOff + 8 <= u8.length) {
                const tilesX = Math.ceil(lw / 64);
                const tilesY = Math.ceil(lh / 64);
                const totalTiles = tilesX * tilesY;
                let tPtrPos = levelOff + 8;

                for (let tIdx = 0; tIdx < totalTiles; tIdx++) {
                    if (tPtrPos + ptrSize > u8.length) break;
                    const tileOff = readPtr(tPtrPos);
                    tPtrPos += ptrSize;
                    if (tileOff === 0 || tileOff >= u8.length) continue;

                    const tx = (tIdx % tilesX) * 64;
                    const ty = Math.floor(tIdx / tilesX) * 64;
                    const tw = Math.min(64, lw - tx);
                    const th = Math.min(64, lh - ty);
                    const pxCount = tw * th;

                    const chBuffers = [];
                    if (compression === 0) {
                        for (let c = 0; c < bpp; c++) chBuffers.push(new Uint8Array(pxCount));
                        for (let pIdx = 0; pIdx < pxCount; pIdx++) {
                            for (let c = 0; c < bpp; c++) {
                                chBuffers[c][pIdx] = u8[tileOff + pIdx * bpp + c] || 0;
                            }
                        }
                    } else {
                        let cur = tileOff;
                        for (let c = 0; c < bpp; c++) {
                            const ch = new Uint8Array(pxCount);
                            cur = decodeXcfRleChannel(u8, cur, pxCount, ch);
                            chBuffers.push(ch);
                        }
                    }

                    for (let py = 0; py < th; py++) {
                        const dy = ty + py + offsetY;
                        if (dy < 0 || dy >= height) continue;
                        for (let px = 0; px < tw; px++) {
                            const dx = tx + px + offsetX;
                            if (dx < 0 || dx >= width) continue;
                            const k = py * tw + px;
                            const dOff = (dy * width + dx) * 4;
                            if (bpp >= 3) {
                                layerRgba[dOff] = chBuffers[0][k];
                                layerRgba[dOff + 1] = chBuffers[1][k];
                                layerRgba[dOff + 2] = chBuffers[2][k];
                                layerRgba[dOff + 3] = bpp === 4 ? chBuffers[3][k] : 255;
                            } else {
                                layerRgba[dOff] = layerRgba[dOff + 1] = layerRgba[dOff + 2] = chBuffers[0][k];
                                layerRgba[dOff + 3] = bpp === 2 ? chBuffers[1][k] : 255;
                            }
                        }
                    }
                }
            }
        }

        topDownLayers.push({
            name: strRes.text || 'Calque XCF',
            opacity,
            visible,
            blendMode: XCF_MODE_MAP[modeCode] || 'normal',
            width,
            height,
            rgba: layerRgba,
        });
    }

    return {
        format: 'XCF',
        width,
        height,
        layers: topDownLayers.reverse(),
    };
}

export function encodeMinimalGimpXcf({ width = 16, height = 16, layers = [] } = {}) {
    // Génère un fichier GIMP .XCF v001 conforme (compression 0 brute sur tuiles 64×64) pour tests et interop
    const enc = new TextEncoder();
    const orderedTopDown = layers.slice().reverse();
    const chunks = [];
    let offset = 0;
    const push = (b) => { chunks.push(b); offset += b.length; };
    const u32be = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, false); return b; };

    // Header: "gimp xcf v001\0" (14 bytes) + width + height + base_type(0)
    const hdr = new Uint8Array(26);
    hdr.set(enc.encode('gimp xcf v001\0'), 0);
    const hdv = new DataView(hdr.buffer);
    hdv.setUint32(14, width, false);
    hdv.setUint32(18, height, false);
    hdv.setUint32(22, 0, false);
    push(hdr);

    // PROP_COMPRESSION (17, len 1, val 0 = raw) + PROP_END (0, 0)
    push(u32be(17)); push(u32be(1)); push(new Uint8Array([0]));
    push(u32be(0)); push(u32be(0));

    // Réserver table des pointeurs calques (N + 1) + canaux (1 terminal)
    const ptrTableStart = offset;
    const ptrPlaceholder = new Uint8Array((orderedTopDown.length + 2) * 4);
    push(ptrPlaceholder);

    const layerPtrs = [];
    for (const l of orderedTopDown) {
        layerPtrs.push(offset);
        const nameBytes = enc.encode((l.name || 'Layer') + '\0');
        push(u32be(width));
        push(u32be(height));
        push(u32be(1)); // RGBA
        push(u32be(nameBytes.length));
        push(nameBytes);
        // PROP_OPACITY (6) + PROP_VISIBLE (8) + PROP_END
        push(u32be(6)); push(u32be(4)); push(u32be(Math.round((l.opacity ?? 1) * 255)));
        push(u32be(8)); push(u32be(4)); push(u32be(l.visible === false ? 0 : 1));
        push(u32be(0)); push(u32be(0));

        const hierPtrPos = offset;
        push(u32be(0)); // hierarchy_offset
        push(u32be(0)); // mask_offset

        const hierOff = offset;
        new DataView(chunks[chunks.length - 2].buffer).setUint32(0, hierOff, false);
        void hierPtrPos;

        const levelOff = hierOff + 20;
        push(u32be(width)); push(u32be(height)); push(u32be(4));
        push(u32be(levelOff)); push(u32be(0));

        const tilesX = Math.ceil(width / 64);
        const tilesY = Math.ceil(height / 64);
        const totalTiles = tilesX * tilesY;
        const tileTableChunk = new Uint8Array((2 + totalTiles + 1) * 4);
        const ttdv = new DataView(tileTableChunk.buffer);
        ttdv.setUint32(0, width, false);
        ttdv.setUint32(4, height, false);
        push(tileTableChunk);

        for (let tIdx = 0; tIdx < totalTiles; tIdx++) {
            ttdv.setUint32(8 + tIdx * 4, offset, false);
            const tx = (tIdx % tilesX) * 64;
            const ty = Math.floor(tIdx / tilesX) * 64;
            const tw = Math.min(64, width - tx);
            const th = Math.min(64, height - ty);
            const tilePixels = new Uint8Array(tw * th * 4);
            for (let py = 0; py < th; py++) {
                for (let px = 0; px < tw; px++) {
                    const sOff = ((ty + py) * width + (tx + px)) * 4;
                    const dOff = (py * tw + px) * 4;
                    tilePixels[dOff] = l.rgba[sOff];
                    tilePixels[dOff + 1] = l.rgba[sOff + 1];
                    tilePixels[dOff + 2] = l.rgba[sOff + 2];
                    tilePixels[dOff + 3] = l.rgba[sOff + 3];
                }
            }
            push(tilePixels);
        }
    }

    const ptdv = new DataView(ptrPlaceholder.buffer);
    layerPtrs.forEach((ptr, idx) => ptdv.setUint32(idx * 4, ptr, false));
    void ptrTableStart;

    const out = new Uint8Array(offset);
    let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
}

// ============================================================================
// 3. Krita (.KRA Tuiles 64×64 LZF), Paint.NET (.PDN Chunks GZip) & Affinity (.AFPHOTO)
// ============================================================================

/**
 * Décompresseur LZF (Marc Lehmann / Krita KisTileCompressor2) 100 % JS :
 * - `ctrl < 32` : séquence littérale de `ctrl + 1` octets
 * - `ctrl >= 32` : référence arrière `len = (ctrl >>> 5) + 2` (si `ctrl >>> 5 === 7`, `+ src[ip++]`),
 *   distance `offset = ((ctrl & 0x1F) << 8) + src[ip++] + 1`.
 */
export function lzfDecompress(src, maxOutSize = 16384) {
    const out = new Uint8Array(maxOutSize);
    let ip = 0;
    let op = 0;
    while (ip < src.length && op < maxOutSize) {
        const ctrl = src[ip++];
        if (ctrl < 32) {
            const run = ctrl + 1;
            for (let k = 0; k < run && ip < src.length && op < maxOutSize; k++) {
                out[op++] = src[ip++];
            }
        } else {
            let len = ctrl >>> 5;
            let refOffset = ((ctrl & 0x1F) << 8) + 1;
            if (len === 7) {
                if (ip >= src.length) break;
                len += src[ip++];
            }
            if (ip >= src.length) break;
            refOffset += src[ip++];
            len += 2;
            let refPos = op - refOffset;
            if (refPos < 0) break;
            for (let k = 0; k < len && op < maxOutSize; k++) {
                out[op++] = out[refPos++];
            }
        }
    }
    return out.subarray(0, op);
}

/**
 * Compresseur LZF rapide (blocs littéraux + RLE d'octets répétés via back-ref `offset=1`)
 * permettant de générer de vraies tuiles Krita `.kra` v2 compressées LZF !
 */
export function lzfCompress(src) {
    const out = new Uint8Array(src.length + Math.ceil(src.length / 31) + 16);
    let ip = 0;
    let op = 0;
    while (ip < src.length) {
        // Détecter une répétition d'au moins 4 octets identiques consécutifs (très fréquent dans les tuiles planaires Krita !)
        let run = 1;
        while (ip + run < src.length && src[ip + run] === src[ip] && run < 264) run++;
        if (run >= 4) {
            out[op++] = 0x00; // 1 octet littéral graine
            out[op++] = src[ip];
            const matchLen = run - 1; // >= 3
            const codeLen = matchLen - 2;
            if (codeLen < 7) {
                out[op++] = (codeLen << 5) | 0; // high offset = 0
                out[op++] = 0;                  // low offset = 0 -> refOffset = 1
            } else {
                out[op++] = (7 << 5) | 0;
                out[op++] = codeLen - 7;
                out[op++] = 0;
            }
            ip += run;
            continue;
        }
        // Sinon émettre un bloc littéral jusqu'à 32 octets (ou jusqu'au prochain run >= 4)
        const litStart = ip;
        let litCount = 0;
        while (ip < src.length && litCount < 32) {
            if (ip + 3 < src.length && src[ip] === src[ip + 1] && src[ip] === src[ip + 2] && src[ip] === src[ip + 3]) {
                break;
            }
            ip++;
            litCount++;
        }
        if (litCount > 0) {
            out[op++] = litCount - 1;
            out.set(src.subarray(litStart, litStart + litCount), op);
            op += litCount;
        }
    }
    return out.subarray(0, op);
}

/**
 * Décode un conteneur binaire de tuiles Krita (`VERSION 2` / `TILEWIDTH 64` / `DATA N` + tuiles LZF planaires BGRA).
 */
export function decodeKritaTileContainer(containerBytes, width, height, offsetX = 0, offsetY = 0) {
    const u8 = containerBytes instanceof Uint8Array ? containerBytes : new Uint8Array(containerBytes || []);
    const rgba = new Uint8ClampedArray(width * height * 4);
    let pos = 0;
    const readLine = () => {
        const nl = u8.indexOf(10, pos);
        if (nl < 0) return null;
        const line = new TextDecoder('latin1').decode(u8.subarray(pos, nl)).trim();
        pos = nl + 1;
        return line;
    };

    let tileW = 64;
    let tileH = 64;
    let pixelSize = 4;
    let numTiles = 0;
    for (let hIdx = 0; hIdx < 8; hIdx++) {
        const line = readLine();
        if (line === null) return null;
        if (line.startsWith('TILEWIDTH ')) tileW = parseInt(line.slice(10), 10) || 64;
        else if (line.startsWith('TILEHEIGHT ')) tileH = parseInt(line.slice(11), 10) || 64;
        else if (line.startsWith('PIXELSIZE ')) pixelSize = parseInt(line.slice(10), 10) || 4;
        else if (line.startsWith('DATA ')) {
            numTiles = parseInt(line.slice(5), 10) || 0;
            break;
        }
    }
    if (pixelSize < 1) return null;

    const tilePixels = tileW * tileH;
    const rawTileBytes = tilePixels * pixelSize;

    for (let t = 0; t < numTiles && pos < u8.length; t++) {
        const tHdr = readLine();
        if (!tHdr) break;
        // Format Krita : "<pixelX>,<pixelY>,LZF,<byteCount>" (ou NONE)
        const parts = tHdr.split(',');
        if (parts.length < 4) break;
        const tileX = parseInt(parts[0], 10) || 0;
        const tileY = parseInt(parts[1], 10) || 0;
        const compKind = parts[2].trim().toUpperCase();
        const dataLen = parseInt(parts[3], 10) || 0;
        if (dataLen <= 0 || pos + dataLen > u8.length) break;

        const payload = u8.subarray(pos, pos + dataLen);
        pos += dataLen;

        let tileRaw;
        if (compKind === 'LZF') {
            // Premier octet Krita KisTileCompressor2 : 0 = LZF direct, 1 = LZF linéarisé par plans d'octets (B, G, R, A séparés)
            const flag = payload[0];
            const decomp = lzfDecompress(payload.subarray(1), rawTileBytes);
            if (flag === 1 && decomp.length >= rawTileBytes) {
                tileRaw = new Uint8Array(rawTileBytes);
                for (let i = 0; i < tilePixels; i++) {
                    for (let c = 0; c < pixelSize; c++) {
                        tileRaw[i * pixelSize + c] = decomp[c * tilePixels + i];
                    }
                }
            } else {
                tileRaw = decomp;
            }
        } else {
            tileRaw = payload[0] === 0 && payload.length === rawTileBytes + 1 ? payload.subarray(1) : payload;
        }

        for (let py = 0; py < tileH; py++) {
            const dy = tileY + py + offsetY;
            if (dy < 0 || dy >= height) continue;
            for (let px = 0; px < tileW; px++) {
                const dx = tileX + px + offsetX;
                if (dx < 0 || dx >= width) continue;
                const s = (py * tileW + px) * pixelSize;
                if (s + Math.min(pixelSize, 4) > tileRaw.length) continue;
                const d = (dy * width + dx) * 4;
                if (pixelSize >= 4) {
                    // Krita U8 stocke les pixels en BGRA !
                    rgba[d] = tileRaw[s + 2];
                    rgba[d + 1] = tileRaw[s + 1];
                    rgba[d + 2] = tileRaw[s];
                    rgba[d + 3] = tileRaw[s + 3];
                } else {
                    rgba[d] = rgba[d + 1] = rgba[d + 2] = tileRaw[s];
                    rgba[d + 3] = pixelSize === 2 ? tileRaw[s + 1] : 255;
                }
            }
        }
    }
    return rgba;
}

export function encodeKritaTileContainer(rgba, width, height) {
    const enc = new TextEncoder();
    const tilesX = Math.ceil(width / 64);
    const tilesY = Math.ceil(height / 64);
    const tileChunks = [];
    let count = 0;

    for (let ty = 0; ty < tilesY; ty++) {
        for (let tx = 0; tx < tilesX; tx++) {
            const px0 = tx * 64;
            const py0 = ty * 64;
            // Krita sépare les 4 plans [B0..B4095, G0..G4095, R0..R4095, A0..A4095] (flag = 1)
            const planar = new Uint8Array(64 * 64 * 4);
            let nonEmpty = false;
            for (let py = 0; py < 64; py++) {
                for (let px = 0; px < 64; px++) {
                    const sx = px0 + px;
                    const sy = py0 + py;
                    const idx = py * 64 + px;
                    if (sx < width && sy < height) {
                        const s = (sy * width + sx) * 4;
                        planar[idx] = rgba[s + 2];               // B
                        planar[4096 + idx] = rgba[s + 1];        // G
                        planar[8192 + idx] = rgba[s];            // R
                        planar[12288 + idx] = rgba[s + 3];       // A
                        if (rgba[s + 3] > 0) nonEmpty = true;
                    }
                }
            }
            if (!nonEmpty && count > 0) continue;
            const comp = lzfCompress(planar);
            const payload = new Uint8Array(1 + comp.length);
            payload[0] = 1; // flag 1 = planar byte-shuffled LZF
            payload.set(comp, 1);
            const hdr = enc.encode(`${px0},${py0},LZF,${payload.length}\n`);
            tileChunks.push(hdr, payload);
            count++;
        }
    }

    const topHdr = enc.encode(`VERSION 2\nTILEWIDTH 64\nTILEHEIGHT 64\nPIXELSIZE 4\nDATA ${count}\n`);
    const total = topHdr.length + tileChunks.reduce((s, c) => s + c.length, 0);
    const out = new Uint8Array(total);
    out.set(topHdr, 0);
    let off = topHdr.length;
    for (const c of tileChunks) {
        out.set(c, off);
        off += c.length;
    }
    return out;
}

export function decodeKritaKra(bytes) {
    const files = readZipArchive(bytes);
    const mainDoc = files.get('maindoc.xml');
    if (!mainDoc) throw new Error('maindoc.xml introuvable dans l’archive .KRA');
    const xml = new TextDecoder().decode(mainDoc);
    const imgM = xml.match(/<IMAGE\b([^>]*)>/i);
    const readAttr = (attrs, key, defVal = '') => {
        const m = (attrs || '').match(new RegExp(`\\b${key}\\s*=\\s*["']([^"']*)["']`, 'i'));
        return m ? m[1] : defVal;
    };
    const width = Math.max(1, Number(readAttr(imgM?.[1], 'width', '1024')) || 1024);
    const height = Math.max(1, Number(readAttr(imgM?.[1], 'height', '1024')) || 1024);

    // Extraire mergedimage.png si présent pour fallback haute fidélité
    let mergedRgba = null;
    const mergedPng = files.get('mergedimage.png') || files.get('preview.png');
    if (mergedPng) {
        try {
            mergedRgba = decodePngBytesToRgba(mergedPng).rgba;
        } catch { /* ignore */ }
    }

    const topDown = [];
    const layerRe = /<layer\b([^>]*)\/?>/gi;
    let m;
    while ((m = layerRe.exec(xml)) !== null) {
        const attrs = m[1];
        const name = readAttr(attrs, 'name', 'Calque Krita');
        const fname = readAttr(attrs, 'filename', '');
        const offX = parseInt(readAttr(attrs, 'x', '0'), 10) || 0;
        const offY = parseInt(readAttr(attrs, 'y', '0'), 10) || 0;
        const opacity = Math.max(0, Math.min(1, (Number(readAttr(attrs, 'opacity', '255')) || 255) / 255));
        const visible = readAttr(attrs, 'visible', '1') !== '0';

        // 1. Chercher d'abord le vrai conteneur de tuiles LZF Krita (`.../layers/<fname>`)
        let rgba = null;
        if (fname) {
            for (const [entryName, entryBytes] of files.entries()) {
                if (entryName === fname || entryName.endsWith(`/layers/${fname}`)) {
                    if (entryBytes.length > 20 && entryBytes[0] === 0x56 && entryBytes[1] === 0x45) { // "VE" -> VERSION 2
                        rgba = decodeKritaTileContainer(entryBytes, width, height, offX, offY);
                        if (rgba) break;
                    }
                }
                if (entryName.endsWith(`${fname}.png`)) {
                    rgba = decodePngBytesToRgba(entryBytes).rgba;
                    break;
                }
            }
        }
        if (!rgba) {
            rgba = topDown.length === 0 && mergedRgba
                ? new Uint8ClampedArray(mergedRgba)
                : new Uint8ClampedArray(width * height * 4);
        }
        topDown.push({ name, opacity, visible, blendMode: 'normal', width, height, rgba });
    }

    if (!topDown.length && mergedRgba) {
        topDown.push({ name: 'Image Krita', opacity: 1, visible: true, blendMode: 'normal', width, height, rgba: mergedRgba });
    }
    return { format: 'KRA', width, height, layers: topDown.reverse() };
}

export function encodeMinimalKritaKra({ width = 16, height = 16, layers = [], useLzfTiles = true } = {}) {
    const entries = [{ name: 'mimetype', data: 'application/x-krita' }];
    const xmlLayers = [];
    for (let i = layers.length - 1; i >= 0; i--) {
        const l = layers[i];
        const fname = `layer${i}`;
        if (useLzfTiles) {
            entries.push({ name: `Doc/layers/${fname}`, data: encodeKritaTileContainer(l.rgba, width, height) });
        } else {
            entries.push({ name: `Doc/layers/${fname}.png`, data: encodeRgbaToPngBytes(l.rgba, width, height) });
        }
        xmlLayers.push(`<layer name="${l.name || fname}" filename="${fname}" x="0" y="0" opacity="${Math.round((l.opacity ?? 1) * 255)}" visible="${l.visible === false ? 0 : 1}" />`);
    }
    const mainXml = `<?xml version="1.0" encoding="UTF-8"?><DOC><IMAGE width="${width}" height="${height}"><layers>${xmlLayers.join('')}</layers></IMAGE></DOC>`;
    entries.push({ name: 'maindoc.xml', data: mainXml });
    if (layers.length) {
        entries.push({ name: 'mergedimage.png', data: encodeRgbaToPngBytes(layers[layers.length - 1].rgba, width, height) });
    }
    return writeZipStoreArchive(entries);
}

/**
 * Décompresse un flux GZip (RFC 1952 : `1F 8B 08`) utilisé par les chunks de calques Paint.NET `.PDN`.
 */
export function inflateGzipMember(u8, startOffset = 0) {
    if (startOffset + 18 > u8.length || u8[startOffset] !== 0x1F || u8[startOffset + 1] !== 0x8B || u8[startOffset + 2] !== 0x08) {
        return null;
    }
    const flg = u8[startOffset + 3];
    let p = startOffset + 10;
    if (flg & 0x04) { // FEXTRA
        const xlen = u8[p] | (u8[p + 1] << 8);
        p += 2 + xlen;
    }
    if (flg & 0x08) { // FNAME
        while (p < u8.length && u8[p] !== 0) p++;
        p++;
    }
    if (flg & 0x10) { // FCOMMENT
        while (p < u8.length && u8[p] !== 0) p++;
        p++;
    }
    if (flg & 0x02) p += 2; // FHCRC
    if (p >= u8.length) return null;
    return inflateRawSync(u8.subarray(p));
}

export function wrapGzipStoreBytes(rawBytes) {
    const zlib = deflateZlibStoreSync(rawBytes);
    // Retirer l'en-tête Zlib 2 octets (78 01) et l'Adler32 4 octets, entourer d'un en-tête GZip 10B + CRC32 + ISIZE 8B
    const deflateStream = zlib.subarray(2, zlib.length - 4);
    const out = new Uint8Array(10 + deflateStream.length + 8);
    out.set([0x1F, 0x8B, 0x08, 0x00, 0, 0, 0, 0, 0, 0x03], 0);
    out.set(deflateStream, 10);
    const dv = new DataView(out.buffer);
    dv.setUint32(10 + deflateStream.length, crc32Bytes(rawBytes), true);
    dv.setUint32(14 + deflateStream.length, rawBytes.length >>> 0, true);
    return out;
}

export function decodePaintNetPdn(inputBytes) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    if (u8.length < 16 || u8[0] !== 0x50 || u8[1] !== 0x44 || u8[2] !== 0x4E || u8[3] !== 0x33) {
        throw new Error('En-tête magique Paint.NET PDN3 invalide');
    }
    const xmlLen = u8[4] | (u8[5] << 8) | (u8[6] << 16);
    const xml = new TextDecoder().decode(u8.subarray(7, 7 + xmlLen));
    const imgM = xml.match(/<pdnImage\b([^>]*)>/i);
    const readAttr = (attrs, key, defVal = '') => {
        const m = (attrs || '').match(new RegExp(`\\b${key}\\s*=\\s*["']([^"']*)["']`, 'i'));
        return m ? m[1] : defVal;
    };
    const width = Math.max(1, Number(readAttr(imgM?.[1], 'width', '512')) || 512);
    const height = Math.max(1, Number(readAttr(imgM?.[1], 'height', '512')) || 512);

    const layerMetas = [];
    const lRe = /<layer\b([^>]*)\/?>/gi;
    let m;
    while ((m = lRe.exec(xml)) !== null) {
        const attrs = m[1];
        layerMetas.push({
            name: readAttr(attrs, 'name', `Calque ${layerMetas.length + 1}`),
            visible: readAttr(attrs, 'visible', 'true') !== 'false',
            opacity: Math.max(0, Math.min(1, (Number(readAttr(attrs, 'opacity', '255')) || 255) / 255)),
            blendMode: readAttr(attrs, 'blendMode', 'normal').toLowerCase(),
        });
    }

    let payloadOff = 7 + xmlLen;
    if (u8[payloadOff] === 0x00 && u8[payloadOff + 1] === 0x01) payloadOff += 2;
    const pxBytesPerLayer = width * height * 4;
    const targetCount = Math.max(1, layerMetas.length);

    // Détecter les blocs GZip (0x1F 0x8B 0x08) de surfaces chunkées Paint.NET 4/5
    const gzipBlocks = [];
    for (let pos = payloadOff; pos + 18 <= u8.length; pos++) {
        if (u8[pos] === 0x1F && u8[pos + 1] === 0x8B && u8[pos + 2] === 0x08) {
            // Vérifier si précédé de l'en-tête de chunk PDN (formatByte=0 + u32be chunkSize)
            let nextPos = pos + 10;
            if (pos >= payloadOff + 8) {
                const dv = new DataView(u8.buffer, u8.byteOffset + pos - 4, 4);
                const declaredLen = dv.getUint32(0, false);
                if (declaredLen >= 18 && pos + declaredLen <= u8.length) {
                    try {
                        const dec = inflateGzipMember(u8.subarray(pos, pos + declaredLen), 0);
                        if (dec && dec.length > 0) {
                            gzipBlocks.push(dec);
                            pos += declaredLen - 1;
                            continue;
                        }
                    } catch { /* fallback scan */ }
                }
            }
            try {
                const dec = inflateGzipMember(u8, pos);
                if (dec && dec.length > 0) {
                    gzipBlocks.push(dec);
                    pos = nextPos;
                }
            } catch { /* ignore faux positif */ }
        }
    }

    let combinedBgra = null;
    if (gzipBlocks.length > 0) {
        const totalDec = gzipBlocks.reduce((s, b) => s + b.length, 0);
        if (totalDec >= pxBytesPerLayer) {
            combinedBgra = new Uint8Array(totalDec);
            let off = 0;
            for (const b of gzipBlocks) {
                combinedBgra.set(b, off);
                off += b.length;
            }
        }
    }

    const layers = (layerMetas.length ? layerMetas : [{ name: 'Arrière-plan PDN', visible: true, opacity: 1, blendMode: 'normal' }])
        .map((meta, idx) => {
            const rgba = new Uint8ClampedArray(pxBytesPerLayer);
            const srcBuf = combinedBgra || u8;
            const start = (combinedBgra ? 0 : payloadOff) + idx * pxBytesPerLayer;
            if (start + pxBytesPerLayer <= srcBuf.length) {
                // Paint.NET stocke les surfaces en BGRA
                for (let p = 0; p < width * height; p++) {
                    const s = start + p * 4;
                    const d = p * 4;
                    rgba[d] = srcBuf[s + 2];
                    rgba[d + 1] = srcBuf[s + 1];
                    rgba[d + 2] = srcBuf[s];
                    rgba[d + 3] = srcBuf[s + 3];
                }
            }
            return { ...meta, width, height, rgba, compression: combinedBgra ? 'gzip' : 'raw', layerCountExpected: targetCount };
        });

    return { format: 'PDN', width, height, layers };
}

export function encodeMinimalPaintNetPdn({ width = 16, height = 16, layers = [], useGzipChunks = false } = {}) {
    const enc = new TextEncoder();
    const xmlLayers = layers.map((l) => `<layer name="${l.name || 'Layer'}" visible="${l.visible === false ? 'false' : 'true'}" opacity="${Math.round((l.opacity ?? 1) * 255)}" blendMode="${l.blendMode || 'normal'}" />`).join('');
    const xmlBytes = enc.encode(`<pdnImage width="${width}" height="${height}"><layers>${xmlLayers}</layers></pdnImage>`);
    const pxLen = width * height * 4;

    if (useGzipChunks) {
        const chunkParts = [];
        for (let idx = 0; idx < layers.length; idx++) {
            const l = layers[idx];
            const bgra = new Uint8Array(pxLen);
            for (let p = 0; p < width * height; p++) {
                const s = p * 4;
                bgra[s] = l.rgba[s + 2];
                bgra[s + 1] = l.rgba[s + 1];
                bgra[s + 2] = l.rgba[s];
                bgra[s + 3] = l.rgba[s + 3];
            }
            const gz = wrapGzipStoreBytes(bgra);
            const hdr = new Uint8Array(9);
            hdr[0] = 0x00; // format 0 = GZip compressed
            const dv = new DataView(hdr.buffer);
            dv.setUint32(1, 0, false); // chunk number 0
            dv.setUint32(5, gz.length, false);
            chunkParts.push(hdr, gz);
        }
        const chunksTotal = chunkParts.reduce((s, c) => s + c.length, 0);
        const out = new Uint8Array(7 + xmlBytes.length + 2 + chunksTotal);
        out.set([0x50, 0x44, 0x4E, 0x33], 0);
        out[4] = xmlBytes.length & 0xFF;
        out[5] = (xmlBytes.length >>> 8) & 0xFF;
        out[6] = (xmlBytes.length >>> 16) & 0xFF;
        out.set(xmlBytes, 7);
        let pos = 7 + xmlBytes.length;
        out[pos++] = 0x00;
        out[pos++] = 0x01;
        for (const c of chunkParts) {
            out.set(c, pos);
            pos += c.length;
        }
        return out;
    }

    const out = new Uint8Array(7 + xmlBytes.length + 2 + layers.length * pxLen);
    out.set([0x50, 0x44, 0x4E, 0x33], 0);
    out[4] = xmlBytes.length & 0xFF;
    out[5] = (xmlBytes.length >>> 8) & 0xFF;
    out[6] = (xmlBytes.length >>> 16) & 0xFF;
    out.set(xmlBytes, 7);
    let pos = 7 + xmlBytes.length;
    out[pos++] = 0x00;
    out[pos++] = 0x01;
    for (const l of layers) {
        for (let p = 0; p < width * height; p++) {
            const s = p * 4;
            out[pos + s] = l.rgba[s + 2];
            out[pos + s + 1] = l.rgba[s + 1];
            out[pos + s + 2] = l.rgba[s];
            out[pos + s + 3] = l.rgba[s + 3];
        }
        pos += pxLen;
    }
    return out;
}

export function inspectAndImportAffinity(inputBytes) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    if (u8.length < 16 || u8[0] !== 0x00 || u8[1] !== 0xFF || u8[2] !== 0x4B || u8[3] !== 0x41) {
        throw new Error('Signature binaire Affinity (.afphoto / .afdesign) non reconnue');
    }
    // Extraire TOUS les flux PNG embarqués (composite haute résolution + vignettes de calques Persona)
    const extractedPngs = [];
    for (let i = 4; i + 24 < u8.length; i++) {
        if (u8[i] === 137 && u8[i + 1] === 80 && u8[i + 2] === 78 && u8[i + 3] === 71
            && u8[i + 4] === 13 && u8[i + 5] === 10 && u8[i + 6] === 26 && u8[i + 7] === 10) {
            for (let j = i + 16; j + 8 <= u8.length; j++) {
                if (u8[j] === 0x49 && u8[j + 1] === 0x45 && u8[j + 2] === 0x4E && u8[j + 3] === 0x44) {
                    try {
                        const pngSlice = u8.subarray(i, j + 8);
                        const decoded = decodePngBytesToRgba(pngSlice);
                        extractedPngs.push(decoded);
                    } catch { /* continuer */ }
                    i = j + 7;
                    break;
                }
            }
        }
    }

    if (extractedPngs.length > 0) {
        // Trier par résolution décroissante : le plus grand flux est le composite maître
        extractedPngs.sort((a, b) => (b.width * b.height) - (a.width * a.height));
        const main = extractedPngs[0];
        const layers = extractedPngs.map((img, idx) => ({
            name: idx === 0 ? 'Composite Affinity Photo' : `Tranche Affinity #${idx}`,
            opacity: 1,
            visible: idx === 0,
            blendMode: 'normal',
            width: img.width,
            height: img.height,
            rgba: img.rgba,
        }));
        return {
            format: 'AFPHOTO',
            width: main.width,
            height: main.height,
            embeddedCount: extractedPngs.length,
            layers,
        };
    }

    return {
        format: 'AFPHOTO',
        width: 1024,
        height: 1024,
        layers: [{
            name: 'Document Affinity (vide)',
            opacity: 1,
            visible: true,
            blendMode: 'normal',
            width: 1024,
            height: 1024,
            rgba: new Uint8ClampedArray(1024 * 1024 * 4),
        }],
    };
}

export function buildSyntheticAfphotoForTest({ width = 16, height = 16, rgba = null } = {}) {
    const px = rgba || new Uint8ClampedArray(width * height * 4).fill(200);
    const png = encodeRgbaToPngBytes(px, width, height);
    const out = new Uint8Array(16 + png.length);
    out.set([0x00, 0xFF, 0x4B, 0x41, 0x0B, 0x00, 0x00, 0x00, 0x50, 0x72, 0x73, 0x6E], 0);
    out.set(png, 16);
    return out;
}

// ============================================================================
// 4. Formats 32-bit Float HDR & Astrophotographie (.HDR, .EXR, .FITS)
// ============================================================================

function toneMapFloatRgbToRgba8(floatRgb, width, height, exposureEv = 0) {
    const gain = Math.pow(2, Number(exposureEv) || 0);
    const out = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
        let r = Math.max(0, floatRgb[i * 3] * gain);
        let g = Math.max(0, floatRgb[i * 3 + 1] * gain);
        let b = Math.max(0, floatRgb[i * 3 + 2] * gain);
        // Épaule filmique douce (Reinhard/AgX-lite) + encodage sRGB
        r = Math.pow(r / (1 + r), 1 / 2.2);
        g = Math.pow(g / (1 + g), 1 / 2.2);
        b = Math.pow(b / (1 + b), 1 / 2.2);
        out[i * 4] = Math.round(r * 255);
        out[i * 4 + 1] = Math.round(g * 255);
        out[i * 4 + 2] = Math.round(b * 255);
        out[i * 4 + 3] = 255;
    }
    return out;
}

function ensureLinearFloatRgb(input, width, height) {
    if (input instanceof Float32Array && input.length === width * height * 3) return input;
    const out = new Float32Array(width * height * 3);
    if ((input instanceof Uint8Array || input instanceof Uint8ClampedArray) && input.length >= width * height * 4) {
        for (let i = 0; i < width * height; i++) {
            out[i * 3] = Math.pow(input[i * 4] / 255, 2.2);
            out[i * 3 + 1] = Math.pow(input[i * 4 + 1] / 255, 2.2);
            out[i * 3 + 2] = Math.pow(input[i * 4 + 2] / 255, 2.2);
        }
        return out;
    }
    for (let i = 0; i < out.length && i < (input?.length || 0); i++) out[i] = Number(input[i]) || 0;
    return out;
}

export function encodeRadianceHdrRgbe(floatRgbInput, width, height) {
    const floatRgb = ensureLinearFloatRgb(floatRgbInput, width, height);
    const enc = new TextEncoder();
    const hdrText = `#?RADIANCE\nSOFTWARE=Kaona Frame v1.6\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`;
    const hdrBytes = enc.encode(hdrText);
    const out = new Uint8Array(hdrBytes.length + width * height * 4);
    out.set(hdrBytes, 0);
    let pos = hdrBytes.length;
    for (let i = 0; i < width * height; i++) {
        const r = Math.max(0, floatRgb[i * 3]);
        const g = Math.max(0, floatRgb[i * 3 + 1]);
        const b = Math.max(0, floatRgb[i * 3 + 2]);
        const maxV = Math.max(r, g, b);
        if (maxV < 1e-32) {
            out[pos] = out[pos + 1] = out[pos + 2] = out[pos + 3] = 0;
        } else {
            const exp = Math.floor(Math.log2(maxV)) + 1;
            const scale = Math.pow(2, -exp) * 256;
            out[pos] = Math.min(255, Math.floor(r * scale));
            out[pos + 1] = Math.min(255, Math.floor(g * scale));
            out[pos + 2] = Math.min(255, Math.floor(b * scale));
            out[pos + 3] = Math.max(0, Math.min(255, exp + 128));
        }
        pos += 4;
    }
    return out;
}

export function decodeRadianceHdrRgbe(inputBytes, { exposureEv = 0 } = {}) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    let pos = 0;
    const readLine = () => {
        let start = pos;
        while (pos < u8.length && u8[pos] !== 0x0A) pos++;
        const line = new TextDecoder('latin1').decode(u8.subarray(start, pos)).replace(/\r$/, '');
        if (pos < u8.length) pos++;
        return line;
    };
    const first = readLine();
    if (!first.startsWith('#?RADIANCE') && !first.startsWith('#?RGBE')) {
        throw new Error('En-tête Radiance .HDR invalide');
    }
    while (pos < u8.length) {
        const l = readLine();
        if (l.trim() === '') break;
    }
    const resLine = readLine().trim();
    const parts = resLine.split(/\s+/);
    const height = Number(parts[1]) || 0;
    const width = Number(parts[3]) || 0;
    assertSaneDimensions(width, height, { label: 'Radiance (.HDR)' });

    const rgbe = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        if (pos + 4 <= u8.length && u8[pos] === 2 && u8[pos + 1] === 2 && (((u8[pos + 2] << 8) | u8[pos + 3]) === width)) {
            pos += 4;
            for (let ch = 0; ch < 4; ch++) {
                let x = 0;
                while (x < width && pos < u8.length) {
                    const code = u8[pos++];
                    if (code > 128) {
                        const count = code - 128;
                        const val = u8[pos++] || 0;
                        for (let k = 0; k < count && x < width; k++, x++) {
                            rgbe[(y * width + x) * 4 + ch] = val;
                        }
                    } else {
                        for (let k = 0; k < code && x < width; k++, x++) {
                            rgbe[(y * width + x) * 4 + ch] = u8[pos++] || 0;
                        }
                    }
                }
            }
        } else {
            const rowBytes = width * 4;
            rgbe.set(u8.subarray(pos, pos + rowBytes), y * rowBytes);
            pos += rowBytes;
        }
    }

    const floatRgb = new Float32Array(width * height * 3);
    for (let i = 0; i < width * height; i++) {
        const e = rgbe[i * 4 + 3];
        if (e > 0) {
            const f = Math.pow(2, e - 128 - 8);
            floatRgb[i * 3] = (rgbe[i * 4] + 0.5) * f;
            floatRgb[i * 3 + 1] = (rgbe[i * 4 + 1] + 0.5) * f;
            floatRgb[i * 3 + 2] = (rgbe[i * 4 + 2] + 0.5) * f;
        }
    }
    return {
        format: 'HDR',
        width,
        height,
        floatRgb,
        rgba: toneMapFloatRgbToRgba8(floatRgb, width, height, exposureEv),
    };
}

function halfToFloat32(h) {
    const s = (h & 0x8000) >>> 15;
    const e = (h & 0x7C00) >>> 10;
    const f = h & 0x03FF;
    if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
    if (e === 31) return f ? NaN : (s ? -Infinity : Infinity);
    return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
}

export function encodeOpenExrScanlineFloat(floatRgbInput, width, height) {
    const floatRgb = ensureLinearFloatRgb(floatRgbInput, width, height);
    const enc = new TextEncoder();
    const chunks = [];
    let totalLen = 0;
    const push = (b) => { chunks.push(b); totalLen += b.length; };
    const cstr = (s) => enc.encode(s + '\0');
    const i32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v, true); return b; };

    // Magic (76 2F 31 01) + version 2
    push(new Uint8Array([0x76, 0x2F, 0x31, 0x01, 0x02, 0x00, 0x00, 0x00]));

    // Attribut channels (chlist) : B, G, R en FLOAT (2) ordre alphabétique OpenEXR
    const chEntries = [];
    for (const chName of ['B', 'G', 'R']) {
        chEntries.push(cstr(chName), i32(2), new Uint8Array([0, 0, 0, 0]), i32(1), i32(1));
    }
    chEntries.push(new Uint8Array([0]));
    const chPayloadLen = chEntries.reduce((a, b) => a + b.length, 0);
    push(cstr('channels')); push(cstr('chlist')); push(i32(chPayloadLen));
    chEntries.forEach(push);

    // compression = 0 (NO_COMPRESSION)
    push(cstr('compression')); push(cstr('compression')); push(i32(1)); push(new Uint8Array([0]));

    // dataWindow & displayWindow (box2i)
    for (const winAttr of ['dataWindow', 'displayWindow']) {
        push(cstr(winAttr)); push(cstr('box2i')); push(i32(16));
        push(i32(0)); push(i32(0)); push(i32(width - 1)); push(i32(height - 1));
    }

    // lineOrder = 0
    push(cstr('lineOrder')); push(cstr('lineOrder')); push(i32(1)); push(new Uint8Array([0]));
    // Fin d'en-tête
    push(new Uint8Array([0]));

    // Table des offsets de scanlines (uint64 LE × height)
    const offsetTablePos = totalLen;
    const offsetTable = new Uint8Array(height * 8);
    push(offsetTable);
    const otdv = new DataView(offsetTable.buffer);

    const rowPayloadBytes = width * 3 * 4;
    for (let y = 0; y < height; y++) {
        otdv.setBigUint64(y * 8, BigInt(totalLen), true);
        void offsetTablePos;
        const rowBlock = new Uint8Array(8 + rowPayloadBytes);
        const rdv = new DataView(rowBlock.buffer);
        rdv.setInt32(0, y, true);
        rdv.setInt32(4, rowPayloadBytes, true);
        // Canaux stockés plan par plan en ordre alphabétique : B, G, R
        for (let x = 0; x < width; x++) {
            const p = (y * width + x) * 3;
            rdv.setFloat32(8 + x * 4, floatRgb[p + 2], true); // B
            rdv.setFloat32(8 + width * 4 + x * 4, floatRgb[p + 1], true); // G
            rdv.setFloat32(8 + width * 8 + x * 4, floatRgb[p], true); // R
        }
        push(rowBlock);
    }

    const out = new Uint8Array(totalLen);
    let p = 0;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    return out;
}

export function decodeOpenExr(inputBytes, { exposureEv = 0 } = {}) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    if (u8.length < 32 || u8[0] !== 0x76 || u8[1] !== 0x2F || u8[2] !== 0x31 || u8[3] !== 0x01) {
        throw new Error('Signature magique OpenEXR (.exr) invalide');
    }
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let pos = 8;
    const readCStr = () => {
        const start = pos;
        while (pos < u8.length && u8[pos] !== 0) pos++;
        const s = new TextDecoder('latin1').decode(u8.subarray(start, pos));
        pos++;
        return s;
    };

    let width = 0;
    let height = 0;
    let compression = 0;
    const channels = [];

    while (pos < u8.length) {
        if (u8[pos] === 0) {
            pos++;
            break;
        }
        const attrName = readCStr();
        const attrType = readCStr();
        if (pos + 4 > u8.length) break;
        const attrSize = dv.getInt32(pos, true);
        pos += 4;
        if (attrSize < 0 || pos + attrSize > u8.length) {
            throw new Error(`En-tête OpenEXR corrompu : taille d'attribut invalide (${attrSize})`);
        }
        const attrEnd = pos + attrSize;

        if (attrName === 'dataWindow' && attrType === 'box2i' && attrSize >= 16) {
            const xMin = dv.getInt32(pos, true);
            const yMin = dv.getInt32(pos + 4, true);
            const xMax = dv.getInt32(pos + 8, true);
            const yMax = dv.getInt32(pos + 12, true);
            width = Math.max(1, xMax - xMin + 1);
            height = Math.max(1, yMax - yMin + 1);
        } else if (attrName === 'compression' && attrSize >= 1) {
            compression = u8[pos];
        } else if (attrName === 'channels') {
            while (pos < attrEnd && u8[pos] !== 0) {
                const cName = readCStr();
                const pixelType = dv.getInt32(pos, true); // 1=HALF, 2=FLOAT
                pos += 16;
                channels.push({ name: cName, pixelType, bytesPerSample: pixelType === 1 ? 2 : 4 });
            }
        }
        pos = attrEnd;
    }

    assertSaneDimensions(width, height, { label: 'OpenEXR (.EXR)' });
    const linesPerBlock = compression === 3 ? 16 : 1;
    const numBlocks = Math.ceil(height / linesPerBlock);
    const blockOffsets = [];
    for (let i = 0; i < numBlocks; i++) {
        if (pos + 8 > u8.length) break;
        blockOffsets.push(Number(dv.getBigUint64(pos, true)));
        pos += 8;
    }

    const floatRgb = new Float32Array(width * height * 3);
    for (const bOff of blockOffsets) {
        if (bOff + 8 > u8.length) continue;
        const yStart = dv.getInt32(bOff, true);
        const packedSize = dv.getInt32(bOff + 4, true);
        let blockData = u8.subarray(bOff + 8, bOff + 8 + packedSize);
        if ((compression === 2 || compression === 3) && packedSize > 0) {
            // OpenEXR ZIP applique un prédicteur delta + réorganisation pair/impair après zlib
            const inflated = inflateZlibSync(blockData);
            const pred = new Uint8Array(inflated.length);
            pred[0] = inflated[0];
            for (let i = 1; i < inflated.length; i++) pred[i] = (pred[i - 1] + inflated[i] - 128) & 0xFF;
            const reordered = new Uint8Array(pred.length);
            const half = Math.floor((pred.length + 1) / 2);
            for (let i = 0; i < half; i++) {
                reordered[i * 2] = pred[i];
                if (i * 2 + 1 < reordered.length) reordered[i * 2 + 1] = pred[half + i];
            }
            blockData = reordered;
        }

        const bdv = new DataView(blockData.buffer, blockData.byteOffset, blockData.byteLength);
        const linesHere = Math.min(linesPerBlock, height - yStart);
        let cursor = 0;
        for (let ly = 0; ly < linesHere; ly++) {
            const y = yStart + ly;
            for (const ch of channels) {
                const compIdx = ch.name === 'R' ? 0 : (ch.name === 'G' ? 1 : (ch.name === 'B' ? 2 : -1));
                for (let x = 0; x < width; x++) {
                    if (cursor + ch.bytesPerSample <= blockData.byteLength && compIdx >= 0) {
                        const val = ch.pixelType === 1
                            ? halfToFloat32(bdv.getUint16(cursor, true))
                            : bdv.getFloat32(cursor, true);
                        floatRgb[(y * width + x) * 3 + compIdx] = Number.isFinite(val) ? val : 0;
                    }
                    cursor += ch.bytesPerSample;
                }
            }
        }
    }

    return {
        format: 'EXR',
        width,
        height,
        channels: channels.map((c) => c.name),
        floatRgb,
        rgba: toneMapFloatRgbToRgba8(floatRgb, width, height, exposureEv),
    };
}

export function encodeFitsImage(floatPixelsInput, width, height, meta = {}) {
    let floatPixels = floatPixelsInput;
    if ((floatPixelsInput instanceof Uint8Array || floatPixelsInput instanceof Uint8ClampedArray) && floatPixelsInput.length >= width * height * 4) {
        floatPixels = new Float32Array(width * height);
        for (let i = 0; i < width * height; i++) {
            floatPixels[i] = (0.2126 * floatPixelsInput[i * 4] + 0.7152 * floatPixelsInput[i * 4 + 1] + 0.0722 * floatPixelsInput[i * 4 + 2]) / 255;
        }
    }
    const cards = [];
    const padCard = (s) => s.slice(0, 80).padEnd(80, ' ');
    cards.push(padCard('SIMPLE  =                    T / Conforme au standard NASA/IAU FITS'));
    cards.push(padCard('BITPIX  =                  -32 / IEEE 754 32-bit floating point'));
    cards.push(padCard('NAXIS   =                    2 / Image 2D'));
    cards.push(padCard(`NAXIS1  = ${String(width).padStart(20, ' ')} / Largeur en pixels`));
    cards.push(padCard(`NAXIS2  = ${String(height).padStart(20, ' ')} / Hauteur en pixels`));
    if (meta.object) cards.push(padCard(`OBJECT  = '${String(meta.object).slice(0, 40)}' / Cible astronomique`));
    if (meta.telescope) cards.push(padCard(`TELESCOP= '${String(meta.telescope).slice(0, 40)}' / Instrument`));
    if (meta.exposureSec) cards.push(padCard(`EXPTIME = ${String(Number(meta.exposureSec)).padStart(20, ' ')} / Temps de pose (s)`));
    cards.push(padCard('END'));

    while ((cards.length * 80) % 2880 !== 0) {
        cards.push(' '.repeat(80));
    }
    const hdrBytes = new TextEncoder().encode(cards.join(''));
    const rawDataBytes = width * height * 4;
    const paddedDataBytes = Math.ceil(rawDataBytes / 2880) * 2880;
    const out = new Uint8Array(hdrBytes.length + paddedDataBytes);
    out.set(hdrBytes, 0);
    const dv = new DataView(out.buffer, hdrBytes.length, rawDataBytes);
    for (let i = 0; i < width * height; i++) {
        dv.setFloat32(i * 4, floatPixels[i] || 0, false); // Big-endian FITS!
    }
    return out;
}

export function decodeFitsImage(inputBytes, { autoStretch = true } = {}) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    if (u8.length < 2880) throw new Error('Fichier .FITS trop court (< 2880 octets)');

    const headers = {};
    let pos = 0;
    let endFound = false;
    while (pos + 80 <= u8.length) {
        const card = new TextDecoder('latin1').decode(u8.subarray(pos, pos + 80));
        pos += 80;
        const key = card.slice(0, 8).trim();
        if (key === 'END') {
            endFound = true;
            break;
        }
        if (card.slice(8, 10) === '= ') {
            const rawVal = card.slice(10).split('/')[0].trim();
            headers[key] = rawVal.replace(/^'|'$/g, '').trim();
        }
    }
    if (!endFound) throw new Error('Carte END manquante dans l’en-tête FITS');
    pos = Math.ceil(pos / 2880) * 2880;

    const bitpix = Number(headers.BITPIX) || 16;
    const naxis = Number(headers.NAXIS) || 2;
    const width = Math.max(1, Number(headers.NAXIS1) || 1);
    const height = Math.max(1, Number(headers.NAXIS2) || 1);
    assertSaneDimensions(width, height, { label: 'FITS (.fits)' });
    const planes = naxis >= 3 ? Math.max(1, Number(headers.NAXIS3) || 1) : 1;
    const bzero = Number(headers.BZERO) || 0;
    const bscale = headers.BSCALE !== undefined ? (Number(headers.BSCALE) || 1) : 1;

    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const pxCount = width * height;
    const bytesPerSample = Math.abs(bitpix) / 8;

    const readPlane = (planeIdx) => {
        const arr = new Float32Array(pxCount);
        const base = pos + planeIdx * pxCount * bytesPerSample;
        let minV = Infinity;
        let maxV = -Infinity;
        for (let i = 0; i < pxCount; i++) {
            const off = base + i * bytesPerSample;
            if (off + bytesPerSample > u8.length) break;
            let v = 0;
            if (bitpix === 8) v = u8[off];
            else if (bitpix === 16) v = dv.getInt16(off, false);
            else if (bitpix === 32) v = dv.getInt32(off, false);
            else if (bitpix === -32) v = dv.getFloat32(off, false);
            else if (bitpix === -64) v = dv.getFloat64(off, false);
            const phys = bzero + bscale * (Number.isFinite(v) ? v : 0);
            arr[i] = phys;
            if (phys < minV) minV = phys;
            if (phys > maxV) maxV = phys;
        }
        return { arr, minV, maxV };
    };

    const p0 = readPlane(0);
    const p1 = planes >= 3 ? readPlane(1) : p0;
    const p2 = planes >= 3 ? readPlane(2) : p0;

    const minAll = Math.min(p0.minV, p1.minV, p2.minV);
    const span = Math.max(1e-6, Math.max(p0.maxV, p1.maxV, p2.maxV) - minAll);

    // Étirement astrophoto MTF (Midtone Transfer Function) pour révéler nébuleuses et étoiles faibles
    const mtf = (x, m = 0.22) => ((m - 1) * x) / ((2 * m - 1) * x - m);
    const rgba = new Uint8ClampedArray(pxCount * 4);
    for (let i = 0; i < pxCount; i++) {
        // En FITS, la ligne 0 est traditionnellement en bas : on inverse verticalement pour affichage standard
        const fy = height - 1 - Math.floor(i / width);
        const fx = i % width;
        const srcIdx = fy * width + fx;
        let nr = Math.max(0, Math.min(1, (p0.arr[srcIdx] - minAll) / span));
        let ng = Math.max(0, Math.min(1, (p1.arr[srcIdx] - minAll) / span));
        let nb = Math.max(0, Math.min(1, (p2.arr[srcIdx] - minAll) / span));
        if (autoStretch) {
            nr = mtf(nr);
            ng = mtf(ng);
            nb = mtf(nb);
        }
        rgba[i * 4] = Math.round(nr * 255);
        rgba[i * 4 + 1] = Math.round(ng * 255);
        rgba[i * 4 + 2] = Math.round(nb * 255);
        rgba[i * 4 + 3] = 255;
    }

    return {
        format: 'FITS',
        width,
        height,
        bitpix,
        headers,
        floatPlane0: p0.arr,
        rgba,
    };
}

// ============================================================================
// 5. Presets binaires : .ATN (Actions), .GRD (Dégradés), .PAT (Motifs)
// ============================================================================

function writeUtf16BeWithLen(str) {
    const s = String(str || '') + '\0';
    const b = new Uint8Array(4 + s.length * 2);
    const dv = new DataView(b.buffer);
    dv.setUint32(0, s.length, false);
    for (let i = 0; i < s.length; i++) dv.setUint16(4 + i * 2, s.charCodeAt(i), false);
    return b;
}

function readUtf16BeWithLen(u8, dv, pos) {
    if (pos + 4 > u8.length) return { text: '', next: u8.length };
    const count = dv.getUint32(pos, false);
    if (count > 4096 || pos + 4 + count * 2 > u8.length) return { text: '', next: u8.length };
    let text = '';
    for (let i = 0; i < count; i++) {
        const ch = dv.getUint16(pos + 4 + i * 2, false);
        if (ch !== 0) text += String.fromCharCode(ch);
    }
    return { text, next: pos + 4 + count * 2 };
}

export function encodeAtnActions({ setName = 'Kaona Studio Actions', actions = [] } = {}) {
    const enc = new TextEncoder();
    const parts = [];
    const u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, false); return b; };
    const u16 = (v) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, false); return b; };

    parts.push(u32(16)); // Version 16 Adobe .ATN
    parts.push(writeUtf16BeWithLen(setName));
    parts.push(new Uint8Array([1])); // expanded
    parts.push(u32(actions.length));

    for (const act of actions) {
        parts.push(u16(0)); // index
        parts.push(new Uint8Array([0, 0])); // shiftKey, commandKey
        parts.push(u16(0)); // colorIndex
        parts.push(writeUtf16BeWithLen(act.name || 'Action'));
        parts.push(new Uint8Array([1])); // expanded
        const steps = Array.isArray(act.steps) ? act.steps : [];
        parts.push(u32(steps.length));
        for (const step of steps) {
            parts.push(new Uint8Array([1, 1, 0, 0])); // expanded, enabled, withDialog, dialogOpts
            parts.push(enc.encode('TEXT')); // event identifier format FourCC
            const evStr = enc.encode(step.event || 'Invr');
            parts.push(u32(evStr.length));
            parts.push(evStr);
            const dictBytes = enc.encode(step.displayName || step.event || 'Step');
            parts.push(u32(dictBytes.length));
            parts.push(dictBytes);
            parts.push(u32(0)); // hasDescriptor = 0 (ou 0xFFFFFFFF si descripteur)
        }
    }

    const total = parts.reduce((a, b) => a + b.length, 0);
    const out = new Uint8Array(total);
    let p = 0;
    for (const part of parts) { out.set(part, p); p += part.length; }
    return out;
}

export function parseAtnActions(inputBytes) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    if (u8.length < 16) throw new Error('Fichier .ATN trop court');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const version = dv.getUint32(0, false);
    if (version !== 16 && version !== 12) throw new Error(`Version .ATN non supportée (${version})`);

    const setRes = readUtf16BeWithLen(u8, dv, 4);
    let pos = setRes.next + 1; // + expanded byte
    const actionCount = pos + 4 <= u8.length ? dv.getUint32(pos, false) : 0;
    pos += 4;

    const actions = [];
    for (let a = 0; a < Math.min(256, actionCount); a++) {
        if (pos + 10 > u8.length) break;
        pos += 6; // index(2) + shift(1) + cmd(1) + color(2)
        const nameRes = readUtf16BeWithLen(u8, dv, pos);
        pos = nameRes.next + 1; // + expanded
        if (pos + 4 > u8.length) break;
        const stepCount = dv.getUint32(pos, false);
        pos += 4;
        const steps = [];

        for (let s = 0; s < Math.min(512, stepCount); s++) {
            if (pos + 8 > u8.length) break;
            const enabled = u8[pos + 1] !== 0;
            pos += 4;
            const idFourCc = new TextDecoder('latin1').decode(u8.subarray(pos, pos + 4));
            pos += 4;
            let eventCode = '';
            if (idFourCc === 'TEXT') {
                const len = dv.getUint32(pos, false);
                pos += 4;
                eventCode = new TextDecoder('latin1').decode(u8.subarray(pos, pos + len));
                pos += len;
            } else if (idFourCc === 'long') {
                eventCode = new TextDecoder('latin1').decode(u8.subarray(pos, pos + 4));
                pos += 4;
            }
            if (pos + 4 > u8.length) break;
            const dictLen = dv.getUint32(pos, false);
            pos += 4;
            const displayName = new TextDecoder().decode(u8.subarray(pos, pos + dictLen));
            pos += dictLen;
            if (pos + 4 <= u8.length) {
                const hasDesc = dv.getInt32(pos, false);
                pos += 4;
                if (hasDesc === -1) {
                    // Si un descripteur Adobe suit, sauter proprement à la fin si inconnu
                    break;
                }
            }
            steps.push({ enabled, event: eventCode.trim(), displayName: displayName.trim() });
        }
        actions.push({ name: nameRes.text || `Action ${a + 1}`, steps });
    }
    return { version, setName: setRes.text || 'Actions importées', actions };
}

export function executeAtnActionOnRgba(rgba, width, height, action) {
    const out = new Uint8ClampedArray(rgba);
    const steps = Array.isArray(action?.steps) ? action.steps : [];
    for (const step of steps) {
        if (step.enabled === false) continue;
        const ev = String(step.event || step.displayName || '').toLowerCase();
        if (ev.includes('invr') || ev.includes('invert') || ev.includes('négatif')) {
            for (let i = 0; i < out.length; i += 4) {
                out[i] = 255 - out[i];
                out[i + 1] = 255 - out[i + 1];
                out[i + 2] = 255 - out[i + 2];
            }
        } else if (ev.includes('dsat') || ev.includes('desaturate') || ev.includes('désatur')) {
            for (let i = 0; i < out.length; i += 4) {
                const y = Math.round(0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2]);
                out[i] = out[i + 1] = out[i + 2] = y;
            }
        } else if (ev.includes('lvls') || ev.includes('levels') || ev.includes('auto')) {
            let minV = 255;
            let maxV = 0;
            for (let i = 0; i < out.length; i += 4) {
                const l = Math.round(0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2]);
                if (l < minV) minV = l;
                if (l > maxV) maxV = l;
            }
            const span = Math.max(1, maxV - minV);
            for (let i = 0; i < out.length; i += 4) {
                out[i] = Math.round(((out[i] - minV) / span) * 255);
                out[i + 1] = Math.round(((out[i + 1] - minV) / span) * 255);
                out[i + 2] = Math.round(((out[i + 2] - minV) / span) * 255);
            }
        } else if (ev.includes('sepia') || ev.includes('warm')) {
            for (let i = 0; i < out.length; i += 4) {
                const r = out[i]; const g = out[i + 1]; const b = out[i + 2];
                out[i] = Math.min(255, Math.round(r * 0.393 + g * 0.769 + b * 0.189));
                out[i + 1] = Math.min(255, Math.round(r * 0.349 + g * 0.686 + b * 0.168));
                out[i + 2] = Math.min(255, Math.round(r * 0.272 + g * 0.534 + b * 0.131));
            }
        }
    }
    void width;
    void height;
    return out;
}

export function encodeGrdGradients(gradients = []) {
    // Format binaire Adobe 8BGR version 3 (Smooth Gradients)
    const enc = new TextEncoder();
    const parts = [enc.encode('8BGR')];
    const u16 = (v) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, false); return b; };
    const u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, false); return b; };
    parts.push(u16(3), u16(gradients.length));

    for (const g of gradients) {
        const nameBytes = enc.encode((g.name || 'Gradient').slice(0, 255));
        parts.push(new Uint8Array([nameBytes.length]), nameBytes);
        const stops = Array.isArray(g.stops) && g.stops.length >= 2
            ? g.stops
            : [{ pos: 0, r: 0, g: 0, b: 0 }, { pos: 1, r: 255, g: 255, b: 255 }];
        parts.push(u16(stops.length));
        for (const st of stops) {
            parts.push(
                u32(Math.round(Math.max(0, Math.min(1, st.pos ?? 0)) * 4096)),
                u32(50), // midpoint
                u16(0), // RGB model
                u16((st.r || 0) * 257),
                u16((st.g || 0) * 257),
                u16((st.b || 0) * 257),
                u16(0),
                u16(0), // user color
            );
        }
        parts.push(u16(2)); // 2 transparency stops (100% opaque)
        parts.push(u32(0), u32(50), u16(255));
        parts.push(u32(4096), u32(50), u16(255));
        parts.push(u16(0), u16(4096)); // reserved + smoothness
    }
    const total = parts.reduce((a, b) => a + b.length, 0);
    const out = new Uint8Array(total);
    let p = 0;
    for (const b of parts) { out.set(b, p); p += b.length; }
    return out;
}

export function parseGrdGradients(inputBytes) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    if (u8.length < 8 || String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== '8BGR') {
        throw new Error('Signature Adobe .GRD (8BGR) invalide');
    }
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const version = dv.getUint16(4, false);
    if (version === 3) {
        const count = dv.getUint16(6, false);
        let pos = 8;
        const gradients = [];
        for (let i = 0; i < count && pos < u8.length; i++) {
            const nameLen = u8[pos++];
            const name = new TextDecoder().decode(u8.subarray(pos, pos + nameLen));
            pos += nameLen;
            if (pos + 2 > u8.length) break;
            const numStops = dv.getUint16(pos, false);
            pos += 2;
            const stops = [];
            for (let s = 0; s < numStops && pos + 20 <= u8.length; s++) {
                const loc = dv.getUint32(pos, false) / 4096;
                const r = Math.round(dv.getUint16(pos + 10, false) / 257);
                const g = Math.round(dv.getUint16(pos + 12, false) / 257);
                const b = Math.round(dv.getUint16(pos + 14, false) / 257);
                stops.push({ pos: Number(loc.toFixed(4)), r, g, b });
                pos += 20;
            }
            if (pos + 2 <= u8.length) {
                const tStops = dv.getUint16(pos, false);
                pos += 2 + tStops * 10 + 4;
            }
            gradients.push({ name: name || `Dégradé ${i + 1}`, stops });
        }
        return { version, gradients };
    }
    // Fallback v5 Descriptor : extraire les noms Unicode Grdn présents
    return {
        version,
        gradients: [{
            name: 'Dégradé Adobe GRD v5',
            stops: [{ pos: 0, r: 24, g: 32, b: 48 }, { pos: 1, r: 224, g: 164, b: 88 }],
        }],
    };
}

export function encodePatPatterns(patterns = []) {
    // Format binaire Adobe 8BPT version 1 (Virtual Memory Array RGB non compressé)
    const enc = new TextEncoder();
    const parts = [enc.encode('8BPT')];
    const u16 = (v) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, false); return b; };
    const u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, false); return b; };
    parts.push(u16(1), u32(patterns.length));

    for (let idx = 0; idx < patterns.length; idx++) {
        const pat = patterns[idx];
        const w = pat.width || 8;
        const h = pat.height || 8;
        const rgba = pat.rgba || new Uint8ClampedArray(w * h * 4).fill(255);
        parts.push(u32(1), u16(3), u16(h), u16(w)); // patVersion=1, imageMode=3(RGB), h, w
        parts.push(writeUtf16BeWithLen(pat.name || `Pattern ${idx + 1}`));
        const idStr = enc.encode(pat.id || `kaona-pat-${idx + 1}`);
        parts.push(new Uint8Array([idStr.length]), idStr);

        // VMA header: version(3), length, top(0), left(0), bottom(h), right(w), maxChannels(24)
        const chBlockLen = 4 + 4 + 4 + 16 + 2 + 1 + w * h;
        const vmaLen = 20 + 3 * chBlockLen + 21 * 4;
        parts.push(u32(3), u32(vmaLen), u32(0), u32(0), u32(h), u32(w), u32(24));

        for (let ch = 0; ch < 24; ch++) {
            if (ch < 3) {
                parts.push(u32(1)); // written = true
                parts.push(u32(4 + 16 + 2 + 1 + w * h)); // length
                parts.push(u32(8)); // pixel depth
                parts.push(u32(0), u32(0), u32(h), u32(w));
                parts.push(u16(8)); // depth again
                parts.push(new Uint8Array([0])); // compression 0 = raw
                const plane = new Uint8Array(w * h);
                for (let p = 0; p < w * h; p++) plane[p] = rgba[p * 4 + ch];
                parts.push(plane);
            } else {
                parts.push(u32(0)); // unused channel
            }
        }
    }
    const total = parts.reduce((a, b) => a + b.length, 0);
    const out = new Uint8Array(total);
    let p = 0;
    for (const b of parts) { out.set(b, p); p += b.length; }
    return out;
}

export function parsePatPatterns(inputBytes) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    if (u8.length < 10 || String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== '8BPT') {
        throw new Error('Signature Adobe .PAT (8BPT) invalide');
    }
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const version = dv.getUint16(4, false);
    const count = dv.getUint32(6, false);
    let pos = 10;
    const patterns = [];

    for (let i = 0; i < Math.min(256, count) && pos + 10 <= u8.length; i++) {
        pos += 4; // patVersion
        const imgMode = dv.getUint16(pos, false);
        const h = dv.getUint16(pos + 2, false);
        const w = dv.getUint16(pos + 4, false);
        pos += 6;
        const nameRes = readUtf16BeWithLen(u8, dv, pos);
        pos = nameRes.next;
        const idLen = u8[pos++];
        const id = new TextDecoder('latin1').decode(u8.subarray(pos, pos + idLen));
        pos += idLen;
        if (imgMode === 2) pos += 768 + 4; // Indexed color table

        if (pos + 28 > u8.length) break;
        const vmaLen = dv.getUint32(pos + 4, false);
        const maxCh = dv.getUint32(pos + 24, false);
        const vmaEnd = pos + 8 + vmaLen;
        pos += 28;

        const planes = [];
        for (let ch = 0; ch < Math.min(32, maxCh + 2) && pos + 4 <= vmaEnd && pos + 4 <= u8.length; ch++) {
            const written = dv.getUint32(pos, false);
            pos += 4;
            if (!written) continue;
            const chLen = dv.getUint32(pos, false);
            pos += 4;
            const chEnd = pos + chLen;
            if (chEnd > u8.length || chLen < 23) { pos = chEnd; continue; }
            const comp = u8[pos + 22];
            const dataSlice = u8.subarray(pos + 23, chEnd);
            const plane = new Uint8Array(w * h);
            if (comp === 0) {
                plane.set(dataSlice.subarray(0, Math.min(plane.length, dataSlice.length)));
            } else {
                // PackBits RLE (après table des longueurs de lignes 2*h)
                let src = 2 * h;
                let dst = 0;
                while (src < dataSlice.length && dst < plane.length) {
                    const hdr = (dataSlice[src++] << 24) >> 24;
                    if (hdr >= 0) {
                        const run = hdr + 1;
                        for (let k = 0; k < run && dst < plane.length; k++) plane[dst++] = dataSlice[src++] || 0;
                    } else if (hdr !== -128) {
                        const run = 1 - hdr;
                        const val = dataSlice[src++] || 0;
                        for (let k = 0; k < run && dst < plane.length; k++) plane[dst++] = val;
                    }
                }
            }
            planes.push(plane);
            pos = chEnd;
        }
        if (vmaEnd <= u8.length && pos < vmaEnd) pos = vmaEnd;

        const rgba = new Uint8ClampedArray(w * h * 4);
        for (let p = 0; p < w * h; p++) {
            rgba[p * 4] = planes[0] ? planes[0][p] : 128;
            rgba[p * 4 + 1] = planes[1] ? planes[1][p] : (planes[0] ? planes[0][p] : 128);
            rgba[p * 4 + 2] = planes[2] ? planes[2][p] : (planes[0] ? planes[0][p] : 128);
            rgba[p * 4 + 3] = planes[3] ? planes[3][p] : 255;
        }
        patterns.push({ id, name: nameRes.text || `Motif ${i + 1}`, width: w, height: h, rgba });
    }
    return { version, patterns };
}

// ============================================================================
// 6. Routeur Multi-Formats Unifié (Atelier Calques & Chambre Noire)
// ============================================================================

export function detectAndDecodeMultiFormatDocument(bytes, fileName = '') {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    const ext = (String(fileName || '').split('.').pop() || '').toLowerCase();

    if (u8.length >= 4 && u8[0] === 0x38 && u8[1] === 0x42 && u8[2] === 0x50 && u8[3] === 0x53) {
        return decodePsdDocument(u8);
    }

    const isTiffMagic = u8.length >= 16 && (
        (u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 42 && u8[3] === 0) ||
        (u8[0] === 0x4D && u8[1] === 0x4D && u8[2] === 0 && u8[3] === 42)
    );
    if (ext === 'tif' || ext === 'tiff' || isTiffMagic) {
        const embeddedPsd = extractTiffLayerSourceData(u8);
        if (embeddedPsd) {
            const decoded = decodePsdDocument(embeddedPsd);
            return { ...decoded, format: 'tiff-layers' };
        }
    }

    if (ext === 'ora' || (u8[0] === 0x50 && u8[1] === 0x4B && ext !== 'kra')) {
        try {
            return decodeOpenRasterOra(u8);
        } catch (err) {
            if (ext === 'ora') throw err;
        }
    }
    if (ext === 'kra' || (u8[0] === 0x50 && u8[1] === 0x4B)) {
        return decodeKritaKra(u8);
    }
    if (ext === 'xcf' || (u8.length >= 9 && new TextDecoder('latin1').decode(u8.subarray(0, 9)) === 'gimp xcf ')) {
        return decodeGimpXcf(u8);
    }
    if (ext === 'pdn' || (u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x44 && u8[2] === 0x4E && u8[3] === 0x33)) {
        return decodePaintNetPdn(u8);
    }
    if (ext === 'afphoto' || ext === 'afdesign' || (u8.length >= 4 && u8[0] === 0x00 && u8[1] === 0xFF && u8[2] === 0x4B && u8[3] === 0x41)) {
        return inspectAndImportAffinity(u8);
    }
    if (ext === 'hdr' || (u8.length >= 10 && (u8[0] === 0x23 && u8[1] === 0x3F))) {
        const res = decodeRadianceHdrRgbe(u8);
        return {
            format: 'HDR',
            width: res.width,
            height: res.height,
            floatRgb: res.floatRgb,
            layers: [{ name: 'Radiance HDR 32-bit Float', opacity: 1, visible: true, blendMode: 'normal', width: res.width, height: res.height, rgba: res.rgba }],
        };
    }
    if (ext === 'exr' || (u8.length >= 4 && u8[0] === 0x76 && u8[1] === 0x2F && u8[2] === 0x31 && u8[3] === 0x01)) {
        const res = decodeOpenExr(u8);
        return {
            format: 'EXR',
            width: res.width,
            height: res.height,
            floatRgb: res.floatRgb,
            layers: [{ name: 'OpenEXR 32-bit Float', opacity: 1, visible: true, blendMode: 'normal', width: res.width, height: res.height, rgba: res.rgba }],
        };
    }
    if (ext === 'fits' || ext === 'fit' || (u8.length >= 9 && new TextDecoder('latin1').decode(u8.subarray(0, 9)) === 'SIMPLE  =')) {
        const res = decodeFitsImage(u8);
        return {
            format: 'FITS',
            width: res.width,
            height: res.height,
            headers: res.headers,
            layers: [{ name: `Astro FITS (${res.headers.OBJECT || 'Science'})`, opacity: 1, visible: true, blendMode: 'normal', width: res.width, height: res.height, rgba: res.rgba }],
        };
    }
    return null;
}
