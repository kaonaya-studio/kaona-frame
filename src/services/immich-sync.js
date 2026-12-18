// Pont Hybride Mobile ↔ Bureau : Immich × Nextcloud × Kaona ID
//
// Philosophie d'architecture ("Split-Plane Sync" / Zéro-Double-Upload) :
// 1. Plan de Données (Pixels lourds : DNG ProRAW 25–75 Mo, JPEG) -> Géré par Immich & Nextcloud
//    (sauvegarde auto en Wi-Fi uniquement depuis l'iPhone, déduplication SHA-1, miniatures WebP/JPEG).
// 2. Plan de Contrôle & Recettes (Tickets légers : ~1,5 Ko JSON/XMP) -> Géré par Kaona ID
//    (/v1/me/mobile-edits). Contient l'empreinte de la photo (nom, date EXIF, dimensions, SHA-1),
//    le drapeau Pick/Favori, la note ★ et la Recette Kaona Lens (Look .cube, Halation, Grain, etc.).
// 3. Appairage automatique dans Kaona Darkroom :
//    Associe chaque photo d'Immich (ou du dossier local Nextcloud) à son Ticket de Recette Kaona ID.

import { recipeToDevelopSettings } from '../models/recipe.js';

export const SYNC_SCOPES = [
    {
        id: 'album_kaona',
        label: 'Album « Kaona Lens » uniquement (Recommandé)',
        description: 'Ne synchronise que les photos rangées dans l’album Kaona Lens sur Immich.',
    },
    {
        id: 'favorites_only',
        label: 'Favoris Immich (♥) & Picks Kaona (⚑)',
        description: 'Uniquement les photos marquées en coup de cœur sur iPhone ou retenues dans Kaona Lens.',
    },
    {
        id: 'recipe_tickets_only',
        label: 'Photos avec Ticket Recette Kaona ID actif',
        description: 'Uniquement les photos développées dans Kaona Lens ayant publié un ticket JSON (~1,5 Ko) sur Kaona ID.',
    },
    {
        id: 'recent_dng',
        label: 'Apple ProRAW / DNG récents (14 derniers jours)',
        description: 'Tous les fichiers .DNG capturés ces 14 derniers jours (idéal en réseau local LAN / Wi-Fi).',
    },
];

export const BANDWIDTH_MODES = [
    {
        id: 'smart_proxy',
        label: 'Proxy Intelligent Immich (~220 Ko) + DNG à la demande (Recommandé)',
        description: 'Charge les aperçus rapides d’Immich dans la Grille et ne récupère le DNG de 50 Mo qu’à l’ouverture dans Développement ou à l’Export.',
    },
    {
        id: 'nextcloud_local',
        label: 'Dossier local Nextcloud / NAS SMB (0 Mo de data cloud)',
        description: 'Lit les fichiers .DNG déjà synchronisés sur votre PC par Nextcloud Desktop et leur applique les recettes Kaona ID.',
    },
    {
        id: 'full_raw_wifi',
        label: 'Téléchargement DNG complet (Wi-Fi / Ethernet LAN uniquement)',
        description: 'Télécharge d’emblée les originaux DNG complets depuis le serveur Immich local.',
    },
];

export function defaultImmichSyncConfig() {
    return {
        enabled: true,
        immichUrl: '',
        apiKey: '',
        albumName: 'Kaona Lens',
        nextcloudLocalPath: '',
        syncScope: 'album_kaona',
        bandwidthMode: 'smart_proxy',
        wifiOnlyOnMobile: true,
        autoApplyKaonaRecipe: true,
        lastSyncAt: null,
    };
}

/**
 * Calcule une clé d'empreinte normalisée permettant d'appairer sans ambiguïté
 * un fichier photo (venant d'Immich ou d'un dossier local Nextcloud) avec un
 * Ticket de Recette publié par Kaona Lens sur Kaona ID.
 */
