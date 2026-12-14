// Décomposition d'une LUT 3D en réglages Develop éditables (Grade · Paire et Référence).
//
// Une LUT .cube est une boîte noire : appliquée telle quelle, on ne peut plus rien doser. On la
// réexprime donc avec les outils de Develop, dans l'ordre du moteur qui cuit les looks
// (DevelopPreset.apply, même ordre que le shader de Develop) :
//   1. axe neutre (gris d'entrée → sortie) : la moyenne des trois canaux donne la réponse tonale,
//      partagée entre Exposition / Contraste / Hautes lumières / Ombres / Blancs / Noirs et la
//      courbe Master (qui corrige exactement ce que les curseurs ne savent pas faire) ; l'écart
//      de chaque canal à cette moyenne devient les courbes Rouge / Vert / Bleu (composées avec
//      Master, puisque le moteur applique Rouge(Master(x))). L'axe neutre est ainsi reproduit, aux
//      étages de couleur près (Saturation et TSL agissent aussi sur des gris teintés).
//   2. ajustement conjoint (Levenberg-Marquardt, réseau 5³ puis 9³) des 6 curseurs de tonalité
//      et de Saturation, Vibrance, TSL 8 bandes : le partage curseurs / courbe change la
//      saturation des couleurs, d'où l'ajustement commun ; un terme tire la tonalité vers les
//      curseurs. Puis courbes à points (monotones, points ajoutés un à un là où l'écart est le
//      plus grand : 8 points intérieurs au plus, 6 niveaux d'écart au moins, extrémités en
//      x = 0 et x = 255) et dernier ajustement de la couleur avec ces vraies courbes.
//   3. mesure : les réglages sont recuits (bakeGradeLut, 17³) et comparés à la LUT d'origine,
//      distance RVB euclidienne en niveaux 8 bits sur chaque nœud (moyenne, p95, max).
//   4. si p95 > RESIDUAL_P95_THRESHOLD (3 niveaux, à peine visible), on garde en plus une LUT
//      résiduelle R telle que R(réglages(x)) ≈ LUT(x) : Develop l'applique APRÈS les curseurs
//      (étage « look » du shader), donc le rendu reste fidèle et les curseurs restent actifs.
//      R est ajustée par rétroprojection (répartition trilinéaire de l'écart, 8 passes).
//   5. si p95 reste > FLAT_FALLBACK_P95 (6 niveaux) même avec R, le look est enregistré plat
//      (.cube seul, curseurs à zéro par-dessus), comme avant.
//
// Module pur (sans DOM), testé par scripts/check.mjs (suite 51).

import { CubeLUT } from '../../render/cube-lut.js';
import { DevelopPreset, evaluateCurve, COLOUR_BANDS } from '../../render/develop-preset.js';
import { defaultDevelopSettings } from '../../render/gpu-pipeline.js';
import { bakeGradeLut } from './blind-grade.js';

export const RESIDUAL_P95_THRESHOLD = 3; // niveaux 8 bits
export const RESIDUAL_LUT_SIZE = 25;
export const FLAT_FALLBACK_P95 = 6; // niveaux 8 bits : au-delà, le look reste un .cube plat
export const ERROR_LATTICE = 17;

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const clamp01 = (x) => clamp(x, 0, 1);
const round2 = (x) => Math.round(x * 100) / 100;

const NEUTRAL_SAMPLES = 33;
const MAX_INNER_POINTS = 8;
const MIN_POINT_GAP = 6;
const CURVE_TOLERANCE = 0.6 / 255;

// --- Algèbre linéaire minimale ---------------------------------------------------------------

/** Résout A x = b (A n×n symétrique définie positive) par Gauss avec pivot partiel. */
function solveLinear(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let c = 0; c < n; c++) {
        let piv = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
        if (Math.abs(M[piv][c]) < 1e-14) continue;
        [M[c], M[piv]] = [M[piv], M[c]];
        for (let r = 0; r < n; r++) {
            if (r === c) continue;
            const f = M[r][c] / M[c][c];
            if (!f) continue;
            for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
        }
    }
    return M.map((row, i) => (Math.abs(row[i]) < 1e-14 ? 0 : row[n] / row[i]));
}

