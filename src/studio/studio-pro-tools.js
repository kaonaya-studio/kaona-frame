// Vagues 5 & 6 (v1.6) — Outils Spécialisés, Tuiles Éparses 256×256 CoW,
// Segmentation d'Objet Locale Zéro-Cloud & Pont Multi-Calques vers Kaona Create :
// 1. Espace « Sélectionner et Masquer » (Alpha Matting Cheveux/Fourrure + Décontamination Couleur)
// 2. Panneau Couches (RGB, CMYK, Lab, Alpha + Tons directs Spot / Pantone Overprint)
// 3. Pile de Filtres Dynamiques (Smart Filters) non-destructifs et rééditables
// 4. Lasso Magnétique, Outil Pièce (Patch), Déplacement basé sur le contenu, Cadres (Frame Tool),
//    Gomme d'arrière-plan, Remplacement de couleur, Tampon Motif, Stabilisateur Corde Tendue, Dual Brush,
//    Texte sur tracé Bézier libre & Vertical, Règle/Rapporteur, Notes & Comptage
// 5. Grille de tuiles éparses 256×256 Copy-on-Write (SparseTileGrid256)
// 6. Segmentation d'objet locale zéro-cloud (clic géodésique Oklab ou prompt sémantique FR/EN)
// 7. Constructeur de bundle multi-calques pour la timeline de Kaona Create

import { encodeRgbaToPngBytes } from './multi-format-codecs.js';

// ============================================================================
// 1. Espace « Sélectionner et Masquer » : Alpha Matting Cheveux & Décontamination
// ============================================================================

export function refineSelectionEdgeMattingRgba(rgba, mask, width, height, {
    radius = 5,
    contrast = 20,
    shiftEdge = 0, // -100..+100
    smooth = 1,
    feather = 1.0,
} = {}) {
    const pxCount = width * height;
    const baseAlpha = new Float32Array(pxCount);
    for (let i = 0; i < pxCount; i++) {
        baseAlpha[i] = Math.max(0, Math.min(1, (mask[i] ?? 0) / 255));
    }

    const r = Math.max(1, Math.min(24, Math.round(Number(radius) || 5)));
    const refined = new Float32Array(baseAlpha);

    // Pour chaque pixel proche d'une transition (bande de rayon r), estimer F (avant-plan) et B (arrière-plan)
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = y * width + x;
            let minA = 1;
            let maxA = 0;
            let fgR = 0; let fgG = 0; let fgB = 0; let fgW = 0;
            let bgR = 0; let bgG = 0; let bgB = 0; let bgW = 0;

            const y0 = Math.max(0, y - r);
            const y1 = Math.min(height - 1, y + r);
            const x0 = Math.max(0, x - r);
            const x1 = Math.min(width - 1, x + r);

            for (let ny = y0; ny <= y1; ny++) {
                for (let nx = x0; nx <= x1; nx++) {
                    const nIdx = ny * width + nx;
                    const na = baseAlpha[nIdx];
                    if (na < minA) minA = na;
                    if (na > maxA) maxA = na;
                    const nOff = nIdx * 4;
                    const spatialW = 1 / (1 + Math.hypot(nx - x, ny - y));
                    if (na >= 0.85) {
                        fgR += rgba[nOff] * spatialW;
                        fgG += rgba[nOff + 1] * spatialW;
                        fgB += rgba[nOff + 2] * spatialW;
                        fgW += spatialW;
                    } else if (na <= 0.15) {
                        bgR += rgba[nOff] * spatialW;
                        bgG += rgba[nOff + 1] * spatialW;
                        bgB += rgba[nOff + 2] * spatialW;
                        bgW += spatialW;
                    }
                }
            }

            if (maxA - minA > 0.12 && fgW > 0 && bgW > 0) {
                fgR /= fgW; fgG /= fgW; fgB /= fgW;
                bgR /= bgW; bgG /= bgW; bgB /= bgW;
                const dfr = fgR - bgR;
                const dfg = fgG - bgG;
                const dfb = fgB - bgB;
                const denom = dfr * dfr + dfg * dfg + dfb * dfb;
                if (denom > 36) {
                    const pOff = idx * 4;
                    const ir = rgba[pOff] - bgR;
                    const ig = rgba[pOff + 1] - bgG;
                    const ib = rgba[pOff + 2] - bgB;
                    const colorAlpha = Math.max(0, Math.min(1, (ir * dfr + ig * dfg + ib * dfb) / denom));
                    refined[idx] = baseAlpha[idx] * 0.30 + colorAlpha * 0.70;
                }
            }
        }
    }

    // Lissage léger / contour progressif (feather)
    const blurPasses = Math.max(0, Math.min(4, Math.round((Number(smooth) || 0) * 0.5 + (Number(feather) || 0) * 0.5)));
    let cur = refined;
    for (let p = 0; p < blurPasses; p++) {
        const next = new Float32Array(pxCount);
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                let sum = 0;
                let cnt = 0;
                for (let dy = -1; dy <= 1; dy++) {
                    const ny = y + dy;
                    if (ny < 0 || ny >= height) continue;
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = x + dx;
                        if (nx < 0 || nx >= width) continue;
                        sum += cur[ny * width + nx];
                        cnt++;
                    }
                }
                next[y * width + x] = sum / cnt;
            }
        }
        cur = next;
    }

    // Décalage du contour (shiftEdge) & Contraste S-curve
    const shift = Math.max(-0.45, Math.min(0.45, (Number(shiftEdge) || 0) / 200));
    const cFactor = 1 + Math.max(0, Math.min(100, Number(contrast) || 0)) / 35;
    const outMask = new Uint8Array(pxCount);
    for (let i = 0; i < pxCount; i++) {
        let a = Math.max(0, Math.min(1, cur[i] + (cur[i] > 0.02 && cur[i] < 0.98 ? shift : 0)));
        a = 0.5 + (a - 0.5) * cFactor;
        outMask[i] = Math.round(Math.max(0, Math.min(1, a)) * 255);
    }
    return outMask;
}

