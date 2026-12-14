// Base de profils optiques d'objectifs +
// Interpolation focale/ouverture pour zooms et focales fixes +
// Décodeur binaire Half-Float IEEE-754 `KR16` issu du dématriceur capteur Rust 14/16-bit.

export const LENS_BRANDS = [
    'Auto',
    'Sony',
    'Canon',
    'Nikon',
    'Fujifilm',
    'Sigma',
    'Tamron',
    'Leica',
    'Panasonic',
    'OM System',
    'Apple',
    'Samsung',
    'Google',
];

/**
 * Profils optiques calibrés Brown-Conrady :
 * - `k1`, `k2`, `k3` : coefficients de distorsion radiale (négatif = barillet à corriger, positif = coussinet)
 *   Pour un zoom (`focalMin !== focalMax`), `k1Wide` et `k1Tele` sont interpolés selon la focale EXIF réelle !
 * - `vignette` : chute d'éclairement périphérique en stops EV à pleine ouverture (corrigée selon `aperture`)
 * - `caRed` / `caBlue` : aberration chromatique latérale R/C et B/J (en millièmes de rayon)
 */
export const LENS_PROFILES_DB = [
    // ── SONY ─────────────────────────────────────────────────────────────────
    { id: 'sony-fe-16-35-gm2', brand: 'Sony', name: 'Sony FE 16-35mm F2.8 GM II', match: ['16-35mm f2.8 gm', 'sel1635gm'], focalMin: 16, focalMax: 35, maxAperture: 2.8, k1Wide: -0.072, k1Tele: 0.012, k2: 0.018, vignette: 1.65, caRed: 0.00045, caBlue: -0.00055 },
    { id: 'sony-fe-24-70-gm2', brand: 'Sony', name: 'Sony FE 24-70mm F2.8 GM II', match: ['fe 24-70mm f2.8 gm', 'sel2470gm'], focalMin: 24, focalMax: 70, maxAperture: 2.8, k1Wide: -0.056, k1Tele: 0.019, k2: 0.012, vignette: 1.45, caRed: 0.00032, caBlue: -0.00040 },
    { id: 'sony-fe-70-200-gm2', brand: 'Sony', name: 'Sony FE 70-200mm F2.8 GM OSS II', match: ['fe 70-200mm f2.8 gm', 'sel70200gm'], focalMin: 70, focalMax: 200, maxAperture: 2.8, k1Wide: -0.014, k1Tele: 0.022, k2: -0.004, vignette: 1.15, caRed: 0.00022, caBlue: -0.00028 },
    { id: 'sony-fe-24-105-g', brand: 'Sony', name: 'Sony FE 24-105mm F4 G OSS', match: ['fe 24-105mm f4', 'sel24105g'], focalMin: 24, focalMax: 105, maxAperture: 4.0, k1Wide: -0.068, k1Tele: 0.024, k2: 0.016, vignette: 1.55, caRed: 0.00048, caBlue: -0.00052 },
    { id: 'sony-fe-20-70-g', brand: 'Sony', name: 'Sony FE 20-70mm F4 G', match: ['fe 20-70mm f4', 'sel2070g'], focalMin: 20, focalMax: 70, maxAperture: 4.0, k1Wide: -0.082, k1Tele: 0.018, k2: 0.021, vignette: 1.75, caRed: 0.00050, caBlue: -0.00060 },
    { id: 'sony-fe-14-gm', brand: 'Sony', name: 'Sony FE 14mm F1.8 GM', match: ['fe 14mm f1.8 gm', 'sel14f18gm'], focalMin: 14, focalMax: 14, maxAperture: 1.8, k1Wide: -0.048, k1Tele: -0.048, k2: 0.014, vignette: 1.90, caRed: 0.00035, caBlue: -0.00045 },
    { id: 'sony-fe-24-gm', brand: 'Sony', name: 'Sony FE 24mm F1.4 GM', match: ['fe 24mm f1.4 gm', 'sel24f14gm'], focalMin: 24, focalMax: 24, maxAperture: 1.4, k1Wide: -0.028, k1Tele: -0.028, k2: 0.006, vignette: 1.70, caRed: 0.00028, caBlue: -0.00034 },
    { id: 'sony-fe-35-gm', brand: 'Sony', name: 'Sony FE 35mm F1.4 GM', match: ['fe 35mm f1.4 gm', 'sel35f14gm'], focalMin: 35, focalMax: 35, maxAperture: 1.4, k1Wide: -0.016, k1Tele: -0.016, k2: 0.004, vignette: 1.55, caRed: 0.00020, caBlue: -0.00025 },
    { id: 'sony-fe-50-gm', brand: 'Sony', name: 'Sony FE 50mm F1.2 GM', match: ['fe 50mm f1.2 gm', 'fe 50mm f1.4 gm', 'sel50f12gm'], focalMin: 50, focalMax: 50, maxAperture: 1.2, k1Wide: 0.009, k1Tele: 0.009, k2: -0.002, vignette: 1.60, caRed: 0.00018, caBlue: -0.00020 },
    { id: 'sony-fe-85-gm', brand: 'Sony', name: 'Sony FE 85mm F1.4 GM / II', match: ['fe 85mm f1.4', 'fe 85mm f1.8', 'sel85f14'], focalMin: 85, focalMax: 85, maxAperture: 1.4, k1Wide: 0.015, k1Tele: 0.015, k2: -0.003, vignette: 1.35, caRed: 0.00016, caBlue: -0.00022 },
    { id: 'sony-fe-28-60', brand: 'Sony', name: 'Sony FE 28-60mm F4-5.6', match: ['fe 28-60mm', 'sel2860'], focalMin: 28, focalMax: 60, maxAperture: 4.0, k1Wide: -0.064, k1Tele: 0.011, k2: 0.015, vignette: 1.80, caRed: 0.00055, caBlue: -0.00065 },
    { id: 'sony-e-16-55-g', brand: 'Sony', name: 'Sony E 16-55mm F2.8 G (APS-C)', match: ['e 16-55mm f2.8', 'sel1655g'], focalMin: 16, focalMax: 55, maxAperture: 2.8, k1Wide: -0.076, k1Tele: 0.016, k2: 0.019, vignette: 1.50, caRed: 0.00046, caBlue: -0.00054 },

    // ── CANON ────────────────────────────────────────────────────────────────
    { id: 'canon-rf-15-35-l', brand: 'Canon', name: 'Canon RF 15-35mm F2.8 L IS USM', match: ['rf15-35mm', 'rf 15-35mm'], focalMin: 15, focalMax: 35, maxAperture: 2.8, k1Wide: -0.078, k1Tele: 0.010, k2: 0.020, vignette: 1.85, caRed: 0.00048, caBlue: -0.00056 },
    { id: 'canon-rf-24-70-l', brand: 'Canon', name: 'Canon RF 24-70mm F2.8 L IS USM', match: ['rf24-70mm', 'rf 24-70mm'], focalMin: 24, focalMax: 70, maxAperture: 2.8, k1Wide: -0.059, k1Tele: 0.017, k2: 0.013, vignette: 1.55, caRed: 0.00036, caBlue: -0.00042 },
    { id: 'canon-rf-24-105-l', brand: 'Canon', name: 'Canon RF 24-105mm F4 L IS USM', match: ['rf24-105mm', 'rf 24-105mm'], focalMin: 24, focalMax: 105, maxAperture: 4.0, k1Wide: -0.071, k1Tele: 0.023, k2: 0.017, vignette: 1.65, caRed: 0.00052, caBlue: -0.00058 },
    { id: 'canon-rf-28-70-f2', brand: 'Canon', name: 'Canon RF 28-70mm F2 L USM', match: ['rf28-70mm f2', 'rf 28-70mm f2'], focalMin: 28, focalMax: 70, maxAperture: 2.0, k1Wide: -0.046, k1Tele: 0.016, k2: 0.010, vignette: 1.75, caRed: 0.00030, caBlue: -0.00038 },
    { id: 'canon-rf-70-200-l', brand: 'Canon', name: 'Canon RF 70-200mm F2.8 L IS USM', match: ['rf70-200mm', 'rf 70-200mm'], focalMin: 70, focalMax: 200, maxAperture: 2.8, k1Wide: -0.015, k1Tele: 0.021, k2: -0.003, vignette: 1.25, caRed: 0.00024, caBlue: -0.00030 },
    { id: 'canon-rf-16-stm', brand: 'Canon', name: 'Canon RF 16mm F2.8 STM', match: ['rf16mm', 'rf 16mm'], focalMin: 16, focalMax: 16, maxAperture: 2.8, k1Wide: -0.112, k1Tele: -0.112, k2: 0.032, vignette: 2.30, caRed: 0.00075, caBlue: -0.00085 },
    { id: 'canon-rf-35-18', brand: 'Canon', name: 'Canon RF 35mm F1.8 MACRO IS STM', match: ['rf35mm', 'rf 35mm'], focalMin: 35, focalMax: 35, maxAperture: 1.8, k1Wide: -0.032, k1Tele: -0.032, k2: 0.007, vignette: 1.65, caRed: 0.00034, caBlue: -0.00040 },
    { id: 'canon-rf-50-12', brand: 'Canon', name: 'Canon RF 50mm F1.2 L / F1.8 STM', match: ['rf50mm', 'rf 50mm'], focalMin: 50, focalMax: 50, maxAperture: 1.2, k1Wide: -0.014, k1Tele: -0.014, k2: 0.003, vignette: 1.60, caRed: 0.00022, caBlue: -0.00028 },
    { id: 'canon-rf-85-12', brand: 'Canon', name: 'Canon RF 85mm F1.2 L USM', match: ['rf85mm', 'rf 85mm'], focalMin: 85, focalMax: 85, maxAperture: 1.2, k1Wide: 0.012, k1Tele: 0.012, k2: -0.002, vignette: 1.40, caRed: 0.00018, caBlue: -0.00022 },
    { id: 'canon-ef-24-70-l2', brand: 'Canon', name: 'Canon EF 24-70mm f/2.8L II USM', match: ['ef24-70mm', 'ef 24-70mm'], focalMin: 24, focalMax: 70, maxAperture: 2.8, k1Wide: -0.052, k1Tele: 0.015, k2: 0.011, vignette: 1.50, caRed: 0.00042, caBlue: -0.00048 },
    { id: 'canon-ef-16-35-l', brand: 'Canon', name: 'Canon EF 16-35mm f/4L IS / f/2.8L III', match: ['ef16-35mm', 'ef 16-35mm'], focalMin: 16, focalMax: 35, maxAperture: 2.8, k1Wide: -0.066, k1Tele: 0.009, k2: 0.016, vignette: 1.70, caRed: 0.00048, caBlue: -0.00056 },

    // ── NIKON ────────────────────────────────────────────────────────────────
    { id: 'nikon-z-14-24-s', brand: 'Nikon', name: 'NIKKOR Z 14-24mm f/2.8 S', match: ['nikkor z 14-24mm', 'z 14-24mm'], focalMin: 14, focalMax: 24, maxAperture: 2.8, k1Wide: -0.068, k1Tele: 0.006, k2: 0.018, vignette: 1.65, caRed: 0.00036, caBlue: -0.00044 },
    { id: 'nikon-z-24-70-s', brand: 'Nikon', name: 'NIKKOR Z 24-70mm f/2.8 S / f/4 S', match: ['nikkor z 24-70mm', 'z 24-70mm'], focalMin: 24, focalMax: 70, maxAperture: 2.8, k1Wide: -0.054, k1Tele: 0.016, k2: 0.012, vignette: 1.45, caRed: 0.00030, caBlue: -0.00036 },
    { id: 'nikon-z-24-120-s', brand: 'Nikon', name: 'NIKKOR Z 24-120mm f/4 S', match: ['nikkor z 24-120mm', 'z 24-120mm'], focalMin: 24, focalMax: 120, maxAperture: 4.0, k1Wide: -0.066, k1Tele: 0.022, k2: 0.016, vignette: 1.55, caRed: 0.00042, caBlue: -0.00048 },
    { id: 'nikon-z-70-200-s', brand: 'Nikon', name: 'NIKKOR Z 70-200mm f/2.8 VR S', match: ['nikkor z 70-200mm', 'z 70-200mm'], focalMin: 70, focalMax: 200, maxAperture: 2.8, k1Wide: -0.012, k1Tele: 0.018, k2: -0.003, vignette: 1.15, caRed: 0.00020, caBlue: -0.00025 },
    { id: 'nikon-z-35-18-s', brand: 'Nikon', name: 'NIKKOR Z 35mm f/1.8 S', match: ['nikkor z 35mm', 'z 35mm'], focalMin: 35, focalMax: 35, maxAperture: 1.8, k1Wide: -0.018, k1Tele: -0.018, k2: 0.004, vignette: 1.45, caRed: 0.00022, caBlue: -0.00028 },
    { id: 'nikon-z-50-18-s', brand: 'Nikon', name: 'NIKKOR Z 50mm f/1.8 S / f/1.2 S', match: ['nikkor z 50mm', 'z 50mm'], focalMin: 50, focalMax: 50, maxAperture: 1.8, k1Wide: 0.006, k1Tele: 0.006, k2: -0.001, vignette: 1.35, caRed: 0.00015, caBlue: -0.00018 },
    { id: 'nikon-z-85-18-s', brand: 'Nikon', name: 'NIKKOR Z 85mm f/1.8 S / f/1.2 S', match: ['nikkor z 85mm', 'z 85mm'], focalMin: 85, focalMax: 85, maxAperture: 1.8, k1Wide: 0.011, k1Tele: 0.011, k2: -0.002, vignette: 1.25, caRed: 0.00015, caBlue: -0.00018 },

    // ── FUJIFILM ─────────────────────────────────────────────────────────────
    { id: 'fuji-xf-16-55', brand: 'Fujifilm', name: 'Fujinon XF 16-55mmF2.8 R LM WR', match: ['xf16-55mm', 'xf 16-55mm'], focalMin: 16, focalMax: 55, maxAperture: 2.8, k1Wide: -0.065, k1Tele: 0.014, k2: 0.016, vignette: 1.45, caRed: 0.00038, caBlue: -0.00045 },
    { id: 'fuji-xf-18-55', brand: 'Fujifilm', name: 'Fujinon XF 18-55mmF2.8-4 R LM OIS', match: ['xf18-55mm', 'xf 18-55mm'], focalMin: 18, focalMax: 55, maxAperture: 2.8, k1Wide: -0.070, k1Tele: 0.012, k2: 0.017, vignette: 1.55, caRed: 0.00044, caBlue: -0.00052 },
    { id: 'fuji-xf-16-80', brand: 'Fujifilm', name: 'Fujinon XF 16-80mmF4 R OIS WR', match: ['xf16-80mm', 'xf 16-80mm'], focalMin: 16, focalMax: 80, maxAperture: 4.0, k1Wide: -0.078, k1Tele: 0.020, k2: 0.020, vignette: 1.65, caRed: 0.00048, caBlue: -0.00056 },
    { id: 'fuji-xf-23-14', brand: 'Fujifilm', name: 'Fujinon XF 23mm F1.4 / F2 R WR (X100VI)', match: ['xf23mm', 'xf 23mm', 'x100v', 'x100vi', 'x100f'], focalMin: 23, focalMax: 23, maxAperture: 1.4, k1Wide: -0.026, k1Tele: -0.026, k2: 0.006, vignette: 1.40, caRed: 0.00025, caBlue: -0.00030 },
    { id: 'fuji-xf-33-14', brand: 'Fujifilm', name: 'Fujinon XF 33mmF1.4 / XF 35mmF1.4 R', match: ['xf33mm', 'xf 33mm', 'xf35mm', 'xf 35mm'], focalMin: 33, focalMax: 35, maxAperture: 1.4, k1Wide: -0.014, k1Tele: -0.014, k2: 0.003, vignette: 1.35, caRed: 0.00020, caBlue: -0.00024 },
    { id: 'fuji-xf-56-12', brand: 'Fujifilm', name: 'Fujinon XF 56mmF1.2 R WR', match: ['xf56mm', 'xf 56mm'], focalMin: 56, focalMax: 56, maxAperture: 1.2, k1Wide: 0.011, k1Tele: 0.011, k2: -0.002, vignette: 1.30, caRed: 0.00018, caBlue: -0.00022 },

    // ── SIGMA & TAMRON ───────────────────────────────────────────────────────
    { id: 'sigma-24-70-art', brand: 'Sigma', name: 'Sigma 24-70mm F2.8 DG DN | Art', match: ['24-70mm f2.8 dg dn', 'sigma 24-70'], focalMin: 24, focalMax: 70, maxAperture: 2.8, k1Wide: -0.060, k1Tele: 0.018, k2: 0.014, vignette: 1.55, caRed: 0.00035, caBlue: -0.00042 },
    { id: 'sigma-14-24-art', brand: 'Sigma', name: 'Sigma 14-24mm F2.8 DG DN | Art', match: ['14-24mm f2.8 dg dn', 'sigma 14-24'], focalMin: 14, focalMax: 24, maxAperture: 2.8, k1Wide: -0.064, k1Tele: 0.008, k2: 0.017, vignette: 1.75, caRed: 0.00038, caBlue: -0.00046 },
    { id: 'sigma-18-50-dc', brand: 'Sigma', name: 'Sigma 18-50mm F2.8 DC DN | Contemporary', match: ['18-50mm f2.8 dc dn'], focalMin: 18, focalMax: 50, maxAperture: 2.8, k1Wide: -0.074, k1Tele: 0.015, k2: 0.018, vignette: 1.60, caRed: 0.00046, caBlue: -0.00054 },
    { id: 'sigma-35-14-art', brand: 'Sigma', name: 'Sigma 35mm F1.4 DG DN | Art', match: ['35mm f1.4 dg dn', '35mm f1.4 dg hsm'], focalMin: 35, focalMax: 35, maxAperture: 1.4, k1Wide: -0.019, k1Tele: -0.019, k2: 0.004, vignette: 1.55, caRed: 0.00024, caBlue: -0.00028 },
    { id: 'sigma-85-14-art', brand: 'Sigma', name: 'Sigma 85mm F1.4 DG DN | Art', match: ['85mm f1.4 dg dn', '85mm f1.4 dg hsm'], focalMin: 85, focalMax: 85, maxAperture: 1.4, k1Wide: 0.022, k1Tele: 0.022, k2: -0.004, vignette: 1.40, caRed: 0.00018, caBlue: -0.00022 },
    { id: 'tamron-28-75-g2', brand: 'Tamron', name: 'Tamron 28-75mm F/2.8 Di III VXD G2', match: ['28-75mm f/2.8', 'a063', 'a036'], focalMin: 28, focalMax: 75, maxAperture: 2.8, k1Wide: -0.055, k1Tele: 0.020, k2: 0.013, vignette: 1.55, caRed: 0.00040, caBlue: -0.00048 },
    { id: 'tamron-17-28', brand: 'Tamron', name: 'Tamron 17-28mm F/2.8 Di III RXD', match: ['17-28mm f/2.8', 'a046'], focalMin: 17, focalMax: 28, maxAperture: 2.8, k1Wide: -0.068, k1Tele: 0.009, k2: 0.017, vignette: 1.70, caRed: 0.00045, caBlue: -0.00052 },
    { id: 'tamron-35-150', brand: 'Tamron', name: 'Tamron 35-150mm F/2-2.8 Di III VXD', match: ['35-150mm f/2-2.8', 'a058'], focalMin: 35, focalMax: 150, maxAperture: 2.0, k1Wide: -0.036, k1Tele: 0.024, k2: 0.008, vignette: 1.50, caRed: 0.00034, caBlue: -0.00040 },

    // ── LEICA / PANASONIC / OM SYSTEM ────────────────────────────────────────
    { id: 'leica-q3-28', brand: 'Leica', name: 'Leica Q3 / Q2 Summilux 28mm f/1.7 ASPH.', match: ['leica q', 'summilux 1:1.7/28'], focalMin: 28, focalMax: 28, maxAperture: 1.7, k1Wide: -0.045, k1Tele: -0.045, k2: 0.011, vignette: 1.65, caRed: 0.00026, caBlue: -0.00032 },
    { id: 'leica-m-35', brand: 'Leica', name: 'Leica Summilux-M 35mm f/1.4 ASPH.', match: ['summilux-m 1:1.4/35', 'summicron-m 1:2/35'], focalMin: 35, focalMax: 35, maxAperture: 1.4, k1Wide: -0.018, k1Tele: -0.018, k2: 0.004, vignette: 1.75, caRed: 0.00020, caBlue: -0.00024 },
    { id: 'panasonic-s-20-60', brand: 'Panasonic', name: 'Panasonic Lumix S 20-60mm F3.5-5.6', match: ['lumix s 20-60', 's-r2060'], focalMin: 20, focalMax: 60, maxAperture: 3.5, k1Wide: -0.072, k1Tele: 0.014, k2: 0.018, vignette: 1.60, caRed: 0.00046, caBlue: -0.00054 },
    { id: 'om-12-40-pro', brand: 'OM System', name: 'OM System M.Zuiko Digital ED 12-40mm F2.8 PRO', match: ['12-40mm f2.8', 'm.zuiko digital ed 12-40'], focalMin: 12, focalMax: 40, maxAperture: 2.8, k1Wide: -0.068, k1Tele: 0.010, k2: 0.016, vignette: 1.35, caRed: 0.00038, caBlue: -0.00044 },

    // ── SMARTPHONES PRORAW / EXPERT RAW ──────────────────────────────────────
    { id: 'apple-iphone-pro-uw', brand: 'Apple', name: 'Apple iPhone Pro Ultra-Wide 13mm f/2.2', match: ['ultra wide camera', 'iphone.*2.22mm', '13mm'], focalMin: 13, focalMax: 14, maxAperture: 2.2, k1Wide: -0.034, k1Tele: -0.034, k2: 0.010, vignette: 1.10, caRed: 0.00030, caBlue: -0.00036 },
    { id: 'apple-iphone-pro-main', brand: 'Apple', name: 'Apple iPhone Pro Main 24mm f/1.78 (ProRAW)', match: ['back main camera', 'back dual wide', 'back triple camera', '6.765mm', '6.86mm'], focalMin: 23, focalMax: 26, maxAperture: 1.78, k1Wide: -0.018, k1Tele: -0.018, k2: 0.004, vignette: 0.85, caRed: 0.00018, caBlue: -0.00022 },
    { id: 'apple-iphone-pro-tele', brand: 'Apple', name: 'Apple iPhone Pro Telephoto 77mm / 120mm', match: ['telephoto camera', '9mm f/2.8', '15.66mm'], focalMin: 70, focalMax: 125, maxAperture: 2.8, k1Wide: 0.006, k1Tele: 0.008, k2: -0.001, vignette: 0.70, caRed: 0.00015, caBlue: -0.00018 },
    { id: 'samsung-s-ultra-raw', brand: 'Samsung', name: 'Samsung Galaxy S24/S25 Ultra Expert RAW 23mm', match: ['sm-s928', 'sm-s918', 'sm-s938', 'galaxy s2'], focalMin: 22, focalMax: 26, maxAperture: 1.7, k1Wide: -0.022, k1Tele: -0.022, k2: 0.005, vignette: 0.95, caRed: 0.00022, caBlue: -0.00026 },
    { id: 'google-pixel-pro-raw', brand: 'Google', name: 'Google Pixel 8/9/10 Pro Main RAW 24mm', match: ['pixel 8 pro', 'pixel 9 pro', 'pixel 10 pro'], focalMin: 23, focalMax: 26, maxAperture: 1.68, k1Wide: -0.020, k1Tele: -0.020, k2: 0.005, vignette: 0.90, caRed: 0.00020, caBlue: -0.00024 },
];

