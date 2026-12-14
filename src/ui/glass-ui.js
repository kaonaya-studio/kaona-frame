/**
 * Kaona Frame — comportements de la couche « verre » (voir styles/frame-glass.css).
 *
 * 1. Menus déroulants de la barre d'options Layers (`details.ps-more-actions-popover`) :
 *    le panneau est placé en position fixe sous son bouton, borné à la fenêtre (la barre
 *    d'options défile horizontalement et couperait un panneau en position absolue).
 *    Un seul ouvert à la fois ; Échap ou un clic ailleurs le ferme.
 * 2. Fenêtres (`.modal-card`) : déplaçables par leur en-tête, pour voir l'image dessous.
 */

const POPOVER_SELECTOR = 'details.ps-more-actions-popover';
const DRAG_HANDLE_SELECTOR = '.modal-head, .modal-header';
const NO_DRAG_SELECTOR = 'button, input, select, textarea, a, label, [contenteditable="true"]';

export function placePopoverPanel(details) {
    const summary = details.querySelector(':scope > summary');
    const panel = details.querySelector(':scope > .ps-popover-panel');
    if (!summary || !panel) return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const r = summary.getBoundingClientRect();
    const width = Math.min(520, vw - 24);
    const alignRight = details.classList.contains('ps-align-right') || panel.classList.contains('ps-popover-right');
    let left = alignRight ? r.right - width : r.left;
    left = Math.max(12, Math.min(left, vw - width - 12));
    const top = Math.round(r.bottom + 6);
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${top}px`;
    panel.style.maxHeight = `${Math.max(160, vh - top - 12)}px`;
    panel.classList.add('is-placed');
}

function closeOtherPopovers(except = null) {
    document.querySelectorAll(`${POPOVER_SELECTOR}[open]`).forEach((d) => {
        if (d !== except) d.open = false;
    });
}

function onToggle(e) {
    const details = e.target;
    if (!(details instanceof HTMLElement) || !details.matches?.(POPOVER_SELECTOR)) return;
    const panel = details.querySelector(':scope > .ps-popover-panel');
    if (details.open) {
        closeOtherPopovers(details);
        placePopoverPanel(details);
        // Un clic sur une action ferme le menu (comme un vrai menu).
        if (panel && !panel.__kGlassBound) {
            panel.__kGlassBound = true;
            panel.addEventListener('click', (ev) => {
                if (ev.target.closest?.('button')) setTimeout(() => { details.open = false; }, 0);
            });
        }
    } else {
        panel?.classList.remove('is-placed');
    }
}

function onPointerDownOutside(e) {
    const open = document.querySelectorAll(`${POPOVER_SELECTOR}[open]`);
    if (!open.length) return;
    open.forEach((d) => {
        if (!d.contains(e.target)) d.open = false;
    });
}

function onKeyDown(e) {
    if (e.key !== 'Escape') return;
    const open = document.querySelectorAll(`${POPOVER_SELECTOR}[open]`);
    if (!open.length) return;
    open.forEach((d) => { d.open = false; });
    e.stopPropagation();
}

function onResize() {
    document.querySelectorAll(`${POPOVER_SELECTOR}[open]`).forEach(placePopoverPanel);
}

/** Déplace une fenêtre par son en-tête ; elle reste entièrement atteignable à l'écran. */
function onDragStart(e) {
    if (e.button !== 0) return;
    const handle = e.target.closest?.(DRAG_HANDLE_SELECTOR);
    if (!handle || e.target.closest(NO_DRAG_SELECTOR)) return;
    const card = handle.closest('.modal-card');
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (!card.classList.contains('k-dragged')) {
        card.style.width = `${Math.round(rect.width)}px`;
        card.classList.add('k-dragged');
    }
    card.style.left = `${Math.round(rect.left)}px`;
    card.style.top = `${Math.round(rect.top)}px`;
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    e.preventDefault();
    try { handle.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    const move = (ev) => {
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const left = Math.max(-rect.width + 80, Math.min(ev.clientX - dx, vw - 80));
        const top = Math.max(0, Math.min(ev.clientY - dy, vh - 48));
        card.style.left = `${Math.round(left)}px`;
        card.style.top = `${Math.round(top)}px`;
    };
    const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
}

export function installGlassUi(doc = document) {
    if (doc.__kGlassUi) return;
    doc.__kGlassUi = true;
    doc.addEventListener('toggle', onToggle, true);
    doc.addEventListener('pointerdown', onPointerDownOutside, true);
    doc.addEventListener('pointerdown', onDragStart);
    doc.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
}

if (typeof document !== 'undefined') installGlassUi(document);
