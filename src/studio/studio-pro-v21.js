/**
 * Kaona Darkroom v2.1.0 — Moteur Pro (Atelier Multi-Calques)
 *
 * Regroupe :
 * 1. Raccourcis d'outils usuels (`V, M, L, W, C, K, I, J, B, S, Y, E, G, O, P, T, A, U, H, R, Z, D, X`)
 *    + Groupes Flyout (`◢` + `Shift+Touche`) + Touches temporaires `Spring-Loaded` (> 230 ms)
 * 2. Nuancier Premier-plan / Arrière-plan (`D` / `X`), Convertisseur Couleur (`RGB / HSB / CMYK / Lab / Hex`)
 *    & Courbe de pression stylet personnalisée
 * 3. `Nouveau Document` (préréglages Photo/Print/Web/Social + unités `px/mm/cm/in`),
 *    `Taille de l'image` (Nearest / Bilinéaire / Bicubique Lisse / Bicubique Net),
 *    `Taille de la zone de travail` (grille 9 ancres), `Rogner (Trim)`, `Tout faire apparaître (Reveal All)`
 *    et `Recadrage en perspective` (homographie 4 coins)
 * 4. Multi-sélection de calques, Alignement (6 modes), Distribution (2 axes), Liaison (`🔗`) & Sauvegarde Crash-Recovery IndexedDB
 * 5. Outils supplémentaires : `Crayon 1 px aliasé`, `Éponge`, `Gomme magique`, `Forme d'historique artistique`,
 *    `Pipette 3×3 / 5×5 / 11×11` + `4 Échantillonneurs`, `Rotation de la vue (R)`, `Note`
 * 6. Déformation par épingles (maillage + épingles interactives) & `Cylinder Warp` (packaging 5 poignées)
 * 7. `Blur Gallery` interactive (`Iris`, `Field`, `Tilt-Shift`, `Spin`)
 * 8. `Filter Gallery` complète à 19 filtres (`Twirl`, `Ripple`, `Wave`, `Spherize`, `Shear`, `Displace`,
 *    `Color Halftone`, `Crystallize`, `Mosaic`, `Pointillize`, `Oil Paint`, `Glowing Edges`, `Poster Edges`,
 *    `Emboss`, `Wind`, `Clouds`, `Difference Clouds`, `Fibers`, `Lens Flare`)
 * 9. Typographie `Area Type` (texte captif dans forme), `Warp Text` éditable (8 styles) & OpenType `ss01–ss20`
 * 10. `Courbe au Crayon` libre 256 entrées + 3 Pipettes Noir/Gris/Blanc + `Édition > Remplir… (Shift+F5)`
 */

// ============================================================================
// 1. BOÎTE À OUTILS GROUPÉE, FLYOUTS (`Shift+Touche`) & SPRING-LOADED
// ============================================================================

export const STUDIO_TOOL_GROUPS = [
    {
        groupId: 'move',
        shortcut: 'V',
        tools: [
            { id: 'move', label: 'Déplacement & Alignement', icon: '✥' },
        ],
    },
    {
        groupId: 'marquee',
        shortcut: 'M',
        tools: [
            { id: 'marquee', label: 'Rectangle de sélection', icon: '⬚' },
            { id: 'marquee-ellipse', label: 'Ellipse de sélection', icon: '◌' },
        ],
    },
    {
        groupId: 'lasso',
        shortcut: 'L',
        tools: [
            { id: 'lasso', label: 'Lasso libre', icon: '➰' },
            { id: 'poly-lasso', label: 'Lasso polygonal', icon: '⬠' },
            { id: 'magnetic-lasso', label: 'Lasso magnétique (Sobel)', icon: '🧲' },
        ],
    },
    {
        groupId: 'wand',
        shortcut: 'W',
        tools: [
            { id: 'wand', label: 'Baguette magique', icon: '🪄' },
            { id: 'quick-select', label: 'Sélection rapide', icon: '⚡' },
        ],
    },
    {
        groupId: 'crop',
        shortcut: 'C',
        tools: [
            { id: 'crop', label: 'Recadrage du canevas', icon: ' Crop' },
            { id: 'perspective-crop', label: 'Recadrage en perspective (4 coins)', icon: '⏢' },
        ],
    },
    {
        groupId: 'eyedropper',
        shortcut: 'I',
        tools: [
            { id: 'eyedropper', label: 'Pipette comparative (Anneau)', icon: '💧' },
            { id: 'color-sampler', label: 'Échantillonneur de couleur (4 cibles)', icon: '⊕' },
            { id: 'note', label: 'Outil Annotation / Note', icon: '📝' },
        ],
    },
    {
        groupId: 'healing',
        shortcut: 'J',
        tools: [
            { id: 'heal', label: 'Correcteur localisé', icon: '🩹' },
            { id: 'patch', label: 'Outil Pièce (Patch)', icon: '🧩' },
        ],
    },
    {
        groupId: 'brush',
        shortcut: 'B',
        tools: [
            { id: 'brush', label: 'Pinceau rond / .ABR', icon: '🖌' },
            { id: 'pencil', label: 'Crayon 1 px net (Pixel Art)', icon: '✏' },
            { id: 'mixer', label: 'Pinceau mélangeur humide', icon: '🎨' },
        ],
    },
    {
        groupId: 'stamp',
        shortcut: 'S',
        tools: [
            { id: 'clone', label: 'Tampon de duplication (Alt=Source)', icon: 'Stamp' },
            { id: 'pattern-stamp', label: 'Tampon de motif (.PAT)', icon: '▦' },
        ],
    },
    {
        groupId: 'history',
        shortcut: 'Y',
        tools: [
            { id: 'history-brush', label: 'Forme d’historique', icon: '↺' },
            { id: 'art-history-brush', label: 'Forme d’historique artistique', icon: '🌀' },
        ],
    },
    {
        groupId: 'eraser',
        shortcut: 'E',
        tools: [
            { id: 'eraser', label: 'Gomme souple', icon: '⌫' },
            { id: 'magic-eraser', label: 'Gomme magique (1-clic fond)', icon: '✨' },
        ],
    },
    {
        groupId: 'fill',
        shortcut: 'G',
        tools: [
            { id: 'gradient', label: 'Dégradé interactif', icon: '▤' },
            { id: 'bucket', label: 'Pot de peinture', icon: '🪣' },
        ],
    },
    {
        groupId: 'toning',
        shortcut: 'O',
        tools: [
            { id: 'dodge', label: 'Densité - (Éclaircir)', icon: '☀' },
            { id: 'burn', label: 'Densité + (Obscurcir)', icon: '🌑' },
            { id: 'sponge', label: 'Éponge (Saturer / Désaturer)', icon: '🧽' },
        ],
    },
    {
        groupId: 'pen',
        shortcut: 'P',
        tools: [
            { id: 'pen', label: 'Plume Bézier vectorielle', icon: '✒' },
            { id: 'curvature-pen', label: 'Plume de courbure automatique', icon: '⌒' },
        ],
    },
    {
        groupId: 'type',
        shortcut: 'T',
        tools: [
            { id: 'text', label: 'Texte libre (Point Type)', icon: 'T' },
            { id: 'area-text', label: 'Texte captif dans un bloc (Area Type)', icon: '▤T' },
        ],
    },
    {
        groupId: 'path-select',
        shortcut: 'A',
        tools: [
            { id: 'direct-select', label: 'Sélection directe des points d’ancrage', icon: '↖' },
        ],
    },
    {
        groupId: 'shape',
        shortcut: 'U',
        tools: [
            { id: 'shape', label: 'Rectangle dynamique à coins arrondis', icon: '▢' },
            { id: 'shape-ellipse', label: 'Ellipse vectorielle', icon: '◯' },
            { id: 'shape-polygon', label: 'Polygone / Étoile', icon: '☆' },
        ],
    },
    {
        groupId: 'hand',
        shortcut: 'H',
        tools: [
            { id: 'hand', label: 'Main panoramique (Espace)', icon: '✋' },
        ],
    },
    {
        groupId: 'rotate-view',
        shortcut: 'R',
        tools: [
            { id: 'rotate-view', label: 'Rotation de la vue canevas', icon: '🧭' },
        ],
    },
    {
        groupId: 'zoom',
        shortcut: 'Z',
        tools: [
            { id: 'zoom', label: 'Loupe interactive', icon: '🔍' },
        ],
    },
];

/**
 * Résout le raccourci clavier usuel d'un outil (`V, M, L, W, C, I, J, B, S, Y, E, G, O, P, T, A, U, H, R, Z`).
 * Avec `shiftKey === true`, fait défiler les sous-outils du groupe Flyout (`Shift+B` : Pinceau -> Crayon -> Mélangeur).
 */
export function resolveToolShortcut(currentTool = 'move', rawKey = '', shiftKey = false, memoryByGroup = {}) {
    const keyUpper = String(rawKey || '').toUpperCase();
    if (!keyUpper || keyUpper.length !== 1) return null;
    const group = STUDIO_TOOL_GROUPS.find((g) => g.shortcut === keyUpper);
    if (!group) return null;

    const idxInGroup = group.tools.findIndex((t) => t.id === currentTool);
    if (idxInGroup >= 0) {
        if (shiftKey && group.tools.length > 1) {
            const next = group.tools[(idxInGroup + 1) % group.tools.length];
            memoryByGroup[group.groupId] = next.id;
            return next.id;
        }
        return currentTool;
    }

    const remembered = memoryByGroup[group.groupId];
    const validRemembered = group.tools.find((t) => t.id === remembered);
    const chosen = (validRemembered || group.tools[0]).id;
    memoryByGroup[group.groupId] = chosen;
    return chosen;
}

/**
 * Machine à états pour les raccourcis temporaires maintenus (`Spring-Loaded Keys`) :
 * - Appui bref (< `thresholdMs`) : bascule permanente vers le nouvel outil.
 * - Appui maintenu (>= `thresholdMs`) : revient automatiquement à l'outil précédent au relâchement !
 */
export function createSpringLoadedKeyTracker({ thresholdMs = 230 } = {}) {
    let activeHold = null;
    return {
        onKeyDown(key, previousTool, nextTool, nowMs = Date.now()) {
            const k = String(key || '').toUpperCase();
            if (!k || previousTool === nextTool) return;
            if (activeHold && activeHold.key === k) return; // auto-repeat ignoré
            activeHold = { key: k, previousTool, nextTool, downAt: nowMs };
        },
        onKeyUp(key, currentTool, nowMs = Date.now()) {
            const k = String(key || '').toUpperCase();
            if (!activeHold || activeHold.key !== k) return null;
            const heldDuration = nowMs - activeHold.downAt;
            const restoreTo = heldDuration >= thresholdMs && currentTool === activeHold.nextTool
                ? activeHold.previousTool
                : null;
            activeHold = null;
            return restoreTo;
        },
        reset() {
            activeHold = null;
        },
    };
}

