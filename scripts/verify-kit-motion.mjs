// Vérification des gestes du Kaona Kit 1.3.0 dans Kaona Frame : un vrai Chrome sans écran, le son coupé
// (--mute-audio), de vrais clics et de vraies touches par CDP, le bundle de production `dist/`
// servi avec la CSP de Tauri (tauri.conf.json), cinq modes de mouvement.
//
// Pour chaque geste et chaque mode :
//   - « au geste » : les animations créées par le geste (Element.animate et animations CSS) ;
//     dans les quatre modes de garde-fou, aucune (un fondu d'opacité de 200 ms au plus est toléré) ;
//   - « 2 s après » : `document.getAnimations()` en cours = 0 (sauf ce qui dure par nature, tant que ça
//     dure : le fil de la barre « Annuler ») ;
//   - « rAF » : aucun requestAnimationFrame dans la seconde qui suit ;
//   - la console vide, CSP comprise ; ni coche U+2713 ni éclair dans le texte affiché.
//
// Puis : les sons par type (« Clicks » coupé : plus de clic, les autres sons restent ;
// tout coupé : la liste des types se cache), et les réglages qui survivent à un redémarrage de Chrome
// sur le même profil. Jamais un son audible : --mute-audio.
//
//   npm run build && node scripts/verify-kit-motion.mjs
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(rootDir, 'dist');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findBrowser() {
    const c = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ];
    return c.find((p) => p && fs.existsSync(p)) || '';
}

function freePort() {
    return new Promise((resolve, reject) => {
        const s = net.createServer();
        s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
        s.on('error', reject);
    });
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2',
    '.json': 'application/json', '.svg': 'image/svg+xml', '.cube': 'text/plain', '.wav': 'audio/wav', '.wasm': 'application/wasm' };

/**
 * `dist/` servi avec la CSP de l'application (celle de Tauri), pour que toute violation se voie.
 * Le studio Animate est servi sous `kaona-create.localhost` (une autre origine,
 * comme le protocole `kaona-create` sous Tauri), depuis `dist/create/`, avec la CSP de ce protocole
 * (`src-tauri/animate-csp.json`). Seule adaptation au banc : le port, dans `frame-src` et `frame-ancestors`.
 */
export const STUDIO_HOST = 'kaona-create.localhost';
function serveDist(port) {
    const studioOrigin = `http://${STUDIO_HOST}:${port}`;
    const csp = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'tauri.conf.json'), 'utf8')).app.security.csp
        .replace(/frame-src [^;]*/, `frame-src ${studioOrigin}`);
    const studioCsp = JSON.parse(fs.readFileSync(path.join(rootDir, 'src-tauri', 'animate-csp.json'), 'utf8'));
    const studioDir = path.join(dist, 'create');
    const server = http.createServer((req, res) => {
        const studio = String(req.headers.host || '').split(':')[0] === STUDIO_HOST;
        const base = studio ? studioDir : dist;
        let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        if (rel.endsWith('/')) rel += 'index.html';
        const file = path.join(base, rel);
        if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
            res.writeHead(404); res.end(); return;
        }
        const ext = path.extname(file);
        const policy = studio
            ? `${ext === '.js' ? studioCsp.worker : studioCsp.document}; frame-ancestors http://127.0.0.1:${port}`
            : csp;
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Security-Policy': policy, 'X-Content-Type-Options': 'nosniff' });
        fs.createReadStream(file).pipe(res);
    });
    return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

