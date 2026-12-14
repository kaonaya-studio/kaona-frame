// Système de Menus Contextuels Natifs Kaona Darkroom v0.9.0
// Remplace intégralement le clic droit navigateur WebView2/Chromium par de vrais menus contextuels
// professionnels pour Develop (Chambre Noire) et Edit (Atelier Calques Kalk).

import { getCurrentLanguage, localizeDomTree } from '../services/i18n.js';
import { playSound } from '../services/kaona-kit-bridge.js';
import { iconForGlyph, iconSvg } from './icons.js';

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

let activeCleanup = null;

/** Icône d'un élément : nom d'icône SVG, ou ancien pictogramme converti en SVG (sinon rien). */
function ctxIconHtml(it) {
    if (it.checked) return iconSvg('check', { size: 14 });
    if (!it.icon) return '';
    const direct = iconSvg(it.icon, { size: 14 });
    if (direct) return direct;
    const mapped = iconForGlyph(it.icon);
    return mapped ? iconSvg(mapped, { size: 14 }) : '';
}

function ctxItemHtml(it, actionIdx, subIdx = null) {
    const cls = [
        'k-ctx-item',
        it.disabled ? 'is-disabled' : '',
        it.danger ? 'is-danger' : '',
        it.accent ? 'is-accent' : '',
        subIdx != null ? 'has-sub' : '',
    ].filter(Boolean).join(' ');
    const attr = subIdx != null ? `data-ctx-sub-idx="${subIdx}" aria-haspopup="menu"` : `data-ctx-action-idx="${actionIdx}"`;
    return `
            <button type="button" class="${cls}" ${attr} ${it.disabled ? 'disabled' : ''} role="menuitem">
                <span class="k-ctx-check">${ctxIconHtml(it)}</span>
                <span class="k-ctx-label">${escapeHtml(it.label || '')}</span>
                ${it.shortcut ? `<kbd class="k-ctx-kbd">${escapeHtml(it.shortcut)}</kbd>` : ''}
                ${subIdx != null ? `<span class="k-ctx-chevron">${iconSvg('chevronRight', { size: 13 })}</span>` : ''}
            </button>
        `;
}

export function closeContextMenu() {
    if (typeof activeCleanup === 'function') {
        const fn = activeCleanup;
        activeCleanup = null;
        fn();
    }
    const existing = document.getElementById('kaona-context-menu-layer');
    if (existing) existing.remove();
}

/**
 * Ouvre un menu contextuel Kaona Suite positionné intelligemment aux coordonnées écran `(x, y)`.
 *
 * @param {object} config
 * @param {number} config.x Coordonnée clientX
 * @param {number} config.y Coordonnée clientY
 * @param {string} [config.title] En-tête du menu (ex. nom de photo, nom de calque, outil actif)
 * @param {string} [config.badge] Badge court à droite du titre (ex. "RAW", "PSD", "PINCEAU")
 * @param {object} [config.quickCulling] Barre rapide de tri (drapeaux, étoiles 1..5, pastilles couleur)
 * @param {object} [config.brushHud] HUD du pinceau au clic droit (taille px, opacité %, symétrie)
 * @param {Array} config.items Liste d'actions, séparateurs ou titres de section
 */
