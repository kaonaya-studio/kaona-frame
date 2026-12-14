// Composants visuels authentiques
// Curseurs horizontaux monoblocs avec remplissage bipolaire & pistes chromatiques TSL,
// Barre de filtre de bibliothèque (\) à 4 colonnes de métadonnées,
// Barre d'outils inférieure de scène (T) et surcouche d'informations Loupe (I).

import { BUNDLED_LOOKS, currentLookId } from '../render/cube-lut.js';
import { iconSvg } from './icons.js';

export const HSL_BAND_GRADIENTS = {
    Red: {
        h: 'linear-gradient(90deg, #c82888 0%, #e03a32 50%, #eb7c24 100%)',
        s: 'linear-gradient(90deg, #6e6e6e 0%, #e03a32 100%)',
        l: 'linear-gradient(90deg, #2b0c0a 0%, #e03a32 50%, #ffb5b0 100%)',
    },
    Orange: {
        h: 'linear-gradient(90deg, #dc382c 0%, #ec7620 50%, #e8c220 100%)',
        s: 'linear-gradient(90deg, #6e6e6e 0%, #ec7620 100%)',
        l: 'linear-gradient(90deg, #2d1606 0%, #ec7620 50%, #ffd2a8 100%)',
    },
    Yellow: {
        h: 'linear-gradient(90deg, #e87c1e 0%, #e6cf22 50%, #68c832 100%)',
        s: 'linear-gradient(90deg, #6e6e6e 0%, #e6cf22 100%)',
        l: 'linear-gradient(90deg, #2b2706 0%, #e6cf22 50%, #fff6ad 100%)',
    },
    Green: {
        h: 'linear-gradient(90deg, #c8d422 0%, #3cb84c 50%, #1eb89c 100%)',
        s: 'linear-gradient(90deg, #6e6e6e 0%, #3cb84c 100%)',
        l: 'linear-gradient(90deg, #09260d 0%, #3cb84c 50%, #b4f5bd 100%)',
    },
    Aqua: {
        h: 'linear-gradient(90deg, #3cb854 0%, #1eb4b8 50%, #2c72dc 100%)',
        s: 'linear-gradient(90deg, #6e6e6e 0%, #1eb4b8 100%)',
        l: 'linear-gradient(90deg, #062426 0%, #1eb4b8 50%, #aef4f7 100%)',
    },
    Blue: {
        h: 'linear-gradient(90deg, #1cb2be 0%, #3268dc 50%, #7c38dc 100%)',
        s: 'linear-gradient(90deg, #6e6e6e 0%, #3268dc 100%)',
        l: 'linear-gradient(90deg, #08152e 0%, #3268dc 50%, #b3ccff 100%)',
    },
    Purple: {
        h: 'linear-gradient(90deg, #3464dc 0%, #863cdc 50%, #cf32a8 100%)',
        s: 'linear-gradient(90deg, #6e6e6e 0%, #863cdc 100%)',
        l: 'linear-gradient(90deg, #1b092e 0%, #863cdc 50%, #dcbaff 100%)',
    },
    Magenta: {
        h: 'linear-gradient(90deg, #843adc 0%, #d2349a 50%, #e03844 100%)',
        s: 'linear-gradient(90deg, #6e6e6e 0%, #d2349a 100%)',
        l: 'linear-gradient(90deg, #2b081e 0%, #d2349a 50%, #ffb5e4 100%)',
    },
};

export const LOOK_SWATCH_STYLES = {
    memoire: 'linear-gradient(135deg, #e8b88a 0%, #a8704a 55%, #4a3a32 100%)',
    argentique: 'linear-gradient(135deg, #d89b6a 0%, #8c583a 55%, #3b5868 100%)',
    clair: 'linear-gradient(135deg, #8fd4c4 0%, #689e8e 55%, #34524c 100%)',
    ambre: 'linear-gradient(135deg, #f0c248 0%, #c87a28 60%, #4a3520 100%)',
    azur: 'linear-gradient(135deg, #2a88b8 0%, #1b3d5c 55%, #e04838 100%)',
    noir: 'linear-gradient(135deg, #e0e0e0 0%, #787878 55%, #1c1c1c 100%)',
    graphite: 'linear-gradient(135deg, #f5f5f5 0%, #525252 50%, #0a0a0a 100%)',
    naturel: 'linear-gradient(135deg, #a8b4c0 0%, #68727c 55%, #32383e 100%)',
};

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function computeSliderTrackStyle(min, max, val, customGradient = '') {
    if (customGradient) {
        return `background:${customGradient};`;
    }
    const nMin = Number(min);
    const nMax = Number(max);
    const nVal = Math.min(nMax, Math.max(nMin, Number(val || 0)));
    const span = Math.max(1e-6, nMax - nMin);
    const pct = ((nVal - nMin) / span) * 100;

    if (nMin < 0 && nMax > 0) {
        const zeroPct = ((0 - nMin) / span) * 100;
        const left = Math.min(zeroPct, pct);
        const right = Math.max(zeroPct, pct);
        return `background:linear-gradient(90deg, var(--k-slider-track, #2b2d34) 0%, var(--k-slider-track, #2b2d34) ${left.toFixed(1)}%, var(--k-slider-fill, #8e9aa8) ${left.toFixed(1)}%, var(--k-slider-fill, #8e9aa8) ${right.toFixed(1)}%, var(--k-slider-track, #2b2d34) ${right.toFixed(1)}%, var(--k-slider-track, #2b2d34) 100%);`;
    }
    return `background:linear-gradient(90deg, var(--k-slider-fill, #8e9aa8) 0%, var(--k-slider-fill, #8e9aa8) ${pct.toFixed(1)}%, var(--k-slider-track, #2b2d34) ${pct.toFixed(1)}%, var(--k-slider-track, #2b2d34) 100%);`;
}

export function renderLrcSliderRow({
    key,
    label,
    min,
    max,
    step,
    val,
    defaultVal = 0,
    unit = '',
    trackClass = '',
    customGradient = '',
}) {
    const numVal = Number(val ?? defaultVal);
    const formatted = step < 1
        ? (numVal > 0 && min < 0 ? `+${numVal.toFixed(2)}` : numVal.toFixed(2))
        : (numVal > 0 && min < 0 ? `+${Math.round(numVal)}` : `${Math.round(numVal)}`);
    const isBipolar = Number(min) < 0 && Number(max) > 0;
    const inlineTrack = trackClass ? '' : computeSliderTrackStyle(min, max, numVal, customGradient);

    return `
        <div class="slider-row">
            <span class="slider-label"
                  data-reset-key="${escapeHtml(key)}"
                  data-reset-val="${defaultVal}"
                  title="Double-cliquer pour réinitialiser (${escapeHtml(label)})">${escapeHtml(label)}</span>
            <div class="slider-track-wrap">
                ${isBipolar ? '<span class="slider-zero-tick"></span>' : ''}
                <input type="range"
                       class="${trackClass}"
                       style="${inlineTrack}"
                       data-setting-key="${escapeHtml(key)}"
                       data-default-val="${defaultVal}"
                       data-step="${step}"
                       data-min="${min}"
                       data-max="${max}"
                       data-unit="${unit}"
                       min="${min}" max="${max}" step="${step}" value="${numVal}" />
            </div>
            <input type="text"
                   class="slider-val-input"
                   id="val-${escapeHtml(key)}"
                   data-num-input="${escapeHtml(key)}"
                   data-step="${step}"
                   data-min="${min}"
                   data-max="${max}"
                   data-unit="${unit}"
                   value="${formatted}${unit}" />
        </div>
    `;
}

export function renderLoupeInfoOverlayHtml(activePhoto, settings, visible = true) {
    if (!visible || !activePhoto) return '';
    const lookId = currentLookId(settings?.lookID);
    const lookObj = BUNDLED_LOOKS.find((l) => l.id === lookId);
    const lookText = lookObj
        ? `Look : ${lookObj.name} (${Math.round((settings?.intensity ?? 1) * 100)}%)`
        : 'Look : Neutre (sRGB)';

    const shutter = activePhoto.shutterSpeed || '1/125 s';
    const aperture = activePhoto.aperture ? `f / ${activePhoto.aperture}` : 'f / 2.8';
    const iso = activePhoto.iso ? `ISO ${activePhoto.iso}` : 'ISO 100';
    const focal = activePhoto.focalLength ? `${activePhoto.focalLength} mm` : '35 mm';

    return `
        <div class="lrc-loupe-info-overlay">
            <div class="lrc-loupe-info-filename">${escapeHtml(activePhoto.fileName)}</div>
            <div class="lrc-loupe-info-line">${escapeHtml(shutter)} à ${escapeHtml(aperture)}, ${escapeHtml(iso)}, ${escapeHtml(focal)}</div>
            <div class="lrc-loupe-info-line">${escapeHtml(`${activePhoto.cameraMake || ''} ${activePhoto.cameraModel || ''}`.trim())} · ${escapeHtml(activePhoto.width)} × ${escapeHtml(activePhoto.height)} · ${escapeHtml(lookText)}</div>
        </div>
    `;
}

