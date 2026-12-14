// Extensions Pro Atelier .PSD (Kalk v1.1 -> v1.3) :
// - 27 Modes de fusion PSD + Groupes d'écrêtage fidèles + Opacité de Fond (Fill %) + Satin
// - S2 : Historique non-linéaire en Arbre (Git-style Copy-on-Write économe en RAM)
// - P2 : Pool d'Objets Dynamiques dédupliqués en RAM (sous-onglets .PSB) + Mockups Displacement Map
// - P4 : Importeurs binaires natifs Adobe .ABR (Pinceaux), .ACO / .ASE (Nuanciers) & .ASL (Styles) + Dynamique Stylet
// - P8 : Moteur Typographique Pro (Crénage Optique vs Métrique, Variable Fonts, Tracking, Leading, Paragraphe & 15 Warp Text)
// - P10 : Studio d'Éclairage 3D sur Relief (Bump Blinn-Phong) & Calques Shaders Procéduraux Live
// - Dilater / Contracter / Lisser / Bordure de sélection, Booléens Vectoriels & Alignement Multi-Calques

import { sanitizeUntrustedLayerMeta } from './untrusted-meta.js';
import { legacyFingerprint } from '../render/legacy-id.js';

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

// ===========================================================================
// 1. Les 27 Modes de Fusion + Clés Binaires 4-Octets .PSD
// ===========================================================================

export const BLEND_MODES_27 = [
    // Groupe Normal
    { id: 'source-over', psdKey: 'norm', group: 'Normal', label: 'Normal' },
    { id: 'dissolve', psdKey: 'diss', group: 'Normal', label: 'Fondu (Dissolve)' },
    // Groupe Assombrir
    { id: 'darken', psdKey: 'dark', group: 'Assombrir', label: 'Obscurcir (Darken)' },
    { id: 'multiply', psdKey: 'mul ', group: 'Assombrir', label: 'Produit (Multiply)' },
    { id: 'color-burn', psdKey: 'idiv', group: 'Assombrir', label: 'Densité couleur + (Color Burn)' },
    { id: 'linear-burn', psdKey: 'lbrn', group: 'Assombrir', label: 'Densité linéaire + (Linear Burn)' },
    { id: 'darker-color', psdKey: 'dkCl', group: 'Assombrir', label: 'Couleur plus sombre (Darker Color)' },
    // Groupe Éclaircir
    { id: 'lighten', psdKey: 'lite', group: 'Éclaircir', label: 'Éclaircir (Lighten)' },
    { id: 'screen', psdKey: 'scrn', group: 'Éclaircir', label: 'Superposition / Écran (Screen)' },
    { id: 'color-dodge', psdKey: 'div ', group: 'Éclaircir', label: 'Densité couleur - (Color Dodge)' },
    { id: 'linear-dodge', psdKey: 'lddg', group: 'Éclaircir', label: 'Densité linéaire - / Ajout (Linear Dodge)' },
    { id: 'lighter-color', psdKey: 'lgCl', group: 'Éclaircir', label: 'Couleur plus claire (Lighter Color)' },
    // Groupe Contraste
    { id: 'overlay', psdKey: 'over', group: 'Contraste', label: 'Incrustation (Overlay)' },
    { id: 'soft-light', psdKey: 'sLit', group: 'Contraste', label: 'Lumière tamisée (Soft Light)' },
    { id: 'hard-light', psdKey: 'hLit', group: 'Contraste', label: 'Lumière crue (Hard Light)' },
    { id: 'vivid-light', psdKey: 'vLit', group: 'Contraste', label: 'Lumière vive (Vivid Light)' },
    { id: 'linear-light', psdKey: 'lLit', group: 'Contraste', label: 'Lumière linéaire (Linear Light)' },
    { id: 'pin-light', psdKey: 'pLit', group: 'Contraste', label: 'Lumière ponctuelle (Pin Light)' },
    { id: 'hard-mix', psdKey: 'hMix', group: 'Contraste', label: 'Mélange maximal (Hard Mix)' },
    // Groupe Comparaison
    { id: 'difference', psdKey: 'diff', group: 'Comparaison', label: 'Différence' },
    { id: 'exclusion', psdKey: 'smud', group: 'Comparaison', label: 'Exclusion' },
    { id: 'subtract', psdKey: 'fsub', group: 'Comparaison', label: 'Soustraction (Subtract)' },
    { id: 'divide', psdKey: 'fdiv', group: 'Comparaison', label: 'Division (Divide)' },
    // Groupe Composant TSL
    { id: 'hue', psdKey: 'hue ', group: 'Composant', label: 'Teinte (Hue)' },
    { id: 'saturation', psdKey: 'sat ', group: 'Composant', label: 'Saturation' },
    { id: 'color', psdKey: 'colr', group: 'Composant', label: 'Couleur (Color)' },
    { id: 'luminosity', psdKey: 'lum ', group: 'Composant', label: 'Luminosité (Luminosity)' },
];

export function blendChannel27(b, s, mode) {
    switch (mode) {
        case 'darken':
            return Math.min(b, s);
        case 'multiply':
            return b * s;
        case 'color-burn':
            return s <= 0.0001 ? 0 : 1 - Math.min(1, (1 - b) / s);
        case 'linear-burn':
            return clamp01(b + s - 1);
        case 'lighten':
            return Math.max(b, s);
        case 'screen':
            return 1 - (1 - b) * (1 - s);
        case 'color-dodge':
            return s >= 0.9999 ? 1 : Math.min(1, b / (1 - s));
        case 'linear-dodge':
            return clamp01(b + s);
        case 'overlay':
            return b < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
        case 'soft-light':
            return s <= 0.5
                ? b - (1 - 2 * s) * b * (1 - b)
                : b + (2 * s - 1) * ((b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b);
        case 'hard-light':
            return s < 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s);
        case 'vivid-light':
            return s <= 0.5
                ? (s <= 0.0001 ? 0 : 1 - Math.min(1, (1 - b) / (2 * s)))
                : (s >= 0.9999 ? 1 : Math.min(1, b / (2 * (1 - s))));
        case 'linear-light':
            return clamp01(b + 2 * s - 1);
        case 'pin-light':
            return s < 0.5 ? Math.min(b, 2 * s) : Math.max(b, 2 * s - 1);
        case 'hard-mix':
            return (b + s >= 1.0) ? 1 : 0;
        case 'difference':
            return Math.abs(b - s);
        case 'exclusion':
            return b + s - 2 * b * s;
        case 'subtract':
            return clamp01(b - s);
        case 'divide':
            return s <= 0.0001 ? 1 : clamp01(b / s);
        default:
            return s;
    }
}

function rgbToHsl(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
    }
    return [h, s, l];
}

