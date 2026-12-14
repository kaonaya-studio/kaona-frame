/**
 * Kaona Frame — fenêtre de chargement d'un document multi-calques (onglet Edit).
 *
 * Affichée dès le clic : nom du fichier, étape, barre de progression, puis l'image aplatie du PSD
 * (stockée dans le fichier) dès qu'elle est décodée. L'interface reste fluide pendant tout le
 * chargement : le décodage tourne dans un Web Worker et les calques sont construits un par un.
 */

import { iconSvg } from './icons.js';
import { mountProgressRing } from '../services/kaona-kit-bridge.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function formatSize(bytes, fr) {
    if (!bytes) return '';
    const mb = bytes / (1024 * 1024);
    return mb >= 1 ? `${mb.toFixed(mb >= 100 ? 0 : 1)} ${fr ? 'Mo' : 'MB'}` : `${Math.round(bytes / 1024)} ${fr ? 'Ko' : 'KB'}`;
}

/** Aperçu réduit de l'image aplatie (≤ 640 px) sans passer par un canevas pleine définition. */
function drawCompositePreview(target, rgba, w, h) {
    if (!rgba || !(w > 0) || !(h > 0) || rgba.length !== w * h * 4) return false;
    const max = 640;
    const k = Math.min(1, max / Math.max(w, h));
    const tw = Math.max(1, Math.round(w * k));
    const th = Math.max(1, Math.round(h * k));
    const step = 1 / k;
    const out = new Uint8ClampedArray(tw * th * 4);
    for (let y = 0; y < th; y++) {
        const sy = Math.min(h - 1, Math.floor((y + 0.5) * step));
        for (let x = 0; x < tw; x++) {
            const sx = Math.min(w - 1, Math.floor((x + 0.5) * step));
            const si = (sy * w + sx) * 4;
            const di = (y * tw + x) * 4;
            out[di] = rgba[si];
            out[di + 1] = rgba[si + 1];
            out[di + 2] = rgba[si + 2];
            out[di + 3] = rgba[si + 3];
        }
    }
    target.width = tw;
    target.height = th;
    target.getContext('2d').putImageData(new ImageData(out, tw, th), 0, 0);
    return true;
}

export function showPsdLoadingPanel({ name, bytes = 0, lang = 'en' } = {}) {
    const fr = lang === 'fr';
    const el = document.createElement('div');
    el.className = 'k-psd-loading';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = `
        <div class="k-psd-loading-card">
            <div class="k-psd-loading-preview"><canvas aria-hidden="true"></canvas><span class="k-psd-loading-icon">${iconSvg('layers', { size: 28 })}</span></div>
            <div class="k-psd-loading-body">
                <strong class="k-psd-loading-name">${esc(name)}</strong>
                <span class="k-psd-loading-step">${esc(fr ? `Lecture du document${bytes ? ` · ${formatSize(bytes, fr)}` : ''}…` : `Reading document${bytes ? ` · ${formatSize(bytes, fr)}` : ''}…`)}</span>
                <div class="k-psd-loading-bar"><i class="is-indeterminate"></i></div>
            </div>
        </div>`;
    document.body.appendChild(el);
    const step = el.querySelector('.k-psd-loading-step');
    const bar = el.querySelector('.k-psd-loading-bar > i');
    const preview = el.querySelector('canvas');
    const ringHost = el.querySelector('.k-psd-loading-icon');
    const progressRing = ringHost ? mountProgressRing(ringHost, { max: 24, value: 0, label: name || 'Loading' }) : null;
    let previewDone = false;

    return {
        update(pr) {
            if (!pr) return;
            if (!previewDone && pr.decoded) {
                const d = pr.decoded;
                previewDone = drawCompositePreview(preview, d.compositeRgba, d.width, d.height);
                if (previewDone) el.classList.add('has-preview');
            }
            if (pr.stage === 'layers' && pr.total) {
                bar.classList.remove('is-indeterminate');
                const pct = Math.round((pr.done / pr.total) * 100);
                bar.style.width = `${pct}%`;
                progressRing?.update(pr.done / pr.total, `${pct}%`);
                step.textContent = fr
                    ? `Calques ${pr.done} / ${pr.total} · ${pr.decoded?.width || ''} × ${pr.decoded?.height || ''} px`
                    : `Layers ${pr.done} / ${pr.total} · ${pr.decoded?.width || ''} × ${pr.decoded?.height || ''} px`;
            } else if (pr.stage === 'decoded') {
                progressRing?.update(0.25);
                step.textContent = fr ? 'Préparation des calques…' : 'Preparing layers…';
            }
        },
        close() {
            progressRing?.destroy();
            el.classList.add('is-closing');
            setTimeout(() => el.remove(), 160);
        },
    };
}
