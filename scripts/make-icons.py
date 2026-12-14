#!/usr/bin/env python3
"""Icône officielle de Kaona Frame : l'orbe commune de la suite Kaona, en bleu « Marianne adouci ».

- Orbe : la formule commune aux applications de la suite Kaona : 512 × 512, centre (255.5, 255.5), cœur u = 0.074,
  mi-hauteur u = 0.211, extinction u = 0.45, grain ±1.6/255, masque squircle 0.2237.
- Teinte : #1C349E (RGB 28, 52, 158).
- Variante « Douce » : sur un fond aussi sombre, le même profil paraît deux fois plus dur que sur
  le turquoise de Wheel ou le vert de Capture, et le mélange gamma fait passer le halo par du mauve.
  La carte d'intensité est donc adoucie (flou gaussien de 14 px, cœur ramené au blanc) et le
  mélange fond → blanc se fait dans l'espace OKLab, sans frange violette.

Écrit src-tauri/icons/app-icon.png (512 px), puis `npx tauri icon` produit toutes les tailles
(.ico, .icns, PNG, Windows Store, Android, iOS) ; enfin public/kaona-darkroom-icon.png et
public/favicon.png (512 px, comme le vérifie `npm run check`).

    python scripts/make-icons.py
"""
import math
import shutil
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / 'src-tauri' / 'icons'
PUBLIC = ROOT / 'public'
SIZE = 512
SIGNATURE_RGB = (28, 52, 158)  # Marianne adouci
SOFTEN_PX = 14
GRAIN_SEED = 20261124


def canonical_orb_weight(u: float) -> float:
    u_core = 0.074
    if u <= u_core:
        return 1.0 - 0.025 * ((u / u_core) ** 2)
    x = (u - u_core) / (0.211 - u_core)
    w = 0.975 * math.exp(-0.668 * (x ** 1.68))
    if u > 0.34:
        taper = max(0.0, min(1.0, (0.45 - u) / (0.45 - 0.34)))
        w *= taper * taper * (3.0 - 2.0 * taper)
    return max(0.0, min(1.0, w))


def gaussian_blur(w: np.ndarray, radius: float) -> np.ndarray:
    k = np.arange(-int(3 * radius), int(3 * radius) + 1)
    g = np.exp(-(k ** 2) / (2 * radius ** 2))
    g /= g.sum()
    pad = len(k) // 2
    p = np.pad(w, pad, mode='edge')
    tmp = np.apply_along_axis(lambda r: np.convolve(r, g, mode='valid'), 1, p)
    return np.apply_along_axis(lambda c: np.convolve(c, g, mode='valid'), 0, tmp)


# --- OKLab (Björn Ottosson) ------------------------------------------------------------------
M1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929],
               [0.2119034982, 0.6806995451, 0.1073969566],
               [0.0883024619, 0.2817188376, 0.6299787005]])
M2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468],
               [1.9779984951, -2.4285922050, 0.4505937099],
               [0.0259040371, 0.7827717662, -0.8086757660]])


def srgb_to_oklab(c):
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return np.cbrt(lin @ M1.T) @ M2.T


def oklab_to_srgb(lab):
    lin = ((lab @ np.linalg.inv(M2).T) ** 3) @ np.linalg.inv(M1).T
    lin = np.clip(lin, 0, 1)
    return np.where(lin <= 0.0031308, 12.92 * lin, 1.055 * np.power(lin, 1 / 2.4) - 0.055)


def squircle_mask(size: int) -> Image.Image:
    ss = size * 4
    mask = Image.new('L', (ss, ss), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, ss - 1, ss - 1), radius=int(round(ss * 0.2237)), fill=255)
    return mask.resize((size, size), Image.LANCZOS)


def build_icon(size: int = SIZE) -> Image.Image:
    cx = (size - 1) / 2.0
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float64)
    uu = np.hypot((xx - cx) / size, (yy - cx) / size)
    w = np.vectorize(canonical_orb_weight, otypes=[np.float64])(uu)
    w = gaussian_blur(w, SOFTEN_PX * size / 512)
    w = np.clip(w / w.max(), 0, 1)[..., None]

    bg = srgb_to_oklab(np.array(SIGNATURE_RGB, dtype=np.float64) / 255.0)
    white = np.array([1.0, 0.0, 0.0])
    rgb = oklab_to_srgb(bg * (1.0 - w) + white * w) * 255.0

    rng = np.random.default_rng(GRAIN_SEED)
    grain = rng.uniform(-1.6, 1.6, size=(size, size, 1)) * (1.0 - 0.85 * w ** 2)
    px = np.clip(np.rint(rgb + grain), 0, 255).astype(np.uint8)
    master = Image.fromarray(np.concatenate([px, np.full((size, size, 1), 255, np.uint8)], axis=2), 'RGBA')
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(master, (0, 0), squircle_mask(size))
    return out


def main() -> None:
    icon = build_icon(SIZE)
    source = ICONS / 'app-icon.png'
    icon.save(source)
    # Toutes les tailles de la plateforme, depuis la même source.
    subprocess.run(['npx', 'tauri', 'icon', str(source)], cwd=ROOT, check=True, shell=(Path.cwd().drive != ''))
    for name in ('kaona-darkroom-icon.png', 'favicon.png'):
        shutil.copyfile(ICONS / 'icon.png', PUBLIC / name)
    print(f'Icône Kaona Frame écrite ({SIZE} px, #{"%02X%02X%02X" % SIGNATURE_RGB}, orbe canonique adoucie)')


if __name__ == '__main__':
    main()