export function normalizeAssetStem(fileName = '') {
    return String(fileName || '')
        .split(/[\\/]/)
        .pop()
        .replace(/\.[^.]+$/, '')
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
}

export function matchPhotosWithRecipeTickets(assets = [], recipeTickets = []) {
    const ticketsById = new Map();
    const ticketsByChecksum = new Map();
    const ticketsByStem = new Map();

    for (const t of recipeTickets) {
        if (!t) continue;
        if (t.immichAssetId) ticketsById.set(String(t.immichAssetId), t);
        if (t.checksum) ticketsByChecksum.set(String(t.checksum), t);
        if (t.fileName) ticketsByStem.set(normalizeAssetStem(t.fileName), t);
    }

    const matched = [];
    for (const asset of assets) {
        const stem = normalizeAssetStem(asset.originalFileName || asset.fileName || '');
        const ticket = (asset.immichAssetId && ticketsById.get(String(asset.immichAssetId)))
            || (asset.checksum && ticketsByChecksum.get(String(asset.checksum)))
            || (stem && ticketsByStem.get(stem))
            || null;

        matched.push({
            asset,
            ticket,
            isPaired: !!ticket,
        });
    }

    return matched;
}

/**
 * Estime la consommation réseau selon le mode de bande passante choisi.
 */
export function estimateSyncBandwidth({ photoCount = 12, avgDngSizeMb = 48, avgProxySizeKb = 220, recipeTicketKb = 1.5, bandwidthMode = 'smart_proxy' } = {}) {
    const count = Math.max(0, Number(photoCount) || 0);
    const recipesTotalMb = (count * recipeTicketKb) / 1024;
    const fullRawTotalMb = count * avgDngSizeMb + recipesTotalMb;

    if (bandwidthMode === 'nextcloud_local') {
        return {
            mode: bandwidthMode,
            downloadMb: Number(recipesTotalMb.toFixed(2)),
            fullRawMb: Number(fullRawTotalMb.toFixed(1)),
            savedPercent: 99.9,
            explanation: `Seuls ${count} tickets JSON Kaona ID (${Math.round(count * recipeTicketKb)} Ko) transitent par l'API ; les DNG sont lus sur le disque Nextcloud local.`,
        };
    }

    if (bandwidthMode === 'smart_proxy') {
        const proxyTotalMb = (count * avgProxySizeKb) / 1024 + recipesTotalMb;
        const saved = fullRawTotalMb > 0 ? Math.max(0, (1 - proxyTotalMb / fullRawTotalMb) * 100) : 0;
        return {
            mode: bandwidthMode,
            downloadMb: Number(proxyTotalMb.toFixed(2)),
            fullRawMb: Number(fullRawTotalMb.toFixed(1)),
            savedPercent: Number(saved.toFixed(1)),
            explanation: `Aperçus Immich (${Math.round(avgProxySizeKb)} Ko/photo) + tickets JSON (${recipeTicketKb} Ko/photo) = ${proxyTotalMb.toFixed(1)} Mo au lieu de ${fullRawTotalMb.toFixed(0)} Mo (-${saved.toFixed(1)} %).`,
        };
    }

    return {
        mode: 'full_raw_wifi',
        downloadMb: Number(fullRawTotalMb.toFixed(1)),
        fullRawMb: Number(fullRawTotalMb.toFixed(1)),
        savedPercent: 0,
        explanation: `Téléchargement direct des ${count} fichiers DNG originaux (${avgDngSizeMb} Mo/photo) sur le réseau local LAN.`,
    };
}

/**
 * la clé API ne part en clair (`http://`) que vers le réseau local :
 * `localhost`, `*.local`, `*.lan`, `*.home.arpa`, un nom sans point (`nas`), une adresse IPv4
 * privée, de bouclage ou locale au lien, ou une IPv6 de bouclage, locale unique (`fc00::/7`) ou
 * locale au lien. En HTTPS, toujours. Même règle côté Rust (`roots::immich_key_transport_ok`).
 */
