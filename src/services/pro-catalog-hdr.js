// Kaona Darkroom v2.0 — Moteur Catalogue Pro, Fusion HDR Multi-Exposition 32-bit, Tri Assisté & AF
// 
//   1. Fusion HDR Multi-Exposition (Alignement MTB Ward + Deghosting + Radiance 32-bit Float + Export .EXR)
//   2. Tri Assisté (Culling Score de netteté Tenengrad 0–100, Auto-Stack rafales & Collimateur AF [x,y])
//   3. Arborescence Hiérarchique des Dossiers Disque + Relocalisation de dossiers/fichiers manquants
//   4. Renommage par Lots (F2) avec gabarits ({date}_{custom}_{seq:4}, {camera}, {iso}, {orig} + sidecar .xmp)
//   5. Décalage d'Heure de Capture (fuseau horaire / synchro multi-boîtiers)
//   6. Égalisation d'Exposition Totale (« Match Total Exposures » via ISO / Vitesse / Ouverture EXIF)

function srgbByteToLinear(v) {
    const x = Math.max(0, Math.min(255, v)) / 255;
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

function linearToSrgbByte(lin) {
    const c = Math.max(0, lin);
    const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.max(0, Math.min(255, Math.round(s * 255)));
}

export function f32ToF16Bits(val) {
    if (!Number.isFinite(val)) return val > 0 ? 0x7C00 : (val < 0 ? 0xFC00 : 0);
    const sign = val < 0 ? 0x8000 : 0;
    const abs = Math.abs(val);
    if (abs < 6.103515625e-5) {
        return sign | Math.round(abs / 5.960464477539063e-8);
    }
    if (abs > 65504) {
        return sign | 0x7BFF;
    }
    const exp = Math.floor(Math.log2(abs));
    const mant = Math.round((abs / Math.pow(2, exp) - 1) * 1024);
    const eBits = exp + 15;
    if (mant >= 1024) {
        return sign | (Math.min(30, eBits + 1) << 10);
    }
    return sign | (eBits << 10) | (mant & 0x03FF);
}

// ── 1. Fusion HDR Multi-Exposition 32-bit Float ───────────────────────────────

function parseShutterSeconds(shutter) {
    if (typeof shutter === 'number' && shutter > 0) return shutter;
    if (typeof shutter === 'string') {
        const s = shutter.trim().replace(/s$/i, '');
        if (s.includes('/')) {
            const [num, den] = s.split('/').map(Number);
            if (num > 0 && den > 0) return num / den;
        }
        const n = Number(s);
        if (n > 0) return n;
    }
    return 0;
}

function parseApertureFStop(aperture) {
    if (typeof aperture === 'number' && aperture > 0) return aperture;
    if (typeof aperture === 'string') {
        const m = aperture.match(/([0-9]+(?:\.[0-9]+)?)/);
        if (m) return Number(m[1]) || 0;
    }
    return 0;
}

/**
 * Calcule la valeur d'exposition lumineuse captée (`log2(t * ISO / N^2)`).
 * Plus cette valeur est grande, plus la photo a reçu de lumière (ex. +2 EV surexposée pour les ombres).
 */
export function computeExposureLightValue(meta = {}) {
    const t = parseShutterSeconds(meta.shutterSpeed ?? meta.shutterSec ?? meta.shutter ?? meta.exposureTime);
    const n = parseApertureFStop(meta.aperture ?? meta.fNumber);
    const iso = Number(meta.iso) || 100;
    if (t > 0 && n > 0) {
        return Math.log2((t * (iso / 100)) / (n * n));
    }
    return null;
}

/**
 * Alignement rapide par Median Threshold Bitmap (Greg Ward MTB) entre une vue de référence et une vue cible.
 * Retourne `{ dx, dy }` en pixels entiers (robuste aux écarts d'exposition de ±4 EV !).
 */
export function estimateMtbShift(refRgba, targetRgba, width, height, maxShift = 12) {
    const step = Math.max(1, Math.floor(Math.max(width, height) / 160));
    const sw = Math.max(4, Math.floor(width / step));
    const sh = Math.max(4, Math.floor(height / step));
    const n = sw * sh;
    const refL = new Float32Array(n);
    const tgtL = new Float32Array(n);

    for (let y = 0; y < sh; y++) {
        const sy = Math.min(height - 1, y * step);
        for (let x = 0; x < sw; x++) {
            const sx = Math.min(width - 1, x * step);
            const p = (sy * width + sx) * 4;
            const idx = y * sw + x;
            refL[idx] = 0.2126 * refRgba[p] + 0.7152 * refRgba[p + 1] + 0.0722 * refRgba[p + 2];
            tgtL[idx] = 0.2126 * targetRgba[p] + 0.7152 * targetRgba[p + 1] + 0.0722 * targetRgba[p + 2];
        }
    }

    const sortedRef = Float32Array.from(refL).sort();
    const sortedTgt = Float32Array.from(tgtL).sort();
    const medRef = sortedRef[n >> 1];
    const medTgt = sortedTgt[n >> 1];

    const searchR = Math.max(1, Math.round(maxShift / step));
    let bestDx = 0;
    let bestDy = 0;
    let bestErr = Infinity;

    for (let dy = -searchR; dy <= searchR; dy++) {
        for (let dx = -searchR; dx <= searchR; dx++) {
            let err = 0;
            let count = 0;
            for (let y = searchR; y < sh - searchR; y++) {
                for (let x = searchR; x < sw - searchR; x++) {
                    const rVal = refL[y * sw + x];
                    if (Math.abs(rVal - medRef) < 4) continue; // Zone d'exclusion MTB anti-bruit
                    const tVal = tgtL[(y + dy) * sw + (x + dx)];
                    const rb = rVal > medRef ? 1 : 0;
                    const tb = tVal > medTgt ? 1 : 0;
                    if (rb !== tb) err++;
                    count++;
                }
            }
            const normErr = count > 0 ? err / count : 1;
            if (normErr < bestErr) {
                bestErr = normErr;
                bestDx = dx * step;
                bestDy = dy * step;
            }
        }
    }
    return { dx: bestDx, dy: bestDy };
}

/**
 * Fusionne 2 à 9 expositions bracketées en une carte de radiance HDR 32-bit linéaire (`Float32Array`)
 * + aperçu tone-mappé 8-bit et buffer 16-bit (`Uint16Array`) sans écrêtage.
 */
export function mergeHdrBracketsToFloat32(arg1 = {}, arg2 = {}) {
    const isFirstArr = Array.isArray(arg1);
    const opts = isFirstArr ? (arg2 || {}) : (arg1 || {});
    const frames = isFirstArr
        ? arg1
        : (Array.isArray(opts.frames) ? opts.frames : (Array.isArray(opts.brackets) ? opts.brackets : []));
    const align = opts.autoAlign !== undefined ? Boolean(opts.autoAlign) : (opts.align !== undefined ? Boolean(opts.align) : true);
    const deghost = opts.deghost ?? 'medium';
    const highlightRecovery = opts.highlightRecovery ?? 0.75;

    if (!Array.isArray(frames) || frames.length < 2) {
        throw new Error('La fusion HDR requiert au moins 2 expositions bracketées.');
    }
    const baseW = frames[0].width | 0;
    const baseH = frames[0].height | 0;
    if (baseW <= 0 || baseH <= 0) {
        throw new Error('Dimensions des vues HDR invalides.');
    }

    // Déterminer les décalages EV relatifs (depuis EXIF, evOffset/exposureBiasEv explicite, ou luminosité médiane)
    const rawEvs = frames.map((f, idx) => {
        if (typeof f.evOffset === 'number' && Number.isFinite(f.evOffset)) return f.evOffset;
        if (typeof f.exposureBiasEv === 'number' && Number.isFinite(f.exposureBiasEv)) return f.exposureBiasEv;
        const lv = computeExposureLightValue(f.meta || f);
        if (lv !== null) return lv;
        // Estimation automatique par luminance moyenne si aucun EXIF
        let sum = 0;
        const step = Math.max(4, Math.floor(f.rgba.length / 16384) * 4);
        let cnt = 0;
        for (let i = 0; i < f.rgba.length; i += step) {
            sum += srgbByteToLinear(f.rgba[i]) * 0.2126
                + srgbByteToLinear(f.rgba[i + 1]) * 0.7152
                + srgbByteToLinear(f.rgba[i + 2]) * 0.0722;
            cnt++;
        }
        const meanLin = Math.max(0.002, sum / Math.max(1, cnt));
        return Math.log2(meanLin / 0.18) || ((idx - Math.floor(frames.length / 2)) * 2.0);
    });

    // Trier de la plus sombre à la plus claire et choisir la vue médiane comme référence géométrique
    const indexed = frames.map((f, i) => ({ frame: f, ev: rawEvs[i] })).sort((a, b) => a.ev - b.ev);
    const refIdx = Math.floor(indexed.length / 2);
    const refEv = indexed[refIdx].ev;
    const refFrame = indexed[refIdx].frame;

    const shifts = indexed.map((entry, idx) => {
        if (!align || idx === refIdx || entry.frame.width !== baseW || entry.frame.height !== baseH) {
            return { dx: 0, dy: 0 };
        }
        return estimateMtbShift(refFrame.rgba, entry.frame.rgba, baseW, baseH, 12);
    });

    const deghostMap = { none: 0, low: 0.35, medium: 0.7, high: 1.15 };
    const deghostStrength = typeof opts.deghostStrength === 'number'
        ? opts.deghostStrength
        : (typeof deghost === 'number' ? deghost : (deghostMap[deghost] ?? 0.7));

    const pixelCount = baseW * baseH;
    const hdrFloat32 = new Float32Array(pixelCount * 4);
    let maxRadiance = 1.0;
    let minRadiance = Infinity;

    // Fonction chapeau de Debevec-Malik (privilégie les tons moyens bien exposés, coupe le bruit & la saturation)
    const hatWeight = (byteVal, isDarkest, isBrightest) => {
        const z = byteVal / 255;
        if (isDarkest && z > 0.85) {
            // La vue la plus sous-exposée détient les vraies hautes lumières non brûlées !
            return Math.max(0.05, 1.0 - Math.max(0, (z - 0.96) / 0.04));
        }
        if (isBrightest && z < 0.15) {
            // La vue la plus surexposée détient les ombres propres sans bruit !
            return Math.max(0.05, z / 0.04);
        }
        return Math.max(0.005, 1.0 - Math.pow(Math.abs(2 * z - 1), 3));
    };

    for (let y = 0; y < baseH; y++) {
        for (let x = 0; x < baseW; x++) {
            const refP = (y * baseW + x) * 4;
            const refR = srgbByteToLinear(refFrame.rgba[refP]);
            const refG = srgbByteToLinear(refFrame.rgba[refP + 1]);
            const refB = srgbByteToLinear(refFrame.rgba[refP + 2]);
            const refLum = 0.2126 * refR + 0.7152 * refG + 0.0722 * refB;
            const refSatOrBlack = refFrame.rgba[refP] >= 250 || refFrame.rgba[refP + 1] >= 250 || refFrame.rgba[refP + 2] >= 250 || refLum < 0.004;

            let sumR = 0;
            let sumG = 0;
            let sumB = 0;
            let wTot = 0;

            for (let k = 0; k < indexed.length; k++) {
                const { frame, ev } = indexed[k];
                const { dx, dy } = shifts[k];
                const sx = Math.max(0, Math.min(frame.width - 1, x + dx));
                const sy = Math.max(0, Math.min(frame.height - 1, y + dy));
                const p = (sy * frame.width + sx) * 4;

                const rByte = frame.rgba[p];
                const gByte = frame.rgba[p + 1];
                const bByte = frame.rgba[p + 2];
                const maxByte = Math.max(rByte, gByte, bByte);

                const relStops = ev - refEv; // >0 si plus surexposée que la référence
                const invGain = Math.pow(2, -relStops);

                const irR = srgbByteToLinear(rByte) * invGain;
                const irG = srgbByteToLinear(gByte) * invGain;
                const irB = srgbByteToLinear(bByte) * invGain;

                let w = hatWeight(maxByte, k === 0, k === indexed.length - 1);

                // Deghosting : si la référence n'est ni brûlée ni bouchée et que l'irradiance diverge fortement,
                // c'est un objet en mouvement (feuillage, passant) -> atténuation douce !
                if (deghostStrength > 0 && k !== refIdx && !refSatOrBlack) {
                    const irLum = 0.2126 * irR + 0.7152 * irG + 0.0722 * irB;
                    const relDiff = Math.abs(irLum - refLum) / Math.max(0.03, refLum + 0.02);
                    if (relDiff > 0.28) {
                        w *= Math.exp(-(relDiff - 0.28) * 3.2 * deghostStrength);
                    }
                }

                sumR += irR * w;
                sumG += irG * w;
                sumB += irB * w;
                wTot += w;
            }

            const outP = refP;
            const radR = wTot > 1e-6 ? sumR / wTot : refR;
            const radG = wTot > 1e-6 ? sumG / wTot : refG;
            const radB = wTot > 1e-6 ? sumB / wTot : refB;
            hdrFloat32[outP] = radR;
            hdrFloat32[outP + 1] = radG;
            hdrFloat32[outP + 2] = radB;
            hdrFloat32[outP + 3] = 1.0;

            const peak = Math.max(radR, radG, radB);
            if (peak > maxRadiance) maxRadiance = peak;
            const lumRad = 0.2126 * radR + 0.7152 * radG + 0.0722 * radB;
            if (lumRad > 1e-5 && lumRad < minRadiance) minRadiance = lumRad;
        }
    }

    const headroomStops = Math.max(0, Math.round(Math.log2(Math.max(1, maxRadiance)) * 100) / 100);
    const safeMin = Number.isFinite(minRadiance) ? Math.max(0.0005, minRadiance) : 0.01;
    const dynamicRangeEv = Math.max(2.0, Math.round(Math.log2(Math.max(1.1, maxRadiance / safeMin)) * 100) / 100);
    const previewRgba8 = new Uint8Array(pixelCount * 4);
    const rgba16 = new Uint16Array(pixelCount * 4);
    const shoulder = 0.22 + Math.max(0, Math.min(1, highlightRecovery)) * 0.65;

    for (let i = 0; i < pixelCount; i++) {
        const p = i * 4;
        const r = hdrFloat32[p];
        const g = hdrFloat32[p + 1];
        const b = hdrFloat32[p + 2];
        const mx = Math.max(r, g, b);
        let scale = 1.0;
        if (mx > 0.65) {
            const ex = mx - 0.65;
            const mapped = 0.65 + ex / (1 + ex * shoulder * 2.2);
            scale = mapped / mx;
        }
        const mr = Math.min(1, r * scale);
        const mg = Math.min(1, g * scale);
        const mb = Math.min(1, b * scale);
        previewRgba8[p] = linearToSrgbByte(mr);
        previewRgba8[p + 1] = linearToSrgbByte(mg);
        previewRgba8[p + 2] = linearToSrgbByte(mb);
        previewRgba8[p + 3] = 255;

        rgba16[p] = Math.round(Math.pow(mr, 1 / 2.2) * 65535);
        rgba16[p + 1] = Math.round(Math.pow(mg, 1 / 2.2) * 65535);
        rgba16[p + 2] = Math.round(Math.pow(mb, 1 / 2.2) * 65535);
        rgba16[p + 3] = 65535;
    }

    return {
        width: baseW,
        height: baseH,
        frameCount: frames.length,
        headroomStops,
        dynamicRangeEv,
        maxRadiance,
        shifts,
        relativeEvs: indexed.map((e) => Math.round((e.ev - refEv) * 100) / 100),
        hdrFloat32,
        float32Rgba: hdrFloat32,
        rgba16,
        previewRgba8,
    };
}

/**
 * Encode un buffer HDR `Float32Array(width * height * 4)` au standard industriel **OpenEXR 2.0 (`HALF` non compressé)** !
 * Lisible nativement par les logiciels de compositing et de retouche qui lisent l'OpenEXR.
 */
export function encodeOpenExrHalfBytes(hdrFloat32, width, height) {
    const w = width | 0;
    const h = height | 0;
    const chunks = [];
    const pushBytes = (arr) => chunks.push(arr instanceof Uint8Array ? arr : new Uint8Array(arr));
    const pushStrZ = (s) => {
        const enc = new TextEncoder().encode(s);
        const b = new Uint8Array(enc.length + 1);
        b.set(enc, 0);
        chunks.push(b);
    };
    const pushI32 = (v) => {
        const b = new ArrayBuffer(4);
        new DataView(b).setInt32(0, v, true);
        chunks.push(new Uint8Array(b));
    };
    const pushU64 = (lo) => {
        const b = new ArrayBuffer(8);
        const dv = new DataView(b);
        dv.setUint32(0, lo >>> 0, true);
        dv.setUint32(4, Math.floor(lo / 4294967296) >>> 0, true);
        chunks.push(new Uint8Array(b));
    };
    const pushAttr = (name, type, payloadBytes) => {
        pushStrZ(name);
        pushStrZ(type);
        pushI32(payloadBytes.length);
        pushBytes(payloadBytes);
    };

    // Magic OpenEXR (0x76, 0x2f, 0x31, 0x01) + Version 2 single-part scanline (2, 0, 0, 0)
    pushBytes([0x76, 0x2F, 0x31, 0x01, 0x02, 0x00, 0x00, 0x00]);

    // channels : B, G, R (ordre alphabétique requis par la spec OpenEXR !), type HALF = 1
    const chParts = [];
    for (const chName of ['B', 'G', 'R']) {
        const enc = new TextEncoder().encode(chName);
        const rec = new Uint8Array(enc.length + 1 + 16);
        rec.set(enc, 0);
        const dv = new DataView(rec.buffer);
        dv.setInt32(enc.length + 1, 1, true);     // pixel type 1 = HALF (f16)
        dv.setUint8(enc.length + 5, 0);           // pLinear
        dv.setInt32(enc.length + 9, 1, true);     // xSampling = 1
        dv.setInt32(enc.length + 13, 1, true);    // ySampling = 1
        chParts.push(rec);
    }
    chParts.push(new Uint8Array([0])); // fin de chlist
    const chTotal = chParts.reduce((s, a) => s + a.length, 0);
    const chPayload = new Uint8Array(chTotal);
    let off = 0;
    for (const a of chParts) { chPayload.set(a, off); off += a.length; }
    pushAttr('channels', 'chlist', chPayload);

    // compression = NO_COMPRESSION (0)
    pushAttr('compression', 'compression', new Uint8Array([0]));

    // dataWindow & displayWindow : box2i (0, 0, w-1, h-1)
    const box = new ArrayBuffer(16);
    const bdv = new DataView(box);
    bdv.setInt32(0, 0, true);
    bdv.setInt32(4, 0, true);
    bdv.setInt32(8, w - 1, true);
    bdv.setInt32(12, h - 1, true);
    pushAttr('dataWindow', 'box2i', new Uint8Array(box));
    pushAttr('displayWindow', 'box2i', new Uint8Array(box));
    pushAttr('lineOrder', 'lineOrder', new Uint8Array([0])); // INCREASING_Y

    const f1 = new ArrayBuffer(4);
    new DataView(f1).setFloat32(0, 1.0, true);
    pushAttr('pixelAspectRatio', 'float', new Uint8Array(f1));
    const v2 = new ArrayBuffer(8);
    new DataView(v2).setFloat32(0, 0.0, true);
    new DataView(v2).setFloat32(4, 0.0, true);
    pushAttr('screenWindowCenter', 'v2f', new Uint8Array(v2));
    pushAttr('screenWindowWidth', 'float', new Uint8Array(f1));

    // Fin du header
    pushBytes([0]);

    const headerLen = chunks.reduce((s, a) => s + a.length, 0);
    const offsetTableBytes = h * 8;
    const scanlinePayloadSize = w * 3 * 2; // 3 canaux (B, G, R) en HALF (2 octets)
    const scanlineBlockSize = 8 + scanlinePayloadSize; // yCoord(4) + dataSize(4) + pixels

    let curOffset = headerLen + offsetTableBytes;
    for (let y = 0; y < h; y++) {
        pushU64(curOffset);
        curOffset += scanlineBlockSize;
    }

    for (let y = 0; y < h; y++) {
        const block = new ArrayBuffer(scanlineBlockSize);
        const dv = new DataView(block);
        dv.setInt32(0, y, true);
        dv.setInt32(4, scanlinePayloadSize, true);
        let bOff = 8;
        let gOff = 8 + w * 2;
        let rOff = 8 + w * 4;
        for (let x = 0; x < w; x++) {
            const p = (y * w + x) * 4;
            dv.setUint16(bOff, f32ToF16Bits(hdrFloat32[p + 2]), true);
            dv.setUint16(gOff, f32ToF16Bits(hdrFloat32[p + 1]), true);
            dv.setUint16(rOff, f32ToF16Bits(hdrFloat32[p]), true);
            bOff += 2;
            gOff += 2;
            rOff += 2;
        }
        chunks.push(new Uint8Array(block));
    }

    const totalLen = chunks.reduce((s, a) => s + a.length, 0);
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const c of chunks) {
        out.set(c, pos);
        pos += c.length;
    }
    return out;
}

