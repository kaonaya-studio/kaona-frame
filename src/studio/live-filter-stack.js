/**
 * Kaona Frame — filtres modifiables d'Edit (filtres non destructifs, réglables à tout moment).
 *
 * Quand un filtre en direct est appliqué (Lueur profonde, Halation, Flou gaussien, Film Kaona…), le
 * calque garde :
 *   - `liveFilterSource` : une copie de ses pixels avant le premier filtre (et sa géométrie) ;
 *   - `liveFilterStack`  : la liste des filtres, dans l'ordre, avec leurs réglages.
 * Le canevas du calque contient toujours le résultat : l'affichage reste aussi rapide qu'avant.
 * Rouvrir un filtre, le masquer ou le supprimer recalcule le calque depuis la copie.
 *
 * Si les pixels du calque ont été modifiés à la main depuis (pinceau, gomme…), recalculer
 * effacerait ces retouches : la pile est alors « figée » (le résultat actuel devient l'original).
 */

let nextId = 1;

export function cloneCanvas(src) {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
}

/** Empreinte rapide d'un canevas (réduction 24×24 par le GPU puis somme pondérée). */
export function canvasFingerprint(canvas) {
    if (!canvas || !canvas.width || !canvas.height) return '0';
    const s = document.createElement('canvas');
    s.width = 24;
    s.height = 24;
    const ctx = s.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, 24, 24);
    const d = ctx.getImageData(0, 0, 24, 24).data;
    let h1 = 2166136261 >>> 0;
    for (let i = 0; i < d.length; i++) {
        h1 ^= d[i] >> 2; // tolérance : arrondis du redimensionnement
        h1 = Math.imul(h1, 16777619) >>> 0;
    }
    return `${canvas.width}x${canvas.height}:${h1.toString(36)}`;
}

function geometryOf(lyr) {
    return { x: lyr.x, y: lyr.y, width: lyr.width, height: lyr.height };
}

export function hasLiveFilters(lyr) {
    return Boolean(lyr && Array.isArray(lyr.liveFilterStack) && lyr.liveFilterStack.length && lyr.liveFilterSource);
}

/**
 * Enregistre un filtre qui vient d'être appliqué. `before` = canevas et géométrie du calque juste
 * avant ce filtre (seulement utilisés pour le premier filtre de la pile).
 */
export function recordLiveFilter(lyr, { kind, label, values, mask = null, before }) {
    if (!lyr) return null;
    if (!hasLiveFilters(lyr)) {
        lyr.liveFilterStack = [];
        lyr.liveFilterSource = { canvas: cloneCanvas(before.canvas), ...before.geometry };
    }
    const entry = { id: `lf-${Date.now().toString(36)}-${nextId++}`, kind, label, values: { ...values }, mask, enabled: true };
    lyr.liveFilterStack.push(entry);
    lyr.liveFilterPrint = canvasFingerprint(lyr.canvas);
    return entry;
}

/** Vrai si les pixels du calque ont changé depuis le dernier calcul de ses filtres. */
export function liveFiltersStale(lyr) {
    if (!hasLiveFilters(lyr)) return false;
    return canvasFingerprint(lyr.canvas) !== lyr.liveFilterPrint;
}

/** Le résultat actuel devient l'original : la pile est vidée (retouches manuelles conservées). */
export function freezeLiveFilters(lyr) {
    if (!lyr) return;
    delete lyr.liveFilterStack;
    delete lyr.liveFilterSource;
    delete lyr.liveFilterPrint;
}

/**
 * Recalcule le calque depuis l'original avec les filtres `[0, upto)` actifs.
 * `applyFilter(lyr, entry)` applique un filtre au canevas courant du calque (marge du flou comprise).
 */
export function rebakeLiveFilters(lyr, applyFilter, upto = Infinity) {
    // Pile vide (dernier filtre supprimé) : on revient quand même à l'original.
    if (!lyr || !lyr.liveFilterSource || !Array.isArray(lyr.liveFilterStack)) return;
    const src = lyr.liveFilterSource;
    lyr.canvas = cloneCanvas(src.canvas);
    Object.assign(lyr, { x: src.x, y: src.y });
    if (src.width != null) lyr.width = src.width;
    if (src.height != null) lyr.height = src.height;
    lyr.liveFilterStack.forEach((entry, i) => {
        if (i >= upto || entry.enabled === false) return;
        applyFilter(lyr, entry);
    });
    lyr._pixelRev = (lyr._pixelRev || 1) + 1;
    if (upto === Infinity || upto >= lyr.liveFilterStack.length) lyr.liveFilterPrint = canvasFingerprint(lyr.canvas);
}

/** Géométrie et canevas actuels du calque (pour `recordLiveFilter`). */
export function snapshotBefore(lyr) {
    return { canvas: lyr.canvas, geometry: geometryOf(lyr) };
}
