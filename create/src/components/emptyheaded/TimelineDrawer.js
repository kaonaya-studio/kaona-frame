'use client';

// Multitrack NLE Timeline Drawer for Kaona Create (/visuals):
//   - Timecode ruler (mm:ss:ff) + optional musical BPM grid & transient beat markers
//   - Smooth scrubbable Playhead with magnetic snapping (Shift = bypass snap)
//   - Horizontal zoom (Ctrl/Alt + Wheel around the pointer, + / -, Shift+Z to fit) & resizable height
//   - Editing keys: V/A select, B/C blade, J/K/L, arrows, Home/End, ripple delete
//     (timelineShortcuts.js; scoped to the timeline when they clash with studio keys)
//   - 3 stacked track families:
//       1. Visual Layer Tracks (move, trim, S / Ctrl+B split, white Fade-In/Out handles, X crossfades)
//       2. Temporal Effect Envelopes & Keyframe Automation Curves (all numeric shader params!)
//       3. Modular 48 kHz Stereo Audio Tracks (drag & drop .wav/.flac/.mp3/.m4a/.ogg,
//          gain-scaled Waveform Canvas, split, Mute/Solo/Ghost Trigger, Equal-Power Crossfades).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EFFECT_BY_TYPE } from './effects';
import {
    FADE_CURVES,
    KEYFRAME_CURVES,
    LAYER_AUTOMATABLE_PARAMS,
    TRANSITION_TYPES,
    applyFadeCurve,
    autoSequenceLayers,
    cloneAudioClip,
    cloneTimelineSegment,
    computeTrackCrossfades,
    countEntityKeyframes,
    createSegmentCrossfade,
    dbToLinear,
    deleteKeyframe,
    evaluateKeyframesAt,
    formatDb,
    formatTimecode,
    getEffectSegments,
    getEntityAudioMods,
    getLayerSegments,
    getParamKeyframes,
    hasEffectTimelineEdits,
    hasKeyframes,
    isAudioTrackAudible,
    isVisualLayerRendered,
    snapTimelineTime,
    syncSegmentsToEntity,
    upsertKeyframe,
} from './timeline';
import {
    eraseKeyframesSpikesInRange,
    evaluateAudioModPro,
    resolveTargetModulationSpec,
    scaleKeyframesPeaksInRange,
    smoothKeyframesRange,
} from './audioModEngine';
import { useI18n } from './i18n';
import { extractMediaFilmstrip, getCachedFilmstrip } from './videoFilmstrip';
import { StudioIcon } from './StudioIcon.js';
import { timelineShortcutRows } from './timelineShortcuts.js';
import { flashCutHalves, revealNewRows, timelineItemIds } from './kaonaKit.js';

const HEADER_W = 224;

function EnvelopeCurveSvg({ duration, fadeInSec, fadeOutSec, curve = 'ease', color = '#ffffff', fillAlpha = 0.16 }) {
    const span = Math.max(0.01, duration);
    const fi = Math.min(span, Math.max(0, Number(fadeInSec) || 0));
    const fo = Math.min(span, Math.max(0, Number(fadeOutSec) || 0));
    if (fi <= 1e-3 && fo <= 1e-3) return null;

    const fiPct = (fi / span) * 100;
    const foPct = (fo / span) * 100;
    const pts = [];
    const steps = 16;

    if (fi > 1e-3) {
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const x = u * fiPct;
            const y = (1 - applyFadeCurve(u, curve)) * 100;
            pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
        }
    } else {
        pts.push('0,0');
    }

    if (fo > 1e-3) {
        const startX = Math.max(fiPct, 100 - foPct);
        pts.push(`${startX.toFixed(2)},0`);
        for (let i = 1; i <= steps; i++) {
            const u = i / steps;
            const x = startX + u * (100 - startX);
            const y = (1 - applyFadeCurve(1 - u, curve)) * 100;
            pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
        }
    } else {
        pts.push('100,0');
    }

    const polyline = pts.join(' ');
    const polygon = `0,100 ${polyline} 100,100`;

    return (
        <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            aria-hidden="true"
        >
            <polygon points={polygon} fill={color} fillOpacity={fillAlpha} />
            <polyline
                points={polyline}
                fill="none"
                stroke={color}
                strokeWidth="1.6"
                vectorEffect="non-scaling-stroke"
                strokeOpacity="0.9"
            />
        </svg>
    );
}

function CrossfadeOverlayBox({ xfade, loop, color = '#bdabe8', equalPower = false, onCycleTransition = null }) {
    const { tx } = useI18n();
    const leftPct = (xfade.start / loop) * 100;
    const widthPct = ((xfade.end - xfade.start) / loop) * 100;
    if (widthPct <= 0.02) return null;

    const steps = 16;
    const inPts = [];
    const outPts = [];
    for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const x = u * 100;
        const wIn = equalPower ? Math.sin(u * Math.PI * 0.5) : applyFadeCurve(u, 'ease');
        const wOut = equalPower ? Math.cos(u * Math.PI * 0.5) : 1 - wIn;
        inPts.push(`${x.toFixed(1)},${((1 - wIn) * 100).toFixed(1)}`);
        outPts.push(`${x.toFixed(1)},${((1 - wOut) * 100).toFixed(1)}`);
    }

    const isGpu = xfade.transition && xfade.transition !== 'dissolve';

    return (
        <div
            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
            className={`pointer-events-none absolute inset-y-0.5 z-20 rounded border backdrop-blur-[1px] ${
                isGpu ? 'border-amber-300/75 bg-amber-500/20' : 'border-white/45 bg-black/35'
            }`}
            title={`Transition: ${xfade.transition || 'dissolve'} (${xfade.duration.toFixed(2)} s${equalPower ? ' · Equal-Power cos/sin' : ''})`}
        >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full">
                <polyline
                    points={inPts.join(' ')}
                    fill="none"
                    stroke={isGpu ? '#fcd34d' : color}
                    strokeWidth="1.6"
                    vectorEffect="non-scaling-stroke"
                />
                <polyline
                    points={outPts.join(' ')}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.6"
                    strokeDasharray="3 2"
                    vectorEffect="non-scaling-stroke"
                />
            </svg>
            {onCycleTransition && (
                <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                        e.stopPropagation();
                        onCycleTransition(xfade);
                    }}
                    title={tx(
                        'Cliquer pour changer la Transition GPU (Whip Pan, Flash Halation, Luma Melt, Datamosh…)',
                        'Click to cycle GPU Transition (Whip Pan, Flash Halation, Luma Melt, Datamosh…)',
                    )}
                    className="pointer-events-auto absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded border border-white/30 bg-(--k-surface)/90 px-1 py-0 text-[8.5px] font-semibold text-amber-200 shadow hover:border-amber-300 hover:text-white"
                >
                    {xfade.badge || '⇄ X'}
                </button>
            )}
        </div>
    );
}

function AudioWaveformCanvas({ clip, decoded, color }) {
    const canvasRef = useRef(null);

    useEffect(() => {
        const c = canvasRef.current;
        if (!c) return;
        const ctx = c.getContext('2d');
        const w = c.width;
        const h = c.height;
        ctx.clearRect(0, 0, w, h);

        const peaks = decoded?.peaks;
        const srcDur = Math.max(0.01, Number(decoded?.duration || clip.duration) || 10);
        const clipDur = Math.max(0.01, clip.end - clip.start);
        const speed = Math.max(0.1, Number(clip.speed) || 1);
        const offset = Math.max(0, Number(clip.offset) || 0);
        const gainLin = Math.min(4, dbToLinear(clip.gainDb ?? 0));
        const midY = h / 2;

        if (!peaks || !peaks.length) {
            ctx.strokeStyle = `${color}55`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, midY);
            ctx.lineTo(w, midY);
            ctx.stroke();
            return;
        }

        const numBuckets = peaks.length / 2;
        ctx.fillStyle = color || '#38bdf8';
        ctx.globalAlpha = 0.78;

        for (let x = 0; x < w; x++) {
            const u = x / Math.max(1, w - 1);
            const secInAudio = offset + u * clipDur * speed;
            let normPos = secInAudio / srcDur;
            if (clip.loopClip) {
                normPos %= 1;
                if (normPos < 0) normPos += 1;
            }
            if (normPos < 0 || normPos > 1) continue;
            const bIdx = Math.min(numBuckets - 1, Math.max(0, Math.floor(normPos * numBuckets)));
            const minV = Math.max(-1, peaks[bIdx * 2] * gainLin);
            const maxV = Math.min(1, peaks[bIdx * 2 + 1] * gainLin);
            const yTop = midY - maxV * (midY - 2);
            const yBot = midY - minV * (midY - 2);
            const barH = Math.max(1.5, yBot - yTop);
            ctx.fillRect(x, yTop, 1, barH);
        }

        // Ticks lumineux des transitoires / beats détectés dans l'audio source
        const clipBeats = decoded?.bpmInfo?.beats || decoded?.beats;
        if (Array.isArray(clipBeats) && clipBeats.length > 0) {
            ctx.fillStyle = 'rgba(253, 224, 71, 0.62)';
            ctx.globalAlpha = 0.85;
            for (let i = 0; i < clipBeats.length; i++) {
                const bt = Number(clipBeats[i]);
                if (!Number.isFinite(bt)) continue;
                const uBeat = (bt - offset) / Math.max(0.001, clipDur * speed);
                if (uBeat < 0 || uBeat > 1) continue;
                const bx = Math.round(uBeat * (w - 1));
                ctx.fillRect(bx, 0, 1, 6);
                ctx.fillRect(bx, h - 6, 1, 6);
            }
        }
        ctx.globalAlpha = 1;
    }, [clip.start, clip.end, clip.offset, clip.speed, clip.gainDb, clip.loopClip, clip.duration, decoded, color]);

    return (
        <canvas
            ref={canvasRef}
            width={420}
            height={44}
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden="true"
        />
    );
}

function VisualSegmentFilmstripCanvas({ file, layer, seg }) {
    const canvasRef = useRef(null);
    const [strip, setStrip] = useState(() => (file ? getCachedFilmstrip(file, layer.kind === 'image' ? 1 : 8) : null));

    useEffect(() => {
        let cancelled = false;
        if (!file || (layer.kind !== 'video' && layer.kind !== 'image')) {
            setStrip(null);
            return undefined;
        }
        const cached = getCachedFilmstrip(file, layer.kind === 'image' ? 1 : 8);
        if (cached) {
            setStrip(cached);
            return undefined;
        }
        extractMediaFilmstrip(file, layer.kind, 8).then((res) => {
            if (!cancelled && res) setStrip(res);
        });
        return () => {
            cancelled = true;
        };
    }, [file, layer.kind]);

    useEffect(() => {
        const c = canvasRef.current;
        if (!c) return;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        const w = c.width;
        const h = c.height;
        ctx.clearRect(0, 0, w, h);
        const frames = strip?.frames;
        if (!frames || !frames.length) return;

        const tileW = Math.max(28, Math.round(h * (16 / 9)));
        const numTiles = Math.max(1, Math.ceil(w / tileW));
        const reverse = Boolean(layer.reverse);
        for (let i = 0; i < numTiles; i++) {
            const u = numTiles > 1 ? i / (numTiles - 1) : 0;
            const norm = reverse ? (1 - u) : u;
            const fIdx = Math.min(frames.length - 1, Math.max(0, Math.floor(norm * frames.length)));
            const frame = frames[fIdx];
            if (frame) {
                ctx.drawImage(frame, i * tileW, 0, tileW - 1, h);
            }
        }
    }, [strip, seg.start, seg.end, layer.reverse]);

    if (!strip?.frames?.length) return null;
    return (
        <canvas
            ref={canvasRef}
            width={360}
            height={30}
            className="pointer-events-none absolute inset-0 h-full w-full opacity-45 mix-blend-screen"
            aria-hidden="true"
        />
    );
}

/**
 * Interactive Keyframe & Automation Curve Editor Lane
 * Supports all numeric shader parameters (`!p.color && !p.options`) and layer transform params.
 */