export function openContextMenu(config = {}) {
    closeContextMenu();

    const {
        x = 120,
        y = 120,
        title = '',
        badge = '',
        quickCulling = null,
        brushHud = null,
        items = [],
    } = config;

    const layer = document.createElement('div');
    layer.id = 'kaona-context-menu-layer';
    layer.className = 'k-ctx-backdrop';

    const actionableItems = [];
    const submenus = [];
    const renderItems = (list) => list.map((it) => {
        if (!it) return '';
        if (it.type === 'separator') {
            return `<div class="k-ctx-sep" role="separator"></div>`;
        }
        if (it.type === 'section') {
            return `<div class="k-ctx-section-title">${escapeHtml(it.label || '')}</div>`;
        }
        if (Array.isArray(it.submenu) && it.submenu.length) {
            submenus.push(it.submenu);
            return ctxItemHtml(it, null, submenus.length - 1);
        }
        const actionIdx = actionableItems.length;
        actionableItems.push(it);
        return ctxItemHtml(it, actionIdx);
    }).join('');
    const itemsHtml = renderItems(items);

    const cullingColors = [
        { id: 'red', hex: '#e5484d', title: 'Rouge (6)' },
        { id: 'yellow', hex: '#f5d90a', title: 'Jaune (7)' },
        { id: 'green', hex: '#46a758', title: 'Vert (8)' },
        { id: 'blue', hex: '#3e63dd', title: 'Bleu (9)' },
        { id: 'purple', hex: '#8e4ec6', title: 'Pourpre' },
    ];

    const cullingHtml = quickCulling ? `
        <div class="k-ctx-culling-box">
            <div class="k-ctx-culling-row">
                <div class="k-ctx-flag-group">
                    <button type="button" class="k-ctx-mini-btn ${Number(quickCulling.flag) === 1 ? 'active-pick' : ''}" data-ctx-flag="1" title="Retenue (P)">⚑</button>
                    <button type="button" class="k-ctx-mini-btn ${Number(quickCulling.flag || 0) === 0 ? 'active-neutral' : ''}" data-ctx-flag="0" title="Sans drapeau (U)">⚐</button>
                    <button type="button" class="k-ctx-mini-btn ${Number(quickCulling.flag) === -1 ? 'active-reject' : ''}" data-ctx-flag="-1" title="Rejetée (X)">✕</button>
                </div>
                <div class="k-ctx-stars-group">
                    ${[1, 2, 3, 4, 5].map((n) => `
                        <button type="button" class="k-ctx-star ${n <= Number(quickCulling.rating || 0) ? 'lit' : ''}" data-ctx-star="${n}" title="${n} étoile${n > 1 ? 's' : ''} (${n})">★</button>
                    `).join('')}
                </div>
                <div class="k-ctx-colors-group">
                    ${cullingColors.map((c) => `
                        <button type="button" class="k-ctx-color-dot ${quickCulling.colorLabel === c.id ? 'active' : ''}"
                                style="background:${c.hex};"
                                data-ctx-color="${c.id}"
                                title="${c.title}"></button>
                    `).join('')}
                </div>
            </div>
        </div>
    ` : '';

    const brushHudHtml = brushHud ? `
        <div class="k-ctx-brush-hud">
            <div class="k-ctx-hud-row">
                <span class="k-ctx-hud-lbl">Épaisseur</span>
                <input type="range" id="k-ctx-brush-size" min="2" max="240" step="1" value="${Math.round(brushHud.size || 36)}" />
                <span class="k-ctx-hud-val" id="k-ctx-brush-size-val">${Math.round(brushHud.size || 36)} px</span>
            </div>
            <div class="k-ctx-hud-row">
                <span class="k-ctx-hud-lbl">Opacité</span>
                <input type="range" id="k-ctx-brush-opacity" min="5" max="100" step="1" value="${Math.round((brushHud.opacity ?? 0.85) * 100)}" />
                <span class="k-ctx-hud-val" id="k-ctx-brush-opacity-val">${Math.round((brushHud.opacity ?? 0.85) * 100)}%</span>
            </div>
            <div class="k-ctx-hud-pills">
                ${[8, 24, 56, 110, 180].map((sz) => `
                    <button type="button" class="k-ctx-pill ${Math.abs((brushHud.size || 36) - sz) <= 3 ? 'active' : ''}" data-ctx-brush-preset="${sz}">${sz}px</button>
                `).join('')}
            </div>
            <div class="k-ctx-hud-row" style="margin-top:4px;">
                <span class="k-ctx-hud-lbl">Symétrie</span>
                <select id="k-ctx-symmetry-select" class="form-select" style="flex:1;height:21px;font-size:10px;">
                    <option value="off" ${(brushHud.symmetryMode || 'off') === 'off' ? 'selected' : ''}>Aucune symétrie</option>
                    <option value="mirror-v" ${brushHud.symmetryMode === 'mirror-v' ? 'selected' : ''}>Miroir Vertical  bilateral (┃)</option>
                    <option value="mirror-h" ${brushHud.symmetryMode === 'mirror-h' ? 'selected' : ''}>Miroir Horizontal (━)</option>
                    <option value="quad-4" ${brushHud.symmetryMode === 'quad-4' ? 'selected' : ''}>Quadrant 4 axes (╋)</option>
                    <option value="mandala-8" ${brushHud.symmetryMode === 'mandala-8' ? 'selected' : ''}>Mandala Radial 8× (✳)</option>
                </select>
            </div>
        </div>
    ` : '';

    layer.innerHTML = `
        <div class="k-ctx-menu" id="kaona-context-menu" role="menu" tabindex="-1">
            ${title ? `
                <div class="k-ctx-header">
                    <span class="k-ctx-title">${escapeHtml(title)}</span>
                    ${badge ? `<span class="k-ctx-badge">${escapeHtml(badge)}</span>` : ''}
                </div>
            ` : ''}
            ${cullingHtml}
            ${brushHudHtml}
            <div class="k-ctx-items-wrap">
                ${itemsHtml}
            </div>
        </div>
    `;

    localizeDomTree(layer, getCurrentLanguage());
    document.body.appendChild(layer);

    const menuEl = layer.querySelector('#kaona-context-menu');
    const rect = menuEl.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const pad = 8;

    let left = x;
    let top = y;
    if (left + rect.width > vw - pad) {
        left = Math.max(pad, x - rect.width);
    }
    if (top + rect.height > vh - pad) {
        top = Math.max(pad, vh - rect.height - pad);
    }
    menuEl.style.left = `${Math.round(left)}px`;
    menuEl.style.top = `${Math.round(top)}px`;
    menuEl.focus({ preventScroll: true });

    // Liaison des actions de menu
    const bindActions = (root) => root.querySelectorAll('[data-ctx-action-idx]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const item = actionableItems[Number(btn.dataset.ctxActionIdx)];
            closeContextMenu();
            if (item && !item.disabled && typeof item.onClick === 'function') {
                await item.onClick();
            }
        });
        // Survoler une action ferme le sous-menu ouvert depuis un autre élément.
        if (root === menuEl) btn.addEventListener('pointerenter', () => closeSub());
    });

    // Sous-menus (Filtres ▸, Styles de calque ▸…) : panneau en verre à côté de l'élément.
    let openSub = null;
    const closeSub = () => {
        if (!openSub) return;
        openSub.panel.remove();
        openSub.btn.classList.remove('is-open');
        openSub = null;
    };
    const showSub = (btn) => {
        const idx = Number(btn.dataset.ctxSubIdx);
        if (openSub?.btn === btn) return;
        closeSub();
        const panel = document.createElement('div');
        panel.className = 'k-ctx-sub';
        panel.setAttribute('role', 'menu');
        panel.innerHTML = renderItems(submenus[idx]);
        localizeDomTree(panel, getCurrentLanguage());
        layer.appendChild(panel);
        const r = btn.getBoundingClientRect();
        const pr = panel.getBoundingClientRect();
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        let left = r.right + 4;
        if (left + pr.width > vw - 8) left = Math.max(8, r.left - pr.width - 4);
        const top = Math.max(8, Math.min(r.top - 5, vh - pr.height - 8));
        panel.style.left = `${Math.round(left)}px`;
        panel.style.top = `${Math.round(top)}px`;
        btn.classList.add('is-open');
        bindActions(panel);
        panel.querySelectorAll('[data-ctx-sub-idx]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); }));
        openSub = { btn, panel };
    };
    menuEl.querySelectorAll('[data-ctx-sub-idx]').forEach((btn) => {
        btn.addEventListener('pointerenter', () => showSub(btn));
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            showSub(btn);
            openSub?.panel.querySelector('button:not([disabled])')?.focus();
        });
        btn.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowRight' || e.key === 'Enter') {
                e.preventDefault();
                showSub(btn);
                openSub?.panel.querySelector('button:not([disabled])')?.focus();
            }
        });
    });
    bindActions(menuEl);

    // Liaison du tri rapide
    if (quickCulling) {
        menuEl.querySelectorAll('[data-ctx-flag]').forEach((btn) => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const f = Number(btn.dataset.ctxFlag);
                closeContextMenu();
                await quickCulling.onSetFlag?.(f);
            });
        });
        menuEl.querySelectorAll('[data-ctx-star]').forEach((btn) => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const n = Number(btn.dataset.ctxStar);
                const next = Number(quickCulling.rating || 0) === n ? 0 : n;
                closeContextMenu();
                await quickCulling.onSetRating?.(next);
            });
        });
        menuEl.querySelectorAll('[data-ctx-color]').forEach((btn) => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const col = btn.dataset.ctxColor;
                closeContextMenu();
                await quickCulling.onSetColor?.(col);
            });
        });
    }

    // Liaison du HUD du pinceau en direct
    if (brushHud) {
        const sizeSlider = menuEl.querySelector('#k-ctx-brush-size');
        const sizeVal = menuEl.querySelector('#k-ctx-brush-size-val');
        const opSlider = menuEl.querySelector('#k-ctx-brush-opacity');
        const opVal = menuEl.querySelector('#k-ctx-brush-opacity-val');
        const symSelect = menuEl.querySelector('#k-ctx-symmetry-select');

        sizeSlider?.addEventListener('input', (e) => {
            const sz = Number(e.target.value);
            if (sizeVal) sizeVal.textContent = `${sz} px`;
            brushHud.onChangeSize?.(sz);
        });
        opSlider?.addEventListener('input', (e) => {
            const pct = Number(e.target.value);
            if (opVal) opVal.textContent = `${pct}%`;
            brushHud.onChangeOpacity?.(pct / 100);
        });
        menuEl.querySelectorAll('[data-ctx-brush-preset]').forEach((pill) => {
            pill.addEventListener('click', (e) => {
                e.stopPropagation();
                const sz = Number(pill.dataset.ctxBrushPreset);
                if (sizeSlider) sizeSlider.value = String(sz);
                if (sizeVal) sizeVal.textContent = `${sz} px`;
                menuEl.querySelectorAll('[data-ctx-brush-preset]').forEach((p) => p.classList.remove('active'));
                pill.classList.add('active');
                brushHud.onChangeSize?.(sz);
            });
        });
        symSelect?.addEventListener('change', (e) => {
            brushHud.onChangeSymmetry?.(e.target.value);
        });
    }

    // Navigation clavier (Flèches Haut/Bas, Entrée, Échap) & Fermeture extérieure
    let focusIndex = -1;
    const enabledButtons = Array.from(menuEl.querySelectorAll('.k-ctx-item:not(.is-disabled)'));

    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeContextMenu();
            return;
        }
        // Dans un sous-menu : ↑ / ↓ parcourent ses éléments, ← y revient.
        const subPanel = document.activeElement?.closest?.('.k-ctx-sub');
        if (subPanel) {
            const subBtns = Array.from(subPanel.querySelectorAll('button:not([disabled])'));
            const i = subBtns.indexOf(document.activeElement);
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const n = subBtns.length;
                subBtns[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n]?.focus();
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                const opener = menuEl.querySelector('.k-ctx-item.is-open');
                closeSub();
                opener?.focus();
            }
            return;
        }
        if (!enabledButtons.length) return;
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            focusIndex = (focusIndex + 1) % enabledButtons.length;
            enabledButtons[focusIndex]?.focus();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            focusIndex = (focusIndex - 1 + enabledButtons.length) % enabledButtons.length;
            enabledButtons[focusIndex]?.focus();
        }
    };

    const onBackdropPointerDown = (e) => {
        if (!e.target.closest('#kaona-context-menu, .k-ctx-sub')) {
            closeContextMenu();
        }
    };

    const onWindowBlur = () => closeContextMenu();

    layer.addEventListener('pointerdown', onBackdropPointerDown);
    layer.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!e.target.closest('#kaona-context-menu, .k-ctx-sub')) {
            closeContextMenu();
        }
    });
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onWindowBlur);

    activeCleanup = () => {
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('blur', onWindowBlur);
    };
}

