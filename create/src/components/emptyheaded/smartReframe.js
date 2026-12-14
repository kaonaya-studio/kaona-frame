// Smart Reframe — Conversion intelligente de ratio d'aspect en 1 clic (Chantier #7 — Kaona Create v1.9.0).
//
// Adapte intelligemment un projet entre `16:9` (YouTube / Cinéma), `9:16` (TikTok / Reels / Spotify Canvas),
// `1:1` (Cover Art) et `4:5` (Portrait Social) :
//   - Met à jour `project.output` vers le format cible
//   - Recentre les plans plein écran (`fit: 'cover'`) sur le point d'intérêt suivi (`motionTrack`) s'il existe
//   - Remappe proportionnellement l'axe horizontal `x` (et ses keyframes) des calques flottants, PIP,
//     cartes rognées, titres `solid`, objets `model3d` et oscilloscopes `visualizer` dans `[-0.5*aspect, +0.5*aspect]`
//   - Adapte la taille et la zone de sécurité verticale (`posY`) des sous-titres cinétiques (`lyrics`) et titres.

import { FORMAT_BY_ID, resolveOutputFormat, sanitizeDimension } from './exporter';

export const SMART_REFRAME_TARGETS = [
    {
        id: 'vert1080',
        ratioLabel: '9:16',
        badge: '9:16 HD',
        label: 'Vertical 9:16 · Reels / TikTok / Canvas (1080 × 1920)',
        width: 1080,
        height: 1920,
    },
    {
        id: 'vert',
        ratioLabel: '9:16',
        badge: '9:16 4K',
        label: 'Vertical 9:16 · 4K Master (2160 × 3840)',
        width: 2160,
        height: 3840,
    },
    {
        id: 'sq2160',
        ratioLabel: '1:1',
        badge: '◼ 1:1 4K',
        label: 'Carré 1:1 · Cover Art (2160 × 2160)',
        width: 2160,
        height: 2160,
    },
    {
        id: 'inst45',
        ratioLabel: '4:5',
        badge: '4:5',
        label: 'Portrait 4:5 · Feed Social (1080 × 1350)',
        width: 1080,
        height: 1350,
    },
    {
        id: 'hd',
        ratioLabel: '16:9',
        badge: '16:9 HD',
        label: 'Paysage 16:9 · YouTube Full HD (1920 × 1080)',
        width: 1920,
        height: 1080,
    },
    {
        id: 'uhd',
        ratioLabel: '16:9',
        badge: '16:9 4K',
        label: 'Paysage 16:9 · 4K UHD (3840 × 2160)',
        width: 3840,
        height: 2160,
    },
    {
        id: 'cinema4k',
        ratioLabel: '21:9',
        badge: '21:9',
        label: 'Cinéma Scope 21:9 · Anamorphique (3840 × 1644)',
        width: 3840,
        height: 1644,
    },
];

function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
}

function round4(v) {
    return Math.round(Number(v) * 10000) / 10000;
}

/**
 * Estime le centre moyen du sujet suivi dans `layer.motionTrack.samples` (coordonnées UV [0..1])
 * pour recadrer un plan `cover` vers le sujet lorsqu'on passe de 16:9 à 9:16 (ou inversement).
 */
export function computeTrackedSubjectPanOffset(layer, newAspect) {
    const samples = layer?.motionTrack?.samples;
    if (!Array.isArray(samples) || samples.length === 0) return null;
    let sumU = 0;
    let sumV = 0;
    let count = 0;
    for (const s of samples) {
        const u = Number(s?.u ?? s?.x);
        const v = Number(s?.v ?? s?.y);
        if (Number.isFinite(u) && Number.isFinite(v)) {
            sumU += u;
            sumV += v;
            count += 1;
        }
    }
    if (!count) return null;
    const meanU = clamp(sumU / count, 0.1, 0.9);
    const meanV = clamp(sumV / count, 0.1, 0.9);
    // Déplace légèrement le calque dans le sens opposé à l'écart au centre (0.5, 0.5)
    // pour ramener le sujet suivi au centre du nouveau cadre.
    const maxShiftX = Math.max(0.08, 0.32 * newAspect);
    const shiftX = clamp((0.5 - meanU) * 0.65, -maxShiftX, maxShiftX);
    const shiftY = clamp((0.5 - meanV) * 0.45, -0.25, 0.25);
    return { x: round4(shiftX), y: round4(shiftY) };
}

