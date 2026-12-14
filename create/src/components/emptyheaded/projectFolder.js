// The Kaona Create (/visuals) project folder: a folder on the computer
// where the studio keeps the media its layers and audio tracks use and the
// project's settings.
//
// On the Web (Chrome / Edge): uses File System Access API handles stored in
// IndexedDB, plus recursive directory scanning for Smart Locate.
// On the Desktop App (Kaona Create Electron): uses direct OS disk paths stored
// persistently via `window.kaonaCreateDesktop`, so reopening Kaona Create
// reloads folders, videos, images, and audio clips immediately with `'granted'`
// permission and zero confirmation prompts, plus instant recursive Smart Locate!

import { tx } from './i18n';

const DB = 'empty-headed';
const STORE = 'kv';
const KEY = 'projectDir';
export const PROJECT_FILE = 'empty-headed-projet.json';
const MEDIA = /\.(mp4|mov|m4v|webm|mkv|avi|png|jpe?g|webp|gif|avif|glb|gltf|obj|wav|flac|mp3|m4a|ogg|aac)$/i;
export const AUDIO_EXT = /\.(wav|flac|mp3|m4a|ogg|aac)$/i;
export const isAudioFileName = (name) => AUDIO_EXT.test(name || '');

const desktopApi = () => (typeof window !== 'undefined' ? window.kaonaCreateDesktop || null : null);

function mimeForName(name) {
    const ext = (name || '').split('.').pop()?.toLowerCase() || '';
    const map = {
        mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
        png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
        glb: 'model/gltf-binary', gltf: 'model/gltf+json', obj: 'model/obj',
        wav: 'audio/wav', flac: 'audio/flac', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', aac: 'audio/aac',
        json: 'application/json',
    };
    return map[ext] || 'application/octet-stream';
}

export function makeDesktopFileHandle(fileOrPath, explicitName) {
    const isObj = fileOrPath && typeof fileOrPath === 'object';
    const filePath = isObj ? fileOrPath.path : String(fileOrPath || '');
    const preloadedBytes = isObj ? fileOrPath.bytes : null;
    const fileName = explicitName || (isObj && fileOrPath.name) || filePath.split(/[\\/]/).pop() || 'file';
    return {
        kind: 'file',
        name: fileName,
        desktopPath: filePath,
        isDesktop: true,
        async queryPermission() { return 'granted'; },
        async requestPermission() { return 'granted'; },
        async getFile() {
            let bytes = preloadedBytes;
            if (!bytes) {
                const api = desktopApi();
                if (!api) throw new Error('Desktop API indisponible.');
                bytes = await api.readFileBytes(filePath);
            }
            if (!bytes) throw new Error(`Fichier introuvable : ${filePath}`);
            const f = new File([bytes], fileName, { type: mimeForName(fileName) });
            Object.defineProperty(f, 'desktopPath', { value: filePath, enumerable: false });
            return f;
        },
    };
}

function makeDesktopDirHandle(dirOrPath) {
    const isObj = dirOrPath && typeof dirOrPath === 'object';
    const dirPath = isObj ? dirOrPath.path : String(dirOrPath || '');
    const dirName = (isObj && dirOrPath.name) || dirPath.split(/[\\/]/).filter(Boolean).pop() || dirPath;
    return {
        kind: 'directory',
        name: dirName,
        desktopPath: dirPath,
        isDesktop: true,
        async queryPermission() { return 'granted'; },
        async requestPermission() { return 'granted'; },
    };
}

export function folderSupported() {
    if (desktopApi()) return true;
    return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

function openDb() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function idb(mode, fn) {
    const db = await openDb();
    try {
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, mode);
            const req = fn(tx.objectStore(STORE));
            tx.oncomplete = () => resolve(req?.result);
            tx.onerror = () => reject(tx.error);
        });
    } finally {
        db.close();
    }
}

