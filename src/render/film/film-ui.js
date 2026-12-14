// Kaona Frame — panneau « Film » de Develop (rendu HTML + liaison des contrôles).
//
// Les curseurs passent par le gestionnaire générique de Develop (clés `film.*`, voir
// setNestedSetting dans main.js) ; ce module ne lie que les listes, cases et boutons.

import { FILM_STOCKS, PRINT_STOCKS, FILM_GAUGES, getFilmStock, getPrintStock } from './film-stocks.js';
import { FILM_LOOKS, FILM_LOOK_CATEGORIES, filmSettingsForLook } from './film-looks.js';
import { DIFFUSION_FAMILIES, DIFFUSION_STRENGTHS } from './diffusion.js';
import { LENS_PROFILES } from './lens-sim.js';
import { GLASS_SHAPES } from './glass.js';
import { normalizeFilmSettings, defaultFilmSettings } from './film-model.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const T = {
    title: ['FILM', 'FILM'],
    enable: ['Émulation film', 'Film emulation'],
    look: ['Look', 'Look'],
    custom: ['Sur mesure', 'Custom'],
    amount: ['Dosage', 'Amount'],
    negative: ['Négatif', 'Negative'],
    stock: ['Pellicule', 'Stock'],
    gauge: ['Format', 'Gauge'],
    exposure: ['Exposition', 'Exposure'],
    push: ['Poussé / retenu', 'Push / pull'],
    autoTime: ['Tirage recalé sur l’exposition', 'Re-time print to exposure'],
    balance: ['Filtre de conversion (tungstène)', 'Conversion filter (tungsten)'],
    temperature: ['Température', 'Temperature'],
    tint: ['Teinte', 'Tint'],
    headroom: ['Marge hautes lumières', 'Highlight headroom'],
    print: ['Tirage', 'Print'],
    printStock: ['Support', 'Print stock'],
    printMix: ['Scan ↔ tirage', 'Scan ↔ print'],
    printExposure: ['Lumière de tirage', 'Print exposure'],
    lightR: ['Point rouge', 'Red point'],
    lightG: ['Point vert', 'Green point'],
    lightB: ['Point bleu', 'Blue point'],
    neutralize: ['Neutraliser', 'Neutralize'],
    bleach: ['Sans blanchiment', 'Bleach bypass'],
    saturation: ['Saturation', 'Saturation'],
    halation: ['Halation', 'Halation'],
    strength: ['Force', 'Strength'],
    radius: ['Rayon', 'Radius'],
    threshold: ['Seuil', 'Threshold'],
    warmth: ['Chaleur', 'Warmth'],
    aura: ['Aura (sans anti-halo)', 'Aura (no backing)'],
    grain: ['Grain', 'Grain'],
    size: ['Taille', 'Size'],
    roughness: ['Rugosité', 'Roughness'],
    chroma: ['Couleur', 'Colour'],
    shadows: ['Ombres', 'Shadows'],
    mids: ['Tons moyens', 'Midtones'],
    highlights: ['Hautes lumières', 'Highlights'],
    acutance: ['Acutance', 'Acutance'],
    diffusion: ['Diffusion', 'Diffusion'],
    family: ['Filtre', 'Filter'],
    none: ['Aucun', 'None'],
    intensity: ['Intensité', 'Intensity'],
    focal: ['Focale', 'Focal length'],
    lens: ['Objectif', 'Lens'],
    overdrive: ['Overdrive', 'Overdrive'],
    whackX: ['Décentrement X', 'Whack X'],
    whackY: ['Décentrement Y', 'Whack Y'],
    glass: ['Prisme', 'Prism'],
    shape: ['Forme', 'Shape'],
    posX: ['Position X', 'Position X'],
    posY: ['Position Y', 'Position Y'],
    angle: ['Angle', 'Angle'],
    refraction: ['Réfraction', 'Refraction'],
    dispersion: ['Dispersion', 'Dispersion'],
    softness: ['Ouverture', 'Aperture'],
    reflection: ['Reflet', 'Reflection'],
    motion: ['Projection (vidéo)', 'Projection (video)'],
    weave: ['Gate weave', 'Gate weave'],
    flicker: ['Scintillement', 'Flicker'],
    dust: ['Poussières', 'Dust'],
    breath: ['Respiration', 'Breath'],
    scratches: ['Rayures', 'Scratches'],
    hair: ['Cheveux', 'Hair'],
    develop: ['Développement', 'Development'],
    devContrast: ['Contraste du bain', 'Developer contrast'],
    devColor: ['Densité des couleurs', 'Colour density'],
    toning: ['Virage du tirage', 'Print toning'],
    vignette: ['Vignettage', 'Vignette'],
    vigAmount: ['Force (IL)', 'Amount (EV)'],
    vigSize: ['Rayon', 'Size'],
    vigSoft: ['Douceur', 'Softness'],
    overscan: ['Bords de pellicule', 'Film edges'],
    overscanOn: ['Afficher le couloir et les perforations', 'Show the gate and perforations'],
    overscanScale: ['Taille de l’image', 'Picture size'],
    neighbours: ['Images voisines', 'Neighbouring frames'],
    reset: ['Réinitialiser le film', 'Reset film'],
    exportCube: ['Exporter en .cube', 'Export as .cube'],
    exportCubeHint: ['Le look en LUT 3D (33³) : couleur seule, sans grain, halation, diffusion ni vignettage', 'The look as a 3D LUT (33³): colour only, without grain, halation, diffusion or vignette'],
};

