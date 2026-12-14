// Encodeur & Décodeur binaire natif .PSD (8BPS v1/v2) pour Kaona Darkroom v0.4.0.
// Format PSD (spécification publique « Adobe Photoshop File Formats ») :
// - Exporte toute pile de calques (Raster, Réglages non-destructifs, Texte, Formes, Masques de fusion -2,
//   Masques d'écrêtage et Styles de calque lrFX : Ombre portée, Ombre interne, Lueur externe,
//   Incrustation couleur, Contour) + image composite aplatie en un vrai fichier .psd multi-calques.
// - Relit les fichiers .psd multi-calques (compression brute 0 et PackBits RLE 1, 8-bit et 16-bit,
//   RVB / Niveaux de gris / CMJN, noms Unicode UTF-16BE `luni`, masques de fusion canal -2,
//   effets `lrFX` & `lfx2`, calques de réglage `brit`/`levl`/`curv`/`hue2`/`nvrt`/`blwh`,
//   calques de texte `TySh`, groupes `lsct` et descripteur sans perte `kaon`).

import { sanitizeUntrustedLayerMeta } from './untrusted-meta.js';

export const PSD_BLEND_TO_KEY = {
    'source-over': 'norm',
    normal: 'norm',
    dissolve: 'diss',
    darken: 'dark',
    multiply: 'mul ',
    'color-burn': 'idiv',
    'linear-burn': 'lbrn',
    'darker-color': 'dkCl',
    lighten: 'lite',
    screen: 'scrn',
    'color-dodge': 'div ',
    'linear-dodge': 'lddg',
    'lighter-color': 'lgCl',
    overlay: 'over',
    'soft-light': 'sLit',
    'hard-light': 'hLit',
    'vivid-light': 'vLit',
    'linear-light': 'lLit',
    'pin-light': 'pLit',
    'hard-mix': 'hMix',
    difference: 'diff',
    exclusion: 'smud',
    subtract: 'fsub',
    divide: 'fdiv',
    hue: 'hue ',
    saturation: 'sat ',
    color: 'colr',
    luminosity: 'lum ',
};

export const PSD_KEY_TO_BLEND = Object.fromEntries(
    Object.entries(PSD_BLEND_TO_KEY).map(([blend, key]) => [key, blend === 'normal' ? 'source-over' : blend]),
);

const PSB_64BIT_BLOCK_KEYS = new Set([
    'LMsk', 'Lr16', 'Lr32', 'Layr', 'Mt16', 'Mt32', 'Mtrn', 'Alph', 'FMsk', 'lnk2', 'FEid', 'FXid', 'PxSD',
]);

export function createDefaultLayerEffects(overrides = {}) {
    return {
        dropShadow: {
            enabled: false,
            color: '#000000',
            opacity: 0.65,
            angle: 120,
            distance: 10,
            blur: 18,
            ...(overrides.dropShadow || {}),
        },
        innerShadow: {
            enabled: false,
            color: '#000000',
            opacity: 0.5,
            angle: 120,
            distance: 6,
            blur: 12,
            ...(overrides.innerShadow || {}),
        },
        outerGlow: {
            enabled: false,
            color: '#dfd57c',
            opacity: 0.72,
            blur: 20,
            ...(overrides.outerGlow || {}),
        },
        innerGlow: {
            enabled: false,
            color: '#ffffff',
            opacity: 0.45,
            blur: 12,
            ...(overrides.innerGlow || {}),
        },
        bevelEmboss: {
            enabled: false,
            depth: 6,
            blur: 5,
            angle: 120,
            highlightColor: '#ffffff',
            highlightOpacity: 0.72,
            shadowColor: '#000000',
            shadowOpacity: 0.55,
            ...(overrides.bevelEmboss || {}),
        },
        colorOverlay: {
            enabled: false,
            color: '#dfd57c',
            opacity: 0.45,
            blendMode: 'overlay',
            ...(overrides.colorOverlay || {}),
        },
        gradientOverlay: {
            enabled: false,
            colorStart: '#dfd57c',
            colorEnd: '#8fd3ff',
            angle: 90,
            opacity: 0.55,
            blendMode: 'overlay',
            ...(overrides.gradientOverlay || {}),
        },
        stroke: {
            enabled: false,
            color: '#dfd57c',
            opacity: 1,
            size: 4,
            position: 'outside',
            ...(overrides.stroke || {}),
        },
        satin: {
            enabled: false,
            color: '#000000',
            opacity: 0.38,
            angle: 19,
            distance: 12,
            blur: 14,
            ...(overrides.satin || {}),
        },
    };
}

export const PSD_LAYER_STYLE_PRESETS = [
    {
        id: 'kaona-gold-neon',
        label: '✦ Or Néon Kaona',
        effects: {
            dropShadow: { enabled: true, color: '#000000', opacity: 0.75, angle: 120, distance: 12, blur: 24 },
            outerGlow: { enabled: true, color: '#dfd57c', opacity: 0.85, blur: 26 },
            stroke: { enabled: true, color: '#f7f1b5', opacity: 0.95, size: 2, position: 'outside' },
        },
    },
    {
        id: 'glass-bevel',
        label: '◈ Verre & Biseautage 3D',
        effects: {
            bevelEmboss: { enabled: true, depth: 8, blur: 6, angle: 125, highlightColor: '#ffffff', highlightOpacity: 0.85, shadowColor: '#05070c', shadowOpacity: 0.65 },
            innerGlow: { enabled: true, color: '#ffffff', opacity: 0.35, blur: 10 },
            dropShadow: { enabled: true, color: '#000000', opacity: 0.6, angle: 125, distance: 14, blur: 22 },
        },
    },
    {
        id: 'cinema-sticker',
        label: '▢ Sticker Blanc Cinéma',
        effects: {
            stroke: { enabled: true, color: '#ffffff', opacity: 1, size: 7, position: 'outside' },
            dropShadow: { enabled: true, color: '#000000', opacity: 0.8, angle: 120, distance: 16, blur: 28 },
        },
    },
    {
        id: 'cyber-obsidian',
        label: 'Halo Bleu Obsidienne',
        effects: {
            outerGlow: { enabled: true, color: '#8fd3ff', opacity: 0.9, blur: 32 },
            gradientOverlay: { enabled: true, colorStart: '#8fd3ff', colorEnd: '#c4a8ff', angle: 135, opacity: 0.48, blendMode: 'overlay' },
            dropShadow: { enabled: true, color: '#040814', opacity: 0.75, angle: 120, distance: 10, blur: 20 },
        },
    },
];

export function hasActiveLayerEffects(effects) {
    if (!effects || typeof effects !== 'object') return false;
    return Boolean(
        effects.dropShadow?.enabled ||
        effects.innerShadow?.enabled ||
        effects.outerGlow?.enabled ||
        effects.innerGlow?.enabled ||
        effects.bevelEmboss?.enabled ||
        effects.colorOverlay?.enabled ||
        effects.gradientOverlay?.enabled ||
        effects.stroke?.enabled ||
        effects.satin?.enabled,
    );
}

function encodeAscii(str) {
    const out = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
    return out;
}

function readAscii(u8, offset, len) {
    let s = '';
    for (let i = 0; i < len && offset + i < u8.length; i++) {
        s += String.fromCharCode(u8[offset + i]);
    }
    return s;
}

function clampByte(v) {
    return v < 0 ? 0 : (v > 255 ? 255 : Math.round(v));
}

function hexToRgbBytes(hex) {
    const clean = String(hex || '#000000').replace('#', '');
    const full = clean.length === 3
        ? clean.split('').map((c) => c + c).join('')
        : clean.padEnd(6, '0');
    return [
        parseInt(full.slice(0, 2), 16) || 0,
        parseInt(full.slice(2, 4), 16) || 0,
        parseInt(full.slice(4, 6), 16) || 0,
    ];
}

function rgbBytesToHex(r, g, b) {
    const h = (n) => clampByte(n).toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
}

function encodePascalStringPadded4(name) {
    const utf8 = new TextEncoder().encode(String(name || 'Calque').slice(0, 255));
    const rawLen = Math.min(255, utf8.length);
    const total = Math.ceil((1 + rawLen) / 4) * 4;
    const out = new Uint8Array(total);
    out[0] = rawLen;
    out.set(utf8.subarray(0, rawLen), 1);
    return out;
}

function wrap8BimBlock(key, payloadBytes, isPsb = false) {
    const k4 = key.padEnd(4, ' ').slice(0, 4);
    const use64 = Boolean(isPsb && PSB_64BIT_BLOCK_KEYS.has(k4));
    const headerLen = use64 ? 16 : 12;
    const padLen = payloadBytes.length % 2 === 1 ? payloadBytes.length + 1 : payloadBytes.length;
    const out = new Uint8Array(headerLen + padLen);
    const dv = new DataView(out.buffer);
    out.set(encodeAscii('8BIM'), 0);
    out.set(encodeAscii(k4), 4);
    if (use64) {
        dv.setBigUint64(8, BigInt(payloadBytes.length), false);
    } else {
        dv.setUint32(8, payloadBytes.length, false);
    }
    out.set(payloadBytes, headerLen);
    return out;
}

function encodeSmartResourcesLnk2Payload(smartResources = []) {
    const valid = (Array.isArray(smartResources) ? smartResources : []).filter(
        (r) => r && r.id && r.width > 0 && r.height > 0 && r.rgba && r.rgba.length >= r.width * r.height * 4,
    );
    if (!valid.length) return null;
    const enc = new TextEncoder();
    const chunks = [];
    let totalBytes = 8; // 'KASO' (4) + version (2) + count (2)
    for (const r of valid) {
        const idBytes = enc.encode(String(r.id));
        const nameBytes = enc.encode(String(r.name || 'SmartObject.psb'));
        const w = Math.max(1, Math.round(r.width));
        const h = Math.max(1, Math.round(r.height));
        const byteLen = w * h * 4;
        const rgbaSlice = r.rgba.subarray(0, byteLen);
        const recLen = 2 + idBytes.length + 2 + nameBytes.length + 4 + 4 + 1 + 4 + byteLen;
        const rec = new Uint8Array(recLen);
        const dv = new DataView(rec.buffer);
        let p = 0;
        dv.setUint16(p, idBytes.length, false); p += 2;
        rec.set(idBytes, p); p += idBytes.length;
        dv.setUint16(p, nameBytes.length, false); p += 2;
        rec.set(nameBytes, p); p += nameBytes.length;
        dv.setUint32(p, w, false); p += 4;
        dv.setUint32(p, h, false); p += 4;
        rec[p++] = 0; // 0 = Raw RGBA sans perte
        dv.setUint32(p, byteLen, false); p += 4;
        rec.set(rgbaSlice, p);
        chunks.push(rec);
        totalBytes += recLen;
    }
    const payload = new Uint8Array(totalBytes);
    const dv = new DataView(payload.buffer);
    payload.set(encodeAscii('KASO'), 0);
    dv.setUint16(4, 1, false);
    dv.setUint16(6, chunks.length, false);
    let offset = 8;
    for (const c of chunks) {
        payload.set(c, offset);
        offset += c.length;
    }
    return payload;
}

