#!/bin/zsh -l
# Kaona Frame pour macOS (Apple Silicon) : compile, signe avec le Developer ID, fait notariser l'app
# et le .dmg par Apple et agrafe les tickets. Usage, dans une copie à jour du dépôt :
#   open scripts/macos/release-mac.command
# Journal : release/mac/release.log. Le .dmg final est dans release/mac/ ; sa signature Ed25519 de
# mise à jour (scripts/sign-update.mjs) se fait ensuite, à part.
cd "${0:A:h}/../.." || exit 1
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"
export LANG=en_US.UTF-8
mkdir -p release/mac
LOG=release/mac/release.log
{
  echo "== $(date) Kaona Frame macOS"
  for i in $(seq 1 60); do pgrep -q xcodebuild || break; echo "un build iPhone tourne, j'attends…"; sleep 30; done
  VERSION="$(node -p "require('./package.json').version")"
  TARGET=aarch64-apple-darwin
  APP="src-tauri/target/$TARGET/release/bundle/macos/Kaona Frame.app"
  # npm ci installe aussi create/ (postinstall) ; tauri.release.conf.json ne recompile que l'interface
  # principale, d'où build:create (studio Animate, public/create).
  if npm ci --no-audit --no-fund \
     && npm run build:create \
     && npx tauri build --bundles app --target "$TARGET" --config src-tauri/tauri.release.conf.json; then
    if bash scripts/macos/sign-notarize-macos.sh "$APP"; then
      echo "DMG OK release/mac/Kaona Frame_${VERSION}_aarch64.dmg"
    else
      echo "RELEASE ECHEC : signature ou notarisation (trousseau verrouillé ? certificat Developer ID ?)"
    fi
  else
    echo "RELEASE ECHEC : build"
  fi
} 2>&1 | tee $LOG
echo "Terminé. Tu peux fermer cette fenêtre."