/**
 * Recherche automatiquement le meilleur profil optique depuis les métadonnées EXIF,
 * ou synthétise un profil physique paramétrique fidèle selon la focale et l'ouverture.
 */
export function matchLensProfileFromExif({
    cameraMake = '',
    cameraModel = '',
    lensModel = '',
    focalLength = 0,
    aperture = 0,
    manualProfileId = '',
} = {}) {
    if (manualProfileId && manualProfileId !== 'auto' && manualProfileId !== 'none') {
        const explicit = LENS_PROFILES_DB.find((p) => p.id === manualProfileId);
        if (explicit) {
            return evaluateProfileAtExif(explicit, focalLength, aperture, 'manual');
        }
    }

    const haystack = `${cameraMake} ${cameraModel} ${lensModel}`.toLowerCase().trim();
    const focal = Number(focalLength) || 0;

    if (haystack) {
        for (const prof of LENS_PROFILES_DB) {
            const hit = prof.match.some((pat) => {
                if (pat.includes('.*')) {
                    try { return new RegExp(pat, 'i').test(haystack); } catch { return false; }
                }
                return haystack.includes(pat);
            });
            if (hit) {
                return evaluateProfileAtExif(prof, focal, aperture, 'matched');
            }
        }

        // Recherche secondaire par marque + plage focale
        const detectedBrand = LENS_BRANDS.slice(1).find((b) => haystack.includes(b.toLowerCase()));
        if (detectedBrand && focal > 0) {
            const candidates = LENS_PROFILES_DB.filter(
                (p) => p.brand === detectedBrand && focal >= p.focalMin - 1 && focal <= p.focalMax + 1
            );
            if (candidates.length > 0) {
                // Privilégier une focale fixe exacte si la chaîne ne contient pas de tiret de zoom
                const isZoomStr = /\d+\s*-\s*\d+\s*mm/i.test(lensModel);
                const sorted = candidates.sort((a, b) => {
                    const aPrime = a.focalMin === a.focalMax ? 0 : 1;
                    const bPrime = b.focalMin === b.focalMax ? 0 : 1;
                    return isZoomStr ? (bPrime - aPrime) : (aPrime - bPrime);
                });
                return evaluateProfileAtExif(sorted[0], focal, aperture, 'brand_focal');
            }
        }
    }

    // Repli physique générique intelligent basé sur la focale réelle
    const effFocal = focal > 0 ? focal : 35;
    const estK1 = effFocal <= 18
        ? -0.058
        : effFocal <= 28
            ? -0.034
            : effFocal <= 45
                ? -0.012
                : effFocal >= 85
                    ? 0.012
                    : 0.0;
    const generic = {
        id: 'generic-parametric',
        brand: cameraMake || 'Optique Générique',
        name: lensModel || `Profil Optique ${effFocal}mm`,
        focalMin: effFocal,
        focalMax: effFocal,
        maxAperture: Number(aperture) || 2.8,
        k1Wide: estK1,
        k1Tele: estK1,
        k2: -estK1 * 0.22,
        vignette: effFocal <= 24 ? 1.35 : 0.95,
        caRed: 0.00028,
        caBlue: -0.00034,
    };
    return evaluateProfileAtExif(generic, effFocal, aperture, 'parametric');
}

