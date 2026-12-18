/**
 * Kaona Darkroom — Libellés de boutons réductibles (ellipse) + infobulle automatique.
 *
 * Les boutons de l'interface sont des `inline-flex` dont le libellé est souvent un nœud
 * texte nu : `text-overflow: ellipsis` ne s'y applique pas. Ce module :
 *  1. enveloppe chaque nœud texte nu des boutons ciblés dans un `<span class="k-btn-label">`
 *     (le nœud texte est déplacé tel quel, ce qui conserve l'état de traduction i18n) ;
 *  2. marque aussi `k-btn-label` les `<span>` enfants directs sans classe ni style qui portent
 *     le libellé (ex. « Commandes ») ;
 *  3. au survol, si un libellé est tronqué ou masqué par un palier compact et que le bouton
 *     n'a pas de `title` d'auteur, pose `title` = texte complet (via l'API DOM, sans HTML),
 *     puis le retire quand ce n'est plus nécessaire.
 */

import { iconForGlyph, iconSvg } from './icons.js';

export const OVERFLOW_BUTTON_SELECTOR = [
    '.develop-bottom-actions button',
    '.modal-footer button',
    '.k-facet-pill',
    '.module-btn',
    '.kaona-id-btn',
    '.tool-btn',
    '.btn-subtle',
    '.btn-primary',
    '.lrc-strip-tool',
    '.lrc-bottom-toolbar button',
].join(',');

const LABEL_CLASS = 'k-btn-label';
const AUTO_TITLE_ATTR = 'data-k-auto-title';

const ICON_CLASS = 'k-btn-icon';
// Pictogramme de tête (symbole ou emoji, sans lettre ni chiffre) suivi d'un espace puis du libellé.
const LEADING_ICON_RE = /^(\s*)([^\p{L}\p{N}\s]{1,4})(\s+)(\S[\s\S]*)$/u;

/**
 * Extrait le pictogramme de tête d'un nœud texte (« 🔍 Focus Peaking ») dans un
 * `<span class="k-btn-icon">`, pour que les paliers compacts gardent l'icône seule.
 * Le nœud d'origine conserve le libellé ; son état de traduction est réaligné.
 */
function splitLeadingIcon(btn, node, beforeNode = node) {
    const match = LEADING_ICON_RE.exec(node.nodeValue);
    if (!match) return;
    // Les espaces restent dans le span d'icône : `btn.textContent` est inchangé.
    const [, lead, icon, sep, rest] = match;
    const iconEl = document.createElement('span');
    iconEl.className = ICON_CLASS;
    iconEl.setAttribute('aria-hidden', 'true');
    iconEl.textContent = `${lead}${icon}${sep}`;
    swapGlyphForSvg(iconEl, icon);
    btn.insertBefore(iconEl, beforeNode);

    const orig = typeof node.__kaonaOrigText === 'string' ? node.__kaonaOrigText : null;
    node.nodeValue = rest;
    if (orig != null) {
        const origMatch = LEADING_ICON_RE.exec(orig);
        node.__kaonaOrigText = origMatch && origMatch[2] === icon ? origMatch[4] : rest;
        node.__kaonaLastText = rest;
    }
}

/**
 * Remplace à l'affichage un pictogramme texte (✦, ☁, 🎞…) par son icône SVG. Le symbole reste
 * dans le DOM (masqué) : `textContent`, la traduction et les tests ne voient aucune différence.
 */
function swapGlyphForSvg(el, glyph, size = 14) {
    const name = iconForGlyph(glyph);
    if (el.querySelector?.(':scope > svg.k-icon')) return false;
    if (!name) {
        // Émoji sans icône équivalente : masqué plutôt qu'affiché en couleur au milieu de l'interface.
        if (!PICTO_RE.test(glyph)) return false;
        el.classList.add('k-glyph-hidden');
        return true;
    }
    const text = el.textContent;
    el.textContent = '';
    el.insertAdjacentHTML('afterbegin', iconSvg(name, { size }));
    const hidden = document.createElement('span');
    hidden.className = 'k-glyph-text';
    hidden.textContent = text;
    el.appendChild(hidden);
    el.classList.add('k-has-svg');
    return true;
}

