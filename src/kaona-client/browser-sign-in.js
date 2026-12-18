// « Se connecter avec le navigateur » (Kaona ID), côté Kaona Frame.
// Calqué sur le pilote Kaona Wheel (electron/kaona-browser-signin.cjs).
//
// Flux du code d'appareil : Frame demande un code à kaona-api (`app: "kaona-frame"`), ouvre la page
// d'approbation de Kaona ID dans le navigateur par défaut, puis interroge le serveur jusqu'à
// l'approbation. Ni port local ni retour `kaona://`.
//
// Le `pollToken` joue le rôle du `state` / vérificateur PKCE d'un flux par redirection : un secret que
// seul ce module détient, gardé en mémoire dans la tentative en cours, jamais écrit sur le disque,
// jamais mis dans une URL ni exposé par `getState()`. Le code affiché (et placé dans le fragment de
// l'URL) ne donne aucun accès à lui seul.
//
// Tout ce qui est extérieur (réseau, navigateur, minuteurs, session) est injecté : le module se teste
// sans Tauri et sans serveur.

import { serviceHost } from '../config/services.js';

export const APP_ID = 'kaona-frame';
/** Page d'approbation (sans schéma) sur le site configuré, ou '' quand il ne l'est pas. */
export const approvePage = () => { const host = serviceHost('site'); return host ? `${host}/id/approve` : ''; };
// Alphabet de kaona-api (src/pairing.js) : huit lettres et chiffres qui ne se confondent pas.
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-?[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
const POLL_TOKEN_RE = /^[A-Za-z0-9_-]{16,200}$/;
// Un code vit cinq minutes sur le serveur. Compté d'ici : l'heure absolue du serveur n'est pas
// comparée à l'horloge de cet ordinateur.
export const CODE_TTL_MS = 5 * 60 * 1000;

/** Code `ABCDEFGH` ou `ABCD-EFGH` → `ABCD-EFGH`. */
function withDash(code) {
    const bare = code.replace('-', '');
    return `${bare.slice(0, 4)}-${bare.slice(4)}`;
}

/** La page n'existe qu'en anglais et en français. Le code reste dans le fragment, hors des journaux du serveur. */
export function approvalUrl(code, locale) {
    const lang = locale === 'fr' ? '?lang=fr' : '';
    const page = approvePage();
    return page ? `https://${page}${lang}#code=${code}` : '';
}

/**
 * @param {object} deps
 * @param {(method: string, route: string, body: object) => Promise<any>} deps.request  kaona-api sans jeton ; erreurs avec `.status`
 * @param {(url: string) => Promise<unknown>} deps.openExternal  navigateur par défaut
 * @param {() => string} deps.deviceName
 * @param {(session: {token: string, user: object, expiresAt?: number}) => Promise<void> | void} deps.onSession
 * @param {(token: string) => Promise<unknown>} deps.revoke  ferme une session côté serveur
 * @param {() => void} deps.onChange
 */
export function createBrowserSignIn({
    request,
    openExternal,
    deviceName,
    onSession,
    revoke,
    onChange = () => {},
    now = Date.now,
    setTimer = setTimeout,
    clearTimer = clearTimeout,
}) {
    // Tentative en cours. Toute réponse arrivée pour une autre (annulée, remplacée, déconnexion entre-temps)
    // est ignorée, et la session qu'elle apporterait est fermée.
    let current = null;
    // 'unavailable' | 'rate_limited' | 'expired' | 'failed' : traduit par l'interface.
    let error = null;

    function getState() {
        return {
            waiting: Boolean(current),
            code: current && current.code ? current.code : null,
            page: approvePage(),
            browserOpened: current ? current.browserOpened : null,
            error,
        };
    }

    function drop() {
        if (current && current.timer) clearTimer(current.timer);
        current = null;
    }

    function fail(reason) {
        drop();
        error = reason;
        onChange();
        return { ok: false, error: reason };
    }

    /** Le serveur n'a pas de route d'annulation : sans sondage, le code expire et aucune session ne s'ouvre. */
    function cancel() {
        const changed = Boolean(current || error);
        drop();
        error = null;
        if (changed) onChange();
        return { ok: true };
    }

    async function openPage(attempt) {
        let opened = false;
        try {
            await openExternal(attempt.url);
            opened = true;
        } catch { /* pas de navigateur par défaut : le code reste affiché, à taper à la main */ }
        if (current !== attempt) return;
        attempt.browserOpened = opened;
        onChange();
    }

    function schedule(attempt, delayMs) {
        attempt.timer = setTimer(() => { poll(attempt).catch(() => {}); }, delayMs);
    }

    async function poll(attempt) {
        if (current !== attempt) return;
        if (now() >= attempt.deadline) {
            fail('expired');
            return;
        }
        let res;
        try {
            res = await request('POST', '/v1/auth/device-code/poll', { pollToken: attempt.pollToken });
        } catch (err) {
            if (current !== attempt) return;
            // Seul un code inconnu ou déjà utilisé (404, 410) met fin à l'attente ; un délai dépassé,
            // un 429 ou un serveur qui redémarre, non.
            if (err && (err.status === 404 || err.status === 410)) {
                fail('expired');
                return;
            }
            schedule(attempt, err && err.status === 429 ? attempt.intervalMs * 5 : attempt.intervalMs);
            return;
        }
        const token = res && typeof res.token === 'string' ? res.token : '';
        if (current !== attempt) {
            // Annulée pendant la requête : personne n'utilisera cette session.
            if (token) await revoke(token).catch(() => {});
            return;
        }
        if (res && res.pending) {
            schedule(attempt, attempt.intervalMs);
            return;
        }
        if (!token || !res.user) {
            if (token) await revoke(token).catch(() => {});
            fail('failed');
            return;
        }
        drop();
        error = null;
        try {
            await onSession(res);
        } catch {
            await revoke(token).catch(() => {});
            fail('failed');
            return;
        }
        onChange();
    }

    async function start(locale) {
        drop();
        error = null;
        // Sans site configuré, il n'y a aucune page à ouvrir : rien n'est demandé au serveur.
        if (!approvePage()) return fail('unavailable');
        const attempt = { code: null, pollToken: null, url: null, browserOpened: null, timer: null };
        current = attempt;
        onChange();

        let res;
        try {
            res = await request('POST', '/v1/auth/device-code', { device: deviceName(), app: APP_ID });
        } catch (err) {
            if (current !== attempt) return { ok: false };
            return fail(err && err.status === 429 ? 'rate_limited' : 'unavailable');
        }
        if (current !== attempt) return { ok: false };

        const code = res && typeof res.code === 'string' ? res.code.toUpperCase() : '';
        const pollToken = res && typeof res.pollToken === 'string' ? res.pollToken : '';
        // Vérifiés avant d'entrer dans une URL confiée au système.
        if (!CODE_RE.test(code) || !POLL_TOKEN_RE.test(pollToken)) return fail('unavailable');

        attempt.code = withDash(code);
        attempt.pollToken = pollToken;
        attempt.url = approvalUrl(attempt.code, locale);
        attempt.deadline = now() + CODE_TTL_MS;
        attempt.intervalMs = Math.min(10, Math.max(2, Number(res.interval) || 3)) * 1000;
        schedule(attempt, attempt.intervalMs);
        onChange();
        await openPage(attempt);
        return { ok: true };
    }

    async function reopen() {
        const attempt = current;
        if (!attempt || !attempt.url) return { ok: false };
        await openPage(attempt);
        return { ok: Boolean(attempt.browserOpened) };
    }

    return { start, cancel, reopen, getState };
}
