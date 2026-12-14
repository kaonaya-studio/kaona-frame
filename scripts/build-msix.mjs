#!/usr/bin/env node
// Paquet MSIX de Kaona Frame pour le Microsoft Store (Partner Center).
//
// Ne touche pas au build NSIS : le paquet se fait à part, dans src-tauri/target/msix/, à partir de
// l'exécutable de release `kaona-darkroom.exe`, du modèle src-tauri/msix/AppxManifest.xml et des
// assets src-tauri/msix/Assets/ (scripts/make-msix-assets.py).
//
//   node scripts/build-msix.mjs [options]
//     --skip-build                    réutilise src-tauri/target/release/kaona-darkroom.exe
//     --identity-name <Name>          Identity Name de Partner Center   (KAONA_MSIX_IDENTITY_NAME)
//     --publisher <CN=…>              Publisher de Partner Center       (KAONA_MSIX_PUBLISHER)
//     --publisher-display-name <txt>  PublisherDisplayName              (KAONA_MSIX_PUBLISHER_DISPLAY_NAME)
//     --pfx <fichier.pfx>             signe le paquet (test local uniquement : le Store re-signe)
//     --pfx-password <mdp>            mot de passe du .pfx              (KAONA_MSIX_PFX_PASSWORD)
//     --out <fichier.msix>            chemin de sortie
//
// Sans identité Partner Center, le paquet prend une identité de test (Kaonaya.KaonaFrame, CN=Kaonaya) :
// il s'installe en local une fois signé, mais Partner Center le refusera.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);

function opt(name, envName) {
    const i = argv.indexOf(`--${name}`);
    if (i !== -1 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1];
    return envName ? process.env[envName] || '' : '';
}
const flag = (name) => argv.includes(`--${name}`);

function fail(msg) {
    console.error(`✗ ${msg}`);
    process.exit(1);
}

const xml = (s) => String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Version Store : 4 nombres, le dernier à 0 (Partner Center réserve la révision). */
export function msixVersion(semver) {
    const m = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(String(semver).trim());
    if (!m) throw new Error(`version invalide pour MSIX : ${semver}`);
    const parts = m.slice(1, 4).map(Number);
    if (parts.some((n) => n > 65535)) throw new Error(`version hors limites MSIX (65535) : ${semver}`);
    return `${parts.join('.')}.0`;
}

/** Identity Name : 3 à 50 caractères, lettres, chiffres, points et tirets. */
export function validIdentityName(name) {
    return /^[A-Za-z0-9.-]{3,50}$/.test(name) && !/^\.|\.$/.test(name);
}

