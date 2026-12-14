// Pool de Web Workers Annulables pour Opérations Lourdes (45–100 MP & Fichiers Multi-Calques)
// Kaona Darkroom v2.2.0 — Permet d'exécuter les filtres lourds, déformations et encodages hors du thread
// principal tout en offrant un bouton « Annuler » instantané (`worker.terminate()`) et un repli Node.js.

import { executePixelOpSync } from '../workers/studio-pixel-worker.js';

let _workerInstance = null;
let _taskSeq = 1;
const _pendingTasks = new Map(); // id -> { resolve, reject, onProgress }

function makeAbortError(message = 'Opération annulée par l’utilisateur.') {
    const err = new Error(message);
    err.name = 'AbortError';
    return err;
}

function ensureStudioWorker() {
    if (_workerInstance) return _workerInstance;
    if (typeof Worker === 'undefined' || typeof window === 'undefined') return null;
    try {
        const w = new Worker(new URL('../workers/studio-pixel-worker.js', import.meta.url), {
            type: 'module',
        });
        w.onmessage = (event) => {
            const { id, type, percent, result, message } = event.data || {};
            const entry = _pendingTasks.get(id);
            if (!entry) return;
            if (type === 'progress') {
                entry.onProgress?.(percent);
                return;
            }
            _pendingTasks.delete(id);
            if (type === 'done') {
                entry.onProgress?.(100);
                entry.resolve(result);
            } else {
                entry.reject(new Error(message || 'Erreur Web Worker'));
            }
        };
        w.onerror = (err) => {
            const msg = err?.message || 'Erreur fatale du Web Worker Studio';
            for (const [, entry] of _pendingTasks.entries()) {
                entry.reject(new Error(msg));
            }
            _pendingTasks.clear();
            try { w.terminate(); } catch { /* ignore */ }
            _workerInstance = null;
        };
        _workerInstance = w;
        return w;
    } catch {
        return null;
    }
}

/**
 * Interrompt immédiatement toutes les tâches lourdes en cours en terminant le Worker matériel.
 * Le prochain appel recréera un Worker propre à la volée.
 */
export function cancelActiveStudioWorkerTasks() {
    const cancelledCount = _pendingTasks.size;
    if (_workerInstance) {
        try {
            _workerInstance.terminate();
        } catch {
            // ignore
        }
        _workerInstance = null;
    }
    for (const [, entry] of _pendingTasks.entries()) {
        entry.reject(makeAbortError());
    }
    _pendingTasks.clear();
    return cancelledCount;
}

export function hasActiveStudioWorkerTasks() {
    return _pendingTasks.size > 0;
}

/**
 * Exécute une opération pixel ou d'encodage lourd dans le Web Worker dédié (ou en synchrone sous Node.js).
 * Transfère automatiquement les `ArrayBuffer` listés dans `transfer` pour éviter toute copie mémoire.
 */
export function runStudioWorkerTask(op, payload = {}, { onProgress = null, signal = null, transfer = [] } = {}) {
    if (signal?.aborted) {
        return Promise.reject(makeAbortError());
    }

    const worker = ensureStudioWorker();
    if (!worker) {
        return new Promise((resolve, reject) => {
            try {
                onProgress?.(10);
                const res = executePixelOpSync(op, payload, onProgress);
                if (signal?.aborted) {
                    reject(makeAbortError());
                    return;
                }
                onProgress?.(100);
                resolve(res);
            } catch (err) {
                reject(err);
            }
        });
    }

    const id = `wtask_${_taskSeq++}_${Date.now()}`;
    return new Promise((resolve, reject) => {
        const onAbort = () => {
            if (_pendingTasks.has(id)) {
                cancelActiveStudioWorkerTasks();
            }
        };
        if (signal) {
            signal.addEventListener('abort', onAbort, { once: true });
        }

        _pendingTasks.set(id, {
            onProgress,
            resolve: (val) => {
                if (signal) signal.removeEventListener('abort', onAbort);
                resolve(val);
            },
            reject: (err) => {
                if (signal) signal.removeEventListener('abort', onAbort);
                reject(err);
            },
        });

        worker.postMessage({ id, op, payload }, transfer);
    });
}
