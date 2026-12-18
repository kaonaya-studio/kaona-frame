// Client Compte Kaona (Kaona ID) pour Kaona Create (/visuals Web & Application Windows).
// Permet de se connecter avec son compte Kaona de la même manière que sur
// Kaona Music et Kaona Video :
//   1. Par code à 6 chiffres envoyé par e-mail (/v1/auth/magic-link)
//   2. Par code d'appairage à 8 caractères depuis un appareil déjà connecté (/v1/auth/device-code)
//   3. En 1 clic sur l'application Windows si Kaona Music ou Kaona Video est déjà connecté sur le PC
//   4. Approbation d'un autre appareil Kaona (/v1/auth/device-code/lookup & approve)
//
// Une fois connecté, le jeton Bearer Kaona synchronise automatiquement tous les projets
// entre le site configuré (VITE_KAONA_CLOUD_SITE) et l'application de bureau Kaona Create.

import { serviceUrl } from '../../config/services.js';

const STORAGE_KEY = 'kaona-create:account-session-v1';
/** kaona-api configuré pour ce build, ou '' (aucune requête directe n'est alors faite). */
export const kaonaApiUrl = () => serviceUrl('api');
/** Site de synchronisation configuré pour ce build, ou ''. */
export const cloudSiteUrl = () => serviceUrl('cloudSite');

const listeners = new Set();

function notifyListeners() {
    const cur = getKaonaSession();
    for (const fn of listeners) {
        try {
            fn(cur);
        } catch {
            // Ignore listener errors
        }
    }
}

export function isDesktopApp() {
    return typeof window !== 'undefined' && Boolean(window.kaonaCreateDesktop?.isDesktop);
}

export function getDeviceLabel() {
    if (!isDesktopApp()) return 'Kaona Frame (Web /visuals)';
    const plat = typeof window !== 'undefined' ? window.kaonaCreateDesktop?.platform : '';
    if (plat === 'darwin') return 'Kaona Frame (macOS)';
    if (plat === 'linux') return 'Kaona Frame (Linux)';
    return 'Kaona Frame (Windows)';
}

// Application de bureau : la session vit en mémoire, et sur disque uniquement dans le
// fichier chiffré du processus principal (jamais dans le localStorage, stocké en clair).
let desktopSession; // undefined = pas encore lue

function readDesktopSession() {
    if (desktopSession !== undefined) return desktopSession;
    let session = null;
    try {
        session = window.kaonaCreateDesktop.getKaonaSessionSync?.() || null;
    } catch {
        session = null;
    }
    // Migration : jusqu'à la v1.11.0, la session était aussi copiée dans le localStorage.
    try {
        const legacyRaw = window.localStorage.getItem(STORAGE_KEY);
        if (legacyRaw) {
            window.localStorage.removeItem(STORAGE_KEY);
            const legacy = JSON.parse(legacyRaw);
            if (!session && legacy && typeof legacy.token === 'string' && legacy.token) {
                session = legacy;
                window.kaonaCreateDesktop.setKaonaSession?.(legacy)?.catch?.(() => {});
            }
        }
    } catch {
        // Ignore storage errors
    }
    desktopSession = session;
    return desktopSession;
}

