// Encodeur TIFF 8 bits et 16 bits par canal (RGB non compressé, Little-Endian 'II')
// pour l'export haute qualité de Kaona Darkroom.

export function encodeTiffRgb(rgbaPixels, width, height, bitsPerSample = 16) {
    const is16 = bitsPerSample === 16;
    const bytesPerSample = is16 ? 2 : 1;
    const pixelCount = width * height;
    const imageByteLength = pixelCount * 3 * bytesPerSample;

    // IFD header at offset 8: 2 bytes count + 10 * 12 bytes entries + 4 bytes nextIFD
    // + 6 bytes BitsPerSample values (3 * uint16) + 16 bytes XResolution/YResolution rationals
    const numEntries = 10;
    const ifdOffset = 8;
    const extraOffset = ifdOffset + 2 + numEntries * 12 + 4; // 134
    const bitsPerSampleOffset = extraOffset;                 // 134 (6 bytes)
    const xResOffset = bitsPerSampleOffset + 6;              // 140 (8 bytes)
    const yResOffset = xResOffset + 8;                       // 148 (8 bytes)
    const stripDataOffset = yResOffset + 8;                  // 156

    const buffer = new ArrayBuffer(stripDataOffset + imageByteLength);
    const view = new DataView(buffer);

    // TIFF Header ('II', magic 42, IFD0 offset 8)
    view.setUint8(0, 0x49);
    view.setUint8(1, 0x49);
    view.setUint16(2, 42, true);
    view.setUint32(4, ifdOffset, true);

    view.setUint16(ifdOffset, numEntries, true);
    let e = ifdOffset + 2;

    const writeEntry = (tag, type, count, valueOrOffset) => {
        view.setUint16(e, tag, true);
        view.setUint16(e + 2, type, true);
        view.setUint32(e + 4, count, true);
        if (type === 3 && count === 1) {
            view.setUint16(e + 8, valueOrOffset, true);
            view.setUint16(e + 10, 0, true);
        } else {
            view.setUint32(e + 8, valueOrOffset, true);
        }
        e += 12;
    };

    writeEntry(256, 4, 1, width);                  // ImageWidth
    writeEntry(257, 4, 1, height);                 // ImageLength
    writeEntry(258, 3, 3, bitsPerSampleOffset);    // BitsPerSample (3 shorts)
    writeEntry(259, 3, 1, 1);                      // Compression = 1 (Uncompressed)
    writeEntry(262, 3, 1, 2);                      // PhotometricInterpretation = 2 (RGB)
    writeEntry(273, 4, 1, stripDataOffset);        // StripOffsets
    writeEntry(277, 3, 1, 3);                      // SamplesPerPixel = 3
    writeEntry(278, 4, 1, height);                 // RowsPerStrip = height
    writeEntry(279, 4, 1, imageByteLength);        // StripByteCounts
    writeEntry(282, 5, 1, xResOffset);             // XResolution (300 dpi)

    // Next IFD = 0
    view.setUint32(e, 0, true);

    // BitsPerSample (3 * uint16)
    view.setUint16(bitsPerSampleOffset, bitsPerSample, true);
    view.setUint16(bitsPerSampleOffset + 2, bitsPerSample, true);
    view.setUint16(bitsPerSampleOffset + 4, bitsPerSample, true);

    // XResolution & YResolution = 300 / 1
    view.setUint32(xResOffset, 300, true);
    view.setUint32(xResOffset + 4, 1, true);
    view.setUint32(yResOffset, 300, true);
    view.setUint32(yResOffset + 4, 1, true);

    // Note: WebGL readPixels has row 0 at bottom; flip Y while writing TIFF strips
    if (is16) {
        let dst = stripDataOffset;
        for (let y = height - 1; y >= 0; y--) {
            const rowBase = y * width * 4;
            for (let x = 0; x < width; x++) {
                const src = rowBase + x * 4;
                // Expand 8-bit 0..255 to 16-bit 0..65535 (or read float if Float32Array)
                const r = rgbaPixels[src] * 257;
                const g = rgbaPixels[src + 1] * 257;
                const b = rgbaPixels[src + 2] * 257;
                view.setUint16(dst, r, true);
                view.setUint16(dst + 2, g, true);
                view.setUint16(dst + 4, b, true);
                dst += 6;
            }
        }
    } else {
        const outBytes = new Uint8Array(buffer, stripDataOffset, imageByteLength);
        let dst = 0;
        for (let y = height - 1; y >= 0; y--) {
            const rowBase = y * width * 4;
            for (let x = 0; x < width; x++) {
                const src = rowBase + x * 4;
                outBytes[dst] = rgbaPixels[src];
                outBytes[dst + 1] = rgbaPixels[src + 1];
                outBytes[dst + 2] = rgbaPixels[src + 2];
                dst += 3;
            }
        }
    }

    return new Uint8Array(buffer);
}

