// Kaona Kit 1.3.0 — Bridge for Kaona Frame (sounds, priority gestures, glass selects, WebGL2 & perf guards)
// Kit files live unmodified in vendor/kaona-kit/1.3.0/.

import '../../vendor/kaona-kit/1.3.0/kaona-sons.js';
import '../../vendor/kaona-kit/1.3.0/kaona-motion.js';
import '../../vendor/kaona-kit/1.3.0/kaona-sons-reglages.js';
import { iconSvg } from '../ui/icons.js';

const SONS_STORAGE_KEY = 'kaona:sons';
const HAS_DOM = typeof document !== 'undefined' && typeof window !== 'undefined';

function getSons() {
    return typeof globalThis !== 'undefined' ? globalThis.KaonaSons || null : null;
}

function getMotion() {
    return typeof globalThis !== 'undefined' ? globalThis.KaonaMotion || null : null;
}

/**
 * Habille les <select> d'un conteneur en menus de verre dépoli (KaonaMotion.select.enhance, Kit 1.1.0, inchangé en 1.2.0).
 * Le <select> natif reste dans le DOM, caché, avec sa valeur et son événement `change` : le code
 * existant qui lit `.value` ou écoute `change` continue de marcher. Sans le kit, rien ne change.
 */
export function enhanceGlassSelects(root, selector = 'select.form-select') {
    const motion = getMotion();
    if (!HAS_DOM || !root || !motion?.select?.enhance) return 0;
    let n = 0;
    root.querySelectorAll(selector).forEach((sel) => {
        try {
            if (motion.select.enhance(sel, { className: 'k-glass-select', label: sel.getAttribute('aria-label') || '' })) n++;
        } catch { /* le <select> natif reste utilisable */ }
    });
    return n;
}

export function isReducedMotion() {
    if (!HAS_DOM) return true;
    const html = document.documentElement;
    if (html.classList.contains('kaona-calm') || html.classList.contains('kaona-lite')) return true;
    if (html.getAttribute('data-perf') === 'low') return true;
    if (document.hidden) return true;
    try {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    } catch { /* ignore */ }
    return false;
}

export function isCanvasBusy() {
    if (!HAS_DOM) return false;
    const html = document.documentElement;
    return html.dataset.kaonaPainting === '1' || html.dataset.kaonaAnimatePlaying === '1';
}

export function setCanvasPainting(active) {
    if (!HAS_DOM) return;
    if (active) document.documentElement.dataset.kaonaPainting = '1';
    else delete document.documentElement.dataset.kaonaPainting;
}

export function setAnimatePlaying(active) {
    if (!HAS_DOM) return;
    if (active) document.documentElement.dataset.kaonaAnimatePlaying = '1';
    else delete document.documentElement.dataset.kaonaAnimatePlaying;
}

export function playSound(id, opts) {
    const sons = getSons();
    if (!sons || typeof sons.jouer !== 'function') return false;
    try {
        return Boolean(sons.jouer(id, opts));
    } catch {
        return false;
    }
}

export function isSoundsEnabled() {
    const sons = getSons();
    if (sons && typeof sons.couper === 'function') {
        try {
            return !sons.couper();
        } catch { /* fallback */ }
    }
    try {
        if (typeof localStorage !== 'undefined') {
            return localStorage.getItem(SONS_STORAGE_KEY) !== 'off';
        }
    } catch { /* ignore */ }
    return true;
}

export function setSoundsEnabled(enabled) {
    const muted = !enabled;
    const sons = getSons();
    if (sons && typeof sons.couper === 'function') {
        try {
            sons.couper(muted);
        } catch { /* ignore */ }
    } else {
        try {
            if (typeof localStorage !== 'undefined') {
                if (muted) localStorage.setItem(SONS_STORAGE_KEY, 'off');
                else localStorage.removeItem(SONS_STORAGE_KEY);
            }
        } catch { /* ignore */ }
    }
    if (!muted) playSound('toggle-on');
    return !muted;
}

// Kit 1.3.0 : les sons réglables type par type, comme dans Kaona Flow. Le bloc du kit
// (« Interface sounds » puis un interrupteur par type) agit tout de suite et se garde dans
// `kaona:sons` / `kaona:sons:off`, les clés communes à la suite. Pas de ligne « Hover » sans souris.
export const SOUND_GROUP_IDS = Object.freeze(['hover', 'click', 'toggles', 'notify', 'feedback', 'windows']);