export function immichKeyTransportOk(url) {
    let u;
    try {
        u = new URL(String(url || ''));
    } catch {
        return false;
    }
    if (u.protocol === 'https:') return true;
    if (u.protocol !== 'http:') return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || /\.(localhost|local|lan|home\.arpa)$/.test(host)) return true;
    const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (v4) {
        const [a, b] = [Number(v4[1]), Number(v4[2])];
        return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
    }
    if (host.includes(':')) return host === '::1' || /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host);
    return !host.includes('.') && host.length > 0;
}

/**
 * Client HTTP pour l'API REST Immich (compatible Immich v1.106+ / v2).
 */
/**
 * Client de l'API Immich.
 * - Application de bureau : `rustApi(path, { method, body })` (commande `immich_api`). 
 *   La clé reste côté Rust (trousseau), elle ne passe jamais par la webview. `config.hasApiKey`
 *   dit seulement qu'une clé est enregistrée.
 * - Version web : `fetch` direct avec la clé de `config.apiKey` (voir `local-db.js`).
 */
export function createImmichClient({ config, fetchImpl, keyInUrl = true, rustApi = null } = {}) {
    const doFetch = fetchImpl || ((...a) => fetch(...a));
    const base = String(config?.immichUrl || '').replace(/\/+$/, '');
    const apiKey = rustApi ? '' : String(config?.apiKey || '').trim();

    async function callImmich(path, { method = 'GET', body } = {}) {
        if (!base) throw new Error('URL du serveur Immich non configurée');
        if (rustApi) return rustApi(path, { method, body });
        if (apiKey && !immichKeyTransportOk(base)) {
            throw new Error('Clé API Immich non envoyée : serveur public en HTTP. Utilisez une adresse HTTPS.');
        }
        const headers = { Accept: 'application/json' };
        if (apiKey) headers['x-api-key'] = apiKey;
        if (body) headers['Content-Type'] = 'application/json';
        const res = await doFetch(`${base}${path}`, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined,
        });
        if (!res.ok) {
            throw new Error(`Immich HTTP ${res.status} (${path})`);
        }
        return res.json();
    }

    return {
        baseUrl: base,
        hasCredentials: () => Boolean(base && (rustApi ? config?.hasApiKey : apiKey)),

        async ping() {
            try {
                const r = await callImmich('/api/server/ping');
                return { ok: r?.res === 'pong', version: 'v2' };
            } catch {
                const r = await callImmich('/api/server-info/ping');
                return { ok: r?.res === 'pong', version: 'v1' };
            }
        },

        async fetchCandidateAssets({ syncScope = 'album_kaona', albumName = 'Kaona Lens', limit = 50 } = {}) {
            if (syncScope === 'album_kaona') {
                const albums = await callImmich('/api/albums');
                const found = (Array.isArray(albums) ? albums : []).find(
                    (a) => String(a.albumName || '').toLowerCase() === String(albumName || 'Kaona Lens').toLowerCase(),
                );
                if (found && found.id) {
                    const detail = await callImmich(`/api/albums/${encodeURIComponent(found.id)}`);
                    return Array.isArray(detail?.assets) ? detail.assets.slice(0, limit) : [];
                }
            }

            const searchBody = {
                size: limit,
                type: 'IMAGE',
                withExif: true,
            };
            if (syncScope === 'favorites_only') {
                searchBody.isFavorite = true;
            } else if (syncScope === 'recent_dng') {
                const since = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
                searchBody.takenAfter = since;
            }

            const res = await callImmich('/api/search/metadata', {
                method: 'POST',
                body: searchBody,
            });
            const items = res?.assets?.items || (Array.isArray(res) ? res : []);
            // Normalisation et typage strict des métadonnées distantes d'Immich
            const sanitized = items.slice(0, limit).map((a) => {
                const e = a?.exifInfo || {};
                return {
                    ...a,
                    id: String(a?.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64),
                    originalFileName: String(a?.originalFileName || '').slice(0, 128),
                    fileCreatedAt: a?.fileCreatedAt ? String(a.fileCreatedAt).slice(0, 32) : null,
                    isFavorite: Boolean(a?.isFavorite),
                    exifInfo: {
                        exifImageWidth: Number.isFinite(Number(e.exifImageWidth)) ? Math.max(1, Math.min(65535, Number(e.exifImageWidth))) : 4032,
                        exifImageHeight: Number.isFinite(Number(e.exifImageHeight)) ? Math.max(1, Math.min(65535, Number(e.exifImageHeight))) : 3024,
                        fileSizeInByte: Number.isFinite(Number(e.fileSizeInByte)) ? Math.max(0, Number(e.fileSizeInByte)) : 0,
                        make: String(e.make || 'Apple').slice(0, 64),
                        model: String(e.model || 'iPhone (Kaona Lens)').slice(0, 64),
                        lensModel: String(e.lensModel || '').slice(0, 64),
                        focalLength: Number.isFinite(Number(e.focalLength)) ? Number(e.focalLength) : 24,
                        fNumber: Number.isFinite(Number(e.fNumber)) ? Number(e.fNumber) : 1.78,
                        exposureTime: String(e.exposureTime || '1/125 s').slice(0, 32),
                        iso: Number.isFinite(Number(e.iso)) ? Math.max(1, Math.min(1024000, Number(e.iso))) : 100,
                    },
                };
            });
            return sanitized;
        },

        thumbnailUrl(assetId, size = 'preview') {
            const keyParam = apiKey && keyInUrl ? `&apiKey=${encodeURIComponent(apiKey)}` : '';
            return `${base}/api/assets/${encodeURIComponent(assetId)}/thumbnail?size=${encodeURIComponent(size)}${keyParam}`;
        },

        originalUrl(assetId) {
            const keyParam = apiKey && keyInUrl ? `?apiKey=${encodeURIComponent(apiKey)}` : '';
            return `${base}/api/assets/${encodeURIComponent(assetId)}/original${keyParam}`;
        },
    };
}

