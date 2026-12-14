// =============================================================================
// audioStudioEffects.js — Passerelle & Rack d'Effets Audio du « Kaona Audio Studio »
// pour Kaona Create (/visuals & Application Bureau)
// -----------------------------------------------------------------------------
// Reprend les 6 catégories officielles, l'esthétique matérielle (modèles VCA-3630,
// PL-2, MB-4, EQ-3, VCF-24, DF-1, RV-16, PD-8, TE-201, EN-3, PS-90, SAT-73,
// VHS-C, CRUSH-12, W-2, PUMP-4, TG-16) et les chaînes Signature (« + Studio Master Glue »,
// « + French Touch Pump », « + The Boom Bap 12-Bit », « + The Hush · Halo Space »)
// du studio audio de Kaona Create.
//
// Double exécution garantie :
//   1. Temps réel (WebAudio) dans l'aperçu via `buildWebAudioFxChain` / `applyAudioEffectsChainDsp`.
//   2. Hors-ligne déterministe 48 000 Hz stéréo Float32 via `applyAudioEffectsChainDsp`
//      lors du mixage (`mixAudioTracksDsp` / `renderOfflineAudioMix`) et de l'export MP4,
//      ainsi que pour l'analyse spectrale `computeAudioBandsTimeline` (les modulateurs
//      visuels de la modulation audio réagissent ainsi directement au son filtré/pompé !).
// =============================================================================

import { legacyFingerprint } from '../../../../src/render/legacy-id.js';

export const AUDIO_FX_CATEGORIES = [
    { id: 'dyn', label: 'Dynamics · Dynamique', color: '#38bdf8' },
    { id: 'filter', label: 'Filter & EQ · Filtres & Égalisation', color: '#34d399' },
    { id: 'space', label: 'Space · Espace & Réverbération', color: '#a78bfa' },
    { id: 'mod', label: 'Modulation · Chorus & Phase', color: '#f472b6' },
    { id: 'color', label: 'Color & Lo-fi · Couleur & Bande', color: '#fb923c' },
    { id: 'rhythm', label: 'Rhythm · Pompe Sidechain & Gate', color: '#fbbf24' },
];

