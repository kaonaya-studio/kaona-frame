// Calque « Détection » (`layer.kind === 'detection'`) : un balayage façon interface de repérage.
//
// Le calque regarde l'image formée par les calques placés en dessous de lui (engine.js la réduit
// sur le GPU à une grille de `DETECTION_GRID` colonnes et la relit), y cherche les zones les plus
// lumineuses, les suit d'une image à l'autre et dessine par-dessus des cadres de visée, des
// étiquettes qui s'écrivent et des liaisons fines entre les cibles.
//
// Tout ce fichier est sans dépendance, et le dessin passe par un Canvas 2D ou un OffscreenCanvas :
// il fonctionne pareil dans l'aperçu et dans `export.worker.js`.

export const DETECTION_GRID = 48;

export const DETECTION_MAX_COUNT = 16;

/** Formes des cadres : `mixed` (coins, cadre, cadre et satellites selon la cible), ou une seule. */
export const DETECTION_BOX_STYLES = Object.freeze(['mixed', 'corners', 'frame', 'satellites']);
/** Liaisons : `chain` (dans l'ordre d'apparition), `nearest` (chaque cible à sa plus proche), `mesh` (toutes). */
export const DETECTION_LINK_MODES = Object.freeze(['chain', 'nearest', 'mesh']);

// Sans réglage enregistré, le calque garde exactement son allure d'origine.
export const DETECTION_DEFAULTS = Object.freeze({
    detectCount: 6,
    detectSensitivity: 0.5,
    detectColor: '#ecf2ff',
    detectLabels: true,
    detectLinks: true,
    detectHold: 0.45,
    detectBoxes: true,
    detectBoxStyle: 'mixed',
    detectBoxScale: 1,
    detectPoints: true,
    detectPointSize: 1,
    detectLineWidth: 1,
    detectOpacity: 1,
    detectGlow: 1,
    detectLabelName: true,
    detectLabelConf: false,
    detectLabelId: false,
    detectLabelCoords: true,
    detectFontSize: 1,
    detectLinkMode: 'chain',
    detectMinSize: 0,
});

const clamp = (v, lo, hi, def) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
    return Math.min(hi, Math.max(lo, n));
};

/** Réglages du calque, bornés (valeurs d'un vieux projet ou d'une archive incluses). */
export function detectionSettings(layer = {}) {
    const d = DETECTION_DEFAULTS;
    const color = typeof layer.detectColor === 'string' && /^#[0-9a-f]{6}$/i.test(layer.detectColor)
        ? layer.detectColor
        : d.detectColor;
    const bool = (key) => (layer[key] !== undefined ? Boolean(layer[key]) : d[key]);
    const pick = (key, list) => (list.includes(layer[key]) ? layer[key] : d[key]);
    return {
        count: Math.round(clamp(layer.detectCount, 1, DETECTION_MAX_COUNT, d.detectCount)),
        sensitivity: clamp(layer.detectSensitivity, 0, 1, d.detectSensitivity),
        color,
        labels: bool('detectLabels'),
        links: bool('detectLinks'),
        hold: clamp(layer.detectHold, 0.1, 2, d.detectHold),
        boxes: bool('detectBoxes'),
        boxStyle: pick('detectBoxStyle', DETECTION_BOX_STYLES),
        boxScale: clamp(layer.detectBoxScale, 0.5, 2.5, d.detectBoxScale),
        points: bool('detectPoints'),
        pointSize: clamp(layer.detectPointSize, 0.5, 5, d.detectPointSize),
        lineWidth: clamp(layer.detectLineWidth, 0.25, 5, d.detectLineWidth),
        opacity: clamp(layer.detectOpacity, 0.05, 1, d.detectOpacity),
        glow: clamp(layer.detectGlow, 0, 3, d.detectGlow),
        labelName: bool('detectLabelName'),
        labelConf: bool('detectLabelConf'),
        labelId: bool('detectLabelId'),
        labelCoords: bool('detectLabelCoords'),
        fontSize: clamp(layer.detectFontSize, 0.5, 3, d.detectFontSize),
        linkMode: pick('detectLinkMode', DETECTION_LINK_MODES),
        minSize: clamp(layer.detectMinSize, 0, 0.2, d.detectMinSize),
    };
}

/**
 * Luminance 0..1 d'une image RGBA `w × h`. `flipY` : lignes stockées de bas en haut (lecture
 * d'un framebuffer WebGL), remises de haut en bas.
 */
