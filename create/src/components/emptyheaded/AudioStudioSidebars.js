'use client';

import { useMemo, useState } from 'react';
import {
    AUDIO_FX_BY_TYPE,
    AUDIO_FX_CATEGORIES,
    AUDIO_FX_TYPES,
    AUDIO_SIGNATURE_CHAINS,
    appendSignatureAudioChain,
    computeEq3ResponseAtFreq,
    computePumpEnvelopeAtPhase,
    getGatePatternSteps,
    newAudioEffect,
} from './audioStudioEffects';
import {
    AUDIO_TRACK_COLORS,
    createAudioTrack,
    formatDb,
    isAudioTrackAudible,
} from './timeline';
import { useI18n } from './i18n';
import { StudioIcon } from './StudioIcon.js';

/**
 * Top Mode Switch in Left and Right Sidebars:
 * seamlessly switches between Visual Compositor and Kaona Audio Studio.
 */
export function SidebarModeSwitch({
    mode = 'visual',
    onChangeMode,
    visualLabel,
    audioLabel,
    visualCount = 0,
    audioCount = 0,
    onCollapse = null,
    collapseSide = 'left',
}) {
    const { t, tx } = useI18n();
    const vLabel = visualLabel || t('mode.visualLayers');
    const aLabel = audioLabel || t('mode.audioTracks');

    return (
        <div className="flex items-center gap-1 border-b border-white/10 bg-black/35 px-2 py-1.5">
            {collapseSide === 'right' && onCollapse && (
                <button
                    type="button"
                    onClick={onCollapse}
                    className="rounded px-1.5 py-1 text-[10px] text-white/45 hover:bg-white/10 hover:text-white"
                    title={t('top.collapseRight')}
                >
                    ▸
                </button>
            )}
            <button
                type="button"
                onClick={() => onChangeMode('visual')}
                aria-pressed={mode === 'visual'}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[10.5px] font-semibold transition-all ${
                    mode === 'visual'
                        ? 'border border-(--k-accent)/60 bg-(--k-accent)/20 text-white shadow-sm'
                        : 'border border-transparent text-white/50 hover:bg-white/5 hover:text-white/85'
                }`}
                title={tx('Mode Visuel : Calques vidéo/génératifs et effets WebGL2', 'Visual Mode: Video/Generative Layers & WebGL2 Shaders')}
            >
                <span className="truncate">{vLabel}</span>
                <span className={`rounded-full px-1.5 py-0.2 text-[9px] ${mode === 'visual' ? 'bg-(--k-accent)/30 text-(--k-accent-soft)' : 'bg-white/10 text-white/45'}`}>
                    {visualCount}
                </span>
            </button>
            <button
                type="button"
                onClick={() => onChangeMode('audio')}
                aria-pressed={mode === 'audio'}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[10.5px] font-semibold transition-all ${
                    mode === 'audio'
                        ? 'border border-emerald-400/60 bg-emerald-500/20 text-emerald-100 shadow-sm'
                        : 'border border-transparent text-white/50 hover:bg-white/5 hover:text-white/85'
                }`}
                title={tx('Mode Audio (Studio audio Kaona) : Pistes, Stems & Rack d’effets audio', 'Audio Mode (Kaona Audio Studio): Multitrack Stems & Audio FX Rack')}
            >
                <span className="truncate">{aLabel}</span>
                <span className={`rounded-full px-1.5 py-0.2 text-[9px] ${mode === 'audio' ? 'bg-emerald-400/30 text-emerald-100' : 'bg-white/10 text-white/45'}`}>
                    {audioCount}
                </span>
            </button>
            {collapseSide === 'left' && onCollapse && (
                <button
                    type="button"
                    onClick={onCollapse}
                    className="rounded px-1.5 py-1 text-[10px] text-white/45 hover:bg-white/10 hover:text-white"
                    title={t('top.collapseLeft')}
                >
                    ◂
                </button>
            )}
        </div>
    );
}

