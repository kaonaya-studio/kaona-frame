#!/bin/bash
# Kaona Frame (macOS, Apple Silicon) : signe « Kaona Frame.app » avec le Developer ID du titulaire sous le
# runtime renforcé, la fait notariser par Apple et agrafe le ticket, puis fabrique le .dmg, le signe,
# le fait notariser et l'agrafe aussi. Sans cela, la CI ne produit qu'un .dmg signé « ad hoc » que
# Gatekeeper bloque.
#
# Usage (session graphique : le trousseau refuse codesign par SSH) :
#   bash scripts/macos/sign-notarize-macos.sh "src-tauri/target/aarch64-apple-darwin/release/bundle/macos/Kaona Frame.app"
# Notarisation seule (pas de trousseau, marche par SSH), sur une app déjà signée sous runtime renforcé :
#   bash scripts/macos/sign-notarize-macos.sh "<…>/Kaona Frame.app" --notarize-only
# Signature seule :
#   bash scripts/macos/sign-notarize-macos.sh "<…>/Kaona Frame.app" --sign-only
# Essai par SSH sans certificat (signature ad hoc, rien n'est envoyé à Apple) :
#   SIGN_TEST_ADHOC=1 bash scripts/macos/sign-notarize-macos.sh "<…>/Kaona Frame.app" --sign-only
#
# La notarisation utilise la clé App Store Connect du Mac :
#   ~/.appstoreconnect/private_keys/AuthKey_<KEY_ID>.p8 et ~/.appstoreconnect/issuer-id.txt
# ASC_KEY_ID (obligatoire pour notariser) désigne la clé ; rien n'est affiché de ces fichiers.
#
# Sortie : release/mac/Kaona Frame_<version>_aarch64.dmg (+ son empreinte SHA-256).
# La signature Ed25519 de mise à jour se fait APRÈS, sur ce .dmg final (l'agrafage modifie le fichier) :
#   node scripts/sign-update.mjs sign --release-version <version> --no-legacy "release/mac/Kaona Frame_<version>_aarch64.dmg"
set -euo pipefail

APP="${1:-}"
MODE="${2:-}"
if [ -z "$APP" ] || [ ! -d "$APP" ]; then
  echo "Usage : bash scripts/macos/sign-notarize-macos.sh \"<chemin>/Kaona Frame.app\" [--notarize-only | --sign-only]"
  exit 2
fi
if [ "$(uname -s)" != "Darwin" ]; then echo "À lancer sur le Mac."; exit 2; fi
# Notarisation : l'identifiant de la clé App Store Connect est exigé avant toute signature.
if [ "$MODE" != "--sign-only" ] && [ -z "${ASC_KEY_ID:-}" ]; then
  echo "ASC_KEY_ID non défini : identifiant de la clé App Store Connect (AuthKey_<ID>.p8) requis pour notariser."
  exit 2
fi
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ENT="$ROOT/src-tauri/entitlements.mac.plist"
TEAM_ID="${KAONA_TEAM_ID:-P5XGV7D886}"
APP="$(cd "$(dirname "$APP")" && pwd)/$(basename "$APP")"
VERSION="$(plutil -extract CFBundleShortVersionString raw "$APP/Contents/Info.plist")"
OUT="$ROOT/release/mac"
DMG="$OUT/Kaona Frame_${VERSION}_aarch64.dmg"
mkdir -p "$OUT"

# Les chemins les plus profonds d'abord : un paquet n'est signé qu'une fois tout son contenu signé.
deepest_first() { awk -F/ '{ print NF "\t" $0 }' | sort -rn | cut -f2-; }

if [ "${SIGN_TEST_ADHOC:-}" = "1" ]; then
  # Essai par SSH seulement : même parcours, signature ad hoc, pas d'horodatage Apple.
  ID="-"; TS="--timestamp=none"
else
  ID="$(security find-identity -v -p codesigning | awk -v team="($TEAM_ID)" '/Developer ID Application/ && index($0, team) {print $2; exit}')"
  TS="--timestamp"
fi