export function decontaminateEdgeColorsRgba(rgba, matteMask, width, height, amount = 0.85) {
    const out = new Uint8ClampedArray(rgba);
    const strength = Math.max(0, Math.min(1, Number(amount) || 0.85));
    const searchR = 6;

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = y * width + x;
            const alpha = matteMask[idx] ?? 255;
            out[idx * 4 + 3] = alpha;
            if (alpha <= 4 || alpha >= 246 || strength <= 0) continue;

            // Chercher les pixels d'avant-plan franc les plus proches (alpha >= 246)
            let sumR = 0; let sumG = 0; let sumB = 0; let sumW = 0;
            const y0 = Math.max(0, y - searchR);
            const y1 = Math.min(height - 1, y + searchR);
            const x0 = Math.max(0, x - searchR);
            const x1 = Math.min(width - 1, x + searchR);

            for (let ny = y0; ny <= y1; ny++) {
                for (let nx = x0; nx <= x1; nx++) {
                    const nIdx = ny * width + nx;
                    if ((matteMask[nIdx] ?? 0) >= 246) {
                        const w = 1 / (0.5 + (nx - x) ** 2 + (ny - y) ** 2);
                        sumR += rgba[nIdx * 4] * w;
                        sumG += rgba[nIdx * 4 + 1] * w;
                        sumB += rgba[nIdx * 4 + 2] * w;
                        sumW += w;
                    }
                }
            }

            if (sumW > 0) {
                const cleanR = sumR / sumW;
                const cleanG = sumG / sumW;
                const cleanB = sumB / sumW;
                const edgeWeight = strength * (1 - alpha / 255);
                const pOff = idx * 4;
                out[pOff] = Math.round(rgba[pOff] + (cleanR - rgba[pOff]) * edgeWeight);
                out[pOff + 1] = Math.round(rgba[pOff + 1] + (cleanG - rgba[pOff + 1]) * edgeWeight);
                out[pOff + 2] = Math.round(rgba[pOff + 2] + (cleanB - rgba[pOff + 2]) * edgeWeight);
            }
        }
    }
    return out;
}

export function renderSelectAndMaskPreviewRgba(rgba, mask, width, height, viewMode = 'rubylith') {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = y * width + x;
            const off = i * 4;
            const a = (mask[i] ?? 255) / 255;
            const r = rgba[off];
            const g = rgba[off + 1];
            const b = rgba[off + 2];

            if (viewMode === 'bw_matte') {
                const v = Math.round(a * 255);
                out[off] = out[off + 1] = out[off + 2] = v;
                out[off + 3] = 255;
            } else if (viewMode === 'on_black') {
                out[off] = Math.round(r * a);
                out[off + 1] = Math.round(g * a);
                out[off + 2] = Math.round(b * a);
                out[off + 3] = 255;
            } else if (viewMode === 'on_white') {
                out[off] = Math.round(r * a + 255 * (1 - a));
                out[off + 1] = Math.round(g * a + 255 * (1 - a));
                out[off + 2] = Math.round(b * a + 255 * (1 - a));
                out[off + 3] = 255;
            } else if (viewMode === 'checkerboard') {
                const chk = (((x >>> 3) + (y >>> 3)) & 1) ? 196 : 140;
                out[off] = Math.round(r * a + chk * (1 - a));
                out[off + 1] = Math.round(g * a + chk * (1 - a));
                out[off + 2] = Math.round(b * a + chk * (1 - a));
                out[off + 3] = 255;
            } else {
                // Rubylith classique : zones masquées teintées rouge semi-transparent
                const maskAmt = (1 - a) * 0.58;
                out[off] = Math.round(r * (1 - maskAmt) + 235 * maskAmt);
                out[off + 1] = Math.round(g * (1 - maskAmt) + 28 * maskAmt);
                out[off + 2] = Math.round(b * (1 - maskAmt) + 36 * maskAmt);
                out[off + 3] = 255;
            }
        }
    }
    return out;
}

// ============================================================================
// 2. Panneau Couches (RGB / CMYK / Lab / Alpha + Tons Directs Spot / Pantone)
// ============================================================================

export function extractDocumentChannels(rgba, width, height, spotChannels = []) {
    const pxCount = width * height;
    const R = new Uint8Array(pxCount);
    const G = new Uint8Array(pxCount);
    const B = new Uint8Array(pxCount);
    const A = new Uint8Array(pxCount);
    const C = new Uint8Array(pxCount);
    const M = new Uint8Array(pxCount);
    const Y = new Uint8Array(pxCount);
    const K = new Uint8Array(pxCount);
    const L = new Uint8Array(pxCount);

    for (let i = 0; i < pxCount; i++) {
        const r = rgba[i * 4];
        const g = rgba[i * 4 + 1];
        const b = rgba[i * 4 + 2];
        const a = rgba[i * 4 + 3];
        R[i] = r; G[i] = g; B[i] = b; A[i] = a;

        const nr = r / 255; const ng = g / 255; const nb = b / 255;
        const k = 1 - Math.max(nr, ng, nb);
        const denom = Math.max(1e-5, 1 - k);
        C[i] = Math.round(((1 - nr - k) / denom) * 255);
        M[i] = Math.round(((1 - ng - k) / denom) * 255);
        Y[i] = Math.round(((1 - nb - k) / denom) * 255);
        K[i] = Math.round(k * 255);
        L[i] = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    }

    return {
        R, G, B, A, C, M, Y, K, L,
        spots: spotChannels.map((sp) => ({
            id: sp.id || 'spot-1',
            name: sp.name || 'PANTONE 871 C (Or)',
            colorRgb: sp.colorRgb || [212, 175, 55],
            solidity: sp.solidity ?? 0.75,
            density: sp.density instanceof Uint8Array ? sp.density : new Uint8Array(pxCount),
        })),
    };
}

export function compositeWithChannelVisibilityAndSpots(rgba, width, height, {
    visibleChannels = ['R', 'G', 'B', 'A'],
    soloChannel = null,
    spotChannels = [],
} = {}) {
    const pxCount = width * height;
    const out = new Uint8ClampedArray(pxCount * 4);
    if (soloChannel) {
        const planes = extractDocumentChannels(rgba, width, height, spotChannels);
        const spotHit = planes.spots.find((s) => s.id === soloChannel || s.name === soloChannel);
        const plane = spotHit ? spotHit.density : (planes[soloChannel] || planes.L);
        const invertInk = ['C', 'M', 'Y', 'K'].includes(soloChannel) || Boolean(spotHit);
        for (let i = 0; i < pxCount; i++) {
            const v = invertInk ? (255 - plane[i]) : plane[i];
            out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v;
            out[i * 4 + 3] = 255;
        }
        return out;
    }

    const showR = Array.isArray(visibleChannels) ? visibleChannels.includes('R') : (visibleChannels?.r !== false && visibleChannels?.R !== false);
    const showG = Array.isArray(visibleChannels) ? visibleChannels.includes('G') : (visibleChannels?.g !== false && visibleChannels?.G !== false);
    const showB = Array.isArray(visibleChannels) ? visibleChannels.includes('B') : (visibleChannels?.b !== false && visibleChannels?.B !== false);
    const showA = Array.isArray(visibleChannels) ? visibleChannels.includes('A') : (visibleChannels?.a !== false && visibleChannels?.A !== false);

    for (let i = 0; i < pxCount; i++) {
        let r = showR ? rgba[i * 4] : 0;
        let g = showG ? rgba[i * 4 + 1] : 0;
        let b = showB ? rgba[i * 4 + 2] : 0;
        const a = showA ? rgba[i * 4 + 3] : 255;

        // Surimpression soustractive des encres de ton direct (Spot Inks / Vernis)
        for (const sp of spotChannels) {
            const densBuf = sp.density || sp.mask;
            if (sp.visible === false || !densBuf) continue;
            const d = (densBuf[i] || 0) / 255;
            if (d <= 0) continue;
            const sol = Math.max(0, Math.min(1, sp.solidity ?? 0.75));
            let [sr, sg, sb] = sp.colorRgb || (Array.isArray(sp.color) ? sp.color : [212, 175, 55]);
            if (typeof sp.color === 'string' && /^#[0-9a-f]{6}$/i.test(sp.color)) {
                sr = parseInt(sp.color.slice(1, 3), 16);
                sg = parseInt(sp.color.slice(3, 5), 16);
                sb = parseInt(sp.color.slice(5, 7), 16);
            }
            // Mélange hybride : surimpression (multiply) à faible solidité + couverture opaque (metallic) à haute solidité
            const multR = (r * sr) / 255;
            const multG = (g * sg) / 255;
            const multB = (b * sb) / 255;
            const inkR = multR * (1 - sol) + sr * sol;
            const inkG = multG * (1 - sol) + sg * sol;
            const inkB = multB * (1 - sol) + sb * sol;
            r = Math.round(r * (1 - d) + inkR * d);
            g = Math.round(g * (1 - d) + inkG * d);
            b = Math.round(b * (1 - d) + inkB * d);
        }

        out[i * 4] = r;
        out[i * 4 + 1] = g;
        out[i * 4 + 2] = b;
        out[i * 4 + 3] = a;
    }
    return out;
}