function connect(wsUrl) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        let id = 1;
        const pending = new Map();
        const consoleErrors = [];
        const frames = new Map();
        ws.addEventListener('open', () => {
            const send = (method, params = {}, t = 15000, sessionId = undefined) => new Promise((res, rej) => {
                const n = id++;
                const timer = setTimeout(() => { pending.delete(n); rej(new Error(`CDP ${method} : délai dépassé`)); }, t);
                pending.set(n, { res: (v) => { clearTimeout(timer); res(v); }, rej: (e) => { clearTimeout(timer); rej(e); } });
                ws.send(JSON.stringify(sessionId ? { id: n, method, params, sessionId } : { id: n, method, params }));
            });
            const evaluate = async (expression, t = 15000, sessionId = undefined) => {
                const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, t, sessionId);
                if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
                return r?.result?.value;
            };
            // Le studio est un cadre d'une autre origine (un autre processus) : sa propre session CDP.
            const studioEvaluate = async (expression, t = 15000) => {
                let f = null;
                for (let i = 0; i < 200 && !f; i++) {
                    f = [...frames.values()].reverse().find((x) => x.url.includes(`//${STUDIO_HOST}:`));
                    if (!f) await sleep(100);
                }
                if (!f) throw new Error('cadre du studio introuvable');
                return evaluate(expression, t, f.sessionId);
            };
            resolve({ ws, send, evaluate, studioEvaluate, consoleErrors });
        });
        ws.addEventListener('message', (ev) => {
            const m = JSON.parse(String(ev.data));
            if (m.id && pending.has(m.id)) {
                const p = pending.get(m.id); pending.delete(m.id);
                if (m.error) p.rej(new Error(m.error.message)); else p.res(m.result);
                return;
            }
            if (m.method === 'Target.attachedToTarget' && m.params?.targetInfo?.type === 'iframe') {
                const { sessionId, targetInfo } = m.params;
                frames.set(sessionId, { sessionId, targetId: targetInfo.targetId, url: targetInfo.url || '' });
                for (const method of ['Runtime.enable', 'Log.enable']) ws.send(JSON.stringify({ id: id++, method, params: {}, sessionId }));
                ws.send(JSON.stringify({ id: id++, method: 'Emulation.setEmulatedMedia', params: { features: [{ name: 'prefers-reduced-motion', value: emulatedMedia }] }, sessionId }));
                return;
            }
            if (m.method === 'Target.targetInfoChanged' && m.params?.targetInfo?.type === 'iframe') {
                for (const f of frames.values()) if (f.targetId === m.params.targetInfo.targetId) f.url = m.params.targetInfo.url || f.url;
                return;
            }
            if (m.method === 'Target.detachedFromTarget') { frames.delete(m.params?.sessionId); return; }
            // « Quitter le site ? » (Edit garde un document non enregistré) : accepté, pour passer au mode suivant.
            if (m.method === 'Page.javascriptDialogOpening') {
                ws.send(JSON.stringify({ id: id++, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
                return;
            }
            if (m.method === 'Runtime.exceptionThrown') consoleErrors.push(m.params.exceptionDetails?.exception?.description || 'exception');
            if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
                consoleErrors.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
            }
            if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') consoleErrors.push(`[${m.params.entry.source}] ${m.params.entry.text}`);
        });
        ws.addEventListener('error', () => reject(new Error('CDP : connexion refusée')));
    });
}

// Injecté avant le chargement : compte les rAF et les animations créées, note les violations CSP.
const PROBE = `(() => {
    window.__kv = { raf: 0, created: [], csp: [] };
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => { window.__kv.raf++; return raf(cb); };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (kf, opts) {
        const a = animate.call(this, kf, opts);
        const frames = Array.isArray(kf) ? kf : [];
        const props = new Set();
        for (const f of frames) for (const k of Object.keys(f || {})) if (!['offset', 'easing', 'composite'].includes(k)) props.add(k);
        if (kf && !Array.isArray(kf)) for (const k of Object.keys(kf)) props.add(k);
        const dur = typeof opts === 'number' ? opts : (opts?.duration ?? 0);
        window.__kv.created.push({ props: [...props], dur: +dur || 0, iter: opts?.iterations ?? 1, cls: String(this.className?.baseVal ?? this.className ?? '').slice(0, 40) });
        return a;
    };
    document.addEventListener('securitypolicyviolation', (e) => window.__kv.csp.push(e.violatedDirective + ' ' + (e.blockedURI || '')));
    document.addEventListener('animationstart', (e) => window.__kv.created.push({ props: ['css:' + e.animationName], dur: 0, iter: 1, cls: String(e.target.className || '').slice(0, 40) }));
    // KaonaMotion.flash : la ligne clignote par des classes posées par minuterie (pas une animation WAAPI).
    document.addEventListener('DOMContentLoaded', () => {
        new MutationObserver((ms) => {
            for (const m of ms) {
                if (m.target.classList?.contains('kaona-flash') && !String(m.oldValue || '').includes('kaona-flash')) {
                    window.__kv.created.push({ props: ['flash'], dur: 180, iter: 1, cls: String(m.target.className || '').slice(0, 40) });
                }
            }
        }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
    });
})();`;