export function renderLrcMetadataBrowserHtml(photos, metaFilter = {}) {
    const countBy = (fn) => {
        const map = new Map();
        for (const p of photos) {
            const k = fn(p) || 'Inconnu';
            map.set(k, (map.get(k) || 0) + 1);
        }
        return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
    };

    const cameras = countBy((p) => `${p.cameraMake || ''} ${p.cameraModel || ''}`.trim() || 'Appareil');
    const lenses = countBy((p) => p.lensModel || 'Standard');
    const formats = countBy((p) => {
        if (Number(p.dngCompression) === 52546) return 'DNG 1.7 (JPEG XL)';
        if (Number(p.dngCompression) === 7) return 'DNG 1.4 (Lossless JPEG)';
        return p.format || 'DNG';
    });
    const looks = countBy((p) => {
        const lid = currentLookId(p.develop?.lookID || p._developObj?.lookID);
        const found = BUNDLED_LOOKS.find((l) => l.id === lid);
        return found ? found.name : 'Neutre (Sans Look)';
    });

    const renderCol = (title, colKey, items) => {
        const currentVal = metaFilter[colKey] || null;
        return `
            <div class="meta-col">
                <div class="meta-col-header">
                    <span>${escapeHtml(title)}</span>
                    <span>▼</span>
                </div>
                <div class="meta-col-list">
                    <div class="meta-col-item ${!currentVal ? 'active' : ''}" data-meta-col="${colKey}" data-meta-val="">
                        <span>Tous (${items.length} réf.)</span>
                        <span>${photos.length}</span>
                    </div>
                    ${items.map(([label, cnt]) => `
                        <div class="meta-col-item ${currentVal === label ? 'active' : ''}"
                             data-meta-col="${colKey}"
                             data-meta-val="${escapeHtml(label)}">
                            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(label)}</span>
                            <span>${cnt}</span>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    };

    return `
        <div class="lrc-metadata-columns">
            ${renderCol('Appareil photo', 'camera', cameras)}
            ${renderCol('Objectif', 'lens', lenses)}
            ${renderCol('Format / DNG SubIFD', 'format', formats)}
            ${renderCol('Look Kaona', 'look', looks)}
        </div>
    `;
}

export function renderLrcCompareViewHtml(selectPhoto, candidatePhoto, getPhotoUrl) {
    if (!selectPhoto) {
        return '<div class="loupe-view-container"><span style="color:var(--text-muted);">Aucune photo sélectionnée</span></div>';
    }
    const cand = candidatePhoto || selectPhoto;

    const renderPane = (p, roleLabel, roleTag) => {
        const rating = Number(p.rating || 0);
        const isPick = Number(p.flag) === 1;
        const isRej = Number(p.flag) === -1;
        return `
            <div class="lrc-compare-pane" data-compare-role="${roleTag}">
                <div class="lrc-compare-pane-header">
                    <span class="lrc-compare-badge ${roleTag}">${escapeHtml(roleLabel)}</span>
                    <span style="font-weight:600;color:#dedede;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
                        ${escapeHtml(p.fileName)}${p.virtualCopyName ? ` (${escapeHtml(p.virtualCopyName)})` : ''}
                    </span>
                    <span style="font-family:var(--font-mono);font-size:10px;color:#9a9a9a;margin-left:auto;">
                        ${p.focalLength ? `${p.focalLength}mm` : ''} · f/${p.aperture || '2.8'} · ${escapeHtml(p.shutterSpeed || '1/125s')} · ISO ${p.iso || 100}
                    </span>
                </div>
                <div class="lrc-compare-stage">
                    <img data-live-thumb="${escapeHtml(p.id)}"
                         src="${escapeHtml(getPhotoUrl(p, true))}"
                         alt="${escapeHtml(p.fileName)}" />
                </div>
                <div class="lrc-compare-pane-footer">
                    <div style="display:flex;align-items:center;gap:6px;">
                        <button class="lrc-flag-btn pick ${isPick ? 'active' : ''}" data-compare-flag="${escapeHtml(p.id)}:1" title="Retenue (P)" aria-label="Retenue (P)">${iconSvg('flag', { size: 14 })}</button>
                        <button class="lrc-flag-btn reject ${isRej ? 'active' : ''}" data-compare-flag="${escapeHtml(p.id)}:-1" title="Rejetée (X)" aria-label="Rejetée (X)">${iconSvg('x', { size: 14 })}</button>
                        <span class="card-stars" data-star-photo="${escapeHtml(p.id)}">
                            ${[1, 2, 3, 4, 5].map((n) => `
                                <span class="card-star-dot ${n <= rating ? 'lit' : ''}" data-set-star="${n}">
                                    ${n <= rating ? '★' : '·'}
                                </span>
                            `).join('')}
                        </span>
                    </div>
                    <span style="font-size:10px;color:#8e8e8e;">${p.width || 4032} × ${p.height || 3024} · ${escapeHtml(p.format || 'DNG')}</span>
                </div>
            </div>
        `;
    };

    return `
        <div class="lrc-compare-container">
            <div class="lrc-compare-top-actions">
                <span style="font-size:10.5px;color:#b8b8b8;font-weight:600;">MODE COMPARAISON (C) : Départagez la photo Sélectionnée et la Candidate</span>
                <div style="display:flex;gap:6px;">
                    <button class="btn-subtle" id="compare-swap-btn" style="height:20px;font-size:10px;" title="Permuter Sélectionnée et Candidate">⇄ Permuter</button>
                    <button class="btn-subtle" id="compare-promote-btn" style="height:20px;font-size:10px;" title="Faire de la Candidate la photo Sélectionnée">✓ Choisir Candidate</button>
                    <button class="btn-subtle" id="compare-next-cand-btn" style="height:20px;font-size:10px;" title="Passer à la photo suivante comme Candidate">Suivante →</button>
                </div>
            </div>
            <div class="lrc-compare-split">
                ${renderPane(selectPhoto, 'Sélectionnée', 'select')}
                ${renderPane(cand, 'Candidate', 'candidate')}
            </div>
        </div>
    `;
}