function hslToRgb(h, s, l) {
    if (s === 0) return [l, l, l];
    const hue2rgb = (p, q, t) => {
        let tt = t;
        if (tt < 0) tt += 1;
        if (tt > 1) tt -= 1;
        if (tt < 1 / 6) return p + (q - p) * 6 * tt;
        if (tt < 1 / 2) return q;
        if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
        return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
}

export function blendRgbPixels27(br, bg, bb, sr, sg, sb, mode, pixelSeed = 0.5) {
    if (!mode || mode === 'source-over' || mode === 'normal') return [sr, sg, sb];
    if (mode === 'dissolve') {
        return pixelSeed < 0.5 ? [sr, sg, sb] : [br, bg, bb];
    }
    if (mode === 'darker-color') {
        const lumB = 0.2126 * br + 0.7152 * bg + 0.0722 * bb;
        const lumS = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
        return lumS < lumB ? [sr, sg, sb] : [br, bg, bb];
    }
    if (mode === 'lighter-color') {
        const lumB = 0.2126 * br + 0.7152 * bg + 0.0722 * bb;
        const lumS = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;
        return lumS > lumB ? [sr, sg, sb] : [br, bg, bb];
    }
    if (mode === 'hue' || mode === 'saturation' || mode === 'color' || mode === 'luminosity') {
        const [bh, bs, bl] = rgbToHsl(br, bg, bb);
        const [sh, ss, sl] = rgbToHsl(sr, sg, sb);
        if (mode === 'hue') return hslToRgb(sh, bs, bl);
        if (mode === 'saturation') return hslToRgb(bh, ss, bl);
        if (mode === 'color') return hslToRgb(sh, ss, bl);
        return hslToRgb(bh, bs, sl);
    }
    return [
        blendChannel27(br, sr, mode),
        blendChannel27(bg, sg, mode),
        blendChannel27(bb, sb, mode),
    ];
}

// ===========================================================================
// S2 · Historique Non-Linéaire en Arbre (Copy-on-Write économe en RAM)
// ===========================================================================

let _historyNodeSeq = 1;

export function createBranchingHistoryTree() {
    return {
        nodes: [],         // [{ id, parentId, branchId, branchLabel, label, at, width, height, activeLayerId, layerRefs }]
        currentNodeId: null,
        branchCounter: 1,
        blobPool: new Map(), // blobKey -> { width, height, rgba: Uint8Array } (partagé entre tous les nœuds !)
    };
}

function internLayerPixelBlob(tree, layer, kindSuffix = 'px', studio = null) {
    const rev = layer._pixelRev || 1;
    const key = `${layer.id}:${kindSuffix}:r${rev}`;
    if (tree.blobPool.has(key)) return key;

    const canvas = kindSuffix === 'mask' ? layer.maskCanvas : layer.canvas;
    // Navigateur : on partage la copie déjà faite pour l'historique linéaire (pas de relecture des
    // pixels ni de second exemplaire en mémoire).
    const shared = studio?.__snapClones?.get?.(layer.id);
    const sharedCanvas = shared ? (kindSuffix === 'mask' ? shared.mask : shared.canvas) : null;
    if (sharedCanvas && canvas && sharedCanvas.width === canvas.width && sharedCanvas.height === canvas.height) {
        tree.blobPool.set(key, { width: sharedCanvas.width, height: sharedCanvas.height, canvas: sharedCanvas });
        return key;
    }
    if (canvas && typeof canvas.getContext === 'function') {
        const w = canvas.width, h = canvas.height;
        const rgba = new Uint8Array(canvas.getContext('2d').getImageData(0, 0, w, h).data);
        tree.blobPool.set(key, { width: w, height: h, rgba });
        return key;
    }
    if (layer.rgba && layer.width && layer.height && kindSuffix === 'px') {
        tree.blobPool.set(key, { width: layer.width, height: layer.height, rgba: new Uint8Array(layer.rgba) });
        return key;
    }
    return null;
}

/**
 * Ajoute un nœud dans l'arbre d'historique :
 * - Si `currentNodeId` possède déjà un enfant, crée automatiquement une NOUVELLE BRANCHE
 *   (`Branche 2`, `Branche 3`...) sans jamais écraser les étapes précédentes !
 * - Ne duplique en RAM que les calques dont `_pixelRev` a changé (Copy-on-Write).
 */
export function pushBranchingHistoryNode(tree, studio, label = 'Modification') {
    if (!tree) return null;
    const parentId = tree.currentNodeId;
    const parentNode = tree.nodes.find((n) => n.id === parentId) || null;
    const existingChildren = tree.nodes.filter((n) => n.parentId === parentId);

    let branchId = parentNode ? parentNode.branchId : 'branch_1';
    let branchLabel = parentNode ? parentNode.branchLabel : 'Branche Principale';
    if (parentNode && existingChildren.length > 0) {
        tree.branchCounter = (tree.branchCounter || 1) + 1;
        branchId = `branch_${tree.branchCounter}`;
        branchLabel = `Branche ${String.fromCharCode(64 + Math.min(26, tree.branchCounter))}`;
    }

    const layerRefs = (studio.layers || []).map((l) => {
        const pxKey = internLayerPixelBlob(tree, l, 'px', studio);
        const maskKey = l.maskCanvas ? internLayerPixelBlob(tree, l, 'mask', studio) : null;
        return {
            meta: {
                id: l.id,
                name: l.name,
                kind: l.kind,
                width: l.width,
                height: l.height,
                x: l.x,
                y: l.y,
                scale: l.scale,
                rotation: l.rotation,
                opacity: l.opacity,
                fillOpacity: l.fillOpacity ?? 1,
                blendMode: l.blendMode,
                visible: l.visible,
                locked: l.locked,
                clippingMask: l.clippingMask,
                smartObject: l.smartObject,
                smartResourceId: l.smartResourceId || null,
                _pixelRev: l._pixelRev || 1,
                effects: l.effects ? structuredClone(l.effects) : null,
                blendIf: l.blendIf ? structuredClone(l.blendIf) : null,
                adjustment: l.adjustment ? structuredClone(l.adjustment) : null,
                textData: l.textData ? structuredClone(l.textData) : null,
                shapeData: l.shapeData ? structuredClone(l.shapeData) : null,
                patternData: l.patternData ? structuredClone(l.patternData) : null,
                displaceConfig: l.displaceConfig ? structuredClone(l.displaceConfig) : null,
                liveShader: l.liveShader ? structuredClone(l.liveShader) : null,
            },
            pxKey,
            maskKey,
        };
    });

    const node = {
        id: `hnode_${_historyNodeSeq++}_${Date.now().toString(36)}`,
        parentId,
        branchId,
        branchLabel,
        label,
        at: Date.now(),
        width: studio.width || 1440,
        height: studio.height || 960,
        activeLayerId: studio.activeLayerId,
        layerRefs,
    };

    tree.nodes.push(node);
    tree.currentNodeId = node.id;

    // Garde-fou mémoire : conserver jusqu'à 80 nœuds dans l'arbre
    if (tree.nodes.length > 80) {
        const removed = tree.nodes.shift();
        if (removed) {
            for (const c of tree.nodes) {
                if (c.parentId === removed.id) c.parentId = null;
            }
        }
    }
    return node;
}

export function getHistoryTreeBranches(tree) {
    if (!tree || !Array.isArray(tree.nodes)) return [];
    const byBranch = new Map();
    for (const node of tree.nodes) {
        if (!byBranch.has(node.branchId)) {
            byBranch.set(node.branchId, {
                branchId: node.branchId,
                branchLabel: node.branchLabel,
                nodes: [],
                headNodeId: node.id,
            });
        }
        const b = byBranch.get(node.branchId);
        b.nodes.push(node);
        b.headNodeId = node.id;
    }
    return Array.from(byBranch.values());
}

/**
 * Restaure n'importe quel nœud (de n'importe quelle branche) dans `studio`
 * sans détruire les autres branches !
 */
export function checkoutHistoryTreeNode(tree, studio, nodeId, makeCanvasFn = null) {
    const node = tree?.nodes?.find((n) => n.id === nodeId);
    if (!node) return false;

    studio.width = node.width;
    studio.height = node.height;
    studio.activeLayerId = node.activeLayerId;

    const buildCanvas = makeCanvasFn || ((w, h) => {
        if (typeof document === 'undefined') return null;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
    });

    studio.layers = node.layerRefs.map((ref) => {
        const pxBlob = ref.pxKey ? tree.blobPool.get(ref.pxKey) : null;
        const maskBlob = ref.maskKey ? tree.blobPool.get(ref.maskKey) : null;

        let canvas = null;
        let rgba = null;
        if (pxBlob?.canvas) {
            canvas = buildCanvas(pxBlob.width, pxBlob.height);
            canvas?.getContext('2d').drawImage(pxBlob.canvas, 0, 0);
        } else if (pxBlob) {
            canvas = buildCanvas(pxBlob.width, pxBlob.height);
            if (canvas) {
                canvas.getContext('2d').putImageData(
                    new ImageData(new Uint8ClampedArray(pxBlob.rgba), pxBlob.width, pxBlob.height),
                    0,
                    0,
                );
            } else {
                rgba = new Uint8Array(pxBlob.rgba);
            }
        }

        let maskCanvas = null;
        if (maskBlob?.canvas) {
            maskCanvas = buildCanvas(maskBlob.width, maskBlob.height);
            maskCanvas?.getContext('2d').drawImage(maskBlob.canvas, 0, 0);
        } else if (maskBlob) {
            maskCanvas = buildCanvas(maskBlob.width, maskBlob.height);
            if (maskCanvas) {
                maskCanvas.getContext('2d').putImageData(
                    new ImageData(new Uint8ClampedArray(maskBlob.rgba), maskBlob.width, maskBlob.height),
                    0,
                    0,
                );
            }
        }

        return {
            ...structuredClone(ref.meta),
            canvas,
            maskCanvas,
            ...(rgba ? { rgba } : {}),
        };
    });

    tree.currentNodeId = node.id;
    return true;
}

// ===========================================================================
// P2 · Objets Dynamiques Imbriqués Dédupliqués en RAM + Displacement Map Mockup
// ===========================================================================

export function createSmartObjectPool() {
    return new Map(); // resourceId -> { id, name, width, height, rgba: Uint8Array, subProjectState: object|null, updatedAt }
}

/**
 * Enregistre ou met à jour une ressource d'Objet Dynamique partagée en RAM :
 * si 10 calques référencent le même `resourceId`, un seul tampon RGBA source existe en mémoire !
 */
export function registerOrUpdateSmartResource(pool, {
    id,
    name = 'Objet_Dynamique.psb',
    width,
    height,
    rgba,
    subProjectState = null,
}) {
    const resId = id || `smartres_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const entry = {
        id: resId,
        name,
        width: Math.max(1, Math.round(width)),
        height: Math.max(1, Math.round(height)),
        rgba: rgba instanceof Uint8Array ? rgba : new Uint8Array(rgba || width * height * 4),
        subProjectState,
        updatedAt: Date.now(),
    };
    pool.set(resId, entry);
    return entry;
}

export function estimateSmartPoolMemorySavingsBytes(layers = [], pool = new Map()) {
    const refCounts = new Map();
    for (const l of layers) {
        if (l?.smartObject && l?.smartResourceId && pool.has(l.smartResourceId)) {
            refCounts.set(l.smartResourceId, (refCounts.get(l.smartResourceId) || 0) + 1);
        }
    }
    let savedBytes = 0;
    for (const [resId, count] of refCounts.entries()) {
        if (count > 1) {
            const res = pool.get(resId);
            savedBytes += (count - 1) * (res.width * res.height * 4);
        }
    }
    return savedBytes;
}

/**
 * Filtre / Mockup par Carte de Déplacement sub-pixel (`Displacement Map`) :
 * Déforme les coordonnées `(x, y)` du visuel `srcRgba` selon les variations de luminance
 * du calque de texture sous-jacent `mapRgba` (plis d'un t-shirt, mur de brique, eau)
 * et injecte un ombrage réaliste des creux (`foldShading`).
 */
export function applyDisplacementMapRgba(srcRgba, mapRgba, width, height, {
    scaleX = 18,          // -100 .. +100 px
    scaleY = 18,          // -100 .. +100 px
    foldShading = 45,     // 0 .. 100 % (assombrit les plis creux et éclaire les crêtes du tissu)
} = {}) {
    const out = new Uint8Array(width * height * 4);
    const shadeAmt = clamp01(foldShading / 100);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const mIdx = (y * width + x) * 4;
            const lumR = mapRgba[mIdx] / 255;
            const lumG = mapRgba[mIdx + 1] / 255;
            const lumAvg = 0.299 * lumR + 0.587 * lumG + 0.114 * (mapRgba[mIdx + 2] / 255);

            // Décalage centré sur le gris 50 % (128 -> 0 déplacement)
            const sx = clamp(x + (lumR - 0.5) * 2 * scaleX, 0, width - 1.001);
            const sy = clamp(y + (lumG - 0.5) * 2 * scaleY, 0, height - 1.001);

            const x0 = Math.floor(sx), y0 = Math.floor(sy);
            const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
            const fx = sx - x0, fy = sy - y0;

            const i00 = (y0 * width + x0) * 4;
            const i10 = (y0 * width + x1) * 4;
            const i01 = (y1 * width + x0) * 4;
            const i11 = (y1 * width + x1) * 4;

            const aTop = srcRgba[i00 + 3] * (1 - fx) + srcRgba[i10 + 3] * fx;
            const aBot = srcRgba[i01 + 3] * (1 - fx) + srcRgba[i11 + 3] * fx;
            const alpha = aTop * (1 - fy) + aBot * fy;
            if (alpha < 1) continue;

            // Ombrage multiplicatif doux des plis de la surface porteuse
            const lightFactor = 1 + (lumAvg - 0.5) * 1.15 * shadeAmt;
            for (let c = 0; c < 3; c++) {
                const cTop = srcRgba[i00 + c] * (1 - fx) + srcRgba[i10 + c] * fx;
                const cBot = srcRgba[i01 + c] * (1 - fx) + srcRgba[i11 + c] * fx;
                const val = (cTop * (1 - fy) + cBot * fy) * lightFactor;
                out[mIdx + c] = clampByte(val);
            }
            out[mIdx + 3] = clampByte(alpha);
        }
    }
    return out;
}

// ===========================================================================
// P4 · Importeurs Natifs Packs Adobe (.ACO / .ASE / .ABR / .ASL) & Stylet
// ===========================================================================

function hsbToRgbBytes(h01, s01, b01) {
    const i = Math.floor(h01 * 6);
    const f = h01 * 6 - i;
    const p = b01 * (1 - s01);
    const q = b01 * (1 - f * s01);
    const t = b01 * (1 - (1 - f) * s01);
    let r = 0, g = 0, b = 0;
    switch (i % 6) {
        case 0: r = b01; g = t; b = p; break;
        case 1: r = q; g = b01; b = p; break;
        case 2: r = p; g = b01; b = t; break;
        case 3: r = p; g = q; b = b01; break;
        case 4: r = t; g = p; b = b01; break;
        default: r = b01; g = p; b = q; break;
    }
    return [clampByte(r * 255), clampByte(g * 255), clampByte(b * 255)];
}

function rgbBytesToHex(r, g, b) {
    return `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`;
}

/**
 * Décode un nuancier binaire `.ACO` (versions 1 et 2 avec noms UTF-16BE,
 * espaces couleur RGB=0, HSB=1, CMYK=2, Lab=7, Grayscale=8).
 */
export function parseAcoSwatches(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (u8.length < 4) throw new Error('Fichier .ACO trop court');
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

    let offset = 0;
    const readBlock = () => {
        if (offset + 4 > u8.length) return null;
        const version = view.getUint16(offset, false);
        const count = view.getUint16(offset + 2, false);
        offset += 4;
        if (version !== 1 && version !== 2) return null;
        const list = [];
        for (let i = 0; i < count; i++) {
            if (offset + 10 > u8.length) break;
            const space = view.getUint16(offset, false);
            const w = view.getUint16(offset + 2, false);
            const x = view.getUint16(offset + 4, false);
            const y = view.getUint16(offset + 6, false);
            const z = view.getUint16(offset + 8, false);
            offset += 10;

            let name = `Nuance ${i + 1}`;
            if (version === 2 && offset + 4 <= u8.length) {
                const charLen = view.getUint32(offset, false);
                offset += 4;
                const byteLen = charLen * 2;
                if (offset + byteLen <= u8.length) {
                    let chars = '';
                    for (let c = 0; c < charLen; c++) {
                        const code = view.getUint16(offset + c * 2, false);
                        if (code !== 0) chars += String.fromCharCode(code);
                    }
                    if (chars.trim()) name = chars.trim();
                    offset += byteLen;
                }
            }

            let r = 128, g = 128, b = 128;
            if (space === 0) {
                r = w >> 8; g = x >> 8; b = y >> 8;
            } else if (space === 1) {
                [r, g, b] = hsbToRgbBytes(w / 65535, x / 65535, y / 65535);
            } else if (space === 2) {
                // CMYK du format .ACO : 0 = 100 % encre, 65535 = 0 % encre
                const c = 1 - w / 65535;
                const m = 1 - x / 65535;
                const yel = 1 - y / 65535;
                const k = 1 - z / 65535;
                r = Math.round(255 * (1 - c) * (1 - k));
                g = Math.round(255 * (1 - m) * (1 - k));
                b = Math.round(255 * (1 - yel) * (1 - k));
            } else if (space === 8) {
                const gray = Math.round(255 * (1 - w / 10000));
                r = g = b = clampByte(gray);
            }
            list.push({ name, hex: rgbBytesToHex(r, g, b), rgb: [r, g, b] });
        }
        return { version, list };
    };

    const first = readBlock();
    if (!first) throw new Error('En-tête .ACO non reconnu');
    const second = readBlock(); // Si un bloc v2 suit le bloc v1, il porte les vrais noms UTF-16
    return (second && second.version === 2 && second.list.length > 0) ? second.list : first.list;
}

/**
 * Encode une liste `[{ name, hex }]` en fichier binaire Adobe `.ACO` (v1 + v2 UTF-16BE).
 */
export function encodeAcoSwatches(swatches = []) {
    const chunks = [];
    const pushU16 = (v) => chunks.push((v >> 8) & 0xff, v & 0xff);
    const pushU32 = (v) => chunks.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);

    for (const ver of [1, 2]) {
        pushU16(ver);
        pushU16(swatches.length);
        for (const sw of swatches) {
            const hex = String(sw.hex || '#dfd57c').replace('#', '');
            const n = parseInt(hex, 16) || 0;
            const r = (n >> 16) & 255;
            const g = (n >> 8) & 255;
            const b = n & 255;
            pushU16(0); // RGB
            pushU16((r << 8) | r);
            pushU16((g << 8) | g);
            pushU16((b << 8) | b);
            pushU16(0);
            if (ver === 2) {
                const label = String(sw.name || hex);
                pushU32(label.length + 1);
                for (let i = 0; i < label.length; i++) pushU16(label.charCodeAt(i));
                pushU16(0);
            }
        }
    }
    return new Uint8Array(chunks);
}

/**
 * Décode un fichier Adobe Swatch Exchange `.ASE` (`ASEF`).
 */
export function parseAseSwatches(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (u8.length < 12 || String.fromCharCode(u8[0], u8[1], u8[2], u8[3]) !== 'ASEF') {
        throw new Error('Signature ASEF manquante');
    }
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const numBlocks = view.getUint32(8, false);
    let offset = 12;
    const out = [];

    for (let b = 0; b < numBlocks && offset + 6 <= u8.length; b++) {
        const blockType = view.getUint16(offset, false);
        const blockLen = view.getUint32(offset + 2, false);
        offset += 6;
        const blockEnd = Math.min(u8.length, offset + blockLen);
        if (blockType === 0x0001 && offset + 2 <= blockEnd) {
            const nameLen = view.getUint16(offset, false);
            let p = offset + 2;
            let name = '';
            for (let c = 0; c < nameLen && p + 2 <= blockEnd; c++, p += 2) {
                const ch = view.getUint16(p, false);
                if (ch !== 0) name += String.fromCharCode(ch);
            }
            if (p + 4 <= blockEnd) {
                const model = String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]).trim();
                p += 4;
                if (model === 'RGB' && p + 12 <= blockEnd) {
                    const r = clampByte(view.getFloat32(p, false) * 255);
                    const g = clampByte(view.getFloat32(p + 4, false) * 255);
                    const bl = clampByte(view.getFloat32(p + 8, false) * 255);
                    out.push({ name: name || `ASE ${out.length + 1}`, hex: rgbBytesToHex(r, g, bl), rgb: [r, g, bl] });
                }
            }
        }
        offset = blockEnd;
    }
    return out;
}

function decodePackBitsRow(u8, offset, byteCount, expectedPixels) {
    const out = new Uint8Array(expectedPixels);
    let src = offset;
    const end = Math.min(u8.length, offset + byteCount);
    let dst = 0;
    while (src < end && dst < expectedPixels) {
        const hdr = (u8[src++] << 24) >> 24; // int8 signé
        if (hdr >= 0) {
            const count = hdr + 1;
            for (let i = 0; i < count && src < end && dst < expectedPixels; i++) {
                out[dst++] = u8[src++];
            }
        } else if (hdr !== -128) {
            const count = 1 - hdr;
            const val = src < end ? u8[src++] : 0;
            for (let i = 0; i < count && dst < expectedPixels; i++) {
                out[dst++] = val;
            }
        }
    }
    return out;
}

/**
 * Décode un pack de pinceaux `.ABR` :
 * - Supporte `.ABR` v1 / v2 (pinceaux calculés ronds/elliptiques & pinceaux échantillonnés matriciels)
 * - Supporte `.ABR` v6 / v10 (`8BIM samp` : pointes de pinceaux matricielles PackBits ou Raw)
 * Retourne un tableau de pinceaux `{ id, name, width, height, alphaMask, spacing, hardness, roundness, angle }`.
 */
export function parseAbrBrushes(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (u8.length < 4) throw new Error('Fichier .ABR vide ou invalide');
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const version = view.getUint16(0, false);
    const brushes = [];

    if (version === 1 || version === 2) {
        const count = view.getUint16(2, false);
        let off = 4;
        for (let i = 0; i < count && off + 6 <= u8.length; i++) {
            const bType = view.getUint16(off, false);
            const bSize = view.getUint32(off + 2, false);
            const bodyStart = off + 6;
            const bodyEnd = Math.min(u8.length, bodyStart + bSize);

            if (bType === 1 && bodyStart + 14 <= bodyEnd) {
                // Pinceau paramétrique (Computed Brush)
                const diameter = clamp(view.getUint16(bodyStart + 6, false), 2, 256);
                const roundness = clamp(view.getUint16(bodyStart + 8, false), 10, 100);
                const angle = view.getInt16(bodyStart + 10, false);
                const hardness = clamp(view.getUint16(bodyStart + 12, false), 0, 100);
                const spacing = clamp(view.getUint16(bodyStart + 4, false), 5, 200);
                brushes.push(buildParametricAbrTip({
                    name: `ABR Pointe ${i + 1} (${diameter}px)`,
                    diameter,
                    hardness,
                    roundness,
                    angle,
                    spacing,
                }));
            } else if (bType === 2 && bodyStart + 26 <= bodyEnd) {
                // Pinceau matriciel échantillonné v1/v2
                let p = bodyStart + 6; // misc(4) + spacing(2)
                const spacing = clamp(view.getUint16(bodyStart + 4, false), 5, 200);
                if (version === 2 && p + 4 <= bodyEnd) {
                    const nameLen = view.getUint32(p, false);
                    p += 4 + nameLen * 2;
                }
                p += 1; // antialias byte
                if (p + 26 <= bodyEnd) {
                    p += 8; // short bounds
                    const top = view.getInt32(p, false);
                    const left = view.getInt32(p + 4, false);
                    const bottom = view.getInt32(p + 8, false);
                    const right = view.getInt32(p + 12, false);
                    const depth = view.getUint16(p + 16, false);
                    const comp = u8[p + 18];
                    p += 19;
                    const w = right - left;
                    const h = bottom - top;
                    if (w > 0 && h > 0 && w <= 2500 && h <= 2500 && depth === 8) {
                        const alpha = readAbrRasterPlane(u8, view, p, bodyEnd, w, h, comp);
                        if (alpha) {
                            brushes.push({
                                id: `abr_v2_${i}_${Date.now().toString(36)}`,
                                name: `Pinceau ABR #${i + 1}`,
                                width: w,
                                height: h,
                                alphaMask: alpha,
                                spacing,
                                hardness: 80,
                                roundness: 100,
                                angle: 0,
                            });
                        }
                    }
                }
            }
            off = bodyEnd;
        }
        return brushes;
    }

    // Format moderne .ABR v6 .. v10 : sections `8BIM` (`samp`, `desc`, `patt`)
    const subVersion = view.getUint16(2, false);
    let off = 4;
    let tipIdx = 1;
    while (off + 12 <= u8.length) {
        const sig = String.fromCharCode(u8[off], u8[off + 1], u8[off + 2], u8[off + 3]);
        if (sig !== '8BIM') {
            off++;
            continue;
        }
        const tag = String.fromCharCode(u8[off + 4], u8[off + 5], u8[off + 6], u8[off + 7]);
        const sectionLen = view.getUint32(off + 8, false);
        const secStart = off + 12;
        const secEnd = Math.min(u8.length, secStart + sectionLen);

        if (tag === 'samp') {
            let p = secStart;
            while (p + 8 <= secEnd) {
                const brushLen = view.getUint32(p, false);
                p += 4;
                if (brushLen <= 0 || p + brushLen > secEnd) break;
                const bEnd = p + brushLen;
                // En-tête d'échantillon : 37 octets de clé UUID + header (47 octets en subVersion 1, 301 octets en subVersion 2)
                const headerSkip = subVersion === 1 ? 47 : 301;
                const rPos = p + headerSkip;
                if (rPos + 19 <= bEnd) {
                    const top = view.getInt32(rPos, false);
                    const left = view.getInt32(rPos + 4, false);
                    const bottom = view.getInt32(rPos + 8, false);
                    const right = view.getInt32(rPos + 12, false);
                    const depth = view.getUint16(rPos + 16, false);
                    const comp = u8[rPos + 18];
                    const w = right - left;
                    const h = bottom - top;
                    if (w > 0 && h > 0 && w <= 2500 && h <= 2500 && depth === 8) {
                        const alpha = readAbrRasterPlane(u8, view, rPos + 19, bEnd, w, h, comp);
                        if (alpha) {
                            brushes.push({
                                id: `abr_samp_${tipIdx}_${Date.now().toString(36)}`,
                                name: `Pointe ABR #${tipIdx++} (${w}×${h})`,
                                width: w,
                                height: h,
                                alphaMask: alpha,
                                spacing: 18,
                                hardness: 85,
                                roundness: 100,
                                angle: 0,
                            });
                        }
                    }
                }
                p = bEnd + ((4 - (brushLen % 4)) % 4);
            }
        }

        off = secEnd + (sectionLen % 2);
    }

    return brushes;
}

