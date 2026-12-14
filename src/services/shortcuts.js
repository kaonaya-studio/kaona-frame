/**
 * Kaona Frame — raccourcis clavier personnalisables.
 *
 * - Outils d'Edit : chaque groupe d'outils (V, M, L, W, C…) peut recevoir une autre lettre
 *   (clic droit sur l'outil › « Raccourci… »). Une lettre donnée à un groupe est retirée de
 *   celui qui l'avait par défaut : une touche ne déclenche jamais deux outils.
 * - Commandes de la palette (Ctrl+K) : clic droit sur une ligne › « Attribuer un raccourci… ».
 *   Les combinaisons enregistrées passent avant les raccourcis intégrés.
 *
 * Stockage local (`localStorage`) : ce sont des préférences du poste, pas des données à partager.
 */

import { getCurrentLanguage } from './i18n.js';

const STORAGE_KEY = 'kaona:shortcuts.v1';

function emptyMap() {
    return { tools: {}, commands: {} };
}

let cache = null;

export function loadShortcutMap() {
    if (cache) return cache;
    try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        cache = {
            tools: raw && typeof raw.tools === 'object' && raw.tools ? { ...raw.tools } : {},
            commands: raw && typeof raw.commands === 'object' && raw.commands ? { ...raw.commands } : {},
        };
    } catch {
        cache = emptyMap();
    }
    return cache;
}

function saveShortcutMap(map) {
    cache = map;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch { /* stockage indisponible */ }
}

/** Réservé aux tests et au bouton « Rétablir les raccourcis par défaut ». */
export function resetShortcutMap() {
    saveShortcutMap(emptyMap());
}

/** Vrai si l'utilisateur a changé au moins un raccourci. */
export function hasCustomShortcuts() {
    const m = loadShortcutMap();
    return Object.keys(m.tools).length > 0 || Object.keys(m.commands).length > 0;
}

// --- Combinaisons -------------------------------------------------------------------------

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock']);

/**
 * Évènement clavier → combinaison normalisée : « Mod+Shift+K », « F2 », « K ».
 * `Mod` = Ctrl (Windows, Linux) ou ⌘ (macOS). Renvoie '' pour une touche de modification seule.
 */
export function comboFromEvent(e) {
    if (!e || MODIFIER_KEYS.has(e.key)) return '';
    let key = e.key;
    if (key === ' ') key = 'Space';
    else if (key.length === 1) key = key.toUpperCase();
    else if (key === 'Esc') key = 'Escape';
    const parts = [];
    if (e.ctrlKey || e.metaKey) parts.push('Mod');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey && key.length > 1) parts.push('Shift'); // Shift+lettre : la lettre suffit (« Shift+M » garde son sens usuel : sous-outil suivant)
    if (e.shiftKey && key.length === 1 && (e.ctrlKey || e.metaKey || e.altKey)) parts.push('Shift');
    parts.push(key);
    return parts.join('+');
}

/** Affichage : « Mod+Shift+K » → « Ctrl+Shift+K » (⌘⇧K sur Mac). */
export function formatCombo(combo, os = 'windows') {
    if (!combo) return '';
    const parts = String(combo).split('+');
    if (os === 'macos') {
        const map = { Mod: '⌘', Alt: '⌥', Shift: '⇧' };
        return parts.map((p) => map[p] ?? p).join('');
    }
    return parts.map((p) => (p === 'Mod' ? 'Ctrl' : p)).join('+');
}

// --- Outils d'Edit -------------------------------------------------------------------------

/** Lettre effective d'un groupe d'outils (personnalisée ou par défaut). '' si retirée. */
export function effectiveToolKey(group, groups = []) {
    if (!group) return '';
    const m = loadShortcutMap();
    if (Object.prototype.hasOwnProperty.call(m.tools, group.groupId)) return m.tools[group.groupId] || '';
    const def = String(group.shortcut || '').toUpperCase();
    // Sa lettre par défaut a été donnée à un autre groupe : il n'en a plus.
    const takenBy = Object.entries(m.tools).find(([gid, k]) => k === def && gid !== group.groupId);
    return takenBy ? '' : def;
}

/** Groupe d'outils déclenché par une lettre (« v », « M »…), selon les raccourcis personnalisés. */
export function toolGroupForKey(key, groups = []) {
    const k = String(key || '').toUpperCase();
    if (!k || k.length !== 1) return null;
    return groups.find((g) => effectiveToolKey(g, groups) === k) || null;
}

/**
 * Donne la lettre `key` au groupe `groupId` (vide = aucun raccourci). Renvoie le groupe qui
 * perd cette lettre, s'il y en a un.
 */
