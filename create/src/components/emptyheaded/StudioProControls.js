'use client';

// Advanced Creative Controls for Kaona Create (/visuals):
//   1. ColorWheelsPanel : 3-Way Color Wheels (Lift / Gamma / Gain)
//      with interactive directional pucks + 3D LUT (.cube) import.
//   2. AudioModPanel   : Real-time 5-band audio modulators (Kaona audio modulation)
//      with spectral analyzer, threshold/ceiling Range Gate, Instant / Impulse / Accumulate modes,
//      and per-track Ghost Trigger sidechain routing.
//   3. KeyframeControls : Per-parameter Keyframe diamonds (◀ ◆ ▶) with direct link
//      to the NLE Timeline automation curve editor.

import { useEffect, useMemo, useRef, useState } from 'react';
import {
    AUDIO_REACTIVE_BANDS,
    AUDIO_MOD_MODES,
    deleteKeyframe,
    evaluateAudioMod,
    getEntityAudioMods,
    getParamKeyframes,
    upsertKeyframe,
} from './timeline';
import {
    AUDIO_MOD_FALLOFF_MODES,
    AUDIO_MOD_PRESETS,
    bakeAudioModToKeyframes,
    computeAudioModEnvelope,
    normalizeAudioModZones,
    resolveModPunch,
} from './audioModEngine';
import { parseCubeFileText } from './lutParser';
import { useI18n } from './i18n';
import { StudioIcon } from './StudioIcon.js';

