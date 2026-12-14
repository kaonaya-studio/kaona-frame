// Moteur de modulation audio de Kaona Create :
//   - Profilage complet de l'enveloppe audio sur toute la boucle [0..loop] (aperçu temps réel + export Worker)
//   - Réglages fins d'Impact vs Douceur : Punch (exposant 0.25..4.0), Boost Transitoires, Attaque (ms),
//     Chute / Falloff (Instant, Exponentiel, Linéaire, Peak-Hold) et Lissage temporel zéro-phase (Smooth ms)
//   - Zones de sculpture non-destructives directement sur la courbe :
//       * Gommer un pic indésirable (gain = 0..0.3 sur [start, end] avec fondu cosinus sans clic)
//       * Accentuer uniquement le Drop (gain = 1.4..3.0 sur [start, end])
//   - Conversion 1-clic « Bake Audio → Keyframes » avec simplification Ramer–Douglas–Peucker normalisée
//   - Outils de sculpture sur courbes de Keyframes (Gommer les pics, Lisser, Accentuer le Drop, Calmer)

export const AUDIO_MOD_FALLOFF_MODES = [
    { value: 'instant', label: 'Direct (Sans traînée)' },
    { value: 'exponential', label: 'Exponentiel (Naturel)' },
    { value: 'linear', label: 'Linéaire (Rampe constante)' },
    { value: 'peakHold', label: 'Peak-Hold + Chute douce' },
];

export const AUDIO_MOD_PRESETS = [
    {
        id: 'hardImpact',
        icon: '💥',
        label: 'Impact Fort (Kick Punch)',
        desc: 'Écrase le bruit de fond et frappe fort sur les vrais impacts',
        patch: {
            mode: 'pulse',
            punch: 2.4,
            transientBoost: 0.65,
            smoothMs: 0,
            attackMs: 0,
            releaseMs: 95,
            falloffMode: 'exponential',
            threshold: 0.16,
            ceiling: 0.9,
        },
    },
    {
        id: 'silkSmooth',
        icon: '🌊',
        label: 'Smooth Soie (Flottant)',
        desc: 'Mouvement ample, liquide et sans aucune saccade brusque',
        patch: {
            mode: 'instant',
            punch: 0.65,
            transientBoost: 0,
            smoothMs: 220,
            attackMs: 75,
            releaseMs: 360,
            falloffMode: 'exponential',
            threshold: 0.05,
            ceiling: 0.92,
        },
    },
    {
        id: 'snappyFalloff',
        icon: '⚡',
        label: 'Snappy Trap (Attaque 0ms)',
        desc: 'Montée instantanée au beat + descente linéaire tendue',
        patch: {
            mode: 'instant',
            punch: 1.65,
            transientBoost: 0.4,
            smoothMs: 18,
            attackMs: 0,
            releaseMs: 240,
            falloffMode: 'linear',
            threshold: 0.12,
            ceiling: 0.88,
        },
    },
    {
        id: 'dropOnly',
        icon: '🚀',
        label: 'Spécial Gros Drop',
        desc: 'Seuil haut qui ignore les couplets calmes et explose sur le refrain/drop',
        patch: {
            mode: 'pulse',
            punch: 3.0,
            transientBoost: 0.5,
            smoothMs: 28,
            attackMs: 8,
            releaseMs: 180,
            falloffMode: 'peakHold',
            threshold: 0.42,
            ceiling: 0.95,
        },
    },
    {
        id: 'sidechainPump',
        icon: '🎛️',
        label: 'Pompage Sidechain',
        desc: 'Idéal avec une intensité négative pour creuser à chaque Kick',
        patch: {
            mode: 'instant',
            punch: 1.35,
            transientBoost: 0.25,
            smoothMs: 24,
            attackMs: 4,
            releaseMs: 210,
            falloffMode: 'exponential',
            threshold: 0.14,
            ceiling: 0.86,
        },
    },
];

// Cache WeakMap : sourceTimeline -> Map<signature, Float32Array>
const ENVELOPE_CACHE = new WeakMap();
const MAX_CACHE_ENTRIES_PER_TIMELINE = 48;

function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
}

/**
 * Normalise la liste des zones de sculpture temporelle d'un modulateur audio.
 * Chaque zone : { id, start, end, gain, kind: 'erase' | 'boost' | 'tame', feather }
 */