if [ "$MODE" != "--notarize-only" ]; then
  if [ -z "$ID" ]; then echo "Certificat « Developer ID Application » de l'équipe $TEAM_ID introuvable (trousseau verrouillé ? session SSH ?)"; exit 1; fi
  echo "1. Signature de l'app (runtime renforcé, horodatage) avec ${ID}…"
  sign() { codesign --force --options runtime "$TS" --entitlements "$ENT" -s "$ID" "$1"; }
  # Tout fichier Mach-O hors de Contents/MacOS d'abord (bibliothèques éventuelles), puis les paquets
  # imbriqués, puis l'exécutable principal et l'app elle-même.
  find "$APP/Contents" -type f ! -path "$APP/Contents/MacOS/*" | deepest_first | while read -r f; do
    if [[ "$(file -b "$f")" == Mach-O* ]]; then sign "$f"; fi
  done
  find "$APP/Contents" -type d \( -name "*.app" -o -name "*.framework" -o -name "*.xpc" \) | deepest_first | while read -r b; do
    sign "$b"
  done
  sign "$APP"
  codesign --verify --deep --strict --verbose=2 "$APP"
  if [ "$MODE" = "--sign-only" ]; then exit 0; fi
fi

FLAGS="$(codesign -dv "$APP" 2>&1 | grep -o 'flags=0x[0-9a-f]*([^)]*)' || true)"
case "$FLAGS" in
  *runtime*) ;;
  *) echo "L'app n'est pas signée avec le runtime renforcé ($FLAGS) : Apple refusera la notarisation."; exit 1 ;;
esac
# Sortie capturée avant le grep : `grep -q` ferme le tube tôt et, sous pipefail, codesign meurt de SIGPIPE (141)
# au hasard, ce qui annulait la notarisation d'une app pourtant bien signée.
SIGINFO="$(codesign -dv "$APP" 2>&1 || true)"
# Pas de tube du tout (`printf | grep -q` mourait aussi de SIGPIPE sous pipefail) : un simple `case`.
case "$SIGINFO" in
  *"TeamIdentifier=$TEAM_ID"*) ;;
  *) echo "L'app n'est pas signée par l'équipe $TEAM_ID : notarisation annulée."; exit 1 ;;
esac

KEY_ID="${ASC_KEY_ID:-}"
[ -n "$KEY_ID" ] || { echo "ASC_KEY_ID non défini : identifiant de la clé App Store Connect (AuthKey_<ID>.p8) requis pour notariser."; exit 1; }
KEY="$HOME/.appstoreconnect/private_keys/AuthKey_${KEY_ID}.p8"
ISSUER="$(tr -d ' \n\r' < "$HOME/.appstoreconnect/issuer-id.txt" 2>/dev/null || true)"
[ -f "$KEY" ] && [ -n "$ISSUER" ] || { echo "Clé App Store Connect ou issuer-id introuvable"; exit 1; }
notarize() { xcrun notarytool submit "$1" --key "$KEY" --key-id "$KEY_ID" --issuer "$ISSUER" --wait; }

echo "2. Notarisation de l'app…"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
ditto -c -k --sequesterRsrc --keepParent "$APP" "$WORK/notarize.zip"
notarize "$WORK/notarize.zip"
xcrun stapler staple "$APP"
xcrun stapler validate "$APP"
spctl -a -vv -t exec "$APP"

echo "3. Image disque…"
mkdir -p "$WORK/dmg"
ditto "$APP" "$WORK/dmg/Kaona Frame.app"
ln -s /Applications "$WORK/dmg/Applications"
rm -f "$DMG"
hdiutil create -volname "Kaona Frame" -srcfolder "$WORK/dmg" -fs HFS+ -format UDZO -ov "$DMG" >/dev/null
SIGN_ID="$(security find-identity -v -p codesigning | awk -v team="($TEAM_ID)" '/Developer ID Application/ && index($0, team) {print $2; exit}')"
if [ -z "$SIGN_ID" ]; then
  # --notarize-only par SSH : le .dmg ne peut pas être signé, mais il est notarisé et agrafé quand même.
  echo "(trousseau indisponible : .dmg non signé, notarisé quand même)"
else
  codesign --force --timestamp -s "$SIGN_ID" "$DMG"
fi

echo "4. Notarisation et agrafage du .dmg…"
notarize "$DMG"
xcrun stapler staple "$DMG"
xcrun stapler validate "$DMG"
spctl -a -vv -t open --context context:primary-signature "$DMG" || true

echo "✅ $DMG"
shasum -a 256 "$DMG"
echo "Ensuite, sur le PC (clé Ed25519) : node scripts/sign-update.mjs sign --release-version $VERSION --no-legacy \"<ce .dmg>\""