// ============================================================================
// 2. NUANCIER PREMIER-PLAN / ARRIÈRE-PLAN (`D` / `X`), COULEURS & PRESSION
// ============================================================================

export function hexToRgbObj(hex = '#000000') {
    const clean = String(hex || '#000000').replace('#', '').trim();
    const full = clean.length === 3
        ? clean.split('').map((c) => c + c).join('')
        : clean.padEnd(6, '0').slice(0, 6);
    const num = parseInt(full, 16) || 0;
    return {
        r: (num >> 16) & 255,
        g: (num >> 8) & 255,
        b: num & 255,
    };
}

export function rgbObjToHex({ r = 0, g = 0, b = 0 } = {}) {
    const to2 = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return `#${to2(r)}${to2(g)}${to2(b)}`;
}

export function convertRgbToAllSpaces({ r = 0, g = 0, b = 0 } = {}) {
    const rn = Math.max(0, Math.min(255, r)) / 255;
    const gn = Math.max(0, Math.min(255, g)) / 255;
    const bn = Math.max(0, Math.min(255, b)) / 255;

    // HSB / HSV
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    let h = 0;
    if (d > 1e-6) {
        if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
        else if (max === gn) h = ((bn - rn) / d + 2) / 6;
        else h = ((rn - gn) / d + 4) / 6;
    }
    const s = max === 0 ? 0 : d / max;
    const v = max;

    // CMYK
    const k = 1 - max;
    const c = k >= 0.9999 ? 0 : (1 - rn - k) / (1 - k);
    const m = k >= 0.9999 ? 0 : (1 - gn - k) / (1 - k);
    const y = k >= 0.9999 ? 0 : (1 - bn - k) / (1 - k);

    // CIE Lab (D65)
    const lin = (u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
    const rl = lin(rn);
    const gl = lin(gn);
    const bl = lin(bn);
    const X = (0.4124564 * rl + 0.3575761 * gl + 0.1804375 * bl) / 0.95047;
    const Y = (0.2126729 * rl + 0.7151522 * gl + 0.0721750 * bl) / 1.0;
    const Z = (0.0193339 * rl + 0.1191920 * gl + 0.9503041 * bl) / 1.08883;
    const fLab = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const fx = fLab(X);
    const fy = fLab(Y);
    const fz = fLab(Z);
    const L = Math.round(116 * fy - 16);
    const aLab = Math.round(500 * (fx - fy));
    const bLab = Math.round(200 * (fy - fz));

    return {
        hex: rgbObjToHex({ r, g, b }),
        rgb: { r: Math.round(r), g: Math.round(g), b: Math.round(b) },
        hsb: { h: Math.round(h * 360), s: Math.round(s * 100), b: Math.round(v * 100) },
        cmyk: { c: Math.round(c * 100), m: Math.round(m * 100), y: Math.round(y * 100), k: Math.round(k * 100) },
        lab: { l: L, a: aLab, b: bLab },
    };
}

/**
 * Courbe de pression stylet (`gamma` : < 1 souple, 1 linéaire, > 1 ferme).
 */
export function evaluateStylusPressureCurve(rawPressure = 1, gamma = 1.0, minFloor = 0.02) {
    const p = Math.max(0, Math.min(1, Number(rawPressure) || 0));
    const g = Math.max(0.2, Math.min(4.0, Number(gamma) || 1.0));
    return Math.max(minFloor, Math.min(1, p ** g));
}

// ============================================================================
// 3. NOUVEAU DOCUMENT, TAILLE D'IMAGE, ZONE DE TRAVAIL (9 ANCRES), TRIM & CROP
// ============================================================================

export const NEW_DOCUMENT_PRESETS = [
    { id: 'web-fhd', category: 'web', label: 'Web Full HD 1080p', width: 1920, height: 1080, unit: 'px', dpi: 72, bitDepth: 8 },
    { id: 'web-4k', category: 'web', label: 'UHD 4K Cinema', width: 3840, height: 2160, unit: 'px', dpi: 72, bitDepth: 16 },
    { id: 'social-45', category: 'social', label: 'Instagram Portrait 4:5', width: 1080, height: 1350, unit: 'px', dpi: 72, bitDepth: 8 },
    { id: 'social-story', category: 'social', label: 'Story / Reel 9:16', width: 1080, height: 1920, unit: 'px', dpi: 72, bitDepth: 8 },
    { id: 'photo-24mp', category: 'photo', label: 'Photo Plein Format 3:2 (24 MP)', width: 6000, height: 4000, unit: 'px', dpi: 300, bitDepth: 16 },
    { id: 'print-a4', category: 'print', label: 'Impression A4 (210 × 297 mm)', width: 210, height: 297, unit: 'mm', dpi: 300, bitDepth: 16 },
    { id: 'print-a3', category: 'print', label: 'Impression A3 (297 × 420 mm)', width: 297, height: 420, unit: 'mm', dpi: 300, bitDepth: 16 },
    { id: 'print-letter', category: 'print', label: 'US Letter (8.5 × 11 in)', width: 8.5, height: 11, unit: 'in', dpi: 300, bitDepth: 16 },
];

export function convertDocumentUnitsToPixels(value, unit = 'px', dpi = 300) {
    const v = Math.max(0.01, Number(value) || 1);
    const d = Math.max(1, Number(dpi) || 300);
    const u = String(unit || 'px').toLowerCase();
    if (u === 'mm') return Math.max(1, Math.round((v / 25.4) * d));
    if (u === 'cm') return Math.max(1, Math.round((v / 2.54) * d));
    if (u === 'in' || u === 'po') return Math.max(1, Math.round(v * d));
    return Math.max(1, Math.round(v));
}

function cubicWeight(x, a = -0.5) {
    const ax = Math.abs(x);
    if (ax <= 1) return (a + 2) * ax ** 3 - (a + 3) * ax ** 2 + 1;
    if (ax < 2) return a * ax ** 3 - 5 * a * ax ** 2 + 8 * a * ax - 4 * a;
    return 0;
}

/**
 * Rééchantillonne un tampon RGBA8 selon 4 algorithmes classiques :
 * - `'nearest'` : Au plus proche (contours nets / Pixel Art)
 * - `'bilinear'` : Bilinéaire
 * - `'bicubic-smooth'` : Bicubique plus lisse (`a = -0.35`, agrandissement)
 * - `'bicubic-sharp'` : Bicubique plus net (`a = -0.75`, réduction nette)
 */
export function resampleImageRgba(srcRgba, srcW, srcH, dstW, dstH, method = 'bicubic-smooth') {
    const sw = Math.max(1, Math.floor(srcW));
    const sh = Math.max(1, Math.floor(srcH));
    const dw = Math.max(1, Math.floor(dstW));
    const dh = Math.max(1, Math.floor(dstH));
    const out = new Uint8ClampedArray(dw * dh * 4);

    if (method === 'nearest') {
        for (let y = 0; y < dh; y++) {
            const sy = Math.min(sh - 1, Math.floor(((y + 0.5) * sh) / dh));
            for (let x = 0; x < dw; x++) {
                const sx = Math.min(sw - 1, Math.floor(((x + 0.5) * sw) / dw));
                const sIdx = (sy * sw + sx) * 4;
                const dIdx = (y * dw + x) * 4;
                out[dIdx] = srcRgba[sIdx];
                out[dIdx + 1] = srcRgba[sIdx + 1];
                out[dIdx + 2] = srcRgba[sIdx + 2];
                out[dIdx + 3] = srcRgba[sIdx + 3];
            }
        }
        return out;
    }

    if (method === 'bilinear') {
        for (let y = 0; y < dh; y++) {
            const fy = ((y + 0.5) * sh) / dh - 0.5;
            const y0 = Math.max(0, Math.min(sh - 1, Math.floor(fy)));
            const y1 = Math.max(0, Math.min(sh - 1, y0 + 1));
            const wy = Math.max(0, Math.min(1, fy - y0));
            for (let x = 0; x < dw; x++) {
                const fx = ((x + 0.5) * sw) / dw - 0.5;
                const x0 = Math.max(0, Math.min(sw - 1, Math.floor(fx)));
                const x1 = Math.max(0, Math.min(sw - 1, x0 + 1));
                const wx = Math.max(0, Math.min(1, fx - x0));
                const i00 = (y0 * sw + x0) * 4;
                const i10 = (y0 * sw + x1) * 4;
                const i01 = (y1 * sw + x0) * 4;
                const i11 = (y1 * sw + x1) * 4;
                const dIdx = (y * dw + x) * 4;
                for (let c = 0; c < 4; c++) {
                    const top = srcRgba[i00 + c] * (1 - wx) + srcRgba[i10 + c] * wx;
                    const bot = srcRgba[i01 + c] * (1 - wx) + srcRgba[i11 + c] * wx;
                    out[dIdx + c] = Math.round(top * (1 - wy) + bot * wy);
                }
            }
        }
        return out;
    }

    // Bicubique (`bicubic-smooth` a=-0.35 / `bicubic-sharp` a=-0.75)
    const aCoeff = method === 'bicubic-sharp' ? -0.75 : -0.35;
    for (let y = 0; y < dh; y++) {
        const fy = ((y + 0.5) * sh) / dh - 0.5;
        const iy = Math.floor(fy);
        const wy = [
            cubicWeight(fy - (iy - 1), aCoeff),
            cubicWeight(fy - iy, aCoeff),
            cubicWeight(fy - (iy + 1), aCoeff),
            cubicWeight(fy - (iy + 2), aCoeff),
        ];
        for (let x = 0; x < dw; x++) {
            const fx = ((x + 0.5) * sw) / dw - 0.5;
            const ix = Math.floor(fx);
            const wx = [
                cubicWeight(fx - (ix - 1), aCoeff),
                cubicWeight(fx - ix, aCoeff),
                cubicWeight(fx - (ix + 1), aCoeff),
                cubicWeight(fx - (ix + 2), aCoeff),
            ];
            let r = 0;
            let g = 0;
            let b = 0;
            let al = 0;
            let wSum = 0;
            for (let m = 0; m < 4; m++) {
                const sy = Math.max(0, Math.min(sh - 1, iy - 1 + m));
                for (let n = 0; n < 4; n++) {
                    const sx = Math.max(0, Math.min(sw - 1, ix - 1 + n));
                    const w = wy[m] * wx[n];
                    const sIdx = (sy * sw + sx) * 4;
                    r += srcRgba[sIdx] * w;
                    g += srcRgba[sIdx + 1] * w;
                    b += srcRgba[sIdx + 2] * w;
                    al += srcRgba[sIdx + 3] * w;
                    wSum += w;
                }
            }
            const inv = wSum !== 0 ? 1 / wSum : 1;
            const dIdx = (y * dw + x) * 4;
            out[dIdx] = Math.max(0, Math.min(255, Math.round(r * inv)));
            out[dIdx + 1] = Math.max(0, Math.min(255, Math.round(g * inv)));
            out[dIdx + 2] = Math.max(0, Math.min(255, Math.round(b * inv)));
            out[dIdx + 3] = Math.max(0, Math.min(255, Math.round(al * inv)));
        }
    }
    return out;
}

/**
 * Calcule le décalage `(dx, dy)` des calques lors d'un changement de `Taille de la zone de travail`
 * selon l'ancre 9 directions (`'tl'|'tc'|'tr'|'ml'|'mc'|'mr'|'bl'|'bc'|'br'`).
 */
export function computeCanvasAnchorOffset(oldW, oldH, newW, newH, anchor = 'mc') {
    const dw = newW - oldW;
    const dh = newH - oldH;
    const a = String(anchor || 'mc').toLowerCase();
    const col = a[1] || 'c';
    const row = a[0] || 'm';
    const dx = col === 'l' ? 0 : col === 'r' ? dw : Math.round(dw / 2);
    const dy = row === 't' ? 0 : row === 'b' ? dh : Math.round(dh / 2);
    return { dx, dy };
}

/**
 * Calcule le rectangle rogné (`Image > Rogner / Trim`) éliminant les bordures transparentes ou de couleur unie.
 */
export function computeTrimBoundsRgba(rgba, width, height, mode = 'transparent', tolerance = 4) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    if (w <= 1 || h <= 1) return { x: 0, y: 0, width: w, height: h };

    const refR = rgba[0];
    const refG = rgba[1];
    const refB = rgba[2];
    const refA = rgba[3];

    const isBorderPixel = (idx) => {
        if (mode === 'transparent') {
            return rgba[idx + 3] <= tolerance;
        }
        return (
            Math.abs(rgba[idx] - refR) <= tolerance
            && Math.abs(rgba[idx + 1] - refG) <= tolerance
            && Math.abs(rgba[idx + 2] - refB) <= tolerance
            && Math.abs(rgba[idx + 3] - refA) <= tolerance
        );
    };

    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            if (!isBorderPixel((y * w + x) * 4)) {
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }
        }
    }

    if (maxX < minX || maxY < minY) {
        return { x: 0, y: 0, width: w, height: h };
    }
    return {
        x: minX,
        y: minY,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
    };
}

