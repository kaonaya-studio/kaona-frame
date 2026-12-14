// Moteur Color Science Cinéma, Saturation Soustractive CMJ (ColorSlice + Helmholtz-Kohlrausch),
// Rendu Tonal AgX / Filmic + False Color IRE, Look Sampler Oklab (Image & Vidéo -> LUT .cube Kaona Create),
// Épreuvage ICC Papier & Encre (Soft Proofing) et Ultra HDR / XDR Gain Map (ISO 21496-1).

import { CubeLUT } from '../render/cube-lut.js';

function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
}

function srgbToLinear(c) {
    const v = Math.max(0, c);
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c) {
    const v = Math.max(0, c);
    return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

// ---------------------------------------------------------------------------
// Espace perceptuel Björn Ottosson Oklab (sRGB linéaire <-> Oklab)
// ---------------------------------------------------------------------------
export function linearSrgbToOklab(r, g, b) {
    const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
    const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
    const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

    const l_ = Math.cbrt(Math.max(0, l));
    const m_ = Math.cbrt(Math.max(0, m));
    const s_ = Math.cbrt(Math.max(0, s));

    return [
        0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
        1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
        0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
    ];
}

export function oklabToLinearSrgb(L, a, b) {
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    return [
        +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
    ];
}

// ===========================================================================
// D9 · Rendu Tonal Cinéma « AgX / Filmic Sigmoid » & Scopes False Color IRE
// ===========================================================================

export const CINEMA_TONE_MODES = [
    { id: 'standard', label: 'Standard (sRGB Direct)' },
    { id: 'agx', label: 'Cinéma AgX (Anti-Écrêtage LED & Néons)' },
    { id: 'filmic', label: 'Filmic Sigmoid (Épaule Argentique Douce)' },
];

function agxDefaultContrastApprox(x) {
    const x2 = x * x;
    const x4 = x2 * x2;
    return +15.5 * x4 * x2
        - 40.14 * x4 * x
        + 31.96 * x4
        - 6.868 * x2 * x
        + 0.4298 * x2
        + 0.1191 * x
        - 0.00232;
}

/**
 * Applique un Display Rendering Transform (DRT) cinéma AgX ou Filmic Sigmoid
 * sur un triplet sRGB encodé gamma (0..1+) en préservant la désaturation
 * naturelle des hautes lumières saturées (concert LED, néons).
 */
export function applyCinemaToneMapRgb(rSrgb, gSrgb, bSrgb, {
    mode = 'standard',
    punch = 0,          // -50 .. +100
    highlightRoll = 50, // 0 .. 100
} = {}) {
    if (!mode || mode === 'standard') {
        return [clamp01(rSrgb), clamp01(gSrgb), clamp01(bSrgb)];
    }

    let r = srgbToLinear(rSrgb);
    let g = srgbToLinear(gSrgb);
    let b = srgbToLinear(bSrgb);

    if (mode === 'agx' || String(mode).startsWith('agx')) {
        // Matrice d'atténuation spectrale AgX (Inset crosstalk : évite la postérisation fluo des LEDs)
        const inset = clamp(0.10 + (highlightRoll / 100) * 0.12, 0.04, 0.26);
        const ir = (1 - inset) * r + (inset * 0.62) * g + (inset * 0.38) * b;
        const ig = (inset * 0.32) * r + (1 - inset * 0.82) * g + (inset * 0.50) * b;
        const ib = (inset * 0.30) * r + (inset * 0.45) * g + (1 - inset * 0.75) * b;

        const minEv = -10.0;
        const maxEv = 4.5 - (highlightRoll / 100) * 1.4;
        const mapLog = (v) => {
            const safe = Math.max(1e-6, v);
            const ev = clamp((Math.log2(safe) - minEv) / (maxEv - minEv), 0, 1);
            return clamp01(agxDefaultContrastApprox(ev));
        };

        let ar = mapLog(ir);
        let ag = mapLog(ig);
        let ab = mapLog(ib);

        // Punch / Look AgX optionnel (contraste sigmoïde + restauration partielle de pureté dans les tons moyens)
        const p = 1 + clamp(punch, -50, 100) / 160;
        const lum = 0.2126 * ar + 0.7152 * ag + 0.0722 * ab;
        const satRestore = 1.08 + clamp(punch, -50, 100) * 0.0022 * (1 - lum * 0.65);
        ar = clamp01(Math.pow(clamp01(lum + (ar - lum) * satRestore), p));
        ag = clamp01(Math.pow(clamp01(lum + (ag - lum) * satRestore), p));
        ab = clamp01(Math.pow(clamp01(lum + (ab - lum) * satRestore), p));

        return [ar, ag, ab];
    }

    // Filmic Sigmoid (pied + épaule analytique de Reinhard-Hable préservant la teinte Oklab)
    const shoulder = 0.85 + (1 - clamp01(highlightRoll / 100)) * 1.4;
    const contrastSlope = 1.0 + clamp(punch, -50, 100) / 180;
    const filmicCurve = (v) => {
        const x = Math.max(0, v) * 1.18;
        const mapped = (x * (1 + x / (shoulder * shoulder))) / (1 + x);
        return clamp01(Math.pow(clamp01(mapped), contrastSlope));
    };

    const [L, oa, ob] = linearSrgbToOklab(r, g, b);
    const linLum = Math.max(1e-5, 0.2126 * r + 0.7152 * g + 0.0722 * b);
    const mappedLum = filmicCurve(linLum);
    const mappedL = Math.cbrt(mappedLum);
    // Désaturation douce de l'épaule au-dessus de 75 % de luminance
    const hiDesat = 1 - smoothstep(0.72, 0.995, mappedLum) * 0.55;
    const [nr, ng, nb] = oklabToLinearSrgb(
        L > 1e-4 ? clamp(mappedL, 0, 1) : 0,
        oa * hiDesat,
        ob * hiDesat,
    );
    return [
        clamp01(linearToSrgb(nr)),
        clamp01(linearToSrgb(ng)),
        clamp01(linearToSrgb(nb)),
    ];
}

function smoothstep(e0, e1, x) {
    const t = clamp01((x - e0) / Math.max(1e-6, e1 - e0));
    return t * t * (3 - 2 * t);
}

/**
 * Superposition False Color IRE (échelle des moniteurs de cinéma) :
 * - < 4 IRE   : Violet profond (Noirs bouchés)
 * - 4..15 IRE : Bleu (Ombres profondes)
 * - 38..46 IRE: Vert émeraude (Gris neutre 18 %)
 * - 50..58 IRE: Rose saumon (Exposition optimale des tons chair)
 * - 82..94 IRE: Jaune ambré (Hautes lumières chaudes)
 * - > 95 IRE  : Rouge vif (Écrêtage spéculaire)
 */
export function mapLumaToFalseColorRgb(luma01) {
    const ire = clamp(luma01 * 100, 0, 100);
    if (ire < 4) return [108, 32, 185];      // Violet écrêtage noir
    if (ire < 16) return [38, 102, 235];     // Bleu ombre
    if (ire < 28) return [52, 178, 214];     // Cyan ombre ouverte
    if (ire >= 38 && ire <= 46) return [34, 197, 94];  // Vert 18 % gris moyen
    if (ire >= 50 && ire <= 58) return [244, 128, 152]; // Rose exposition peau idéale
    if (ire >= 95) return [239, 35, 44];     // Rouge écrêtage blanc
    if (ire >= 84) return [245, 198, 42];    // Jaune hautes lumières
    // Zone neutre affichée en monochrome atténué pour garder la lisibilité du cadrage
    const g = Math.round(clamp(luma01 * 215 + 18, 0, 235));
    return [g, g, g];
}

export function computeFalseColorIreOverlay(rgba, width, height) {
    const out = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
        const idx = i * 4;
        const r = rgba[idx] / 255;
        const g = rgba[idx + 1] / 255;
        const b = rgba[idx + 2] / 255;
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const [fr, fg, fb] = mapLumaToFalseColorRgb(luma);
        out[idx] = fr;
        out[idx + 1] = fg;
        out[idx + 2] = fb;
        out[idx + 3] = rgba[idx + 3];
    }
    return out;
}

