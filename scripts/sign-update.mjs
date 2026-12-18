#!/usr/bin/env node
// Signature Ed25519 des paquets de mise à jour de Kaona Frame.
//
// Pour chaque paquet, écrit deux fichiers d'une ligne de 128 caractères hexadécimaux :
//   - `<paquet>.v2.sig` (v2.3.2 et suivantes) : signature de
//     `kaona-darkroom-update:v2:version:<version>:sha256:<empreinte hex du paquet>`. La version est liée à la
//     signature : un ancien paquet signé ne peut pas être rejoué comme une nouvelle version, et le client
//     refuse toute version qui n'est pas plus récente que la sienne. C'est le format que vérifie
//     `download_and_launch_update` (src-tauri/src/files.rs), qui télécharge `<url du paquet>.v2.sig`.
//   - `<paquet>.sig` (format v1, `kaona-darkroom-update:v1:sha256:<empreinte>`) : seulement pour que les
//     versions 2.3.1 et antérieures, qui ne connaissent que ce format, puissent passer à la 2.3.2. À retirer
//     quand plus aucune 2.3.1 ne sera en service (`--no-legacy`).
//
// Version signée : `--release-version x.y.z`, sinon celle de package.json (changée le jour de la release par
// scripts/bump-version.mjs).
//
// La clé privée (seed de 32 octets en hexadécimal) est lue, dans cet ordre :
//   1. `--key-file <chemin>` ;
//   2. la variable d'environnement `DARKROOM_UPDATE_PRIVATE_KEY`.
// Elle n'est jamais affichée. Avant d'écrire la moindre signature, le script vérifie que la clé correspond
// à `UPDATE_PUBLIC_KEY` dans files.rs : une mauvaise clé ferait refuser toutes les mises à jour.
//
// Usage :
//   node scripts/sign-update.mjs sign   [--key-file <chemin>] [--release-version x.y.z] [--no-legacy] <paquet>...
//   node scripts/sign-update.mjs verify [--release-version x.y.z] [--no-legacy] <paquet>...

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SIGNED_MESSAGE_PREFIX = 'kaona-darkroom-update:v1:sha256:';
export const RELEASE_VERSION_RE = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;

/** Message signé v2 : même format que `update_signed_message_v2` dans files.rs. */
export function signedMessageV2(version, sha256Hex) {
    if (!RELEASE_VERSION_RE.test(String(version))) throw new Error(`Version de release invalide : ${version} (x.y.z attendu)`);
    return Buffer.from(`kaona-darkroom-update:v2:version:${version}:sha256:${sha256Hex}`);
}

/** Version de package.json (celle de la release, une fois bump-version.mjs passé). */
export function packageVersion(root = ROOT) {
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
}
const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const SPKI_ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/** Clé publique embarquée dans le binaire, lue dans `src-tauri/src/files.rs`. */
export function readEmbeddedPublicKey(root = ROOT) {
    const src = fs.readFileSync(path.join(root, 'src-tauri', 'src', 'files.rs'), 'utf8');
    const block = src.match(/pub const UPDATE_PUBLIC_KEY: \[u8; 32\] = \[([^\]]*)\]/);
    const bytes = block?.[1].match(/0x[0-9a-fA-F]{2}/g);
    if (!bytes || bytes.length !== 32) throw new Error('UPDATE_PUBLIC_KEY introuvable ou invalide dans files.rs');
    return crypto.createPublicKey({
        key: Buffer.concat([SPKI_ED25519_PREFIX, Buffer.from(bytes.map((b) => parseInt(b, 16)))]),
        format: 'der',
        type: 'spki',
    });
}

function rawPublicKey(keyObject) {
    return keyObject.export({ format: 'der', type: 'spki' }).subarray(-32);
}

/** Charge la clé privée sans jamais l'afficher, et vérifie qu'elle correspond à la clé embarquée. */
export function loadPrivateKey({ keyFile = null, root = ROOT } = {}) {
    let seedHex;
    if (keyFile) {
        seedHex = fs.readFileSync(keyFile, 'utf8');
    } else if (process.env.DARKROOM_UPDATE_PRIVATE_KEY) {
        seedHex = process.env.DARKROOM_UPDATE_PRIVATE_KEY;
    } else {
        throw new Error('Clé privée absente : passer --key-file <chemin> ou définir DARKROOM_UPDATE_PRIVATE_KEY.');
    }
    seedHex = seedHex.trim();
    if (!/^[0-9a-fA-F]{64}$/.test(seedHex)) {
        throw new Error('Clé privée invalide : 64 caractères hexadécimaux attendus (seed Ed25519 de 32 octets).');
    }
    const privateKey = crypto.createPrivateKey({
        key: Buffer.concat([PKCS8_ED25519_PREFIX, Buffer.from(seedHex, 'hex')]),
        format: 'der',
        type: 'pkcs8',
    });
    const embedded = readEmbeddedPublicKey(root);
    if (!rawPublicKey(crypto.createPublicKey(privateKey)).equals(rawPublicKey(embedded))) {
        throw new Error('Cette clé privée ne correspond pas à UPDATE_PUBLIC_KEY (files.rs) : aucune signature écrite.');
    }
    return privateKey;
}