export function normalizeAudioModZones(zones) {
    if (!Array.isArray(zones) || zones.length === 0) return [];
    const out = [];
    for (let i = 0; i < zones.length; i++) {
        const z = zones[i];
        if (!z) continue;
        const s0 = Number(z.start);
        const s1 = Number(z.end);
        if (!Number.isFinite(s0) || !Number.isFinite(s1)) continue;
        const start = Math.max(0, Math.min(s0, s1));
        const end = Math.max(start + 0.02, Math.max(s0, s1));
        const gain = clamp(Number.isFinite(Number(z.gain)) ? Number(z.gain) : 0, 0, 4);
        const span = end - start;
        const defaultFeather = Math.min(0.08, span * 0.35);
        const feather = clamp(
            Number.isFinite(Number(z.feather)) ? Number(z.feather) : defaultFeather,
            0.005,
            Math.max(0.005, span * 0.48),
        );
        out.push({
            id: z.id || `skz-${i}-${Math.round(start * 100)}`,
            start: Number(start.toFixed(3)),
            end: Number(end.toFixed(3)),
            gain: Number(gain.toFixed(3)),
            kind: z.kind || (gain <= 0.05 ? 'erase' : gain > 1 ? 'boost' : 'tame'),
            feather: Number(feather.toFixed(3)),
        });
    }
    return out.sort((a, b) => a.start - b.start);
}

/**
 * Calcule le facteur multiplicatif combiné des zones de sculpture à l'instant `t` (en secondes).
 *   - En dehors des zones : 1.0
 *   - Zone `gain = 0` (Gommer un pic) : descend doucement de 1.0 à 0.0 par cosinus sur `feather`
 *   - Zone `gain = 2.0` (Accentuer le Drop) : monte doucement de 1.0 à 2.0 sur `feather`
 */
export function evaluateZonesMultiplierAt(zones, t) {
    if (!Array.isArray(zones) || zones.length === 0) return 1;
    let mult = 1;
    for (let i = 0; i < zones.length; i++) {
        const z = zones[i];
        if (!z) continue;
        const start = Number(z.start) || 0;
        const end = Number(z.end) || 0;
        if (t <= start || t >= end) continue;
        const span = Math.max(0.01, end - start);
        const f = Math.min(span * 0.48, Math.max(0.005, Number(z.feather) || 0.06));
        let w = 1;
        if (t - start < f) {
            const u = (t - start) / f;
            w = 0.5 - 0.5 * Math.cos(Math.PI * u);
        } else if (end - t < f) {
            const u = (end - t) / f;
            w = 0.5 - 0.5 * Math.cos(Math.PI * u);
        }
        const g = clamp(Number.isFinite(Number(z.gain)) ? Number(z.gain) : 0, 0, 4);
        mult *= 1 + (g - 1) * w;
    }
    return mult;
}

/**
 * Résout l'exposant d'impact (`punch`) effectif d'un modulateur audio.
 *   - punch < 1 : adoucit et compresse les crêtes (mouvement doux / organique)
 *   - punch = 1 : réponse linéaire
 *   - punch > 1 : accentue fortement les impacts et gomme le bruit de fond
 */
export function resolveModPunch(mod) {
    if (mod && mod.punch !== undefined && mod.punch !== null && Number.isFinite(Number(mod.punch))) {
        return clamp(Number(mod.punch), 0.2, 4.5);
    }
    return mod?.mode === 'pulse' ? 1.85 : 1.0;
}

function buildModSignature(mod) {
    const zones = normalizeAudioModZones(mod?.zones);
    const zSig = zones.length > 0
        ? zones.map((z) => `${z.start}:${z.end}:${z.gain}:${z.feather}`).join(',')
        : '';
    return [
        mod?.band || 'bass',
        mod?.mode || 'instant',
        Number(mod?.threshold ?? 0.05).toFixed(3),
        Number(mod?.ceiling ?? 0.95).toFixed(3),
        resolveModPunch(mod).toFixed(3),
        Number(mod?.transientBoost ?? 0).toFixed(3),
        Math.round(Number(mod?.attackMs ?? 0) || 0),
        Math.round(Number(mod?.releaseMs ?? 0) || 0),
        mod?.falloffMode || 'instant',
        Math.round(Number(mod?.smoothMs ?? 0) || 0),
        zSig,
    ].join('|');
}

