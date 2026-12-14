'use client';

// StudioCommandModals.js — Ergonomic Studio Overlays for Kaona Create v1.5:
//   1. EffectBrowserPopover : Searchable, categorized browser for all 59 WebGL2 GPU effects
//   2. CommandPaletteModal  : Universal Spotlight palette (Ctrl+K) across Actions, Visual FX, Audio FX & Recipes
//   3. ShortcutsGuideModal  : Categorized keyboard & mouse workflow cheat sheet (?)
//   4. CanvasStageGizmo     : Direct on-canvas drag (Layer XY / Zone Mask XY with magnetic center snap),
//                             Alt+Wheel scale, double-click Title editing, and Empty-Project Quick-Start HUD.

import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES, EFFECT_TYPES } from './effects';
import { AUDIO_FX_TYPES, AUDIO_SIGNATURE_CHAINS } from './audioStudioEffects';
import { VISUAL_SIGNATURE_RECIPES } from './visualRecipes';
import {
    getCachedEffectThumb,
    hasCustomEffectPreviewSource,
    readFavoriteEffects,
    requestEffectThumbnails,
    setEffectPreviewSourceFromCanvas,
    toggleFavoriteEffect,
} from './effectThumbnails';
import {
    SAFE_ZONE_BY_ID,
    computeLayerStageBounds,
    hitTestStageLayers,
    snapLayerPosition,
    snapRotationDegrees,
} from './canvasTransformEngine';
import { isVisualLayerRendered } from './timeline';
import { useI18n } from './i18n';
import { timelineShortcutRows } from './timelineShortcuts.js';
import { StudioIcon } from './StudioIcon.js';

/**
 * 1. Searchable Visual GPU Effect Browser Popover with Real WebGL2 Visual Thumbnails,
 *    Grid/List toggle, Favorites ★, Live Stage Frame Preview, and Hover Zoom!
 */
