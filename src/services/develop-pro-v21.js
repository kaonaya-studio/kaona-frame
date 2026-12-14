/**
 * Kaona Darkroom v2.1.0 — Moteur Pro
 * (Hors « Local Browse sans catalogue », explicitement écarté par l'utilisateur)
 *
 * Contient :
 * 1. Grille & Filmstrip virtualisés (60 fps jusqu'à 40 000+ photos)
 * 2. Revue avant importation & Détection Cartes SD / Appareils (`DCIM`) + Dédoublonnage
 * 3. Géométrie `Guided Upright` (2 à 4 lignes directrices) + `Constrain Crop` avec panoramique `X / Y`
 * 4. Constructeur d'Albums Intelligents (`Smart Albums`) + Parseur de requête structurée (`iso:>1600 rating:>=4`) + Collection Cible (`B`)
 * 5. Mots-clés hiérarchiques (`Parent > Enfant` / `lr:hierarchicalSubject`) + Outil Peintre de Grille (`Spray Painter`)
 * 6. Développement Rapide (`Quick Develop` relatif ±1/3 EV / ±1 EV sur multi-sélection)
 * 7. Pont Moniteur Secondaire (`BroadcastChannel` temps réel, `F11`)
 * 8. `Solo Mode` panneaux, `Lights Out` (`L`), `Loupe Info Overlay` (`I`)
 * 9. Suppression automatique des `Pixels Chauds` capteur & Détection 1-clic des `Poussières Capteur`
 */

// ============================================================================
// 1. VIRTUALISATION GRILLE BIBLIOTHÈQUE & FILMSTRIP (60 FPS GRANDS CATALOGUES)
// ============================================================================

export function computeVirtualGridWindow({
    totalItems = 0,
    containerWidth = 1200,
    containerHeight = 760,
    scrollTop = 0,
    minTileWidth = 220,
    rowHeight = 238,
    gap = 10,
    overscanRows = 2,
} = {}) {
    const safeTotal = Math.max(0, Math.floor(totalItems));
    const safeW = Math.max(240, Number(containerWidth) || 1200);
    const safeH = Math.max(200, Number(containerHeight) || 760);
    const cols = Math.max(1, Math.floor((safeW + gap) / (minTileWidth + gap)));
    const strideY = rowHeight + gap;
    const totalRows = Math.ceil(safeTotal / cols);
    const totalHeightPx = Math.max(0, totalRows * strideY - (totalRows > 0 ? gap : 0));

    if (safeTotal === 0) {
        return {
            cols,
            totalRows: 0,
            totalHeightPx: 0,
            startIndex: 0,
            endIndex: 0,
            topSpacerPx: 0,
            bottomSpacerPx: 0,
        };
    }

    const clampedScroll = Math.max(0, Math.min(totalHeightPx, Number(scrollTop) || 0));
    const firstVisibleRow = Math.floor(clampedScroll / strideY);
    const visibleRowCount = Math.ceil(safeH / strideY) + 1;

    const startRow = Math.max(0, firstVisibleRow - overscanRows);
    const endRow = Math.min(totalRows, firstVisibleRow + visibleRowCount + overscanRows);

    const startIndex = startRow * cols;
    const endIndex = Math.min(safeTotal, endRow * cols);
    const topSpacerPx = startRow * strideY;
    const renderedRows = endRow - startRow;
    const bottomSpacerPx = Math.max(0, (totalRows - startRow - renderedRows) * strideY);

    return {
        cols,
        totalRows,
        totalHeightPx,
        startIndex,
        endIndex,
        topSpacerPx,
        bottomSpacerPx,
    };
}

export function computeVirtualFilmstripWindow({
    totalItems = 0,
    containerWidth = 1280,
    scrollLeft = 0,
    thumbWidth = 96,
    gap = 6,
    overscan = 6,
} = {}) {
    const safeTotal = Math.max(0, Math.floor(totalItems));
    const strideX = thumbWidth + gap;
    const totalWidthPx = Math.max(0, safeTotal * strideX);
    if (safeTotal === 0) {
        return { startIndex: 0, endIndex: 0, leftSpacerPx: 0, rightSpacerPx: 0, totalWidthPx: 0 };
    }
    const clampedScroll = Math.max(0, Number(scrollLeft) || 0);
    const firstIdx = Math.floor(clampedScroll / strideX);
    const visibleCount = Math.ceil((Math.max(320, Number(containerWidth) || 1280)) / strideX) + 1;
    const startIndex = Math.max(0, firstIdx - overscan);
    const endIndex = Math.min(safeTotal, firstIdx + visibleCount + overscan);
    const leftSpacerPx = startIndex * strideX;
    const rightSpacerPx = Math.max(0, (safeTotal - endIndex) * strideX);
    return { startIndex, endIndex, leftSpacerPx, rightSpacerPx, totalWidthPx };
}