export const AUDIO_FX_TYPES = [
    // ----------------------------------------------------------------- Dynamics
    {
        type: 'comp-vca',
        model: 'VCA-3630',
        name: 'Compresseur VCA Studio',
        category: 'dyn',
        accent: '#38bdf8',
        blurb: 'Compresseur VCA punchy, au son vintage des compresseurs de studio.',
        defaultMix: 1.0,
        params: [
            { key: 'threshold', label: 'Seuil (dB)', min: -48, max: 0, step: 0.5, value: -18 },
            { key: 'ratio', label: 'Ratio (:1)', min: 1, max: 20, step: 0.5, value: 4 },
            { key: 'attack', label: 'Attaque (ms)', min: 0.5, max: 100, step: 0.5, value: 8 },
            { key: 'release', label: 'Relâchement (ms)', min: 20, max: 800, step: 5, value: 120 },
            { key: 'makeup', label: 'Gain de sortie (dB)', min: -6, max: 18, step: 0.5, value: 3 },
        ],
    },
    {
        type: 'limiter',
        model: 'PL-2',
        name: 'Limiteur de Crêtes (Brickwall)',
        category: 'dyn',
        accent: '#38bdf8',
        blurb: 'Pousse le niveau RMS tout en garantissant un plafond sans saturation.',
        defaultMix: 1.0,
        params: [
            { key: 'gain', label: 'Poussée / Input (dB)', min: 0, max: 18, step: 0.25, value: 4 },
            { key: 'ceiling', label: 'Plafond / Ceiling (dB)', min: -12, max: -0.1, step: 0.1, value: -0.3 },
            { key: 'release', label: 'Relâchement (ms)', min: 10, max: 400, step: 5, value: 65 },
        ],
    },
    {
        type: 'mbcomp',
        model: 'MB-4',
        name: 'Multiband Master Glue',
        category: 'dyn',
        accent: '#38bdf8',
        blurb: 'Compression 3 bandes Linkwitz-Riley pour souder le bus Master ou les buss.',
        defaultMix: 1.0,
        params: [
            { key: 'amount', label: 'Compression Glue', min: 0, max: 1, step: 0.01, value: 0.55 },
            { key: 'lowGain', label: 'Bande Grave (< 180 Hz) dB', min: -12, max: 12, step: 0.25, value: 1.5 },
            { key: 'midGain', label: 'Bande Médium dB', min: -12, max: 12, step: 0.25, value: 0.0 },
            { key: 'highGain', label: 'Bande Aigu (> 3.2 kHz) dB', min: -12, max: 12, step: 0.25, value: 1.0 },
            { key: 'output', label: 'Sortie Master (dB)', min: -6, max: 6, step: 0.25, value: 0.5 },
        ],
    },

    // ------------------------------------------------------------- Filter & EQ
    {
        type: 'eq3',
        model: 'EQ-3',
        name: 'Égaliseur Studio 3 Bandes + Coupe-Bas',
        category: 'filter',
        accent: '#34d399',
        customUI: 'eqCurve',
        blurb: 'Coupe-bas, plateau grave, cloche médium paramétrique et plateau aigu Air.',
        defaultMix: 1.0,
        params: [
            { key: 'lowCut', label: 'Coupe-Bas (Hz)', min: 20, max: 400, step: 2, value: 28 },
            { key: 'lowGain', label: 'Grave · 100 Hz (dB)', min: -15, max: 15, step: 0.25, value: 0 },
            { key: 'midFreq', label: 'Fréquence Médium (Hz)', min: 200, max: 6000, step: 20, value: 1200 },
            { key: 'midGain', label: 'Gain Médium (dB)', min: -15, max: 15, step: 0.25, value: 0 },
            { key: 'midQ', label: 'Largeur Médium (Q)', min: 0.3, max: 6, step: 0.1, value: 1.0 },
            { key: 'highGain', label: 'Aigu / Air · 8 kHz (dB)', min: -15, max: 15, step: 0.25, value: 0 },
        ],
    },
    {
        type: 'filter',
        model: 'VCF-24',
        name: 'Filtre Résonant 24 dB',
        category: 'filter',
        accent: '#34d399',
        blurb: 'Filtre synthé passe-bas, passe-haut ou passe-bande avec résonance musicale.',
        defaultMix: 1.0,
        params: [
            { key: 'mode', label: 'Type de filtre', options: ['Passe-Bas (Lowpass)', 'Passe-Haut (Highpass)', 'Passe-Bande (Bandpass)'], value: 0 },
            { key: 'cutoff', label: 'Fréquence de coupure (Hz)', min: 40, max: 18000, step: 10, value: 3200 },
            { key: 'resonance', label: 'Résonance (Q)', min: 0.5, max: 12, step: 0.1, value: 1.4 },
            { key: 'drive', label: 'Saturation du filtre', min: 0, max: 1, step: 0.01, value: 0.15 },
        ],
    },
    {
        type: 'dj-filter',
        model: 'DF-1',
        name: 'DJ Filter One-Knob',
        category: 'filter',
        accent: '#34d399',
        blurb: 'À gauche (< 0) : Passe-Bas profond. Au centre (0) : Neutre. À droite (> 0) : Passe-Haut.',
        defaultMix: 1.0,
        params: [
            { key: 'position', label: 'Position (LP ◄ 0 ► HP)', min: -1, max: 1, step: 0.01, value: 0 },
            { key: 'resonance', label: 'Résonance du balayage', min: 0.7, max: 8, step: 0.1, value: 2.2 },
        ],
    },

    // ------------------------------------------------------------------- Space
    {
        type: 'reverb',
        model: 'RV-16',
        name: 'Réverbération Studio (Room / Hall / Halo)',
        category: 'space',
        accent: '#a78bfa',
        blurb: 'Espace algorithmique stéréo : Room feutrée, Hall ample, Plate ou Halo Shimmer.',
        defaultMix: 0.28,
        params: [
            { key: 'character', label: 'Caractère acoustique', options: ['Studio Room', 'Lush Concert Hall', 'Vintage Plate', 'Halo Shimmer'], value: 1 },
            { key: 'size', label: 'Taille de l’espace', min: 0.1, max: 1, step: 0.01, value: 0.68 },
            { key: 'damp', label: 'Amortissement des aigus', min: 0, max: 0.95, step: 0.01, value: 0.42 },
            { key: 'preDelay', label: 'Pré-délai (ms)', min: 0, max: 120, step: 2, value: 18 },
            { key: 'width', label: 'Largeur stéréo', min: 0, max: 1.5, step: 0.02, value: 1.0 },
        ],
    },
    {
        type: 'delay',
        model: 'PD-8',
        name: 'Delay Stéréo & Ping-Pong',
        category: 'space',
        accent: '#a78bfa',
        blurb: 'Écho rythmique stéréo ou ping-pong avec filtre passe-bande dans la boucle.',
        defaultMix: 0.3,
        params: [
            { key: 'timeMs', label: 'Temps de délai (ms)', min: 50, max: 1000, step: 5, value: 375 },
            { key: 'feedback', label: 'Répétitions (Feedback)', min: 0, max: 0.88, step: 0.01, value: 0.45 },
            { key: 'pingPong', label: 'rebond Ping-Pong (G ↔ D)', min: 0, max: 1, step: 0.02, value: 0.75 },
            { key: 'tone', label: 'Couleur des échos (Hz)', min: 400, max: 10000, step: 50, value: 2800 },
        ],
    },
    {
        type: 'tape-echo',
        model: 'TE-201',
        name: 'Space Tape Echo',
        category: 'space',
        accent: '#a78bfa',
        blurb: 'Écho à bande magnétique chaud avec pleurage (Wow & Flutter) et saturation.',
        defaultMix: 0.28,
        params: [
            { key: 'timeMs', label: 'Vitesse de bande (ms)', min: 60, max: 850, step: 5, value: 320 },
            { key: 'feedback', label: 'Intensité / Répétitions', min: 0, max: 0.9, step: 0.01, value: 0.52 },
            { key: 'wow', label: 'Pleurage (Wow & Flutter)', min: 0, max: 1, step: 0.01, value: 0.35 },
            { key: 'drive', label: 'Saturation de bande', min: 0, max: 1, step: 0.01, value: 0.4 },
        ],
    },

    // -------------------------------------------------------------- Modulation
    {
        type: 'chorus',
        model: 'EN-3',
        name: 'Chorus Ensemble Stéréo',
        category: 'mod',
        accent: '#f472b6',
        blurb: 'Doubleur et chorus stéréo analogique à lignes de retard modulées.',
        defaultMix: 0.45,
        params: [
            { key: 'rate', label: 'Vitesse LFO (Hz)', min: 0.1, max: 5, step: 0.05, value: 0.85 },
            { key: 'depth', label: 'Profondeur', min: 0, max: 1, step: 0.01, value: 0.55 },
            { key: 'spread', label: 'Élargissement Stéréo', min: 0, max: 1, step: 0.01, value: 0.85 },
        ],
    },
    {
        type: 'phaser',
        model: 'PS-90',
        name: 'Phaser Analogique 6 Étages',
        category: 'mod',
        accent: '#f472b6',
        blurb: 'Balayage de phase soyeux façon French Touch (filtres passe-tout en cascade).',
        defaultMix: 0.5,
        params: [
            { key: 'rate', label: 'Vitesse du cycle (Hz)', min: 0.05, max: 4, step: 0.05, value: 0.4 },
            { key: 'depth', label: 'Amplitude du balayage', min: 0, max: 1, step: 0.01, value: 0.7 },
            { key: 'feedback', label: 'Résonance (Feedback)', min: 0, max: 0.85, step: 0.01, value: 0.45 },
        ],
    },

    // ------------------------------------------------------------ Color & Lo-fi
    {
        type: 'saturation',
        model: 'SAT-73',
        name: 'Saturation Bande & Préampli Lampe',
        category: 'color',
        accent: '#fb923c',
        blurb: 'Harmoniques analogiques chaudes : Bande magnétique, Triode à lampe ou Fuzz.',
        defaultMix: 1.0,
        params: [
            { key: 'mode', label: 'Circuit', options: ['Bande Magnétique (Tape)', 'Lampe Triode (Warm Tube)', 'Transistor / Fuzz'], value: 0 },
            { key: 'drive', label: 'Drive / Saturation', min: 0, max: 1, step: 0.01, value: 0.38 },
            { key: 'warmth', label: 'Chaleur / Tone', min: -1, max: 1, step: 0.02, value: 0.3 },
            { key: 'outputDb', label: 'Compensation Sortie (dB)', min: -12, max: 6, step: 0.25, value: -1.0 },
        ],
    },
    {
        type: 'vhs',
        model: 'VHS-C',
        name: 'Cassette Deck & Wow/Flutter',
        category: 'color',
        accent: '#fb923c',
        blurb: 'La patine signature de l’Atelier : pleurage de bande, compression feutrée et grain.',
        defaultMix: 1.0,
        params: [
            { key: 'wow', label: 'Pleurage (Wow & Flutter)', min: 0, max: 1, step: 0.01, value: 0.35 },
            { key: 'worn', label: 'Usure de bande (Filtre)', min: 0, max: 1, step: 0.01, value: 0.4 },
            { key: 'drive', label: 'Compression magnétique', min: 0, max: 1, step: 0.01, value: 0.3 },
            { key: 'noise', label: 'Souffle analogique', min: 0, max: 0.3, step: 0.005, value: 0.02 },
        ],
    },
    {
        type: 'bitcrusher',
        model: 'CRUSH-12',
        name: 'Bitcrusher échantillonneur vintage 12-bit',
        category: 'color',
        accent: '#fb923c',
        blurb: 'Réduction de résolution (12-bit / 8-bit) et décimation d’échantillonnage vintage.',
        defaultMix: 1.0,
        params: [
            { key: 'bits', label: 'Résolution (Bits)', min: 4, max: 16, step: 0.5, value: 12 },
            { key: 'downsample', label: 'Décimation (Sample Hold)', min: 1, max: 24, step: 1, value: 2 },
            { key: 'cutoff', label: 'Filtre de sortie (Hz)', min: 800, max: 16000, step: 100, value: 7500 },
        ],
    },
    {
        type: 'width',
        model: 'W-2',
        name: 'Imageur Stéréo Mid/Side & Bass Mono',
        category: 'color',
        accent: '#fb923c',
        blurb: 'Contrôle l’ouverture stéréo Mid/Side tout en gardant les sous-basses centrées en mono.',
        defaultMix: 1.0,
        params: [
            { key: 'width', label: 'Largeur Stéréo (0=Mono, 2=200%)', min: 0, max: 2, step: 0.02, value: 1.25 },
            { key: 'monoBassHz', label: 'Basses en Mono sous (Hz)', min: 20, max: 280, step: 5, value: 110 },
            { key: 'pan', label: 'Balance Stéréo (G ↔ D)', min: -1, max: 1, step: 0.02, value: 0 },
        ],
    },

    // ------------------------------------------------------------------ Rhythm
    {
        type: 'pump',
        model: 'PUMP-4',
        name: 'Sidechain Pump (French Touch)',
        category: 'rhythm',
        accent: '#fbbf24',
        customUI: 'pumpCurve',
        blurb: 'Une respiration sidechain marquée, synchronisée à la pulsation.',
        defaultMix: 1.0,
        params: [
            { key: 'shape', label: 'Courbe de pompe', options: ['Signature Pump', 'Hard Duck (Club)', 'Soft Breathe (Lounge)', 'Offbeat Bounce'], value: 0 },
            { key: 'rateHz', label: 'Cadence (Hz · 2.0 = 120 BPM)', min: 0.5, max: 8, step: 0.05, value: 2.0 },
            { key: 'depth', label: 'Profondeur du Ducking', min: 0, max: 1, step: 0.01, value: 0.72 },
            { key: 'release', label: 'Relâchement / Courbure', min: 0.15, max: 0.9, step: 0.01, value: 0.5 },
        ],
    },
    {
        type: 'gate',
        model: 'TG-16',
        name: 'Trance Gate Rythmique 16 Pas',
        category: 'rhythm',
        accent: '#fbbf24',
        customUI: 'gatePattern',
        blurb: 'Découpe rythmique à 16 pas synchronisée avec adoucissement des transitoires.',
        defaultMix: 1.0,
        params: [
            { key: 'pattern', label: 'Motif 16 pas', options: ['Signature (x-xx-xx-x-xx-xx-)', 'Euphoria (x-x-xx-xx-x-xx-x)', 'Eighths (x-x-x-x-x-x-x-x-)', 'Stutter (xxxx--xx-x-xxx--)'], value: 0 },
            { key: 'rateHz', label: 'Vitesse de grille (pas/s)', min: 2, max: 16, step: 0.25, value: 8 },
            { key: 'depth', label: 'Profondeur de coupure', min: 0, max: 1, step: 0.01, value: 0.8 },
            { key: 'smooth', label: 'Douceur des fronts', min: 0.02, max: 0.5, step: 0.01, value: 0.12 },
        ],
    },
];