// ── 2. Tri Assisté (Assisted Culling) & Collimateur AF ───────────────────────

/**
 * Analyse une image (RGBA) pour le Tri Assisté (Culling) et la détection du Collimateur AF :
 * - `sharpnessScore` : 0..100 (énergie Tenengrad Sobel sur la grille 5×5)
 * - `afPoint` : `{ x: 0..1, y: 0..1, energy }` (collimateur le plus net détecté)
 * - `exposureStatus` : `'underexposed' | 'overexposed' | 'balanced'`
 * - `cullingBadge` : `'sharp_pick' | 'ok' | 'soft_blur'`
 */
export function analyzePhotoCullingMetrics(rgba, width, height) {
    const w = width | 0;
    const h = height | 0;
    if (!rgba || w < 8 || h < 8) {
        return {
            sharpnessScore: 50,
            afPoint: { x: 0.5, y: 0.5, energy: 0 },
            exposureStatus: 'balanced',
            clippedHighlightPct: 0,
            clippedShadowPct: 0,
            cullingBadge: 'ok',
        };
    }

    const gridN = 7;
    const cellEnergy = new Float32Array(gridN * gridN);
    const cellCount = new Uint32Array(gridN * gridN);
    let clippedHi = 0;
    let clippedLo = 0;
    let sumLum = 0;
    let totalSamples = 0;

    const step = Math.max(1, Math.floor(Math.max(w, h) / 260));
    const lumAt = (x, y) => {
        const p = (y * w + x) * 4;
        return (0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2]) / 255;
    };

    for (let y = step; y < h - step; y += step) {
        const gyIdx = Math.min(gridN - 1, Math.floor((y / h) * gridN));
        for (let x = step; x < w - step; x += step) {
            const gxIdx = Math.min(gridN - 1, Math.floor((x / w) * gridN));
            const c = lumAt(x, y);
            const gx = lumAt(x + step, y) - lumAt(x - step, y);
            const gy = lumAt(x, y + step) - lumAt(x, y - step);
            const e = gx * gx + gy * gy;
            const cell = gyIdx * gridN + gxIdx;
            cellEnergy[cell] += e;
            cellCount[cell]++;

            if (c >= 0.985) clippedHi++;
            if (c <= 0.012) clippedLo++;
            sumLum += c;
            totalSamples++;
        }
    }

    let peakCellEnergy = -1;
    let bestCell = Math.floor((gridN * gridN) / 2);
    const energies = [];
    for (let i = 0; i < gridN * gridN; i++) {
        const avgE = cellCount[i] > 0 ? cellEnergy[i] / cellCount[i] : 0;
        energies.push(avgE);
        // Légère pondération centrale pour éviter qu'un cadre ou filigrane de bord ne vole le collimateur
        const cx = ((i % gridN) + 0.5) / gridN;
        const cy = (Math.floor(i / gridN) + 0.5) / gridN;
        const centerBias = 1.0 - 0.18 * Math.hypot(cx - 0.5, cy - 0.5);
        if (avgE * centerBias > peakCellEnergy) {
            peakCellEnergy = avgE * centerBias;
            bestCell = i;
        }
    }

    energies.sort((a, b) => b - a);
    // Moyenne des 4 cellules les plus nettes (le sujet net dans un portrait à f/1.4 n'occupe qu'une fraction du cadre !)
    const top4 = energies.slice(0, 4).reduce((s, v) => s + v, 0) / Math.max(1, Math.min(4, energies.length));
    const sharpnessScore = Math.round(Math.max(0, Math.min(100, Math.sqrt(top4) * 340)));

    const afX = Math.round((((bestCell % gridN) + 0.5) / gridN) * 1000) / 1000;
    const afY = Math.round(((Math.floor(bestCell / gridN) + 0.5) / gridN) * 1000) / 1000;

    const meanLum = totalSamples > 0 ? sumLum / totalSamples : 0.5;
    const clippedHighlightPct = totalSamples > 0 ? Math.round((clippedHi / totalSamples) * 1000) / 10 : 0;
    const clippedShadowPct = totalSamples > 0 ? Math.round((clippedLo / totalSamples) * 1000) / 10 : 0;
    const exposureStatus = (meanLum < 0.14 || clippedShadowPct > 42)
        ? 'underexposed'
        : ((meanLum > 0.84 || clippedHighlightPct > 22) ? 'overexposed' : 'balanced');

    const cullingBadge = sharpnessScore >= 62
        ? 'sharp_pick'
        : (sharpnessScore < 26 ? 'soft_blur' : 'ok');

    return {
        sharpnessScore,
        afPoint: { x: afX, y: afY, energy: Math.round(peakCellEnergy * 10000) / 10000 },
        exposureStatus,
        clippedHighlightPct,
        clippedShadowPct,
        cullingBadge,
    };
}

