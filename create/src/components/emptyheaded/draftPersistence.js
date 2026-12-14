// Persistance illimitée IndexedDB + Points de Restauration Automatiques Anti-Crash (Chantier #1 — Kaona Create v1.11.0).
//
// Remplace la limite stricte ~5 Mo de `localStorage` (qui faisait échouer silencieusement
// la sauvegarde dès qu'un projet contenait plusieurs LUTs 3D .cube, masques Roto Bézier,
// suivis de mouvement ou des centaines de sous-titres) par :
//   1. Un stockage IndexedDB asynchrone sans plafond de 5 Mo (`kaona-create-autosave-v1`) ;
//   2. Un miroir `localStorage` opportuniste uniquement lorsque le JSON fait < 1,4 Mo (démarrage synchrone instantané) ;
//   3. Une rotation automatique des 5 derniers Points de Restauration horodatés (`MAX_RECOVERY_SNAPSHOTS = 5`)
//      permettant de revenir en 1 clic à un état sain après une fausse manipulation, un plantage pilote GPU ou une coupure de courant ;
//   4. Un repli mémoire automatique (`memoryKv`) pour les environnements sans IndexedDB (tests Node/TSX, navigation privée stricte).

export const AUTOSAVE_DB_NAME = 'kaona-create-autosave-v1';
export const AUTOSAVE_DB_VERSION = 1;
export const AUTOSAVE_STORE_NAME = 'kv';
export const WORKING_DRAFT_KEY = 'working_draft_v1';
export const RECOVERY_SNAPSHOTS_KEY = 'recovery_snapshots_v1';
export const LEGACY_STORAGE_KEY = 'empty-headed-project-v1';
export const LEGACY_STORAGE_AT_KEY = 'empty-headed-project-v1:updatedAt';

export const MAX_LOCALSTORAGE_MIRROR_BYTES = 1_400_000;
export const MAX_RECOVERY_SNAPSHOTS = 5;
export const DEFAULT_SNAPSHOT_INTERVAL_MS = 90_000;

const memoryKv = new Map();
let dbPromise = null;
let lastSavedHash = '';
let lastSnapshotAtMs = 0;
let lastSnapshotHash = '';

function hasIndexedDB() {
    try {
        return typeof indexedDB !== 'undefined' && indexedDB !== null;
    } catch {
        return false;
    }
}

function openAutosaveDb() {
    if (!hasIndexedDB()) return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
        try {
            const req = indexedDB.open(AUTOSAVE_DB_NAME, AUTOSAVE_DB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(AUTOSAVE_STORE_NAME)) {
                    db.createObjectStore(AUTOSAVE_STORE_NAME);
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => {
                dbPromise = null;
                resolve(null);
            };
            req.onblocked = () => {
                dbPromise = null;
                resolve(null);
            };
        } catch {
            dbPromise = null;
            resolve(null);
        }
    });
    return dbPromise;
}

async function kvGet(key) {
    const db = await openAutosaveDb();
    if (!db) {
        return memoryKv.has(key) ? memoryKv.get(key) : null;
    }
    return new Promise((resolve) => {
        try {
            const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readonly');
            const req = tx.objectStore(AUTOSAVE_STORE_NAME).get(key);
            req.onsuccess = () => resolve(req.result ?? null);
            req.onerror = () => resolve(memoryKv.get(key) ?? null);
        } catch {
            resolve(memoryKv.get(key) ?? null);
        }
    });
}

async function kvSet(key, value) {
    memoryKv.set(key, value);
    const db = await openAutosaveDb();
    if (!db) return true;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readwrite');
            tx.objectStore(AUTOSAVE_STORE_NAME).put(value, key);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
            tx.onabort = () => resolve(false);
        } catch {
            resolve(false);
        }
    });
}

