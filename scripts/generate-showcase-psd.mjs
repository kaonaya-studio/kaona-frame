// Génère un fichier .PSD (8BPS) multi-calques de démonstration
// avec masque de fusion (canal -2), calque de réglage (8BIM) et styles de calque (lrFX : Ombre, Lueur, Contour, Biseautage 3D)
// directement sur le Bureau de l'utilisateur : C:\Users\demo\Desktop\Kaona Studio Showcase.psd

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
    encodePsdDocument,
    decodePsdDocument,
    createDefaultLayerEffects,
} from '../src/studio/psd-codec.js';
import { compositeLayersCpu } from '../src/studio/layer-studio.js';

const width = 960;
const height = 640;

// 1. Calque Arrière-plan : Dégradé Obsidienne & Horizon Nuit Cinéma
const bgRgba = new Uint8Array(width * height * 4);
for (let y = 0; y < height; y++) {
    const ny = y / height;
    for (let x = 0; x < width; x++) {
        const nx = x / width;
        const idx = (y * width + x) * 4;
        const r = Math.round(12 + 26 * (1 - ny) + 18 * Math.sin(nx * Math.PI));
        const g = Math.round(15 + 32 * (1 - ny) + 14 * Math.cos(ny * Math.PI));
        const b = Math.round(24 + 54 * (1 - ny));
        bgRgba[idx] = Math.max(0, Math.min(255, r));
        bgRgba[idx + 1] = Math.max(0, Math.min(255, g));
        bgRgba[idx + 2] = Math.max(0, Math.min(255, b));
        bgRgba[idx + 3] = 255;
    }
}

// 2. Calque Aura Dorée Kaona (Mode Écran / Screen + Masque de fusion progressif canal -2)
const auraRgba = new Uint8Array(width * height * 4);
const auraMask = new Uint8Array(width * height);
const cx = width * 0.5;
const cy = height * 0.48;
for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const dx = (x - cx) / (width * 0.42);
        const dy = (y - cy) / (height * 0.42);
        const d = Math.sqrt(dx * dx + dy * dy);
        const glow = Math.max(0, 1 - d);
        auraRgba[idx] = Math.round(223 * glow + 30);
        auraRgba[idx + 1] = Math.round(188 * glow + 20);
        auraRgba[idx + 2] = Math.round(108 * glow);
        auraRgba[idx + 3] = Math.round(255 * Math.min(1, glow * 1.25));
        auraMask[y * width + x] = Math.round(255 * (glow ** 1.3));
    }
}

// 3. Calque Sujet Orbe Cristallin + Anneau Fine-Art avec Styles de Calque PSD (lrFX)
const orbRgba = new Uint8Array(width * height * 4);
for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);

        // Disque central + anneau orbital
        if (dist <= 135) {
            const t = dist / 135;
            const shade = Math.sqrt(Math.max(0, 1 - t * t));
            orbRgba[idx] = Math.round(65 + 175 * shade);
            orbRgba[idx + 1] = Math.round(115 + 125 * shade);
            orbRgba[idx + 2] = Math.round(165 + 85 * shade);
            orbRgba[idx + 3] = 255;
        } else if (Math.abs(dist - 185) <= 6) {
            orbRgba[idx] = 223;
            orbRgba[idx + 1] = 213;
            orbRgba[idx + 2] = 124;
            orbRgba[idx + 3] = 245;
        }
    }
}

const orbFx = createDefaultLayerEffects();
orbFx.dropShadow.enabled = true;
orbFx.dropShadow.color = '#000000';
orbFx.dropShadow.opacity = 0.72;
orbFx.dropShadow.distance = 14;
orbFx.dropShadow.blur = 28;
orbFx.outerGlow.enabled = true;
orbFx.outerGlow.color = '#dfd57c';
orbFx.outerGlow.opacity = 0.68;
orbFx.outerGlow.blur = 24;
orbFx.stroke.enabled = true;
orbFx.stroke.color = '#ffffff';
orbFx.stroke.size = 2;
orbFx.stroke.opacity = 0.85;
orbFx.bevelEmboss.enabled = true;
orbFx.bevelEmboss.depth = 6;
orbFx.bevelEmboss.highlightColor = '#ffffff';

const layers = [
    {
        name: 'Arrière-plan Nébuleuse Obsidienne',
        kind: 'raster',
        width,
        height,
        opacity: 1,
        visible: true,
        blendMode: 'source-over',
        rgba: bgRgba,
    },
    {
        name: 'Aura Dorée Kaona (Masque -2)',
        kind: 'raster',
        width,
        height,
        opacity: 0.88,
        visible: true,
        blendMode: 'screen',
        rgba: auraRgba,
        mask: auraMask,
        maskEnabled: true,
    },
    {
        name: 'Réglage Cinéma Chaud (8BIM)',
        kind: 'adjustment',
        width,
        height,
        opacity: 0.92,
        visible: true,
        blendMode: 'source-over',
        adjustment: {
            adjustmentType: 'exposure-contrast',
            exposure: 0.15,
            contrast: 18,
            saturation: 14,
            temperature: 12,
        },
    },
    {
        name: 'Orbe Cristallin Kaona (Styles fx)',
        kind: 'raster',
        width,
        height,
        opacity: 1,
        visible: true,
        blendMode: 'source-over',
        rgba: orbRgba,
        effects: orbFx,
    },
];

const compositeRgba = compositeLayersCpu({ width, height, layers });
const psdBytes = encodePsdDocument({ width, height, layers, compositeRgba });

// Vérification de décodage immédiat
const checkDecoded = decodePsdDocument(psdBytes);
const desktopPath = path.join(os.homedir(), 'Desktop', 'Kaona Studio Showcase.psd');
fs.writeFileSync(desktopPath, Buffer.from(psdBytes.buffer, psdBytes.byteOffset, psdBytes.byteLength));
console.log(`✓ Fichier .PSD généré sur le Bureau : ${desktopPath} (${(psdBytes.byteLength / 1024).toFixed(1)} Ko, ${checkDecoded.layers.length} calques)`);
