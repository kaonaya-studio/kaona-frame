// Archive de projet portable tout-en-un `.kaonacreate` (Chantier #7 — Kaona Create v1.9.0).
//
// Format ouvert basé sur un conteneur PKZIP standard (méthode 0 STORE sans recompression
// destructive + support lecture DEFLATE via DecompressionStream) regroupant dans un seul fichier :
//   - `manifest.json` : métadonnées d'archive, version, index des médias, pistes audio et polices
//   - `project.json`  : état complet du projet (calques, timeline, keyframes, effets, caméra 2.5D, paroles…)
//   - `media/<id>__<name>` : fichiers sources vidéo, image et modèles 3D (.glb/.gltf/.obj)
//   - `audio/<id>__<name>` : fichiers sources des clips audio multipistes
//   - `fonts/<family>__<name>` : polices personnalisées embarquées (.ttf/.otf/.woff/.woff2)
//   - `thumb.jpg`     : vignette d'aperçu optionnelle

const ARCHIVE_SCHEMA = 'kaona-create-archive';
const ARCHIVE_VERSION = '1.9.0';
export const KAONA_ARCHIVE_EXT = '.kaonacreate';
export const KAONA_ARCHIVE_MIME = 'application/x-kaona-create';

// Table IEEE 802.3 CRC-32 précalculée
const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[i] = c >>> 0;
    }
    return table;
})();