// ===========================================================================
// D2 · Saturation Soustractive CMJ (ColorSlice) & Effet Helmholtz-Kohlrausch
// ===========================================================================

/**
 * Facteur psychophysique de Helmholtz-Kohlrausch selon l'angle de teinte Oklab :
 * Les rouges, bleus profonds et magentas paraissent subjectivement beaucoup plus
 * lumineux à saturation égale que les jaunes.
 */
function helmholtzKohlrauschWeight(hueRad) {
    // Pics autour du rouge (~0.5 rad), du bleu (~-1.8 rad) et du magenta (~-0.5 rad)
    const wRedMag = Math.max(0, Math.cos(hueRad - 0.15));
    const wBlue = Math.max(0, Math.cos(hueRad + 1.75));
    const wYellowSuppress = Math.max(0, Math.cos(hueRad - 1.75));
    return clamp(0.42 + 0.48 * wRedMag + 0.45 * wBlue - 0.26 * wYellowSuppress, 0.14, 1.0);
}

/**
 * Applique une saturation soustractive photochimique (couches Cyan / Magenta / Jaune)
 * avec compensation de luminance Helmholtz-Kohlrausch :
 * augmenter la saturation densifie et approfondit organiquement la couleur au lieu de la rendre fluo.
 */
export function applySubtractiveColorSliceRgb(rSrgb, gSrgb, bSrgb, {
    density = 0,         // -100 .. +100 (densité globale des colorants CMJ)
    subtractiveSat = 0,  // -100 .. +100 (saturation soustractive avec H-K)
    hkCompensation = 70, // 0 .. 100 %
    skinSlice = 0,       // -100 .. +100 (richesse soustractive dédiée aux tons chair)
} = {}) {
    if (Math.abs(density) < 0.2 && Math.abs(subtractiveSat) < 0.2 && Math.abs(skinSlice) < 0.2) {
        return [rSrgb, gSrgb, bSrgb];
    }

    const r = Math.max(1e-5, srgbToLinear(rSrgb));
    const g = Math.max(1e-5, srgbToLinear(gSrgb));
    const b = Math.max(1e-5, srgbToLinear(bSrgb));

    // Densités optiques soustractives D_c, D_m, D_y = -log10(T)
    let dc = -Math.log10(clamp(r, 1e-4, 1.5));
    let dm = -Math.log10(clamp(g, 1e-4, 1.5));
    let dy = -Math.log10(clamp(b, 1e-4, 1.5));

    // Composante achromatique (gris neutre) vs composante chromatique pure des colorants
    const neutralD = (dc + dm + dy) / 3;
    let cc = dc - neutralD;
    let cm = dm - neutralD;
    let cy = dy - neutralD;

    const [L, oa, ob] = linearSrgbToOklab(r, g, b);
    const chroma = Math.hypot(oa, ob);
    const hueRad = Math.atan2(ob, oa);

    // Détection douce de la tranche Chair (hue Oklab ~ 0.55..1.15 rad)
    const skinDist = Math.abs(hueRad - 0.82);
    const skinMask = skinDist < 0.55 ? (1 - skinDist / 0.55) * clamp01(chroma * 6.5) : 0;

    const satFactor = 1 + (subtractiveSat / 100) * 0.85 + (skinSlice / 100) * 0.65 * skinMask;
    cc *= Math.max(0, satFactor);
    cm *= Math.max(0, satFactor);
    cy *= Math.max(0, satFactor);

    // Compensation Helmholtz-Kohlrausch + Densité filmique :
    // Plus le gain chromatique est fort sur une teinte vive, plus la densité neutre augmente légèrement
    const hk = helmholtzKohlrauschWeight(hueRad) * clamp01(hkCompensation / 100);
    const deltaChromaGain = Math.max(-0.35, satFactor - 1);
    const extraDensity =
        (density / 100) * 0.34 * clamp01(chroma * 4.2) +
        deltaChromaGain * chroma * hk * 0.95;

    const finalNeutralD = Math.max(0, neutralD + extraDensity);
    const outR = Math.pow(10, -(finalNeutralD + cc));
    const outG = Math.pow(10, -(finalNeutralD + cm));
    const outB = Math.pow(10, -(finalNeutralD + cy));

    return [
        clamp01(linearToSrgb(outR)),
        clamp01(linearToSrgb(outG)),
        clamp01(linearToSrgb(outB)),
    ];
}

