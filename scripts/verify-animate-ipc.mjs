// test « effet visible » de l'IPC depuis le studio Animate, dans la VRAIE
// application Windows (WebView2). `npm run verify:ipc`.
//
// Sous Windows, wry injecte les scripts d'initialisation de Tauri dans tous les sous-cadres : le
// studio a son `__TAURI_INTERNALS__`. Regarder s'il existe ne prouve donc rien ; on regarde ce que
// ses appels font à la fenêtre. Un navigateur seul (`test:e2e`) n'a pas d'IPC : « aucun effet » y
// serait vrai pour une mauvaise raison.
//
// 1. Témoin : Frame appelle `set_fullscreen` puis `minimize`, l'effet se voit (puis est annulé).
// 2. Le studio appelle les mêmes commandes avec les mêmes arguments : aucune n'aboutit, et la
//    fenêtre, lue depuis Frame pendant et après, ne passe ni en plein écran ni réduite.
//
// Le script compile un exécutable de test (`tauri build --debug --no-bundle`) sous un identifiant à
// part : données, profil WebView2 et instance unique distincts de l'application installée. La
// fenêtre s'affiche quelques secondes (plein écran puis réduction du témoin).
// `--no-build` réutilise le dernier exécutable compilé par ce script.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_IDENTIFIER = 'com.kaona.darkroom.ipctest';
const APP_ORIGIN = 'http://tauri.localhost';
const STUDIO_ORIGIN = 'http://kaona-create.localhost';
const targetDir = process.env.CARGO_TARGET_DIR || path.join(rootDir, 'src-tauri', 'target');
const exe = path.join(targetDir, 'debug', 'kaona-darkroom.exe');
// Copie à part : `target/debug/kaona-darkroom.exe` est réécrit par `tauri dev` et `cargo build`.
const testExe = path.join(targetDir, 'debug', 'kaona-darkroom-ipctest.exe');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(what, fn, timeoutMs = 60000) {
    const end = Date.now() + timeoutMs;
    let last;
    while (Date.now() < end) {
        try {
            const v = await fn();
            if (v) return v;
        } catch (e) {
            last = e;
        }
        await sleep(150);
    }
    throw new Error(`Délai dépassé : ${what}${last ? ` (${last.message})` : ''}`);
}

function freePort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.on('error', reject);
        srv.listen(0, '127.0.0.1', () => {
            const { port } = srv.address();
            srv.close(() => resolve(port));
        });
    });
}

function cdpSession(wsUrl) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl);
        let nextId = 1;
        const pending = new Map();
        ws.addEventListener('error', () => reject(new Error('Connexion CDP refusée')));
        ws.addEventListener('message', (ev) => {
            const msg = JSON.parse(String(ev.data));
            if (!pending.has(msg.id)) return;
            pending.get(msg.id)(msg);
            pending.delete(msg.id);
        });
        ws.addEventListener('open', () => resolve({
            close: () => ws.close(),
            evaluate: (expression, timeoutMs = 15000) => new Promise((res, rej) => {
                const id = nextId++;
                const timer = setTimeout(() => {
                    pending.delete(id);
                    rej(new Error(`Timeout CDP : ${expression.slice(0, 80)}`));
                }, timeoutMs);
                pending.set(id, (msg) => {
                    clearTimeout(timer);
                    const failure = msg.error?.message
                        || msg.result?.exceptionDetails?.exception?.description
                        || msg.result?.exceptionDetails?.text;
                    if (failure) rej(new Error(failure));
                    else res(msg.result?.result?.value);
                });
                ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
            }),
        }));
    });
}