export function computeCrc32(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    let crc = 0xffffffff;
    for (let i = 0; i < u8.length; i++) {
        crc = CRC32_TABLE[(crc ^ u8[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

export function isKaonaArchiveFileName(name) {
    return /\.kaonacreate$/i.test(String(name || '').trim());
}

export function isZipMagicBytes(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    return u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04;
}

function sanitizeZipSegment(raw, fallback = 'item') {
    const cleaned = String(raw || '')
        .replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_')
        .replace(/\s+/g, ' ')
        .trim();
    return cleaned.slice(0, 120) || fallback;
}

function guessMimeFromName(fileName, fallback = 'application/octet-stream') {
    const lower = String(fileName || '').toLowerCase();
    if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
    if (lower.endsWith('.webm')) return 'video/webm';
    if (lower.endsWith('.mov')) return 'video/quicktime';
    if (lower.endsWith('.mkv')) return 'video/x-matroska';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.svg')) return 'image/svg+xml';
    if (lower.endsWith('.wav')) return 'audio/wav';
    if (lower.endsWith('.mp3')) return 'audio/mpeg';
    if (lower.endsWith('.flac')) return 'audio/flac';
    if (lower.endsWith('.ogg') || lower.endsWith('.oga')) return 'audio/ogg';
    if (lower.endsWith('.m4a') || lower.endsWith('.aac')) return 'audio/mp4';
    if (lower.endsWith('.ttf')) return 'font/ttf';
    if (lower.endsWith('.otf')) return 'font/otf';
    if (lower.endsWith('.woff')) return 'font/woff';
    if (lower.endsWith('.woff2')) return 'font/woff2';
    if (lower.endsWith('.glb')) return 'model/gltf-binary';
    if (lower.endsWith('.gltf')) return 'model/gltf+json';
    if (lower.endsWith('.obj')) return 'text/plain';
    if (lower.endsWith('.json')) return 'application/json';
    return fallback;
}

async function toUint8Array(source) {
    if (!source) return new Uint8Array(0);
    if (source instanceof Uint8Array) return source;
    if (source instanceof ArrayBuffer) return new Uint8Array(source);
    if (ArrayBuffer.isView(source)) {
        return new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
    }
    if (typeof source.arrayBuffer === 'function') {
        const ab = await source.arrayBuffer();
        return new Uint8Array(ab);
    }
    return new Uint8Array(0);
}

function encodeDosDateTime(date = new Date()) {
    const year = Math.max(1980, Math.min(2107, date.getFullYear()));
    const dosTime = ((date.getHours() & 0x1f) << 11)
        | ((date.getMinutes() & 0x3f) << 5)
        | ((date.getSeconds() >> 1) & 0x1f);
    const dosDate = (((year - 1980) & 0x7f) << 9)
        | (((date.getMonth() + 1) & 0x0f) << 5)
        | (date.getDate() & 0x1f);
    return { dosTime, dosDate };
}

/**
 * Assemble une liste d'entrées `{ path, bytes }` en conteneur PKZIP standard (méthode 0 STORE, UTF-8).
 * Retourne un tableau de `Uint8Array` prêt à être transformé en `Blob` ou concaténé.
 */
// Limites du format ZIP classique (sans ZIP64) : au-delà, les champs 32 bits débordent
// et l'archive serait illisible. On refuse avec un message clair plutôt que de l'écrire.
const ZIP32_MAX_BYTES = 0xFFFFFFFF;
const ZIP32_MAX_ENTRIES = 0xFFFF;

function archiveTooLargeError() {
    return new Error('Projet trop volumineux pour une archive .kaonacreate (4 Go et 65 535 fichiers au maximum). Allège les médias ou exporte-les à part.');
}

export function buildStoreZipParts(entries, date = new Date()) {
    if (entries.length > ZIP32_MAX_ENTRIES) throw archiveTooLargeError();
    const encoder = new TextEncoder();
    const { dosTime, dosDate } = encodeDosDateTime(date);
    const parts = [];
    const centralRecords = [];
    let offset = 0;

    for (const entry of entries) {
        const pathBytes = encoder.encode(String(entry.path || '').replace(/^\/+/, ''));
        const data = entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes || 0);
        const crc = computeCrc32(data);
        if (data.byteLength >= ZIP32_MAX_BYTES || offset + 30 + pathBytes.length + data.byteLength >= ZIP32_MAX_BYTES) {
            throw archiveTooLargeError();
        }
        const size = data.byteLength >>> 0;

        // Local File Header (30 bytes + filename)
        const localHeader = new Uint8Array(30 + pathBytes.length);
        const lv = new DataView(localHeader.buffer);
        lv.setUint32(0, 0x04034b50, true);  // Local file header signature
        lv.setUint16(4, 20, true);          // Version needed to extract (2.0)
        lv.setUint16(6, 0x0800, true);      // Bit 11 = UTF-8 filename
        lv.setUint16(8, 0, true);           // Compression method 0 = STORE
        lv.setUint16(10, dosTime, true);
        lv.setUint16(12, dosDate, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, size, true);
        lv.setUint32(22, size, true);
        lv.setUint16(26, pathBytes.length, true);
        lv.setUint16(28, 0, true);
        localHeader.set(pathBytes, 30);

        // Central Directory File Header (46 bytes + filename)
        const centralHeader = new Uint8Array(46 + pathBytes.length);
        const cv = new DataView(centralHeader.buffer);
        cv.setUint32(0, 0x02014b50, true);  // Central directory signature
        cv.setUint16(4, 20, true);          // Version made by
        cv.setUint16(6, 20, true);          // Version needed
        cv.setUint16(8, 0x0800, true);      // UTF-8 flag
        cv.setUint16(10, 0, true);          // STORE
        cv.setUint16(12, dosTime, true);
        cv.setUint16(14, dosDate, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, size, true);
        cv.setUint32(24, size, true);
        cv.setUint16(28, pathBytes.length, true);
        cv.setUint16(30, 0, true);          // Extra len
        cv.setUint16(32, 0, true);          // Comment len
        cv.setUint16(34, 0, true);          // Disk number
        cv.setUint16(36, 0, true);          // Internal attrs
        cv.setUint32(38, 0, true);          // External attrs
        cv.setUint32(42, offset >>> 0, true);
        centralHeader.set(pathBytes, 46);

        parts.push(localHeader, data);
        centralRecords.push(centralHeader);
        offset += localHeader.byteLength + data.byteLength;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const rec of centralRecords) {
        parts.push(rec);
        centralSize += rec.byteLength;
    }
    if (centralOffset + centralSize + 22 >= ZIP32_MAX_BYTES) throw archiveTooLargeError();

    // End of Central Directory Record (22 bytes)
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, centralRecords.length, true);
    ev.setUint16(10, centralRecords.length, true);
    ev.setUint32(12, centralSize >>> 0, true);
    ev.setUint32(16, centralOffset >>> 0, true);
    ev.setUint16(20, 0, true);
    parts.push(eocd);

    return parts;
}

function concatUint8Parts(parts) {
    let total = 0;
    for (const p of parts) total += p.byteLength;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const p of parts) {
        out.set(p, pos);
        pos += p.byteLength;
    }
    return out;
}

/**
 * Construit les entrées ZIP d'un projet Kaona Create complet.
 */
async function collectArchiveZipEntries({
    project,
    filesMap = null,
    audioFilesMap = null,
    fontPayloads = [],
    thumbnailBytes = null,
    title = '',
    onProgress = null,
}) {
    if (!project || typeof project !== 'object') {
        throw new Error('Projet Kaona Frame invalide pour l’archivage.');
    }
    const encoder = new TextEncoder();
    const entries = [];
    const mediaIndex = [];
    const audioIndex = [];
    const fontIndex = [];

    const layers = Array.isArray(project.layers) ? project.layers : [];
    const audioClips = [];
    for (const track of project.audioTracks || []) {
        for (const clip of track?.clips || []) {
            if (clip?.id) audioClips.push(clip);
        }
    }

    const totalItems = layers.length + audioClips.length + (fontPayloads?.length || 0) + 1;
    let doneItems = 0;
    const report = (phase) => {
        doneItems += 1;
        onProgress?.({ phase, progress: Math.min(0.98, doneItems / Math.max(1, totalItems)) });
    };

    // 1. Médias visuels & 3D associés aux calques
    const getMedia = (id) => {
        if (!filesMap) return null;
        if (filesMap instanceof Map) return filesMap.get(id) || null;
        return filesMap[id] || null;
    };

    for (const layer of layers) {
        const file = getMedia(layer.id);
        if (file) {
            const rawName = file.name || layer.fileName || `${layer.id}.bin`;
            const safeName = sanitizeZipSegment(rawName, `${layer.id}.bin`);
            const zipPath = `media/${sanitizeZipSegment(layer.id, 'layer')}__${safeName}`;
            const bytes = await toUint8Array(file);
            if (bytes.byteLength > 0) {
                entries.push({ path: zipPath, bytes });
                mediaIndex.push({
                    layerId: layer.id,
                    zipPath,
                    fileName: rawName,
                    mimeType: file.type || guessMimeFromName(rawName),
                    size: bytes.byteLength,
                    lastModified: Number(file.lastModified) || Date.now(),
                });
            }
        }
        report('media');
    }

    // 2. Fichiers audio multipistes
    const getAudio = (id) => {
        if (!audioFilesMap) return null;
        if (audioFilesMap instanceof Map) return audioFilesMap.get(id) || null;
        return audioFilesMap[id] || null;
    };

    for (const clip of audioClips) {
        const file = getAudio(clip.id);
        if (file) {
            const rawName = file.name || clip.fileName || `${clip.id}.wav`;
            const safeName = sanitizeZipSegment(rawName, `${clip.id}.wav`);
            const zipPath = `audio/${sanitizeZipSegment(clip.id, 'clip')}__${safeName}`;
            const bytes = await toUint8Array(file);
            if (bytes.byteLength > 0) {
                entries.push({ path: zipPath, bytes });
                audioIndex.push({
                    clipId: clip.id,
                    zipPath,
                    fileName: rawName,
                    mimeType: file.type || guessMimeFromName(rawName, 'audio/wav'),
                    size: bytes.byteLength,
                    lastModified: Number(file.lastModified) || Date.now(),
                });
            }
        }
        report('audio');
    }

    // 3. Polices personnalisées embarquées
    for (const fp of fontPayloads || []) {
        if (!fp?.bytes || !fp?.family) continue;
        const bytes = await toUint8Array(fp.bytes);
        if (!bytes.byteLength) continue;
        const rawName = fp.fileName || `${fp.family}.ttf`;
        const zipPath = `fonts/${sanitizeZipSegment(fp.family, 'font')}__${sanitizeZipSegment(rawName, 'font.ttf')}`;
        entries.push({ path: zipPath, bytes });
        fontIndex.push({
            family: fp.family,
            zipPath,
            fileName: rawName,
            mimeType: fp.mimeType || guessMimeFromName(rawName, 'font/ttf'),
            size: bytes.byteLength,
        });
        report('fonts');
    }

    // 4. Vignette optionnelle
    let thumbPath = null;
    if (thumbnailBytes) {
        const tb = await toUint8Array(thumbnailBytes);
        if (tb.byteLength > 0) {
            thumbPath = 'thumb.jpg';
            entries.push({ path: thumbPath, bytes: tb });
        }
    }

    // 5. Manifeste & Project JSON (placés en tête d'archive pour inspection rapide)
    const manifest = {
        schema: ARCHIVE_SCHEMA,
        version: ARCHIVE_VERSION,
        createdAt: new Date().toISOString(),
        title: String(title || project.title || 'Kaona Frame Project'),
        mediaIndex,
        audioIndex,
        fontIndex,
        thumbPath,
    };

    const headerEntries = [
        { path: 'manifest.json', bytes: encoder.encode(JSON.stringify(manifest, null, 2)) },
        { path: 'project.json', bytes: encoder.encode(JSON.stringify(project, null, 2)) },
    ];
    report('finalize');
    onProgress?.({ phase: 'done', progress: 1 });

    return [...headerEntries, ...entries];
}

/**
 * Empaquette un projet complet en `Uint8Array` (`.kaonacreate`).
 */
export async function packKaonaProjectArchiveBytes(options) {
    const entries = await collectArchiveZipEntries(options);
    const parts = buildStoreZipParts(entries);
    return concatUint8Parts(parts);
}

/**
 * Empaquette un projet complet en `Blob` (`.kaonacreate`) sans copie contiguë géante en RAM.
 */
export async function packKaonaProjectArchiveBlob(options) {
    const entries = await collectArchiveZipEntries(options);
    const parts = buildStoreZipParts(entries);
    return new Blob(parts, { type: KAONA_ARCHIVE_MIME });
}

// Kaona Create écrit ses archives sans compression (STORE). Une entrée DEFLATE vient
// donc d'un autre outil : sa décompression est plafonnée (taille annoncée, et budget
// total par archive) pour qu'une « bombe zip » ne puisse pas saturer la mémoire.
// 256 Mio (au lieu de 1 Gio) pour les entrées DEFLATE d'une archive ; les
// archives de Kaona Create, en STORE, ne sont pas concernées.
export const MAX_INFLATED_BYTES_PER_ARCHIVE = 256 * 1024 * 1024; // 256 Mio
/** `project.json` et `manifest.json` au plus. */
export const MAX_ARCHIVE_JSON_BYTES = 64 * 1024 * 1024;
const MAX_MANIFEST_ITEMS = 4096;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Forme minimale d'une archive : `project.json` est un objet, `manifest.json` un objet ou
 * rien, et chaque entrée d'index (`mediaIndex`, `audioIndex`…) un objet aux champs texte bornés.
 * Les entrées mal formées sont écartées ; un `project.json` qui n'est pas un objet est refusé.
 */
export function validateArchiveShape(project, manifest) {
    if (!isPlainObject(project)) {
        throw new Error('Archive .kaonacreate invalide : project.json n’est pas un projet.');
    }
    if (!isPlainObject(manifest)) return { project, manifest: null };
    const text = (v, max) => (typeof v === 'string' && v.length <= max ? v : null);
    const id = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : text(v, 128)) ?? undefined;
    const clean = { ...manifest, thumbPath: text(manifest.thumbPath, 512) ?? undefined };
    for (const [key, value] of Object.entries(manifest)) {
        if (!/Index$/.test(key)) continue;
        clean[key] = (Array.isArray(value) ? value : [])
            .slice(0, MAX_MANIFEST_ITEMS)
            .filter((item) => isPlainObject(item) && text(item.zipPath, 512));
        clean[key] = clean[key].map((item) => ({
            ...item,
            zipPath: item.zipPath,
            layerId: id(item.layerId),
            clipId: id(item.clipId),
            family: text(item.family, 128) ?? undefined,
            fileName: text(item.fileName, 255) ?? undefined,
            mimeType: text(item.mimeType, 128) ?? undefined,
        }));
    }
    return { project, manifest: clean };
}

function zipBombError(entryPath) {
    return new Error(`Archive refusée : « ${entryPath} » se décompresse au-delà de la taille annoncée ou autorisée.`);
}

async function inflateRawBytes(compressedBytes, maxBytes, entryPath = '') {
    if (typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(compressedBytes).catch(() => {});
        writer.close().catch(() => {});
        const reader = ds.readable.getReader();
        const chunks = [];
        let total = 0;
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > maxBytes) {
                await reader.cancel().catch(() => {});
                throw zipBombError(entryPath);
            }
            chunks.push(value);
        }
        const out = new Uint8Array(total);
        let pos = 0;
        for (const c of chunks) {
            out.set(c, pos);
            pos += c.byteLength;
        }
        return out;
    }
    // Fallback Node.js pour tests unitaires éventuels avec entrées DEFLATE
    const zlibSpec = `node:${'zlib'}`;
    const zlib = await import(/* @vite-ignore */ zlibSpec);
    try {
        return new Uint8Array(zlib.inflateRawSync(compressedBytes, { maxOutputLength: Math.max(1, maxBytes) }));
    } catch (err) {
        if (err?.code === 'ERR_BUFFER_TOO_LARGE' || err instanceof RangeError) throw zipBombError(entryPath);
        throw err;
    }
}

