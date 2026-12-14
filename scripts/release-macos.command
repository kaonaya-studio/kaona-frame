#!/bin/zsh -l
# Compile, signe (Developer ID Application) et notarise (kaona-notary) Kaona Frame.app sur un Mac.
#
#   open scripts/release-macos.command          build + signature + notarisation (si certificat présent)
#   ./scripts/release-macos.command --local     build local rapide de Kaona Frame.app sans notarisation

cd "${0:A:h}/.." || exit 1
export PATH="$HOME/.cargo/bin:$HOME/.local/bin:$HOME/homebrew/bin:/opt/homebrew/bin:$PATH"
export LANG=en_US.UTF-8
mkdir -p release
LOG=release/macos-build.log

{
  echo "== $(date) Build Kaona Frame pour macOS ($(uname -m)) =="
  for i in $(seq 1 60); do pgrep -q xcodebuild || break; echo "un build Xcode tourne, attente…"; sleep 15; done

  npm ci
  python3 scripts/make-icons.py || true

  # Si un certificat Developer ID Application est présent dans le Trousseau et qu'on ne passe pas --local :
  if [[ "$1" != "--local" ]]; then
    IDENTITY=$(security find-identity -v -p codesigning 2>/dev/null | sed -n 's/.*"\(Developer ID Application: [^"]*\)".*/\1/p' | head -n 1)
    if [[ -n "$IDENTITY" ]]; then
      export APPLE_SIGNING_IDENTITY="$IDENTITY"
      echo "→ Signature avec : $APPLE_SIGNING_IDENTITY"
    fi
  fi

  node scripts/build-desktop.mjs

  APP_PATH="src-tauri/target/release/bundle/macos/Kaona Frame.app"
  DMG_PATH=$(ls -1 src-tauri/target/release/bundle/dmg/*.dmg 2>/dev/null | head -n 1)
  if [[ -d "$APP_PATH" ]]; then
    echo "✓ Bundle macOS généré : $APP_PATH"
    if [[ -n "$DMG_PATH" ]]; then
      echo "✓ Image disque macOS (.dmg) générée : $DMG_PATH"
    fi
    if [[ -n "$APPLE_SIGNING_IDENTITY" && "$1" != "--local" ]]; then
      NOTARY_PROFILE="${KAONA_NOTARY_PROFILE:-kaona-notary}"
      if xcrun notarytool history --keychain-profile "$NOTARY_PROFILE" >/dev/null 2>&1; then
        echo "→ Notarisation Apple via le profil « $NOTARY_PROFILE »…"
        if [[ -n "$DMG_PATH" && -f "$DMG_PATH" ]]; then
          codesign --force --sign "$APPLE_SIGNING_IDENTITY" "$DMG_PATH"
          xcrun notarytool submit "$DMG_PATH" --keychain-profile "$NOTARY_PROFILE" --wait
          xcrun stapler staple "$DMG_PATH"
          xcrun stapler validate "$DMG_PATH"
          echo "✓ Image disque .dmg signée et notarisée : $DMG_PATH"
        else
          TMP_ZIP="$(mktemp -d)/KaonaFrame.zip"
          ditto -c -k --keepParent "$APP_PATH" "$TMP_ZIP"
          xcrun notarytool submit "$TMP_ZIP" --keychain-profile "$NOTARY_PROFILE" --wait
          rm -f "$TMP_ZIP"
        fi
        xcrun stapler staple "$APP_PATH"
        xcrun stapler validate "$APP_PATH"
        echo "✓ Kaona Frame.app & .dmg signés et notarisés par Apple !"
      fi
    fi
  fi
} 2>&1 | tee "$LOG"
echo "Terminé. Journal : $LOG"
