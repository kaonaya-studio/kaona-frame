// Port exact de ios/Kaona/Render/CubeLUT.swift et LookCatalog.swift.
// Un fichier .cube stocke ses entrées avec la composante rouge qui varie le plus
// vite (ri dans la boucle interne, puis gi, puis bi), en sRGB encodé gamma (0..1).

import { legacyFingerprint } from './legacy-id.js';

// Anciens identifiants de looks, encore lus dans les réglages et recettes enregistrés.
// Clé : empreinte de l'ancien identifiant (voir legacy-id.js) ; valeur : le look actuel.
export const RENAMED_LOOKS = Object.freeze({
    '16477688c0e00699': 'azur',
    'b002a634647c3350': 'argentique',
    '33b5c4fa571787bd': 'clair',
    'b7679dfa95094e8a': 'memoire',
    '495d8566b3e1eb7c': 'memoire',
    '2e72d58f580e17f4': 'ambre',
    '8f3db274e99b8189': 'noir',
    'a2042b749c57cf1f': 'naturel',
    '6a30d5b10a0daeb9': 'noir',
    '36fb1fed3974ed8a': 'graphite',
    '3fbdb131e41f20a3': 'ambre',
    'a713d600a7abf5c9': 'argentique',
    'd7d9d7025f0bccd1': 'ambre',
    '6c1b5d8b93831b4f': 'clair',
    '429679b2495421cb': 'clair',
    '446731e730287755': 'azur',
    '6c3b75bb7c37c37d': 'noir',
    '0de4cf871d0d9e2b': 'graphite',
});

export const BUNDLED_LOOKS = [
    { id: 'naturel', name: 'Naturel', file: '/looks/naturel.cube', subtitle: 'Base neutre étalonnée', tagline: 'Base neutre étalonnée', category: 'color' },
    { id: 'memoire', name: 'Mémoire', file: '/looks/memoire.cube', subtitle: 'Chaud, contraste doux', tagline: 'Chaud, contraste doux', category: 'color' },
    { id: 'argentique', name: 'Argentique', file: '/looks/argentique.cube', subtitle: 'Émulsion classique', tagline: 'Émulsion classique', category: 'color' },
    { id: 'clair', name: 'Clair', file: '/looks/clair.cube', subtitle: 'Lumineux & contemporain', tagline: 'Lumineux & contemporain', category: 'color' },
    { id: 'ambre', name: 'Ambre', file: '/looks/ambre.cube', subtitle: 'Tons dorés & chauds', tagline: 'Tons dorés & chauds', category: 'color' },
    { id: 'azur', name: 'Azur', file: '/looks/azur.cube', subtitle: 'Ombres froides & cinéma', tagline: 'Ombres froides & cinéma', category: 'color' },
    { id: 'noir', name: 'Noir', file: '/looks/noir.cube', subtitle: 'Monochrome argentique', tagline: 'Monochrome argentique', category: 'bw' },
    { id: 'graphite', name: 'Graphite', file: '/looks/graphite.cube', subtitle: 'Monochrome dense', tagline: 'Monochrome dense', category: 'bw' },
];

const CURRENT_LOOK_IDS = new Set(BUNDLED_LOOKS.map((l) => l.id));

export function currentLookId(id) {
    if (!id) return null;
    const clean = String(id).trim().toLowerCase();
    if (CURRENT_LOOK_IDS.has(clean)) return clean;
    return RENAMED_LOOKS[legacyFingerprint(clean)] || clean;
}

export async function loadBundledLook(id) {
    const cleanId = currentLookId(id);
    const meta = BUNDLED_LOOKS.find((l) => l.id === cleanId);
    if (!meta || !meta.file) return null;
    const res = await fetch(meta.file);
    if (!res.ok) throw new Error(`Impossible de charger ${meta.file}`);
    const text = await res.text();
    return CubeLUT.fromText(text, meta.name);
}

export class CubeLUT {
    /**
     * @param {string} title
     * @param {number} dimension
     * @param {Float32Array} data - dimension^3 * 4 floats (RGBA, R varying fastest)
     */
    constructor(title, dimension, data) {
        this.title = title || 'Untitled';
        this.dimension = dimension;
        this.data = data;
    }

    static parse(text, fallbackTitle = 'Look') {
        return CubeLUT.fromText(text, fallbackTitle);
    }