export function lumaFromRgba(rgba, w, h, { flipY = false } = {}) {
    const out = new Float32Array(w * h);
    if (!rgba || rgba.length < w * h * 4) return out;
    for (let y = 0; y < h; y++) {
        const row = flipY ? h - 1 - y : y;
        for (let x = 0; x < w; x++) {
            const i = (row * w + x) * 4;
            out[y * w + x] = (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;
        }
    }
    return out;
}

/**
 * Cherche les zones lumineuses d'une grille de luminance (valeurs 0..1, `gw × gh`).
 * Renvoie au plus `count` cibles `{ x, y, w, h, score }`, coordonnées normalisées 0..1
 * (y vers le bas), de la plus lumineuse à la moins lumineuse. `sensitivity` (0..1) abaisse le
 * seuil : à 1, des zones à peine plus claires que la moyenne sont retenues.
 */
export function findHotspots(luma, gw, gh, { count = 6, minDistance = 0.12, sensitivity = 0.5 } = {}) {
    const n = gw * gh;
    if (!luma || luma.length < n || n === 0) return [];
    let sum = 0;
    let sum2 = 0;
    for (let i = 0; i < n; i++) { sum += luma[i]; sum2 += luma[i] * luma[i]; }
    const mean = sum / n;
    const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
    const k = 1.2 - 1.4 * clamp(sensitivity, 0, 1, 0.5);
    const threshold = Math.max(0.08 + 0.08 * k, mean + k * std);

    // Maxima locaux (voisinage 5 × 5) au-dessus du seuil.
    const peaks = [];
    for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
            const v = luma[y * gw + x];
            if (v < threshold) continue;
            let isMax = true;
            for (let dy = -2; dy <= 2 && isMax; dy++) {
                for (let dx = -2; dx <= 2; dx++) {
                    if (!dx && !dy) continue;
                    const xx = x + dx;
                    const yy = y + dy;
                    if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
                    const o = luma[yy * gw + xx];
                    // À égalité, le premier pixel rencontré gagne (plateaux).
                    if (o > v || (o === v && (yy < y || (yy === y && xx < x)))) { isMax = false; break; }
                }
            }
            if (isMax) peaks.push({ gx: x, gy: y, v });
        }
    }
    peaks.sort((a, b) => b.v - a.v || a.gy - b.gy || a.gx - b.gx);

    const aspect = gw / gh;
    const out = [];
    for (const p of peaks) {
        const x = (p.gx + 0.5) / gw;
        const y = (p.gy + 0.5) / gh;
        if (out.some((q) => Math.hypot((q.x - x) * aspect, q.y - y) < minDistance)) continue;
        // Étendue : jusqu'où la luminance reste au-dessus de 55 % du pic, dans chaque direction.
        const cut = Math.max(threshold, p.v * 0.55);
        const reach = (dx, dy) => {
            let steps = 0;
            let xx = p.gx;
            let yy = p.gy;
            while (steps < 8) {
                xx += dx; yy += dy;
                if (xx < 0 || yy < 0 || xx >= gw || yy >= gh || luma[yy * gw + xx] < cut) break;
                steps++;
            }
            return steps;
        };
        const w = (reach(-1, 0) + reach(1, 0) + 1.5) / gw;
        const h = (reach(0, -1) + reach(0, 1) + 1.5) / gh;
        out.push({ x, y, w: Math.min(0.3, w), h: Math.min(0.3, h), score: p.v });
        if (out.length >= count) break;
    }
    return out;
}

const TRACK_WORDS = ['NODE', 'SIGNAL', 'TRACE', 'CORE', 'FLARE', 'ORBIT', 'PULSE', 'VECTOR'];

/**
 * Suivi déterministe : chaque cible reprend la piste la plus proche (sinon une nouvelle piste),
 * la position est lissée, une piste non revue depuis `holdSec` disparaît.
 * `state` = `{ tracks, nextId, lastTime }` (renvoyé mis à jour, l'original n'est pas modifié).
 * Un saut dans le temps (retour en arrière, déplacement de la tête de lecture) repart de zéro,
 * et les cibles trouvées alors sont affichées d'emblée en entier.
 */
export function updateTracks(state, hotspots, time, { holdSec = 0.45, smoothing = 0.4, maxJump = 0.18 } = {}) {
    const continues = Boolean(state && Number.isFinite(state.lastTime) && time >= state.lastTime && time - state.lastTime < 0.6);
    const prev = continues ? state : { tracks: [], nextId: 1, lastTime: time };
    const tracks = prev.tracks.map((tr) => ({ ...tr, matched: false }));
    let nextId = prev.nextId;
    for (const h of hotspots) {
        let best = null;
        let bestD = maxJump;
        for (const tr of tracks) {
            if (tr.matched) continue;
            const d = Math.hypot(tr.x - h.x, tr.y - h.y);
            if (d < bestD) { bestD = d; best = tr; }
        }
        if (best) {
            const k = smoothing;
            Object.assign(best, {
                x: best.x + (h.x - best.x) * (1 - k),
                y: best.y + (h.y - best.y) * (1 - k),
                w: best.w + (h.w - best.w) * (1 - k),
                h: best.h + (h.h - best.h) * (1 - k),
                score: (Number.isFinite(best.score) ? best.score : h.score || 0) * k + (h.score || 0) * (1 - k),
                lastSeen: time,
                matched: true,
            });
        } else {
            const id = nextId++;
            tracks.push({
                id,
                x: h.x, y: h.y, w: h.w, h: h.h,
                score: h.score || 0,
                born: continues ? time : time - 1,
                lastSeen: time,
                word: TRACK_WORDS[(id * 5) % TRACK_WORDS.length],
                code: 12000 + ((id * 7919) % 300),
                matched: true,
            });
        }
    }
    return {
        tracks: tracks.filter((tr) => time - tr.lastSeen <= holdSec).map(({ matched, ...tr }) => tr),
        nextId,
        lastTime: time,
    };
}

