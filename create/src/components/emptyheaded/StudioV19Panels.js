'use client';

// =============================================================================
// StudioV19Panels.js — Panneaux, Modales & Overlays Studio (Kaona Create v1.9.0)
//   1. VideoNativeAudioStrip       — Son natif des vidéos importées + Extraction Timeline 1-clic
//   2. FontPickerControl           — Sélecteur de polices (14 Studio + .TTF/.OTF/.WOFF2 + Polices PC + ★)
//   3. ProTitleStyleControls       — Contour, Néon, Dégradé, Badge Cartouche & Animations 
//   4. LayerFramingAndCropPanel    — Rognage GPU, Coins Arrondis, Bordure, Ombre & Grilles Split-Screen
//   5. AutoCaptionsModal           — Sous-titres Auto IA (Whisper / Kaona Speech / Alignement Voix)
//   6. SplitCompareStageOverlay    — Comparateur Avant/Après (Split Wipe A/B) & Snapshots Référence
//   7. SmartReframePopover         — Conversion intelligente de ratio 16:9 ↔ 9:16 ↔ 1:1 ↔ 4:5
// =============================================================================

import { useEffect, useMemo, useRef, useState } from 'react';
import {
    BUILTIN_FONT_OPTIONS,
    TITLE_ANIM_PRESETS,
    discoverSystemFonts,
    extractPrimaryFontFamily,
    getCachedSystemFonts,
    getCustomFontOptions,
    pickAndImportFontFiles,
    readFavoriteFonts,
    registerCustomFontFile,
    subscribeFontRegistry,
    toggleFavoriteFont,
} from './fontManager';
import {
    MULTI_LAYER_SPLIT_PRESETS,
    SINGLE_LAYER_FRAMING_PRESETS,
} from './splitScreenPresets';
import {
    CAPTION_DENSITIES,
    CAPTION_LANGUAGES,
    transcribeProjectAudioToCues,
} from './autoCaptionsEngine';
import {
    LYRIC_STYLES,
    LYRIC_TRANSITIONS,
    serializeCuesToLrc,
    serializeCuesToSrt,
} from './lyricsEngine';
import { SMART_REFRAME_TARGETS } from './smartReframe';
import { resolveOutputFormat } from './exporter';
import { KeyframeControls } from './StudioProControls';
import { useI18n } from './i18n';
import { StudioIcon } from './StudioIcon.js';

function CompactRange({ label, value, min, max, step = 0.01, format, onChange, rightSlot = null }) {
    const num = Number.isFinite(Number(value)) ? Number(value) : min;
    const shown = format ? format(num) : num.toFixed(2);
    return (
        <div className="space-y-0.5">
            <div className="flex items-center justify-between gap-1 text-[10px]">
                <span className="truncate text-white/65">{label}</span>
                <span className="flex items-center gap-1 font-mono text-[9.5px] text-white/80">
                    {rightSlot}
                    <span>{shown}</span>
                </span>
            </div>
            <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={num}
                onChange={(e) => onChange(Number(e.target.value))}
                className="w-full accent-(--k-accent)"
            />
        </div>
    );
}

