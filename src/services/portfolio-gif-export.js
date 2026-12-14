// Services d'export créatif autonome de Kaona Darkroom v0.9.0 :
// 1. Générateur de Galerie Web Statique Autonome & Planche Portfolio Imprimable (modules Web et Livre)
// 2. Encodeur binaire pur JS GIF89a Animé (Quantification 256 couleurs + Compression LZW + Extension NETSCAPE2.0) pour la Timeline Cinémagraphe de l'Atelier Calques Kalk

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

/**
 * Génère une Galerie Web Statique HTML5/CSS/JS 100 % autonome (zéro dépendance externe)
 * doublée d'une mise en page Portfolio Fine-Art prête à imprimer en PDF (`Ctrl+P` / `@media print`).
 *
 * @param {object} opts
 * @param {string} [opts.title]
 * @param {string} [opts.subtitle]
 * @param {string} [opts.author]
 * @param {'obsidian'|'ivory'|'cinema'} [opts.theme]
 * @param {Array<{id?:string,fileName:string,dataUrl:string,camera?:string,lens?:string,exif?:string,look?:string,rating?:number,solarPhase?:string}>} opts.photos
 * @returns {string} Code source complet du fichier `.html` autonome
 */
export function buildStandaloneWebGalleryHtml(opts = {}) {
    const title = opts.title || 'Portfolio Kaona Frame';
    const subtitle = opts.subtitle || 'Sélection photographique développée dans Kaona Frame';
    const author = opts.author || 'Kaona Suite Edition';
    const theme = opts.theme || 'obsidian';
    const photos = Array.isArray(opts.photos) ? opts.photos : [];

    const palette = theme === 'ivory'
        ? { bg: '#f6f4ef', card: '#ffffff', text: '#18181b', muted: '#6b6b76', accent: '#b57b1e', border: 'rgba(0,0,0,0.09)' }
        : (theme === 'cinema'
            ? { bg: '#050507', card: '#0d0f14', text: '#f3f4f6', muted: '#8e95a5', accent: '#e0a458', border: 'rgba(255,255,255,0.08)' }
            : { bg: '#0b0d12', card: '#131720', text: '#f2f3f5', muted: '#949bab', accent: '#f0b938', border: 'rgba(255,255,255,0.1)' });

    const uniqueLooks = Array.from(new Set(photos.map((p) => (p.look || 'naturel').toLowerCase()).filter(Boolean)));

    const cardsHtml = photos.map((p, idx) => {
        const lookSlug = (p.look || 'naturel').toLowerCase();
        const stars = Number(p.rating || 0) > 0 ? '★'.repeat(Math.min(5, Number(p.rating))) : '';
        return `
        <article class="gallery-card" data-idx="${idx}" data-look="${escapeHtml(lookSlug)}" data-rating="${Number(p.rating || 0)}">
            <div class="card-media">
                <img src="${escapeHtml(p.dataUrl || '')}" alt="${escapeHtml(p.fileName || `Photo ${idx + 1}`)}" loading="lazy" />
                <span class="card-index">#${String(idx + 1).padStart(2, '0')}</span>
                ${stars ? `<span class="card-stars">${stars}</span>` : ''}
            </div>
            <div class="card-meta">
                <div class="card-title-row">
                    <h3 class="card-title">${escapeHtml((p.fileName || `Photo ${idx + 1}`).replace(/\.[^.]+$/, ''))}</h3>
                    <span class="card-look-pill">${escapeHtml((p.look || 'Naturel').toUpperCase())}</span>
                </div>
                <div class="card-exif">${escapeHtml([p.camera, p.lens].filter(Boolean).join(' · ') || 'Kaona RAW Pipeline')}</div>
                <div class="card-sub">${escapeHtml([p.exif, p.solarPhase].filter(Boolean).join('  ·  '))}</div>
            </div>
        </article>`;
    }).join('\n');

    const serializedPhotos = JSON.stringify(photos.map((p, idx) => ({
        index: idx + 1,
        title: (p.fileName || `Photo ${idx + 1}`).replace(/\.[^.]+$/, ''),
        src: p.dataUrl || '',
        camera: [p.camera, p.lens].filter(Boolean).join(' · '),
        exif: p.exif || '',
        look: (p.look || 'naturel').toUpperCase(),
    }))).replace(/</g, '\\u003c');

    return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  :root {
    --bg: ${palette.bg};
    --card: ${palette.card};
    --text: ${palette.text};
    --muted: ${palette.muted};
    --accent: ${palette.accent};
    --border: ${palette.border};
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  header.hero {
    max-width: 1360px;
    margin: 0 auto;
    padding: 52px 28px 28px;
    border-bottom: 1px solid var(--border);
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 20px;
  }
  .hero-badge {
    display: inline-block;
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--accent);
    margin-bottom: 8px;
    font-weight: 600;
  }
  h1 {
    margin: 0;
    font-size: clamp(26px, 3.4vw, 40px);
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .subtitle {
    margin: 8px 0 0;
    color: var(--muted);
    font-size: 14.5px;
    max-width: 680px;
  }
  .filter-bar {
    max-width: 1360px;
    margin: 0 auto;
    padding: 18px 28px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .filter-pill {
    background: var(--card);
    color: var(--text);
    border: 1px solid var(--border);
    padding: 6px 13px;
    border-radius: 999px;
    font-size: 12px;
    cursor: pointer;
    transition: all 0.16s ease;
  }
  .filter-pill.active, .filter-pill:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .grid {
    max-width: 1360px;
    margin: 0 auto;
    padding: 12px 28px 64px;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 22px;
  }
  .gallery-card {
    background: var(--card);
    border: 1px solid var(--border);
    border-radius: 12px;
    overflow: hidden;
    cursor: pointer;
    transition: transform 0.2s ease, border-color 0.2s ease;
    break-inside: avoid;
  }
  .gallery-card:hover {
    transform: translateY(-3px);
    border-color: var(--accent);
  }
  .card-media {
    position: relative;
    aspect-ratio: 3 / 2;
    background: #07080b;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .card-media img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .card-index {
    position: absolute;
    top: 10px;
    left: 10px;
    padding: 2px 8px;
    border-radius: 99px;
    font-size: 10.5px;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
    background: rgba(0, 0, 0, 0.62);
    color: #fff;
  }
  .card-stars {
    position: absolute;
    bottom: 10px;
    left: 10px;
    color: var(--accent);
    font-size: 12px;
    text-shadow: 0 1px 4px rgba(0,0,0,0.85);
  }
  .card-meta {
    padding: 14px 16px 16px;
  }
  .card-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 5px;
  }
  .card-title {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .card-look-pill {
    font-size: 10px;
    padding: 2px 7px;
    border-radius: 99px;
    border: 1px solid var(--border);
    color: var(--accent);
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  }
  .card-exif {
    font-size: 12px;
    color: var(--muted);
    margin-bottom: 3px;
  }
  .card-sub {
    font-size: 11px;
    color: var(--muted);
    opacity: 0.85;
    font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  }
  footer {
    max-width: 1360px;
    margin: 0 auto;
    padding: 24px 28px 48px;
    border-top: 1px solid var(--border);
    color: var(--muted);
    font-size: 12px;
    display: flex;
    justify-content: space-between;
  }
  .lightbox {
    position: fixed;
    inset: 0;
    background: rgba(4, 5, 8, 0.94);
    backdrop-filter: blur(14px);
    display: none;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    z-index: 1000;
    padding: 28px;
  }
  .lightbox.open { display: flex; }
  .lightbox img {
    max-width: 92vw;
    max-height: 78vh;
    object-fit: contain;
    box-shadow: 0 24px 68px rgba(0,0,0,0.85);
    border-radius: 4px;
  }
  .lightbox-caption {
    margin-top: 14px;
    text-align: center;
    color: #e5e7eb;
    font-size: 13px;
  }
  .lightbox-close {
    position: absolute;
    top: 20px;
    right: 24px;
    background: rgba(255,255,255,0.1);
    color: #fff;
    border: none;
    border-radius: 99px;
    padding: 8px 14px;
    cursor: pointer;
    font-size: 13px;
  }
  @media print {
    .filter-bar, .lightbox, .print-btn { display: none !important; }
    body { background: #ffffff; color: #111111; }
    .grid { grid-template-columns: repeat(2, 1fr); gap: 18px; }
    .gallery-card { border: 1px solid #d4d4d8; page-break-inside: avoid; }
  }
</style>
</head>
<body>
  <header class="hero">
    <div>
      <span class="hero-badge">${escapeHtml(author)} · ${photos.length} photographie${photos.length > 1 ? 's' : ''}</span>
      <h1>${escapeHtml(title)}</h1>
      <p class="subtitle">${escapeHtml(subtitle)}</p>
    </div>
    <button class="filter-pill print-btn" onclick="window.print()">🖨 Imprimer / Exporter en Livre PDF</button>
  </header>

  <nav class="filter-bar">
    <button class="filter-pill active" data-filter="all">Toutes (${photos.length})</button>
    <button class="filter-pill" data-filter="5stars">★ 5 Étoiles</button>
    ${uniqueLooks.map((l) => `<button class="filter-pill" data-filter="look:${escapeHtml(l)}">Look · ${escapeHtml(l.toUpperCase())}</button>`).join('')}
  </nav>

  <section class="grid" id="gallery-grid">
    ${cardsHtml}
  </section>

  <footer>
    <span>${escapeHtml(title)} — ${escapeHtml(author)}</span>
    <span>Généré avec Kaona Frame v0.9.0</span>
  </footer>

  <div class="lightbox" id="lightbox">
    <button class="lightbox-close" id="lb-close">Fermer (Échap)</button>
    <img id="lb-img" src="" alt="" />
    <div class="lightbox-caption" id="lb-cap"></div>
  </div>

  <script>
    const ITEMS = ${serializedPhotos};
    let cur = 0;
    const lb = document.getElementById('lightbox');
    const lbImg = document.getElementById('lb-img');
    const lbCap = document.getElementById('lb-cap');
    function openAt(i) {
      if (!ITEMS.length) return;
      cur = (i + ITEMS.length) % ITEMS.length;
      const it = ITEMS[cur];
      lbImg.src = it.src;
      lbCap.textContent = '#' + String(it.index).padStart(2, '0') + ' · ' + it.title + (it.camera ? ' — ' + it.camera : '') + (it.exif ? ' (' + it.exif + ')' : '') + ' · Look ' + it.look;
      lb.classList.add('open');
    }
    document.querySelectorAll('.gallery-card').forEach((el) => {
      el.addEventListener('click', () => openAt(Number(el.dataset.idx || 0)));
    });
    document.getElementById('lb-close').addEventListener('click', () => lb.classList.remove('open'));
    lb.addEventListener('click', (e) => { if (e.target === lb) lb.classList.remove('open'); });
    window.addEventListener('keydown', (e) => {
      if (!lb.classList.contains('open')) return;
      if (e.key === 'Escape') lb.classList.remove('open');
      if (e.key === 'ArrowRight') openAt(cur + 1);
      if (e.key === 'ArrowLeft') openAt(cur - 1);
    });
    document.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-filter]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const f = btn.dataset.filter;
        document.querySelectorAll('.gallery-card').forEach((card) => {
          let show = true;
          if (f === '5stars') show = Number(card.dataset.rating || 0) >= 5;
          else if (f.startsWith('look:')) show = card.dataset.look === f.slice(5);
          card.style.display = show ? '' : 'none';
        });
      });
    });
  </script>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// 2. Encodeur Binaire GIF89a Animé Pur JS (Palette 256 + LZW + NETSCAPE2.0)