function AutomationCurveLane({
    kind, // 'layer' | 'fx'
    entity,
    loop,
    timeShown,
    activeParamKey,
    onChangeParamKey,
    onUpdateEntity,
    onSeek,
    snapTime,
    bandsTimeline = null,
    color = '#fbbf24',
    t,
    tx,
    trLabel,
}) {
    const laneRef = useRef(null);
    const [selectedKfId, setSelectedKfId] = useState(null);
    const [rangeSel, setRangeSel] = useState(null); // { start, end } | null

    const paramList = useMemo(() => {
        if (kind === 'layer') {
            return LAYER_AUTOMATABLE_PARAMS.map((p) => ({
                ...p,
                label: trLabel(p.label),
                fallback: Number(entity[p.key] ?? (p.key === 'opacity' || p.key === 'scale' ? 1 : 0)),
            }));
        }
        const def = EFFECT_BY_TYPE[entity.type];
        const fxParams = (def?.params || [])
            .filter((p) => !p.color && !p.options)
            .map((p) => ({
                key: p.key,
                label: trLabel(p.label),
                min: Number(p.min ?? 0),
                max: Number(p.max ?? 1),
                step: Number(p.step ?? 0.01),
                fallback: Number(entity.params?.[p.key] ?? p.value ?? 0),
            }));
        return [
            { key: 'mix', label: `${t('fx.mix')} (0–100%)`, min: 0, max: 1, step: 0.01, fallback: Number(entity.mix ?? 1) },
            ...fxParams,
        ];
    }, [kind, entity, t, trLabel]);

    const currentParam = useMemo(() => {
        const found = paramList.find((p) => p.key === activeParamKey);
        if (found) return found;
        const firstWithKfs = paramList.find((p) => hasKeyframes(entity, p.key));
        return firstWithKfs || paramList[0] || { key: 'mix', label: 'Mix', min: 0, max: 1, step: 0.01, fallback: 1 };
    }, [paramList, activeParamKey, entity]);

    const kfs = useMemo(() => getParamKeyframes(entity, currentParam.key), [entity, currentParam.key]);
    const spanVal = Math.max(1e-6, currentParam.max - currentParam.min);
    const currentVal = evaluateKeyframesAt(kfs, timeShown, currentParam.fallback);

    const selectedKf = useMemo(
        () => kfs.find((k) => k.id === selectedKfId) || kfs.find((k) => Math.abs(k.t - timeShown) <= 0.05) || kfs[0] || null,
        [kfs, selectedKfId, timeShown],
    );

    const curveSvg = useMemo(() => {
        const steps = 140;
        const pts = [];
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const sec = u * loop;
            const val = evaluateKeyframesAt(kfs, sec, currentParam.fallback);
            const normY = Math.min(1, Math.max(0, (val - currentParam.min) / spanVal));
            const x = u * 1000;
            const y = (1 - normY) * 84 + 8;
            pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        }
        const polyline = pts.join(' ');
        const polygon = `0,96 ${polyline} 1000,96`;
        return { polyline, polygon };
    }, [kfs, loop, currentParam.fallback, currentParam.min, spanVal]);

    // Courbe fantôme de modulation audio (repère musical des impacts/drops sous la piste de Keyframes)
    const ghostAudioModPolyline = useMemo(() => {
        if (!bandsTimeline || !bandsTimeline.steps) return null;
        const defaultTarget = kind === 'layer' ? 'scale' : 'mix';
        const mods = getEntityAudioMods(entity, defaultTarget);
        const matchingMod = mods.find((m) => (m.target || defaultTarget) === currentParam.key);
        if (!matchingMod) return null;
        const spec = resolveTargetModulationSpec(kind, entity, currentParam.key, currentParam);
        const amount = Number(matchingMod.amount ?? 0.75) || 0;
        const activeMod = { ...matchingMod, enabled: true };
        const steps = 140;
        const pts = [];
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            const sec = u * loop;
            const energy = evaluateAudioModPro(activeMod, sec, null, bandsTimeline);
            const val = Math.min(spec.max, Math.max(spec.min, spec.base + energy * amount * spec.scale));
            const normY = Math.min(1, Math.max(0, (val - currentParam.min) / spanVal));
            const x = u * 1000;
            const y = (1 - normY) * 84 + 8;
            pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
        }
        return pts.join(' ');
    }, [bandsTimeline, kind, entity, currentParam, loop, spanVal]);

    const applyCurveTransform = (transformFn) => {
        const s0 = rangeSel ? Math.min(rangeSel.start, rangeSel.end) : 0;
        const s1 = rangeSel ? Math.max(rangeSel.start, rangeSel.end) : loop;
        onUpdateEntity((ent) => {
            const existing = getParamKeyframes(ent, currentParam.key);
            if (existing.length === 0) return ent;
            const nextList = transformFn(existing, s0, s1);
            return {
                ...ent,
                keyframes: {
                    ...(ent.keyframes || {}),
                    [currentParam.key]: nextList,
                },
            };
        });
    };

    const handleLanePointerDown = (e) => {
        if (e.button !== 0) return;
        const el = laneRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const xToSec = (clientX) => Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width))) * loop;
        const t0 = xToSec(e.clientX);

        // Alt+Glisser : Gomme directe des pics sous le curseur !
        if (e.altKey) {
            e.preventDefault();
            const brushHalf = Math.max(0.12, loop * 0.025);
            const eraseAt = (centerSec) => {
                onUpdateEntity((ent) => {
                    const existing = getParamKeyframes(ent, currentParam.key);
                    if (existing.length === 0) return ent;
                    const nextList = eraseKeyframesSpikesInRange(
                        existing,
                        Math.max(0, centerSec - brushHalf),
                        Math.min(loop, centerSec + brushHalf),
                        currentParam.fallback,
                    );
                    return {
                        ...ent,
                        keyframes: { ...(ent.keyframes || {}), [currentParam.key]: nextList },
                    };
                });
            };
            eraseAt(t0);
            const onMove = (ev) => eraseAt(xToSec(ev.clientX));
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            return;
        }

        // Glisser sur le fond : sélection de plage temporelle [start, end] pour lisser / gommer / booster un passage précis
        let moved = false;
        let curRange = { start: t0, end: t0 };
        const onMove = (ev) => {
            const t1 = xToSec(ev.clientX);
            if (Math.abs(t1 - t0) > loop * 0.01) {
                moved = true;
                curRange = { start: Math.min(t0, t1), end: Math.max(t0, t1) };
                setRangeSel(curRange);
            }
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            if (!moved) {
                setRangeSel(null);
            }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const startKfDrag = (e, kf) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        setSelectedKfId(kf.id);

        const el = laneRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();

        const onMove = (ev) => {
            const fracX = Math.min(1, Math.max(0, (ev.clientX - rect.left) / Math.max(1, rect.width)));
            const rawT = fracX * loop;
            const nextT = ev.shiftKey ? rawT : snapTime(rawT, kf.id);

            const fracY = Math.min(1, Math.max(0, (ev.clientY - rect.top - 6) / Math.max(1, rect.height - 12)));
            const rawVal = currentParam.min + (1 - fracY) * spanVal;
            const stepped = currentParam.step >= 1 ? Math.round(rawVal) : Number(rawVal.toFixed(3));
            const nextV = Math.min(currentParam.max, Math.max(currentParam.min, stepped));

            onUpdateEntity((ent) => {
                const list = getParamKeyframes(ent, currentParam.key).map((item) => (
                    item.id === kf.id ? { ...item, t: Number(nextT.toFixed(4)), value: nextV, v: nextV } : item
                )).sort((a, b) => a.t - b.t);
                return {
                    ...ent,
                    keyframes: { ...(ent.keyframes || {}), [currentParam.key]: list },
                };
            });
        };

        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const handleDoubleClickLane = (e) => {
        const el = laneRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const fracX = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const rawT = fracX * loop;
        const nextT = snapTime(rawT);

        const fracY = Math.min(1, Math.max(0, (e.clientY - rect.top - 6) / Math.max(1, rect.height - 12)));
        const rawVal = currentParam.min + (1 - fracY) * spanVal;
        const stepped = currentParam.step >= 1 ? Math.round(rawVal) : Number(rawVal.toFixed(3));
        const nextV = Math.min(currentParam.max, Math.max(currentParam.min, stepped));

        onUpdateEntity((ent) => upsertKeyframe(ent, currentParam.key, nextT, nextV, 'ease'));
    };

    return (
        <div className="flex h-[68px] items-stretch border-b border-amber-400/20 bg-(--k-surface)/95">
            <div
                style={{ width: HEADER_W }}
                className="sticky left-0 z-20 flex shrink-0 flex-col justify-between border-r border-white/10 bg-(--k-surface) px-2 py-1.5"
            >
                <div className="flex items-center gap-1">
                    <span className="text-[10px] text-amber-300" title={tx('Courbe d’automation', 'Automation Curve')}>◆</span>
                    <select
                        value={currentParam.key}
                        onChange={(e) => onChangeParamKey?.(e.target.value)}
                        className="min-w-0 flex-1 rounded border border-amber-400/35 bg-(--k-surface-2) px-1.5 py-0.5 text-[10px] font-medium text-amber-100 outline-none"
                    >
                        {paramList.map((p) => {
                            const cnt = getParamKeyframes(entity, p.key).length;
                            return (
                                <option key={p.key} value={p.key}>
                                    {cnt > 0 ? `◆ ${p.label} (${cnt})` : p.label}
                                </option>
                            );
                        })}
                    </select>
                </div>

                <div className="flex items-center justify-between gap-1 text-[9.5px]">
                    <button
                        type="button"
                        onClick={() => onUpdateEntity((ent) => upsertKeyframe(ent, currentParam.key, timeShown, currentVal, selectedKf?.curve || 'ease'))}
                        className="rounded border border-amber-400/45 bg-amber-400/15 px-1.5 py-0.5 font-semibold text-amber-200 hover:bg-amber-400/25"
                        title={tx('Ajouter un Keyframe au Playhead', 'Add Keyframe at Playhead')}
                    >
                        + ◆ ({currentParam.step >= 1 ? Math.round(currentVal) : currentVal.toFixed(2)})
                    </button>

                    {selectedKf && (
                        <>
                            <select
                                value={selectedKf.curve === 'smooth' ? 'ease' : (selectedKf.curve || 'ease')}
                                onChange={(e) => {
                                    const nextCurve = e.target.value;
                                    onUpdateEntity((ent) => ({
                                        ...ent,
                                        keyframes: {
                                            ...(ent.keyframes || {}),
                                            [currentParam.key]: getParamKeyframes(ent, currentParam.key).map((k) => (
                                                k.id === selectedKf.id ? { ...k, curve: nextCurve } : k
                                            )),
                                        },
                                    }));
                                }}
                                className="max-w-[78px] rounded border border-white/15 bg-black/50 px-1 py-0.5 text-[9px] text-white/85"
                                title={tx('Courbe d’interpolation', 'Interpolation curve')}
                            >
                                {KEYFRAME_CURVES.map((c) => <option key={c.value} value={c.value}>{trLabel(c.label)}</option>)}
                            </select>
                            <button
                                type="button"
                                onClick={() => onUpdateEntity((ent) => deleteKeyframe(ent, currentParam.key, selectedKf.id))}
                                className="rounded px-1 text-[10px] text-white/45 hover:bg-red-500/20 hover:text-red-200"
                                title={t('lib.delete')}
                            >
                                ✕
                            </button>
                        </>
                    )}
                </div>
            </div>

            <div
                ref={laneRef}
                onPointerDown={handleLanePointerDown}
                onDoubleClick={handleDoubleClickLane}
                title={tx(
                    'Double-clic : insérer Keyframe ◆ · Glisser sur le fond : sélectionner une zone (Drop/Pic) · Alt+Glisser : gommer un pic',
                    'Double-click: insert Keyframe ◆ · Drag empty area: select time range (Drop/Spike) · Alt+Drag: erase spike',
                )}
                className="relative flex-1 cursor-crosshair select-none overflow-hidden bg-gradient-to-b from-amber-500/[0.04] to-transparent"
            >
                {rangeSel && (
                    <div
                        style={{
                            left: `${(Math.min(rangeSel.start, rangeSel.end) / loop) * 100}%`,
                            width: `${Math.max(0.4, (Math.abs(rangeSel.end - rangeSel.start) / loop) * 100)}%`,
                        }}
                        className="pointer-events-none absolute inset-y-0 z-10 border-x border-cyan-300/70 bg-cyan-400/15"
                    />
                )}

                {kfs.length >= 2 && (
                    <div
                        onPointerDown={(e) => e.stopPropagation()}
                        className="absolute left-2 top-1 z-30 flex items-center gap-1 rounded border border-white/15 bg-(--k-surface)/90 px-1.5 py-0.5 text-[8.5px] backdrop-blur-sm"
                    >
                        <span className="text-white/45">
                            {rangeSel
                                ? `${rangeSel.start.toFixed(1)}–${rangeSel.end.toFixed(1)}s`
                                : tx('Toute la courbe', 'Full curve')}
                        </span>
                        <button
                            type="button"
                            onClick={() => applyCurveTransform((list, s0, s1) => eraseKeyframesSpikesInRange(list, s0, s1, currentParam.fallback))}
                            className="rounded px-1 py-0.5 font-semibold text-rose-200 hover:bg-rose-500/20"
                            title={tx('Gommer les pics indésirables sur la zone (ou Alt+Glisser sur la courbe)', 'Erase unwanted spikes in range (or Alt+Drag on curve)')}
                        >
                            {tx('Gommer pic', 'Erase Spike')}
                        </button>
                        <button
                            type="button"
                            onClick={() => applyCurveTransform((list, s0, s1) => smoothKeyframesRange(list, s0, s1, 0.72))}
                            className="rounded px-1 py-0.5 font-semibold text-sky-200 hover:bg-sky-500/20"
                            title={tx('Lisser la courbe (mouvement plus doux et progressif)', 'Smooth curve (softer, fluid motion)')}
                        >
                            {tx('Lisser', 'Smooth')}
                        </button>
                        <button
                            type="button"
                            onClick={() => applyCurveTransform((list, s0, s1) => scaleKeyframesPeaksInRange(list, s0, s1, 1.38, currentParam.min, currentParam.max, currentParam.fallback))}
                            className="rounded px-1 py-0.5 font-semibold text-amber-200 hover:bg-amber-500/20"
                            title={tx('Accentuer l’impact / le Drop sur la zone sélectionnée', 'Boost impact / Drop in selected range')}
                        >
                            {tx('+Drop', '+Drop')}
                        </button>
                        <button
                            type="button"
                            onClick={() => applyCurveTransform((list, s0, s1) => scaleKeyframesPeaksInRange(list, s0, s1, 0.72, currentParam.min, currentParam.max, currentParam.fallback))}
                            className="rounded px-1 py-0.5 font-medium text-white/70 hover:bg-white/10"
                            title={tx('Adoucir l’amplitude des impacts sur la zone', 'Soften impact amplitude in range')}
                        >
                            {tx('− Calmer', '− Soften')}
                        </button>
                    </div>
                )}

                <svg
                    viewBox="0 0 1000 100"
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                >
                    <line x1="0" y1="25" x2="1000" y2="25" stroke="rgba(255,255,255,0.06)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                    <line x1="0" y1="50" x2="1000" y2="50" stroke="rgba(255,255,255,0.1)" vectorEffect="non-scaling-stroke" />
                    <line x1="0" y1="75" x2="1000" y2="75" stroke="rgba(255,255,255,0.06)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                    {ghostAudioModPolyline && (
                        <polyline
                            points={ghostAudioModPolyline}
                            fill="none"
                            stroke="rgba(52, 211, 153, 0.42)"
                            strokeWidth="1.2"
                            strokeDasharray="3 2"
                            vectorEffect="non-scaling-stroke"
                        />
                    )}
                    <polygon points={curveSvg.polygon} fill={color} fillOpacity="0.14" />
                    <polyline
                        points={curveSvg.polyline}
                        fill="none"
                        stroke={color}
                        strokeWidth="1.8"
                        vectorEffect="non-scaling-stroke"
                    />
                </svg>

                <span className="pointer-events-none absolute right-2 top-0.5 text-[8.5px] tabular-nums text-white/35">
                    max {currentParam.max}
                </span>
                <span className="pointer-events-none absolute bottom-0.5 right-2 text-[8.5px] tabular-nums text-white/35">
                    min {currentParam.min}
                </span>

                {kfs.length === 0 && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-[10px] text-amber-200/45">
                        {t('tl.curveDoubleClick', { param: currentParam.label })}
                    </div>
                )}

                {kfs.map((kf) => {
                    const leftPct = (kf.t / loop) * 100;
                    const normY = Math.min(1, Math.max(0, (kf.v - currentParam.min) / spanVal));
                    const topPct = (1 - normY) * 84 + 8;
                    const isSel = selectedKf?.id === kf.id;

                    return (
                        <div
                            key={kf.id}
                            style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                            onPointerDown={(e) => startKfDrag(e, kf)}
                            onClick={(e) => {
                                e.stopPropagation();
                                setSelectedKfId(kf.id);
                                onSeek?.(kf.t);
                            }}
                            title={`${currentParam.label} = ${kf.v.toFixed(2)} @ ${kf.t.toFixed(2)}s (${kf.curve || 'ease'})`}
                            className={`absolute z-30 -translate-x-1/2 -translate-y-1/2 cursor-grab active:cursor-grabbing ${isSel ? 'scale-125' : 'hover:scale-125'}`}
                        >
                            <div
                                className={`h-3 w-3 rotate-45 rounded-[1.5px] border shadow ${
                                    isSel
                                        ? 'border-white bg-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.95)]'
                                        : 'border-black/80 bg-amber-400/90 hover:bg-amber-300'
                                }`}
                            />
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default function TimelineDrawer({
    project,
    timeShown,
    playing,
    onTogglePlay,
    onSeek,
    onUpdateProject,
    selectedLayer,
    onSelectLayer,
    openEffect,
    onSelectEffect,
    openCurveTarget,
    onChangeCurveTarget,
    filesMap = null,
    audioDecodedMap,
    bandsTimeline = null,
    audioLinked = null,
    onRelinkAudioClip = null,
    onAddAudioFiles,
    onPickAudioFiles,
    onOpenAudioStudioTrack,
    bpmOverride = 0,
    onChangeBpmOverride = null,
    beatMarkers = [],
    onAutoSyncBpm = null,
    onExtractStems = null,
    stemExtractingClipId = null,
    height: heightProp,
    onChangeHeight = null,
    zoom: zoomProp,
    onChangeZoom = null,
    snapEnabled: snapProp,
    onChangeSnap = null,
    onClose,
}) {
    const { t, tx, trLabel } = useI18n();
    const [localHeight, setLocalHeight] = useState(255);
    const [localZoom, setLocalZoom] = useState(1);
    const [localSnap, setLocalSnap] = useState(true);
    const [autoSeqTransition, setAutoSeqTransition] = useState('cycle');

    const height = Number.isFinite(heightProp) ? heightProp : localHeight;
    const setHeight = (fnOrVal) => {
        const next = typeof fnOrVal === 'function' ? fnOrVal(height) : fnOrVal;
        setLocalHeight(next);
        onChangeHeight?.(next);
    };

    const zoom = Number.isFinite(zoomProp) ? zoomProp : localZoom;
    const setZoom = (fnOrVal) => {
        const next = typeof fnOrVal === 'function' ? fnOrVal(zoom) : fnOrVal;
        setLocalZoom(next);
        onChangeZoom?.(next);
    };

    const snapEnabled = typeof snapProp === 'boolean' ? snapProp : localSnap;
    const setSnapEnabled = (fnOrVal) => {
        const next = typeof fnOrVal === 'function' ? fnOrVal(snapEnabled) : Boolean(fnOrVal);
        setLocalSnap(next);
        onChangeSnap?.(next);
    };

    const [localBpmEnabled, setLocalBpmEnabled] = useState(false);
    const [localBpm, setLocalBpm] = useState(120);
    const bpmEnabled = bpmOverride > 0 ? true : localBpmEnabled;
    const bpm = bpmOverride > 0 ? bpmOverride : localBpm;
    const setBpmEnabled = (fnOrVal) => {
        const next = typeof fnOrVal === 'function' ? fnOrVal(bpmEnabled) : Boolean(fnOrVal);
        setLocalBpmEnabled(next);
        if (onChangeBpmOverride) onChangeBpmOverride(next ? (bpm || 120) : 0);
    };
    const setBpm = (val) => {
        const n = Math.max(40, Math.min(260, Number(val) || 120));
        setLocalBpm(n);
        if (onChangeBpmOverride) onChangeBpmOverride(n);
    };

    const [selection, setSelection] = useState(null);
    const [localCurveTarget, setLocalCurveTarget] = useState(null);
    const activeCurveTarget = openCurveTarget || localCurveTarget;
    const setCurveTarget = (next) => {
        setLocalCurveTarget(next);
        onChangeCurveTarget?.(next);
    };
    const scrollRef = useRef(null);
    const trackAreaRef = useRef(null);
    const sectionRef = useRef(null);
    // Outil actif : 'select' (déplacer, rogner) ou 'blade' (un clic coupe le clip à cet endroit).
    const [tool, setTool] = useState('select');
    const toolRef = useRef(tool);
    toolRef.current = tool;
    // Timeline « active » (pointeur au-dessus ou dernier clic dedans) : ses raccourcis qui
    // recouvrent ceux du studio (A, B, flèches) ne jouent qu'alors.
    const [focused, setFocused] = useState(false);
    const hoverRef = useRef(false);
    const focusRef = useRef(false);
    const [shortcutsOpen, setShortcutsOpen] = useState(false);
    // Lecture arrière (J) : la tête recule image par image à 1×, 2×, 4× ou 8×.
    const [shuttle, setShuttle] = useState(0);
    const shuttleRef = useRef({ raf: 0, speed: 0, last: 0, t: 0 });
    const pendingScrollRef = useRef(null); // ancrage du zoom, appliqué après la mise en page

    const loop = Math.max(1, Number(project.loop) || 30);
    const fps = Number(project.output?.fps) || 60;
    const layersTopFirst = useMemo(() => [...(project.layers || [])].reverse(), [project.layers]);
    const audioTracks = useMemo(() => project.audioTracks || [], [project.audioTracks]);
    // Kit 1.3.0 cascade (s7·e3, en partie) : la piste qui vient d'arriver se glisse dans la timeline.
    const trackIdsKey = `${layersTopFirst.map((l) => l.id).join('|')}#${audioTracks.map((tr) => tr.id).join('|')}`;
    useEffect(() => {
        revealNewRows(document, { scope: 'timeline-tracks', selector: '[data-tl-track]', playing });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trackIdsKey]);

    const timelineEffects = useMemo(
        () => (project.effects || []).filter((fx) => EFFECT_BY_TYPE[fx.type] && (fx.showInTimeline || hasEffectTimelineEdits(fx, loop) || (activeCurveTarget?.kind === 'fx' && activeCurveTarget?.ownerId === fx.id))),
        [project.effects, loop, activeCurveTarget],
    );
    const unpinnedEffects = useMemo(
        () => (project.effects || []).filter((fx) => EFFECT_BY_TYPE[fx.type] && !fx.showInTimeline && !hasEffectTimelineEdits(fx, loop) && !(activeCurveTarget?.kind === 'fx' && activeCurveTarget?.ownerId === fx.id)),
        [project.effects, loop, activeCurveTarget],
    );

    const snapTime = useCallback((sec, excludeId = null) => {
        const tol = Math.max(0.04, (loop / (800 * zoom)) * 10);
        if (snapEnabled && Array.isArray(beatMarkers) && beatMarkers.length > 0) {
            for (const bm of beatMarkers) {
                if (Math.abs(bm - sec) <= tol * 0.85) return Number(bm.toFixed(4));
            }
        }
        return snapTimelineTime(sec, {
            loop,
            playhead: timeShown,
            layers: project.layers || [],
            effects: project.effects || [],
            audioTracks,
            bpm,
            bpmEnabled,
            snapEnabled,
            toleranceSec: tol,
            excludeId,
        });
    }, [loop, zoom, timeShown, project.layers, project.effects, audioTracks, bpm, bpmEnabled, snapEnabled, beatMarkers]);

    const clientXToTime = useCallback((clientX) => {
        const el = trackAreaRef.current;
        if (!el) return 0;
        const r = el.getBoundingClientRect();
        const frac = Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width)));
        return frac * loop;
    }, [loop]);

    // Zoom ancré : l'instant sous `anchor.px` (pixels depuis le bord gauche de la zone qui défile)
    // reste sous le même pixel après le zoom.
    const clampZoom = (z) => Number(Math.min(40, Math.max(1, z)).toFixed(2));
    const anchorAtClientX = (clientX) => {
        const sc = scrollRef.current;
        const ta = trackAreaRef.current;
        if (!sc || !ta) return null;
        const r = sc.getBoundingClientRect();
        const tw = Math.max(1, ta.getBoundingClientRect().width);
        const px = Math.max(HEADER_W, Math.min(sc.clientWidth, clientX - r.left));
        return { f: Math.min(1, Math.max(0, (sc.scrollLeft + px - HEADER_W) / tw)), px };
    };
    const anchorAtPlayhead = () => {
        const sc = scrollRef.current;
        const ta = trackAreaRef.current;
        if (!sc || !ta) return null;
        const tw = Math.max(1, ta.getBoundingClientRect().width);
        const f = Math.min(1, Math.max(0, timeShown / loop));
        const px = Math.max(HEADER_W, Math.min(sc.clientWidth, HEADER_W + f * tw - sc.scrollLeft));
        return { f, px };
    };
    const zoomAround = (nextZoom, anchor = anchorAtPlayhead()) => {
        const z = clampZoom(nextZoom);
        if (z === zoom) return;
        pendingScrollRef.current = anchor;
        setZoom(z);
    };
    const zoomToFit = () => {
        pendingScrollRef.current = { f: 0, px: HEADER_W };
        setZoom(1);
        if (scrollRef.current) scrollRef.current.scrollLeft = 0;
    };
    useLayoutEffect(() => {
        const a = pendingScrollRef.current;
        pendingScrollRef.current = null;
        const sc = scrollRef.current;
        const ta = trackAreaRef.current;
        if (!a || !sc || !ta) return;
        const tw = ta.getBoundingClientRect().width;
        sc.scrollLeft = Math.max(0, a.f * tw + HEADER_W - a.px);
    }, [zoom]);

    // Molette (écouteur natif, non passif) : seule = pistes (haut / bas), Maj = dans le temps,
    // Ctrl ou Alt = zoom autour du pointeur. Le défilement horizontal du trackpad reste natif.
    const wheelRef = useRef(null);
    wheelRef.current = (e) => {
        const sc = scrollRef.current;
        if (!sc) return;
        const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? sc.clientHeight : 1;
        if (e.ctrlKey || e.metaKey || e.altKey) {
            e.preventDefault();
            const d = Math.max(-120, Math.min(120, (e.deltaY || e.deltaX) * unit));
            zoomAround(zoom * Math.exp(-d * 0.0025), anchorAtClientX(e.clientX));
        } else if (e.shiftKey && Math.abs(e.deltaX) < Math.abs(e.deltaY)) {
            e.preventDefault();
            sc.scrollLeft += e.deltaY * unit;
        }
    };
    useEffect(() => {
        const el = sectionRef.current;
        if (!el) return undefined;
        const onWheel = (e) => wheelRef.current?.(e);
        el.addEventListener('wheel', onWheel, { passive: false });
        return () => el.removeEventListener('wheel', onWheel);
    }, []);

    const startResizeHeight = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const startY = e.clientY;
        const startH = height;
        const onMove = (ev) => {
            const nextH = Math.min(540, Math.max(170, startH + (startY - ev.clientY)));
            setHeight(nextH);
        };
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const startRulerScrub = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const apply = (clientX, shiftHeld) => {
            const raw = clientXToTime(clientX);
            const shouldSnap = snapEnabled && !shiftHeld;
            onSeek(shouldSnap ? snapTime(raw, 'playhead') : raw);
        };
        apply(e.clientX, e.shiftKey);
        const onMove = (ev) => apply(ev.clientX, ev.shiftKey);
        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    // Coupe à l'instant `curT` : le clip audio ou le segment d'effet visé (`target`, même forme que
    // la sélection), sinon le segment du calque visé (ou du calque sélectionné) qui contient `curT`.
    const cutAt = useCallback((curT, target) => {
        if (target?.kind === 'audio-clip') {
            onUpdateProject((p) => ({
                ...p,
                audioTracks: (p.audioTracks || []).map((tr) => {
                    if (tr.id !== target.ownerId) return tr;
                    const idx = (tr.clips || []).findIndex((c) => c.id === target.itemId && curT > c.start + 0.05 && curT < c.end - 0.05);
                    if (idx < 0) return tr;
                    const clip = tr.clips[idx];
                    const cut = Number(curT.toFixed(4));
                    const speed = Math.max(0.1, Number(clip.speed) || 1);
                    const fileKey = clip.file || clip.name;
                    const left = {
                        ...clip,
                        id: `aclip-${Math.random().toString(36).slice(2, 8)}`,
                        file: fileKey,
                        end: cut,
                        fadeOutSec: 0,
                        userTrimmedEnd: true,
                    };
                    const right = {
                        ...clip,
                        id: `aclip-${Math.random().toString(36).slice(2, 8)}`,
                        file: fileKey,
                        start: cut,
                        offset: Number(((Number(clip.offset) || 0) + (cut - clip.start) * speed).toFixed(4)),
                        fadeInSec: 0,
                        userTrimmedEnd: true,
                    };
                    const nextClips = [...tr.clips.slice(0, idx), left, right, ...tr.clips.slice(idx + 1)];
                    return { ...tr, clips: nextClips };
                }),
            }), 'timeline:cut-audio');
            return;
        }

        if (target?.kind === 'fx-seg') {
            onUpdateProject((p) => ({
                ...p,
                effects: p.effects.map((fx) => {
                    if (fx.id !== target.ownerId) return fx;
                    const segs = getEffectSegments(fx, p.loop);
                    const idx = segs.findIndex((s) => s.id === target.itemId && curT > s.start + 0.05 && curT < s.end - 0.05);
                    if (idx < 0) return fx;
                    const target = segs[idx];
                    const cut = Number(curT.toFixed(4));
                    const first = { ...target, id: `${fx.id}-seg-${Math.random().toString(36).slice(2, 7)}`, end: cut, fadeOutSec: 0 };
                    const second = { ...target, id: `${fx.id}-seg-${Math.random().toString(36).slice(2, 7)}`, start: cut, fadeInSec: 0 };
                    return syncSegmentsToEntity(fx, [...segs.slice(0, idx), first, second, ...segs.slice(idx + 1)], p.loop);
                }),
            }), 'timeline:cut-fx');
            return;
        }

        const targetLayerId = target?.kind === 'layer-seg' ? target.ownerId : (selectedLayer || layersTopFirst[0]?.id);
        if (!targetLayerId) return;
        onUpdateProject((p) => ({
            ...p,
            layers: p.layers.map((l) => {
                if (l.id !== targetLayerId) return l;
                const segs = getLayerSegments(l, p.loop);
                const idx = segs.findIndex((s) => curT > s.start + 0.05 && curT < s.end - 0.05);
                if (idx < 0) return l;
                const target = segs[idx];
                const cut = Number(curT.toFixed(4));
                const speed = Number(l.speed) || 1;
                const first = { ...target, id: `${l.id}-seg-${Math.random().toString(36).slice(2, 7)}`, end: cut, fadeOutSec: 0 };
                const second = {
                    ...target,
                    id: `${l.id}-seg-${Math.random().toString(36).slice(2, 7)}`,
                    start: cut,
                    fadeInSec: 0,
                    clipOffset: Number(((target.clipOffset || 0) + (cut - target.start) * speed).toFixed(4)),
                };
                return syncSegmentsToEntity(l, [...segs.slice(0, idx), first, second, ...segs.slice(idx + 1)], p.loop);
            }),
        }), 'timeline:cut-layer');
    }, [selectedLayer, layersTopFirst, onUpdateProject]);
    // Couper à la tête de lecture (`S` ou `Ctrl+B`).
    // Kit 1.3.0 (s11·s2, en partie) : après la coupe, les deux moitiés du clip clignotent une fois.
    const pendingCutRef = useRef(null);
    const cutAtPlayhead = useCallback(() => {
        pendingCutRef.current = { ids: timelineItemIds(), until: Date.now() + 1000 };
        cutAt(timeShown, selection);
    }, [cutAt, timeShown, selection]);
    useEffect(() => {
        // Le projet est mis à jour par le studio : la coupe peut n'arriver qu'un rendu plus tard.
        const pending = pendingCutRef.current;
        if (!pending) return;
        if (Date.now() > pending.until) { pendingCutRef.current = null; return; }
        if (flashCutHalves(pending.ids, { playing }) !== -1) pendingCutRef.current = null;
    });

    // Supprime le clip ou segment sélectionné. `ripple` (Maj+Suppr) referme le trou : ce qui suit
    // sur la même piste avance de la durée retirée. Un calque ou un effet garde au moins un segment.
    const deleteSelection = useCallback((ripple = false) => {
        if (!selection) return false;
        const closeGap = (items, removed) => {
            const gap = removed.end - removed.start;
            return items
                .filter((x) => x.id !== removed.id)
                .map((x) => (x.start >= removed.end - 1e-4
                    ? { ...x, start: Number((x.start - gap).toFixed(4)), end: Number((x.end - gap).toFixed(4)) }
                    : x));
        };
        if (selection.kind === 'audio-clip') {
            onUpdateProject((p) => ({
                ...p,
                audioTracks: (p.audioTracks || []).map((tr) => {
                    if (tr.id !== selection.ownerId) return tr;
                    const clips = tr.clips || [];
                    const removed = clips.find((c) => c.id === selection.itemId);
                    if (!removed) return tr;
                    return { ...tr, clips: ripple ? closeGap(clips, removed) : clips.filter((c) => c.id !== removed.id) };
                }),
            }), ripple ? 'timeline:ripple-del-audio-clip' : 'timeline:del-audio-clip');
            setSelection(null);
            return true;
        }
        const isLayer = selection.kind === 'layer-seg';
        if (!isLayer && selection.kind !== 'fx-seg') return false;
        const listKey = isLayer ? 'layers' : 'effects';
        const segsOf = isLayer ? getLayerSegments : getEffectSegments;
        const owner = (project[listKey] || []).find((x) => x.id === selection.ownerId);
        if (!owner || segsOf(owner, loop).length < 2) return false;
        onUpdateProject((p) => ({
            ...p,
            [listKey]: p[listKey].map((x) => {
                if (x.id !== selection.ownerId) return x;
                const segs = segsOf(x, p.loop);
                const removed = segs.find((sg) => sg.id === selection.itemId);
                if (!removed) return x;
                return syncSegmentsToEntity(x, ripple ? closeGap(segs, removed) : segs.filter((sg) => sg.id !== removed.id), p.loop);
            }),
        }), `timeline:${ripple ? 'ripple-' : ''}del-${isLayer ? 'layer' : 'fx'}-seg`);
        setSelection(null);
        return true;
    }, [selection, onUpdateProject, project, loop]);

    // Points de montage (débuts et fins de segments et de clips, début et fin de la boucle).
    const editPoints = useMemo(() => {
        const pts = new Set([0, loop]);
        const add = (v) => { if (Number.isFinite(v)) pts.add(Number(Math.min(loop, Math.max(0, v)).toFixed(4))); };
        for (const l of project.layers || []) for (const sg of getLayerSegments(l, loop)) { add(sg.start); add(sg.end); }
        for (const fx of timelineEffects) for (const sg of getEffectSegments(fx, loop)) { add(sg.start); add(sg.end); }
        for (const tr of audioTracks) for (const c of tr.clips || []) { add(c.start); add(c.end); }
        return [...pts].sort((a, b) => a - b);
    }, [project.layers, timelineEffects, audioTracks, loop]);

    // Lecture arrière (J) : la tête recule en temps réel (1×, puis 2×, 4×, 8× à chaque J), en
    // bouclant comme la lecture. K, L, Espace ou un clic dans la Timeline l'arrêtent.
    const seekRef = useRef(onSeek);
    seekRef.current = onSeek;
    const loopRef = useRef(loop);
    loopRef.current = loop;
    const stopShuttle = useCallback(() => {
        const sh = shuttleRef.current;
        if (sh.raf) cancelAnimationFrame(sh.raf);
        sh.raf = 0;
        sh.speed = 0;
        setShuttle(0);
    }, []);
    const shuttleBackward = () => {
        const sh = shuttleRef.current;
        if (playing) onTogglePlay?.();
        sh.speed = sh.speed > 0 ? Math.min(8, sh.speed * 2) : 1;
        setShuttle(sh.speed);
        if (sh.raf) return;
        sh.t = timeShown;
        sh.last = performance.now();
        const step = (now) => {
            const dt = Math.min(0.1, (now - sh.last) / 1000);
            sh.last = now;
            let next = sh.t - dt * sh.speed;
            if (next < 0) next += loopRef.current;
            sh.t = next;
            seekRef.current?.(next);
            sh.raf = requestAnimationFrame(step);
        };
        sh.raf = requestAnimationFrame(step);
    };
    useEffect(() => {
        if (playing && shuttleRef.current.raf) stopShuttle();
    }, [playing, stopShuttle]);
    useEffect(() => () => {
        const sh = shuttleRef.current;
        if (sh.raf) cancelAnimationFrame(sh.raf);
    }, []);

    // Timeline active : dernier clic dedans (ou pointeur au-dessus, voir hoverRef).
    useEffect(() => {
        const onDown = (e) => {
            const inside = Boolean(sectionRef.current?.contains(e.target));
            focusRef.current = inside;
            setFocused(inside);
            if (inside && shuttleRef.current.raf) stopShuttle();
        };
        window.addEventListener('pointerdown', onDown, true);
        return () => window.removeEventListener('pointerdown', onDown, true);
    }, [stopShuttle]);

    // Raccourcis (phase de capture : ceux que la Timeline prend ne parviennent pas au studio).
    //   Toujours, Timeline ouverte : S ou Ctrl+B (couper), Suppr / Retour arrière, Maj+Suppr (ripple).
    //   Timeline active seulement : V/A, B/C, J/K/L, flèches, Début/Fin, + / −, Ctrl+= / Ctrl+−, Maj+Z.
    //   Espace reste au studio (lecture / pause). Rien pendant la saisie dans un champ.
    const keyRef = useRef(null);
    keyRef.current = (e) => {
        const tag = e.target?.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
        const mod = e.ctrlKey || e.metaKey;
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        const take = () => { e.preventDefault(); e.stopPropagation(); };
        if (key === 'Escape' && shortcutsOpen) { take(); setShortcutsOpen(false); return; }
        if (key === 's' && !mod && !e.altKey) { take(); cutAtPlayhead(); return; }
        if (mod && key === 'b' && !e.altKey) { take(); cutAtPlayhead(); return; }
        if ((key === 'Delete' || key === 'Backspace') && !mod && selection) {
            if (deleteSelection(e.shiftKey)) take();
            return;
        }
        if (!(focusRef.current || hoverRef.current)) return;
        if (mod) {
            if (e.altKey) return;
            if (key === '=' || key === '+') { take(); zoomAround(zoom * 1.35); } else if (key === '-' || key === '_') { take(); zoomAround(zoom / 1.35); }
            return;
        }
        if (e.altKey) return;
        const frame = 1 / Math.max(1, fps);
        const seek = (v) => onSeek(Math.min(loop, Math.max(0, v)));
        switch (key) {
            case 'v': take(); setTool('select'); break;
            case 'a': if (e.shiftKey) return; take(); setTool('select'); break;
            case 'b':
            case 'c': if (e.shiftKey) return; take(); setTool('blade'); break;
            case 'j': take(); shuttleBackward(); break;
            case 'k': take(); stopShuttle(); if (playing) onTogglePlay?.(); break;
            case 'l': take(); stopShuttle(); if (!playing) onTogglePlay?.(); break;
            case 'Home': take(); stopShuttle(); seek(0); break;
            case 'End': take(); stopShuttle(); seek(loop - frame); break;
            case 'ArrowLeft': take(); stopShuttle(); seek(timeShown - (e.shiftKey ? 1 : frame)); break;
            case 'ArrowRight': take(); stopShuttle(); seek(timeShown + (e.shiftKey ? 1 : frame)); break;
            case 'ArrowUp': {
                take();
                stopShuttle();
                const prev = [...editPoints].reverse().find((v) => v < timeShown - 1e-3);
                seek(prev ?? 0);
                break;
            }
            case 'ArrowDown': {
                take();
                stopShuttle();
                const next = editPoints.find((v) => v > timeShown + 1e-3);
                seek(next ?? loop);
                break;
            }
            case '+':
            case '=': take(); zoomAround(zoom * 1.35); break;
            case '-':
            case '_': take(); zoomAround(zoom / 1.35); break;
            case 'z': if (!e.shiftKey) return; take(); zoomToFit(); break;
            default: break;
        }
    };
    useEffect(() => {
        const onKeyDown = (e) => keyRef.current?.(e);
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, []);

    const startEntitySegDrag = (e, kind, ownerId, seg, mode) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        if (toolRef.current === 'blade') {
            // Lame : coupe ce segment sous le pointeur (aimanté sauf avec Maj).
            const raw = clientXToTime(e.clientX);
            const target = { kind: kind === 'layer' ? 'layer-seg' : 'fx-seg', ownerId, itemId: seg.id };
            cutAt(e.shiftKey ? raw : snapTime(raw, seg.id), target);
            setSelection(target);
            if (kind === 'layer') onSelectLayer?.(ownerId);
            else onSelectEffect?.(ownerId);
            return;
        }
        const isAltClone = mode === 'move' && Boolean(e.altKey);
        const clonedSegId = isAltClone
            ? `${kind === 'layer' ? 'lseg' : 'fxseg'}-${Math.random().toString(36).slice(2, 9)}`
            : null;
        let cloneCreated = false;

        setSelection({ kind: kind === 'layer' ? 'layer-seg' : 'fx-seg', ownerId, itemId: seg.id });
        if (kind === 'layer') onSelectLayer?.(ownerId);
        else onSelectEffect?.(ownerId);

        const startX = e.clientX;
        const origStart = seg.start;
        const origEnd = seg.end;
        const origFi = seg.fadeInSec || 0;
        const origFo = seg.fadeOutSec || 0;
        const origOffset = seg.clipOffset || 0;
        const dur = origEnd - origStart;

        const onMove = (ev) => {
            const el = trackAreaRef.current;
            if (!el) return;
            const widthPx = el.getBoundingClientRect().width || 1;
            const dt = ((ev.clientX - startX) / widthPx) * loop;

            if (isAltClone && !cloneCreated && Math.abs(ev.clientX - startX) < 3) return;

            const activeSegId = isAltClone ? clonedSegId : seg.id;
            if (isAltClone && !cloneCreated) {
                cloneCreated = true;
                setSelection({ kind: kind === 'layer' ? 'layer-seg' : 'fx-seg', ownerId, itemId: clonedSegId });
            }

            onUpdateProject((p) => {
                const listKey = kind === 'layer' ? 'layers' : 'effects';
                return {
                    ...p,
                    [listKey]: (p[listKey] || []).map((entity) => {
                        if (entity.id !== ownerId) return entity;
                        const segs = kind === 'layer' ? getLayerSegments(entity, p.loop) : getEffectSegments(entity, p.loop);
                        if (isAltClone) {
                            const rawStart = Math.max(0, Math.min(p.loop - dur, origStart + dt));
                            const snappedStart = ev.shiftKey ? rawStart : snapTime(rawStart, activeSegId);
                            const finalStart = Math.max(0, Math.min(p.loop - dur, snappedStart));
                            const hasClone = segs.some((s) => s.id === clonedSegId);
                            const nextSegs = hasClone
                                ? segs.map((s) => (s.id === clonedSegId ? { ...s, start: finalStart, end: finalStart + dur } : s))
                                : [
                                    ...segs,
                                    {
                                        ...cloneTimelineSegment(seg, finalStart, finalStart + dur),
                                        id: clonedSegId,
                                    },
                                ];
                            return syncSegmentsToEntity(entity, nextSegs, p.loop);
                        }
                        const nextSegs = segs.map((s) => {
                            if (s.id !== seg.id) return s;
                            if (mode === 'move') {
                                const rawStart = Math.max(0, Math.min(p.loop - dur, origStart + dt));
                                const snappedStart = ev.shiftKey ? rawStart : snapTime(rawStart, seg.id);
                                const finalStart = Math.max(0, Math.min(p.loop - dur, snappedStart));
                                return { ...s, start: finalStart, end: finalStart + dur };
                            }
                            if (mode === 'trim-left') {
                                const rawStart = Math.max(0, Math.min(origEnd - 0.05, origStart + dt));
                                const nextStart = ev.shiftKey ? rawStart : Math.min(origEnd - 0.05, snapTime(rawStart, seg.id));
                                const speed = Number(entity.speed) || 1;
                                const nextOffset = segs.length > 1
                                    ? Math.max(0, origOffset + (nextStart - origStart) * speed)
                                    : origOffset;
                                return { ...s, start: nextStart, clipOffset: nextOffset };
                            }
                            if (mode === 'trim-right') {
                                const rawEnd = Math.min(p.loop, Math.max(origStart + 0.05, origEnd + dt));
                                const nextEnd = ev.shiftKey ? rawEnd : Math.max(origStart + 0.05, snapTime(rawEnd, seg.id));
                                return { ...s, end: nextEnd };
                            }
                            if (mode === 'fade-in') {
                                const nextFi = Math.max(0, Math.min(dur, origFi + dt));
                                return { ...s, fadeInSec: Number(nextFi.toFixed(3)) };
                            }
                            if (mode === 'fade-out') {
                                const nextFo = Math.max(0, Math.min(dur, origFo - dt));
                                return { ...s, fadeOutSec: Number(nextFo.toFixed(3)) };
                            }
                            return s;
                        });
                        return syncSegmentsToEntity(entity, nextSegs, p.loop);
                    }),
                };
            }, `timeline:${kind}:${ownerId}:${activeSegId}:${isAltClone ? 'clone' : mode}`);
        };

        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const startAudioClipDrag = (e, trackId, clip, mode) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        if (toolRef.current === 'blade') {
            const raw = clientXToTime(e.clientX);
            const target = { kind: 'audio-clip', ownerId: trackId, itemId: clip.id };
            cutAt(e.shiftKey ? raw : snapTime(raw, clip.id), target);
            setSelection(target);
            return;
        }
        const isAltClone = mode === 'move' && Boolean(e.altKey);
        const clonedClipId = isAltClone ? `aclip-${Math.random().toString(36).slice(2, 9)}` : null;
        let cloneCreated = false;

        setSelection({ kind: 'audio-clip', ownerId: trackId, itemId: clip.id });

        const startX = e.clientX;
        const origStart = clip.start;
        const origEnd = clip.end;
        const origOffset = clip.offset || 0;
        const origFi = clip.fadeInSec || 0;
        const origFo = clip.fadeOutSec || 0;
        const dur = origEnd - origStart;
        const speed = Math.max(0.1, Number(clip.speed) || 1);

        const onMove = (ev) => {
            const el = trackAreaRef.current;
            if (!el) return;
            const widthPx = el.getBoundingClientRect().width || 1;
            const dt = ((ev.clientX - startX) / widthPx) * loop;

            if (isAltClone && !cloneCreated && Math.abs(ev.clientX - startX) < 3) return;
            const activeClipId = isAltClone ? clonedClipId : clip.id;
            if (isAltClone && !cloneCreated) {
                cloneCreated = true;
                setSelection({ kind: 'audio-clip', ownerId: trackId, itemId: clonedClipId });
            }

            onUpdateProject((p) => ({
                ...p,
                audioTracks: (p.audioTracks || []).map((tr) => {
                    if (tr.id !== trackId || tr.locked) return tr;
                    if (isAltClone) {
                        const rawStart = Math.max(0, Math.min(p.loop - dur, origStart + dt));
                        const snappedStart = ev.shiftKey ? rawStart : snapTime(rawStart, activeClipId);
                        const finalStart = Math.max(0, Math.min(p.loop - dur, snappedStart));
                        const curClips = tr.clips || [];
                        const hasClone = curClips.some((c) => c.id === clonedClipId);
                        const nextClips = hasClone
                            ? curClips.map((c) => (
                                c.id === clonedClipId
                                    ? {
                                        ...c,
                                        start: Number(finalStart.toFixed(4)),
                                        end: Number((finalStart + dur).toFixed(4)),
                                        timelineStart: Number(finalStart.toFixed(4)),
                                        timelineEnd: Number((finalStart + dur).toFixed(4)),
                                    }
                                    : c
                            ))
                            : [
                                ...curClips,
                                {
                                    ...cloneAudioClip(clip, finalStart, finalStart + dur),
                                    id: clonedClipId,
                                    file: clip.file || clip.name,
                                },
                            ];
                        return { ...tr, clips: nextClips };
                    }
                    return {
                        ...tr,
                        clips: (tr.clips || []).map((c) => {
                            if (c.id !== clip.id) return c;
                            if (mode === 'move') {
                                const rawStart = Math.max(0, Math.min(p.loop - dur, origStart + dt));
                                const snappedStart = ev.shiftKey ? rawStart : snapTime(rawStart, clip.id);
                                const finalStart = Math.max(0, Math.min(p.loop - dur, snappedStart));
                                return {
                                    ...c,
                                    start: Number(finalStart.toFixed(4)),
                                    end: Number((finalStart + dur).toFixed(4)),
                                };
                            }
                            if (mode === 'trim-left') {
                                const rawStart = Math.max(0, Math.min(origEnd - 0.05, origStart + dt));
                                const nextStart = ev.shiftKey ? rawStart : Math.min(origEnd - 0.05, snapTime(rawStart, clip.id));
                                const deltaSec = nextStart - origStart;
                                const nextOffset = Math.max(0, origOffset + deltaSec * speed);
                                return {
                                    ...c,
                                    start: Number(nextStart.toFixed(4)),
                                    offset: Number(nextOffset.toFixed(4)),
                                };
                            }
                            if (mode === 'trim-right') {
                                const maxEnd = c.loopClip
                                    ? p.loop
                                    : Math.min(p.loop, origStart + Math.max(0.1, (c.duration - origOffset) / speed));
                                const rawEnd = Math.min(maxEnd, Math.max(origStart + 0.05, origEnd + dt));
                                const nextEnd = ev.shiftKey ? rawEnd : Math.min(maxEnd, Math.max(origStart + 0.05, snapTime(rawEnd, clip.id)));
                                return {
                                    ...c,
                                    end: Number(nextEnd.toFixed(4)),
                                    userTrimmedEnd: true,
                                };
                            }
                            if (mode === 'fade-in') {
                                const nextFi = Math.max(0, Math.min(dur, origFi + dt));
                                return { ...c, fadeInSec: Number(nextFi.toFixed(3)) };
                            }
                            if (mode === 'fade-out') {
                                const nextFo = Math.max(0, Math.min(dur, origFo - dt));
                                return { ...c, fadeOutSec: Number(nextFo.toFixed(3)) };
                            }
                            return c;
                        }),
                    };
                }),
            }), `timeline:audio:${trackId}:${activeClipId}:${isAltClone ? 'clone' : mode}`);
        };

        const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const rulerTicks = useMemo(() => {
        const approxVisibleSec = loop / zoom;
        const steps = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60];
        const majorStep = steps.find((s) => approxVisibleSec / s <= 14) || 60;
        const minorStep = majorStep / 5;
        const out = [];
        for (let sec = 0; sec <= loop + 1e-4; sec += minorStep) {
            const isMajor = Math.abs(sec / majorStep - Math.round(sec / majorStep)) < 1e-3;
            out.push({ t: Number(sec.toFixed(4)), isMajor });
        }
        return out;
    }, [loop, zoom]);

    const bpmBeats = useMemo(() => {
        if (!bpmEnabled || !(bpm > 0)) return [];
        const beatSec = 60 / bpm;
        const maxLines = 400;
        const stride = Math.max(1, Math.ceil((loop / beatSec) / maxLines));
        const out = [];
        for (let i = 0; i * beatSec <= loop; i += stride) {
            out.push({ t: i * beatSec, bar: i % 4 === 0 });
        }
        return out;
    }, [bpmEnabled, bpm, loop]);

    const selectedDetails = useMemo(() => {
        if (!selection) return null;
        if (selection.kind === 'audio-clip') {
            const tr = audioTracks.find((x) => x.id === selection.ownerId);
            const clip = tr?.clips?.find((c) => c.id === selection.itemId);
            if (!tr || !clip) return null;
            return { type: 'audio', track: tr, clip };
        }
        if (selection.kind === 'layer-seg') {
            const layer = (project.layers || []).find((l) => l.id === selection.ownerId);
            if (!layer) return null;
            const segs = getLayerSegments(layer, loop);
            const seg = segs.find((s) => s.id === selection.itemId) || segs[0];
            return { type: 'layer', entity: layer, seg, segs };
        }
        if (selection.kind === 'fx-seg') {
            const fx = (project.effects || []).find((e) => e.id === selection.ownerId);
            if (!fx) return null;
            const segs = getEffectSegments(fx, loop);
            const seg = segs.find((s) => s.id === selection.itemId) || segs[0];
            return { type: 'fx', entity: fx, seg, segs };
        }
        return null;
    }, [selection, audioTracks, project.layers, project.effects, loop]);

    const updateSelectedAudioClip = (patch) => {
        if (selectedDetails?.type !== 'audio') return;
        const { track, clip } = selectedDetails;
        onUpdateProject((p) => ({
            ...p,
            audioTracks: (p.audioTracks || []).map((tr) => (
                tr.id === track.id
                    ? { ...tr, clips: (tr.clips || []).map((c) => (c.id === clip.id ? { ...c, ...patch } : c)) }
                    : tr
            )),
        }), `timeline:audio-edit:${clip.id}`);
    };

    const updateSelectedEntitySeg = (patch) => {
        if (!selectedDetails || (selectedDetails.type !== 'layer' && selectedDetails.type !== 'fx')) return;
        const { type, entity, seg, segs } = selectedDetails;
        const listKey = type === 'layer' ? 'layers' : 'effects';
        onUpdateProject((p) => ({
            ...p,
            [listKey]: (p[listKey] || []).map((item) => {
                if (item.id !== entity.id) return item;
                const nextSegs = segs.map((s) => (s.id === seg.id ? { ...s, ...patch } : s));
                return syncSegmentsToEntity(item, nextSegs, p.loop);
            }),
        }), `timeline:${type}-edit:${entity.id}`);
    };

    const playheadPct = Math.min(100, Math.max(0, (timeShown / loop) * 100));
    const btnMini = 'rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 text-[10.5px] text-white/80 hover:border-(--k-accent)/60 hover:text-white disabled:opacity-35';

    return (
        <section
            dir="ltr"
            aria-label={t('tl.title')}
            ref={sectionRef}
            style={{ height }}
            data-timeline-tool={tool}
            data-timeline-active={focused ? 'true' : undefined}
            onPointerEnter={() => { hoverRef.current = true; }}
            onPointerLeave={() => { hoverRef.current = false; }}
            className={`pointer-events-auto relative flex flex-col overflow-hidden rounded-xl border bg-(--k-surface)/96 text-[11px] text-white/90 shadow-2xl backdrop-blur-xl ${focused ? 'border-(--k-accent)/45' : 'border-white/15'} ${tool === 'blade' ? 'k-tl-blade' : ''}`}
        >
            {/* Lame : curseur en croix sur les clips */}
            <style>{'.k-tl-blade .cursor-grab, .k-tl-blade .cursor-grab *, .k-tl-blade .cursor-ew-resize { cursor: crosshair !important; }'}</style>
            {/* Top drag handle to resize Timeline height */}
            <div
                onPointerDown={startResizeHeight}
                title={tx('Glisser pour ajuster la hauteur de la Timeline', 'Drag to resize Timeline height')}
                className="group flex h-2 w-full shrink-0 cursor-ns-resize items-center justify-center bg-white/[0.03] hover:bg-(--k-accent)/25"
            >
                <span className="h-[2px] w-10 rounded-full bg-white/25 group-hover:bg-(--k-accent)" />
            </div>

            {/* Top NLE Toolbar */}
            <header className="flex flex-wrap items-center gap-1.5 border-b border-white/10 bg-(--k-surface) px-3 py-1.5">
                <div className="flex items-center gap-0.5" role="group" aria-label={tx('Outils de montage', 'Editing tools')}>
                    <button
                        type="button"
                        aria-pressed={tool === 'select'}
                        data-tl-tool="select"
                        onClick={() => setTool('select')}
                        className={`${btnMini} ${tool === 'select' ? 'border-(--k-accent)/80 bg-(--k-accent)/15 text-white' : ''}`}
                        title={tx('Outil Sélection : déplacer et rogner (V ou A)', 'Selection tool: move and trim (V or A)')}
                    >
                        {tx('Sélection', 'Select')} <span className="text-white/40">V</span>
                    </button>
                    <button
                        type="button"
                        aria-pressed={tool === 'blade'}
                        data-tl-tool="blade"
                        onClick={() => setTool('blade')}
                        className={`${btnMini} ${tool === 'blade' ? 'border-(--k-accent)/80 bg-(--k-accent)/15 text-white' : ''}`}
                        title={tx('Outil Lame : un clic sur un clip le coupe à cet endroit (B ou C)', 'Blade tool: click a clip to cut it there (B or C)')}
                    >
                        {tx('Lame', 'Blade')} <span className="text-white/40">B</span>
                    </button>
                </div>
                <span className="text-white/20">|</span>
                <button type="button" className={btnMini} onClick={onTogglePlay} title="Space">
                    {playing ? t('tl.pause') : t('tl.play')}
                </button>
                <span className="rounded bg-black/50 px-2 py-0.5 font-mono text-[11px] tabular-nums text-(--k-accent-soft)" title="Timecode (mm:ss:ff)">
                    {formatTimecode(timeShown, fps)} <span className="text-white/35">/ {formatTimecode(loop, fps)}</span>
                </span>
                {shuttle > 0 && (
                    <span className="rounded border border-(--k-accent)/50 px-1.5 py-0.5 font-mono text-[10px] text-(--k-accent-soft)" data-tl-shuttle>
                        {tx('Arrière', 'Reverse')} {shuttle}×
                    </span>
                )}

                <span className="text-white/20">|</span>

                <button
                    type="button"
                    className={btnMini}
                    onClick={cutAtPlayhead}
                    title={tx('Couper à la tête de lecture (S ou Ctrl+B)', 'Split at Playhead (S or Ctrl+B)')}
                >
                    {t('tl.cut')}
                </button>
                <button
                    type="button"
                    aria-pressed={snapEnabled}
                    onClick={() => setSnapEnabled((s) => !s)}
                    className={`${btnMini} ${snapEnabled ? 'border-(--k-accent)/80 bg-(--k-accent)/15 text-white' : ''}`}
                    title={t('settings.snapDesc')}
                >
                    {t('tl.snap')}
                </button>
                <button
                    type="button"
                    aria-pressed={bpmEnabled}
                    onClick={() => setBpmEnabled((b) => !b)}
                    className={`${btnMini} ${bpmEnabled ? 'border-(--k-accent)/80 bg-(--k-accent)/15 text-white' : ''}`}
                >
                    {t('tl.bpmGrid')}
                </button>
                {onAutoSyncBpm && audioTracks.length > 0 && (
                    <button
                        type="button"
                        onClick={onAutoSyncBpm}
                        className="rounded border border-emerald-400/50 bg-emerald-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
                    >
                        {t('tl.autoBpm')}
                    </button>
                )}
                {bpmEnabled && (
                    <label className="flex items-center gap-1 text-[10.5px] text-white/60">
                        <input
                            type="number"
                            min={40}
                            max={260}
                            value={bpm}
                            onChange={(e) => setBpm(Math.max(40, Math.min(260, Number(e.target.value) || 120)))}
                            className="w-12 rounded border border-white/15 bg-black/50 px-1 py-0.5 text-center tabular-nums text-white"
                        />
                        <span>BPM</span>
                    </label>
                )}

                <span className="text-white/20">|</span>

                <div className="flex items-center gap-1" title={tx('Zoom horizontal (ou Ctrl / Alt + Molette, + / −, Maj+Z)', 'Horizontal zoom (or Ctrl / Alt + Wheel, + / −, Shift+Z)')}>
                    <span className="text-[10px] text-white/45">{t('tl.zoom')}</span>
                    <button type="button" className={btnMini} onClick={() => zoomAround(zoom / 1.35)} title={tx('Zoom arrière (−)', 'Zoom out (−)')}>−</button>
                    <input
                        type="range"
                        min={1}
                        max={20}
                        step={0.25}
                        value={Math.min(20, zoom)}
                        onChange={(e) => setZoom(Number(e.target.value))}
                        className="h-1 w-14 accent-(--k-accent)"
                        aria-label={t('tl.zoom')}
                    />
                    <button type="button" className={btnMini} onClick={() => zoomAround(zoom * 1.35)} title={tx('Zoom avant (+)', 'Zoom in (+)')}>+</button>
                    {zoom > 1 && (
                        <button type="button" className={btnMini} onClick={zoomToFit} title={tx('Tout voir (Maj+Z)', 'Zoom to fit (Shift+Z)')}>
                            100%
                        </button>
                    )}
                </div>

                <span className="text-white/20">|</span>

                <button
                    type="button"
                    className={btnMini}
                    onClick={() => onPickAudioFiles?.()}
                >
                    {t('tl.addAudio')}
                </button>
                <button
                    type="button"
                    className={btnMini}
                    onClick={() => {
                        onUpdateProject((p) => {
                            const tracks = p.audioTracks || [];
                            const nextIdx = tracks.length;
                            const id = `atrack-${Math.random().toString(36).slice(2, 8)}`;
                            const colors = ['#38bdf8', '#34d399', '#f472b6', '#fbbf24', '#a78bfa'];
                            return {
                                ...p,
                                audioTracks: [
                                    ...tracks,
                                    { id, name: `Audio ${nextIdx + 1}`, color: colors[nextIdx % colors.length], muted: false, solo: false, locked: false, gainDb: 0, clips: [] },
                                ],
                            };
                        }, 'timeline:add-audio-track');
                    }}
                >
                    {t('tl.addAudioTrack')}
                </button>

                {selectedDetails && (
                    <div className="ml-auto flex flex-wrap items-center gap-2 rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px]">
                        {selectedDetails.type === 'audio' ? (
                            <>
                                <span className="max-w-[8rem] truncate font-semibold text-sky-300">{selectedDetails.clip.name}</span>
                                <label className="flex items-center gap-1 text-white/60">
                                    Gain
                                    <input
                                        type="range"
                                        min={-60}
                                        max={12}
                                        step={0.5}
                                        value={selectedDetails.clip.gainDb ?? 0}
                                        onChange={(e) => updateSelectedAudioClip({ gainDb: Number(e.target.value) })}
                                        className="h-1 w-14 accent-sky-400"
                                    />
                                    <span className="w-12 tabular-nums text-white/85">{formatDb(selectedDetails.clip.gainDb ?? 0)}</span>
                                </label>
                                <label className="flex items-center gap-1 text-white/60">
                                    {t('tl.speed')}
                                    <input
                                        type="number"
                                        min={0.25}
                                        max={4}
                                        step={0.05}
                                        value={selectedDetails.clip.speed ?? 1}
                                        onChange={(e) => updateSelectedAudioClip({ speed: Math.max(0.25, Math.min(4, Number(e.target.value) || 1)) })}
                                        className="w-11 rounded border border-white/15 bg-black/50 px-1 py-0.5 tabular-nums text-white"
                                    />
                                    ×
                                </label>
                                <label className="flex items-center gap-1 text-white/60">
                                    In
                                    <input
                                        type="number"
                                        min={0}
                                        max={30}
                                        step={0.1}
                                        value={selectedDetails.clip.fadeInSec ?? 0}
                                        onChange={(e) => updateSelectedAudioClip({ fadeInSec: Math.max(0, Number(e.target.value) || 0) })}
                                        className="w-10 rounded border border-white/15 bg-black/50 px-1 py-0.5 tabular-nums text-white"
                                    />
                                    s
                                </label>
                                <label className="flex items-center gap-1 text-white/60">
                                    Out
                                    <input
                                        type="number"
                                        min={0}
                                        max={30}
                                        step={0.1}
                                        value={selectedDetails.clip.fadeOutSec ?? 0}
                                        onChange={(e) => updateSelectedAudioClip({ fadeOutSec: Math.max(0, Number(e.target.value) || 0) })}
                                        className="w-10 rounded border border-white/15 bg-black/50 px-1 py-0.5 tabular-nums text-white"
                                    />
                                    s
                                </label>
                                <select
                                    value={selectedDetails.clip.fadeCurve || 'ease'}
                                    onChange={(e) => updateSelectedAudioClip({ fadeCurve: e.target.value })}
                                    className="rounded border border-white/15 bg-(--k-surface) px-1 py-0.5 text-[10px] text-white"
                                >
                                    {FADE_CURVES.map((c) => <option key={c.value} value={c.value}>{trLabel(c.label)}</option>)}
                                </select>
                                <label className="flex items-center gap-1 text-white/70">
                                    <input
                                        type="checkbox"
                                        checked={!!selectedDetails.clip.loopClip}
                                        onChange={(e) => updateSelectedAudioClip({ loopClip: e.target.checked })}
                                        className="accent-sky-400"
                                    />
                                    {t('tl.loopClip')}
                                </label>
                                {onExtractStems && !selectedDetails.track?.ghostTrigger && (
                                    <button
                                        type="button"
                                        disabled={Boolean(stemExtractingClipId)}
                                        onClick={() => onExtractStems(selectedDetails.track, selectedDetails.clip)}
                                        title={tx(
                                            'Séparer localement le Kick, les Drums, la Basse et la Voix en 4 pistes Ghost Triggers pour la Modulation audio',
                                            'Locally separate Kick, Drums, Bass & Vocals into 4 Ghost Trigger tracks for Audio Modulation',
                                        )}
                                        className="rounded border border-fuchsia-400/50 bg-fuchsia-500/15 px-2 py-0.5 text-[10px] font-semibold text-fuchsia-200 hover:bg-fuchsia-500/30 disabled:opacity-45"
                                    >
                                        {stemExtractingClipId === selectedDetails.clip.id
                                            ? tx('Séparation…', 'Separating…')
                                            : t('audio.extractStems')}
                                    </button>
                                )}
                            </>
                        ) : (
                            <>
                                <span className="max-w-[8rem] truncate font-semibold text-(--k-accent)">
                                    {selectedDetails.type === 'layer' ? selectedDetails.entity.name : trLabel(EFFECT_BY_TYPE[selectedDetails.entity.type]?.name)}
                                </span>
                                <span className="tabular-nums text-white/55">
                                    {selectedDetails.seg.start.toFixed(2)}s → {selectedDetails.seg.end.toFixed(2)}s
                                </span>
                                <label className="flex items-center gap-1 text-white/60">
                                    In
                                    <input
                                        type="number"
                                        min={0}
                                        max={30}
                                        step={0.1}
                                        value={selectedDetails.seg.fadeInSec ?? 0}
                                        onChange={(e) => updateSelectedEntitySeg({ fadeInSec: Math.max(0, Number(e.target.value) || 0) })}
                                        className="w-10 rounded border border-white/15 bg-black/50 px-1 py-0.5 tabular-nums text-white"
                                    />
                                    s
                                </label>
                                <label className="flex items-center gap-1 text-white/60">
                                    Out
                                    <input
                                        type="number"
                                        min={0}
                                        max={30}
                                        step={0.1}
                                        value={selectedDetails.seg.fadeOutSec ?? 0}
                                        onChange={(e) => updateSelectedEntitySeg({ fadeOutSec: Math.max(0, Number(e.target.value) || 0) })}
                                        className="w-10 rounded border border-white/15 bg-black/50 px-1 py-0.5 tabular-nums text-white"
                                    />
                                    s
                                </label>
                                <select
                                    value={selectedDetails.seg.fadeCurve || 'ease'}
                                    onChange={(e) => updateSelectedEntitySeg({ fadeCurve: e.target.value })}
                                    className="rounded border border-white/15 bg-(--k-surface) px-1 py-0.5 text-[10px] text-white"
                                >
                                    {FADE_CURVES.map((c) => <option key={c.value} value={c.value}>{trLabel(c.label)}</option>)}
                                </select>
                                {selectedDetails.type === 'layer' && (
                                    <label className="flex items-center gap-1 text-amber-200/90" title={tx('Transition GPU d’entrée du segment', 'Incoming GPU shader transition')}>
                                        <span><StudioIcon glyph="⚡" className="mr-1" />{t('tl.transition')}</span>
                                        <select
                                            value={selectedDetails.seg.transitionIn || 'dissolve'}
                                            onChange={(e) => {
                                                const nextTrans = e.target.value;
                                                const curFi = Number(selectedDetails.seg.fadeInSec) || 0;
                                                const segSpan = Math.max(0.1, selectedDetails.seg.end - selectedDetails.seg.start);
                                                const nextFi = nextTrans !== 'dissolve' && curFi < 0.05
                                                    ? Number(Math.min(0.85, segSpan * 0.35).toFixed(2))
                                                    : curFi;
                                                updateSelectedEntitySeg({ transitionIn: nextTrans, fadeInSec: nextFi });
                                            }}
                                            className="rounded border border-amber-400/40 bg-(--k-surface-2) px-1.5 py-0.5 text-[10px] font-medium text-amber-100"
                                        >
                                            {TRANSITION_TYPES.map((tr) => (
                                                <option key={tr.id} value={tr.id}>
                                                    {trLabel(tr.label)}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                            </>
                        )}
                    </div>
                )}

                <button
                    type="button"
                    onClick={() => setShortcutsOpen((o) => !o)}
                    aria-pressed={shortcutsOpen}
                    aria-label={tx('Raccourcis de la Timeline', 'Timeline shortcuts')}
                    title={tx('Raccourcis de la Timeline', 'Timeline shortcuts')}
                    data-tl-shortcuts-toggle
                    className={`${selectedDetails ? '' : 'ml-auto '}flex h-5 w-5 items-center justify-center rounded-full border text-[10.5px] font-semibold ${shortcutsOpen ? 'border-(--k-accent)/80 bg-(--k-accent)/15 text-white' : 'border-white/15 bg-white/[0.04] text-white/70 hover:border-(--k-accent)/60 hover:text-white'}`}
                >
                    ?
                </button>
                <button
                    type="button"
                    onClick={onClose}
                    className={btnMini}
                    title="T"
                >
                    {t('tl.collapse')}
                </button>
            </header>

            {shortcutsOpen && (
                <div
                    className="absolute right-3 top-11 z-50 max-h-[calc(100%-3.25rem)] w-[min(560px,calc(100%-1.5rem))] overflow-y-auto rounded-lg border border-white/15 bg-(--k-surface) p-3 shadow-2xl"
                    data-tl-shortcuts
                    role="dialog"
                    aria-label={tx('Raccourcis de la Timeline', 'Timeline shortcuts')}
                >
                    <div className="mb-2 flex items-start justify-between gap-3">
                        <p className="text-[10.5px] leading-snug text-white/55">
                            {tx(
                                'Les raccourcis marqués d’un point jouent quand la Timeline est active (pointeur au-dessus ou dernier clic dedans).',
                                'Keys marked with a dot work while the timeline is active (pointer over it, or last click inside).',
                            )}
                        </p>
                        <button type="button" onClick={() => setShortcutsOpen(false)} className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/15 text-white/70 hover:text-white" aria-label={tx('Fermer', 'Close')}>
                            <StudioIcon name="x" size={11} />
                        </button>
                    </div>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[10.5px]">
                        {timelineShortcutRows(tx).map((row) => (
                            <div key={row.keys} className="contents">
                                <dt className="whitespace-nowrap font-mono text-white/85">
                                    {row.scoped && <span className="mr-1.5 inline-block h-1 w-1 rounded-full bg-(--k-accent) align-middle" aria-hidden="true" />}
                                    {row.keys}
                                </dt>
                                <dd className="text-white/60">{row.desc}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            )}

            {/* Scrollable tracks area */}
            <div ref={scrollRef} className="relative flex min-h-0 flex-1 overflow-auto">
                <div
                    style={{ minWidth: `calc(${HEADER_W}px + ${(zoom * 100).toFixed(1)}% - ${HEADER_W}px)` }}
                    className="relative flex min-h-full w-full flex-col"
                >
                    {/* Sticky Timecode Ruler */}
                    <div className="sticky top-0 z-30 flex h-6 shrink-0 border-b border-white/15 bg-(--k-surface)/95 backdrop-blur">
                        <div
                            style={{ width: HEADER_W }}
                            className="sticky left-0 z-30 flex shrink-0 items-center justify-between border-r border-white/15 bg-(--k-surface) px-2.5 text-[10px] text-white/45"
                        >
                            <span>{t('tl.tracksSummary', { layers: layersTopFirst.length, audio: audioTracks.length })}</span>
                            <span>{fps} fps</span>
                        </div>
                        <div
                            ref={trackAreaRef}
                            onPointerDown={startRulerScrub}
                            className="relative flex-1 cursor-ew-resize select-none overflow-hidden"
                        >
                            {rulerTicks.map((tk, idx) => {
                                const leftPct = (tk.t / loop) * 100;
                                return (
                                    <div
                                        key={idx}
                                        style={{ left: `${leftPct}%` }}
                                        className="pointer-events-none absolute inset-y-0"
                                    >
                                        <span className={`block w-px ${tk.isMajor ? 'h-3 bg-white/45' : 'h-1.5 bg-white/20'}`} />
                                        {tk.isMajor && (
                                            <span className="absolute left-1 top-2 text-[9.5px] tabular-nums text-white/60">
                                                {formatTimecode(tk.t, fps).slice(0, 5)}
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                            {Array.isArray(beatMarkers) && beatMarkers.map((bt, bIdx) => {
                                if (bt < 0 || bt > loop) return null;
                                const leftPct = (bt / loop) * 100;
                                return (
                                    <div
                                        key={`bm-${bIdx}`}
                                        style={{ left: `${leftPct}%` }}
                                        title={`Beat @ ${bt.toFixed(2)}s`}
                                        className="pointer-events-none absolute bottom-0.5 z-20 h-2 w-[2px] -translate-x-1/2 rounded-full bg-emerald-400/80 shadow-[0_0_4px_#34d399]"
                                    />
                                );
                            })}
                            <div
                                style={{ left: `${playheadPct}%` }}
                                className="pointer-events-none absolute inset-y-0 z-30 -translate-x-1/2"
                            >
                                <div className="h-3 w-3 -translate-x-[0.5px] rotate-45 rounded-[1px] bg-(--k-accent) shadow-[0_0_8px_rgba(189,171,232,0.9)]" />
                            </div>
                        </div>
                    </div>

                    <div className="relative flex-1 divide-y divide-white/[0.06]">
                        {/* BPM grid + vertical Playhead line */}
                        <div
                            style={{ left: HEADER_W, right: 0 }}
                            className="pointer-events-none absolute inset-y-0 z-20 overflow-hidden"
                        >
                            {bpmBeats.map((b, idx) => (
                                <div
                                    key={idx}
                                    style={{ left: `${(b.t / loop) * 100}%` }}
                                    className={`absolute inset-y-0 w-px ${b.bar ? 'bg-(--k-accent)/20' : 'bg-white/[0.06]'}`}
                                />
                            ))}
                            {Array.isArray(beatMarkers) && beatMarkers.map((bt, idx) => (
                                bt >= 0 && bt <= loop ? (
                                    <div
                                        key={`bml-${idx}`}
                                        style={{ left: `${(bt / loop) * 100}%` }}
                                        className="absolute inset-y-0 w-px bg-emerald-400/[0.11]"
                                    />
                                ) : null
                            ))}
                            <div
                                style={{ left: `${playheadPct}%` }}
                                className="absolute inset-y-0 w-[1.5px] -translate-x-1/2 bg-(--k-accent) shadow-[0_0_10px_rgba(189,171,232,0.9)]"
                            />
                        </div>

                        {/* ================================================================
                            1 · VISUAL LAYER TRACKS
                        ================================================================ */}
                        <div className="bg-(--k-surface)/60">
                            <div className="flex flex-wrap items-center gap-2 border-b border-white/5 bg-white/[0.02] px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-white/45">
                                <span style={{ width: HEADER_W - 10 }} className="sticky left-2.5">{t('tl.visualSection')}</span>
                                <span className="truncate text-[9.5px] font-normal normal-case tracking-normal text-white/35">
                                    {t('tl.visualHint')}
                                </span>
                                {layersTopFirst.filter((l) => l.visible !== false).length >= 2 && (
                                    <div className="ml-auto flex items-center gap-1 font-normal normal-case tracking-normal">
                                        <select
                                            value={autoSeqTransition}
                                            onChange={(e) => setAutoSeqTransition(e.target.value)}
                                            className="rounded border border-amber-400/35 bg-(--k-surface-2) px-1.5 py-0.5 text-[9.5px] text-amber-100"
                                            title={tx('Style de transition GPU pour la séquence automatique', 'GPU transition style for auto-sequence')}
                                        >
                                            <option value="cycle">{tx('Varier toutes les Transitions GPU', 'Cycle All GPU Transitions')}</option>
                                            {TRANSITION_TYPES.map((tr) => (
                                                <option key={tr.id} value={tr.id}>
                                                    {trLabel(tr.label)}
                                                </option>
                                            ))}
                                        </select>
                                        <button
                                            type="button"
                                            onClick={() => onUpdateProject((p) => ({
                                                ...p,
                                                layers: autoSequenceLayers(p.layers, p.loop, {
                                                    overlapSec: Math.min(1.1, Math.max(0.4, p.loop * 0.06)),
                                                    transitionIn: autoSeqTransition,
                                                }),
                                            }), 'timeline:auto-sequence')}
                                            className="rounded border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[9.5px] font-semibold text-amber-200 hover:bg-amber-500/30 hover:text-white"
                                            title={tx(
                                                'Disposer automatiquement tous les calques visibles bout à bout avec Transitions GPU',
                                                'Arrange all visible layers sequentially across the loop with GPU shader transitions',
                                            )}
                                        >
                                            {t('tl.autoSequence')}
                                        </button>
                                    </div>
                                )}
                            </div>

                            {layersTopFirst.map((layer) => {
                                const segs = getLayerSegments(layer, loop);
                                const xfades = computeTrackCrossfades(segs);
                                const isLayerSel = selectedLayer === layer.id;
                                const isRenderedNow = isVisualLayerRendered(layer, project.layers || []);
                                const kfCount = countEntityKeyframes(layer);
                                const isCurveOpen = activeCurveTarget?.kind === 'layer' && activeCurveTarget?.ownerId === layer.id;

                                return (
                                    <div key={layer.id} data-tl-track data-kaona-key={layer.id} className={`flex flex-col ${!isRenderedNow ? 'opacity-55' : ''}`}>
                                        <div className={`flex h-9 items-stretch border-b border-white/[0.05] ${isLayerSel ? 'bg-white/[0.04]' : ''}`}>
                                            <div
                                                style={{ width: HEADER_W }}
                                                className="sticky left-0 z-20 flex shrink-0 items-center gap-1 border-r border-white/10 bg-(--k-surface) px-2"
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => onUpdateProject((p) => ({
                                                        ...p,
                                                        layers: p.layers.map((l) => (l.id === layer.id ? { ...l, visible: !l.visible } : l)),
                                                    }))}
                                                    style={{ color: layer.color || '#bdabe8' }}
                                                    className="text-[11px]"
                                                    title={layer.visible ? tx('Masquer', 'Hide') : tx('Afficher', 'Show')}
                                                >
                                                    {layer.visible ? '●' : '○'}
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-pressed={Boolean(layer.solo)}
                                                    onClick={() => onUpdateProject((p) => ({
                                                        ...p,
                                                        layers: p.layers.map((l) => (
                                                            l.id === layer.id
                                                                ? { ...l, solo: !l.solo, visible: !l.solo ? true : l.visible }
                                                                : l
                                                        )),
                                                    }), `timeline:layer:${layer.id}:solo`)}
                                                    title={tx('Solo visuel : isoler uniquement ce calque', 'Visual Solo: isolate this layer')}
                                                    className={`rounded border px-1 py-0.5 text-[8.5px] font-bold leading-none transition ${
                                                        layer.solo
                                                            ? 'border-amber-300 bg-amber-400 text-(--k-surface)'
                                                            : 'border-white/15 text-white/45 hover:border-amber-300/55 hover:text-amber-200'
                                                    }`}
                                                >
                                                    S
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => onSelectLayer?.(layer.id)}
                                                    className="min-w-0 flex-1 truncate text-left text-[11px] font-medium text-white/85 hover:text-white"
                                                    title={layer.name}
                                                >
                                                    <StudioIcon name={{ lyrics: 'mic', detection: 'target', visualizer: 'chart', live: 'record' }[layer.kind] || null} className="mr-1" />
                                                    {layer.name}
                                                </button>
                                                {layer.trackMatte && layer.trackMatte !== 'none' && (
                                                    <span className="rounded bg-purple-500/20 px-1 py-0.2 text-[8.5px] font-bold text-purple-200" title={`Track Matte: ${layer.trackMatte}`}>
                                                        <StudioIcon glyph="✂" />
                                                    </span>
                                                )}
                                                {layer.opticalFlow && (
                                                    <span className="rounded bg-cyan-500/20 px-1 py-0.2 text-[8.5px] font-bold text-cyan-200" title="Optical Flow Slow-Mo">
                                                        <StudioIcon glyph="🌊" />
                                                    </span>
                                                )}
                                                {layer.reverse && (
                                                    <span className="rounded bg-amber-500/20 px-1 py-0.2 text-[8.5px] font-bold text-amber-200" title="Reverse Playback">
                                                        <StudioIcon glyph="⏪" />
                                                    </span>
                                                )}
                                                {layer.kind === 'video' && layer.videoAudioEnabled && (
                                                    <span className="rounded bg-emerald-500/20 px-1 py-0.2 text-[8.5px] font-bold text-emerald-200" title={tx('Son natif de la vidéo activé', 'Native video audio enabled')}>
                                                        <StudioIcon glyph="🔊" />
                                                    </span>
                                                )}
                                                <button
                                                    type="button"
                                                    aria-pressed={isCurveOpen}
                                                    onClick={() => setCurveTarget(isCurveOpen ? null : { kind: 'layer', ownerId: layer.id, paramKey: 'opacity' })}
                                                    className={`rounded border px-1 py-0.5 text-[9.5px] font-semibold transition ${
                                                        isCurveOpen || kfCount > 0
                                                            ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                                                            : 'border-white/15 text-white/50 hover:border-amber-400/50 hover:text-amber-200'
                                                    }`}
                                                    title="Keyframes & Curves"
                                                >
                                                    ◆{kfCount > 0 ? ` ${kfCount}` : ''}
                                                </button>
                                                {segs.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onUpdateProject((p) => ({
                                                            ...p,
                                                            layers: p.layers.map((l) => (l.id === layer.id ? createSegmentCrossfade(l, 0, Math.min(2, p.loop * 0.1), p.loop) : l)),
                                                        }), `timeline:xfade:${layer.id}`)}
                                                        className="rounded border border-white/15 px-1 py-0.5 text-[9.5px] text-white/65 hover:border-(--k-accent) hover:text-white"
                                                        title="Crossfade"
                                                    >
                                                        ⇄ X
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => onUpdateProject((p) => ({
                                                        ...p,
                                                        layers: p.layers.map((l) => (l.id === layer.id ? syncSegmentsToEntity(l, [], p.loop) : l)),
                                                    }), `timeline:reset:${layer.id}`)}
                                                    className="rounded px-1 text-[10px] text-white/40 hover:bg-white/10 hover:text-white"
                                                    title="Reset [0 → loop]"
                                                >
                                                    ↺
                                                </button>
                                            </div>

                                            <div className="relative flex-1">
                                                {segs.map((seg) => {
                                                    const leftPct = (seg.start / loop) * 100;
                                                    const widthPct = Math.max(0.4, ((seg.end - seg.start) / loop) * 100);
                                                    const span = Math.max(0.01, seg.end - seg.start);
                                                    const fiPct = Math.min(100, ((seg.fadeInSec || 0) / span) * 100);
                                                    const foPct = Math.min(100, ((seg.fadeOutSec || 0) / span) * 100);
                                                    const isSegSel = selection?.kind === 'layer-seg' && selection.itemId === seg.id;

                                                    return (
                                                        <div
                                                            key={seg.id}
                                                            data-tl-item={seg.id}
                                                            style={{
                                                                left: `${leftPct}%`,
                                                                width: `${widthPct}%`,
                                                                borderColor: isSegSel ? '#ffffff' : (layer.color || '#bdabe8'),
                                                                backgroundColor: `${layer.color || '#bdabe8'}2e`,
                                                            }}
                                                            onPointerDown={(e) => startEntitySegDrag(e, 'layer', layer.id, seg, 'move')}
                                                            className={`group absolute inset-y-1 cursor-grab overflow-hidden rounded-md border active:cursor-grabbing ${!layer.visible ? 'opacity-40' : ''}`}
                                                        >
                                                            {(layer.kind === 'video' || layer.kind === 'image') && filesMap && (
                                                                <VisualSegmentFilmstripCanvas
                                                                    file={filesMap instanceof Map ? filesMap.get(layer.id) : filesMap[layer.id]}
                                                                    layer={layer}
                                                                    seg={seg}
                                                                />
                                                            )}
                                                            <EnvelopeCurveSvg
                                                                duration={span}
                                                                fadeInSec={seg.fadeInSec}
                                                                fadeOutSec={seg.fadeOutSec}
                                                                curve={seg.fadeCurve}
                                                                color={layer.color || '#bdabe8'}
                                                            />
                                                            <div className="pointer-events-none relative z-10 flex h-full items-center justify-between px-2 text-[10px] text-white/90">
                                                                <span className="flex min-w-0 items-center gap-1 truncate font-medium drop-shadow">
                                                                    {seg.transitionIn && seg.transitionIn !== 'dissolve' && seg.fadeInSec > 0.02 && (
                                                                        <span className="shrink-0 rounded bg-amber-400/25 px-1 py-0 text-[8.5px] font-semibold text-amber-200 ring-1 ring-amber-300/40">
                                                                            {(TRANSITION_TYPES.find((tr) => tr.id === seg.transitionIn) || TRANSITION_TYPES[0]).badge}
                                                                        </span>
                                                                    )}
                                                                    <span className="truncate">{layer.name}</span>
                                                                </span>
                                                                {(seg.fadeInSec > 0.02 || seg.fadeOutSec > 0.02) && (
                                                                    <span className="ml-1 shrink-0 text-[9px] tabular-nums text-white/70">
                                                                        {seg.fadeInSec > 0.02 ? `◢ ${seg.fadeInSec.toFixed(1)}s ` : ''}
                                                                        {seg.fadeOutSec > 0.02 ? `◣ ${seg.fadeOutSec.toFixed(1)}s` : ''}
                                                                    </span>
                                                                )}
                                                            </div>

                                                            <div
                                                                onPointerDown={(e) => startEntitySegDrag(e, 'layer', layer.id, seg, 'trim-left')}
                                                                className="absolute inset-y-0 left-0 z-20 w-2 cursor-ew-resize bg-white/10 hover:bg-white/50"
                                                            />
                                                            <div
                                                                onPointerDown={(e) => startEntitySegDrag(e, 'layer', layer.id, seg, 'trim-right')}
                                                                className="absolute inset-y-0 right-0 z-20 w-2 cursor-ew-resize bg-white/10 hover:bg-white/50"
                                                            />
                                                            <div
                                                                style={{ left: `calc(${fiPct}% - 4px)` }}
                                                                onPointerDown={(e) => startEntitySegDrag(e, 'layer', layer.id, seg, 'fade-in')}
                                                                title={`Fade-In (${(seg.fadeInSec || 0).toFixed(2)}s)`}
                                                                className="absolute top-0 z-30 h-2.5 w-2.5 cursor-ew-resize rounded-b-sm border border-black/60 bg-white shadow hover:scale-125"
                                                            />
                                                            <div
                                                                style={{ right: `calc(${foPct}% - 4px)` }}
                                                                onPointerDown={(e) => startEntitySegDrag(e, 'layer', layer.id, seg, 'fade-out')}
                                                                title={`Fade-Out (${(seg.fadeOutSec || 0).toFixed(2)}s)`}
                                                                className="absolute top-0 z-30 h-2.5 w-2.5 cursor-ew-resize rounded-b-sm border border-black/60 bg-white shadow hover:scale-125"
                                                            />
                                                        </div>
                                                    );
                                                })}
                                                {xfades.map((xf) => (
                                                    <CrossfadeOverlayBox
                                                        key={xf.id}
                                                        xfade={xf}
                                                        loop={loop}
                                                        color={layer.color || '#bdabe8'}
                                                        onCycleTransition={() => {
                                                            onUpdateProject((p) => ({
                                                                ...p,
                                                                layers: p.layers.map((l) => {
                                                                    if (l.id !== layer.id) return l;
                                                                    const curSegs = getLayerSegments(l, p.loop);
                                                                    const nextSegs = curSegs.map((s) => {
                                                                        if (s.id !== xf.toId) return s;
                                                                        const curIdx = TRANSITION_TYPES.findIndex((tr) => tr.id === (s.transitionIn || 'dissolve'));
                                                                        const nextTr = TRANSITION_TYPES[(curIdx + 1) % TRANSITION_TYPES.length].id;
                                                                        return { ...s, transitionIn: nextTr };
                                                                    });
                                                                    return syncSegmentsToEntity(l, nextSegs, p.loop);
                                                                }),
                                                            }), `timeline:xfade-type:${layer.id}`);
                                                        }}
                                                    />
                                                ))}
                                            </div>
                                        </div>

                                        {isCurveOpen && (
                                            <AutomationCurveLane
                                                kind="layer"
                                                entity={layer}
                                                loop={loop}
                                                timeShown={timeShown}
                                                activeParamKey={activeCurveTarget?.paramKey || 'opacity'}
                                                onChangeParamKey={(nextKey) => setCurveTarget({ kind: 'layer', ownerId: layer.id, paramKey: nextKey })}
                                                onUpdateEntity={(updater) => onUpdateProject((p) => ({
                                                    ...p,
                                                    layers: p.layers.map((l) => (l.id === layer.id ? updater(l) : l)),
                                                }), `timeline:kf-layer:${layer.id}`)}
                                                onSeek={onSeek}
                                                snapTime={snapTime}
                                                bandsTimeline={bandsTimeline}
                                                color={layer.color || '#fbbf24'}
                                                t={t}
                                                tx={tx}
                                                trLabel={trLabel}
                                            />
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* ================================================================
                            2 · TEMPORAL EFFECT ENVELOPES & AUTOMATION CURVES
                        ================================================================ */}
                        <div className="bg-(--k-surface)/70">
                            <div className="flex items-center justify-between border-b border-white/5 bg-white/[0.02] px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-(--k-accent)/80">
                                <div className="flex items-center gap-2">
                                    <span>{t('tl.fxSection')}</span>
                                    {unpinnedEffects.length > 0 && (
                                        <select
                                            value=""
                                            onChange={(e) => {
                                                const fxId = e.target.value;
                                                if (!fxId) return;
                                                onUpdateProject((p) => ({
                                                    ...p,
                                                    effects: p.effects.map((fx) => (fx.id === fxId ? { ...fx, showInTimeline: true } : fx)),
                                                }));
                                            }}
                                            className="rounded border border-white/15 bg-(--k-surface) px-1.5 py-0.5 text-[10px] font-normal normal-case tracking-normal text-white/80"
                                        >
                                            <option value="">{t('tl.pinFxPlaceholder')}</option>
                                            {unpinnedEffects.map((fx) => (
                                                <option key={fx.id} value={fx.id}>{trLabel(EFFECT_BY_TYPE[fx.type]?.name)}</option>
                                            ))}
                                        </select>
                                    )}
                                </div>
                                <span className="truncate font-normal normal-case tracking-normal text-white/35">
                                    {t('tl.fxHint')}
                                </span>
                            </div>

                            {timelineEffects.length === 0 ? (
                                <div className="px-3 py-1.5 text-[10.5px] text-white/40">
                                    {t('tl.fxEmpty')}
                                </div>
                            ) : (
                                timelineEffects.map((fx) => {
                                    const def = EFFECT_BY_TYPE[fx.type];
                                    const segs = getEffectSegments(fx, loop);
                                    const xfades = computeTrackCrossfades(segs);
                                    const isFxOpen = openEffect === fx.id;
                                    const kfCount = countEntityKeyframes(fx);
                                    const isCurveOpen = activeCurveTarget?.kind === 'fx' && activeCurveTarget?.ownerId === fx.id;

                                    return (
                                        <div key={fx.id} className="flex flex-col">
                                            <div className={`flex h-8 items-stretch border-b border-white/[0.05] ${isFxOpen ? 'bg-white/[0.04]' : ''}`}>
                                                <div
                                                    style={{ width: HEADER_W }}
                                                    className="sticky left-0 z-20 flex shrink-0 items-center gap-1.5 border-r border-white/10 bg-(--k-surface) px-2"
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={!!fx.enabled}
                                                        onChange={(e) => onUpdateProject((p) => ({
                                                            ...p,
                                                            effects: p.effects.map((x) => (x.id === fx.id ? { ...x, enabled: e.target.checked } : x)),
                                                        }))}
                                                        className="accent-(--k-accent)"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => onSelectEffect?.(fx.id)}
                                                        className="min-w-0 flex-1 truncate text-left text-[10.5px] text-(--k-accent-soft) hover:text-white"
                                                    >
                                                        ✦ {trLabel(def?.name)}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        aria-pressed={isCurveOpen}
                                                        onClick={() => setCurveTarget(isCurveOpen ? null : { kind: 'fx', ownerId: fx.id, paramKey: 'mix' })}
                                                        className={`rounded border px-1 py-0.5 text-[9.5px] font-semibold transition ${
                                                            isCurveOpen || kfCount > 0
                                                                ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                                                                : 'border-white/15 text-white/50 hover:border-amber-400/50 hover:text-amber-200'
                                                        }`}
                                                        title="Keyframes & Curves"
                                                    >
                                                        ◆{kfCount > 0 ? ` ${kfCount}` : ''}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (isCurveOpen) setCurveTarget(null);
                                                            onUpdateProject((p) => ({
                                                                ...p,
                                                                effects: p.effects.map((x) => (x.id === fx.id ? { ...syncSegmentsToEntity(x, [], p.loop), showInTimeline: false } : x)),
                                                            }));
                                                        }}
                                                        className="rounded px-1 text-[10px] text-white/40 hover:bg-white/10 hover:text-white"
                                                        title="Unpin"
                                                    >
                                                        ✕
                                                    </button>
                                                </div>

                                                <div className="relative flex-1">
                                                    {segs.map((seg) => {
                                                        const leftPct = (seg.start / loop) * 100;
                                                        const widthPct = Math.max(0.4, ((seg.end - seg.start) / loop) * 100);
                                                        const span = Math.max(0.01, seg.end - seg.start);
                                                        const fiPct = Math.min(100, ((seg.fadeInSec || 0) / span) * 100);
                                                        const foPct = Math.min(100, ((seg.fadeOutSec || 0) / span) * 100);
                                                        const isSegSel = selection?.kind === 'fx-seg' && selection.itemId === seg.id;

                                                        return (
                                                            <div
                                                                key={seg.id}
                                                                data-tl-item={seg.id}
                                                                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                                                onPointerDown={(e) => startEntitySegDrag(e, 'fx', fx.id, seg, 'move')}
                                                                className={`group absolute inset-y-1 cursor-grab overflow-hidden rounded border ${isSegSel ? 'border-white' : 'border-(--k-accent)/75'} bg-[#7c3aed]/30 active:cursor-grabbing ${!fx.enabled ? 'opacity-40' : ''}`}
                                                            >
                                                                <EnvelopeCurveSvg
                                                                    duration={span}
                                                                    fadeInSec={seg.fadeInSec}
                                                                    fadeOutSec={seg.fadeOutSec}
                                                                    curve={seg.fadeCurve}
                                                                    color="#d9ccff"
                                                                />
                                                                <div className="pointer-events-none relative z-10 flex h-full items-center justify-between px-2 text-[10px] text-(--k-accent-soft)">
                                                                    <span className="truncate">{trLabel(def?.name)} · {Math.round((fx.mix ?? 1) * 100)}%</span>
                                                                    <span className="ml-1 shrink-0 text-[9px] tabular-nums text-white/65">
                                                                        {seg.start.toFixed(1)}s–{seg.end.toFixed(1)}s
                                                                    </span>
                                                                </div>
                                                                <div
                                                                    onPointerDown={(e) => startEntitySegDrag(e, 'fx', fx.id, seg, 'trim-left')}
                                                                    className="absolute inset-y-0 left-0 z-20 w-2 cursor-ew-resize bg-white/10 hover:bg-white/50"
                                                                />
                                                                <div
                                                                    onPointerDown={(e) => startEntitySegDrag(e, 'fx', fx.id, seg, 'trim-right')}
                                                                    className="absolute inset-y-0 right-0 z-20 w-2 cursor-ew-resize bg-white/10 hover:bg-white/50"
                                                                />
                                                                <div
                                                                    style={{ left: `calc(${fiPct}% - 4px)` }}
                                                                    onPointerDown={(e) => startEntitySegDrag(e, 'fx', fx.id, seg, 'fade-in')}
                                                                    className="absolute top-0 z-30 h-2 w-2 cursor-ew-resize rounded-b-sm border border-black/60 bg-white shadow hover:scale-125"
                                                                />
                                                                <div
                                                                    style={{ right: `calc(${foPct}% - 4px)` }}
                                                                    onPointerDown={(e) => startEntitySegDrag(e, 'fx', fx.id, seg, 'fade-out')}
                                                                    className="absolute top-0 z-30 h-2 w-2 cursor-ew-resize rounded-b-sm border border-black/60 bg-white shadow hover:scale-125"
                                                                />
                                                            </div>
                                                        );
                                                    })}
                                                    {xfades.map((xf) => (
                                                        <CrossfadeOverlayBox key={xf.id} xfade={xf} loop={loop} color="#bdabe8" />
                                                    ))}
                                                </div>
                                            </div>

                                            {isCurveOpen && (
                                                <AutomationCurveLane
                                                    kind="fx"
                                                    entity={fx}
                                                    loop={loop}
                                                    timeShown={timeShown}
                                                    activeParamKey={activeCurveTarget?.paramKey || 'mix'}
                                                    onChangeParamKey={(nextKey) => setCurveTarget({ kind: 'fx', ownerId: fx.id, paramKey: nextKey })}
                                                    onUpdateEntity={(updater) => onUpdateProject((p) => ({
                                                        ...p,
                                                        effects: p.effects.map((x) => (x.id === fx.id ? updater(x) : x)),
                                                    }), `timeline:kf-fx:${fx.id}`)}
                                                    onSeek={onSeek}
                                                    snapTime={snapTime}
                                                    bandsTimeline={bandsTimeline}
                                                    color="#fbbf24"
                                                    t={t}
                                                    tx={tx}
                                                    trLabel={trLabel}
                                                />
                                            )}
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* ================================================================
                            3 · MODULAR AUDIO TRACKS (48 kHz Stereo)
                        ================================================================ */}
                        <div
                            onDragOver={(e) => {
                                if (e.dataTransfer?.types?.includes('Files')) {
                                    e.preventDefault();
                                    e.dataTransfer.dropEffect = 'copy';
                                }
                            }}
                            onDrop={(e) => {
                                if (!e.dataTransfer?.files?.length) return;
                                const audioFiles = [...e.dataTransfer.files].filter((f) => f.type.startsWith('audio/') || /\.(wav|flac|mp3|m4a|ogg|aac)$/i.test(f.name));
                                if (!audioFiles.length) return;
                                e.preventDefault();
                                e.stopPropagation();
                                const dropSec = snapTime(clientXToTime(e.clientX));
                                onAddAudioFiles?.(audioFiles, { startSec: dropSec });
                            }}
                            className="bg-[#070b14]/80"
                        >
                            <div className="flex items-center justify-between border-b border-white/5 bg-white/[0.02] px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-sky-300/85">
                                <div className="flex items-center gap-2">
                                    <span>{t('tl.audioSection')}</span>
                                    {onOpenAudioStudioTrack && (
                                        <button
                                            type="button"
                                            onClick={() => onOpenAudioStudioTrack('master')}
                                            className="rounded border border-emerald-400/45 bg-emerald-500/15 px-1.5 py-0.2 font-sans text-[9px] font-semibold normal-case tracking-normal text-emerald-200 hover:bg-emerald-500/25"
                                        >
                                            {t('tl.rackMaster', { count: (project.masterAudioEffects || []).length })}
                                        </button>
                                    )}
                                </div>
                                <span className="truncate font-normal normal-case tracking-normal text-white/40">
                                    {t('tl.audioHint')}
                                </span>
                            </div>

                            {audioTracks.length === 0 ? (
                                <div className="flex h-11 items-stretch border-b border-white/[0.05]">
                                    <div
                                        style={{ width: HEADER_W }}
                                        className="sticky left-0 z-20 flex shrink-0 items-center justify-between border-r border-white/10 bg-[#0b1322] px-2.5"
                                    >
                                        <span className="flex items-center gap-1.5 text-[11px] font-medium text-sky-300">
                                            <span><StudioIcon glyph="🎵" /></span>
                                            <span>Audio 1</span>
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => onPickAudioFiles?.()}
                                            className="rounded border border-sky-400/40 bg-sky-400/15 px-2 py-0.5 text-[10px] font-medium text-sky-200 hover:bg-sky-400/25"
                                        >
                                            {t('audio.addMusic')}
                                        </button>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => onPickAudioFiles?.()}
                                        className="flex flex-1 items-center justify-center gap-2 border border-dashed border-sky-400/25 bg-sky-400/[0.04] px-4 text-[11px] text-sky-200/80 hover:border-sky-400/50 hover:bg-sky-400/[0.08] hover:text-sky-100"
                                    >
                                        <span>{t('tl.dropMusicHint')}</span>
                                    </button>
                                </div>
                            ) : (
                                audioTracks.map((track) => {
                                    const audible = isAudioTrackAudible(track, audioTracks);
                                    const xfades = computeTrackCrossfades(track.clips || []);

                                    return (
                                        <div key={track.id} data-tl-track data-kaona-key={track.id} className="flex h-12 items-stretch border-b border-white/[0.06]">
                                            <div
                                                style={{ width: HEADER_W }}
                                                className="sticky left-0 z-20 flex shrink-0 items-center gap-1 border-r border-white/10 bg-[#08101c] px-2"
                                            >
                                                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: track.color || '#38bdf8' }} />
                                                <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-white/85" title={track.name}>
                                                    {track.name}
                                                </span>
                                                <button
                                                    type="button"
                                                    aria-pressed={!!track.muted}
                                                    onClick={() => onUpdateProject((p) => ({
                                                        ...p,
                                                        audioTracks: (p.audioTracks || []).map((tr) => (tr.id === track.id ? { ...tr, muted: !tr.muted } : tr)),
                                                    }))}
                                                    className={`h-5 w-5 rounded border text-[9.5px] font-bold ${track.muted ? 'border-red-400 bg-red-500/30 text-red-200' : 'border-white/15 text-white/55 hover:text-white'}`}
                                                    title="Mute"
                                                >
                                                    M
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-pressed={!!track.solo}
                                                    onClick={() => onUpdateProject((p) => ({
                                                        ...p,
                                                        audioTracks: (p.audioTracks || []).map((tr) => (tr.id === track.id ? { ...tr, solo: !tr.solo } : tr)),
                                                    }))}
                                                    className={`h-5 w-5 rounded border text-[9.5px] font-bold ${track.solo ? 'border-amber-300 bg-amber-400/30 text-amber-100' : 'border-white/15 text-white/55 hover:text-white'}`}
                                                    title="Solo"
                                                >
                                                    S
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-pressed={!!track.ghostTrigger}
                                                    onClick={() => onUpdateProject((p) => ({
                                                        ...p,
                                                        audioTracks: (p.audioTracks || []).map((tr) => (tr.id === track.id ? { ...tr, ghostTrigger: !tr.ghostTrigger } : tr)),
                                                    }))}
                                                    className={`h-5 rounded border px-1 text-[9px] font-bold ${
                                                        track.ghostTrigger
                                                            ? 'border-purple-400 bg-purple-500/35 text-purple-100'
                                                            : 'border-white/15 text-white/50 hover:text-white'
                                                    }`}
                                                    title={t('audio.ghostTrigger')}
                                                >
                                                    <StudioIcon glyph="👻" />
                                                </button>
                                                {onOpenAudioStudioTrack && (
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenAudioStudioTrack(track.id)}
                                                        className={`h-5 rounded border px-1 text-[9px] font-bold ${
                                                            (track.effects || []).length > 0
                                                                ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                                                                : 'border-white/15 text-white/55 hover:border-emerald-400/50 hover:text-emerald-200'
                                                        }`}
                                                    >
                                                        FX{(track.effects || []).length > 0 ? ` ${(track.effects || []).length}` : ''}
                                                    </button>
                                                )}
                                                <input
                                                    type="range"
                                                    min={-60}
                                                    max={12}
                                                    step={0.5}
                                                    value={track.gainDb ?? 0}
                                                    onChange={(e) => onUpdateProject((p) => ({
                                                        ...p,
                                                        audioTracks: (p.audioTracks || []).map((tr) => (tr.id === track.id ? { ...tr, gainDb: Number(e.target.value) } : tr)),
                                                    }), `timeline:track-gain:${track.id}`)}
                                                    title={`${t('audio.trackGain')} : ${formatDb(track.gainDb ?? 0)}`}
                                                    className="h-1 w-11 accent-sky-400"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => onPickAudioFiles?.(track.id)}
                                                    className="rounded border border-white/15 px-1 text-[10px] text-white/65 hover:border-sky-400 hover:text-white"
                                                    title={t('audio.addClip')}
                                                >
                                                    +
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => onUpdateProject((p) => ({
                                                        ...p,
                                                        audioTracks: (p.audioTracks || []).filter((tr) => tr.id !== track.id),
                                                    }))}
                                                    className="rounded px-1 text-[10px] text-white/40 hover:text-red-300"
                                                    title={t('lib.delete')}
                                                >
                                                    ✕
                                                </button>
                                            </div>

                                            <div className={`relative flex-1 ${!audible ? 'opacity-40' : ''}`}>
                                                {(track.clips || []).map((clip) => {
                                                    const leftPct = (clip.start / loop) * 100;
                                                    const widthPct = Math.max(0.4, ((clip.end - clip.start) / loop) * 100);
                                                    const span = Math.max(0.01, clip.end - clip.start);
                                                    const fiPct = Math.min(100, ((clip.fadeInSec || 0) / span) * 100);
                                                    const foPct = Math.min(100, ((clip.fadeOutSec || 0) / span) * 100);
                                                    const decoded = audioDecodedMap?.get(clip.id) || audioDecodedMap?.get(clip.file) || audioDecodedMap?.get(clip.name);
                                                    const isLinked = audioLinked
                                                        ? Boolean(audioLinked[clip.id] || (clip.file && audioLinked[clip.file]) || (clip.name && audioLinked[clip.name]))
                                                        : Boolean(decoded);
                                                    const isClipSel = selection?.kind === 'audio-clip' && selection.itemId === clip.id;

                                                    return (
                                                        <div
                                                            key={clip.id}
                                                            data-tl-item={clip.id}
                                                            style={{
                                                                left: `${leftPct}%`,
                                                                width: `${widthPct}%`,
                                                                borderColor: !isLinked ? '#fbbf24' : (isClipSel ? '#ffffff' : (track.color || '#38bdf8')),
                                                                backgroundColor: !isLinked ? 'rgba(245, 158, 11, 0.16)' : `${track.color || '#38bdf8'}22`,
                                                            }}
                                                            onPointerDown={(e) => startAudioClipDrag(e, track.id, clip, 'move')}
                                                            className="group absolute inset-y-1 cursor-grab overflow-hidden rounded-md border active:cursor-grabbing"
                                                        >
                                                            <AudioWaveformCanvas
                                                                clip={clip}
                                                                decoded={decoded}
                                                                color={track.color || '#38bdf8'}
                                                            />
                                                            <EnvelopeCurveSvg
                                                                duration={span}
                                                                fadeInSec={clip.fadeInSec}
                                                                fadeOutSec={clip.fadeOutSec}
                                                                curve={clip.fadeCurve || 'ease'}
                                                                color="#ffffff"
                                                                fillAlpha={0.22}
                                                            />
                                                            <div className="pointer-events-none relative z-10 flex items-center justify-between px-2 pt-0.5 text-[9.5px] font-medium text-white drop-shadow">
                                                                <span className="truncate">
                                                                    {!isLinked ? <StudioIcon name="warning" className="mr-1 text-amber-300" /> : null}{clip.name}
                                                                </span>
                                                                <span className="ml-1 shrink-0 tabular-nums text-white/80">
                                                                    {formatDb(clip.gainDb ?? 0)}
                                                                    {(clip.speed ?? 1) !== 1 ? ` · ${clip.speed}×` : ''}
                                                                </span>
                                                            </div>
                                                            {!isLinked && onRelinkAudioClip && (
                                                                <button
                                                                    type="button"
                                                                    onPointerDown={(e) => e.stopPropagation()}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        onRelinkAudioClip(track.id, clip);
                                                                    }}
                                                                    className="absolute bottom-0.5 right-1.5 z-30 rounded bg-amber-400 px-1.5 py-0.2 text-[8.5px] font-bold text-black hover:bg-amber-300"
                                                                >
                                                                    {t('audio.relink')}
                                                                </button>
                                                            )}

                                                            <div
                                                                onPointerDown={(e) => startAudioClipDrag(e, track.id, clip, 'trim-left')}
                                                                className="absolute inset-y-0 left-0 z-20 w-2 cursor-ew-resize bg-white/10 hover:bg-white/50"
                                                            />
                                                            <div
                                                                onPointerDown={(e) => startAudioClipDrag(e, track.id, clip, 'trim-right')}
                                                                className="absolute inset-y-0 right-0 z-20 w-2 cursor-ew-resize bg-white/10 hover:bg-white/50"
                                                            />
                                                            <div
                                                                style={{ left: `calc(${fiPct}% - 4px)` }}
                                                                onPointerDown={(e) => startAudioClipDrag(e, track.id, clip, 'fade-in')}
                                                                className="absolute top-0 z-30 h-2.5 w-2.5 cursor-ew-resize rounded-b-sm border border-black/60 bg-white shadow hover:scale-125"
                                                            />
                                                            <div
                                                                style={{ right: `calc(${foPct}% - 4px)` }}
                                                                onPointerDown={(e) => startAudioClipDrag(e, track.id, clip, 'fade-out')}
                                                                className="absolute top-0 z-30 h-2.5 w-2.5 cursor-ew-resize rounded-b-sm border border-black/60 bg-white shadow hover:scale-125"
                                                            />
                                                        </div>
                                                    );
                                                })}
                                                {xfades.map((xf) => (
                                                    <CrossfadeOverlayBox
                                                        key={xf.id}
                                                        xfade={xf}
                                                        loop={loop}
                                                        color={track.color || '#38bdf8'}
                                                        equalPower
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
