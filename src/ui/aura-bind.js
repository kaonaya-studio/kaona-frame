import { iconForGlyph, iconSvg } from './icons.js';

/* Applique le style « Aura » aux boutons de l'appli : classes k-aura, libellé dans .k-lab,
   curseur lumineux (aura-g.js). */

const ACCENT = '.btn-primary, .accent-btn';
const GHOST = '.btn-ghost, .k-topbar-ghost';
const PLAIN = '.btn, .btn-subtle, .ps-chip-btn, .kaona-id-btn, .lrc-icon-btn, .icon-btn';
const ALL = `${ACCENT}, ${GHOST}, ${PLAIN}`;
// Boutons d'action avec libellé : verre « Goutte » (k-liquid). Les barres d'outils et les boutons-icônes restent en k-aura.
const LIQUID = '.btn, .btn-primary, .btn-subtle, .accent-btn, .kaona-id-btn';
const TOOLBAR = '.filmstrip-bar, .topbar-actions';

const GLYPH_ONLY_RE = /^[^\p{L}\p{N}\s]{1,3}$/u;

/** Remplace un pictogramme texte seul (✕, ↻…) par l'icône du jeu commun. */
function swapGlyphOnly(btn) {
    for (const node of Array.from(btn.childNodes)) {
        const el = node.nodeType === 1 && node.tagName === 'SPAN' && !node.children.length ? node : null;
        const text = (el ? el.textContent : node.nodeType === 3 ? node.nodeValue : '').trim();
        if (!text || !GLYPH_ONLY_RE.test(text)) continue;
        const name = iconForGlyph(text);
        if (!name) continue;
        const tpl = document.createElement('template');
        tpl.innerHTML = iconSvg(name, { size: 16 });
        (el || node).replaceWith(tpl.content.firstChild);
    }
}

function wrapLabel(btn) {
    swapGlyphOnly(btn);
    let hasLabel = false;
    for (const node of Array.from(btn.childNodes)) {
        if (node.nodeType === 3 && node.nodeValue.trim()) {
            const span = document.createElement('span');
            span.className = 'k-lab';
            node.replaceWith(span);
            span.appendChild(node);
            hasLabel = true;
        } else if (node.nodeType === 1 && node.tagName === 'SPAN' && !node.querySelector('svg') && node.textContent.trim()) {
            node.classList.add('k-lab');
            hasLabel = true;
        } else if (node.nodeType === 1 && node.classList?.contains('k-lab')) {
            hasLabel = true;
        }
    }
    return hasLabel;
}

/** Ajoute les classes Aura à un bouton existant (idempotent). */
export function upgradeButton(btn) {
    if (!btn || btn.nodeType !== 1 || btn.tagName !== 'BUTTON') return;
    if ((btn.classList.contains('k-aura') || btn.classList.contains('k-liquid')) && btn.dataset.auraDone === '1') {
        wrapLabel(btn);
        return;
    }
    if (btn.closest('.k-winbtns, .k-menu, .kselect, .k-seg')) return;
    const labelled = wrapLabel(btn);
    if (labelled && btn.matches(LIQUID) && !btn.closest(TOOLBAR)) {
        btn.classList.add('k-liquid');
        if (!btn.matches('.modal-footer button')) btn.classList.add('k-liquid--sm');
        if (btn.matches(ACCENT)) btn.classList.add('k-liquid--accent');
        btn.dataset.auraDone = '1';
        return;
    }
    btn.classList.add('k-aura');
    if (!btn.matches('.modal-footer button')) btn.classList.add('k-aura--sm');
    if (btn.matches(ACCENT)) btn.classList.add('k-aura--accent');
    else if (btn.matches(GHOST)) btn.classList.add('k-aura--ghost');
    if (!labelled && btn.querySelector('svg')) btn.classList.add('k-aura--icon');
    btn.dataset.auraDone = '1';
}

export function upgradeTree(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches?.(ALL)) upgradeButton(root);
    root.querySelectorAll?.(ALL).forEach(upgradeButton);
    const host = root.closest?.('button');
    if (host && host.matches(ALL)) upgradeButton(host);
}

let observer = null;

/** Un sélecteur plus large que son parent défile et s'estompe sur son bord au lieu d'être coupé net. */
function markOverflowingSegments() {
    document.querySelectorAll('.k-seg').forEach((seg) => {
        seg.classList.toggle('is-overflowing', seg.scrollWidth - seg.clientWidth > 1 && seg.scrollLeft + seg.clientWidth < seg.scrollWidth - 1);
    });
}

/** La barre de menus qui ne tient plus (fenêtre étroite, barres latérales élargies) resserre ses menus (classe is-tight). */
let menubarObserver = null;
function fitMenubars() {
    document.querySelectorAll('.k-unified-menubar').forEach((bar) => {
        menubarObserver?.observe(bar);
        bar.classList.remove('is-tight');
        if (bar.scrollWidth - bar.clientWidth > 1) bar.classList.add('is-tight');
    });
}

export function installAura() {
    if (observer || typeof document === 'undefined') return;
    const pending = new Set();
    let queued = false;
    const flush = () => {
        queued = false;
        const nodes = Array.from(pending);
        pending.clear();
        for (const node of nodes) upgradeTree(node);
        markOverflowingSegments();
        fitMenubars();
    };
    if (typeof ResizeObserver === 'function') {
        let fitQueued = false;
        menubarObserver = new ResizeObserver(() => {
            if (fitQueued) return;
            fitQueued = true;
            requestAnimationFrame(() => { fitQueued = false; fitMenubars(); });
        });
    }
    const schedule = (node) => {
        pending.add(node);
        if (!queued) {
            queued = true;
            requestAnimationFrame(flush);
        }
    };
    observer = new MutationObserver((records) => {
        for (const rec of records) {
            rec.addedNodes.forEach((n) => { if (n.nodeType === 1) schedule(n); });
            if (rec.target.nodeType === 1 && rec.removedNodes.length) schedule(rec.target);
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', markOverflowingSegments);
    document.addEventListener('scroll', (e) => { if (e.target?.classList?.contains('k-seg')) markOverflowingSegments(); }, true);
    schedule(document.body);
}