/** The folder picked on an earlier visit, or null. */
export async function rememberedFolder() {
    const api = desktopApi();
    if (api?.getRememberedFolder) {
        const dirInfo = await api.getRememberedFolder();
        if (dirInfo && (typeof dirInfo === 'string' || dirInfo.path)) {
            return makeDesktopDirHandle(dirInfo);
        }
    }
    try {
        return (await idb('readonly', (s) => s.get(KEY))) || null;
    } catch {
        return null;
    }
}

/** 'granted', or 'prompt' when a click is needed first. */
export async function folderPermission(dir, ask = false) {
    if (dir?.isDesktop) return 'granted';
    const opts = { mode: 'readwrite' };
    try {
        if ((await dir.queryPermission(opts)) === 'granted') return 'granted';
        return ask ? await dir.requestPermission(opts) : 'prompt';
    } catch {
        return 'denied';
    }
}

/** Asks the user for the folder (within a click), and remembers it. */
export async function pickFolder() {
    const api = desktopApi();
    if (api?.chooseDirectory) {
        const dirInfo = await api.chooseDirectory();
        if (!dirInfo || (typeof dirInfo === 'object' && !dirInfo.path)) {
            const err = new Error('Annulé');
            err.name = 'AbortError';
            throw err;
        }
        return makeDesktopDirHandle(dirInfo);
    }
    const dir = await window.showDirectoryPicker({ id: 'empty-headed', mode: 'readwrite' });
    try {
        await idb('readwrite', (s) => s.put(dir, KEY));
    } catch {
        // Not remembered: it still works for this visit.
    }
    return dir;
}

export function filePickerSupported() {
    if (desktopApi()) return true;
    return typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function';
}

const mediaTypes = () => [{
    description: tx('Vidéos, images et objets 3D', 'Videos, images and 3D objects'),
    accept: {
        'video/*': ['.mp4', '.mov', '.m4v', '.webm', '.mkv'],
        'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'],
        'model/gltf-binary': ['.glb'],
        'model/gltf+json': ['.gltf'],
        'model/obj': ['.obj'],
    },
}];

const audioTypes = () => [{
    description: tx('Fichiers audio', 'Audio files'),
    accept: {
        'audio/*': ['.wav', '.flac', '.mp3', '.m4a', '.ogg', '.aac'],
    },
}];

/** Files picked in the browser's or desktop's dialog: [{ file, handle }]. */
export async function pickMediaFiles({ multiple = true, startIn } = {}) {
    const api = desktopApi();
    if (api?.chooseFiles) {
        const items = await api.chooseFiles({
            kind: 'media',
            multiple,
            startIn: startIn?.desktopPath || null,
        });
        if (!items || !items.length) {
            const err = new Error('Annulé');
            err.name = 'AbortError';
            throw err;
        }
        return Promise.all(items.map(async (item) => {
            const handle = makeDesktopFileHandle(item);
            return { handle, file: await handle.getFile() };
        }));
    }
    const handles = await window.showOpenFilePicker({ id: 'empty-headed-media', multiple, types: mediaTypes(), ...(startIn && !startIn.isDesktop ? { startIn } : {}) });
    return Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() })));
}

/** Audio files picked in the browser's or desktop's dialog: [{ file, handle }]. */
export async function pickAudioFiles({ multiple = true, startIn } = {}) {
    const api = desktopApi();
    if (api?.chooseFiles) {
        const items = await api.chooseFiles({
            kind: 'audio',
            multiple,
            startIn: startIn?.desktopPath || null,
        });
        if (!items || !items.length) {
            const err = new Error('Annulé');
            err.name = 'AbortError';
            throw err;
        }
        return Promise.all(items.map(async (item) => {
            const handle = makeDesktopFileHandle(item);
            return { handle, file: await handle.getFile() };
        }));
    }
    if (!filePickerSupported()) return [];
    const handles = await window.showOpenFilePicker({ id: 'empty-headed-audio', multiple, types: audioTypes(), ...(startIn && !startIn.isDesktop ? { startIn } : {}) });
    return Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() })));
}

/**
 * Extracts a desktop handle from a dropped File when running in Electron (`webUtils.getPathForFile`, `file.path`, or `file.desktopPath`).
 */