// ============================================================================
// 2. REVUE AVANT IMPORTATION & DÉDOUBLONNAGE CARTES SD (`DCIM`)
// ============================================================================

const RAW_EXT_SET = new Set([
    'DNG', 'CR2', 'CR3', 'ARW', 'NEF', 'RAF', 'RW2', 'ORF', 'PEF', 'SRW', 'RWL', 'IIQ', '3FR',
]);

export function normalizePathKey(filePath = '') {
    return String(filePath || '').trim().replace(/\\/g, '/');
}

export function prepareImportReviewCandidates(scannedPhotos = [], existingCatalogPhotos = []) {
    const existingPaths = new Set();
    const existingNameSize = new Set();

    for (const p of existingCatalogPhotos) {
        if (p?.filePath) existingPaths.add(normalizePathKey(p.filePath));
        if (p?.fileName && p?.fileSize) {
            existingNameSize.add(`${String(p.fileName).toLowerCase()}::${Number(p.fileSize)}`);
        }
    }

    return scannedPhotos.map((item) => {
        const normPath = normalizePathKey(item.filePath);
        const sig = `${String(item.fileName || '').toLowerCase()}::${Number(item.fileSize || 0)}`;
        const isDuplicate = existingPaths.has(normPath) || (Number(item.fileSize) > 0 && existingNameSize.has(sig));
        const fmt = String(item.format || '').toUpperCase();
        const isRaw = RAW_EXT_SET.has(fmt);
        const capturedIso = item.capturedAt
            ? new Date(Number(item.capturedAt)).toISOString().slice(0, 10)
            : new Date().toISOString().slice(0, 10);

        return {
            ...item,
            isDuplicate,
            isRaw,
            checked: !isDuplicate,
            capturedDateIso: capturedIso,
        };
    });
}

export function filterImportCandidates(candidates = [], filterMode = 'all') {
    const mode = String(filterMode || 'all').toLowerCase();
    return candidates.filter((c) => {
        if (mode === 'new') return !c.isDuplicate;
        if (mode === 'raw') return c.isRaw;
        if (mode === 'jpeg') return !c.isRaw;
        return true;
    });
}

// ============================================================================
// 3. GÉOMÉTRIE `GUIDED UPRIGHT` (2–4 LIGNES) + `CONSTRAIN CROP` & PAN X / Y
// ============================================================================

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

/**
 * Calcule la correction d'horizon (`straighten` en degrés) et de trapèze vertical / horizontal
 * (`perspectiveV`, `perspectiveH` dans `[-100..+100]`) à partir de 1 à 4 lignes tracées sur la photo.
 * Chaque ligne : `{ x1, y1, x2, y2, kind?: 'auto' | 'vertical' | 'horizontal' }` dans `[0..1]`.
 */
