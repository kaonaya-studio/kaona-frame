// Génère 6 planches photographiques haute dynamique (en mémoire / Data URL)
// représentatives des cas d'usage de Kaona Lens et Kaona Darkroom :
// 1. Crépuscule Urbain & Lampadaires (idéal pour tester la Halation Kaona & Look Azur/Mémoire)
// 2. Portrait Lumière Naturelle & Carnations (idéal pour tester la bande Orange HSL, Vibrance & Argentique)
// 3. Architecture & Lignes d'Horizon (idéal pour tester Clarté, Redressement/Crop & Graphite)
// 4. Contre-jour & Sous-bois Sombre (idéal pour tester l'amortissement de chrominance des ombres & Point Noir)
// 5. Côte Atlantique & Brume Marine (idéal pour tester Dehaze, Température & Clair)
// 6. Mire d'Étalonnage Couleur & Rampe Gris (idéal pour vérifier les courbes RVB, Calibration & LUT 33³)

/** Ancienne photo de démo (DSC09104_Foret.ARW), retirée : supprimée au démarrage si présente. */
export const REMOVED_SAMPLE_PHOTO_ID = 'photo:sample-4';

export const SAMPLE_FOLDER_PATH = 'E:\\Photos\\Kaona Lens — Pellicule Test';

export function generateSampleCatalogPhotos() {
    const specs = [
        {
            id: 'photo:sample-1',
            fileName: 'IMG_4821_ProRAW.DNG',
            filePath: `${SAMPLE_FOLDER_PATH}\\IMG_4821_ProRAW.DNG`,
            folder: SAMPLE_FOLDER_PATH,
            format: 'DNG',
            dngCompression: 7,
            width: 5712,
            height: 4284,
            fileSize: 38450120,
            capturedAt: Date.now() - 86400000 * 5,
            cameraMake: 'Apple',
            cameraModel: 'iPhone 16 Pro Max',
            lensModel: 'Main Camera — 24 mm f/1.78',
            focalLength: 24,
            aperture: 1.78,
            shutterSpeed: '1/60 s',
            iso: 400,
            rating: 5,
            flag: 1,
            colorLabel: 'red',
            scene: 'night_lamps',
            develop: {
                lookID: 'memoire',
                intensity: 0.85,
                halation: 0.34,
                grain: 0.18,
                blackPoint: 0.04,
                vignette: 0.16,
            },
        },
        {
            id: 'photo:sample-2',
            fileName: 'IMG_4829_Portrait.DNG',
            filePath: `${SAMPLE_FOLDER_PATH}\\IMG_4829_Portrait.DNG`,
            folder: SAMPLE_FOLDER_PATH,
            format: 'DNG',
            dngCompression: 52546, // DNG 1.7 JPEG XL (outils-dng)
            width: 8064,
            height: 6048,
            fileSize: 54120800,
            capturedAt: Date.now() - 86400000 * 4,
            cameraMake: 'Apple',
            cameraModel: 'iPhone 16 Pro Max',
            lensModel: 'Telephoto 5× — 120 mm f/2.8',
            focalLength: 120,
            aperture: 2.8,
            shutterSpeed: '1/250 s',
            iso: 80,
            rating: 4,
            flag: 1,
            colorLabel: 'yellow',
            scene: 'portrait_warm',
            develop: {
                lookID: 'argentique',
                intensity: 0.90,
                halation: 0.18,
                grain: 0.22,
                temperature: 0.08,
            },
        },
        {
            id: 'photo:sample-3',
            fileName: 'L1004192_Architecture.DNG',
            filePath: `${SAMPLE_FOLDER_PATH}\\L1004192_Architecture.DNG`,
            folder: SAMPLE_FOLDER_PATH,
            format: 'DNG',
            dngCompression: 7,
            width: 9528,
            height: 6328,
            fileSize: 68900400,
            capturedAt: Date.now() - 86400000 * 3,
            cameraMake: 'Leica Camera AG',
            cameraModel: 'LEICA M11',
            lensModel: 'Summilux-M 1:1.4/35 ASPH.',
            focalLength: 35,
            aperture: 2.0,
            shutterSpeed: '1/1000 s',
            iso: 64,
            rating: 5,
            flag: 1,
            colorLabel: 'blue',
            scene: 'architecture_mono',
            develop: {
                lookID: 'noir',
                intensity: 1.0,
                grain: 0.36,
                contrast: 18,
                clarity: 16,
                vignette: 0.20,
            },
        },
        {
            id: 'photo:sample-5',
            fileName: 'IMG_4902_Estuaire.DNG',
            filePath: `${SAMPLE_FOLDER_PATH}\\IMG_4902_Estuaire.DNG`,
            folder: SAMPLE_FOLDER_PATH,
            format: 'DNG',
            dngCompression: 7,
            width: 5712,
            height: 4284,
            fileSize: 36100400,
            capturedAt: Date.now() - 86400000 * 1,
            cameraMake: 'Apple',
            cameraModel: 'iPhone 16 Pro Max',
            lensModel: 'Ultra Wide — 13 mm f/2.2',
            focalLength: 13,
            aperture: 2.2,
            shutterSpeed: '1/500 s',
            iso: 64,
            rating: 4,
            flag: 1,
            colorLabel: 'purple',
            scene: 'coastal_mist',
            develop: {
                lookID: 'azur',
                intensity: 0.84,
                dehaze: 18,
                grain: 0.14,
            },
        },
        {
            id: 'photo:sample-6',
            fileName: 'CHART_Calibration_Kaona.TIFF',
            filePath: `${SAMPLE_FOLDER_PATH}\\CHART_Calibration_Kaona.TIFF`,
            folder: SAMPLE_FOLDER_PATH,
            format: 'TIFF',
            dngCompression: 1,
            width: 3840,
            height: 2880,
            fileSize: 33177600,
            capturedAt: Date.now() - 3600000 * 6,
            cameraMake: 'Kaona Lab',
            cameraModel: 'Color Reference Chart 33³',
            lensModel: 'Synthetic Reference sRGB',
            focalLength: 50,
            aperture: 4.0,
            shutterSpeed: '1/125 s',
            iso: 100,
            rating: 5,
            flag: 0,
            colorLabel: 'none',
            scene: 'color_chart',
            develop: {
                lookID: 'naturel',
                intensity: 1.0,
            },
        },
    ];

    return specs.map((spec) => {
        const dataUrl = renderSampleSceneDataUrl(spec.scene, 960, 720);
        return {
            ...spec,
            previewPath: dataUrl,
            thumbPath: dataUrl,
            history: [
                {
                    label: 'Import initial',
                    at: spec.capturedAt,
                    settings: spec.develop,
                },
            ],
            snapshots: [],
        };
    });
}