/**
 * Levenberg-Marquardt à jacobienne numérique.
 * `residuals(params)` → Float64Array ; `bounds[i]` = [lo, hi] ; `ridge[i]` tire le paramètre vers 0.
 */
function levenbergMarquardt(residuals, start, { bounds, steps, ridge, iterations = 12 }) {
    let p = start.slice();
    let r = residuals(p);
    const cost = (res, params) => {
        let c = 0;
        for (let i = 0; i < res.length; i++) c += res[i] * res[i];
        for (let i = 0; i < params.length; i++) c += ridge[i] * params[i] * params[i];
        return c;
    };
    let current = cost(r, p);
    let lambda = 1e-3;
    const n = p.length;
    for (let it = 0; it < iterations; it++) {
        const J = [];
        for (let j = 0; j < n; j++) {
            const q = p.slice();
            q[j] = clamp(q[j] + steps[j], bounds[j][0], bounds[j][1]);
            let h = q[j] - p[j];
            if (Math.abs(h) < 1e-9) {
                q[j] = clamp(p[j] - steps[j], bounds[j][0], bounds[j][1]);
                h = q[j] - p[j];
            }
            const rq = residuals(q);
            const col = new Float64Array(r.length);
            if (Math.abs(h) > 1e-9) for (let i = 0; i < r.length; i++) col[i] = (rq[i] - r[i]) / h;
            J.push(col);
        }
        const JtJ = Array.from({ length: n }, () => new Array(n).fill(0));
        const Jtr = new Array(n).fill(0);
        for (let a = 0; a < n; a++) {
            const ca = J[a];
            let s = 0;
            for (let i = 0; i < r.length; i++) s += ca[i] * r[i];
            Jtr[a] = s + ridge[a] * p[a];
            for (let bIdx = a; bIdx < n; bIdx++) {
                const cb = J[bIdx];
                let t = 0;
                for (let i = 0; i < r.length; i++) t += ca[i] * cb[i];
                JtJ[a][bIdx] = t;
                JtJ[bIdx][a] = t;
            }
            JtJ[a][a] += ridge[a];
        }
        let improved = false;
        for (let attempt = 0; attempt < 6; attempt++) {
            const A = JtJ.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lambda) + 1e-12 : v)));
            const delta = solveLinear(A, Jtr.map((v) => -v));
            const q = p.map((v, i) => clamp(v + delta[i], bounds[i][0], bounds[i][1]));
            const rq = residuals(q);
            const c = cost(rq, q);
            if (c < current) {
                p = q;
                r = rq;
                const gain = current - c;
                current = c;
                lambda = Math.max(1e-7, lambda / 3);
                improved = gain > current * 1e-5;
                break;
            }
            lambda *= 8;
        }
        if (!improved) break;
    }
    return p;
}

// --- Courbes ---------------------------------------------------------------------------------

/** Interpolation linéaire d'une table (xs croissants) avec prolongement à pente 1. */
function makeTableFunction(xs, ys) {
    return (x) => {
        const n = xs.length;
        if (x <= xs[0]) return ys[0] + (x - xs[0]);
        if (x >= xs[n - 1]) return ys[n - 1] + (x - xs[n - 1]);
        let lo = 0;
        let hi = n - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (xs[mid] <= x) lo = mid; else hi = mid;
        }
        const t = (x - xs[lo]) / Math.max(1e-9, xs[hi] - xs[lo]);
        return ys[lo] + (ys[hi] - ys[lo]) * t;
    };
}

