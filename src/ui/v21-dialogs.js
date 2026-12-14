/**
 * Modales Interactives v2.1.0 — Kaona Darkroom & Atelier Multi-Calques
 * - Nouveau Document sur mesure (`Ctrl+N` / `⌘N` : préréglages, unités `px/mm/cm/in`, 8/16/32-bit, fond)
 * - Taille de l'image (`Ctrl+Alt+I`), Taille de la zone de travail 9 ancres (`Ctrl+Alt+C`), Rogner & Tout faire apparaître
 * - Fenêtre de Revue avant Importation & Cartes SD `DCIM` (`Ctrl+Shift+I` : Ajouter / Copier / Déplacer + Dédoublonnage + Preset + IPTC)
 * - Galerie de Filtres complète (19 effets), Galerie de Flous interactifs (`Iris`, `Field`, `Tilt-Shift`, `Spin`), déformation par épingles & `Cylinder Warp`
 * - `Édition > Remplir… (Shift+F5)`
 * - Constructeur d'Albums Intelligents (`Smart Albums`) & Mots-clés hiérarchiques + Peintre de Grille
 * - Déformation de Texte éditable (`Warp Text`), `Area Type` & Variantes OpenType (`ss01–ss20`)
 * - Invite de modifications non enregistrées (*Enregistrer / Ne pas enregistrer / Annuler*)
 */

import { closeActiveModal } from './modals.js';
import { getCurrentLanguage, localizeDomTree } from '../services/i18n.js';
import { evalNumericUnitExpression } from './unified-menubar.js';
import {
    prepareImportReviewCandidates,
    filterImportCandidates,
    expandHierarchicalKeywordPath,
    buildHierarchicalKeywordsTree,
} from '../services/develop-pro-v21.js';
import {
    NEW_DOCUMENT_PRESETS,
    convertDocumentUnitsToPixels,
    FILTER_GALLERY_CATALOG,
    applyFilterGalleryEffectRgba,
    applyBlurGalleryRgba,
    applyPinWarpRgba,
    applyCylinderWarpRgba,
} from '../studio/studio-pro-v21.js';
import {
    runStudioWorkerTask,
    cancelActiveStudioWorkerTasks,
} from '../services/worker-pool.js';

function esc(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function mountV21Modal(innerHtml) {
    closeActiveModal();
    const backdrop = document.createElement('div');
    backdrop.id = 'darkroom-modal-backdrop';
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = innerHtml;
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeActiveModal();
    });
    localizeDomTree(backdrop, getCurrentLanguage());
    document.body.appendChild(backdrop);
    return backdrop;
}

// ============================================================================
// 1. NOUVEAU DOCUMENT SUR MESURE (`Ctrl+N` / `⌘N`)
// ============================================================================

export function openNewDocumentModal({ onCreateDocument }) {
    const backdrop = mountV21Modal(`
      <div class="modal-card" style="max-width:760px;width:94vw;">
        <div class="modal-head">
          <h3>✨ Nouveau document Atelier</h3>
          <button class="icon-btn" data-close-v21>×</button>
        </div>
        <div class="modal-body" style="display:grid;grid-template-columns:1.15fr 1fr;gap:16px;">
          <div>
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;opacity:.7;margin-bottom:8px;">Préréglages Photo · Impression 300 ppp · Web · Social</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;max-height:330px;overflow:auto;">
              ${NEW_DOCUMENT_PRESETS.map((p, idx) => `
                <button type="button" class="btn ${idx === 0 ? 'btn-primary' : 'btn-ghost'}" data-doc-preset="${esc(p.id)}" style="text-align:left;padding:9px 10px;display:flex;flex-direction:column;gap:3px;height:auto;">
                  <strong style="font-size:12px;">${esc(p.label)}</strong>
                  <span style="font-size:11px;opacity:.75;">${p.width} × ${p.height} ${p.unit} · ${p.dpi} ppp · ${p.bitDepth}-bit</span>
                </button>
              `).join('')}
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            <label style="font-size:12px;">Nom du projet
              <input id="nd-name" class="input" type="text" value="Composition Sans titre" style="width:100%;margin-top:4px;" />
            </label>
            <div style="display:grid;grid-template-columns:1fr 1fr 92px;gap:8px;">
              <label style="font-size:12px;">Largeur
                <input id="nd-width" class="input" type="text" data-math-expr="true" value="1920" style="width:100%;margin-top:4px;" />
              </label>
              <label style="font-size:12px;">Hauteur
                <input id="nd-height" class="input" type="text" data-math-expr="true" value="1080" style="width:100%;margin-top:4px;" />
              </label>
              <label style="font-size:12px;">Unité
                <select id="nd-unit" class="select" style="width:100%;margin-top:4px;">
                  <option value="px">Pixels</option>
                  <option value="mm">mm</option>
                  <option value="cm">cm</option>
                  <option value="in">Pouces</option>
                </select>
              </label>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <button type="button" class="btn btn-ghost" id="nd-swap-orient" style="font-size:11px;">⇄ Basculer Portrait / Paysage</button>
              <span id="nd-px-readout" style="font-size:11px;opacity:.75;">= 1920 × 1080 px</span>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <label style="font-size:12px;">Résolution (PPP / DPI)
                <select id="nd-dpi" class="select" style="width:100%;margin-top:4px;">
                  <option value="72" selected>72 ppp (Écran / Web)</option>
                  <option value="150">150 ppp</option>
                  <option value="300">300 ppp (Impression Pro)</option>
                  <option value="600">600 ppp (Fine Art)</option>
                </select>
              </label>
              <label style="font-size:12px;">Profondeur couleur
                <select id="nd-bits" class="select" style="width:100%;margin-top:4px;">
                  <option value="8" selected>8 bits / canal</option>
                  <option value="16">16 bits / canal</option>
                  <option value="32">32 bits Float HDR</option>
                </select>
              </label>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
              <label style="font-size:12px;">Contenu d’arrière-plan
                <select id="nd-bg" class="select" style="width:100%;margin-top:4px;">
                  <option value="white">Blanc</option>
                  <option value="dark" selected>Noir studio (#121318)</option>
                  <option value="transparent">Transparent (Damier alpha)</option>
                  <option value="custom">Couleur personnalisée</option>
                </select>
              </label>
              <label style="font-size:12px;">Couleur de fond
                <input id="nd-bg-color" type="color" value="#121318" style="width:100%;height:34px;margin-top:4px;background:transparent;border:1px solid rgba(255,255,255,.15);border-radius:6px;" />
              </label>
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-ghost" data-close-v21>Annuler</button>
          <button class="btn btn-primary" id="nd-create-btn">Créer le document</button>
        </div>
      </div>
    `);

    const wEl = backdrop.querySelector('#nd-width');
    const hEl = backdrop.querySelector('#nd-height');
    const uEl = backdrop.querySelector('#nd-unit');
    const dpiEl = backdrop.querySelector('#nd-dpi');
    const bitsEl = backdrop.querySelector('#nd-bits');
    const readoutEl = backdrop.querySelector('#nd-px-readout');

    const computePxDims = () => {
        const dpi = Number(dpiEl.value) || 300;
        const unit = uEl.value;
        const rawW = evalNumericUnitExpression(wEl.value, { dpi, basePx: 1920, min: 0.1, max: 30000, fallback: 1920 });
        const rawH = evalNumericUnitExpression(hEl.value, { dpi, basePx: 1080, min: 0.1, max: 30000, fallback: 1080 });
        const pxW = Math.min(16384, convertDocumentUnitsToPixels(rawW, unit, dpi));
        const pxH = Math.min(16384, convertDocumentUnitsToPixels(rawH, unit, dpi));
        readoutEl.textContent = `= ${pxW} × ${pxH} px`;
        return { pxW, pxH, dpi };
    };

    [wEl, hEl, uEl, dpiEl].forEach((el) => el.addEventListener('input', computePxDims));

    backdrop.querySelector('#nd-swap-orient')?.addEventListener('click', () => {
        const tmp = wEl.value;
        wEl.value = hEl.value;
        hEl.value = tmp;
        computePxDims();
    });

    backdrop.querySelectorAll('[data-doc-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const p = NEW_DOCUMENT_PRESETS.find((x) => x.id === btn.dataset.docPreset);
            if (!p) return;
            backdrop.querySelectorAll('[data-doc-preset]').forEach((b) => {
                b.classList.remove('btn-primary');
                b.classList.add('btn-ghost');
            });
            btn.classList.remove('btn-ghost');
            btn.classList.add('btn-primary');
            wEl.value = String(p.width);
            hEl.value = String(p.height);
            uEl.value = p.unit;
            dpiEl.value = String(p.dpi);
            bitsEl.value = String(p.bitDepth);
            computePxDims();
        });
    });

    backdrop.querySelectorAll('[data-close-v21]').forEach((b) => b.addEventListener('click', closeActiveModal));
    backdrop.querySelector('#nd-create-btn')?.addEventListener('click', () => {
        const { pxW, pxH, dpi } = computePxDims();
        const bgMode = backdrop.querySelector('#nd-bg').value;
        const customHex = backdrop.querySelector('#nd-bg-color').value;
        const bgHex = bgMode === 'white'
            ? '#ffffff'
            : bgMode === 'dark'
                ? '#121318'
                : bgMode === 'custom'
                    ? customHex
                    : null;
        closeActiveModal();
        onCreateDocument?.({
            name: backdrop.querySelector('#nd-name').value.trim() || 'Sans titre',
            width: pxW,
            height: pxH,
            dpi,
            bitDepth: Number(bitsEl.value) || 8,
            backgroundHex: bgHex,
            transparent: bgMode === 'transparent',
        });
    });
}