// ===========================================================================
// D10 · Look Sampler (« Steal the Look » Image & Vidéo) & Pont .cube Kaona Create
// ===========================================================================

function mat3Mul(A, B) {
    const C = new Float64Array(9);
    for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
            C[r * 3 + c] =
                A[r * 3 + 0] * B[0 * 3 + c] +
                A[r * 3 + 1] * B[1 * 3 + c] +
                A[r * 3 + 2] * B[2 * 3 + c];
        }
    }
    return C;
}

// Décomposition de Cholesky régularisée L * L^T = Sigma (matrice 3x3 symétrique définie positive)
function cholesky3x3(S) {
    const eps = 1e-5;
    const a00 = Math.max(eps, S[0] + eps);
    const l00 = Math.sqrt(a00);
    const l10 = S[3] / l00;
    const l20 = S[6] / l00;

    const a11 = Math.max(eps, S[4] + eps - l10 * l10);
    const l11 = Math.sqrt(a11);
    const l21 = (S[7] - l20 * l10) / l11;

    const a22 = Math.max(eps, S[8] + eps - l20 * l20 - l21 * l21);
    const l22 = Math.sqrt(a22);

    return new Float64Array([
        l00, 0, 0,
        l10, l11, 0,
        l20, l21, l22,
    ]);
}

function invertLowerTriangular3x3(L) {
    const i00 = 1 / L[0];
    const i11 = 1 / L[4];
    const i22 = 1 / L[8];
    const i10 = -L[3] * i00 * i11;
    const i21 = -L[7] * i11 * i22;
    const i20 = -(L[6] * i00 + L[7] * i10) * i22;
    return new Float64Array([
        i00, 0, 0,
        i10, i11, 0,
        i20, i21, i22,
    ]);
}

/**
 * Extrait l'ADN colorimétrique 3D Oklab (moyenne, matrice de covariance 3x3,
 * courbe de quantiles 9 points et signature split-tone ombres/hautes lumières)
 * d'une image de référence ou d'un photogramme vidéo (.mp4/.mov/.webm).
 */
export function analyzeReferenceColorDna(rgba, width, height, { label = 'Look Référence' } = {}) {
    const total = Math.max(1, width * height);
    const stride = Math.max(1, Math.floor(total / 16384)); // Échantillonnage rapide max 16k pixels
    const samplesL = [];
    let sumL = 0;
    let sumA = 0;
    let sumB = 0;
    let count = 0;

    const pts = [];
    let shA = 0, shB = 0, shN = 0;
    let hiA = 0, hiB = 0, hiN = 0;

    for (let p = 0; p < total; p += stride) {
        const idx = p * 4;
        if (rgba[idx + 3] < 16) continue;
        const r = srgbToLinear(rgba[idx] / 255);
        const g = srgbToLinear(rgba[idx + 1] / 255);
        const b = srgbToLinear(rgba[idx + 2] / 255);
        const [L, a, bOk] = linearSrgbToOklab(r, g, b);
        pts.push(L, a, bOk);
        samplesL.push(L);
        sumL += L;
        sumA += a;
        sumB += bOk;
        count++;

        if (L < 0.42) {
            shA += a; shB += bOk; shN++;
        } else if (L > 0.68) {
            hiA += a; hiB += bOk; hiN++;
        }
    }

    if (count === 0) {
        return {
            label,
            mean: [0.5, 0, 0],
            cov: [0.04, 0, 0, 0, 0.004, 0, 0, 0, 0.004],
            quantilesL: [0.02, 0.14, 0.26, 0.38, 0.50, 0.62, 0.74, 0.86, 0.98],
            shadowTint: [0, 0],
            highlightTint: [0, 0],
            paletteHex: ['#22252a', '#596273', '#9aa3b2', '#dfd57c'],
        };
    }

    const mL = sumL / count;
    const mA = sumA / count;
    const mB = sumB / count;

    const cov = new Float64Array(9);
    for (let i = 0; i < count; i++) {
        const dL = pts[i * 3] - mL;
        const dA = pts[i * 3 + 1] - mA;
        const dB = pts[i * 3 + 2] - mB;
        cov[0] += dL * dL; cov[1] += dL * dA; cov[2] += dL * dB;
        cov[3] += dA * dL; cov[4] += dA * dA; cov[5] += dA * dB;
        cov[6] += dB * dL; cov[7] += dB * dA; cov[8] += dB * dB;
    }
    for (let k = 0; k < 9; k++) cov[k] /= count;

    samplesL.sort((x, y) => x - y);
    const quantilesL = [];
    for (let q = 0; q <= 8; q++) {
        const pos = Math.min(samplesL.length - 1, Math.floor((q / 8) * (samplesL.length - 1)));
        quantilesL.push(samplesL[pos]);
    }

    // 4 couleurs représentatives par quartiles de luminance
    const bucketColors = [0, 0, 0, 0].map(() => ({ r: 0, g: 0, b: 0, n: 0 }));
    for (let p = 0; p < total; p += stride * 2) {
        const idx = p * 4;
        if (rgba[idx + 3] < 16) continue;
        const lum = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
        const bi = Math.min(3, Math.floor(lum * 4));
        bucketColors[bi].r += rgba[idx];
        bucketColors[bi].g += rgba[idx + 1];
        bucketColors[bi].b += rgba[idx + 2];
        bucketColors[bi].n++;
    }
    const paletteHex = bucketColors.map((bk) => {
        if (!bk.n) return '#444444';
        const rr = Math.round(bk.r / bk.n).toString(16).padStart(2, '0');
        const gg = Math.round(bk.g / bk.n).toString(16).padStart(2, '0');
        const bb = Math.round(bk.b / bk.n).toString(16).padStart(2, '0');
        return `#${rr}${gg}${bb}`;
    });

    return {
        label,
        mean: [mL, mA, mB],
        cov: Array.from(cov),
        quantilesL,
        shadowTint: shN ? [shA / shN, shB / shN] : [0, 0],
        highlightTint: hiN ? [hiA / hiN, hiB / hiN] : [0, 0],
        paletteHex,
    };
}

