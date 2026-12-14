import React, { useRef, useState } from 'react';
import { t, trLabel, useI18n } from './i18n';
import { GENERATOR_GRADIENT_PRESETS } from './timeline';
import {
    LOOP_FORGER_PRESETS,
    applyForgedLoopToProject,
    forgeSeamlessLoop,
} from './loopFinder';
import {
    AI_CUTOUT_MODES,
    captureCleanPlateSignature,
    normalizeAiCutout,
} from './aiSegmentation';
import {
    deleteRotoKeyframeAt,
    evaluateRotoVerticesAtTime,
    normalizeRotoMask,
    sampleRotoSplinePoints,
    upsertRotoKeyframe,
} from './rotoMaskEngine';
import {
    HANDHELD_SHAKE_PRESETS,
    analyzeVideoLayerMotionTrack,
    applyHandheldPreset,
    normalizeHandheldShake,
    normalizeStabilizeConfig,
} from './motionTracker';
import {
    MODEL3D_MATERIALS,
    MODEL3D_PRIMITIVES,
} from './model3dEngine';
import {
    AUTO_CUT_DIVISIONS,
    AUTO_CUT_TRANSITION_MODES,
    applyBeatAutoCut,
    extractBeatGrid,
} from './autoCutEngine';
import { StudioIcon } from './StudioIcon.js';

const fmtSecShort = (s) => `${Number(s || 0).toFixed(2)}s`;

// ============================================================================
// 1. 1-Click Duotone & Mesh Gradient Palette Swatch Strip
// ============================================================================