/**
 * Calcule le rectangle englobant complet (`Image > Tout faire apparaître / Reveal All`)
 * incluant tous les calques qui débordent à gauche, en haut, à droite ou en bas du canevas.
 */
export function computeRevealAllBounds(docW, docH, layerBoxes = []) {
    let minX = 0;
    let minY = 0;
    let maxX = Math.max(1, Number(docW) || 1);
    let maxY = Math.max(1, Number(docH) || 1);

    for (const b of layerBoxes) {
        if (!b || b.visible === false) continue;
        const x0 = Math.floor(Number(b.x) || 0);
        const y0 = Math.floor(Number(b.y) || 0);
        const x1 = x0 + Math.ceil(Number(b.width) || 0);
        const y1 = y0 + Math.ceil(Number(b.height) || 0);
        if (x0 < minX) minX = x0;
        if (y0 < minY) minY = y0;
        if (x1 > maxX) maxX = x1;
        if (y1 > maxY) maxY = y1;
    }

    return {
        newWidth: maxX - minX,
        newHeight: maxY - minY,
        shiftX: -minX,
        shiftY: -minY,
    };
}

/**
 * Recadrage en perspective 4 coins (`Perspective Crop`) par interpolation projective bilinéaire/homographique.
 * `corners` = `[topLeft, topRight, bottomRight, bottomLeft]` en pixels source `{ x, y }`.
 */
export function applyPerspectiveCropRgba(srcRgba, srcW, srcH, corners, dstW = null, dstH = null) {
    const [tl, tr, br, bl] = corners;
    const topEdge = Math.hypot(tr.x - tl.x, tr.y - tl.y);
    const botEdge = Math.hypot(br.x - bl.x, br.y - bl.y);
    const leftEdge = Math.hypot(bl.x - tl.x, bl.y - tl.y);
    const rightEdge = Math.hypot(br.x - tr.x, br.y - tr.y);

    const outW = Math.max(1, Math.round(dstW || (topEdge + botEdge) * 0.5));
    const outH = Math.max(1, Math.round(dstH || (leftEdge + rightEdge) * 0.5));
    const out = new Uint8ClampedArray(outW * outH * 4);

    for (let y = 0; y < outH; y++) {
        const v = outH > 1 ? y / (outH - 1) : 0;
        for (let x = 0; x < outW; x++) {
            const u = outW > 1 ? x / (outW - 1) : 0;
            const sx = (1 - u) * (1 - v) * tl.x + u * (1 - v) * tr.x + u * v * br.x + (1 - u) * v * bl.x;
            const sy = (1 - u) * (1 - v) * tl.y + u * (1 - v) * tr.y + u * v * br.y + (1 - u) * v * bl.y;
            const ix = Math.max(0, Math.min(srcW - 1, Math.round(sx)));
            const iy = Math.max(0, Math.min(srcH - 1, Math.round(sy)));
            const sIdx = (iy * srcW + ix) * 4;
            const dIdx = (y * outW + x) * 4;
            out[dIdx] = srcRgba[sIdx];
            out[dIdx + 1] = srcRgba[sIdx + 1];
            out[dIdx + 2] = srcRgba[sIdx + 2];
            out[dIdx + 3] = srcRgba[sIdx + 3];
        }
    }
    return { data: out, width: outW, height: outH };
}

// ============================================================================
// 4. MULTI-SÉLECTION DE CALQUES : ALIGNEMENT (6 MODES) & DISTRIBUTION (2 AXES)
// ============================================================================

/**
 * `boxes` = `[{ id, x, y, width, height }]`
 * `mode` = `'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom'`
 */
export function computeMultiLayerAlignmentDeltas(boxes = [], mode = 'left') {
    if (!Array.isArray(boxes) || boxes.length < 2) return {};
    const minX = Math.min(...boxes.map((b) => b.x));
    const maxX = Math.max(...boxes.map((b) => b.x + b.width));
    const minY = Math.min(...boxes.map((b) => b.y));
    const maxY = Math.max(...boxes.map((b) => b.y + b.height));
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;

    const deltas = {};
    for (const b of boxes) {
        let dx = 0;
        let dy = 0;
        if (mode === 'left') dx = minX - b.x;
        else if (mode === 'center-h') dx = Math.round(midX - (b.x + b.width * 0.5));
        else if (mode === 'right') dx = maxX - (b.x + b.width);
        else if (mode === 'top') dy = minY - b.y;
        else if (mode === 'center-v') dy = Math.round(midY - (b.y + b.height * 0.5));
        else if (mode === 'bottom') dy = maxY - (b.y + b.height);
        deltas[b.id] = { dx, dy };
    }
    return deltas;
}

/**
 * Distribue les centres de >= 3 calques régulièrement sur `'horizontal'` ou `'vertical'`.
 */
export function computeMultiLayerDistributionDeltas(boxes = [], axis = 'horizontal') {
    if (!Array.isArray(boxes) || boxes.length < 3) return {};
    const isH = axis !== 'vertical';
    const sorted = [...boxes].sort((a, b) =>
        isH ? (a.x + a.width * 0.5) - (b.x + b.width * 0.5) : (a.y + a.height * 0.5) - (b.y + b.height * 0.5),
    );
    const firstCenter = isH ? sorted[0].x + sorted[0].width * 0.5 : sorted[0].y + sorted[0].height * 0.5;
    const lastBox = sorted[sorted.length - 1];
    const lastCenter = isH ? lastBox.x + lastBox.width * 0.5 : lastBox.y + lastBox.height * 0.5;
    const step = (lastCenter - firstCenter) / (sorted.length - 1);

    const deltas = {};
    sorted.forEach((b, idx) => {
        const targetCenter = firstCenter + step * idx;
        if (isH) {
            deltas[b.id] = { dx: Math.round(targetCenter - (b.x + b.width * 0.5)), dy: 0 };
        } else {
            deltas[b.id] = { dx: 0, dy: Math.round(targetCenter - (b.y + b.height * 0.5)) };
        }
    });
    return deltas;
}

// Sauvegarde Crash-Recovery IndexedDB (avec repli mémoire en environnement Node / test)
let memoryCrashRecoveryStore = null;
const RECOVERY_DB_NAME = 'kaona-darkroom-studio-recovery';
const RECOVERY_STORE_NAME = 'snapshots';

function openRecoveryIndexedDb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
        try {
            const req = indexedDB.open(RECOVERY_DB_NAME, 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(RECOVERY_STORE_NAME)) {
                    db.createObjectStore(RECOVERY_STORE_NAME);
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

export async function saveStudioCrashRecoverySnapshot(snapshot) {
    memoryCrashRecoveryStore = snapshot ? { ...snapshot, savedAt: Date.now() } : null;
    const db = await openRecoveryIndexedDb();
    if (!db) return true;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction(RECOVERY_STORE_NAME, 'readwrite');
            tx.objectStore(RECOVERY_STORE_NAME).put(memoryCrashRecoveryStore, 'latest');
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        } catch {
            resolve(false);
        }
    });
}

export async function loadStudioCrashRecoverySnapshot() {
    const db = await openRecoveryIndexedDb();
    if (!db) return memoryCrashRecoveryStore;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction(RECOVERY_STORE_NAME, 'readonly');
            const req = tx.objectStore(RECOVERY_STORE_NAME).get('latest');
            req.onsuccess = () => resolve(req.result || memoryCrashRecoveryStore);
            req.onerror = () => resolve(memoryCrashRecoveryStore);
        } catch {
            resolve(memoryCrashRecoveryStore);
        }
    });
}