function hexToRgbNorm(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '#808080');
    if (!m) return [0.502, 0.502, 0.502];
    const n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgbNormToHex(r, g, b) {
    const clampByte = (v) => Math.min(255, Math.max(0, Math.round(v * 255)));
    const hex = (v) => clampByte(v).toString(16).padStart(2, '0');
    return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function wheelPosToHex(dx, dy) {
    const r = Math.min(1, Math.hypot(dx, dy));
    if (r < 0.015) return '#808080';
    const angle = Math.atan2(-dy, dx);
    const cr = Math.cos(angle);
    const cg = Math.cos(angle - (2 * Math.PI) / 3);
    const cb = Math.cos(angle + (2 * Math.PI) / 3);
    const scale = 0.48 * r;
    return rgbNormToHex(0.502 + cr * scale, 0.502 + cg * scale, 0.502 + cb * scale);
}

function hexToWheelPos(hex) {
    const [r, g, b] = hexToRgbNorm(hex);
    const dr = (r - 0.502) / 0.48;
    const dg = (g - 0.502) / 0.48;
    const db = (b - 0.502) / 0.48;
    const x = (2 * dr - dg - db) / 3;
    const y = (dg - db) / Math.sqrt(3);
    const mag = Math.min(1, Math.hypot(x, y) * 1.5);
    if (mag < 0.02) return { dx: 0, dy: 0 };
    const ang = Math.atan2(y, x);
    return {
        dx: Math.cos(ang) * mag,
        dy: -Math.sin(ang) * mag,
    };
}

function SingleColorWheel({ title, subtitle, colorHex, lumaValue, lumaMin, lumaMax, onChangeColor, onChangeLuma, tx }) {
    const discRef = useRef(null);
    const { dx, dy } = hexToWheelPos(colorHex || '#808080');
    const isNeutral = Math.hypot(dx, dy) < 0.03 && Math.abs(lumaValue || 0) < 0.005;

    const updateFromPointer = (clientX, clientY, fine = false) => {
        const el = discRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const radius = rect.width / 2;
        let nx = (clientX - cx) / Math.max(1, radius);
        let ny = (clientY - cy) / Math.max(1, radius);
        if (fine) {
            nx = dx + (nx - dx) * 0.25;
            ny = dy + (ny - dy) * 0.25;
        }
        const dist = Math.hypot(nx, ny);
        if (dist > 1) {
            nx /= dist;
            ny /= dist;
        }
        onChangeColor(wheelPosToHex(nx, ny));
    };

    const onPointerDown = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        discRef.current?.setPointerCapture?.(e.pointerId);
        updateFromPointer(e.clientX, e.clientY, e.shiftKey);
        const onMove = (ev) => updateFromPointer(ev.clientX, ev.clientY, ev.shiftKey);
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    return (
        <div className="flex flex-col items-center rounded-lg border border-white/10 bg-black/35 p-1.5">
            <div className="mb-1 flex w-full items-center justify-between px-0.5 text-[9.5px]">
                <span className="font-bold uppercase tracking-wider text-white/85" title={subtitle}>{title}</span>
                {!isNeutral && (
                    <button
                        type="button"
                        onClick={() => {
                            onChangeColor('#808080');
                            onChangeLuma(0);
                        }}
                        className="text-[9px] text-white/45 hover:text-white"
                        title={tx('Réinitialiser cette roue', 'Reset this wheel')}
                    >
                        ↺
                    </button>
                )}
            </div>

            <div
                ref={discRef}
                onPointerDown={onPointerDown}
                onDoubleClick={() => onChangeColor('#808080')}
                title={tx('Glisser pour teinter (Maj = précis · Double-clic = neutre)', 'Drag to tint (Shift = fine · Double-click = neutral)')}
                className="relative h-[68px] w-[68px] cursor-crosshair select-none rounded-full border border-white/20 shadow-inner"
                style={{
                    background: `
                        radial-gradient(circle, rgba(128,128,128,0.92) 0%, rgba(128,128,128,0.35) 45%, rgba(0,0,0,0) 72%),
                        conic-gradient(from 90deg, #ff4d4d, #ffff4d, #4dff4d, #4dffff, #4d4dff, #ff4dff, #ff4d4d)
                    `,
                }}
            >
                <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/15" />
                <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/15" />

                <span
                    className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-white shadow-[0_0_6px_rgba(0,0,0,0.9)]"
                    style={{
                        left: `${50 + dx * 42}%`,
                        top: `${50 + dy * 42}%`,
                        backgroundColor: colorHex || '#808080',
                    }}
                />
            </div>

            <div className="mt-1.5 w-full">
                <div className="flex items-center justify-between text-[9px] text-white/50">
                    <span>Y</span>
                    <span className="tabular-nums text-white/75">
                        {lumaValue >= 0 ? `+${Number(lumaValue).toFixed(2)}` : Number(lumaValue).toFixed(2)}
                    </span>
                </div>
                <input
                    type="range"
                    min={lumaMin}
                    max={lumaMax}
                    step={0.005}
                    value={lumaValue || 0}
                    onDoubleClick={() => onChangeLuma(0)}
                    onChange={(e) => onChangeLuma(Number(e.target.value))}
                    className="h-1 w-full cursor-ew-resize accent-(--k-accent)"
                    title={`${title} Luminance`}
                />
            </div>
        </div>
    );
}

export function ColorWheelsPanel({ fx, onChangeParam, onChangeEffect }) {
    const { t, tx } = useI18n();
    const fileInputRef = useRef(null);
    const [lutError, setLutError] = useState('');
    const params = fx.params || {};

    const handleLutFile = async (file) => {
        if (!file) return;
        setLutError('');
        try {
            const text = await file.text();
            const parsed = parseCubeFileText(text, file.name);
            onChangeEffect({
                lutData: {
                    name: parsed.name,
                    size: parsed.size,
                    dataB64: parsed.dataB64,
                },
                params: {
                    ...params,
                    lutStrength: params.lutStrength ?? 1.0,
                },
            });
        } catch (err) {
            setLutError(err.message || tx('Impossible de lire ce fichier .cube', 'Unable to parse this .cube file'));
        }
    };

    return (
        <div className="mb-2 mt-1 space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-2">
            <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-(--k-accent)">
                    {tx('Roues Chromatiques 3 voies', '3-Way Color Wheels')}
                </span>
                <button
                    type="button"
                    onClick={() => {
                        onChangeEffect({
                            params: {
                                ...params,
                                liftColor: '#808080',
                                gammaColor: '#808080',
                                gainColor: '#808080',
                                liftY: 0,
                                gammaY: 0,
                                gainY: 0,
                            },
                        });
                    }}
                    className="text-[9.5px] text-white/45 hover:text-white"
                >
                    {tx('Réinitialiser les 3 roues', 'Reset all 3 wheels')}
                </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
                <SingleColorWheel
                    title="Lift"
                    subtitle={tx('Ombres / Noirs', 'Shadows / Blacks')}
                    colorHex={params.liftColor || '#808080'}
                    lumaValue={params.liftY ?? 0}
                    lumaMin={-0.5}
                    lumaMax={0.5}
                    onChangeColor={(c) => onChangeParam('liftColor', c)}
                    onChangeLuma={(y) => onChangeParam('liftY', y)}
                    tx={tx}
                />
                <SingleColorWheel
                    title="Gamma"
                    subtitle={tx('Tons moyens', 'Midtones')}
                    colorHex={params.gammaColor || '#808080'}
                    lumaValue={params.gammaY ?? 0}
                    lumaMin={-0.6}
                    lumaMax={0.6}
                    onChangeColor={(c) => onChangeParam('gammaColor', c)}
                    onChangeLuma={(y) => onChangeParam('gammaY', y)}
                    tx={tx}
                />
                <SingleColorWheel
                    title="Gain"
                    subtitle={tx('Hautes lumières', 'Highlights')}
                    colorHex={params.gainColor || '#808080'}
                    lumaValue={params.gainY ?? 0}
                    lumaMin={-0.5}
                    lumaMax={0.8}
                    onChangeColor={(c) => onChangeParam('gainColor', c)}
                    onChangeLuma={(y) => onChangeParam('gainY', y)}
                    tx={tx}
                />
            </div>

            <div
                onDragOver={(e) => {
                    if (e.dataTransfer?.types?.includes('Files')) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                    }
                }}
                onDrop={(e) => {
                    const f = [...(e.dataTransfer?.files || [])].find((x) => /\.cube$/i.test(x.name));
                    if (f) {
                        e.preventDefault();
                        e.stopPropagation();
                        handleLutFile(f);
                    }
                }}
                className="rounded-md border border-white/10 bg-black/35 p-2"
            >
                <input
                    ref={fileInputRef}
                    type="file"
                    accept=".cube"
                    className="hidden"
                    onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleLutFile(f);
                        e.target.value = '';
                    }}
                />
                <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-semibold text-white/85">
                            3D LUT (.cube)
                        </div>
                        <div className="truncate text-[9.5px] text-white/50">
                            {fx.lutData?.name
                                ? `${fx.lutData.name} (3D ${fx.lutData.size}³)`
                                : tx('Aucune LUT .cube chargée (glisser-déposer ou parcourir)', 'No .cube LUT loaded (drag & drop or browse)')}
                        </div>
                    </div>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="rounded border border-(--k-accent)/50 bg-(--k-accent)/15 px-2 py-0.5 text-[10px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/30"
                        >
                            {fx.lutData?.name ? tx('Changer .cube…', 'Change .cube…') : t('fx.loadLut')}
                        </button>
                        {fx.lutData?.name && (
                            <button
                                type="button"
                                onClick={() => onChangeEffect({ lutData: undefined })}
                                className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] text-white/55 hover:text-red-300"
                                title={tx('Retirer la LUT .cube', 'Remove .cube LUT')}
                            >
                                ✕
                            </button>
                        )}
                    </div>
                </div>
                {lutError && <p className="mt-1 text-[9.5px] text-red-300">{lutError}</p>}
            </div>
        </div>
    );
}

const BAND_META = [
    { key: 'sub', short: 'SUB', freq: '20-60Hz', color: '#a855f7' },
    { key: 'bass', short: 'BASS', freq: '60-250Hz', color: '#38bdf8' },
    { key: 'mids', short: 'MIDS', freq: '250-2kHz', color: '#34d399' },
    { key: 'highs', short: 'HIGHS', freq: '2-16kHz', color: '#fbbf24' },
    { key: 'rms', short: 'RMS', freq: 'Master', color: '#f472b6' },
];

function DefaultChoice({ label, value, options, onChange }) {
    return (
        <label className="flex items-center justify-between gap-2 py-0.5 text-[10.5px] text-white/70">
            <span>{label}</span>
            <select
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="max-w-[60%] rounded border border-white/15 bg-(--k-surface) px-1.5 py-0.5 text-[10.5px] text-white"
            >
                {options.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                ))}
            </select>
        </label>
    );
}

function DefaultSlider({ label, value, min, max, step, format, onChange }) {
    return (
        <label className="block py-0.5 text-[10px] text-white/70">
            <span className="flex justify-between">
                <span>{label}</span>
                <span className="font-mono text-white/85">{format ? format(value) : value}</span>
            </span>
            <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={value}
                onChange={(e) => onChange(Number(e.target.value))}
                className="h-1 w-full accent-emerald-400"
            />
        </label>
    );
}

