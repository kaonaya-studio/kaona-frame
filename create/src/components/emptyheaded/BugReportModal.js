'use client';

import { useEffect, useState } from 'react';
import { useI18n } from './i18n';
import {
    BUG_REPORT_APP_VERSION,
    BUG_REPORT_CATEGORIES,
    mustReportFromFrame,
    submitBugReport,
    validateBugReportInput,
} from './bugReportApi';

export default function BugReportModal({
    open = false,
    onClose,
    kaonaSession = null,
    diagnostics = null,
}) {
    const { lang, t, tx } = useI18n();
    const [category, setCategory] = useState('bug');
    const [message, setMessage] = useState('');
    const [contact, setContact] = useState('');
    const [sending, setSending] = useState(false);
    const [sent, setSent] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [appVersion, setAppVersion] = useState(BUG_REPORT_APP_VERSION);

    useEffect(() => {
        if (!open) return;
        setSent(false);
        setErrorMsg('');
        if (!contact && kaonaSession?.user) {
            const defaultContact = kaonaSession.user.handle
                ? `@${kaonaSession.user.handle}`
                : (kaonaSession.user.email || '');
            if (defaultContact) setContact(defaultContact);
        }
        const api = typeof window !== 'undefined' ? window.kaonaCreateDesktop : null;
        api?.getAppVersion?.().then((info) => {
            if (info?.version) setAppVersion(info.version);
        }).catch(() => {});
    }, [open, kaonaSession, contact]);

    useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                onClose?.();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    if (mustReportFromFrame()) {
        return (
            <div
                role="dialog"
                aria-modal="true"
                aria-label={t('bug.title')}
                className="pointer-events-auto fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
                onPointerDown={(e) => {
                    if (e.target === e.currentTarget) onClose?.();
                }}
            >
                <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d0a18]/96 p-5 text-white shadow-2xl">
                    <h2 className="text-[14px] font-semibold text-white">{t('bug.title')}</h2>
                    <p className="mt-2 text-[12px] leading-relaxed text-white/75">{t('bug.useFrame')}</p>
                    <div className="mt-4 flex justify-end">
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg bg-(--k-accent) px-3.5 py-1.5 text-[11px] font-semibold text-(--k-surface)"
                        >
                            {t('settings.close')}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const validation = validateBugReportInput({ category, message, contact });

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!validation.ok || sending) return;
        setSending(true);
        setErrorMsg('');
        try {
            await submitBugReport({
                category,
                message,
                contact,
                locale: lang,
                version: appVersion,
                diagnostics: {
                    ...(diagnostics || {}),
                    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
                    viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
                    timestamp: new Date().toISOString(),
                },
            });
            setSent(true);
            setMessage('');
            setTimeout(() => {
                onClose?.();
            }, 1300);
        } catch (err) {
            setErrorMsg(err?.message || t('bug.error'));
        } finally {
            setSending(false);
        }
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={t('bug.title')}
            className="pointer-events-auto fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
            onPointerDown={(e) => {
                if (e.target === e.currentTarget) onClose?.();
            }}
        >
            <form
                onSubmit={handleSubmit}
                className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0d0a18]/96 p-5 text-white shadow-2xl"
                onPointerDown={(e) => e.stopPropagation()}
            >
                <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                        <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" className="text-(--k-accent)">
                                <rect x="4.5" y="5" width="7" height="8" rx="3.5" />
                                <path d="M6 5V3.8a2 2 0 0 1 4 0V5M2 7.5h2.5M11.5 7.5H14M2.5 11l2-1M13.5 11l-2-1M2.5 5l2 1M13.5 5l-2 1" />
                            </svg>
                            <span>{t('bug.title')}</span>
                        </h2>
                        <p className="mt-0.5 text-[11px] text-white/55">{t('bug.subtitle')}</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-white/10 px-2 py-1 text-[11px] text-white/60 hover:bg-white/10 hover:text-white"
                    >
                        ✕
                    </button>
                </div>

                <div className="space-y-3 text-[11.5px]">
                    <label className="block">
                        <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-white/60">
                            {t('bug.category')}
                        </span>
                        <select
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            className="w-full rounded-lg border border-white/15 bg-(--k-surface-2) px-2.5 py-1.5 text-[11.5px] text-white outline-none focus:border-(--k-accent)"
                        >
                            {BUG_REPORT_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                    {t(`bug.cat.${cat}`)}
                                </option>
                            ))}
                        </select>
                    </label>

                    <label className="block">
                        <div className="mb-1 flex items-center justify-between">
                            <span className="text-[10.5px] font-semibold uppercase tracking-wider text-white/60">
                                {t('bug.message')}
                            </span>
                            <span className={`font-mono text-[10px] ${message.trim().length >= 8 ? 'text-white/45' : 'text-amber-300/80'}`}>
                                {message.trim().length} / 2000
                            </span>
                        </div>
                        <textarea
                            rows={4}
                            maxLength={2000}
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                            placeholder={t('bug.messagePlaceholder')}
                            className="w-full resize-y rounded-lg border border-white/15 bg-(--k-surface-2) px-2.5 py-2 text-[11.5px] text-white placeholder:text-white/30 outline-none focus:border-(--k-accent)"
                            required
                        />
                    </label>

                    <label className="block">
                        <span className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-white/60">
                            {t('bug.contact')}
                        </span>
                        <input
                            type="text"
                            maxLength={160}
                            value={contact}
                            onChange={(e) => setContact(e.target.value)}
                            placeholder={t('bug.contactPlaceholder')}
                            className="w-full rounded-lg border border-white/15 bg-(--k-surface-2) px-2.5 py-1.5 text-[11.5px] text-white placeholder:text-white/30 outline-none focus:border-(--k-accent)"
                        />
                    </label>

                    {errorMsg && (
                        <p role="alert" className="rounded-lg border border-red-400/35 bg-red-500/15 px-2.5 py-1.5 text-[11px] text-red-200">
                            {errorMsg}
                        </p>
                    )}

                    {sent && (
                        <p role="status" className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] text-emerald-200">
                            ✓ {t('bug.sent')}
                        </p>
                    )}
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <span className="font-mono text-[10px] text-white/35">
                        Kaona Frame v{appVersion} · {lang.toUpperCase()}
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg border border-white/15 px-3 py-1.5 text-[11px] text-white/75 hover:bg-white/10 hover:text-white"
                        >
                            {t('play.cancel')}
                        </button>
                        <button
                            type="submit"
                            disabled={!validation.ok || sending || sent}
                            className="rounded-lg bg-(--k-accent) px-3.5 py-1.5 text-[11px] font-semibold text-(--k-surface) transition-opacity hover:opacity-95 disabled:opacity-40"
                        >
                            {sending
                                ? t('bug.sending')
                                : sent
                                    ? tx('Envoyé ✓', 'Sent ✓')
                                    : t('bug.send')}
                        </button>
                    </div>
                </div>
            </form>
        </div>
    );
}