/**
 * Regroupe automatiquement les rafales (photos prises à moins de `maxDeltaSeconds` d'intervalle)
 * et désigne le cliché le plus net (`sharpnessScore`) comme chef de pile (`isBurstBest = true`).
 */
export function autoGroupBurstStacks(photos = [], { maxDeltaSeconds = 4 } = {}) {
    const withTime = photos.map((p, idx) => {
        const ts = Date.parse(p.capturedAt || p.createdAt || '') || (idx * 60000);
        return { photo: p, ts };
    }).sort((a, b) => a.ts - b.ts);

    const rawGroups = [];
    let current = [];
    for (const item of withTime) {
        if (!current.length) {
            current.push(item);
            continue;
        }
        const prev = current[current.length - 1];
        if (Math.abs(item.ts - prev.ts) <= maxDeltaSeconds * 1000) {
            current.push(item);
        } else {
            rawGroups.push(current);
            current = [item];
        }
    }
    if (current.length) rawGroups.push(current);

    let stackCounter = 1;
    const assignments = new Map();
    const stackList = [];
    for (const group of rawGroups) {
        const stackId = `burst-${stackCounter++}`;
        let best = group[0];
        for (const candidate of group) {
            if ((candidate.photo.sharpnessScore ?? 50) > (best.photo.sharpnessScore ?? 50)) {
                best = candidate;
            }
        }
        if (group.length >= 2) {
            for (const member of group) {
                assignments.set(member.photo.id, {
                    stackId,
                    stackSize: group.length,
                    isBurstBest: member.photo.id === best.photo.id,
                });
            }
        }
        stackList.push({
            stackId,
            photoIds: group.map((m) => m.photo.id),
            bestPhotoId: best.photo.id,
            stackSize: group.length,
        });
    }

    stackList.stackCount = rawGroups.filter((g) => g.length >= 2).length;
    stackList.groupedPhotoCount = assignments.size;
    stackList.assignments = assignments;
    return stackList;
}