export function hasFinePointer() {
    if (!HAS_DOM) return false;
    try {
        return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    } catch {
        return true;
    }
}

export function mountSoundSettings(host, translate, { hover = hasFinePointer() } = {}) {
    const sons = getSons();
    if (!HAS_DOM || !host || typeof sons?.reglages !== 'function' || typeof translate !== 'function') return null;
    const groups = {};
    for (const id of SOUND_GROUP_IDS) groups[id] = translate(`settings.sounds.group.${id}`);
    return sons.reglages(host, {
        labels: {
            title: translate('settings.sounds.title'),
            desc: translate('settings.sounds.desc'),
            types: translate('settings.sounds.types'),
            groups,
        },
        groupes: hover ? SOUND_GROUP_IDS.slice() : SOUND_GROUP_IDS.filter((id) => id !== 'hover'),
    });
}

export function updateKaonaKitLocale(translate) {
    const motion = getMotion();
    if (!motion?.toasts?.configure || typeof translate !== 'function') return;
    motion.toasts.configure({
        label: translate('notifications.label'),
        closeLabel: translate('notifications.close'),
    });
}

// ---------------------------------------------------------------------------
// Kit 1.2.0 : garde-fou commun. Le canvas WebGL2 ne perd aucune image : rien ne bouge par-dessus
// pendant qu'on peint, qu'on tire un curseur ou que la timeline d'Animate lit (`isCanvasBusy`).
// ---------------------------------------------------------------------------

function canAnimate() {
    return HAS_DOM && !isReducedMotion() && !isCanvasBusy();
}

/** Pictogramme SVG de l'appli en élément (le HUD du kit prend un Element). */
function iconElement(name, size = 22) {
    if (!HAS_DOM) return null;
    const tpl = document.createElement('template');
    tpl.innerHTML = iconSvg(name, { size }).trim();
    return tpl.content.firstElementChild || null;
}

// ---------------------------------------------------------------------------
// s3·a3 (pill) + s1·d2 (swap) — onglets Develop / Edit / Animate et sous-onglets
// Bibliothèque / Développement / Tirage. `renderApp()` reconstruit la barre : on retient l'onglet
// actif avant (`captureTabPills`), puis la pastille du kit repart de lui jusqu'au nouvel onglet.
// ---------------------------------------------------------------------------

const TAB_PILL_HOSTS = Object.freeze([
    Object.freeze({ host: '.k-frame-tabs', active: '.k-frame-tab.active', key: 'data-frame-tab' }),
    Object.freeze({ host: '.module-picker', active: '.module-btn.active', key: 'data-module' }),
]);
const pendingPillFrom = new Map();

export function captureTabPills() {
    if (!HAS_DOM) return;
    for (const h of TAB_PILL_HOSTS) {
        const el = document.querySelector(`${h.host} ${h.active}`);
        const k = el?.getAttribute(h.key);
        if (k) pendingPillFrom.set(h.host, k);
    }
}

export function syncTabPills() {
    const motion = getMotion();
    if (!HAS_DOM || !motion?.pill) return;
    for (const h of TAB_PILL_HOSTS) {
        const host = document.querySelector(h.host);
        const from = pendingPillFrom.get(h.host);
        pendingPillFrom.delete(h.host);
        if (!host) continue;
        const active = host.querySelector(h.active);
        const activeKey = active?.getAttribute(h.key);
        const fresh = !Array.from(host.children).some((c) => c.classList.contains('kpill'));
        if (from && activeKey && from !== activeKey && canAnimate()) {
            const fromEl = host.querySelector(`[${h.key}="${CSS.escape(from)}"]`);
            if (fresh && fromEl) motion.pill(host, fromEl, { instant: true });
            motion.pill(host, active);
        } else {
            motion.pill(host, active, { instant: true });
        }
    }
}

/** Compatibilité : la position de départ est maintenant retenue par `captureTabPills()`. */
export function captureActiveFrameTabRect() {
    captureTabPills();
    return null;
}

export function animateFrameTabArrival(nextLabel = '') {
    if (!HAS_DOM) return;
    const motion = getMotion();
    const badgeEl = document.getElementById('frame-active-workspace-title');
    if (badgeEl && nextLabel && badgeEl.textContent !== nextLabel) {
        if (canAnimate() && motion?.swap) motion.swap(badgeEl, nextLabel);
        else badgeEl.textContent = nextLabel;
    }
    // La pastille, elle, est posée par `syncTabPills()` à la fin de `renderApp()`.
}