export function evaluateProfileAtExif(profile, focalLength = 0, aperture = 0, matchKind = 'matched') {
    const fMin = profile.focalMin || 24;
    const fMax = profile.focalMax || fMin;
    const focal = focalLength > 0 ? Math.max(fMin, Math.min(fMax, Number(focalLength))) : (fMin + fMax) * 0.5;
    const t = fMax > fMin ? (focal - fMin) / (fMax - fMin) : 0;

    // Interpolation cubique douce du barillet (grand-angle) vers le coussinet (téléobjectif)
    const k1 = profile.k1Wide + (profile.k1Tele - profile.k1Wide) * t;
    const k2 = (profile.k2 || 0) * (1 - 0.55 * t);

    // La chute de vignettage optique diminue d'environ ~35 % par diaphragme fermé par rapport à la pleine ouverture
    const maxAp = profile.maxAperture || 2.8;
    const curAp = Number(aperture) > maxAp ? Number(aperture) : maxAp;
    const stopsDown = Math.max(0, Math.log2((curAp * curAp) / (maxAp * maxAp)));
    const vignetteStops = (profile.vignette || 1.2) * Math.pow(0.66, stopsDown);

    return {
        id: profile.id,
        brand: profile.brand,
        name: profile.name,
        model: profile.name,
        focalMin: fMin,
        focalMax: fMax,
        matchKind,
        focalUsed: Math.round(focal * 10) / 10,
        apertureUsed: Math.round(curAp * 10) / 10,
        k1,
        k2,
        vignetteStops,
        caRed: profile.caRed || 0,
        caBlue: profile.caBlue || 0,
    };
}