// ── 3. Arborescence Hiérarchique des Dossiers Disque ─────────────────────────

export function extractParentDirNormalized(filePath = '') {
    if (!filePath || typeof filePath !== 'string') return '';
    if (filePath.startsWith('data:') || filePath.startsWith('blob:')) return '';
    const norm = filePath.replace(/\\/g, '/');
    const slash = norm.lastIndexOf('/');
    return slash > 0 ? norm.slice(0, slash) : '';
}

/**
 * Construit l'arborescence hiérarchique des dossiers disque réels présents dans le catalogue,
 * avec sous-dossiers `children`, compteurs récursifs (`totalCount` / `totalPhotos`) et fichiers manquants (`missingCount`).
 */
export function buildDiskFolderTree(photos = [], missingPathsSet = new Set()) {
    const nodeMap = new Map();
    let virtualCount = 0;

    const ensureNode = (dirPath) => {
        if (nodeMap.has(dirPath)) return nodeMap.get(dirPath);
        const parts = dirPath.split('/').filter(Boolean);
        const parentPath = parts.length > 1
            ? (dirPath.startsWith('/') ? '/' : '') + parts.slice(0, -1).join('/')
            : '';
        const node = {
            path: dirPath,
            name: parts[parts.length - 1] || dirPath,
            parentPath,
            depth: Math.max(0, parts.length - 1),
            directCount: 0,
            photoCount: 0,
            totalCount: 0,
            totalPhotos: 0,
            missingCount: 0,
            children: [],
        };
        nodeMap.set(dirPath, node);
        if (parentPath) {
            const pNode = ensureNode(parentPath);
            if (!pNode.children.some((c) => c.path === dirPath)) {
                pNode.children.push(node);
            }
        }
        return node;
    };

    for (const p of photos) {
        const fp = p.filePath || '';
        const dir = extractParentDirNormalized(fp);
        if (!dir) {
            virtualCount++;
            continue;
        }
        const leaf = ensureNode(dir);
        leaf.directCount++;
        leaf.photoCount++;
        const isMiss = missingPathsSet.has(fp) || Boolean(p.missingOnDisk);
        let cur = leaf;
        while (cur) {
            cur.totalCount++;
            cur.totalPhotos++;
            if (isMiss) cur.missingCount++;
            cur = cur.parentPath ? nodeMap.get(cur.parentPath) : null;
        }
    }

    const sortChildren = (arr) => {
        arr.sort((a, b) => a.name.localeCompare(b.name));
        for (const n of arr) sortChildren(n.children);
    };

    // Compacter les racines triviales à 1 seul enfant sans photo directe (ex: "E:" -> "E:/Photos" -> "E:/Photos/Mariage")
    let roots = Array.from(nodeMap.values()).filter((n) => !n.parentPath || !nodeMap.has(n.parentPath));
    sortChildren(roots);
    while (roots.length === 1 && roots[0].directCount === 0 && roots[0].children.length === 1) {
        roots = roots[0].children;
    }

    const folders = Array.from(nodeMap.values())
        .filter((f) => f.directCount > 0)
        .sort((a, b) => a.path.localeCompare(b.path));
    roots.folders = folders;
    roots.virtualCount = virtualCount;
    roots.totalMissing = roots.reduce((s, r) => s + r.missingCount, 0);
    return roots;
}