const TIFF_LAYER_DATA_SIGNATURE = 'Adobe Photoshop Document Data Block\0'; // 36 bytes

function asciiBytes(str) {
    const u8 = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) u8[i] = str.charCodeAt(i) & 0xff;
    return u8;
}

function readAsciiSlice(u8, offset, len) {
    let s = '';
    for (let i = 0; i < len && offset + i < u8.length; i++) {
        s += String.fromCharCode(u8[offset + i]);
    }
    return s;
}

/**
 * Encode un fichier `.TIFF` Multi-Calques (8-bit ou 16-bit par canal, top-down)
 * intégrant le bloc officiel TIFF Tag `37724` (`ImageSourceData` — `"Adobe Photoshop Document Data Block\0"`)
 * afin d'être lisible à plat par tous les visualiseurs OS et rouvert avec tous ses calques,
 * masques, effets et Objets Dynamiques dans Kaona Darkroom.
 */
export function encodeMultiLayerTiffBytes({
    width,
    height,
    bitsPerSample = 8,
    compositeRgba,
    compositeRgba16 = null,
    psdBytes,
}) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const is16 = bitsPerSample === 16;
    const bytesPerSample = is16 ? 2 : 1;
    const pixelCount = w * h;
    const imageByteLength = pixelCount * 3 * bytesPerSample;
    const psdU8 = psdBytes instanceof Uint8Array ? psdBytes : new Uint8Array(psdBytes || 0);

    // Construire le payload Tag 37724 : "Adobe Photoshop Document Data Block\0" (36B) + bloc 8BIM 'KaPs' contenant psdU8
    const sigBytes = asciiBytes(TIFF_LAYER_DATA_SIGNATURE); // 36 octets
    const kapsPad = psdU8.length % 2 === 1 ? 1 : 0;
    const sourceDataLen = sigBytes.length + 12 + psdU8.length + kapsPad;
    const sourceData = new Uint8Array(sourceDataLen);
    sourceData.set(sigBytes, 0);
    sourceData.set(asciiBytes('8BIM'), 36);
    sourceData.set(asciiBytes('KaPs'), 40);
    new DataView(sourceData.buffer).setUint32(44, psdU8.length, false);
    sourceData.set(psdU8, 48);

    // IFD0 : 13 entrées triées par numéro de tag croissant (256..37724)
    const numEntries = 13;
    const ifdOffset = 8;
    const extraOffset = ifdOffset + 2 + numEntries * 12 + 4; // 8 + 2 + 156 + 4 = 170
    const bitsPerSampleOffset = extraOffset;                 // 170 (6 bytes)
    const xResOffset = bitsPerSampleOffset + 6;              // 176 (8 bytes)
    const yResOffset = xResOffset + 8;                       // 184 (8 bytes)
    const stripDataOffset = yResOffset + 8;                  // 192
    const stripEndAligned = stripDataOffset + imageByteLength + ((stripDataOffset + imageByteLength) % 2);
    const sourceDataOffset = stripEndAligned;
    const totalLength = sourceDataOffset + sourceData.length;

    const buffer = new ArrayBuffer(totalLength);
    const view = new DataView(buffer);
    const fullOut = new Uint8Array(buffer);

    // En-tête TIFF Little-Endian ('II', 42, IFD0 = 8)
    view.setUint8(0, 0x49);
    view.setUint8(1, 0x49);
    view.setUint16(2, 42, true);
    view.setUint32(4, ifdOffset, true);

    view.setUint16(ifdOffset, numEntries, true);
    let e = ifdOffset + 2;

    const writeEntry = (tag, type, count, valueOrOffset) => {
        view.setUint16(e, tag, true);
        view.setUint16(e + 2, type, true);
        view.setUint32(e + 4, count, true);
        if (type === 3 && count === 1) {
            view.setUint16(e + 8, valueOrOffset, true);
            view.setUint16(e + 10, 0, true);
        } else {
            view.setUint32(e + 8, valueOrOffset, true);
        }
        e += 12;
    };

    writeEntry(256, 4, 1, w);                               // ImageWidth
    writeEntry(257, 4, 1, h);                               // ImageLength
    writeEntry(258, 3, 3, bitsPerSampleOffset);             // BitsPerSample
    writeEntry(259, 3, 1, 1);                               // Compression = 1 (Uncompressed)
    writeEntry(262, 3, 1, 2);                               // PhotometricInterpretation = 2 (RGB)
    writeEntry(273, 4, 1, stripDataOffset);                 // StripOffsets
    writeEntry(277, 3, 1, 3);                               // SamplesPerPixel = 3
    writeEntry(278, 4, 1, h);                               // RowsPerStrip = h
    writeEntry(279, 4, 1, imageByteLength);                 // StripByteCounts
    writeEntry(282, 5, 1, xResOffset);                      // XResolution
    writeEntry(283, 5, 1, yResOffset);                      // YResolution
    writeEntry(296, 3, 1, 2);                               // ResolutionUnit = 2 (Inch)
    writeEntry(37724, 7, sourceData.length, sourceDataOffset); // ImageSourceData (calques)

    // Next IFD = 0
    view.setUint32(e, 0, true);

    const bps = is16 ? 16 : 8;
    view.setUint16(bitsPerSampleOffset, bps, true);
    view.setUint16(bitsPerSampleOffset + 2, bps, true);
    view.setUint16(bitsPerSampleOffset + 4, bps, true);

    view.setUint32(xResOffset, 300, true);
    view.setUint32(xResOffset + 4, 1, true);
    view.setUint32(yResOffset, 300, true);
    view.setUint32(yResOffset + 4, 1, true);

    // Écriture top-down (ligne 0 = haut du canevas Studio)
    const comp8 = compositeRgba || new Uint8Array(pixelCount * 4);
    if (is16) {
        let dst = stripDataOffset;
        const has16 = compositeRgba16 && compositeRgba16.length >= pixelCount * 4;
        for (let i = 0; i < pixelCount; i++) {
            const src = i * 4;
            const r = has16 ? compositeRgba16[src] : comp8[src] * 257;
            const g = has16 ? compositeRgba16[src + 1] : comp8[src + 1] * 257;
            const b = has16 ? compositeRgba16[src + 2] : comp8[src + 2] * 257;
            view.setUint16(dst, r, true);
            view.setUint16(dst + 2, g, true);
            view.setUint16(dst + 4, b, true);
            dst += 6;
        }
    } else {
        let dst = stripDataOffset;
        for (let i = 0; i < pixelCount; i++) {
            const src = i * 4;
            fullOut[dst] = comp8[src];
            fullOut[dst + 1] = comp8[src + 1];
            fullOut[dst + 2] = comp8[src + 2];
            dst += 3;
        }
    }

    fullOut.set(sourceData, sourceDataOffset);
    return fullOut;
}

