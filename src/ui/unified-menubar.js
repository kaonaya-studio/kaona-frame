/**
 * Barre de Menus Unifiée Multi-Plateforme (Windows, macOS, Ubuntu Linux, Web)
 * + Raccourcis adaptatifs (`Ctrl+` vs `⌘`), Évaluateur mathématique d'unités (`px`, `%`, `mm`, `cm`, `in`),
 *   Scrubby Sliders (`Alt` précision / `Shift` rapide) et Échelle d'interface HiDPI (`75 % – 200 %`).
 */

import { t, getCurrentLanguage } from '../services/i18n.js';

const isFrenchUi = () => getCurrentLanguage() === 'fr';

export const UI_SCALE_STORAGE_KEY = 'kaona:uiScale';

/**
 * Détecte de manière fiable l'OS d'exécution (`'macos' | 'linux' | 'windows'`).
 */
export function detectRuntimeOs(platformObj = null) {
    const explicit = String(platformObj?.os || '').toLowerCase();
    if (explicit === 'macos' || explicit === 'darwin' || explicit === 'mac') return 'macos';
    if (explicit === 'linux' || explicit === 'ubuntu') return 'linux';
    if (explicit === 'windows' || explicit === 'win32') return 'windows';

    if (typeof navigator !== 'undefined') {
        const ua = `${navigator.userAgent || ''} ${navigator.platform || ''}`;
        if (/Mac|iPod|iPhone|iPad/i.test(ua)) return 'macos';
        if (/Linux|Ubuntu|X11|Wayland/i.test(ua)) return 'linux';
    }
    return 'windows';
}

export function isMacOs(platformObj = null) {
    return detectRuntimeOs(platformObj) === 'macos';
}

export function isLinuxOs(platformObj = null) {
    return detectRuntimeOs(platformObj) === 'linux';
}

/**
 * Retourne `true` si le modificateur principal de la plateforme est pressé (`⌘` sur macOS, `Ctrl` sur Windows/Ubuntu).
 */
export function isPrimaryModEvent(e, platformObj = null) {
    if (!e) return false;
    if (isMacOs(platformObj)) {
        return Boolean(e.metaKey);
    }
    return Boolean(e.ctrlKey || e.metaKey);
}

/**
 * Geste classique d'édition pour redimensionner / durcir le pinceau en direct sur le canevas :
 * - Windows & Ubuntu Linux : `Ctrl + Alt + Clic-droit glissé` (ou `Ctrl + Alt + Clic-gauche` en secours trackpad)
 * - macOS : `Ctrl + Option (Alt) + Clic-gauche glissé` (ou Clic-droit)
 */
export function isBrushLiveResizeGesture(e, platformObj = null) {
    if (!e) return false;
    const os = detectRuntimeOs(platformObj);
    const hasCtrlAlt = Boolean(e.ctrlKey && e.altKey);
    if (!hasCtrlAlt) return false;
    const isRight = e.button === 2 || (typeof e.buttons === 'number' && (e.buttons & 2) === 2);
    const isLeft = e.button === 0 || (typeof e.buttons === 'number' && (e.buttons & 1) === 1);
    if (os === 'macos') {
        return isLeft || isRight;
    }
    return isRight;
}

/**
 * Formate un raccourci canonique (`Mod+Shift+S`, `Mod+Alt+I`, `Shift+F5`, `Del`) selon l'OS cible.
 */
export function formatPlatformShortcut(spec, os = 'windows') {
    if (!spec) return '';
    const isMac = os === 'macos';
    const parts = String(spec).split('+').map((p) => p.trim()).filter(Boolean);
    if (isMac) {
        const symbols = [];
        for (const p of parts) {
            const low = p.toLowerCase();
            if (low === 'ctrl') symbols.push('⌃');
            else if (low === 'alt' || low === 'opt' || low === 'option') symbols.push('⌥');
            else if (low === 'shift') symbols.push('⇧');
            else if (low === 'mod' || low === 'cmd') symbols.push('⌘');
            else if (low === 'del' || low === 'delete' || low === 'backspace') symbols.push('⌫');
            else if (low === 'esc' || low === 'escape') symbols.push('⎋');
            else symbols.push(p.toUpperCase());
        }
        return symbols.join('');
    }
    return parts
        .map((p) => {
            const low = p.toLowerCase();
            if (low === 'mod' || low === 'cmd' || low === 'ctrl') return 'Ctrl';
            if (low === 'alt' || low === 'opt' || low === 'option') return 'Alt';
            if (low === 'shift') return 'Shift';
            if (low === 'del' || low === 'delete') return isFrenchUi() ? 'Suppr' : 'Del';
            if (low === 'esc' || low === 'escape') return isFrenchUi() ? 'Échap' : 'Esc';
            return p.length === 1 ? p.toUpperCase() : p;
        })
        .join('+');
}

/**
 * Convertit une valeur accompagnée d'une unité (`px`, `%`, `mm`, `cm`, `in`, `pt`) en pixels.
 */
