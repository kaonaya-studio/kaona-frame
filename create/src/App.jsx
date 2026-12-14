import React, { Suspense, lazy, useEffect, useState } from 'react';
import Studio from './components/emptyheaded/Studio.js';

const ProjectLibrary = lazy(() => import('./components/emptyheaded/ProjectLibrary.js'));
const LiveViewer = lazy(() => import('./components/emptyheaded/LiveViewer.js'));

function parseRoute() {
    const search = window.location.search || '';
    const hash = window.location.hash || '';
    const path = window.location.pathname || '/';
    if (path.includes('/visuals/projets') || hash.startsWith('#/projets') || search.includes('view=projets')) {
        return { view: 'library', key: search + hash };
    }
    const liveMatch = path.match(/\/visuals\/live\/([^/?#]+)/) || hash.match(/^#\/live\/([^/?#]+)/);
    if (liveMatch) {
        return { view: 'live', id: decodeURIComponent(liveMatch[1]), key: liveMatch[1] };
    }
    return { view: 'studio', key: search };
}

// Intercept History.replaceState on file:// protocol in Electron so Studio's
// `window.history.replaceState(null, '', '/visuals?projet=...')` never throws a SecurityError.
if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    const origReplace = window.history.replaceState.bind(window.history);
    window.history.replaceState = (state, title, url) => {
        try {
            if (typeof url === 'string' && url.startsWith('/visuals')) {
                const qIdx = url.indexOf('?');
                const query = qIdx >= 0 ? url.slice(qIdx) : '';
                origReplace(state, title, `${window.location.pathname}${query}`);
                return;
            }
            origReplace(state, title, url);
        } catch {
            // Ignore cross-path history replace on file://
        }
    };
}

export default function App() {
    const [route, setRoute] = useState(parseRoute);

    useEffect(() => {
        const onNav = () => setRoute(parseRoute());
        window.addEventListener('popstate', onNav);
        window.addEventListener('hashchange', onNav);

        const navigateInternal = (rawHref) => {
            if (rawHref.startsWith('/visuals/projets')) {
                const base = window.location.protocol === 'file:' ? window.location.pathname : '/visuals/projets';
                window.history.pushState(null, '', `${base}?view=projets`);
                setRoute({ view: 'library', key: String(Date.now()) });
            } else {
                const qIdx = rawHref.indexOf('?');
                const query = qIdx >= 0 ? rawHref.slice(qIdx) : '';
                const base = window.location.protocol === 'file:' ? window.location.pathname : '/visuals';
                window.history.pushState(null, '', `${base}${query}`);
                setRoute({ view: 'studio', key: `${query}#${Date.now()}` });
            }
        };
        window.__kaonaNavigate = navigateInternal;

        // Intercept internal <a href="/visuals..."> links so they work smoothly in Electron (file://) and Vite
        const onClick = (e) => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            const a = e.target?.closest?.('a[href]');
            if (!a) return;
            const rawHref = a.getAttribute('href') || '';
            if (!rawHref.startsWith('/visuals')) return;
            e.preventDefault();
            navigateInternal(rawHref);
        };
        document.addEventListener('click', onClick);
        return () => {
            window.removeEventListener('popstate', onNav);
            window.removeEventListener('hashchange', onNav);
            document.removeEventListener('click', onClick);
        };
    }, []);

    if (route.view === 'library') {
        return (
            <Suspense fallback={<div className="fixed inset-0 flex items-center justify-center bg-[#06040c] text-xs text-white/50">…</div>}>
                <ProjectLibrary key={route.key} />
            </Suspense>
        );
    }
    if (route.view === 'live') {
        return (
            <Suspense fallback={<div className="fixed inset-0 flex items-center justify-center bg-[#06040c] text-xs text-white/50">…</div>}>
                <LiveViewer key={route.key} id={route.id} />
            </Suspense>
        );
    }
    return <Studio key={route.key} />;
}