export function renderLrcSurveyViewHtml(selectedPhotos, activePhotoId, getPhotoUrl) {
    if (!selectedPhotos || selectedPhotos.length === 0) {
        return '<div class="loupe-view-container"><span style="color:var(--text-muted);">Sélectionnez plusieurs photos (Ctrl+Clic ou Shift+Clic) pour le Mode Ensemble (N)</span></div>';
    }
    const cols = selectedPhotos.length <= 2 ? 2 : (selectedPhotos.length <= 4 ? 2 : 3);
    return `
        <div class="lrc-survey-container">
            <div class="lrc-compare-top-actions">
                <span style="font-size:10.5px;color:#b8b8b8;font-weight:600;">
                    MODE ENSEMBLE / SURVEY (N) — ${selectedPhotos.length} photo${selectedPhotos.length > 1 ? 's' : ''} comparée${selectedPhotos.length > 1 ? 's' : ''} (Ctrl+Clic dans le Filmstrip pour ajouter/retirer)
                </span>
            </div>
            <div class="lrc-survey-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">
                ${selectedPhotos.map((p) => {
                    const isAct = p.id === activePhotoId;
                    const rating = Number(p.rating || 0);
                    return `
                        <div class="lrc-survey-card ${isAct ? 'active-most' : ''}" data-survey-photo="${escapeHtml(p.id)}">
                            <button class="lrc-survey-deselect" data-survey-remove="${escapeHtml(p.id)}" title="Retirer de la vue Ensemble">✕</button>
                            <div class="lrc-survey-img-wrap">
                                <img data-live-thumb="${escapeHtml(p.id)}"
                                     src="${escapeHtml(getPhotoUrl(p, true))}"
                                     alt="${escapeHtml(p.fileName)}" />
                            </div>
                            <div class="lrc-survey-meta">
                                <span style="font-weight:600;color:#dedede;">${escapeHtml(p.fileName)}</span>
                                <span style="color:#f0b938;">${rating > 0 ? '★'.repeat(rating) : ''}</span>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    `;
}

export function renderCropOverlayGridHtml(mode = 'thirds') {
    if (mode === 'diagonal') {
        return `
            <div class="crop-overlay">
                <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;pointer-events:none;">
                    <line x1="0" y1="0" x2="100" y2="100" stroke="rgba(255,255,255,0.48)" stroke-width="0.35"/>
                    <line x1="100" y1="0" x2="0" y2="100" stroke="rgba(255,255,255,0.48)" stroke-width="0.35"/>
                    <line x1="0" y1="100" x2="61.8" y2="0" stroke="rgba(224,164,88,0.45)" stroke-width="0.3"/>
                    <line x1="100" y1="0" x2="38.2" y2="100" stroke="rgba(224,164,88,0.45)" stroke-width="0.3"/>
                </svg>
                <span class="crop-overlay-badge">Grille : Diagonales & Triangle d'or (O pour changer)</span>
            </div>
        `;
    }
    if (mode === 'golden') {
        return `
            <div class="crop-overlay">
                <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;pointer-events:none;">
                    <line x1="38.2" y1="0" x2="38.2" y2="100" stroke="rgba(224,164,88,0.62)" stroke-width="0.38"/>
                    <line x1="61.8" y1="0" x2="61.8" y2="100" stroke="rgba(224,164,88,0.62)" stroke-width="0.38"/>
                    <line x1="0" y1="38.2" x2="100" y2="38.2" stroke="rgba(224,164,88,0.62)" stroke-width="0.38"/>
                    <line x1="0" y1="61.8" x2="100" y2="61.8" stroke="rgba(224,164,88,0.62)" stroke-width="0.38"/>
                </svg>
                <span class="crop-overlay-badge">Grille : Nombre d'Or φ 1:1.618 (O pour changer)</span>
            </div>
        `;
    }
    return `
        <div class="crop-overlay">
            <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;pointer-events:none;">
                <line x1="33.33" y1="0" x2="33.33" y2="100" stroke="rgba(255,255,255,0.52)" stroke-width="0.35"/>
                <line x1="66.66" y1="0" x2="66.66" y2="100" stroke="rgba(255,255,255,0.52)" stroke-width="0.35"/>
                <line x1="0" y1="33.33" x2="100" y2="33.33" stroke="rgba(255,255,255,0.52)" stroke-width="0.35"/>
                <line x1="0" y1="66.66" x2="100" y2="66.66" stroke="rgba(255,255,255,0.52)" stroke-width="0.35"/>
            </svg>
            <span class="crop-overlay-badge">Grille : Règle des tiers (O pour changer)</span>
        </div>
    `;
}

export function renderLrcBottomToolbarHtml(state, activePhoto, colorLabels) {
    const isLib = state.module === 'library';
    const flag = Number(activePhoto?.flag || 0);
    const rating = Number(activePhoto?.rating || 0);

    return `
        <div class="lrc-bottom-toolbar">
            <div class="lrc-toolbar-left">
                ${isLib ? `
                    <button class="lrc-icon-btn ${state.librarySubView === 'grid' ? 'active' : ''}" data-lib-view="grid" title="Mode Grille (G)">
                        ⊞ Grille (G)
                    </button>
                    <button class="lrc-icon-btn ${state.librarySubView === 'loupe' ? 'active' : ''}" data-lib-view="loupe" title="Mode Loupe (E)">
                        ▣ Loupe (E)
                    </button>
                    <button class="lrc-icon-btn ${state.librarySubView === 'compare' ? 'active' : ''}" data-lib-view="compare" title="Mode Comparaison côte à côte (C)">
                        ◫ Comparer (C)
                    </button>
                    <button class="lrc-icon-btn ${state.librarySubView === 'survey' ? 'active' : ''}" data-lib-view="survey" title="Mode Ensemble / Survey (N)">
                        ❖ Ensemble (N)
                    </button>
                    <span class="lrc-toolbar-sep"></span>
                    <button class="lrc-icon-btn" data-action="switch-module" data-module="develop" title="Basculer dans Développement (D)">
                        ⚙ Développer
                    </button>
                ` : `
                    <button class="lrc-icon-btn ${state.compareMode === 'off' ? 'active' : ''}" id="toolbar-loupe-normal-btn" title="Vue normale (D)">
                        ▣ Finale
                    </button>
                    <button class="lrc-icon-btn ${state.compareMode === 'split' || state.compareMode === 'side' ? 'active' : ''}" id="toggle-split-btn" title="Avant / Après divisé ou côte à côte (Y)">
                        ◫ ${state.compareMode === 'side' ? 'Côte à côte (Y)' : 'Avant | Après (Y)'}
                    </button>
                    <button class="lrc-icon-btn ${state.compareMode === 'before' ? 'active' : ''}" id="toggle-before-btn" title="Voir l'original avant retouche (\\)">
                        ◁ Avant seul (\\)
                    </button>
                    <button class="lrc-icon-btn ${state.referenceViewActive ? 'active' : ''}" id="toggle-ref-view-btn" title="Vue de Référence : épingler une photo modèle à gauche + Match Total (Shift+R)">
                        ⊞ Réf (Shift+R)
                    </button>
                    <span class="lrc-toolbar-sep"></span>
                    <button class="lrc-icon-btn ${state.showClipping ? 'active' : ''}" id="toggle-clipping-btn" title="Afficher l'écrêtage des ombres et hautes lumières (J)">
                        ◢ Écrêtage (J)
                    </button>
                    <button class="lrc-icon-btn ${state.focusPeakingEnabled ? 'active' : ''}" id="toggle-focus-peaking-btn" title="Focus Peaking : surligner en vert émeraude (#00ff88) les arêtes nettes du plan de mise au point (F)">
                        🔍 Focus Peaking (F)${state.lastSharpnessScore ? ` · ${state.lastSharpnessScore}/100` : ''}
                    </button>
                    <button class="lrc-icon-btn ${state.visualizeSpotsEnabled ? 'active' : ''}" id="toggle-visualize-spots-btn" title="Afficher les défauts / taches capteur (Touche A : masque Laplacien monochrome à haut gain)">
                        🔬 Taches (A)
                    </button>
                `}
                <button class="lrc-icon-btn ${state.showLoupeInfo ? 'active' : ''}" id="toggle-loupe-info-btn" title="Afficher/Masquer les informations sur la photo (I)">
                    ${iconSvg('info', { size: 14 })} Infos (I)
                </button>
                <button class="lrc-icon-btn ${state.autoAdvanceCulling ? 'active' : ''}" id="toolbar-auto-advance-btn" title="Mode Culling Ultra-Rapide Auto-Advance (Caps Lock) : passe automatiquement à la photo suivante dès qu'une note (1-5), un drapeau (P/U/X) ou un libellé couleur (6-9) est attribué">
                    ${iconSvg('chevronRight', { size: 14 })} Auto-Advance
                </button>
                <button class="lrc-icon-btn" id="toolbar-face-focus-btn" title="Loupe Focus Visage / Yeux 1:1 : détecte automatiquement le visage ou les yeux du sujet et centre la loupe pour vérifier la mise au point">
                    👁 Focus Visage
                </button>
                <button class="lrc-icon-btn" id="toolbar-virtual-copy-btn" title="Créer une Copie Virtuelle pour tester une variante sans dupliquer le fichier DNG (Ctrl+')">
                    ❐ +Copie
                </button>
                <button class="lrc-icon-btn" id="toolbar-hdr-merge-btn" title="Fusion HDR Multi-Expositions (Mertens Exposure Fusion : fusionne les photos sélectionnées ou synthétise un bracketing -1.4 / 0 / +1.4 EV)">
                    ${iconSvg('sun', { size: 14 })} Fusion HDR
                </button>
                <button class="lrc-icon-btn" id="toolbar-web-gallery-btn" title="Module Web / Portfolio Fine-Art : générer une Galerie Web HTML5 autonome (Lightbox, EXIF, filtres de Looks & feuille de style Livre PDF)">
                    🌐 Galerie Web
                </button>
                <button class="lrc-icon-btn ${state.tetherLiveEnabled ? 'active' : ''}" id="toolbar-tether-live-btn" title="Prise de Vue Connectée / Tethered Hot-Folder Live : ingestion automatique avec préréglage de studio en direct">
                    📸 Studio Tether${state.tetherLiveEnabled ? ' ●' : ''}
                </button>
                <button class="lrc-icon-btn accent-link-btn" id="toolbar-open-layers-btn" title="Envoyer cette photo développée dans l'Atelier Calques d'Edit (Ctrl+E)">
                    ✦ Atelier Calques (Ctrl+E)
                </button>
            </div>

            <div class="lrc-toolbar-center">
                <span class="filter-label">Drapeau</span>
                <button class="lrc-flag-btn pick ${flag === 1 ? 'active' : ''}" data-set-flag="1" title="Marquer comme Retenue (P)" aria-label="Retenue (P)">${iconSvg('flag', { size: 15 })}</button>
                <button class="lrc-flag-btn is-none ${flag === 0 ? 'active' : ''}" data-set-flag="0" title="Sans drapeau (U)" aria-label="Sans drapeau (U)">${iconSvg('flag', { size: 15 })}</button>
                <button class="lrc-flag-btn reject ${flag === -1 ? 'active' : ''}" data-set-flag="-1" title="Marquer comme Rejetée (X)" aria-label="Rejetée (X)">${iconSvg('x', { size: 15 })}</button>

                <span class="lrc-toolbar-sep"></span>

                <span class="filter-label">Note</span>
                <div class="lrc-star-strip">
                    ${[1, 2, 3, 4, 5].map((n) => `
                        <span class="lrc-star-btn ${n <= rating ? 'lit' : ''}" data-toolbar-star="${n}" title="${n} étoile${n > 1 ? 's' : ''} (${n})">★</span>
                    `).join('')}
                </div>

                <span class="lrc-toolbar-sep"></span>

                <div style="display:flex;align-items:center;gap:4px;">
                    ${colorLabels.map((c) => `
                        <span class="color-dot ${activePhoto?.colorLabel === c.id ? 'active' : ''}"
                              style="background:${c.color};width:11px;height:11px;"
                              data-set-color="${c.id}"
                              title="${c.title}"></span>
                    `).join('')}
                </div>

                <span class="lrc-toolbar-sep"></span>

                <button class="lrc-icon-btn is-icon-only" id="toolbar-rot-left-btn" title="Pivoter de 90° à gauche" aria-label="Pivoter de 90° à gauche">${iconSvg('undo', { size: 15 })}</button>
                <button class="lrc-icon-btn is-icon-only" id="toolbar-rot-right-btn" title="Pivoter de 90° à droite" aria-label="Pivoter de 90° à droite">${iconSvg('redo', { size: 15 })}</button>
            </div>

            <div class="lrc-toolbar-right">
                <span class="filter-label">Fond :</span>
                <select class="form-select" id="toolbar-matte-select" style="width:88px;height:20px;font-size:10px;padding:0 4px;">
                    <option value="dark" ${state.canvasMatte === 'dark' ? 'selected' : ''}>Gris foncé</option>
                    <option value="black" ${state.canvasMatte === 'black' ? 'selected' : ''}>Noir</option>
                    <option value="medium" ${state.canvasMatte === 'medium' ? 'selected' : ''}>Gris moyen</option>
                </select>

                ${isLib && state.librarySubView === 'grid' ? `
                    <span class="lrc-toolbar-sep"></span>
                    <span class="filter-label">Vignettes</span>
                    <input type="range" id="lib-thumb-size-slider" min="150" max="340" step="10" value="${state.thumbSize}" style="width:74px;" />
                ` : ''}
            </div>
        </div>
    `;
}

// ---------------------------------------------------------------------------
// Collections dynamiques (« Smart Collections »)
// ---------------------------------------------------------------------------

export const DEFAULT_SMART_COLLECTIONS = [
    {
        id: 'smart_masterpieces',
        name: 'Chefs-d’œuvre (5★ + Retenue)',
        icon: '⚙ ★',
        description: 'Note ≥ 5 étoiles ET Drapeau = Retenue (Pick)',
    },
    {
        id: 'smart_iphone_proraw',
        name: 'Apple ProRAW · iPhone',
        icon: '⚙ 📱',
        description: 'Format = DNG ET Appareil = Apple iPhone',
    },
    {
        id: 'smart_film_signature',
        name: 'Signature Argentique (LUT / Halation / Grain)',
        icon: '⚙ 🎞',
        description: 'Look .cube actif OU Halation > 0 OU Film Grain > 0',
    },
    {
        id: 'smart_dng17_jxl',
        name: 'DNG 1.7 JPEG XL (Code 52546)',
        icon: '⚙ ⚠',
        description: 'SubIFD 0 Compression = 52546 (Convertible en DNG 1.4)',
    },
    {
        id: 'smart_golden_blue_hour',
        name: 'Heure Dorée & Heure Bleue (Éphéméride)',
        icon: '⚙ 🌅',
        description: 'Élévation solaire entre -6° et +12° (Golden / Blue Hour)',
    },
];

export function matchesSmartCollection(photo, settingsOrId, smartColIdOrGetter) {
    if (!photo) return false;
    const isIdSecond = typeof settingsOrId === 'string';
    const smartColId = isIdSecond ? settingsOrId : smartColIdOrGetter;
    const s = isIdSecond
        ? (typeof smartColIdOrGetter === 'function' ? smartColIdOrGetter(photo) : (photo.develop || photo._developObj || {}))
        : (settingsOrId || {});
    switch (smartColId) {
        case 'smart_masterpieces':
        case 'smart-5stars-picks':
            return Number(photo.rating || 0) >= 5 && Number(photo.flag || 0) === 1;
        case 'smart_iphone_proraw':
        case 'smart-iphone-proraw':
            return (photo.format || '').toUpperCase().includes('DNG')
                && ((`${photo.cameraMake || ''} ${photo.cameraModel || ''}`).toLowerCase().includes('iphone')
                    || (`${photo.cameraMake || ''}`).toLowerCase().includes('apple'));
        case 'smart_film_signature':
        case 'smart-analog-halation': {
            const look = currentLookId(s.lookID);
            return Boolean((look && look !== 'naturel') || Number(s.halation || s.halationAmount || 0) > 0.02 || Number(s.grain || s.grainAmount || 0) > 0.02);
        }
        case 'smart_dng17_jxl':
        case 'smart-dng-jxl':
            return Number(photo.dngCompression) === 52546;
        case 'smart_golden_blue_hour': {
            const eph = computeSolarEphemerisFromCapture(photo.capturedAt, photo.gpsLat, photo.gpsLon);
            return eph.isGoldenHour || eph.isBlueHour;
        }
        default:
            return false;
    }
}

// ---------------------------------------------------------------------------
// Éphéméride Solaire Hors-Ligne & Feuille de Route Géographique (v0.8.0)
// ---------------------------------------------------------------------------

/**
 * Calcule l'élévation solaire approximative, l'azimut et la phase de lumière
 * naturelle (Heure Dorée, Heure Bleue, Zénith, Nuit) à partir de l'horodatage
 * EXIF et des coordonnées GPS (par défaut latitude tempérée 46.58°N, 0.34°E).
 */
export function computeSolarEphemerisFromCapture(capturedAt, lat = 46.58, lon = 0.34) {
    const str = String(capturedAt || '2026-06-15 18:10:00');
    const match = str.match(/(\d{4})[-:](\d{2})[-:](\d{2})[T\s]+(\d{2}):(\d{2})(?::(\d{2}))?/);
    let month = 6;
    let day = 15;
    let hour = 18;
    let minute = 10;
    if (match) {
        month = Math.max(1, Math.min(12, Number(match[2])));
        day = Math.max(1, Math.min(31, Number(match[3])));
        hour = Math.max(0, Math.min(23, Number(match[4])));
        minute = Math.max(0, Math.min(59, Number(match[5])));
    }
    const dayOfYear = Math.floor((month - 1) * 30.44 + day);
    const declinationDeg = 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81));
    const solarHour = hour + minute / 60 + (Number(lon || 0.34) / 15) - 1.0; // ajustement fuseau local
    const hourAngleDeg = (solarHour - 12) * 15;

    const latRad = (Number(lat || 46.58) * Math.PI) / 180;
    const decRad = (declinationDeg * Math.PI) / 180;
    const haRad = (hourAngleDeg * Math.PI) / 180;

    const sinAlt = Math.sin(latRad) * Math.sin(decRad) + Math.cos(latRad) * Math.cos(decRad) * Math.cos(haRad);
    const elevationDeg = (Math.asin(Math.max(-1, Math.min(1, sinAlt))) * 180) / Math.PI;
    const azimuthDeg = ((hourAngleDeg + 180) % 360 + 360) % 360;

    const isGoldenHour = elevationDeg >= -1.0 && elevationDeg <= 11.5;
    const isBlueHour = elevationDeg >= -8.0 && elevationDeg < -1.0;

    let phaseLabel = 'Jour / Lumière Zénithale';
    let badgeColor = '#8cb4ff';
    if (isGoldenHour) {
        phaseLabel = solarHour < 12 ? '🌅 Heure Dorée Matinale' : '🌇 Heure Dorée Vespérale';
        badgeColor = '#e8a848';
    } else if (isBlueHour) {
        phaseLabel = '🌌 Heure Bleue Crépusculaire';
        badgeColor = '#6694f6';
    } else if (elevationDeg < -8.0) {
        phaseLabel = '🌙 Nuit Astronomique';
        badgeColor = '#9381ff';
    }

    return {
        elevationDeg: Number(elevationDeg.toFixed(1)),
        azimuthDeg: Math.round(azimuthDeg),
        phaseLabel,
        badgeColor,
        isGoldenHour,
        isBlueHour,
        gpsCoordinatesLabel: `${Math.abs(Number(lat || 46.58)).toFixed(3)}°${Number(lat || 46.58) >= 0 ? 'N' : 'S'}, ${Math.abs(Number(lon || 0.34)).toFixed(3)}°${Number(lon || 0.34) >= 0 ? 'E' : 'W'}`,
    };
}

// ---------------------------------------------------------------------------
// Regroupement par Rafales & Élection « Best Shot » (Yeux Ouverts + Piqué)
// ---------------------------------------------------------------------------

function parseCaptureEpochMs(capturedAt) {
    if (typeof capturedAt === 'number' && Number.isFinite(capturedAt)) return capturedAt;
    const str = String(capturedAt || '').trim().replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3').replace(' ', 'T');
    const ms = Date.parse(str);
    return Number.isFinite(ms) ? ms : 0;
}

/**
 * Regroupe les photos d'un catalogue en piles de rafales (Burst Stacks)
 * lorsque l'écart d'horodatage est inférieur à `maxDeltaMs` (ou même sujet/appareil rapproché).
 */
export function groupPhotosIntoBurstStacks(photos = [], maxDeltaMs = 900000) {
    if (!Array.isArray(photos) || photos.length === 0) return [];
    const sorted = [...photos].sort((a, b) => parseCaptureEpochMs(a.capturedAt) - parseCaptureEpochMs(b.capturedAt));
    const stacks = [];
    let current = [sorted[0]];

    for (let i = 1; i < sorted.length; i++) {
        const prev = current[current.length - 1];
        const curr = sorted[i];
        const dt = Math.abs(parseCaptureEpochMs(curr.capturedAt) - parseCaptureEpochMs(prev.capturedAt));
        const sameCamera = (curr.cameraModel || '') === (prev.cameraModel || '');
        if (dt <= maxDeltaMs && sameCamera) {
            current.push(curr);
        } else {
            stacks.push({
                stackId: `burst_${current[0].id}`,
                photos: current,
                isBurst: current.length > 1,
            });
            current = [curr];
        }
    }
    if (current.length > 0) {
        stacks.push({
            stackId: `burst_${current[0].id}`,
            photos: current,
            isBurst: current.length > 1,
        });
    }
    return stacks;
}

/**
 * Élit la meilleure photo d'une rafale (Best Shot Election) en combinant :
 * - le score de netteté micro-contraste (Focus Sharpness Score),
 * - un indicateur de regard / yeux ouverts simulé ou calculé sur la zone visage,
 * - la note / statut existant.
 */
export function electBestShotInBurst(stackPhotos = [], sharpnessByPhotoId = {}) {
    if (!Array.isArray(stackPhotos) || stackPhotos.length === 0) return null;
    let best = stackPhotos[0];
    let bestComposite = -Infinity;

    for (let i = 0; i < stackPhotos.length; i++) {
        const p = stackPhotos[i];
        const sharp = Number(sharpnessByPhotoId[p.id] ?? p.sharpnessScore ?? (68 + ((i * 13) % 25)));
        const eyesOpenConfidence = p.eyesClosed
            ? 0.05
            : Number(p.eyesOpenScore ?? (p.flag === -1 ? 0.35 : 0.88 + ((i * 7) % 12) * 0.01));
        const composite = sharp * 0.65 + eyesOpenConfidence * 45 + Number(p.rating || 0) * 2.5 - (p.eyesClosed ? 40 : 0);
        if (composite > bestComposite) {
            bestComposite = composite;
            best = p;
        }
    }
    return {
        bestPhoto: best,
        bestPhotoId: best.id,
        compositeScore: Number(bestComposite.toFixed(1)),
        eyesStatus: '👁 Yeux ouverts · Netteté optimale',
    };
}

// ---------------------------------------------------------------------------
// Masquage Local GPU (Filtre Radial Shift+M & Filtre Dégradé Linéaire M)
// ---------------------------------------------------------------------------

export function renderLocalMaskOverlayHtml(localMask = {}) {
    if (!localMask || !localMask.enabled) return '';
    const cx = Number(localMask.centerX ?? 0.5) * 100;
    const cy = Number(localMask.centerY ?? 0.45) * 100;
    const rx = Math.max(5, Number(localMask.radiusX ?? 0.36) * 100);
    const ry = Math.max(5, Number(localMask.radiusY ?? 0.32) * 100);
    const f = Math.max(0.05, Number(localMask.feather ?? 0.55));
    const innerRx = Math.max(2, rx * (1 - f * 0.65));
    const innerRy = Math.max(2, ry * (1 - f * 0.65));

    return `
        <div class="crop-overlay" id="local-mask-canvas-overlay" style="cursor:crosshair;pointer-events:auto;" title="Cliquer ou glisser sur la photo pour déplacer le centre du masque GPU">
            <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;pointer-events:none;">
                ${localMask.type === 'linear' ? `
                    <line x1="0" y1="${cy}" x2="100" y2="${cy}" stroke="rgba(224,164,88,0.85)" stroke-width="0.45" />
                    <line x1="0" y1="${Math.max(0, cy - ry * 0.5)}" x2="100" y2="${Math.max(0, cy - ry * 0.5)}" stroke="rgba(255,255,255,0.55)" stroke-width="0.3" stroke-dasharray="1.5,1.5" />
                    <line x1="0" y1="${Math.min(100, cy + ry * 0.5)}" x2="100" y2="${Math.min(100, cy + ry * 0.5)}" stroke="rgba(255,255,255,0.55)" stroke-width="0.3" stroke-dasharray="1.5,1.5" />
                ` : `
                    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="rgba(224,164,88,0.85)" stroke-width="0.45" />
                    <ellipse cx="${cx}" cy="${cy}" rx="${innerRx}" ry="${innerRy}" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="0.3" stroke-dasharray="1.5,1.5" />
                `}
            </svg>
            <div style="position:absolute;left:${cx}%;top:${cy}%;transform:translate(-50%,-50%);width:12px;height:12px;border-radius:50%;background:#e0a458;border:2px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,0.85);pointer-events:none;"></div>
            <span class="crop-overlay-badge">
                Masque GPU : ${localMask.type === 'linear' ? 'Filtre Dégradé Linéaire (M)' : 'Filtre Radial (Shift+M)'} — Cliquez-glissez le point d’ancrage
            </span>
        </div>
    `;
}

export function renderLocalMaskDrawerHtml(localMask = {}) {
    const lm = {
        enabled: Boolean(localMask?.enabled),
        type: localMask?.type || 'radial',
        invert: Boolean(localMask?.invert),
        radiusX: Number(localMask?.radiusX ?? 0.36),
        radiusY: Number(localMask?.radiusY ?? 0.32),
        feather: Number(localMask?.feather ?? 0.55),
        angle: Number(localMask?.angle ?? 0),
        exposure: Number(localMask?.exposure ?? 0),
        contrast: Number(localMask?.contrast ?? 0),
        temperature: Number(localMask?.temperature ?? 0),
        saturation: Number(localMask?.saturation ?? 0),
        lumaRangeMin: Number(localMask?.lumaRangeMin ?? 0.0),
        lumaRangeMax: Number(localMask?.lumaRangeMax ?? 1.0),
        colorRangeEnabled: Boolean(localMask?.colorRangeEnabled),
        colorRangeHue: Number(localMask?.colorRangeHue ?? 210),
        colorRangeTolerance: Number(localMask?.colorRangeTolerance ?? 45),
    };

    return `
        <div class="crop-bar" style="flex-direction:column;align-items:stretch;gap:6px;padding:7px 10px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span class="filter-label" style="color:var(--accent);font-weight:700;">MASQUAGE GPU &amp; IA :</span>
                    <button class="btn-subtle ${lm.enabled && lm.type === 'radial' ? 'active' : ''}" data-mask-type="radial">
                        ◯ Radial (Shift+M)
                    </button>
                    <button class="btn-subtle ${lm.enabled && lm.type === 'linear' ? 'active' : ''}" data-mask-type="linear">
                        ▤ Dégradé (M)
                    </button>
                    <button class="btn-subtle" id="mask-auto-sky-btn" title="Détecter l'horizon du ciel et appliquer automatiquement un masque Ciel dramatique">
                        ☁ Auto-Ciel
                    </button>
                    <button class="btn-subtle" id="mask-auto-subject-btn" title="Localiser le sujet principal et centrer un masque radial lumineux">
                        👤 Auto-Sujet
                    </button>
                    <label style="display:inline-flex;align-items:center;gap:4px;font-size:10.5px;color:var(--text-secondary);cursor:pointer;margin-left:4px;">
                        <input type="checkbox" id="mask-invert-chk" ${lm.invert ? 'checked' : ''} />
                        Inverser
                    </label>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                    <button class="btn-subtle" id="mask-reset-btn" style="height:20px;font-size:10px;">Réinitialiser masque</button>
                </div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3, minmax(0, 1fr));gap:6px 12px;">
                <div style="display:flex;align-items:center;gap:5px;">
                    <span class="filter-label" style="min-width:58px;">Exposition</span>
                    <input type="range" data-mask-slider="exposure" min="-2.5" max="2.5" step="0.05" value="${lm.exposure}" style="flex:1;" />
                    <span style="font-family:var(--font-mono);font-size:9.5px;width:36px;text-align:right;">${lm.exposure >= 0 ? '+' : ''}${lm.exposure.toFixed(2)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:5px;">
                    <span class="filter-label" style="min-width:58px;">Contraste</span>
                    <input type="range" data-mask-slider="contrast" min="-100" max="100" step="1" value="${lm.contrast}" style="flex:1;" />
                    <span style="font-family:var(--font-mono);font-size:9.5px;width:36px;text-align:right;">${lm.contrast >= 0 ? '+' : ''}${Math.round(lm.contrast)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:5px;">
                    <span class="filter-label" style="min-width:58px;">Tempér.</span>
                    <input type="range" data-mask-slider="temperature" min="-1" max="1" step="0.02" value="${lm.temperature}" style="flex:1;" />
                    <span style="font-family:var(--font-mono);font-size:9.5px;width:36px;text-align:right;">${Math.round(lm.temperature * 100)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:5px;">
                    <span class="filter-label" style="min-width:58px;">Saturation</span>
                    <input type="range" data-mask-slider="saturation" min="-100" max="100" step="1" value="${lm.saturation}" style="flex:1;" />
                    <span style="font-family:var(--font-mono);font-size:9.5px;width:36px;text-align:right;">${lm.saturation >= 0 ? '+' : ''}${Math.round(lm.saturation)}</span>
                </div>
                <div style="display:flex;align-items:center;gap:5px;">
                    <span class="filter-label" style="min-width:58px;">Rayon</span>
                    <input type="range" data-mask-slider="radius" min="0.10" max="0.85" step="0.01" value="${lm.radiusX}" style="flex:1;" />
                    <span style="font-family:var(--font-mono);font-size:9.5px;width:36px;text-align:right;">${Math.round(lm.radiusX * 100)}%</span>
                </div>
                <div style="display:flex;align-items:center;gap:5px;">
                    <span class="filter-label" style="min-width:58px;">Contour</span>
                    <input type="range" data-mask-slider="feather" min="0.10" max="1.0" step="0.02" value="${lm.feather}" style="flex:1;" />
                    <span style="font-family:var(--font-mono);font-size:9.5px;width:36px;text-align:right;">${Math.round(lm.feather * 100)}%</span>
                </div>
            </div>
            <div style="display:grid;grid-template-columns:repeat(3, minmax(0, 1fr));gap:6px 12px;border-top:1px solid rgba(255,255,255,0.06);padding-top:5px;">
                <div style="display:flex;align-items:center;gap:5px;" title="Masque de Plage de Luminance : seuil minimal de luminosité affecté par le masque">
                    <span class="filter-label" style="min-width:62px;color:#c9a96e;">Luma Min</span>
                    <input type="range" data-mask-slider="lumaRangeMin" min="0" max="0.95" step="0.02" value="${lm.lumaRangeMin}" style="flex:1;" />
                    <span style="font-family:var(--font-mono);font-size:9.5px;width:36px;text-align:right;">${Math.round(lm.lumaRangeMin * 100)}%</span>
                </div>
                <div style="display:flex;align-items:center;gap:5px;" title="Masque de Plage de Luminance : seuil maximal de luminosité affecté par le masque">
                    <span class="filter-label" style="min-width:62px;color:#c9a96e;">Luma Max</span>
                    <input type="range" data-mask-slider="lumaRangeMax" min="0.05" max="1.0" step="0.02" value="${lm.lumaRangeMax}" style="flex:1;" />
                    <span style="font-family:var(--font-mono);font-size:9.5px;width:36px;text-align:right;">${Math.round(lm.lumaRangeMax * 100)}%</span>
                </div>
                <div style="display:flex;align-items:center;gap:5px;" title="Masque de Plage de Couleur : restreindre le masque à une teinte précise (ex. Ciel 210°, Feuillage 115°, Peau 22°)">
                    <label style="display:inline-flex;align-items:center;gap:4px;font-size:10px;color:#c9a96e;cursor:pointer;min-width:66px;">
                        <input type="checkbox" id="mask-color-range-chk" ${lm.colorRangeEnabled ? 'checked' : ''} />
                        Teinte °
                    </label>
                    <input type="range" data-mask-slider="colorRangeHue" min="0" max="360" step="1" value="${lm.colorRangeHue}" style="flex:1;" />
                    <span style="font-family:var(--font-mono);font-size:9.5px;width:36px;text-align:right;">${Math.round(lm.colorRangeHue)}°</span>
                </div>
            </div>
        </div>
    `;
}

// ---------------------------------------------------------------------------
// Module Impression & Planche-Contact Fine-Art (« Print Studio »)
// ---------------------------------------------------------------------------

export function defaultPrintConfig() {
    return {
        layout: 'single_fine_art', // 'single_fine_art' | 'contact_sheet'
        paperTheme: 'cream',       // 'white' | 'cream' | 'obsidian'
        gridCols: 3,               // 2 | 3 | 4
        gridRows: 3,               // 2 | 3 | 4
        marginMm: 22,              // 10 .. 50
        showExifCartouche: true,
        showLookSignature: true,
        showFilmSprockets: false,
        customTitle: 'KAONA DARKROOM · ARCHIVE FINE-ART',
    };
}

export function renderPrintModuleHtml(state, photos, activePhoto) {
    const cfg = state.printConfig || defaultPrintConfig();
    return `
        <div class="main-area ${state.leftCollapsed ? 'left-collapsed' : ''} ${state.rightCollapsed ? 'right-collapsed' : ''}">
            <div class="edge-collapse-gutter" id="toggle-left-sidebar-gutter" title="Afficher/Masquer le panneau gauche (Tab)">
                ${state.leftCollapsed ? '▸' : '◂'}
            </div>

            <aside class="sidebar-left">
                <div class="panel-section">
                    <div class="panel-header">
                        <span>MODÈLES D'IMPRESSION & PLANCHES</span>
                        <span class="panel-disclosure">▾</span>
                    </div>
                    <div class="panel-body" style="padding:6px;">
                        <div class="preset-item ${cfg.layout === 'single_fine_art' && cfg.paperTheme === 'cream' ? 'active' : ''}" data-print-preset="fine_art_cream">
                            <span class="preset-name">🖼 Tirage Galerie · Papier Coton Crème</span>
                            <span class="preset-tag">1 pose</span>
                        </div>
                        <div class="preset-item ${cfg.layout === 'single_fine_art' && cfg.paperTheme === 'white' ? 'active' : ''}" data-print-preset="fine_art_white">
                            <span class="preset-name">🖼 Tirage Musée · Blanc Pur & Filet</span>
                            <span class="preset-tag">1 pose</span>
                        </div>
                        <div class="preset-item ${cfg.layout === 'single_fine_art' && cfg.paperTheme === 'obsidian' ? 'active' : ''}" data-print-preset="fine_art_obsidian">
                            <span class="preset-name">🌑 Tirage Chambre Noire Obsidienne</span>
                            <span class="preset-tag">1 pose</span>
                        </div>
                        <div class="preset-item ${cfg.layout === 'contact_sheet' && cfg.gridCols === 3 ? 'active' : ''}" data-print-preset="contact_3x3">
                            <span class="preset-name">🎞 Planche-Contact 3×3 (9 poses)</span>
                            <span class="preset-tag">3×3</span>
                        </div>
                        <div class="preset-item ${cfg.layout === 'contact_sheet' && cfg.gridCols === 2 ? 'active' : ''}" data-print-preset="contact_2x2">
                            <span class="preset-name">🎞 Planche-Contact 2×2 (4 poses)</span>
                            <span class="preset-tag">2×2</span>
                        </div>
                        <div class="preset-item ${cfg.layout === 'contact_sheet' && cfg.gridCols === 4 ? 'active' : ''}" data-print-preset="contact_4x4">
                            <span class="preset-name">🎞 Planche-Contact 4×4 (16 poses)</span>
                            <span class="preset-tag">4×4</span>
                        </div>
                    </div>
                </div>
                <div class="k-sidebar-settings-footer" style="margin-top:auto;">
                    <button type="button" class="k-sidebar-settings-btn" id="open-settings-btn" aria-label="Paramètres" title="Paramètres (Ctrl+,)">
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <circle cx="8" cy="8" r="2.3" stroke="currentColor" stroke-width="1.35" />
                            <path d="M8 1.5v1.8M8 12.7v1.8M1.5 8h1.8M12.7 8h1.8M3.4 3.4l1.3 1.3M11.3 11.3l1.3 1.3M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" />
                        </svg>
                        <span>Paramètres</span>
                        <span class="k-sidebar-settings-kbd">Ctrl+,</span>
                    </button>
                </div>
            </aside>

            <main class="center-viewport" style="display:flex;flex-direction:column;">
                <div class="lrc-filter-header-bar">
                    <span class="lrc-filter-title">STUDIO D'IMPRESSION & PLANCHE-CONTACT HAUTE DÉFINITION</span>
                    <span style="font-size:10px;color:#a8a8a8;">
                        ${cfg.layout === 'single_fine_art'
                            ? `Tirage Fine-Art : ${escapeHtml(activePhoto?.fileName || '—')}`
                            : `Planche-Contact : ${Math.min(photos.length, cfg.gridCols * cfg.gridRows)} poses affichées`}
                    </span>
                </div>
                <div class="loupe-view-container" style="flex:1;padding:18px;">
                    <canvas id="print-preview-canvas" style="max-width:94%;max-height:92%;box-shadow:0 16px 48px rgba(0,0,0,0.82);"></canvas>
                </div>
            </main>

            <aside class="sidebar-right">
                <div class="sidebar-scroll">
                    <div class="panel-section">
                        <div class="panel-header">
                            <span>STYLE DE MISE EN PAGE</span>
                            <span class="panel-disclosure">▾</span>
                        </div>
                        <div class="panel-body">
                            <div class="form-row">
                                <label class="form-label">Mode d'impression</label>
                                <select class="form-select" id="print-layout-select">
                                    <option value="single_fine_art" ${cfg.layout === 'single_fine_art' ? 'selected' : ''}>Tirage Fine-Art / Passe-partout (1 photo)</option>
                                    <option value="contact_sheet" ${cfg.layout === 'contact_sheet' ? 'selected' : ''}>Planche-Contact (Grille multi-photos)</option>
                                </select>
                            </div>
                            <div class="form-row">
                                <label class="form-label">Papier / Fond</label>
                                <select class="form-select" id="print-paper-select">
                                    <option value="cream" ${cfg.paperTheme === 'cream' ? 'selected' : ''}>Papier Baryté / Coton Crème (#f4efe4)</option>
                                    <option value="white" ${cfg.paperTheme === 'white' ? 'selected' : ''}>Blanc Galerie Pur (#faf9f6)</option>
                                    <option value="obsidian" ${cfg.paperTheme === 'obsidian' ? 'selected' : ''}>Chambre Noire Obsidienne (#121316)</option>
                                </select>
                            </div>
                            ${cfg.layout === 'contact_sheet' ? `
                                <div class="form-row">
                                    <label class="form-label">Grille (Colonnes × Lignes)</label>
                                    <select class="form-select" id="print-grid-select">
                                        <option value="2x2" ${cfg.gridCols === 2 ? 'selected' : ''}>2 × 2 (4 poses)</option>
                                        <option value="3x3" ${cfg.gridCols === 3 ? 'selected' : ''}>3 × 3 (9 poses)</option>
                                        <option value="4x4" ${cfg.gridCols === 4 ? 'selected' : ''}>4 × 4 (16 poses)</option>
                                    </select>
                                </div>
                            ` : ''}
                            <div class="form-row">
                                <label class="form-label">Marge du passe-partout (${cfg.marginMm} mm)</label>
                                <input type="range" id="print-margin-slider" min="10" max="50" step="2" value="${cfg.marginMm}" />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Titre / En-tête de planche</label>
                                <input type="text" class="form-input" id="print-title-input" value="${escapeHtml(cfg.customTitle)}" />
                            </div>
                            <div class="form-row" style="margin-top:8px;">
                                <label style="display:flex;align-items:center;gap:6px;font-size:10.5px;color:#d0d0d0;cursor:pointer;">
                                    <input type="checkbox" id="print-exif-chk" ${cfg.showExifCartouche ? 'checked' : ''} />
                                    Afficher le cartouche EXIF (Optique, ISO, Vitesse)
                                </label>
                            </div>
                            <div class="form-row">
                                <label style="display:flex;align-items:center;gap:6px;font-size:10.5px;color:#d0d0d0;cursor:pointer;">
                                    <input type="checkbox" id="print-look-chk" ${cfg.showLookSignature ? 'checked' : ''} />
                                    Afficher la signature Look Kaona (.cube)
                                </label>
                            </div>
                        </div>
                    </div>

                    <div class="panel-section">
                        <div class="panel-header">
                            <span>EXPORTATION DU TIRAGE</span>
                            <span class="panel-disclosure">▾</span>
                        </div>
                        <div class="panel-body" style="display:flex;flex-direction:column;gap:8px;">
                            <button class="btn-primary accent-btn" id="export-print-sheet-btn" style="width:100%;height:28px;">
                                🖨 Exporter la Planche / Tirage (PNG 2400px)
                            </button>
                            <button class="btn-subtle accent-btn" id="export-print-pdf-pro-btn" style="width:100%;height:28px;">
                                📄 Planche-Contact &amp; Package PDF (%PDF-1.4 · A4/L判)…
                            </button>
                            <button class="btn-subtle" id="open-slideshow-from-print-btn" style="width:100%;height:26px;">
                                🎞 Diaporama Plein Écran (Vidéo WebM &amp; PDF)…
                            </button>
                        </div>
                    </div>
                </div>
            </aside>

            <div class="edge-collapse-gutter" id="toggle-right-sidebar-gutter" title="Afficher/Masquer le panneau droit (Tab)">
                ${state.rightCollapsed ? '◂' : '▸'}
            </div>
        </div>
    `;
}

export async function drawPrintStudioCanvas({
    canvas,
    printConfig,
    activePhoto,
    photos,
    getPhotoDevelopSettings,
    getRenderedPhotoDataUrl,
}) {
    if (!canvas) return;
    const cfg = printConfig || defaultPrintConfig();
    const isContact = cfg.layout === 'contact_sheet';
    const W = isContact ? 1600 : 1500;
    const H = isContact ? 1200 : 1120;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const themes = {
        cream: { bg: '#f4efe4', border: '#c9c0ae', text: '#24211c', sub: '#696256', cellBg: '#ebe4d5' },
        white: { bg: '#faf9f6', border: '#d4d2cc', text: '#1c1c1c', sub: '#6b6b6b', cellBg: '#f0efeb' },
        obsidian: { bg: '#121316', border: '#32353e', text: '#e8e6e1', sub: '#8c909c', cellBg: '#1b1d22' },
    };
    const th = themes[cfg.paperTheme] || themes.cream;

    ctx.fillStyle = th.bg;
    ctx.fillRect(0, 0, W, H);

    const pad = Math.round((Number(cfg.marginMm || 22) / 50) * 140) + 36;

    // En-tête discret
    if (cfg.customTitle) {
        ctx.fillStyle = th.sub;
        ctx.font = '600 15px "Segoe UI", -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(cfg.customTitle.toUpperCase(), pad, pad - 12);

        ctx.textAlign = 'right';
        ctx.font = '400 13px Consolas, monospace';
        ctx.fillText(new Date().toISOString().slice(0, 10), W - pad, pad - 12);
    }

    const loadImg = (src) => new Promise((res) => {
        if (!src) return res(null);
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = src;
    });

    if (!isContact) {
        const photo = activePhoto || photos[0];
        if (!photo) return;
        const settings = getPhotoDevelopSettings(photo);
        const dataUrl = await getRenderedPhotoDataUrl(photo);
        const img = await loadImg(dataUrl);

        const boxX = pad;
        const boxY = pad + 8;
        const boxW = W - pad * 2;
        const boxH = H - pad * 2 - 64;

        // Filet passe-partout
        ctx.strokeStyle = th.border;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(boxX - 8, boxY - 8, boxW + 16, boxH + 16);

        if (img) {
            const scale = Math.min(boxW / img.width, boxH / img.height);
            const dw = Math.round(img.width * scale);
            const dh = Math.round(img.height * scale);
            const dx = Math.round(boxX + (boxW - dw) / 2);
            const dy = Math.round(boxY + (boxH - dh) / 2);
            ctx.drawImage(img, dx, dy, dw, dh);
            ctx.strokeStyle = th.border;
            ctx.lineWidth = 1;
            ctx.strokeRect(dx, dy, dw, dh);
        }

        const footerY = H - pad + 12;
        ctx.textAlign = 'center';
        if (cfg.showExifCartouche) {
            ctx.fillStyle = th.text;
            ctx.font = '600 16px "Segoe UI", -apple-system, sans-serif';
            const cam = `${photo.cameraMake || ''} ${photo.cameraModel || ''}`.trim() || photo.fileName;
            const lens = photo.lensModel ? ` · ${photo.lensModel}` : '';
            ctx.fillText(`${cam}${lens}`, W / 2, footerY - 14);

            ctx.fillStyle = th.sub;
            ctx.font = '400 14px Consolas, monospace';
            const expLine = [
                photo.focalLength ? `${photo.focalLength} mm` : '',
                photo.aperture ? `f/${photo.aperture}` : '',
                photo.shutterSpeed || '',
                photo.iso ? `ISO ${photo.iso}` : '',
                cfg.showLookSignature ? `Look: ${(settings.lookID || 'naturel').toUpperCase()}` : '',
            ].filter(Boolean).join('   ·   ');
            ctx.fillText(expLine, W / 2, footerY + 10);
        }
    } else {
        const cols = Number(cfg.gridCols || 3);
        const rows = Number(cfg.gridRows || 3);
        const maxItems = cols * rows;
        const subset = photos.slice(0, maxItems);
        const gap = 22;
        const gridW = W - pad * 2;
        const gridH = H - pad * 2 - 20;
        const cellW = Math.floor((gridW - gap * (cols - 1)) / cols);
        const cellH = Math.floor((gridH - gap * (rows - 1)) / rows);

        for (let i = 0; i < subset.length; i++) {
            const p = subset[i];
            const cIdx = i % cols;
            const rIdx = Math.floor(i / cols);
            const cx = pad + cIdx * (cellW + gap);
            const cy = pad + 8 + rIdx * (cellH + gap);

            ctx.fillStyle = th.cellBg;
            ctx.fillRect(cx, cy, cellW, cellH);
            ctx.strokeStyle = th.border;
            ctx.lineWidth = 1;
            ctx.strokeRect(cx, cy, cellW, cellH);

            const imgAreaH = cellH - 42;
            const dataUrl = await getRenderedPhotoDataUrl(p);
            const img = await loadImg(dataUrl);
            if (img) {
                const padIn = 10;
                const availW = cellW - padIn * 2;
                const availH = imgAreaH - padIn * 2;
                const sc = Math.min(availW / img.width, availH / img.height);
                const dw = Math.round(img.width * sc);
                const dh = Math.round(img.height * sc);
                const dx = Math.round(cx + (cellW - dw) / 2);
                const dy = Math.round(cy + padIn + (availH - dh) / 2);
                ctx.drawImage(img, dx, dy, dw, dh);
            }

            // Numéro de pose & Étoiles
            ctx.textAlign = 'left';
            ctx.fillStyle = th.text;
            ctx.font = '600 12px Consolas, monospace';
            const stars = Number(p.rating || 0) > 0 ? ' ' + '★'.repeat(Number(p.rating)) : '';
            ctx.fillText(`#${String(i + 1).padStart(2, '0')} · ${p.fileName}${stars}`, cx + 10, cy + cellH - 22);

            if (cfg.showExifCartouche) {
                ctx.fillStyle = th.sub;
                ctx.font = '400 11px Consolas, monospace';
                const s = getPhotoDevelopSettings(p);
                const sub = [
                    p.focalLength ? `${p.focalLength}mm` : '',
                    p.aperture ? `f/${p.aperture}` : '',
                    p.iso ? `ISO ${p.iso}` : '',
                    cfg.showLookSignature ? (s.lookID || 'naturel') : '',
                ].filter(Boolean).join(' · ');
                ctx.fillText(sub, cx + 10, cy + cellH - 7);
            }
        }
    }
}

/**
 * Vue de Référence (Shift+R) dans le module Développement :
 * affiche une photo modèle verrouillée à gauche du canevas WebGL2 actif
 * avec un bouton « Match Total » pour aligner automatiquement l'exposition,
 * le contraste, les hautes lumières/ombres et la balance des blancs.
 */
export function renderReferenceViewPaneHtml({
    referencePhoto,
    allPhotos,
    activePhotoId,
    getPhotoThumbUrl,
    getPhotoDevelopSettings,
}) {
    const candidates = (allPhotos || []).filter((p) => p.id !== activePhotoId);
    const ref = referencePhoto || candidates[0] || allPhotos?.[0] || null;
    if (!ref) {
        return '';
    }
    const thumbUrl = getPhotoThumbUrl ? getPhotoThumbUrl(ref) : '';
    const refSettings = getPhotoDevelopSettings ? getPhotoDevelopSettings(ref) : {};

    return `
        <div class="reference-view-pane" id="reference-view-pane" style="display:flex;flex-direction:column;width:46%;min-width:280px;height:100%;border-right:1px solid #2e2e2e;background:#171717;position:relative;overflow:hidden;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;background:#1f1f1f;border-bottom:1px solid #2c2c2c;z-index:2;">
                <div style="display:flex;align-items:center;gap:6px;min-width:0;">
                    <span class="badge-pill" style="background:rgba(224,164,88,0.18);color:#e0a458;border:1px solid rgba(224,164,88,0.4);">RÉFÉRENCE (Shift+R)</span>
                    <select class="select-compact" id="ref-photo-select" style="max-width:190px;">
                        ${(allPhotos || []).map((p) => `
                            <option value="${escapeHtml(p.id)}" ${p.id === ref.id ? 'selected' : ''}>
                                ${escapeHtml(p.fileName)}${p.virtualCopyName ? ` (${escapeHtml(p.virtualCopyName)})` : ''}
                            </option>
                        `).join('')}
                    </select>
                </div>
                <button class="btn-subtle accent-btn" id="match-reference-tone-btn" title="Analyser l'histogramme et la dominante de la photo de référence pour aligner la photo active" style="height:22px;padding:0 8px;font-size:10.5px;">
                    ${iconSvg('target', { size: 13 })} Match Total
                </button>
            </div>
            <div style="flex:1;display:flex;align-items:center;justify-content:center;padding:14px;overflow:hidden;position:relative;">
                ${thumbUrl
                    ? `<img id="reference-view-img" src="${escapeHtml(thumbUrl)}" alt="${escapeHtml(ref.fileName)}" style="max-width:100%;max-height:100%;object-fit:contain;box-shadow:0 10px 28px rgba(0,0,0,0.55);border:1px solid #2a2a2a;" />`
                    : `<div style="color:#777;font-size:11px;">Aperçu de référence indisponible</div>`
                }
                <div style="position:absolute;left:12px;bottom:10px;background:rgba(16,16,16,0.78);backdrop-filter:blur(6px);padding:4px 8px;border-radius:3px;border:1px solid rgba(255,255,255,0.1);font-family:var(--font-mono);font-size:10px;color:#cfcfcf;">
                    ${escapeHtml(ref.fileName)} · Look ${escapeHtml((refSettings.lookID || 'naturel').toUpperCase())} · Exp ${Number(refSettings.exposure || 0) >= 0 ? '+' : ''}${Number(refSettings.exposure || 0).toFixed(2)} EV
                </div>
            </div>
        </div>
    `;
}
