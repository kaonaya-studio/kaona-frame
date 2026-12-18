// Barres de défilement visibles seulement pendant le défilement (classe k-scrolling sur la zone).
// Les événements « scroll » ne remontent pas, mais ils atteignent le document en phase de capture.

export const SCROLLING_CLASS = 'k-scrolling';
export const SCROLLBAR_LINGER_MS = 900;

export function installSmartScrollbars(doc = document) {
    const pending = new Map();
    const onScroll = (e) => {
        const target = e.target === doc ? doc.documentElement : e.target;
        if (!target || !target.classList) return;
        target.classList.add(SCROLLING_CLASS);
        clearTimeout(pending.get(target));
        pending.set(target, setTimeout(() => {
            target.classList.remove(SCROLLING_CLASS);
            pending.delete(target);
        }, SCROLLBAR_LINGER_MS));
    };
    doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
        doc.removeEventListener('scroll', onScroll, { capture: true });
        pending.forEach((id) => clearTimeout(id));
        pending.clear();
    };
}

/** « Ctrl+Shift+S » → ["Ctrl", "Shift", "S"] ; « Ctrl++ » → ["Ctrl", "+"] ; « ⌘, » reste une touche. */
export function splitShortcut(text) {
    const t = String(text || '').trim();
    if (!t) return [];
    if (t.endsWith('++')) return [...t.slice(0, -2).split('+').filter(Boolean), '+'];
    const parts = t.split('+').map((x) => x.trim()).filter(Boolean);
    if (parts.length > 1) return parts;
    const mods = t.match(/^([⌘⇧⌥⌃]+)(.+)$/u);
    if (mods) return [...Array.from(mods[1]), mods[2]];
    return [t];
}

/** Remplace le texte des raccourcis par une petite touche chacun (sans toucher aux touches déjà découpées). */
export function renderShortcutKeys(root = document, { lang = 'fr' } = {}) {
    const names = lang === 'fr' ? { Shift: 'Maj', Delete: 'Suppr' } : {};
    root.querySelectorAll('kbd.k-menu-item-kbd:not([data-keys]), .k-nav__kbd:not([data-keys]), .k-overlay__tip kbd:not([data-keys])').forEach((el) => {
        const keys = splitShortcut(el.textContent);
        el.dataset.keys = '1';
        if (!keys.length) return;
        const wrap = document.createElement('span');
        wrap.className = 'k-keys';
        for (const k of keys) {
            const key = document.createElement('span');
            key.className = 'k-key';
            key.textContent = names[k] || k;
            wrap.appendChild(key);
        }
        el.replaceChildren(wrap);
    });
}