// ============================================================================
// 3. Pile Non-Destructive de Filtres Dynamiques (Smart Filters)
// ============================================================================

export const SMART_FILTER_DEFS = [
    { type: 'gaussian_blur', label: 'Flou gaussien', defaultParams: { radius: 4 } },
    { type: 'unsharp_mask', label: 'Accentuation (Unsharp Mask)', defaultParams: { amount: 85, radius: 2 } },
    { type: 'high_pass', label: 'Passe-haut (High Pass)', defaultParams: { radius: 3 } },
    { type: 'motion_blur', label: 'Flou directionnel', defaultParams: { distance: 8, angleDeg: 0 } },
    { type: 'halftone_screen', label: 'Trame de demi-teintes', defaultParams: { cellSize: 6 } },
    { type: 'chromatic_aberration', label: 'Frange chromatique optique', defaultParams: { shiftPx: 3 } },
];

function boxBlurRgba(src, width, height, radius) {
    const r = Math.max(1, Math.min(24, Math.round(radius)));
    const tmp = new Float32Array(src.length);
    const out = new Uint8ClampedArray(src.length);
    // Passe horizontale
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            let sr = 0; let sg = 0; let sb = 0; let sa = 0; let cnt = 0;
            const x0 = Math.max(0, x - r);
            const x1 = Math.min(width - 1, x + r);
            for (let nx = x0; nx <= x1; nx++) {
                const o = (y * width + nx) * 4;
                sr += src[o]; sg += src[o + 1]; sb += src[o + 2]; sa += src[o + 3];
                cnt++;
            }
            const d = (y * width + x) * 4;
            tmp[d] = sr / cnt; tmp[d + 1] = sg / cnt; tmp[d + 2] = sb / cnt; tmp[d + 3] = sa / cnt;
        }
    }
    // Passe verticale
    for (let y = 0; y < height; y++) {
        const y0 = Math.max(0, y - r);
        const y1 = Math.min(height - 1, y + r);
        for (let x = 0; x < width; x++) {
            let sr = 0; let sg = 0; let sb = 0; let sa = 0; let cnt = 0;
            for (let ny = y0; ny <= y1; ny++) {
                const o = (ny * width + x) * 4;
                sr += tmp[o]; sg += tmp[o + 1]; sb += tmp[o + 2]; sa += tmp[o + 3];
                cnt++;
            }
            const d = (y * width + x) * 4;
            out[d] = Math.round(sr / cnt);
            out[d + 1] = Math.round(sg / cnt);
            out[d + 2] = Math.round(sb / cnt);
            out[d + 3] = Math.round(sa / cnt);
        }
    }
    return out;
}

export function evaluateSmartFiltersStackRgba(baseRgba, width, height, smartFilters = []) {
    let current = new Uint8ClampedArray(baseRgba);
    if (!Array.isArray(smartFilters) || !smartFilters.length) return current;

    for (const sf of smartFilters) {
        if (!sf || sf.enabled === false) continue;
        const params = sf.params || {};
        const opacity = Math.max(0, Math.min(1, sf.opacity ?? 1));
        let filtered = current;

        if (sf.type === 'gaussian_blur') {
            filtered = boxBlurRgba(current, width, height, params.radius ?? 4);
        } else if (sf.type === 'unsharp_mask') {
            const blurred = boxBlurRgba(current, width, height, params.radius ?? 2);
            const amt = (params.amount ?? 85) / 100;
            filtered = new Uint8ClampedArray(current.length);
            for (let i = 0; i < current.length; i += 4) {
                filtered[i] = Math.max(0, Math.min(255, Math.round(current[i] + (current[i] - blurred[i]) * amt)));
                filtered[i + 1] = Math.max(0, Math.min(255, Math.round(current[i + 1] + (current[i + 1] - blurred[i + 1]) * amt)));
                filtered[i + 2] = Math.max(0, Math.min(255, Math.round(current[i + 2] + (current[i + 2] - blurred[i + 2]) * amt)));
                filtered[i + 3] = current[i + 3];
            }
        } else if (sf.type === 'high_pass') {
            const blurred = boxBlurRgba(current, width, height, params.radius ?? 3);
            filtered = new Uint8ClampedArray(current.length);
            for (let i = 0; i < current.length; i += 4) {
                filtered[i] = Math.max(0, Math.min(255, 128 + current[i] - blurred[i]));
                filtered[i + 1] = Math.max(0, Math.min(255, 128 + current[i + 1] - blurred[i + 1]));
                filtered[i + 2] = Math.max(0, Math.min(255, 128 + current[i + 2] - blurred[i + 2]));
                filtered[i + 3] = current[i + 3];
            }
        } else if (sf.type === 'motion_blur') {
            const dist = Math.max(1, Math.min(32, Math.round(params.distance ?? 8)));
            const rad = ((params.angleDeg ?? 0) * Math.PI) / 180;
            const dx = Math.cos(rad);
            const dy = Math.sin(rad);
            filtered = new Uint8ClampedArray(current.length);
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    let sr = 0; let sg = 0; let sb = 0; let cnt = 0;
                    for (let k = -dist; k <= dist; k++) {
                        const sx = Math.max(0, Math.min(width - 1, Math.round(x + dx * k)));
                        const sy = Math.max(0, Math.min(height - 1, Math.round(y + dy * k)));
                        const o = (sy * width + sx) * 4;
                        sr += current[o]; sg += current[o + 1]; sb += current[o + 2];
                        cnt++;
                    }
                    const d = (y * width + x) * 4;
                    filtered[d] = Math.round(sr / cnt);
                    filtered[d + 1] = Math.round(sg / cnt);
                    filtered[d + 2] = Math.round(sb / cnt);
                    filtered[d + 3] = current[d + 3];
                }
            }
        } else if (sf.type === 'halftone_screen') {
            const cell = Math.max(3, Math.min(24, Math.round(params.cellSize ?? 6)));
            filtered = new Uint8ClampedArray(current.length);
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    const cx = Math.floor(x / cell) * cell + cell * 0.5;
                    const cy = Math.floor(y / cell) * cell + cell * 0.5;
                    const sx = Math.min(width - 1, Math.round(cx));
                    const sy = Math.min(height - 1, Math.round(cy));
                    const o = (sy * width + sx) * 4;
                    const lum = (0.299 * current[o] + 0.587 * current[o + 1] + 0.114 * current[o + 2]) / 255;
                    const dotR = (1 - lum) * cell * 0.68;
                    const inside = Math.hypot(x - cx, y - cy) <= dotR;
                    const d = (y * width + x) * 4;
                    const v = inside ? 20 : 245;
                    filtered[d] = filtered[d + 1] = filtered[d + 2] = v;
                    filtered[d + 3] = current[d + 3];
                }
            }
        } else if (sf.type === 'chromatic_aberration') {
            const sh = Math.max(1, Math.min(16, Math.round(params.shiftPx ?? 3)));
            filtered = new Uint8ClampedArray(current.length);
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    const d = (y * width + x) * 4;
                    const rx = Math.max(0, x - sh);
                    const bx = Math.min(width - 1, x + sh);
                    filtered[d] = current[(y * width + rx) * 4];
                    filtered[d + 1] = current[d + 1];
                    filtered[d + 2] = current[(y * width + bx) * 4 + 2];
                    filtered[d + 3] = current[d + 3];
                }
            }
        }

        if (opacity < 1 || sf.mask) {
            const next = new Uint8ClampedArray(current.length);
            for (let p = 0; p < width * height; p++) {
                const m = sf.mask ? (sf.mask[p] / 255) : 1;
                const w = opacity * m;
                const o = p * 4;
                next[o] = Math.round(current[o] * (1 - w) + filtered[o] * w);
                next[o + 1] = Math.round(current[o + 1] * (1 - w) + filtered[o + 1] * w);
                next[o + 2] = Math.round(current[o + 2] * (1 - w) + filtered[o + 2] * w);
                next[o + 3] = current[o + 3];
            }
            current = next;
        } else {
            current = filtered;
        }
    }
    return current;
}