/**
 * Génère une vignette SVG data-URI photoréaliste pour la simulation / démo du pont mobile
 * Kaona Lens (iPhone) × Immich × Nextcloud.
 */
function makeMobileDemoDataUri({ title, subtitle, stops, accent }) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="853" viewBox="0 0 1280 853">
        <defs>
            <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="${stops[0]}"/>
                <stop offset="52%" stop-color="${stops[1]}"/>
                <stop offset="100%" stop-color="${stops[2]}"/>
            </linearGradient>
            <radialGradient id="sun" cx="0.72" cy="0.28" r="0.46">
                <stop offset="0%" stop-color="${accent}" stop-opacity="0.92"/>
                <stop offset="45%" stop-color="${accent}" stop-opacity="0.28"/>
                <stop offset="100%" stop-color="${stops[2]}" stop-opacity="0"/>
            </radialGradient>
        </defs>
        <rect width="1280" height="853" fill="url(#bg)"/>
        <rect width="1280" height="853" fill="url(#sun)"/>
        <circle cx="920" cy="240" r="86" fill="${accent}" opacity="0.85"/>
        <path d="M0 610 Q 310 510 620 585 T 1280 540 L 1280 853 L 0 853 Z" fill="#10131a" opacity="0.72"/>
        <path d="M0 680 Q 420 595 820 650 T 1280 620 L 1280 853 L 0 853 Z" fill="#090b10" opacity="0.9"/>
        <g fill="rgba(255,255,255,0.82)" font-family="Segoe UI, sans-serif">
            <text x="54" y="770" font-size="26" font-weight="700" letter-spacing="1">${title}</text>
            <text x="54" y="804" font-size="17" fill="rgba(235,235,235,0.65)">${subtitle}</text>
        </g>
    </svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Jeu de 3 prises de vue mobiles iPhone ProRAW accompagnées de leurs Tickets de Recette Kaona ID
 * pour tester immédiatement l'appairage Immich × Nextcloud × Kaona ID dans Kaona Darkroom.
 */