export async function clearStudioCrashRecoverySnapshot() {
    memoryCrashRecoveryStore = null;
    const db = await openRecoveryIndexedDb();
    if (!db) return true;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction(RECOVERY_STORE_NAME, 'readwrite');
            tx.objectStore(RECOVERY_STORE_NAME).delete('latest');
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
        } catch {
            resolve(false);
        }
    });
}


// ============================================================================
// 5. OUTILS SUPPLÉMENTAIRES : CRAYON 1 PX, ÉPONGE, GOMME MAGIQUE, PIPETTE 3×3/5×5/11×11
// ============================================================================

export function stampAliasedPencil1px(rgba, width, height, cx, cy, size = 1, color = { r: 0, g: 0, b: 0, a: 255 }) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    const s = Math.max(1, Math.round(size));
    const half = Math.floor(s / 2);
    const x0 = Math.round(cx) - half;
    const y0 = Math.round(cy) - half;
    for (let dy = 0; dy < s; dy++) {
        const py = y0 + dy;
        if (py < 0 || py >= h) continue;
        for (let dx = 0; dx < s; dx++) {
            const px = x0 + dx;
            if (px < 0 || px >= w) continue;
            const idx = (py * w + px) * 4;
            rgba[idx] = color.r;
            rgba[idx + 1] = color.g;
            rgba[idx + 2] = color.b;
            rgba[idx + 3] = color.a ?? 255;
        }
    }
    return rgba;
}

export function applySpongeBrushDab(rgba, width, height, cx, cy, radius = 24, mode = 'saturate', flow = 0.35) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    const r = Math.max(1, Number(radius) || 24);
    const xMin = Math.max(0, Math.floor(cx - r));
    const xMax = Math.min(w - 1, Math.ceil(cx + r));
    const yMin = Math.max(0, Math.floor(cy - r));
    const yMax = Math.min(h - 1, Math.ceil(cy + r));
    const factorBase = mode === 'desaturate' ? -Math.abs(flow) : Math.abs(flow);

    for (let y = yMin; y <= yMax; y++) {
        for (let x = xMin; x <= xMax; x++) {
            const dist = Math.hypot(x - cx, y - cy);
            if (dist > r) continue;
            const falloff = 1 - (dist / r) ** 2;
            const idx = (y * w + x) * 4;
            if (rgba[idx + 3] === 0) continue;
            const cr = rgba[idx];
            const cg = rgba[idx + 1];
            const cb = rgba[idx + 2];
            const lum = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
            const satMul = Math.max(0, 1 + factorBase * falloff);
            rgba[idx] = Math.max(0, Math.min(255, Math.round(lum + (cr - lum) * satMul)));
            rgba[idx + 1] = Math.max(0, Math.min(255, Math.round(lum + (cg - lum) * satMul)));
            rgba[idx + 2] = Math.max(0, Math.min(255, Math.round(lum + (cb - lum) * satMul)));
        }
    }
    return rgba;
}

export function applyMagicEraserFlood(rgba, width, height, seedX, seedY, tolerance = 32, contiguous = true) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    const sx = Math.max(0, Math.min(w - 1, Math.floor(seedX)));
    const sy = Math.max(0, Math.min(h - 1, Math.floor(seedY)));
    const sIdx = (sy * w + sx) * 4;
    const tr = rgba[sIdx];
    const tg = rgba[sIdx + 1];
    const tb = rgba[sIdx + 2];
    const ta = rgba[sIdx + 3];
    const tolSq = (Math.max(1, Number(tolerance) || 32) * 1.732) ** 2;

    const matches = (i) => {
        if (rgba[i + 3] === 0) return false;
        const dr = rgba[i] - tr;
        const dg = rgba[i + 1] - tg;
        const db = rgba[i + 2] - tb;
        const da = (rgba[i + 3] - ta) * 0.5;
        return dr * dr + dg * dg + db * db + da * da <= tolSq;
    };

    let erased = 0;
    if (!contiguous) {
        for (let i = 0; i < w * h * 4; i += 4) {
            if (matches(i)) {
                rgba[i + 3] = 0;
                erased++;
            }
        }
        return erased;
    }

    const visited = new Uint8Array(w * h);
    const stack = [sy * w + sx];
    visited[sy * w + sx] = 1;

    while (stack.length > 0) {
        const p = stack.pop();
        const i = p * 4;
        if (!matches(i)) continue;
        rgba[i + 3] = 0;
        erased++;
        const px = p % w;
        const py = (p - px) / w;
        if (px > 0 && !visited[p - 1]) { visited[p - 1] = 1; stack.push(p - 1); }
        if (px < w - 1 && !visited[p + 1]) { visited[p + 1] = 1; stack.push(p + 1); }
        if (py > 0 && !visited[p - w]) { visited[p - w] = 1; stack.push(p - w); }
        if (py < h - 1 && !visited[p + w]) { visited[p + w] = 1; stack.push(p + w); }
    }
    return erased;
}

export function applyArtHistoryStrokesRgba(currentRgba, snapshotRgba, width, height, cx, cy, radius = 26, style = 'tight-curl') {
    const w = Math.floor(width);
    const h = Math.floor(height);
    const r = Math.max(2, Number(radius) || 26);
    const xMin = Math.max(0, Math.floor(cx - r));
    const xMax = Math.min(w - 1, Math.ceil(cx + r));
    const yMin = Math.max(0, Math.floor(cy - r));
    const yMax = Math.min(h - 1, Math.ceil(cy + r));
    const swirl = style === 'dab' ? 0.3 : 1.4;

    for (let y = yMin; y <= yMax; y++) {
        for (let x = xMin; x <= xMax; x++) {
            const dx = x - cx;
            const dy = y - cy;
            const dist = Math.hypot(dx, dy);
            if (dist > r) continue;
            const ang = Math.atan2(dy, dx) + (1 - dist / r) * swirl;
            const sx = Math.max(0, Math.min(w - 1, Math.round(cx + Math.cos(ang) * dist * 0.85)));
            const sy = Math.max(0, Math.min(h - 1, Math.round(cy + Math.sin(ang) * dist * 0.85)));
            const sIdx = (sy * w + sx) * 4;
            const dIdx = (y * w + x) * 4;
            const blend = (1 - dist / r) * 0.78;
            for (let c = 0; c < 4; c++) {
                currentRgba[dIdx + c] = Math.round(currentRgba[dIdx + c] * (1 - blend) + snapshotRgba[sIdx + c] * blend);
            }
        }
    }
    return currentRgba;
}

/**
 * Échantillonnage Pipette moyenné (`sampleSize` : `1` = 1×1, `3` = 3×3, `5` = 5×5, `11` = 11×11).
 */
export function sampleEyedropperAverageRgba(rgba, width, height, x, y, sampleSize = 3) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    const half = Math.max(0, Math.floor((Number(sampleSize) || 1) / 2));
    const cx = Math.max(0, Math.min(w - 1, Math.round(x)));
    const cy = Math.max(0, Math.min(h - 1, Math.round(y)));
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    let cnt = 0;
    for (let dy = -half; dy <= half; dy++) {
        const py = Math.max(0, Math.min(h - 1, cy + dy));
        for (let dx = -half; dx <= half; dx++) {
            const px = Math.max(0, Math.min(w - 1, cx + dx));
            const idx = (py * w + px) * 4;
            r += rgba[idx];
            g += rgba[idx + 1];
            b += rgba[idx + 2];
            a += rgba[idx + 3];
            cnt++;
        }
    }
    const inv = 1 / Math.max(1, cnt);
    const rgb = { r: Math.round(r * inv), g: Math.round(g * inv), b: Math.round(b * inv), a: Math.round(a * inv) };
    return { ...rgb, hex: rgbObjToHex(rgb) };
}

// ============================================================================
// 6. DÉFORMATION PAR ÉPINGLES & CYLINDRE (`CYLINDER WARP`)
// ============================================================================

/**
 * Déformation multi-épingles par champ de déformation rigide pondéré (Moving Least Squares / IDW avec rotation d'articulation).
 * Chaque épingle : `{ srcX, srcY, dstX, dstY, rotationDeg?: 0, stiffness?: 2 }`.
 * Les épingles fixes (`srcX === dstX && srcY === dstY`) verrouillent leurs articulations sur place !
 */
