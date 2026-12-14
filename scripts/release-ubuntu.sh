#!/usr/bin/env bash
# Compile les paquets officiels Ubuntu / Debian (.deb + .AppImage) de Kaona Frame.
# Usage :
#   ./scripts/release-ubuntu.sh                 # vérifie les paquets système + tests + build .deb & .AppImage
#   ./scripts/release-ubuntu.sh --install-deps  # installe automatiquement les prérequis apt Ubuntu 22.04 / 24.04

set -euo pipefail

cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:$PATH"

echo "== Kaona Frame — Build Ubuntu / Debian (.deb & .AppImage) =="

if [[ "${1:-}" == "--install-deps" ]]; then
  echo "→ Installation des bibliothèques système WebKitGTK 4.1 & Tauri v2…"
  sudo apt-get update
  sudo apt-get install -y \
    build-essential \
    curl \
    wget \
    file \
    libssl-dev \
    pkg-config \
    libgtk-3-dev \
    libwebkit2gtk-4.1-dev \
    libayatana-appindicator3-dev \
    librsvg2-dev \
    patchelf
fi

# onnxruntime-node (studio Animate) télécharge sous Linux un binaire CUDA qui répond 404 et fait
# échouer npm ci (comme en CI, voir ci.yml). Exportée et non en préfixe : elle suit jusqu'au
# « npm ci --prefix create ». Les paquets publiés n'utilisent pas CUDA.
export ONNXRUNTIME_NODE_INSTALL_CUDA=skip
npm ci
npm run check
node scripts/build-desktop.mjs --no-install

echo ""
echo "✓ Paquets Linux générés :"
ls -lh src-tauri/target/release/bundle/deb/*.deb 2>/dev/null || true
ls -lh src-tauri/target/release/bundle/appimage/*.AppImage 2>/dev/null || true
