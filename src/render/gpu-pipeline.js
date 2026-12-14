// Pipeline GPU WebGL2 temps réel (60 fps) de Kaona Darkroom.
// Respecte l'espace de travail sRGB encodé gamma et l'ordre exact des étapes
// de Kaona Lens (ios/Kaona/Render/RenderPipeline.swift + FilmGrain.ci.metal) :
//   1. Base neutre (boostAmount = 0 + house curve si RAW linéaire) & Adaptive Base
//   2. Courbe tonale (Paramétrique + Courbe à points Master / R / G / B Fritsch-Carlson)
//   3. Balance des blancs, Tonalité, Présence (Clarté, Texture, Dehaze), HSL & Calibration
//   4. Halation (bloom physique à deux échelles Core + Diffuse en mode Screen)
//   5. Look LUT 3D (.cube 33³ en sRGB encodé gamma)
//   6. Intensité du Look (interpolation linéaire 0–100 % vers l'étape 4)
//   7. Caractère d'optique, Vignettage & Point noir (levé ou écrasé)
//   8. Film Grain (noyau procédural 2 octaves + rotation 31° + densité Poisson sqrt(L*(1-L)))
//   9. Cadrage (recadrage, redressement, rotation et format d'aspect)

import { legacyFingerprint } from './legacy-id.js';
import { CubeLUT } from './cube-lut.js';
import { buildToneCurveTextureData, evaluateCurve, STRAIGHT_CURVE } from './develop-preset.js';
import {
    applyCinemaToneMapRgb,
    applySubtractiveColorSliceRgb,
    applySoftProofSimulationRgb,
    mapLumaToFalseColorRgb,
} from '../services/color-cinema.js';
import {
    evaluateRetouchPinMaskWeight,
    applyRetouchPinPixelRgb,
    readRetouchPins,
} from '../services/assistants-engine.js';
import {
    computeLensShaderUniforms,
    matchLensProfileFromExif,
    unpackKr16BinaryPacket,
} from './lens-profiles-db.js';
import {
    buildLocalMasksAtlasRgba,
    rgbToOklch,
    applyPointColorSwatchesRgba,
} from './local-masks-engine.js';
import {
    solveGuidedUprightParams,
    computeConstrainedCropViewport,
} from '../services/develop-pro-v21.js';

import { createFilmEngine, filmSettingsActive } from './film/film-engine.js';
import { defaultFilmSettings } from './film/film-model.js';

export function defaultDevelopSettings() {
    return {
        // 1. Base
        neutralRawBase: false,
        adaptiveBase: false,
        // 2 & 5 & 6. Kaona Look (.cube) & Intensité globale de Preset (0..200 %)
        lookID: 'naturel',
        intensity: 1.0,
        presetAmount: 100,      // 0 .. 200 %
        // 3. White Balance & Basic Tone & Presence
        temperature: 0.0,       // -1.0 .. +1.0 (ou -100 .. +100 dans l'UI)
        tint: 0.0,              // -1.0 .. +1.0
        exposure: 0.0,          // LumiereExposure (-4.0 .. +4.0 EV)
        contrast: 0,            // Contrast2012 (-100 .. +100)
        highlights: 0,          // Highlights2012 (-100 .. +100)
        shadows: 0,             // Shadows2012 (-100 .. +100)
        whites: 0,              // Whites2012 (-100 .. +100)
        blacks: 0,              // Blacks2012 (-100 .. +100)
        blackPoint: 0.0,        // Kaona Black Point (-0.40 .. +0.40, UI -100 .. +100)
        texture: 0,             // Texture (-100 .. +100)
        clarity: 0,             // Clarity2012 (-100 .. +100)
        dehaze: 0,              // Dehaze (-100 .. +100)
        vibrance: 0,            // Vibrance (-100 .. +100)
        saturation: 0,          // Saturation (-100 .. +100)
        // Parametric Curve
        parametricShadows: 0,
        parametricDarks: 0,
        parametricLights: 0,
        parametricHighlights: 0,
        parametricShadowSplit: 25,
        parametricMidtoneSplit: 50,
        parametricHighlightSplit: 75,
        // Point Curves (0..255 coordinates)
        curves: {
            Master: [
                { x: 0, y: 0 },
                { x: 255, y: 255 },
            ],
            Red: [
                { x: 0, y: 0 },
                { x: 255, y: 255 },
            ],
            Green: [
                { x: 0, y: 0 },
                { x: 255, y: 255 },
            ],
            Blue: [
                { x: 0, y: 0 },
                { x: 255, y: 255 },
            ],
        },
        // Mode Courbe Luminance pure (sans dérive de saturation) & Courbe Sat vs Luma
        lumaCurveMode: false,
        satVsLuma: {
            shadows: 0,             // -100 .. +100
            midtones: 0,            // -100 .. +100
            highlights: 0,          // -100 .. +100
        },
        // HSL 8 bands
        hsl: {
            Red: { h: 0, s: 0, l: 0 },
            Orange: { h: 0, s: 0, l: 0 },
            Yellow: { h: 0, s: 0, l: 0 },
            Green: { h: 0, s: 0, l: 0 },
            Aqua: { h: 0, s: 0, l: 0 },
            Blue: { h: 0, s: 0, l: 0 },
            Purple: { h: 0, s: 0, l: 0 },
            Magenta: { h: 0, s: 0, l: 0 },
        },
        // Uniformité du Teint & Séparation de Fréquences Portrait GPU
        skinToneUniformity: 0,      // 0 .. 100
        skinTargetHue: 22,          // 5 .. 42° (teinte chair cible dorée/pêche)
        skinFrequencyHeal: 0,       // 0 .. 100 (lissage basse fréquence du derme sans flouter le grain de peau)
        skinPoreMicroDetail: 0,     // -50 .. +100 (micro-relief haute fréquence des pores)
        // Inversion de Négatifs Argentiques Couleur C-41 / ECN-2 & N&B (Film Negative Lab Inverter)
        filmNegative: {
            enabled: false,
            stock: 'c41_warm',  // 'c41_warm' | 'c41_cool' | 'ecn2_tungsten' | 'bw_silver' (anciens noms : normalizeNegativeStock)
            orangeMaskRemoval: 85,  // 0 .. 100 %
            densityGamma: 1.0,      // 0.50 .. 1.80
            baseRgb: null,          // optionnel : [r, g, b] échantillonné sur le bord non exposé de la pellicule
        },
        // Simulateur d'Éclairage Relighting 2.5D par Carte de Profondeur
        depthRelight: {
            enabled: false,
            nearLight: 0,           // -100 .. +100 (éclairage du sujet au premier plan)
            farLight: 0,            // -100 .. +100 (assombrissement ou débouchage de l'arrière-plan)
            depthWarmth: 0,         // -100 .. +100 (séparation thermique chaud/froid avant/arrière-plan)
            splitPlane: 0.5,        // 0.15 .. 0.85 (plan focal de transition)
        },
        // 4. Effects (Kaona Signature) & Detail (Netteté / Réduction du bruit)
        halation: 0.0,          // 0.0 .. 1.0
        halationThreshold: 0.62,// 0.30 .. 0.90
        halationRadius: 1.0,    // 0.25 .. 2.50
        grain: 0.0,             // 0.0 .. 1.0
        grainSize: 1.0,         // multiplicateur de taille (0.5 .. 2.5)
        grainRoughness: 0.34,   // rugosité / décorrélation chromatique (0.0 .. 1.0, défaut Kaona = 0.34)
        vignette: 0.0,          // 0.0 .. 1.0
        lensCharacter: 0.0,     // 0.0 .. 1.0
        sharpenAmount: 0,       // 0 .. 150 (crs:Sharpness)
        sharpenRadius: 1.0,     // 0.5 .. 3.0 (crs:SharpenRadius)
        sharpenMasking: 20,     // 0 .. 100 (crs:SharpenEdgeMasking)
        luminanceNoise: 0,      // 0 .. 100 (crs:LuminanceSmoothing)
        colorNoise: 0,          // 0 .. 100 (crs:ColorNoiseReduction)
        // Débruitage Spectral Multi-Échelle Haute ISO (Ondelette À-Trous YCbCr — Kaona v1.0.0)
        spectralDenoise: {
            enabled: false,
            lumaWavelet: 0,             // 0 .. 100 (réduction du bruit granulaire multi-échelle)
            chromaWavelet: 0,           // 0 .. 100 (suppression des marbrures chromatiques basse fréquence)
            microTexturePreserve: 65,   // 0 .. 100 (préservation directionnelle des contours et micro-détails)
        },
        // Calibration Primaries + LumiereCalib
        calibration: {
            shadowTint: 0,
            redHue: 0,
            redSat: 0,
            greenHue: 0,
            greenSat: 0,
            blueHue: 0,
            blueSat: 0,
            calibR: 1.0,
            calibG: 1.0,
            calibB: 1.0,
        },
        // Color Grading / Virage 3 voies (Ombres, Tons moyens & Hautes lumières)
        colorGrading: {
            shadowHue: 215,
            shadowSat: 0,
            midtoneHue: 35,
            midtoneSat: 0,
            highlightHue: 42,
            highlightSat: 0,
            balance: 0,
            blending: 50,
        },
        // Transformation géométrique Upright & Corrections d'objectif (Optique Physique cos⁴θ)
        transform: {
            vertical: 0,            // -100 .. +100 (crs:PerspectiveVertical)
            horizontal: 0,          // -100 .. +100 (crs:PerspectiveHorizontal)
            aspect: 0,              // -100 .. +100 (crs:PerspectiveAspect)
            lensDistortion: 0,      // -100 .. +100 (crs:LensManualDistortionAmount)
            chromaticAberration: 0, // 0 .. 100 (crs:DefringePurpleAmount)
            cos4Falloff: 0,         // 0 .. 100 (Compensation physique d'illumination périphérique cos⁴θ)
            edgeMicroContrast: 0,   // 0 .. 100 (Restauration du piqué / micro-contraste dans les coins)
            flatFieldCast: 0,       // -100 .. +100 (Correction Champ Plat : dérive colorimétrique magenta/verte aux coins)
            uprightMode: 'off',     // 'off' | 'auto' | 'level' | 'vertical' | 'full' | 'guided'
            guidedLines: [],        // 2 à 4 lignes tracées sur la photo [{ x1, y1, x2, y2, kind }]
            constrainCrop: false,   // Contraindre le recadrage pour éliminer les coins vides
            constrainOffsetX: 0,    // -100 .. +100 (Panoramique horizontal X dans la zone contrainte)
            constrainOffsetY: 0,    // -100 .. +100 (Panoramique vertical Y dans la zone contrainte)
        },
        hotPixelRemoval: 0,         // 0 .. 100 (Suppression des pixels chauds / bloqués capteur)
        // Épreuvage écran ICC Papier & Encre (Soft Proofing S — v1.3)
        softProof: {
            enabled: false,
            paperProfile: 'matte_cotton', // 'hahnemuhle_photo_rag' | 'canson_platine_baryta' | 'ilford_gold_silk' | 'fogra39_cmyk' | 'srgb_web'
            simulatePaperAndInk: true,
            renderingIntent: 'perceptual', // 'perceptual' | 'relative'
            showGamutWarning: false,
        },
        // D9 · Rendu Tonal Cinéma (AgX / Filmic Sigmoid) & Moniteur False Color IRE
        cinemaTone: {
            mode: 'standard',       // 'standard' | 'agx' | 'filmic'
            punch: 0,               // -50 .. +100
            highlightRoll: 50,      // 0 .. 100
            falseColorIre: false,
        },
        // D2 · Saturation Soustractive CMJ (ColorSlice) & Effet Helmholtz-Kohlrausch
        subtractiveColor: {
            density: 0,             // -100 .. +100
            subtractiveSat: 0,      // -100 .. +100
            hkCompensation: 70,     // 0 .. 100 %
            skinSlice: 0,           // -100 .. +100
        },
        // D1 · Ultra HDR / XDR Gain Map (ISO 21496-1)
        ultraHdr: {
            enabled: false,
            headroomStops: 2.2,     // +1.0 .. +4.0 EV
            specularPunch: 65,      // 0 .. 100 %
        },
        // D8 · Assistant Ciel Nocturne, Pollution Lumineuse & Étoiles
        nightSky: {
            enabled: false,
            lightPollutionRemoval: 0, // 0 .. 100
            milkyWayClarity: 0,       // 0 .. 100
            starReduction: 0,         // 0 .. 100
        },
        // D4 · Épingles de retouche auto-sélectives (avec Modes de Fusion, jusqu'à 8 sur le GPU à 60 fps)
        pins: [],
        // Vague 4 · Correction Yeux Rouges / Animaux (Pet-Eye) non-destructive & Inspection Poussières (A)
        redEyes: [],
        visualizeSpots: false,
        // Mode « Tirage Argentique Labo » (Split-Grade, filtres de contraste 00 + 5)
        splitGrade: {
            enabled: false,
            softFilter00: 0,        // -100 .. +100 (Filtre 00 : douceur des hautes lumières)
            hardFilter5: 0,         // -100 .. +100 (Filtre 5 : densité Dmax des noirs profonds)
            paperTone: 'neutral',   // 'neutral' | 'warmtone' | 'selenium'
        },
        // Masquage local GPU (Filtre Dégradé Linéaire M & Filtre Radial Shift+M + Range Masks)
        localMask: {
            enabled: false,
            type: 'radial',       // 'radial' | 'linear'
            invert: false,
            centerX: 0.5,
            centerY: 0.45,
            radiusX: 0.36,
            radiusY: 0.32,
            feather: 0.55,
            angle: 0.0,
            exposure: 0.0,        // -3.0 .. +3.0 EV
            contrast: 0,          // -100 .. +100
            temperature: 0.0,     // -1.0 .. +1.0
            saturation: 0,        // -100 .. +100
            lumaRangeMin: 0.0,    // 0.0 .. 1.0 (Masque de Plage de Luminance min)
            lumaRangeMax: 1.0,    // 0.0 .. 1.0 (Masque de Plage de Luminance max)
            colorRangeEnabled: false,
            colorRangeHue: 210,   // 0 .. 360° (Masque de Plage de Couleur teinte cible)
            colorRangeTolerance: 45, // 5 .. 120° (Tolérance chromatique)
        },
        // 9. Crop & Framing
        crop: {
            ratio: 'Original',  // 'Original' | '4:3' | '3:2' | '16:9' | '1:1' | '4:5'
            turns: 0,           // quarts de tour
            straighten: 0.0,    // degrés (-45 .. +45)
            scale: 1.0,         // zoom (1.0 .. 3.0)
            offsetX: 0.0,       // -0.5 .. +0.5
            offsetY: 0.0,       // -0.5 .. +0.5
        },
        // v2.0 Pro Core : Vrai pipeline RAW 14/16-bit Kelvin, Tone Mapping Local (Guided Filter),
        // Profils d'Objectifs Auto (Sony/Canon/Nikon/Fujifilm/Sigma/Tamron/Leica), Couleur ciblée 3D & Masques Empilables
        wbMode: 'as_shot',      // 'as_shot' | 'auto' | 'daylight' | 'cloudy' | 'shade' | 'tungsten' | 'fluorescent' | 'flash' | 'custom'
        wbKelvin: 5500,         // 2000 .. 50000 K
        wbTint: 0,              // -150 .. +150
        localToneMapping: true, // Filtre guidé multi-échelle sans halos pour Hautes lumières / Ombres
        lensCorrections: {
            lensProfileEnabled: false,
            profileId: 'auto',
            lensDistortionAmount: 100, // 0 .. 200 %
            lensVignetteAmount: 100,   // 0 .. 200 %
            removeChromaticAberration: false,
            lensDefringe: 0,           // 0 .. 100
            lensManualDistortion: 0,   // -100 .. +100
            lensManualVignette: 0,     // -100 .. +100
        },
        pointColors: [],
        visualizePointColorIndex: -1,
        localMasks: [],
        showLocalMaskOverlay: false,
        activeLocalMaskIndex: -1,
        // Émulation film Kaona (négatif → tirage, halation, grain, diffusion, objectif, prisme)
        film: defaultFilmSettings(),
    };
}

const GRADE_VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_uv;
void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_uv;
void main() {
    v_uv = a_position * 0.5 + 0.5;
    // Flip Y so texture top-left matches image top-left
    v_uv.y = 1.0 - v_uv.y;
    gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

// Passe 1 GPU (Étalonnage colorimétrique & Masques locaux -> FBO RGBA16F/RGBA8)
const GRADE_FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_image;
uniform sampler3D u_lut;
uniform sampler2D u_curveLut;
uniform sampler2D u_localMaskAtlas;

uniform vec2 u_resolution;
uniform vec2 u_imageSize;

// v2.0 Pro Core : Capteur RAW 14/16-bit linéaire RGBA16F, Tone Mapping Local, Profils Optiques, Couleur ciblée 3D & Masques Empilables
uniform int u_isLinearRaw16;        // 1 lorsque u_image contient des half-floats linéaires scène [0..16]
uniform vec2 u_kelvinDelta;         // (deltaKelvinNorm -1..1, deltaTintNorm -1..1) en mode RAW Kelvin
uniform int u_localToneMapping;     // 1 = Filtre guidé multi-échelle respectueux des contours pour Highlights/Shadows
uniform vec4 u_lensProfile;         // (k1, k2, vignetteGainStops, autoCropScale)
uniform vec3 u_lensCA;              // (caRed, caBlue, defringe 0..1)
uniform int u_pointColorCount;
uniform vec4 u_pcRefOklch[8];       // (refL, refC, refHueDeg, enabled 0/1)
uniform vec4 u_pcShiftTol[8];       // (dHueDeg, dSatScale, dLumShift, hTolDeg)
uniform vec2 u_pcTolCL[8];          // (cTol, lTol)
uniform int u_visPointColorIdx;     // -1 = off, 0..7 = isole la plage en couleur sur fond N&B
uniform int u_localMaskCount;       // 0..4 masques empilables dans u_localMaskAtlas.rgba
uniform vec4 u_lmAdj1[4];           // (exposureEV, contrast -1..1, highlights -1..1, shadows -1..1)
uniform vec4 u_lmAdj2[4];           // (temp -1..1, tint -1..1, sat -1..1, clarityDehaze -1..1)
uniform int u_showMaskOverlayCh;    // -1 = off, 0..3 = affiche l'incrustation Rubylith du masque actif

// Stage 1: Base & Adaptive
uniform int u_neutralRawBase;
uniform vec3 u_adaptiveGain;
uniform vec2 u_adaptiveLevels; // (black, white)

// Stage 3: White balance, Basic Tone, Spatial Detail, HSL, Calibration
uniform vec2 u_whiteBalance;   // (temperature -1..1, tint -1..1)
uniform float u_exposure;      // stops (-4..+4)
uniform vec4 u_basicTone1;     // (contrast, highlights, shadows, whites) in -1..1
uniform float u_blacks;        // in -1..1
uniform vec3 u_detail;         // (clarity, texture, dehaze) in -1..1
uniform vec2 u_presence;       // (vibrance, saturation) in -1..1

// HSL 8 bands: Red, Orange, Yellow, Green, Aqua, Blue, Purple, Magenta
uniform vec3 u_hsl[8];         // each: (hueShift deg, sat -1..1, lum -1..1)

// Calibration
uniform vec4 u_calibRG;        // (redHue, redSat, greenHue, greenSat) in -1..1
uniform vec3 u_calibB;         // (blueHue, blueSat, shadowTint) in -1..1
uniform vec3 u_lumiereCalib;   // (calibR, calibG, calibB)

// Color Grading / Split Toning 3-Way (Shadows, Midtones, Highlights)
uniform vec4 u_splitToning;    // (shadowHueDeg, shadowSat 0..1, highlightHueDeg, highlightSat 0..1)
uniform float u_splitBalance;  // -1..1
uniform vec3 u_midtoneGrading; // (midtoneHueDeg, midtoneSat 0..1, blending 0..1)

// Transform (Upright Perspective & Lens Corrections) + Soft Proofing
uniform vec4 u_transformGeom;       // (vertical -1..1, horizontal -1..1, aspect -1..1, lensDistortion -1..1)
uniform float u_chromaticAberration;// 0..1
uniform vec2 u_opticalFalloff;      // (cos4Falloff 0..1, edgeMicroContrast 0..1)
uniform vec4 u_satVsLuma;           // (lumaCurveMode 0/1, shadows -1..1, midtones -1..1, highlights -1..1)
uniform vec4 u_softProof;           // (enabled 0/1, paperProfile 0..4, showGamutWarning 0/1, simulatePaperAndInk 0/1)
uniform vec4 u_cinemaTone;          // (mode 0=std/1=agx/2=filmic, punch -0.5..1.0, highlightRoll 0..1, falseColorIre 0/1)
uniform vec4 u_subtractiveColor;    // (density -1..1, subtractiveSat -1..1, hkCompensation 0..1, skinSlice -1..1)
uniform vec3 u_ultraHdr;            // (enabled 0/1, headroomStops 1..4, specularPunch 0..1)
uniform vec4 u_nightSky;            // (enabled 0/1, lightPollution 0..1, milkyWayClarity 0..1, starReduction 0..1)
uniform int u_retouchPinCount;
uniform vec4 u_upPosRad[8];         // (x, y, radius, invert 0/1)
uniform vec4 u_upRefSel[8];         // (refR, refG, refB, chromaSel 0..1)
uniform vec4 u_upAdj1[8];           // (exposureEV, contrast -1..1, temp -1..1, sat -1..1)
uniform vec4 u_upAdj2[8];           // (lumaSel 0..1, opacity 0..1, blendMode 0..7, dehaze -1..1)

// Masquage local GPU (Radial & Dégradé linéaire + Plages de Luminance / Couleur)
uniform vec4 u_maskGeom;       // (centerX, centerY, radiusX, radiusY)
uniform vec4 u_maskParams;     // (type: 0=off/1=radial/2=linear, feather, angleRad, invert: 0/1)
uniform vec4 u_maskAdjust;     // (exposureEV, contrast -1..1, temperature -1..1, saturation -1..1)
uniform vec4 u_maskRange;      // (lumaMin 0..1, lumaMax 0..1, colorHueDeg 0..360, colorTolDeg <=0 off)
uniform vec2 u_skinUniformity; // (amount 0..1, targetHueDeg 0..45)
uniform vec2 u_skinFreq;       // (skinFrequencyHeal 0..1, skinPoreMicroDetail -0.5..1.0)
uniform vec4 u_filmNegative;   // (enabled 0/1, stockIdx 0..3, orangeMaskRemoval 0..1, densityGamma 0.5..1.8)
uniform vec3 u_filmBaseRgb;    // RGB [0..1] du masque orange / base acétate du négatif
uniform int u_depthRelightEnabled;
uniform vec4 u_depthRelight;   // (nearLight -1..1, farLight -1..1, depthWarmth -1..1, splitPlane 0.15..0.85)
uniform float u_flatFieldCast; // -1..1 (Correction Champ Plat : dérive magenta/verte aux coins)
uniform vec4 u_splitGrade;     // (enabled 0/1, softFilter00 -1..1, hardFilter5 -1..1, paperTone 0=neutral/1=warm/2=selenium)
uniform int u_focusPeaking;    // 0 or 1 (Surbrillance des arêtes nettes Focus Peaking F)
uniform int u_visualizeSpots;  // 0 or 1 (Détecteur de Taches Capteur / Visualize Spots touche A)

// Stage 4: Halation
uniform vec3 u_halation;       // (amount 0..1, threshold 0.3..0.9, radiusScale 0.25..2.5)

// Stage 5 & 6: Look 3D LUT & Intensity
uniform float u_lutIntensity;  // 0..1
uniform int u_hasLut;
uniform float u_lutDim;        // 33.0 by default

// Stage 7: Lens Character, Vignette, Black Point, Detail (Sharpening & Noise Reduction)
uniform float u_lensCharacter; // 0..1
uniform float u_vignette;      // 0..1
uniform float u_blackPoint;    // -0.4..+0.4
uniform vec3 u_sharpen;        // (amount 0..1.5, radius 0.5..3.0, masking 0..1)
uniform vec2 u_noiseReduction; // (lumaNoise 0..1, colorNoise 0..1)
uniform vec4 u_spectralDenoise;// (enabled 0/1, lumaWavelet 0..1, chromaWavelet 0..1, microTexturePreserve 0..1)

// Stage 8: Film Grain (FilmGrain.ci.metal)
uniform vec3 u_grain;          // (amount, grainSize, chroma)

// Stage 9: Crop & Viewfinder Overlays
uniform vec4 u_cropRect;       // (minX, minY, width, height) in normalized UV
uniform float u_straightenRad; // angle in radians
uniform int u_turns;           // 0, 1, 2, 3
uniform int u_compareMode;     // 0 = normal, 1 = full before, 2 = split vertical
uniform float u_splitPos;      // 0..1
uniform int u_showClipping;    // 0 or 1

const vec3 LUMA_WEIGHTS = vec3(0.2126, 0.7152, 0.0722);

float srgbToLinear(float x) {
    return x <= 0.04045 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4);
}

float linearToSrgb(float x) {
    float c = max(0.0, x);
    return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055;
}

// House 5-point curve from RenderPipeline.applyHouseCurve:
// (0,0), (0.25,0.22), (0.50,0.50), (0.75,0.78), (1.00,1.00)
float houseToneCurveChannel(float x) {
    float g = pow(clamp(x, 0.0, 1.0), 1.25);
    // Smooth S-curve matching (0.25 -> 0.22, 0.50 -> 0.50, 0.75 -> 0.78)
    float s = g - 0.12 * sin(6.2831853 * g);
    return clamp(s, 0.0, 1.0);
}

vec3 applyHouseCurve(vec3 c) {
    vec3 curved = vec3(
        houseToneCurveChannel(c.r),
        houseToneCurveChannel(c.g),
        houseToneCurveChannel(c.b)
    );
    float l = dot(curved, LUMA_WEIGHTS);
    return clamp(mix(vec3(l), curved, 1.18), 0.0, 1.0);
}

// Stage 3a: White Balance (6500K neutral reference, CITemperatureAndTint analogue)
vec3 applyWhiteBalance(vec3 c, float temp, float tint) {
    if (abs(temp) < 0.001 && abs(tint) < 0.001) return c;
    // Warm/cool LMS-style chromatic adaptation in sRGB
    vec3 gain = vec3(
        1.0 + temp * 0.18 + tint * 0.05,
        1.0 - tint * 0.10,
        1.0 - temp * 0.18 + tint * 0.05
    );
    return clamp(c * gain, 0.0, 1.0);
}

// Stage 3b: Basic Tone (DevelopPreset.basicTone)
float basicToneScalar(float l) {
    float contrast = u_basicTone1.x;
    float highlights = u_basicTone1.y;
    float shadows = u_basicTone1.z;
    float whites = u_basicTone1.w;
    float blacks = u_blacks;

    float y = l;
    y += contrast * 0.5 * (l - 0.5) * 4.0 * l * (1.0 - l);
    y += shadows * 0.25 * 4.0 * l * pow(1.0 - l, 2.0) * 1.7;
    y += highlights * 0.25 * 4.0 * pow(l, 2.0) * (1.0 - l) * 1.7;
    y += whites * 0.12 * pow(l, 3.0);
    y += blacks * 0.12 * pow(1.0 - l, 3.0);
    return clamp(y, 0.0, 1.0);
}

vec3 toHSL(vec3 c) {
    float maxC = max(c.r, max(c.g, c.b));
    float minC = min(c.r, min(c.g, c.b));
    float l = (maxC + minC) * 0.5;
    float d = maxC - minC;
    if (d <= 1e-6) return vec3(0.0, 0.0, l);
    float s = l > 0.5 ? d / max(2.0 - maxC - minC, 1e-6) : d / max(maxC + minC, 1e-6);
    float h;
    if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    return vec3(h * 60.0, s, l);
}

float hueChannel(float p, float q, float t0) {
    float t = t0;
    if (t < 0.0) t += 1.0;
    if (t > 1.0) t -= 1.0;
    if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
    if (t < 0.5) return q;
    if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
    return p;
}

vec3 fromHSL(float h, float s, float l) {
    if (s <= 1e-6) return vec3(l);
    float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
    float p = 2.0 * l - q;
    float hn = h / 360.0;
    return vec3(
        hueChannel(p, q, hn + 1.0 / 3.0),
        hueChannel(p, q, hn),
        hueChannel(p, q, hn - 1.0 / 3.0)
    );
}

vec3 applyHSLAndPresence(vec3 c) {
    vec3 hsl = toHSL(c);
    float h = hsl.x;
    float s = hsl.y;
    float l = hsl.z;

    if (s > 1e-4) {
        const float centres[8] = float[8](0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 270.0, 300.0);
        float hueShift = 0.0;
        float satShift = 0.0;
        float lumShift = 0.0;

        for (int i = 0; i < 8; i++) {
            float here = centres[i];
            float nextC = i < 7 ? centres[i + 1] : 360.0;
            float prevC = i > 0 ? centres[i - 1] : -60.0;
            float d = h - here;
            if (d > 180.0) d -= 360.0;
            if (d < -180.0) d += 360.0;
            float span = d >= 0.0 ? (nextC - here) : (here - prevC);
            float weight = max(0.0, 1.0 - abs(d) / max(span, 1.0));
            if (weight > 0.0) {
                hueShift += weight * u_hsl[i].x;
                satShift += weight * u_hsl[i].y;
                lumShift += weight * u_hsl[i].z;
            }
        }
        h = mod(h + hueShift, 360.0);
        if (h < 0.0) h += 360.0;
        s = clamp(s * (1.0 + satShift), 0.0, 1.0);
        l = clamp(l + lumShift * 0.3 * s * min(l, 1.0 - l) * 2.0, 0.0, 1.0);

        // Uniformité du Teint :
        // Harmonise les teintes chair [4°..48°] vers la teinte cible (u_skinUniformity.y)
        if (u_skinUniformity.x > 0.005) {
            float skinCenter = 24.0;
            float distSkin = h - skinCenter;
            if (distSkin > 180.0) distSkin -= 360.0;
            if (distSkin < -180.0) distSkin += 360.0;
            float skinMask = 1.0 - smoothstep(14.0, 28.0, abs(distSkin));
            skinMask *= smoothstep(0.08, 0.22, s) * (1.0 - smoothstep(0.75, 0.95, s));
            if (skinMask > 0.001) {
                float targetH = u_skinUniformity.y;
                float diffTarget = targetH - h;
                if (diffTarget > 180.0) diffTarget -= 360.0;
                if (diffTarget < -180.0) diffTarget += 360.0;
                h = mod(h + diffTarget * u_skinUniformity.x * skinMask * 0.85 + 360.0, 360.0);
                // Adoucit les écarts de saturation sur l'épiderme
                s = mix(s, clamp(s, 0.22, 0.54), u_skinUniformity.x * skinMask * 0.55);
            }
        }
    }

    // Global Saturation & Vibrance (DevelopPreset.saturation)
    s *= 1.0 + u_presence.y;
    s *= 1.0 + u_presence.x * (1.0 - s) * 0.8;
    return fromHSL(h, clamp(s, 0.0, 1.0), l);
}