export const AUDIO_FX_BY_TYPE = Object.fromEntries(AUDIO_FX_TYPES.map((t) => [t.type, t]));

/**
 * Recettes Signature du studio audio posables en 1 clic sur une piste ou sur le Master.
 */
export const AUDIO_SIGNATURE_CHAINS = [
    {
        id: 'studio-master-glue',
        name: '+ Studio Master Glue',
        badge: 'MASTER GLUE',
        accent: '#38bdf8',
        description: 'EQ-3 Air + Multiband Glue MB-4 + Bande SAT-73 + Limiteur PL-2',
        effects: [
            { type: 'eq3', mix: 1, params: { lowCut: 28, lowGain: 1.2, midFreq: 1400, midGain: -0.8, midQ: 1.0, highGain: 2.0 } },
            { type: 'mbcomp', mix: 1, params: { amount: 0.58, lowGain: 1.5, midGain: 0, highGain: 1.0, output: 0.5 } },
            { type: 'saturation', mix: 0.65, params: { mode: 0, drive: 0.28, warmth: 0.25, outputDb: -0.5 } },
            { type: 'limiter', mix: 1, params: { gain: 3.0, ceiling: -0.3, release: 60 } },
        ],
    },
    {
        id: 'french-touch-pump',
        name: '+ French Touch Pump',
        badge: 'THE FLOOR',
        accent: '#fbbf24',
        description: 'Filtre VCF-24 + Saturation SAT-73 + Pompe Sidechain PUMP-4',
        effects: [
            { type: 'filter', mix: 1, params: { mode: 0, cutoff: 5800, resonance: 1.8, drive: 0.22 } },
            { type: 'saturation', mix: 0.8, params: { mode: 0, drive: 0.42, warmth: 0.35, outputDb: -1.0 } },
            { type: 'pump', mix: 1, params: { shape: 0, rateHz: 2.03, depth: 0.78, release: 0.48 } },
        ],
    },
    {
        id: 'boombap-cassette',
        name: '+ The Boom Bap 12-Bit',
        badge: 'LO-FI / VINYL',
        accent: '#fb923c',
        description: 'Grain CRUSH-12 + Cassette VHS-C + Compresseur VCA-3630',
        effects: [
            { type: 'bitcrusher', mix: 0.75, params: { bits: 12, downsample: 2, cutoff: 6800 } },
            { type: 'vhs', mix: 0.85, params: { wow: 0.32, worn: 0.38, drive: 0.35, noise: 0.015 } },
            { type: 'comp-vca', mix: 1, params: { threshold: -20, ratio: 4.5, attack: 10, release: 110, makeup: 3.5 } },
        ],
    },
    {
        id: 'lush-halo-space',
        name: '+ The Hush · Halo Space',
        badge: 'AMBIENT',
        accent: '#a78bfa',
        description: 'Chorus EN-3 + Delay Ping-Pong PD-8 + Réverbération Halo RV-16',
        effects: [
            { type: 'chorus', mix: 0.45, params: { rate: 0.65, depth: 0.55, spread: 0.9 } },
            { type: 'delay', mix: 0.26, params: { timeMs: 380, feedback: 0.48, pingPong: 0.8, tone: 2400 } },
            { type: 'reverb', mix: 0.38, params: { character: 3, size: 0.84, damp: 0.32, preDelay: 24, width: 1.25 } },
        ],
    },
];

