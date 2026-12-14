// Kaona Darkroom — Assainissement des métadonnées JSON issues de fichiers externes
// (bloc privé `kaon` des PSD / PSB / TIFF multi-calques, styles `.ASL` JSON).
//
// Ces objets sont ensuite lus par l'Atelier comme des réglages typés (nombres, couleurs, énumérations)
// et affichés dans ses panneaux. Un fichier fabriqué peut y placer une chaîne là où un nombre est attendu :
// on ramène donc l'arbre à des valeurs inertes à la frontière, sans retirer aucun champ légitime.

const MAX_DEPTH = 16;
const MAX_ARRAY_LENGTH = 65536;
const MAX_OBJECT_KEYS = 4096;
const MAX_STRING_LENGTH = 8192;
const MAX_FREE_TEXT_LENGTH = 1_000_000;

/** Clés dont la valeur est du texte saisi par l'utilisateur (échappé à l'affichage, conservé tel quel). */
const FREE_TEXT_KEYS = new Set(['text', 'name', 'label', 'title', 'comment', 'note', 'description']);

/** Clés toujours numériques dans les réglages de calque : une chaîne y est convertie ou écartée. */
const NUMERIC_KEYS = new Set([
    // Texte
    'fontSize', 'variableWeight', 'variableWidth', 'variableSlant', 'letterSpacing', 'lineHeight',
    'paragraphSpacing', 'warpBend',
    // Formes et transformation
    'cornerRadius', 'strokeWidth', 'rectW', 'rectH', 'scale', 'rotation', 'opacity', 'fillOpacity',
    // Styles de calque
    'blur', 'depth', 'size', 'distance', 'angle', 'spread',
    // Calques de réglage
    'lutIntensity', 'redsCyan', 'redsMagenta', 'redsYellow', 'cyansCyan', 'neutralsBlack',
    'redInRed', 'greenInRed', 'blueInBlue', 'density', 'blendStrength', 'brightness', 'contrast',
    'inBlack', 'inWhite', 'gamma', 'vibrance', 'saturation', 'temperature', 'redWeight', 'exposure',
    // Fusion conditionnelle, plis et shaders
    'thisBlack', 'thisWhite', 'underBlack', 'underWhite', 'scaleX', 'scaleY', 'foldShading', 'amount',
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// Caractères de balisage : aucun identifiant, couleur, police ou énumération légitime n'en contient.
const MARKUP_CHARS = /[<>"`]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function sanitizeString(value, key) {
    if (FREE_TEXT_KEYS.has(key)) {
        return value.length > MAX_FREE_TEXT_LENGTH ? value.slice(0, MAX_FREE_TEXT_LENGTH) : value;
    }
    const cleaned = value.replace(MARKUP_CHARS, '').replace(CONTROL_CHARS, '');
    return cleaned.length > MAX_STRING_LENGTH ? cleaned.slice(0, MAX_STRING_LENGTH) : cleaned;
}

function sanitizeNode(value, key, depth) {
    if (value === null) return null;
    switch (typeof value) {
        case 'boolean':
            return value;
        case 'number':
            // `JSON.parse('1e999')` produit `Infinity`.
            return Number.isFinite(value) ? value : 0;
        case 'string': {
            if (NUMERIC_KEYS.has(key)) {
                const n = value.trim() === '' ? NaN : Number(value);
                return Number.isFinite(n) ? n : undefined;
            }
            return sanitizeString(value, key);
        }
        case 'object':
            break;
        default:
            return undefined;
    }
    if (depth >= MAX_DEPTH) return undefined;

    if (Array.isArray(value)) {
        const len = Math.min(value.length, MAX_ARRAY_LENGTH);
        const out = new Array(len);
        for (let i = 0; i < len; i++) {
            const item = sanitizeNode(value[i], key, depth + 1);
            out[i] = item === undefined ? null : item;
        }
        return out;
    }

    const out = {};
    let count = 0;
    for (const k of Object.keys(value)) {
        if (count >= MAX_OBJECT_KEYS) break;
        if (FORBIDDEN_KEYS.has(k) || k.length > 128 || k.search(MARKUP_CHARS) !== -1) continue;
        const child = sanitizeNode(value[k], k, depth + 1);
        if (child === undefined) continue;
        out[k] = child;
        count++;
    }
    return out;
}

/**
 * Renvoie une copie assainie d'un objet JSON provenant d'un fichier externe :
 * - nombres non finis remis à 0, profondeur et tailles bornées ;
 * - clés `__proto__` / `constructor` / `prototype` et clés contenant du balisage retirées ;
 * - chaînes hors texte libre débarrassées des caractères `< > " \`` et des caractères de contrôle ;
 * - chaînes placées dans un champ numérique connu converties en nombre, sinon écartées
 *   (la valeur par défaut du panneau s'applique alors).
 * Renvoie `null` si la racine n'est pas un objet.
 */
export function sanitizeUntrustedLayerMeta(value) {
    if (!value || typeof value !== 'object') return null;
    const out = sanitizeNode(value, '', 0);
    return out && typeof out === 'object' ? out : null;
}