function Eq3ResponseCurve({ params = {} }) {
    const pathD = useMemo(() => {
        const w = 260;
        const h = 58;
        const pts = [];
        const steps = 48;
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const freq = 20 * Math.pow(20000 / 20, u);
            const db = computeEq3ResponseAtFreq(params, freq);
            const x = u * w;
            const y = h * 0.5 - (db / 18) * (h * 0.42);
            pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${Math.max(3, Math.min(h - 3, y)).toFixed(1)}`);
        }
        return pts.join(' ');
    }, [params]);

    return (
        <div className="my-1.5 overflow-hidden rounded-md border border-emerald-400/25 bg-[#07110e] p-1.5">
            <div className="mb-1 flex items-center justify-between text-[9px] font-mono text-emerald-300/70">
                <span>20 Hz</span>
                <span>100 Hz</span>
                <span>1 kHz</span>
                <span>10 kHz</span>
                <span>20 kHz</span>
            </div>
            <svg viewBox="0 0 260 58" className="h-14 w-full">
                <line x1="0" y1="29" x2="260" y2="29" stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
                <path d={`${pathD} L260,58 L0,58 Z`} fill="rgba(52, 211, 153, 0.14)" />
                <path d={pathD} fill="none" stroke="#34d399" strokeWidth="2" />
            </svg>
        </div>
    );
}

function Pump4CurveVisualizer({ params = {}, timeShown = 0 }) {
    const rateHz = Math.max(0.25, Number(params.rateHz ?? 2.0));
    const currentPhase = ((timeShown * rateHz) % 1 + 1) % 1;

    const pathD = useMemo(() => {
        const w = 260;
        const h = 52;
        const pts = [];
        const steps = 48;
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const env = computePumpEnvelopeAtPhase(params, u);
            const x = u * w;
            const y = h - 5 - env * (h - 10);
            pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
        }
        return pts.join(' ');
    }, [params]);

    const curEnv = computePumpEnvelopeAtPhase(params, currentPhase);
    const dotX = currentPhase * 260;
    const dotY = 52 - 5 - curEnv * 42;

    return (
        <div className="my-1.5 overflow-hidden rounded-md border border-amber-400/25 bg-[#120d05] p-1.5">
            <div className="mb-1 flex items-center justify-between text-[9px] font-mono text-amber-300/80">
                <span>PUMP-4 SIDECHAIN ENVELOPE</span>
                <span>{Math.round(curEnv * 100)} %</span>
            </div>
            <svg viewBox="0 0 260 52" className="h-12 w-full">
                <path d={`${pathD} L260,52 L0,52 Z`} fill="rgba(251, 191, 36, 0.14)" />
                <path d={pathD} fill="none" stroke="#fbbf24" strokeWidth="2" />
                <circle cx={dotX} cy={dotY} r="3.5" fill="#fef08a" stroke="#000" strokeWidth="1" />
            </svg>
        </div>
    );
}

function Gate16PatternGrid({ params = {}, timeShown = 0, tx }) {
    const steps = getGatePatternSteps(params.pattern ?? 0);
    const rateHz = Math.max(1, Number(params.rateHz ?? 8));
    const activeStep = Math.floor(timeShown * rateHz) % 16;

    return (
        <div className="my-1.5 rounded-md border border-amber-400/25 bg-[#120d05] p-1.5">
            <div className="mb-1 flex items-center justify-between text-[9px] font-mono text-amber-300/80">
                <span>TG-16 STEP SEQUENCER</span>
                <span>{tx('PAS', 'STEP')} {activeStep + 1}/16</span>
            </div>
            <div className="grid grid-cols-16 gap-0.5">
                {steps.map((val, idx) => {
                    const isCurrent = idx === activeStep;
                    return (
                        <div
                            key={idx}
                            className={`h-5 rounded-[2px] border transition-colors ${
                                val > 0.5
                                    ? isCurrent
                                        ? 'border-white bg-amber-300'
                                        : 'border-amber-400/40 bg-amber-400/70'
                                    : isCurrent
                                        ? 'border-white/60 bg-white/20'
                                        : 'border-white/10 bg-black/50'
                            }`}
                            title={`#${idx + 1} : ${val > 0 ? 'ON' : 'OFF'}`}
                        />
                    );
                })}
            </div>
        </div>
    );
}

/**
 * Left Sidebar content in Audio Tracks mode (Kaona Audio Studio).
 */
