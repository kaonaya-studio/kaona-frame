// Onglet Animate de Kaona Frame : le studio complet de l'ex-Kaona Create (calques à gauche, pile
// d'effets à droite, timeline multipiste, audio, export), dans un cadre isolé.
//
// - Le studio (React + Tailwind, dossier `create/`) est construit dans `public/create/`. Sous Tauri,
//   il est servi par le protocole `kaona-create` (src-tauri/src/create_protocol.rs) : une AUTRE
//   origine que Frame. Le cadre ne peut donc lire ni la page de Frame, ni son
//   IPC, ni la clé d'invocation de Tauri. Il ne parle à Frame que par le pont `animate-bridge.js` :
//   un `MessagePort` dont chaque message est vérifié (liste fermée, formes, tailles).
// - Un seul cadre pour toute la session : il est posé au-dessus de la zone de l'onglet quand
//   Animate est affiché, et seulement masqué sinon. Frame reconstruit souvent son interface :
//   le projet en cours, la lecture et les ressources WebGL survivent aux changements d'onglet.
// - Ce module ne touche jamais `contentWindow` ni `contentDocument` du cadre, sauf pour lui poster
//   le message `init` (avec le port) en réponse à son `hello`.

import {
    BRIDGE_TAG,
    MIGRATED_IDB,
    MIGRATED_LOCAL_KEYS,
    SHARED_PREF_KEYS,
    LIMITS,
    createStreamStore,
    isHello,
    studioEntryUrl,
    studioOriginOf,
    validateStudioMessage,
} from './animate-bridge.js';

export const CREATE_ENTRY = './create/index.html';

/**
 * Jetons du bac à sable. Le cadre est d'une autre origine que Frame
 * (`kaona-create`) : `allow-same-origin` lui laisse SA propre origine (stockage des projets,
 * workers, modules), jamais celle de Frame. Sans ce jeton, l'origine opaque n'aurait ni
 * `localStorage` ni IndexedDB, ni workers de module.
 * - `allow-forms` : formulaires des réglages et du signalement de bug ;
 * - `allow-modals` : `window.confirm` de la bibliothèque de projets ;
 * - `allow-downloads` : liens `download` que le pont n'intercepte pas.
 * Jamais `allow-top-navigation*` ni `allow-popups*` : le studio ne peut ni faire naviguer la
 * fenêtre de Frame, ni ouvrir une fenêtre (où sa propre origine serait le cadre principal).
 */
export const STUDIO_SANDBOX = Object.freeze([
    'allow-scripts',
    'allow-same-origin',
    'allow-forms',
    'allow-modals',
    'allow-downloads',
]);

/** Fonctions accordées au cadre (`allow`). Pas de `clipboard-read` : le studio n'écrit que dans le presse-papiers. */
// `midi` : correspondances MIDI du studio ; `focus-without-user-activation` : le studio place lui-même le
// focus (galerie, champs), ce qu'un cadre d'une autre origine ne peut plus faire sans ce jeton.
export const STUDIO_ALLOW = 'camera; microphone; display-capture; fullscreen; clipboard-write; autoplay; midi; focus-without-user-activation';

let frameEl = null;
let observer = null;
let currentHost = null;
let hostOptions = {};
// Galerie de modèles à chaque arrivée sur l'onglet Animate (pas à chaque reconstruction de
// l'interface de Frame, qui retire puis remonte le cadre dans la même tâche).
let shownOnce = false;
let away = false;
let templateRequest = false;

// Pont : port vers le studio, état et écritures en cours.
let port = null;
let studioReady = false;
let studioOrigin = '';
let visibleWanted = true;
let lastPrefs = '';
let lastGuards = '';
let guardsObserver = null;
let soundsWrapped = false;
let streams = createStreamStore();
/** Chemins choisis par l'utilisateur dans le dialogue natif, chacun utilisable une fois. */
const pendingSaves = new Set();

function isTauriHost() {
    return hostOptions.platform?.kind === 'tauri';
}

/** URL du studio pour cette session (voir `studioEntryUrl`). */
export function currentStudioEntry() {
    const override = !isTauriHost() && typeof window !== 'undefined' ? window.__KAONA_ANIMATE_ENTRY__ : null;
    return studioEntryUrl({ isTauri: isTauriHost(), os: hostOptions.os || 'windows', override });
}

