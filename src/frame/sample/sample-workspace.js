// Espace Sample de Kaona Frame (socle ex-Kaona Sample Color & Audio Pro), chargé à la demande.
// - Deviner le grade (mode par défaut) : une image ou une vidéo de référence, sans
//   l'original non étalonné ; l'étalonnage appliqué est estimé (blind-grade.js) et cuit en .cube.
// - Paire avant/après et look de référence (modes secondaires) : reconstruire une LUT .cube.
// Chaque LUT peut être enregistrée en .cube ou ajoutée à la bibliothèque (Develop & Motion).
// Ajoutée à la bibliothèque, elle devient un look ÉDITABLE (principe .cube + .xmp de Kaona Lens) :
// - Deviner le grade : les réglages estimés (dosés par l'intensité) sont enregistrés avec le .cube ;
// - Paire / Référence : la LUT est décomposée en réglages (lut-decompose.js), avec une LUT
//   résiduelle si la décomposition seule s'écarte trop (et reste plat si même ainsi l'écart est trop grand).
// Appliqué dans Develop, le look charge ces réglages dans les curseurs, courbes et TSL.
//
// Entrées du mode « Deviner le grade » :
// - bouton Choisir (image/*, video/*), glisser-déposer HTML5 sur l'espace, Ctrl+V d'une image
//   du presse-papiers (écouteur `paste` posé sur `document` tant que l'espace est monté) ;
// - fichiers venus de l'hôte (dépôt natif Tauri sur la fenêtre) : main.js envoie sur l'élément
//   hôte un `CustomEvent('kaona-frame-drop', { detail: { items: [{ name, mime, bytes: Uint8Array }] } })`.
//   Le premier élément image ou vidéo est traité exactement comme un dépôt (le mode bascule
//   sur « Deviner le grade » si besoin). `mime` peut être vide : l'extension du nom sert alors.
// Les écouteurs `paste` et `kaona-frame-drop` sont retirés au démontage (fonction renvoyée).

import { addLutToLibrary, isEditableLibraryLook } from '../lut-library.js';
import { iconSvg } from '../../ui/icons.js';
import { flyToTarget } from '../../services/kaona-kit-bridge.js';
import { applyLutToRgba, solveLookLutFromReference, solveReverseLutFromPair } from './reverse-lut.js';
import {
    bakeGradeLut,
    buildNeutralChart,
    estimateGradeFromFrames,
    evaluateFrame,
    scaleGradeSettings,
    videoSampleTimes,
} from './blind-grade.js';
import { decomposeLutToSettings } from './lut-decompose.js';

const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const MAX_EDGE = 1600;
const ANALYSIS_EDGE = 960;
const VIDEO_FRAME_COUNT = 20;
const SEEK_TIMEOUT_MS = 4000;
const META_TIMEOUT_MS = 15000;

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|ogv)$/i;
const MIME_BY_EXT = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
    bmp: 'image/bmp', avif: 'image/avif', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime',
    webm: 'video/webm', mkv: 'video/x-matroska', ogv: 'video/ogg',
};

const session = {
    mode: 'guess', // 'guess' | 'pair' | 'reference'
    images: { before: null, after: null, reference: null }, // { name, width, height, rgba }
    lut: null,
    libraryId: null,
    status: '',
    guess: {
        source: null, // { name, kind: 'image' | 'video', width, height, rgba, frames, rejected }
        estimate: null,
        strength: 100, // %
        previewTarget: null, // image choisie pour l'aperçu, sinon mire neutre
        busy: false,
        job: 0,
    },
};

let neutralChart = null;
function previewTarget() {
    if (session.guess.previewTarget) return session.guess.previewTarget;
    if (!neutralChart) {
        const c = buildNeutralChart(640, 360);
        neutralChart = { name: 'chart', width: c.width, height: c.height, rgba: c.data };
    }
    return neutralChart;
}