    static fromText(text, fallbackTitle = 'Look') {
        let size = null;
        let title = fallbackTitle;
        const lines = String(text).split(/\r?\n/);

        // First pass to find LUT_3D_SIZE and TITLE
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.startsWith('#')) continue;
            const upper = line.toUpperCase();
            if (upper.startsWith('LUT_3D_SIZE')) {
                const parts = line.split(/\s+/);
                size = parseInt(parts[1], 10);
            } else if (upper.startsWith('TITLE')) {
                const m = /"([^"]*)"/.exec(line);
                if (m && m[1]) title = m[1];
            }
            if (size !== null && line[0] >= '0' && line[0] <= '9') break;
        }

        if (!size || size < 2 || size > 129) {
            throw new Error('Aucune déclaration LUT_3D_SIZE valide trouvée dans le fichier .cube.');
        }

        const expectedTriplets = size * size * size;
        const data = new Float32Array(expectedTriplets * 4);
        let idx = 0;

        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.startsWith('#')) continue;
            const c0 = line.charCodeAt(0);
            // Fast check for numeric lines (digits, '-', '+', '.')
            if (!((c0 >= 48 && c0 <= 57) || c0 === 45 || c0 === 43 || c0 === 46)) {
                const head = line.split(/\s+/)[0].toUpperCase();
                if (
                    head === 'LUT_3D_SIZE' ||
                    head === 'TITLE' ||
                    head === 'DOMAIN_MIN' ||
                    head === 'DOMAIN_MAX' ||
                    head === 'LUT_1D_SIZE' ||
                    head === 'LUT_IN_VIDEO_RANGE'
                ) {
                    continue;
                }
            }
            const parts = line.split(/\s+/);
            if (parts.length !== 3) continue;
            const r = parseFloat(parts[0]);
            const g = parseFloat(parts[1]);
            const b = parseFloat(parts[2]);
            if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) continue;
            if (idx < data.length) {
                data[idx] = r;
                data[idx + 1] = g;
                data[idx + 2] = b;
                data[idx + 3] = 1.0;
                idx += 4;
            }
        }

        const foundTriplets = idx / 4;
        if (foundTriplets !== expectedTriplets) {
            throw new Error(`Entrées .cube invalides : ${expectedTriplets} attendues, ${foundTriplets} trouvées.`);
        }

        return new CubeLUT(title, size, data);
    }

    static identity(dimension = 33, title = 'Neutral') {
        const n = dimension;
        const step = 1.0 / (n - 1);
        const data = new Float32Array(n * n * n * 4);
        let p = 0;
        for (let bi = 0; bi < n; bi++) {
            for (let gi = 0; gi < n; gi++) {
                for (let ri = 0; ri < n; ri++) {
                    data[p] = ri * step;
                    data[p + 1] = gi * step;
                    data[p + 2] = bi * step;
                    data[p + 3] = 1.0;
                    p += 4;
                }
            }
        }
        return new CubeLUT(title, n, data);
    }

    /**
     * Interpolation trilinéaire identique à CubeLUT.sample(_:) dans Kaona Lens.
     * @param {number} r - 0..1 sRGB gamma
     * @param {number} g - 0..1 sRGB gamma
     * @param {number} b - 0..1 sRGB gamma
     * @returns {[number, number, number]}
     */
    sample(r, g, b) {
        const n = this.dimension;
        const last = n - 1;
        const values = this.data;

        const split = (v) => {
            const x = Math.min(Math.max(v, 0), 1) * last;
            const i = Math.min(Math.floor(x), n - 2);
            return [i, i + 1, x - i];
        };

        const [r0, r1, fr] = split(r);
        const [g0, g1, fg] = split(g);
        const [b0, b1, fb] = split(b);

        const at = (ri, gi, bi, c) => values[((bi * n + gi) * n + ri) * 4 + c];

        const channel = (c) => {
            const c00 = at(r0, g0, b0, c) * (1 - fr) + at(r1, g0, b0, c) * fr;
            const c10 = at(r0, g1, b0, c) * (1 - fr) + at(r1, g1, b0, c) * fr;
            const c01 = at(r0, g0, b1, c) * (1 - fr) + at(r1, g0, b1, c) * fr;
            const c11 = at(r0, g1, b1, c) * (1 - fr) + at(r1, g1, b1, c) * fr;
            const c0 = c00 * (1 - fg) + c10 * fg;
            const c1 = c01 * (1 - fg) + c11 * fg;
            return c0 * (1 - fb) + c1 * fb;
        };

        return [channel(0), channel(1), channel(2)];
    }

    toCubeText(customTitle) {
        const name = customTitle || this.title;
        const total = this.dimension * this.dimension * this.dimension;
        const lines = [
            `TITLE "${name}"`,
            `LUT_3D_SIZE ${this.dimension}`,
            'DOMAIN_MIN 0.000000 0.000000 0.000000',
            'DOMAIN_MAX 1.000000 1.000000 1.000000',
        ];
        for (let i = 0; i < total; i++) {
            const r = this.data[i * 4].toFixed(6);
            const g = this.data[i * 4 + 1].toFixed(6);
            const b = this.data[i * 4 + 2].toFixed(6);
            lines.push(`${r} ${g} ${b}`);
        }
        return lines.join('\n') + '\n';
    }
}