/**
 * Fusionne l'ADN colorimétrique de plusieurs photogrammes d'une vidéo (.mp4/.mov)
 * pour obtenir un Look cinéma moyen stable sur toute une scène.
 */
export function mergeMultipleFramesColorDna(dnaList = [], label = 'Look Scène Vidéo') {
    if (!dnaList.length) return analyzeReferenceColorDna(new Uint8Array(4), 1, 1, { label });
    if (dnaList.length === 1) return { ...dnaList[0], label };
    const n = dnaList.length;
    const mean = [0, 0, 0];
    const cov = new Array(9).fill(0);
    const quantilesL = new Array(9).fill(0);
    for (const d of dnaList) {
        for (let i = 0; i < 3; i++) mean[i] += d.mean[i] / n;
        for (let i = 0; i < 9; i++) cov[i] += d.cov[i] / n;
        for (let i = 0; i < 9; i++) quantilesL[i] += d.quantilesL[i] / n;
    }
    return {
        label,
        mean,
        cov,
        quantilesL,
        shadowTint: dnaList[Math.floor(n / 2)].shadowTint,
        highlightTint: dnaList[Math.floor(n / 2)].highlightTint,
        paletteHex: dnaList[Math.floor(n / 2)].paletteHex,
    };
}

function buildColorTransferOperator(srcDna, refDna) {
    const Lsrc = cholesky3x3(srcDna.cov);
    const Lref = cholesky3x3(refDna.cov);
    const invLsrc = invertLowerTriangular3x3(Lsrc);
    const T = mat3Mul(Lref, invLsrc);
    return T;
}

function interpolateQuantileMatch(valL, srcQ, refQ) {
    if (valL <= srcQ[0]) return refQ[0];
    if (valL >= srcQ[8]) return refQ[8];
    for (let i = 0; i < 8; i++) {
        const s0 = srcQ[i];
        const s1 = Math.max(s0 + 1e-4, srcQ[i + 1]);
        if (valL <= s1) {
            const t = clamp01((valL - s0) / (s1 - s0));
            return refQ[i] * (1 - t) + refQ[i + 1] * t;
        }
    }
    return valL;
}

/**
 * Transfère l'étalonnage `refDna` sur un tampon RGBA (ou harmonise une série de photos)
 * avec protection optionnelle des tons chair.
 */
export function applyLookTransferToRgba(rgba, width, height, refDna, {
    strength = 80,           // 0 .. 100 %
    contrastMatch = 65,      // 0 .. 100 %
    protectSkinTones = true,
    sourceDna = null,
} = {}) {
    const amt = clamp01(strength / 100);
    if (amt <= 0.001 || !refDna) return new Uint8Array(rgba);

    const srcDna = sourceDna || analyzeReferenceColorDna(rgba, width, height);
    const T = buildColorTransferOperator(srcDna, refDna);
    const cAmt = clamp01(contrastMatch / 100) * amt;

    const out = new Uint8Array(rgba.length);
    const [smL, smA, smB] = srcDna.mean;
    const [rmL, rmA, rmB] = refDna.mean;

    for (let i = 0; i < width * height; i++) {
        const idx = i * 4;
        if (rgba[idx + 3] === 0) {
            out[idx + 3] = 0;
            continue;
        }
        const r = srgbToLinear(rgba[idx] / 255);
        const g = srgbToLinear(rgba[idx + 1] / 255);
        const b = srgbToLinear(rgba[idx + 2] / 255);
        const [L, a, bOk] = linearSrgbToOklab(r, g, b);

        const dL = L - smL;
        const dA = a - smA;
        const dB = bOk - smB;

        const tL = rmL + T[0] * dL + T[1] * dA + T[2] * dB;
        const tA = rmA + T[3] * dL + T[4] * dA + T[5] * dB;
        const tB = rmB + T[6] * dL + T[7] * dA + T[8] * dB;

        const qL = interpolateQuantileMatch(L, srcDna.quantilesL, refDna.quantilesL);
        const blendedTargetL = tL * 0.45 + qL * 0.55;

        // Protection douce des tons chair contre les dérives vertes/bleues extrêmes
        let chromaBlend = amt;
        if (protectSkinTones) {
            const hue = Math.atan2(bOk, a);
            const chr = Math.hypot(a, bOk);
            const distSkin = Math.abs(hue - 0.82);
            if (distSkin < 0.50 && chr > 0.025 && chr < 0.16) {
                const guard = (1 - distSkin / 0.50) * 0.52;
                chromaBlend = amt * (1 - guard);
            }
        }

        const finalL = clamp(L * (1 - cAmt) + blendedTargetL * cAmt, 0, 1);
        const finalA = clamp(a * (1 - chromaBlend) + tA * chromaBlend, -0.35, 0.35);
        const finalB = clamp(bOk * (1 - chromaBlend) + tB * chromaBlend, -0.35, 0.35);

        const [nr, ng, nb] = oklabToLinearSrgb(finalL, finalA, finalB);
        out[idx] = Math.round(clamp01(linearToSrgb(nr)) * 255);
        out[idx + 1] = Math.round(clamp01(linearToSrgb(ng)) * 255);
        out[idx + 2] = Math.round(clamp01(linearToSrgb(nb)) * 255);
        out[idx + 3] = rgba[idx + 3];
    }

    return out;
}