function fileKind(file) {
    const type = String(file?.type || '');
    const name = String(file?.name || '');
    if (type.startsWith('video/') || (!type && VIDEO_EXT.test(name))) return 'video';
    if (type.startsWith('image/') || (!type && IMAGE_EXT.test(name))) return 'image';
    if (VIDEO_EXT.test(name)) return 'video';
    if (IMAGE_EXT.test(name)) return 'image';
    return null;
}

function mimeFor(name, mime) {
    if (mime) return mime;
    const ext = String(name || '').split('.').pop().toLowerCase();
    return MIME_BY_EXT[ext] || '';
}

function drawToRgba(source, srcWidth, srcHeight, maxEdge) {
    const scale = Math.min(1, maxEdge / Math.max(srcWidth, srcHeight));
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0, width, height);
    return { width, height, scale, rgba: ctx.getImageData(0, 0, width, height).data };
}

async function decodeImageFile(file, maxEdge = MAX_EDGE) {
    const bitmap = await createImageBitmap(file);
    const { width, height, scale, rgba } = drawToRgba(bitmap, bitmap.width, bitmap.height, maxEdge);
    bitmap.close?.();
    return {
        name: file.name,
        width,
        height,
        sourceWidth: Math.round(width / scale),
        sourceHeight: Math.round(height / scale),
        rgba,
    };
}

function waitForEvent(target, name, timeoutMs) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { cleanup(); reject(new Error(`timeout:${name}`)); }, timeoutMs);
        const onOk = () => { cleanup(); resolve(); };
        const onErr = () => { cleanup(); reject(new Error(`error:${name}`)); };
        const cleanup = () => {
            clearTimeout(timer);
            target.removeEventListener(name, onOk);
            target.removeEventListener('error', onErr);
        };
        target.addEventListener(name, onOk, { once: true });
        target.addEventListener('error', onErr, { once: true });
    });
}

/**
 * Extrait ~20 images d'une vidéo entre 3 % et 97 % de sa durée et écarte les fondus au noir /
 * au blanc et les aplats (seuils d'engine.py). Si toutes sont écartées (scène de nuit), on les garde.
 */
async function decodeVideoFrames(file, isCancelled) {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    try {
        video.src = url;
        await waitForEvent(video, 'loadeddata', META_TIMEOUT_MS);
        let duration = video.duration;
        if (!Number.isFinite(duration) || duration <= 0) {
            // Certains conteneurs (webm enregistrés) n'annoncent pas leur durée : on la force.
            try {
                video.currentTime = 1e7;
                await waitForEvent(video, 'seeked', SEEK_TIMEOUT_MS);
                duration = video.duration;
            } catch { /* on se contente de la première image */ }
        }
        const times = Number.isFinite(duration) && duration > 0 ? videoSampleTimes(duration, VIDEO_FRAME_COUNT) : [0];
        const kept = [];
        const all = [];
        for (const time of times) {
            if (isCancelled()) return null;
            try {
                if (Math.abs(video.currentTime - time) > 1e-3) {
                    video.currentTime = time;
                    await waitForEvent(video, 'seeked', SEEK_TIMEOUT_MS);
                }
            } catch {
                continue;
            }
            if (!video.videoWidth || !video.videoHeight) continue;
            const { width, height, rgba } = drawToRgba(video, video.videoWidth, video.videoHeight, ANALYSIS_EDGE);
            const frame = { data: rgba, width, height };
            const info = evaluateFrame(frame);
            frame.rect = info.rect;
            all.push(frame);
            if (info.usable) kept.push(frame);
        }
        if (!all.length) throw new Error('Aucune image lisible dans la vidéo.');
        return { frames: kept.length ? kept : all, rejected: kept.length ? all.length - kept.length : 0, total: all.length };
    } finally {
        video.removeAttribute('src');
        try { video.load(); } catch { /* rien */ }
        URL.revokeObjectURL(url);
    }
}

