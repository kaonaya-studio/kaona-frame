// Kaona Frame — bibliothèque de looks film originaux.
//
// Chaque look est un réglage complet du moteur (stock, tirage, labo, halation, grain, diffusion,
// objectif) : il se charge dans les curseurs et reste modifiable. Noms et réglages sont des
// créations Kaona ; certains sont « dans l'esprit » de rendus connus (nuit tungstène sans
// anti-halo, diapositive saturée, bleach bypass…), sans reprendre aucun preset existant.

import { normalizeFilmSettings, defaultFilmSettings } from './film-model.js';

export const FILM_LOOK_CATEGORIES = Object.freeze([
    { id: 'cinema', fr: 'Cinéma', en: 'Cinema' },
    { id: 'photo', fr: 'Photo', en: 'Photo' },
    { id: 'nuit', fr: 'Nuit', en: 'Night' },
    { id: 'nb', fr: 'Noir et blanc', en: 'Black & white' },
    { id: 'vintage', fr: 'Ancien', en: 'Vintage' },
]);

export const FILM_LOOKS = Object.freeze([
    {
        id: 'quai-d-hiver', category: 'cinema', fr: 'Quai d’hiver', en: 'Winter Quay',
        noteFr: 'Négatif jour fin, tirage de projection, lumière froide et propre.',
        noteEn: 'Fine daylight negative, projection print, cold clean light.',
        film: { stock: 'lumen-50d', print: 'projection', temperature: -0.12, printerLights: { r: -1, g: 0, b: 2 }, grain: { amount: 0.8 } },
    },
    {
        id: 'grand-ecran', category: 'cinema', fr: 'Grand écran', en: 'Big Screen',
        noteFr: 'Le rendu « film » de base : 250D, copie de projection, brume légère.',
        noteEn: 'The baseline film look: 250D, projection print, light mist.',
        film: { stock: 'lumen-250d', print: 'projection', diffusion: { family: 'brume', strength: 0.125 } },
    },
    {
        id: 'ete-indien', category: 'cinema', fr: 'Été indien', en: 'Indian Summer',
        noteFr: 'Négatif surexposé d’un diaphragme puis tiré plus dense : couleurs riches, peaux dorées.',
        noteEn: 'Negative overexposed one stop and printed down: rich colour, golden skin.',
        film: { stock: 'lumen-250d', print: 'projection', exposure: 1, autoTime: true, temperature: 0.18, printerLights: { r: 2, g: 0, b: -2 }, halation: { amount: 1.3 } },
    },
    {
        id: 'argent-retenu', category: 'cinema', fr: 'Argent retenu', en: 'Silver Retained',
        noteFr: 'Tirage sans blanchiment : argent conservé, couleurs éteintes, contraste dur.',
        noteEn: 'Bleach-bypass print: retained silver, muted colour, hard contrast.',
        film: { stock: 'nocturne-200t', print: 'projection-dense', bleach: 0.6, saturation: 0.9, grain: { amount: 1.3 } },
    },
    {
        id: 'telecinema', category: 'cinema', fr: 'Télécinéma', en: 'Telecine',
        noteFr: 'Négatif scanné sans tirage : neutre, noirs bas, latitude maximale.',
        noteEn: 'Negative scanned without a print: neutral, low blacks, maximum latitude.',
        film: { stock: 'lumen-250d', printMix: 0, neutralize: 0.6 },
    },
    {
        id: 'neons-mouilles', category: 'nuit', fr: 'Néons mouillés', en: 'Wet Neon',
        noteFr: 'Tungstène sans anti-halo, halos rouges larges, grain vivant, brume noire.',
        noteEn: 'Tungsten without anti-halation, wide red halos, lively grain, black mist.',
        film: { stock: 'neon-800t', print: 'projection', halation: { amount: 1.2 }, diffusion: { family: 'brume-noire', strength: 0.25 }, grain: { amount: 1.2 } },
    },
    {
        id: 'dernier-metro', category: 'nuit', fr: 'Dernier métro', en: 'Last Train',
        noteFr: '500T poussé d’un diaphragme, ombres denses, grain marqué.',
        noteEn: '500T pushed one stop, dense shadows, strong grain.',
        film: { stock: 'nocturne-500t', print: 'projection-dense', push: 1, temperature: -0.1 },
    },
    {
        id: 'tungstene-bleu', category: 'nuit', fr: 'Tungstène bleu', en: 'Blue Tungsten',
        noteFr: 'Film tungstène en lumière du jour, sans filtre de conversion : nuit américaine.',
        noteEn: 'Tungsten film in daylight with no conversion filter: day-for-night.',
        film: { stock: 'nocturne-200t', print: 'projection-dense', correctBalance: false, exposure: -1.3, saturation: 0.85 },
    },
    {
        id: 'album-1979', category: 'photo', fr: 'Album 1979', en: 'Album 1979',
        noteFr: 'Négatif grand public sur papier lustré, chaud et saturé.',
        noteEn: 'Consumer negative on lustre paper, warm and saturated.',
        film: { stock: 'rue-200', print: 'papier-lustre', temperature: 0.1, grain: { amount: 1.2 }, lens: { profile: 'spherique-50', amount: 0.6 } },
    },
    {
        id: 'mariage-pastel', category: 'photo', fr: 'Mariage pastel', en: 'Pastel Wedding',
        noteFr: 'Portrait 400 surexposé, papier mat : peaux douces, blancs crémeux.',
        noteEn: 'Overexposed Portrait 400 on matte paper: soft skin, creamy whites.',
        film: { stock: 'portrait-400', print: 'papier-mat', exposure: 1, autoTime: true, diffusion: { family: 'satin', strength: 0.25 } },
    },
    {
        id: 'studio-jour', category: 'photo', fr: 'Studio jour', en: 'Daylight Studio',
        noteFr: 'Studio 160 sur papier lustré, neutre et précis.',
        noteEn: 'Studio 160 on lustre paper, neutral and precise.',
        film: { stock: 'studio-160', print: 'papier-lustre', neutralize: 0.3 },
    },
    {
        id: 'diapo-cote', category: 'photo', fr: 'Diapo de la côte', en: 'Coast Slide',
        noteFr: 'Inversible saturé : bleus profonds, contraste fort.',
        noteEn: 'Saturated reversal: deep blues, strong contrast.',
        film: { stock: 'vif-100r', exposure: -0.3 },
    },
    {
        id: 'diapo-hiver', category: 'photo', fr: 'Lumière d’hiver', en: 'Winter Light',
        noteFr: 'Inversible doux et chaud, verts tendres.',
        noteEn: 'Soft warm reversal, tender greens.',
        film: { stock: 'douce-200r', temperature: 0.05 },
    },
    {
        id: 'reportage', category: 'nb', fr: 'Reportage', en: 'Reportage',
        noteFr: 'Argent 400 sur baryté neutre, poussé d’un diaphragme.',
        noteEn: 'Argent 400 on neutral fibre, pushed one stop.',
        film: { stock: 'argent-400', print: 'baryte-neutre', push: 1 },
    },
    {
        id: 'portrait-selenium', category: 'nb', fr: 'Portrait sélénium', en: 'Selenium Portrait',
        noteFr: 'Argent 100 fin, virage sélénium, diffusion satin.',
        noteEn: 'Fine Argent 100, selenium toning, satin diffusion.',
        film: { stock: 'argent-100', print: 'selenium', diffusion: { family: 'satin', strength: 0.125 } },
    },
    {
        id: 'nuit-blanche', category: 'nb', fr: 'Nuit blanche', en: 'Sleepless Night',
        noteFr: 'Argent 3200 : grain énorme, papier chaud.',
        noteEn: 'Argent 3200: huge grain, warm paper.',
        film: { stock: 'argent-3200', print: 'baryte-chaud', grain: { amount: 1.1 } },
    },
    {
        id: 'cinema-muet', category: 'vintage', fr: 'Cinéma muet', en: 'Silent Picture',
        noteFr: 'Orthochromatique, 16 mm qui flotte, scintillement, poussières.',
        noteEn: 'Orthochromatic, weaving 16 mm, flicker, dust.',
        film: { stock: 'ortho-80', print: 'baryte-chaud', gauge: '16mm', weave: 1.2, flicker: 1.2, dust: 1, lens: { profile: 'spherique-50', amount: 1.2 } },
    },
    {
        id: 'super-huit', category: 'vintage', fr: 'Super huit', en: 'Super Eight',
        noteFr: 'Inversible en 8 mm : grain gros, gate weave, halation large, vignettage.',
        noteEn: 'Reversal on 8 mm: big grain, gate weave, wide halation, vignette.',
        film: { stock: 'douce-200r', gauge: '8mm', weave: 1, flicker: 0.8, dust: 0.6, halation: { amount: 1.4 }, lens: { profile: 'zoom-video-90', amount: 0.8 } },
    },
    {
        id: 'prisme-clip', category: 'vintage', fr: 'Clip prisme', en: 'Prism Clip',
        noteFr: 'Prisme devant l’objectif, néons, halation : l’esthétique clip.',
        noteEn: 'Prism in front of the lens, neon, halation: music-video aesthetic.',
        film: { stock: 'neon-800t', print: 'projection', glass: { shape: 'prisme', x: 0.62, y: 0.5, angle: 70, strength: 0.7, dispersion: 0.6, softness: 0.3, drift: 0.4 } },
    },
    {
        id: 'copie-d-archive', category: 'vintage', fr: 'Copie d’archive', en: 'Archive Print',
        noteFr: 'Copie 16 mm fatiguée : couloir et perforations visibles, rayures, cheveux, respiration, ombres chaudes.',
        noteEn: 'Tired 16 mm print: visible gate and perforations, scratches, hair, breathing, warm shadows.',
        film: {
            stock: 'rue-200', print: 'projection-douce', gauge: '16mm', weave: 1, flicker: 0.6, breath: 1.2, dust: 1.1, scratches: 1.2, hair: 0.8,
            develop: { color: -0.25 }, toning: { shadows: 0.35, highlights: 0.15 }, vignette: { amount: 0.6, size: 0.5, softness: 0.6 },
            overscan: { on: true, scale: 0.84, neighbours: true },
        },
    },
    {
        id: 'planche-contact', category: 'nb', fr: 'Planche contact', en: 'Contact Sheet',
        noteFr: 'Argent 400 sur baryté, bande 24×36 avec ses perforations et les vues voisines.',
        noteEn: 'Silver 400 on fibre paper, 24×36 strip with its perforations and neighbouring frames.',
        film: { stock: 'argent-400', print: 'baryte-neutre', gauge: '135', develop: { contrast: 0.2 }, overscan: { on: true, scale: 0.8, neighbours: true } },
    },
    {
        id: 'labo-energique', category: 'photo', fr: 'Labo énergique', en: 'Vigorous Lab',
        noteFr: 'Bain plus actif et colorants plus denses : contraste franc, couleurs pleines, coins plus sombres.',
        noteEn: 'More active developer and denser dyes: firm contrast, full colour, darker corners.',
        film: { stock: 'portrait-400', print: 'papier-lustre', develop: { contrast: 0.45, color: 0.4 }, vignette: { amount: 0.45, size: 0.6, softness: 0.55 } },
    },
    {
        id: 'virage-crepuscule', category: 'cinema', fr: 'Virage crépuscule', en: 'Dusk Toning',
        noteFr: 'Tirage viré : ombres froides, hautes lumières chaudes, bain doux.',
        noteEn: 'Toned print: cool shadows, warm highlights, soft developer.',
        film: { stock: 'lumen-250d', print: 'projection', develop: { contrast: -0.2 }, toning: { shadows: -0.55, mids: 0, highlights: 0.45 } },
    },
]);

export const getFilmLook = (id) => FILM_LOOKS.find((l) => l.id === id) || null;

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function deepMerge(base, over) {
    const out = { ...base };
    for (const [k, v] of Object.entries(over || {})) out[k] = isObj(v) && isObj(base[k]) ? deepMerge(base[k], v) : v;
    return out;
}

/** Réglages complets d'un look (activé), à charger dans les curseurs. */
export function filmSettingsForLook(id, overrides = {}) {
    const look = getFilmLook(id);
    const base = defaultFilmSettings();
    const merged = deepMerge(base, look ? look.film : {});
    return normalizeFilmSettings(deepMerge({ ...merged, enabled: true, look: look ? look.id : null }, overrides));
}

export { deepMerge as mergeFilmSettings };