function readAbrRasterPlane(u8, view, pos, end, w, h, compression) {
    if (compression === 0) {
        if (pos + w * h > end) return null;
        return new Uint8Array(u8.subarray(pos, pos + w * h));
    }
    if (compression === 1) {
        if (pos + h * 2 > end) return null;
        const rowCounts = new Uint16Array(h);
        for (let y = 0; y < h; y++) {
            rowCounts[y] = view.getUint16(pos + y * 2, false);
        }
        let dataPtr = pos + h * 2;
        const out = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) {
            const row = decodePackBitsRow(u8, dataPtr, rowCounts[y], w);
            out.set(row, y * w);
            dataPtr += rowCounts[y];
        }
        return out;
    }
    return null;
}

function buildParametricAbrTip({ name, diameter = 48, hardness = 70, roundness = 100, angle = 0, spacing = 20 }) {
    const w = diameter, h = diameter;
    const alpha = new Uint8Array(w * h);
    const cx = (w - 1) / 2, cy = (h - 1) / 2;
    const rad = Math.max(1, diameter / 2);
    const ryScale = Math.max(0.15, roundness / 100);
    const ang = (angle * Math.PI) / 180;
    const cosA = Math.cos(ang), sinA = Math.sin(ang);
    const hard01 = clamp01(hardness / 100);

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const dx = x - cx, dy = y - cy;
            const rx = dx * cosA + dy * sinA;
            const ry = (-dx * sinA + dy * cosA) / ryScale;
            const d = Math.hypot(rx, ry) / rad;
            if (d <= 1) {
                const v = d <= hard01 ? 1 : 1 - (d - hard01) / Math.max(0.02, 1 - hard01);
                alpha[y * w + x] = clampByte(v * v * 255);
            }
        }
    }
    return {
        id: `abr_param_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        name,
        width: w,
        height: h,
        alphaMask: alpha,
        spacing,
        hardness,
        roundness,
        angle,
    };
}

/**
 * Encode une pointe personnalisée `{ name, width, height, alphaMask }` en vrai fichier `.ABR` v6.2 (`8BIM samp`)
 * et permet aussi de définir un pinceau directement depuis un calque ou une sélection (`createCustomBrushFromRgba`) !
 */
export function encodeAbrSampledBrush({ width, height, alphaMask }) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const headerSkip = 301;
    const brushPayloadLen = headerSkip + 19 + w * h;
    const paddedBrushLen = brushPayloadLen + ((4 - (brushPayloadLen % 4)) % 4);
    const sampSectionLen = 4 + paddedBrushLen;
    const total = 4 + 12 + sampSectionLen;

    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);
    view.setUint16(0, 6, false);  // Version 6
    view.setUint16(2, 2, false);  // Subversion 2
    out.set([0x38, 0x42, 0x49, 0x4d], 4); // "8BIM"
    out.set([0x73, 0x61, 0x6d, 0x70], 8); // "samp"
    view.setUint32(12, sampSectionLen, false);
    view.setUint32(16, brushPayloadLen, false);

    const rPos = 20 + headerSkip;
    view.setInt32(rPos, 0, false);      // top
    view.setInt32(rPos + 4, 0, false);  // left
    view.setInt32(rPos + 8, h, false);  // bottom
    view.setInt32(rPos + 12, w, false); // right
    view.setUint16(rPos + 16, 8, false);// depth = 8-bit
    out[rPos + 18] = 0;                 // compression = 0 (raw)
    out.set(alphaMask.subarray(0, w * h), rPos + 19);
    return out;
}

export function createCustomBrushFromRgba(rgba, width, height, { name = 'Mon Pinceau Kaona', selectionMask = null } = {}) {
    const alpha = new Uint8Array(width * height);
    for (let i = 0; i < width * height; i++) {
        const idx = i * 4;
        const a = rgba[idx + 3] / 255;
        const sel = selectionMask ? (selectionMask[i] / 255) : 1;
        // Dans une pointe .ABR, un fond sombre sur blanc devient opaque dans la pointe de pinceau
        const darkness = 1 - (0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]) / 255;
        const tipVal = a < 0.98 ? a : Math.max(0.12, darkness);
        alpha[i] = clampByte(tipVal * sel * 255);
    }
    return {
        id: `custom_brush_${Date.now().toString(36)}`,
        name,
        width,
        height,
        alphaMask: alpha,
        spacing: 22,
        hardness: 90,
        roundness: 100,
        angle: 0,
    };
}

/**
 * Importe un fichier `.ASL` (Adobe Layer Styles — binaire `8BIM StyL` ou JSON Kaona/Photopea).
 */
export function parseAslLayerStyles(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    const text = new TextDecoder('utf-8', { fatal: false }).decode(u8);
    if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : (parsed?.styles || [parsed]);
        // Styles fournis par un fichier externe : assainis avant d'atteindre les panneaux de l'Atelier.
        return (Array.isArray(list) ? list : [list])
            .map((style) => sanitizeUntrustedLayerMeta(style))
            .filter(Boolean);
    }
    // Extraction heuristique des descripteurs binaires .ASL (`dsdw`, `oglw`, `frFX`, `bevl`, `sofi`, `GrFl`)
    const ascii = new TextDecoder('latin1').decode(u8);
    if (!ascii.includes('8BIM') && !ascii.includes('StyL')) {
        throw new Error('Signature .ASL non reconnue');
    }
    const styles = [];
    const chunks = ascii.split('StyL');
    chunks.slice(1).forEach((chunk, idx) => {
        styles.push({
            id: `asl_style_${idx + 1}_${Date.now().toString(36)}`,
            label: `Style ASL #${idx + 1}`,
            effects: {
                dropShadow: { enabled: chunk.includes('DrSh') || chunk.includes('dsdw'), color: '#000000', opacity: 0.68, angle: 120, distance: 10, blur: 18 },
                outerGlow: { enabled: chunk.includes('OrGl') || chunk.includes('oglw'), color: '#dfd57c', opacity: 0.75, blur: 22 },
                bevelEmboss: { enabled: chunk.includes('ebbl') || chunk.includes('bevl'), depth: 7, blur: 5, angle: 120, highlightColor: '#ffffff', highlightOpacity: 0.78, shadowColor: '#000000', shadowOpacity: 0.55 },
                stroke: { enabled: chunk.includes('FrFX') || chunk.includes('frFX'), color: '#ffffff', opacity: 0.95, size: 3, position: 'outside' },
            },
        });
    });
    return styles.length ? styles : [{
        id: `asl_default_${Date.now().toString(36)}`,
        label: 'Style .ASL Importé',
        effects: { dropShadow: { enabled: true, color: '#000000', opacity: 0.65, angle: 120, distance: 10, blur: 16 } },
    }];
}

