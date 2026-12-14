#!/usr/bin/env node
/**
 * Kaona Frame — change le numéro de version partout en une commande, le jour d'une release.
 *
 *   node scripts/bump-version.mjs 2.3.2           # écrit
 *   node scripts/bump-version.mjs 2.3.2 --dry-run # montre seulement ce qui changerait
 *
 * Fichiers : package.json, package-lock.json, src-tauri/tauri.conf.json, src-tauri/Cargo.toml,
 * src-tauri/Cargo.lock, la version affichée (src/ui/modals.js) et les tests qui la vérifient.
 * Ne crée ni tag ni commit.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const next = process.argv[2];
const dryRun = process.argv.includes('--dry-run');
if (!/^\d+\.\d+\.\d+$/.test(next || '')) {
    console.error('Usage : node scripts/bump-version.mjs <x.y.z> [--dry-run]');
    process.exit(1);
}
const current = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
if (current === next) {
    console.log(`Déjà en ${next}.`);
    process.exit(0);
}
const esc = (v) => v.replace(/\./g, '\\.');
const cur = esc(current);

// [fichier, motif (avec l'ancienne version), remplacement, nombre attendu ou null = au moins 1]
const edits = [
    ['package.json', new RegExp(`("version": ")${cur}(")`), `$1${next}$2`, 1],
    // package-lock : la racine et l'entrée "" des paquets (les 2 premières occurrences).
    ['package-lock.json', new RegExp(`("version": ")${cur}(")`, 'g'), `$1${next}$2`, 2, 2],
    ['src-tauri/tauri.conf.json', new RegExp(`("version": ")${cur}(")`), `$1${next}$2`, 1],
    ['src-tauri/Cargo.toml', new RegExp(`^(version = ")${cur}(")`, 'm'), `$1${next}$2`, 1],
    ['src-tauri/Cargo.lock', new RegExp(`(name = "kaona-darkroom"\\r?\\nversion = ")${cur}(")`), `$1${next}$2`, 1],
    ['src/ui/modals.js', new RegExp(`(version: ')${cur}(',)`), `$1${next}$2`, 1],
    ['scripts/check.mjs', new RegExp(`'${cur}'`, 'g'), `'${next}'`, null],
    ['scripts/check.mjs', new RegExp(`version = "${cur}"`, 'g'), `version = "${next}"`, null],
    // Version MSIX du Store (x.y.z.0), attendue par la suite 39 : sans cette règle, elle restait à l'ancienne.
    ['scripts/check.mjs', new RegExp(`'${cur}\\.0'`, 'g'), `'${next}.0'`, null],
    ['scripts/e2e-ui.mjs', new RegExp(cur, 'g'), next, null],
];

let failed = false;
const pending = new Map();
for (const [rel, re, repl, expected, limit] of edits) {
    const file = path.join(root, rel);
    let text = pending.get(rel) ?? fs.readFileSync(file, 'utf8');
    let count = 0;
    text = text.replace(re, (...m) => {
        count++;
        if (limit && count > limit) return m[0];
        return m[0].replace(re.global ? new RegExp(re.source, re.flags.replace('g', '')) : re, repl);
    });
    const applied = limit ? Math.min(count, limit) : count;
    if ((expected != null && applied !== expected) || applied === 0) {
        console.error(`✗ ${rel} : ${applied} remplacement(s), attendu ${expected ?? '≥ 1'}`);
        failed = true;
    } else {
        console.log(`✓ ${rel} : ${applied} remplacement(s)`);
    }
    pending.set(rel, text);
}
if (failed) {
    console.error('Rien n’a été écrit.');
    process.exit(1);
}
if (dryRun) {
    console.log(`\n(essai) ${current} → ${next} : rien n’a été écrit.`);
    process.exit(0);
}
for (const [rel, text] of pending) fs.writeFileSync(path.join(root, rel), text);
console.log(`\nVersion ${current} → ${next}. Ensuite : npm run check, cargo check, commit, tag v${next}.`);
