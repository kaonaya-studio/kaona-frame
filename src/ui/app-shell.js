// Coque de la fenêtre : trois îlots (barre latérale, contenu, détails), barre repliable en rail,
// boutons de fenêtre Windows et macOS, panneau de détails de la photo sélectionnée.
//
// Fonctions pures (HTML en chaîne) : main.js leur passe l'état, les libellés traduits et les
// compteurs. Les libellés français passent ensuite par `localizeDomTree`, comme le reste de l'interface.

import { iconSvg } from './icons.js';

const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Couleur dominante de l'icône de Kaona Frame : teinte de l'élément actif, du bouton principal et de la lueur du fond. */
export const SHELL_TINT = '#5b7cf0';

/** Réglage local : barre latérale repliée en rail d'icônes ('1') ou dépliée ('0'). */
export const SHELL_RAIL_SETTING = 'kaona:shell_rail';

/** Réglage local : apparence de la fenêtre, 'dark' (défaut) ou 'light' (clair adouci). */
export const SHELL_APPEARANCE_SETTING = 'kaona:appearance';

export const SHELL_APPEARANCES = Object.freeze(['dark', 'light']);

export function normalizeAppearance(value) {
    return value === 'light' ? 'light' : 'dark';
}

/** Raccourci de repli de la barre : Ctrl B, ou ⌘B sur macOS. */
export function isRailShortcut(e) {
    if (!e || e.shiftKey || e.altKey) return false;
    if (!(e.ctrlKey || e.metaKey)) return false;
    return String(e.key || '').toLowerCase() === 'b' || e.code === 'KeyB';
}

export function railShortcutLabel(os) {
    return os === 'macos' ? '⌘B' : 'Ctrl B';
}

/**
 * Une entrée de la barre latérale. `tip` est le nom affiché en infobulle quand la barre est
 * repliée en rail ; `attrs` porte les attributs déjà liés par main.js (data-*, id).
 */
export function renderNavItemHtml({ icon, label, active = false, trailing = '', attrs = '', tag = 'button', noI18n = false, extraClass = '' }) {
    const typeAttr = tag === 'button' ? ' type="button"' : '';
    return `<${tag}${typeAttr} class="k-nav__item${active ? ' is-active active' : ''}${extraClass ? ` ${extraClass}` : ''}" data-shell-tip="${escapeHtml(label)}" ${attrs}>
        <span class="k-nav__icon" aria-hidden="true">${iconSvg(icon, { size: 16 })}</span>
        <span class="k-nav__label"${noI18n ? ' data-no-i18n="true"' : ''}>${escapeHtml(label)}</span>${trailing}
    </${tag}>`;
}

export function renderNavCountHtml(count) {
    return `<small class="k-nav__count" data-no-i18n="true">${escapeHtml(count)}</small>`;
}

export function renderNavKbdHtml(key) {
    return `<kbd class="k-nav__kbd" data-no-i18n="true">${escapeHtml(key)}</kbd>`;
}

/** Titre de groupe de la barre latérale, avec de petits boutons d'action à droite. */
export function renderNavTitleHtml(label, actionsHtml = '', key = '') {
    const k = key || label;
    return `<div class="k-nav__title" data-nav-key="${escapeHtml(k)}"><button type="button" class="k-nav__title-btn" data-nav-toggle aria-expanded="true">${iconSvg('chevronDown', { size: 12 })}<span>${escapeHtml(label)}</span></button>${actionsHtml ? `<span class="k-nav__title-actions">${actionsHtml}</span>` : ''}</div>`;
}

export function renderNavMiniButtonHtml({ id, icon, title }) {
    return `<button type="button" class="k-nav__mini" id="${escapeHtml(id)}" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">${iconSvg(icon, { size: 14 })}</button>`;
}

/**
 * Pied de la barre latérale : Paramètres, Signaler un bug, Replier la barre.
 * Les identifiants `open-settings-btn` et `nav-bug-report-btn` sont liés dans main.js.
 */
