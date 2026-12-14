// Moteur géométrique de Manipulation Directe sur le Canevas & Guides « Safe Zones » (Chantier #2 — Kaona Create v1.11.0).
//
// Calibré pixel-pour-pixel sur les équations GLSL de `LAYER_FRAG` (`engine.js`) :
//   - `P(v_uv) = (v_uv - 0.5) * vec2(aspect, 1.0)` avec `v_uv = vec2(domU, 1.0 - domV)`
//   - `p = rot(-u_rotation) * (P(v_uv) - u_offset) / u_scale`
//   - `u_offset = (layer.x, layer.y)`, `u_scale = layer.scale`, `u_rotation = layer.rotation * PI / 180`
//   - En CSS DOM (`+Y` vers le bas), une rotation shader `+deg` correspond exactement à `rotate(-deg)`.

export const SAFE_ZONE_PRESETS = [
    {
        id: 'off',
        icon: '📐',
        shortLabel: 'Guides Off',
        label: 'Aucun guide / Safe Zones Off',
        labelFr: 'Guides : Aucun',
        labelEn: 'Guides: Off',
        dangerZones: [],
        guides: [],
    },
    {
        id: 'tiktok',
        icon: '📱',
        shortLabel: 'TikTok',
        label: 'TikTok 9:16 · Zones UI interdites',
        labelFr: 'TikTok 9:16',
        labelEn: 'TikTok 9:16',
        dangerZones: [
            { x: 0, y: 0, w: 1, h: 0.115, label: 'Barre recherche / Onglets TikTok' },
            { x: 0.82, y: 0.36, w: 0.18, h: 0.42, label: 'Likes / Commentaires / Partage' },
            { x: 0, y: 0.78, w: 1, h: 0.22, label: 'Description, Son & Barre de navigation' },
        ],
        guides: [
            { axis: 'x', pos: 0.5, dashed: true },
        ],
    },
    {
        id: 'reels',
        icon: '📸',
        shortLabel: 'Reels',
        label: 'Instagram Reels 9:16 · Zones UI',
        labelFr: 'IG Reels 9:16',
        labelEn: 'IG Reels 9:16',
        dangerZones: [
            { x: 0, y: 0, w: 1, h: 0.105, label: 'En-tête Reels / Appareil photo' },
            { x: 0.84, y: 0.44, w: 0.16, h: 0.38, label: 'Actions Reels (Cœur / Coms)' },
            { x: 0, y: 0.79, w: 1, h: 0.21, label: 'Compte, Légende & Audio Reels' },
        ],
        guides: [
            { axis: 'x', pos: 0.5, dashed: true },
        ],
    },
    {
        id: 'shorts',
        icon: '▶️',
        shortLabel: 'Shorts',
        label: 'YouTube Shorts 9:16 · Zones UI',
        labelFr: 'YouTube Shorts',
        labelEn: 'YouTube Shorts',
        dangerZones: [
            { x: 0, y: 0, w: 1, h: 0.095, label: 'Barre supérieure Shorts' },
            { x: 0.83, y: 0.38, w: 0.17, h: 0.42, label: 'Pouces / Commentaires / Remix' },
            { x: 0, y: 0.79, w: 1, h: 0.21, label: 'Chaîne, Bouton S’abonner & Titre' },
        ],
        guides: [
            { axis: 'x', pos: 0.5, dashed: true },
        ],
    },
    {
        id: 'spotifyCanvas',
        icon: '🎵',
        shortLabel: 'Spotify Canvas',
        label: 'Spotify Canvas 9:16 (3–8s) · Lecteur',
        labelFr: 'Spotify Canvas',
        labelEn: 'Spotify Canvas',
        dangerZones: [
            { x: 0, y: 0, w: 1, h: 0.11, label: 'Barre supérieure Spotify' },
            { x: 0, y: 0.66, w: 1, h: 0.34, label: 'Titre, Artiste, Scrubber & Contrôles Lecture' },
        ],
        guides: [
            { axis: 'x', pos: 0.5, dashed: true },
            { axis: 'y', pos: 0.385, dashed: true },
        ],
    },
    {
        id: 'thirds',
        icon: '⊞',
        shortLabel: 'Tiers 3×3',
        label: 'Grille des Tiers (3×3) & Centre',
        labelFr: 'Règle des Tiers 3×3',
        labelEn: 'Rule of Thirds 3×3',
        dangerZones: [],
        guides: [
            { axis: 'x', pos: 1 / 3, dashed: false },
            { axis: 'x', pos: 2 / 3, dashed: false },
            { axis: 'y', pos: 1 / 3, dashed: false },
            { axis: 'y', pos: 2 / 3, dashed: false },
            { axis: 'x', pos: 0.5, dashed: true },
            { axis: 'y', pos: 0.5, dashed: true },
        ],
    },
    {
        id: 'broadcast',
        icon: '🎬',
        shortLabel: 'Cinéma / EBU',
        label: 'Broadcast Safe (90% / 93%) & Scope 2.39:1',
        labelFr: 'Cinéma & TV (EBU 90%)',
        labelEn: 'Broadcast & Cinema (EBU 90%)',
        dangerZones: [
            { x: 0, y: 0, w: 1, h: 0.128, label: 'Scope 2.39:1', subtle: true },
            { x: 0, y: 0.872, w: 1, h: 0.128, label: 'Scope 2.39:1', subtle: true },
        ],
        safeRects: [
            { x: 0.035, y: 0.035, w: 0.93, h: 0.93, label: 'Action Safe 93%' },
            { x: 0.05, y: 0.05, w: 0.90, h: 0.90, label: 'Title Safe 90%' },
        ],
        guides: [
            { axis: 'x', pos: 0.5, dashed: true },
            { axis: 'y', pos: 0.5, dashed: true },
        ],
    },
];

