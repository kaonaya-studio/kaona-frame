// Le studio est-il affiché dans l'onglet Motion de Kaona Frame ?
// `create/public/frame-embed.js` pose `data-kaona-embed="frame"` sur <html> avant le démarrage.
export const IS_FRAME_EMBED = typeof document !== 'undefined'
    && document.documentElement.getAttribute('data-kaona-embed') === 'frame';

/** Chemin d'une ressource de `public/` : relatif sous file:// et dans Frame (servi sous /create/). */
export function publicAsset(name) {
    const relative = typeof window !== 'undefined' && (window.location.protocol === 'file:' || IS_FRAME_EMBED);
    return relative ? `./${name}` : `/${name}`;
}
