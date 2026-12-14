// Modèles de projet de l'onglet Motion (Kaona Frame) : la galerie qui s'ouvre à chaque arrivée
// sur l'onglet (et par le bouton « Modèles »). Le Liquid Show 70s y vient en première carte.
//
// Aucun modèle ne pose de texte de remplissage (« Kaona », « Your headline here »…) : un texte
// visible doit toujours être un calque Titre que l'utilisateur peut retirer.
//
// Chaque modèle décrit ses calques (fabriques du studio : `generator`, `gradient`, `particles`,
// `solid`, `detection`) et sa pile d'effets (types de effects.js, réglages bornés). Aucun média :
// un modèle s'ouvre partout, et l'utilisateur y ajoute ensuite ses images ou vidéos.
//
// Ce fichier ne dépend ni de React ni de WebGL : `buildTemplateProject` reçoit les fabriques de
// calques du studio et `newEffect`, ce qui le rend testable dans scripts/check.mjs.

// Petites mentions de HUD (calques Titre sans fond) : monospace, capitales espacées, très discrètes.
const HUD_TEXT = {
    name: 'HUD', subtext: '', bgOpacity: 0, opacity: 0.55, textColor: '#e8f1ff', fontFamily: '"JetBrains Mono", "Fira Code", monospace',
    fontSize: 0.022, fontWeight: 500, letterSpacing: 0.32, textShadow: 0, x: 0, y: 0,
};

// Masque « nuit » : blanc en bas, noir en haut, posé en Produit ; le balayage fait monter et
// redescendre la lueur au rythme de la boucle.
const NIGHT_MASK = { shape: 0, blend: 3, angle: 90, spin: 0, sweep: 0.1, spread: 0.45, c0: '#ffffff', c1: '#000000' };

