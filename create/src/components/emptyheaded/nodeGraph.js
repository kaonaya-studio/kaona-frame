// Vue « Nodes » du studio Motion : la pile d'effets dessinée comme un graphe de fenêtres reliées.
//
// Le moteur applique les effets actifs l'un après l'autre, dans l'ordre de `project.effects`.
// Le graphe est donc une chaîne : Calques → effet → effet → … → Sortie. Relier deux fenêtres
// change l'ordre ; débrancher une fenêtre la désactive (contournée) sans la supprimer.
//
// Positions des fenêtres : `project.nodeLayout[id] = { x, y }`, coin haut-gauche en fraction de
// la zone (0..1), pour qu'un changement de taille de fenêtre garde la disposition.
//
// Sans React ni DOM : testé dans scripts/check.mjs (suite 46).

export const SOURCE_ID = '__source';
export const OUTPUT_ID = '__output';
export const NODE_W = 212;
export const PORT_Y = 21; // hauteur du port (milieu de l'en-tête) depuis le haut de la fenêtre

/** Liens de la chaîne : `[{ from, to }]`, de la source à la sortie, effets actifs seulement. */
export function chainLinks(effects = []) {
    const ids = effects.filter((fx) => fx && fx.enabled).map((fx) => fx.id);
    const seq = [SOURCE_ID, ...ids, OUTPUT_ID];
    const links = [];
    for (let i = 1; i < seq.length; i++) links.push({ from: seq[i - 1], to: seq[i] });
    return links;
}

/** L'effet (ou la source) qui alimente `id` dans la chaîne, ou `null` s'il est débranché. */
export function upstreamOf(effects, id) {
    return chainLinks(effects).find((l) => l.to === id)?.from ?? null;
}

/**
 * Relie la sortie de `fromId` à l'entrée de `toId` et renvoie la nouvelle pile d'effets :
 * - effet → effet : `toId` est déplacé juste après `fromId`, et les deux sont activés ;
 * - Calques → effet : l'effet passe en tête de pile ;
 * - effet → Sortie : l'effet devient le dernier de la pile ;
 * - Calques → Sortie : toute la pile est contournée.
 * Un lien impossible (vers soi-même, vers la source, depuis la sortie) ne change rien.
 */
export function connectNodes(effects = [], fromId, toId) {
    if (!fromId || !toId || fromId === toId || toId === SOURCE_ID || fromId === OUTPUT_ID) return effects;
    const has = (id) => effects.some((fx) => fx.id === id);
    if (fromId === SOURCE_ID && toId === OUTPUT_ID) {
        return effects.map((fx) => (fx.enabled ? { ...fx, enabled: false } : fx));
    }
    if (toId === OUTPUT_ID) {
        if (!has(fromId)) return effects;
        const moving = effects.find((fx) => fx.id === fromId);
        return [...effects.filter((fx) => fx.id !== fromId), { ...moving, enabled: true }];
    }
    if (!has(toId)) return effects;
    const moving = { ...effects.find((fx) => fx.id === toId), enabled: true };
    const rest = effects.filter((fx) => fx.id !== toId);
    if (fromId === SOURCE_ID) return [moving, ...rest];
    const at = rest.findIndex((fx) => fx.id === fromId);
    if (at < 0) return effects;
    const out = rest.map((fx, i) => (i === at && !fx.enabled ? { ...fx, enabled: true } : fx));
    out.splice(at + 1, 0, moving);
    return out;
}

/** Débranche l'effet `id` : il reste dans le projet, désactivé. */
export function unplugNode(effects = [], id) {
    return effects.map((fx) => (fx.id === id && fx.enabled ? { ...fx, enabled: false } : fx));
}

/**
 * Combien de bandes horizontales il faut pour poser `count` fenêtres de gauche à droite sans
 * qu'elles se chevauchent : les fenêtres voisines alternent de bande, comme des nœuds en vague.
 */