// ============================================================================
// 2. TAILLE DE L'IMAGE (`Ctrl+Alt+I`) & ZONE DE TRAVAIL 9 ANCRES (`Ctrl+Alt+C`)
// ============================================================================

export function openImageAndCanvasSizeModal({
    docWidth = 1920,
    docHeight = 1080,
    initialMode = 'image-size', // 'image-size' | 'canvas-size'
    onResizeImage,
    onResizeCanvas,
    onTrimCanvas,
    onRevealAllCanvas,
}) {
    let activeTab = initialMode === 'canvas-size' ? 'canvas-size' : 'image-size';
    let selectedAnchor = 'mc';
    const aspect = docWidth / Math.max(1, docHeight);

    const anchors = [
        ['tl', '↖'], ['tc', '↑'], ['tr', '↗'],
        ['ml', '←'], ['mc', '•'], ['mr', '→'],
        ['bl', '↙'], ['bc', '↓'], ['br', '↘'],
    ];

    const backdrop = mountV21Modal(`
      <div class="modal-card" style="max-width:560px;width:92vw;">
        <div class="modal-head">
          <h3>📐 Taille de l’image & Zone de travail</h3>
          <button class="icon-btn" data-close-v21>×</button>
        </div>
        <div class="modal-body" style="display:flex;flex-direction:column;gap:14px;">
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn ${activeTab === 'image-size' ? 'btn-primary' : 'btn-ghost'}" data-sz-tab="image-size">Taille de l’image (Rééchantillonnage)</button>
            <button type="button" class="btn ${activeTab === 'canvas-size' ? 'btn-primary' : 'btn-ghost'}" data-sz-tab="canvas-size">Zone de travail (9 ancres & Trim)</button>
          </div>
          <div style="font-size:12px;opacity:.8;">Dimensions actuelles : <strong>${docWidth} × ${docHeight} px</strong> (accepte aussi les calculs ex. <code>1920/2</code> ou <code>50%</code>)</div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <label style="font-size:12px;">Largeur (px ou %)
              <input id="sz-w" class="input" type="text" value="${docWidth}" style="width:100%;margin-top:4px;" />
            </label>
            <label style="font-size:12px;">Hauteur (px ou %)
              <input id="sz-h" class="input" type="text" value="${docHeight}" style="width:100%;margin-top:4px;" />
            </label>
          </div>

          <div id="sz-panel-image" style="display:${activeTab === 'image-size' ? 'flex' : 'none'};flex-direction:column;gap:10px;">
            <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;">
              <input id="sz-lock-aspect" type="checkbox" checked /> 🔒 Conserver les proportions (${aspect.toFixed(3)})
            </label>
            <label style="font-size:12px;">Algorithme de rééchantillonnage
              <select id="sz-resample" class="select" style="width:100%;margin-top:4px;">
                <option value="bicubic-smooth" selected>Bicubique plus lisse (idéal agrandissement)</option>
                <option value="bicubic-sharp">Bicubique plus net (idéal réduction)</option>
                <option value="bilinear">Bilinéaire (rapide)</option>
                <option value="nearest">Au plus proche (contours nets / Pixel Art)</option>
              </select>
            </label>
          </div>

          <div id="sz-panel-canvas" style="display:${activeTab === 'canvas-size' ? 'flex' : 'none'};flex-direction:column;gap:12px;">
            <div style="display:flex;gap:18px;align-items:center;">
              <div>
                <div style="font-size:11px;opacity:.75;margin-bottom:6px;">Ancre d’extension (9 directions)</div>
                <div id="sz-anchor-grid" style="display:grid;grid-template-columns:repeat(3,34px);gap:4px;">
                  ${anchors.map(([id, sym]) => `
                    <button type="button" class="btn ${id === 'mc' ? 'btn-primary' : 'btn-ghost'}" data-anchor-id="${id}" style="width:34px;height:34px;padding:0;">${sym}</button>
                  `).join('')}
                </div>
              </div>
              <div style="flex:1;display:flex;flex-direction:column;gap:8px;">
                <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;">
                  <input id="sz-relative" type="checkbox" /> Mode Relatif (ajouter/retirer aux bords)
                </label>
                <label style="font-size:12px;">Couleur d’extension du canevas
                  <select id="sz-ext-bg" class="select" style="width:100%;margin-top:4px;">
                    <option value="transparent" selected>Transparent</option>
                    <option value="#ffffff">Blanc (#FFFFFF)</option>
                    <option value="#000000">Noir (#000000)</option>
                  </select>
                </label>
              </div>
            </div>
            <div style="display:flex;gap:8px;padding-top:6px;border-top:1px solid rgba(255,255,255,.08);">
              <button type="button" class="btn btn-ghost" id="sz-trim-btn" style="flex:1;">✂ Rogner les bords vides (Trim)</button>
              <button type="button" class="btn btn-ghost" id="sz-reveal-btn" style="flex:1;">⛶ Tout faire apparaître (Reveal All)</button>
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-ghost" data-close-v21>Annuler</button>
          <button class="btn btn-primary" id="sz-apply-btn">Appliquer</button>
        </div>
      </div>
    `);

    const wInput = backdrop.querySelector('#sz-w');
    const hInput = backdrop.querySelector('#sz-h');
    const lockAspect = backdrop.querySelector('#sz-lock-aspect');
    const relCheck = backdrop.querySelector('#sz-relative');

    backdrop.querySelectorAll('[data-sz-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            activeTab = btn.dataset.szTab;
            backdrop.querySelectorAll('[data-sz-tab]').forEach((b) => {
                b.classList.toggle('btn-primary', b.dataset.szTab === activeTab);
                b.classList.toggle('btn-ghost', b.dataset.szTab !== activeTab);
            });
            backdrop.querySelector('#sz-panel-image').style.display = activeTab === 'image-size' ? 'flex' : 'none';
            backdrop.querySelector('#sz-panel-canvas').style.display = activeTab === 'canvas-size' ? 'flex' : 'none';
        });
    });

    wInput.addEventListener('change', () => {
        const wVal = evalNumericUnitExpression(wInput.value, { basePx: docWidth, min: -16000, max: 16384, fallback: docWidth });
        if (activeTab === 'image-size' && lockAspect.checked && wVal > 0) {
            hInput.value = String(Math.max(1, Math.round(wVal / aspect)));
        }
    });
    hInput.addEventListener('change', () => {
        const hVal = evalNumericUnitExpression(hInput.value, { basePx: docHeight, min: -16000, max: 16384, fallback: docHeight });
        if (activeTab === 'image-size' && lockAspect.checked && hVal > 0) {
            wInput.value = String(Math.max(1, Math.round(hVal * aspect)));
        }
    });

    backdrop.querySelectorAll('[data-anchor-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
            selectedAnchor = btn.dataset.anchorId;
            backdrop.querySelectorAll('[data-anchor-id]').forEach((b) => {
                b.classList.toggle('btn-primary', b.dataset.anchorId === selectedAnchor);
                b.classList.toggle('btn-ghost', b.dataset.anchorId !== selectedAnchor);
            });
        });
    });

    backdrop.querySelector('#sz-trim-btn')?.addEventListener('click', () => {
        closeActiveModal();
        onTrimCanvas?.();
    });
    backdrop.querySelector('#sz-reveal-btn')?.addEventListener('click', () => {
        closeActiveModal();
        onRevealAllCanvas?.();
    });
    backdrop.querySelectorAll('[data-close-v21]').forEach((b) => b.addEventListener('click', closeActiveModal));

    backdrop.querySelector('#sz-apply-btn')?.addEventListener('click', () => {
        let targetW = Math.round(evalNumericUnitExpression(wInput.value, { basePx: docWidth, min: -16000, max: 16384, fallback: docWidth }));
        let targetH = Math.round(evalNumericUnitExpression(hInput.value, { basePx: docHeight, min: -16000, max: 16384, fallback: docHeight }));
        if (activeTab === 'canvas-size' && relCheck.checked) {
            targetW = Math.max(1, docWidth + targetW);
            targetH = Math.max(1, docHeight + targetH);
        } else {
            targetW = Math.max(1, targetW);
            targetH = Math.max(1, targetH);
        }
        closeActiveModal();
        if (activeTab === 'image-size') {
            const method = backdrop.querySelector('#sz-resample').value;
            onResizeImage?.({ width: targetW, height: targetH, method });
        } else {
            const extBg = backdrop.querySelector('#sz-ext-bg').value;
            onResizeCanvas?.({
                width: targetW,
                height: targetH,
                anchor: selectedAnchor,
                extensionColor: extBg === 'transparent' ? null : extBg,
            });
        }
    });
}