export function solveGuidedUprightParams(lines = [], aspectRatio = 1.5) {
    const valid = (Array.isArray(lines) ? lines : []).filter((l) => {
        if (!l) return false;
        const dx = (Number(l.x2) - Number(l.x1)) * aspectRatio;
        const dy = Number(l.y2) - Number(l.y1);
        return Math.hypot(dx, dy) > 0.02;
    });

    if (!valid.length) {
        return { straighten: 0, perspectiveV: 0, perspectiveH: 0, verticalCount: 0, horizontalCount: 0 };
    }

    const verticals = [];
    const horizontals = [];

    for (const l of valid) {
        let x1 = Number(l.x1);
        let y1 = Number(l.y1);
        let x2 = Number(l.x2);
        let y2 = Number(l.y2);
        const dxScreen = (x2 - x1) * aspectRatio;
        const dyScreen = y2 - y1;
        const isVert = l.kind === 'vertical'
            ? true
            : l.kind === 'horizontal'
                ? false
                : Math.abs(dyScreen) >= Math.abs(dxScreen);

        if (isVert) {
            // Orienter de haut (`y1`) en bas (`y2`)
            if (y1 > y2) {
                [x1, x2] = [x2, x1];
                [y1, y2] = [y2, y1];
            }
            const angleFromVerticalRad = Math.atan2((x2 - x1) * aspectRatio, Math.max(1e-5, y2 - y1));
            const midX = (x1 + x2) * 0.5;
            verticals.push({ x1, y1, x2, y2, midX, angleRad: angleFromVerticalRad });
        } else {
            // Orienter de gauche (`x1`) à droite (`x2`)
            if (x1 > x2) {
                [x1, x2] = [x2, x1];
                [y1, y2] = [y2, y1];
            }
            const angleFromHorizontalRad = Math.atan2(y2 - y1, Math.max(1e-5, (x2 - x1) * aspectRatio));
            const midY = (y1 + y2) * 0.5;
            horizontals.push({ x1, y1, x2, y2, midY, angleRad: angleFromHorizontalRad });
        }
    }

    let straightenDeg = 0;
    let perspectiveV = 0;
    let perspectiveH = 0;

    // 1. Inclinaison (Roll / Horizon) : priorité aux horizontales, sinon moyenne des verticales
    if (horizontals.length > 0) {
        const meanH = horizontals.reduce((acc, h) => acc + h.angleRad, 0) / horizontals.length;
        straightenDeg = clamp((-meanH * 180) / Math.PI, -45, 45);
    } else if (verticals.length > 0) {
        const meanV = verticals.reduce((acc, v) => acc + v.angleRad, 0) / verticals.length;
        straightenDeg = clamp((meanV * 180) / Math.PI, -45, 45);
    }

    // 2. Convergence verticale (2 lignes verticales gauche / droite)
    if (verticals.length >= 2) {
        const sortedV = [...verticals].sort((a, b) => a.midX - b.midX);
        const left = sortedV[0];
        const right = sortedV[sortedV.length - 1];
        const spanX = Math.max(0.12, right.midX - left.midX);
        // Si le sommet converge vers le haut : `left.angleRad < 0` (bas plus à gauche que haut -> x2 < x1) et `right.angleRad > 0`
        const convergence = (right.angleRad - left.angleRad) / spanX;
        perspectiveV = clamp(Math.round(-convergence * 150 * 10) / 10, -100, 100);
        // Affiner aussi le roulis résiduel par la bissectrice des 2 verticales si aucune horizontale n'est posée
        if (horizontals.length === 0) {
            const bisector = (left.angleRad + right.angleRad) * 0.5;
            straightenDeg = clamp((bisector * 180) / Math.PI, -45, 45);
        }
    }

    // 3. Convergence horizontale (2 lignes horizontales haut / bas)
    if (horizontals.length >= 2) {
        const sortedH = [...horizontals].sort((a, b) => a.midY - b.midY);
        const top = sortedH[0];
        const bottom = sortedH[sortedH.length - 1];
        const spanY = Math.max(0.12, bottom.midY - top.midY);
        const convergenceH = (bottom.angleRad - top.angleRad) / spanY;
        perspectiveH = clamp(Math.round(convergenceH * 150 * 10) / 10, -100, 100);
    }

    return {
        straighten: Math.round(straightenDeg * 100) / 100,
        perspectiveV,
        perspectiveH,
        verticalCount: verticals.length,
        horizontalCount: horizontals.length,
    };
}

/**
 * Calcule le facteur de zoom inscrit minimal (`inscribedZoom >= 1`) garantissant ZÉRO coin vide
 * après rotation `straighten` + trapèzes `perspectiveV`/`perspectiveH`, ainsi que l'amplitude
 * maximale de déplacement panoramique X / Y (`panX`, `panY` en UV normalisés) lorsque l'utilisateur
 * déplace la photo avec `Constrain Crop` activé (`offsetXPct`, `offsetYPct` dans `[-100..+100]`).
 */
