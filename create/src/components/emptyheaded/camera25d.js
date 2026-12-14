// =============================================================================
// camera25d.js — Caméra Virtuelle 2.5D Multi-Plan, Parallaxe Z & Bokeh DOF
// Module pur JS déterministe partagé entre l'aperçu 60 fps (Studio.js), le
// moteur WebGL2 (engine.js) et le worker d'export MP4 4K (export.worker.js).
// =============================================================================

import {
    evaluateKeyframesAt,
    evaluateAudioMod,
    getEntityAudioMods,
    getParamKeyframes,
    hasKeyframes,
} from './timeline';

export const DEFAULT_CAMERA_25D = {
    enabled: false,
    x: 0,
    y: 0,
    zoom: 1,
    roll: 0,
    parallaxStrength: 1,
    shakeAmount: 0,
    shakeSpeed: 1,
    orbitAmount: 0,
    orbitPeriod: 8,
    dofEnabled: true,
    focusZ: 0,
    dofStrength: 0,
};

export const CAMERA_AUTOMATABLE_PARAMS = [
    { key: 'x', label: 'Caméra Pan (X)', min: -1.5, max: 1.5, step: 0.01, defaultValue: 0 },
    { key: 'y', label: 'Caméra Tilt (Y)', min: -1.5, max: 1.5, step: 0.01, defaultValue: 0 },
    { key: 'zoom', label: 'Zoom Optique', min: 0.35, max: 3.5, step: 0.01, defaultValue: 1 },
    { key: 'roll', label: 'Roulis (Roll °)', min: -90, max: 90, step: 0.5, defaultValue: 0 },
    { key: 'focusZ', label: 'Distance Mise au Point (Z)', min: -1, max: 1, step: 0.01, defaultValue: 0 },
    { key: 'dofStrength', label: 'Ouverture Bokeh (DOF)', min: 0, max: 1.5, step: 0.02, defaultValue: 0 },
    { key: 'shakeAmount', label: 'Tremblement 16mm (Shake)', min: 0, max: 1, step: 0.01, defaultValue: 0 },
];

export function normalizeCamera25D(camera) {
    if (!camera || typeof camera !== 'object') return { ...DEFAULT_CAMERA_25D };
    const dofStrength = Number.isFinite(Number(camera.dofStrength)) ? Math.max(0, Math.min(2, Number(camera.dofStrength))) : 0;
    return {
        ...DEFAULT_CAMERA_25D,
        ...camera,
        enabled: Boolean(camera.enabled),
        x: Number.isFinite(Number(camera.x)) ? Number(camera.x) : 0,
        y: Number.isFinite(Number(camera.y)) ? Number(camera.y) : 0,
        zoom: Number.isFinite(Number(camera.zoom)) ? Math.max(0.25, Math.min(4, Number(camera.zoom))) : 1,
        roll: Number.isFinite(Number(camera.roll)) ? Number(camera.roll) : 0,
        parallaxStrength: Number.isFinite(Number(camera.parallaxStrength)) ? Math.max(0, Math.min(2.5, Number(camera.parallaxStrength))) : 1,
        shakeAmount: Number.isFinite(Number(camera.shakeAmount)) ? Math.max(0, Math.min(1.5, Number(camera.shakeAmount))) : 0,
        shakeSpeed: Number.isFinite(Number(camera.shakeSpeed)) ? Math.max(0.1, Math.min(6, Number(camera.shakeSpeed))) : 1,
        orbitAmount: Number.isFinite(Number(camera.orbitAmount)) ? Math.max(0, Math.min(1.5, Number(camera.orbitAmount))) : 0,
        orbitPeriod: Number.isFinite(Number(camera.orbitPeriod)) ? Math.max(0.5, Number(camera.orbitPeriod)) : 8,
        dofEnabled: camera.dofEnabled !== undefined ? Boolean(camera.dofEnabled) : true,
        focusZ: Number.isFinite(Number(camera.focusZ)) ? Math.max(-1.2, Math.min(1.2, Number(camera.focusZ))) : 0,
        dofStrength,
    };
}

/**
 * Bruit multi-harmonique déterministe continu (sans saut d'image) pour simuler
 * le porté-épaule organique d'une caméra cinéma 16mm / 35mm.
 */
function organicHandheldNoise(t, speed = 1, seed = 0) {
    const u = t * speed;
    return (
        0.52 * Math.sin(u * 2.13 + seed * 1.7) +
        0.31 * Math.sin(u * 4.71 + seed * 3.3 + 1.1) +
        0.17 * Math.cos(u * 9.37 + seed * 5.9 + 2.4)
    );
}

/**
 * Évalue l'état complet de la caméra 2.5D à l'instant t (Keyframes + Modulation audio + Orbit + Shake).
 */