export function renderNavFootHtml({ settingsLabel, settingsTitle, bugLabel, foldLabel, foldKbd, rail = false }) {
    return `
        <div class="k-nav__foot">
            <button type="button" class="k-nav__item k-sidebar-settings-btn" id="open-settings-btn" data-no-i18n="true" data-shell-tip="${escapeHtml(settingsLabel)}" aria-label="${escapeHtml(settingsLabel)}" title="${escapeHtml(settingsTitle)}">
                <span class="k-nav__icon" aria-hidden="true">${iconSvg('sliders', { size: 16 })}</span>
                <span class="k-nav__label">${escapeHtml(settingsLabel)}</span>
            </button>
            <button type="button" class="k-nav__icon-btn" id="nav-bug-report-btn" data-shell-tip="${escapeHtml(bugLabel)}" aria-label="${escapeHtml(bugLabel)}">${iconSvg('bug', { size: 16 })}</button>
            <button type="button" class="k-nav__icon-btn k-nav__fold" id="shell-fold-btn" data-no-i18n="true" data-shell-tip="${escapeHtml(foldLabel)}" data-shell-kbd="${escapeHtml(foldKbd)}" aria-label="${escapeHtml(foldLabel)}" aria-pressed="${rail ? 'true' : 'false'}">${iconSvg('panelLeft', { size: 16 })}</button>
        </div>`;
}

/**
 * Boutons de fenêtre. Windows : Réduire, Agrandir, Fermer en simples traits (Fermer en avant).
 * macOS : trois pastilles de 12 px aux couleurs adoucies, en haut à droite, dans l'ordre
 * Agrandir (vert), Réduire (jaune), Fermer (rouge) pour que Fermer soit dans le coin.
 * Les identifiants restent ceux de la barre précédente : main.js y lie les commandes natives.
 */
export function renderWindowControlsHtml({ os = 'windows', isMax = false, labels = {}, updateHtml = '' } = {}) {
    const minL = labels.minimize || 'Réduire';
    const maxL = isMax ? (labels.restore || 'Restaurer') : (labels.maximize || 'Agrandir');
    const closeL = labels.close || 'Fermer';
    if (os === 'macos') {
        return `
            <div class="k-winbtns k-winbtns--mac" role="group">
                ${updateHtml}
                <button type="button" class="k-winbtn k-winbtn--dot is-green" id="win-maximize-btn" aria-label="${escapeHtml(maxL)}" title="${escapeHtml(maxL)}">
                    <svg viewBox="0 0 6 6" aria-hidden="true"><path d="M1.5 4.5 4.5 1.5"/><path d="M1.5 2v2.5H4"/></svg>
                </button>
                <button type="button" class="k-winbtn k-winbtn--dot is-yellow" id="win-minimize-btn" aria-label="${escapeHtml(minL)}" title="${escapeHtml(minL)}">
                    <svg viewBox="0 0 6 6" aria-hidden="true"><path d="M1 3h4"/></svg>
                </button>
                <button type="button" class="k-winbtn k-winbtn--dot is-red k-winbtn--close" id="win-close-btn" aria-label="${escapeHtml(closeL)}" title="${escapeHtml(closeL)}">
                    <svg viewBox="0 0 6 6" aria-hidden="true"><path d="m1 1 4 4M5 1 1 5"/></svg>
                </button>
            </div>`;
    }
    const maxIcon = isMax
        ? '<svg viewBox="0 0 10 10" aria-hidden="true"><rect x=".5" y="2.5" width="7" height="7" rx="1.2"/><path d="M2.5 2.5V1.7A1.2 1.2 0 0 1 3.7.5h4.6a1.2 1.2 0 0 1 1.2 1.2v4.6a1.2 1.2 0 0 1-1.2 1.2H7.5"/></svg>'
        : '<svg viewBox="0 0 10 10" aria-hidden="true"><rect x=".5" y=".5" width="9" height="9" rx="1.5"/></svg>';
    return `
        <div class="k-winbtns k-winbtns--win" role="group">
            ${updateHtml}
            <button type="button" class="k-winbtn" id="win-minimize-btn" aria-label="${escapeHtml(minL)}" title="${escapeHtml(minL)}">
                <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5.5h10"/></svg>
            </button>
            <button type="button" class="k-winbtn" id="win-maximize-btn" aria-label="${escapeHtml(maxL)}" title="${escapeHtml(maxL)}">${maxIcon}</button>
            <button type="button" class="k-winbtn k-winbtn--close" id="win-close-btn" aria-label="${escapeHtml(closeL)}" title="${escapeHtml(closeL)}">
                <svg viewBox="0 0 10 10" aria-hidden="true"><path d="m.5.5 9 9"/><path d="m9.5.5-9 9"/></svg>
            </button>
        </div>`;
}