function hexToRgbTriplet(hex) {
    const n = parseInt(String(hex).slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Paires de cibles à relier selon `mode` (`chain`, `nearest`, `mesh`), sans doublon. */
export function detectionLinkPairs(pts, mode = 'chain') {
    if (pts.length < 2) return [];
    if (mode === 'mesh') {
        const out = [];
        for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) out.push([pts[i], pts[j]]);
        return out;
    }
    if (mode === 'nearest') {
        const seen = new Set();
        const out = [];
        for (const a of pts) {
            let best = null;
            let bestD = Infinity;
            for (const b of pts) {
                if (b === a) continue;
                const d = Math.hypot(a.px - b.px, a.py - b.py);
                if (d < bestD) { bestD = d; best = b; }
            }
            const key = [a.id, best.id].sort((x, y) => x - y).join(':');
            if (!seen.has(key)) { seen.add(key); out.push([a, best]); }
        }
        return out;
    }
    // Chaîne, dans l'ordre d'apparition.
    const ordered = [...pts].sort((a, b) => a.id - b.id);
    const out = [];
    for (let i = 1; i < ordered.length; i++) out.push([ordered[i - 1], ordered[i]]);
    return out;
}

/**
 * Texte de l'étiquette d'une cible : `head` = nom de classe, ID et/ou confiance (selon les
 * options), `sub` = coordonnées en pixels de sortie. Une partie masquée est une chaîne vide.
 */
export function detectionLabelLines(tr, { name = true, id = false, conf = false, coords = true } = {}) {
    const head = [];
    if (name) head.push(`${tr.word}-${tr.code}`);
    if (id) head.push(`ID ${String(tr.id).padStart(2, '0')}`);
    if (conf) head.push(`${Math.round(Math.min(1, Math.max(0, Number(tr.score) || 0)) * 100)}%`);
    const sub = coords ? `X0 ${Math.round(tr.px)}  Y0 ${Math.round(tr.py)}` : '';
    return { head: head.join('  '), sub };
}

/**
 * Dessine cadres, étiquettes et liaisons sur `ctx` (calque transparent de `width × height`).
 * Les coordonnées des pistes sont normalisées 0..1 dans la sortie. `opts` reprend les réglages
 * de `detectionSettings` ; une option absente garde l'allure d'origine.
 */
export function drawDetectionOverlay(ctx, tracks, opts = {}) {
    const {
        width, height, time = 0, color = '#ecf2ff', labels = true, links = true,
        boxes = true, boxStyle = 'mixed', boxScale = 1, points = true, pointSize = 1, lineWidth = 1,
        opacity = 1, glow = 1, labelName = true, labelConf = false, labelId = false, labelCoords = true,
        fontSize = 1, linkMode = 'chain',
    } = opts;
    ctx.clearRect(0, 0, width, height);
    if (!tracks.length) return;
    const [r, g, b] = hexToRgbTriplet(color);
    const s = height / 1080;
    const lw = Math.max(1, 1.6 * s) * lineWidth;
    const dot = Math.max(1, 1.6 * s) * pointSize;
    const font = Math.max(9, Math.round(20 * s * fontSize));
    const mono = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace';
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.lineWidth = lw;
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.92)`;
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.95)`;
    ctx.shadowColor = `rgba(${Math.round(r * 0.72)}, ${Math.round(g * 0.82)}, ${b}, 0.85)`;
    ctx.shadowBlur = 8 * s * glow;
    ctx.font = `${font}px ${mono}`;
    ctx.textBaseline = 'alphabetic';

    const pts = tracks.map((tr) => ({ ...tr, px: tr.x * width, py: tr.y * height }));

    if (links && pts.length > 1) {
        const pairs = detectionLinkPairs(pts, linkMode);
        ctx.save();
        ctx.globalAlpha = 0.7 * opacity;
        ctx.beginPath();
        for (const [p0, p1] of pairs) {
            ctx.moveTo(p0.px, p0.py);
            ctx.lineTo(p1.px, p1.py);
        }
        ctx.stroke();
        ctx.restore();
    }

    const showHead = labelName || labelId || labelConf;
    for (const tr of pts) {
        // Les cadres « se posent » en 0,25 s.
        const appear = Math.min(1, Math.max(0, (time - tr.born) / 0.25));
        const bw = Math.max(28 * s, tr.w * width) * boxScale * (1.35 - 0.35 * appear);
        const bh = Math.max(28 * s, tr.h * height) * boxScale * (1.35 - 0.35 * appear);
        const x0 = tr.px - bw / 2;
        const y0 = tr.py - bh / 2;
        if (boxes) {
            const style = boxStyle === 'corners' ? 0 : boxStyle === 'frame' ? 1 : boxStyle === 'satellites' ? 2 : tr.id % 3;
            if (style === 0) {
                // Coins seuls (viseur).
                const c = Math.min(bw, bh) * 0.28;
                ctx.beginPath();
                for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x0 + bw, y0, -1, 1], [x0, y0 + bh, 1, -1], [x0 + bw, y0 + bh, -1, -1]]) {
                    ctx.moveTo(cx + sx * c, cy);
                    ctx.lineTo(cx, cy);
                    ctx.lineTo(cx, cy + sy * c);
                }
                ctx.stroke();
            } else {
                ctx.strokeRect(x0, y0, bw, bh);
                if (style === 2) {
                    // Petits carrés satellites, comme des sous-détections.
                    const q = 9 * s;
                    for (let k = 0; k < 3; k++) {
                        const a = tr.id * 1.7 + k * 2.1;
                        ctx.strokeRect(tr.px + Math.cos(a) * bw * 0.45 - q / 2, tr.py + Math.sin(a) * bh * 0.45 - q / 2, q, q);
                    }
                }
            }
        }
        // Point central.
        if (points) ctx.fillRect(tr.px - dot, tr.py - dot, dot * 2, dot * 2);

        if (!labels || (!showHead && !labelCoords)) continue;
        // Étiquette : nom (et/ou ID, confiance) puis coordonnées en pixels de sortie ; le nom
        // s'écrit en apparaissant.
        const { head, sub } = detectionLabelLines(tr, { name: labelName, id: labelId, conf: labelConf, coords: labelCoords });
        const lx = x0;
        const ly = y0 - 8 * s - font;
        if (head) {
            const shown = Math.ceil(head.length * appear);
            if (tr.id % 4 === 1) {
                // Une étiquette sur quatre en négatif, pour rythmer.
                const tw = ctx.measureText(head).width;
                ctx.fillRect(lx - 3 * s, ly - font * 0.85, tw + 6 * s, font * 1.1);
                ctx.save();
                ctx.shadowBlur = 0;
                ctx.fillStyle = 'rgba(8, 10, 18, 0.95)';
                ctx.fillText(head.slice(0, shown), lx, ly);
                ctx.restore();
            } else {
                ctx.fillText(head.slice(0, shown), lx, ly);
            }
        }
        if (sub) {
            ctx.save();
            ctx.globalAlpha = 0.65 * opacity;
            ctx.font = `${Math.round(font * 0.8)}px ${mono}`;
            ctx.fillText(sub, lx, head ? ly + font * 0.95 : ly);
            ctx.restore();
        }
    }
    ctx.restore();
}