// ---------------------------------------------------------------------------
// s6·c4 + s2·h3 — confirm : reflet pendant le travail, progression, puis coche dessinée et `done`,
// ou la tête qui se secoue et `error`. Export photo, export .cube, rendu vidéo d'Animate.
// ---------------------------------------------------------------------------

const confirmByButton = new WeakMap();

export function startExportButtonFeedback(btn, runningLabel = '') {
    const motion = getMotion();
    if (!HAS_DOM || !btn || !motion?.confirm) return null;
    const c = motion.confirm(btn, { label: runningLabel || null, sound: true });
    if (c) confirmByButton.set(btn, c);
    return c;
}

export function setExportButtonProgress(btn, ratio) {
    const c = btn ? confirmByButton.get(btn) : null;
    if (c?.busy()) c.progress(Math.max(0, Math.min(1, Number(ratio) || 0)));
}

export function finishExportButtonFeedback(btn, { ok = true, doneLabel = '', failLabel = '', cancelled = false } = {}) {
    const c = btn ? confirmByButton.get(btn) : null;
    if (!c) return;
    confirmByButton.delete(btn);
    if (cancelled) c.reset();
    else if (ok) c.done(doneLabel || null);
    else c.fail(failLabel || null);
}

/** `work()` renvoie une valeur vraie (fait), `null`/`undefined` (annulé par l'utilisateur) ou lève (échec). */
export async function runWithConfirm(btn, work, { runningLabel = '', doneLabel = '', failLabel = '' } = {}) {
    if (btn?.dataset?.kaonaBusy === '1') return undefined;
    startExportButtonFeedback(btn, runningLabel);
    try {
        const res = await work();
        finishExportButtonFeedback(btn, res ? { ok: true, doneLabel } : { cancelled: true });
        return res;
    } catch (err) {
        finishExportButtonFeedback(btn, { ok: false, failLabel });
        throw err;
    }
}

// ---------------------------------------------------------------------------
// s6·b2 — hud.show : le carré de verre à seize pavés, pour les réglages faits au CLAVIER
// (exposition, luminosité… dans Develop ; taille du pinceau, opacité, zoom dans Edit).
// Jamais pendant qu'on tire un curseur à la souris ou qu'on peint.
// ---------------------------------------------------------------------------

export function showGlassHud({ label = '', valueText = '', ratio = 0.5, icon = 'sun' } = {}) {
    const motion = getMotion();
    if (!HAS_DOM || isCanvasBusy() || !motion?.hud?.show) return;
    const text = [label, valueText].filter(Boolean).join(' ');
    motion.hud.show({ value: Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0.5)), icon: iconElement(icon), label: text });
}

// ---------------------------------------------------------------------------
// s4·a5 (loading / progress ring via KaonaMotion.ring)
// ---------------------------------------------------------------------------

export function mountProgressRing(container, { max = 24, value = 0, label = '' } = {}) {
    if (!HAS_DOM || !container) return null;
    const motion = getMotion();
    if (!motion?.ring?.create) return null;
    const ring = motion.ring.create({
        max,
        value,
        readOnly: true,
        label,
    });
    ring.el.classList.add('k-frame-progress-ring');
    container.appendChild(ring.el);
    return {
        el: ring.el,
        update(ratio, centerText = '') {
            const clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
            ring.set(Math.round(clamped * max));
            if (centerText) ring.center(centerText, '');
        },
        destroy() {
            ring.el.remove();
        },
    };
}

// ---------------------------------------------------------------------------
// s15·m2 / s15·g4 — dissolve + flip, puis s6·a8 undoBar. Calque, look, photo supprimés.
// ---------------------------------------------------------------------------

const FLIP_SETTLE_MS = 270;