// ============================================================================
// 3. REVUE AVANT IMPORTATION & CARTES SD / CAMÉRAS (`DCIM`) (`Ctrl+Shift+I`)
// ============================================================================

export async function openPreImportReviewModal({
    platform,
    catalogPhotos = [],
    presets = [],
    onConfirmImport,
    showToast,
}) {
    const dcimVolumes = (await platform.detectRemovableDcimVolumes?.()) || [];
    let candidates = [];
    let filterMode = 'all';

    const backdrop = mountV21Modal(`
      <div class="modal-card" style="max-width:980px;width:95vw;max-height:88vh;display:flex;flex-direction:column;">
        <div class="modal-head">
          <h3>📥 Importer des photos & Cartes SD (Revue avant importation)</h3>
          <button class="icon-btn" data-close-v21>×</button>
        </div>
        <div class="modal-body" style="display:grid;grid-template-columns:250px 1fr 250px;gap:14px;overflow:hidden;min-height:420px;">
          <!-- Colonne 1 : Sources & Cartes SD DCIM -->
          <div style="display:flex;flex-direction:column;gap:8px;border-right:1px solid rgba(255,255,255,.08);padding-right:12px;overflow:auto;">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;opacity:.7;">1. Source d’importation</div>
            <button type="button" class="btn btn-primary" id="imp-pick-folder">📁 Choisir un dossier…</button>
            <button type="button" class="btn btn-ghost" id="imp-pick-files">🖼 Choisir des fichiers…</button>
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;opacity:.7;margin-top:10px;">Cartes SD & Appareils DCIM</div>
            <div id="imp-dcim-list" style="display:flex;flex-direction:column;gap:6px;">
              ${dcimVolumes.length
                  ? dcimVolumes.map((v) => `
                    <button type="button" class="btn btn-ghost" data-dcim-path="${esc(v.dcimPath)}" style="text-align:left;height:auto;padding:8px;">
                      <div style="font-weight:600;font-size:12px;">💳 ${esc(v.label)}</div>
                      <div style="font-size:11px;opacity:.75;">${esc(v.dcimPath)} · ~${v.photoCountEstimate} photos</div>
                    </button>
                  `).join('')
                  : `<div style="font-size:11px;opacity:.65;line-height:1.4;">Aucune carte SD / volume <code>DCIM</code> amovible détecté pour l’instant (Windows D:–Z:, macOS <code>/Volumes</code>, Ubuntu <code>/media</code>).</div>`
              }
            </div>
          </div>

          <!-- Colonne 2 : Grille d'aperçu avec cases à cocher & dédoublonnage -->
          <div style="display:flex;flex-direction:column;gap:8px;overflow:hidden;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
              <div style="display:flex;gap:4px;">
                <button type="button" class="btn btn-primary" data-imp-filter="all" style="font-size:11px;padding:4px 8px;">Toutes</button>
                <button type="button" class="btn btn-ghost" data-imp-filter="new" style="font-size:11px;padding:4px 8px;">Nouvelles</button>
                <button type="button" class="btn btn-ghost" data-imp-filter="raw" style="font-size:11px;padding:4px 8px;">RAW seuls</button>
                <button type="button" class="btn btn-ghost" data-imp-filter="jpeg" style="font-size:11px;padding:4px 8px;">JPEG/HEIC</button>
              </div>
              <div style="display:flex;gap:4px;">
                <button type="button" class="btn btn-ghost" id="imp-check-all" style="font-size:11px;padding:4px 8px;">Tout cocher</button>
                <button type="button" class="btn btn-ghost" id="imp-uncheck-all" style="font-size:11px;padding:4px 8px;">Tout décocher</button>
              </div>
            </div>
            <div id="imp-status-line" style="font-size:12px;opacity:.8;">Choisissez une carte SD ou un dossier pour prévisualiser les photos avant importation.</div>
            <div id="imp-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(122px,1fr));gap:8px;overflow:auto;flex:1;padding:4px;background:rgba(0,0,0,.25);border-radius:8px;"></div>
          </div>

          <!-- Colonne 3 : Transfert (Add/Copy/Move) + Métadonnées à l'import -->
          <div style="display:flex;flex-direction:column;gap:10px;border-left:1px solid rgba(255,255,255,.08);padding-left:12px;overflow:auto;">
            <div style="font-size:11px;font-weight:700;text-transform:uppercase;opacity:.7;">2. Mode de transfert</div>
            <select id="imp-transfer-mode" class="select">
              <option value="add" selected>Ajouter sur place (sans copier)</option>
              <option value="copy">Copier vers photothèque datée</option>
              <option value="move">Déplacer (vérifié par SHA-256)</option>
            </select>
            <label style="font-size:11px;">Organisation sous-dossiers (Copier / Déplacer)
              <select id="imp-subfolder-mode" class="select" style="width:100%;margin-top:4px;">
                <option value="yyyy/yyyy-mm-dd" selected>AAAA / AAAA-MM-JJ</option>
                <option value="yyyy-mm-dd">AAAA-MM-JJ</option>
                <option value="flat">À plat dans le dossier cible</option>
              </select>
            </label>
            <div style="display:flex;gap:6px;align-items:center;">
              <input id="imp-dest-root" class="input" type="text" placeholder="Dossier cible (Images par défaut)" style="flex:1;font-size:11px;" />
              <button type="button" class="btn btn-ghost" id="imp-pick-dest" title="Choisir le dossier de destination">…</button>
            </div>

            <div style="font-size:11px;font-weight:700;text-transform:uppercase;opacity:.7;margin-top:6px;">3. Appliquer dès l’import</div>
            <label style="font-size:11px;">Preset de développement
              <select id="imp-preset" class="select" style="width:100%;margin-top:4px;">
                <option value="">Aucun (Brut capteur)</option>
                ${presets.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}
              </select>
            </label>
            <label style="font-size:11px;">Copyright IPTC
              <input id="imp-copyright" class="input" type="text" placeholder="© Photographe" style="width:100%;margin-top:4px;" />
            </label>
            <label style="font-size:11px;">Mots-clés (séparés par virgule ou &gt;)
              <input id="imp-keywords" class="input" type="text" placeholder="Client > Mariage, Portrait" style="width:100%;margin-top:4px;" />
            </label>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-ghost" data-close-v21>Annuler</button>
          <button class="btn btn-primary" id="imp-confirm-btn" disabled>Importer la sélection (0)</button>
        </div>
      </div>
    `);

    const gridEl = backdrop.querySelector('#imp-grid');
    const statusEl = backdrop.querySelector('#imp-status-line');
    const confirmBtn = backdrop.querySelector('#imp-confirm-btn');

    const renderCandidates = () => {
        const visible = filterImportCandidates(candidates, filterMode);
        const checkedCount = candidates.filter((c) => c.checked).length;
        const dupCount = candidates.filter((c) => c.isDuplicate).length;
        statusEl.textContent = candidates.length
            ? `${candidates.length} fichiers trouvés · ${checkedCount} cochés pour import · ${dupCount} doublon(s) ignoré(s)`
            : 'Aucun fichier analysé pour le moment.';
        confirmBtn.disabled = checkedCount === 0;
        confirmBtn.textContent = `Importer la sélection (${checkedCount})`;

        gridEl.innerHTML = visible.slice(0, 300).map((c) => {
            const thumbSrc = platform.fileUrl ? platform.fileUrl(c.thumbPath || c.previewPath) : (c.thumbPath || '');
            return `
              <label data-imp-card="${esc(c.id)}" style="display:flex;flex-direction:column;gap:4px;padding:6px;border-radius:7px;border:1px solid ${c.checked ? 'rgba(99,102,241,.75)' : 'rgba(255,255,255,.08)'};background:${c.checked ? 'rgba(99,102,241,.12)' : 'rgba(255,255,255,.02)'};cursor:pointer;opacity:${c.isDuplicate && !c.checked ? '.5' : '1'};">
                <div style="position:relative;aspect-ratio:4/3;background:#090a0d;border-radius:5px;overflow:hidden;display:flex;align-items:center;justify-content:center;">
                  <img src="${esc(thumbSrc)}" alt="" loading="lazy" style="max-width:100%;max-height:100%;object-fit:cover;" />
                  <input type="checkbox" data-imp-check="${esc(c.id)}" ${c.checked ? 'checked' : ''} style="position:absolute;top:5px;left:5px;" />
                  <span style="position:absolute;bottom:4px;right:4px;font-size:9px;padding:1px 4px;border-radius:3px;background:rgba(0,0,0,.72);">${esc(c.format)}</span>
                </div>
                <div style="font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${esc(c.fileName)}">${esc(c.fileName)}</div>
                ${c.isDuplicate ? `<span style="font-size:9px;color:#fbbf24;">Déjà au catalogue</span>` : `<span style="font-size:9px;opacity:.6;">${esc(c.capturedDateIso)}</span>`}
              </label>
            `;
        }).join('');

        gridEl.querySelectorAll('[data-imp-check]').forEach((chk) => {
            chk.addEventListener('change', () => {
                const item = candidates.find((x) => x.id === chk.dataset.impCheck);
                if (item) item.checked = chk.checked;
                renderCandidates();
            });
        });
    };

    const scanSourcePaths = async (paths) => {
        if (!paths || !paths.length) return;
        statusEl.textContent = 'Analyse des aperçus et métadonnées EXIF en cours…';
        const res = await platform.scanPaths(paths, (prog) => {
            statusEl.textContent = `Lecture ${prog.done}/${prog.total} : ${prog.current}`;
        });
        candidates = prepareImportReviewCandidates(res?.photos || [], catalogPhotos);
        renderCandidates();
    };

    backdrop.querySelector('#imp-pick-folder')?.addEventListener('click', async () => {
        const folders = await platform.pickFolders();
        await scanSourcePaths(folders);
    });
    backdrop.querySelector('#imp-pick-files')?.addEventListener('click', async () => {
        const files = await platform.pickPhotoFiles();
        await scanSourcePaths(files);
    });
    backdrop.querySelectorAll('[data-dcim-path]').forEach((btn) => {
        btn.addEventListener('click', () => scanSourcePaths([btn.dataset.dcimPath]));
    });
    backdrop.querySelector('#imp-pick-dest')?.addEventListener('click', async () => {
        const dir = await platform.pickFolder?.('Choisir le dossier cible de votre photothèque');
        if (dir) backdrop.querySelector('#imp-dest-root').value = dir;
    });

    backdrop.querySelectorAll('[data-imp-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
            filterMode = btn.dataset.impFilter;
            backdrop.querySelectorAll('[data-imp-filter]').forEach((b) => {
                b.classList.toggle('btn-primary', b.dataset.impFilter === filterMode);
                b.classList.toggle('btn-ghost', b.dataset.impFilter !== filterMode);
            });
            renderCandidates();
        });
    });

    backdrop.querySelector('#imp-check-all')?.addEventListener('click', () => {
        filterImportCandidates(candidates, filterMode).forEach((c) => { c.checked = true; });
        renderCandidates();
    });
    backdrop.querySelector('#imp-uncheck-all')?.addEventListener('click', () => {
        filterImportCandidates(candidates, filterMode).forEach((c) => { c.checked = false; });
        renderCandidates();
    });

    backdrop.querySelectorAll('[data-close-v21]').forEach((b) => b.addEventListener('click', closeActiveModal));

    confirmBtn.addEventListener('click', async () => {
        const selected = candidates.filter((c) => c.checked);
        if (!selected.length) return;
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Importation en cours…';

        const transferMode = backdrop.querySelector('#imp-transfer-mode').value;
        const subfolderMode = backdrop.querySelector('#imp-subfolder-mode').value;
        const destRoot = backdrop.querySelector('#imp-dest-root').value.trim() || null;
        const presetId = backdrop.querySelector('#imp-preset').value || null;
        const copyright = backdrop.querySelector('#imp-copyright').value.trim();
        const rawKw = backdrop.querySelector('#imp-keywords').value.trim();

        let finalPhotos = selected;
        if (transferMode !== 'add' && platform.transferImportFiles) {
            // Dossier cible tapé à la main : confirmation native avant d'y écrire.
            if (destRoot && platform.ensurePathAccess && !(await platform.ensurePathAccess(destRoot, true))) {
                confirmBtn.disabled = false;
                confirmBtn.textContent = `Importer la sélection (${selected.length})`;
                showToast?.(`Accès refusé au dossier cible : ${destRoot}`);
                return;
            }
            const report = await platform.transferImportFiles({
                items: selected.map((c) => ({
                    sourcePath: c.filePath,
                    capturedDateIso: c.capturedDateIso,
                    renameTo: null,
                })),
                destRoot,
                mode: transferMode,
                subfolderMode,
            });
            if (report?.transferred?.length) {
                const finalPaths = report.transferred.map((t) => t.finalPath);
                const rescanned = await platform.scanPaths(finalPaths);
                if (rescanned?.photos?.length) finalPhotos = rescanned.photos;
            }
            if (report?.errors?.length) {
                showToast?.(`Attention transfert : ${report.errors[0]}`);
            }
        }

        const parsedKws = rawKw
            ? rawKw.split(',').flatMap((part) => expandHierarchicalKeywordPath(part).flatTags)
            : [];

        closeActiveModal();
        await onConfirmImport?.({
            photos: finalPhotos,
            presetId,
            copyright,
            keywords: [...new Set(parsedKws)],
            transferMode,
        });
    });
}

