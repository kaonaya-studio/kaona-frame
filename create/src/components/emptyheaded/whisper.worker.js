// =============================================================================
// whisper.worker.js — Chantier #5 (Kaona Create v1.9)
// Worker IA autonome pour la transcription vocale Whisper (WebGPU / WASM SIMD)
// mot-par-mot, sans bloquer l'interface 60 fps du Studio.
// Transformers.js v3 et le runtime ONNX sont embarqués dans l'application : aucun
// code n'est téléchargé à l'exécution. Seuls les poids du modèle (des données)
// viennent de huggingface.co au premier usage, puis restent en cache local.
// =============================================================================

import { pipeline, env } from '@huggingface/transformers';
// Même version que le runtime embarqué par le bundle (onnxruntime-web, dépendance de Transformers.js).
import ortWasmUrl from '../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm?url';

// Sans ce réglage, Transformers.js irait chercher le runtime ONNX sur cdn.jsdelivr.net.
env.backends.onnx.wasm.wasmPaths = { wasm: new URL(ortWasmUrl, import.meta.url).href };

let cachedPipeline = null;
let cachedModelId = null;

async function loadTransformersModule() {
    return { pipeline, env };
}

async function getWhisperTranscriber(modelSize = 'tiny', onProgress) {
    const modelId = modelSize === 'base' ? 'Xenova/whisper-base' : 'Xenova/whisper-tiny';
    if (cachedPipeline && cachedModelId === modelId) return cachedPipeline;

    onProgress?.({ stage: 'Chargement du runtime IA Whisper…', progress: 0.05 });
    const { pipeline, env } = await loadTransformersModule();
    if (env) {
        env.allowLocalModels = false;
        env.useBrowserCache = true;
    }

    // Prefer WebGPU if available in worker, otherwise WASM SIMD
    let device = 'wasm';
    try {
        if (typeof navigator !== 'undefined' && navigator.gpu) {
            const adapter = await navigator.gpu.requestAdapter();
            if (adapter) device = 'webgpu';
        }
    } catch {
        device = 'wasm';
    }

    cachedPipeline = await pipeline('automatic-speech-recognition', modelId, {
        device,
        dtype: device === 'webgpu' ? 'fp32' : 'q8',
        progress_callback: (info) => {
            if (info?.status === 'progress' && Number.isFinite(info?.progress)) {
                onProgress?.({
                    stage: `Téléchargement modèle Whisper (${Math.round(info.progress)}%)…`,
                    progress: 0.08 + (info.progress / 100) * 0.45,
                });
            }
        },
    });
    cachedModelId = modelId;
    return cachedPipeline;
}

self.onmessage = async (e) => {
    const msg = e.data || {};
    if (msg.type !== 'transcribe') return;
    const { id, pcm16k, language = 'auto', modelSize = 'tiny' } = msg;

    try {
        const audio = pcm16k instanceof Float32Array ? pcm16k : new Float32Array(pcm16k || 0);
        const transcriber = await getWhisperTranscriber(modelSize, (prog) => {
            self.postMessage({ type: 'progress', id, ...prog });
        });

        self.postMessage({ type: 'progress', id, stage: 'Transcription vocale mot-par-mot en cours…', progress: 0.58 });

        const opts = {
            chunk_length_s: 28,
            stride_length_s: 5,
            return_timestamps: 'word',
            task: 'transcribe',
        };
        if (language && language !== 'auto') {
            opts.language = language;
        }

        const output = await transcriber(audio, opts);
        self.postMessage({ type: 'done', id, output });
    } catch (err) {
        self.postMessage({
            type: 'error',
            id,
            message: err?.message || String(err),
        });
    }
};
