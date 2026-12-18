// Vérification de mise à jour de Kaona Frame (manifeste kaona-api).
//
// Deux déclencheurs, un seul appel réseau (ce module) :
// - le bouton « Rechercher une mise à jour » des Paramètres ;
// - une vérification discrète en arrière-plan, au lancement puis toutes les 6 heures, qui ne fait qu'allumer
//   la petite icône « Mise à jour disponible » à côté de Réduire. Rien n'est téléchargé ni installé
//   sans un clic (Paramètres › Télécharger et installer).
// Jamais dans le paquet Microsoft Store (le Store met à jour) ni dans la version web.

import { serviceUrl } from '../config/services.js';

/** Adresse du manifeste, ou '' quand le serveur n'est pas configuré (aucune requête n'est alors faite). */
export const updateCheckUrl = () => serviceUrl('api', '/v1/updates/darkroom/check');
export const BACKGROUND_UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function updatePlatformKey(os) {
    if (os === 'macos') return 'darwin-aarch64';
    if (os === 'linux') return 'linux-x86_64';
    return 'windows-x86_64';
}

/** `2.10.0` > `2.9.3` ; un suffixe (`-beta`) est ignoré. */
export function isNewerVersion(candidate, current) {
    const parts = (v) => String(v || '').split('-')[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
    const a = parts(candidate);
    const b = parts(current);
    for (let i = 0; i < Math.max(a.length, b.length, 3); i++) {
        const x = a[i] || 0;
        const y = b[i] || 0;
        if (x !== y) return x > y;
    }
    return false;
}

/**
 * Interroge le manifeste. Ne lève jamais : hors-ligne, `{ ok: false }`.
 * `updateAvailable` exige le drapeau du serveur **et** une version strictement plus récente.
 */
export async function fetchFrameUpdate({ fetchFn, os, version, timeoutMs = 3200 }) {
    const doFetch = fetchFn || ((...a) => fetch(...a));
    const platKey = updatePlatformKey(os);
    const result = { ok: false, updateAvailable: false, latestVersion: version, downloadUrl: '', sha256: '', notes: '' };
    const checkUrl = updateCheckUrl();
    if (!checkUrl) return result;
    let timer = null;
    try {
        const ctl = typeof AbortController === 'function' ? new AbortController() : null;
        if (ctl) timer = setTimeout(() => ctl.abort(), timeoutMs);
        const resp = await doFetch(
            `${checkUrl}?version=${encodeURIComponent(version)}&platform=${encodeURIComponent(platKey)}`,
            ctl ? { signal: ctl.signal } : {}
        );
        if (!resp || !resp.ok) return result;
        const data = await resp.json();
        result.ok = true;
        if (typeof data?.latestVersion === 'string') result.latestVersion = data.latestVersion;
        result.updateAvailable = data?.updateAvailable === true && isNewerVersion(result.latestVersion, version);
        // Paquet de la plateforme courante uniquement : le champ racine `url` du manifeste
        // peut désigner l'installeur d'un autre système quand la plateforme n'est pas publiée.
        const hasPlatformMap = data?.platforms && typeof data.platforms === 'object';
        const pkg = hasPlatformMap ? data.platforms[platKey] : data;
        if (typeof pkg?.url === 'string') result.downloadUrl = pkg.url;
        // Empreinte SHA-256 : le manifeste la publie dans `signature` sous la forme `sha256:<hex>`.
        const rawDigest = [pkg?.sha256, pkg?.signature].find((v) => typeof v === 'string' && v.trim()) || '';
        const digestMatch = /^(?:sha256:)?([0-9a-f]{64})$/i.exec(rawDigest.trim());
        if (digestMatch) result.sha256 = digestMatch[1].toLowerCase();
        if (typeof data?.notes === 'string') result.notes = data.notes.slice(0, 400);
        return result;
    } catch {
        return result;
    } finally {
        if (timer) clearTimeout(timer);
    }
}
