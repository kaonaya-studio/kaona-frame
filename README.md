<p align="center">
  <img src="src-tauri/icons/128x128.png" alt="Kaona Frame" width="112" height="112">
</p>

<h1 align="center">Kaona Frame</h1>

<p align="center">
  Développer ses photos RAW, les retoucher en calques et les animer, dans une seule application de bureau.
</p>

<p align="center">
  <img alt="Windows | macOS | Ubuntu" src="https://img.shields.io/badge/plateformes-Windows%20%7C%20macOS%20%7C%20Ubuntu-2b2b2b?style=flat-square">
  <img alt="Tauri 2" src="https://img.shields.io/badge/Tauri-2-2b2b2b?style=flat-square">
  <img alt="Rust" src="https://img.shields.io/badge/Rust-backend-2b2b2b?style=flat-square">
  <img alt="WebGL2" src="https://img.shields.io/badge/WebGL2-GPU-2b2b2b?style=flat-square">
  <a href="LICENSE.md"><img alt="Licence FSL-1.1-ALv2" src="https://img.shields.io/badge/licence-FSL--1.1--ALv2-2b2b2b?style=flat-square"></a>
</p>

<p align="center">
  <img src="docs/screenshots/bibliotheque.webp" alt="Bibliothèque : grille des photos, filtres, catalogue et métadonnées" width="100%">
</p>

| Develop : réglages RAW sur le GPU | Edit : calques, masques et outils |
| --- | --- |
| ![Onglet Develop avec une mire de couleurs, looks et réglages de base](docs/screenshots/develop.webp) | ![Onglet Edit avec une mire ouverte en document à calques](docs/screenshots/edit.webp) |
| **Animate : projets animés à partir de modèles** | |
| ![Onglet Animate, choix d'un modèle de projet](docs/screenshots/animate.webp) | |

<sub>Captures prises avec des données de démonstration.</sub>

---

## Fonctions

- **Développer les RAW** en 14/16 bits sur le GPU : DNG, ProRAW, CR2/CR3, ARW, NEF, RAF, RW2, ORF, PEF.
- **Classer une bibliothèque** de dizaines de milliers de photos : notes, drapeaux, mots-clés, albums intelligents, import depuis une carte SD.
- **Retoucher en calques** 8, 16 ou 32 bits, avec masques, styles et objets dynamiques.
- **Ouvrir et enregistrer** les fichiers PSD, PSB, TIFF à calques, ORA, XCF, KRA, EXR et lire les réglages XMP.
- **Appliquer des looks** et des LUT `.cube`, ou recréer le rendu d'une photo de référence.
- **Animer** une image ou une vidéo à partir de modèles entièrement modifiables, puis l'exporter.
- **Travailler en 15 langues**, avec mises à jour signées.

## Installer

Téléchargez Kaona Frame pour Windows, macOS ou Ubuntu sur **[kaona.lucasmoreau.fr/frame](https://kaona.lucasmoreau.fr/frame)**.

### Compiler depuis le code

1. Installez [Node.js](https://nodejs.org) 22 ou plus récent et [Rust](https://rustup.rs) (sous Ubuntu, les dépendances système : `./scripts/release-ubuntu.sh --install-deps`).
2. `npm ci`
3. `npx tauri dev` pour lancer l'application, ou `node scripts/build-desktop.mjs` pour produire l'installeur de votre système.

## Développement

| Commande | Rôle |
| --- | --- |
| `npm run check` | Tests unitaires et d'intégration |
| `npm run build` | Build web de production dans `dist/` |
| `npm run test:e2e` | Tests de bout en bout dans un Chrome sans écran |
| `cargo check --manifest-path src-tauri/Cargo.toml` | Vérification du backend Rust |
| `node scripts/build-desktop.mjs` | Installeurs natifs de la plateforme courante |
| `sh scripts/gitleaks-pre-commit.sh --install` | Crochet facultatif : contrôle des secrets (gitleaks) avant chaque commit. La CI le fait de toute façon. |

## Licence

Kaona Frame est publié sous la [Functional Source License 1.1, ALv2 Future License](LICENSE.md).
Vous pouvez lire, modifier et utiliser le code, sauf pour proposer un produit concurrent ; chaque version passe sous licence Apache 2.0 deux ans après sa publication.
Le nom et le logo Kaona ne sont pas couverts par cette licence.

---

## English

**Kaona Frame** is a desktop app (Windows, macOS, Ubuntu) to develop RAW photos on the GPU, retouch them in layers and animate them.
It reads and writes PSD, PSB, layered TIFF, ORA, XCF, KRA and EXR files, and applies `.cube` LUTs.

- **Download:** [kaona.lucasmoreau.fr/frame](https://kaona.lucasmoreau.fr/frame)
- **Build:** Node.js 22+, Rust, then `npm ci` and `npx tauri dev`.
- **License:** [FSL-1.1-ALv2](LICENSE.md): free to use and modify except for a competing product; each release becomes Apache 2.0 two years after it ships. The Kaona name and logo are not licensed.
- **Security:** see [SECURITY.md](SECURITY.md). External pull requests are not accepted for now ([CONTRIBUTING.md](CONTRIBUTING.md)).