export function AudioTracksSidebarContent({
    project,
    onUpdateProject,
    selectedAudioTarget,
    onSelectAudioTarget,
    onAddAudioFromPicker,
    onRelinkAudioClip,
    onImportLocalAudioPath,
    onOpenTimeline,
    liveAudioBands,
    audioLinked = {},
    audioBpmMap = {},
    onSyncProjectToBpm,
    onAutoSyncBpm,
    onExtractStems = null,
    stemExtractingClipId = null,
    SliderComponent,
    btnCls,
    iconBtn,
}) {
    const { t, tx } = useI18n();
    const syncBpmFn = onSyncProjectToBpm || onAutoSyncBpm;
    const tracks = Array.isArray(project.audioTracks) ? project.audioTracks : [];
    const masterFxCount = (project.masterAudioEffects || []).filter((e) => e && e.enabled !== false).length;
    const [pcLibOpen, setPcLibOpen] = useState(false);
    const [pcLibFiles, setPcLibFiles] = useState([]);
    const [pcLibBusy, setPcLibBusy] = useState(false);

    const loadPcMusicLibrary = async () => {
        if (typeof window === 'undefined' || typeof window.kaonaCreateDesktop?.listLocalMusicLibrary !== 'function') return;
        setPcLibBusy(true);
        try {
            const res = await window.kaonaCreateDesktop.listLocalMusicLibrary();
            setPcLibFiles(Array.isArray(res?.files) ? res.files : []);
        } catch {
            setPcLibFiles([]);
        } finally {
            setPcLibBusy(false);
        }
    };

    const addEmptyAudioTrack = () => {
        const nextTrack = createAudioTrack(tracks.length);
        onUpdateProject((p) => ({
            ...p,
            audioTracks: [...(p.audioTracks || []), nextTrack],
        }));
        onSelectAudioTarget(nextTrack.id);
    };

    const updateTrack = (trackId, patch, histKey = null) => {
        onUpdateProject((p) => ({
            ...p,
            audioTracks: (p.audioTracks || []).map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr)),
        }), histKey);
    };

    const removeTrack = (trackId) => {
        onUpdateProject((p) => ({
            ...p,
            audioTracks: (p.audioTracks || []).filter((tr) => tr.id !== trackId),
        }));
        if (selectedAudioTarget === trackId) onSelectAudioTarget('master');
    };

    const updateClip = (trackId, clipId, patch, histKey = null) => {
        onUpdateProject((p) => ({
            ...p,
            audioTracks: (p.audioTracks || []).map((tr) => (
                tr.id === trackId
                    ? {
                        ...tr,
                        clips: (tr.clips || []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
                    }
                    : tr
            )),
        }), histKey);
    };

    const removeClip = (trackId, clipId) => {
        onUpdateProject((p) => ({
            ...p,
            audioTracks: (p.audioTracks || []).map((tr) => (
                tr.id === trackId
                    ? { ...tr, clips: (tr.clips || []).filter((c) => c.id !== clipId) }
                    : tr
            )),
        }));
    };

    return (
        <>
            <header className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 px-3 py-2">
                <div className="flex items-center gap-1.5">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-300">{t('audio.tracksTitle')}</h2>
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200">Kaona</span>
                </div>
                <div className="flex flex-wrap gap-1">
                    <button
                        type="button"
                        className="rounded-md border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-100 hover:bg-emerald-500/30"
                        onClick={() => onAddAudioFromPicker(null)}
                        title={tx('Importer un fichier audio (.wav, .flac, .mp3, .m4a, .ogg)', 'Import audio file (.wav, .flac, .mp3, .m4a, .ogg)')}
                    >
                        {t('audio.addMusic')}
                    </button>
                    <button
                        type="button"
                        className={btnCls}
                        onClick={addEmptyAudioTrack}
                        title={tx('Créer une nouvelle piste audio multipiste', 'Add an empty audio track')}
                    >
                        {t('audio.addTrack')}
                    </button>
                    {typeof window !== 'undefined' && Boolean(window.kaonaCreateDesktop?.listLocalMusicLibrary) && (
                        <button
                            type="button"
                            className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${
                                pcLibOpen
                                    ? 'border-(--k-accent) bg-(--k-accent)/25 text-white'
                                    : 'border-white/15 bg-white/5 text-white/75 hover:border-(--k-accent)/50 hover:text-white'
                            }`}
                            onClick={() => {
                                const next = !pcLibOpen;
                                setPcLibOpen(next);
                                if (next && pcLibFiles.length === 0) loadPcMusicLibrary();
                            }}
                            title={tx('Parcourir la bibliothèque musicale du PC', 'Browse local PC music library')}
                        >
                            {t('audio.pcLibrary')}
                        </button>
                    )}
                </div>
            </header>

            {pcLibOpen && (
                <div className="border-b border-white/10 bg-(--k-surface) px-3 py-2 text-[10.5px]">
                    <div className="mb-1.5 flex items-center justify-between">
                        <span className="font-semibold text-(--k-accent-soft)">
                            {tx('Bibliothèque Kaona Player & Dossier Musique', 'Kaona Player & PC Music Folder')}
                        </span>
                        <button
                            type="button"
                            onClick={loadPcMusicLibrary}
                            className="text-[9.5px] text-emerald-300 hover:underline"
                        >
                            {pcLibBusy ? 'Scan…' : tx('↻ Actualiser', '↻ Refresh')}
                        </button>
                    </div>
                    {pcLibBusy ? (
                        <p className="py-2 text-center text-white/45">{tx('Recherche des fichiers audio…', 'Scanning audio files…')}</p>
                    ) : pcLibFiles.length === 0 ? (
                        <p className="py-1.5 text-white/45">
                            {tx('Aucun fichier audio récent trouvé dans Musique / Téléchargements.', 'No recent audio files found in Music / Downloads.')}
                        </p>
                    ) : (
                        <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
                            {pcLibFiles.map((item) => (
                                <div
                                    key={item.path}
                                    className="flex items-center justify-between gap-1.5 rounded border border-white/10 bg-white/[0.03] px-2 py-1 hover:border-emerald-400/40"
                                >
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate font-medium text-white/90" title={item.path}>{item.name}</p>
                                        <p className="truncate text-[9px] text-white/40">{item.folder}</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => onImportLocalAudioPath?.(item, selectedAudioTarget !== 'master' ? selectedAudioTarget : null)}
                                        className="shrink-0 rounded bg-emerald-500/25 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-200 hover:bg-emerald-500/40"
                                    >
                                        {t('audio.importBtn')}
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2">
                {/* MASTER BUS Strip */}
                <div
                    className={`rounded-lg border p-2.5 transition-colors ${
                        selectedAudioTarget === 'master'
                            ? 'border-sky-400/60 bg-sky-500/[0.09]'
                            : 'border-white/12 bg-white/[0.03] hover:border-white/25'
                    }`}
                >
                    <div className="flex items-center justify-between gap-2">
                        <button
                            type="button"
                            onClick={() => onSelectAudioTarget('master')}
                            className="flex items-center gap-1.5 text-left"
                        >
                            <span className="h-2.5 w-2.5 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
                            <span className="text-[11px] font-bold tracking-wide text-white">{t('audio.masterBus')}</span>
                            <span className="rounded bg-sky-400/20 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200">
                                {masterFxCount} FX
                            </span>
                        </button>
                        <button
                            type="button"
                            onClick={() => onSelectAudioTarget('master')}
                            className="rounded border border-sky-400/40 bg-sky-400/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-400/25"
                        >
                            Rack ▸
                        </button>
                    </div>

                    {/* Real-time 5-band spectral meter */}
                    <div className="mt-2 grid grid-cols-5 gap-1 rounded bg-black/45 p-1.5">
                        {[
                            { k: 'sub', label: 'SUB', color: '#a855f7' },
                            { k: 'bass', label: 'BASS', color: '#38bdf8' },
                            { k: 'mids', label: 'MIDS', color: '#34d399' },
                            { k: 'highs', label: 'HIGH', color: '#fbbf24' },
                            { k: 'rms', label: 'RMS', color: '#f472b6' },
                        ].map((b) => {
                            const val = Math.min(1, Math.max(0, Number(liveAudioBands?.[b.k]) || 0));
                            return (
                                <div key={b.k} className="flex flex-col items-center gap-0.5">
                                    <div className="relative h-8 w-full overflow-hidden rounded-sm bg-white/5">
                                        <div
                                            className="absolute bottom-0 left-0 right-0 transition-all duration-75"
                                            style={{ height: `${Math.round(val * 100)}%`, background: b.color }}
                                        />
                                    </div>
                                    <span className="text-[8.5px] font-mono text-white/50">{b.label}</span>
                                </div>
                            );
                        })}
                    </div>

                    <div className="mt-1.5">
                        <SliderComponent
                            label={t('audio.masterVolume')}
                            value={project.masterGainDb ?? 0}
                            min={-36}
                            max={12}
                            step={0.5}
                            defaultValue={0}
                            format={(v) => formatDb(v)}
                            onChange={(v) => onUpdateProject((p) => ({ ...p, masterGainDb: v }), 'master:gainDb')}
                        />
                    </div>
                </div>

                {/* Audio Tracks List */}
                {tracks.map((track, idx) => {
                    const isSelected = selectedAudioTarget === track.id;
                    const audible = isAudioTrackAudible(track, tracks);
                    const fxCount = (track.effects || []).filter((e) => e && e.enabled !== false).length;

                    return (
                        <div
                            key={track.id}
                            className={`rounded-lg border transition-colors ${
                                isSelected
                                    ? 'border-emerald-400/60 bg-emerald-500/[0.07]'
                                    : 'border-white/10 bg-white/[0.025]'
                            }`}
                        >
                            <div className="flex items-center gap-1.5 px-2 py-1.5">
                                <span
                                    className="h-3 w-3 shrink-0 rounded-full"
                                    style={{ background: track.color || AUDIO_TRACK_COLORS[idx % AUDIO_TRACK_COLORS.length] }}
                                />
                                <input
                                    type="text"
                                    value={track.name || `Audio ${idx + 1}`}
                                    onFocus={() => onSelectAudioTarget(track.id)}
                                    onChange={(e) => updateTrack(track.id, { name: e.target.value }, `atrack:${track.id}:name`)}
                                    className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-[11.5px] font-semibold text-white outline-none focus:bg-black/40"
                                />
                                <button
                                    type="button"
                                    onClick={() => updateTrack(track.id, { muted: !track.muted })}
                                    className={`h-5 w-5 rounded text-[9.5px] font-bold ${
                                        track.muted ? 'bg-red-500/80 text-white' : 'bg-white/10 text-white/60 hover:text-white'
                                    }`}
                                    title="Mute"
                                >
                                    M
                                </button>
                                <button
                                    type="button"
                                    onClick={() => updateTrack(track.id, { solo: !track.solo })}
                                    className={`h-5 w-5 rounded text-[9.5px] font-bold ${
                                        track.solo ? 'bg-amber-400 text-black' : 'bg-white/10 text-white/60 hover:text-white'
                                    }`}
                                    title="Solo"
                                >
                                    S
                                </button>
                                <button
                                    type="button"
                                    onClick={() => updateTrack(track.id, { ghostTrigger: !track.ghostTrigger })}
                                    className={`h-5 rounded px-1 text-[9.5px] font-bold ${
                                        track.ghostTrigger
                                            ? 'border border-purple-400/70 bg-purple-500/35 text-purple-100'
                                            : 'bg-white/10 text-white/55 hover:text-white'
                                    }`}
                                    title={t('audio.ghostTrigger')}
                                >
                                    <StudioIcon glyph="👻" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onSelectAudioTarget(track.id)}
                                    className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                                        isSelected
                                            ? 'bg-emerald-400/30 text-emerald-100'
                                            : 'bg-white/10 text-white/65 hover:text-white'
                                    }`}
                                    title={tx('Éditer les effets audio de cette piste', 'Edit audio FX rack for this track')}
                                >
                                    FX {fxCount > 0 ? `(${fxCount})` : ''}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => removeTrack(track.id)}
                                    className={`${iconBtn} hover:text-red-300`}
                                    title={t('lib.delete')}
                                >
                                    ✕
                                </button>
                            </div>

                            <div className="border-t border-white/10 px-2.5 pb-2 pt-1.5">
                                {track.ghostTrigger ? (
                                    <p className="mb-1 rounded bg-purple-500/15 px-1.5 py-0.5 text-[9.5px] text-purple-200">
                                        {t('audio.ghostTrigger')}
                                    </p>
                                ) : !audible && (
                                    <p className="mb-1 text-[10px] text-amber-300/90">{t('audio.mutedTrack')}</p>
                                )}
                                <SliderComponent
                                    label={t('audio.trackGain')}
                                    value={track.gainDb ?? 0}
                                    min={-60}
                                    max={12}
                                    step={0.5}
                                    defaultValue={0}
                                    format={(v) => formatDb(v)}
                                    onChange={(v) => updateTrack(track.id, { gainDb: v }, `atrack:${track.id}:gain`)}
                                />
                                <SliderComponent
                                    label={t('audio.pan')}
                                    value={track.pan ?? 0}
                                    min={-1}
                                    max={1}
                                    step={0.02}
                                    defaultValue={0}
                                    format={(v) => (Math.abs(v) < 0.02 ? t('audio.center') : v < 0 ? `${Math.round(Math.abs(v) * 100)}% L` : `${Math.round(v * 100)}% R`)}
                                    onChange={(v) => updateTrack(track.id, { pan: v }, `atrack:${track.id}:pan`)}
                                />

                                <div className="mt-1.5 space-y-1.5">
                                    <div className="flex items-center justify-between text-[9.5px] font-bold uppercase tracking-wider text-emerald-300/80">
                                        <span>Clips ({(track.clips || []).length})</span>
                                        <button
                                            type="button"
                                            className="rounded border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] text-emerald-200 hover:bg-emerald-500/25"
                                            onClick={() => onAddAudioFromPicker(track.id)}
                                        >
                                            {t('audio.addClip')}
                                        </button>
                                    </div>

                                    {(track.clips || []).map((clip) => {
                                        const isClipLinked = Boolean(
                                            audioLinked[clip.id] || (clip.file && audioLinked[clip.file]) || (clip.name && audioLinked[clip.name]),
                                        );
                                        const bpmInfo = audioBpmMap?.[clip.id] || audioBpmMap?.[clip.file] || audioBpmMap?.[clip.name];
                                        return (
                                            <div key={clip.id} className="rounded border border-white/10 bg-black/35 p-2">
                                                <div className="flex items-center justify-between gap-1">
                                                    <span className="truncate text-[11px] font-medium text-white/90" title={clip.name}>
                                                        <StudioIcon glyph="🎵" className="mr-1" />{clip.name}
                                                    </span>
                                                    <div className="flex items-center gap-1">
                                                        {!isClipLinked && (
                                                            <button
                                                                type="button"
                                                                className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-200 hover:bg-amber-500/40"
                                                                onClick={() => (onRelinkAudioClip ? onRelinkAudioClip(track.id, clip) : onAddAudioFromPicker(track.id))}
                                                                title={t('audio.relink')}
                                                            >
                                                                {t('audio.relink')}
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            className="text-[10px] text-white/40 hover:text-red-300"
                                                            onClick={() => removeClip(track.id, clip.id)}
                                                            title={t('lib.delete')}
                                                        >
                                                            ✕
                                                        </button>
                                                    </div>
                                                </div>
                                                <p className="text-[9.5px] text-white/45">
                                                    {Number(clip.start || 0).toFixed(1)} s → {Number(clip.end || 0).toFixed(1)} s
                                                </p>
                                                {bpmInfo?.bpm > 0 && (
                                                    <div className="my-1 flex flex-wrap items-center justify-between gap-1 rounded border border-emerald-400/25 bg-emerald-500/[0.08] px-2 py-1 text-[9.5px]">
                                                        <span className="font-mono font-semibold text-emerald-200">
                                                            <StudioIcon glyph="⚡" className="mr-1" />{bpmInfo.bpm} BPM · {(bpmInfo.beats || []).length} beats
                                                        </span>
                                                        {syncBpmFn && (
                                                            <button
                                                                type="button"
                                                                onClick={() => syncBpmFn(bpmInfo, clip)}
                                                                className="rounded bg-emerald-400/25 px-1.5 py-0.5 font-semibold text-emerald-100 hover:bg-emerald-400/40"
                                                            >
                                                                {t('audio.syncBpm', { bpm: bpmInfo.bpm })}
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                                {isClipLinked && onExtractStems && !track.ghostTrigger && (
                                                    <button
                                                        type="button"
                                                        disabled={Boolean(stemExtractingClipId)}
                                                        onClick={() => onExtractStems(track, clip)}
                                                        className="mb-1.5 w-full rounded-md border border-fuchsia-400/45 bg-fuchsia-500/15 px-2 py-1 text-center text-[10px] font-semibold text-fuchsia-100 hover:bg-fuchsia-500/25 disabled:opacity-45"
                                                    >
                                                        {stemExtractingClipId === clip.id
                                                            ? tx('Séparation STFT en cours…', 'Separating STFT Stems…')
                                                            : t('audio.extractStems')}
                                                    </button>
                                                )}
                                                <SliderComponent
                                                    label="Clip Gain"
                                                    value={clip.gainDb ?? 0}
                                                    min={-48}
                                                    max={12}
                                                    step={0.5}
                                                    defaultValue={0}
                                                    format={(v) => formatDb(v)}
                                                    onChange={(v) => updateClip(track.id, clip.id, { gainDb: v }, `aclip:${clip.id}:gain`)}
                                                />
                                                <SliderComponent
                                                    label={tx('Vitesse / Pitch', 'Speed / Pitch')}
                                                    value={clip.speed ?? 1}
                                                    min={0.25}
                                                    max={2.5}
                                                    step={0.01}
                                                    defaultValue={1}
                                                    format={(v) => `×${Number(v).toFixed(2)}`}
                                                    onChange={(v) => updateClip(track.id, clip.id, { speed: v }, `aclip:${clip.id}:speed`)}
                                                />
                                                <div className="grid grid-cols-2 gap-2">
                                                    <SliderComponent
                                                        label="Fade-In (s)"
                                                        value={clip.fadeInSec ?? 0}
                                                        min={0}
                                                        max={Math.max(0.5, (clip.end - clip.start) / 2)}
                                                        step={0.05}
                                                        defaultValue={0}
                                                        onChange={(v) => updateClip(track.id, clip.id, { fadeInSec: v }, `aclip:${clip.id}:fi`)}
                                                    />
                                                    <SliderComponent
                                                        label="Fade-Out (s)"
                                                        value={clip.fadeOutSec ?? 0}
                                                        min={0}
                                                        max={Math.max(0.5, (clip.end - clip.start) / 2)}
                                                        step={0.05}
                                                        defaultValue={0}
                                                        onChange={(v) => updateClip(track.id, clip.id, { fadeOutSec: v }, `aclip:${clip.id}:fo`)}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}

                                    {(track.clips || []).length === 0 && (
                                        <p className="py-1 text-[10px] text-white/40">
                                            {tx('Aucun clip sur cette piste.', 'No audio clip on this track yet.')}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}

                {tracks.length === 0 && (
                    <div className="rounded-lg border border-dashed border-emerald-400/30 bg-emerald-500/[0.04] p-3 text-center">
                        <p className="text-[11.5px] font-medium text-emerald-200">{t('audio.noTracks')}</p>
                        <p className="mt-1 text-[10.5px] text-white/55">{t('audio.noTracksSub')}</p>
                        <button
                            type="button"
                            onClick={() => onAddAudioFromPicker(null)}
                            className="mt-2.5 rounded-md bg-emerald-400 px-3 py-1.5 text-[11px] font-bold text-[#071712] hover:bg-emerald-300"
                        >
                            {t('audio.importMusicCta')}
                        </button>
                    </div>
                )}
            </div>

            <div className="flex items-center justify-between border-t border-white/10 px-3 py-1.5 text-[10px] text-white/45">
                <span>48 kHz Stereo · MP4 AAC</span>
                <button type="button" onClick={onOpenTimeline} className="text-emerald-300 hover:underline">
                    {t('play.timeline')}
                </button>
            </div>
        </>
    );
}

/**
 * Right Sidebar content in Audio Effects mode (Kaona Audio Studio).
 */
export function AudioEffectsSidebarContent({
    project,
    onUpdateProject,
    selectedAudioTarget = 'master',
    onSelectAudioTarget,
    openAudioFxId,
    onSelectOpenAudioFx,
    timeShown = 0,
    SliderComponent,
    ChoiceComponent,
    btnCls,
    iconBtn,
}) {
    const { t, tx, trLabel, trAudioCategory } = useI18n();
    const tracks = Array.isArray(project.audioTracks) ? project.audioTracks : [];
    const targetTrack = selectedAudioTarget !== 'master'
        ? tracks.find((tr) => tr.id === selectedAudioTarget) || null
        : null;
    const effectiveTarget = targetTrack ? targetTrack.id : 'master';
    const targetLabel = targetTrack ? targetTrack.name : 'MASTER BUS';

    const fxList = useMemo(() => {
        if (effectiveTarget === 'master') {
            return Array.isArray(project.masterAudioEffects) ? project.masterAudioEffects : [];
        }
        return Array.isArray(targetTrack?.effects) ? targetTrack.effects : [];
    }, [effectiveTarget, project.masterAudioEffects, targetTrack]);

    const updateFxList = (updater, histKey = null) => {
        onUpdateProject((p) => {
            if (effectiveTarget === 'master') {
                const cur = Array.isArray(p.masterAudioEffects) ? p.masterAudioEffects : [];
                return { ...p, masterAudioEffects: updater(cur) };
            }
            return {
                ...p,
                audioTracks: (p.audioTracks || []).map((tr) => (
                    tr.id === effectiveTarget
                        ? { ...tr, effects: updater(Array.isArray(tr.effects) ? tr.effects : []) }
                        : tr
                )),
            };
        }, histKey);
    };

    const addAudioFx = (type) => {
        const fx = newAudioEffect(type, true);
        if (!fx) return;
        updateFxList((list) => [...list, fx]);
        onSelectOpenAudioFx(fx.id);
    };

    const addSignatureChain = (chainId) => {
        updateFxList((list) => {
            const next = appendSignatureAudioChain(list, chainId);
            if (next.length > list.length) {
                onSelectOpenAudioFx(next[next.length - 1].id);
            }
            return next;
        });
    };

    const patchFx = (fxId, patch, histKey = null) => {
        updateFxList(
            (list) => list.map((item) => (item.id === fxId ? { ...item, ...patch } : item)),
            histKey,
        );
    };

    const patchFxParam = (fxId, key, val) => {
        updateFxList(
            (list) => list.map((item) => (
                item.id === fxId
                    ? { ...item, params: { ...(item.params || {}), [key]: val } }
                    : item
            )),
            `afx:${fxId}:${key}`,
        );
    };

    const moveFx = (idx, toIdx) => {
        updateFxList((list) => {
            if (toIdx < 0 || toIdx >= list.length) return list;
            const copy = list.slice();
            const [picked] = copy.splice(idx, 1);
            copy.splice(toIdx, 0, picked);
            return copy;
        });
    };

    const groups = useMemo(
        () => AUDIO_FX_CATEGORIES.map((c) => ({
            ...c,
            types: AUDIO_FX_TYPES.filter((item) => item.category === c.id),
        })),
        [],
    );

    return (
        <>
            <header className="space-y-1.5 border-b border-white/10 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                        <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-300">{t('audio.fxTitle')}</h2>
                        <span className="rounded bg-sky-400/20 px-1.5 py-0.5 text-[9px] font-semibold text-sky-200">
                            {targetLabel}
                        </span>
                    </div>
                    <select
                        className="max-w-[54%] rounded-md border border-emerald-400/40 bg-[#0c1815] px-1.5 py-1 text-[11px] text-emerald-100"
                        value=""
                        aria-label={t('audio.addAudioFx')}
                        onChange={(e) => {
                            if (!e.target.value) return;
                            addAudioFx(e.target.value);
                        }}
                    >
                        <option value="">{t('audio.addAudioFx')}</option>
                        {groups.map((g) => (
                            <optgroup key={g.id} label={trAudioCategory(g.id, g.label)}>
                                {g.types.map((d) => (
                                    <option key={d.type} value={d.type}>
                                        {d.model} · {trLabel(d.name)}
                                    </option>
                                ))}
                            </optgroup>
                        ))}
                    </select>
                </div>

                {/* Target selector (MASTER or Track) */}
                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="mr-1 text-[9.5px] text-white/45">{t('audio.target')}</span>
                    <button
                        type="button"
                        onClick={() => onSelectAudioTarget('master')}
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                            effectiveTarget === 'master'
                                ? 'bg-sky-400 text-[#06131c]'
                                : 'bg-white/10 text-white/70 hover:bg-white/15 hover:text-white'
                        }`}
                    >
                        MASTER ({(project.masterAudioEffects || []).length})
                    </button>
                    {tracks.map((tr, i) => (
                        <button
                            key={tr.id}
                            type="button"
                            onClick={() => onSelectAudioTarget(tr.id)}
                            className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                effectiveTarget === tr.id
                                    ? 'bg-emerald-400 text-[#061812]'
                                    : 'bg-white/10 text-white/70 hover:bg-white/15 hover:text-white'
                            }`}
                        >
                            {tr.name || `Audio ${i + 1}`} ({(tr.effects || []).length})
                        </button>
                    ))}
                </div>

                {/* 1-Click Signature Chains */}
                <div className="pt-0.5">
                    <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-white/40">
                        {t('audio.signatureChains')}
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                        {AUDIO_SIGNATURE_CHAINS.map((chain) => (
                            <button
                                key={chain.id}
                                type="button"
                                onClick={() => addSignatureChain(chain.id)}
                                className="flex items-center justify-between rounded border border-white/12 bg-white/[0.04] px-2 py-1 text-left text-[10px] font-semibold text-white/85 hover:border-emerald-400/50 hover:bg-emerald-500/15"
                                title={chain.description}
                            >
                                <span className="truncate">{chain.name}</span>
                                <span
                                    className="ml-1 shrink-0 rounded px-1 py-0.2 text-[8px] font-bold"
                                    style={{ background: `${chain.accent}25`, color: chain.accent }}
                                >
                                    {chain.badge}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            </header>

            <ol className="min-h-0 flex-1 overflow-y-auto p-1.5">
                {fxList.map((fx, i) => {
                    const def = AUDIO_FX_BY_TYPE[fx.type];
                    if (!def) return null;
                    const open = openAudioFxId === fx.id;

                    return (
                        <li
                            key={fx.id}
                            className={`relative mb-1.5 rounded-lg border transition-colors ${
                                open ? 'border-emerald-400/40 bg-white/[0.045]' : 'border-white/10 bg-white/[0.02]'
                            }`}
                            style={fx.recipeColor ? { borderLeftWidth: '3px', borderLeftColor: fx.recipeColor } : undefined}
                        >
                            <div className="flex items-center gap-1 px-2 py-1.5">
                                <button
                                    type="button"
                                    onClick={() => onSelectOpenAudioFx(open ? null : fx.id)}
                                    className="text-[10px] text-white/50 hover:text-white"
                                    aria-label={trLabel(def.name)}
                                >
                                    {open ? '▾' : '▸'}
                                </button>
                                <input
                                    type="checkbox"
                                    className="accent-emerald-400"
                                    checked={fx.enabled !== false}
                                    onChange={(e) => patchFx(fx.id, { enabled: e.target.checked })}
                                    aria-label={trLabel(def.name)}
                                />
                                <span
                                    className="rounded px-1 py-0.2 font-mono text-[9px] font-bold"
                                    style={{ background: `${def.accent}25`, color: def.accent }}
                                >
                                    {def.model}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => onSelectOpenAudioFx(open ? null : fx.id)}
                                    className={`min-w-0 flex-1 truncate text-left text-[11.5px] font-medium ${
                                        fx.enabled !== false ? 'text-white' : 'text-white/40'
                                    }`}
                                >
                                    {trLabel(def.name)}
                                    {fx.enabled !== false && (fx.mix ?? 1) < 1 && (
                                        <span className="ml-1 text-[9.5px] text-white/45">{Math.round((fx.mix ?? 1) * 100)}%</span>
                                    )}
                                </button>
                                {fx.recipeName && (
                                    <span
                                        className="rounded bg-white/10 px-1 py-0.5 text-[8.5px] text-white/60"
                                        title={fx.recipeName}
                                    >
                                        {fx.recipeName}
                                    </span>
                                )}
                                <button
                                    type="button"
                                    className={iconBtn}
                                    disabled={i === 0}
                                    onClick={() => moveFx(i, i - 1)}
                                    title="↑"
                                >
                                    ↑
                                </button>
                                <button
                                    type="button"
                                    className={iconBtn}
                                    disabled={i === fxList.length - 1}
                                    onClick={() => moveFx(i, i + 1)}
                                    title="↓"
                                >
                                    ↓
                                </button>
                                <button
                                    type="button"
                                    className={`${iconBtn} hover:text-red-300`}
                                    onClick={() => updateFxList((list) => list.filter((x) => x.id !== fx.id))}
                                    title={t('lib.delete')}
                                >
                                    ✕
                                </button>
                            </div>

                            {open && (
                                <div className="border-t border-white/10 px-2.5 pb-2.5 pt-1.5">
                                    <p className="pb-1 text-[10px] text-white/50">{def.blurb}</p>

                                    {def.customUI === 'eqCurve' && <Eq3ResponseCurve params={fx.params} />}
                                    {def.customUI === 'pumpCurve' && <Pump4CurveVisualizer params={fx.params} timeShown={timeShown} />}
                                    {def.customUI === 'gatePattern' && <Gate16PatternGrid params={fx.params} timeShown={timeShown} tx={tx} />}

                                    <SliderComponent
                                        label="Dry / Wet Mix"
                                        value={fx.mix ?? def.defaultMix ?? 1}
                                        min={0}
                                        max={1}
                                        step={0.01}
                                        defaultValue={def.defaultMix ?? 1}
                                        format={(v) => `${Math.round(v * 100)} %`}
                                        onChange={(v) => patchFx(fx.id, { mix: v }, `afx:${fx.id}:mix`)}
                                    />

                                    {def.params.map((prm) => {
                                        const val = fx.params?.[prm.key] ?? prm.value;
                                        if (prm.options) {
                                            return (
                                                <ChoiceComponent
                                                    key={prm.key}
                                                    label={trLabel(prm.label)}
                                                    value={val}
                                                    options={prm.options.map((o, oi) => ({ value: oi, label: trLabel(o) }))}
                                                    onChange={(v) => patchFxParam(fx.id, prm.key, Number(v))}
                                                />
                                            );
                                        }
                                        return (
                                            <SliderComponent
                                                key={prm.key}
                                                label={trLabel(prm.label)}
                                                value={val}
                                                min={prm.min}
                                                max={prm.max}
                                                step={prm.step}
                                                defaultValue={prm.value}
                                                onChange={(v) => patchFxParam(fx.id, prm.key, v)}
                                            />
                                        );
                                    })}

                                    <div className="mt-2 flex items-center justify-between">
                                        <button
                                            type="button"
                                            className={btnCls}
                                            onClick={() => {
                                                const reset = newAudioEffect(fx.type, true);
                                                if (reset) patchFx(fx.id, { mix: reset.mix, params: reset.params });
                                            }}
                                        >
                                            {t('audio.factoryReset')}
                                        </button>
                                        {fx.recipeId && (
                                            <button
                                                type="button"
                                                className="text-[10px] text-red-300/80 hover:underline"
                                                onClick={() => updateFxList((list) => list.filter((x) => x.recipeId !== fx.recipeId))}
                                            >
                                                {t('audio.removeRecipe')}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}
                        </li>
                    );
                })}

                {fxList.length === 0 && (
                    <li className="rounded-lg border border-dashed border-white/10 p-3 text-center text-[11px] text-white/45">
                        <strong className="text-white/80">{t('audio.noFx', { target: targetLabel })}</strong>
                        <br />
                        <span>{t('audio.noFxSub')}</span>
                    </li>
                )}
            </ol>

            <p className="border-t border-white/10 px-3 py-1.5 text-[10px] text-white/40">
                {t('audio.serialHint')}
            </p>
        </>
    );
}