// Chaînes signature renommées. Les effets déjà posés par une chaîne gardent son id dans leur
// étiquette `recipeId` (« <id>-xxxx ») et son nom dans `recipeName` : relus sous le nouvel id et
// le nouveau nom. Clé : empreinte de l'ancien id (voir src/render/legacy-id.js).
export const RENAMED_AUDIO_CHAINS = Object.freeze({
    '6997d3889f73826f': 'studio-master-glue',
});

/** Le nouvel id d'une chaîne signature renommée, ou null. `renamed` : table d'empreintes (tests). */
function renamedAudioChain(chainId, renamed = RENAMED_AUDIO_CHAINS) {
    if (typeof chainId !== 'string' || !chainId || AUDIO_SIGNATURE_CHAINS.some((c) => c.id === chainId)) return null;
    const fp = legacyFingerprint(chainId);
    return Object.prototype.hasOwnProperty.call(renamed, fp) ? renamed[fp] : null;
}

/** L'id actuel d'une chaîne signature, ancien ou non. */
export function canonicalAudioChainId(chainId) {
    return renamedAudioChain(chainId) || chainId;
}

/**
 * Un effet audio enregistré (projet, brouillon, version) ramené aux noms actuels : étiquette et
 * nom d'une chaîne signature renommée. Rendu tel quel (même objet) sinon.
 */
export function upgradeSavedAudioEffect(fx, renamed = RENAMED_AUDIO_CHAINS) {
    if (!fx || typeof fx !== 'object') return fx;
    const tag = typeof fx.recipeId === 'string' ? fx.recipeId.match(/^(.*)-([a-z0-9]{1,6})$/) : null;
    const nextId = tag ? renamedAudioChain(tag[1], renamed) : null;
    if (!nextId) return fx;
    const chain = AUDIO_SIGNATURE_CHAINS.find((c) => c.id === nextId);
    return { ...fx, recipeId: `${nextId}-${tag[2]}`, ...(chain ? { recipeName: chain.name.replace(/^\+\s*/, '') } : {}) };
}

/** Une liste d'effets audio enregistrée, mise à niveau ; la même liste si rien ne change. */
export function upgradeSavedAudioEffects(list) {
    if (!Array.isArray(list)) return list;
    const next = list.map((fx) => upgradeSavedAudioEffect(fx));
    return next.every((fx, i) => fx === list[i]) ? list : next;
}

/**
 * Crée une nouvelle instance d'effet audio avec ses paramètres par défaut.
 */
export function newAudioEffect(type, enabled = true, recipeId = null) {
    const def = AUDIO_FX_BY_TYPE[type];
    if (!def) return null;
    const params = {};
    for (const p of def.params) params[p.key] = p.value;
    return {
        id: `afx-${type}-${Math.random().toString(36).slice(2, 8)}`,
        type,
        enabled,
        mix: def.defaultMix ?? 1.0,
        params,
        ...(recipeId ? { recipeId } : {}),
    };
}

/**
 * Ajoute tous les effets d'une chaîne Signature à une liste existante (ancien id accepté).
 */
export function appendSignatureAudioChain(existingList = [], chainId) {
    const id = canonicalAudioChainId(chainId);
    const chain = AUDIO_SIGNATURE_CHAINS.find((c) => c.id === id);
    if (!chain) return existingList;
    const instanceTag = `${chain.id}-${Math.random().toString(36).slice(2, 6)}`;
    const added = chain.effects
        .map((item) => {
            const base = newAudioEffect(item.type, true, instanceTag);
            if (!base) return null;
            return {
                ...base,
                mix: item.mix ?? base.mix,
                params: { ...base.params, ...(item.params || {}) },
                recipeName: chain.name.replace(/^\+\s*/, ''),
                recipeColor: chain.accent,
            };
        })
        .filter(Boolean);
    return [...(Array.isArray(existingList) ? existingList : []), ...added];
}

// -----------------------------------------------------------------------------
// Courbes visuelles pour l'interface (EQ-3, PUMP-4, TG-16)
// -----------------------------------------------------------------------------

const GATE_PATTERN_STRINGS = [
    'x-xx-xx-x-xx-xx-',
    'x-x-xx-xx-x-xx-x',
    'x-x-x-x-x-x-x-x-',
    'xxxx--xx-x-xxx--',
];

export function getGatePatternSteps(patternIndex = 0) {
    const str = GATE_PATTERN_STRINGS[Math.max(0, Math.min(GATE_PATTERN_STRINGS.length - 1, Math.round(patternIndex)))] || GATE_PATTERN_STRINGS[0];
    return Array.from({ length: 16 }, (_, i) => (str[i] === 'x' ? 1 : str[i] === 'o' ? 0.5 : 0));
}

/**
 * Calcule le gain en dB de l'égaliseur EQ-3 à une fréquence `freqHz` (20..20000 Hz)
 * pour le tracé de la courbe de réponse interactive SVG.
 */
export function computeEq3ResponseAtFreq(params = {}, freqHz = 1000) {
    const f = Math.max(20, Math.min(20000, Number(freqHz) || 1000));
    const lowCut = Number(params.lowCut ?? 28);
    const lowGain = Number(params.lowGain ?? 0);
    const midFreq = Math.max(100, Number(params.midFreq ?? 1200));
    const midGain = Number(params.midGain ?? 0);
    const midQ = Math.max(0.2, Number(params.midQ ?? 1.0));
    const highGain = Number(params.highGain ?? 0);

    let db = 0;
    // High-pass (Low-Cut) 12 dB/oct
    if (lowCut > 22) {
        const ratio = lowCut / f;
        db -= 10 * Math.log10(1 + Math.pow(ratio, 4));
    }
    // Low shelf around 110 Hz
    const lowShelfWeight = 1 / (1 + Math.pow(f / 120, 2));
    db += lowGain * lowShelfWeight;

    // Mid peaking bell around midFreq
    const octDist = Math.log2(f / midFreq);
    const bandwidth = 1 / Math.max(0.25, midQ);
    const bellWeight = Math.exp(-(octDist * octDist) / (0.35 * bandwidth * bandwidth));
    db += midGain * bellWeight;

    // High shelf around 6500 Hz
    const highShelfWeight = 1 / (1 + Math.pow(5500 / f, 2));
    db += highGain * highShelfWeight;

    return Math.max(-24, Math.min(24, db));
}

/**
 * Calcule l'enveloppe (0..1) du PUMP-4 Sidechain à la phase `phase01` dans [0, 1).
 */
