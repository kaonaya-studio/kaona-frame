'use client';

// Kaona Create v1.7.0 Studio Inspector Panels & Modals:
// 1. Camera25DPanel            — Virtual 2.5D Multiplane Camera, Z-Parallax & Vogel Bokeh DOF
// 2. LyricsInspectorPanel      — Kinetic Lyrics & Subtitles (.SRT / .VTT / .LRC, Tap-Timing, 6 Styles)
// 3. VisualizerInspectorPanel  — Dedicated GPU Oscilloscope / YouTube Radial Vinyl / Spotify Canvas
// 4. LiveSourcePickerModal & LiveLayerInspector — Window / YouTube Tab / HDMI / Webcam + Clip Recorder
// 5. LayerCompositingAndTimePanel — Z-Depth, Track Mattes, Chroma Key Pro & Optical Flow Speed Ramps

import { useEffect, useMemo, useRef, useState } from 'react';
import {
    CAMERA_AUTOMATABLE_PARAMS,
    DEFAULT_CAMERA_25D,
    normalizeCamera25D,
} from './camera25d';
import {
    LYRIC_STYLES,
    LYRIC_TRANSITIONS,
    parseSubtitlesText,
    serializeCuesToLrc,
    serializeCuesToSrt,
} from './lyricsEngine';
import { FontPickerControl } from './StudioV19Panels';
import { VISUALIZER_MODES } from './visualizerEngine';
import {
    POSTERIZE_FPS_PRESETS,
    SPEED_RAMP_PRESETS,
    TRACK_MATTE_MODES,
    applySpeedRampPreset,
} from './timeline';
import {
    listDesktopCaptureSources,
    listLiveMediaDevices,
} from './liveSourceManager';
import { KeyframeControls, AudioModPanel } from './StudioProControls';
import { useI18n } from './i18n';
import { StudioIcon } from './StudioIcon.js';

function CompactRange({ label, value, min, max, step = 0.01, format, onChange, rightSlot = null }) {
    const shown = format ? format(value) : Number(value).toFixed(2);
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
                value={Number.isFinite(value) ? value : min}
                onChange={(e) => onChange(Number(e.target.value))}
                className="eh-range block w-full accent-(--k-accent)"
            />
        </div>
    );
}