// Émoji (pictogrammes en couleur) : jamais laissés visibles dans l'interface.
const PICTO_RE = /\p{Extended_Pictographic}/u;
// Pictogramme de tête d'un libellé de liste (« 🌀 Shader Live : Off ») : retiré du texte affiché.
const LEADING_PICTO_RE = /^\s*(?:(?:\p{Extended_Pictographic}|[\u2190-\u21ff\u2300-\u23ff\u25a0-\u27bf\u2900-\u2bff])\uFE0F?\s*)+(?=\S)/u;

/** `<option>` et `<optgroup>` ne peuvent pas contenir de SVG : on retire l'émoji de tête. */
function stripOptionGlyphs(root) {
    const opts = root.matches?.('option, optgroup') ? [root] : Array.from(root.querySelectorAll?.('option, optgroup') || []);
    for (const o of opts) {
        if (o.tagName === 'OPTGROUP') {
            const lbl = o.getAttribute('label') || '';
            const next = lbl.replace(LEADING_PICTO_RE, '');
            if (next !== lbl) o.setAttribute('label', next);
            continue;
        }
        const txt = o.textContent || '';
        const next = txt.replace(LEADING_PICTO_RE, '');
        if (next !== txt && next.trim()) o.textContent = next;
    }
}

// Boutons dont tout le contenu est un pictogramme (✕ de fermeture, ▶ lecture…).
const ICON_ONLY_RE = /^\s*([^\p{L}\p{N}\s]{1,3})\s*$/u;
const GLYPH_HOST_SELECTOR = 'button, .assistants-icon, .k-facet-glyph, .k-cmd-icon, .k-ctx-check, .ps-project-tab-icon, .ps-tool-key';

// Éléments dont seul le pictogramme de tête est remplacé (libellé laissé tel quel, sans ellipse).
const LEADING_GLYPH_SELECTOR = '.ps-chip-btn, .ps-footer-btn, .ps-mini-icon-btn, .wb-eyedropper-btn, .tree-item-label, .assistants-text strong, .modal-head h3, .modal-head h2, .modal-title, .ps-card-header > span, .ps-mask-tag, .ps-check-row > span, .k-ctx-label, .k-menu-item-label, .preset-name, .modal-body label, .modal-body button, .ps-project-tab-add, .ps-studio-shell label > span, .ps-studio-shell span[style], .ps-studio-shell .ps-check-row span';

function decorateLeadingGlyph(el) {
    if (!el || el.nodeType !== 1 || el.querySelector(':scope > .k-has-svg')) return;
    const node = Array.from(el.childNodes).find((n) => n.nodeType === 3 && n.nodeValue.trim());
    if (!node || node !== Array.from(el.childNodes).find((n) => n.nodeType === 3 || n.nodeType === 1)) return;
    splitLeadingIcon(el, node);
}

function decorateIconOnly(el) {
    if (!el || el.nodeType !== 1) return;
    if (el.children.length === 1 && el.firstElementChild.classList.contains('k-has-svg')) return;
    if (el.children.length > 0) return;
    const match = ICON_ONLY_RE.exec(el.textContent || '');
    if (!match) return;
    const wrap = document.createElement('span');
    wrap.className = ICON_CLASS;
    wrap.setAttribute('aria-hidden', 'true');
    wrap.textContent = el.textContent;
    if (!swapGlyphForSvg(wrap, match[1], el.matches('button') ? 15 : 14)) return;
    el.textContent = '';
    el.appendChild(wrap);
    if (el.matches('button')) el.classList.add('k-icon-only');
}