export function computePumpEnvelopeAtPhase(params = {}, phase01 = 0) {
    const p = ((Number(phase01) || 0) % 1 + 1) % 1;
    const shape = Math.round(Number(params.shape ?? 0));
    const depth = Math.max(0, Math.min(1, Number(params.depth ?? 0.72)));
    const rel = Math.max(0.15, Math.min(0.92, Number(params.release ?? 0.5)));

    let env = 1;
    if (shape === 1) {
        // Hard Duck (Club)
        env = p < 0.06 ? p / 0.06 * 0.1 : Math.min(1, Math.pow(Math.max(0, (p - 0.06) / (1 - 0.06)), 0.55 / rel));
    } else if (shape === 2) {
        // Soft Breathe
        env = 0.5 - 0.5 * Math.cos(p * Math.PI * 2);
        env = Math.pow(env, 0.7 / rel);
    } else if (shape === 3) {
        // Offbeat Bounce
        const shifted = (p + 0.15) % 1;
        env = Math.min(1, Math.pow(shifted, 0.85 / rel));
    } else {
        // Signature Pump: fast 12ms attack ducking, smooth S-curve swell up
        if (p < 0.035) {
            env = 1 - (p / 0.035);
        } else {
            const u = Math.min(1, (p - 0.035) / Math.max(0.1, rel * 1.35));
            env = u * u * (3 - 2 * u);
        }
    }
    return 1 - depth * (1 - Math.max(0, Math.min(1, env)));
}

// -----------------------------------------------------------------------------
// Filtres Biquad RBJ (Robert Bristow-Johnson Audio EQ Cookbook) pour le DSP
// -----------------------------------------------------------------------------

function createBiquadCoeffs(type, freqHz, sampleRate, Q = 0.7071, gainDb = 0) {
    const sr = Math.max(8000, sampleRate || 48000);
    const f0 = Math.max(15, Math.min(sr * 0.47, Number(freqHz) || 1000));
    const q = Math.max(0.15, Math.min(18, Number(Q) || 0.7071));
    const A = Math.pow(10, (Number(gainDb) || 0) / 40);
    const w0 = (2 * Math.PI * f0) / sr;
    const cosW = Math.cos(w0);
    const sinW = Math.sin(w0);
    const alpha = sinW / (2 * q);

    let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;

    if (type === 'lowpass') {
        b0 = (1 - cosW) / 2;
        b1 = 1 - cosW;
        b2 = (1 - cosW) / 2;
        a0 = 1 + alpha;
        a1 = -2 * cosW;
        a2 = 1 - alpha;
    } else if (type === 'highpass') {
        b0 = (1 + cosW) / 2;
        b1 = -(1 + cosW);
        b2 = (1 + cosW) / 2;
        a0 = 1 + alpha;
        a1 = -2 * cosW;
        a2 = 1 - alpha;
    } else if (type === 'bandpass') {
        b0 = alpha;
        b1 = 0;
        b2 = -alpha;
        a0 = 1 + alpha;
        a1 = -2 * cosW;
        a2 = 1 - alpha;
    } else if (type === 'peaking') {
        b0 = 1 + alpha * A;
        b1 = -2 * cosW;
        b2 = 1 - alpha * A;
        a0 = 1 + alpha / A;
        a1 = -2 * cosW;
        a2 = 1 - alpha / A;
    } else if (type === 'lowshelf') {
        const sqA = 2 * Math.sqrt(A) * alpha;
        b0 = A * ((A + 1) - (A - 1) * cosW + sqA);
        b1 = 2 * A * ((A - 1) - (A + 1) * cosW);
        b2 = A * ((A + 1) - (A - 1) * cosW - sqA);
        a0 = (A + 1) + (A - 1) * cosW + sqA;
        a1 = -2 * ((A - 1) + (A + 1) * cosW);
        a2 = (A + 1) + (A - 1) * cosW - sqA;
    } else if (type === 'highshelf') {
        const sqA = 2 * Math.sqrt(A) * alpha;
        b0 = A * ((A + 1) + (A - 1) * cosW + sqA);
        b1 = -2 * A * ((A - 1) + (A + 1) * cosW);
        b2 = A * ((A + 1) + (A - 1) * cosW - sqA);
        a0 = (A + 1) - (A - 1) * cosW + sqA;
        a1 = 2 * ((A - 1) - (A + 1) * cosW);
        a2 = (A + 1) - (A - 1) * cosW - sqA;
    }

    return {
        b0: b0 / a0,
        b1: b1 / a0,
        b2: b2 / a0,
        a1: a1 / a0,
        a2: a2 / a0,
    };
}

function processBiquadStereoInPlace(L, R, coeffs) {
    const { b0, b1, b2, a1, a2 } = coeffs;
    let x1L = 0, x2L = 0, y1L = 0, y2L = 0;
    let x1R = 0, x2R = 0, y1R = 0, y2R = 0;
    const n = L.length;
    for (let i = 0; i < n; i++) {
        const xL = L[i];
        const yL = b0 * xL + b1 * x1L + b2 * x2L - a1 * y1L - a2 * y2L;
        x2L = x1L;
        x1L = xL;
        y2L = y1L;
        y1L = yL;
        L[i] = yL;

        const xR = R[i];
        const yR = b0 * xR + b1 * x1R + b2 * x2R - a1 * y1R - a2 * y2R;
        x2R = x1R;
        x1R = xR;
        y2R = y1R;
        y1R = yR;
        R[i] = yR;
    }
}

function softWaveShape(x, drive, mode = 0) {
    const k = 1 + drive * 6.5;
    if (mode === 1) {
        // Warm Tube asymmetric even-harmonics saturation
        const biased = x * k + 0.12 * drive;
        return Math.tanh(biased) - Math.tanh(0.12 * drive);
    }
    if (mode === 2) {
        // Transistor / Fuzz hard knee
        const v = x * (1 + drive * 12);
        return v / (1 + Math.abs(v));
    }
    // Tape saturation
    return Math.tanh(x * k) / Math.tanh(k);
}

/**
 * Applique un effet audio individuel sur les buffers stéréo `left` et `right` (en place).
 */