export function layoutBands(count, width, { cardW = NODE_W, margin = 18 } = {}) {
    if (count <= 1) return 1;
    const span = Math.max(1, width - 2 * margin - cardW);
    const step = span / (count - 1);
    return Math.max(1, Math.ceil((cardW + 16) / Math.max(1, step)));
}

/** La disposition en vague tient-elle dans la zone avec des fenêtres de hauteur `cardH` ? */
export function layoutFits(count, width, height, { cardW = NODE_W, cardH = 166, margin = 18, gap = 18 } = {}) {
    const bands = layoutBands(count, width, { cardW, margin });
    return bands * cardH + (bands - 1) * gap + 2 * margin <= height;
}

/**
 * Disposition par défaut (fraction de la zone) : Calques, les effets dans l'ordre de la pile, puis
 * Sortie, répartis de gauche à droite ; les voisins alternent de hauteur pour ne pas se couvrir,
 * et les câbles ondulent de l'un à l'autre.
 */
export function defaultLayout(effects = [], width = 1200, height = 700, { cardW = NODE_W, cardH = 166, margin = 18, gap = 18 } = {}) {
    const W = Math.max(320, width);
    const H = Math.max(240, height);
    const ids = [SOURCE_ID, ...effects.map((fx) => fx.id), OUTPUT_ID];
    const n = ids.length;
    const maxBands = Math.max(1, Math.floor((H - 2 * margin + gap) / (cardH + gap)));
    const bands = Math.min(maxBands, layoutBands(n, W, { cardW, margin }));
    const span = Math.max(0, W - 2 * margin - cardW);
    const usedH = bands * cardH + (bands - 1) * gap;
    const top = Math.max(margin, (H - usedH) / 2);
    // Ordre des bandes en zigzag (0, 1, …, b-1, b-2, …) : un câble ne saute jamais plus d'une bande.
    const zig = [];
    for (let k = 0; k < bands; k++) zig.push(k);
    for (let k = bands - 2; k > 0; k--) zig.push(k);
    const out = {};
    ids.forEach((id, i) => {
        const x = margin + (n > 1 ? (span * i) / (n - 1) : span / 2);
        const band = bands > 1 ? zig[i % zig.length] : 0;
        const y = top + band * (cardH + gap);
        out[id] = { x: x / W, y: Math.min(H - cardH - margin, Math.max(margin, y)) / H };
    });
    return out;
}

/** Position en pixels d'une fenêtre (disposition enregistrée, sinon par défaut), bornée à la zone. */
export function nodePosition(id, layout, fallback, width, height, cardW = NODE_W, cardH = 120) {
    const p = (layout && layout[id]) || (fallback && fallback[id]) || { x: 0.5, y: 0.5 };
    const x = Math.min(Math.max(0, p.x * width), Math.max(0, width - cardW));
    const y = Math.min(Math.max(0, p.y * height), Math.max(0, height - cardH));
    return { x, y };
}

/**
 * Câble entre deux ports : une courbe qui part à l'horizontale et pend un peu, comme une liane.
 */
export function cablePath(x1, y1, x2, y2) {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const dx = Math.max(48, Math.abs(x2 - x1) * 0.5, x2 < x1 ? 120 : 0);
    const sag = Math.min(90, dist * 0.14);
    const r = (v) => Math.round(v * 10) / 10;
    return `M ${r(x1)} ${r(y1)} C ${r(x1 + dx)} ${r(y1 + sag)}, ${r(x2 - dx)} ${r(y2 + sag)}, ${r(x2)} ${r(y2)}`;
}

/** Réglages affichés dans une fenêtre : les curseurs numériques, au plus `max`. */
export function nodeParams(def, max = 2) {
    if (!def || !Array.isArray(def.params)) return [];
    return def.params.filter((p) => typeof p.value === 'number' && Number.isFinite(p.min) && Number.isFinite(p.max) && !p.options).slice(0, max);
}