/**
 * Résout la sous-timeline spectrale correspondant à la source (`master` ou piste isolée).
 */
export function resolveSourceBandsTimeline(bandsTimeline, source = 'master') {
    if (!bandsTimeline || !bandsTimeline.steps) return null;
    if (source && source !== 'master' && bandsTimeline.byTrack?.[source]?.steps) {
        return bandsTimeline.byTrack[source];
    }
    return bandsTimeline;
}

/**
 * Calcule (et met en cache sur `srcTimeline`) le profil complet de sortie de la modulation audio
 * sur toute la durée de la timeline audio (`Float32Array` de taille `srcTimeline.steps`).
 */
export function computeAudioModEnvelope(mod, bandsTimeline) {
    if (!mod || mod.enabled === false || !mod.band || mod.band === 'off') return null;
    const srcTl = resolveSourceBandsTimeline(bandsTimeline, mod.source);
    if (!srcTl || !srcTl.steps) return null;
    const rawArr = srcTl[mod.band];
    if (!rawArr || !rawArr.length) return null;

    const sig = buildModSignature(mod);
    let tlCache = ENVELOPE_CACHE.get(srcTl);
    if (tlCache && tlCache.has(sig)) {
        return { envelope: tlCache.get(sig), fps: srcTl.fps || 60, steps: srcTl.steps, raw: rawArr };
    }

    const steps = srcTl.steps;
    const fps = Math.max(10, Number(srcTl.fps) || 60);
    const dt = 1 / fps;

    const thr = clamp(Number(mod.threshold ?? 0.05) || 0, 0, 0.94);
    const ceil = clamp(Number(mod.ceiling ?? 0.95) || 0.95, thr + 0.04, 1.0);
    const invSpan = 1 / Math.max(0.01, ceil - thr);

    const mode = mod.mode || 'instant';
    const punch = resolveModPunch(mod);
    const transientBoost = clamp(Number(mod.transientBoost ?? 0) || 0, 0, 2.5);
    const attackSec = clamp((Number(mod.attackMs ?? 0) || 0) / 1000, 0, 1.5);
    const releaseSec = clamp((Number(mod.releaseMs ?? 0) || 0) / 1000, 0, 3.0);
    const falloffMode = mod.falloffMode || (releaseSec > 0 ? 'exponential' : 'instant');
    const smoothSec = clamp((Number(mod.smoothMs ?? 0) || 0) / 1000, 0, 1.5);
    const zones = normalizeAudioModZones(mod.zones);

    // 1. Gate [threshold..ceiling] + Courbe d'Impact (punch) + Boost Transitoires
    const stage1 = new Float32Array(steps);
    let prevGated = 0;
    let accumVal = 0;

    for (let i = 0; i < steps; i++) {
        const r = clamp(Number(rawArr[i]) || 0, 0, 1);
        const gated = r > thr ? Math.min(1, (r - thr) * invSpan) : 0;
        let val;
        if (mode === 'accumulate') {
            const tSec = i * dt;
            const shaped = Math.abs(punch - 1) > 1e-3 && gated > 0 ? Math.pow(gated, punch) : gated;
            accumVal = (shaped * 0.65 + (r > thr ? 0.35 : 0)) * ((tSec % 16) / 4);
            val = accumVal;
        } else {
            const shaped = Math.abs(punch - 1) > 1e-3 && gated > 0 ? Math.pow(gated, punch) : gated;
            const onset = Math.max(0, gated - prevGated) * (fps / 60);
            val = Math.min(1.5, shaped + transientBoost * onset * 2.2);
        }
        prevGated = gated;
        stage1[i] = val;
    }

    // 2. Suiveur d'enveloppe Attaque / Chute (Falloff)
    let stage2 = stage1;
    if (mode !== 'accumulate' && (attackSec > 0.001 || (releaseSec > 0.001 && falloffMode !== 'instant'))) {
        stage2 = new Float32Array(steps);
        const atkAlpha = attackSec > 0.001 ? 1 - Math.exp(-dt / Math.max(0.002, attackSec * 0.45)) : 1;
        const relExpAlpha = releaseSec > 0.001 ? 1 - Math.exp(-dt / Math.max(0.003, releaseSec * 0.42)) : 1;
        const linSlopePerFrame = releaseSec > 0.001 ? dt / releaseSec : 10;
        const holdFrames = falloffMode === 'peakHold' ? Math.max(1, Math.round(releaseSec * 0.28 * fps)) : 0;

        let env = stage1[0] || 0;
        let holdCounter = 0;
        for (let i = 0; i < steps; i++) {
            const target = stage1[i];
            if (target >= env) {
                env = env + (target - env) * atkAlpha;
                holdCounter = holdFrames;
            } else if (holdCounter > 0) {
                holdCounter--;
            } else if (releaseSec <= 0.001 || falloffMode === 'instant') {
                env = target;
            } else if (falloffMode === 'linear') {
                env = Math.max(target, env - linSlopePerFrame);
            } else {
                // 'exponential' ou phase de décroissance après 'peakHold'
                env = target + (env - target) * (1 - relExpAlpha);
            }
            stage2[i] = env;
        }
    }

    // 3. Lissage temporel bidirectionnel zéro-phase (aucun retard sur le beat !)
    let stage3 = stage2;
    const halfWin = Math.round(smoothSec * fps * 0.5);
    if (halfWin >= 1 && steps > 2) {
        const tmp = new Float32Array(steps);
        stage3 = new Float32Array(steps);
        // Passe avant + arrière par moyenne glissante O(N) -> noyau triangulaire symétrique zéro-phase
        const boxPass = (src, dst, r) => {
            let sum = 0;
            let cnt = 0;
            for (let k = 0; k <= Math.min(steps - 1, r); k++) {
                sum += src[k];
                cnt++;
            }
            for (let i = 0; i < steps; i++) {
                dst[i] = sum / Math.max(1, cnt);
                const addIdx = i + r + 1;
                const remIdx = i - r;
                if (addIdx < steps) {
                    sum += src[addIdx];
                    cnt++;
                }
                if (remIdx >= 0) {
                    sum -= src[remIdx];
                    cnt--;
                }
            }
        };
        boxPass(stage2, tmp, halfWin);
        boxPass(tmp, stage3, halfWin);
    }

    // 4. Application des zones de sculpture (Gommer un pic indésirable / Booster le Drop)
    let out = stage3;
    if (zones.length > 0) {
        out = new Float32Array(steps);
        for (let i = 0; i < steps; i++) {
            const tSec = i * dt;
            const zMult = evaluateZonesMultiplierAt(zones, tSec);
            out[i] = Math.max(0, stage3[i] * zMult);
        }
    }

    if (!tlCache) {
        tlCache = new Map();
        ENVELOPE_CACHE.set(srcTl, tlCache);
    }
    if (tlCache.size >= MAX_CACHE_ENTRIES_PER_TIMELINE) {
        const oldestKey = tlCache.keys().next().value;
        tlCache.delete(oldestKey);
    }
    tlCache.set(sig, out);

    return { envelope: out, fps, steps, raw: rawArr };
}

