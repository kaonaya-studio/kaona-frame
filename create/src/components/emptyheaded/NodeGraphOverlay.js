// Vue « Nodes » du studio Motion : chaque effet de la pile devient une fenêtre posée sur la
// création en cours, reliée aux autres par des câbles lumineux (Calques → effets → Sortie).
//
// - Glisser l'en-tête d'une fenêtre la déplace (disposition enregistrée dans le projet).
// - Glisser depuis le port de sortie (à droite) vers le port d'entrée d'une autre fenêtre les
//   relie : l'ordre de la pile change en conséquence (voir nodeGraph.js).
// - Tirer un câble hors du port d'entrée d'une fenêtre puis le lâcher dans le vide la débranche
//   (l'effet est contourné, pas supprimé).
// - Les câbles se dessinent en arrivant, une impulsion les parcourt, et le contour de la fenêtre
//   qui reçoit un nouveau câble s'illumine.
//
// Tout le rendu est en SVG et CSS (traits superposés, pas de flou plein écran) : la vue reste
// légère par-dessus l'aperçu WebGL.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { EFFECT_BY_TYPE } from './effects';
import {
    NODE_W, OUTPUT_ID, PORT_Y, SOURCE_ID,
    cablePath, chainLinks, connectNodes, defaultLayout, layoutFits, nodeParams, nodePosition, unplugNode, upstreamOf,
} from './nodeGraph.js';
import { StudioIcon } from './StudioIcon.js';

const FULL_H = 166;
const COMPACT_H = 44;

