'use client';

import { useI18n } from './i18n';
import { DEFAULT_PERFORMANCE_PADS } from './livePerformance';
import { StudioIcon } from './StudioIcon.js';

export default function LivePerformanceDock({
    open = false,
    onClose,
    recArmed = false,
    onToggleRec,
    activePads = {},
    onPadDown,
    onPadUp,
    midiDevices = [],
    midiBindings = {},
    learningTarget = null,
    onStartMidiLearn,
    onClearMidiBindings,
    recordedSampleCount = 0,
}) {
    const { tx } = useI18n();
    if (!open) return null;

    const bindingForPad = (padNum) => {
        const targetKey = `pad:${padNum}`;
        const entry = Object.entries(midiBindings || {}).find(([, v]) => v?.target === targetKey);
        return entry ? entry[1]?.label || entry[0] : null;
    };

    return (
        <div
            aria-label={tx('Console Live Performance & MIDI', 'Live Performance & WebMIDI Console')}
            className="pointer-events-auto mx-auto flex w-full max-w-3xl flex-col gap-2 rounded-xl border border-white/15 bg-(--k-surface)/95 px-3 py-2 text-[11px] text-white shadow-2xl backdrop-blur-xl"
        >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-(--k-accent-soft)">
                        <StudioIcon glyph="🎹" className="mr-1" />{tx('Live Performance · Pads (1–8) & WebMIDI', 'Live Performance · FX Pads (1–8) & WebMIDI')}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        midiDevices.length > 0
                            ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40'
                            : 'bg-white/[0.06] text-white/50'
                    }`}>
                        {midiDevices.length > 0
                            ? `MIDI: ${midiDevices.join(', ')}`
                            : tx('Clavier 1–8 prêt · Aucun contrôleur MIDI USB détecté', 'Keys 1–8 ready · No USB MIDI controller detected')}
                    </span>
                </div>

                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={onToggleRec}
                        aria-pressed={recArmed}
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition-colors ${
                            recArmed
                                ? 'animate-pulse border-rose-400 bg-rose-500/30 text-rose-100 shadow-[0_0_14px_rgba(244,63,94,0.45)]'
                                : 'border-white/15 bg-white/[0.06] text-white/80 hover:border-rose-400/60 hover:text-white'
                        }`}
                        title={tx(
                            'Enregistrer en temps réel vos pads 1–8, potards MIDI et sliders directement en courbes Keyframes (R)',
                            'Record live 1–8 pads, MIDI knobs & sliders directly into Timeline Keyframe curves (R)',
                        )}
                    >
                        <span>● REC</span>
                        {recArmed && recordedSampleCount > 0 && (
                            <span className="font-mono text-[9.5px] text-rose-200">({recordedSampleCount})</span>
                        )}
                    </button>

                    {Object.keys(midiBindings || {}).length > 0 && (
                        <button
                            type="button"
                            onClick={onClearMidiBindings}
                            className="rounded-lg border border-white/15 px-2 py-1 text-[10px] text-white/60 hover:bg-white/10 hover:text-white"
                            title={tx('Réinitialiser les assignations MIDI Learn', 'Reset MIDI Learn mappings')}
                        >
                            {tx('Reset MIDI', 'Reset MIDI')}
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-white/10 px-2 py-1 text-[10.5px] text-white/60 hover:bg-white/10 hover:text-white"
                        title="P"
                    >
                        ✕
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                {DEFAULT_PERFORMANCE_PADS.map((p) => {
                    const isPressed = Boolean(activePads[p.pad]);
                    const isLearning = learningTarget === `pad:${p.pad}`;
                    const midiLabel = bindingForPad(p.pad);

                    return (
                        <div key={p.pad} className="flex flex-col gap-0.5">
                            <button
                                type="button"
                                onPointerDown={(e) => {
                                    e.preventDefault();
                                    onPadDown?.(p);
                                }}
                                onPointerUp={() => onPadUp?.(p)}
                                onPointerLeave={() => {
                                    if (isPressed) onPadUp?.(p);
                                }}
                                style={{
                                    borderColor: isPressed ? p.color : 'rgba(255,255,255,0.14)',
                                    backgroundColor: isPressed ? `${p.color}38` : 'rgba(255,255,255,0.04)',
                                    boxShadow: isPressed ? `0 0 16px ${p.color}66` : 'none',
                                }}
                                className="flex h-12 flex-col items-start justify-between rounded-lg border p-1.5 text-left transition-all select-none hover:bg-white/[0.08]"
                            >
                                <div className="flex w-full items-center justify-between">
                                    <span
                                        style={{ color: p.color }}
                                        className="rounded bg-black/50 px-1 py-0 font-mono text-[9.5px] font-bold"
                                    >
                                        [{p.key}]
                                    </span>
                                    {midiLabel && (
                                        <span className="truncate font-mono text-[8.5px] text-emerald-300">
                                            {midiLabel}
                                        </span>
                                    )}
                                </div>
                                <span className="w-full truncate text-[10px] font-semibold leading-tight text-white/90">
                                    {p.label}
                                </span>
                            </button>

                            <button
                                type="button"
                                onClick={() => onStartMidiLearn?.(isLearning ? null : `pad:${p.pad}`)}
                                className={`rounded px-1 py-0.5 text-center text-[8.5px] transition-colors ${
                                    isLearning
                                        ? 'animate-pulse bg-amber-400/30 font-semibold text-amber-200 ring-1 ring-amber-300/50'
                                        : 'text-white/35 hover:bg-white/[0.06] hover:text-white/75'
                                }`}
                            >
                                {isLearning ? tx('Bougez MIDI…', 'Move MIDI…') : 'MIDI Learn'}
                            </button>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