/** L'élément se défait (`pop`, `sink` ou `tiles`), puis `onCommit()` ; la liste se referme par `flip`. */
export function dissolveAndRemove(el, onCommit, { mode = 'pop', list = null } = {}) {
    const motion = getMotion();
    const many = Array.isArray(el);
    if (!el || (many && !el.length) || !canAnimate() || !motion?.dissolve) {
        onCommit?.();
        return;
    }
    if (many) {
        motion.dissolve(el, () => onCommit?.(), { mode, sound: true });
        return;
    }
    motion.dissolve(el, () => {
        // `renderApp()` reconstruit les listes : on retire d'abord la ligne et la liste se referme
        // (flip, 260 ms), puis l'état change et l'interface se redessine.
        if (list && list.isConnected && list.contains(el) && motion.flip) {
            motion.flip(list, () => el.remove());
            window.setTimeout(() => onCommit?.(), FLIP_SETTLE_MS);
        } else {
            onCommit?.();
        }
    }, { mode, sound: true });
}

export function animateLayerRowDelete(rowEl, onCommit) {
    dissolveAndRemove(rowEl, onCommit, { mode: 'pop', list: rowEl?.parentElement || null });
}

export function showUndoCountdown({ message = '', undoLabel = 'Undo', onUndo, onCommit, durationMs = 5000 } = {}) {
    const motion = getMotion();
    if (!HAS_DOM || !message || !motion?.undoBar) return;
    motion.undoBar({
        text: message,
        actionLabel: undoLabel,
        timeout: durationMs,
        sound: true,
        onUndo: () => onUndo?.(),
        onCommit: () => onCommit?.(),
    });
}

// ---------------------------------------------------------------------------
// s5·a3 / s8·d1 — like : drapeau « retenue », look favori. Le cœur prend l'accent de l'appli
// (`--kaona-like` = `--kaona-accent`), son `drop`. L'état (aria-pressed, .is-liked) est posé tout de suite.
// ---------------------------------------------------------------------------

export function animateLike(btn, on, { target = null } = {}) {
    const motion = getMotion();
    if (!HAS_DOM || !btn || !motion?.like) return;
    if (isCanvasBusy()) {
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.classList.toggle('is-liked', Boolean(on));
        return;
    }
    motion.like(btn, Boolean(on), { target: on ? target : null, sound: Boolean(on) });
}

// ---------------------------------------------------------------------------
// s2·m1 / s14·m3 — flyTo : la photo importée, le look ajouté, qui file vers sa place.
// ---------------------------------------------------------------------------

export function flyToTarget(source, target, { onArrive, sound = true } = {}) {
    const motion = getMotion();
    if (!source || !target || !canAnimate() || !motion?.flyTo) {
        onArrive?.();
        return;
    }
    motion.flyTo(source, target, { scale: 0.45, sound, onArrive: () => onArrive?.() });
}

// ---------------------------------------------------------------------------
// Kit 1.3.0, les gestes P2 de la carte : le calque ajouté arrive (s7·e3, `cascade`), ce qu'on annule
// clignote (s9·c3, `flash`). Edit reconstruit sa liste de calques à chaque rendu : on retient les
// calques vus, et seuls les nouveaux bougent. Jamais pendant qu'on peint (garde-fou WebGL2).
// ---------------------------------------------------------------------------

const LAYER_ROW_SELECTOR = '.ps-layer-row[data-ps-select-layer]';
let seenLayerRows = null;

export function revealNewLayerRows() {
    if (!HAS_DOM) return 0;
    const rows = Array.from(document.querySelectorAll(LAYER_ROW_SELECTOR));
    if (!rows.length) return 0;
    const keys = rows.map((el) => el.getAttribute('data-ps-select-layer'));
    const seen = seenLayerRows;
    seenLayerRows = new Set(keys);
    if (!seen) return 0;
    const fresh = rows.filter((el, i) => !seen.has(keys[i]));
    // Tout est nouveau : un autre document s'est ouvert, rien n'« arrive » dans la liste.
    if (fresh.length === rows.length) return 0;
    const motion = getMotion();
    if (!fresh.length || !canAnimate() || !motion?.cascade) return 0;
    return motion.cascade(fresh);
}

/** s7·e2 (en partie : `bump`) : un réglage remis à sa valeur par défaut (double-clic), son chiffre sursaute. */
export function bumpResetValue(key) {
    const motion = getMotion();
    if (!HAS_DOM || !key || !canAnimate() || !motion?.bump) return false;
    const field = document.querySelector(`[data-num-input="${CSS.escape(key)}"]`);
    return field ? motion.bump(field, { scale: 1.12 }) : false;
}

