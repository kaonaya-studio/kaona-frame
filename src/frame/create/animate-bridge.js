// pont entre Frame et le studio Animate, qui tourne dans un cadre d'une
// AUTRE origine (`kaona-create://localhost` ou `http://kaona-create.localhost`, voir
// `src-tauri/src/create_protocol.rs`). Le studio ne lit ni la page de Frame ni ses objets, et ses
// appels IPC n'aboutissent pas (sous Windows il a pourtant son propre `__TAURI_INTERNALS__` : voir
// `create_protocol.rs`). Tout passe par ce pont :
//
// 1. Le studio envoie `hello` à `window.parent` (seul message accepté sur `window`), une fois.
// 2. Frame vérifie `event.source` (le cadre du studio) et `event.origin` (l'origine attendue), puis
//    répond `init` à cette origine avec un `MessagePort` transféré : tout le reste passe par ce port,
//    qu'aucune autre fenêtre ne peut atteindre.
// 3. Chaque message du studio est vérifié ici : type dans une liste fermée, forme et tailles. Rien
//    d'autre n'est exécuté. Le studio ne donne jamais un chemin de son choix : il ne peut écrire que
//    dans le fichier que l'utilisateur vient de choisir dans le dialogue natif, une fois.
//
// Ce module est pur (pas de DOM au chargement) : `scripts/check.mjs` en teste les validateurs.

export const BRIDGE_TAG = 'kaona-animate/1';

/** Schéma et hôte du protocole du studio (`create_protocol::SCHEME`). */
export const STUDIO_SCHEME = 'kaona-create';

/** Préférences de Frame recopiées dans le stockage du studio (son origine a le sien). */
export const SHARED_PREF_KEYS = Object.freeze(['kaona:locale', 'kaona:sons', 'kaona:sons:off']);

/**
 * Données du studio écrites par la 2.4 dans le stockage de FRAME (même origine à l'époque) :
 * recopiées une fois vers l'origine du studio, puis effacées du `localStorage` de Frame.
 * Jamais `kaona-create:account-session-v1` (session de compte, retirée en 1.11).
 */
export const MIGRATED_LOCAL_KEYS = Object.freeze([
    'empty-headed-project-v1',
    'empty-headed-project-v1:updatedAt',
    'empty-headed-doc-v1',
    'empty-headed-brouillons-v1',
    'kaona:favEffects:v1',
    'kaona:userRecipes:v1',
    'kaona:favFonts:v1',
    'kaona:create:midi-map-v1',
    'kaona:theme',
]);

/** Bases IndexedDB du studio à recopier : nom → magasin et `keyPath` (null : clés hors ligne). */
export const MIGRATED_IDB = Object.freeze({
    'kaona-create-autosave-v1': Object.freeze({ store: 'kv', keyPath: null }),
    'kaona-create-fonts-v1': Object.freeze({ store: 'fonts', keyPath: 'familyLower' }),
});

export const LIMITS = Object.freeze({
    name: 255,
    title: 200,
    filters: 8,
    filterName: 64,
    extensions: 16,
    extension: 16,
    chunkBytes: 64 * 1024 * 1024,
    streamBytes: 4 * 1024 * 1024 * 1024,
    downloadBytes: 2 * 1024 * 1024 * 1024,
    openStreams: 4,
    pendingSaves: 4,
});

/**
 * URL d'entrée du studio.
 * - Tauri : protocole dédié (forme Windows `http://<schéma>.localhost`, ailleurs `<schéma>://localhost`).
 * - Navigateur (version web, tests) : `override` s'il désigne `http://kaona-create.localhost[:port]`
 *   (les tests servent le studio sur cette autre origine), sinon le même dossier que Frame.
 */
export function studioEntryUrl({ isTauri = false, os = 'windows', override = null } = {}) {
    if (isTauri) {
        return os === 'windows' ? `http://${STUDIO_SCHEME}.localhost/index.html` : `${STUDIO_SCHEME}://localhost/index.html`;
    }
    if (typeof override === 'string' && /^http:\/\/kaona-create\.localhost(:\d{1,5})?\/[A-Za-z0-9/._-]*index\.html$/.test(override)) {
        return override;
    }
    return './create/index.html';
}

/**
 * Origine attendue des messages du cadre, calculée à la main : `new URL('kaona-create://…').origin`
 * vaut `"null"` pour un schéma non spécial, alors que le moteur annonce bien `kaona-create://localhost`.
 */
export function studioOriginOf(entryUrl, base) {
    const m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]+)/i.exec(String(entryUrl));
    if (m) return `${m[1].toLowerCase()}://${m[2].toLowerCase()}`;
    return new URL(entryUrl, base).origin;
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const isStr = (v, max) => typeof v === 'string' && v.length <= max;
const isId = (v) => Number.isSafeInteger(v) && v > 0;