function isFullBleedBackgroundLayer(layer) {
    if (!layer) return false;
    if (layer.kind === 'gradient') return true;
    if (layer.kind === 'solid' || layer.kind === 'lyrics' || layer.kind === 'visualizer' || layer.kind === 'model3d') {
        return false;
    }
    const hasCrop = (Number(layer.cropTop) || 0) > 0.02
        || (Number(layer.cropBottom) || 0) > 0.02
        || (Number(layer.cropLeft) || 0) > 0.02
        || (Number(layer.cropRight) || 0) > 0.02
        || (Number(layer.cornerRadius) || 0) > 0.01;
    if (hasCrop) return false;
    const scale = Number(layer.scale ?? 1);
    const x = Math.abs(Number(layer.x ?? 0));
    const y = Math.abs(Number(layer.y ?? 0));
    return (layer.fit || 'cover') === 'cover' && scale >= 0.94 && x < 0.08 && y < 0.08;
}

function remapXKeyframes(keyframes, ratioScale, maxAbsX) {
    if (!keyframes || !Array.isArray(keyframes.x) || keyframes.x.length === 0) return keyframes;
    return {
        ...keyframes,
        x: keyframes.x.map((kf) => {
            const raw = Number(kf.value ?? kf.v ?? 0);
            const nextVal = round4(clamp(raw * ratioScale, -maxAbsX, maxAbsX));
            return { ...kf, value: nextVal, v: nextVal };
        }),
    };
}

/**
 * Convertit intelligemment un projet vers un nouveau format de sortie (`targetFormatId` ou dimensions custom).
 */
