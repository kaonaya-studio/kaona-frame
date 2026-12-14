// Galerie de modèles de l'onglet Motion : s'ouvre à chaque arrivée sur l'onglet Animate de Frame
// (ou par le bouton « Modèles »), et pose les calques et effets du modèle choisi dans le projet
// (annulable). Sur un projet déjà rempli, c'est un sélecteur : on le referme pour continuer.
//
// Fenêtre en verre (flou d'arrière-plan, voile sombre assez dense pour rester lisible) ; tous
// les modèles sont des cartes de même taille (le Liquid Show 70s vient en premier).
//
// Les vignettes sont de vrais rendus du moteur du studio : un seul contexte WebGL, hors écran,
// rend les modèles l'un après l'autre, dans l'ordre de la galerie, puis est libéré ; les
// images restent en cache pour la session. En attendant (ou sans WebGL), un dégradé tient lieu
// d'aperçu.
import { useEffect, useRef, useState } from 'react';
import { createEngine } from './engine';
import { MOTION_TEMPLATES, TEMPLATE_CATEGORIES, templateText, templatesInCategory } from './motionTemplates.js';
import { StudioIcon } from './StudioIcon.js';

const PREVIEW_W = 384;
const PREVIEW_H = 216;
const previewCache = new Map(); // id du modèle -> data URL

async function renderPreviews(templates, buildProject, onPreview, isCancelled) {
    const todo = templates.filter((tpl) => tpl.layers.length && !previewCache.has(tpl.id));
    if (!todo.length) return;
    const canvas = document.createElement('canvas');
    canvas.width = PREVIEW_W;
    canvas.height = PREVIEW_H;
    let engine = null;
    try {
        engine = createEngine(canvas, {});
        engine.setSize(PREVIEW_W, PREVIEW_H);
    } catch {
        return; // pas de WebGL 2 : les dégradés restent
    }
    try {
        for (const tpl of todo) {
            if (isCancelled()) return;
            const project = buildProject(tpl);
            engine.resetHistory?.();
            // Quelques images d'affilée : traînées, suivi de la détection et rémanences s'installent.
            for (let k = 0; k < 10; k++) engine.render(project, 2.4 + k / 30, new Map(), {});
            const url = canvas.toDataURL('image/jpeg', 0.86);
            previewCache.set(tpl.id, url);
            onPreview(tpl.id, url);
            await new Promise((r) => setTimeout(r, 16)); // laisse respirer l'interface
        }
    } catch (err) {
        console.warn('[Motion] Aperçus des modèles indisponibles :', err);
    } finally {
        try { engine?.gl?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* déjà perdu */ }
    }
}

// Verre : flou d'arrière-plan, voile sombre un peu dense (le studio derrière reste deviné sans
// gêner la lecture des cartes), liseré clair. Boutons légers.
const GLASS_PANEL = 'border border-white/[0.16] bg-[rgba(18,20,26,0.58)] shadow-[0_24px_80px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-2xl backdrop-saturate-150';
const GLASS_BUTTON = 'rounded-full border border-white/[0.14] bg-white/[0.05] text-white/80 backdrop-blur-md transition-colors hover:border-white/30 hover:bg-white/[0.1] hover:text-white';