// ---------------------------------------------------------------------------

/**
 * Construit une table globale de 256 couleurs (768 octets RGB) combinant :
 * - un cube couleur perceptuel 6×6×6 (indices 0..215),
 * - une rampe grise haute précision de 40 niveaux (indices 216..255) pour éviter toute postérisation N&B.
 */
function buildStandard256Palette() {
    const pal = new Uint8Array(256 * 3);
    let idx = 0;
    const levels = [0, 51, 102, 153, 204, 255];
    for (let r = 0; r < 6; r++) {
        for (let g = 0; g < 6; g++) {
            for (let b = 0; b < 6; b++) {
                pal[idx * 3] = levels[r];
                pal[idx * 3 + 1] = levels[g];
                pal[idx * 3 + 2] = levels[b];
                idx++;
            }
        }
    }
    for (let k = 0; k < 40; k++) {
        const v = Math.round((k / 39) * 255);
        pal[idx * 3] = v;
        pal[idx * 3 + 1] = v;
        pal[idx * 3 + 2] = v;
        idx++;
    }
    return pal;
}

/**
 * Quantifie une trame RGBA en indices 0..255 avec tramage ordonné léger (Bayer 2×2)
 * pour préserver la douceur des dégradés et fuites de lumière.
 */
function quantizeRgbaFrameToIndices(rgba, width, height) {
    const indices = new Uint8Array(width * height);
    const bayer2x2 = [
        [-6, 2],
        [4, -4],
    ];
    for (let y = 0; y < height; y++) {
        const dRow = bayer2x2[y & 1];
        for (let x = 0; x < width; x++) {
            const p = (y * width + x) * 4;
            const dither = dRow[x & 1];
            const r = Math.max(0, Math.min(255, rgba[p] + dither));
            const g = Math.max(0, Math.min(255, rgba[p + 1] + dither));
            const b = Math.max(0, Math.min(255, rgba[p + 2] + dither));

            const maxC = Math.max(r, g, b);
            const minC = Math.min(r, g, b);
            if (maxC - minC <= 10) {
                const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
                indices[y * width + x] = 216 + Math.min(39, Math.max(0, Math.round((lum / 255) * 39)));
            } else {
                const ri = Math.min(5, Math.max(0, Math.round((r / 255) * 5)));
                const gi = Math.min(5, Math.max(0, Math.round((g / 255) * 5)));
                const bi = Math.min(5, Math.max(0, Math.round((b / 255) * 5)));
                indices[y * width + x] = ri * 36 + gi * 6 + bi;
            }
        }
    }
    return indices;
}

