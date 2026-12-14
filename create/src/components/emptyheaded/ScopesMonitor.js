'use client';

import { useEffect, useRef, useState } from 'react';
import { FORMATS, RELEASE_EXPORT_PRESETS, validatePlatformPreset } from './exporter';
import { ZONE_MASK_SHAPES, computeScopeMetrics, normalizeZoneMask } from './visualRecipes';
import { useI18n } from './i18n';
import { StudioIcon } from './StudioIcon.js';

export { computeScopeMetrics };

/**
 * Real-time Scopes Monitor (RGB Parade, RGB/Luma Histogram, Audio Spectrum & LUFS)
 * & Kaona Audio Studio.
 */
export function ScopesMonitor({
    open,
    onClose,
    engineRef,
    liveAudioBands,
    audioLoudness = null,
    audioTracks = [],
    sidebarMode = 'visual',
    onAutoGrade = null,
}) {
    const { t, tx, trLabel } = useI18n();
    const [tabState, setTabState] = useState(() => ({
        mode: sidebarMode,
        tab: sidebarMode === 'audio' ? 'audio' : 'parade',
    }));
    const tab = tabState.mode !== sidebarMode && sidebarMode === 'audio' ? 'audio' : tabState.tab;
    const setTab = (nextTab) => setTabState({ mode: sidebarMode, tab: nextTab });
    const canvasRef = useRef(null);
    const [stats, setStats] = useState({ avgY: 0, clipLowPct: 0, clipHighPct: 0 });

    useEffect(() => {
        if (!open) return undefined;
        let timer = 0;
        const drawScopes = () => {
            const cvs = canvasRef.current;
            if (!cvs) return;
            const ctx = cvs.getContext('2d');
            if (!ctx) return;
            const W = cvs.width;
            const H = cvs.height;
            ctx.fillStyle = '#07050e';
            ctx.fillRect(0, 0, W, H);

            // IRE graticule lines (10%, 50%, 90%)
            ctx.strokeStyle = 'rgba(255,255,255,0.08)';
            ctx.lineWidth = 1;
            for (const frac of [0.1, 0.5, 0.9]) {
                const y = Math.round(H * (1 - frac)) + 0.5;
                ctx.beginPath();
                ctx.moveTo(0, y);
                ctx.lineTo(W, y);
                ctx.stroke();
            }

            if (tab === 'audio') {
                const bands = [
                    { k: 'sub', label: 'SUB 20-60', color: '#a855f7' },
                    { k: 'bass', label: 'BASS 60-250', color: '#38bdf8' },
                    { k: 'mids', label: 'MIDS 250-2k', color: '#34d399' },
                    { k: 'highs', label: 'HIGH 2k-16k', color: '#fbbf24' },
                    { k: 'rms', label: 'MASTER RMS', color: '#f472b6' },
                ];
                const barW = Math.floor((W - 28) / bands.length);
                bands.forEach((b, i) => {
                    const val = Math.min(1, Math.max(0, Number(liveAudioBands?.[b.k]) || 0));
                    const x = 10 + i * (barW + 3);
                    const bh = Math.round(val * (H - 24));
                    ctx.fillStyle = 'rgba(255,255,255,0.05)';
                    ctx.fillRect(x, 8, barW, H - 24);
                    ctx.fillStyle = b.color;
                    ctx.fillRect(x, H - 16 - bh, barW, bh);
                    ctx.fillStyle = 'rgba(255,255,255,0.65)';
                    ctx.font = '9px monospace';
                    ctx.fillText(b.k.toUpperCase(), x + 4, H - 4);
                });
                return;
            }

            const sample = engineRef?.current?.sampleScopePixels?.(64, 36);
            if (!sample?.data) return;
            const m = computeScopeMetrics(sample);
            setStats({ avgY: m.avgY, clipLowPct: m.clipLowPct, clipHighPct: m.clipHighPct });

            if (tab === 'parade') {
                const sw = sample.w ?? sample.width ?? 64;
                const sh = sample.h ?? sample.height ?? 36;
                const data = sample.data;
                const colW = Math.floor(W / 3);
                const colors = [
                    { offset: 0, ch: 0, fill: 'rgba(248, 113, 113, 0.36)' },
                    { offset: colW, ch: 1, fill: 'rgba(52, 211, 153, 0.36)' },
                    { offset: colW * 2, ch: 2, fill: 'rgba(56, 189, 248, 0.38)' },
                ];
                ctx.globalCompositeOperation = 'lighter';
                for (const c of colors) {
                    ctx.fillStyle = c.fill;
                    for (let x = 0; x < sw; x++) {
                        const px = c.offset + Math.floor((x / Math.max(1, sw)) * (colW - 4)) + 2;
                        for (let y = 0; y < sh; y++) {
                            const idx = (y * sw + x) * 4 + c.ch;
                            const v = (data[idx] || 0) / 255;
                            const py = Math.round((1 - v) * (H - 8)) + 4;
                            ctx.fillRect(px, py, 2, 2);
                        }
                    }
                }
                ctx.globalCompositeOperation = 'source-over';
            } else {
                const drawCurve = (arr, stroke, fill) => {
                    ctx.beginPath();
                    ctx.moveTo(0, H);
                    for (let i = 0; i < m.bins; i++) {
                        const x = (i / (m.bins - 1)) * W;
                        const norm = Math.min(1, arr[i] / Math.max(1, m.maxBin));
                        const y = H - 4 - norm * (H - 10);
                        ctx.lineTo(x, y);
                    }
                    ctx.lineTo(W, H);
                    ctx.closePath();
                    ctx.fillStyle = fill;
                    ctx.fill();
                    ctx.strokeStyle = stroke;
                    ctx.lineWidth = 1.4;
                    ctx.stroke();
                };
                drawCurve(m.histR, '#f87171', 'rgba(248,113,113,0.14)');
                drawCurve(m.histG, '#34d399', 'rgba(52,211,153,0.14)');
                drawCurve(m.histB, '#38bdf8', 'rgba(56,189,248,0.14)');
                drawCurve(m.histY, '#f8fafc', 'rgba(248,250,252,0.10)');
            }
        };

        drawScopes();
        timer = window.setInterval(drawScopes, 90);
        return () => window.clearInterval(timer);
    }, [open, tab, engineRef, liveAudioBands]);

    if (!open) return null;

    const loudness = liveAudioBands?.loudness || audioLoudness || { lufs: -18.0, truePeakDb: -1.2, correlation: 0.92 };

    return (
        <div className="pointer-events-auto w-76 rounded-xl border border-white/15 bg-(--k-surface)/92 p-2.5 text-[11px] text-white/90 shadow-2xl backdrop-blur-md">
            <div className="mb-1.5 flex items-center justify-between gap-1">
                <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-(--k-accent)"><StudioIcon glyph="📊" className="mr-1" />Scopes</span>
                    <div className="flex rounded-md border border-white/10 bg-black/40 p-0.5 text-[9.5px]">
                        <button
                            type="button"
                            onClick={() => setTab('parade')}
                            className={`rounded px-1.5 py-0.5 font-semibold ${tab === 'parade' ? 'bg-(--k-accent)/25 text-white' : 'text-white/50 hover:text-white'}`}
                        >
                            {t('scopes.parade')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('hist')}
                            className={`rounded px-1.5 py-0.5 font-semibold ${tab === 'hist' ? 'bg-(--k-accent)/25 text-white' : 'text-white/50 hover:text-white'}`}
                        >
                            {t('scopes.luma')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('audio')}
                            className={`rounded px-1.5 py-0.5 font-semibold ${tab === 'audio' ? 'bg-emerald-500/25 text-emerald-200' : 'text-white/50 hover:text-white'}`}
                        >
                            LUFS
                        </button>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded px-1 text-white/40 hover:bg-white/10 hover:text-white"
                    title={tx('Fermer les Scopes (W)', 'Close Scopes (W)')}
                >
                    ✕
                </button>
            </div>

            <canvas
                ref={canvasRef}
                width={276}
                height={96}
                className="w-full rounded-md border border-white/10 bg-(--k-surface)"
            />

            {tab !== 'audio' ? (
                <div className="mt-1.5 flex items-center justify-between gap-1 font-mono text-[9.5px] text-white/60">
                    <span>{tx('Luma', 'Avg Y')}: <strong className="text-white">{stats.avgY}%</strong></span>
                    <span className={stats.clipLowPct > 15 ? 'text-sky-300' : ''}>{tx('Noirs', 'Low')}: {stats.clipLowPct}%</span>
                    <span className={stats.clipHighPct > 5 ? 'text-amber-300' : ''}>{tx('Blancs', 'High')}: {stats.clipHighPct}%</span>
                    {onAutoGrade && (
                        <button
                            type="button"
                            onClick={onAutoGrade}
                            className="rounded border border-(--k-accent)/35 bg-(--k-accent)/15 px-1.5 py-0.5 font-sans text-[9px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/30"
                            title={t('fx.autoGrade')}
                        >
                            {t('scopes.autoGrade')}
                        </button>
                    )}
                </div>
            ) : (
                <div className="mt-1.5 space-y-1 font-mono text-[9.5px] text-white/65">
                    <div className="flex items-center justify-between">
                        <span>LUFS: <strong className="text-emerald-300">{loudness.lufs}</strong></span>
                        <span>Peak: <strong className={loudness.truePeakDb > -0.3 ? 'text-amber-300' : 'text-white'}>{loudness.truePeakDb} dB</strong></span>
                        <span>Phase: <strong className="text-sky-300">{loudness.correlation >= 0 ? `+${loudness.correlation}` : loudness.correlation}</strong></span>
                    </div>
                    {audioTracks.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                            {audioTracks.map((tr) => {
                                const trBands = liveAudioBands?.byTrack?.[tr.id];
                                const lvl = Math.round(Math.min(1, Number(trBands?.rms || trBands?.bass || 0)) * 100);
                                return (
                                    <span
                                        key={tr.id}
                                        className="inline-flex items-center gap-1 rounded bg-white/5 px-1.5 py-0.5 text-[9px]"
                                    >
                                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: tr.color || '#38bdf8' }} />
                                        <span className="max-w-[70px] truncate">{tr.name}</span>
                                        {tr.ghostTrigger && <span title={tx('Trigger Fantôme (modulation audio)', 'Ghost Trigger (Audio Modulation)')}><StudioIcon glyph="👻" /></span>}
                                        <span className="text-white/45">{lvl}%</span>
                                    </span>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

/**
 * Zone Mask inspector per visual effect.
 */
export function ZoneMaskInspector({ mask, onChange, SliderComponent }) {
    const { tx, trLabel } = useI18n();
    const m = normalizeZoneMask(mask);
    const [open, setOpen] = useState(m.shape !== 'off');
    const padRef = useRef(null);

    const patch = (nextPatch) => {
        const merged = normalizeZoneMask({ ...m, ...nextPatch });
        onChange(merged.shape === 'off' ? undefined : merged);
    };

    const handlePadPointer = (e) => {
        const el = padRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1));
        const ny = Math.max(-1, Math.min(1, (1 - (e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1));
        patch({ x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) });
    };

    return (
        <div className="mt-2 rounded-lg border border-sky-400/25 bg-sky-500/[0.04] p-2">
            <div className="flex items-center justify-between gap-2">
                <button
                    type="button"
                    onClick={() => setOpen((o) => !o)}
                    className="flex items-center gap-1.5 text-left text-[10.5px] font-semibold text-sky-200 hover:text-white"
                >
                    <span>{open ? '▾' : '▸'}</span>
                    <span>{tx('◯ Masque de zone', '◯ Zone Mask')}</span>
                    {m.shape !== 'off' && (
                        <span className="rounded bg-sky-400/25 px-1.5 py-0.2 text-[9px] text-sky-100">
                            <StudioIcon glyph={ZONE_MASK_SHAPES.find((s) => s.id === m.shape)?.icon} className="mr-1" />{tx('Actif', 'On')}
                        </span>
                    )}
                </button>
                <select
                    value={m.shape}
                    onChange={(e) => {
                        const nextShape = e.target.value;
                        patch({ shape: nextShape, enabled: nextShape !== 'off' });
                        if (nextShape !== 'off') setOpen(true);
                    }}
                    className="rounded border border-white/15 bg-(--k-surface) px-1.5 py-0.5 text-[10px] text-white"
                    aria-label={tx('Forme du masque de zone', 'Zone mask shape')}
                >
                    {ZONE_MASK_SHAPES.map((s) => (
                        <option key={s.id} value={s.id}>
                            {trLabel(s.label)}
                        </option>
                    ))}
                </select>
            </div>

            {open && m.shape !== 'off' && (
                <div className="mt-2 space-y-1.5 border-t border-white/10 pt-2">
                    {m.shape !== 'luma' && (
                        <div className="flex items-center gap-2.5">
                            <div
                                ref={padRef}
                                onPointerDown={(e) => {
                                    e.currentTarget.setPointerCapture?.(e.pointerId);
                                    handlePadPointer(e);
                                }}
                                onPointerMove={(e) => {
                                    if (e.buttons === 1) handlePadPointer(e);
                                }}
                                className="relative h-16 w-24 shrink-0 cursor-crosshair overflow-hidden rounded border border-sky-400/35 bg-[#070b14]"
                                title={tx('Glisser pour déplacer le centre (X, Y) du masque de zone', 'Drag to position the zone mask center (X, Y)')}
                            >
                                <svg viewBox="-1 -1 2 2" className="h-full w-full">
                                    <line x1="-1" y1="0" x2="1" y2="0" stroke="rgba(255,255,255,0.1)" strokeWidth="0.03" />
                                    <line x1="0" y1="-1" x2="0" y2="1" stroke="rgba(255,255,255,0.1)" strokeWidth="0.03" />
                                    {m.shape === 'ellipse' && (
                                        <ellipse
                                            cx={m.x}
                                            cy={-m.y}
                                            rx={m.radiusX * 0.5}
                                            ry={m.radiusY * 0.5}
                                            transform={`rotate(${-m.angle} ${m.x} ${-m.y})`}
                                            fill="rgba(56, 189, 248, 0.22)"
                                            stroke="#38bdf8"
                                            strokeWidth="0.05"
                                        />
                                    )}
                                    {m.shape !== 'ellipse' && (
                                        <g transform={`translate(${m.x}, ${-m.y}) rotate(${-m.angle})`}>
                                            <rect x="-2" y={-m.radiusY * 0.45} width="4" height={m.radiusY * 0.9} fill="rgba(56, 189, 248, 0.22)" />
                                            <line x1="-2" y1="0" x2="2" y2="0" stroke="#38bdf8" strokeWidth="0.05" />
                                        </g>
                                    )}
                                    <circle cx={m.x} cy={-m.y} r="0.09" fill="#fff" stroke="#0284c7" strokeWidth="0.04" />
                                </svg>
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center justify-between text-[10px] text-white/60">
                                    <span>{tx('Centre', 'Center')} ({m.x.toFixed(2)}, {m.y.toFixed(2)})</span>
                                    <button
                                        type="button"
                                        onClick={() => patch({ x: 0, y: 0, angle: 0 })}
                                        className="text-sky-300 hover:underline"
                                    >
                                        {tx('Recentrage', 'Reset center')}
                                    </button>
                                </div>
                                <label className="flex items-center gap-1.5 text-[10.5px] text-white/80">
                                    <input
                                        type="checkbox"
                                        className="accent-sky-400"
                                        checked={m.invert}
                                        onChange={(e) => patch({ invert: e.target.checked })}
                                    />
                                    {tx('Inverser le masque (extérieur)', 'Invert mask (outside)')}
                                </label>
                            </div>
                        </div>
                    )}

                    {m.shape === 'ellipse' && (
                        <>
                            <SliderComponent
                                label={tx('Rayon Horizontal', 'Horizontal Radius')}
                                value={m.radiusX}
                                min={0.05}
                                max={1.8}
                                step={0.02}
                                defaultValue={0.65}
                                onChange={(v) => patch({ radiusX: v })}
                            />
                            <SliderComponent
                                label={tx('Rayon Vertical', 'Vertical Radius')}
                                value={m.radiusY}
                                min={0.05}
                                max={1.8}
                                step={0.02}
                                defaultValue={0.65}
                                onChange={(v) => patch({ radiusY: v })}
                            />
                        </>
                    )}

                    {m.shape === 'band' && (
                        <SliderComponent
                            label={tx('Largeur de la bande', 'Band Width')}
                            value={m.radiusY}
                            min={0.05}
                            max={1.6}
                            step={0.02}
                            defaultValue={0.5}
                            onChange={(v) => patch({ radiusY: v })}
                        />
                    )}

                    {m.shape === 'luma' && (
                        <>
                            <SliderComponent
                                label={tx('Seuil Luma Min', 'Min Luma Threshold')}
                                value={m.lumaMin}
                                min={0}
                                max={1}
                                step={0.01}
                                defaultValue={0.5}
                                onChange={(v) => patch({ lumaMin: v })}
                            />
                            <SliderComponent
                                label={tx('Plafond Luma Max', 'Max Luma Ceiling')}
                                value={m.lumaMax}
                                min={0}
                                max={1}
                                step={0.01}
                                defaultValue={1.0}
                                onChange={(v) => patch({ lumaMax: v })}
                            />
                            <label className="flex items-center gap-1.5 text-[10.5px] text-white/80">
                                <input
                                    type="checkbox"
                                    className="accent-sky-400"
                                    checked={m.invert}
                                    onChange={(e) => patch({ invert: e.target.checked })}
                                />
                                {tx('Inverser la plage de luminance', 'Invert luminance range')}
                            </label>
                        </>
                    )}

                    <SliderComponent
                        label={tx('Contour progressif (Feather)', 'Edge Feather')}
                        value={m.feather}
                        min={0.01}
                        max={1.2}
                        step={0.01}
                        defaultValue={0.35}
                        onChange={(v) => patch({ feather: v })}
                    />

                    {m.shape !== 'luma' && (
                        <SliderComponent
                            label={tx('Inclinaison (°)', 'Angle (°)')}
                            value={m.angle}
                            min={-180}
                            max={180}
                            step={1}
                            defaultValue={0}
                            format={(v) => `${Math.round(v)}°`}
                            onChange={(v) => patch({ angle: v })}
                        />
                    )}
                </div>
            )}
        </div>
    );
}

/**
 * 1-Click Multi-Format Batch Export Popover in the Playing Bar:
 * supports both `onRunBatchExport` and `onStartBatch` prop names.
 */
export function BatchExportPopover({
    open,
    onClose,
    project = null,
    onClampLoopSec,
    onRunBatchExport,
    onStartBatch,
    disabled = false,
}) {
    const { t, tx, trLabel } = useI18n();
    const [tab, setTab] = useState('release'); // 'release' | 'formats'
    const [selectedReleaseIds, setSelectedReleaseIds] = useState([
        'youtube_4k',
        'reels_tiktok',
        'spotify_canvas',
        'square_cover',
    ]);
    const [selectedFormatIds, setSelectedFormatIds] = useState(['uhd', 'vert1080', 'sq1080']);
    const [autoSmartReframe, setAutoSmartReframe] = useState(true);

    if (!open) return null;

    const triggerBatch = onRunBatchExport || onStartBatch;
    const presets = FORMATS.filter((f) => !f.custom);

    const toggleReleaseId = (id) => {
        setSelectedReleaseIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };
    const toggleFormatId = (id) => {
        setSelectedFormatIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    const activeCount = tab === 'release' ? selectedReleaseIds.length : selectedFormatIds.length;
    const canvasCheck = tab === 'release' && selectedReleaseIds.includes('spotify_canvas')
        ? validatePlatformPreset('spotify_canvas', project)
        : { valid: true, warning: false };

    return (
        <div className="pointer-events-auto absolute bottom-14 right-3 z-50 w-96 rounded-xl border border-(--k-accent)/45 bg-(--k-surface)/98 p-3 text-[11px] text-white shadow-2xl backdrop-blur-md">
            <div className="mb-2 flex items-center justify-between gap-2">
                <div>
                    <h3 className="text-[11.5px] font-bold text-(--k-accent-soft)">
                        {tx('Pack Release Musicale & Batch Export', 'Music Release Pack & Batch Export')}
                    </h3>
                    <p className="text-[9.5px] text-white/50">
                        {tx('Exporte ta sortie single sur toutes les plateformes en 1 clic', 'Render your release across all platforms in one click')}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded px-1.5 py-0.5 text-white/45 hover:bg-white/10 hover:text-white"
                >
                    ✕
                </button>
            </div>

            <div className="mb-2 flex items-center gap-1 rounded-lg border border-white/10 bg-black/40 p-0.5 text-[10px]">
                <button
                    type="button"
                    onClick={() => setTab('release')}
                    className={`flex-1 rounded-md py-1 font-semibold transition ${
                        tab === 'release' ? 'bg-(--k-accent)/25 text-white' : 'text-white/55 hover:text-white'
                    }`}
                >
                    <StudioIcon glyph="🎵" className="mr-1" />{tx('Presets Plateformes', 'Platform Presets')}
                </button>
                <button
                    type="button"
                    onClick={() => setTab('formats')}
                    className={`flex-1 rounded-md py-1 font-semibold transition ${
                        tab === 'formats' ? 'bg-(--k-accent)/25 text-white' : 'text-white/55 hover:text-white'
                    }`}
                >
                    <StudioIcon glyph="📐" className="mr-1" />{tx('Formats bruts', 'Raw Formats')}
                </button>
            </div>

            {tab === 'release' && (
                <div className="mb-2 flex items-center justify-between gap-1.5">
                    <button
                        type="button"
                        onClick={() => setSelectedReleaseIds(['youtube_4k', 'reels_tiktok', 'spotify_canvas', 'square_cover'])}
                        className="rounded-md border border-emerald-400/45 bg-emerald-500/15 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-100 hover:bg-emerald-500/25"
                    >
                        <StudioIcon glyph="⚡" className="mr-1" />{tx('Sélection Pack Sortie Single (4)', 'Select Single Release Pack (4)')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setSelectedReleaseIds(['spotify_canvas'])}
                        className="rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[9.5px] text-white/75 hover:border-white/30 hover:text-white"
                    >
                        {tx('Spotify Canvas seul', 'Spotify Canvas only')}
                    </button>
                </div>
            )}

            <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
                {tab === 'release' ? RELEASE_EXPORT_PRESETS.map((p) => {
                    const checked = selectedReleaseIds.includes(p.id);
                    return (
                        <label
                            key={p.id}
                            className={`flex cursor-pointer items-center justify-between rounded-md border px-2 py-1.5 text-[10.5px] transition-colors ${
                                checked
                                    ? 'border-(--k-accent)/60 bg-(--k-accent)/15 text-white'
                                    : 'border-white/10 bg-white/[0.02] text-white/65 hover:border-white/25'
                            }`}
                        >
                            <span className="flex min-w-0 items-center gap-1.5">
                                <input
                                    type="checkbox"
                                    className="accent-(--k-accent)"
                                    checked={checked}
                                    onChange={() => toggleReleaseId(p.id)}
                                />
                                <span className="truncate font-medium">{trLabel(p.label)}</span>
                            </span>
                            <span className="ml-1 shrink-0 font-mono text-[9px] text-white/45">
                                {p.width}×{p.height}{p.includeAudio === false ? ' ·' : ''}
                            </span>
                        </label>
                    );
                }) : presets.map((f) => {
                    const checked = selectedFormatIds.includes(f.id);
                    return (
                        <label
                            key={f.id}
                            className={`flex cursor-pointer items-center justify-between rounded-md border px-2 py-1 text-[10.5px] transition-colors ${
                                checked
                                    ? 'border-(--k-accent)/60 bg-(--k-accent)/15 text-white'
                                    : 'border-white/10 bg-white/[0.02] text-white/65 hover:border-white/25'
                            }`}
                        >
                            <span className="flex items-center gap-1.5">
                                <input
                                    type="checkbox"
                                    className="accent-(--k-accent)"
                                    checked={checked}
                                    onChange={() => toggleFormatId(f.id)}
                                />
                                <span>{trLabel(f.label)}</span>
                            </span>
                            <span className="font-mono text-[9.5px] text-white/45">{f.width}×{f.height}</span>
                        </label>
                    );
                })}
            </div>

            {canvasCheck.warning && (
                <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-amber-500/12 px-2.5 py-1.5 text-[9.5px] text-amber-100">
                    <span className="leading-snug">
                        <StudioIcon glyph="⚠" className="mr-1" />{tx(canvasCheck.messageFr, canvasCheck.messageEn)}
                    </span>
                    {onClampLoopSec && (
                        <button
                            type="button"
                            onClick={() => onClampLoopSec(canvasCheck.recommendedLoop || 8)}
                            className="shrink-0 rounded border border-amber-300/60 bg-amber-400/20 px-1.5 py-0.5 font-bold text-amber-100 hover:bg-amber-400/35"
                        >
                            {canvasCheck.recommendedLoop || 8}s
                        </button>
                    )}
                </div>
            )}

            <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-md border border-amber-300/25 bg-amber-400/[0.07] px-2 py-1 text-[10px] text-amber-100/95">
                <input
                    type="checkbox"
                    className="accent-amber-300"
                    checked={autoSmartReframe}
                    onChange={(e) => setAutoSmartReframe(e.target.checked)}
                />
                <span>
                    <StudioIcon glyph="🪄" className="mr-1" />{tx('Smart Reframe auto par ratio (recadre sous-titres, PIP & sujet)', 'Auto Smart Reframe per ratio (adapts captions, PIP & subject)')}
                </span>
            </label>

            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                <span className="text-[10px] text-white/50">
                    {tx('{n} rendu(s) sélectionné(s)', '{n} render(s) selected', { n: activeCount })}
                </span>
                <button
                    type="button"
                    disabled={disabled || activeCount === 0 || !triggerBatch}
                    onClick={() => {
                        const items = tab === 'release'
                            ? RELEASE_EXPORT_PRESETS.filter((p) => selectedReleaseIds.includes(p.id)).map((p) => ({
                                ...p,
                                id: p.formatId,
                                presetId: p.id,
                            }))
                            : presets.filter((p) => selectedFormatIds.includes(p.id));
                        onClose();
                        triggerBatch?.(items, { smartReframe: autoSmartReframe });
                    }}
                    className="rounded-md bg-(--k-accent) px-3 py-1 text-[11px] font-bold text-(--k-surface-2) hover:bg-white disabled:opacity-40"
                >
                    {t('play.batchRun', { count: activeCount })}
                </button>
            </div>
        </div>
    );
}
