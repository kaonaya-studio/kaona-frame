// Rendu temps réel de l'Histogramme RVB + Luminance
// et de l'éditeur interactif de Courbe des Tonalités (Spline cubique monotone de Fritsch-Carlson).

import { evaluateCurve, evaluateParametric, STRAIGHT_CURVE } from '../render/develop-preset.js';

export function drawHistogramCanvas(canvas, histData, { showClipping = false, hoveredZone = null } = {}) {
    if (!canvas || !histData) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(160, Math.floor((canvas.clientWidth || 276) * dpr));
    const h = Math.max(70, Math.floor((canvas.clientHeight || 104) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);

    // Fond gris anthracite profond
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#181818');
    bgGrad.addColorStop(1, '#121212');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Surbrillance de zone tonale au survol (Noirs | Ombres | Exposition | Hautes lumières | Blancs)
    const zoneBounds = [0, 0.15, 0.35, 0.65, 0.85, 1.0];
    if (hoveredZone !== null && hoveredZone >= 0 && hoveredZone < 5) {
        const x0 = Math.round(w * zoneBounds[hoveredZone]);
        const x1 = Math.round(w * zoneBounds[hoveredZone + 1]);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fillRect(x0, 0, x1 - x0, h);
    }

    // Repères verticaux des 5 zones tonales
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.lineWidth = 1;
    for (const frac of [0.2, 0.4, 0.6, 0.8]) {
        const x = Math.round(w * frac) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
    }

    const { red, green, blue } = histData;
    const n = red.length;
    if (!n) return;

    const padTop = 10 * dpr;
    const drawH = h - padTop;

    // Courbes RVB en mode additif 'screen' (donne automatiquement Jaune, Cyan, Magenta et Blanc à l'intersection)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    const drawSmoothChannel = (arr, fillStyle, strokeStyle) => {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let i = 0; i < n; i++) {
            const x = (i / (n - 1)) * w;
            const val = Math.pow(Math.min(1, Math.max(0, arr[i])), 0.78);
            const y = h - val * drawH;
            ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = fillStyle;
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < n; i++) {
            const x = (i / (n - 1)) * w;
            const val = Math.pow(Math.min(1, Math.max(0, arr[i])), 0.78);
            const y = h - val * drawH;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = 1.2 * dpr;
        ctx.stroke();
    };

    drawSmoothChannel(red, 'rgba(218, 58, 52, 0.52)', 'rgba(255, 92, 85, 0.92)');
    drawSmoothChannel(green, 'rgba(54, 178, 76, 0.50)', 'rgba(88, 224, 110, 0.90)');
    drawSmoothChannel(blue, 'rgba(52, 112, 228, 0.56)', 'rgba(98, 158, 255, 0.94)');

    ctx.restore();

    // Enveloppe de luminance gris clair typique d'un histogramme de développement
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * w;
        const lum = 0.2126 * red[i] + 0.7152 * green[i] + 0.0722 * blue[i];
        const val = Math.pow(Math.min(1, Math.max(0, lum)), 0.78);
        const y = h - val * drawH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(235, 238, 242, 0.65)';
    ctx.lineWidth = 1.1 * dpr;
    ctx.stroke();

    // Dégradé d'échelle tonale discret de 3px tout en bas de l'histogramme
    const rampH = Math.max(2, Math.round(2.5 * dpr));
    const ramp = ctx.createLinearGradient(0, 0, w, 0);
    ramp.addColorStop(0, '#050505');
    ramp.addColorStop(0.5, '#777777');
    ramp.addColorStop(1, '#f2f2f2');
    ctx.fillStyle = ramp;
    ctx.fillRect(0, h - rampH, w, rampH);
}