/**
 * Extrait la table des fichiers d'un conteneur PKZIP (`Map<path, Uint8Array>`).
 */
export async function readZipEntriesMap(source) {
    const buf = await toUint8Array(source);
    if (!isZipMagicBytes(buf)) {
        throw new Error('Ce fichier n’est pas une archive .kaonacreate / PKZIP valide.');
    }
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const decoder = new TextDecoder('utf-8');

    // Recherche de l'End of Central Directory (EOCD 0x06054b50) depuis la fin
    let eocdOffset = -1;
    const minSearch = Math.max(0, buf.byteLength - 65558);
    for (let i = buf.byteLength - 22; i >= minSearch; i--) {
        if (view.getUint32(i, true) === 0x06054b50) {
            eocdOffset = i;
            break;
        }
    }
    if (eocdOffset < 0) {
        throw new Error('Archive .kaonacreate tronquée ou corrompue (EOCD introuvable).');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const centralOffset = view.getUint32(eocdOffset + 16, true);
    if (totalEntries === 0xFFFF || centralOffset === 0xFFFFFFFF) {
        throw new Error('Archive ZIP64 (plus de 4 Go ou de 65 535 fichiers) non prise en charge par Kaona Frame.');
    }
    if (centralOffset + totalEntries * 46 > buf.byteLength) {
        throw new Error('Archive .kaonacreate corrompue (répertoire central hors du fichier).');
    }
    const files = new Map();
    let inflatedBudget = MAX_INFLATED_BYTES_PER_ARCHIVE;

    let ptr = centralOffset;
    for (let idx = 0; idx < totalEntries; idx++) {
        if (ptr + 46 > buf.byteLength || view.getUint32(ptr, true) !== 0x02014b50) {
            throw new Error('Entrée du répertoire central ZIP invalide.');
        }
        const method = view.getUint16(ptr + 10, true);
        const compSize = view.getUint32(ptr + 20, true);
        const uncompSize = view.getUint32(ptr + 24, true);
        const nameLen = view.getUint16(ptr + 28, true);
        const extraLen = view.getUint16(ptr + 30, true);
        const commentLen = view.getUint16(ptr + 32, true);
        const localOffset = view.getUint32(ptr + 42, true);

        if (compSize === 0xFFFFFFFF || uncompSize === 0xFFFFFFFF || localOffset === 0xFFFFFFFF) {
            throw new Error('Archive ZIP64 (plus de 4 Go ou de 65 535 fichiers) non prise en charge par Kaona Frame.');
        }
        const nameBytes = buf.subarray(ptr + 46, ptr + 46 + nameLen);
        const entryPath = decoder.decode(nameBytes);
        ptr += 46 + nameLen + extraLen + commentLen;

        if (entryPath.endsWith('/')) continue;
        if (localOffset + 30 > buf.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
            throw new Error(`En-tête local ZIP invalide pour "${entryPath}".`);
        }
        const localNameLen = view.getUint16(localOffset + 26, true);
        const localExtraLen = view.getUint16(localOffset + 28, true);
        const dataStart = localOffset + 30 + localNameLen + localExtraLen;
        const dataEnd = dataStart + compSize;
        if (dataEnd > buf.byteLength) {
            throw new Error(`Données tronquées dans l’archive pour "${entryPath}".`);
        }
        // Vue sans copie sur l'archive : les médias ne sont copiés qu'une fois, dans leur File.
        const rawSlice = buf.subarray(dataStart, dataEnd);
        if (method === 0) {
            if (compSize !== uncompSize) {
                throw new Error(`Taille incohérente dans l’archive pour "${entryPath}".`);
            }
            files.set(entryPath, rawSlice);
        } else if (method === 8) {
            const limit = Math.min(uncompSize, inflatedBudget);
            const inflated = await inflateRawBytes(rawSlice, limit, entryPath);
            if (inflated.byteLength !== uncompSize) throw zipBombError(entryPath);
            inflatedBudget -= inflated.byteLength;
            files.set(entryPath, inflated);
        } else {
            throw new Error(`Méthode de compression ZIP #${method} non prise en charge pour "${entryPath}".`);
        }
    }

    return files;
}

function makeRehydratedFile(bytes, fileName, mimeType, lastModified) {
    const safeName = String(fileName || 'media.bin');
    const type = mimeType || guessMimeFromName(safeName);
    if (typeof File !== 'undefined') {
        return new File([bytes], safeName, {
            type,
            lastModified: Number(lastModified) || Date.now(),
        });
    }
    const blob = new Blob([bytes], { type });
    blob.name = safeName;
    blob.lastModified = Number(lastModified) || Date.now();
    return blob;
}

/**
 * Décompresse et réhydrate une archive `.kaonacreate` :
 * retourne `{ manifest, project, mediaFiles: Map<layerId, File>, audioFiles: Map<clipId, File>, fonts, thumbnailBytes }`.
 */
export async function unpackKaonaProjectArchive(source) {
    const entriesMap = await readZipEntriesMap(source);
    const decoder = new TextDecoder('utf-8');

    const projectBytes = entriesMap.get('project.json');
    if (!projectBytes) {
        throw new Error('Archive .kaonacreate invalide : project.json manquant.');
    }
    if (projectBytes.byteLength > MAX_ARCHIVE_JSON_BYTES) {
        throw new Error('Archive .kaonacreate invalide : project.json trop volumineux.');
    }
    let manifest = null;
    const manifestBytes = entriesMap.get('manifest.json');
    if (manifestBytes && manifestBytes.byteLength <= MAX_ARCHIVE_JSON_BYTES) {
        try {
            manifest = JSON.parse(decoder.decode(manifestBytes));
        } catch {
            manifest = null;
        }
    }
    // Forme vérifiée avant toute réhydratation.
    let project;
    ({ project, manifest } = validateArchiveShape(JSON.parse(decoder.decode(projectBytes)), manifest));

    const mediaFiles = new Map();
    for (const item of manifest?.mediaIndex || []) {
        const b = entriesMap.get(item.zipPath);
        if (b && item.layerId) {
            mediaFiles.set(
                item.layerId,
                makeRehydratedFile(b, item.fileName, item.mimeType, item.lastModified),
            );
        }
    }

    const audioFiles = new Map();
    for (const item of manifest?.audioIndex || []) {
        const b = entriesMap.get(item.zipPath);
        if (b && item.clipId) {
            audioFiles.set(
                item.clipId,
                makeRehydratedFile(b, item.fileName, item.mimeType, item.lastModified),
            );
        }
    }

    const fonts = [];
    for (const item of manifest?.fontIndex || []) {
        const b = entriesMap.get(item.zipPath);
        if (b && item.family) {
            fonts.push({
                family: item.family,
                fileName: item.fileName || `${item.family}.ttf`,
                mimeType: item.mimeType || 'font/ttf',
                bytes: b.slice(),
            });
        }
    }

    const thumbEntry = manifest?.thumbPath ? entriesMap.get(manifest.thumbPath) : null;
    const thumbnailBytes = thumbEntry ? thumbEntry.slice() : null;

    return {
        manifest: manifest || { schema: ARCHIVE_SCHEMA, version: ARCHIVE_VERSION },
        project,
        mediaFiles,
        audioFiles,
        fonts,
        thumbnailBytes,
    };
}

/**
 * Routeur universel de fichiers déposés (Smart Drag & Drop — Chantier #3 — Kaona Create v1.11.0).
 * Identifie instantanément la famille métier de n'importe quel fichier glissé sur la fenêtre :
 *   - `'archive'`     : `.kaonacreate` (archive portable tout-en-un)
 *   - `'subtitles'`   : `.srt`, `.vtt`, `.lrc` (sous-titres / paroles synchronisées)
 *   - `'font'`        : `.ttf`, `.otf`, `.woff`, `.woff2` (police typographique personnalisée)
 *   - `'lut'`         : `.cube` (LUT colorimétrique 3D/1D)
 *   - `'model3d'`     : `.glb`, `.gltf`, `.obj` (maillage 3D temps réel)
 *   - `'projectJson'` : `.json` (projet JSON Kaona Create)
 *   - `'audio'`       : `.wav`, `.flac`, `.mp3`, `.m4a`, `.ogg`, `.aac`, `.opus`, `.aiff` ou `audio/*`
 *   - `'visual'`      : `.mp4`, `.mov`, `.webm`, `.mkv`, `.png`, `.jpg`, `.webp`, `.gif`, `.avif`, `.svg` ou `video/*` / `image/*`
 */
export function classifyStudioDroppedFile(fileName, mimeType = '') {
    const name = String(fileName || '').trim().toLowerCase();
    const mime = String(mimeType || '').trim().toLowerCase();

    if (name.endsWith('.kaonacreate')) return 'archive';
    if (/\.(srt|vtt|lrc)$/i.test(name)) return 'subtitles';
    if (/\.(ttf|otf|woff2?)$/i.test(name)) return 'font';
    if (name.endsWith('.cube')) return 'lut';
    if (/\.(glb|gltf|obj)$/i.test(name)) return 'model3d';
    if (name.endsWith('.json')) return 'projectJson';
    if (mime.startsWith('audio/') || /\.(wav|flac|mp3|m4a|ogg|oga|aac|opus|aif|aiff|wma)$/i.test(name)) return 'audio';
    if (
        mime.startsWith('video/')
        || mime.startsWith('image/')
        || /\.(mp4|m4v|mov|webm|mkv|avi|png|jpe?g|webp|gif|avif|svg)$/i.test(name)
    ) {
        return 'visual';
    }
    return 'unknown';
}
