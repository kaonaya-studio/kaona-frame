// The on-device catalog API over tauri-plugin-sql.
// Every method is async and returns plain JS objects.

import { invoke } from '@tauri-apps/api/core';
import { normalizePhotoRecord } from './photo-record.js';
import { createSecretSettings } from './secret-settings.js';

const now = () => Date.now();

const parseJson = (raw, fallback = null) => {
    if (!raw) return fallback;
    try { return JSON.parse(raw); } catch { return fallback; }
};

function rowToPhoto(r) {
    return normalizePhotoRecord({
        id: r.id,
        filePath: r.file_path,
        fileName: r.file_name,
        folder: r.folder,
        format: r.format || 'JPEG',
        dngCompression: r.dng_compression ?? null,
        previewPath: r.preview_path || null,
        thumbPath: r.thumb_path || null,
        width: r.width || 0,
        height: r.height || 0,
        fileSize: r.file_size || 0,
        capturedAt: r.captured_at || r.added_at || 0,
        addedAt: r.added_at || 0,
        cameraMake: r.camera_make || '',
        cameraModel: r.camera_model || '',
        lensModel: r.lens_model || '',
        focalLength: r.focal_length ?? null,
        aperture: r.aperture ?? null,
        shutterSpeed: r.shutter_speed || '',
        iso: r.iso ?? null,
        rating: Number(r.rating) || 0,
        flag: Number(r.flag) || 0,
        colorLabel: r.color_label || 'none',
        develop: parseJson(r.develop_json, null),
        history: parseJson(r.history_json, []),
        snapshots: parseJson(r.snapshots_json, []),
        updatedAt: r.updated_at || r.added_at || 0,
    });
}

/**
 * Retire le paramètre `apiKey` d'une URL Immich. Avant la 2.3, `immich-sync.js` mettait la clé dans
 * `originalUrl` et `thumbnailUrl`, que le catalogue a gardées dans `file_path`, `preview_path` et
 * `thumb_path`. Toute autre valeur est rendue telle quelle.
 */
export function stripImmichApiKey(url) {
    if (typeof url !== 'string' || !url.includes('?')) return url;
    const hashAt = url.indexOf('#');
    const hash = hashAt >= 0 ? url.slice(hashAt) : '';
    const beforeHash = hashAt >= 0 ? url.slice(0, hashAt) : url;
    const queryAt = beforeHash.indexOf('?');
    if (queryAt < 0) return url;
    const isApiKey = (pair) => {
        const name = pair.split('=')[0];
        let decoded = name;
        try { decoded = decodeURIComponent(name); } catch { /* nom mal encodé : comparé tel quel */ }
        return decoded.trim().toLowerCase() === 'apikey';
    };
    const kept = beforeHash.slice(queryAt + 1).split('&').filter((pair) => pair && !isApiKey(pair));
    return `${beforeHash.slice(0, queryAt)}${kept.length ? `?${kept.join('&')}` : ''}${hash}`;
}

/**
 * Migration au démarrage : retire la clé Immich des URL déjà enregistrées. Idempotente ;
 * renvoie le nombre de photos corrigées.
 */
export async function migrateImmichApiKeyUrls(conn) {
    const rows = await conn.select(
        `select id, file_path, preview_path, thumb_path from photos
         where id like 'immich-%'
           and (file_path like '%apikey%' or preview_path like '%apikey%' or thumb_path like '%apikey%')`,
    );
    let fixed = 0;
    for (const r of rows) {
        const next = [r.file_path, r.preview_path, r.thumb_path].map(stripImmichApiKey);
        if (next[0] === r.file_path && next[1] === r.preview_path && next[2] === r.thumb_path) continue;
        await conn.execute(
            'update photos set file_path = $2, preview_path = $3, thumb_path = $4 where id = $1',
            [r.id, ...next],
        );
        fixed++;
    }
    return fixed;
}

const tauriSecrets = {
    get: (name) => invoke('secret_get', { name }),
    set: (name, value) => invoke('secret_set', { name, value }),
    delete: (name) => invoke('secret_delete', { name }),
};

