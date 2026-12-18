#!/usr/bin/env node
// Publie une version de Kaona Frame (dossier `darkroom`) : chaque paquet, puis son `<paquet>.v2.sig`,
// puis, avec --manifest seulement, le manifeste qui l'annonce aux applications.
//
// Adresse et jeton : scripts/publish-endpoint.mjs (KAONA_API_ADMIN_URL, KAONA_UPDATES_TOKEN_FRAME…).
// Le jeton n'est jamais affiché ni passé en argument.
//
// Ordre : d'abord tout ce qui se vérifie sur le poste (noms, plateformes, tailles, signatures v2 liées à la
// version), puis l'adresse admin si elle est définie (/healthz), puis les paquets et leurs .v2.sig, puis le
// manifeste, en dernier. Une erreur avant l'envoi : rien n'est publié. --dry-run (ou KAONA_DRY_RUN=1)
// s'arrête avant le réseau.
//
// Usage :
//   node scripts/publish-update.mjs --release-version 2.3.2 [--manifest --notes "…"] [--dry-run] <paquet|dossier>...
//
// Les paquets : ceux de la release GitHub (`gh release download v<version> -D <dossier vide>`) et le `.dmg`
// notarisé du Mac (release/mac), chacun avec son `.v2.sig` à côté. Un dossier est parcouru (sans
// sous-dossiers) pour les trois paquets de la version : `…_x64-setup.exe`, `…_aarch64.dmg`, `…_amd64.AppImage`.
// La CI ne publie jamais : elle n'a pas le jeton.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASE_VERSION_RE, packageVersion, verifyUpdateFile } from './sign-update.mjs';
import { localEnv } from './local-config.mjs';

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
import {
    APP,
    OWN_TOKEN_VARS,
    buildManifest,
    describeTarget,
    isDryRun,
    planPublication,
    platformOf,
    resolvePublishTarget,
    resolveUpdatesToken,
} from './publish-endpoint.mjs';

function sha256File(file) {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

export function parseArgs(argv) {
    const opts = { version: null, manifest: false, notes: null, inputs: [] };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--release-version') opts.version = argv[++i];
        else if (a === '--manifest') opts.manifest = true;
        else if (a === '--notes') opts.notes = argv[++i];
        else if (a === '--dry-run') continue;
        else if (a.startsWith('--')) throw new Error(`Option inconnue : ${a}`);
        else opts.inputs.push(a);
    }
    return opts;
}

/**
 * Les paquets à publier : les fichiers nommés, puis, dans chaque dossier, ceux de la version.
 * Un fichier nommé l'emporte sur celui d'un dossier pour la même plateforme : la release GitHub contient
 * aussi le `.dmg` ad hoc de la CI, et c'est le `.dmg` notarisé du Mac, nommé à part, qu'on publie.
 * Dans un dossier, un nom sans plateforme ou non publiable (`.DS_Store`, `setup (1).exe`) est ignoré.
 */
export function collectPackages(inputs, version, log = () => {}) {
    const named = [];
    const dirs = [];
    for (const input of inputs) {
        const st = fs.statSync(input, { throwIfNoEntry: false });
        if (!st) throw new Error(`Introuvable : ${input}`);
        (st.isDirectory() ? dirs : named).push(input);
    }
    const taken = new Set(named.map((f) => platformOf(f, version)).filter(Boolean));
    const files = [...named];
    for (const dir of dirs) {
        for (const entry of fs.readdirSync(dir).sort()) {
            const full = path.join(dir, entry);
            let platform = null;
            try {
                platform = platformOf(entry, version);
            } catch {
                continue;
            }
            if (!platform || !fs.statSync(full).isFile()) continue;
            if (taken.has(platform)) {
                log(`  ${platform} : ${full} écarté, le fichier nommé l'emporte`);
                continue;
            }
            if (platform === 'darwin-aarch64') {
                log(`  ⚠ ${full} vient d'un dossier : est-ce bien le .dmg notarisé du Mac (release/mac), pas celui de la CI ?`);
            }
            files.push(full);
        }
    }
    return files;
}

/**
 * Toute la publication, réseau injecté (`fetchImpl`) pour les tests.
 * @returns {Promise<number>} code de sortie
 */