export function generateSimulatedImmichMobileSyncBatch(syncScope = 'album_kaona') {
    const now = Date.now();

    const recipeTickets = [
        {
            ticketId: 'kticket-proraw-0941',
            immichAssetId: 'immich-asset-0941',
            fileName: 'IMG_0941_KAONA.DNG',
            checksum: 'sha1:8f31c9a0e21b4f01',
            capturedAt: now - 3600 * 1000 * 5,
            rating: 5,
            flag: 1,
            colorLabel: 'yellow',
            album: 'Kaona Lens',
            recipe: {
                id: 'mobile-recipe-0941',
                name: 'Recette Mobile · Ambre Doré',
                lookID: 'ambre',
                intensity: 0.88,
                grain: 0.22,
                halation: 0.36,
                blackPoint: 0.05,
                temperature: 0.16,
                tint: 0.03,
                vignette: 0.18,
                lensCharacter: 0.14,
                darkroom: {
                    exposure: 0.18,
                    contrast: 10,
                    highlights: -26,
                    shadows: 24,
                    vibrance: 14,
                },
            },
        },
        {
            ticketId: 'kticket-proraw-0942',
            immichAssetId: 'immich-asset-0942',
            fileName: 'IMG_0942_KAONA.DNG',
            checksum: 'sha1:4d92b71c3a88e102',
            capturedAt: now - 3600 * 1000 * 3,
            rating: 4,
            flag: 1,
            colorLabel: 'blue',
            album: 'Kaona Lens',
            recipe: {
                id: 'mobile-recipe-0942',
                name: 'Recette Mobile · Nocturne',
                lookID: 'azur',
                intensity: 0.92,
                grain: 0.30,
                halation: 0.54,
                blackPoint: -0.03,
                temperature: -0.18,
                tint: -0.04,
                vignette: 0.25,
                lensCharacter: 0.22,
                darkroom: {
                    exposure: -0.08,
                    contrast: 16,
                    highlights: -30,
                    shadows: 14,
                    colorGrading: {
                        shadowHue: 210,
                        shadowSat: 24,
                        highlightHue: 38,
                        highlightSat: 18,
                        balance: -10,
                    },
                },
            },
        },
        {
            ticketId: 'kticket-proraw-0943',
            immichAssetId: 'immich-asset-0943',
            fileName: 'IMG_0943_KAONA.DNG',
            checksum: 'sha1:7c19e45f9012b334',
            capturedAt: now - 3600 * 1000 * 1,
            rating: 5,
            flag: 1,
            colorLabel: 'red',
            album: 'Kaona Lens',
            recipe: {
                id: 'mobile-recipe-0943',
                name: 'Recette Mobile · Noir Reportage Poussé',
                lookID: 'noir',
                intensity: 1.0,
                grain: 0.44,
                halation: 0.16,
                blackPoint: -0.05,
                temperature: 0,
                tint: 0,
                vignette: 0.26,
                lensCharacter: 0.20,
                darkroom: {
                    exposure: 0.05,
                    contrast: 24,
                    clarity: 20,
                    texture: 14,
                },
            },
        },
    ];

    const immichAssets = [
        {
            immichAssetId: 'immich-asset-0941',
            fileName: 'IMG_0941_KAONA.DNG',
            checksum: 'sha1:8f31c9a0e21b4f01',
            width: 8064,
            height: 6048,
            fileSize: 52428800,
            dngCompression: 52546,
            cameraMake: 'Apple',
            cameraModel: 'iPhone 16 Pro (Kaona Lens)',
            lensModel: '24 mm f/1.78 Fusion Camera',
            focalLength: 24,
            aperture: 1.78,
            shutterSpeed: '1/320 s',
            iso: 64,
            isFavorite: true,
            previewUri: makeMobileDemoDataUri({
                title: 'IMG_0941_KAONA.DNG · Quais de Seine au Crépuscule',
                subtitle: 'Synchronisé via Immich (Proxy 215 Ko) + Ticket Recette Kaona ID (Ambre 88%)',
                stops: ['#1a243b', '#7c4438', '#e29849'],
                accent: '#ffbe6b',
            }),
        },
        {
            immichAssetId: 'immich-asset-0942',
            fileName: 'IMG_0942_KAONA.DNG',
            checksum: 'sha1:4d92b71c3a88e102',
            width: 8064,
            height: 6048,
            fileSize: 48234496,
            dngCompression: 52546,
            cameraMake: 'Apple',
            cameraModel: 'iPhone 16 Pro (Kaona Lens)',
            lensModel: '77 mm f/2.8 Telephoto',
            focalLength: 77,
            aperture: 2.8,
            shutterSpeed: '1/60 s',
            iso: 400,
            isFavorite: true,
            previewUri: makeMobileDemoDataUri({
                title: 'IMG_0942_KAONA.DNG · Néons Rue de Rivoli',
                subtitle: 'Synchronisé via Immich (Proxy 198 Ko) + Ticket Recette Kaona ID (Azur + Halation)',
                stops: ['#08182b', '#133b5c', '#22556e'],
                accent: '#ff5238',
            }),
        },
        {
            immichAssetId: 'immich-asset-0943',
            fileName: 'IMG_0943_KAONA.DNG',
            checksum: 'sha1:7c19e45f9012b334',
            width: 4032,
            height: 3024,
            fileSize: 29360128,
            dngCompression: 7,
            cameraMake: 'Apple',
            cameraModel: 'iPhone 16 Pro (Kaona Lens)',
            lensModel: '35 mm f/1.78 Main',
            focalLength: 35,
            aperture: 1.78,
            shutterSpeed: '1/500 s',
            iso: 125,
            isFavorite: true,
            previewUri: makeMobileDemoDataUri({
                title: 'IMG_0943_KAONA.DNG · Silhouette Pont des Arts (Noir Reportage 400)',
                subtitle: 'Synchronisé via Immich / Nextcloud + Ticket Recette Kaona ID (Noir Reportage)',
                stops: ['#121212', '#383838', '#828282'],
                accent: '#e8e8e8',
            }),
        },
    ];

    const pairs = matchPhotosWithRecipeTickets(immichAssets, recipeTickets);

    return pairs.map(({ asset, ticket }) => {
        const develop = ticket?.recipe ? recipeToDevelopSettings(ticket.recipe) : null;
        return {
            id: `immich-${asset.immichAssetId}`,
            filePath: `Immich / Nextcloud/${asset.fileName}`,
            fileName: asset.fileName,
            folder: 'Immich · Kaona Lens (Mobile)',
            format: 'DNG',
            dngCompression: asset.dngCompression,
            previewPath: asset.previewUri,
            thumbPath: asset.previewUri,
            width: asset.width,
            height: asset.height,
            fileSize: asset.fileSize,
            capturedAt: ticket?.capturedAt || now,
            addedAt: now,
            cameraMake: asset.cameraMake,
            cameraModel: asset.cameraModel,
            lensModel: asset.lensModel,
            focalLength: asset.focalLength,
            aperture: asset.aperture,
            shutterSpeed: asset.shutterSpeed,
            iso: asset.iso,
            rating: ticket?.rating ?? 0,
            flag: ticket?.flag ?? 1,
            colorLabel: ticket?.colorLabel || 'none',
            syncSource: 'immich_kaona',
            immichAssetId: asset.immichAssetId,
            syncScope,
            develop,
            history: [
                {
                    id: 'hist-mobile-kaona-lens',
                    label: ticket?.recipe ? `Prise de vue Kaona Lens (${ticket.recipe.name})` : 'Import Immich Mobile',
                    at: ticket?.capturedAt || now,
                    develop,
                },
            ],
            snapshots: [],
        };
    });
}