export function resolveCameraAtTime(rawCamera, t = 0, loop = 10, audioBands = null) {
    const cam = normalizeCamera25D(rawCamera);
    if (!cam.enabled) {
        return { ...cam, active: false };
    }

    let { x, y, zoom, roll, focusZ, dofStrength, shakeAmount } = cam;

    if (cam.keyframes && typeof cam.keyframes === 'object') {
        if (hasKeyframes(cam, 'x')) x = evaluateKeyframesAt(getParamKeyframes(cam, 'x'), t, x);
        if (hasKeyframes(cam, 'y')) y = evaluateKeyframesAt(getParamKeyframes(cam, 'y'), t, y);
        if (hasKeyframes(cam, 'zoom')) zoom = Math.max(0.25, Math.min(4, evaluateKeyframesAt(getParamKeyframes(cam, 'zoom'), t, zoom)));
        if (hasKeyframes(cam, 'roll')) roll = evaluateKeyframesAt(getParamKeyframes(cam, 'roll'), t, roll);
        if (hasKeyframes(cam, 'focusZ')) focusZ = Math.max(-1.2, Math.min(0.88, evaluateKeyframesAt(getParamKeyframes(cam, 'focusZ'), t, focusZ)));
        if (hasKeyframes(cam, 'dofStrength')) dofStrength = Math.max(0, Math.min(2, evaluateKeyframesAt(getParamKeyframes(cam, 'dofStrength'), t, dofStrength)));
        if (hasKeyframes(cam, 'shakeAmount')) shakeAmount = Math.max(0, Math.min(1.5, evaluateKeyframesAt(getParamKeyframes(cam, 'shakeAmount'), t, shakeAmount)));
    }

    const mods = getEntityAudioMods(cam, 'zoom');
    for (const mod of mods) {
        if (!audioBands || mod.enabled === false) continue;
        const energy = evaluateAudioMod(mod, t, audioBands);
        const amount = Number(mod.amount ?? 0.35) || 0;
        const target = mod.target || 'zoom';
        if (target === 'zoom') zoom = Math.max(0.25, Math.min(4, zoom + energy * amount * 0.65));
        else if (target === 'x') x += energy * amount * 0.35;
        else if (target === 'y') y += energy * amount * 0.35;
        else if (target === 'roll') roll += energy * amount * 24;
        else if (target === 'focusZ') focusZ = Math.max(-1.2, Math.min(0.88, focusZ + energy * amount * 0.8));
        else if (target === 'dofStrength') dofStrength = Math.max(0, Math.min(2, dofStrength + energy * amount));
        else if (target === 'shakeAmount') shakeAmount = Math.max(0, Math.min(1.5, shakeAmount + energy * amount));
    }

    // Orbite circulaire périodique raccord sur la boucle
    if (cam.orbitAmount > 1e-4) {
        const L = Math.max(0.5, Number(loop) || 8);
        const rawP = Math.max(0.5, Number(cam.orbitPeriod) || 8);
        const cycles = Math.max(1, Math.round(L / rawP));
        const effPeriod = L / cycles;
        const ang = (2 * Math.PI * t) / effPeriod;
        x += Math.cos(ang) * cam.orbitAmount * 0.28;
        y += Math.sin(ang) * cam.orbitAmount * 0.18;
        roll += Math.sin(ang) * cam.orbitAmount * 2.4;
    }

    // Tremblement organique 16mm porté-épaule
    if (shakeAmount > 1e-4) {
        const spd = Math.max(0.1, cam.shakeSpeed || 1);
        x += organicHandheldNoise(t, spd, 1.0) * shakeAmount * 0.085;
        y += organicHandheldNoise(t, spd, 2.7) * shakeAmount * 0.075;
        roll += organicHandheldNoise(t, spd * 0.85, 4.3) * shakeAmount * 3.8;
    }

    return {
        ...cam,
        active: true,
        x,
        y,
        zoom: Math.max(0.25, Math.min(4, zoom)),
        roll,
        focusZ,
        dofStrength,
        shakeAmount,
    };
}

/**
 * Projette le placement d'un calque situé à la profondeur `zDepth` (-0.9 = premier plan proche,
 * 0 = plan neutre 1:1, +1.0 = arrière-plan lointain) à travers la caméra 2.5D,
 * et calcule le rayon de flou Bokeh (Circle of Confusion en pixels @1080p).
 */
export function projectLayerWithCamera25D(layerState, camState, rawZDepth) {
    const zInput = rawZDepth !== undefined ? rawZDepth : layerState?.zDepth;
    const z = Math.max(-0.95, Math.min(1.2, Number(zInput) || 0));
    const base = {
        x: Number(layerState?.x) || 0,
        y: Number(layerState?.y) || 0,
        scale: Number(layerState?.scale ?? 1),
        rotation: Number(layerState?.rotation) || 0,
        zDepth: z,
        cocRadiusPx: 0,
    };
    if (!camState?.active) return base;

    const pStrength = Number.isFinite(Number(camState.parallaxStrength))
        ? Math.max(0, Math.min(2.5, Number(camState.parallaxStrength)))
        : 1;

    // Distance virtuelle à l'objectif : z = 0 => dist = 1.0 (plan de référence 1:1)
    // z < 0 (premier plan proche)   => dist < 1 (parallaxe ample & grossissement proche)
    // z > 0 (arrière-plan lointain) => dist > 1 (parallaxe douce & recul)
    const dist = Math.max(0.22, 1.0 + z * 0.78 * pStrength);
    const parallax = 1 / dist;

    // Facteur de zoom perspectif modulé par la proximité du plan Z
    const camZoom = Math.max(0.25, Number(camState.zoom ?? 1));
    const zoomFactor = Math.pow(camZoom, 0.55 + 0.45 * Math.min(2.2, parallax));

    const relX = (base.x - camState.x * parallax) * zoomFactor;
    const relY = (base.y - camState.y * parallax) * zoomFactor;

    const rollRad = (-(Number(camState.roll) || 0) * Math.PI) / 180;
    const c = Math.cos(rollRad);
    const s = Math.sin(rollRad);
    const projX = relX * c - relY * s;
    const projY = relX * s + relY * c;

    let cocRadiusPx = 0;
    if (camState.dofEnabled !== false && camState.dofStrength > 0.005) {
        const zDiff = Math.abs(z - Number(camState.focusZ || 0));
        cocRadiusPx = Math.min(44, zDiff * Number(camState.dofStrength) * 30);
    }

    return {
        x: projX,
        y: projY,
        scale: Math.max(0.03, Math.min(12, base.scale * zoomFactor)),
        rotation: base.rotation - (Number(camState.roll) || 0),
        zDepth: z,
        cocRadiusPx,
    };
}