function decorateButton(btn) {
    if (!btn || btn.nodeType !== 1) return;
    const children = Array.from(btn.childNodes);
    for (const node of children) {
        if (node.nodeType === 3) {
            if (!node.nodeValue || !node.nodeValue.trim()) continue;
            splitLeadingIcon(btn, node);
            const label = document.createElement('span');
            label.className = LABEL_CLASS;
            btn.insertBefore(label, node);
            label.appendChild(node);
        } else if (
            node.nodeType === 1
            && node.tagName === 'SPAN'
            && !node.className
            && !node.hasAttribute('style')
            && node.textContent.trim()
        ) {
            if (node.firstChild?.nodeType === 3) splitLeadingIcon(btn, node.firstChild, node);
            node.classList.add(LABEL_CLASS);
        }
    }
}

function decorateTree(root) {
    if (!root || root.nodeType !== 1) return;
    if (root.matches?.(OVERFLOW_BUTTON_SELECTOR)) decorateButton(root);
    root.querySelectorAll?.(OVERFLOW_BUTTON_SELECTOR).forEach(decorateButton);
    if (root.matches?.(GLYPH_HOST_SELECTOR)) decorateIconOnly(root);
    root.querySelectorAll?.(GLYPH_HOST_SELECTOR).forEach(decorateIconOnly);
    if (root.matches?.(LEADING_GLYPH_SELECTOR)) decorateLeadingGlyph(root);
    root.querySelectorAll?.(LEADING_GLYPH_SELECTOR).forEach(decorateLeadingGlyph);
    stripOptionGlyphs(root);
}

function isLabelClipped(btn) {
    const labels = btn.querySelectorAll(`.${LABEL_CLASS}`);
    for (const label of labels) {
        if (label.getClientRects().length === 0) return true; // masqué par un palier compact
        if (label.scrollWidth > label.clientWidth + 1) return true;
    }
    return btn.scrollWidth > btn.clientWidth + 1;
}

function refreshAutoTitle(btn) {
    const isAuto = btn.hasAttribute(AUTO_TITLE_ATTR);
    if (btn.getAttribute('title') && !isAuto) return; // ne jamais écraser un title d'auteur
    if (isLabelClipped(btn)) {
        const full = btn.textContent.replace(/\s+/g, ' ').trim();
        if (full) {
            btn.setAttribute(AUTO_TITLE_ATTR, '');
            btn.title = full;
            // Le texte est déjà traduit : on évite que localizeDomTree le retraduise.
            btn.setAttribute('data-i18n-orig-title', full);
            btn.setAttribute('data-i18n-last-title', full);
            return;
        }
    }
    if (isAuto) {
        btn.removeAttribute('title');
        btn.removeAttribute(AUTO_TITLE_ATTR);
        btn.removeAttribute('data-i18n-orig-title');
        btn.removeAttribute('data-i18n-last-title');
    }
}

let installed = false;

export function installButtonOverflowGuard(root = document.body) {
    if (installed || typeof document === 'undefined' || !root) return;
    installed = true;

    decorateTree(root);

    if (typeof MutationObserver === 'function') {
        const observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.type !== 'childList') continue;
                const target = m.target;
                if (target?.nodeType === 1 && target.matches?.(OVERFLOW_BUTTON_SELECTOR)) {
                    decorateButton(target);
                }
                if (target?.nodeType === 1 && target.matches?.(GLYPH_HOST_SELECTOR)) {
                    decorateIconOnly(target);
                }
                m.addedNodes.forEach((n) => {
                    if (n.nodeType === 1) decorateTree(n);
                });
            }
        });
        observer.observe(root, { childList: true, subtree: true });
    }

    root.addEventListener('pointerover', (event) => {
        const btn = event.target?.closest?.(OVERFLOW_BUTTON_SELECTOR);
        if (btn) refreshAutoTitle(btn);
    }, { passive: true });
}

if (typeof document !== 'undefined') {
    if (document.body) {
        installButtonOverflowGuard(document.body);
    } else {
        document.addEventListener('DOMContentLoaded', () => installButtonOverflowGuard(document.body), { once: true });
    }
}
