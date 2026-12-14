// 1. Encodage / Décodage d'URI `kaona://recipe?...` et générateur de QR Code ISO/IEC 18004
//    autonome (Reed-Solomon GF(256), Mode Byte, Versions 1 à 10, sans dépendance externe)
//    pour tester instantanément une recette Kaona Darkroom dans Kaona Lens sur iPhone.
// 2. Algorithme « Match Total » (computeReferenceToneMatch) : aligne automatiquement
//    l'exposition, le contraste, les ombres/hautes lumières, le point noir et la balance
//    des blancs d'une photo cible sur une photo de référence (Vue de Référence Shift+R).

import { defaultDevelopSettings } from '../render/gpu-pipeline.js';

/**
 * Construit l'URI compacte `kaona://recipe?...` compatible avec Kaona Lens (iOS)
 * et Kaona Darkroom (Desktop).
 */
export function encodeKaonaRecipeUri(settings = {}, name = 'Recette Kaona') {
    const s = { ...defaultDevelopSettings(), ...settings };
    const params = new URLSearchParams();
    params.set('v', '1');
    params.set('name', String(name || 'Recette Kaona').slice(0, 40));
    if (s.lookID) params.set('look', String(s.lookID));
    params.set('int', Number(s.intensity ?? 1).toFixed(2));
    if (Math.abs(Number(s.exposure) || 0) > 0.005) params.set('exp', Number(s.exposure).toFixed(2));
    if (Math.abs(Number(s.contrast) || 0) >= 1) params.set('con', String(Math.round(Number(s.contrast))));
    if (Math.abs(Number(s.highlights) || 0) >= 1) params.set('hi', String(Math.round(Number(s.highlights))));
    if (Math.abs(Number(s.shadows) || 0) >= 1) params.set('sh', String(Math.round(Number(s.shadows))));
    if (Math.abs(Number(s.temperature) || 0) > 0.005) params.set('temp', Number(s.temperature).toFixed(2));
    if (Math.abs(Number(s.tint) || 0) > 0.005) params.set('tint', Number(s.tint).toFixed(2));
    if ((Number(s.halation) || 0) > 0.005) params.set('hal', Number(s.halation).toFixed(2));
    if ((Number(s.grain) || 0) > 0.005) params.set('grn', Number(s.grain).toFixed(2));
    if (Math.abs(Number(s.blackPoint) || 0) > 0.005) params.set('bp', Number(s.blackPoint).toFixed(2));
    if ((Number(s.vignette) || 0) > 0.005) params.set('vig', Number(s.vignette).toFixed(2));
    if ((Number(s.lensCharacter) || 0) > 0.005) params.set('lens', Number(s.lensCharacter).toFixed(2));
    if ((Number(s.sharpenAmount) || 0) >= 1) params.set('shp', String(Math.round(Number(s.sharpenAmount))));
    if ((Number(s.luminanceNoise) || 0) >= 1) params.set('nr', String(Math.round(Number(s.luminanceNoise))));
    return `kaona://recipe?${params.toString()}`;
}

/**
 * Décode une URI `kaona://recipe?...` vers un objet partiel de réglages DevelopSettings.
 */
export function decodeKaonaRecipeUri(uri) {
    const raw = String(uri || '').trim();
    const qIdx = raw.indexOf('?');
    if (!raw.startsWith('kaona://recipe') || qIdx < 0) return null;
    const params = new URLSearchParams(raw.slice(qIdx + 1));
    const out = defaultDevelopSettings();
    const name = params.get('name') || 'Recette Mobile Kaona';
    out.lookID = params.get('look') || null;
    if (params.has('int')) out.intensity = Math.min(1, Math.max(0, Number(params.get('int')) || 0));
    if (params.has('exp')) out.exposure = Math.min(4, Math.max(-4, Number(params.get('exp')) || 0));
    if (params.has('con')) out.contrast = Math.min(100, Math.max(-100, Number(params.get('con')) || 0));
    if (params.has('hi')) out.highlights = Math.min(100, Math.max(-100, Number(params.get('hi')) || 0));
    if (params.has('sh')) out.shadows = Math.min(100, Math.max(-100, Number(params.get('sh')) || 0));
    if (params.has('temp')) out.temperature = Math.min(1, Math.max(-1, Number(params.get('temp')) || 0));
    if (params.has('tint')) out.tint = Math.min(1, Math.max(-1, Number(params.get('tint')) || 0));
    if (params.has('hal')) out.halation = Math.min(1, Math.max(0, Number(params.get('hal')) || 0));
    if (params.has('grn')) out.grain = Math.min(1, Math.max(0, Number(params.get('grn')) || 0));
    if (params.has('bp')) out.blackPoint = Math.min(0.4, Math.max(-0.4, Number(params.get('bp')) || 0));
    if (params.has('vig')) out.vignette = Math.min(1, Math.max(0, Number(params.get('vig')) || 0));
    if (params.has('lens')) out.lensCharacter = Math.min(1, Math.max(0, Number(params.get('lens')) || 0));
    if (params.has('shp')) out.sharpenAmount = Math.min(150, Math.max(0, Number(params.get('shp')) || 0));
    if (params.has('nr')) out.luminanceNoise = Math.min(100, Math.max(0, Number(params.get('nr')) || 0));
    return { name, settings: out };
}

