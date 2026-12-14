'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    approveKaonaDeviceCode,
    detectLocalPcKaonaSession,
    getKaonaSession,
    isDesktopApp,
    lookupKaonaDeviceCode,
    pollKaonaDeviceSignIn,
    refreshKaonaProfile,
    requestKaonaMagicLink,
    signInWithLocalPcKaonaSession,
    signOutKaona,
    startKaonaDeviceSignIn,
    subscribeKaonaSession,
    verifyKaonaMagicCode,
} from './kaonaAccount';
import { syncProjectsWithKaonaCloud } from './library';
import { SUPPORTED_LANGUAGES, useI18n } from './i18n';
import { IS_FRAME_EMBED, publicAsset } from './frameEmbed.js';
import { StudioIcon } from './StudioIcon.js';
import { PAIRING_LEN, backspaceOverDash, countPairingChars, formatPairingCode, pairingCaret } from './pairingCode.js';

export default function SettingsModal({
    open,
    onClose,
    onOpenBugReport = null,
    onOpenShortcuts = null,
    onSessionChange = null,
    onProjectsSynced = null,
    timelineOpen = true,
    onToggleTimeline = null,
    snapEnabled = true,
    onToggleSnap = null,
    bpmEnabled = false,
    onToggleBpm = null,
    bpm = 120,
    onChangeBpm = null,
}) {
    const { lang, pref, detectedMeta, bcp47, setLang, t, tx } = useI18n();
    const [session, setSession] = useState(() => getKaonaSession());
    const [localPcSession, setLocalPcSession] = useState(null);
    const [theme, setTheme] = useState(() => {
        try {
            const v = window.localStorage.getItem('kaona:theme');
            return v === 'oled' || v === 'warm' ? v : 'dark';
        } catch {
            return 'dark';
        }
    });
    const [launchAtStartup, setLaunchAtStartup] = useState(false);
    const [launchAtStartupBusy, setLaunchAtStartupBusy] = useState(false);
    const [safeGpu, setSafeGpu] = useState({ enabled: false, activeNow: false, supported: false });
    const [safeGpuBusy, setSafeGpuBusy] = useState(false);

    // Email magic-code sign-in state
    const [email, setEmail] = useState('');
    const [pendingEmail, setPendingEmail] = useState(null);
    const [code6, setCode6] = useState('');
    const [authBusy, setAuthBusy] = useState(false);
    const [authError, setAuthError] = useState('');
    const [authNotice, setAuthNotice] = useState('');

    // Device code sign-in state
    const [pairing, setPairing] = useState(null);
    const pairingRunRef = useRef(0);

    // Approve another device state
    const [approvingStep, setApprovingStep] = useState(null);
    const [approveCode, setApproveCode] = useState('');
    const [approveDeviceName, setApproveDeviceName] = useState('');
    const [approveBusy, setApproveBusy] = useState(false);
    const [approveError, setApproveError] = useState('');

    // Cloud project sync state
    const [syncBusy, setSyncBusy] = useState(false);
    const [syncStatus, setSyncStatus] = useState('');

    // App Updater state
    const [appVersion, setAppVersion] = useState('1.11.0');
    const [updateInfo, setUpdateInfo] = useState(null);
    const [updateBusy, setUpdateBusy] = useState(false);
    const [installingUpdate, setInstallingUpdate] = useState(false);
    const [updateProgress, setUpdateProgress] = useState(null);
    const [updateError, setUpdateError] = useState('');

    useEffect(() => {
        const unsub = subscribeKaonaSession((next) => {
            setSession(next);
            onSessionChange?.(next);
        });
        return unsub;
    }, [onSessionChange]);

    useEffect(() => {
        if (!open) {
            pairingRunRef.current += 1;
            setPairing(null);
            return undefined;
        }
        setAuthError('');
        setAuthNotice('');
        setSyncStatus('');
        setUpdateError('');
        refreshKaonaProfile().catch(() => {});
        const onKey = (e) => {
            if (e.key === 'Escape') onClose?.();
        };
        window.addEventListener('keydown', onKey);
        if (isDesktopApp()) {
            detectLocalPcKaonaSession().then((found) => setLocalPcSession(found));
            const api = window.kaonaCreateDesktop;
            api?.getAppVersion?.().then((v) => {
                if (v?.version) setAppVersion(v.version);
                else if (typeof v === 'string' && v) setAppVersion(v);
            }).catch(() => {});
            api?.getLaunchAtStartup?.().then((res) => {
                if (typeof res?.enabled === 'boolean') setLaunchAtStartup(res.enabled);
            }).catch(() => {});
            api?.getSafeGpuMode?.().then((res) => {
                if (typeof res?.enabled === 'boolean') {
                    setSafeGpu({ enabled: res.enabled, activeNow: Boolean(res.activeNow), supported: true });
                }
            }).catch(() => {});
            const unsubProgress = api?.onUpdateProgress?.((prog) => {
                setUpdateProgress(prog);
            });
            return () => {
                window.removeEventListener('keydown', onKey);
                if (typeof unsubProgress === 'function') unsubProgress();
            };
        }
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    const handleCheckUpdate = async () => {
        setUpdateBusy(true);
        setUpdateError('');
        try {
            const api = typeof window !== 'undefined' ? window.kaonaCreateDesktop : null;
            if (api?.checkUpdate) {
                const res = await api.checkUpdate();
                if (res?.currentVersion) setAppVersion(res.currentVersion);
                setUpdateInfo({
                    ...res,
                    checkedAt: new Date().toLocaleTimeString(bcp47, { hour: '2-digit', minute: '2-digit' }),
                });
            } else {
                const res = await fetch('/api/kaona/create-update', { cache: 'no-store' });
                const data = await res.json();
                setUpdateInfo({
                    available: false,
                    version: data.version || appVersion,
                    currentVersion: data.version || appVersion,
                    title: data.title || '',
                    notes: data.notes || [],
                    checkedAt: new Date().toLocaleTimeString(bcp47, { hour: '2-digit', minute: '2-digit' }),
                });
            }
        } catch (err) {
            setUpdateError(err.message || tx('Impossible de vérifier les mises à jour.', 'Unable to check for updates.'));
        } finally {
            setUpdateBusy(false);
        }
    };

    const handleInstallUpdate = async () => {
        const api = typeof window !== 'undefined' ? window.kaonaCreateDesktop : null;
        if (!api?.installUpdate) {
            window.location.reload();
            return;
        }
        setInstallingUpdate(true);
        setUpdateError('');
        setUpdateProgress({ percent: 10, stage: tx('Préparation de la mise à jour…', 'Preparing update…') });
        try {
            const res = await api.installUpdate();
            if (res && res.ok === false) {
                setUpdateError(res.error || tx('Échec de l’installation de la mise à jour.', 'Failed to install update.'));
                setInstallingUpdate(false);
            } else if (res?.openedExternal) {
                // The download page was opened in the browser: nothing restarts here.
                setInstallingUpdate(false);
                setUpdateProgress(null);
            }
        } catch (err) {
            setUpdateError(err.message || tx('Échec de l’installation de la mise à jour.', 'Failed to install update.'));
            setInstallingUpdate(false);
        }
    };

    const stopPairing = () => {
        pairingRunRef.current += 1;
        setPairing(null);
    };

    const handleStartPairing = async () => {
        const runId = ++pairingRunRef.current;
        setAuthError('');
        setAuthNotice('');
        setPairing({ code: '••••-••••', pollToken: '', expiresAt: 0, loading: true });
        try {
            const r = await startKaonaDeviceSignIn();
            if (runId !== pairingRunRef.current) return;
            setPairing({ code: r.code, pollToken: r.pollToken, expiresAt: r.expiresAt, loading: false });

            while (runId === pairingRunRef.current && Date.now() < r.expiresAt) {
                await new Promise((res) => setTimeout(res, (r.interval || 2) * 1000));
                if (runId !== pairingRunRef.current) return;
                try {
                    const signed = await pollKaonaDeviceSignIn(r.pollToken);
                    if (signed) {
                        setPairing(null);
                        setAuthNotice(
                            tx(
                                'Connecté à Kaona ID ({user}).',
                                'Signed in to Kaona ID ({user}).',
                                { user: signed.user?.handle || signed.user?.email || 'Kaona' },
                            ),
                        );
                        handleSyncNow();
                        return;
                    }
                } catch (err) {
                    if (err.status === 410) break;
                }
            }
            if (runId === pairingRunRef.current) {
                setPairing(null);
                setAuthError(tx('Le code de connexion a expiré. Réessaie.', 'Pairing code expired. Please try again.'));
            }
        } catch (err) {
            if (runId === pairingRunRef.current) {
                setPairing(null);
                setAuthError(err.message || tx('Impossible de générer un code d’appareil.', 'Unable to generate device code.'));
            }
        }
    };

    const handleRequestEmailCode = async (e) => {
        e.preventDefault();
        setAuthError('');
        setAuthNotice('');
        setAuthBusy(true);
        try {
            const r = await requestKaonaMagicLink(email);
            setPendingEmail(r);
            setCode6(r.devCode || '');
            setAuthNotice(
                tx('Un code à 6 chiffres a été envoyé à {email}.', 'A 6-digit code was sent to {email}.', { email: r.email }),
            );
        } catch (err) {
            setAuthError(err.message || tx('Impossible d’envoyer le code.', 'Unable to send code.'));
        } finally {
            setAuthBusy(false);
        }
    };

    const handleVerifyEmailCode = async (e) => {
        e.preventDefault();
        if (!pendingEmail) return;
        setAuthError('');
        setAuthNotice('');
        setAuthBusy(true);
        try {
            const signed = await verifyKaonaMagicCode({ email: pendingEmail.email, code: code6 });
            setPendingEmail(null);
            setCode6('');
            setAuthNotice(
                tx('Connecté en tant que {user}.', 'Signed in as {user}.', {
                    user: signed.user?.handle || signed.user?.email,
                }),
            );
            handleSyncNow();
        } catch (err) {
            setAuthError(err.message || tx('Code invalide ou expiré.', 'Invalid or expired code.'));
        } finally {
            setAuthBusy(false);
        }
    };

    const handleOneClickPcSignIn = async () => {
        setAuthError('');
        setAuthNotice('');
        setAuthBusy(true);
        try {
            const signed = await signInWithLocalPcKaonaSession();
            setAuthNotice(
                tx(
                    'Connecté avec la session Kaona de ce PC ({user}).',
                    'Signed in using this PC’s active Kaona session ({user}).',
                    { user: signed.user?.handle || signed.user?.email },
                ),
            );
            handleSyncNow();
        } catch (err) {
            setAuthError(err.message || tx('Impossible de récupérer la session Kaona locale.', 'Could not read local Kaona session.'));
        } finally {
            setAuthBusy(false);
        }
    };

    const handleSignOut = async () => {
        stopPairing();
        setAuthBusy(true);
        try {
            await signOutKaona();
            setAuthNotice(tx('Déconnecté de Kaona ID.', 'Signed out of Kaona ID.'));
        } finally {
            setAuthBusy(false);
        }
    };

    const approveCodeRef = useRef(null);
    const approveCaretRef = useRef(null);
    useLayoutEffect(() => {
        const inp = approveCodeRef.current;
        const pos = approveCaretRef.current;
        if (inp && pos != null) {
            approveCaretRef.current = null;
            try { inp.setSelectionRange(pos, pos); } catch { /* champ caché */ }
        }
    }, [approveCode]);
    const applyApproveCode = (raw, keep) => {
        const out = formatPairingCode(raw);
        approveCaretRef.current = pairingCaret(Math.min(keep, PAIRING_LEN), out);
        setApproveCode(out);
    };
    const onApproveCodeChange = (e) => {
        const v = e.target.value;
        const at = e.target.selectionStart == null ? v.length : e.target.selectionStart;
        applyApproveCode(v, countPairingChars(v.slice(0, at)));
    };
    // Retour arrière juste après le tiret : React ne passe pas les suppressions à onBeforeInput.
    const onApproveCodeKeyDown = (e) => {
        if (e.key !== 'Backspace') return;
        const r = backspaceOverDash(e.target.value, e.target.selectionStart, e.target.selectionEnd);
        if (!r) return;
        e.preventDefault();
        applyApproveCode(r.value, r.keep);
    };
    const handleLookupApprove = async (e) => {
        e.preventDefault();
        setApproveError('');
        setApproveBusy(true);
        try {
            const r = await lookupKaonaDeviceCode(approveCode);
            setApproveDeviceName(r.device || tx('Nouvel appareil Kaona', 'New Kaona device'));
            setApprovingStep('confirm');
        } catch (err) {
            setApproveError(err.message || tx('Code introuvable ou expiré.', 'Code not found or expired.'));
        } finally {
            setApproveBusy(false);
        }
    };

    const handleConfirmApprove = async () => {
        setApproveError('');
        setApproveBusy(true);
        try {
            await approveKaonaDeviceCode(approveCode);
            setApprovingStep(null);
            setApproveCode('');
            setAuthNotice(
                tx(
                    'L’appareil « {dev} » est maintenant connecté à ton compte Kaona.',
                    'Device "{dev}" is now signed in to your Kaona account.',
                    { dev: approveDeviceName },
                ),
            );
        } catch (err) {
            setApproveError(err.message || tx('Approbation impossible.', 'Could not approve device.'));
        } finally {
            setApproveBusy(false);
        }
    };

    const handleSyncNow = async () => {
        setSyncBusy(true);
        setSyncStatus('');
        try {
            const res = await syncProjectsWithKaonaCloud();
            setSyncStatus(
                res?.count !== undefined
                    ? tx(
                          'Synchronisé ({count} projet(s) disponibles sur Web /visuals & Kaona Frame)',
                          'Synced ({count} project(s) available on Web /visuals & Kaona Frame)',
                          { count: res.count },
                      )
                    : tx('Synchronisation terminée.', 'Sync complete.'),
            );
            onProjectsSynced?.(res);
        } catch (err) {
            setSyncStatus(err.message || tx('Synchronisation impossible pour le moment.', 'Cloud sync unavailable right now.'));
        } finally {
            setSyncBusy(false);
        }
    };

    const handleThemeChange = (nextTheme) => {
        setTheme(nextTheme);
        try {
            if (nextTheme === 'oled' || nextTheme === 'warm') {
                document.documentElement.setAttribute('data-theme', nextTheme);
                window.localStorage.setItem('kaona:theme', nextTheme);
            } else {
                document.documentElement.removeAttribute('data-theme');
                window.localStorage.setItem('kaona:theme', 'dark');
            }
        } catch {
            // Ignore storage errors
        }
    };

    const handleToggleSafeGpu = async (nextVal) => {
        const api = typeof window !== 'undefined' ? window.kaonaCreateDesktop : null;
        if (!api?.setSafeGpuMode || safeGpuBusy) return;
        setSafeGpuBusy(true);
        try {
            const res = await api.setSafeGpuMode(Boolean(nextVal));
            if (res?.ok) setSafeGpu((prev) => ({ ...prev, enabled: Boolean(res.enabled), activeNow: Boolean(res.activeNow) }));
        } finally {
            setSafeGpuBusy(false);
        }
    };

    const handleToggleLaunchAtStartup = async (nextVal) => {
        const api = typeof window !== 'undefined' ? window.kaonaCreateDesktop : null;
        if (!api?.setLaunchAtStartup || launchAtStartupBusy) return;
        setLaunchAtStartupBusy(true);
        try {
            const res = await api.setLaunchAtStartup(Boolean(nextVal));
            if (res?.ok) setLaunchAtStartup(Boolean(res.enabled));
        } finally {
            setLaunchAtStartupBusy(false);
        }
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
            onClick={onClose}
        >
            <div
                className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-neutral-950/96 text-neutral-100 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-6 py-4">
                    <div className="flex items-center gap-3">
                        <img
                            src={publicAsset('kaona-create-icon.png')}
                            alt="Kaona Frame"
                            className="brand__dot ring-1 ring-white/20"
                        />
                        <div>
                            <h2 className="flex items-baseline gap-2 text-white">
                                <span className="brand text-[17px]">
                                    <span className="brand__name">
                                        {IS_FRAME_EMBED ? <>Animate</> : <>Kaona <span className="brand__light">Create</span></>}
                                    </span>
                                </span>
                                <span className="text-xs font-medium text-neutral-400">· {t('settings.title')}</span>
                            </h2>
                            <p className="text-[11px] text-neutral-400">
                                {t('settings.subtitle')}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        {onOpenBugReport && (
                            <button
                                type="button"
                                onClick={onOpenBugReport}
                                title={t('window.reportBug')}
                                aria-label={t('window.reportBug')}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-neutral-300 transition-colors hover:border-(--k-accent)/45 hover:bg-white/10 hover:text-white"
                            >
                                <svg viewBox="0 0 11 11" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1" className="block opacity-80">
                                    <rect x="3" y="3.2" width="5" height="6.2" rx="2.5" />
                                    <path d="M4.2 3.2V2.4a1.3 1.3 0 0 1 2.6 0v0.8M0.8 5.4H3M8 5.4h2.2M1.2 8.4 3 7.5M9.8 8.4 8 7.5M1.2 2.8 3 3.7M9.8 2.8 8 3.7" />
                                </svg>
                                <span>{t('window.reportBug')}</span>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-neutral-200 hover:bg-white/10 hover:text-white"
                        >
                            {t('settings.close')}
                        </button>
                    </div>
                </div>

                <div className="max-h-[78vh] space-y-5 overflow-y-auto px-6 py-5">
                    {/* SECTION 0 : INTERFACE LANGUAGE (15 LANGUAGES + AUTO INSTALLER/OS DETECT) */}
                    <section className="rounded-xl border border-(--k-accent)/25 bg-(--k-accent)/[0.04] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-(--k-accent-soft)">
                                    <StudioIcon glyph="🌐" className="mr-1" />{t('settings.languageTitle')}
                                </h3>
                                <p className="mt-0.5 text-[11px] text-neutral-400">
                                    {t('settings.languageDesc')}
                                </p>
                            </div>
                            <span className="rounded-full border border-(--k-accent)/30 bg-(--k-accent)/15 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-(--k-accent-soft)">
                                {lang.toUpperCase()}
                            </span>
                        </div>

                        <button
                            type="button"
                            onClick={() => setLang('auto')}
                            className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                                pref === 'auto'
                                    ? 'border-(--k-accent)/60 bg-(--k-accent)/20 font-semibold text-white'
                                    : 'border-white/10 bg-black/40 text-neutral-300 hover:border-white/25 hover:text-white'
                            }`}
                        >
                            <span><StudioIcon glyph="✨" className="mr-1" />{t('settings.languageAuto', { detected: `${detectedMeta.flag} ${detectedMeta.nativeName}` })}</span>
                            {pref === 'auto' && <span className="text-(--k-accent-soft)">✓</span>}
                        </button>

                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                            {SUPPORTED_LANGUAGES.map((l) => {
                                const selected = pref === l.code;
                                return (
                                    <button
                                        key={l.code}
                                        type="button"
                                        onClick={() => setLang(l.code)}
                                        className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                                            selected
                                                ? 'border-(--k-accent)/70 bg-(--k-accent)/25 font-semibold text-white shadow-sm'
                                                : 'border-white/10 bg-white/[0.02] text-neutral-300 hover:border-white/25 hover:bg-white/[0.05] hover:text-white'
                                        }`}
                                    >
                                        <span className="flex min-w-0 items-center gap-2">
                                            <span className="text-sm leading-none">{l.flag}</span>
                                            <span className="truncate">{l.nativeName}</span>
                                        </span>
                                        <span className="ml-1 font-mono text-[9.5px] uppercase text-white/40">{l.code}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>

                    {/* SECTION 1 : KAONA ID */}
                    <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                        <div className="mb-3 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <span
                                    className={`h-2.5 w-2.5 rounded-full ${
                                        session?.token
                                            ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                                            : 'bg-neutral-500'
                                    }`}
                                />
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-200">
                                    {t('settings.tabAccount')}
                                </h3>
                            </div>
                            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] text-neutral-300">
                                {session?.token
                                    ? tx('Connecté & Synchronisé', 'Connected & Synced')
                                    : tx('Non connecté', 'Signed out')}
                            </span>
                        </div>

                        {session?.token ? (
                            <div className="space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] px-3.5 py-3">
                                    <div>
                                        <div className="text-sm font-medium text-white">
                                            @{session.user?.handle || session.user?.email || 'kaona'}
                                        </div>
                                        {session.user?.email && (
                                            <div className="text-xs text-neutral-300">{session.user.email}</div>
                                        )}
                                        <div className="mt-1 text-[11px] text-emerald-300/90">
                                            {tx(
                                                'Tes projets sont partagés automatiquement entre lucasmoreau.fr/visuals et Kaona Frame.',
                                                'Your projects sync seamlessly between lucasmoreau.fr/visuals and Kaona Frame Desktop.',
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            disabled={syncBusy}
                                            onClick={handleSyncNow}
                                            className="rounded-lg border border-emerald-400/40 bg-emerald-400/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-400/25 disabled:opacity-50"
                                        >
                                            {syncBusy ? tx('Synchronisation…', 'Syncing…') : t('lib.syncCloud')}
                                        </button>
                                        <button
                                            type="button"
                                            disabled={authBusy}
                                            onClick={handleSignOut}
                                            className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs text-neutral-300 hover:bg-red-500/20 hover:text-red-200"
                                        >
                                            {tx('Se déconnecter', 'Sign out')}
                                        </button>
                                    </div>
                                </div>

                                {syncStatus && (
                                    <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-neutral-200">
                                        {syncStatus}
                                    </div>
                                )}

                                <div className="border-t border-white/10 pt-3">
                                    {!approvingStep ? (
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs text-neutral-400">
                                                {tx(
                                                    'Connecter Kaona Frame sur un autre navigateur ou appareil ?',
                                                    'Want to pair Kaona Frame on another browser or device?',
                                                )}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setApprovingStep('input');
                                                    setApproveError('');
                                                }}
                                                className="rounded-lg border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/12"
                                            >
                                                {tx('Connecter un appareil (code 8 lettres)', 'Pair device (8-letter code)')}
                                            </button>
                                        </div>
                                    ) : approvingStep === 'input' ? (
                                        <form onSubmit={handleLookupApprove} className="space-y-2.5">
                                            <label className="block text-xs text-neutral-300">
                                                {tx('Code à 8 caractères affiché sur l’autre appareil :', '8-character code shown on the other device:')}
                                            </label>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="text"
                                                    value={approveCode}
                                                    onChange={onApproveCodeChange}
                                                    onKeyDown={onApproveCodeKeyDown}
                                                    ref={approveCodeRef}
                                                    maxLength={9}
                                                    autoCapitalize="characters"
                                                    autoComplete="one-time-code"
                                                    inputMode="text"
                                                    spellCheck={false}
                                                    placeholder="ABCD-EFGH"
                                                    required
                                                    className="w-44 rounded-lg border border-white/15 bg-black/60 px-3 py-1.5 font-mono text-sm uppercase tracking-widest text-white outline-none focus:border-white/40"
                                                />
                                                <button
                                                    type="submit"
                                                    disabled={approveBusy}
                                                    className="rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
                                                >
                                                    {tx('Vérifier', 'Verify')}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setApprovingStep(null)}
                                                    className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-neutral-400 hover:text-white"
                                                >
                                                    {t('play.cancel')}
                                                </button>
                                            </div>
                                            {approveError && <p className="text-xs text-red-400">{approveError}</p>}
                                        </form>
                                    ) : (
                                        <div className="space-y-2.5 rounded-lg border border-white/15 bg-white/[0.04] p-3">
                                            <p className="text-xs text-neutral-200">
                                                {tx('Connecter {dev} à ton compte Kaona ?', 'Connect {dev} to your Kaona account?', {
                                                    dev: approveDeviceName,
                                                })}
                                            </p>
                                            {approveError && <p className="text-xs text-red-400">{approveError}</p>}
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    disabled={approveBusy}
                                                    onClick={handleConfirmApprove}
                                                    className="rounded-lg bg-emerald-400 px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-emerald-300 disabled:opacity-50"
                                                >
                                                    {tx('Autoriser la connexion', 'Approve Sign-In')}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setApprovingStep(null)}
                                                    className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-neutral-400 hover:text-white"
                                                >
                                                    {t('play.cancel')}
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <p className="text-xs leading-relaxed text-neutral-300">
                                    {tx(
                                        'Connecte-toi avec ton Compte Kaona (le même que sur Kaona Player) pour ouvrir et synchroniser tes projets entre https://lucasmoreau.fr/visuals et l’application Kaona Frame.',
                                        'Sign in with your Kaona Account (shared with Kaona Player) to sync and open your projects across https://lucasmoreau.fr/visuals and the Kaona Frame desktop app.',
                                    )}
                                </p>

                                {localPcSession?.user && (
                                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-400/30 bg-sky-400/10 p-3">
                                        <div>
                                            <div className="text-xs font-semibold text-sky-200">
                                                {tx('Session Kaona détectée sur ce PC', 'Active Kaona session detected on this PC')} (@{localPcSession.user.handle || localPcSession.user.email})
                                            </div>
                                            <div className="text-[11px] text-sky-100/80">
                                                {tx(
                                                    'Reprends directement ta connexion active de Kaona Player en un clic.',
                                                    'Continue directly with your active Kaona Player session in one click.',
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            disabled={authBusy}
                                            onClick={handleOneClickPcSignIn}
                                            className="rounded-lg bg-sky-400 px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-sky-300 disabled:opacity-50"
                                        >
                                            {tx('Continuer en tant que @{u}', 'Continue as @{u}', {
                                                u: localPcSession.user.handle || 'kaona',
                                            })}
                                        </button>
                                    </div>
                                )}

                                {pendingEmail ? (
                                    <form onSubmit={handleVerifyEmailCode} className="space-y-3 rounded-lg border border-white/10 bg-black/40 p-3.5">
                                        <div className="text-xs text-neutral-300">
                                            {tx(
                                                'Entre le code à 6 chiffres envoyé à {email} :',
                                                'Enter the 6-digit code sent to {email}:',
                                                { email: pendingEmail.email },
                                            )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <input
                                                type="text"
                                                inputMode="numeric"
                                                maxLength={6}
                                                value={code6}
                                                onChange={(e) => setCode6(e.target.value.replace(/\D/g, ''))}
                                                placeholder="123456"
                                                required
                                                className="w-36 rounded-lg border border-white/20 bg-black/70 px-3 py-1.5 font-mono text-base tracking-[0.25em] text-white outline-none focus:border-white/50"
                                            />
                                            <button
                                                type="submit"
                                                disabled={authBusy}
                                                className="rounded-lg bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
                                            >
                                                {authBusy ? '…' : tx('Se connecter', 'Sign in')}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setPendingEmail(null);
                                                    setCode6('');
                                                }}
                                                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-neutral-400 hover:text-white"
                                            >
                                                {tx('Autre e-mail', 'Different email')}
                                            </button>
                                        </div>
                                    </form>
                                ) : (
                                    <form onSubmit={handleRequestEmailCode} className="space-y-2.5">
                                        <label className="block text-xs font-medium text-neutral-300">
                                            {tx('Adresse e-mail de ton compte Kaona', 'Your Kaona account email')}
                                        </label>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <input
                                                type="email"
                                                value={email}
                                                onChange={(e) => setEmail(e.target.value)}
                                                placeholder="name@domain.com"
                                                required
                                                className="min-w-[220px] flex-1 rounded-lg border border-white/15 bg-black/60 px-3 py-1.5 text-xs text-white outline-none focus:border-white/40"
                                            />
                                            <button
                                                type="submit"
                                                disabled={authBusy}
                                                className="rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
                                            >
                                                {authBusy ? '…' : tx('Recevoir un code', 'Send login code')}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={pairing ? stopPairing : handleStartPairing}
                                                className="rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs text-neutral-200 hover:bg-white/10"
                                            >
                                                {pairing
                                                    ? tx('Masquer le code', 'Hide device code')
                                                    : tx('Code appareil', 'Pair from another device')}
                                            </button>
                                        </div>
                                    </form>
                                )}

                                {pairing && (
                                    <div className="rounded-lg border border-amber-400/25 bg-amber-400/[0.06] p-3.5">
                                        <div className="text-xs text-amber-200">
                                            {tx(
                                                'Dans Kaona Player ou Kaona Frame déjà connecté, ouvre Réglages → Connecter un appareil et entre ce code :',
                                                'In an already signed-in Kaona app, open Settings → Pair device and enter this code:',
                                            )}
                                        </div>
                                        <div className="mt-2 flex items-center justify-between">
                                            <span className="rounded-lg border border-amber-300/30 bg-black/60 px-4 py-1.5 font-mono text-lg font-bold tracking-[0.2em] text-amber-200">
                                                {pairing.code}
                                            </span>
                                            <span className="text-[11px] text-neutral-400">
                                                {tx('En attente de validation…', 'Waiting for approval…')}
                                            </span>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {authNotice && (
                            <p className="mt-3 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-3 py-1.5 text-xs text-emerald-200">
                                {authNotice}
                            </p>
                        )}
                        {authError && (
                            <p className="mt-3 rounded-lg border border-red-400/25 bg-red-400/10 px-3 py-1.5 text-xs text-red-300">
                                {authError}
                            </p>
                        )}
                    </section>

                    {/* SECTION 2 : TIMELINE & AUDIO PREFERENCES */}
                    {onToggleTimeline && (
                        <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-200">
                                {t('settings.timelineGrid')}
                            </h3>
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-neutral-300">
                                    {tx('Afficher la Timeline (Calques, Effets & Pistes Audio)', 'Show the Timeline (Layers, FX & Audio Tracks)')}
                                </span>
                                <button
                                    type="button"
                                    onClick={onToggleTimeline}
                                    className={`rounded-lg border px-3 py-1 font-medium ${
                                        timelineOpen
                                            ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-200'
                                            : 'border-white/15 bg-white/[0.04] text-neutral-300'
                                    }`}
                                >
                                    {timelineOpen ? tx('Ouverte (T)', 'Open (T)') : tx('Fermée (T)', 'Closed (T)')}
                                </button>
                            </div>
                            {onToggleSnap && (
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-neutral-300">{t('settings.snapDesc')}</span>
                                    <button
                                        type="button"
                                        onClick={onToggleSnap}
                                        className={`rounded-lg border px-3 py-1 font-medium ${
                                            snapEnabled
                                                ? 'border-sky-400/40 bg-sky-400/15 text-sky-200'
                                                : 'border-white/15 bg-white/[0.04] text-neutral-300'
                                        }`}
                                    >
                                        {snapEnabled ? tx('Activé', 'Enabled') : tx('Désactivé', 'Disabled')}
                                    </button>
                                </div>
                            )}
                            {onToggleBpm && (
                                <div className="flex items-center justify-between gap-3 text-xs">
                                    <span className="text-neutral-300">{t('tl.bpmGrid')}</span>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={onToggleBpm}
                                            className={`rounded-lg border px-3 py-1 font-medium ${
                                                bpmEnabled
                                                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                                                    : 'border-white/15 bg-white/[0.04] text-neutral-300'
                                            }`}
                                        >
                                            {bpmEnabled ? tx('Active', 'On') : tx('Masquée', 'Off')}
                                        </button>
                                        {bpmEnabled && onChangeBpm && (
                                            <input
                                                type="number"
                                                min={40}
                                                max={260}
                                                value={bpm}
                                                onChange={(e) => onChangeBpm(Math.max(40, Math.min(260, Number(e.target.value) || 120)))}
                                                className="w-16 rounded-lg border border-white/15 bg-black/60 px-2 py-1 text-center font-mono text-xs text-white"
                                            />
                                        )}
                                    </div>
                                </div>
                            )}
                        </section>
                    )}

                    {/* SECTION 0b : APPARENCE, SYSTÈME & RACCOURCIS */}
                    <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-(--k-accent)">
                            {tx('Apparence, Système & Raccourcis', 'Appearance, System & Shortcuts')}
                        </h3>

                        {/* Theme selector */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-neutral-300">{tx('Thème de l’interface', 'Interface Theme')}</span>
                            <div className="flex items-center gap-1.5">
                                {[
                                    { id: 'dark', label: tx('Kaona Sombre', 'Kaona Dark') },
                                    { id: 'oled', label: tx('OLED Noir Pur', 'OLED Pure Black') },
                                    { id: 'warm', label: tx('Studio Chaud', 'Warm Studio') },
                                ].map((opt) => (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => handleThemeChange(opt.id)}
                                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                            theme === opt.id
                                                ? 'border-(--k-accent)/60 bg-(--k-accent)/20 text-white'
                                                : 'border-white/10 bg-black/40 text-neutral-300 hover:border-white/25 hover:text-white'
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Launch at Startup (Desktop only) */}
                        {isDesktopApp() && (
                            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs">
                                <div>
                                    <div className="font-medium text-neutral-200">
                                        {tx('Lancer au démarrage', 'Launch at startup')}
                                    </div>
                                    <div className="text-[10.5px] text-neutral-400">
                                        {tx(
                                            'Ouvre automatiquement Kaona Frame à l’ouverture de ta session système.',
                                            'Automatically start Kaona Frame when you sign in to your computer.',
                                        )}
                                    </div>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={launchAtStartup}
                                    disabled={launchAtStartupBusy}
                                    onChange={(e) => handleToggleLaunchAtStartup(e.target.checked)}
                                    className="h-4 w-4 cursor-pointer accent-(--k-accent)"
                                />
                            </label>
                        )}

                        {/* Safe GPU mode (Desktop only, F6) */}
                        {isDesktopApp() && safeGpu.supported && (
                            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs">
                                <div>
                                    <div className="font-medium text-neutral-200">
                                        {tx('Mode GPU prudent', 'Safe GPU mode')}
                                    </div>
                                    <div className="text-[10.5px] text-neutral-400">
                                        {tx(
                                            'Respecte la liste noire GPU de Chromium. À activer si l’app plante ou affiche des artefacts ; le rendu peut être plus lent.',
                                            'Respects Chromium’s GPU blocklist. Turn on if the app crashes or shows glitches; rendering may be slower.',
                                        )}
                                    </div>
                                    {safeGpu.enabled !== safeGpu.activeNow && (
                                        <div className="mt-0.5 text-[10.5px] text-(--k-accent)">
                                            {tx('Pris en compte au prochain démarrage.', 'Takes effect on next launch.')}
                                        </div>
                                    )}
                                </div>
                                <input
                                    type="checkbox"
                                    checked={safeGpu.enabled}
                                    disabled={safeGpuBusy}
                                    onChange={(e) => handleToggleSafeGpu(e.target.checked)}
                                    className="h-4 w-4 cursor-pointer accent-(--k-accent)"
                                />
                            </label>
                        )}

                        {/* Keyboard Shortcuts */}
                        {onOpenShortcuts && (
                            <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="text-neutral-300">{t('shortcuts.title')}</span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        onClose?.();
                                        onOpenShortcuts();
                                    }}
                                    className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1 font-medium text-neutral-200 hover:border-(--k-accent)/50 hover:bg-white/10 hover:text-white"
                                >
                                    ⌨ {tx('Voir les raccourcis (?)', 'View Shortcuts (?)')}
                                </button>
                            </div>
                        )}
                    </section>

                    {/* SECTION 3 : SOFTWARE UPDATES */}
                    <section className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <div className="flex items-center gap-2">
                                    <h3 className="text-xs font-semibold uppercase tracking-wider text-(--k-accent)">
                                        {t('settings.updatesTitle')} — Kaona Frame
                                    </h3>
                                    <span className="rounded-full border border-white/15 bg-white/[0.05] px-2 py-0.5 font-mono text-[10.5px] text-neutral-300">
                                        v{appVersion}
                                    </span>
                                </div>
                                <p className="mt-0.5 text-[11.5px] text-neutral-400">
                                    {updateInfo?.available
                                        ? t('window.updateAvailable', { version: updateInfo.version })
                                        : updateInfo?.checkedAt
                                            ? `${t('settings.upToDate')} (${updateInfo.checkedAt}).`
                                            : tx(
                                                  'Recherche et installe les dernières nouveautés de Kaona Frame en 1 clic.',
                                                  'Check and install the latest Kaona Frame release in 1 click.',
                                              )}
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={handleCheckUpdate}
                                    disabled={updateBusy || installingUpdate}
                                    className="rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-50"
                                >
                                    {updateBusy ? t('settings.checking') : t('settings.checkUpdates')}
                                </button>
                                {(updateInfo?.available || (isDesktopApp() && updateInfo?.checkedAt)) && (
                                    <button
                                        type="button"
                                        onClick={handleInstallUpdate}
                                        disabled={installingUpdate}
                                        className="rounded-lg bg-(--k-accent) px-3.5 py-1.5 text-xs font-semibold text-(--k-surface) hover:bg-white disabled:opacity-50"
                                    >
                                        {installingUpdate
                                            ? (updateProgress?.stage || t('window.installRestart'))
                                            : updateInfo?.available
                                                ? `${t('window.installRestart')} (v${updateInfo.version})`
                                                : t('window.installRestart')}
                                    </button>
                                )}
                            </div>
                        </div>

                        {installingUpdate && (
                            <div className="space-y-1.5 pt-1">
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                    <div
                                        className="h-full rounded-full bg-(--k-accent) transition-all duration-200"
                                        style={{ width: `${Math.max(10, Math.min(100, updateProgress?.percent || 35))}%` }}
                                    />
                                </div>
                                <p className="text-[11px] text-neutral-300">
                                    {updateProgress?.stage || t('window.installRestart')}
                                </p>
                            </div>
                        )}

                        {Array.isArray(updateInfo?.notes) && updateInfo.notes.length > 0 && (
                            <div className="rounded-lg border border-white/10 bg-black/30 p-3 text-[11.5px] text-neutral-300">
                                <div className="mb-1 font-semibold text-white">
                                    {updateInfo.title || `Kaona Frame v${updateInfo.version}`}
                                </div>
                                <ul className="list-disc space-y-1 pl-4 text-neutral-400">
                                    {updateInfo.notes.map((n, idx) => (
                                        <li key={idx}>{n}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {updateError && (
                            <p className="rounded-lg border border-red-400/25 bg-red-400/10 px-3 py-1.5 text-xs text-red-300">
                                {updateError}
                            </p>
                        )}
                    </section>
                </div>
            </div>
        </div>
    );
}