function AudioModCurvePreview({
    mod,
    bandsTimeline = null,
    liveAudioBands = {},
    evalTime = 0,
    loop = 8,
    outVal = 0,
    onSeek,
    onUpdateZones,
    tx,
}) {
    const canvasRef = useRef(null);
    const rollingRef = useRef([]);
    const [brushMode, setBrushMode] = useState('seek'); // 'seek' | 'erase' | 'boost'
    const [dragSpan, setDragSpan] = useState(null); // { start, end } | null

    const safeLoop = Math.max(0.5, Number(loop) || 8);
    const zones = useMemo(() => normalizeAudioModZones(mod?.zones), [mod?.zones]);

    const envelopeData = useMemo(() => {
        if (!bandsTimeline || !bandsTimeline.steps) return null;
        return computeAudioModEnvelope({ ...mod, enabled: true }, bandsTimeline);
    }, [mod, bandsTimeline]);

    // Oscilloscope temps réel de secours quand seule une entrée micro / loopback live est active
    useEffect(() => {
        if (envelopeData) return;
        const srcBands = mod?.source && mod.source !== 'master' && liveAudioBands?.byTrack?.[mod.source]
            ? liveAudioBands.byTrack[mod.source]
            : liveAudioBands;
        const raw = Math.min(1, Math.max(0, Number(srcBands?.[mod?.band || 'bass']) || 0));
        const buf = rollingRef.current;
        buf.push({ raw, out: Math.min(2, Math.max(0, Number(outVal) || 0)) });
        if (buf.length > 180) buf.shift();
    }, [envelopeData, liveAudioBands, mod?.band, mod?.source, outVal]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const W = canvas.width;
        const H = canvas.height;
        ctx.clearRect(0, 0, W, H);

        // Fond sombre quadrillé
        ctx.fillStyle = 'rgba(7, 5, 16, 0.92)';
        ctx.fillRect(0, 0, W, H);

        const padTop = 6;
        const padBot = 6;
        const plotH = H - padTop - padBot;
        // Échelle Y : 0..1.35 afin de visualiser clairement les boosts de Drop (> 100%)
        const maxScaleY = zones.some((z) => z.gain > 1.05) || (Number(mod?.transientBoost) || 0) > 0.2 ? 1.45 : 1.08;
        const valToY = (v) => padTop + plotH * (1 - Math.min(1, Math.max(0, v / maxScaleY)));

        // Lignes repères 100%, Plafond (Ceiling) et Seuil (Gate)
        const y100 = valToY(1.0);
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, y100);
        ctx.lineTo(W, y100);
        ctx.stroke();

        const thr = Math.min(0.92, Math.max(0, Number(mod?.threshold ?? 0.08) || 0));
        const ceil = Math.min(1, Math.max(thr + 0.04, Number(mod?.ceiling ?? 0.92) || 0.92));
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
        const yThr = valToY(thr);
        ctx.beginPath();
        ctx.moveTo(0, yThr);
        ctx.lineTo(W, yThr);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
        const yCeil = valToY(ceil);
        ctx.beginPath();
        ctx.moveTo(0, yCeil);
        ctx.lineTo(W, yCeil);
        ctx.stroke();
        ctx.restore();

        // Zones sculptées existantes (Gommer pic / Booster Drop)
        for (const z of zones) {
            const x0 = Math.max(0, Math.min(W, (z.start / safeLoop) * W));
            const x1 = Math.max(x0 + 2, Math.min(W, (z.end / safeLoop) * W));
            const isBoost = z.gain > 1;
            ctx.fillStyle = isBoost ? 'rgba(251, 191, 36, 0.17)' : 'rgba(244, 63, 94, 0.19)';
            ctx.fillRect(x0, 0, x1 - x0, H);
            ctx.strokeStyle = isBoost ? 'rgba(251, 191, 36, 0.6)' : 'rgba(244, 63, 94, 0.6)';
            ctx.lineWidth = 1;
            ctx.strokeRect(x0 + 0.5, 0.5, Math.max(1, x1 - x0 - 1), H - 1);
        }

        // Zone en cours de tracé à la souris
        if (dragSpan) {
            const s0 = Math.min(dragSpan.start, dragSpan.end);
            const s1 = Math.max(dragSpan.start, dragSpan.end);
            const x0 = (s0 / safeLoop) * W;
            const x1 = Math.max(x0 + 2, (s1 / safeLoop) * W);
            const isBoost = brushMode === 'boost';
            ctx.fillStyle = isBoost ? 'rgba(251, 191, 36, 0.28)' : 'rgba(244, 63, 94, 0.28)';
            ctx.fillRect(x0, 0, x1 - x0, H);
        }

        if (envelopeData && envelopeData.steps > 1) {
            const { envelope, raw, fps, steps } = envelopeData;
            const samplesToDraw = Math.min(W, 260);

            // 1. Signal brut d'entrée (gris/violet discret en arrière-plan)
            ctx.strokeStyle = 'rgba(196, 181, 253, 0.24)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let px = 0; px <= samplesToDraw; px++) {
                const u = px / samplesToDraw;
                const tSec = u * safeLoop;
                const idx = Math.min(steps - 1, Math.max(0, Math.round(tSec * fps)));
                const x = u * W;
                const y = valToY(raw[idx] || 0);
                if (px === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();

            // 2. Courbe finale de modulation audio (lissée + punch + falloff + zones sculptées)
            const grad = ctx.createLinearGradient(0, padTop, 0, H);
            grad.addColorStop(0, 'rgba(251, 191, 36, 0.42)');
            grad.addColorStop(0.35, 'rgba(52, 211, 153, 0.32)');
            grad.addColorStop(1, 'rgba(16, 185, 129, 0.03)');

            ctx.beginPath();
            ctx.moveTo(0, H - padBot);
            for (let px = 0; px <= samplesToDraw; px++) {
                const u = px / samplesToDraw;
                const tSec = u * safeLoop;
                const pos = Math.max(0, tSec * fps);
                const i0 = Math.min(steps - 1, Math.floor(pos));
                const i1 = Math.min(steps - 1, i0 + 1);
                const frac = pos - i0;
                const v = envelope[i0] * (1 - frac) + envelope[i1] * frac;
                ctx.lineTo(u * W, valToY(v));
            }
            ctx.lineTo(W, H - padBot);
            ctx.closePath();
            ctx.fillStyle = grad;
            ctx.fill();

            ctx.beginPath();
            for (let px = 0; px <= samplesToDraw; px++) {
                const u = px / samplesToDraw;
                const tSec = u * safeLoop;
                const pos = Math.max(0, tSec * fps);
                const i0 = Math.min(steps - 1, Math.floor(pos));
                const i1 = Math.min(steps - 1, i0 + 1);
                const frac = pos - i0;
                const v = envelope[i0] * (1 - frac) + envelope[i1] * frac;
                const x = u * W;
                const y = valToY(v);
                if (px === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = mod?.enabled === false ? 'rgba(148, 163, 184, 0.55)' : '#34d399';
            ctx.lineWidth = 1.65;
            ctx.stroke();

            // Aiguille du Playhead
            const playX = Math.max(0, Math.min(W, ((evalTime % safeLoop) / safeLoop) * W));
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(playX, 0);
            ctx.lineTo(playX, H);
            ctx.stroke();
        } else {
            // Oscilloscope roulant (entrée live sans piste décodée)
            const buf = rollingRef.current;
            if (buf.length > 1) {
                ctx.beginPath();
                buf.forEach((pt, i) => {
                    const x = (i / Math.max(1, buf.length - 1)) * W;
                    const y = valToY(pt.raw);
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                });
                ctx.strokeStyle = 'rgba(196, 181, 253, 0.25)';
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.beginPath();
                buf.forEach((pt, i) => {
                    const x = (i / Math.max(1, buf.length - 1)) * W;
                    const y = valToY(pt.out);
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                });
                ctx.strokeStyle = '#34d399';
                ctx.lineWidth = 1.6;
                ctx.stroke();
            } else {
                ctx.fillStyle = 'rgba(255,255,255,0.32)';
                ctx.font = '10px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(
                    tx('Ajoute une piste audio pour prévisualiser toute la courbe', 'Add an audio track to preview the full curve'),
                    W / 2,
                    H / 2 + 3,
                );
            }
        }
    }, [envelopeData, zones, dragSpan, brushMode, evalTime, safeLoop, mod?.threshold, mod?.ceiling, mod?.transientBoost, mod?.enabled, outVal, tx]);

    const handlePointerDown = (e) => {
        if (e.button !== 0) return;
        const el = canvasRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const xToSec = (clientX) => {
            const u = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
            return u * safeLoop;
        };
        const t0 = xToSec(e.clientX);

        // Alt+Drag gomme toujours un pic même en mode navigation
        const effectiveMode = e.altKey ? 'erase' : e.shiftKey ? 'boost' : brushMode;

        if (effectiveMode === 'seek') {
            onSeek?.(t0);
            const onMove = (ev) => onSeek?.(xToSec(ev.clientX));
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            return;
        }

        e.preventDefault();
        let latest = { start: t0, end: t0 };
        setDragSpan(latest);

        const onMove = (ev) => {
            latest = { start: t0, end: xToSec(ev.clientX) };
            setDragSpan(latest);
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            setDragSpan(null);
            let s0 = Math.min(latest.start, latest.end);
            let s1 = Math.max(latest.start, latest.end);
            if (s1 - s0 < 0.08) {
                // Un simple clic sur un pic crée une gomme ponctuelle de 0.32s centrée sur le clic
                const half = effectiveMode === 'erase' ? 0.16 : 0.6;
                s0 = Math.max(0, t0 - half);
                s1 = Math.min(safeLoop, t0 + half);
            }
            const nextZone = {
                id: `skz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                start: Number(s0.toFixed(3)),
                end: Number(s1.toFixed(3)),
                gain: effectiveMode === 'boost' ? 1.85 : 0,
                kind: effectiveMode === 'boost' ? 'boost' : 'erase',
            };
            onUpdateZones?.(normalizeAudioModZones([...zones, nextZone]));
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const cycleZoneGain = (zId) => {
        const next = zones.map((z) => {
            if (z.id !== zId) return z;
            if (z.kind === 'boost' || z.gain > 1) {
                const nextGain = z.gain < 1.6 ? 1.85 : z.gain < 2.2 ? 2.4 : 1.45;
                return { ...z, gain: nextGain, kind: 'boost' };
            }
            const nextGain = z.gain <= 0.02 ? 0.25 : 0;
            return { ...z, gain: nextGain, kind: nextGain === 0 ? 'erase' : 'tame' };
        });
        onUpdateZones?.(next);
    };

    const removeZone = (zId) => {
        onUpdateZones?.(zones.filter((z) => z.id !== zId));
    };

    return (
        <div className="mt-1.5 rounded border border-white/10 bg-black/45 p-1.5">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                <span className="text-[9px] font-semibold uppercase tracking-wide text-white/55">
                    {tx('Aperçu Courbe & Sculpture', 'Live Curve & Sculpt')}
                </span>
                <div className="flex items-center gap-0.5">
                    <button
                        type="button"
                        onClick={() => setBrushMode('seek')}
                        className={`rounded px-1.5 py-0.5 text-[8.5px] font-medium transition ${
                            brushMode === 'seek'
                                ? 'bg-white/20 text-white'
                                : 'bg-white/[0.04] text-white/55 hover:text-white/85'
                        }`}
                        title={tx('Cliquer-glisser sur la courbe pour déplacer la tête de lecture', 'Click-drag on the curve to scrub playhead')}
                    >
                        {tx('Lire', 'Scrub')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setBrushMode('erase')}
                        className={`rounded px-1.5 py-0.5 text-[8.5px] font-semibold transition ${
                            brushMode === 'erase'
                                ? 'border border-rose-400/60 bg-rose-500/25 text-rose-200'
                                : 'bg-white/[0.04] text-rose-200/70 hover:bg-rose-500/15'
                        }`}
                        title={tx('Glisser sur la courbe (ou Alt+Glisser) pour gommer un pic indésirable', 'Drag across the curve (or Alt+Drag) to erase an unwanted spike')}
                    >
                        {tx('Gommer pic', 'Erase Spike')}
                    </button>
                    <button
                        type="button"
                        onClick={() => setBrushMode('boost')}
                        className={`rounded px-1.5 py-0.5 text-[8.5px] font-semibold transition ${
                            brushMode === 'boost'
                                ? 'border border-amber-400/60 bg-amber-500/25 text-amber-200'
                                : 'bg-white/[0.04] text-amber-200/75 hover:bg-amber-500/15'
                        }`}
                        title={tx('Glisser sur le refrain / drop (ou Maj+Glisser) pour accentuer uniquement ce passage', 'Drag across the drop (or Shift+Drag) to boost only that section')}
                    >
                        {tx('+Drop', '+Drop')}
                    </button>
                </div>
            </div>

            <canvas
                ref={canvasRef}
                width={320}
                height={68}
                onPointerDown={handlePointerDown}
                className={`block h-[64px] w-full select-none rounded border border-white/10 ${
                    brushMode === 'erase'
                        ? 'cursor-cell'
                        : brushMode === 'boost'
                            ? 'cursor-crosshair'
                            : 'cursor-pointer'
                }`}
            />

            {zones.length > 0 && (
                <div className="mt-1 flex flex-wrap items-center gap-1">
                    {zones.map((z) => {
                        const isBoost = z.gain > 1;
                        return (
                            <span
                                key={z.id}
                                className={`inline-flex items-center gap-1 rounded border px-1 py-0.5 text-[8.5px] ${
                                    isBoost
                                        ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                                        : 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                                }`}
                            >
                                <button
                                    type="button"
                                    onClick={() => cycleZoneGain(z.id)}
                                    title={tx('Cliquer pour ajuster la force de cette zone', 'Click to cycle zone strength')}
                                    className="font-mono hover:underline"
                                >
                                    {isBoost ? `${z.start.toFixed(1)}–${z.end.toFixed(1)}s ×${z.gain}` : `${z.start.toFixed(1)}–${z.end.toFixed(1)}s (${Math.round(z.gain * 100)}%)`}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => removeZone(z.id)}
                                    className="opacity-70 hover:opacity-100"
                                    title={tx('Supprimer cette zone', 'Remove zone')}
                                >
                                    ✕
                                </button>
                            </span>
                        );
                    })}
                    <button
                        type="button"
                        onClick={() => onUpdateZones?.([])}
                        className="text-[8.5px] text-white/45 hover:text-white/80"
                    >
                        {tx('Effacer zones', 'Clear zones')}
                    </button>
                </div>
            )}
        </div>
    );
}

export function AudioModPanel({
    entity,
    entityKind = 'fx',
    paramDefs = [],
    targetOptions = [],
    defaultTarget = 'mix',
    liveAudioBands = {},
    bandsTimeline = null,
    loop = 8,
    audioTracks = [],
    currentTime = 0,
    timeShown,
    onSeek,
    onChangeEntity,
    onChangeMods,
    onBakeKeyframes,
    onOpenCurveInTimeline,
    SliderComponent = DefaultSlider,
    ChoiceComponent = DefaultChoice,
}) {
    const { tx, trLabel } = useI18n();
    const [bakeFidelity, setBakeFidelity] = useState('balanced');
    const [lastBakeNotice, setLastBakeNotice] = useState(null);

    const evalTime = timeShown !== undefined ? timeShown : currentTime;
    const effectiveTimeline = bandsTimeline || liveAudioBands?._timeline || null;
    const mods = getEntityAudioMods(entity, defaultTarget);
    const primarySource = mods[0]?.source || 'master';
    const meterBands =
        primarySource !== 'master' && liveAudioBands?.byTrack?.[primarySource]
            ? liveAudioBands.byTrack[primarySource]
            : liveAudioBands;

    const sourceOptions = [
        { value: 'master', label: tx('Mix Master (Global)', 'Master Mix (Global)') },
        ...(Array.isArray(audioTracks)
            ? audioTracks.map((t) => ({
                  value: t.id,
                  label: `${tx('Piste', 'Track')} : ${t.name || t.id}${t.ghostTrigger ? ' (Trigger)' : ''}`,
              }))
            : []),
    ];

    const translatedBands = AUDIO_REACTIVE_BANDS.filter((b) => b.value !== 'off').map((b) => ({
        ...b,
        label: trLabel(b.label),
    }));

    const translatedModes = AUDIO_MOD_MODES.map((m) => ({
        ...m,
        label: trLabel(m.label),
    }));

    const translatedFalloffs = AUDIO_MOD_FALLOFF_MODES.map((m) => ({
        ...m,
        label: trLabel(m.label),
    }));

    const translatedTargets = targetOptions.map((o) => ({
        ...o,
        label: trLabel(o.label),
    }));

    const updateModsList = (nextMods) => {
        const clean = nextMods.filter((m) => m && m.band && m.band !== 'off');
        if (typeof onChangeMods === 'function') {
            onChangeMods(clean);
            return;
        }
        if (typeof onChangeEntity === 'function') {
            onChangeEntity({
                audioMods: clean.length > 0 ? clean : undefined,
                audioMod: clean[0] || undefined,
            });
        }
    };

    const addModulator = () => {
        const usedTargets = new Set(mods.map((m) => m.target));
        const nextTarget = targetOptions.find((o) => !usedTargets.has(o.value))?.value || defaultTarget;
        const nextBand = mods.length === 0 ? 'bass' : mods.length === 1 ? 'highs' : 'mids';
        updateModsList([
            ...mods,
            {
                id: `sk-${mods.length + 1}-${nextBand}-${nextTarget}`,
                band: nextBand,
                target: nextTarget,
                mode: 'instant',
                amount: 0.75,
                threshold: 0.08,
                ceiling: 0.92,
                punch: 1.0,
                transientBoost: 0,
                smoothMs: 0,
                attackMs: 0,
                releaseMs: 120,
                falloffMode: 'exponential',
                enabled: true,
            },
        ]);
    };

    const updateModAt = (index, patch) => {
        const next = mods.map((m, i) => (i === index ? { ...m, ...patch } : m));
        updateModsList(next);
    };

    const removeModAt = (index) => {
        updateModsList(mods.filter((_, i) => i !== index));
    };

    const handleBakeMod = (index) => {
        const mod = mods[index];
        if (!mod || !effectiveTimeline) return;
        const target = mod.target || defaultTarget;
        const paramMeta = Array.isArray(paramDefs) ? paramDefs.find((p) => p.key === target) : null;
        const baked = bakeAudioModToKeyframes({
            entity,
            entityKind,
            mod,
            bandsTimeline: effectiveTimeline,
            loop,
            paramMeta,
            fidelity: bakeFidelity,
        });
        const mutedMods = mods.map((m, i) => (i === index ? { ...m, enabled: false } : m));
        const nextKeyframes = {
            ...(entity?.keyframes || {}),
            [baked.target]: baked.keyframes,
        };
        if (typeof onBakeKeyframes === 'function') {
            onBakeKeyframes({
                target: baked.target,
                keyframes: baked.keyframes,
                nextKeyframes,
                nextMods: mutedMods,
            });
        } else if (typeof onChangeEntity === 'function') {
            onChangeEntity({
                keyframes: nextKeyframes,
                audioMods: mutedMods,
                audioMod: mutedMods[0] || undefined,
            });
        }
        setLastBakeNotice({ target: baked.target, count: baked.count });
        onOpenCurveInTimeline?.(baked.target);
    };

    return (
        <div className="mt-2 border-t border-white/10 pt-1.5">
            <div className="flex items-center justify-between">
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-300/95">
                    {tx('Modulation audio · Modulateurs ({count})', 'Audio Modulation · Modulators ({count})', { count: mods.length })}
                </span>
                <button
                    type="button"
                    onClick={addModulator}
                    className="rounded border border-emerald-400/40 bg-emerald-400/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-emerald-200 hover:bg-emerald-400/25"
                >
                    {tx('+ Ajouter Sound Key', '+ Add Sound Key')}
                </button>
            </div>

            {mods.length > 0 && (
                <div className="mt-1.5 grid grid-cols-5 gap-1 rounded-md border border-white/10 bg-black/50 p-1.5">
                    {BAND_META.map((b) => {
                        const val = Math.min(1, Math.max(0, Number(meterBands?.[b.key]) || 0));
                        const activeMod = mods.find((m) => m.band === b.key);
                        const thr = activeMod ? (activeMod.threshold ?? 0.08) : null;
                        const ceil = activeMod ? (activeMod.ceiling ?? 0.92) : null;
                        return (
                            <div
                                key={b.key}
                                className={`flex flex-col items-center rounded px-1 py-0.5 ${
                                    activeMod ? 'bg-white/[0.06] ring-1 ring-emerald-400/40' : ''
                                }`}
                                title={`${b.short} (${b.freq}) : ${Math.round(val * 100)} %`}
                            >
                                <div className="relative h-10 w-full overflow-hidden rounded-sm bg-white/[0.06]">
                                    {activeMod && (
                                        <div
                                            className="pointer-events-none absolute inset-x-0 z-10 border-y border-amber-300/80 bg-amber-300/15"
                                            style={{
                                                bottom: `${Math.round(thr * 100)}%`,
                                                height: `${Math.max(4, Math.round((ceil - thr) * 100))}%`,
                                            }}
                                        />
                                    )}
                                    <div
                                        className="absolute inset-x-0 bottom-0 transition-all duration-75"
                                        style={{
                                            height: `${Math.round(val * 100)}%`,
                                            backgroundColor: b.color,
                                        }}
                                    />
                                </div>
                                <span className="mt-0.5 text-[8.5px] font-bold tracking-tight text-white/80">{b.short}</span>
                            </div>
                        );
                    })}
                </div>
            )}

            {mods.length === 0 ? (
                <p className="mt-1 text-[10px] text-white/40">
                    {tx(
                        'Anime n’importe quel paramètre en temps réel sur les Basses (Kick), Médiums (Snare) ou Aigus.',
                        'Drive any parameter in real time from Bass (Kick), Mids (Snare) or Highs.',
                    )}
                </p>
            ) : (
                <div className="mt-1.5 space-y-2">
                    {mods.map((mod, idx) => {
                        const isEnabled = mod.enabled !== false;
                        const outVal = isEnabled
                            ? evaluateAudioMod(mod, evalTime, liveAudioBands, effectiveTimeline)
                            : 0;
                        const effPunch = resolveModPunch(mod);
                        const smoothMs = Number(mod.smoothMs ?? 0) || 0;
                        const attackMs = Number(mod.attackMs ?? 0) || 0;
                        const releaseMs = Number(mod.releaseMs ?? 0) || 0;
                        const transientBoost = Number(mod.transientBoost ?? 0) || 0;

                        return (
                            <div
                                key={mod.id || idx}
                                className={`rounded-md border p-1.5 ${
                                    isEnabled
                                        ? 'border-emerald-400/25 bg-emerald-950/15'
                                        : 'border-white/10 bg-white/[0.03] opacity-80'
                                }`}
                            >
                                <div className="mb-1 flex items-center justify-between gap-1">
                                    <div className="flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => updateModAt(idx, { enabled: !isEnabled })}
                                            className={`rounded px-1.5 py-0.5 text-[8.5px] font-bold uppercase ${
                                                isEnabled
                                                    ? 'bg-emerald-400/25 text-emerald-200 ring-1 ring-emerald-400/50'
                                                    : 'bg-white/10 text-white/45'
                                            }`}
                                            title={tx('Activer / mettre en sourdine ce modulateur live', 'Enable / mute this live modulator')}
                                        >
                                            {isEnabled ? 'ON' : 'MUTE'}
                                        </button>
                                        <span className="text-[9.5px] font-semibold text-emerald-200">
                                            {tx('Clé #{idx} · Sortie {pct} %', 'Key #{idx} · Output {pct}%', {
                                                idx: idx + 1,
                                                pct: Math.round(outVal * 100),
                                            })}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <span className="inline-block h-1.5 w-10 overflow-hidden rounded bg-white/10">
                                            <span
                                                className="block h-full bg-emerald-400 transition-all duration-75"
                                                style={{ width: `${Math.min(100, Math.round(outVal * 100))}%` }}
                                            />
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => removeModAt(idx)}
                                            className="rounded px-1 text-[10px] text-white/45 hover:bg-white/10 hover:text-red-300"
                                            title={tx('Supprimer ce modulateur audio', 'Remove this audio modulator')}
                                        >
                                            ✕
                                        </button>
                                    </div>
                                </div>

                                {/* Préréglages 1-clic Impact vs Smooth */}
                                <div className="mb-1.5 flex flex-wrap gap-1">
                                    {AUDIO_MOD_PRESETS.map((preset) => (
                                        <button
                                            key={preset.id}
                                            type="button"
                                            onClick={() => updateModAt(idx, { ...preset.patch, enabled: true })}
                                            title={trLabel(preset.desc)}
                                            className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[8.5px] font-medium text-white/75 hover:border-emerald-400/40 hover:bg-emerald-400/15 hover:text-emerald-100"
                                        >
                                            <StudioIcon glyph={preset.icon} className="mr-1" />{trLabel(preset.label)}
                                        </button>
                                    ))}
                                </div>

                                {/* Prévisualisation complète de la courbe de modulation audio + Gomme de pic / Boost Drop */}
                                <AudioModCurvePreview
                                    mod={mod}
                                    bandsTimeline={effectiveTimeline}
                                    liveAudioBands={liveAudioBands}
                                    evalTime={evalTime}
                                    loop={loop}
                                    outVal={outVal}
                                    onSeek={onSeek}
                                    onUpdateZones={(zones) => updateModAt(idx, { zones: zones.length > 0 ? zones : undefined })}
                                    tx={tx}
                                />

                                <div className="mt-1.5">
                                    {sourceOptions.length > 1 && (
                                        <ChoiceComponent
                                            label={tx('Source Audio (Bus / Piste)', 'Audio Source (Bus / Track)')}
                                            value={mod.source || 'master'}
                                            options={sourceOptions}
                                            onChange={(source) => updateModAt(idx, { source })}
                                        />
                                    )}
                                    <ChoiceComponent
                                        label={tx('Bande de fréquence (Source)', 'Frequency Band (Input)')}
                                        value={mod.band || 'bass'}
                                        options={translatedBands}
                                        onChange={(band) => updateModAt(idx, { band })}
                                    />
                                    <ChoiceComponent
                                        label={tx('Paramètre cible modulé', 'Target Parameter')}
                                        value={mod.target || defaultTarget}
                                        options={translatedTargets}
                                        onChange={(target) => updateModAt(idx, { target })}
                                    />
                                    <ChoiceComponent
                                        label={tx('Mode de réponse (modulation audio)', 'Response Mode')}
                                        value={mod.mode || 'instant'}
                                        options={translatedModes}
                                        onChange={(mode) => {
                                            const defaultPunch = mode === 'pulse' ? 1.85 : 1.0;
                                            updateModAt(idx, { mode, punch: defaultPunch });
                                        }}
                                    />
                                </div>

                                <div className="mt-1 grid grid-cols-3 gap-1.5">
                                    <SliderComponent
                                        label={tx('Intensité', 'Amount')}
                                        value={mod.amount ?? 0.75}
                                        min={-2}
                                        max={2}
                                        step={0.05}
                                        defaultValue={0.75}
                                        format={(v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}%`}
                                        onChange={(amount) => updateModAt(idx, { amount })}
                                    />
                                    <SliderComponent
                                        label={tx('Seuil (Gate)', 'Threshold (Gate)')}
                                        value={mod.threshold ?? 0.08}
                                        min={0}
                                        max={0.85}
                                        step={0.01}
                                        defaultValue={0.08}
                                        format={(v) => `${Math.round(v * 100)}%`}
                                        onChange={(threshold) => updateModAt(idx, { threshold })}
                                    />
                                    <SliderComponent
                                        label={tx('Plafond (Peak)', 'Ceiling (Peak)')}
                                        value={mod.ceiling ?? 0.92}
                                        min={0.15}
                                        max={1}
                                        step={0.01}
                                        defaultValue={0.92}
                                        format={(v) => `${Math.round(v * 100)}%`}
                                        onChange={(ceiling) => updateModAt(idx, { ceiling })}
                                    />
                                </div>

                                {/* Nouveaux réglages de modulation audio : Smooth vs Impact Fort + Enveloppe Attaque / Chute */}
                                <div className="mt-1.5 rounded border border-emerald-400/15 bg-black/30 p-1.5">
                                    <div className="mb-0.5 flex items-center justify-between text-[9px] font-semibold uppercase tracking-wide text-emerald-200/80">
                                        <span>{tx('Dynamique : Smooth ↔ Impact Fort', 'Dynamics: Smooth ↔ Hard Impact')}</span>
                                        <span className="font-mono text-[8.5px] text-white/50">
                                            {effPunch >= 1.5
                                                ? tx('Percutant', 'Punchy')
                                                : smoothMs >= 90 || effPunch < 0.85
                                                    ? tx('Soyeux', 'Silky')
                                                    : tx('Naturel', 'Balanced')}
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        <SliderComponent
                                            label={tx('Lissage (Smooth)', 'Smoothing')}
                                            value={smoothMs}
                                            min={0}
                                            max={500}
                                            step={5}
                                            defaultValue={0}
                                            format={(v) => `${Math.round(v)}ms`}
                                            onChange={(v) => updateModAt(idx, { smoothMs: v })}
                                        />
                                        <SliderComponent
                                            label={tx('Impact (Punch)', 'Impact (Punch)')}
                                            value={effPunch}
                                            min={0.25}
                                            max={4.0}
                                            step={0.05}
                                            defaultValue={1.0}
                                            format={(v) => `${Number(v).toFixed(2)}×`}
                                            onChange={(v) => updateModAt(idx, { punch: v })}
                                        />
                                        <SliderComponent
                                            label={tx('Transitoires', 'Transients')}
                                            value={transientBoost}
                                            min={0}
                                            max={1.5}
                                            step={0.05}
                                            defaultValue={0}
                                            format={(v) => `+${Math.round(v * 100)}%`}
                                            onChange={(v) => updateModAt(idx, { transientBoost: v })}
                                        />
                                    </div>
                                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                                        <SliderComponent
                                            label={tx('Attaque (Montée)', 'Attack (Rise)')}
                                            value={attackMs}
                                            min={0}
                                            max={350}
                                            step={5}
                                            defaultValue={0}
                                            format={(v) => `${Math.round(v)}ms`}
                                            onChange={(v) => updateModAt(idx, { attackMs: v })}
                                        />
                                        <SliderComponent
                                            label={tx('Chute (Falloff)', 'Release (Falloff)')}
                                            value={releaseMs}
                                            min={0}
                                            max={1200}
                                            step={10}
                                            defaultValue={120}
                                            format={(v) => `${Math.round(v)}ms`}
                                            onChange={(v) => updateModAt(idx, {
                                                releaseMs: v,
                                                falloffMode: v > 0 && (!mod.falloffMode || mod.falloffMode === 'instant') ? 'exponential' : mod.falloffMode,
                                            })}
                                        />
                                    </div>
                                    {releaseMs > 0 && (
                                        <ChoiceComponent
                                            label={tx('Courbe de chute (Falloff)', 'Falloff Curve')}
                                            value={mod.falloffMode || 'exponential'}
                                            options={translatedFalloffs}
                                            onChange={(falloffMode) => updateModAt(idx, { falloffMode })}
                                        />
                                    )}
                                </div>

                                {/* Conversion 1-clic : Bake Audio -> Keyframes éditables dans la Timeline */}
                                {(typeof onBakeKeyframes === 'function' || typeof onChangeEntity === 'function') && (
                                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 border-t border-white/10 pt-1.5">
                                        <div className="flex items-center gap-1">
                                            <select
                                                value={bakeFidelity}
                                                onChange={(e) => setBakeFidelity(e.target.value)}
                                                className="rounded border border-white/15 bg-(--k-surface) px-1 py-0.5 text-[9px] text-white/80"
                                                title={tx('Densité des Keyframes générés', 'Generated keyframe density')}
                                            >
                                                <option value="smooth">{tx('Courbe fluide (peu de clés)', 'Smooth (fewer keys)')}</option>
                                                <option value="balanced">{tx('Équilibré (recommandé)', 'Balanced (recommended)')}</option>
                                                <option value="detailed">{tx('Haute précision (pics fins)', 'High precision (fine peaks)')}</option>
                                            </select>
                                        </div>
                                        <button
                                            type="button"
                                            disabled={!effectiveTimeline}
                                            onClick={() => handleBakeMod(idx)}
                                            className="rounded border border-amber-400/45 bg-amber-400/15 px-2 py-0.5 text-[9.5px] font-semibold text-amber-200 hover:bg-amber-400/25 disabled:cursor-not-allowed disabled:opacity-40"
                                            title={tx(
                                                'Convertit cette courbe de modulation audio en Keyframes modifiables point par point dans la Timeline (et coupe le modulateur live)',
                                                'Convert this audio modulation curve into editable Timeline Keyframes (and mute the live modulator)',
                                            )}
                                        >
                                            {tx('Figer en Keyframes', 'Bake to Keyframes')}
                                        </button>
                                    </div>
                                )}
                                {lastBakeNotice && lastBakeNotice.target === (mod.target || defaultTarget) && (
                                    <p className="mt-1 text-[9px] text-amber-200/85">
                                        {tx(
                                            '✓ {count} Keyframes générés sur « {target} » — modifiables dans la Timeline !',
                                            '✓ {count} Keyframes baked to “{target}” — editable in the Timeline!',
                                            lastBakeNotice,
                                        )}
                                    </p>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

// ---------------------------------------------------------------------------
// 3. Keyframe Diamond & Navigation Mini-Controls
//    Supports both `currentTime` / `timeShown`, `onChangeEntity` / `onUpdateEntity`,
//    and `onOpenCurveInTimeline` / `onOpenCurveEditor`.
// ---------------------------------------------------------------------------
export function KeyframeControls({
    entity,
    paramKey,
    currentValue,
    currentTime,
    timeShown,
    onChangeEntity,
    onUpdateEntity,
    onSeek,
    onOpenCurveInTimeline,
    onOpenCurveEditor,
}) {
    const { tx } = useI18n();
    const evalTime = Number.isFinite(timeShown)
        ? timeShown
        : Number.isFinite(currentTime)
            ? currentTime
            : 0;
    const openCurve = onOpenCurveInTimeline || onOpenCurveEditor;

    const kfs = getParamKeyframes(entity, paramKey);
    const hasAny = kfs.length > 0;
    const atCurrent = kfs.find((k) => Math.abs(k.t - evalTime) <= 0.04);
    const prevKf = [...kfs].reverse().find((k) => k.t < evalTime - 0.04);
    const nextKf = kfs.find((k) => k.t > evalTime + 0.04);

    const toggleAtPlayhead = (e) => {
        e.stopPropagation();
        if (typeof onUpdateEntity === 'function') {
            onUpdateEntity((prev) => {
                const src = prev || entity;
                const liveKfs = getParamKeyframes(src, paramKey);
                const existing = liveKfs.find((k) => Math.abs(k.t - evalTime) <= 0.04);
                return existing
                    ? deleteKeyframe(src, paramKey, existing.id)
                    : upsertKeyframe(src, paramKey, evalTime, currentValue, 'ease');
            });
            return;
        }
        if (typeof onChangeEntity === 'function') {
            if (atCurrent) {
                onChangeEntity(deleteKeyframe(entity, paramKey, atCurrent.id));
            } else {
                onChangeEntity(upsertKeyframe(entity, paramKey, evalTime, currentValue, 'ease'));
            }
        }
    };

    return (
        <span className="inline-flex items-center gap-0.5">
            {hasAny && (
                <button
                    type="button"
                    disabled={!prevKf}
                    onClick={(e) => {
                        e.stopPropagation();
                        if (prevKf) onSeek?.(prevKf.t);
                    }}
                    className="rounded px-0.5 text-[9px] text-white/45 hover:text-white disabled:opacity-20"
                    title={tx('Aller au keyframe précédent', 'Jump to previous keyframe')}
                >
                    ◀
                </button>
            )}
            <button
                type="button"
                onClick={toggleAtPlayhead}
                className={`rounded px-1 text-[10px] leading-none transition-colors ${
                    atCurrent
                        ? 'text-amber-300 drop-shadow-[0_0_4px_rgba(252,211,77,0.8)]'
                        : hasAny
                            ? 'text-(--k-accent) hover:text-amber-200'
                            : 'text-white/25 hover:text-white/75'
                }`}
                title={
                    atCurrent
                        ? tx('Retirer le keyframe à {t}s ({n} pts)', 'Remove keyframe at {t}s ({n} pts)', {
                              t: evalTime.toFixed(2),
                              n: kfs.length,
                          })
                        : tx('Ajouter un keyframe à la tête de lecture ({t}s)', 'Add keyframe at playhead ({t}s)', {
                              t: evalTime.toFixed(2),
                          })
                }
            >
                {atCurrent || hasAny ? '◆' : '◇'}
            </button>
            {hasAny && (
                <>
                    <button
                        type="button"
                        disabled={!nextKf}
                        onClick={(e) => {
                            e.stopPropagation();
                            if (nextKf) onSeek?.(nextKf.t);
                        }}
                        className="rounded px-0.5 text-[9px] text-white/45 hover:text-white disabled:opacity-20"
                        title={tx('Aller au keyframe suivant', 'Jump to next keyframe')}
                    >
                        ▶
                    </button>
                    {openCurve && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                openCurve(paramKey);
                            }}
                            className="rounded bg-(--k-accent)/15 px-1 py-0.5 text-[8.5px] font-semibold text-(--k-accent-soft) hover:bg-(--k-accent)/30"
                            title={tx('Éditer la courbe d’automation dans la Timeline NLE', 'Edit automation curve in NLE Timeline')}
                        >
                            {kfs.length} pt{kfs.length > 1 ? 's' : ''}
                        </button>
                    )}
                </>
            )}
        </span>
    );
}
