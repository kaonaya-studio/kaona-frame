// Icônes SVG du studio Motion : le même jeu que Kaona Frame (src/ui/icons.js, grille 24 px,
// trait 1,6), pour remplacer les émojis d'origine de Kaona Create.
import { iconForGlyph, iconSvg } from '../../../../src/ui/icons.js';

/** Nom d'icône pour `name` (nom direct) ou `glyph` (ancien émoji d'un libellé ou d'un preset). */
export function studioIconName(name, glyph) {
    if (name) return name;
    if (!glyph) return null;
    return iconForGlyph(String(glyph).trim());
}

/**
 * `<StudioIcon name="palette" />` ou `<StudioIcon glyph="🎨" />`. Sans correspondance, rien
 * n'est affiché (l'émoji n'est jamais rendu tel quel).
 */
export function StudioIcon({ name = null, glyph = null, size = 14, className = '', title = undefined }) {
    const resolved = studioIconName(name, glyph);
    if (!resolved) return null;
    const html = iconSvg(resolved, { size });
    if (!html) return null;
    return (
        <span
            className={`k-studio-icon inline-flex shrink-0 items-center justify-center align-[-2px] ${className}`}
            aria-hidden={title ? undefined : 'true'}
            title={title}
            dangerouslySetInnerHTML={{ __html: html }}
        />
    );
}