function convertTokenWithUnitToPx(num, unit, { dpi = 300, basePx = 1920 } = {}) {
    const safeDpi = Math.max(1, Number(dpi) || 300);
    const u = String(unit || 'px').toLowerCase();
    if (u === 'px' || u === '') return num;
    if (u === '%') return (num / 100) * (Number(basePx) || 100);
    if (u === 'in' || u === 'po') return num * safeDpi;
    if (u === 'cm') return (num / 2.54) * safeDpi;
    if (u === 'mm') return (num / 25.4) * safeDpi;
    if (u === 'pt') return (num / 72) * safeDpi;
    return num;
}

/**
 * Évaluateur arithmétique sécurisé sans `eval()` pour les champs numériques de l'application
 * (`1920/2`, `50%`, `210mm`, `10cm + 24px`, `8.5in`).
 */
export function evalNumericUnitExpression(rawInput, options = {}) {
    const { dpi = 300, basePx = 1920, min = -1e9, max = 1e9, fallback = null } = options;
    if (typeof rawInput === 'number' && Number.isFinite(rawInput)) {
        return Math.max(min, Math.min(max, rawInput));
    }
    if (typeof rawInput !== 'string') return fallback;
    const cleaned = rawInput.trim().replace(/,/g, '.');
    if (!cleaned) return fallback;

    // Remplacer chaque nombre suivi éventuellement d'une unité (`210mm`, `50%`, `8.5in`) par sa valeur en px/base
    const normalized = cleaned.replace(
        /(\d+(?:\.\d+)?|\.\d+)\s*(px|%|mm|cm|in|po|pt)?/gi,
        (_m, numStr, unitStr) => {
            const val = parseFloat(numStr);
            if (!Number.isFinite(val)) return '0';
            const converted = convertTokenWithUnitToPx(val, unitStr || '', { dpi, basePx });
            return String(converted);
        },
    );

    // Validation stricte : seuls chiffres, points, espaces, parenthèses et opérateurs `+ - * /` sont autorisés
    if (!/^[0-9.+\-*/()\s]+$/.test(normalized)) {
        return fallback;
    }

    const tokens = normalized.match(/(\d+(?:\.\d+)?|\.\d+|[+\-*/()])/g);
    if (!tokens || !tokens.length) return fallback;

    let pos = 0;
    function parseExpr() {
        let left = parseTerm();
        while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
            const op = tokens[pos++];
            const right = parseTerm();
            left = op === '+' ? left + right : left - right;
        }
        return left;
    }
    function parseTerm() {
        let left = parseFactor();
        while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
            const op = tokens[pos++];
            const right = parseFactor();
            if (op === '*') left *= right;
            else left = right === 0 ? NaN : left / right;
        }
        return left;
    }
    function parseFactor() {
        if (pos >= tokens.length) return NaN;
        const tok = tokens[pos];
        if (tok === '+') {
            pos++;
            return parseFactor();
        }
        if (tok === '-') {
            pos++;
            return -parseFactor();
        }
        if (tok === '(') {
            pos++;
            const val = parseExpr();
            if (tokens[pos] === ')') pos++;
            return val;
        }
        pos++;
        return parseFloat(tok);
    }

    const result = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(result)) {
        return fallback;
    }
    return Math.max(min, Math.min(max, result));
}

/**
 * Gestion de l'échelle d'interface (`75 %` à `200 %`) persistée dans `localStorage`.
 */
export function getUiScale() {
    try {
        if (typeof localStorage !== 'undefined') {
            const raw = Number(localStorage.getItem(UI_SCALE_STORAGE_KEY));
            if (Number.isFinite(raw) && raw >= 75 && raw <= 200) {
                return Math.round(raw);
            }
        }
    } catch {
        // Headless test fallback
    }
    return 100;
}

export function applyUiScale(scalePct = 100) {
    const clamped = Math.max(75, Math.min(200, Math.round(Number(scalePct) || 100)));
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(UI_SCALE_STORAGE_KEY, String(clamped));
        }
    } catch {
        // Ignore storage error
    }
    if (typeof document !== 'undefined' && document.documentElement) {
        const factor = clamped / 100;
        document.documentElement.style.setProperty('--k-ui-scale', String(factor));
        document.documentElement.style.fontSize = `${Math.round(14 * factor * 100) / 100}px`;
    }
    return clamped;
}

/**
 * Construit l'arbre complet des 10 menus supérieurs (« Fichier · Édition · Image · Calque · Texte · Sélection · Filtre · Affichage · Fenêtre · Aide »).
 */
