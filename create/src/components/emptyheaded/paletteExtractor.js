// =============================================================================
// paletteExtractor.js — Extraction de Palette Automatique (« Harmoniser le Projet »)
// Extrait les 5 couleurs harmoniques dominantes (Sombre, Principale, Accent,
// Lumière, Complémentaire) d'un calque média ou du rendu courant et les injecte
// dans Visualizer, Particules, Générateurs, Sous-titres & Effets en 1 clic.
// =============================================================================

function toHex(r, g, b) {
    const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
}

function rgbStats(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) * 0.5;
    const d = max - min;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    return { l, s };
}

/**
 * Extrait 5 couleurs harmoniques depuis un tampon RGBA8 :
 * [primary, accent, dark, highlight, complement]
 */
export function extractHarmonicPaletteFromPixels(rgba, width, height) {
    const total = Math.floor((rgba?.length || 0) / 4);
    if (!rgba || total === 0) {
        return {
            dark: '#0b0716',
            primary: '#bdabe8',
            accent: '#38bdf8',
            highlight: '#f8fafc',
            complement: '#f472b6',
            colors: ['#bdabe8', '#38bdf8', '#0b0716', '#f8fafc', '#f472b6'],
        };
    }

    // Quantize into 5-bit per channel buckets (32x32x32)
    const bins = new Map();
    const step = Math.max(1, Math.floor(total / 2400));
    for (let i = 0; i < total; i += step) {
        const p = i * 4;
        if (rgba[p + 3] < 48) continue;
        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        let bucket = bins.get(key);
        if (!bucket) {
            bucket = { count: 0, rSum: 0, gSum: 0, bSum: 0 };
            bins.set(key, bucket);
        }
        bucket.count++;
        bucket.rSum += r;
        bucket.gSum += g;
        bucket.bSum += b;
    }

    const clusters = Array.from(bins.values()).map((bk) => {
        const r = bk.rSum / bk.count;
        const g = bk.gSum / bk.count;
        const b = bk.bSum / bk.count;
        const { l, s } = rgbStats(r, g, b);
        return { r, g, b, l, s, count: bk.count, hex: toHex(r, g, b) };
    });

    if (clusters.length === 0) {
        return {
            dark: '#0b0716',
            primary: '#bdabe8',
            accent: '#38bdf8',
            highlight: '#f8fafc',
            complement: '#f472b6',
            colors: ['#bdabe8', '#38bdf8', '#0b0716', '#f8fafc', '#f472b6'],
        };
    }

    const byLumaAsc = [...clusters].sort((a, b) => a.l - b.l);
    const dark = byLumaAsc[0]?.hex || '#0b0716';
    const highlight = byLumaAsc[byLumaAsc.length - 1]?.hex || '#f8fafc';

    const byChroma = [...clusters].sort((a, b) => (b.s * Math.sqrt(b.count)) - (a.s * Math.sqrt(a.count)));
    const primaryObj = byChroma[0] || clusters[0];
    const primary = primaryObj.hex;

    const farFromPrimary = [...clusters].sort((a, b) => {
        const distA = Math.hypot(a.r - primaryObj.r, a.g - primaryObj.g, a.b - primaryObj.b) * (0.4 + a.s);
        const distB = Math.hypot(b.r - primaryObj.r, b.g - primaryObj.g, b.b - primaryObj.b) * (0.4 + b.s);
        return distB - distA;
    });
    const accentObj = farFromPrimary[0] || primaryObj;
    const accent = accentObj.hex;
    const complement = (farFromPrimary[1] || farFromPrimary[0] || primaryObj).hex;

    return {
        dark,
        primary,
        accent,
        highlight,
        complement,
        colors: [primary, accent, dark, highlight, complement],
    };
}

/**
 * Applique une palette extraite sur les calques (Visualizer, Particules, Générateurs,
 * Dégradés, Paroles/Titres) et/ou les effets colorés du projet.
 */
export function applyPaletteToProject(project, palette, scope = 'all') {
    if (!project || !palette) return project;
    const primary = palette.primary || '#bdabe8';
    const accent = palette.accent || '#38bdf8';
    const dark = palette.dark || '#0b0716';
    const highlight = palette.highlight || '#ffffff';

    const layers = (project.layers || []).map((l) => {
        if (!l) return l;
        if ((scope === 'all' || scope === 'visualizer') && l.kind === 'visualizer') {
            return { ...l, colors: [primary, accent, dark] };
        }
        if ((scope === 'all' || scope === 'generators') && (l.kind === 'particles' || l.kind === 'generator' || l.kind === 'gradient')) {
            return { ...l, colors: [primary, accent, dark] };
        }
        if ((scope === 'all' || scope === 'lyrics') && (l.kind === 'lyrics' || l.kind === 'solid')) {
            return {
                ...l,
                textColor: highlight,
                accentColor: accent,
                colorHex: l.kind === 'solid' ? highlight : l.colorHex,
            };
        }
        return l;
    });

    const effects = (project.effects || []).map((fx) => {
        if (!fx || (scope !== 'all' && scope !== 'effects')) return fx;
        const p = { ...(fx.params || {}) };
        let touched = false;
        if ('color1' in p) { p.color1 = primary; touched = true; }
        if ('color2' in p) { p.color2 = accent; touched = true; }
        if ('darkColor' in p) { p.darkColor = dark; touched = true; }
        if ('lightColor' in p) { p.lightColor = highlight; touched = true; }
        if ('tintColor' in p) { p.tintColor = primary; touched = true; }
        return touched ? { ...fx, params: p } : fx;
    });

    return { ...project, layers, effects };
}
