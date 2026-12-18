// Client Kaona ID pour Kaona Frame (API kaona-api).
//
// Prend en charge :
// - Connexion sans mot de passe par code e-mail (/v1/auth/magic-link & /v1/auth/magic-link/verify)
// - Connexion depuis un autre appareil (/v1/auth/device-code, /poll, /lookup, /approve)
// - Synchronisation bidirectionnelle des presets/recettes entre Kaona Darkroom et Kaona Lens :
//     GET    /v1/me/presets       -> [{ id, name, recipe, updatedAt, deleted }]
//     GET    /v1/me/presets/:id   -> { id, name, recipe, xmpText, updatedAt }
//     PUT    /v1/me/presets/:id   { name, recipe, xmpText, updatedAt } -> { ok, updatedAt }
//     DELETE /v1/me/presets/:id?at=<ms> -> { ok } (tombstone pour répliquer la suppression)
//   Avec repli transparent sur `/v1/me/settings` (`kaona.presets`) si le serveur kaona-api
//   distant n'a pas encore déployé la route `/v1/me/presets`.

import { DEFAULT_KAONA_RECIPES, sanitizeDarkroomMeta } from '../models/recipe.js';
import { services } from '../config/services.js';

/** Serveur Kaona ID configuré pour ce build ('' : aucun, la connexion reste en bac à sable local). */
export const defaultKaonaApiUrl = () => services().api;
/** Kaona OS : profils Kaona Suite (nom affiché, avatar) ; '' quand il n'est pas configuré. */
export const kaonaOsOrigin = () => services().os;
export const HIDDEN_CHARS = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
export const PRESET_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** Identifiant de l'appli auprès de kaona-api (liste fermée côté serveur). */
export const KAONA_APP_ID = 'kaona-frame';
/** Seules routes que la connexion par le navigateur peut appeler sans jeton. */
const BROWSER_SIGN_IN_ROUTES = new Set(['/v1/auth/device-code', '/v1/auth/device-code/poll']);

/**
 * Rôle d'administrateur lu dans `GET /v1/auth/me` (`isAdmin` à la racine, dans `user` ou dans
 * `session`). Absent ou autre chose que `true` : utilisateur standard.
 */
export function readIsAdmin(authMe) {
    if (!authMe || typeof authMe !== 'object') return false;
    return authMe.isAdmin === true || authMe.user?.isAdmin === true || authMe.session?.isAdmin === true;
}

/**
 * Nettoie et valide un preset/recette avant envoi vers Kaona ID.
 */
export function cleanPresetPayload(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('Preset invalide');
    const id = String(raw.id || '').trim();
    if (!PRESET_ID_RE.test(id)) throw new Error('Identifiant de preset invalide');
    const name = String(raw.name || '').trim().slice(0, 120);
    if (!name || HIDDEN_CHARS.test(name)) throw new Error('Nom de preset invalide');

    const r = raw.recipe || raw;
    const num = (v, lo, hi, def = 0) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
    };

    const recipe = {
        id,
        name,
        lookID: r.lookID ? String(r.lookID).slice(0, 64) : null,
        intensity: num(r.intensity, 0, 1, 1),
        grain: num(r.grain, 0, 1, 0),
        halation: num(r.halation, 0, 1, 0),
        blackPoint: num(r.blackPoint, -0.4, 0.4, 0),
        temperature: num(r.temperature, -1, 1, 0),
        tint: num(r.tint, -1, 1, 0),
        vignette: num(r.vignette, 0, 1, 0),
        bokeh: num(r.bokeh, 0, 1, 0),
        lensCharacter: num(r.lensCharacter, 0, 1, 0),
        adaptive: r.adaptive || null,
        darkroom: r.darkroom && typeof r.darkroom === 'object' ? sanitizeDarkroomMeta(r.darkroom) : undefined,
    };

    return {
        id,
        name,
        recipe,
        xmpText: typeof raw.xmpText === 'string' ? raw.xmpText.slice(0, 64 * 1024) : null,
        updatedAt: Math.round(Number(raw.updatedAt) || Date.now()),
    };
}

/**
 * Classe l'URL du serveur Kaona ID :
 * - `official` : le serveur officiel, en HTTPS ;
 * - `local` : un serveur de développement sur cette machine (`localhost`, `127.0.0.1`, `[::1]`) ;
 * - `remote` : un autre serveur en HTTPS (auto-hébergement) ;
 * - `refused` : tout le reste (HTTP vers un hôte distant, identifiants dans l'URL, URL invalide).
 */