/**
 * Cuit un ADN couleur samplé (depuis une photo ou un extrait vidéo .mp4/.mov)
 * en une vraie table 3D LUT `.cube` (taille 17³ ou 33³) directement compatible
 * avec la Chambre Noire Kaona Darkroom, l'Atelier .PSD (calque `clup`) et Kaona Create !
 */
export function bakeLookTransferToCubeLut(refDna, {
    size = 33,
    strength = 85,
    contrastMatch = 65,
    protectSkinTones = true,
    title = 'Kaona_Sampled_Look',
} = {}) {
    // Grille identité neutre de référence
    const neutralDna = {
        mean: [0.58, 0.0, 0.0],
        cov: [0.062, 0, 0, 0, 0.011, 0, 0, 0, 0.011],
        quantilesL: [0.0, 0.16, 0.30, 0.43, 0.56, 0.68, 0.79, 0.90, 1.0],
    };

    const total = size * size * size;
    const identityRgba = new Uint8Array(total * 4);
    let ptr = 0;
    // Ordre standard Adobe .cube : R varie le plus vite, puis G, puis B
    for (let bi = 0; bi < size; bi++) {
        for (let gi = 0; gi < size; gi++) {
            for (let ri = 0; ri < size; ri++) {
                identityRgba[ptr] = Math.round((ri / (size - 1)) * 255);
                identityRgba[ptr + 1] = Math.round((gi / (size - 1)) * 255);
                identityRgba[ptr + 2] = Math.round((bi / (size - 1)) * 255);
                identityRgba[ptr + 3] = 255;
                ptr += 4;
            }
        }
    }

    const mapped = applyLookTransferToRgba(identityRgba, total, 1, refDna, {
        strength,
        contrastMatch,
        protectSkinTones,
        sourceDna: neutralDna,
    });

    const floatData = new Float32Array(total * 4);
    for (let i = 0; i < total; i++) {
        floatData[i * 4] = mapped[i * 4] / 255;
        floatData[i * 4 + 1] = mapped[i * 4 + 1] / 255;
        floatData[i * 4 + 2] = mapped[i * 4 + 2] / 255;
        floatData[i * 4 + 3] = 1.0;
    }

    const cleanTitle = String(title || 'Kaona_Sampled_Look').replace(/[^\w\- .]/g, '_');
    const lut = new CubeLUT(cleanTitle, size, floatData);
    return lut.toCubeText(cleanTitle);
}

// ===========================================================================
// D3 · Épreuvage Écran ICC Papier & Encre (Soft Proofing + Alerte Hors-Gamut)
// ===========================================================================

export const SOFT_PROOF_PROFILES = [
    {
        id: 'hahnemuhle_photo_rag',
        label: 'Papier coton mat 308 g (Fine-Art)',
        blackLift: [0.058, 0.056, 0.052],
        paperWhite: [0.966, 0.954, 0.928],
        maxChroma: 0.165,
        cmykClamp: false,
    },
    {
        id: 'canson_platine_baryta',
        label: 'Papier baryté satin 310 g (Fine-Art)',
        blackLift: [0.020, 0.019, 0.018],
        paperWhite: [0.986, 0.978, 0.960],
        maxChroma: 0.225,
        cmykClamp: false,
    },
    {
        id: 'ilford_gold_silk',
        label: 'Papier fibre soie, ivoire chaud (Fine-Art)',
        blackLift: [0.026, 0.024, 0.021],
        paperWhite: [0.978, 0.958, 0.922],
        maxChroma: 0.210,
        cmykClamp: false,
    },
    {
        id: 'fogra39_cmyk',
        label: 'Offset Pré-Presse CMJN (ISO Coated v2 / Fogra39)',
        blackLift: [0.045, 0.044, 0.046],
        paperWhite: [0.952, 0.956, 0.962],
        maxChroma: 0.145,
        cmykClamp: true,
    },
    {
        id: 'srgb_web',
        label: 'Écran Standard Web sRGB (IEC 61966-2-1)',
        blackLift: [0.0, 0.0, 0.0],
        paperWhite: [1.0, 1.0, 1.0],
        maxChroma: 0.28,
        cmykClamp: false,
    },
];