vec3 applyCalibration(vec3 c) {
    float l = dot(c, LUMA_WEIGHTS);
    float dr = c.r - l;
    float dg = c.g - l;
    float db = c.b - l;

    float nr = dr * (1.0 + u_calibRG.y * 0.5) + dg * (u_calibRG.x * 0.22) - db * (u_calibRG.x * 0.12);
    float ng = dg * (1.0 + u_calibRG.w * 0.5) - dr * (u_calibRG.z * 0.18) + db * (u_calibRG.z * 0.18);
    float nb = db * (1.0 + u_calibB.y * 0.5) + dr * (u_calibB.x * 0.15) - dg * (u_calibB.x * 0.22);

    float shMask = pow(1.0 - clamp(l, 0.0, 1.0), 2.0);
    vec3 res = vec3(
        l + nr + u_calibB.z * 0.06 * shMask,
        l + ng - u_calibB.z * 0.06 * shMask,
        l + nb
    );
    return clamp(res * u_lumiereCalib, 0.0, 1.0);
}

vec3 applyColorGrading(vec3 c) {
    float shSat = u_splitToning.y;
    float midSat = u_midtoneGrading.y;
    float hiSat = u_splitToning.w;
    if (shSat <= 0.001 && midSat <= 0.001 && hiSat <= 0.001) return c;

    float l = clamp(dot(c, LUMA_WEIGHTS), 0.0, 1.0);
    float pivot = clamp(0.5 - u_splitBalance * 0.35, 0.12, 0.88);
    float blendSpread = mix(0.55, 1.35, clamp(u_midtoneGrading.z, 0.0, 1.0));
    float shWeight = clamp((pivot - l) / max(pivot * blendSpread, 0.05), 0.0, 1.0);
    float hiWeight = clamp((l - pivot) / max((1.0 - pivot) * blendSpread, 0.05), 0.0, 1.0);
    shWeight = shWeight * shWeight * (3.0 - 2.0 * shWeight);
    hiWeight = hiWeight * hiWeight * (3.0 - 2.0 * hiWeight);
    float midWeight = clamp(1.0 - abs(l - pivot) * 2.1, 0.0, 1.0);
    midWeight = midWeight * midWeight * (3.0 - 2.0 * midWeight);

    vec3 shTint = fromHSL(mod(u_splitToning.x, 360.0), 1.0, 0.5) - vec3(0.5);
    vec3 midTint = fromHSL(mod(u_midtoneGrading.x, 360.0), 1.0, 0.5) - vec3(0.5);
    vec3 hiTint = fromHSL(mod(u_splitToning.z, 360.0), 1.0, 0.5) - vec3(0.5);

    vec3 offset = shTint * (shSat * shWeight * 0.28)
                + midTint * (midSat * midWeight * 0.24)
                + hiTint * (hiSat * hiWeight * 0.28);
    return clamp(c + offset, 0.0, 1.0);
}

// D2: Subtractive CMY Film Density (ColorSlice) & Helmholtz-Kohlrausch compensation
vec3 applySubtractiveColorSliceGlsl(vec3 c) {
    if (abs(u_subtractiveColor.x) < 0.002 && abs(u_subtractiveColor.y) < 0.002 && abs(u_subtractiveColor.w) < 0.002) {
        return c;
    }
    vec3 lin = vec3(
        max(1e-4, srgbToLinear(c.r)),
        max(1e-4, srgbToLinear(c.g)),
        max(1e-4, srgbToLinear(c.b))
    );
    const float INV_LN10 = 0.4342944819;
    vec3 dCmy = -log(clamp(lin, vec3(1e-4), vec3(1.5))) * INV_LN10;
    float neutralD = (dCmy.x + dCmy.y + dCmy.z) / 3.0;
    vec3 chromD = dCmy - vec3(neutralD);

    vec3 hsl = toHSL(c);
    float chromaApprox = clamp((max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))) * 0.45, 0.0, 0.45);
    float hueRad = hsl.x * 0.0174532925;
    float dSkin = abs(hsl.x - 24.0);
    if (dSkin > 180.0) dSkin = 360.0 - dSkin;
    float skinMask = (1.0 - smoothstep(12.0, 32.0, dSkin)) * clamp(chromaApprox * 5.0, 0.0, 1.0);

    float satFactor = max(0.0, 1.0 + u_subtractiveColor.y * 0.85 + u_subtractiveColor.w * 0.65 * skinMask);
    chromD *= satFactor;

    float hk = clamp(
        0.42 + 0.48 * max(0.0, cos(hueRad - 0.15))
             + 0.45 * max(0.0, cos(hueRad - 4.18))
             - 0.26 * max(0.0, cos(hueRad - 1.05)),
        0.14,
        1.0
    ) * clamp(u_subtractiveColor.z, 0.0, 1.0);

    float deltaGain = max(-0.35, satFactor - 1.0);
    float extraD = u_subtractiveColor.x * 0.34 * clamp(chromaApprox * 3.8, 0.0, 1.0)
                 + deltaGain * chromaApprox * hk * 0.95;
    float finalNeutralD = max(0.0, neutralD + extraD);
    vec3 outLin = pow(vec3(10.0), -(vec3(finalNeutralD) + chromD));
    return vec3(linearToSrgb(outLin.r), linearToSrgb(outLin.g), linearToSrgb(outLin.b));
}

float blendRetouchPinCh(float b, float s, float mode) {
    if (mode < 0.5) return s; // normal
    if (mode < 1.5) return b < 0.5 ? 2.0 * b * s : 1.0 - 2.0 * (1.0 - b) * (1.0 - s); // overlay
    if (mode < 2.5) return 1.0 - (1.0 - b) * (1.0 - s); // screen
    if (mode < 3.5) return clamp(b + s, 0.0, 1.0); // linear-dodge
    if (mode < 4.5) { // soft-light
        return s <= 0.5
            ? b - (1.0 - 2.0 * s) * b * (1.0 - b)
            : b + (2.0 * s - 1.0) * ((b <= 0.25 ? ((16.0 * b - 12.0 * b) * b + 4.0 * b) : sqrt(b)) - b);
    }
    return b * s; // multiply
}

// D4: Auto-selective retouch pins with blend modes
vec3 applyRetouchPinsGlsl(vec3 c, vec2 uv) {
    if (u_retouchPinCount <= 0) return c;
    vec3 orig = c;
    float origL = dot(orig, LUMA_WEIGHTS);
    for (int i = 0; i < 8; i++) {
        if (i < u_retouchPinCount) {
            vec4 posRad = u_upPosRad[i];
            float rad = max(0.02, posRad.z);
            float dist = distance(uv, posRad.xy);
            if (dist < rad * 1.45 || posRad.w >= 0.5) {
                float spatialW = exp(-(dist * dist) / (2.0 * (rad * 0.58) * (rad * 0.58)));
                vec3 refRgb = u_upRefSel[i].rgb;
                float refL = dot(refRgb, LUMA_WEIGHTS);
                float lumaSel = u_upAdj2[i].x;
                float chromaSel = u_upRefSel[i].w;
                float sigmaL = 0.42 - lumaSel * 0.34;
                float sigmaC = 0.36 - chromaSel * 0.29;
                float dL = abs(origL - refL);
                float dC = distance(orig - vec3(origL), refRgb - vec3(refL));
                float lumaW = lumaSel <= 0.01 ? 1.0 : exp(-(dL * dL) / (2.0 * sigmaL * sigmaL));
                float chromaW = chromaSel <= 0.01 ? 1.0 : exp(-(dC * dC) / (2.0 * sigmaC * sigmaC));
                float w = clamp(spatialW * lumaW * chromaW, 0.0, 1.0);
                if (posRad.w > 0.5) w = 1.0 - w;
                w *= clamp(u_upAdj2[i].y, 0.0, 1.0);
                if (w > 0.002) {
                    vec4 adj1 = u_upAdj1[i];
                    float evGain = exp2(adj1.x * 0.65);
                    vec3 t = clamp(c * evGain, 0.0, 1.0);
                    t.r = clamp(t.r + adj1.z * 0.11, 0.0, 1.0);
                    t.b = clamp(t.b - adj1.z * 0.11, 0.0, 1.0);
                    float cont = adj1.y + u_upAdj2[i].w * 0.55;
                    t = clamp((t - 0.5) * (1.0 + cont * 0.75) + 0.5, 0.0, 1.0);
                    float lumT = dot(t, LUMA_WEIGHTS);
                    t = clamp(vec3(lumT) + (t - vec3(lumT)) * max(0.0, 1.0 + adj1.w), 0.0, 1.0);

                    float bm = u_upAdj2[i].z;
                    vec3 blended = t;
                    if (bm > 5.5 && bm < 6.5) {
                        float dLum = dot(t, LUMA_WEIGHTS) - dot(c, LUMA_WEIGHTS);
                        blended = clamp(c + vec3(dLum), 0.0, 1.0);
                    } else if (bm > 6.5) {
                        float dLum = dot(c, LUMA_WEIGHTS) - dot(t, LUMA_WEIGHTS);
                        blended = clamp(t + vec3(dLum), 0.0, 1.0);
                    } else if (bm > 0.5) {
                        blended = vec3(
                            blendRetouchPinCh(c.r, t.r, bm),
                            blendRetouchPinCh(c.g, t.g, bm),
                            blendRetouchPinCh(c.b, t.b, bm)
                        );
                    }
                    c = clamp(mix(c, blended, w), 0.0, 1.0);
                }
            }
        }
    }
    return c;
}