export const MOTION_TEMPLATES = [
    {
        // Première carte de la galerie (une carte comme les autres) : le générateur « Liquid Light
        // Show 70s » (huiles et encres chauffées d'un rétroprojecteur), passé dans un caméscope.
        id: 'liquid-show-70s',
        category: 'retro',
        name: { fr: 'Liquid Show 70s', en: "70's Liquid Show" },
        blurb: { fr: 'Huiles et encres psychédéliques d’un rétroprojecteur, couleurs baveuses de cassette.', en: 'Psychedelic oils and dyes from an overhead projector, bleeding tape colours.' },
        tags: ['vintage', 'psychedelic'],
        preview: 'radial-gradient(circle at 40% 45%, #fb923c 0%, #ec4899 38%, #7a3cff 62%, #120726 100%)',
        layers: [
            { kind: 'generator', mode: 'liquidLight70s', patch: { colors: ['#fb923c', '#ec4899', '#120726'] } },
        ],
        effects: [
            { type: 'vhsComposite' },
            { type: 'camcorder90s', params: { interlace: 0.3 } },
        ],
    },
    {
        id: 'blank',
        name: { fr: 'Projet vide', en: 'Blank project' },
        blurb: { fr: 'Un fond noir, aucun effet : partez de vos médias.', en: 'A black background, no effects: start from your media.' },
        tags: ['base'],
        preview: 'linear-gradient(135deg, #0d0e11 0%, #16171c 100%)',
        layers: [],
        effects: [],
    },
    {
        id: 'detection-scan',
        category: 'generative',
        name: { fr: 'Scan de détection', en: 'Detection scan' },
        blurb: { fr: 'Cadres de visée et étiquettes qui suivent les zones lumineuses.', en: 'Targeting frames and labels that track the bright areas.' },
        tags: ['tracking', 'hud'],
        preview: 'radial-gradient(circle at 35% 45%, #3a6bff 0%, #0b1030 55%, #04050b 100%)',
        layers: [
            { kind: 'generator', mode: 'nebula', patch: { colors: ['#7aa2ff', '#d6e6ff', '#03050d'], generatorSpeed: 0.6 } },
            { kind: 'detection', patch: { detectCount: 6, detectSensitivity: 0.55, detectColor: '#e8f1ff' } },
        ],
        effects: [
            { type: 'bloom', params: { threshold: 0.55, intensity: 1.2, radius: 50 } },
            { type: 'scanlines', mix: 0.3, params: { lines: 0.35, noise: 0, tracking: 0.05 } },
            { type: 'grain', params: { amount: 0.08 } },
        ],
    },
    {
        id: 'warm-crt',
        category: 'retro',
        name: { fr: 'Cathodique chaud', en: 'Warm CRT' },
        blurb: { fr: 'Tube bombé, masque de phosphore et lueur orangée.', en: 'Curved tube, phosphor mask and an amber glow.' },
        tags: ['vintage', 'crt'],
        preview: 'radial-gradient(ellipse at 50% 50%, #ffb36b 0%, #a2421a 45%, #1a0904 100%)',
        layers: [
            // Sans texte : un plasma ambré lent remplit le tube (l'ancien générateur Typographie
            // cinétique écrivait « KAONA / FRAME · MOTION »).
            { kind: 'generator', mode: 'plasma', patch: { colors: ['#ffd29a', '#ff8a3d', '#140603'], generatorSpeed: 0.55 } },
        ],
        effects: [
            // Sans aberration chromatique RGB : masque neutre, canons convergents ; le
            // réglage « Aberration chromatique » de l'effet la remet au besoin.
            { type: 'crtWarmTube', params: { curvature: 0.26, halation: 0.8, warmth: 0.7, chroma: 0 } },
            { type: 'halation', params: { intensity: 1.2 } },
            { type: 'grain', params: { amount: 0.12 } },
        ],
    },
    {
        id: 'spectrum-tunnel',
        category: 'light',
        name: { fr: 'Tunnel spectral', en: 'Spectrum tunnel' },
        blurb: { fr: 'Plongée dans un tunnel de lumière, irisé sur les bords.', en: 'A dive into a light tunnel, iridescent at the edges.' },
        tags: ['tunnel', 'club'],
        preview: 'radial-gradient(circle at 50% 50%, #ffffff 0%, #8b5cf6 18%, #ec4899 38%, #0f0a1f 70%)',
        layers: [
            { kind: 'generator', mode: 'plasma', patch: { colors: ['#a78bfa', '#22d3ee', '#0a0418'] } },
        ],
        effects: [
            { type: 'tunnel3d', params: { speed: 1.2, twist: 0.8, repeats: 3, fog: 0.45 } },
            { type: 'prism', params: { amount: 0.02 } },
            { type: 'bloom', params: { threshold: 0.5, intensity: 1.4 } },
        ],
    },
    {
        // Le générateur est enroulé en rayons (polar), tordu en spirale puis noyé de flou ; un
        // dégradé tournant et la rotation de teinte font défiler le spectre sur la boucle, l'orbe
        // passe par-dessus. Les déformations ne touchent que le générateur (rang 0) : le HUD reste net.
        id: 'spectrum-vortex',
        category: 'light',
        name: { fr: 'Vortex spectral', en: 'Spectrum vortex' },
        blurb: { fr: 'Tourbillon de lumière très doux, orbe lumineux et spectre qui défile.', en: 'A very soft swirl of light, a glowing orb and a drifting spectrum.' },
        tags: ['ambient', 'tunnel'],
        preview: 'radial-gradient(circle at 58% 42%, #fff7ea 0%, #5eead4 12%, #0e7490 34%, #b45309 58%, #040a26 82%)',
        layers: [
            { kind: 'generator', mode: 'plasma', patch: { colors: ['#22d3ee', '#fb923c', '#040a26'], generatorSpeed: 0.5, generatorComplexity: 0.6 } },
            { kind: 'solid', patch: { ...HUD_TEXT, text: 'SPECTRUM · 01', textAlign: 'left', y: 0.44 } },
            { kind: 'solid', patch: { ...HUD_TEXT, text: 'λ 380—750 NM', textAlign: 'right', y: -0.44 } },
            { kind: 'solid', patch: { ...HUD_TEXT, text: '◯', fontSize: 0.06, fontWeight: 200, letterSpacing: 0, opacity: 0.3 } },
        ],
        effects: [
            { type: 'polar', layers: [0], params: { mode: 0, zoom: 1.6, repeat: 2, spin: 0, twist: 0 } },
            { type: 'spiral', layers: [0], period: 30, params: { twist: 1.6, spin: 1, arms: 1, zoom: 1 } },
            { type: 'radialblur', layers: [0], params: { zoom: 0.3, spin: 10, pulse: 0 } },
            { type: 'blur', layers: [0], params: { radius: 55, breathe: 0 } },
            { type: 'lightleak', layers: [0], period: 30, params: { intensity: 0.55, size: 0.8, c0: '#f472b6', c1: '#38bdf8' } },
            { type: 'gradient', layers: [0], period: 30, mix: 0.6, params: { shape: 0, blend: 2, angle: 30, spin: -1, sweep: 0.2, spread: 1.4, c0: '#14b8a6', c1: '#f59e0b' } },
            { type: 'color', layers: [0], period: 30, params: { cycle: 1, saturation: 1.35, contrast: 1.35, exposure: -0.25 } },
            { type: 'orbit', layers: [0], period: 30, params: { intensity: 1.1, size: 0.13, reach: 0.2, c0: '#fff7ea', c1: '#000000' } },
            { type: 'bloom', params: { threshold: 0.65, radius: 160, intensity: 1.5 } },
            { type: 'grain', params: { amount: 0.06 } },
            { type: 'vignette', params: { amount: 0.7, softness: 0.7 } },
        ],
    },
    {
        // Une page d'accueil de nuit : en bas au centre, un horizon embrasé (soleil du générateur
        // Terrain, descendu et noyé de flou) d'où montent des flammes d'aurore (faisceaux Laser
        // retournés, ondulés par Warp) et un éventail de rayons (Tunnel néon descendu, très flou).
        // Des étincelles à quatre branches (poussières étirées en croix) scintillent près du sol.
        // Des masques en dégradé (Produit) gardent le haut de l'image dans la nuit. Aucun texte :
        // l'utilisateur pose ses propres titres. Les poussières dérivent sur deux
        // périodes de calque : période 5 s, soit un cycle de 10 s qui divise la boucle de 30 s.
        id: 'aurora-flare',
        category: 'light',
        name: { fr: 'Aurore embrasée', en: 'Aurora flare' },
        blurb: { fr: 'Un horizon violet en flammes, aurores et étincelles dans la nuit.', en: 'A violet horizon in flames, auroras and sparks in the night.' },
        tags: ['ambient'],
        preview: 'radial-gradient(ellipse 70% 55% at 50% 100%, #ffffff 0%, #c4b5fd 14%, #7c3aed 34%, #1e1b4b 58%, #05040c 80%)',
        layers: [
            { kind: 'generator', mode: 'vjTunnel', patch: { colors: ['#4f46e5', '#a5b4fc', '#05040c'], y: -0.78, scale: 1.3, period: 6, generatorComplexity: 1.6, blend: 'screen', opacity: 0.45 } },
            { kind: 'generator', mode: 'laserClub', patch: { colors: ['#8b5cf6', '#f0abfc', '#05040c'], rotation: Math.PI, period: 6, generatorComplexity: 1.3, blend: 'screen', opacity: 0.8 } },
            { kind: 'generator', mode: 'terrain3d', patch: { colors: ['#f5f3ff', '#a78bfa', '#000000'], y: -0.62, scale: 0.5, period: 6, blend: 'screen' } },
            { kind: 'particles', patch: { particleMode: 0, particleDensity: 0.15, particleSize: 0.28, particleTurbulence: 0.2, colors: ['#ffffff', '#ede9fe', '#a855f7'], blend: 'screen', opacity: 1, period: 5 } },
        ],
        effects: [
            { type: 'warp', layers: [0], period: 6, params: { amount: 0.06, scale: 2, reach: 0.8 } },
            { type: 'warp', layers: [1], period: 6, params: { amount: 0.18, scale: 3, reach: 1 } },
            { type: 'blur', layers: [0], params: { radius: 45 } },
            { type: 'radialblur', layers: [1], params: { zoom: 0.15, spin: 0, pulse: 0, cx: 0, cy: -0.5 } },
            { type: 'blur', layers: [1], params: { radius: 18 } },
            { type: 'color', layers: [0, 1], params: { saturation: 1.6 } },
            { type: 'gradient', layers: [0], period: 6, params: { ...NIGHT_MASK } },
            { type: 'gradient', layers: [1], period: 6, params: { ...NIGHT_MASK } },
            { type: 'blur', layers: [2], params: { radius: 80 } },
            { type: 'anamorphic', layers: [2], params: { threshold: 0.3, length: 0.7, intensity: 1.6, tint: '#c4b5fd' } },
            { type: 'stretch', layers: [3], mix: 0.65, params: { threshold: 0.55, length: 0.03, angle: 90, pulse: 0 } },
            { type: 'stretch', layers: [3], mix: 0.65, params: { threshold: 0.55, length: 0.03, angle: 270, pulse: 0 } },
            { type: 'stretch', layers: [3], mix: 0.65, params: { threshold: 0.55, length: 0.03, angle: 0, pulse: 0 } },
            { type: 'stretch', layers: [3], mix: 0.65, params: { threshold: 0.55, length: 0.03, angle: 180, pulse: 0 } },
            { type: 'blur', layers: [3], params: { radius: 1.5 } },
            { type: 'gradient', layers: [3], params: { ...NIGHT_MASK, sweep: 0, spread: 0.4 } },
            { type: 'deepglow', layers: [0, 1, 2, 3], params: { threshold: 0.35, spread: 0.8, intensity: 1.4, saturation: 1.5, tint: '#c4b5fd' } },
            { type: 'grain', params: { amount: 0.05 } },
            { type: 'vignette', params: { amount: 0.9, softness: 0.55, round: 0.4 } },
        ],
    },
    {
        id: 'aurora',
        category: 'color',
        name: { fr: 'Aurore', en: 'Aurora' },
        blurb: { fr: 'Voiles de couleur lents, diffusion douce.', en: 'Slow veils of colour, soft diffusion.' },
        tags: ['ambient'],
        preview: 'linear-gradient(180deg, #061a1f 0%, #0f766e 45%, #a7f3d0 75%, #1e1b4b 100%)',
        layers: [
            { kind: 'generator', mode: 'auroraMesh', patch: { colors: ['#34d399', '#22d3ee', '#04101a'] } },
        ],
        effects: [
            { type: 'diffusionVeil', params: { spread: 0.6, halation: 0.4 } },
            { type: 'grain', params: { amount: 0.06 } },
        ],
    },
    {
        id: 'kaleido',
        category: 'generative',
        name: { fr: 'Kaléidoscope', en: 'Kaleidoscope' },
        blurb: { fr: 'Mandala en rotation et franges chromatiques.', en: 'A rotating mandala with chromatic fringes.' },
        tags: ['pattern'],
        preview: 'conic-gradient(from 0deg, #f472b6, #facc15, #22d3ee, #a78bfa, #f472b6)',
        layers: [
            { kind: 'generator', mode: 'kaleidoMandala', patch: { colors: ['#c084fc', '#fb923c', '#070414'] } },
        ],
        effects: [
            { type: 'kaleido', params: { segments: 8, spin: 0.4 } },
            { type: 'chroma', params: { amount: 0.008 } },
        ],
    },

    // --- Collection « effets » (26/11) : des ambiances courtes, chacune autour d'un effet du
    // studio (verre, chrome, trame, ASCII, lignes de niveau…), à la manière des galeries de
    // modèles d'outils de motion design. Tout est composé avec les générateurs et effets de Kaona.
    {
        // Un champ de couleur très doux qui passe d'un état de couleur à l'autre sur la boucle,
        // avec un orbe de lumière qui dérive : pas de tourbillon, contrairement au Vortex spectral.
        id: 'spectrum-field',
        category: 'light',
        name: { fr: 'Champ spectral', en: 'Spectrum field' },
        blurb: { fr: 'Un champ de couleur fluide qui traverse le spectre, un orbe de lumière en dérive.', en: 'A fluid colour field drifting through the spectrum, with a wandering light orb.' },
        tags: ['ambient', 'gradient'],
        preview: 'radial-gradient(circle at 62% 50%, #f8fafc 0%, #7dd3fc 10%, #2563eb 30%, #0f766e 55%, #a16207 80%, #06142e 100%)',
        layers: [
            { kind: 'generator', mode: 'plasma', patch: { colors: ['#38bdf8', '#f472b6', '#060a26'], generatorSpeed: 0.35, generatorComplexity: 0.4 } },
        ],
        effects: [
            { type: 'blur', layers: [0], params: { radius: 70 } },
            { type: 'gradient', layers: [0], period: 30, mix: 0.55, params: { shape: 0, blend: 2, angle: 30, spin: -1, sweep: 0.2, spread: 1.4, c0: '#2563eb', c1: '#f59e0b' } },
            { type: 'color', layers: [0], period: 30, params: { cycle: 1, saturation: 1.5, contrast: 1.25 } },
            { type: 'orbit', period: 15, params: { intensity: 1.2, size: 0.16, reach: 0.25, c0: '#f8fafc', c1: '#000000' } },
            { type: 'lens', params: { amount: 0.3 } },
            { type: 'bloom', params: { threshold: 0.6, radius: 140, intensity: 1.3 } },
            { type: 'grain', params: { amount: 0.07 } },
            { type: 'vignette', params: { amount: 0.55, softness: 0.7 } },
        ],
    },
    {
        id: 'pastel-mesh',
        category: 'color',
        name: { fr: 'Dégradé pastel', en: 'Pastel mesh' },
        blurb: { fr: 'Un dégradé clair et soyeux, rose, ciel et crème. Idéal sous un titre sombre.', en: 'A light, silky gradient in pink, sky and cream. Made for a dark title on top.' },
        tags: ['gradient', 'light'],
        preview: 'linear-gradient(135deg, #fde2e4 0%, #c7d2fe 50%, #fef9c3 100%)',
        layers: [
            { kind: 'generator', mode: 'auroraMesh', patch: { colors: ['#fbcfe8', '#bae6fd', '#1e1b2e'], generatorSpeed: 0.5 } },
        ],
        effects: [
            { type: 'blur', params: { radius: 25 } },
            { type: 'gradientmap', params: { mid: 0.45, contrast: 1.4, c0: '#c7d2fe', c1: '#fbcfe8', c2: '#fef9c3' } },
            { type: 'grain', params: { amount: 0.05, color: 0 } },
        ],
    },
    {
        id: 'liquid-chrome',
        category: 'liquid',
        name: { fr: 'Chrome liquide', en: 'Liquid chrome' },
        blurb: { fr: 'Du métal en fusion qui ondule, reflets francs et lumière tournante.', en: 'Molten metal rippling, crisp reflections and a turning light.' },
        tags: ['3d', 'metal'],
        preview: 'linear-gradient(160deg, #0b0c10 0%, #9ca3af 35%, #f8fafc 48%, #374151 62%, #0b0c10 100%)',
        layers: [
            { kind: 'generator', mode: 'plasma', patch: { colors: ['#e5e7eb', '#64748b', '#05060a'], generatorSpeed: 0.5, generatorComplexity: 0.7 } },
        ],
        effects: [
            { type: 'blur', layers: [0], params: { radius: 18 } },
            { type: 'liquidChrome', params: { finish: 0, smoothness: 14, relief: 2.6, specular: 1.3, lightSpin: 0.5, blendOrig: 0.05 } },
            { type: 'bloom', params: { threshold: 0.72, radius: 80, intensity: 0.9 } },
            { type: 'grain', params: { amount: 0.04 } },
            { type: 'vignette', params: { amount: 0.6, softness: 0.6 } },
        ],
    },
    {
        id: 'molten-gold',
        category: 'liquid',
        name: { fr: 'Or fondu', en: 'Molten gold' },
        blurb: { fr: 'Une nappe d’or chaud, lente et lourde, avec une lueur ambrée.', en: 'A slow, heavy sheet of warm gold with an amber glow.' },
        tags: ['3d', 'metal'],
        preview: 'linear-gradient(160deg, #1a0f02 0%, #a16207 35%, #fde68a 50%, #78350f 66%, #1a0f02 100%)',
        layers: [
            { kind: 'generator', mode: 'liquidLight70s', patch: { colors: ['#fde68a', '#b45309', '#0c0702'], generatorSpeed: 0.4 } },
        ],
        effects: [
            { type: 'blur', layers: [0], params: { radius: 22 } },
            { type: 'liquidChrome', params: { finish: 2, smoothness: 18, relief: 2.2, specular: 1.1, lightSpin: 0.3, blendOrig: 0.1 } },
            { type: 'halation', params: { intensity: 0.9 } },
            { type: 'grain', params: { amount: 0.05 } },
        ],
    },
    {
        id: 'frosted-glass',
        category: 'liquid',
        name: { fr: 'Verre dépoli', en: 'Frosted glass' },
        blurb: { fr: 'Des caustiques vues à travers une vitre ondulée, irisée sur les arêtes.', en: 'Caustics seen through rippled glass, iridescent on the edges.' },
        tags: ['glass', 'blur'],
        preview: 'radial-gradient(circle at 35% 40%, #e0e7ff 0%, #a78bfa 25%, #38bdf8 50%, #060814 100%)',
        layers: [
            { kind: 'generator', mode: 'voronoiCaustics', patch: { colors: ['#a78bfa', '#38bdf8', '#060814'], generatorSpeed: 0.6 } },
        ],
        effects: [
            { type: 'blur', layers: [0], params: { radius: 10 } },
            { type: 'glass', params: { strength: 1.4, smooth: 24, chroma: 0.6, shine: 0.5, pulse: 0.2 } },
            { type: 'chroma', params: { amount: 0.008 } },
            { type: 'bloom', params: { threshold: 0.6, radius: 90, intensity: 1.1 } },
            { type: 'grain', params: { amount: 0.05 } },
        ],
    },
    {
        id: 'dither-1bit',
        category: 'print',
        name: { fr: 'Trame 1 bit', en: '1-bit dither' },
        blurb: { fr: 'Une nébuleuse réduite à des points noirs et blancs, comme un vieil écran.', en: 'A nebula reduced to black and white dots, like an old screen.' },
        tags: ['dither', 'mono'],
        preview: 'repeating-linear-gradient(45deg, #f5f5f4 0 2px, #0c0a09 2px 4px)',
        layers: [
            { kind: 'generator', mode: 'nebula', patch: { colors: ['#e5e7eb', '#9ca3af', '#030303'], generatorSpeed: 0.6 } },
        ],
        effects: [
            { type: 'color', params: { contrast: 1.3, exposure: 0.15 } },
            { type: 'dither', params: { palette: 0, pixel: 2, levels: 2, contrast: 1.4 } },
        ],
    },
    {
        id: 'dither-duo',
        category: 'print',
        name: { fr: 'Trame bicolore', en: 'Two-tone dither' },
        blurb: { fr: 'Des huiles colorées tramées en deux encres, prune et rose.', en: 'Coloured oils dithered in two inks, plum and pink.' },
        tags: ['dither', 'duotone'],
        preview: 'repeating-linear-gradient(45deg, #f0abfc 0 3px, #1b0f3a 3px 6px)',
        layers: [
            { kind: 'generator', mode: 'liquidLight70s', patch: { colors: ['#fb923c', '#ec4899', '#120726'], generatorSpeed: 0.7 } },
        ],
        effects: [
            { type: 'dither', params: { palette: 5, pixel: 3, levels: 3, contrast: 1.2, c0: '#1b0f3a', c1: '#f0abfc' } },
            { type: 'bloom', params: { threshold: 0.7, radius: 50, intensity: 0.6 } },
        ],
    },
    {
        id: 'halftone-print',
        category: 'print',
        name: { fr: 'Sérigraphie', en: 'Screen print' },
        blurb: { fr: 'Points de trame cyan, magenta, jaune sur papier crème, qui tournent doucement.', en: 'Cyan, magenta and yellow halftone dots on cream paper, slowly turning.' },
        tags: ['halftone', 'light'],
        preview: 'radial-gradient(circle, #ec4899 30%, transparent 32%) 0 0 / 10px 10px, #f2ead8',
        layers: [
            { kind: 'generator', mode: 'plasma', patch: { colors: ['#f472b6', '#38bdf8', '#140b1f'], generatorSpeed: 0.5 } },
        ],
        effects: [
            { type: 'color', params: { exposure: 0.7, saturation: 1.3 } },
            { type: 'halftone', params: { size: 10, angle: 30, mode: 1, spin: 0.1, paper: '#f2ead8', ink: '#15101f' } },
            { type: 'grain', params: { amount: 0.06, color: 0 } },
        ],
    },
    {
        id: 'ascii-terminal',
        category: 'retro',
        name: { fr: 'Terminal ASCII', en: 'ASCII terminal' },
        blurb: { fr: 'Une nébuleuse écrite en caractères verts sur un vieux moniteur.', en: 'A nebula written in green characters on an old monitor.' },
        tags: ['ascii', 'crt'],
        preview: 'linear-gradient(180deg, #021006 0%, #064e1b 50%, #021006 100%)',
        layers: [
            { kind: 'generator', mode: 'nebula', patch: { colors: ['#d1fae5', '#34d399', '#010402'], generatorSpeed: 0.7 } },
        ],
        effects: [
            { type: 'color', params: { exposure: 0.45, contrast: 1.4 } },
            { type: 'ascii', params: { size: 10, mode: 1, contrast: 1.8, background: 0.04 } },
            { type: 'bloom', params: { threshold: 0.5, radius: 40, intensity: 1.1 } },
            { type: 'crt', params: { curve: 0.1, scan: 0.35, mask: 0.2, glow: 0.5, flicker: 0.03 } },
        ],
    },
    {
        id: 'topo-lines',
        category: 'generative',
        name: { fr: 'Lignes de niveau', en: 'Contour lines' },
        blurb: { fr: 'Une carte topographique vivante : les courbes glissent et se resserrent.', en: 'A living topographic map: the contours slide and tighten.' },
        tags: ['lines', 'generative'],
        preview: 'repeating-radial-gradient(circle at 40% 55%, #0b1120 0 7px, #94a3b8 7px 8px)',
        layers: [
            { kind: 'generator', mode: 'plasma', patch: { colors: ['#cbd5e1', '#475569', '#05070d'], generatorSpeed: 0.4, generatorComplexity: 0.25 } },
        ],
        effects: [
            { type: 'isolines', params: { levels: 24, width: 1.1, flow: 1, keep: 0.1, smooth: 16, color: '#e2e8f0' } },
            { type: 'bloom', params: { threshold: 0.6, radius: 30, intensity: 0.7 } },
            { type: 'vignette', params: { amount: 0.6, softness: 0.6 } },
        ],
    },
    {
        id: 'bokeh-orbs',
        category: 'light',
        name: { fr: 'Bulles de lumière', en: 'Light orbs' },
        blurb: { fr: 'Des disques de bokeh colorés qui flottent et se superposent.', en: 'Colourful bokeh discs floating and overlapping.' },
        tags: ['bokeh', 'ambient'],
        preview: 'radial-gradient(circle at 30% 40%, #f9a8d4 0 14%, transparent 15%), radial-gradient(circle at 62% 55%, #7dd3fc 0 18%, transparent 19%), #0b0a14',
        layers: [
            { kind: 'generator', mode: 'auroraMesh', patch: { colors: ['#312e81', '#831843', '#07060d'], generatorSpeed: 0.3 } },
        ],
        effects: [
            { type: 'blur', layers: [0], params: { radius: 60 } },
            { type: 'fluidDust', params: { mode: 1, density: 0.5, size: 1.3, turbulence: 0.4, speed: 0.5, audioReact: 0, color1: '#f9a8d4', color2: '#7dd3fc' } },
            { type: 'deepglow', params: { threshold: 0.6, spread: 0.7, intensity: 0.8, saturation: 1.4 } },
            { type: 'grain', params: { amount: 0.05 } },
        ],
    },
    {
        id: 'neon-glitch',
        category: 'distortion',
        name: { fr: 'Néon brisé', en: 'Broken neon' },
        blurb: { fr: 'Faisceaux laser découpés en tranches, décalages RVB et sauts d’image.', en: 'Laser beams cut into slices, RGB offsets and frame jumps.' },
        tags: ['glitch', 'club'],
        preview: 'linear-gradient(180deg, #04060d 0%, #22d3ee 30%, #04060d 34%, #e879f9 62%, #04060d 66%)',
        layers: [
            { kind: 'generator', mode: 'laserClub', patch: { colors: ['#22d3ee', '#e879f9', '#04060d'] } },
        ],
        effects: [
            { type: 'sliceShift', params: { slices: 16, amount: 0.08, angle: 0, rgbSplit: 0.6, audioReact: 0 } },
            { type: 'glitch', params: { intensity: 0.3, blocks: 18, steps: 12, split: 0.01 } },
            { type: 'chroma', params: { amount: 0.01 } },
            { type: 'bloom', params: { threshold: 0.5, radius: 70, intensity: 1.3 } },
            { type: 'scanlines', mix: 0.4, params: { lines: 0.3, noise: 0.1, tracking: 0.05 } },
        ],
    },
    {
        id: 'ripple-pool',
        category: 'distortion',
        name: { fr: 'Bassin', en: 'Ripple pool' },
        blurb: { fr: 'Le fond d’une piscine au soleil : caustiques et ondes qui se croisent.', en: 'The floor of a sunlit pool: caustics and crossing ripples.' },
        tags: ['water', 'ambient'],
        preview: 'radial-gradient(circle at 50% 45%, #a5f3fc 0%, #0891b2 45%, #032430 100%)',
        layers: [
            { kind: 'generator', mode: 'voronoiCaustics', patch: { colors: ['#a5f3fc', '#0e7490', '#021820'], generatorSpeed: 0.5 } },
        ],
        effects: [
            { type: 'ripples', params: { amp: 0.018, freq: 14, waves: 3 } },
            { type: 'waves', params: { amp: 0.01, freq: 6, waves: 2 } },
            { type: 'color', params: { exposure: -0.35, contrast: 1.2 } },
            { type: 'godrays', params: { threshold: 0.7, length: 0.35, intensity: 0.4, cy: -0.4 } },
            { type: 'grain', params: { amount: 0.05 } },
        ],
    },
];

