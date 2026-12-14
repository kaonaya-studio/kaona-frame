// Espace Motion de Kaona Frame (ex-Kaona Create), chargé à la demande au premier clic.
// Lot 2 : timeline (clips vidéo et image mis bout à bout, découpe, ordre), lecture enchaînée
// à travers LUT + bloom + halation + grain, et export vidéo (motion-export.js, chargé au besoin).
// Effets Détection, Glitch, Cathodique chaud et Tunnel, et modèles prêts à l'emploi (motion-effects.js).

import { BUNDLED_LOOKS, CubeLUT, loadBundledLook } from '../../render/cube-lut.js';
import { getLibraryLut, listLibraryLuts, subscribeLutLibrary } from '../lut-library.js';
import {
    clearSavedMotionTimeline,
    configureMotionTimeline,
    loadSavedMotionTimeline,
    saveMotionTimeline,
} from './motion-persistence.js';
import { EFFECT_DEFAULTS, EFFECT_PARAMS, MOTION_TEMPLATES, createDetectionLayer, getTemplate } from './motion-effects.js';
import { createMotionRenderer } from './motion-renderer.js';
import { FILM_LOOKS, FILM_LOOK_CATEGORIES } from '../../render/film/film-looks.js';
import { getCurrentLanguage } from '../../services/i18n.js';
import {
    OUTPUT_FORMATS,
    clipDuration,
    clipStarts,
    createClip,
    formatTimecode,
    locate,
    moveClip,
    removeClip,
    setImageDuration,
    setTrim,
    timelineDuration,
} from './timeline.js';
import { setAnimatePlaying, startExportButtonFeedback, setExportButtonProgress, finishExportButtonFeedback } from '../../services/kaona-kit-bridge.js';

const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const MAX_CUBE_BYTES = 64 * 1024 * 1024;
const PREVIEW_LONG_EDGE = 960;
const FPS_CHOICES = [24, 25, 30, 60];

// État conservé entre deux rendus de l'application (renderApp reconstruit le DOM).
const session = {
    clips: [],
    selectedId: null,
    playhead: 0,
    lutChoice: 'none',
    importedLuts: [],
    params: { lutMix: 1, bloom: 0, halation: 0, grain: 0, ...EFFECT_DEFAULTS, filmLook: 'none' },
    template: 'none',
    format: '16:9',
    fps: 30,
    audioTrack: null, // { name, filePath, durationSec, gain, offsetSec, trimInSec, buffer, offline }
    loadedFromStorage: false,
    saveStatus: '',
    // Export en cours : il continue si l'utilisateur change d'onglet (un seul à la fois).
    exportController: null,
    exportStatus: '',
};

const LOOK_SLIDERS = [
    { key: 'lutMix', label: 'motion.lutStrength', max: 1 },
    { key: 'bloom', label: 'motion.bloom', max: 1.5 },
    { key: 'halation', label: 'motion.halation', max: 2 },
    { key: 'grain', label: 'motion.grain', max: 0.3 },
];
const SLIDERS = [...LOOK_SLIDERS, ...EFFECT_PARAMS];

/** Valeur affichée à côté d'un curseur : pourcentage, ou pixels pour le pas de la trame. */
function sliderText(def, value) {
    if (def.key === 'crtDot') return `${Math.round(value)} px`;
    const min = def.min ?? 0;
    return String(Math.round(((value - min) / (def.max - min)) * 100));
}

function sliderHtml(s, t) {
    const min = s.min ?? 0;
    const step = s.key === 'crtDot' ? 1 : (s.max - min) / 100;
    return `
        <label class="frame-ws__label" for="motion-${s.key}">${escapeHtml(t(s.label))}
            <output id="motion-${s.key}-out">${escapeHtml(sliderText(s, session.params[s.key]))}</output>
        </label>
        <input type="range" id="motion-${s.key}" data-motion-param="${s.key}" min="${min}" max="${s.max}" step="${step}" value="${session.params[s.key]}" />`;
}

/** Liste des looks film Kaona (moteur src/render/film), groupés par catégorie. */
function filmLookOptionsHtml(t) {
    const fr = getCurrentLanguage() === 'fr';
    const cur = session.params.filmLook || 'none';
    const groups = FILM_LOOK_CATEGORIES.map((cat) => `<optgroup label="${escapeHtml(fr ? cat.fr : cat.en)}">${FILM_LOOKS
        .filter((l) => l.category === cat.id)
        .map((l) => `<option value="${escapeHtml(l.id)}" ${cur === l.id ? 'selected' : ''}>${escapeHtml(fr ? l.fr : l.en)}</option>`).join('')}</optgroup>`).join('');
    return `<option value="none" ${cur === 'none' ? 'selected' : ''}>${escapeHtml(t('motion.filmNone'))}</option>${groups}`;
}

function lutOptionsHtml(t) {
    const mine = listLibraryLuts();
    const opt = (value, label) => `<option value="${escapeHtml(value)}" ${session.lutChoice === value ? 'selected' : ''}>${escapeHtml(label)}</option>`;
    return `
        ${opt('none', t('motion.lutNone'))}
        ${mine.length ? `<optgroup label="${escapeHtml(t('motion.lutShared'))}">${mine.map((s) => opt(`lib:${s.id}`, s.title)).join('')}</optgroup>` : ''}
        <optgroup label="${escapeHtml(t('motion.lutBundled'))}">
            ${BUNDLED_LOOKS.filter((l) => l.file).map((l) => opt(`look:${l.id}`, l.name)).join('')}
        </optgroup>
        ${session.importedLuts.length ? `<optgroup label="${escapeHtml(t('motion.lutImported'))}">${session.importedLuts.map((l, i) => opt(`imported:${i}`, l.title)).join('')}</optgroup>` : ''}
    `;
}