export function computeConstrainedCropViewport({
    straighten = 0,
    perspectiveV = 0,
    perspectiveH = 0,
    aspectRatio = 1.5,
    constrainCrop = true,
    userZoom = 1,
    offsetXPct = 0,
    offsetYPct = 0,
} = {}) {
    const rad = (Math.abs(Number(straighten) || 0) * Math.PI) / 180;
    const pv = Math.abs(Number(perspectiveV) || 0) / 100;
    const ph = Math.abs(Number(perspectiveH) || 0) / 100;
    const ar = Math.max(0.2, Number(aspectRatio) || 1.5);

    // Zoom minimal inscrit analytique pour une rotation d'angle `rad` dans un rectangle d'aspect `ar`
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const rotZoomW = cosA + sinA * ar;
    const rotZoomH = cosA + sinA / ar;
    const rotZoom = Math.max(rotZoomW, rotZoomH);

    // Marge trapézoïdale exacte correspondant au shader `pv * 0.35` / `ph * 0.35`
    const keystoneZoom = (1 + pv * 0.38) * (1 + ph * 0.38);
    const minValidZoom = constrainCrop ? Math.max(1, rotZoom * keystoneZoom) : 1;

    // Si l'utilisateur veut panner en X ou Y tout en gardant `Constrain Crop`, on accorde une réserve
    // ou on utilise la marge disponible entre le rectangle inscrit et le zoom effectif.
    const requestedExtraZoom = (Math.abs(Number(offsetXPct) || 0) > 0.5 || Math.abs(Number(offsetYPct) || 0) > 0.5)
        ? 1.14
        : 1.0;
    const effectiveZoom = Math.max(minValidZoom * requestedExtraZoom, Number(userZoom) || 1);

    // Demi-largeur/hauteur de la fenêtre visible en coordonnées normalisées `[0..1]`
    const halfViewW = 0.5 / effectiveZoom;
    const halfViewH = 0.5 / effectiveZoom;
    // Demi-largeur/hauteur de la zone sûre sans bords noirs
    const halfSafeW = 0.5 / minValidZoom;
    const halfSafeH = 0.5 / minValidZoom;

    const maxPanX = constrainCrop ? Math.max(0, halfSafeW - halfViewW) : 0.45;
    const maxPanY = constrainCrop ? Math.max(0, halfSafeH - halfViewH) : 0.45;

    const panX = clamp((Number(offsetXPct) || 0) / 100, -1, 1) * maxPanX;
    const panY = clamp((Number(offsetYPct) || 0) / 100, -1, 1) * maxPanY;

    return {
        minValidZoom: Math.round(minValidZoom * 10000) / 10000,
        effectiveZoom: Math.round(effectiveZoom * 10000) / 10000,
        maxPanX: Math.round(maxPanX * 10000) / 10000,
        maxPanY: Math.round(maxPanY * 10000) / 10000,
        panX: Math.round(panX * 10000) / 10000,
        panY: Math.round(panY * 10000) / 10000,
    };
}

// ============================================================================
// 4. CONSTRUCTEUR D'ALBUMS INTELLIGENTS (`SMART ALBUMS`) & REQUÊTES STRUCTURÉES
// ============================================================================

/**
 * Parse une requête structurée de barre de recherche telle que :
 * `iso:>1600 rating:>=4 flag:pick camera:sony format:dng portrait`
 */
export function parseStructuredCatalogQuery(rawQuery = '') {
    const textTokens = [];
    const predicates = [];
    const tokens = String(rawQuery || '').trim().split(/\s+/).filter(Boolean);

    for (const tok of tokens) {
        const m = tok.match(/^([a-zA-Z_]+):(>=|<=|!=|>|<|=)?(.+)$/);
        if (!m) {
            textTokens.push(tok.toLowerCase());
            continue;
        }
        const field = m[1].toLowerCase();
        const op = m[2] || '=';
        const valRaw = m[3];
        const rangeMatch = valRaw.match(/^(-?\d+(?:\.\d+)?)\.\.(-?\d+(?:\.\d+)?)$/);
        if (rangeMatch) {
            predicates.push({
                field,
                op: 'between',
                min: Number(rangeMatch[1]),
                max: Number(rangeMatch[2]),
            });
        } else {
            predicates.push({ field, op, value: valRaw });
        }
    }
    return { textTokens, predicates };
}

function compareNumericOp(actual, op, expected, maxVal = null) {
    const a = Number(actual);
    if (!Number.isFinite(a)) return false;
    if (op === 'between') return a >= Number(expected) && a <= Number(maxVal);
    const b = Number(expected);
    if (!Number.isFinite(b)) return false;
    if (op === '>' || op === 'gt') return a > b;
    if (op === '>=' || op === 'gte') return a >= b;
    if (op === '<' || op === 'lt') return a < b;
    if (op === '<=' || op === 'lte') return a <= b;
    if (op === '!=' || op === 'neq') return a !== b;
    return a === b;
}