function sha256Of(filePath) {
    return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function signedMessage(filePath) {
    return Buffer.from(`${SIGNED_MESSAGE_PREFIX}${sha256Of(filePath)}`);
}

/**
 * Écrit `<paquet>.v2.sig` (liée à `version`) et, sauf `legacy: false`, `<paquet>.sig` (v1) pour chaque
 * paquet, puis relit et vérifie chaque signature.
 */
export function signUpdateFiles(files, privateKey, { root = ROOT, version = packageVersion(root), legacy = true } = {}) {
    const publicKey = readEmbeddedPublicKey(root);
    const written = [];
    for (const file of files) {
        const digest = sha256Of(file);
        const v2 = crypto.sign(null, signedMessageV2(version, digest), privateKey).toString('hex');
        fs.writeFileSync(`${file}.v2.sig`, `${v2}\n`, 'utf8');
        written.push(`${file}.v2.sig`);
        if (legacy) {
            const v1 = crypto.sign(null, signedMessage(file), privateKey).toString('hex');
            fs.writeFileSync(`${file}.sig`, `${v1}\n`, 'utf8');
            written.push(`${file}.sig`);
        }
        if (!verifyUpdateFile(file, publicKey, { version, legacy })) throw new Error(`Signature relue non valide : ${file}`);
    }
    return written;
}

function readSig(sigPath) {
    if (!fs.existsSync(sigPath)) return null;
    const sigHex = fs.readFileSync(sigPath, 'utf8').trim();
    return /^[0-9a-fA-F]{128}$/.test(sigHex) ? Buffer.from(sigHex, 'hex') : null;
}

/** Vérifie `<paquet>.v2.sig` pour `version` (et `<paquet>.sig` v1 si `legacy`) avec la clé embarquée. */
export function verifyUpdateFile(file, publicKey = readEmbeddedPublicKey(), { version = packageVersion(), legacy = true } = {}) {
    const v2 = readSig(`${file}.v2.sig`);
    if (!v2 || !crypto.verify(null, signedMessageV2(version, sha256Of(file)), publicKey, v2)) return false;
    if (!legacy) return true;
    const v1 = readSig(`${file}.sig`);
    return Boolean(v1) && crypto.verify(null, signedMessage(file), publicKey, v1);
}

function main(argv) {
    const [mode, ...rest] = argv;
    let keyFile = null;
    let version = null;
    let legacy = true;
    const files = [];
    for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--key-file') keyFile = rest[++i];
        else if (rest[i] === '--release-version') version = rest[++i];
        else if (rest[i] === '--no-legacy') legacy = false;
        else files.push(rest[i]);
    }
    version = version || packageVersion();
    if (!RELEASE_VERSION_RE.test(String(version))) {
        console.error(`Version de release invalide : ${version} (x.y.z attendu)`);
        return 2;
    }
    if (!['sign', 'verify'].includes(mode) || files.length === 0) {
        console.error('Usage : node scripts/sign-update.mjs sign [--key-file <chemin>] <paquet>... | verify <paquet>...');
        return 2;
    }
    for (const f of files) {
        if (!fs.statSync(f, { throwIfNoEntry: false })?.isFile()) {
            console.error(`Paquet introuvable : ${f}`);
            return 1;
        }
    }
    try {
        if (mode === 'sign') {
            const written = signUpdateFiles(files, loadPrivateKey({ keyFile }), { version, legacy });
            for (const w of written) console.log(`✓ signé (v${version}) : ${w}`);
            return 0;
        }
        let ok = true;
        for (const f of files) {
            const valid = verifyUpdateFile(f, undefined, { version, legacy });
            console.log(`${valid ? '✓' : '✗'} ${f}`);
            ok &&= valid;
        }
        return ok ? 0 : 1;
    } catch (e) {
        console.error(`✗ ${e.message}`);
        return 1;
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    process.exitCode = main(process.argv.slice(2));
}
