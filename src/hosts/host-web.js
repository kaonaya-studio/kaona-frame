// Plateforme Web (navigateur / Vite dev) avec la même surface que host-tauri.js.
// Permet d'importer de vrais fichiers locaux (.dng, .jpg, .png, .tiff, .xmp, .cube)
// via un sélecteur de fichiers, d'inspecter le SubIFD 0 des DNG (compression 52546 vs 7),
// et de télécharger les exports JPEG / PNG / TIFF 16-bit + sidecars .xmp.

import { createLocalDb } from '../db/local-db.js';
import { inspectDngAndExtractPreview } from './dng-parser-js.js';
import { encodeTiffRgb } from './tiff-writer.js';

function pickBrowserFiles({ accept = '', multiple = true, directory = false } = {}) {
    return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        if (accept) input.accept = accept;
        input.multiple = multiple;
        if (directory) input.webkitdirectory = true;
        input.onchange = () => {
            resolve(Array.from(input.files || []));
        };
        input.oncancel = () => resolve([]);
        input.click();
    });
}

async function fileToCatalogEntry(file, folderLabel = 'Import Navigateur') {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const isDng = ext === 'dng';
    const isRaw = ['cr2', 'cr3', 'arw', 'nef', 'raf', 'rw2', 'orf'].includes(ext);
    const isTiff = ext === 'tif' || ext === 'tiff';

    let format = 'JPEG';
    if (isDng) format = 'DNG';
    else if (isRaw) format = 'RAW';
    else if (isTiff) format = 'TIFF';
    else if (ext === 'png') format = 'PNG';

    let dngCompression = null;
    let width = 0;
    let height = 0;
    let cameraMake = '';
    let cameraModel = '';
    let lensModel = '';
    let focalLength = null;
    let aperture = null;
    let shutterSpeed = '';
    let iso = null;
    let previewUrl = '';

    if (isDng || isRaw || isTiff) {
        const buf = await file.arrayBuffer();
        const info = inspectDngAndExtractPreview(buf);
        if (info) {
            dngCompression = info.dngCompression;
            width = info.width || 4032;
            height = info.height || 3024;
            cameraMake = info.cameraMake || (isDng ? 'Apple' : '');
            cameraModel = info.cameraModel || (isDng ? 'iPhone ProRAW' : '');
            lensModel = info.lensModel || '';
            focalLength = info.focalLength;
            aperture = info.aperture;
            shutterSpeed = info.shutterSpeed || '';
            iso = info.iso;
            if (info.previewJpegBytes) {
                const blob = new Blob([info.previewJpegBytes], { type: 'image/jpeg' });
                previewUrl = URL.createObjectURL(blob);
            }
        }
    }

    if (!previewUrl) {
        previewUrl = URL.createObjectURL(file);
    }

    // Try reading image dimensions if not set
    if (!width || !height) {
        try {
            const dims = await new Promise((res) => {
                const img = new Image();
                img.onload = () => res({ w: img.naturalWidth, h: img.naturalHeight });
                img.onerror = () => res({ w: 1920, h: 1280 });
                img.src = previewUrl;
            });
            width = dims.w;
            height = dims.h;
        } catch {
            width = 1920;
            height = 1280;
        }
    }

    const folderPath = file.webkitRelativePath
        ? 'E:\\Photos\\' + file.webkitRelativePath.split('/')[0]
        : `E:\\Photos\\${folderLabel}`;

    return {
        id: 'photo:web-' + file.name + '-' + file.size,
        filePath: `${folderPath}\\${file.name}`,
        fileName: file.name,
        folder: folderPath,
        format,
        dngCompression,
        previewPath: previewUrl,
        thumbPath: previewUrl,
        width,
        height,
        fileSize: file.size || 0,
        capturedAt: file.lastModified || Date.now(),
        cameraMake: cameraMake || 'Appareil Photo',
        cameraModel: cameraModel || format,
        lensModel: lensModel || '24–70 mm f/2.8',
        focalLength: focalLength || 35,
        aperture: aperture || 2.8,
        shutterSpeed: shutterSpeed || '1/250 s',
        iso: iso || 100,
    };
}