/**
 * Calcule les paramètres uniformes GPU WebGL2 finaux selon les curseurs utilisateur :
 * Accepte aussi bien `lensCorrections` (`lensProfileEnabled`, `lensDistortionAmount`...)
 * que `lensProfile` (`enabled`, `distortionAmount`, `vignetteAmount`, `caAmount`, `defringePurple`).
 */
export function computeLensShaderUniforms(settings = {}, activeProfile = null) {
    const prof = activeProfile || matchLensProfileFromExif({});
    const enabled = settings.lensProfileEnabled !== undefined
        ? Boolean(settings.lensProfileEnabled)
        : Boolean(settings.enabled);
    const distScale = (Number(settings.lensDistortionAmount ?? settings.distortionAmount ?? 100)) / 100;
    const vigScale = (Number(settings.lensVignetteAmount ?? settings.vignetteAmount ?? 100)) / 100;
    const manualDist = (Number(settings.lensManualDistortion ?? 0)) / 100; // -1..+1 -> +-0.18 k1
    const manualVig = (Number(settings.lensManualVignette ?? 0)) / 100;    // -1..+1 stops
    const caScale = settings.caAmount !== undefined
        ? (enabled ? Math.max(0, Number(settings.caAmount)) / 100 : 0)
        : (settings.removeChromaticAberration ? 1.0 : 0.0);
    const defringe = Math.max(0, Math.min(100, Number(settings.lensDefringe ?? settings.defringePurple ?? 0))) / 100;

    // Pour CORRIGER un barillet (k1 < 0), l'échantillonnage inverse dans le shader utilise -k1
    const k1 = (enabled ? -prof.k1 * distScale : 0) + (-manualDist * 0.16);
    const k2 = enabled ? -prof.k2 * distScale : 0;
    const vignetteGainStops = (enabled ? prof.vignetteStops * vigScale : 0) + manualVig * 2.0;
    const caRed = caScale > 0 ? -(prof.caRed || 0.00032) * caScale : 0;
    const caBlue = caScale > 0 ? -(prof.caBlue || -0.00038) * caScale : 0;

    return {
        k1,
        k2,
        vignetteGainStops,
        caRed,
        caBlue,
        defringe,
        active: Math.abs(k1) > 1e-5 || Math.abs(vignetteGainStops) > 1e-3 || caScale > 0 || defringe > 1e-3,
    };
}