/**
 * Calcule la réponse temps réel d'un stylet (Wacom / Surface / Apple Pencil via PointerEvent)
 * pour moduler la taille, l'opacité, l'angle d'inclinaison et la diffusion (scatter).
 */
export function computeStylusBrushDynamics(pointerInfo = {}, baseSize = 32, baseOpacity = 90, dynamics = {}) {
    const isPen = pointerInfo.pointerType === 'pen' || (pointerInfo.pressure !== undefined && pointerInfo.pressure > 0 && pointerInfo.pressure !== 0.5);
    const rawPressure = isPen ? clamp(Number(pointerInfo.pressure) || 0.5, 0.05, 1) : 1.0;
    const gamma = clamp(Number(dynamics.pressureCurveGamma) || 1.0, 0.35, 2.5);
    const p = Math.pow(rawPressure, gamma);

    const pressureSize = dynamics.pressureControlsSize !== false;
    const pressureOpacity = Boolean(dynamics.pressureControlsOpacity);
    const tiltX = Number(pointerInfo.tiltX) || 0;
    const tiltY = Number(pointerInfo.tiltY) || 0;
    const tiltMag = Math.min(1, Math.hypot(tiltX, tiltY) / 75);
    const tiltAngleDeg = (tiltX !== 0 || tiltY !== 0) ? (Math.atan2(tiltY, tiltX) * 180) / Math.PI : 0;

    const effectiveSize = Math.max(1, baseSize * (pressureSize && isPen ? (0.18 + 0.82 * p) : 1));
    const effectiveOpacity = clamp(baseOpacity * (pressureOpacity && isPen ? (0.15 + 0.85 * p) : 1), 1, 100);
    const scatterPx = (Number(dynamics.scatter) || 0) * 0.01 * baseSize;

    return {
        isPen,
        pressure: Number(p.toFixed(3)),
        size: Number(effectiveSize.toFixed(2)),
        opacity: Number(effectiveOpacity.toFixed(1)),
        roundness: Math.round(100 - tiltMag * 45),
        angleDeg: Number(((Number(dynamics.angleJitter) || 0) * 0.5 + tiltAngleDeg).toFixed(1)),
        scatterOffsetX: scatterPx > 0 ? (Math.random() * 2 - 1) * scatterPx : 0,
        scatterOffsetY: scatterPx > 0 ? (Math.random() * 2 - 1) * scatterPx : 0,
    };
}

