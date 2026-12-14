// Kaona Create v1.8.0 — Interactive Pen Tool & Keyframed Spline Rotoscoping Engine
// Pure JS + OffscreenCanvas / Canvas2D + Node-safe CPU scanline fallback.
// Zero external dependencies; runs identically in Browser, Electron, Export Worker & Node tests.

export const DEFAULT_ROTO_MASK = Object.freeze({
    enabled: false,
    closed: true,
    smooth: true,
    smoothTension: 0.5,
    feather: 0.035,     // 0..0.4 normalized to min(width, height)
    expand: 0.0,        // -0.25..0.25 normalized choke (<0) / expand (>0)
    invert: false,
    combineMode: 'intersect', // 'intersect' (garbage matte with AI Cutout), 'add', 'subtract'
    vertices: [],       // [{ x: 0..1, y: 0..1 }] in layer source UV space (0,0 top-left -> 1,1 bottom-right)
    keyframes: [],      // [{ t: number, vertices: [{ x, y }] }] sorted ascending by t
});

function clamp01(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(1, n));
}

function clampCoord(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0.5;
    return Math.max(-0.5, Math.min(1.5, n));
}

export function sanitizeRotoVertices(vertices) {
    if (!Array.isArray(vertices)) return [];
    return vertices
        .filter((pt) => pt && Number.isFinite(Number(pt.x)) && Number.isFinite(Number(pt.y)))
        .map((pt) => ({
            x: Number(clampCoord(pt.x).toFixed(4)),
            y: Number(clampCoord(pt.y).toFixed(4)),
        }));
}

export function normalizeRotoMask(mask) {
    const m = mask && typeof mask === 'object' ? mask : {};
    const vertices = sanitizeRotoVertices(m.vertices);
    const keyframes = Array.isArray(m.keyframes)
        ? m.keyframes
            .filter((kf) => kf && Number.isFinite(Number(kf.t)) && Array.isArray(kf.vertices))
            .map((kf) => ({
                t: Number(Math.max(0, Number(kf.t)).toFixed(3)),
                vertices: sanitizeRotoVertices(kf.vertices),
            }))
            .filter((kf) => kf.vertices.length > 0)
            .sort((a, b) => a.t - b.t)
        : [];
    const combineMode = m.combineMode === 'add' || m.combineMode === 'subtract' ? m.combineMode : 'intersect';
    return {
        enabled: Boolean(m.enabled),
        closed: m.closed !== false,
        smooth: m.smooth !== false,
        smoothTension: Math.max(0, Math.min(1, Number(m.smoothTension ?? 0.5))),
        feather: Math.max(0, Math.min(0.4, Number(m.feather ?? 0.035))),
        expand: Math.max(-0.25, Math.min(0.25, Number(m.expand ?? 0))),
        invert: Boolean(m.invert),
        combineMode,
        vertices,
        keyframes,
    };
}

function resampleVertexRing(pts, targetCount) {
    if (!pts.length || targetCount <= 0) return [];
    if (pts.length === targetCount) return pts;
    if (pts.length === 1) {
        return Array.from({ length: targetCount }, () => ({ x: pts[0].x, y: pts[0].y }));
    }
    const out = [];
    const n = pts.length;
    for (let i = 0; i < targetCount; i++) {
        const u = (i / Math.max(1, targetCount - 1)) * (n - 1);
        const idx = Math.min(n - 2, Math.floor(u));
        const f = u - idx;
        out.push({
            x: pts[idx].x + (pts[idx + 1].x - pts[idx].x) * f,
            y: pts[idx].y + (pts[idx + 1].y - pts[idx].y) * f,
        });
    }
    return out;
}

/**
 * Evaluates keyframed roto vertices at timeline position `t` (seconds),
 * smoothly interpolating vertex positions between surrounding keyframes.
 */