/**
 * Applique sur CPU (RGBA 8-bit ou Float32) la même correction optique Brown-Conrady + CA + Vignettage
 * (utilisé pour les tests de précision géométrique et les exports CPU).
 */
export function applyLensCorrectionRgba(srcRgba, width, height, uniforms) {
    if (!uniforms || !uniforms.active) {
        return new Uint8ClampedArray(srcRgba);
    }
    const out = new Uint8ClampedArray(width * height * 4);
    const cx = (width - 1) * 0.5;
    const cy = (height - 1) * 0.5;
    const normR = Math.hypot(cx, cy) || 1;
    const { k1 = 0, k2 = 0, vignetteGainStops = 0, caRed = 0, caBlue = 0 } = uniforms;

    const sampleChannelBilinear = (fx, fy, ch) => {
        const x = Math.max(0, Math.min(width - 1.001, fx));
        const y = Math.max(0, Math.min(height - 1.001, fy));
        const x0 = x | 0;
        const y0 = y | 0;
        const tx = x - x0;
        const ty = y - y0;
        const i00 = (y0 * width + x0) * 4 + ch;
        const i10 = i00 + 4;
        const i01 = i00 + width * 4;
        const i11 = i01 + 4;
        const top = srcRgba[i00] * (1 - tx) + srcRgba[i10] * tx;
        const bot = srcRgba[i01] * (1 - tx) + srcRgba[i11] * tx;
        return top * (1 - ty) + bot * ty;
    };

    // Zoom automatique léger pour éviter les coins noirs lorsque la correction étire les bords
    const cornerR2 = 1.0;
    const edgeFactor = 1 + k1 * cornerR2 + k2 * cornerR2 * cornerR2;
    const autoCropScale = edgeFactor > 1.0 ? 1.0 / edgeFactor : 1.0;

    for (let y = 0; y < height; y++) {
        const dy = (y - cy) * autoCropScale;
        for (let x = 0; x < width; x++) {
            const dx = (x - cx) * autoCropScale;
            const r2 = (dx * dx + dy * dy) / (normR * normR);
            const radial = 1 + k1 * r2 + k2 * r2 * r2;

            const gx = cx + dx * radial;
            const gy = cy + dy * radial;
            const rx = cx + dx * (radial + caRed * r2);
            const ry = cy + dy * (radial + caRed * r2);
            const bx = cx + dx * (radial + caBlue * r2);
            const by = cy + dy * (radial + caBlue * r2);

            const vigGain = vignetteGainStops !== 0 ? Math.pow(2, vignetteGainStops * r2 * 0.42) : 1.0;

            const idx = (y * width + x) * 4;
            out[idx] = Math.min(255, Math.max(0, Math.round(sampleChannelBilinear(rx, ry, 0) * vigGain)));
            out[idx + 1] = Math.min(255, Math.max(0, Math.round(sampleChannelBilinear(gx, gy, 1) * vigGain)));
            out[idx + 2] = Math.min(255, Math.max(0, Math.round(sampleChannelBilinear(bx, by, 2) * vigGain)));
            out[idx + 3] = srcRgba[idx + 3];
        }
    }
    return out;
}