const LAYER_SIGNATURE_FIELDS = Object.freeze(['name', 'visible', 'opacity', 'blendMode', 'x', 'y', 'scaleX', 'scaleY', 'rotation', 'clippingMask', 'locked', 'fillOpacity']);

/** Une empreinte légère de chaque calque (pas ses pixels) : sert à voir ce qu'une annulation a changé. */
export function layerSignatures(layers) {
    const out = new Map();
    for (const l of layers || []) {
        if (!l?.id) continue;
        out.set(l.id, LAYER_SIGNATURE_FIELDS.map((f) => String(l[f] ?? '')).join('|') + `|${Array.isArray(l.filters) ? l.filters.length : 0}|${l.revision ?? ''}`);
    }
    return out;
}

export function flashChangedLayerRows(before, after) {
    if (!HAS_DOM || !before || !after) return 0;
    const motion = getMotion();
    if (!canAnimate() || !motion?.flash) return 0;
    let n = 0;
    for (const [id, sig] of after) {
        if (before.get(id) === sig) continue;
        const row = document.querySelector(`.ps-layer-row[data-ps-select-layer="${CSS.escape(id)}"]`);
        if (row && motion.flash(row)) n++;
    }
    return n;
}

// ---------------------------------------------------------------------------
// s3·a2 + s15·s1 — cascade + highlight : la recherche de modèles, de looks, de filtres.
// ---------------------------------------------------------------------------

const cascadeMemos = new Map();

/**
 * `list` : la racine où surligner ; `items` : les éléments qui arrivent (par défaut ses enfants).
 * `memo` : un nom stable, pour que seuls les NOUVEAUX éléments arrivent même quand `renderApp()`
 * a reconstruit la liste (la mémoire du kit est rangée par conteneur).
 */
export function revealSearchResults(list, query, { items = null, key = (el) => el.dataset.kaonaKey || el.textContent, memo = '' } = {}) {
    const motion = getMotion();
    if (!HAS_DOM || !list || !motion) return 0;
    let n = 0;
    if (motion.highlight) {
        motion.highlight.clear?.(list);
        n = String(query || '').trim() ? motion.highlight(list, String(query)) : 0;
    }
    if (motion.cascade && canAnimate()) {
        let container = list;
        if (memo) {
            if (!cascadeMemos.has(memo)) cascadeMemos.set(memo, document.createElement('div'));
            container = cascadeMemos.get(memo);
        }
        const els = items ? Array.from(items) : Array.from(list.children);
        motion.cascade(els, { container, key, stagger: 22, distance: 6 });
    }
    return n;
}

// ---------------------------------------------------------------------------
// s2·d2 — toggle.enhance : les cases des Réglages deviennent l'interrupteur « goutte ».
// La case reste la source (valeur, `change`, `<label>`).
// ---------------------------------------------------------------------------

export function enhanceToggles(root, selector = 'input[type="checkbox"][data-kaona-toggle]') {
    const motion = getMotion();
    if (!HAS_DOM || !root || !motion?.toggle?.enhance) return 0;
    let n = 0;
    root.querySelectorAll(selector).forEach((box) => {
        try {
            if (motion.toggle.enhance(box, { sound: true })) n++;
        } catch { /* la case native reste utilisable */ }
    });
    return n;
}

// ---------------------------------------------------------------------------
// s3·b1 / s6·b6 — themeRipple. `cover` (le disque) seulement hors session d'édition active
// (rien ne peint, rien ne lit) ; sinon l'onde `wave`, plus légère.
// ---------------------------------------------------------------------------

export function rippleTheme(origin, apply, { color = '', editing = false } = {}) {
    const motion = getMotion();
    if (!HAS_DOM || !motion?.themeRipple || isReducedMotion()) {
        apply?.();
        return;
    }
    const mode = editing || isCanvasBusy() ? 'wave' : 'cover';
    motion.themeRipple(origin, () => apply?.(), color ? { mode, color } : { mode });
}

// ---------------------------------------------------------------------------
// s3·c1 (invalid input shake + red border + error sound)
// ---------------------------------------------------------------------------

export function markInputInvalid(inputEl) {
    playSound('error');
    const motion = getMotion();
    if (inputEl && motion?.invalid) {
        motion.invalid(inputEl);
    }
}

// ---------------------------------------------------------------------------
// s6·d3 (drop zone overlay — active ONLY while dragging files over window)
// ---------------------------------------------------------------------------