// Libellés anglais des menus (le code garde le français). La traduction mot à mot de l'interface
// donnait du franglais (« Open un document multi-layers ») : chaque entrée a sa vraie version.
// Les autres langues que le français reçoivent l'anglais.
const MENU_LABELS_EN = new Map([
    ['Accentuation…', 'Sharpen…'],
    ['Ajout de bruit…', 'Add Noise…'],
    ['Ajuster à la fenêtre', 'Fit on Screen'],
    ['Aligner les calques sélectionnés : Bord gauche', 'Align Selected Layers: Left Edges'],
    ['Aligner les calques sélectionnés : Centres horizontaux', 'Align Selected Layers: Horizontal Centers'],
    ['Aligner les calques sélectionnés : Centres verticaux', 'Align Selected Layers: Vertical Centers'],
    ['Annuler', 'Undo'],
    ['Aplatir l’image', 'Flatten Image'],
    ['Assembleur de Panorama Multi-Vues…', 'Panorama Stitcher…'],
    ['Associer dans un groupe', 'Group Layers'],
    ['Calque de réglage : Courbe de transfert de dégradé…', 'Adjustment Layer: Gradient Map…'],
    ['Calque de réglage : Courbes (Spline & Crayon)…', 'Adjustment Layer: Curves…'],
    ['Calque de réglage : Niveaux (3 pipettes)…', 'Adjustment Layer: Levels…'],
    ['Calque de réglage : Teinte / Saturation…', 'Adjustment Layer: Hue/Saturation…'],
    ['Ciel (Isolation automatique)', 'Sky'],
    ['Constructeur d’Albums Intelligents…', 'Smart Album Builder…'],
    ['Contour progressif (Feather)…', 'Feather…'],
    ['Convertir en Objet dynamique', 'Convert to Smart Object'],
    ['Créer / Libérer le masque d’écrêtage', 'Create / Release Clipping Mask'],
    ['Dilater / Contracter la sélection…', 'Expand / Contract Selection…'],
    ['Distribuer horizontalement à intervalles égaux', 'Distribute Horizontally'],
    ['Distribuer verticalement à intervalles égaux', 'Distribute Vertically'],
    ['Dupliquer le calque', 'Duplicate Layer'],
    ['Déformation cylindrique 5 poignées (Packaging)…', 'Cylinder Warp (Packaging)…'],
    ['Déformation par épingles…', 'Pin Warp…'],
    ['Déformer le texte en direct (Arc, Arche, Drapeau, Vague, Poisson)…', 'Warp Text (Arc, Arch, Flag, Wave, Fish)…'],
    ['Désélectionner', 'Deselect'],
    ['Empilement de netteté (Focus Stacking)…', 'Focus Stacking…'],
    ['Enregistrer sous (.PSD / .PSB / .TIFF Calques / .ORA)…', 'Save As (.PSD / .PSB / Layered .TIFF / .ORA)…'],
    ['Envoyer les calques vers Animate…', 'Send Layers to Animate…'],
    ['Exporter… (JPEG / PNG / TIFF 16-bit / Ultra HDR)', 'Export… (JPEG / PNG / 16-bit TIFF / Ultra HDR)'],
    ['Fenêtre Moniteur Secondaire (Loupe / Comparaison)', 'Secondary Display (Loupe / Compare)'],
    ['Filtre RAW…', 'RAW Filter…'],
    ['Flou gaussien…', 'Gaussian Blur…'],
    ['Fluidité…', 'Fluid Warp…'],
    ['Lueur profonde', 'Wide Glow'],
    ['Fusion HDR Multi-Exposition (Anti-fantômes)…', 'HDR Merge (Deghosting)…'],
    ['Fusionner avec le calque inférieur', 'Merge Down'],
    ['Fusionner les visibles en copie (Stamp Visible)', 'Stamp Visible'],
    ['Galerie de filtres complète (19 effets avec aperçu sur canevas)…', 'Filter Gallery…'],
    ['Galerie de flous interactifs (Iris / Champ / Tilt-Shift / Rotation)…', 'Blur Gallery (Iris / Field / Tilt-Shift / Spin)…'],
    ['Générer une Normal Map 3D…', 'Generate 3D Normal Map…'],
    ['Importer des photos & Cartes SD (Revue DCIM)…', 'Import Photos & SD Cards…'],
    ['Importer un catalogue Lightroom (.lrcat)…', 'Import Lightroom Catalog (.lrcat)…'],
    ['Importer un dossier directement…', 'Import Folder…'],
    ['Importer un vecteur .SVG en calques éditables…', 'Import .SVG as Editable Layers…'],
    ['Imprimer & Planches Contact…', 'Print & Contact Sheets…'],
    ['Intervertir la sélection', 'Inverse Selection'],
    ['Lier / Délier les calques sélectionnés (🔗)', 'Link / Unlink Selected Layers'],
    ['Modifier le contenu de l’Objet dynamique…', 'Edit Smart Object Contents…'],
    ['Mots-clés hiérarchiques & Peintre de grille…', 'Keyword Hierarchy & Grid Painter…'],
    ['Nouveau bloc de texte captif dans une forme (Area Type)…', 'New Area Type…'],
    ['Nouveau calque de pixels', 'New Pixel Layer'],
    ['Nouveau calque de texte libre (Point Type)', 'New Point Type Layer'],
    ['Nouveau document Atelier…', 'New Document…'],
    ['Ouvrir un document multi-calques (.PSD, .PSB, .TIFF, .ORA, .XCF, .KRA)…', 'Open Layered Document (.PSD, .PSB, .TIFF, .ORA, .XCF, .KRA)…'],
    ['Packs Adobe (.ABR, .ACO, .ASL, .ATN, .GRD, .PAT)…', 'Adobe Packs (.ABR, .ACO, .ASL, .ATN, .GRD, .PAT)…'],
    ['Paramètres & Langue…', 'Settings & Language…'],
    ['Pixelliser le calque de texte', 'Rasterize Type Layer'],
    ['Pixels réels (100 %)', 'Actual Pixels (100%)'],
    ['Plage de couleurs (Color Range)…', 'Color Range…'],
    ['Plein écran', 'Full Screen'],
    ['Raccourcis clavier…', 'Keyboard Shortcuts…'],
    ['Recadrage en perspective (4 coins)…', 'Perspective Crop…'],
    ['Remplir… (Couleur / Motif / Inpaint / 50 % Gris)', 'Fill… (Color / Pattern / Content-Aware / 50% Gray)'],
    ['Renommer par lot sur le disque…', 'Batch Rename on Disk…'],
    ['Rogner les bords transparents / unis (Trim)…', 'Trim…'],
    ['Règles graduées & Repères magnétiques', 'Rulers & Snapping Guides'],
    ['Réinitialiser la rotation de la vue (0°)', 'Reset View Rotation (0°)'],
    ['Rétablir', 'Redo'],
    ['Sujet (Détourage intelligent)', 'Subject'],
    ['Suppression des pixels chauds capteur & Détection poussières…', 'Hot Pixels & Dust Removal…'],
    ['Séparation de fréquences (Peau & Texture)…', 'Frequency Separation (Skin & Texture)…'],
    ['Taille de la zone de travail (9 ancres)…', 'Canvas Size…'],
    ['Taille de l’image & Rééchantillonnage…', 'Image Size…'],
    ['Texte curviligne sur tracé Bézier…', 'Type on a Path…'],
    ['Tonalité & Niveaux automatiques', 'Auto Tone & Levels'],
    ['Tout faire apparaître (Reveal All)', 'Reveal All'],
    ['Tout sélectionner', 'Select All'],
    ['Transformation libre interactive', 'Free Transform'],
    ['Variantes OpenType & Stylistic Sets (ss01–ss20)…', 'OpenType Features & Stylistic Sets (ss01–ss20)…'],
    ['Vérifier & Relier les fichiers manquants…', 'Find & Relink Missing Files…'],
    ['Écrire les métadonnées .XMP sur le disque', 'Write .XMP Metadata to Disk'],
    ['Épreuvage écran ICC & Simulation Papier/Encre', 'Soft Proof (ICC Paper & Ink)'],
    ['Enregistrer', 'Save'],
    ['Copier le calque actif', 'Copy Layer'],
    ['Copier les réglages de développement', 'Copy Develop Settings'],
    ['Coller le calque', 'Paste Layer'],
    ['Coller les réglages de développement', 'Paste Develop Settings'],
    ['Mode 8 bits / canal (Standard)', '8 Bits/Channel'],
    ['Mode 16 bits / canal (Précision Pro)', '16 Bits/Channel'],
    ['Mode 32 bits / canal (HDR Linéaire Float)', '32 Bits/Channel (Linear HDR)'],
    ['Éclairage tamisé (Lights Out : 80 % / 100 %)', 'Lights Out (80% / 100%)'],
    ['Infos photo superposées (Loupe Info Overlay)', 'Photo Info Overlay'],
    ['Mode Solo des panneaux de développement', 'Solo Mode for Develop Panels'],
    ['Échelle de l’interface : 90 %', 'Interface Scale: 90%'],
    ['Échelle de l’interface : 100 % (Défaut)', 'Interface Scale: 100% (Default)'],
    ['Échelle de l’interface : 125 %', 'Interface Scale: 125%'],
    ['Échelle de l’interface : 150 % (4K / Retina)', 'Interface Scale: 150% (4K / Retina)'],
    ['Develop (catalogue et développement RAW)', 'Develop (Catalog & RAW Development)'],
    ['Edit (calques .PSD / .PSB / .TIFF / .ORA)', 'Edit (.PSD / .PSB / .TIFF / .ORA Layers)'],
    ['Référence des raccourcis clavier…', 'Keyboard Shortcuts Reference…'],
]);

