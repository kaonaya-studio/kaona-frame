// Plateforme Tauri 2 (Windows, macOS, Linux).
// Toute l'interaction native (SQLite via tauri-plugin-sql, dialogues de fichiers/dossiers,
// scan rapide DNG/RAW/EXIF en Rust, export 16-bit TIFF/JPEG/PNG et sidecars .xmp) passe ici.

import { invoke as rawInvoke, convertFileSrc } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { fetch as tauriFetch } from '@tauri-apps/plugin-http';
import { openUrl } from '@tauri-apps/plugin-opener';
import { createSqlDb } from '../db/sql-db.js';
import { encodeTiffRgb } from './tiff-writer.js';
import { accessPromptAllowed, requestSendsApiKey } from './tauri-gates.js';

// ---------------------------------------------------------------------------
// Périmètre de la webview
// Le backend n'accepte que les chemins placés sous une racine autorisée. Les racines viennent
// des dialogues natifs ouverts côté Rust, de l'ouverture par le système, du glisser-déposer natif,
// ou d'une confirmation native explicite. Un refus « KAONA_ACCESS_DENIED » déclenche cette
// confirmation (chemin tapé, dossier détecté, élément ancien du catalogue), puis un seul nouvel essai.
// ---------------------------------------------------------------------------

const ACCESS_DENIED_RE = /^KAONA_ACCESS_DENIED\|(read|write)\|(.+)$/s;

// la confirmation n'est proposée qu'après un geste de l'utilisateur
// (`accessPromptAllowed`), et jamais pour une tâche de fond (`{ allowPrompt: false }`).
async function invoke(cmd, args, { allowPrompt = true } = {}) {
    try {
        return await rawInvoke(cmd, args);
    } catch (err) {
        const m = ACCESS_DENIED_RE.exec(String(err && err.message ? err.message : err));
        if (!m) throw err;
        const userActivation = typeof navigator !== 'undefined' ? navigator.userActivation : undefined;
        if (!accessPromptAllowed({ allowPrompt, userActivation })) throw new Error(`Accès refusé à ${m[2]}`);
        const granted = await rawInvoke('request_path_access', { path: m[2], write: m[1] === 'write' });
        if (!granted) throw new Error(`Accès refusé à ${m[2]}`);
        return rawInvoke(cmd, args);
    }
}

// Dialogues natifs ouverts côté Rust : le chemin choisi est autorisé avant de revenir ici.
// Même forme de réponse que `@tauri-apps/plugin-dialog` (`open` / `save`).
async function open({ directory = false, multiple = false, title, filters = [], defaultPath } = {}) {
    const mode = directory ? (multiple ? 'folders' : 'folder') : (multiple ? 'files' : 'file');
    const paths = await rawInvoke('pick_paths', { options: { mode, title, filters, defaultPath } });
    if (!paths || !paths.length) return null;
    return multiple ? paths : paths[0];
}

async function save({ title, filters = [], defaultPath } = {}) {
    const paths = await rawInvoke('pick_paths', { options: { mode: 'save', title, filters, defaultPath } });
    return paths && paths.length ? paths[0] : null;
}

const SCOPE_ERROR_RE = /url not allowed on the configured scope/i;

// Réseau : seuls les hôtes Kaona sont autorisés d'office ; un autre serveur (Immich, URL Kaona ID
// personnalisée) demande une confirmation native, une fois, puis la requête est rejouée.
async function scopedFetch(input, init) {
    try {
        return await tauriFetch(input, init);
    } catch (err) {
        if (!SCOPE_ERROR_RE.test(String(err && err.message ? err.message : err))) throw err;
        const url = typeof input === 'string' ? input : (input && input.url) || String(input);
        // La confirmation native dit qu'une clé d'API partira vers ce serveur.
        const ok = await rawInvoke('authorize_network_origin', { url, sendsKey: requestSendsApiKey(init) });
        if (!ok) throw new Error(`Connexion refusée vers ${url}`);
        return tauriFetch(input, init);
    }
}