export function setToolShortcut(groupId, key, groups = []) {
    const m = loadShortcutMap();
    const k = String(key || '').toUpperCase().slice(0, 1);
    const previous = k ? toolGroupForKey(k, groups) : null;
    const next = { tools: { ...m.tools }, commands: { ...m.commands } };
    if (k) {
        for (const [gid, v] of Object.entries(next.tools)) if (v === k && gid !== groupId) next.tools[gid] = '';
    }
    const group = groups.find((g) => g.groupId === groupId);
    if (group && String(group.shortcut || '').toUpperCase() === k) {
        delete next.tools[groupId]; // retour à la lettre d'origine
    } else {
        next.tools[groupId] = k;
    }
    saveShortcutMap(next);
    return previous && previous.groupId !== groupId ? previous : null;
}

// --- Commandes de la palette ---------------------------------------------------------------

export function commandShortcut(cmdId, fallback = '') {
    const m = loadShortcutMap();
    return Object.prototype.hasOwnProperty.call(m.commands, cmdId) ? m.commands[cmdId] : fallback;
}

/** Associe `combo` à la commande `cmdId` ('' = retirer). Renvoie la commande qui perd ce raccourci. */
export function setCommandShortcut(cmdId, combo) {
    const m = loadShortcutMap();
    const next = { tools: { ...m.tools }, commands: { ...m.commands } };
    let previous = null;
    if (combo) {
        for (const [id, v] of Object.entries(next.commands)) {
            if (v === combo && id !== cmdId) {
                previous = id;
                delete next.commands[id];
            }
        }
    }
    if (combo) next.commands[cmdId] = combo;
    else delete next.commands[cmdId];
    saveShortcutMap(next);
    return previous;
}

/** Commande personnalisée déclenchée par cette combinaison, ou null. */
export function commandForCombo(combo) {
    if (!combo) return null;
    const m = loadShortcutMap();
    const hit = Object.entries(m.commands).find(([, v]) => v === combo);
    return hit ? hit[0] : null;
}

// --- Saisie d'un raccourci ------------------------------------------------------------------

/**
 * Petite fenêtre « Appuyez sur une touche » : résout avec la combinaison, '' pour retirer
 * (Retour arrière / Suppr), ou null (Échap, clic à côté).
 * `lettersOnly` : outils d'Edit (une lettre seule, sans modificateur).
 */
export function captureShortcut({ title = '', current = '', lettersOnly = false, os = 'windows' } = {}) {
    const fr = getCurrentLanguage() === 'fr';
    return new Promise((resolve) => {
        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop k-shortcut-capture-backdrop';
        const hint = lettersOnly
            ? (fr ? 'Appuyez sur une lettre. Retour arrière : aucun raccourci. Échap : annuler.' : 'Press a letter. Backspace: no shortcut. Esc: cancel.')
            : (fr ? 'Appuyez sur la combinaison voulue. Retour arrière : retirer. Échap : annuler.' : 'Press the key combination. Backspace: remove. Esc: cancel.');
        backdrop.innerHTML = `
            <div class="modal-card k-shortcut-capture" role="dialog" style="width:340px;">
                <div class="modal-header"><span class="modal-title"></span></div>
                <div class="modal-body">
                    <div class="k-shortcut-capture-key" data-capture-key></div>
                    <div class="k-shortcut-capture-hint"></div>
                </div>
            </div>`;
        backdrop.querySelector('.modal-title').textContent = title || (fr ? 'Raccourci clavier' : 'Keyboard shortcut');
        backdrop.querySelector('.k-shortcut-capture-hint').textContent = hint;
        const keyEl = backdrop.querySelector('[data-capture-key]');
        keyEl.textContent = current ? formatCombo(current, os) : '—';
        document.body.appendChild(backdrop);

        const done = (value) => {
            window.removeEventListener('keydown', onKey, true);
            backdrop.remove();
            resolve(value);
        };
        const onKey = (e) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (e.key === 'Escape') return done(null);
            if (e.key === 'Backspace' || e.key === 'Delete') return done('');
            const combo = comboFromEvent(e);
            if (!combo) return;
            if (lettersOnly) {
                if (!/^[A-Z]$/.test(combo)) {
                    keyEl.textContent = fr ? 'Une lettre seule' : 'A single letter';
                    return;
                }
            }
            keyEl.textContent = formatCombo(combo, os);
            setTimeout(() => done(combo), 160);
        };
        window.addEventListener('keydown', onKey, true);
        backdrop.addEventListener('pointerdown', (e) => {
            if (e.target === backdrop) done(null);
        });
    });
}
