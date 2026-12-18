import { defineConfig, transformWithEsbuild } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

export default defineConfig({
    base: './',
    // `.env.local` est à la racine du dépôt (avec celui de Kaona Frame).
    envDir: path.resolve(import.meta.dirname, '..'),
    plugins: [
        {
            name: 'treat-js-files-as-jsx',
            async transform(code, id) {
                if (!id.match(/src[\\/].*\.js$/)) return null;
                return transformWithEsbuild(code, id, {
                    loader: 'jsx',
                    jsx: 'automatic',
                });
            },
        },
        react(),
        tailwindcss(),
    ],
    optimizeDeps: {
        force: true,
        esbuildOptions: {
            loader: {
                '.js': 'jsx',
            },
        },
    },
    resolve: {
        alias: {
            '@': path.resolve(import.meta.dirname, './src'),
        },
    },
    worker: {
        format: 'es',
    },
    build: {
        target: 'esnext',
        // Construit à côté de Kaona Frame : servi tel quel sous /create/ et chargé par l'onglet Motion.
        outDir: '../public/create',
        emptyOutDir: true,
        rollupOptions: {
            output: {
                manualChunks(id) {
                    const norm = id.replace(/\\/g, '/');
                    if (norm.includes('/node_modules/react/') || norm.includes('/node_modules/react-dom/') || norm.includes('/node_modules/scheduler/')) {
                        return 'vendor-react';
                    }
                    if (norm.includes('/node_modules/mediabunny')) {
                        return 'vendor-mediabunny';
                    }
                    if (norm.includes('/node_modules/@huggingface/') || norm.includes('/node_modules/onnxruntime')) {
                        return 'vendor-ai';
                    }
                    if (norm.endsWith('/emptyheaded/i18nCatalog.js')) {
                        return 'i18n-catalog';
                    }
                    if (
                        norm.endsWith('/emptyheaded/audioEngine.js')
                        || norm.endsWith('/emptyheaded/audioStudioEffects.js')
                        || norm.endsWith('/emptyheaded/stemSeparator.js')
                        || norm.endsWith('/emptyheaded/videoAudioExtractor.js')
                    ) {
                        return 'studio-audio';
                    }
                    if (
                        norm.endsWith('/emptyheaded/engine.js')
                        || norm.endsWith('/emptyheaded/effects.js')
                        || norm.endsWith('/emptyheaded/model3dEngine.js')
                    ) {
                        return 'studio-webgl';
                    }
                    if (
                        norm.endsWith('/emptyheaded/StudioV17Panels.js')
                        || norm.endsWith('/emptyheaded/StudioV18Panels.js')
                        || norm.endsWith('/emptyheaded/StudioV19Panels.js')
                        || norm.endsWith('/emptyheaded/StudioV20Panels.js')
                        || norm.endsWith('/emptyheaded/StudioProControls.js')
                        || norm.endsWith('/emptyheaded/StudioCommandModals.js')
                        || norm.endsWith('/emptyheaded/ScopesMonitor.js')
                        || norm.endsWith('/emptyheaded/TimelineDrawer.js')
                    ) {
                        return 'studio-panels';
                    }
                    return undefined;
                },
            },
        },
    },
});
