import { defineConfig } from 'vite';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
    clearScreen: false,
    server: {
        port: 1425,
        strictPort: true,
        host: host || false,
        hmr: host ? { protocol: 'ws', host, port: 1426 } : undefined,
        watch: { ignored: ['**/src-tauri/**'] },
    },
    envPrefix: ['VITE_', 'TAURI_ENV_*'],
    build: {
        target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'safari15',
        minify: process.env.TAURI_ENV_DEBUG ? false : 'esbuild',
        sourcemap: !!process.env.TAURI_ENV_DEBUG,
        chunkSizeWarningLimit: 650,
        rollupOptions: {
            output: {
                manualChunks(id) {
                    const norm = id.replace(/\\/g, '/');
                    // Kaona Frame : le multiplexeur vidéo de Motion ne doit pas peser sur le démarrage.
                    if (norm.includes('node_modules/mediabunny')) {
                        return 'motion-mediabunny';
                    }
                    if (norm.includes('node_modules')) {
                        return 'vendor';
                    }
                    if (norm.includes('/src/studio/layer-studio.js')) {
                        return 'studio-core';
                    }
                    if (norm.includes('/src/studio/psd-codec.js') || norm.includes('/src/hosts/tiff-writer.js')) {
                        return 'psd-codec';
                    }
                    if (norm.includes('/src/studio/pro-studio-foundation.js') || norm.includes('/src/studio/studio-webgl-compositor.js')) {
                        return 'studio-foundation';
                    }
                    if (
                        norm.includes('/src/studio/studio-pro-v21.js')
                        || norm.includes('/src/workers/studio-pixel-worker.js')
                        || norm.includes('/src/services/worker-pool.js')
                    ) {
                        return 'studio-v21';
                    }
                    if (
                        norm.includes('/src/studio/psd-pro-extensions.js')
                        || norm.includes('/src/studio/multi-format-codecs.js')
                        || norm.includes('/src/studio/studio-pro-tools.js')
                    ) {
                        return 'studio-pro';
                    }
                    if (
                        norm.includes('/src/services/color-cinema.js')
                        || norm.includes('/src/services/assistants-engine.js')
                        || norm.includes('/src/services/develop-pro-modules.js')
                    ) {
                        return 'cinema-pro';
                    }
                    if (
                        norm.includes('/src/services/pro-catalog-hdr.js')
                        || norm.includes('/src/services/develop-pro-v21.js')
                    ) {
                        return 'catalog-hdr';
                    }
                    if (
                        norm.includes('/src/render/lens-profiles-db.js')
                        || norm.includes('/src/render/local-masks-engine.js')
                    ) {
                        return 'render-v2';
                    }
                    if (norm.includes('/src/render/gpu-pipeline.js')) {
                        return 'gpu-engine';
                    }
                    if (norm.includes('/src/services/i18n.js')) {
                        return 'i18n-pack';
                    }
                    if (
                        norm.includes('/src/ui/modals.js')
                        || norm.includes('/src/ui/v21-dialogs.js')
                        || norm.includes('/src/ui/unified-menubar.js')
                    ) {
                        return 'ui-modals';
                    }
                    return undefined;
                },
            },
        },
    },
});
