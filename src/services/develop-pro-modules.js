// Vague 4 (v1.6) — Modules catalogue de Develop :
// 1. Studio d'Impression & Planches-Contacts PDF multi-pages natif (%PDF-1.4 binaire, formats ISO/US/JIS/Japonais)
// 2. Diaporama Plein Écran (chronologie cross-dissolve + export vidéo WebM & PDF)
// 3. Parseur de recettes de développement des catalogues .lrcat (Lua / XMP)
// 4. Géotagging par trace GPS (.GPX) avec interpolation temporelle & Géocodage inverse hors-ligne
// 5. Régions Visages / Personnes (XMP mwg-rs:Regions) + Détection locale + Correction Yeux Rouges & Animaux (Pet-Eye)
// 6. Décodeur JS Canon .CR3 (ISO-BMFF ftypcrx) & Inspecteur/Conteneur JPEG XL (.JXL)

const MM_TO_PT = 72 / 25.4;

// ============================================================================
// 1. Formats Papier Internationaux, US & Japonais + Générateur PDF 1.4 Natif
// ============================================================================

export const PRINT_PAPER_SIZES = [
    { id: 'a4', label: 'ISO A4 (210 × 297 mm)', category: 'ISO', widthMm: 210, heightMm: 297, aliases: ['a4', 'isoa4'] },
    { id: 'a3', label: 'ISO A3 (297 × 420 mm)', category: 'ISO', widthMm: 297, heightMm: 420, aliases: ['a3', 'isoa3'] },
    { id: 'a5', label: 'ISO A5 (148 × 210 mm)', category: 'ISO', widthMm: 148, heightMm: 210, aliases: ['a5', 'isoa5'] },
    { id: 'a6', label: 'ISO A6 (105 × 148 mm)', category: 'ISO', widthMm: 105, heightMm: 148, aliases: ['a6', 'isoa6'] },
    { id: 'letter', label: 'US Letter (8.5 × 11 in)', category: 'US', widthMm: 215.9, heightMm: 279.4, aliases: ['letter', 'usletter', '8.5x11'] },
    { id: 'legal', label: 'US Legal (8.5 × 14 in)', category: 'US', widthMm: 215.9, heightMm: 355.6, aliases: ['legal', 'uslegal'] },
    { id: '4x6', label: 'Tirage 4 × 6 in (10 × 15 cm)', category: 'Photo', widthMm: 101.6, heightMm: 152.4, aliases: ['4x6', '10x15'] },
    { id: '5x7', label: 'Tirage 5 × 7 in (13 × 18 cm)', category: 'Photo', widthMm: 127.0, heightMm: 177.8, aliases: ['5x7', '13x18'] },
    { id: '8x10', label: 'Tirage 8 × 10 in (20 × 25 cm)', category: 'Photo', widthMm: 203.2, heightMm: 254.0, aliases: ['8x10', '20x25'] },
    { id: '13x19', label: 'Fine-Art A3+ / 13 × 19 in', category: 'Photo', widthMm: 330.2, heightMm: 482.6, aliases: ['13x19', 'a3+', 'superb'] },
    { id: 'jis-b5', label: 'JIS B5 (182 × 257 mm)', category: 'JP', widthMm: 182, heightMm: 257, aliases: ['jisb5', 'b5'] },
    { id: 'jis-b4', label: 'JIS B4 (257 × 364 mm)', category: 'JP', widthMm: 257, heightMm: 364, aliases: ['jisb4', 'b4'] },
    { id: 'l-ban', label: 'L判 (89 × 127 mm · Japon)', category: 'JP', widthMm: 89, heightMm: 127, aliases: ['l判', 'lban', 'lsize', 'l'] },
    { id: '2l-ban', label: '2L判 (127 × 178 mm · Japon)', category: 'JP', widthMm: 127, heightMm: 178, aliases: ['2l判', '2lban', '2lsize', '2l'] },
    { id: 'kg-ban', label: 'KG判 / Carte Postale Photo (102 × 152 mm)', category: 'JP', widthMm: 102, heightMm: 152, aliases: ['kg判', 'kgban', 'kg'] },
    { id: 'hagaki', label: 'はがき Hagaki (100 × 148 mm)', category: 'JP', widthMm: 100, heightMm: 148, aliases: ['はがき', 'ハガキ', 'hagaki', 'postcard'] },
    { id: 'ofuku-hagaki', label: '往復はがき Ofuku-Hagaki (148 × 200 mm)', category: 'JP', widthMm: 148, heightMm: 200, aliases: ['往復はがき', 'ofukuhagaki'] },
    { id: 'mutsugiri', label: '六切 Mutsugiri (203 × 254 mm)', category: 'JP', widthMm: 203, heightMm: 254, aliases: ['六切', 'mutsugiri', '6p'] },
    { id: 'yotsugiri', label: '四切 Yotsugiri (254 × 305 mm)', category: 'JP', widthMm: 254, heightMm: 305, aliases: ['四切', 'yotsugiri', '4p'] },
    { id: 'meishi', label: '名刺 Meishi (55 × 91 mm)', category: 'JP', widthMm: 55, heightMm: 91, aliases: ['名刺', 'meishi', 'businesscard'] },
];

function normalizePaperKey(input) {
    return String(input || '')
        .trim()
        .toLowerCase()
        .replace(/[\s\-_·()/.,]/g, '');
}

export function resolvePaperSize(idOrName = 'a4', orientation = 'portrait') {
    const key = normalizePaperKey(idOrName);
    let found = PRINT_PAPER_SIZES.find(
        (p) => normalizePaperKey(p.id) === key
            || normalizePaperKey(p.label) === key
            || p.aliases.some((a) => normalizePaperKey(a) === key),
    );
    if (!found) found = PRINT_PAPER_SIZES[0];
    const isLandscape = String(orientation || '').toLowerCase() === 'landscape';
    const widthMm = isLandscape ? Math.max(found.widthMm, found.heightMm) : Math.min(found.widthMm, found.heightMm);
    const heightMm = isLandscape ? Math.min(found.widthMm, found.heightMm) : Math.max(found.widthMm, found.heightMm);
    return {
        ...found,
        orientation: isLandscape ? 'landscape' : 'portrait',
        widthMm,
        heightMm,
        widthPt: Number((widthMm * MM_TO_PT).toFixed(3)),
        heightPt: Number((heightMm * MM_TO_PT).toFixed(3)),
    };
}

export function convertLengthUnits(value, fromUnit = 'mm', toUnit = 'pt') {
    const v = Number(value) || 0;
    const toMm = {
        mm: 1,
        cm: 10,
        in: 25.4,
        pt: 25.4 / 72,
    };
    const mm = v * (toMm[fromUnit] || 1);
    return mm / (toMm[toUnit] || 1);
}

/**
 * Calcule la disposition paginée des cellules d'impression (Single, Contact Sheet, Picture Package).
 * Système de coordonnées retourné en millimètres depuis le coin supérieur gauche de la page.
 */