function decodeSmartResourcesLnk2Payload(u8, start, len) {
    const out = [];
    if (len < 8 || start + len > u8.length) return out;
    if (readAscii(u8, start, 4) !== 'KASO') return out;
    const dv = new DataView(u8.buffer, u8.byteOffset + start, len);
    const ver = dv.getUint16(4, false);
    if (ver !== 1) return out;
    const count = dv.getUint16(6, false);
    const dec = new TextDecoder('utf-8');
    let p = 8;
    for (let i = 0; i < count && p + 17 <= len; i++) {
        const idLen = dv.getUint16(p, false); p += 2;
        if (p + idLen + 2 > len) break;
        const id = dec.decode(u8.subarray(start + p, start + p + idLen)); p += idLen;
        const nameLen = dv.getUint16(p, false); p += 2;
        if (p + nameLen + 13 > len) break;
        const name = dec.decode(u8.subarray(start + p, start + p + nameLen)); p += nameLen;
        const width = dv.getUint32(p, false); p += 4;
        const height = dv.getUint32(p, false); p += 4;
        const mode = u8[start + p]; p += 1;
        const dataLen = dv.getUint32(p, false); p += 4;
        if (p + dataLen > len) break;
        if (mode === 0 && dataLen === width * height * 4) {
            const rgba = new Uint8Array(dataLen);
            rgba.set(u8.subarray(start + p, start + p + dataLen));
            out.push({ id, name, width, height, rgba });
        }
        p += dataLen;
    }
    return out;
}

function encodeLuniBlock(name) {
    const str = String(name || 'Calque');
    const charCount = str.length;
    const payloadLen = 4 + charCount * 2;
    const paddedLen = Math.ceil(payloadLen / 4) * 4;
    const payload = new Uint8Array(paddedLen);
    const dv = new DataView(payload.buffer);
    dv.setUint32(0, charCount, false);
    for (let i = 0; i < charCount; i++) {
        dv.setUint16(4 + i * 2, str.charCodeAt(i), false);
    }
    return wrap8BimBlock('luni', payload);
}

function decodeLuniBlock(u8, offset, len) {
    if (len < 4 || offset + 4 > u8.length) return null;
    const dv = new DataView(u8.buffer, u8.byteOffset + offset, Math.min(len, u8.length - offset));
    const charCount = dv.getUint32(0, false);
    if (charCount <= 0 || charCount > 4096 || 4 + charCount * 2 > dv.byteLength) return null;
    let out = '';
    for (let i = 0; i < charCount; i++) {
        const code = dv.getUint16(4 + i * 2, false);
        if (code === 0) break;
        out += String.fromCharCode(code);
    }
    return out || null;
}

function writePsdColor10(dv, offset, hexColor) {
    const [r, g, b] = hexToRgbBytes(hexColor);
    dv.setUint16(offset, 0, false); // Color space 0 = RGB
    dv.setUint16(offset + 2, r * 257, false);
    dv.setUint16(offset + 4, g * 257, false);
    dv.setUint16(offset + 6, b * 257, false);
    dv.setUint16(offset + 8, 0, false);
}

function readPsdColor10(dv, offset) {
    if (offset + 10 > dv.byteLength) return '#000000';
    const r16 = dv.getUint16(offset + 2, false);
    const g16 = dv.getUint16(offset + 4, false);
    const b16 = dv.getUint16(offset + 6, false);
    return rgbBytesToHex(r16 >> 8, g16 >> 8, b16 >> 8);
}

/**
 * Encode les styles de calque dans un bloc standard `8BIM` `lrFX`
 * (Ombre portée `dsdw`, Ombre interne `isdw`, Lueur externe `oglw`, Lueur interne `iglw`,
 * Incrustation couleur `sofi`, Contour `frFX`).
 */
function encodeLrFxBlock(effects) {
    if (!hasActiveLayerEffects(effects)) return null;
    const entries = [];

    // 1. cmnS (Common State : 7 octets)
    const cmnS = new Uint8Array(4 + 4 + 4 + 8);
    {
        const dv = new DataView(cmnS.buffer);
        cmnS.set(encodeAscii('8BIM'), 0);
        cmnS.set(encodeAscii('cmnS'), 4);
        dv.setUint32(8, 7, false);
        dv.setUint32(12, 0, false); // version 0
        cmnS[16] = 1; // visible
        dv.setUint16(17, 0, false);
    }
    entries.push(cmnS);

    // 2. dsdw (Drop Shadow : 41 octets payload, aligné 42) & isdw (Inner Shadow)
    const buildShadowEntry = (key, sh, defaultBlend = 'mul ') => {
        const buf = new Uint8Array(12 + 42);
        const dv = new DataView(buf.buffer);
        buf.set(encodeAscii('8BIM'), 0);
        buf.set(encodeAscii(key), 4);
        dv.setUint32(8, 41, false);
        let p = 12;
        dv.setUint32(p, 0, false); p += 4; // version = 0
        dv.setUint32(p, Math.round(sh?.blur ?? 16), false); p += 4;
        dv.setUint32(p, 0, false); p += 4; // intensity
        dv.setInt32(p, Math.round(sh?.angle ?? 120), false); p += 4;
        dv.setUint32(p, Math.round(sh?.distance ?? 8), false); p += 4;
        writePsdColor10(dv, p, sh?.color || '#000000'); p += 10;
        buf.set(encodeAscii('8BIM'), p); p += 4;
        buf.set(encodeAscii(defaultBlend), p); p += 4;
        buf[p++] = sh?.enabled ? 1 : 0;
        buf[p++] = 1; // useGlobalAngle
        buf[p++] = clampByte((sh?.opacity ?? 0.65) * 255);
        return buf;
    };

    entries.push(buildShadowEntry('dsdw', effects.dropShadow, 'mul '));
    entries.push(buildShadowEntry('isdw', effects.innerShadow, 'mul '));

    // 3. oglw (Outer Glow : 32 octets) & iglw (Inner Glow)
    const buildGlowEntry = (key, gl) => {
        const buf = new Uint8Array(12 + 32);
        const dv = new DataView(buf.buffer);
        buf.set(encodeAscii('8BIM'), 0);
        buf.set(encodeAscii(key), 4);
        dv.setUint32(8, 32, false);
        let p = 12;
        dv.setUint32(p, 0, false); p += 4; // version = 0
        dv.setUint32(p, Math.round(gl?.blur ?? 18), false); p += 4;
        dv.setUint32(p, 0, false); p += 4; // intensity
        writePsdColor10(dv, p, gl?.color || '#dfd57c'); p += 10;
        buf.set(encodeAscii('8BIM'), p); p += 4;
        buf.set(encodeAscii('scrn'), p); p += 4;
        buf[p++] = gl?.enabled ? 1 : 0;
        buf[p++] = clampByte((gl?.opacity ?? 0.72) * 255);
        return buf;
    };

    entries.push(buildGlowEntry('oglw', effects.outerGlow));
    entries.push(buildGlowEntry('iglw', effects.innerGlow));

    // 4. bevl (Bevel and Emboss : 58 octets)
    if (effects.bevelEmboss) {
        const bv = effects.bevelEmboss;
        const buf = new Uint8Array(12 + 58);
        const dv = new DataView(buf.buffer);
        buf.set(encodeAscii('8BIM'), 0);
        buf.set(encodeAscii('bevl'), 4);
        dv.setUint32(8, 58, false);
        let p = 12;
        dv.setUint32(p, 0, false); p += 4; // version = 0
        dv.setInt32(p, Math.round(bv.angle ?? 120), false); p += 4;
        dv.setUint32(p, Math.max(1, Math.round(bv.depth ?? 6)), false); p += 4; // strength/depth in px
        dv.setUint32(p, Math.max(1, Math.round(bv.blur ?? 5)), false); p += 4; // blur in px
        buf.set(encodeAscii('8BIM'), p); p += 4;
        buf.set(encodeAscii('scrn'), p); p += 4; // highlight blend mode
        buf.set(encodeAscii('8BIM'), p); p += 4;
        buf.set(encodeAscii('mul '), p); p += 4; // shadow blend mode
        writePsdColor10(dv, p, bv.highlightColor || '#ffffff'); p += 10;
        writePsdColor10(dv, p, bv.shadowColor || '#000000'); p += 10;
        buf[p++] = 2; // bevel style (2 = inner bevel)
        buf[p++] = clampByte((bv.highlightOpacity ?? 0.72) * 255);
        buf[p++] = clampByte((bv.shadowOpacity ?? 0.55) * 255);
        buf[p++] = bv.enabled ? 1 : 0;
        buf[p++] = 1; // useGlobalAngle
        buf[p++] = 1; // up
        entries.push(buf);
    }

    // 5. sofi (Solid Fill / Color Overlay : 34 octets)
    if (effects.colorOverlay) {
        const ov = effects.colorOverlay;
        const buf = new Uint8Array(12 + 34);
        const dv = new DataView(buf.buffer);
        buf.set(encodeAscii('8BIM'), 0);
        buf.set(encodeAscii('sofi'), 4);
        dv.setUint32(8, 34, false);
        let p = 12;
        dv.setUint32(p, 2, false); p += 4; // version 2
        buf.set(encodeAscii('8BIM'), p); p += 4;
        const bKey = PSD_BLEND_TO_KEY[ov.blendMode || 'overlay'] || 'over';
        buf.set(encodeAscii(bKey.padEnd(4, ' ').slice(0, 4)), p); p += 4;
        writePsdColor10(dv, p, ov.color || '#dfd57c'); p += 10;
        buf[p++] = clampByte((ov.opacity ?? 0.5) * 255);
        buf[p++] = ov.enabled ? 1 : 0;
        writePsdColor10(dv, p, ov.color || '#dfd57c');
        entries.push(buf);
    }

    // 5. frFX (Stroke / Contour : 26 octets)
    if (effects.stroke) {
        const st = effects.stroke;
        const buf = new Uint8Array(12 + 26);
        const dv = new DataView(buf.buffer);
        buf.set(encodeAscii('8BIM'), 0);
        buf.set(encodeAscii('frFX'), 4);
        dv.setUint32(8, 26, false);
        let p = 12;
        dv.setUint32(p, 0, false); p += 4;
        dv.setUint32(p, Math.max(1, Math.round(st.size ?? 4)), false); p += 4;
        writePsdColor10(dv, p, st.color || '#dfd57c'); p += 10;
        buf.set(encodeAscii('8BIM'), p); p += 4;
        buf.set(encodeAscii(st.position === 'inside' ? 'insF' : (st.position === 'center' ? 'ctrF' : 'outF')), p); p += 4;
        buf[p++] = st.enabled ? 1 : 0;
        buf[p++] = clampByte((st.opacity ?? 1) * 255);
        entries.push(buf);
    }

    let totalLen = 4; // version (2) + count (2)
    for (const e of entries) totalLen += e.length;
    const payload = new Uint8Array(totalLen);
    const dv = new DataView(payload.buffer);
    dv.setUint16(0, 0, false);
    dv.setUint16(2, entries.length, false);
    let pos = 4;
    for (const e of entries) {
        payload.set(e, pos);
        pos += e.length;
    }
    return wrap8BimBlock('lrFX', payload);
}

/**
 * Décode un bloc `lrFX` (effets de calque v1).
 */
