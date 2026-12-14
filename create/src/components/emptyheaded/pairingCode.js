// Code d'appairage d'un appareil Kaona : 8 lettres ou chiffres, affiché ABCD-EFGH.
// On ne tape que les 8 caractères : le tiret se pose seul après le 4e, les minuscules passent en
// majuscules, espaces et tirets tapés ou collés sont ignorés.
export const PAIRING_LEN = 8;

export function formatPairingCode(raw) {
    const s = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, PAIRING_LEN);
    return s.length >= 4 ? `${s.slice(0, 4)}-${s.slice(4)}` : s;
}

export function countPairingChars(text) {
    return String(text ?? '').replace(/[^A-Za-z0-9]/g, '').length;
}

// Position du curseur après n caractères utiles (le tiret compte pour un dès le 4e).
export function pairingCaret(n, formatted) {
    return Math.min(formatted.length, n >= 4 ? n + 1 : n);
}

// Retour arrière juste après le tiret : il part avec le caractère d'avant (sinon le tiret revient aussitôt).
// Renvoie { value, keep } (keep = caractères utiles avant le curseur), ou null s'il n'y a rien de spécial à faire.
export function backspaceOverDash(value, start, end) {
    if (start == null || start !== end || start < 2 || value.charAt(start - 1) !== '-') return null;
    const next = value.slice(0, start - 2) + value.slice(start);
    return { value: next, keep: countPairingChars(value.slice(0, start - 2)) };
}

// Branche un <input> du DOM (fenêtre Kaona ID de Frame).
export function bindPairingInput(inp) {
    if (!inp || inp.dataset.pairingBound) return;
    inp.dataset.pairingBound = '1';
    const reformat = (keep) => {
        const v = inp.value;
        const at = inp.selectionStart == null ? v.length : inp.selectionStart;
        const n = keep != null ? keep : countPairingChars(v.slice(0, at));
        const out = formatPairingCode(v);
        if (out !== v) inp.value = out;
        const pos = pairingCaret(Math.min(n, PAIRING_LEN), out);
        try { inp.setSelectionRange(pos, pos); } catch { /* champ caché */ }
    };
    inp.addEventListener('input', (e) => { if (!e.isComposing) reformat(); });
    inp.addEventListener('beforeinput', (e) => {
        if (e.inputType !== 'deleteContentBackward') return;
        const r = backspaceOverDash(inp.value, inp.selectionStart, inp.selectionEnd);
        if (!r) return;
        e.preventDefault();
        inp.value = r.value;
        reformat(r.keep);
    });
}