// ============================================================================
// 4. GALERIE DE FILTRES (19 EFFETS), GALERIE DE FLOUS & PUPPET / CYLINDER WARP
// ============================================================================

export function openFilterAndBlurGalleryModal({
    layerCanvas,
    selectionMask = null,
    foregroundHex = '#111827',
    backgroundHex = '#f9fafb',
    initialTab = 'filter', // 'filter' | 'blur' | 'warp'
    onApplyRgba,
}) {
    if (!layerCanvas) return;
    const srcW = layerCanvas.width;
    const srcH = layerCanvas.height;
    const srcCtx = layerCanvas.getContext('2d');
    const fullImageData = srcCtx.getImageData(0, 0, srcW, srcH);

    // Aperçu interactif rapide borné à 560 px de grand côté (et calcul pleine définition à l'application)
    const prevScale = Math.min(1, 560 / Math.max(srcW, srcH));
    const prevW = Math.max(16, Math.round(srcW * prevScale));
    const prevH = Math.max(16, Math.round(srcH * prevScale));
    const tmpC = document.createElement('canvas');
    tmpC.width = prevW;
    tmpC.height = prevH;
    tmpC.getContext('2d').drawImage(layerCanvas, 0, 0, prevW, prevH);
    const previewSrcData = tmpC.getContext('2d').getImageData(0, 0, prevW, prevH).data;

    let tab = initialTab;
    let selectedEffect = 'twirl';
    let blurMode = 'iris';
    let warpMode = 'puppet';
    let blurCenter = { x: 0.5, y: 0.5 };
    let puppetPins = [
        { srcX: prevW * 0.3, srcY: prevH * 0.3, dstX: prevW * 0.3, dstY: prevH * 0.3 },
        { srcX: prevW * 0.7, srcY: prevH * 0.7, dstX: prevW * 0.7, dstY: prevH * 0.7 },
    ];
    let draggingPinIdx = -1;

    const backdrop = mountV21Modal(`
      <div class="modal-card" style="max-width:940px;width:95vw;">
        <div class="modal-head">
          <h3>🎨 Galerie de Filtres, Flous Interactifs & Déformation par épingles</h3>
          <button class="icon-btn" data-close-v21>×</button>
        </div>
        <div class="modal-body" style="display:grid;grid-template-columns:1.25fr 1fr;gap:16px;align-items:start;">
          <div style="display:flex;flex-direction:column;gap:8px;align-items:center;background:#07080b;padding:12px;border-radius:10px;border:1px solid rgba(255,255,255,.08);">
            <canvas id="fg-preview-canvas" width="${prevW}" height="${prevH}" style="max-width:100%;max-height:430px;cursor:crosshair;border-radius:4px;"></canvas>
            <div id="fg-canvas-hint" style="font-size:11px;opacity:.7;">Aperçu temps réel (${prevW} × ${prevH} px) — Cliquez sur l’aperçu pour déplacer le centre ou poser des épingles.</div>
          </div>

          <div style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn ${tab === 'filter' ? 'btn-primary' : 'btn-ghost'}" data-fg-tab="filter">19 Filtres</button>
              <button type="button" class="btn ${tab === 'blur' ? 'btn-primary' : 'btn-ghost'}" data-fg-tab="blur">Galerie de Flous</button>
              <button type="button" class="btn ${tab === 'warp' ? 'btn-primary' : 'btn-ghost'}" data-fg-tab="warp">Puppet & Cylinder Warp</button>
            </div>

            <!-- Onglet 1 : 19 Filtres -->
            <div id="fg-pane-filter" style="display:${tab === 'filter' ? 'flex' : 'none'};flex-direction:column;gap:10px;">
              <div style="max-height:220px;overflow:auto;display:grid;grid-template-columns:1fr 1fr;gap:5px;">
                ${FILTER_GALLERY_CATALOG.map((f) => `
                  <button type="button" class="btn ${f.id === selectedEffect ? 'btn-primary' : 'btn-ghost'}" data-fg-eff="${esc(f.id)}" style="text-align:left;font-size:11px;padding:6px 8px;height:auto;">
                    <span style="opacity:.65;font-size:9px;display:block;">${esc(f.category)}</span>
                    ${esc(f.label)}
                  </button>
                `).join('')}
              </div>
              <label style="font-size:12px;">Intensité / Amplitude : <strong id="fg-amt-val">55</strong>
                <input id="fg-amount" type="range" min="1" max="100" value="55" style="width:100%;" />
              </label>
              <label style="font-size:12px;">Échelle / Fréquence : <strong id="fg-scl-val">50</strong>
                <input id="fg-scale" type="range" min="5" max="100" value="50" style="width:100%;" />
              </label>
            </div>

            <!-- Onglet 2 : Galerie de Flous -->
            <div id="fg-pane-blur" style="display:${tab === 'blur' ? 'flex' : 'none'};flex-direction:column;gap:10px;">
              <label style="font-size:12px;">Type de flou optique sur canevas
                <select id="bg-mode" class="select" style="width:100%;margin-top:4px;">
                  <option value="iris" selected>Flou d’iris (Iris Blur elliptique)</option>
                  <option value="tilt-shift">Bascule / Décentrement (Tilt-Shift maquette)</option>
                  <option value="field">Flou de profondeur de champ (Field Blur)</option>
                  <option value="spin">Flou de rotation radial (Spin Blur)</option>
                </select>
              </label>
              <label style="font-size:12px;">Rayon de flou (px) : <strong id="bg-px-val">12</strong>
                <input id="bg-blur-px" type="range" min="1" max="28" value="12" style="width:100%;" />
              </label>
              <label style="font-size:12px;">Zone nette interne / Progressivité : <strong id="bg-fth-val">55 %</strong>
                <input id="bg-feather" type="range" min="10" max="90" value="55" style="width:100%;" />
              </label>
              <label style="font-size:12px;">Angle / Rotation (°) : <strong id="bg-ang-val">18°</strong>
                <input id="bg-angle" type="range" min="-90" max="90" value="18" style="width:100%;" />
              </label>
            </div>

            <!-- Onglet 3 : déformation par épingles & Cylinder Warp -->
            <div id="fg-pane-warp" style="display:${tab === 'warp' ? 'flex' : 'none'};flex-direction:column;gap:10px;">
              <label style="font-size:12px;">Mode de déformation géométrique
                <select id="wp-mode" class="select" style="width:100%;margin-top:4px;">
                  <option value="puppet" selected>Déformation par épingles</option>
                  <option value="cylinder">Déformation cylindrique 5 contrôles (Packaging / Bouteille)</option>
                </select>
              </label>
              <div id="wp-puppet-controls" style="display:flex;flex-direction:column;gap:8px;">
                <div style="font-size:11px;opacity:.82;line-height:1.45;">Cliquez sur l’aperçu pour poser une nouvelle épingle d’articulation jaune, ou glissez une épingle existante pour déformer le sujet tout en gardant les autres épingles verrouillées !</div>
                <button type="button" class="btn btn-ghost" id="wp-reset-pins">↺ Réinitialiser les épingles</button>
              </div>
              <div id="wp-cyl-controls" style="display:none;flex-direction:column;gap:8px;">
                <label style="font-size:12px;">Courbure du cylindre
                  <input id="wp-cyl-curv" type="range" min="5" max="95" value="42" style="width:100%;" />
                </label>
                <label style="font-size:12px;">Arc vertical (Perspective haut/bas)
                  <input id="wp-cyl-arc" type="range" min="-50" max="50" value="14" style="width:100%;" />
                </label>
                <label style="font-size:12px;">Pincement latéral & Ombrage 3D
                  <input id="wp-cyl-shade" type="range" min="0" max="60" value="18" style="width:100%;" />
                </label>
              </div>
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-ghost" data-close-v21>Annuler</button>
          <button class="btn btn-primary" id="fg-apply-btn">Appliquer au calque</button>
        </div>
      </div>
    `);

    const prevCanvas = backdrop.querySelector('#fg-preview-canvas');
    const prevCtx = prevCanvas.getContext('2d');

    const renderLivePreview = () => {
        let rgbaOut;
        if (tab === 'filter') {
            const amount = Number(backdrop.querySelector('#fg-amount').value);
            const scale = Number(backdrop.querySelector('#fg-scale').value);
            backdrop.querySelector('#fg-amt-val').textContent = String(amount);
            backdrop.querySelector('#fg-scl-val').textContent = String(scale);
            rgbaOut = applyFilterGalleryEffectRgba(previewSrcData, prevW, prevH, selectedEffect, {
                amount,
                scale,
                foregroundHex,
                backgroundHex,
                flareX: blurCenter.x,
                flareY: blurCenter.y,
            });
        } else if (tab === 'blur') {
            blurMode = backdrop.querySelector('#bg-mode').value;
            const blurPx = Number(backdrop.querySelector('#bg-blur-px').value);
            const feather = Number(backdrop.querySelector('#bg-feather').value) / 100;
            const angle = Number(backdrop.querySelector('#bg-angle').value);
            backdrop.querySelector('#bg-px-val').textContent = `${blurPx} px`;
            backdrop.querySelector('#bg-fth-val').textContent = `${Math.round(feather * 100)} %`;
            backdrop.querySelector('#bg-ang-val').textContent = `${angle}°`;
            rgbaOut = applyBlurGalleryRgba(previewSrcData, prevW, prevH, {
                mode: blurMode,
                blurPx: Math.max(1, Math.round(blurPx * prevScale)),
                centerX: blurCenter.x,
                centerY: blurCenter.y,
                innerFeather: feather,
                angleDeg: angle,
                spinDeg: Math.abs(angle) || 18,
            });
        } else {
            warpMode = backdrop.querySelector('#wp-mode').value;
            backdrop.querySelector('#wp-puppet-controls').style.display = warpMode === 'puppet' ? 'flex' : 'none';
            backdrop.querySelector('#wp-cyl-controls').style.display = warpMode === 'cylinder' ? 'flex' : 'none';
            if (warpMode === 'puppet') {
                rgbaOut = applyPinWarpRgba(previewSrcData, prevW, prevH, puppetPins);
            } else {
                rgbaOut = applyCylinderWarpRgba(previewSrcData, prevW, prevH, {
                    curvature: Number(backdrop.querySelector('#wp-cyl-curv').value) / 100,
                    verticalArc: Number(backdrop.querySelector('#wp-cyl-arc').value) / 100,
                    shading: Number(backdrop.querySelector('#wp-cyl-shade').value) / 100,
                });
            }
        }

        prevCtx.putImageData(new ImageData(rgbaOut, prevW, prevH), 0, 0);

        // Dessiner les poignées visuelles d'iris ou les épingles de déformation sur l'aperçu
        if (tab === 'blur') {
            prevCtx.save();
            prevCtx.strokeStyle = '#38bdf8';
            prevCtx.lineWidth = 1.5;
            prevCtx.beginPath();
            prevCtx.arc(blurCenter.x * prevW, blurCenter.y * prevH, Math.min(prevW, prevH) * 0.28, 0, Math.PI * 2);
            prevCtx.stroke();
            prevCtx.fillStyle = '#ffffff';
            prevCtx.beginPath();
            prevCtx.arc(blurCenter.x * prevW, blurCenter.y * prevH, 5, 0, Math.PI * 2);
            prevCtx.fill();
            prevCtx.restore();
        } else if (tab === 'warp' && warpMode === 'puppet') {
            prevCtx.save();
            for (const pin of puppetPins) {
                prevCtx.fillStyle = '#facc15';
                prevCtx.strokeStyle = '#111827';
                prevCtx.lineWidth = 2;
                prevCtx.beginPath();
                prevCtx.arc(pin.dstX, pin.dstY, 6, 0, Math.PI * 2);
                prevCtx.fill();
                prevCtx.stroke();
            }
            prevCtx.restore();
        }
    };

    const getCanvasPt = (e) => {
        const rect = prevCanvas.getBoundingClientRect();
        return {
            x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * prevW,
            y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * prevH,
        };
    };

    prevCanvas.addEventListener('pointerdown', (e) => {
        const pt = getCanvasPt(e);
        if (tab === 'warp' && warpMode === 'puppet') {
            const hit = puppetPins.findIndex((p) => Math.hypot(p.dstX - pt.x, p.dstY - pt.y) < 12);
            if (hit >= 0) {
                draggingPinIdx = hit;
            } else {
                puppetPins.push({ srcX: pt.x, srcY: pt.y, dstX: pt.x, dstY: pt.y });
                draggingPinIdx = puppetPins.length - 1;
            }
            renderLivePreview();
        } else {
            blurCenter = { x: Math.max(0, Math.min(1, pt.x / prevW)), y: Math.max(0, Math.min(1, pt.y / prevH)) };
            draggingPinIdx = 999;
            renderLivePreview();
        }
    });
    prevCanvas.addEventListener('pointermove', (e) => {
        if (draggingPinIdx < 0) return;
        const pt = getCanvasPt(e);
        if (tab === 'warp' && warpMode === 'puppet' && puppetPins[draggingPinIdx]) {
            puppetPins[draggingPinIdx].dstX = pt.x;
            puppetPins[draggingPinIdx].dstY = pt.y;
            renderLivePreview();
        } else if (draggingPinIdx === 999) {
            blurCenter = { x: Math.max(0, Math.min(1, pt.x / prevW)), y: Math.max(0, Math.min(1, pt.y / prevH)) };
            renderLivePreview();
        }
    });
    window.addEventListener('pointerup', () => { draggingPinIdx = -1; }, { passive: true });

    backdrop.querySelectorAll('[data-fg-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            tab = btn.dataset.fgTab;
            backdrop.querySelectorAll('[data-fg-tab]').forEach((b) => {
                b.classList.toggle('btn-primary', b.dataset.fgTab === tab);
                b.classList.toggle('btn-ghost', b.dataset.fgTab !== tab);
            });
            backdrop.querySelector('#fg-pane-filter').style.display = tab === 'filter' ? 'flex' : 'none';
            backdrop.querySelector('#fg-pane-blur').style.display = tab === 'blur' ? 'flex' : 'none';
            backdrop.querySelector('#fg-pane-warp').style.display = tab === 'warp' ? 'flex' : 'none';
            renderLivePreview();
        });
    });

    backdrop.querySelectorAll('[data-fg-eff]').forEach((btn) => {
        btn.addEventListener('click', () => {
            selectedEffect = btn.dataset.fgEff;
            backdrop.querySelectorAll('[data-fg-eff]').forEach((b) => {
                b.classList.toggle('btn-primary', b.dataset.fgEff === selectedEffect);
                b.classList.toggle('btn-ghost', b.dataset.fgEff !== selectedEffect);
            });
            renderLivePreview();
        });
    });

    backdrop.querySelector('#wp-reset-pins')?.addEventListener('click', () => {
        puppetPins = [
            { srcX: prevW * 0.3, srcY: prevH * 0.3, dstX: prevW * 0.3, dstY: prevH * 0.3 },
            { srcX: prevW * 0.7, srcY: prevH * 0.7, dstX: prevW * 0.7, dstY: prevH * 0.7 },
        ];
        renderLivePreview();
    });

    backdrop.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', renderLivePreview));
    backdrop.querySelectorAll('[data-close-v21]').forEach((b) => b.addEventListener('click', () => {
        cancelActiveStudioWorkerTasks();
        closeActiveModal();
    }));

    const applyBtn = backdrop.querySelector('#fg-apply-btn');
    applyBtn?.addEventListener('click', async () => {
        if (applyBtn.disabled) return;
        applyBtn.disabled = true;
        const origText = applyBtn.textContent;

        let op = 'filter-gallery';
        let historyLabel = 'Galerie de filtres';
        const srcCopy = new Uint8ClampedArray(fullImageData.data);
        const transfer = [srcCopy.buffer];
        const payload = {
            rgbaBuffer: srcCopy.buffer,
            width: srcW,
            height: srcH,
        };

        if (tab === 'filter') {
            const amount = Number(backdrop.querySelector('#fg-amount').value);
            const scale = Number(backdrop.querySelector('#fg-scale').value);
            op = 'filter-gallery';
            payload.effectId = selectedEffect;
            payload.params = {
                amount,
                scale,
                foregroundHex,
                backgroundHex,
                flareX: blurCenter.x,
                flareY: blurCenter.y,
            };
            if (selectionMask) {
                const mCopy = new Uint8Array(selectionMask);
                payload.maskBuffer = mCopy.buffer;
                transfer.push(mCopy.buffer);
            }
            historyLabel = `Filtre : ${selectedEffect}`;
        } else if (tab === 'blur') {
            const blurPx = Number(backdrop.querySelector('#bg-blur-px').value);
            const feather = Number(backdrop.querySelector('#bg-feather').value) / 100;
            const angle = Number(backdrop.querySelector('#bg-angle').value);
            op = 'blur-gallery';
            payload.params = {
                mode: blurMode,
                blurPx,
                centerX: blurCenter.x,
                centerY: blurCenter.y,
                innerFeather: feather,
                angleDeg: angle,
                spinDeg: Math.abs(angle) || 18,
            };
            historyLabel = `Flou : ${blurMode}`;
        } else if (warpMode === 'puppet') {
            const invScale = 1 / prevScale;
            op = 'puppet-warp';
            payload.pins = puppetPins.map((p) => ({
                srcX: p.srcX * invScale,
                srcY: p.srcY * invScale,
                dstX: p.dstX * invScale,
                dstY: p.dstY * invScale,
            }));
            historyLabel = 'Déformation par épingles';
        } else {
            op = 'cylinder-warp';
            payload.params = {
                curvature: Number(backdrop.querySelector('#wp-cyl-curv').value) / 100,
                verticalArc: Number(backdrop.querySelector('#wp-cyl-arc').value) / 100,
                shading: Number(backdrop.querySelector('#wp-cyl-shade').value) / 100,
            };
            historyLabel = 'Déformation cylindrique';
        }

        try {
            const workerRes = await runStudioWorkerTask(op, payload, {
                transfer,
                onProgress: (pct) => {
                    applyBtn.textContent = `Calcul Worker… ${Math.round(pct)} %`;
                },
            });
            const fullOut = new Uint8ClampedArray(workerRes.rgbaBuffer);
            closeActiveModal();
            onApplyRgba?.(fullOut, historyLabel);
        } catch (err) {
            if (err?.name !== 'AbortError') {
                applyBtn.disabled = false;
                applyBtn.textContent = origText;
            }
        }
    });

    renderLivePreview();
}