// =============================================================================
// 1. CHANTIER #1 — Bandeau Audio Natif des Vidéos & Extraction 1-Clic
// =============================================================================
export function VideoNativeAudioStrip({
    layer,
    hasAudioProbe, // undefined = inconnu/en cours, true = piste détectée, false = vidéo muette
    extracting = false,
    onToggleAudio,
    onChangeGainDb,
    onExtractToTimeline,
}) {
    const { tx } = useI18n();
    if (!layer || layer.kind !== 'video') return null;

    const enabled = Boolean(layer.videoAudioEnabled);
    const gainDb = Number(layer.videoAudioGainDb ?? 0);

    return (
        <div className="mt-2 rounded-lg border border-emerald-400/25 bg-emerald-950/15 p-2 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-emerald-200">
                    <StudioIcon name="volume" className={enabled ? '' : 'opacity-40'} />
                    <span>{tx('Piste Audio de la Vidéo', 'Video Native Audio')}</span>
                    {hasAudioProbe === false && (
                        <span className="rounded bg-white/10 px-1 py-0.2 text-[8.5px] font-normal text-white/50">
                            {tx('Aucune piste détectée', 'No audio stream')}
                        </span>
                    )}
                </div>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        disabled={hasAudioProbe === false}
                        onClick={() => onToggleAudio?.(!enabled)}
                        className={`rounded border px-2 py-0.5 text-[9.5px] font-semibold transition ${
                            enabled
                                ? 'border-emerald-400/70 bg-emerald-500/25 text-emerald-100'
                                : 'border-white/15 bg-white/5 text-white/70 hover:border-white/35 hover:text-white disabled:opacity-40'
                        }`}
                        title={tx('Activer le son direct de cette vidéo dans l’aperçu et l’export', 'Enable native audio from this video in preview and export')}
                    >
                        {enabled ? tx('Son Actif', 'Audio On') : tx('Activer le son', 'Unmute Video')}
                    </button>
                    <button
                        type="button"
                        disabled={extracting || hasAudioProbe === false}
                        onClick={() => onExtractToTimeline?.()}
                        className="rounded border border-cyan-400/45 bg-cyan-500/15 px-2 py-0.5 text-[9.5px] font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-40"
                        title={tx('Extraire la bande-son vers une piste multipiste dédiée dans la Timeline NLE (avec forme d’onde, découpe et effets DSP)', 'Extract soundtrack into a dedicated NLE Timeline audio track (waveform, split & DSP effects)')}
                    >
                        {extracting
                            ? tx('Extraction…', 'Extracting…')
                            : tx('Extraire vers Timeline', 'Extract to Timeline')}
                    </button>
                </div>
            </div>

            {enabled && (
                <CompactRange
                    label={tx('Volume Vidéo (Gain)', 'Video Gain')}
                    value={gainDb}
                    min={-36}
                    max={12}
                    step={0.5}
                    format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`}
                    onChange={(v) => onChangeGainDb?.(v)}
                />
            )}
        </div>
    );
}

// =============================================================================
// 2. CHANTIER #2 — Sélecteur Typographique Pro (.TTF/.OTF/.WOFF2 + Polices PC)
// =============================================================================
export function FontPickerControl({ value, onChange, label = null }) {
    const { tx, trLabel } = useI18n();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState('all'); // 'all' | 'fav' | 'custom' | 'system'
    const [loadingSys, setLoadingSys] = useState(false);
    const [tick, setTick] = useState(0);
    const [favs, setFavs] = useState(() => readFavoriteFonts());
    const rootRef = useRef(null);
    const hiddenInputRef = useRef(null);

    useEffect(() => subscribeFontRegistry(() => setTick((n) => n + 1)), []);

    useEffect(() => {
        if (!open) return undefined;
        const onDocDown = (e) => {
            if (rootRef.current && !rootRef.current.contains(e.target)) {
                setOpen(false);
            }
        };
        document.addEventListener('pointerdown', onDocDown);
        return () => document.removeEventListener('pointerdown', onDocDown);
    }, [open]);

    const customFonts = useMemo(() => {
        void tick;
        return getCustomFontOptions();
    }, [tick]);

    const systemFonts = useMemo(() => {
        void tick;
        return getCachedSystemFonts();
    }, [tick]);

    const allOptions = useMemo(() => {
        const seen = new Set();
        const merged = [];
        for (const c of customFonts) {
            const k = c.value.toLowerCase();
            if (!seen.has(k)) {
                seen.add(k);
                merged.push(c);
            }
        }
        for (const b of BUILTIN_FONT_OPTIONS) {
            const k = b.value.toLowerCase();
            if (!seen.has(k)) {
                seen.add(k);
                merged.push(b);
            }
        }
        for (const s of systemFonts) {
            const k = s.value.toLowerCase();
            if (!seen.has(k)) {
                seen.add(k);
                merged.push(s);
            }
        }
        return merged;
    }, [customFonts, systemFonts]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return allOptions.filter((opt) => {
            if (tab === 'fav' && !favs.has(opt.value)) return false;
            if (tab === 'custom' && !opt.isCustom) return false;
            if (tab === 'system' && !opt.isSystem) return false;
            if (!q) return true;
            return (
                String(opt.label || '').toLowerCase().includes(q)
                || String(opt.family || '').toLowerCase().includes(q)
                || String(opt.value || '').toLowerCase().includes(q)
            );
        }).slice(0, 180);
    }, [allOptions, query, tab, favs]);

    const currentPrimary = extractPrimaryFontFamily(value || BUILTIN_FONT_OPTIONS[0].value);

    const handleImportClick = async () => {
        const res = await pickAndImportFontFiles();
        if (res === null) {
            hiddenInputRef.current?.click();
            return;
        }
        if (Array.isArray(res) && res.length > 0) {
            onChange?.(res[0].cssValue);
        }
    };

    const handleHiddenFiles = async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        let firstCss = null;
        for (const f of files) {
            const entry = await registerCustomFontFile(f);
            if (entry && !firstCss) firstCss = entry.cssValue;
        }
        if (firstCss) onChange?.(firstCss);
    };

    const handleLoadSystemFonts = async () => {
        setLoadingSys(true);
        try {
            const list = await discoverSystemFonts({ forceRefresh: true });
            if (list.length > 0) setTab('system');
        } finally {
            setLoadingSys(false);
        }
    };

    return (
        <div ref={rootRef} className="relative">
            <input
                ref={hiddenInputRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                multiple
                onChange={handleHiddenFiles}
                className="hidden"
            />
            {label && <div className="mb-0.5 text-[9.5px] text-white/60">{label}</div>}
            <div className="flex items-center gap-1">
                <button
                    type="button"
                    onClick={() => setOpen((o) => !o)}
                    style={{ fontFamily: value || BUILTIN_FONT_OPTIONS[0].value }}
                    className="flex min-w-0 flex-1 items-center justify-between gap-1.5 rounded border border-white/15 bg-black/60 px-2 py-1 text-left text-[11px] text-white hover:border-(--k-accent)/60"
                    title={tx('Choisir ou importer une police (.ttf, .otf, .woff2, ou polices installées sur le PC)', 'Choose or import a font (.ttf, .otf, .woff2, or installed system fonts)')}
                >
                    <span className="truncate">{currentPrimary}</span>
                    <span className="font-sans text-[9px] text-white/50">▾</span>
                </button>
                <button
                    type="button"
                    onClick={handleImportClick}
                    className="shrink-0 rounded border border-(--k-accent)/40 bg-(--k-accent)/15 px-1.5 py-1 text-[9.5px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/25"
                    title={tx('Importer un fichier de police .ttf / .otf / .woff2', 'Import a .ttf / .otf / .woff2 font file')}
                >
                    + .TTF
                </button>
            </div>

            {open && (
                <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl border border-white/20 bg-(--k-surface)/98 p-2 shadow-2xl backdrop-blur-xl">
                    <div className="mb-1.5 flex items-center gap-1">
                        <input
                            type="text"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={tx('Rechercher une police…', 'Search fonts…')}
                            className="min-w-0 flex-1 rounded border border-white/15 bg-black/60 px-2 py-1 text-[10px] text-white placeholder:text-white/35"
                        />
                        <button
                            type="button"
                            disabled={loadingSys}
                            onClick={handleLoadSystemFonts}
                            className="shrink-0 rounded border border-cyan-400/40 bg-cyan-500/15 px-1.5 py-1 text-[9px] font-semibold text-cyan-200 hover:bg-cyan-500/25"
                            title={tx('Scanner toutes les polices installées sur cet ordinateur', 'Scan all fonts installed on this computer')}
                        >
                            {loadingSys ? '…' : `PC${systemFonts.length ? ` (${systemFonts.length})` : ''}`}
                        </button>
                    </div>

                    <div className="mb-1.5 flex items-center gap-1 text-[9px]">
                        {[
                            { id: 'all', label: tx('Toutes', 'All') },
                            { id: 'fav', label: `(${favs.size})` },
                            { id: 'custom', label: `✦ Import (${customFonts.length})` },
                            { id: 'system', label: `PC (${systemFonts.length})` },
                        ].map((tItem) => (
                            <button
                                key={tItem.id}
                                type="button"
                                onClick={() => setTab(tItem.id)}
                                className={`rounded px-1.5 py-0.5 font-semibold transition ${
                                    tab === tItem.id
                                        ? 'bg-(--k-accent)/25 text-white ring-1 ring-(--k-accent)/50'
                                        : 'bg-white/5 text-white/55 hover:text-white'
                                }`}
                            >
                                {tItem.label}
                            </button>
                        ))}
                    </div>

                    <div className="max-h-52 space-y-0.5 overflow-y-auto pr-0.5">
                        {filtered.length === 0 ? (
                            <div className="py-4 text-center text-[10px] text-white/45">
                                {tab === 'system' && systemFonts.length === 0
                                    ? tx('Clique sur « PC » pour charger les polices de ton ordinateur.', 'Click "PC" to load fonts installed on your computer.')
                                    : tx('Aucune police correspondante.', 'No matching fonts.')}
                            </div>
                        ) : (
                            filtered.map((opt) => {
                                const isSel = opt.value === value;
                                const isFav = favs.has(opt.value);
                                return (
                                    <div
                                        key={opt.value}
                                        className={`flex items-center justify-between gap-1 rounded px-1.5 py-1 transition ${
                                            isSel ? 'bg-(--k-accent)/25 text-white' : 'text-white/80 hover:bg-white/10'
                                        }`}
                                    >
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onChange?.(opt.value);
                                                setOpen(false);
                                            }}
                                            className="min-w-0 flex-1 text-left"
                                        >
                                            <div
                                                style={{ fontFamily: opt.value }}
                                                className="truncate text-[12px] leading-tight"
                                            >
                                                {opt.isCustom || opt.isSystem ? opt.label : trLabel(opt.label)}
                                            </div>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setFavs(new Set(toggleFavoriteFont(opt.value)));
                                            }}
                                            className={`px-1 text-[11px] ${isFav ? 'text-amber-300' : 'text-white/25 hover:text-white/70'}`}
                                            title={tx('Épingler en favori', 'Toggle favorite')}
                                        >
                                            <StudioIcon glyph="★" />
                                        </button>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

// =============================================================================
// 3. CHANTIER #2 — Contrôles Typographiques Pro (Contour, Néon, Dégradé, Pill, Anim)
// =============================================================================
export function ProTitleStyleControls({ layer, onPatchLayer }) {
    const { tx, trLabel } = useI18n();
    if (!layer || layer.kind !== 'solid') return null;

    return (
        <details className="mt-1.5 rounded-lg border border-white/10 bg-black/35 p-2" open>
            <summary className="cursor-pointer select-none text-[10px] font-bold uppercase tracking-wider text-(--k-accent-soft) hover:text-white">
                {tx('Style Typo Pro, Néon, Contour & Animation ', 'Pro Typography, Stroke, Neon & Kinetic Motion')}
            </summary>
            <div className="mt-2 space-y-2">
                {/* Toggles Italique / Majuscules + Interligne */}
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => onPatchLayer({ italic: !layer.italic })}
                        className={`rounded border px-2 py-0.5 text-[10px] italic font-serif ${
                            layer.italic
                                ? 'border-(--k-accent) bg-(--k-accent)/25 text-white'
                                : 'border-white/15 bg-white/5 text-white/65 hover:text-white'
                        }`}
                    >
                        I {tx('Italique', 'Italic')}
                    </button>
                    <button
                        type="button"
                        onClick={() => onPatchLayer({ uppercase: !layer.uppercase })}
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                            layer.uppercase
                                ? 'border-(--k-accent) bg-(--k-accent)/25 text-white'
                                : 'border-white/15 bg-white/5 text-white/65 hover:text-white'
                        }`}
                    >
                        AA {tx('MAJUSCULES', 'UPPERCASE')}
                    </button>
                </div>

                <CompactRange
                    label={tx('Interligne', 'Line Height')}
                    value={layer.lineHeight ?? 1.18}
                    min={0.82}
                    max={1.85}
                    step={0.02}
                    format={(v) => `${v.toFixed(2)}×`}
                    onChange={(lineHeight) => onPatchLayer({ lineHeight })}
                />

                {/* Animation Cinétique */}
                <div className="grid grid-cols-2 gap-1.5 items-end">
                    <label className="block text-[9.5px] text-white/60">
                        {tx('Animation d’entrée', 'Kinetic Animation')}
                        <select
                            value={layer.titleAnim || 'none'}
                            onChange={(e) => onPatchLayer({ titleAnim: e.target.value })}
                            className="mt-0.5 w-full rounded border border-white/15 bg-black/65 px-1.5 py-1 text-[10px] text-white"
                        >
                            {TITLE_ANIM_PRESETS.map((a) => (
                                <option key={a.id} value={a.id}>{trLabel(a.label)}</option>
                            ))}
                        </select>
                    </label>
                    {layer.titleAnim && layer.titleAnim !== 'none' && (
                        <CompactRange
                            label={tx('Durée Anim', 'Anim Duration')}
                            value={layer.titleAnimDur ?? 0.65}
                            min={0.2}
                            max={2.5}
                            step={0.05}
                            format={(v) => `${v.toFixed(2)}s`}
                            onChange={(titleAnimDur) => onPatchLayer({ titleAnimDur })}
                        />
                    )}
                </div>

                {/* Contour / Stroke */}
                <div className="flex items-center gap-2">
                    <div className="flex-1">
                        <CompactRange
                            label={tx('Contour (Stroke)', 'Outline Stroke')}
                            value={layer.textStrokeWidth ?? 0}
                            min={0}
                            max={24}
                            step={0.5}
                            format={(v) => `${v.toFixed(1)} px`}
                            onChange={(textStrokeWidth) => onPatchLayer({ textStrokeWidth })}
                        />
                    </div>
                    <input
                        type="color"
                        value={layer.textStrokeColor || '#000000'}
                        onChange={(e) => onPatchLayer({ textStrokeColor: e.target.value })}
                        title={tx('Couleur du contour', 'Stroke color')}
                        className="h-6 w-7 shrink-0 cursor-pointer rounded border border-white/20 bg-transparent"
                    />
                </div>

                {/* Néon / Glow */}
                <div className="flex items-center gap-2">
                    <div className="flex-1">
                        <CompactRange
                            label={tx('Lueur Néon (Glow)', 'Neon Glow')}
                            value={layer.textGlow ?? 0}
                            min={0}
                            max={1}
                            step={0.02}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onChange={(textGlow) => onPatchLayer({ textGlow })}
                        />
                    </div>
                    <input
                        type="color"
                        value={layer.textGlowColor || '#bdabe8'}
                        onChange={(e) => onPatchLayer({ textGlowColor: e.target.value })}
                        title={tx('Couleur du halo néon', 'Neon glow color')}
                        className="h-6 w-7 shrink-0 cursor-pointer rounded border border-white/20 bg-transparent"
                    />
                </div>

                {/* Dégradé Linéaire */}
                <div className="rounded border border-white/10 bg-white/[0.03] p-1.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-1.5 text-[9.5px] font-semibold text-white/75">
                            <input
                                type="checkbox"
                                checked={Boolean(layer.textGradientEnabled)}
                                onChange={(e) => onPatchLayer({ textGradientEnabled: e.target.checked })}
                            />
                            <span>{tx('Dégradé bicolore sur les lettres', '2-Color Text Gradient')}</span>
                        </label>
                        {layer.textGradientEnabled && (
                            <input
                                type="color"
                                value={layer.textColor2 || '#f472b6'}
                                onChange={(e) => onPatchLayer({ textColor2: e.target.value })}
                                className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
                            />
                        )}
                    </div>
                    {layer.textGradientEnabled && (
                        <CompactRange
                            label={tx('Angle Dégradé', 'Gradient Angle')}
                            value={layer.textGradientAngle ?? 90}
                            min={0}
                            max={360}
                            step={5}
                            format={(v) => `${Math.round(v)}°`}
                            onChange={(textGradientAngle) => onPatchLayer({ textGradientAngle })}
                        />
                    )}
                </div>

                {/* Badge Cartouche (Pill Backdrop) */}
                <div className="rounded border border-white/10 bg-white/[0.03] p-1.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-1.5 text-[9.5px] font-semibold text-white/75">
                            <input
                                type="checkbox"
                                checked={Boolean(layer.textPillEnabled)}
                                onChange={(e) => onPatchLayer({ textPillEnabled: e.target.checked })}
                            />
                            <span>{tx('Cartouche arrondi sous le texte (Badge)', 'Rounded Pill Badge Behind Text')}</span>
                        </label>
                        {layer.textPillEnabled && (
                            <input
                                type="color"
                                value={layer.textPillColor || '#090514'}
                                onChange={(e) => onPatchLayer({ textPillColor: e.target.value })}
                                className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
                            />
                        )}
                    </div>
                    {layer.textPillEnabled && (
                        <div className="grid grid-cols-2 gap-1.5">
                            <CompactRange
                                label={tx('Opacité Badge', 'Pill Opacity')}
                                value={layer.textPillOpacity ?? 0.85}
                                min={0.1}
                                max={1}
                                step={0.05}
                                format={(v) => `${Math.round(v * 100)}%`}
                                onChange={(textPillOpacity) => onPatchLayer({ textPillOpacity })}
                            />
                            <CompactRange
                                label={tx('Arrondi Badge', 'Pill Radius')}
                                value={layer.textPillRadius ?? 18}
                                min={0}
                                max={48}
                                step={2}
                                format={(v) => `${Math.round(v)} px`}
                                onChange={(textPillRadius) => onPatchLayer({ textPillRadius })}
                            />
                        </div>
                    )}
                </div>
            </div>
        </details>
    );
}

// =============================================================================
// 4. CHANTIER #3 — Rognage GPU, Coins Arrondis, Bordure, Ombre & Split-Screen
// =============================================================================
export function LayerFramingAndCropPanel({
    layer,
    stageAspect = 16 / 9,
    timeShown = 0,
    onPatchLayer,
    onUpdateLayerEntity,
    onApplySplitLayout,
    onSeek,
}) {
    const { tx, trLabel } = useI18n();
    if (!layer || layer.kind === 'lyrics') return null;

    const hasAnyFraming = (layer.cropTop || 0) > 0.001
        || (layer.cropBottom || 0) > 0.001
        || (layer.cropLeft || 0) > 0.001
        || (layer.cropRight || 0) > 0.001
        || (layer.cornerRadius || 0) > 0.001
        || (layer.edgeFeather || 0) > 0.001
        || (layer.borderWidth || 0) > 0.0005
        || (layer.dropShadow || 0) > 0.01;

    return (
        <details className="mt-2 rounded-lg border border-sky-400/25 bg-sky-950/12 p-2" open>
            <summary className="cursor-pointer select-none flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-sky-200 hover:text-white">
                <span><StudioIcon glyph="🖼" className="mr-1" />{tx('Rognage, Coins Arrondis, Ombre & Split-Screen', 'Crop, Rounded Corners, Shadow & Split-Screen')}</span>
                {hasAnyFraming && <span className="rounded bg-sky-400/20 px-1.5 py-0.2 text-[8.5px] text-sky-100">{tx('ACTIF', 'ACTIVE')}</span>}
            </summary>

            <div className="mt-2 space-y-2.5">
                {/* 1-Click Presets Cadrage Individuel */}
                <div>
                    <div className="mb-1 text-[9px] font-semibold uppercase tracking-wider text-white/45">
                        {tx('Presets Cadrage & Carte (1 clic)', '1-Click Card & Framing Presets')}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                        {SINGLE_LAYER_FRAMING_PRESETS.map((pr) => (
                            <button
                                key={pr.id}
                                type="button"
                                onClick={() => onPatchLayer(pr.apply(stageAspect))}
                                className="truncate rounded border border-white/15 bg-white/5 px-1.5 py-1 text-[9px] font-medium text-white/80 hover:border-sky-300/60 hover:bg-sky-500/15 hover:text-white"
                                title={trLabel(pr.label)}
                            >
                                <StudioIcon glyph={pr.icon} className="mr-1" />{trLabel(pr.label)}
                            </button>
                        ))}
                    </div>
                </div>

                {/* 1-Click Split-Screen / Collage Multi-Calques */}
                {onApplySplitLayout && (
                    <div>
                        <div className="mb-1 text-[9px] font-semibold uppercase tracking-wider text-white/45">
                            {tx('Grilles Split-Screen & Collage Multi-Calques', 'Multi-Layer Split-Screen & Collage Grids')}
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                            {MULTI_LAYER_SPLIT_PRESETS.map((sp) => (
                                <button
                                    key={sp.id}
                                    type="button"
                                    onClick={() => onApplySplitLayout(sp.id)}
                                    className="truncate rounded border border-amber-300/30 bg-amber-500/10 px-1.5 py-1 text-[9.5px] font-semibold text-amber-100 hover:border-amber-300/70 hover:bg-amber-500/20"
                                >
                                    <StudioIcon glyph={sp.icon} className="mr-1" />{trLabel(sp.label)}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Rognage 4 Bords (Haut / Bas / Gauche / Droite) */}
                <div className="rounded border border-white/10 bg-black/35 p-1.5 space-y-1.5">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-sky-300/90">
                        {tx('Rognage des Bords (Crop GPU)', 'Edge Crop (GPU)')}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        {[
                            { key: 'cropTop', label: tx('Haut', 'Top') },
                            { key: 'cropBottom', label: tx('Bas', 'Bottom') },
                            { key: 'cropLeft', label: tx('Gauche', 'Left') },
                            { key: 'cropRight', label: tx('Droite', 'Right') },
                        ].map((item) => {
                            const val = Number(layer[item.key] ?? 0);
                            return (
                                <CompactRange
                                    key={item.key}
                                    label={item.label}
                                    value={val}
                                    min={0}
                                    max={0.85}
                                    step={0.005}
                                    format={(v) => `${Math.round(v * 100)}%`}
                                    onChange={(v) => onPatchLayer({ [item.key]: v, edge: 'transparent' })}
                                    rightSlot={onUpdateLayerEntity ? (
                                        <KeyframeControls
                                            entity={layer}
                                            paramKey={item.key}
                                            currentValue={val}
                                            timeShown={timeShown}
                                            onUpdateEntity={onUpdateLayerEntity}
                                            onSeek={onSeek}
                                        />
                                    ) : null}
                                />
                            );
                        })}
                    </div>
                </div>

                {/* Coins Arrondis & Contour Progressif */}
                <div className="grid grid-cols-2 gap-2">
                    <CompactRange
                        label={tx('Coins Arrondis', 'Corner Radius')}
                        value={layer.cornerRadius ?? 0}
                        min={0}
                        max={0.5}
                        step={0.005}
                        format={(v) => `${Math.round(v * 200)}%`}
                        onChange={(cornerRadius) => onPatchLayer({ cornerRadius, edge: 'transparent' })}
                        rightSlot={onUpdateLayerEntity ? (
                            <KeyframeControls
                                entity={layer}
                                paramKey="cornerRadius"
                                currentValue={layer.cornerRadius ?? 0}
                                timeShown={timeShown}
                                onUpdateEntity={onUpdateLayerEntity}
                                onSeek={onSeek}
                            />
                        ) : null}
                    />
                    <CompactRange
                        label={tx('Contour Doux', 'Edge Feather')}
                        value={layer.edgeFeather ?? 0}
                        min={0}
                        max={0.25}
                        step={0.005}
                        format={(v) => `${Math.round(v * 400)}%`}
                        onChange={(edgeFeather) => onPatchLayer({ edgeFeather, edge: 'transparent' })}
                        rightSlot={onUpdateLayerEntity ? (
                            <KeyframeControls
                                entity={layer}
                                paramKey="edgeFeather"
                                currentValue={layer.edgeFeather ?? 0}
                                timeShown={timeShown}
                                onUpdateEntity={onUpdateLayerEntity}
                                onSeek={onSeek}
                            />
                        ) : null}
                    />
                </div>

                {/* Bordure Nette */}
                <div className="flex items-center gap-2">
                    <div className="flex-1">
                        <CompactRange
                            label={tx('Bordure (Cadre)', 'Frame Border')}
                            value={layer.borderWidth ?? 0}
                            min={0}
                            max={0.04}
                            step={0.001}
                            format={(v) => `${(v * 1000).toFixed(1)} pt`}
                            onChange={(borderWidth) => onPatchLayer({ borderWidth, edge: 'transparent' })}
                        />
                    </div>
                    <input
                        type="color"
                        value={layer.borderColor || '#ffffff'}
                        onChange={(e) => onPatchLayer({ borderColor: e.target.value })}
                        title={tx('Couleur de la bordure', 'Border color')}
                        className="h-6 w-7 shrink-0 cursor-pointer rounded border border-white/20 bg-transparent"
                    />
                </div>

                {/* Ombre Portée Analytique */}
                <div className="rounded border border-white/10 bg-black/35 p-1.5 space-y-1.5">
                    <div className="flex items-center gap-2">
                        <div className="flex-1">
                            <CompactRange
                                label={tx('Ombre Portée (Drop Shadow)', 'Drop Shadow')}
                                value={layer.dropShadow ?? 0}
                                min={0}
                                max={1}
                                step={0.02}
                                format={(v) => `${Math.round(v * 100)}%`}
                                onChange={(dropShadow) => onPatchLayer({ dropShadow, edge: 'transparent' })}
                                rightSlot={onUpdateLayerEntity ? (
                                    <KeyframeControls
                                        entity={layer}
                                        paramKey="dropShadow"
                                        currentValue={layer.dropShadow ?? 0}
                                        timeShown={timeShown}
                                        onUpdateEntity={onUpdateLayerEntity}
                                        onSeek={onSeek}
                                    />
                                ) : null}
                            />
                        </div>
                        <input
                            type="color"
                            value={layer.shadowColor || '#000000'}
                            onChange={(e) => onPatchLayer({ shadowColor: e.target.value })}
                            title={tx('Couleur de l’ombre', 'Shadow color')}
                            className="h-6 w-7 shrink-0 cursor-pointer rounded border border-white/20 bg-transparent"
                        />
                    </div>
                    {(layer.dropShadow ?? 0) > 0.01 && (
                        <div className="grid grid-cols-3 gap-1.5">
                            <CompactRange
                                label={tx('Flou', 'Blur')}
                                value={layer.shadowBlur ?? 0.045}
                                min={0.005}
                                max={0.16}
                                step={0.005}
                                format={(v) => `${Math.round(v * 1000)}`}
                                onChange={(shadowBlur) => onPatchLayer({ shadowBlur })}
                            />
                            <CompactRange
                                label="Offset X"
                                value={layer.shadowOffsetX ?? 0}
                                min={-0.12}
                                max={0.12}
                                step={0.004}
                                format={(v) => `${Math.round(v * 100)}%`}
                                onChange={(shadowOffsetX) => onPatchLayer({ shadowOffsetX })}
                            />
                            <CompactRange
                                label="Offset Y"
                                value={layer.shadowOffsetY ?? -0.025}
                                min={-0.12}
                                max={0.12}
                                step={0.004}
                                format={(v) => `${Math.round(v * 100)}%`}
                                onChange={(shadowOffsetY) => onPatchLayer({ shadowOffsetY })}
                            />
                        </div>
                    )}
                </div>
            </div>
        </details>
    );
}

// =============================================================================
// 5. CHANTIER #5 — Modale Sous-Titres Auto & Alignement Voix
// =============================================================================
export function AutoCaptionsModal({
    open,
    onClose,
    project,
    audioDecodedMap,
    onApplyCaptions,
}) {
    const { tx, trLabel, lang } = useI18n();
    const [mode, setMode] = useState('ai'); // 'ai' | 'align'
    const [sourceId, setSourceId] = useState('master');
    const [isolateVocals, setIsolateVocals] = useState(true);
    const [language, setLanguage] = useState('auto');
    const [modelSize, setModelSize] = useState('tiny');
    const [densityId, setDensityId] = useState('reels3');
    const [lyricStyle, setLyricStyle] = useState('capcutBox');
    const [lyricTransition, setLyricTransition] = useState('slideUp');
    const [fontFamily, setFontFamily] = useState(BUILTIN_FONT_OPTIONS[1].value);
    const [rawLyrics, setRawLyrics] = useState('');
    const [running, setRunning] = useState(false);
    const [progressInfo, setProgressInfo] = useState(null);
    const [error, setError] = useState('');
    const [lastResult, setLastResult] = useState(null);
    const abortRef = useRef(null);

    useEffect(() => {
        if (open && lang && language === 'auto') {
            // Keep 'auto' as smart default, user can pick any of the 15 languages
        }
    }, [open, lang, language]);

    const sourceOptions = useMemo(() => {
        const opts = [{ id: 'master', label: tx('Mixage Master (Toutes pistes & vidéos actives)', 'Master Mix (All active tracks & videos)') }];
        for (const tr of project?.audioTracks || []) {
            for (const cl of tr?.clips || []) {
                opts.push({
                    id: cl.id,
                    label: `${tr.name || 'Audio'} — ${cl.name || cl.fileName || cl.id}`,
                });
            }
        }
        for (const l of project?.layers || []) {
            if (l.kind === 'video' && audioDecodedMap?.has?.(`video:${l.id}`)) {
                opts.push({
                    id: `video:${l.id}`,
                    label: `${tx('Vidéo', 'Video')} — ${l.name || l.fileName || l.id}`,
                });
            }
        }
        return opts;
    }, [project?.audioTracks, project?.layers, audioDecodedMap, tx]);

    if (!open) return null;

    const handleRun = async () => {
        setError('');
        setLastResult(null);
        if (mode === 'align' && !rawLyrics.trim()) {
            setError(tx('Colle d’abord le texte ou les paroles à aligner sur la voix.', 'Please paste the lyrics or transcript to align onto the voice first.'));
            return;
        }
        setRunning(true);
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        try {
            const res = await transcribeProjectAudioToCues({
                project,
                audioBuffers: audioDecodedMap,
                sourceId,
                isolateVocals,
                language,
                modelSize,
                densityId,
                rawLyricsHint: mode === 'align' ? rawLyrics : '',
                onProgress: (p) => setProgressInfo(p),
                signal: ctrl.signal,
            });
            setLastResult(res);
            onApplyCaptions?.({
                cues: res.cues,
                lyricStyle,
                lyricTransition,
                fontFamily,
                engine: res.engine,
            });
        } catch (err) {
            if (err?.name !== 'AbortError') {
                setError(err?.message || String(err));
            }
        } finally {
            setRunning(false);
            abortRef.current = null;
        }
    };

    const downloadSub = (ext) => {
        if (!lastResult?.cues?.length) return;
        const content = ext === 'lrc'
            ? serializeCuesToLrc(lastResult.cues, { title: project?.title || 'Kaona Frame' })
            : serializeCuesToSrt(lastResult.cues);
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `kaona-captions.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    };

    return (
        <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
            onClick={() => {
                if (!running) onClose?.();
            }}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-xl rounded-2xl border border-fuchsia-400/35 bg-(--k-surface) p-4 text-white shadow-2xl space-y-3"
            >
                <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2.5">
                    <div>
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <span><StudioIcon glyph="💬" /></span>
                            <span>{tx('Sous-Titres Automatiques & Synchro Vocale', 'Auto-Captions & Word-by-Word Vocal Sync')}</span>
                        </h3>
                        <p className="mt-0.5 text-[11px] text-white/55">
                            {tx(
                                'Transcription IA mot-par-mot (Kaona Flow / Whisper) ou alignement syllabique instantané de tes paroles sur le chant.',
                                'Word-by-word AI transcription (Kaona Flow / Whisper) or instant syllable forced alignment for sung lyrics.',
                            )}
                        </p>
                    </div>
                    <button
                        type="button"
                        disabled={running}
                        onClick={onClose}
                        className="rounded-lg px-2 py-1 text-white/55 hover:bg-white/10 hover:text-white"
                    >
                        ✕
                    </button>
                </div>

                {/* Mode Switch */}
                <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-black/45 p-1">
                    <button
                        type="button"
                        onClick={() => setMode('ai')}
                        className={`rounded-lg py-1.5 px-2 text-[11px] font-semibold transition ${
                            mode === 'ai'
                                ? 'bg-fuchsia-500/30 text-white ring-1 ring-fuchsia-400/60'
                                : 'text-white/60 hover:text-white'
                        }`}
                    >
                        <StudioIcon glyph="🎙" className="mr-1" />{tx('Transcription IA Auto (Voix → Texte)', 'AI Auto-Transcribe (Speech → Text)')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setMode('align')}
                        className={`rounded-lg py-1.5 px-2 text-[11px] font-semibold transition ${
                            mode === 'align'
                                ? 'bg-amber-500/25 text-amber-100 ring-1 ring-amber-400/60'
                                : 'text-white/60 hover:text-white'
                        }`}
                    >
                        <StudioIcon glyph="🎯" className="mr-1" />{tx('Aligner mes Paroles sur le Chant (< 1s)', 'Instant Lyrics → Vocal Aligner (< 1s)')}
                    </button>
                </div>

                {/* Source Audio + Vocal Isolation */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block text-[10px] text-white/65">
                        {tx('Source Audio à analyser', 'Audio Source')}
                        <select
                            value={sourceId}
                            onChange={(e) => setSourceId(e.target.value)}
                            className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/60 px-2 py-1.5 text-[11px] text-white"
                        >
                            {sourceOptions.map((o) => (
                                <option key={o.id} value={o.id}>{o.label}</option>
                            ))}
                        </select>
                    </label>

                    <label className="block text-[10px] text-white/65">
                        {tx('Rythme & Découpage ', 'Pacing & Word Grouping')}
                        <select
                            value={densityId}
                            onChange={(e) => setDensityId(e.target.value)}
                            className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/60 px-2 py-1.5 text-[11px] text-white"
                        >
                            {CAPTION_DENSITIES.map((d) => (
                                <option key={d.id} value={d.id}>{trLabel(d.label)}</option>
                            ))}
                        </select>
                    </label>
                </div>

                <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10.5px] text-white/80">
                    <input
                        type="checkbox"
                        checked={isolateVocals}
                        onChange={(e) => setIsolateVocals(e.target.checked)}
                    />
                    <span>
                        {tx(
                            'Pré-filtrage d’isolation vocale (centre Mid/Side + filtre harmonique 180–4200 Hz anti-basse/batterie)',
                            'Vocal isolation pre-filter (Mid/Side center extraction + 180–4200 Hz anti-drum/bass bandpass)',
                        )}
                    </span>
                </label>

                {mode === 'ai' ? (
                    <div className="grid grid-cols-2 gap-2">
                        <label className="block text-[10px] text-white/65">
                            {tx('Langue parlée / chantée', 'Spoken / Sung Language')}
                            <select
                                value={language}
                                onChange={(e) => setLanguage(e.target.value)}
                                className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/60 px-2 py-1.5 text-[11px] text-white"
                            >
                                {CAPTION_LANGUAGES.map((l) => (
                                    <option key={l.code} value={l.code}>{trLabel(l.label)}</option>
                                ))}
                            </select>
                        </label>
                        <label className="block text-[10px] text-white/65">
                            {tx('Modèle IA Whisper', 'Whisper AI Model')}
                            <select
                                value={modelSize}
                                onChange={(e) => setModelSize(e.target.value)}
                                className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/60 px-2 py-1.5 text-[11px] text-white"
                            >
                                <option value="tiny">{tx('Whisper Tiny — Ultra-rapide (~40 Mo)', 'Whisper Tiny — Ultra-fast (~40 MB)')}</option>
                                <option value="base">{tx('Whisper Base — Haute précision (~75 Mo)', 'Whisper Base — Higher accuracy (~75 MB)')}</option>
                            </select>
                        </label>
                    </div>
                ) : (
                    <div>
                        <label className="block text-[10px] text-white/65 mb-1">
                            {tx('Colle ici les paroles officielles (elles seront calées syllabe par syllabe sur la voix) :', 'Paste your lyrics here (they will be locked word-by-word onto vocal syllables):')}
                        </label>
                        <textarea
                            rows={4}
                            value={rawLyrics}
                            onChange={(e) => setRawLyrics(e.target.value)}
                            placeholder={tx('Colle les paroles du morceau ou le script voix-off…', 'Paste song lyrics or voice-over script…')}
                            className="w-full rounded-lg border border-white/15 bg-black/65 p-2 font-mono text-[11px] text-white"
                        />
                    </div>
                )}

                {/* Style & Police */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label className="block text-[10px] text-white/65">
                        {tx('Style / Karaoké', 'Caption Preset Style')}
                        <select
                            value={lyricStyle}
                            onChange={(e) => setLyricStyle(e.target.value)}
                            className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/60 px-2 py-1.5 text-[10.5px] text-white"
                        >
                            {LYRIC_STYLES.map((s) => (
                                <option key={s.id} value={s.id}>{trLabel(s.label)}</option>
                            ))}
                        </select>
                    </label>
                    <label className="block text-[10px] text-white/65">
                        {tx('Animation d’entrée', 'Entry Motion')}
                        <select
                            value={lyricTransition}
                            onChange={(e) => setLyricTransition(e.target.value)}
                            className="mt-0.5 w-full rounded-lg border border-white/15 bg-black/60 px-2 py-1.5 text-[10.5px] text-white"
                        >
                            {LYRIC_TRANSITIONS.map((tr) => (
                                <option key={tr.id} value={tr.id}>{trLabel(tr.label)}</option>
                            ))}
                        </select>
                    </label>
                    <div>
                        <FontPickerControl
                            label={tx('Police des sous-titres', 'Caption Font')}
                            value={fontFamily}
                            onChange={setFontFamily}
                        />
                    </div>
                </div>

                {running && (
                    <div className="rounded-lg border border-fuchsia-400/35 bg-fuchsia-950/30 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between text-[10.5px] text-fuchsia-100">
                            <span>{progressInfo?.stage || tx('Analyse vocale en cours…', 'Analyzing vocals…')}</span>
                            <span className="font-mono">{Math.round((progressInfo?.progress || 0.1) * 100)}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                                style={{ width: `${Math.max(6, Math.round((progressInfo?.progress || 0.1) * 100))}%` }}
                                className="h-full bg-gradient-to-r from-fuchsia-400 to-cyan-400 transition-all duration-200"
                            />
                        </div>
                    </div>
                )}

                {error && (
                    <div className="rounded-lg border border-rose-400/40 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-200">
                        <StudioIcon glyph="⚠" className="mr-1" />{error}
                    </div>
                )}

                {lastResult?.cues?.length > 0 && !running && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-400/35 bg-emerald-950/25 px-3 py-2 text-[11px] text-emerald-100">
                        <span>
                            <StudioIcon glyph="✅" className="mr-1" />{lastResult.cues.length} {tx('sous-titres générés sur la scène !', 'captions generated on stage!')}
                        </span>
                        <div className="flex items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => downloadSub('srt')}
                                className="rounded border border-emerald-300/40 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold hover:bg-emerald-500/30"
                            >
                                ⬇ .SRT
                            </button>
                            <button
                                type="button"
                                onClick={() => downloadSub('lrc')}
                                className="rounded border border-cyan-300/40 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold hover:bg-cyan-500/30"
                            >
                                ⬇ .LRC ({tx('Karaoké', 'Karaoke')})
                            </button>
                        </div>
                    </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                    {running ? (
                        <button
                            type="button"
                            onClick={() => abortRef.current?.abort()}
                            className="rounded-lg border border-rose-400/50 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
                        >
                            {tx('Annuler', 'Cancel')}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white/75 hover:text-white"
                        >
                            {tx('Fermer', 'Close')}
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={running}
                        onClick={handleRun}
                        className="rounded-lg bg-gradient-to-r from-fuchsia-500 to-indigo-500 px-4 py-1.5 text-xs font-bold text-white shadow-lg hover:brightness-110 disabled:opacity-45"
                    >
                        {mode === 'align'
                            ? tx('Synchroniser sur la Voix', 'Sync Lyrics to Voice')
                            : tx('Générer les Sous-Titres Auto', 'Generate Auto-Captions')}
                    </button>
                </div>
            </div>
        </div>
    );
}

// =============================================================================
// 6. CHANTIER #6 — Split-Screen Wipe A/B Avant/Après & Snapshots Référence
// =============================================================================
export function SplitCompareStageOverlay({
    splitCompare,
    onChangeSplitCompare,
    snapshots = [],
    activeSnapshotId = null,
    onSelectSnapshot,
    onCaptureSnapshot,
    onDeleteSnapshot,
}) {
    const { tx } = useI18n();
    const containerRef = useRef(null);

    if (!splitCompare?.enabled) return null;

    const pos = Math.min(0.97, Math.max(0.03, Number(splitCompare.pos ?? 0.5)));
    const vertical = splitCompare.vertical !== false;
    const activeSnap = snapshots.find((s) => s.id === activeSnapshotId) || null;

    const startDrag = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const updateFromEvent = (ev) => {
            const rect = containerRef.current?.getBoundingClientRect();
            if (!rect) return;
            const nextPos = vertical
                ? (ev.clientX - rect.left) / Math.max(1, rect.width)
                : (ev.clientY - rect.top) / Math.max(1, rect.height);
            onChangeSplitCompare?.({
                ...splitCompare,
                pos: Math.min(0.97, Math.max(0.03, nextPos)),
            });
        };
        const onUp = () => {
            window.removeEventListener('pointermove', updateFromEvent);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', updateFromEvent);
        window.addEventListener('pointerup', onUp);
    };

    return (
        <div ref={containerRef} className="pointer-events-none absolute inset-0 z-20 select-none overflow-hidden">
            {/* Si un Snapshot de référence est sélectionné, on l'affiche sur la moitié A (Avant) */}
            {activeSnap?.dataUrl && (
                <img
                    src={activeSnap.dataUrl}
                    alt={activeSnap.label}
                    style={{
                        clipPath: vertical
                            ? `inset(0 ${(1 - pos) * 100}% 0 0)`
                            : `inset(0 0 ${(1 - pos) * 100}% 0)`,
                    }}
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                />
            )}

            {/* Ligne de séparation interactive */}
            <div
                onPointerDown={startDrag}
                style={
                    vertical
                        ? { left: `${pos * 100}%`, top: 0, bottom: 0, width: '20px', transform: 'translateX(-50%)' }
                        : { top: `${pos * 100}%`, left: 0, right: 0, height: '20px', transform: 'translateY(-50%)' }
                }
                className={`pointer-events-auto absolute flex items-center justify-center ${
                    vertical ? 'cursor-ew-resize' : 'cursor-ns-resize'
                }`}
            >
                <div className={vertical ? 'h-full w-[2px] bg-white/90 shadow-[0_0_10px_#000]' : 'w-full h-[2px] bg-white/90 shadow-[0_0_10px_#000]'} />
                <div className="absolute flex h-7 w-7 items-center justify-center rounded-full border border-white/80 bg-(--k-surface)/90 text-[10px] font-bold text-white shadow-lg">
                    {vertical ? '⇆' : '⇅'}
                </div>
            </div>

            {/* Badges A / B + Barre flottante Snapshots */}
            <div className="pointer-events-auto absolute left-1/2 top-14 -translate-x-1/2 flex items-center gap-1.5 rounded-full border border-white/20 bg-(--k-surface)/90 px-2.5 py-1 text-[10px] text-white shadow-xl backdrop-blur-md">
                <span className="font-bold text-amber-200">
                    A: {activeSnap ? activeSnap.label : tx('Sans Effets (Brut)', 'Dry (No FX)')}
                </span>
                <span className="text-white/35">|</span>
                <span className="font-bold text-emerald-200">
                    B: {tx('Rendu Actuel (FX)', 'Live Wet (FX)')}
                </span>
                <button
                    type="button"
                    onClick={() => onChangeSplitCompare?.({ ...splitCompare, vertical: !vertical })}
                    className="ml-1 rounded border border-white/15 bg-white/10 px-1.5 py-0.5 text-[9.5px] hover:bg-white/20"
                    title={tx('Basculer axe Vertical / Horizontal', 'Toggle Vertical / Horizontal Wipe')}
                >
                    {vertical ? '◧ Vert.' : '⬒ Horiz.'}
                </button>
                <button
                    type="button"
                    onClick={onCaptureSnapshot}
                    className="rounded border border-cyan-400/40 bg-cyan-500/20 px-1.5 py-0.5 text-[9.5px] font-semibold text-cyan-100 hover:bg-cyan-500/30"
                    title={tx('Capturer l’étalonnage actuel comme Snapshot de référence A', 'Capture current look as Reference Snapshot A')}
                >
                    <StudioIcon glyph="📸" className="mr-1" />{tx('Figer Réf.', 'Freeze Ref')}
                </button>
                {snapshots.length > 0 && (
                    <select
                        value={activeSnapshotId || ''}
                        onChange={(e) => onSelectSnapshot?.(e.target.value || null)}
                        className="rounded border border-white/15 bg-black/70 px-1.5 py-0.5 text-[9.5px] text-white"
                    >
                        <option value="">{tx('A = Image Brute', 'A = Dry Input')}</option>
                        {snapshots.map((s) => (
                            <option key={s.id} value={s.id}>A = {s.label}</option>
                        ))}
                    </select>
                )}
                {activeSnap && (
                    <button
                        type="button"
                        onClick={() => onDeleteSnapshot?.(activeSnap.id)}
                        className="rounded px-1 text-rose-300 hover:bg-rose-500/20"
                        title={tx('Supprimer ce snapshot', 'Delete snapshot')}
                    >
                        <StudioIcon glyph="🗑" />
                    </button>
                )}
                <button
                    type="button"
                    onClick={() => onChangeSplitCompare?.({ ...splitCompare, enabled: false })}
                    className="ml-0.5 rounded px-1 text-white/60 hover:bg-white/15 hover:text-white"
                    title={tx('Fermer le comparateur A/B', 'Close A/B wipe')}
                >
                    ✕
                </button>
            </div>
        </div>
    );
}

// =============================================================================
// 7. CHANTIER #7 — Popover Smart Reframe (16:9 ↔ 9:16 ↔ 1:1 ↔ 4:5)
// =============================================================================
export function SmartReframePopover({ project, onApplyReframe, onClose }) {
    const { tx, trLabel } = useI18n();
    const [followTrack, setFollowTrack] = useState(true);
    const curFmt = resolveOutputFormat(project?.output);

    return (
        <div className="w-72 rounded-xl border border-white/20 bg-(--k-surface)/98 p-2.5 text-white shadow-2xl backdrop-blur-xl space-y-2">
            <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                <div>
                    <div className="text-[11px] font-bold text-amber-200">
                        <StudioIcon glyph="🪄" className="mr-1" />{tx('Smart Reframe (1 clic)', 'Smart Reframe (1-Click)')}
                    </div>
                    <div className="text-[9.5px] text-white/50">
                        {tx('Adapte titres, sous-titres, PIP & sujets trackés', 'Adapts titles, captions, PIP & tracked subjects')}
                    </div>
                </div>
                {onClose && (
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded px-1.5 py-0.5 text-xs text-white/50 hover:bg-white/10 hover:text-white"
                    >
                        ✕
                    </button>
                )}
            </div>

            <label className="flex items-center gap-1.5 text-[10px] text-white/75">
                <input
                    type="checkbox"
                    checked={followTrack}
                    onChange={(e) => setFollowTrack(e.target.checked)}
                />
                <span>{tx('Recentrer sur le sujet suivi (Motion Track)', 'Recenter on tracked subject (Motion Track)')}</span>
            </label>

            <div className="space-y-1">
                {SMART_REFRAME_TARGETS.map((tgt) => {
                    const active = curFmt.id === tgt.id;
                    return (
                        <button
                            key={tgt.id}
                            type="button"
                            onClick={() => {
                                onApplyReframe?.(tgt.id, { followMotionTrack: followTrack });
                                onClose?.();
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left text-[10.5px] transition ${
                                active
                                    ? 'border-amber-300/65 bg-amber-400/20 text-white font-semibold'
                                    : 'border-white/10 bg-white/[0.04] text-white/80 hover:border-(--k-accent)/50 hover:bg-white/10 hover:text-white'
                            }`}
                        >
                            <span className="truncate">{trLabel(tgt.label)}</span>
                            <span className="shrink-0 rounded bg-black/50 px-1.5 py-0.5 font-mono text-[9px] text-amber-200">
                                {tgt.ratioLabel}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
