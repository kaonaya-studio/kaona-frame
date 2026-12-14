// =============================================================================
// fontManager.js — Chantier #2 (Kaona Create v1.9)
// Gestionnaire Typographique Pro :
//   1. 14 piles typographiques Studio intégrées + Favoris ★
//   2. Import de polices personnalisées (.ttf, .otf, .woff, .woff2) avec lecture
//      automatique de la table OpenType `name`, enregistrement FontFace temps réel,
//      persistance IndexedDB et transfert binaire vers `export.worker.js` + `.kaonacreate`
//   3. Détection des polices installées sur le PC (IPC Electron + `queryLocalFonts()`)
//   4. Presets d'animations cinétiques de titres / Motion Design
// =============================================================================

const FONT_IDB_NAME = 'kaona-create-fonts-v1';
const FONT_IDB_STORE = 'fonts';
const FAV_FONTS_KEY = 'kaona:favFonts:v1';

export const PROTECTED_FONT_FAMILIES = new Set([
    'inter',
    'kaona inter',
    'system-ui',
    'sans-serif',
    'serif',
    'monospace',
    'cursive',
    'fantasy',
    'arial',
    'arial black',
    'helvetica',
    'helvetica neue',
    'segoe ui',
    'roboto',
    'times new roman',
    'courier new',
    'georgia',
    'impact',
    'jetbrains mono',
    'fira code',
    'trebuchet ms',
    'garamond',
    'didot',
    'verdana',
    'franklin gothic medium',
    'copperplate gothic bold',
]);