export function kaonaBaseUrlKind(baseUrl) {
    let url;
    try {
        url = new URL(String(baseUrl || ''));
    } catch {
        return 'refused';
    }
    if (url.username || url.password) return 'refused';
    const host = url.hostname.toLowerCase();
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    if (isLocal && (url.protocol === 'http:' || url.protocol === 'https:')) return 'local';
    if (url.protocol !== 'https:') return 'refused';
    const official = defaultKaonaApiUrl();
    return official && url.origin === new URL(official).origin ? 'official' : 'remote';
}

export function createKaonaClient({ db, baseUrl = '', fetchImpl } = {}) {
    const base = String(baseUrl || '').replace(/\/+$/, '');
    return base ? createHttpClient({ db, base, fetchImpl }) : createMockClient({ db });
}

function createHttpClient({ db, base, fetchImpl }) {
    const doFetch = fetchImpl || ((...a) => fetch(...a));
    const baseKind = kaonaBaseUrlKind(base);
    const baseOrigin = baseKind === 'refused' ? null : new URL(base).origin;
    let session = null; // { token, user: { id, email, handle }, expiresAt, signedInAt, origin }
    // Prévenu quand le serveur refuse le jeton (session retirée depuis « Appareils connectés »).
    let onSessionLost = null;
    let presetsRouteSupported = null; // null = unknown, true = /v1/me/presets, false = fallback /v1/me/settings

    async function call(method, path, { body, auth = true } = {}) {
        // Ni jeton ni code de connexion vers un serveur distant en clair ou mal formé.
        if (baseKind === 'refused') {
            throw new Error('Adresse du serveur Kaona ID refusée : HTTPS est obligatoire en dehors de cette machine.');
        }
        const headers = { Accept: 'application/json' };
        if (body) headers['Content-Type'] = 'application/json';
        if (auth && session) headers.Authorization = `Bearer ${session.token}`;
        let res;
        try {
            res = await doFetch(base + path, {
                method,
                headers,
                body: body ? JSON.stringify(body) : undefined,
            });
        } catch (e) {
            throw new Error(`Serveur Kaona ID injoignable (${e.message || e})`);
        }
        let data = null;
        try { data = await res.json(); } catch { data = null; }
        if (res.status === 401 && auth && session) {
            session = null;
            await db.settings.set('kaona:session', null);
            try { onSessionLost?.(); } catch { /* l'interface se redessine seule */ }
        }
        if (!res.ok) {
            const err = new Error((data && data.error) || `Erreur HTTP ${res.status}`);
            err.status = res.status;
            err.data = data;
            throw err;
        }
        return data;
    }

    /** Ferme `token` côté serveur. Vrai si le serveur l'a fermé ou ne le connaissait déjà plus (401). */
    async function revokeToken(token) {
        if (baseKind === 'refused' || typeof token !== 'string' || !token) return false;
        try {
            const res = await doFetch(base + '/v1/auth/logout', {
                method: 'POST',
                headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
            });
            return Boolean(res.ok || res.status === 401);
        } catch {
            return false; // le jeton expirera seul
        }
    }

    const me = () => (session ? { ...session.user, signedInAt: session.signedInAt, mock: false } : null);
    const needSession = () => {
        if (!session) throw new Error('Connecte-toi d’abord à ton compte Kaona ID.');
    };

    return {
        kind: 'http',
        baseUrl: base,
        async load() {
            session = await db.settings.get('kaona:session', null);
            if (session && !session.token) session = null;
            // Un jeton n'est renvoyé qu'au serveur qui l'a délivré. Une session sans origine date d'avant
            // ce contrôle : elle venait du serveur officiel.
            if (session) {
                const official = defaultKaonaApiUrl();
                const origin = session.origin || (official ? new URL(official).origin : '');
                if (!origin || origin !== baseOrigin) session = null;
            }
            return me();
        },
        isSignedIn: () => !!session,
        me,
        setSessionLostHandler(fn) {
            onSessionLost = typeof fn === 'function' ? fn : null;
        },

        /** Connexion par le navigateur : appel sans jeton, limité aux deux routes du code d'appareil. */
        async request(method, route, body) {
            if (method !== 'POST' || !BROWSER_SIGN_IN_ROUTES.has(route)) {
                const err = new Error('Route refusée');
                err.status = 400;
                throw err;
            }
            return call('POST', route, { body, auth: false });
        },

        /** Adopte la session remise par le sondage : le jeton part dans le trousseau (secret_store.rs). */
        async adoptSession(r) {
            if (!r || typeof r.token !== 'string' || !r.token || !r.user) throw new Error('Session Kaona ID invalide.');
            session = {
                token: r.token,
                user: r.user,
                expiresAt: r.expiresAt,
                signedInAt: Date.now(),
                origin: baseOrigin,
                // Code demandé avec `app` : session d'appli, qui ne peut pas approuver d'autre appareil.
                app: KAONA_APP_ID,
            };
            await db.settings.set('kaona:session', session);
            return me();
        },

        /** Ferme côté serveur une session que personne n'utilisera (tentative annulée entre-temps). */
        revokeToken,

        /** `GET /v1/auth/me` : rôle d'administrateur et appli de la session. Un 401 déconnecte (voir `call`). */
        async fetchAuthMe() {
            if (!session) return null;
            const r = await call('GET', '/v1/auth/me');
            const app = typeof r?.session?.app === 'string' ? r.session.app : null;
            if (session && r?.session && (session.app || null) !== app) {
                session.app = app;
                await db.settings.set('kaona:session', session);
            }
            return { isAdmin: readIsAdmin(r), app };
        },

        /** Faux pour une session d'appli : kaona-api lui refuse l'approbation d'un code (403 `app_scope`). */
        canApproveDevices: () => Boolean(session && !session.app),

        async requestMagicLink(email) {
            const clean = String(email || '').trim().toLowerCase();
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
                throw new Error('Adresse e-mail invalide.');
            }
            const r = await call('POST', '/v1/auth/magic-link', { body: { email: clean }, auth: false });
            return {
                ok: true,
                mock: false,
                email: clean,
                expiresInMinutes: r.expiresInMinutes || 15,
                devCode: r.devCode || null,
            };
        },

        async verify({ email, code, token, device = 'Kaona Frame (Windows)' } = {}) {
            const body = token
                ? { token, device }
                : {
                    email: String(email || '').trim().toLowerCase(),
                    code: String(code || '').replace(/\s+/g, ''),
                    device,
                };
            const r = await call('POST', '/v1/auth/magic-link/verify', { body, auth: false });
            session = {
                token: r.token,
                user: r.user,
                expiresAt: r.expiresAt,
                signedInAt: Date.now(),
                origin: baseOrigin,
            };
            await db.settings.set('kaona:session', session);
            return me();
        },

        async lookupDeviceCode(code) {
            needSession();
            const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').trim();
            if (!clean) throw new Error('Entre le code à 8 caractères affiché sur l’autre appareil.');
            return call('POST', '/v1/auth/device-code/lookup', { body: { code: clean } });
        },

        async approveDeviceCode(code) {
            needSession();
            const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').trim();
            if (!clean) throw new Error('Code d’appareil invalide.');
            try {
                return await call('POST', '/v1/auth/device-code/approve', { body: { code: clean } });
            } catch (err) {
                // Session ouverte avant que l'appli ne retienne son étiquette : le serveur la rappelle.
                if (session && err?.data?.code === 'app_scope') {
                    session.app = String(err.data.app || KAONA_APP_ID);
                    await db.settings.set('kaona:session', session);
                }
                throw err;
            }
        },

        /**
         * Profil Kaona Suite (nom affiché, avatar) tenu par Kaona OS. Le jeton n'est envoyé qu'au
         * site officiel, et seulement quand le serveur Kaona ID est l'officiel.
         * Renvoie `{ displayName, avatarUrl, handle }` ou `null`.
         */
        async fetchSuiteProfile() {
            const osOrigin = kaonaOsOrigin();
            if (!session || baseKind !== 'official' || !osOrigin) return null;
            try {
                const res = await doFetch(`${osOrigin}/api/kaona-id/profile`, {
                    method: 'GET',
                    headers: { Accept: 'application/json', Authorization: `Bearer ${session.token}` },
                });
                if (!res.ok) return null;
                const data = await res.json();
                const prof = data?.profile;
                if (!prof) return null;
                return {
                    displayName: typeof prof.displayName === 'string' ? prof.displayName.slice(0, 80) : '',
                    handle: typeof prof.handle === 'string' ? prof.handle.slice(0, 64) : '',
                    avatarUrl: typeof prof.avatarUrl === 'string' ? prof.avatarUrl : '',
                };
            } catch {
                return null;
            }
        },

        /**
         * Image d'avatar en data URL (la politique de sécurité de l'application n'affiche pas
         * d'image distante). Seules les adresses d'avatar de Kaona OS sont lues.
         */
        async fetchAvatarDataUrl(url) {
            const osOrigin = kaonaOsOrigin();
            if (typeof url !== 'string' || !osOrigin || !url.startsWith(`${osOrigin}/api/kaona-id/avatar/`)) return null;
            try {
                const res = await doFetch(url, { method: 'GET', headers: { Accept: 'image/*' } });
                if (!res.ok) return null;
                const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
                if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(type)) return null;
                const buf = new Uint8Array(await res.arrayBuffer());
                if (!buf.length || buf.length > 2 * 1024 * 1024) return null;
                let bin = '';
                for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
                return `data:${type};base64,${btoa(bin)}`;
            } catch {
                return null;
            }
        },

        // --- Kaona Connect : Présence Multi-Appareils & Handoff ---
        async registerDevicePresence(deviceMeta = {}) {
            if (!session) return null;
            const deviceId = String(deviceMeta.deviceId || 'darkroom-win').slice(0, 64);
            const payload = {
                name: String(deviceMeta.name || 'Kaona Frame').slice(0, 60),
                kind: 'darkroom',
                platform: String(deviceMeta.os || 'windows').slice(0, 24),
                facet: String(deviceMeta.facet || 'darkroom').slice(0, 24),
                activePhoto: String(deviceMeta.activePhotoName || '').slice(0, 120),
                activeLook: String(deviceMeta.activeLook || 'naturel').slice(0, 48),
                updatedAt: Date.now(),
            };
            try {
                await call('PUT', `/v1/connect/devices/${encodeURIComponent(deviceId)}`, { body: payload });
            } catch {
                // Aussi synchronisé dans /v1/me/settings pour persistance inter-sessions
            }
            try {
                const st = await call('GET', '/v1/me/settings');
                const map = { ...(st?.values?.['kaona:darkroom:devices']?.v || {}) };
                map[deviceId] = { id: deviceId, ...payload };
                await call('PUT', '/v1/me/settings', {
                    body: {
                        values: {
                            'kaona:darkroom:devices': { v: map, at: Date.now() },
                        },
                    },
                });
            } catch {
                // Ignore network hiccup
            }
            return payload;
        },

        async listConnectedDevices() {
            if (!session) return [];
            const byId = new Map();
            try {
                const live = await call('GET', '/v1/connect/devices');
                const arr = Array.isArray(live?.devices) ? live.devices : (Array.isArray(live) ? live : []);
                for (const d of arr) {
                    if (d && d.id) byId.set(d.id, { ...d, online: true });
                }
            } catch {
                // Fallback sur la table settings
            }
            try {
                const st = await call('GET', '/v1/me/settings');
                const saved = st?.values?.['kaona:darkroom:devices']?.v || {};
                for (const [id, d] of Object.entries(saved)) {
                    const recent = Date.now() - Number(d.updatedAt || 0) < 15 * 60 * 1000;
                    byId.set(id, { ...(byId.get(id) || {}), ...d, id, online: Boolean(byId.get(id)?.online || recent) });
                }
            } catch {
                // Ignore
            }
            return Array.from(byId.values()).sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
        },

        async pushWorkspaceSync(workspacePatch = {}) {
            needSession();
            const st = await call('GET', '/v1/me/settings');
            const prev = st?.values?.['kaona:darkroom:workspace']?.v || {};
            const merged = {
                ...prev,
                ...workspacePatch,
                updatedAt: Date.now(),
            };
            await call('PUT', '/v1/me/settings', {
                body: {
                    values: {
                        'kaona:darkroom:workspace': { v: merged, at: Date.now() },
                    },
                },
            });
            return merged;
        },

        async pullWorkspaceSync() {
            if (!session) return null;
            const st = await call('GET', '/v1/me/settings');
            return st?.values?.['kaona:darkroom:workspace']?.v || null;
        },

        async sendHandoffToDevice({ fromDeviceId, toDeviceId, handoff }) {
            needSession();
            try {
                await call('POST', '/v1/connect/commands', {
                    body: {
                        from: fromDeviceId,
                        to: toDeviceId,
                        cmd: 'darkroomHandoff',
                        args: handoff,
                    },
                });
            } catch {
                // Stocke également dans workspace.lastHandoff pour réception asynchrone
            }
            return this.pushWorkspaceSync({
                lastHandoff: {
                    fromDeviceId,
                    toDeviceId,
                    ...handoff,
                    sentAt: Date.now(),
                },
            });
        },

        /**
         * Déconnexion : le jeton local est toujours jeté. `revoked: false` dit que le serveur n'a pas pu
         * fermer la session, à dire à l'utilisateur.
         */
        async signOut() {
            const token = session?.token;
            const revoked = token ? await revokeToken(token) : true;
            session = null;
            await db.settings.set('kaona:session', null);
            return { revoked };
        },

        // --- Synchronisation des Presets / Recettes (/v1/me/presets) ---
        async listPresets() {
            if (!session) return [];
            if (presetsRouteSupported !== false) {
                try {
                    const list = await call('GET', '/v1/me/presets');
                    presetsRouteSupported = true;
                    return Array.isArray(list) ? list : [];
                } catch (e) {
                    if (e.status === 404) presetsRouteSupported = false;
                    else throw e;
                }
            }
            // Fallback via /v1/me/settings
            const st = await call('GET', '/v1/me/settings');
            const map = st?.values?.['kaona:presets']?.v || {};
            return Object.values(map).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        },

        async putPreset(preset) {
            needSession();
            const clean = cleanPresetPayload(preset);
            if (presetsRouteSupported !== false) {
                try {
                    const res = await call('PUT', `/v1/me/presets/${encodeURIComponent(clean.id)}`, {
                        body: {
                            name: clean.name,
                            recipe: clean.recipe,
                            xmpText: clean.xmpText,
                            updatedAt: clean.updatedAt,
                        },
                    });
                    presetsRouteSupported = true;
                    return res;
                } catch (e) {
                    if (e.status === 404) presetsRouteSupported = false;
                    else throw e;
                }
            }
            // Fallback via /v1/me/settings
            const st = await call('GET', '/v1/me/settings');
            const currentMap = { ...(st?.values?.['kaona:presets']?.v || {}) };
            currentMap[clean.id] = { ...clean, deleted: false };
            await call('PUT', '/v1/me/settings', {
                body: {
                    values: {
                        'kaona:presets': { v: currentMap, at: Date.now() },
                    },
                },
            });
            return { ok: true, updatedAt: clean.updatedAt };
        },

        async deletePreset(id, at = Date.now()) {
            needSession();
            if (presetsRouteSupported !== false) {
                try {
                    const res = await call('DELETE', `/v1/me/presets/${encodeURIComponent(id)}?at=${Math.round(at)}`);
                    presetsRouteSupported = true;
                    return res;
                } catch (e) {
                    if (e.status === 404) presetsRouteSupported = false;
                    else throw e;
                }
            }
            const st = await call('GET', '/v1/me/settings');
            const currentMap = { ...(st?.values?.['kaona:presets']?.v || {}) };
            currentMap[id] = { id, name: '', recipe: null, updatedAt: at, deleted: true };
            await call('PUT', '/v1/me/settings', {
                body: {
                    values: {
                        'kaona:presets': { v: currentMap, at: Date.now() },
                    },
                },
            });
            return { ok: true };
        },
    };
}