/**
 * Échantillonne l'enveloppe de modulation audio à l'instant `t` (en secondes).
 * Utilise le profil complet pré-calculé si `audioBands._timeline` (ou `bandsTimeline`) est fourni,
 * sinon replie proprement sur le calcul instantané + punch + zones (micro live / tests unitaires).
 */
export function evaluateAudioModPro(mod, t, audioBands, explicitBandsTimeline = null) {
    if (!mod || mod.enabled === false || !mod.band || mod.band === 'off') return 0;
    const tl = explicitBandsTimeline || audioBands?._timeline || null;
    if (tl && tl.steps) {
        const computed = computeAudioModEnvelope(mod, tl);
        if (computed && computed.envelope.length > 0) {
            const pos = Math.max(0, (Number(t) || 0) * computed.fps);
            const i0 = Math.min(computed.steps - 1, Math.floor(pos));
            const i1 = Math.min(computed.steps - 1, i0 + 1);
            const frac = pos - i0;
            return computed.envelope[i0] * (1 - frac) + computed.envelope[i1] * frac;
        }
    }

    if (!audioBands) return 0;
    const sourceBands = (mod.source && mod.source !== 'master' && audioBands?.byTrack?.[mod.source])
        ? audioBands.byTrack[mod.source]
        : audioBands;
    const raw = clamp(Number(sourceBands?.[mod.band]) || 0, 0, 1);
    const thr = clamp(Number(mod.threshold ?? 0.05) || 0, 0, 0.92);
    const ceil = clamp(Number(mod.ceiling ?? 0.95) || 0.95, thr + 0.05, 1);
    const gated = raw > thr ? Math.min(1, (raw - thr) / Math.max(0.01, ceil - thr)) : 0;

    const mode = mod.mode || 'instant';
    const punch = resolveModPunch(mod);
    const zMult = evaluateZonesMultiplierAt(normalizeAudioModZones(mod.zones), Number(t) || 0);

    if (mode === 'accumulate') {
        const shaped = Math.abs(punch - 1) > 1e-3 && gated > 0 ? Math.pow(gated, punch) : gated;
        return Math.max(0, (shaped * 0.65 + (raw > thr ? 0.35 : 0)) * (((Number(t) || 0) % 16) / 4) * zMult);
    }
    const shaped = Math.abs(punch - 1) > 1e-3 && gated > 0 ? Math.pow(gated, punch) : gated;
    return Math.max(0, shaped * zMult);
}

