import assert from 'node:assert/strict';
import test from 'node:test';
import { translateUiText as translate } from '../src/services/i18n.js';

const languages = ['en', 'fr', 'es', 'de', 'it', 'pt', 'ja', 'ko', 'zh', 'nl', 'pl', 'tr', 'ru', 'ar', 'sv'];

test('Library labels preserve icons, numbers and query syntax', () => {
    assert.equal(translate('⚑ Photos retenues (Picks)'), '⚑ Flagged picks');
    assert.equal(translate('1/125 s à f / 4', 'en'), '1/125 s at f / 4');
    assert.equal(translate('Temp. BB (5500 K)', 'en'), 'WB temp. (5500 K)');
    for (const lang of languages) {
        for (const source of [
            'FILTRE DE BIBLIOTHÈQUE :', 'Heure de capture', '★ Photographies 5 étoiles',
            '✕ Photos rejetées (X)', 'DÉVELOPPEMENT RAPIDE', 'Par défaut (Réglages actuels)',
            'Couleur standard / Kaona Neutre', '✦ Projets multi-calques (.PSD)',
        ]) {
            const result = translate(source, lang);
            assert.equal(result === source, lang === 'fr', lang + ' ' + source);
            if (lang !== 'fr') assert.doesNotMatch(result, /Projets|actuels|Neutre/);
        }
        const query = translate('Texte ou requête (rating:>=4 iso:>800 camera:sony)…', lang);
        assert.ok(query.endsWith('(rating:>=4 iso:>800 camera:sony)…'));
    }
});

test('Only complete phrases and recognized templates are translated', () => {
    const unknown = '  Projets avec plusieurs calques et Réglages  ';
    assert.equal(translate(unknown, 'de'), unknown);
    assert.equal(translate('📂 Ouvrir .PSD…', 'ja'), '📂 .PSD を開く…');
    assert.equal(translate('Ouverture de « Couleur » depuis la Chambre Noire', 'de'),
        '„Couleur“ aus der Dunkelkammer geöffnet');
});

test('Arabic controls, preferences, layers and export use Arabic labels', () => {
    for (const label of [
        'HISTOGRAMME', 'NAVIGATION', 'Traitement :', 'Température', 'Teinte', 'Exposition',
        'Dosage Preset', 'Copier', 'Sélectif…', 'Coller', 'Gris foncé', 'CALQUES (3)',
        'IA, Filtres & Sélection', 'Thème Visuel Kaona Suite', 'Enregistrer les préférences',
        'v1.2.3 — Rechercher une mise à jour', 'Format de fichier', 'Qualité JPEG :',
        'Dossier de destination', 'Choisir…', 'Écrire un fichier', 'à côté',
    ]) assert.match(translate(label, 'ar'), /\p{Script=Arabic}/u, label);
});
