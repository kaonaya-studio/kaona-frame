/** Couleur d'accent de l'interface : indépendante du thème, pilote --kg-tint et ses dérivées. */

export const ACCENT_SETTING = 'kaona:accent';

export const ACCENT_PRESETS = [
    { id: 'violet', color: '#9b72e8', label: 'Violet' },
    { id: 'pink', color: '#e0699b', label: 'Rose' },
    { id: 'red', color: '#e5675d', label: 'Rouge' },
    { id: 'orange', color: '#e29a4a', label: 'Orange' },
    { id: 'green', color: '#62c24d', label: 'Vert' },
    { id: 'teal', color: '#3fb7b0', label: 'Turquoise' },
    { id: 'graphite', color: '#8f96a6', label: 'Graphite' },
];

export function normalizeAccent(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}

function rgbOf(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Applique la couleur à la racine ; null rend la teinte du thème. */
export function applyAccent(hex, root = document.documentElement) {
    const color = normalizeAccent(hex);
    const names = ['--kg-tint', '--k-accent', '--k-accent-rgb'];
    if (!color) {
        for (const name of names) root.style.removeProperty(name);
        return null;
    }
    root.style.setProperty('--kg-tint', color);
    root.style.setProperty('--k-accent', color);
    root.style.setProperty('--k-accent-rgb', rgbOf(color).join(', '));
    return color;
}
