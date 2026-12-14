/**
 * Kaona Frame — fenêtre de filtre en direct (Layers).
 *
 * Fenêtre en verre, déplaçable par son en-tête (glass-ui.js), sans assombrir l'image : le
 * filtre s'applique au calque pendant qu'on règle les curseurs. Entrée = Appliquer,
 * Échap = Annuler. Annuler, fermer ou changer d'onglet rend les pixels d'origine ; seul
 * « Appliquer » écrit une étape d'historique.
 */

import { LIVE_FILTERS, blendThroughMask, haloToRgba8 } from '../studio/live-filters.js';
import { iconSvg } from './icons.js';
import { getCurrentLanguage } from '../services/i18n.js';

let active = null;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function isLiveFilterOpen() {
    return Boolean(active);
}

/** Ferme la fenêtre en rendant les pixels d'origine (sans historique). */
export function cancelLiveFilter() {
    if (!active) return;
    active.finish(false);
}

/**
 * @param {object} opts
 * @param {'gaussian'|'sharpen'|'noise'|'film'|'diffusion'|'prisme'|'objectif'} opts.kind
 * @param {HTMLCanvasElement} opts.canvas   Canevas du calque (modifié en place pour l'aperçu).
 * @param {string} opts.layerName
 * @param {Uint8Array|null} [opts.mask]     Sélection à la taille du calque (0-255), ou null.
 * @param {() => void} opts.onPreview       Redessine le document (aperçu).
 * @param {(label: string) => void} opts.onCommit  Historique + rendu après « Appliquer ».
 * @param {() => void} [opts.onCancel]
 */