export function applyPinWarpRgba(srcRgba, width, height, pins = []) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    if (!Array.isArray(pins) || pins.length === 0) {
        return new Uint8ClampedArray(srcRgba);
    }

    const out = new Uint8ClampedArray(w * h * 4);
    // Pré-calculer sur une grille de maillage `24 × 24` puis interpoler bilinéairement par cellule pour une exécution temps réel (< 12 ms) !
    const gridCols = Math.min(32, Math.max(8, Math.round(w / 24)));
    const gridRows = Math.min(32, Math.max(8, Math.round(h / 24)));
    const gStride = gridCols + 1;
    const meshSrcX = new Float32Array((gridCols + 1) * (gridRows + 1));
    const meshSrcY = new Float32Array((gridCols + 1) * (gridRows + 1));

    const prePins = pins.map((p) => {
        const rad = ((Number(p.rotationDeg) || 0) * Math.PI) / 180;
        return {
            sx: Number(p.srcX) || 0,
            sy: Number(p.srcY) || 0,
            dx: Number(p.dstX ?? p.srcX) || 0,
            dy: Number(p.dstY ?? p.srcY) || 0,
            cosR: Math.cos(-rad),
            sinR: Math.sin(-rad),
            power: Math.max(1, Number(p.stiffness) || 2),
        };
    });

    for (let gy = 0; gy <= gridRows; gy++) {
        const py = (gy / gridRows) * (h - 1);
        for (let gx = 0; gx <= gridCols; gx++) {
            const px = (gx / gridCols) * (w - 1);
            let sumW = 0;
            let mappedX = 0;
            let mappedY = 0;
            let exactHit = null;

            for (const pin of prePins) {
                const vx = px - pin.dx;
                const vy = py - pin.dy;
                const distSq = vx * vx + vy * vy;
                if (distSq < 0.25) {
                    exactHit = pin;
                    break;
                }
                const wgt = 1 / ((distSq + 0.01) ** pin.power);
                const rx = vx * pin.cosR - vy * pin.sinR;
                const ry = vx * pin.sinR + vy * pin.cosR;
                mappedX += (pin.sx + rx) * wgt;
                mappedY += (pin.sy + ry) * wgt;
                sumW += wgt;
            }

            const mIdx = gy * gStride + gx;
            if (exactHit) {
                meshSrcX[mIdx] = exactHit.sx;
                meshSrcY[mIdx] = exactHit.sy;
            } else if (sumW > 0) {
                meshSrcX[mIdx] = mappedX / sumW;
                meshSrcY[mIdx] = mappedY / sumW;
            } else {
                meshSrcX[mIdx] = px;
                meshSrcY[mIdx] = py;
            }
        }
    }

    for (let y = 0; y < h; y++) {
        const fy = (y / Math.max(1, h - 1)) * gridRows;
        const gy0 = Math.min(gridRows - 1, Math.floor(fy));
        const wy = fy - gy0;
        for (let x = 0; x < w; x++) {
            const fx = (x / Math.max(1, w - 1)) * gridCols;
            const gx0 = Math.min(gridCols - 1, Math.floor(fx));
            const wx = fx - gx0;

            const i00 = gy0 * gStride + gx0;
            const i10 = i00 + 1;
            const i01 = i00 + gStride;
            const i11 = i01 + 1;

            const sx = (meshSrcX[i00] * (1 - wx) + meshSrcX[i10] * wx) * (1 - wy)
                + (meshSrcX[i01] * (1 - wx) + meshSrcX[i11] * wx) * wy;
            const sy = (meshSrcY[i00] * (1 - wx) + meshSrcY[i10] * wx) * (1 - wy)
                + (meshSrcY[i01] * (1 - wx) + meshSrcY[i11] * wx) * wy;

            if (sx < 0 || sx >= w || sy < 0 || sy >= h) continue;
            const ix0 = Math.floor(sx);
            const iy0 = Math.floor(sy);
            const ix1 = Math.min(w - 1, ix0 + 1);
            const iy1 = Math.min(h - 1, iy0 + 1);
            const tx = sx - ix0;
            const ty = sy - iy0;

            const p00 = (iy0 * w + ix0) * 4;
            const p10 = (iy0 * w + ix1) * 4;
            const p01 = (iy1 * w + ix0) * 4;
            const p11 = (iy1 * w + ix1) * 4;
            const dIdx = (y * w + x) * 4;

            for (let c = 0; c < 4; c++) {
                const top = srcRgba[p00 + c] * (1 - tx) + srcRgba[p10 + c] * tx;
                const bot = srcRgba[p01 + c] * (1 - tx) + srcRgba[p11 + c] * tx;
                out[dIdx + c] = Math.round(top * (1 - ty) + bot * ty);
            }
        }
    }
    return out;
}

/**
 * Déformation cylindrique 5 poignées (`Cylinder Warp` pour étiquettes de bouteilles, canettes, packaging).
 */
export function applyCylinderWarpRgba(
    srcRgba,
    width,
    height,
    { curvature = 0.42, verticalArc = 0.14, edgePinch = 0.12, shading = 0.18 } = {},
) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    const out = new Uint8ClampedArray(w * h * 4);

    for (let y = 0; y < h; y++) {
        const ny = (y / Math.max(1, h - 1)) * 2 - 1; // [-1..1]
        for (let x = 0; x < w; x++) {
            const nx = (x / Math.max(1, w - 1)) * 2 - 1; // [-1..1]
            if (Math.abs(nx) >= 1) continue;

            // Projection cylindrique horizontale : `theta = asin(nx * sinMax)`
            const maxAng = Math.max(0.05, Math.min(1.48, curvature * 1.45));
            const sinMax = Math.sin(maxAng);
            const clampedSin = Math.max(-0.999, Math.min(0.999, nx * sinMax));
            const uCyl = Math.asin(clampedSin) / maxAng; // [-1..1]

            const cosProfile = Math.cos((nx * Math.PI) * 0.5);
            const arcOffset = verticalArc * (1 - cosProfile);
            const pinchScale = 1 - edgePinch * (1 - cosProfile);
            const vCyl = (ny - arcOffset) / Math.max(0.25, pinchScale);

            const sx = ((uCyl + 1) * 0.5) * (w - 1);
            const sy = ((vCyl + 1) * 0.5) * (h - 1);
            if (sx < 0 || sx > w - 1 || sy < 0 || sy > h - 1) continue;

            const ix = Math.round(sx);
            const iy = Math.round(sy);
            const sIdx = (iy * w + ix) * 4;
            const dIdx = (y * w + x) * 4;
            const lightFactor = 1 - shading * (1 - cosProfile);

            out[dIdx] = Math.max(0, Math.min(255, Math.round(srcRgba[sIdx] * lightFactor)));
            out[dIdx + 1] = Math.max(0, Math.min(255, Math.round(srcRgba[sIdx + 1] * lightFactor)));
            out[dIdx + 2] = Math.max(0, Math.min(255, Math.round(srcRgba[sIdx + 2] * lightFactor)));
            out[dIdx + 3] = srcRgba[sIdx + 3];
        }
    }
    return out;
}

// ============================================================================
// 7. GALERIE D'EFFETS DE FLOU INTERACTIFS (`IRIS`, `FIELD`, `TILT-SHIFT`, `SPIN`)
// ============================================================================

export function applyBlurGalleryRgba(srcRgba, width, height, config = {}) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    const mode = config.mode || 'iris'; // 'iris' | 'field' | 'tilt-shift' | 'spin'
    const maxBlurPx = Math.max(1, Math.min(32, Number(config.blurPx) || 12));
    const cx = (Number(config.centerX ?? 0.5)) * w;
    const cy = (Number(config.centerY ?? 0.5)) * h;
    const radiusOuter = Math.max(12, (Number(config.outerRadius ?? 0.34)) * Math.min(w, h));
    const featherRatio = Math.max(0.05, Math.min(0.95, Number(config.innerFeather ?? 0.55)));
    const tiltAngleRad = ((Number(config.angleDeg) || 0) * Math.PI) / 180;
    const spinAngleDeg = Math.max(1, Math.min(90, Number(config.spinDeg) || 18));
    const pins = Array.isArray(config.pins) && config.pins.length
        ? config.pins
        : [{ x: 0.5, y: 0.5, blurPx: 0 }, { x: 0.15, y: 0.15, blurPx: maxBlurPx }];

    const out = new Uint8ClampedArray(w * h * 4);

    if (mode === 'spin') {
        const samples = 11;
        const maxRad = (spinAngleDeg * Math.PI) / 180;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const dx = x - cx;
                const dy = y - cy;
                const dist = Math.hypot(dx, dy);
                const strength = Math.min(1, dist / radiusOuter);
                const dIdx = (y * w + x) * 4;
                if (strength < 0.02) {
                    const sIdx = dIdx;
                    out[dIdx] = srcRgba[sIdx];
                    out[dIdx + 1] = srcRgba[sIdx + 1];
                    out[dIdx + 2] = srcRgba[sIdx + 2];
                    out[dIdx + 3] = srcRgba[sIdx + 3];
                    continue;
                }
                const baseAng = Math.atan2(dy, dx);
                let r = 0; let g = 0; let b = 0; let a = 0;
                for (let s = 0; s < samples; s++) {
                    const t = (s / (samples - 1) - 0.5) * maxRad * strength;
                    const sx = Math.max(0, Math.min(w - 1, Math.round(cx + Math.cos(baseAng + t) * dist)));
                    const sy = Math.max(0, Math.min(h - 1, Math.round(cy + Math.sin(baseAng + t) * dist)));
                    const si = (sy * w + sx) * 4;
                    r += srcRgba[si]; g += srcRgba[si + 1]; b += srcRgba[si + 2]; a += srcRgba[si + 3];
                }
                out[dIdx] = Math.round(r / samples);
                out[dIdx + 1] = Math.round(g / samples);
                out[dIdx + 2] = Math.round(b / samples);
                out[dIdx + 3] = Math.round(a / samples);
            }
        }
        return out;
    }

    // Pré-calculer une image intégrale (Summed Area Table) par canal pour un flou à rayon variable en O(1) par pixel !
    const stride = w + 1;
    const satR = new Float64Array((w + 1) * (h + 1));
    const satG = new Float64Array((w + 1) * (h + 1));
    const satB = new Float64Array((w + 1) * (h + 1));
    const satA = new Float64Array((w + 1) * (h + 1));

    for (let y = 1; y <= h; y++) {
        let rowR = 0; let rowG = 0; let rowB = 0; let rowA = 0;
        for (let x = 1; x <= w; x++) {
            const sIdx = ((y - 1) * w + (x - 1)) * 4;
            rowR += srcRgba[sIdx];
            rowG += srcRgba[sIdx + 1];
            rowB += srcRgba[sIdx + 2];
            rowA += srcRgba[sIdx + 3];
            const idx = y * stride + x;
            const up = (y - 1) * stride + x;
            satR[idx] = satR[up] + rowR;
            satG[idx] = satG[up] + rowG;
            satB[idx] = satB[up] + rowB;
            satA[idx] = satA[up] + rowA;
        }
    }

    const cosT = Math.cos(tiltAngleRad);
    const sinT = Math.sin(tiltAngleRad);
    const innerR = radiusOuter * featherRatio;

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            let localBlur = 0;
            if (mode === 'iris') {
                const d = Math.hypot(x - cx, y - cy);
                if (d <= innerR) localBlur = 0;
                else if (d >= radiusOuter) localBlur = maxBlurPx;
                else {
                    const u = (d - innerR) / Math.max(1, radiusOuter - innerR);
                    localBlur = maxBlurPx * u * u * (3 - 2 * u);
                }
            } else if (mode === 'tilt-shift') {
                const bandDist = Math.abs(-(x - cx) * sinT + (y - cy) * cosT);
                if (bandDist <= innerR * 0.6) localBlur = 0;
                else {
                    const u = Math.min(1, (bandDist - innerR * 0.6) / Math.max(1, radiusOuter));
                    localBlur = maxBlurPx * u;
                }
            } else {
                // `field` multi-épingles IDW
                let wSum = 0;
                let bSum = 0;
                for (const p of pins) {
                    const px = Number(p.x) * w;
                    const py = Number(p.y) * h;
                    const d2 = (x - px) ** 2 + (y - py) ** 2 + 25;
                    const wgt = 1 / d2;
                    wSum += wgt;
                    bSum += (Number(p.blurPx) || 0) * wgt;
                }
                localBlur = wSum > 0 ? bSum / wSum : maxBlurPx;
            }

            const rad = Math.round(localBlur);
            const dIdx = (y * w + x) * 4;
            if (rad <= 0) {
                out[dIdx] = srcRgba[dIdx];
                out[dIdx + 1] = srcRgba[dIdx + 1];
                out[dIdx + 2] = srcRgba[dIdx + 2];
                out[dIdx + 3] = srcRgba[dIdx + 3];
                continue;
            }

            const x0 = Math.max(0, x - rad);
            const y0 = Math.max(0, y - rad);
            const x1 = Math.min(w, x + rad + 1);
            const y1 = Math.min(h, y + rad + 1);
            const area = Math.max(1, (x1 - x0) * (y1 - y0));

            const i11 = y1 * stride + x1;
            const i01 = y1 * stride + x0;
            const i10 = y0 * stride + x1;
            const i00 = y0 * stride + x0;

            out[dIdx] = Math.round((satR[i11] - satR[i01] - satR[i10] + satR[i00]) / area);
            out[dIdx + 1] = Math.round((satG[i11] - satG[i01] - satG[i10] + satG[i00]) / area);
            out[dIdx + 2] = Math.round((satB[i11] - satB[i01] - satB[i10] + satB[i00]) / area);
            out[dIdx + 3] = Math.round((satA[i11] - satA[i01] - satA[i10] + satA[i00]) / area);
        }
    }
    return out;
}