export const BUILTIN_FONT_OPTIONS = [
    { value: 'Inter, system-ui, sans-serif', label: 'Inter — Sans-serif Moderne', sample: 'Studio Clean', category: 'sans' },
    { value: 'Impact, "Arial Black", sans-serif', label: 'Impact — Display Condensé', sample: 'HEAVY IMPACT', category: 'display' },
    { value: 'Georgia, "Times New Roman", serif', label: 'Georgia — Serif Éditorial', sample: 'Édition Cinéma', category: 'serif' },
    { value: '"JetBrains Mono", "Fira Code", monospace', label: 'JetBrains Mono — Technique', sample: '00:12:48 // FPS', category: 'mono' },
    { value: '"Arial Black", "Helvetica Neue", Arial, sans-serif', label: 'Grotesk Brutaliste Heavy', sample: 'CLUB BRUTAL', category: 'display' },
    { value: '"Trebuchet MS", "Gill Sans", sans-serif', label: 'Humanist Cinéma Large', sample: 'WIDESCREEN', category: 'sans' },
    { value: 'Garamond, Baskerville, "Palatino Linotype", serif', label: 'Garamond — Classique 35mm', sample: 'Nouvelle Vague', category: 'serif' },
    { value: 'Didot, "Bodoni MT", "Playfair Display", Georgia, serif', label: 'Didone — Luxe & Cover Art', sample: 'VOGUE NOIR', category: 'serif' },
    { value: 'Verdana, Geneva, Tahoma, sans-serif', label: 'Neo-Wide Géométrique', sample: 'HYPER POP', category: 'sans' },
    { value: '"Courier New", Consolas, monospace', label: 'Machine à Écrire / VHS OSD', sample: 'PLAY ▶ 1998', category: 'mono' },
    { value: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive', label: ' carnet Manuscrit / Indie', sample: 'Notes & Instantanés', category: 'script' },
    { value: '"Segoe Script", "Brush Script MT", cursive', label: 'Script Calligraphique', sample: ' Midnight Tape', category: 'script' },
    { value: '"Franklin Gothic Medium", "Arial Narrow", sans-serif', label: 'Franklin — Sous-titres TV', sample: 'CAPTION PRO', category: 'sans' },
    { value: '"Copperplate Gothic Bold", Copperplate, serif', label: 'Copperplate — Affiche Prestige', sample: 'GRAND PRIX', category: 'display' },
];

export const TITLE_ANIM_PRESETS = [
    { id: 'none', label: 'Statique (Aucune)' },
    { id: 'popBounce', label: 'Pop Élastique' },
    { id: 'slideUp', label: '⬆️ Glissement Doux (Slide Up)' },
    { id: 'typewriter', label: '⌨️ Machine à Écrire' },
    { id: 'trackingExpand', label: '↔️ Expansion Cinéma (Tracking)' },
    { id: 'blurReveal', label: 'Révélation Optique Douce' },
    { id: 'glitchIn', label: 'Cyber Glitch RGB' },
];

// Runtime registries (Main thread)
const customFontsRegistry = new Map(); // familyLower -> { family, cssValue, fileName, bytes: Uint8Array, source: 'custom'|'system' }
let systemFontsCache = null;
const listeners = new Set();

function notifyListeners() {
    for (const fn of listeners) {
        try {
            fn();
        } catch {
            // Ignore listener errors
        }
    }
}

export function subscribeFontRegistry(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

export function formatFontCssFamily(family) {
    const clean = String(family || '').trim().replace(/^["']+|["']+$/g, '');
    if (!clean) return 'Inter, system-ui, sans-serif';
    if (clean.includes(',')) return clean;
    return `"${clean.replace(/"/g, '')}", Inter, system-ui, sans-serif`;
}

export function extractPrimaryFontFamily(cssValue) {
    const raw = String(cssValue || '').split(',')[0].trim().replace(/^["']+|["']+$/g, '');
    return raw || 'Inter';
}

/**
 * Lit le nom de famille typographique directement depuis la table binaire OpenType/TrueType `name`
 * d'un Uint8Array/ArrayBuffer (.ttf / .otf), ou déduit un nom propre depuis le nom de fichier.
 */
export function parseFontFamilyFromBytes(bytes, fallbackFileName = 'CustomFont.ttf') {
    const fallback = String(fallbackFileName || 'CustomFont')
        .replace(/\.[^.]+$/, '')
        .replace(/[-_]+(regular|bold|italic|medium|light|black|semibold|extrabold|variable.*)/ig, '')
        .replace(/[_-]+/g, ' ')
        .trim() || 'Custom Font';

    try {
        const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        if (u8.byteLength < 16) return fallback;
        const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        const tag0 = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
        // WOFF / WOFF2 files have compressed tables -> fallback cleanly to filename stem
        if (tag0 === 'wOFF' || tag0 === 'wOF2') return fallback;

        let sfntOffset = 0;
        if (tag0 === 'ttcf') {
            if (u8.byteLength < 16) return fallback;
            sfntOffset = view.getUint32(12, false);
        }
        if (sfntOffset + 12 > u8.byteLength) return fallback;
        const numTables = view.getUint16(sfntOffset + 4, false);
        let nameOffset = 0;
        let nameLen = 0;
        for (let i = 0; i < numTables; i++) {
            const off = sfntOffset + 12 + i * 16;
            if (off + 16 > u8.byteLength) break;
            const tag = String.fromCharCode(u8[off], u8[off + 1], u8[off + 2], u8[off + 3]);
            if (tag === 'name') {
                nameOffset = view.getUint32(off + 8, false);
                nameLen = view.getUint32(off + 12, false);
                break;
            }
        }
        if (!nameOffset || nameOffset + 6 > u8.byteLength) return fallback;
        const maxEnd = Math.min(u8.byteLength, nameOffset + nameLen);
        const count = view.getUint16(nameOffset + 2, false);
        const strBase = nameOffset + view.getUint16(nameOffset + 4, false);

        let fam16 = '';
        let fam1 = '';
        for (let i = 0; i < count; i++) {
            const rec = nameOffset + 6 + i * 12;
            if (rec + 12 > maxEnd) break;
            const platformID = view.getUint16(rec, false);
            const langID = view.getUint16(rec + 4, false);
            const nameID = view.getUint16(rec + 6, false);
            const len = view.getUint16(rec + 8, false);
            const sOff = strBase + view.getUint16(rec + 10, false);
            if ((nameID !== 1 && nameID !== 16) || len <= 0 || sOff + len > maxEnd) continue;
            let text = '';
            if (platformID === 3 || platformID === 0) {
                const chars = [];
                for (let b = 0; b + 1 < len; b += 2) {
                    const ch = view.getUint16(sOff + b, false);
                    if (ch > 0) chars.push(ch);
                }
                text = String.fromCharCode(...chars).trim();
            } else if (platformID === 1) {
                const chars = [];
                for (let b = 0; b < len; b++) chars.push(u8[sOff + b]);
                text = String.fromCharCode(...chars).trim();
            }
            if (!text || text.startsWith('.')) continue;
            const pref = platformID === 0 || langID === 0x0409 || langID === 0;
            if (nameID === 16 && (!fam16 || pref)) fam16 = text;
            if (nameID === 1 && (!fam1 || pref)) fam1 = text;
        }
        return fam16 || fam1 || fallback;
    } catch {
        return fallback;
    }
}

function openFontIdb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
        try {
            const req = indexedDB.open(FONT_IDB_NAME, 1);
            req.onupgradeneeded = () => {
                if (!req.result.objectStoreNames.contains(FONT_IDB_STORE)) {
                    req.result.createObjectStore(FONT_IDB_STORE, { keyPath: 'familyLower' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        } catch {
            resolve(null);
        }
    });
}

async function saveFontToIdb(entry) {
    const db = await openFontIdb();
    if (!db) return;
    try {
        await new Promise((resolve) => {
            const tx = db.transaction(FONT_IDB_STORE, 'readwrite');
            tx.objectStore(FONT_IDB_STORE).put({
                familyLower: entry.family.toLowerCase(),
                family: entry.family,
                fileName: entry.fileName,
                bytes: entry.bytes,
            });
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        });
    } finally {
        db.close();
    }
}

export async function removeCustomFont(family) {
    const key = String(family || '').trim().toLowerCase();
    customFontsRegistry.delete(key);
    const db = await openFontIdb();
    if (db) {
        try {
            await new Promise((resolve) => {
                const tx = db.transaction(FONT_IDB_STORE, 'readwrite');
                tx.objectStore(FONT_IDB_STORE).delete(key);
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
            });
        } finally {
            db.close();
        }
    }
    notifyListeners();
}

/**
 * Enregistre une police binaire dans `document.fonts` (ou `self.fonts` dans un Worker)
 * et optionnellement dans IndexedDB.
 */
export async function registerCustomFontBytes(bytes, fileName = 'CustomFont.ttf', { explicitFamily = null, persist = true, source = 'custom' } = {}) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    let family = (explicitFamily && String(explicitFamily).trim()) || parseFontFamilyFromBytes(u8, fileName);
    if (family && PROTECTED_FONT_FAMILIES.has(family.toLowerCase())) {
        family = `${family} (Custom)`;
    }
    const cssValue = formatFontCssFamily(family);

    // Enregistrement FontFace (DOM ou Worker)
    const fontSet = typeof document !== 'undefined' && document.fonts
        ? document.fonts
        : (typeof self !== 'undefined' && self.fonts ? self.fonts : null);
    if (fontSet && typeof FontFace !== 'undefined') {
        try {
            const copy = u8.slice().buffer;
            const face = new FontFace(family, copy);
            await face.load();
            fontSet.add(face);
        } catch {
            // Ignore FontFace errors on unsupported binary variants
        }
    }

    const entry = {
        family,
        cssValue,
        fileName: fileName || `${family}.ttf`,
        bytes: u8,
        source,
    };
    customFontsRegistry.set(family.toLowerCase(), entry);
    if (persist && source === 'custom') {
        await saveFontToIdb(entry);
    }
    notifyListeners();
    return entry;
}

export async function registerCustomFontFile(file) {
    if (!file) return null;
    const ab = await file.arrayBuffer();
    return registerCustomFontBytes(new Uint8Array(ab), file.name || 'font.ttf', { persist: true, source: 'custom' });
}

let hydratedPromise = null;
export function hydratePersistedCustomFonts() {
    if (hydratedPromise) return hydratedPromise;
    hydratedPromise = (async () => {
        const db = await openFontIdb();
        if (!db) return [];
        try {
            const rows = await new Promise((resolve) => {
                const tx = db.transaction(FONT_IDB_STORE, 'readonly');
                const req = tx.objectStore(FONT_IDB_STORE).getAll();
                req.onsuccess = () => resolve(req.result || []);
                req.onerror = () => resolve([]);
            });
            for (const row of rows) {
                if (row?.bytes && row?.family) {
                    await registerCustomFontBytes(
                        row.bytes instanceof Uint8Array ? row.bytes : new Uint8Array(row.bytes),
                        row.fileName || `${row.family}.ttf`,
                        { explicitFamily: row.family, persist: false, source: 'custom' },
                    );
                }
            }
            return getCustomFontOptions();
        } finally {
            db.close();
        }
    })();
    return hydratedPromise;
}

export function getCustomFontOptions() {
    return [...customFontsRegistry.values()]
        .filter((e) => e.source === 'custom' || e.source === 'project')
        .map((e) => ({
            value: e.cssValue,
            family: e.family,
            fileName: e.fileName,
            label: e.source === 'project' ? `✦ ${e.family} (Projet)` : `✦ ${e.family}`,
            isCustom: true,
        }));
}

/**
 * Découvre les polices installées sur le PC (Electron IPC ou Web Local Font Access API).
 */
export async function discoverSystemFonts({ forceRefresh = false } = {}) {
    if (systemFontsCache && !forceRefresh) return systemFontsCache;
    const found = new Map();

    // 1. Electron Desktop fast native font scanner
    if (typeof window !== 'undefined' && window.kaonaCreateDesktop?.listSystemFonts) {
        try {
            const list = await window.kaonaCreateDesktop.listSystemFonts();
            if (Array.isArray(list)) {
                for (const item of list) {
                    if (!item?.family) continue;
                    const key = item.family.toLowerCase();
                    if (!found.has(key)) {
                        found.set(key, {
                            family: item.family,
                            value: formatFontCssFamily(item.family),
                            label: item.family,
                            fileName: item.fileName || null,
                            isSystem: true,
                        });
                    }
                }
            }
        } catch {
            // Fallback to queryLocalFonts
        }
    }

    // 2. Browser Local Font Access API (`window.queryLocalFonts`)
    if (found.size === 0 && typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function') {
        try {
            const faces = await window.queryLocalFonts();
            for (const f of faces || []) {
                const fam = String(f?.family || '').trim();
                if (!fam || fam.startsWith('.')) continue;
                const key = fam.toLowerCase();
                if (!found.has(key)) {
                    found.set(key, {
                        family: fam,
                        value: formatFontCssFamily(fam),
                        label: fam,
                        isSystem: true,
                    });
                }
            }
        } catch {
            // Permission denied or unsupported
        }
    }

    systemFontsCache = [...found.values()].sort((a, b) => a.family.localeCompare(b.family, 'fr'));
    notifyListeners();
    return systemFontsCache;
}

export function getCachedSystemFonts() {
    return systemFontsCache || [];
}

/**
 * Ouvre le sélecteur de fichiers de polices (.ttf, .otf, .woff, .woff2) et les enregistre.
 */
export async function pickAndImportFontFiles() {
    if (typeof window !== 'undefined' && window.kaonaCreateDesktop?.chooseFiles) {
        const picked = await window.kaonaCreateDesktop.chooseFiles({ kind: 'font', multiple: true });
        if (!picked?.length) return [];
        const imported = [];
        for (const item of picked) {
            const bytes = await window.kaonaCreateDesktop.readFileBytes(item.path);
            if (bytes) {
                const entry = await registerCustomFontBytes(bytes, item.name, { persist: true, source: 'custom' });
                if (entry) imported.push(entry);
            }
        }
        return imported;
    }

    if (typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function') {
        try {
            const handles = await window.showOpenFilePicker({
                multiple: true,
                types: [{
                    description: 'Polices (.ttf, .otf, .woff2)',
                    accept: {
                        'font/ttf': ['.ttf'],
                        'font/otf': ['.otf'],
                        'font/woff2': ['.woff2'],
                        'font/woff': ['.woff'],
                    },
                }],
            });
            const imported = [];
            for (const h of handles) {
                const f = await h.getFile();
                const entry = await registerCustomFontFile(f);
                if (entry) imported.push(entry);
            }
            return imported;
        } catch (err) {
            if (err?.name === 'AbortError') return [];
        }
    }
    return null; // Caller can trigger hidden <input type="file"> fallback
}

/**
 * Collecte les binaires de toutes les polices personnalisées (ou polices système Electron)
 * utilisées par les calques du projet afin de les injecter dans `export.worker.js`
 * ou dans une archive portable `.kaonacreate`.
 */
export async function collectProjectFontPayloads(project) {
    const usedFamilies = new Set();
    for (const layer of project?.layers || []) {
        if (!layer?.fontFamily) continue;
        if (layer.kind === 'solid' || layer.kind === 'lyrics' || layer.kind === 'generator') {
            usedFamilies.add(extractPrimaryFontFamily(layer.fontFamily));
        }
    }
    const builtinPrimary = new Set(BUILTIN_FONT_OPTIONS.map((o) => extractPrimaryFontFamily(o.value).toLowerCase()));
    const payloads = [];

    for (const fam of usedFamilies) {
        const low = fam.toLowerCase();
        const custom = customFontsRegistry.get(low);
        if (custom?.bytes) {
            payloads.push({
                family: custom.family,
                fileName: custom.fileName || `${custom.family}.ttf`,
                bytes: custom.bytes.slice(),
                source: custom.source || 'custom',
            });
            continue;
        }
        if (builtinPrimary.has(low)) continue;
        // On Electron Desktop, try fetching the system font binary so OffscreenCanvas worker & .kaonacreate have it
        if (typeof window !== 'undefined' && window.kaonaCreateDesktop?.readSystemFont) {
            try {
                const sysFont = await window.kaonaCreateDesktop.readSystemFont(fam);
                if (sysFont?.bytes) {
                    const u8 = sysFont.bytes instanceof Uint8Array ? sysFont.bytes : new Uint8Array(sysFont.bytes);
                    payloads.push({
                        family: fam,
                        fileName: sysFont.fileName || `${fam}.ttf`,
                        bytes: u8,
                        source: 'system',
                    });
                }
            } catch {
                // System font stays resolved by OS in worker if available
            }
        }
    }
    return payloads;
}

export function readFavoriteFonts() {
    try {
        const raw = JSON.parse(localStorage.getItem(FAV_FONTS_KEY) || '[]');
        return new Set(Array.isArray(raw) ? raw : []);
    } catch {
        return new Set();
    }
}

export function toggleFavoriteFont(cssValue) {
    const favs = readFavoriteFonts();
    if (favs.has(cssValue)) favs.delete(cssValue);
    else favs.add(cssValue);
    try {
        localStorage.setItem(FAV_FONTS_KEY, JSON.stringify([...favs]));
    } catch {
        // Ignore storage errors
    }
    return favs;
}