export function handleFromFile(file, existingHandle = null) {
    if (existingHandle) return existingHandle;
    const api = desktopApi();
    const diskPath = file?.desktopPath || file?.path || (api?.getPathForFile ? api.getPathForFile(file) : '');
    if (diskPath && api) {
        return makeDesktopFileHandle(diskPath, file.name);
    }
    return null;
}

/** Remembers where layer or audio clip `layerId`'s file is, and where the file of that name is. */
export async function rememberFile(layerId, handle) {
    if (!handle) return;
    const api = desktopApi();
    if (handle.desktopPath && api?.rememberFilePath) {
        await api.rememberFilePath(layerId, handle.desktopPath, handle.name);
        return;
    }
    try {
        await idb('readwrite', (s) => {
            s.put(handle, `name:${handle.name}`);
            return s.put(handle, `file:${layerId}`);
        });
    } catch {
        // Not remembered: the layer will ask for its file again.
    }
}

let indexing = null;
function indexRemembered() {
    indexing ||= (async () => {
        try {
            const db = await openDb();
            try {
                await new Promise((resolve, reject) => {
                    const tx = db.transaction(STORE, 'readwrite');
                    const s = tx.objectStore(STORE);
                    const keys = s.getAllKeys();
                    const values = s.getAll();
                    values.onsuccess = () => {
                        const named = new Set(keys.result.filter((k) => typeof k === 'string' && k.startsWith('name:')));
                        keys.result.forEach((k, i) => {
                            const handle = values.result[i];
                            const key = `name:${handle?.name}`;
                            if (typeof k !== 'string' || !k.startsWith('file:') || !handle?.name || named.has(key)) return;
                            s.put(handle, key);
                            named.add(key);
                        });
                    };
                    tx.oncomplete = () => resolve();
                    tx.onerror = () => reject(tx.error);
                });
            } finally {
                db.close();
            }
        } catch {
            // Not indexed
        }
    })();
    return indexing;
}

async function remembered(key) {
    try {
        return (await idb('readonly', (s) => s.get(key))) || null;
    } catch {
        return null;
    }
}

/** Forgets it: the layer was given another file, which came without a handle. */
export async function forgetFile(layerId) {
    const api = desktopApi();
    if (api?.forgetFilePath) {
        await api.forgetFilePath(layerId).catch(() => {});
    }
    try {
        await idb('readwrite', (s) => s.delete(`file:${layerId}`));
    } catch {
        // Not forgotten
    }
}

/**
 * Where the file `name` that layer `layerId` asks for is: the layer's own
 * handle when it bears that name, else the one remembered under it, or null.
 */
export async function rememberedFile(layerId, name) {
    const api = desktopApi();
    if (api?.getRememberedFilePath) {
        const diskPath = await api.getRememberedFilePath(layerId, name);
        if (diskPath) return makeDesktopFileHandle(diskPath, name);
    }
    await indexRemembered();
    const own = await remembered(`file:${layerId}`);
    if (own && own.name === name) return own;
    return name ? remembered(`name:${name}`) : null;
}

/** 'granted', or 'prompt' when a click is needed first ('denied' when refused). */
export async function filePermission(handle, ask = false) {
    if (handle?.isDesktop) return 'granted';
    const opts = { mode: 'read' };
    try {
        if ((await handle.queryPermission(opts)) === 'granted') return 'granted';
        return ask ? await handle.requestPermission(opts) : 'prompt';
    } catch {
        return 'denied';
    }
}

/** The media files at the folder's top level, by name. */
export async function listMedia(dir) {
    const api = desktopApi();
    if (dir?.isDesktop && api?.listDirectoryFiles) {
        const names = await api.listDirectoryFiles(dir.desktopPath);
        return (names || []).filter((n) => MEDIA.test(n)).sort((a, b) => a.localeCompare(b, 'fr'));
    }
    const out = [];
    for await (const entry of dir.values()) {
        if (entry.kind === 'file' && MEDIA.test(entry.name)) out.push(entry.name);
    }
    return out.sort((a, b) => a.localeCompare(b, 'fr'));
}