/** Hauteurs de l'histogramme du panneau de détails : 48 barres, de 0 à 1, lissées. */
export function histogramBars(bins, count = 48) {
    const src = Array.isArray(bins) || ArrayBuffer.isView(bins) ? Array.from(bins) : [];
    if (!src.length) return new Array(count).fill(0);
    const out = new Array(count).fill(0);
    const per = src.length / count;
    for (let i = 0; i < count; i++) {
        const a = Math.floor(i * per);
        const b = Math.max(a + 1, Math.floor((i + 1) * per));
        let sum = 0;
        for (let k = a; k < b && k < src.length; k++) sum += Number(src[k]) || 0;
        out[i] = sum / (b - a);
    }
    // Racine : les pics n'écrasent pas le reste de la courbe.
    const rooted = out.map((v) => Math.sqrt(Math.max(0, v)));
    const max = Math.max(...rooted, 1e-9);
    return rooted.map((v) => Math.round((v / max) * 1000) / 1000);
}

function starRowHtml(rating, label) {
    const r = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    const stars = [1, 2, 3, 4, 5].map((n) => `
        <button type="button" class="k-details__star${n <= r ? ' is-on' : ''}" data-details-rating="${n}" aria-label="${n} / 5" aria-pressed="${n <= r ? 'true' : 'false'}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>
        </button>`).join('');
    return `<div class="k-details__stars" role="group" aria-label="${escapeHtml(label)}">${stars}</div>`;
}

/**
 * Panneau de détails de la photo sélectionnée : nom, dossier et date, aperçu, histogramme,
 * EXIF (appareil, focale, ouverture, ISO) et note. `bars` vient de `histogramBars()`.
 */
export function renderPhotoDetailsHtml({ photo = null, subtitle = '', previewUrl = '', bars = [], exif = {}, emptyLabel = 'Aucune photo sélectionnée' } = {}) {
    if (!photo) {
        return `<section class="k-details__photo is-empty"><p class="k-details__empty">${escapeHtml(emptyLabel)}</p></section>`;
    }
    const histo = (bars.length ? bars : new Array(48).fill(0))
        .map((h) => `<i style="height:${Math.max(2, Math.round(4 + h * 50))}px"></i>`).join('');
    const kv = (label, value) => `<div class="k-details__kv"><span>${escapeHtml(label)}</span><b data-no-i18n="true">${escapeHtml(value || '—')}</b></div>`;
    return `
        <section class="k-details__photo">
            <div class="k-details__head" data-window-drag>
                <b data-no-i18n="true" title="${escapeHtml(photo.fileName || '')}">${escapeHtml(photo.fileName || '')}</b>
                <span>${escapeHtml(subtitle)}</span>
            </div>
            <div class="k-details__preview">
                ${previewUrl ? `<img data-live-thumb="${escapeHtml(photo.id)}" src="${escapeHtml(previewUrl)}" alt="" draggable="false" />` : ''}
            </div>
            <div class="k-details__sec">
                <label>Histogramme</label>
                <div class="k-details__hist" aria-hidden="true">${histo}</div>
            </div>
            <div class="k-details__sec">
                ${kv('Appareil', exif.camera)}
                ${kv('Focale', exif.focal)}
                ${kv('Ouverture', exif.aperture)}
                ${kv('ISO', exif.iso)}
            </div>
            ${starRowHtml(photo.rating, 'Note')}
        </section>`;
}

/** Bords et coins tirables d'une fenêtre arrondie (Windows ne fournit plus de cadre aux fenêtres transparentes). */
export const RESIZE_EDGES = Object.freeze(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']);

/** La fenêtre est dessinée arrondie sous Windows, tant qu'elle n'est ni agrandie ni en plein écran. */
export function isRoundWindow({ host, os, maximized, fullscreen } = {}) {
    return host === 'tauri' && os === 'windows' && !maximized && !fullscreen;
}

export function renderResizeHandlesHtml() {
    return RESIZE_EDGES.map((edge) => `<div class="k-resize__h k-resize__h--${edge}" data-resize-edge="${edge}"></div>`).join('');
}