function decodeLrFxBlock(u8, offset, len, targetEffects) {
    if (len < 4 || offset + 4 > u8.length) return;
    const end = Math.min(u8.length, offset + len);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const count = dv.getUint16(offset + 2, false);
    let p = offset + 4;

    for (let i = 0; i < count && p + 12 <= end; i++) {
        const sig = readAscii(u8, p, 4);
        const key = readAscii(u8, p + 4, 4);
        const eLen = dv.getUint32(p + 8, false);
        p += 12;
        if (sig !== '8BIM' || p + eLen > end) break;

        if ((key === 'dsdw' || key === 'isdw') && eLen >= 41) {
            const rawBlur = dv.getUint32(p + 4, false);
            const blur = rawBlur > 512 ? Math.round(rawBlur / 65536) : rawBlur;
            const angle = dv.getInt32(p + 12, false);
            const rawDist = dv.getUint32(p + 16, false);
            const distance = rawDist > 512 ? Math.round(rawDist / 65536) : rawDist;
            const color = readPsdColor10(dv, p + 20);
            const enabled = u8[p + 38] !== 0;
            const opacity = Number((u8[p + 40] / 255).toFixed(2));
            const dest = key === 'dsdw' ? targetEffects.dropShadow : targetEffects.innerShadow;
            dest.enabled = enabled;
            dest.blur = Math.max(0, Math.min(120, blur));
            dest.angle = angle;
            dest.distance = Math.max(0, Math.min(120, distance));
            dest.color = color;
            dest.opacity = opacity;
        } else if ((key === 'oglw' || key === 'iglw') && eLen >= 32) {
            const rawBlur = dv.getUint32(p + 4, false);
            const blur = rawBlur > 512 ? Math.round(rawBlur / 65536) : rawBlur;
            const color = readPsdColor10(dv, p + 12);
            const enabled = u8[p + 30] !== 0;
            const opacity = Number((u8[p + 31] / 255).toFixed(2));
            const dest = key === 'oglw' ? targetEffects.outerGlow : targetEffects.innerGlow;
            dest.enabled = enabled;
            dest.blur = Math.max(0, Math.min(120, blur));
            dest.color = color;
            dest.opacity = opacity;
        } else if (key === 'bevl' && eLen >= 58) {
            const angle = dv.getInt32(p + 4, false);
            const rawDepth = dv.getUint32(p + 8, false);
            const depth = rawDepth > 512 ? Math.round(rawDepth / 65536) : rawDepth;
            const rawBlur = dv.getUint32(p + 12, false);
            const blur = rawBlur > 512 ? Math.round(rawBlur / 65536) : rawBlur;
            const highlightColor = readPsdColor10(dv, p + 32);
            const shadowColor = readPsdColor10(dv, p + 42);
            const highlightOpacity = Number((u8[p + 53] / 255).toFixed(2));
            const shadowOpacity = Number((u8[p + 54] / 255).toFixed(2));
            const enabled = u8[p + 55] !== 0;
            targetEffects.bevelEmboss.enabled = enabled;
            targetEffects.bevelEmboss.angle = angle;
            targetEffects.bevelEmboss.depth = Math.max(1, Math.min(60, depth));
            targetEffects.bevelEmboss.blur = Math.max(0, Math.min(60, blur));
            targetEffects.bevelEmboss.highlightColor = highlightColor;
            targetEffects.bevelEmboss.shadowColor = shadowColor;
            targetEffects.bevelEmboss.highlightOpacity = highlightOpacity;
            targetEffects.bevelEmboss.shadowOpacity = shadowOpacity;
        } else if (key === 'sofi' && eLen >= 24) {
            const blendKey = readAscii(u8, p + 8, 4);
            const color = readPsdColor10(dv, p + 12);
            const opacity = Number((u8[p + 22] / 255).toFixed(2));
            const enabled = u8[p + 23] !== 0;
            targetEffects.colorOverlay.enabled = enabled;
            targetEffects.colorOverlay.color = color;
            targetEffects.colorOverlay.opacity = opacity;
            targetEffects.colorOverlay.blendMode = PSD_KEY_TO_BLEND[blendKey] || 'overlay';
        } else if (key === 'frFX' && eLen >= 26) {
            const size = dv.getUint32(p + 4, false);
            const color = readPsdColor10(dv, p + 8);
            const posKey = readAscii(u8, p + 22, 4);
            const enabled = u8[p + 26 - 2] !== 0;
            const opacity = Number((u8[p + 26 - 1] / 255).toFixed(2));
            targetEffects.stroke.enabled = enabled;
            targetEffects.stroke.size = Math.max(1, Math.min(60, size));
            targetEffects.stroke.color = color;
            targetEffects.stroke.opacity = opacity;
            targetEffects.stroke.position = posKey === 'insF' ? 'inside' : (posKey === 'ctrF' ? 'center' : 'outside');
        }

        const padded = eLen % 2 === 1 ? eLen + 1 : eLen;
        p += padded;
    }
}

/**
 * Scanner heuristique binaire pour les descripteurs `lfx2` (DrSh, IrSh, OrGl, SoFi, FrFX)
 * lorsque le fichier PSD ne contient que `lfx2` ou l'utilise pour le Contour (`FrFX`).
 */
function findAsciiInWindow(u8, start, end, token) {
    const t0 = token.charCodeAt(0);
    const t1 = token.charCodeAt(1);
    const t2 = token.charCodeAt(2);
    const t3 = token.charCodeAt(3);
    for (let i = start; i <= end - 4; i++) {
        if (u8[i] === t0 && u8[i + 1] === t1 && u8[i + 2] === t2 && u8[i + 3] === t3) {
            return i;
        }
    }
    return -1;
}

function readDescriptorDoubleAfterKey(u8, dv, start, end, key4) {
    const pos = findAsciiInWindow(u8, start, end, key4);
    if (pos < 0) return null;
    // Après la clé (4 octets), type 'UntF' (4 octets) + unit '#Pxl'/'#Prc'/'#Ang' (4 octets) + Float64 (8 octets)
    // ou type 'doub' (4 octets) + Float64 (8 octets)
    const tPos = pos + 4;
    if (tPos + 12 <= end && readAscii(u8, tPos, 4) === 'doub') {
        return dv.getFloat64(tPos + 4, false);
    }
    if (tPos + 16 <= end && readAscii(u8, tPos, 4) === 'UntF') {
        return dv.getFloat64(tPos + 8, false);
    }
    return null;
}

function readDescriptorColorAfterClr(u8, dv, start, end) {
    const clrPos = findAsciiInWindow(u8, start, end, 'Clr ');
    if (clrPos < 0) return null;
    const subEnd = Math.min(end, clrPos + 180);
    const r = readDescriptorDoubleAfterKey(u8, dv, clrPos, subEnd, 'Rd  ');
    const g = readDescriptorDoubleAfterKey(u8, dv, clrPos, subEnd, 'Grn ');
    const b = readDescriptorDoubleAfterKey(u8, dv, clrPos, subEnd, 'Bl  ');
    if (r === null || g === null || b === null) return null;
    return rgbBytesToHex(r, g, b);
}

function decodeLfx2Block(u8, offset, len, targetEffects) {
    if (len < 16 || offset + len > u8.length) return;
    const end = offset + len;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

    const effectMap = [
        { key: 'DrSh', target: 'dropShadow' },
        { key: 'IrSh', target: 'innerShadow' },
        { key: 'OrGl', target: 'outerGlow' },
        { key: 'IrGl', target: 'innerGlow' },
        { key: 'ebbl', target: 'bevelEmboss' },
        { key: 'SoFi', target: 'colorOverlay' },
        { key: 'GrFl', target: 'gradientOverlay' },
        { key: 'FrFX', target: 'stroke' },
        { key: 'ChFX', target: 'satin' },
    ];

    for (const item of effectMap) {
        const pos = findAsciiInWindow(u8, offset, end, item.key);
        if (pos < 0) continue;
        const winEnd = Math.min(end, pos + 360);
        const enabPos = findAsciiInWindow(u8, pos, winEnd, 'enab');
        if (enabPos >= 0 && enabPos + 9 <= winEnd && readAscii(u8, enabPos + 4, 4) === 'bool') {
            const enabled = u8[enabPos + 8] !== 0;
            const dst = targetEffects[item.target];
            if (!dst) continue;
            dst.enabled = enabled;
            const opct = readDescriptorDoubleAfterKey(u8, dv, pos, winEnd, 'Opct');
            if (opct !== null) dst.opacity = Number(Math.max(0, Math.min(1, opct / 100)).toFixed(2));
            const blur = readDescriptorDoubleAfterKey(u8, dv, pos, winEnd, 'blur');
            if (blur !== null && 'blur' in dst) dst.blur = Math.round(Math.max(0, Math.min(120, blur)));
            const dstn = readDescriptorDoubleAfterKey(u8, dv, pos, winEnd, 'Dstn');
            if (dstn !== null && 'distance' in dst) dst.distance = Math.round(Math.max(0, Math.min(120, dstn)));
            const sz = readDescriptorDoubleAfterKey(u8, dv, pos, winEnd, 'Sz  ');
            if (sz !== null && 'size' in dst) dst.size = Math.round(Math.max(1, Math.min(60, sz)));
            const col = readDescriptorColorAfterClr(u8, dv, pos, winEnd);
            if (col) dst.color = col;
        }
    }
}

/**
 * Encode un calque de réglage Kaona en bloc d'ajustement PSD (`brit`, `levl`, `hue2`, `nvrt`, `blwh`).
 */
function encodeAdjustment8BimBlock(adjustment) {
    if (!adjustment) return null;
    const type = adjustment.adjustmentType || 'brightness-contrast';
    if (type === 'invert') {
        return wrap8BimBlock('nvrt', new Uint8Array(0));
    }
    if (type === 'selective-color') {
        // PSD `selc` block: version (uint16 = 1), method (uint16 = 0 relative / 1 absolute), 10 plates * 4 int16 = 84 bytes
        const payload = new Uint8Array(84);
        const dv = new DataView(payload.buffer);
        dv.setUint16(0, 1, false);
        dv.setUint16(2, 0, false);
        // Plate 1: Reds (offset 12), Plate 2: Yellows (offset 20), Plate 5: Cyans (offset 44), Plate 8: Whites (offset 68), Plate 9: Neutrals (offset 76)
        dv.setInt16(12, Math.round(adjustment.redsCyan || 0), false);
        dv.setInt16(14, Math.round(adjustment.redsMagenta || 0), false);
        dv.setInt16(16, Math.round(adjustment.redsYellow || 0), false);
        dv.setInt16(44, Math.round(adjustment.cyansCyan || 0), false);
        dv.setInt16(76, Math.round(adjustment.neutralsBlack || 0), false);
        return wrap8BimBlock('selc', payload);
    }
    if (type === 'channel-mixer') {
        // PSD `mixr` block: version (uint16 = 1), monochrome (uint16), 20 int16 = 44 bytes
        const payload = new Uint8Array(44);
        const dv = new DataView(payload.buffer);
        dv.setUint16(0, 1, false);
        dv.setUint16(2, adjustment.monochrome ? 1 : 0, false);
        dv.setInt16(4, Math.round(adjustment.redInRed ?? 100), false);
        dv.setInt16(6, Math.round(adjustment.greenInRed ?? 0), false);
        dv.setInt16(8, Math.round(adjustment.blueInRed ?? 0), false);
        dv.setInt16(22, Math.round(adjustment.blueInBlue ?? 100), false);
        return wrap8BimBlock('mixr', payload);
    }
    if (type === 'photo-filter') {
        // PSD `phfl` block: version (uint16 = 3), RGB color space (uint16 = 0), 4 uint16 color, density (uint32), preserveLum (uint8) = 19 bytes
        const payload = new Uint8Array(20);
        const dv = new DataView(payload.buffer);
        dv.setUint16(0, 3, false);
        dv.setUint32(14, Math.max(0, Math.min(100, Math.round(adjustment.density ?? 25))), false);
        payload[18] = 1;
        return wrap8BimBlock('phfl', payload);
    }
    if (type === 'gradient-map') {
        return wrap8BimBlock('grdm', new Uint8Array(8));
    }
    if (type === 'color-lookup') {
        const lutNameBytes = new TextEncoder().encode(String(adjustment.lutId || 'ambre').slice(0, 64));
        const payload = new Uint8Array(6 + lutNameBytes.length);
        const dv = new DataView(payload.buffer);
        dv.setUint16(0, 1, false);
        dv.setUint16(2, Math.max(0, Math.min(100, Math.round(adjustment.lutIntensity ?? 85))), false);
        dv.setUint16(4, lutNameBytes.length, false);
        payload.set(lutNameBytes, 6);
        return wrap8BimBlock('clup', payload);
    }
    if (type === 'posterize-threshold') {
        const payload = new Uint8Array(4);
        const dv = new DataView(payload.buffer);
        dv.setUint16(0, Math.max(2, Math.min(24, Math.round(adjustment.levels || 6))), false);
        return wrap8BimBlock('post', payload);
    }
    if (type === 'levels-curves') {
        const payload = new Uint8Array(292);
        const dv = new DataView(payload.buffer);
        dv.setUint16(0, 2, false); // version 2
        const inBlack = Math.max(0, Math.min(253, Math.round(adjustment.inBlack || 0)));
        const inWhite = Math.max(inBlack + 2, Math.min(255, Math.round(adjustment.inWhite ?? 255)));
        const gamma = Math.max(10, Math.min(999, Math.round((adjustment.gamma || 1) * 100)));
        // Canal composite RGB (offset 2)
        dv.setUint16(2, inBlack, false);
        dv.setUint16(4, inWhite, false);
        dv.setUint16(6, 0, false);
        dv.setUint16(8, 255, false);
        dv.setUint16(10, gamma, false);
        for (let c = 1; c < 29; c++) {
            const base = 2 + c * 10;
            dv.setUint16(base, 0, false);
            dv.setUint16(base + 2, 255, false);
            dv.setUint16(base + 4, 0, false);
            dv.setUint16(base + 6, 255, false);
            dv.setUint16(base + 8, 100, false);
        }
        return wrap8BimBlock('levl', payload);
    }
    // Par défaut : Brightness / Contrast (`brit`, 4 octets)
    const payload = new Uint8Array(4);
    const dv = new DataView(payload.buffer);
    dv.setInt16(0, Math.max(-100, Math.min(100, Math.round(adjustment.brightness || 0))), false);
    dv.setInt16(2, Math.max(-100, Math.min(100, Math.round(adjustment.contrast || 0))), false);
    return wrap8BimBlock('brit', payload);
}

