"""Generate the two procedural timber textures used by the board UI.

Usage (from the project root):
    python scripts/generate_textures.py

Requires numpy and Pillow. Everything is deterministic: the same seeds always
produce the same board and frame images. The resulting files live in
public/textures/ and are loaded as ordinary static assets by the game.
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "textures"
CELL = 112
BOARD_CELLS = 15
BOARD_SIZE = CELL * BOARD_CELLS


def anisotropic_noise(
    height: int,
    width: int,
    sigma_x: float,
    sigma_y: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """Gaussian-filtered noise: long fibres when sigma_x is much larger."""
    noise = rng.standard_normal((height, width)).astype(np.float32)
    fy = np.fft.fftfreq(height).astype(np.float32)[:, None]
    fx = np.fft.rfftfreq(width).astype(np.float32)[None, :]
    kernel = np.exp(
        -2.0 * (math.pi**2) * ((fx * sigma_x) ** 2 + (fy * sigma_y) ** 2)
    ).astype(np.float32)
    field = np.fft.irfft2(np.fft.rfft2(noise) * kernel, s=(height, width))
    field -= field.mean()
    field /= field.std() + 1e-9
    return field.astype(np.float32)


def grain_field(
    height: int,
    width: int,
    seed: int,
    rings: float,
) -> np.ndarray:
    """Normalised (mean 0, std ~1) organic grain for a piece of timber."""
    rng = np.random.default_rng(seed)
    broad = anisotropic_noise(height, width, width * 0.24, 15.0, rng)
    fibres = anisotropic_noise(height, width, width * 0.11, 2.5, rng)
    pores = anisotropic_noise(height, width, width * 0.025, 0.65, rng)

    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    warp = 21.0 * np.sin(xx / 185.0 + 0.6) + 9.0 * np.sin(xx / 61.0 + yy / 390.0)
    # Broad growth rings cut gently across the board.
    wave = np.sin((yy + warp) * (2.0 * math.pi / 78.0) + 2.1 * np.sin(xx / 230.0))

    field = 0.60 * broad + 0.27 * fibres + 0.08 * pores + rings * wave
    field -= field.mean()
    field /= field.std() + 1e-9
    return field.astype(np.float32)


def rgb(values: tuple[int, int, int]) -> np.ndarray:
    return np.array(values, dtype=np.float32) / 255.0


def smoothstep(edge0: float, edge1: float, value: np.ndarray) -> np.ndarray:
    t = np.clip((value - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def render_board() -> np.ndarray:
    size = BOARD_SIZE
    field = grain_field(size, size, seed=1701, rings=0.20)
    rng = np.random.default_rng(771)

    light = rgb((222, 186, 132))
    dark = rgb((151, 104, 66))

    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    tile_row = (yy // CELL).astype(np.int32)
    tile_col = (xx // CELL).astype(np.int32)
    is_light = ((tile_row + tile_col) % 2) == 0
    base = np.where(is_light[..., None], light, dark)

    # Each square is cut from a slightly different part of the veneer: small
    # per-tile shifts in brightness and warmth keep the grid from looking printed.
    variation = rng.uniform(-0.035, 0.035, size=(BOARD_CELLS, BOARD_CELLS)).astype(np.float32)
    warmth = rng.uniform(-0.018, 0.018, size=(BOARD_CELLS, BOARD_CELLS)).astype(np.float32)
    tile_var = variation[tile_row, tile_col]
    tile_warm = warmth[tile_row, tile_col]
    base = base * (1.0 + tile_var[..., None])
    base[..., 0] += tile_warm
    base[..., 2] -= tile_warm * 0.65

    # Wood: mid-tone modulation from grain plus occasional darker latewood.
    shade = 1.0 + 0.086 * field
    latewood = smoothstep(1.15, 2.15, field)
    shade -= 0.048 * latewood
    colors = base * shade[..., None]

    # Soft daylight from the upper-left and a gentle falloff to the far corner.
    daylight = 1.03 - 0.055 * ((xx + yy) / (2.0 * size) - 0.38)
    falloff = 1.0 - 0.055 * (((xx - size * 0.46) ** 2 + (yy - size * 0.42) ** 2) / (size * size))
    colors *= (daylight * falloff)[..., None]

    # Fine, dark joints between the 15 × 15 squares, with a one-pixel light lip.
    joint_dark = np.zeros((size, size), dtype=np.float32)
    joint_light = np.zeros((size, size), dtype=np.float32)
    for pos in range(CELL, size, CELL):
        joint_dark[pos : pos + 2, :] = 1.0
        joint_dark[:, pos : pos + 2] = 1.0
        joint_light[pos + 2 : pos + 3, :] = 1.0
        joint_light[:, pos + 2 : pos + 3] = 1.0
    colors *= (1.0 - 0.36 * joint_dark)[..., None]
    colors += (0.028 * joint_light)[..., None]

    return np.clip(colors, 0.0, 1.0)


def render_frame() -> np.ndarray:
    size = 768
    field = grain_field(size, size, seed=2909, rings=0.27)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    base = rgb((81, 48, 29))

    shade = 1.0 + 0.135 * field
    latewood = smoothstep(0.85, 2.05, field)
    shade -= 0.085 * latewood
    colors = base * shade[..., None]

    # Warm highlight across the top edge; depth towards the bottom.
    vertical = 1.0 - 0.24 * np.clip(yy / size, 0.0, 1.0)
    along = 1.0 + 0.055 * np.sin(xx / size * math.pi)
    colors *= (vertical * along)[..., None]
    colors[..., 0] *= 1.035
    return np.clip(colors, 0.0, 1.0)


def save_jpeg(pixels: np.ndarray, path: Path, quality: int = 91) -> None:
    image = Image.fromarray(np.clip(pixels * 255.0 + 0.5, 0, 255).astype(np.uint8), "RGB")
    image.save(path, "JPEG", quality=quality, subsampling=0, optimize=True)
    print(f"wrote {path.relative_to(ROOT)} ({image.width}x{image.height}, {path.stat().st_size // 1024} KB)")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    save_jpeg(render_board(), OUT / "board.jpg", quality=90)
    save_jpeg(render_frame(), OUT / "frame.jpg", quality=88)


if __name__ == "__main__":
    main()