function post(type, payload = {}, transfer = []) {
    if (!port) return false;
    try {
        port.postMessage({ type, payload }, transfer);
        return true;
    } catch (err) {
        console.error('[Kaona Frame] Message vers le studio impossible :', err);
        return false;
    }
}

function readGuards() {
    const html = document.documentElement;
    return {
        calm: html.classList.contains('kaona-calm'),
        lite: html.classList.contains('kaona-lite'),
        perf: html.getAttribute('data-perf') === 'low' ? 'low' : null,
    };
}

function readPrefs() {
    const out = {};
    for (const key of SHARED_PREF_KEYS) {
        try { out[key] = localStorage.getItem(key); } catch { out[key] = null; }
    }
    return out;
}

/** Recopie dans le studio les garde-fous et les préférences partagées, s'ils ont changé. */
function syncToStudio() {
    if (!port) return;
    const guards = readGuards();
    const g = JSON.stringify(guards);
    if (g !== lastGuards) {
        lastGuards = g;
        post('guards', guards);
    }
    const prefs = readPrefs();
    const p = JSON.stringify(prefs);
    if (p !== lastPrefs) {
        lastPrefs = p;
        post('prefs', prefs);
    }
}

/** Réglages des sons changés dans Frame (préférences, console) : suivis tout de suite par le studio. */
function wrapSounds() {
    const sons = globalThis.KaonaSons;
    if (soundsWrapped || !sons) return;
    soundsWrapped = true;
    for (const name of ['couper', 'couperGroupe']) {
        const fn = sons[name];
        if (typeof fn !== 'function') continue;
        sons[name] = function wrapped(...args) {
            const r = fn.apply(this, args);
            queueMicrotask(syncToStudio);
            return r;
        };
    }
}

function watchGuards() {
    if (guardsObserver || typeof MutationObserver === 'undefined') return;
    guardsObserver = new MutationObserver(syncToStudio);
    guardsObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-perf', 'lang'] });
    window.addEventListener('storage', (e) => {
        if (e.key === null || SHARED_PREF_KEYS.includes(e.key)) syncToStudio();
    });
}

/** Données du studio laissées par la 2.4 dans le stockage de Frame (même origine à l'époque). */
async function collectLegacyStudioData() {
    const local = {};
    for (const key of MIGRATED_LOCAL_KEYS) {
        try {
            const v = localStorage.getItem(key);
            if (v !== null) local[key] = v;
        } catch { /* stockage indisponible */ }
    }
    const idb = {};
    try {
        const existing = typeof indexedDB?.databases === 'function' ? await indexedDB.databases() : [];
        const names = new Set(existing.map((d) => d.name));
        for (const [name, spec] of Object.entries(MIGRATED_IDB)) {
            if (!names.has(name)) continue;
            const rows = await new Promise((resolve) => {
                const req = indexedDB.open(name);
                req.onerror = () => resolve(null);
                req.onsuccess = () => {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(spec.store)) { db.close(); resolve(null); return; }
                    const tx = db.transaction(spec.store, 'readonly');
                    const store = tx.objectStore(spec.store);
                    const keysReq = store.getAllKeys();
                    const valsReq = store.getAll();
                    tx.oncomplete = () => { db.close(); resolve(keysReq.result.map((k, i) => [k, valsReq.result[i]])); };
                    tx.onerror = () => { db.close(); resolve(null); };
                };
            });
            if (rows?.length) idb[name] = rows;
        }
    } catch (err) {
        console.warn('[Kaona Frame] Lecture des anciens projets Animate impossible :', err);
    }
    return Object.keys(local).length || Object.keys(idb).length ? { local, idb } : null;
}

/** Le studio a recopié les anciennes données : on les retire du `localStorage` de Frame. */
function forgetLegacyLocalKeys() {
    for (const key of MIGRATED_LOCAL_KEYS) {
        try { localStorage.removeItem(key); } catch { /* rien */ }
    }
}

function electronPlatform() {
    const os = hostOptions.os || 'windows';
    return os === 'macos' ? 'darwin' : (os === 'linux' ? 'linux' : 'win32');
}

async function pickSavePath({ suggestedName, title, filters }) {
    const platform = hostOptions.platform;
    if (!platform?.pickSaveFilePath) return null;
    const ext = String(suggestedName).split('.').pop().toLowerCase();
    return platform.pickSaveFilePath({
        title: title || 'Enregistrer sous…',
        defaultPath: suggestedName,
        filters: filters || [{ name: `.${ext}`, extensions: [ext] }],
    });
}