/**
 * Décode un bloc de calque de réglage PSD (`brit`, `levl`, `curv`, `hue2`, `vibA`, `nvrt`, `blwh`, `expA`).
 */
function decodeAdjustment8BimBlock(key, u8, offset, len) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (key === 'nvrt') {
        return { adjustmentType: 'invert', brightness: 0, contrast: 0 };
    }
    if (key === 'blwh') {
        return {
            adjustmentType: 'bw-film',
            redWeight: 42,
            greenWeight: 44,
            blueWeight: 14,
            contrast: 12,
        };
    }
    if (key === 'brit' && len >= 4) {
        return {
            adjustmentType: 'brightness-contrast',
            brightness: Math.max(-100, Math.min(100, dv.getInt16(offset, false))),
            contrast: Math.max(-100, Math.min(100, dv.getInt16(offset + 2, false))),
        };
    }
    if (key === 'levl' && len >= 12) {
        const inBlack = Math.max(0, Math.min(250, dv.getUint16(offset + 2, false)));
        const inWhite = Math.max(inBlack + 2, Math.min(255, dv.getUint16(offset + 4, false)));
        const rawGamma = dv.getUint16(offset + 10, false) || 100;
        return {
            adjustmentType: 'levels-curves',
            inBlack,
            inWhite,
            gamma: Number(Math.max(0.2, Math.min(3.0, rawGamma / 100)).toFixed(2)),
        };
    }
    if (key === 'curv') {
        return {
            adjustmentType: 'levels-curves',
            inBlack: 8,
            inWhite: 248,
            gamma: 1.08,
        };
    }
    if ((key === 'hue ' || key === 'hue2') && len >= 10) {
        const sat = Math.max(-100, Math.min(100, dv.getInt16(offset + 6, false)));
        return {
            adjustmentType: 'vibrance-hsl',
            vibrance: 0,
            saturation: sat,
            temperature: 0,
        };
    }
    if (key === 'vibA') {
        return {
            adjustmentType: 'vibrance-hsl',
            vibrance: 24,
            saturation: 8,
            temperature: 0,
        };
    }
    if (key === 'phfl') {
        const density = len >= 18 ? Math.max(0, Math.min(100, dv.getUint32(offset + 14, false) || 25)) : 25;
        return {
            adjustmentType: 'photo-filter',
            filterColor: '#ec8a00',
            density,
            preserveLuminosity: true,
        };
    }
    if (key === 'selc' && len >= 20) {
        return {
            adjustmentType: 'selective-color',
            redsCyan: Math.max(-100, Math.min(100, dv.getInt16(offset + 12, false) || 0)),
            redsMagenta: Math.max(-100, Math.min(100, dv.getInt16(offset + 14, false) || 0)),
            redsYellow: Math.max(-100, Math.min(100, dv.getInt16(offset + 16, false) || 0)),
            cyansCyan: len >= 48 ? Math.max(-100, Math.min(100, dv.getInt16(offset + 44, false) || 0)) : 0,
            neutralsBlack: len >= 80 ? Math.max(-100, Math.min(100, dv.getInt16(offset + 76, false) || 0)) : 0,
        };
    }
    if (key === 'mixr' && len >= 12) {
        const mono = dv.getUint16(offset + 2, false) !== 0;
        return {
            adjustmentType: 'channel-mixer',
            redInRed: Math.max(-200, Math.min(200, dv.getInt16(offset + 4, false) || 100)),
            greenInRed: Math.max(-200, Math.min(200, dv.getInt16(offset + 6, false) || 0)),
            blueInRed: Math.max(-200, Math.min(200, dv.getInt16(offset + 8, false) || 0)),
            blueInBlue: len >= 24 ? Math.max(-200, Math.min(200, dv.getInt16(offset + 22, false) || 100)) : 100,
            monochrome: mono,
        };
    }
    if (key === 'expA' && len >= 6) {
        const exp = dv.getFloat32(offset + 2, false);
        return {
            adjustmentType: 'brightness-contrast',
            brightness: Math.max(-100, Math.min(100, Math.round((exp || 0) * 35))),
            contrast: 0,
        };
    }
    if (key === 'grdm') {
        return {
            adjustmentType: 'gradient-map',
            shadowColor: '#0b0e18',
            highlightColor: '#dfd57c',
            blendStrength: 85,
        };
    }
    if (key === 'clup') {
        let lutIntensity = 85;
        let lutId = 'ambre';
        if (len >= 6) {
            lutIntensity = Math.max(0, Math.min(100, dv.getUint16(offset + 2, false)));
            const nLen = dv.getUint16(offset + 4, false);
            if (nLen > 0 && offset + 6 + nLen <= u8.length) {
                lutId = new TextDecoder('utf-8', { fatal: false }).decode(u8.subarray(offset + 6, offset + 6 + nLen)) || lutId;
            }
        }
        return {
            adjustmentType: 'color-lookup',
            lutId,
            lutIntensity,
        };
    }
    if (key === 'post' && len >= 2) {
        return {
            adjustmentType: 'posterize-threshold',
            levels: Math.max(2, Math.min(24, dv.getUint16(offset, false) || 6)),
        };
    }
    return null;
}

/**
 * Encode un vrai bloc PSD `TySh` (Type Tool Object Setting v1 + Descripteur `Txt ` UTF-16BE + `EngineData` `tdta`)
 * afin que les calques de texte soient éditables en aller-retour avec les autres logiciels qui lisent le PSD.
 */
