// Les adresses des services auxquels l'application parle, en un seul endroit. Chacune vient de
// l'environnement du build (variables VITE_*, lues par Vite dans le shell ou dans le fichier local
// `.env.local` ignoré par git) ; aucune n'a de valeur ici. Une adresse absente éteint la fonction :
// les accesseurs répondent '' et l'appelant masque le bouton ou annonce un service non configuré.
// Les tests fournissent leurs propres adresses avec setServices().

const ENV = (typeof import.meta !== 'undefined' && import.meta.env) || {};

/** Origine https (http seulement pour la boucle locale), sans chemin ni barre finale ; '' sinon. */
function cleanOrigin(value) {
    const s = String(value || '').trim();
    if (!s) return '';
    try {
        const u = new URL(s);
        if (u.username || u.password) return '';
        const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
        if (u.protocol === 'https:' || (u.protocol === 'http:' && loopback)) return u.origin;
    } catch { /* pas une adresse */ }
    return '';
}

const fromEnv = () => ({
    // kaona-api : compte Kaona ID, synchronisation, mises à jour.
    api: cleanOrigin(ENV.VITE_KAONA_API),
    // Kaona OS : profils de la suite et relais des rapports de bug.
    os: cleanOrigin(ENV.VITE_KAONA_OS),
    // Le site de Kaona : page d'approbation de la connexion par le navigateur.
    site: cleanOrigin(ENV.VITE_KAONA_SITE),
});

let current = fromEnv();

/** Les adresses en vigueur (un service non configuré vaut ''). */
export const services = () => current;

/** Adresses propres à un test, par-dessus l'environnement ; sans argument : retour à l'environnement. */
export function setServices(partial) {
    if (!partial) { current = fromEnv(); return; }
    const next = { ...current };
    for (const [k, v] of Object.entries(partial)) next[k] = cleanOrigin(v);
    current = next;
}

/** Adresse d'un chemin d'un service, ou '' quand ce service n'est pas configuré. */
export function serviceUrl(name, path = '') {
    const base = current[name];
    return typeof base === 'string' && base ? base + path : '';
}

/** Hôte (sans schéma) d'un service, ou ''. */
export function serviceHost(name) {
    const base = current[name];
    return base ? new URL(base).host : '';
}