// Rubriques de la galerie (pastilles de filtre). `blank` n'a pas de rubrique : il reste visible
// sous « Tout ».
export const TEMPLATE_CATEGORIES = [
    { id: 'all', name: { fr: 'Tout', en: 'All' } },
    { id: 'light', name: { fr: 'Lumière', en: 'Light' } },
    { id: 'liquid', name: { fr: 'Liquide et verre', en: 'Liquid & glass' } },
    { id: 'print', name: { fr: 'Trame', en: 'Dither & print' } },
    { id: 'retro', name: { fr: 'Rétro', en: 'Retro' } },
    { id: 'distortion', name: { fr: 'Distorsion', en: 'Distortion' } },
    { id: 'color', name: { fr: 'Couleur', en: 'Colour' } },
    { id: 'generative', name: { fr: 'Génératif', en: 'Generative' } },
];

/** Modèles d'une rubrique (`all` : tous). */
export function templatesInCategory(categoryId) {
    if (!categoryId || categoryId === 'all') return MOTION_TEMPLATES;
    return MOTION_TEMPLATES.filter((tpl) => tpl.category === categoryId);
}

export const TEMPLATE_BY_ID = Object.fromEntries(MOTION_TEMPLATES.map((tpl) => [tpl.id, tpl]));

/** Libellé dans la langue de l'interface (français, sinon anglais). */
export function templateText(entry, lang = 'fr') {
    if (!entry) return '';
    return lang === 'fr' ? entry.fr : (entry.en || entry.fr);
}

