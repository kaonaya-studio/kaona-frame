// Kaona Kit 1.3.0 dans le studio Animate (carte des gestes : Kaona Frame).
// Le studio tourne dans un <iframe> d'une AUTRE origine que Frame : il charge
// la MÊME copie du kit que Frame (`vendor/kaona-kit/1.3.0/`, sans modification). Les garde-fous de
// Frame (`kaona-calm`, `kaona-lite`, `data-perf="low"`) et les réglages des sons (`kaona:sons`,
// `kaona:sons:off`) arrivent par le pont (`public/frame-embed.js`), qui les recopie sur le <html> et
// dans le stockage du studio, puis émet `storage`, que le kit écoute.
import '../../../../vendor/kaona-kit/1.3.0/kaona-sons.js';
import '../../../../vendor/kaona-kit/1.3.0/kaona-motion.js';
import '../../../../vendor/kaona-kit/1.3.0/kaona-motion.css';

const HAS_DOM = typeof document !== 'undefined' && typeof window !== 'undefined';
const GUARD_CLASSES = ['kaona-calm', 'kaona-lite'];

export function kit() {
    return HAS_DOM ? globalThis.KaonaMotion || null : null;
}

export function sons() {
    return HAS_DOM ? globalThis.KaonaSons || null : null;
}

export function playSound(id) {
    try {
        return Boolean(sons()?.jouer?.(id));
    } catch {
        return false;
    }
}

/** Vrai quand aucun geste ne doit bouger : un des quatre garde-fous, la page cachée, ou la lecture en cours. */
export function motionBlocked({ playing = false } = {}) {
    if (!HAS_DOM || playing || document.hidden) return true;
    const html = document.documentElement;
    if (GUARD_CLASSES.some((c) => html.classList.contains(c)) || html.getAttribute('data-perf') === 'low') return true;
    try {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    } catch { /* rien */ }
    return false;
}

/**
 * Garde-fous de Frame (`kaona-calm`, `kaona-lite`, `data-perf="low"`) : désormais,
 * le studio est d'une autre origine que Frame et ne lit plus sa page. C'est `public/frame-embed.js`
 * qui les pose sur le <html> du studio, à chaque message `guards` du pont. Conservée pour l'appel de
 * Studio.js : plus rien à observer ici.
 */
export function mirrorParentGuards() {
    return () => {};
}

// Survol (à la souris, sur les menus et les listes) et clics : par KaonaSons.jouer, donc ils suivent
// les types « Hover » et « Clicks » des préférences. Rien pendant la lecture.
const HOVER_SELECTOR = '[role="menuitem"], [role="option"], [role="menu"] button, [role="listbox"] [role="option"]';
const CLICK_SELECTOR = 'button:not([disabled]):not([data-kaona-no-click-sound]):not([data-kaona-export])';

export function installStudioSounds({ isPlaying = () => false } = {}) {
    if (!HAS_DOM) return () => {};
    let lastHovered = null;
    const onOver = (e) => {
        if (e.pointerType !== 'mouse' || isPlaying()) return;
        const el = e.target?.closest?.(HOVER_SELECTOR);
        if (!el || el === lastHovered) return;
        lastHovered = el;
        playSound('hover');
    };
    const onOut = (e) => {
        if (lastHovered && !lastHovered.contains(e.relatedTarget)) lastHovered = null;
    };
    const onClick = (e) => {
        if (!e.isTrusted || isPlaying()) return;
        if (e.target?.closest?.(CLICK_SELECTOR)) playSound('click');
    };
    document.addEventListener('pointerover', onOver, { passive: true });
    document.addEventListener('pointerout', onOut, { passive: true });
    document.addEventListener('click', onClick, { passive: true });
    return () => {
        document.removeEventListener('pointerover', onOver);
        document.removeEventListener('pointerout', onOut);
        document.removeEventListener('click', onClick);
    };
}