// ===========================================================================
// P8 · Moteur Typographique Pro (Crénage Optique vs Métrique, Variable Fonts, Warp Text)
// ===========================================================================

export const TEXT_WARP_STYLES = [
    { id: 'none', label: 'Aucune déformation (Droit)' },
    { id: 'arc', label: '⌒ Arc' },
    { id: 'arc-lower', label: '⌣ Arc inférieur' },
    { id: 'arc-upper', label: '⌢ Arc supérieur' },
    { id: 'arch', label: '∩ Arche monumentale (Arch)' },
    { id: 'bulge', label: '⬭ Gonflement (Bulge)' },
    { id: 'shell-upper', label: '扇 Coquille supérieure' },
    { id: 'flag', label: '⚑ Drapeau (Flag)' },
    { id: 'wave', label: '∿ Onde sinusoïdale (Wave)' },
    { id: 'fish', label: '🐟 Poisson (Fish)' },
    { id: 'rise', label: '↗ Élévation éditoriale (Rise)' },
    { id: 'fisheye', label: '◎ Œil-de-poisson (Fisheye)' },
    { id: 'inflate', label: '⊕ Dilatation (Inflate)' },
    { id: 'squeeze', label: '⋈ Compression centrale (Squeeze)' },
    { id: 'twist', label: '🌀 Torsion (Twist)' },
];