// ── 4. Renommage par Lots (F2) avec Gabarits ─────────────────────────────────

export const BATCH_RENAME_PRESETS = [
    { id: 'date_custom_seq', label: 'AAAAMMJJ_Texte_0001', template: '{date}_{custom}_{seq:4}' },
    { id: 'custom_seq', label: 'Texte_0001', template: '{custom}_{seq:4}' },
    { id: 'date_orig', label: 'AAAAMMJJ_NomOriginal', template: '{date}_{orig}' },
    { id: 'camera_date_seq', label: 'Boîtier_AAAAMMJJ_001', template: '{camera}_{date}_{seq:3}' },
    { id: 'shoot_iso_seq', label: 'Texte_ISO_0001', template: '{custom}_ISO{iso}_{seq:4}' },
];

function sanitizeFileToken(str = '') {
    return String(str || '')
        .trim()
        .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '-')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^[_.-]+|[_.-]+$/g, '');
}

const RAW_SIDECAR_EXTENSIONS = new Set([
    '.dng', '.cr2', '.cr3', '.arw', '.nef', '.raf', '.rw2', '.orf', '.pef', '.srw', '.rwl', '.iiq', '.3fr',
]);

/**
 * Génère le plan de renommage par lots sans collision (préservant l'extension d'origine + `.xmp`).
 */
