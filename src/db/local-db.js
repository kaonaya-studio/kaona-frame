// Browser localStorage fallback with the exact same surface as sql-db.js.
//
// Décision existante, documentée ici : la version web n'a pas
// de trousseau. Le jeton de session Kaona (`kaona:session`) et la clé Immich (`kaona:immich_config`)
// y restent en clair dans le `localStorage` de l'origine, et `createImmichClient({ keyInUrl: true })`
// met la clé dans les adresses des aperçus (`filePath`, `previewPath`, `thumbPath`) pour que
// `<img>` puisse les charger. C'est accepté tant que la version web n'est pas publiée sur un
// domaine partagé. Avant toute publication de la version web :
// garder ces secrets en mémoire seulement (ou derrière un serveur), et servir les aperçus Immich par
// un relais qui ajoute `x-api-key` lui-même, comme le protocole `immich:` de l'application de bureau.

import { normalizePhotoRecord } from './photo-record.js';

export function createLocalDb({ storageKey = 'kaona-darkroom:db:v1', storage } = {}) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const now = () => Date.now();
    let data = {
        photos: [],
        folders: [],
        collections: [],
        presets: [],
        settings: {},
    };
    try {
        const raw = store && store.getItem(storageKey);
        if (raw) data = Object.assign(data, JSON.parse(raw));
    } catch { /* start fresh */ }

    const copy = (o) => JSON.parse(JSON.stringify(o));
    const save = () => {
        try { store && store.setItem(storageKey, JSON.stringify(data)); } catch { /* quota */ }
    };

    return {
        kind: 'local',

        photos: {
            async all() {
                return copy(data.photos).map(normalizePhotoRecord).sort((a, b) => (b.capturedAt || 0) - (a.capturedAt || 0));
            },
            async get(id) {
                const found = data.photos.find((p) => p.id === id);
                return found ? normalizePhotoRecord(copy(found)) : null;
            },
            async upsertMany(photos) {
                const byId = new Map(data.photos.map((p) => [p.id, p]));
                const t = now();
                for (const p of photos) {
                    const prev = byId.get(p.id);
                    byId.set(p.id, {
                        rating: 0,
                        flag: 0,
                        colorLabel: 'none',
                        develop: null,
                        history: [],
                        snapshots: [],
                        addedAt: t,
                        ...(prev || {}),
                        ...p,
                        develop: prev?.develop || p.develop || null,
                        history: prev?.history || p.history || [],
                        snapshots: prev?.snapshots || p.snapshots || [],
                        updatedAt: t,
                    });
                }
                data.photos = [...byId.values()];
                save();
            },
            async updateMeta(id, { rating, flag, colorLabel } = {}) {
                const p = data.photos.find((x) => x.id === id);
                if (!p) return;
                if (rating !== undefined) p.rating = rating;
                if (flag !== undefined) p.flag = flag;
                if (colorLabel !== undefined) p.colorLabel = colorLabel;
                p.updatedAt = now();
                save();
            },
            async updateDevelop(id, { develop, history, snapshots } = {}) {
                const p = data.photos.find((x) => x.id === id);
                if (!p) return;
                if (develop !== undefined) p.develop = copy(develop);
                if (history !== undefined) p.history = copy(history);
                if (snapshots !== undefined) p.snapshots = copy(snapshots);
                p.updatedAt = now();
                save();
            },
            async remove(id) {
                data.photos = data.photos.filter((p) => p.id !== id);
                save();
            },
        },

        folders: {
            async list() {
                return copy(data.folders).sort((a, b) => a.name.localeCompare(b.name));
            },
            async upsert({ path, name, photoCount = 0 }) {
                const t = now();
                const existing = data.folders.find((f) => f.path === path);
                if (existing) {
                    existing.lastScanAt = t;
                    existing.photoCount = photoCount;
                } else {
                    data.folders.push({ path, name, addedAt: t, lastScanAt: t, photoCount });
                }
                save();
            },
            async remove(path) {
                data.folders = data.folders.filter((f) => f.path !== path);
                data.photos = data.photos.filter((p) => p.folder !== path);
                save();
            },
        },

        collections: {
            async list() {
                return copy(data.collections);
            },
            async create({ id, name, kind = 'user' }) {
                const t = now();
                data.collections.push({ id, name, kind, createdAt: t, updatedAt: t, photoIds: [] });
                save();
            },
            async remove(id) {
                data.collections = data.collections.filter((c) => c.id !== id);
                save();
            },
            async addPhotos(collectionId, photoIds) {
                const col = data.collections.find((c) => c.id === collectionId);
                if (!col) return;
                const set = new Set(col.photoIds || []);
                for (const pid of photoIds) set.add(pid);
                col.photoIds = [...set];
                col.updatedAt = now();
                save();
            },
            async removePhoto(collectionId, photoId) {
                const col = data.collections.find((c) => c.id === collectionId);
                if (!col) return;
                col.photoIds = (col.photoIds || []).filter((id) => id !== photoId);
                save();
            },
        },

        presets: {
            async list() {
                return copy(data.presets.filter((p) => !p.deletedAt)).sort((a, b) => a.name.localeCompare(b.name));
            },
            async put(p) {
                const t = p.updatedAt || now();
                const idx = data.presets.findIndex((x) => x.id === p.id);
                const record = {
                    id: p.id,
                    name: p.name,
                    category: p.category || 'user',
                    recipe: copy(p.recipe || {}),
                    xmpText: p.xmpText ?? null,
                    cubePath: p.cubePath ?? null,
                    updatedAt: t,
                    deletedAt: null,
                    syncedAt: p.syncedAt ?? null,
                };
                if (idx >= 0) data.presets[idx] = record;
                else data.presets.push(record);
                save();
            },
            async remove(id) {
                const p = data.presets.find((x) => x.id === id);
                if (p) {
                    p.deletedAt = now();
                    p.updatedAt = now();
                    save();
                }
            },
        },

        settings: {
            async get(key, fallback = null) {
                return key in data.settings ? copy(data.settings[key]) : fallback;
            },
            async set(key, value) {
                data.settings[key] = copy(value);
                save();
            },
        },
    };
}
