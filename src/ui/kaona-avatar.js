/**
 * Avatar Kaona ID de la barre du haut.
 *
 * - Photo de profil si le compte en a une (champ à brancher côté API : `avatarUrl`, `avatar_url`
 *   ou `picture`, le premier présent l'emporte ; seules les URL https: et data:image/ sont acceptées).
 * - Sinon, un dégradé de couleur stable, calculé à partir de l'identifiant du compte.
 * - Personne de connecté : une silhouette sur fond neutre.
 */
import { iconSvg } from './icons.js';

const escapeAttr = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** Hachage FNV-1a 32 bits (stable, sans dépendance). */
function hashString(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
}

/** Dégradé déterministe pour un compte sans photo. */
export function avatarGradientFor(seed) {
    const h = hashString(String(seed || 'kaona'));
    const hue1 = h % 360;
    const hue2 = (hue1 + 40 + ((h >>> 9) % 80)) % 360;
    const angle = 120 + ((h >>> 17) % 120);
    return `linear-gradient(${angle}deg, hsl(${hue1} 70% 62%), hsl(${hue2} 65% 42%))`;
}

export function avatarUrlFor(user) {
    const raw = user?.avatarUrl || user?.avatar_url || user?.picture || '';
    const url = String(raw).trim();
    if (/^https:\/\//i.test(url) || /^data:image\/(png|jpe?g|webp|gif|svg\+xml);/i.test(url)) return url;
    return '';
}

export function renderKaonaAvatarHtml(user) {
    if (!user) {
        return `<span class="k-avatar k-avatar--empty" aria-hidden="true">${iconSvg('user', { size: 15 })}</span>`;
    }
    const url = avatarUrlFor(user);
    if (url) {
        return `<span class="k-avatar k-avatar--photo" aria-hidden="true"><img src="${escapeAttr(url)}" alt="" draggable="false" referrerpolicy="no-referrer" /></span>`;
    }
    const seed = user.id || user.email || user.handle || 'kaona';
    return `<span class="k-avatar k-avatar--gradient" aria-hidden="true" style="background:${avatarGradientFor(seed)}"></span>`;
}