const CSS = `
.kng-root { --kng-a: #8fa8ff; --kng-b: #c58cff; --kng-hot: #ff6fd8; }
.kng-card { position: absolute; width: ${NODE_W}px; border-radius: 10px; background: rgba(13, 14, 18, 0.86);
  border: 1px solid rgba(255,255,255,0.08); box-shadow: 0 10px 30px rgba(0,0,0,0.45); backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px); color: #ececf0; transition: box-shadow .5s ease, border-color .5s ease, opacity .3s ease; }
.kng-card.is-off { opacity: .55; }
.kng-card.is-linked { border-color: rgba(167, 150, 255, 0.28); box-shadow: 0 10px 30px rgba(0,0,0,0.45), -10px 0 26px -16px var(--kng-b); }
.kng-card.is-hot { border-color: rgba(255, 111, 216, 0.75); box-shadow: 0 0 0 1px rgba(255,111,216,0.35), 0 0 28px rgba(255,111,216,0.35), 0 10px 30px rgba(0,0,0,0.45); }
.kng-card.is-dragging { box-shadow: 0 18px 46px rgba(0,0,0,0.6); z-index: 3; }
.kng-head { display: flex; align-items: center; gap: 7px; height: ${PORT_Y * 2}px; padding: 0 10px 0 12px; cursor: grab; border-bottom: 1px solid rgba(255,255,255,0.06); }
.kng-card.is-compact .kng-head { border-bottom: 0; }
.kng-head:active { cursor: grabbing; }
.kng-dot { width: 6px; height: 6px; border-radius: 50%; background: #3b3d46; flex: none; }
.kng-card.is-linked .kng-dot { background: #6ee7a8; box-shadow: 0 0 6px #6ee7a8; }
.kng-title { flex: 1; min-width: 0; font-size: 11.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kng-sub { font-size: 9.5px; color: #6e717c; text-transform: uppercase; letter-spacing: .08em; }
.kng-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 5px; color: #a3a6b0; }
.kng-icon-btn:hover { background: rgba(255,255,255,0.07); color: #fff; }
.kng-switch { position: relative; width: 24px; height: 14px; border-radius: 7px; background: #2a2c34; flex: none; transition: background .2s; }
.kng-switch::after { content: ''; position: absolute; top: 2px; left: 2px; width: 10px; height: 10px; border-radius: 50%; background: #a3a6b0; transition: transform .2s, background .2s; }
.kng-switch.is-on { background: #3451d1; }
.kng-switch.is-on::after { transform: translateX(10px); background: #fff; }
.kng-body { padding: 8px 12px 10px; display: grid; gap: 6px; }
.kng-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 2px 8px; font-size: 10px; color: #a3a6b0; }
.kng-row output { font-variant-numeric: tabular-nums; color: #ececf0; font-size: 10px; }
.kng-row input[type=range] { grid-column: 1 / -1; -webkit-appearance: none; appearance: none; width: 100%; height: 14px; background: transparent; margin: 0; }
.kng-row input[type=range]::-webkit-slider-runnable-track { height: 3px; border-radius: 2px; background: linear-gradient(90deg, var(--kng-a) var(--kng-fill, 50%), rgba(255,255,255,0.1) var(--kng-fill, 50%)); }
.kng-row input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 11px; height: 11px; margin-top: -4px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 3px rgba(143,168,255,0.25); }
.kng-port { position: absolute; top: ${PORT_Y - 9}px; width: 18px; height: 18px; display: flex; align-items: center; justify-content: center; cursor: crosshair; z-index: 2; }
.kng-port::after { content: ''; width: 9px; height: 9px; border-radius: 50%; background: #0d0e11; border: 1.6px solid #6e717c; transition: border-color .2s, background .2s, box-shadow .2s; }
.kng-port.is-in { left: -9px; } .kng-port.is-out { right: -9px; }
.kng-port.is-wired::after { border-color: #dfe5ff; background: #8fa8ff; box-shadow: 0 0 8px #8fa8ff; }
.kng-port:hover::after, .kng-port.is-target::after { border-color: #fff; box-shadow: 0 0 10px var(--kng-hot); }
.kng-list { display: grid; gap: 4px; padding: 8px 12px 10px; font-size: 10.5px; color: #a3a6b0; }
.kng-list span { display: flex; align-items: center; gap: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.kng-swatch { width: 8px; height: 8px; border-radius: 2px; flex: none; }
.kng-trace { position: absolute; inset: -1px; pointer-events: none; overflow: visible; }
.kng-trace rect { fill: none; stroke: var(--kng-hot); stroke-width: 1.6; stroke-dasharray: 0 100; animation: kng-trace 1.1s cubic-bezier(.3,.6,.2,1) forwards; filter: drop-shadow(0 0 4px var(--kng-hot)); }
@keyframes kng-trace { 0% { stroke-dasharray: 0 100; opacity: 1; } 70% { stroke-dasharray: 100 0; opacity: 1; } 100% { stroke-dasharray: 100 0; opacity: 0; } }
.kng-cable path { fill: none; stroke-linecap: round; }
.kng-cable .halo { stroke-width: 10; opacity: .13; }
.kng-cable .mid { stroke-width: 3.4; opacity: .5; }
.kng-cable .core { stroke: #f2f4ff; stroke-width: 1.3; opacity: .95; }
.kng-cable .pulse { stroke: var(--kng-hot); stroke-width: 2.6; stroke-dasharray: 60 940; animation: kng-pulse 2.6s linear infinite; opacity: .9; }
.kng-cable .pulse-glow { stroke: var(--kng-hot); stroke-width: 9; stroke-dasharray: 60 940; animation: kng-pulse 2.6s linear infinite; opacity: .22; }
.kng-cable.is-new .halo, .kng-cable.is-new .mid, .kng-cable.is-new .core { stroke-dasharray: 1000; animation: kng-draw .75s cubic-bezier(.4,.1,.2,1) forwards; }
.kng-cable.is-new .pulse, .kng-cable.is-new .pulse-glow { animation-delay: .75s; }
.kng-cable.is-live .core { stroke: #fff; }
@keyframes kng-draw { from { stroke-dashoffset: 1000; } to { stroke-dashoffset: 0; } }
@keyframes kng-pulse { from { stroke-dashoffset: 1000; } to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) { .kng-cable .pulse, .kng-cable .pulse-glow { animation: none; opacity: 0; } .kng-cable.is-new path { animation: none; } }
.kng-bar { position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%); display: flex; align-items: center; gap: 10px; padding: 6px 8px 6px 14px;
  border-radius: 9px; background: rgba(13,14,18,0.88); border: 1px solid rgba(255,255,255,0.08); font-size: 10.5px; color: #a3a6b0; white-space: nowrap; }
.kng-bar button { display: inline-flex; align-items: center; gap: 6px; padding: 4px 9px; border-radius: 6px; color: #ececf0; border: 1px solid rgba(255,255,255,0.1); }
.kng-bar button:hover { border-color: rgba(255,255,255,0.25); background: rgba(255,255,255,0.05); }
`;