export function formatBatchRenamePlan(photos = [], {
    template = '{date}_{custom}_{seq:4}',
    customText = 'Kaona',
    startSequence = 1,
    startNumber,
} = {}) {
    const usedNamesInDir = new Set();
    const startSeq = Math.max(1, parseInt(startNumber ?? startSequence, 10) || 1);

    // Recenser les fichiers RAW du lot par dossier + nom de base pour aligner l'aperçu
    // sur `moved_xmp_sidecar_path` (`IMG_1.xmp` appartient au RAW, le JPEG homonyme utilise `IMG_1.JPG.xmp`).
    const rawHomonyms = new Set();
    for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        const name = p.fileName || p.name || (p.filePath ? p.filePath.replace(/\\/g, '/').split('/').pop() : `Photo_${i + 1}.jpg`);
        const dIdx = name.lastIndexOf('.');
        const s = dIdx > 0 ? name.slice(0, dIdx) : name;
        const e = dIdx > 0 ? name.slice(dIdx).toLowerCase() : '';
        if (RAW_SIDECAR_EXTENSIONS.has(e)) {
            const dir = extractParentDirNormalized(p.filePath || '').toLowerCase();
            rawHomonyms.add(`${dir}::${s.toLowerCase()}`);
        }
    }

    return photos.map((photo, index) => {
        const oldName = photo.fileName || photo.name || (photo.filePath ? photo.filePath.replace(/\\/g, '/').split('/').pop() : `Photo_${index + 1}.jpg`);
        const dotIdx = oldName.lastIndexOf('.');
        const origStem = dotIdx > 0 ? oldName.slice(0, dotIdx) : oldName;
        const ext = dotIdx > 0 ? oldName.slice(dotIdx) : '';

        const d = photo.capturedAt ? new Date(photo.capturedAt) : new Date();
        const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
        const yyyy = String(validDate.getUTCFullYear());
        const mm = String(validDate.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(validDate.getUTCDate()).padStart(2, '0');
        const hh = String(validDate.getUTCHours()).padStart(2, '0');
        const mi = String(validDate.getUTCMinutes()).padStart(2, '0');
        const seqNum = startSeq + index;

        let stem = template
            .replace(/\{date\}/gi, `${yyyy}${mm}${dd}`)
            .replace(/\{year\}/gi, yyyy)
            .replace(/\{month\}/gi, mm)
            .replace(/\{day\}/gi, dd)
            .replace(/\{time\}/gi, `${hh}${mi}`)
            .replace(/\{orig\}/gi, sanitizeFileToken(origStem) || 'IMG')
            .replace(/\{custom\}/gi, sanitizeFileToken(customText) || 'Shoot')
            .replace(/\{camera\}/gi, sanitizeFileToken(photo.camera || photo.cameraModel || 'Cam'))
            .replace(/\{lens\}/gi, sanitizeFileToken(photo.lens || photo.lensModel || 'Lens'))
            .replace(/\{iso\}/gi, sanitizeFileToken(photo.iso || '100'))
            .replace(/\{focal\}/gi, sanitizeFileToken(photo.focalLength ? `${Math.round(Number(photo.focalLength))}mm` : '35mm'))
            .replace(/\{seq(?::?(\d+))?\}/gi, (_, digits) => String(seqNum).padStart(Math.min(8, Math.max(1, Number(digits) || 4)), '0'));

        stem = sanitizeFileToken(stem) || `IMG_${String(seqNum).padStart(4, '0')}`;
        const parentDir = extractParentDirNormalized(photo.filePath || '');
        const dirKey = parentDir.toLowerCase();
        let candidate = `${stem}${ext}`;
        let suffix = 2;
        while (usedNamesInDir.has(`${dirKey}::${candidate.toLowerCase()}`)) {
            candidate = `${stem}_${suffix++}${ext}`;
        }
        usedNamesInDir.add(`${dirKey}::${candidate.toLowerCase()}`);

        const finalStem = dotIdx > 0 ? candidate.slice(0, candidate.lastIndexOf('.')) : candidate;
        const isRaw = RAW_SIDECAR_EXTENSIONS.has(ext.toLowerCase());
        const hasRawSibling = !isRaw && rawHomonyms.has(`${dirKey}::${origStem.toLowerCase()}`);
        const existingSidecar = String(photo.xmpSidecarPath || photo.sidecarPath || '');
        const existingSidecarName = existingSidecar ? existingSidecar.replace(/\\/g, '/').split('/').pop().toLowerCase() : '';
        const usesFullForm = hasRawSibling || existingSidecarName === `${oldName.toLowerCase()}.xmp`;
        const oldSidecarPath = parentDir ? `${parentDir}/${usesFullForm ? oldName : origStem}.xmp` : '';
        const newSidecarPath = parentDir ? `${parentDir}/${usesFullForm ? candidate : finalStem}.xmp` : '';

        return {
            id: photo.id,
            photoId: photo.id,
            oldPath: photo.filePath || '',
            oldName,
            newName: candidate,
            newFileName: candidate,
            oldSidecarPath,
            newSidecarPath,
            hasDiskFile: Boolean(photo.filePath),
        };
    });
}