function detectBrowserOs() {
    if (typeof navigator === 'undefined') return 'windows';
    const ua = `${navigator.userAgent || ''} ${navigator.platform || ''}`;
    if (/Mac|iPod|iPhone|iPad/i.test(ua)) return 'macos';
    if (/Linux|Ubuntu|X11|Wayland/i.test(ua)) return 'linux';
    return 'windows';
}

export async function createWebPlatform() {
    let pendingFiles = [];
    let secondWinRef = null;

    return {
        kind: 'web',
        os: detectBrowserOs(),
        desktop: true,
        fetchImpl: (...a) => fetch(...a),

        async openDb() {
            return createLocalDb({ storageKey: 'kaona-darkroom:db:v1' });
        },

        async pickFolders() {
            const files = await pickBrowserFiles({ directory: true, multiple: true });
            const valid = files.filter((f) => /\.(dng|cr2|cr3|arw|nef|raf|rw2|orf|jpe?g|png|tiff?)$/i.test(f.name));
            if (!valid.length) return [];
            pendingFiles = valid;
            const folderName = valid[0].webkitRelativePath
                ? 'E:\\Photos\\' + valid[0].webkitRelativePath.split('/')[0]
                : 'E:\\Photos\\Dossier Importé';
            return [folderName];
        },

        async pickPhotoFiles() {
            const files = await pickBrowserFiles({
                accept: '.psd,.PSD,.dng,.DNG,.cr2,.cr3,.arw,.nef,.raf,.jpg,.jpeg,.png,.tif,.tiff,.webp',
                multiple: true,
            });
            if (!files.length) return [];
            pendingFiles = files;
            return files;
        },

        async pickPresetFiles() {
            const files = await pickBrowserFiles({
                accept: '.xmp,.XMP,.cube,.CUBE,.json',
                multiple: true,
            });
            const out = [];
            for (const f of files) {
                const text = await f.text();
                out.push({ path: f.name, name: f.name, text });
            }
            return out;
        },

        async scanPaths(paths, onProgress) {
            const filesToScan = (Array.isArray(paths) && paths.length && typeof File !== 'undefined' && paths[0] instanceof File)
                ? paths
                : pendingFiles;
            const photos = [];
            const total = filesToScan.length;
            for (let i = 0; i < total; i++) {
                if (onProgress) onProgress({ done: i + 1, total, current: filesToScan[i].name });
                const entry = await fileToCatalogEntry(filesToScan[i]);
                photos.push(entry);
            }
            pendingFiles = [];
            return { photos, errors: [] };
        },

        async onFileDrop() {
            return () => {};
        },

        async detectDefaultPhotoFolders() {
            return [];
        },

        async watchFolders() {
            return () => {};
        },

        async onMenuAction() {
            return () => {};
        },

        async takePendingOpenFiles() {
            return [];
        },

        async onOpenFiles() {
            return () => {};
        },

        async readTextFile() {
            return '';
        },

        async readBinaryFile() {
            return new Uint8Array(0);
        },

        async deleteSourceFile() {
            return false;
        },

        async listRecentPsdFiles() {
            return [];
        },

        async pickPsdFile() {
            const files = await pickBrowserFiles({
                accept: '.psd,.PSD,.psb,.PSB,.ora,.ORA,.xcf,.XCF,.kra,.KRA,.pdn,.PDN,.afphoto,.AFPHOTO,.hdr,.HDR,.exr,.EXR,.fits,.FITS,image/*',
                multiple: true,
            });
            if (!files.length) return null;
            const items = [];
            for (const f of files) {
                const bytes = new Uint8Array(await f.arrayBuffer());
                items.push({ path: f.name, name: f.name, bytes });
            }
            return { ...items[0], items };
        },

        async listSystemFonts() {
            if (typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function') {
                try {
                    const fonts = await window.queryLocalFonts();
                    return [...new Set(fonts.map((f) => f.family).filter(Boolean))].sort();
                } catch {
                    // Fallback below
                }
            }
            return [
                'Arial', 'Bahnschrift', 'Calibri', 'Cambria', 'Consolas', 'Courier New',
                'Garamond', 'Georgia', 'Helvetica Neue', 'Impact', 'Inter', 'Palatino Linotype',
                'Segoe UI', 'Times New Roman', 'Trebuchet MS', 'Verdana',
            ];
        },

        async exportKaonaSharedLut(name, cubeText) {
            const safe = name.toLowerCase().endsWith('.cube') ? name : `${name}.cube`;
            return this.saveTextFile(safe, cubeText);
        },

        async listKaonaSharedLuts() {
            return [];
        },

        async pickAdobeResourceFiles(extensions = ['abr', 'aco', 'ase', 'asl', 'atn', 'grd', 'pat', 'icc', 'ttf', 'otf', 'woff2']) {
            const accept = extensions.map((e) => `.${e.replace(/^\./, '')}`).join(',');
            const files = await pickBrowserFiles({ accept, multiple: true });
            const items = [];
            for (const f of files) {
                const bytes = new Uint8Array(await f.arrayBuffer());
                items.push({
                    path: f.name,
                    name: f.name,
                    ext: (f.name.split('.').pop() || '').toLowerCase(),
                    bytes,
                });
            }
            return items;
        },

        async pickLookReferenceMedia() {
            const files = await pickBrowserFiles({
                accept: 'image/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v',
                multiple: false,
            });
            const f = files[0];
            if (!f) return null;
            const ext = (f.name.split('.').pop() || '').toLowerCase();
            const isVideo = f.type.startsWith('video/') || ['mp4', 'mov', 'webm', 'm4v'].includes(ext);
            return {
                path: f.name,
                name: f.name,
                ext,
                isVideo,
                url: URL.createObjectURL(f),
                file: f,
            };
        },

        async revealInFileManager() {
            throw new Error('Disponible uniquement dans l’application de bureau Kaona Frame.');
        },

        async toggleFullscreen() {
            if (!document.fullscreenElement) {
                await document.documentElement.requestFullscreen?.();
                return true;
            }
            await document.exitFullscreen?.();
            return false;
        },

        async minimizeWindow() {},

        async toggleMaximizeWindow() {
            return this.toggleFullscreen();
        },

        async isWindowMaximized() {
            return Boolean(document.fullscreenElement);
        },

        async closeWindow() {
            window.close?.();
        },

        async startWindowDrag() {},

        fileUrl(path) {
            return path || '';
        },

        async saveTextFile(suggestedName, contents) {
            const blob = new Blob([contents], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = suggestedName;
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            return suggestedName;
        },

        // Pas de fichier à côté de la photo dans un navigateur : rien n'est écrit (appliquer un look ne
        // doit jamais télécharger de .xmp). Seul l'export .xmp explicite télécharge un fichier.
        async writeXmpSidecar() {
            return null;
        },

        async exportVideoFile(suggestedName, bytes) {
            const type = /\.webm$/i.test(suggestedName) ? 'video/webm' : 'video/mp4';
            const url = URL.createObjectURL(new Blob([bytes], { type }));
            const a = document.createElement('a');
            a.href = url;
            a.download = suggestedName;
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 2000);
            return suggestedName;
        },

        async exportPhotoFile({ suggestedName, binaryBytes, xmpText }) {
            const blob = new Blob([binaryBytes], { type: 'application/octet-stream' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = suggestedName;
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);

            if (xmpText) {
                const xmpName = suggestedName.replace(/\.[^.]+$/, '') + '.xmp';
                await this.saveTextFile(xmpName, xmpText);
            }
            return suggestedName;
        },

        encodeTiffRgb,

        async convertDngTo14() {
            throw new Error('La conversion Adobe DNG Converter nécessite l’application de bureau Tauri.');
        },

        async pickLrcatFile() {
            return null;
        },

        async importLrcatCatalog() {
            throw new Error('L’import direct de base SQLite .lrcat nécessite l’application de bureau Kaona Frame.');
        },

        async pickGpxFile() {
            const files = await pickBrowserFiles({ accept: '.gpx,.GPX,.xml', multiple: false });
            const f = files[0];
            if (!f) return null;
            const text = await f.text();
            return { path: f.name, name: f.name, text };
        },

        async exportKaonaCreateBundle({ projectName, manifestJson }) {
            const safe = `${projectName || 'Kaona-Composition'}-create-bundle.json`;
            await this.saveTextFile(safe, manifestJson);
            return {
                projectName: projectName || 'Kaona-Composition',
                bundleDir: safe,
                manifestPath: safe,
                layerCount: 0,
            };
        },

        async listKaonaCreateBundles() {
            return [];
        },

        async developRawSensorRgba16f() {
            throw new Error('Le dématriçage capteur 16-bit natif nécessite le moteur Rust Tauri.');
        },

        async inspectRawSensorInfo() {
            return null;
        },

        async batchRenameFilesOnDisk(items = []) {
            return {
                renamed: items.map((it) => ({
                    id: it.id,
                    oldPath: it.oldPath,
                    newPath: it.newFileName,
                    newFileName: it.newFileName,
                    xmpRenamed: false,
                })),
                errors: [],
            };
        },

        async checkAndRelinkMissingFiles() {
            return { missing: [], relinked: {} };
        },

        async pickFolder() {
            return null;
        },

        async pickSvgFile() {
            const files = await pickBrowserFiles({ accept: '.svg,.SVG,image/svg+xml', multiple: true });
            const out = [];
            for (const f of files) {
                out.push({ path: f.name, name: f.name, text: await f.text() });
            }
            return out;
        },

        async openExternal(url) {
            window.open(url, '_blank', 'noopener,noreferrer');
        },

        async getSystemLocale() {
            return (typeof navigator !== 'undefined' && navigator.language) ? navigator.language : 'en-US';
        },

        async pickSaveFilePath({ defaultPath = 'Document.psd' } = {}) {
            return defaultPath;
        },

        async writeBinaryFileAtomic(path, bytes) {
            const suggestedName = String(path || 'Document.psd').split(/[\\/]/).pop() || 'Document.psd';
            await this.exportPhotoFile({ suggestedName, binaryBytes: bytes, xmpText: null });
            return path || suggestedName;
        },

        async writeTextFileAtomic(path, contents) {
            const suggestedName = String(path || 'Document.xmp').split(/[\\/]/).pop() || 'Document.xmp';
            await this.saveTextFile(suggestedName, contents);
            return path || suggestedName;
        },

        async detectRemovableDcimVolumes() {
            return [];
        },

        async transferImportFiles({ items = [] } = {}) {
            return {
                transferred: items.map((it) => ({
                    sourcePath: it.sourcePath,
                    finalPath: it.sourcePath,
                    sha256Prefix: 'web-local',
                    action: 'added-in-place',
                })),
                skippedDuplicates: [],
                errors: [],
            };
        },

        async openSecondDisplayWindow() {
            if (typeof window === 'undefined') return false;
            if (secondWinRef && !secondWinRef.closed) {
                secondWinRef.focus();
                return true;
            }
            secondWinRef = window.open('?secondDisplay=1', 'kaona-second-display', 'width=1280,height=820');
            return Boolean(secondWinRef);
        },

        async closeSecondDisplayWindow() {
            if (secondWinRef && !secondWinRef.closed) {
                secondWinRef.close();
                secondWinRef = null;
                return true;
            }
            return false;
        },

        async installUpdatePackage(url) {
            this.openExternal(url);
            return url;
        },

        async getLaunchAtStartup() {
            try {
                return localStorage.getItem('kaona:launch_at_startup') === '1';
            } catch {
                return false;
            }
        },

        async setLaunchAtStartup(enabled) {
            try {
                localStorage.setItem('kaona:launch_at_startup', enabled ? '1' : '0');
            } catch {
                // ignore
            }
            return Boolean(enabled);
        },
    };
}