let dropOverlayBound = false;

export function installDropZoneOverlay({ getTitle, getHint, isDisabled } = {}) {
    if (!HAS_DOM || dropOverlayBound) return;
    dropOverlayBound = true;
    let depth = 0;
    let overlay = null;

    const removeOverlay = () => {
        depth = 0;
        if (overlay) {
            overlay.remove();
            overlay = null;
        }
    };

    const showOverlay = () => {
        if (overlay || isDisabled?.()) return;
        overlay = document.createElement('div');
        overlay.id = 'kaona-drop-overlay';
        overlay.className = 'k-drop-overlay';
        overlay.innerHTML = `
            <div class="k-drop-overlay__card">
                <div class="k-drop-overlay__arrow" aria-hidden="true">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                        <path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                </div>
                <div class="k-drop-overlay__title"></div>
                <div class="k-drop-overlay__hint"></div>
            </div>
        `;
        const tEl = overlay.querySelector('.k-drop-overlay__title');
        const hEl = overlay.querySelector('.k-drop-overlay__hint');
        if (tEl) tEl.textContent = getTitle?.() || 'Drop files to import';
        if (hEl) hEl.textContent = getHint?.() || 'RAW, DNG, PSD, PNG, JPEG, XMP, LUT .cube';
        document.body.appendChild(overlay);
    };

    const hasFiles = (e) => {
        const types = e.dataTransfer?.types;
        if (!types) return false;
        return Array.from(types).includes('Files');
    };

    window.addEventListener('dragenter', (e) => {
        if (!hasFiles(e)) return;
        depth++;
        showOverlay();
    });
    window.addEventListener('dragleave', () => {
        depth = Math.max(0, depth - 1);
        if (depth === 0) removeOverlay();
    });
    window.addEventListener('drop', () => {
        removeOverlay();
    });
    window.addEventListener('blur', removeOverlay);
}

// ---------------------------------------------------------------------------
// Global sound delegation (click + menus-only mouse hover)
// ---------------------------------------------------------------------------

const MENU_HOVER_SELECTOR = [
    '.k-unified-menubar [data-menu-toggle]',
    '.k-menu-dropdown button:not([disabled])',
    '.k-ctx-item:not(.is-disabled)',
    '.assistants-item:not([disabled])',
    '.ps-popover-panel button:not([disabled])',
].join(', ');

const CLICK_SOUND_SELECTOR = [
    '[data-frame-tab]',
    '[data-action="switch-module"]',
    '.k-unified-menubar [data-menu-toggle]',
    '.k-menu-dropdown button:not([disabled])',
    '.k-ctx-item:not(.is-disabled)',
    '.assistants-item:not([disabled])',
    '.btn-primary:not([disabled])',
    '.btn-subtle:not([disabled])',
    '.ps-chip-btn:not([disabled])',
].join(', ');

let kitInitialized = false;

export function initKaonaKit({ translate } = {}) {
    if (!HAS_DOM || kitInitialized) return;
    kitInitialized = true;

    if (typeof translate === 'function') {
        updateKaonaKitLocale(translate);
    }

    // Delegated hover sound — menus ONLY, mouse pointer ONLY
    let lastHovered = null;
    document.addEventListener('pointerover', (e) => {
        if (e.pointerType !== 'mouse') return;
        if (isCanvasBusy()) return;
        const target = e.target?.closest?.(MENU_HOVER_SELECTOR);
        if (!target || target === lastHovered) return;
        lastHovered = target;
        playSound('hover');
    }, { passive: true });

    document.addEventListener('pointerout', (e) => {
        if (lastHovered && !lastHovered.contains(e.relatedTarget)) {
            lastHovered = null;
        }
    }, { passive: true });

    // Delegated click / cancel sounds (one gesture, one sound)
    document.addEventListener('click', (e) => {
        if (!e.isTrusted) return;
        if (isCanvasBusy()) return;
        const target = e.target?.closest?.(CLICK_SOUND_SELECTOR);
        if (!target) return;
        if (target.id === 'modal-cancel-btn' || target.id === 'modal-close-btn') {
            playSound('cancel');
            return;
        }
        if (target.id === 'ps-undo-btn') {
            playSound('cancel');
            return;
        }
        if (target.hasAttribute('data-kaona-no-click-sound')) return;
        playSound('click');
    }, { passive: true });
}
