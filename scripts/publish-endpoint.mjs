// Où scripts/publish-update.mjs publie les mises à jour de Kaona Frame (dossier `darkroom`), avec quel
// jeton, et sous quels noms. Fonctions pures, sans accès réseau, testées par scripts/check.mjs.
//
// Adresse :
//   - KAONA_API_ADMIN_URL défini (origine https, sans chemin) : tous les PUT (paquets, .v2.sig, manifeste)
//     y vont. Adresse invalide ou injoignable : le script s'arrête, sans se rabattre sur l'adresse publique.
//   - Sinon : l'adresse publique de kaona-api (VITE_KAONA_API, la même que celle de l'application ; absente,
//     le script s'arrête). Un paquet de plus de 95 Mo y
//     est refusé avant tout envoi ; il faut alors KAONA_API_ADMIN_URL.
//   - Les relectures (ce que verra l'application) passent toujours par l'adresse publique.
// Jeton (jamais affiché), dans cet ordre : KAONA_UPDATES_TOKEN_FRAME, KAONA_UPDATES_TOKEN_DARKROOM,
// KAONA_UPDATES_TOKEN ; sinon le jeton commun, avec un avertissement : UPDATES_TOKEN, puis le fichier
// désigné par KAONA_UPDATES_TOKEN_FILE.

import fs from 'node:fs';
import path from 'node:path';

export const APP = 'darkroom';
export const ADMIN_API_EXAMPLE = 'https://admin.example.net';
/** Variables du jeton propre à Frame, par priorité. */
export const OWN_TOKEN_VARS = Object.freeze(['KAONA_UPDATES_TOKEN_FRAME', 'KAONA_UPDATES_TOKEN_DARKROOM', 'KAONA_UPDATES_TOKEN']);
/** Fichier du jeton commun : désigné par KAONA_UPDATES_TOKEN_FILE, aucun par défaut. */
export function tokenFileFrom(env) {
    return (env.KAONA_UPDATES_TOKEN_FILE || '').trim();
}
/** Au-delà, l'adresse publique refuse le corps (413). */
export const PUBLIC_MAX_BYTES = 95 * 1024 * 1024;

/**
 * Plateformes que demande l'application (src/ui/modals.js) et le paquet publié pour chacune :
 * ni Mac Intel ni `.deb`.
 */
export const PLATFORM_SUFFIXES = Object.freeze({
    'windows-x86_64': '_x64-setup.exe',
    'darwin-aarch64': '_aarch64.dmg',
    'linux-x86_64': '_amd64.AppImage',
});

const isLoopback = (host) => host === 'localhost' || host === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(host);

/**
 * Valide l'adresse admin : https (http vers la boucle locale seulement), sans identifiants, chemin,
 * requête ni fragment. Renvoie l'origine (sans / final). Lève une erreur si l'adresse est inutilisable :
 * le jeton y est envoyé, une mauvaise adresse ne doit jamais servir.
 */
export function parseAdminUrl(raw, name = 'KAONA_API_ADMIN_URL') {
    let url;
    try {
        url = new URL(String(raw).trim());
    } catch {
        throw new Error(`${name} invalide : « ${raw} » (attendu : ${ADMIN_API_EXAMPLE})`);
    }
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLoopback(url.hostname))) {
        throw new Error(`${name} doit être en https (http seulement vers 127.0.0.1) : ${url.protocol}//${url.host}`);
    }
    if (url.username || url.password) {
        throw new Error(`${name} ne doit pas contenir d'identifiants`);
    }
    if ((url.pathname && url.pathname !== '/') || url.search || url.hash) {
        throw new Error(`${name} : l'origine seule, sans chemin (${ADMIN_API_EXAMPLE})`);
    }
    return url.origin;
}

/**
 * Choisit l'adresse de publication.
 * @returns {{ base: string, via: 'admin' | 'public', readBase: string }}
 *   base : où partent les PUT ; readBase : l'adresse publique, pour les relectures.
 */
export function resolvePublishTarget(env) {
    const configured = (env.VITE_KAONA_API || '').trim();
    if (!configured) throw new Error('VITE_KAONA_API absente : adresse publique de kaona-api à mettre dans .env.local (voir .env.example)');
    const readBase = parseAdminUrl(configured, 'VITE_KAONA_API');
    const admin = (env.KAONA_API_ADMIN_URL || '').trim();
    if (!admin) return { base: readBase, via: 'public', readBase };
    return { base: parseAdminUrl(admin), via: 'admin', readBase };
}

/**
 * Le jeton de publication et sa provenance (jamais sa valeur dans les journaux).
 * @returns {{ token: string, source: string, warning?: string }} source : la variable, le fichier, ou ''.
 *   warning : présent quand le jeton est le commun (UPDATES_TOKEN ou le fichier).
 */