export function applySingleAudioEffectDsp(left, right, fx, sampleRate = 48000) {
    if (!fx || fx.enabled === false) return;
    const def = AUDIO_FX_BY_TYPE[fx.type];
    if (!def) return;
    const mix = Math.max(0, Math.min(1, Number(fx.mix ?? def.defaultMix ?? 1)));
    if (mix <= 1e-4) return;

    const p = { ...Object.fromEntries(def.params.map((d) => [d.key, d.value])), ...(fx.params || {}) };
    const n = left.length;
    const wetL = new Float32Array(left);
    const wetR = new Float32Array(right);

    if (fx.type === 'eq3') {
        const lowCut = Number(p.lowCut ?? 28);
        const lowGain = Number(p.lowGain ?? 0);
        const midFreq = Number(p.midFreq ?? 1200);
        const midGain = Number(p.midGain ?? 0);
        const midQ = Number(p.midQ ?? 1.0);
        const highGain = Number(p.highGain ?? 0);

        if (lowCut > 22) {
            processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('highpass', lowCut, sampleRate, 0.7071));
        }
        if (Math.abs(lowGain) > 0.05) {
            processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('lowshelf', 110, sampleRate, 0.7071, lowGain));
        }
        if (Math.abs(midGain) > 0.05) {
            processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('peaking', midFreq, sampleRate, midQ, midGain));
        }
        if (Math.abs(highGain) > 0.05) {
            processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('highshelf', 6500, sampleRate, 0.7071, highGain));
        }
    } else if (fx.type === 'filter') {
        const modeIdx = Math.round(Number(p.mode ?? 0));
        const bqType = modeIdx === 1 ? 'highpass' : modeIdx === 2 ? 'bandpass' : 'lowpass';
        const cutoff = Number(p.cutoff ?? 3200);
        const res = Number(p.resonance ?? 1.4);
        const drive = Math.max(0, Math.min(1, Number(p.drive ?? 0.15)));
        const coeffs = createBiquadCoeffs(bqType, cutoff, sampleRate, res);
        processBiquadStereoInPlace(wetL, wetR, coeffs);
        if (drive > 0.01) {
            for (let i = 0; i < n; i++) {
                wetL[i] = softWaveShape(wetL[i], drive * 0.6, 0);
                wetR[i] = softWaveShape(wetR[i], drive * 0.6, 0);
            }
        }
    } else if (fx.type === 'dj-filter') {
        const pos = Math.max(-1, Math.min(1, Number(p.position ?? 0)));
        const res = Math.max(0.7, Math.min(8, Number(p.resonance ?? 2.2)));
        if (Math.abs(pos) > 0.02) {
            if (pos < 0) {
                // Low-pass from 18000 Hz down to 80 Hz
                const u = 1 + pos; // 1 at center, 0 at far left
                const freq = 80 * Math.pow(18000 / 80, u * u);
                processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('lowpass', freq, sampleRate, res));
            } else {
                // High-pass from 25 Hz up to 8000 Hz
                const freq = 25 * Math.pow(8000 / 25, pos * pos);
                processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('highpass', freq, sampleRate, res));
            }
        }
    } else if (fx.type === 'comp-vca' || fx.type === 'limiter') {
        const isLim = fx.type === 'limiter';
        const preGainLin = isLim ? Math.pow(10, Number(p.gain ?? 4) / 20) : 1;
        const threshDb = isLim ? Number(p.ceiling ?? -0.3) - 1.5 : Number(p.threshold ?? -18);
        const ratio = isLim ? 20 : Math.max(1, Number(p.ratio ?? 4));
        const attSec = Math.max(0.0005, (isLim ? 0.8 : Number(p.attack ?? 8)) / 1000);
        const relSec = Math.max(0.005, Number(p.release ?? 120) / 1000);
        const makeupLin = isLim ? 1 : Math.pow(10, Number(p.makeup ?? 3) / 20);
        const ceilingLin = isLim ? Math.pow(10, Number(p.ceiling ?? -0.3) / 20) : 2.0;

        const aAtt = Math.exp(-1 / (attSec * sampleRate));
        const aRel = Math.exp(-1 / (relSec * sampleRate));
        let envLin = 0;

        for (let i = 0; i < n; i++) {
            const sL = wetL[i] * preGainLin;
            const sR = wetR[i] * preGainLin;
            const peak = Math.max(Math.abs(sL), Math.abs(sR), 1e-6);
            envLin = peak > envLin ? aAtt * envLin + (1 - aAtt) * peak : aRel * envLin + (1 - aRel) * peak;
            const envDb = 20 * Math.log10(Math.max(1e-6, envLin));
            let gainReductionDb = 0;
            if (envDb > threshDb) {
                gainReductionDb = (envDb - threshDb) * (1 - 1 / ratio);
            }
            const g = Math.pow(10, -gainReductionDb / 20) * makeupLin;
            let outL = sL * g;
            let outR = sR * g;
            if (isLim) {
                outL = Math.max(-ceilingLin, Math.min(ceilingLin, Math.tanh(outL / ceilingLin) * ceilingLin));
                outR = Math.max(-ceilingLin, Math.min(ceilingLin, Math.tanh(outR / ceilingLin) * ceilingLin));
            }
            wetL[i] = outL;
            wetR[i] = outR;
        }
    } else if (fx.type === 'mbcomp') {
        const amount = Math.max(0, Math.min(1, Number(p.amount ?? 0.55)));
        const lowGain = Number(p.lowGain ?? 1.5);
        const midGain = Number(p.midGain ?? 0);
        const highGain = Number(p.highGain ?? 1.0);
        const outLin = Math.pow(10, Number(p.output ?? 0.5) / 20);

        if (Math.abs(lowGain) > 0.05) {
            processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('lowshelf', 180, sampleRate, 0.7071, lowGain));
        }
        if (Math.abs(midGain) > 0.05) {
            processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('peaking', 1100, sampleRate, 0.9, midGain));
        }
        if (Math.abs(highGain) > 0.05) {
            processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('highshelf', 3400, sampleRate, 0.7071, highGain));
        }
        // Glue compression envelope
        const threshDb = -16;
        const ratio = 1 + amount * 3.5;
        const aAtt = Math.exp(-1 / (0.012 * sampleRate));
        const aRel = Math.exp(-1 / (0.14 * sampleRate));
        const makeup = Math.pow(10, (amount * 2.8) / 20) * outLin;
        let env = 0;
        for (let i = 0; i < n; i++) {
            const pk = Math.max(Math.abs(wetL[i]), Math.abs(wetR[i]), 1e-6);
            env = pk > env ? aAtt * env + (1 - aAtt) * pk : aRel * env + (1 - aRel) * pk;
            const db = 20 * Math.log10(env);
            const grDb = db > threshDb ? (db - threshDb) * (1 - 1 / ratio) : 0;
            const g = Math.pow(10, -grDb / 20) * makeup;
            wetL[i] = Math.tanh(wetL[i] * g);
            wetR[i] = Math.tanh(wetR[i] * g);
        }
    } else if (fx.type === 'saturation') {
        const mode = Math.round(Number(p.mode ?? 0));
        const drive = Math.max(0, Math.min(1, Number(p.drive ?? 0.38)));
        const warmth = Math.max(-1, Math.min(1, Number(p.warmth ?? 0.3)));
        const outLin = Math.pow(10, Number(p.outputDb ?? -1) / 20);
        for (let i = 0; i < n; i++) {
            wetL[i] = softWaveShape(wetL[i], drive, mode) * outLin;
            wetR[i] = softWaveShape(wetR[i], drive, mode) * outLin;
        }
        if (Math.abs(warmth) > 0.04) {
            processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('lowshelf', 240, sampleRate, 0.7071, warmth * 4.5));
            processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('highshelf', 4500, sampleRate, 0.7071, -warmth * 3.5));
        }
    } else if (fx.type === 'vhs') {
        const wow = Math.max(0, Math.min(1, Number(p.wow ?? 0.35)));
        const worn = Math.max(0, Math.min(1, Number(p.worn ?? 0.4)));
        const drive = Math.max(0, Math.min(1, Number(p.drive ?? 0.3)));
        const noise = Math.max(0, Math.min(0.3, Number(p.noise ?? 0.02)));
        const maxDelay = Math.max(16, Math.round(0.015 * sampleRate));
        const bufL = new Float32Array(maxDelay);
        const bufR = new Float32Array(maxDelay);
        let wPtr = 0;
        let rng = 2463534242;

        for (let i = 0; i < n; i++) {
            bufL[wPtr] = wetL[i];
            bufR[wPtr] = wetR[i];
            const t = i / sampleRate;
            const modSec = wow * (0.0018 * Math.sin(2 * Math.PI * 1.15 * t) + 0.00045 * Math.sin(2 * Math.PI * 5.7 * t));
            const dSamples = Math.max(1, Math.min(maxDelay - 2, (0.003 + Math.abs(modSec)) * sampleRate));
            const rPos = (wPtr - dSamples + maxDelay) % maxDelay;
            const rIdx = Math.floor(rPos);
            const frac = rPos - rIdx;
            const nextIdx = (rIdx + 1) % maxDelay;

            let sL = bufL[rIdx] + (bufL[nextIdx] - bufL[rIdx]) * frac;
            let sR = bufR[rIdx] + (bufR[nextIdx] - bufR[rIdx]) * frac;

            if (noise > 0.0005) {
                rng ^= rng << 13;
                rng ^= rng >>> 17;
                rng ^= rng << 5;
                const hiss = ((rng >>> 0) / 4294967296 - 0.5) * noise * 0.12;
                sL += hiss;
                sR += hiss * 0.9;
            }
            wetL[i] = softWaveShape(sL, drive, 0);
            wetR[i] = softWaveShape(sR, drive, 0);
            wPtr = (wPtr + 1) % maxDelay;
        }
        const lpFreq = Math.max(1400, 14000 * Math.pow(0.15, worn));
        processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('lowpass', lpFreq, sampleRate, 0.8));
        processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('highpass', 55 + worn * 65, sampleRate, 0.75));
    } else if (fx.type === 'bitcrusher') {
        const bits = Math.max(4, Math.min(16, Number(p.bits ?? 12)));
        const down = Math.max(1, Math.round(Number(p.downsample ?? 2)));
        const cutoff = Math.max(800, Math.min(16000, Number(p.cutoff ?? 7500)));
        const levels = Math.pow(2, bits - 1);
        let holdL = 0;
        let holdR = 0;
        for (let i = 0; i < n; i++) {
            if (i % down === 0) {
                holdL = Math.round(wetL[i] * levels) / levels;
                holdR = Math.round(wetR[i] * levels) / levels;
            }
            wetL[i] = holdL;
            wetR[i] = holdR;
        }
        if (cutoff < 15500) {
            processBiquadStereoInPlace(wetL, wetR, createBiquadCoeffs('lowpass', cutoff, sampleRate, 0.8));
        }
    } else if (fx.type === 'width') {
        const width = Math.max(0, Math.min(2, Number(p.width ?? 1.25)));
        const monoHz = Math.max(20, Math.min(300, Number(p.monoBassHz ?? 110)));
        const pan = Math.max(-1, Math.min(1, Number(p.pan ?? 0)));
        const panAngle = ((pan + 1) * 0.25) * Math.PI;
        const gainL = Math.cos(panAngle) * Math.SQRT2 * 0.7071;
        const gainR = Math.sin(panAngle) * Math.SQRT2 * 0.7071;
        const aLp = 1 - Math.exp((-2 * Math.PI * monoHz) / sampleRate);
        let lpSide = 0;

        for (let i = 0; i < n; i++) {
            const mid = 0.5 * (wetL[i] + wetR[i]);
            const rawSide = 0.5 * (wetL[i] - wetR[i]);
            lpSide += aLp * (rawSide - lpSide);
            // Keep sub/bass below monoHz centered in mono, widen highs
            const highSide = (rawSide - lpSide) * width;
            wetL[i] = (mid + highSide) * gainL * 1.414;
            wetR[i] = (mid - highSide) * gainR * 1.414;
        }
    } else if (fx.type === 'delay' || fx.type === 'tape-echo') {
        const isTape = fx.type === 'tape-echo';
        const timeMs = Math.max(30, Math.min(1200, Number(p.timeMs ?? 350)));
        const fb = Math.max(0, Math.min(0.92, Number(p.feedback ?? 0.48)));
        const pingPong = isTape ? 0.35 : Math.max(0, Math.min(1, Number(p.pingPong ?? 0.75)));
        const wow = isTape ? Math.max(0, Math.min(1, Number(p.wow ?? 0.35))) : 0;
        const drive = isTape ? Math.max(0, Math.min(1, Number(p.drive ?? 0.4))) : 0.1;
        const toneHz = isTape ? 2600 : Math.max(400, Math.min(12000, Number(p.tone ?? 2800)));

        const baseDelay = Math.max(32, Math.round((timeMs / 1000) * sampleRate));
        const bufLen = baseDelay + Math.round(0.015 * sampleRate) + 8;
        const dBufL = new Float32Array(bufLen);
        const dBufR = new Float32Array(bufLen);
        const aTone = 1 - Math.exp((-2 * Math.PI * toneHz) / sampleRate);
        let lpL = 0, lpR = 0;
        let ptr = 0;

        for (let i = 0; i < n; i++) {
            const mod = wow > 0 ? Math.sin((2 * Math.PI * 1.4 * i) / sampleRate) * wow * 0.002 * sampleRate : 0;
            const dSamp = Math.max(8, Math.min(bufLen - 2, baseDelay + mod));
            const rIdx = Math.floor((ptr - dSamp + bufLen) % bufLen);
            const tapL = dBufL[rIdx];
            const tapR = dBufR[rIdx];

            lpL += aTone * (tapL - lpL);
            lpR += aTone * (tapR - lpR);

            const inL = wetL[i];
            const inR = wetR[i];
            const crossL = inL + (1 - pingPong * 0.5) * lpL * fb + pingPong * lpR * fb;
            const crossR = inR * (1 - pingPong * 0.4) + (1 - pingPong * 0.5) * lpR * fb + pingPong * lpL * fb;

            dBufL[ptr] = drive > 0.02 ? softWaveShape(crossL, drive * 0.5, 0) : crossL;
            dBufR[ptr] = drive > 0.02 ? softWaveShape(crossR, drive * 0.5, 0) : crossR;

            // Output purely the delayed signal so `mix` controls dry/wet cleanly
            wetL[i] = lpL;
            wetR[i] = lpR;
            ptr = (ptr + 1) % bufLen;
        }
    } else if (fx.type === 'reverb') {
        const charIdx = Math.round(Number(p.character ?? 1));
        const size = Math.max(0.1, Math.min(1, Number(p.size ?? 0.68)));
        const damp = Math.max(0, Math.min(0.95, Number(p.damp ?? 0.42)));
        const preDelaySamples = Math.max(0, Math.round((Number(p.preDelay ?? 18) / 1000) * sampleRate));
        const width = Math.max(0, Math.min(1.5, Number(p.width ?? 1.0)));

        // 4 parallel Schroeder-Moorer stereo comb filters + 2 all-pass diffusers
        const scale = (0.45 + size * 0.85) * (charIdx === 0 ? 0.65 : charIdx === 3 ? 1.25 : 1.0);
        const combTimes = [0.0297, 0.0371, 0.0411, 0.0437].map((s) => Math.max(64, Math.round(s * scale * sampleRate)));
        const combBuffersL = combTimes.map((len) => new Float32Array(len));
        const combBuffersR = combTimes.map((len) => new Float32Array(len + 23));
        const combPtrL = [0, 0, 0, 0];
        const combPtrR = [0, 0, 0, 0];
        const combLpL = [0, 0, 0, 0];
        const combLpR = [0, 0, 0, 0];
        const rtGain = Math.min(0.94, 0.68 + size * 0.24 + (charIdx === 3 ? 0.03 : 0));
        const dampCoeff = 0.15 + damp * 0.65;

        const preBuf = preDelaySamples > 0 ? new Float32Array(preDelaySamples) : null;
        let prePtr = 0;

        for (let i = 0; i < n; i++) {
            let monoIn = 0.5 * (wetL[i] + wetR[i]);
            if (preBuf) {
                const delayed = preBuf[prePtr];
                preBuf[prePtr] = monoIn;
                prePtr = (prePtr + 1) % preDelaySamples;
                monoIn = delayed;
            }
            let sumL = 0;
            let sumR = 0;
            for (let c = 0; c < 4; c++) {
                const bL = combBuffersL[c];
                const bR = combBuffersR[c];
                const pL = combPtrL[c];
                const pR = combPtrR[c];
                const outL = bL[pL];
                const outR = bR[pR];
                combLpL[c] = outL * (1 - dampCoeff) + combLpL[c] * dampCoeff;
                combLpR[c] = outR * (1 - dampCoeff) + combLpR[c] * dampCoeff;
                bL[pL] = monoIn + combLpL[c] * rtGain;
                bR[pR] = monoIn + combLpR[c] * rtGain;
                combPtrL[c] = (pL + 1) % bL.length;
                combPtrR[c] = (pR + 1) % bR.length;
                sumL += outL;
                sumR += outR;
            }
            const mid = 0.25 * (sumL + sumR);
            const side = 0.25 * (sumL - sumR) * width;
            wetL[i] = mid + side;
            wetR[i] = mid - side;
        }
    } else if (fx.type === 'chorus') {
        const rate = Math.max(0.1, Math.min(5, Number(p.rate ?? 0.85)));
        const depth = Math.max(0, Math.min(1, Number(p.depth ?? 0.55)));
        const spread = Math.max(0, Math.min(1, Number(p.spread ?? 0.85)));
        const maxD = Math.max(64, Math.round(0.035 * sampleRate));
        const bufL = new Float32Array(maxD);
        const bufR = new Float32Array(maxD);
        let ptr = 0;
        for (let i = 0; i < n; i++) {
            bufL[ptr] = wetL[i];
            bufR[ptr] = wetR[i];
            const phase = (2 * Math.PI * rate * i) / sampleRate;
            const dL = (0.012 + 0.007 * depth * Math.sin(phase)) * sampleRate;
            const dR = (0.012 + 0.007 * depth * Math.sin(phase + spread * Math.PI * 0.6)) * sampleRate;
            const rL = Math.floor((ptr - dL + maxD) % maxD);
            const rR = Math.floor((ptr - dR + maxD) % maxD);
            wetL[i] = bufL[rL];
            wetR[i] = bufR[rR];
            ptr = (ptr + 1) % maxD;
        }
    } else if (fx.type === 'phaser') {
        const rate = Math.max(0.05, Math.min(4, Number(p.rate ?? 0.4)));
        const depth = Math.max(0, Math.min(1, Number(p.depth ?? 0.7)));
        const fb = Math.max(0, Math.min(0.85, Number(p.feedback ?? 0.45)));
        const zL = [0, 0, 0, 0];
        const zR = [0, 0, 0, 0];
        let fbL = 0, fbR = 0;
        for (let i = 0; i < n; i++) {
            const lfo = 0.5 + 0.5 * Math.sin((2 * Math.PI * rate * i) / sampleRate);
            const fSweep = 250 * Math.pow(12, lfo * depth);
            const t = Math.tan((Math.PI * Math.min(fSweep, sampleRate * 0.4)) / sampleRate);
            const a = (t - 1) / (t + 1);
            let sL = wetL[i] + fbL * fb;
            let sR = wetR[i] + fbR * fb;
            for (let st = 0; st < 4; st++) {
                const yL = a * sL + zL[st];
                zL[st] = sL - a * yL;
                sL = yL;
                const yR = a * sR + zR[st];
                zR[st] = sR - a * yR;
                sR = yR;
            }
            fbL = Math.tanh(sL);
            fbR = Math.tanh(sR);
            wetL[i] = sL;
            wetR[i] = sR;
        }
    } else if (fx.type === 'pump') {
        const rateHz = Math.max(0.25, Math.min(12, Number(p.rateHz ?? 2.0)));
        for (let i = 0; i < n; i++) {
            const phase = ((i / sampleRate) * rateHz) % 1;
            const g = computePumpEnvelopeAtPhase(p, phase);
            wetL[i] *= g;
            wetR[i] *= g;
        }
    } else if (fx.type === 'gate') {
        const steps = getGatePatternSteps(p.pattern ?? 0);
        const rateHz = Math.max(1, Math.min(24, Number(p.rateHz ?? 8)));
        const depth = Math.max(0, Math.min(1, Number(p.depth ?? 0.8)));
        const smoothSec = Math.max(0.002, Math.min(0.08, Number(p.smooth ?? 0.12) * 0.08));
        const aSmooth = 1 - Math.exp(-1 / (smoothSec * sampleRate));
        let env = 1;
        for (let i = 0; i < n; i++) {
            const stepIdx = Math.floor((i / sampleRate) * rateHz) % 16;
            const target = 1 - depth * (1 - steps[stepIdx]);
            env += aSmooth * (target - env);
            wetL[i] *= env;
            wetR[i] *= env;
        }
    }

    // Dry / Wet blend
    for (let i = 0; i < n; i++) {
        left[i] = left[i] * (1 - mix) + wetL[i] * mix;
        right[i] = right[i] * (1 - mix) + wetR[i] * mix;
    }
}

/**
 * Applique une chaîne ordonnée d'effets audio (`fxList`) sur les buffers `left` et `right`.
 */
export function applyAudioEffectsChainDsp(left, right, fxList = [], sampleRate = 48000) {
    if (!Array.isArray(fxList) || fxList.length === 0) return;
    for (const fx of fxList) {
        if (!fx || fx.enabled === false) continue;
        applySingleAudioEffectDsp(left, right, fx, sampleRate);
    }
}