export default function MotionTemplateGallery({ open, lang = 'fr', hasContent = false, buildProject, onApply, onClose }) {
    const [previews, setPreviews] = useState(() => Object.fromEntries(previewCache));
    const [pending, setPending] = useState(null); // modèle choisi sur un projet déjà rempli
    const [category, setCategory] = useState('all'); // pastille de rubrique choisie
    const dialogRef = useRef(null);
    const fr = lang === 'fr';

    useEffect(() => {
        if (!open || typeof buildProject !== 'function') return undefined;
        let cancelled = false;
        renderPreviews(MOTION_TEMPLATES, buildProject, (id, url) => {
            if (!cancelled) setPreviews((cur) => ({ ...cur, [id]: url }));
        }, () => cancelled);
        return () => { cancelled = true; };
    }, [open, buildProject]);

    useEffect(() => {
        if (!open) { setPending(null); return undefined; }
        const onKey = (e) => {
            if (e.key === 'Escape') { e.stopPropagation(); onClose?.(); }
        };
        window.addEventListener('keydown', onKey, true);
        requestAnimationFrame(() => dialogRef.current?.focus());
        return () => window.removeEventListener('keydown', onKey, true);
    }, [open, onClose]);

    const cards = templatesInCategory(category);
    if (!open) return null;

    // Projet déjà rempli : un premier clic marque le modèle, un second (sur le même) confirme.
    const choose = (tpl) => {
        if (hasContent && pending !== tpl.id) { setPending(tpl.id); return; }
        onApply?.(tpl.id);
    };

    const pendingNote = (
        <span className="mt-2 block text-[11px] font-medium text-(--k-accent)">
            {fr ? 'Remplace les calques et effets actuels (Ctrl+Z pour annuler). Cliquez à nouveau pour confirmer.' : 'Replaces the current layers and effects (Ctrl+Z to undo). Click again to confirm.'}
        </span>
    );

    return (
        <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/25 p-6 backdrop-blur-[6px]" data-motion-templates role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
            <div
                ref={dialogRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-label={fr ? 'Modèles Motion' : 'Motion templates'}
                data-template-glass
                className={`flex max-h-full w-full max-w-[960px] flex-col overflow-hidden rounded-2xl outline-none ${GLASS_PANEL}`}
            >
                <header className="flex items-start justify-between gap-4 px-6 pb-3 pt-5">
                    <div>
                        <h2 className="text-[17px] font-semibold tracking-tight text-white">{fr ? 'Commencer un projet Motion' : 'Start a Motion project'}</h2>
                        <p className="mt-1 text-[12px] text-white/60">
                            {fr
                                ? 'Choisissez un modèle : ses calques et ses effets restent entièrement modifiables. Ajoutez ensuite vos images ou vidéos.'
                                : 'Pick a template: its layers and effects stay fully editable. Then add your images or videos.'}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className={`flex h-8 w-8 shrink-0 items-center justify-center p-0 ${GLASS_BUTTON}`} aria-label={fr ? 'Fermer' : 'Close'} data-template-close>
                        <StudioIcon name="x" size={16} />
                    </button>
                </header>
                <nav className="flex flex-wrap gap-1.5 px-6 pb-2" aria-label={fr ? 'Rubriques' : 'Categories'} data-template-categories>
                    {TEMPLATE_CATEGORIES.map((cat) => {
                        const active = category === cat.id;
                        return (
                            <button
                                key={cat.id}
                                type="button"
                                data-template-category={cat.id}
                                aria-pressed={active}
                                onClick={() => setCategory(cat.id)}
                                className={`px-3 py-1 text-[11px] ${active ? 'rounded-full border border-white/40 bg-white/[0.16] text-white' : GLASS_BUTTON}`}
                            >
                                {templateText(cat.name, lang)}
                            </button>
                        );
                    })}
                </nav>
                <div className="min-h-0 overflow-y-auto px-6 pb-5 pt-2">
                    <ul className="grid grid-cols-3 gap-4">
                        {cards.map((tpl) => {
                            const img = previews[tpl.id];
                            const isPending = pending === tpl.id;
                            return (
                                <li key={tpl.id}>
                                    <button
                                        type="button"
                                        data-template={tpl.id}
                                        onClick={() => choose(tpl)}
                                        className={`group block w-full overflow-hidden rounded-lg border bg-white/[0.03] text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-(--k-accent) ${isPending ? 'border-(--k-accent)' : 'border-white/[0.1] hover:border-white/30 hover:bg-white/[0.06]'}`}
                                    >
                                        <span className="relative block aspect-video w-full overflow-hidden" style={{ background: tpl.preview }}>
                                            {img && <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" draggable={false} />}
                                            {tpl.id === 'blank' && (
                                                <span className="absolute inset-0 flex items-center justify-center text-white/40">
                                                    <StudioIcon name="plus" size={26} />
                                                </span>
                                            )}
                                        </span>
                                        <span className="block px-3 pb-3 pt-2.5">
                                            <span className="block text-[13px] font-medium text-white">{templateText(tpl.name, lang)}</span>
                                            <span className="mt-0.5 block text-[11px] leading-snug text-white/55">{templateText(tpl.blurb, lang)}</span>
                                            {isPending && pendingNote}
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </div>
                <footer className="flex items-center justify-end gap-2 border-t border-white/[0.08] px-6 py-3">
                    <button type="button" onClick={onClose} className={`px-3.5 py-1.5 text-[12px] ${GLASS_BUTTON}`} data-template-skip>
                        {hasContent ? (fr ? 'Garder mon projet' : 'Keep my project') : (fr ? 'Continuer sans modèle' : 'Continue without a template')}
                    </button>
                </footer>
            </div>
        </div>
    );
}
