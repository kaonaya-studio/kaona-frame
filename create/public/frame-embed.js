// Kaona Frame : pont entre l'onglet Animate (ce studio, ex-Kaona Create) et l'application hôte.
//
// dans Frame, ce studio est servi depuis une AUTRE origine que Frame
// (protocole `kaona-create`, voir src-tauri/src/create_protocol.rs). Il ne peut plus lire la page
// de Frame ni son IPC : il ne lui parle que par messages.
//
// 1. Ce script classique s'exécute avant le studio et envoie `hello` à la fenêtre parente.
// 2. Frame répond `init` avec un `MessagePort` : il n'est accepté que de `window.parent`, depuis
//    l'origine de la page qui nous encadre (`location.ancestorOrigins`, à défaut le référent).
//    La CSP du studio (`frame-ancestors`) n'autorise que les origines de Frame.
// 3. Avant que le studio démarre (`window.__kaonaFrameReady`, attendu par `src/main.jsx`) : les
//    anciennes données de la 2.4 sont recopiées une fois dans le stockage de cette origine, les
//    préférences de Frame (langue, sons) et ses garde-fous sont appliqués, et l'ancien pont Electron
//    `window.kaonaCreateDesktop` est remplacé par un pont asynchrone limité (dialogue
//    d'enregistrement, écriture du fichier choisi, téléchargements).
//
// Ouverte seule dans un navigateur, la page garde son fonctionnement web.
(function () {
    var TAG = 'kaona-animate/1';
    var MIGRATED_KEY = 'kaona-animate:migrated-v1';
    var PREF_KEYS = ['kaona:locale', 'kaona:sons', 'kaona:sons:off'];
    // Mêmes listes que src/frame/create/animate-bridge.js (côté Frame).
    var MIGRATED_LOCAL_KEYS = [
        'empty-headed-project-v1', 'empty-headed-project-v1:updatedAt', 'empty-headed-doc-v1',
        'empty-headed-brouillons-v1', 'kaona:favEffects:v1', 'kaona:userRecipes:v1', 'kaona:favFonts:v1',
        'kaona:create:midi-map-v1', 'kaona:theme',
    ];
    var MIGRATED_IDB = {
        'kaona-create-autosave-v1': { store: 'kv', keyPath: null },
        'kaona-create-fonts-v1': { store: 'fonts', keyPath: 'familyLower' },
    };
    var MAX_PREF = 16384;
    var MAX_LOCAL = 8 * 1024 * 1024;

    function isObj(v) { return v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype; }
    function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function storage() { try { return window.localStorage; } catch (e) { return null; } }

    if (window.parent === window) {
        window.__kaonaFrameReady = Promise.resolve(false);
        return;
    }

    var hostOrigin = '';
    try {
        if (location.ancestorOrigins && location.ancestorOrigins.length) hostOrigin = location.ancestorOrigins[0];
        else if (document.referrer) hostOrigin = new URL(document.referrer).origin;
    } catch (e) { hostOrigin = ''; }

    // ---- Garde-fous et préférences recopiés de Frame -------------------------------------------
    function applyGuards(g) {
        if (!isObj(g)) return;
        var html = document.documentElement;
        html.classList.toggle('kaona-calm', g.calm === true);
        html.classList.toggle('kaona-lite', g.lite === true);
        if (g.perf === 'low') html.setAttribute('data-perf', 'low');
        else html.removeAttribute('data-perf');
    }

    /** Écrit les préférences partagées ; `notify` : prévient le kit et l'i18n comme un autre onglet le ferait. */
    function applyPrefs(prefs, notify) {
        var ls = storage();
        if (!ls || !isObj(prefs)) return;
        PREF_KEYS.forEach(function (key) {
            if (!has(prefs, key)) return;
            var v = prefs[key];
            if (v !== null && (typeof v !== 'string' || v.length > MAX_PREF)) return;
            var old = ls.getItem(key);
            if (old === v) return;
            try {
                if (v === null) ls.removeItem(key); else ls.setItem(key, v);
            } catch (e) { return; }
            if (notify) {
                try {
                    window.dispatchEvent(new StorageEvent('storage', { key: key, oldValue: old, newValue: v, storageArea: ls, url: location.href }));
                } catch (e) { /* rien */ }
            }
        });
    }

    // ---- Reprise unique des données de la 2.4 (stockées alors sous l'origine de Frame) ----------
    function idbPut(name, spec, rows) {
        return new Promise(function (resolve) {
            var req;
            try { req = indexedDB.open(name, 1); } catch (e) { resolve(false); return; }
            req.onupgradeneeded = function () {
                var db = req.result;
                if (!db.objectStoreNames.contains(spec.store)) {
                    db.createObjectStore(spec.store, spec.keyPath ? { keyPath: spec.keyPath } : undefined);
                }
            };
            req.onerror = function () { resolve(false); };
            req.onblocked = function () { resolve(false); };
            req.onsuccess = function () {
                var db = req.result;
                if (!db.objectStoreNames.contains(spec.store)) { db.close(); resolve(false); return; }
                var tx = db.transaction(spec.store, 'readwrite');
                var store = tx.objectStore(spec.store);
                rows.forEach(function (row) {
                    if (!Array.isArray(row) || row.length !== 2) return;
                    // `add` : ne remplace jamais une donnée déjà créée sous la nouvelle origine.
                    var r = spec.keyPath ? store.add(row[1]) : store.add(row[1], row[0]);
                    r.onerror = function (ev) { ev.preventDefault(); ev.stopPropagation(); };
                });
                tx.oncomplete = function () { db.close(); resolve(true); };
                tx.onerror = function (ev) { ev.preventDefault(); };
                tx.onabort = function () { db.close(); resolve(false); };
            };
        });
    }

    function migrate(data) {
        var ls = storage();
        if (!ls) return Promise.resolve(false);
        if (ls.getItem(MIGRATED_KEY) === '1') return Promise.resolve(true);
        var jobs = [];
        if (isObj(data)) {
            if (isObj(data.local)) {
                MIGRATED_LOCAL_KEYS.forEach(function (key) {
                    var v = data.local[key];
                    if (typeof v !== 'string' || v.length > MAX_LOCAL || ls.getItem(key) !== null) return;
                    try { ls.setItem(key, v); } catch (e) { /* quota : IndexedDB garde le brouillon */ }
                });
            }
            if (isObj(data.idb) && typeof indexedDB !== 'undefined') {
                Object.keys(MIGRATED_IDB).forEach(function (name) {
                    if (Array.isArray(data.idb[name])) jobs.push(idbPut(name, MIGRATED_IDB[name], data.idb[name]));
                });
            }
        }
        return Promise.all(jobs).then(function (results) {
            var ok = results.every(Boolean);
            if (ok) { try { ls.setItem(MIGRATED_KEY, '1'); } catch (e) { ok = false; } }
            return ok;
        });
    }

    // ---- Pont ----------------------------------------------------------------------------------
    function setup(port, config) {
        var nextId = 1;
        var pending = new Map();
        var templatesPending = config.templates === true;

        function send(type, payload, transfer) {
            port.postMessage({ type: type, payload: payload || {} }, transfer || []);
        }
        function request(type, payload, transfer) {
            return new Promise(function (resolve, reject) {
                var id = nextId++;
                pending.set(id, { resolve: resolve, reject: reject });
                port.postMessage({ type: type, id: id, payload: payload || {} }, transfer || []);
            });
        }
        /** Copie des octets transférée (le tampon du studio n'est jamais détaché). */
        function bytesCopy(value) {
            var b = value instanceof ArrayBuffer ? new Uint8Array(value)
                : (ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : new Uint8Array(0));
            return b.slice();
        }

        // Boucle d'animation en pause quand l'onglet Animate est caché (Develop, Edit…).
        var nativeRaf = window.requestAnimationFrame.bind(window);
        var nativeCancel = window.cancelAnimationFrame.bind(window);
        var paused = config.visible === false;
        var waiting = new Map();
        var nextWaitId = -1;
        window.requestAnimationFrame = function (cb) {
            if (!paused) return nativeRaf(cb);
            var id = nextWaitId--;
            waiting.set(id, cb);
            return id;
        };
        window.cancelAnimationFrame = function (id) {
            if (id < 0) waiting.delete(id);
            else nativeCancel(id);
        };
        function setVisible(visible) {
            paused = !visible;
            if (paused) return;
            var resume = Array.from(waiting.values());
            waiting.clear();
            resume.forEach(function (cb) { nativeRaf(cb); });
        }
        window.__kaonaFrameSetVisible = setVisible;

        // Galerie de modèles : Frame la demande à chaque arrivée sur l'onglet. Si le studio n'était
        // pas encore prêt, la demande attend ici et le studio la relève à son démarrage.
        window.__kaonaFrameTakeTemplateRequest = function () {
            var p = templatesPending;
            templatesPending = false;
            return p;
        };
        function showTemplates() {
            if (typeof window.__kaonaFrameShowTemplates === 'function') window.__kaonaFrameShowTemplates();
            else templatesPending = true;
        }

        // Fichiers déposés sur Frame : rejoués comme un dépôt dans le studio.
        function replayDrop(files) {
            if (!Array.isArray(files)) return;
            var dt = new DataTransfer();
            files.forEach(function (f) {
                if (!isObj(f) || typeof f.name !== 'string' || !(f.bytes instanceof Uint8Array || f.bytes instanceof ArrayBuffer)) return;
                dt.items.add(new File([f.bytes], f.name || 'fichier', { type: typeof f.mime === 'string' ? f.mime : '' }));
            });
            if (!dt.files.length) return;
            window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        }

        port.onmessage = function (event) {
            var m = event.data;
            if (!isObj(m) || typeof m.type !== 'string') return;
            if (m.type === 'reply') {
                var p = pending.get(m.id);
                if (!p) return;
                pending.delete(m.id);
                if (m.ok === true) p.resolve(m.value);
                else p.reject(new Error(typeof m.value === 'string' ? m.value : 'Refusé par Kaona Frame'));
                return;
            }
            var payload = isObj(m.payload) ? m.payload : {};
            if (m.type === 'visible') setVisible(payload.visible !== false);
            else if (m.type === 'showTemplates') showTemplates();
            else if (m.type === 'guards') applyGuards(payload);
            else if (m.type === 'prefs') applyPrefs(payload, true);
            else if (m.type === 'drop') replayDrop(payload.files);
        };

        // Les cadres d'une autre origine n'ont pas droit aux sélecteurs de fichiers du navigateur
        // (SecurityError). Sans eux, le studio passe par `<input type="file">` et, pour l'export,
        // par un fichier en mémoire que Frame enregistre (`saveDownload`).
        ['showSaveFilePicker', 'showOpenFilePicker', 'showDirectoryPicker'].forEach(function (k) {
            try { Object.defineProperty(window, k, { value: undefined, configurable: false }); } catch (e) { /* déjà absent */ }
        });

        var desktop = config.isDesktop === true;
        var api = {
            isDesktop: desktop,
            embedded: true,
            host: 'kaona-frame',
            platform: ['win32', 'darwin', 'linux'].indexOf(config.platform) >= 0 ? config.platform : 'win32',
            version: typeof config.version === 'string' ? config.version.slice(0, 32) : '',
            setExportBusy: function () { return true; },
        };
        // Écriture directe sur le disque : seulement dans l'application (dialogue natif de Frame).
        if (desktop) Object.assign(api, {
            chooseSaveFile: function (opts) {
                var o = opts || {};
                return request('chooseSaveFile', {
                    suggestedName: typeof o.suggestedName === 'string' ? o.suggestedName : 'kaona-animate.mp4',
                    title: typeof o.title === 'string' ? o.title : undefined,
                    filters: Array.isArray(o.filters) ? o.filters : undefined,
                });
            },
            openWriteStream: function (path) {
                return request('openWriteStream', { path: typeof path === 'string' ? path : (path && path.path) });
            },
            writeStreamChunk: function (streamId, bytes, position) {
                var copy = bytesCopy(bytes);
                return request('writeStreamChunk', {
                    streamId: streamId,
                    bytes: copy,
                    position: Number.isSafeInteger(position) && position >= 0 ? position : null,
                }, [copy.buffer]);
            },
            closeWriteStream: function (streamId) { return request('closeWriteStream', { streamId: streamId }); },
            abortWriteStream: function (streamId) { return request('abortWriteStream', { streamId: streamId }); },
        });
        window.kaonaCreateDesktop = Object.freeze(api);

        // Un clic dans le studio ferme les menus de Frame restés ouverts au-dessus.
        document.addEventListener('pointerdown', function () { send('pointerdown'); }, true);

        // Téléchargements (vidéo exportée, archive de projet, sous-titres, .cube…) : le studio crée
        // un lien `download` sur une URL blob ou data. Dans Frame, on passe par le dialogue natif.
        var nativeClick = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
            var href = this.href || '';
            if (this.download && (href.indexOf('blob:') === 0 || href.indexOf('data:') === 0)) {
                var name = this.download;
                fetch(href)
                    .then(function (r) { return r.arrayBuffer(); })
                    .then(function (ab) { return request('saveDownload', { name: String(name), bytes: ab }, [ab]); })
                    .catch(function (err) { console.error('[Kaona Frame] Enregistrement impossible :', err); });
                return undefined;
            }
            return nativeClick.call(this);
        };

        // Studio monté : Frame peut lui envoyer des fichiers.
        var root = document.getElementById('root');
        function announceReady() {
            if (!root || !root.childElementCount) return false;
            send('ready');
            return true;
        }
        if (!announceReady() && root) {
            var mo = new MutationObserver(function () { if (announceReady()) mo.disconnect(); });
            mo.observe(root, { childList: true });
        }

        applyGuards(config.guards);
        applyPrefs(config.prefs, false);
        document.documentElement.setAttribute('data-kaona-embed', 'frame');

        var ls = storage();
        var already = ls && ls.getItem(MIGRATED_KEY) === '1';
        if (already) return Promise.resolve();
        return migrate(config.migration).then(function (ok) {
            send('migrationDone', { ok: ok });
        });
    }

    window.__kaonaFrameReady = new Promise(function (resolve) {
        var done = false;
        // Sans réponse de Frame (page encadrée ailleurs, ou Frame trop ancien) : démarrage web.
        var timer = setTimeout(function () { finish(false); }, 20000);
        function finish(value) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            window.removeEventListener('message', onInit);
            resolve(value);
        }
        function onInit(event) {
            if (event.source !== window.parent) return;
            if (hostOrigin && event.origin !== hostOrigin) return;
            var d = event.data;
            if (!isObj(d) || d.tag !== TAG || d.type !== 'init' || !isObj(d.config) || !event.ports || !event.ports[0]) return;
            hostOrigin = event.origin;
            window.removeEventListener('message', onInit);
            Promise.resolve()
                .then(function () { return setup(event.ports[0], d.config); })
                .catch(function (err) { console.error('[Kaona Frame] Pont Animate :', err); })
                .then(function () { finish(true); });
        }
        window.addEventListener('message', onInit);
        var migrated = false;
        var ls = storage();
        try { migrated = Boolean(ls && ls.getItem(MIGRATED_KEY) === '1'); } catch (e) { migrated = false; }
        // `targetOrigin` exact pour http(s) ; pour `tauri://localhost`, une origine de schéma non spécial est
        // opaque selon la norme et le message ne partirait jamais : '*' (il ne contient qu'un booléen).
        window.parent.postMessage({ tag: TAG, type: 'hello', migrated: migrated }, /^https?:\/\//.test(hostOrigin) ? hostOrigin : '*');
    });
})();