/**
 * Dépaquette un buffer binaire `KR16` renvoyé par `develop_raw_sensor_rgba16f` côté Rust :
 * Retourne `{ width, height, asShotKelvin, asShotTint, headroomEv, sharpnessScore, afX, afY, bitDepth, sensorKind, f16Words }`.
 */
export function unpackKr16BinaryPacket(arrayBufferOrBytes) {
    const u8 = arrayBufferOrBytes instanceof Uint8Array
        ? arrayBufferOrBytes
        : new Uint8Array(arrayBufferOrBytes);
    if (u8.byteLength < 48 || u8[0] !== 0x4B || u8[1] !== 0x52 || u8[2] !== 0x31 || u8[3] !== 0x36) {
        throw new Error('Paquet binaire capteur RAW KR16 invalide');
    }
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const width = dv.getUint32(4, true);
    const height = dv.getUint32(8, true);
    const asShotKelvin = dv.getFloat32(12, true);
    const asShotTint = dv.getFloat32(16, true);
    const headroomEv = dv.getFloat32(20, true);
    const sharpnessScore = dv.getFloat32(24, true);
    const afX = dv.getFloat32(28, true);
    const afY = dv.getFloat32(32, true);
    const bitDepth = dv.getUint32(36, true);
    const sensorKindCode = dv.getUint32(40, true);
    const sensorKind = sensorKindCode === 2
        ? 'Fujifilm X-Trans 6x6'
        : sensorKindCode === 3
            ? 'Linear RAW / ProRAW'
            : sensorKindCode === 4
                ? 'Monochrome Sensor'
                : 'Bayer CFA';

    const expectedWords = width * height * 4;
    const payloadByteOffset = u8.byteOffset + 48;
    let f16Words;
    if (payloadByteOffset % 2 === 0) {
        f16Words = new Uint16Array(u8.buffer, payloadByteOffset, expectedWords);
    } else {
        const aligned = u8.slice(48, 48 + expectedWords * 2);
        f16Words = new Uint16Array(aligned.buffer, aligned.byteOffset, expectedWords);
    }

    return {
        width,
        height,
        asShotKelvin,
        asShotTint,
        headroomEv,
        sharpnessScore,
        afX,
        afY,
        bitDepth,
        sensorKind,
        f16Words,
    };
}

/**
 * Convertit un mot IEEE-754 Half-Float `u16` en `f32` JS (utile pour l'échantillonnage pipette / CPU fallback).
 */
export function f16BitsToF32(h) {
    const s = (h & 0x8000) >> 15;
    const e = (h & 0x7C00) >> 10;
    const f = h & 0x03FF;
    if (e === 0) {
        return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
    }
    if (e === 0x1F) {
        return f ? NaN : (s ? -Infinity : Infinity);
    }
    return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
}