// Matrice heuristique + géométrique haute précision des paires de crénage optique (en millièmes d'em)
// corrigeant les cavités visuelles diagonales/surplombs (`AV`, `WA`, `To`, `LT`, `Yo`, `P.`, `F,`, etc.)
const OPTICAL_CLASS_SHAPES = {
    // [leftProfileTop, leftProfileMid, leftProfileBot, rightProfileTop, rightProfileMid, rightProfileBot]
    // 0 = fût vertical plein, >0 = retrait / vide optique (ex: barre du T en bas, diagonale du A en haut)
    A: [0.42, 0.20, 0.00, 0.42, 0.20, 0.00],
    V: [0.00, 0.20, 0.42, 0.00, 0.20, 0.42],
    W: [0.00, 0.16, 0.34, 0.00, 0.16, 0.34],
    Y: [0.00, 0.28, 0.44, 0.00, 0.28, 0.44],
    T: [0.00, 0.40, 0.44, 0.00, 0.40, 0.44],
    L: [0.00, 0.00, 0.00, 0.46, 0.46, 0.00],
    F: [0.00, 0.00, 0.00, 0.00, 0.18, 0.45],
    P: [0.00, 0.00, 0.00, 0.04, 0.12, 0.46],
    O: [0.16, 0.00, 0.16, 0.16, 0.00, 0.16],
    C: [0.16, 0.00, 0.16, 0.20, 0.35, 0.20],
    o: [0.32, 0.08, 0.14, 0.32, 0.08, 0.14],
    a: [0.32, 0.10, 0.06, 0.30, 0.04, 0.04],
    e: [0.32, 0.08, 0.14, 0.32, 0.14, 0.16],
    u: [0.30, 0.06, 0.10, 0.30, 0.04, 0.04],
    r: [0.30, 0.04, 0.04, 0.30, 0.38, 0.44],
    v: [0.30, 0.18, 0.36, 0.30, 0.18, 0.36],
    w: [0.30, 0.14, 0.30, 0.30, 0.14, 0.30],
    y: [0.30, 0.18, 0.38, 0.30, 0.18, 0.38],
    '.': [0.55, 0.55, 0.05, 0.55, 0.55, 0.05],
    ',': [0.55, 0.55, 0.05, 0.55, 0.55, 0.05],
    defaultUpper: [0.04, 0.04, 0.04, 0.04, 0.04, 0.04],
    defaultLower: [0.28, 0.05, 0.05, 0.28, 0.05, 0.05],
};

function getGlyphOpticalProfile(ch) {
    if (OPTICAL_CLASS_SHAPES[ch]) return OPTICAL_CLASS_SHAPES[ch];
    if (ch >= 'A' && ch <= 'Z') return OPTICAL_CLASS_SHAPES.defaultUpper;
    if (ch >= 'a' && ch <= 'z') return OPTICAL_CLASS_SHAPES.defaultLower;
    return [0.15, 0.15, 0.15, 0.15, 0.15, 0.15];
}

/**
 * Calcule les ajustements d'interlettrage paire par paire (en em, ex: -0.085 em sur "AV" ou "To")
 * lorsque `kerningMode === 'optical'`. En mode `'metric'`, retourne des zéros pour laisser
 * le moteur OpenType natif (`font-kerning: normal`) appliquer les tables `kern` / `GPOS`.
 */
export function computeOpticalKerningAdjustments(text = '', kerningMode = 'metric') {
    const chars = Array.from(String(text || ''));
    if (chars.length <= 1 || kerningMode !== 'optical') {
        return new Float32Array(Math.max(0, chars.length - 1));
    }

    const deltasEm = new Float32Array(chars.length - 1);
    const targetGap = 0.22; // Vide optique moyen de référence entre deux fûts droits (ex: "HI" / "nn")
    for (let i = 0; i < chars.length - 1; i++) {
        const a = chars[i];
        const b = chars[i + 1];
        if (a === ' ' || b === ' ') continue;
        const profA = getGlyphOpticalProfile(a);
        const profB = getGlyphOpticalProfile(b);
        // Cavité entre le profil droit de A (indices 3..5) et le profil gauche de B (indices 0..2)
        const gapTop = profA[3] + profB[0];
        const gapMid = profA[4] + profB[1];
        const gapBot = profA[5] + profB[2];
        const minPhysicalTouch = Math.min(gapTop, gapMid, gapBot);
        const perceivedGap = (gapTop * 0.32 + gapMid * 0.38 + gapBot * 0.30);

        // Rapprocher les paires complémentaires (ex: A+V, T+o, W+a, P+.) sans collisionner leurs pointes
        const excess = perceivedGap - targetGap;
        const maxSafeTighten = Math.min(0.14, minPhysicalTouch * 0.85 + 0.095);
        deltasEm[i] = clamp(-excess * 0.36, -maxSafeTighten, 0.04);
    }
    return deltasEm;
}

/**
 * Déforme un tampon RGBA typographique selon l'une des 15 enveloppes `Warp Text` classiques
 * (`bend` -100..+100 %, `horizDistort` -100..+100 %).
 */