// ---------------------------------------------------------------------------
// Générateur de QR Code ISO/IEC 18004 (Niveau L, Mode Byte, Versions 1..10)
// ---------------------------------------------------------------------------

// Capacités en octets utiles (Data codewords) et blocs ECC pour le niveau L (Low, 7%)
// Versions 1 à 10 : [totalDataCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataPerBlockG1, numBlocksGroup2, dataPerBlockG2]
const QR_VERSION_L_SPECS = [
    null,
    [19, 7, 1, 19, 0, 0],     // V1  (21x21)
    [34, 10, 1, 34, 0, 0],    // V2  (25x25)
    [55, 15, 1, 55, 0, 0],    // V3  (29x29)
    [80, 20, 1, 80, 0, 0],    // V4  (33x33)
    [108, 26, 1, 108, 0, 0],  // V5  (37x37)
    [136, 18, 2, 68, 0, 0],   // V6  (41x41)
    [156, 20, 2, 78, 0, 0],   // V7  (45x45)
    [194, 24, 2, 97, 0, 0],   // V8  (49x49)
    [232, 30, 2, 116, 0, 0],  // V9  (53x53)
    [274, 18, 2, 68, 2, 69],  // V10 (57x57)
];

const ALIGNMENT_PATTERNS = [
    null,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
];

// Tables GF(256) avec polynôme primitif 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
        GF_EXP[i] = x;
        GF_LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
        GF_EXP[i] = GF_EXP[i - 255];
    }
})();

function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < degree; i++) {
        const next = new Uint8Array(poly.length + 1);
        const root = GF_EXP[i];
        for (let j = 0; j < poly.length; j++) {
            next[j] ^= poly[j];
            next[j + 1] ^= gfMul(poly[j], root);
        }
        poly = next;
    }
    return poly;
}

function rsComputeRemainder(data, degree) {
    const gen = rsGeneratorPoly(degree);
    const rem = new Uint8Array(degree);
    for (let i = 0; i < data.length; i++) {
        const factor = data[i] ^ rem[0];
        rem.copyWithin(0, 1);
        rem[degree - 1] = 0;
        if (factor !== 0) {
            for (let j = 0; j < degree; j++) {
                rem[j] ^= gfMul(gen[j + 1], factor);
            }
        }
    }
    return rem;
}

/**
 * Génère une matrice booléenne 2D (true = module sombre, false = module clair)
 * représentant un QR Code ISO/IEC 18004 valide pour `text`.
 */
