// Web Worker Dédié aux Calculs Pixels Pleine Définition 45–100 MP & Encodages Binaires (.PSD / .PSB / .TIFF)
// Kaona Darkroom v2.2.0 — Exécution hors thread UI avec ArrayBuffers transférables et annulation instantanée.

import {
    applyFilterGalleryEffectRgba,
    applyBlurGalleryRgba,
    applyPinWarpRgba,
    applyCylinderWarpRgba,
    resampleImageRgba,
} from '../studio/studio-pro-v21.js';
import { encodePsdDocument, decodePsdDocument } from '../studio/psd-codec.js';
import { encodeMultiLayerTiffBytes } from '../hosts/tiff-writer.js';

export function executePixelOpSync(op, payload = {}, reportProgress = null) {
    reportProgress?.(12);
    switch (op) {
        case 'filter-gallery': {
            const src = new Uint8ClampedArray(payload.rgbaBuffer);
            const mask = payload.maskBuffer ? new Uint8Array(payload.maskBuffer) : null;
            reportProgress?.(35);
            const out = applyFilterGalleryEffectRgba(
                src,
                payload.width,
                payload.height,
                payload.effectId,
                payload.params || {},
                mask,
            );
            reportProgress?.(95);
            return { rgbaBuffer: out.buffer, width: payload.width, height: payload.height };
        }
        case 'blur-gallery': {
            const src = new Uint8ClampedArray(payload.rgbaBuffer);
            reportProgress?.(35);
            const out = applyBlurGalleryRgba(src, payload.width, payload.height, payload.params || {});
            reportProgress?.(95);
            return { rgbaBuffer: out.buffer, width: payload.width, height: payload.height };
        }
        case 'puppet-warp': {
            const src = new Uint8ClampedArray(payload.rgbaBuffer);
            reportProgress?.(35);
            const out = applyPinWarpRgba(src, payload.width, payload.height, payload.pins || []);
            reportProgress?.(95);
            return { rgbaBuffer: out.buffer, width: payload.width, height: payload.height };
        }
        case 'cylinder-warp': {
            const src = new Uint8ClampedArray(payload.rgbaBuffer);
            reportProgress?.(35);
            const out = applyCylinderWarpRgba(src, payload.width, payload.height, payload.params || {});
            reportProgress?.(95);
            return { rgbaBuffer: out.buffer, width: payload.width, height: payload.height };
        }
        case 'resample-image': {
            const src = new Uint8ClampedArray(payload.rgbaBuffer);
            reportProgress?.(30);
            const out = resampleImageRgba(
                src,
                payload.srcWidth,
                payload.srcHeight,
                payload.dstWidth,
                payload.dstHeight,
                payload.method || 'bicubic-smooth',
            );
            reportProgress?.(95);
            return { rgbaBuffer: out.buffer, width: payload.dstWidth, height: payload.dstHeight };
        }
        case 'psd-encode': {
            reportProgress?.(25);
            const bytes = encodePsdDocument(payload.docSpec);
            reportProgress?.(95);
            return { bytesBuffer: bytes.buffer };
        }
        case 'psd-decode': {
            // Ouverture d'un .PSD / .PSB hors du fil principal ; les pixels repartent sans copie.
            reportProgress?.(20);
            const doc = decodePsdDocument(new Uint8Array(payload.bytesBuffer));
            reportProgress?.(95);
            const transfer = new Set();
            const take = (arr) => { if (arr && arr.buffer instanceof ArrayBuffer) transfer.add(arr.buffer); };
            for (const l of doc?.layers || []) { take(l.rgba); take(l.maskAlpha); }
            for (const r of doc?.smartResources || []) take(r.rgba);
            take(doc?.compositeRgba);
            return { doc, __transfer: [...transfer] };
        }
        case 'tiff-multilayer-encode': {
            reportProgress?.(25);
            const bytes = encodeMultiLayerTiffBytes(payload.tiffSpec);
            reportProgress?.(95);
            return { bytesBuffer: bytes.buffer };
        }
        default:
            throw new Error(`Opération Worker inconnue : ${String(op)}`);
    }
}

const isDedicatedWorkerScope =
    typeof self !== 'undefined' &&
    typeof self.postMessage === 'function' &&
    typeof document === 'undefined' &&
    typeof window === 'undefined';

if (isDedicatedWorkerScope) {
    self.onmessage = (event) => {
        const { id, op, payload } = event.data || {};
        if (!id) return;
        try {
            const result = executePixelOpSync(op, payload, (percent) => {
                self.postMessage({ id, type: 'progress', percent });
            });
            const transfer = [];
            if (result?.rgbaBuffer instanceof ArrayBuffer) transfer.push(result.rgbaBuffer);
            if (result?.bytesBuffer instanceof ArrayBuffer) transfer.push(result.bytesBuffer);
            if (Array.isArray(result?.__transfer)) {
                for (const b of result.__transfer) if (b instanceof ArrayBuffer && !transfer.includes(b)) transfer.push(b);
                delete result.__transfer;
            }
            self.postMessage({ id, type: 'done', result }, transfer);
        } catch (err) {
            self.postMessage({
                id,
                type: 'error',
                message: err?.message ? String(err.message) : String(err),
            });
        }
    };
}