export function drawScopeCanvas(canvas, scopeData, scopeMode = 'parade') {
    if (!canvas || !scopeData) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(160, Math.floor((canvas.clientWidth || 276) * dpr));
    const h = Math.max(70, Math.floor((canvas.clientHeight || 104) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0e1015';
    ctx.fillRect(0, 0, w, h);

    if (scopeMode === 'parade') {
        const bins = scopeData.bins || 64;
        const colW = w / 3;
        const channels = [
            { arr: scopeData.paradeR, col: 'rgba(255, 86, 78, 0.85)', fill: 'rgba(255, 86, 78, 0.28)', lbl: 'R' },
            { arr: scopeData.paradeG, col: 'rgba(84, 226, 112, 0.85)', fill: 'rgba(84, 226, 112, 0.28)', lbl: 'V' },
            { arr: scopeData.paradeB, col: 'rgba(88, 156, 255, 0.88)', fill: 'rgba(88, 156, 255, 0.28)', lbl: 'B' },
        ];
        // Lignes IRE 25%, 50%, 75%
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        for (const ire of [0.25, 0.5, 0.75]) {
            const y = Math.round(h * ire) + 0.5;
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        }
        channels.forEach((ch, idx) => {
            const x0 = idx * colW;
            if (idx > 0) {
                ctx.strokeStyle = 'rgba(255,255,255,0.12)';
                ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0, h); ctx.stroke();
            }
            if (!ch.arr) return;
            ctx.beginPath();
            ctx.moveTo(x0, h);
            for (let i = 0; i < bins; i++) {
                const x = x0 + (i / Math.max(1, bins - 1)) * (colW - 4 * dpr) + 2 * dpr;
                const y = h - (1 - ch.arr[i]) * (h - 14 * dpr) - 4 * dpr;
                ctx.lineTo(x, y);
            }
            ctx.lineTo(x0 + colW, h);
            ctx.closePath();
            ctx.fillStyle = ch.fill;
            ctx.fill();

            ctx.beginPath();
            for (let i = 0; i < bins; i++) {
                const x = x0 + (i / Math.max(1, bins - 1)) * (colW - 4 * dpr) + 2 * dpr;
                const y = h - (1 - ch.arr[i]) * (h - 14 * dpr) - 4 * dpr;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = ch.col;
            ctx.lineWidth = 1.4 * dpr;
            ctx.stroke();

            ctx.fillStyle = ch.col;
            ctx.font = `700 ${Math.round(9 * dpr)}px Inter, sans-serif`;
            ctx.fillText(ch.lbl, x0 + 5 * dpr, 11 * dpr);
        });
        return;
    }

    // Mode Vectorscope Chromatique Cb/Cr + Ligne Chair (I-Line)
    const cx = w * 0.5;
    const cy = h * 0.5;
    const rad = Math.min(w, h) * 0.43;

    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.arc(cx, cy, rad * 0.5, 0, Math.PI * 2);
    ctx.moveTo(cx - rad, cy); ctx.lineTo(cx + rad, cy);
    ctx.moveTo(cx, cy - rad); ctx.lineTo(cx, cy + rad);
    ctx.stroke();

    // Ligne Chair (Skin-Tone I-Line à ~123° en Cb/Cr)
    const skinAngle = -2.14;
    ctx.strokeStyle = 'rgba(223, 213, 124, 0.72)';
    ctx.lineWidth = 1.4 * dpr;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(skinAngle) * rad, cy + Math.sin(skinAngle) * rad);
    ctx.stroke();

    // Nuage de densité chromatique 64×64
    const bins = scopeData.bins || 64;
    const grid = scopeData.vectorscope;
    if (grid) {
        let maxV = 1;
        for (let i = 0; i < grid.length; i++) {
            if (grid[i] > maxV) maxV = grid[i];
        }
        for (let by = 0; by < bins; by++) {
            for (let bx = 0; bx < bins; bx++) {
                const count = grid[by * bins + bx];
                if (!count) continue;
                const norm = Math.pow(count / maxV, 0.45);
                const px = cx + ((bx / (bins - 1)) - 0.5) * 2 * rad;
                const py = cy + ((by / (bins - 1)) - 0.5) * 2 * rad;
                ctx.fillStyle = `rgba(223, 213, 124, ${Math.min(0.95, 0.2 + norm * 0.75)})`;
                ctx.fillRect(px, py, Math.max(1.5, 2 * dpr), Math.max(1.5, 2 * dpr));
            }
        }
    }

    ctx.fillStyle = '#dfd57c';
    ctx.font = `600 ${Math.round(9 * dpr)}px Inter, sans-serif`;
    ctx.fillText(`Chair I-Line : ${Math.round((scopeData.skinLineRatio || 0) * 100)}%`, 6 * dpr, h - 5 * dpr);
}

export function drawToneCurveCanvas(canvas, settings, activeChannel = 'Master', histData = null) {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const size = Math.max(170, Math.floor((canvas.clientWidth || 216) * dpr));
    if (canvas.width !== size || canvas.height !== size) {
        canvas.width = size;
        canvas.height = size;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, size, size);

    // Fond sombre
    ctx.fillStyle = '#181818';
    ctx.fillRect(0, 0, size, size);

    // Histogramme de luminance en filigrane derrière la courbe
    if (histData && histData.green) {
        const n = histData.green.length;
        ctx.beginPath();
        ctx.moveTo(0, size);
        for (let i = 0; i < n; i++) {
            const x = (i / (n - 1)) * size;
            const lum = 0.2126 * histData.red[i] + 0.7152 * histData.green[i] + 0.0722 * histData.blue[i];
            const val = Math.pow(Math.min(1, Math.max(0, lum)), 0.8);
            ctx.lineTo(x, size - val * size * 0.82);
        }
        ctx.lineTo(size, size);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fill();
    }

    // Grille 4x4
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = 1;
    for (const f of [0.25, 0.5, 0.75]) {
        const p = Math.round(size * f) + 0.5;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, size);
        ctx.moveTo(0, p);
        ctx.lineTo(size, p);
        ctx.stroke();
    }

    // Diagonale de référence
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.lineTo(size, 0);
    ctx.stroke();

    const paramNumbers = {
        ParametricShadows: settings.parametricShadows || 0,
        ParametricDarks: settings.parametricDarks || 0,
        ParametricLights: settings.parametricLights || 0,
        ParametricHighlights: settings.parametricHighlights || 0,
        ParametricShadowSplit: settings.parametricShadowSplit ?? 25,
        ParametricMidtoneSplit: settings.parametricMidtoneSplit ?? 50,
        ParametricHighlightSplit: settings.parametricHighlightSplit ?? 75,
    };

    const channelColors = {
        Master: '#e8e8e8',
        Red: '#f25c54',
        Green: '#52cc68',
        Blue: '#5698ff',
    };

    // Canaux inactifs en arrière-plan
    for (const ch of ['Red', 'Green', 'Blue', 'Master']) {
        if (ch === activeChannel) continue;
        const pts = settings.curves?.[ch] || STRAIGHT_CURVE;
        ctx.beginPath();
        for (let i = 0; i <= 128; i++) {
            const x = i / 128;
            const y = evaluateCurve(pts, x);
            const cx = x * size;
            const cy = (1 - y) * size;
            if (i === 0) ctx.moveTo(cx, cy);
            else ctx.lineTo(cx, cy);
        }
        ctx.strokeStyle = ch === 'Master' ? 'rgba(255,255,255,0.25)' : channelColors[ch] + '48';
        ctx.lineWidth = 1.2 * dpr;
        ctx.stroke();
    }

    // Courbe du canal actif (incluant la courbe paramétrique si Master est actif)
    const activePts = settings.curves?.[activeChannel] || STRAIGHT_CURVE;
    ctx.beginPath();
    for (let i = 0; i <= 160; i++) {
        const x = i / 160;
        const baseVal = activeChannel === 'Master' ? evaluateParametric(x, paramNumbers) : x;
        const y = evaluateCurve(activePts, baseVal);
        const cx = x * size;
        const cy = (1 - y) * size;
        if (i === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
    }
    ctx.strokeStyle = channelColors[activeChannel] || '#e8e8e8';
    ctx.lineWidth = 2 * dpr;
    ctx.stroke();

    // Points de contrôle (un point tiré hors du cadre, sur le point d'être supprimé, est estompé)
    const removingIdx = Number.isInteger(canvas._curveRemovingIdx) ? canvas._curveRemovingIdx : -1;
    for (let i = 0; i < activePts.length; i++) {
        const pt = activePts[i];
        const cx = (pt.x / 255) * size;
        const cy = (1 - pt.y / 255) * size;
        ctx.globalAlpha = i === removingIdx ? 0.3 : 1;
        ctx.beginPath();
        ctx.arc(cx, cy, 4.2 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = '#181818';
        ctx.fill();
        ctx.strokeStyle = channelColors[activeChannel] || '#e8e8e8';
        ctx.lineWidth = 1.8 * dpr;
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
}

/**
 * Édition de la courbe à points, règles de l'éditeur de Kaona Lens (UI/CurveEditor.swift) :
 * - cliquer sur un point (à moins de 14 px) le saisit ; ailleurs, un point est ajouté SUR la
 *   courbe à cet endroit et suit le pointeur ;
 * - les extrémités restent en x = 0 et x = 255 (on peut les monter ou les descendre : c'est ainsi
 *   qu'on fait un noir délavé) ; un point intérieur reste à 2 niveaux au moins de ses voisins ;
 * - tirer un point intérieur à plus de 30 px au-dessus ou au-dessous du cadre le marque, et le
 *   relâcher le supprime (clic droit : suppression directe) ;
 * - double-clic : la courbe du canal revient à la diagonale.
 */
export const CURVE_REMOVE_MARGIN_PX = 30;
export const CURVE_GRAB_RADIUS_PX = 14;

export function bindToneCurveInteraction(canvas, getPoints, setPoints, onCommit) {
    if (!canvas || canvas._curveBound) return;
    canvas._curveBound = true;

    let draggingIdx = -1;
    let changed = false;

    const local = (e) => {
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(rect.width, 1);
        const h = Math.max(rect.height, 1);
        return { px: e.clientX - rect.left, py: e.clientY - rect.top, w, h };
    };
    const toPixel = (pt, w, h) => ({ px: (pt.x / 255) * w, py: (1 - pt.y / 255) * h });

    canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const { px, py, w, h } = local(e);
        const pts = getPoints().map((p) => ({ ...p }));
        let bestIdx = -1;
        let bestDist = CURVE_GRAB_RADIUS_PX;
        for (let i = 0; i < pts.length; i++) {
            const q = toPixel(pts[i], w, h);
            const d = Math.hypot(q.px - px, q.py - py);
            if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
            }
        }
        if (bestIdx >= 0) {
            draggingIdx = bestIdx;
        } else {
            const x = Math.round(Math.min(1, Math.max(0, px / w)) * 255);
            const tooClose = pts.some((p) => Math.abs(p.x - x) < 2);
            if (tooClose || x <= 0 || x >= 255) {
                draggingIdx = -1;
                return;
            }
            const y = Math.round(evaluateCurve(pts, x / 255) * 255 * 100) / 100;
            pts.push({ x, y });
            pts.sort((a, b) => a.x - b.x);
            draggingIdx = pts.findIndex((p) => p.x === x);
            changed = true;
            setPoints(pts);
        }
        canvas.setPointerCapture?.(e.pointerId);
    });

    canvas.addEventListener('pointermove', (e) => {
        if (draggingIdx < 0) return;
        const { px, py, w, h } = local(e);
        const pts = getPoints().map((p) => ({ ...p }));
        if (!pts[draggingIdx]) return;
        const isEnd = draggingIdx === 0 || draggingIdx === pts.length - 1;
        const removing = !isEnd && (py < -CURVE_REMOVE_MARGIN_PX || py > h + CURVE_REMOVE_MARGIN_PX);
        canvas._curveRemovingIdx = removing ? draggingIdx : -1;
        const y = Math.min(255, Math.max(0, (1 - py / h) * 255));
        let x = pts[draggingIdx].x;
        if (!isEnd) {
            const low = pts[draggingIdx - 1].x + 2;
            const high = pts[draggingIdx + 1].x - 2;
            x = Math.min(high, Math.max(low, Math.round((px / w) * 255)));
        }
        pts[draggingIdx] = { x, y: Math.round(y * 100) / 100 };
        changed = true;
        setPoints(pts);
    });

    const endDrag = () => {
        if (draggingIdx < 0) return;
        const idx = draggingIdx;
        draggingIdx = -1;
        const removing = canvas._curveRemovingIdx === idx;
        canvas._curveRemovingIdx = -1;
        if (removing) {
            const pts = getPoints().map((p) => ({ ...p }));
            if (idx > 0 && idx < pts.length - 1) {
                pts.splice(idx, 1);
                setPoints(pts);
                if (onCommit) onCommit('Suppression d’un point de courbe');
            }
            changed = false;
            return;
        }
        if (changed && onCommit) onCommit('Modification de la courbe tonale');
        changed = false;
    };

    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    canvas.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const { px, py, w, h } = local(e);
        const pts = getPoints().map((p) => ({ ...p }));
        let bestIdx = -1;
        let bestDist = CURVE_GRAB_RADIUS_PX + 2;
        for (let i = 1; i < pts.length - 1; i++) {
            const q = toPixel(pts[i], w, h);
            const d = Math.hypot(q.px - px, q.py - py);
            if (d < bestDist) {
                bestDist = d;
                bestIdx = i;
            }
        }
        if (bestIdx > 0) {
            pts.splice(bestIdx, 1);
            setPoints(pts);
            if (onCommit) onCommit('Suppression d’un point de courbe');
        }
    });

    canvas.addEventListener('dblclick', (e) => {
        e.preventDefault();
        draggingIdx = -1;
        changed = false;
        canvas._curveRemovingIdx = -1;
        setPoints(STRAIGHT_CURVE.map((p) => ({ ...p })));
        if (onCommit) onCommit('Réinitialisation de la courbe');
    });
}