export function evaluateRotoVerticesAtTime(mask, t = 0) {
    const norm = normalizeRotoMask(mask);
    const kfs = norm.keyframes;
    if (!kfs.length) return norm.vertices;
    if (kfs.length === 1 || t <= kfs[0].t) return kfs[0].vertices;
    const last = kfs[kfs.length - 1];
    if (t >= last.t) return last.vertices;

    let idx = 0;
    while (idx < kfs.length - 2 && kfs[idx + 1].t < t) idx++;
    const kfA = kfs[idx];
    const kfB = kfs[idx + 1];
    const span = Math.max(1e-6, kfB.t - kfA.t);
    const rawAlpha = clamp01((t - kfA.t) / span);
    // Smoothstep easing for natural organic roto motion
    const alpha = rawAlpha * rawAlpha * (3 - 2 * rawAlpha);

    const count = Math.max(kfA.vertices.length, kfB.vertices.length);
    const ptsA = kfA.vertices.length === count ? kfA.vertices : resampleVertexRing(kfA.vertices, count);
    const ptsB = kfB.vertices.length === count ? kfB.vertices : resampleVertexRing(kfB.vertices, count);

    return ptsA.map((pa, i) => ({
        x: pa.x + (ptsB[i].x - pa.x) * alpha,
        y: pa.y + (ptsB[i].y - pa.y) * alpha,
    }));
}

/**
 * Inserts or updates a Roto shape keyframe at time `t` (seconds).
 */
export function upsertRotoKeyframe(mask, t = 0, vertices = null, epsilon = 0.045) {
    const norm = normalizeRotoMask(mask);
    const pts = sanitizeRotoVertices(vertices ?? norm.vertices);
    if (!pts.length) return norm;
    const timeVal = Number(Math.max(0, Number(t) || 0).toFixed(3));
    const nextKfs = [...norm.keyframes];
    const existingIdx = nextKfs.findIndex((kf) => Math.abs(kf.t - timeVal) <= epsilon);
    if (existingIdx >= 0) {
        nextKfs[existingIdx] = { t: timeVal, vertices: pts };
    } else {
        nextKfs.push({ t: timeVal, vertices: pts });
        nextKfs.sort((a, b) => a.t - b.t);
    }
    return {
        ...norm,
        enabled: true,
        vertices: pts,
        keyframes: nextKfs,
    };
}

export function deleteRotoKeyframeAt(mask, t = 0, epsilon = 0.08) {
    const norm = normalizeRotoMask(mask);
    const nextKfs = norm.keyframes.filter((kf) => Math.abs(kf.t - Number(t || 0)) > epsilon);
    return {
        ...norm,
        keyframes: nextKfs,
    };
}

/**
 * Samples a closed or open Catmull-Rom / Cardinal spline through `vertices`
 * into a dense polygon suitable for SVG rendering and Canvas2D / scanline filling.
 */
export function sampleRotoSplinePoints(
    vertices,
    closed = true,
    smooth = true,
    tension = 0.5,
    subdivisions = 10,
) {
    const pts = sanitizeRotoVertices(vertices);
    if (pts.length < 3 || !smooth || subdivisions <= 1) return pts;

    const n = pts.length;
    const tau = Math.max(0.05, Math.min(0.95, Number(tension ?? 0.5)));
    const out = [];
    const segCount = closed ? n : n - 1;

    const getPt = (idx) => {
        if (closed) return pts[((idx % n) + n) % n];
        return pts[Math.max(0, Math.min(n - 1, idx))];
    };

    for (let i = 0; i < segCount; i++) {
        const p0 = getPt(i - 1);
        const p1 = getPt(i);
        const p2 = getPt(i + 1);
        const p3 = getPt(i + 2);
        for (let s = 0; s < subdivisions; s++) {
            const u = s / subdivisions;
            const u2 = u * u;
            const u3 = u2 * u;
            const m1x = tau * (p2.x - p0.x);
            const m1y = tau * (p2.y - p0.y);
            const m2x = tau * (p3.x - p1.x);
            const m2y = tau * (p3.y - p1.y);
            const h00 = 2 * u3 - 3 * u2 + 1;
            const h10 = u3 - 2 * u2 + u;
            const h01 = -2 * u3 + 3 * u2;
            const h11 = u3 - u2;
            out.push({
                x: h00 * p1.x + h10 * m1x + h01 * p2.x + h11 * m2x,
                y: h00 * p1.y + h10 * m1y + h01 * p2.y + h11 * m2y,
            });
        }
    }
    if (!closed) {
        out.push(pts[n - 1]);
    }
    return out;
}

