# Code tiers dans Kaona Frame

Le code de Kaona Frame est sous la licence décrite dans [LICENSE.md](LICENSE.md). Les composants
ci-dessous gardent leur propre licence ; leurs textes sont dans [`licenses/`](licenses/) et sont copiés
dans l'appli installée.

Les autres dépendances (listées dans `src-tauri/Cargo.lock`, `package-lock.json` et
`create/package-lock.json`) sont sous des licences permissives (MIT, Apache-2.0, BSD, ISC, Zlib), dont
les notices sont reprises dans le code compilé. Certaines dépendances Rust y ajoutent d'autres licences
permissives : Unicode-3.0 (crates `icu_*`, `zerovec`, `yoke`, `tinystr`, `litemap`, `writeable`), CC0-1.0
(`notify`), BSL-1.0 au choix (`ryu`), Apache-2.0 WITH LLVM-exception (`target-lexicon`, `rustix`, `wasi`),
BSD-3-Clause (`encoding_rs`) et CDLA-Permissive-2.0 (`webpki-roots`, liste des certificats racines).

Code source complet de Kaona Frame : <https://github.com/kaonaya-studio/kaona-frame>.

## rawler — LGPL-2.1

- Décodeur de fichiers RAW, version 0.8.0, de l'auteur de [dnglab](https://github.com/dnglab/dnglab)
  (sources : <https://github.com/dnglab/dnglab/tree/main/rawler>, paquet
  <https://crates.io/crates/rawler/0.8.0>). Utilisé sans modification.
- Licence : [GNU Lesser General Public License 2.1](licenses/LGPL-2.1.txt).
- rawler est compilé dans le programme de Kaona Frame. Conformément à la LGPL 2.1, le code source complet
  de Kaona Frame est publié : vous pouvez remplacer rawler par une version modifiée (par exemple avec
  `[patch.crates-io]` dans `src-tauri/Cargo.toml`) et recompiler l'appli (`npm run tauri build`).
  Vous pouvez modifier Kaona Frame pour votre usage et l'analyser pour corriger une version modifiée
  de rawler.

## Mozilla Public License 2.0

Utilisés sans modification ; leurs sources sont aux adresses ci-dessous.
Licence : [MPL-2.0](licenses/MPL-2.0.txt).

- [mediabunny](https://github.com/Vanilagy/mediabunny) (lecture et écriture de fichiers vidéo, onglet
  Animate)
- [cssparser](https://github.com/servo/rust-cssparser) (avec `cssparser-macros`, utilisé à la
  compilation), [selectors](https://github.com/servo/stylo) et
  [dtoa-short](https://github.com/upsuper/dtoa-short) (dépendances de Tauri)
- [option-ext](https://github.com/soc/option-ext) (dépendance de Tauri)

## Transformers.js — Apache-2.0

- [Transformers.js](https://github.com/huggingface/transformers.js) (`@huggingface/transformers` 3.4.0,
  Hugging Face), transcription vocale du studio Animate. Utilisé sans modification.
- Licence : [Apache License 2.0](licenses/Apache-2.0.txt).

## ONNX Runtime Web — MIT

- [onnxruntime-web](https://github.com/microsoft/onnxruntime) (runtime ONNX en WebAssembly, dépendance de
  Transformers.js). Utilisé sans modification.
- Licence MIT :

  > Copyright (c) Microsoft Corporation
  >
  > Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
  > associated documentation files (the "Software"), to deal in the Software without restriction,
  > including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense,
  > and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so,
  > subject to the following conditions:
  >
  > The above copyright notice and this permission notice shall be included in all copies or substantial
  > portions of the Software.
  >
  > THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
  > LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN
  > NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
  > WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
  > SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## libdbus — Academic Free License 2.1

- Bibliothèque D-Bus de [freedesktop.org](https://gitlab.freedesktop.org/dbus/dbus), version fournie par
  le paquet [libdbus-sys 0.2.7](https://crates.io/crates/libdbus-sys/0.2.7) et compilée dans la version
  Linux de Kaona Frame (trousseau du système, par `keyring`). Utilisée sans modification.
- libdbus est proposée au choix sous l'Academic Free License 2.1 ou la GNU GPL 2 (ou ultérieure) :
  Kaona Frame l'utilise sous l'[Academic Free License 2.1](licenses/AFL-2.1.txt).

## Inter — SIL Open Font License 1.1

Police [Inter](https://github.com/rsms/inter), Copyright 2016 The Inter Project Authors.
Licence : [OFL-1.1](licenses/OFL-1.1.txt).
