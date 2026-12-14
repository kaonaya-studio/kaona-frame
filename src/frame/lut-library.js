// Bibliothèque de LUT de Kaona Frame, enregistrée dans le catalogue (réglage `frame:lut_library`).
//
// Sample y ajoute les LUT qu'il construit ; Develop les propose dans sa liste de looks
// (identifiant `frame-…`, stable d'un lancement à l'autre) ; Motion les propose dans la sienne.
// C'est le « pipeline couleur unifiée » : aucun fichier .cube intermédiaire.
//
// Stockage compact : nœuds RGB en entiers 16 bits, encodés en base64 (≈ 285 Ko pour 33³),
// au lieu du texte .cube (≈ 1 Mo pour 33³).
//
// Looks éditables (principe .cube + .xmp de Kaona Lens) : un enregistrement peut porter en plus
//   edit: {
//     v: 1,
//     settings: { exposure, contrast, …, curves, hsl, calibration, colorGrading },  // editable-look.js
//     base: 'none' | 'residual',          // ce que Develop applique après les curseurs
//     residual?: { dimension, rgb16 },    // LUT résiduelle (Grade · Paire / Référence)
//     error?: { mean, p95, max },         // écart réglages seuls / LUT d'origine (niveaux 8 bits)
//     residualError?: { mean, p95, max }, // écart réglages + résiduelle / LUT d'origine
//   }
// `rgb16` reste la LUT complète : export .cube, Motion, et compatibilité avec les anciennes
// versions. Develop charge `edit.settings` dans ses curseurs et n'applique que la base
// (getLibraryDevelopBase). Les enregistrements sans `edit` restent des looks plats.

import { CubeLUT } from '../render/cube-lut.js';
import { EDITABLE_LOOK_VERSION, extractLookParams } from './editable-look.js';

export const LUT_LIBRARY_SETTING = 'frame:lut_library';
export const MAX_LIBRARY_LUTS = 16;
const ID_PREFIX = 'frame-';

function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}

function base64ToBytes(b64) {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
}

export function encodeLut(lut) {
    const n = lut.dimension;
    const total = n * n * n;
    const rgb = new Uint16Array(total * 3);
    for (let i = 0; i < total; i++) {
        for (let c = 0; c < 3; c++) {
            rgb[i * 3 + c] = Math.round(Math.min(1, Math.max(0, lut.data[i * 4 + c])) * 65535);
        }
    }
    return { dimension: n, rgb16: bytesToBase64(new Uint8Array(rgb.buffer)) };
}

export function decodeLut({ dimension, rgb16 }, title) {
    const n = Number(dimension);
    if (!Number.isInteger(n) || n < 2 || n > 65) throw new Error('LUT de la bibliothèque invalide.');
    const bytes = base64ToBytes(String(rgb16 || ''));
    const total = n * n * n;
    if (bytes.length !== total * 6) throw new Error('LUT de la bibliothèque tronquée.');
    const rgb = new Uint16Array(bytes.buffer, bytes.byteOffset, total * 3);
    const data = new Float32Array(total * 4);
    for (let i = 0; i < total; i++) {
        data[i * 4] = rgb[i * 3] / 65535;
        data[i * 4 + 1] = rgb[i * 3 + 1] / 65535;
        data[i * 4 + 2] = rgb[i * 3 + 2] / 65535;
        data[i * 4 + 3] = 1;
    }
    return new CubeLUT(title, n, data);
}

const cleanTitle = (title) => String(title || 'LUT').replace(/[^\w\- .]/g, '_').slice(0, 80) || 'LUT';

// --- Instance partagée par tous les onglets (un seul module, donc un seul état) -------------
let storage = null; // { get(key, fallback), set(key, value) }
let records = []; // { id, title, source, createdAt, dimension, rgb16, edit? }
const decoded = new Map(); // id -> CubeLUT
const decodedBase = new Map(); // id -> CubeLUT (base de Develop des looks éditables)
const IDENTITY_BASE = CubeLUT.identity(2, 'Kaona_Frame_Editable_Base');

const cleanError = (e) => (e && typeof e === 'object'
    ? { mean: Number(e.mean) || 0, p95: Number(e.p95) || 0, max: Number(e.max) || 0 }
    : undefined);

/** Valide la partie « réglages » d'un enregistrement (relecture comme écriture). */
function sanitizeEdit(edit) {
    if (!edit || typeof edit !== 'object' || !edit.settings || typeof edit.settings !== 'object') return undefined;
    const settings = extractLookParams(edit.settings);
    if (!settings) return undefined;
    const residual = edit.base === 'residual' && edit.residual && typeof edit.residual.rgb16 === 'string'
        ? { dimension: Number(edit.residual.dimension), rgb16: edit.residual.rgb16 }
        : undefined;
    const out = { v: EDITABLE_LOOK_VERSION, settings, base: residual ? 'residual' : 'none' };
    if (residual) out.residual = residual;
    const error = cleanError(edit.error);
    if (error) out.error = error;
    const residualError = cleanError(edit.residualError);
    if (residualError) out.residualError = residualError;
    return out;
}
const listeners = new Set();
let readyResolve;
const ready = new Promise((resolve) => { readyResolve = resolve; });

function notify() {
    const list = listLibraryLuts();
    for (const fn of listeners) {
        try { fn(list); } catch { /* un abonné défaillant ne bloque pas les autres */ }
    }
}

