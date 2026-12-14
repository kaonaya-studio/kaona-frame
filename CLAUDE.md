# CLAUDE.md — Kaona Frame

Guide technique pour intervenir sur ce dépôt (application Tauri 2 : interface web en JavaScript, backend Rust, studio Animate dans `create/`).

## Structure

- `src/` : interface de Kaona Frame (`main.js`, `frame/` onglets Develop · Edit · Animate et plugin Steal The Look, `render/` pipeline WebGL2, `studio/` calques et PSD, `hosts/` accès aux fichiers, `services/`, `ui/`, `styles/`, `workers/`).
- `create/` : studio Animate, application Vite à part, servie dans l'appli sur sa propre origine (`kaona-create`).
- `src-tauri/` : backend Rust (Tauri 2), capacités et permissions, installeurs (NSIS, MSIX, macOS).
- `scripts/` : tests (`check.mjs`, `e2e-ui.mjs`, `verify-*.mjs`), installeurs, signature et publication des mises à jour.
- `vendor/kaona-kit/` : Kaona Kit, copié sans modification depuis son dépôt d'origine.

## Commandes

```sh
npm ci
npm run check        # tests unitaires et d'intégration (scripts/check.mjs)
npm run build        # build web de production dans dist/
npm run test:e2e     # bout en bout dans un Chrome / Edge sans écran, shaders WebGL2 compilés pour de vrai
npm run verify:motion  # après npm run build : gestes et animations du Kaona Kit
cargo check --manifest-path src-tauri/Cargo.toml
node scripts/build-desktop.mjs   # installeurs natifs de la plateforme courante
```

- Serveur de développement : `npm run dev` (port 1425, rechargement à chaud sur 1426) ou `npx tauri dev`.
- `npm run verify:ipc` (Windows seulement, hors CI) vérifie dans la vraie application que le studio Animate n'a accès à aucune commande de fenêtre ; à lancer après un changement de Tauri, de `src-tauri/animate-csp.json` ou du protocole `kaona-create`.
- Sous Windows, un guillemet dans le `PATH` fait échouer `npm` et `cargo` ; pour l'enlever de la session : `$env:Path = $env:Path -replace '"',''`.

## Conventions

- Chaque fonctionnalité ou correction ajoute ou met à jour une suite dans `scripts/check.mjs` ; les tests de `create/` sont dans `create/scripts/`.
- Interface en 15 langues : toute chaîne visible passe par `src/services/i18n.js` (clés `kaona:locale`), jamais en dur.
- Ne renommez pas un identifiant persistant ou publié (clés de réglages, identifiants de préréglages, noms de commandes IPC, identifiants de paquet, schémas d'URL).
- Sécurité : le studio Animate reste en bac à sable, les chemins reçus de l'interface sont toujours revalidés côté Rust, aucun secret dans le dépôt.
- Mises à jour : le client n'installe qu'une version strictement plus récente que la sienne, dont la signature `.v2.sig` couvre ce numéro. La version se change avec `node scripts/bump-version.mjs <version>` (`--dry-run` d'abord), uniquement le jour d'une release.
- Messages de commit courts, en français ; une pull request par sujet.