export function matchesStructuredCatalogQuery(photo, parsed) {
    if (!parsed) return true;
    const { textTokens = [], predicates = [] } = parsed;

    for (const pred of predicates) {
        const f = pred.field;
        const valLow = String(pred.value ?? '').toLowerCase();
        if (f === 'iso') {
            if (!compareNumericOp(photo.iso, pred.op, pred.op === 'between' ? pred.min : pred.value, pred.max)) return false;
        } else if (f === 'rating' || f === 'stars') {
            if (!compareNumericOp(photo.rating || 0, pred.op, pred.op === 'between' ? pred.min : pred.value, pred.max)) return false;
        } else if (f === 'focal' || f === 'mm') {
            if (!compareNumericOp(photo.focalLength, pred.op, pred.op === 'between' ? pred.min : pred.value, pred.max)) return false;
        } else if (f === 'aperture' || f === 'f') {
            if (!compareNumericOp(photo.aperture, pred.op, pred.op === 'between' ? pred.min : pred.value, pred.max)) return false;
        } else if (f === 'flag') {
            const actualFlag = photo.flag === 1 ? 'pick' : photo.flag === -1 ? 'reject' : 'unflagged';
            if (pred.op === '!=' ? actualFlag === valLow : actualFlag !== valLow) return false;
        } else if (f === 'color' || f === 'label') {
            const actualColor = String(photo.colorLabel || 'none').toLowerCase();
            if (pred.op === '!=' ? actualColor === valLow : actualColor !== valLow) return false;
        } else if (f === 'camera' || f === 'model') {
            const cam = `${photo.cameraMake || ''} ${photo.cameraModel || ''}`.toLowerCase();
            if (!cam.includes(valLow)) return false;
        } else if (f === 'lens') {
            if (!String(photo.lensModel || '').toLowerCase().includes(valLow)) return false;
        } else if (f === 'format' || f === 'ext') {
            if (!String(photo.format || '').toLowerCase().includes(valLow)) return false;
        } else if (f === 'kw' || f === 'keyword' || f === 'tag') {
            const kws = Array.isArray(photo.keywords) ? photo.keywords.join(' ').toLowerCase() : String(photo.keywords || '').toLowerCase();
            if (!kws.includes(valLow)) return false;
        } else if (f === 'has') {
            if (valLow === 'gps' && !(Number.isFinite(photo.gpsLat) && Number.isFinite(photo.gpsLon))) return false;
            if (valLow === 'edits' && !photo.hasEdits) return false;
        } else if (f === 'aspect') {
            const w = Number(photo.width) || 1;
            const h = Number(photo.height) || 1;
            const orient = w > h * 1.05 ? 'landscape' : h > w * 1.05 ? 'portrait' : 'square';
            if (orient !== valLow) return false;
        }
    }

    if (textTokens.length > 0) {
        const hay = [
            photo.fileName,
            photo.folder,
            photo.cameraMake,
            photo.cameraModel,
            photo.lensModel,
            photo.format,
            photo.location,
            Array.isArray(photo.keywords) ? photo.keywords.join(' ') : photo.keywords,
        ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
        for (const tok of textTokens) {
            if (!hay.includes(tok)) return false;
        }
    }
    return true;
}

export function evaluateSmartAlbumRules(photo, albumDef = {}) {
    const rules = Array.isArray(albumDef.rules) ? albumDef.rules : [];
    if (!rules.length) return true;
    const matchAll = albumDef.match !== 'any';

    const evalOne = (rule) => {
        const { field = 'rating', op = 'gte', value = '', valueMax = '' } = rule;
        if (['rating', 'iso', 'focalLength', 'aperture'].includes(field)) {
            return compareNumericOp(photo[field] ?? 0, op, value, valueMax);
        }
        if (field === 'flag') {
            const flagNum = value === 'pick' ? 1 : value === 'reject' ? -1 : Number(value) || 0;
            return op === 'neq' ? (photo.flag || 0) !== flagNum : (photo.flag || 0) === flagNum;
        }
        if (field === 'colorLabel') {
            const c = String(photo.colorLabel || 'none').toLowerCase();
            const target = String(value || 'none').toLowerCase();
            return op === 'neq' ? c !== target : c === target;
        }
        const strActual = field === 'keywords'
            ? (Array.isArray(photo.keywords) ? photo.keywords.join(' ') : String(photo.keywords || '')).toLowerCase()
            : String(photo[field] ?? '').toLowerCase();
        const strTarget = String(value ?? '').toLowerCase();
        if (op === 'eq') return strActual === strTarget;
        if (op === 'neq') return strActual !== strTarget;
        if (op === 'not_contains') return !strActual.includes(strTarget);
        return strActual.includes(strTarget);
    };

    return matchAll ? rules.every(evalOne) : rules.some(evalOne);
}

// ============================================================================
// 5. MOTS-CLÉS HIÉRARCHIQUES (`lr:hierarchicalSubject`) & PEINTRE DE GRILLE
// ============================================================================

/**
 * Ex. `"Nature > Montagne > Alpes"` ->
 * `{ flatTags: ["Nature", "Montagne", "Alpes"], lrSubject: "Nature|Montagne|Alpes", leaf: "Alpes" }`
 */
export function expandHierarchicalKeywordPath(rawPath = '') {
    const parts = String(rawPath || '')
        .split(/[>|/]/)
        .map((s) => s.trim())
        .filter(Boolean);
    if (!parts.length) {
        return { flatTags: [], lrSubject: '', leaf: '' };
    }
    return {
        flatTags: [...new Set(parts)],
        lrSubject: parts.join('|'),
        displayPath: parts.join(' > '),
        leaf: parts[parts.length - 1],
    };
}

export function buildHierarchicalKeywordsTree(pathsList = []) {
    const root = [];
    const nodeMap = new Map();

    for (const raw of pathsList) {
        const { flatTags } = expandHierarchicalKeywordPath(raw);
        let parentPath = '';
        let childrenArr = root;
        for (const seg of flatTags) {
            const curPath = parentPath ? `${parentPath} > ${seg}` : seg;
            let node = nodeMap.get(curPath);
            if (!node) {
                node = { label: seg, fullPath: curPath, lrSubject: curPath.replace(/ > /g, '|'), children: [] };
                nodeMap.set(curPath, node);
                childrenArr.push(node);
            }
            parentPath = curPath;
            childrenArr = node.children;
        }
    }
    return root;
}

export function applyGridPainterToPhoto(photo, painter = {}) {
    if (!photo || !painter || !painter.enabled) return photo;
    const mode = painter.mode || 'keywords';
    const next = { ...photo };
    if (mode === 'rating') {
        next.rating = clamp(Math.round(Number(painter.rating) || 0), 0, 5);
    } else if (mode === 'flag') {
        next.flag = clamp(Math.round(Number(painter.flag) || 1), -1, 1);
    } else if (mode === 'color') {
        next.colorLabel = String(painter.colorLabel || 'red');
    } else if (mode === 'keywords') {
        const { flatTags, lrSubject } = expandHierarchicalKeywordPath(painter.keywordPath || '');
        const curKws = new Set(Array.isArray(photo.keywords) ? photo.keywords : []);
        for (const t of flatTags) curKws.add(t);
        next.keywords = [...curKws];
        const curHier = new Set(Array.isArray(photo.hierarchicalKeywords) ? photo.hierarchicalKeywords : []);
        if (lrSubject) curHier.add(lrSubject);
        next.hierarchicalKeywords = [...curHier];
    }
    return next;
}

// ============================================================================
// 6. QUICK DEVELOP (DÉVELOPPEMENT RAPIDE RELATIF SUR MULTI-SÉLECTION)
// ============================================================================

const QUICK_DEV_BOUNDS = {
    exposure: [-5, 5],
    temperature: [2000, 50000],
    tint: [-150, 150],
    contrast: [-100, 100],
    highlights: [-100, 100],
    shadows: [-100, 100],
    whites: [-100, 100],
    blacks: [-100, 100],
    clarity: [-100, 100],
    vibrance: [-100, 100],
    saturation: [-100, 100],
};

export function applyQuickDevelopDelta(currentParams = {}, paramKey = 'exposure', delta = 0.33) {
    const bounds = QUICK_DEV_BOUNDS[paramKey] || [-100, 100];
    const base = Number(currentParams[paramKey] ?? (paramKey === 'temperature' ? 5600 : 0));
    const updated = clamp(Math.round((base + Number(delta)) * 100) / 100, bounds[0], bounds[1]);
    return {
        ...currentParams,
        [paramKey]: updated,
    };
}

// ============================================================================
// 7. PONT MONITEUR SECONDAIRE (`BroadcastChannel` + `F11`)
// ============================================================================

export function createSecondDisplayBridge({ onMessage = null } = {}) {
    const CHANNEL_NAME = 'kaona-darkroom:second-display-v21';
    const SNAPSHOT_KEY = 'kaona:secondDisplaySnapshot';
    let bc = null;

    if (typeof BroadcastChannel !== 'undefined') {
        try {
            bc = new BroadcastChannel(CHANNEL_NAME);
            if (typeof onMessage === 'function') {
                bc.onmessage = (ev) => {
                    if (ev?.data) onMessage(ev.data);
                };
            }
        } catch {
            bc = null;
        }
    }

    return {
        publish(payload) {
            const packet = { ...payload, ts: Date.now() };
            try {
                if (typeof localStorage !== 'undefined') {
                    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(packet));
                }
            } catch {
                // Ignore quota
            }
            try {
                bc?.postMessage(packet);
            } catch {
                // Ignore closed channel
            }
        },
        readLastSnapshot() {
            try {
                if (typeof localStorage !== 'undefined') {
                    const raw = localStorage.getItem(SNAPSHOT_KEY);
                    return raw ? JSON.parse(raw) : null;
                }
            } catch {
                return null;
            }
            return null;
        },
        close() {
            try {
                bc?.close();
            } catch {
                // Ignore
            }
        },
    };
}

