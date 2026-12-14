// Raccourcis de montage de la Timeline du studio Motion.
// Une seule liste pour l'aide-mémoire de la Timeline (bouton « ? ») et la fenêtre des raccourcis.
//
// Les raccourcis marqués `scoped` ne jouent que quand la Timeline est active (pointeur au-dessus,
// ou dernier clic dedans) : ailleurs, A, B et les flèches gardent leur rôle dans le studio
// (barre audio, contournement des effets, déplacement fin du calque).

/** Lignes `{ keys, desc, scoped }` ; `tx(fr, en)` choisit la langue. */
export function timelineShortcutRows(tx) {
    return [
        { keys: 'V / A', desc: tx('Outil Sélection : déplacer et rogner les clips', 'Selection tool: move and trim clips'), scoped: true },
        { keys: 'B / C', desc: tx('Outil Lame : un clic sur un clip le coupe à cet endroit', 'Blade tool: click a clip to cut it there'), scoped: true },
        { keys: 'S / Ctrl+B', desc: tx('Couper à la tête de lecture', 'Split at playhead') },
        { keys: tx('Suppr / Retour arr.', 'Delete / Backspace'), desc: tx('Supprimer le clip ou segment sélectionné', 'Delete the selected clip or segment') },
        { keys: tx('Maj+Suppr', 'Shift+Delete'), desc: tx('Supprimer et refermer le trou (ripple)', 'Ripple delete: remove and close the gap') },
        { keys: tx('Espace', 'Space'), desc: tx('Lecture / pause', 'Play / pause') },
        { keys: 'J / K / L', desc: tx('Lecture arrière (J répété : 2×, 4×, 8×) / arrêt / lecture', 'Play backward (repeat J: 2×, 4×, 8×) / stop / play'), scoped: true },
        { keys: '← / →', desc: tx('Image précédente / suivante (Maj : 1 seconde)', 'Previous / next frame (Shift: 1 second)'), scoped: true },
        { keys: '↑ / ↓', desc: tx('Point de montage précédent / suivant', 'Previous / next edit point'), scoped: true },
        { keys: tx('Début / Fin', 'Home / End'), desc: tx('Début / fin de la boucle', 'Start / end of the loop'), scoped: true },
        { keys: '+ / −', desc: tx('Zoom avant / arrière (aussi Ctrl+= / Ctrl+−)', 'Zoom in / out (also Ctrl+= / Ctrl+−)'), scoped: true },
        { keys: tx('Maj+Z', 'Shift+Z'), desc: tx('Zoom pour voir toute la boucle', 'Zoom to fit the whole loop'), scoped: true },
        { keys: tx('Molette', 'Wheel'), desc: tx('Défiler les pistes (haut / bas)', 'Scroll tracks (up / down)') },
        { keys: tx('Maj+Molette', 'Shift+Wheel'), desc: tx('Défiler dans le temps (trackpad : glisser de côté)', 'Scroll through time (trackpad: swipe sideways)') },
        { keys: tx('Ctrl ou Alt+Molette', 'Ctrl or Alt+Wheel'), desc: tx('Zoom autour du pointeur', 'Zoom around the pointer') },
        { keys: tx('Maj (en glissant)', 'Shift (while dragging)'), desc: tx('Ignorer l’aimant', 'Bypass snapping') },
        { keys: tx('Alt (en glissant)', 'Alt (while dragging)'), desc: tx('Dupliquer le clip', 'Duplicate the clip') },
    ];
}