/**
 * Simplification Ramer–Douglas–Peucker normalisée en espace (t / loop, (v - min) / span)
 * afin que la tolérance géométrique soit identique sur une opacité [0..1] ou une rotation [-180..180].
 */
export function simplifyKeyframesNormalized(points, loop = 8, minVal = 0, maxVal = 1, epsilon = 0.018) {
    if (!Array.isArray(points) || points.length <= 2) return points || [];
    const invT = 1 / Math.max(0.1, Number(loop) || 8);
    const invV = 1 / Math.max(1e-5, (Number(maxVal) || 1) - (Number(minVal) || 0));

    const rdp = (pts) => {
        if (pts.length <= 2) return pts;
        const first = pts[0];
        const last = pts[pts.length - 1];
        const x1 = first.t * invT;
        const y1 = (first.value - minVal) * invV;
        const x2 = last.t * invT;
        const y2 = (last.value - minVal) * invV;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const lenSq = dx * dx + dy * dy;

        let maxDist = 0;
        let splitIdx = 0;
        for (let i = 1; i < pts.length - 1; i++) {
            const px = pts[i].t * invT;
            const py = (pts[i].value - minVal) * invV;
            let dist;
            if (lenSq < 1e-12) {
                dist = Math.hypot(px - x1, py - y1);
            } else {
                const proj = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
                dist = Math.hypot(px - (x1 + proj * dx), py - (y1 + proj * dy));
            }
            if (dist > maxDist) {
                maxDist = dist;
                splitIdx = i;
            }
        }
        if (maxDist > epsilon && splitIdx > 0) {
            const left = rdp(pts.slice(0, splitIdx + 1));
            const right = rdp(pts.slice(splitIdx));
            return [...left.slice(0, -1), ...right];
        }
        return [first, last];
    };

    return rdp(points);
}

/**
 * Résout l'échelle exacte de modulation d'une cible (`fx`, `layer`, `camera`) pour que
 * la conversion « Bake Audio → Keyframes » reproduise fidèlement l'intensité visuelle temps réel.
 */