/** Rend une suite croissante (moyenne glissante des violations, puis maximum cumulé). */
function monotone(values) {
    const out = values.slice();
    for (let i = 1; i < out.length; i++) if (out[i] < out[i - 1]) out[i] = out[i - 1];
    return out;
}

/** Couples (x, y) dédoublonnés et triés par x. */
function cleanPairs(xs, ys) {
    const pairs = xs.map((x, i) => [x, ys[i]]).sort((a, b) => a[0] - b[0]);
    const ox = [];
    const oy = [];
    for (const [x, y] of pairs) {
        if (ox.length && x - ox[ox.length - 1] < 1e-5) {
            oy[oy.length - 1] = (oy[oy.length - 1] + y) / 2;
            continue;
        }
        ox.push(x);
        oy.push(y);
    }
    return { xs: ox, ys: monotone(oy) };
}

/**
 * Points de courbe (0..255) approchant `target(x)` (x, y dans 0..1) : on part des deux
 * extrémités et on ajoute le point où l'écart est le plus grand, tant qu'il dépasse la tolérance.
 */
export function fitCurvePoints(target, { maxInner = MAX_INNER_POINTS, gap = MIN_POINT_GAP, tolerance = CURVE_TOLERANCE } = {}) {
    const T = new Float64Array(256);
    for (let i = 0; i < 256; i++) T[i] = clamp01(target(i / 255));
    for (let i = 1; i < 256; i++) if (T[i] < T[i - 1]) T[i] = T[i - 1];
    const pts = [{ x: 0, y: round2(T[0] * 255) }, { x: 255, y: round2(T[255] * 255) }];
    for (let k = 0; k < maxInner; k++) {
        let best = -1;
        let bestErr = tolerance;
        for (let i = 1; i < 255; i++) {
            const err = Math.abs(evaluateCurve(pts, i / 255) - T[i]);
            if (err <= bestErr) continue;
            if (pts.some((p) => Math.abs(p.x - i) < gap)) continue;
            best = i;
            bestErr = err;
        }
        if (best < 0) break;
        pts.push({ x: best, y: round2(T[best] * 255) });
        pts.sort((a, b) => a.x - b.x);
    }
    return pts;
}

// --- Réglages ↔ moteur -----------------------------------------------------------------------

const BASIC_KEYS = ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'];

function basicPreset(values) {
    return new DevelopPreset({
        numbers: {
            LumiereExposure: values[0],
            Contrast2012: values[1],
            Highlights2012: values[2],
            Shadows2012: values[3],
            Whites2012: values[4],
            Blacks2012: values[5],
        },
    });
}

function chromaPreset(values) {
    const numbers = { Saturation: values[0], Vibrance: values[1] };
    COLOUR_BANDS.forEach((band, i) => {
        numbers[`HueAdjustment${band}`] = values[2 + i * 3];
        numbers[`SaturationAdjustment${band}`] = values[3 + i * 3];
        numbers[`LuminanceAdjustment${band}`] = values[4 + i * 3];
    });
    return new DevelopPreset({ numbers });
}

function sampleLattice(lut, n) {
    const out = new Float32Array(n * n * n * 3);
    const last = n - 1;
    let p = 0;
    for (let bi = 0; bi < n; bi++) {
        for (let gi = 0; gi < n; gi++) {
            for (let ri = 0; ri < n; ri++) {
                const [r, g, b] = lut.sample(ri / last, gi / last, bi / last);
                out[p++] = r;
                out[p++] = g;
                out[p++] = b;
            }
        }
    }
    return out;
}

/**
 * LUT résiduelle R (size³) telle que R(before_i) ≈ after_i, échantillons en flottants RVB.
 * Répartition trilinéaire de l'écart puis corrections successives (rétroprojection), ce qui
 * converge vers l'interpolation exacte là où il y a des échantillons ; les nœuds jamais atteints
 * reçoivent par diffusion le décalage de leurs voisins (comme reverse-lut.js).
 */
