// Analyseur et convertisseur de fichiers 3D/1D LUT (.cube)
// pour Kaona Create (/visuals).
//
// Toute LUT .cube importée est ré-échantillonnée par interpolation trilinéaire
// vers une grille 3D canonique 16×16×16 stockée sous forme de bande 2D RGBA8
// de 256×16 pixels (~16 Ko en Base64). Cela permet :
//   1. Un rendu WebGL2 temps réel ultra-rapide avec interpolation trilinéaire dans le shader ;
//   2. Une sauvegarde transparente dans le JSON du projet (synchronisation Cloud Kaona
//      et export vidéo MP4 dans le Web Worker sans dépendre d'un fichier externe).

export const CANONICAL_LUT_SIZE = 16;

function clamp01(x) {
    return Math.min(1, Math.max(0, Number(x) || 0));
}

function uint8ToBase64(bytes) {
    if (typeof Buffer !== 'undefined') {
        return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
    }
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

export function base64ToUint8(b64) {
    if (!b64 || typeof b64 !== 'string') return null;
    try {
        if (typeof Buffer !== 'undefined') {
            const buf = Buffer.from(b64, 'base64');
            return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
        }
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            out[i] = bin.charCodeAt(i);
        }
        return out;
    } catch {
        return null;
    }
}

/**
 * Analyse le texte d'un fichier `.cube` (1D ou 3D) et retourne une LUT 3D
 * canonique 16×16×16 encodée en bande 2D RGBA8 (256 × 16).
 */
// Les LUT .cube 3D courantes vont jusqu'à 65³ (≈ 10 Mo de texte) ; 129³ laisse de la marge.
const MAX_CUBE_SIZE = 129;
const MAX_CUBE_TEXT_LENGTH = 128 * 1024 * 1024;
const MAX_CUBE_TRIPLETS = MAX_CUBE_SIZE * MAX_CUBE_SIZE * MAX_CUBE_SIZE;

