// Persistance de la timeline Motion dans le catalogue (`frame:motion_timeline`).
// Sauvegarde et recharge automatiquement les clips (avec chemin disque sous Tauri),
// l'ordre, les points d'entrée/sortie, le format, le fps, les réglages shader et la piste audio.

import { deserializeTimelineState, serializeTimelineState } from './timeline.js';

export const MOTION_TIMELINE_SETTING = 'frame:motion_timeline';

let storage = null; // { get(key, fallback), set(key, value) }

export function configureMotionTimeline(nextStorage) {
    storage = nextStorage || null;
}

export async function loadSavedMotionTimeline() {
    if (!storage) return null;
    try {
        const raw = await storage.get(MOTION_TIMELINE_SETTING, null);
        return deserializeTimelineState(raw);
    } catch (err) {
        console.warn('[Kaona Frame] Timeline Motion illisible :', err?.message || err);
        return null;
    }
}

export async function saveMotionTimeline(sessionState) {
    if (!storage) return false;
    try {
        const payload = serializeTimelineState(sessionState);
        await storage.set(MOTION_TIMELINE_SETTING, payload);
        return true;
    } catch (err) {
        console.warn('[Kaona Frame] Timeline Motion non enregistrée :', err?.message || err);
        return false;
    }
}

export async function clearSavedMotionTimeline() {
    if (!storage) return;
    try {
        await storage.set(MOTION_TIMELINE_SETTING, null);
    } catch (err) {
        console.warn('[Kaona Frame] Réinitialisation timeline impossible :', err?.message || err);
    }
}