function drawRgba(canvas, img, rgba = img.rgba) {
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), img.width, img.height), 0, 0);
}

function slotHtml(slot, label, t) {
    const img = session.images[slot];
    return `
        <div class="frame-ws__slot" data-sample-slot="${slot}">
            <span class="frame-ws__label">${escapeHtml(label)}</span>
            <canvas class="frame-ws__thumb" id="sample-thumb-${slot}" ${img ? '' : 'hidden'}></canvas>
            <button type="button" class="btn-subtle" data-sample-pick="${slot}">${escapeHtml(t('sample.choose'))}</button>
            <span class="frame-ws__file">${escapeHtml(img?.name || '')}</span>
            <input type="file" accept="image/*" hidden data-sample-input="${slot}" />
        </div>`;
}

function badgeText(badge, t) {
    const tone = (name) => t(`sample.tone.${name}`);
    switch (badge.id) {
        case 'splitTone':
            return t('sample.badge.splitTone', { shadow: tone(badge.shadow), highlight: tone(badge.highlight) });
        case 'shadowTint':
            return t('sample.badge.shadowTint', { tone: tone(badge.tone) });
        case 'highlightTint':
            return t('sample.badge.highlightTint', { tone: tone(badge.tone) });
        default:
            return t(`sample.badge.${badge.id}`, { pct: badge.pct ?? 0 });
    }
}