function createMockClient({ db }) {
    let session = null;

    const getBucket = async () => {
        const all = (await db.settings.get('kaona:mock:presets', null)) || {};
        const key = session ? session.email : 'default';
        if (!all[key]) {
            const initial = {};
            for (const r of DEFAULT_KAONA_RECIPES) {
                initial[r.id] = {
                    id: r.id,
                    name: r.name,
                    recipe: r,
                    xmpText: null,
                    updatedAt: r.updatedAt || Date.now(),
                    deleted: false,
                };
            }
            all[key] = initial;
            await db.settings.set('kaona:mock:presets', all);
        }
        return { all, key, mine: all[key] };
    };

    return {
        kind: 'mock',
        baseUrl: '',
        async load() {
            session = await db.settings.get('kaona:session', null);
            return session;
        },
        isSignedIn: () => !!session,
        me: () => session,
        setSessionLostHandler() {},
        // Bac à sable hors-ligne : pas de page Kaona ID à ouvrir.
        async request() {
            const err = new Error('Serveur Kaona ID non configuré');
            err.status = 503;
            throw err;
        },
        async adoptSession() {
            throw new Error('Serveur Kaona ID non configuré');
        },
        async revokeToken() {
            return true;
        },
        canApproveDevices: () => Boolean(session),
        async fetchAuthMe() {
            return session ? { isAdmin: false, app: null } : null;
        },

        async requestMagicLink(email) {
            const clean = String(email || '').trim().toLowerCase();
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
                throw new Error('Adresse e-mail invalide.');
            }
            return {
                ok: true,
                mock: true,
                email: clean,
                expiresInMinutes: 15,
                devCode: '428910',
            };
        },

        async verify({ email, code } = {}) {
            const clean = String(email || '').trim().toLowerCase();
            if (!clean) throw new Error('E-mail requis');
            const typed = String(code || '').replace(/\s+/g, '');
            if (typed && !/^\d{6}$/.test(typed)) {
                throw new Error('Le code doit comporter 6 chiffres.');
            }
            session = {
                id: 'u_local_' + clean.split('@')[0],
                email: clean,
                handle: clean.split('@')[0].replace(/[^a-z0-9_]/g, '').slice(0, 24) || 'invite',
                signedInAt: Date.now(),
                mock: true,
            };
            await db.settings.set('kaona:session', session);
            return session;
        },

        async lookupDeviceCode(code) {
            return { device: `MacBook Pro · Kaona Frame (${String(code || '').slice(0, 8)})` };
        },

        async approveDeviceCode() {
            return { ok: true };
        },

        async registerDevicePresence(deviceMeta = {}) {
            const list = (await db.settings.get('kaona:mock:devices', null)) || {};
            const id = deviceMeta.deviceId || 'darkroom-local';
            list[id] = {
                id,
                name: deviceMeta.name || 'Kaona Frame · Ce PC',
                kind: 'darkroom',
                platform: deviceMeta.os || 'windows',
                facet: deviceMeta.facet || 'darkroom',
                activePhoto: deviceMeta.activePhotoName || '',
                activeLook: deviceMeta.activeLook || 'naturel',
                online: true,
                updatedAt: Date.now(),
            };
            await db.settings.set('kaona:mock:devices', list);
            return list[id];
        },

        async listConnectedDevices() {
            if (!session) return [];
            const saved = (await db.settings.get('kaona:mock:devices', null)) || {};
            const defaults = [
                {
                    id: 'iphone-kaona-lens',
                    name: 'iPhone 16 Pro · Kaona Lens',
                    kind: 'lens',
                    platform: 'ios',
                    facet: 'camera',
                    activeLook: 'argentique',
                    online: true,
                    updatedAt: Date.now() - 120000,
                },
                {
                    id: 'macbook-darkroom',
                    name: 'MacBook Pro M-Series · Kaona Frame',
                    kind: 'darkroom',
                    platform: 'macos',
                    facet: 'layers',
                    activeLook: 'ambre',
                    online: true,
                    updatedAt: Date.now() - 420000,
                },
            ];
            return [...Object.values(saved), ...defaults];
        },

        async pushWorkspaceSync(workspacePatch = {}) {
            const prev = (await db.settings.get('kaona:mock:workspace', null)) || {};
            const next = { ...prev, ...workspacePatch, updatedAt: Date.now() };
            await db.settings.set('kaona:mock:workspace', next);
            return next;
        },

        async pullWorkspaceSync() {
            return (await db.settings.get('kaona:mock:workspace', null)) || null;
        },

        async sendHandoffToDevice({ fromDeviceId, toDeviceId, handoff }) {
            return this.pushWorkspaceSync({
                lastHandoff: { fromDeviceId, toDeviceId, ...handoff, sentAt: Date.now() },
            });
        },

        async signOut() {
            session = null;
            await db.settings.set('kaona:session', null);
            return { revoked: true };
        },

        async listPresets() {
            if (!session) return [];
            const { mine } = await getBucket();
            return Object.values(mine).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        },

        async putPreset(preset) {
            if (!session) throw new Error('Connecte-toi d’abord à ton compte Kaona ID.');
            const clean = cleanPresetPayload(preset);
            const { all, key, mine } = await getBucket();
            const cur = mine[clean.id];
            if (cur && (cur.deleted ? clean.updatedAt <= cur.updatedAt : clean.updatedAt < cur.updatedAt)) {
                const err = new Error('Une version plus récente existe sur le compte');
                err.status = 409;
                throw err;
            }
            mine[clean.id] = { ...clean, deleted: false };
            all[key] = mine;
            await db.settings.set('kaona:mock:presets', all);
            return { ok: true, updatedAt: clean.updatedAt };
        },

        async deletePreset(id, at = Date.now()) {
            if (!session) throw new Error('Connecte-toi d’abord à ton compte Kaona ID.');
            const { all, key, mine } = await getBucket();
            mine[id] = { id, name: '', recipe: null, updatedAt: at, deleted: true };
            all[key] = mine;
            await db.settings.set('kaona:mock:presets', all);
            return { ok: true };
        },
    };
}