export const SAFE_ZONE_BY_ID = Object.fromEntries(SAFE_ZONE_PRESETS.map((p) => [p.id, p]));

export function normalizeAngleDeg(deg) {
    let d = Number(deg) || 0;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
}

function rotate2D(dx, dy, rad) {
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return {
        x: dx * c - dy * s,
        y: dx * s + dy * c,
    };
}

/**
 * Calcule la boîte englobante orientée (OBB) d'un calque en pixels dans le rectangle du canevas,
 * ainsi que les coordonnées exactes de ses 4 poignées de coin et de sa poignée de rotation.
 */
export function computeLayerStageBounds(layer, stageWidthPx, stageHeightPx, { mediaAspect = null } = {}) {
    const w = Math.max(1, Number(stageWidthPx) || 1);
    const h = Math.max(1, Number(stageHeightPx) || 1);
    const stageAspect = w / h;

    if (!layer || typeof layer !== 'object') return null;

    const scale = Math.max(0.05, Number(layer.scale ?? 1) || 1);
    const rotationDeg = normalizeAngleDeg(layer.rotation ?? 0);
    // En CSS DOM (+Y vers le bas), u_rotation positif tourne dans le sens anti-horaire (-rotationDeg)
    const cssRotRad = (-rotationDeg * Math.PI) / 180;

    const offsetX = Number(layer.x ?? 0) || 0;
    const offsetY = Number(layer.y ?? 0) || 0;

    let baseFracW = 1;
    let baseFracH = 1;
    if (layer.fit === 'contain' && Number(mediaAspect) > 0.01) {
        if (mediaAspect > stageAspect) {
            baseFracW = 1;
            baseFracH = stageAspect / mediaAspect;
        } else {
            baseFracH = 1;
            baseFracW = mediaAspect / stageAspect;
        }
    }

    const cL = Math.min(0.9, Math.max(0, Number(layer.cropLeft ?? 0) || 0));
    const cR = Math.min(0.9, Math.max(0, Number(layer.cropRight ?? 0) || 0));
    const cT = Math.min(0.9, Math.max(0, Number(layer.cropTop ?? 0) || 0));
    const cB = Math.min(0.9, Math.max(0, Number(layer.cropBottom ?? 0) || 0));

    // Pour un calque `lyrics`, le texte occupe un bandeau autour de `posY` (par défaut 0.78)
    let localMinU = cL;
    let localMaxU = Math.max(cL + 0.04, 1 - cR);
    let localMinV = cT;
    let localMaxV = Math.max(cT + 0.04, 1 - cB);

    if (layer.kind === 'lyrics') {
        const py = Math.min(0.96, Math.max(0.04, Number(layer.posY ?? 0.78)));
        const bandHalfH = Math.min(0.28, Math.max(0.09, Number(layer.fontSize ?? 0.068) * 1.9));
        localMinU = 0.08;
        localMaxU = 0.92;
        localMinV = Math.max(0.02, py - bandHalfH);
        localMaxV = Math.min(0.98, py + bandHalfH);
    }

    // Centre local de la zone visible dans [-0.5..+0.5] avant rotation/échelle
    const localCenterU = ((localMinU + localMaxU) * 0.5 - 0.5) * baseFracW;
    const localCenterV = ((localMinV + localMaxV) * 0.5 - 0.5) * baseFracH;
    const fracW = Math.max(0.04, (localMaxU - localMinU) * baseFracW);
    const fracH = Math.max(0.04, (localMaxV - localMinV) * baseFracH);

    const anchorPxX = (0.5 + offsetX / Math.max(1e-3, stageAspect)) * w;
    const anchorPxY = (0.5 - offsetY) * h;

    const localOffsetPx = rotate2D(localCenterU * w * scale, localCenterV * h * scale, cssRotRad);
    const cxPx = anchorPxX + localOffsetPx.x;
    const cyPx = anchorPxY + localOffsetPx.y;

    const boxW = Math.max(24, fracW * w * scale);
    const boxH = Math.max(24, fracH * h * scale);
    const hw = boxW * 0.5;
    const hh = boxH * 0.5;

    const toWorld = (lx, ly) => {
        const r = rotate2D(lx, ly, cssRotRad);
        return { x: cxPx + r.x, y: cyPx + r.y };
    };

    const corners = {
        nw: toWorld(-hw, -hh),
        ne: toWorld(hw, -hh),
        se: toWorld(hw, hh),
        sw: toWorld(-hw, hh),
    };
    const topMid = toWorld(0, -hh);
    const rotHandle = toWorld(0, -hh - 24);

    return {
        layerId: layer.id,
        anchorPxX,
        anchorPxY,
        cxPx,
        cyPx,
        boxW,
        boxH,
        hw,
        hh,
        scale,
        rotationDeg,
        cssRotateDeg: -rotationDeg,
        stageAspect,
        corners,
        topMid,
        rotHandle,
    };
}