export function getKaonaSession() {
    if (typeof window === 'undefined') return null;
    try {
        const desktop = isDesktopApp();
        let parsed;
        if (desktop) {
            parsed = readDesktopSession();
        } else {
            const raw = window.localStorage.getItem(STORAGE_KEY);
            parsed = raw ? JSON.parse(raw) : null;
        }
        if (!parsed || typeof parsed.token !== 'string' || !parsed.token) return null;
        if (parsed.expiresAt && Number(parsed.expiresAt) < Date.now()) {
            if (desktop) {
                desktopSession = null;
                window.kaonaCreateDesktop.setKaonaSession?.(null)?.catch?.(() => {});
            } else {
                window.localStorage.removeItem(STORAGE_KEY);
            }
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

export function getKaonaAuthToken() {
    return getKaonaSession()?.token || '';
}

export async function setKaonaSession(session) {
    if (typeof window === 'undefined') return null;
    if (isDesktopApp()) {
        desktopSession = session && session.token ? session : null;
    } else {
        try {
            if (session && session.token) {
                window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
            } else {
                window.localStorage.removeItem(STORAGE_KEY);
            }
        } catch {
            // Ignore storage quota errors
        }
    }
    if (isDesktopApp() && typeof window.kaonaCreateDesktop?.setKaonaSession === 'function') {
        try {
            await window.kaonaCreateDesktop.setKaonaSession(session || null);
        } catch {
            // Ignore IPC error
        }
    }
    notifyListeners();
    return session;
}

export function subscribeKaonaSession(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
}

/**
 * Initialise la session au démarrage.
 * Sur l'application de bureau, c'est la session chiffrée sur disque de Kaona Create.
 * Celle de Kaona Music / Kaona Video n'est jamais reprise en silence : les Réglages
 * la proposent, et l'utilisateur choisit (signInWithLocalPcKaonaSession).
 */
export async function initKaonaSession() {
    if (typeof window === 'undefined') return null;
    return getKaonaSession();
}

/**
 * Appelle une action d'authentification Kaona ID :
 * - Sur l'application Windows : passe par le pont IPC (ou directement kaona-api)
 * - Sur le Web : passe par `/api/kaona/auth` (qui pose aussi le cookie de session) avec repli direct sur kaona-api
 */
async function callKaonaAuth(action, body = {}, tokenOverride = null) {
    const token = tokenOverride ?? getKaonaAuthToken();

    // 1. Desktop IPC bridge (bypasses any CORS / network restrictions)
    if (isDesktopApp() && typeof window.kaonaCreateDesktop?.kaonaAuthCall === 'function') {
        return window.kaonaCreateDesktop.kaonaAuthCall({ action, body, token });
    }

    // 2. Web proxy route /api/kaona/auth on the site's own origin
    if (!isDesktopApp()) {
        try {
            const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
            if (token) headers.Authorization = `Bearer ${token}`;
            const res = await fetch('/api/kaona/auth', {
                method: 'POST',
                headers,
                credentials: 'same-origin',
                body: JSON.stringify({ action, body, token }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                const err = new Error(data?.error || `Erreur Kaona (${res.status})`);
                err.status = res.status;
                throw err;
            }
            return data;
        } catch (err) {
            if (err.status) throw err;
            // Fallback to direct KAONA_API below if /api/kaona/auth is unreachable
        }
    }

    // 3. Direct call to the configured kaona-api
    const apiBase = kaonaApiUrl();
    if (!apiBase) throw new Error('service_not_configured');
    const isGet = action === 'me';
    const path = action === 'me' ? '/v1/me' : `/v1/auth/${action}`;
    const headers = { Accept: 'application/json' };
    if (!isGet) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(`${apiBase}${path}`, {
        method: isGet ? 'GET' : 'POST',
        headers,
        body: isGet ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(data?.error || `Erreur Kaona (${res.status})`);
        err.status = res.status;
        throw err;
    }
    return data;
}

export async function requestKaonaMagicLink(email) {
    const clean = String(email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
        throw new Error('Entre une adresse e-mail valide.');
    }
    const r = await callKaonaAuth('magic-link', { email: clean });
    return {
        ok: true,
        email: clean,
        expiresInMinutes: r.expiresInMinutes || 15,
        devCode: r.devCode || null,
    };
}

export async function verifyKaonaMagicCode({ email, code }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCode = String(code || '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
        throw new Error('Le code de connexion comporte 6 chiffres.');
    }
    const r = await callKaonaAuth('magic-link/verify', {
        email: cleanEmail,
        code: cleanCode,
        device: getDeviceLabel(),
    });
    const session = {
        token: r.token,
        user: r.user,
        expiresAt: r.expiresAt || null,
        signedInAt: Date.now(),
    };
    await setKaonaSession(session);
    return session;
}

export async function startKaonaDeviceSignIn() {
    const r = await callKaonaAuth('device-code', { device: getDeviceLabel() });
    return {
        code: r.code,
        pollToken: r.pollToken,
        expiresAt: Number(r.expiresAt) || Date.now() + 10 * 60 * 1000,
        interval: Number(r.interval) || 2,
    };
}

export async function pollKaonaDeviceSignIn(pollToken) {
    const r = await callKaonaAuth('device-code/poll', { pollToken });
    if (r?.pending || !r?.token) return null;
    const session = {
        token: r.token,
        user: r.user,
        expiresAt: r.expiresAt || null,
        signedInAt: Date.now(),
    };
    await setKaonaSession(session);
    return session;
}

export async function lookupKaonaDeviceCode(code) {
    const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').trim();
    if (!clean) throw new Error('Entre le code à 8 caractères affiché sur l’autre appareil.');
    return callKaonaAuth('device-code/lookup', { code: clean });
}

export async function approveKaonaDeviceCode(code) {
    const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').trim();
    if (!clean) throw new Error('Code invalide.');
    return callKaonaAuth('device-code/approve', { code: clean });
}

export async function refreshKaonaProfile() {
    const session = getKaonaSession();
    if (!session?.token) return null;
    try {
        const r = await callKaonaAuth('me', {}, session.token);
        if (r?.user) {
            const updated = { ...session, user: r.user };
            await setKaonaSession(updated);
            return updated;
        }
        return session;
    } catch (err) {
        if (err.status === 401) {
            await setKaonaSession(null);
            return null;
        }
        return session;
    }
}

export async function detectLocalPcKaonaSession() {
    if (!isDesktopApp() || typeof window.kaonaCreateDesktop?.detectLocalKaonaAppSession !== 'function') {
        return null;
    }
    try {
        return await window.kaonaCreateDesktop.detectLocalKaonaAppSession();
    } catch {
        return null;
    }
}

export async function signInWithLocalPcKaonaSession() {
    if (!isDesktopApp() || typeof window.kaonaCreateDesktop?.importLocalKaonaAppSession !== 'function') {
        throw new Error('Fonction disponible uniquement sur l’application Windows.');
    }
    const session = await window.kaonaCreateDesktop.importLocalKaonaAppSession();
    if (!session?.token) {
        throw new Error('Aucune session Kaona Player active trouvée sur ce PC.');
    }
    await setKaonaSession(session);
    return session;
}

export async function signOutKaona() {
    const session = getKaonaSession();
    if (session?.token) {
        try {
            await callKaonaAuth('logout', {}, session.token);
        } catch {
            // Ignore network error on logout
        }
    }
    await setKaonaSession(null);
}