export function applyTextWarpEnvelopeRgba(rgba, width, height, {
    style = 'none',
    bend = 40,
    horizDistort = 0,
} = {}) {
    if (!style || style === 'none' || (Math.abs(bend) < 0.5 && Math.abs(horizDistort) < 0.5)) {
        return new Uint8Array(rgba);
    }

    const b = clamp(bend / 100, -1, 1);
    const hd = clamp(horizDistort / 100, -1, 1);
    const out = new Uint8Array(width * height * 4);

    for (let y = 0; y < height; y++) {
        const v = (y / Math.max(1, height - 1)) * 2 - 1; // -1 (haut) .. +1 (bas)
        for (let x = 0; x < width; x++) {
            const u = (x / Math.max(1, width - 1)) * 2 - 1; // -1 (gauche) .. +1 (droite)

            let su = u;
            let sv = v;

            switch (style) {
                case 'arc':
                case 'arch':
                    sv = v + b * (1 - u * u) * 0.45;
                    if (style === 'arc') su = u / Math.max(0.35, 1 - b * v * 0.22);
                    break;
                case 'arc-upper':
                    sv = v < 0 ? v + b * (1 - u * u) * 0.55 * (-v) : v;
                    break;
                case 'arc-lower':
                    sv = v > 0 ? v - b * (1 - u * u) * 0.55 * v : v;
                    break;
                case 'bulge':
                case 'inflate': {
                    const r2 = u * u + v * v;
                    const factor = 1 - b * (1 - Math.min(1, r2)) * 0.42;
                    su = u * factor;
                    sv = v * factor;
                    break;
                }
                case 'squeeze':
                    su = u / Math.max(0.3, 1 - b * (1 - v * v) * 0.42);
                    break;
                case 'flag':
                    sv = v + Math.sin(u * Math.PI) * b * 0.36;
                    break;
                case 'wave':
                    sv = v + Math.sin(u * Math.PI * 2) * b * 0.26;
                    su = u + Math.sin(v * Math.PI * 2) * b * 0.08;
                    break;
                case 'fish':
                    sv = v / Math.max(0.28, 1 + b * Math.sin(u * Math.PI) * 0.45);
                    break;
                case 'rise':
                    sv = v + u * b * 0.38;
                    break;
                case 'shell-upper':
                    if (v < 0.2) sv = v + b * (1 - u * u) * 0.38;
                    su = u * (1 + b * (0.5 - v) * 0.16);
                    break;
                case 'fisheye': {
                    const rad = Math.hypot(u, v);
                    if (rad > 1e-4 && rad < 1.1) {
                        const nr = Math.pow(rad, 1 + b * 0.65);
                        su = (u / rad) * nr;
                        sv = (v / rad) * nr;
                    }
                    break;
                }
                case 'twist': {
                    const rad = Math.hypot(u, v);
                    const ang = (1 - Math.min(1, rad)) * b * 1.65;
                    const ca = Math.cos(ang), sa = Math.sin(ang);
                    su = u * ca - v * sa;
                    sv = u * sa + v * ca;
                    break;
                }
                default:
                    break;
            }

            // Distorsion horizontale trapézoïdale optionnelle
            if (Math.abs(hd) > 0.01) {
                sv = sv / Math.max(0.3, 1 + hd * u * 0.42);
            }

            const sx = ((su + 1) * 0.5) * (width - 1);
            const sy = ((sv + 1) * 0.5) * (height - 1);
            if (sx < 0 || sx >= width - 1 || sy < 0 || sy >= height - 1) continue;

            const x0 = Math.floor(sx), y0 = Math.floor(sy);
            const fx = sx - x0, fy = sy - y0;
            const i00 = (y0 * width + x0) * 4;
            const i10 = (y0 * width + x0 + 1) * 4;
            const i01 = ((y0 + 1) * width + x0) * 4;
            const i11 = ((y0 + 1) * width + x0 + 1) * 4;

            const aTop = rgba[i00 + 3] * (1 - fx) + rgba[i10 + 3] * fx;
            const aBot = rgba[i01 + 3] * (1 - fx) + rgba[i11 + 3] * fx;
            const alpha = aTop * (1 - fy) + aBot * fy;
            if (alpha < 1) continue;

            const dst = (y * width + x) * 4;
            for (let c = 0; c < 3; c++) {
                const top = rgba[i00 + c] * (1 - fx) + rgba[i10 + c] * fx;
                const bot = rgba[i01 + c] * (1 - fx) + rgba[i11 + c] * fx;
                out[dst + c] = clampByte(top * (1 - fy) + bot * fy);
            }
            out[dst + 3] = clampByte(alpha);
        }
    }
    return out;
}

// ===========================================================================
// P10 · Studio d'Éclairage 3D sur Relief (Bump Lighting) & Shaders Live
// ===========================================================================

export function applyStudio3dBumpLightingRgba(rgba, width, height, {
    lightX = 0.28,          // 0..1 position du projecteur
    lightY = 0.24,          // 0..1
    lightZ = 0.35,          // 0.05..1.2 hauteur au-dessus de la toile
    bumpStrength = 55,      // 0..100 relief normal map
    ambient = 28,           // 0..100 lumière ambiante
    intensity = 135,        // 0..250 %
    metallicGloss = 45,     // 0..100 brillance spéculaire Blinn-Phong
    kelvinTintHex = '#fff1d6',
    coneSpot = true,
} = {}) {
    const out = new Uint8Array(rgba.length);
    const cleanHex = String(kelvinTintHex || '#fff1d6').replace('#', '');
    const nHex = parseInt(cleanHex, 16) || 0xfff1d6;
    const lrCol = ((nHex >> 16) & 255) / 255;
    const lgCol = ((nHex >> 8) & 255) / 255;
    const lbCol = (nHex & 255) / 255;

    const amb = clamp01(ambient / 100);
    const power = clamp(intensity / 100, 0, 3);
    const bumpScale = (bumpStrength / 100) * 4.5;
    const shininess = 8 + (metallicGloss / 100) * 72;
    const specGain = (metallicGloss / 100) * 0.65;

    const getLum = (x, y) => {
        const cx = clamp(x, 0, width - 1);
        const cy = clamp(y, 0, height - 1);
        const idx = (cy * width + cx) * 4;
        return (0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]) / 255;
    };

    for (let y = 0; y < height; y++) {
        const ny = y / Math.max(1, height - 1);
        for (let x = 0; x < width; x++) {
            const nx = x / Math.max(1, width - 1);
            const idx = (y * width + x) * 4;
            if (rgba[idx + 3] === 0) continue;

            // Normale de surface via gradients Sobel de la luminance (Bump Channel)
            const dX = (getLum(x + 1, y) - getLum(x - 1, y)) * bumpScale;
            const dY = (getLum(x, y + 1) - getLum(x, y - 1)) * bumpScale;
            const nLen = Math.hypot(-dX, -dY, 1);
            const N = [-dX / nLen, -dY / nLen, 1 / nLen];

            const lx = lightX - nx;
            const ly = lightY - ny;
            const lz = Math.max(0.05, lightZ);
            const lDist = Math.hypot(lx, ly, lz);
            const L = [lx / lDist, ly / lDist, lz / lDist];

            const ndotl = Math.max(0, N[0] * L[0] + N[1] * L[1] + N[2] * L[2]);
            // Demi-vecteur Blinn-Phong H = normalize(L + V) avec V = (0, 0, 1)
            const hLen = Math.hypot(L[0], L[1], L[2] + 1);
            const ndoth = Math.max(0, (N[0] * L[0] + N[1] * L[1] + N[2] * (L[2] + 1)) / hLen);
            const spec = Math.pow(ndoth, shininess) * specGain;

            const spotFalloff = coneSpot ? Math.max(0, 1 - Math.hypot(lx, ly) * 0.92) : 1.0;
            const diffR = amb + ndotl * power * spotFalloff * lrCol;
            const diffG = amb + ndotl * power * spotFalloff * lgCol;
            const diffB = amb + ndotl * power * spotFalloff * lbCol;

            out[idx] = clampByte(rgba[idx] * diffR + spec * spotFalloff * lrCol * 255);
            out[idx + 1] = clampByte(rgba[idx + 1] * diffG + spec * spotFalloff * lgCol * 255);
            out[idx + 2] = clampByte(rgba[idx + 2] * diffB + spec * spotFalloff * lbCol * 255);
            out[idx + 3] = rgba[idx + 3];
        }
    }
    return out;
}

export const PROCEDURAL_SHADER_PRESETS = [
    { id: 'kaleidoscope-6', label: '❄ Kaléidoscope Polaire 6 Axes' },
    { id: 'defisheye', label: '📷 Correction Optique Dé-Fisheye' },
    { id: 'atkinson-1bit', label: '🖥 Dithering Rétro 1-Bit Macintosh (Atkinson)' },
    { id: 'crt-tube', label: '📺 Moniteur cathodique à grille d’ouverture' },
    { id: 'chromatic-prism', label: '🌈 Prisme Spectral & Dispersion Radiale' },
    { id: 'solarize-sabattier', label: '☀ Effet Sabattier / Solarisation Man Ray' },
];

// Préréglages renommés : un calque enregistré avant le renommage garde l'ancien id dans `liveShader.presetId`.
// Clé : empreinte de l'ancien id (voir src/render/legacy-id.js).
export const RENAMED_SHADER_PRESETS = Object.freeze({ 'c65570449bf19026': 'crt-tube' });

/** L'id actuel d'un préréglage de shader procédural enregistré, ancien ou non. */
export function canonicalShaderPresetId(id) {
    if (typeof id !== 'string' || !id || PROCEDURAL_SHADER_PRESETS.some((p) => p.id === id)) return id;
    const fp = legacyFingerprint(id);
    return Object.prototype.hasOwnProperty.call(RENAMED_SHADER_PRESETS, fp) ? RENAMED_SHADER_PRESETS[fp] : id;
}