export function renderSampleSceneDataUrl(scene, width = 960, height = 720) {
    if (typeof document === 'undefined') return '';
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    if (scene === 'night_lamps') {
        // Dusk Parisian street with warm glowing sodium/tungsten streetlamps & deep cobalt sky
        const sky = ctx.createLinearGradient(0, 0, 0, height * 0.72);
        sky.addColorStop(0, '#0a1328');
        sky.addColorStop(0.55, '#192a4a');
        sky.addColorStop(0.85, '#3b3d54');
        sky.addColorStop(1, '#6a4842');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, width, height);

        // Haussmannian silhouettes
        ctx.fillStyle = '#0d1018';
        ctx.beginPath();
        ctx.moveTo(0, height);
        ctx.lineTo(0, height * 0.25);
        ctx.lineTo(width * 0.28, height * 0.42);
        ctx.lineTo(width * 0.28, height);
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(width, height);
        ctx.lineTo(width, height * 0.20);
        ctx.lineTo(width * 0.68, height * 0.44);
        ctx.lineTo(width * 0.68, height);
        ctx.fill();

        // Wet cobblestones reflection
        const road = ctx.createLinearGradient(0, height * 0.64, 0, height);
        road.addColorStop(0, '#12151f');
        road.addColorStop(1, '#090b10');
        ctx.fillStyle = road;
        ctx.fillRect(0, height * 0.64, width, height * 0.36);

        // Glowing streetlamps and neon signs (high luminance to trigger Halation)
        const lamps = [
            { x: width * 0.30, y: height * 0.48, r: 46, color: '#fff8ea', halo: 'rgba(255, 180, 90, 0.45)' },
            { x: width * 0.66, y: height * 0.46, r: 52, color: '#ffffff', halo: 'rgba(255, 165, 80, 0.50)' },
            { x: width * 0.42, y: height * 0.56, r: 26, color: '#fff3d6', halo: 'rgba(255, 140, 70, 0.38)' },
            { x: width * 0.56, y: height * 0.58, r: 22, color: '#ffd2b8', halo: 'rgba(255, 90, 70, 0.38)' },
        ];
        for (const l of lamps) {
            const g = ctx.createRadialGradient(l.x, l.y, 2, l.x, l.y, l.r * 2.2);
            g.addColorStop(0, '#ffffff');
            g.addColorStop(0.18, l.color);
            g.addColorStop(0.5, l.halo);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(l.x, l.y, l.r * 2.2, 0, Math.PI * 2);
            ctx.fill();

            // Wet reflection on pavement
            const ref = ctx.createLinearGradient(l.x, height * 0.66, l.x, height * 0.96);
            ref.addColorStop(0, l.halo);
            ref.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = ref;
            ctx.fillRect(l.x - l.r * 0.45, height * 0.66, l.r * 0.9, height * 0.3);
        }
    } else if (scene === 'portrait_warm') {
        // Golden hour portrait & skin tone study
        const bg = ctx.createLinearGradient(0, 0, width, height);
        bg.addColorStop(0, '#2b3a34');
        bg.addColorStop(0.5, '#4c5b48');
        bg.addColorStop(1, '#1f2622');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, width, height);

        // Bokeh highlights in background foliage
        const bokehs = [
            [width * 0.2, height * 0.25, 65, 'rgba(255, 224, 150, 0.32)'],
            [width * 0.78, height * 0.22, 80, 'rgba(255, 240, 190, 0.42)'],
            [width * 0.84, height * 0.55, 55, 'rgba(245, 195, 120, 0.28)'],
            [width * 0.15, height * 0.65, 70, 'rgba(190, 220, 160, 0.22)'],
        ];
        for (const [bx, by, br, col] of bokehs) {
            const g = ctx.createRadialGradient(bx, by, 4, bx, by, br);
            g.addColorStop(0, '#fffdf5');
            g.addColorStop(0.4, col);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(bx, by, br, 0, Math.PI * 2);
            ctx.fill();
        }

        // Stylized portrait bust with realistic warm/neutral skin tone gradient
        ctx.fillStyle = '#233042';
        ctx.beginPath();
        ctx.ellipse(width * 0.5, height * 0.92, width * 0.26, height * 0.26, 0, Math.PI, 0);
        ctx.fill();

        const skin = ctx.createRadialGradient(width * 0.46, height * 0.42, 12, width * 0.5, height * 0.46, width * 0.16);
        skin.addColorStop(0, '#f4cbb2');
        skin.addColorStop(0.45, '#dead8c');
        skin.addColorStop(0.85, '#b87d5e');
        skin.addColorStop(1, '#7d4d38');
        ctx.fillStyle = skin;
        ctx.beginPath();
        ctx.ellipse(width * 0.5, height * 0.46, width * 0.13, height * 0.19, 0, 0, Math.PI * 2);
        ctx.fill();
    } else if (scene === 'architecture_mono') {
        // High-contrast brutalist concrete & sky geometry
        const sky = ctx.createLinearGradient(0, 0, 0, height);
        sky.addColorStop(0, '#1d2633');
        sky.addColorStop(0.6, '#58697d');
        sky.addColorStop(1, '#9baab8');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, width, height);

        // Illuminated concrete facade with strong shadow ribs
        ctx.fillStyle = '#dedad2';
        ctx.beginPath();
        ctx.moveTo(width * 0.14, height);
        ctx.lineTo(width * 0.28, height * 0.12);
        ctx.lineTo(width * 0.76, height * 0.24);
        ctx.lineTo(width * 0.84, height);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#292c30';
        for (let i = 0; i < 7; i++) {
            const x = width * (0.28 + i * 0.068);
            const y = height * (0.16 + i * 0.015);
            ctx.fillRect(x, y, width * 0.028, height - y);
        }
    } else if (scene === 'coastal_mist') {
        // Atlantic mist & horizon
        const sky = ctx.createLinearGradient(0, 0, 0, height * 0.56);
        sky.addColorStop(0, '#6c87a3');
        sky.addColorStop(0.7, '#b5c6d6');
        sky.addColorStop(1, '#dce5ed');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, width, height * 0.56);

        const sea = ctx.createLinearGradient(0, height * 0.56, 0, height);
        sea.addColorStop(0, '#5a768a');
        sea.addColorStop(0.4, '#2d4b61');
        sea.addColorStop(1, '#162938');
        ctx.fillStyle = sea;
        ctx.fillRect(0, height * 0.56, width, height * 0.44);

        // Sun disc through mist
        const disc = ctx.createRadialGradient(width * 0.38, height * 0.36, 4, width * 0.38, height * 0.36, 95);
        disc.addColorStop(0, '#ffffff');
        disc.addColorStop(0.3, '#ffeed4');
        disc.addColorStop(1, 'rgba(255,238,212,0)');
        ctx.fillStyle = disc;
        ctx.beginPath();
        ctx.arc(width * 0.38, height * 0.36, 95, 0, Math.PI * 2);
        ctx.fill();
    } else {
        // Color Checker 24 patches + Continuous Hue/Luma ramps (like tools/make_chart.py)
        ctx.fillStyle = '#18181b';
        ctx.fillRect(0, 0, width, height);

        const patches = [
            ['#735244', '#c29682', '#627a9d', '#576c43', '#8580b1', '#67bdaa'],
            ['#d67e2c', '#505ba6', '#c15a63', '#5e3c6c', '#9dbc40', '#e0a32e'],
            ['#383d96', '#469449', '#af363c', '#e7c71f', '#bb5695', '#0885a1'],
            ['#f3f3f2', '#c8c8c8', '#a0a0a0', '#7a7a79', '#555555', '#343434'],
        ];
        const padX = width * 0.08;
        const padY = height * 0.08;
        const gridW = width * 0.84;
        const gridH = height * 0.62;
        const cellW = gridW / 6;
        const cellH = gridH / 4;

        for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 6; c++) {
                ctx.fillStyle = patches[r][c];
                ctx.fillRect(padX + c * cellW + 6, padY + r * cellH + 6, cellW - 12, cellH - 12);
            }
        }

        // Continuous greyscale & skin ramp at bottom
        const rampY = height * 0.75;
        const rampH = height * 0.16;
        const grad = ctx.createLinearGradient(padX, 0, padX + gridW, 0);
        grad.addColorStop(0, '#000000');
        grad.addColorStop(0.5, '#7f7f7f');
        grad.addColorStop(1, '#ffffff');
        ctx.fillStyle = grad;
        ctx.fillRect(padX, rampY, gridW, rampH);
    }

    return canvas.toDataURL('image/jpeg', 0.94);
}