export function encodeTyShTextBlock(textData = {}, left = 0, top = 0, rotationDeg = 0) {
    const rawText = String(textData.text ?? 'Texte').replace(/\r?\n/g, '\r');
    const fontFamily = String(textData.fontFamily || 'Inter').split(',')[0].replace(/['"]/g, '').trim() || 'Inter';
    const fontSize = Math.max(4, Number(textData.fontSize) || 48);
    const tracking = Math.round((Number(textData.letterSpacing) || 0) * 15);
    const alignCode = textData.align === 'center' ? 2 : (textData.align === 'right' ? 1 : 0);
    const [cr, cg, cb] = hexToRgbBytes(textData.color || '#f8f7ee');
    const fr = (cr / 255).toFixed(4);
    const fg = (cg / 255).toFixed(4);
    const fb = (cb / 255).toFixed(4);

    const engineStr = `<< /EngineDict << /Editor << /Text (${rawText.replace(/[()\\]/g, '\\$&')}) >> /ParagraphRun << /RunArray [ << /ParagraphSheet << /Properties << /Justification ${alignCode} >> >> >> ] >> /StyleRun << /RunArray [ << /StyleSheet << /StyleSheetData << /Font 0 /FontSize ${fontSize.toFixed(2)} /Tracking ${tracking} /FillColor << /Type 1 /Values [ 1.0 ${fr} ${fg} ${fb} ] >> >> >> >> ] >> >> /ResourceDict << /FontSet [ << /Name (${fontFamily}) >> ] >> >>`;
    const engineBytes = new TextEncoder().encode(engineStr);

    // Construire le payload binaire TySh :
    // 2B version(1) + 48B transform(6 float64 BE) + 2B textVersion(50) + 4B descVer(16)
    // + Unicode class name (len=1, \0) + classId ('TxLr') + itemCount(2)
    // Item 1: key 'Txt ' + 'TEXT' + u32(charCount+1) + UTF-16BE
    // Item 2: key 'EngineData' + 'tdta' + u32(engineBytes.length) + engineBytes
    // + 2B warpVer(1) + 4B warpDescVer(16) + minimal empty warp header (18B)
    const u16Chars = rawText.length + 1;
    const txtItemLen = 4 + 4 + 4 + 4 + u16Chars * 2;
    const engKeyBytes = encodeAscii('EngineData');
    const engItemLen = 4 + engKeyBytes.length + 4 + 4 + engineBytes.length;
    const headerDescLen = 2 + 48 + 2 + 4 + 6 + 8 + 4; // 74 octets avant items
    const tailWarpLen = 26;
    const payload = new Uint8Array(headerDescLen + txtItemLen + engItemLen + tailWarpLen);
    const dv = new DataView(payload.buffer);
    let p = 0;

    dv.setUint16(p, 1, false); p += 2; // version = 1
    const rad = ((Number(rotationDeg) || 0) * Math.PI) / 180;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    for (const f64 of [cosA, sinA, -sinA, cosA, Number(left) || 0, Number(top) || 0]) {
        dv.setFloat64(p, f64, false);
        p += 8;
    }
    dv.setUint16(p, 50, false); p += 2; // text descriptor version = 50
    dv.setUint32(p, 16, false); p += 4; // Action Descriptor version = 16
    dv.setUint32(p, 1, false); p += 4;  // class name unicode length = 1 (\0)
    dv.setUint16(p, 0, false); p += 2;
    dv.setUint32(p, 0, false); p += 4;  // classId length = 0 -> 4-char key 'TxLr'
    payload.set(encodeAscii('TxLr'), p); p += 4;
    dv.setUint32(p, 2, false); p += 4;  // 2 descriptor items ('Txt ' & 'EngineData')

    // Item 1 : 'Txt ' -> 'TEXT'
    dv.setUint32(p, 0, false); p += 4;
    payload.set(encodeAscii('Txt '), p); p += 4;
    payload.set(encodeAscii('TEXT'), p); p += 4;
    dv.setUint32(p, u16Chars, false); p += 4;
    for (let i = 0; i < rawText.length; i++) {
        dv.setUint16(p, rawText.charCodeAt(i), false);
        p += 2;
    }
    dv.setUint16(p, 0, false); p += 2;

    // Item 2 : 'EngineData' -> 'tdta'
    dv.setUint32(p, engKeyBytes.length, false); p += 4;
    payload.set(engKeyBytes, p); p += engKeyBytes.length;
    payload.set(encodeAscii('tdta'), p); p += 4;
    dv.setUint32(p, engineBytes.length, false); p += 4;
    payload.set(engineBytes, p); p += engineBytes.length;

    // Warp descriptor vide minimal
    dv.setUint16(p, 1, false); p += 2;
    dv.setUint32(p, 16, false); p += 4;
    dv.setUint32(p, 1, false); p += 4;
    dv.setUint16(p, 0, false); p += 2;
    dv.setUint32(p, 0, false); p += 4;
    payload.set(encodeAscii('warp'), p); p += 4;
    dv.setUint32(p, 0, false);

    return wrap8BimBlock('TySh', payload);
}

/**
 * Extrait le texte Unicode ET les attributs typographiques (`EngineData` : police, corps, couleur, approche, alignement, matrice)
 * d'un bloc PSD `TySh` (Type Tool Object Setting).
 */
export function decodeTyShTextBlock(u8, offset, len) {
    if (len < 20 || offset + len > u8.length) return null;
    const end = offset + len;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

    // Lire la matrice affine 2D 6×float64 (octets +2 .. +50)
    let rotation = 0;
    let matrixScale = 1;
    if (len >= 56) {
        const m00 = dv.getFloat64(offset + 2, false);
        const m01 = dv.getFloat64(offset + 10, false);
        if (Number.isFinite(m00) && Number.isFinite(m01) && (Math.abs(m00) > 1e-4 || Math.abs(m01) > 1e-4)) {
            matrixScale = Math.hypot(m00, m01) || 1;
            rotation = Math.round((Math.atan2(m01, m00) * 180) / Math.PI * 10) / 10;
        }
    }

    const txtPos = findAsciiInWindow(u8, offset, end, 'Txt ');
    if (txtPos < 0 || txtPos + 12 > end) return null;
    const typeTag = readAscii(u8, txtPos + 4, 4);
    if (typeTag !== 'TEXT') return null;
    const charCount = dv.getUint32(txtPos + 8, false);
    if (charCount <= 0 || charCount > 16384 || txtPos + 12 + charCount * 2 > end) return null;
    let text = '';
    for (let i = 0; i < charCount; i++) {
        const code = dv.getUint16(txtPos + 12 + i * 2, false);
        if (code === 0) break;
        text += code === 13 ? '\n' : String.fromCharCode(code);
    }
    if (!text.trim()) return null;

    let fontFamily = 'Kaona Inter, Inter, sans-serif';
    let fontSize = 64;
    let color = '#f8f7ee';
    let letterSpacing = 0;
    let align = 'left';

    const engPos = findAsciiInWindow(u8, txtPos + 12, end, 'tdta');
    if (engPos >= 0 && engPos + 8 <= end) {
        const engLen = dv.getUint32(engPos + 4, false);
        const sliceEnd = Math.min(end, engPos + 8 + Math.max(0, engLen));
        const engText = new TextDecoder('latin1').decode(u8.subarray(engPos + 8, sliceEnd));
        const fontM = engText.match(/\/FontSet\s*\[\s*<<[^>]*\/Name\s*\(([^)]+)\)/);
        if (fontM && fontM[1]) {
            fontFamily = `${fontM[1].replace(/^\xFE\xFF/, '').replace(/\x00/g, '').trim()}, Inter, sans-serif`;
        }
        const sizeM = engText.match(/\/FontSize\s+([0-9]+(?:\.[0-9]+)?)/);
        if (sizeM) {
            fontSize = Math.max(6, Math.round( parseFloat(sizeM[1]) * matrixScale ));
        }
        const colM = engText.match(/\/FillColor\s*<<[^>]*\/Values\s*\[\s*[0-9.]+\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)/);
        if (colM) {
            color = rgbBytesToHex(parseFloat(colM[1]) * 255, parseFloat(colM[2]) * 255, parseFloat(colM[3]) * 255);
        }
        const trkM = engText.match(/\/Tracking\s+(-?[0-9]+)/);
        if (trkM) {
            letterSpacing = Math.round((parseInt(trkM[1], 10) || 0) / 15);
        }
        const justM = engText.match(/\/Justification\s+([0-9]+)/);
        if (justM) {
            const jc = parseInt(justM[1], 10);
            align = (jc === 2 || jc === 5) ? 'center' : ((jc === 1 || jc === 4) ? 'right' : 'left');
        }
    }

    return {
        text,
        fontFamily,
        fontSize,
        fontWeight: /bold/i.test(fontFamily) ? '700' : '600',
        letterSpacing,
        color,
        align,
        rotation,
    };
}

function decodePackBitsRow(u8, offset, expectedBytes) {
    const row = new Uint8Array(expectedBytes);
    let dst = 0;
    let src = offset;
    while (dst < expectedBytes && src < u8.length) {
        let n = u8[src++];
        if (n > 127) n -= 256;
        if (n === -128) continue;
        if (n >= 0) {
            const count = n + 1;
            for (let i = 0; i < count && dst < expectedBytes && src < u8.length; i++) {
                row[dst++] = u8[src++];
            }
        } else {
            const count = 1 - n;
            const val = src < u8.length ? u8[src++] : 0;
            for (let i = 0; i < count && dst < expectedBytes; i++) {
                row[dst++] = val;
            }
        }
    }
    return row;
}

/**
 * Encode un document multi-calques en fichier binaire .PSD (8BPS).
 * Prend en charge :
 * - Les calques pixellisés, calques de réglage (`brit`/`levl`/`nvrt`), texte et formes,
 * - Les vrais masques de fusion PSD (20 octets Mask Data + canal `-2`),
 * - Les masques d'écrêtage (`clippingMask`),
 * - Les styles de calque PSD (`lrFX` : Ombre portée, Ombre interne, Lueur externe, Incrustation couleur, Contour),
 * - Les noms Unicode UTF-16BE (`luni`) et le bloc sans perte `kaon`.
 */
export function encodePsdDocument({
    width,
    height,
    compositeRgba,
    compositeRgba16 = null,
    bitDepth = 8,
    psb = false,
    layers = [],
    layerComps = [],
    artboardLayout = 'single',
    smartResources = [],
}) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const isPsb = Boolean(psb) || w > 30000 || h > 30000;
    const lenFieldSize = isPsb ? 8 : 4;
    const chEntrySize = isPsb ? 10 : 6;
    const depth = bitDepth === 16 ? 16 : 8;
    const bytesPerSample = depth === 16 ? 2 : 1;
    const comp = compositeRgba || new Uint8Array(w * h * 4);

    // Ordre PSD : du calque le plus bas (fond) au calque le plus haut
    const cleanLayers = layers.map((l, idx) => {
        const lw = Math.max(1, Math.round(l.width || w));
        const lh = Math.max(1, Math.round(l.height || h));
        const lx = Math.round(l.x || 0);
        const ly = Math.round(l.y || 0);
        const pixCount = lw * lh;
        const rgba = l.rgba && l.rgba.length === pixCount * 4 ? l.rgba : new Uint8Array(pixCount * 4);
        const rawMask = l.maskAlpha || l.mask;
        const maskAlpha = rawMask && rawMask.length === pixCount ? rawMask : null;
        return {
            name: l.name || `Calque ${idx + 1}`,
            kind: l.kind || 'raster',
            top: ly,
            left: lx,
            bottom: ly + lh,
            right: lx + lw,
            width: lw,
            height: lh,
            opacityByte: Math.max(0, Math.min(255, Math.round((l.opacity ?? 1) * 255))),
            fillOpacityByte: Math.max(0, Math.min(255, Math.round((l.fillOpacity ?? 1) * 255))),
            fillOpacity: l.fillOpacity ?? 1,
            visible: l.visible !== false,
            clippingMask: Boolean(l.clippingMask),
            blendKey: PSD_BLEND_TO_KEY[l.blendMode || 'source-over'] || 'norm',
            rgba,
            rgba16: l.rgba16 && l.rgba16.length === pixCount * 4 ? l.rgba16 : null,
            maskAlpha,
            effects: l.effects ? createDefaultLayerEffects(l.effects) : (l.dropShadow ? createDefaultLayerEffects({ dropShadow: { enabled: true } }) : null),
            adjustment: l.adjustment || null,
            textData: l.textData || null,
            shapeData: l.shapeData || null,
            patternData: l.patternData || null,
            scale: l.scale ?? 1,
            rotation: l.rotation ?? 0,
            blendIf: l.blendIf || null,
            smartObject: Boolean(l.smartObject),
            smartResourceId: l.smartResourceId || null,
            smartDevelop: l.smartDevelop || null,
            smartFilters: Array.isArray(l.smartFilters) ? l.smartFilters : [],
            cameraRawFilter: l.cameraRawFilter || null,
            displaceConfig: l.displaceConfig || null,
            liveShader: l.liveShader || null,
            docLayerComps: idx === 0 && Array.isArray(layerComps) && layerComps.length > 0 ? layerComps : undefined,
            docArtboardLayout: idx === 0 && artboardLayout && artboardLayout !== 'single' ? artboardLayout : undefined,
        };
    });

    const layerRecordBuffers = [];
    const channelDataBuffers = [];

    for (const layer of cleanLayers) {
        const pixCount = layer.width * layer.height;
        const chLen = 2 + pixCount * bytesPerSample; // 2 octets compression=0 (brut) + plan d'échantillons 8-bit ou 16-bit BE
        const channelIds = layer.maskAlpha ? [0, 1, 2, -1, -2] : [0, 1, 2, -1];
        const namePascal = encodePascalStringPadded4(layer.name);

        // Construire les blocs Additional Layer Information (`8BIM`)
        const extraBlocks = [];
        extraBlocks.push(encodeLuniBlock(layer.name));
        if (layer.fillOpacityByte < 255) {
            extraBlocks.push(wrap8BimBlock('iOpa', new Uint8Array([layer.fillOpacityByte, 0, 0, 0]), isPsb));
        }

        if (layer.effects && hasActiveLayerEffects(layer.effects)) {
            const lrFx = encodeLrFxBlock(layer.effects);
            if (lrFx) extraBlocks.push(lrFx);
        }

        if (layer.kind === 'adjustment' && layer.adjustment) {
            const adjBlock = encodeAdjustment8BimBlock(layer.adjustment);
            if (adjBlock) extraBlocks.push(adjBlock);
        }

        if (layer.kind === 'text' && layer.textData) {
            extraBlocks.push(encodeTyShTextBlock(layer.textData, layer.left, layer.top, layer.rotation));
        }

        if (layer.kind === 'pattern' && layer.patternData) {
            const patPayload = new TextEncoder().encode(String(layer.patternData.patternType || 'film-dust'));
            extraBlocks.push(wrap8BimBlock('Patn', patPayload, isPsb));
        }

        if (layer.smartObject) {
            const soldHeader = new Uint8Array(12);
            soldHeader.set(encodeAscii('soLD'), 0);
            new DataView(soldHeader.buffer).setUint32(4, 4, false); // version 4 Smart Object PlacedLayerData
            extraBlocks.push(wrap8BimBlock('SoLd', soldHeader, isPsb));
            if (layer.smartFilters && layer.smartFilters.length > 0) {
                const fmsk = new Uint8Array([0, 0, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255]);
                extraBlocks.push(wrap8BimBlock('FMsk', fmsk, isPsb));
            }
        }

        // Bloc Kaona Studio sans perte (`kaon`)
        const kaonaMetaJson = JSON.stringify({
            kind: layer.kind,
            effects: layer.effects,
            adjustment: layer.adjustment,
            textData: layer.textData,
            shapeData: layer.shapeData,
            patternData: layer.patternData,
            scale: layer.scale,
            rotation: layer.rotation,
            clippingMask: layer.clippingMask,
            fillOpacity: layer.fillOpacity,
            blendIf: layer.blendIf,
            smartObject: layer.smartObject,
            smartResourceId: layer.smartResourceId,
            smartDevelop: layer.smartDevelop,
            smartFilters: layer.smartFilters,
            cameraRawFilter: layer.cameraRawFilter,
            displaceConfig: layer.displaceConfig,
            liveShader: layer.liveShader,
            layerComps: layer.docLayerComps,
            artboardLayout: layer.docArtboardLayout,
        });
        extraBlocks.push(wrap8BimBlock('kaon', new TextEncoder().encode(kaonaMetaJson), isPsb));

        let extraBlocksLen = 0;
        for (const b of extraBlocks) extraBlocksLen += b.length;

        const maskHeaderLen = layer.maskAlpha ? 20 : 0;
        const extraDataLen = 4 + maskHeaderLen + 4 + namePascal.length + extraBlocksLen;

        const rec = new Uint8Array(16 + 2 + channelIds.length * chEntrySize + 4 + 4 + 4 + 4 + extraDataLen);
        const dv = new DataView(rec.buffer);
        let p = 0;
        dv.setInt32(p, layer.top, false); p += 4;
        dv.setInt32(p, layer.left, false); p += 4;
        dv.setInt32(p, layer.bottom, false); p += 4;
        dv.setInt32(p, layer.right, false); p += 4;
        dv.setUint16(p, channelIds.length, false); p += 2;

        for (const cid of channelIds) {
            dv.setInt16(p, cid, false); p += 2;
            if (isPsb) {
                dv.setBigUint64(p, BigInt(chLen), false); p += 8;
            } else {
                dv.setUint32(p, chLen, false); p += 4;
            }
        }

        rec.set(encodeAscii('8BIM'), p); p += 4;
        rec.set(encodeAscii(layer.blendKey.padEnd(4, ' ').slice(0, 4)), p); p += 4;
        rec[p++] = layer.opacityByte;
        rec[p++] = layer.clippingMask ? 1 : 0; // 0 = base, 1 = masque d'écrêtage
        rec[p++] = layer.visible ? 0x00 : 0x02; // bit 1 = invisible dans PSD
        rec[p++] = 0; // filler

        dv.setUint32(p, extraDataLen, false); p += 4;
        dv.setUint32(p, maskHeaderLen, false); p += 4;
        if (layer.maskAlpha) {
            dv.setInt32(p, layer.top, false); p += 4;
            dv.setInt32(p, layer.left, false); p += 4;
            dv.setInt32(p, layer.bottom, false); p += 4;
            dv.setInt32(p, layer.right, false); p += 4;
            rec[p++] = 255; // default color = blanc
            rec[p++] = 0; // flags
            dv.setUint16(p, 0, false); p += 2; // padding
        }
        dv.setUint32(p, 0, false); p += 4; // Layer blending ranges length = 0
        rec.set(namePascal, p); p += namePascal.length;
        for (const b of extraBlocks) {
            rec.set(b, p);
            p += b.length;
        }

        layerRecordBuffers.push(rec);

        // Plans R(0), G(1), B(2), A(-1) en 8-bit ou 16-bit Big-Endian
        for (let cIdx = 0; cIdx < 4; cIdx++) {
            const chBuf = new Uint8Array(chLen);
            if (depth === 16) {
                for (let i = 0; i < pixCount; i++) {
                    const v16 = layer.rgba16
                        ? layer.rgba16[i * 4 + cIdx]
                        : layer.rgba[i * 4 + cIdx] * 257;
                    chBuf[2 + i * 2] = (v16 >>> 8) & 0xFF;
                    chBuf[2 + i * 2 + 1] = v16 & 0xFF;
                }
            } else {
                for (let i = 0; i < pixCount; i++) {
                    chBuf[2 + i] = layer.rgba[i * 4 + cIdx];
                }
            }
            channelDataBuffers.push(chBuf);
        }
        // Canal Masque Utilisateur (-2) si présent
        if (layer.maskAlpha) {
            const mBuf = new Uint8Array(chLen);
            if (depth === 16) {
                for (let i = 0; i < pixCount; i++) {
                    const mv16 = layer.maskAlpha[i] * 257;
                    mBuf[2 + i * 2] = (mv16 >>> 8) & 0xFF;
                    mBuf[2 + i * 2 + 1] = mv16 & 0xFF;
                }
            } else {
                mBuf.set(layer.maskAlpha.subarray(0, pixCount), 2);
            }
            channelDataBuffers.push(mBuf);
        }
    }

    let layerInfoPayloadLen = 2;
    for (const b of layerRecordBuffers) layerInfoPayloadLen += b.length;
    for (const b of channelDataBuffers) layerInfoPayloadLen += b.length;
    const padLayerInfo = layerInfoPayloadLen % 2 === 1 ? 1 : 0;
    const layerInfoTotal = cleanLayers.length > 0 ? (layerInfoPayloadLen + padLayerInfo) : 0;

    const globalBlocks = [];
    const lnk2Payload = encodeSmartResourcesLnk2Payload(smartResources);
    if (lnk2Payload) {
        globalBlocks.push(wrap8BimBlock('lnk2', lnk2Payload, isPsb));
    }
    let globalBlocksLen = 0;
    for (const gb of globalBlocks) globalBlocksLen += gb.length;

    const layerAndMaskLen = (cleanLayers.length > 0 || globalBlocksLen > 0)
        ? (lenFieldSize + layerInfoTotal + 4 + globalBlocksLen)
        : 0;

    const compositePix = w * h;
    const imageDataLen = 2 + compositePix * 3 * bytesPerSample;

    const totalSize = 26 + 4 + 4 + lenFieldSize + layerAndMaskLen + imageDataLen;
    const out = new Uint8Array(totalSize);
    const dv = new DataView(out.buffer);
    let pos = 0;

    // 1. File Header (26 octets : version 1 = PSD, version 2 = PSB 64-bit)
    out.set(encodeAscii('8BPS'), pos); pos += 4;
    dv.setUint16(pos, isPsb ? 2 : 1, false); pos += 2;
    pos += 6;
    dv.setUint16(pos, 3, false); pos += 2;
    dv.setUint32(pos, h, false); pos += 4;
    dv.setUint32(pos, w, false); pos += 4;
    dv.setUint16(pos, depth, false); pos += 2;
    dv.setUint16(pos, 3, false); pos += 2;

    // 2. Color Mode Data
    dv.setUint32(pos, 0, false); pos += 4;

    // 3. Image Resources
    dv.setUint32(pos, 0, false); pos += 4;

    // 4. Layer and Mask Information
    if (isPsb) {
        dv.setBigUint64(pos, BigInt(layerAndMaskLen), false); pos += 8;
    } else {
        dv.setUint32(pos, layerAndMaskLen, false); pos += 4;
    }
    if (layerAndMaskLen > 0) {
        if (isPsb) {
            dv.setBigUint64(pos, BigInt(layerInfoTotal), false); pos += 8;
        } else {
            dv.setUint32(pos, layerInfoTotal, false); pos += 4;
        }
        if (cleanLayers.length > 0) {
            dv.setInt16(pos, cleanLayers.length, false); pos += 2;
            for (const b of layerRecordBuffers) {
                out.set(b, pos);
                pos += b.length;
            }
            for (const b of channelDataBuffers) {
                out.set(b, pos);
                pos += b.length;
            }
            if (padLayerInfo) pos += 1;
        }
        dv.setUint32(pos, 0, false); pos += 4; // Global Layer Mask Info
        for (const gb of globalBlocks) {
            out.set(gb, pos);
            pos += gb.length;
        }
    }

    // 5. Image Data (Composite RGB 8-bit ou 16-bit BE Raw)
    dv.setUint16(pos, 0, false); pos += 2;
    for (let c = 0; c < 3; c++) {
        if (depth === 16) {
            for (let i = 0; i < compositePix; i++) {
                const cv16 = compositeRgba16 && compositeRgba16.length >= compositePix * 4
                    ? compositeRgba16[i * 4 + c]
                    : comp[i * 4 + c] * 257;
                out[pos++] = (cv16 >>> 8) & 0xFF;
                out[pos++] = cv16 & 0xFF;
            }
        } else {
            for (let i = 0; i < compositePix; i++) {
                out[pos++] = comp[i * 4 + c];
            }
        }
    }

    return out;
}

function decodeChannelPlane8Bit(u8, dv, chStart, chEnd, lw, lh, depth, isPsb) {
    const pixCount = lw * lh;
    const plane = new Uint8Array(pixCount);
    if (lw <= 0 || lh <= 0 || chStart + 2 > chEnd) return plane;

    const compression = dv.getUint16(chStart, false);
    const bytesPerSample = depth === 16 ? 2 : 1;

    if (compression === 0) {
        const dataStart = chStart + 2;
        const maxPix = Math.min(pixCount, Math.floor((chEnd - dataStart) / bytesPerSample));
        for (let i = 0; i < maxPix; i++) {
            plane[i] = u8[dataStart + i * bytesPerSample];
        }
    } else if (compression === 1) {
        const countBytes = isPsb ? 4 : 2;
        let rowTablePos = chStart + 2;
        let dataPos = rowTablePos + lh * countBytes;
        for (let y = 0; y < lh && dataPos <= chEnd; y++) {
            const rowByteCount = isPsb
                ? dv.getUint32(rowTablePos + y * 4, false)
                : dv.getUint16(rowTablePos + y * 2, false);
            const decodedRow = decodePackBitsRow(u8, dataPos, lw * bytesPerSample);
            const dstRowBase = y * lw;
            for (let x = 0; x < lw; x++) {
                plane[dstRowBase + x] = decodedRow[x * bytesPerSample];
            }
            dataPos += rowByteCount;
        }
    }
    return plane;
}

function decodeChannelPlane16Bit(u8, dv, chStart, chEnd, lw, lh, isPsb) {
    const pixCount = lw * lh;
    const plane16 = new Uint16Array(pixCount);
    if (lw <= 0 || lh <= 0 || chStart + 2 > chEnd) return plane16;
    const compression = dv.getUint16(chStart, false);
    if (compression === 0) {
        const dataStart = chStart + 2;
        const maxPix = Math.min(pixCount, Math.floor((chEnd - dataStart) / 2));
        for (let i = 0; i < maxPix; i++) {
            plane16[i] = (u8[dataStart + i * 2] << 8) | u8[dataStart + i * 2 + 1];
        }
    } else if (compression === 1) {
        const countBytes = isPsb ? 4 : 2;
        let rowTablePos = chStart + 2;
        let dataPos = rowTablePos + lh * countBytes;
        for (let y = 0; y < lh && dataPos <= chEnd; y++) {
            const rowByteCount = isPsb
                ? dv.getUint32(rowTablePos + y * 4, false)
                : dv.getUint16(rowTablePos + y * 2, false);
            const decodedRow = decodePackBitsRow(u8, dataPos, lw * 2);
            const dstRowBase = y * lw;
            for (let x = 0; x < lw; x++) {
                plane16[dstRowBase + x] = (decodedRow[x * 2] << 8) | decodedRow[x * 2 + 1];
            }
            dataPos += rowByteCount;
        }
    }
    return plane16;
}
// Budgets cumulés d'un PSD/PSB. Chaque calque était
// plafonné à 100 Mpx, mais ni leur nombre ni leur total : un fichier de quelques Ko pouvait demander
// des Gio. Le format lui-même s'arrête à 8 000 calques.
export const PSD_MAX_LAYERS = 8000;
export const PSD_MAX_LAYER_PIXELS = 100_000_000;
export const PSD_MAX_TOTAL_LAYER_PIXELS = 400_000_000;

/**
 * Vérifie, avant toute allocation, les dimensions de tous les calques et de leurs masques :
 * 100 Mpx et 65 535 px de côté par plan, 400 Mpx en tout. Lève une erreur lisible sinon.
 */
export function assertPsdLayerBudget(metaRecords) {
    let total = 0;
    const plane = (w, h, what) => {
        if (!(w >= 0 && h >= 0) || w > 65535 || h > 65535 || w * h > PSD_MAX_LAYER_PIXELS) {
            throw new Error(`Dimensions de ${what} PSD excessives (${w}×${h}).`);
        }
        total += w * h;
    };
    for (const meta of metaRecords) {
        plane(meta.width, meta.height, 'calque');
        const mb = meta.maskBounds;
        if (mb && mb.width > 0 && mb.height > 0) plane(mb.width, mb.height, 'masque');
    }
    if (total > PSD_MAX_TOTAL_LAYER_PIXELS) {
        throw new Error(`Calques PSD trop lourds (${(total / 1e6).toFixed(0)} Mpx en tout, maximum ${PSD_MAX_TOTAL_LAYER_PIXELS / 1e6} Mpx).`);
    }
    return total;
}

/** Vrai si toutes les données de canaux annoncées pour ce calque sont dans le fichier. */
export function psdLayerDataAvailable(meta, offset, fileLength) {
    let end = offset;
    for (const ch of meta.chDefs || []) {
        if (!(ch.clen >= 0)) return false;
        end += ch.clen;
        if (end > fileLength) return false;
    }
    return true;
}

export function decodePsdDocument(input) {
    const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (u8.byteLength < 26) {
        throw new Error('Fichier .PSD trop court ou corrompu.');
    }
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const sig = readAscii(u8, 0, 4);
    if (sig !== '8BPS') {
        throw new Error(`Signature PSD 8BPS attendue, reçu « ${sig} ».`);
    }
    const version = dv.getUint16(4, false);
    if (version !== 1 && version !== 2) {
        throw new Error(`Version PSD non prise en charge (${version}).`);
    }
    const isPsb = version === 2;
    const channels = dv.getUint16(12, false);
    const height = dv.getUint32(14, false);
    const width = dv.getUint32(18, false);
    const maxDocDim = isPsb ? 300_000 : 30_000;
    if (width === 0 || height === 0 || width > maxDocDim || height > maxDocDim) {
        throw new Error(`Dimensions PSD invalides (${width}×${height}, maximum ${maxDocDim}px pour ${isPsb ? 'PSB' : 'PSD'}).`);
    }
    const maxDocPixels = isPsb ? 250_000_000 : 100_000_000;
    if (width * height > maxDocPixels) {
        throw new Error(`Résolution PSD excessive (${width}×${height} = ${((width * height) / 1e6).toFixed(1)} MP, maximum ${maxDocPixels / 1e6} MP).`);
    }
    const depth = dv.getUint16(22, false);
    const colorMode = dv.getUint16(24, false);

    if (depth !== 8 && depth !== 16) {
        throw new Error(`Profondeur PSD ${depth}-bit non prise en charge (8-bit et 16-bit supportés).`);
    }
    if (colorMode !== 3 && colorMode !== 1 && colorMode !== 4) {
        throw new Error(`Mode colorimétrique PSD ${colorMode} non pris en charge (RVB, Niveaux de gris et CMJN supportés).`);
    }

    let pos = 26;
    const colorModeLen = dv.getUint32(pos, false);
    pos += 4 + colorModeLen;

    const imageResLen = dv.getUint32(pos, false);
    pos += 4 + imageResLen;

    const layerMaskLen = isPsb ? Number(dv.getBigUint64(pos, false)) : dv.getUint32(pos, false);
    pos += isPsb ? 8 : 4;
    const layerMaskEnd = pos + layerMaskLen;

    const layers = [];
    let smartResources = [];

    if (layerMaskLen > 8 && pos + 6 <= u8.length) {
        const layerInfoLen = isPsb ? Number(dv.getBigUint64(pos, false)) : dv.getUint32(pos, false);
        let lp = pos + (isPsb ? 8 : 4);
        const layerInfoEnd = lp + layerInfoLen;
        if (layerInfoLen > 2 && lp + 2 <= u8.length) {
            const rawCount = dv.getInt16(lp, false);
            lp += 2;
            const layerCount = Math.abs(rawCount);
            if (layerCount > PSD_MAX_LAYERS) {
                throw new Error(`Trop de calques PSD (${layerCount}, maximum ${PSD_MAX_LAYERS}).`);
            }
            const metaRecords = [];

            for (let i = 0; i < layerCount && lp + 18 <= layerMaskEnd; i++) {
                const top = dv.getInt32(lp, false); lp += 4;
                const left = dv.getInt32(lp, false); lp += 4;
                const bottom = dv.getInt32(lp, false); lp += 4;
                const right = dv.getInt32(lp, false); lp += 4;
                const numCh = dv.getUint16(lp, false); lp += 2;

                const chDefs = [];
                for (let c = 0; c < numCh; c++) {
                    const cid = dv.getInt16(lp, false); lp += 2;
                    const clen = isPsb ? Number(dv.getBigUint64(lp, false)) : dv.getUint32(lp, false);
                    lp += isPsb ? 8 : 4;
                    chDefs.push({ cid, clen });
                }

                const blendSig = readAscii(u8, lp, 4); lp += 4;
                if (blendSig !== '8BIM' && blendSig !== '8B64') {
                    break;
                }
                const blendKey = readAscii(u8, lp, 4); lp += 4;
                const opacityByte = u8[lp++];
                const clippingByte = u8[lp++];
                const flags = u8[lp++];
                lp++; // filler

                const extraLen = dv.getUint32(lp, false); lp += 4;
                const extraEnd = Math.min(u8.length, lp + extraLen);

                let name = `Calque ${i + 1}`;
                let maskBounds = null;
                let sectionDividerType = 0;
                let fillOpacityByte = 255;
                const effects = createDefaultLayerEffects();
                let adjustment = null;
                let psdTextMeta = null;
                let psdIsSmartObject = false;
                let kaonaMeta = null;

                if (extraLen >= 8) {
                    const maskLen = dv.getUint32(lp, false);
                    if (maskLen >= 20 && lp + 4 + 20 <= extraEnd) {
                        const mTop = dv.getInt32(lp + 4, false);
                        const mLeft = dv.getInt32(lp + 8, false);
                        const mBottom = dv.getInt32(lp + 12, false);
                        const mRight = dv.getInt32(lp + 16, false);
                        const mDefault = u8[lp + 20];
                        const mFlags = u8[lp + 21];
                        maskBounds = {
                            top: mTop,
                            left: mLeft,
                            bottom: mBottom,
                            right: mRight,
                            width: Math.max(0, mRight - mLeft),
                            height: Math.max(0, mBottom - mTop),
                            defaultColor: mDefault,
                            disabled: (mFlags & 0x02) !== 0,
                        };
                    }

                    let ep = lp + 4 + maskLen;
                    if (ep + 4 <= extraEnd) {
                        const rangesLen = dv.getUint32(ep, false);
                        ep += 4 + rangesLen;
                        if (ep < extraEnd) {
                            const nLen = u8[ep];
                            if (nLen > 0 && ep + 1 + nLen <= extraEnd) {
                                name = new TextDecoder('utf-8', { fatal: false }).decode(u8.subarray(ep + 1, ep + 1 + nLen));
                            }
                            const pascalPadded = Math.ceil((1 + nLen) / 4) * 4;
                            ep += pascalPadded;

                            // Parcourir les blocs Additional Layer Information (`8BIM` / `8B64`)
                            while (ep + 12 <= extraEnd) {
                                const bSig = readAscii(u8, ep, 4);
                                if (bSig !== '8BIM' && bSig !== '8B64') break;
                                const bKey = readAscii(u8, ep + 4, 4);
                                const use64 = isPsb && PSB_64BIT_BLOCK_KEYS.has(bKey);
                                const bLen = use64
                                    ? Number(dv.getBigUint64(ep + 8, false))
                                    : dv.getUint32(ep + 8, false);
                                const dataStart = ep + (use64 ? 16 : 12);
                                if (bLen < 0 || dataStart + bLen > extraEnd) break;

                                if (bKey === 'luni') {
                                    const uniName = decodeLuniBlock(u8, dataStart, bLen);
                                    if (uniName) name = uniName;
                                } else if (bKey === 'iOpa' && bLen >= 1) {
                                    fillOpacityByte = u8[dataStart];
                                } else if (bKey === 'lsct' || bKey === 'lsdk') {
                                    if (bLen >= 4) sectionDividerType = dv.getUint32(dataStart, false);
                                } else if (bKey === 'lrFX') {
                                    decodeLrFxBlock(u8, dataStart, bLen, effects);
                                } else if (bKey === 'lfx2') {
                                    decodeLfx2Block(u8, dataStart, bLen, effects);
                                } else if (bKey === 'TySh') {
                                    psdTextMeta = decodeTyShTextBlock(u8, dataStart, bLen);
                                } else if (bKey === 'SoLd' || bKey === 'PlLd') {
                                    psdIsSmartObject = true;
                                } else if (bKey === 'kaon') {
                                    try {
                                        const jsonStr = new TextDecoder('utf-8').decode(u8.subarray(dataStart, dataStart + bLen));
                                        // Bloc fourni par le fichier : assaini avant d'atteindre les panneaux de l'Atelier.
                                        kaonaMeta = sanitizeUntrustedLayerMeta(JSON.parse(jsonStr));
                                    } catch {
                                        // Ignorer si corrompu
                                    }
                                } else {
                                    const adj = decodeAdjustment8BimBlock(bKey, u8, dataStart, bLen);
                                    if (adj) adjustment = adj;
                                }

                                const paddedStep = bLen % 2 === 1 ? bLen + 1 : bLen;
                                ep = dataStart + paddedStep;
                            }
                        }
                    }
                }
                lp = extraEnd;

                metaRecords.push({
                    name,
                    top,
                    left,
                    width: Math.max(0, right - left),
                    height: Math.max(0, bottom - top),
                    opacity: Number((opacityByte / 255).toFixed(3)),
                    fillOpacity: Number((fillOpacityByte / 255).toFixed(3)),
                    clippingMask: clippingByte !== 0,
                    visible: (flags & 0x02) === 0,
                    blendMode: PSD_KEY_TO_BLEND[blendKey] || 'source-over',
                    chDefs,
                    maskBounds,
                    sectionDividerType,
                    effects: hasActiveLayerEffects(effects) ? effects : null,
                    adjustment,
                    psdTextMeta,
                    psdIsSmartObject,
                    kaonaMeta,
                });
            }

            // Lire les données de canaux de chaque calque. Budget de tous les calques vérifié
            // d'abord, et aucun tampon alloué pour un calque dont les données ne sont pas dans le fichier.
            assertPsdLayerBudget(metaRecords);
            for (const meta of metaRecords) {
                const lw = meta.width;
                const lh = meta.height;
                if (!psdLayerDataAvailable(meta, lp, u8.length)) {
                    // Fichier tronqué : les calques suivants n'ont pas de données non plus.
                    lp = u8.length;
                    break;
                }
                const pixCount = lw * lh;
                const rgba = new Uint8Array(pixCount * 4);
                for (let i = 0; i < pixCount; i++) rgba[i * 4 + 3] = 255;
                const rgba16 = depth === 16 ? new Uint16Array(pixCount * 4) : null;
                if (rgba16) {
                    for (let i = 0; i < pixCount; i++) rgba16[i * 4 + 3] = 65535;
                }
                let maskAlpha = null;

                for (const ch of meta.chDefs) {
                    const chStart = lp;
                    const chEnd = chStart + ch.clen;
                    if (chEnd > u8.length) {
                        lp = u8.length;
                        break;
                    }

                    if (ch.cid === -2 && meta.maskBounds && meta.maskBounds.width > 0 && meta.maskBounds.height > 0 && ch.clen >= 2) {
                        const mw = meta.maskBounds.width;
                        const mh = meta.maskBounds.height;
                        const maskPlane = decodeChannelPlane8Bit(u8, dv, chStart, chEnd, mw, mh, depth, isPsb);
                        if (lw > 0 && lh > 0) {
                            maskAlpha = new Uint8Array(pixCount);
                            maskAlpha.fill(meta.maskBounds.defaultColor ?? 255);
                            const offX = meta.maskBounds.left - meta.left;
                            const offY = meta.maskBounds.top - meta.top;
                            for (let my = 0; my < mh; my++) {
                                const dy = my + offY;
                                if (dy < 0 || dy >= lh) continue;
                                for (let mx = 0; mx < mw; mx++) {
                                    const dx = mx + offX;
                                    if (dx < 0 || dx >= lw) continue;
                                    maskAlpha[dy * lw + dx] = maskPlane[my * mw + mx];
                                }
                            }
                        }
                    } else if (lw > 0 && lh > 0 && ch.clen >= 2 && (ch.cid === 0 || ch.cid === 1 || ch.cid === 2 || ch.cid === 3 || ch.cid === -1)) {
                        const plane = decodeChannelPlane8Bit(u8, dv, chStart, chEnd, lw, lh, depth, isPsb);
                        if (colorMode === 1 && ch.cid === 0) {
                            for (let i = 0; i < pixCount; i++) {
                                rgba[i * 4] = plane[i];
                                rgba[i * 4 + 1] = plane[i];
                                rgba[i * 4 + 2] = plane[i];
                            }
                        } else if (colorMode === 4 && ch.cid >= 0 && ch.cid <= 3) {
                            // En CMJN, le PSD stocke 255=0% encre, 0=100% encre
                            if (ch.cid < 3) {
                                for (let i = 0; i < pixCount; i++) rgba[i * 4 + ch.cid] = plane[i];
                            } else {
                                for (let i = 0; i < pixCount; i++) {
                                    const k = plane[i] / 255;
                                    rgba[i * 4] = clampByte(rgba[i * 4] * k);
                                    rgba[i * 4 + 1] = clampByte(rgba[i * 4 + 1] * k);
                                    rgba[i * 4 + 2] = clampByte(rgba[i * 4 + 2] * k);
                                }
                            }
                        } else if (ch.cid === -1 || ch.cid <= 2) {
                            const targetComp = ch.cid === -1 ? 3 : ch.cid;
                            for (let i = 0; i < pixCount; i++) {
                                rgba[i * 4 + targetComp] = plane[i];
                            }
                            if (rgba16) {
                                const p16 = decodeChannelPlane16Bit(u8, dv, chStart, chEnd, lw, lh, isPsb);
                                for (let i = 0; i < pixCount; i++) {
                                    rgba16[i * 4 + targetComp] = p16[i];
                                }
                            }
                        }
                    }
                    lp = chEnd;
                }

                // Ignorer les marqueurs techniques de fin de groupe (`lsct` type 3 = "</Layer group>")
                if (meta.sectionDividerType === 3) {
                    continue;
                }

                const resolvedKind = meta.kaonaMeta?.kind
                    || (meta.adjustment ? 'adjustment' : (meta.psdTextMeta ? 'text' : 'raster'));
                const resolvedEffects = meta.kaonaMeta?.effects
                    ? createDefaultLayerEffects(meta.kaonaMeta.effects)
                    : meta.effects;
                const resolvedAdjustment = meta.kaonaMeta?.adjustment || meta.adjustment || null;

                if (lw > 0 && lh > 0 || resolvedKind === 'adjustment' || resolvedKind === 'text' || resolvedKind === 'shape' || resolvedKind === 'pattern') {
                    layers.push({
                        name: meta.name,
                        kind: resolvedKind,
                        x: meta.left,
                        y: meta.top,
                        width: lw || width,
                        height: lh || height,
                        opacity: meta.opacity,
                        fillOpacity: meta.kaonaMeta?.fillOpacity ?? meta.fillOpacity ?? 1,
                        visible: meta.visible,
                        clippingMask: Boolean(meta.kaonaMeta?.clippingMask ?? meta.clippingMask),
                        blendMode: meta.blendMode,
                        rgba,
                        rgba16,
                        maskAlpha,
                        mask: maskAlpha,
                        effects: resolvedEffects,
                        dropShadow: Boolean(resolvedEffects?.dropShadow?.enabled),
                        adjustment: resolvedAdjustment,
                        textData: meta.kaonaMeta?.textData || (meta.psdTextMeta ? {
                            text: meta.psdTextMeta.text,
                            fontFamily: meta.psdTextMeta.fontFamily || 'Kaona Inter, Inter, sans-serif',
                            fontSize: meta.psdTextMeta.fontSize || 64,
                            fontWeight: meta.psdTextMeta.fontWeight || '700',
                            letterSpacing: meta.psdTextMeta.letterSpacing ?? 0,
                            color: meta.psdTextMeta.color || '#f8f7ee',
                            align: meta.psdTextMeta.align || 'left',
                        } : null),
                        shapeData: meta.kaonaMeta?.shapeData || null,
                        patternData: meta.kaonaMeta?.patternData || null,
                        scale: meta.kaonaMeta?.scale ?? 1,
                        rotation: meta.kaonaMeta?.rotation ?? meta.psdTextMeta?.rotation ?? 0,
                        blendIf: meta.kaonaMeta?.blendIf || null,
                        smartObject: Boolean(meta.kaonaMeta?.smartObject || meta.psdIsSmartObject),
                        smartResourceId: meta.kaonaMeta?.smartResourceId || null,
                        smartDevelop: meta.kaonaMeta?.smartDevelop || null,
                        smartFilters: Array.isArray(meta.kaonaMeta?.smartFilters) ? meta.kaonaMeta.smartFilters : [],
                        cameraRawFilter: meta.kaonaMeta?.cameraRawFilter || null,
                        displaceConfig: meta.kaonaMeta?.displaceConfig || null,
                        liveShader: meta.kaonaMeta?.liveShader || null,
                        docLayerComps: meta.kaonaMeta?.layerComps || null,
                        docArtboardLayout: meta.kaonaMeta?.artboardLayout || null,
                        isGroupHeader: meta.sectionDividerType === 1 || meta.sectionDividerType === 2,
                    });
                }
            }
        }

        // Parcourir les blocs globaux Additional Layer Information (après Global Layer Mask Info)
        let gp = layerInfoEnd;
        if (gp + 4 <= layerMaskEnd && gp + 4 <= u8.length) {
            const glmiLen = dv.getUint32(gp, false);
            gp += 4 + glmiLen;
            while (gp + 12 <= layerMaskEnd && gp + 12 <= u8.length) {
                const gSig = readAscii(u8, gp, 4);
                if (gSig !== '8BIM' && gSig !== '8B64') break;
                const gKey = readAscii(u8, gp + 4, 4);
                const use64 = isPsb && PSB_64BIT_BLOCK_KEYS.has(gKey);
                const gLen = use64
                    ? Number(dv.getBigUint64(gp + 8, false))
                    : dv.getUint32(gp + 8, false);
                const gStart = gp + (use64 ? 16 : 12);
                if (gLen < 0 || gStart + gLen > layerMaskEnd || gStart + gLen > u8.length) break;
                if (gKey === 'lnk2') {
                    const decodedSmart = decodeSmartResourcesLnk2Payload(u8, gStart, gLen);
                    if (decodedSmart.length > 0) smartResources = decodedSmart;
                }
                const padded = gLen % 2 === 1 ? gLen + 1 : gLen;
                gp = gStart + padded;
            }
        }
    }

    // Section Image Data composite (fin du fichier)
    pos = layerMaskEnd;
    let compositeRgba = null;
    if (pos + 2 <= u8.length) {
        const compCompression = dv.getUint16(pos, false);
        pos += 2;
        const pixCount = width * height;
        compositeRgba = new Uint8Array(pixCount * 4);
        for (let i = 0; i < pixCount; i++) compositeRgba[i * 4 + 3] = 255;
        const bytesPerSample = depth === 16 ? 2 : 1;

        const chToRead = Math.min(channels, 4);
        if (compCompression === 0) {
            for (let c = 0; c < chToRead; c++) {
                for (let i = 0; i < pixCount && pos < u8.length; i++) {
                    const val = u8[pos];
                    pos += bytesPerSample;
                    if (colorMode === 1 && c === 0) {
                        compositeRgba[i * 4] = val;
                        compositeRgba[i * 4 + 1] = val;
                        compositeRgba[i * 4 + 2] = val;
                    } else {
                        compositeRgba[i * 4 + c] = val;
                    }
                }
            }
        } else if (compCompression === 1) {
            const countBytes = isPsb ? 4 : 2;
            const totalRows = height * channels;
            let rowTablePos = pos;
            let dataPos = pos + totalRows * countBytes;
            for (let c = 0; c < channels; c++) {
                for (let y = 0; y < height && dataPos <= u8.length; y++) {
                    const rowIdx = c * height + y;
                    const rowByteCount = isPsb
                        ? dv.getUint32(rowTablePos + rowIdx * 4, false)
                        : dv.getUint16(rowTablePos + rowIdx * 2, false);
                    if (c < 4) {
                        const decodedRow = decodePackBitsRow(u8, dataPos, width * bytesPerSample);
                        const dstBase = y * width;
                        for (let x = 0; x < width; x++) {
                            const val = decodedRow[x * bytesPerSample];
                            if (colorMode === 1 && c === 0) {
                                compositeRgba[(dstBase + x) * 4] = val;
                                compositeRgba[(dstBase + x) * 4 + 1] = val;
                                compositeRgba[(dstBase + x) * 4 + 2] = val;
                            } else {
                                compositeRgba[(dstBase + x) * 4 + c] = val;
                            }
                        }
                    }
                    dataPos += rowByteCount;
                }
            }
        }
    }

    if (layers.length === 0 && compositeRgba) {
        layers.push({
            name: 'Arrière-plan',
            kind: 'raster',
            x: 0,
            y: 0,
            width,
            height,
            opacity: 1,
            visible: true,
            clippingMask: false,
            blendMode: 'source-over',
            rgba: compositeRgba,
            maskAlpha: null,
            effects: null,
        });
    }

    const docComps = layers.find((l) => Array.isArray(l.docLayerComps) && l.docLayerComps.length > 0)?.docLayerComps || [];
    const docArtboardLayout = layers.find((l) => l.docArtboardLayout)?.docArtboardLayout || 'single';

    return {
        format: isPsb ? 'psb' : 'psd',
        version,
        isPsb,
        width,
        height,
        depth,
        bitDepth: depth,
        colorMode,
        layers,
        layerComps: docComps,
        artboardLayout: docArtboardLayout,
        smartResources,
        compositeRgba,
    };
}
