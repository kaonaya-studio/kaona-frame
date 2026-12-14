import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';

// Dans Kaona Frame, `public/frame-embed.js` relie d'abord le studio à Frame (pont par messages,
// reprise unique des données de la 2.4, langue et garde-fous) : l'application n'est chargée
// qu'ensuite, pour que ses modules lisent déjà le bon stockage et le bon `kaonaCreateDesktop`.
async function boot() {
    try {
        await window.__kaonaFrameReady;
    } catch {
        // démarrage web
    }
    try {
        const savedTheme = window.localStorage.getItem('kaona:theme');
        if (savedTheme === 'oled' || savedTheme === 'warm') {
            document.documentElement.setAttribute('data-theme', savedTheme);
        }
    } catch {
        // Ignore storage access errors
    }
    const { default: App } = await import('./App.jsx');
    createRoot(document.getElementById('root')).render(<App />);
}

boot();
