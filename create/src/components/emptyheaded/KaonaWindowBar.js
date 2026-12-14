'use client';

import { useEffect, useState } from 'react';
import { useI18n } from './i18n';

// Exact 11x11 stroke glyphs from the unified Kaona Suite window controls
const WIN_GLYPHS = {
    min: <path d="M0.5 5.5h10" />,
    max: <rect x="0.5" y="0.5" width="10" height="10" />,
    restore: (
        <>
            <rect x="0.5" y="2.5" width="8" height="8" />
            <path d="M2.5 2.5v-2h8v8h-2" />
        </>
    ),
    close: (
        <>
            <path d="m0.5 0.5 10 10" />
            <path d="m10.5 0.5-10 10" />
        </>
    ),
};

function WinGlyph({ name }) {
    return (
        <svg viewBox="0 0 11 11" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="1" className="block">
            {WIN_GLYPHS[name]}
        </svg>
    );
}

/**
 * Ultra-clean Top-Right Kaona Window Bar (unified Kaona Player & Kaona Capture standard).
 * - Transparent top drag region so the frameless window can be dragged cleanly.
 * - Top-right capsule contains ONLY the 3 native window controls (Minimize, Maximize/Restore, Close).
 * - All utility actions (Settings, Bug Report, Language, Theme, Shortcuts) live in the Sidebar & Settings.
 */
export default function KaonaWindowBar({
    uiHidden = false,
}) {
    const { t } = useI18n();
    const [isDesktop, setIsDesktop] = useState(false);
    const [maximized, setMaximized] = useState(false);
    const [unfocused, setUnfocused] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);

    useEffect(() => {
        const api = typeof window !== 'undefined' ? window.kaonaCreateDesktop : null;
        if (!api?.isDesktop) return undefined;
        Promise.resolve().then(() => setIsDesktop(true));
        api.isWindowMaximized?.().then((m) => setMaximized(Boolean(m))).catch(() => {});
        const unsub = api.onWindowStateChange?.((st) => {
            if (typeof st?.maximized === 'boolean') setMaximized(st.maximized);
            if (typeof st?.focused === 'boolean') setUnfocused(!st.focused);
            if (typeof st?.fullscreen === 'boolean') setFullscreen(st.fullscreen);
        });

        const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
        document.addEventListener('fullscreenchange', onFs);
        return () => {
            if (typeof unsub === 'function') unsub();
            document.removeEventListener('fullscreenchange', onFs);
        };
    }, []);

    // Dans Kaona Frame (onglet Motion), la fenêtre appartient à Frame : pas de seconde barre.
    const embedded = typeof document !== 'undefined' && document.documentElement.getAttribute('data-kaona-embed') === 'frame';
    if (!isDesktop || fullscreen || embedded) return null;

    const api = typeof window !== 'undefined' ? window.kaonaCreateDesktop : null;
    const isMacDesktop = api?.platform === 'darwin';
    const btnBase = `relative w-[42px] h-[30px] p-0 border-0 bg-transparent grid place-items-center transition-colors duration-100 ${
        unfocused ? 'text-white/35' : 'text-white/65'
    } hover:bg-white/[0.08] hover:text-white active:bg-white/[0.14]`;

    return (
        <div
            dir="ltr"
            aria-label="Kaona Frame Window Controls"
            className={`pointer-events-none fixed left-0 right-0 top-0 z-[95] flex h-[30px] items-start justify-end select-none transition-opacity duration-200 ${
                uiHidden ? 'opacity-20 hover:opacity-100' : 'opacity-100'
            }`}
        >
            {/* Invisible drag strip at the very top edge so the frameless window can be dragged anywhere */}
            <div
                className={`pointer-events-auto fixed ${isMacDesktop ? 'left-[82px]' : 'left-0'} ${isMacDesktop ? 'right-0' : 'right-[132px]'} top-0 h-[14px]`}
                style={{ WebkitAppRegion: 'drag' }}
            />

            {/* Top-right native window controls ONLY (Windows / Linux; macOS uses native left Traffic Lights) */}
            {!isMacDesktop && (
                <div
                    className="pointer-events-auto flex items-center overflow-hidden rounded-bl-[12px] border-b border-l border-white/[0.09] bg-[#0b0c12]/72 backdrop-blur-md"
                    style={{ WebkitAppRegion: 'no-drag' }}
                >
                    <button
                        type="button"
                        onClick={() => api?.minimizeWindow?.()}
                        title={t('window.minimize')}
                        aria-label={t('window.minimize')}
                        className={btnBase}
                    >
                        <WinGlyph name="min" />
                    </button>
                    <button
                        type="button"
                        onClick={async () => {
                            const next = await api?.toggleMaximizeWindow?.();
                            if (typeof next === 'boolean') setMaximized(next);
                        }}
                        title={maximized ? t('window.restore') : t('window.maximize')}
                        aria-label={maximized ? t('window.restore') : t('window.maximize')}
                        className={btnBase}
                    >
                        <WinGlyph name={maximized ? 'restore' : 'max'} />
                    </button>
                    <button
                        type="button"
                        onClick={() => api?.closeWindow?.()}
                        title={t('window.close')}
                        aria-label={t('window.close')}
                        className={`${btnBase} hover:!bg-[#c42b1c] hover:!text-white active:!bg-[#c42b1c] active:!text-white`}
                    >
                        <WinGlyph name="close" />
                    </button>
                </div>
            )}
        </div>
    );
}