function quickStringHash(str) {
    let h1 = 2166136261 >>> 0;
    let h2 = 374761393 >>> 0;
    const len = str.length;
    for (let i = 0; i < len; i++) {
        const c = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
        h2 = Math.imul(h2 ^ (c + (i & 255)), 2246822519) >>> 0;
    }
    return `${len}:${h1.toString(16)}:${h2.toString(16)}`;
}

function cloneProjectData(project) {
    if (!project || typeof project !== 'object') return null;
    try {
        return JSON.parse(JSON.stringify(project));
    } catch {
        return null;
    }
}

/**
 * Enregistre le brouillon de travail dans IndexedDB (sans limite de 5 Mo),
 * met à jour le miroir `localStorage` si le JSON reste léger (< 1,4 Mo),
 * et crée automatiquement un Point de Restauration horodaté toutes les `minSnapshotIntervalMs`
 * (ou immédiatement si `forceSnapshot: true`).
 */
export async function saveDraftToStore(project, {
    name = '',
    docId = null,
    forceSnapshot = false,
    reason = 'auto',
    minSnapshotIntervalMs = DEFAULT_SNAPSHOT_INTERVAL_MS,
    nowMs = Date.now(),
} = {}) {
    if (!project || typeof project !== 'object') {
        return { ok: false, snapshotCreated: false, sizeBytes: 0 };
    }

    let serialized = '';
    try {
        serialized = JSON.stringify(project);
    } catch {
        return { ok: false, snapshotCreated: false, sizeBytes: 0 };
    }

    const sizeBytes = serialized.length;
    const hash = quickStringHash(serialized);

    // Miroir localStorage opportuniste pour les projets légers (chargement synchrone à froid)
    if (typeof localStorage !== 'undefined') {
        try {
            if (sizeBytes <= MAX_LOCALSTORAGE_MIRROR_BYTES) {
                localStorage.setItem(LEGACY_STORAGE_KEY, serialized);
                localStorage.setItem(LEGACY_STORAGE_AT_KEY, String(nowMs));
            } else {
                // Évite de laisser un très vieux JSON périmé prendre le dessus sur IndexedDB
                localStorage.setItem(LEGACY_STORAGE_AT_KEY, '0');
            }
        } catch {
            // Quota localStorage atteint : ignoré proprement car IndexedDB prend le relais
        }
    }

    const cloned = JSON.parse(serialized);
    let savedOk = true;
    if (hash !== lastSavedHash) {
        savedOk = await kvSet(WORKING_DRAFT_KEY, {
            updatedAtMs: nowMs,
            updatedAt: new Date(nowMs).toISOString(),
            docId: docId || null,
            name: String(name || '').slice(0, 120),
            sizeBytes,
            hash,
            project: cloned,
        });
        if (savedOk) lastSavedHash = hash;
    }

    let snapshotCreated = false;
    const elapsedSinceSnap = nowMs - lastSnapshotAtMs;
    const shouldSnap = forceSnapshot
        ? hash !== lastSnapshotHash || reason === 'manual'
        : (hash !== lastSnapshotHash && (lastSnapshotAtMs === 0 || elapsedSinceSnap >= Math.max(0, Number(minSnapshotIntervalMs) || 0)));

    if (shouldSnap) {
        const existingRaw = await kvGet(RECOVERY_SNAPSHOTS_KEY);
        const existing = Array.isArray(existingRaw) ? existingRaw : [];
        const snapEntry = {
            id: `rec-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
            savedAtMs: nowMs,
            savedAt: new Date(nowMs).toISOString(),
            reason: String(reason || 'auto'),
            name: String(name || '').trim().slice(0, 120),
            docId: docId || null,
            layersCount: Array.isArray(cloned.layers) ? cloned.layers.length : 0,
            effectsCount: Array.isArray(cloned.effects) ? cloned.effects.length : 0,
            audioTracksCount: Array.isArray(cloned.audioTracks) ? cloned.audioTracks.length : 0,
            loop: Number(cloned.loop) || 0,
            sizeBytes,
            hash,
            project: cloned,
        };
        const deduped = existing.filter((s) => s && s.hash !== hash);
        const nextList = [snapEntry, ...deduped].slice(0, MAX_RECOVERY_SNAPSHOTS);
        await kvSet(RECOVERY_SNAPSHOTS_KEY, nextList);
        lastSnapshotAtMs = nowMs;
        lastSnapshotHash = hash;
        snapshotCreated = true;
    }

    return { ok: savedOk, snapshotCreated, sizeBytes, hash };
}

/**
 * Charge le brouillon le plus récent depuis IndexedDB (ou repli `localStorage`).
 * Retourne `{ project, updatedAtMs, sizeBytes, source }` ou `null`.
 */
export async function loadDraftFromStore() {
    const idbEntry = await kvGet(WORKING_DRAFT_KEY);
    let lsProject = null;
    let lsAtMs = 0;

    if (typeof localStorage !== 'undefined') {
        try {
            const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
            if (raw) {
                lsProject = JSON.parse(raw);
                lsAtMs = Number(localStorage.getItem(LEGACY_STORAGE_AT_KEY) || 0) || 0;
            }
        } catch {
            lsProject = null;
        }
    }

    if (idbEntry && idbEntry.project && typeof idbEntry.project === 'object') {
        const idbAt = Number(idbEntry.updatedAtMs) || 0;
        if (!lsProject || idbAt >= lsAtMs) {
            return {
                project: cloneProjectData(idbEntry.project),
                updatedAtMs: idbAt,
                name: idbEntry.name || '',
                docId: idbEntry.docId || null,
                sizeBytes: Number(idbEntry.sizeBytes) || 0,
                source: 'indexeddb',
            };
        }
    }

    if (lsProject && typeof lsProject === 'object') {
        return {
            project: lsProject,
            updatedAtMs: lsAtMs,
            name: '',
            docId: null,
            sizeBytes: 0,
            source: 'localstorage',
        };
    }

    return null;
}

/**
 * Retourne les métadonnées des 5 derniers Points de Restauration (sans cloner inutilement le gros `project`).
 */
export async function listDraftRecoverySnapshots() {
    const raw = await kvGet(RECOVERY_SNAPSHOTS_KEY);
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((s) => s && s.id && s.project)
        .slice(0, MAX_RECOVERY_SNAPSHOTS)
        .map((s) => ({
            id: s.id,
            savedAtMs: Number(s.savedAtMs) || 0,
            savedAt: s.savedAt || '',
            reason: s.reason || 'auto',
            name: s.name || '',
            docId: s.docId || null,
            layersCount: Number(s.layersCount) || 0,
            effectsCount: Number(s.effectsCount) || 0,
            audioTracksCount: Number(s.audioTracksCount) || 0,
            loop: Number(s.loop) || 0,
            sizeBytes: Number(s.sizeBytes) || 0,
        }));
}

/**
 * Récupère le projet complet d'un Point de Restauration par son `snapshotId`.
 */
export async function restoreDraftRecoverySnapshot(snapshotId) {
    if (!snapshotId) return null;
    const raw = await kvGet(RECOVERY_SNAPSHOTS_KEY);
    if (!Array.isArray(raw)) return null;
    const found = raw.find((s) => s && s.id === snapshotId);
    if (!found || !found.project) return null;
    return {
        ...found,
        project: cloneProjectData(found.project),
    };
}

/**
 * Purge les Points de Restauration locaux.
 */
export async function clearDraftRecoverySnapshots() {
    lastSnapshotAtMs = 0;
    lastSnapshotHash = '';
    await kvSet(RECOVERY_SNAPSHOTS_KEY, []);
    return true;
}

/**
 * Réinitialise l'état interne en mémoire (utile pour les suites de tests unitaires).
 */
export function resetDraftPersistenceMemoryForTests() {
    memoryKv.clear();
    lastSavedHash = '';
    lastSnapshotAtMs = 0;
    lastSnapshotHash = '';
}