// Média émulé du mode en cours, reposé sur chaque cadre attaché (le studio a sa propre session).
let emulatedMedia = 'no-preference';

const MODES = [
    { id: 'normal', media: 'no-preference' },
    { id: 'reduce', media: 'reduce' },
    { id: 'calm', cls: 'kaona-calm' },
    { id: 'lite', cls: 'kaona-lite' },
    { id: 'perf-low', perf: 'low' },
];

async function main() {
    if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('dist/ absent : npm run build');
    const browser = findBrowser();
    if (!browser) throw new Error('Chrome / Edge introuvable');
    const appPort = await freePort();
    const debugPort = await freePort();
    const server = await serveDist(appPort);
    const profile = path.join(os.tmpdir(), `kaona-frame-kit-verify-${process.pid}`);
    fs.mkdirSync(profile, { recursive: true });
    const proc = spawn(browser, ['--headless=new', '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
        '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
        `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--window-size=1520,940', 'about:blank'], { stdio: 'ignore' });
    const results = [];
    let cdp;
    try {
        let wsUrl = '';
        for (let i = 0; i < 100 && !wsUrl; i++) {
            try {
                const list = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
                wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl || '';
            } catch { /* attendre */ }
            if (!wsUrl) await sleep(150);
        }
        cdp = await connect(wsUrl);
        await cdp.send('Runtime.enable');
        await cdp.send('Log.enable');
        await cdp.send('Page.enable');
        await cdp.send('Target.setDiscoverTargets', { discover: true });
        await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
            source: `window.__KAONA_ANIMATE_ENTRY__ = ${JSON.stringify(`http://${STUDIO_HOST}:${appPort}/index.html`)};\n${PROBE}`,
        });
        await cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});
        const ev = (e, t) => cdp.evaluate(e, t);

        const center = async (sel) => ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null;
            el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = el.getBoundingClientRect();
            return r.width && r.height ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
        const click = async (sel) => {
            const p = await center(sel);
            if (!p) throw new Error(`introuvable : ${sel}`);
            for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
                await cdp.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
            }
        };
        const key = async (k, code, keyCode) => {
            await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: keyCode });
            await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: keyCode });
        };
        const typeText = async (txt) => { for (const ch of txt) { await cdp.send('Input.insertText', { text: ch }); await sleep(90); } };
        const waitSel = async (sel, t = 8000) => {
            const end = Date.now() + t;
            while (Date.now() < end) { if (await ev(`Boolean(document.querySelector(${JSON.stringify(sel)}))`)) return true; await sleep(100); }
            throw new Error(`attendu : ${sel}`);
        };

        const GESTURES = [
            { id: 'sous-onglet Bibliothèque', run: async () => { await click('.module-picker [data-module="library"]'); } },
            { id: 'sous-onglet Développement', run: async () => { await click('.module-picker [data-module="develop"]'); } },
            { id: 'drapeau Retenue (like)', prep: async () => { if (await ev(`document.querySelector('[data-set-flag="1"]')?.classList.contains('active')`)) { await click('[data-set-flag="0"]'); await sleep(400); } },
                run: async () => { await click('[data-set-flag="1"]'); } },
            { id: 'exposition au clavier (hud)', prep: async () => { await ev(`document.querySelector('input[type="range"][data-setting-key="exposure"]')?.focus()`); },
                run: async () => { await key('ArrowRight', 'ArrowRight', 39); } },
            { id: 'export .cube (confirm)', run: async () => { await click('#dev-export-cube-btn'); } },
            { id: 'recherche bibliothèque (cascade + highlight)', prep: async () => { await click('.module-picker [data-module="library"]'); await waitSel('#lib-search-input'); await sleep(600); },
                run: async () => { await click('#lib-search-input'); await typeText('DSC'); },
                after: async () => { await ev(`(() => { const i = document.getElementById('lib-search-input'); if (i) { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); } })()`); } },
            { id: 'Réglages : interrupteur (toggle)', prep: async () => {
                await click('#open-settings-btn'); await waitSel('#settings-reduce-motion-chk'); await sleep(500);
                // L'interrupteur du kit qui habille la case « Réduire les animations ».
                await ev(`document.getElementById('settings-reduce-motion-chk')?.closest('label')?.querySelector('.ktoggle')?.setAttribute('data-kv', 'toggle')`);
            },
                run: async () => { await click('[data-kv="toggle"]'); },
                after: async () => { await click('[data-kv="toggle"]'); await sleep(400); } },
            { id: 'Réglages : type de son « Clicks » (toggle)', prep: async () => { await waitSel('#settings-sounds-host [data-groupe="click"] .ktoggle'); },
                run: async () => { await click('#settings-sounds-host [data-groupe="click"] .ktoggle'); },
                after: async () => { await click('#settings-sounds-host [data-groupe="click"] .ktoggle'); await sleep(400); } },
            { id: 'Réglages : Interface sounds (général)', run: async () => { await click('#settings-sounds-host .ksons__ligne--general .ktoggle'); },
                after: async () => { await click('#settings-sounds-host .ksons__ligne--general .ktoggle'); await sleep(400); } },
            { id: 'Réglages : thème (themeRipple)', run: async () => {
                await ev(`(() => { const s = document.getElementById('settings-theme-select'); s.value = s.value === 'obsidian' ? 'aura' : 'obsidian'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
            }, after: async () => { await ev(`document.getElementById('modal-cancel-btn')?.click() || document.getElementById('modal-close-btn')?.click()`); await sleep(400); } },
            { id: 'remise à zéro au double-clic (bump)', prep: async () => { await click('.module-picker [data-module="develop"]'); await waitSel('input[type="range"][data-setting-key="exposure"]'); },
                run: async () => {
                    const p = await center('input[type="range"][data-setting-key="exposure"]');
                    if (!p) throw new Error('curseur exposition introuvable');
                    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
                    for (const n of [1, 2]) for (const type of ['mousePressed', 'mouseReleased']) await cdp.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: n });
                } },
            { id: 'Edit : calque ajouté (cascade)', prep: async () => { await click('#switch-facet-layers-btn'); await waitSel('#ps-add-raster-btn', 15000); await sleep(1500); },
                run: async () => { await click('#ps-add-raster-btn'); } },
            { id: 'Edit : Annuler (flash)', prep: async () => { await click('[data-ps-toggle-vis]'); await sleep(600); },
                run: async () => { await click('#ps-undo-btn'); } },
            { id: 'retirer une photo (dissolve + undoBar)', prep: async () => { await click('#switch-facet-darkroom-btn'); await waitSel('.module-picker [data-module="library"]'); await click('.module-picker [data-module="library"]'); await waitSel('[data-card-delete-id]'); },
                run: async () => { await click('[data-card-delete-id]'); await waitSel('#delete-catalog-only-btn'); await click('#delete-catalog-only-btn'); },
                long: 'undo' },
            // Tout de suite après : la barre attend 5 s (elle ne patiente que survolée).
            { id: 'Annuler (undoBar)', noWait: true, run: async () => { await waitSel('.kundo button', 1500); await click('.kundo button'); } },
        ];

        const animatePhase = async (mode, out) => {
            await ev(`document.getElementById('switch-frame-motion-btn').click()`);
            // Le studio est d'une autre origine ; on l'inspecte par sa propre session CDP.
            const fe = (code) => cdp.studioEvaluate(`(() => { const w = window; const d = document; ${code} })()`, 60000);
            for (let i = 0; i < 300; i++) { if (await fe(`return Boolean(d.querySelector('[data-kaona-export]'))`).catch(() => false)) break; await sleep(100); }
            await sleep(2500);
            await fe(`w.__kv = { raf: 0, created: [], flash: 0, csp: [] }; const raf = w.requestAnimationFrame.bind(w); w.requestAnimationFrame = (cb) => { w.__kv.raf++; return raf(cb); };
                const animate = w.Element.prototype.animate; w.Element.prototype.animate = function (kf, opts) { const a = animate.call(this, kf, opts); w.__kv.created.push(String(this.className?.baseVal ?? this.className ?? '').slice(0, 40)); return a; };
                d.addEventListener('animationstart', () => w.__kv.created.push('css')); d.addEventListener('securitypolicyviolation', (e) => w.__kv.csp.push(e.violatedDirective));
                new w.MutationObserver((ms) => { for (const m of ms) if (m.target.classList?.contains('kaona-flash') && !String(m.oldValue || '').includes('kaona-flash')) w.__kv.flash++; })
                    .observe(d.body, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true }); return 1`);
            const guardsOf = `(() => { const h = document.documentElement; return { calm: h.classList.contains('kaona-calm'), lite: h.classList.contains('kaona-lite'), perf: h.getAttribute('data-perf') }; })()`;
            const guardsMirrored = JSON.stringify(await fe(`return ${guardsOf}`)) === JSON.stringify(await ev(guardsOf));
            const fclick = async (code) => {
                const r = await fe(`const el = (${code}); if (!el) return null; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };`);
                const f = r && await ev(`(() => { const f = document.getElementById('kaona-motion-studio').getBoundingClientRect(); return { x: f.left, y: f.top }; })()`);
                const p = r && f ? { x: f.x + r.x, y: f.y + r.y } : null;
                if (!p) throw new Error(`studio : introuvable ${code}`);
                for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await cdp.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 });
            };
            const byLabel = (label) => `Array.from(d.querySelectorAll('button')).find((b) => (b.getAttribute('aria-label') || b.title || b.textContent).trim().startsWith(${JSON.stringify(label)}))`;
            await key('Escape', 'Escape', 27); // la galerie de modèles (Échap la ferme)
            await sleep(500);
            if (await fe(`return Boolean(${byLabel('Pause')})`)) await fclick(byLabel('Pause'));
            if (!(await fe(`return d.querySelectorAll('[data-tl-track]').length`))) await fclick(byLabel('Timeline'));
            await sleep(1500);
            await fe(`w.__kv.raf = 0; return 1`);
            await sleep(1000);
            const idleRaf = await fe(`return w.__kv.raf`);
            const steps = [
                { id: 'Animate : calque ajouté (cascade)', run: () => fclick(byLabel('Gradient')) },
                { id: 'Animate : coupe d’un clip (flash)', prep: () => fclick(`d.querySelector('[data-tl-item]')`),
                    run: () => fclick(`d.querySelector('button[title^="Split at Playhead"], button[title^="Couper à la tête"]')`) },
                { id: 'Animate : export (confirm)', run: () => fclick(`d.querySelector('[data-kaona-export]')`),
                    wait: async () => { for (let i = 0; i < 1200; i++) { if (await fe(`const b = d.querySelector('[data-kaona-export]'); return !b?.classList.contains('is-busy')`)) break; await sleep(250); } return fe(`const c = d.querySelector('[data-kaona-export]').className; return c.includes('is-done') ? 'coche' : c.includes('is-fail') ? 'échec' : 'revenu'`); } },
            ];
            for (const st of steps) {
                const row = { mode: mode.id, gesture: st.id };
                try {
                    if (st.prep) { await st.prep(); await sleep(400); }
                    await fe(`w.__kv.created = []; w.__kv.flash = 0; return 1`);
                    await st.run();
                    await sleep(250);
                    const created = await fe(`return w.__kv.created`);
                    const flashes = await fe(`return w.__kv.flash`);
                    row.atGesture = created.length + flashes;
                    // Le reflet du bouton tourne TANT QUE l'export dure (permis par la fiche) : compté à part.
                    row.motionAtGesture = created.filter((c) => !/kconfirm/.test(c)).length + flashes;
                    if (st.wait) row.exportState = await st.wait();
                    await sleep(2000);
                    const running = await fe(`return d.getAnimations().filter((a) => a.playState === 'running').map((a) => String(a.effect?.target?.className?.baseVal ?? a.effect?.target?.className ?? '').slice(0, 40))`);
                    row.running2s = running.length;
                    row.runningWhat = running;
                    await fe(`w.__kv.raf = 0; return 1`);
                    await sleep(1000);
                    // Au-delà du rythme du moteur au repos (+10 %) : un rAF de geste.
                    row.rafAfter = Math.max(0, (await fe(`return w.__kv.raf`)) - Math.ceil(idleRaf * 1.1));
                    row.banned = await fe(`return /[\\u2713\\u2714\\u2705\\u26A1]/.test(d.body.innerText)`);
                    if (!guardsMirrored) row.error = 'garde-fous non recopiés dans le studio';
                } catch (err) {
                    row.error = err.message;
                }
                out.push(row);
            }
            // D'un document à l'autre, studio déjà ouvert, sans rechargement : un type de son coupé dans Frame se
            // tait dans le studio (événement `storage`), et « Réduire les animations » l'atteint (garde-fou recopié).
            if (mode.id === 'normal') {
                const row = { mode: mode.id, gesture: 'Animate : sons et garde-fous suivis' };
                try {
                    await ev(`KaonaSons.couperGroupe('click', true)`);
                    await sleep(400);
                    const sons = await fe(`return { cut: w.KaonaSons.groupeCoupe('click'), plays: Boolean(w.KaonaSons.jouer('click')), other: !w.KaonaSons.groupeCoupe('feedback') }`);
                    await ev(`KaonaSons.couperGroupe('click', false)`);
                    await sleep(400);
                    const back = await fe(`return !w.KaonaSons.groupeCoupe('click')`);
                    await ev(`document.documentElement.classList.add('kaona-calm')`);
                    await sleep(200);
                    const calmOn = await fe(`return d.documentElement.classList.contains('kaona-calm')`);
                    await ev(`document.documentElement.classList.remove('kaona-calm')`);
                    await sleep(200);
                    const calmOff = await fe(`return !d.documentElement.classList.contains('kaona-calm')`);
                    row.detail = { sons, back, calmOn, calmOff };
                    if (!(sons.cut && !sons.plays && sons.other && back && calmOn && calmOff)) row.error = `suivi : ${JSON.stringify(row.detail)}`;
                    row.atGesture = 0; row.running2s = 0; row.rafAfter = 0; row.banned = false;
                } catch (err) {
                    row.error = err.message;
                }
                out.push(row);
            }
            out.push({ mode: mode.id, gesture: '(CSP studio)', csp: await fe(`return w.__kv.csp`) });
        };

        for (const mode of MODES) {
            emulatedMedia = mode.media || 'no-preference';
            await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: emulatedMedia }] });
            await cdp.send('Page.navigate', { url: `http://127.0.0.1:${appPort}/` });
            await waitSel('.module-picker [data-module="develop"]', 20000);
            await ev(`(() => { const h = document.documentElement; h.classList.remove('kaona-calm', 'kaona-lite'); delete h.dataset.perf;
                ${mode.cls ? `h.classList.add('${mode.cls}');` : ''} ${mode.perf ? `h.dataset.perf = '${mode.perf}';` : ''} })()`);
            await sleep(2500);
            for (const g of GESTURES) {
                const row = { mode: mode.id, gesture: g.id };
                try {
                    if (g.prep) await g.prep();
                    if (!g.noWait) await sleep(2200);
                    await ev('window.__kv.created = []; window.__kv.raf = 0; window.__kv.csp.length');
                    await g.run();
                    await sleep(120);
                    const created = await ev('window.__kv.created');
                    row.atGesture = created.length;
                    // Un fondu d'opacité court est permis sous les garde-fous.
                    row.motionAtGesture = created.filter((a) => !(a.props.length === 1 && a.props[0] === 'opacity' && a.dur <= 200)).length;
                    await sleep(2000);
                    const running = await ev(`document.getAnimations().filter((a) => a.playState === 'running').map((a) => String(a.effect?.target?.className?.baseVal ?? a.effect?.target?.className ?? '').slice(0, 40))`);
                    // Exceptions du kit, seulement tant qu'elles durent : le fil du temps d'un
                    // toast et celui de la barre « Annuler ».
                    row.running2s = running.filter((c) => !/ktoast__time|kundo__time/.test(c)).length;
                    row.runningWhat = running;
                    row.allowedRunning = running.length - row.running2s;
                    await ev('window.__kv.raf = 0');
                    await sleep(1000);
                    row.rafAfter = await ev('window.__kv.raf');
                    row.banned = await ev(`/[\\u2713\\u2714\\u2705\\u26A1]/.test(document.body.innerText)`);
                    if (g.after) await g.after();
                } catch (err) {
                    row.error = err.message;
                }
                results.push(row);
            }
            // Le studio Animate (iframe de même origine) : calque ajouté (cascade), coupe d'un clip
            // (les deux moitiés clignotent), export (confirm). La sonde y est posée depuis Frame (sa CSP
            // interdit eval). Son aperçu WebGL redessine en continu (environ 120 rAF/s, même en pause) : c'est le
            // canvas, pas un geste ; le critère « rAF » y est donc « pas plus qu'au repos ».
            try {
                await animatePhase(mode, results);
            } catch (err) {
                results.push({ mode: mode.id, gesture: 'Animate (studio)', error: err.message });
            }
            results.push({ mode: mode.id, gesture: '(CSP)', csp: await ev('window.__kv.csp') });
        }

        // Les sons par type : couper « Clicks » ne coupe que le clic ; tout couper cache la liste.
        const sounds = await ev(`(async () => {
            const S = window.KaonaSons; const out = { version: S?.version, motion: window.KaonaMotion?.version };
            const hostOpen = async () => { document.getElementById('open-settings-btn')?.click(); for (let i = 0; i < 40 && !document.querySelector('#settings-sounds-host .ksons'); i++) await new Promise((r) => setTimeout(r, 100)); };
            await hostOpen();
            const host = document.querySelector('#settings-sounds-host');
            out.rows = Array.from(host?.querySelectorAll('[data-groupe]') || []).map((r) => r.getAttribute('data-groupe'));
            S.couperGroupe('click', true);
            out.clickCut = S.groupeCoupe('click') && !S.groupeCoupe('feedback');
            out.clickPlays = Boolean(S.jouer('click'));
            out.donePlays = Boolean(S.jouer('done'));
            out.stored = localStorage.getItem('kaona:sons:off');
            await new Promise((r) => setTimeout(r, 50));
            out.rowOff = !host.querySelector('[data-groupe="click"] input')?.checked;
            S.couper(true);
            await new Promise((r) => setTimeout(r, 50));
            out.listHidden = Boolean(host.querySelector('.ksons__types')?.hidden);
            out.silent = !S.jouer('done');
            S.couper(false);
            await new Promise((r) => setTimeout(r, 50));
            out.listBack = !host.querySelector('.ksons__types')?.hidden && S.groupeCoupe('click');
            // Laissé « Clicks » coupé pour la vérification après redémarrage.
            document.getElementById('modal-cancel-btn')?.click();
            return out;
        })()`);
        console.log('Sons par type :', JSON.stringify(sounds));
        const soundsOk = sounds.version === '1.1.0' && sounds.motion === '1.3.0'
            && sounds.rows.join(',') === 'hover,click,toggles,notify,feedback,windows'
            && sounds.clickCut && !sounds.clickPlays && sounds.rowOff && sounds.listHidden && sounds.silent && sounds.listBack
            && sounds.stored === '["click"]';

        // Les réglages survivent à un redémarrage : Chrome fermé PROPREMENT (Browser.close, qui écrit le
        // profil sur le disque), puis relancé sur le même profil.
        const exited = new Promise((r) => proc.once('exit', r));
        await cdp.send('Browser.close').catch(() => {});
        await Promise.race([exited, sleep(8000)]);
        try { cdp.ws.close(); } catch { /* ignore */ }
        proc.kill();
        await sleep(800);
        const proc2 = spawn(browser, ['--headless=new', '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
            '--enable-unsafe-swiftshader', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, '--window-size=1520,940', 'about:blank'], { stdio: 'ignore' });
        let restart = null;
        try {
            let ws2 = '';
            for (let i = 0; i < 100 && !ws2; i++) {
                try { ws2 = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl || ''; } catch { /* attendre */ }
                if (!ws2) await sleep(150);
            }
            const c2 = await connect(ws2);
            await c2.send('Page.enable');
            await c2.send('Page.navigate', { url: `http://127.0.0.1:${appPort}/` });
            for (let i = 0; i < 200; i++) { if (await c2.evaluate(`Boolean(window.KaonaSons && document.querySelector('.module-picker'))`).catch(() => false)) break; await sleep(100); }
            restart = await c2.evaluate(`({ clickCut: KaonaSons.groupeCoupe('click'), feedbackOn: !KaonaSons.groupeCoupe('feedback'), allOn: !KaonaSons.couper(), stored: localStorage.getItem('kaona:sons:off') })`);
            await c2.evaluate(`(() => { KaonaSons.couperGroupe('click', false); return true; })()`);
            c2.ws.close();
        } finally {
            proc2.kill();
        }
        console.log('Après redémarrage :', JSON.stringify(restart));
        const restartOk = Boolean(restart?.clickCut && restart.feedbackOn && restart.allOn && restart.stored === '["click"]');

        // Bilan.
        let failures = 0;
        if (!soundsOk) { failures++; console.log('<- sons par type : écart'); }
        if (!restartOk) { failures++; console.log('<- réglages après redémarrage : écart'); }
        const guard = (m) => m !== 'normal';
        console.log('mode      | geste                                         | au geste | 2 s après | rAF après | coche/éclair');
        for (const r of results) {
            if (r.gesture.startsWith('(CSP')) {
                if (r.csp.length) { failures++; console.log(`${r.mode.padEnd(9)} | CSP : ${r.csp.join(' ; ')}`); }
                continue;
            }
            const bad = r.error || r.running2s > 0 || r.rafAfter > 0 || r.banned || (guard(r.mode) && r.motionAtGesture > 0);
            if (bad) failures++;
            console.log(`${r.mode.padEnd(9)} | ${r.gesture.padEnd(45)} | ${String(r.error ? 'ERR' : `${r.atGesture}${guard(r.mode) ? ` (${r.motionAtGesture})` : ''}`).padEnd(8)} | ${String(r.running2s ?? '-').padEnd(9)} | ${String(r.rafAfter ?? '-').padEnd(9)} | ${r.banned ? 'OUI' : 'non'}${r.exportState ? ` | export : ${r.exportState}` : ''}${bad ? '   <- ' + (r.error || JSON.stringify(r.runningWhat || '')) : ''}`);
        }
        console.log(`\nConsole : ${cdp.consoleErrors.length ? cdp.consoleErrors.join('\n  ') : 'vide'}`);
        if (cdp.consoleErrors.length) failures++;
        fs.writeFileSync(path.join(os.tmpdir(), 'kaona-frame-kit-verify.json'), JSON.stringify({ results, console: cdp.consoleErrors }, null, 2));
        console.log(failures ? `\n${failures} écart(s).` : '\nTout est conforme.');
        process.exitCode = failures ? 1 : 0;
    } finally {
        try { cdp?.ws.close(); } catch { /* ignore */ }
        proc.kill();
        server.close();
        await sleep(500);
        try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
    }
}

main().catch((e) => { console.error(e); process.exit(1); });