/**
 * Compresse un tableau d'indices 8-bit (`0..255`) avec l'algorithme LZW GIF (minCodeSize = 8).
 */
function lzwEncodeGifIndices(indices) {
    const minCodeSize = 8;
    const clearCode = 1 << minCodeSize; // 256
    const eoiCode = clearCode + 1;       // 257

    const bytes = [];
    let bitBuf = 0;
    let bitCount = 0;

    const emitCode = (code, size) => {
        bitBuf |= (code << bitCount);
        bitCount += size;
        while (bitCount >= 8) {
            bytes.push(bitBuf & 0xff);
            bitBuf >>= 8;
            bitCount -= 8;
        }
    };

    let codeSize = minCodeSize + 1; // 9 bits au départ
    let nextCode = eoiCode + 1;     // 258
    let dict = new Map();

    emitCode(clearCode, codeSize);

    if (indices.length === 0) {
        emitCode(eoiCode, codeSize);
        if (bitCount > 0) bytes.push(bitBuf & 0xff);
        return { minCodeSize, data: new Uint8Array(bytes) };
    }

    let prefix = indices[0];
    for (let i = 1; i < indices.length; i++) {
        const k = indices[i];
        const key = (prefix << 8) | k;
        const found = dict.get(key);
        if (found !== undefined) {
            prefix = found;
        } else {
            emitCode(prefix, codeSize);
            if (nextCode < 4096) {
                dict.set(key, nextCode);
                nextCode++;
                if (nextCode > (1 << codeSize) && codeSize < 12) {
                    codeSize++;
                }
            } else {
                emitCode(clearCode, codeSize);
                dict.clear();
                codeSize = minCodeSize + 1;
                nextCode = eoiCode + 1;
            }
            prefix = k;
        }
    }

    emitCode(prefix, codeSize);
    emitCode(eoiCode, codeSize);
    if (bitCount > 0) {
        bytes.push(bitBuf & 0xff);
    }

    return { minCodeSize, data: new Uint8Array(bytes) };
}