// ---------------------------------------------------------------------------
// 1. Virtual 2.5D Multiplane Camera & Bokeh DOF Popover
// ---------------------------------------------------------------------------
export function Camera25DPanel({
    camera,
    loop = 12,
    timeShown = 0,
    audioTracks = [],
    liveAudioBands = {},
    bandsTimeline = null,
    cameraGizmoActive = false,
    onToggleCameraGizmo,
    onUpdateCamera,
    onSeek,
    onClose,
}) {
    const { t, tx, trLabel } = useI18n();
    const cam = useMemo(() => normalizeCamera25D(camera), [camera]);

    const patchCam = (patch) => {
        onUpdateCamera((prev) => ({
            ...normalizeCamera25D(prev),
            ...(typeof patch === 'function' ? patch(normalizeCamera25D(prev)) : patch),
        }));
    };

    const resetCam = () => {
        onUpdateCamera(() => ({ ...DEFAULT_CAMERA_25D, enabled: true }));
    };

    const soundKeyTargets = useMemo(
        () => CAMERA_AUTOMATABLE_PARAMS.map((p) => ({ value: p.key, label: trLabel(p.label) })),
        [trLabel],
    );

    return (
        <div className="w-[340px] max-w-[92vw] rounded-xl border border-white/15 bg-(--k-surface)/95 p-3 text-xs text-white shadow-2xl backdrop-blur-xl">
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                <div className="flex items-center gap-2">
                    <span className="text-sm"><StudioIcon glyph="🎥" /></span>
                    <div>
                        <div className="text-[11px] font-bold tracking-wide text-white">
                            {t('camera.title')}
                        </div>
                        <div className="text-[9.5px] text-white/45">
                            {tx('Parallaxe Z multi-plan, Shake 16mm & Bokeh Vogel', 'Multiplane Z-parallax, 16mm Shake & Vogel Bokeh')}
                        </div>
                    </div>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={() => patchCam({ enabled: !cam.enabled })}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                            cam.enabled
                                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                                : 'border-white/15 bg-white/5 text-white/55 hover:text-white'
                        }`}
                    >
                        {cam.enabled ? tx('Active', 'On') : tx('Désactivée', 'Off')}
                    </button>
                    {onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded px-1.5 py-0.5 text-white/45 hover:bg-white/10 hover:text-white"
                            aria-label="Close"
                        >
                            ✕
                        </button>
                    )}
                </div>
            </div>

            <div className="mb-2 flex flex-wrap items-center gap-1.5">
                {onToggleCameraGizmo && (
                    <button
                        type="button"
                        onClick={() => {
                            if (!cam.enabled) patchCam({ enabled: true });
                            onToggleCameraGizmo();
                        }}
                        className={`flex-1 rounded-md border px-2 py-1 text-[10px] font-semibold transition ${
                            cameraGizmoActive
                                ? 'border-amber-300/70 bg-amber-400/20 text-amber-100'
                                : 'border-white/15 bg-white/5 text-white/75 hover:border-white/35 hover:text-white'
                        }`}
                    >
                        {cameraGizmoActive
                            ? tx('Manipulation Canevas Active', 'Stage Drag Active')
                            : tx('Manipuler sur le Canevas', 'Drag Camera on Stage')}
                    </button>
                )}
                <button
                    type="button"
                    onClick={resetCam}
                    className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10px] text-white/65 hover:border-white/35 hover:text-white"
                >
                    ↺ {tx('Reset', 'Reset')}
                </button>
            </div>

            <div className="max-h-[62vh] space-y-2.5 overflow-y-auto pr-1">
                <div className="rounded-lg border border-white/10 bg-black/35 p-2 space-y-2">
                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-cyan-300/90">
                        {tx('Position, Objectif & Parallaxe', 'Position, Lens & Parallax')}
                    </div>
                    <CompactRange
                        label={tx('Panoramique X', 'Pan X')}
                        value={cam.x}
                        min={-1}
                        max={1}
                        step={0.01}
                        format={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
                        onChange={(x) => patchCam({ enabled: true, x })}
                        rightSlot={(
                            <KeyframeControls
                                entity={cam}
                                paramKey="x"
                                currentValue={cam.x}
                                timeShown={timeShown}
                                onUpdateEntity={onUpdateCamera}
                                onSeek={onSeek}
                            />
                        )}
                    />
                    <CompactRange
                        label={tx('Panoramique Y', 'Pan Y')}
                        value={cam.y}
                        min={-1}
                        max={1}
                        step={0.01}
                        format={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
                        onChange={(y) => patchCam({ enabled: true, y })}
                        rightSlot={(
                            <KeyframeControls
                                entity={cam}
                                paramKey="y"
                                currentValue={cam.y}
                                timeShown={timeShown}
                                onUpdateEntity={onUpdateCamera}
                                onSeek={onSeek}
                            />
                        )}
                    />
                    <CompactRange
                        label={tx('Zoom Optique', 'Optical Zoom')}
                        value={cam.zoom}
                        min={0.35}
                        max={3.5}
                        step={0.01}
                        format={(v) => `${Number(v).toFixed(2)}×`}
                        onChange={(zoom) => patchCam({ enabled: true, zoom })}
                        rightSlot={(
                            <KeyframeControls
                                entity={cam}
                                paramKey="zoom"
                                currentValue={cam.zoom}
                                timeShown={timeShown}
                                onUpdateEntity={onUpdateCamera}
                                onSeek={onSeek}
                            />
                        )}
                    />
                    <CompactRange
                        label={tx('Inclinaison (Dutch Roll)', 'Dutch Roll')}
                        value={cam.roll}
                        min={-90}
                        max={90}
                        step={0.5}
                        format={(v) => `${Number(v).toFixed(1)}°`}
                        onChange={(roll) => patchCam({ enabled: true, roll })}
                        rightSlot={(
                            <KeyframeControls
                                entity={cam}
                                paramKey="roll"
                                currentValue={cam.roll}
                                timeShown={timeShown}
                                onUpdateEntity={onUpdateCamera}
                                onSeek={onSeek}
                            />
                        )}
                    />
                    <CompactRange
                        label={tx('Intensité Parallaxe Z', 'Z-Parallax Strength')}
                        value={cam.parallaxStrength}
                        min={0}
                        max={2}
                        step={0.05}
                        format={(v) => `${Math.round(v * 100)}%`}
                        onChange={(parallaxStrength) => patchCam({ enabled: true, parallaxStrength })}
                    />
                </div>

                <div className="rounded-lg border border-white/10 bg-black/35 p-2 space-y-2">
                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-purple-300/90">
                        {tx('Flou de Profondeur (DOF Bokeh)', 'Depth of Field (Bokeh Blur)')}
                    </div>
                    <CompactRange
                        label={tx('Distance de Mise au Point (Focus Z)', 'Focus Plane Z')}
                        value={cam.focusZ}
                        min={-1}
                        max={1}
                        step={0.01}
                        format={(v) => (v < -0.05 ? `${v.toFixed(2)} (${tx('Proche', 'Near')})` : v > 0.05 ? `+${v.toFixed(2)} (${tx('Loin', 'Far')})` : '0.00')}
                        onChange={(focusZ) => patchCam({ enabled: true, focusZ })}
                        rightSlot={(
                            <KeyframeControls
                                entity={cam}
                                paramKey="focusZ"
                                currentValue={cam.focusZ}
                                timeShown={timeShown}
                                onUpdateEntity={onUpdateCamera}
                                onSeek={onSeek}
                            />
                        )}
                    />
                    <CompactRange
                        label={tx('Ouverture / Intensité Bokeh', 'Aperture / Bokeh Blur')}
                        value={cam.dofStrength}
                        min={0}
                        max={1}
                        step={0.01}
                        format={(v) => `${Math.round(v * 100)}%`}
                        onChange={(dofStrength) => patchCam({ enabled: true, dofStrength })}
                        rightSlot={(
                            <KeyframeControls
                                entity={cam}
                                paramKey="dofStrength"
                                currentValue={cam.dofStrength}
                                timeShown={timeShown}
                                onUpdateEntity={onUpdateCamera}
                                onSeek={onSeek}
                            />
                        )}
                    />
                </div>

                <div className="rounded-lg border border-white/10 bg-black/35 p-2 space-y-2">
                    <div className="text-[9.5px] font-bold uppercase tracking-wider text-amber-300/90">
                        {tx('Mouvement Organique (16mm Shake & Orbit)', 'Organic Motion (16mm Shake & Orbit)')}
                    </div>
                    <CompactRange
                        label={tx('Shake Caméra Épaule 16mm', '16mm Handheld Shake')}
                        value={cam.shakeAmount}
                        min={0}
                        max={1}
                        step={0.01}
                        format={(v) => `${Math.round(v * 100)}%`}
                        onChange={(shakeAmount) => patchCam({ enabled: true, shakeAmount })}
                        rightSlot={(
                            <KeyframeControls
                                entity={cam}
                                paramKey="shakeAmount"
                                currentValue={cam.shakeAmount}
                                timeShown={timeShown}
                                onUpdateEntity={onUpdateCamera}
                                onSeek={onSeek}
                            />
                        )}
                    />
                    {cam.shakeAmount > 0.005 && (
                        <CompactRange
                            label={tx('Fréquence Shake (Hz)', 'Shake Frequency (Hz)')}
                            value={cam.shakeSpeed}
                            min={0.2}
                            max={6}
                            step={0.1}
                            format={(v) => `${v.toFixed(1)} Hz`}
                            onChange={(shakeSpeed) => patchCam({ shakeSpeed })}
                        />
                    )}
                    <CompactRange
                        label={tx('Rayon Auto-Orbit', 'Auto-Orbit Radius')}
                        value={cam.orbitAmount}
                        min={0}
                        max={1}
                        step={0.01}
                        format={(v) => `${Math.round(v * 100)}%`}
                        onChange={(orbitAmount) => patchCam({ enabled: true, orbitAmount })}
                    />
                    {cam.orbitAmount > 0.005 && (
                        <CompactRange
                            label={tx('Période d’Orbite', 'Orbit Period')}
                            value={cam.orbitPeriod || loop}
                            min={1}
                            max={Math.max(30, Math.round(loop * 2))}
                            step={0.5}
                            format={(v) => `${v.toFixed(1)}s`}
                            onChange={(orbitPeriod) => patchCam({ orbitPeriod })}
                        />
                    )}
                </div>

                <AudioModPanel
                    entity={cam}
                    entityKind="camera"
                    targetOptions={soundKeyTargets}
                    defaultTarget="zoom"
                    liveAudioBands={liveAudioBands}
                    bandsTimeline={bandsTimeline}
                    loop={loop}
                    audioTracks={audioTracks}
                    timeShown={timeShown}
                    onSeek={onSeek}
                    onChangeEntity={(patch) => patchCam({ enabled: true, ...patch })}
                />
            </div>
        </div>
    );
}

// ---------------------------------------------------------------------------
// 2. Kinetic Lyrics & Subtitles Inspector (kind === 'lyrics')
// ---------------------------------------------------------------------------
export function LyricsInspectorPanel({
    layer,
    loop = 12,
    timeShown = 0,
    onPatchLayer,
    onSeek,
    onOpenAutoCaptions = null,
}) {
    const { tx, trLabel } = useI18n();
    const fileInputRef = useRef(null);
    const [rawDraft, setRawDraft] = useState('');
    const [tapCursor, setTapCursor] = useState(0);
    const [speechStatus, setSpeechStatus] = useState(null);

    const cues = useMemo(() => (Array.isArray(layer.cues) ? layer.cues : []), [layer.cues]);

    useEffect(() => {
        if (typeof window !== 'undefined' && typeof window.kaonaCreateDesktop?.getKaonaSpeechStatus === 'function') {
            window.kaonaCreateDesktop.getKaonaSpeechStatus().then(setSpeechStatus).catch(() => {});
        }
    }, []);

    const handleImportSubtitleFile = async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        const text = await f.text();
        const parsed = parseSubtitlesText(text, loop);
        if (parsed.length > 0) {
            onPatchLayer({
                cues: parsed,
                lyricsRaw: parsed.map((c) => c.text).join('\n'),
                name: f.name.replace(/\.[^.]+$/, '') || layer.name,
            });
            setTapCursor(0);
        }
    };

    const handleExportSrt = () => {
        const srt = serializeCuesToSrt(cues);
        if (!srt) return;
        const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(layer.name || 'lyrics').replace(/[^a-zA-Z0-9_-]+/g, '_')}.srt`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    };

    const handleExportLrc = () => {
        const lrc = serializeCuesToLrc(cues, { title: layer.name || 'Lyrics' });
        if (!lrc) return;
        const blob = new Blob([lrc], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(layer.name || 'lyrics').replace(/[^a-zA-Z0-9_-]+/g, '_')}.lrc`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    };

    const applyRawTextToCues = () => {
        const src = rawDraft.trim() || String(layer.lyricsRaw || '').trim();
        if (!src) return;
        const parsed = parseSubtitlesText(src, loop);
        onPatchLayer({
            cues: parsed,
            lyricsRaw: parsed.map((c) => c.text).join('\n'),
        });
        setTapCursor(0);
    };

    const handleTapCueAtPlayhead = () => {
        if (!cues.length) return;
        const idx = Math.min(cues.length - 1, Math.max(0, tapCursor));
        const tNow = Math.max(0, Math.min(loop - 0.05, Number(timeShown) || 0));
        const nextCues = cues.map((c, i) => {
            if (i === idx - 1 && c.end > tNow) {
                return { ...c, end: Math.max(c.start + 0.12, tNow - 0.02) };
            }
            if (i === idx) {
                const dur = Math.max(0.6, (c.end || 0) - (c.start || 0), 1.8);
                const newEnd = Math.min(loop, tNow + dur);
                const words = c.text.split(/\s+/).filter(Boolean).map((w, wi, arr) => ({
                    word: w,
                    start: tNow + (wi / arr.length) * (newEnd - tNow),
                    end: tNow + ((wi + 1) / arr.length) * (newEnd - tNow),
                }));
                return { ...c, start: tNow, end: newEnd, words };
            }
            return c;
        });
        onPatchLayer({ cues: nextCues });
        setTapCursor((idx + 1) % cues.length);
    };

    return (
        <div className="mt-2 space-y-2 rounded-lg border border-fuchsia-400/25 bg-fuchsia-950/15 p-2">
            <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-200">
                    <StudioIcon glyph="🎤" className="mr-1" />{tx('Moteur Paroles & Sous-Titres Cinétiques', 'Kinetic Lyrics & Subtitles Engine')}
                </span>
                <div className="flex items-center gap-1">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".srt,.vtt,.lrc,.txt"
                        onChange={handleImportSubtitleFile}
                        className="hidden"
                    />
                    <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded border border-fuchsia-300/40 bg-fuchsia-400/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-fuchsia-100 hover:bg-fuchsia-400/25"
                    >
                        {tx('Importer .SRT/.LRC/.VTT', 'Import .SRT/.LRC/.VTT')}
                    </button>
                    {cues.length > 0 && (
                        <>
                            <button
                                type="button"
                                onClick={handleExportSrt}
                                className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[9.5px] text-white/75 hover:text-white"
                                title={tx('Exporter les sous-titres synchronisés en .SRT', 'Export synced subtitles as .SRT')}
                            >
                                ⬇ .SRT
                            </button>
                            <button
                                type="button"
                                onClick={handleExportLrc}
                                className="rounded border border-cyan-400/30 bg-cyan-500/10 px-1.5 py-0.5 text-[9.5px] text-cyan-200 hover:text-white"
                                title={tx('Exporter les paroles mot-par-mot en .LRC Karaoké', 'Export word-synced karaoke .LRC')}
                            >
                                ⬇ .LRC
                            </button>
                        </>
                    )}
                </div>
            </div>

            {onOpenAutoCaptions && (
                <button
                    type="button"
                    onClick={onOpenAutoCaptions}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-fuchsia-400/50 bg-gradient-to-r from-fuchsia-500/25 to-indigo-500/25 px-2.5 py-1.5 text-[10.5px] font-bold text-white shadow hover:from-fuchsia-500/35 hover:to-indigo-500/35"
                >
                    <span><StudioIcon glyph="🎙" /></span>
                    <span>{tx('Sous-Titres Auto IA & Alignement Voix', 'AI Auto-Captions & Vocal Sync')}</span>
                </button>
            )}

            <FontPickerControl
                label={tx('Police Typographique (.TTF / .OTF / PC)', 'Font Family (.TTF / .OTF / System)')}
                value={layer.fontFamily || 'Inter, system-ui, sans-serif'}
                onChange={(fontFamily) => onPatchLayer({ fontFamily })}
            />

            {speechStatus?.available && (
                <div className="flex items-center justify-between rounded border border-emerald-400/30 bg-emerald-500/10 px-2 py-1 text-[9.5px] text-emerald-200">
                    <span><StudioIcon glyph="🎙" className="mr-1" />Kaona Flow ({speechStatus.model}) {tx('prêt localement', 'ready locally')}</span>
                </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
                <label className="block text-[9.5px] text-white/60">
                    {tx('Style Cinétique', 'Motion Style')}
                    <select
                        value={layer.lyricStyle || 'popWord'}
                        onChange={(e) => onPatchLayer({ lyricStyle: e.target.value })}
                        className="mt-0.5 w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[10px] text-white"
                    >
                        {LYRIC_STYLES.map((s) => (
                            <option key={s.id} value={s.id}>{trLabel(s.label)}</option>
                        ))}
                    </select>
                </label>
                <label className="block text-[9.5px] text-white/60">
                    {tx('Transition d’entrée', 'Entry Transition')}
                    <select
                        value={layer.lyricTransition || 'slideUp'}
                        onChange={(e) => onPatchLayer({ lyricTransition: e.target.value })}
                        className="mt-0.5 w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[10px] text-white"
                    >
                        {LYRIC_TRANSITIONS.map((tr) => (
                            <option key={tr.id} value={tr.id}>{trLabel(tr.label)}</option>
                        ))}
                    </select>
                </label>
            </div>

            <div className="grid grid-cols-3 gap-1.5 items-center">
                <label className="flex items-center gap-1 text-[9.5px] text-white/65">
                    <input
                        type="color"
                        value={layer.textColor || '#ffffff'}
                        onChange={(e) => onPatchLayer({ textColor: e.target.value })}
                        className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
                    />
                    <span>{tx('Texte', 'Text')}</span>
                </label>
                <label className="flex items-center gap-1 text-[9.5px] text-white/65">
                    <input
                        type="color"
                        value={layer.accentColor || '#f472b6'}
                        onChange={(e) => onPatchLayer({ accentColor: e.target.value })}
                        className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
                    />
                    <span>{tx('Mot actif', 'Active')}</span>
                </label>
                <label className="flex items-center gap-1 text-[9.5px] text-white/65">
                    <input
                        type="checkbox"
                        checked={Boolean(layer.uppercase)}
                        onChange={(e) => onPatchLayer({ uppercase: e.target.checked })}
                    />
                    <span>{tx('MAJUSCULES', 'UPPERCASE')}</span>
                </label>
            </div>

            <CompactRange
                label={tx('Taille Typo', 'Font Size')}
                value={layer.fontSize ?? 0.062}
                min={0.025}
                max={0.16}
                step={0.002}
                format={(v) => `${Math.round(v * 1000)} pt`}
                onChange={(fontSize) => onPatchLayer({ fontSize })}
            />
            <CompactRange
                label={tx('Position Verticale', 'Vertical Position')}
                value={layer.posY ?? 0.8}
                min={0.12}
                max={0.92}
                step={0.01}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(posY) => onPatchLayer({ posY })}
            />
            <CompactRange
                label={tx('Fond Cartouche', 'Pill Backdrop')}
                value={layer.pillBgOpacity ?? 0.42}
                min={0}
                max={0.95}
                step={0.02}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(pillBgOpacity) => onPatchLayer({ pillBgOpacity })}
            />
            <div className="flex items-center gap-2">
                <div className="flex-1">
                    <CompactRange
                        label={tx('Contour Texte (Stroke)', 'Text Outline Stroke')}
                        value={layer.strokeWidth ?? 0}
                        min={0}
                        max={16}
                        step={0.5}
                        format={(v) => `${Number(v).toFixed(1)} px`}
                        onChange={(strokeWidth) => onPatchLayer({ strokeWidth })}
                    />
                </div>
                <input
                    type="color"
                    value={layer.strokeColor || '#000000'}
                    onChange={(e) => onPatchLayer({ strokeColor: e.target.value })}
                    title={tx('Couleur du contour', 'Stroke color')}
                    className="h-6 w-7 shrink-0 cursor-pointer rounded border border-white/20 bg-transparent"
                />
            </div>

            {cues.length > 0 && (
                <div className="space-y-1 rounded border border-white/10 bg-black/45 p-1.5">
                    <div className="flex items-center justify-between gap-1">
                        <span className="text-[9.5px] text-white/60">
                            {cues.length} {tx('lignes synchronisées', 'synced lines')}
                        </span>
                        <button
                            type="button"
                            onClick={handleTapCueAtPlayhead}
                            className="rounded border border-amber-300/45 bg-amber-400/15 px-2 py-0.5 text-[9.5px] font-semibold text-amber-100 hover:bg-amber-400/25"
                            title={tx('Placer la ligne suivante exactement au timecode actuel pendant la lecture', 'Stamp next lyric line at current playhead time')}
                        >
                            <StudioIcon glyph="⏱" className="mr-1" />{tx('Tap-Sync Ligne', 'Tap-Sync Line')} #{tapCursor + 1} @ {timeShown.toFixed(2)}s
                        </button>
                    </div>
                    <div className="max-h-28 space-y-0.5 overflow-y-auto pr-0.5">
                        {cues.map((cue, idx) => {
                            const isNow = timeShown >= cue.start && timeShown <= cue.end;
                            const isNextTap = idx === tapCursor;
                            return (
                                <button
                                    key={cue.id || idx}
                                    type="button"
                                    onClick={() => {
                                        setTapCursor(idx);
                                        onSeek?.(cue.start);
                                    }}
                                    className={`flex w-full items-center justify-between gap-1.5 rounded px-1.5 py-0.5 text-left text-[9.5px] transition ${
                                        isNow
                                            ? 'bg-fuchsia-500/25 text-white font-semibold'
                                            : isNextTap
                                                ? 'bg-amber-400/10 text-amber-100'
                                                : 'text-white/65 hover:bg-white/5 hover:text-white'
                                    }`}
                                >
                                    <span className="font-mono text-[8.5px] text-white/45 shrink-0">
                                        {cue.start.toFixed(1)}s
                                    </span>
                                    <span className="truncate flex-1">{cue.text}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            <details className="rounded border border-white/10 bg-black/35 p-1.5">
                <summary className="cursor-pointer text-[9.5px] font-semibold text-white/70 hover:text-white">
                    ✎ {tx('Coller / Éditer du texte ou .SRT/.LRC brut', 'Paste / Edit raw lyrics or .SRT/.LRC')}
                </summary>
                <div className="mt-1.5 space-y-1">
                    <textarea
                        rows={4}
                        value={rawDraft || layer.lyricsRaw || ''}
                        onChange={(e) => setRawDraft(e.target.value)}
                        placeholder={tx('Colle ici tes paroles (1 phrase par ligne) ou un fichier .SRT / .LRC…', 'Paste lyrics (1 line per phrase) or .SRT / .LRC content…')}
                        className="w-full rounded border border-white/15 bg-black/70 p-1.5 font-mono text-[10px] text-white"
                    />
                    <button
                        type="button"
                        onClick={applyRawTextToCues}
                        className="w-full rounded border border-fuchsia-400/40 bg-fuchsia-500/20 py-1 text-[10px] font-semibold text-fuchsia-100 hover:bg-fuchsia-500/30"
                    >
                        {tx('Générer / Répartir les Sous-Titres sur la Boucle', 'Generate / Distribute Subtitles Across Loop')}
                    </button>
                </div>
            </details>
        </div>
    );
}

// ---------------------------------------------------------------------------
// 3. Dedicated GPU Audio Visualizer & Oscilloscope Inspector (kind === 'visualizer')
// ---------------------------------------------------------------------------
export function VisualizerInspectorPanel({
    layer,
    audioTracks = [],
    liveAudioActive = false,
    hasCoverArt = false,
    onPatchLayer,
    onPickCoverArt,
    onClearCoverArt,
}) {
    const { tx, trLabel } = useI18n();
    const colors = Array.isArray(layer.colors) && layer.colors.length >= 3
        ? layer.colors
        : ['#22d3ee', '#a855f7', '#f472b6'];

    const setColorAt = (idx, hex) => {
        const next = [...colors];
        next[idx] = hex;
        onPatchLayer({ colors: next });
    };

    return (
        <div className="mt-2 space-y-2 rounded-lg border border-cyan-400/25 bg-cyan-950/15 p-2">
            <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                    <StudioIcon glyph="📊" className="mr-1" />{tx('Audio Visualizer & Oscilloscope GPU', 'GPU Audio Visualizer & Oscilloscope')}
                </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
                <label className="block text-[9.5px] text-white/60">
                    {tx('Mode Visuel', 'Visual Mode')}
                    <select
                        value={layer.visualizerMode || 'radialVinyl'}
                        onChange={(e) => onPatchLayer({ visualizerMode: e.target.value })}
                        className="mt-0.5 w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[10px] text-white"
                    >
                        {VISUALIZER_MODES.map((m) => (
                            <option key={m.id} value={m.id}>{trLabel(m.label)}</option>
                        ))}
                    </select>
                </label>
                <label className="block text-[9.5px] text-white/60">
                    {tx('Source Audio / Stem', 'Audio / Stem Source')}
                    <select
                        value={layer.audioSource || 'master'}
                        onChange={(e) => onPatchLayer({ audioSource: e.target.value })}
                        className="mt-0.5 w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[10px] text-white"
                    >
                        <option value="master">{tx('Mix Master (Global)', 'Master Mix (Global)')}</option>
                        <option value="live">
                            {tx('Entrée Audio Live', 'Live Audio Input')}{liveAudioActive ? ' (● ON)' : ''}
                        </option>
                        {audioTracks.map((tr) => (
                            <option key={tr.id} value={tr.id}>
                                {tr.name || tr.id}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            <div className="flex items-center justify-between gap-2 rounded border border-white/10 bg-black/35 px-2 py-1">
                <span className="text-[9.5px] text-white/60">{tx('Palette Spectre', 'Spectrum Palette')}</span>
                <div className="flex items-center gap-1.5">
                    {colors.slice(0, 3).map((hex, i) => (
                        <input
                            key={i}
                            type="color"
                            value={hex}
                            onChange={(e) => setColorAt(i, e.target.value)}
                            className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent"
                        />
                    ))}
                </div>
            </div>

            {layer.visualizerMode === 'radialVinyl' && (
                <div className="flex items-center justify-between gap-1.5 rounded border border-white/10 bg-black/40 px-2 py-1.5">
                    <span className="text-[9.5px] text-white/70">
                        <StudioIcon glyph="💿" className="mr-1" />{tx('Pochette Centrale (YouTube Vinyl)', 'Center Cover Art (YouTube Vinyl)')}
                    </span>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={onPickCoverArt}
                            className="rounded border border-cyan-300/40 bg-cyan-400/15 px-2 py-0.5 text-[9.5px] font-semibold text-cyan-100 hover:bg-cyan-400/25"
                        >
                            {hasCoverArt ? tx('Changer…', 'Change…') : tx('Choisir image…', 'Pick image…')}
                        </button>
                        {hasCoverArt && (
                            <button
                                type="button"
                                onClick={onClearCoverArt}
                                className="rounded border border-white/15 px-1.5 py-0.5 text-[9.5px] text-white/55 hover:text-white"
                            >
                                ✕
                            </button>
                        )}
                    </div>
                </div>
            )}

            <CompactRange
                label={tx('Amplitude / Gain Visuel', 'Visual Gain / Scale')}
                value={layer.visScale ?? 1.0}
                min={0.2}
                max={2.5}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(visScale) => onPatchLayer({ visScale })}
            />
            <CompactRange
                label={tx('Épaisseur du Tracé', 'Stroke Thickness')}
                value={layer.visThickness ?? 1.0}
                min={0.35}
                max={3.0}
                step={0.05}
                format={(v) => `${v.toFixed(2)}×`}
                onChange={(visThickness) => onPatchLayer({ visThickness })}
            />
            <CompactRange
                label={tx('Halo Néon (Glow)', 'Neon Glow')}
                value={layer.visGlow ?? 0.65}
                min={0}
                max={1.5}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(visGlow) => onPatchLayer({ visGlow })}
            />
        </div>
    );
}

// ---------------------------------------------------------------------------
// 4. Live Real-Time Source Picker Modal & Live Layer Inspector
// ---------------------------------------------------------------------------
export function LiveSourcePickerModal({
    open,
    onClose,
    onSelectVideoSource,
    onSelectAudioInputOnly,
    liveAudioActive = false,
    liveAudioLabel = '',
    onStopLiveAudio,
}) {
    const { tx } = useI18n();
    const isDesktop = typeof window !== 'undefined' && Boolean(window.kaonaCreateDesktop);
    const [tab, setTab] = useState('window'); // 'window' | 'webcam' | 'audio'
    const [desktopSources, setDesktopSources] = useState([]);
    const [videoDevices, setVideoDevices] = useState([]);
    const [audioDevices, setAudioDevices] = useState([]);
    const [captureAudio, setCaptureAudio] = useState(true);
    const [filter, setFilter] = useState('');
    const [loading, setLoading] = useState(false);

    const refreshAll = async (promptCam = false) => {
        setLoading(true);
        try {
            const [desk, media] = await Promise.all([
                listDesktopCaptureSources(),
                listLiveMediaDevices({ promptPermission: promptCam }),
            ]);
            setDesktopSources(desk);
            setVideoDevices(media.videoDevices);
            setAudioDevices(media.audioDevices);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!open) return;
        refreshAll(false);
    }, [open]);

    if (!open) return null;

    const filteredDesktop = desktopSources.filter((s) =>
        !filter.trim() || s.name.toLowerCase().includes(filter.trim().toLowerCase()),
    );

    return (
        <div
            className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
            onClick={onClose}
        >
            <div
                className="w-full max-w-2xl rounded-2xl border border-white/15 bg-(--k-surface) p-4 text-white shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
                    <div>
                        <h3 className="text-sm font-bold text-white">
                            <StudioIcon glyph="🔴" className="mr-1" />{tx('Sources Live Temps Réel (Fenêtre, YouTube, HDMI, Webcam & Audio)', 'Real-Time Live Sources (Window, YouTube, HDMI, Webcam & Audio)')}
                        </h3>
                        <p className="text-[11px] text-white/50">
                            {tx(
                                'Injecte n’importe quelle fenêtre ouverte (navigateur jouant YouTube, jeu, appli), carte HDMI ou caméra directement dans le moteur GPU.',
                                'Feed any open window (browser playing YouTube, app, monitor), HDMI capture card, or camera straight into the GPU compositor.',
                            )}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg px-2 py-1 text-white/50 hover:bg-white/10 hover:text-white"
                    >
                        ✕
                    </button>
                </div>

                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex gap-1">
                        <button
                            type="button"
                            onClick={() => setTab('window')}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                                tab === 'window'
                                    ? 'border-rose-400/60 bg-rose-500/20 text-rose-100'
                                    : 'border-white/15 bg-white/5 text-white/65 hover:text-white'
                            }`}
                        >
                            <StudioIcon glyph="🖥" className="mr-1" />{tx('Fenêtre / YouTube / Écran', 'Window / YouTube / Screen')}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setTab('webcam');
                                if (!videoDevices.some((d) => d.label)) refreshAll(true);
                            }}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                                tab === 'webcam'
                                    ? 'border-rose-400/60 bg-rose-500/20 text-rose-100'
                                    : 'border-white/15 bg-white/5 text-white/65 hover:text-white'
                            }`}
                        >
                            <StudioIcon glyph="📹" className="mr-1" />{tx('HDMI / Webcam', 'HDMI / Webcam')}
                        </button>
                        <button
                            type="button"
                            onClick={() => setTab('audio')}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                                tab === 'audio'
                                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                                    : 'border-white/15 bg-white/5 text-white/65 hover:text-white'
                            }`}
                        >
                            <StudioIcon glyph="🎙" className="mr-1" />{tx('Audio Live Seul (modulation audio)', 'Live Audio Only')}
                        </button>
                    </div>

                    {tab !== 'audio' && (
                        <label className="flex items-center gap-1.5 text-[11px] text-white/75">
                            <input
                                type="checkbox"
                                checked={captureAudio}
                                onChange={(e) => setCaptureAudio(e.target.checked)}
                            />
                            <span><StudioIcon glyph="🔊" className="mr-1" />{tx('Router aussi l’audio vers la Modulation audio / Visualizer', 'Also route audio to Audio Modulation / Visualizer')}</span>
                        </label>
                    )}
                </div>

                {tab === 'window' && (
                    <div className="space-y-2.5">
                        {isDesktop ? (
                            <>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="text"
                                        value={filter}
                                        onChange={(e) => setFilter(e.target.value)}
                                        placeholder={tx('Filtrer une fenêtre (ex: YouTube, Chrome, VLC, Écran)…', 'Filter windows (e.g. YouTube, Chrome, VLC, Screen)…')}
                                        className="flex-1 rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-xs text-white"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => refreshAll(false)}
                                        className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-white/75 hover:text-white"
                                    >
                                        ↻ {loading ? '…' : tx('Actualiser', 'Refresh')}
                                    </button>
                                </div>
                                <div className="grid max-h-[46vh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                                    {filteredDesktop.map((src) => (
                                        <button
                                            key={src.id}
                                            type="button"
                                            onClick={() => {
                                                onSelectVideoSource({
                                                    sourceType: src.kind,
                                                    sourceId: src.id,
                                                    sourceName: src.name,
                                                    captureAudio,
                                                });
                                                onClose();
                                            }}
                                            className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-black/50 text-left transition hover:border-rose-400/60 hover:bg-rose-500/10"
                                        >
                                            <div className="relative aspect-video w-full bg-black/80">
                                                {src.thumbnail ? (
                                                    <img src={src.thumbnail} alt={src.name} className="h-full w-full object-cover" />
                                                ) : (
                                                    <div className="flex h-full items-center justify-center text-xs text-white/30">
                                                        <StudioIcon name={src.kind === 'screen' ? 'monitor' : 'frame'} />
                                                    </div>
                                                )}
                                                <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-white/80">
                                                    {src.kind === 'screen' ? tx('Écran', 'Screen') : tx('Fenêtre', 'Window')}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-1.5 p-2">
                                                {src.appIcon && <img src={src.appIcon} alt="" className="h-3.5 w-3.5 shrink-0" />}
                                                <span className="truncate text-[11px] font-medium text-white/85 group-hover:text-white">
                                                    {src.name}
                                                </span>
                                            </div>
                                        </button>
                                    ))}
                                    {filteredDesktop.length === 0 && (
                                        <div className="col-span-full py-8 text-center text-xs text-white/45">
                                            {loading
                                                ? tx('Recherche des fenêtres ouvertes…', 'Scanning open windows…')
                                                : tx('Aucune fenêtre trouvée.', 'No matching window found.')}
                                        </div>
                                    )}
                                </div>
                            </>
                        ) : (
                            <div className="rounded-xl border border-white/10 bg-black/40 p-5 text-center space-y-3">
                                <p className="text-xs text-white/75">
                                    {tx(
                                        'Choisis un onglet du navigateur (ex: vidéo YouTube avec audio de l’onglet), une fenêtre d’application ou un écran complet :',
                                        'Pick a browser tab (e.g. YouTube video with tab audio), an application window, or an entire screen:',
                                    )}
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        onSelectVideoSource({
                                            sourceType: 'displayPicker',
                                            sourceName: 'Capture Navigateur / Fenêtre',
                                            captureAudio,
                                        });
                                        onClose();
                                    }}
                                    className="rounded-xl border border-rose-400/60 bg-rose-500/25 px-4 py-2 text-xs font-bold text-rose-100 hover:bg-rose-500/35"
                                >
                                    <StudioIcon glyph="🖥" className="mr-1" />{tx('Choisir un Onglet YouTube / Fenêtre / Écran…', 'Pick YouTube Tab / Window / Screen…')}
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {tab === 'webcam' && (
                    <div className="space-y-2">
                        <div className="flex justify-end">
                            <button
                                type="button"
                                onClick={() => refreshAll(true)}
                                className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-white/75 hover:text-white"
                            >
                                <StudioIcon glyph="🔓" className="mr-1" />{tx('Autoriser & Détecter les cartes HDMI / Webcams', 'Authorize & Scan HDMI Cards / Webcams')}
                            </button>
                        </div>
                        <div className="grid max-h-[42vh] grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                            {videoDevices.map((dev) => (
                                <button
                                    key={dev.deviceId || dev.label}
                                    type="button"
                                    onClick={() => {
                                        onSelectVideoSource({
                                            sourceType: 'webcam',
                                            deviceId: dev.deviceId,
                                            sourceName: dev.label,
                                            captureAudio,
                                        });
                                        onClose();
                                    }}
                                    className="flex items-center justify-between rounded-xl border border-white/10 bg-black/45 p-3 text-left hover:border-rose-400/60 hover:bg-rose-500/10"
                                >
                                    <div className="min-w-0">
                                        <div className="truncate text-xs font-semibold text-white">{dev.label}</div>
                                        <div className="text-[10px] text-white/45">
                                            {dev.isCaptureCard
                                                ? tx('Carte d’acquisition HDMI / Source Vidéo Externe', 'HDMI Capture Card / External Video Input')
                                                : tx('Caméra USB / Intégrée', 'USB / Built-in Camera')}
                                        </div>
                                    </div>
                                    <span className="ml-2 rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                                        LIVE
                                    </span>
                                </button>
                            ))}
                            {videoDevices.length === 0 && (
                                <div className="col-span-full py-6 text-center text-xs text-white/45">
                                    {tx('Aucune caméra ou carte HDMI détectée.', 'No camera or HDMI capture card detected.')}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {tab === 'audio' && (
                    <div className="space-y-2.5">
                        {liveAudioActive && (
                            <div className="flex items-center justify-between rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-100">
                                <span><StudioIcon glyph="🎙" className="mr-1" />{tx('Actif :', 'Active:')} <strong>{liveAudioLabel}</strong></span>
                                <button
                                    type="button"
                                    onClick={onStopLiveAudio}
                                    className="rounded border border-white/20 bg-black/40 px-2 py-0.5 text-[10px] text-white hover:bg-black/70"
                                >
                                    ■ {tx('Couper', 'Stop')}
                                </button>
                            </div>
                        )}
                        <button
                            type="button"
                            onClick={() => {
                                onSelectAudioInputOnly?.({ systemLoopback: true });
                                onClose();
                            }}
                            className="w-full rounded-xl border border-emerald-400/45 bg-emerald-500/15 p-3 text-left hover:bg-emerald-500/25"
                        >
                            <div className="text-xs font-bold text-emerald-100">
                                <StudioIcon glyph="🔊" className="mr-1" />{tx('Capturer l’Audio du Système / Onglet Navigateur (Loopback)', 'Capture System / Browser Tab Audio (Loopback)')}
                            </div>
                            <div className="text-[10.5px] text-emerald-200/70">
                                {tx(
                                    'Pilote la Modulation audio et le Visualizer directement depuis Spotify, YouTube ou ton DAW en temps réel.',
                                    'Drive Audio Modulation and the Visualizer directly from Spotify, YouTube, or your DAW in real time.',
                                )}
                            </div>
                        </button>
                        <div className="grid max-h-[30vh] grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                            {audioDevices.map((ad) => (
                                <button
                                    key={ad.deviceId || ad.label}
                                    type="button"
                                    onClick={() => {
                                        onSelectAudioInputOnly?.({ deviceId: ad.deviceId, systemLoopback: false });
                                        onClose();
                                    }}
                                    className="rounded-xl border border-white/10 bg-black/45 p-2.5 text-left text-xs text-white/85 hover:border-emerald-400/50 hover:text-white"
                                >
                                    <StudioIcon glyph="🎙" className="mr-1" />{ad.label}
                                </button>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export function LiveLayerInspector({
    layer,
    liveState,
    onOpenPicker,
    onStartCaptureClip,
    onStopCaptureClip,
}) {
    const { tx } = useI18n();
    const info = liveState?.byLayer?.[layer.id] || null;

    return (
        <div className="mt-2 space-y-2 rounded-lg border border-rose-400/30 bg-rose-950/20 p-2">
            <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-200">
                    <StudioIcon glyph="🔴" className="mr-1" />{tx('Flux Live Temps Réel', 'Real-Time Live Feed')}
                </span>
                <button
                    type="button"
                    onClick={onOpenPicker}
                    className="rounded border border-rose-300/40 bg-rose-400/15 px-2 py-0.5 text-[9.5px] font-semibold text-rose-100 hover:bg-rose-400/25"
                >
                    {info ? tx('Changer de source…', 'Switch source…') : tx('Connecter une source…', 'Connect source…')}
                </button>
            </div>

            {info ? (
                <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] text-white/75">
                        <span className="truncate font-medium">{info.label}</span>
                        <span className="font-mono text-[9.5px] text-emerald-300">
                            {info.width}×{info.height}{info.hasAudio ? ' ·' : ''}
                        </span>
                    </div>
                    {!info.recording ? (
                        <button
                            type="button"
                            onClick={onStartCaptureClip}
                            className="w-full rounded-md border border-rose-400/50 bg-rose-500/20 py-1 text-[10px] font-bold text-rose-100 hover:bg-rose-500/30"
                        >
                            ● {tx('Capturer Extrait en Clip Vidéo NLE', 'Record Live Excerpt into NLE Video Clip')}
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={onStopCaptureClip}
                            className="w-full animate-pulse rounded-md border border-amber-300 bg-rose-600/50 py-1 text-[10px] font-bold text-white"
                        >
                            ■ {tx('Arrêter l’enregistrement & Ajouter au Projet', 'Stop Recording & Add Clip to Project')}
                        </button>
                    )}
                </div>
            ) : (
                <div className="text-[10px] text-white/50">
                    {tx(
                        'Aucun flux actif — clique sur « Connecter une source… » pour capturer une fenêtre YouTube, une application ou une entrée HDMI.',
                        'No active stream — click "Connect source…" to capture a YouTube window, desktop app, or HDMI input.',
                    )}
                </div>
            )}
        </div>
    );
}

// ---------------------------------------------------------------------------
// 5. Layer 2.5D Depth, Track Matte, Chroma Key Pro & Optical Flow Time-Remap
// ---------------------------------------------------------------------------
export function LayerCompositingAndTimePanel({
    layer,
    layerIndex = 0,
    allLayers = [],
    loop = 12,
    timeShown = 0,
    cameraEnabled = false,
    onPatchLayer,
    onUpdateLayer,
    onEnableCamera,
    onSeek,
    onOpenSpeedCurve,
}) {
    const { t, tx, trLabel } = useI18n();
    const upperLayer = layerIndex + 1 < allLayers.length ? allLayers[layerIndex + 1] : null;
    const isVideo = layer.kind === 'video' || (!layer.kind && layer.file);

    return (
        <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
            {/* 2.5D Z-Depth Plane */}
            <div className="rounded-md border border-white/10 bg-black/30 p-1.5 space-y-1">
                <div className="flex items-center justify-between">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-cyan-200/85">
                        <StudioIcon glyph="🎥" className="mr-1" />{t('camera.zDepth')}
                    </span>
                    {!cameraEnabled && Math.abs(layer.zDepth || 0) > 0.01 && onEnableCamera && (
                        <button
                            type="button"
                            onClick={onEnableCamera}
                            className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[8.5px] font-semibold text-cyan-200 hover:bg-cyan-500/30"
                        >
                            {tx('Activer Caméra 2.5D', 'Enable 2.5D Camera')}
                        </button>
                    )}
                </div>
                <CompactRange
                    label={tx('Plan Z (-Proche / +Lointain)', 'Z Plane (-Near / +Far)')}
                    value={layer.zDepth ?? 0}
                    min={-0.9}
                    max={1.0}
                    step={0.02}
                    format={(v) => `${v >= 0 ? '+' : ''}${Number(v).toFixed(2)}`}
                    onChange={(zDepth) => onPatchLayer({ zDepth })}
                    rightSlot={(
                        <KeyframeControls
                            entity={layer}
                            paramKey="zDepth"
                            currentValue={layer.zDepth ?? 0}
                            timeShown={timeShown}
                            onUpdateEntity={onUpdateLayer}
                            onSeek={onSeek}
                        />
                    )}
                />
            </div>

            {/* Track Matte (cache par calque) */}
            <div className="rounded-md border border-white/10 bg-black/30 p-1.5 space-y-1">
                <div className="flex items-center justify-between gap-1">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-purple-200/85">
                        <StudioIcon glyph="✂" className="mr-1" />{t('matte.label')}
                    </span>
                    {upperLayer ? (
                        <span className="truncate max-w-[140px] text-[9px] text-white/50" title={upperLayer.name}>
                            ↑ {upperLayer.name}
                        </span>
                    ) : (
                        <span className="text-[9px] text-amber-300/70">
                            {tx('(Placer un calque au-dessus)', '(Place a layer above)')}
                        </span>
                    )}
                </div>
                <select
                    value={layer.trackMatte || 'none'}
                    disabled={!upperLayer && (!layer.trackMatte || layer.trackMatte === 'none')}
                    onChange={(e) => onPatchLayer({ trackMatte: e.target.value })}
                    className="w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[10px] text-white disabled:opacity-40"
                >
                    {TRACK_MATTE_MODES.map((m) => (
                        <option key={m.id} value={m.id}>{trLabel(m.label)}</option>
                    ))}
                </select>
            </div>

            {/* Chroma Key Pro (YCbCr + Spill Suppression) : réglages toujours visibles (estompés
                tant que la case est décochée) ; choisir le fond vert ou bleu active l'incrustation. */}
            <div className="rounded-md border border-white/10 bg-black/30 p-1.5 space-y-1.5">
                <div className="flex items-center justify-between">
                    <label className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-wider text-emerald-200/90 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={Boolean(layer.chromaKey)}
                            onChange={(e) => onPatchLayer({ chromaKey: e.target.checked })}
                        />
                        <span><StudioIcon glyph="🟩" className="mr-1" />{t('chroma.label')}</span>
                    </label>
                    {(
                        <div className={`flex items-center gap-1 ${layer.chromaKey ? '' : 'opacity-60'}`}>
                            <button
                                type="button"
                                onClick={() => onPatchLayer({ chromaKey: true, chromaColor: '#00b140' })}
                                className="h-3.5 w-3.5 rounded-full border border-white/30 bg-[#00b140]"
                                title={tx('Fond Vert Studio', 'Studio Green Screen')}
                            />
                            <button
                                type="button"
                                onClick={() => onPatchLayer({ chromaKey: true, chromaColor: '#0047bb' })}
                                className="h-3.5 w-3.5 rounded-full border border-white/30 bg-[#0047bb]"
                                title={tx('Fond Bleu Studio', 'Studio Blue Screen')}
                            />
                            <input
                                type="color"
                                value={layer.chromaColor || '#00b140'}
                                onChange={(e) => onPatchLayer({ chromaColor: e.target.value })}
                                className="h-4 w-5 cursor-pointer rounded border border-white/20 bg-transparent"
                            />
                        </div>
                    )}
                </div>
                {(
                    <div className={`space-y-1 pt-0.5 ${layer.chromaKey ? '' : 'opacity-50'}`}>
                        <CompactRange
                            label={tx('Similarité Teinte', 'Chroma Similarity')}
                            value={layer.chromaSimilarity ?? 0.18}
                            min={0.02}
                            max={0.65}
                            step={0.01}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onChange={(chromaSimilarity) => onPatchLayer({ chromaSimilarity })}
                        />
                        <CompactRange
                            label={tx('Douceur Contours', 'Edge Smoothness')}
                            value={layer.chromaSmoothness ?? 0.08}
                            min={0.005}
                            max={0.35}
                            step={0.005}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onChange={(chromaSmoothness) => onPatchLayer({ chromaSmoothness })}
                        />
                        <CompactRange
                            label={tx('Anti-Spill (Suppression Reflet)', 'Spill Suppression')}
                            value={layer.chromaSpill ?? 0.65}
                            min={0}
                            max={1}
                            step={0.02}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onChange={(chromaSpill) => onPatchLayer({ chromaSpill })}
                        />
                    </div>
                )}
            </div>

            {/* Video Time-Remapping, Reverse, Time-Stretch & Optical Flow */}
            {isVideo && (
                <div className="rounded-md border border-amber-300/20 bg-amber-950/10 p-1.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                        <span className="text-[9.5px] font-bold uppercase tracking-wider text-amber-200">
                            <StudioIcon glyph="⏱" className="mr-1" />{tx('Time-Remap, Speed Ramp & Optical Flow', 'Time-Remap, Speed Ramp & Optical Flow')}
                        </span>
                        {onOpenSpeedCurve && (
                            <button
                                type="button"
                                onClick={onOpenSpeedCurve}
                                className="rounded bg-amber-400/15 px-1.5 py-0.5 text-[8.5px] font-semibold text-amber-200 hover:bg-amber-400/25"
                            >
                                <StudioIcon glyph="📈" className="mr-1" />{tx('Courbe', 'Curve')}
                            </button>
                        )}
                    </div>

                    <div className="flex flex-wrap gap-1">
                        <button
                            type="button"
                            onClick={() => onPatchLayer({ reverse: !layer.reverse })}
                            className={`flex-1 rounded border px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                                layer.reverse
                                    ? 'border-amber-300/70 bg-amber-400/20 text-amber-100'
                                    : 'border-white/15 bg-white/5 text-white/65 hover:text-white'
                            }`}
                        >
                            <StudioIcon glyph="⏪" className="mr-1" />{t('speed.reverse')}
                        </button>
                        <button
                            type="button"
                            onClick={() => onPatchLayer({ opticalFlow: !layer.opticalFlow })}
                            className={`flex-1 rounded border px-1.5 py-0.5 text-[9.5px] font-semibold transition ${
                                layer.opticalFlow
                                    ? 'border-cyan-300/70 bg-cyan-400/20 text-cyan-100'
                                    : 'border-white/15 bg-white/5 text-white/65 hover:text-white'
                            }`}
                            title={tx(
                                'Interpolation GPU par flot optique Lucas-Kanade entre images adjacentes pour un ralenti ultra-fluide',
                                'GPU Bidirectional Lucas-Kanade Optical Flow interpolation for smooth slow-motion',
                            )}
                        >
                            {t('speed.opticalFlow')}
                        </button>
                    </div>

                    <CompactRange
                        label={tx('Stretch / Vitesse (Slow-Mo ↔ Timelapse)', 'Stretch / Speed (Slow-Mo ↔ Timelapse)')}
                        value={layer.speed ?? 1}
                        min={0.05}
                        max={8}
                        step={0.05}
                        format={(v) => `${Number(v).toFixed(2)}×`}
                        onChange={(speed) => onPatchLayer({ speed })}
                        rightSlot={(
                            <KeyframeControls
                                entity={layer}
                                paramKey="speed"
                                currentValue={layer.speed ?? 1}
                                timeShown={timeShown}
                                onUpdateEntity={onUpdateLayer}
                                onSeek={onSeek}
                                onOpenCurveInTimeline={onOpenSpeedCurve ? () => onOpenSpeedCurve() : undefined}
                            />
                        )}
                    />

                    {layer.opticalFlow && (
                        <CompactRange
                            label={tx('Fluidité Optical Flow', 'Optical Flow Strength')}
                            value={layer.opticalFlowStrength ?? 1.0}
                            min={0.25}
                            max={1.5}
                            step={0.05}
                            format={(v) => `${Math.round(v * 100)}%`}
                            onChange={(opticalFlowStrength) => onPatchLayer({ opticalFlowStrength })}
                        />
                    )}

                    <div className="space-y-1 pt-0.5">
                        <div className="flex items-center justify-between text-[9px] text-white/50">
                            <span>{t('speed.rampPresets')} :</span>
                            {Array.isArray(layer.keyframes?.speed) && layer.keyframes.speed.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        onUpdateLayer((prev) => {
                                            const nextKf = { ...(prev.keyframes || {}) };
                                            delete nextKf.speed;
                                            return { ...prev, speed: 1, keyframes: nextKf };
                                        })
                                    }
                                    className="text-amber-300/80 hover:text-amber-200"
                                >
                                    ↺ {tx('Vitesse fixe 1×', 'Flat 1×')}
                                </button>
                            )}
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                            {SPEED_RAMP_PRESETS.map((preset) => (
                                <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() =>
                                        onUpdateLayer((prev) => ({
                                            ...applySpeedRampPreset(prev, preset.id, loop),
                                            opticalFlow: preset.id !== 'heroTimelapse' ? true : prev.opticalFlow,
                                        }))
                                    }
                                    className="truncate rounded border border-white/10 bg-black/45 px-1.5 py-0.5 text-[9px] text-white/75 hover:border-amber-300/50 hover:text-white"
                                    title={trLabel(preset.label)}
                                >
                                    <StudioIcon glyph="⚡" className="mr-1" />{trLabel(preset.label)}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Step-Frame / Posterize Time (8-12 i/s Wong Kar-wai) & Echo Ghost Freeze */}
            <div className="rounded-md border border-fuchsia-400/20 bg-fuchsia-950/10 p-1.5 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                    <span className="text-[9.5px] font-bold uppercase tracking-wider text-fuchsia-200/90">
                        <StudioIcon glyph="🎞" className="mr-1" />{tx('Step-Frame & Echo Ghost', 'Step-Frame & Echo Ghost')}
                    </span>
                    <button
                        type="button"
                        onClick={() => onPatchLayer({ echoGhostEnabled: !layer.echoGhostEnabled })}
                        className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold transition ${
                            layer.echoGhostEnabled
                                ? 'border-fuchsia-400/70 bg-fuchsia-500/25 text-fuchsia-100'
                                : 'border-white/15 bg-white/5 text-white/60 hover:text-white'
                        }`}
                    >
                        {layer.echoGhostEnabled ? tx('Echo ON', 'Echo ON') : tx('Echo OFF', 'Echo OFF')}
                    </button>
                </div>

                <label className="block text-[9.5px] text-white/65">
                    {tx('Cadence du calque (Posterize Time)', 'Layer Frame Rate (Posterize Time)')}
                    <select
                        value={Number(layer.posterizeFps || 0)}
                        onChange={(e) => onPatchLayer({ posterizeFps: Number(e.target.value) })}
                        className="mt-0.5 w-full rounded border border-white/15 bg-black/60 px-1.5 py-1 text-[10px] text-white"
                    >
                        {POSTERIZE_FPS_PRESETS.map((pf) => (
                            <option key={pf.value} value={pf.value}>{trLabel(pf.label)}</option>
                        ))}
                    </select>
                </label>

                {layer.echoGhostEnabled && (
                    <div className="space-y-1 pt-0.5">
                        <div className="grid grid-cols-2 gap-1.5">
                            <CompactRange
                                label={tx('Nombre d’échos', 'Ghost Count')}
                                value={layer.echoGhostCount ?? 4}
                                min={1}
                                max={6}
                                step={1}
                                format={(v) => `${Math.round(v)}`}
                                onChange={(echoGhostCount) => onPatchLayer({ echoGhostCount })}
                            />
                            <CompactRange
                                label={tx('Persistance', 'Ghost Decay')}
                                value={layer.echoGhostDecay ?? 0.58}
                                min={0.1}
                                max={0.92}
                                step={0.02}
                                format={(v) => `${Math.round(v * 100)}%`}
                                onChange={(echoGhostDecay) => onPatchLayer({ echoGhostDecay })}
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 items-end">
                            <CompactRange
                                label={tx('Espacement (s)', 'Echo Spread (s)')}
                                value={layer.echoGhostSpreadSec ?? 0.11}
                                min={0.03}
                                max={0.45}
                                step={0.01}
                                format={(v) => `${v.toFixed(2)}s`}
                                onChange={(echoGhostSpreadSec) => onPatchLayer({ echoGhostSpreadSec })}
                            />
                            <label className="block text-[9px] text-white/60">
                                {tx('Trigger Audio', 'Audio Trigger')}
                                <select
                                    value={layer.echoGhostAudioBand || 'off'}
                                    onChange={(e) => onPatchLayer({ echoGhostAudioBand: e.target.value })}
                                    className="mt-0.5 w-full rounded border border-white/15 bg-black/60 px-1 py-0.5 text-[9.5px] text-white"
                                >
                                    <option value="off">{tx('Continu', 'Continuous')}</option>
                                    <option value="bass">Bass (Kick)</option>
                                    <option value="mids">Mids (Snare)</option>
                                    <option value="rms">RMS Master</option>
                                </select>
                            </label>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
