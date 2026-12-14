// Typage d'une fiche photo à la frontière du catalogue.
//
// Une fiche peut venir d'un serveur Immich, des EXIF d'un fichier, d'un catalogue importé ou d'une base
// modifiée à la main. SQLite accepte du texte dans une colonne numérique : sans ce typage, un champ comme
// `width` ou `iso` peut contenir du balisage, affiché tel quel par les écrans qui le croient numérique.
// Les champs de texte libre (nom de fichier, appareil, objectif) restent du texte et sont échappés à l'affichage.

const NUMERIC_FIELDS = {
    // champ: valeur de repli quand la donnée n'est pas un nombre fini
    width: 0,
    height: 0,
    fileSize: 0,
    capturedAt: 0,
    addedAt: 0,
    updatedAt: 0,
    rating: 0,
    flag: 0,
    focalLength: null,
    aperture: null,
    iso: null,
    dngCompression: null,
    gpsLat: null,
    gpsLon: null,
};

const COLOR_LABEL_RE = /^[a-z]{1,16}$/;
// Vitesse d'obturation textuelle : chiffres, fraction, séparateur décimal et unité « s ».
const SHUTTER_UNSAFE_CHARS = /[^0-9/., s]/gi;

function finiteNumber(value, fallback) {
    if (value === null || value === undefined || value === '') return fallback;
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(n) ? n : fallback;
}

/**
 * Renvoie la fiche avec ses champs numériques ramenés à des nombres finis (ou à leur valeur de repli),
 * une vitesse d'obturation inerte et une étiquette de couleur valide. Les autres champs sont conservés.
 * Les champs absents de la fiche ne sont pas ajoutés.
 */
export function normalizePhotoRecord(photo) {
    if (!photo || typeof photo !== 'object') return photo;
    const out = { ...photo };
    for (const [field, fallback] of Object.entries(NUMERIC_FIELDS)) {
        if (field in out) out[field] = finiteNumber(out[field], fallback);
    }
    if ('shutterSpeed' in out) {
        const s = out.shutterSpeed;
        if (typeof s === 'number') out.shutterSpeed = Number.isFinite(s) ? s : '';
        else out.shutterSpeed = String(s ?? '').replace(SHUTTER_UNSAFE_CHARS, '').trim().slice(0, 16);
    }
    if ('colorLabel' in out && !COLOR_LABEL_RE.test(String(out.colorLabel ?? ''))) out.colorLabel = 'none';
    return out;
}