function probeFile(file, filePath = '') {
    const url = URL.createObjectURL(file);
    const type = String(file.type || '').toLowerCase();
    const name = String(file.name || (filePath ? filePath.split(/[\\/]/).pop() : '') || '');
    const isImage = type.startsWith('image/') || /\.(png|jpe?g|webp|avif|bmp|gif)$/i.test(name);
    const isVideo = type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(name);
    if (isImage) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(createClip({ kind: 'image', name, url, filePath, width: img.naturalWidth, height: img.naturalHeight }));
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image illisible')); };
            img.src = url;
        });
    }
    if (isVideo) {
        return new Promise((resolve, reject) => {
            const video = document.createElement('video');
            video.preload = 'metadata';
            video.muted = true;
            video.onloadedmetadata = () => {
                const duration = video.duration;
                const clip = Number.isFinite(duration) && duration > 0
                    ? createClip({ kind: 'video', name, url, filePath, width: video.videoWidth, height: video.videoHeight, sourceDuration: duration })
                    : null;
                video.removeAttribute('src');
                video.load();
                if (clip) resolve(clip);
                else { URL.revokeObjectURL(url); reject(new Error('durée inconnue')); }
            };
            video.onerror = () => { URL.revokeObjectURL(url); reject(new Error('vidéo illisible')); };
            video.src = url;
        });
    }
    URL.revokeObjectURL(url);
    return Promise.reject(new Error('type de fichier non pris en charge'));
}