/**
 * Une image du calque : repère les cibles dans `luma` (grille `gw × gh` de l'image en dessous),
 * met à jour le suivi et dessine. `cacheEntry` = résultat précédent pour ce calque (canvas et
 * état du suivi réutilisés). Renvoie `{ canvas, state, tracks }`, ou `null` sans canvas possible.
 */
export function renderDetectionCanvas(layer, t, luma, gw, gh, width, height, cacheEntry = null) {
    let canvas = cacheEntry?.canvas;
    if (!canvas) {
        if (typeof OffscreenCanvas !== 'undefined') canvas = new OffscreenCanvas(width, height);
        else if (typeof document !== 'undefined') canvas = document.createElement('canvas');
        else return null;
        canvas._kaonaStillCanvas = false;
    }
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const cfg = detectionSettings(layer);
    // Taille minimale : les taches plus petites sont ignorées (on en cherche davantage pour
    // garder le nombre de cibles demandé).
    const found = findHotspots(luma, gw, gh, { count: cfg.minSize > 0 ? DETECTION_MAX_COUNT * 2 : cfg.count, sensitivity: cfg.sensitivity });
    const spots = (cfg.minSize > 0 ? found.filter((h) => Math.max(h.w, h.h) >= cfg.minSize) : found).slice(0, cfg.count);
    const state = updateTracks(cacheEntry?.state || null, spots, t, { holdSec: cfg.hold });
    drawDetectionOverlay(ctx, state.tracks, { ...cfg, width, height, time: t });
    return { canvas, state, tracks: state.tracks };
}
