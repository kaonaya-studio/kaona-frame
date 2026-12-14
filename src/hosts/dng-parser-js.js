// Analyseur binaire TIFF / DNG / EXIF côté JavaScript (reprend l'algorithme exact de
// `outils-dng/verifier-dng.py` pour lire le SubIFD 0 via le tag 330
// et la vraie compression RAW dans le tag 259, ainsi que l'extraction de l'aperçu
// JPEG intégré dans IFD0 / SubIFD).

import { parseCanonCr3PreviewAndExif } from '../services/develop-pro-modules.js';

export const DNG_COMPRESSION_LABELS = {
    1: 'Non compressé (1)',
    7: 'JPEG sans perte (7)',
    8: 'Deflate (8)',
    34892: 'JPEG Lossy DNG (34892)',
    52546: 'JPEG XL — DNG 1.7 (52546)',
};

export function inspectDngAndExtractPreview(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    if (view.byteLength < 16) return null;

    const b0 = view.getUint8(0);
    const b1 = view.getUint8(1);
    let littleEndian;
    if (b0 === 0x49 && b1 === 0x49) littleEndian = true;       // 'II'
    else if (b0 === 0x4d && b1 === 0x4d) littleEndian = false; // 'MM'
    else {
        const cr3 = parseCanonCr3PreviewAndExif(new Uint8Array(arrayBuffer));
        if (cr3) {
            return {
                isTiffOrDng: false,
                isCr3: true,
                dngCompression: 0,
                dngCompressionLabel: 'Canon CR3 (ISO-BMFF)',
                width: cr3.width,
                height: cr3.height,
                cameraMake: cr3.cameraMake,
                cameraModel: cr3.cameraModel,
                lensModel: '',
                focalLength: cr3.focalLength,
                aperture: cr3.aperture,
                shutterSpeed: '',
                iso: cr3.iso,
                previewJpegBytes: cr3.previewJpegBytes,
            };
        }
        return null;
    }

    const magic = view.getUint16(2, littleEndian);
    if (magic !== 42) return null;

    const u16 = (off) => (off + 2 <= view.byteLength ? view.getUint16(off, littleEndian) : 0);
    const u32 = (off) => (off + 4 <= view.byteLength ? view.getUint32(off, littleEndian) : 0);

    const readAscii = (off, count) => {
        if (off <= 0 || off + count > view.byteLength) return '';
        let s = '';
        for (let i = 0; i < count; i++) {
            const c = view.getUint8(off + i);
            if (c === 0) break;
            s += String.fromCharCode(c);
        }
        return s.trim();
    };

    const readRational = (off) => {
        if (off <= 0 || off + 8 > view.byteLength) return null;
        const num = u32(off);
        const den = u32(off + 4);
        return den > 0 ? num / den : null;
    };

    const readIfd = (offset) => {
        if (offset <= 0 || offset + 2 > view.byteLength) return {};
        const count = u16(offset);
        if (count > 512 || offset + 2 + count * 12 > view.byteLength) return {};
        const tags = {};
        for (let i = 0; i < count; i++) {
            const e = offset + 2 + i * 12;
            const tag = u16(e);
            const typ = u16(e + 2);
            const cnt = u32(e + 4);
            const valOffset = e + 8;
            tags[tag] = { typ, cnt, valOffset, rawU16: u16(valOffset), rawU32: u32(valOffset) };
        }
        return tags;
    };

    const ifd0Offset = u32(4);
    const ifd0 = readIfd(ifd0Offset);

    let dngCompression = null;
    let dngCompressionLabel = '';
    let width = ifd0[256]?.rawU32 || ifd0[256]?.rawU16 || 0;
    let height = ifd0[257]?.rawU32 || ifd0[257]?.rawU16 || 0;

    const cameraMake = ifd0[271] ? readAscii(ifd0[271].cnt <= 4 ? ifd0[271].valOffset : ifd0[271].rawU32, ifd0[271].cnt) : '';
    const cameraModel = ifd0[272] ? readAscii(ifd0[272].cnt <= 4 ? ifd0[272].valOffset : ifd0[272].rawU32, ifd0[272].cnt) : '';

    // Tag 330: SubIFDs (verifier-dng.py logic)
    if (ifd0[330]) {
        const subTag = ifd0[330];
        let sub0Offset = 0;
        if (subTag.cnt === 1) {
            sub0Offset = subTag.rawU32;
        } else if (subTag.rawU32 + 4 <= view.byteLength) {
            sub0Offset = u32(subTag.rawU32);
        }
        if (sub0Offset > 0) {
            const sub0 = readIfd(sub0Offset);
            if (sub0[259]) {
                dngCompression = sub0[259].rawU16;
                dngCompressionLabel = DNG_COMPRESSION_LABELS[dngCompression] || `Code ${dngCompression}`;
            }
            const sw = sub0[256]?.rawU32 || sub0[256]?.rawU16 || 0;
            const sh = sub0[257]?.rawU32 || sub0[257]?.rawU16 || 0;
            if (sw > width) width = sw;
            if (sh > height) height = sh;
        }
    }

    // Tag 34665: ExifIFD
    let iso = null;
    let aperture = null;
    let focalLength = null;
    let shutterSpeed = '';
    let lensModel = '';

    if (ifd0[34665]) {
        const exifIfd = readIfd(ifd0[34665].rawU32);
        if (exifIfd[34855]) {
            iso = exifIfd[34855].rawU16 || exifIfd[34855].rawU32;
        }
        if (exifIfd[33437]) {
            const fn = readRational(exifIfd[33437].rawU32);
            if (fn) aperture = Math.round(fn * 10) / 10;
        }
        if (exifIfd[37386]) {
            const fl = readRational(exifIfd[37386].rawU32);
            if (fl) focalLength = Math.round(fl * 10) / 10;
        }
        if (exifIfd[33434]) {
            const exp = readRational(exifIfd[33434].rawU32);
            if (exp) {
                shutterSpeed = exp >= 1 ? `${exp.toFixed(1)} s` : `1/${Math.round(1 / exp)} s`;
            }
        }
        if (exifIfd[42036]) {
            lensModel = readAscii(exifIfd[42036].rawU32, exifIfd[42036].cnt);
        }
    }

    // Search for the largest embedded JPEG stream (SOI FF D8 FF .. EOI FF D9) across IFD0 and all SubIFDs
    const bytes = new Uint8Array(arrayBuffer);
    let bestStart = -1;
    let bestLen = 0;

    const considerIfdJpeg = (ifd) => {
        for (const [offTag, lenTag] of [[273, 279], [513, 514]]) {
            if (ifd[offTag] && ifd[lenTag]) {
                const off = ifd[offTag].cnt === 1 ? ifd[offTag].rawU32 : u32(ifd[offTag].rawU32);
                const len = ifd[lenTag].cnt === 1 ? ifd[lenTag].rawU32 : u32(ifd[lenTag].rawU32);
                if (off > 0 && len > 256 && off + len <= bytes.length && bytes[off] === 0xff && bytes[off + 1] === 0xd8) {
                    if (len > bestLen) {
                        bestStart = off;
                        bestLen = len;
                    }
                }
            }
        }
    };

    considerIfdJpeg(ifd0);
    if (ifd0[330]) {
        const subTag = ifd0[330];
        if (subTag.cnt === 1) {
            considerIfdJpeg(readIfd(subTag.rawU32));
        } else {
            for (let i = 0; i < Math.min(subTag.cnt, 8); i++) {
                const soff = u32(subTag.rawU32 + i * 4);
                if (soff > 0) considerIfdJpeg(readIfd(soff));
            }
        }
    }

    return {
        isTiffOrDng: true,
        dngCompression,
        dngCompressionLabel,
        width,
        height,
        cameraMake,
        cameraModel,
        lensModel,
        focalLength,
        aperture,
        shutterSpeed,
        iso,
        previewJpegBytes: bestStart >= 0 ? bytes.subarray(bestStart, bestStart + bestLen) : null,
    };
}