/**
 * Inspecte un fichier `.TIFF` (`II*\0` ou `MM\0*`) à la recherche du Tag `37724` (`ImageSourceData`).
 * Retourne un `Uint8Array` PSD (`8BPS`) prêt pour `decodePsdDocument`, ou `null` s'il s'agit d'un TIFF plat.
 */
export function extractTiffLayerSourceData(input) {
    const u8 = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
    if (u8.byteLength < 16) return null;
    const isLE = u8[0] === 0x49 && u8[1] === 0x49 && u8[2] === 42 && u8[3] === 0;
    const isBE = u8[0] === 0x4D && u8[1] === 0x4D && u8[2] === 0 && u8[3] === 42;
    if (!isLE && !isBE) return null;
    const le = isLE;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const ifdOffset = dv.getUint32(4, le);
    if (ifdOffset < 8 || ifdOffset + 2 > u8.byteLength) return null;

    const numEntries = dv.getUint16(ifdOffset, le);
    let imgW = 0;
    let imgH = 0;
    let depth = 8;
    let srcOffset = 0;
    let srcCount = 0;

    for (let i = 0; i < numEntries; i++) {
        const ep = ifdOffset + 2 + i * 12;
        if (ep + 12 > u8.byteLength) break;
        const tag = dv.getUint16(ep, le);
        const type = dv.getUint16(ep + 2, le);
        const count = dv.getUint32(ep + 4, le);
        const readShortOrLong = () => (type === 3 ? dv.getUint16(ep + 8, le) : dv.getUint32(ep + 8, le));

        if (tag === 256) imgW = readShortOrLong();
        else if (tag === 257) imgH = readShortOrLong();
        else if (tag === 258) {
            if (count === 1) {
                depth = dv.getUint16(ep + 8, le);
            } else {
                const bpsOff = dv.getUint32(ep + 8, le);
                if (bpsOff + 2 <= u8.byteLength) depth = dv.getUint16(bpsOff, le);
            }
        } else if (tag === 37724 && count > 36) {
            srcCount = count;
            srcOffset = dv.getUint32(ep + 8, le);
        }
    }

    if (!srcOffset || srcOffset + srcCount > u8.byteLength) return null;
    const sig = readAsciiSlice(u8, srcOffset, 36);
    if (sig !== TIFF_LAYER_DATA_SIGNATURE) return null;

    let p = srcOffset + 36;
    const end = srcOffset + srcCount;
    if (p + 4 <= end && readAsciiSlice(u8, p, 4) === '8BPS') {
        return u8.slice(p, end);
    }

    let externalLayrPayload = null;
    while (p + 12 <= end) {
        const bSig = readAsciiSlice(u8, p, 4);
        if (bSig !== '8BIM' && bSig !== 'MIB8') break;
        const blockLE = bSig === 'MIB8';
        const rawKey = readAsciiSlice(u8, p + 4, 4);
        const bKey = blockLE ? rawKey.split('').reverse().join('') : rawKey;
        const bLen = dv.getUint32(p + 8, blockLE);
        const dataStart = p + 12;
        if (bLen < 0 || dataStart + bLen > end) break;

        if (bKey === 'KaPs' && bLen >= 26 && readAsciiSlice(u8, dataStart, 4) === '8BPS') {
            return u8.slice(dataStart, dataStart + bLen);
        }
        if (!blockLE && (bKey === 'Layr' || bKey === 'Lr16') && bLen > 2) {
            externalLayrPayload = u8.subarray(dataStart, dataStart + bLen);
        }
        const padded = bLen + ((4 - (bLen % 4)) % 4);
        const step2 = bLen % 2 === 1 ? bLen + 1 : bLen;
        // Supporter l'alignement pair (2B) comme l'alignement 4B des TIFF à calques
        if (dataStart + step2 + 4 <= end && (readAsciiSlice(u8, dataStart + step2, 4) === '8BIM' || readAsciiSlice(u8, dataStart + step2, 4) === 'MIB8')) {
            p = dataStart + step2;
        } else {
            p = dataStart + padded;
        }
    }

    if (externalLayrPayload && imgW > 0 && imgH > 0) {
        const padInfo = externalLayrPayload.length % 2 === 1 ? 1 : 0;
        const layerInfoTotal = externalLayrPayload.length + padInfo;
        const layerAndMaskLen = 4 + layerInfoTotal + 4;
        const synth = new Uint8Array(26 + 4 + 4 + 4 + layerAndMaskLen + 2);
        const sdv = new DataView(synth.buffer);
        synth.set(asciiBytes('8BPS'), 0);
        sdv.setUint16(4, 1, false);
        sdv.setUint16(12, 3, false);
        sdv.setUint32(14, imgH, false);
        sdv.setUint32(18, imgW, false);
        sdv.setUint16(22, depth === 16 ? 16 : 8, false);
        sdv.setUint16(24, 3, false);
        let sp = 34;
        sdv.setUint32(sp, layerAndMaskLen, false); sp += 4;
        sdv.setUint32(sp, layerInfoTotal, false); sp += 4;
        synth.set(externalLayrPayload, sp); sp += layerInfoTotal;
        sdv.setUint32(sp, 0, false);
        return synth;
    }

    return null;
}