/**
 * Encode une séquence de trames RGBA en fichier binaire animé `GIF89a` en boucle.
 *
 * @param {object} opts
 * @param {number} opts.width
 * @param {number} opts.height
 * @param {Uint8Array[]} opts.framesRgba Tableau de tampons RGBA (`width * height * 4`)
 * @param {number} [opts.delayMs=140] Durée d'affichage de chaque trame en millisecondes
 * @param {number} [opts.loop=0] Nombre de boucles (`0` = boucle infinie)
 * @returns {Uint8Array} Octets binaires `.gif` valides
 */
export function encodeAnimatedGif89a({ width, height, framesRgba = [], delayMs = 140, loop = 0 }) {
    const w = Math.max(1, Math.min(4096, Math.round(width || 1)));
    const h = Math.max(1, Math.min(4096, Math.round(height || 1)));
    const frames = framesRgba.length > 0 ? framesRgba : [new Uint8Array(w * h * 4)];
    const delayCs = Math.max(2, Math.round((delayMs || 140) / 10)); // centièmes de seconde

    const chunks = [];
    const pushBytes = (...arr) => chunks.push(new Uint8Array(arr));
    const pushU16LE = (val) => pushBytes(val & 0xff, (val >> 8) & 0xff);

    // 1. Signature GIF89a (6 octets)
    pushBytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); // "GIF89a"

    // 2. Logical Screen Descriptor (7 octets) : Global Color Table Flag = 1, Size = 7 (256 entrées) -> 0xF7
    pushU16LE(w);
    pushU16LE(h);
    pushBytes(0xf7, 0x00, 0x00);

    // 3. Global Color Table (768 octets)
    chunks.push(buildStandard256Palette());

    // 4. Netscape Looping Application Extension (19 octets)
    pushBytes(
        0x21, 0xff, 0x0b,
        0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30, // "NETSCAPE2.0"
        0x03, 0x01,
        loop & 0xff, (loop >> 8) & 0xff,
        0x00,
    );

    // 5. Chaque trame : Graphic Control Extension + Image Descriptor + Blocs LZW
    for (const rgba of frames) {
        // Graphic Control Extension (8 octets)
        pushBytes(0x21, 0xf9, 0x04, 0x04);
        pushU16LE(delayCs);
        pushBytes(0x00, 0x00);

        // Image Descriptor (10 octets)
        pushBytes(0x2c);
        pushU16LE(0);
        pushU16LE(0);
        pushU16LE(w);
        pushU16LE(h);
        pushBytes(0x00);

        const indices = quantizeRgbaFrameToIndices(rgba, w, h);
        const { minCodeSize, data } = lzwEncodeGifIndices(indices);
        pushBytes(minCodeSize);

        // Découpage en sous-blocs de 255 octets max
        let offset = 0;
        while (offset < data.length) {
            const subLen = Math.min(255, data.length - offset);
            pushBytes(subLen);
            chunks.push(data.subarray(offset, offset + subLen));
            offset += subLen;
        }
        pushBytes(0x00); // Block Terminator
    }

    // 6. Trailer GIF (0x3B)
    pushBytes(0x3b);

    let totalLen = 0;
    for (const c of chunks) totalLen += c.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const c of chunks) {
        out.set(c, pos);
        pos += c.length;
    }
    return out;
}

/**
 * Inspecte un flux binaire GIF89a pour validation unitaire (dimensions, boucle NETSCAPE2.0, nombre de trames).
 */
export function decodeGifHeaderInfo(gifBytes) {
    if (!(gifBytes instanceof Uint8Array) || gifBytes.length < 14) {
        return { valid: false };
    }
    const sig = String.fromCharCode(gifBytes[0], gifBytes[1], gifBytes[2], gifBytes[3], gifBytes[4], gifBytes[5]);
    const width = gifBytes[6] | (gifBytes[7] << 8);
    const height = gifBytes[8] | (gifBytes[9] << 8);
    let frameCount = 0;
    for (let i = 13; i < gifBytes.length - 4; i++) {
        if (gifBytes[i] === 0x21 && gifBytes[i + 1] === 0xf9 && gifBytes[i + 2] === 0x04) {
            frameCount++;
        }
    }
    return {
        valid: sig === 'GIF89a' && gifBytes[gifBytes.length - 1] === 0x3b,
        signature: sig,
        width,
        height,
        frameCount,
        byteLength: gifBytes.length,
    };
}
