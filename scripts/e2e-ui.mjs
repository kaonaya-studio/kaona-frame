// Suite End-to-End (E2E) Navigateur Réel (Chromium / Edge Headless via WebSocket CDP natif Node 22+)
// Kaona Frame — Exécuter avec : npm run test:e2e

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    STUDIO_WEBGL2_VERTEX_SHADER,
    STUDIO_WEBGL2_FRAGMENT_SHADER,
} from '../src/studio/studio-webgl-compositor.js';
import { FILM_SHADERS } from '../src/render/film/film-engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
// le studio Animate est servi sur une autre origine que Frame (sous Tauri,
// le protocole `kaona-create`) ; ici, le même serveur sous le nom `kaona-create.localhost`
// (Chromium le résout vers la boucle locale), un autre site que `127.0.0.1`.
let STUDIO_ORIGIN = 'http://kaona-create.localhost';

function findBrowserExecutable() {
    if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
        return process.env.CHROME_PATH;
    }
    if (process.env.KAONA_E2E_BROWSER && fs.existsSync(process.env.KAONA_E2E_BROWSER)) {
        return process.env.KAONA_E2E_BROWSER;
    }
    const candidates = process.platform === 'win32'
        ? [
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
            process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
            'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
            'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ].filter(Boolean)
        : process.platform === 'darwin'
            ? [
                '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                '/Applications/Chromium.app/Contents/MacOS/Chromium',
                '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            ]
            : [
                '/usr/bin/google-chrome',
                '/usr/bin/google-chrome-stable',
                '/usr/bin/chromium',
                '/usr/bin/chromium-browser',
                '/usr/bin/microsoft-edge',
            ];
    for (const p of candidates) {
        if (fs.existsSync(p)) return p;
    }
    return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function getFreeTcpPort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.listen(0, '127.0.0.1', () => {
            const addr = srv.address();
            const port = typeof addr === 'object' && addr ? addr.port : 0;
            srv.close(() => resolve(port));
        });
        srv.on('error', reject);
    });
}

async function waitForHttpOk(url, timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        try {
            const res = await fetch(url);
            if (res.ok) return await res.text();
        } catch {
            // retry
        }
        await sleep(150);
    }
    throw new Error(`Délai dépassé en attendant ${url}`);
}

async function waitForCdpPageWsUrl(debugPort, expectedUrlPrefix, timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        try {
            const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
            if (res.ok) {
                const targets = await res.json();
                const page = targets.find(
                    (t) => t.type === 'page' && t.webSocketDebuggerUrl && String(t.url || '').startsWith(expectedUrlPrefix),
                );
                if (page) return page.webSocketDebuggerUrl;
            }
        } catch {
            // retry
        }
        await sleep(150);
    }
    throw new Error(`Impossible d'obtenir une cible CDP sur le port ${debugPort}`);
}

function connectCdp(wsUrl) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        let nextId = 1;
        const pending = new Map();
        const exceptions = [];
        const frames = new Map();

        ws.addEventListener('open', () => {
            const send = (method, params = {}, timeoutMs = 8000, sessionId = undefined) => new Promise((res, rej) => {
                const id = nextId++;
                const timer = setTimeout(() => {
                    if (pending.has(id)) {
                        pending.delete(id);
                        rej(new Error(`Timeout CDP (${timeoutMs} ms) sur ${method}`));
                    }
                }, timeoutMs);
                pending.set(id, {
                    res: (v) => { clearTimeout(timer); res(v); },
                    rej: (e) => { clearTimeout(timer); rej(e); },
                });
                ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
            });

            const evaluate = async (expression, timeoutMs = 8000, sessionId = undefined) => {
                const reply = await send('Runtime.evaluate', {
                    expression,
                    awaitPromise: true,
                    returnByValue: true,
                }, timeoutMs, sessionId);
                if (reply?.exceptionDetails) {
                    const desc = reply.exceptionDetails.exception?.description
                        || reply.exceptionDetails.text
                        || 'Exception Runtime.evaluate';
                    throw new Error(desc);
                }
                return reply?.result?.value;
            };

            // le studio Animate est un cadre d'une autre origine (un autre site,
            // donc un autre processus) : on s'y attache par sa propre session CDP.
            const studioEvaluate = async (expression, timeoutMs = 8000) => {
                const end = Date.now() + 20000;
                let target = null;
                while (Date.now() < end) {
                    target = [...frames.values()].reverse().find((f) => f.url.startsWith(STUDIO_ORIGIN));
                    if (target) break;
                    await sleep(100);
                }
                if (!target) throw new Error(`Cadre du studio introuvable (${[...frames.values()].map((f) => f.url).join(', ')})`);
                return evaluate(expression, timeoutMs, target.sessionId);
            };

            resolve({ ws, send, evaluate, studioEvaluate, exceptions, frames });
        });

        ws.addEventListener('message', (ev) => {
            let msg;
            try {
                msg = JSON.parse(typeof ev.data === 'string' ? ev.data : String(ev.data));
            } catch {
                return;
            }
            if (msg.id && pending.has(msg.id)) {
                const { res, rej } = pending.get(msg.id);
                pending.delete(msg.id);
                if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
                else res(msg.result);
                return;
            }
            if (msg.method === 'Target.attachedToTarget' && msg.params?.targetInfo?.type === 'iframe') {
                const { sessionId, targetInfo } = msg.params;
                frames.set(sessionId, { sessionId, targetId: targetInfo.targetId, url: targetInfo.url || '' });
                ws.send(JSON.stringify({ id: nextId++, method: 'Runtime.enable', params: {}, sessionId }));
                return;
            }
            if (msg.method === 'Target.targetInfoChanged' && msg.params?.targetInfo?.type === 'iframe') {
                for (const f of frames.values()) if (f.targetId === msg.params.targetInfo.targetId) f.url = msg.params.targetInfo.url || f.url;
                return;
            }
            if (msg.method === 'Target.detachedFromTarget') {
                frames.delete(msg.params?.sessionId);
                return;
            }
            if (msg.method === 'Runtime.exceptionThrown') {
                const details = msg.params?.exceptionDetails;
                exceptions.push(details?.exception?.description || details?.text || 'Exception JS inconnue');
            }
        });

        ws.addEventListener('error', (err) => {
            reject(new Error(`Erreur WebSocket CDP : ${err?.message || 'connexion refusée'}`));
        });
    });
}