function badgeSwatches(badge) {
    const hexes = badge.id === 'splitTone' ? [badge.shadowHex, badge.highlightHex] : (badge.hex ? [badge.hex] : []);
    return hexes
        .filter((h) => /^#[0-9a-f]{6}$/i.test(String(h)))
        .map((h) => `<i class="frame-ws__swatch" style="background:${h}"></i>`)
        .join('');
}

export function mountWorkspace(host, { t, showToast = () => {}, saveTextFile = null, applyLookInDevelop = null, onClose = null }) {
    let disposed = false;
    let rebakeFrame = 0;

    // --- Mode « Deviner le grade » --------------------------------------------------------
    const guessBodyHtml = () => {
        const g = session.guess;
        const src = g.source;
        const ready = Boolean(g.estimate);
        const sourceInfo = src
            ? (src.kind === 'video'
                ? t('sample.guessFrames', { count: src.frames, rejected: src.rejected })
                : `${src.width} × ${src.height}`)
            : '';
        const badges = ready
            ? g.estimate.badges.map((b) => `<li class="frame-ws__badge">${badgeSwatches(b)}<span>${escapeHtml(badgeText(b, t))}</span></li>`).join('')
            : '';
        const palette = ready
            ? g.estimate.palette.filter((h) => /^#[0-9a-f]{6}$/i.test(h)).map((h) => `<i class="frame-ws__swatch frame-ws__swatch--palette" style="background:${h}" title="${h}"></i>`).join('')
            : '';
        return `
            <div class="frame-ws__body frame-ws__body--guess">
                <div class="frame-ws__guess">
                    <div class="frame-ws__stage frame-ws__drop ${src ? 'has-source' : ''}" id="sample-drop" data-sample-drop="true">
                        <canvas class="frame-ws__canvas" id="sample-source" ${src ? '' : 'hidden'}></canvas>
                        <div class="frame-ws__empty" ${src ? 'hidden' : ''}>
                            <span class="frame-ws__drop-icon">${iconSvg('image', { size: 28 })}</span>
                            <p class="frame-ws__drop-text">${escapeHtml(t('sample.dropHint'))}</p>
                            <button type="button" class="btn-subtle" data-sample-pick="guess">${iconSvg('folder')}<span>${escapeHtml(t('sample.choose'))}</span></button>
                        </div>
                        <div class="frame-ws__busy" ${g.busy ? '' : 'hidden'}><span>${escapeHtml(t('sample.guessing'))}</span></div>
                        <input type="file" accept="image/*,video/*" hidden data-sample-input="guess" />
                    </div>
                    <div class="frame-ws__compare" ${ready ? '' : 'hidden'}>
                        <div class="frame-ws__compare-head">
                            <span>${escapeHtml(t('sample.compareBefore'))}</span>
                            <button type="button" class="btn-subtle frame-ws__compare-pick" data-sample-pick="previewTarget">${iconSvg('image')}<span>${escapeHtml(t(g.previewTarget ? 'sample.previewOwn' : 'sample.previewChart'))}</span></button>
                            <span>${escapeHtml(t('sample.compareAfter'))}</span>
                        </div>
                        <div class="frame-ws__compare-pair">
                            <canvas class="frame-ws__thumb" id="sample-compare-before"></canvas>
                            <canvas class="frame-ws__thumb" id="sample-compare-after"></canvas>
                        </div>
                        <input type="file" accept="image/*" hidden data-sample-input="previewTarget" />
                    </div>
                </div>
                <aside class="frame-ws__panel">
                    <div class="frame-ws__source" ${src ? '' : 'hidden'}>
                        <span class="frame-ws__file" title="${escapeHtml(src?.name || '')}">${src?.kind === 'video' ? iconSvg('film', { size: 13 }) : iconSvg('image', { size: 13 })} ${escapeHtml(src?.name || '')}</span>
                        <span class="frame-ws__hint">${escapeHtml(sourceInfo)}</span>
                        <button type="button" class="btn-subtle" data-sample-pick="guess">${iconSvg('refresh')}<span>${escapeHtml(t('sample.replace'))}</span></button>
                    </div>
                    <label class="frame-ws__label" for="sample-strength">${escapeHtml(t('sample.strength'))}<output id="sample-strength-val">${g.strength} %</output></label>
                    <input type="range" id="sample-strength" min="0" max="100" step="1" value="${g.strength}" ${ready ? '' : 'disabled'} />
                    <span class="frame-ws__label">${escapeHtml(t('sample.detected'))}</span>
                    <ul class="frame-ws__badges" id="sample-badges">${badges || `<li class="frame-ws__hint">${escapeHtml(t(ready ? 'sample.badge.neutral' : 'sample.guessEmpty'))}</li>`}</ul>
                    <div class="frame-ws__palette" ${palette ? '' : 'hidden'}>${palette}</div>
                    <p class="frame-ws__status" id="sample-status">${escapeHtml(session.status)}</p>
                    <button type="button" class="btn-subtle" id="sample-save-btn" ${session.lut ? '' : 'disabled'}>${iconSvg('download')}<span>${escapeHtml(t('sample.save'))}</span></button>
                    <button type="button" class="btn-subtle" id="sample-add-btn" ${session.lut ? '' : 'disabled'}>${iconSvg('plus')}<span>${escapeHtml(t('sample.addToLooks'))}</span></button>
                    <button type="button" class="btn-subtle" id="sample-apply-btn" ${session.lut && applyLookInDevelop ? '' : 'disabled'}>${iconSvg('develop')}<span>${escapeHtml(t('sample.applyDevelop'))}</span></button>
                </aside>
            </div>`;
    };

    const pairBodyHtml = () => {
        const pair = session.mode === 'pair';
        return `
            <div class="frame-ws__body">
                <div class="frame-ws__slots">
                    ${pair
                        ? slotHtml('before', t('sample.before'), t) + slotHtml('after', t('sample.after'), t)
                        : slotHtml('reference', t('sample.reference'), t) + slotHtml('before', t('sample.before'), t)}
                </div>
                <aside class="frame-ws__panel">
                    <button type="button" class="btn-primary accent-btn" id="sample-build-btn">${escapeHtml(t('sample.build'))}</button>
                    <p class="frame-ws__status" id="sample-status">${escapeHtml(session.status)}</p>
                    <canvas class="frame-ws__thumb frame-ws__thumb--result" id="sample-result" hidden></canvas>
                    <button type="button" class="btn-subtle" id="sample-save-btn" ${session.lut ? '' : 'disabled'}>${escapeHtml(t('sample.save'))}</button>
                    <button type="button" class="btn-subtle" id="sample-add-btn" ${session.lut ? '' : 'disabled'}>${escapeHtml(t('sample.addToLooks'))}</button>
                    <button type="button" class="btn-subtle" id="sample-apply-btn" ${session.lut && applyLookInDevelop ? '' : 'disabled'}>${escapeHtml(t('sample.applyDevelop'))}</button>
                </aside>
            </div>`;
    };

    const render = () => {
        if (disposed) return;
        const mode = session.mode;
        const modeBtn = (id, key) => `<button type="button" class="module-btn ${mode === id ? 'active' : ''}" role="radio" aria-checked="${mode === id}" data-sample-mode="${id}">${escapeHtml(t(key))}</button>`;
        host.innerHTML = `
            <section class="frame-ws frame-ws--sample" data-no-i18n="true">
                <header class="frame-ws__head">
                    <div class="frame-ws__titlebar"><h1 class="frame-ws__title">Steal The Look <span class="frame-ws__plugin-tag">Plugin</span></h1>${onClose ? `<button type="button" class="btn-subtle frame-ws__close" id="sample-close-btn" title="${escapeHtml(t('sample.close'))}" aria-label="${escapeHtml(t('sample.close'))}">×</button>` : ''}</div>
                    <p class="frame-ws__subtitle">${escapeHtml(t(mode === 'guess' ? 'sample.guessSubtitle' : 'sample.subtitle'))}</p>
                </header>
                <div class="frame-ws__modes" role="radiogroup">
                    ${modeBtn('guess', 'sample.modeGuess')}
                    ${modeBtn('pair', 'sample.modePair')}
                    ${modeBtn('reference', 'sample.modeReference')}
                </div>
                ${mode === 'guess' ? guessBodyHtml() : pairBodyHtml()}
            </section>`;

        host.querySelector('#sample-close-btn')?.addEventListener('click', () => onClose?.());
        if (mode === 'guess') {
            const src = session.guess.source;
            const canvas = host.querySelector('#sample-source');
            if (src && canvas) drawRgba(canvas, src);
            showComparison();
        } else {
            for (const slot of Object.keys(session.images)) {
                const img = session.images[slot];
                const thumb = host.querySelector(`#sample-thumb-${slot}`);
                if (img && thumb) drawRgba(thumb, img);
            }
            showResult();
        }
        bind();
    };

    const showResult = () => {
        const out = host.querySelector('#sample-result');
        const preview = session.images.before;
        if (!out || !session.lut || !preview) return;
        drawRgba(out, preview, applyLutToRgba(preview.rgba, session.lut));
        out.hidden = false;
    };

    const showComparison = () => {
        const before = host.querySelector('#sample-compare-before');
        const after = host.querySelector('#sample-compare-after');
        if (!before || !after || !session.lut) return;
        const target = previewTarget();
        drawRgba(before, target);
        drawRgba(after, target, applyLutToRgba(target.rgba, session.lut));
    };

    const setStatus = (text) => {
        session.status = text;
        const el = host.querySelector('#sample-status');
        if (el) el.textContent = text;
    };

    const lutTitle = () => {
        const base = String(session.guess.source?.name || 'web').replace(/\.[^.]+$/, '');
        return `${base}_grade`;
    };

    const rebakeGuessLut = () => {
        const g = session.guess;
        if (!g.estimate) return;
        session.lut = bakeGradeLut(g.estimate, { strength: g.strength / 100, size: 33, title: lutTitle() });
        session.libraryId = null;
    };

    // Image ou vidéo déposée, collée, choisie ou envoyée par l'hôte.
    const handleIncomingFile = async (file) => {
        if (!file || disposed) return;
        const kind = fileKind(file);
        if (!kind) {
            showToast(t('sample.unsupported'));
            return;
        }
        const g = session.guess;
        const job = ++g.job;
        const cancelled = () => disposed || g.job !== job;
        if (session.mode !== 'guess') {
            session.mode = 'guess';
            session.lut = null;
            session.libraryId = null;
            if (g.estimate) rebakeGuessLut();
        }
        g.busy = true;
        session.status = t('sample.guessing');
        render();
        try {
            let frames;
            let preview;
            let rejected = 0;
            if (kind === 'video') {
                const result = await decodeVideoFrames(file, cancelled);
                if (!result || cancelled()) return;
                frames = result.frames;
                rejected = result.rejected;
                const mid = frames[Math.floor(frames.length / 2)];
                preview = { width: mid.width, height: mid.height, rgba: mid.data };
            } else {
                const img = await decodeImageFile(file, ANALYSIS_EDGE);
                if (cancelled()) return;
                frames = [{ data: img.rgba, width: img.width, height: img.height }];
                preview = { width: img.width, height: img.height, rgba: img.rgba };
            }
            // Laisse le navigateur peindre l'état « analyse » avant le calcul.
            await new Promise((resolve) => setTimeout(resolve, 16));
            if (cancelled()) return;
            const estimate = estimateGradeFromFrames(frames);
            if (cancelled()) return;
            g.source = { name: file.name || 'image', kind, ...preview, frames: frames.length, rejected };
            g.estimate = estimate;
            g.strength = 100;
            rebakeGuessLut();
            g.busy = false;
            session.status = t('sample.guessReady');
            render();
        } catch (err) {
            console.error(err);
            if (cancelled()) return;
            g.busy = false;
            session.status = t(kind === 'video' ? 'sample.videoError' : 'motion.readError');
            render();
        }
    };

    const firstMediaFile = (fileList) => Array.from(fileList || []).find((f) => fileKind(f)) || null;

    const onPaste = (event) => {
        if (disposed || !host.isConnected) return;
        const items = Array.from(event.clipboardData?.items || []);
        const item = items.find((it) => it.kind === 'file' && /^(image|video)\//.test(it.type));
        const file = item?.getAsFile?.();
        if (!file) return; // du texte collé dans un champ : on ne s'en mêle pas
        event.preventDefault();
        const named = file.name && file.name !== 'image.png'
            ? file
            : new File([file], `${t('sample.pastedName')}.${(file.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: file.type });
        handleIncomingFile(named);
    };

    const onHostDrop = (event) => {
        const items = Array.isArray(event?.detail?.items) ? event.detail.items : [];
        for (const item of items) {
            if (!item || !(item.bytes instanceof Uint8Array)) continue;
            const name = String(item.name || 'media');
            const file = new File([item.bytes], name, { type: mimeFor(name, item.mime) });
            if (!fileKind(file)) continue;
            handleIncomingFile(file);
            return;
        }
        showToast(t('sample.unsupported'));
    };

    // Glisser-déposer HTML5 (navigateur ; sous Tauri, l'hôte passe par `kaona-frame-drop`).
    let dragDepth = 0;
    const setDropHighlight = (on) => host.querySelector('#sample-drop')?.classList.toggle('is-drop', on);
    const hasFiles = (event) => Array.from(event.dataTransfer?.types || []).includes('Files');
    const onDragEnter = (event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        dragDepth++;
        if (session.mode === 'guess') setDropHighlight(true);
    };
    const onDragOver = (event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const onDragLeave = () => {
        dragDepth = Math.max(0, dragDepth - 1);
        if (!dragDepth) setDropHighlight(false);
    };
    const onDrop = (event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        dragDepth = 0;
        setDropHighlight(false);
        const file = firstMediaFile(event.dataTransfer?.files);
        if (file) handleIncomingFile(file);
        else showToast(t('sample.unsupported'));
    };

    const bind = () => {
        host.querySelectorAll('[data-sample-mode]').forEach((btn) => btn.addEventListener('click', () => {
            if (session.mode === btn.dataset.sampleMode) return;
            session.mode = btn.dataset.sampleMode;
            session.lut = null;
            session.libraryId = null;
            session.status = '';
            if (session.mode === 'guess' && session.guess.estimate) {
                rebakeGuessLut();
                session.status = t('sample.guessReady');
            }
            render();
        }));
        host.querySelectorAll('[data-sample-pick]').forEach((btn) => btn.addEventListener('click', () => {
            host.querySelector(`[data-sample-input="${btn.dataset.samplePick}"]`)?.click();
        }));
        host.querySelectorAll('[data-sample-input]').forEach((input) => input.addEventListener('change', async () => {
            const file = input.files?.[0];
            const slot = input.dataset.sampleInput;
            input.value = '';
            if (!file) return;
            if (slot === 'guess') {
                handleIncomingFile(file);
                return;
            }
            try {
                const decoded = await decodeImageFile(file, slot === 'previewTarget' ? 960 : MAX_EDGE);
                if (disposed) return;
                if (slot === 'previewTarget') {
                    session.guess.previewTarget = decoded;
                    render();
                    return;
                }
                session.images[slot] = decoded;
                session.lut = null;
                session.status = '';
                render();
            } catch (err) {
                console.error(err);
                showToast(t('motion.readError'));
            }
        }));
        host.querySelector('#sample-build-btn')?.addEventListener('click', build);

        const strength = host.querySelector('#sample-strength');
        strength?.addEventListener('input', () => {
            session.guess.strength = Math.max(0, Math.min(100, Math.round(Number(strength.value) || 0)));
            const out = host.querySelector('#sample-strength-val');
            if (out) out.textContent = `${session.guess.strength} %`;
            if (rebakeFrame) return;
            rebakeFrame = requestAnimationFrame(() => {
                rebakeFrame = 0;
                if (disposed) return;
                rebakeGuessLut();
                showComparison();
            });
        });

        host.querySelector('#sample-save-btn')?.addEventListener('click', async () => {
            if (!session.lut) return;
            const text = session.lut.toCubeText();
            const name = `${session.lut.title}.cube`;
            try {
                if (saveTextFile) {
                    const saved = await saveTextFile(name, text, 'LUT .cube', ['cube']);
                    if (saved) showToast(t('sample.saved'));
                } else {
                    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
                    const a = Object.assign(document.createElement('a'), { href: url, download: name });
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                }
            } catch (err) {
                console.error(err);
                showToast(t('motion.readError'));
            }
        });
        // Une LUT n'est ajoutée qu'une fois aux looks, même si les deux boutons sont utilisés.
        // Elle part avec ses réglages éditables (voir l'en-tête).
        const editFor = () => {
            if (session.mode === 'guess' && session.guess.estimate) {
                // Clarté, texture et voile : le .cube et l'aperçu du Grade ne les portent pas (effets
                // spatiaux) ; on les laisse à zéro pour que Develop rende ce que le Grade a montré.
                const settings = scaleGradeSettings(session.guess.estimate.developSettings, session.guess.strength / 100);
                settings.clarity = 0;
                settings.texture = 0;
                settings.dehaze = 0;
                return { settings };
            }
            const d = decomposeLutToSettings(session.lut, { title: session.lut.title });
            if (!d.editable) return null; // trop loin même avec une résiduelle : look plat, comme avant
            return { settings: d.settings, residual: d.residual, error: d.error, residualError: d.residualError };
        };
        const ensureInLibrary = async () => {
            if (!session.libraryId) {
                let edit = null;
                const previous = session.status;
                if (session.mode !== 'guess') {
                    setStatus(t('sample.decomposing'));
                    await new Promise((resolve) => setTimeout(resolve, 16)); // laisse peindre le statut
                }
                try {
                    edit = editFor();
                    if (session.mode !== 'guess') setStatus(previous);
                } catch (err) {
                    console.warn('[Kaona Frame] Look ajouté sans réglages éditables :', err?.message || err);
                }
                session.libraryId = await addLutToLibrary(session.lut, { source: 'sample', edit });
            }
            return session.libraryId;
        };
        host.querySelector('#sample-add-btn')?.addEventListener('click', async () => {
            if (!session.lut) return;
            try {
                const id = await ensureInLibrary();
                showToast(t(isEditableLibraryLook(id) ? 'sample.addedEditable' : 'sample.added'));
                // Kit 1.2.0 flyTo (s14·m3) : le look file vers Develop, où la bibliothèque de looks le montre.
                const result = host.querySelector('#sample-result');
                flyToTarget(result && !result.hidden ? result : host.querySelector('#sample-add-btn'), document.getElementById('switch-facet-darkroom-btn'));
            } catch (err) {
                console.error(err);
                showToast(t('motion.readError'));
            }
        });
        host.querySelector('#sample-apply-btn')?.addEventListener('click', async () => {
            if (!session.lut || !applyLookInDevelop) return;
            try {
                const id = await ensureInLibrary();
                const applied = await applyLookInDevelop(id);
                showToast(t(applied ? 'sample.applied' : 'sample.noActivePhoto'));
            } catch (err) {
                console.error(err);
                showToast(t('motion.readError'));
            }
        });
    };

    const build = () => {
        try {
            if (session.mode === 'pair') {
                const { before, after } = session.images;
                if (!before || !after) return setStatus(t('sample.missingImages'));
                if (before.sourceWidth !== after.sourceWidth || before.sourceHeight !== after.sourceHeight) {
                    return setStatus(t('sample.sizeMismatch'));
                }
                const title = `${before.name.replace(/\.[^.]+$/, '')}_reverse`;
                const { lut, coverage } = solveReverseLutFromPair(before.rgba, after.rgba, { size: 33, title });
                session.lut = lut;
                session.libraryId = null;
                setStatus(t('sample.coverage', { pct: Math.max(1, Math.round(coverage * 100)) }));
            } else {
                const { reference } = session.images;
                if (!reference) return setStatus(t('sample.missingImages'));
                const title = `${reference.name.replace(/\.[^.]+$/, '')}_look`;
                session.libraryId = null;
                session.lut = solveLookLutFromReference(reference.rgba, reference.width, reference.height, { size: 33, title });
                setStatus(t('sample.lookReady'));
            }
            render();
        } catch (err) {
            console.error(err);
            setStatus(t('motion.readError'));
        }
    };

    // Écouteurs posés une seule fois (render() remplace le contenu, pas l'hôte).
    host.addEventListener('kaona-frame-drop', onHostDrop);
    host.addEventListener('dragenter', onDragEnter);
    host.addEventListener('dragover', onDragOver);
    host.addEventListener('dragleave', onDragLeave);
    host.addEventListener('drop', onDrop);
    document.addEventListener('paste', onPaste);

    // Au remontage, la LUT du mode « Deviner » est recuite si elle manque.
    if (session.mode === 'guess' && session.guess.estimate && !session.lut) rebakeGuessLut();
    session.guess.busy = false;
    render();
    return () => {
        disposed = true;
        session.guess.job++;
        session.guess.busy = false;
        if (rebakeFrame) cancelAnimationFrame(rebakeFrame);
        host.removeEventListener('kaona-frame-drop', onHostDrop);
        host.removeEventListener('dragenter', onDragEnter);
        host.removeEventListener('dragover', onDragOver);
        host.removeEventListener('dragleave', onDragLeave);
        host.removeEventListener('drop', onDrop);
        document.removeEventListener('paste', onPaste);
    };
}