// ============================================================================
// 4. Outils Spécialisés
// ============================================================================

/**
 * Lasso Magnétique : aimante le tracé entre les points d'ancrage sur la crête de gradient Sobel maximale.
 */
export function computeMagneticLassoPath(rgba, width, height, anchorPoints = [], { searchWidth = 8 } = {}) {
    if (!Array.isArray(anchorPoints) || anchorPoints.length < 2) return anchorPoints || [];
    const lum = new Float32Array(width * height);
    for (let i = 0; i < width * height; i++) {
        lum[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    }
    const gradAt = (x, y) => {
        const cx = Math.max(1, Math.min(width - 2, Math.round(x)));
        const cy = Math.max(1, Math.min(height - 2, Math.round(y)));
        const gx = lum[cy * width + (cx + 1)] - lum[cy * width + (cx - 1)];
        const gy = lum[(cy + 1) * width + cx] - lum[(cy - 1) * width + cx];
        return Math.hypot(gx, gy);
    };

    const sw = Math.max(1, Math.min(24, Math.round(searchWidth)));
    const path = [];

    for (let a = 0; a < anchorPoints.length - 1; a++) {
        const p0 = anchorPoints[a];
        const p1 = anchorPoints[a + 1];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const nx = -dy / dist;
        const ny = dx / dist;
        const steps = Math.max(2, Math.ceil(dist / 2));

        let prevOffset = 0;
        for (let s = 0; s < steps; s++) {
            const t = s / steps;
            const bx = p0.x + dx * t;
            const by = p0.y + dy * t;
            if (s === 0) {
                path.push({ x: Math.round(p0.x), y: Math.round(p0.y) });
                continue;
            }
            let bestOff = prevOffset;
            let bestScore = -Infinity;
            for (let off = -sw; off <= sw; off++) {
                // Régularisation de continuité pour éviter les sauts brusques
                const smoothnessPenalty = Math.abs(off - prevOffset) * 3.5;
                const score = gradAt(bx + nx * off, by + ny * off) - smoothnessPenalty;
                if (score > bestScore) {
                    bestScore = score;
                    bestOff = off;
                }
            }
            prevOffset = bestOff;
            path.push({
                x: Math.max(0, Math.min(width - 1, Math.round(bx + nx * bestOff))),
                y: Math.max(0, Math.min(height - 1, Math.round(by + ny * bestOff))),
            });
        }
    }
    const last = anchorPoints[anchorPoints.length - 1];
    path.push({ x: Math.round(last.x), y: Math.round(last.y) });
    return path;
}

/**
 * Outil Pièce (Patch Tool) : copie la texture depuis (x + sourceOffsetX, y + sourceOffsetY)
 * dans `selectionMask` en harmonisant la luminance/chrominance de bord (type Poisson rapide).
 */
export function applyPatchToolRgba(rgba, width, height, selectionMask, sourceOffsetX = 20, sourceOffsetY = 0) {
    const out = new Uint8ClampedArray(rgba);
    // Calculer le décalage moyen de couleur sur le bord de la sélection pour fondre sans couture
    let diffR = 0; let diffG = 0; let diffB = 0; let borderCnt = 0;

    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const idx = y * width + x;
            if ((selectionMask[idx] || 0) < 128) continue;
            const isBorder = (selectionMask[idx - 1] || 0) < 128
                || (selectionMask[idx + 1] || 0) < 128
                || (selectionMask[idx - width] || 0) < 128
                || (selectionMask[idx + width] || 0) < 128;
            if (!isBorder) continue;
            const sx = Math.max(0, Math.min(width - 1, Math.round(x + sourceOffsetX)));
            const sy = Math.max(0, Math.min(height - 1, Math.round(y + sourceOffsetY)));
            const sOff = (sy * width + sx) * 4;
            const dOff = idx * 4;
            diffR += rgba[dOff] - rgba[sOff];
            diffG += rgba[dOff + 1] - rgba[sOff + 1];
            diffB += rgba[dOff + 2] - rgba[sOff + 2];
            borderCnt++;
        }
    }
    if (borderCnt > 0) {
        diffR /= borderCnt; diffG /= borderCnt; diffB /= borderCnt;
    }

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = y * width + x;
            const m = (selectionMask[idx] || 0) / 255;
            if (m <= 0) continue;
            const sx = Math.max(0, Math.min(width - 1, Math.round(x + sourceOffsetX)));
            const sy = Math.max(0, Math.min(height - 1, Math.round(y + sourceOffsetY)));
            const sOff = (sy * width + sx) * 4;
            const dOff = idx * 4;
            const pr = Math.max(0, Math.min(255, rgba[sOff] + diffR));
            const pg = Math.max(0, Math.min(255, rgba[sOff + 1] + diffG));
            const pb = Math.max(0, Math.min(255, rgba[sOff + 2] + diffB));
            out[dOff] = Math.round(rgba[dOff] * (1 - m) + pr * m);
            out[dOff + 1] = Math.round(rgba[dOff + 1] * (1 - m) + pg * m);
            out[dOff + 2] = Math.round(rgba[dOff + 2] * (1 - m) + pb * m);
        }
    }
    return out;
}