export function parseCubeFileText(text, fileName = 'Custom.cube') {
    const source = String(text || '');
    if (source.length > MAX_CUBE_TEXT_LENGTH) {
        throw new Error('Fichier .cube trop volumineux.');
    }
    const lines = source.split(/\r?\n/);
    let title = fileName.replace(/\.cube$/i, '');
    let size3d = 0;
    let size1d = 0;
    let domainMin = [0, 0, 0];
    let domainMax = [1, 1, 1];
    const values = [];

    for (let raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith('#')) continue;
        const upper = line.toUpperCase();
        if (upper.startsWith('TITLE')) {
            const m = line.match(/TITLE\s+"?([^"]+)"?/i);
            if (m?.[1]) title = m[1].trim();
            continue;
        }
        if (upper.startsWith('LUT_3D_SIZE')) {
            const parts = line.split(/\s+/);
            size3d = Math.min(MAX_CUBE_SIZE, Math.max(0, parseInt(parts[1], 10) || 0));
            continue;
        }
        if (upper.startsWith('LUT_1D_SIZE')) {
            const parts = line.split(/\s+/);
            size1d = Math.min(MAX_CUBE_TRIPLETS, Math.max(0, parseInt(parts[1], 10) || 0));
            continue;
        }
        if (upper.startsWith('DOMAIN_MIN')) {
            const parts = line.split(/\s+/).slice(1).map(Number);
            if (parts.length >= 3 && parts.every(Number.isFinite)) domainMin = parts.slice(0, 3);
            continue;
        }
        if (upper.startsWith('DOMAIN_MAX')) {
            const parts = line.split(/\s+/).slice(1).map(Number);
            if (parts.length >= 3 && parts.every(Number.isFinite)) domainMax = parts.slice(0, 3);
            continue;
        }
        if (/^[+-]?\d/.test(line) || line.startsWith('.')) {
            const parts = line.split(/\s+/);
            if (parts.length >= 3) {
                const r = parseFloat(parts[0]);
                const g = parseFloat(parts[1]);
                const b = parseFloat(parts[2]);
                if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
                    if (values.length >= MAX_CUBE_TRIPLETS * 3) {
                        throw new Error('Fichier .cube trop volumineux (129³ valeurs au maximum).');
                    }
                    values.push(r, g, b);
                }
            }
        }
    }

    const numTriplets = Math.floor(values.length / 3);
    if (numTriplets < 8) {
        throw new Error('Fichier .cube invalide ou vide.');
    }

    // Détection automatique si l'en-tête LUT_3D_SIZE était omis
    if (!size3d && !size1d) {
        const cubeRoot = Math.round(Math.cbrt(numTriplets));
        if (cubeRoot * cubeRoot * cubeRoot === numTriplets) {
            size3d = cubeRoot;
        } else {
            size1d = numTriplets;
        }
    }

    const spanR = Math.max(1e-5, domainMax[0] - domainMin[0]);
    const spanG = Math.max(1e-5, domainMax[1] - domainMin[1]);
    const spanB = Math.max(1e-5, domainMax[2] - domainMin[2]);

    const N = CANONICAL_LUT_SIZE; // 16
    const outBytes = new Uint8Array(N * N * N * 4);

    if (size3d >= 2 && numTriplets >= size3d * size3d * size3d) {
        // Dans le format .cube standard, R varie le plus vite, puis G, puis B :
        // index = r + g * S + b * S * S
        const S = size3d;
        const sample3d = (rIdx, gIdx, bIdx, ch) => {
            const ri = Math.min(S - 1, Math.max(0, rIdx));
            const gi = Math.min(S - 1, Math.max(0, gIdx));
            const bi = Math.min(S - 1, Math.max(0, bIdx));
            const base = (ri + gi * S + bi * S * S) * 3;
            return values[base + ch] ?? 0;
        };

        for (let bz = 0; bz < N; bz++) {
            for (let gy = 0; gy < N; gy++) {
                for (let rx = 0; rx < N; rx++) {
                    const uR = clamp01(((rx / (N - 1)) - domainMin[0]) / spanR) * (S - 1);
                    const uG = clamp01(((gy / (N - 1)) - domainMin[1]) / spanG) * (S - 1);
                    const uB = clamp01(((bz / (N - 1)) - domainMin[2]) / spanB) * (S - 1);

                    const r0 = Math.floor(uR), r1 = Math.min(S - 1, r0 + 1), fr = uR - r0;
                    const g0 = Math.floor(uG), g1 = Math.min(S - 1, g0 + 1), fg = uG - g0;
                    const b0 = Math.floor(uB), b1 = Math.min(S - 1, b0 + 1), fb = uB - b0;

                    const rgb = [0, 0, 0];
                    for (let c = 0; c < 3; c++) {
                        const c000 = sample3d(r0, g0, b0, c);
                        const c100 = sample3d(r1, g0, b0, c);
                        const c010 = sample3d(r0, g1, b0, c);
                        const c110 = sample3d(r1, g1, b0, c);
                        const c001 = sample3d(r0, g0, b1, c);
                        const c101 = sample3d(r1, g0, b1, c);
                        const c011 = sample3d(r0, g1, b1, c);
                        const c111 = sample3d(r1, g1, b1, c);

                        const c00 = c000 * (1 - fr) + c100 * fr;
                        const c10 = c010 * (1 - fr) + c110 * fr;
                        const c01 = c001 * (1 - fr) + c101 * fr;
                        const c11 = c011 * (1 - fr) + c111 * fr;

                        const c0 = c00 * (1 - fg) + c10 * fg;
                        const c1 = c01 * (1 - fg) + c11 * fg;

                        rgb[c] = clamp01(c0 * (1 - fb) + c1 * fb);
                    }

                    // Position dans la bande 2D de largeur (N*N = 256) et hauteur (N = 16) :
                    // x = bz * N + rx, y = gy
                    const px = bz * N + rx;
                    const py = gy;
                    const dst = (py * (N * N) + px) * 4;
                    outBytes[dst] = Math.round(rgb[0] * 255);
                    outBytes[dst + 1] = Math.round(rgb[1] * 255);
                    outBytes[dst + 2] = Math.round(rgb[2] * 255);
                    outBytes[dst + 3] = 255;
                }
            }
        }
    } else {
        // LUT 1D
        const S = size1d || numTriplets;
        const sample1d = (u, ch) => {
            const pos = clamp01(u) * (S - 1);
            const i0 = Math.floor(pos);
            const i1 = Math.min(S - 1, i0 + 1);
            const f = pos - i0;
            const v0 = values[i0 * 3 + ch] ?? 0;
            const v1 = values[i1 * 3 + ch] ?? 0;
            return clamp01(v0 * (1 - f) + v1 * f);
        };
        for (let bz = 0; bz < N; bz++) {
            for (let gy = 0; gy < N; gy++) {
                for (let rx = 0; rx < N; rx++) {
                    const r = sample1d(rx / (N - 1), 0);
                    const g = sample1d(gy / (N - 1), 1);
                    const b = sample1d(bz / (N - 1), 2);
                    const px = bz * N + rx;
                    const py = gy;
                    const dst = (py * (N * N) + px) * 4;
                    outBytes[dst] = Math.round(r * 255);
                    outBytes[dst + 1] = Math.round(g * 255);
                    outBytes[dst + 2] = Math.round(b * 255);
                    outBytes[dst + 3] = 255;
                }
            }
        }
    }

    const encoded = uint8ToBase64(outBytes);
    return {
        name: title || fileName,
        size: N,
        width: N * N,
        height: N,
        dataB64: encoded,
        b64: encoded,
    };
}
