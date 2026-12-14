// Extracteur asynchrone non-bloquant de vignettes Filmstrip NLE (Chantier #7 — Kaona Create v1.9.0).
//
// Utilise `mediabunny` (`CanvasSink` WebCodecs indépendant) pour décoder quelques vignettes
// basse résolution (96×54) d'un fichier vidéo en tâche de fond SANS jamais solliciter ni déplacer
// la tête de lecture de l'élément `<video>` de l'aperçu WebGL2 temps réel.

const FILMSTRIP_CACHE = new Map();
const INFLIGHT_MAP = new Map();
const MAX_CACHE_ENTRIES = 64;
const THUMB_W = 96;
const THUMB_H = 54;

let activeWorkers = 0;
const MAX_CONCURRENT = 2;
const queue = [];

function runWithConcurrency(taskFn) {
    return new Promise((resolve, reject) => {
        const execute = async () => {
            activeWorkers += 1;
            try {
                resolve(await taskFn());
            } catch (err) {
                reject(err);
            } finally {
                activeWorkers = Math.max(0, activeWorkers - 1);
                const next = queue.shift();
                if (next) next();
            }
        };
        if (activeWorkers < MAX_CONCURRENT) {
            execute();
        } else {
            queue.push(execute);
        }
    });
}

export function getFilmstripCacheKey(file, count = 8) {
    if (!file) return '';
    return `${file.name || 'media'}:${Number(file.size) || 0}:${Number(file.lastModified) || 0}:${count}`;
}

export function getCachedFilmstrip(file, count = 8) {
    const key = getFilmstripCacheKey(file, count);
    return key ? (FILMSTRIP_CACHE.get(key) || null) : null;
}

function storeInCache(key, entry) {
    if (!key || !entry) return;
    if (FILMSTRIP_CACHE.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = FILMSTRIP_CACHE.keys().next().value;
        if (oldestKey) FILMSTRIP_CACHE.delete(oldestKey);
    }
    FILMSTRIP_CACHE.set(key, entry);
}

function createThumbCanvas() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = THUMB_W;
    c.height = THUMB_H;
    return c;
}

function drawCoverThumb(source, srcW, srcH) {
    const c = createThumbCanvas();
    if (!c || !source) return null;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const sw = Math.max(1, Number(srcW) || THUMB_W);
    const sh = Math.max(1, Number(srcH) || THUMB_H);
    const scale = Math.max(THUMB_W / sw, THUMB_H / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = (THUMB_W - dw) * 0.5;
    const dy = (THUMB_H - dh) * 0.5;
    ctx.drawImage(source, dx, dy, dw, dh);
    return c;
}

async function decodeImageThumb(file) {
    if (typeof createImageBitmap === 'function') {
        const bmp = await createImageBitmap(file);
        try {
            const c = drawCoverThumb(bmp, bmp.width, bmp.height);
            return c ? { frames: [c], duration: 0 } : null;
        } finally {
            bmp.close?.();
        }
    }
    if (typeof Image !== 'undefined' && typeof URL !== 'undefined') {
        const url = URL.createObjectURL(file);
        try {
            const img = await new Promise((resolve, reject) => {
                const el = new Image();
                el.onload = () => resolve(el);
                el.onerror = reject;
                el.src = url;
            });
            const c = drawCoverThumb(img, img.naturalWidth, img.naturalHeight);
            return c ? { frames: [c], duration: 0 } : null;
        } finally {
            URL.revokeObjectURL(url);
        }
    }
    return null;
}

async function decodeVideoFilmstripMediabunny(file, count = 8) {
    const { ALL_FORMATS, BlobSource, CanvasSink, Input } = await import('mediabunny');
    const input = new Input({
        source: new BlobSource(file),
        formats: ALL_FORMATS,
    });
    try {
        const vTrack = await input.getPrimaryVideoTrack();
        if (!vTrack) return null;
        const canDec = await vTrack.canDecode().catch(() => false);
        if (!canDec) return null;

        const duration = Math.max(0.05, Number(await input.computeDuration()) || 4);
        const sampleCount = Math.max(2, Math.min(14, Math.round(count)));
        const timestamps = [];
        for (let i = 0; i < sampleCount; i++) {
            const u = (i + 0.5) / sampleCount;
            timestamps.push(Math.min(Math.max(0, duration - 0.02), u * duration));
        }

        const sink = new CanvasSink(vTrack, {
            width: THUMB_W * 2,
            fit: 'contain',
            poolSize: 2,
        });

        const frames = [];
        for await (const wrapped of sink.canvasesAtTimestamps(timestamps)) {
            if (wrapped?.canvas) {
                const c = drawCoverThumb(wrapped.canvas, wrapped.canvas.width, wrapped.canvas.height);
                if (c) frames.push(c);
            }
        }
        if (!frames.length) return null;
        return { frames, duration };
    } finally {
        input.dispose?.();
    }
}

/**
 * Extrait un ruban de vignettes (`frames: HTMLCanvasElement[]`) pour un média `video` ou `image`.
 */
export async function extractMediaFilmstrip(file, kind = 'video', count = 8) {
    if (!file || typeof document === 'undefined') return null;
    if (kind !== 'video' && kind !== 'image') return null;

    const key = getFilmstripCacheKey(file, kind === 'image' ? 1 : count);
    const cached = FILMSTRIP_CACHE.get(key);
    if (cached) return cached;
    if (INFLIGHT_MAP.has(key)) return INFLIGHT_MAP.get(key);

    const promise = runWithConcurrency(async () => {
        try {
            const result = kind === 'image'
                ? await decodeImageThumb(file)
                : await decodeVideoFilmstripMediabunny(file, count);
            if (result && result.frames?.length) {
                storeInCache(key, result);
                return result;
            }
            return null;
        } catch {
            return null;
        } finally {
            INFLIGHT_MAP.delete(key);
        }
    });

    INFLIGHT_MAP.set(key, promise);
    return promise;
}