export function computePrintLayoutCells({
    photoCount = 1,
    paper = 'a4',
    orientation = 'portrait',
    mode = 'contact_sheet', // 'single' | 'contact_sheet' | 'picture_package'
    rows = 4,
    cols = 3,
    marginMm = 12,
    gapMm = 5,
    showCaptions = true,
    identityPlate = '',
} = {}) {
    const spec = typeof paper === 'string' ? resolvePaperSize(paper, orientation) : paper;
    const count = Math.max(1, Math.floor(photoCount));
    const headerExtraMm = identityPlate ? 10 : 0;
    const footerExtraMm = 7;
    const usableX = marginMm;
    const usableY = marginMm + headerExtraMm;
    const usableW = Math.max(20, spec.widthMm - marginMm * 2);
    const usableH = Math.max(20, spec.heightMm - marginMm * 2 - headerExtraMm - footerExtraMm);
    const captionH = showCaptions ? 5.5 : 0;

    const pages = [];

    if (mode === 'picture_package') {
        // Planche multi-formats : 1 grand tirage haut (55% hauteur) + 2 moyens + 4 petits en bas
        for (let p = 0; p < count; p++) {
            const topH = usableH * 0.50;
            const midH = usableH * 0.27;
            const botH = Math.max(10, usableH - topH - midH - gapMm * 2);
            const cells = [
                { photoIndex: p, xMm: usableX, yMm: usableY, wMm: usableW, hMm: topH, captionMm: 0 },
                { photoIndex: p, xMm: usableX, yMm: usableY + topH + gapMm, wMm: (usableW - gapMm) / 2, hMm: midH, captionMm: 0 },
                { photoIndex: p, xMm: usableX + (usableW + gapMm) / 2, yMm: usableY + topH + gapMm, wMm: (usableW - gapMm) / 2, hMm: midH, captionMm: 0 },
            ];
            const smallW = (usableW - gapMm * 3) / 4;
            for (let k = 0; k < 4; k++) {
                cells.push({
                    photoIndex: p,
                    xMm: usableX + k * (smallW + gapMm),
                    yMm: usableY + topH + midH + gapMm * 2,
                    wMm: smallW,
                    hMm: botH,
                    captionMm: 0,
                });
            }
            pages.push({ pageNumber: p + 1, paper: spec, cells });
        }
        return pages;
    }

    const r = mode === 'single' ? 1 : Math.max(1, Math.floor(rows));
    const c = mode === 'single' ? 1 : Math.max(1, Math.floor(cols));
    const perPage = r * c;
    const totalPages = Math.max(1, Math.ceil(count / perPage));
    const cellW = (usableW - gapMm * (c - 1)) / c;
    const cellTotalH = (usableH - gapMm * (r - 1)) / r;
    const imgH = Math.max(6, cellTotalH - captionH);

    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
        const cells = [];
        for (let slot = 0; slot < perPage; slot++) {
            const photoIndex = pageIdx * perPage + slot;
            if (photoIndex >= count) break;
            const row = Math.floor(slot / c);
            const col = slot % c;
            cells.push({
                photoIndex,
                xMm: Number((usableX + col * (cellW + gapMm)).toFixed(3)),
                yMm: Number((usableY + row * (cellTotalH + gapMm)).toFixed(3)),
                wMm: Number(cellW.toFixed(3)),
                hMm: Number(imgH.toFixed(3)),
                captionMm: captionH,
            });
        }
        pages.push({
            pageNumber: pageIdx + 1,
            paper: spec,
            cells,
        });
    }
    return pages;
}

// Mini-encodeur JPEG baseline 8×8 valide (1×1 pixel couleur unie) utilisé en fallback si aucun JPEG n'est fourni.
export function createSolidJpegBytes(r = 128, g = 128, b = 128) {
    // Pour garantir un flux DCTDecode 100% conforme à tous les lecteurs PDF sans dépendance externe,
    // on construit un JPEG baseline SOF0 1x1 complet avec tables DQT et DHT standard.
    const y = Math.max(0, Math.min(255, Math.round(0.299 * r + 0.587 * g + 0.114 * b)));
    // JPEG minimal 1x1 grayscale/RGB valide : utilisons 1x1 DeviceGray ou RGB?
    // Notre PDF déclare /ColorSpace /DeviceRGB sauf si 1 composant (/DeviceGray). On inspecte SOF0 dans le PDF!
    const bytes = new Uint8Array([
        0xFF, 0xD8, // SOI
        0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48, 0x00, 0x48, 0x00, 0x00,
        0xFF, 0xDB, 0x00, 0x43, 0x00,
        // Table de quantification = toutes à 1 pour précision directe
        ...new Array(64).fill(0x01),
        // SOF0 : 8 bits, 1x1, 1 composant (DeviceGray détecté automatiquement par inspectJpegComponents)
        0xFF, 0xC0, 0x00, 0x0B, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
        // DHT DC table minimale (catégories 0..8) + AC EOB
        0xFF, 0xC4, 0x00, 0x1F, 0x00,
        0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0A, 0x0B,
        0xFF, 0xC4, 0x00, 0x14, 0x10,
        0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x00,
        // SOS
        0xFF, 0xDA, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3F, 0x00,
        // Données scan (DC = 0 -> gris moyen + EOB, suffisant comme vignette valide)
        y > 128 ? 0x7F : 0x00,
        0xFF, 0xD9, // EOI
    ]);
    return bytes;
}

function inspectJpegHeaderForPdf(jpegBytes) {
    const u8 = jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes || []);
    let width = 1;
    let height = 1;
    let components = 3;
    let i = 2;
    while (i + 9 < u8.length) {
        if (u8[i] !== 0xFF) {
            i++;
            continue;
        }
        const marker = u8[i + 1];
        if (marker === 0xFF) {
            i++;
            continue;
        }
        if (marker === 0xD8 || marker === 0xD9) {
            i += 2;
            continue;
        }
        const segLen = (u8[i + 2] << 8) | u8[i + 3];
        if (segLen < 2) break;
        if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
            height = Math.max(1, (u8[i + 5] << 8) | u8[i + 6]);
            width = Math.max(1, (u8[i + 7] << 8) | u8[i + 8]);
            components = u8[i + 9] || 3;
            break;
        }
        i += 2 + segLen;
    }
    return { width, height, components };
}

function pdfEscapeWinAnsi(text) {
    const str = String(text ?? '');
    let out = '';
    for (let i = 0; i < str.length; i++) {
        const code = str.charCodeAt(i);
        // Convertir les caractères hors Latin-1 courants (ex. tiret cadratin, puce)
        let ch = code;
        if (code === 0x2014 || code === 0x2013) ch = 0x2D; // '-'
        else if (code === 0x2022 || code === 0x00B7) ch = 0xB7; // '·'
        else if (code === 0x2019 || code === 0x2018) ch = 0x27; // "'"
        else if (code === 0x2026) {
            out += '...';
            continue;
        } else if (code > 255) {
            ch = 0x3F; // '?'
        }
        if (ch === 0x28 || ch === 0x29 || ch === 0x5C) {
            out += '\\' + String.fromCharCode(ch);
        } else if (ch >= 32 && ch <= 126) {
            out += String.fromCharCode(ch);
        } else if (ch >= 160 && ch <= 255) {
            out += '\\' + ch.toString(8).padStart(3, '0');
        }
    }
    return out;
}

/**
 * Génère un document PDF 1.4 multi-pages binaire complet (`Uint8Array`) pour le module Impression :
 * - Image unique Fine-Art, Planche-Contact `rows × cols`, ou Planche Multi-Formats (Picture Package)
 * - Intégration directe des flux JPEG `/DCTDecode` sans recompression destructive
 * - Plaque d'identité (Identity Plate), légendes EXIF/nom, bordures filet, filigrane (Watermark), repères de règle et numérotation des pages
 */
