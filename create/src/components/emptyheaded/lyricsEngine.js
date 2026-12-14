// =============================================================================
// lyricsEngine.js — Moteur de Paroles & Sous-Titres Cinétiques (.SRT / .VTT / .LRC)
// Compatible Main Thread (HTMLCanvasElement) & Export Worker (OffscreenCanvas).
// Parité 100 % entre l'aperçu 60 fps et l'export MP4 4K matériel.
// =============================================================================

export const LYRIC_STYLES = [
    { id: 'popWord', label: 'Pop Mot-par-Mot (Reels / TikTok)', badge: 'Pop' },
    { id: 'capcutBox', label: 'Box Surligné', badge: 'Box' },
    { id: 'karaokeGlow', label: 'Karaoké Néon Progressif', badge: 'Karaoké' },
    { id: 'neonOutline', label: 'Contour Néon Creux (Hollow)', badge: 'Outline' },
    { id: 'gradientPop', label: 'Dégradé Chromatique Pop', badge: 'Gradient' },
    { id: 'clubBrutalist', label: 'Brutaliste Club / Swiss', badge: '⬛ Brutal' },
    { id: 'cinema35mm', label: 'Sous-titres Cinéma 35mm', badge: '35mm' },
    { id: 'glitchScan', label: 'Cyber Glitch & Scanline', badge: 'Glitch' },
    { id: 'vocalWave', label: 'Onde Vocale Audio-Réactive', badge: 'Vocal' },
];

export const LYRIC_TRANSITIONS = [
    { id: 'slideUp', label: 'Glissement vertical doux (Slide Up)' },
    { id: 'popBounce', label: 'Impact élastique (Pop Bounce)' },
    { id: 'blurFade', label: 'Fondu progressif (Smooth Dissolve)' },
    { id: 'typewriter', label: 'Machine à écrire (Typewriter)' },
    { id: 'glitchIn', label: 'Entrée Cyber Glitch RGB' },
];

function parseTimestampToSec(raw) {
    if (!raw) return null;
    const s = String(raw).trim().replace(',', '.');
    const parts = s.split(':').map((p) => Number(p));
    if (parts.some((n) => !Number.isFinite(n))) return null;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 1) return parts[0];
    return null;
}