let sharedAudioCtx = null;
function getAudioContext() {
    if (typeof AudioContext === 'undefined' && typeof webkitAudioContext === 'undefined') return null;
    if (!sharedAudioCtx) {
        const Ctx = typeof AudioContext !== 'undefined' ? AudioContext : webkitAudioContext;
        sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
    return sharedAudioCtx;
}

async function decodeAudioFile(fileOrBytes, name = 'Audio') {
    const ctx = getAudioContext();
    if (!ctx) throw new Error('WebAudio indisponible');
    const arr = fileOrBytes instanceof Uint8Array
        ? fileOrBytes.slice().buffer
        : await fileOrBytes.arrayBuffer();
    const buffer = await ctx.decodeAudioData(arr);
    return { name: String(name || 'Audio'), buffer, durationSec: buffer.duration || 0 };
}

function guessMimeFromPath(path) {
    const low = String(path || '').toLowerCase();
    if (low.endsWith('.png')) return 'image/png';
    if (low.endsWith('.webp')) return 'image/webp';
    if (low.endsWith('.jpg') || low.endsWith('.jpeg')) return 'image/jpeg';
    if (low.endsWith('.webm')) return 'video/webm';
    if (low.endsWith('.mov')) return 'video/quicktime';
    if (low.endsWith('.mp4') || low.endsWith('.m4v')) return 'video/mp4';
    return '';
}

export function mountWorkspace(host, {
    t,
    showToast = () => {},
    supportsDomDrop = true,
    exportVideoFile = null,
    readBinaryFile = null,
    timelineStorage = null,
}) {
    if (timelineStorage) configureMotionTimeline(timelineStorage);
    host.innerHTML = `
        <section class="frame-ws frame-ws--motion" data-no-i18n="true">
            <header class="frame-ws__head">
                <h1 class="frame-ws__title">Motion <span class="frame-ws__beta">Beta</span></h1>
                <p class="frame-ws__subtitle">${escapeHtml(t('motion.subtitle'))}</p>
            </header>
            <div class="frame-ws__body">
                <div class="frame-ws__viewer">
                    <div class="frame-ws__stage" id="motion-stage">
                        <canvas id="motion-canvas" class="frame-ws__canvas" width="960" height="540"></canvas>
                        <div class="frame-ws__empty" id="motion-empty">
                            <button type="button" class="btn-primary accent-btn" data-motion-add>${escapeHtml(t('motion.addClip'))}</button>
                            ${supportsDomDrop ? `<span>${escapeHtml(t('motion.drop'))}</span>` : ''}
                        </div>
                    </div>
                    <div class="frame-ws__transport">
                        <button type="button" class="btn-subtle" id="motion-play-btn">${escapeHtml(t('motion.play'))}</button>
                        <input type="range" id="motion-scrubber" min="0" max="1" step="0.01" value="0" />
                        <span class="frame-ws__timecode" id="motion-timecode">0:00.0 / 0:00.0</span>
                    </div>
                </div>
                <aside class="frame-ws__panel">
                    <label class="frame-ws__label" for="motion-lut-select">LUT</label>
                    <select class="form-select" id="motion-lut-select">${lutOptionsHtml(t)}</select>
                    <button type="button" class="btn-subtle" id="motion-lut-import-btn">${escapeHtml(t('motion.lutImport'))}</button>
                    <input type="file" id="motion-lut-input" accept=".cube" hidden />
                    ${LOOK_SLIDERS.map((s) => sliderHtml(s, t)).join('')}
                    <div class="frame-ws__effects">
                        <label class="frame-ws__label" for="motion-template">${escapeHtml(t('motion.template'))}</label>
                        <select class="form-select" id="motion-template">
                            <option value="none" ${session.template === 'none' ? 'selected' : ''}>${escapeHtml(t('motion.templateNone'))}</option>
                            ${MOTION_TEMPLATES.map((tpl) => `<option value="${tpl.id}" ${session.template === tpl.id ? 'selected' : ''}>${escapeHtml(t(tpl.label))}</option>`).join('')}
                        </select>
                        ${EFFECT_PARAMS.filter((s) => !s.key.startsWith('film')).map((s) => sliderHtml(s, t)).join('')}
                    </div>
                    <div class="frame-ws__effects frame-ws__film">
                        <label class="frame-ws__label" for="motion-film-look">${escapeHtml(t('motion.film'))}</label>
                        <select class="form-select" id="motion-film-look">${filmLookOptionsHtml(t)}</select>
                        ${EFFECT_PARAMS.filter((s) => s.key.startsWith('film')).map((s) => sliderHtml(s, t)).join('')}
                    </div>
                    <div class="frame-ws__export">
                        <label class="frame-ws__label" for="motion-format">${escapeHtml(t('motion.format'))}</label>
                        <select class="form-select" id="motion-format">
                            ${Object.entries(OUTPUT_FORMATS).map(([k, f]) => `<option value="${k}" ${session.format === k ? 'selected' : ''}>${k} · ${f.width}×${f.height}</option>`).join('')}
                        </select>
                        <label class="frame-ws__label" for="motion-fps">${escapeHtml(t('motion.fps'))}</label>
                        <select class="form-select" id="motion-fps">
                            ${FPS_CHOICES.map((f) => `<option value="${f}" ${session.fps === f ? 'selected' : ''}>${f}</option>`).join('')}
                        </select>
                        <button type="button" class="btn-primary accent-btn" id="motion-export-btn" disabled>${escapeHtml(t('motion.export'))}</button>
                        <button type="button" class="btn-subtle" id="motion-cancel-btn" hidden>${escapeHtml(t('motion.cancel'))}</button>
                        <p class="frame-ws__status" id="motion-export-status">${escapeHtml(session.audioTrack ? t('motion.audioReady', { name: session.audioTrack.name }) : t('motion.noAudio'))}</p>
                    </div>
                </aside>
            </div>
            <div class="frame-ws__timeline">
                <div class="frame-ws__timeline-head">
                    <button type="button" class="btn-subtle frame-ws__add" data-motion-add>＋ ${escapeHtml(t('motion.addClip'))}</button>
                    <button type="button" class="btn-subtle" id="motion-audio-add-btn">♪ ${escapeHtml(t('motion.addAudio'))}</button>
                    <button type="button" class="btn-subtle" id="motion-save-btn">${escapeHtml(t('motion.saveTimeline'))}</button>
                    <button type="button" class="btn-subtle" id="motion-clear-btn">${escapeHtml(t('motion.clearTimeline'))}</button>
                    <span class="frame-ws__status frame-ws__save-status" id="motion-save-status">${escapeHtml(session.saveStatus)}</span>
                </div>
                <div class="frame-ws__audio-bar" id="motion-audio-bar"></div>
                <div class="frame-ws__track" id="motion-track"></div>
            </div>
            <input type="file" id="motion-file-input" accept="video/*,image/*" multiple hidden />
            <input type="file" id="motion-relocate-input" accept="video/*,image/*" hidden />
            <input type="file" id="motion-audio-input" accept="audio/*,.wav,.mp3,.flac,.ogg,.m4a" hidden />
        </section>
    `;

    const $ = (id) => host.querySelector(`#${id}`);
    const canvas = $('motion-canvas');
    const stage = $('motion-stage');
    const empty = $('motion-empty');
    const playBtn = $('motion-play-btn');
    const scrubber = $('motion-scrubber');
    let renderer = null;
    try {
        renderer = createMotionRenderer(canvas);
    } catch (err) {
        console.error(err);
    }
    if (!renderer) {
        empty.innerHTML = `<span>${escapeHtml(t('motion.noWebgl'))}</span>`;
        return () => {};
    }
    renderer.setParams(session.params);
    renderer.setFps?.(session.fps);
    const detection = createDetectionLayer();

    let disposed = false;
    let playing = false;
    let raf = 0;
    let lastTick = 0;
    let currentLut = null;
    let saveTimer = 0;
    let activeAudioNode = null;
    let relocateClipId = null;
    const media = new Map(); // clip.id -> { el, ready: Promise }

    // --- Persistance timeline ---------------------------------------------------------------
    const setSaveStatus = (text) => {
        session.saveStatus = text;
        const el = $('motion-save-status');
        if (el && !disposed) el.textContent = text;
    };
    const persistNow = async () => {
        if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
        const ok = await saveMotionTimeline(session);
        if (ok && !disposed) setSaveStatus(t('motion.saved'));
    };
    const scheduleSave = () => {
        setSaveStatus(t('motion.saving'));
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => { persistNow(); }, 300);
    };

    // --- Audio (aperçu WebAudio synchronisé à la tête de lecture) ---------------------------
    const stopAudioPreview = () => {
        if (!activeAudioNode) return;
        try {
            const { src, gainNode, ctx } = activeAudioNode;
            const now = ctx.currentTime;
            gainNode.gain.cancelScheduledValues(now);
            gainNode.gain.setValueAtTime(gainNode.gain.value, now);
            gainNode.gain.linearRampToValueAtTime(0, now + 0.008);
            src.stop(now + 0.01);
        } catch { /* ignore */ }
        activeAudioNode = null;
    };
    const startAudioPreview = (timelineTime = session.playhead) => {
        stopAudioPreview();
        const at = session.audioTrack;
        if (!at || !at.buffer || (at.gain ?? 1) <= 0) return;
        const ctx = getAudioContext();
        if (!ctx) return;
        const offsetInTimeline = Number(at.offsetSec) || 0;
        const trimIn = Number(at.trimInSec) || 0;
        const src = ctx.createBufferSource();
        src.buffer = at.buffer;
        const gainNode = ctx.createGain();
        const targetGain = Math.max(0, Math.min(2, Number(at.gain) ?? 1));
        const now = ctx.currentTime;
        gainNode.gain.setValueAtTime(0, now);
        src.connect(gainNode);
        gainNode.connect(ctx.destination);

        if (timelineTime >= offsetInTimeline) {
            const audioPos = trimIn + (timelineTime - offsetInTimeline);
            if (audioPos < at.buffer.duration) {
                gainNode.gain.linearRampToValueAtTime(targetGain, now + 0.006);
                src.start(now, audioPos);
                activeAudioNode = { src, gainNode, ctx };
            }
        } else {
            const delay = offsetInTimeline - timelineTime;
            if (trimIn < at.buffer.duration) {
                gainNode.gain.setValueAtTime(0, now + delay);
                gainNode.gain.linearRampToValueAtTime(targetGain, now + delay + 0.006);
                src.start(now + delay, trimIn);
                activeAudioNode = { src, gainNode, ctx };
            }
        }
    };

    // --- Médias de l'aperçu -------------------------------------------------------------
    const getMedia = (clip) => {
        if (clip.offline || !clip.url) return { el: null, ready: Promise.resolve() };
        let entry = media.get(clip.id);
        if (entry) return entry;
        if (clip.kind === 'image') {
            const el = new Image();
            const ready = new Promise((resolve) => { el.onload = resolve; el.onerror = resolve; });
            el.src = clip.url;
            entry = { el, ready };
        } else {
            const el = document.createElement('video');
            el.muted = true;
            el.playsInline = true;
            el.preload = 'auto';
            const ready = new Promise((resolve) => {
                el.addEventListener('loadeddata', resolve, { once: true });
                el.addEventListener('error', resolve, { once: true });
            });
            el.src = clip.url;
            entry = { el, ready };
        }
        media.set(clip.id, entry);
        return entry;
    };
    const pauseAllVideos = (exceptId = null) => {
        for (const [id, { el }] of media) if (id !== exceptId && el?.pause) el.pause();
    };

    const fitCanvas = () => {
        const f = OUTPUT_FORMATS[session.format] || OUTPUT_FORMATS['16:9'];
        const scale = PREVIEW_LONG_EDGE / Math.max(f.width, f.height);
        canvas.width = Math.round(f.width * scale);
        canvas.height = Math.round(f.height * scale);
    };

    const updateTransport = () => {
        const total = timelineDuration(session.clips);
        session.playhead = Math.min(session.playhead, total);
        scrubber.max = String(Math.max(0.01, total));
        scrubber.value = String(session.playhead);
        scrubber.disabled = !session.clips.length;
        $('motion-timecode').textContent = `${formatTimecode(session.playhead)} / ${formatTimecode(total)}`;
        playBtn.textContent = t(playing ? 'motion.pause' : 'motion.play');
        playBtn.disabled = !session.clips.length;
        empty.hidden = session.clips.length > 0;
        const exportBtn = $('motion-export-btn');
        const hasOffline = session.clips.some((c) => c.offline || !c.url);
        if (exportBtn && !session.exportController) {
            exportBtn.disabled = !session.clips.length || hasOffline || exportBtn.dataset.noEncoder === '1';
        }
        const head = host.querySelector('.frame-ws__playhead');
        if (head) head.style.left = total > 0 ? `${(session.playhead / total) * 100}%` : '0%';
    };

    const draw = (time = session.playhead) => {
        if (disposed) return;
        const loc = locate(session.clips, time);
        if (!loc) {
            renderer.clearSource();
            renderer.render(time);
            return;
        }
        const { el } = getMedia(loc.clip);
        if (!el) {
            renderer.clearSource();
            renderer.render(time);
            return;
        }
        const usable = loc.clip.kind === 'image' ? el.complete && el.naturalWidth > 0 : el.readyState >= 2;
        if (usable) {
            renderer.uploadSource(el);
            renderer.setOverlay(detection.update(el, time, canvas.width, canvas.height, session.params, { settled: !playing }));
        }
        renderer.render(time);
    };

    /** Affiche la timeline à l'instant `time` (lecture arrêtée : positionnement exact). */
    const showAt = async (time) => {
        session.playhead = time;
        updateTransport();
        const loc = locate(session.clips, time);
        if (!loc || loc.clip.offline) { draw(time); return; }
        const entry = getMedia(loc.clip);
        await entry.ready;
        if (disposed || playing) return;
        if (loc.clip.kind === 'video' && entry.el) {
            const el = entry.el;
            const target = Math.min(loc.sourceTime, Math.max(0, (el.duration || loc.sourceTime) - 0.001));
            if (Math.abs(el.currentTime - target) > 0.01) {
                await new Promise((resolve) => {
                    el.addEventListener('seeked', resolve, { once: true });
                    el.currentTime = target;
                });
            }
        }
        if (!disposed && !playing && session.playhead === time) draw(time);
    };

    // --- Lecture enchaînée (horloge murale maîtresse, vidéos asservies) -------------------
    const tick = (now) => {
        if (disposed || !playing) return;
        const dt = lastTick ? (now - lastTick) / 1000 : 0;
        lastTick = now;
        const total = timelineDuration(session.clips);
        session.playhead = Math.min(total, session.playhead + dt);
        const loc = locate(session.clips, session.playhead);
        if (loc && loc.clip.kind === 'video' && !loc.clip.offline) {
            const { el } = getMedia(loc.clip);
            pauseAllVideos(loc.clip.id);
            if (el) {
                if (Math.abs(el.currentTime - loc.sourceTime) > 0.3) el.currentTime = loc.sourceTime;
                if (el.paused) el.play().catch(() => {});
            }
        } else {
            pauseAllVideos();
        }
        draw(session.playhead);
        updateTransport();
        if (session.playhead >= total - 1e-3) {
            stop();
            return;
        }
        raf = requestAnimationFrame(tick);
    };
    const play = () => {
        if (!session.clips.length) return;
        if (session.playhead >= timelineDuration(session.clips) - 0.05) session.playhead = 0;
        playing = true;
        // Timeline en lecture : aucune animation d'interface ne passe (garde-fou WebGL2 du kit).
        setAnimatePlaying(true);
        lastTick = 0;
        startAudioPreview(session.playhead);
        updateTransport();
        raf = requestAnimationFrame(tick);
    };
    function stop() {
        playing = false;
        setAnimatePlaying(false);
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        pauseAllVideos();
        stopAudioPreview();
        updateTransport();
    }

    // --- Piste ----------------------------------------------------------------------------
    const renderAudioBar = () => {
        const bar = $('motion-audio-bar');
        if (!bar) return;
        const at = session.audioTrack;
        if (!at) {
            bar.innerHTML = '';
            bar.hidden = true;
            return;
        }
        bar.hidden = false;
        bar.innerHTML = `
            <span class="frame-ws__audio-badge ${at.offline ? 'is-offline' : ''}">♪ ${escapeHtml(at.name)} (${at.durationSec.toFixed(1)} s)${at.offline ? ` · ${escapeHtml(t('motion.offline'))}` : ''}</span>
            ${at.offline ? `<button type="button" class="btn-subtle" id="motion-audio-relocate-btn">${escapeHtml(t('motion.relocate'))}</button>` : ''}
            <label>${escapeHtml(t('motion.audioGain'))}
                <input type="range" id="motion-audio-gain" min="0" max="1.5" step="0.05" value="${Number(at.gain ?? 1).toFixed(2)}" />
                <output id="motion-audio-gain-out">${Math.round((Number(at.gain ?? 1)) * 100)}%</output>
            </label>
            <label>${escapeHtml(t('motion.audioOffset'))}
                <input type="number" class="form-input" id="motion-audio-offset" min="0" max="3600" step="0.1" value="${Number(at.offsetSec || 0).toFixed(1)}" />
            </label>
            <label>${escapeHtml(t('motion.audioTrimIn'))}
                <input type="number" class="form-input" id="motion-audio-trim" min="0" max="${Math.max(0, (at.durationSec || 60) - 0.1).toFixed(1)}" step="0.1" value="${Number(at.trimInSec || 0).toFixed(1)}" />
            </label>
            <button type="button" class="btn-subtle" id="motion-audio-remove-btn" title="${escapeHtml(t('motion.removeAudio'))}" aria-label="${escapeHtml(t('motion.removeAudio'))}">✕</button>
        `;
    };

    const renderClipEditor = () => {
        const clip = session.clips.find((c) => c.id === session.selectedId);
        if (!clip) return '';
        const idx = session.clips.indexOf(clip);
        const timing = clip.kind === 'video'
            ? `
                <label>${escapeHtml(t('motion.trimIn'))}
                    <input type="number" class="form-input" data-clip-field="inPoint" min="0" max="${clip.sourceDuration.toFixed(2)}" step="0.1" value="${clip.inPoint.toFixed(2)}" />
                </label>
                <label>${escapeHtml(t('motion.trimOut'))}
                    <input type="number" class="form-input" data-clip-field="outPoint" min="0" max="${clip.sourceDuration.toFixed(2)}" step="0.1" value="${clip.outPoint.toFixed(2)}" />
                </label>
                <span class="frame-ws__file">/ ${clip.sourceDuration.toFixed(1)} s</span>`
            : `
                <label>${escapeHtml(t('motion.imageDuration'))}
                    <input type="number" class="form-input" data-clip-field="duration" min="0.2" max="60" step="0.1" value="${clip.duration.toFixed(1)}" />
                </label>`;
        return `
            <div class="frame-ws__clip-editor">
                <strong class="frame-ws__file">${escapeHtml(clip.name)}</strong>
                ${clip.offline ? `<button type="button" class="btn-subtle" data-clip-action="relocate">${escapeHtml(t('motion.relocate'))}</button>` : ''}
                ${timing}
                <button type="button" class="btn-subtle" data-clip-action="left" ${idx === 0 ? 'disabled' : ''} title="${escapeHtml(t('motion.moveLeft'))}" aria-label="${escapeHtml(t('motion.moveLeft'))}">◀</button>
                <button type="button" class="btn-subtle" data-clip-action="right" ${idx === session.clips.length - 1 ? 'disabled' : ''} title="${escapeHtml(t('motion.moveRight'))}" aria-label="${escapeHtml(t('motion.moveRight'))}">▶</button>
                <button type="button" class="btn-subtle" data-clip-action="remove" title="${escapeHtml(t('motion.removeClip'))}" aria-label="${escapeHtml(t('motion.removeClip'))}">✕</button>
            </div>`;
    };
    const renderTrack = () => {
        const track = $('motion-track');
        if (!session.clips.length) {
            track.innerHTML = `<p class="frame-ws__hint">${escapeHtml(t('motion.timelineEmpty'))}</p>`;
            return;
        }
        const total = timelineDuration(session.clips);
        const starts = clipStarts(session.clips);
        track.innerHTML = `
            <div class="frame-ws__clips">
                ${session.clips.map((c, i) => {
                    const d = clipDuration(c);
                    const selected = c.id === session.selectedId;
                    return `
                        <div class="frame-ws__clip ${selected ? 'is-selected' : ''} ${c.offline ? 'is-offline' : ''} frame-ws__clip--${c.kind}"
                            data-clip-id="${escapeHtml(c.id)}" style="flex-grow:${d.toFixed(3)}" title="${escapeHtml(c.name)}">
                            <span class="frame-ws__clip-name">${c.kind === 'video' ? '▶' : '▣'} ${escapeHtml(c.name)}${c.offline ? ` (${escapeHtml(t('motion.offline'))})` : ''}</span>
                            <span class="frame-ws__clip-time">${formatTimecode(starts[i])} · ${d.toFixed(1)} s</span>
                        </div>`;
                }).join('')}
                <div class="frame-ws__playhead" style="left:${total > 0 ? (session.playhead / total) * 100 : 0}%"></div>
            </div>
            ${renderClipEditor()}
        `;
    };
    const refresh = (persist = true) => {
        renderAudioBar();
        renderTrack();
        updateTransport();
        if (!playing) showAt(session.playhead);
        if (persist) scheduleSave();
    };

    const addFiles = async (files) => {
        const list = Array.from(files || []);
        for (const file of list) {
            try {
                const clip = await probeFile(file, file.path || '');
                if (disposed) return;
                session.clips.push(clip);
                session.selectedId = clip.id;
            } catch (err) {
                console.error(err);
                showToast(t('motion.readError'));
            }
        }
        refresh();
    };

    const setAudioFile = async (file, filePath = '') => {
        try {
            const decoded = await decodeAudioFile(file, file.name || (filePath ? filePath.split(/[\\/]/).pop() : 'Audio'));
            if (disposed) return;
            session.audioTrack = {
                name: decoded.name,
                filePath: String(filePath || file.path || ''),
                durationSec: decoded.durationSec,
                gain: session.audioTrack?.gain ?? 1,
                offsetSec: session.audioTrack?.offsetSec ?? 0,
                trimInSec: session.audioTrack?.trimInSec ?? 0,
                buffer: decoded.buffer,
                offline: false,
            };
            setExportStatus(t('motion.audioReady', { name: decoded.name }));
            refresh();
        } catch (err) {
            console.error(err);
            showToast(t('motion.readError'));
        }
    };

    const selectedClip = () => session.clips.find((c) => c.id === session.selectedId);
    const replaceClip = (next) => {
        session.clips = session.clips.map((c) => (c.id === next.id ? next : c));
    };

    // --- LUT --------------------------------------------------------------------------------
    const applyLutChoice = async () => {
        const choice = session.lutChoice;
        let lut = null;
        try {
            if (choice.startsWith('look:')) lut = await loadBundledLook(choice.slice(5));
            else if (choice.startsWith('lib:')) lut = getLibraryLut(choice.slice(4));
            else if (choice.startsWith('imported:')) lut = session.importedLuts[Number(choice.slice(9))] || null;
        } catch (err) {
            showToast(t('motion.readError'));
            console.error(err);
        }
        if (disposed) return;
        currentLut = lut;
        renderer.setLut(lut);
        if (!playing) draw();
    };

    // --- Export ---------------------------------------------------------------------------
    const setExportStatus = (text) => {
        session.exportStatus = text;
        const el = host.querySelector('#motion-export-status');
        if (el && !disposed) el.textContent = text;
    };
    const runExport = async () => {
        if (session.exportController || !session.clips.length) return;
        stop();
        const exportController = new AbortController();
        session.exportController = exportController;
        // Kit 1.2.0 confirm : le bouton se remplit avec la progression, puis la coche (s6·c4, s2·h3).
        const exportBtnEl = $('motion-export-btn');
        startExportButtonFeedback(exportBtnEl, t('export.running'));
        let exportOk = false;
        let exportCancelled = false;
        $('motion-cancel-btn').hidden = false;
        setExportStatus(t('motion.exporting', { pct: 0 }));
        try {
            const { exportTimeline } = await import('./motion-export.js');
            const f = OUTPUT_FORMATS[session.format] || OUTPUT_FORMATS['16:9'];
            const at = session.audioTrack;
            const result = await exportTimeline({
                clips: session.clips,
                width: f.width,
                height: f.height,
                fps: session.fps,
                lut: currentLut,
                params: session.params,
                audioBuffer: at?.buffer || null,
                audioGain: at?.gain ?? 1,
                audioTrimInSec: at?.trimInSec ?? 0,
                audioOffsetSec: at?.offsetSec ?? 0,
                signal: exportController.signal,
                onProgress: (done, total) => {
                    setExportStatus(t('motion.exporting', { pct: Math.floor((done / total) * 100) }));
                    setExportButtonProgress(exportBtnEl, total > 0 ? done / total : 0);
                },
            });
            const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
            const name = `Kaona_Frame_Motion_${stamp}.${result.container}`;
            const saved = exportVideoFile ? await exportVideoFile(name, result.bytes) : name;
            const msg = t('motion.exported', { path: saved || name });
            showToast(msg);
            setExportStatus(msg);
            exportOk = true;
        } catch (err) {
            exportCancelled = err?.name === 'AbortError';
            const msg = err?.name === 'AbortError'
                ? t('motion.exportCancelled')
                : err?.code === 'NO_ENCODER' ? t('motion.noEncoder') : t('motion.exportFailed');
            if (err?.name !== 'AbortError') console.error(err);
            showToast(msg);
            setExportStatus(msg);
        } finally {
            session.exportController = null;
            if (exportCancelled) finishExportButtonFeedback(exportBtnEl, { cancelled: true });
            else finishExportButtonFeedback(exportBtnEl, { ok: exportOk, doneLabel: exportOk ? t('export.done') : '' });
            // Le montage courant (peut-être un autre, après un changement d'onglet) se remet à jour.
            const live = document.getElementById('motion-cancel-btn');
            if (live) live.hidden = true;
            if (!disposed) updateTransport();
            else document.getElementById('motion-export-btn')?.removeAttribute('disabled');
        }
    };

    // --- Liaisons ---------------------------------------------------------------------------
    host.querySelectorAll('[data-motion-add]').forEach((btn) => btn.addEventListener('click', () => $('motion-file-input').click()));
    $('motion-file-input').addEventListener('change', (e) => {
        addFiles(e.target.files);
        e.target.value = '';
    });
    // stopPropagation : le dépôt global de l'application importerait sinon le fichier dans le catalogue Develop.
    stage.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); stage.classList.add('is-drop'); });
    stage.addEventListener('dragleave', () => stage.classList.remove('is-drop'));
    stage.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        stage.classList.remove('is-drop');
        addFiles(e.dataTransfer?.files);
    });
    $('motion-audio-add-btn').addEventListener('click', () => {
        relocateClipId = null;
        $('motion-audio-input').click();
    });
    $('motion-audio-input').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (file) setAudioFile(file, file.path || '');
        e.target.value = '';
    });
    $('motion-relocate-input').addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        const targetId = relocateClipId;
        relocateClipId = null;
        e.target.value = '';
        if (!file || !targetId) return;
        try {
            const probed = await probeFile(file, file.path || '');
            if (disposed) return;
            const prev = session.clips.find((c) => c.id === targetId);
            if (!prev) return;
            const next = {
                ...prev,
                name: probed.name,
                url: probed.url,
                filePath: probed.filePath || prev.filePath,
                width: probed.width || prev.width,
                height: probed.height || prev.height,
                offline: false,
            };
            if (next.kind === 'video' && probed.sourceDuration > 0) {
                next.sourceDuration = probed.sourceDuration;
                Object.assign(next, setTrim(next, { inPoint: prev.inPoint, outPoint: prev.outPoint }));
            }
            media.delete(targetId);
            replaceClip(next);
            refresh();
        } catch (err) {
            console.error(err);
            showToast(t('motion.readError'));
        }
    });
    $('motion-save-btn').addEventListener('click', () => persistNow());
    $('motion-clear-btn').addEventListener('click', async () => {
        stop();
        for (const c of session.clips) {
            if (c.url) URL.revokeObjectURL(c.url);
        }
        media.clear();
        session.clips = [];
        session.selectedId = null;
        session.playhead = 0;
        session.audioTrack = null;
        await clearSavedMotionTimeline();
        setSaveStatus('');
        setExportStatus(t('motion.noAudio'));
        refresh(false);
    });
    $('motion-audio-bar').addEventListener('click', (e) => {
        if (e.target.closest('#motion-audio-remove-btn')) {
            stopAudioPreview();
            session.audioTrack = null;
            setExportStatus(t('motion.noAudio'));
            refresh();
        } else if (e.target.closest('#motion-audio-relocate-btn')) {
            $('motion-audio-input').click();
        }
    });
    $('motion-audio-bar').addEventListener('input', (e) => {
        if (!session.audioTrack) return;
        if (e.target.id === 'motion-audio-gain') {
            session.audioTrack.gain = Number(e.target.value);
            const out = $('motion-audio-gain-out');
            if (out) out.textContent = `${Math.round(session.audioTrack.gain * 100)}%`;
            if (activeAudioNode) {
                try { activeAudioNode.gainNode.gain.setValueAtTime(session.audioTrack.gain, activeAudioNode.ctx.currentTime); } catch { /* ignore */ }
            }
            scheduleSave();
        }
    });
    $('motion-audio-bar').addEventListener('change', (e) => {
        if (!session.audioTrack) return;
        if (e.target.id === 'motion-audio-offset') {
            session.audioTrack.offsetSec = Math.max(0, Number(e.target.value) || 0);
            scheduleSave();
        } else if (e.target.id === 'motion-audio-trim') {
            session.audioTrack.trimInSec = Math.max(0, Number(e.target.value) || 0);
            scheduleSave();
        }
    });
    playBtn.addEventListener('click', () => (playing ? stop() : play()));
    scrubber.addEventListener('input', () => {
        if (playing) stop();
        showAt(Number(scrubber.value));
    });
    $('motion-track').addEventListener('click', (e) => {
        const actionBtn = e.target.closest('[data-clip-action]');
        if (actionBtn) {
            const clip = selectedClip();
            if (!clip) return;
            const action = actionBtn.dataset.clipAction;
            if (action === 'left') session.clips = moveClip(session.clips, clip.id, -1);
            else if (action === 'right') session.clips = moveClip(session.clips, clip.id, 1);
            else if (action === 'relocate') {
                relocateClipId = clip.id;
                $('motion-relocate-input').click();
                return;
            } else if (action === 'remove') {
                if (playing) stop();
                session.clips = removeClip(session.clips, clip.id);
                const entry = media.get(clip.id);
                if (entry?.el?.pause) entry.el.pause();
                media.delete(clip.id);
                if (clip.url) URL.revokeObjectURL(clip.url);
                session.selectedId = session.clips[0]?.id || null;
            }
            refresh();
            return;
        }
        const card = e.target.closest('[data-clip-id]');
        if (card) {
            session.selectedId = card.dataset.clipId;
            const idx = session.clips.findIndex((c) => c.id === session.selectedId);
            if (playing) stop();
            session.playhead = clipStarts(session.clips)[idx] || 0;
            refresh(false);
        }
    });
    $('motion-track').addEventListener('change', (e) => {
        const input = e.target.closest('[data-clip-field]');
        const clip = selectedClip();
        if (!input || !clip) return;
        const field = input.dataset.clipField;
        const value = Number(input.value);
        if (field === 'duration') replaceClip(setImageDuration(clip, value));
        else replaceClip(setTrim(clip, { [field]: value }));
        refresh();
    });
    $('motion-lut-select').addEventListener('change', (e) => {
        session.lutChoice = e.target.value;
        applyLutChoice();
        scheduleSave();
    });
    $('motion-lut-import-btn').addEventListener('click', () => $('motion-lut-input').click());
    $('motion-lut-input').addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            if (file.size > MAX_CUBE_BYTES) throw new Error('trop volumineux');
            const lut = CubeLUT.fromText(await file.text(), file.name.replace(/\.cube$/i, ''));
            session.importedLuts.push(lut);
            session.lutChoice = `imported:${session.importedLuts.length - 1}`;
            $('motion-lut-select').innerHTML = lutOptionsHtml(t);
            applyLutChoice();
        } catch (err) {
            showToast(t('motion.readError'));
            console.error(err);
        }
    });
    host.querySelectorAll('[data-motion-param]').forEach((input) => {
        input.addEventListener('input', () => {
            const key = input.dataset.motionParam;
            const def = SLIDERS.find((s) => s.key === key);
            session.params[key] = Number(input.value);
            $(`motion-${key}-out`).textContent = sliderText(def, session.params[key]);
            renderer.setParams(session.params);
            if (!playing) draw();
            scheduleSave();
        });
    });
    const syncSliders = () => {
        for (const s of SLIDERS) {
            const inp = $(`motion-${s.key}`);
            const out = $(`motion-${s.key}-out`);
            if (inp) inp.value = String(session.params[s.key]);
            if (out) out.textContent = sliderText(s, session.params[s.key]);
        }
    };
    $('motion-film-look').addEventListener('change', (e) => {
        session.params.filmLook = e.target.value || 'none';
        renderer.setParams(session.params);
        if (!playing) draw();
        scheduleSave();
    });
    $('motion-template').addEventListener('change', (e) => {
        session.template = e.target.value;
        const tpl = getTemplate(session.template);
        session.params = tpl
            ? { ...session.params, ...tpl.params }
            : { ...session.params, ...EFFECT_DEFAULTS };
        detection.reset();
        syncSliders();
        renderer.setParams(session.params);
        if (!playing) draw();
        scheduleSave();
    });
    $('motion-format').addEventListener('change', (e) => {
        session.format = e.target.value;
        fitCanvas();
        if (!playing) draw();
        scheduleSave();
    });
    $('motion-fps').addEventListener('change', (e) => {
        session.fps = Number(e.target.value) || 30;
        renderer.setFps?.(session.fps);
        scheduleSave();
    });
    $('motion-export-btn').addEventListener('click', runExport);
    $('motion-cancel-btn').addEventListener('click', () => session.exportController?.abort());
    if (session.exportController) {
        $('motion-cancel-btn').hidden = false;
        $('motion-export-btn').disabled = true;
    }
    if (session.exportStatus) setExportStatus(session.exportStatus);

    const unsubscribe = subscribeLutLibrary(() => {
        const select = $('motion-lut-select');
        if (select) select.innerHTML = lutOptionsHtml(t);
    });

    // L'encodeur disponible n'est connu qu'en interrogeant WebCodecs : vérification en tâche de fond.
    import('./motion-export.js').then(async ({ pickExportCodec }) => {
        const f = OUTPUT_FORMATS[session.format] || OUTPUT_FORMATS['16:9'];
        const choice = await pickExportCodec(f.width, f.height);
        if (disposed) return;
        if (!choice) {
            $('motion-export-btn').dataset.noEncoder = '1';
            setExportStatus(t('motion.noEncoder'));
        }
        updateTransport();
    }).catch((err) => console.error(err));

    const hydrateSavedTimeline = async () => {
        if (session.loadedFromStorage || session.clips.length > 0 || session.audioTrack) return;
        session.loadedFromStorage = true;
        const saved = await loadSavedMotionTimeline();
        if (disposed || !saved) return;
        session.format = saved.format;
        session.fps = saved.fps;
        session.lutChoice = saved.lutChoice || 'none';
        session.params = { ...session.params, ...saved.params };
        session.clips = saved.clips;
        session.selectedId = saved.clips[0]?.id || null;
        session.audioTrack = saved.audioTrack;

        // Mise à jour des contrôles restaurés
        $('motion-format').value = session.format;
        $('motion-fps').value = String(session.fps);
        $('motion-lut-select').innerHTML = lutOptionsHtml(t);
        $('motion-film-look').innerHTML = filmLookOptionsHtml(t);
        syncSliders();
        renderer.setParams(session.params);
        renderer.setFps?.(session.fps);
        fitCanvas();
        applyLutChoice();

        // Sous Tauri, recharger automatiquement les fichiers locaux qui ont un filePath accessible
        if (readBinaryFile) {
            for (let i = 0; i < session.clips.length; i++) {
                const c = session.clips[i];
                if (!c.filePath) continue;
                try {
                    const bytes = await readBinaryFile(c.filePath);
                    if (disposed) return;
                    const blob = new Blob([bytes], { type: guessMimeFromPath(c.filePath) });
                    session.clips[i] = { ...c, url: URL.createObjectURL(blob), offline: false };
                } catch { /* reste marqué offline pour relocalisation manuelle */ }
            }
            if (session.audioTrack?.filePath) {
                try {
                    const bytes = await readBinaryFile(session.audioTrack.filePath);
                    if (disposed) return;
                    const decoded = await decodeAudioFile(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), session.audioTrack.name);
                    session.audioTrack = { ...session.audioTrack, buffer: decoded.buffer, durationSec: decoded.durationSec, offline: false };
                } catch { /* reste marqué offline */ }
            }
        }
        if (!disposed) {
            setSaveStatus(t('motion.restored'));
            renderAudioBar();
            renderTrack();
            updateTransport();
            showAt(session.playhead);
        }
    };

    fitCanvas();
    renderAudioBar();
    renderTrack();
    updateTransport();
    applyLutChoice();
    showAt(session.playhead);
    hydrateSavedTimeline();

    return () => {
        stop();
        if (saveTimer) {
            clearTimeout(saveTimer);
            saveTimer = 0;
            saveMotionTimeline(session);
        }
        setAnimatePlaying(false);
        disposed = true;
        unsubscribe();
        for (const { el } of media.values()) {
            if (el?.pause) {
                el.pause();
                el.removeAttribute('src');
                el.load();
            }
        }
        media.clear();
        renderer.dispose();
        // Les URL objet des clips restent valides : la timeline est retrouvée au retour sur l'onglet.
    };
}