/**
 *Converts stage normalized coordinates `(stageU, stageV)` in `[0..1]×[0..1]` (top-left origin)
 * to layer local source UV `(u, v)` in `[0..1]×[0..1]` (top-left origin), matching `LAYER_FRAG`.
 */
export function stagePointToLayerUv(stageU, stageV, layer = {}, stageAspect = 16 / 9, srcAspect = 16 / 9) {
    const a = Math.max(0.1, Number(stageAspect) || 16 / 9);
    const sa = Math.max(0.1, Number(srcAspect) || a);
    const fitContain = layer?.fit === 'contain';
    const h = fitContain ? Math.min(1.0, a / sa) : Math.max(1.0, a / sa);
    const scale = Math.max(1e-3, Number(layer?.scale ?? 1));
    const rotRad = -((Number(layer?.rotation || 0) * Math.PI) / 180);
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);

    // WebGL v_uv has y=0 at bottom, whereas stageV has y=0 at top:
    const vUvX = Number(stageU);
    const vUvY = 1.0 - Number(stageV);
    const dx = (vUvX - 0.5) * a - Number(layer?.x || 0);
    const dy = (vUvY - 0.5) - Number(layer?.y || 0);

    // GLSL mat2(c, s, -s, c) * v: column 0 is (c, s), column 1 is (-s, c) -> (c*dx - s*dy, s*dx + c*dy)
    const px = (cosR * dx - sinR * dy) / scale;
    const py = (sinR * dx + cosR * dy) / scale;

    const u = px / (sa * h) + 0.5;
    const v = 0.5 - py / h;
    return { x: Number(u.toFixed(4)), y: Number(v.toFixed(4)) };
}

/**
 * Inverse of `stagePointToLayerUv`: projects a layer UV `(u, v)` back onto stage `[0..1]×[0..1]`.
 */
export function layerUvToStagePoint(u, v, layer = {}, stageAspect = 16 / 9, srcAspect = 16 / 9) {
    const a = Math.max(0.1, Number(stageAspect) || 16 / 9);
    const sa = Math.max(0.1, Number(srcAspect) || a);
    const fitContain = layer?.fit === 'contain';
    const h = fitContain ? Math.min(1.0, a / sa) : Math.max(1.0, a / sa);
    const scale = Math.max(1e-3, Number(layer?.scale ?? 1));
    const rotRad = (Number(layer?.rotation || 0) * Math.PI) / 180;
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);

    const px = (Number(u) - 0.5) * sa * h * scale;
    const py = (0.5 - Number(v)) * h * scale;

    // Inverse of GLSL rot(-angle): rot(+angle) = (cosR*px - sinR*py, sinR*px + cosR*py)
    const worldX = cosR * px - sinR * py + Number(layer?.x || 0);
    const worldY = sinR * px + cosR * py + Number(layer?.y || 0);

    const vUvX = worldX / a + 0.5;
    const vUvY = worldY + 0.5;
    return { x: vUvX, y: 1.0 - vUvY };
}

/**
 * Ray-casting point-in-polygon check + signed boundary distance (for pure CPU/Node rasterization).
 */
export function pointInPolygon(px, py, poly) {
    if (!Array.isArray(poly) || poly.length < 3) return false;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i].x;
        const yi = poly[i].y;
        const xj = poly[j].x;
        const yj = poly[j].y;
        const intersect = ((yi > py) !== (yj > py))
            && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

function minDistanceToPolygonEdges(px, py, poly) {
    let minSq = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const ax = poly[j].x;
        const ay = poly[j].y;
        const bx = poly[i].x;
        const by = poly[i].y;
        const abx = bx - ax;
        const aby = by - ay;
        const lenSq = abx * abx + aby * aby;
        const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq)) : 0;
        const dx = px - (ax + abx * t);
        const dy = py - (ay + aby * t);
        const dSq = dx * dx + dy * dy;
        if (dSq < minSq) minSq = dSq;
    }
    return Math.sqrt(minSq);
}

/**
 * Pure CPU RGBA8 rasterizer for Roto-Masks (works in Node tests and headless environments).
 */