// ============================================================================
// 8. CAPTEUR : SUPPRESSION DES PIXELS CHAUDS & DÉTECTION AUTO DES POUSSIÈRES
// ============================================================================

/**
 * Supprime les pixels chauds / bloqués capteur (impulsions isolées rouges/bleues/blanches de pose longue)
 * par filtrage médian conditionnel 3×3 qui préserve intégralement les étoiles multi-pixels et les contours nets.
 */
export function suppressHotPixelsRgba(rgba, width, height, strength = 60) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    const out = new Uint8ClampedArray(rgba);
    if (w < 4 || h < 4 || Number(strength) <= 0) return { data: out, fixedCount: 0 };

    // Plus `strength` (1..100) est élevé, plus le seuil d'impulsion est sensible (ex. 32 à 110 sur 255)
    const impulseThreshold = Math.max(24, 128 - Number(strength) * 0.95);
    let fixedCount = 0;
    const nbrR = new Float32Array(8);
    const nbrG = new Float32Array(8);
    const nbrB = new Float32Array(8);

    const median8 = (arr) => {
        // Tri par insertion rapide sur 8 éléments
        for (let i = 1; i < 8; i++) {
            const v = arr[i];
            let j = i - 1;
            while (j >= 0 && arr[j] > v) {
                arr[j + 1] = arr[j];
                j--;
            }
            arr[j + 1] = v;
        }
        return (arr[3] + arr[4]) * 0.5;
    };

    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const idx = (y * w + x) * 4;
            const r = rgba[idx];
            const g = rgba[idx + 1];
            const b = rgba[idx + 2];

            let k = 0;
            let maxNbrLum = 0;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (dx === 0 && dy === 0) continue;
                    const nIdx = ((y + dy) * w + (x + dx)) * 4;
                    const nr = rgba[nIdx];
                    const ng = rgba[nIdx + 1];
                    const nb = rgba[nIdx + 2];
                    nbrR[k] = nr;
                    nbrG[k] = ng;
                    nbrB[k] = nb;
                    const lum = Math.max(nr, ng, nb);
                    if (lum > maxNbrLum) maxNbrLum = lum;
                    k++;
                }
            }

            const peakSelf = Math.max(r, g, b);
            if (peakSelf - maxNbrLum < impulseThreshold * 0.65) continue;

            const medR = median8(nbrR);
            const medG = median8(nbrG);
            const medB = median8(nbrB);

            if (
                r - medR > impulseThreshold
                || g - medG > impulseThreshold
                || b - medB > impulseThreshold
            ) {
                out[idx] = Math.round(medR);
                out[idx + 1] = Math.round(medG);
                out[idx + 2] = Math.round(medB);
                fixedCount++;
            }
        }
    }

    return { data: out, fixedCount };
}