// ── 5. Modification de l'Heure de Capture (Fuseau / Synchro Boîtiers) ────────

/**
 * Décale l'horodatage de capture d'un lot de photos (`hoursOffset`, `minutesOffset`, `secondsOffset`)
 * ou recale la première photo sur `exactNewStartIso` en conservant les écarts relatifs exacts !
 */
export function shiftCaptureTimestamps(photos = [], {
    hoursOffset = 0,
    offsetHours,
    minutesOffset = 0,
    offsetMinutes,
    secondsOffset = 0,
    offsetSeconds,
    exactNewStartIso = '',
    targetIso = '',
} = {}) {
    if (!photos.length) return [];
    const h = Number(offsetHours ?? hoursOffset) || 0;
    const m = Number(offsetMinutes ?? minutesOffset) || 0;
    const s = Number(offsetSeconds ?? secondsOffset) || 0;
    let deltaMs = (h * 3600 + m * 60 + s) * 1000;

    const isoOverride = exactNewStartIso || targetIso;
    if (isoOverride) {
        const targetStart = Date.parse(isoOverride);
        const firstOrig = Date.parse(photos[0].capturedAt || '') || Date.now();
        if (!Number.isNaN(targetStart)) {
            deltaMs = targetStart - firstOrig;
        }
    }

    return photos.map((p) => {
        const origMs = Date.parse(p.capturedAt || '') || Date.now();
        const nextIso = new Date(origMs + deltaMs).toISOString();
        return {
            id: p.id,
            photoId: p.id,
            oldCapturedAt: p.capturedAt || new Date(origMs).toISOString(),
            newCapturedAt: nextIso,
            deltaMs,
        };
    });
}

