'use client';

// =============================================================================
// StudioV20Panels.js — 5 Nouvelles Fonctionnalités Créatives (Kaona Create)
//   1. DepthParallaxControls   — Photo / Cover → Parallaxe 3D instantanée (Depth-Map)
//   2. ColorMatchLutControls   — Color Match depuis image de référence → LUT 3D .cube
//   3. VariationsExplorerModal — Planche de 6 Variations créatives « Mutate / Dice 🎲 »
//   4. PaletteHarmonyPopover   — Extraction de Palette 5 couleurs (« Harmoniser le Projet »)
// =============================================================================

import { useEffect, useMemo, useRef, useState } from 'react';
import { buildDepthMapDataFromSource } from './depthParallaxEngine';
import { computeLabStatsFromImageFile, computeLabStatsFromPixels, generateColorMatchCubeLut } from './colorMatchEngine';
import { generateEffectVariations } from './variationsEngine';
import { applyPaletteToProject, extractHarmonicPaletteFromPixels } from './paletteExtractor';
import { createEngine } from './engine';
import { useI18n } from './i18n';
import { StudioIcon } from './StudioIcon.js';

// -----------------------------------------------------------------------------
// 1. Photo / Cover → Parallaxe 3D instantanée (Depth-Map IA locale)
// -----------------------------------------------------------------------------
export function DepthParallaxControls({ layer, sourceEl, onPatchLayer }) {
    const { tx } = useI18n();
    const [busy, setBusy] = useState(false);

    if (!layer || (layer.kind !== 'image' && layer.kind !== 'video' && layer.kind !== 'live')) {
        return null;
    }

    const enabled = Boolean(layer.depthParallaxEnabled);
    const hasMap = Boolean(layer.depthMapData?.dataB64);

    const handleEnableOrRebuild = () => {
        if (!sourceEl) return;
        setBusy(true);
        try {
            const mapData = buildDepthMapDataFromSource(sourceEl, 160, 90);
            if (mapData) {
                onPatchLayer({
                    depthParallaxEnabled: true,
                    depthMapData: mapData,
                    depthParallaxStrength: layer.depthParallaxStrength ?? 0.045,
                    depthFocusPlane: layer.depthFocusPlane ?? 0.45,
                    depthAutoSway: layer.depthAutoSway ?? 0.65,
                });
            }
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="mt-2 rounded-lg border border-cyan-400/25 bg-cyan-950/15 p-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                    <StudioIcon glyph="🧊" className="mr-1" />{tx('Parallaxe 3D (Depth-Map)', '3D Depth Parallax')}
                </span>
                <div className="flex items-center gap-1">
                    {hasMap && (
                        <button
                            type="button"
                            onClick={() => onPatchLayer({ depthParallaxEnabled: !enabled })}
                            className={`rounded border px-2 py-0.5 text-[9.5px] font-semibold transition ${
                                enabled
                                    ? 'border-cyan-400/70 bg-cyan-500/25 text-cyan-100'
                                    : 'border-white/15 bg-white/5 text-white/65 hover:text-white'
                            }`}
                        >
                            {enabled ? tx('Actif', 'On') : tx('Inactif', 'Off')}
                        </button>
                    )}
                    <button
                        type="button"
                        disabled={!sourceEl || busy}
                        onClick={handleEnableOrRebuild}
                        className="rounded border border-cyan-400/45 bg-cyan-500/15 px-2 py-0.5 text-[9.5px] font-semibold text-cyan-100 hover:bg-cyan-500/25 disabled:opacity-40"
                        title={tx(
                            'Estime localement une carte de profondeur 3D et anime le relief en boucle parfaite',
                            'Locally estimate a 3D depth map and animate seamless relief parallax',
                        )}
                    >
                        {busy ? '…' : hasMap ? tx('↻ Recalculer', '↻ Re-scan') : tx('Activer 3D', 'Enable 3D')}
                    </button>
                </div>
            </div>

            {enabled && hasMap && (
                <div className="space-y-1.5 pt-0.5 text-[10px]">
                    <label className="block space-y-0.5">
                        <div className="flex justify-between text-white/65">
                            <span>{tx('Profondeur / Relief 3D', '3D Relief Strength')}</span>
                            <span className="font-mono text-white/85">{Math.round((layer.depthParallaxStrength ?? 0.045) * 1000)}</span>
                        </div>
                        <input
                            type="range"
                            min={0.005}
                            max={0.12}
                            step={0.002}
                            value={layer.depthParallaxStrength ?? 0.045}
                            onChange={(e) => onPatchLayer({ depthParallaxStrength: Number(e.target.value) })}
                            className="w-full accent-cyan-400"
                        />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                        <label className="block space-y-0.5">
                            <div className="flex justify-between text-white/65">
                                <span>{tx('Oscillation boucle', 'Loop Sway')}</span>
                                <span className="font-mono text-white/85">{Math.round((layer.depthAutoSway ?? 0.65) * 100)}%</span>
                            </div>
                            <input
                                type="range"
                                min={0}
                                max={1.5}
                                step={0.05}
                                value={layer.depthAutoSway ?? 0.65}
                                onChange={(e) => onPatchLayer({ depthAutoSway: Number(e.target.value) })}
                                className="w-full accent-cyan-400"
                            />
                        </label>
                        <label className="block space-y-0.5">
                            <div className="flex justify-between text-white/65">
                                <span>{tx('Plan focal', 'Focus Plane')}</span>
                                <span className="font-mono text-white/85">{Math.round((layer.depthFocusPlane ?? 0.45) * 100)}%</span>
                            </div>
                            <input
                                type="range"
                                min={0}
                                max={1}
                                step={0.02}
                                value={layer.depthFocusPlane ?? 0.45}
                                onChange={(e) => onPatchLayer({ depthFocusPlane: Number(e.target.value) })}
                                className="w-full accent-cyan-400"
                            />
                        </label>
                    </div>
                    <label className="flex items-center justify-between gap-2 text-white/65">
                        <span>{tx('Impulsion audio', 'Audio Pulse')}</span>
                        <select
                            value={layer.depthAudioBand || 'off'}
                            onChange={(e) => onPatchLayer({ depthAudioBand: e.target.value })}
                            className="rounded border border-white/15 bg-black/60 px-1.5 py-0.5 text-[10px] text-white"
                        >
                            <option value="off">{tx('Off', 'Off')}</option>
                            <option value="sub">Sub (20–60 Hz)</option>
                            <option value="bass">Bass (60–250 Hz)</option>
                            <option value="mids">Mids</option>
                            <option value="rms">RMS Master</option>
                        </select>
                    </label>
                </div>
            )}
        </div>
    );
}

// -----------------------------------------------------------------------------
// 2. Color Match depuis image de référence → Générateur de LUT 3D .cube
// -----------------------------------------------------------------------------
export function ColorMatchLutControls({ fx, engineRef, onApplyLut }) {
    const { tx } = useI18n();
    const fileRef = useRef(null);
    const [busy, setBusy] = useState(false);
    const [lastCubeText, setLastCubeText] = useState('');

    if (!fx || fx.type !== 'colorWheels') return null;

    const handlePickFile = async (file) => {
        if (!file) return;
        setBusy(true);
        try {
            const targetStats = await computeLabStatsFromImageFile(file);
            if (!targetStats) return;
            const scopeSample = engineRef?.current?.sampleScopePixels?.(96, 54);
            const sourceStats = scopeSample?.data
                ? computeLabStatsFromPixels(scopeSample.data, 1)
                : { meanL: 48, meanA: 0, meanB: 0, stdL: 22, stdA: 12, stdB: 12 };
            const matchName = `Match · ${file.name.replace(/\.[^.]+$/, '')}`;
            const generated = generateColorMatchCubeLut(sourceStats, targetStats, {
                size: 17,
                strength: 1.0,
                name: matchName,
            });
            setLastCubeText(generated.cubeText);
            onApplyLut?.({
                name: generated.name,
                size: generated.size,
                dataB64: generated.dataB64,
            });
        } finally {
            setBusy(false);
        }
    };

    const handleDownloadCube = () => {
        if (!lastCubeText) return;
        const blob = new Blob([lastCubeText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(fx.lutData?.name || 'kaona-color-match').replace(/[^a-zA-Z0-9_-]+/g, '_')}.cube`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    };

    return (
        <div
            className="mt-1.5 rounded-lg border border-amber-400/25 bg-amber-950/15 p-2 space-y-1.5"
            onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
            onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const f = e.dataTransfer?.files?.[0];
                if (f && f.type.startsWith('image/')) handlePickFile(f);
            }}
        >
            <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handlePickFile(f);
                }}
            />
            <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200">
                    <StudioIcon glyph="🎨" className="mr-1" />{tx('Color Match (Image → LUT .cube)', 'Color Match (Reference → .cube LUT)')}
                </span>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => fileRef.current?.click()}
                        className="rounded border border-amber-400/45 bg-amber-500/20 px-2 py-0.5 text-[9.5px] font-semibold text-amber-100 hover:bg-amber-500/30 disabled:opacity-45"
                    >
                        {busy ? '…' : tx('Image réf…', 'Ref Image…')}
                    </button>
                    {lastCubeText && (
                        <button
                            type="button"
                            onClick={handleDownloadCube}
                            className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[9.5px] text-white/85 hover:text-white"
                            title={tx('Télécharger la LUT générée en .cube', 'Download generated .cube LUT')}
                        >
                            ⬇ .cube
                        </button>
                    )}
                </div>
            </div>
            <p className="text-[9.5px] text-white/50">
                {tx(
                    'Glisse une image de référence ici : copie automatiquement ses teintes, contrastes et ombres en LUT 3D.',
                    'Drop a reference image here to transfer its colors & contrast into a 3D LUT.',
                )}
            </p>
        </div>
    );
}

// -----------------------------------------------------------------------------
// 3. Explorateur de Variations « Mutate / Dice 🎲 » (Planche de 6 pistes)
// -----------------------------------------------------------------------------
export function VariationsExplorerModal({
    open,
    onClose,
    project,
    timeShown,
    sourcesMap,
    onApplyEffects,
}) {
    const { tx } = useI18n();
    const [seed, setSeed] = useState(1);
    const [thumbs, setThumbs] = useState({});

    const variations = useMemo(
        () => (open ? generateEffectVariations(project?.effects || [], seed) : []),
        [open, project?.effects, seed],
    );

    useEffect(() => {
        if (!open || variations.length === 0) return undefined;
        let cancelled = false;
        const timer = setTimeout(() => {
            if (cancelled || typeof document === 'undefined') return;
            try {
                const offCanvas = document.createElement('canvas');
                offCanvas.width = 240;
                offCanvas.height = 135;
                const miniEngine = createEngine(offCanvas, { halfFloat: false });
                if (!miniEngine) return;
                const nextThumbs = {};
                const srcMap = sourcesMap || new Map();
                for (const v of variations) {
                    const variantProj = { ...project, effects: v.effects };
                    miniEngine.render(variantProj, timeShown || 0, srcMap, {});
                    nextThumbs[v.id] = offCanvas.toDataURL('image/jpeg', 0.84);
                }
                if (!cancelled) setThumbs(nextThumbs);
            } catch {
                // Ignore preview errors on headless/restricted GPUs
            }
        }, 40);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [open, variations, project, timeShown, sourcesMap]);

    if (!open) return null;

    return (
        <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[115] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
            onClick={onClose}
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-3xl rounded-2xl border border-white/15 bg-(--k-surface)/98 p-4 text-white shadow-2xl space-y-3"
            >
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                    <div>
                        <h3 className="text-sm font-bold text-white flex items-center gap-2">
                            <span><StudioIcon glyph="🎲" /></span>
                            <span>{tx('Explorateur de Variations Créatives', 'Creative Variations Explorer')}</span>
                        </h3>
                        <p className="text-[11px] text-white/55">
                            {tx(
                                '6 directions artistiques générées en direct autour de ta pile d’effets (1 clic pour appliquer, Ctrl+Z garanti).',
                                '6 live artistic directions mutated from your current FX stack (1-click apply, Ctrl+Z undoable).',
                            )}
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setSeed((s) => s + 1)}
                            className="rounded-lg border border-(--k-accent)/45 bg-(--k-accent)/15 px-3 py-1 text-xs font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/28"
                        >
                            <StudioIcon glyph="🎲" className="mr-1" />{tx('Relancer', 'Re-roll')}
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-white/60 hover:bg-white/10 hover:text-white"
                        >
                            ✕
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {variations.map((v) => (
                        <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                                onApplyEffects?.(v.effects);
                                onClose?.();
                            }}
                            className="group flex flex-col overflow-hidden rounded-xl border border-white/12 bg-black/50 text-left transition hover:border-(--k-accent) hover:shadow-[0_0_20px_rgba(189,171,232,0.22)]"
                        >
                            <div className="relative aspect-video w-full bg-(--k-surface)">
                                {thumbs[v.id] ? (
                                    <img src={thumbs[v.id]} alt={tx(v.titleFr, v.titleEn)} className="h-full w-full object-cover" />
                                ) : (
                                    <div className="flex h-full items-center justify-center text-[11px] text-white/35">
                                        {tx('Rendu…', 'Rendering…')}
                                    </div>
                                )}
                                <span className="absolute left-2 top-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                    <StudioIcon glyph={v.badge} />
                                </span>
                            </div>
                            <div className="flex items-center justify-between px-2.5 py-2">
                                <span className="text-[11.5px] font-semibold text-white/90 group-hover:text-white">
                                    {tx(v.titleFr, v.titleEn)}
                                </span>
                                <span className="text-[10px] text-white/45">{v.effects.length} FX</span>
                            </div>
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
}

// -----------------------------------------------------------------------------
// 4. Extraction de Palette Automatique (« Harmoniser le Projet »)
// -----------------------------------------------------------------------------
export function PaletteHarmonyPopover({
    open,
    onClose,
    engineRef,
    onApplyPalette,
}) {
    const { tx } = useI18n();
    const [palette, setPalette] = useState(null);

    const extractNow = () => {
        const sample = engineRef?.current?.sampleScopePixels?.(96, 54);
        if (sample?.data) {
            setPalette(extractHarmonicPaletteFromPixels(sample.data, sample.width, sample.height));
        } else {
            setPalette(extractHarmonicPaletteFromPixels(null, 0, 0));
        }
    };

    useEffect(() => {
        if (open) extractNow();
    }, [open]);

    if (!open) return null;

    const swatches = palette ? [
        { role: tx('Principale', 'Primary'), hex: palette.primary },
        { role: tx('Accent', 'Accent'), hex: palette.accent },
        { role: tx('Sombre', 'Dark'), hex: palette.dark },
        { role: tx('Lumière', 'Light'), hex: palette.highlight },
        { role: tx('Complém.', 'Complem.'), hex: palette.complement },
    ] : [];

    return (
        <div className="absolute right-3 top-14 z-30 w-80 rounded-xl border border-white/15 bg-(--k-surface)/98 p-3 text-xs text-white shadow-2xl backdrop-blur-xl space-y-2.5">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <div>
                    <div className="text-[11.5px] font-bold text-(--k-accent-soft)">
                        <StudioIcon glyph="🎨" className="mr-1" />{tx('Palette Harmonique Extraite', 'Extracted Harmonic Palette')}
                    </div>
                    <div className="text-[9.5px] text-white/50">
                        {tx('5 couleurs dominantes du visuel actif', '5 dominant colors from current frame')}
                    </div>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={extractNow}
                        className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] text-white/75 hover:text-white"
                        title={tx('Ré-analyser l’image actuelle', 'Re-sample current frame')}
                    >
                        ↻
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded px-1.5 py-0.5 text-white/50 hover:bg-white/10 hover:text-white"
                    >
                        ✕
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
                {swatches.map((sw) => (
                    <button
                        key={sw.role}
                        type="button"
                        onClick={() => navigator.clipboard?.writeText(sw.hex).catch(() => {})}
                        title={`${sw.role}: ${sw.hex} (${tx('Cliquer pour copier', 'Click to copy')})`}
                        className="flex flex-col items-center gap-1 rounded-lg border border-white/10 bg-black/40 p-1 hover:border-white/35"
                    >
                        <span className="h-7 w-full rounded-md border border-white/15" style={{ backgroundColor: sw.hex }} />
                        <span className="text-[8.5px] text-white/60 truncate max-w-full">{sw.role}</span>
                        <span className="font-mono text-[8px] text-white/80">{sw.hex}</span>
                    </button>
                ))}
            </div>

            {palette && (
                <div className="space-y-1.5 pt-1">
                    <button
                        type="button"
                        onClick={() => {
                            onApplyPalette?.(palette, 'all');
                            onClose?.();
                        }}
                        className="w-full rounded-lg bg-(--k-accent) py-1.5 text-[11px] font-bold text-(--k-surface) hover:bg-white"
                    >
                        <StudioIcon glyph="✨" className="mr-1" />{tx('Harmoniser tout le projet', 'Harmonize Entire Project')}
                    </button>
                    <div className="grid grid-cols-3 gap-1">
                        <button
                            type="button"
                            onClick={() => onApplyPalette?.(palette, 'visualizer')}
                            className="rounded border border-white/15 bg-white/5 py-1 text-[9.5px] text-white/80 hover:border-(--k-accent)/60 hover:text-white"
                        >
                            <StudioIcon glyph="📊" className="mr-1" />Visualizer
                        </button>
                        <button
                            type="button"
                            onClick={() => onApplyPalette?.(palette, 'generators')}
                            className="rounded border border-white/15 bg-white/5 py-1 text-[9.5px] text-white/80 hover:border-(--k-accent)/60 hover:text-white"
                        >
                            <StudioIcon glyph="✨" className="mr-1" />{tx('Fonds / Part.', 'BG / Particles')}
                        </button>
                        <button
                            type="button"
                            onClick={() => onApplyPalette?.(palette, 'lyrics')}
                            className="rounded border border-white/15 bg-white/5 py-1 text-[9.5px] text-white/80 hover:border-(--k-accent)/60 hover:text-white"
                        >
                            <StudioIcon glyph="💬" className="mr-1" />{tx('Paroles', 'Lyrics')}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}

export { applyPaletteToProject };