// ============================================================================
// 5. BOÎTE `ÉDITION > REMPLIR… (Shift+F5)`
// ============================================================================

export function openEditFillModal({ onCommitFill }) {
    const backdrop = mountV21Modal(`
      <div class="modal-card" style="max-width:440px;width:92vw;">
        <div class="modal-head">
          <h3>🪣 Remplir (Shift+F5)</h3>
          <button class="icon-btn" data-close-v21>×</button>
        </div>
        <div class="modal-body" style="display:flex;flex-direction:column;gap:12px;">
          <label style="font-size:12px;">Contenu
            <select id="ef-contents" class="select" style="width:100%;margin-top:4px;">
              <option value="foreground" selected>Couleur de premier plan</option>
              <option value="background">Couleur d’arrière-plan</option>
              <option value="content-aware">Contenu pris en compte (Inpaint PatchMatch)</option>
              <option value="gray50">50 % de gris (Dodge & Burn neutre)</option>
              <option value="black">Noir</option>
              <option value="white">Blanc</option>
              <option value="pattern">Motif bicolore</option>
            </select>
          </label>
          <label style="font-size:12px;">Opacité (%)
            <input id="ef-opacity" class="input" type="number" min="1" max="100" value="100" style="width:100%;margin-top:4px;" />
          </label>
          <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;">
            <input id="ef-preserve-alpha" type="checkbox" /> Préserver les zones transparentes du calque
          </label>
        </div>
        <div class="modal-foot">
          <button class="btn btn-ghost" data-close-v21>Annuler</button>
          <button class="btn btn-primary" id="ef-ok">Remplir</button>
        </div>
      </div>
    `);

    backdrop.querySelectorAll('[data-close-v21]').forEach((b) => b.addEventListener('click', closeActiveModal));
    backdrop.querySelector('#ef-ok')?.addEventListener('click', () => {
        const contents = backdrop.querySelector('#ef-contents').value;
        const opacity = Number(backdrop.querySelector('#ef-opacity').value) || 100;
        const preserveTransparency = backdrop.querySelector('#ef-preserve-alpha').checked;
        closeActiveModal();
        onCommitFill?.({ contents, opacity, preserveTransparency });
    });
}