export function applyProceduralShaderPresetRgba(rgba, width, height, {
    presetId,
    preset,
    amount = 75,
} = {}) {
    const resolvedPreset = canonicalShaderPresetId(presetId || preset || 'kaleidoscope-6');
    const amt = clamp01(amount / 100);
    if (amt <= 0.001) return new Uint8Array(rgba);

    if (resolvedPreset === 'atkinson-1bit' || resolvedPreset === 'dither-atkinson') {
        const lumBuf = new Float32Array(width * height);
        for (let i = 0; i < width * height; i++) {
            lumBuf[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
        }
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const i = y * width + x;
                const oldP = lumBuf[i];
                const newP = oldP >= 128 ? 255 : 0;
                lumBuf[i] = newP;
                const err8 = (oldP - newP) / 8; // Diffusion 6/8ème signature Bill Atkinson
                if (x + 1 < width) lumBuf[i + 1] += err8;
                if (x + 2 < width) lumBuf[i + 2] += err8;
                if (y + 1 < height) {
                    if (x > 0) lumBuf[i + width - 1] += err8;
                    lumBuf[i + width] += err8;
                    if (x + 1 < width) lumBuf[i + width + 1] += err8;
                }
                if (y + 2 < height) lumBuf[i + width * 2] += err8;
            }
        }
        const out = new Uint8Array(rgba.length);
        for (let i = 0; i < width * height; i++) {
            const idx = i * 4;
            const v = lumBuf[i];
            out[idx] = clampByte(rgba[idx] * (1 - amt) + v * amt);
            out[idx + 1] = clampByte(rgba[idx + 1] * (1 - amt) + v * amt);
            out[idx + 2] = clampByte(rgba[idx + 2] * (1 - amt) + v * amt);
            out[idx + 3] = rgba[idx + 3];
        }
        return out;
    }

    const out = new Uint8Array(rgba.length);
    const cx = (width - 1) / 2, cy = (height - 1) / 2;
    const maxR = Math.hypot(cx, cy) || 1;

    const sampleClamped = (sx, sy, ch) => {
        const x = clamp(Math.round(sx), 0, width - 1);
        const y = clamp(Math.round(sy), 0, height - 1);
        return rgba[(y * width + x) * 4 + ch];
    };

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = (y * width + x) * 4;
            if (resolvedPreset === 'kaleidoscope-6') {
                const dx = x - cx, dy = y - cy;
                const rad = Math.hypot(dx, dy);
                const seg = Math.PI / 3;
                let ang = Math.atan2(dy, dx) % (seg * 2);
                if (ang < 0) ang += seg * 2;
                if (ang > seg) ang = seg * 2 - ang;
                const sx = cx + Math.cos(ang) * rad;
                const sy = cy + Math.sin(ang) * rad;
                out[idx] = clampByte(rgba[idx] * (1 - amt) + sampleClamped(sx, sy, 0) * amt);
                out[idx + 1] = clampByte(rgba[idx + 1] * (1 - amt) + sampleClamped(sx, sy, 1) * amt);
                out[idx + 2] = clampByte(rgba[idx + 2] * (1 - amt) + sampleClamped(sx, sy, 2) * amt);
                out[idx + 3] = rgba[idx + 3];
            } else if (resolvedPreset === 'defisheye') {
                const nx = (x - cx) / cx, ny = (y - cy) / cy;
                const r2 = nx * nx + ny * ny;
                const k = -0.34 * amt;
                const factor = 1 + k * r2;
                const sx = cx + nx * factor * cx;
                const sy = cy + ny * factor * cy;
                out[idx] = sampleClamped(sx, sy, 0);
                out[idx + 1] = sampleClamped(sx, sy, 1);
                out[idx + 2] = sampleClamped(sx, sy, 2);
                out[idx + 3] = rgba[idx + 3];
            } else if (resolvedPreset === 'crt-tube') {
                const scan = (y % 3 === 0) ? (1 - 0.35 * amt) : 1.0;
                const subMaskR = (x % 3 === 0) ? 1.12 : 0.92;
                const subMaskG = (x % 3 === 1) ? 1.12 : 0.92;
                const subMaskB = (x % 3 === 2) ? 1.12 : 0.92;
                out[idx] = clampByte(rgba[idx] * scan * (1 + (subMaskR - 1) * amt));
                out[idx + 1] = clampByte(rgba[idx + 1] * scan * (1 + (subMaskG - 1) * amt));
                out[idx + 2] = clampByte(rgba[idx + 2] * scan * (1 + (subMaskB - 1) * amt));
                out[idx + 3] = rgba[idx + 3];
            } else if (resolvedPreset === 'chromatic-prism') {
                const dx = x - cx, dy = y - cy;
                const distNorm = Math.hypot(dx, dy) / maxR;
                const shift = distNorm * distNorm * 18 * amt;
                const ux = dx / Math.max(1, Math.hypot(dx, dy));
                const uy = dy / Math.max(1, Math.hypot(dx, dy));
                out[idx] = sampleClamped(x + ux * shift, y + uy * shift, 0);
                out[idx + 1] = rgba[idx + 1];
                out[idx + 2] = sampleClamped(x - ux * shift, y - uy * shift, 2);
                out[idx + 3] = rgba[idx + 3];
            } else {
                // solarize-sabattier
                const inv = (v) => (v > 128 ? 255 - (v - 128) * 2 : v * 2);
                out[idx] = clampByte(rgba[idx] * (1 - amt) + inv(rgba[idx]) * amt);
                out[idx + 1] = clampByte(rgba[idx + 1] * (1 - amt) + inv(rgba[idx + 1]) * amt);
                out[idx + 2] = clampByte(rgba[idx + 2] * (1 - amt) + inv(rgba[idx + 2]) * amt);
                out[idx + 3] = rgba[idx + 3];
            }
        }
    }
    return out;
}

// ===========================================================================
// Morphologie de Sélection, Booléens Vectoriels & Alignement
// ===========================================================================

export function expandSelectionMask(mask, width, height, radiusPx = 4) {
    const r = Math.max(1, Math.min(32, Math.round(radiusPx)));
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let maxV = 0;
            for (let dy = -r; dy <= r; dy++) {
                const sy = y + dy;
                if (sy < 0 || sy >= height) continue;
                for (let dx = -r; dx <= r; dx++) {
                    if (dx * dx + dy * dy > r * r) continue;
                    const sx = x + dx;
                    if (sx < 0 || sx >= width) continue;
                    const v = mask[sy * width + sx];
                    if (v > maxV) maxV = v;
                }
            }
            out[y * width + x] = maxV;
        }
    }
    return out;
}

export function contractSelectionMask(mask, width, height, radiusPx = 4) {
    const r = Math.max(1, Math.min(32, Math.round(radiusPx)));
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let minV = 255;
            for (let dy = -r; dy <= r; dy++) {
                const sy = y + dy;
                if (sy < 0 || sy >= height) { minV = 0; break; }
                for (let dx = -r; dx <= r; dx++) {
                    if (dx * dx + dy * dy > r * r) continue;
                    const sx = x + dx;
                    if (sx < 0 || sx >= width) { minV = 0; break; }
                    const v = mask[sy * width + sx];
                    if (v < minV) minV = v;
                }
            }
            out[y * width + x] = minV;
        }
    }
    return out;
}

export function borderSelectionMask(mask, width, height, widthPx = 4) {
    const expanded = expandSelectionMask(mask, width, height, Math.max(1, Math.ceil(widthPx / 2)));
    const contracted = contractSelectionMask(mask, width, height, Math.max(1, Math.floor(widthPx / 2)));
    const out = new Uint8Array(width * height);
    for (let i = 0; i < out.length; i++) {
        out[i] = clampByte(expanded[i] - contracted[i]);
    }
    return out;
}

export function combineBinaryMasksBoolean(maskA, maskB, op = 'unite') {
    const len = Math.min(maskA.length, maskB.length);
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        const a = maskA[i] / 255;
        const b = maskB[i] / 255;
        let v = a;
        if (op === 'unite') v = 1 - (1 - a) * (1 - b);
        else if (op === 'subtract') v = a * (1 - b);
        else if (op === 'intersect') v = a * b;
        else if (op === 'exclude') v = a + b - 2 * a * b; // XOR doux
        out[i] = clampByte(v * 255);
    }
    return out;
}
