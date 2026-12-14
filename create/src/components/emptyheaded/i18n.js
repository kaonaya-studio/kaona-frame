// =============================================================================
// i18n.js — Multilingual Runtime & Installer/OS Locale Detector for Kaona Create
// Pure JavaScript (zero JSX) so Node/TSX test suites and Web/Electron share it.
// =============================================================================

import { useSyncExternalStore } from 'react';
import {
    SUPPORTED_LANGUAGES,
    NSIS_LCID_TO_LANG,
    UI_DICTIONARIES,
    VISUAL_CATEGORY_I18N,
    AUDIO_CATEGORY_I18N,
    FR_TO_EN_PHRASES,
} from './i18nCatalog';

export { SUPPORTED_LANGUAGES, NSIS_LCID_TO_LANG };

export const LANG_STORAGE_KEY = 'kaona:locale';
export const LEGACY_LANG_STORAGE_KEY = 'kaona-create:lang';
export const VISUALS_LEGACY_LANG_KEY = 'visuals-lang';
export const DEFAULT_FALLBACK_LANG = 'en';

export const LANG_CODES = SUPPORTED_LANGUAGES.map((l) => l.code);
const LANG_SET = new Set(LANG_CODES);
const LANG_META_BY_CODE = Object.fromEntries(SUPPORTED_LANGUAGES.map((l) => [l.code, l]));

/**
 * Normalizes a raw locale string or Windows NSIS LCID (e.g. '1036', 'fr-FR',
 * 'en_US', 'zh-Hans-CN', 'pt-BR') into a supported 2-letter language code,
 * or returns null when unrecognized.
 */
export function normalizeLocaleToLang(raw) {
    if (raw == null) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;

    if (NSIS_LCID_TO_LANG[trimmed]) {
        return NSIS_LCID_TO_LANG[trimmed];
    }

    const lower = trimmed.toLowerCase().replace(/_/g, '-');
    if (LANG_SET.has(lower)) return lower;

    const primary = lower.split('-')[0];
    if (LANG_SET.has(primary)) return primary;

    // Common ISO-639-2 / regional aliases
    const aliasMap = {
        eng: 'en', fra: 'fr', fre: 'fr', spa: 'es', deu: 'de', ger: 'de',
        ita: 'it', por: 'pt', nld: 'nl', dut: 'nl', pol: 'pl', tur: 'tr',
        rus: 'ru', ara: 'ar', swe: 'sv', jpn: 'ja', kor: 'ko', zho: 'zh', chi: 'zh',
        chs: 'zh', cht: 'zh',
    };
    return aliasMap[primary] || null;
}

/**
 * Detects the best language from:
 *   1. Installer language (NSIS `installer-lang.txt` / Registry via Electron)
 *   2. Operating System preferred language (Electron `getPreferredSystemLanguages` / `getLocale`)
 *   3. Browser `navigator.languages` / `navigator.language`
 *   4. Base software default: `'en'` (English)
 */
export function detectSystemLanguage(overrideSources = null) {
    const candidates = [];

    if (overrideSources && typeof overrideSources === 'object') {
        if (overrideSources.installerLocale) candidates.push(overrideSources.installerLocale);
        if (Array.isArray(overrideSources.preferredLanguages)) candidates.push(...overrideSources.preferredLanguages);
        if (overrideSources.osLocale) candidates.push(overrideSources.osLocale);
        if (Array.isArray(overrideSources.navigatorLanguages)) candidates.push(...overrideSources.navigatorLanguages);
        if (overrideSources.navigatorLanguage) candidates.push(overrideSources.navigatorLanguage);
    } else {
        try {
            const desktop = typeof window !== 'undefined' ? window.kaonaCreateDesktop : null;
            const sysInfo = desktop?.getSystemLocale?.();
            if (sysInfo && typeof sysInfo === 'object') {
                if (sysInfo.installerLocale) candidates.push(sysInfo.installerLocale);
                if (Array.isArray(sysInfo.preferredLanguages)) candidates.push(...sysInfo.preferredLanguages);
                if (sysInfo.osLocale) candidates.push(sysInfo.osLocale);
            } else if (typeof sysInfo === 'string' && sysInfo) {
                candidates.push(sysInfo);
            }
        } catch {
            // Ignore desktop bridge error
        }

        try {
            if (typeof navigator !== 'undefined') {
                if (Array.isArray(navigator.languages)) candidates.push(...navigator.languages);
                if (navigator.language) candidates.push(navigator.language);
            }
        } catch {
            // Ignore navigator error in headless/Node environments
        }
    }

    for (const cand of candidates) {
        const mapped = normalizeLocaleToLang(cand);
        if (mapped) return mapped;
    }

    return DEFAULT_FALLBACK_LANG;
}

let memoryPref = null;
const listeners = new Set();

function readStoredPref() {
    if (memoryPref) return memoryPref;
    try {
        if (typeof localStorage !== 'undefined') {
            const saved = localStorage.getItem(LANG_STORAGE_KEY)
                ?? localStorage.getItem(LEGACY_LANG_STORAGE_KEY)
                ?? localStorage.getItem(VISUALS_LEGACY_LANG_KEY);
            if (saved === 'auto' || LANG_SET.has(saved)) {
                memoryPref = saved;
                if (localStorage.getItem(LANG_STORAGE_KEY) !== saved) {
                    localStorage.setItem(LANG_STORAGE_KEY, saved);
                }
                return saved;
            }
        }
    } catch {
        // Ignore storage error
    }
    memoryPref = 'auto';
    return 'auto';
}