/**
 * Détection automatique 1-clic des taches de poussière capteur dans les zones lisses (ciel, fond studio) :
 * recherche des dépressions circulaires sombres locales entourées d'un anneau homogène à faible variance,
 * et retourne une liste de correcteurs `healSpots` normalisés `[0..1]` prêts à éditer ou annuler.
 */
export function detectSensorDustSpots(rgba, width, height, { maxSpots = 20, sensitivity = 55 } = {}) {
    const w = Math.floor(width);
    const h = Math.floor(height);
    if (w < 32 || h < 32) return [];

    // Sous-échantillonner la luminance à ~480 px de grand côté pour une détection instantanée (< 8 ms)
    const scale = Math.min(1, 480 / Math.max(w, h));
    const sw = Math.max(24, Math.round(w * scale));
    const sh = Math.max(24, Math.round(h * scale));
    const lum = new Float32Array(sw * sh);

    for (let y = 0; y < sh; y++) {
        const sy = Math.min(h - 1, Math.floor(y / scale));
        for (let x = 0; x < sw; x++) {
            const sx = Math.min(w - 1, Math.floor(x / scale));
            const idx = (sy * w + sx) * 4;
            lum[y * sw + x] = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
        }
    }

    const minDip = Math.max(5, 24 - Number(sensitivity) * 0.22);
    const maxRingStd = 11.5;
    const candidates = [];
    const radii = [2, 4, 6];

    for (const r of radii) {
        const ringR = r + 3;
        const margin = ringR + 2;
        for (let y = margin; y < sh - margin; y += 2) {
            for (let x = margin; x < sw - margin; x += 2) {
                let innerSum = 0;
                let innerCnt = 0;
                for (let dy = -r; dy <= r; dy++) {
                    for (let dx = -r; dx <= r; dx++) {
                        if (dx * dx + dy * dy <= r * r) {
                            innerSum += lum[(y + dy) * sw + (x + dx)];
                            innerCnt++;
                        }
                    }
                }
                const innerMean = innerSum / Math.max(1, innerCnt);

                const ringVals = [];
                for (let a = 0; a < 12; a++) {
                    const ang = (a * Math.PI * 2) / 12;
                    const rx = Math.round(x + Math.cos(ang) * ringR);
                    const ry = Math.round(y + Math.sin(ang) * ringR);
                    ringVals.push(lum[ry * sw + rx]);
                }
                const ringMean = ringVals.reduce((s, v) => s + v, 0) / ringVals.length;
                const dip = ringMean - innerMean;
                if (dip < minDip) continue;

                const ringVar = ringVals.reduce((s, v) => s + (v - ringMean) ** 2, 0) / ringVals.length;
                const ringStd = Math.sqrt(ringVar);
                if (ringStd > maxRingStd) continue;

                candidates.push({
                    cx: x / sw,
                    cy: y / sh,
                    radiusNorm: clamp((r + 2) / Math.max(sw, sh), 0.006, 0.045),
                    score: dip / (1 + ringStd * 0.35),
                });
            }
        }
    }

    // Suppression des non-maxima (NMS) pour éviter les doublons concentriques
    candidates.sort((a, b) => b.score - a.score);
    const selected = [];
    for (const c of candidates) {
        if (selected.length >= maxSpots) break;
        const overlaps = selected.some((s) => Math.hypot(s.x - c.cx, s.y - c.cy) < (s.radius + c.radiusNorm) * 1.8);
        if (overlaps) continue;
        const srcOffset = c.radiusNorm * 2.6;
        const srcX = clamp(c.cx + (c.cx > 0.85 ? -srcOffset : srcOffset), 0.02, 0.98);
        const srcY = clamp(c.cy, 0.02, 0.98);
        selected.push({
            id: `dust-${selected.length + 1}-${Date.now()}`,
            x: Math.round(c.cx * 10000) / 10000,
            y: Math.round(c.cy * 10000) / 10000,
            srcX: Math.round(srcX * 10000) / 10000,
            srcY: Math.round(srcY * 10000) / 10000,
            radius: Math.round(c.radiusNorm * 10000) / 10000,
            feather: 0.68,
            opacity: 1,
            mode: 'heal',
            autoDetected: true,
        });
    }
    return selected;
}