function fmt(v, step) {
    const n = Number(v);
    if (!Number.isFinite(n)) return '';
    const dec = step && step < 1 ? Math.min(3, String(step).split('.')[1]?.length || 2) : 0;
    return n.toFixed(dec);
}

function Slider({ label, value, min, max, step, onChange }) {
    const fill = `${((Number(value) - min) / (max - min || 1)) * 100}%`;
    return (
        <label className="kng-row">
            <span>{label}</span>
            <output>{fmt(value, step)}</output>
            <input
                type="range"
                min={min}
                max={max}
                step={step || 0.01}
                value={value}
                style={{ '--kng-fill': fill }}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) => onChange(Number(e.target.value))}
            />
        </label>
    );
}

export default function NodeGraphOverlay({
    effects = [], layers = [], output = {}, layout = null, lang = 'fr', trLabel = (s) => s,
    onLayout, onEffects, onParam, onMix, onOpenEffect, onAddEffect, onClose,
}) {
    const fr = lang === 'fr';
    const rootRef = useRef(null);
    const [size, setSize] = useState({ w: 1000, h: 600 });
    const [dragPos, setDragPos] = useState(null); // { id, x, y } pendant un déplacement
    const [wire, setWire] = useState(null); // { from, detaching, x, y, target }
    const [expanded, setExpanded] = useState(() => new Set());
    const [hot, setHot] = useState(() => new Set());
    const prevLinks = useRef(null);
    const [newLinks, setNewLinks] = useState(() => new Set());

    useLayoutEffect(() => {
        const el = rootRef.current;
        if (!el) return undefined;
        const measure = () => setSize({ w: el.clientWidth || 1000, h: el.clientHeight || 600 });
        measure();
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
        ro?.observe(el);
        return () => ro?.disconnect();
    }, []);

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape' && !wire) onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose, wire]);

    const links = useMemo(() => chainLinks(effects), [effects]);
    const linkKey = (l) => `${l.from}>${l.to}`;
    const linksSig = links.map(linkKey).join(' ');

    // Câbles et fenêtres qui viennent d'être reliés : dessin progressif et contour lumineux.
    useEffect(() => {
        const keys = new Set(linksSig.split(' '));
        if (prevLinks.current) {
            const fresh = [...keys].filter((k) => !prevLinks.current.has(k));
            if (fresh.length) {
                setNewLinks(new Set(fresh));
                const targets = new Set(fresh.map((k) => k.split('>')[1]));
                setHot(targets);
                const t1 = setTimeout(() => setNewLinks(new Set()), 900);
                const t2 = setTimeout(() => setHot(new Set()), 1500);
                prevLinks.current = keys;
                return () => { clearTimeout(t1); clearTimeout(t2); };
            }
        }
        prevLinks.current = keys;
        return undefined;
    }, [linksSig]);

    // Place réservée en bas pour la barre d'aide.
    const areaH = Math.max(200, size.h - 56);
    const compact = !layoutFits(effects.length + 2, size.w, areaH, { cardH: FULL_H });
    const cardH = compact ? COMPACT_H : FULL_H;
    const fallback = useMemo(
        () => defaultLayout(effects, size.w, areaH, { cardH }),
        [effects, size.w, areaH, cardH],
    );

    const posOf = useCallback((id) => {
        if (dragPos && dragPos.id === id) return { x: dragPos.x, y: dragPos.y };
        if (layout && !layout[id]) {
            // Effet ajouté après que la disposition a été figée : posé en cascade en haut au
            // centre, au-dessus des autres, jusqu'à ce qu'on le déplace.
            const missing = effects.filter((fx) => !layout[fx.id]).findIndex((fx) => fx.id === id);
            const k = Math.max(0, missing);
            return {
                x: Math.min(size.w - NODE_W, Math.max(0, (size.w - NODE_W) / 2 + k * 26)),
                y: Math.min(size.h - cardH, 14 + k * 26),
            };
        }
        return nodePosition(id, layout, fallback, size.w, size.h, NODE_W, cardH);
    }, [dragPos, layout, fallback, size.w, size.h, cardH, effects]);

    const portIn = (id) => { const p = posOf(id); return { x: p.x, y: p.y + PORT_Y }; };
    const portOut = (id) => { const p = posOf(id); return { x: p.x + NODE_W, y: p.y + PORT_Y }; };

    const localPoint = (e) => {
        const r = rootRef.current.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    // --- Déplacement d'une fenêtre -------------------------------------------------------------
    const startMove = (id) => (e) => {
        if (e.button !== 0 || e.target.closest('button, input, .kng-port')) return;
        e.preventDefault();
        const start = localPoint(e);
        const origin = posOf(id);
        const el = e.currentTarget;
        try { el.setPointerCapture(e.pointerId); } catch { /* pointeur synthétique (tests) */ }
        let last = origin;
        const move = (ev) => {
            const p = localPoint(ev);
            last = {
                x: Math.min(Math.max(0, origin.x + p.x - start.x), size.w - NODE_W),
                y: Math.min(Math.max(0, origin.y + p.y - start.y), size.h - 40),
            };
            setDragPos({ id, ...last });
        };
        const up = () => {
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerup', up);
            el.removeEventListener('pointercancel', up);
            setDragPos(null);
            if (last !== origin) {
                const next = { ...(layout || {}) };
                // Les fenêtres jamais déplacées gardent la place calculée : on fige la disposition.
                for (const id2 of [SOURCE_ID, OUTPUT_ID, ...effects.map((fx) => fx.id)]) {
                    if (!next[id2] && fallback[id2]) next[id2] = fallback[id2];
                }
                next[id] = { x: last.x / size.w, y: last.y / size.h };
                onLayout?.(next);
            }
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
    };

    // --- Câbles ---------------------------------------------------------------------------------
    const findTarget = (ev) => {
        const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('[data-node-in]');
        return hit ? hit.getAttribute('data-node-in') : null;
    };

    const startWire = (fromId, detaching = null) => (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const el = e.currentTarget;
        try { el.setPointerCapture(e.pointerId); } catch { /* pointeur synthétique (tests) */ }
        const p = localPoint(e);
        setWire({ from: fromId, detaching, x: p.x, y: p.y, target: null });
        const move = (ev) => {
            const q = localPoint(ev);
            const target = findTarget(ev);
            setWire((w) => (w ? { ...w, x: q.x, y: q.y, target: target && target !== fromId ? target : null } : w));
        };
        const up = (ev) => {
            el.removeEventListener('pointermove', move);
            el.removeEventListener('pointerup', up);
            el.removeEventListener('pointercancel', up);
            const target = ev.type === 'pointerup' ? findTarget(ev) : null;
            setWire(null);
            if (target && target !== fromId) {
                rewire((list) => connectNodes(detaching && detaching !== target ? unplugNode(list, detaching) : list, fromId, target));
            } else if (detaching && !target) {
                if (detaching === OUTPUT_ID) {
                    // Câble de la sortie tiré dans le vide : le dernier effet de la chaîne est débranché.
                    if (fromId !== SOURCE_ID) rewire((list) => unplugNode(list, fromId));
                } else {
                    rewire((list) => unplugNode(list, detaching));
                }
            }
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
    };

    // Port d'entrée : s'il est branché, on attrape le câble qui y arrive (pour le débrancher ou le
    // rebrancher ailleurs) ; sinon, rien.
    const grabInput = (id) => (e) => {
        const from = upstreamOf(effects, id);
        if (!from) return;
        startWire(from, id)(e);
    };

    // Recâbler change l'ordre de la pile : sans disposition enregistrée, les fenêtres se
    // replaceraient. On fige donc la disposition affichée dans le même changement (une seule
    // étape d'annulation).
    const frozenLayout = () => {
        if (layout) return null;
        const next = {};
        for (const id of [SOURCE_ID, OUTPUT_ID, ...effects.map((fx) => fx.id)]) if (fallback[id]) next[id] = fallback[id];
        return next;
    };
    const rewire = (fn) => onEffects?.(fn, frozenLayout());

    const wiredIn = new Set(links.map((l) => l.to));
    const wiredOut = new Set(links.map((l) => l.from));

    const cable = (key, a, b, cls = '') => {
        const d = cablePath(a.x, a.y, b.x, b.y);
        return (
            <g key={key} className={`kng-cable ${cls}`}>
                <path className="halo" d={d} stroke="url(#kng-grad)" pathLength={1000} />
                <path className="mid" d={d} stroke="url(#kng-grad)" pathLength={1000} />
                <path className="core" d={d} pathLength={1000} />
                {!cls.includes('is-live') && <path className="pulse-glow" d={d} pathLength={1000} />}
                {!cls.includes('is-live') && <path className="pulse" d={d} pathLength={1000} />}
            </g>
        );
    };

    const renderCard = (id, { title, sub, body, off = false, hasIn = true, hasOut = true, extra = null }) => {
        const p = posOf(id);
        const isCompact = compact && !expanded.has(id) && id !== SOURCE_ID && id !== OUTPUT_ID;
        const cls = [
            'kng-card',
            off ? 'is-off' : '',
            wiredIn.has(id) || (id === SOURCE_ID && wiredOut.has(id)) ? 'is-linked' : '',
            hot.has(id) ? 'is-hot' : '',
            dragPos?.id === id ? 'is-dragging' : '',
            isCompact ? 'is-compact' : '',
        ].join(' ');
        return (
            <div key={id} className={cls} style={{ left: p.x, top: p.y }} data-node={id}>
                {hot.has(id) && (
                    <svg className="kng-trace" width="100%" height="100%" aria-hidden="true">
                        <rect x="0.8" y="0.8" rx="10" pathLength="100" style={{ width: "calc(100% - 1.6px)", height: "calc(100% - 1.6px)" }} />
                    </svg>
                )}
                {hasIn && (
                    <span
                        className={`kng-port is-in ${wiredIn.has(id) ? 'is-wired' : ''} ${wire?.target === id ? 'is-target' : ''}`}
                        data-node-in={id}
                        onPointerDown={grabInput(id)}
                        title={fr ? 'Entrée : tirez le câble pour débrancher' : 'Input: drag the cable out to unplug'}
                    />
                )}
                {hasOut && (
                    <span
                        className={`kng-port is-out ${wiredOut.has(id) ? 'is-wired' : ''}`}
                        data-node-out={id}
                        onPointerDown={startWire(id)}
                        title={fr ? 'Sortie : tirez vers l’entrée d’une autre fenêtre' : 'Output: drag to another window’s input'}
                    />
                )}
                <div className="kng-head" onPointerDown={startMove(id)}>
                    <span className="kng-dot" />
                    <span className="kng-title" title={title}>{title}</span>
                    {sub && <span className="kng-sub">{sub}</span>}
                    {extra}
                </div>
                {!isCompact && body}
            </div>
        );
    };

    const visibleLayers = layers.filter((l) => l && l.visible !== false);

    return (
        <div ref={rootRef} className="kng-root absolute inset-0 z-[6] overflow-hidden" data-node-graph style={{ background: 'rgba(6, 7, 10, 0.42)' }}>
            <style>{CSS}</style>
            <svg className="pointer-events-none absolute inset-0" width={size.w} height={size.h} aria-hidden="true">
                <defs>
                    <linearGradient id="kng-grad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={size.w} y2="0">
                        <stop offset="0" stopColor="#8fa8ff" />
                        <stop offset="0.55" stopColor="#b59cff" />
                        <stop offset="1" stopColor="#d78cff" />
                    </linearGradient>
                </defs>
                {links.map((l) => {
                    if (wire?.detaching === l.to) return null;
                    return cable(linkKey(l), portOut(l.from), portIn(l.to), newLinks.has(linkKey(l)) ? 'is-new' : '');
                })}
                {wire && cable('live', portOut(wire.from), wire.target ? portIn(wire.target) : { x: wire.x, y: wire.y }, 'is-live')}
            </svg>

            {renderCard(SOURCE_ID, {
                title: fr ? 'Calques' : 'Layers',
                sub: String(visibleLayers.length),
                hasIn: false,
                body: (
                    <div className="kng-list">
                        {visibleLayers.slice(-5).reverse().map((l) => (
                            <span key={l.id}><i className="kng-swatch" style={{ background: l.color || '#8fa8ff' }} />{l.name || l.kind}</span>
                        ))}
                        {!visibleLayers.length && <span>{fr ? 'Aucun calque visible' : 'No visible layer'}</span>}
                    </div>
                ),
            })}

            {effects.map((fx) => {
                const def = EFFECT_BY_TYPE[fx.type];
                if (!def) return null;
                const params = nodeParams(def, 2);
                return renderCard(fx.id, {
                    title: trLabel(def.name),
                    off: !fx.enabled,
                    extra: (
                        <>
                            {compact && (
                                <button
                                    type="button"
                                    className="kng-icon-btn"
                                    onClick={() => setExpanded((s) => { const n = new Set(s); if (n.has(fx.id)) n.delete(fx.id); else n.add(fx.id); return n; })}
                                    aria-label={fr ? 'Afficher les réglages' : 'Show settings'}
                                >
                                    <StudioIcon name={expanded.has(fx.id) ? 'minus' : 'sliders'} size={12} />
                                </button>
                            )}
                            <button type="button" className="kng-icon-btn" onClick={() => onOpenEffect?.(fx.id)} aria-label={fr ? 'Tous les réglages' : 'All settings'} title={fr ? 'Tous les réglages (panneau de droite)' : 'All settings (right panel)'}>
                                <StudioIcon name="chevronRight" size={12} />
                            </button>
                            <button
                                type="button"
                                className={`kng-switch ${fx.enabled ? 'is-on' : ''}`}
                                onClick={() => rewire((list) => list.map((e) => (e.id === fx.id ? { ...e, enabled: !e.enabled } : e)))}
                                aria-pressed={fx.enabled}
                                aria-label={fx.enabled ? (fr ? 'Désactiver' : 'Turn off') : (fr ? 'Activer' : 'Turn on')}
                                data-node-toggle={fx.id}
                            />
                        </>
                    ),
                    body: (
                        <div className="kng-body">
                            <Slider label={fr ? 'Mélange' : 'Mix'} value={fx.mix ?? 1} min={0} max={1} step={0.01} onChange={(v) => onMix?.(fx.id, v)} />
                            {params.map((p) => (
                                <Slider
                                    key={p.key}
                                    label={trLabel(p.label)}
                                    value={fx.params?.[p.key] ?? p.value}
                                    min={p.min}
                                    max={p.max}
                                    step={p.step}
                                    onChange={(v) => onParam?.(fx.id, p.key, v)}
                                />
                            ))}
                        </div>
                    ),
                });
            })}

            {renderCard(OUTPUT_ID, {
                title: fr ? 'Sortie' : 'Output',
                hasOut: false,
                body: (
                    <div className="kng-list">
                        <span>{String(output?.format || 'hd').toUpperCase()} · {output?.fps || 60} fps</span>
                        <span>{effects.filter((fx) => fx.enabled).length} / {effects.length} {fr ? 'effets actifs' : 'effects on'}</span>
                    </div>
                ),
            })}

            <div className="kng-bar">
                <span>{fr ? 'Reliez les sorties aux entrées pour ordonner les effets ; tirez un câble dans le vide pour débrancher.' : 'Link outputs to inputs to order the effects; drag a cable into empty space to unplug.'}</span>
                {onAddEffect && (
                    <button type="button" onClick={onAddEffect} data-node-add>
                        <StudioIcon name="plus" size={12} />{fr ? 'Effet' : 'Effect'}
                    </button>
                )}
                {layout && (
                    <button type="button" onClick={() => onLayout?.(null)} title={fr ? 'Replacer les fenêtres automatiquement' : 'Arrange windows automatically'}>
                        <StudioIcon name="grid" size={12} />{fr ? 'Ranger' : 'Arrange'}
                    </button>
                )}
                <button type="button" onClick={onClose} data-node-close>
                    <StudioIcon name="x" size={12} />{fr ? 'Fermer' : 'Close'}
                </button>
            </div>
        </div>
    );
}