// Alias rétrocompatibles avec les anciens identifiants v0.7
const PROFILE_ALIASES = {
    matte_cotton: 'hahnemuhle_photo_rag',
    baryta_gloss: 'canson_platine_baryta',
};

export function getSoftProofProfileMeta(profileId) {
    const resolved = PROFILE_ALIASES[profileId] || profileId || 'hahnemuhle_photo_rag';
    return SOFT_PROOF_PROFILES.find((p) => p.id === resolved) || SOFT_PROOF_PROFILES[0];
}

/**
 * Inspecte un fichier binaire ICC (.icc / .icm) standard ISO 15076-1 (signature `acsp` à l'offset 36)
 * pour extraire son espace couleur (`RGB `, `CMYK`, `GRAY`), son PCS et sa description `desc`.
 */
export function parseIccProfileSummary(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (u8.length < 132) {
        throw new Error('Profil ICC trop court (< 132 octets)');
    }
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const sig = String.fromCharCode(u8[36], u8[37], u8[38], u8[39]);
    if (sig !== 'acsp') {
        throw new Error(`Signature ICC invalide (attendu "acsp", reçu "${sig}")`);
    }
    const colorSpace = String.fromCharCode(u8[16], u8[17], u8[18], u8[19]).trim();
    const pcs = String.fromCharCode(u8[20], u8[21], u8[22], u8[23]).trim();
    const renderingIntentCode = view.getUint32(64, false);
    const tagCount = Math.min(128, view.getUint32(128, false));

    let description = `Profil ICC (${colorSpace})`;
    for (let i = 0; i < tagCount; i++) {
        const base = 132 + i * 12;
        if (base + 12 > u8.length) break;
        const tagSig = String.fromCharCode(u8[base], u8[base + 1], u8[base + 2], u8[base + 3]);
        const offset = view.getUint32(base + 4, false);
        const size = view.getUint32(base + 8, false);
        if (tagSig === 'desc' && offset + 16 <= u8.length && size >= 16) {
            const typeSig = String.fromCharCode(u8[offset], u8[offset + 1], u8[offset + 2], u8[offset + 3]);
            if (typeSig === 'desc' && offset + 12 <= u8.length) {
                const asciiLen = Math.min(80, view.getUint32(offset + 8, false));
                let txt = '';
                for (let k = 0; k < asciiLen && offset + 12 + k < u8.length; k++) {
                    const ch = u8[offset + 12 + k];
                    if (ch === 0) break;
                    if (ch >= 32 && ch < 127) txt += String.fromCharCode(ch);
                }
                if (txt.trim()) description = txt.trim();
            }
        }
    }

    const isCmyk = colorSpace === 'CMYK';
    return {
        valid: true,
        colorSpace,
        pcs,
        description,
        renderingIntent: renderingIntentCode === 1 ? 'relative' : 'perceptual',
        inferredPresetId: isCmyk ? 'fogra39_cmyk' : 'hahnemuhle_photo_rag',
    };
}

/**
 * Simule le rendu papier/encre ICC et retourne `[r, g, b, outOfGamut01]`.
 */
export function applySoftProofSimulationRgb(rSrgb, gSrgb, bSrgb, {
    paperProfile = 'hahnemuhle_photo_rag',
    simulatePaperAndInk = true,
    renderingIntent = 'perceptual', // 'perceptual' | 'relative'
    showGamutWarning = false,
} = {}) {
    const prof = getSoftProofProfileMeta(paperProfile);
    const linR = srgbToLinear(rSrgb);
    const linG = srgbToLinear(gSrgb);
    const linB = srgbToLinear(bSrgb);
    let [L, a, bOk] = linearSrgbToOklab(linR, linG, linB);
    const chroma = Math.hypot(a, bOk);

    // Enveloppe du gamut imprimable (réduite dans les noirs profonds et hautes lumières papier)
    const tonalEnvelope = Math.sin(clamp01(L) * Math.PI) * 0.65 + 0.35;
    const gamutLimit = prof.maxChroma * tonalEnvelope;
    const excess = Math.max(0, chroma - gamutLimit);
    const outOfGamut = excess > 0.008 ? clamp01(excess / 0.06) : 0;

    if (showGamutWarning && outOfGamut > 0.15) {
        return [
            rSrgb * (1 - 0.75) + 0.96 * 0.75,
            gSrgb * (1 - 0.75) + 0.12 * 0.75,
            bSrgb * (1 - 0.75) + 0.84 * 0.75,
            outOfGamut,
        ];
    }

    // Compression du gamut selon l'intention de rendu ICC
    if (chroma > 1e-5) {
        let targetChroma = chroma;
        if (renderingIntent === 'relative') {
            targetChroma = Math.min(chroma, gamutLimit);
        } else {
            // Perceptuel : compression douce de tout le volume chromatique
            const knee = gamutLimit * 0.78;
            if (chroma > knee) {
                const over = chroma - knee;
                const span = Math.max(1e-4, gamutLimit - knee);
                targetChroma = knee + span * (1 - Math.exp(-over / span));
            }
        }
        const scale = targetChroma / chroma;
        a *= scale;
        bOk *= scale;
    }

    let [pr, pg, pb] = oklabToLinearSrgb(L, a, bOk);
    let sr = clamp01(linearToSrgb(pr));
    let sg = clamp01(linearToSrgb(pg));
    let sb = clamp01(linearToSrgb(pb));

    if (simulatePaperAndInk) {
        sr = prof.blackLift[0] + (prof.paperWhite[0] - prof.blackLift[0]) * sr;
        sg = prof.blackLift[1] + (prof.paperWhite[1] - prof.blackLift[1]) * sg;
        sb = prof.blackLift[2] + (prof.paperWhite[2] - prof.blackLift[2]) * sb;
    }

    return [clamp01(sr), clamp01(sg), clamp01(sb), outOfGamut];
}