function localizeMenuLabel(label) {
    if (isFrenchUi() || typeof label !== 'string') return label;
    const check = label.startsWith('✓ ') ? '✓ ' : '';
    const bare = check ? label.slice(2) : label;
    return check + (MENU_LABELS_EN.get(bare) ?? bare);
}

function localizeMenus(menus) {
    return menus.map((menu) => ({
        ...menu,
        items: menu.items.map((item) => (item.label ? { ...item, label: localizeMenuLabel(item.label) } : item)),
    }));
}

export function buildUnifiedMenus({
    facet = 'darkroom',
    os = 'windows',
    studioDirty = false,
    savedAtLabel = '',
    soloMode = false,
    lightsOut = 'off',
    infoOverlay = 'off',
    uiScale = 100,
    bitDepth = 8,
    colorMode = 'rgb',
    appVersion = '',
} = {}) {
    const sc = (spec) => formatPlatformShortcut(spec, os);
    const saveSuffix = '';

    return localizeMenus([
        {
            id: 'file',
            title: t('menu.file'),
            items: [
                { id: 'new-document', label: 'Nouveau document Atelier…', shortcut: sc('Mod+N') },
                { id: 'open-psd', label: 'Ouvrir un document multi-calques (.PSD, .PSB, .TIFF, .ORA, .XCF, .KRA)…', shortcut: sc('Mod+O') },
                { id: 'open-svg', label: 'Importer un vecteur .SVG en calques éditables…' },
                { separator: true },
                { id: 'import-review', label: 'Importer des photos & Cartes SD (Revue DCIM)…', shortcut: sc('Mod+Shift+I') },
                { id: 'import-folder', label: 'Importer un dossier directement…' },
                { id: 'import-lrcat', label: 'Importer un catalogue Lightroom (.lrcat)…' },
                { separator: true },
                { id: 'save-inplace', label: `Enregistrer${saveSuffix}`, shortcut: sc('Mod+S') },
                { id: 'save-as', label: 'Enregistrer sous (.PSD / .PSB / .TIFF Calques / .ORA)…', shortcut: sc('Mod+Shift+S') },
                { id: 'save-xmp', label: 'Écrire les métadonnées .XMP sur le disque' },
                { separator: true },
                { id: 'export-photo', label: 'Exporter… (JPEG / PNG / TIFF 16-bit / Ultra HDR)', shortcut: sc('Mod+Shift+E') },
                { id: 'export-create-bundle', label: 'Envoyer les calques vers Animate…' },
                { id: 'batch-rename', label: 'Renommer par lot sur le disque…', shortcut: 'F2' },
                { id: 'relink-missing', label: 'Vérifier & Relier les fichiers manquants…' },
                { separator: true },
                { id: 'module-print', label: 'Imprimer & Planches Contact…', shortcut: sc('Mod+P') },
                { id: 'settings', label: 'Paramètres & Langue…', shortcut: sc('Mod+,') },
            ],
        },
        {
            id: 'edit',
            title: t('menu.edit'),
            items: [
                { id: 'undo', label: 'Annuler', shortcut: sc('Mod+Z') },
                { id: 'redo', label: 'Rétablir', shortcut: sc('Mod+Shift+Z') },
                { separator: true },
                { id: 'copy-active', label: facet === 'kalk' ? 'Copier le calque actif' : 'Copier les réglages de développement', shortcut: sc('Mod+C') },
                { id: 'paste-active', label: facet === 'kalk' ? 'Coller le calque' : 'Coller les réglages de développement', shortcut: sc('Mod+V') },
                { id: 'edit-fill', label: 'Remplir… (Couleur / Motif / Inpaint / 50 % Gris)', shortcut: sc('Shift+F5') },
                { separator: true },
                { id: 'free-transform', label: 'Transformation libre interactive', shortcut: sc('Mod+T') },
                { id: 'puppet-warp', label: 'Déformation par épingles…' },
                { id: 'cylinder-warp', label: 'Déformation cylindrique 5 poignées (Packaging)…' },
                { id: 'perspective-crop', label: 'Recadrage en perspective (4 coins)…' },
                { separator: true },
                { id: 'adobe-packs', label: 'Packs Adobe (.ABR, .ACO, .ASL, .ATN, .GRD, .PAT)…' },
                { id: 'shortcuts-help', label: 'Raccourcis clavier…', shortcut: sc('Mod+/') },
            ],
        },
        {
            id: 'image',
            title: t('menu.image'),
            items: [
                { id: 'image-size', label: 'Taille de l’image & Rééchantillonnage…', shortcut: sc('Mod+Alt+I') },
                { id: 'canvas-size', label: 'Taille de la zone de travail (9 ancres)…', shortcut: sc('Mod+Alt+C') },
                { id: 'image-trim', label: 'Rogner les bords transparents / unis (Trim)…' },
                { id: 'image-reveal-all', label: 'Tout faire apparaître (Reveal All)' },
                { separator: true },
                { id: 'bit-depth-8', label: `${bitDepth === 8 ? '✓ ' : ''}Mode 8 bits / canal (Standard)` },
                { id: 'bit-depth-16', label: `${bitDepth === 16 ? '✓ ' : ''}Mode 16 bits / canal (Précision Pro)` },
                { id: 'bit-depth-32', label: `${bitDepth === 32 ? '✓ ' : ''}Mode 32 bits / canal (HDR Linéaire Float)` },
                { separator: true },
                { id: 'color-mode-rgb', label: `${colorMode === 'rgb' ? '✓ ' : ''}${isFrenchUi() ? 'Mode RVB' : 'RGB Color'}` },
                { id: 'color-mode-cmyk', label: `${colorMode === 'cmyk' ? '✓ ' : ''}${isFrenchUi() ? 'Mode CMJN (ISO Coated v2)' : 'CMYK Color (ISO Coated v2)'}` },
                { id: 'color-mode-lab', label: `${colorMode === 'lab' ? '✓ ' : ''}${isFrenchUi() ? 'Mode Lab' : 'Lab Color'}` },
                { id: 'color-mode-grayscale', label: `${colorMode === 'grayscale' ? '✓ ' : ''}${isFrenchUi() ? 'Mode Niveaux de gris' : 'Grayscale'}` },
                { separator: true },
                { id: 'auto-levels', label: 'Tonalité & Niveaux automatiques', shortcut: sc('Mod+Shift+L') },
                { id: 'hdr-merge', label: 'Fusion HDR Multi-Exposition (Anti-fantômes)…' },
                { id: 'pano-merge', label: 'Assembleur de Panorama Multi-Vues…' },
                { id: 'focus-stack', label: 'Empilement de netteté (Focus Stacking)…' },
            ],
        },
        {
            id: 'layer',
            title: t('menu.layer'),
            items: [
                { id: 'layer-new', label: 'Nouveau calque de pixels', shortcut: sc('Mod+Shift+N') },
                { id: 'layer-duplicate', label: 'Dupliquer le calque', shortcut: sc('Mod+J') },
                { id: 'layer-group', label: 'Associer dans un groupe', shortcut: sc('Mod+G') },
                { id: 'layer-clipping', label: 'Créer / Libérer le masque d’écrêtage', shortcut: sc('Mod+Alt+G') },
                { id: 'layer-link-toggle', label: 'Lier / Délier les calques sélectionnés (🔗)' },
                { separator: true },
                { id: 'layer-align-left', label: 'Aligner les calques sélectionnés : Bord gauche' },
                { id: 'layer-align-center-h', label: 'Aligner les calques sélectionnés : Centres horizontaux' },
                { id: 'layer-align-center-v', label: 'Aligner les calques sélectionnés : Centres verticaux' },
                { id: 'layer-distribute-h', label: 'Distribuer horizontalement à intervalles égaux' },
                { id: 'layer-distribute-v', label: 'Distribuer verticalement à intervalles égaux' },
                { separator: true },
                { id: 'layer-stamp-visible', label: 'Fusionner les visibles en copie (Stamp Visible)', shortcut: sc('Mod+Alt+Shift+E') },
                { id: 'layer-merge-down', label: 'Fusionner avec le calque inférieur', shortcut: sc('Mod+E') },
                { id: 'layer-flatten', label: 'Aplatir l’image' },
                { separator: true },
                { id: 'adj-curves', label: 'Calque de réglage : Courbes (Spline & Crayon)…' },
                { id: 'adj-levels', label: 'Calque de réglage : Niveaux (3 pipettes)…' },
                { id: 'adj-hsl', label: 'Calque de réglage : Teinte / Saturation…' },
                { id: 'adj-gradient-map', label: 'Calque de réglage : Courbe de transfert de dégradé…' },
                { separator: true },
                { id: 'smart-object-convert', label: 'Convertir en Objet dynamique' },
                { id: 'smart-object-edit', label: 'Modifier le contenu de l’Objet dynamique…' },
            ],
        },
        {
            id: 'type',
            title: t('menu.type'),
            items: [
                { id: 'type-add-point', label: 'Nouveau calque de texte libre (Point Type)', shortcut: 'T' },
                { id: 'type-add-area', label: 'Nouveau bloc de texte captif dans une forme (Area Type)…' },
                { id: 'type-warp-dialog', label: 'Déformer le texte en direct (Arc, Arche, Drapeau, Vague, Poisson)…' },
                { id: 'type-on-path', label: 'Texte curviligne sur tracé Bézier…' },
                { id: 'type-opentype-panel', label: 'Variantes OpenType & Stylistic Sets (ss01–ss20)…' },
                { separator: true },
                { id: 'type-rasterize', label: 'Pixelliser le calque de texte' },
            ],
        },
        {
            id: 'select',
            title: t('menu.select'),
            items: [
                { id: 'select-all', label: 'Tout sélectionner', shortcut: sc('Mod+A') },
                { id: 'select-deselect', label: 'Désélectionner', shortcut: sc('Mod+D') },
                { id: 'select-inverse', label: 'Intervertir la sélection', shortcut: sc('Mod+Shift+I') },
                { separator: true },
                { id: 'select-subject', label: 'Sujet (Détourage intelligent)' },
                { id: 'select-sky', label: 'Ciel (Isolation automatique)' },
                { id: 'select-color-range', label: 'Plage de couleurs (Color Range)…' },
                { separator: true },
                { id: 'select-feather', label: 'Contour progressif (Feather)…' },
                { id: 'select-expand', label: 'Dilater / Contracter la sélection…' },
            ],
        },
        {
            id: 'filter',
            title: t('menu.filter'),
            items: [
                { id: 'filter-raw', label: 'Filtre RAW…', shortcut: sc('Mod+Shift+A') },
                { id: 'filter-liquify', label: 'Fluidité…', shortcut: sc('Mod+Shift+X') },
                { separator: true },
                { id: 'filter-gallery', label: 'Galerie de filtres complète (19 effets avec aperçu sur canevas)…' },
                { id: 'blur-gallery', label: 'Galerie de flous interactifs (Iris / Champ / Tilt-Shift / Rotation)…' },
                { separator: true },
                { id: 'filter-freq-sep', label: 'Séparation de fréquences (Peau & Texture)…' },
                { id: 'filter-gaussian-blur', label: 'Flou gaussien…' },
                { id: 'filter-sharpen', label: 'Accentuation…' },
                { id: 'filter-add-noise', label: 'Ajout de bruit…' },
                { id: 'filter-hot-pixels', label: 'Suppression des pixels chauds capteur & Détection poussières…' },
                { id: 'filter-normal-map', label: 'Générer une Normal Map 3D…' },
            ],
        },
        {
            // Plugins Kaona : outils autonomes rangés hors des onglets (Steal The Look = ex-onglet Grade).
            id: 'plugins',
            title: t('menu.plugins'),
            items: [
                { id: 'plugin-steal-the-look', label: 'Steal The Look' },
                { id: 'plugin-deep-glow', label: 'Lueur profonde' },
                { id: 'plugin-halation', label: 'Halation' },
                // Émulation film Kaona (src/render/film) : moteur négatif → tirage et ses plugins optiques.
                { id: 'plugin-kaona-film', label: isFrenchUi() ? 'Film Kaona' : 'Kaona Film' },
                { id: 'plugin-kaona-diffusion', label: 'Diffusion' },
                { id: 'plugin-kaona-prisme', label: isFrenchUi() ? 'Prisme' : 'Prism' },
                { id: 'plugin-kaona-objectif', label: isFrenchUi() ? 'Objectif' : 'Lens' },
            ],
        },
        {
            id: 'view',
            title: t('menu.view'),
            items: [
                { id: 'zoom-fit', label: 'Ajuster à la fenêtre', shortcut: sc('Mod+0') },
                { id: 'zoom-100', label: 'Pixels réels (100 %)', shortcut: sc('Mod+1') },
                { id: 'rotate-view-reset', label: 'Réinitialiser la rotation de la vue (0°)', shortcut: sc('Esc') },
                { separator: true },
                { id: 'toggle-rulers', label: 'Règles graduées & Repères magnétiques', shortcut: sc('Mod+R') },
                { id: 'soft-proof', label: 'Épreuvage écran ICC & Simulation Papier/Encre', shortcut: 'S' },
                { id: 'lights-out', label: `${lightsOut !== 'off' ? '✓ ' : ''}Éclairage tamisé (Lights Out : 80 % / 100 %)`, shortcut: 'L' },
                { id: 'loupe-info', label: `${infoOverlay !== 'off' ? '✓ ' : ''}Infos photo superposées (Loupe Info Overlay)`, shortcut: 'I' },
                { id: 'solo-mode', label: `${soloMode ? '✓ ' : ''}Mode Solo des panneaux de développement` },
                { separator: true },
                { id: 'ui-scale-90', label: `${uiScale === 90 ? '✓ ' : ''}Échelle de l’interface : 90 %` },
                { id: 'ui-scale-100', label: `${uiScale === 100 ? '✓ ' : ''}Échelle de l’interface : 100 % (Défaut)` },
                { id: 'ui-scale-125', label: `${uiScale === 125 ? '✓ ' : ''}Échelle de l’interface : 125 %` },
                { id: 'ui-scale-150', label: `${uiScale === 150 ? '✓ ' : ''}Échelle de l’interface : 150 % (4K / Retina)` },
            ],
        },
        {
            id: 'window',
            title: t('menu.window'),
            items: [
                { id: 'facet-darkroom', label: `${facet === 'darkroom' ? '✓ ' : ''}Develop (catalogue et développement RAW)` },
                { id: 'facet-studio', label: `${facet === 'kalk' ? '✓ ' : ''}Edit (calques .PSD / .PSB / .TIFF / .ORA)` },
                { separator: true },
                { id: 'second-display', label: 'Fenêtre Moniteur Secondaire (Loupe / Comparaison)', shortcut: 'F11' },
                { id: 'smart-albums-builder', label: 'Constructeur d’Albums Intelligents…' },
                { id: 'hierarchical-keywords', label: 'Mots-clés hiérarchiques & Peintre de grille…' },
                { separator: true },
                { id: 'fullscreen', label: 'Plein écran', shortcut: 'F' },
            ],
        },
        {
            id: 'help',
            title: t('menu.help'),
            items: [
                { id: 'shortcuts-help', label: 'Référence des raccourcis clavier…' },
                { id: 'bug-report', label: t('bug.button') },
                { separator: true },
                { id: 'about-darkroom', label: `${isFrenchUi() ? 'À propos de Kaona Frame' : 'About Kaona Frame'}${appVersion ? ` v${appVersion}` : ''}…` },
            ],
        },
    ]);
}

function escapeMenuHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * Rend le HTML de la barre de menus unifiée + badge d'état d'enregistrement (`● Modifié` / `✓ Enregistré`).
 */
export function renderUnifiedMenuBarHtml(options = {}) {
    const menus = buildUnifiedMenus(options);
    const { openMenuId = null } = options;

    // Le nom du document est déjà au centre de la barre de titre et son état (enregistré ou non)
    // est donné par la couleur de l'icône de son onglet : pas de pastille en double ici.
    return `
    <nav class="k-unified-menubar" role="menubar" aria-label="Menu principal Kaona Frame">
      ${menus.map((menu) => {
          const isOpen = openMenuId === menu.id;
          return `
          <div class="k-menu-root ${isOpen ? 'is-open' : ''}" data-menu-root="${menu.id}">
            <button type="button" class="k-menu-trigger ${isOpen ? 'is-open' : ''}" data-menu-toggle="${menu.id}" aria-expanded="${isOpen ? 'true' : 'false'}">
              ${escapeMenuHtml(menu.title)}
            </button>
            ${isOpen ? `
              <div class="k-menu-dropdown" role="menu">
                ${menu.items.map((item) => item.separator
                    ? `<div class="k-menu-sep" role="separator"></div>`
                    : `<button type="button" class="k-menu-item" role="menuitem" data-menu-cmd="${escapeMenuHtml(item.id)}">
                         <span class="k-menu-item-label">${escapeMenuHtml(item.label)}</span>
                         ${item.shortcut ? `<kbd class="k-menu-item-kbd">${escapeMenuHtml(item.shortcut)}</kbd>` : ''}
                       </button>`
                ).join('')}
              </div>
            ` : ''}
          </div>
          `;
      }).join('')}
    </nav>`;
}