/**
 * Outil Déplacement basé sur le contenu (Content-Aware Move) :
 * reconstruit l'arrière-plan à l'emplacement d'origine (mode 'move') et déplace le sujet avec fusion douce.
 */
export function applyContentAwareMoveRgba(rgba, width, height, selectionMask, deltaX = 30, deltaY = 0, { mode = 'move' } = {}) {
    const out = new Uint8ClampedArray(rgba);

    if (mode !== 'extend') {
        // Reconstruire la zone source quittée à partir des pixels environnants hors sélection
        for (let y = 0; y < height; y++) {
            // Trouver les pixels sains à gauche et à droite sur la même ligne
            let leftColor = [rgba[y * width * 4], rgba[y * width * 4 + 1], rgba[y * width * 4 + 2]];
            for (let x = 0; x < width; x++) {
                const idx = y * width + x;
                if ((selectionMask[idx] || 0) < 32) {
                    leftColor = [rgba[idx * 4], rgba[idx * 4 + 1], rgba[idx * 4 + 2]];
                } else {
                    // Chercher la couleur saine à droite
                    let rx = x;
                    while (rx < width - 1 && (selectionMask[y * width + rx] || 0) >= 32) rx++;
                    const rIdx = y * width + rx;
                    const rightColor = [rgba[rIdx * 4], rgba[rIdx * 4 + 1], rgba[rIdx * 4 + 2]];
                    const t = rx > x ? 1 / (rx - x + 1) : 0.5;
                    leftColor = [
                        Math.round(leftColor[0] * (1 - t) + rightColor[0] * t),
                        Math.round(leftColor[1] * (1 - t) + rightColor[1] * t),
                        Math.round(leftColor[2] * (1 - t) + rightColor[2] * t),
                    ];
                    out[idx * 4] = leftColor[0];
                    out[idx * 4 + 1] = leftColor[1];
                    out[idx * 4 + 2] = leftColor[2];
                }
            }
        }
    }

    // Déposer la sélection à (x + deltaX, y + deltaY)
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const sIdx = y * width + x;
            const m = (selectionMask[sIdx] || 0) / 255;
            if (m <= 0) continue;
            const tx = Math.round(x + deltaX);
            const ty = Math.round(y + deltaY);
            if (tx < 0 || tx >= width || ty < 0 || ty >= height) continue;
            const dOff = (ty * width + tx) * 4;
            const sOff = sIdx * 4;
            out[dOff] = Math.round(out[dOff] * (1 - m) + rgba[sOff] * m);
            out[dOff + 1] = Math.round(out[dOff + 1] * (1 - m) + rgba[sOff + 1] * m);
            out[dOff + 2] = Math.round(out[dOff + 2] * (1 - m) + rgba[sOff + 2] * m);
        }
    }
    return out;
}

export function applyBackgroundEraserDab(rgba, width, height, {
    centerX,
    centerY,
    radius = 20,
    tolerance = 38,
} = {}) {
    const out = new Uint8ClampedArray(rgba);
    const cx = Math.max(0, Math.min(width - 1, Math.round(centerX)));
    const cy = Math.max(0, Math.min(height - 1, Math.round(centerY)));
    const refOff = (cy * width + cx) * 4;
    const refR = rgba[refOff];
    const refG = rgba[refOff + 1];
    const refB = rgba[refOff + 2];
    const rad = Math.max(1, Number(radius) || 20);
    const tol = Math.max(2, Number(tolerance) || 38) * 1.732;

    const x0 = Math.max(0, Math.floor(cx - rad));
    const x1 = Math.min(width - 1, Math.ceil(cx + rad));
    const y0 = Math.max(0, Math.floor(cy - rad));
    const y1 = Math.min(height - 1, Math.ceil(cy + rad));

    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d > rad) continue;
            const off = (y * width + x) * 4;
            const colorDist = Math.hypot(out[off] - refR, out[off + 1] - refG, out[off + 2] - refB);
            if (colorDist <= tol) {
                const erase = (1 - colorDist / tol) * (1 - (d / rad) * 0.4);
                out[off + 3] = Math.round(out[off + 3] * Math.max(0, 1 - erase));
            }
        }
    }
    return out;
}

export function applyColorReplacementDab(rgba, width, height, {
    centerX,
    centerY,
    radius = 20,
    targetRgb = [224, 96, 64],
    tolerance = 65,
} = {}) {
    const out = new Uint8ClampedArray(rgba);
    const cx = Math.max(0, Math.min(width - 1, Math.round(centerX)));
    const cy = Math.max(0, Math.min(height - 1, Math.round(centerY)));
    const refOff = (cy * width + cx) * 4;
    const refR = rgba[refOff]; const refG = rgba[refOff + 1]; const refB = rgba[refOff + 2];
    const rad = Math.max(1, Number(radius) || 20);
    const tol = Math.max(5, Number(tolerance) || 65) * 1.732;

    const [tr, tg, tb] = targetRgb;
    const targetLum = Math.max(1, 0.299 * tr + 0.587 * tg + 0.114 * tb);

    const x0 = Math.max(0, Math.floor(cx - rad));
    const x1 = Math.min(width - 1, Math.ceil(cx + rad));
    const y0 = Math.max(0, Math.floor(cy - rad));
    const y1 = Math.min(height - 1, Math.ceil(cy + rad));

    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            const d = Math.hypot(x - cx, y - cy);
            if (d > rad) continue;
            const off = (y * width + x) * 4;
            const colorDist = Math.hypot(out[off] - refR, out[off + 1] - refG, out[off + 2] - refB);
            if (colorDist <= tol) {
                const origLum = 0.299 * out[off] + 0.587 * out[off + 1] + 0.114 * out[off + 2];
                const scale = origLum / targetLum;
                const nr = Math.min(255, tr * scale);
                const ng = Math.min(255, tg * scale);
                const nb = Math.min(255, tb * scale);
                const w = 1 - Math.pow(d / rad, 2);
                out[off] = Math.round(out[off] * (1 - w) + nr * w);
                out[off + 1] = Math.round(out[off + 1] * (1 - w) + ng * w);
                out[off + 2] = Math.round(out[off + 2] * (1 - w) + nb * w);
            }
        }
    }
    return out;
}