function fitResidualLut(before, after, size, title, iterations = 8) {
    const n = size;
    const last = n - 1;
    const total = n * n * n;
    const offset = new Float64Array(total * 3);
    const acc = new Float64Array(total * 3);
    const wsum = new Float64Array(total);
    const count = before.length / 3;
    const cell = (v) => {
        const x = clamp01(v) * last;
        const i0 = Math.min(Math.floor(x), last - 1);
        return [i0, x - i0];
    };
    const corners = (i) => {
        const [r0, fr] = cell(before[i * 3]);
        const [g0, fg] = cell(before[i * 3 + 1]);
        const [b0, fb] = cell(before[i * 3 + 2]);
        const list = [];
        for (let c = 0; c < 8; c++) {
            const dr = c & 1;
            const dg = (c >> 1) & 1;
            const db = (c >> 2) & 1;
            const w = (dr ? fr : 1 - fr) * (dg ? fg : 1 - fg) * (db ? fb : 1 - fb);
            if (w > 0) list.push([((b0 + db) * n + (g0 + dg)) * n + (r0 + dr), w]);
        }
        return list;
    };
    const cached = Array.from({ length: count }, (_, i) => corners(i));
    const known = new Uint8Array(total);
    for (let it = 0; it < iterations; it++) {
        acc.fill(0);
        wsum.fill(0);
        for (let i = 0; i < count; i++) {
            const cs = cached[i];
            let o0 = 0;
            let o1 = 0;
            let o2 = 0;
            for (const [idx, w] of cs) {
                o0 += offset[idx * 3] * w;
                o1 += offset[idx * 3 + 1] * w;
                o2 += offset[idx * 3 + 2] * w;
            }
            const e0 = after[i * 3] - (before[i * 3] + o0);
            const e1 = after[i * 3 + 1] - (before[i * 3 + 1] + o1);
            const e2 = after[i * 3 + 2] - (before[i * 3 + 2] + o2);
            for (const [idx, w] of cs) {
                acc[idx * 3] += e0 * w;
                acc[idx * 3 + 1] += e1 * w;
                acc[idx * 3 + 2] += e2 * w;
                wsum[idx] += w;
            }
        }
        for (let idx = 0; idx < total; idx++) {
            if (wsum[idx] < 1e-3) continue;
            known[idx] = 1;
            offset[idx * 3] += acc[idx * 3] / wsum[idx];
            offset[idx * 3 + 1] += acc[idx * 3 + 1] / wsum[idx];
            offset[idx * 3 + 2] += acc[idx * 3 + 2] / wsum[idx];
        }
    }
    // Diffusion vers les nœuds non atteints.
    const next = new Float64Array(offset);
    for (let it = 0; it < 120; it++) {
        for (let bi = 0; bi < n; bi++) {
            for (let gi = 0; gi < n; gi++) {
                for (let ri = 0; ri < n; ri++) {
                    const idx = (bi * n + gi) * n + ri;
                    if (known[idx]) continue;
                    let cnt = 0;
                    let s0 = 0;
                    let s1 = 0;
                    let s2 = 0;
                    const visit = (j) => { s0 += offset[j * 3]; s1 += offset[j * 3 + 1]; s2 += offset[j * 3 + 2]; cnt++; };
                    if (ri > 0) visit(idx - 1);
                    if (ri < last) visit(idx + 1);
                    if (gi > 0) visit(idx - n);
                    if (gi < last) visit(idx + n);
                    if (bi > 0) visit(idx - n * n);
                    if (bi < last) visit(idx + n * n);
                    next[idx * 3] = s0 / cnt;
                    next[idx * 3 + 1] = s1 / cnt;
                    next[idx * 3 + 2] = s2 / cnt;
                }
            }
        }
        offset.set(next);
    }
    const data = new Float32Array(total * 4);
    for (let bi = 0; bi < n; bi++) {
        for (let gi = 0; gi < n; gi++) {
            for (let ri = 0; ri < n; ri++) {
                const idx = (bi * n + gi) * n + ri;
                const id = [ri / last, gi / last, bi / last];
                for (let c = 0; c < 3; c++) data[idx * 4 + c] = clamp01(id[c] + offset[idx * 3 + c]);
                data[idx * 4 + 3] = 1;
            }
        }
    }
    return new CubeLUT(title, n, data);
}