/** Octets reçus (ArrayBuffer ou vue) sous forme de `Uint8Array`, sinon `null`. */
export function asBytes(v) {
    if (v instanceof ArrayBuffer) return new Uint8Array(v);
    if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    return null;
}

/** Nom de fichier proposé : dernier segment, sans caractère de contrôle ni réservé. */
export function cleanFileName(name, fallback = 'kaona-animate') {
    const last = String(name ?? '').split(/[\\/]/).pop() || '';
    const clean = last.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, LIMITS.name);
    return clean || fallback;
}

function cleanFilters(filters) {
    if (filters == null) return null;
    if (!Array.isArray(filters) || filters.length > LIMITS.filters) return undefined;
    const out = [];
    for (const f of filters) {
        if (!isPlainObject(f) || !isStr(f.name ?? '', LIMITS.filterName) || !Array.isArray(f.extensions) || f.extensions.length > LIMITS.extensions) return undefined;
        if (!f.extensions.every((e) => typeof e === 'string' && /^[A-Za-z0-9]{1,16}$/.test(e))) return undefined;
        out.push({ name: String(f.name ?? ''), extensions: f.extensions.map((e) => e.toLowerCase()) });
    }
    return out.length ? out : null;
}

/**
 * Vérifie un message du studio. Renvoie `{ type, id, args }` nettoyé, ou `null` (message ignoré).
 * `id` : présent pour une requête (réponse attendue), absent pour un événement.
 */
export function validateStudioMessage(msg) {
    if (!isPlainObject(msg) || typeof msg.type !== 'string') return null;
    const { type } = msg;
    const id = msg.id === undefined ? null : msg.id;
    const p = msg.payload === undefined ? {} : msg.payload;
    if (!isPlainObject(p)) return null;
    const request = (args) => (isId(id) ? { type, id, args } : null);
    const event = (args = {}) => (id === null ? { type, id: null, args } : null);
    switch (type) {
        case 'ready':
        case 'pointerdown':
            return event();
        case 'migrationDone':
            return typeof p.ok === 'boolean' ? event({ ok: p.ok }) : null;
        case 'chooseSaveFile': {
            if (!isStr(p.suggestedName ?? '', LIMITS.name) || !isStr(p.title ?? '', LIMITS.title)) return null;
            const filters = cleanFilters(p.filters);
            if (filters === undefined) return null;
            return request({ suggestedName: cleanFileName(p.suggestedName, 'kaona-animate.mp4'), title: p.title ? String(p.title) : null, filters });
        }
        case 'openWriteStream':
            return typeof p.path === 'string' && p.path.length > 0 && p.path.length <= 4096 ? request({ path: p.path }) : null;
        case 'writeStreamChunk': {
            const bytes = asBytes(p.bytes);
            if (!isId(p.streamId) || !bytes || bytes.length > LIMITS.chunkBytes) return null;
            if (p.position != null && !(Number.isSafeInteger(p.position) && p.position >= 0)) return null;
            return request({ streamId: p.streamId, bytes, position: p.position ?? null });
        }
        case 'closeWriteStream':
        case 'abortWriteStream':
            return isId(p.streamId) ? request({ streamId: p.streamId }) : null;
        case 'saveDownload': {
            const bytes = asBytes(p.bytes);
            if (!isStr(p.name, LIMITS.name) || !bytes || bytes.length > LIMITS.downloadBytes) return null;
            return request({ name: cleanFileName(p.name), bytes });
        }
        default:
            return null;
    }
}

/** Le message `hello` du studio (seul accepté hors du port). */
export function isHello(data) {
    return isPlainObject(data) && data.tag === BRIDGE_TAG && data.type === 'hello' && typeof data.migrated === 'boolean';
}

/** Écritures en flux du studio : tampon à la taille de la plus grande fin écrite (positions comprises). */
export function createStreamStore() {
    const streams = new Map();
    let next = 1;
    return {
        open(path) {
            if (streams.size >= LIMITS.openStreams) throw new Error('Trop de flux d’écriture ouverts');
            const id = next++;
            streams.set(id, { path, chunks: [], end: 0 });
            return id;
        },
        write(id, bytes, position) {
            const s = streams.get(id);
            if (!s) throw new Error('Flux d’écriture inconnu');
            const pos = position ?? s.end;
            const end = pos + bytes.length;
            if (end > LIMITS.streamBytes) throw new Error('Fichier trop volumineux');
            s.chunks.push({ bytes: bytes.slice(), position: pos });
            s.end = Math.max(s.end, end);
            return true;
        },
        /** Retire le flux et renvoie `{ path, data }` : `data` fait `end` octets, les trous restent à zéro. */
        close(id) {
            const s = streams.get(id);
            streams.delete(id);
            if (!s) return null;
            const data = new Uint8Array(s.end);
            for (const c of s.chunks) data.set(c.bytes, c.position);
            return { path: s.path, data };
        },
        abort(id) {
            return streams.delete(id);
        },
        get size() {
            return streams.size;
        },
    };
}