/** A file of the folder, by name; null when it is not there. */
export async function readFromFolder(dir, name) {
    const api = desktopApi();
    if (dir?.isDesktop && api?.readFromDirectory) {
        try {
            const res = await api.readFromDirectory(dir.desktopPath, name);
            if (!res?.bytes) return null;
            const f = new File([res.bytes], name, { type: mimeForName(name) });
            if (res.path) Object.defineProperty(f, 'desktopPath', { value: res.path, enumerable: false });
            return f;
        } catch {
            return null;
        }
    }
    try {
        return await (await dir.getFileHandle(name)).getFile();
    } catch {
        return null;
    }
}

/**
 * Copies `file` into the folder and returns the name it has there.
 */
export async function storeInFolder(dir, file) {
    const api = desktopApi();
    if (dir?.isDesktop && api?.storeInDirectory) {
        const srcPath = file?.desktopPath || file?.path || (api?.getPathForFile ? api.getPathForFile(file) : null) || null;
        const bytes = srcPath ? null : new Uint8Array(await file.arrayBuffer());
        return api.storeInDirectory(dir.desktopPath, file.name, srcPath, bytes);
    }
    let name = file.name;
    const existing = await readFromFolder(dir, name);
    if (existing && existing.size === file.size) return name;
    if (existing) {
        const dot = name.lastIndexOf('.');
        const base = dot > 0 ? name.slice(0, dot) : name;
        const ext = dot > 0 ? name.slice(dot) : '';
        for (let i = 2; ; i++) {
            const candidate = `${base} (${i})${ext}`;
            const other = await readFromFolder(dir, candidate);
            if (!other) {
                name = candidate;
                break;
            }
            if (other.size === file.size) return candidate;
        }
    }
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await file.stream().pipeTo(writable);
    return name;
}

/** Writes a text file into the folder, replacing it. */
export async function writeText(dir, name, text) {
    const api = desktopApi();
    if (dir?.isDesktop && api?.writeTextInDirectory) {
        await api.writeTextInDirectory(dir.desktopPath, name, text);
        return;
    }
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
}

// ---------------------------------------------------------------------------
// Smart Locate — Recursive Folder & Disk Scanner (Web + Desktop)
// ---------------------------------------------------------------------------

const WEB_SKIP_DIRS = new Set([
    'node_modules', '.git', '.next', 'dist', 'build', 'release',
    'AppData', 'Windows', 'Program Files', 'Program Files (x86)',
    '$Recycle.Bin', 'System Volume Information', '.cache', 'venv', '.venv',
]);

function normalizeStem(fileName) {
    return String(fileName || '')
        .trim()
        .toLowerCase()
        .replace(/\s*\(\d+\)(\.[^.]+)$/, '$1')
        .replace(/-\d+(\.[^.]+)$/, '$1');
}