export async function publish({
    argv,
    env = localEnv(rootDir),
    fetchImpl = globalThis.fetch,
    log = console.log,
    error = console.error,
    verify = (file, version) => verifyUpdateFile(file, undefined, { version, legacy: false }),
    readTokenFile,
}) {
    let opts;
    let target;
    try {
        opts = parseArgs(argv);
        target = resolvePublishTarget(env);
    } catch (e) {
        error(e.message);
        return 2;
    }
    const dryRun = isDryRun(argv, env);
    const version = opts.version || packageVersion();
    if (!RELEASE_VERSION_RE.test(String(version))) {
        error(`Version de release invalide : ${version} (x.y.z attendu)`);
        return 2;
    }
    if (opts.inputs.length === 0) {
        error('Usage : node scripts/publish-update.mjs --release-version x.y.z [--manifest --notes "…"] [--dry-run] <paquet|dossier>...');
        return 2;
    }
    const notes = (opts.notes ?? env.KAONA_RELEASE_NOTES ?? '').trim();
    if (opts.manifest && !notes) {
        error('--manifest demande des notes de version : --notes "…" ou KAONA_RELEASE_NOTES.');
        return 2;
    }

    // 1. Tout ce qui se vérifie sur le poste, avant le moindre envoi.
    let plan;
    try {
        plan = planPublication(collectPackages(opts.inputs, version, log), {
            version,
            manifest: opts.manifest,
            via: target.via,
            sizeOf: (f) => fs.statSync(f).size,
        });
    } catch (e) {
        error(e.message);
        return 1;
    }
    for (const item of plan) {
        if (!verify(item.localPath, version)) {
            error(
                `Signature v2 absente ou invalide pour la v${version} : ${item.localPath}.v2.sig\n  node scripts/sign-update.mjs sign --release-version ${version} --no-legacy "${item.localPath}"\nRien n'a été publié.`
            );
            return 1;
        }
        item.sha256 = sha256File(item.localPath);
    }

    const tokenInfo = resolveUpdatesToken(env, readTokenFile ? { readFile: readTokenFile } : undefined);
    if (dryRun) {
        for (const line of describeTarget(target, tokenInfo)) log(line);
        for (const item of plan) log(`[dry-run] ${item.platform} : ${item.name} (+ .v2.sig), sha256:${item.sha256.slice(0, 16)}…, signature v2 ✓`);
        log(opts.manifest ? `[dry-run] manifeste v${version} publié en dernier` : '[dry-run] manifeste inchangé (sans --manifest)');
        return 0;
    }
    if (!tokenInfo.token) {
        error(`Jeton absent : ${OWN_TOKEN_VARS.join(', ')} (celui de Frame), UPDATES_TOKEN ou KAONA_UPDATES_TOKEN_FILE.`);
        return 1;
    }

    // 2. L'adresse admin (si définie) doit répondre avant tout envoi : pas de release publiée à moitié.
    if (target.via === 'admin') {
        const ok = await fetchImpl(`${target.base}/healthz`).then((r) => r.ok, () => false);
        if (!ok) {
            error(`Adresse admin injoignable : ${target.base}/healthz (adresse joignable depuis ce poste ?). Rien n'a été publié.`);
            return 1;
        }
    }
    log(`Publication sur ${target.base} (${target.via === 'admin' ? 'KAONA_API_ADMIN_URL' : 'adresse publique'}), jeton : ${tokenInfo.source}`);
    if (tokenInfo.warning) log(`⚠ ${tokenInfo.warning}`);

    const auth = { Authorization: `Bearer ${tokenInfo.token}` };
    const put = async (name, body, contentType) => {
        const res = await fetchImpl(`${target.base}/v1/updates/${APP}/files/${encodeURIComponent(name)}`, {
            method: 'PUT',
            headers: { ...auth, 'Content-Type': contentType },
            body,
        });
        if (!res.ok) throw new Error(`Envoi de ${name} refusé (HTTP ${res.status}) : ${(await res.text()).slice(0, 300)}`);
        return res.json();
    };

    try {
        // 3. Chaque paquet (empreinte reçue comparée), puis sa signature v2.
        for (const item of plan) {
            log(`→ ${item.name} (${(item.size / 1048576).toFixed(1)} Mo, sha256:${item.sha256.slice(0, 16)}…)`);
            const up = await put(item.name, fs.readFileSync(item.localPath), 'application/octet-stream');
            if (up.sha256 && up.sha256 !== item.sha256) {
                throw new Error(`Empreinte reçue différente pour ${item.name} : serveur ${up.sha256}, poste ${item.sha256}`);
            }
            log(`  ✓ ${item.name}${up.unchanged ? ' (déjà là, inchangé)' : ''}`);
            const sig = fs.readFileSync(`${item.localPath}.v2.sig`);
            const upSig = await put(`${item.name}.v2.sig`, sig, 'text/plain');
            log(`  ✓ ${item.name}.v2.sig${upSig.unchanged ? ' (déjà là, inchangé)' : ''}`);

            // Relecture par l'adresse publique, comme l'application : la signature servie, sans redirection.
            const back = await fetchImpl(`${target.readBase}/v1/updates/${APP}/files/${encodeURIComponent(item.name)}.v2.sig`, {
                redirect: 'manual',
            });
            const served = back.ok ? (await back.text()).trim() : '';
            if (served !== sig.toString('utf8').trim()) {
                throw new Error(`Relecture de ${item.name}.v2.sig sur ${target.readBase} : HTTP ${back.status}, contenu différent`);
            }
        }

        // 4. Le manifeste, en dernier : c'est lui qui annonce la version aux applications.
        if (opts.manifest) {
            const res = await fetchImpl(`${target.base}/v1/updates/${APP}/manifest`, {
                method: 'PUT',
                headers: { ...auth, 'Content-Type': 'application/json' },
                body: JSON.stringify(buildManifest(version, notes, plan), null, 2),
            });
            if (!res.ok) throw new Error(`Manifeste refusé (HTTP ${res.status}) : ${(await res.text()).slice(0, 300)}`);
            log(`✓ Manifeste v${version} publié (${plan.map((p) => p.platform).join(', ')})`);
        } else {
            log('Manifeste inchangé : la version ne sera annoncée qu’avec --manifest.');
        }
    } catch (e) {
        error(`✗ ${e.message}`);
        return 1;
    }
    return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = await publish({ argv: process.argv.slice(2) });
}