function syncDocumentLangAttr() {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const code = getEffectiveLang();
    const meta = LANG_META_BY_CODE[code] || LANG_META_BY_CODE.en;
    document.documentElement.lang = code;
    document.documentElement.dir = meta.dir || 'ltr';
}

export function getLangPreference() {
    return readStoredPref();
}

export function getEffectiveLang() {
    const pref = readStoredPref();
    if (pref && pref !== 'auto' && LANG_SET.has(pref)) {
        return pref;
    }
    return detectSystemLanguage();
}

export function setLangPreference(nextPref) {
    const clean = nextPref === 'auto' || LANG_SET.has(nextPref) ? nextPref : 'auto';
    memoryPref = clean;
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(LANG_STORAGE_KEY, clean);
        }
    } catch {
        // Ignore storage error
    }
    syncDocumentLangAttr();
    for (const fn of listeners) {
        try {
            fn();
        } catch {
            // Ignore subscriber error
        }
    }
}

export function subscribeI18n(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

// Langue changée ailleurs : autre onglet, ou Frame (public/frame-embed.js recopie `kaona:locale`
// dans le stockage du studio puis émet cet événement). La préférence gardée en mémoire est relue.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('storage', (event) => {
        if (event.key !== null && event.key !== LANG_STORAGE_KEY) return;
        memoryPref = null;
        syncDocumentLangAttr();
        for (const fn of listeners) fn();
    });
}

// Initialize document attributes on load in browser
if (typeof document !== 'undefined') {
    syncDocumentLangAttr();
}

export function interpolate(template, vars) {
    if (!vars || typeof template !== 'string') return template;
    return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : `{${k}}`));
}

/**
 * Translates a UI key in the active (or specified) language, falling back to English (`'en'`).
 */
export function t(key, vars = null, langOverride = null) {
    const lang = langOverride && LANG_SET.has(langOverride) ? langOverride : getEffectiveLang();
    const dict = UI_DICTIONARIES[lang] || UI_DICTIONARIES.en;
    const raw = dict[key] ?? UI_DICTIONARIES.en[key] ?? key;
    return vars ? interpolate(raw, vars) : raw;
}

/**
 * Bilingual / fallback inline helper: returns `frText` when the active language is French,
 * and `enText` for English & international users (unless an optional `key` is found in `UI_DICTIONARIES[lang]`).
 */
export function tx(frText, enText, vars = null, langOverride = null) {
    const lang = langOverride && LANG_SET.has(langOverride) ? langOverride : getEffectiveLang();
    const chosen = lang === 'fr' ? frText : (enText ?? frText);
    return vars ? interpolate(chosen, vars) : chosen;
}

/**
 * Translates shader / DSP effect names, parameter labels, blend modes, and presets.
 */
export function trLabel(rawLabel, langOverride = null) {
    if (!rawLabel || typeof rawLabel !== 'string') return rawLabel || '';
    const lang = langOverride && LANG_SET.has(langOverride) ? langOverride : getEffectiveLang();
    if (lang === 'fr') return rawLabel;
    if (FR_TO_EN_PHRASES[rawLabel]) return FR_TO_EN_PHRASES[rawLabel];
    const trimmed = rawLabel.trim();
    if (FR_TO_EN_PHRASES[trimmed]) return FR_TO_EN_PHRASES[trimmed];
    return rawLabel;
}

export function trVisualCategory(catId, fallbackLabel = '', langOverride = null) {
    const lang = langOverride && LANG_SET.has(langOverride) ? langOverride : getEffectiveLang();
    const entry = VISUAL_CATEGORY_I18N[catId];
    if (!entry) return trLabel(fallbackLabel, lang);
    return entry[lang] || entry.en || fallbackLabel;
}

export function trAudioCategory(catId, fallbackLabel = '', langOverride = null) {
    const lang = langOverride && LANG_SET.has(langOverride) ? langOverride : getEffectiveLang();
    const entry = AUDIO_CATEGORY_I18N[catId];
    if (!entry) return trLabel(fallbackLabel, lang);
    return entry[lang] || entry.en || fallbackLabel;
}

export function getBcp47Locale(langOverride = null) {
    const lang = langOverride && LANG_SET.has(langOverride) ? langOverride : getEffectiveLang();
    return LANG_META_BY_CODE[lang]?.bcp47 || 'en-US';
}

export function getLanguageMeta(code) {
    return LANG_META_BY_CODE[code] || LANG_META_BY_CODE.en;
}

function getSnapshotString() {
    return `${readStoredPref()}|${getEffectiveLang()}`;
}

/**
 * Reactive React hook for Kaona Create components.
 */
export function useI18n() {
    const snap = useSyncExternalStore(subscribeI18n, getSnapshotString, () => 'auto|en');
    const [pref, lang] = snap.split('|');
    const detectedLang = detectSystemLanguage();
    const meta = getLanguageMeta(lang);

    return {
        lang,
        pref,
        detectedLang,
        detectedMeta: getLanguageMeta(detectedLang),
        meta,
        dir: meta.dir || 'ltr',
        bcp47: meta.bcp47 || 'en-US',
        isFr: lang === 'fr',
        setLang: setLangPreference,
        t: (key, vars) => t(key, vars, lang),
        tx: (frStr, enStr, vars) => tx(frStr, enStr, vars, lang),
        trLabel: (raw) => trLabel(raw, lang),
        trVisualCategory: (id, fb) => trVisualCategory(id, fb, lang),
        trAudioCategory: (id, fb) => trAudioCategory(id, fb, lang),
    };
}