async function persist() {
    if (!storage) return;
    try {
        await storage.set(LUT_LIBRARY_SETTING, records);
    } catch (err) {
        // Stockage plein (version web) : la LUT reste utilisable pendant la session.
        console.warn('[Kaona Frame] Bibliothèque de LUT non enregistrée :', err?.message || err);
    }
}

/** À appeler une fois au démarrage, avec l'accès aux réglages du catalogue. */
export async function configureLutLibrary(nextStorage) {
    storage = nextStorage;
    try {
        const saved = await storage.get(LUT_LIBRARY_SETTING, []);
        records = (Array.isArray(saved) ? saved : [])
            .filter((r) => r && typeof r.id === 'string' && r.id.startsWith(ID_PREFIX) && typeof r.rgb16 === 'string')
            .slice(0, MAX_LIBRARY_LUTS)
            .map((r) => ({
                id: r.id,
                title: cleanTitle(r.title),
                source: String(r.source || 'sample').slice(0, 24),
                createdAt: Number(r.createdAt) || 0,
                dimension: Number(r.dimension),
                rgb16: r.rgb16,
                ...(sanitizeEdit(r.edit) ? { edit: sanitizeEdit(r.edit) } : {}),
            }));
    } catch (err) {
        console.warn('[Kaona Frame] Bibliothèque de LUT illisible :', err?.message || err);
        records = [];
    }
    decoded.clear();
    decodedBase.clear();
    readyResolve();
    notify();
    return listLibraryLuts();
}

export function lutLibraryReady() {
    return ready;
}

export function isLibraryLutId(id) {
    return typeof id === 'string' && id.startsWith(ID_PREFIX);
}

export function listLibraryLuts() {
    return records.map(({ id, title, source, createdAt, dimension, edit }) => ({
        id, title, source, createdAt, dimension, editable: Boolean(edit),
    }));
}

/** Vrai si le look porte des réglages à charger dans Develop. */
export function isEditableLibraryLook(id) {
    return Boolean(records.find((r) => r.id === id)?.edit);
}

/** Réglages d'un look éditable (copie), sinon null. */
export function getLibraryLookParams(id) {
    const rec = records.find((r) => r.id === id);
    return rec?.edit ? JSON.parse(JSON.stringify(rec.edit.settings)) : null;
}

/** Écarts mesurés à l'enregistrement d'un look éditable : { base, error, residualError } ou null. */
export function getLibraryLookFit(id) {
    const rec = records.find((r) => r.id === id);
    if (!rec?.edit) return null;
    return { base: rec.edit.base, error: rec.edit.error || null, residualError: rec.edit.residualError || null };
}

/**
 * LUT que Develop applique après ses curseurs :
 * - look plat : la LUT complète ;
 * - look éditable : la LUT résiduelle, ou une identité (2³, exacte) s'il n'y en a pas.
 */
export function getLibraryDevelopBase(id) {
    const rec = records.find((r) => r.id === id);
    if (!rec) return null;
    if (!rec.edit) return getLibraryLut(id);
    if (rec.edit.base !== 'residual' || !rec.edit.residual) return IDENTITY_BASE;
    if (decodedBase.has(id)) return decodedBase.get(id);
    try {
        const lut = decodeLut(rec.edit.residual, `${rec.title}_residual`);
        decodedBase.set(id, lut);
        return lut;
    } catch (err) {
        console.warn('[Kaona Frame] LUT résiduelle illisible :', id, err?.message || err);
        return IDENTITY_BASE;
    }
}

export function getLibraryLut(id) {
    if (decoded.has(id)) return decoded.get(id);
    const rec = records.find((r) => r.id === id);
    if (!rec) return null;
    try {
        const lut = decodeLut(rec, rec.title);
        decoded.set(id, lut);
        return lut;
    } catch (err) {
        console.warn('[Kaona Frame] LUT illisible :', id, err?.message || err);
        return null;
    }
}

/**
 * Ajoute une LUT à la bibliothèque. `edit` (facultatif) en fait un look éditable :
 * { settings, residual?: CubeLUT, error?, residualError? } (voir l'en-tête).
 */
export async function addLutToLibrary(lut, { source = 'sample', edit = null } = {}) {
    if (!lut || !lut.data || !lut.dimension) throw new Error('LUT invalide.');
    const id = `${ID_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const title = cleanTitle(lut.title);
    const record = { id, title, source, createdAt: Date.now(), ...encodeLut(lut) };
    if (edit && edit.settings) {
        const clean = sanitizeEdit({
            ...edit,
            base: edit.residual ? 'residual' : 'none',
            residual: edit.residual ? encodeLut(edit.residual) : undefined,
        });
        if (clean) record.edit = clean;
    }
    records.unshift(record);
    for (const dropped of records.splice(MAX_LIBRARY_LUTS)) {
        decoded.delete(dropped.id);
        decodedBase.delete(dropped.id);
    }
    decoded.set(id, new CubeLUT(title, lut.dimension, lut.data));
    await persist();
    notify();
    return id;
}

export async function removeLutFromLibrary(id) {
    const before = records.length;
    records = records.filter((r) => r.id !== id);
    decoded.delete(id);
    decodedBase.delete(id);
    if (records.length !== before) {
        await persist();
        notify();
    }
}

export function subscribeLutLibrary(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
