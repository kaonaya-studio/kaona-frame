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
    return { tools: {}, commands: {}, labels: {} };
}

let cache = null;

export function loadShortcutMap() {
    if (cache) return cache;
    try {
        const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        cache = {
            tools: raw && typeof raw.tools === 'object' && raw.tools ? { ...raw.tools } : {},
            commands: raw && typeof raw.commands === 'object' && raw.commands ? { ...raw.commands } : {},
            labels: raw && typeof raw.labels === 'object' && raw.labels ? { ...raw.labels } : {},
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
export function setCommandShortcut(cmdId, combo, label = '') {
    const m = loadShortcutMap();
    const next = { tools: { ...m.tools }, commands: { ...m.commands }, labels: { ...m.labels } };
    let previous = null;
    if (combo) {
        for (const [id, v] of Object.entries(next.commands)) {
            if (v === combo && id !== cmdId) {
                previous = id;
                delete next.commands[id];
                delete next.labels[id];
            }
        }
    }
    if (combo) {
        next.commands[cmdId] = combo;
        if (label) next.labels[cmdId] = label;
    } else {
        delete next.commands[cmdId];
        delete next.labels[cmdId];
    }
    saveShortcutMap(next);
    return previous;
}

/** Raccourcis choisis par l'utilisateur sur des éléments de l'interface : [{ id, combo, label }]. */
export function elementShortcuts() {
    const m = loadShortcutMap();
    return Object.entries(m.commands)
        .filter(([id]) => id.startsWith('ui:'))
        .map(([id, combo]) => ({ id, combo, label: m.labels?.[id] || id }));
}

// --- Combinaisons interdites et conflits ------------------------------------------------------

/** Touches de l'affichage d'une combinaison : « Mod+Shift+K » → ['Ctrl', 'Shift', 'K'] (['⌘', '⇧', 'K'] sur Mac). */
export function comboKeys(combo, os = 'windows') {
    if (!combo) return [];
    const parts = String(combo).split('+');
    if (os === 'macos') {
        const map = { Mod: '⌘', Alt: '⌥', Shift: '⇧' };
        return parts.map((p) => map[p] ?? p);
    }
    return parts.map((p) => (p === 'Mod' ? 'Ctrl' : p));
}

/**
 * Raison pour laquelle une combinaison est refusée, ou ''.
 * Ctrl+Alt+lettre est AltGr sur un clavier AZERTY ; ⌥+lettre tape un caractère sur Mac.
 */
export function forbiddenReason(combo, os = 'windows', fr = true) {
    const parts = String(combo || '').split('+');
    const key = parts[parts.length - 1];
    const isChar = key.length === 1;
    if (!isChar) return '';
    if (os === 'macos' && parts.includes('Alt')) {
        return fr ? '⌥ + lettre tape un caractère sur Mac : choisissez une autre combinaison.' : 'Option + letter types a character on Mac: pick another combination.';
    }
    if (os !== 'macos' && parts.includes('Alt') && parts.includes('Mod')) {
        return fr ? 'Ctrl+Alt+lettre est AltGr sur un clavier AZERTY (il tape @, # ou €) : choisissez une autre combinaison.' : 'Ctrl+Alt+letter is AltGr on many keyboards (it types @, # or €): pick another combination.';
    }
    return '';
}

/** Raccourcis intégrés de Frame, qui passent après un raccourci choisi par l'utilisateur. */
const BUILTIN_COMBOS = {
    G: 'Grille', E: 'Loupe', C: 'Comparaison', N: 'Ensemble', D: 'Développement', R: 'Recadrer', K: 'Pinceau',
    M: 'Dégradé linéaire', O: 'Incrustation', W: 'Balance des blancs', Y: 'Avant / Après', J: 'Écrêtage', I: 'Informations',
    P: 'Retenue', X: 'Rejetée', U: 'Sans drapeau', F2: 'Renommage par lots', F6: 'Pellicule', F11: 'Plein écran', Tab: 'Panneaux',
    'Mod+Z': 'Annuler', 'Mod+Y': 'Rétablir', 'Mod+P': 'Imprimer', 'Mod+B': 'Barre latérale', 'Mod+K': 'Palette de commandes', 'Mod+,': 'Réglages',
};

/** Raccourcis globaux par défaut des autres applis Kaona (Capture). */
const OTHER_APP_GLOBALS = {
    windows: { PrintScreen: 'Kaona Capture', 'Shift+PrintScreen': 'Kaona Capture', 'Mod+PrintScreen': 'Kaona Capture' },
    macos: { 'Mod+Shift+2': 'Kaona Capture', 'Mod+Shift+7': 'Kaona Capture', 'Mod+Shift+8': 'Kaona Capture' },
};

/** Avertissement de conflit pour une combinaison (la saisie reste permise), ou ''. */
export function conflictWarning(combo, os = 'windows', fr = true) {
    const other = (OTHER_APP_GLOBALS[os === 'macos' ? 'macos' : 'windows'] || {})[combo];
    if (other) return fr ? `Déjà un raccourci global de ${other}.` : `Already a global shortcut of ${other}.`;
    const own = BUILTIN_COMBOS[combo];
    if (own) return fr ? `Déjà utilisé dans Frame (${own}) : le nouveau raccourci passera avant.` : `Already used in Frame (${own}): the new shortcut takes precedence.`;
    return '';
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
export function captureShortcut({ title = '', current = '', lettersOnly = false, os = 'windows', withScope = false } = {}) {
    const fr = getCurrentLanguage() === 'fr';
    return new Promise((resolve) => {
        const backdrop = document.createElement('div');
        backdrop.className = 'modal-backdrop k-shortcut-capture-backdrop';
        const hint = lettersOnly
            ? (fr ? 'Appuyez sur une lettre. Retour arrière : aucun raccourci. Échap : annuler.' : 'Press a letter. Backspace: no shortcut. Esc: cancel.')
            : (fr ? 'Appuyez sur la combinaison voulue. Retour arrière : retirer. Échap : annuler.' : 'Press the key combination. Backspace: remove. Esc: cancel.');
        const scopeLabel = fr ? 'Partout (raccourci global)' : 'Everywhere (global shortcut)';
        const scopeNote = fr ? 'Indisponible : Kaona Frame ne crée aucun raccourci global.' : 'Unavailable: Kaona Frame does not create global shortcuts.';
        backdrop.innerHTML = `
            <div class="modal-card k-shortcut-capture" role="dialog" style="width:360px;">
                <div class="modal-header"><span class="modal-title"></span></div>
                <div class="modal-body">
                    <div class="k-shortcut-capture-key" data-capture-key></div>
                    <div class="k-shortcut-capture-hint"></div>
                    <div class="k-shortcut-capture-msg" data-capture-msg role="status"></div>
                    ${withScope ? `<label class="k-shortcut-capture-scope"><input type="checkbox" disabled /><span>${scopeLabel}</span></label><div class="k-shortcut-capture-hint">${scopeNote}</div>` : ''}
                </div>
            </div>`;
        backdrop.querySelector('.modal-title').textContent = title || (fr ? 'Raccourci clavier' : 'Keyboard shortcut');
        backdrop.querySelector('.k-shortcut-capture-hint').textContent = hint;
        const keyEl = backdrop.querySelector('[data-capture-key]');
        const msgEl = backdrop.querySelector('[data-capture-msg]');
        const showKeys = (combo) => {
            keyEl.textContent = '';
            const keys = comboKeys(combo, os);
            if (!keys.length) { keyEl.textContent = '—'; return; }
            const wrap = document.createElement('span');
            wrap.className = 'k-keys';
            for (const k of keys) {
                const el = document.createElement('span');
                el.className = 'k-key';
                el.textContent = k;
                wrap.appendChild(el);
            }
            keyEl.appendChild(wrap);
        };
        showKeys(current);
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
            if (lettersOnly && !/^[A-Z]$/.test(combo)) {
                keyEl.textContent = fr ? 'Une lettre seule' : 'A single letter';
                return;
            }
            showKeys(combo);
            const refused = forbiddenReason(combo, os, fr);
            if (refused) {
                msgEl.textContent = refused;
                msgEl.dataset.kind = 'error';
                return;
            }
            msgEl.textContent = conflictWarning(combo, os, fr);
            msgEl.dataset.kind = 'warn';
            setTimeout(() => done(combo), msgEl.textContent ? 900 : 160);
        };
        window.addEventListener('keydown', onKey, true);
        backdrop.addEventListener('pointerdown', (e) => {
            if (e.target === backdrop) done(null);
        });
    });
}