export const HISTOGRAM_ZONES = [
    { idx: 0, key: 'blacks', label: 'Noirs', min: -100, max: 100, step: 1, sensitivity: 140 },
    { idx: 1, key: 'shadows', label: 'Ombres', min: -100, max: 100, step: 1, sensitivity: 140 },
    { idx: 2, key: 'exposure', label: 'Exposition', min: -4, max: 4, step: 0.02, sensitivity: 4.5 },
    { idx: 3, key: 'highlights', label: 'Hautes lumières', min: -100, max: 100, step: 1, sensitivity: 140 },
    { idx: 4, key: 'whites', label: 'Blancs', min: -100, max: 100, step: 1, sensitivity: 140 },
];

export function bindHistogramInteraction(canvas, { onHoverZone, getSetting, onDragSetting, onCommitSetting } = {}) {
    if (!canvas || canvas._histBound) return;
    canvas._histBound = true;

    let draggingZone = null;
    let startX = 0;
    let startVal = 0;

    const getZoneFromClientX = (clientX) => {
        const rect = canvas.getBoundingClientRect();
        const nx = Math.min(0.999, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
        if (nx < 0.15) return HISTOGRAM_ZONES[0];
        if (nx < 0.35) return HISTOGRAM_ZONES[1];
        if (nx < 0.65) return HISTOGRAM_ZONES[2];
        if (nx < 0.85) return HISTOGRAM_ZONES[3];
        return HISTOGRAM_ZONES[4];
    };

    canvas.style.cursor = 'ew-resize';

    canvas.addEventListener('pointermove', (e) => {
        if (draggingZone) {
            const rect = canvas.getBoundingClientRect();
            const dxNorm = (e.clientX - startX) / Math.max(120, rect.width);
            const rawNext = startVal + dxNorm * draggingZone.sensitivity;
            const clamped = Math.min(draggingZone.max, Math.max(draggingZone.min, rawNext));
            const rounded = draggingZone.step < 1
                ? Number(clamped.toFixed(2))
                : Math.round(clamped);
            if (onDragSetting) onDragSetting(draggingZone.key, rounded, draggingZone);
            return;
        }
        const z = getZoneFromClientX(e.clientX);
        if (onHoverZone) onHoverZone(z.idx, z);
    });

    canvas.addEventListener('pointerleave', () => {
        if (!draggingZone && onHoverZone) onHoverZone(null, null);
    });

    canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const z = getZoneFromClientX(e.clientX);
        draggingZone = z;
        startX = e.clientX;
        startVal = getSetting ? Number(getSetting(z.key) || 0) : 0;
        canvas.setPointerCapture(e.pointerId);
        if (onHoverZone) onHoverZone(z.idx, z);
    });

    const stop = () => {
        if (draggingZone) {
            const z = draggingZone;
            draggingZone = null;
            if (onCommitSetting) onCommitSetting(z.key, z.label);
        }
    };

    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
}
