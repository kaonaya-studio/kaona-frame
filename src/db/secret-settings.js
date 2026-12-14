// Réglages qui contiennent un secret.
//
// Le jeton de session Kaona va dans le trousseau du système, par les commandes Rust `secret_get` /
// `secret_set` / `secret_delete` (src-tauri/src/secret_store.rs). La table `settings` ne garde que
// le reste de la valeur, sans le secret.
//
// La clé d'API Immich n'y passe plus : Rust la range lui-même dans le
// trousseau (`set_immich_credentials`) et l'interface ne peut plus la lire. Le champ `apiKey` est
// donc retiré de `kaona:immich_config` à chaque écriture, sauf repli explicite (`apiKeyKeyringFallback`)
// quand le trousseau est indisponible.
//
// Si le trousseau est indisponible (Linux sans Secret Service, refus de l'utilisateur), la session
// Kaona reste en mémoire seulement, comme dans les autres applis Kaona : rien
// n'en est écrit sur le disque, il faudra se reconnecter au prochain lancement. La clé Immich, elle,
// garde son repli explicite en clair. Dans les deux cas `onSecretFallback(key)` prévient l'interface
// (par défaut, l'événement `kaona:secret-fallback` sur `window`), qui l'affiche une fois.

/** Réglage → champ secret et nom de l'entrée du trousseau. */
export const SECRET_SETTINGS = Object.freeze({
    'kaona:session': Object.freeze({ field: 'token', name: 'kaona-session-token' }),
});

/** Réglages dont le secret est gardé par Rust : le champ n'est jamais écrit, sauf repli signalé. */
export const RUST_HELD_SETTINGS = Object.freeze({
    'kaona:immich_config': Object.freeze({ field: 'apiKey', fallbackFlag: 'apiKeyKeyringFallback' }),
});

function defaultSecretFallback(key) {
    try {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
            window.dispatchEvent(new CustomEvent('kaona:secret-fallback', { detail: { key } }));
        }
    } catch { /* rien à signaler sans interface */ }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function withoutField(value, field) {
    const { [field]: _omit, ...rest } = value;
    return rest;
}

/**
 * Enveloppe un accès brut aux réglages (`readRaw(key)` / `writeRaw(key, value)`) pour que les secrets
 * passent par le trousseau. `secrets` expose `get(name)`, `set(name, value)` et `delete(name)`.
 */
export function createSecretSettings({
    readRaw,
    writeRaw,
    secrets,
    warn = (msg) => console.warn(msg),
    onSecretFallback = defaultSecretFallback,
}) {
    const fellBack = (key, msg) => {
        warn(msg);
        try { onSecretFallback(key); } catch { /* l'avertissement ne bloque jamais l'écriture */ }
    };

    // Valeurs gardées pour la durée du processus quand le trousseau refuse le secret.
    const memory = new Map();

    async function keepInMemory(key, value, spec, err) {
        memory.set(key, { ...value });
        // Un ancien jeton resté dans le trousseau ne doit pas être recollé à cette session.
        try { await secrets.delete(spec.name); } catch { /* trousseau indisponible */ }
        fellBack(key, `[secrets] ${key} gardé en mémoire seulement : ${err?.message || err}`);
    }

    async function get(key, fallback = null) {
        if (memory.has(key)) return { ...memory.get(key) };
        const value = await readRaw(key, fallback);
        const spec = SECRET_SETTINGS[key];
        if (!spec || !isPlainObject(value)) return value;

        const clear = value[spec.field];
        if (typeof clear === 'string' && clear) {
            // Ancienne valeur en clair : on la déplace dans le trousseau, puis on l'efface de la table.
            try {
                await secrets.set(spec.name, clear);
                await writeRaw(key, withoutField(value, spec.field));
            } catch (err) {
                await keepInMemory(key, value, spec, err);
                await writeRaw(key, null);
            }
            return value;
        }

        try {
            const secret = await secrets.get(spec.name);
            if (typeof secret === 'string' && secret) return { ...value, [spec.field]: secret };
        } catch (err) {
            warn(`[secrets] lecture de ${key} impossible : ${err?.message || err}`);
        }
        return value;
    }

    async function set(key, value) {
        const held = RUST_HELD_SETTINGS[key];
        if (held && isPlainObject(value)) {
            const secret = value[held.field];
            if (typeof secret === 'string' && secret && value[held.fallbackFlag] === true) {
                fellBack(key, `[secrets] ${key} : trousseau indisponible, clé gardée en clair`);
                return writeRaw(key, value);
            }
            const { [held.field]: _secret, [held.fallbackFlag]: _flag, ...rest } = value;
            return writeRaw(key, rest);
        }
        const spec = SECRET_SETTINGS[key];
        if (!spec) return writeRaw(key, value);

        memory.delete(key);
        if (!isPlainObject(value)) {
            // Session effacée (déconnexion, jeton expiré) : le secret part avec elle.
            try { await secrets.delete(spec.name); } catch (err) { warn(`[secrets] effacement de ${key} impossible : ${err?.message || err}`); }
            return writeRaw(key, value);
        }

        const secret = value[spec.field];
        try {
            if (typeof secret === 'string' && secret) await secrets.set(spec.name, secret);
            else await secrets.delete(spec.name);
        } catch (err) {
            if (typeof secret !== 'string' || !secret) return writeRaw(key, value);
            await keepInMemory(key, value, spec, err);
            return writeRaw(key, null);
        }
        // Champ vide : rien de secret à retirer, la valeur est gardée telle quelle.
        return writeRaw(key, typeof secret === 'string' && secret ? withoutField(value, spec.field) : value);
    }

    return { get, set };
}