function rememberSave(path) {
    pendingSaves.add(path);
    while (pendingSaves.size > LIMITS.pendingSaves) pendingSaves.delete(pendingSaves.values().next().value);
}

/** Requêtes du studio, déjà validées par `validateStudioMessage`. */
const handlers = {
    async chooseSaveFile({ suggestedName, title, filters }) {
        const path = await pickSavePath({ suggestedName, title, filters });
        if (!path) return null;
        rememberSave(path);
        return { canceled: false, path, filePath: path };
    },
    async openWriteStream({ path }) {
        // Seulement le fichier que l'utilisateur vient de choisir, une seule fois.
        if (!pendingSaves.delete(path)) throw new Error('Destination non choisie dans le dialogue');
        if (!hostOptions.platform?.writeBinaryFileRaw) throw new Error('Écriture indisponible');
        return streams.open(path);
    },
    async writeStreamChunk({ streamId, bytes, position }) {
        return streams.write(streamId, bytes, position);
    },
    async closeWriteStream({ streamId }) {
        const done = streams.close(streamId);
        if (!done) return false;
        await hostOptions.platform.writeBinaryFileRaw(done.path, done.data);
        return true;
    },
    async abortWriteStream({ streamId }) {
        return streams.abort(streamId);
    },
    async saveDownload({ name, bytes }) {
        const { platform, showToast = () => {}, t = (k) => k } = hostOptions;
        if (platform?.pickSaveFilePath && platform?.writeBinaryFileRaw) {
            const path = await pickSavePath({ suggestedName: name });
            if (!path) return null;
            await platform.writeBinaryFileRaw(path, bytes);
            showToast(t('motion.exported', { path }));
            return path;
        }
        // Web : téléchargement classique depuis la page hôte.
        const url = URL.createObjectURL(new Blob([bytes]));
        const a = Object.assign(document.createElement('a'), { href: url, download: name });
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        return name;
    },
};

function onPortMessage(event) {
    const msg = validateStudioMessage(event.data);
    if (!msg) {
        console.warn('[Kaona Frame] Message du studio refusé :', event.data?.type);
        return;
    }
    if (msg.id === null) {
        if (msg.type === 'ready') studioReady = true;
        else if (msg.type === 'pointerdown') {
            try { hostOptions.onStudioPointerDown?.(); } catch { /* menus déjà fermés */ }
        } else if (msg.type === 'migrationDone' && msg.args.ok) forgetLegacyLocalKeys();
        return;
    }
    const reply = (ok, value) => {
        try { port?.postMessage({ type: 'reply', id: msg.id, ok, value }); } catch { /* port fermé */ }
    };
    Promise.resolve()
        .then(() => handlers[msg.type](msg.args))
        .then((value) => reply(true, value ?? null), (err) => reply(false, String(err?.message || err)));
}

