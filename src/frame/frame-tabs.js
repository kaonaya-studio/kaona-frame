// Navigation de Kaona Frame : 4 espaces de haut niveau.
//
// - Develop : ex-Kaona Darkroom (Bibliothèque, Développement, Tirage).
// - Edit    : Atelier Calques (.PSD / .PSB / .TIFF multi-calques) — identifiant interne `layers`.
// - Animate : le studio complet de l'ex-Kaona Create, chargé au premier clic — identifiant `motion`.
// - Steal The Look : deviner un étalonnage et en faire un LUT .cube (ex-Kaona Sample, ex-onglet Grade)
//   — identifiant `sample`. Ce n'est plus un onglet : il s'ouvre depuis le menu Plugins (`hidden`).
//
// Les noms des onglets sont des noms de produit : ils restent identiques dans les 15 langues
// (`data-no-i18n`). Seule l'infobulle est traduite (clés `frame.tab.<id>.hint`).

import { iconSvg } from '../ui/icons.js';

const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const FRAME_PRODUCT_NAME = 'Kaona Frame';

export const FRAME_TABS = Object.freeze([
    Object.freeze({ id: 'develop', label: 'Develop', icon: 'develop', modules: Object.freeze(['library', 'develop', 'print']), domId: 'switch-facet-darkroom-btn', beta: false }),
    Object.freeze({ id: 'layers', label: 'Edit', icon: 'layers', modules: Object.freeze(['layers']), domId: 'switch-facet-layers-btn', beta: false }),
    Object.freeze({ id: 'motion', label: 'Animate', icon: 'motion', modules: Object.freeze(['motion']), domId: 'switch-frame-motion-btn', beta: false }),
    Object.freeze({ id: 'sample', label: 'Steal The Look', icon: 'sample', modules: Object.freeze(['sample']), domId: 'switch-frame-sample-btn', beta: false, hidden: true }),
]);

const DARKROOM_MODULES = new Set(['library', 'develop', 'print']);

/** Onglet Kaona Frame correspondant à un module interne (`state.module`). */
export function frameTabForModule(module) {
    const tab = FRAME_TABS.find((t) => t.modules.includes(module));
    return tab ? tab.id : 'develop';
}

/** Onglets visibles dans la barre (Steal The Look s'ouvre depuis le menu Plugins). */
export const FRAME_VISIBLE_TABS = Object.freeze(FRAME_TABS.filter((t) => !t.hidden));

/** Vrai pour les espaces chargés à la demande (Motion, Sample). */
export function isFrameWorkspaceModule(module) {
    return module === 'motion' || module === 'sample';
}

export function isDarkroomModule(module) {
    return DARKROOM_MODULES.has(module);
}

/**
 * Barre d'onglets. `translate(key)` renvoie l'infobulle traduite ; `layersTag` complète l'onglet
 * Layers (par exemple « PSD · 3 » quand plusieurs projets sont ouverts).
 */
export function renderFrameTabsHtml({ activeModule, translate = (k) => k, layersTag = 'PSD' } = {}) {
    const active = frameTabForModule(activeModule);
    const buttons = FRAME_TABS.filter((tab) => !tab.hidden).map((tab) => {
        const isActive = tab.id === active;
        // Noms seuls : plus de pastille « Beta » ni « PSD · n » à côté des onglets.
        const tag = tab.beta ? 'Beta' : '';
        return `
            <button type="button" role="tab" class="k-facet-pill k-frame-tab ${isActive ? 'active' : ''}"
                id="${tab.domId}" data-frame-tab="${tab.id}" aria-selected="${isActive ? 'true' : 'false'}"
                title="${escapeHtml(translate(`frame.tab.${tab.id}.hint`))}">
                <span class="k-facet-glyph" aria-hidden="true">${iconSvg(tab.icon, { size: 15 })}</span>
                <span data-no-i18n="true">${tab.label}</span>
                ${tag ? `<span class="k-facet-tag" data-no-i18n="true">${escapeHtml(tag)}</span>` : ''}
            </button>`;
    }).join('');
    return `<div class="k-facet-switcher k-frame-tabs" role="tablist" aria-label="${FRAME_PRODUCT_NAME}">${buttons}</div>`;
}

// Chargement à la demande : les bundles Motion et Sample ne sont téléchargés et évalués qu'au
// premier clic sur leur onglet (Vite en fait des fichiers séparés grâce à `import()`).
const DEFAULT_IMPORTERS = Object.freeze({
    motion: () => import('./create/create-workspace.js'),
    sample: () => import('./sample/sample-workspace.js'),
});

const workspaceCache = new Map();

export function loadFrameWorkspace(tab, importers = DEFAULT_IMPORTERS) {
    const importer = importers[tab];
    if (!importer) return Promise.reject(new Error(`Espace Kaona Frame inconnu : ${tab}`));
    if (!workspaceCache.has(tab)) {
        const pending = importer().catch((err) => {
            workspaceCache.delete(tab); // un échec réseau ou de parsing peut être retenté au clic suivant
            throw err;
        });
        workspaceCache.set(tab, pending);
    }
    return workspaceCache.get(tab);
}

/** Réservé aux tests. */
export function resetFrameWorkspaceCache() {
    workspaceCache.clear();
}