/**
 * Active le glissement « Scrubby Slider » sur tous les libellés associés à un `<input type="range">`
 * ainsi que l'évaluation mathématique d'unités dans les champs numériques texte.
 */
export function bindGlobalScrubbySlidersAndMathInputs(doc = document) {
    if (!doc || doc.__kaonaScrubbyBound) return;
    doc.__kaonaScrubbyBound = true;

    let scrubState = null;

    doc.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        const label = e.target.closest?.('.slider-head .slider-label, .ps-slider-head span, .ps-opt-control span, [data-scrubby-for]');
        if (!label) return;
        let rangeInput = null;
        const targetId = label.getAttribute('data-scrubby-for');
        if (targetId) {
            rangeInput = doc.getElementById(targetId);
        } else {
            const row = label.closest('.slider-row, .ps-slider-group, .ps-opt-control, .ps-opt-group, .control-row');
            rangeInput = row?.querySelector('input[type="range"]') || null;
        }
        if (!rangeInput || rangeInput.disabled) return;
        e.preventDefault();
        scrubState = {
            input: rangeInput,
            startX: e.clientX,
            startVal: parseFloat(rangeInput.value) || 0,
            min: parseFloat(rangeInput.min) || 0,
            max: parseFloat(rangeInput.max) || 100,
            step: parseFloat(rangeInput.step) || 1,
        };
        doc.body.style.cursor = 'ew-resize';
    });

    doc.addEventListener('pointermove', (e) => {
        if (!scrubState) return;
        const dx = e.clientX - scrubState.startX;
        const span = Math.max(1e-6, scrubState.max - scrubState.min);
        let speed = span / 220;
        if (e.shiftKey) speed *= 4;
        if (e.altKey) speed *= 0.15;
        let next = scrubState.startVal + dx * speed;
        if (scrubState.step > 0) {
            next = Math.round(next / scrubState.step) * scrubState.step;
        }
        next = Math.max(scrubState.min, Math.min(scrubState.max, next));
        if (Number(scrubState.input.value) !== next) {
            scrubState.input.value = String(next);
            scrubState.input.dispatchEvent(new Event('input', { bubbles: true }));
        }
    });

    const endScrub = () => {
        if (!scrubState) return;
        scrubState.input.dispatchEvent(new Event('change', { bubbles: true }));
        scrubState = null;
        doc.body.style.cursor = '';
    };
    doc.addEventListener('pointerup', endScrub);
    doc.addEventListener('pointercancel', endScrub);

    // Champs texte numériques acceptant des expressions mathématiques (`1920/2`, `50%`, `210mm`)
    doc.addEventListener('change', (e) => {
        const el = e.target;
        if (!el || !el.matches?.('[data-math-expr="true"]')) return;
        const dpi = Number(el.dataset.dpi) || 300;
        const basePx = Number(el.dataset.basePx) || 1920;
        const min = el.dataset.min !== undefined ? Number(el.dataset.min) : 1;
        const max = el.dataset.max !== undefined ? Number(el.dataset.max) : 65535;
        const decimals = Number(el.dataset.decimals || 0);
        const evaluated = evalNumericUnitExpression(el.value, { dpi, basePx, min, max, fallback: null });
        if (evaluated !== null) {
            const factor = 10 ** decimals;
            el.value = String(Math.round(evaluated * factor) / factor);
            el.dispatchEvent(new CustomEvent('mathvaluecommit', { detail: { value: Number(el.value) }, bubbles: true }));
        }
    });
}