export function openLiveFilterWindow({ kind, canvas, layerName, mask = null, initialValues = null, editing = false, onPreview, onCommit, onCancel }) {
    const def = LIVE_FILTERS[kind];
    if (!def || !canvas) return null;
    cancelLiveFilter();
    const fr = getCurrentLanguage() === 'fr';
    const L = (o) => (fr ? o.fr : o.en);
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const original = ctx.getImageData(0, 0, w, h);
    const origData = new Uint8ClampedArray(original.data);
    // Filtre déjà appliqué qu'on rouvre : ses réglages remplacent les valeurs par défaut.
    const values = Object.fromEntries(def.params.map((p) => [p.key, initialValues && initialValues[p.key] !== undefined ? initialValues[p.key] : p.value]));
    let previewOn = true;

    const fmt = (p, v) => (p.type === 'check' || p.type === 'select' ? '' : `${Number(v).toLocaleString(fr ? 'fr-FR' : 'en-US', { maximumFractionDigits: p.step < 1 ? 1 : 0 })}${p.unit ? ` ${p.unit}` : ''}`);
    const optLabel = (o) => esc(fr ? o.fr : o.en);
    const rows = def.params.map((p) => (p.type === 'select' ? `
        <div class="k-live-row k-live-select-row">
            <div class="k-live-row-head"><span>${esc(L(p))}</span></div>
            <select class="form-select" data-live-param="${esc(p.key)}">${p.options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(values[p.key]) ? 'selected' : ''}>${optLabel(o)}</option>`).join('')}</select>
        </div>` : p.type === 'check' ? `
        <label class="k-live-check"><input type="checkbox" data-live-param="${esc(p.key)}" ${values[p.key] ? 'checked' : ''} /> ${esc(L(p))}</label>` : `
        <div class="k-live-row">
            <div class="k-live-row-head"><span>${esc(L(p))}</span><output data-live-out="${esc(p.key)}">${esc(fmt(p, values[p.key]))}</output></div>
            <input type="range" data-live-param="${esc(p.key)}" min="${p.min}" max="${p.max}" step="${p.step}" value="${values[p.key]}" />
        </div>`)).join('');

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop k-live-backdrop';
    backdrop.id = 'k-live-filter-backdrop';
    backdrop.innerHTML = `
        <div class="modal-card k-live-filter" role="dialog" aria-label="${esc(L(def))}" style="width:340px;">
            <div class="modal-head">
                <h3>${iconSvg(def.icon, { size: 15 })}<span>${esc(L(def))}</span></h3>
                <button type="button" class="icon-btn" data-live-close aria-label="${fr ? 'Annuler' : 'Cancel'}">${iconSvg('x', { size: 15 })}</button>
            </div>
            <div class="modal-body">
                <div class="k-live-hint">${esc(fr ? `Calque « ${layerName} »${mask ? ' · sélection' : ''}` : `Layer “${layerName}”${mask ? ' · selection' : ''}`)}</div>
                ${rows}
                <label class="k-live-check"><input type="checkbox" data-live-preview checked /> ${fr ? 'Aperçu' : 'Preview'}</label>
            </div>
            <div class="modal-foot">
                <button type="button" class="btn" data-live-cancel>${fr ? 'Annuler' : 'Cancel'}</button>
                <button type="button" class="btn btn-primary" data-live-apply>${editing ? (fr ? 'Mettre à jour' : 'Update') : (fr ? 'Appliquer' : 'Apply')}</button>
            </div>
        </div>`;
    document.body.appendChild(backdrop);
    const card = backdrop.querySelector('.modal-card');
    // Placée en haut à droite de la zone de travail, loin du centre de l'image.
    const vw = window.innerWidth || 1280;
    card.classList.add('k-dragged');
    card.style.left = `${Math.max(12, vw - 340 - 360)}px`;
    card.style.top = '150px';

    // Halos (Lueur profonde, Halation) sans sélection : le halo réduit est calculé sur le processeur,
    // puis agrandi et fusionné en mode écran par le canevas (GPU). Plus de calcul pixel par pixel
    // de toute la photo à chaque mouvement de curseur.
    const gpuHalo = typeof def.halo === 'function' && !mask;
    let origCanvas = null;
    let smallCanvas = null;
    if (gpuHalo) {
        origCanvas = document.createElement('canvas');
        origCanvas.width = w;
        origCanvas.height = h;
        origCanvas.getContext('2d').putImageData(original, 0, 0);
        smallCanvas = document.createElement('canvas');
    }
    const drawHalo = () => {
        const halo = def.halo(origData, w, h, values);
        smallCanvas.width = halo.w;
        smallCanvas.height = halo.h;
        smallCanvas.getContext('2d').putImageData(new ImageData(haloToRgba8(halo), halo.w, halo.h), 0, 0);
        ctx.save();
        ctx.globalCompositeOperation = 'copy';
        ctx.drawImage(origCanvas, 0, 0);
        ctx.globalCompositeOperation = 'screen';
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(smallCanvas, 0, 0, w, h);
        // Le halo ne doit pas remplir les zones transparentes du calque.
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(origCanvas, 0, 0);
        ctx.restore();
    };
    const restoreOriginal = () => {
        if (origCanvas) {
            ctx.save();
            ctx.globalCompositeOperation = 'copy';
            ctx.drawImage(origCanvas, 0, 0);
            ctx.restore();
        } else {
            original.data.set(origData);
            ctx.putImageData(original, 0, 0);
        }
    };

    let raf = 0;
    let lastRun = 0;
    const render = () => {
        raf = 0;
        lastRun = performance.now();
        if (gpuHalo) {
            if (previewOn) drawHalo();
            else restoreOriginal();
            onPreview?.();
            return;
        }
        let next = origData;
        if (previewOn) {
            try {
                const out = def.run(origData, w, h, values);
                next = blendThroughMask(origData, out, mask);
            } catch (err) {
                console.warn('[Filtre en direct]', err);
            }
        }
        original.data.set(next);
        ctx.putImageData(original, 0, 0);
        onPreview?.();
    };
    const schedule = () => {
        if (raf) return;
        // Calques très grands : on laisse respirer l'interface entre deux calculs.
        const wait = Math.max(0, 60 - (performance.now() - lastRun));
        raf = requestAnimationFrame(() => setTimeout(render, w * h > 6e6 ? wait : 0));
    };

    backdrop.querySelectorAll('[data-live-param]').forEach((input) => {
        input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', () => {
            const p = def.params.find((x) => x.key === input.dataset.liveParam);
            values[p.key] = p.type === 'check' ? input.checked : (p.type === 'select' ? input.value : Number(input.value));
            const out = backdrop.querySelector(`[data-live-out="${p.key}"]`);
            if (out) out.textContent = fmt(p, values[p.key]);
            if (typeof def.onChange === 'function') {
                // Un réglage peut en entraîner d'autres (look → pellicule, tirage, format).
                const next = def.onChange(p.key, { ...values });
                for (const q of def.params) {
                    if (next[q.key] === undefined || next[q.key] === values[q.key]) continue;
                    values[q.key] = next[q.key];
                    const el = backdrop.querySelector(`[data-live-param="${q.key}"]`);
                    if (el) el.value = String(next[q.key]);
                }
            }
            schedule();
        });
    });
    backdrop.querySelector('[data-live-preview]')?.addEventListener('change', (e) => {
        previewOn = e.target.checked;
        schedule();
    });

    const onKey = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            finish(false);
        } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
            e.preventDefault();
            e.stopImmediatePropagation();
            finish(true);
        }
    };
    window.addEventListener('keydown', onKey, true);

    function finish(apply) {
        if (!active) return;
        active = null;
        if (raf) cancelAnimationFrame(raf);
        window.removeEventListener('keydown', onKey, true);
        if (apply) {
            if (!previewOn) {
                previewOn = true;
            }
            if (gpuHalo) {
                drawHalo();
            } else {
                const out = def.run(origData, w, h, values);
                original.data.set(blendThroughMask(origData, out, mask));
                ctx.putImageData(original, 0, 0);
            }
            backdrop.remove();
            const summary = def.params.filter((p) => p.type !== 'check' && p.type !== 'select').map((p) => fmt(p, values[p.key])).join(', ');
            onCommit?.(`${L(def)}${summary ? ` (${summary})` : ''}`, { ...values }, L(def));
        } else {
            restoreOriginal();
            backdrop.remove();
            onCancel?.();
            onPreview?.();
        }
    }

    backdrop.querySelector('[data-live-apply]').addEventListener('click', () => finish(true));
    backdrop.querySelector('[data-live-cancel]').addEventListener('click', () => finish(false));
    backdrop.querySelector('[data-live-close]').addEventListener('click', () => finish(false));

    active = { finish };
    render();
    backdrop.querySelector('[data-live-param]')?.focus({ preventScroll: true });
    return active;
}

/**
 * Applique un filtre en direct à un canevas sans fenêtre (recalcul des filtres modifiables).
 * Même calcul que la fenêtre : halo fusionné par le canevas pour Lueur profonde / Halation, sinon le
 * calcul du filtre, à travers la sélection enregistrée.
 */
export function applyLiveFilterToCanvas(kind, canvas, values, mask = null) {
    const def = LIVE_FILTERS[kind];
    if (!def || !canvas) return false;
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const img = ctx.getImageData(0, 0, w, h);
    const orig = new Uint8ClampedArray(img.data);
    const full = Object.fromEntries(def.params.map((p) => [p.key, values && values[p.key] !== undefined ? values[p.key] : p.value]));
    if (typeof def.halo === 'function' && !mask) {
        const origCanvas = document.createElement('canvas');
        origCanvas.width = w;
        origCanvas.height = h;
        origCanvas.getContext('2d').putImageData(img, 0, 0);
        const halo = def.halo(orig, w, h, full);
        const small = document.createElement('canvas');
        small.width = halo.w;
        small.height = halo.h;
        small.getContext('2d').putImageData(new ImageData(haloToRgba8(halo), halo.w, halo.h), 0, 0);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(small, 0, 0, w, h);
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(origCanvas, 0, 0);
        ctx.restore();
        return true;
    }
    const out = def.run(orig, w, h, full);
    img.data.set(blendThroughMask(orig, out, mask));
    ctx.putImageData(img, 0, 0);
    return true;
}