export function generateQrMatrix(text) {
    const utf8 = new TextEncoder().encode(String(text || ''));
    let version = 1;
    while (version <= 10) {
        const totalData = QR_VERSION_L_SPECS[version][0];
        const headerBytes = version <= 9 ? 2 : 3;
        if (utf8.length + headerBytes <= totalData) break;
        version++;
    }
    if (version > 10) {
        throw new Error('Texte trop long pour un QR Code V10 (> 271 octets)');
    }

    const [totalData, ecLen, g1Blocks, g1Len, g2Blocks, g2Len] = QR_VERSION_L_SPECS[version];
    const bits = [];
    const pushBits = (val, count) => {
        for (let i = count - 1; i >= 0; i--) {
            bits.push((val >>> i) & 1);
        }
    };

    // Mode Byte (0100)
    pushBits(0b0100, 4);
    pushBits(utf8.length, version <= 9 ? 8 : 16);
    for (const b of utf8) pushBits(b, 8);

    // Terminateur (jusqu'à 4 zéros)
    const maxBits = totalData * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = new Uint8Array(totalData);
    for (let i = 0; i < bits.length / 8; i++) {
        let byte = 0;
        for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i * 8 + b];
        dataCodewords[i] = byte;
    }
    const padBytes = [0xec, 0x11];
    for (let i = bits.length / 8, p = 0; i < totalData; i++, p++) {
        dataCodewords[i] = padBytes[p & 1];
    }

    // Découpage en blocs et calcul Reed-Solomon
    const blocksData = [];
    const blocksEc = [];
    let offset = 0;
    for (let i = 0; i < g1Blocks; i++) {
        const slice = dataCodewords.subarray(offset, offset + g1Len);
        offset += g1Len;
        blocksData.push(slice);
        blocksEc.push(rsComputeRemainder(slice, ecLen));
    }
    for (let i = 0; i < g2Blocks; i++) {
        const slice = dataCodewords.subarray(offset, offset + g2Len);
        offset += g2Len;
        blocksData.push(slice);
        blocksEc.push(rsComputeRemainder(slice, ecLen));
    }

    // Entrelacement des blocs
    const finalBytes = [];
    const maxBlockLen = Math.max(g1Len, g2Len);
    for (let i = 0; i < maxBlockLen; i++) {
        for (const blk of blocksData) {
            if (i < blk.length) finalBytes.push(blk[i]);
        }
    }
    for (let i = 0; i < ecLen; i++) {
        for (const ec of blocksEc) {
            finalBytes.push(ec[i]);
        }
    }

    const size = 17 + version * 4;
    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, dark) => {
        if (r < 0 || r >= size || c < 0 || c >= size) return;
        modules[r][c] = dark ? 1 : 0;
        isFunc[r][c] = 1;
    };

    // Finder patterns (7x7 + séparateurs)
    const drawFinder = (r0, c0) => {
        for (let dr = -1; dr <= 7; dr++) {
            for (let dc = -1; dc <= 7; dc++) {
                const rr = r0 + dr;
                const cc = c0 + dc;
                const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
                const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
                const inCore = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
                setFunc(rr, cc, inOuter && (onBorder || inCore));
            }
        }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
        setFunc(6, i, i % 2 === 0);
        setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const alignCoords = ALIGNMENT_PATTERNS[version] || [];
    for (const ar of alignCoords) {
        for (const ac of alignCoords) {
            if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
            for (let dr = -2; dr <= 2; dr++) {
                for (let dc = -2; dc <= 2; dc++) {
                    const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
                    setFunc(ar + dr, ac + dc, dark);
                }
            }
        }
    }

    // Dark module & réservation des zones Format Info
    setFunc(size - 8, 8, true);
    for (let i = 0; i < 9; i++) {
        if (!isFunc[8][i]) setFunc(8, i, false);
        if (!isFunc[i][8]) setFunc(i, 8, false);
    }
    for (let i = 0; i < 8; i++) {
        if (!isFunc[8][size - 1 - i]) setFunc(8, size - 1 - i, false);
        if (!isFunc[size - 1 - i][8]) setFunc(size - 1 - i, 8, false);
    }

    // Placement des bits de données en zigzag de droite à gauche
    let bitIdx = 0;
    const totalBits = finalBytes.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let vert = 0; vert < size; vert++) {
            const upward = ((right + 1) & 2) === 0;
            const r = upward ? size - 1 - vert : vert;
            for (let j = 0; j < 2; j++) {
                const c = right - j;
                if (!isFunc[r][c]) {
                    let dark = false;
                    if (bitIdx < totalBits) {
                        dark = ((finalBytes[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
                        bitIdx++;
                    }
                    // Masque 0 : (r + c) % 2 === 0
                    if ((r + c) % 2 === 0) dark = !dark;
                    modules[r][c] = dark ? 1 : 0;
                }
            }
        }
    }

    // Écriture des 15 bits de Format Info pour Niveau L (01) + Masque 0 (000) -> 0x77c4
    const formatBits = 0x77c4;
    const fBit = (i) => ((formatBits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) setFunc(8, i, fBit(i));
    setFunc(8, 7, fBit(6));
    setFunc(8, 8, fBit(7));
    setFunc(7, 8, fBit(8));
    for (let i = 9; i < 15; i++) setFunc(14 - i, 8, fBit(i));

    for (let i = 0; i < 8; i++) setFunc(size - 1 - i, 8, fBit(i));
    for (let i = 8; i < 15; i++) setFunc(8, size - 15 + i, fBit(i));

    return {
        version,
        size,
        modules: modules.map((row) => Array.from(row, (v) => v === 1)),
    };
}

/**
 * Rend le QR Code d'une recette sous forme de SVG autonome haute netteté.
 */
export function renderQrCodeSvg(text, { pixelSize = 210, darkColor = '#141518', lightColor = '#f5f2eb' } = {}) {
    const { size, modules } = generateQrMatrix(text);
    const margin = 3;
    const total = size + margin * 2;
    const paths = [];
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            if (modules[r][c]) {
                paths.push(`M${c + margin},${r + margin}h1v1h-1z`);
            }
        }
    }
    return `
        <svg xmlns="http://www.w3.org/2000/svg" width="${pixelSize}" height="${pixelSize}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" style="border-radius:6px;box-shadow:0 6px 20px rgba(0,0,0,0.45);">
            <rect width="${total}" height="${total}" fill="${lightColor}" />
            <path d="${paths.join('')}" fill="${darkColor}" />
        </svg>
    `.trim();
}