export function applyPatternStampDab(rgba, width, height, {
    centerX,
    centerY,
    radius = 20,
    patternRgba,
    patternWidth = 8,
    patternHeight = 8,
    opacity = 1,
} = {}) {
    const out = new Uint8ClampedArray(rgba);
    if (!patternRgba || patternWidth <= 0 || patternHeight <= 0) return out;
    const rad = Math.max(1, Number(radius) || 20);
    const x0 = Math.max(0, Math.floor(centerX - rad));
    const x1 = Math.min(width - 1, Math.ceil(centerX + rad));
    const y0 = Math.max(0, Math.floor(centerY - rad));
    const y1 = Math.min(height - 1, Math.ceil(centerY + rad));

    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            const d = Math.hypot(x - centerX, y - centerY);
            if (d > rad) continue;
            const px = ((x % patternWidth) + patternWidth) % patternWidth;
            const py = ((y % patternHeight) + patternHeight) % patternHeight;
            const pOff = (py * patternWidth + px) * 4;
            const dOff = (y * width + x) * 4;
            const w = opacity * (1 - Math.pow(d / rad, 2)) * ((patternRgba[pOff + 3] ?? 255) / 255);
            out[dOff] = Math.round(out[dOff] * (1 - w) + patternRgba[pOff] * w);
            out[dOff + 1] = Math.round(out[dOff + 1] * (1 - w) + patternRgba[pOff + 1] * w);
            out[dOff + 2] = Math.round(out[dOff + 2] * (1 - w) + patternRgba[pOff + 2] * w);
        }
    }
    return out;
}

/**
 * Stabilisateur de pinceau à corde tendue (« Pulled-String Stabilizer »).
 */
export function stepPulledStringStabilizer(state, targetX, targetY, stringLengthPx = 18) {
    const len = Math.max(0, Number(stringLengthPx) || 0);
    if (!state || len <= 0.5) {
        return { brushX: targetX, brushY: targetY, moved: true };
    }
    const dx = targetX - state.brushX;
    const dy = targetY - state.brushY;
    const dist = Math.hypot(dx, dy);
    if (dist <= len) {
        return { brushX: state.brushX, brushY: state.brushY, moved: false };
    }
    const pull = dist - len;
    const ux = dx / dist;
    const uy = dy / dist;
    return {
        brushX: Number((state.brushX + ux * pull).toFixed(3)),
        brushY: Number((state.brushY + uy * pull).toFixed(3)),
        moved: true,
    };
}

export function applyDualBrushMask(primaryMask, width, height, { scale = 6, contrast = 0.5 } = {}) {
    const out = new Uint8Array(primaryMask.length);
    const sc = Math.max(1, Number(scale) || 6);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = y * width + x;
            // Texture procédurale crayeuse secondaire multipliée à l'empreinte primaire
            const hash = Math.sin((x / sc) * 12.9898 + (y / sc) * 78.233) * 43758.5453;
            const n = hash - Math.floor(hash);
            const tex = Math.max(0, Math.min(1, 0.5 + (n - 0.5) * (1 + contrast * 2)));
            out[idx] = Math.round(primaryMask[idx] * tex);
        }
    }
    return out;
}

/**
 * Mise en page de texte le long d'une courbe de Bézier cubique libre P0..P3 (paramétrisation par abscisse curviligne).
 */
export function layoutTextAlongBezierPath(text = '', bezier = {}, { fontSize = 24, tracking = 0 } = {}) {
    const p0 = bezier.p0 || { x: 0, y: 100 };
    const p1 = bezier.p1 || { x: 100, y: 20 };
    const p2 = bezier.p2 || { x: 200, y: 20 };
    const p3 = bezier.p3 || { x: 300, y: 100 };

    const evalPt = (t) => {
        const u = 1 - t;
        return {
            x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
            y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
        };
    };
    const evalTan = (t) => {
        const u = 1 - t;
        return {
            dx: 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
            dy: 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
        };
    };

    const samples = 200;
    const arc = new Float64Array(samples + 1);
    let prev = evalPt(0);
    for (let i = 1; i <= samples; i++) {
        const cur = evalPt(i / samples);
        arc[i] = arc[i - 1] + Math.hypot(cur.x - prev.x, cur.y - prev.y);
        prev = cur;
    }
    const totalLen = Math.max(1e-3, arc[samples]);

    const chars = Array.from(String(text || ''));
    const advance = Math.max(4, fontSize * 0.58 + tracking);
    const glyphs = [];
    let dist = 0;

    for (const ch of chars) {
        if (dist > totalLen) break;
        // Recherche binaire dans la table d'abscisse curviligne
        let lo = 0;
        let hi = samples;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (arc[mid] < dist) lo = mid + 1;
            else hi = mid;
        }
        const t = lo / samples;
        const pt = evalPt(t);
        const tan = evalTan(t);
        glyphs.push({
            char: ch,
            x: Number(pt.x.toFixed(2)),
            y: Number(pt.y.toFixed(2)),
            angleRad: Number(Math.atan2(tan.dy, tan.dx).toFixed(4)),
        });
        dist += advance;
    }
    return { totalLengthPx: Number(totalLen.toFixed(2)), glyphs };
}

export function measureCanvasRulerAngle(x1, y1, x2, y2, dpi = 300) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const distancePx = Math.hypot(dx, dy);
    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    // Angle de redressement d'horizon minimal vers l'horizontale ou la verticale
    let straightenDeg = -angleDeg;
    if (straightenDeg > 90) straightenDeg -= 180;
    if (straightenDeg < -90) straightenDeg += 180;
    return {
        distancePx: Number(distancePx.toFixed(2)),
        distanceMm: Number(((distancePx / Math.max(1, dpi)) * 25.4).toFixed(2)),
        angleDeg: Number(angleDeg.toFixed(2)),
        straightenDeg: Number(straightenDeg.toFixed(2)),
    };
}

export function createPlaceholderFrameMask(width, height, {
    shape = 'rect', // 'rect' | 'ellipse'
    x = 0,
    y = 0,
    frameW = 200,
    frameH = 200,
} = {}) {
    const mask = new Uint8Array(width * height);
    const cx = x + frameW * 0.5;
    const cy = y + frameH * 0.5;
    const rx = Math.max(1, frameW * 0.5);
    const ry = Math.max(1, frameH * 0.5);

    const x0 = Math.max(0, Math.floor(x));
    const x1 = Math.min(width - 1, Math.ceil(x + frameW));
    const y0 = Math.max(0, Math.floor(y));
    const y1 = Math.min(height - 1, Math.ceil(y + frameH));

    for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
            if (shape === 'ellipse') {
                const v = ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2;
                if (v <= 1) mask[py * width + px] = 255;
            } else if (px >= x && px < x + frameW && py >= y && py < y + frameH) {
                mask[py * width + px] = 255;
            }
        }
    }
    return mask;
}

// ============================================================================
// 5. Grille de Tuiles Éparses 256×256 Copy-on-Write (SparseTileGrid256)
// ============================================================================

export class SparseTileGrid256 {
    static TILE_SIZE = 256;