/**
 * Menu d'édition sobre Kaona Suite pour les champs de saisie texte (`<input>`, `<textarea>`),
 * afin de ne jamais afficher le menu blanc par défaut du navigateur WebView2.
 */
export function openTextInputContextMenu(e, inputEl) {
    openContextMenu({
        x: e.clientX,
        y: e.clientY,
        title: 'Édition du champ',
        badge: 'TEXTE',
        items: [
            {
                icon: '✂',
                label: 'Couper',
                shortcut: 'Ctrl+X',
                disabled: inputEl.readOnly || inputEl.disabled,
                onClick: async () => {
                    inputEl.focus();
                    const sel = inputEl.value.slice(inputEl.selectionStart || 0, inputEl.selectionEnd || 0);
                    if (sel && navigator.clipboard?.writeText) {
                        await navigator.clipboard.writeText(sel).catch(() => {});
                        playSound('copy');
                        const start = inputEl.selectionStart || 0;
                        const end = inputEl.selectionEnd || 0;
                        inputEl.value = inputEl.value.slice(0, start) + inputEl.value.slice(end);
                        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                },
            },
            {
                icon: '❐',
                label: 'Copier',
                shortcut: 'Ctrl+C',
                onClick: async () => {
                    const sel = inputEl.value.slice(inputEl.selectionStart || 0, inputEl.selectionEnd || 0) || inputEl.value;
                    if (sel && navigator.clipboard?.writeText) {
                        await navigator.clipboard.writeText(sel).catch(() => {});
                        playSound('copy');
                    }
                },
            },
            {
                icon: '📋',
                label: 'Coller',
                shortcut: 'Ctrl+V',
                disabled: inputEl.readOnly || inputEl.disabled,
                onClick: async () => {
                    if (!navigator.clipboard?.readText) return;
                    const clip = await navigator.clipboard.readText().catch(() => '');
                    if (!clip) return;
                    inputEl.focus();
                    const start = inputEl.selectionStart ?? inputEl.value.length;
                    const end = inputEl.selectionEnd ?? inputEl.value.length;
                    inputEl.value = inputEl.value.slice(0, start) + clip + inputEl.value.slice(end);
                    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                },
            },
            { type: 'separator' },
            {
                icon: '▣',
                label: 'Tout sélectionner',
                shortcut: 'Ctrl+A',
                onClick: () => {
                    inputEl.focus();
                    inputEl.select?.();
                },
            },
            {
                icon: '✕',
                label: 'Effacer le champ',
                danger: true,
                disabled: inputEl.readOnly || inputEl.disabled || !inputEl.value,
                onClick: () => {
                    inputEl.value = '';
                    inputEl.focus();
                    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
                    inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                },
            },
        ],
    });
}