/** Erreur entre deux LUT sur un réseau n³ : distance RVB euclidienne en niveaux 8 bits. */
export function measureLutError(a, b, n = ERROR_LATTICE) {
    const A = sampleLattice(a, n);
    const B = sampleLattice(b, n);
    const d = new Float64Array(A.length / 3);
    let sum = 0;
    let max = 0;
    for (let i = 0; i < d.length; i++) {
        const dr = A[i * 3] - B[i * 3];
        const dg = A[i * 3 + 1] - B[i * 3 + 1];
        const db = A[i * 3 + 2] - B[i * 3 + 2];
        d[i] = Math.sqrt(dr * dr + dg * dg + db * db) * 255;
        sum += d[i];
        if (d[i] > max) max = d[i];
    }
    const sorted = Array.from(d).sort((x, y) => x - y);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    const r2 = (x) => Math.round(x * 100) / 100;
    return { mean: r2(sum / d.length), p95: r2(p95), max: r2(max) };
}

/** LUT cuite à partir de réglages Develop (même moteur que Deviner le grade). */
export function bakeSettingsLut(settings, size = 33, title = 'Kaona_Frame_Look') {
    return bakeGradeLut(settings, { strength: 1, size, title });
}

/** LUT combinée : réglages puis LUT résiduelle (ce que Develop rend). */
export function composeSettingsAndResidual(settings, residual, size = ERROR_LATTICE, title = 'Kaona_Frame_Look') {
    const base = bakeSettingsLut(settings, size, title);
    if (!residual) return base;
    const data = new Float32Array(base.data.length);
    for (let i = 0; i < data.length; i += 4) {
        const [r, g, b] = residual.sample(base.data[i], base.data[i + 1], base.data[i + 2]);
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 1;
    }
    return new CubeLUT(title, size, data);
}

/**
 * Décompose une LUT en réglages Develop éditables.
 * Renvoie { settings, residual: CubeLUT | null, error, residualError, threshold, editable }.
 * `editable` est faux si, même avec la résiduelle, p95 dépasse FLAT_FALLBACK_P95 (look plat).
 * `settings` est un objet Develop complet (defaultDevelopSettings + réglages trouvés).
 */