float agxPolyGlsl(float x) {
    float x2 = x * x;
    float x4 = x2 * x2;
    return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

// D9: Cinema Tone Mapping (AgX / Filmic Sigmoid)
vec3 applyCinemaToneMapGlsl(vec3 c) {
    if (u_cinemaTone.x < 0.5) return c;
    vec3 lin = vec3(srgbToLinear(c.r), srgbToLinear(c.g), srgbToLinear(c.b));
    if (u_cinemaTone.x < 1.5) {
        // AgX anti-LED clipping
        float inset = clamp(0.10 + u_cinemaTone.z * 0.12, 0.04, 0.26);
        vec3 irgb = vec3(
            (1.0 - inset) * lin.r + (inset * 0.62) * lin.g + (inset * 0.38) * lin.b,
            (inset * 0.32) * lin.r + (1.0 - inset * 0.82) * lin.g + (inset * 0.50) * lin.b,
            (inset * 0.30) * lin.r + (inset * 0.45) * lin.g + (1.0 - inset * 0.75) * lin.b
        );
        float minEv = -10.0;
        float maxEv = 4.5 - u_cinemaTone.z * 1.4;
        vec3 ev = clamp((log2(max(irgb, vec3(1e-6))) - minEv) / (maxEv - minEv), 0.0, 1.0);
        vec3 agx = clamp(vec3(agxPolyGlsl(ev.r), agxPolyGlsl(ev.g), agxPolyGlsl(ev.b)), 0.0, 1.0);
        float p = 1.0 + u_cinemaTone.y * 0.625;
        float lum = dot(agx, LUMA_WEIGHTS);
        float satRestore = 1.08 + u_cinemaTone.y * 0.22 * (1.0 - lum * 0.65);
        return clamp(pow(clamp(vec3(lum) + (agx - vec3(lum)) * satRestore, 0.0, 1.0), vec3(p)), 0.0, 1.0);
    }
    // Filmic Sigmoid
    float shoulder = 0.85 + (1.0 - u_cinemaTone.z) * 1.4;
    float slope = 1.0 + u_cinemaTone.y * 0.55;
    float linLum = max(1e-5, dot(lin, LUMA_WEIGHTS));
    float x = linLum * 1.18;
    float mappedLum = clamp(pow(clamp((x * (1.0 + x / (shoulder * shoulder))) / (1.0 + x), 0.0, 1.0), slope), 0.0, 1.0);
    vec3 scaledLin = lin * (mappedLum / linLum);
    float hiDesat = 1.0 - smoothstep(0.72, 0.995, mappedLum) * 0.55;
    vec3 finalLin = mix(vec3(mappedLum), scaledLin, hiDesat);
    return vec3(linearToSrgb(finalLin.r), linearToSrgb(finalLin.g), linearToSrgb(finalLin.b));
}

vec3 mapFalseColorIreGlsl(float luma) {
    float ire = clamp(luma * 100.0, 0.0, 100.0);
    if (ire < 4.0) return vec3(0.424, 0.125, 0.725);
    if (ire < 16.0) return vec3(0.149, 0.400, 0.922);
    if (ire < 28.0) return vec3(0.204, 0.698, 0.839);
    if (ire >= 38.0 && ire <= 46.0) return vec3(0.133, 0.773, 0.369);
    if (ire >= 50.0 && ire <= 58.0) return vec3(0.957, 0.502, 0.596);
    if (ire >= 95.0) return vec3(0.937, 0.137, 0.173);
    if (ire >= 84.0) return vec3(0.961, 0.776, 0.165);
    float g = clamp(luma * 0.84 + 0.07, 0.0, 0.92);
    return vec3(g);
}

// Isolated highlight response curve for Halation (RenderPipeline.bloom)
float halationCoreKnee(float l, float thresh) {
    float t = clamp((l - thresh) / max(1.0 - thresh, 0.05), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}

float halationDiffuseKnee(float l, float thresh) {
    float low = max(0.15, thresh - 0.24);
    float t = clamp((l - low) / max(1.0 - low, 0.05), 0.0, 1.0);
    return t * t;
}

// Stage 7c: Black point curve (RenderPipeline.applyBlackPoint)
float blackPointChannel(float x, float shift) {
    if (abs(shift) < 0.001) return x;
    float p0, p1, p2;
    if (shift > 0.0) {
        p0 = shift;
        p1 = min(0.25 + shift * 0.80, 0.95);
        p2 = min(0.50 + shift * 0.35, 0.97);
    } else {
        float depth = -shift;
        p0 = 0.0;
        p1 = max(0.0, 0.25 - depth * 0.85);
        p2 = max(0.0, 0.50 - depth * 0.30);
    }
    // Piecewise smooth interpolation through (0,p0), (0.25,p1), (0.50,p2), (0.75,0.75), (1.0,1.0)
    if (x < 0.25) {
        float t = x / 0.25;
        return mix(p0, p1, t);
    } else if (x < 0.50) {
        float t = (x - 0.25) / 0.25;
        return mix(p1, p2, t);
    } else if (x < 0.75) {
        float t = (x - 0.50) / 0.25;
        return mix(p2, 0.75, t);
    } else {
        float t = (x - 0.75) / 0.25;
        return mix(0.75, 1.0, t);
    }
}

// Stage 8: FilmGrain.ci.metal exact procedural 2-octave kernel
vec3 applyFilmGrain(vec3 color, vec2 dc, float amount, float grainSize, float chroma) {
    if (amount <= 0.0001) return color;
    float scale = max(grainSize, 0.5);

    // --- fine octave ---
    vec2 p = dc / scale;
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 w = f * f * (3.0 - 2.0 * f);

    vec2 ha = fract(i * vec2(127.1, 311.7));
    ha += dot(ha, ha + 34.23);
    vec2 hb = fract((i + vec2(1.0, 0.0)) * vec2(127.1, 311.7));
    hb += dot(hb, hb + 34.23);
    vec2 hc = fract((i + vec2(0.0, 1.0)) * vec2(127.1, 311.7));
    hc += dot(hc, hc + 34.23);
    vec2 hd = fract((i + vec2(1.0, 1.0)) * vec2(127.1, 311.7));
    hd += dot(hd, hd + 34.23);

    float fine = mix(
        mix(fract(ha.x * ha.y), fract(hb.x * hb.y), w.x),
        mix(fract(hc.x * hc.y), fract(hd.x * hd.y), w.x),
        w.y
    );

    // --- coarse octave, rotated by ~31 degrees (cos=0.857, sin=0.515) ---
    vec2 r = dc / (scale * 2.7) + vec2(41.7, 17.3);
    vec2 q = vec2(r.x * 0.857 - r.y * 0.515, r.x * 0.515 + r.y * 0.857);
    vec2 j = floor(q);
    vec2 g = fract(q);
    vec2 v = g * g * (3.0 - 2.0 * g);

    vec2 ka = fract(j * vec2(269.5, 183.3));
    ka += dot(ka, ka + 21.11);
    vec2 kb = fract((j + vec2(1.0, 0.0)) * vec2(269.5, 183.3));
    kb += dot(kb, kb + 21.11);
    vec2 kc = fract((j + vec2(0.0, 1.0)) * vec2(269.5, 183.3));
    kc += dot(kc, kc + 21.11);
    vec2 kd = fract((j + vec2(1.0, 1.0)) * vec2(269.5, 183.3));
    kd += dot(kd, kd + 21.11);

    float coarse = mix(
        mix(fract(ka.x * ka.y), fract(kb.x * kb.y), v.x),
        mix(fract(kc.x * kc.y), fract(kd.x * kd.y), v.x),
        v.y
    );

    float mono = (fine * 0.68 + coarse * 0.32) - 0.5;
    float ch = clamp(chroma, 0.0, 1.0);
    vec3 n = vec3(
        mono,
        mix(mono, fract(fine * 7.31) - 0.5, ch),
        mix(mono, fract(coarse * 5.17) - 0.5, ch)
    );

    float luma = dot(color, LUMA_WEIGHTS);
    float density = sqrt(max(luma * (1.0 - luma), 0.0)) * 2.0;

    return clamp(color + n * amount * density, 0.0, 1.0);
}

vec2 transformCropUV(vec2 uv) {
    // Map viewport UV into cropped, straightened & Upright-corrected image UV
    vec2 local = uv - 0.5;
    // Apply quarter turns
    if (u_turns == 1) local = vec2(-local.y, local.x);
    else if (u_turns == 2) local = -local;
    else if (u_turns == 3) local = vec2(local.y, -local.x);

    // Apply straighten rotation around center
    if (abs(u_straightenRad) > 0.0001) {
        float c = cos(u_straightenRad);
        float s = sin(u_straightenRad);
        local = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
    }

    // Apply Upright Perspective (Vertical keystone, Horizontal keystone & Aspect)
    if (abs(u_transformGeom.x) > 0.001 || abs(u_transformGeom.y) > 0.001 || abs(u_transformGeom.z) > 0.001) {
        float kv = u_transformGeom.x * 0.42;
        float kh = u_transformGeom.y * 0.42;
        float asp = u_transformGeom.z * 0.28;
        float denomV = max(0.35, 1.0 - local.y * kv);
        float denomH = max(0.35, 1.0 - local.x * kh);
        local.x = (local.x / denomV) * (1.0 - asp * 0.5);
        local.y = (local.y / denomH) * (1.0 + asp * 0.5);
    }

    // Apply Optical Lens Distortion (Barrel / Pincushion radial r^2 + Brown-Conrady k1/k2 profile)
    if (abs(u_transformGeom.w) > 0.001 || abs(u_lensProfile.x) > 0.00002 || abs(u_lensProfile.y) > 0.00002) {
        local *= u_lensProfile.w > 0.1 ? u_lensProfile.w : 1.0;
        float r2 = dot(local, local) * 2.0; // r^2 normalisé aux coins = 1.0
        float k1Total = (-u_transformGeom.w * 0.19) + u_lensProfile.x;
        float k2Total = u_lensProfile.y;
        local *= max(0.25, 1.0 + k1Total * r2 + k2Total * r2 * r2);
    }

    vec2 mapped = local + 0.5;
    return u_cropRect.xy + mapped * u_cropRect.zw;
}

vec3 sampleRawOrSrgbTex(vec2 uv) {
    vec2 d = uv - 0.5;
    float r2 = dot(d, d) * 2.0;
    float caManualR = -u_chromaticAberration * 0.0065;
    float caManualB = u_chromaticAberration * 0.0065;
    float rShift = 1.0 + caManualR + u_lensCA.x * r2;
    float bShift = 1.0 + caManualB + u_lensCA.y * r2;
    vec3 rawC;
    if (abs(rShift - 1.0) > 0.00002 || abs(bShift - 1.0) > 0.00002) {
        rawC = vec3(
            textureLod(u_image, clamp(0.5 + d * rShift, 0.0, 1.0), 0.0).r,
            textureLod(u_image, clamp(uv, 0.0, 1.0), 0.0).g,
            textureLod(u_image, clamp(0.5 + d * bShift, 0.0, 1.0), 0.0).b
        );
    } else {
        rawC = textureLod(u_image, clamp(uv, 0.0, 1.0), 0.0).rgb;
    }
    return max(rawC, vec3(0.0));
}

vec3 sampleBaseColor(vec2 uv) {
    vec3 c = sampleRawOrSrgbTex(uv);

    // Si texture capteur 14/16-bit linéaire RGBA16F (KR16) :
    // 1. Appliquer la compensation de vignettage du profil optique en vraie lumière linéaire,
    // 2. Appliquer l'Exposition EV et la Balance des Blancs Kelvin / Relative en linéaire AVANT compression des hautes lumières,
    // 3. Préserver les hautes lumières au-delà de 1.0 (jusqu'à +4 EV) grâce à une épaule douce pilotée par Highlights !
    if (u_isLinearRaw16 == 1) {
        if (abs(u_lensProfile.z) > 0.005) {
            vec2 dv = (uv - 0.5) * 2.0;
            float vr2 = dot(dv, dv) * 0.5;
            c *= exp2(u_lensProfile.z * vr2 * 0.85);
        }
        // Adaptation chromatique Bradford simplifiée en lumière linéaire capteur
        float wbT = clamp(u_whiteBalance.x + u_kelvinDelta.x, -1.5, 1.5);
        float wbM = clamp(u_whiteBalance.y + u_kelvinDelta.y, -1.5, 1.5);
        vec3 wbLinGain = vec3(
            exp2(wbT * 0.68 + wbM * 0.18),
            exp2(-wbM * 0.28),
            exp2(-wbT * 0.68 + wbM * 0.18)
        );
        c *= wbLinGain * exp2(u_exposure);

        // Compression douce de la réserve capteur (> 1.0 linéaire) :
        // Plus l'utilisateur tire Highlights vers -100, plus les hautes lumières de 1.0..12.0 redescendent proprement sous 1.0 !
        float hiPull = max(0.0, -u_basicTone1.y); // 0..1 quand Highlights est entre 0 et -100
        float shoulderK = mix(0.14, 0.88, hiPull);
        float maxLin = max(c.r, max(c.g, c.b));
        if (maxLin > 0.72) {
            float excess = maxLin - 0.72;
            float compressedMax = 0.72 + (excess / (1.0 + excess * shoulderK * 2.4)) * mix(1.0, 0.56, hiPull);
            c *= compressedMax / max(maxLin, 1e-5);
        }
        c = vec3(linearToSrgb(c.r), linearToSrgb(c.g), linearToSrgb(c.b));
    } else if (abs(u_lensProfile.z) > 0.005) {
        vec2 dv = (uv - 0.5) * 2.0;
        float vr2 = dot(dv, dv) * 0.5;
        float vigLin = exp2(u_lensProfile.z * vr2 * 0.85);
        c = vec3(
            linearToSrgb(srgbToLinear(c.r) * vigLin),
            linearToSrgb(srgbToLinear(c.g) * vigLin),
            linearToSrgb(srgbToLinear(c.b) * vigLin)
        );
    }

    // Défrangeage optique (Defringe violet/vert sur les transitions à fort contraste)
    if (u_lensCA.z > 0.01) {
        float greenRef = c.g;
        float purpleExcess = max(0.0, min(c.r, c.b) - greenRef * 1.06);
        if (purpleExcess > 0.01) {
            float kill = clamp(u_lensCA.z * 0.9, 0.0, 0.95);
            c.r = mix(c.r, greenRef, kill * smoothstep(0.01, 0.14, purpleExcess));
            c.b = mix(c.b, greenRef, kill * smoothstep(0.01, 0.14, purpleExcess));
        }
    }

    if (u_neutralRawBase == 1) {
        c = applyHouseCurve(c);
    }
    // Inversion de Négatifs Argentiques Couleur C-41 / ECN-2 & N&B (Film Negative Lab Inverter)
    if (u_filmNegative.x > 0.5) {
        vec3 baseMask = mix(vec3(1.0), max(u_filmBaseRgb, vec3(0.12)), clamp(u_filmNegative.z, 0.0, 1.0));
        vec3 normTrans = clamp(c / baseMask, 0.002, 1.0);
        vec3 invPos = clamp(1.0 - normTrans, 0.0, 1.0);
        float dGamma = clamp(u_filmNegative.w, 0.45, 2.2);
        vec3 chGamma = u_filmNegative.y > 2.5
            ? vec3(1.0)
            : (u_filmNegative.y > 1.5
                ? vec3(0.95, 1.0, 1.08)
                : (u_filmNegative.y > 0.5 ? vec3(1.02, 0.98, 1.04) : vec3(1.0, 1.02, 1.06)));
        invPos = pow(invPos, chGamma * dGamma);
        invPos = smoothstep(vec3(0.02), vec3(0.98), invPos);
        if (u_filmNegative.y > 2.5) {
            float bwFilm = dot(invPos, vec3(0.29, 0.59, 0.12));
            c = vec3(bwFilm);
        } else {
            c = invPos;
        }
    }
    // Compensation physique d'illumination périphérique d'objectif (Loi en cos⁴θ en lumière linéaire)
    if (u_opticalFalloff.x > 0.005) {
        vec2 d = (uv - 0.5) * 2.0;
        float r2 = dot(d, d);
        float cosTheta = 1.0 / sqrt(1.0 + r2 * 0.42);
        float cos4Inv = 1.0 / max(0.32, pow(cosTheta, 4.0));
        float gainCos4 = mix(1.0, cos4Inv, u_opticalFalloff.x * 0.85);
        c = vec3(
            linearToSrgb(srgbToLinear(c.r) * gainCos4),
            linearToSrgb(srgbToLinear(c.g) * gainCos4),
            linearToSrgb(srgbToLinear(c.b) * gainCos4)
        );
    }
    // Correction Champ Plat Optique (Flat-Field Corner Color Cast : dérive magenta/verte aux coins)
    if (abs(u_flatFieldCast) > 0.005) {
        vec2 df = (uv - 0.5) * 2.0;
        float cornerW = smoothstep(0.24, 1.35, dot(df, df));
        c.r = clamp(c.r - u_flatFieldCast * cornerW * 0.14, 0.0, 1.0);
        c.g = clamp(c.g + u_flatFieldCast * cornerW * 0.12, 0.0, 1.0);
        c.b = clamp(c.b - u_flatFieldCast * cornerW * 0.10, 0.0, 1.0);
    }
    return c;
}

// v2.0 : Conversion sRGB <-> OkLCh 3D (Björn Ottosson) pour la Couleur ciblée précise en temps réel
vec3 srgbToOklchGlsl(vec3 c) {
    vec3 lin = vec3(srgbToLinear(c.r), srgbToLinear(c.g), srgbToLinear(c.b));
    float l = 0.4122214708 * lin.r + 0.5363325363 * lin.g + 0.0514459929 * lin.b;
    float m = 0.2119034982 * lin.r + 0.6806995451 * lin.g + 0.1073969566 * lin.b;
    float s = 0.0883024619 * lin.r + 0.2817188376 * lin.g + 0.6299787005 * lin.b;
    float l_ = pow(max(0.0, l), 1.0 / 3.0);
    float m_ = pow(max(0.0, m), 1.0 / 3.0);
    float s_ = pow(max(0.0, s), 1.0 / 3.0);
    float L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_;
    float a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_;
    float b = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_;
    float C = sqrt(a * a + b * b);
    float hDeg = mod(degrees(atan(b, a)) + 360.0, 360.0);
    return vec3(L, C, hDeg);
}

vec3 oklchToSrgbGlsl(vec3 lch) {
    float hr = radians(lch.z);
    float a = lch.y * cos(hr);
    float b = lch.y * sin(hr);
    float l_ = lch.x + 0.3963377774 * a + 0.2158037573 * b;
    float m_ = lch.x - 0.1055613458 * a - 0.0638541728 * b;
    float s_ = lch.x - 0.0894841775 * a - 1.2914855480 * b;
    float l = l_ * l_ * l_;
    float m = m_ * m_ * m_;
    float s = s_ * s_ * s_;
    float lr =  4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    float lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    float lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
    return clamp(vec3(linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb)), 0.0, 1.0);
}

float pointColorWeightGlsl(vec3 pixLch, int idx) {
    vec4 ref = u_pcRefOklch[idx];
    if (ref.w < 0.5) return 0.0;
    float dH = abs(pixLch.z - ref.z);
    if (dH > 180.0) dH = 360.0 - dH;
    float hTol = max(3.0, u_pcShiftTol[idx].w);
    vec2 tolCL = u_pcTolCL[idx];
    float distSq = (dH / hTol) * (dH / hTol)
        + ((pixLch.y - ref.y) / max(0.015, tolCL.x)) * ((pixLch.y - ref.y) / max(0.015, tolCL.x))
        + ((pixLch.x - ref.x) / max(0.04, tolCL.y)) * ((pixLch.x - ref.x) / max(0.04, tolCL.y));
    if (distSq >= 2.25) return 0.0;
    float t = clamp(1.0 - sqrt(distSq) / 1.5, 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}

vec3 applyPointColorGlsl(vec3 c) {
    if (u_pointColorCount <= 0) return c;
    vec3 origLch = srgbToOklchGlsl(c);
    vec3 curLch = origLch;
    bool changed = false;
    for (int i = 0; i < 8; i++) {
        if (i < u_pointColorCount) {
            float w = pointColorWeightGlsl(origLch, i);
            if (w > 0.002) {
                vec4 sh = u_pcShiftTol[i];
                curLch.z = mod(curLch.z + sh.x * w + 360.0, 360.0);
                curLch.y = clamp(curLch.y * max(0.0, 1.0 + sh.y * w), 0.0, 0.42);
                curLch.x = clamp(curLch.x + sh.z * w, 0.0, 1.0);
                changed = true;
            }
        }
    }
    return changed ? oklchToSrgbGlsl(curLch) : c;
}

vec3 applyStackableLocalMasksGlsl(vec3 c, vec2 uv) {
    if (u_localMaskCount <= 0) return c;
    vec4 atlas = textureLod(u_localMaskAtlas, clamp(uv, 0.0, 1.0), 0.0);
    for (int i = 0; i < 4; i++) {
        if (i < u_localMaskCount) {
            float w = i == 0 ? atlas.r : (i == 1 ? atlas.g : (i == 2 ? atlas.b : atlas.a));
            if (w > 0.002) {
                vec4 a1 = u_lmAdj1[i]; // (exposureEV, contrast, highlights, shadows)
                vec4 a2 = u_lmAdj2[i]; // (temp, tint, sat, clarityDehaze)
                float mExp = a1.x * w;
                if (abs(mExp) > 0.001) {
                    float g = exp2(mExp);
                    c = vec3(
                        linearToSrgb(srgbToLinear(c.r) * g),
                        linearToSrgb(srgbToLinear(c.g) * g),
                        linearToSrgb(srgbToLinear(c.b) * g)
                    );
                }
                if (abs(a2.x) > 0.001 || abs(a2.y) > 0.001) {
                    c = applyWhiteBalance(c, a2.x * w, a2.y * w);
                }
                if (abs(a1.z) > 0.002 || abs(a1.w) > 0.002) {
                    float l = dot(c, LUMA_WEIGHTS);
                    float hiW = smoothstep(0.45, 0.96, l);
                    float shW = 1.0 - smoothstep(0.04, 0.55, l);
                    float lNew = clamp(l + a1.z * w * 0.24 * hiW + a1.w * w * 0.26 * shW, 0.0, 1.0);
                    float ratio = l > 1e-4 ? min(lNew / l, 1.35) : 1.0;
                    c = clamp(vec3(lNew) + (c - vec3(l)) * ratio, 0.0, 1.0);
                }
                float mCont = (a1.y + a2.w * 0.45) * w;
                if (abs(mCont) > 0.001) {
                    c = clamp((c - 0.5) * (1.0 + mCont * 0.65) + 0.5, 0.0, 1.0);
                }
                float mSat = a2.z * w;
                if (abs(mSat) > 0.001) {
                    float ml = dot(c, LUMA_WEIGHTS);
                    c = clamp(mix(vec3(ml), c, max(0.0, 1.0 + mSat)), 0.0, 1.0);
                }
            }
        }
    }
    return clamp(c, 0.0, 1.0);
}

float sampleQuickGuidedLuma(vec2 p, float centerScale) {
    vec3 rc = max(textureLod(u_image, clamp(p, 0.0, 1.0), 0.0).rgb, vec3(0.0));
    float l = dot(rc, LUMA_WEIGHTS);
    if (u_isLinearRaw16 == 1) {
        l = linearToSrgb(clamp(l * centerScale, 0.0, 4.0));
    } else {
        l = clamp(l * centerScale, 0.0, 1.0);
    }
    return clamp(l, 0.0, 1.0);
}

// Core grading stages 1..3 for any sample coordinate
vec3 evaluatePreHalation(vec2 uv) {
    vec3 c = sampleBaseColor(uv);

    // Adaptive Base (AdaptiveBase.apply)
    float span = max(u_adaptiveLevels.y - u_adaptiveLevels.x, 0.5);
    float bias = -u_adaptiveLevels.x / span;
    c = clamp(c * (u_adaptiveGain / span) + vec3(bias), 0.0, 1.0);

    // Stage 3: White Balance & Exposure (si u_isLinearRaw16 == 1, déjà appliqués en vraie lumière linéaire capteur dans sampleBaseColor)
    if (u_isLinearRaw16 == 0) {
        c = applyWhiteBalance(c, u_whiteBalance.x + u_kelvinDelta.x, u_whiteBalance.y + u_kelvinDelta.y);
        if (abs(u_exposure) > 0.001) {
            float gain = exp2(u_exposure);
            c = vec3(
                linearToSrgb(srgbToLinear(c.r) * gain),
                linearToSrgb(srgbToLinear(c.g) * gain),
                linearToSrgb(srgbToLinear(c.b) * gain)
            );
        }
    }

    // Basic Tone + Tone Mapping Local Guidé Multi-Échelle sans halos (v2.0)
    float beforeL = dot(c, LUMA_WEIGHTS);
    float afterL = basicToneScalar(beforeL);
    if (u_localToneMapping == 1 && (abs(u_basicTone1.y) > 0.015 || abs(u_basicTone1.z) > 0.015)) {
        vec2 gTexel = 1.0 / max(u_imageSize, vec2(256.0));
        float rawCenterL = max(1e-4, dot(max(textureLod(u_image, clamp(uv, 0.0, 1.0), 0.0).rgb, vec3(0.0)), LUMA_WEIGHTS));
        float centerScale = u_isLinearRaw16 == 1 ? exp2(u_exposure) : clamp(beforeL / rawCenterL, 0.25, 4.0);
        float sigmaEdge = 0.14;
        float baseSum = beforeL * 1.6;
        float wSum = 1.6;
        const vec2 GDIRS[4] = vec2[4](vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0));
        for (int k = 0; k < 4; k++) {
            vec2 dir = GDIRS[k];
            float lNear = sampleQuickGuidedLuma(uv + dir * gTexel * 5.5, centerScale);
            float lWide = sampleQuickGuidedLuma(uv + dir * gTexel * 18.0, centerScale);
            float wn = exp(-abs(lNear - beforeL) / sigmaEdge);
            float ww = exp(-abs(lWide - beforeL) / (sigmaEdge * 1.25)) * 0.75;
            baseSum += lNear * wn + lWide * ww;
            wSum += wn + ww;
        }
        float guidedBaseL = baseSum / max(wSum, 1e-4);
        float detailL = beforeL - guidedBaseL;
        float mappedBaseL = basicToneScalar(guidedBaseL);
        float recoveryStrength = max(max(0.0, -u_basicTone1.y), max(0.0, u_basicTone1.z));
        float detailBoost = 1.0 + recoveryStrength * 0.38;
        afterL = clamp(mappedBaseL + detailL * detailBoost, 0.0, 1.0);
    }
    if (beforeL > 1e-5) {
        float chroma = min(afterL / beforeL, 1.25);
        c = vec3(afterL) + (c - vec3(beforeL)) * chroma;
    } else {
        c = vec3(afterL);
    }
    c = clamp(c, 0.0, 1.0);

    // Stage 2/3: Tone Curve (Parametric + Point Curves Master/R/G/B ou Mode Courbe Luma Pure)
    if (u_satVsLuma.x > 0.5) {
        float lBefore = dot(c, LUMA_WEIGHTS);
        float lCurved = textureLod(u_curveLut, vec2(clamp(lBefore, 0.0, 1.0), 0.5), 0.0).r;
        float ratio = lBefore > 1e-4 ? (lCurved / lBefore) : 1.0;
        c = clamp(c * ratio, 0.0, 1.0);
    } else {
        c.r = textureLod(u_curveLut, vec2(c.r, 0.5), 0.0).r;
        c.g = textureLod(u_curveLut, vec2(c.g, 0.5), 0.0).g;
        c.b = textureLod(u_curveLut, vec2(c.b, 0.5), 0.0).b;
    }

    // Courbe Saturation vs Luminance (Sat vs Luma 3 zones : Ombres, Moyens, Hautes lumières)
    if (abs(u_satVsLuma.y) > 0.005 || abs(u_satVsLuma.z) > 0.005 || abs(u_satVsLuma.w) > 0.005) {
        float l = dot(c, LUMA_WEIGHTS);
        float wSh = (1.0 - smoothstep(0.0, 0.48, l));
        float wHi = smoothstep(0.52, 1.0, l);
        float wMid = max(0.0, 1.0 - abs(l - 0.5) * 2.1);
        float satMod = 1.0 + u_satVsLuma.y * wSh + u_satVsLuma.z * wMid + u_satVsLuma.w * wHi;
        c = clamp(mix(vec3(l), c, max(0.0, satMod)), 0.0, 1.0);
    }

    // HSL & Presence & Calibration & Color Grading
    c = applyHSLAndPresence(c);
    c = applyCalibration(c);
    c = applyColorGrading(c);
    c = applySubtractiveColorSliceGlsl(c);
    c = applyPointColorGlsl(c);
    c = applyRetouchPinsGlsl(c, uv);
    c = applyStackableLocalMasksGlsl(c, uv);

    // D8: Ciel Nocturne & Pollution Lumineuse (soustraction douce du voile sodium urbain + Voie Lactée)
    if (u_nightSky.x > 0.5) {
        if (u_nightSky.y > 0.005) {
            float sodiumCast = max(0.0, min(c.r, c.g * 1.12) - c.b * 0.88);
            float horizonW = mix(0.45, 1.0, clamp(uv.y, 0.0, 1.0));
            float sub = sodiumCast * u_nightSky.y * 0.62 * horizonW;
            c.r = max(0.0, c.r - sub * 1.05);
            c.g = max(0.0, c.g - sub * 0.72);
            c.b = max(0.0, c.b - sub * 0.18);
        }
        if (u_nightSky.z > 0.005) {
            float nl = dot(c, LUMA_WEIGHTS);
            float mwBand = smoothstep(0.04, 0.28, nl) * (1.0 - smoothstep(0.42, 0.78, nl));
            c = clamp(c + (c - vec3(0.14)) * (u_nightSky.z * 0.45 * mwBand), 0.0, 1.0);
        }
    }

    // Masquage Local GPU (Filtre Radial Shift+M / Dégradé Linéaire M)
    if (u_maskParams.x > 0.5) {
        float w = 0.0;
        if (u_maskParams.x < 1.5) {
            // Radial Mask
            vec2 normD = (uv - u_maskGeom.xy) / max(u_maskGeom.zw, vec2(0.02));
            float dist = length(normD);
            float f = clamp(u_maskParams.y, 0.05, 1.0);
            float inner = max(0.0, 1.0 - f * 0.85);
            w = 1.0 - smoothstep(inner, 1.0 + f * 0.35, dist);
        } else {
            // Linear Gradient Mask (Sky / Ground)
            float ang = u_maskParams.z;
            vec2 dir = vec2(-sin(ang), cos(ang));
            float proj = dot(uv - u_maskGeom.xy, dir) / max(u_maskGeom.w, 0.05);
            float f = max(u_maskParams.y, 0.08);
            w = 1.0 - smoothstep(-0.5 * f, 0.5 * f, proj);
        }
        if (u_maskParams.w > 0.5) {
            w = 1.0 - w;
        }
        // Masque de Plage de Luminance (Luminosity Range Mask)
        if (u_maskRange.x > 0.005 || u_maskRange.y < 0.995) {
            float pixL = dot(c, LUMA_WEIGHTS);
            float lowW = u_maskRange.x > 0.005 ? smoothstep(max(0.0, u_maskRange.x - 0.08), u_maskRange.x + 0.04, pixL) : 1.0;
            float highW = u_maskRange.y < 0.995 ? (1.0 - smoothstep(u_maskRange.y - 0.04, min(1.0, u_maskRange.y + 0.08), pixL)) : 1.0;
            w *= lowW * highW;
        }
        // Masque de Plage de Couleur (Color Range Mask)
        if (u_maskRange.w > 0.5) {
            vec3 mHsl = toHSL(c);
            float hDiff = abs(mHsl.x - u_maskRange.z);
            if (hDiff > 180.0) hDiff = 360.0 - hDiff;
            float tol = max(5.0, u_maskRange.w);
            float colW = (1.0 - smoothstep(tol * 0.55, tol * 1.15, hDiff)) * smoothstep(0.05, 0.16, mHsl.y);
            w *= colW;
        }
        if (w > 0.001) {
            float mExp = u_maskAdjust.x * w;
            if (abs(mExp) > 0.001) {
                float g = exp2(mExp);
                c = vec3(
                    linearToSrgb(srgbToLinear(c.r) * g),
                    linearToSrgb(srgbToLinear(c.g) * g),
                    linearToSrgb(srgbToLinear(c.b) * g)
                );
            }
            c = applyWhiteBalance(c, u_maskAdjust.z * w, 0.0);
            float mCont = u_maskAdjust.y * w;
            if (abs(mCont) > 0.001) {
                c = clamp((c - 0.5) * (1.0 + mCont * 0.65) + 0.5, 0.0, 1.0);
            }
            float mSat = u_maskAdjust.w * w;
            if (abs(mSat) > 0.001) {
                float ml = dot(c, LUMA_WEIGHTS);
                c = clamp(mix(vec3(ml), c, max(0.0, 1.0 + mSat)), 0.0, 1.0);
            }
        }
    }

    return clamp(c, 0.0, 1.0);
}

void main() {
    vec2 uv = transformCropUV(v_uv);
    vec3 c = evaluatePreHalation(uv);
    float vw = 1.0;
    if (u_visPointColorIdx >= 0 && u_visPointColorIdx < u_pointColorCount) {
        vec3 visLch = srgbToOklchGlsl(c);
        vw = 0.0;
        for (int i = 0; i < 8; i++) {
            if (i == u_visPointColorIdx) vw = pointColorWeightGlsl(visLch, i);
        }
    }
    outColor = vec4(c, vw);
}
`;

// Passe 2 GPU (Effets spatiaux, Halation, LUT 3D .cube, Grain, Épreuvage & Moniteurs -> Écran)
// Lit directement la texture pré-étalonnée u_graded (1 instruction GPU par prise spatiale).
const FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_image;
uniform sampler3D u_lut;
uniform sampler2D u_localMaskAtlas;
uniform sampler2D u_graded;

uniform vec2 u_resolution;
uniform vec2 u_imageSize;
uniform int u_isLinearRaw16;
uniform int u_neutralRawBase;
uniform vec4 u_lensProfile;
uniform vec3 u_lensCA;
uniform float u_chromaticAberration;
uniform vec4 u_transformGeom;
uniform vec4 u_cropRect;
uniform float u_straightenRad;
uniform int u_turns;
uniform vec4 u_filmNegative;

uniform vec2 u_skinFreq;
uniform int u_depthRelightEnabled;
uniform vec4 u_depthRelight;
uniform vec2 u_whiteBalance;
uniform vec3 u_detail;
uniform vec3 u_halation;
uniform float u_lutIntensity;
uniform int u_hasLut;
uniform float u_lutDim;
uniform vec4 u_cinemaTone;
uniform vec3 u_ultraHdr;
uniform vec4 u_nightSky;
uniform float u_lensCharacter;
uniform float u_vignette;
uniform float u_blackPoint;
uniform vec3 u_sharpen;
uniform vec2 u_noiseReduction;
uniform vec2 u_opticalFalloff;
uniform vec4 u_spectralDenoise;
uniform vec3 u_grain;
uniform vec4 u_splitGrade;
uniform int u_visualizeSpots;
uniform int u_focusPeaking;
uniform vec4 u_softProof;
uniform int u_visPointColorIdx;
uniform int u_showMaskOverlayCh;
uniform int u_compareMode;
uniform float u_splitPos;
uniform int u_showClipping;

const vec3 LUMA_WEIGHTS = vec3(0.2126, 0.7152, 0.0722);
const vec2 RING6[6] = vec2[6](
    vec2(1.0, 0.0),
    vec2(0.5, 0.8660254),
    vec2(-0.5, 0.8660254),
    vec2(-1.0, 0.0),
    vec2(-0.5, -0.8660254),
    vec2(0.5, -0.8660254)
);
const vec2 RING8[8] = vec2[8](
    vec2(1.0, 0.0),
    vec2(0.70710678, 0.70710678),
    vec2(0.0, 1.0),
    vec2(-0.70710678, 0.70710678),
    vec2(-1.0, 0.0),
    vec2(-0.70710678, -0.70710678),
    vec2(0.0, -1.0),
    vec2(0.70710678, -0.70710678)
);

float srgbToLinear(float x) {
    return x <= 0.04045 ? x / 12.92 : pow((x + 0.055) / 1.055, 2.4);
}

float linearToSrgb(float x) {
    float c = max(0.0, x);
    return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055;
}

vec3 applyWhiteBalance(vec3 c, float temp, float tint) {
    if (abs(temp) < 0.001 && abs(tint) < 0.001) return c;
    vec3 gain = vec3(
        1.0 + temp * 0.18 + tint * 0.05,
        1.0 - tint * 0.10,
        1.0 - temp * 0.18 + tint * 0.05
    );
    return clamp(c * gain, 0.0, 1.0);
}

vec3 toHSL(vec3 c) {
    float maxC = max(c.r, max(c.g, c.b));
    float minC = min(c.r, min(c.g, c.b));
    float l = (maxC + minC) * 0.5;
    float d = maxC - minC;
    if (d <= 1e-6) return vec3(0.0, 0.0, l);
    float s = l > 0.5 ? d / max(2.0 - maxC - minC, 1e-6) : d / max(maxC + minC, 1e-6);
    float h;
    if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    return vec3(h * 60.0, s, l);
}

float agxPolyGlsl(float x) {
    float x2 = x * x;
    float x4 = x2 * x2;
    return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

vec3 applyCinemaToneMapGlsl(vec3 c) {
    if (u_cinemaTone.x < 0.5) return c;
    vec3 lin = vec3(srgbToLinear(c.r), srgbToLinear(c.g), srgbToLinear(c.b));
    if (u_cinemaTone.x < 1.5) {
        float inset = clamp(0.10 + u_cinemaTone.z * 0.12, 0.04, 0.26);
        vec3 irgb = vec3(
            (1.0 - inset) * lin.r + (inset * 0.62) * lin.g + (inset * 0.38) * lin.b,
            (inset * 0.32) * lin.r + (1.0 - inset * 0.82) * lin.g + (inset * 0.50) * lin.b,
            (inset * 0.30) * lin.r + (inset * 0.45) * lin.g + (1.0 - inset * 0.75) * lin.b
        );
        float minEv = -10.0;
        float maxEv = 4.5 - u_cinemaTone.z * 1.4;
        vec3 ev = clamp((log2(max(irgb, vec3(1e-6))) - minEv) / (maxEv - minEv), 0.0, 1.0);
        vec3 agx = clamp(vec3(agxPolyGlsl(ev.r), agxPolyGlsl(ev.g), agxPolyGlsl(ev.b)), 0.0, 1.0);
        float p = 1.0 + u_cinemaTone.y * 0.625;
        float lum = dot(agx, LUMA_WEIGHTS);
        float satRestore = 1.08 + u_cinemaTone.y * 0.22 * (1.0 - lum * 0.65);
        return clamp(pow(clamp(vec3(lum) + (agx - vec3(lum)) * satRestore, 0.0, 1.0), vec3(p)), 0.0, 1.0);
    }
    float shoulder = 0.85 + (1.0 - u_cinemaTone.z) * 1.4;
    float slope = 1.0 + u_cinemaTone.y * 0.55;
    float linLum = max(1e-5, dot(lin, LUMA_WEIGHTS));
    float x = linLum * 1.18;
    float mappedLum = clamp(pow(clamp((x * (1.0 + x / (shoulder * shoulder))) / (1.0 + x), 0.0, 1.0), slope), 0.0, 1.0);
    vec3 scaledLin = lin * (mappedLum / linLum);
    float hiDesat = 1.0 - smoothstep(0.72, 0.995, mappedLum) * 0.55;
    vec3 finalLin = mix(vec3(mappedLum), scaledLin, hiDesat);
    return vec3(linearToSrgb(finalLin.r), linearToSrgb(finalLin.g), linearToSrgb(finalLin.b));
}

vec3 mapFalseColorIreGlsl(float luma) {
    float ire = clamp(luma * 100.0, 0.0, 100.0);
    if (ire < 4.0) return vec3(0.424, 0.125, 0.725);
    if (ire < 16.0) return vec3(0.149, 0.400, 0.922);
    if (ire < 28.0) return vec3(0.204, 0.698, 0.839);
    if (ire >= 38.0 && ire <= 46.0) return vec3(0.133, 0.773, 0.369);
    if (ire >= 50.0 && ire <= 58.0) return vec3(0.957, 0.502, 0.596);
    if (ire >= 95.0) return vec3(0.937, 0.137, 0.173);
    if (ire >= 84.0) return vec3(0.961, 0.776, 0.165);
    return vec3(clamp(luma * 0.84 + 0.07, 0.0, 0.92));
}

float halationCoreKnee(float l, float thresh) {
    float t = clamp((l - thresh) / max(1.0 - thresh, 0.05), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}

float halationDiffuseKnee(float l, float thresh) {
    float low = max(0.15, thresh - 0.24);
    float t = clamp((l - low) / max(1.0 - low, 0.05), 0.0, 1.0);
    return t * t;
}

float blackPointChannel(float x, float shift) {
    if (abs(shift) < 0.001) return x;
    float p0, p1, p2;
    if (shift > 0.0) {
        p0 = shift;
        p1 = min(0.25 + shift * 0.80, 0.95);
        p2 = min(0.50 + shift * 0.35, 0.97);
    } else {
        float depth = -shift;
        p0 = 0.0;
        p1 = max(0.0, 0.25 - depth * 0.85);
        p2 = max(0.0, 0.50 - depth * 0.30);
    }
    if (x < 0.25) return mix(p0, p1, x / 0.25);
    if (x < 0.50) return mix(p1, p2, (x - 0.25) / 0.25);
    if (x < 0.75) return mix(p2, 0.75, (x - 0.50) / 0.25);
    return mix(0.75, 1.0, (x - 0.75) / 0.25);
}

vec3 applyFilmGrain(vec3 color, vec2 dc, float amount, float grainSize, float chroma) {
    if (amount <= 0.0001) return color;
    float scale = max(grainSize, 0.5);
    vec2 p = dc / scale;
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 w = f * f * (3.0 - 2.0 * f);
    vec2 ha = fract(i * vec2(127.1, 311.7)); ha += dot(ha, ha + 34.23);
    vec2 hb = fract((i + vec2(1.0, 0.0)) * vec2(127.1, 311.7)); hb += dot(hb, hb + 34.23);
    vec2 hc = fract((i + vec2(0.0, 1.0)) * vec2(127.1, 311.7)); hc += dot(hc, hc + 34.23);
    vec2 hd = fract((i + vec2(1.0, 1.0)) * vec2(127.1, 311.7)); hd += dot(hd, hd + 34.23);
    float fine = mix(mix(fract(ha.x * ha.y), fract(hb.x * hb.y), w.x), mix(fract(hc.x * hc.y), fract(hd.x * hd.y), w.x), w.y);

    vec2 r = dc / (scale * 2.7) + vec2(41.7, 17.3);
    vec2 q = vec2(r.x * 0.857 - r.y * 0.515, r.x * 0.515 + r.y * 0.857);
    vec2 j = floor(q);
    vec2 g = fract(q);
    vec2 v = g * g * (3.0 - 2.0 * g);
    vec2 ka = fract(j * vec2(269.5, 183.3)); ka += dot(ka, ka + 21.11);
    vec2 kb = fract((j + vec2(1.0, 0.0)) * vec2(269.5, 183.3)); kb += dot(kb, kb + 21.11);
    vec2 kc = fract((j + vec2(0.0, 1.0)) * vec2(269.5, 183.3)); kc += dot(kc, kc + 21.11);
    vec2 kd = fract((j + vec2(1.0, 1.0)) * vec2(269.5, 183.3)); kd += dot(kd, kd + 21.11);
    float coarse = mix(mix(fract(ka.x * ka.y), fract(kb.x * kb.y), v.x), mix(fract(kc.x * kc.y), fract(kd.x * kd.y), v.x), v.y);

    float mono = (fine * 0.68 + coarse * 0.32) - 0.5;
    float ch = clamp(chroma, 0.0, 1.0);
    vec3 n = vec3(mono, mix(mono, fract(fine * 7.31) - 0.5, ch), mix(mono, fract(coarse * 5.17) - 0.5, ch));
    float luma = dot(color, LUMA_WEIGHTS);
    float density = sqrt(max(luma * (1.0 - luma), 0.0)) * 2.0;
    return clamp(color + n * amount * density, 0.0, 1.0);
}

vec2 transformCropUV(vec2 uv) {
    vec2 local = uv - 0.5;
    if (u_turns == 1) local = vec2(-local.y, local.x);
    else if (u_turns == 2) local = -local;
    else if (u_turns == 3) local = vec2(local.y, -local.x);
    if (abs(u_straightenRad) > 0.0001) {
        float c = cos(u_straightenRad);
        float s = sin(u_straightenRad);
        local = vec2(local.x * c - local.y * s, local.x * s + local.y * c);
    }
    if (abs(u_transformGeom.x) > 0.001 || abs(u_transformGeom.y) > 0.001 || abs(u_transformGeom.z) > 0.001) {
        float kv = u_transformGeom.x * 0.42;
        float kh = u_transformGeom.y * 0.42;
        float asp = u_transformGeom.z * 0.28;
        local.x = (local.x / max(0.35, 1.0 - local.y * kv)) * (1.0 - asp * 0.5);
        local.y = (local.y / max(0.35, 1.0 - local.x * kh)) * (1.0 + asp * 0.5);
    }
    if (abs(u_transformGeom.w) > 0.001 || abs(u_lensProfile.x) > 0.00002 || abs(u_lensProfile.y) > 0.00002) {
        local *= u_lensProfile.w > 0.1 ? u_lensProfile.w : 1.0;
        float r2 = dot(local, local) * 2.0;
        float k1Total = (-u_transformGeom.w * 0.19) + u_lensProfile.x;
        local *= max(0.25, 1.0 + k1Total * r2 + u_lensProfile.y * r2 * r2);
    }
    return u_cropRect.xy + (local + 0.5) * u_cropRect.zw;
}

vec3 sampleGraded(vec2 p) {
    return clamp(textureLod(u_graded, clamp(p, 0.0, 1.0), 0.0).rgb, 0.0, 1.0);
}

void main() {
    vec2 viewUV = v_uv;
    bool isBefore = false;
    bool isSplitLine = false;

    if (u_compareMode == 1) {
        isBefore = true;
    } else if (u_compareMode == 2) {
        isBefore = (v_uv.x < u_splitPos);
        if (abs(v_uv.x - u_splitPos) * u_resolution.x < 1.5) isSplitLine = true;
    } else if (u_compareMode == 3) {
        if (v_uv.x < 0.5) {
            isBefore = true;
            viewUV = vec2(v_uv.x * 2.0, v_uv.y);
        } else {
            isBefore = false;
            viewUV = vec2((v_uv.x - 0.5) * 2.0, v_uv.y);
        }
        if (abs(v_uv.x - 0.5) * u_resolution.x < 1.5) isSplitLine = true;
    }

    if (isSplitLine) {
        outColor = vec4(0.898, 0.663, 0.235, 1.0);
        return;
    }

    vec2 uv = transformCropUV(viewUV);

    if (isBefore) {
        vec3 orig = max(textureLod(u_image, clamp(uv, 0.0, 1.0), 0.0).rgb, vec3(0.0));
        if (u_isLinearRaw16 == 1 && u_filmNegative.x <= 0.5) {
            orig = vec3(linearToSrgb(orig.r), linearToSrgb(orig.g), linearToSrgb(orig.b));
        }
        outColor = vec4(clamp(orig, 0.0, 1.0), 1.0);
        return;
    }

    vec4 gCenter = textureLod(u_graded, clamp(viewUV, 0.0, 1.0), 0.0);
    vec3 c = clamp(gCenter.rgb, 0.0, 1.0);
    float visPcWeight = gCenter.a;
    vec2 viewTexel = 1.0 / max(u_imageSize * max(u_cropRect.zw, vec2(0.05)), vec2(256.0));
    vec2 resTexel = 1.0 / max(u_resolution, vec2(256.0));

    // Séparation de Fréquences Portrait GPU (Lissage Basse Fréquence du Derme + Micro-Relief des Pores)
    if (u_skinFreq.x > 0.005 || abs(u_skinFreq.y) > 0.005) {
        vec3 skinHsl = toHSL(c);
        float dSkinH = skinHsl.x - 22.0;
        if (dSkinH > 180.0) dSkinH -= 360.0;
        if (dSkinH < -180.0) dSkinH += 360.0;
        float skinMask = (1.0 - smoothstep(14.0, 32.0, abs(dSkinH)))
            * smoothstep(0.07, 0.20, skinHsl.y)
            * (1.0 - smoothstep(0.76, 0.96, skinHsl.y))
            * smoothstep(0.08, 0.20, skinHsl.z);
        if (skinMask > 0.01) {
            vec3 dermalLow = vec3(0.0);
            vec3 poreMid = vec3(0.0);
            for (int k = 0; k < 6; k++) {
                vec2 dir = RING6[k];
                dermalLow += sampleGraded(viewUV + dir * viewTexel * 9.5);
                poreMid += sampleGraded(viewUV + dir * viewTexel * 1.6);
            }
            dermalLow /= 6.0;
            poreMid /= 6.0;
            vec3 highFreqPore = c - poreMid;
            vec3 smoothedDerma = mix(c, dermalLow + highFreqPore, clamp(u_skinFreq.x * 0.85, 0.0, 0.92));
            vec3 withPores = smoothedDerma + highFreqPore * (u_skinFreq.y * 1.15);
            c = clamp(mix(c, withPores, skinMask), 0.0, 1.0);
        }
    }

    // Simulateur d'Éclairage Relighting 2.5D par Carte de Profondeur (Near / Far / Depth Warmth)
    if (u_depthRelightEnabled == 1) {
        vec2 dpTexel = viewTexel * 2.0;
        float lHere = dot(c, LUMA_WEIGHTS);
        float lDx = dot(sampleGraded(viewUV + vec2(dpTexel.x, 0.0)), LUMA_WEIGHTS) - lHere;
        float lDy = dot(sampleGraded(viewUV + vec2(0.0, dpTexel.y)), LUMA_WEIGHTS) - lHere;
        float focusCue = clamp(length(vec2(lDx, lDy)) * 4.2, 0.0, 1.0);
        float centerSalience = exp(-dot(uv - vec2(0.5, 0.54), uv - vec2(0.5, 0.54)) * 2.1);
        float warmthCue = clamp((c.r - c.b) * 1.2 + 0.5, 0.0, 1.0);
        float verticalCue = clamp(uv.y * 0.85 + 0.1, 0.0, 1.0);
        float skyHazePenalty = smoothstep(0.55, 0.92, lHere) * (1.0 - clamp(max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)), 0.0, 1.0)) * (1.0 - uv.y);
        float depthProx = clamp(0.32 * verticalCue + 0.28 * centerSalience + 0.22 * focusCue + 0.18 * warmthCue - 0.28 * skyHazePenalty, 0.0, 1.0);

        float splitP = clamp(u_depthRelight.w, 0.12, 0.88);
        float nearW = smoothstep(splitP - 0.22, splitP + 0.22, depthProx);
        float farW = 1.0 - nearW;
        float evDelta = u_depthRelight.x * 1.35 * nearW + u_depthRelight.y * 1.35 * farW;
        if (abs(evDelta) > 0.002) {
            float relGain = exp2(evDelta);
            c = vec3(
                linearToSrgb(srgbToLinear(c.r) * relGain),
                linearToSrgb(srgbToLinear(c.g) * relGain),
                linearToSrgb(srgbToLinear(c.b) * relGain)
            );
        }
        if (abs(u_depthRelight.z) > 0.005) {
            c = applyWhiteBalance(c, u_depthRelight.z * 0.55 * (nearW - farW), 0.0);
        }
    }

    // Spatial Detail: Clarity, Texture, Dehaze
    if (abs(u_detail.x) > 0.005 || abs(u_detail.y) > 0.005 || abs(u_detail.z) > 0.005) {
        vec3 centerG = c;
        vec3 fineBlur = vec3(0.0);
        vec3 wideBlur = vec3(0.0);
        float minDark = min(c.r, min(c.g, c.b));
        for (int k = 0; k < 6; k++) {
            vec2 dir = RING6[k];
            vec3 sf = sampleGraded(viewUV + dir * viewTexel * 2.2);
            vec3 sw = sampleGraded(viewUV + dir * viewTexel * 14.0);
            fineBlur += sf;
            wideBlur += sw;
            minDark = min(minDark, min(sw.r, min(sw.g, sw.b)));
        }
        fineBlur /= 6.0;
        wideBlur /= 6.0;

        if (abs(u_detail.z) > 0.005) {
            float amount = u_detail.z;
            if (amount >= 0.0) {
                float haze = clamp(minDark, 0.0, 0.95);
                float transmission = max(1.0 - amount * haze * 0.9, 0.15);
                c = (c - 0.92 * (1.0 - transmission)) / transmission;
                float l = dot(c, LUMA_WEIGHTS);
                c = mix(vec3(l), c, 1.0 + amount * 0.18);
            } else {
                c = mix(c, vec3(0.86, 0.88, 0.90), -amount * 0.45);
            }
            c = clamp(c, 0.0, 1.0);
        }

        float luma = dot(c, LUMA_WEIGHTS);
        float spread = clamp(abs(luma - 0.5) * 2.0, 0.0, 1.0);
        if (abs(u_detail.x) > 0.005) {
            float weight = 1.0 - spread * spread;
            c = clamp(c + (centerG - wideBlur) * (u_detail.x * 0.9) * weight, 0.0, 1.0);
        }
        if (abs(u_detail.y) > 0.005) {
            float weight = mix(1.0, 1.0 - spread * spread, 0.3);
            c = clamp(c + (centerG - fineBlur) * (u_detail.y * 1.2) * weight, 0.0, 1.0);
        }
    }

    // Stage 4: Halation (RenderPipeline.applyHalation)
    if (u_halation.x > 0.001) {
        float strength = clamp(u_halation.x, 0.0, 1.0);
        float thresh = u_halation.y;
        float radScale = u_halation.z;
        vec2 aspectFix = vec2(u_resolution.y / max(u_resolution.x, 1.0), 1.0);
        float rCore = 0.006 * radScale;
        float rDiff = 0.030 * radScale;
        float coreSum = 0.0;
        float diffSum = 0.0;

        for (int i = 0; i < 8; i++) {
            vec2 dir = RING8[i] * aspectFix;
            float lc1 = dot(sampleGraded(viewUV + dir * (rCore * 0.55)), LUMA_WEIGHTS);
            float lc2 = dot(sampleGraded(viewUV + dir * rCore), LUMA_WEIGHTS);
            coreSum += halationCoreKnee(lc1, thresh) * 0.65 + halationCoreKnee(lc2, thresh) * 0.35;

            float ld1 = dot(sampleGraded(viewUV + dir * (rDiff * 0.5)), LUMA_WEIGHTS);
            float ld2 = dot(sampleGraded(viewUV + dir * rDiff), LUMA_WEIGHTS);
            diffSum += halationDiffuseKnee(ld1, thresh) * 0.60 + halationDiffuseKnee(ld2, thresh) * 0.40;
        }
        float coreBloom = coreSum / 8.0;
        float diffBloom = diffSum / 8.0;
        vec3 dyeWeights = vec3(1.00, 0.38, 0.15);
        vec3 tintedDiffuse = dyeWeights * (diffBloom * strength * 0.38);
        vec3 tintedCore = dyeWeights * (coreBloom * strength * 1.00);
        vec3 withDiffuse = 1.0 - (1.0 - c) * (1.0 - clamp(tintedDiffuse, 0.0, 1.0));
        c = 1.0 - (1.0 - withDiffuse) * (1.0 - clamp(tintedCore, 0.0, 1.0));
    }

    // Stage 5 & 6: 3D Look LUT (.cube) & Linear Intensity Blend in gamma-encoded sRGB
    if (u_hasLut == 1 && u_lutIntensity > 0.001) {
        float dim = max(u_lutDim, 2.0);
        vec3 lutCoord = clamp(c, 0.0, 1.0) * ((dim - 1.0) / dim) + (0.5 / dim);
        vec3 looked = textureLod(u_lut, lutCoord, 0.0).rgb;
        c = mix(c, looked, clamp(u_lutIntensity, 0.0, 1.0));
    }

    // D9: Cinema Tone Mapping (AgX / Filmic Sigmoid)
    if (u_cinemaTone.x > 0.5) {
        c = applyCinemaToneMapGlsl(c);
    }

    // D1: Aperçu Ultra HDR / XDR Specular Headroom
    if (u_ultraHdr.x > 0.5) {
        float hdrL = dot(c, LUMA_WEIGHTS);
        float specMask = smoothstep(0.68, 0.99, hdrL);
        float punch = u_ultraHdr.z * (u_ultraHdr.y / 4.0) * 0.22;
        c = clamp(c + c * specMask * punch, 0.0, 1.0);
    }

    // D8: Finesse des étoiles (Star Reduction morphologique douce)
    if (u_nightSky.x > 0.5 && u_nightSky.w > 0.01) {
        vec2 stTexel = resTexel * 1.5;
        vec3 minN = min(
            min(sampleGraded(viewUV + vec2(stTexel.x, 0.0)), sampleGraded(viewUV - vec2(stTexel.x, 0.0))),
            min(sampleGraded(viewUV + vec2(0.0, stTexel.y)), sampleGraded(viewUV - vec2(0.0, stTexel.y)))
        );
        float starSpike = smoothstep(0.18, 0.55, dot(c - minN, LUMA_WEIGHTS));
        c = mix(c, minN, starSpike * u_nightSky.w * 0.72);
    }

    // Stage 7a: Lens Character
    if (u_lensCharacter > 0.001) {
        vec2 offset = (v_uv - 0.5) * 2.0;
        float field = length(offset);
        float weight = clamp(field * field, 0.0, 1.0);
        float strength = clamp(u_lensCharacter, 0.0, 1.0);
        vec2 radial = field > 0.0001 ? offset / field : vec2(0.0);
        vec2 fringeUV = radial * (strength * weight * 0.0035);
        float rShift = sampleGraded(viewUV + fringeUV).r;
        float bShift = sampleGraded(viewUV - fringeUV).b;
        c.r = mix(c.r, rShift, min(1.0, strength * weight * 1.5));
        c.b = mix(c.b, bShift, min(1.0, strength * weight * 1.5));
        c *= 1.0 - strength * weight * 0.22;
    }

    // Stage 7b: Vignette
    if (u_vignette > 0.001) {
        float dist = length(v_uv - 0.5) / 0.70710678;
        float falloff = smoothstep(0.32, 0.98, dist);
        float vStrength = clamp(u_vignette, 0.0, 1.0) * 0.72;
        c *= max(0.0, 1.0 - falloff * vStrength);
    }

    // Stage 7c: Black Point
    if (abs(u_blackPoint) > 0.001) {
        c = vec3(
            blackPointChannel(c.r, u_blackPoint),
            blackPointChannel(c.g, u_blackPoint),
            blackPointChannel(c.b, u_blackPoint)
        );
    }

    // Stage 7d: Detail — Noise Reduction & Edge-Masked Sharpening + Piqué périphérique
    if (u_noiseReduction.x > 0.005 || u_noiseReduction.y > 0.005 || u_sharpen.x > 0.005 || u_opticalFalloff.y > 0.005) {
        float rad = max(0.5, u_sharpen.y);
        vec3 n0 = sampleGraded(viewUV + vec2(resTexel.x * rad, 0.0));
        vec3 n1 = sampleGraded(viewUV - vec2(resTexel.x * rad, 0.0));
        vec3 n2 = sampleGraded(viewUV + vec2(0.0, resTexel.y * rad));
        vec3 n3 = sampleGraded(viewUV - vec2(0.0, resTexel.y * rad));
        vec3 avg4 = 0.25 * (n0 + n1 + n2 + n3);
        float cLuma = dot(c, LUMA_WEIGHTS);
        float avgLuma = dot(avg4, LUMA_WEIGHTS);
        float edgeDelta = abs(cLuma - avgLuma);

        if (u_noiseReduction.y > 0.005) {
            vec3 cChroma = c - vec3(cLuma);
            vec3 avgChroma = avg4 - vec3(avgLuma);
            c = vec3(cLuma) + mix(cChroma, avgChroma, clamp(u_noiseReduction.y * 0.85, 0.0, 0.92));
        }
        if (u_noiseReduction.x > 0.005) {
            float edgeKeep = 1.0 - smoothstep(0.01, 0.14, edgeDelta);
            float lumaSmooth = mix(cLuma, avgLuma, clamp(u_noiseReduction.x * 0.75 * edgeKeep, 0.0, 0.85));
            c += vec3(lumaSmooth - cLuma);
            cLuma = lumaSmooth;
        }
        float edgeRadius = length(v_uv - 0.5) * 1.414;
        float cornerBoost = u_opticalFalloff.y * smoothstep(0.35, 1.0, edgeRadius) * 0.95;
        float totalSharp = u_sharpen.x + cornerBoost;
        if (totalSharp > 0.005) {
            float maskThresh = u_sharpen.z * 0.08;
            float edgeMask = smoothstep(maskThresh, maskThresh + 0.035, edgeDelta);
            float detailDiff = (cLuma - avgLuma) * totalSharp * 1.45 * edgeMask;
            c = clamp(c + vec3(detailDiff), 0.0, 1.0);
        }
    }

    // Stage 7e: Débruitage Spectral Multi-Échelle À-Trous
    if (u_spectralDenoise.x > 0.5 && (u_spectralDenoise.y > 0.005 || u_spectralDenoise.z > 0.005)) {
        float lCenter = dot(c, LUMA_WEIGHTS);
        vec3 chromaCenter = c - vec3(lCenter);
        float edgeGuard = mix(0.18, 0.035, clamp(u_spectralDenoise.w, 0.0, 1.0));
        float lSum = lCenter * 1.5;
        float lWeight = 1.5;
        vec3 chSum = chromaCenter * 1.2;
        float chWeight = 1.2;

        for (int k = 0; k < 8; k++) {
            vec2 dir = RING8[k];
            vec3 s1 = sampleGraded(viewUV + dir * resTexel * 1.5);
            vec3 s2 = sampleGraded(viewUV + dir * resTexel * 4.5);
            float ls1 = dot(s1, LUMA_WEIGHTS);
            float ls2 = dot(s2, LUMA_WEIGHTS);
            float w1 = exp(-abs(ls1 - lCenter) / max(0.008, edgeGuard));
            float w2 = exp(-abs(ls2 - lCenter) / max(0.008, edgeGuard * 1.35)) * 0.65;
            lSum += ls1 * w1 + ls2 * w2;
            lWeight += w1 + w2;
            float cw1 = mix(1.0, w1, 0.35);
            float cw2 = mix(0.85, w2, 0.35);
            chSum += (s1 - vec3(ls1)) * cw1 + (s2 - vec3(ls2)) * cw2;
            chWeight += cw1 + cw2;
        }
        float denoisedL = mix(lCenter, lSum / max(lWeight, 1e-4), clamp(u_spectralDenoise.y * 0.92, 0.0, 0.94));
        vec3 denoisedCh = mix(chromaCenter, chSum / max(chWeight, 1e-4), clamp(u_spectralDenoise.z * 0.96, 0.0, 0.97));
        float microEdge = abs(lCenter - (lSum / max(lWeight, 1e-4)));
        float keepMicro = smoothstep(edgeGuard * 0.65, edgeGuard * 2.1, microEdge) * u_spectralDenoise.w;
        float finalL = mix(denoisedL, lCenter, clamp(keepMicro, 0.0, 0.92));
        c = clamp(vec3(finalL) + denoisedCh, 0.0, 1.0);
    }

    // Stage 8: Film Grain
    if (u_grain.x > 0.0001) {
        vec2 dc = uv * u_imageSize;
        c = applyFilmGrain(c, dc, u_grain.x, u_grain.y, u_grain.z);
    }

    // Split-Grade Darkroom Printing
    if (u_splitGrade.x > 0.5) {
        float bw = clamp(dot(c, vec3(0.28, 0.58, 0.14)), 0.0, 1.0);
        float f00 = u_splitGrade.y;
        float hiWeight = smoothstep(0.35, 0.98, bw);
        bw = clamp(bw - f00 * 0.24 * hiWeight + f00 * 0.08 * (1.0 - hiWeight), 0.0, 1.0);
        float f5 = u_splitGrade.z;
        float shWeight = 1.0 - smoothstep(0.02, 0.62, bw);
        bw = clamp(bw - f5 * 0.28 * shWeight + f5 * 0.10 * (bw - 0.5), 0.0, 1.0);
        bw = smoothstep(0.0, 1.0, bw) * 0.72 + bw * 0.28;
        if (u_splitGrade.w < 0.5) {
            c = vec3(bw * 0.99, bw * 0.99, bw * 0.985);
        } else if (u_splitGrade.w < 1.5) {
            c = mix(vec3(0.035, 0.028, 0.022), vec3(0.985, 0.962, 0.918), bw);
        } else {
            vec3 selShadow = vec3(0.032, 0.026, 0.042);
            vec3 selMid = vec3(0.48, 0.46, 0.51);
            vec3 selHigh = vec3(0.98, 0.975, 0.965);
            c = bw < 0.5 ? mix(selShadow, selMid, bw * 2.0) : mix(selMid, selHigh, (bw - 0.5) * 2.0);
        }
    }

    // Visualize Spots (A)
    if (u_visualizeSpots == 1) {
        vec2 spTexel = resTexel * 1.6;
        float l0 = dot(c, LUMA_WEIGHTS);
        float ringNear = 0.0;
        float ringWide = 0.0;
        for (int k = 0; k < 8; k++) {
            vec2 dir = RING8[k];
            ringNear += dot(sampleGraded(viewUV + dir * spTexel), LUMA_WEIGHTS);
            ringWide += dot(sampleGraded(viewUV + dir * spTexel * 3.2), LUMA_WEIGHTS);
        }
        ringNear /= 8.0;
        ringWide /= 8.0;
        float spotSignal = abs(l0 - ringNear) * 1.45 + abs(ringNear - ringWide) * 2.15;
        float spotVis = smoothstep(0.008, 0.085, spotSignal);
        outColor = vec4(vec3(spotVis), 1.0);
        return;
    }

    // Focus Peaking (F)
    if (u_focusPeaking == 1) {
        vec2 fpTexel = resTexel * 1.5;
        float lC = dot(c, LUMA_WEIGHTS);
        float lR = dot(sampleGraded(viewUV + vec2(fpTexel.x, 0.0)), LUMA_WEIGHTS);
        float lL = dot(sampleGraded(viewUV - vec2(fpTexel.x, 0.0)), LUMA_WEIGHTS);
        float lU = dot(sampleGraded(viewUV + vec2(0.0, fpTexel.y)), LUMA_WEIGHTS);
        float lD = dot(sampleGraded(viewUV - vec2(0.0, fpTexel.y)), LUMA_WEIGHTS);
        float grad = length(vec2(lR - lL, lU - lD)) + abs(4.0 * lC - (lR + lL + lU + lD)) * 0.65;
        float peakMask = smoothstep(0.11, 0.26, grad);
        if (peakMask > 0.02) {
            c = mix(c, vec3(0.0, 1.0, 0.533), peakMask * 0.88);
        }
    }

    // Soft Proofing ICC (S)
    if (u_softProof.x > 0.5) {
        float l = dot(c, LUMA_WEIGHTS);
        float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
        float gamutLim = u_softProof.y > 3.5 ? 0.54 : (u_softProof.y < 0.5 ? 0.68 : 0.78);
        if (u_softProof.z > 0.5 && sat > gamutLim && (l < 0.20 || l > 0.85 || c.b > 0.82)) {
            c = mix(c, vec3(0.95, 0.15, 0.85), 0.72);
        } else if (u_softProof.w > 0.5) {
            if (u_softProof.y < 0.5) {
                c = mix(vec3(0.068, 0.065, 0.061), vec3(0.962, 0.948, 0.920), clamp(c, 0.0, 1.0));
                c = mix(vec3(dot(c, LUMA_WEIGHTS)), c, 0.90);
            } else if (u_softProof.y < 1.5) {
                c = mix(vec3(0.022, 0.021, 0.020), vec3(0.986, 0.978, 0.960), clamp(c, 0.0, 1.0));
            } else if (u_softProof.y > 2.5 && u_softProof.y < 3.5) {
                c = mix(vec3(0.026, 0.024, 0.021), vec3(0.978, 0.958, 0.922), clamp(c, 0.0, 1.0));
            } else if (u_softProof.y > 3.5) {
                c = mix(vec3(0.045, 0.044, 0.046), vec3(0.952, 0.956, 0.962), clamp(c, 0.0, 1.0));
                c = mix(vec3(dot(c, LUMA_WEIGHTS)), c, 0.84);
            }
        }
    }

    // False Color IRE
    if (u_cinemaTone.w > 0.5) {
        outColor = vec4(mapFalseColorIreGlsl(dot(c, LUMA_WEIGHTS)), 1.0);
        return;
    }

    // Visualiser la plage de la Couleur ciblée 3D
    if (u_visPointColorIdx >= 0) {
        float gray = dot(c, LUMA_WEIGHTS) * 0.92;
        c = mix(vec3(gray), c, clamp(visPcWeight, 0.0, 1.0));
    }

    // Rubylith Mask Overlay (O)
    if (u_showMaskOverlayCh >= 0 && u_showMaskOverlayCh < 4) {
        vec4 mAtlas = textureLod(u_localMaskAtlas, clamp(uv, 0.0, 1.0), 0.0);
        float mw = u_showMaskOverlayCh == 0 ? mAtlas.r : (u_showMaskOverlayCh == 1 ? mAtlas.g : (u_showMaskOverlayCh == 2 ? mAtlas.b : mAtlas.a));
        c = mix(c, vec3(0.96, 0.14, 0.28), clamp(mw * 0.65, 0.0, 0.72));
    }

    // Clipping indicator (J)
    if (u_showClipping == 1) {
        float maxCh = max(c.r, max(c.g, c.b));
        float minCh = min(c.r, min(c.g, c.b));
        if (maxCh >= 0.992) c = vec3(1.0, 0.12, 0.12);
        else if (minCh <= 0.006) c = vec3(0.15, 0.45, 1.0);
    }

    outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

export function computeCropRect(imageWidth, imageHeight, crop = {}) {
    const turns = ((crop.turns || 0) % 4 + 4) % 4;
    const w = turns % 2 === 1 ? imageHeight : imageWidth;
    const h = turns % 2 === 1 ? imageWidth : imageHeight;
    const currentAspect = w / Math.max(h, 1);

    let targetAspect = currentAspect;
    const ratioMap = {
        '4:3': 4 / 3,
        '3:2': 3 / 2,
        '16:9': 16 / 9,
        '1:1': 1,
        '4:5': 4 / 5,
    };
    const ratioKey = crop.aspect || crop.ratio;
    if (ratioKey && ratioMap[ratioKey]) {
        targetAspect = ratioMap[ratioKey];
        if (w < h && targetAspect > 1) targetAspect = 1 / targetAspect;
        if (w > h && targetAspect < 1 && ratioKey !== '4:5') targetAspect = 1 / targetAspect;
    }

    let rectW = 1.0;
    let rectH = 1.0;
    if (Math.abs(currentAspect - targetAspect) > 0.001) {
        if (currentAspect > targetAspect) {
            rectW = targetAspect / currentAspect;
        } else {
            rectH = currentAspect / targetAspect;
        }
    }

    const scale = Math.max(1.0, Number(crop.scale) || 1.0);
    rectW /= scale;
    rectH /= scale;

    const maxOffX = (1.0 - rectW) * 0.5;
    const maxOffY = (1.0 - rectH) * 0.5;
    const cx = 0.5 + Math.max(-maxOffX, Math.min(maxOffX, Number(crop.offsetX) || 0));
    const cy = 0.5 + Math.max(-maxOffY, Math.min(maxOffY, Number(crop.offsetY) || 0));

    return {
        x: cx - rectW * 0.5,
        y: cy - rectH * 0.5,
        w: rectW,
        h: rectH,
        aspect: targetAspect,
    };
}

/**
 * Calcule l'histogramme RVB normalisé par rapport au pic global (identique à RenderPipeline.histogram).
 */
export function computeHistogram(rgbaPixels, buckets = 128) {
    const red = new Float32Array(buckets);
    const green = new Float32Array(buckets);
    const blue = new Float32Array(buckets);
    const scale = buckets - 1;

    const step = Math.max(4, Math.floor(rgbaPixels.length / (4 * 16384)) * 4);
    for (let i = 0; i < rgbaPixels.length; i += step) {
        const r = Math.min(buckets - 1, Math.max(0, Math.round((rgbaPixels[i] / 255) * scale)));
        const g = Math.min(buckets - 1, Math.max(0, Math.round((rgbaPixels[i + 1] / 255) * scale)));
        const b = Math.min(buckets - 1, Math.max(0, Math.round((rgbaPixels[i + 2] / 255) * scale)));
        red[r]++;
        green[g]++;
        blue[b]++;
    }

    // Exclude extreme 0 and buckets-1 spikes from dominating normalization if interior exists
    let peak = 0;
    for (let i = 1; i < buckets - 1; i++) {
        if (red[i] > peak) peak = red[i];
        if (green[i] > peak) peak = green[i];
        if (blue[i] > peak) peak = blue[i];
    }
    if (peak <= 0) {
        for (let i = 0; i < buckets; i++) {
            if (red[i] > peak) peak = red[i];
            if (green[i] > peak) peak = green[i];
            if (blue[i] > peak) peak = blue[i];
        }
    }
    if (peak > 0) {
        for (let i = 0; i < buckets; i++) {
            red[i] = Math.min(1.0, red[i] / peak);
            green[i] = Math.min(1.0, green[i] / peak);
            blue[i] = Math.min(1.0, blue[i] / peak);
        }
    }
    return { red, green, blue };
}

/**
 * Convertit un préréglage / valeur Kelvin (`2000 K – 50 000 K`) + Teinte (`-150..+150`)
 * en delta normalisé `[-1.5 .. +1.5]` par rapport à la température capteur « Tel quel » (`asShotKelvin`).
 */
export function computeKelvinWhiteBalanceDelta(settings = {}, asShotKelvin = 5500, asShotTint = 0) {
    const mode = settings.wbMode || 'as_shot';
    if (mode === 'as_shot') return { deltaTemp: 0, deltaTint: 0, effectiveKelvin: asShotKelvin || 5500 };
    const presetMap = {
        auto: 5400,
        daylight: 5500,
        cloudy: 6500,
        shade: 7500,
        tungsten: 2850,
        fluorescent: 4000,
        flash: 5500,
    };
    const targetK = Math.max(2000, Math.min(50000, Number(mode === 'custom' ? settings.wbKelvin : (presetMap[mode] ?? settings.wbKelvin ?? 5500)) || 5500));
    const baseK = Math.max(2000, Math.min(50000, Number(asShotKelvin) || 5500));
    // Échelle mired physique : 1e6/baseK - 1e6/targetK (>0 réchauffe quand targetK > baseK)
    const miredDiff = (1e6 / baseK) - (1e6 / targetK);
    const deltaTemp = Math.max(-1.4, Math.min(1.4, miredDiff / 125));
    const deltaTint = Math.max(-1.4, Math.min(1.4, ((Number(settings.wbTint) || 0) - (Number(asShotTint) || 0)) / 150));
    return { deltaTemp, deltaTint, effectiveKelvin: targetK };
}

export class GpuRenderPipeline {
    constructor(canvas) {
        this.canvas = canvas;
        this.gl = canvas.getContext('webgl2', {
            alpha: false,
            antialias: false,
            depth: false,
            preserveDrawingBuffer: true,
            powerPreference: 'high-performance',
        });
        this.imageWidth = 1;
        this.imageHeight = 1;
        this.hasImage = false;
        this.hasLut = false;
        this.isLinearRaw16 = false;
        this.rawPacketMeta = null;
        this.exifMeta = {};
        this._lastMaskAtlasSig = '';
        this.adaptive = { red: 1, green: 1, blue: 1, black: 0, white: 1 };

        if (this.gl) {
            this._initGl();
        }
    }

    _compileShader(type, source) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const log = gl.getShaderInfoLog(shader);
            gl.deleteShader(shader);
            throw new Error(`Erreur de compilation shader WebGL2 : ${log}`);
        }
        return shader;
    }

    _initGl() {
        const gl = this.gl;
        this._hasColorBufferFloat = Boolean(gl.getExtension('EXT_color_buffer_float'));
        gl.getExtension('OES_texture_float_linear');
        gl.getExtension('OES_texture_half_float_linear');

        // Passe 1 : Étalonnage colorimétrique & Masques locaux -> FBO RGBA16F/RGBA8
        const gvs = this._compileShader(gl.VERTEX_SHADER, GRADE_VERTEX_SHADER);
        const gfs = this._compileShader(gl.FRAGMENT_SHADER, GRADE_FRAGMENT_SHADER);
        const gradeProg = gl.createProgram();
        gl.attachShader(gradeProg, gvs);
        gl.attachShader(gradeProg, gfs);
        gl.linkProgram(gradeProg);
        gl.deleteShader(gvs);
        gl.deleteShader(gfs);
        if (!gl.getProgramParameter(gradeProg, gl.LINK_STATUS)) {
            throw new Error(`Erreur de liaison WebGL2 (Grade Pass) : ${gl.getProgramInfoLog(gradeProg)}`);
        }
        this.gradeProgram = gradeProg;

        // Passe 2 : Effets spatiaux, Halation, LUT 3D .cube, Grain & Moniteurs -> Écran
        const vs = this._compileShader(gl.VERTEX_SHADER, VERTEX_SHADER);
        const fs = this._compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            throw new Error(`Erreur de liaison WebGL2 (Post Pass) : ${gl.getProgramInfoLog(prog)}`);
        }
        this.program = prog;
        gl.useProgram(prog);

        // Fullscreen quad VAO (layout(location = 0) partagé entre Passe 1 et Passe 2)
        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);
        const buf = gl.createBuffer();
        this.vbo = buf;
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
            gl.STATIC_DRAW,
        );
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

        // 2D Image Texture (unit 0)
        this.imageTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        // 3D LUT Texture (unit 1)
        this.lutTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_3D, this.lutTex);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        // 1D Tone Curve Texture (unit 2)
        this.curveTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        // 2D Local Masks Atlas Texture (unit 3 — 4 canaux RGBA empilables v2.0)
        this.localMaskTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, this.localMaskTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));

        // Texture & FBO intermédiaire Passe 1 -> Passe 2 (unit 4 — RGBA16F avec repli auto RGBA8)
        this.gradeTex = gl.createTexture();
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, this.gradeTex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        this.gradeFbo = gl.createFramebuffer();
        this._gradeFboW = 0;
        this._gradeFboH = 0;
        this._gradeUseHalfFloat = this._hasColorBufferFloat;
        this._uniformOps = [];

        // Upload default identity 3D LUT & straight curve LUT
        this.setLut(CubeLUT.identity(33));
        this._updateCurveTexture({}, {});

        // Cache dual-pass uniform locations ({ g: GradePassLoc, p: PostPassLoc })
        const u = (name) => ({
            g: gl.getUniformLocation(gradeProg, name),
            p: gl.getUniformLocation(prog, name),
        });
        this.uGradedLoc = gl.getUniformLocation(prog, 'u_graded');
        this.uniforms = {
            u_image: u('u_image'),
            u_lut: u('u_lut'),
            u_curveLut: u('u_curveLut'),
            u_localMaskAtlas: u('u_localMaskAtlas'),
            u_isLinearRaw16: u('u_isLinearRaw16'),
            u_kelvinDelta: u('u_kelvinDelta'),
            u_localToneMapping: u('u_localToneMapping'),
            u_lensProfile: u('u_lensProfile'),
            u_lensCA: u('u_lensCA'),
            u_pointColorCount: u('u_pointColorCount'),
            u_pcRefOklch: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => u(`u_pcRefOklch[${i}]`)),
            u_pcShiftTol: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => u(`u_pcShiftTol[${i}]`)),
            u_pcTolCL: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => u(`u_pcTolCL[${i}]`)),
            u_visPointColorIdx: u('u_visPointColorIdx'),
            u_localMaskCount: u('u_localMaskCount'),
            u_lmAdj1: [0, 1, 2, 3].map((i) => u(`u_lmAdj1[${i}]`)),
            u_lmAdj2: [0, 1, 2, 3].map((i) => u(`u_lmAdj2[${i}]`)),
            u_showMaskOverlayCh: u('u_showMaskOverlayCh'),
            u_resolution: u('u_resolution'),
            u_imageSize: u('u_imageSize'),
            u_neutralRawBase: u('u_neutralRawBase'),
            u_adaptiveGain: u('u_adaptiveGain'),
            u_adaptiveLevels: u('u_adaptiveLevels'),
            u_whiteBalance: u('u_whiteBalance'),
            u_exposure: u('u_exposure'),
            u_basicTone1: u('u_basicTone1'),
            u_blacks: u('u_blacks'),
            u_detail: u('u_detail'),
            u_presence: u('u_presence'),
            u_calibRG: u('u_calibRG'),
            u_calibB: u('u_calibB'),
            u_lumiereCalib: u('u_lumiereCalib'),
            u_splitToning: u('u_splitToning'),
            u_splitBalance: u('u_splitBalance'),
            u_midtoneGrading: u('u_midtoneGrading'),
            u_transformGeom: u('u_transformGeom'),
            u_chromaticAberration: u('u_chromaticAberration'),
            u_opticalFalloff: u('u_opticalFalloff'),
            u_satVsLuma: u('u_satVsLuma'),
            u_softProof: u('u_softProof'),
            u_cinemaTone: u('u_cinemaTone'),
            u_subtractiveColor: u('u_subtractiveColor'),
            u_ultraHdr: u('u_ultraHdr'),
            u_nightSky: u('u_nightSky'),
            u_retouchPinCount: u('u_retouchPinCount'),
            u_upPosRad: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => u(`u_upPosRad[${i}]`)),
            u_upRefSel: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => u(`u_upRefSel[${i}]`)),
            u_upAdj1: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => u(`u_upAdj1[${i}]`)),
            u_upAdj2: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => u(`u_upAdj2[${i}]`)),
            u_maskGeom: u('u_maskGeom'),
            u_maskParams: u('u_maskParams'),
            u_maskAdjust: u('u_maskAdjust'),
            u_maskRange: u('u_maskRange'),
            u_skinUniformity: u('u_skinUniformity'),
            u_skinFreq: u('u_skinFreq'),
            u_filmNegative: u('u_filmNegative'),
            u_filmBaseRgb: u('u_filmBaseRgb'),
            u_depthRelightEnabled: u('u_depthRelightEnabled'),
            u_depthRelight: u('u_depthRelight'),
            u_flatFieldCast: u('u_flatFieldCast'),
            u_splitGrade: u('u_splitGrade'),
            u_focusPeaking: u('u_focusPeaking'),
            u_visualizeSpots: u('u_visualizeSpots'),
            u_halation: u('u_halation'),
            u_lutIntensity: u('u_lutIntensity'),
            u_hasLut: u('u_hasLut'),
            u_lutDim: u('u_lutDim'),
            u_lensCharacter: u('u_lensCharacter'),
            u_vignette: u('u_vignette'),
            u_blackPoint: u('u_blackPoint'),
            u_sharpen: u('u_sharpen'),
            u_noiseReduction: u('u_noiseReduction'),
            u_spectralDenoise: u('u_spectralDenoise'),
            u_grain: u('u_grain'),
            u_cropRect: u('u_cropRect'),
            u_straightenRad: u('u_straightenRad'),
            u_turns: u('u_turns'),
            u_compareMode: u('u_compareMode'),
            u_splitPos: u('u_splitPos'),
            u_showClipping: u('u_showClipping'),
            u_hsl: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => u(`u_hsl[${i}]`)),
        };

        gl.useProgram(gradeProg);
        if (this.uniforms.u_image.g !== null) gl.uniform1i(this.uniforms.u_image.g, 0);
        if (this.uniforms.u_lut.g !== null) gl.uniform1i(this.uniforms.u_lut.g, 1);
        if (this.uniforms.u_curveLut.g !== null) gl.uniform1i(this.uniforms.u_curveLut.g, 2);
        if (this.uniforms.u_localMaskAtlas.g !== null) gl.uniform1i(this.uniforms.u_localMaskAtlas.g, 3);

        gl.useProgram(prog);
        if (this.uniforms.u_image.p !== null) gl.uniform1i(this.uniforms.u_image.p, 0);
        if (this.uniforms.u_lut.p !== null) gl.uniform1i(this.uniforms.u_lut.p, 1);
        if (this.uniforms.u_curveLut.p !== null) gl.uniform1i(this.uniforms.u_curveLut.p, 2);
        if (this.uniforms.u_localMaskAtlas.p !== null) gl.uniform1i(this.uniforms.u_localMaskAtlas.p, 3);
        if (this.uGradedLoc !== null) gl.uniform1i(this.uGradedLoc, 4);
    }

    _ensureGradeFbo(w, h) {
        if (this._gradeFboW === w && this._gradeFboH === h) return;
        const gl = this.gl;
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, this.gradeTex);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.gradeFbo);

        let fboReady = false;
        if (this._gradeUseHalfFloat) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.gradeTex, 0);
            fboReady = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
            if (!fboReady) this._gradeUseHalfFloat = false;
        }
        if (!fboReady) {
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.gradeTex, 0);
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this._gradeFboW = w;
        this._gradeFboH = h;
    }

    _applyUniformOps(gl, ops, passKey) {
        for (let i = 0; i < ops.length; i++) {
            const op = ops[i];
            const loc = op.loc ? op.loc[passKey] : null;
            if (loc === null || loc === undefined) continue;
            switch (op.t) {
                case 0: gl.uniform1i(loc, op.a); break;
                case 1: gl.uniform1f(loc, op.a); break;
                case 2: gl.uniform2f(loc, op.a, op.b); break;
                case 3: gl.uniform3f(loc, op.a, op.b, op.c); break;
                case 4: gl.uniform4f(loc, op.a, op.b, op.c, op.d); break;
                default: break;
            }
        }
    }

    setExifMetadata(exifMeta = {}) {
        this.exifMeta = exifMeta || {};
    }

    setImage(imageSource, width, height, adaptiveCorrection = null) {
        const gl = this.gl;
        if (!gl) return;
        this.imageWidth = width || imageSource.naturalWidth || imageSource.width || 1;
        this.imageHeight = height || imageSource.naturalHeight || imageSource.height || 1;
        this.adaptive = adaptiveCorrection || { red: 1, green: 1, blue: 1, black: 0, white: 1 };
        this.isLinearRaw16 = false;
        this.rawPacketMeta = null;

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, imageSource);
        this.hasImage = true;
    }

    /**
     * Téléverse directement les photosites dématriçés 14/16-bit du capteur (Bayer / Fuji X-Trans / DNG)
     * dans une vraie texture GPU flottante `gl.RGBA16F` (`gl.HALF_FLOAT`) sans écrasement 8-bit !
     * Accepte soit un `ArrayBuffer` / `Uint8Array` binaire `KR16`, soit un objet déjà dépaqueté.
     */
    setRawLinearHalfFloatImage(kr16OrBuffer, adaptiveCorrection = null) {
        const gl = this.gl;
        if (!gl || !kr16OrBuffer) return null;
        const pkt = (kr16OrBuffer instanceof ArrayBuffer || kr16OrBuffer instanceof Uint8Array)
            ? unpackKr16BinaryPacket(kr16OrBuffer)
            : kr16OrBuffer;
        if (!pkt || !pkt.f16Words || pkt.width <= 0 || pkt.height <= 0) return null;

        this.imageWidth = pkt.width;
        this.imageHeight = pkt.height;
        this.adaptive = adaptiveCorrection || { red: 1, green: 1, blue: 1, black: 0, white: 1 };
        this.isLinearRaw16 = true;
        this.rawPacketMeta = {
            asShotKelvin: pkt.asShotKelvin || 5500,
            asShotTint: pkt.asShotTint || 0,
            headroomEv: pkt.headroomEv || 0,
            sharpnessScore: pkt.sharpnessScore || 0,
            afX: pkt.afX ?? 0.5,
            afY: pkt.afY ?? 0.5,
            bitDepth: pkt.bitDepth || 14,
            sensorKind: pkt.sensorKind || 'Bayer CFA',
        };

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA16F,
            pkt.width,
            pkt.height,
            0,
            gl.RGBA,
            gl.HALF_FLOAT,
            pkt.f16Words,
        );
        this.hasImage = true;
        return this.rawPacketMeta;
    }

    setLookLut(cubeLut) {
        return this.setLut(cubeLut);
    }

    setLut(cubeLut) {
        const gl = this.gl;
        if (!gl) return;
        if (!cubeLut) {
            this.hasLut = false;
            this.lutDimension = 33;
            return;
        }
        const n = cubeLut.dimension;
        this.lutDimension = n;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_3D, this.lutTex);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, cubeLut.data);
        this.hasLut = true;
    }

    _updateCurveTexture(curves, numbers) {
        const gl = this.gl;
        if (!gl) return;
        const data = buildToneCurveTextureData(curves, numbers, 256);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 256, 1, 0, gl.RGBA, gl.FLOAT, data);
    }

    render(settings = defaultDevelopSettings(), options = {}) {
        const realGl = this.gl;
        if (!realGl || !this.hasImage) return null;

        const trRaw = settings.transform || {};
        const imgAspect = this.imageWidth / Math.max(1, this.imageHeight);
        const guidedSolved = (trRaw.uprightMode === 'guided' && Array.isArray(trRaw.guidedLines) && trRaw.guidedLines.length > 0)
            ? solveGuidedUprightParams(trRaw.guidedLines, imgAspect)
            : null;
        const effectiveStraightenDeg = guidedSolved
            ? guidedSolved.straighten + Number(settings.crop?.straighten ?? settings.crop?.angle ?? 0)
            : Number(settings.crop?.straighten ?? settings.crop?.angle ?? 0);
        const effectiveVert = guidedSolved
            ? Math.max(-100, Math.min(100, guidedSolved.perspectiveV + (Number(trRaw.vertical) || 0)))
            : (Number(trRaw.vertical) || 0);
        const effectiveHoriz = guidedSolved
            ? Math.max(-100, Math.min(100, guidedSolved.perspectiveH + (Number(trRaw.horizontal) || 0)))
            : (Number(trRaw.horizontal) || 0);

        let effectiveCropInput = settings.crop || {};
        if (trRaw.constrainCrop) {
            const cc = computeConstrainedCropViewport({
                straighten: effectiveStraightenDeg,
                perspectiveV: effectiveVert,
                perspectiveH: effectiveHoriz,
                aspectRatio: imgAspect,
                constrainCrop: true,
                userZoom: Number(effectiveCropInput.scale) || 1,
                offsetXPct: Number(trRaw.constrainOffsetX) || 0,
                offsetYPct: Number(trRaw.constrainOffsetY) || 0,
            });
            effectiveCropInput = {
                ...effectiveCropInput,
                scale: cc.effectiveZoom,
                offsetX: (Number(effectiveCropInput.offsetX) || 0) + cc.panX,
                offsetY: (Number(effectiveCropInput.offsetY) || 0) + cc.panY,
            };
        }

        const cropInfo = computeCropRect(this.imageWidth, this.imageHeight, effectiveCropInput);
        const targetW = Math.max(64, options.exportWidth || this.canvas.width || 960);
        const targetH = Math.max(64, options.exportHeight || this.canvas.height || 640);

        if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
            this.canvas.width = targetW;
            this.canvas.height = targetH;
        }

        this._ensureGradeFbo(targetW, targetH);

        // Update 1D curve texture
        this._updateCurveTexture(settings.curves || {}, {
            ParametricShadows: settings.parametricShadows || 0,
            ParametricDarks: settings.parametricDarks || 0,
            ParametricLights: settings.parametricLights || 0,
            ParametricHighlights: settings.parametricHighlights || 0,
            ParametricShadowSplit: settings.parametricShadowSplit ?? 25,
            ParametricMidtoneSplit: settings.parametricMidtoneSplit ?? 50,
            ParametricHighlightSplit: settings.parametricHighlightSplit ?? 75,
        });

        const ops = this._uniformOps;
        ops.length = 0;
        const gl = {
            TEXTURE3: realGl.TEXTURE3,
            TEXTURE_2D: realGl.TEXTURE_2D,
            RGBA8: realGl.RGBA8,
            RGBA: realGl.RGBA,
            UNSIGNED_BYTE: realGl.UNSIGNED_BYTE,
            activeTexture: (unit) => realGl.activeTexture(unit),
            bindTexture: (target, tex) => realGl.bindTexture(target, tex),
            texImage2D: (...args) => realGl.texImage2D(...args),
            uniform1i: (loc, a) => { ops.push({ t: 0, loc, a }); },
            uniform1f: (loc, a) => { ops.push({ t: 1, loc, a }); },
            uniform2f: (loc, a, b) => { ops.push({ t: 2, loc, a, b }); },
            uniform3f: (loc, a, b, c) => { ops.push({ t: 3, loc, a, b, c }); },
            uniform4f: (loc, a, b, c, d) => { ops.push({ t: 4, loc, a, b, c, d }); },
        };

        const u = this.uniforms;
        gl.uniform2f(u.u_resolution, targetW, targetH);
        gl.uniform2f(u.u_imageSize, this.imageWidth, this.imageHeight);
        gl.uniform1i(u.u_neutralRawBase, settings.neutralRawBase ? 1 : 0);

        const ad = settings.adaptiveBase ? this.adaptive : { red: 1, green: 1, blue: 1, black: 0, white: 1 };
        gl.uniform3f(u.u_adaptiveGain, ad.red, ad.green, ad.blue);
        gl.uniform2f(u.u_adaptiveLevels, ad.black, ad.white);

        gl.uniform2f(u.u_whiteBalance, Number(settings.temperature) || 0, Number(settings.tint) || 0);
        gl.uniform1f(u.u_exposure, Number(settings.exposure) || 0);
        gl.uniform1i(u.u_isLinearRaw16, this.isLinearRaw16 ? 1 : 0);
        const asShotK = this.rawPacketMeta?.asShotKelvin || this.exifMeta?.asShotKelvin || 5500;
        const asShotT = this.rawPacketMeta?.asShotTint || 0;
        const kDelta = computeKelvinWhiteBalanceDelta(settings, asShotK, asShotT);
        gl.uniform2f(u.u_kelvinDelta, kDelta.deltaTemp, kDelta.deltaTint);
        gl.uniform1i(u.u_localToneMapping, settings.localToneMapping === false ? 0 : 1);

        // v2.0 : Profil d'Objectif Automatique (Brown-Conrady k1/k2, Vignettage cos⁴θ, Aberration Chromatique & Defringe)
        const lensCfg = (settings.lensProfile && (settings.lensProfile.enabled !== undefined || settings.lensProfile.profileId))
            ? settings.lensProfile
            : (settings.lensCorrections || {});
        const exifCtx = options.exifMeta || this.exifMeta || {};
        const matchedLens = matchLensProfileFromExif({
            cameraMake: exifCtx.cameraMake || exifCtx.make || '',
            cameraModel: exifCtx.cameraModel || exifCtx.camera || '',
            lensModel: exifCtx.lensModel || exifCtx.lens || '',
            focalLength: Number(exifCtx.focalLength) || 0,
            aperture: Number(exifCtx.aperture) || 0,
            manualProfileId: lensCfg.profileId || 'auto',
        });
        const lensU = computeLensShaderUniforms(lensCfg, matchedLens);
        const lensIsOn = lensCfg.lensProfileEnabled !== undefined ? Boolean(lensCfg.lensProfileEnabled) : Boolean(lensCfg.enabled);
        const cornerEdge = 1 + lensU.k1 + lensU.k2;
        const autoCropScale = (lensIsOn && cornerEdge > 1.001) ? (1.0 / cornerEdge) : 1.0;
        gl.uniform4f(u.u_lensProfile, lensU.k1, lensU.k2, lensU.vignetteGainStops, autoCropScale);
        gl.uniform3f(u.u_lensCA, lensU.caRed, lensU.caBlue, lensU.defringe);

        // v2.0 : Couleur ciblée 3D (OkLCh) + Visualiser la plage
        const rawPcList = (Array.isArray(settings.pointColors) && settings.pointColors.length)
            ? settings.pointColors
            : (Array.isArray(settings.pointColorSwatches) ? settings.pointColorSwatches : []);
        const activePc = rawPcList.filter((sw) => sw && sw.enabled !== false).slice(0, 8);
        gl.uniform1i(u.u_pointColorCount, activePc.length);
        for (let i = 0; i < activePc.length; i++) {
            const sw = activePc[i];
            const rgbRef = Array.isArray(sw.refRgb) ? sw.refRgb : [128, 128, 128];
            const refOk = rgbToOklch(rgbRef[0], rgbRef[1], rgbRef[2]);
            const masterR = Math.max(0.1, (Number(sw.range ?? 50)) / 50);
            gl.uniform4f(u.u_pcRefOklch[i], refOk.L, refOk.C, refOk.h, 1.0);
            gl.uniform4f(
                u.u_pcShiftTol[i],
                ((Number(sw.hueShift) || 0) / 100) * 60,
                ((Number(sw.satShift) || 0) / 100) * 0.85,
                ((Number(sw.lumShift) || 0) / 100) * 0.25,
                Math.max(8, ((Number(sw.hueRange ?? 50)) / 50) * 32 * masterR),
            );
            gl.uniform2f(
                u.u_pcTolCL[i],
                Math.max(0.025, ((Number(sw.satRange ?? 50)) / 50) * 0.11 * masterR),
                Math.max(0.06, ((Number(sw.lumRange ?? 50)) / 50) * 0.28 * masterR),
            );
        }
        let visIdx = Number.isInteger(settings.visualizePointColorIndex) ? settings.visualizePointColorIndex : -1;
        if (visIdx < 0 && settings.pointColorVisualizeRange && activePc.length > 0) {
            visIdx = Number.isInteger(options.activePointColorIdx)
                ? Math.min(Math.max(0, options.activePointColorIdx), activePc.length - 1)
                : (activePc.length - 1);
        }
        gl.uniform1i(u.u_visPointColorIdx, (visIdx >= 0 && visIdx < activePc.length) ? visIdx : -1);

        // v2.0 : Masques Locaux Empilables (Atlas 4 canaux RGBA)
        const rawStackMasks = Array.isArray(settings.localMasks) ? settings.localMasks : [];
        const enabledStackMasks = rawStackMasks.filter((m) => m && m.enabled !== false).slice(0, 4);
        gl.uniform1i(u.u_localMaskCount, enabledStackMasks.length);
        if (enabledStackMasks.length > 0) {
            const atlasW = 192;
            const atlasH = Math.max(96, Math.round((atlasW * this.imageHeight) / Math.max(1, this.imageWidth)));
            const maskSig = JSON.stringify(enabledStackMasks.map((m) => ({
                id: m.id, invert: m.invert, amount: m.amount, components: m.components,
            }))) + `:${atlasW}x${atlasH}`;
            if (maskSig !== this._lastMaskAtlasSig || options.forceRebuildMaskAtlas) {
                const built = buildLocalMasksAtlasRgba(enabledStackMasks, atlasW, atlasH, options.baseRgbaForRangeMasks || null);
                gl.activeTexture(gl.TEXTURE3);
                gl.bindTexture(gl.TEXTURE_2D, this.localMaskTex);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, built.width, built.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, built.atlas);
                this._lastMaskAtlasSig = maskSig;
                this._cachedMaskUniforms = built.maskUniforms;
            }
            for (let i = 0; i < enabledStackMasks.length; i++) {
                const adj = enabledStackMasks[i].adjustments || {};
                gl.uniform4f(
                    u.u_lmAdj1[i],
                    Number(adj.exposure) || 0,
                    (Number(adj.contrast) || 0) / 100,
                    (Number(adj.highlights) || 0) / 100,
                    (Number(adj.shadows) || 0) / 100,
                );
                gl.uniform4f(
                    u.u_lmAdj2[i],
                    (Number(adj.temperature) || 0) / 100,
                    (Number(adj.tint) || 0) / 100,
                    (Number(adj.saturation) || 0) / 100,
                    ((Number(adj.clarity) || 0) + (Number(adj.dehaze) || 0)) / 100,
                );
            }
        }
        const showRubylith = Boolean(options.showMaskRubylith || options.showLocalMaskOverlay || settings.showLocalMaskOverlay);
        let activeMaskIdx = Number.isInteger(settings.activeLocalMaskIndex) ? settings.activeLocalMaskIndex : -1;
        if (options.activeLocalMaskId && enabledStackMasks.length > 0) {
            const byId = enabledStackMasks.findIndex((m) => m.id === options.activeLocalMaskId);
            if (byId >= 0) activeMaskIdx = byId;
        }
        if (activeMaskIdx < 0 && enabledStackMasks.length > 0) {
            activeMaskIdx = enabledStackMasks.length - 1;
        }
        gl.uniform1i(
            u.u_showMaskOverlayCh,
            (showRubylith && activeMaskIdx >= 0 && activeMaskIdx < enabledStackMasks.length)
                ? activeMaskIdx
                : -1,
        );
        gl.uniform4f(
            u.u_basicTone1,
            (Number(settings.contrast) || 0) / 100,
            (Number(settings.highlights) || 0) / 100,
            (Number(settings.shadows) || 0) / 100,
            (Number(settings.whites) || 0) / 100,
        );
        gl.uniform1f(u.u_blacks, (Number(settings.blacks) || 0) / 100);
        gl.uniform3f(
            u.u_detail,
            (Number(settings.clarity) || 0) / 100,
            (Number(settings.texture) || 0) / 100,
            (Number(settings.dehaze) || 0) / 100,
        );
        gl.uniform2f(
            u.u_presence,
            (Number(settings.vibrance) || 0) / 100,
            (Number(settings.saturation) || 0) / 100,
        );

        const bandNames = ['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta'];
        for (let i = 0; i < 8; i++) {
            const b = (settings.hsl && settings.hsl[bandNames[i]]) || { h: 0, s: 0, l: 0 };
            gl.uniform3f(u.u_hsl[i], ((Number(b.h) || 0) / 100) * 30, (Number(b.s) || 0) / 100, (Number(b.l) || 0) / 100);
        }

        const cal = settings.calibration || {};
        gl.uniform4f(
            u.u_calibRG,
            (Number(cal.redHue) || 0) / 100,
            (Number(cal.redSat) || 0) / 100,
            (Number(cal.greenHue) || 0) / 100,
            (Number(cal.greenSat) || 0) / 100,
        );
        gl.uniform3f(
            u.u_calibB,
            (Number(cal.blueHue) || 0) / 100,
            (Number(cal.blueSat) || 0) / 100,
            (Number(cal.shadowTint) || 0) / 100,
        );
        gl.uniform3f(
            u.u_lumiereCalib,
            Number(cal.calibR) || 1.0,
            Number(cal.calibG) || 1.0,
            Number(cal.calibB) || 1.0,
        );

        const cg = settings.colorGrading || {};
        gl.uniform4f(
            u.u_splitToning,
            Number(cg.shadowHue ?? 215),
            Math.min(1, Math.max(0, (Number(cg.shadowSat) || 0) / 100)),
            Number(cg.highlightHue ?? 42),
            Math.min(1, Math.max(0, (Number(cg.highlightSat) || 0) / 100)),
        );
        gl.uniform1f(
            u.u_splitBalance,
            Math.min(1, Math.max(-1, (Number(cg.balance) || 0) / 100)),
        );
        gl.uniform3f(
            u.u_midtoneGrading,
            Number(cg.midtoneHue ?? 35),
            Math.min(1, Math.max(0, (Number(cg.midtoneSat) || 0) / 100)),
            Math.min(1, Math.max(0, (Number(cg.blending ?? 50)) / 100)),
        );

        const tr = settings.transform || {};
        gl.uniform4f(
            u.u_transformGeom,
            Math.min(1, Math.max(-1, effectiveVert / 100)),
            Math.min(1, Math.max(-1, effectiveHoriz / 100)),
            Math.min(1, Math.max(-1, (Number(tr.aspect) || 0) / 100)),
            Math.min(1, Math.max(-1, (Number(tr.lensDistortion) || 0) / 100)),
        );
        gl.uniform1f(
            u.u_chromaticAberration,
            Math.min(1, Math.max(0, (Number(tr.chromaticAberration) || 0) / 100)),
        );
        gl.uniform2f(
            u.u_opticalFalloff,
            Math.min(1, Math.max(0, (Number(tr.cos4Falloff) || 0) / 100)),
            Math.min(1, Math.max(0, (Number(tr.edgeMicroContrast) || 0) / 100)),
        );
        gl.uniform1f(
            u.u_flatFieldCast,
            Math.min(1, Math.max(-1, (Number(tr.flatFieldCast) || 0) / 100)),
        );

        const svl = settings.satVsLuma || {};
        gl.uniform4f(
            u.u_satVsLuma,
            settings.lumaCurveMode ? 1.0 : 0.0,
            Math.min(1, Math.max(-1, (Number(svl.shadows) || 0) / 100)),
            Math.min(1, Math.max(-1, (Number(svl.midtones) || 0) / 100)),
            Math.min(1, Math.max(-1, (Number(svl.highlights) || 0) / 100)),
        );

        const sp = settings.softProof || {};
        const spProfileMap = {
            matte_cotton: 0.0,
            hahnemuhle_photo_rag: 0.0,
            baryta_gloss: 1.0,
            canson_platine_baryta: 1.0,
            srgb_web: 2.0,
            ilford_gold_silk: 3.0,
            fogra39_cmyk: 4.0,
        };
        const paperIdx = spProfileMap[sp.paperProfile] ?? 0.0;
        gl.uniform4f(
            u.u_softProof,
            sp.enabled ? 1.0 : 0.0,
            paperIdx,
            sp.showGamutWarning ? 1.0 : 0.0,
            sp.simulatePaperAndInk === false ? 0.0 : 1.0,
        );

        const ct = settings.cinemaTone || {};
        const ctModeIdx = ct.mode === 'agx' ? 1.0 : (ct.mode === 'filmic' ? 2.0 : 0.0);
        gl.uniform4f(
            u.u_cinemaTone,
            ctModeIdx,
            Math.max(-0.5, Math.min(1.0, (Number(ct.punch) || 0) / 100)),
            Math.max(0.0, Math.min(1.0, (Number(ct.highlightRoll ?? 50)) / 100)),
            // Film actif : le moniteur est dessiné par le moteur film, sur l'image finale.
            ((ct.falseColorIre || options.falseColorIre) && !(filmSettingsActive(settings.film) && !options.disableFilm)) ? 1.0 : 0.0,
        );

        const sc = settings.subtractiveColor || {};
        gl.uniform4f(
            u.u_subtractiveColor,
            Math.max(-1, Math.min(1, (Number(sc.density) || 0) / 100)),
            Math.max(-1, Math.min(1, (Number(sc.subtractiveSat) || 0) / 100)),
            Math.max(0, Math.min(1, (Number(sc.hkCompensation ?? 70)) / 100)),
            Math.max(-1, Math.min(1, (Number(sc.skinSlice) || 0) / 100)),
        );

        const uhdr = settings.ultraHdr || {};
        gl.uniform3f(
            u.u_ultraHdr,
            uhdr.enabled ? 1.0 : 0.0,
            Math.max(1.0, Math.min(4.0, Number(uhdr.headroomStops ?? 2.2))),
            Math.max(0.0, Math.min(1.0, (Number(uhdr.specularPunch ?? 65)) / 100)),
        );

        const ns = settings.nightSky || {};
        gl.uniform4f(
            u.u_nightSky,
            ns.enabled ? 1.0 : 0.0,
            Math.max(0, Math.min(1, (Number(ns.lightPollutionRemoval) || 0) / 100)),
            Math.max(0, Math.min(1, (Number(ns.milkyWayClarity) || 0) / 100)),
            Math.max(0, Math.min(1, (Number(ns.starReduction) || 0) / 100)),
        );

        const activeRetouchPins = readRetouchPins(settings).filter((pt) => pt && pt.enabled !== false).slice(0, 8);
        const upBlendMap = {
            normal: 0, overlay: 1, screen: 2, 'linear-dodge': 3,
            'soft-light': 4, multiply: 5, luminosity: 6, color: 7,
        };
        gl.uniform1i(u.u_retouchPinCount, activeRetouchPins.length);
        for (let i = 0; i < activeRetouchPins.length; i++) {
            const pt = activeRetouchPins[i];
            const ref = Array.isArray(pt.refRgb) && pt.refRgb.length >= 3 ? pt.refRgb : [0.5, 0.5, 0.5];
            gl.uniform4f(
                u.u_upPosRad[i],
                Number(pt.x ?? 0.5),
                Number(pt.y ?? 0.5),
                Math.max(0.03, Number(pt.radius ?? 0.28)),
                pt.invert ? 1.0 : 0.0,
            );
            gl.uniform4f(
                u.u_upRefSel[i],
                Number(ref[0] ?? 0.5),
                Number(ref[1] ?? 0.5),
                Number(ref[2] ?? 0.5),
                Math.max(0, Math.min(1, Number(pt.chromaSelectivity ?? 65) / 100)),
            );
            gl.uniform4f(
                u.u_upAdj1[i],
                Number(pt.exposure) || 0,
                Math.max(-1, Math.min(1, (Number(pt.contrast) || 0) / 100)),
                Math.max(-1, Math.min(1, (Number(pt.temperature) || 0) / 100)),
                Math.max(-1, Math.min(1.5, (Number(pt.saturation) || 0) / 100)),
            );
            gl.uniform4f(
                u.u_upAdj2[i],
                Math.max(0, Math.min(1, Number(pt.lumaSelectivity ?? 55) / 100)),
                Math.max(0, Math.min(1, Number(pt.opacity ?? 100) / 100)),
                upBlendMap[pt.blendMode] ?? 0,
                Math.max(-1, Math.min(1, (Number(pt.dehaze) || 0) / 100)),
            );
        }

        const lm = settings.localMask || {};
        const maskTypeNum = lm.enabled ? (lm.type === 'linear' ? 2.0 : 1.0) : 0.0;
        gl.uniform4f(
            u.u_maskGeom,
            Number(lm.centerX ?? 0.5),
            Number(lm.centerY ?? 0.45),
            Math.max(0.05, Number(lm.radiusX ?? 0.36)),
            Math.max(0.05, Number(lm.radiusY ?? 0.32)),
        );
        gl.uniform4f(
            u.u_maskParams,
            maskTypeNum,
            Math.max(0.05, Number(lm.feather ?? 0.55)),
            ((Number(lm.angle) || 0) * Math.PI) / 180,
            lm.invert ? 1.0 : 0.0,
        );
        gl.uniform4f(
            u.u_maskAdjust,
            Number(lm.exposure) || 0,
            (Number(lm.contrast) || 0) / 100,
            Number(lm.temperature) || 0,
            (Number(lm.saturation) || 0) / 100,
        );
        gl.uniform4f(
            u.u_maskRange,
            Math.max(0, Math.min(1, Number(lm.lumaRangeMin ?? 0.0))),
            Math.max(0, Math.min(1, Number(lm.lumaRangeMax ?? 1.0))),
            ((Number(lm.colorRangeHue ?? 210) % 360) + 360) % 360,
            lm.colorRangeEnabled ? Math.max(5, Math.min(120, Number(lm.colorRangeTolerance ?? 45))) : 0.0,
        );

        gl.uniform2f(
            u.u_skinUniformity,
            Math.max(0, Math.min(1, (Number(settings.skinToneUniformity) || 0) / 100)),
            Math.max(5, Math.min(45, Number(settings.skinTargetHue ?? 22))),
        );
        gl.uniform2f(
            u.u_skinFreq,
            Math.max(0, Math.min(1, (Number(settings.skinFrequencyHeal) || 0) / 100)),
            Math.max(-0.5, Math.min(1, (Number(settings.skinPoreMicroDetail) || 0) / 100)),
        );

        const fn = settings.filmNegative || {};
        const stockIdx = NEGATIVE_STOCK_INDEX[normalizeNegativeStock(fn.stock)] ?? 0;
        const stockBases = [
            [0.92, 0.56, 0.34],
            [0.88, 0.58, 0.38],
            [0.90, 0.53, 0.36],
            [0.94, 0.94, 0.94],
        ];
        const baseRgb = Array.isArray(fn.baseRgb) && fn.baseRgb.length === 3
            ? fn.baseRgb
            : stockBases[stockIdx];
        gl.uniform4f(
            u.u_filmNegative,
            fn.enabled ? 1.0 : 0.0,
            stockIdx,
            Math.max(0, Math.min(1, (Number(fn.orangeMaskRemoval ?? 85)) / 100)),
            Math.max(0.45, Math.min(2.2, Number(fn.densityGamma ?? 1.0))),
        );
        gl.uniform3f(u.u_filmBaseRgb, Number(baseRgb[0]) || 0.92, Number(baseRgb[1]) || 0.56, Number(baseRgb[2]) || 0.34);

        const dr = settings.depthRelight || {};
        const drActive = Boolean(dr.enabled)
            && (Math.abs(Number(dr.nearLight) || 0) > 0.5
                || Math.abs(Number(dr.farLight) || 0) > 0.5
                || Math.abs(Number(dr.depthWarmth) || 0) > 0.5);
        gl.uniform1i(u.u_depthRelightEnabled, drActive ? 1 : 0);
        gl.uniform4f(
            u.u_depthRelight,
            Math.max(-1, Math.min(1, (Number(dr.nearLight) || 0) / 100)),
            Math.max(-1, Math.min(1, (Number(dr.farLight) || 0) / 100)),
            Math.max(-1, Math.min(1, (Number(dr.depthWarmth) || 0) / 100)),
            Math.max(0.12, Math.min(0.88, Number(dr.splitPlane ?? 0.5))),
        );

        const sg = settings.splitGrade || {};
        const sgToneIdx = (sg.paperTone === 'warmtone' || sg.paperTone === 'warm_agfa')
            ? 1.0
            : ((sg.paperTone === 'selenium' || sg.paperTone === 'cool_selenium') ? 2.0 : 0.0);
        gl.uniform4f(
            u.u_splitGrade,
            sg.enabled ? 1.0 : 0.0,
            Math.max(-1, Math.min(1, (Number(sg.softFilter00) || 0) / 100)),
            Math.max(-1, Math.min(1, (Number(sg.hardFilter5) || 0) / 100)),
            sgToneIdx,
        );
        gl.uniform1i(u.u_focusPeaking, options.focusPeaking ? 1 : 0);
        gl.uniform1i(u.u_visualizeSpots, (options.visualizeSpots || settings.visualizeSpots) ? 1 : 0);

        gl.uniform3f(
            u.u_halation,
            Number(settings.halation) || 0,
            Number(settings.halationThreshold) || 0.62,
            Number(settings.halationRadius) || 1.0,
        );

        gl.uniform1f(u.u_lutIntensity, Number(settings.intensity ?? 1.0));
        gl.uniform1i(u.u_hasLut, this.hasLut && settings.lookID ? 1 : 0);
        gl.uniform1f(u.u_lutDim, Number(this.lutDimension || 33));

        gl.uniform1f(u.u_lensCharacter, Number(settings.lensCharacter) || 0);
        gl.uniform1f(u.u_vignette, Number(settings.vignette) || 0);
        gl.uniform1f(u.u_blackPoint, Number(settings.blackPoint) || 0);
        gl.uniform3f(
            u.u_sharpen,
            Math.min(1.5, Math.max(0, (Number(settings.sharpenAmount) || 0) / 100)),
            Math.min(3.0, Math.max(0.5, Number(settings.sharpenRadius ?? 1.0))),
            Math.min(1.0, Math.max(0, (Number(settings.sharpenMasking ?? 20)) / 100)),
        );
        gl.uniform2f(
            u.u_noiseReduction,
            Math.min(1.0, Math.max(0, (Number(settings.luminanceNoise) || 0) / 100)),
            Math.min(1.0, Math.max(0, (Number(settings.colorNoise) || 0) / 100)),
        );
        const sd = settings.spectralDenoise || {};
        gl.uniform4f(
            u.u_spectralDenoise,
            sd.enabled ? 1.0 : 0.0,
            Math.min(1.0, Math.max(0, (Number(sd.lumaWavelet) || 0) / 100)),
            Math.min(1.0, Math.max(0, (Number(sd.chromaWavelet) || 0) / 100)),
            Math.min(1.0, Math.max(0, (Number(sd.microTexturePreserve ?? 65)) / 100)),
        );

        // FilmGrain.ci.metal exact scaling:
        // longEdge = max(width, height), grainSize = max(1.2, 0.9 * longEdge / 4032) * userGrainSize
        // eased = clamp(grain, 0, 1); strength = eased^3 * 0.30
        const longEdge = Math.max(this.imageWidth, this.imageHeight);
        const baseGrainSize = Math.max(1.2, (0.9 * longEdge) / 4032) * (Number(settings.grainSize) || 1.0);
        const easedGrain = Math.min(1, Math.max(0, Number(settings.grain) || 0));
        const grainStrength = easedGrain * easedGrain * easedGrain * 0.30;
        const grainChroma = settings.grainRoughness !== undefined ? Number(settings.grainRoughness) : 0.34;
        gl.uniform3f(u.u_grain, grainStrength, baseGrainSize, grainChroma);

        gl.uniform4f(u.u_cropRect, cropInfo.x, cropInfo.y, cropInfo.w, cropInfo.h);
        gl.uniform1f(u.u_straightenRad, (effectiveStraightenDeg * Math.PI) / 180);
        gl.uniform1i(u.u_turns, ((settings.crop?.turns || 0) % 4 + 4) % 4);
        const cmpMode = options.compareMode === 'before'
            ? 1
            : (options.compareMode === 'split'
                ? 2
                : (options.compareMode === 'side' ? 3 : (Number(options.compareMode) || 0)));
        gl.uniform1i(u.u_compareMode, cmpMode);
        gl.uniform1f(u.u_splitPos, options.splitPos ?? 0.5);
        gl.uniform1i(u.u_showClipping, options.showClipping && !(filmSettingsActive(settings.film) && !options.disableFilm) ? 1 : 0);

        realGl.activeTexture(realGl.TEXTURE0);
        realGl.bindTexture(realGl.TEXTURE_2D, this.imageTex);
        realGl.activeTexture(realGl.TEXTURE1);
        realGl.bindTexture(realGl.TEXTURE_3D, this.lutTex);
        realGl.activeTexture(realGl.TEXTURE2);
        realGl.bindTexture(realGl.TEXTURE_2D, this.curveTex);
        realGl.activeTexture(realGl.TEXTURE3);
        realGl.bindTexture(realGl.TEXTURE_2D, this.localMaskTex);

        // Passe 1 : Étalonnage colorimétrique & Masques locaux -> FBO intermédiaire (gradeFbo)
        realGl.bindFramebuffer(realGl.FRAMEBUFFER, this.gradeFbo);
        realGl.viewport(0, 0, targetW, targetH);
        realGl.useProgram(this.gradeProgram);
        realGl.bindVertexArray(this.vao);
        this._applyUniformOps(realGl, ops, 'g');
        realGl.drawArrays(realGl.TRIANGLES, 0, 6);

        // Émulation film Kaona (src/render/film) : la passe 2 est dessinée dans l'entrée du moteur,
        // qui dessine ensuite le canevas. Film éteint : rendu strictement inchangé.
        let filmInput = null;
        if (filmSettingsActive(settings.film) && !options.disableFilm) {
            try {
                if (!this.filmEngine) this.filmEngine = createFilmEngine(realGl);
                filmInput = this.filmEngine.inputTarget(targetW, targetH);
            } catch (err) {
                console.warn('[Kaona Film] moteur indisponible :', err);
                this.filmEngine = null;
                filmInput = null;
            }
        }

        // Passe 2 : Effets spatiaux, Halation, LUT 3D, Grain & Moniteurs -> Canevas écran
        realGl.bindFramebuffer(realGl.FRAMEBUFFER, filmInput ? filmInput.framebuffer : null);
        realGl.viewport(0, 0, targetW, targetH);
        realGl.useProgram(this.program);
        realGl.activeTexture(realGl.TEXTURE4);
        realGl.bindTexture(realGl.TEXTURE_2D, this.gradeTex);
        if (this.uGradedLoc !== null) realGl.uniform1i(this.uGradedLoc, 4);
        this._applyUniformOps(realGl, ops, 'p');
        realGl.drawArrays(realGl.TRIANGLES, 0, 6);

        if (filmInput) {
            this.filmEngine.render(settings.film, {
                target: null,
                targetWidth: targetW,
                targetHeight: targetH,
                frame: Number(options.filmFrame) || 0,
                time: Number(options.filmTime) || 0,
                bypass: { mode: cmpMode, pos: options.splitPos ?? 0.5 },
                monitor: {
                    falseColor: Boolean(settings.cinemaTone?.falseColorIre || options.falseColorIre),
                    clipping: Boolean(options.showClipping),
                },
            });
            realGl.bindVertexArray(this.vao);
        }

        return { width: targetW, height: targetH };
    }

    readPixels() {
        const gl = this.gl;
        if (!gl) return null;
        const w = this.canvas.width;
        const h = this.canvas.height;
        const pixels = new Uint8Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return { pixels, width: w, height: h };
    }

    readPixelsBottomUp() {
        const res = this.readPixels();
        return res ? res.pixels : new Uint8Array(0);
    }

    readPixelsTopDown() {
        const res = this.readPixels();
        if (!res) return new Uint8Array(0);
        const { pixels, width, height } = res;
        const out = new Uint8Array(pixels.length);
        const rowBytes = width * 4;
        for (let y = 0; y < height; y++) {
            const srcOff = (height - 1 - y) * rowBytes;
            const dstOff = y * rowBytes;
            out.set(pixels.subarray(srcOff, srcOff + rowBytes), dstOff);
        }
        return out;
    }

    dispose() {
        const gl = this.gl;
        if (!gl) return;
        try {
            if (this.filmEngine) { this.filmEngine.dispose(); this.filmEngine = null; }
            if (this.gradeFbo) gl.deleteFramebuffer(this.gradeFbo);
            if (this.gradeTex) gl.deleteTexture(this.gradeTex);
            if (this.imageTex) gl.deleteTexture(this.imageTex);
            if (this.lutTex) gl.deleteTexture(this.lutTex);
            if (this.curveTex) gl.deleteTexture(this.curveTex);
            if (this.localMaskTex) gl.deleteTexture(this.localMaskTex);
            if (this.vbo) gl.deleteBuffer(this.vbo);
            if (this.vao) gl.deleteVertexArray(this.vao);
            if (this.gradeProgram) gl.deleteProgram(this.gradeProgram);
            if (this.program) gl.deleteProgram(this.program);
            const loseExt = gl.getExtension('WEBGL_lose_context');
            if (loseExt) loseExt.loseContext();
        } catch {
            // Contexte déjà libéré
        }
        this.gl = null;
        this.hasImage = false;
    }
}

/**
 * Implémentation CPU de référence du pipeline Kaona (pour les tests de parité mathématique
 * avec tools/apply_lut.py et RenderPipeline.swift).
 */
export function evaluatePipelineCpuPixel(rgb, settings = defaultDevelopSettings(), lut = null, uv = [0.5, 0.5]) {
    let [r, g, b] = rgb;
    const clamp01 = (v) => Math.min(1, Math.max(0, v));

    // 1. Courbe maison si base RAW linéaire
    if (settings.neutralRawBase) {
        const hc = (x) => {
            const p = Math.pow(clamp01(x), 1.25);
            return clamp01(p - 0.12 * Math.sin(2 * Math.PI * p));
        };
        r = hc(r);
        g = hc(g);
        b = hc(b);
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = clamp01(l + (r - l) * 1.18);
        g = clamp01(l + (g - l) * 1.18);
        b = clamp01(l + (b - l) * 1.18);
    }

    // 1a. Inversion de Négatifs Argentiques Couleur C-41 / ECN-2 & N&B (Film Negative Lab Inverter)
    if (settings.filmNegative && settings.filmNegative.enabled) {
        const fn = settings.filmNegative;
        const stockIdx = NEGATIVE_STOCK_INDEX[normalizeNegativeStock(fn.stock)] ?? 0;
        const stockBases = [
            [0.92, 0.56, 0.34],
            [0.88, 0.58, 0.38],
            [0.90, 0.53, 0.36],
            [0.94, 0.94, 0.94],
        ];
        const baseRgb = Array.isArray(fn.baseRgb) && fn.baseRgb.length === 3 ? fn.baseRgb : stockBases[stockIdx];
        const maskAmt = clamp01((Number(fn.orangeMaskRemoval ?? 85)) / 100);
        const dGamma = Math.max(0.45, Math.min(2.2, Number(fn.densityGamma ?? 1.0)));
        const chGammas = [
            [1.0, 1.02, 1.06],
            [1.02, 0.98, 1.04],
            [0.95, 1.0, 1.08],
            [1.0, 1.0, 1.0],
        ][stockIdx];
        const sStep = (x) => {
            const t = clamp01((x - 0.02) / 0.96);
            return t * t * (3 - 2 * t);
        };
        const mr = 1 + (Math.max(0.12, baseRgb[0]) - 1) * maskAmt;
        const mg = 1 + (Math.max(0.12, baseRgb[1]) - 1) * maskAmt;
        const mb = 1 + (Math.max(0.12, baseRgb[2]) - 1) * maskAmt;
        let ir = sStep(Math.pow(clamp01(1 - clamp01(r / mr)), chGammas[0] * dGamma));
        let ig = sStep(Math.pow(clamp01(1 - clamp01(g / mg)), chGammas[1] * dGamma));
        let ib = sStep(Math.pow(clamp01(1 - clamp01(b / mb)), chGammas[2] * dGamma));
        if (stockIdx === 3) {
            const bw = 0.29 * ir + 0.59 * ig + 0.12 * ib;
            r = bw;
            g = bw;
            b = bw;
        } else {
            r = ir;
            g = ig;
            b = ib;
        }
    }

    // 1b. Compensation physique d'illumination d'objectif (Loi en cos⁴θ) & Champ Plat Optique
    const cos4Amt = clamp01((Number(settings.transform?.cos4Falloff) || 0) / 100);
    if (cos4Amt > 0.005) {
        const dx = (uv[0] - 0.5) * 2;
        const dy = (uv[1] - 0.5) * 2;
        const r2 = dx * dx + dy * dy;
        const cosTheta = 1 / Math.sqrt(1 + r2 * 0.42);
        const cos4Inv = 1 / Math.max(0.32, Math.pow(cosTheta, 4));
        const gainCos4 = 1 + (cos4Inv - 1) * (cos4Amt * 0.85);
        r = clamp01(Math.pow(Math.pow(r, 2.2) * gainCos4, 1 / 2.2));
        g = clamp01(Math.pow(Math.pow(g, 2.2) * gainCos4, 1 / 2.2));
        b = clamp01(Math.pow(Math.pow(b, 2.2) * gainCos4, 1 / 2.2));
    }
    const flatCast = Math.max(-1, Math.min(1, (Number(settings.transform?.flatFieldCast) || 0) / 100));
    if (Math.abs(flatCast) > 0.005) {
        const dx = (uv[0] - 0.5) * 2;
        const dy = (uv[1] - 0.5) * 2;
        const r2 = dx * dx + dy * dy;
        const t = clamp01((r2 - 0.24) / (1.35 - 0.24));
        const cornerW = t * t * (3 - 2 * t);
        r = clamp01(r - flatCast * cornerW * 0.14);
        g = clamp01(g + flatCast * cornerW * 0.12);
        b = clamp01(b - flatCast * cornerW * 0.10);
    }

    // 2. Courbe à points Master/R/G/B (ou Mode Courbe Luma Pure sans dérive de saturation)
    if (settings.curves) {
        const m = settings.curves.Master || STRAIGHT_CURVE;
        if (settings.lumaCurveMode) {
            const lBefore = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const lCurved = evaluateCurve(m, lBefore);
            const ratio = lBefore > 1e-4 ? lCurved / lBefore : 1;
            r = clamp01(r * ratio);
            g = clamp01(g * ratio);
            b = clamp01(b * ratio);
        } else {
            r = evaluateCurve(m, r);
            g = evaluateCurve(m, g);
            b = evaluateCurve(m, b);
            if (settings.curves.Red) r = evaluateCurve(settings.curves.Red, r);
            if (settings.curves.Green) g = evaluateCurve(settings.curves.Green, g);
            if (settings.curves.Blue) b = evaluateCurve(settings.curves.Blue, b);
        }
    }

    // 2b. Courbe Saturation vs Luminance (Sat vs Luma : Ombres, Moyens, Hautes lumières)
    if (settings.satVsLuma) {
        const shS = (Number(settings.satVsLuma.shadows) || 0) / 100;
        const mdS = (Number(settings.satVsLuma.midtones) || 0) / 100;
        const hiS = (Number(settings.satVsLuma.highlights) || 0) / 100;
        if (Math.abs(shS) > 0.005 || Math.abs(mdS) > 0.005 || Math.abs(hiS) > 0.005) {
            const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const wSh = Math.max(0, 1 - Math.min(1, l / 0.48));
            const wHi = Math.max(0, Math.min(1, (l - 0.52) / 0.48));
            const wMid = Math.max(0, 1 - Math.abs(l - 0.5) * 2.1);
            const satMod = Math.max(0, 1 + shS * wSh + mdS * wMid + hiS * wHi);
            r = clamp01(l + (r - l) * satMod);
            g = clamp01(l + (g - l) * satMod);
            b = clamp01(l + (b - l) * satMod);
        }
    }

    // 3. Balance des blancs (Relative + Kelvin mired) & Exposition
    const kD = computeKelvinWhiteBalanceDelta(settings, 5500, 0);
    const temp = (Number(settings.temperature) || 0) + kD.deltaTemp;
    const tint = (Number(settings.tint) || 0) + kD.deltaTint;
    if (Math.abs(temp) > 0.001 || Math.abs(tint) > 0.001) {
        r = clamp01(r * (1 + temp * 0.18 + tint * 0.05));
        g = clamp01(g * (1 - tint * 0.10));
        b = clamp01(b * (1 - temp * 0.18 + tint * 0.05));
    }
    const expEv = Number(settings.exposure) || 0;
    if (Math.abs(expEv) > 0.001) {
        const gain = Math.pow(2, expEv);
        r = clamp01(Math.pow(Math.pow(r, 2.2) * gain, 1 / 2.2));
        g = clamp01(Math.pow(Math.pow(g, 2.2) * gain, 1 / 2.2));
        b = clamp01(Math.pow(Math.pow(b, 2.2) * gain, 1 / 2.2));
    }
    const basicCont = (Number(settings.contrast) || 0) / 100;
    if (Math.abs(basicCont) > 0.002) {
        r = clamp01((r - 0.5) * (1 + basicCont * 0.6) + 0.5);
        g = clamp01((g - 0.5) * (1 + basicCont * 0.6) + 0.5);
        b = clamp01((b - 0.5) * (1 + basicCont * 0.6) + 0.5);
    }

    // 3a-bis. Uniformité du Teint
    const skinUnif = clamp01((Number(settings.skinToneUniformity) || 0) / 100);
    if (skinUnif > 0.005) {
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const d = maxC - minC;
        const l = (maxC + minC) * 0.5;
        if (d > 1e-5) {
            const s = l > 0.5 ? d / Math.max(2 - maxC - minC, 1e-6) : d / Math.max(maxC + minC, 1e-6);
            let h = 0;
            if (maxC === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
            else if (maxC === g) h = ((b - r) / d + 2) * 60;
            else h = ((r - g) / d + 4) * 60;
            let distSkin = h - 24;
            if (distSkin > 180) distSkin -= 360;
            if (distSkin < -180) distSkin += 360;
            if (Math.abs(distSkin) < 28 && s > 0.08) {
                const targetH = Math.max(5, Math.min(45, Number(settings.skinTargetHue ?? 22)));
                const skinW = Math.max(0, 1 - Math.max(0, Math.abs(distSkin) - 14) / 14);
                const newH = (((h + (targetH - h) * skinUnif * skinW * 0.85) % 360) + 360) % 360;
                const newS = s + (Math.max(0.22, Math.min(0.54, s)) - s) * skinUnif * skinW * 0.55;
                const q = l < 0.5 ? l * (1 + newS) : l + newS - l * newS;
                const p = 2 * l - q;
                const hc = (t0) => {
                    let t = t0;
                    if (t < 0) t += 1;
                    if (t > 1) t -= 1;
                    if (t < 1 / 6) return p + (q - p) * 6 * t;
                    if (t < 0.5) return q;
                    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
                    return p;
                };
                const hn = newH / 360;
                r = clamp01(hc(hn + 1 / 3));
                g = clamp01(hc(hn));
                b = clamp01(hc(hn - 1 / 3));
            }
        }
    }

    // 3b. Color Grading / Virage 3 voies (Ombres, Tons moyens & Hautes lumières)
    const cg = settings.colorGrading;
    if (cg && ((Number(cg.shadowSat) || 0) > 0.1 || (Number(cg.midtoneSat) || 0) > 0.1 || (Number(cg.highlightSat) || 0) > 0.1)) {
        const shSat = clamp01((Number(cg.shadowSat) || 0) / 100);
        const midSat = clamp01((Number(cg.midtoneSat) || 0) / 100);
        const hiSat = clamp01((Number(cg.highlightSat) || 0) / 100);
        const bal = Math.min(1, Math.max(-1, (Number(cg.balance) || 0) / 100));
        const l = clamp01(0.2126 * r + 0.7152 * g + 0.0722 * b);
        const pivot = Math.min(0.88, Math.max(0.12, 0.5 - bal * 0.35));
        let shW = clamp01((pivot - l) / Math.max(pivot, 0.05));
        let hiW = clamp01((l - pivot) / Math.max(1 - pivot, 0.05));
        shW = shW * shW * (3 - 2 * shW);
        hiW = hiW * hiW * (3 - 2 * hiW);
        let midW = clamp01(1 - Math.abs(l - pivot) * 2.1);
        midW = midW * midW * (3 - 2 * midW);

        const hueToRgbDelta = (deg) => {
            const h = (((Number(deg) || 0) % 360) + 360) % 360;
            const c = 1;
            const x = 1 - Math.abs(((h / 60) % 2) - 1);
            let hr = 0, hg = 0, hb = 0;
            if (h < 60) [hr, hg, hb] = [c, x, 0];
            else if (h < 120) [hr, hg, hb] = [x, c, 0];
            else if (h < 180) [hr, hg, hb] = [0, c, x];
            else if (h < 240) [hr, hg, hb] = [0, x, c];
            else if (h < 300) [hr, hg, hb] = [x, 0, c];
            else [hr, hg, hb] = [c, 0, x];
            return [hr - 0.5, hg - 0.5, hb - 0.5];
        };

        const [sr, sg, sb] = hueToRgbDelta(cg.shadowHue ?? 215);
        const [mr, mg, mb] = hueToRgbDelta(cg.midtoneHue ?? 35);
        const [hr, hg, hb] = hueToRgbDelta(cg.highlightHue ?? 42);
        r = clamp01(r + sr * shSat * shW * 0.28 + mr * midSat * midW * 0.24 + hr * hiSat * hiW * 0.28);
        g = clamp01(g + sg * shSat * shW * 0.28 + mg * midSat * midW * 0.24 + hg * hiSat * hiW * 0.28);
        b = clamp01(b + sb * shSat * shW * 0.28 + mb * midSat * midW * 0.24 + hb * hiSat * hiW * 0.28);
    }

    // 3b-bis. D2 · Saturation Soustractive CMJ (ColorSlice) & Helmholtz-Kohlrausch + Couleur ciblée 3D
    if (settings.subtractiveColor) {
        [r, g, b] = applySubtractiveColorSliceRgb(r, g, b, settings.subtractiveColor);
    }
    const cpuPc = (Array.isArray(settings.pointColors) && settings.pointColors.length)
        ? settings.pointColors
        : (Array.isArray(settings.pointColorSwatches) ? settings.pointColorSwatches : []);
    if (cpuPc.length) {
        const onePx = new Uint8Array([Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), 255]);
        const visSw = Number.isInteger(settings.visualizePointColorIndex) && settings.visualizePointColorIndex >= 0
            ? settings.visualizePointColorIndex
            : (settings.pointColorVisualizeRange ? cpuPc.length - 1 : -1);
        const mapped = applyPointColorSwatchesRgba(onePx, 1, 1, cpuPc, {
            visualizeSwatchIndex: visSw,
        });
        r = mapped[0] / 255;
        g = mapped[1] / 255;
        b = mapped[2] / 255;
    }

    // 3b-ter. D4 · Épingles de retouche auto-sélectives (avec modes de fusion)
    const retouchPins = readRetouchPins(settings);
    if (retouchPins.length) {
        const origR = r, origG = g, origB = b;
        const ux = uv[0] ?? 0.5;
        const uy = uv[1] ?? 0.5;
        for (const up of retouchPins) {
            if (!up || up.enabled === false) continue;
            const mw = evaluateRetouchPinMaskWeight(ux, uy, origR, origG, origB, up);
            if (mw > 0.002) {
                [r, g, b] = applyRetouchPinPixelRgb(r, g, b, up, mw);
            }
        }
    }

    // 3c. Masque local (Radial / Dégradé linéaire + Plages de Luminance & Couleur)
    if (settings.localMask && settings.localMask.enabled) {
        const mw = computeLocalMaskWeight(uv[0] ?? 0.5, uv[1] ?? 0.5, settings.localMask, [r, g, b]);
        if (mw > 0.001) {
            const mExp = Math.pow(2.0, (Number(settings.localMask.exposure) || 0) * mw);
            r = clamp01(r * mExp);
            g = clamp01(g * mExp);
            b = clamp01(b * mExp);
            const mTemp = (Number(settings.localMask.temperature) || 0) * mw;
            r = clamp01(r * (1 + mTemp * 0.16));
            b = clamp01(b * (1 - mTemp * 0.16));
        }
    }

    // 3c-bis. Simulateur d'Éclairage Relighting 2.5D par Carte de Profondeur
    if (settings.depthRelight && settings.depthRelight.enabled) {
        const dr = settings.depthRelight;
        const nearL = Math.max(-1, Math.min(1, (Number(dr.nearLight) || 0) / 100));
        const farL = Math.max(-1, Math.min(1, (Number(dr.farLight) || 0) / 100));
        const dWarmth = Math.max(-1, Math.min(1, (Number(dr.depthWarmth) || 0) / 100));
        const splitP = Math.max(0.12, Math.min(0.88, Number(dr.splitPlane ?? 0.5)));
        const ux = uv[0] ?? 0.5;
        const uy = uv[1] ?? 0.5;
        const centerSal = Math.exp(-((ux - 0.5) ** 2 + (uy - 0.54) ** 2) * 2.1);
        const warmthCue = clamp01((r - b) * 1.2 + 0.5);
        const vertCue = clamp01(uy * 0.85 + 0.1);
        const depthProx = clamp01(0.40 * vertCue + 0.35 * centerSal + 0.25 * warmthCue);
        const t = clamp01((depthProx - (splitP - 0.22)) / 0.44);
        const nearW = t * t * (3 - 2 * t);
        const farW = 1 - nearW;
        const evDelta = nearL * 1.35 * nearW + farL * 1.35 * farW;
        if (Math.abs(evDelta) > 0.002) {
            const gain = Math.pow(2.0, evDelta);
            r = clamp01(Math.pow(Math.pow(r, 2.2) * gain, 1 / 2.2));
            g = clamp01(Math.pow(Math.pow(g, 2.2) * gain, 1 / 2.2));
            b = clamp01(Math.pow(Math.pow(b, 2.2) * gain, 1 / 2.2));
        }
        if (Math.abs(dWarmth) > 0.005) {
            const wt = dWarmth * 0.55 * (nearW - farW);
            r = clamp01(r * (1 + wt * 0.18));
            b = clamp01(b * (1 - wt * 0.18));
        }
    }

    // 3d. Mode « Tirage Argentique Labo » (Split-Grade, filtres de contraste 00 + 5)
    if (settings.splitGrade && settings.splitGrade.enabled) {
        const smoothstep = (e0, e1, x) => {
            const t = clamp01((x - e0) / Math.max(1e-5, e1 - e0));
            return t * t * (3 - 2 * t);
        };
        let bw = clamp01(0.28 * r + 0.58 * g + 0.14 * b);
        const f00 = Math.max(-1, Math.min(1, (Number(settings.splitGrade.softFilter00) || 0) / 100));
        const f5 = Math.max(-1, Math.min(1, (Number(settings.splitGrade.hardFilter5) || 0) / 100));
        const hiW = smoothstep(0.35, 0.98, bw);
        bw = clamp01(bw - f00 * 0.24 * hiW + f00 * 0.08 * (1 - hiW));
        const shW = 1 - smoothstep(0.02, 0.62, bw);
        bw = clamp01(bw - f5 * 0.28 * shW + f5 * 0.10 * (bw - 0.5));
        bw = smoothstep(0, 1, bw) * 0.72 + bw * 0.28;
        if (settings.splitGrade.paperTone === 'warmtone' || settings.splitGrade.paperTone === 'warm_agfa') {
            r = 0.035 + (0.985 - 0.035) * bw;
            g = 0.028 + (0.962 - 0.028) * bw;
            b = 0.022 + (0.918 - 0.022) * bw;
        } else if (settings.splitGrade.paperTone === 'selenium' || settings.splitGrade.paperTone === 'cool_selenium') {
            r = bw < 0.5 ? 0.032 + (0.48 - 0.032) * (bw * 2) : 0.48 + (0.98 - 0.48) * ((bw - 0.5) * 2);
            g = bw < 0.5 ? 0.026 + (0.46 - 0.026) * (bw * 2) : 0.46 + (0.975 - 0.46) * ((bw - 0.5) * 2);
            b = bw < 0.5 ? 0.042 + (0.51 - 0.042) * (bw * 2) : 0.51 + (0.965 - 0.51) * ((bw - 0.5) * 2);
        } else {
            r = bw * 0.99;
            g = bw * 0.99;
            b = bw * 0.985;
        }
    }

    // 5 & 6. Look 3D LUT & Intensité linéaire en sRGB encodé gamma
    const intensity = clamp01(Number(settings.intensity ?? 1.0));
    if (lut && intensity > 0.001) {
        const [lr, lg, lb] = lut.sample(r, g, b);
        r = r * (1 - intensity) + lr * intensity;
        g = g * (1 - intensity) + lg * intensity;
        b = b * (1 - intensity) + lb * intensity;
    }

    // 6b. D9 · Rendu Tonal Cinéma (AgX / Filmic Sigmoid)
    if (settings.cinemaTone && settings.cinemaTone.mode && settings.cinemaTone.mode !== 'standard') {
        [r, g, b] = applyCinemaToneMapRgb(r, g, b, settings.cinemaTone);
    }

    // 7. Point noir
    const shift = Math.min(0.4, Math.max(-0.4, Number(settings.blackPoint) || 0));
    if (Math.abs(shift) > 0.001) {
        const bp = (x) => {
            const p0 = shift > 0 ? shift : 0;
            const p1 = shift > 0 ? Math.min(0.25 + shift * 0.8, 0.95) : Math.max(0, 0.25 + shift * 0.85);
            const p2 = shift > 0 ? Math.min(0.5 + shift * 0.35, 0.97) : Math.max(0, 0.5 + shift * 0.3);
            if (x < 0.25) return p0 + (p1 - p0) * (x / 0.25);
            if (x < 0.5) return p1 + (p2 - p1) * ((x - 0.25) / 0.25);
            if (x < 0.75) return p2 + (0.75 - p2) * ((x - 0.5) / 0.25);
            return 0.75 + 0.25 * ((x - 0.75) / 0.25);
        };
        r = bp(r);
        g = bp(g);
        b = bp(b);
    }

    // 8. D3 · Épreuvage écran ICC Papier & Encre (Soft Proofing)
    if (settings.softProof && settings.softProof.enabled) {
        const [sr, sg, sb] = applySoftProofSimulationRgb(r, g, b, settings.softProof);
        r = sr;
        g = sg;
        b = sb;
    }

    // 9. D9 · Superposition Moniteur Cinéma False Color IRE
    if (settings.cinemaTone && settings.cinemaTone.falseColorIre) {
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const [fr, fg, fb] = mapLumaToFalseColorRgb(luma);
        return [fr / 255, fg / 255, fb / 255];
    }

    return [clamp01(r), clamp01(g), clamp01(b)];
}

/**
 * Pipette de Balance des Blancs (W) :
 * À partir d'un pixel sRGB (dans [0..1] ou [0..255]) censé être un gris neutre sur la scène,
 * calcule la Température (-1..+1) et la Teinte (-1..+1) compensatrices exactes.
 */
export function computeNeutralWhiteBalanceFromRgb(r, g, b) {
    const scale = (r > 1 || g > 1 || b > 1) ? 255 : 1;
    const nr = Math.max(0.02, Math.min(0.98, Number(r || 0) / scale));
    const ng = Math.max(0.02, Math.min(0.98, Number(g || 0) / scale));
    const nb = Math.max(0.02, Math.min(0.98, Number(b || 0) / scale));

    // Si nr > nb (dominante chaude/orangée), il faut refroidir (temperature < 0)
    const rawTemp = ((nb - nr) / Math.max(0.08, nr + nb)) / 0.18;
    const temperature = Number(Math.max(-1, Math.min(1, rawTemp)).toFixed(2));

    // Si ng > (nr+nb)/2 (dominante verte), il faut ajouter du magenta (tint > 0)
    const rbAvg = (nr + nb) * 0.5;
    const rawTint = ((ng - rbAvg) / Math.max(0.08, ng + rbAvg)) / 0.075;
    const tint = Number(Math.max(-1, Math.min(1, rawTint)).toFixed(2));

    return { temperature, tint };
}

/**
 * Calcule le poids [0..1] d'un masque local (Radial ou Dégradé linéaire + Plages de Luminance / Couleur)
 * au point UV (u, v) et pour la couleur optionnelle pixelRgb ([r, g, b] dans [0..1] ou [0..255]).
 */
export function computeLocalMaskWeight(u, v, localMask = {}, pixelRgb = null) {
    if (!localMask || !localMask.enabled) return 0;
    const cx = Number(localMask.centerX ?? 0.5);
    const cy = Number(localMask.centerY ?? 0.45);
    const rx = Math.max(0.02, Number(localMask.radiusX ?? 0.36));
    const ry = Math.max(0.02, Number(localMask.radiusY ?? 0.32));
    const feather = Math.max(0.05, Math.min(1.0, Number(localMask.feather ?? 0.55)));
    const smoothstep = (edge0, edge1, x) => {
        const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)));
        return t * t * (3 - 2 * t);
    };

    let w = 0;
    if (localMask.type === 'linear') {
        const ang = ((Number(localMask.angle) || 0) * Math.PI) / 180;
        const dx = -Math.sin(ang);
        const dy = Math.cos(ang);
        const proj = ((u - cx) * dx + (v - cy) * dy) / Math.max(ry, 0.05);
        w = 1 - smoothstep(-0.5 * feather, 0.5 * feather, proj);
    } else {
        const nx = (u - cx) / rx;
        const ny = (v - cy) / ry;
        const dist = Math.hypot(nx, ny);
        const inner = Math.max(0, 1 - feather * 0.85);
        w = 1 - smoothstep(inner, 1 + feather * 0.35, dist);
    }
    if (localMask.invert) w = 1 - w;

    if (pixelRgb && Array.isArray(pixelRgb) && pixelRgb.length >= 3) {
        const scale = (pixelRgb[0] > 1 || pixelRgb[1] > 1 || pixelRgb[2] > 1) ? 255 : 1;
        const pr = Math.max(0, Math.min(1, Number(pixelRgb[0] || 0) / scale));
        const pg = Math.max(0, Math.min(1, Number(pixelRgb[1] || 0) / scale));
        const pb = Math.max(0, Math.min(1, Number(pixelRgb[2] || 0) / scale));
        const pixL = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb;

        const lMin = Math.max(0, Math.min(1, Number(localMask.lumaRangeMin ?? 0.0)));
        const lMax = Math.max(0, Math.min(1, Number(localMask.lumaRangeMax ?? 1.0)));
        if (lMin > 0.005 || lMax < 0.995) {
            const lowW = lMin > 0.005 ? smoothstep(Math.max(0, lMin - 0.08), lMin + 0.04, pixL) : 1;
            const highW = lMax < 0.995 ? (1 - smoothstep(lMax - 0.04, Math.min(1, lMax + 0.08), pixL)) : 1;
            w *= lowW * highW;
        }

        if (localMask.colorRangeEnabled) {
            const maxC = Math.max(pr, pg, pb);
            const minC = Math.min(pr, pg, pb);
            const d = maxC - minC;
            const l = (maxC + minC) * 0.5;
            const sat = d <= 1e-6 ? 0 : (l > 0.5 ? d / Math.max(2 - maxC - minC, 1e-6) : d / Math.max(maxC + minC, 1e-6));
            let hue = 0;
            if (d > 1e-6) {
                if (maxC === pr) hue = ((pg - pb) / d + (pg < pb ? 6 : 0)) * 60;
                else if (maxC === pg) hue = ((pb - pr) / d + 2) * 60;
                else hue = ((pr - pg) / d + 4) * 60;
            }
            const targetHue = (((Number(localMask.colorRangeHue ?? 210) % 360) + 360) % 360);
            let hDiff = Math.abs(hue - targetHue);
            if (hDiff > 180) hDiff = 360 - hDiff;
            const tol = Math.max(5, Math.min(120, Number(localMask.colorRangeTolerance ?? 45)));
            const colW = (1 - smoothstep(tol * 0.55, tol * 1.15, hDiff)) * smoothstep(0.05, 0.16, sat);
            w *= colW;
        }
    }

    return Math.max(0, Math.min(1, w));
}

/**
 * Redressement géométrique automatique « Upright Auto » :
 * Analyse les gradients Sobel dominants (lignes verticales des bâtiments & ligne d'horizon)
 * et retourne { vertical, horizontal, straighten } pour redresser la perspective.
 */
export function computeAutoUprightTransform(rgbaPixels, width, height) {
    if (!rgbaPixels || !width || !height || width < 8 || height < 8) {
        return { vertical: 0, horizontal: 0, straighten: 0 };
    }
    const stepX = Math.max(1, Math.floor(width / 96));
    const stepY = Math.max(1, Math.floor(height / 96));
    const luma = (x, y) => {
        const cx = Math.max(0, Math.min(width - 1, x));
        const cy = Math.max(0, Math.min(height - 1, y));
        const idx = (cy * width + cx) * 4;
        return 0.2126 * rgbaPixels[idx] + 0.7152 * rgbaPixels[idx + 1] + 0.0722 * rgbaPixels[idx + 2];
    };

    let horizAngleSum = 0;
    let horizWeightSum = 0;
    let leftVertSlope = 0;
    let leftVertWeight = 0;
    let rightVertSlope = 0;
    let rightVertWeight = 0;

    for (let y = stepY; y < height - stepY; y += stepY) {
        for (let x = stepX; x < width - stepX; x += stepX) {
            const gx = luma(x + stepX, y) - luma(x - stepX, y);
            const gy = luma(x, y + stepY) - luma(x, y - stepY);
            const mag = Math.hypot(gx, gy);
            if (mag < 18) continue;

            // Direction de la crête (perpendiculaire au gradient)
            const edgeAngleDeg = (Math.atan2(gx, -gy) * 180) / Math.PI;
            // Proche de l'horizontale (+/- 14°)
            const horizDev = ((edgeAngleDeg + 90 + 180) % 180) - 90;
            if (Math.abs(horizDev) < 12 && Math.abs(gy) > Math.abs(gx) * 1.8) {
                horizAngleSum += horizDev * mag;
                horizWeightSum += mag;
            }
            // Proche de la verticale (gx fort par rapport à gy)
            if (Math.abs(gx) > Math.abs(gy) * 1.6) {
                const slope = gy / (gx || 1);
                if (Math.abs(slope) < 0.35) {
                    if (x < width * 0.45) {
                        leftVertSlope += slope * mag;
                        leftVertWeight += mag;
                    } else if (x > width * 0.55) {
                        rightVertSlope += slope * mag;
                        rightVertWeight += mag;
                    }
                }
            }
        }
    }

    const straighten = horizWeightSum > 0
        ? Number(Math.max(-8, Math.min(8, -(horizAngleSum / horizWeightSum) * 0.65)).toFixed(1))
        : 0;

    const avgL = leftVertWeight > 0 ? leftVertSlope / leftVertWeight : 0;
    const avgR = rightVertWeight > 0 ? rightVertSlope / rightVertWeight : 0;
    const convergence = avgR - avgL;
    const vertical = Math.max(-65, Math.min(65, Math.round(-convergence * 140)));
    const horizontal = Math.max(-40, Math.min(40, Math.round(-straighten * 2.2)));

    return { vertical, horizontal, straighten, angle: straighten };
}

/**
 * Outil Cible Interactif sur l'Image (TAT, outil de réglage ciblé) :
 * À partir d'un pixel sRGB (r, g, b dans 0..255 ou 0..1) sous le curseur, identifie :
 * - les 2 bandes TSL (HSL 8 bandes) englobantes et leurs poids [0..1],
 * - la région de la Courbe Paramétrique (Shadows / Darks / Lights / Highlights),
 * afin d'ajuster directement la Teinte, la Saturation, la Luminance ou la Courbe en glissant sur la photo.
 */
export function computeTargetedAdjustmentFromPixel(r, g, b) {
    const scale = (r > 1 || g > 1 || b > 1) ? 255 : 1;
    const nr = Math.max(0, Math.min(1, Number(r || 0) / scale));
    const ng = Math.max(0, Math.min(1, Number(g || 0) / scale));
    const nb = Math.max(0, Math.min(1, Number(b || 0) / scale));

    const maxC = Math.max(nr, ng, nb);
    const minC = Math.min(nr, ng, nb);
    const luma = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
    const d = maxC - minC;
    let hue = 0;
    if (d > 1e-5) {
        if (maxC === nr) hue = ((ng - nb) / d + (ng < nb ? 6 : 0)) * 60;
        else if (maxC === ng) hue = ((nb - nr) / d + 2) * 60;
        else hue = ((nr - ng) / d + 4) * 60;
    }

    const bands = [
        { id: 'Red', center: 0, label: 'Rouge' },
        { id: 'Orange', center: 30, label: 'Orange' },
        { id: 'Yellow', center: 60, label: 'Jaune' },
        { id: 'Green', center: 120, label: 'Vert' },
        { id: 'Aqua', center: 180, label: 'Aigue-marine' },
        { id: 'Blue', center: 240, label: 'Bleu' },
        { id: 'Purple', center: 270, label: 'Pourpre' },
        { id: 'Magenta', center: 300, label: 'Magenta' },
    ];

    const weights = {};
    let primaryBand = bands[0];
    let bestW = -1;
    for (let i = 0; i < bands.length; i++) {
        const here = bands[i].center;
        const nextC = i < 7 ? bands[i + 1].center : 360;
        const prevC = i > 0 ? bands[i - 1].center : -60;
        let diff = hue - here;
        if (diff > 180) diff -= 360;
        if (diff < -180) diff += 360;
        const span = diff >= 0 ? (nextC - here) : (here - prevC);
        const w = Math.max(0, 1 - Math.abs(diff) / Math.max(span, 1));
        weights[bands[i].id] = Number(w.toFixed(3));
        if (w > bestW) {
            bestW = w;
            primaryBand = bands[i];
        }
    }

    let parametricKey = 'parametricDarks';
    let parametricLabel = 'Tons sombres';
    if (luma < 0.25) {
        parametricKey = 'parametricShadows';
        parametricLabel = 'Ombres';
    } else if (luma < 0.50) {
        parametricKey = 'parametricDarks';
        parametricLabel = 'Tons sombres';
    } else if (luma < 0.75) {
        parametricKey = 'parametricLights';
        parametricLabel = 'Tons clairs';
    } else {
        parametricKey = 'parametricHighlights';
        parametricLabel = 'Hautes lumières';
    }

    return {
        hue: Math.round(hue),
        luma: Number(luma.toFixed(3)),
        primaryBand: primaryBand.id,
        primaryBandLabel: primaryBand.label,
        primaryWeight: Number(bestW.toFixed(3)),
        bandWeights: weights,
        parametricKey,
        parametricRegion: parametricKey,
        parametricLabel,
    };
}

/**
 * Scopes Colorimétriques Pro (Parade RVB & Vectorscope Chromatique avec Ligne des Tons Chair / Skin Tone Line).
 * Permet de basculer l'affichage de l'Histogramme entre RVB, Parade RVB et Vectorscope.
 */
export function computeVectorscopeAndParade(rgbaPixels, width, height, bins = 64) {
    const paradeR = new Float32Array(bins);
    const paradeG = new Float32Array(bins);
    const paradeB = new Float32Array(bins);
    const colCounts = new Uint32Array(bins);
    const vectorscope = new Float32Array(bins * bins);

    if (!rgbaPixels || !width || !height) {
        return { paradeR, paradeG, paradeB, vectorscope, bins, skinToneRatio: 0, skinLineRatio: 0 };
    }

    const stepX = Math.max(1, Math.floor(width / 96));
    const stepY = Math.max(1, Math.floor(height / 72));
    const half = (bins - 1) * 0.5;
    let skinPixels = 0;
    let totalSampled = 0;

    for (let y = 0; y < height; y += stepY) {
        for (let x = 0; x < width; x += stepX) {
            const idx = (y * width + x) * 4;
            const r = rgbaPixels[idx] / 255;
            const g = rgbaPixels[idx + 1] / 255;
            const b = rgbaPixels[idx + 2] / 255;
            totalSampled++;

            // Parade RVB : axe X = colonne de l'image (0..bins-1), valeur = niveau moyen par colonne [0..1]
            const col = Math.min(bins - 1, Math.floor((x / width) * bins));
            paradeR[col] += r;
            paradeG[col] += g;
            paradeB[col] += b;
            colCounts[col]++;

            // Vectorscope Cb / Cr (Rec.709)
            const yLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const cb = (b - yLuma) / 1.8556; // [-0.5 .. +0.5]
            const cr = (r - yLuma) / 1.5748; // [-0.5 .. +0.5]
            const vx = Math.max(0, Math.min(bins - 1, Math.round(half + cb * bins * 0.92)));
            const vy = Math.max(0, Math.min(bins - 1, Math.round(half - cr * bins * 0.92)));
            vectorscope[vy * bins + vx]++;

            // Détection de proximité avec la ligne des Tons Chair (Skin Tone I-Line : Cr > 0, Cb < 0, angle ~123°)
            if (cr > 0.04 && cb < -0.02 && Math.abs(cr + cb * 1.45) < 0.14) {
                skinPixels++;
            }
        }
    }

    for (let c = 0; c < bins; c++) {
        if (colCounts[c] > 0) {
            paradeR[c] /= colCounts[c];
            paradeG[c] /= colCounts[c];
            paradeB[c] /= colCounts[c];
        }
    }

    const skinToneRatio = totalSampled > 0 ? Number((skinPixels / totalSampled).toFixed(3)) : 0;
    return { paradeR, paradeG, paradeB, vectorscope, bins, skinToneRatio, skinLineRatio: skinToneRatio };
}

/**
 * Déformation de couleur 2D (Toile d'araignée polaire Teinte × Saturation) :
 * À partir d'un nœud polaire situé sur un rayon de teinte (spokeHueDeg dans 0..360°),
 * répartit un glissement angulaire (deltaHueDeg en -100..+100) et radial (deltaSat en -100..+100)
 * sur les 8 bandes HSL de la Chambre Noire avec une pondération cosinusoïdale douce.
 */
export function applyHueSatWarpNodeDrag(hslSettings = {}, spokeHueDeg = 0, deltaHue = 0, deltaSat = 0) {
    const bands = [
        { id: 'Red', center: 0 },
        { id: 'Orange', center: 30 },
        { id: 'Yellow', center: 60 },
        { id: 'Green', center: 120 },
        { id: 'Aqua', center: 180 },
        { id: 'Blue', center: 240 },
        { id: 'Purple', center: 270 },
        { id: 'Magenta', center: 300 },
    ];
    const nextHsl = {};
    const targetH = (((Number(spokeHueDeg) || 0) % 360) + 360) % 360;
    for (let i = 0; i < bands.length; i++) {
        const b = bands[i];
        const prev = (hslSettings && hslSettings[b.id]) || { h: 0, s: 0, l: 0 };
        let diff = Math.abs(targetH - b.center);
        if (diff > 180) diff = 360 - diff;
        const w = Math.max(0, Math.cos((Math.min(diff, 60) / 60) * (Math.PI * 0.5)));
        const weight = w * w;
        nextHsl[b.id] = {
            h: Math.max(-100, Math.min(100, Math.round((Number(prev.h) || 0) + deltaHue * weight))),
            s: Math.max(-100, Math.min(100, Math.round((Number(prev.s) || 0) + deltaSat * weight))),
            l: Number(prev.l) || 0,
        };
        if (hslSettings && typeof hslSettings === 'object') {
            hslSettings[b.id] = nextHsl[b.id];
        }
    }
    return nextHsl;
}

/**
 * Focus Peaking & Score de Netteté (Cull Assist) :
 * Évalue l'énergie hautes-fréquences (Laplacien + Sobel) d'un tampon RGBA pour :
 * - attribuer un score de piqué optique [0..100],
 * - mesurer la proportion de pixels nets (peakRatio),
 * - qualifier la photo (« Piqué Critique », « Net », « Léger Flou »).
 */
export function computeFocusSharpnessScore(rgbaPixels, width, height) {
    if (!rgbaPixels || !width || !height || width < 4 || height < 4) {
        return { score: 0, peakRatio: 0, statusLabel: 'N/A' };
    }
    const stepX = Math.max(1, Math.floor(width / 96));
    const stepY = Math.max(1, Math.floor(height / 96));
    const lumaAt = (x, y) => {
        const cx = Math.max(0, Math.min(width - 1, x));
        const cy = Math.max(0, Math.min(height - 1, y));
        const idx = (cy * width + cx) * 4;
        return (0.2126 * rgbaPixels[idx] + 0.7152 * rgbaPixels[idx + 1] + 0.0722 * rgbaPixels[idx + 2]) / 255;
    };

    let gradSum = 0;
    let peakCount = 0;
    let count = 0;
    for (let y = stepY; y < height - stepY; y += stepY) {
        for (let x = stepX; x < width - stepX; x += stepX) {
            const c = lumaAt(x, y);
            const r = lumaAt(x + stepX, y);
            const l = lumaAt(x - stepX, y);
            const d = lumaAt(x, y + stepY);
            const u = lumaAt(x, y - stepY);
            const energy = Math.hypot(r - l, d - u) + Math.abs(4 * c - (r + l + d + u)) * 0.65;
            gradSum += energy;
            if (energy > 0.14) peakCount++;
            count++;
        }
    }

    const avgEnergy = count > 0 ? gradSum / count : 0;
    const peakRatio = count > 0 ? Number((peakCount / count).toFixed(3)) : 0;
    const score = Math.max(0, Math.min(100, Math.round(avgEnergy * 340 + peakRatio * 65)));
    const statusLabel = score >= 65 ? 'Piqué Critique' : (score >= 32 ? 'Net' : 'Doux / Bokéh');
    return { score, peakRatio, statusLabel };
}

/**
 * Fusion HDR Multi-Expositions (Algorithme d'Exposure Fusion de Mertens, Kautz & Van Reeth) :
 * Combine plusieurs tampons RGBA bracketés (ex. -1.5 EV, 0 EV, +1.5 EV) — ou génère automatiquement
 * les expositions virtuelles -1.5 / 0 / +1.5 EV si un seul tampon est fourni — en pondérant chaque pixel
 * par Contraste local × Saturation × Bonne Exposition (gaussienne centrée sur 0.5).
 */
export function mergeBracketedPhotosHdr(rgbaBuffers, width, height) {
    const totalPixels = Math.max(1, (width || 1) * (height || 1));
    const out = new Uint8ClampedArray(totalPixels * 4);
    if (!rgbaBuffers) return out;

    let brackets = Array.isArray(rgbaBuffers) ? rgbaBuffers.filter(Boolean) : [rgbaBuffers];
    if (brackets.length === 0) return out;

    // Si une seule exposition est passée, synthétise un bracketing -1.4 EV / 0 EV / +1.4 EV
    if (brackets.length === 1) {
        const base = brackets[0];
        const under = new Uint8ClampedArray(base.length);
        const over = new Uint8ClampedArray(base.length);
        for (let i = 0; i < base.length; i += 4) {
            for (let c = 0; c < 3; c++) {
                const v = base[i + c] / 255;
                // Sous-exposition (-1.4 EV) récupérant les hautes lumières
                under[i + c] = Math.round(Math.pow(v, 1.65) * 255);
                // Sur-exposition (+1.4 EV) débouchant les ombres profondes
                over[i + c] = Math.round((1 - Math.pow(1 - v, 1.85)) * 255);
            }
            under[i + 3] = 255;
            over[i + 3] = 255;
        }
        brackets = [under, base, over];
    }

    const n = brackets.length;
    for (let p = 0; p < totalPixels; p++) {
        const idx = p * 4;
        let sumW = 0;
        let accR = 0;
        let accG = 0;
        let accB = 0;

        for (let k = 0; k < n; k++) {
            const buf = brackets[k];
            const r = (buf[idx] || 0) / 255;
            const g = (buf[idx + 1] || 0) / 255;
            const b = (buf[idx + 2] || 0) / 255;

            // 1. Poids de Bonne Exposition (Well-Exposedness : gaussienne sigma = 0.22 autour de 0.52)
            const er = Math.exp(-((r - 0.52) * (r - 0.52)) / (2 * 0.22 * 0.22));
            const eg = Math.exp(-((g - 0.52) * (g - 0.52)) / (2 * 0.22 * 0.22));
            const eb = Math.exp(-((b - 0.52) * (b - 0.52)) / (2 * 0.22 * 0.22));
            const wellExposed = er * eg * eb;

            // 2. Poids de Saturation (écart-type RVB)
            const mean = (r + g + b) / 3;
            const sat = Math.sqrt(((r - mean) ** 2 + (g - mean) ** 2 + (b - mean) ** 2) / 3);

            // 3. Poids de micro-contraste par rapport au voisin horizontal
            const nextIdx = (p + 1 < totalPixels ? p + 1 : p) * 4;
            const lHere = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const lNext = (0.2126 * (buf[nextIdx] || 0) + 0.7152 * (buf[nextIdx + 1] || 0) + 0.0722 * (buf[nextIdx + 2] || 0)) / 255;
            const contrast = Math.abs(lHere - lNext);

            const w = Math.max(1e-4, wellExposed * (0.25 + sat * 0.85) * (0.35 + contrast * 1.4));
            sumW += w;
            accR += r * w;
            accG += g * w;
            accB += b * w;
        }

        out[idx] = Math.max(0, Math.min(255, Math.round((accR / sumW) * 255)));
        out[idx + 1] = Math.max(0, Math.min(255, Math.round((accG / sumW) * 255)));
        out[idx + 2] = Math.max(0, Math.min(255, Math.round((accB / sumW) * 255)));
        out[idx + 3] = 255;
    }

    return out;
}

/**
 * Étalonnage par Cible ColorChecker 24 Patchs & Balance Spectrale Dual-Illuminant :
 * Analyse la distribution chromatique d'un tampon RGBA par rapport aux primaires de référence
 * X-Rite / Calibrite ColorChecker Classic (Rouge #af363c, Vert #469449, Bleu #383d96,
 * Peau Claire #c29682, Feuillage #576c43, Ciel #627a9d, Gris Neutre 18% #7a7a79)
 * et retourne les paramètres d'étalonnage (`calibration`, `temperature`, `tint`, `hsl`).
 */
export function computeColorCheckerCalibration(rgbaPixels, width, height) {
    if (!rgbaPixels || !width || !height) {
        return {
            temperature: 0,
            tint: 0,
            calibration: { shadowTint: 0, redHue: 0, redSat: 0, greenHue: 0, greenSat: 0, blueHue: 0, blueSat: 0 },
            patchesMatched: 0,
        };
    }

    let rSum = 0, gSum = 0, bSum = 0, neutralCount = 0;
    let redHueErr = 0, redCount = 0;
    let greenHueErr = 0, greenCount = 0;
    let blueHueErr = 0, blueCount = 0;

    const total = width * height;
    const step = Math.max(1, Math.floor(total / 2048));
    for (let p = 0; p < total; p += step) {
        const i = p * 4;
        const r = rgbaPixels[i] / 255;
        const g = rgbaPixels[i + 1] / 255;
        const b = rgbaPixels[i + 2] / 255;
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const d = maxC - minC;
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;

        if (d < 0.14 && l > 0.15 && l < 0.85) {
            rSum += r;
            gSum += g;
            bSum += b;
            neutralCount++;
        } else if (d > 0.16) {
            let h = 0;
            if (maxC === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
            else if (maxC === g) h = ((b - r) / d + 2) * 60;
            else h = ((r - g) / d + 4) * 60;

            if (h < 35 || h > 335) {
                const signedH = h > 180 ? h - 360 : h;
                redHueErr += (4 - signedH);
                redCount++;
            } else if (h >= 85 && h <= 160) {
                greenHueErr += (124 - h);
                greenCount++;
            } else if (h >= 200 && h <= 265) {
                blueHueErr += (232 - h);
                blueCount++;
            }
        }
    }

    const avgR = neutralCount > 0 ? rSum / neutralCount : 0.5;
    const avgG = neutralCount > 0 ? gSum / neutralCount : 0.5;
    const avgB = neutralCount > 0 ? bSum / neutralCount : 0.5;
    const wb = computeNeutralWhiteBalanceFromRgb(avgR * 255, avgG * 255, avgB * 255);

    const clampCal = (v) => Math.max(-65, Math.min(65, Math.round(v)));
    const redHue = redCount > 0 ? clampCal((redHueErr / redCount) * 1.4) : 4;
    const greenHue = greenCount > 0 ? clampCal((greenHueErr / greenCount) * 1.2) : 6;
    const blueHue = blueCount > 0 ? clampCal((blueHueErr / blueCount) * 1.2) : -5;

    const illuminantLabel = wb.temperature > 0.08
        ? 'StdA · Tungstène 2856K (Dual-Illuminant)'
        : (wb.temperature < -0.08 ? 'D75 · Ombre Froide 7500K' : 'D65 · Lumière du Jour 6500K');

    return {
        temperature: Number((wb.temperature * 0.75).toFixed(2)),
        tint: Number((wb.tint * 0.75).toFixed(2)),
        illuminantLabel,
        calibration: {
            shadowTint: clampCal((avgG - (avgR + avgB) * 0.5) * 90),
            redHue,
            redSat: 8,
            greenHue,
            greenSat: 6,
            blueHue,
            blueSat: 10,
        },
        patchesMatched: Math.min(24, Math.max(6, Math.round((neutralCount + redCount + greenCount + blueCount) / 12))),
    };
}

/**
 * Inversion de négatifs : famille de pellicule scannée. Les anciennes versions enregistraient
 * d'autres identifiants : ils restent lus ici, par leur empreinte (voir legacy-id.js).
 */
export const NEGATIVE_STOCK_INDEX = { c41_warm: 0, c41_cool: 1, ecn2_tungsten: 2, bw_silver: 3 };
export const LEGACY_NEGATIVE_STOCKS = Object.freeze({
    '28175b937b128fa4': 'c41_warm',
    '3cfb8dbe1ee4b41b': 'c41_cool',
    '5a81b09b75609720': 'ecn2_tungsten',
});

export function normalizeNegativeStock(id) {
    const clean = String(id || '').trim();
    if (clean in NEGATIVE_STOCK_INDEX) return clean;
    return LEGACY_NEGATIVE_STOCKS[legacyFingerprint(clean)] || 'c41_warm';
}

/**
 * Échantillonnage automatique du Masque Orange / Base Acétate d'un Négatif Argentique :
 * Inspecte la bordure non exposée (4 % périphérique) et les hautes transmittances du scan
 * pour mesurer la couleur exacte de la pellicule C-41 / ECN-2 / N&B et suggérer l'émulsion.
 */
export function sampleFilmBaseOrangeMask(rgbaPixels, width, height) {
    if (!rgbaPixels || !width || !height) {
        return {
            baseRgb: [0.92, 0.56, 0.34],
            stock: 'c41_warm',
            orangeMaskRemoval: 88,
            densityGamma: 1.0,
        };
    }

    let rAcc = 0, gAcc = 0, bAcc = 0, count = 0;
    const marginX = Math.max(1, Math.floor(width * 0.05));
    const marginY = Math.max(1, Math.floor(height * 0.05));
    const step = Math.max(1, Math.floor(Math.min(width, height) / 64));

    for (let y = 0; y < height; y += step) {
        for (let x = 0; x < width; x += step) {
            const isBorder = x < marginX || x >= width - marginX || y < marginY || y >= height - marginY;
            const idx = (y * width + x) * 4;
            const r = (rgbaPixels[idx] || 0) / 255;
            const g = (rgbaPixels[idx + 1] || 0) / 255;
            const b = (rgbaPixels[idx + 2] || 0) / 255;
            const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            // Sur un négatif non inversé, le bord non exposé (Dmin) est la zone la plus claire / ambrée
            if ((isBorder && l > 0.32) || l > 0.72) {
                rAcc += r;
                gAcc += g;
                bAcc += b;
                count++;
            }
        }
    }

    const baseR = count > 0 ? Math.max(0.25, Math.min(0.99, rAcc / count)) : 0.92;
    const baseG = count > 0 ? Math.max(0.20, Math.min(0.99, gAcc / count)) : 0.56;
    const baseB = count > 0 ? Math.max(0.16, Math.min(0.99, bAcc / count)) : 0.34;

    const chromaSpan = Math.max(baseR, baseG, baseB) - Math.min(baseR, baseG, baseB);
    let stock = 'c41_warm';
    if (chromaSpan < 0.09) {
        stock = 'bw_silver';
    } else if (baseG / Math.max(0.1, baseR) > 0.64) {
        stock = 'c41_cool';
    } else if (baseB / Math.max(0.1, baseG) > 0.67) {
        stock = 'ecn2_tungsten';
    }

    return {
        baseRgb: [Number(baseR.toFixed(3)), Number(baseG.toFixed(3)), Number(baseB.toFixed(3))],
        stock,
        orangeMaskRemoval: stock === 'bw_silver' ? 20 : 92,
        densityGamma: stock === 'ecn2_tungsten' ? 1.06 : 1.0,
    };
}

/**
 * Génération d'une Carte de Profondeur 2.5D Monoculaire (Proximité Premier Plan [0..1]) :
 * Combine le gradient de netteté locale (bokeh vs zone nette), la perspective verticale,
 * la brume atmosphérique froide et la saillance chromatique chaude / sujet central.
 */
export function computeSceneDepthMap(rgbaPixels, width, height) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const depth = new Float32Array(w * h);
    if (!rgbaPixels || rgbaPixels.length < w * h * 4) {
        return { depth, width: w, height: h, meanDepth: 0.5, foregroundCenter: { x: 0.5, y: 0.5 } };
    }

    let sumDepth = 0;
    let fgWeightSum = 0;
    let fgX = 0;
    let fgY = 0;

    for (let y = 0; y < h; y++) {
        const uy = y / Math.max(1, h - 1);
        const vertCue = Math.min(1, Math.max(0, uy * 0.85 + 0.1));
        for (let x = 0; x < w; x++) {
            const ux = x / Math.max(1, w - 1);
            const idx = (y * w + x) * 4;
            const r = rgbaPixels[idx] / 255;
            const g = rgbaPixels[idx + 1] / 255;
            const b = rgbaPixels[idx + 2] / 255;
            const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;

            const nx = Math.min(w - 1, x + 1);
            const ny = Math.min(h - 1, y + 1);
            const idxR = (y * w + nx) * 4;
            const idxD = (ny * w + x) * 4;
            const lR = (0.2126 * rgbaPixels[idxR] + 0.7152 * rgbaPixels[idxR + 1] + 0.0722 * rgbaPixels[idxR + 2]) / 255;
            const lD = (0.2126 * rgbaPixels[idxD] + 0.7152 * rgbaPixels[idxD + 1] + 0.0722 * rgbaPixels[idxD + 2]) / 255;
            const focusCue = Math.min(1, Math.hypot(lR - l, lD - l) * 4.5);

            const centerSalience = Math.exp(-((ux - 0.5) ** 2 + (uy - 0.54) ** 2) * 2.1);
            const warmthCue = Math.min(1, Math.max(0, (r - b) * 1.2 + 0.5));
            const sat = Math.max(r, g, b) - Math.min(r, g, b);
            const skyPenalty = (l > 0.55 ? (l - 0.55) / 0.45 : 0) * (1 - sat) * (1 - uy);

            const d = Math.min(1, Math.max(0, 0.32 * vertCue + 0.28 * centerSalience + 0.22 * focusCue + 0.18 * warmthCue - 0.28 * skyPenalty));
            depth[y * w + x] = d;
            sumDepth += d;
            if (d > 0.55) {
                fgWeightSum += d;
                fgX += ux * d;
                fgY += uy * d;
            }
        }
    }

    return {
        depth,
        width: w,
        height: h,
        meanDepth: sumDepth / (w * h),
        foregroundCenter: fgWeightSum > 0
            ? { x: Number((fgX / fgWeightSum).toFixed(3)), y: Number((fgY / fgWeightSum).toFixed(3)) }
            : { x: 0.5, y: 0.5 },
    };
}

/**
 * Loupe « Focus Visage / Yeux 1:1 » pour le Culling Portrait :
 * Détecte la zone à fort contraste haute fréquence (yeux / cils / sourcils) au sein
 * d'une région épidermique portrait (ou, à défaut, le point d'accroche net principal du sujet)
 * et retourne ses coordonnées normalisées [0..1] pour centrer le zoom 1:1 instantanément.
 */
export function detectFaceFocusCenter(rgbaPixels, width, height) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    if (!rgbaPixels || rgbaPixels.length < w * h * 4 || w < 4 || h < 4) {
        return { x: 0.5, y: 0.38, confidence: 0, isPortrait: false };
    }

    let skinWeightSum = 0;
    let skinX = 0;
    let skinY = 0;
    let sharpWeightSum = 0;
    let sharpX = 0;
    let sharpY = 0;

    const step = Math.max(1, Math.floor(Math.min(w, h) / 96));
    for (let y = step; y < h - step; y += step) {
        const uy = y / (h - 1);
        // Priorité au tiers supérieur/médian où se situent les visages et les yeux en portrait
        const portraitZoneBias = Math.exp(-((uy - 0.36) ** 2) / 0.11);
        for (let x = step; x < w - step; x += step) {
            const ux = x / (w - 1);
            const centerBias = Math.exp(-((ux - 0.5) ** 2) / 0.18);
            const idx = (y * w + x) * 4;
            const r = rgbaPixels[idx] / 255;
            const g = rgbaPixels[idx + 1] / 255;
            const b = rgbaPixels[idx + 2] / 255;

            const idxR = (y * w + (x + step)) * 4;
            const idxD = ((y + step) * w + x) * 4;
            const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const lR = (0.2126 * rgbaPixels[idxR] + 0.7152 * rgbaPixels[idxR + 1] + 0.0722 * rgbaPixels[idxR + 2]) / 255;
            const lD = (0.2126 * rgbaPixels[idxD] + 0.7152 * rgbaPixels[idxD + 1] + 0.0722 * rgbaPixels[idxD + 2]) / 255;
            const edge = Math.hypot(lR - l, lD - l);

            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            const d = maxC - minC;
            let isSkin = false;
            if (d > 0.06 && r > g && g > b * 0.82 && l > 0.14 && l < 0.92) {
                const hue = (((g - b) / d + (g < b ? 6 : 0)) * 60) % 360;
                if (hue >= 4 && hue <= 46) isSkin = true;
            }

            const sW = edge * centerBias * portraitZoneBias;
            sharpWeightSum += sW;
            sharpX += ux * sW;
            sharpY += uy * sW;

            if (isSkin) {
                const eyeFeatureBoost = (1 + edge * 6.5) * portraitZoneBias * centerBias;
                skinWeightSum += eyeFeatureBoost;
                skinX += ux * eyeFeatureBoost;
                skinY += uy * eyeFeatureBoost;
            }
        }
    }

    if (skinWeightSum > 1.5) {
        return {
            x: Number(Math.max(0.08, Math.min(0.92, skinX / skinWeightSum)).toFixed(3)),
            y: Number(Math.max(0.08, Math.min(0.92, skinY / skinWeightSum)).toFixed(3)),
            confidence: Number(Math.min(1, skinWeightSum / 25).toFixed(2)),
            isPortrait: true,
        };
    }

    return {
        x: sharpWeightSum > 1e-5 ? Number(Math.max(0.1, Math.min(0.9, sharpX / sharpWeightSum)).toFixed(3)) : 0.5,
        y: sharpWeightSum > 1e-5 ? Number(Math.max(0.1, Math.min(0.9, sharpY / sharpWeightSum)).toFixed(3)) : 0.4,
        confidence: sharpWeightSum > 1e-5 ? 0.55 : 0,
        isPortrait: false,
    };
}

/**
 * Débruitage Spectral Multi-Échelle par Ondelettes À-Trous YCbCr (Idée A3 — v1.0.0) :
 * Décompose le signal en luminance Y et chrominance (Cb, Cr) sur 2 échelles dyadiques (pas = 1 px et pas = 2 px),
 * atténue fortement les marbrures chromatiques haute ISO tout en préservant les arêtes franches.
 */
export function applySpectralWaveletDenoiseRgba(
    rgbaPixels,
    width,
    height,
    { lumaWavelet = 65, chromaWavelet = 80, microTexturePreserve = 65 } = {},
) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const out = new Uint8Array(rgbaPixels.length);
    if (!rgbaPixels || rgbaPixels.length < w * h * 4) return out;

    const lAmt = Math.max(0, Math.min(1, Number(lumaWavelet) / 100));
    const cAmt = Math.max(0, Math.min(1, Number(chromaWavelet) / 100));
    const preserve = Math.max(0, Math.min(1, Number(microTexturePreserve) / 100));
    const sigmaEdge = 48 - preserve * 34; // plus preserve est élevé, plus le seuil d'arrêt sur contour est strict

    const n = w * h;
    const Y = new Float32Array(n);
    const Cb = new Float32Array(n);
    const Cr = new Float32Array(n);

    for (let i = 0; i < n; i++) {
        const p = i * 4;
        const r = rgbaPixels[p];
        const g = rgbaPixels[p + 1];
        const b = rgbaPixels[p + 2];
        const yVal = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        Y[i] = yVal;
        Cb[i] = b - yVal;
        Cr[i] = r - yVal;
        out[p + 3] = rgbaPixels[p + 3];
    }

    const Ycur = new Float32Array(Y);
    const CbCur = new Float32Array(Cb);
    const CrCur = new Float32Array(Cr);
    const Ynext = new Float32Array(n);
    const CbNext = new Float32Array(n);
    const CrNext = new Float32Array(n);

    // 2 passes d'ondelettes À-Trous (step = 1 puis step = 2)
    const kernel1D = [1, 4, 6, 4, 1];
    for (const step of [1, 2]) {
        const scaleFactor = step === 1 ? 1.0 : 0.72;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const cIdx = y * w + x;
                const y0 = Ycur[cIdx];
                let sumY = 0;
                let wSumY = 0;
                let sumCb = 0;
                let sumCr = 0;
                let wSumC = 0;

                for (let ky = -2; ky <= 2; ky++) {
                    const sy = Math.max(0, Math.min(h - 1, y + ky * step));
                    const wy = kernel1D[ky + 2];
                    for (let kx = -2; kx <= 2; kx++) {
                        const sx = Math.max(0, Math.min(w - 1, x + kx * step));
                        const spatialW = wy * kernel1D[kx + 2];
                        const sIdx = sy * w + sx;
                        const dy = Math.abs(Ycur[sIdx] - y0);
                        const edgeW = Math.exp(-(dy * dy) / (2 * sigmaEdge * sigmaEdge));
                        const wyTot = spatialW * edgeW;
                        sumY += Ycur[sIdx] * wyTot;
                        wSumY += wyTot;

                        const wcTot = spatialW * (0.35 + 0.65 * edgeW);
                        sumCb += CbCur[sIdx] * wcTot;
                        sumCr += CrCur[sIdx] * wcTot;
                        wSumC += wcTot;
                    }
                }

                const lowY = wSumY > 1e-6 ? sumY / wSumY : y0;
                const detailY = y0 - lowY;
                // Seuillage doux d'ondelette (Soft Shrinkage) préservant les contours francs
                const keepDetail = Math.abs(detailY) > sigmaEdge * 0.85
                    ? 1.0
                    : (1.0 - lAmt * scaleFactor * 0.88);
                Ynext[cIdx] = lowY + detailY * Math.max(0, keepDetail);

                const lowCb = wSumC > 1e-6 ? sumCb / wSumC : CbCur[cIdx];
                const lowCr = wSumC > 1e-6 ? sumCr / wSumC : CrCur[cIdx];
                CbNext[cIdx] = CbCur[cIdx] * (1 - cAmt * scaleFactor * 0.92) + lowCb * (cAmt * scaleFactor * 0.92);
                CrNext[cIdx] = CrCur[cIdx] * (1 - cAmt * scaleFactor * 0.92) + lowCr * (cAmt * scaleFactor * 0.92);
            }
        }
        Ycur.set(Ynext);
        CbCur.set(CbNext);
        CrCur.set(CrNext);
    }

    for (let i = 0; i < n; i++) {
        const yVal = Ycur[i];
        const cbVal = CbCur[i];
        const crVal = CrCur[i];
        const r = yVal + crVal;
        const b = yVal + cbVal;
        const g = (yVal - 0.2126 * r - 0.0722 * b) / 0.7152;
        const p = i * 4;
        out[p] = Math.max(0, Math.min(255, Math.round(r)));
        out[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
        out[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
    }
    return out;
}

/**
 * Super-Résolution Directionnelle `2×` guidée par les gradients (« Enhance Super-Resolution 2× » — Idée A3) :
 * Double les dimensions `(width, height) -> (2*width, 2*height)` (quadruple le nombre de mégapixels)
 * en interpolant le long de la tangente locale des contours (évitant tout crénelage en escalier)
 * suivi d'un micro-contraste acutance contrôlé.
 */
export function upscaleSuperResolution2x(rgbaPixels, width, height, { detailBoost = 0.6 } = {}) {
    const srcW = Math.max(1, width | 0);
    const srcH = Math.max(1, height | 0);
    const dstW = srcW * 2;
    const dstH = srcH * 2;
    const out = new Uint8Array(dstW * dstH * 4);
    if (!rgbaPixels || rgbaPixels.length < srcW * srcH * 4) {
        return { width: dstW, height: dstH, rgba: out };
    }

    const boost = Math.max(0, Math.min(1.5, Number(detailBoost) || 0.6));
    const sampleClamped = (fx, fy, ch) => {
        const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(fx)));
        const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(fy)));
        const x1 = Math.min(srcW - 1, x0 + 1);
        const y1 = Math.min(srcH - 1, y0 + 1);
        const tx = Math.max(0, Math.min(1, fx - Math.floor(fx)));
        const ty = Math.max(0, Math.min(1, fy - Math.floor(fy)));
        // Lissage Hermite C1
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const c00 = rgbaPixels[(y0 * srcW + x0) * 4 + ch];
        const c10 = rgbaPixels[(y0 * srcW + x1) * 4 + ch];
        const c01 = rgbaPixels[(y1 * srcW + x0) * 4 + ch];
        const c11 = rgbaPixels[(y1 * srcW + x1) * 4 + ch];
        const top = c00 + (c10 - c00) * sx;
        const bot = c01 + (c11 - c01) * sx;
        return top + (bot - top) * sy;
    };

    const lumaAt = (ix, iy) => {
        const x = Math.max(0, Math.min(srcW - 1, ix));
        const y = Math.max(0, Math.min(srcH - 1, iy));
        const p = (y * srcW + x) * 4;
        return 0.2126 * rgbaPixels[p] + 0.7152 * rgbaPixels[p + 1] + 0.0722 * rgbaPixels[p + 2];
    };

    for (let dy = 0; dy < dstH; dy++) {
        const fy = (dy + 0.5) * 0.5 - 0.5;
        const iy = Math.max(0, Math.min(srcH - 1, Math.round(fy)));
        for (let dx = 0; dx < dstW; dx++) {
            const fx = (dx + 0.5) * 0.5 - 0.5;
            const ix = Math.max(0, Math.min(srcW - 1, Math.round(fx)));

            // Vecteur tangent local perpendiculaire au gradient Sobel
            const gx = (lumaAt(ix + 1, iy) - lumaAt(ix - 1, iy)) * 0.5;
            const gy = (lumaAt(ix, iy + 1) - lumaAt(ix, iy - 1)) * 0.5;
            const gradMag = Math.hypot(gx, gy);
            let tx = 0;
            let ty = 0;
            if (gradMag > 4) {
                tx = (-gy / gradMag) * 0.35;
                ty = (gx / gradMag) * 0.35;
            }

            const outIdx = (dy * dstW + dx) * 4;
            for (let ch = 0; ch < 3; ch++) {
                const cCenter = sampleClamped(fx, fy, ch);
                // Moyenne le long de la crête tangente (lisse les escaliers obliques)
                const cTangent = 0.5 * (sampleClamped(fx + tx, fy + ty, ch) + sampleClamped(fx - tx, fy - ty, ch));
                const blended = gradMag > 4 ? (cCenter * 0.58 + cTangent * 0.42) : cCenter;
                // Micro-acutance perpendiculaire au contour (sans halo excessif)
                let acutance = 0;
                if (gradMag > 6 && boost > 0.01) {
                    const nx = (gx / gradMag) * 0.48;
                    const ny = (gy / gradMag) * 0.48;
                    const lap = blended - 0.5 * (sampleClamped(fx + nx, fy + ny, ch) + sampleClamped(fx - nx, fy - ny, ch));
                    acutance = Math.max(-24, Math.min(24, lap * boost * 1.15));
                }
                out[outIdx + ch] = Math.max(0, Math.min(255, Math.round(blended + acutance)));
            }
            out[outIdx + 3] = Math.max(0, Math.min(255, Math.round(sampleClamped(fx, fy, 3))));
        }
    }

    return { width: dstW, height: dstH, rgba: out };
}

/**
 * Tone Mapping Local Guidé Multi-Échelle sur CPU (parité exacte avec `u_localToneMapping` en GLSL) :
 * Récupère les hautes lumières (`highlights < 0`) et débouche les ombres (`shadows > 0`) en décomposant
 * la luminance en couche de base respectueuse des contours (`sigmaEdge = 0.14`) + détail haute fréquence préservé,
 * éliminant tout aspect grisâtre/délavé ou halo sombre sur les horizons contrastés.
 */
export function applyGuidedToneMappingCpuRgba(rgbaPixels, width, height, { highlights = 0, shadows = 0 } = {}) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const out = new Uint8Array(rgbaPixels.length);
    out.set(rgbaPixels);
    const hi = Math.max(-1, Math.min(1, (Number(highlights) || 0) / 100));
    const sh = Math.max(-1, Math.min(1, (Number(shadows) || 0) / 100));
    if (Math.abs(hi) < 0.015 && Math.abs(sh) < 0.015) return out;

    const n = w * h;
    const L = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const p = i * 4;
        L[i] = (0.2126 * rgbaPixels[p] + 0.7152 * rgbaPixels[p + 1] + 0.0722 * rgbaPixels[p + 2]) / 255;
    }

    const mapTone = (x) => {
        const hiMask = x <= 0.35 ? 0 : (x >= 1.0 ? 1 : ((x - 0.35) / 0.65) ** 2 * (3 - 2 * ((x - 0.35) / 0.65)));
        const shMask = x <= 0.0 ? 1 : (x >= 0.65 ? 0 : 1 - ((x / 0.65) ** 2 * (3 - 2 * (x / 0.65))));
        return Math.max(0, Math.min(1, x + hi * 0.28 * hiMask + sh * 0.30 * shMask));
    };

    const sigmaEdge = 0.14;
    const recovery = Math.max(Math.max(0, -hi), Math.max(0, sh));
    const detailBoost = 1.0 + recovery * 0.38;
    const dirs = [
        [1, 0], [0.5, 0.866], [-0.5, 0.866],
        [-1, 0], [-0.5, -0.866], [0.5, -0.866],
    ];

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const idx = y * w + x;
            const beforeL = L[idx];
            let baseSum = beforeL * 1.6;
            let wSum = 1.6;
            for (let k = 0; k < 6; k++) {
                const [dx, dy] = dirs[k];
                const nx1 = Math.max(0, Math.min(w - 1, Math.round(x + dx * 4)));
                const ny1 = Math.max(0, Math.min(h - 1, Math.round(y + dy * 4)));
                const nx2 = Math.max(0, Math.min(w - 1, Math.round(x + dx * 12)));
                const ny2 = Math.max(0, Math.min(h - 1, Math.round(y + dy * 12)));
                const l1 = L[ny1 * w + nx1];
                const l2 = L[ny2 * w + nx2];
                const w1 = Math.exp(-Math.abs(l1 - beforeL) / sigmaEdge);
                const w2 = Math.exp(-Math.abs(l2 - beforeL) / (sigmaEdge * 1.25)) * 0.75;
                baseSum += l1 * w1 + l2 * w2;
                wSum += w1 + w2;
            }
            const guidedBase = baseSum / wSum;
            const detail = beforeL - guidedBase;
            const afterL = Math.max(0, Math.min(1, mapTone(guidedBase) + detail * detailBoost));
            const p = idx * 4;
            const chroma = beforeL > 1e-4 ? Math.min(afterL / beforeL, 1.25) : 1.0;
            for (let c = 0; c < 3; c++) {
                const c0 = rgbaPixels[p + c] / 255;
                const mapped = afterL + (c0 - beforeL) * chroma;
                out[p + c] = Math.max(0, Math.min(255, Math.round(mapped * 255)));
            }
        }
    }
    return out;
}

let _sharedRawFilterGpu = null;

/**
 * Filtre RAW non destructif (`Ctrl+Shift+A` dans l'Atelier de Calques) :
 * Applique l'intégralité du moteur de développement Kaona Darkroom (Exposition, Kelvin, Tone Mapping Guidé,
 * Courbes, HSL, Couleur ciblée 3D, Masques Locaux, Clarté, Dehaze, Grain, LUT) à n'importe quel buffer RGBA de calque,
 * en conservant son canal Alpha intact ! Utilise WebGL2 temps réel côté navigateur et bascule automatiquement
 * sur le pipeline CPU de référence dans les environnements headless / Node.
 */
export function applyRawFilterToRgba(rgbaPixels, width, height, developSettings = {}, lookLut = null) {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const settings = { ...defaultDevelopSettings(), ...(developSettings || {}) };

    if (typeof document !== 'undefined') {
        try {
            if (!_sharedRawFilterGpu || !_sharedRawFilterGpu.gl) {
                const offCanvas = document.createElement('canvas');
                offCanvas.width = w;
                offCanvas.height = h;
                _sharedRawFilterGpu = new GpuRenderPipeline(offCanvas);
            }
            if (_sharedRawFilterGpu.gl) {
                const srcCanvas = document.createElement('canvas');
                srcCanvas.width = w;
                srcCanvas.height = h;
                const sctx = srcCanvas.getContext('2d');
                sctx.putImageData(new ImageData(new Uint8ClampedArray(rgbaPixels.buffer, rgbaPixels.byteOffset, w * h * 4), w, h), 0, 0);
                _sharedRawFilterGpu.setImage(srcCanvas, w, h);
                if (lookLut) _sharedRawFilterGpu.setLut(lookLut);
                _sharedRawFilterGpu.render(settings, { exportWidth: w, exportHeight: h, baseRgbaForRangeMasks: rgbaPixels });
                const topDown = _sharedRawFilterGpu.readPixelsTopDown();
                if (topDown && topDown.length === w * h * 4) {
                    // Préserver fidèlement l'alpha d'origine du calque
                    for (let i = 3; i < topDown.length; i += 4) {
                        topDown[i] = rgbaPixels[i];
                    }
                    return topDown;
                }
            }
        } catch {
            // Repli CPU automatique
        }
    }

    // Repli CPU déterministe (Node / tests / absence de WebGL2)
    let work = settings.localToneMapping !== false
        ? applyGuidedToneMappingCpuRgba(rgbaPixels, w, h, { highlights: settings.highlights, shadows: settings.shadows })
        : new Uint8Array(rgbaPixels);
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
        const uy = (y + 0.5) / h;
        for (let x = 0; x < w; x++) {
            const ux = (x + 0.5) / w;
            const p = (y * w + x) * 4;
            const [r, g, b] = evaluatePipelineCpuPixel(
                [work[p] / 255, work[p + 1] / 255, work[p + 2] / 255],
                settings,
                lookLut,
                [ux, uy],
            );
            out[p] = Math.round(r * 255);
            out[p + 1] = Math.round(g * 255);
            out[p + 2] = Math.round(b * 255);
            out[p + 3] = rgbaPixels[p + 3];
        }
    }
    return out;
}





