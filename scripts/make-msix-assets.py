#!/usr/bin/env python3
"""Assets visuels du paquet MSIX de Kaona Frame (Microsoft Store).

Part de l'icône officielle src-tauri/icons/app-icon.png (512 px, orbe Kaona « Marianne adouci »,
produite par scripts/make-icons.py) et écrit dans src-tauri/msix/Assets/ les tailles que
Windows et Partner Center attendent, avec les qualificateurs MRT que `makepri` indexe :

- Square44x44Logo   : barre des tâches, menu Démarrer (liste), Paramètres
                      scale-100/125/150/200/400 + targetsize-16/24/32/48/256 (plated et
                      altform-unplated : l'icône sans plaque dans la barre des tâches)
- Square71x71Logo   : petite vignette du menu Démarrer
- Square150x150Logo : vignette moyenne
- Wide310x150Logo   : vignette large
- Square310x310Logo : grande vignette
- StoreLogo         : logo du paquet (page du Store, installeur d'application)
- SplashScreen      : écran de lancement (620 × 300)

Les vignettes gardent l'orbe centrée sur fond transparent (couleur de fond déclarée dans le
manifeste : #090A0D, celle de la fenêtre). Rien n'est redessiné : seul l'aperçu change de taille.

    python scripts/make-msix-assets.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'src-tauri' / 'icons' / 'app-icon.png'
OUT = ROOT / 'src-tauri' / 'msix' / 'Assets'

SCALES = (100, 125, 150, 200, 400)
TARGET_SIZES = (16, 24, 32, 48, 256)

# (nom, largeur, hauteur à scale-100, part de la hauteur occupée par l'orbe)
TILES = (
    ('Square44x44Logo', 44, 44, 1.0),
    ('Square71x71Logo', 71, 71, 0.70),
    ('Square150x150Logo', 150, 150, 0.62),
    ('Wide310x150Logo', 310, 150, 0.62),
    ('Square310x310Logo', 310, 310, 0.62),
    ('StoreLogo', 50, 50, 1.0),
    ('SplashScreen', 620, 300, 0.55),
)


def render(icon: Image.Image, width: int, height: int, ratio: float) -> Image.Image:
    canvas = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    side = max(1, round(min(width, height) * ratio))
    orb = icon.resize((side, side), Image.LANCZOS)
    canvas.alpha_composite(orb, ((width - side) // 2, (height - side) // 2))
    return canvas


def main() -> None:
    icon = Image.open(SRC).convert('RGBA')
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.png'):
        old.unlink()
    written = 0
    for name, w, h, ratio in TILES:
        for scale in SCALES:
            img = render(icon, round(w * scale / 100), round(h * scale / 100), ratio)
            img.save(OUT / f'{name}.scale-{scale}.png', optimize=True)
            written += 1
    for size in TARGET_SIZES:
        img = render(icon, size, size, 1.0)
        img.save(OUT / f'Square44x44Logo.targetsize-{size}.png', optimize=True)
        img.save(OUT / f'Square44x44Logo.targetsize-{size}_altform-unplated.png', optimize=True)
        written += 2
    print(f'{written} assets MSIX écrits dans {OUT}')


if __name__ == '__main__':
    main()