    constructor(width, height, sharedTiles = null) {
        this.width = Math.max(1, width | 0);
        this.height = Math.max(1, height | 0);
        this.tilesX = Math.ceil(this.width / 256);
        this.tilesY = Math.ceil(this.height / 256);
        // Map<number, { data: Uint8ClampedArray, refCount: { count: number } }>
        this.tiles = new Map();
        this.dirtyTiles = new Set();

        if (sharedTiles instanceof Map) {
            for (const [k, entry] of sharedTiles.entries()) {
                entry.refCount.count++;
                this.tiles.set(k, entry);
            }
        }
    }

    get allocatedTileCount() {
        return this.tiles.size;
    }

    get dirtyTileCount() {
        return this.dirtyTiles.size;
    }

    clearDirtyFlags() {
        this.dirtyTiles.clear();
    }

    cloneCow() {
        return new SparseTileGrid256(this.width, this.height, this.tiles);
    }

    _ensureWritableTile(tx, ty) {
        const key = ty * this.tilesX + tx;
        const existing = this.tiles.get(key);
        if (!existing) {
            const fresh = { data: new Uint8ClampedArray(256 * 256 * 4), refCount: { count: 1 } };
            this.tiles.set(key, fresh);
            this.dirtyTiles.add(key);
            return fresh.data;
        }
        if (existing.refCount.count > 1) {
            existing.refCount.count--;
            const copied = { data: new Uint8ClampedArray(existing.data), refCount: { count: 1 } };
            this.tiles.set(key, copied);
            this.dirtyTiles.add(key);
            return copied.data;
        }
        this.dirtyTiles.add(key);
        return existing.data;
    }

    writeRegion(rx, ry, rw, rh, patchRgba) {
        const x0 = Math.max(0, rx | 0);
        const y0 = Math.max(0, ry | 0);
        const x1 = Math.min(this.width, (rx + rw) | 0);
        const y1 = Math.min(this.height, (ry + rh) | 0);
        if (x1 <= x0 || y1 <= y0) return;

        const tx0 = x0 >>> 8;
        const ty0 = y0 >>> 8;
        const tx1 = (x1 - 1) >>> 8;
        const ty1 = (y1 - 1) >>> 8;

        for (let ty = ty0; ty <= ty1; ty++) {
            for (let tx = tx0; tx <= tx1; tx++) {
                const ix0 = Math.max(x0, tx * 256);
                const iy0 = Math.max(y0, ty * 256);
                const ix1 = Math.min(x1, (tx + 1) * 256);
                const iy1 = Math.min(y1, (ty + 1) * 256);

                // Vérifier si le patch dans cette tuile contient des pixels non vides avant d'allouer une tuile vierge
                const key = ty * this.tilesX + tx;
                if (!this.tiles.has(key)) {
                    let hasNonZero = false;
                    outer: for (let py = iy0; py < iy1; py++) {
                        for (let px = ix0; px < ix1; px++) {
                            const sOff = ((py - ry) * rw + (px - rx)) * 4;
                            if (patchRgba[sOff + 3] !== 0 || patchRgba[sOff] !== 0 || patchRgba[sOff + 1] !== 0 || patchRgba[sOff + 2] !== 0) {
                                hasNonZero = true;
                                break outer;
                            }
                        }
                    }
                    if (!hasNonZero) continue;
                }

                const tileData = this._ensureWritableTile(tx, ty);
                for (let py = iy0; py < iy1; py++) {
                    const localY = py & 255;
                    const srcRow = (py - ry) * rw + (ix0 - rx);
                    const dstRow = localY * 256 + (ix0 & 255);
                    const span = (ix1 - ix0) * 4;
                    tileData.set(patchRgba.subarray(srcRow * 4, srcRow * 4 + span), dstRow * 4);
                }
            }
        }
    }

    readRegion(rx, ry, rw, rh) {
        const out = new Uint8ClampedArray(rw * rh * 4);
        const x0 = Math.max(0, rx | 0);
        const y0 = Math.max(0, ry | 0);
        const x1 = Math.min(this.width, (rx + rw) | 0);
        const y1 = Math.min(this.height, (ry + rh) | 0);
        if (x1 <= x0 || y1 <= y0) return out;

        const tx0 = x0 >>> 8;
        const ty0 = y0 >>> 8;
        const tx1 = (x1 - 1) >>> 8;
        const ty1 = (y1 - 1) >>> 8;

        for (let ty = ty0; ty <= ty1; ty++) {
            for (let tx = tx0; tx <= tx1; tx++) {
                const entry = this.tiles.get(ty * this.tilesX + tx);
                if (!entry) continue;
                const ix0 = Math.max(x0, tx * 256);
                const iy0 = Math.max(y0, ty * 256);
                const ix1 = Math.min(x1, (tx + 1) * 256);
                const iy1 = Math.min(y1, (ty + 1) * 256);
                for (let py = iy0; py < iy1; py++) {
                    const srcRow = (py & 255) * 256 + (ix0 & 255);
                    const dstRow = (py - ry) * rw + (ix0 - rx);
                    const span = (ix1 - ix0) * 4;
                    out.set(entry.data.subarray(srcRow * 4, srcRow * 4 + span), dstRow * 4);
                }
            }
        }
        return out;
    }

    static fromFullRgba(rgba, width, height) {
        const grid = new SparseTileGrid256(width, height);
        grid.writeRegion(0, 0, width, height, rgba);
        grid.clearDirtyFlags();
        return grid;
    }

    toFullRgba() {
        return this.readRegion(0, 0, this.width, this.height);
    }
}

// ============================================================================
// 6. Segmentation d'Objet Locale Zéro-Cloud (Clic Géodésique Oklab ou Prompt)
// ============================================================================

function srgbByteToOklab(r8, g8, b8) {
    const lin = (c) => {
        const v = c / 255;
        return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    const r = lin(r8); const g = lin(g8); const b = lin(b8);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
        0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    ];
}