export function resolveUpdatesToken(env, { tokenFile = tokenFileFrom(env), readFile = defaultReadFile } = {}) {
    const value = (name) => (env[name] || '').trim();
    for (const name of OWN_TOKEN_VARS) {
        if (value(name)) return { token: value(name), source: name };
    }
    const common = (token, source) => ({
        token,
        source,
        warning: `jeton commun (${source}) : préférer le jeton de Frame, KAONA_UPDATES_TOKEN_FRAME.`,
    });
    if (value('UPDATES_TOKEN')) return common(value('UPDATES_TOKEN'), 'UPDATES_TOKEN');
    const fromFile = tokenFile ? (readFile(tokenFile) || '').trim() : '';
    if (fromFile) return common(fromFile, tokenFile);
    return { token: '', source: '' };
}

function defaultReadFile(file) {
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}

export function isDryRun(argv, env) {
    return argv.includes('--dry-run') || env.KAONA_DRY_RUN === '1';
}

/** Ce qu'affiche le dry-run : adresse, routes et provenance du jeton, jamais le jeton. */
export function describeTarget(target, tokenInfo, app = APP) {
    const lines = [
        `[dry-run] appli : ${app}`,
        `[dry-run] publication (PUT) : ${target.base}/v1/updates/${app}/… (${target.via === 'admin' ? 'KAONA_API_ADMIN_URL' : 'adresse publique'})`,
        `[dry-run] relecture (GET) : ${target.readBase}/v1/updates/${app}/…`,
        `[dry-run] jeton : ${tokenInfo.token ? `présent (${tokenInfo.source})` : 'absent'}`,
    ];
    if (tokenInfo.warning) lines.push(`[dry-run] ⚠ ${tokenInfo.warning}`);
    if (target.via === 'public') {
        lines.push('[dry-run] KAONA_API_ADMIN_URL non défini : adresse publique.');
    }
    return lines;
}

/**
 * Nom publié d'un paquet : celui du paquet, l'espace remplacée par un point, comme GitHub le fait pour
 * les fichiers d'une release (`Kaona Frame_2.4.0_x64-setup.exe` → `Kaona.Frame_2.4.0_x64-setup.exe`,
 * nom de la 2.4.0).
 */
export function publishedName(localName) {
    const name = path.basename(String(localName)).replace(/ /g, '.');
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) throw new Error(`Nom de paquet non publiable : ${localName}`);
    return name;
}

/** Plateforme d'un paquet de la version `version`, ou null si le nom n'en désigne aucune. */
export function platformOf(localName, version) {
    const name = publishedName(localName);
    for (const [platform, suffix] of Object.entries(PLATFORM_SUFFIXES)) {
        if (name === `Kaona.Frame_${version}${suffix}`) return platform;
    }
    return null;
}

/**
 * Plan de publication, vérifié avant tout envoi (rien ne doit partir à moitié).
 * @param files chemins des paquets (déjà résolus)
 * @param opts.version version publiée (x.y.z)
 * @param opts.manifest true si le manifeste sera publié : il remplace le manifeste entier, donc les trois
 *   plateformes sont exigées, sans quoi l'une disparaîtrait de /check.
 * @param opts.via 'admin' | 'public' ; en public, un paquet de plus de PUBLIC_MAX_BYTES est refusé.
 * @param opts.sizeOf (chemin) → taille en octets
 * @returns {{ platform: string, localPath: string, name: string, size: number }[]}
 */
export function planPublication(files, { version, manifest = false, via = 'public', sizeOf }) {
    const plan = [];
    const seen = new Map();
    for (const localPath of files) {
        const platform = platformOf(localPath, version);
        if (!platform) {
            throw new Error(
                `Paquet non reconnu pour la v${version} : ${localPath}\n  attendus : ${Object.values(PLATFORM_SUFFIXES).map((s) => `Kaona Frame_${version}${s}`).join(', ')}`
            );
        }
        if (seen.has(platform)) throw new Error(`Deux paquets pour ${platform} : ${seen.get(platform)} et ${localPath}`);
        seen.set(platform, localPath);
        const size = sizeOf(localPath);
        if (via === 'public' && size > PUBLIC_MAX_BYTES) {
            throw new Error(
                `${path.basename(localPath)} fait ${(size / 1048576).toFixed(1)} Mo : trop gros pour l'adresse publique (100 Mo au plus).\n  Définir KAONA_API_ADMIN_URL=${ADMIN_API_EXAMPLE}. Rien n'a été publié.`
            );
        }
        plan.push({ platform, localPath, name: publishedName(localPath), size });
    }
    if (plan.length === 0) throw new Error(`Aucun paquet de la v${version} à publier.`);
    if (manifest) {
        const missing = Object.keys(PLATFORM_SUFFIXES).filter((p) => !seen.has(p));
        if (missing.length) {
            throw new Error(
                `--manifest remplace le manifeste entier : il manque ${missing.join(', ')}.\n  Publier les trois paquets ensemble (un paquet déjà déposé avec les mêmes octets répond « unchanged »).`
            );
        }
    }
    return plan;
}

/** Corps de `PUT /v1/updates/darkroom/manifest` : `signature` porte l'empreinte SHA-256 du paquet. */
export function buildManifest(version, notes, entries) {
    const platforms = {};
    for (const e of entries) platforms[e.platform] = { file: e.name, signature: `sha256:${e.sha256}` };
    return { version, notes, pub_date: new Date().toISOString(), platforms };
}