export function GradientPalettePresetsStrip({ colors = [], onApplyColors }) {
    const { lang } = useI18n();
    const tx = (fr, en) => (lang === 'fr' ? fr : en);

    return (
        <div className="my-1.5 rounded border border-white/10 bg-black/30 p-1.5">
            <div className="mb-1 flex items-center justify-between">
                <span className="text-[9.5px] font-semibold uppercase tracking-wider text-white/60">
                    <StudioIcon glyph="🎨" className="mr-1" />{tx('Palettes Duotone & Mesh (1 clic)', '1-Click Duotone & Mesh Palettes')}
                </span>
            </div>
            <div className="grid grid-cols-2 gap-1">
                {GENERATOR_GRADIENT_PRESETS.map((preset) => {
                    const [c0, c1, c2] = preset.colors;
                    const isCurrent = colors[0]?.toLowerCase() === c0.toLowerCase()
                        && colors[1]?.toLowerCase() === c1.toLowerCase();
                    return (
                        <button
                            key={preset.id}
                            type="button"
                            onClick={() => onApplyColors([...preset.colors])}
                            title={trLabel(preset.label)}
                            className={`flex items-center gap-1.5 rounded border px-1.5 py-1 text-left text-[10px] transition-colors ${
                                isCurrent
                                    ? 'border-(--k-accent) bg-(--k-accent)/20 text-white'
                                    : 'border-white/10 bg-white/[0.03] text-white/75 hover:border-white/30 hover:text-white'
                            }`}
                        >
                            <span
                                className="h-3.5 w-6 shrink-0 rounded-sm border border-white/20 shadow-inner"
                                style={{ background: `linear-gradient(125deg, ${c0} 0%, ${c1} 52%, ${c2} 100%)` }}
                            />
                            <span className="truncate">{trLabel(preset.label)}</span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

// ============================================================================
// 2. Seamless Loop Forger (Forgeur de Boucles Parfaites · Spécial Spotify Canvas)
// ============================================================================

export function SeamlessLoopForgerPanel({
    layer,
    videoFile,
    videoDuration = 0,
    projectLoop = 12,
    outputFormat = 'hd',
    SliderComponent,
    ChoiceComponent,
    onPatchLayer,
    onApplyForgedProject,
    onSetSpotifyCanvasFormat,
}) {
    const { lang } = useI18n();
    const tx = (fr, en) => (lang === 'fr' ? fr : en);

    // Déplié par défaut : on comprend la section sans avoir à l'ouvrir.
    const [open, setOpen] = useState(true);
    const [presetId, setPresetId] = useState('spotifyCanvas');
    const [fadeOverride, setFadeOverride] = useState(0); // 0 = preset auto
    const [enableOpticalFlow, setEnableOpticalFlow] = useState(true);
    const [syncProjectLoop, setSyncProjectLoop] = useState(true);
    const [switchTo916, setSwitchTo916] = useState(false);
    const [scanning, setScanning] = useState(false);
    const [progress, setProgress] = useState(0);
    const [result, setResult] = useState(null);
    const [errorMsg, setErrorMsg] = useState('');
    const abortRef = useRef(null);

    const activePreset = LOOP_FORGER_PRESETS.find((p) => p.id === presetId) || LOOP_FORGER_PRESETS[0];

    const runForgeScan = async () => {
        if (!videoFile || scanning) return;
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        setScanning(true);
        setProgress(0);
        setErrorMsg('');
        try {
            const forged = await forgeSeamlessLoop(videoFile, {
                presetId,
                fadeSec: fadeOverride > 0.05 ? fadeOverride : undefined,
                signal: ctrl.signal,
                onProgress: (p) => setProgress(p),
            });
            setResult(forged);
            if (forged?.best) {
                onApplyForgedProject((proj) => applyForgedLoopToProject(proj, layer.id, forged.best, {
                    enableOpticalFlow,
                    syncProjectLoop,
                }));
                if (switchTo916 && onSetSpotifyCanvasFormat) {
                    onSetSpotifyCanvasFormat();
                }
            } else {
                setErrorMsg(tx(
                    'Vidéo trop courte pour ce format de boucle : essayez « Courte Hypnotique (2–5 s) » ou « Libre ».',
                    'Clip is too short for this loop preset: try "Short Hypnotic (2–5 s)" or "Free".',
                ));
            }
        } catch (err) {
            if (err?.name !== 'AbortError') {
                setErrorMsg(err?.message || tx('Analyse interrompue.', 'Scan failed.'));
            }
        } finally {
            setScanning(false);
            abortRef.current = null;
        }
    };

    const applyCandidate = (cand) => {
        if (!cand) return;
        onApplyForgedProject((proj) => applyForgedLoopToProject(proj, layer.id, cand, {
            enableOpticalFlow,
            syncProjectLoop,
        }));
        if (switchTo916 && onSetSpotifyCanvasFormat) {
            onSetSpotifyCanvasFormat();
        }
    };

    return (
        <div className="my-1.5 rounded-md border border-emerald-400/30 bg-[#0d1c1a]/65 p-2">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="flex w-full items-center justify-between text-left"
            >
                <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                    <span><StudioIcon glyph="♾" /></span>
                    <span>{tx('Forgeur de Boucles Parfaites · Spotify Canvas', 'Seamless Loop Forger · Spotify Canvas')}</span>
                </span>
                <span className="text-[10px] text-emerald-200/75">
                    {layer.loopMorph && layer.mode === 'crossfade' ? 'Morph Actif ' : ''}
                    {open ? '▾' : '▸'}
                </span>
            </button>

            {layer.mode === 'crossfade' && !open && (
                <label className="mt-1 flex items-center gap-2 text-[10px] text-emerald-100/80">
                    <input
                        type="checkbox"
                        className="accent-emerald-400"
                        checked={Boolean(layer.loopMorph)}
                        onChange={(e) => onPatchLayer({ loopMorph: e.target.checked })}
                    />
                    <span><StudioIcon glyph="🌊" className="mr-1" />{tx('Morphing Optical Flow GPU au point de boucle', 'GPU Optical Flow Seam Morphing')}</span>
                </label>
            )}

            {open && (
                <div className="mt-2 space-y-1.5 border-t border-emerald-400/15 pt-2">
                    <p className="text-[10px] leading-snug text-white/60">
                        {tx(
                            'Analyse les couleurs ET la vitesse du mouvement image par image pour trouver le couple [Début → Fin] le plus invisible, puis soude la jointure en Optical Flow GPU.',
                            'Scans frame RGB + motion velocity to find the most invisible [In → Out] loop pair, then welds the seam with GPU Optical Flow.',
                        )}
                    </p>

                    <ChoiceComponent
                        label={tx('Cible de boucle', 'Loop Target')}
                        value={presetId}
                        options={LOOP_FORGER_PRESETS.map((p) => ({ value: p.id, label: trLabel(p.label) }))}
                        onChange={(v) => setPresetId(v)}
                    />

                    <SliderComponent
                        label={tx('Fondu de soudure (0 = Auto)', 'Seam Weld Fade (0 = Auto)')}
                        value={fadeOverride}
                        min={0}
                        max={2.5}
                        step={0.05}
                        defaultValue={0}
                        format={(v) => (v <= 0.04 ? `Auto (${activePreset.defaultFade}s)` : `${v.toFixed(2)} s`)}
                        onChange={(v) => setFadeOverride(v)}
                    />

                    <label className="flex items-center gap-2 text-[10.5px] text-white/80">
                        <input
                            type="checkbox"
                            className="accent-emerald-400"
                            checked={enableOpticalFlow}
                            onChange={(e) => {
                                const on = e.target.checked;
                                setEnableOpticalFlow(on);
                                if (layer.mode === 'crossfade') onPatchLayer({ loopMorph: on });
                            }}
                        />
                        <span><StudioIcon glyph="🌊" className="mr-1" />{tx('Soudure Optical Flow GPU (zéro fantôme)', 'GPU Optical Flow Seam Weld (ghost-free)')}</span>
                    </label>

                    <label className="flex items-center gap-2 text-[10.5px] text-white/80">
                        <input
                            type="checkbox"
                            className="accent-emerald-400"
                            checked={syncProjectLoop}
                            onChange={(e) => setSyncProjectLoop(e.target.checked)}
                        />
                        <span><StudioIcon glyph="⏱" className="mr-1" />{tx(`Caler la boucle globale du projet (actuelle : ${fmtSecShort(projectLoop)})`, `Sync project loop duration (current: ${fmtSecShort(projectLoop)})`)}</span>
                    </label>

                    {presetId === 'spotifyCanvas' && outputFormat !== 'vert1080' && outputFormat !== 'vert' && (
                        <label className="flex items-center gap-2 text-[10.5px] text-emerald-200/90">
                            <input
                                type="checkbox"
                                className="accent-emerald-400"
                                checked={switchTo916}
                                onChange={(e) => setSwitchTo916(e.target.checked)}
                            />
                            <span><StudioIcon glyph="📱" className="mr-1" />{tx('Passer le format en Vertical 9:16 (Spotify Canvas HD)', 'Switch output to 9:16 Vertical (Spotify Canvas HD)')}</span>
                        </label>
                    )}

                    <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                            type="button"
                            disabled={!videoFile || scanning || videoDuration < 1.2}
                            onClick={runForgeScan}
                            className="flex-1 rounded-md border border-emerald-300/60 bg-emerald-400/20 px-2.5 py-1 text-[11px] font-bold text-emerald-100 hover:bg-emerald-400/35 disabled:opacity-40"
                        >
                            {scanning
                                ? `${tx('Scan image & mouvement…', 'Scanning RGB & motion…')} ${Math.round(progress * 100)} %`
                                : `${tx('Forger une Boucle Sans Coupure', 'Forge Seamless Loop')}`}
                        </button>
                        {scanning && (
                            <button
                                type="button"
                                onClick={() => abortRef.current?.abort()}
                                className="rounded-md border border-white/20 bg-white/10 px-2 py-1 text-[10.5px] text-white/80 hover:text-white"
                            >
                                {tx('Stop', 'Stop')}
                            </button>
                        )}
                    </div>

                    {scanning && (
                        <div className="h-1.5 w-full overflow-hidden rounded bg-white/10">
                            <div
                                className="h-full bg-emerald-400 transition-all"
                                style={{ width: `${Math.round(progress * 100)}%` }}
                            />
                        </div>
                    )}

                    {errorMsg && (
                        <p className="text-[10px] text-amber-300">{errorMsg}</p>
                    )}

                    {result?.candidates?.length > 0 && (
                        <div className="space-y-1 pt-1">
                            <p className="text-[9.5px] font-semibold uppercase tracking-wider text-emerald-200/80">
                                {tx('Meilleurs points de boucle trouvés (cliquer pour tester) :', 'Best seamless loop candidates (click to apply):')}
                            </p>
                            {result.candidates.map((cand, idx) => {
                                const isSelected = Math.abs((layer.in ?? -1) - cand.inP) < 0.05
                                    && Math.abs((layer.out ?? -1) - cand.outP) < 0.05;
                                const badgeCls = cand.matchPct >= 88
                                    ? 'bg-emerald-400/25 text-emerald-200 border-emerald-400/40'
                                    : cand.matchPct >= 74
                                        ? 'bg-sky-400/20 text-sky-200 border-sky-400/40'
                                        : 'bg-amber-400/20 text-amber-200 border-amber-400/40';
                                return (
                                    <button
                                        key={`${cand.inP}-${cand.outP}-${idx}`}
                                        type="button"
                                        onClick={() => applyCandidate(cand)}
                                        className={`flex w-full items-center justify-between gap-1.5 rounded border px-2 py-1 text-left text-[10.5px] transition-colors ${
                                            isSelected
                                                ? 'border-emerald-300 bg-emerald-400/20 text-white'
                                                : 'border-white/10 bg-black/35 text-white/80 hover:border-emerald-300/50 hover:text-white'
                                        }`}
                                    >
                                        <span className="tabular-nums">
                                            <strong className="text-emerald-200">#{idx + 1}</strong>{' '}
                                            {fmtSecShort(cand.inP)} → {fmtSecShort(cand.outP)}{' '}
                                            <span className="text-white/50">({tx('boucle', 'loop')} {fmtSecShort(cand.loopDuration)})</span>
                                        </span>
                                        <span className={`shrink-0 rounded border px-1.5 py-0.2 text-[9.5px] font-bold tabular-nums ${badgeCls}`}>
                                            {cand.matchPct} %
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// ============================================================================
// 3. AI Subject Cutout (No Green Screen) & Interactive Pen Roto-Mask Inspector
// ============================================================================

export function LayerMatteAndRotoPanel({
    layer,
    sourceEl = null,
    timeShown = 0,
    rotoEditing = false,
    onToggleRotoEditing,
    SliderComponent,
    ChoiceComponent,
    onPatchLayer,
    onCreateSubjectBehindText,
    onSeek,
}) {
    const { lang } = useI18n();
    const tx = (fr, en) => (lang === 'fr' ? fr : en);

    const aiCfg = normalizeAiCutout(layer.aiCutout);
    const rotoCfg = normalizeRotoMask(layer.rotoMask);
    const [expanded, setExpanded] = useState(true); // déplié par défaut

    const patchAi = (patch) => {
        onPatchLayer({ aiCutout: normalizeAiCutout({ ...aiCfg, ...patch }) });
    };

    const patchRoto = (patch) => {
        onPatchLayer({ rotoMask: normalizeRotoMask({ ...rotoCfg, ...patch }) });
    };

    const handleCaptureCleanPlate = () => {
        if (!sourceEl) return;
        const sig = captureCleanPlateSignature(sourceEl);
        if (sig) {
            patchAi({ enabled: true, mode: 'cleanPlate', cleanPlateSig: sig });
        }
    };

    const activeVerts = evaluateRotoVerticesAtTime(rotoCfg, timeShown);

    return (
        <div className="mt-1.5 rounded-md border border-fuchsia-400/25 bg-(--k-surface-2)/70 p-2">
            <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="flex w-full items-center justify-between text-left"
            >
                <span className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-200">
                    <StudioIcon glyph="✂" className="mr-1" />{t('aiCutout.title')} & Roto
                </span>
                <span className="text-[10px] text-fuchsia-200/75">
                    {(aiCfg.enabled || rotoCfg.enabled) ? '● ON ' : ''}
                    {expanded ? '▾' : '▸'}
                </span>
            </button>

            {expanded && (
                <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
                    {/* --- A. AI Subject Cutout Without Green Screen --- */}
                    <div className="rounded border border-white/10 bg-black/30 p-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 text-[10.5px] font-semibold text-white/90">
                                <input
                                    type="checkbox"
                                    className="accent-fuchsia-400"
                                    checked={aiCfg.enabled}
                                    onChange={(e) => patchAi({ enabled: e.target.checked })}
                                />
                                <span><StudioIcon glyph="🧠" className="mr-1" />{t('aiCutout.title')}</span>
                            </label>
                        </div>

                        {onCreateSubjectBehindText && (layer.kind === 'video' || layer.kind === 'image') && (
                            <button
                                type="button"
                                onClick={onCreateSubjectBehindText}
                                className="mt-1.5 w-full rounded border border-fuchsia-400/50 bg-fuchsia-500/20 px-2 py-1 text-[10.5px] font-bold text-fuchsia-100 hover:bg-fuchsia-500/35"
                                title={tx(
                                    'Duplique ce média au premier plan avec Détourage IA et insère un grand Titre derrière le sujet',
                                    'Duplicates this clip in foreground with AI Cutout and places a bold Title right behind your subject',
                                )}
                            >
                                {t('aiCutout.subjectBehindText')}
                            </button>
                        )}

                        {aiCfg.enabled && (
                            <div className="mt-1.5 space-y-1">
                                <ChoiceComponent
                                    label={tx('Mode d’isolation', 'Isolation Mode')}
                                    value={aiCfg.mode}
                                    options={AI_CUTOUT_MODES.map((m) => ({ value: m.id, label: trLabel(m.label) }))}
                                    onChange={(v) => patchAi({ mode: v })}
                                />
                                <div className="flex flex-wrap items-center gap-1 py-0.5">
                                    <button
                                        type="button"
                                        disabled={!sourceEl}
                                        onClick={handleCaptureCleanPlate}
                                        className="rounded border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] text-white/85 hover:border-fuchsia-300 hover:text-white disabled:opacity-40"
                                    >
                                        <StudioIcon glyph="📸" className="mr-1" />{aiCfg.cleanPlateSig
                                            ? tx('Recapturer Fond Vide', 'Recapture Clean Plate')
                                            : tx('Capturer Fond Vide (Caméra Fixe)', 'Capture Clean Plate')}
                                    </button>
                                    {aiCfg.cleanPlateSig && (
                                        <button
                                            type="button"
                                            onClick={() => patchAi({ cleanPlateSig: null, mode: 'auto' })}
                                            className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-white/55 hover:text-white"
                                        >
                                            ✕
                                        </button>
                                    )}
                                </div>
                                <SliderComponent
                                    label={tx('Seuil Sujet / Fond', 'Subject Threshold')}
                                    value={aiCfg.threshold}
                                    min={0.08}
                                    max={0.92}
                                    step={0.01}
                                    defaultValue={0.46}
                                    onChange={(v) => patchAi({ threshold: v })}
                                />
                                <SliderComponent
                                    label={tx('Douceur de transition', 'Edge Softness')}
                                    value={aiCfg.softness}
                                    min={0.02}
                                    max={0.55}
                                    step={0.01}
                                    defaultValue={0.22}
                                    onChange={(v) => patchAi({ softness: v })}
                                />
                                <SliderComponent
                                    label={tx('Contour progressif (Feather)', 'Matte Feather')}
                                    value={aiCfg.feather}
                                    min={0}
                                    max={0.45}
                                    step={0.01}
                                    defaultValue={0.16}
                                    onChange={(v) => patchAi({ feather: v })}
                                />
                                <SliderComponent
                                    label={tx('Éroder / Dilater (Choke)', 'Choke / Expand')}
                                    value={aiCfg.choke}
                                    min={-0.35}
                                    max={0.35}
                                    step={0.01}
                                    defaultValue={0}
                                    onChange={(v) => patchAi({ choke: v })}
                                />
                                <SliderComponent
                                    label={tx('Accroche aux bords (Bilateral)', 'Edge Snap (Joint-Bilateral)')}
                                    value={aiCfg.edgeSnap}
                                    min={0}
                                    max={1}
                                    step={0.05}
                                    defaultValue={0.65}
                                    onChange={(v) => patchAi({ edgeSnap: v })}
                                />
                                <SliderComponent
                                    label={tx('Stabilité temporelle (Anti-flicker)', 'Temporal Anti-Flicker')}
                                    value={aiCfg.temporalSmooth}
                                    min={0}
                                    max={0.8}
                                    step={0.05}
                                    defaultValue={0.32}
                                    onChange={(v) => patchAi({ temporalSmooth: v })}
                                />
                                <SliderComponent
                                    label={tx('Conserver le fond atténué', 'Keep Dimmed Background')}
                                    value={aiCfg.bgDim}
                                    min={0}
                                    max={0.9}
                                    step={0.05}
                                    defaultValue={0}
                                    format={(v) => `${Math.round(v * 100)} %`}
                                    onChange={(v) => patchAi({ bgDim: v })}
                                />
                                <label className="flex items-center gap-2 text-[10.5px] text-white/75">
                                    <input
                                        type="checkbox"
                                        className="accent-fuchsia-400"
                                        checked={aiCfg.invert}
                                        onChange={(e) => patchAi({ invert: e.target.checked })}
                                    />
                                    <span>{tx('Inverser (isoler uniquement le décor)', 'Invert (keep background only)')}</span>
                                </label>
                            </div>
                        )}
                    </div>

                    {/* --- B. Interactive Pen Tool Rotoscoping --- */}
                    <div className="rounded border border-white/10 bg-black/30 p-1.5">
                        <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 text-[10.5px] font-semibold text-white/90">
                                <input
                                    type="checkbox"
                                    className="accent-cyan-400"
                                    checked={rotoCfg.enabled}
                                    onChange={(e) => patchRoto({ enabled: e.target.checked })}
                                />
                                <span>✒️ {t('roto.title')}</span>
                            </label>
                            <span className="text-[9.5px] text-white/50">
                                {activeVerts.length} pt{activeVerts.length > 1 ? 's' : ''}
                            </span>
                        </div>

                        <div className="mt-1.5 flex flex-wrap gap-1">
                            <button
                                type="button"
                                onClick={() => {
                                    if (!rotoEditing && !rotoCfg.enabled) {
                                        patchRoto({ enabled: true });
                                    }
                                    onToggleRotoEditing(!rotoEditing);
                                }}
                                className={`flex-1 rounded border px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                                    rotoEditing
                                        ? 'border-cyan-300 bg-cyan-400/25 text-cyan-100'
                                        : 'border-white/20 bg-white/5 text-white/85 hover:border-cyan-300/60 hover:text-white'
                                }`}
                            >
                                {rotoEditing
                                    ? `✓ ${tx('Tracé Plume actif sur le canevas', 'Pen Tool active on stage')}`
                                    : t('roto.editBtn')}
                            </button>
                            {activeVerts.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => patchRoto({ vertices: [], keyframes: [], enabled: false })}
                                    className="rounded border border-white/15 px-2 py-1 text-[10px] text-white/65 hover:text-red-300"
                                    title={tx('Effacer tous les points du masque', 'Clear all mask vertices')}
                                >
                                    ✕
                                </button>
                            )}
                        </div>

                        {(rotoCfg.enabled || rotoEditing) && (
                            <div className="mt-1.5 space-y-1">
                                <p className="text-[9.5px] text-white/50">
                                    {tx(
                                        'Clic sur le canevas : ajouter un point · Glisser : ajuster · Alt+clic : supprimer un point.',
                                        'Click on stage: add vertex · Drag: move · Alt+click: delete vertex.',
                                    )}
                                </p>
                                {aiCfg.enabled && (
                                    <ChoiceComponent
                                        label={tx('Combinaison avec Détourage IA', 'Combine with AI Cutout')}
                                        value={rotoCfg.combineMode}
                                        options={[
                                            { value: 'intersect', label: tx('Intersection (Garbage Matte)', 'Intersect (Garbage Matte)') },
                                            { value: 'add', label: tx('Additionner (Forcer à garder)', 'Add (Force Keep)') },
                                            { value: 'subtract', label: tx('Soustraire (Effacer zone)', 'Subtract (Force Erase)') },
                                        ]}
                                        onChange={(v) => patchRoto({ combineMode: v })}
                                    />
                                )}
                                <SliderComponent
                                    label={tx('Contour progressif (Feather)', 'Mask Feather')}
                                    value={rotoCfg.feather}
                                    min={0}
                                    max={0.35}
                                    step={0.005}
                                    defaultValue={0.035}
                                    onChange={(v) => patchRoto({ feather: v })}
                                />
                                <SliderComponent
                                    label={tx('Dilater / Éroder', 'Expand / Choke')}
                                    value={rotoCfg.expand}
                                    min={-0.2}
                                    max={0.2}
                                    step={0.005}
                                    defaultValue={0}
                                    onChange={(v) => patchRoto({ expand: v })}
                                />
                                <div className="flex flex-wrap gap-3 pt-0.5 text-[10px] text-white/75">
                                    <label className="flex items-center gap-1.5">
                                        <input
                                            type="checkbox"
                                            className="accent-cyan-400"
                                            checked={rotoCfg.smooth}
                                            onChange={(e) => patchRoto({ smooth: e.target.checked })}
                                        />
                                        <span>{tx('Courbe lissée', 'Smooth Spline')}</span>
                                    </label>
                                    <label className="flex items-center gap-1.5">
                                        <input
                                            type="checkbox"
                                            className="accent-cyan-400"
                                            checked={rotoCfg.invert}
                                            onChange={(e) => patchRoto({ invert: e.target.checked })}
                                        />
                                        <span>{tx('Inverser masque', 'Invert Mask')}</span>
                                    </label>
                                </div>

                                {/* Keyframed Roto Shapes */}
                                <div className="mt-1 flex flex-wrap items-center gap-1 border-t border-white/10 pt-1">
                                    <button
                                        type="button"
                                        disabled={activeVerts.length < 3}
                                        onClick={() => onPatchLayer({ rotoMask: upsertRotoKeyframe(rotoCfg, timeShown, activeVerts) })}
                                        className="rounded border border-amber-300/45 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-400/25 disabled:opacity-40"
                                    >
                                        + ◆ {tx(`Clé Roto (${fmtSecShort(timeShown)})`, `Roto Key (${fmtSecShort(timeShown)})`)}
                                    </button>
                                    {rotoCfg.keyframes.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => onPatchLayer({ rotoMask: deleteRotoKeyframeAt(rotoCfg, timeShown) })}
                                            className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-white/65 hover:text-white"
                                        >
                                            − ◆
                                        </button>
                                    )}
                                    {rotoCfg.keyframes.map((kf, ki) => (
                                        <button
                                            key={`${kf.t}-${ki}`}
                                            type="button"
                                            onClick={() => onSeek?.(kf.t)}
                                            className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[9.5px] tabular-nums text-amber-200 hover:bg-amber-400/35"
                                        >
                                            ◆ {fmtSecShort(kf.t)}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

// ============================================================================
// 4. Interactive Stage Overlay for Pen Roto-Mask & Motion-Track Target Picker
// ============================================================================

export function RotoCanvasStageOverlay({
    stageRect,
    selectedLayer,
    timeShown = 0,
    rotoEditing = false,
    pickingTrackPoint = false,
    onUpdateRotoMask,
    onFinishRotoEditing,
    onPickTrackPoint,
}) {
    const { lang } = useI18n();
    const tx = (fr, en) => (lang === 'fr' ? fr : en);
    const svgRef = useRef(null);
    const [dragIdx, setDragIdx] = useState(null);

    if (!selectedLayer || !stageRect || stageRect.width < 32 || stageRect.height < 32) return null;
    if (!rotoEditing && !pickingTrackPoint) return null;

    const rotoCfg = normalizeRotoMask(selectedLayer.rotoMask);
    const verts = evaluateRotoVerticesAtTime(rotoCfg, timeShown);
    const sampled = verts.length >= 2
        ? sampleRotoSplinePoints(verts, rotoCfg.closed && verts.length >= 3, rotoCfg.smooth, rotoCfg.smoothTension, 12)
        : verts;

    const commitVertices = (nextVerts, extra = {}) => {
        if (rotoCfg.keyframes.length > 0) {
            onUpdateRotoMask(upsertRotoKeyframe({ ...rotoCfg, ...extra }, timeShown, nextVerts));
        } else {
            onUpdateRotoMask(normalizeRotoMask({
                ...rotoCfg,
                ...extra,
                enabled: true,
                vertices: nextVerts,
            }));
        }
    };

    const eventToUv = (e) => {
        const rect = svgRef.current?.getBoundingClientRect() || stageRect;
        const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
        return { x: Number(u.toFixed(4)), y: Number(v.toFixed(4)) };
    };

    const handleSvgPointerDown = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const uv = eventToUv(e);

        if (pickingTrackPoint) {
            onPickTrackPoint?.(uv.x, uv.y);
            return;
        }

        const next = [...verts, uv];
        commitVertices(next, { closed: next.length >= 3 ? rotoCfg.closed : false });
    };

    const handleSvgPointerMove = (e) => {
        if (dragIdx === null || !rotoEditing) return;
        const uv = eventToUv(e);
        const next = verts.map((pt, idx) => (idx === dragIdx ? uv : pt));
        commitVertices(next);
    };

    const handleSvgPointerUp = () => {
        if (dragIdx !== null) setDragIdx(null);
    };

    const polyPointsAttr = sampled
        .map((p) => `${(p.x * stageRect.width).toFixed(1)},${(p.y * stageRect.height).toFixed(1)}`)
        .join(' ');

    const trackAnchor = selectedLayer.motionTrack || { anchorX: 0.5, anchorY: 0.5 };

    return (
        <div
            style={{
                left: stageRect.left,
                top: stageRect.top,
                width: stageRect.width,
                height: stageRect.height,
            }}
            className="pointer-events-auto absolute z-30 select-none"
        >
            <div className="pointer-events-auto absolute left-1/2 top-2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-cyan-300/50 bg-(--k-surface)/90 px-3 py-1 text-[11px] text-cyan-100 shadow-xl">
                {pickingTrackPoint ? (
                    <>
                        <span><StudioIcon glyph="🎯" className="mr-1" />{tx('Cliquez sur le détail à suivre dans l’image', 'Click the feature point to track on stage')}</span>
                        <button
                            type="button"
                            onClick={() => onPickTrackPoint?.(null, null)}
                            className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-white/25"
                        >
                            {tx('Annuler', 'Cancel')}
                        </button>
                    </>
                ) : (
                    <>
                        <span>✒️ {tx(`Plume Roto (${verts.length} pts)`, `Pen Roto (${verts.length} pts)`)}</span>
                        <button
                            type="button"
                            onClick={onFinishRotoEditing}
                            className="rounded-full bg-cyan-400/30 px-2.5 py-0.5 text-[10px] font-bold text-white hover:bg-cyan-400/50"
                        >
                            ✓ {tx('Terminer', 'Done')}
                        </button>
                    </>
                )}
            </div>

            <svg
                ref={svgRef}
                width={stageRect.width}
                height={stageRect.height}
                onPointerDown={handleSvgPointerDown}
                onPointerMove={handleSvgPointerMove}
                onPointerUp={handleSvgPointerUp}
                onPointerCancel={handleSvgPointerUp}
                className={`block h-full w-full ${pickingTrackPoint ? 'cursor-crosshair' : 'cursor-cell'}`}
            >
                {rotoEditing && sampled.length >= 2 && (
                    rotoCfg.closed && verts.length >= 3 ? (
                        <polygon
                            points={polyPointsAttr}
                            fill="rgba(34, 211, 238, 0.16)"
                            stroke="#22d3ee"
                            strokeWidth="2"
                            strokeDasharray="5 3"
                        />
                    ) : (
                        <polyline
                            points={polyPointsAttr}
                            fill="none"
                            stroke="#22d3ee"
                            strokeWidth="2"
                            strokeDasharray="5 3"
                        />
                    )
                )}

                {rotoEditing && verts.map((pt, idx) => {
                    const cx = pt.x * stageRect.width;
                    const cy = pt.y * stageRect.height;
                    const isFirst = idx === 0;
                    return (
                        <circle
                            key={idx}
                            cx={cx}
                            cy={cy}
                            r={isFirst ? 6.5 : 5}
                            fill={isFirst ? '#f472b6' : '#ffffff'}
                            stroke="#0e7490"
                            strokeWidth="2"
                            className="cursor-grab active:cursor-grabbing"
                            onPointerDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (e.altKey || e.button === 2) {
                                    const next = verts.filter((_, i) => i !== idx);
                                    commitVertices(next);
                                    return;
                                }
                                if (isFirst && verts.length >= 3 && !rotoCfg.closed) {
                                    commitVertices(verts, { closed: true });
                                    return;
                                }
                                setDragIdx(idx);
                            }}
                        />
                    );
                })}

                {pickingTrackPoint && (
                    <g transform={`translate(${trackAnchor.anchorX * stageRect.width}, ${trackAnchor.anchorY * stageRect.height})`}>
                        <circle r="12" fill="none" stroke="#facc15" strokeWidth="1.75" />
                        <line x1="-18" y1="0" x2="18" y2="0" stroke="#facc15" strokeWidth="1.5" />
                        <line x1="0" y1="-18" x2="0" y2="18" stroke="#facc15" strokeWidth="1.5" />
                    </g>
                )}
            </svg>
        </div>
    );
}

// ============================================================================
// 5. Point Motion Tracker, Optical Stabilization & Handheld Camera Shake
// ============================================================================

export function LayerMotionAndCameraShakePanel({
    layer,
    allLayers = [],
    videoEl = null,
    videoDuration = 0,
    pickingTrackPoint = false,
    onTogglePickTrackPoint,
    SliderComponent,
    ChoiceComponent,
    onPatchLayer,
}) {
    const { lang } = useI18n();
    const tx = (fr, en) => (lang === 'fr' ? fr : en);

    const stabCfg = normalizeStabilizeConfig(layer.stabilize);
    const shakeCfg = normalizeHandheldShake(layer.handheldShake);
    const hasTrack = Array.isArray(layer.motionTrack?.samples) && layer.motionTrack.samples.length >= 2;
    const [open, setOpen] = useState(true); // déplié par défaut
    const [tracking, setTracking] = useState(false);
    const [trackProgress, setTrackProgress] = useState(0);
    const [anchorX, setAnchorX] = useState(layer.motionTrack?.anchorX ?? 0.5);
    const [anchorY, setAnchorY] = useState(layer.motionTrack?.anchorY ?? 0.5);
    const [trackErr, setTrackErr] = useState('');

    const trackedOtherLayers = allLayers.filter(
        (l) => l.id !== layer.id && Array.isArray(l.motionTrack?.samples) && l.motionTrack.samples.length >= 2,
    );

    const effAnchorX = layer.motionTrack?.anchorX ?? anchorX;
    const effAnchorY = layer.motionTrack?.anchorY ?? anchorY;

    const runPointTrack = async () => {
        if (!videoEl || tracking) return;
        setTracking(true);
        setTrackProgress(0);
        setTrackErr('');
        try {
            const dur = Math.max(0.2, Number(videoDuration || videoEl.duration || 5));
            const inSec = Math.max(0, Number(layer.in ?? 0));
            const outSec = layer.out !== undefined ? Math.min(dur, Number(layer.out)) : dur;
            const trackLayerArg = {
                ...layer,
                sourceDuration: dur,
                inP: Math.max(0, Math.min(0.98, inSec / dur)),
                outP: Math.max(0.02, Math.min(1, outSec / dur)),
            };
            const motionTrack = await analyzeVideoLayerMotionTrack(
                videoEl,
                trackLayerArg,
                { anchorX: effAnchorX, anchorY: effAnchorY, fps: 20 },
                (p) => setTrackProgress(p),
            );
            onPatchLayer({
                motionTrack,
                stabilize: normalizeStabilizeConfig({ ...stabCfg, enabled: true }),
            });
        } catch (err) {
            setTrackErr(err?.message || tx('Échec du suivi.', 'Tracking failed.'));
        } finally {
            setTracking(false);
        }
    };

    const avgConfidence = hasTrack
        ? Math.round(
            (layer.motionTrack.samples.reduce((acc, s) => acc + (s.confidence || 0), 0)
                / layer.motionTrack.samples.length) * 100,
        )
        : 0;

    const patchStab = (patch) => {
        onPatchLayer({ stabilize: normalizeStabilizeConfig({ ...stabCfg, ...patch }) });
    };

    const patchShake = (patch) => {
        onPatchLayer({ handheldShake: normalizeHandheldShake({ ...shakeCfg, ...patch }) });
    };

    return (
        <div className="mt-1.5 rounded-md border border-amber-400/25 bg-[#19120d]/65 p-2">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="flex w-full items-center justify-between text-left"
            >
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200">
                    <StudioIcon glyph="📹" className="mr-1" />{tx('Stabilisation Optique & Handheld Shake', 'Optical Stabilizer & Handheld Shake')}
                </span>
                <span className="text-[10px] text-amber-200/75">
                    {(stabCfg.enabled || shakeCfg.enabled || layer.parentTrackLayerId) ? '● ON ' : ''}
                    {open ? '▾' : '▸'}
                </span>
            </button>

            {open && (
                <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
                    {/* --- A. Point Motion Tracker & Optical Stabilization (Video layers) --- */}
                    {layer.kind === 'video' && (
                        <div className="rounded border border-white/10 bg-black/30 p-1.5">
                            <p className="mb-1 text-[10px] font-semibold text-amber-100">
                                <StudioIcon glyph="🎯" className="mr-1" />{t('tracker.title')}
                            </p>
                            <div className="grid grid-cols-2 gap-1.5">
                                <SliderComponent
                                    label={tx('Cible X', 'Target X')}
                                    value={effAnchorX}
                                    min={0.05}
                                    max={0.95}
                                    step={0.01}
                                    defaultValue={0.5}
                                    format={(v) => `${Math.round(v * 100)} %`}
                                    onChange={(v) => {
                                        setAnchorX(v);
                                        if (layer.motionTrack) {
                                            onPatchLayer({ motionTrack: { ...layer.motionTrack, anchorX: v } });
                                        }
                                    }}
                                />
                                <SliderComponent
                                    label={tx('Cible Y', 'Target Y')}
                                    value={effAnchorY}
                                    min={0.05}
                                    max={0.95}
                                    step={0.01}
                                    defaultValue={0.5}
                                    format={(v) => `${Math.round(v * 100)} %`}
                                    onChange={(v) => {
                                        setAnchorY(v);
                                        if (layer.motionTrack) {
                                            onPatchLayer({ motionTrack: { ...layer.motionTrack, anchorY: v } });
                                        }
                                    }}
                                />
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                                <button
                                    type="button"
                                    onClick={() => onTogglePickTrackPoint?.(!pickingTrackPoint)}
                                    className={`rounded border px-2 py-1 text-[10px] font-semibold ${
                                        pickingTrackPoint
                                            ? 'border-amber-300 bg-amber-400/25 text-amber-100'
                                            : 'border-white/15 bg-white/5 text-white/80 hover:text-white'
                                    }`}
                                >
                                    <StudioIcon glyph="🎯" className="mr-1" />{pickingTrackPoint ? tx('Cliquer canevas…', 'Click stage…') : tx('Viser sur canevas', 'Pick on Stage')}
                                </button>
                                <button
                                    type="button"
                                    disabled={!videoEl || tracking}
                                    onClick={runPointTrack}
                                    className="flex-1 rounded border border-amber-300/50 bg-amber-400/20 px-2 py-1 text-[10.5px] font-bold text-amber-100 hover:bg-amber-400/35 disabled:opacity-40"
                                >
                                    {tracking
                                        ? `${tx('Analyse ZNCC…', 'Tracking ZNCC…')} ${Math.round(trackProgress * 100)} %`
                                        : `▶ ${tx('Analyser & Stabiliser', 'Track & Stabilize')}`}
                                </button>
                            </div>
                            {trackErr && <p className="mt-1 text-[10px] text-red-300">{trackErr}</p>}

                            {hasTrack && (
                                <div className="mt-1.5 space-y-1 border-t border-white/10 pt-1.5">
                                    <div className="flex items-center justify-between text-[10px] text-emerald-200/90">
                                        <label className="flex items-center gap-1.5 font-semibold">
                                            <input
                                                type="checkbox"
                                                className="accent-emerald-400"
                                                checked={stabCfg.enabled}
                                                onChange={(e) => patchStab({ enabled: e.target.checked })}
                                            />
                                            <span>{tx('Stabilisation Optique active', 'Optical Stabilization Active')}</span>
                                        </label>
                                        <span className="tabular-nums text-[9.5px] text-white/55">
                                            {layer.motionTrack.samples.length} pts · {avgConfidence}%
                                        </span>
                                    </div>
                                    {stabCfg.enabled && (
                                        <>
                                            <SliderComponent
                                                label={tx('Lissage de trajectoire', 'Trajectory Smoothness')}
                                                value={stabCfg.smoothness}
                                                min={0.05}
                                                max={1}
                                                step={0.05}
                                                defaultValue={0.65}
                                                onChange={(v) => patchStab({ smoothness: v })}
                                            />
                                            <SliderComponent
                                                label={tx('Force de stabilisation', 'Stabilization Strength')}
                                                value={stabCfg.strength}
                                                min={0}
                                                max={1}
                                                step={0.05}
                                                defaultValue={1}
                                                onChange={(v) => patchStab({ strength: v })}
                                            />
                                            <div className="flex flex-wrap gap-3 text-[10px] text-white/75">
                                                <label className="flex items-center gap-1.5">
                                                    <input
                                                        type="checkbox"
                                                        className="accent-amber-400"
                                                        checked={stabCfg.tripodLock}
                                                        onChange={(e) => patchStab({ tripodLock: e.target.checked })}
                                                    />
                                                    <span>{tx('Trépied Fixe (Lock)', 'Camera Lock (Tripod)')}</span>
                                                </label>
                                                <label className="flex items-center gap-1.5">
                                                    <input
                                                        type="checkbox"
                                                        className="accent-amber-400"
                                                        checked={stabCfg.autoZoom}
                                                        onChange={(e) => patchStab({ autoZoom: e.target.checked })}
                                                    />
                                                    <span>{tx('Auto-Zoom bords', 'Borderless Auto-Zoom')}</span>
                                                </label>
                                            </div>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    {/* --- B. Match-Move Parenting onto Another Tracked Video Layer --- */}
                    {trackedOtherLayers.length > 0 && (
                        <div className="rounded border border-white/10 bg-black/30 p-1.5">
                            <ChoiceComponent
                                label={tx('Match-Move (Coller au mouvement suivi)', 'Match-Move (Follow Tracked Layer)')}
                                value={layer.parentTrackLayerId || ''}
                                options={[
                                    { value: '', label: tx('Aucun suivi parent', 'None (Independent)') },
                                    ...trackedOtherLayers.map((tl) => ({
                                        value: tl.id,
                                        label: `${tl.name}`,
                                    })),
                                ]}
                                onChange={(v) => onPatchLayer({ parentTrackLayerId: v || undefined })}
                            />
                        </div>
                    )}

                    {/* --- C. Inverse Stabilization: Handheld Camera Shake Simulator --- */}
                    <div className="rounded border border-white/10 bg-black/30 p-1.5">
                        <label className="flex items-center gap-2 text-[10.5px] font-semibold text-white/90">
                            <input
                                type="checkbox"
                                className="accent-amber-400"
                                checked={shakeCfg.enabled}
                                onChange={(e) => patchShake({ enabled: e.target.checked })}
                            />
                            <span><StudioIcon glyph="🎥" className="mr-1" />{t('handheld.title')}</span>
                        </label>
                        <p className="mt-0.5 text-[9.5px] text-white/50">
                            {tx(
                                'Inverse de la stabilisation : donne un mouvement organique de caméra tenue à la main (boucle 100 % sans raccord).',
                                'Inverse stabilization: adds authentic organic handheld operator sway & micro-tremor (100% loop-seamless).',
                            )}
                        </p>

                        {shakeCfg.enabled && (
                            <div className="mt-1.5 space-y-1">
                                <ChoiceComponent
                                    label={tx('Style d’opérateur caméra', 'Camera Operator Preset')}
                                    value={shakeCfg.preset}
                                    options={HANDHELD_SHAKE_PRESETS.map((p) => ({ value: p.id, label: trLabel(p.label) }))}
                                    onChange={(presetId) => onPatchLayer({ handheldShake: applyHandheldPreset(shakeCfg, presetId) })}
                                />
                                <SliderComponent
                                    label={tx('Intensité globale (Motion Scale)', 'Motion Intensity')}
                                    value={shakeCfg.intensity}
                                    min={0}
                                    max={2.5}
                                    step={0.05}
                                    defaultValue={0.55}
                                    onChange={(v) => patchShake({ intensity: v })}
                                />
                                <SliderComponent
                                    label={tx('Nervosité / Cadence (Speed)', 'Speed / Agitation')}
                                    value={shakeCfg.speed}
                                    min={0.1}
                                    max={3.5}
                                    step={0.05}
                                    defaultValue={0.95}
                                    onChange={(v) => patchShake({ speed: v })}
                                />
                                <div className="grid grid-cols-2 gap-1.5">
                                    <SliderComponent
                                        label={tx('Amplitude Pan (X)', 'Pan Sway (X)')}
                                        value={shakeCfg.panAmp}
                                        min={0}
                                        max={0.16}
                                        step={0.004}
                                        defaultValue={0.036}
                                        onChange={(v) => patchShake({ panAmp: v })}
                                    />
                                    <SliderComponent
                                        label={tx('Amplitude Tilt (Y)', 'Tilt Sway (Y)')}
                                        value={shakeCfg.tiltAmp}
                                        min={0}
                                        max={0.16}
                                        step={0.004}
                                        defaultValue={0.028}
                                        onChange={(v) => patchShake({ tiltAmp: v })}
                                    />
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                    <SliderComponent
                                        label={tx('Roulis Poignet (°)', 'Dutch Roll (°)')}
                                        value={shakeCfg.rollAmp}
                                        min={0}
                                        max={10}
                                        step={0.1}
                                        defaultValue={1.35}
                                        onChange={(v) => patchShake({ rollAmp: v })}
                                    />
                                    <SliderComponent
                                        label={tx('Respiration Zoom', 'Focal Breathing')}
                                        value={shakeCfg.zoomAmp}
                                        min={0}
                                        max={0.12}
                                        step={0.002}
                                        defaultValue={0.015}
                                        onChange={(v) => patchShake({ zoomAmp: v })}
                                    />
                                </div>
                                <SliderComponent
                                    label={tx('Impact Audio Basses', 'Bass Kick Impact')}
                                    value={shakeCfg.audioReact}
                                    min={0}
                                    max={1.5}
                                    step={0.05}
                                    defaultValue={0.15}
                                    onChange={(v) => patchShake({ audioReact: v })}
                                />
                                <label className="flex items-center gap-2 text-[10px] text-white/75">
                                    <input
                                        type="checkbox"
                                        className="accent-amber-400"
                                        checked={shakeCfg.autoZoomBorder}
                                        onChange={(e) => patchShake({ autoZoomBorder: e.target.checked })}
                                    />
                                    <span>{tx('Auto-Zoom anti-bords noirs', 'Auto-Zoom Blank Edges')}</span>
                                </label>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

// ============================================================================
// 6. 3D Objects (.GLB / .GLTF / .OBJ) & Audio-Reactive Primitives Inspector
// ============================================================================

export function Model3DLayerInspector({
    layer,
    meshStats = null,
    SliderComponent,
    ChoiceComponent,
    ColorFieldComponent,
    onPatchLayer,
    onPickModel3DFile,
    onClearCustomMesh,
}) {
    const { lang } = useI18n();
    const tx = (fr, en) => (lang === 'fr' ? fr : en);
    const hasCustomFile = Boolean(layer.file);
    const baseColors = layer.colors || ['#bdabe8', '#38bdf8', '#120924'];

    return (
        <div className="mt-1 rounded-md border border-indigo-400/35 bg-(--k-surface)/75 p-2">
            <div className="mb-1.5 flex items-center justify-between gap-2">
                <p className="text-[9.5px] font-bold uppercase tracking-wider text-indigo-200">
                    <StudioIcon glyph="🧊" className="mr-1" />{tx('Objet 3D Temps Réel (.GLB / .OBJ & Primitives)', 'Real-Time 3D Object (.GLB / .OBJ & Primitives)')}
                </p>
                <button
                    type="button"
                    onClick={onPickModel3DFile}
                    className="rounded border border-indigo-300/50 bg-indigo-500/25 px-2 py-0.5 text-[10px] font-semibold text-indigo-100 hover:bg-indigo-500/40"
                >
                    <StudioIcon glyph="📂" className="mr-1" />{tx('Importer .GLB / .OBJ…', 'Import .GLB / .OBJ…')}
                </button>
            </div>

            {hasCustomFile ? (
                <div className="mb-1.5 flex items-center justify-between gap-1.5 rounded border border-indigo-300/25 bg-black/35 px-2 py-1 text-[10px]">
                    <span className="truncate text-indigo-100" title={layer.file}>
                        <StudioIcon glyph="📦" className="mr-1" />{layer.file}
                        {meshStats?.triangleCount ? ` · ${meshStats.triangleCount.toLocaleString()} tris` : ''}
                    </span>
                    <button
                        type="button"
                        onClick={onClearCustomMesh}
                        className="shrink-0 rounded border border-white/15 px-1.5 py-0.5 text-[9.5px] text-white/70 hover:text-white"
                    >
                        {tx('Primitive', 'Use Primitive')}
                    </button>
                </div>
            ) : (
                <ChoiceComponent
                    label={tx('Géométrie 3D procédurale', '3D Procedural Geometry')}
                    value={layer.model3dPrimitive || 'torusKnot'}
                    options={MODEL3D_PRIMITIVES.map((p) => ({
                        value: p.id,
                        label: trLabel(p.label),
                    }))}
                    onChange={(v) => {
                        const found = MODEL3D_PRIMITIVES.find((p) => p.id === v);
                        onPatchLayer({
                            model3dPrimitive: v,
                            name: found ? `${trLabel(found.label).split(' (')[0]}` : layer.name,
                        });
                    }}
                />
            )}

            <ChoiceComponent
                label={tx('Matériau Shader 3D', '3D Shader Material')}
                value={layer.model3dMaterial || 'liquidChrome'}
                options={MODEL3D_MATERIALS.map((m) => ({ value: m.id, label: trLabel(m.label) }))}
                onChange={(v) => onPatchLayer({ model3dMaterial: v })}
            />

            <div className="grid grid-cols-3 gap-1.5">
                <SliderComponent
                    label="Angle X (°)"
                    value={layer.model3dRotX ?? 18}
                    min={-180}
                    max={180}
                    step={1}
                    defaultValue={18}
                    onChange={(v) => onPatchLayer({ model3dRotX: v })}
                />
                <SliderComponent
                    label="Angle Y (°)"
                    value={layer.model3dRotY ?? 28}
                    min={-180}
                    max={180}
                    step={1}
                    defaultValue={28}
                    onChange={(v) => onPatchLayer({ model3dRotY: v })}
                />
                <SliderComponent
                    label="Angle Z (°)"
                    value={layer.model3dRotZ ?? 0}
                    min={-180}
                    max={180}
                    step={1}
                    defaultValue={0}
                    onChange={(v) => onPatchLayer({ model3dRotZ: v })}
                />
            </div>

            <div className="grid grid-cols-3 gap-1.5">
                <SliderComponent
                    label="Spin X"
                    value={layer.model3dSpinX ?? 0}
                    min={-4}
                    max={4}
                    step={0.25}
                    defaultValue={0}
                    onChange={(v) => onPatchLayer({ model3dSpinX: v })}
                />
                <SliderComponent
                    label="Spin Y"
                    value={layer.model3dSpinY ?? 1}
                    min={-4}
                    max={4}
                    step={0.25}
                    defaultValue={1}
                    onChange={(v) => onPatchLayer({ model3dSpinY: v })}
                />
                <SliderComponent
                    label="Spin Z"
                    value={layer.model3dSpinZ ?? 0}
                    min={-4}
                    max={4}
                    step={0.25}
                    defaultValue={0}
                    onChange={(v) => onPatchLayer({ model3dSpinZ: v })}
                />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
                <SliderComponent
                    label={tx('Distance Caméra', 'Camera Distance')}
                    value={layer.model3dCameraDist ?? 2.85}
                    min={1.5}
                    max={5.8}
                    step={0.05}
                    defaultValue={2.85}
                    onChange={(v) => onPatchLayer({ model3dCameraDist: v })}
                />
                <SliderComponent
                    label={tx('Focale (FOV °)', 'FOV (°)')}
                    value={layer.model3dFov ?? 44}
                    min={22}
                    max={90}
                    step={1}
                    defaultValue={44}
                    onChange={(v) => onPatchLayer({ model3dFov: v })}
                />
            </div>

            <SliderComponent
                label={tx('Surcouche Maillage Filaire', 'Wireframe Mesh Overlay')}
                value={layer.model3dWireOverlay ?? 0.15}
                min={0}
                max={1}
                step={0.05}
                defaultValue={0.15}
                onChange={(v) => onPatchLayer({ model3dWireOverlay: v })}
            />

            <SliderComponent
                label={tx('Déformation Audio (Basses & Mids)', 'Audio Vertex Deformation')}
                value={layer.model3dAudioDeform ?? 0.35}
                min={0}
                max={1.5}
                step={0.05}
                defaultValue={0.35}
                onChange={(v) => onPatchLayer({ model3dAudioDeform: v })}
            />

            <GradientPalettePresetsStrip
                colors={baseColors}
                onApplyColors={(nextCols) => onPatchLayer({ colors: nextCols })}
            />

            {baseColors.slice(0, 3).map((c, ci) => (
                <ColorFieldComponent
                    key={ci}
                    label={`${tx('Couleur 3D', '3D Color')} ${ci + 1}`}
                    value={c}
                    onChange={(v) => {
                        onPatchLayer({ colors: baseColors.map((x, xi) => (xi === ci ? v : x)) });
                    }}
                />
            ))}
        </div>
    );
}

// ============================================================================
// 7. Magic Wand Beat-Synced Auto-Cut Modal (🪄 Montage Auto-Cut sur les Temps)
// ============================================================================

export function AutoCutMagicModal({
    open,
    onClose,
    project,
    mediaInfo = {},
    beatMarkers = [],
    bandsTimeline = null,
    defaultBpm = 120,
    onApplyAutoCutProject,
}) {
    const { lang } = useI18n();
    const tx = (fr, en) => (lang === 'fr' ? fr : en);

    const [division, setDivision] = useState('beat2');
    const [transitionMode, setTransitionMode] = useState('hard');
    const [bpmInput, setBpmInput] = useState(0); // 0 = use defaultBpm
    const [varyOffsets, setVaryOffsets] = useState(true);
    const [addSpeedRamp, setAddSpeedRamp] = useState(false);
    const [excludedIds, setExcludedIds] = useState(() => new Set());

    if (!open || !project) return null;

    const effectiveBpm = bpmInput > 0 ? bpmInput : Math.round(Number(defaultBpm) || 120);
    const eligibleLayers = (project.layers || []).filter(
        (l) => l.visible !== false && l.kind !== 'lyrics' && l.kind !== 'visualizer',
    );
    const selectedIds = eligibleLayers.filter((l) => !excludedIds.has(l.id)).map((l) => l.id);

    const previewBounds = extractBeatGrid(project, {
        division,
        bpm: effectiveBpm,
        beatMarkers,
        bandsTimeline,
    });
    const previewCuts = Math.max(0, previewBounds.length - 1);

    const toggleLayer = (id) => {
        setExcludedIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const handleRunAutoCut = () => {
        if (selectedIds.length === 0) return;
        const res = applyBeatAutoCut(project, {
            division,
            transitionMode,
            bpm: effectiveBpm,
            beatMarkers,
            bandsTimeline,
            varyOffsets,
            addSpeedRamp,
            targetLayerIds: selectedIds,
            mediaInfo,
        });
        onApplyAutoCutProject(res);
        onClose();
    };

    return (
        <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className="w-full max-w-md rounded-2xl border border-(--k-accent)/35 bg-(--k-surface) p-4 text-[12px] text-white shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                    <div>
                        <h3 className="text-[13px] font-bold text-white">{t('autoCut.title')}</h3>
                        <p className="text-[10.5px] text-white/55">
                            {tx(
                                'Découpe et alterne automatiquement vos plans sur les temps musicaux et transitoires (annulable via Ctrl+Z).',
                                'Automatically slices and alternates your visual layers on musical beats & drops (undoable via Ctrl+Z).',
                            )}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-md px-2 py-1 text-white/60 hover:bg-white/10 hover:text-white"
                    >
                        ✕
                    </button>
                </div>

                <div className="mt-3 space-y-2.5">
                    <label className="block text-[11px] text-white/75">
                        {tx('Cadence de découpe musicale', 'Musical Cut Division')}
                        <select
                            value={division}
                            onChange={(e) => setDivision(e.target.value)}
                            className="mt-1 w-full rounded-md border border-white/15 bg-(--k-surface-2) px-2 py-1.5 text-[11.5px] text-white"
                        >
                            {AUTO_CUT_DIVISIONS.map((d) => (
                                <option key={d.id} value={d.id}>{trLabel(d.label)}</option>
                            ))}
                        </select>
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                        <label className="block text-[11px] text-white/75">
                            {tx('Style de transition', 'Cut / Transition Style')}
                            <select
                                value={transitionMode}
                                onChange={(e) => setTransitionMode(e.target.value)}
                                className="mt-1 w-full rounded-md border border-white/15 bg-(--k-surface-2) px-2 py-1.5 text-[11.5px] text-white"
                            >
                                {AUTO_CUT_TRANSITION_MODES.map((m) => (
                                    <option key={m.id} value={m.id}>{trLabel(m.label)}</option>
                                ))}
                            </select>
                        </label>

                        <label className="block text-[11px] text-white/75">
                            BPM {beatMarkers.length > 1 ? `(${beatMarkers.length} beats détectés)` : ''}
                            <input
                                type="number"
                                min={45}
                                max={220}
                                value={effectiveBpm}
                                onChange={(e) => setBpmInput(Math.max(45, Math.min(220, Number(e.target.value) || 120)))}
                                className="mt-1 w-full rounded-md border border-white/15 bg-(--k-surface-2) px-2 py-1.5 font-mono text-[11.5px] text-white"
                            />
                        </label>
                    </div>

                    <div className="space-y-1 rounded-lg border border-white/10 bg-black/30 p-2">
                        <label className="flex items-center gap-2 text-[11px] text-white/85">
                            <input
                                type="checkbox"
                                className="accent-(--k-accent)"
                                checked={varyOffsets}
                                onChange={(e) => setVaryOffsets(e.target.checked)}
                            />
                            <span>{tx('Varier automatiquement le moment des vidéos à chaque plan', 'Step source clip offsets for fresh angles on every cut')}</span>
                        </label>
                        <label className="flex items-center gap-2 text-[11px] text-white/85">
                            <input
                                type="checkbox"
                                className="accent-(--k-accent)"
                                checked={addSpeedRamp}
                                onChange={(e) => setAddSpeedRamp(e.target.checked)}
                            />
                            <span><StudioIcon glyph="⚡" className="mr-1" />{tx('Ajouter une impulsion Speed-Ramp sur l’attaque des temps', 'Add punchy Speed-Ramp impulse on beat attacks')}</span>
                        </label>
                    </div>

                    <div>
                        <p className="mb-1 text-[10.5px] font-semibold text-white/70">
                            {tx('Calques inclus dans le montage Auto-Cut :', 'Layers included in Auto-Cut montage:')}
                        </p>
                        <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-white/10 bg-black/25 p-1.5">
                            {eligibleLayers.map((l) => {
                                const checked = !excludedIds.has(l.id);
                                return (
                                    <label key={l.id} className="flex items-center gap-2 rounded px-1.5 py-0.5 text-[11px] text-white/85 hover:bg-white/5">
                                        <input
                                            type="checkbox"
                                            className="accent-(--k-accent)"
                                            checked={checked}
                                            onChange={() => toggleLayer(l.id)}
                                        />
                                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color || '#bdabe8' }} />
                                        <span className="truncate">{l.name}</span>
                                    </label>
                                );
                            })}
                            {eligibleLayers.length === 0 && (
                                <p className="px-2 py-1 text-[10.5px] text-amber-300">
                                    {tx('Aucun calque visuel visible.', 'No visible visual layers.')}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-(--k-accent)/25 bg-(--k-accent)/10 px-3 py-1.5 text-[11px] text-(--k-accent-soft)">
                        <span><StudioIcon glyph="🪄" className="mr-1" />{tx('Aperçu de la grille rythmique', 'Rhythmic cut preview')}</span>
                        <strong className="tabular-nums">
                            {previewCuts} {tx('plans sur', 'shots across')} {fmtSecShort(project.loop)}
                        </strong>
                    </div>
                </div>

                <div className="mt-4 flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-md border border-white/15 px-3 py-1.5 text-[11px] text-white/75 hover:text-white"
                    >
                        {tx('Annuler', 'Cancel')}
                    </button>
                    <button
                        type="button"
                        disabled={selectedIds.length === 0 || previewCuts < 1}
                        onClick={handleRunAutoCut}
                        className="rounded-md bg-(--k-accent) px-3.5 py-1.5 text-[11.5px] font-bold text-(--k-surface-2) hover:bg-white disabled:opacity-40"
                    >
                        <StudioIcon glyph="🪄" className="mr-1" />{tx(`Appliquer (${previewCuts} coupes)`, `Apply Auto-Cut (${previewCuts} cuts)`)}
                    </button>
                </div>
            </div>
        </div>
    );
}