/**
 * Calques et effets du modèle, prêts à poser dans le projet.
 * `factories` : `{ generator(mode), gradient(), particles(), solid(), detection() }` (Studio.js).
 * `newEffect(type, enabled)` et `effectDefs` (EFFECT_BY_TYPE) viennent de effects.js.
 * Un réglage inconnu ou un type d'effet absent est ignoré ; les valeurs sont bornées.
 */
export function buildTemplateProject(template, { factories, newEffect, effectDefs }) {
    const layers = [];
    const layerIdAt = []; // rang du calque dans le modèle -> identifiant du calque construit
    for (const spec of template?.layers || []) {
        const make = factories?.[spec.kind];
        const base = typeof make === 'function' ? (spec.kind === 'generator' ? make(spec.mode) : make()) : null;
        layerIdAt.push(base ? base.id : null);
        if (!base) continue;
        layers.push({ ...base, ...(spec.patch || {}), id: base.id, kind: base.kind });
    }
    const effects = [];
    for (const spec of template?.effects || []) {
        const def = effectDefs?.[spec.type];
        if (!def) continue;
        const fx = newEffect(spec.type, true);
        const params = { ...fx.params };
        for (const [key, value] of Object.entries(spec.params || {})) {
            const p = def.params.find((d) => d.key === key);
            if (!p) continue;
            if (typeof value === 'number' && Number.isFinite(value)) {
                const lo = p.min ?? -Infinity;
                const hi = p.max ?? Infinity;
                params[key] = Math.min(hi, Math.max(lo, value));
            } else if (typeof value === 'string') {
                params[key] = value;
            }
        }
        const mix = Number.isFinite(spec.mix) ? Math.min(1, Math.max(0, spec.mix)) : fx.mix;
        // Période du cycle (s), bornée ; le moteur l'ajuste ensuite pour qu'elle divise la boucle.
        const period = Number.isFinite(spec.period) ? Math.min(120, Math.max(0.5, spec.period)) : fx.period;
        // `layers` : rangs des calques du modèle auxquels l'effet est limité (sinon toute l'image).
        const scoped = Array.isArray(spec.layers) ? spec.layers.map((i) => layerIdAt[i]).filter(Boolean) : null;
        effects.push({ ...fx, mix, period, params, ...(scoped?.length ? { layers: scoped } : {}) });
    }
    return { layers, effects };
}