export function rasterizeRotoMaskRgba(mask, t = 0, width = 128, height = 72) {
    const w = Math.max(8, Math.round(width));
    const h = Math.max(8, Math.round(height));
    const out = new Uint8Array(w * h * 4);
    const norm = normalizeRotoMask(mask);
    const rawVerts = evaluateRotoVerticesAtTime(norm, t);

    if (!norm.enabled || !norm.closed || rawVerts.length < 3) {
        out.fill(255);
        return out;
    }

    const poly = sampleRotoSplinePoints(rawVerts, true, norm.smooth, norm.smoothTension, 8);
    const featherUv = Math.max(1e-4, norm.feather);
    const expandUv = norm.expand;

    for (let y = 0; y < h; y++) {
        const v = (y + 0.5) / h;
        for (let x = 0; x < w; x++) {
            const u = (x + 0.5) / w;
            const inside = pointInPolygon(u, v, poly);
            const dist = minDistanceToPolygonEdges(u, v, poly);
            // Signed distance: positive inside, negative outside
            const signedDist = (inside ? dist : -dist) + expandUv;
            let alpha = 0.5 + signedDist / (2 * featherUv);
            alpha = Math.max(0, Math.min(1, alpha));
            alpha = alpha * alpha * (3 - 2 * alpha);
            if (norm.invert) alpha = 1 - alpha;
            const byte = Math.round(alpha * 255);
            const idx = (y * w + x) * 4;
            out[idx] = byte;
            out[idx + 1] = byte;
            out[idx + 2] = byte;
            out[idx + 3] = 255;
        }
    }
    return out;
}

function createSurface2D(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') {
        return new OffscreenCanvas(w, h);
    }
    if (typeof document !== 'undefined') {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
    }
    return null;
}

/**
 * Hardware-accelerated Canvas2D / OffscreenCanvas Roto-Mask renderer for real-time 60fps & 4K export.
 * Outputs a grayscale matte canvas (white = opaque, black = transparent) ready for `u_matteTex`.
 */
export function renderRotoMaskCanvas(mask, t = 0, width = 384, height = 216, cache = null) {
    const norm = normalizeRotoMask(mask);
    if (!norm.enabled || !norm.closed) return null;
    const rawVerts = evaluateRotoVerticesAtTime(norm, t);
    if (rawVerts.length < 3) return null;

    const w = Math.max(32, Math.round(width));
    const h = Math.max(32, Math.round(height));
    const sig = `${w}x${h}:${norm.smooth ? 1 : 0}:${norm.smoothTension.toFixed(2)}:${norm.feather.toFixed(3)}:${norm.expand.toFixed(3)}:${norm.invert ? 1 : 0}:${rawVerts.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(';')}`;
    if (cache && cache.sig === sig && cache.canvas) {
        return cache.canvas;
    }

    const canvas = (cache && cache.canvas) || createSurface2D(w, h);
    if (!canvas) return null;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const poly = sampleRotoSplinePoints(rawVerts, true, norm.smooth, norm.smoothTension, 10);
    const minDim = Math.min(w, h);
    const blurPx = Math.max(0, norm.feather * minDim * 0.85);
    const expandPx = norm.expand * minDim;

    ctx.save();
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = norm.invert ? '#ffffff' : '#000000';
    ctx.fillRect(0, 0, w, h);

    if (blurPx > 0.35) {
        ctx.filter = `blur(${blurPx.toFixed(2)}px)`;
    }

    ctx.beginPath();
    ctx.moveTo(poly[0].x * w, poly[0].y * h);
    for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x * w, poly[i].y * h);
    }
    ctx.closePath();

    const fgStyle = norm.invert ? '#000000' : '#ffffff';
    const bgStyle = norm.invert ? '#ffffff' : '#000000';
    ctx.fillStyle = fgStyle;
    ctx.fill();

    if (Math.abs(expandPx) > 0.5) {
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.abs(expandPx) * 2;
        ctx.strokeStyle = expandPx > 0 ? fgStyle : bgStyle;
        ctx.stroke();
    }
    ctx.restore();

    if (cache) {
        cache.sig = sig;
        cache.canvas = canvas;
    }
    return canvas;
}