/**
 * Teste si un point `(pxX, pxY)` en pixels dans le canevas tombe à l'intérieur de la boîte orientée `bounds`.
 */
export function pointInLayerStageBounds(pxX, pxY, bounds, paddingPx = 6) {
    if (!bounds) return false;
    const dx = pxX - bounds.cxPx;
    const dy = pxY - bounds.cyPx;
    // Rotation inverse de `cssRotateDeg` (= +rotationDeg en radians)
    const invRad = (bounds.rotationDeg * Math.PI) / 180;
    const local = rotate2D(dx, dy, invRad);
    return (
        Math.abs(local.x) <= bounds.hw + paddingPx
        && Math.abs(local.y) <= bounds.hh + paddingPx
    );
}

/**
 * Sélection directe au clic sur le canevas (parcours du calque le plus haut vers l'arrière-plan).
 */
export function hitTestStageLayers(
    layersBottomToTop,
    pxX,
    pxY,
    stageWidthPx,
    stageHeightPx,
    { mediaAspects = {}, isRenderedFn = null } = {},
) {
    if (!Array.isArray(layersBottomToTop) || layersBottomToTop.length === 0) return null;
    for (let i = layersBottomToTop.length - 1; i >= 0; i--) {
        const layer = layersBottomToTop[i];
        if (!layer) continue;
        if (typeof isRenderedFn === 'function') {
            if (!isRenderedFn(layer, layersBottomToTop)) continue;
        } else if (!layer.visible) {
            continue;
        }
        const bounds = computeLayerStageBounds(layer, stageWidthPx, stageHeightPx, {
            mediaAspect: mediaAspects?.[layer.id] || null,
        });
        if (pointInLayerStageBounds(pxX, pxY, bounds, 4)) {
            return layer;
        }
    }
    return null;
}

/**
 * Magnétisme intelligent (Smart Guides) lors du déplacement d'un calque :
 * aimante sur le centre `(0, 0)` ainsi que sur les lignes des tiers `(1/3, 2/3)` du format actif.
 */
export function snapLayerPosition(nx, ny, stageAspect = 16 / 9, { threshold = 0.026, enableThirds = true } = {}) {
    const aspect = Math.max(0.1, Number(stageAspect) || 1);
    let x = Number(nx) || 0;
    let y = Number(ny) || 0;
    let guideU = null;
    let guideV = null;

    const xTargets = [{ val: 0, u: 0.5 }];
    const yTargets = [{ val: 0, v: 0.5 }];
    if (enableThirds) {
        xTargets.push(
            { val: -aspect / 6, u: 1 / 3 },
            { val: aspect / 6, u: 2 / 3 },
        );
        yTargets.push(
            { val: 1 / 6, v: 1 / 3 },
            { val: -1 / 6, v: 2 / 3 },
        );
    }

    let bestDx = threshold * aspect;
    for (const cand of xTargets) {
        const d = Math.abs(x - cand.val);
        if (d <= bestDx) {
            bestDx = d;
            x = cand.val;
            guideU = cand.u;
        }
    }

    let bestDy = threshold;
    for (const cand of yTargets) {
        const d = Math.abs(y - cand.val);
        if (d <= bestDy) {
            bestDy = d;
            y = cand.val;
            guideV = cand.v;
        }
    }

    return {
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        guideU,
        guideV,
    };
}

/**
 * Magnétisme angulaire sur les multiples de 45° (`0°, ±45°, ±90°, ±135°, ±180°`).
 */
export function snapRotationDegrees(rawDeg, thresholdDeg = 3.5) {
    const norm = normalizeAngleDeg(rawDeg);
    const snapAngles = [-180, -135, -90, -45, 0, 45, 90, 135, 180];
    for (const target of snapAngles) {
        if (Math.abs(norm - target) <= thresholdDeg) {
            return { deg: target === -180 ? 180 : target, snapped: true };
        }
    }
    return { deg: Number(norm.toFixed(1)), snapped: false };
}