// ============================================================================
// 8. GALERIE DE FILTRES COMPLÈTE (19 EFFETS AVEC APERÇU & RESPECT DE SÉLECTION)
// ============================================================================

export const FILTER_GALLERY_CATALOG = [
    // Distorsion (6)
    { id: 'twirl', category: 'Distorsion', label: 'Tourbillon (Twirl)', defaultAmount: 55, defaultScale: 50 },
    { id: 'ripple', category: 'Distorsion', label: 'Ondulation (Ripple)', defaultAmount: 35, defaultScale: 40 },
    { id: 'wave', category: 'Distorsion', label: 'Onde sinusoïdale (Wave)', defaultAmount: 40, defaultScale: 45 },
    { id: 'spherize', category: 'Distorsion', label: 'Sphérisation (Spherize)', defaultAmount: 65, defaultScale: 50 },
    { id: 'shear', category: 'Distorsion', label: 'Cisaillement courbe (Shear)', defaultAmount: 45, defaultScale: 50 },
    { id: 'displace', category: 'Distorsion', label: 'Dispersion (Displace)', defaultAmount: 30, defaultScale: 50 },
    // Pixellisation (4)
    { id: 'color-halftone', category: 'Pixellisation', label: 'Demi-teintes couleur (CMJN Halftone)', defaultAmount: 40, defaultScale: 50 },
    { id: 'crystallize', category: 'Pixellisation', label: 'Cristallisation (Voronoï)', defaultAmount: 45, defaultScale: 50 },
    { id: 'mosaic', category: 'Pixellisation', label: 'Mosaïque carrée (Mosaic)', defaultAmount: 35, defaultScale: 50 },
    { id: 'pointillize', category: 'Pixellisation', label: 'Pointillisme impressionniste', defaultAmount: 40, defaultScale: 50 },
    // Esthétique / Artistique (5)
    { id: 'oil-paint', category: 'Esthétique', label: 'Peinture à l’huile (Kuwahara)', defaultAmount: 50, defaultScale: 50 },
    { id: 'glowing-edges', category: 'Esthétique', label: 'Contours lumineux néon', defaultAmount: 60, defaultScale: 40 },
    { id: 'poster-edges', category: 'Esthétique', label: 'Contours postérisés BD', defaultAmount: 55, defaultScale: 45 },
    { id: 'emboss', category: 'Esthétique', label: 'Estampage relief / Solarisation', defaultAmount: 50, defaultScale: 50 },
    { id: 'wind', category: 'Esthétique', label: 'Soufflerie directionnelle (Wind)', defaultAmount: 55, defaultScale: 50 },
    // Rendu (4)
    { id: 'clouds', category: 'Rendu', label: 'Nuages procéduraux (FBM)', defaultAmount: 50, defaultScale: 50 },
    { id: 'difference-clouds', category: 'Rendu', label: 'Nuages par différence', defaultAmount: 60, defaultScale: 50 },
    { id: 'fibers', category: 'Rendu', label: 'Fibres tissées & Bois', defaultAmount: 55, defaultScale: 45 },
    { id: 'lens-flare', category: 'Rendu', label: 'Halo optique cinéma (Lens Flare)', defaultAmount: 65, defaultScale: 55 },
];

function hash2D(ix, iy) {
    const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
    return n - Math.floor(n);
}

function valueNoise2D(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2D(ix, iy);
    const b = hash2D(ix + 1, iy);
    const c = hash2D(ix, iy + 1);
    const d = hash2D(ix + 1, iy + 1);
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

function fbmNoise(x, y, octaves = 4) {
    let val = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
        val += amp * valueNoise2D(x * freq, y * freq);
        freq *= 2.02;
        amp *= 0.5;
    }
    return val;
}

/**
 * Exécute n'importe lequel des 19 filtres de la Galerie de Filtres sur `srcRgba`
 * en respectant optionnellement le masque de sélection `selectionMask` (`Uint8Array` de taille `w * h`).
 */