async function scanWebDirHandleRecursively(rootDirHandle, wantedNames, maxDepth = 6) {
    const wantedExact = new Map();
    const wantedStems = new Map();
    for (const rawName of wantedNames) {
        if (!rawName) continue;
        const lower = rawName.trim().toLowerCase();
        if (!wantedExact.has(lower)) wantedExact.set(lower, []);
        wantedExact.get(lower).push(rawName);
        const stem = normalizeStem(rawName);
        if (!wantedStems.has(stem)) wantedStems.set(stem, []);
        wantedStems.get(stem).push(rawName);
    }

    const foundHandles = new Map(); // wantedName -> FileSystemFileHandle
    const totalTargets = new Set(wantedNames.filter(Boolean)).size;

    async function walk(dirHandle, depth) {
        if (depth > maxDepth || foundHandles.size >= totalTargets) return;
        try {
            for await (const entry of dirHandle.values()) {
                if (foundHandles.size >= totalTargets) return;
                if (entry.kind === 'file') {
                    const low = entry.name.toLowerCase();
                    const exactTargets = wantedExact.get(low) || [];
                    for (const t of exactTargets) {
                        if (!foundHandles.has(t)) foundHandles.set(t, entry);
                    }
                    const stemTargets = wantedStems.get(normalizeStem(entry.name)) || [];
                    for (const t of stemTargets) {
                        if (!foundHandles.has(t)) foundHandles.set(t, entry);
                    }
                } else if (entry.kind === 'directory') {
                    if (WEB_SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
                    await walk(entry, depth + 1);
                }
            }
        } catch {
            // Skip unreadable directory
        }
    }

    await walk(rootDirHandle, 0);
    return foundHandles;
}

/**
 * Smart Locate: finds missing media files by scanning folders & subfolders recursively.
 * - On Desktop (`Kaona Create`):
 *   - If `chooseFolder` is false, scans remembered directories, standard user folders, and local drives (`D:\`, `E:\`, etc.) automatically.
 *   - If `chooseFolder` is true (or if auto-scan finds nothing and `promptIfNotFound` is true), opens the folder picker to scan a chosen directory recursively.
 * - On Web (`/visuals`):
 *   - Scans `startIn` recursively if already permitted, then prompts via `showDirectoryPicker` if needed.
 *
 * Returns `{ found: Map<wantedName, { file, handle }>, scannedDir: string }`.
 */
export async function smartLocateMedia(wantedNames, { chooseFolder = false, promptIfNotFound = true, startIn = null } = {}) {
    const cleanWanted = [...new Set((wantedNames || []).filter(Boolean))];
    const found = new Map();
    if (cleanWanted.length === 0) return { found, scannedDir: '' };

    const api = desktopApi();
    if (api?.smartLocateFiles) {
        let res = await api.smartLocateFiles({
            names: cleanWanted,
            chooseFolder,
            hintDir: startIn?.desktopPath || null,
        });
        let matches = res?.matches || {};
        if (Object.keys(matches).length === 0 && !chooseFolder && promptIfNotFound) {
            res = await api.smartLocateFiles({
                names: cleanWanted,
                chooseFolder: true,
                hintDir: startIn?.desktopPath || null,
            });
            matches = res?.matches || {};
        }
        for (const [wantedName, diskPath] of Object.entries(matches)) {
            if (!diskPath) continue;
            try {
                const handle = makeDesktopFileHandle(diskPath, wantedName);
                const file = await handle.getFile();
                found.set(wantedName, { file, handle });
            } catch {
                // Skip unreadable match
            }
        }
        return { found, scannedDir: res?.scannedDir || '' };
    }

    // Web browser implementation (File System Access API recursive scan)
    let scannedDir = '';
    if (!chooseFolder && startIn && !startIn.isDesktop) {
        const perm = await folderPermission(startIn, false);
        if (perm === 'granted') {
            scannedDir = startIn.name || '';
            const handlesMap = await scanWebDirHandleRecursively(startIn, cleanWanted, 6);
            for (const [wantedName, handle] of handlesMap.entries()) {
                try {
                    const file = await handle.getFile();
                    found.set(wantedName, { file, handle });
                } catch {
                    // Ignore
                }
            }
        }
    }

    const remaining = cleanWanted.filter((n) => !found.has(n));
    if ((chooseFolder || (remaining.length > 0 && promptIfNotFound)) && typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function') {
        const pickedDir = await window.showDirectoryPicker({
            id: 'kaona-smart-locate',
            mode: 'read',
            ...(startIn && !startIn.isDesktop ? { startIn } : {}),
        });
        scannedDir = pickedDir.name || scannedDir;
        const handlesMap = await scanWebDirHandleRecursively(pickedDir, remaining.length > 0 ? remaining : cleanWanted, 6);
        for (const [wantedName, handle] of handlesMap.entries()) {
            try {
                const file = await handle.getFile();
                found.set(wantedName, { file, handle });
            } catch {
                // Ignore
            }
        }
    }

    return { found, scannedDir };
}