// ============================================================================
// 6. CONSTRUCTEUR DE SMART ALBUMS & MOTS-CLÉS HIÉRARCHIQUES + PEINTRE DE GRILLE
// ============================================================================

export function openSmartAlbumsAndKeywordsModal({
    customSmartAlbums = [],
    hierarchicalPaths = [],
    gridPainter = { enabled: false, mode: 'keywords', keywordPath: 'Nature > Paysage', rating: 5, flag: 1, colorLabel: 'green' },
    initialTab = 'smart', // 'smart' | 'keywords'
    onSaveSmartAlbum,
    onUpdateKeywordsAndPainter,
}) {
    let tab = initialTab;
    const tree = buildHierarchicalKeywordsTree(hierarchicalPaths);

    const renderTreeHtml = (nodes, depth = 0) => nodes.map((n) => `
      <div style="padding-left:${depth * 14}px;font-size:12px;padding-top:3px;">
        <span>🏷 <strong>${esc(n.label)}</strong> <code style="opacity:.6;font-size:10px;">${esc(n.lrSubject)}</code></span>
        ${n.children?.length ? renderTreeHtml(n.children, depth + 1) : ''}
      </div>
    `).join('');

    const backdrop = mountV21Modal(`
      <div class="modal-card" style="max-width:680px;width:94vw;">
        <div class="modal-head">
          <h3>🗂 Albums Intelligents & Mots-clés Hiérarchiques</h3>
          <button class="icon-btn" data-close-v21>×</button>
        </div>
        <div class="modal-body" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn ${tab === 'smart' ? 'btn-primary' : 'btn-ghost'}" data-sk-tab="smart">Constructeur de Smart Album</button>
            <button type="button" class="btn ${tab === 'keywords' ? 'btn-primary' : 'btn-ghost'}" data-sk-tab="keywords">Mots-clés Hiérarchiques & Peintre</button>
          </div>

          <!-- Constructeur Smart Album -->
          <div id="sk-pane-smart" style="display:${tab === 'smart' ? 'flex' : 'none'};flex-direction:column;gap:10px;">
            <div style="display:grid;grid-template-columns:1fr 190px;gap:8px;">
              <label style="font-size:12px;">Nom de l’Album Intelligent
                <input id="sa-name" class="input" type="text" value="Sélection ISO élevé 4★+" style="width:100%;margin-top:4px;" />
              </label>
              <label style="font-size:12px;">Correspondance
                <select id="sa-match" class="select" style="width:100%;margin-top:4px;">
                  <option value="all" selected>Toutes les règles (ET)</option>
                  <option value="any">Au moins une règle (OU)</option>
                </select>
              </label>
            </div>
            <div id="sa-rules" style="display:flex;flex-direction:column;gap:6px;">
              <div class="sa-rule-row" style="display:grid;grid-template-columns:1fr 130px 1fr;gap:6px;">
                <select class="select sa-field">
                  <option value="rating" selected>Note (★)</option>
                  <option value="iso">Sensibilité ISO</option>
                  <option value="focalLength">Focale (mm)</option>
                  <option value="flag">Drapeau (pick/reject)</option>
                  <option value="format">Format (DNG/CR3/JPEG)</option>
                  <option value="cameraModel">Boîtier Caméra</option>
                  <option value="keywords">Mot-clé</option>
                </select>
                <select class="select sa-op">
                  <option value="gte" selected>≥ (Supérieur ou égal)</option>
                  <option value="lte">≤ (Inférieur ou égal)</option>
                  <option value="eq">= (Égal)</option>
                  <option value="contains">Contient</option>
                </select>
                <input class="input sa-val" type="text" value="4" />
              </div>
              <div class="sa-rule-row" style="display:grid;grid-template-columns:1fr 130px 1fr;gap:6px;">
                <select class="select sa-field">
                  <option value="rating">Note (★)</option>
                  <option value="iso" selected>Sensibilité ISO</option>
                  <option value="focalLength">Focale (mm)</option>
                  <option value="flag">Drapeau (pick/reject)</option>
                  <option value="format">Format (DNG/CR3/JPEG)</option>
                  <option value="cameraModel">Boîtier Caméra</option>
                  <option value="keywords">Mot-clé</option>
                </select>
                <select class="select sa-op">
                  <option value="gte" selected>≥ (Supérieur ou égal)</option>
                  <option value="lte">≤ (Inférieur ou égal)</option>
                  <option value="eq">= (Égal)</option>
                  <option value="contains">Contient</option>
                </select>
                <input class="input sa-val" type="text" value="800" />
              </div>
            </div>
            ${customSmartAlbums.length ? `<div style="font-size:11px;opacity:.75;">Albums intelligents enregistrés : ${customSmartAlbums.map((a) => esc(a.name)).join(' · ')}</div>` : ''}
            <button type="button" class="btn btn-primary" id="sa-create-btn" style="align-self:flex-end;">+ Enregistrer ce Smart Album</button>
          </div>

          <!-- Mots-clés Hiérarchiques & Peintre -->
          <div id="sk-pane-keywords" style="display:${tab === 'keywords' ? 'flex' : 'none'};flex-direction:column;gap:10px;">
            <label style="font-size:12px;">Ajouter une hiérarchie de mots-clés (exportée en <code>dc:subject</code> + <code>lr:hierarchicalSubject</code>)
              <div style="display:flex;gap:6px;margin-top:4px;">
                <input id="hk-input" class="input" type="text" placeholder="Ex. Lieu > Europe > France > Lyon" style="flex:1;" />
                <button type="button" class="btn btn-ghost" id="hk-add-btn">+ Ajouter</button>
              </div>
            </label>
            <div id="hk-tree-box" style="max-height:150px;overflow:auto;padding:8px;background:rgba(0,0,0,.25);border-radius:6px;">
              ${tree.length ? renderTreeHtml(tree) : `<div style="font-size:11px;opacity:.65;">Exemple : <code>Événement &gt; Mariage</code>, <code>Nature &gt; Astrophotographie</code></div>`}
            </div>
            <div style="padding-top:8px;border-top:1px solid rgba(255,255,255,.08);display:flex;flex-direction:column;gap:8px;">
              <label style="display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;cursor:pointer;">
                <input id="gp-enabled" type="checkbox" ${gridPainter.enabled ? 'checked' : ''} /> 🎨 Activer l’outil Peintre de Grille (Spray Painter au clic sur les vignettes)
              </label>
              <div style="display:grid;grid-template-columns:160px 1fr;gap:8px;">
                <select id="gp-mode" class="select">
                  <option value="keywords" ${gridPainter.mode === 'keywords' ? 'selected' : ''}>Peindre Mots-clés</option>
                  <option value="rating" ${gridPainter.mode === 'rating' ? 'selected' : ''}>Peindre Note 5★</option>
                  <option value="flag" ${gridPainter.mode === 'flag' ? 'selected' : ''}>Peindre Drapeau Pick</option>
                  <option value="color" ${gridPainter.mode === 'color' ? 'selected' : ''}>Peindre Pastille Verte</option>
                </select>
                <input id="gp-kw-val" class="input" type="text" value="${esc(gridPainter.keywordPath || 'Nature > Paysage')}" placeholder="Chemin mot-clé à peindre" />
              </div>
            </div>
            <button type="button" class="btn btn-primary" id="hk-save-btn" style="align-self:flex-end;">Appliquer Mots-clés & Peintre</button>
          </div>
        </div>
      </div>
    `);

    const localPaths = [...hierarchicalPaths];
    backdrop.querySelectorAll('[data-sk-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
            tab = btn.dataset.skTab;
            backdrop.querySelectorAll('[data-sk-tab]').forEach((b) => {
                b.classList.toggle('btn-primary', b.dataset.skTab === tab);
                b.classList.toggle('btn-ghost', b.dataset.skTab !== tab);
            });
            backdrop.querySelector('#sk-pane-smart').style.display = tab === 'smart' ? 'flex' : 'none';
            backdrop.querySelector('#sk-pane-keywords').style.display = tab === 'keywords' ? 'flex' : 'none';
        });
    });

    backdrop.querySelector('#hk-add-btn')?.addEventListener('click', () => {
        const val = backdrop.querySelector('#hk-input').value.trim();
        if (!val) return;
        localPaths.push(val);
        backdrop.querySelector('#hk-input').value = '';
        const nextTree = buildHierarchicalKeywordsTree(localPaths);
        backdrop.querySelector('#hk-tree-box').innerHTML = renderTreeHtml(nextTree);
    });

    backdrop.querySelector('#sa-create-btn')?.addEventListener('click', () => {
        const name = backdrop.querySelector('#sa-name').value.trim() || 'Smart Album';
        const match = backdrop.querySelector('#sa-match').value;
        const rules = [...backdrop.querySelectorAll('.sa-rule-row')].map((row) => ({
            field: row.querySelector('.sa-field').value,
            op: row.querySelector('.sa-op').value,
            value: row.querySelector('.sa-val').value.trim(),
        })).filter((r) => r.value !== '');
        closeActiveModal();
        onSaveSmartAlbum?.({
            id: `smart-custom-${Date.now()}`,
            name,
            match,
            rules,
        });
    });

    backdrop.querySelector('#hk-save-btn')?.addEventListener('click', () => {
        const nextPainter = {
            enabled: backdrop.querySelector('#gp-enabled').checked,
            mode: backdrop.querySelector('#gp-mode').value,
            keywordPath: backdrop.querySelector('#gp-kw-val').value.trim() || 'Nature > Paysage',
            rating: 5,
            flag: 1,
            colorLabel: 'green',
        };
        closeActiveModal();
        onUpdateKeywordsAndPainter?.({
            hierarchicalPaths: localPaths,
            gridPainter: nextPainter,
        });
    });

    backdrop.querySelectorAll('[data-close-v21]').forEach((b) => b.addEventListener('click', closeActiveModal));
}