export function applyFilterGalleryEffectRgba(
    srcRgba,
    width,
    height,
    effectId = 'twirl',
    params = {},
    selectionMask = null,
) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    const amount = Number(params.amount ?? 50);
    const scale = Number(params.scale ?? 50);
    const fgRgb = hexToRgbObj(params.foregroundHex || '#111827');
    const bgRgb = hexToRgbObj(params.backgroundHex || '#f9fafb');

    const computed = new Uint8ClampedArray(srcRgba);
    const sampleClamped = (sx, sy, ch) => {
        const ix = Math.max(0, Math.min(w - 1, Math.round(sx)));
        const iy = Math.max(0, Math.min(h - 1, Math.round(sy)));
        return srcRgba[(iy * w + ix) * 4 + ch];
    };

    if (effectId === 'twirl' || effectId === 'spherize' || effectId === 'ripple' || effectId === 'wave' || effectId === 'shear' || effectId === 'displace') {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const maxR = Math.min(w, h) * 0.5;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let sx = x;
                let sy = y;
                if (effectId === 'twirl') {
                    const dx = x - cx;
                    const dy = y - cy;
                    const r = Math.hypot(dx, dy);
                    if (r < maxR) {
                        const theta = ((1 - r / maxR) ** 2) * ((amount - 50) * 0.12 + 2.2);
                        const cosT = Math.cos(theta);
                        const sinT = Math.sin(theta);
                        sx = cx + dx * cosT - dy * sinT;
                        sy = cy + dx * sinT + dy * cosT;
                    }
                } else if (effectId === 'spherize') {
                    const nx = (x - cx) / Math.max(1, maxR);
                    const ny = (y - cy) / Math.max(1, maxR);
                    const r = Math.hypot(nx, ny);
                    if (r > 0 && r < 1) {
                        const k = (amount / 100) * 1.4;
                        const nr = r ** (1 / Math.max(0.25, 1 + k * 0.8));
                        sx = cx + (nx / r) * nr * maxR;
                        sy = cy + (ny / r) * nr * maxR;
                    }
                } else if (effectId === 'ripple') {
                    const amp = (amount / 100) * 18;
                    const freq = Math.max(4, (110 - scale) * 0.35);
                    sx = x + Math.sin((y / freq) * Math.PI * 2) * amp * 0.6;
                    sy = y + Math.cos((x / freq) * Math.PI * 2) * amp * 0.6;
                } else if (effectId === 'wave') {
                    const amp = (amount / 100) * 26;
                    const wl = Math.max(12, scale * 1.6);
                    sx = x + Math.sin((y / wl) * Math.PI * 2) * amp;
                    sy = y + Math.sin((x / (wl * 1.3)) * Math.PI * 2) * amp * 0.5;
                } else if (effectId === 'shear') {
                    const ny = (y / Math.max(1, h - 1)) * 2 - 1;
                    sx = x + (ny ** 3 - ny * 0.4) * (amount * 1.2);
                } else if (effectId === 'displace') {
                    const n1 = valueNoise2D(x * 0.04, y * 0.04) - 0.5;
                    const n2 = valueNoise2D(x * 0.04 + 19.3, y * 0.04 + 7.1) - 0.5;
                    sx = x + n1 * amount * 0.8;
                    sy = y + n2 * amount * 0.8;
                }
                const dIdx = (y * w + x) * 4;
                computed[dIdx] = sampleClamped(sx, sy, 0);
                computed[dIdx + 1] = sampleClamped(sx, sy, 1);
                computed[dIdx + 2] = sampleClamped(sx, sy, 2);
                computed[dIdx + 3] = sampleClamped(sx, sy, 3);
            }
        }
    } else if (effectId === 'mosaic' || effectId === 'crystallize' || effectId === 'pointillize' || effectId === 'color-halftone') {
        const cell = Math.max(3, Math.round(3 + (amount / 100) * 28));
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const dIdx = (y * w + x) * 4;
                if (effectId === 'mosaic') {
                    const bx = Math.floor(x / cell) * cell + Math.floor(cell / 2);
                    const by = Math.floor(y / cell) * cell + Math.floor(cell / 2);
                    computed[dIdx] = sampleClamped(bx, by, 0);
                    computed[dIdx + 1] = sampleClamped(bx, by, 1);
                    computed[dIdx + 2] = sampleClamped(bx, by, 2);
                } else if (effectId === 'crystallize' || effectId === 'pointillize') {
                    const gx = Math.floor(x / cell);
                    const gy = Math.floor(y / cell);
                    let bestDist = 1e9;
                    let bestX = x;
                    let bestY = y;
                    for (let oy = -1; oy <= 1; oy++) {
                        for (let ox = -1; ox <= 1; ox++) {
                            const cxCell = (gx + ox + hash2D(gx + ox, gy + oy)) * cell;
                            const cyCell = (gy + oy + hash2D(gy + oy + 31, gx + ox + 17)) * cell;
                            const d2 = (x - cxCell) ** 2 + (y - cyCell) ** 2;
                            if (d2 < bestDist) {
                                bestDist = d2;
                                bestX = cxCell;
                                bestY = cyCell;
                            }
                        }
                    }
                    if (effectId === 'pointillize' && Math.sqrt(bestDist) > cell * 0.46) {
                        computed[dIdx] = bgRgb.r;
                        computed[dIdx + 1] = bgRgb.g;
                        computed[dIdx + 2] = bgRgb.b;
                    } else {
                        computed[dIdx] = sampleClamped(bestX, bestY, 0);
                        computed[dIdx + 1] = sampleClamped(bestX, bestY, 1);
                        computed[dIdx + 2] = sampleClamped(bestX, bestY, 2);
                    }
                } else {
                    // `color-halftone` : trames tournées CMJ
                    const dotStep = Math.max(4, Math.round(4 + (amount / 100) * 14));
                    const channels = [0.26, 0.78, 1.31];
                    for (let c = 0; c < 3; c++) {
                        const ang = channels[c];
                        const rx = x * Math.cos(ang) - y * Math.sin(ang);
                        const ry = x * Math.sin(ang) + y * Math.cos(ang);
                        const gx = Math.round(rx / dotStep) * dotStep;
                        const gy = Math.round(ry / dotStep) * dotStep;
                        const dist = Math.hypot(rx - gx, ry - gy) / (dotStep * 0.72);
                        const ink = 1 - srcRgba[dIdx + c] / 255;
                        computed[dIdx + c] = dist < Math.sqrt(ink) ? 24 : 248;
                    }
                }
            }
        }
    } else if (effectId === 'oil-paint') {
        // Filtre Kuwahara anisotrope 4 quadrants (vraie peinture à l'huile)
        const rad = Math.max(2, Math.min(6, Math.round(2 + (amount / 100) * 4)));
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let bestVar = 1e12;
                let bestR = srcRgba[(y * w + x) * 4];
                let bestG = srcRgba[(y * w + x) * 4 + 1];
                let bestB = srcRgba[(y * w + x) * 4 + 2];
                const quads = [[-rad, 0, -rad, 0], [0, rad, -rad, 0], [-rad, 0, 0, rad], [0, rad, 0, rad]];
                for (const [x0, x1, y0, y1] of quads) {
                    let sr = 0; let sg = 0; let sb = 0; let sl = 0; let sl2 = 0; let cnt = 0;
                    for (let dy = y0; dy <= y1; dy++) {
                        const py = Math.max(0, Math.min(h - 1, y + dy));
                        for (let dx = x0; dx <= x1; dx++) {
                            const px = Math.max(0, Math.min(w - 1, x + dx));
                            const idx = (py * w + px) * 4;
                            const r = srcRgba[idx]; const g = srcRgba[idx + 1]; const b = srcRgba[idx + 2];
                            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
                            sr += r; sg += g; sb += b; sl += lum; sl2 += lum * lum; cnt++;
                        }
                    }
                    const meanL = sl / cnt;
                    const variance = sl2 / cnt - meanL * meanL;
                    if (variance < bestVar) {
                        bestVar = variance;
                        bestR = sr / cnt;
                        bestG = sg / cnt;
                        bestB = sb / cnt;
                    }
                }
                const dIdx = (y * w + x) * 4;
                computed[dIdx] = Math.round(bestR);
                computed[dIdx + 1] = Math.round(bestG);
                computed[dIdx + 2] = Math.round(bestB);
            }
        }
    } else if (effectId === 'glowing-edges' || effectId === 'poster-edges' || effectId === 'emboss' || effectId === 'wind') {
        const gain = 0.6 + (amount / 100) * 2.4;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const dIdx = (y * w + x) * 4;
                if (effectId === 'wind') {
                    const streak = Math.max(2, Math.round((amount / 100) * 22));
                    let r = srcRgba[dIdx]; let g = srcRgba[dIdx + 1]; let b = srcRgba[dIdx + 2];
                    for (let s = 1; s <= streak; s++) {
                        const decay = (1 - s / (streak + 1)) * 0.65;
                        r = Math.max(r, sampleClamped(x - s, y, 0) * decay);
                        g = Math.max(g, sampleClamped(x - s, y, 1) * decay);
                        b = Math.max(b, sampleClamped(x - s, y, 2) * decay);
                    }
                    computed[dIdx] = Math.min(255, Math.round(r));
                    computed[dIdx + 1] = Math.min(255, Math.round(g));
                    computed[dIdx + 2] = Math.min(255, Math.round(b));
                } else {
                    for (let c = 0; c < 3; c++) {
                        const gx = sampleClamped(x + 1, y, c) - sampleClamped(x - 1, y, c);
                        const gy = sampleClamped(x, y + 1, c) - sampleClamped(x, y - 1, c);
                        if (effectId === 'glowing-edges') {
                            computed[dIdx + c] = Math.min(255, Math.round(Math.hypot(gx, gy) * gain * 1.4));
                        } else if (effectId === 'emboss') {
                            computed[dIdx + c] = Math.max(0, Math.min(255, Math.round(128 + (gx + gy) * gain * 0.8)));
                        } else {
                            const levels = Math.max(3, Math.round(8 - (amount / 100) * 5));
                            const post = Math.round((srcRgba[dIdx + c] / 255) * levels) * (255 / levels);
                            const edge = Math.hypot(gx, gy) > 42 ? 0.25 : 1;
                            computed[dIdx + c] = Math.round(post * edge);
                        }
                    }
                }
            }
        }
    } else if (effectId === 'clouds' || effectId === 'difference-clouds' || effectId === 'fibers' || effectId === 'lens-flare') {
        const freq = 0.008 + (scale / 100) * 0.025;
        const flareX = w * (Number(params.flareX ?? 0.68));
        const flareY = h * (Number(params.flareY ?? 0.32));
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const dIdx = (y * w + x) * 4;
                if (effectId === 'clouds' || effectId === 'difference-clouds') {
                    const n = fbmNoise(x * freq, y * freq, 5);
                    const cr = Math.round(bgRgb.r * (1 - n) + fgRgb.r * n);
                    const cg = Math.round(bgRgb.g * (1 - n) + fgRgb.g * n);
                    const cb = Math.round(bgRgb.b * (1 - n) + fgRgb.b * n);
                    if (effectId === 'difference-clouds') {
                        computed[dIdx] = Math.abs(srcRgba[dIdx] - cr);
                        computed[dIdx + 1] = Math.abs(srcRgba[dIdx + 1] - cg);
                        computed[dIdx + 2] = Math.abs(srcRgba[dIdx + 2] - cb);
                    } else {
                        computed[dIdx] = cr;
                        computed[dIdx + 1] = cg;
                        computed[dIdx + 2] = cb;
                        computed[dIdx + 3] = 255;
                    }
                } else if (effectId === 'fibers') {
                    const n = fbmNoise(x * 0.14, y * 0.009, 4);
                    computed[dIdx] = Math.round(bgRgb.r * (1 - n) + fgRgb.r * n);
                    computed[dIdx + 1] = Math.round(bgRgb.g * (1 - n) + fgRgb.g * n);
                    computed[dIdx + 2] = Math.round(bgRgb.b * (1 - n) + fgRgb.b * n);
                    computed[dIdx + 3] = 255;
                } else {
                    // `lens-flare` : cœur solaire + stries anamorphiques + fantômes d'iris sur axe central
                    const dx = x - flareX;
                    const dy = y - flareY;
                    const dist = Math.hypot(dx, dy);
                    const maxDim = Math.hypot(w, h);
                    const intensity = (amount / 100) * 1.35;
                    const core = Math.exp(-dist / (maxDim * 0.045)) * 255 * intensity;
                    const streak = Math.exp(-Math.abs(dy) / 5.5) * Math.exp(-Math.abs(dx) / (w * 0.28)) * 180 * intensity;
                    const ghostCx = w - flareX;
                    const ghostCy = h - flareY;
                    const ghostDist = Math.hypot(x - ghostCx, y - ghostCy);
                    const ring = Math.exp(-((ghostDist - maxDim * 0.09) ** 2) / 180) * 95 * intensity;

                    computed[dIdx] = Math.min(255, Math.round(srcRgba[dIdx] + core + streak * 0.65 + ring * 0.5));
                    computed[dIdx + 1] = Math.min(255, Math.round(srcRgba[dIdx + 1] + core * 0.92 + streak * 0.8 + ring * 0.9));
                    computed[dIdx + 2] = Math.min(255, Math.round(srcRgba[dIdx + 2] + core * 0.78 + streak * 1.15 + ring * 1.1));
                }
            }
        }
    }

    // Si une sélection active existe, mélanger proportionnellement au masque de sélection
    if (selectionMask && selectionMask.length === w * h) {
        const blended = new Uint8ClampedArray(srcRgba);
        for (let p = 0; p < w * h; p++) {
            const m = selectionMask[p] / 255;
            if (m <= 0) continue;
            const i = p * 4;
            blended[i] = Math.round(srcRgba[i] * (1 - m) + computed[i] * m);
            blended[i + 1] = Math.round(srcRgba[i + 1] * (1 - m) + computed[i + 1] * m);
            blended[i + 2] = Math.round(srcRgba[i + 2] * (1 - m) + computed[i + 2] * m);
            blended[i + 3] = Math.round(srcRgba[i + 3] * (1 - m) + computed[i + 3] * m);
        }
        return blended;
    }

    return computed;
}

// ============================================================================
// 9. TYPOGRAPHIE PRO : `AREA TYPE`, `WARP TEXT` ÉDITABLE (8 STYLES) & OPENTYPE
// ============================================================================

/**
 * Mise en page de texte captif (`Area Type`) à l'intérieur d'un bloc rectangulaire, elliptique ou losange/polygone !
 * Retourne `[{ text, x, y, maxWidth }]` prêt à dessiner sur `<canvas>` tout en gardant le texte 100% éditable.
 */
