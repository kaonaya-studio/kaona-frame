// Sélecteur automatique de plateforme (Tauri 2 natif ou navigateur Web).

import { createTauriPlatform } from './host-tauri.js';
import { createWebPlatform } from './host-web.js';

export function isTauriEnv() {
    return typeof window !== 'undefined' && !!(window.__TAURI_INTERNALS__ || window.__TAURI__);
}

export async function createPlatform() {
    if (isTauriEnv()) {
        return createTauriPlatform();
    }
    return createWebPlatform();
}