async function main() {
    console.log('=== Suite E2E Navigateur Réel — Kaona Frame v2.4.1 ===\n');

    const distIndex = path.join(rootDir, 'dist', 'index.html');
    if (!fs.existsSync(distIndex)) {
        throw new Error('dist/index.html introuvable — exécutez `npm run build` avant `npm run test:e2e`.');
    }

    const browserExe = findBrowserExecutable();
    if (!browserExe) {
        throw new Error('Aucun navigateur Chromium/Edge trouvé pour le test E2E.');
    }

    const previewPort = await getFreeTcpPort();
    const debugPort = await getFreeTcpPort();
    const appUrl = `http://127.0.0.1:${previewPort}/`;
    const profilesBase = process.env.KAONA_E2E_PROFILES || path.join(os.tmpdir(), 'chrome-profiles');
    const tmpProfileDir = path.join(profilesBase, 'kaona-darkroom-e2e');
    try { fs.rmSync(tmpProfileDir, { recursive: true, force: true }); } catch { /* ignore */ }
    fs.mkdirSync(tmpProfileDir, { recursive: true });

    let previewProc = null;
    let browserProc = null;
    let cdp = null;

    try {
        // 1. Démarrer `vite preview` sur le bundle de production `dist/`
        const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
        previewProc = spawn(
            process.execPath,
            [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(previewPort), '--strictPort'],
            { cwd: rootDir, stdio: 'ignore' },
        );
        await waitForHttpOk(appUrl, 15000);
        console.log(`  ✓ 1. Serveur de prévisualisation de production actif (${appUrl})`);

        // 2. Lancer Chrome / Chromium Headless avec SwiftShader WebGL2 et CDP
        browserProc = spawn(
            browserExe,
            [
                '--headless=new',
                '--mute-audio',
                '--no-first-run',
                '--no-default-browser-check',
                '--disable-extensions',
                '--disable-popup-blocking',
                '--disable-background-timer-throttling',
                '--disable-renderer-backgrounding',
                '--enable-unsafe-swiftshader',
                '--ignore-gpu-blocklist',
                `--remote-debugging-port=${debugPort}`,
                `--user-data-dir=${tmpProfileDir}`,
                '--window-size=1520,940',
                'about:blank',
            ],
            { cwd: rootDir, stdio: 'ignore' },
        );

        const wsUrl = await waitForCdpPageWsUrl(debugPort, 'about:blank', 15000);
        cdp = await connectCdp(wsUrl);
        await cdp.send('Runtime.enable');
        await cdp.send('Page.enable');
        STUDIO_ORIGIN = `http://kaona-create.localhost:${previewPort}`;
        await cdp.send('Target.setDiscoverTargets', { discover: true });
        await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
            source: `window.__KAONA_ANIMATE_ENTRY__ = ${JSON.stringify(`${STUDIO_ORIGIN}/create/index.html`)};`,
        });
        const navStart = Date.now();
        await cdp.send('Page.navigate', { url: appUrl });

        // Attendre le montage complet de l'application Kaona Frame
        let mountedInfo = { mounted: false };
        const mountDeadline = Date.now() + 12000;
        while (Date.now() < mountDeadline) {
            try {
                const probe = await cdp.evaluate(`
                    (() => {
                        const menubar = document.querySelector('.k-unified-menubar');
                        const settingsBtn = document.getElementById('open-settings-btn');
                        const winBtns = Array.from(document.querySelectorAll('.k-winbtns > button')).map((b) => b.id);
                        const brandLight = document.querySelector('.brand .brand__light')?.textContent?.trim() || '';
                        const topbarHasBug = Boolean(document.querySelector('.topbar #open-bug-report-btn'));
                        const sidebarHasBug = Boolean(document.querySelector('.sidebar-left #open-bug-report-btn'));
                        if (menubar && settingsBtn) {
                            const menuItems = Array.from(menubar.querySelectorAll('[data-menu-toggle]')).map((el) => el.getAttribute('data-menu-toggle'));
                            return {
                                mounted: true,
                                title: document.title,
                                menuCount: menuItems.length,
                                menuItems,
                                winBtns,
                                brandLight,
                                topbarHasBug,
                                sidebarHasBug,
                            };
                        }
                        return null;
                    })()
                `);
                if (probe?.mounted) {
                    mountedInfo = probe;
                    break;
                }
            } catch {
                // retry
            }
            await sleep(140);
        }

        if (!mountedInfo?.mounted) {
            const diag = await cdp.evaluate(`({ href: location.href, htmlLen: document.getElementById('app')?.innerHTML?.length || 0, ids: Array.from(document.querySelectorAll('[id]')).slice(0, 15).map(e => e.id) })`).catch((e) => ({ evalErr: e.message }));
            console.error('Diagnostic montage E2E :', JSON.stringify({ diag, exceptions: cdp.exceptions }, null, 2));
        }
        assert.equal(mountedInfo?.mounted, true, 'L’interface principale de Kaona Frame n’a pas monté dans les temps');
        assert.ok(mountedInfo.menuCount >= 10, `Attendu 10 menus unifiés, reçu ${mountedInfo.menuCount}`);
        assert.equal(mountedInfo.brandLight, 'Frame', 'Le wordmark doit afficher "Frame" (Kaona Frame) avec la classe .brand__light');
        assert.deepEqual(mountedInfo.winBtns, ['win-minimize-btn', 'win-maximize-btn', 'win-close-btn'], 'La barre en haut à droite ne doit contenir que les 3 contrôles natifs de fenêtre');
        assert.equal(mountedInfo.topbarHasBug, false, 'Le bouton Signaler un bug ne doit plus être dans la barre supérieure');
        assert.equal(mountedInfo.sidebarHasBug, false, 'Le bouton Signaler un bug ne doit pas être dans la sidebar gauche');
        const bootMs = Date.now() - navStart;
        console.log(`  ✓ 2. Montage DOM réel, Wordmark Kaona Inter & Barre fenêtre 3 boutons vérifiés en ${bootMs} ms`);

        // 3. Compilation et exécution réelle sur GPU/ANGLE des Shaders GLSL ES 3.00 du Compositeur WebGL2
        const webglCheck = await cdp.evaluate(`
            (() => {
                const vsSrc = ${JSON.stringify(STUDIO_WEBGL2_VERTEX_SHADER)};
                const fsSrc = ${JSON.stringify(STUDIO_WEBGL2_FRAGMENT_SHADER)};
                const canvas = document.createElement('canvas');
                canvas.width = 32;
                canvas.height = 32;
                const gl = canvas.getContext('webgl2');
                if (!gl) return { supported: false };

                const vs = gl.createShader(gl.VERTEX_SHADER);
                gl.shaderSource(vs, vsSrc);
                gl.compileShader(vs);
                if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
                    return { supported: true, ok: false, stage: 'vs', log: gl.getShaderInfoLog(vs) };
                }

                const fs = gl.createShader(gl.FRAGMENT_SHADER);
                gl.shaderSource(fs, fsSrc);
                gl.compileShader(fs);
                if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
                    return { supported: true, ok: false, stage: 'fs', log: gl.getShaderInfoLog(fs) };
                }

                const prog = gl.createProgram();
                gl.attachShader(prog, vs);
                gl.attachShader(prog, fs);
                gl.linkProgram(prog);
                if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
                    return { supported: true, ok: false, stage: 'link', log: gl.getProgramInfoLog(prog) };
                }

                return {
                    supported: true,
                    ok: true,
                    renderer: gl.getParameter(gl.RENDERER),
                    version: gl.getParameter(gl.VERSION),
                };
            })()
        `);
        assert.equal(webglCheck?.supported, true, 'Contexte WebGL2 indisponible dans le navigateur headless');
        assert.equal(webglCheck?.ok, true, `Échec de compilation GLSL ES 3.00 (${webglCheck?.stage}) : ${webglCheck?.log}`);
        console.log(`  ✓ 3. Shaders GLSL ES 3.00 du Compositeur Multi-Calques compilés et liés sur GPU (${webglCheck.version})`);

        // 3b. Film Kaona : tous les programmes du moteur (scène, pyramide, diffusion, négatif, tirage,
        // optique) compilés et liés, LUT 3D demi-flottantes acceptées, puis le panneau Film de Develop
        // activé sur une vraie photo (le moteur tourne dans le pipeline Develop, sans exception).
        const filmShaders = await cdp.evaluate(`
            (() => {
                const S = ${JSON.stringify(FILM_SHADERS)};
                const c = document.createElement('canvas');
                const gl = c.getContext('webgl2');
                if (!gl) return { ok: false, stage: 'no-webgl2' };
                const floatTargets = Boolean(gl.getExtension('EXT_color_buffer_float'));
                const mk = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : { err: gl.getShaderInfoLog(sh) }; };
                const vs = mk(gl.VERTEX_SHADER, S.VS);
                if (vs.err) return { ok: false, stage: 'VS', log: vs.err };
                const linked = [];
                for (const [k, src] of Object.entries(S)) {
                    if (k === 'VS') continue;
                    const fs = mk(gl.FRAGMENT_SHADER, src);
                    if (fs.err) return { ok: false, stage: k, log: fs.err };
                    const p = gl.createProgram();
                    gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
                    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return { ok: false, stage: k + ':link', log: gl.getProgramInfoLog(p) };
                    linked.push(k);
                }
                const t = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_3D, t);
                gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, 2, 2, 2, 0, gl.RGBA, gl.FLOAT, new Float32Array(32));
                const lutErr = gl.getError();
                return { ok: lutErr === 0, linked, floatTargets, lutErr };
            })()
        `);
        assert.equal(filmShaders?.ok, true, `Shaders film : ${JSON.stringify(filmShaders)}`);
        assert.equal(filmShaders.linked.length, Object.keys(FILM_SHADERS).length - 1);

        const filmDevelop = await cdp.evaluate(`
            (async () => {
                const wait = (ms) => new Promise((r) => setTimeout(r, ms));
                const waitFor = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await wait(80); } return null; };
                document.querySelector('[data-action="switch-module"][data-module="develop"]')?.click();
                if (!document.getElementById('develop-gpu-canvas')) document.querySelector('[data-filmstrip-id]')?.click();
                await waitFor(() => document.getElementById('develop-gpu-canvas'), 8000);
                await wait(600);
                const header = await waitFor(() => document.querySelector('[data-toggle-panel="film"]'));
                if (!header) return { step: 'no-film-panel' };
                if (!document.getElementById('film-enable-chk')) header.click();
                const look = await waitFor(() => document.getElementById('film-look-select'));
                if (!look) return { step: 'panel-not-open' };
                const grab = () => { const cv = document.getElementById('develop-gpu-canvas'); if (!cv) return null; const t = document.createElement('canvas'); t.width = 64; t.height = 64; t.getContext('2d').drawImage(cv, 0, 0, 64, 64); return t.getContext('2d').getImageData(0, 0, 64, 64).data; };
                look.value = 'neons-mouilles';
                look.dispatchEvent(new Event('change', { bubbles: true }));
                await wait(1200);
                const chk = document.getElementById('film-enable-chk');
                const on = Boolean(chk?.checked);
                const lookNow = document.getElementById('film-look-select')?.value;
                const withFilm = grab();
                const off = document.getElementById('film-enable-chk');
                if (off) { off.checked = false; off.dispatchEvent(new Event('change', { bubbles: true })); }
                await wait(1200);
                const withoutFilm = grab();
                let diff = 0;
                if (withFilm && withoutFilm) for (let i = 0; i < withFilm.length; i += 4) diff += Math.abs(withFilm[i] - withoutFilm[i]) + Math.abs(withFilm[i + 2] - withoutFilm[i + 2]);
                const meanDiff = withFilm && withoutFilm ? diff / (withFilm.length / 2) : -1;
                return { step: 'ok', on, lookNow, hasCanvas: Boolean(document.getElementById('develop-gpu-canvas')), photos: document.querySelectorAll('[data-filmstrip-id]').length, meanDiff };
            })()
        `, 20000);
        assert.equal(filmDevelop?.step, 'ok', `Panneau Film : ${JSON.stringify(filmDevelop)}`);
        assert.equal(filmDevelop.on, true, 'Le look active le film');
        assert.equal(filmDevelop.lookNow, 'neons-mouilles');
        assert.ok(filmDevelop.meanDiff > 2, `Le film change réellement l’image : ${JSON.stringify(filmDevelop)}`);
        console.log(`  ✓ 3b. Film Kaona : ${filmShaders.linked.length} programmes GLSL ES 3.00 liés (cibles flottantes : ${filmShaders.floatTargets ? 'oui' : 'repli 8 bits'}), look appliqué dans Develop`);

        // 4. Navigation inter-modules : Bibliothèque -> Développement -> Atelier Calques (.PSD / .PSB / .TIFF)
        const navResult = await cdp.evaluate(`
            (async () => {
                const devBtn = document.querySelector('[data-action="switch-module"][data-module="develop"]');
                if (!devBtn) return { step: 'missing-dev-btn' };
                devBtn.click();
                await new Promise((r) => setTimeout(r, 200));
                const devActive = Boolean(document.querySelector('[data-action="switch-module"][data-module="develop"].active'));

                const layersBtn = document.getElementById('switch-facet-layers-btn');
                if (!layersBtn) return { step: 'missing-layers-btn', devActive };
                layersBtn.click();
                await new Promise((r) => setTimeout(r, 260));
                const layersActive = document.getElementById('switch-facet-layers-btn')?.classList.contains('active') || false;
                const studioCanvasPresent = Boolean(document.getElementById('studio-main-canvas') || document.querySelector('.k-studio-breadcrumb'));
                return { step: 'ok', devActive, layersActive, studioCanvasPresent };
            })()
        `);
        assert.equal(navResult?.step, 'ok');
        assert.equal(navResult?.devActive, true, 'Le passage au module Développement a échoué');
        assert.equal(navResult?.layersActive, true, 'Le passage à la facette Atelier Calques a échoué');
        assert.equal(navResult?.studioCanvasPresent, true, 'Le canevas / fil d’Ariane Atelier Calques est absent');
        console.log('  ✓ 4. Navigation fluide Bibliothèque → Développement → Atelier Calques vérifiée');

        // 4b. Kaona Frame : 4 onglets ; Motion (studio ex-Kaona Create) et Sample chargés seulement au clic
        // le studio est un cadre d'une AUTRE origine. Frame n'y a plus accès
        // (contentDocument nul) et le studio n'a plus accès à Frame : on l'inspecte par sa propre session CDP.
        const frameHost = await cdp.evaluate(`
            (async () => {
                const wait = (ms) => new Promise((r) => setTimeout(r, ms));
                const waitFor = async (fn, ms = 6000) => {
                    const end = Date.now() + ms;
                    while (Date.now() < end) { const v = fn(); if (v) return v; await wait(60); }
                    return fn() || null;
                };
                const labels = Array.from(document.querySelectorAll('[data-frame-tab]')).map((b) => b.dataset.frameTab);
                const scriptsLoaded = (name) => performance.getEntriesByType('resource').some((e) => e.name.includes(name));
                const motionBefore = scriptsLoaded('create-workspace') || Boolean(document.getElementById('kaona-motion-studio'));
                const sampleBefore = scriptsLoaded('sample-workspace');
                // Données d'un studio 2.4 (même origine que Frame à l'époque) : reprises une fois par le pont.
                localStorage.setItem('kaona:favEffects:v1', '["e2e-migration"]');
                await new Promise((resolve) => {
                    const req = indexedDB.open('kaona-create-autosave-v1', 1);
                    req.onupgradeneeded = () => req.result.createObjectStore('kv');
                    req.onsuccess = () => { const db = req.result; const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put({ probe: 'e2e' }, 'e2e-migration-probe'); tx.oncomplete = () => { db.close(); resolve(); }; };
                    req.onerror = () => resolve();
                });
                document.querySelector('[data-frame-tab="motion"]')?.click();
                const frame = await waitFor(() => document.getElementById('kaona-motion-studio'));
                window.__e2eStudioFrame = frame;
                const motionTabActive = document.querySelector('[data-frame-tab="motion"]')?.classList.contains('active') || false;
                // Le cadre naît sur un about:blank de même origine : attendre qu'il l'ait quitté avant
                // de vérifier que Frame ne le lit plus (assertion instable sinon).
                await waitFor(() => frame && frame.contentDocument === null, 20000);
                const rect = frame?.getBoundingClientRect();
                let hostReadsStudio = true;
                try { hostReadsStudio = Boolean(frame.contentWindow.document); } catch { hostReadsStudio = false; }
                return {
                    labels, motionBefore, sampleBefore, motionTabActive,
                    src: frame?.src || '',
                    sized: Boolean(rect && rect.width > 200 && rect.height > 200 && !frame.hidden),
                    sandbox: Array.from(frame?.sandbox || []).sort(),
                    allow: frame?.getAttribute('allow') || '',
                    contentDocumentNull: frame?.contentDocument === null,
                    hostReadsStudio,
                    hostBridgeGone: typeof window.kaonaFrameCreateHost === 'undefined',
                };
            })()
        `, 30000);
        const frameStudio = await cdp.studioEvaluate(`
            (async () => {
                const wait = (ms) => new Promise((r) => setTimeout(r, ms));
                const end = Date.now() + 90000;
                while (Date.now() < end) {
                    const root = document.getElementById('root');
                    if (root && root.innerHTML.length > 2000) break;
                    await wait(100);
                }
                const root = document.getElementById('root');
                if (!root || root.innerHTML.length <= 2000) {
                    return { step: 'studio-not-ready', readyState: document.readyState, rootLen: root?.innerHTML.length ?? -1, embedAttr: document.documentElement.getAttribute('data-kaona-embed'), body: (document.body?.innerText || '').slice(0, 300) };
                }
                let parentDom = 'lisible';
                try { void window.parent.document.title; } catch (e) { parentDom = e.name; }
                let parentHost = 'lisible';
                try { void window.parent.kaonaFrameCreateHost; } catch (e) { parentHost = e.name; }
                return {
                    step: 'ok',
                    origin: location.origin,
                    embed: document.documentElement.getAttribute('data-kaona-embed') || '',
                    bridge: Boolean(window.kaonaCreateDesktop?.embedded),
                    bridgeMethods: Object.keys(window.kaonaCreateDesktop || {}).sort(),
                    pickers: ['showSaveFilePicker', 'showOpenFilePicker', 'showDirectoryPicker'].map((k) => typeof window[k]),
                    brand: Array.from(document.querySelectorAll('.brand__name')).map((n) => n.textContent.trim()),
                    tauri: typeof window.__TAURI_INTERNALS__,
                    parentDom, parentHost,
                    migrated: localStorage.getItem('kaona-animate:migrated-v1'),
                    migratedLocal: localStorage.getItem('kaona:favEffects:v1'),
                    migratedIdb: await new Promise((resolve) => {
                        const req = indexedDB.open('kaona-create-autosave-v1', 1);
                        req.onsuccess = () => { const db = req.result; const r = db.transaction('kv').objectStore('kv').get('e2e-migration-probe'); r.onsuccess = () => { db.close(); resolve(r.result?.probe || null); }; r.onerror = () => resolve(null); };
                        req.onerror = () => resolve(null);
                    }),
                    canOpen: (() => { try { return Boolean(window.open('about:blank')); } catch { return false; } })(),
                };
            })()
        `, 120000); // navigateur de test sans GPU (SwiftShader) : le studio WebGL y est lent à démarrer
        const frameAfter = await cdp.evaluate(`
            (async () => {
                const wait = (ms) => new Promise((r) => setTimeout(r, ms));
                const waitFor = async (fn, ms = 6000) => {
                    const end = Date.now() + ms;
                    while (Date.now() < end) { const v = fn(); if (v) return v; await wait(60); }
                    return fn() || null;
                };
                const scriptsLoaded = (name) => performance.getEntriesByType('resource').some((e) => e.name.includes(name));
                const frame = window.__e2eStudioFrame;
                document.querySelector('[data-menu-toggle="plugins"]')?.click(); (await waitFor(() => document.querySelector('[data-menu-cmd="plugin-steal-the-look"]')))?.click();
                const sampleReady = Boolean(await waitFor(() => (document.getElementById('sample-drop') || document.getElementById('sample-build-btn')), 20000));
                const hiddenOnSample = Boolean(frame?.hidden);
                // Retour sur Motion : le même cadre réapparaît (projet et lecture conservés).
                document.querySelector('[data-frame-tab="motion"]')?.click();
                await wait(300);
                const sameFrame = document.getElementById('kaona-motion-studio') === frame && !frame.hidden;
                document.querySelector('[data-frame-tab="develop"]')?.click();
                await wait(250);
                return {
                    legacyLeftInFrame: localStorage.getItem('kaona:favEffects:v1'),
                    sampleReady, hiddenOnSample, sameFrame, hiddenOnDevelop: Boolean(frame?.hidden),
                    backToDevelop: Boolean(document.querySelector('.module-picker [data-module="develop"]')),
                    motionAfter: scriptsLoaded('create-workspace'),
                };
            })()
        `, 60000);
        const frameResult = { ...frameHost, ...frameStudio, ...frameAfter };
        assert.equal(frameStudio?.step, 'ok', `Studio Motion : ${JSON.stringify(frameResult)}`);
        assert.deepEqual(frameResult?.labels, ['develop', 'layers', 'motion'], 'Kaona Frame affiche 3 onglets Develop · Edit · Animate (Steal The Look est dans le menu Plugins)');
        assert.equal(frameResult?.motionBefore, false, 'Le studio Motion ne doit pas être chargé avant le clic sur son onglet');
        assert.equal(frameResult?.sampleBefore, false, 'Le bundle Sample ne doit pas être chargé avant le clic sur son onglet');
        assert.equal(frameResult?.motionTabActive, true, 'L’onglet Motion doit être actif');
        assert.equal(frameResult?.embed, 'frame', `Le studio Motion doit démarrer en mode Frame : ${JSON.stringify(frameResult)}`);
        assert.equal(frameResult?.bridge, true, 'Le pont Frame → studio (kaonaCreateDesktop) doit être posé');
        assert.ok(frameResult?.brand.every((b) => b === 'Animate'), `Le studio doit s’appeler Animate dans Frame : ${frameResult?.brand}`);
        assert.equal(frameResult?.sized, true, 'Le cadre du studio doit couvrir la zone de l’onglet');
        // Vraie frontière d'origine, dans les deux sens.
        assert.ok(frameResult.src.startsWith(`${STUDIO_ORIGIN}/`), `studio servi sur son origine : ${frameResult.src}`);
        assert.equal(frameResult.origin, STUDIO_ORIGIN, 'origine du studio');
        assert.equal(frameResult.contentDocumentNull, true, 'Frame ne lit plus le document du studio');
        assert.equal(frameResult.hostReadsStudio, false, 'Frame ne lit plus la fenêtre du studio');
        assert.equal(frameResult.hostBridgeGone, true, 'plus de window.kaonaFrameCreateHost');
        assert.equal(frameResult.parentDom, 'SecurityError', 'le studio ne lit plus la page de Frame');
        assert.equal(frameResult.parentHost, 'SecurityError', 'le studio n’atteint plus d’objet de Frame');
        assert.equal(frameResult.canOpen, false, 'le studio n’ouvre pas de fenêtre');
        // Navigateur seul : rien de Tauri n'arrive par le parent. L'IPC réel se vérifie dans
        // l'application (`npm run verify:ipc`), où wry injecte `__TAURI_INTERNALS__` sous Windows.
        assert.equal(frameResult.tauri, 'undefined', 'le studio ne reçoit pas __TAURI_INTERNALS__ de Frame');
        // Version web : pas d'écriture directe (l'export passe en mémoire puis par `saveDownload`) ;
        // sous Tauri s'y ajoutent chooseSaveFile et les flux, jamais readLocalFile ni revealInFolder.
        assert.deepEqual(frameResult.bridgeMethods, ['embedded', 'host', 'isDesktop', 'platform', 'setExportBusy', 'version'], 'pont limité au strict nécessaire');
        assert.deepEqual(frameResult.pickers, ['undefined', 'undefined', 'undefined'], 'sélecteurs de fichiers du navigateur masqués (refusés hors origine)');
        assert.equal(frameResult.migrated, '1', 'Reprise des données de la 2.4 faite une fois');
        assert.equal(frameResult.migratedLocal, '["e2e-migration"]', 'Reprise : localStorage du studio 2.4');
        assert.equal(frameResult.migratedIdb, 'e2e', 'Reprise : brouillon IndexedDB du studio 2.4');
        assert.equal(frameResult.legacyLeftInFrame, null, 'Reprise : clés du studio retirées du localStorage de Frame');
        assert.deepEqual(frameResult?.sandbox, ['allow-downloads', 'allow-forms', 'allow-modals', 'allow-same-origin', 'allow-scripts'], `jetons sandbox du studio : ${JSON.stringify(frameResult?.sandbox)}`);
        assert.ok(!frameResult?.allow.includes('clipboard-read'), 'plus de clipboard-read sur le cadre du studio');
        assert.equal(frameResult?.motionAfter, true, 'Le module Motion doit avoir été chargé après le clic');
        assert.equal(frameResult?.sampleReady, true, 'L’espace Sample ne s’est pas monté');
        assert.equal(frameResult?.hiddenOnSample, true, 'Le studio Motion doit être masqué sur Sample');
        assert.equal(frameResult?.sameFrame, true, 'Le studio Motion doit être conservé entre deux visites de l’onglet');
        assert.equal(frameResult?.hiddenOnDevelop, true, 'Le studio Motion doit être masqué sur Develop');
        assert.equal(frameResult?.backToDevelop, true, 'Le retour à Develop doit réafficher Bibliothèque / Développement / Tirage');
        console.log('  ✓ 4b. Kaona Frame : 3 onglets, studio Animate chargé au clic sur sa propre origine (ni Frame → studio, ni studio → Frame), conservé entre onglets');

        const showMotion = () => cdp.evaluate(`(async () => { document.querySelector('[data-frame-tab="motion"]')?.click(); await new Promise((r) => setTimeout(r, 150)); return true; })()`);
        const backToDevelopTab = () => cdp.evaluate(`(async () => { document.querySelector('[data-frame-tab="develop"]')?.click(); await new Promise((r) => setTimeout(r, 150)); return true; })()`);
        const STUDIO_WAIT = `const wait = (ms) => new Promise((r) => setTimeout(r, ms));
                const waitFor = async (fn, ms = 8000) => {
                    const end = Date.now() + ms;
                    while (Date.now() < end) { const v = fn(); if (v) return v; await wait(80); }
                    return fn();
                };
                const d = document;`;

        // 4b1. Studio Motion : la galerie de modèles s'ouvre sur un projet neuf ; un modèle pose ses calques
        await showMotion();
        const galleryResult = await cdp.studioEvaluate(`
            (async () => {
                ${STUDIO_WAIT}
                const gallery = await waitFor(() => d.querySelector('[data-motion-templates]'), 15000);
                if (!gallery) return { step: 'gallery-not-opened' };
                const cards = Array.from(gallery.querySelectorAll('[data-template]')).map((b) => b.dataset.template);
                gallery.querySelector('[data-template="detection-scan"]').click();
                const closed = await waitFor(() => !d.querySelector('[data-motion-templates]'));
                const hasDetection = await waitFor(() => d.querySelector('[data-detection-inspector]'));
                // Réouverture par le bouton « Modèles », puis fermeture (Échap).
                d.querySelector('[data-open-templates]')?.click();
                const reopened = Boolean(await waitFor(() => d.querySelector('[data-motion-templates]')));
                d.querySelector('[data-template-skip]')?.click();
                const closedAgain = Boolean(await waitFor(() => !d.querySelector('[data-motion-templates]')));
                return { step: 'ok', cards, closed: Boolean(closed), hasDetection: Boolean(hasDetection), reopened, closedAgain };
            })()
        `, 40000);
        await backToDevelopTab();
        assert.equal(galleryResult?.step, 'ok', `Galerie de modèles : ${JSON.stringify(galleryResult)}`);
        assert.ok(['blank', 'detection-scan', 'warm-crt', 'spectrum-tunnel'].every((id) => galleryResult.cards.includes(id)), `Modèles proposés : ${galleryResult.cards}`);
        assert.ok(galleryResult.closed && galleryResult.hasDetection, `Modèle appliqué : ${JSON.stringify(galleryResult)}`);
        assert.ok(galleryResult.reopened && galleryResult.closedAgain, 'Bouton Modèles : réouverture et fermeture');
        console.log('  ✓ 4b1. Studio Motion : galerie de modèles ouverte sur un projet neuf, modèle « Scan de détection » appliqué');

        // 4b2. Studio Motion : calque Détection posé sur un synthé GPU, rendu réel (relecture WebGL2)
        await showMotion();
        const detectResult = await cdp.studioEvaluate(`
            (async () => {
                ${STUDIO_WAIT}
                const errors = [];
                const onError = (e) => errors.push(String(e.message || e));
                window.addEventListener('error', onError);
                const origError = console.error;
                console.error = (...a) => { errors.push(a.map(String).join(' ')); origError.apply(console, a); };
                try {
                    const addBtn = await waitFor(() => d.querySelector('[data-add-layer="detection"]'), 15000);
                    if (!addBtn) return { step: 'no-add-button' };
                    d.querySelector('[data-add-layer="generator"]')?.click();
                    await wait(400);
                    addBtn.click();
                    const inspector = await waitFor(() => d.querySelector('[data-detection-inspector]'));
                    if (!inspector) return { step: 'no-inspector' };
                    // Quelques images de rendu avec le calque (lecture GPU de l'image en dessous).
                    await wait(2500);
                    const sliders = inspector.querySelectorAll('input[type="range"]').length;
                    const checks = inspector.querySelectorAll('input[type="checkbox"]').length;
                    const glErrors = errors.filter((m) => /webgl|readPixels|detection|GL_/i.test(m));
                    return { step: glErrors.length ? 'gl-errors' : 'ok', sliders, checks, glErrors };
                } finally {
                    console.error = origError;
                    window.removeEventListener('error', onError);
                }
            })()
        `, 45000);
        await backToDevelopTab();
        assert.equal(detectResult?.step, 'ok', `Calque Détection : ${JSON.stringify(detectResult)}`);
        assert.ok(detectResult.checks >= 2, 'Réglages Détection : étiquettes et liaisons');
        console.log('  ✓ 4b2. Studio Motion : calque Détection ajouté et rendu (relecture WebGL2 de l’image en dessous)');

        // 4b3. Studio Motion : vue Nodes ; relier la sortie d'un effet à l'entrée d'un autre change l'ordre
        await showMotion();
        const nodesResult = await cdp.studioEvaluate(`
            (async () => {
                ${STUDIO_WAIT}
                // Retour sur l'onglet Animate avec un projet rempli : la galerie se rouvre (message du pont).
                const galleryBack = await waitFor(() => d.querySelector('[data-motion-templates]'), 4000);
                if (!galleryBack) return { step: 'gallery-not-reopened-on-arrival' };
                d.querySelector('[data-template-skip]')?.click();
                d.querySelector('[data-toggle-nodes]')?.click();
                const graph = await waitFor(() => d.querySelector('[data-node-graph]'));
                if (!graph) return { step: 'no-graph' };
                await wait(300);
                const ids = () => Array.from(d.querySelectorAll('[data-node]')).map((n) => n.dataset.node).filter((id) => !id.startsWith('__'));
                const before = ids();
                if (before.length < 2) return { step: 'not-enough-effects', before };
                const first = before[0];
                const last = before[before.length - 1];
                const outPort = d.querySelector('[data-node-out="' + last + '"]');
                const inPort = d.querySelector('[data-node-in="' + first + '"]');
                const r1 = outPort.getBoundingClientRect();
                const r2 = inPort.getBoundingClientRect();
                const ev = (type, r) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
                outPort.dispatchEvent(ev('pointerdown', r1));
                outPort.dispatchEvent(ev('pointermove', r2));
                outPort.dispatchEvent(ev('pointerup', r2));
                const after = await waitFor(() => { const a = ids(); return a[a.length - 1] === first ? a : null; }, 4000);
                const cables = d.querySelectorAll('[data-node-graph] .kng-cable').length;
                d.querySelector('[data-node-close]')?.click();
                const closed = Boolean(await waitFor(() => !d.querySelector('[data-node-graph]')));
                return { step: after ? 'ok' : 'order-unchanged', before, after: after || ids(), cables, closed };
            })()
        `, 40000);
        await backToDevelopTab();
        assert.equal(nodesResult?.step, 'ok', `Vue Nodes : ${JSON.stringify(nodesResult)}`);
        assert.ok(nodesResult.cables >= nodesResult.before.length + 1, 'Un câble par lien de la chaîne');
        assert.equal(nodesResult.closed, true, 'La vue Nodes se ferme');
        console.log('  ✓ 4b3. Studio Motion : vue Nodes, un câble tiré d’une sortie vers une entrée réordonne les effets');

        // 4c. Studio Motion : un téléchargement du studio (vidéo, archive, sous-titres) revient à Frame,
        // par le pont : octets transférés, nom nettoyé, jamais un chemin choisi par le studio.
        await cdp.evaluate(`
            (() => {
                window.__e2eCaptured = [];
                window.__e2eOrigClick = HTMLAnchorElement.prototype.click;
                HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__e2eCaptured.push(this.download); return; } return window.__e2eOrigClick.call(this); };
                document.querySelector('[data-frame-tab="motion"]')?.click();
                return true;
            })()
        `);
        const studioClick = await cdp.studioEvaluate(`
            (async () => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], { type: 'video/mp4' }));
                a.download = '../..\\\\e2e-motion.mp4';
                a.click();
                // Requête hors liste et écriture sans dialogue : refusées par Frame.
                const refused = [];
                if (typeof window.kaonaCreateDesktop.openWriteStream !== 'function') refused.push('refusé');
                else try { await window.kaonaCreateDesktop.openWriteStream('C:/Windows/evil.mp4'); refused.push('accepté'); } catch (e) { refused.push('refusé'); }
                return { refused };
            })()
        `, 15000);
        const motionExport = await cdp.evaluate(`
            (async () => {
                const wait = (ms) => new Promise((r) => setTimeout(r, ms));
                try {
                    const end = Date.now() + 5000;
                    while (Date.now() < end && !window.__e2eCaptured.length) await wait(50);
                    document.querySelector('[data-frame-tab="develop"]')?.click();
                    await wait(200);
                    return { step: window.__e2eCaptured.length ? 'ok' : 'not-forwarded', captured: window.__e2eCaptured };
                } finally {
                    HTMLAnchorElement.prototype.click = window.__e2eOrigClick;
                }
            })()
        `, 15000);
        assert.equal(motionExport?.step, 'ok', `Téléchargement du studio Motion : ${JSON.stringify(motionExport)}`);
        assert.deepEqual(motionExport.captured, ['e2e-motion.mp4'], 'Nom de fichier nettoyé par Frame');
        assert.deepEqual(studioClick.refused, ['refusé'], 'pas d’écriture vers un chemin non choisi');
        console.log('  ✓ 4c. Studio Motion : un fichier exporté par le studio est remis à Frame par le pont (dialogue natif sous Tauri), un chemin imposé est refusé');

        // 4d. Sample : plus de labo audio (retiré), seulement les modes couleur
        const lot2bResult = await cdp.evaluate(`
            (async () => {
                const wait = (ms) => new Promise((r) => setTimeout(r, ms));
                const waitFor = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = fn(); if (v) return v; await wait(80); } return null; };
                document.querySelector('[data-menu-toggle="plugins"]')?.click(); (await waitFor(() => document.querySelector('[data-menu-cmd="plugin-steal-the-look"]')))?.click();
                const sampleModes = await waitFor(() => document.querySelector('[data-sample-mode="pair"]'));
                if (!sampleModes) return { step: 'no-sample-tab' };
                if (document.querySelector('[data-sample-mode="audio"]')) return { step: 'sample-audio-lab-still-present' };
                document.querySelector('[data-frame-tab="develop"]')?.click();
                await wait(150);
                return { step: 'ok' };
            })()
        `);
        assert.equal(lot2bResult?.step, 'ok', `Sample : ${JSON.stringify(lot2bResult)}`);
        console.log('  ✓ 4d. Sample : modes couleur seuls, sans labo audio');

        // 5. Ouverture de la Modale Paramètres (15 langues, Affiche vivante, Lancer au démarrage, Raccourcis & Bug en haut à droite)
        const settingsResult = await cdp.evaluate(`
            (async () => {
                document.getElementById('open-settings-btn')?.click();
                await new Promise((r) => setTimeout(r, 200));
                const langSelect = document.getElementById('settings-language-select');
                const optionValues = langSelect ? Array.from(langSelect.options).map((o) => o.value) : [];
                const modalText = document.querySelector('.modal-backdrop')?.textContent || '';
                const hasVersion231 = modalText.includes('2.4.1');
                const hasLivingCover = Boolean(document.getElementById('settings-living-cover-chk'));
                const hasLaunchStartup = Boolean(document.getElementById('settings-launch-startup-chk'));
                const hasShortcutsBtn = Boolean(document.getElementById('settings-open-shortcuts-btn'));
                const hasBugInSettingsHeader = Boolean(document.querySelector('.modal-header #open-bug-report-btn'));
                return {
                    optionCount: optionValues.length,
                    hasVersion231,
                    hasLivingCover,
                    hasLaunchStartup,
                    hasShortcutsBtn,
                    hasBugInSettingsHeader,
                };
            })()
        `);
        assert.equal(settingsResult?.optionCount, 16, 'Le sélecteur de langue doit compter 16 options (auto + 15 langues)');
        assert.equal(settingsResult?.hasVersion231, true, 'La modale Paramètres doit afficher la version 2.4.1');
        assert.equal(settingsResult?.hasLivingCover, true, 'La modale Paramètres doit proposer Affiche vivante');
        assert.equal(settingsResult?.hasLaunchStartup, true, 'La modale Paramètres doit proposer Lancer au démarrage');
        assert.equal(settingsResult?.hasShortcutsBtn, true, 'La modale Paramètres doit donner accès aux Raccourcis clavier');
        assert.equal(settingsResult?.hasBugInSettingsHeader, true, 'Le bouton Signaler un bug doit figurer en haut à droite des Paramètres');
        console.log('  ✓ 5. Modale Paramètres (15 langues, Thème, Affiche vivante, Démarrage, Raccourcis & Bug en-tête) vérifiée');

        // 5b. Interface en anglais : plus aucun texte français dans les Paramètres (textes, infobulles, options).
        const frenchLeft = await cdp.evaluate(`
            (() => {
                const root = document.querySelector('.modal-backdrop');
                if (!root) return ['(modale absente)'];
                const fr = /[éèêàçùôûœ«»]|\\b(les?|la|des?|du|une?|et|pour|avec|dans|sur|aux?|pur|nuit|Serveur|Raccourci|Compte|Courbe|Obsidienne|Noir|Or Kaona|Catalogue)\\b/i;
                const keep = (s) => { s = (s || '').replace(/\\s+/g, ' ').trim(); return s && fr.test(s) ? s : null; };
                const out = new Set();
                const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
                for (let n = walker.nextNode(); n; n = walker.nextNode()) {
                    if (n.parentElement?.closest('[data-no-i18n], script, style, #settings-language-select')) continue;
                    const s = keep(n.nodeValue); if (s) out.add(s);
                }
                for (const el of root.querySelectorAll('[title], [placeholder], [aria-label]')) {
                    for (const a of ['title', 'placeholder', 'aria-label']) { const s = keep(el.getAttribute(a)); if (s) out.add(a + ': ' + s); }
                }
                return [...out];
            })()
        `);
        assert.deepEqual(frenchLeft, [], `Paramètres en anglais : texte français restant ${JSON.stringify(frenchLeft)}`);
        console.log('  ✓ 5b. Paramètres en anglais : aucun texte français (textes, infobulles, options)');

        // 6. Ouverture de la Modale Signaler un bug / Report a Bug depuis l’en-tête Paramètres (5 catégories + v2.2.0) puis fermeture
        const bugResult = await cdp.evaluate(`
            (async () => {
                document.querySelector('.modal-header #open-bug-report-btn')?.click();
                await new Promise((r) => setTimeout(r, 180));
                const catSelect = document.getElementById('bug-category-select');
                const msgInput = document.getElementById('bug-message-input');
                const categories = catSelect ? Array.from(catSelect.options).map((o) => o.value) : [];
                const modalText = document.querySelector('.modal-backdrop')?.textContent || '';
                const hasV231 = modalText.includes('2.4.1');
                document.getElementById('modal-cancel-btn')?.click();
                await new Promise((r) => setTimeout(r, 100));
                const closed = !document.getElementById('bug-category-select');
                return { categories, hasMsgInput: Boolean(msgInput), hasV231, closed };
            })()
        `);
        assert.deepEqual(bugResult?.categories, ['bug', 'crash', 'ui', 'performance', 'other']);
        assert.equal(bugResult?.hasMsgInput, true);
        assert.equal(bugResult?.hasV231, true);
        assert.equal(bugResult?.closed, true);
        console.log('  ✓ 6. Modale Signaler un bug / Report a Bug (5 catégories · Kaonaia Alert Relay) vérifiée');

        // 7. Zéro exception JS non interceptée durant toute la session navigateur
        assert.equal(
            cdp.exceptions.length,
            0,
            `Exceptions JS non interceptées détectées : ${cdp.exceptions.join(' | ')}`,
        );
        console.log('  ✓ 7. Zéro exception JavaScript non interceptée (Runtime.exceptionThrown = 0)');
        console.log('\nSuccès : 10/10 étapes E2E navigateur réel passées avec succès.');
    } finally {
        if (cdp?.ws) {
            try { cdp.ws.close(); } catch { /* ignore */ }
        }
        for (const proc of [browserProc, previewProc]) {
            if (!proc?.pid) continue;
            try {
                if (process.platform === 'win32') {
                    spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
                } else {
                    proc.kill('SIGKILL');
                }
            } catch {
                // ignore
            }
        }
        await sleep(150);
        try {
            fs.rmSync(tmpProfileDir, { recursive: true, force: true });
        } catch {
            // ignore Windows file lock delay
        }
    }
}

main()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error('\nÉchec E2E :', err?.stack || err);
        process.exit(1);
    });