/** Libellé dans la langue courante. */
export const filmLabel = (key, fr = true) => (T[key] ? T[key][fr ? 0 : 1] : key);
const name = (x, fr) => (fr ? x.fr : x.en);

function selectHtml(attr, value, options, extra = '') {
    return `<select class="form-select film-select" style="width:100%;height:22px;font-size:10.5px;" ${attr} ${extra}>${options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
}

function lookSelectHtml(current, fr) {
    const groups = FILM_LOOK_CATEGORIES.map((cat) => {
        const items = FILM_LOOKS.filter((l) => l.category === cat.id)
            .map((l) => `<option value="${esc(l.id)}" ${l.id === current ? 'selected' : ''}>${esc(name(l, fr))}</option>`).join('');
        return `<optgroup label="${esc(name(cat, fr))}">${items}</optgroup>`;
    }).join('');
    return `<select class="form-select film-select" style="width:100%;height:22px;font-size:10.5px;" id="film-look-select"><option value="" ${current ? '' : 'selected'}>${esc(filmLabel('custom', fr))}</option>${groups}</select>`;
}

const row = (label, control) => `<div class="film-row" style="display:grid;grid-template-columns:78px minmax(0,1fr);align-items:center;gap:6px;margin:3px 0;font-size:10.5px;"><span class="film-row-label" style="opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(label)}</span>${control}</div>`;
const check = (attr, on, label) => `<label class="film-check" style="display:flex;align-items:center;gap:5px;cursor:pointer;margin:3px 0;"><input type="checkbox" ${attr} ${on ? 'checked' : ''} /><span>${esc(label)}</span></label>`;
const sub = (label) => `<div class="sub-group-title" style="margin-top:8px;"><span>${esc(label)}</span></div>`;

/**
 * HTML du panneau Film.
 * @param {object} o
 * @param {object} o.settings  Réglages Develop (lit `settings.film`).
 * @param {boolean} o.open     Panneau déplié.
 * @param {boolean} o.switchOn Interrupteur du panneau.
 * @param {(opts:object) => string} o.slider  renderSliderRow de Develop.
 * @param {boolean} [o.fr=true]
 */
export function renderFilmPanelHtml({ settings, open, switchOn, slider, fr = true }) {
    const f = normalizeFilmSettings(settings?.film);
    const L = (k) => filmLabel(k, fr);
    const stock = getFilmStock(f.stock);
    const print = getPrintStock(f.print);
    const head = `
        <div class="panel-header" data-toggle-panel="film">
            <div class="panel-header-left">
                <span class="lrc-panel-switch ${switchOn ? 'on' : ''}" data-panel-switch="film" title="${esc(L('enable'))}"></span>
                <span title="${esc(fr ? 'ÉMULATION FILM (NÉGATIF, TIRAGE, HALATION, GRAIN, DIFFUSION, OBJECTIF, PRISME)' : 'FILM EMULATION')}">${esc(L('title'))}${f.enabled ? ' ·' : ''}</span>
            </div>
            <span class="panel-disclosure">${open ? '▾' : '▸'}</span>
        </div>`;
    if (!open) return `<div class="panel-section" id="dev-film-panel">${head}</div>`;
    const s = (key, label, min, max, step, val, defaultVal, unit = '') => slider({ key: `film.${key}`, label, min, max, step, val, defaultVal, unit });
    const opts = (list) => list.map((x) => ({ value: x.id, label: name(x, fr) }));
    const isRev = stock.type === 'reversal';
    return `
    <div class="panel-section" id="dev-film-panel">
        ${head}
        <div class="panel-body film-panel-body">
            ${check('id="film-enable-chk"', f.enabled, L('enable'))}
            ${row(L('look'), lookSelectHtml(f.look, fr))}
            ${s('amount', L('amount'), 0, 1, 0.01, f.amount, 1)}

            ${sub(L('negative'))}
            ${row(L('stock'), selectHtml('data-film-select="stock"', f.stock, opts(FILM_STOCKS)))}
            <div class="film-note" style="font-size:10px;opacity:.65;margin:2px 0 4px;">${esc(fr ? stock.noteFr : stock.noteEn)}</div>
            ${row(L('gauge'), selectHtml('data-film-select="gauge"', f.gauge, opts(FILM_GAUGES)))}
            ${s('exposure', L('exposure'), -4, 4, 0.05, f.exposure, 0, ' IL')}
            ${s('push', L('push'), -2, 3, 0.5, f.push, 0, ' IL')}
            ${s('develop.contrast', L('devContrast'), -1, 1, 0.01, f.develop.contrast, 0)}
            ${s('develop.color', L('devColor'), -1, 1, 0.01, f.develop.color, 0)}
            ${s('temperature', L('temperature'), -1, 1, 0.01, f.temperature, 0)}
            ${s('tint', L('tint'), -1, 1, 0.01, f.tint, 0)}
            ${s('headroom', L('headroom'), 0, 4, 0.1, f.headroom, 1.5, ' IL')}
            ${check('data-film-check="autoTime"', f.autoTime, L('autoTime'))}
            ${stock.balance === 'tungsten' ? check('data-film-check="correctBalance"', f.correctBalance, L('balance')) : ''}

            ${sub(L('print'))}
            ${isRev ? `<div class="film-note" style="font-size:10px;opacity:.65;">${esc(fr ? 'Inversible : projeté directement, sans tirage.' : 'Reversal: projected directly, no print.')}</div>` : `
            ${row(L('printStock'), selectHtml('data-film-select="print"', f.print, opts(PRINT_STOCKS)))}
            <div class="film-note" style="font-size:10px;opacity:.65;margin:2px 0 4px;">${esc(fr ? print.noteFr : print.noteEn)}</div>
            ${s('printMix', L('printMix'), 0, 1, 0.01, f.printMix, 1)}
            ${s('printExposure', L('printExposure'), -3, 3, 0.05, f.printExposure, 0, ' IL')}
            ${s('printerLights.r', L('lightR'), -24, 24, 1, f.printerLights.r, 0)}
            ${s('printerLights.g', L('lightG'), -24, 24, 1, f.printerLights.g, 0)}
            ${s('printerLights.b', L('lightB'), -24, 24, 1, f.printerLights.b, 0)}
            ${s('neutralize', L('neutralize'), 0, 1, 0.01, f.neutralize, 0)}
            ${s('bleach', L('bleach'), 0, 1, 0.01, f.bleach, 0)}`}
            ${s('saturation', L('saturation'), 0, 2, 0.01, f.saturation, 1)}

            ${sub(L('toning'))}
            ${s('toning.shadows', L('shadows'), -1, 1, 0.01, f.toning.shadows, 0)}
            ${s('toning.mids', L('mids'), -1, 1, 0.01, f.toning.mids, 0)}
            ${s('toning.highlights', L('highlights'), -1, 1, 0.01, f.toning.highlights, 0)}

            ${sub(L('vignette'))}
            ${s('vignette.amount', L('vigAmount'), -2, 2, 0.01, f.vignette.amount, 0)}
            ${s('vignette.size', L('vigSize'), 0, 1.2, 0.01, f.vignette.size, 0.55)}
            ${s('vignette.softness', L('vigSoft'), 0.05, 1, 0.01, f.vignette.softness, 0.5)}

            ${sub(L('halation'))}
            ${s('halation.amount', L('strength'), 0, 4, 0.01, f.halation.amount, 1)}
            ${s('halation.radius', L('radius'), 0.2, 4, 0.05, f.halation.radius, 1)}
            ${s('halation.threshold', L('threshold'), 0.2, 2, 0.01, f.halation.threshold, 0.7)}
            ${s('halation.warmth', L('warmth'), 0, 2, 0.01, f.halation.warmth ?? stock.halation.warmth, stock.halation.warmth)}
            ${s('halation.aura', L('aura'), 0, 2, 0.01, f.halation.aura ?? stock.halation.aura, stock.halation.aura)}

            ${sub(L('grain'))}
            ${s('grain.amount', L('strength'), 0, 4, 0.01, f.grain.amount, 1)}
            ${s('grain.size', L('size'), 0.3, 4, 0.05, f.grain.size, 1)}
            ${s('grain.roughness', L('roughness'), 0, 1, 0.01, f.grain.roughness ?? stock.grain.roughness, stock.grain.roughness)}
            ${stock.type === 'bw' ? '' : s('grain.chroma', L('chroma'), 0, 1, 0.01, f.grain.chroma ?? stock.grain.chroma, stock.grain.chroma)}
            ${s('grain.shadows', L('shadows'), 0, 3, 0.01, f.grain.shadows, 1)}
            ${s('grain.mids', L('mids'), 0, 3, 0.01, f.grain.mids, 1)}
            ${s('grain.highlights', L('highlights'), 0, 3, 0.01, f.grain.highlights, 1)}
            ${s('acutance', L('acutance'), 0, 3, 0.01, f.acutance, 1)}

            ${sub(L('diffusion'))}
            ${row(L('family'), selectHtml('data-film-select="diffusion.family"', f.diffusion.family, [{ value: 'none', label: L('none') }, ...opts(DIFFUSION_FAMILIES)]))}
            ${f.diffusion.family !== 'none' ? `
            ${row(L('strength'), selectHtml('data-film-select="diffusion.strength"', f.diffusion.strength, DIFFUSION_STRENGTHS.map((x) => ({ value: x.value, label: x.label }))))}
            ${s('diffusion.intensity', L('intensity'), 0, 3, 0.01, f.diffusion.intensity, 1)}
            ${s('diffusion.focal', L('focal'), 12, 300, 1, f.diffusion.focal, 50, ' mm')}
            ${s('diffusion.highlights', L('highlights'), 0, 3, 0.01, f.diffusion.highlights, 0)}` : ''}

            ${sub(L('lens'))}
            ${row(L('lens'), selectHtml('data-film-select="lens.profile"', f.lens.profile, [{ value: 'none', label: L('none') }, ...opts(LENS_PROFILES)]))}
            ${f.lens.profile !== 'none' ? `
            ${s('lens.amount', L('overdrive'), 0, 3, 0.01, f.lens.amount, 1)}
            ${s('lens.whackX', L('whackX'), -1, 1, 0.01, f.lens.whackX, 0)}
            ${s('lens.whackY', L('whackY'), -1, 1, 0.01, f.lens.whackY, 0)}` : ''}

            ${sub(L('glass'))}
            ${row(L('shape'), selectHtml('data-film-select="glass.shape"', f.glass.shape, [{ value: 'none', label: L('none') }, ...opts(GLASS_SHAPES)]))}
            ${f.glass.shape !== 'none' ? `
            ${s('glass.x', L('posX'), 0, 1, 0.01, f.glass.x, 0.5)}
            ${s('glass.y', L('posY'), 0, 1, 0.01, f.glass.y, 0.5)}
            ${s('glass.angle', L('angle'), -180, 180, 1, f.glass.angle, 0, '°')}
            ${s('glass.size', L('size'), 0.05, 2, 0.01, f.glass.size, 0.5)}
            ${s('glass.strength', L('refraction'), 0, 2, 0.01, f.glass.strength, 0.5)}
            ${s('glass.dispersion', L('dispersion'), 0, 1, 0.01, f.glass.dispersion, 0.35)}
            ${s('glass.softness', L('softness'), 0, 1, 0.01, f.glass.softness, 0.35)}
            ${s('glass.reflection', L('reflection'), 0, 1, 0.01, f.glass.reflection, 0.15)}` : ''}

            ${sub(L('motion'))}
            ${s('weave', L('weave'), 0, 3, 0.01, f.weave, 0)}
            ${s('flicker', L('flicker'), 0, 3, 0.01, f.flicker, 0)}
            ${s('breath', L('breath'), 0, 3, 0.01, f.breath, 0)}
            ${s('dust', L('dust'), 0, 3, 0.01, f.dust, 0)}
            ${s('scratches', L('scratches'), 0, 3, 0.01, f.scratches, 0)}
            ${s('hair', L('hair'), 0, 3, 0.01, f.hair, 0)}

            ${sub(L('overscan'))}
            ${check('data-film-check="overscan.on"', f.overscan.on, L('overscanOn'))}
            ${f.overscan.on ? `
            ${s('overscan.scale', L('overscanScale'), 0.6, 0.98, 0.01, f.overscan.scale, 0.84)}
            ${check('data-film-check="overscan.neighbours"', f.overscan.neighbours, L('neighbours'))}` : ''}

            <div style="display:flex;gap:6px;margin-top:8px;">
                <button type="button" class="btn-subtle" id="film-export-cube-btn" style="flex:1;height:22px;font-size:10px;" title="${esc(L('exportCubeHint'))}">${esc(L('exportCube'))}</button>
                <button type="button" class="btn-subtle" id="film-reset-btn" style="flex:1;height:22px;font-size:10px;">${esc(L('reset'))}</button>
            </div>
        </div>
    </div>`;
}

function setPath(obj, path, value) {
    const parts = path.split('.');
    let node = obj;
    for (let i = 0; i < parts.length - 1; i++) node = node[parts[i]] = node[parts[i]] || {};
    node[parts[parts.length - 1]] = value;
}

/** Choisir une pellicule garde un tirage cohérent (noir et blanc ↔ papier N&B). */
export function applyFilmSelect(film, key, rawValue) {
    const f = normalizeFilmSettings(film);
    const value = key === 'diffusion.strength' ? Number(rawValue) : rawValue;
    setPath(f, key, value);
    if (key === 'stock') {
        const st = getFilmStock(value);
        const pr = getPrintStock(f.print);
        if (st.type === 'bw' && pr.type !== 'bw') f.print = 'baryte-neutre';
        if (st.type !== 'bw' && pr.type === 'bw') f.print = 'projection';
    }
    if (key === 'diffusion.family' && value !== 'none' && !(f.diffusion.strength > 0)) f.diffusion.strength = 0.25;
    f.enabled = true;
    return normalizeFilmSettings(f);
}

/**
 * Lie les listes, cases et boutons du panneau.
 * @param {HTMLElement} root
 * @param {{ getSettings: () => object|null, commit: (label:string) => Promise<void>|void }} hooks
 *   `getSettings` renvoie les réglages Develop modifiables de la photo active ; `commit` enregistre
 *   (historique) et redessine l'interface.
 */
export function bindFilmPanel(root, { getSettings, commit, exportCube }) {
    const panel = root.querySelector('#dev-film-panel');
    if (!panel) return;
    const withSettings = (fn, label) => async () => {
        const s = getSettings();
        if (!s) return;
        fn(s);
        await commit(label);
    };
    panel.querySelector('#film-enable-chk')?.addEventListener('change', (e) => withSettings((s) => {
        s.film = normalizeFilmSettings(s.film);
        s.film.enabled = Boolean(e.target.checked);
    }, e.target.checked ? 'Film activé' : 'Film désactivé')());
    panel.querySelector('#film-look-select')?.addEventListener('change', (e) => withSettings((s) => {
        const id = e.target.value;
        s.film = id ? filmSettingsForLook(id) : normalizeFilmSettings({ ...s.film, look: null, enabled: true });
    }, `Look film : ${e.target.selectedOptions?.[0]?.textContent || e.target.value}`)());
    panel.querySelectorAll('[data-film-select]').forEach((sel) => {
        sel.addEventListener('change', () => withSettings((s) => {
            s.film = applyFilmSelect(s.film, sel.dataset.filmSelect, sel.value);
        }, `Film : ${sel.dataset.filmSelect}`)());
    });
    panel.querySelectorAll('[data-film-check]').forEach((chk) => {
        chk.addEventListener('change', () => withSettings((s) => {
            s.film = normalizeFilmSettings(s.film);
            setPath(s.film, chk.dataset.filmCheck, Boolean(chk.checked));
            s.film.enabled = true;
        }, `Film : ${chk.dataset.filmCheck}`)());
    });
    panel.querySelector('#film-export-cube-btn')?.addEventListener('click', async (e) => {
        const s = getSettings();
        if (!s || typeof exportCube !== 'function') return;
        // `exportCube(film, bouton)` : l'appelant pose le geste « confirm » du kit sur le bouton.
        await exportCube(normalizeFilmSettings({ ...s.film, enabled: true }), e.currentTarget);
    });
    panel.querySelector('#film-reset-btn')?.addEventListener('click', withSettings((s) => {
        s.film = defaultFilmSettings();
    }, 'Film réinitialisé'));
}