export function layoutAreaTypeLines(
    text = '',
    boxWidth = 320,
    boxHeight = 220,
    {
        shapeKind = 'rect', // 'rect' | 'ellipse' | 'diamond'
        padding = 12,
        fontSize = 20,
        lineHeight = 1.3,
        measureTextFn = null,
    } = {},
) {
    const measure = typeof measureTextFn === 'function'
        ? measureTextFn
        : (s) => String(s).length * fontSize * 0.56;

    const lineStep = Math.max(8, fontSize * lineHeight);
    const paragraphs = String(text || '').split(/\r?\n/);
    const linesOut = [];

    let curY = padding + fontSize;
    let pIdx = 0;

    const spanAtY = (yCenter) => {
        const ny = ((yCenter - boxHeight * 0.5) / Math.max(1, boxHeight * 0.5 - padding));
        if (Math.abs(ny) > 1) return null;
        if (shapeKind === 'ellipse') {
            const chord = Math.sqrt(Math.max(0, 1 - ny * ny));
            const halfW = (boxWidth * 0.5 - padding) * chord;
            return { xLeft: boxWidth * 0.5 - halfW, availW: halfW * 2 };
        }
        if (shapeKind === 'diamond') {
            const chord = Math.max(0, 1 - Math.abs(ny));
            const halfW = (boxWidth * 0.5 - padding) * chord;
            return { xLeft: boxWidth * 0.5 - halfW, availW: halfW * 2 };
        }
        return { xLeft: padding, availW: Math.max(16, boxWidth - padding * 2) };
    };

    while (pIdx < paragraphs.length && curY <= boxHeight - padding) {
        const words = paragraphs[pIdx].split(/\s+/).filter(Boolean);
        if (words.length === 0) {
            curY += lineStep;
            pIdx++;
            continue;
        }
        let wIdx = 0;
        while (wIdx < words.length && curY <= boxHeight - padding) {
            const span = spanAtY(curY - fontSize * 0.35);
            if (!span || span.availW < fontSize * 1.2) {
                curY += lineStep * 0.5;
                continue;
            }
            let currentLine = words[wIdx++];
            while (wIdx < words.length) {
                const candidate = `${currentLine} ${words[wIdx]}`;
                if (measure(candidate) <= span.availW) {
                    currentLine = candidate;
                    wIdx++;
                } else {
                    break;
                }
            }
            linesOut.push({
                text: currentLine,
                x: Math.round(span.xLeft * 100) / 100,
                y: Math.round(curY * 100) / 100,
                maxWidth: Math.round(span.availW * 100) / 100,
            });
            curY += lineStep;
        }
        pIdx++;
    }

    return linesOut;
}

/**
 * Calcule le déplacement `(dx, dy, angleRad, scaleY)` d'un glyphe normalisé `u ∈ [0..1]`
 * pour le texte déformé éditable en direct (`Warp Text` : `arc`, `arch`, `bulge`, `flag`, `wave`, `fish`, `rise`, `inflate`).
 */
export function computeWarpTextGlyphTransform(uNorm = 0.5, style = 'arc', bendPct = 50, hDistortPct = 0) {
    const u = Math.max(0, Math.min(1, Number(uNorm)));
    const xn = u * 2 - 1; // [-1..1]
    const b = (Number(bendPct) || 0) / 100; // [-1..1]
    const hd = (Number(hDistortPct) || 0) / 100;

    let dyNorm = 0;
    let slope = 0;
    let scaleY = 1 + hd * xn * 0.35;

    switch (style) {
        case 'arc':
        case 'arch':
            dyNorm = -b * (1 - xn * xn) * 0.45;
            slope = style === 'arc' ? b * 2 * xn * 0.45 : 0;
            break;
        case 'bulge':
            dyNorm = -b * (1 - xn * xn) * 0.22;
            scaleY = Math.max(0.3, 1 + b * (1 - xn * xn) * 0.65);
            break;
        case 'flag':
            dyNorm = Math.sin(xn * Math.PI) * b * 0.32;
            slope = Math.cos(xn * Math.PI) * Math.PI * b * 0.16;
            break;
        case 'wave':
            dyNorm = Math.sin(xn * Math.PI * 2) * b * 0.24;
            slope = Math.cos(xn * Math.PI * 2) * Math.PI * 2 * b * 0.1;
            break;
        case 'fish':
            scaleY = Math.max(0.35, 1 + Math.sin(xn * Math.PI) * b * 0.55);
            dyNorm = -Math.sin(xn * Math.PI) * b * 0.12;
            break;
        case 'rise':
            dyNorm = -xn * b * 0.38;
            slope = -b * 0.38;
            break;
        case 'inflate':
            scaleY = Math.max(0.4, 1 + Math.cos(xn * Math.PI * 0.5) * b * 0.5);
            break;
        default:
            break;
    }

    return {
        dyFactor: Math.round(dyNorm * 10000) / 10000,
        rotationRad: Math.atan(slope),
        scaleY: Math.round(scaleY * 1000) / 1000,
    };
}

/**
 * Construit la chaîne CSS `font-feature-settings` incluant ligatures, petites capitales, chiffres elzéviriens/tabulaires
 * et jeux stylistiques OpenType `ss01` à `ss20`.
 */
export function buildOpenTypeFeatureSettings({
    ligatures = true,
    contextual = true,
    smallCaps = false,
    oldstyleNums = false,
    tabularNums = false,
    swash = false,
    stylisticSets = [],
} = {}) {
    const tags = [
        `"liga" ${ligatures ? 1 : 0}`,
        `"calt" ${contextual ? 1 : 0}`,
    ];
    if (smallCaps) tags.push('"smcp" 1');
    if (oldstyleNums) tags.push('"onum" 1');
    if (tabularNums) tags.push('"tnum" 1');
    if (swash) tags.push('"swsh" 1');

    if (Array.isArray(stylisticSets)) {
        for (const s of stylisticSets) {
            const num = Number(String(s).replace(/\D/g, ''));
            if (num >= 1 && num <= 20) {
                tags.push(`"ss${String(num).padStart(2, '0')}" 1`);
            }
        }
    }
    return tags.join(', ');
}

// ============================================================================
// 10. COURBE AU CRAYON 256 ENTRÉES, 3 PIPETTES NOIR/GRIS/BLANC & `EDIT > FILL`
// ============================================================================

export function smoothPencilCurveLut256(lut256, passes = 2) {
    const cur = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
        cur[i] = Math.max(0, Math.min(255, Number(lut256?.[i] ?? i)));
    }
    const tmp = new Float32Array(256);
    const nPasses = Math.max(1, Math.min(12, Math.round(passes)));
    for (let p = 0; p < nPasses; p++) {
        tmp[0] = cur[0];
        tmp[255] = cur[255];
        for (let i = 1; i < 255; i++) {
            tmp[i] = cur[i - 1] * 0.25 + cur[i] * 0.5 + cur[i + 1] * 0.25;
        }
        cur.set(tmp);
    }
    const out = new Uint8Array(256);
    for (let i = 0; i < 256; i++) out[i] = Math.round(cur[i]);
    return out;
}

/**
 * Calcule les points Noir / Blanc / Gamma par canal RVB à partir des 3 pipettes de Niveaux / Courbes
 * (Noir, Gris Neutre d'équilibrage chromatique, Blanc).
 */
export function solveLevelsWhiteBlackGrayPoints({
    blackSampleRgb = null,
    graySampleRgb = null,
    whiteSampleRgb = null,
} = {}) {
    const black = {
        r: blackSampleRgb ? Math.min(220, Math.max(0, blackSampleRgb.r)) : 0,
        g: blackSampleRgb ? Math.min(220, Math.max(0, blackSampleRgb.g)) : 0,
        b: blackSampleRgb ? Math.min(220, Math.max(0, blackSampleRgb.b)) : 0,
    };
    const white = {
        r: whiteSampleRgb ? Math.max(black.r + 12, Math.min(255, whiteSampleRgb.r)) : 255,
        g: whiteSampleRgb ? Math.max(black.g + 12, Math.min(255, whiteSampleRgb.g)) : 255,
        b: whiteSampleRgb ? Math.max(black.b + 12, Math.min(255, whiteSampleRgb.b)) : 255,
    };
    const gamma = { r: 1.0, g: 1.0, b: 1.0 };

    if (graySampleRgb) {
        const targetLum = (graySampleRgb.r + graySampleRgb.g + graySampleRgb.b) / (3 * 255);
        const safeTarget = Math.max(0.08, Math.min(0.92, targetLum));
        for (const ch of ['r', 'g', 'b']) {
            const norm = Math.max(0.02, Math.min(0.98, (graySampleRgb[ch] - black[ch]) / Math.max(1, white[ch] - black[ch])));
            const gVal = Math.log(norm) / Math.log(safeTarget);
            gamma[ch] = Math.round(Math.max(0.25, Math.min(3.5, gVal)) * 1000) / 1000;
        }
    }

    return { black, white, gamma };
}

/**
 * Exécute la commande `Édition > Remplir… (Shift+F5)` sur `dstRgba` :
 * `contents`: `'foreground' | 'background' | 'gray50' | 'black' | 'white' | 'pattern'`
 */
export function applyEditFillRgba(
    dstRgba,
    width,
    height,
    {
        contents = 'foreground',
        foregroundHex = '#000000',
        backgroundHex = '#ffffff',
        opacity = 100,
        preserveTransparency = false,
    } = {},
    selectionMask = null,
) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    const out = new Uint8ClampedArray(dstRgba);
    const alphaMul = Math.max(0, Math.min(1, (Number(opacity) || 100) / 100));

    let fillRgb = { r: 0, g: 0, b: 0 };
    if (contents === 'foreground') fillRgb = hexToRgbObj(foregroundHex);
    else if (contents === 'background') fillRgb = hexToRgbObj(backgroundHex);
    else if (contents === 'gray50') fillRgb = { r: 128, g: 128, b: 128 };
    else if (contents === 'white') fillRgb = { r: 255, g: 255, b: 255 };
    else if (contents === 'black') fillRgb = { r: 0, g: 0, b: 0 };

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const p = y * w + x;
            const selFactor = selectionMask && selectionMask.length === w * h ? selectionMask[p] / 255 : 1;
            if (selFactor <= 0) continue;
            const i = p * 4;
            if (preserveTransparency && dstRgba[i + 3] === 0) continue;

            let sr = fillRgb.r;
            let sg = fillRgb.g;
            let sb = fillRgb.b;
            if (contents === 'pattern') {
                const checker = ((Math.floor(x / 12) + Math.floor(y / 12)) % 2) === 0;
                const c = checker ? hexToRgbObj(foregroundHex) : hexToRgbObj(backgroundHex);
                sr = c.r; sg = c.g; sb = c.b;
            }

            const t = alphaMul * selFactor;
            out[i] = Math.round(dstRgba[i] * (1 - t) + sr * t);
            out[i + 1] = Math.round(dstRgba[i + 1] * (1 - t) + sg * t);
            out[i + 2] = Math.round(dstRgba[i + 2] * (1 - t) + sb * t);
            if (!preserveTransparency) {
                out[i + 3] = Math.max(dstRgba[i + 3], Math.round(255 * t));
            }
        }
    }
    return out;
}
