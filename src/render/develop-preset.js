// Port exact du moteur de preset de l'app iOS de Kaona (ios/Kaona/Render/) et de AdaptiveBase.swift.
// Conserve les balises XMP historiques `LumiereExposure`, `LumiereCalibR/G/B`,
// `LumiereCalibExposure`, `LumiereCalibrated` ainsi que les attributs Kaona Darkroom
// (`LumiereLookID`, `LumiereLookIntensity`, `LumiereHalation`, `LumiereBlackPoint`, etc.).

import { CubeLUT, currentLookId } from './cube-lut.js';

export const CURVE_CHANNELS = ['Master', 'Red', 'Green', 'Blue'];
export const COLOUR_BANDS = ['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta'];
export const BAND_CENTRES = [
    { centre: 0, name: 'Red', label: 'Rouge', color: '#e5484d' },
    { centre: 30, name: 'Orange', label: 'Orange', color: '#f76b15' },
    { centre: 60, name: 'Yellow', label: 'Jaune', color: '#f5d90a' },
    { centre: 120, name: 'Green', label: 'Vert', color: '#46a758' },
    { centre: 180, name: 'Aqua', label: ' Bleu vert', color: '#00a2c7' },
    { centre: 240, name: 'Blue', label: 'Bleu', color: '#3e63dd' },
    { centre: 270, name: 'Purple', label: 'Pourpre', color: '#8e4ec6' },
    { centre: 300, name: 'Magenta', label: 'Magenta', color: '#d6409f' },
];

export const STRAIGHT_CURVE = [
    { x: 0, y: 0 },
    { x: 255, y: 255 },
];

