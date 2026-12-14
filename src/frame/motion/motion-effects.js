// Effets « Détection », « Cathodique chaud » et « Tunnel » de Motion, et modèles prêts à l'emploi.
//
// - Détection : des cadres fins, étiquettes techniques et lignes de liaison suivent les zones
//   lumineuses de l'image, façon interface de scan / suivi d'objets. L'analyse se fait sur une
//   miniature de la source (48 colonnes), les cibles sont suivies d'une image à l'autre puis
//   dessinées sur un calque transparent que le shader de Motion superpose (aperçu et export).
// - Le glitch (tranches horizontales décalées) et l'écran cathodique (trame de points RGB,
//   lueur chaude) sont calculés dans le shader (motion-renderer.js) ; ce module ne porte que
//   leurs réglages.
//
// Tout ce qui ne dépend pas du DOM (repérage, suivi, réglages) est pur et testé par `npm run check`.

/** Réglages des effets : clé, borne haute, valeur par défaut. Source unique pour l'interface et la sauvegarde. */
export const EFFECT_PARAMS = Object.freeze([
    { key: 'detect', label: 'motion.detect', max: 1, def: 0 },
    { key: 'glitch', label: 'motion.glitch', max: 1, def: 0 },
    { key: 'crt', label: 'motion.crt', max: 1, def: 0 },
    { key: 'crtDot', label: 'motion.crtDot', min: 2, max: 14, def: 6 },
    { key: 'tunnel', label: 'motion.tunnel', max: 1, def: 0 },
    { key: 'tunnelSpeed', label: 'motion.tunnelSpeed', max: 3, def: 1 },
    // Film Kaona (src/render/film) : dosage du look film choisi, grain, gate weave, scintillement.
    { key: 'filmMix', label: 'motion.filmMix', max: 1, def: 1 },
    { key: 'filmGrain', label: 'motion.filmGrain', max: 3, def: 1 },
    { key: 'filmWeave', label: 'motion.filmWeave', max: 3, def: 0 },
    { key: 'filmFlicker', label: 'motion.filmFlicker', max: 3, def: 0 },
]);

export const EFFECT_DEFAULTS = Object.freeze(Object.fromEntries(EFFECT_PARAMS.map((p) => [p.key, p.def])));

/** Modèles : un réglage complet de Motion (LUT conservée), à appliquer d'un clic. */
export const MOTION_TEMPLATES = Object.freeze([
    {
        id: 'detection-scan',
        label: 'motion.templateDetection',
        params: { lutMix: 1, bloom: 0.7, halation: 0.25, grain: 0.04, detect: 1, glitch: 0.35, crt: 0, crtDot: 6, tunnel: 0, tunnelSpeed: 1, filmMix: 1, filmGrain: 1, filmWeave: 0, filmFlicker: 0 },
    },
    {
        id: 'warm-crt',
        label: 'motion.templateCrt',
        params: { lutMix: 1, bloom: 0.55, halation: 0.35, grain: 0.03, detect: 0, glitch: 0, crt: 1, crtDot: 6, tunnel: 0, tunnelSpeed: 1, filmMix: 1, filmGrain: 1, filmWeave: 0, filmFlicker: 0 },
    },
    {
        id: 'spectrum-tunnel',
        label: 'motion.templateTunnel',
        params: { lutMix: 1, bloom: 1.1, halation: 0.2, grain: 0.02, detect: 0, glitch: 0, crt: 0, crtDot: 6, tunnel: 1, tunnelSpeed: 0.7, filmMix: 1, filmGrain: 1, filmWeave: 0, filmFlicker: 0 },
    },
]);

export function getTemplate(id) {
    return MOTION_TEMPLATES.find((tpl) => tpl.id === id) || null;
}

const clampNum = (v, lo, hi, def) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};

/** Look film de Motion (identifiant de film-looks.js) ou 'none'. */
export function sanitizeFilmLook(v, known = []) {
    const id = typeof v === 'string' ? v.slice(0, 64) : 'none';
    return id === 'none' || known.includes(id) ? id : 'none';
}

/** Réglages d'effets lus depuis une sauvegarde : bornés, valeurs par défaut si absents. */
export function sanitizeEffectParams(p = {}) {
    const out = {};
    for (const def of EFFECT_PARAMS) out[def.key] = clampNum(p?.[def.key], def.min ?? 0, def.max, def.def);
    return out;
}

// --- Repérage des zones lumineuses -------------------------------------------------------------