/** `hello` du studio : on vérifie d'où il vient, puis on lui transfère un port neuf. */
async function onWindowMessage(event) {
    if (!frameEl || event.source !== frameEl.contentWindow || event.origin !== studioOrigin || !isHello(event.data)) return;
    const target = event.source;
    const migration = event.data.migrated ? null : await collectLegacyStudioData();
    // Studio rechargé : l'ancien port et ses écritures en cours sont abandonnés.
    try { port?.close(); } catch { /* rien */ }
    streams = createStreamStore();
    studioReady = false;
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = onPortMessage;
    lastGuards = JSON.stringify(readGuards());
    lastPrefs = JSON.stringify(readPrefs());
    const config = {
        isDesktop: Boolean(hostOptions.platform?.writeBinaryFileRaw),
        platform: electronPlatform(),
        version: String(hostOptions.version || ''),
        guards: readGuards(),
        prefs: readPrefs(),
        visible: visibleWanted,
        templates: templateRequest,
        migration,
    };
    templateRequest = false;
    // `target` est la fenêtre du cadre, vérifiée ci-dessus. `targetOrigin` exact pour http(s) ; pour
    // `kaona-create://localhost` (macOS, Linux), une origine de schéma non spécial est opaque selon la
    // norme et le message ne serait jamais livré.
    target.postMessage({ tag: BRIDGE_TAG, type: 'init', config }, /^https?:\/\//.test(studioOrigin) ? studioOrigin : '*', [channel.port2]);
}

/**
 * Fichiers déposés sur la fenêtre de Frame pendant qu'Animate est affiché (sous Tauri, le dépôt
 * natif n'atteint pas la page) : envoyés au studio, qui les rejoue comme un dépôt (son routeur range
 * médias, LUT, sous-titres, polices et projets). `items` = `[{ name, mime, bytes }]`.
 * Renvoie `false` si le studio n'est pas encore prêt.
 */
export function forwardFilesToStudio(items) {
    if (!port || !studioReady) return false;
    const files = [];
    for (const it of items || []) {
        if (!it?.bytes) continue;
        const bytes = it.bytes instanceof Uint8Array ? it.bytes : new Uint8Array(it.bytes);
        files.push({ name: String(it.name || 'fichier').slice(0, LIMITS.name), mime: String(it.mime || '').slice(0, 128), bytes });
    }
    if (!files.length) return true;
    return post('drop', { files });
}

/** Met en pause (ou relance) la boucle d'animation du studio : voir create/public/frame-embed.js. */
function setStudioVisible(visible) {
    visibleWanted = visible;
    post('visible', { visible });
}

/** Ouvre la galerie de modèles du studio, ou la met en attente s'il n'est pas encore relié. */
function requestTemplateGallery() {
    if (post('showTemplates')) return;
    templateRequest = true;
}

function placeFrame() {
    if (!frameEl || !currentHost) return;
    const r = currentHost.getBoundingClientRect();
    Object.assign(frameEl.style, {
        left: `${Math.round(r.left)}px`,
        top: `${Math.round(r.top)}px`,
        width: `${Math.round(r.width)}px`,
        height: `${Math.round(r.height)}px`,
    });
}

function ensureFrame() {
    if (frameEl && frameEl.isConnected) return frameEl;
    const entry = currentStudioEntry();
    studioOrigin = studioOriginOf(entry, window.location.href);
    window.addEventListener('message', onWindowMessage);
    watchGuards();
    wrapSounds();
    frameEl = document.createElement('iframe');
    frameEl.id = 'kaona-motion-studio';
    frameEl.className = 'frame-create-studio';
    frameEl.title = 'Animate';
    // Le bac à sable ne s'applique qu'à la navigation suivante : posé avant `src` et l'insertion.
    frameEl.setAttribute('sandbox', STUDIO_SANDBOX.join(' '));
    // Caméra, micro et capture d'écran : calques « Live Source » et réactivité au son du studio.
    frameEl.allow = STUDIO_ALLOW;
    frameEl.setAttribute('allowfullscreen', '');
    frameEl.referrerPolicy = 'origin';
    frameEl.src = entry;
    document.body.appendChild(frameEl);
    window.addEventListener('resize', placeFrame);
    return frameEl;
}

/**
 * Affiche le studio au-dessus de `host` (la zone de l'onglet). Renvoie la fonction de retrait,
 * qui masque le cadre sans le détruire.
 */
export function mountWorkspace(host, options = {}) {
    hostOptions = { ...hostOptions, ...options };
    currentHost = host;
    host.classList.add('frame-create-host');
    host.innerHTML = '';
    const el = ensureFrame();
    // Vraie arrivée sur l'onglet (première fois, ou retour après l'avoir quitté) : galerie.
    if (!shownOnce || away) requestTemplateGallery();
    shownOnce = true;
    away = false;
    el.hidden = false;
    setStudioVisible(true);
    // Langue ou sons changés pendant qu'Animate était caché.
    syncToStudio();
    placeFrame();
    observer?.disconnect();
    if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(placeFrame);
        observer.observe(host);
    }
    // Le studio prend le focus clavier (raccourcis de la timeline).
    requestAnimationFrame(() => { placeFrame(); el.focus(); });
    return () => {
        observer?.disconnect();
        observer = null;
        if (currentHost === host) currentHost = null;
        if (frameEl) frameEl.hidden = true;
        setStudioVisible(false);
        // Frame remonte le cadre dans la même tâche quand il ne fait que reconstruire son
        // interface (onglet inchangé) : seul un cadre encore masqué ensuite signifie un départ.
        setTimeout(() => {
            if (frameEl?.hidden && !currentHost) away = true;
        }, 0);
    };
}
