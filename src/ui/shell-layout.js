// Largeur réglable des barres latérales et rubriques repliables de la barre de navigation.
// Fonctions sur le DOM, sans état : main.js garde les valeurs et les enregistre.

export const SHELL_SPLITS_SETTING = 'kaona:shell_widths';
export const NAV_SECTIONS_SETTING = 'kaona:nav_collapsed';

const SPLITS = Object.freeze({
    nav: { prop: '--k-nav-user', min: 200, max: 420 },
    left: { prop: '--k-left-user', min: 200, max: 420 },
    details: { prop: '--k-details-user', min: 240, max: 480 },
});

export function clampSplit(kind, value) {
    const spec = SPLITS[kind];
    if (!spec) return null;
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return Math.min(spec.max, Math.max(spec.min, Math.round(n)));
}

/** Largeurs enregistrées : seules les clés connues, bornées. */
export function normalizeSplits(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const kind of Object.keys(SPLITS)) {
        const v = clampSplit(kind, raw[kind]);
        if (v !== null && raw[kind] !== undefined) out[kind] = v;
    }
    return out;
}

export function normalizeCollapsed(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [k, v] of Object.entries(raw)) if (v === true && typeof k === 'string' && k.length < 40) out[k] = true;
    return out;
}

export function applySplitWidths(widths) {
    const html = document.documentElement;
    for (const [kind, spec] of Object.entries(SPLITS)) {
        if (widths?.[kind]) html.style.setProperty(spec.prop, `${widths[kind]}px`);
        else html.style.removeProperty(spec.prop);
    }
}

/** Marque les éléments qui suivent chaque titre de rubrique et masque ceux des rubriques repliées. */
export function applyNavSections(root, collapsed) {
    const scroll = root.querySelector('.k-nav__scroll');
    if (!scroll) return;
    let key = null;
    for (const el of Array.from(scroll.children)) {
        if (el.classList.contains('k-nav__title')) {
            key = el.dataset.navKey || null;
            const off = Boolean(key && collapsed?.[key]);
            el.classList.toggle('is-collapsed', off);
            el.querySelector('[data-nav-toggle]')?.setAttribute('aria-expanded', off ? 'false' : 'true');
            continue;
        }
        el.classList.toggle('is-sec-hidden', Boolean(key && collapsed?.[key]));
    }
}

const MIN_CENTER = 420;
let splitsAbort = null;
let splitsObserver = null;

/** Poignées de glissement entre les îlots. `commit(kind, value|null)` enregistre la largeur (null : retour à l'origine). */
export function mountShellSplits(root, { commit }) {
    splitsAbort?.abort();
    splitsObserver?.disconnect();
    document.getElementById('k-splits')?.remove();
    const shell = root.querySelector('.k-shell');
    if (!shell) return;
    const ac = new AbortController();
    splitsAbort = ac;
    const layer = document.createElement('div');
    layer.id = 'k-splits';
    layer.className = 'k-splits';
    const targets = [
        ['nav', ':scope > .k-nav', 'end'],
        ['left', ':scope > .main-area > .sidebar-left', 'end'],
        ['details', ':scope > .main-area > .sidebar-right, :scope .ps-workspace > .ps-right-dock', 'start'],
    ];
    const rtl = () => getComputedStyle(document.documentElement).direction === 'rtl';
    const handles = [];
    for (const [kind, sel, side] of targets) {
        const host = shell.querySelector(sel);
        if (!host) continue;
        if (kind === 'nav' && shell.dataset.rail === '1') continue;
        const h = document.createElement('div');
        h.className = 'k-splits__h';
        h.dataset.split = kind;
        h.setAttribute('role', 'separator');
        h.setAttribute('aria-orientation', 'vertical');
        layer.appendChild(h);
        handles.push({ kind, host, side, el: h });
    }
    // Largeur laissée au contenu : pas de largeur qui l'écrase sous MIN_CENTER.
    const roomFor = (kind) => {
        const others = handles.filter((h) => h.kind !== kind).reduce((sum, h) => sum + h.host.getBoundingClientRect().width, 0);
        const nav = handles.some((h) => h.kind === 'nav') ? 0 : shell.querySelector(':scope > .k-nav')?.getBoundingClientRect().width || 0;
        return window.innerWidth - 16 - 8 * 3 - others - nav - MIN_CENTER;
    };
    const place = () => {
        const dirRtl = rtl();
        for (const { host, side, el } of handles) {
            const r = host.getBoundingClientRect();
            const edgeRight = (side === 'end') !== dirRtl;
            const x = edgeRight ? r.right : r.left;
            el.style.left = `${Math.round(x - 5)}px`;
            el.style.top = `${Math.round(r.top)}px`;
            el.style.height = `${Math.round(r.height)}px`;
        }
    };
    document.body.appendChild(layer);
    place();
    splitsObserver = new ResizeObserver(place);
    handles.forEach(({ host }) => splitsObserver.observe(host));
    window.addEventListener('resize', place, { signal: ac.signal });
    layer.addEventListener('dblclick', (e) => {
        const kind = e.target?.dataset?.split;
        if (kind) { commit(kind, null); requestAnimationFrame(place); }
    }, { signal: ac.signal });
    layer.addEventListener('pointerdown', (e) => {
        const kind = e.target?.dataset?.split;
        const item = handles.find((h) => h.kind === kind);
        if (!item || e.button !== 0) return;
        e.preventDefault();
        item.el.setPointerCapture?.(e.pointerId);
        item.el.classList.add('is-drag');
        document.documentElement.classList.add('k-resizing');
        const dirRtl = rtl();
        const rect = item.host.getBoundingClientRect();
        let last = null;
        const move = (ev) => {
            // Poignée du côté « fin » : la largeur va du bord de début de l'îlot au pointeur ; côté « début » : du pointeur au bord de la fenêtre.
            const fromStart = item.side === 'end';
            const raw = fromStart
                ? (dirRtl ? rect.right - ev.clientX : ev.clientX - rect.left)
                : (dirRtl ? ev.clientX - 8 : window.innerWidth - 8 - ev.clientX);
            const cap = Math.max(SPLITS[kind].min, Math.min(SPLITS[kind].max, roomFor(kind)));
            const next = clampSplit(kind, Math.min(raw, cap));
            if (next === null) return;
            last = next;
            document.documentElement.style.setProperty(SPLITS[kind].prop, `${next}px`);
            place();
            window.dispatchEvent(new Event('k-shell-resize'));
        };
        const up = () => {
            item.el.removeEventListener('pointermove', move);
            item.el.removeEventListener('pointerup', up);
            item.el.removeEventListener('pointercancel', up);
            item.el.classList.remove('is-drag');
            document.documentElement.classList.remove('k-resizing');
            if (last !== null) commit(kind, last);
        };
        item.el.addEventListener('pointermove', move);
        item.el.addEventListener('pointerup', up);
        item.el.addEventListener('pointercancel', up);
    }, { signal: ac.signal });
}