// ── 6. Égalisation des Expositions Totales (« Match Total Exposures ») ───────

/**
 * Calcule le réglage `exposure` exact de chaque photo cible afin d'égaliser sa luminosité totale
 * avec la photo de référence active (`refPhoto`), selon la loi réciproque EXIF ISO / Vitesse / Ouverture
 * (ou la luminance moyenne observée si les métadonnées EXIF sont absentes).
 */
export function computeMatchTotalExposures(refPhoto, targetPhotos = []) {
    if (!refPhoto) return [];
    const refBaseExp = Number(
        refPhoto.exposureAdjust
        ?? refPhoto.developSettings?.exposure
        ?? refPhoto.develop?.exposure
        ?? refPhoto.settings?.exposure
        ?? 0
    );
    const refLv = computeExposureLightValue(refPhoto);
    const refMeanLum = Number(refPhoto.meanLuminance) || 0.18;

    return targetPhotos
        .filter((p) => p && p.id !== refPhoto.id)
        .map((target) => {
            const tgtLv = computeExposureLightValue(target);
            let evCorrection = 0;
            let method = 'exif_ev';

            if (refLv !== null && tgtLv !== null) {
                // computeExposureLightValue = log2((t * ISO/100) / N^2) : plus il est grand, plus le cliché cible a reçu de lumière !
                // Ex. ISO 200 vs ISO 100 -> tgtLv = refLv + 1 -> evCorrection = -1.0 EV pour égaliser.
                evCorrection = refLv - tgtLv;
            } else {
                method = 'luminance_match';
                const tgtLum = Math.max(0.01, Number(target.meanLuminance) || 0.18);
                evCorrection = Math.log2(Math.max(0.01, refMeanLum) / tgtLum);
            }

            const oldExposure = Number(target.developSettings?.exposure ?? target.develop?.exposure ?? target.settings?.exposure ?? 0);
            const newExposure = Math.round(Math.max(-4.0, Math.min(4.0, refBaseExp + evCorrection)) * 100) / 100;
            return {
                id: target.id,
                photoId: target.id,
                oldExposure,
                newExposure,
                recommendedExposureEv: newExposure,
                recommendedExposureSlider: newExposure,
                deltaEv: Math.round((newExposure - oldExposure) * 100) / 100,
                method,
            };
        });
}