export function smartReframeProject(project, targetFormatId, options = {}) {
    if (!project || typeof project !== 'object') return project;

    const prevOutput = project.output || { format: 'sq2160', fps: 60 };
    const oldFmt = resolveOutputFormat(prevOutput);

    const nextOutput = targetFormatId === 'custom'
        ? {
            ...prevOutput,
            format: 'custom',
            customWidth: sanitizeDimension(options.customWidth, 1080),
            customHeight: sanitizeDimension(options.customHeight, 1920),
        }
        : {
            ...prevOutput,
            format: FORMAT_BY_ID[targetFormatId] ? targetFormatId : 'vert1080',
        };
    const newFmt = resolveOutputFormat(nextOutput);

    const oldAspect = Math.max(0.25, oldFmt.width / Math.max(1, oldFmt.height));
    const newAspect = Math.max(0.25, newFmt.width / Math.max(1, newFmt.height));
    if (Math.abs(newAspect - oldAspect) < 0.005 && oldFmt.width === newFmt.width && oldFmt.height === newFmt.height) {
        return { ...project, output: nextOutput };
    }

    const ratioScale = newAspect / oldAspect;
    // Facteur doux d'adaptation d'échelle quand le cadre se rétrécit fortement (ex: 16:9 -> 9:16 : ~0.75)
    const widthAdapt = clamp(Math.pow(ratioScale, 0.35), 0.72, 1.22);
    const isTargetVertical = newAspect <= 0.82;
    const isSourceHorizontal = oldAspect >= 1.2;
    const maxSafeX = 0.44 * newAspect;

    const nextLayers = (project.layers || []).map((layer) => {
        if (!layer) return layer;

        // 1. Sous-titres cinétiques & paroles (`lyrics`)
        if (layer.kind === 'lyrics') {
            const curFontSize = Number(layer.fontSize ?? layer.lyrics?.fontSize ?? 0.062);
            const curPosY = Number.isFinite(Number(layer.posY ?? layer.lyrics?.posY))
                ? Number(layer.posY ?? layer.lyrics?.posY)
                : 0.8;
            const fontFactor = clamp(Math.pow(ratioScale, 0.25), 0.78, 1.18);
            const adaptedFont = curFontSize <= 1
                ? round4(clamp(curFontSize * fontFactor, 0.025, 0.16))
                : Math.round(clamp(curFontSize * fontFactor, 24, 130));
            // En vertical 9:16 (TikTok/Reels), remonte légèrement les sous-titres hors de la barre UI basse (> 0.78 -> 0.74)
            let nextPosY = curPosY;
            if (isTargetVertical && isSourceHorizontal && curPosY > 0.78) {
                nextPosY = 0.74;
            } else if (!isTargetVertical && newAspect >= 1.5 && Math.abs(curPosY - 0.74) < 0.03) {
                nextPosY = 0.82;
            }
            const safePosY = round4(clamp(nextPosY, 0.12, 0.92));
            return {
                ...layer,
                x: round4(clamp((Number(layer.x) || 0) * ratioScale, -maxSafeX, maxSafeX)),
                fontSize: adaptedFont,
                posY: safePosY,
                keyframes: remapXKeyframes(layer.keyframes, ratioScale, maxSafeX),
                ...(layer.lyrics ? { lyrics: { ...layer.lyrics, fontSize: adaptedFont, posY: safePosY } } : {}),
            };
        }

        // 2. Titres typographiques (`solid`)
        if (layer.kind === 'solid') {
            const hasTitle = String(layer.text || layer.subtext || layer.title || '').trim().length > 0;
            if (!hasTitle) return layer;
            const curFs = Number(layer.fontSize ?? layer.titleSize ?? 0.08);
            const nextFs = curFs <= 2
                ? round4(clamp(curFs * widthAdapt, 0.02, 0.35))
                : Math.round(clamp(curFs * widthAdapt, 18, 280));
            const curX = Number(layer.x) || 0;
            return {
                ...layer,
                x: round4(clamp(curX * ratioScale, -0.4 * newAspect, 0.4 * newAspect)),
                fontSize: nextFs,
                keyframes: remapXKeyframes(layer.keyframes, ratioScale, 0.4 * newAspect),
            };
        }

        // 3. Plans de fond plein écran (`cover`) : recentrage auto sur sujet tracké s'il existe
        if (isFullBleedBackgroundLayer(layer)) {
            if (options.followMotionTrack !== false) {
                const trackedPan = computeTrackedSubjectPanOffset(layer, newAspect);
                if (trackedPan) {
                    return {
                        ...layer,
                        fit: 'cover',
                        x: trackedPan.x,
                        y: trackedPan.y,
                    };
                }
            }
            return {
                ...layer,
                fit: 'cover',
            };
        }

        // 4. Calques flottants, PIP, Split-Screen, Modèles 3D & Visualizers
        const curX = Number(layer.x) || 0;
        const curScale = Number(layer.scale ?? 1);
        const nextX = round4(clamp(curX * ratioScale, -maxSafeX, maxSafeX));
        const shouldAdaptScale = layer.kind === 'visualizer' || layer.kind === 'model3d' || curScale < 0.92 || layer.fit === 'contain';
        const nextScale = shouldAdaptScale
            ? round4(clamp(curScale * (ratioScale < 1 ? widthAdapt : Math.min(1.15, widthAdapt)), 0.08, 4))
            : curScale;

        return {
            ...layer,
            x: nextX,
            scale: nextScale,
            keyframes: remapXKeyframes(layer.keyframes, ratioScale, maxSafeX),
        };
    });

    // Adapte également le panoramique X éventuel de la Caméra 2.5D
    let nextCamera = project.camera;
    if (nextCamera && typeof nextCamera === 'object' && Number.isFinite(Number(nextCamera.x))) {
        nextCamera = {
            ...nextCamera,
            x: round4(clamp(Number(nextCamera.x) * ratioScale, -1.5, 1.5)),
        };
    }

    return {
        ...project,
        output: nextOutput,
        layers: nextLayers,
        ...(nextCamera ? { camera: nextCamera } : {}),
    };
}