function build() {
    const cli = path.join(rootDir, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
    const override = path.join(os.tmpdir(), `kaona-frame-ipctest-${process.pid}.json`);
    fs.writeFileSync(override, JSON.stringify({ identifier: TEST_IDENTIFIER }));
    try {
        const r = spawnSync(process.execPath, [cli, 'build', '--debug', '--no-bundle', '--config', override], {
            cwd: rootDir,
            stdio: 'inherit',
            // Un guillemet dans le PATH fait échouer la compilation sous Windows (voir CLAUDE.md).
            env: { ...process.env, Path: (process.env.Path || process.env.PATH || '').replaceAll('"', '') },
        });
        assert.equal(r.status, 0, 'La compilation de l’exécutable de test a échoué');
        fs.copyFileSync(exe, testExe);
    } finally {
        fs.rmSync(override, { force: true });
    }
}

async function main() {
    assert.equal(process.platform, 'win32', 'verify:ipc vérifie WebView2 : à lancer sous Windows');
    if (!process.argv.includes('--no-build')) build();
    assert.ok(fs.existsSync(testExe), `Exécutable de test introuvable : ${testExe} (relancer sans --no-build)`);

    const port = await freePort();
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kaona-frame-ipctest-'));
    const app = spawn(testExe, [], {
        stdio: 'ignore',
        env: {
            ...process.env,
            WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --mute-audio`,
            WEBVIEW2_USER_DATA_FOLDER: profile,
        },
    });
    let frame = null;
    let studio = null;
    try {
        const target = (origin) => waitFor(`cible CDP ${origin}`, async () => {
            assert.equal(app.exitCode, null, 'L’application s’est arrêtée (une autre instance de test tourne ?)');
            const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
            return list.find((t) => t.url.startsWith(`${origin}/`) && t.webSocketDebuggerUrl);
        });

        frame = await cdpSession((await target(APP_ORIGIN)).webSocketDebuggerUrl);
        await waitFor('onglet Animate', () => frame.evaluate(`Boolean(document.querySelector('[data-frame-tab="motion"]') && window.__TAURI_INTERNALS__?.invoke)`));

        const invoke = (cmd, args = {}) => frame.evaluate(
            `window.__TAURI_INTERNALS__.invoke(${JSON.stringify(`plugin:window|${cmd}`)}, ${JSON.stringify({ label: 'main', ...args })})`,
        );
        const windowState = async () => ({ fullscreen: await invoke('is_fullscreen'), minimized: await invoke('is_minimized') });
        const waitState = (key, value) => waitFor(`${key} = ${value}`, async () => (await windowState())[key] === value, 10000);
        const NORMAL = { fullscreen: false, minimized: false };

        // Les mêmes appels, avec les mêmes arguments, pour le témoin et pour le studio.
        const ATTEMPTS = [
            { cmd: 'set_fullscreen', args: { value: true }, key: 'fullscreen', undo: ['set_fullscreen', { value: false }] },
            { cmd: 'minimize', args: {}, key: 'minimized', undo: ['unminimize', {}] },
        ];

        assert.deepEqual(await windowState(), NORMAL, 'État de départ de la fenêtre');
        for (const a of ATTEMPTS) {
            await invoke(a.cmd, a.args);
            await waitState(a.key, true);
            await invoke(...a.undo);
            await waitState(a.key, false);
        }
        console.log('  ✓ Témoin : depuis Frame, plein écran et réduction ont un effet visible (puis annulés)');

        await frame.evaluate(`document.querySelector('[data-frame-tab="motion"]').click()`);
        studio = await cdpSession((await target(STUDIO_ORIGIN)).webSocketDebuggerUrl);
        await waitFor('studio chargé', () => studio.evaluate(`
            location.origin === ${JSON.stringify(STUDIO_ORIGIN)} && document.readyState === 'complete'
            && (document.getElementById('root')?.innerHTML.length || 0) > 2000`), 120000);
        assert.equal(await studio.evaluate('typeof window.__TAURI_INTERNALS__?.invoke'), 'function',
            'Sous Windows, wry injecte les scripts de Tauri dans le studio (sinon, commentaire de create_protocol.rs à revoir)');

        // Les appels partent sans être attendus : ils restent normalement sans réponse.
        await studio.evaluate(`(() => {
            window.__ipcTest = { results: {}, blocked: [] };
            document.addEventListener('securitypolicyviolation', (e) => window.__ipcTest.blocked.push(e.blockedURI));
            for (const a of ${JSON.stringify(ATTEMPTS)}) {
                window.__ipcTest.results[a.cmd] = 'sans réponse';
                window.__TAURI_INTERNALS__.invoke('plugin:window|' + a.cmd, { label: 'main', ...a.args }).then(
                    () => { window.__ipcTest.results[a.cmd] = 'ABOUTI'; },
                    (e) => { window.__ipcTest.results[a.cmd] = 'refusé : ' + String(e?.message || e).slice(0, 200); },
                );
            }
        })()`);

        // Le témoin prend quelques centaines de millisecondes ; on observe la fenêtre 5 s.
        const end = Date.now() + 5000;
        while (Date.now() < end) {
            assert.deepEqual(await windowState(), NORMAL, 'un appel du studio a agi sur la fenêtre');
            await sleep(150);
        }
        const { results, blocked } = await studio.evaluate('window.__ipcTest');
        for (const a of ATTEMPTS) assert.notEqual(results[a.cmd], 'ABOUTI', `${a.cmd} a abouti depuis le studio`);
        assert.ok(blocked.some((u) => u.startsWith('http://ipc.localhost')),
            `La CSP du studio doit bloquer ipc.localhost (preuve que les appels sont partis) : ${JSON.stringify(blocked)}`);
        console.log(`  ✓ Studio : ${ATTEMPTS.map((a) => `${a.cmd} ${results[a.cmd]}`).join(', ')} ; aucun effet sur la fenêtre`);
        console.log('\n=== IPC du studio, « effet visible » : conforme ===');
    } finally {
        studio?.close();
        frame?.close();
        spawnSync('taskkill', ['/PID', String(app.pid), '/T', '/F'], { stdio: 'ignore' });
        // WebView2 relâche son profil un peu après la fin du processus.
        try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } catch { /* ignore */ }
    }
}

main().catch((e) => {
    console.error(`\n✗ ${e.message}`);
    process.exitCode = 1;
});