// Aperçus Immich : servis par le protocole `immich:` côté Rust (la clé API ne figure jamais dans l'URL).
const IMMICH_ASSET_RE = /\/api\/assets\/([A-Za-z0-9-]+)\/(thumbnail|original)(?:\?(?:.*&)?size=(thumbnail|preview|fullsize))?/;

function immichProtocolUrl(httpUrl) {
    const m = IMMICH_ASSET_RE.exec(httpUrl);
    if (!m) return '';
    const [, id, kind, size] = m;
    const rel = kind === 'original' ? `original/${id}` : `thumbnail/${id}/${size || 'thumbnail'}`;
    return convertFileSrc(rel, 'immich');
}

async function getPlatformInfo() {
    for (let i = 0; i < 4; i++) {
        try {
            return await invoke('platform_info');
        } catch {
            await new Promise((r) => setTimeout(r, 120 * (i + 1)));
        }
    }
    return { os: 'windows', mobile: false };
}

export async function createTauriPlatform() {
    const info = await getPlatformInfo();

    return {
        kind: 'tauri',
        os: info.os || 'windows',
        desktop: !info.mobile,
        // `msix` : paquet Microsoft Store (mises à jour par le Store) ; sinon installeur direct.
        distribution: info.distribution === 'msix' ? 'msix' : 'direct',
        fetchImpl: scopedFetch,

        async openDb() {
            // Catalogue : commandes Rust bornées au fichier du catalogue (ni `load`, ni `ATTACH`).
            const db = createSqlDb({
                execute: (sql, params = []) => rawInvoke('db_execute', { query: sql, values: params }),
                select: (sql, params = []) => rawInvoke('db_select', { query: sql, values: params }),
            });
            await db.runStartupMigrations();
            return db;
        },

        async ensurePathAccess(path, write = false) {
            try {
                return Boolean(await rawInvoke('request_path_access', { path: String(path || ''), write: Boolean(write) }));
            } catch {
                return false;
            }
        },

        // Rust range la clé dans le trousseau et ne la rend jamais. Champ vide :
        // la clé enregistrée reste pour le même serveur, elle est oubliée pour un autre.
        // Renvoie `{ ok, configured, hasKey, keyPersisted }`, jamais la clé.
        async setImmichCredentials(url, apiKey) {
            try {
                const st = await rawInvoke('set_immich_credentials', { url: String(url || ''), apiKey: String(apiKey || '') });
                return st && typeof st === 'object' ? st : { ok: false };
            } catch {
                return { ok: false };
            }
        },

        async immichCredentialsStatus() {
            try {
                return (await rawInvoke('immich_credentials_status')) || { ok: false };
            } catch {
                return { ok: false };
            }
        },

        /** Appel à l'API Immich fait par Rust, avec la clé du trousseau. */
        immichApi(path, { method = 'GET', body } = {}) {
            return rawInvoke('immich_api', { method, path, body: body === undefined ? null : body });
        },

        // Adresse Immich vidée : Rust oublie le serveur et la clé gardée en mémoire.
        async clearImmichCredentials() {
            try {
                await rawInvoke('clear_immich_credentials');
                return true;
            } catch {
                return false;
            }
        },

        async pickFolders() {
            const picked = await open({
                directory: true,
                multiple: true,
                title: 'Importer un dossier de photos dans Kaona Frame',
            });
            if (!picked) return [];
            return Array.isArray(picked) ? picked : [picked];
        },

        async pickPhotoFiles() {
            const picked = await open({
                directory: false,
                multiple: true,
                title: 'Importer des photos ou documents multi-calques (.PSD, DNG, ProRAW, RAW, JPEG, TIFF, PNG)',
                filters: [
                    {
                        name: 'Photos, HDR/Astro & Multi-Calques (.PSD, .ORA, .XCF, .KRA, DNG, CR3, RAW, HDR, EXR, FITS, JPEG, TIFF, PNG, AVIF, JXL)',
                        extensions: ['psd', 'PSD', 'psb', 'PSB', 'ora', 'ORA', 'xcf', 'XCF', 'kra', 'KRA', 'pdn', 'PDN', 'afphoto', 'AFPHOTO', 'dng', 'DNG', 'cr2', 'cr3', 'CR3', 'arw', 'nef', 'raf', 'rw2', 'orf', 'jpg', 'jpeg', 'png', 'tif', 'tiff', 'webp', 'WEBP', 'avif', 'AVIF', 'heic', 'HEIC', 'jxl', 'JXL', 'hdr', 'HDR', 'exr', 'EXR', 'fits', 'FITS', 'fit', 'xmp', 'XMP', 'cube', 'CUBE'],
                    },
                ],
            });
            if (!picked) return [];
            return Array.isArray(picked) ? picked : [picked];
        },

        async pickPresetFiles() {
            const picked = await open({
                directory: false,
                multiple: true,
                title: 'Importer un Preset (.xmp, .cube, .json)',
                filters: [
                    {
                        name: 'Presets & Looks (.xmp, .cube, .json)',
                        extensions: ['xmp', 'XMP', 'cube', 'CUBE', 'json'],
                    },
                ],
            });
            if (!picked) return [];
            const paths = Array.isArray(picked) ? picked : [picked];
            const out = [];
            for (const p of paths) {
                const text = await invoke('read_text_file', { path: p });
                const name = p.split(/[\\/]/).pop();
                out.push({ path: p, name, text });
            }
            return out;
        },

        async scanPaths(paths, onProgress) {
            let unlisten = null;
            if (onProgress) {
                unlisten = await listen('scan:progress', (e) => onProgress(e.payload));
            }
            try {
                return await invoke('scan_paths', { paths });
            } finally {
                if (unlisten) unlisten();
            }
        },

        async detectDefaultPhotoFolders() {
            try {
                return await invoke('detect_default_photo_folders');
            } catch {
                return [];
            }
        },

        async watchFolders(folders = [], onFoldersChanged = null) {
            let unlisten = null;
            if (onFoldersChanged) {
                unlisten = await listen('folders:changed', (e) => {
                    const changed = e.payload && e.payload.folders;
                    if (Array.isArray(changed) && changed.length) {
                        onFoldersChanged(changed);
                    }
                });
            }
            await invoke('watch_folders', { folders });
            return () => {
                if (unlisten) unlisten();
            };
        },

        async onMenuAction(handler) {
            return listen('menu:action', (e) => {
                if (e.payload && typeof handler === 'function') {
                    handler(String(e.payload));
                }
            });
        },

        async takePendingOpenFiles() {
            try {
                return await invoke('take_pending_open_files');
            } catch {
                return [];
            }
        },

        async onOpenFiles(handler) {
            return listen('app:open-files', (e) => {
                if (Array.isArray(e.payload) && e.payload.length && typeof handler === 'function') {
                    handler(e.payload);
                }
            });
        },

        async readTextFile(path) {
            return invoke('read_text_file', { path });
        },

        async readBinaryFile(path) {
            const raw = await invoke('read_binary_file', { path });
            if (raw instanceof Uint8Array) return raw;
            if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
            if (ArrayBuffer.isView(raw)) return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
            return new Uint8Array(raw || []);
        },

        async deleteSourceFile(path) {
            return Boolean(await invoke('delete_source_file', { path }));
        },

        async listRecentPsdFiles() {
            try {
                const list = await invoke('list_recent_psd_files');
                return Array.isArray(list) ? list : [];
            } catch {
                return [];
            }
        },

        async pickPsdFile() {
            const picked = await open({
                directory: false,
                multiple: true,
                title: 'Ouvrir un ou plusieurs documents multi-calques (.psd, .psb, .ora, .xcf, .kra, .pdn, .afphoto) ou images HDR/EXR/FITS',
                filters: [
                    {
                        name: 'Documents Multi-Calques & Images (.psd, .psb, .ora, .xcf, .kra, .pdn, .afphoto, .hdr, .exr, .fits, .png, .jpg, .tiff, .webp)',
                        extensions: ['psd', 'PSD', 'psb', 'PSB', 'svg', 'SVG', 'ora', 'ORA', 'xcf', 'XCF', 'kra', 'KRA', 'pdn', 'PDN', 'afphoto', 'AFPHOTO', 'afdesign', 'hdr', 'HDR', 'exr', 'EXR', 'fits', 'FITS', 'fit', 'png', 'jpg', 'jpeg', 'tif', 'tiff', 'webp', 'avif', 'jxl'],
                    },
                ],
            });
            if (!picked) return null;
            const paths = (Array.isArray(picked) ? picked : [picked]).filter(Boolean);
            if (!paths.length) return null;
            const items = [];
            for (const filePath of paths) {
                const bytes = await this.readBinaryFile(filePath);
                items.push({ path: filePath, name: filePath.split(/[\\/]/).pop(), bytes });
            }
            return { ...items[0], items };
        },

        async listSystemFonts() {
            try {
                const fonts = await invoke('list_system_fonts');
                return Array.isArray(fonts) ? fonts : [];
            } catch {
                return [];
            }
        },

        async exportKaonaSharedLut(name, cubeText) {
            return invoke('export_kaona_shared_lut', { name, cubeText });
        },

        async listKaonaSharedLuts() {
            try {
                const list = await invoke('list_kaona_shared_luts');
                return Array.isArray(list) ? list : [];
            } catch {
                return [];
            }
        },

        async pickAdobeResourceFiles(extensions = ['abr', 'aco', 'ase', 'asl', 'atn', 'grd', 'pat', 'icc', 'ttf', 'otf', 'woff2']) {
            const picked = await open({
                directory: false,
                multiple: true,
                title: 'Importer des packs Adobe (.ABR, .ACO, .ASE, .ASL, .ATN, .GRD, .PAT), profils .ICC ou polices (.TTF/.OTF)',
                filters: [
                    {
                        name: 'Packs Adobe, Profils ICC & Polices',
                        extensions: extensions.flatMap((e) => [e.toLowerCase(), e.toUpperCase()]),
                    },
                ],
            });
            if (!picked) return [];
            const paths = (Array.isArray(picked) ? picked : [picked]).filter(Boolean);
            const items = [];
            for (const filePath of paths) {
                const bytes = await this.readBinaryFile(filePath);
                items.push({
                    path: filePath,
                    name: filePath.split(/[\\/]/).pop(),
                    ext: (filePath.split('.').pop() || '').toLowerCase(),
                    bytes,
                });
            }
            return items;
        },

        async pickLookReferenceMedia() {
            const picked = await open({
                directory: false,
                multiple: false,
                title: 'Choisir une image ou un clip vidéo de référence (.jpg, .png, .webp, .mp4, .mov, .webm)',
                filters: [
                    {
                        name: 'Photos & Clips Vidéo (.jpg, .png, .webp, .mp4, .mov, .webm, .m4v)',
                        extensions: ['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff', 'mp4', 'MP4', 'mov', 'MOV', 'webm', 'WEBM', 'm4v', 'M4V'],
                    },
                ],
            });
            if (!picked) return null;
            const filePath = Array.isArray(picked) ? picked[0] : picked;
            if (!filePath) return null;
            const ext = (filePath.split('.').pop() || '').toLowerCase();
            const isVideo = ['mp4', 'mov', 'webm', 'm4v'].includes(ext);
            return {
                path: filePath,
                name: filePath.split(/[\\/]/).pop(),
                ext,
                isVideo,
                url: this.fileUrl(filePath),
            };
        },

        async revealInFileManager(path) {
            return invoke('reveal_in_file_manager', { path });
        },

        async toggleFullscreen() {
            const win = getCurrentWindow();
            const isFs = await win.isFullscreen();
            await win.setFullscreen(!isFs);
            return !isFs;
        },

        async minimizeWindow() {
            try {
                await invoke('window_minimize');
            } catch {
                await getCurrentWindow().minimize();
            }
        },

        async toggleMaximizeWindow() {
            try {
                return Boolean(await invoke('window_toggle_maximize'));
            } catch {
                const win = getCurrentWindow();
                await win.toggleMaximize();
                return win.isMaximized();
            }
        },

        async isWindowMaximized() {
            try {
                return Boolean(await invoke('window_is_maximized'));
            } catch {
                return getCurrentWindow().isMaximized();
            }
        },

        async closeWindow() {
            try {
                await invoke('window_close');
            } catch {
                await getCurrentWindow().close();
            }
        },

        async startWindowDrag() {
            try {
                await invoke('window_start_dragging');
            } catch {
                await getCurrentWindow().startDragging();
            }
        },

        async startWindowResize(edge) {
            const dirs = { n: 'North', s: 'South', e: 'East', w: 'West', ne: 'NorthEast', nw: 'NorthWest', se: 'SouthEast', sw: 'SouthWest' };
            if (!dirs[edge]) return;
            try {
                await getCurrentWindow().startResizeDragging(dirs[edge]);
            } catch {
                /* le redimensionnement natif reste disponible sur les bords */
            }
        },

        async onFileDrop({ enter = () => {}, leave = () => {}, drop = () => {} } = {}) {
            const offs = await Promise.all([
                listen('tauri://drag-enter', (e) => enter((e.payload && e.payload.paths) || [])),
                listen('tauri://drag-leave', () => leave()),
                listen('tauri://drag-drop', async () => {
                    leave();
                    // Liste relevée et autorisée côté Rust au moment du dépôt (un événement JS peut être imité).
                    let paths = [];
                    try { paths = await rawInvoke('take_dropped_paths'); } catch { paths = []; }
                    drop(Array.isArray(paths) ? paths : []);
                }),
            ]);
            return () => offs.forEach((off) => off());
        },

        fileUrl(path) {
            if (!path) return '';
            if (/^https?:/i.test(path)) return immichProtocolUrl(path) || path;
            if (/^(data:|blob:|asset:|immich:)/i.test(path)) return path;
            return convertFileSrc(path);
        },

        async saveTextFile(suggestedName, contents, filterName = 'Fichier', extensions = ['xmp']) {
            return invoke('save_text_file', {
                suggestedName,
                contents,
                filterName,
                extensions,
            });
        },

        // `background: true` (écriture automatique à chaque retouche) : jamais de confirmation d'accès
        // pour un chemin venu du catalogue. Le bouton « Enregistrer le .xmp » la propose.
        async writeXmpSidecar(photoPath, xmpText, { background = false } = {}) {
            return invoke('write_xmp_sidecar', { photoPath, xmpText }, { allowPrompt: !background });
        },

        /** Export vidéo de Motion : corps IPC binaire brut (pas de tableau JSON), nom en en-tête ASCII. */
        async exportVideoFile(suggestedName, bytes) {
            const safeName = String(suggestedName || 'Kaona_Frame_Motion.mp4').replace(/[^\w.\-]+/g, '_');
            return rawInvoke('save_video_export', bytes, { headers: { 'x-kaona-file-name': safeName } });
        },

        async exportPhotoFile({ suggestedName, format, binaryBytes, xmpText, outDir = null }) {
            return invoke('save_binary_export', {
                suggestedName,
                format,
                bytes: Array.from(binaryBytes),
                xmpText: xmpText || null,
                outDir: outDir || null,
            });
        },

        encodeTiffRgb,

        async convertDngTo14(photoPath) {
            return invoke('convert_dng_1_4', { photoPath });
        },

        async pickLrcatFile() {
            const picked = await open({
                directory: false,
                multiple: false,
                title: 'Importer un catalogue Lightroom Classic (.lrcat)',
                filters: [
                    {
                        name: 'Catalogue Lightroom Classic (.lrcat)',
                        extensions: ['lrcat', 'LRCAT', 'db', 'sqlite'],
                    },
                ],
            });
            if (!picked) return null;
            return Array.isArray(picked) ? picked[0] : picked;
        },

        async importLrcatCatalog(path) {
            return invoke('import_lrcat_catalog', { path });
        },

        async pickGpxFile() {
            const picked = await open({
                directory: false,
                multiple: false,
                title: 'Importer une trace GPS (.gpx)',
                filters: [
                    {
                        name: 'Trace GPS (.gpx)',
                        extensions: ['gpx', 'GPX', 'xml'],
                    },
                ],
            });
            if (!picked) return null;
            const filePath = Array.isArray(picked) ? picked[0] : picked;
            if (!filePath) return null;
            const text = await this.readTextFile(filePath);
            return { path: filePath, name: filePath.split(/[\\/]/).pop(), text };
        },

        async exportKaonaCreateBundle({ projectName, manifestJson, layers = [] }) {
            const normalizedLayers = layers.map((l) => ({
                fileName: l.fileName || 'layer.png',
                pngBytes: Array.from(l.pngBytes || []),
            }));
            return invoke('export_kaona_create_bundle', {
                projectName,
                manifestJson,
                layers: normalizedLayers,
            });
        },

        async listKaonaCreateBundles() {
            try {
                const list = await invoke('list_kaona_create_bundles');
                return Array.isArray(list) ? list : [];
            } catch {
                return [];
            }
        },

        async developRawSensorRgba16f(path, maxEdge = 2560) {
            const rawResp = await invoke('develop_raw_sensor_rgba16f', {
                path,
                maxEdge: maxEdge > 0 ? Math.round(maxEdge) : null,
            });
            if (rawResp instanceof ArrayBuffer) return new Uint8Array(rawResp);
            if (rawResp instanceof Uint8Array) return rawResp;
            if (Array.isArray(rawResp)) return new Uint8Array(rawResp);
            throw new Error('Réponse binaire capteur RAW invalide');
        },

        async inspectRawSensorInfo(path) {
            return invoke('inspect_raw_sensor_info', { path });
        },

        async batchRenameFilesOnDisk(items = []) {
            return invoke('batch_rename_files_on_disk', { items });
        },

        async checkAndRelinkMissingFiles(paths = [], searchRoot = null) {
            return invoke('check_and_relink_missing_files', {
                paths,
                searchRoot: searchRoot || null,
            });
        },

        async pickFolder(title = 'Choisir un dossier pour relocaliser les fichiers') {
            const picked = await open({
                directory: true,
                multiple: false,
                title,
            });
            if (!picked) return null;
            return Array.isArray(picked) ? picked[0] : picked;
        },

        async pickSvgFile() {
            const picked = await open({
                directory: false,
                multiple: true,
                title: 'Importer un fichier vectoriel (.SVG)',
                filters: [{ name: 'Vecteur SVG (.svg)', extensions: ['svg', 'SVG'] }],
            });
            if (!picked) return [];
            const paths = (Array.isArray(picked) ? picked : [picked]).filter(Boolean);
            const items = [];
            for (const filePath of paths) {
                const text = await this.readTextFile(filePath);
                items.push({ path: filePath, name: filePath.split(/[\\/]/).pop(), text });
            }
            return items;
        },

        async openExternal(url) {
            return openUrl(url);
        },

        async getSystemLocale() {
            try {
                return await invoke('get_system_locale');
            } catch {
                return (typeof navigator !== 'undefined' && navigator.language) ? navigator.language : 'en-US';
            }
        },

        async pickSaveFilePath({
            title = 'Enregistrer le document sous…',
            defaultPath = 'Document.psd',
            filters = [{ name: 'Document PSD (.psd)', extensions: ['psd'] }],
        } = {}) {
            const chosen = await save({
                title,
                defaultPath,
                filters,
            });
            return chosen || null;
        },

        async writeBinaryFileAtomic(path, bytes) {
            const arr = bytes instanceof Uint8Array ? Array.from(bytes) : Array.from(new Uint8Array(bytes || []));
            return invoke('write_binary_file_atomic', { path, bytes: arr });
        },

        /**
         * Onglet Motion (studio ex-Kaona Create) : écrit des octets à un chemin choisi juste avant
         * dans `pickSaveFilePath`. Corps IPC binaire brut (pas de tableau JSON : vidéos lourdes).
         */
        async writeBinaryFileRaw(path, bytes) {
            const body = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
            return rawInvoke('write_binary_file_raw', body, { headers: { 'x-kaona-path': encodeURIComponent(String(path)) } });
        },

        async writeTextFileAtomic(path, contents) {
            return invoke('write_text_file_atomic', { path, contents: String(contents ?? '') });
        },

        async detectRemovableDcimVolumes() {
            try {
                const list = await invoke('detect_removable_dcim_volumes');
                return Array.isArray(list) ? list : [];
            } catch {
                return [];
            }
        },

        async transferImportFiles({ items = [], destRoot = null, mode = 'add', subfolderMode = 'yyyy/yyyy-mm-dd' } = {}) {
            return invoke('transfer_import_files', {
                items,
                destRoot: destRoot || null,
                mode: mode || 'add',
                subfolderMode: subfolderMode || 'yyyy/yyyy-mm-dd',
            });
        },

        async openSecondDisplayWindow() {
            try {
                return Boolean(await invoke('open_second_display_window'));
            } catch {
                const w = window.open('?secondDisplay=1', 'kaona-second-display', 'width=1280,height=820');
                return Boolean(w);
            }
        },

        async closeSecondDisplayWindow() {
            try {
                return Boolean(await invoke('close_second_display_window'));
            } catch {
                return false;
            }
        },

        async installUpdatePackage(url, expectedSha256 = null, version = null) {
            // `version` : version annoncée par le manifeste. Le natif exige qu'elle soit plus récente que la
            // version installée et que la signature `.v2.sig` la couvre (anti-rejeu, release v2.3.2).
            return invoke('download_and_launch_update', {
                url: String(url || ''),
                expectedSha256: expectedSha256 ? String(expectedSha256) : null,
                version: version ? String(version) : null,
            });
        },

        async getLaunchAtStartup() {
            try {
                return Boolean(await invoke('get_launch_at_startup'));
            } catch {
                return false;
            }
        },

        async setLaunchAtStartup(enabled) {
            return Boolean(await invoke('set_launch_at_startup', { enabled: Boolean(enabled) }));
        },

        /** Démarrer réduit, fermer en arrière-plan, masquer du Dock (rangés par Rust, window-behavior.json). */
        async getWindowBehavior() {
            try {
                return await invoke('get_window_behavior');
            } catch {
                return null;
            }
        },

        async setWindowBehavior(behavior) {
            return invoke('set_window_behavior', {
                behavior: {
                    startMinimized: Boolean(behavior?.startMinimized),
                    closeToTray: Boolean(behavior?.closeToTray),
                    hideDockWhenMinimized: Boolean(behavior?.hideDockWhenMinimized),
                },
            });
        },

        /** Menu de l'icône de notification dans la langue de l'interface. */
        async setTrayLabels(show, quit) {
            try {
                await invoke('set_tray_labels', { show: String(show || ''), quit: String(quit || '') });
            } catch { /* icône absente (Linux sans AppIndicator) */ }
        },
    };
}