/**
 * s6·c4 + s2·h3 : le bouton Exporter se met au travail (reflet tant que l'export dure, remplissage avec
 * la progression), puis coche dessinée et `done`, ou la tête qui se secoue et `error`. Annulé : il revient
 * tel quel, avec le son `cancel`. Sans le kit, ou dans un mode de garde-fou, le kit ne fait que l'essentiel.
 */
export function startExportConfirm(btn, { label = '' } = {}) {
    const motion = kit();
    if (!btn || !motion?.confirm) return null;
    const c = motion.confirm(btn, { label: label || null, sound: true });
    return {
        progress(done, total) {
            c?.progress(total > 0 ? done / total : 0);
        },
        done(text) {
            c?.done(text || undefined);
        },
        fail(text) {
            c?.fail(text || undefined);
        },
        cancel() {
            c?.reset();
            playSound('cancel');
        },
    };
}

/**
 * s7·e3 (en partie : `cascade`) : la nouvelle piste ou le nouveau calque arrive dans sa liste. Les lignes
 * portent `data-kaona-key` ; la première fois, la liste est seulement retenue (rien ne bouge à l'ouverture).
 */
const seenRows = new WeakMap();
const seenByScope = new Map();
export function revealNewRows(list, { playing = false, scope = '', selector = ':scope > [data-kaona-key]' } = {}) {
    // `list` : la liste (retenue avec elle), ou, avec `scope`, la racine où chercher `selector` (retenue par nom).
    if (!list) return 0;
    const rows = Array.from(list.querySelectorAll(selector));
    const keys = rows.map((el) => el.getAttribute('data-kaona-key'));
    const seen = scope ? seenByScope.get(scope) : seenRows.get(list);
    if (scope) seenByScope.set(scope, new Set(keys));
    else seenRows.set(list, new Set(keys));
    if (!seen) return 0;
    const fresh = rows.filter((el, i) => !seen.has(keys[i]));
    if (fresh.length === rows.length) return 0; // un autre projet : rien n'« arrive »
    const motion = kit();
    if (!fresh.length || !motion?.cascade || motionBlocked({ playing })) return 0;
    return motion.cascade(fresh);
}

/**
 * s11·s2 (en partie) : après une coupe, les deux moitiés du clip clignotent une fois. `before` : les ids
 * des clips avant la coupe (`timelineItemIds()`) ; la nouvelle moitié est l'id apparu, l'autre est le
 * clip de la même piste qui finit là où elle commence.
 */
export function timelineItemIds(root = HAS_DOM ? document : null) {
    return new Set(root ? Array.from(root.querySelectorAll('[data-tl-item]'), (el) => el.getAttribute('data-tl-item')) : []);
}

export function flashCutHalves(before, { playing = false, root = HAS_DOM ? document : null } = {}) {
    if (!root || !before) return 0;
    const fresh = Array.from(root.querySelectorAll('[data-tl-item]')).filter((el) => !before.has(el.getAttribute('data-tl-item')));
    if (!fresh.length) return -1; // la coupe n'est pas encore à l'écran : on attendra le rendu suivant
    const halves = [];
    for (const el of fresh) {
        halves.push(el);
        const r = el.getBoundingClientRect();
        let best = null;
        let gap = Infinity;
        for (const sib of el.parentElement?.querySelectorAll(':scope > [data-tl-item]') || []) {
            if (sib === el) continue;
            const d = Math.abs(sib.getBoundingClientRect().right - r.left);
            if (d < gap) { gap = d; best = sib; }
        }
        if (best && gap < 3) halves.push(best);
    }
    const unique = [...new Set(halves)];
    flashElements(unique, { playing });
    return unique.length;
}

/** s9·c3 + s11·s2 (en partie) : ce qui vient de changer clignote une fois (coupe d'un clip, annulation). */
export function flashElements(els, { playing = false } = {}) {
    const motion = kit();
    if (!motion?.flash || motionBlocked({ playing })) return;
    for (const el of els) if (el) motion.flash(el);
}