export function formatSecToSrtTime(sec) {
    const totalMs = Math.max(0, Math.round((Number(sec) || 0) * 1000));
    const ms = totalMs % 1000;
    const totalSec = Math.floor(totalMs / 1000);
    const s = totalSec % 60;
    const totalMin = Math.floor(totalSec / 60);
    const m = totalMin % 60;
    const h = Math.floor(totalMin / 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function buildProportionalWords(text, start, end) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const tokens = clean.split(' ');
    const totalChars = Math.max(1, tokens.reduce((acc, w) => acc + Math.max(1, w.length), 0));
    const span = Math.max(0.05, end - start);
    let cursor = start;
    return tokens.map((word, idx) => {
        const weight = Math.max(1, word.length) / totalChars;
        const wDur = idx === tokens.length - 1 ? Math.max(0.01, end - cursor) : span * weight;
        const wStart = Number(cursor.toFixed(3));
        const wEnd = Number(Math.min(end, cursor + wDur).toFixed(3));
        cursor += wDur;
        return { text: word, start: wStart, end: Math.max(wStart + 0.01, wEnd) };
    });
}

function parseEnhancedInlineWords(lineText, cueStart, cueEnd) {
    const tagRe = /<(\d{1,2}:\d{2}(?:[.,]\d{1,3})?)>\s*([^<]+)/g;
    const matches = [...String(lineText || '').matchAll(tagRe)];
    if (matches.length === 0) {
        const plain = String(lineText || '').replace(/<[^>]+>/g, '').trim();
        return { text: plain, words: buildProportionalWords(plain, cueStart, cueEnd) };
    }
    const rawWords = [];
    for (let i = 0; i < matches.length; i++) {
        const tStart = parseTimestampToSec(matches[i][1]) ?? cueStart;
        const chunk = matches[i][2].trim();
        if (!chunk) continue;
        const nextStart = i + 1 < matches.length ? (parseTimestampToSec(matches[i + 1][1]) ?? cueEnd) : cueEnd;
        const subTokens = chunk.split(/\s+/).filter(Boolean);
        const subWords = buildProportionalWords(subTokens.join(' '), tStart, Math.max(tStart + 0.04, nextStart));
        rawWords.push(...subWords);
    }
    const text = rawWords.map((w) => w.text).join(' ');
    return { text, words: rawWords };
}

/**
 * Parse automatiquement du texte aux formats .SRT, .VTT, .LRC (avec ou sans balises mot <mm:ss.xx>),
 * ou de simples lignes de paroles brutes réparties sur `loopDuration`.
 */
export function parseSubtitlesText(rawText, loopDuration = 16) {
    const src = String(rawText || '').replace(/\r\n/g, '\n').replace(/^\uFEFF/, '').trim();
    if (!src) return [];

    // 1. Format .SRT ou .VTT (blocs avec "00:00:01,000 --> 00:00:03,500")
    if (src.includes('-->')) {
        const blocks = src.replace(/^WEBVTT[^\n]*\n+/i, '').split(/\n\s*\n/);
        const cues = [];
        for (const block of blocks) {
            const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
            if (!lines.length) continue;
            const arrowIdx = lines.findIndex((l) => l.includes('-->'));
            if (arrowIdx < 0) continue;
            const timeLine = lines[arrowIdx];
            const [leftStr, rightFull] = timeLine.split('-->');
            const rightStr = (rightFull || '').trim().split(/\s+/)[0];
            const start = parseTimestampToSec(leftStr);
            const end = parseTimestampToSec(rightStr);
            if (start === null || end === null || end <= start) continue;
            const payload = lines.slice(arrowIdx + 1).join('\n').trim();
            if (!payload) continue;
            const { text, words } = parseEnhancedInlineWords(payload, start, end);
            if (!text) continue;
            cues.push({
                id: `cue-${cues.length}-${Math.round(start * 100)}`,
                start: Number(start.toFixed(3)),
                end: Number(end.toFixed(3)),
                text,
                words,
            });
        }
        if (cues.length > 0) return cues.sort((a, b) => a.start - b.start);
    }

    // 2. Format .LRC ("[mm:ss.xx] Paroles...")
    const lrcLineRe = /^\[(\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\](.*)$/;
    const rawLines = src.split('\n').map((l) => l.trim()).filter(Boolean);
    const lrcEntries = [];
    for (const line of rawLines) {
        const m = lrcLineRe.exec(line);
        if (m) {
            const t = parseTimestampToSec(m[1]);
            const body = m[2].trim();
            if (t !== null) lrcEntries.push({ start: t, rawBody: body });
        }
    }
    if (lrcEntries.length > 0) {
        lrcEntries.sort((a, b) => a.start - b.start);
        const cues = [];
        for (let i = 0; i < lrcEntries.length; i++) {
            const cur = lrcEntries[i];
            if (!cur.rawBody) continue;
            const nextStart = i + 1 < lrcEntries.length
                ? lrcEntries[i + 1].start
                : Math.max(cur.start + 2.5, Number(loopDuration) || cur.start + 3);
            const end = Math.max(cur.start + 0.25, nextStart - 0.04);
            const { text, words } = parseEnhancedInlineWords(cur.rawBody, cur.start, end);
            if (!text) continue;
            cues.push({
                id: `cue-${cues.length}-${Math.round(cur.start * 100)}`,
                start: Number(cur.start.toFixed(3)),
                end: Number(end.toFixed(3)),
                text,
                words,
            });
        }
        return cues;
    }

    // 3. Texte brut : répartit proprement chaque ligne sur [0, loopDuration]
    const cleanLines = rawLines.filter((l) => !/^\[(ti|ar|al|by|offset):/i.test(l));
    if (!cleanLines.length) return [];
    const totalDur = Math.max(2, Number(loopDuration) || cleanLines.length * 2.5);
    const slot = totalDur / cleanLines.length;
    return cleanLines.map((line, i) => {
        const start = Number((i * slot).toFixed(3));
        const end = Number(Math.max(start + 0.2, (i + 1) * slot - 0.06).toFixed(3));
        return {
            id: `cue-${i}`,
            start,
            end,
            text: line,
            words: buildProportionalWords(line, start, end),
        };
    });
}

/**
 * Exporte une liste de cues au format standard SubRip (.srt).
 */
export function serializeCuesToSrt(cues = []) {
    if (!Array.isArray(cues) || cues.length === 0) return '';
    return cues
        .map((cue, idx) => `${idx + 1}\n${formatSecToSrtTime(cue.start)} --> ${formatSecToSrtTime(cue.end)}\n${cue.text}`)
        .join('\n\n')
        .concat('\n');
}

/**
 * Exporte une liste de cues au format paroles synchronisées Enhanced LRC (.lrc) avec balises mot-par-mot.
 */
export function serializeCuesToLrc(cues = []) {
    if (!Array.isArray(cues) || cues.length === 0) return '';
    const fmt = (sec) => {
        const s = Math.max(0, Number(sec) || 0);
        const mins = Math.floor(s / 60);
        const rem = (s - mins * 60).toFixed(2).padStart(5, '0');
        return `${String(mins).padStart(2, '0')}:${rem}`;
    };
    return cues
        .map((cue) => {
            const lineTag = `[${fmt(cue.start)}]`;
            if (Array.isArray(cue.words) && cue.words.length > 1) {
                const inline = cue.words.map((w) => `<${fmt(w.start)}> ${w.text}`).join(' ');
                return `${lineTag}${inline}`;
            }
            return `${lineTag}${cue.text}`;
        })
        .join('\n')
        .concat('\n');
}

/**
 * Évalue la ligne de paroles et le mot actif à l'instant t.
 */
export function evaluateLyricsAtTime(layer, t = 0, loop = 16) {
    const cues = Array.isArray(layer)
        ? layer
        : Array.isArray(layer?.cues) && layer.cues.length > 0
            ? layer.cues
            : layer?.lyricsText || layer?.lyricsRaw
                ? parseSubtitlesText(layer.lyricsText || layer.lyricsRaw, loop)
                : [];
    if (!cues.length) {
        return { active: false, cue: null, cueIndex: -1, words: [], activeWordIndex: -1, progress: 0 };
    }

    const timeOffset = Number(layer?.lyricsOffset) || 0;
    const q = t - timeOffset;
    const idx = cues.findIndex((c) => q >= c.start && q <= c.end);
    if (idx < 0) {
        return { active: false, cue: null, cueIndex: -1, words: [], activeWordIndex: -1, progress: 0 };
    }

    const cue = cues[idx];
    const span = Math.max(0.05, cue.end - cue.start);
    const progress = Math.min(1, Math.max(0, (q - cue.start) / span));
    const transDur = Math.min(span * 0.4, Math.max(0.06, Number(layer?.transitionDuration ?? 0.22)));
    const entryProgress = Math.min(1, Math.max(0, (q - cue.start) / transDur));
    const exitProgress = Math.min(1, Math.max(0, (cue.end - q) / transDur));

    const words = Array.isArray(cue.words) && cue.words.length > 0
        ? cue.words
        : buildProportionalWords(cue.text, cue.start, cue.end);

    let activeWordIndex = words.findIndex((w) => q >= w.start && q <= w.end);
    if (activeWordIndex < 0) {
        activeWordIndex = q < words[0]?.start ? 0 : words.length - 1;
    }
    const activeWord = words[activeWordIndex] || null;
    const wordProgress = activeWord
        ? Math.min(1, Math.max(0, (q - activeWord.start) / Math.max(0.02, activeWord.end - activeWord.start)))
        : 0;

    return {
        active: true,
        cue,
        cueIndex: idx,
        nextCue: cues[idx + 1] || null,
        words,
        activeWordIndex,
        wordProgress,
        progress,
        entryProgress,
        exitProgress,
    };
}

function hexToRgba(hex, alpha = 1) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '#ffffff');
    if (!m) return `rgba(255,255,255,${alpha})`;
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

function wrapWordsIntoLines(ctx, words, maxWidth) {
    const lines = [];
    let current = [];
    let currentW = 0;
    const spaceW = ctx.measureText(' ').width;

    words.forEach((w, globalIdx) => {
        const wordW = ctx.measureText(w.text).width;
        const item = { ...w, globalIdx, width: wordW };
        if (current.length > 0 && currentW + spaceW + wordW > maxWidth) {
            lines.push({ items: current, totalWidth: currentW });
            current = [item];
            currentW = wordW;
        } else {
            currentW += (current.length > 0 ? spaceW : 0) + wordW;
            current.push(item);
        }
    });
    if (current.length > 0) {
        lines.push({ items: current, totalWidth: currentW });
    }
    return { lines, spaceW };
}

/**
 * Rendu 2D haute précision d'un calque `kind === 'lyrics'` sur Canvas / OffscreenCanvas.
 * Fonctionne à l'identique dans le navigateur et dans `export.worker.js`.
 */
export function renderLyricsCanvas(layer, t, loop, width, height, audioBands = null, cacheEntry = null) {
    let canvas = cacheEntry?.canvas;
    if (!canvas) {
        if (typeof OffscreenCanvas !== 'undefined') {
            canvas = new OffscreenCanvas(width, height);
        } else if (typeof document !== 'undefined') {
            canvas = document.createElement('canvas');
        } else {
            return null;
        }
        canvas._kaonaStillCanvas = false;
    }
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, width, height);

    const state = evaluateLyricsAtTime(layer, t, loop);
    if (!state.active || !state.cue) {
        return { canvas, active: false };
    }

    const styleId = layer.lyricStyle || 'popWord';
    const transId = layer.lyricTransition || 'slideUp';
    const primaryHex = layer.textColor || '#ffffff';
    const accentHex = layer.accentColor || '#bdabe8';
    const bgHex = layer.bgColor || '#090514';
    const boxOpacity = Math.max(0, Math.min(1, Number(layer.pillBgOpacity ?? layer.bgOpacity ?? (styleId === 'clubBrutalist' ? 0.88 : 0.35))));
    const customStrokeWidth = Math.max(0, Number(layer.strokeWidth ?? (styleId === 'capcutBox' ? 5 : 0)));
    const customStrokeColor = layer.strokeColor || '#000000';
    const lineHeightMult = Math.max(0.85, Math.min(2.2, Number(layer.lineHeight ?? 1.26)));

    const scale = height / 1080;
    const rawFs = Number(layer.fontSize ?? 0.068);
    const basePx = (rawFs > 0 && rawFs <= 1.5 ? rawFs * 1080 : 72) * scale;
    const fontFamily = layer.fontFamily || (styleId === 'cinema35mm' ? 'Georgia, serif' : 'Inter, system-ui, sans-serif');
    const fontWeight = layer.fontWeight || (styleId === 'cinema35mm' ? 'italic 600' : '800');
    const uppercase = Boolean(layer.uppercase ?? (styleId === 'popWord' || styleId === 'capcutBox' || styleId === 'clubBrutalist'));

    const env = Math.min(state.entryProgress, state.exitProgress);
    const easeEnv = env * env * (3 - 2 * env);

    // Position verticale par défaut (bas 78% pour cinéma/karaoké, milieu pour Pop/Brutaliste)
    const rawPosY = layer.posY ?? layer.lyricsY;
    const posYNorm = Number.isFinite(Number(rawPosY))
        ? Number(rawPosY)
        : (styleId === 'cinema35mm' || styleId === 'karaokeGlow' ? 0.78 : 0.52);

    let animOffsetY = 0;
    let animScale = 1;
    let animAlpha = 1;
    if (transId === 'slideUp') {
        animOffsetY = (1 - easeEnv) * 34 * scale;
        animAlpha = easeEnv;
    } else if (transId === 'popBounce') {
        const over = state.entryProgress < 1
            ? 1 + Math.sin(state.entryProgress * Math.PI) * 0.14
            : 1;
        animScale = (0.72 + 0.28 * easeEnv) * over;
        animAlpha = easeEnv;
    } else if (transId === 'blurFade') {
        animAlpha = easeEnv;
    } else if (transId === 'glitchIn') {
        animAlpha = state.entryProgress < 0.15 ? 0.4 : 1;
    }

    const mids = Number(audioBands?.mids || 0);
    const bass = Number(audioBands?.bass || 0);
    if (styleId === 'vocalWave' || styleId === 'popWord') {
        animScale *= 1 + bass * 0.045;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, animAlpha));
    ctx.translate(width * 0.5, height * posYNorm + animOffsetY);
    ctx.scale(animScale, animScale);

    ctx.font = `${fontWeight} ${Math.round(basePx)}px ${fontFamily}`;
    ctx.textBaseline = 'middle';

    const formattedWords = state.words.map((w) => ({
        ...w,
        text: uppercase ? w.text.toUpperCase() : w.text,
    }));

    const visibleWords = transId === 'typewriter'
        ? formattedWords.filter((_, idx) => idx <= state.activeWordIndex)
        : formattedWords;

    const maxWidth = width * 0.84;
    const { lines, spaceW } = wrapWordsIntoLines(ctx, visibleWords.length ? visibleWords : formattedWords.slice(0, 1), maxWidth);
    const lineHeight = basePx * lineHeightMult;
    const totalH = lines.length * lineHeight;

    // Fond de boîte optionnel (Club Brutalist ou Sous-titres lisibles)
    if (boxOpacity > 0.01 && lines.length > 0) {
        const widest = Math.max(...lines.map((l) => l.totalWidth));
        const padX = 28 * scale;
        const padY = 14 * scale;
        ctx.fillStyle = hexToRgba(bgHex, boxOpacity);
        drawRoundedRect(
            ctx,
            -widest * 0.5 - padX,
            -totalH * 0.5 - padY,
            widest + padX * 2,
            totalH + padY * 2,
            styleId === 'clubBrutalist' ? 4 * scale : 16 * scale,
        );
        ctx.fill();
    }

    lines.forEach((line, lineIdx) => {
        const y = -totalH * 0.5 + (lineIdx + 0.5) * lineHeight;
        let xCursor = -line.totalWidth * 0.5;

        line.items.forEach((item) => {
            const isCurrent = item.globalIdx === state.activeWordIndex;
            const isPast = item.globalIdx < state.activeWordIndex;
            const wCenterX = xCursor + item.width * 0.5;

            ctx.save();
            let wordY = y;
            let wordScale = 1;
            if (styleId === 'popWord' && isCurrent) {
                wordScale = 1.14 + Math.sin(state.wordProgress * Math.PI) * 0.08;
            } else if (styleId === 'vocalWave') {
                wordY += Math.sin(t * 7 + item.globalIdx * 1.1) * (6 + mids * 22) * scale;
                if (isCurrent) wordScale = 1.08 + mids * 0.12;
            }

            ctx.translate(wCenterX, wordY);
            ctx.scale(wordScale, wordScale);
            ctx.textAlign = 'center';

            // Badge / surlignage sous le mot actif (Pop / Box / Brutalist)
            if (isCurrent && (styleId === 'popWord' || styleId === 'capcutBox' || styleId === 'clubBrutalist')) {
                ctx.fillStyle = styleId === 'capcutBox'
                    ? accentHex
                    : (styleId === 'clubBrutalist' ? accentHex : hexToRgba(accentHex, 0.28));
                drawRoundedRect(
                    ctx,
                    -item.width * 0.5 - 12 * scale,
                    -basePx * 0.56,
                    item.width + 24 * scale,
                    basePx * 1.12,
                    styleId === 'clubBrutalist' ? 2 * scale : 12 * scale,
                );
                ctx.fill();
            }

            // Contour personnalisé optionnel (dessiné derrière le remplissage)
            if (customStrokeWidth > 0.2 && styleId !== 'cinema35mm' && styleId !== 'neonOutline') {
                ctx.save();
                ctx.lineJoin = 'round';
                ctx.miterLimit = 2;
                ctx.lineWidth = customStrokeWidth * 2 * scale;
                ctx.strokeStyle = customStrokeColor;
                ctx.strokeText(item.text, 0, 0);
                ctx.restore();
            }

            // Ombre portée / contour cinéma 35mm & styles 
            if (styleId === 'cinema35mm') {
                ctx.lineWidth = Math.max(2, (customStrokeWidth > 0 ? customStrokeWidth * 2 : 6) * scale);
                ctx.strokeStyle = customStrokeWidth > 0 ? customStrokeColor : 'rgba(0,0,0,0.92)';
                ctx.lineJoin = 'round';
                ctx.strokeText(item.text, 0, 0);
                ctx.fillStyle = isCurrent ? '#ffe885' : '#fff8dc';
                ctx.fillText(item.text, 0, 0);
            } else if (styleId === 'neonOutline') {
                ctx.lineJoin = 'round';
                ctx.lineWidth = Math.max(2, (customStrokeWidth > 0 ? customStrokeWidth * 1.8 : 3.5) * scale);
                ctx.shadowColor = isCurrent ? accentHex : hexToRgba(primaryHex, 0.45);
                ctx.shadowBlur = (isCurrent ? 26 : 8) * scale;
                ctx.strokeStyle = isCurrent ? accentHex : hexToRgba(primaryHex, 0.72);
                ctx.strokeText(item.text, 0, 0);
                if (isCurrent) {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillText(item.text, 0, 0);
                }
            } else if (styleId === 'gradientPop') {
                const grad = ctx.createLinearGradient(0, -basePx * 0.55, 0, basePx * 0.55);
                grad.addColorStop(0, isCurrent ? '#ffffff' : primaryHex);
                grad.addColorStop(1, isCurrent ? accentHex : hexToRgba(accentHex, 0.7));
                ctx.shadowColor = 'rgba(0,0,0,0.78)';
                ctx.shadowBlur = 14 * scale;
                ctx.fillStyle = grad;
                ctx.fillText(item.text, 0, 0);
            } else if (styleId === 'capcutBox') {
                ctx.shadowColor = 'rgba(0,0,0,0.65)';
                ctx.shadowBlur = 10 * scale;
                ctx.fillStyle = isCurrent ? '#090514' : primaryHex;
                ctx.fillText(item.text, 0, 0);
            } else if (styleId === 'glitchScan') {
                const jx = (isCurrent || state.entryProgress < 0.25) ? Math.sin(t * 53 + item.globalIdx) * 5 * scale : 2 * scale;
                ctx.fillStyle = 'rgba(56, 189, 248, 0.8)';
                ctx.fillText(item.text, -jx, 0);
                ctx.fillStyle = 'rgba(244, 114, 182, 0.8)';
                ctx.fillText(item.text, jx, 0);
                ctx.fillStyle = isCurrent ? accentHex : primaryHex;
                ctx.fillText(item.text, 0, 0);
            } else if (styleId === 'karaokeGlow') {
                ctx.shadowColor = 'rgba(0,0,0,0.75)';
                ctx.shadowBlur = 14 * scale;
                ctx.fillStyle = hexToRgba(primaryHex, 0.42);
                ctx.fillText(item.text, 0, 0);

                if (isPast || isCurrent) {
                    const fillRatio = isPast ? 1 : state.wordProgress;
                    ctx.save();
                    ctx.beginPath();
                    ctx.rect(-item.width * 0.55, -basePx * 0.7, item.width * 1.1 * fillRatio, basePx * 1.4);
                    ctx.clip();
                    ctx.shadowColor = accentHex;
                    ctx.shadowBlur = 22 * scale;
                    ctx.fillStyle = accentHex;
                    ctx.fillText(item.text, 0, 0);
                    ctx.restore();
                }
            } else {
                // popWord, clubBrutalist, vocalWave
                ctx.shadowColor = isCurrent ? hexToRgba(accentHex, 0.75) : 'rgba(0,0,0,0.75)';
                ctx.shadowBlur = (isCurrent ? 20 : 12) * scale;
                if (styleId === 'clubBrutalist' && isCurrent) {
                    ctx.fillStyle = '#090514';
                } else {
                    ctx.fillStyle = isCurrent ? accentHex : (isPast ? primaryHex : hexToRgba(primaryHex, 0.82));
                }
                ctx.fillText(item.text, 0, 0);
            }

            ctx.restore();
            xCursor += item.width + spaceW;
        });
    });

    // Aperçu discret de la prochaine ligne en mode Karaoké
    if (styleId === 'karaokeGlow' && state.nextCue && state.nextCue.start - t < 3.5) {
        const nextText = uppercase ? state.nextCue.text.toUpperCase() : state.nextCue.text;
        ctx.font = `600 ${Math.round(basePx * 0.52)}px ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = hexToRgba(primaryHex, 0.36);
        ctx.fillText(nextText, 0, totalH * 0.5 + basePx * 0.65);
    }

    ctx.restore();
    return { canvas, active: true };
}
