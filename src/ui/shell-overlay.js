// Calque des menus et infobulles, à la racine de la page (frère de #app).
//
// Un menu flouté ne voit le contenu qu'il recouvre que si aucun de ses parents n'a lui-même un
// `backdrop-filter`. Les menus déroulants de l'en-tête (barre de menus, Assistants, compte) sont donc
// déplacés ici après chaque rendu, positionnés en `fixed` sous leur bouton, et jamais coupés par un
// conteneur. Les écouteurs posés par main.js voyagent avec les éléments.
//
// Les infobulles de la barre repliée (`data-shell-tip`) sont dessinées ici aussi.

const OVERLAY_ID = 'k-overlay';
const GAP = 6;
const EDGE = 8;

const SLOTS = Object.freeze([
    // [sélecteur du menu, ancre (le plus proche parent), variante du calque, alignement]
    { menu: '.k-unified-menubar .k-menu-dropdown', anchor: '.k-menu-root', kind: 'menu', align: 'start' },
    { menu: '.k-avatar-menu-wrap .assistants-dropdown', anchor: '.k-avatar-menu-wrap', kind: 'avatar', align: 'end' },
    { menu: '.assistants-menu-wrap .assistants-dropdown', anchor: '.assistants-menu-wrap', kind: 'assistants', align: 'end' },
]);

let tipEl = null;
let tipTarget = null;
let tipBound = false;

function overlayLayer() {
    let layer = document.getElementById(OVERLAY_ID);
    if (!layer) {
        layer = document.createElement('div');
        layer.id = OVERLAY_ID;
        layer.className = 'k-overlay';
        document.body.appendChild(layer);
    }
    return layer;
}

function isRtl() {
    return (document.documentElement.getAttribute('dir') || document.body?.getAttribute('dir')) === 'rtl';
}

/** Place `el` (déjà dans le calque) sous `anchor`, dans la fenêtre, sans débordement. */
export function placeBelow(el, anchor, align = 'start') {
    const r = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = el.offsetWidth;
    const rtl = isRtl();
    const alignEnd = rtl ? align === 'start' : align === 'end';
    let left = alignEnd ? r.right - w : r.left;
    left = Math.max(EDGE, Math.min(left, vw - w - EDGE));
    const top = Math.round(r.bottom + GAP);
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${top}px`;
    el.style.maxHeight = `${Math.max(120, vh - top - EDGE)}px`;
}

/** Déplace les menus ouverts de `root` dans le calque racine. À appeler à la fin de chaque rendu. */
export function mountShellOverlay(root) {
    if (typeof document === 'undefined') return;
    const layer = overlayLayer();
    layer.querySelectorAll('.k-overlay__slot').forEach((slot) => slot.remove());
    hideTip();
    if (!root) return;
    for (const def of SLOTS) {
        root.querySelectorAll(def.menu).forEach((menu) => {
            const anchor = menu.closest(def.anchor);
            if (!anchor) return;
            const slot = document.createElement('div');
            slot.className = `k-overlay__slot k-overlay__slot--${def.kind}`;
            menu.classList.add('k-overlay__menu');
            slot.appendChild(menu);
            layer.appendChild(slot);
            placeBelow(menu, anchor, def.align);
        });
    }
    bindTips();
}

function hideTip() {
    tipTarget = null;
    if (tipEl) tipEl.classList.remove('is-on');
}

function showTip(target) {
    const shell = target.closest('.k-shell');
    if (!shell || shell.dataset.rail !== '1' || !target.closest('.k-nav')) return;
    const label = target.getAttribute('data-shell-tip');
    if (!label) return;
    const layer = overlayLayer();
    if (!tipEl || !tipEl.isConnected) {
        tipEl = document.createElement('div');
        tipEl.className = 'k-overlay__tip';
        tipEl.setAttribute('role', 'tooltip');
        layer.appendChild(tipEl);
    }
    const kbd = target.getAttribute('data-shell-kbd');
    tipEl.textContent = '';
    const text = document.createElement('span');
    // Libellé déjà traduit par le rendu (nom affiché de l'entrée).
    text.textContent = target.querySelector('.k-nav__label')?.textContent?.trim() || label;
    tipEl.appendChild(text);
    if (kbd) {
        const k = document.createElement('kbd');
        k.textContent = kbd;
        tipEl.appendChild(k);
    }
    tipTarget = target;
    const r = target.getBoundingClientRect();
    tipEl.classList.add('is-on');
    const h = tipEl.offsetHeight;
    const rtl = isRtl();
    const x = rtl ? r.left - 10 - tipEl.offsetWidth : r.right + 10;
    tipEl.style.left = `${Math.round(x)}px`;
    tipEl.style.top = `${Math.round(r.top + (r.height - h) / 2)}px`;
}

function bindTips() {
    if (tipBound) return;
    tipBound = true;
    document.addEventListener('pointerover', (e) => {
        const target = e.target?.closest?.('[data-shell-tip]');
        if (target === tipTarget) return;
        if (!target) { hideTip(); return; }
        showTip(target);
    });
    document.addEventListener('focusin', (e) => {
        const target = e.target?.closest?.('[data-shell-tip]');
        if (target) showTip(target); else hideTip();
    });
    document.addEventListener('pointerdown', hideTip, true);
    window.addEventListener('blur', hideTip);
    window.addEventListener('resize', () => {
        hideTip();
        document.querySelectorAll('.k-overlay__menu').forEach((menu) => {
            const kind = menu.parentElement?.className.match(/k-overlay__slot--(\w+)/)?.[1];
            const def = SLOTS.find((d) => d.kind === kind);
            const anchorSel = def?.kind === 'menu' ? '.k-menu-root.is-open' : (def?.kind === 'avatar' ? '.k-avatar-menu-wrap' : '.topbar-actions > .assistants-menu-wrap:not(.k-avatar-menu-wrap)');
            const anchor = document.querySelector(anchorSel);
            if (anchor) placeBelow(menu, anchor, def.align);
        });
    });
}