export function EffectBrowserPopover({
    open,
    onClose,
    onAddEffect,
    existingTypes = new Set(),
    stageCanvasRef = null,
}) {
    const { t, tx, trLabel, trVisualCategory } = useI18n();
    const [query, setQuery] = useState('');
    const [activeCat, setActiveCat] = useState('all');
    const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'list'
    const [favs, setFavs] = useState(() => readFavoriteEffects());
    const [thumbTick, setThumbTick] = useState(0);
    const [hoveredFx, setHoveredFx] = useState(null);
    const [usingLiveFrame, setUsingLiveFrame] = useState(() => hasCustomEffectPreviewSource());
    const inputRef = useRef(null);
    const wrapRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        setQuery('');
        setFavs(readFavoriteEffects());
        setUsingLiveFrame(hasCustomEffectPreviewSource());
        const id = setTimeout(() => inputRef.current?.focus(), 20);
        const onKey = (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                onClose?.();
            }
        };
        const onDown = (e) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target)) {
                onClose?.();
            }
        };
        window.addEventListener('keydown', onKey);
        document.addEventListener('pointerdown', onDown);
        return () => {
            clearTimeout(id);
            window.removeEventListener('keydown', onKey);
            document.removeEventListener('pointerdown', onDown);
        };
    }, [open, onClose]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return EFFECT_TYPES.filter((fx) => {
            if (activeCat === 'favs' && !favs.has(fx.type)) return false;
            if (activeCat !== 'all' && activeCat !== 'favs' && fx.category !== activeCat) return false;
            if (!q) return true;
            const trName = trLabel(fx.name).toLowerCase();
            const rawName = (fx.name || '').toLowerCase();
            const blurb = (fx.blurb || '').toLowerCase();
            const typeKey = (fx.type || '').toLowerCase();
            return trName.includes(q) || rawName.includes(q) || blurb.includes(q) || typeKey.includes(q);
        });
    }, [query, activeCat, favs, trLabel]);

    useEffect(() => {
        if (!open) return undefined;
        const wanted = filtered.map((f) => f.type);
        return requestEffectThumbnails(wanted, () => setThumbTick((n) => n + 1));
    }, [open, filtered, usingLiveFrame]);

    if (!open) return null;

    const handleToggleStageSource = () => {
        if (usingLiveFrame) {
            setEffectPreviewSourceFromCanvas(null);
            setUsingLiveFrame(false);
            setThumbTick((n) => n + 1);
        } else if (stageCanvasRef?.current) {
            setEffectPreviewSourceFromCanvas(stageCanvasRef.current);
            setUsingLiveFrame(true);
            setThumbTick((n) => n + 1);
        }
    };

    const hoveredThumb = hoveredFx ? getCachedEffectThumb(hoveredFx.type) : null;

    return (
        <div
            ref={wrapRef}
            data-thumb-tick={thumbTick}
            className="pointer-events-auto absolute right-0 top-full z-50 mt-1.5 flex max-h-[78vh] w-[400px] flex-col overflow-hidden rounded-xl border border-(--k-accent)/40 bg-(--k-surface)/98 text-[11px] text-white shadow-2xl backdrop-blur-xl"
        >
            <div className="border-b border-white/10 p-2.5">
                <div className="flex items-center gap-1.5">
                    <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-white/15 bg-black/55 px-2.5 py-1.5 focus-within:border-(--k-accent)/70">
                        <span className="text-white/45"><StudioIcon glyph="🔍" /></span>
                        <input
                            ref={inputRef}
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && filtered[0]) {
                                    e.preventDefault();
                                    onAddEffect(filtered[0].type);
                                    onClose?.();
                                }
                            }}
                            placeholder={t('fx.searchPlaceholder')}
                            className="min-w-0 flex-1 bg-transparent text-[11.5px] text-white outline-none placeholder:text-white/35"
                        />
                    </div>
                    {stageCanvasRef?.current && (
                        <button
                            type="button"
                            onClick={handleToggleStageSource}
                            title={tx('Afficher les aperçus sur l’image actuelle du canevas ou sur la mire Studio', 'Render effect thumbnails using your current stage frame or Studio test card')}
                            className={`rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition-colors ${
                                usingLiveFrame
                                    ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200'
                                    : 'border-white/15 bg-white/[0.04] text-white/70 hover:bg-white/10 hover:text-white'
                            }`}
                        >
                            {usingLiveFrame ? tx('Scène', 'Stage') : tx('Mire', 'Test Card')}
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setViewMode((m) => (m === 'grid' ? 'list' : 'grid'))}
                        title={tx('Basculer Grille / Liste', 'Toggle Grid / List view')}
                        className="rounded-lg border border-white/15 bg-white/[0.04] px-2 py-1.5 text-[10px] font-semibold text-white/75 hover:bg-white/10 hover:text-white"
                    >
                        <StudioIcon name={viewMode === 'grid' ? 'menu' : 'grid'} />
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded px-1.5 py-1 text-white/45 hover:bg-white/10 hover:text-white"
                    >
                        ✕
                    </button>
                </div>

                {/* Category pills + Favorites ★ */}
                <div className="mt-2 flex flex-wrap gap-1">
                    <button
                        type="button"
                        onClick={() => setActiveCat('all')}
                        className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold transition-colors ${
                            activeCat === 'all'
                                ? 'bg-(--k-accent) text-(--k-surface-2)'
                                : 'bg-white/[0.06] text-white/65 hover:bg-white/12 hover:text-white'
                        }`}
                    >
                        {t('fx.allCategories')} ({EFFECT_TYPES.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveCat('favs')}
                        className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold transition-colors ${
                            activeCat === 'favs'
                                ? 'bg-amber-300 text-(--k-surface-2)'
                                : 'bg-amber-400/12 text-amber-200/85 hover:bg-amber-400/25'
                        }`}
                    >
                        <StudioIcon glyph="★" className="mr-1" />{tx('Favoris', 'Favorites')} ({favs.size})
                    </button>
                    {CATEGORIES.map((c) => (
                        <button
                            key={c.id}
                            type="button"
                            onClick={() => setActiveCat(c.id)}
                            className={`rounded-full px-2 py-0.5 text-[9.5px] font-semibold transition-colors ${
                                activeCat === c.id
                                    ? 'bg-(--k-accent) text-(--k-surface-2)'
                                    : 'bg-white/[0.06] text-white/65 hover:bg-white/12 hover:text-white'
                            }`}
                        >
                            {trVisualCategory(c.id, c.label)}
                        </button>
                    ))}
                </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
                {filtered.length === 0 ? (
                    <p className="py-6 text-center text-[11px] text-white/45">{t('fx.noResults')}</p>
                ) : viewMode === 'grid' ? (
                    <div className="grid grid-cols-2 gap-2">
                        {filtered.map((fx) => {
                            const already = existingTypes.has(fx.type);
                            const isFav = favs.has(fx.type);
                            const thumbUrl = getCachedEffectThumb(fx.type);
                            return (
                                <div
                                    key={fx.type}
                                    onMouseEnter={() => setHoveredFx(fx)}
                                    onMouseLeave={() => setHoveredFx((cur) => (cur?.type === fx.type ? null : cur))}
                                    className="group relative flex flex-col overflow-hidden rounded-lg border border-white/10 bg-white/[0.03] transition-all hover:border-(--k-accent)/65 hover:bg-(--k-accent)/12"
                                >
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onAddEffect(fx.type);
                                            onClose?.();
                                        }}
                                        className="flex flex-1 flex-col text-left"
                                    >
                                        <div className="relative aspect-[116/70] w-full overflow-hidden bg-(--k-surface-2)">
                                            {thumbUrl ? (
                                                <img
                                                    src={thumbUrl}
                                                    alt={trLabel(fx.name)}
                                                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                                                />
                                            ) : (
                                                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-(--k-surface-2) via-[#4c1d95]/40 to-[#f59e0b]/25 text-[9.5px] text-white/40">
                                                    GPU…
                                                </div>
                                            )}
                                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-black/80 to-transparent" />
                                            <div className="absolute bottom-1 left-1.5 flex items-center gap-1">
                                                {fx.feedback && (
                                                    <span className="rounded bg-amber-400/30 px-1 py-0.2 text-[8px] font-bold text-amber-100 backdrop-blur-xs">
                                                        Feedback
                                                    </span>
                                                )}
                                                {already && (
                                                    <span className="rounded bg-emerald-400/30 px-1 py-0.2 text-[8px] font-semibold text-emerald-100 backdrop-blur-xs">
                                                        {tx('Actif', 'Active')}
                                                    </span>
                                                )}
                                            </div>
                                            <span className="absolute bottom-1 right-1.5 rounded bg-(--k-accent)/85 px-1.5 py-0.2 text-[9px] font-bold text-(--k-surface-2) opacity-0 transition-opacity group-hover:opacity-100">
                                                + {tx('Ajouter', 'Add')}
                                            </span>
                                        </div>
                                        <div className="px-2 py-1.5">
                                            <div className="truncate pr-4 text-[11px] font-semibold text-white group-hover:text-(--k-accent-soft)">
                                                {trLabel(fx.name)}
                                            </div>
                                            <p className="mt-0.5 line-clamp-1 text-[9px] text-white/45">{fx.blurb}</p>
                                        </div>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setFavs(toggleFavoriteEffect(fx.type));
                                        }}
                                        title={tx('Épingler en favori', 'Toggle favorite')}
                                        className={`absolute right-1.5 top-1.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] leading-none backdrop-blur-xs transition-colors ${
                                            isFav ? 'text-amber-300' : 'text-white/40 hover:text-white'
                                        }`}
                                    >
                                        <StudioIcon glyph="★" />
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="space-y-1">
                        {filtered.map((fx) => {
                            const already = existingTypes.has(fx.type);
                            const isFav = favs.has(fx.type);
                            const thumbUrl = getCachedEffectThumb(fx.type);
                            return (
                                <div
                                    key={fx.type}
                                    onMouseEnter={() => setHoveredFx(fx)}
                                    onMouseLeave={() => setHoveredFx((cur) => (cur?.type === fx.type ? null : cur))}
                                    className="group flex w-full items-center gap-2 rounded-lg border border-white/10 bg-white/[0.025] p-1.5 transition-colors hover:border-(--k-accent)/60 hover:bg-(--k-accent)/12"
                                >
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onAddEffect(fx.type);
                                            onClose?.();
                                        }}
                                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                                    >
                                        <div className="h-10 w-16 shrink-0 overflow-hidden rounded border border-white/10 bg-(--k-surface-2)">
                                            {thumbUrl && (
                                                <img src={thumbUrl} alt="" className="h-full w-full object-cover" />
                                            )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                                <span className="truncate text-[11.5px] font-semibold text-white group-hover:text-(--k-accent-soft)">
                                                    {trLabel(fx.name)}
                                                </span>
                                                {already && (
                                                    <span className="rounded bg-emerald-400/20 px-1 py-0.2 text-[8.5px] font-semibold text-emerald-200">
                                                        {tx('Actif', 'In stack')}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="mt-0.5 line-clamp-1 text-[9.5px] text-white/45">{fx.blurb}</p>
                                        </div>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setFavs(toggleFavoriteEffect(fx.type))}
                                        className={`px-1 text-[11px] ${isFav ? 'text-amber-300' : 'text-white/30 hover:text-white'}`}
                                    >
                                        <StudioIcon glyph="★" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onAddEffect(fx.type);
                                            onClose?.();
                                        }}
                                        className="shrink-0 rounded bg-(--k-accent)/15 px-1.5 py-0.5 text-[10px] font-bold text-(--k-accent-soft) group-hover:bg-(--k-accent) group-hover:text-(--k-surface-2)"
                                    >
                                        +
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Hover quick inspector footer */}
            {hoveredFx && (
                <div className="flex items-center gap-2.5 border-t border-white/10 bg-black/60 px-2.5 py-2">
                    {hoveredThumb && (
                        <img
                            src={hoveredThumb}
                            alt=""
                            className="h-11 w-[74px] shrink-0 rounded border border-(--k-accent)/40 object-cover shadow"
                        />
                    )}
                    <div className="min-w-0 flex-1">
                        <div className="truncate text-[11px] font-bold text-(--k-accent-soft)">{trLabel(hoveredFx.name)}</div>
                        <p className="line-clamp-2 text-[9.5px] leading-snug text-white/60">{hoveredFx.blurb}</p>
                    </div>
                </div>
            )}
        </div>
    );
}

/**
 * 2. Universal Spotlight Command Palette (`Ctrl+K`)
 */
export function CommandPaletteModal(props) {
    if (!props.open) return null;
    return <CommandPaletteDialog {...props} />;
}

function CommandPaletteDialog({
    onClose,
    actions = [],
    onAddVisualFx,
    onAddAudioFx,
    onApplyVisualRecipe,
    onApplyAudioChain,
}) {
    const { t, tx, trLabel, trVisualCategory, trAudioCategory } = useI18n();
    const [query, setQuery] = useState('');
    const [activeIdx, setActiveIdx] = useState(0);
    const inputRef = useRef(null);

    useEffect(() => {
        const timer = setTimeout(() => inputRef.current?.focus(), 20);
        return () => clearTimeout(timer);
    }, []);

    const items = useMemo(() => {
        const list = [];

        for (const act of actions) {
            list.push({
                id: `act:${act.id}`,
                group: t('cmd.actions'),
                icon: act.icon || 'zap',
                title: act.label,
                subtitle: act.subtitle || '',
                shortcut: act.shortcut || '',
                keywords: `${act.label} ${act.keywords || ''}`.toLowerCase(),
                run: act.run,
            });
        }

        for (const rec of VISUAL_SIGNATURE_RECIPES) {
            list.push({
                id: `vrec:${rec.id}`,
                group: t('cmd.recipes'),
                icon: '✨',
                title: rec.name,
                subtitle: rec.description || '',
                shortcut: rec.badge || 'Look',
                keywords: `${rec.name} ${rec.description || ''} recipe look preset`.toLowerCase(),
                run: () => onApplyVisualRecipe?.(rec.id),
            });
        }

        for (const chain of AUDIO_SIGNATURE_CHAINS) {
            list.push({
                id: `arec:${chain.id}`,
                group: t('cmd.recipes'),
                icon: '🎚️',
                title: chain.name,
                subtitle: chain.description || '',
                shortcut: chain.badge || 'Audio Chain',
                keywords: `${chain.name} ${chain.description || ''} audio chain studio`.toLowerCase(),
                run: () => onApplyAudioChain?.(chain.id),
            });
        }

        for (const fx of EFFECT_TYPES) {
            const label = trLabel(fx.name);
            const cat = trVisualCategory(fx.category, fx.category);
            list.push({
                id: `vfx:${fx.type}`,
                group: t('cmd.visualFx'),
                icon: '🎬',
                title: label,
                subtitle: `${cat} — ${fx.blurb || ''}`,
                shortcut: '+ FX',
                keywords: `${label} ${fx.name} ${fx.type} ${cat} ${fx.blurb || ''}`.toLowerCase(),
                run: () => onAddVisualFx?.(fx.type),
            });
        }

        for (const afx of AUDIO_FX_TYPES) {
            const label = `${afx.model} · ${trLabel(afx.name)}`;
            const cat = trAudioCategory(afx.category, afx.category);
            list.push({
                id: `afx:${afx.type}`,
                group: t('cmd.audioFx'),
                icon: '🎵',
                title: label,
                subtitle: `${cat} — ${afx.blurb || ''}`,
                shortcut: '+ Audio FX',
                keywords: `${label} ${afx.name} ${afx.type} ${cat} ${afx.blurb || ''}`.toLowerCase(),
                run: () => onAddAudioFx?.(afx.type),
            });
        }

        const q = query.trim().toLowerCase();
        if (!q) return list.slice(0, 28);
        return list.filter((it) => it.keywords.includes(q) || it.title.toLowerCase().includes(q)).slice(0, 40);
    }, [actions, query, t, trLabel, trVisualCategory, trAudioCategory, onAddVisualFx, onAddAudioFx, onApplyVisualRecipe, onApplyAudioChain]);

    const executeItem = (item) => {
        if (!item) return;
        onClose?.();
        item.run?.();
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={t('cmd.title')}
            className="fixed inset-0 z-[90] flex items-start justify-center bg-black/70 p-4 pt-[11vh] backdrop-blur-sm"
            onClick={onClose}
        >
            <div
                className="w-full max-w-xl overflow-hidden rounded-2xl border border-(--k-accent)/35 bg-(--k-surface)/98 text-white shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3">
                    <span className="text-base text-(--k-accent)">⌘</span>
                    <input
                        ref={inputRef}
                        type="search"
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setActiveIdx(0);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                                e.preventDefault();
                                onClose?.();
                            } else if (e.key === 'ArrowDown') {
                                e.preventDefault();
                                setActiveIdx((i) => Math.min(Math.max(0, items.length - 1), i + 1));
                            } else if (e.key === 'ArrowUp') {
                                e.preventDefault();
                                setActiveIdx((i) => Math.max(0, i - 1));
                            } else if (e.key === 'Enter' && items[activeIdx]) {
                                e.preventDefault();
                                executeItem(items[activeIdx]);
                            }
                        }}
                        placeholder={t('cmd.placeholder')}
                        className="min-w-0 flex-1 bg-transparent text-[13.5px] text-white outline-none placeholder:text-white/35"
                    />
                    <span className="rounded border border-white/15 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-white/55">
                        Esc
                    </span>
                </div>

                <div className="max-h-[54vh] overflow-y-auto p-2">
                    {items.length === 0 ? (
                        <p className="py-8 text-center text-xs text-white/45">{t('fx.noResults')}</p>
                    ) : (
                        items.map((item, idx) => {
                            const showHeader = idx === 0 || items[idx - 1].group !== item.group;
                            const active = idx === activeIdx;
                            return (
                                <div key={item.id}>
                                    {showHeader && (
                                        <div className="px-2.5 pb-1 pt-2 text-[9.5px] font-bold uppercase tracking-[0.14em] text-(--k-accent)/75">
                                            {item.group}
                                        </div>
                                    )}
                                    <button
                                        type="button"
                                        onMouseEnter={() => setActiveIdx(idx)}
                                        onClick={() => executeItem(item)}
                                        className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                                            active ? 'bg-(--k-accent)/22 text-white' : 'text-white/80 hover:bg-white/[0.05]'
                                        }`}
                                    >
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            <span className="flex w-5 shrink-0 justify-center text-white/60"><StudioIcon name={/^[a-z][a-zA-Z0-9]*$/.test(item.icon || '') ? item.icon : null} glyph={item.icon} size={14} /></span>
                                            <div className="min-w-0">
                                                <div className="truncate text-[12px] font-semibold">{item.title}</div>
                                                {item.subtitle && (
                                                    <div className="truncate text-[10px] text-white/45">{item.subtitle}</div>
                                                )}
                                            </div>
                                        </div>
                                        {item.shortcut && (
                                            <span className="shrink-0 rounded border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono text-[9.5px] text-white/65">
                                                {item.shortcut}
                                            </span>
                                        )}
                                    </button>
                                </div>
                            );
                        })
                    )}
                </div>

                <div className="flex items-center justify-between border-t border-white/10 bg-black/35 px-4 py-2 text-[10px] text-white/45">
                    <span>{t('cmd.hint')}</span>
                    <span>{tx('80 Shaders GPU · 17 Effets Audio', '80 GPU Shaders · 17 Audio FX')}</span>
                </div>
            </div>
        </div>
    );
}

/**
 * 3. Keyboard Shortcuts & Studio Workflow Guide Modal (`?`)
 */
export function ShortcutsGuideModal({ open, onClose }) {
    const { t, tx } = useI18n();

    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    const sections = [
        {
            title: tx('Lecture & Montage Timeline', 'Playback & Timeline Editing'),
            rows: [
                { keys: 'T', desc: t('shortcuts.toggleTimeline') },
                // Même liste que l'aide-mémoire de la Timeline (bouton « ? ») ; « (Timeline active) »
                // signale les touches qui ne jouent que pointeur sur la Timeline ou après un clic dedans.
                ...timelineShortcutRows(tx).map((row) => ({
                    keys: row.keys,
                    desc: row.scoped ? `${row.desc} ${tx('(Timeline active)', '(timeline active)')}` : row.desc,
                })),
            ],
        },
        {
            title: tx('Espace de travail & Canevas', 'Workspace & Interactive Stage'),
            rows: [
                { keys: 'Ctrl + K', desc: t('shortcuts.commandPalette') },
                { keys: '[  /  ]', desc: t('shortcuts.toggleSidebars') },
                { keys: 'W', desc: t('shortcuts.scopes') },
                { keys: 'F', desc: t('shortcuts.fullscreen') },
                { keys: 'H', desc: t('shortcuts.hidePanels') },
                { keys: '\\ (Hold)', desc: t('shortcuts.bypass') },
                { keys: 'Drag Stage', desc: tx('Cliquer-glisser un calque + poignées d’échelle & rotation (aimantation centre/tiers)', 'Click-drag any layer + corner scale & rotation handles (center/thirds snap)') },
                { keys: '↑ ↓ ← →', desc: tx('Déplacer finement le calque sélectionné (Maj + Flèches = ×5)', 'Nudge selected layer position (Shift + Arrows = ×5)') },
                { keys: 'Ctrl/⌘ + D', desc: tx('Dupliquer le calque ou l’effet sélectionné', 'Duplicate selected layer or open effect') },
                { keys: 'Alt + Drag', desc: tx('Cloner un segment visuel, effet ou clip audio dans la Timeline', 'Clone a visual, effect, or audio segment on the Timeline') },
                { keys: 'Alt + Wheel', desc: tx('Ajuster l’échelle (zoom) du calque sur le canevas', 'Scale selected layer directly on canvas') },
                { keys: 'P / R / 1–8', desc: tx('Console Live & MIDI, ● REC Automation & Pads d’effets punch-in', 'Live & MIDI Console, ● REC Automation & Punch-In FX Pads') },
                { keys: 'Ctrl+Z / Ctrl+Y', desc: t('shortcuts.undoRedo') },
            ],
        },
    ];

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={t('shortcuts.title')}
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={onClose}
        >
            <div
                className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/15 bg-(--k-surface)/98 text-white shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
                    <h2 className="text-sm font-semibold text-white">⌨️ {t('shortcuts.title')}</h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-1 text-xs text-white/80 hover:bg-white/10 hover:text-white"
                    >
                        {t('window.close')}
                    </button>
                </div>

                <div className="max-h-[72vh] space-y-4 overflow-y-auto p-5">
                    {sections.map((sec) => (
                        <div key={sec.title} className="space-y-1.5">
                            <h3 className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-(--k-accent)">
                                {sec.title}
                            </h3>
                            <div className="divide-y divide-white/[0.06] rounded-xl border border-white/10 bg-white/[0.02]">
                                {sec.rows.map((r) => (
                                    <div key={r.keys} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                                        <span className="text-white/80">{r.desc}</span>
                                        <kbd className="shrink-0 rounded border border-white/20 bg-black/60 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-(--k-accent-soft)">
                                            {r.keys}
                                        </kbd>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

/**
 * Safe Zones Stage Overlay (TikTok, Instagram Reels, YouTube Shorts, Spotify Canvas, Rule of Thirds, Broadcast)
 * Pure DOM overlay: never burned into WebGL2 exports or screenshots.
 */
export function SafeZonesStageOverlay({
    stageRect,
    safeZoneId = 'off',
    uiHidden = false,
}) {
    const preset = SAFE_ZONE_BY_ID[safeZoneId];
    if (uiHidden || !preset || preset.id === 'off' || !stageRect || stageRect.width < 20 || stageRect.height < 20) {
        return null;
    }

    const style = {
        left: `${stageRect.left}px`,
        top: `${stageRect.top}px`,
        width: `${stageRect.width}px`,
        height: `${stageRect.height}px`,
    };

    return (
        <div
            style={style}
            aria-hidden="true"
            className="pointer-events-none fixed z-[13] overflow-hidden select-none"
        >
            {/* Danger UI zones (TikTok / Reels / Shorts / Spotify Canvas / Scope bars) */}
            {(preset.dangerZones || []).map((z, idx) => (
                <div
                    key={`dz-${idx}`}
                    style={{
                        left: `${z.x * 100}%`,
                        top: `${z.y * 100}%`,
                        width: `${z.w * 100}%`,
                        height: `${z.h * 100}%`,
                    }}
                    className={`absolute flex items-center justify-center border ${
                        z.subtle
                            ? 'border-white/20 bg-black/55'
                            : 'border-rose-400/35 bg-rose-500/[0.13]'
                    }`}
                >
                    {z.label && stageRect.height >= 220 && (
                        <span className="px-1.5 py-0.5 text-center text-[9px] font-semibold tracking-wide text-rose-100/75 drop-shadow">
                            {z.label}
                        </span>
                    )}
                </div>
            ))}

            {/* Broadcast Title Safe / Action Safe inner frames */}
            {(preset.safeRects || []).map((sr, idx) => (
                <div
                    key={`sr-${idx}`}
                    style={{
                        left: `${sr.x * 100}%`,
                        top: `${sr.y * 100}%`,
                        width: `${sr.w * 100}%`,
                        height: `${sr.h * 100}%`,
                    }}
                    className={`absolute border ${idx === 0 ? 'border-cyan-300/35 border-dashed' : 'border-amber-300/45'}`}
                >
                    <span className="absolute left-1.5 top-1 text-[8.5px] font-mono text-white/55">
                        {sr.label}
                    </span>
                </div>
            ))}

            {/* Alignment / Rule-of-Thirds lines */}
            {(preset.guides || []).map((g, idx) => (
                g.axis === 'x' ? (
                    <span
                        key={`gx-${idx}`}
                        style={{ left: `${g.pos * 100}%` }}
                        className={`absolute inset-y-0 w-px -translate-x-1/2 ${
                            g.dashed ? 'border-l border-dashed border-white/25' : 'bg-white/25'
                        }`}
                    />
                ) : (
                    <span
                        key={`gy-${idx}`}
                        style={{ top: `${g.pos * 100}%` }}
                        className={`absolute inset-x-0 h-px -translate-y-1/2 ${
                            g.dashed ? 'border-t border-dashed border-white/25' : 'bg-white/25'
                        }`}
                    />
                )
            ))}

            <div className="absolute right-2 top-2 rounded border border-rose-300/35 bg-black/65 px-1.5 py-0.5 text-[9px] font-semibold text-rose-100/90 backdrop-blur">
                <StudioIcon glyph="📐" className="mr-1" />{preset.shortLabel}
            </div>
        </div>
    );
}

/**
 * 4. Interactive Stage Gizmo (Click-to-Select, Oriented Bounding Box, Corner Scale, Rotation Handle & Smart Guides)
 *    + Empty-Project Quick-Start Overlay
 */
export function CanvasStageGizmo({
    stageRect,
    gizmoEnabled = true,
    cameraGizmoMode = false,
    cameraObj = null,
    uiHidden = false,
    layers = [],
    mediaInfo = {},
    selectedLayerObj = null,
    onSelectLayer,
    activeEffectObj = null,
    onUpdateLayer,
    onUpdateCamera,
    onUpdateEffectMask,
    onPickMedia,
    onPickAudio,
    onAddSolidTitle,
    onAddParticles,
    onAddGenerator,
    onAddLyrics,
    onAddVisualizer,
    onAddLiveSource,
    onOpenRecipes,
}) {
    const { t, tx } = useI18n();
    const overlayRef = useRef(null);
    const [dragging, setDragging] = useState(false);
    const [dragKind, setDragKind] = useState('move'); // 'move' | 'scale' | 'rotate'
    const [snapGuide, setSnapGuide] = useState({ guideU: null, guideV: null, rotSnapped: false });
    const [editingTitleLayerId, setEditingTitleLayerId] = useState(null);
    const editingTitle = Boolean(selectedLayerObj?.id && editingTitleLayerId === selectedLayerObj.id);
    const setEditingTitle = (flag) => setEditingTitleLayerId(flag ? (selectedLayerObj?.id || null) : null);

    const activeMask = activeEffectObj?.enabled && activeEffectObj?.mask && activeEffectObj.mask.shape && activeEffectObj.mask.shape !== 'off' && activeEffectObj.mask.shape !== 'luma'
        ? activeEffectObj.mask
        : null;

    const style = stageRect
        ? {
              left: `${stageRect.left}px`,
              top: `${stageRect.top}px`,
              width: `${stageRect.width}px`,
              height: `${stageRect.height}px`,
          }
        : { inset: 0 };

    const mediaAspects = useMemo(() => {
        const map = {};
        for (const [id, info] of Object.entries(mediaInfo || {})) {
            if (info?.w > 0 && info?.h > 0) map[id] = info.w / info.h;
        }
        return map;
    }, [mediaInfo]);

    const selectedBounds = useMemo(() => {
        if (!stageRect || stageRect.width < 20 || stageRect.height < 20) return null;
        if (!selectedLayerObj || !isVisualLayerRendered(selectedLayerObj, layers)) return null;
        return computeLayerStageBounds(selectedLayerObj, stageRect.width, stageRect.height, {
            mediaAspect: mediaAspects[selectedLayerObj.id] || null,
        });
    }, [stageRect, selectedLayerObj, layers, mediaAspects]);

    // Empty-Project Onboarding Card right on the stage
    if (!uiHidden && layers.length === 0) {
        return (
            <div style={style} className="pointer-events-none fixed z-[15] flex items-center justify-center p-6">
                <div className="pointer-events-auto max-w-md rounded-2xl border border-white/15 bg-(--k-surface)/88 p-6 text-center text-white shadow-2xl backdrop-blur-xl">
                    <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl border border-(--k-accent)/40 bg-(--k-accent)/15 text-xl">
                        ✦
                    </div>
                    <h2 className="text-sm font-semibold text-white">{t('layers.emptyTitle')}</h2>
                    <p className="mt-1 text-xs leading-relaxed text-white/55">{t('layers.emptySub')}</p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        <button
                            type="button"
                            onClick={onPickMedia}
                            className="rounded-lg bg-(--k-accent) px-3.5 py-1.5 text-xs font-bold text-(--k-surface-2) hover:bg-white"
                        >
                            <StudioIcon glyph="🎬" className="mr-1" />{t('layers.addMedia')}
                        </button>
                        <button
                            type="button"
                            onClick={onPickAudio}
                            className="rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                        >
                            <StudioIcon glyph="🎵" className="mr-1" />{t('audio.addMusic')}
                        </button>
                        {onAddGenerator && (
                            <button
                                type="button"
                                onClick={onAddGenerator}
                                className="rounded-lg border border-fuchsia-400/50 bg-fuchsia-500/15 px-3 py-1.5 text-xs font-semibold text-fuchsia-200 hover:bg-fuchsia-500/25"
                            >
                                <StudioIcon glyph="🎛" className="mr-1" />{t('layers.addGenerator')}
                            </button>
                        )}
                        {onAddVisualizer && (
                            <button
                                type="button"
                                onClick={onAddVisualizer}
                                className="rounded-lg border border-cyan-400/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
                            >
                                {t('layers.addVisualizer')}
                            </button>
                        )}
                        {onAddLyrics && (
                            <button
                                type="button"
                                onClick={onAddLyrics}
                                className="rounded-lg border border-pink-400/45 bg-pink-500/15 px-3 py-1.5 text-xs font-semibold text-pink-200 hover:bg-pink-500/25"
                            >
                                {t('layers.addLyrics')}
                            </button>
                        )}
                        {onAddLiveSource && (
                            <button
                                type="button"
                                onClick={onAddLiveSource}
                                className="rounded-lg border border-rose-400/50 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                            >
                                {t('layers.addLive')}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onAddParticles}
                            className="rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/85 hover:bg-white/12"
                        >
                            <StudioIcon glyph="✨" className="mr-1" />{t('layers.addParticles')}
                        </button>
                        <button
                            type="button"
                            onClick={onAddSolidTitle}
                            className="rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white/85 hover:bg-white/12"
                        >
                            <StudioIcon glyph="🔤" className="mr-1" />{t('layers.addTitle')}
                        </button>
                        {onOpenRecipes && (
                            <button
                                type="button"
                                onClick={onOpenRecipes}
                                className="rounded-lg border border-(--k-accent)/35 bg-(--k-accent)/10 px-3 py-1.5 text-xs font-medium text-(--k-accent-soft) hover:bg-(--k-accent)/20"
                            >
                                {t('top.recipes')}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    const isCameraMode = Boolean(cameraGizmoMode && cameraObj && onUpdateCamera);
    if (!gizmoEnabled || uiHidden || (layers.length === 0 && !activeMask && !isCameraMode)) return null;

    const startScaleHandleDrag = (e) => {
        if (e.button !== 0 || !selectedLayerObj || !selectedBounds) return;
        e.preventDefault();
        e.stopPropagation();
        const el = overlayRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const anchorClientX = rect.left + selectedBounds.anchorPxX;
        const anchorClientY = rect.top + selectedBounds.anchorPxY;
        const startDist = Math.max(18, Math.hypot(e.clientX - anchorClientX, e.clientY - anchorClientY));
        const origScale = Math.max(0.08, Number(selectedLayerObj.scale ?? 1) || 1);
        const targetId = selectedLayerObj.id;

        setDragging(true);
        setDragKind('scale');

        const onMove = (ev) => {
            const curDist = Math.max(6, Math.hypot(ev.clientX - anchorClientX, ev.clientY - anchorClientY));
            let nextScale = origScale * (curDist / startDist);
            if (!ev.shiftKey && Math.abs(nextScale - 1) < 0.03) nextScale = 1;
            const clamped = Number(Math.max(0.08, Math.min(4, nextScale)).toFixed(3));
            onUpdateLayer?.(targetId, { scale: clamped }, `gizmo:${targetId}:scale`);
        };
        const onUp = () => {
            setDragging(false);
            setDragKind('move');
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const startRotateHandleDrag = (e) => {
        if (e.button !== 0 || !selectedLayerObj || !selectedBounds) return;
        e.preventDefault();
        e.stopPropagation();
        const el = overlayRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cxClient = rect.left + selectedBounds.cxPx;
        const cyClient = rect.top + selectedBounds.cyPx;
        const targetId = selectedLayerObj.id;

        setDragging(true);
        setDragKind('rotate');

        const onMove = (ev) => {
            const dx = ev.clientX - cxClient;
            const dy = ev.clientY - cyClient;
            if (Math.hypot(dx, dy) < 6) return;
            const rawDeg = (Math.atan2(-dx, -dy) * 180) / Math.PI;
            let finalDeg;
            let snapped = false;
            if (ev.shiftKey) {
                finalDeg = Math.round(rawDeg / 15) * 15;
                snapped = true;
            } else {
                const res = snapRotationDegrees(rawDeg, 3.5);
                finalDeg = res.deg;
                snapped = res.snapped;
            }
            setSnapGuide((prev) => ({ ...prev, rotSnapped: snapped }));
            onUpdateLayer?.(targetId, { rotation: finalDeg }, `gizmo:${targetId}:rot`);
        };
        const onUp = () => {
            setDragging(false);
            setDragKind('move');
            setSnapGuide({ guideU: null, guideV: null, rotSnapped: false });
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const onPointerDown = (e) => {
        if (e.button !== 0 || editingTitle) return;
        const el = overlayRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.width < 20 || rect.height < 20) return;

        const stageAspect = rect.width / rect.height;
        const isMask = Boolean(activeMask) && !isCameraMode;

        // Direct Click-to-Select on Canvas (topmost rendered layer hit at pointer)
        let targetLayer = selectedLayerObj;
        if (!isCameraMode && !isMask && layers.length > 0) {
            const localX = e.clientX - rect.left;
            const localY = e.clientY - rect.top;
            const hit = hitTestStageLayers(layers, localX, localY, rect.width, rect.height, {
                mediaAspects,
                isRenderedFn: isVisualLayerRendered,
            });
            if (hit) {
                targetLayer = hit;
                if (hit.id !== selectedLayerObj?.id) {
                    onSelectLayer?.(hit.id);
                }
            }
        }
        if (!isCameraMode && !isMask && !targetLayer) return;

        e.preventDefault();
        setDragging(true);
        setDragKind('move');

        const startX = e.clientX;
        const startY = e.clientY;
        const origX = isCameraMode
            ? Number(cameraObj?.x || 0)
            : isMask
                ? Number(activeMask.x || 0)
                : Number(targetLayer?.x || 0);
        const origY = isCameraMode
            ? Number(cameraObj?.y || 0)
            : isMask
                ? Number(activeMask.y || 0)
                : Number(targetLayer?.y || 0);
        const origLyricsPosY = Number(targetLayer?.posY ?? 0.78);
        const targetId = targetLayer?.id;
        const isLyrics = !isCameraMode && !isMask && targetLayer?.kind === 'lyrics';

        const onMove = (ev) => {
            const dDomU = (ev.clientX - startX) / rect.width;
            const dDomV = (ev.clientY - startY) / rect.height;

            if (isCameraMode) {
                let nx = Math.max(-1, Math.min(1, origX - dDomU * 2));
                let ny = Math.max(-1, Math.min(1, origY + dDomV * 2));
                let guideU = null;
                let guideV = null;
                if (!ev.shiftKey) {
                    if (Math.abs(nx) < 0.028) { nx = 0; guideU = 0.5; }
                    if (Math.abs(ny) < 0.028) { ny = 0; guideV = 0.5; }
                }
                setSnapGuide({ guideU, guideV, rotSnapped: false });
                onUpdateCamera?.((prev) => ({
                    ...(prev || {}),
                    enabled: true,
                    x: Number(nx.toFixed(3)),
                    y: Number(ny.toFixed(3)),
                }));
                return;
            }

            if (isMask) {
                let nx = Math.max(-1.5, Math.min(1.5, origX + dDomU * 2));
                let ny = Math.max(-1.5, Math.min(1.5, origY - dDomV * 2));
                let guideU = null;
                let guideV = null;
                if (!ev.shiftKey) {
                    if (Math.abs(nx) < 0.028) { nx = 0; guideU = 0.5; }
                    if (Math.abs(ny) < 0.028) { ny = 0; guideV = 0.5; }
                }
                setSnapGuide({ guideU, guideV, rotSnapped: false });
                onUpdateEffectMask?.(activeEffectObj.id, {
                    ...activeMask,
                    x: Number(nx.toFixed(3)),
                    y: Number(ny.toFixed(3)),
                });
                return;
            }

            if (isLyrics && Math.abs(dDomV) > Math.abs(dDomU) * 0.5 && (origX === 0 && origY === 0)) {
                // Dragging a default lyrics layer vertically updates `posY` directly (0.06..0.94) with center/thirds snap
                let nextPosY = Math.min(0.94, Math.max(0.06, origLyricsPosY + dDomV));
                let guideV = null;
                if (!ev.shiftKey) {
                    for (const snapV of [0.5, 1 / 3, 2 / 3, 0.78]) {
                        if (Math.abs(nextPosY - snapV) < 0.022) {
                            nextPosY = snapV;
                            guideV = snapV;
                            break;
                        }
                    }
                }
                setSnapGuide({ guideU: null, guideV, rotSnapped: false });
                onUpdateLayer?.(targetId, { posY: Number(nextPosY.toFixed(3)) }, `gizmo:${targetId}:posY`);
                return;
            }

            const rawX = Math.max(-2.5, Math.min(2.5, origX + dDomU * stageAspect));
            const rawY = Math.max(-2.5, Math.min(2.5, origY - dDomV));

            if (!ev.shiftKey) {
                const snapped = snapLayerPosition(rawX, rawY, stageAspect, { threshold: 0.024, enableThirds: true });
                setSnapGuide({ guideU: snapped.guideU, guideV: snapped.guideV, rotSnapped: false });
                onUpdateLayer?.(targetId, { x: snapped.x, y: snapped.y }, `gizmo:${targetId}:xy`);
            } else {
                setSnapGuide({ guideU: null, guideV: null, rotSnapped: false });
                onUpdateLayer?.(
                    targetId,
                    { x: Number(rawX.toFixed(4)), y: Number(rawY.toFixed(4)) },
                    `gizmo:${targetId}:xy`,
                );
            }
        };

        const onUp = () => {
            setDragging(false);
            setDragKind('move');
            setSnapGuide({ guideU: null, guideV: null, rotSnapped: false });
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
    };

    const onWheel = (e) => {
        if (!e.altKey) return;
        if (isCameraMode) {
            e.preventDefault();
            const curZoom = Number(cameraObj?.zoom ?? 1);
            const factor = e.deltaY < 0 ? 1.06 : 1 / 1.06;
            const nextZoom = Number(Math.max(0.35, Math.min(3.5, curZoom * factor)).toFixed(3));
            onUpdateCamera?.((prev) => ({ ...(prev || {}), enabled: true, zoom: nextZoom }));
            return;
        }
        if (!selectedLayerObj) return;
        e.preventDefault();
        const curScale = Number(selectedLayerObj.scale ?? 1);
        const factor = e.deltaY < 0 ? 1.06 : 1 / 1.06;
        const nextScale = Number(Math.max(0.08, Math.min(4, curScale * factor)).toFixed(3));
        onUpdateLayer?.(selectedLayerObj.id, { scale: nextScale }, `gizmo:${selectedLayerObj.id}:scale`);
    };

    const onDoubleClick = () => {
        if (isCameraMode) {
            onUpdateCamera?.((prev) => ({ ...(prev || {}), x: 0, y: 0, zoom: 1, roll: 0 }));
            return;
        }
        if (selectedLayerObj?.kind === 'solid' || (selectedLayerObj?.kind === 'generator' && selectedLayerObj?.generatorMode === 'kineticType')) {
            setEditingTitle(true);
        } else if (activeMask) {
            onUpdateEffectMask?.(activeEffectObj.id, { ...activeMask, x: 0, y: 0 });
        } else if (selectedLayerObj) {
            onUpdateLayer?.(selectedLayerObj.id, { x: 0, y: 0, scale: 1, rotation: 0 }, `gizmo:${selectedLayerObj.id}:reset`);
        }
    };

    const showLayerFrame = Boolean(!isCameraMode && !activeMask && selectedBounds && selectedLayerObj);

    return (
        <div
            ref={overlayRef}
            style={style}
            onPointerDown={onPointerDown}
            onWheel={onWheel}
            onDoubleClick={onDoubleClick}
            title={t('top.gizmoTitle')}
            className={`group fixed z-[14] select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        >
            {/* Magnetic Smart Guides (Center = Violet #bdabe8, Rule of Thirds = Cyan #38bdf8) */}
            {dragging && snapGuide.guideU !== null && (
                <span
                    style={{ left: `${snapGuide.guideU * 100}%` }}
                    className={`pointer-events-none absolute inset-y-0 w-px -translate-x-1/2 ${
                        Math.abs(snapGuide.guideU - 0.5) < 0.01
                            ? 'bg-(--k-accent) shadow-[0_0_8px_#bdabe8]'
                            : 'bg-sky-400/85 shadow-[0_0_6px_#38bdf8]'
                    }`}
                />
            )}
            {dragging && snapGuide.guideV !== null && (
                <span
                    style={{ top: `${snapGuide.guideV * 100}%` }}
                    className={`pointer-events-none absolute inset-x-0 h-px -translate-y-1/2 ${
                        Math.abs(snapGuide.guideV - 0.5) < 0.01
                            ? 'bg-(--k-accent) shadow-[0_0_8px_#bdabe8]'
                            : 'bg-sky-400/85 shadow-[0_0_6px_#38bdf8]'
                    }`}
                />
            )}

            {/* Oriented Transform Bounding Box + 4 Corner Scale Handles + Rotation Handle */}
            {showLayerFrame && (
                <div
                    style={{
                        left: `${selectedBounds.cxPx}px`,
                        top: `${selectedBounds.cyPx}px`,
                        width: `${selectedBounds.boxW}px`,
                        height: `${selectedBounds.boxH}px`,
                        transform: `translate(-50%, -50%) rotate(${selectedBounds.cssRotateDeg}deg)`,
                    }}
                    className={`pointer-events-none absolute transition-opacity duration-150 ${
                        dragging ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'
                    }`}
                >
                    {/* Main selection border */}
                    <div
                        style={{ borderColor: selectedLayerObj.color || '#bdabe8' }}
                        className="absolute inset-0 rounded-[2px] border border-solid shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                    />

                    {/* Rotation stem + circular top handle */}
                    <div className="absolute -top-6 left-1/2 flex -translate-x-1/2 flex-col items-center">
                        <button
                            type="button"
                            aria-label={tx('Tourner le calque', 'Rotate layer')}
                            title={tx('Glisser pour tourner (aimantation 45° · Maj = pas de 15°)', 'Drag to rotate (45° snap · Shift = 15° steps)')}
                            onPointerDown={startRotateHandleDrag}
                            className={`pointer-events-auto flex h-4 w-4 cursor-crosshair items-center justify-center rounded-full border text-[9px] font-bold shadow-md transition-transform hover:scale-125 ${
                                dragKind === 'rotate' && snapGuide.rotSnapped
                                    ? 'border-emerald-300 bg-emerald-400 text-(--k-surface)'
                                    : 'border-(--k-accent) bg-(--k-surface) text-(--k-accent-soft)'
                            }`}
                        >
                            ↻
                        </button>
                        <span
                            style={{ backgroundColor: selectedLayerObj.color || '#bdabe8' }}
                            className="h-2.5 w-px opacity-85"
                        />
                    </div>

                    {/* 4 Proportional Scale Corner Handles */}
                    {[
                        { key: 'nw', posCls: '-left-1.5 -top-1.5 cursor-nwse-resize' },
                        { key: 'ne', posCls: '-right-1.5 -top-1.5 cursor-nesw-resize' },
                        { key: 'se', posCls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
                        { key: 'sw', posCls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
                    ].map((h) => (
                        <span
                            key={h.key}
                            onPointerDown={startScaleHandleDrag}
                            title={tx('Glisser pour redimensionner proportionnellement', 'Drag to scale proportionally')}
                            style={{ borderColor: selectedLayerObj.color || '#bdabe8' }}
                            className={`pointer-events-auto absolute h-3 w-3 rounded-[2px] border-2 bg-white shadow-[0_1px_4px_rgba(0,0,0,0.65)] transition-transform hover:scale-125 ${h.posCls}`}
                        />
                    ))}
                </div>
            )}

            {/* Zone Mask subtle outline when an effect Zone Mask is open */}
            {activeMask && (
                <div
                    className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sky-400 bg-white/80 shadow-[0_0_8px_rgba(56,189,248,0.9)]"
                    style={{
                        left: `${(0.5 + Number(activeMask.x || 0) * 0.5) * 100}%`,
                        top: `${(0.5 - Number(activeMask.y || 0) * 0.5) * 100}%`,
                    }}
                />
            )}

            {/* Subtle status pill in bottom-left of stage on hover or drag */}
            <div
                className={`pointer-events-none absolute bottom-2 left-2 rounded-md border border-white/10 bg-black/70 px-2 py-0.5 font-mono text-[9.5px] text-white/80 backdrop-blur transition-opacity ${
                    dragging || isCameraMode ? 'opacity-100' : 'opacity-0 group-hover:opacity-90'
                }`}
            >
                {isCameraMode
                    ? tx(
                        `Caméra 2.5D · X:${Number(cameraObj?.x || 0).toFixed(2)} Y:${Number(cameraObj?.y || 0).toFixed(2)} Zoom:${Number(cameraObj?.zoom ?? 1).toFixed(2)}× (Alt+Molette)`,
                        `2.5D Camera · X:${Number(cameraObj?.x || 0).toFixed(2)} Y:${Number(cameraObj?.y || 0).toFixed(2)} Zoom:${Number(cameraObj?.zoom ?? 1).toFixed(2)}× (Alt+Wheel)`,
                    )
                    : activeMask
                        ? `◯ Mask (${Number(activeMask.x || 0).toFixed(2)}, ${Number(activeMask.y || 0).toFixed(2)})`
                        : `${selectedLayerObj?.name || 'Layer'} · X:${Number(selectedLayerObj?.x || 0).toFixed(2)} Y:${Number(selectedLayerObj?.y || 0).toFixed(2)} · ${Math.round(Number(selectedLayerObj?.scale ?? 1) * 100)}% · ${Math.round(Number(selectedLayerObj?.rotation || 0))}°`}
            </div>

            {/* Inline Title Text Editor on Double-Click for solid/title or kineticType layers */}
            {editingTitle && (selectedLayerObj?.kind === 'solid' || selectedLayerObj?.kind === 'generator') && (
                <div
                    className="pointer-events-auto absolute inset-x-6 top-1/2 z-30 mx-auto max-w-md -translate-y-1/2 rounded-xl border border-(--k-accent)/60 bg-(--k-surface)/95 p-3 shadow-2xl backdrop-blur-xl"
                    onPointerDown={(e) => e.stopPropagation()}
                >
                    <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-(--k-accent-soft)">
                        <span><StudioIcon glyph="🔤" className="mr-1" />{t('layers.titleText')}</span>
                        <button
                            type="button"
                            onClick={() => setEditingTitle(false)}
                            className="rounded px-1.5 py-0.5 text-white/60 hover:text-white"
                        >
                            ✓
                        </button>
                    </div>
                    <textarea
                        autoFocus
                        rows={2}
                        value={selectedLayerObj.text ?? selectedLayerObj.titleText ?? ''}
                        onChange={(e) => {
                            const text = e.target.value;
                            onUpdateLayer?.(
                                selectedLayerObj.id,
                                { text, name: text.trim() ? `Titre : ${text.trim().slice(0, 18)}` : 'Solide' },
                                `layer:${selectedLayerObj.id}:text`,
                            );
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
                                e.preventDefault();
                                setEditingTitle(false);
                            }
                        }}
                        placeholder={tx('Saisis ton titre…', 'Type your title overlay…')}
                        className="w-full resize-none rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-sm text-white outline-none focus:border-(--k-accent)"
                    />
                </div>
            )}
        </div>
    );
}