// ============================================================================
// 7. TYPOGRAPHIE `WARP TEXT`, `AREA TYPE` & OPENTYPE (`ss01–ss20`)
// ============================================================================

export function openTypeWarpAndOpenTypeModal({ textLayer = {}, onApplyTypeConfig }) {
    const curWarp = textLayer.warpStyle || 'none';
    const curBend = Number(textLayer.warpBend ?? 45);
    const curBoxMode = textLayer.areaShape || 'point';
    const curSets = Array.isArray(textLayer.stylisticSets) ? textLayer.stylisticSets : [];

    const backdrop = mountV21Modal(`
      <div class="modal-card" style="max-width:560px;width:92vw;">
        <div class="modal-head">
          <h3>🔤 Texte Captif (Area Type), Déformation Live & OpenType</h3>
          <button class="icon-btn" data-close-v21>×</button>
        </div>
        <div class="modal-body" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <label style="font-size:12px;">Conteneur de texte (Area Type)
              <select id="tw-area" class="select" style="width:100%;margin-top:4px;">
                <option value="point" ${curBoxMode === 'point' ? 'selected' : ''}>Texte libre (Point Type)</option>
                <option value="rect" ${curBoxMode === 'rect' ? 'selected' : ''}>Bloc rectangulaire captif</option>
                <option value="ellipse" ${curBoxMode === 'ellipse' ? 'selected' : ''}>Texte captif dans une Ellipse</option>
                <option value="diamond" ${curBoxMode === 'diamond' ? 'selected' : ''}>Texte captif dans un Losange</option>
              </select>
            </label>
            <label style="font-size:12px;">Déformation éditable (Warp Text)
              <select id="tw-style" class="select" style="width:100%;margin-top:4px;">
                <option value="none" ${curWarp === 'none' ? 'selected' : ''}>Aucune</option>
                <option value="arc" ${curWarp === 'arc' ? 'selected' : ''}>Arc</option>
                <option value="arch" ${curWarp === 'arch' ? 'selected' : ''}>Arche</option>
                <option value="bulge" ${curWarp === 'bulge' ? 'selected' : ''}>Renflement (Bulge)</option>
                <option value="flag" ${curWarp === 'flag' ? 'selected' : ''}>Drapeau (Flag)</option>
                <option value="wave" ${curWarp === 'wave' ? 'selected' : ''}>Onde (Wave)</option>
                <option value="fish" ${curWarp === 'fish' ? 'selected' : ''}>Poisson (Fish)</option>
                <option value="rise" ${curWarp === 'rise' ? 'selected' : ''}>Montée (Rise)</option>
                <option value="inflate" ${curWarp === 'inflate' ? 'selected' : ''}>Gonflement (Inflate)</option>
              </select>
            </label>
          </div>
          <label style="font-size:12px;">Inflexion Warp (-100 % à +100 %)
            <input id="tw-bend" type="range" min="-100" max="100" value="${curBend}" style="width:100%;" />
          </label>
          <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12px;">
            <label><input id="tw-liga" type="checkbox" ${textLayer.otLigatures !== false ? 'checked' : ''} /> Ligatures (liga)</label>
            <label><input id="tw-smcp" type="checkbox" ${textLayer.otSmallCaps ? 'checked' : ''} /> Petites capitales (smcp)</label>
            <label><input id="tw-tnum" type="checkbox" ${textLayer.otTabularNums ? 'checked' : ''} /> Chiffres tabulaires (tnum)</label>
            <label><input id="tw-swsh" type="checkbox" ${textLayer.otSwash ? 'checked' : ''} /> Ornementales (swsh)</label>
          </div>
          <div>
            <div style="font-size:11px;opacity:.75;margin-bottom:4px;">Jeux stylistiques OpenType (<code>ss01</code> – <code>ss20</code>)</div>
            <div style="display:grid;grid-template-columns:repeat(10,1fr);gap:4px;">
              ${Array.from({ length: 20 }, (_, i) => {
                  const code = i + 1;
                  const label = `ss${String(code).padStart(2, '0')}`;
                  const active = curSets.includes(code);
                  return `<label style="font-size:10px;display:flex;align-items:center;gap:2px;cursor:pointer;"><input type="checkbox" data-ss-num="${code}" ${active ? 'checked' : ''} />${label}</label>`;
              }).join('')}
            </div>
          </div>
        </div>
        <div class="modal-foot">
          <button class="btn btn-ghost" data-close-v21>Annuler</button>
          <button class="btn btn-primary" id="tw-ok">Appliquer au calque texte</button>
        </div>
      </div>
    `);

    backdrop.querySelectorAll('[data-close-v21]').forEach((b) => b.addEventListener('click', closeActiveModal));
    backdrop.querySelector('#tw-ok')?.addEventListener('click', () => {
        const sets = [...backdrop.querySelectorAll('[data-ss-num]:checked')].map((el) => Number(el.dataset.ssNum));
        closeActiveModal();
        onApplyTypeConfig?.({
            areaShape: backdrop.querySelector('#tw-area').value,
            warpStyle: backdrop.querySelector('#tw-style').value,
            warpBend: Number(backdrop.querySelector('#tw-bend').value) || 0,
            otLigatures: backdrop.querySelector('#tw-liga').checked,
            otSmallCaps: backdrop.querySelector('#tw-smcp').checked,
            otTabularNums: backdrop.querySelector('#tw-tnum').checked,
            otSwash: backdrop.querySelector('#tw-swsh').checked,
            stylisticSets: sets,
        });
    });
}