export function resolveTargetModulationSpec(entityKind, entity, target, paramMeta = null) {
    if (entityKind === 'layer') {
        const specs = {
            opacity: { min: 0, max: 1, base: Number(entity?.opacity ?? 1), scale: 1.0 },
            scale: { min: 0.05, max: 4, base: Number(entity?.scale ?? 1), scale: 0.8 },
            rotation: { min: -360, max: 360, base: Number(entity?.rotation ?? 0), scale: 90 },
            x: { min: -2, max: 2, base: Number(entity?.x ?? 0), scale: 0.4 },
            y: { min: -2, max: 2, base: Number(entity?.y ?? 0), scale: 0.4 },
            zDepth: { min: -1.2, max: 0.85, base: Number(entity?.zDepth ?? 0), scale: 0.5 },
        };
        return specs[target] || { min: 0, max: 1, base: Number(entity?.[target] ?? 0), scale: 1.0 };
    }
    if (entityKind === 'camera') {
        const specs = {
            zoom: { min: 0.25, max: 4, base: Number(entity?.zoom ?? 1), scale: 0.65 },
            x: { min: -2, max: 2, base: Number(entity?.x ?? 0), scale: 0.35 },
            y: { min: -2, max: 2, base: Number(entity?.y ?? 0), scale: 0.35 },
            roll: { min: -90, max: 90, base: Number(entity?.roll ?? 0), scale: 24 },
            focusZ: { min: -1.2, max: 0.88, base: Number(entity?.focusZ ?? 0), scale: 0.8 },
            dofStrength: { min: 0, max: 2, base: Number(entity?.dofStrength ?? 0.35), scale: 1.0 },
            shakeAmount: { min: 0, max: 1.5, base: Number(entity?.shakeAmount ?? 0), scale: 1.0 },
        };
        return specs[target] || { min: 0, max: 2, base: Number(entity?.[target] ?? 0), scale: 0.65 };
    }
    // Par défaut : Effet ('fx')
    if (target === 'mix' || !paramMeta) {
        return { min: 0, max: 1, base: Number(entity?.mix ?? 1), scale: 1.0 };
    }
    const min = Number(paramMeta.min ?? 0);
    const max = Number(paramMeta.max ?? 1);
    const span = max - min;
    const base = Number(entity?.params?.[target] ?? paramMeta.value ?? min);
    return { min, max, base, scale: span * 0.55 };
}

/**
 * Convertit un modulateur audio (incluant son lissage, son punch, sa chute et ses zones sculptées)
 * en une piste de Keyframes éditables sur `entity.keyframes[target]`, et met le modulateur live en sourdine
 * (`enabled: false`) pour éviter toute double modulation.
 */
