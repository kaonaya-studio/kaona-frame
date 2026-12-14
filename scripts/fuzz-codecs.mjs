/**
 * Fuzzing déterministe & corpus de fichiers tronqués/malformés pour les codecs JS
 * (`src/studio/multi-format-codecs.js` et `src/studio/psd-codec.js`).
 *
 * Exécution : `node scripts/fuzz-codecs.mjs`
 */
import assert from 'node:assert/strict';
import {
    inflateRawSync,
    decodePngBytesToRgba,
    readZipArchive,
    decodeOpenRasterOra,
    decodeGimpXcf,
    decodeKritaKra,
    decodePaintNetPdn,
    decodeRadianceHdrRgbe,
    decodeOpenExr,
    decodeFitsImage,
    parseAtnActions,
    parseGrdGradients,
    parsePatPatterns,
    encodeRgbaToPngBytes,
    encodeOpenRasterOra,
} from '../src/studio/multi-format-codecs.js';
import { decodePsdDocument } from '../src/studio/psd-codec.js';

function makePrng(seed = 0x51a7c0de) {
    let s = seed >>> 0;
    return () => {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}

function makeTruncations(bytes) {
    const offsets = new Set([0, 1, 2, 4, 8, 12, 16, 24, 32, 48, 64, 128, Math.floor(bytes.length / 2)]);
    if (bytes.length > 0) offsets.add(bytes.length - 1);
    const out = [];
    for (const n of offsets) {
        if (n <= bytes.length) out.push(bytes.subarray(0, n));
    }
    return out;
}

function buildMinimalPsd(width = 4, height = 4, version = 1, headerOnly = false) {
    const len = 26 + 4 + 4 + (version === 2 ? 8 : 4) + 2 + (headerOnly ? 0 : width * height * 4);
    const buf = new Uint8Array(len);
    const dv = new DataView(buf.buffer);
    buf.set([0x38, 0x42, 0x50, 0x53], 0); // 8BPS
    dv.setUint16(4, version, false);
    dv.setUint16(12, 4, false); // channels
    dv.setUint32(14, height, false);
    dv.setUint32(18, width, false);
    dv.setUint16(22, 8, false); // depth
    dv.setUint16(24, 3, false); // RGB
    return buf;
}

function buildMinimalExrHeader(attrSize = 16) {
    const name = Buffer.from('dataWindow\0', 'latin1');
    const type = Buffer.from('box2i\0', 'latin1');
    const header = Buffer.alloc(8 + name.length + type.length + 4 + Math.max(0, attrSize) + 1);
    header.set([0x76, 0x2f, 0x31, 0x01, 0x02, 0x00, 0x00, 0x00], 0);
    let pos = 8;
    header.set(name, pos); pos += name.length;
    header.set(type, pos); pos += type.length;
    header.writeInt32LE(attrSize, pos);
    return new Uint8Array(header);
}

function buildMinimalHdr(w = 4, h = 4, headerOnly = false) {
    const head = `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`;
    const hb = Buffer.from(head, 'latin1');
    const out = new Uint8Array(hb.length + (headerOnly ? 0 : w * h * 4));
    out.set(hb, 0);
    return out;
}

function buildMinimalFits(w = 4, h = 4, headerOnly = false) {
    const cards = [
        'SIMPLE  =                    T',
        'BITPIX  =                   16',
        'NAXIS   =                    2',
        `NAXIS1  =                    ${w}`,
        `NAXIS2  =                    ${h}`,
        'END',
    ];
    const hdr = new Uint8Array(2880).fill(0x20);
    cards.forEach((c, idx) => {
        hdr.set(Buffer.from(c.padEnd(80, ' ').slice(0, 80), 'latin1'), idx * 80);
    });
    const out = new Uint8Array(2880 + (headerOnly ? 0 : w * h * 2));
    out.set(hdr, 0);
    return out;
}

const decoders = [
    { name: 'PSD/PSB (decodePsdDocument)', fn: (b) => decodePsdDocument(b) },
    { name: 'PNG (decodePngBytesToRgba)', fn: (b) => decodePngBytesToRgba(b) },
    { name: 'ZIP (readZipArchive)', fn: (b) => readZipArchive(b) },
    { name: 'ORA (decodeOpenRasterOra)', fn: (b) => decodeOpenRasterOra(b) },
    { name: 'XCF (decodeGimpXcf)', fn: (b) => decodeGimpXcf(b) },
    { name: 'KRA (decodeKritaKra)', fn: (b) => decodeKritaKra(b) },
    { name: 'PDN (decodePaintNetPdn)', fn: (b) => decodePaintNetPdn(b) },
    { name: 'HDR (decodeRadianceHdrRgbe)', fn: (b) => decodeRadianceHdrRgbe(b) },
    { name: 'EXR (decodeOpenExr)', fn: (b) => decodeOpenExr(b) },
    { name: 'FITS (decodeFitsImage)', fn: (b) => decodeFitsImage(b) },
    { name: 'ATN (parseAtnActions)', fn: (b) => parseAtnActions(b) },
    { name: 'GRD (parseGrdGradients)', fn: (b) => parseGrdGradients(b) },
    { name: 'PAT (parsePatPatterns)', fn: (b) => parsePatPatterns(b) },
    { name: 'Deflate (inflateRawSync)', fn: (b) => inflateRawSync(b, { maxOutput: 2 * 1024 * 1024 }) },
];

// 1. Spécimens valides & tronqués
const pngSample = encodeRgbaToPngBytes(new Uint8ClampedArray(4 * 4 * 4).fill(128), 4, 4);
const oraSample = encodeOpenRasterOra({ width: 4, height: 4, layers: [{ name: 'bg', width: 4, height: 4, rgba: new Uint8ClampedArray(64) }] });
const specimens = [
    new Uint8Array(0),
    buildMinimalPsd(4, 4, 1),
    buildMinimalPsd(4, 4, 2),
    pngSample,
    oraSample,
    Buffer.from('gimp xcf file\0\0\0\0\x04\0\0\0\x04\0\0\0\0', 'latin1'),
    Buffer.from('PDN3\0\0\0', 'latin1'),
    buildMinimalHdr(4, 4),
    buildMinimalExrHeader(16),
    buildMinimalFits(4, 4),
    Buffer.from('8BGR\0\x05\0\0\0\x01', 'latin1'),
    Buffer.from('8BPT\0\x01\0\0\0\x01', 'latin1'),
];

let totalRuns = 0;
const prng = makePrng(20261123);

for (const dec of decoders) {
    // 1a. Troncatures sur chaque spécimen
    for (const spec of specimens) {
        for (const trunc of makeTruncations(spec)) {
            const t0 = performance.now();
            try {
                dec.fn(trunc);
            } catch (err) {
                if (!(err instanceof Error)) {
                    throw new Error(`${dec.name} a rejeté une valeur non-Error : ${String(err)}`);
                }
            }
            const dt = performance.now() - t0;
            assert.ok(dt < 250, `${dec.name} trop lent sur entrée tronquée (${dt.toFixed(1)} ms)`);
            totalRuns++;
        }
    }

    // 1b. Mutations aléatoires déterministes
    for (let iter = 0; iter < 25; iter++) {
        const base = specimens[iter % specimens.length];
        const mutated = new Uint8Array(base.length || 64);
        mutated.set(base);
        for (let k = 0; k < 8; k++) {
            const idx = Math.floor(prng() * mutated.length);
            mutated[idx] = Math.floor(prng() * 256);
        }
        const t0 = performance.now();
        try {
            dec.fn(mutated);
        } catch (err) {
            if (!(err instanceof Error)) {
                throw new Error(`${dec.name} a rejeté une valeur non-Error : ${String(err)}`);
            }
        }
        const dt = performance.now() - t0;
        assert.ok(dt < 250, `${dec.name} trop lent sur entrée mutée (${dt.toFixed(1)} ms)`);
        totalRuns++;
    }
}

// 2. Vecteurs hostiles connus (doivent échouer proprement et rapidement)
{
    const t0 = performance.now();
    assert.throws(() => decodeOpenExr(buildMinimalExrHeader(-4)), /En-tête OpenEXR corrompu|invalide/i);
    assert.ok(performance.now() - t0 < 50, 'EXR attrSize négatif doit échouer instantanément');

    assert.throws(() => decodeRadianceHdrRgbe(buildMinimalHdr(100000, 100000, true)), /dimension|résolution/i);
    assert.throws(() => decodeFitsImage(buildMinimalFits(100000, 100000, true)), /dimension|résolution/i);
    assert.throws(() => decodePsdDocument(buildMinimalPsd(200000, 200000, 1, true)), /Dimensions PSD invalides/i);
}

console.log(`✓ Fuzzing JS Codecs terminé : ${totalRuns} exécutions sans blocage ni dépassement (${decoders.length} décodeurs + vecteurs hostiles).`);