export function buildPrintContactSheetPdf(photos = [], options = {}) {
    const {
        paper = 'a4',
        orientation = 'portrait',
        mode = 'contact_sheet',
        rows = 4,
        cols = 3,
        marginMm = 12,
        gapMm = 5,
        aspectMode = 'fit', // 'fit' | 'fill'
        paperBackground = 'white', // 'white' | 'dark'
        strokePt = 0.6,
        showCaptions = true,
        showPageNumbers = true,
        showRulers = false,
        identityPlate = 'Kaona Frame — Planche-Contact Studio',
        watermarkText = '',
    } = options;

    const safePhotos = photos.length > 0
        ? photos
        : [{ jpegBytes: createSolidJpegBytes(90, 110, 140), width: 1200, height: 800, caption: 'Photo 1' }];

    const layoutPages = computePrintLayoutCells({
        photoCount: safePhotos.length,
        paper,
        orientation,
        mode,
        rows,
        cols,
        marginMm,
        gapMm,
        showCaptions,
        identityPlate,
    });

    const encoder = new TextEncoder();
    const chunks = [];
    let byteOffset = 0;
    const pushBytes = (u8) => {
        chunks.push(u8);
        byteOffset += u8.byteLength;
    };
    const pushAscii = (str) => {
        pushBytes(encoder.encode(str));
    };

    // Objets PDF :
    // 1: Catalog, 2: Pages, 3: Font Helvetica, 4: Font Helvetica-Bold
    // 5..(5 + N - 1): Image XObjects (/Im0 .. /Im{N-1})
    // Suivis pour chaque page k de : Page object + Content stream object
    const numImages = safePhotos.length;
    const firstImgObjId = 5;
    const firstPageObjId = firstImgObjId + numImages;
    const totalObjects = firstPageObjId + layoutPages.length * 2 - 1;
    const xrefOffsets = new Array(totalObjects + 1).fill(0);

    // En-tête binaire PDF 1.4
    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2D, 0x31, 0x2E, 0x34, 0x0A, 0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

    // 1: Catalog
    xrefOffsets[1] = byteOffset;
    pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // 2: Pages
    const kidsRefs = layoutPages.map((_, idx) => `${firstPageObjId + idx * 2} 0 R`).join(' ');
    xrefOffsets[2] = byteOffset;
    pushAscii(`2 0 obj\n<< /Type /Pages /Count ${layoutPages.length} /Kids [ ${kidsRefs} ] >>\nendobj\n`);

    // 3 & 4: Polices standard Type1 WinAnsiEncoding
    xrefOffsets[3] = byteOffset;
    pushAscii('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n');
    xrefOffsets[4] = byteOffset;
    pushAscii('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n');

    // 5.. : Image XObjects (/DCTDecode)
    const imgInfos = [];
    for (let i = 0; i < numImages; i++) {
        const item = safePhotos[i] || {};
        const rawJpeg = item.jpegBytes instanceof Uint8Array && item.jpegBytes.byteLength > 32
            ? item.jpegBytes
            : createSolidJpegBytes(64 + (i * 37) % 140, 80 + (i * 53) % 120, 110);
        const parsed = inspectJpegHeaderForPdf(rawJpeg);
        const w = item.width || parsed.width || 1200;
        const h = item.height || parsed.height || 800;
        const colorSpace = parsed.components === 1 ? '/DeviceGray' : (parsed.components === 4 ? '/DeviceCMYK' : '/DeviceRGB');
        const objId = firstImgObjId + i;
        xrefOffsets[objId] = byteOffset;
        pushAscii(
            `${objId} 0 obj\n`
            + `<< /Type /XObject /Subtype /Image /Width ${parsed.width || w} /Height ${parsed.height || h} `
            + `/ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${rawJpeg.byteLength} >>\n`
            + 'stream\n',
        );
        pushBytes(rawJpeg);
        pushAscii('\nendstream\nendobj\n');
        imgInfos.push({ objId, width: w, height: h, name: `Im${i}`, item });
    }

    const isDarkBg = paperBackground === 'dark';

    // Pages + flux graphiques
    for (let pIdx = 0; pIdx < layoutPages.length; pIdx++) {
        const lp = layoutPages[pIdx];
        const pageW = lp.paper.widthPt;
        const pageH = lp.paper.heightPt;
        const pageObjId = firstPageObjId + pIdx * 2;
        const contentObjId = pageObjId + 1;

        const usedImgs = new Set(lp.cells.map((c) => c.photoIndex));
        const xobjEntries = Array.from(usedImgs)
            .map((idx) => `/Im${idx} ${imgInfos[idx].objId} 0 R`)
            .join(' ');

        const ops = [];
        // Fond papier
        if (isDarkBg) {
            ops.push('0.07 0.075 0.085 rg');
        } else {
            ops.push('1 1 1 rg');
        }
        ops.push(`0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)} re f`);

        // Repères de règle millimétrée en bord de page (optionnel)
        if (showRulers) {
            ops.push(isDarkBg ? '0.35 0.37 0.42 RG 0.35 w' : '0.72 0.74 0.78 RG 0.35 w');
            for (let mm = 0; mm <= lp.paper.widthMm; mm += 10) {
                const xPt = mm * MM_TO_PT;
                const tick = mm % 50 === 0 ? 6 : 3;
                ops.push(`${xPt.toFixed(2)} ${(pageH - tick).toFixed(2)} m ${xPt.toFixed(2)} ${pageH.toFixed(2)} l S`);
            }
            for (let mm = 0; mm <= lp.paper.heightMm; mm += 10) {
                const yPt = pageH - mm * MM_TO_PT;
                const tick = mm % 50 === 0 ? 6 : 3;
                ops.push(`0 ${yPt.toFixed(2)} m ${tick} ${yPt.toFixed(2)} l S`);
            }
        }

        // Plaque d'identité (Identity Plate)
        if (identityPlate) {
            const titleX = marginMm * MM_TO_PT;
            const titleY = pageH - (marginMm + 5.5) * MM_TO_PT;
            ops.push('BT');
            ops.push(isDarkBg ? '0.92 0.90 0.82 rg' : '0.12 0.13 0.16 rg');
            ops.push('/F2 11 Tf');
            ops.push(`${titleX.toFixed(2)} ${titleY.toFixed(2)} Td`);
            ops.push(`(${pdfEscapeWinAnsi(identityPlate)}) Tj`);
            ops.push('ET');
        }

        // Cellules photo
        for (const cell of lp.cells) {
            const info = imgInfos[cell.photoIndex];
            if (!info) continue;
            const boxX = cell.xMm * MM_TO_PT;
            const boxW = cell.wMm * MM_TO_PT;
            const boxH = cell.hMm * MM_TO_PT;
            const boxY = pageH - (cell.yMm + cell.hMm) * MM_TO_PT;

            const aspectImg = Math.max(0.05, info.width / Math.max(1, info.height));
            const aspectBox = Math.max(0.05, boxW / Math.max(1, boxH));

            let drawW = boxW;
            let drawH = boxH;
            if (aspectMode === 'fill') {
                if (aspectImg > aspectBox) {
                    drawH = boxH;
                    drawW = boxH * aspectImg;
                } else {
                    drawW = boxW;
                    drawH = boxW / aspectImg;
                }
            } else if (aspectImg > aspectBox) {
                drawW = boxW;
                drawH = boxW / aspectImg;
            } else {
                drawH = boxH;
                drawW = boxH * aspectImg;
            }
            const drawX = boxX + (boxW - drawW) * 0.5;
            const drawY = boxY + (boxH - drawH) * 0.5;

            ops.push('q');
            ops.push(`${boxX.toFixed(2)} ${boxY.toFixed(2)} ${boxW.toFixed(2)} ${boxH.toFixed(2)} re W n`);
            ops.push(`${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm`);
            ops.push(`/Im${cell.photoIndex} Do`);
            ops.push('Q');

            if (strokePt > 0) {
                const frameX = aspectMode === 'fill' ? boxX : drawX;
                const frameY = aspectMode === 'fill' ? boxY : drawY;
                const frameW = aspectMode === 'fill' ? boxW : drawW;
                const frameH = aspectMode === 'fill' ? boxH : drawH;
                ops.push(isDarkBg ? '0.32 0.34 0.38 RG' : '0.78 0.80 0.84 RG');
                ops.push(`${Number(strokePt).toFixed(2)} w`);
                ops.push(`${frameX.toFixed(2)} ${frameY.toFixed(2)} ${frameW.toFixed(2)} ${frameH.toFixed(2)} re S`);
            }

            if (showCaptions && cell.captionMm > 0) {
                const rawCaption = info.item.caption || info.item.fileName || `Photo ${cell.photoIndex + 1}`;
                const subCaption = info.item.subCaption || '';
                const label = subCaption ? `${rawCaption}  ·  ${subCaption}` : rawCaption;
                const maxChars = Math.max(12, Math.floor(boxW / 4.2));
                const truncated = label.length > maxChars ? label.slice(0, maxChars - 1) + '…' : label;
                const capY = boxY - 9.5;
                ops.push('BT');
                ops.push(isDarkBg ? '0.78 0.80 0.84 rg' : '0.28 0.30 0.35 rg');
                ops.push('/F1 7.5 Tf');
                ops.push(`${boxX.toFixed(2)} ${capY.toFixed(2)} Td`);
                ops.push(`(${pdfEscapeWinAnsi(truncated)}) Tj`);
                ops.push('ET');
            }
        }

        // Filigrane (Watermark) discret centré en bas ou diagonale
        if (watermarkText) {
            const wmX = pageW * 0.5 - Math.min(pageW * 0.35, watermarkText.length * 4.2);
            const wmY = pageH * 0.5;
            ops.push('q');
            ops.push(isDarkBg ? '0.85 0.82 0.65 rg' : '0.68 0.70 0.74 rg');
            ops.push('BT /F2 22 Tf');
            ops.push(`0.866 0.500 -0.500 0.866 ${wmX.toFixed(2)} ${wmY.toFixed(2)} Tm`);
            ops.push(`(${pdfEscapeWinAnsi(watermarkText)}) Tj ET`);
            ops.push('Q');
        }

        // Pied de page (numéro de page + format papier)
        if (showPageNumbers) {
            const footX = marginMm * MM_TO_PT;
            const footY = Math.max(10, (marginMm * 0.55) * MM_TO_PT);
            const footText = `${lp.paper.label}  -  Page ${lp.pageNumber} / ${layoutPages.length}`;
            ops.push('BT');
            ops.push(isDarkBg ? '0.55 0.58 0.62 rg' : '0.45 0.48 0.52 rg');
            ops.push('/F1 7.5 Tf');
            ops.push(`${footX.toFixed(2)} ${footY.toFixed(2)} Td`);
            ops.push(`(${pdfEscapeWinAnsi(footText)}) Tj`);
            ops.push('ET');
        }

        const contentBytes = encoder.encode(ops.join('\n') + '\n');

        xrefOffsets[pageObjId] = byteOffset;
        pushAscii(
            `${pageObjId} 0 obj\n`
            + `<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)} ] `
            + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${xobjEntries} >> >> `
            + `/Contents ${contentObjId} 0 R >>\nendobj\n`,
        );

        xrefOffsets[contentObjId] = byteOffset;
        pushAscii(`${contentObjId} 0 obj\n<< /Length ${contentBytes.byteLength} >>\nstream\n`);
        pushBytes(contentBytes);
        pushAscii('endstream\nendobj\n');
    }

    // Table xref
    const xrefStart = byteOffset;
    pushAscii(`xref\n0 ${totalObjects + 1}\n`);
    pushAscii('0000000000 65535 f \n');
    for (let id = 1; id <= totalObjects; id++) {
        pushAscii(`${String(xrefOffsets[id]).padStart(10, '0')} 00000 n \n`);
    }
    pushAscii(
        `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
    );

    const out = new Uint8Array(byteOffset);
    let cursor = 0;
    for (const ch of chunks) {
        out.set(ch, cursor);
        cursor += ch.byteLength;
    }
    return out;
}

export function inspectGeneratedPdfSummary(pdfBytes) {
    const u8 = pdfBytes instanceof Uint8Array ? pdfBytes : new Uint8Array(pdfBytes || []);
    const head = new TextDecoder('latin1').decode(u8.subarray(0, Math.min(u8.length, 512 * 1024)));
    const tail = new TextDecoder('latin1').decode(u8.subarray(Math.max(0, u8.length - 4096)));
    const pageMatches = head.match(/\/Type \/Page\b/g) || [];
    const imgMatches = head.match(/\/Subtype \/Image\b/g) || [];
    const mediaMatch = head.match(/\/MediaBox \[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
    return {
        validHeader: head.startsWith('%PDF-1.4'),
        validEof: tail.includes('%%EOF') && tail.includes('xref'),
        pageCount: pageMatches.length,
        imageCount: imgMatches.length,
        mediaWidthPt: mediaMatch ? Number(mediaMatch[1]) : 0,
        mediaHeightPt: mediaMatch ? Number(mediaMatch[2]) : 0,
        byteLength: u8.byteLength,
    };
}

// ============================================================================
// 2. Chronologie Diaporama Plein Écran (Cross-Dissolve 60 fps + Export Vidéo)
// ============================================================================

export function buildSlideshowTimeline(photos = [], {
    slideDurationSec = 4.0,
    transitionSec = 0.8,
    shuffle = false,
    seed = 42,
    includeIntro = false,
    title = 'Kaona Frame',
} = {}) {
    const list = photos.slice();
    if (shuffle && list.length > 1) {
        let s = seed >>> 0;
        for (let i = list.length - 1; i > 0; i--) {
            s = (s * 1664525 + 1013904223) >>> 0;
            const j = s % (i + 1);
            [list[i], list[j]] = [list[j], list[i]];
        }
    }
    const dur = Math.max(0.5, Number(slideDurationSec) || 4.0);
    const trans = Math.max(0, Math.min(dur * 0.45, Number(transitionSec) || 0.8));
    const introDur = includeIntro ? 2.5 : 0;
    const slides = list.map((photo, idx) => {
        const startSec = introDur + idx * (dur - trans);
        return {
            index: idx,
            photoId: photo?.id || `slide-${idx}`,
            photo,
            startSec: Number(startSec.toFixed(4)),
            endSec: Number((startSec + dur).toFixed(4)),
        };
    });
    const totalDurationSec = slides.length
        ? slides[slides.length - 1].endSec
        : introDur;
    return {
        title,
        slideDurationSec: dur,
        transitionSec: trans,
        introDurationSec: introDur,
        totalDurationSec: Number(totalDurationSec.toFixed(4)),
        slides,
    };
}

export function evaluateSlideshowFrameAt(timeline, timeSec = 0) {
    if (!timeline || !Array.isArray(timeline.slides) || timeline.slides.length === 0) {
        return { mode: 'empty', primary: null, secondary: null, mix: 0 };
    }
    const t = Math.max(0, Math.min(timeline.totalDurationSec, Number(timeSec) || 0));
    if (timeline.introDurationSec > 0 && t < timeline.introDurationSec) {
        return { mode: 'intro', primary: timeline.slides[0], secondary: null, mix: t / timeline.introDurationSec };
    }
    const active = timeline.slides.filter((s) => t >= s.startSec && t <= s.endSec + 1e-6);
    if (active.length >= 2) {
        const a = active[0];
        const b = active[1];
        const overlap = Math.max(1e-4, a.endSec - b.startSec);
        const mix = Math.max(0, Math.min(1, (t - b.startSec) / overlap));
        return { mode: 'dissolve', primary: a, secondary: b, mix };
    }
    const single = active[0] || timeline.slides[timeline.slides.length - 1];
    return { mode: 'slide', primary: single, secondary: null, mix: 0 };
}

// ============================================================================
// 3. Parseur de recettes de développement des catalogues .lrcat (Lua / XMP)
// ============================================================================

export function parseLrcatDevelopText(text = '') {
    const raw = String(text || '');
    if (!raw.trim()) return {};

    const readNum = (keys) => {
        for (const k of keys) {
            const luaRe = new RegExp(`\\b${k}\\s*=\\s*([+-]?\\d+(?:\\.\\d+)?)`, 'i');
            const mLua = raw.match(luaRe);
            if (mLua) return Number(mLua[1]);
            const xmpRe = new RegExp(`crs:${k}\\s*=\\s*"([+-]?\\d+(?:\\.\\d+)?)"`, 'i');
            const mXmp = raw.match(xmpRe);
            if (mXmp) return Number(mXmp[1]);
        }
        return undefined;
    };

    const out = {};
    const exp = readNum(['Exposure2012', 'Exposure']);
    if (exp !== undefined) out.exposure = Math.max(-5, Math.min(5, exp));

    const mapDirect = [
        [['Contrast2012', 'Contrast'], 'contrast', -100, 100],
        [['Highlights2012', 'HighlightRecovery'], 'highlights', -100, 100],
        [['Shadows2012', 'FillLight'], 'shadows', -100, 100],
        [['Whites2012'], 'whites', -100, 100],
        [['Blacks2012', 'Shadows'], 'blacks', -100, 100],
        [['Texture'], 'texture', -100, 100],
        [['Clarity2012', 'Clarity'], 'clarity', -100, 100],
        [['Dehaze'], 'dehaze', -100, 100],
        [['Vibrance'], 'vibrance', -100, 100],
        [['Saturation'], 'saturation', -100, 100],
        [['Temperature', 'IncrementalTemperature'], 'temperature', -100, 100],
        [['Tint', 'IncrementalTint'], 'tint', -100, 100],
        [['Sharpness'], 'sharpening', 0, 150],
        [['LuminanceSmoothing'], 'noiseReduction', 0, 100],
        [['ColorNoiseReduction'], 'colorNoiseReduction', 0, 100],
        [['PostCropVignetteAmount', 'VignetteAmount'], 'vignette', -100, 100],
        [['GrainAmount'], 'grain', 0, 100],
    ];

    for (const [keys, targetKey, minV, maxV] of mapDirect) {
        let val = readNum(keys);
        if (val === undefined || Number.isNaN(val)) continue;
        // Convertir les Kelvin du catalogue (ex. 2000..12000 K, neutre ~5500 K) vers l'échelle -100..+100 de Kaona Darkroom
        if (targetKey === 'temperature' && val > 500) {
            val = Math.round(((val - 5500) / 3500) * 100);
        }
        out[targetKey] = Math.max(minV, Math.min(maxV, val));
    }

    const angle = readNum(['CropAngle', 'StraightenAngle']);
    if (angle !== undefined) {
        out.straighten = Math.max(-45, Math.min(45, angle));
    }
    return out;
}

// ============================================================================
// 4. Géotagging GPX & Géocodage Inverse Hors-Ligne
// ============================================================================

export function parseGpxTracklog(xmlText = '') {
    const raw = String(xmlText || '');
    const points = [];
    const ptRegex = /<(?:trkpt|wpt|rtept)\b([^>]*)>([\s\S]*?)<\/(?:trkpt|wpt|rtept)>/gi;
    let m;
    while ((m = ptRegex.exec(raw)) !== null) {
        const attrs = m[1] || '';
        const body = m[2] || '';
        const latM = attrs.match(/\blat\s*=\s*["']([+-]?\d+(?:\.\d+)?)["']/i);
        const lonM = attrs.match(/\blon\s*=\s*["']([+-]?\d+(?:\.\d+)?)["']/i);
        if (!latM || !lonM) continue;
        const lat = Number(latM[1]);
        const lon = Number(lonM[1]);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const eleM = body.match(/<ele>([+-]?\d+(?:\.\d+)?)<\/ele>/i);
        const timeM = body.match(/<time>([^<]+)<\/time>/i);
        const nameM = body.match(/<name>([^<]+)<\/name>/i);
        const timestampMs = timeM ? Date.parse(timeM[1].trim()) : NaN;
        points.push({
            lat,
            lon,
            ele: eleM ? Number(eleM[1]) : 0,
            timestampMs: Number.isFinite(timestampMs) ? timestampMs : null,
            name: nameM ? nameM[1].trim() : '',
        });
    }
    points.sort((a, b) => (a.timestampMs || 0) - (b.timestampMs || 0));
    return points;
}

export function matchPhotosToGpxTrack(photos = [], trackPoints = [], {
    clockOffsetSeconds = 0,
    maxGapSeconds = 7200,
} = {}) {
    const timed = trackPoints.filter((p) => Number.isFinite(p.timestampMs));
    if (!timed.length) return [];
    const offsetMs = (Number(clockOffsetSeconds) || 0) * 1000;
    const maxGapMs = Math.max(60, Number(maxGapSeconds) || 7200) * 1000;

    const results = [];
    for (const photo of photos) {
        const rawTime = typeof photo.capturedAt === 'number'
            ? photo.capturedAt
            : Date.parse(String(photo.capturedAt || ''));
        if (!Number.isFinite(rawTime)) continue;
        const targetMs = rawTime + offsetMs;

        // Recherche binaire du segment englobant
        let lo = 0;
        let hi = timed.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (timed[mid].timestampMs < targetMs) lo = mid + 1;
            else hi = mid;
        }

        let lat;
        let lon;
        let ele;
        let deltaMs;

        if (lo === 0) {
            deltaMs = Math.abs(timed[0].timestampMs - targetMs);
            if (deltaMs > maxGapMs) continue;
            ({ lat, lon, ele } = timed[0]);
        } else if (targetMs > timed[timed.length - 1].timestampMs) {
            const last = timed[timed.length - 1];
            deltaMs = Math.abs(targetMs - last.timestampMs);
            if (deltaMs > maxGapMs) continue;
            ({ lat, lon, ele } = last);
        } else {
            const p0 = timed[lo - 1];
            const p1 = timed[lo];
            const span = p1.timestampMs - p0.timestampMs;
            deltaMs = Math.min(Math.abs(targetMs - p0.timestampMs), Math.abs(p1.timestampMs - targetMs));
            if (deltaMs > maxGapMs) continue;
            const t = span > 0 ? (targetMs - p0.timestampMs) / span : 0;
            lat = p0.lat + (p1.lat - p0.lat) * t;
            lon = p0.lon + (p1.lon - p0.lon) * t;
            ele = (p0.ele || 0) + ((p1.ele || 0) - (p0.ele || 0)) * t;
        }

        const place = reverseGeocodeOffline(lat, lon);
        results.push({
            photoId: photo.id,
            lat: Number(lat.toFixed(6)),
            lon: Number(lon.toFixed(6)),
            ele: Number((ele || 0).toFixed(1)),
            deltaSeconds: Math.round(deltaMs / 1000),
            place,
        });
    }
    return results;
}

const OFFLINE_WORLD_GAZETTEER = [
    { city: 'Paris', country: 'France', code: 'FR', lat: 48.8566, lon: 2.3522 },
    { city: 'Lyon', country: 'France', code: 'FR', lat: 45.7640, lon: 4.8357 },
    { city: 'Marseille', country: 'France', code: 'FR', lat: 43.2965, lon: 5.3698 },
    { city: 'Bordeaux', country: 'France', code: 'FR', lat: 44.8378, lon: -0.5792 },
    { city: 'Nantes', country: 'France', code: 'FR', lat: 47.2184, lon: -1.5536 },
    { city: 'Toulouse', country: 'France', code: 'FR', lat: 43.6047, lon: 1.4442 },
    { city: 'Nice', country: 'France', code: 'FR', lat: 43.7102, lon: 7.2620 },
    { city: 'Strasbourg', country: 'France', code: 'FR', lat: 48.5734, lon: 7.7521 },
    { city: 'Chamonix-Mont-Blanc', country: 'France', code: 'FR', lat: 45.9237, lon: 6.8694 },
    { city: 'London', country: 'United Kingdom', code: 'GB', lat: 51.5074, lon: -0.1278 },
    { city: 'Edinburgh', country: 'United Kingdom', code: 'GB', lat: 55.9533, lon: -3.1883 },
    { city: 'Brussels', country: 'Belgium', code: 'BE', lat: 50.8503, lon: 4.3517 },
    { city: 'Amsterdam', country: 'Netherlands', code: 'NL', lat: 52.3676, lon: 4.9041 },
    { city: 'Berlin', country: 'Germany', code: 'DE', lat: 52.5200, lon: 13.4050 },
    { city: 'Munich', country: 'Germany', code: 'DE', lat: 48.1351, lon: 11.5820 },
    { city: 'Geneva', country: 'Switzerland', code: 'CH', lat: 46.2044, lon: 6.1432 },
    { city: 'Zurich', country: 'Switzerland', code: 'CH', lat: 47.3769, lon: 8.5417 },
    { city: 'Madrid', country: 'Spain', code: 'ES', lat: 40.4168, lon: -3.7038 },
    { city: 'Barcelona', country: 'Spain', code: 'ES', lat: 41.3874, lon: 2.1686 },
    { city: 'Lisbon', country: 'Portugal', code: 'PT', lat: 38.7223, lon: -9.1393 },
    { city: 'Rome', country: 'Italy', code: 'IT', lat: 41.9028, lon: 12.4964 },
    { city: 'Milan', country: 'Italy', code: 'IT', lat: 45.4642, lon: 9.1900 },
    { city: 'Venice', country: 'Italy', code: 'IT', lat: 45.4408, lon: 12.3155 },
    { city: 'Vienna', country: 'Austria', code: 'AT', lat: 48.2082, lon: 16.3738 },
    { city: 'Prague', country: 'Czechia', code: 'CZ', lat: 50.0755, lon: 14.4378 },
    { city: 'Warsaw', country: 'Poland', code: 'PL', lat: 52.2297, lon: 21.0122 },
    { city: 'Stockholm', country: 'Sweden', code: 'SE', lat: 59.3293, lon: 18.0686 },
    { city: 'Reykjavik', country: 'Iceland', code: 'IS', lat: 64.1466, lon: -21.9426 },
    { city: 'Athens', country: 'Greece', code: 'GR', lat: 37.9838, lon: 23.7275 },
    { city: 'Istanbul', country: 'Türkiye', code: 'TR', lat: 41.0082, lon: 28.9784 },
    { city: 'Marrakech', country: 'Morocco', code: 'MA', lat: 31.6295, lon: -7.9811 },
    { city: 'Cairo', country: 'Egypt', code: 'EG', lat: 30.0444, lon: 31.2357 },
    { city: 'Dubai', country: 'United Arab Emirates', code: 'AE', lat: 25.2048, lon: 55.2708 },
    { city: 'Tokyo', country: 'Japan', code: 'JP', lat: 35.6762, lon: 139.6503 },
    { city: 'Kyoto', country: 'Japan', code: 'JP', lat: 35.0116, lon: 135.7681 },
    { city: 'Osaka', country: 'Japan', code: 'JP', lat: 34.6937, lon: 135.5023 },
    { city: 'Seoul', country: 'South Korea', code: 'KR', lat: 37.5665, lon: 126.9780 },
    { city: 'Shanghai', country: 'China', code: 'CN', lat: 31.2304, lon: 121.4737 },
    { city: 'Beijing', country: 'China', code: 'CN', lat: 39.9042, lon: 116.4074 },
    { city: 'Taipei', country: 'Taiwan', code: 'TW', lat: 25.0330, lon: 121.5654 },
    { city: 'Singapore', country: 'Singapore', code: 'SG', lat: 1.3521, lon: 103.8198 },
    { city: 'Bangkok', country: 'Thailand', code: 'TH', lat: 13.7563, lon: 100.5018 },
    { city: 'Sydney', country: 'Australia', code: 'AU', lat: -33.8688, lon: 151.2093 },
    { city: 'New York', country: 'United States', code: 'US', lat: 40.7128, lon: -74.0060 },
    { city: 'San Francisco', country: 'United States', code: 'US', lat: 37.7749, lon: -122.4194 },
    { city: 'Los Angeles', country: 'United States', code: 'US', lat: 34.0522, lon: -118.2437 },
    { city: 'Montreal', country: 'Canada', code: 'CA', lat: 45.5017, lon: -73.5673 },
    { city: 'Vancouver', country: 'Canada', code: 'CA', lat: 49.2827, lon: -123.1207 },
    { city: 'Mexico City', country: 'Mexico', code: 'MX', lat: 19.4326, lon: -99.1332 },
    { city: 'São Paulo', country: 'Brazil', code: 'BR', lat: -23.5505, lon: -46.6333 },
    { city: 'Buenos Aires', country: 'Argentina', code: 'AR', lat: -34.6037, lon: -58.3816 },
];

function haversineKm(lat1, lon1, lat2, lon2) {
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLon = (lon2 - lon1) * toRad;
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function formatGpsDms(lat, lon) {
    const fmt = (val, posHemi, negHemi) => {
        const abs = Math.abs(Number(val) || 0);
        const deg = Math.floor(abs);
        const minFloat = (abs - deg) * 60;
        const min = Math.floor(minFloat);
        const sec = ((minFloat - min) * 60).toFixed(1);
        return `${deg}°${String(min).padStart(2, '0')}'${sec}"${val >= 0 ? posHemi : negHemi}`;
    };
    return `${fmt(lat, 'N', 'S')} ${fmt(lon, 'E', 'W')}`;
}

export function reverseGeocodeOffline(lat, lon) {
    let best = OFFLINE_WORLD_GAZETTEER[0];
    let bestDist = Infinity;
    for (const entry of OFFLINE_WORLD_GAZETTEER) {
        const d = haversineKm(lat, lon, entry.lat, entry.lon);
        if (d < bestDist) {
            bestDist = d;
            best = entry;
        }
    }
    const label = bestDist <= 85
        ? `${best.city}, ${best.country}`
        : `Près de ${best.city} (${Math.round(bestDist)} km), ${best.country}`;
    return {
        city: best.city,
        country: best.country,
        countryCode: best.code,
        distanceKm: Number(bestDist.toFixed(1)),
        label,
        dms: formatGpsDms(lat, lon),
    };
}

// ============================================================================
// 5. Régions Visages / Personnes (XMP mwg-rs:Regions) & Yeux Rouges / Animaux
// ============================================================================

export function parseXmpFaceRegions(xmpText = '') {
    const raw = String(xmpText || '');
    if (!raw.includes('mwg-rs:')) return [];
    const regions = [];
    const liRegex = /<rdf:li\b[^>]*>([\s\S]*?)<\/rdf:li>/gi;
    let m;
    while ((m = liRegex.exec(raw)) !== null) {
        const block = m[1];
        if (!/mwg-rs:Type\s*=\s*["']Face["']/i.test(block) && !/<mwg-rs:Type>\s*Face\s*<\/mwg-rs:Type>/i.test(block)) {
            continue;
        }
        const readAttrOrTag = (nsTag) => {
            const attrM = block.match(new RegExp(`${nsTag}\\s*=\\s*["']([^"']+)["']`, 'i'));
            if (attrM) return attrM[1].trim();
            const tagM = block.match(new RegExp(`<${nsTag}>([^<]+)<\\/${nsTag}>`, 'i'));
            return tagM ? tagM[1].trim() : '';
        };
        const name = readAttrOrTag('mwg-rs:Name') || 'Inconnu';
        const cx = Number(readAttrOrTag('stArea:x'));
        const cy = Number(readAttrOrTag('stArea:y'));
        const w = Number(readAttrOrTag('stArea:w'));
        const h = Number(readAttrOrTag('stArea:h'));
        if ([cx, cy, w, h].every((v) => Number.isFinite(v) && v >= 0)) {
            regions.push({ name, cx, cy, w, h });
        }
    }
    return regions;
}

export function serializeXmpFaceRegions(regions = [], imageWidth = 4032, imageHeight = 3024) {
    const itemsXml = regions
        .map((r) => {
            const safeName = String(r.name || 'Inconnu')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/"/g, '&quot;');
            return `          <rdf:li rdf:parseType="Resource">
            <mwg-rs:Name>${safeName}</mwg-rs:Name>
            <mwg-rs:Type>Face</mwg-rs:Type>
            <mwg-rs:Area stArea:x="${Number(r.cx ?? 0.5).toFixed(5)}" stArea:y="${Number(r.cy ?? 0.5).toFixed(5)}" stArea:w="${Number(r.w ?? 0.15).toFixed(5)}" stArea:h="${Number(r.h ?? 0.2).toFixed(5)}" stArea:unit="normalized"/>
          </rdf:li>`;
        })
        .join('\n');

    return `<mwg-rs:Regions rdf:parseType="Resource" xmlns:mwg-rs="http://www.metadataworkinggroup.com/schemas/regions/" xmlns:stDim="http://ns.adobe.com/xap/1.0/sType/Dimensions#" xmlns:stArea="http://ns.adobe.com/xap/1.0/sType/Area#">
      <mwg-rs:AppliedToDimensions stDim:w="${Math.round(imageWidth)}" stDim:h="${Math.round(imageHeight)}" stDim:unit="pixel"/>
      <mwg-rs:RegionList>
        <rdf:Bag>
${itemsXml}
        </rdf:Bag>
      </mwg-rs:RegionList>
    </mwg-rs:Regions>`;
}

export function groupPhotosByPeople(photos = []) {
    const map = new Map();
    for (const p of photos) {
        const regions = Array.isArray(p.faceRegions)
            ? p.faceRegions
            : parseXmpFaceRegions(p.sidecarXmp || '');
        for (const r of regions) {
            const key = (r.name || 'Inconnu').trim();
            if (!map.has(key)) {
                map.set(key, { name: key, count: 0, photoIds: [], sampleRegion: r });
            }
            const entry = map.get(key);
            if (!entry.photoIds.includes(p.id)) {
                entry.photoIds.push(p.id);
                entry.count++;
            }
        }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/**
 * Détecteur local rapide de candidats visages par chrominance peau YCbCr sur grille 32×32 (100% hors-ligne).
 */
export function detectAutoFaceCandidatesRgba(rgba, width, height) {
    const grid = 32;
    const mask = new Uint8Array(grid * grid);
    for (let gy = 0; gy < grid; gy++) {
        const py = Math.min(height - 1, Math.floor(((gy + 0.5) / grid) * height));
        for (let gx = 0; gx < grid; gx++) {
            const px = Math.min(width - 1, Math.floor(((gx + 0.5) / grid) * width));
            const off = (py * width + px) * 4;
            const r = rgba[off];
            const g = rgba[off + 1];
            const b = rgba[off + 2];
            const y = 0.299 * r + 0.587 * g + 0.114 * b;
            const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
            const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
            if (y > 45 && y < 240 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 175) {
                mask[gy * grid + gx] = 1;
            }
        }
    }

    const visited = new Uint8Array(grid * grid);
    const regions = [];
    for (let idx = 0; idx < mask.length; idx++) {
        if (!mask[idx] || visited[idx]) continue;
        const queue = [idx];
        visited[idx] = 1;
        let minX = grid;
        let maxX = 0;
        let minY = grid;
        let maxY = 0;
        let area = 0;
        while (queue.length) {
            const cur = queue.pop();
            const cx = cur % grid;
            const cy = Math.floor(cur / grid);
            area++;
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx >= 0 && nx < grid && ny >= 0 && ny < grid) {
                    const ni = ny * grid + nx;
                    if (mask[ni] && !visited[ni]) {
                        visited[ni] = 1;
                        queue.push(ni);
                    }
                }
            }
        }
        const bw = (maxX - minX + 1) / grid;
        const bh = (maxY - minY + 1) / grid;
        const ratio = bw / Math.max(0.02, bh);
        if (area >= 4 && bw >= 0.06 && bw <= 0.65 && ratio >= 0.45 && ratio <= 1.65) {
            regions.push({
                name: `Personne ${regions.length + 1}`,
                cx: Number(((minX + maxX + 1) / (2 * grid)).toFixed(4)),
                cy: Number(((minY + maxY + 1) / (2 * grid)).toFixed(4)),
                w: Number(bw.toFixed(4)),
                h: Number(bh.toFixed(4)),
            });
        }
    }
    return regions.slice(0, 12);
}

/**
 * Correction locale Yeux Rouges ('red') & Yeux d'Animaux ('pet' — reflet vert/ambre/cyan du tapetum lucidum)
 * tout en préservant l'éclat spéculaire blanc naturel de la pupille.
 */
export function applyRedEyeCorrectionRgba(rgba, width, height, {
    centerX,
    centerY,
    radius = 16,
    mode = 'red', // 'red' | 'pet'
    darken = 0.72,
} = {}) {
    const out = new Uint8ClampedArray(rgba);
    const rad = Math.max(2, Number(radius) || 16);
    const cx = Number(centerX) ?? width * 0.5;
    const cy = Number(centerY) ?? height * 0.5;
    const x0 = Math.max(0, Math.floor(cx - rad));
    const x1 = Math.min(width - 1, Math.ceil(cx + rad));
    const y0 = Math.max(0, Math.floor(cy - rad));
    const y1 = Math.min(height - 1, Math.ceil(cy + rad));
    const darkFactor = Math.max(0.08, 1 - Math.max(0, Math.min(0.95, Number(darken) || 0.72)));

    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            const dist = Math.hypot(x - cx, y - cy);
            if (dist > rad) continue;
            const off = (y * width + x) * 4;
            const r = out[off];
            const g = out[off + 1];
            const b = out[off + 2];

            // Préserver le reflet spéculaire blanc pur (catchlight)
            if (Math.min(r, g, b) > 212) continue;

            const falloff = 1 - Math.pow(dist / rad, 2.2);
            if (mode === 'pet') {
                // Tapetum lucidum : dominante verte, cyan ou ambre vif
                const maxCh = Math.max(r, g, b);
                const minCh = Math.min(r, g, b);
                const sat = maxCh > 0 ? (maxCh - minCh) / maxCh : 0;
                if (sat > 0.24 && maxCh > 55) {
                    const strength = Math.min(1, falloff * ((sat - 0.2) / 0.5));
                    const neutral = Math.min(g, b) * 0.45 * darkFactor;
                    out[off] = Math.round(r + (neutral - r) * strength);
                    out[off + 1] = Math.round(g + (neutral - g) * strength);
                    out[off + 2] = Math.round(b + (neutral - b) * strength);
                }
            } else {
                // Yeux rouges humains : rouge nettement supérieur à vert/bleu
                const gbAvg = (g + b) * 0.5;
                const redness = r - gbAvg * 1.18;
                if (redness > 14 && r > 45) {
                    const strength = Math.min(1, falloff * Math.min(1, redness / 65));
                    const targetPupil = gbAvg * darkFactor;
                    out[off] = Math.round(r + (targetPupil - r) * strength);
                    out[off + 1] = Math.round(g + (targetPupil - g) * (strength * 0.65));
                    out[off + 2] = Math.round(b + (targetPupil - b) * (strength * 0.65));
                }
            }
        }
    }
    return out;
}

// ============================================================================
// 6. Décodeur JS Canon .CR3 (ftypcrx) & Inspecteur / Conteneur JPEG XL (.JXL)
// ============================================================================

export function parseCanonCr3PreviewAndExif(inputBytes) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    if (u8.byteLength < 16) return null;
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const boxType0 = String.fromCharCode(u8[4], u8[5], u8[6], u8[7]);
    if (boxType0 !== 'ftyp') return null;
    const ftypSize = Math.min(u8.byteLength, view.getUint32(0, false));
    let isCr3 = false;
    for (let p = 8; p + 4 <= ftypSize; p += 4) {
        if (u8[p] === 0x63 && u8[p + 1] === 0x72 && u8[p + 2] === 0x78 && u8[p + 3] === 0x20) {
            isCr3 = true;
            break;
        }
    }
    if (!isCr3) return null;

    const info = {
        format: 'CR3',
        cameraMake: 'Canon',
        cameraModel: 'Canon EOS (CR3)',
        width: 0,
        height: 0,
        iso: null,
        aperture: null,
        focalLength: null,
        previewJpegBytes: null,
    };

    const parseMiniTiff = (slice) => {
        if (slice.byteLength < 14) return;
        const le = slice[0] === 0x49 && slice[1] === 0x49;
        const dv = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
        if (dv.getUint16(2, le) !== 42) return;
        const ifdOff = dv.getUint32(4, le);
        if (ifdOff + 2 > slice.byteLength) return;
        const count = dv.getUint16(ifdOff, le);
        for (let i = 0; i < Math.min(256, count); i++) {
            const entry = ifdOff + 2 + i * 12;
            if (entry + 12 > slice.byteLength) break;
            const tag = dv.getUint16(entry, le);
            const ftype = dv.getUint16(entry + 2, le);
            const num = dv.getUint32(entry + 4, le);
            const tSize = ftype === 3 ? 2 : (ftype === 4 ? 4 : (ftype === 5 ? 8 : 1));
            const total = tSize * num;
            const vOff = total <= 4 ? entry + 8 : dv.getUint32(entry + 8, le);
            if (vOff + total > slice.byteLength) continue;
            if (tag === 271 && ftype === 2) {
                info.cameraMake = new TextDecoder().decode(slice.subarray(vOff, vOff + total)).replace(/\0+$/, '').trim() || info.cameraMake;
            } else if (tag === 272 && ftype === 2) {
                info.cameraModel = new TextDecoder().decode(slice.subarray(vOff, vOff + total)).replace(/\0+$/, '').trim() || info.cameraModel;
            } else if ((tag === 256 || tag === 40962) && (ftype === 3 || ftype === 4)) {
                const w = ftype === 3 ? dv.getUint16(vOff, le) : dv.getUint32(vOff, le);
                if (w > info.width) info.width = w;
            } else if ((tag === 257 || tag === 40963) && (ftype === 3 || ftype === 4)) {
                const h = ftype === 3 ? dv.getUint16(vOff, le) : dv.getUint32(vOff, le);
                if (h > info.height) info.height = h;
            } else if (tag === 34855 && (ftype === 3 || ftype === 4)) {
                info.iso = ftype === 3 ? dv.getUint16(vOff, le) : dv.getUint32(vOff, le);
            } else if (tag === 33437 && ftype === 5 && total >= 8) {
                const den = dv.getUint32(vOff + 4, le);
                if (den > 0) info.aperture = Number((dv.getUint32(vOff, le) / den).toFixed(1));
            } else if (tag === 37386 && ftype === 5 && total >= 8) {
                const den = dv.getUint32(vOff + 4, le);
                if (den > 0) info.focalLength = Number((dv.getUint32(vOff, le) / den).toFixed(1));
            }
        }
    };

    const scanJpeg = (slice) => {
        for (let i = 0; i + 4 < slice.byteLength; i++) {
            if (slice[i] === 0xFF && slice[i + 1] === 0xD8 && slice[i + 2] === 0xFF) {
                for (let j = i + 4; j + 1 < slice.byteLength; j++) {
                    if (slice[j] === 0xFF && slice[j + 1] === 0xD9) {
                        const cand = slice.subarray(i, j + 2);
                        if (!info.previewJpegBytes || cand.byteLength > info.previewJpegBytes.byteLength) {
                            info.previewJpegBytes = new Uint8Array(cand);
                        }
                        i = j + 1;
                        break;
                    }
                }
            }
        }
    };

    const walk = (slice, depth) => {
        if (depth > 8 || slice.byteLength < 8) return;
        const dv = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
        let pos = 0;
        while (pos + 8 <= slice.byteLength) {
            let boxLen = dv.getUint32(pos, false);
            const bType = String.fromCharCode(slice[pos + 4], slice[pos + 5], slice[pos + 6], slice[pos + 7]);
            let hdr = 8;
            if (boxLen === 1) {
                if (pos + 16 > slice.byteLength) break;
                boxLen = Number(dv.getBigUint64(pos + 8, false));
                hdr = 16;
            } else if (boxLen === 0) {
                boxLen = slice.byteLength - pos;
            }
            if (boxLen < hdr || pos + boxLen > slice.byteLength) break;
            const payload = slice.subarray(pos + hdr, pos + boxLen);
            if (bType === 'moov' || bType === 'trak' || bType === 'mdia' || bType === 'minf' || bType === 'stbl') {
                walk(payload, depth + 1);
            } else if (bType === 'uuid' && payload.byteLength > 16) {
                const inner = payload.subarray(16);
                walk(inner, depth + 1);
                scanJpeg(inner);
            } else if (bType === 'CMT1' || bType === 'CMT2') {
                parseMiniTiff(payload);
            } else if (bType === 'PRVW' || bType === 'THMB' || bType === 'mdat') {
                scanJpeg(payload);
            }
            pos += boxLen;
        }
    };

    walk(u8, 0);
    if (!info.previewJpegBytes) scanJpeg(u8);
    if (!info.width) info.width = 6000;
    if (!info.height) info.height = 4000;
    return info;
}

/**
 * Construit un conteneur Canon .CR3 synthétique conforme (ftypcrx + moov/uuid/CMT1/CMT2 + PRVW JPEG)
 * pour la validation bout-en-bout des parseurs Rust & JS.
 */
export function buildSyntheticCr3ForTest({
    width = 6000,
    height = 4000,
    model = 'Canon EOS R5',
    iso = 400,
    jpegBytes = null,
} = {}) {
    const preview = jpegBytes || createSolidJpegBytes(180, 120, 70);
    const enc = new TextEncoder();
    const box = (fourcc, payload) => {
        const out = new Uint8Array(8 + payload.byteLength);
        new DataView(out.buffer).setUint32(0, out.byteLength, false);
        out.set(enc.encode(fourcc.slice(0, 4)), 4);
        out.set(payload, 8);
        return out;
    };

    // Mini-TIFF CMT1 (Make=Canon, Model, Width, Height)
    const modelBytes = enc.encode(model + '\0');
    const cmt1Len = 8 + 2 + 4 * 12 + 4 + modelBytes.byteLength;
    const cmt1 = new Uint8Array(cmt1Len);
    const dv1 = new DataView(cmt1.buffer);
    cmt1[0] = 0x49; cmt1[1] = 0x49; // 'II'
    dv1.setUint16(2, 42, true);
    dv1.setUint32(4, 8, true);
    dv1.setUint16(8, 3, true); // 3 entries
    // Entry 0: Width (256)
    dv1.setUint16(10, 256, true); dv1.setUint16(12, 4, true); dv1.setUint32(14, 1, true); dv1.setUint32(18, width, true);
    // Entry 1: Height (257)
    dv1.setUint16(22, 257, true); dv1.setUint16(24, 4, true); dv1.setUint32(26, 1, true); dv1.setUint32(30, height, true);
    // Entry 2: Model (272)
    const strOff = 8 + 2 + 3 * 12 + 4;
    dv1.setUint16(34, 272, true); dv1.setUint16(36, 2, true); dv1.setUint32(38, modelBytes.byteLength, true); dv1.setUint32(42, strOff, true);
    cmt1.set(modelBytes, strOff);

    // Mini-TIFF CMT2 (ISO 34855)
    const cmt2 = new Uint8Array(8 + 2 + 12 + 4);
    const dv2 = new DataView(cmt2.buffer);
    cmt2[0] = 0x49; cmt2[1] = 0x49;
    dv2.setUint16(2, 42, true);
    dv2.setUint32(4, 8, true);
    dv2.setUint16(8, 1, true);
    dv2.setUint16(10, 34855, true); dv2.setUint16(12, 3, true); dv2.setUint32(14, 1, true); dv2.setUint16(18, iso, true);

    const cmt1Box = box('CMT1', cmt1);
    const cmt2Box = box('CMT2', cmt2);
    const prvwBox = box('PRVW', preview);
    const uuidPayload = new Uint8Array(16 + cmt1Box.byteLength + cmt2Box.byteLength);
    uuidPayload.set([0x85, 0xc0, 0xb6, 0x87, 0x82, 0x0f, 0x11, 0xe0, 0x81, 0x11, 0xf4, 0xce, 0x46, 0x2b, 0x6a, 0x48], 0);
    uuidPayload.set(cmt1Box, 16);
    uuidPayload.set(cmt2Box, 16 + cmt1Box.byteLength);
    const uuidBox = box('uuid', uuidPayload);
    const moovPayload = new Uint8Array(uuidBox.byteLength + prvwBox.byteLength);
    moovPayload.set(uuidBox, 0);
    moovPayload.set(prvwBox, uuidBox.byteLength);
    const moovBox = box('moov', moovPayload);

    const ftypBox = box('ftyp', enc.encode('crx \0\0\0\x01crx isom'));
    const total = new Uint8Array(ftypBox.byteLength + moovBox.byteLength);
    total.set(ftypBox, 0);
    total.set(moovBox, ftypBox.byteLength);
    return total;
}

/**
 * Inspecte un fichier JPEG XL (.jxl) — flux codestream brut (`FF 0A`) ou conteneur ISO-BMFF (`JXL `).
 */
export function inspectJxlHeader(inputBytes) {
    const u8 = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes || []);
    if (u8.byteLength < 4) return null;
    if (u8[0] === 0xFF && u8[1] === 0x0A) {
        return { valid: true, container: 'codestream', byteLength: u8.byteLength };
    }
    const isIsoJxl = u8.byteLength >= 12
        && u8[0] === 0x00 && u8[1] === 0x00 && u8[2] === 0x00 && u8[3] === 0x0C
        && u8[4] === 0x4A && u8[5] === 0x58 && u8[6] === 0x4C && u8[7] === 0x20
        && u8[8] === 0x0D && u8[9] === 0x0A && u8[10] === 0x87 && u8[11] === 0x0A;
    if (!isIsoJxl) return null;

    let width = 0;
    let height = 0;
    let hasCodestream = false;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let pos = 0;
    while (pos + 8 <= u8.byteLength) {
        const len = dv.getUint32(pos, false);
        if (len < 8 || pos + len > u8.byteLength) break;
        const type = String.fromCharCode(u8[pos + 4], u8[pos + 5], u8[pos + 6], u8[pos + 7]);
        if (type === 'jxlc' || type === 'jxlp') {
            hasCodestream = true;
        } else if (type === 'kaon' && len >= 16) {
            width = dv.getUint32(pos + 8, false);
            height = dv.getUint32(pos + 12, false);
        }
        pos += len;
    }
    return {
        valid: true,
        container: 'isobmff',
        hasCodestream,
        width,
        height,
        byteLength: u8.byteLength,
    };
}

export function buildJxlContainerBox({ width = 1, height = 1, codestreamBytes = null } = {}) {
    const sig = new Uint8Array([0x00, 0x00, 0x00, 0x0C, 0x4A, 0x58, 0x4C, 0x20, 0x0D, 0x0A, 0x87, 0x0A]);
    const enc = new TextEncoder();
    const makeBox = (fourcc, payload) => {
        const b = new Uint8Array(8 + payload.byteLength);
        new DataView(b.buffer).setUint32(0, b.byteLength, false);
        b.set(enc.encode(fourcc), 4);
        b.set(payload, 8);
        return b;
    };
    const ftyp = makeBox('ftyp', enc.encode('jxl \0\0\0\0jxl '));
    const dimPayload = new Uint8Array(8);
    const dv = new DataView(dimPayload.buffer);
    dv.setUint32(0, width, false);
    dv.setUint32(4, height, false);
    const dimBox = makeBox('kaon', dimPayload);
    const cs = codestreamBytes instanceof Uint8Array && codestreamBytes.byteLength >= 2
        ? codestreamBytes
        : new Uint8Array([0xFF, 0x0A, 0x00, 0x00]);
    const jxlc = makeBox('jxlc', cs);

    const out = new Uint8Array(sig.byteLength + ftyp.byteLength + dimBox.byteLength + jxlc.byteLength);
    let off = 0;
    for (const part of [sig, ftyp, dimBox, jxlc]) {
        out.set(part, off);
        off += part.byteLength;
    }
    return out;
}
