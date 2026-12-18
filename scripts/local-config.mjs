// Les adresses du build, gardées hors du dépôt dans `.env.local` (ignoré par git, modèle : `.env.example`).
// Vite lit ce fichier lui-même ; ce module le lit pour les scripts Node (publication des mises à jour).
// Une variable de l'environnement a priorité sur le fichier, et une valeur vide compte comme absente.

import fs from 'node:fs';
import path from 'node:path';

/** Valeur d'une ligne `CLE=valeur` : guillemets retirés, commentaire en fin de ligne non pris en charge. */
export function parseEnvText(text) {
    const out = {};
    for (const line of String(text).split(/\r?\n/)) {
        const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
        if (!m || m[1].startsWith('#')) continue;
        out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
    return out;
}

/** `base` complété par `.env.local` de `root` (sans le fichier : `base` tel quel). */
export function localEnv(root, base = process.env) {
    const out = { ...base };
    const file = path.join(root, '.env.local');
    if (!fs.existsSync(file)) return out;
    for (const [k, v] of Object.entries(parseEnvText(fs.readFileSync(file, 'utf8')))) {
        if (!String(out[k] || '').trim() && v) out[k] = v;
    }
    return out;
}