/**
 * Cherche les zones lumineuses d'une miniature en luminance (valeurs 0..1, `gw × gh`).
 * Renvoie au plus `count` cibles `{ x, y, w, h, score }`, coordonnées normalisées 0..1
 * (y vers le bas), de la plus lumineuse à la moins lumineuse.
 */
export function findHotspots(luma, gw, gh, { count = 6, minDistance = 0.12 } = {}) {
    const n = gw * gh;
    if (!luma || luma.length < n || n === 0) return [];
    let sum = 0;
    let sum2 = 0;
    for (let i = 0; i < n; i++) { sum += luma[i]; sum2 += luma[i] * luma[i]; }
    const mean = sum / n;
    const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
    const threshold = Math.max(0.16, mean + 0.5 * std);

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
            let k = 0;
            let xx = p.gx;
            let yy = p.gy;
            while (k < 8) {
                xx += dx; yy += dy;
                if (xx < 0 || yy < 0 || xx >= gw || yy >= gh || luma[yy * gw + xx] < cut) break;
                k++;
            }
            return k;
        };
        const w = (reach(-1, 0) + reach(1, 0) + 1.5) / gw;
        const h = (reach(0, -1) + reach(0, 1) + 1.5) / gh;
        out.push({ x, y, w: Math.min(0.3, w), h: Math.min(0.3, h), score: p.v });
        if (out.length >= count) break;
    }
    return out;
}

// --- Suivi d'une image à l'autre ---------------------------------------------------------------

const TRACK_WORDS = ['NODE', 'SIGNAL', 'TRACE', 'CORE', 'FLARE', 'ORBIT', 'PULSE', 'VECTOR'];

/**
 * Suivi déterministe : chaque cible reprend la piste la plus proche (sinon une nouvelle piste),
 * la position est lissée, une piste non revue depuis `holdSec` disparaît.
 * `state` = `{ tracks, nextId, lastTime }` (renvoyé mis à jour, l'original n'est pas modifié).
 */