export function createSqlDb(conn, { secrets = tauriSecrets } = {}) {
    const json = (v) => (v === null || v === undefined ? null : JSON.stringify(v));
    const settings = createSecretSettings({
        async readRaw(key, fallback) {
            const rows = await conn.select('select value from settings where key = $1', [key]);
            if (!rows[0]) return fallback;
            try { return JSON.parse(rows[0].value); } catch { return fallback; }
        },
        async writeRaw(key, value) {
            await conn.execute(
                'insert into settings (key, value) values ($1, $2) on conflict(key) do update set value = excluded.value',
                [key, json(value)],
            );
        },
        secrets,
    });

    return {
        kind: 'sqlite',

        /** Migrations de données au démarrage ; une erreur n'empêche jamais l'ouverture du catalogue. */
        async runStartupMigrations({ warn = (msg) => console.warn(msg) } = {}) {
            try {
                await migrateImmichApiKeyUrls(conn);
            } catch (err) {
                warn(`[catalogue] clé Immich non retirée des anciennes URL : ${err?.message || err}`);
            }
        },

        photos: {
            async all() {
                const rows = await conn.select('select * from photos order by captured_at desc, file_name asc');
                return rows.map(rowToPhoto);
            },
            async get(id) {
                const rows = await conn.select('select * from photos where id = $1', [id]);
                return rows[0] ? rowToPhoto(rows[0]) : null;
            },
            async upsertMany(photos) {
                for (const p of photos) {
                    const t = now();
                    await conn.execute(
                        `insert into photos (
                            id, file_path, file_name, folder, format, dng_compression,
                            preview_path, thumb_path, width, height, file_size,
                            captured_at, added_at, camera_make, camera_model, lens_model,
                            focal_length, aperture, shutter_speed, iso,
                            rating, flag, color_label, develop_json, history_json, snapshots_json, updated_at
                        ) values (
                            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27
                        ) on conflict(id) do update set
                            preview_path = coalesce(excluded.preview_path, photos.preview_path),
                            thumb_path = coalesce(excluded.thumb_path, photos.thumb_path),
                            width = case when excluded.width > 0 then excluded.width else photos.width end,
                            height = case when excluded.height > 0 then excluded.height else photos.height end,
                            file_size = excluded.file_size,
                            dng_compression = coalesce(excluded.dng_compression, photos.dng_compression),
                            camera_make = coalesce(excluded.camera_make, photos.camera_make),
                            camera_model = coalesce(excluded.camera_model, photos.camera_model),
                            lens_model = coalesce(excluded.lens_model, photos.lens_model),
                            focal_length = coalesce(excluded.focal_length, photos.focal_length),
                            aperture = coalesce(excluded.aperture, photos.aperture),
                            shutter_speed = coalesce(excluded.shutter_speed, photos.shutter_speed),
                            iso = coalesce(excluded.iso, photos.iso),
                            develop_json = coalesce(photos.develop_json, excluded.develop_json),
                            updated_at = $27`,
                        [
                            p.id, p.filePath, p.fileName, p.folder, p.format || 'JPEG', p.dngCompression ?? null,
                            p.previewPath ?? null, p.thumbPath ?? null, p.width || 0, p.height || 0, p.fileSize || 0,
                            p.capturedAt || t, p.addedAt || t, p.cameraMake ?? null, p.cameraModel ?? null, p.lensModel ?? null,
                            p.focalLength ?? null, p.aperture ?? null, p.shutterSpeed ?? null, p.iso ?? null,
                            p.rating ?? 0, p.flag ?? 0, p.colorLabel || 'none',
                            json(p.develop), json(p.history || []), json(p.snapshots || []), t,
                        ],
                    );
                }
            },
            async updateMeta(id, { rating, flag, colorLabel } = {}) {
                const cur = await this.get(id);
                if (!cur) return;
                await conn.execute(
                    'update photos set rating = $2, flag = $3, color_label = $4, updated_at = $5 where id = $1',
                    [id, rating ?? cur.rating, flag ?? cur.flag, colorLabel ?? cur.colorLabel, now()],
                );
            },
            async updateDevelop(id, { develop, history, snapshots } = {}) {
                const cur = await this.get(id);
                if (!cur) return;
                await conn.execute(
                    'update photos set develop_json = $2, history_json = $3, snapshots_json = $4, updated_at = $5 where id = $1',
                    [
                        id,
                        json(develop !== undefined ? develop : cur.develop),
                        json(history !== undefined ? history : cur.history),
                        json(snapshots !== undefined ? snapshots : cur.snapshots),
                        now(),
                    ],
                );
            },
            async remove(id) {
                await conn.execute('delete from photos where id = $1', [id]);
            },
        },

        folders: {
            async list() {
                const rows = await conn.select('select * from folders order by name asc');
                return rows.map((r) => ({
                    path: r.path,
                    name: r.name,
                    addedAt: r.added_at,
                    lastScanAt: r.last_scan_at,
                    photoCount: r.photo_count || 0,
                }));
            },
            async upsert({ path, name, photoCount = 0 }) {
                const t = now();
                await conn.execute(
                    'insert into folders (path, name, added_at, last_scan_at, photo_count) values ($1,$2,$3,$4,$5) on conflict(path) do update set last_scan_at = $4, photo_count = $5',
                    [path, name, t, t, photoCount],
                );
            },
            async remove(path) {
                await conn.execute('delete from folders where path = $1', [path]);
                await conn.execute('delete from photos where folder = $1', [path]);
            },
        },

        collections: {
            async list() {
                const rows = await conn.select(
                    'select c.*, (select count(*) from collection_items i where i.collection_id = c.id) as count from collections c order by c.name asc',
                );
                const itemsRows = await conn.select('select collection_id, photo_id from collection_items');
                const byCol = new Map();
                for (const r of itemsRows) {
                    if (!byCol.has(r.collection_id)) byCol.set(r.collection_id, []);
                    byCol.get(r.collection_id).push(r.photo_id);
                }
                return rows.map((r) => ({
                    id: r.id,
                    name: r.name,
                    kind: r.kind || 'user',
                    createdAt: r.created_at,
                    updatedAt: r.updated_at,
                    photoIds: byCol.get(r.id) || [],
                }));
            },
            async create({ id, name, kind = 'user' }) {
                const t = now();
                await conn.execute(
                    'insert into collections (id, name, kind, created_at, updated_at) values ($1,$2,$3,$4,$5)',
                    [id, name, kind, t, t],
                );
            },
            async remove(id) {
                await conn.execute('delete from collection_items where collection_id = $1', [id]);
                await conn.execute('delete from collections where id = $1', [id]);
            },
            async addPhotos(collectionId, photoIds) {
                const t = now();
                for (const pid of photoIds) {
                    await conn.execute(
                        'insert into collection_items (collection_id, photo_id, added_at) values ($1,$2,$3) on conflict(collection_id, photo_id) do nothing',
                        [collectionId, pid, t],
                    );
                }
                await conn.execute('update collections set updated_at = $2 where id = $1', [collectionId, t]);
            },
            async removePhoto(collectionId, photoId) {
                await conn.execute('delete from collection_items where collection_id = $1 and photo_id = $2', [collectionId, photoId]);
            },
        },

        presets: {
            async list() {
                const rows = await conn.select('select * from presets where deleted_at is null order by name asc');
                return rows.map((r) => ({
                    id: r.id,
                    name: r.name,
                    category: r.category || 'user',
                    recipe: parseJson(r.recipe_json, {}),
                    xmpText: r.xmp_text || null,
                    cubePath: r.cube_path || null,
                    updatedAt: r.updated_at,
                    syncedAt: r.synced_at || null,
                }));
            },
            async put(p) {
                const t = p.updatedAt || now();
                await conn.execute(
                    `insert into presets (id, name, category, recipe_json, xmp_text, cube_path, updated_at, deleted_at, synced_at)
                     values ($1,$2,$3,$4,$5,$6,$7,null,$8)
                     on conflict(id) do update set
                       name = excluded.name,
                       category = excluded.category,
                       recipe_json = excluded.recipe_json,
                       xmp_text = excluded.xmp_text,
                       cube_path = excluded.cube_path,
                       updated_at = excluded.updated_at,
                       deleted_at = null,
                       synced_at = excluded.synced_at`,
                    [p.id, p.name, p.category || 'user', json(p.recipe || {}), p.xmpText ?? null, p.cubePath ?? null, t, p.syncedAt ?? null],
                );
            },
            async remove(id) {
                await conn.execute('update presets set deleted_at = $2, updated_at = $2 where id = $1', [id, now()]);
            },
        },

        // Le jeton Kaona et la clé Immich passent par le trousseau du système (secret-settings.js).
        settings: {
            get: (key, fallback = null) => settings.get(key, fallback),
            set: (key, value) => settings.set(key, value),
        },
    };
}