export function bakeAudioModToKeyframes({
    entity,
    entityKind = 'fx',
    mod,
    bandsTimeline,
    loop = 8,
    paramMeta = null,
    fidelity = 'balanced', // 'detailed' | 'balanced' | 'smooth'
}) {
    const L = Math.max(0.25, Number(loop) || 8);
    const target = mod?.target || (entityKind === 'layer' ? 'scale' : entityKind === 'camera' ? 'zoom' : 'mix');
    const amount = Number(mod?.amount ?? 0.75) || 0;
    const spec = resolveTargetModulationSpec(entityKind, entity, target, paramMeta);

    const sampleRate = fidelity === 'detailed' ? 45 : fidelity === 'smooth' ? 20 : 30;
    const totalSamples = Math.max(8, Math.min(2400, Math.round(L * sampleRate)));
    const activeMod = { ...mod, enabled: true };

    const dense = [];
    for (let i = 0; i <= totalSamples; i++) {
        const t = (i / totalSamples) * L;
        const energy = bandsTimeline
            ? evaluateAudioModPro(activeMod, t, null, bandsTimeline)
            : 0;
        const val = clamp(spec.base + energy * amount * spec.scale, spec.min, spec.max);
        dense.push({
            t: Number(t.toFixed(4)),
            value: Number(val.toFixed(5)),
        });
    }

    const epsilon = fidelity === 'detailed' ? 0.008 : fidelity === 'smooth' ? 0.032 : 0.016;
    const simplified = simplifyKeyframesNormalized(dense, L, spec.min, spec.max, epsilon);
    const curveType = (Number(mod?.smoothMs) || 0) >= 60 ? 'ease' : (resolveModPunch(mod) >= 1.8 ? 'snap' : 'easeOut');

    const keyframes = simplified.map((pt, idx) => ({
        id: `kf-sk-${target}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        t: pt.t,
        value: pt.value,
        v: pt.value,
        curve: curveType,
    }));

    return {
        target,
        keyframes,
        count: keyframes.length,
        spec,
    };
}

// ---------------------------------------------------------------------------
// Outils de sculpture directe sur une piste de Keyframes (Timeline Curve Lane)
// ---------------------------------------------------------------------------

/**
 * Lisse les valeurs d'une liste de keyframes sur l'intervalle `[startSec, endSec]`.
 */
export function smoothKeyframesRange(keyframes, startSec = 0, endSec = Infinity, strength = 0.65) {
    if (!Array.isArray(keyframes) || keyframes.length < 3) return keyframes || [];
    const sorted = [...keyframes].sort((a, b) => a.t - b.t);
    const alpha = clamp(Number(strength) || 0.65, 0.1, 1);
    const pass1 = sorted.map((kf, i) => {
        if (i === 0 || i === sorted.length - 1) return kf;
        if (kf.t < startSec || kf.t > endSec) return kf;
        const prev = Number(sorted[i - 1].value ?? sorted[i - 1].v);
        const cur = Number(kf.value ?? kf.v);
        const next = Number(sorted[i + 1].value ?? sorted[i + 1].v);
        const avg = (prev + 2 * cur + next) * 0.25;
        const v = Number((cur + (avg - cur) * alpha).toFixed(5));
        return { ...kf, value: v, v, curve: kf.curve === 'linear' ? 'ease' : (kf.curve || 'ease') };
    });
    return pass1;
}

/**
 * Gomme les pics indésirables (outliers au-dessus ou en-dessous de la médiane locale)
 * sur l'intervalle `[startSec, endSec]`.
 */
export function eraseKeyframesSpikesInRange(keyframes, startSec = 0, endSec = Infinity, baseline = null) {
    if (!Array.isArray(keyframes) || keyframes.length === 0) return [];
    const sorted = [...keyframes].sort((a, b) => a.t - b.t);
    if (sorted.length <= 2) {
        if (baseline === null || !Number.isFinite(Number(baseline))) return sorted;
        const b = Number(Number(baseline).toFixed(5));
        return sorted.map((kf) => (
            kf.t >= startSec && kf.t <= endSec ? { ...kf, value: b, v: b } : kf
        ));
    }

    // Calcule une estimation robuste de fond (25e centile des valeurs hors pics ou voisinage)
    const valsInRange = sorted
        .filter((k) => k.t >= startSec && k.t <= endSec)
        .map((k) => Number(k.value ?? k.v))
        .sort((a, b) => a - b);
    if (valsInRange.length === 0) return sorted;

    const refFloor = baseline !== null && Number.isFinite(Number(baseline))
        ? Number(baseline)
        : valsInRange[Math.floor((valsInRange.length - 1) * 0.25)];

    return sorted.map((kf, i) => {
        if (kf.t < startSec || kf.t > endSec) return kf;
        const cur = Number(kf.value ?? kf.v);
        const prev = Number(sorted[Math.max(0, i - 1)].value ?? cur);
        const next = Number(sorted[Math.min(sorted.length - 1, i + 1)].value ?? cur);
        const neighborAvg = 0.5 * (prev + next);
        // Aplatit tout pic dépassant ses voisins ou ramène doucement vers le plancher calme
        const target = Math.abs(cur - neighborAvg) > Math.abs(neighborAvg - refFloor) * 0.35
            ? refFloor * 0.65 + neighborAvg * 0.35
            : refFloor * 0.75 + cur * 0.25;
        const v = Number(target.toFixed(5));
        return { ...kf, value: v, v };
    });
}

/**
 * Accentue (`factor > 1`, ex. +Drop ×1.45) ou calme (`factor < 1`, ex. ×0.65)
 * l'amplitude des Keyframes par rapport à `baseline` sur `[startSec, endSec]`.
 */
export function scaleKeyframesPeaksInRange(
    keyframes,
    startSec = 0,
    endSec = Infinity,
    factor = 1.4,
    minVal = 0,
    maxVal = 1,
    baseline = null,
) {
    if (!Array.isArray(keyframes) || keyframes.length === 0) return [];
    const sorted = [...keyframes].sort((a, b) => a.t - b.t);
    const allVals = sorted.map((k) => Number(k.value ?? k.v)).sort((a, b) => a - b);
    const base = baseline !== null && Number.isFinite(Number(baseline))
        ? Number(baseline)
        : allVals[Math.floor((allVals.length - 1) * 0.2)];

    return sorted.map((kf) => {
        if (kf.t < startSec || kf.t > endSec) return kf;
        const cur = Number(kf.value ?? kf.v);
        const scaled = clamp(base + (cur - base) * factor, minVal, maxVal);
        const v = Number(scaled.toFixed(5));
        return { ...kf, value: v, v };
    });
}