export function updateTracks(state, hotspots, time, { holdSec = 0.45, smoothing = 0.4, maxJump = 0.18 } = {}) {
    const prev = state && Number.isFinite(state.lastTime) && time >= state.lastTime && time - state.lastTime < 0.6
        ? state
        : { tracks: [], nextId: 1, lastTime: time };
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
                lastSeen: time,
                matched: true,
            });
        } else {
            const id = nextId++;
            tracks.push({
                id,
                x: h.x, y: h.y, w: h.w, h: h.h,
                born: time,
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

// --- Dessin du calque (DOM) --------------------------------------------------------------------

/**
 * Dessine les cadres, étiquettes et liaisons sur `ctx` (canvas transparent de `width × height`).
 * Les coordonnées des pistes sont celles de la sortie (0..1), déjà ajustées au cadrage.
 */
export function drawDetectionOverlay(ctx, tracks, { width, height, time = 0, amount = 1, settled = false } = {}) {
    ctx.clearRect(0, 0, width, height);
    if (!tracks.length || amount <= 0) return;
    const s = height / 1080;
    const lw = Math.max(1, 1.6 * s);
    const font = Math.max(9, Math.round(20 * s));
    ctx.save();
    ctx.globalAlpha = Math.min(1, 0.35 + amount * 0.65);
    ctx.lineWidth = lw;
    ctx.strokeStyle = 'rgba(236, 242, 255, 0.92)';
    ctx.fillStyle = 'rgba(236, 242, 255, 0.95)';
    ctx.shadowColor = 'rgba(170, 200, 255, 0.85)';
    ctx.shadowBlur = 8 * s;
    ctx.font = `${font}px "JetBrains Mono", "Cascadia Mono", Consolas, monospace`;
    ctx.textBaseline = 'alphabetic';

    const pts = tracks.map((tr) => ({ ...tr, px: tr.x * width, py: tr.y * height }));

    // Liaisons fines entre cibles voisines (dans l'ordre d'apparition).
    const ordered = [...pts].sort((a, b) => a.id - b.id);
    ctx.globalAlpha *= 0.7;
    ctx.beginPath();
    for (let i = 1; i < ordered.length; i++) {
        ctx.moveTo(ordered[i - 1].px, ordered[i - 1].py);
        ctx.lineTo(ordered[i].px, ordered[i].py);
    }
    ctx.stroke();
    ctx.globalAlpha /= 0.7;

    for (const tr of pts) {
        const age = time - tr.born;
        // Les cadres « se posent » en 0,25 s ; image arrêtée (aperçu en pause) : directement en place.
        const appear = settled ? 1 : Math.min(1, Math.max(0, age / 0.25));
        const bw = Math.max(28 * s, tr.w * width) * (1.35 - 0.35 * appear);
        const bh = Math.max(28 * s, tr.h * height) * (1.35 - 0.35 * appear);
        const x0 = tr.px - bw / 2;
        const y0 = tr.py - bh / 2;
        const style = tr.id % 3;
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
        // Point central.
        ctx.fillRect(tr.px - lw, tr.py - lw, lw * 2, lw * 2);

        // Étiquette : nom + coordonnées en pixels de sortie, qui défilent en apparaissant.
        const name = `${tr.word}-${tr.code}`;
        const coords = `X0 ${Math.round(tr.px)}  Y0 ${Math.round(tr.py)}`;
        const shown = Math.ceil(name.length * appear);
        const lx = x0;
        const ly = y0 - 8 * s - font;
        if (tr.id % 4 === 1) {
            // Une étiquette sur quatre en négatif, pour rythmer.
            const tw = ctx.measureText(name).width;
            ctx.fillRect(lx - 3 * s, ly - font * 0.85, tw + 6 * s, font * 1.1);
            ctx.save();
            ctx.shadowBlur = 0;
            ctx.fillStyle = 'rgba(8, 10, 18, 0.95)';
            ctx.fillText(name.slice(0, shown), lx, ly);
            ctx.restore();
        } else {
            ctx.fillText(name.slice(0, shown), lx, ly);
        }
        ctx.save();
        ctx.globalAlpha *= 0.65;
        ctx.font = `${Math.round(font * 0.8)}px "JetBrains Mono", "Cascadia Mono", Consolas, monospace`;
        ctx.fillText(coords, lx, ly + font * 0.95);
        ctx.restore();
    }
    ctx.restore();
}

/**
 * Calque de détection prêt à l'emploi : analyse la source, suit les cibles et dessine le calque
 * à la taille de sortie. `update()` renvoie le canvas du calque, ou `null` si l'effet est coupé.
 */
export function createDetectionLayer() {
    const GW = 48;
    let grid = null;
    let gridCtx = null;
    let layer = null;
    let layerCtx = null;
    let state = null;

    return {
        reset() { state = null; },
        /** `settled` : image arrêtée (aperçu en pause), cadres et étiquettes affichés en entier. */
        update(source, time, outW, outH, params, { settled = false } = {}) {
            const amount = Number(params?.detect) || 0;
            if (amount <= 0 || !source || typeof document === 'undefined') { state = null; return null; }
            const sw = source.videoWidth || source.naturalWidth || source.width || 0;
            const sh = source.videoHeight || source.naturalHeight || source.height || 0;
            if (!(sw > 0 && sh > 0 && outW > 0 && outH > 0)) return null;
            const gh = Math.max(8, Math.min(64, Math.round(GW * sh / sw)));
            if (!grid) {
                grid = document.createElement('canvas');
                gridCtx = grid.getContext('2d', { willReadFrequently: true });
            }
            if (grid.width !== GW || grid.height !== gh) { grid.width = GW; grid.height = gh; }
            let data;
            try {
                gridCtx.drawImage(source, 0, 0, GW, gh);
                data = gridCtx.getImageData(0, 0, GW, gh).data;
            } catch {
                return null;
            }
            const luma = new Float32Array(GW * gh);
            for (let i = 0; i < luma.length; i++) {
                luma[i] = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
            }
            const count = 1 + Math.round(5 * Math.min(1, amount));
            const spots = findHotspots(luma, GW, gh, { count });
            state = updateTracks(state, spots, time);

            // Source contenue dans la sortie : mêmes bandes noires que le shader.
            const src = sw / sh;
            const dst = outW / outH;
            const fx = Math.min(1, src / dst);
            const fy = Math.min(1, dst / src);
            const mapped = state.tracks.map((tr) => ({
                ...tr,
                x: (tr.x - 0.5) * fx + 0.5,
                y: (tr.y - 0.5) * fy + 0.5,
                w: tr.w * fx,
                h: tr.h * fy,
            }));

            if (!layer) {
                layer = document.createElement('canvas');
                layerCtx = layer.getContext('2d');
            }
            if (layer.width !== outW || layer.height !== outH) { layer.width = outW; layer.height = outH; }
            drawDetectionOverlay(layerCtx, mapped, { width: outW, height: outH, time, amount, settled });
            return layer;
        },
    };
}