// ===========================================================================
// D1 · Édition & Export « Ultra HDR / XDR Gain Map » (ISO 21496-1 + MPF)
// ===========================================================================

/**
 * Calcule à partir d'une image SDR RGBA et d'un réglage de réserve HDR (`headroomStops`, 1..4 IL)
 * la carte de gain logarithmique 8-bit ISO 21496-1 ainsi que les statistiques d'éclat XDR.
 */
export function computeUltraHdrGainMap(sdrRgba, width, height, {
    headroomStops = 2.2,     // +1.0 .. +4.0 EV (blanc XDR jusqu'à 16x le blanc SDR)
    highlightThreshold = 0.62,
    specularPunch = 65,      // 0 .. 100
} = {}) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const maxStops = clamp(headroomStops, 0.5, 4.0);
    const thresh = clamp(highlightThreshold, 0.25, 0.92);
    const punch = 0.6 + clamp01(specularPunch / 100) * 1.1;

    const gainMapGray = new Uint8Array(w * h);
    const gainMapRgba = new Uint8Array(w * h * 4);
    const xdrPreviewRgba = new Uint8Array(w * h * 4);

    let boostedPixels = 0;
    let peakStop = 0;

    for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        const sr = sdrRgba[idx] / 255;
        const sg = sdrRgba[idx + 1] / 255;
        const sb = sdrRgba[idx + 2] / 255;

        const lr = srgbToLinear(sr);
        const lg = srgbToLinear(sg);
        const lb = srgbToLinear(sb);
        const maxCh = Math.max(lr, lg, lb);
        const lumaSrgb = 0.2126 * sr + 0.7152 * sg + 0.0722 * sb;

        let localStops = 0;
        if (lumaSrgb > thresh || maxCh > srgbToLinear(thresh)) {
            const norm = clamp01((Math.max(lumaSrgb, sr, sg, sb) - thresh) / Math.max(0.05, 1 - thresh));
            localStops = Math.pow(norm, 1.35) * maxStops * punch;
            localStops = Math.min(maxStops, localStops);
            if (localStops > 0.08) boostedPixels++;
            if (localStops > peakStop) peakStop = localStops;
        }

        // ISO 21496-1 : log2(gain) normalisé entre [0 .. headroomStops]
        const gainByte = Math.round(clamp01(localStops / maxStops) * 255);
        gainMapGray[i] = gainByte;
        gainMapRgba[idx] = gainByte;
        gainMapRgba[idx + 1] = gainByte;
        gainMapRgba[idx + 2] = gainByte;
        gainMapRgba[idx + 3] = 255;

        // Aperçu simulé sur écran (courbe de compression douce mettant en évidence le halo XDR)
        const mult = Math.pow(2, localStops * 0.42);
        xdrPreviewRgba[idx] = Math.round(clamp01(linearToSrgb(lr * mult)) * 255);
        xdrPreviewRgba[idx + 1] = Math.round(clamp01(linearToSrgb(lg * mult)) * 255);
        xdrPreviewRgba[idx + 2] = Math.round(clamp01(linearToSrgb(lb * mult)) * 255);
        xdrPreviewRgba[idx + 3] = sdrRgba[idx + 3];
    }

    return {
        width: w,
        height: h,
        headroomStops: maxStops,
        peakStop: Number(peakStop.toFixed(2)),
        boostedRatio: Number((boostedPixels / (w * h)).toFixed(4)),
        gainMapGray,
        gainMapRgba,
        xdrPreviewRgba,
    };
}

/**
 * Génère le bloc XMP conforme Adobe Gain Map / ISO 21496-1 (`xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/"`).
 */
export function buildIso21496GainMapXmp({ headroomStops = 2.2 } = {}) {
    const cap = Number(clamp(headroomStops, 0.5, 4.0).toFixed(4));
    return [
        '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>',
        '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
        '  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
        '    <rdf:Description rdf:about=""',
        '      xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/"',
        '      xmlns:Container="http://ns.google.com/photos/1.0/container/"',
        '      xmlns:Item="http://ns.google.com/photos/1.0/container/item/"',
        '      hdrgm:Version="1.0"',
        '      hdrgm:GainMapMin="0.0000"',
        `      hdrgm:GainMapMax="${cap}"`,
        '      hdrgm:Gamma="1.0000"',
        '      hdrgm:OffsetSDR="0.015625"',
        '      hdrgm:OffsetHDR="0.015625"',
        '      hdrgm:HDRCapacityMin="0.0000"',
        `      hdrgm:HDRCapacityMax="${cap}"`,
        '      hdrgm:BaseRenditionIsHDR="False">',
        '      <Container:Directory>',
        '        <rdf:Seq>',
        '          <rdf:li rdf:parseType="Resource"><Container:Item Item:Semantic="Primary" Item:Mime="image/jpeg"/></rdf:li>',
        '          <rdf:li rdf:parseType="Resource"><Container:Item Item:Semantic="GainMap" Item:Mime="image/jpeg"/></rdf:li>',
        '        </rdf:Seq>',
        '      </Container:Directory>',
        '    </rdf:Description>',
        '  </rdf:RDF>',
        '</x:xmpmeta>',
        '<?xpacket end="w"?>',
    ].join('\n');
}

/**
 * Injecte le segment XMP `hdrgm` + un segment MPF (Multi-Picture Format `FFE2` `MPF\0`)
 * et concatène le flux secondaire Gain Map JPEG à la suite du JPEG primaire SDR,
 * produisant un vrai fichier Ultra HDR JPEG rétrocompatible ISO 21496-1 / Android / Apple XDR !
 */