/** Langues de l'interface (src/services/i18n.js) en balises BCP-47, l'anglais en premier (langue par défaut). */
export function manifestLanguages(i18nSource) {
    const codes = [...i18nSource.matchAll(/\{\s*code:\s*'([a-z]{2})'/g)].map((m) => m[1]);
    const map = { en: 'en-US', zh: 'zh-Hans', pt: 'pt-PT' };
    const tags = [...new Set(codes)].map((c) => map[c] || c);
    tags.sort((a, b) => (a === 'en-US' ? -1 : b === 'en-US' ? 1 : 0));
    return tags;
}

/** Associations de fichiers de tauri.conf.json → uap:FileTypeAssociation. */
export function fileTypeAssociations(assocs) {
    const out = [];
    const seenExt = new Set();
    for (const a of assocs || []) {
        const exts = [...new Set((a.ext || []).map((e) => String(e).toLowerCase().replace(/^\./, '')))]
            .filter((e) => /^[a-z0-9]{1,16}$/.test(e) && !seenExt.has(e));
        if (!exts.length) continue;
        exts.forEach((e) => seenExt.add(e));
        const name = `kaonaframe.${exts[0]}`;
        out.push([
            '        <uap:Extension Category="windows.fileTypeAssociation">',
            `          <uap:FileTypeAssociation Name="${xml(name)}">`,
            `            <uap:DisplayName>${xml(String(a.name || exts[0]).slice(0, 200))}</uap:DisplayName>`,
            '            <uap:SupportedFileTypes>',
            ...exts.map((e) => `              <uap:FileType>.${e}</uap:FileType>`),
            '            </uap:SupportedFileTypes>',
            '          </uap:FileTypeAssociation>',
            '        </uap:Extension>',
        ].join('\n'));
    }
    return out.join('\n');
}

export function renderManifest(template, values) {
    // Le commentaire d'en-tête du modèle (qui cite les {{JETONS}}) ne va pas dans le paquet.
    const body = template.replace(/<!--[\s\S]*?-->\s*/, '');
    return body.replace(/\{\{([A-Z_]+)\}\}/g, (all, key) => {
        if (!(key in values)) throw new Error(`jeton inconnu dans AppxManifest.xml : ${all}`);
        return values[key];
    });
}

/** Dossier du SDK Windows le plus récent qui contient makeappx.exe et makepri.exe (x64). */
function findSdkBin() {
    if (process.env.WINDOWS_SDK_BIN) return process.env.WINDOWS_SDK_BIN;
    const base = path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin');
    if (!fs.existsSync(base)) return '';
    const versions = fs.readdirSync(base).filter((d) => /^10\.\d+\.\d+\.\d+$/.test(d))
        .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    for (const v of versions) {
        const dir = path.join(base, v, 'x64');
        if (['makeappx.exe', 'makepri.exe'].every((t) => fs.existsSync(path.join(dir, t)))) return dir;
    }
    return '';
}

function run(exe, args, label) {
    const res = spawnSync(exe, args, { cwd: root, stdio: 'inherit' });
    if (res.status !== 0) fail(`${label} a échoué (code ${res.status ?? res.error?.message})`);
}

async function main() {
    if (process.platform !== 'win32') fail('le paquet MSIX se construit sous Windows (SDK Windows 10/11 requis).');

    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const tauriConf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'));
    const version = msixVersion(tauriConf.version || pkg.version);

    const identityName = opt('identity-name', 'KAONA_MSIX_IDENTITY_NAME') || 'Kaonaya.KaonaFrame';
    const publisher = opt('publisher', 'KAONA_MSIX_PUBLISHER') || 'CN=Kaonaya';
    const publisherDisplayName = opt('publisher-display-name', 'KAONA_MSIX_PUBLISHER_DISPLAY_NAME') || 'Kaonaya';
    const storeIdentity = Boolean(opt('identity-name', 'KAONA_MSIX_IDENTITY_NAME') && opt('publisher', 'KAONA_MSIX_PUBLISHER'));
    if (!validIdentityName(identityName)) fail(`Identity Name invalide : ${identityName}`);
    if (!/^CN=/.test(publisher)) fail(`Publisher doit commencer par CN= (valeur de Partner Center) : ${publisher}`);

    const sdk = findSdkBin();
    if (!sdk) fail('SDK Windows introuvable (makeappx.exe + makepri.exe). Installer le Windows SDK ou définir WINDOWS_SDK_BIN.');

    // 1. Exécutable de release (frontend embarqué), sans installeur : le build NSIS n'est pas touché.
    const exeName = `${tauriConf.mainBinaryName || 'kaona-darkroom'}.exe`;
    const exePath = path.join(root, 'src-tauri', 'target', 'release', exeName);
    if (!flag('skip-build')) {
        console.log('→ Compilation de l’exécutable de release (tauri build --no-bundle)…');
        run(process.execPath, [
            path.join(root, 'node_modules/@tauri-apps/cli/tauri.js'),
            'build', '--no-bundle',
            '--config', path.join(root, 'src-tauri/tauri.release.conf.json'),
        ], 'tauri build');
    }
    if (!fs.existsSync(exePath)) fail(`exécutable absent : ${exePath} (lancer sans --skip-build)`);

    // 2. Dossier de préparation.
    const work = path.join(root, 'src-tauri', 'target', 'msix');
    const stage = path.join(work, 'stage');
    fs.rmSync(stage, { recursive: true, force: true });
    fs.mkdirSync(path.join(stage, 'Assets'), { recursive: true });
    fs.copyFileSync(exePath, path.join(stage, exeName));
    const assetsDir = path.join(root, 'src-tauri', 'msix', 'Assets');
    const assets = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.png'));
    if (!assets.length) fail('aucun asset dans src-tauri/msix/Assets (python scripts/make-msix-assets.py)');
    for (const f of assets) fs.copyFileSync(path.join(assetsDir, f), path.join(stage, 'Assets', f));

    // 3. Manifeste.
    const languages = manifestLanguages(fs.readFileSync(path.join(root, 'src', 'services', 'i18n.js'), 'utf8'));
    const description = 'Photo RAW, calques, vidéo et looks : Develop, Edit et Animate dans une seule application.';
    const manifest = renderManifest(
        fs.readFileSync(path.join(root, 'src-tauri', 'msix', 'AppxManifest.xml'), 'utf8'),
        {
            IDENTITY_NAME: xml(identityName),
            PUBLISHER: xml(publisher),
            PUBLISHER_DISPLAY_NAME: xml(publisherDisplayName),
            VERSION: version,
            EXECUTABLE: xml(exeName),
            DESCRIPTION: xml(description),
            RESOURCES: languages.map((l) => `    <Resource Language="${l}" />`).join('\n'),
            FILE_TYPE_ASSOCIATIONS: fileTypeAssociations(tauriConf.bundle?.fileAssociations),
        },
    );
    fs.writeFileSync(path.join(stage, 'AppxManifest.xml'), manifest, 'utf8');

    // 4. Index des ressources (resources.pri) : relie Assets\X.png à ses variantes scale-/targetsize-.
    const priConfig = path.join(work, 'priconfig.xml');
    run(path.join(sdk, 'makepri.exe'), ['createconfig', '/cf', priConfig, '/dq', languages.join('_'), '/pv', '10.0.0', '/o'], 'makepri createconfig');
    // Paquet unique (pas de bundle .msixbundle) : toutes les variantes restent dans resources.pri,
    // sans les resources.scale-*.pri qui ne servent qu'aux paquets de ressources d'un bundle.
    fs.writeFileSync(priConfig, fs.readFileSync(priConfig, 'utf8').replace(/\s*<packaging>[\s\S]*?<\/packaging>/, ''), 'utf8');
    run(path.join(sdk, 'makepri.exe'), ['new', '/pr', stage, '/cf', priConfig, '/mn', path.join(stage, 'AppxManifest.xml'), '/of', path.join(stage, 'resources.pri'), '/o'], 'makepri new');

    // 5. Paquet.
    const out = opt('out') || path.join(root, 'src-tauri', 'target', 'release', 'bundle', 'msix', `Kaona Frame_${tauriConf.version}_x64.msix`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    run(path.join(sdk, 'makeappx.exe'), ['pack', '/o', '/h', 'SHA256', '/d', stage, '/p', out], 'makeappx pack');

    // 6. Signature locale facultative (installation de test). Le Store re-signe le paquet soumis.
    const pfx = opt('pfx');
    if (pfx) {
        const pwd = opt('pfx-password', 'KAONA_MSIX_PFX_PASSWORD');
        run(path.join(sdk, 'signtool.exe'), ['sign', '/fd', 'SHA256', '/f', pfx, ...(pwd ? ['/p', pwd] : []), out], 'signtool sign');
    }

    const sha = crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex');
    console.log(`\n✓ Paquet MSIX : ${out}`);
    console.log(`  Version ${version} · ${identityName} · ${publisher} · ${languages.length} langues · SHA-256 ${sha}`);
    if (!storeIdentity) {
        console.log('  ⚠ Identité de test : pour Partner Center, passer --identity-name et --publisher (Identité du produit).');
    }
    if (!pfx) console.log('  Non signé : à soumettre tel quel à Partner Center (le Store signe), ou --pfx pour un test local.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main().catch((e) => fail(e?.message || String(e)));
}
