'use client';

/* eslint-disable @next/next/no-html-link-for-pages -- the studio and its
   library are entered and left by full page loads on web so WebGL2 contexts,
   decoders, and live broadcasts release cleanly. */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    deleteProject, duplicateProject, listProjects, listVersions, projectLink, readDrafts, removeDraft, renameProject,
    restoreVersion, thumbUrl, versionThumbUrl,
} from './library';
import SettingsModal from './SettingsModal';
import BugReportModal from './BugReportModal';
import KaonaWindowBar from './KaonaWindowBar';
import { getKaonaSession, initKaonaSession } from './kaonaAccount';
import { useI18n } from './i18n';
import { IS_FRAME_EMBED, publicAsset } from './frameEmbed.js';

const btn = 'rounded-md border border-white/15 px-2 py-1 text-[11px] text-white/80 hover:border-(--k-accent)/60 hover:text-white disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent)';

const loopLabel = (s) => (s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);

function Versions({ p, onClose, onRestored, when, t, tx }) {
    const [list, setList] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(null);
    const [note, setNote] = useState('');

    const load = useCallback(async () => {
        try {
            setList(await listVersions(p.id));
        } catch (err) {
            setError(err.status === 401 ? tx('Connexion requise.', 'Sign-in required.') : err.message);
            setList((l) => l || []);
        }
    }, [p.id, tx]);

    useEffect(() => {
        load();
    }, [load]);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const restore = async (v) => {
        const msg = tx(
            'Remettre « {name} » dans son état du {date} ? L’état actuel est gardé dans les versions.',
            'Restore "{name}" to its state from {date}? Your current state will also be preserved in history.',
            { name: p.name, date: when(v.savedAt) },
        );
        if (!window.confirm(msg)) return;
        setBusy(v.id);
        setError('');
        setNote('');
        try {
            await restoreVersion(p.id, v.id);
            setNote(
                tx(
                    '« {name} » est revenu à son état du {date}.',
                    '"{name}" was restored to its state from {date}.',
                    { name: p.name, date: when(v.savedAt) },
                ),
            );
            await Promise.all([onRestored(), load()]);
        } catch (err) {
            setError(err.status === 401 ? tx('Connexion requise.', 'Sign-in required.') : err.message);
        } finally {
            setBusy(null);
        }
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={`${t('lib.versions')} — ${p.name}`}
            className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/70 p-4"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
        >
            <div className="mt-10 w-full max-w-xl rounded-xl border border-white/10 bg-(--k-surface) p-4 shadow-2xl">
                <header className="flex items-start gap-3">
                    <div className="mr-auto min-w-0">
                        <h2 className="text-[14px] font-semibold">{t('lib.versions')}</h2>
                        <p className="truncate text-[11.5px] text-white/50">{p.name}</p>
                    </div>
                    <button type="button" className={btn} onClick={onClose} autoFocus>{t('window.close')}</button>
                </header>
                <p className="mt-3 text-[11.5px] text-white/55">
                    {tx(
                        'L’état du projet avant chaque séance de modifications, et toutes les demi-heures pendant une longue séance (les 60 dernières).',
                        'Automatic snapshots saved before each editing session and every 30 minutes during long sessions (up to 60 versions).',
                    )}
                </p>
                {note && <p role="status" className="mt-3 text-[12px] text-emerald-300/90">{note}</p>}
                {error && <p role="alert" className="mt-3 text-[12px] text-amber-300">{error}</p>}
                {list === null ? (
                    <p className="mt-4 text-[12px] text-white/45">…</p>
                ) : list.length === 0 ? (
                    <p className="mt-4 text-[12px] text-white/45">
                        {tx(
                            'Pas encore de version gardée : la première le sera à la prochaine modification.',
                            'No snapshot saved yet: the first one will be created on your next edit.',
                        )}
                    </p>
                ) : (
                    <ul className="mt-3 divide-y divide-white/5">
                        {list.map((v) => (
                            <li key={v.id} className="flex items-center gap-3 py-2">
                                {v.thumb ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={versionThumbUrl(p.id, v.id)} alt="" className="aspect-video w-28 shrink-0 rounded bg-black object-cover" loading="lazy" />
                                ) : (
                                    <span className="aspect-video w-28 shrink-0 rounded bg-white/5" />
                                )}
                                <div className="min-w-0 flex-1">
                                    <p className="text-[12px] text-white/85">{when(v.savedAt)}</p>
                                    <p className="text-[11px] text-white/45">
                                        {tx('{l} calque(s) · {e} effet(s)', '{l} layer(s) · {e} active FX', { l: v.layers, e: v.effects })}
                                    </p>
                                </div>
                                <button type="button" className={btn} disabled={!!busy} onClick={() => restore(v)}>
                                    {busy === v.id ? '…' : tx('Restaurer', 'Restore')}
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}

function Card({ p, onRename, onDuplicate, onDelete, onVersions, busy, when, t, tx }) {
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState(p.name);
    const [copied, setCopied] = useState(false);
    const open = `/visuals?projet=${encodeURIComponent(p.id)}`;
    const commit = () => {
        setEditing(false);
        const n = name.trim();
        if (n && n !== p.name) onRename(p, n);
        else setName(p.name);
    };
    return (
        <li className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-white/[0.03] transition-colors hover:border-white/20">
            <a href={open} className="relative block aspect-video bg-black" aria-label={`${t('lib.open')} ${p.name}`}>
                {p.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbUrl(p.id, p.thumb)} alt="" className="absolute inset-0 h-full w-full object-contain" loading="lazy" />
                ) : (
                    <span className="flex h-full items-center justify-center text-[11px] text-white/30">
                        {tx('Pas encore d’aperçu', 'No preview yet')}
                    </span>
                )}
            </a>
            <div className="flex flex-1 flex-col gap-1 p-3">
                {editing ? (
                    <input
                        autoFocus
                        value={name}
                        maxLength={120}
                        onChange={(e) => setName(e.target.value)}
                        onBlur={commit}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') commit();
                            if (e.key === 'Escape') {
                                setName(p.name);
                                setEditing(false);
                            }
                        }}
                        className="rounded-md border border-white/20 bg-black/40 px-2 py-1 text-[13px] text-white"
                        aria-label={tx('Nom du projet', 'Project name')}
                    />
                ) : (
                    <button
                        type="button"
                        className="truncate text-left text-[13px] font-semibold text-white hover:text-(--k-accent-soft)"
                        onClick={() => { setName(p.name); setEditing(true); }}
                        title={tx('Renommer', 'Rename')}
                    >
                        {p.name}
                    </button>
                )}
                <p className="text-[11px] text-white/45">{when(p.updatedAt)}</p>
                <p className="text-[11px] text-white/45">
                    {tx('{l} calque(s) · {e} FX · {loop}', '{l} layer(s) · {e} FX · {loop}', {
                        l: p.layers,
                        e: p.effects,
                        loop: loopLabel(p.loop),
                    })}
                </p>
                <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
                    <a href={open} className="rounded-md bg-(--k-accent) px-2.5 py-1 text-[11px] font-bold text-(--k-surface-2) hover:bg-white">
                        {t('lib.open')}
                    </a>
                    <button
                        type="button"
                        className={btn}
                        onClick={() => {
                            navigator.clipboard?.writeText(projectLink(p.id)).then(() => {
                                setCopied(true);
                                setTimeout(() => setCopied(false), 1500);
                            }).catch(() => {});
                        }}
                    >
                        {copied ? tx('Copié ✓', 'Copied ✓') : tx('Lien', 'Copy link')}
                    </button>
                    <button type="button" className={btn} disabled={busy} onClick={() => onVersions(p)}>
                        {t('lib.versions')}
                    </button>
                    <button type="button" className={btn} disabled={busy} onClick={() => onDuplicate(p)}>
                        {t('lib.duplicate')}
                    </button>
                    <button type="button" className={`${btn} hover:border-red-400/60 hover:text-red-200`} disabled={busy} onClick={() => onDelete(p)}>
                        {t('lib.delete')}
                    </button>
                </div>
            </div>
        </li>
    );
}

export default function ProjectLibrary() {
    const { bcp47, t, tx } = useI18n();
    const [projects, setProjects] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [query, setQuery] = useState('');
    const [drafts, setDrafts] = useState([]);
    const [versionsOf, setVersionsOf] = useState(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [bugReportOpen, setBugReportOpen] = useState(false);
    const [kaonaSession, setKaonaSession] = useState(() => getKaonaSession());

    const dateFmt = useMemo(
        () => new Intl.DateTimeFormat(bcp47, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
        [bcp47],
    );
    const when = useCallback((iso) => {
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? '' : dateFmt.format(d);
    }, [dateFmt]);

    const load = useCallback(async () => {
        setError('');
        try {
            setProjects(await listProjects());
        } catch (err) {
            setError(err.status === 401 ? 'login' : err.message);
            setProjects((list) => list || []);
        }
    }, []);

    useEffect(() => {
        initKaonaSession().then((s) => {
            if (s) setKaonaSession(s);
            load();
        });
        setDrafts(readDrafts());
    }, [load]);

    useEffect(() => {
        let timer = 0;
        const again = () => {
            load();
            setDrafts(readDrafts());
            clearTimeout(timer);
            timer = setTimeout(load, 2500);
        };
        const onShow = (e) => {
            if (e.persisted) again();
        };
        const onVisibility = () => {
            if (document.visibilityState === 'visible') again();
        };
        window.addEventListener('pageshow', onShow);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('pageshow', onShow);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [load]);

    const closeVersions = useCallback(() => setVersionsOf(null), []);

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (projects || []).filter((p) => !q || p.name.toLowerCase().includes(q));
    }, [projects, query]);

    const act = async (fn) => {
        setBusy(true);
        try {
            await fn();
            await load();
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className="fixed inset-0 z-[60] overflow-y-auto bg-[var(--k-bg)] text-white">
            <KaonaWindowBar />
            <div className="mx-auto max-w-6xl px-4 pb-6 pt-10 sm:px-6">
                <header className="flex flex-wrap items-center gap-3">
                    <div className="mr-auto flex items-center gap-3">
                        <div className="brand">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={publicAsset('kaona-create-icon.png')}
                                alt="Kaona Frame"
                                className="brand__dot"
                            />
                            <span className="brand__name">
                                {IS_FRAME_EMBED ? <>Animate</> : <>Kaona <span className="brand__light">Create</span></>}
                            </span>
                        </div>
                        <span className="hidden text-white/25 sm:inline">|</span>
                        <div className="hidden sm:block">
                            <h1 className="text-[14px] font-semibold tracking-wide text-white/90">{t('lib.title')}</h1>
                            <p className="text-[11px] text-white/45">
                                {tx(
                                    'Chaque projet s’ouvre sur le Web /visuals comme sur Bureau',
                                    'Open and sync your projects across Web /visuals & Desktop',
                                )}
                            </p>
                        </div>
                    </div>
                    <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={tx('Chercher un projet…', 'Search projects…')}
                        className="w-48 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-[12px] text-white placeholder:text-white/30"
                        aria-label={tx('Chercher un projet', 'Search projects')}
                    />
                    <a href="/visuals" className={btn}>{tx('Retour au studio', 'Back to Studio')}</a>
                    <button
                        type="button"
                        onClick={() => setSettingsOpen(true)}
                        className={`${btn} inline-flex items-center gap-1.5`}
                        aria-label={t('top.settings')}
                    >
                        <svg viewBox="0 0 11 11" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1" className="block opacity-80">
                            <circle cx="5.5" cy="5.5" r="1.7" />
                            <circle cx="5.5" cy="5.5" r="3.5" />
                            <path d="M5.5 0.3v1.7M5.5 9v1.7M0.3 5.5H2M9 5.5h1.7M1.8 1.8l1.2 1.2M8 8l1.2 1.2M1.8 9.2 3 8M8 3l1.2-1.2" />
                        </svg>
                        <span>{t('top.settings')}</span>
                    </button>
                    <a href="/visuals?nouveau=1" className="rounded-md bg-(--k-accent) px-3 py-1 text-[11px] font-bold text-(--k-surface-2) hover:bg-white">
                        {t('lib.newProject')}
                    </a>
                </header>

                {error === 'login' && (
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-[12px] text-amber-200">
                        <span>
                            {tx(
                                'Connecte-toi avec ton Compte Kaona pour retrouver et synchroniser tous tes projets entre lucasmoreau.fr/visuals et Kaona Frame.',
                                'Sign in with your Kaona Account to access and sync your projects between lucasmoreau.fr/visuals and Kaona Frame.',
                            )}
                        </span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setSettingsOpen(true)}
                                className="rounded-md bg-(--k-accent) px-3 py-1.5 text-[11px] font-bold text-(--k-surface-2) hover:bg-white"
                            >
                                {tx('Se connecter avec Kaona ID', 'Sign in with Kaona ID')}
                            </button>
                            <button type="button" className="underline" onClick={load}>{tx('Réessayer', 'Retry')}</button>
                        </div>
                    </div>
                )}
                {error && error !== 'login' && <p role="alert" className="mt-6 text-[12px] text-amber-300">{error}</p>}

                {drafts.length > 0 && (
                    <section className="mt-6">
                        <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-(--k-accent)">
                            {tx('Brouillons non enregistrés (cet appareil)', 'Unsaved Local Drafts')}
                        </h2>
                        <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {drafts.map((d) => (
                                <li key={d.at} className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2">
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-[12px] text-white/85">{d.name || t('top.untitled')}</p>
                                        <p className="text-[10.5px] text-white/40">
                                            {when(d.at)} · {d.project.layers?.length || 0} {tx('calque(s)', 'layer(s)')}
                                        </p>
                                    </div>
                                    <a href={`/visuals?brouillon=${encodeURIComponent(d.at)}`} className={btn}>
                                        {tx('Reprendre', 'Resume')}
                                    </a>
                                    <button
                                        type="button"
                                        className={`${btn} hover:text-red-200`}
                                        onClick={() => {
                                            if (!window.confirm(tx('Effacer ce brouillon ?', 'Discard this draft?'))) return;
                                            removeDraft(d.at);
                                            setDrafts(readDrafts());
                                        }}
                                        aria-label={t('lib.delete')}
                                    >
                                        ✕
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                <section className="mt-6">
                    {projects === null ? (
                        <p className="text-[12px] text-white/45">…</p>
                    ) : shown.length === 0 && !error ? (
                        <p className="text-[12px] text-white/45">
                            {query ? tx('Aucun projet ne correspond à cette recherche.', 'No project matches your search.') : t('lib.empty')}
                        </p>
                    ) : (
                        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                            {shown.map((p) => (
                                <Card
                                    key={p.id}
                                    p={p}
                                    busy={busy}
                                    when={when}
                                    t={t}
                                    tx={tx}
                                    onRename={(proj, name) => act(() => renameProject(proj.id, name))}
                                    onVersions={setVersionsOf}
                                    onDuplicate={(proj) => act(() => duplicateProject(proj.id))}
                                    onDelete={(proj) => {
                                        if (!window.confirm(tx('Supprimer « {name} » de la bibliothèque ?', 'Move "{name}" to trash?', { name: proj.name }))) return;
                                        act(() => deleteProject(proj.id));
                                    }}
                                />
                            ))}
                        </ul>
                    )}
                </section>
            </div>
            {versionsOf && <Versions p={versionsOf} onClose={closeVersions} onRestored={load} when={when} t={t} tx={tx} />}
            <SettingsModal
                open={settingsOpen}
                onClose={() => setSettingsOpen(false)}
                onOpenBugReport={() => setBugReportOpen(true)}
                onSessionChange={(s) => {
                    setKaonaSession(s);
                    if (s?.token) load();
                }}
                onProjectsSynced={() => load()}
            />
            <BugReportModal
                open={bugReportOpen}
                onClose={() => setBugReportOpen(false)}
                diagnostics={{ view: 'library', projectsCount: Array.isArray(projects) ? projects.length : 0 }}
            />
        </main>
    );
}