// ============================================================================
// 8. INVITE DE MODIFICATIONS NON ENREGISTRÉES (FERMETURE PROJET / FENÊTRE)
// ============================================================================

export function openUnsavedChangesPrompt({ docName = 'Document.psd', onSave, onDiscard, onCancel }) {
    const backdrop = mountV21Modal(`
      <div class="modal-card" style="max-width:460px;width:92vw;">
        <div class="modal-head">
          <h3>💾 Modifications non enregistrées</h3>
          <button class="icon-btn" id="uc-cancel-x">×</button>
        </div>
        <div class="modal-body" style="font-size:13px;line-height:1.5;">
          Voulez-vous enregistrer les modifications apportées à <strong>« ${esc(docName)} »</strong> avant de fermer ?
        </div>
        <div class="modal-foot" style="display:flex;justify-content:space-between;width:100%;">
          <button class="btn btn-ghost" id="uc-discard" style="color:#f87171;">Ne pas enregistrer</button>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-ghost" id="uc-cancel">Annuler</button>
            <button class="btn btn-primary" id="uc-save">Enregistrer</button>
          </div>
        </div>
      </div>
    `);

    backdrop.querySelector('#uc-save')?.addEventListener('click', () => { closeActiveModal(); onSave?.(); });
    backdrop.querySelector('#uc-discard')?.addEventListener('click', () => { closeActiveModal(); onDiscard?.(); });
    backdrop.querySelector('#uc-cancel')?.addEventListener('click', () => { closeActiveModal(); onCancel?.(); });
    backdrop.querySelector('#uc-cancel-x')?.addEventListener('click', () => { closeActiveModal(); onCancel?.(); });
}