/** Types d'effets du projet neuf de Studio.js (defaultProject), dans l'ordre. */
export const DEFAULT_PROJECT_EFFECT_TYPES = ['drift', 'twirl', 'warp', 'orbit', 'halation', 'bloom', 'trails', 'grain'];

/**
 * Le projet est-il le projet neuf du studio, jamais modifié ? (un seul calque dégradé, la pile
 * d'effets d'origine avec ses réglages, ni audio ni caméra). C'est là que la galerie s'ouvre.
 */
export function isUntouchedDefaultProject(project, defaultEffects = null) {
    if (!project || !Array.isArray(project.layers) || !Array.isArray(project.effects)) return false;
    if (project.layers.length !== 1 || project.layers[0]?.kind !== 'gradient') return false;
    if ((project.audioTracks || []).some((tr) => (tr?.clips || []).length > 0)) return false;
    const types = project.effects.map((fx) => fx.type);
    if (types.join(',') !== DEFAULT_PROJECT_EFFECT_TYPES.join(',')) return false;
    if (Array.isArray(defaultEffects)) {
        for (let i = 0; i < defaultEffects.length; i++) {
            const a = project.effects[i];
            const b = defaultEffects[i];
            if (!a || !b || a.enabled !== b.enabled || JSON.stringify(a.params) !== JSON.stringify(b.params)) return false;
        }
    }
    return true;
}
