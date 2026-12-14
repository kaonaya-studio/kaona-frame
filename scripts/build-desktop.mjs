#!/usr/bin/env node
// Compile l'application de bureau autonome Kaona Frame pour la plateforme courante :
// - Windows : exécutable autonome `src-tauri/target/release/kaona-darkroom.exe` + installeur NSIS
// - macOS (Apple Silicon / Intel) : bundle `Kaona Frame.app` dans `src-tauri/target/release/bundle/macos/`
// - Linux : paquet `.deb` / `.AppImage`

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync, execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env };
if (env.Path) env.Path = env.Path.replace(/"/g, '');
if (env.PATH) env.PATH = env.PATH.replace(/"/g, '');

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';
const isLinux = process.platform === 'linux';
const bundles = isMac
    ? ['--bundles', 'app,dmg']
    : (isWin ? ['--bundles', 'nsis'] : (isLinux ? ['--bundles', 'deb,appimage'] : []));

const targetIdx = process.argv.indexOf('--target');
const targetArgs = targetIdx >= 0 && process.argv[targetIdx + 1]
    ? ['--target', process.argv[targetIdx + 1]]
    : [];

// Certificat Developer ID (.p12) et fichier de son mot de passe, pour signer sans le trousseau :
// chemins donnés par KAONA_DEVELOPER_ID_P12 et KAONA_DEVELOPER_ID_PASSWORD_FILE. Sans eux, le trousseau.
const fromFile = (file) => {
    try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; }
};

let keychains = null;
function restoreKeychains() {
    if (!keychains) return;
    try { execFileSync('security', ['list-keychains', '-d', 'user', '-s', ...keychains]); } catch { /* ignore */ }
    keychains = null;
}

if (isMac) {
    const sh = (cmd, a) => {
        try { return execFileSync(cmd, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch { return ''; }
    };
    if (!env.APPLE_SIGNING_IDENTITY) {
        const m = sh('security', ['find-identity', '-v', '-p', 'codesigning']).match(/"(Developer ID Application: [^"]*\(([A-Z0-9]{10})\))"/);
        if (m) {
            env.APPLE_SIGNING_IDENTITY = m[1];
            env.APPLE_TEAM_ID ||= m[2];
        }
    }
    if (!env.APPLE_CERTIFICATE && env.KAONA_DEVELOPER_ID_P12) {
        try {
            env.APPLE_CERTIFICATE = fs.readFileSync(env.KAONA_DEVELOPER_ID_P12).toString('base64');
            env.APPLE_CERTIFICATE_PASSWORD = env.KAONA_DEVELOPER_ID_PASSWORD_FILE ? fromFile(env.KAONA_DEVELOPER_ID_PASSWORD_FILE) : '';
        } catch {
            console.warn('⚠ KAONA_DEVELOPER_ID_P12 illisible : signature par le trousseau.');
        }
    }
    for (const k of ['APPLE_ID', 'APPLE_PASSWORD', 'APPLE_API_KEY', 'APPLE_API_KEY_PATH', 'APPLE_API_ISSUER']) {
        delete env[k];
    }
    if (env.APPLE_CERTIFICATE) {
        const list = sh('security', ['list-keychains', '-d', 'user'])
            .split('\n').map((l) => l.trim().replace(/^"|"$/g, '')).filter(Boolean);
        if (list.length) {
            keychains = list;
            process.on('exit', restoreKeychains);
            process.on('SIGINT', () => process.exit(130));
            const empty = path.join(os.homedir(), 'Library/Keychains/kaona-empty.keychain-db');
            if (!fs.existsSync(empty)) execFileSync('security', ['create-keychain', '-p', 'kaona-empty', empty]);
            execFileSync('security', ['unlock-keychain', '-p', 'kaona-empty', empty]);
            execFileSync('security', ['set-keychain-settings', empty]);
            execFileSync('security', ['list-keychains', '-d', 'user', '-s', empty]);
        }
    }
    if (env.APPLE_SIGNING_IDENTITY) {
        console.log(`→ Signature macOS : ${env.APPLE_SIGNING_IDENTITY}`);
    }
}

console.log(`→ Compilation de Kaona Frame Desktop (${process.platform}/${process.arch})…`);
const res = spawnSync(
    process.execPath,
    [
        path.join(root, 'node_modules/@tauri-apps/cli/tauri.js'),
        'build',
        ...bundles,
        ...targetArgs,
        '--config',
        path.join(root, 'src-tauri/tauri.release.conf.json'),
    ],
    { cwd: root, env, stdio: 'inherit' },
);
restoreKeychains();

if (res.status !== 0) {
    process.exit(res.status || 1);
}

if (isWin && !process.argv.includes('--no-install')) {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const setupExe = path.join(
        root,
        'src-tauri',
        'target',
        'release',
        'bundle',
        'nsis',
        `Kaona Frame_${pkg.version}_x64-setup.exe`,
    );
    if (fs.existsSync(setupExe)) {
        console.log(`→ Installation automatique sous Windows (Menu Démarrer & associations .dng/.xmp/.cube) : ${setupExe}`);
        execFileSync(setupExe, ['/S'], { stdio: 'ignore' });
        const installDir = path.join(os.homedir(), 'AppData', 'Local', 'Kaona Frame');
        const srcIcon = path.join(root, 'src-tauri', 'icons', 'icon.ico');
        if (fs.existsSync(installDir) && fs.existsSync(srcIcon)) {
            fs.copyFileSync(srcIcon, path.join(installDir, 'icon.ico'));
        }
    }
}

// Générer automatiquement SHA256SUMS.txt pour les installeurs de la version courante (.exe, .dmg, .deb, .AppImage)
const pkgMeta = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const bundleRoot = path.join(root, 'src-tauri', 'target', 'release', 'bundle');
if (fs.existsSync(bundleRoot)) {
    const sumLines = [];
    const packages = [];
    const subDirs = ['nsis', 'dmg', 'deb', 'appimage', 'msi', 'rpm'];
    for (const sub of subDirs) {
        const dir = path.join(bundleRoot, sub);
        if (!fs.existsSync(dir)) continue;
        for (const entry of fs.readdirSync(dir)) {
            const full = path.join(dir, entry);
            if (!fs.statSync(full).isFile()) continue;
            if (!/\.(exe|dmg|deb|AppImage|msi|rpm)$/i.test(entry)) continue;
            if (pkgMeta.version && !entry.includes(pkgMeta.version)) continue;
            const digest = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
            sumLines.push(`${digest}  ${entry}`);
            packages.push(full);
        }
    }
    // Signature `<paquet>.v2.sig` (liée à la version), exigée par l'application avant d'installer
    // une mise à jour. Plus de `.sig` v1 depuis la 2.4.x (comme release.yml).
    // Clé lue dans DARKROOM_UPDATE_KEY_FILE (chemin) ou DARKROOM_UPDATE_PRIVATE_KEY ; jamais affichée.
    const keyFile = env.DARKROOM_UPDATE_KEY_FILE || null;
    if (packages.length > 0 && (keyFile || env.DARKROOM_UPDATE_PRIVATE_KEY)) {
        const { loadPrivateKey, signUpdateFiles } = await import('./sign-update.mjs');
        const written = signUpdateFiles(packages, loadPrivateKey({ keyFile }), { legacy: false });
        console.log(`→ Paquets signés (${written.length}) : fichiers .v2.sig à publier à côté de chaque paquet`);
        console.log('  Publier : node scripts/publish-update.mjs --release-version <version> [--manifest --notes "…"] <paquets>');
        console.log('  (adresse et jeton : voir scripts/publish-endpoint.mjs ; --dry-run d’abord)');
    } else if (packages.length > 0) {
        console.warn('⚠ Paquets NON signés : sans fichier .v2.sig, la mise à jour automatique les refusera.');
        console.warn('  Définir DARKROOM_UPDATE_KEY_FILE ou DARKROOM_UPDATE_PRIVATE_KEY pour signer.');
    }
    if (sumLines.length > 0) {
        const sumFile = path.join(bundleRoot, 'SHA256SUMS.txt');
        fs.writeFileSync(sumFile, `${sumLines.join('\n')}\n`, 'utf8');
        console.log(`→ Empreintes SHA-256 générées (${sumLines.length}) : ${sumFile}`);
    }
}

console.log('✓ Build Desktop autonome terminé avec succès.');