export function segmentObjectAtPointOrPrompt(rgba, width, height, {
    clickX = null,
    clickY = null,
    prompt = '',
    tolerance = 0.18,
} = {}) {
    const pxCount = width * height;
    const mask = new Uint8Array(pxCount);
    const cleanPrompt = String(prompt || '').trim().toLowerCase();

    // Mode 1 : Sélecteur sémantique local zéro-cloud par prompt FR / EN
    if (cleanPrompt && clickX === null) {
        const isSky = /sky|ciel|nuage|cloud/.test(cleanPrompt);
        const isSkin = /person|sujet|portrait|skin|peau|visage|face/.test(cleanPrompt);
        const isFoliage = /foliage|tree|plant|grass|végét|arbre|herbe|feuill/.test(cleanPrompt);
        const isWater = /water|sea|ocean|eau|mer|lac/.test(cleanPrompt);
        const isHighlights = /highlight|lumi|bright|éclat/.test(cleanPrompt);
        const isShadows = /shadow|ombre|dark|sombre/.test(cleanPrompt);

        for (let y = 0; y < height; y++) {
            const ny = y / Math.max(1, height - 1);
            for (let x = 0; x < width; x++) {
                const i = y * width + x;
                const r = rgba[i * 4]; const g = rgba[i * 4 + 1]; const b = rgba[i * 4 + 2];
                const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
                let score = 0;

                if (isSky) {
                    const blueBias = (b - r * 0.75) / 255;
                    const posWeight = Math.max(0, 1 - ny * 1.15);
                    score = Math.max(0, Math.min(1, (blueBias * 1.8 + lum * 0.45) * (0.45 + 0.55 * posWeight)));
                    if (b > g && b > r && ny < 0.75) score = Math.max(score, 0.82);
                } else if (isSkin) {
                    const cb = 128 - 0.1687 * r - 0.3313 * g + 0.5 * b;
                    const cr = 128 + 0.5 * r - 0.4187 * g - 0.0813 * b;
                    if (lum > 0.16 && cb >= 75 && cb <= 130 && cr >= 131 && cr <= 178) score = 0.92;
                } else if (isFoliage) {
                    if (g > r * 1.08 && g > b * 1.12 && g > 30) {
                        score = Math.min(1, ((g - Math.max(r, b)) / 90) + 0.45);
                    }
                } else if (isWater) {
                    if (b >= g * 0.9 && b > r * 1.15 && ny > 0.25) score = 0.85;
                } else if (isHighlights) {
                    score = Math.max(0, Math.min(1, (lum - 0.62) / 0.32));
                } else if (isShadows) {
                    score = Math.max(0, Math.min(1, (0.38 - lum) / 0.32));
                } else {
                    // Saillance centrale / contraste chromatique avec les 4 coins du cadre
                    const cOff = [0, (width - 1) * 4, (height - 1) * width * 4, (pxCount - 1) * 4];
                    let bgR = 0; let bgG = 0; let bgB = 0;
                    for (const co of cOff) { bgR += rgba[co]; bgG += rgba[co + 1]; bgB += rgba[co + 2]; }
                    bgR /= 4; bgG /= 4; bgB /= 4;
                    const distBg = Math.hypot(r - bgR, g - bgG, b - bgB) / 255;
                    score = distBg > 0.22 ? Math.min(1, distBg * 1.6) : 0;
                }
                mask[i] = Math.round(score * 255);
            }
        }
        return mask;
    }

    // Mode 2 : Segmentation interactive 1-clic par croissance de région géodésique en espace Oklab + barrière de contour
    const sx = Math.max(0, Math.min(width - 1, Math.round(clickX ?? width * 0.5)));
    const sy = Math.max(0, Math.min(height - 1, Math.round(clickY ?? height * 0.5)));
    const seedOff = (sy * width + sx) * 4;
    const [seedL, seedA, seedB] = srgbByteToOklab(rgba[seedOff], rgba[seedOff + 1], rgba[seedOff + 2]);
    const tol = Math.max(0.03, Number(tolerance) || 0.18);

    const visited = new Uint8Array(pxCount);
    const queue = new Int32Array(pxCount);
    let head = 0;
    let tail = 0;
    const seedIdx = sy * width + sx;
    visited[seedIdx] = 1;
    queue[tail++] = seedIdx;

    while (head < tail) {
        const cur = queue[head++];
        const curOff = cur * 4;
        const [cl, ca, cb] = srgbByteToOklab(rgba[curOff], rgba[curOff + 1], rgba[curOff + 2]);
        const dSeed = Math.hypot((cl - seedL) * 0.85, (ca - seedA) * 1.35, (cb - seedB) * 1.35);
        if (dSeed > tol) continue;

        const softness = 1 - Math.max(0, (dSeed - tol * 0.65) / (tol * 0.35));
        mask[cur] = Math.round(Math.max(0.25, Math.min(1, softness)) * 255);

        const cx = cur % width;
        const cy = (cur / width) | 0;
        const neighbors = [
            cx > 0 ? cur - 1 : -1,
            cx < width - 1 ? cur + 1 : -1,
            cy > 0 ? cur - width : -1,
            cy < height - 1 ? cur + width : -1,
        ];
        for (const nIdx of neighbors) {
            if (nIdx < 0 || visited[nIdx]) continue;
            const nOff = nIdx * 4;
            const edgeStep = Math.hypot(
                rgba[nOff] - rgba[curOff],
                rgba[nOff + 1] - rgba[curOff + 1],
                rgba[nOff + 2] - rgba[curOff + 2],
            ) / 441.67;
            if (edgeStep <= tol * 1.15) {
                visited[nIdx] = 1;
                queue[tail++] = nIdx;
            }
        }
    }
    return mask;
}

// ============================================================================
// 7. Pont 1-Clic : Calques .PSD -> Bundle Timeline Kaona Create
// ============================================================================

export function buildKaonaCreateBundlePayload({
    projectName = 'Composition Kaona Frame',
    width = 1920,
    height = 1080,
    fps = 60,
    durationSec = 10,
    layers = [],
} = {}) {
    const exportedFiles = [];
    const tracks = [];

    layers.forEach((layer, idx) => {
        if (!layer || layer.visible === false && layer.exportHidden !== true) return;
        const lw = layer.width || width;
        const lh = layer.height || height;
        const rgba = layer.rgba instanceof Uint8ClampedArray || layer.rgba instanceof Uint8Array
            ? layer.rgba
            : new Uint8ClampedArray(lw * lh * 4);
        const safeSlug = String(layer.name || `layer-${idx + 1}`)
            .toLowerCase()
            .replace(/[^a-z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '') || `layer-${idx + 1}`;
        const fileName = `${String(idx + 1).padStart(3, '0')}-${safeSlug}.png`;
        const pngBytes = encodeRgbaToPngBytes(rgba, lw, lh);

        exportedFiles.push({ fileName, pngBytes });
        tracks.push({
            trackIndex: tracks.length,
            layerId: layer.id || `layer-${idx + 1}`,
            name: layer.name || `Calque ${idx + 1}`,
            assetPath: `layers/${fileName}`,
            x: layer.x || 0,
            y: layer.y || 0,
            width: lw,
            height: lh,
            opacity: Number((layer.opacity ?? 1).toFixed(4)),
            fillOpacity: Number((layer.fillOpacity ?? 1).toFixed(4)),
            blendMode: layer.blendMode || 'normal',
            clippingMask: Boolean(layer.clippingMask),
            isSmartObject: Boolean(layer.smartObject),
            inPointSec: 0,
            outPointSec: durationSec,
            keyframes: [],
        });
    });

    const manifest = {
        schema: 'kaona.create.layer-bundle.v1',
        sourceApp: 'Kaona Frame',
        sourceVersion: '1.6.0',
        exportedAt: new Date().toISOString(),
        projectName,
        canvas: { width, height, fps, durationSec },
        trackCount: tracks.length,
        tracks,
    };

    return {
        projectName,
        manifest,
        manifestJson: JSON.stringify(manifest, null, 2),
        layers: exportedFiles,
    };
}