export function decomposeLutToSettings(lut, { title = lut?.title || 'Kaona_Frame_Look', threshold = RESIDUAL_P95_THRESHOLD } = {}) {
    if (!lut || typeof lut.sample !== 'function') throw new Error('LUT invalide.');

    // 1. Axe neutre : réponse moyenne (→ tonalité de base + Master) et écart par canal (→ R, V, B).
    const K = NEUTRAL_SAMPLES;
    const gIn = [];
    const out = [[], [], []];
    const mean = [];
    for (let k = 0; k < K; k++) {
        const g = k / (K - 1);
        const [r, gg, b] = lut.sample(g, g, g);
        gIn.push(g);
        out[0].push(r);
        out[1].push(gg);
        out[2].push(b);
        mean.push((r + gg + b) / 3);
    }
    const m = monotone(mean);
    // Les courbes par canal relient la sortie de Master (= réponse moyenne m) à chaque canal :
    // elles ne dépendent pas du partage entre curseurs de tonalité et courbe Master.
    const channelFns = [0, 1, 2].map((c) => {
        const table = cleanPairs(m, out[c]);
        return makeTableFunction(table.xs, table.ys);
    });

    // Réseau d'ajustement et cible.
    const N = 9;
    const grid = [];
    const tgt = [];
    for (let bi = 0; bi < N; bi++) {
        for (let gi = 0; gi < N; gi++) {
            for (let ri = 0; ri < N; ri++) {
                const r = ri / (N - 1);
                const g = gi / (N - 1);
                const b = bi / (N - 1);
                grid.push([r, g, b]);
                tgt.push(lut.sample(r, g, b));
            }
        }
    }
    const coarse = [];
    for (let i = 0; i < grid.length; i++) {
        const [r, g, b] = grid[i];
        if ([r, g, b].every((v) => Math.round(v * 8) % 2 === 0)) coarse.push(i); // réseau 5³
    }

    const masterFnFor = (basicPresetObj) => {
        const tone = gIn.map((g) => basicPresetObj.apply(g, g, g)[0]);
        const table = cleanPairs(tone, m);
        return makeTableFunction(table.xs, table.ys);
    };
    const chromaStages = (preset, r, g, b) => {
        let [hr, hg, hb] = preset.hsl(clamp01(r), clamp01(g), clamp01(b));
        [hr, hg, hb] = preset.saturationStage(hr, hg, hb);
        return [clamp01(hr), clamp01(hg), clamp01(hb)];
    };

    // 2. Ajustement conjoint : 6 curseurs de tonalité + Saturation, Vibrance et TSL (32 valeurs).
    // Les courbes sont recalculées à chaque essai pour rester exactes sur l'axe neutre.
    const P = 2 + COLOUR_BANDS.length * 3;
    const jointResiduals = (indices) => (values) => {
        const bp = basicPreset(values.slice(0, 6));
        const master = masterFnFor(bp);
        const cp = chromaPreset(values.slice(6));
        const res = new Float64Array(indices.length * 3 + K);
        // Les curseurs portent la tonalité : la courbe Master ne corrige que ce qu'ils ne savent pas faire.
        const toneWeight = 0.35 * Math.sqrt(indices.length / K);
        for (let k = 0; k < K; k++) res[indices.length * 3 + k] = toneWeight * (bp.apply(gIn[k], gIn[k], gIn[k])[0] - m[k]);
        for (let j = 0; j < indices.length; j++) {
            const i = indices[j];
            const [r0, g0, b0] = bp.apply(grid[i][0], grid[i][1], grid[i][2]);
            const r1 = channelFns[0](clamp01(master(r0)));
            const g1 = channelFns[1](clamp01(master(g0)));
            const b1 = channelFns[2](clamp01(master(b0)));
            const [r, g, b] = chromaStages(cp, r1, g1, b1);
            res[j * 3] = r - tgt[i][0];
            res[j * 3 + 1] = g - tgt[i][1];
            res[j * 3 + 2] = b - tgt[i][2];
        }
        return res;
    };
    const all = grid.map((_, i) => i);
    const bounds = [[-2, 2], ...new Array(5).fill([-100, 100]), ...new Array(P).fill([-100, 100])];
    const steps = [0.02, ...new Array(5 + P).fill(1)];
    const ridge = [2e-3, ...new Array(5).fill(3e-6), ...new Array(P).fill(1e-6)];
    let values = levenbergMarquardt(jointResiduals(coarse), new Array(6 + P).fill(0), { bounds, steps, ridge, iterations: 14 });
    values = levenbergMarquardt(jointResiduals(all), values, { bounds, steps, ridge, iterations: 6 });
    let basic = values.slice(0, 6).map((v, i) => (i === 0 ? round2(v) : Math.round(v)));
    // La tonalité de base doit rester croissante pour que la courbe Master puisse la corriger.
    const toneCheck = gIn.map((g) => basicPreset(basic).apply(g, g, g)[0]);
    for (let k = 1; k < K; k++) {
        if (toneCheck[k] < toneCheck[k - 1] - 1e-6) {
            basic = [0, 0, 0, 0, 0, 0];
            break;
        }
    }

    // 3. Points des courbes (Master à partir de la tonalité de base retenue).
    const Master = fitCurvePoints(masterFnFor(basicPreset(basic)));
    const [Red, Green, Blue] = channelFns.map((fn) => fitCurvePoints(fn));

    const settings = defaultDevelopSettings();
    settings.lookID = null;
    BASIC_KEYS.forEach((key, i) => { settings[key] = basic[i]; });
    settings.curves = { Master, Red, Green, Blue };

    // 4. Couleur réajustée avec les vraies courbes à points (elles diffèrent un peu des tables).
    const tonePreset = new DevelopPreset({
        numbers: {
            LumiereExposure: basic[0], Contrast2012: basic[1], Highlights2012: basic[2],
            Shadows2012: basic[3], Whites2012: basic[4], Blacks2012: basic[5],
        },
        curves: settings.curves,
    });
    const pre = grid.map(([r, g, b]) => tonePreset.apply(r, g, b));
    const chromaResiduals = (cv) => {
        const cp = chromaPreset(cv);
        const res = new Float64Array(pre.length * 3);
        for (let i = 0; i < pre.length; i++) {
            const [r, g, b] = chromaStages(cp, pre[i][0], pre[i][1], pre[i][2]);
            res[i * 3] = r - tgt[i][0];
            res[i * 3 + 1] = g - tgt[i][1];
            res[i * 3 + 2] = b - tgt[i][2];
        }
        return res;
    };
    let chroma = levenbergMarquardt(chromaResiduals, values.slice(6), {
        bounds: new Array(P).fill([-100, 100]),
        steps: new Array(P).fill(1),
        ridge: new Array(P).fill(1e-6),
        iterations: 6,
    });
    chroma = chroma.map((v) => Math.round(v));
    settings.saturation = chroma[0];
    settings.vibrance = chroma[1];
    COLOUR_BANDS.forEach((band, i) => {
        settings.hsl[band] = { h: chroma[2 + i * 3], s: chroma[3 + i * 3], l: chroma[4 + i * 3] };
    });

    // 5. Mesure de la décomposition.
    const error = measureLutError(bakeSettingsLut(settings, ERROR_LATTICE, title), lut);

    // 6. LUT résiduelle si la décomposition seule s'écarte trop. Deux candidats : tous les
    // réglages, ou la tonalité seule (Saturation / TSL à zéro). Le second laisse la couleur à la
    // résiduelle mais ne fond jamais deux couleurs en une (Saturation -100 d'un look N&B, par
    // exemple, rendrait la résiduelle impuissante) ; on garde le meilleur.
    let residual = null;
    let residualError = null;
    let finalSettings = settings;
    let finalError = error;
    if (error.p95 > threshold) {
        const S = 33;
        const after = sampleLattice(lut, S);
        const toneOnly = JSON.parse(JSON.stringify(settings));
        const neutral = defaultDevelopSettings();
        toneOnly.saturation = 0;
        toneOnly.vibrance = 0;
        toneOnly.hsl = neutral.hsl;
        let best = null;
        for (const candidate of [settings, toneOnly]) {
            const before = sampleLattice(bakeSettingsLut(candidate, S, title), S);
            const res = fitResidualLut(before, after, RESIDUAL_LUT_SIZE, `${title}_residual`);
            const err = measureLutError(composeSettingsAndResidual(candidate, res, ERROR_LATTICE, title), lut);
            if (!best || err.p95 < best.err.p95 - 0.05) best = { candidate, res, err };
        }
        finalSettings = best.candidate;
        residual = best.res;
        residualError = best.err;
        if (finalSettings !== settings) finalError = measureLutError(bakeSettingsLut(finalSettings, ERROR_LATTICE, title), lut);
    }
    // Trop loin même avec la résiduelle : le look reste plat (LUT complète, curseurs à zéro).
    const editable = (residualError || finalError).p95 <= FLAT_FALLBACK_P95;
    return { settings: finalSettings, residual, error: finalError, residualError, threshold, editable };
}