export const ENGINE_VERSION = 2;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function srgbToLinear(x) {
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(x) {
    const c = Math.max(0, x);
    return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

export function lightness(r, g, b) {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function toHSL(r, g, b) {
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const l = (maxC + minC) / 2;
    const d = maxC - minC;
    if (d <= 1e-9) return [0, 0, l];
    const s = l > 0.5 ? d / (2 - maxC - minC) : d / (maxC + minC);
    let h;
    if (maxC === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (maxC === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    return [h, s, l];
}

export function fromHSL(h, s, l) {
    if (s <= 1e-9) return [l, l, l];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = (t0) => {
        let t = t0;
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 0.5) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    const hue = h / 360;
    return [channel(hue + 1 / 3), channel(hue), channel(hue - 1 / 3)];
}

/**
 * Spline cubique monotone de Fritsch-Carlson identique à DevelopPreset.evaluate(_:at:).
 * @param {Array<{x: number, y: number}>} points - points en unités 0..255
 * @param {number} value - entrée normalisée 0..1
 * @returns {number} sortie normalisée 0..1
 */
export function evaluateCurve(points, value) {
    if (!points || points.length < 2) return clamp01(value);
    const xs = points.map((p) => p.x / 255);
    const ys = points.map((p) => p.y / 255);
    const x = clamp01(value);
    if (x <= xs[0]) return clamp01(ys[0]);
    if (x >= xs[xs.length - 1]) return clamp01(ys[ys.length - 1]);

    const n = xs.length;
    const slopes = new Array(n - 1).fill(0);
    for (let i = 0; i < n - 1; i++) {
        slopes[i] = (ys[i + 1] - ys[i]) / Math.max(xs[i + 1] - xs[i], 1e-9);
    }
    const tangents = new Array(n).fill(0);
    tangents[0] = slopes[0];
    tangents[n - 1] = slopes[n - 2];
    for (let i = 1; i < n - 1; i++) {
        tangents[i] = slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2;
    }
    // Fritsch-Carlson
    for (let i = 0; i < n - 1; i++) {
        if (slopes[i] === 0) continue;
        const a = tangents[i] / slopes[i];
        const b = tangents[i + 1] / slopes[i];
        const s = a * a + b * b;
        if (s > 9) {
            const t = 3 / Math.sqrt(s);
            tangents[i] = t * a * slopes[i];
            tangents[i + 1] = t * b * slopes[i];
        }
    }

    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = Math.max(xs[i + 1] - xs[i], 1e-9);
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return clamp01(
        (2 * t3 - 3 * t2 + 1) * ys[i] +
        (t3 - 2 * t2 + t) * h * tangents[i] +
        (-2 * t3 + 3 * t2) * ys[i + 1] +
        (t3 - t2) * h * tangents[i + 1],
    );
}

/**
 * Courbe paramétrique 4 zones du moteur iOS.
 */
export function evaluateParametric(x, numbers = {}) {
    const s1 = (numbers.ParametricShadowSplit ?? 25) / 100;
    const s2 = (numbers.ParametricMidtoneSplit ?? 50) / 100;
    const s3 = (numbers.ParametricHighlightSplit ?? 75) / 100;
    const zones = [
        { centre: s1 / 2, width: s1, amount: numbers.ParametricShadows || 0 },
        { centre: (s1 + s2) / 2, width: s2 - s1, amount: numbers.ParametricDarks || 0 },
        { centre: (s2 + s3) / 2, width: s3 - s2, amount: numbers.ParametricLights || 0 },
        { centre: (s3 + 1) / 2, width: 1 - s3, amount: numbers.ParametricHighlights || 0 },
    ];
    let y = x;
    for (const zone of zones) {
        if (!zone.amount) continue;
        const reach = Math.max(zone.width, 0.1) * 1.5;
        const distance = Math.abs(x - zone.centre) / reach;
        if (distance >= 1) continue;
        const bump = 0.5 * (1 + Math.cos(Math.PI * distance));
        y += (zone.amount / 100) * 0.12 * bump * 4 * x * (1 - x);
    }
    return clamp01(y);
}

/**
 * Génère une LUT 1D de 256 entrées RGBA Float32 combinant la courbe paramétrique,
 * la courbe Master et les courbes R, G, B par canal pour le shader GPU temps réel.
 */
export function buildToneCurveTextureData(curves = {}, numbers = {}, size = 256) {
    const data = new Float32Array(size * 4);
    const masterPts = curves.Master && curves.Master.length >= 2 ? curves.Master : STRAIGHT_CURVE;
    const redPts = curves.Red && curves.Red.length >= 2 ? curves.Red : STRAIGHT_CURVE;
    const greenPts = curves.Green && curves.Green.length >= 2 ? curves.Green : STRAIGHT_CURVE;
    const bluePts = curves.Blue && curves.Blue.length >= 2 ? curves.Blue : STRAIGHT_CURVE;

    for (let i = 0; i < size; i++) {
        const x = i / (size - 1);
        const p = evaluateParametric(x, numbers);
        const m = evaluateCurve(masterPts, p);
        data[i * 4] = evaluateCurve(redPts, m);
        data[i * 4 + 1] = evaluateCurve(greenPts, m);
        data[i * 4 + 2] = evaluateCurve(bluePts, m);
        data[i * 4 + 3] = m;
    }
    return data;
}

export class DevelopPreset {
    constructor({ name = 'Neutral', numbers = {}, strings = {}, curves = {} } = {}) {
        this.name = name;
        this.numbers = { ...numbers };
        this.strings = { ...strings };
        this.curves = {};
        for (const ch of CURVE_CHANNELS) {
            if (curves[ch] && curves[ch].length >= 2) {
                this.curves[ch] = curves[ch].map((p) => ({ x: Number(p.x), y: Number(p.y) })).sort((a, b) => a.x - b.x);
            }
        }
    }

    static get identity() {
        return new DevelopPreset({ name: 'Neutral' });
    }

    static parse(xmp, fallbackName = 'Preset') {
        return DevelopPreset.fromXmp(xmp, fallbackName);
    }

    static fromXmp(xmp, fallbackName = 'Preset') {
        if (!xmp || !xmp.includes('crs:')) {
            throw new Error('Ce fichier ne contient pas de réglages de développement .xmp (espace crs:).');
        }
        const numbers = {};
        const strings = {};
        const attrRegex = /crs:([A-Za-z0-9]+)="([^"]*)"/g;
        let match;
        while ((match = attrRegex.exec(xmp)) !== null) {
            const key = match[1];
            const raw = match[2];
            if (strings[key] === undefined) strings[key] = raw;
            if (numbers[key] === undefined) {
                const cleaned = raw.replace(/^\+/, '');
                const num = Number(cleaned);
                if (cleaned !== '' && Number.isFinite(num)) {
                    numbers[key] = num;
                }
            }
        }

        let name = fallbackName;
        const nameMatch = /<crs:Name>\s*<rdf:Alt>\s*<rdf:li[^>]*>([^<]*)/i.exec(xmp);
        if (nameMatch && nameMatch[1] && nameMatch[1].trim()) {
            name = nameMatch[1].trim();
        }

        const curves = {};
        const curveElements = [
            ['Master', 'ToneCurvePV2012'],
            ['Red', 'ToneCurvePV2012Red'],
            ['Green', 'ToneCurvePV2012Green'],
            ['Blue', 'ToneCurvePV2012Blue'],
        ];
        for (const [key, element] of curveElements) {
            const seqRe = new RegExp(`<crs:${element}>\\s*<rdf:Seq>([\\s\\S]*?)</rdf:Seq>`, 'i');
            const m = seqRe.exec(xmp);
            if (!m) continue;
            const body = m[1];
            const liRe = /<rdf:li>\s*([0-9.]+)\s*,\s*([0-9.]+)\s*<\/rdf:li>/g;
            const pts = [];
            let pm;
            while ((pm = liRe.exec(body)) !== null) {
                const x = parseFloat(pm[1]);
                const y = parseFloat(pm[2]);
                if (Number.isFinite(x) && Number.isFinite(y)) {
                    pts.push({ x, y });
                }
            }
            if (pts.length >= 2) {
                curves[key] = pts.sort((a, b) => a.x - b.x);
            }
        }

        return new DevelopPreset({ name, numbers, strings, curves });
    }

    value(key) {
        return this.numbers[key] ?? 0;
    }

    get isCurrent() {
        return this.value('LumiereCalibrated') >= ENGINE_VERSION;
    }

    basicTone(l) {
        const contrast = this.value('Contrast2012') / 100;
        const highlights = this.value('Highlights2012') / 100;
        const shadows = this.value('Shadows2012') / 100;
        const whites = this.value('Whites2012') / 100;
        const blacks = this.value('Blacks2012') / 100;

        let y = l;
        y += contrast * 0.5 * (l - 0.5) * 4 * l * (1 - l);
        y += shadows * 0.25 * 4 * l * Math.pow(1 - l, 2) * 1.7;
        y += highlights * 0.25 * 4 * Math.pow(l, 2) * (1 - l) * 1.7;
        y += whites * 0.12 * Math.pow(l, 3);
        y += blacks * 0.12 * Math.pow(1 - l, 3);
        return clamp01(y);
    }

    hsl(r, g, b) {
        let [h, s, l] = toHSL(r, g, b);
        if (s <= 1e-4) return [r, g, b];

        let hueShift = 0;
        let satShift = 0;
        let lumShift = 0;

        for (let idx = 0; idx < BAND_CENTRES.length; idx++) {
            const here = BAND_CENTRES[idx].centre;
            const next = idx + 1 < BAND_CENTRES.length ? BAND_CENTRES[idx + 1].centre : 360;
            const prev = idx > 0 ? BAND_CENTRES[idx - 1].centre : BAND_CENTRES[BAND_CENTRES.length - 1].centre - 360;
            let d = h - here;
            if (d > 180) d -= 360;
            if (d < -180) d += 360;
            const span = d >= 0 ? next - here : here - prev;
            const weight = Math.max(0, 1 - Math.abs(d) / span);
            if (weight <= 0) continue;
            const name = BAND_CENTRES[idx].name;
            hueShift += weight * (this.value('HueAdjustment' + name) / 100) * 30;
            satShift += weight * (this.value('SaturationAdjustment' + name) / 100);
            lumShift += weight * (this.value('LuminanceAdjustment' + name) / 100);
        }

        h = (h + hueShift) % 360;
        if (h < 0) h += 360;
        s = clamp01(s * (1 + satShift));
        l = clamp01(l + lumShift * 0.3 * s * Math.min(l, 1 - l) * 2);
        return fromHSL(h, s, l);
    }

    saturationStage(r, g, b) {
        let [h, s, l] = toHSL(r, g, b);
        s *= 1 + this.value('Saturation') / 100;
        s *= 1 + (this.value('Vibrance') / 100) * (1 - s) * 0.8;
        return fromHSL(h, clamp01(s), l);
    }

    colourGrade(r, g, b) {
        const l = lightness(r, g, b);
        const balance = this.value('SplitToningBalance') / 100;
        const blending = (this.numbers.ColorGradeBlending ?? 50) / 100;
        const shifted = Math.pow(Math.max(0, l), Math.pow(2, balance));
        const sharpness = 1 + (1 - blending) * 3;
        const shadowMask = Math.pow(1 - shifted, sharpness);
        const highlightMask = Math.pow(shifted, sharpness);
        const midtoneMask = Math.max(0, 1 - shadowMask - highlightMask);

        const out = [r, g, b];
        const tint = (hue, amount, lift, mask) => {
            if (mask <= 0 || (amount === 0 && lift === 0)) return;
            const colour = fromHSL(hue, 1, 0.5);
            const grey = lightness(colour[0], colour[1], colour[2]);
            const strength = (amount / 100) * 0.22 * mask;
            const liftAmt = (lift / 100) * 0.15 * mask;
            out[0] += (colour[0] - grey) * strength + liftAmt;
            out[1] += (colour[1] - grey) * strength + liftAmt;
            out[2] += (colour[2] - grey) * strength + liftAmt;
        };

        tint(this.value('SplitToningShadowHue'), this.value('SplitToningShadowSaturation'), this.value('ColorGradeShadowLum'), shadowMask);
        tint(this.value('ColorGradeMidtoneHue'), this.value('ColorGradeMidtoneSat'), this.value('ColorGradeMidtoneLum'), midtoneMask);
        tint(this.value('SplitToningHighlightHue'), this.value('SplitToningHighlightSaturation'), this.value('ColorGradeHighlightLum'), highlightMask);
        tint(this.value('ColorGradeGlobalHue'), this.value('ColorGradeGlobalSat'), this.value('ColorGradeGlobalLum'), 1);
        return out;
    }

    primaryCalibration(r, g, b) {
        const rHue = this.value('RedHue') / 100;
        const rSat = this.value('RedSaturation') / 100;
        const gHue = this.value('GreenHue') / 100;
        const gSat = this.value('GreenSaturation') / 100;
        const bHue = this.value('BlueHue') / 100;
        const bSat = this.value('BlueSaturation') / 100;
        const shadowTint = this.value('ShadowTint') / 100;

        if (!rHue && !rSat && !gHue && !gSat && !bHue && !bSat && !shadowTint) {
            return [r, g, b];
        }

        // XMP (crs:) primary calibration: matrix rotation & saturation adjustment around neutral grey
        const l = lightness(r, g, b);
        let dr = r - l;
        let dg = g - l;
        let db = b - l;

        const nr = dr * (1 + rSat * 0.5) + dg * (rHue * 0.22) - db * (rHue * 0.12);
        const ng = dg * (1 + gSat * 0.5) - dr * (gHue * 0.18) + db * (gHue * 0.18);
        const nb = db * (1 + bSat * 0.5) + dr * (bHue * 0.15) - dg * (bHue * 0.22);

        const shMask = Math.pow(1 - clamp01(l), 2);
        return [
            clamp01(l + nr + shadowTint * 0.06 * shMask),
            clamp01(l + ng - shadowTint * 0.06 * shMask),
            clamp01(l + nb),
        ];
    }

    /**
     * Fonction couleur exacte de DevelopPreset.apply(_:) en sRGB encodé gamma (0..1).
     */
    apply(rIn, gIn, bIn) {
        let r = rIn;
        let g = gIn;
        let b = bIn;

        const exposure = this.value('LumiereExposure') + this.value('LumiereCalibExposure');
        if (exposure !== 0) {
            const gain = Math.pow(2, exposure);
            r = linearToSrgb(srgbToLinear(r) * gain);
            g = linearToSrgb(srgbToLinear(g) * gain);
            b = linearToSrgb(srgbToLinear(b) * gain);
        }

        const before = lightness(r, g, b);
        const after = this.basicTone(before);
        if (before > 1e-5) {
            const chroma = Math.min(after / before, 1.25);
            r = after + (r - before) * chroma;
            g = after + (g - before) * chroma;
            b = after + (b - before) * chroma;
        } else {
            r = after;
            g = after;
            b = after;
        }

        r = evaluateParametric(r, this.numbers);
        g = evaluateParametric(g, this.numbers);
        b = evaluateParametric(b, this.numbers);

        if (this.curves.Master) {
            r = evaluateCurve(this.curves.Master, r);
            g = evaluateCurve(this.curves.Master, g);
            b = evaluateCurve(this.curves.Master, b);
        }
        if (this.curves.Red) r = evaluateCurve(this.curves.Red, r);
        if (this.curves.Green) g = evaluateCurve(this.curves.Green, g);
        if (this.curves.Blue) b = evaluateCurve(this.curves.Blue, b);

        [r, g, b] = this.hsl(clamp01(r), clamp01(g), clamp01(b));
        [r, g, b] = this.saturationStage(r, g, b);
        [r, g, b] = this.colourGrade(r, g, b);
        [r, g, b] = this.primaryCalibration(r, g, b);

        if (this.numbers.LumiereCalibR !== undefined) r *= this.numbers.LumiereCalibR;
        if (this.numbers.LumiereCalibG !== undefined) g *= this.numbers.LumiereCalibG;
        if (this.numbers.LumiereCalibB !== undefined) b *= this.numbers.LumiereCalibB;

        return [clamp01(r), clamp01(g), clamp01(b)];
    }

    /**
     * Calibration de dominante sur rampe de gris [0.2..0.8] (DevelopPreset.calibration()).
     */
    calibration() {
        const bare = new DevelopPreset({
            name: this.name,
            numbers: { ...this.numbers },
            strings: { ...this.strings },
            curves: this.curves,
        });
        delete bare.numbers.LumiereCalibR;
        delete bare.numbers.LumiereCalibG;
        delete bare.numbers.LumiereCalibB;
        delete bare.numbers.LumiereCalibExposure;

        let castR = 0;
        let castG = 0;
        let castB = 0;
        let brightness = 0;
        const ramp = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8];

        for (const v of ramp) {
            const [or, og, ob] = bare.apply(v, v, v);
            const y = lightness(or, og, ob);
            castR += or - y;
            castG += og - y;
            castB += ob - y;
            brightness += y;
        }
        const n = ramp.length;
        castR /= n;
        castG /= n;
        castB /= n;
        brightness /= n;

        let gains = [1.0, 1.0, 1.0];
        const strength = Math.max(Math.abs(castR), Math.abs(castG), Math.abs(castB));
        if (strength > 0.02 && brightness > 0.05) {
            gains = [
                clamp(1 - (0.5 * castR) / brightness, 0.9, 1.1),
                clamp(1 - (0.5 * castG) / brightness, 0.9, 1.1),
                clamp(1 - (0.5 * castB) / brightness, 0.9, 1.1),
            ];
        }

        return {
            LumiereCalibR: gains[0],
            LumiereCalibG: gains[1],
            LumiereCalibB: gains[2],
            LumiereCalibExposure: 0,
            LumiereCalibrated: ENGINE_VERSION,
        };
    }

    /**
     * Échantillonne ce preset (et éventuellement une LUT de base Kaona) dans une CubeLUT 3D.
     *
     * `options.fullPipeline` (porté de Kaona Sample, facultatif) ajoute les réglages Kaona hors
     * preset XMP : balance `temperature` / `tint` (-1..+1) avant le preset, LUT de base
     * appliquée après le preset et dosée par `intensity` (0..1.5), puis `blackPoint` (-0.4..+0.4).
     * Sans `options` (ou sans `fullPipeline`), le résultat est strictement celui d'avant.
     */
    bakeCubeLut(dimension = 33, baseLut = null, options = null) {
        const n = dimension;
        const step = 1 / (n - 1);
        const data = new Float32Array(n * n * n * 4);
        const full = Boolean(options && options.fullPipeline);
        const temp = full ? (Number(options.temperature) || 0) : 0;
        const tint = full ? (Number(options.tint) || 0) : 0;
        const lookIntensity = full ? Math.max(0, Math.min(1.5, Number(options.intensity ?? 1.0))) : 1.0;
        const bpShift = full ? Math.min(0.4, Math.max(-0.4, Number(options.blackPoint) || 0)) : 0;

        const applyBp = (x) => {
            const p0 = bpShift > 0 ? bpShift : 0;
            const p1 = bpShift > 0 ? Math.min(0.25 + bpShift * 0.80, 0.95) : Math.max(0, 0.25 + bpShift * 0.85);
            const p2 = bpShift > 0 ? Math.min(0.50 + bpShift * 0.35, 0.97) : Math.max(0, 0.50 + bpShift * 0.30);
            if (x < 0.25) return p0 + (p1 - p0) * (x / 0.25);
            if (x < 0.50) return p1 + (p2 - p1) * ((x - 0.25) / 0.25);
            if (x < 0.75) return p2 + (0.75 - p2) * ((x - 0.50) / 0.25);
            return 0.75 + 0.25 * ((x - 0.75) / 0.25);
        };

        let p = 0;
        for (let bi = 0; bi < n; bi++) {
            for (let gi = 0; gi < n; gi++) {
                for (let ri = 0; ri < n; ri++) {
                    let r = ri * step;
                    let g = gi * step;
                    let b = bi * step;
                    if (!full) {
                        if (baseLut) {
                            [r, g, b] = baseLut.sample(r, g, b);
                        }
                        const [or, og, ob] = this.apply(r, g, b);
                        data[p] = or;
                        data[p + 1] = og;
                        data[p + 2] = ob;
                        data[p + 3] = 1.0;
                        p += 4;
                        continue;
                    }

                    if (Math.abs(temp) >= 0.001 || Math.abs(tint) >= 0.001) {
                        r = clamp01(r * (1 + temp * 0.18 + tint * 0.05));
                        g = clamp01(g * (1 - tint * 0.10));
                        b = clamp01(b * (1 - temp * 0.18 + tint * 0.05));
                    }
                    [r, g, b] = this.apply(r, g, b);
                    if (baseLut && lookIntensity > 0.001) {
                        const [lr, lg, lb] = baseLut.sample(r, g, b);
                        r = clamp01(r + (lr - r) * lookIntensity);
                        g = clamp01(g + (lg - g) * lookIntensity);
                        b = clamp01(b + (lb - b) * lookIntensity);
                    }
                    if (Math.abs(bpShift) >= 0.001) {
                        r = clamp01(applyBp(r));
                        g = clamp01(applyBp(g));
                        b = clamp01(applyBp(b));
                    }
                    data[p] = r;
                    data[p + 1] = g;
                    data[p + 2] = b;
                    data[p + 3] = 1.0;
                    p += 4;
                }
            }
        }
        return new CubeLUT(this.name, n, data);
    }

    toXmpString(extra = {}) {
        for (const [k, v] of Object.entries(extra)) {
            if (typeof v === 'number' && Number.isFinite(v)) {
                this.numbers[k] = v;
            } else if (typeof v === 'string' && v) {
                this.strings[k] = v;
            }
        }
        return this.toXmp({
            title: this.name,
            lookID: extra.LumiereLookID || this.strings.LumiereLookID || null,
            intensity: extra.LumiereLookIntensity ?? 1.0,
            halation: extra.LumiereHalation ?? 0,
            halationThreshold: extra.LumiereHalationThreshold ?? 0.62,
            halationRadius: extra.LumiereHalationRadius ?? 1.0,
            blackPoint: extra.LumiereBlackPoint ?? 0,
            temperature: extra.LumiereTemperature ?? 0,
            tint: extra.LumiereTint ?? 0,
            lensCharacter: extra.LumiereLensCharacter ?? 0,
        });
    }

    /**
     * Sérialise l'état complet en XMP de développement standard + Kaona Lens (`crs:*` & `crs:Lumiere*`).
     */
    toXmp({
        title = this.name,
        lookID = null,
        intensity = 1.0,
        grain = 0,
        grainSize = 25,
        grainRoughness = 50,
        halation = 0,
        halationThreshold = 0.62,
        halationRadius = 1.0,
        blackPoint = 0,
        temperature = 0,
        tint = 0,
        vignette = 0,
        lensCharacter = 0,
    } = {}) {
        const escapeXml = (s) =>
            String(s)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');

        const formatNum = (key, val) => {
            if (key.includes('Exposure') || key.includes('Calib') || key.includes('Halation') || key.includes('BlackPoint') || key.includes('Intensity')) {
                return Number(val).toFixed(3);
            }
            if (val === Math.round(val)) {
                return val === 0 ? '0' : (val > 0 ? `+${Math.round(val)}` : `${Math.round(val)}`);
            }
            return Number(val).toFixed(3);
        };

        const numbers = { ...this.numbers };
        const exposure = numbers.LumiereExposure ?? 0;
        numbers.Exposure2012 = exposure;
        numbers.GrainAmount = Math.round(grain * 100);
        numbers.GrainSize = Math.round(grainSize);
        numbers.GrainFrequency = Math.round(grainRoughness);
        numbers.PostCropVignetteAmount = Math.round(-vignette * 100);
        numbers.LumiereHalation = halation;
        numbers.LumiereHalationThreshold = halationThreshold;
        numbers.LumiereHalationRadius = halationRadius;
        numbers.LumiereBlackPoint = blackPoint;
        numbers.LumiereTemperature = temperature;
        numbers.LumiereTint = tint;
        numbers.LumiereLensCharacter = lensCharacter;
        numbers.LumiereLookIntensity = intensity;

        const strings = { ...this.strings };
        if (lookID) strings.LumiereLookID = currentLookId(lookID);

        const header = new Set([
            'Name', 'UUID', 'PresetType', 'Version', 'ProcessVersion', 'HasSettings',
            'SupportsAmount', 'SupportsColor', 'SupportsMonochrome',
            'SupportsHighDynamicRange', 'SupportsNormalDynamicRange',
            'SupportsSceneReferred', 'SupportsOutputReferred', 'ToneCurveName2012',
        ]);

        const attrs = [];
        for (const k of Object.keys(numbers).sort()) {
            if (!header.has(k) && Number.isFinite(numbers[k])) {
                attrs.push([k, formatNum(k, numbers[k])]);
            }
        }
        for (const k of Object.keys(strings).sort()) {
            if (numbers[k] === undefined && !header.has(k) && strings[k]) {
                attrs.push([k, escapeXml(strings[k])]);
            }
        }

        const uuid = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(16).slice(2)).replace(/-/g, '').toUpperCase();
        const lines = [
            '<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Kaona Frame">',
            ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
            '  <rdf:Description rdf:about=""',
            '    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"',
            '   crs:PresetType="Normal"',
            `   crs:UUID="${uuid}"`,
            '   crs:SupportsAmount="False"',
            '   crs:SupportsColor="True"',
            '   crs:SupportsMonochrome="True"',
            '   crs:SupportsHighDynamicRange="True"',
            '   crs:SupportsNormalDynamicRange="True"',
            '   crs:SupportsSceneReferred="True"',
            '   crs:SupportsOutputReferred="True"',
            '   crs:Version="15.0"',
            '   crs:ProcessVersion="11.0"',
            '   crs:HasSettings="True"',
        ];
        if (Object.keys(this.curves).length > 0) {
            lines.push('   crs:ToneCurveName2012="Custom"');
        }
        for (const [k, v] of attrs) {
            lines.push(`   crs:${k}="${v}"`);
        }
        lines[lines.length - 1] += '>';
        lines.push('   <crs:Name>');
        lines.push('    <rdf:Alt>');
        lines.push(`     <rdf:li xml:lang="x-default">${escapeXml(title)}</rdf:li>`);
        lines.push('    </rdf:Alt>');
        lines.push('   </crs:Name>');

        const curveElements = [
            ['Master', 'ToneCurvePV2012'],
            ['Red', 'ToneCurvePV2012Red'],
            ['Green', 'ToneCurvePV2012Green'],
            ['Blue', 'ToneCurvePV2012Blue'],
        ];
        for (const [channel, element] of curveElements) {
            const pts = this.curves[channel] || STRAIGHT_CURVE;
            lines.push(`   <crs:${element}>`);
            lines.push('    <rdf:Seq>');
            for (const p of pts) {
                lines.push(`     <rdf:li>${Math.round(p.x)}, ${Math.round(p.y)}</rdf:li>`);
            }
            lines.push('    </rdf:Seq>');
            lines.push(`   </crs:${element}>`);
        }

        lines.push('  </rdf:Description>');
        lines.push(' </rdf:RDF>');
        lines.push('</x:xmpmeta>');
        return lines.join('\n') + '\n';
    }
}

/**
 * Port exact de AdaptiveBase.swift : mesure p01, p50, p99 et la dominante neutre
 * sur une copie basse résolution de l'image pour normaliser le point de départ d'un preset.
 */
export const AdaptiveBase = {
    measure(rgbaBytes, width, height) {
        const lumaList = [];
        let count = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;

        for (let i = 0; i < rgbaBytes.length; i += 4) {
            const r = rgbaBytes[i] / 255;
            const g = rgbaBytes[i + 1] / 255;
            const b = rgbaBytes[i + 2] / 255;
            const l = lightness(r, g, b);
            lumaList.push(l);
            const high = Math.max(r, g, b);
            const low = Math.min(r, g, b);
            const sat = high > 1e-6 ? (high - low) / high : 0;
            if (sat < 0.15 && l > 0.2 && l < 0.92) {
                count++;
                sumR += r;
                sumG += g;
                sumB += b;
            }
        }
        if (!lumaList.length) return null;
        lumaList.sort((a, b) => a - b);
        const pct = (q) => lumaList[Math.floor(q * (lumaList.length - 1))];
        return {
            p01: pct(0.01),
            p50: pct(0.50),
            p99: pct(0.99),
            neutralShare: count / lumaList.length,
            neutral: count > 0 ? { r: sumR / count, g: sumG / count, b: sumB / count } : { r: 0.5, g: 0.5, b: 0.5 },
        };
    },

    correction(stats) {
        if (!stats) return { red: 1, green: 1, blue: 1, black: 0, white: 1 };
        let stops = 0;
        if (stats.p50 > 0.01) {
            stops = Math.log2(srgbToLinear(0.46) / Math.max(srgbToLinear(stats.p50), 1e-5));
            stops *= stats.p50 < 0.12 ? 0.4 : 0.7;
            stops = clamp(stops, -0.9, 0.9);
            if (Math.abs(stops) < 0.15) stops = 0;
        }
        const exposure = Math.pow(2, stops / 2.2);

        let gains = { r: 1, g: 1, b: 1 };
        if (stats.neutralShare > 0.06) {
            const n = stats.neutral;
            const y = lightness(n.r, n.g, n.b);
            const gain = (c) => clamp(1 + (y / Math.max(c, 0.01) - 1) * 0.6, 0.92, 1.08);
            gains = { r: gain(n.r), g: gain(n.g), b: gain(n.b) };
        }

        const black = clamp((stats.p01 * exposure - 0.015) * 0.5, 0, 0.035);
        const top = stats.p99 * exposure;
        const white = top < 0.95 ? clamp(1 - (0.95 - top) * 0.4, 0.93, 1) : 1;

        return {
            red: exposure * gains.r,
            green: exposure * gains.g,
            blue: exposure * gains.b,
            black,
            white,
        };
    },
};