// ---------------------------------------------------------------------------
// 2. Algorithme « Match Total » (Vue de Référence Shift+R)
// ---------------------------------------------------------------------------

/**
 * Analyse les statistiques tonales et chromatiques de deux tableaux RGBA (8 bits)
 * (`sourceRgba` = photo active neutre, `referenceRgba` = photo de référence)
 * et calcule les réglages de développement (`exposure`, `contrast`, `highlights`,
 * `shadows`, `blackPoint`, `temperature`, `tint`) qui alignent la photo active
 * sur l'ambiance lumineuse et colorimétrique de la photo de référence.
 */
export function computeReferenceToneMatch(sourceRgba, referenceRgba) {
    const analyze = (rgba) => {
        const lumas = [];
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let midCount = 0;
        const step = Math.max(4, Math.floor(rgba.length / (4 * 2048)) * 4);
        for (let i = 0; i + 2 < rgba.length; i += step) {
            const r = rgba[i] / 255;
            const g = rgba[i + 1] / 255;
            const b = rgba[i + 2] / 255;
            const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            lumas.push(l);
            if (l > 0.12 && l < 0.88) {
                rSum += r;
                gSum += g;
                bSum += b;
                midCount++;
            }
        }
        lumas.sort((a, b) => a - b);
        const pct = (q) => lumas[Math.min(lumas.length - 1, Math.max(0, Math.floor(q * (lumas.length - 1))))] ?? 0.5;
        const mc = Math.max(1, midCount);
        return {
            p02: pct(0.02),
            p10: pct(0.10),
            p50: pct(0.50),
            p90: pct(0.90),
            meanR: rSum / mc,
            meanG: gSum / mc,
            meanB: bSum / mc,
        };
    };

    const src = analyze(sourceRgba);
    const ref = analyze(referenceRgba);

    // 1. Exposition (en EV) à partir du rapport des médianes de luminance
    const rawEv = Math.log2(Math.max(0.05, ref.p50) / Math.max(0.05, src.p50)) * 0.85;
    const exposure = Number(Math.max(-2.5, Math.min(2.5, rawEv)).toFixed(2));

    // 2. Contraste à partir de l'amplitude inter-déciles (p90 - p10)
    const srcSpan = Math.max(0.08, src.p90 - src.p10);
    const refSpan = Math.max(0.08, ref.p90 - ref.p10);
    const contrast = Math.max(-65, Math.min(65, Math.round(((refSpan - srcSpan) / srcSpan) * 75)));

    // 3. Ombres & Hautes lumières
    const shadows = Math.max(-70, Math.min(70, Math.round((ref.p10 - src.p10) * 140)));
    const highlights = Math.max(-70, Math.min(70, Math.round((ref.p90 - src.p90) * 140)));

    // 4. Point noir (Lifted / Crushed blacks sur p02)
    const blackPoint = Number(Math.max(-0.25, Math.min(0.25, (ref.p02 - src.p02) * 0.9)).toFixed(2));

    // 5. Température & Teinte (dominante chromatique dans les tons moyens)
    const srcWarmth = (src.meanR - src.meanB) / Math.max(0.1, src.meanG);
    const refWarmth = (ref.meanR - ref.meanB) / Math.max(0.1, ref.meanG);
    const temperature = Number(Math.max(-0.85, Math.min(0.85, (refWarmth - srcWarmth) * 1.35)).toFixed(2));

    const srcTint = ((src.meanR + src.meanB) * 0.5 - src.meanG) / Math.max(0.1, src.meanG);
    const refTint = ((ref.meanR + ref.meanB) * 0.5 - ref.meanG) / Math.max(0.1, ref.meanG);
    const tint = Number(Math.max(-0.75, Math.min(0.75, (refTint - srcTint) * 1.25)).toFixed(2));

    return {
        exposure,
        contrast,
        highlights,
        shadows,
        blackPoint,
        temperature,
        tint,
    };
}
