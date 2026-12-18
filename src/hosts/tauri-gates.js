// Garde-fous de la plateforme Tauri, sans dépendance à `@tauri-apps/*` (testés par `npm run check`).
//
// Audit de sécurité du 02/12 :
// - Une confirmation d'accès n'est proposée qu'après un geste de l'utilisateur, jamais pour
//   une tâche de fond (écriture XMP automatique) ni avant le premier clic de la session.
// - La confirmation réseau dit si une clé d'API part avec la requête.

/**
 * Une confirmation « Accès à un dossier » peut-elle être proposée ?
 * - `allowPrompt: false` : tâche de fond, jamais de fenêtre ;
 * - `userActivation.hasBeenActive === false` : aucun clic ni touche depuis le lancement (un catalogue
 *   ou un `.lrcat` piégé ne peut pas enchaîner les fenêtres au démarrage). Sans l'API (anciens
 *   WebKitGTK), on garde le comportement d'avant.
 */
export function accessPromptAllowed({ allowPrompt = true, userActivation } = {}) {
    if (!allowPrompt) return false;
    if (userActivation && userActivation.hasBeenActive === false) return false;
    return true;
}

/** Vrai si la requête porte une clé d'API (`x-api-key`), quel que soit le format des en-têtes. */
export function requestSendsApiKey(init) {
    const h = init && init.headers;
    if (!h) return false;
    if (typeof h.has === 'function') return h.has('x-api-key');
    const keys = Array.isArray(h) ? h.map((pair) => pair && pair[0]) : Object.keys(h);
    return keys.some((k) => String(k || '').toLowerCase() === 'x-api-key');
}
