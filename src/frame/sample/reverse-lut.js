// Reverse-LUT (socle de l'onglet Sample, ex-Kaona Sample Color Pro).
//
// À partir d'une paire « avant / après » de la même image (l'original et sa version étalonnée),
// on retrouve la table 3D qui transforme l'une en l'autre :
//   1. chaque pixel « avant » répartit sa couleur « après » sur les 8 nœuds voisins du cube
//      (pondération trilinéaire, symétrique de l'interpolation utilisée à la lecture) ;
//   2. les nœuds jamais atteints par l'image (couleurs absentes) sont interpolés en diffusant
//      le décalage par rapport à l'identité depuis les nœuds mesurés.
// Le résultat est une `CubeLUT` (R varie le plus vite), utilisable dans Develop et Motion.

import { CubeLUT } from '../../render/cube-lut.js';
import { analyzeReferenceColorDna, bakeLookTransferToCubeLut } from '../../services/color-cinema.js';

const MIN_WEIGHT = 1e-3;

export function solveReverseLutFromPair(before, after, {
    size = 17,
    title = 'Kaona_Frame_Reverse_LUT',
    diffusionIterations = 160,
} = {}) {
    if (!before || !after || before.length !== after.length || before.length % 4 !== 0) {
        throw new Error('Les deux images doivent avoir exactement la même taille.');
    }
    const n = Math.max(2, Math.min(65, Math.round(size)));
    const last = n - 1;
    const total = n * n * n;
    const weight = new Float64Array(total);
    const sum = new Float64Array(total * 3);

    for (let p = 0; p < before.length; p += 4) {
        if (before[p + 3] === 0) continue; // pixels transparents ignorés
        const x = (before[p] / 255) * last;
        const y = (before[p + 1] / 255) * last;
        const z = (before[p + 2] / 255) * last;
        const r0 = Math.min(Math.floor(x), last - 1);
        const g0 = Math.min(Math.floor(y), last - 1);
        const b0 = Math.min(Math.floor(z), last - 1);
        const fr = x - r0;
        const fg = y - g0;
        const fb = z - b0;
        const ar = after[p] / 255;
        const ag = after[p + 1] / 255;
        const ab = after[p + 2] / 255;
        for (let corner = 0; corner < 8; corner++) {
            const dr = corner & 1;
            const dg = (corner >> 1) & 1;
            const db = (corner >> 2) & 1;
            const w = (dr ? fr : 1 - fr) * (dg ? fg : 1 - fg) * (db ? fb : 1 - fb);
            if (w <= 0) continue;
            const idx = ((b0 + db) * n + (g0 + dg)) * n + (r0 + dr);
            weight[idx] += w;
            sum[idx * 3] += ar * w;
            sum[idx * 3 + 1] += ag * w;
            sum[idx * 3 + 2] += ab * w;
        }
    }

    // Décalage (après − identité) par nœud ; nœuds mesurés figés, les autres diffusés.
    const offset = new Float64Array(total * 3);
    const known = new Uint8Array(total);
    let knownCount = 0;
    const mean = [0, 0, 0];
    for (let bi = 0; bi < n; bi++) {
        for (let gi = 0; gi < n; gi++) {
            for (let ri = 0; ri < n; ri++) {
                const idx = (bi * n + gi) * n + ri;
                if (weight[idx] < MIN_WEIGHT) continue;
                known[idx] = 1;
                knownCount++;
                const id = [ri / last, gi / last, bi / last];
                for (let c = 0; c < 3; c++) {
                    const off = sum[idx * 3 + c] / weight[idx] - id[c];
                    offset[idx * 3 + c] = off;
                    mean[c] += off;
                }
            }
        }
    }
    if (knownCount === 0) throw new Error('Aucun pixel exploitable dans l’image « avant ».');
    for (let c = 0; c < 3; c++) mean[c] /= knownCount;
    for (let idx = 0; idx < total; idx++) {
        if (known[idx]) continue;
        offset[idx * 3] = mean[0];
        offset[idx * 3 + 1] = mean[1];
        offset[idx * 3 + 2] = mean[2];
    }

    if (knownCount < total) {
        const next = new Float64Array(offset);
        for (let it = 0; it < diffusionIterations; it++) {
            for (let bi = 0; bi < n; bi++) {
                for (let gi = 0; gi < n; gi++) {
                    for (let ri = 0; ri < n; ri++) {
                        const idx = (bi * n + gi) * n + ri;
                        if (known[idx]) continue;
                        let cnt = 0;
                        let s0 = 0;
                        let s1 = 0;
                        let s2 = 0;
                        const visit = (j) => {
                            s0 += offset[j * 3];
                            s1 += offset[j * 3 + 1];
                            s2 += offset[j * 3 + 2];
                            cnt++;
                        };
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
    }

    const data = new Float32Array(total * 4);
    for (let bi = 0; bi < n; bi++) {
        for (let gi = 0; gi < n; gi++) {
            for (let ri = 0; ri < n; ri++) {
                const idx = (bi * n + gi) * n + ri;
                const id = [ri / last, gi / last, bi / last];
                for (let c = 0; c < 3; c++) {
                    data[idx * 4 + c] = Math.min(1, Math.max(0, id[c] + offset[idx * 3 + c]));
                }
                data[idx * 4 + 3] = 1;
            }
        }
    }

    const cleanTitle = String(title || 'Kaona_Frame_Reverse_LUT').replace(/[^\w\- .]/g, '_');
    return { lut: new CubeLUT(cleanTitle, n, data), coverage: knownCount / total };
}

/** LUT « look » à partir d'une seule image de référence (transfert Oklab déjà utilisé par Develop). */
export function solveLookLutFromReference(rgba, width, height, { size = 33, strength = 85, title = 'Kaona_Frame_Look' } = {}) {
    const dna = analyzeReferenceColorDna(rgba, width, height, { label: title });
    const text = bakeLookTransferToCubeLut(dna, { size, strength, title });
    return CubeLUT.fromText(text, title);
}

/** Applique une LUT à une image RGBA 8 bits (aperçu CPU). */
export function applyLutToRgba(rgba, lut, strength = 1) {
    const out = new Uint8ClampedArray(rgba.length);
    const k = Math.min(1, Math.max(0, strength));
    for (let p = 0; p < rgba.length; p += 4) {
        const r = rgba[p] / 255;
        const g = rgba[p + 1] / 255;
        const b = rgba[p + 2] / 255;
        const [nr, ng, nb] = lut.sample(r, g, b);
        out[p] = Math.round((r + (nr - r) * k) * 255);
        out[p + 1] = Math.round((g + (ng - g) * k) * 255);
        out[p + 2] = Math.round((b + (nb - b) * k) * 255);
        out[p + 3] = rgba[p + 3];
    }
    return out;
}