export function encodeUltraHdrGainMapContainer(primaryJpegBytes, gainMapJpegBytes, { headroomStops = 2.2 } = {}) {
    const prim = primaryJpegBytes instanceof Uint8Array ? primaryJpegBytes : new Uint8Array(primaryJpegBytes);
    const gmap = gainMapJpegBytes instanceof Uint8Array ? gainMapJpegBytes : new Uint8Array(gainMapJpegBytes);

    if (prim.length < 4 || prim[0] !== 0xff || prim[1] !== 0xd8) {
        throw new Error('Flux primaire JPEG invalide (SOI FFD8 manquant)');
    }

    const enc = new TextEncoder();
    const xmpNamespace = enc.encode('http://ns.adobe.com/xap/1.0/\0');
    const xmpBody = enc.encode(buildIso21496GainMapXmp({ headroomStops }));
    const app1PayloadLen = 2 + xmpNamespace.length + xmpBody.length;
    const app1 = new Uint8Array(2 + app1PayloadLen);
    app1[0] = 0xff;
    app1[1] = 0xe1;
    app1[2] = (app1PayloadLen >> 8) & 0xff;
    app1[3] = app1PayloadLen & 0xff;
    app1.set(xmpNamespace, 4);
    app1.set(xmpBody, 4 + xmpNamespace.length);

    // Segment APP2 Multi-Picture Format (CIPA DC-007 `MPF\0` big-endian `MM\0*`)
    // Taille fixe = 2 (FF E2) + 2 (len=90) + 4 ("MPF\0") + 82 octets TIFF MPF = 92 octets
    const mpfData = new Uint8Array(82);
    const mpfView = new DataView(mpfData.buffer);
    // TIFF Header Big-Endian: 'M','M', 0x002A, offset to IFD0 = 8
    mpfData[0] = 0x4d; mpfData[1] = 0x4d;
    mpfView.setUint16(2, 0x002a, false);
    mpfView.setUint32(4, 8, false);
    // IFD0 : 3 tags (MPFVersion 0xB000, NumberOfImages 0xB001, MPEntry 0xB002)
    mpfView.setUint16(8, 3, false);
    // Tag 1: 0xB000 UNDEFINED(7) count=4 value="0100"
    mpfView.setUint16(10, 0xb000, false);
    mpfView.setUint16(12, 7, false);
    mpfView.setUint32(14, 4, false);
    mpfData.set([0x30, 0x31, 0x30, 0x30], 18);
    // Tag 2: 0xB001 LONG(4) count=1 value=2
    mpfView.setUint16(22, 0xb001, false);
    mpfView.setUint16(24, 4, false);
    mpfView.setUint32(26, 1, false);
    mpfView.setUint32(30, 2, false);
    // Tag 3: 0xB002 UNDEFINED(7) count=32 offset=50
    mpfView.setUint16(34, 0xb002, false);
    mpfView.setUint16(36, 7, false);
    mpfView.setUint32(38, 32, false);
    mpfView.setUint32(42, 50, false);
    // Next IFD offset = 0
    mpfView.setUint32(46, 0, false);

    const app2Len = 2 + 4 + mpfData.length; // 88
    const primaryTotalByteSize = prim.length + app1.length + (2 + app2Len);
    // MP Entry 0 (Primary SDR) : Attr 0x00030000, Size = primaryTotalByteSize, Offset = 0
    mpfView.setUint32(50, 0x00030000, false);
    mpfView.setUint32(54, primaryTotalByteSize, false);
    mpfView.setUint32(58, 0, false);
    // MP Entry 1 (Gain Map) : Attr 0x00000000, Size = gmap.length, Offset relative to MPF endianness header (4 + 2 + app1.length + 6)
    const mpfEndianOffsetInFile = 2 + app1.length + 8;
    const secondImageOffsetRelMpf = primaryTotalByteSize - mpfEndianOffsetInFile;
    mpfView.setUint32(66, 0x00000000, false);
    mpfView.setUint32(70, gmap.length, false);
    mpfView.setUint32(74, secondImageOffsetRelMpf, false);

    const app2 = new Uint8Array(2 + app2Len);
    app2[0] = 0xff;
    app2[1] = 0xe2;
    app2[2] = (app2Len >> 8) & 0xff;
    app2[3] = app2Len & 0xff;
    app2.set([0x4d, 0x50, 0x46, 0x00], 4); // "MPF\0"
    app2.set(mpfData, 8);

    const out = new Uint8Array(primaryTotalByteSize + gmap.length);
    let cursor = 0;
    out.set(prim.subarray(0, 2), cursor); cursor += 2; // FF D8
    out.set(app1, cursor); cursor += app1.length;
    out.set(app2, cursor); cursor += app2.length;
    out.set(prim.subarray(2), cursor); cursor += prim.length - 2;
    out.set(gmap, cursor);
    return out;
}

export function inspectUltraHdrGainMapContainer(jpegBytes) {
    const u8 = jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes || []);
    const ascii = new TextDecoder('latin1').decode(u8.subarray(0, Math.min(u8.length, 8192)));
    const hasHdrgm = ascii.includes('hdrgm:GainMapMax=');
    const hasMpf = ascii.includes('MPF\0');
    const matchMax = ascii.match(/hdrgm:GainMapMax="([0-9.]+)"/);
    return {
        isUltraHdr: hasHdrgm && hasMpf,
        hasHdrgm,
        hasMpf,
        headroomStops: matchMax ? Number(matchMax[1]) : 0,
    };
}
