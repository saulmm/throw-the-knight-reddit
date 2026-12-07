"""Cut the art-mock crops from the raw scans in assets/source/.

Run from the repo root with Python 3, Pillow, NumPy, and opencv-python-headless:
    python assets/crops/make_crops.py

Every region below is in source-image pixels. assets/LEDGER.md has one row
per output file. The raw scans are not in git; each crop names its source.
"""

from pathlib import Path

import cv2
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
SRC = Path('assets/source')
OUT = Path('assets/crops')


def load(name: str) -> np.ndarray:
    return np.asarray(Image.open(SRC / name).convert('RGB')).astype(np.float32)


def parchment_median(img: np.ndarray, box: tuple[int, int, int, int]) -> np.ndarray:
    x0, y0, x1, y1 = box
    return np.median(img[y0:y1, x0:x1].reshape(-1, 3), axis=0)


def ink_mask(img: np.ndarray, parchment: np.ndarray, threshold: float) -> np.ndarray:
    """True where a pixel differs from the parchment colour: ink, paint, or gold."""
    return np.linalg.norm(img - parchment, axis=2) > threshold


def inpaint_lines(img: np.ndarray, boxes) -> np.ndarray:
    """
    Removes thin pen lines by inpainting. Each box selects only pixels of its
    pen colour ('red' or 'blue'), so the page edge and stains stay untouched.
    """
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    # Parchment here is about (212, 200, 166): blue - red is near -46. A pen line moves it towards blue and darker.
    colour = {'red': (r - g > 30) & (r - b > 40), 'blue': (b - r > -28) & (r + g + b < 545)}
    mask = np.zeros(img.shape[:2], np.uint8)
    for (x0, y0, x1, y1), pen in boxes:
        mask[y0:y1, x0:x1] = colour[pen][y0:y1, x0:x1] * 255
    mask = cv2.dilate(mask, np.ones((5, 5), np.uint8))
    bgr = cv2.cvtColor(np.clip(img, 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR)
    out = cv2.inpaint(bgr, mask, 7, cv2.INPAINT_TELEA)
    return cv2.cvtColor(out, cv2.COLOR_BGR2RGB).astype(np.float32)


def to_multiply(img: np.ndarray, parchment: np.ndarray, soft=(14.0, 40.0)) -> np.ndarray:
    """
    Divides by the parchment colour so blank parchment becomes white. Drawn
    with mix-blend-mode: multiply over the page, only the ink and paint show.
    Pixels close to the parchment colour fade to white, so no crop edge shows.
    """
    norm = np.clip(img / parchment * 255.0, 0, 255)
    dist = np.linalg.norm(img - parchment, axis=2)
    t = np.clip((dist - soft[0]) / (soft[1] - soft[0]), 0, 1)[..., None]
    return 255.0 * (1 - t) + norm * t


def save(img: np.ndarray, name: str, size: tuple[int, int], quality: int = 84) -> None:
    pil = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize(size, Image.LANCZOS)
    path = OUT / name
    pil.save(path, quality=quality, optimize=True)
    print(f'{name}: {size[0]}x{size[1]}, {path.stat().st_size // 1024} KB')


def page_24v() -> None:
    """The page: fol. 24v, script block above, clean lower margin, phone aspect."""
    img = load('getty_ludwig-ix-3_fol-24v_script-block.jpg')
    box = (520, 68, 2970, 4466)  # x0, y0, x1, y1: 2450 x 4398, the 390:700 aspect
    img = inpaint_lines(
        img,
        [
            ((540, 3255, 1080, 4466), 'red'),  # red pen flourish that runs down the lower-left margin
            ((2153, 68, 3062, 571), 'blue'),  # blue pen flourish in the top-right corner
        ],
    )
    x0, y0, x1, y1 = box
    save(img[y0:y1, x0:x1], 'page-24v.jpg', (780, 1400))


def bar_15() -> None:
    """The ground: the straight blue and gold double bar of fol. 15, without the figures that stand on it."""
    img = load('getty_ludwig-ix-3_fol-15_hunter-hound-stag-border.jpg')
    x0, y0, x1, y1 = 394, 3560, 2440, 3850
    parchment = parchment_median(img, (1000, 3790, 1300, 3840))
    img = img.copy()
    # Feet and paws overlap the bar's top outline. Copy the same rows from a clean column of the same segment colour.
    for fx0, fx1, dx in [(775, 830, -100), (930, 1000, -90), (1255, 1370, 150), (1770, 1850, 120)]:
        img[3630:3672, fx0:fx1] = img[3630:3672, fx0 + dx : fx1 + dx]
    crop = to_multiply(img[y0:y1, x0:x1], parchment)
    h, w = crop.shape[:2]
    # The bar's top outline, measured at clean columns (source x: top y). The bar sags a little in the middle.
    xs = np.array([394, 700, 1150, 1500, 1700, 2000, 2300, 2440]) - x0
    ys = np.array([3640, 3644, 3650, 3656, 3657, 3652, 3644, 3640]) - y0
    top = np.interp(np.arange(w), xs, ys) - 4
    rows = np.arange(h)[:, None]
    crop[rows < top[None, :]] = 255  # the hunter, the hound, the stag, and the sprig leaves above the bar
    crop[(rows > 3720 - y0) & (np.arange(w)[None, :] > 2300 - x0)] = 255  # corner leaf of the right border
    save(crop, 'bar-15.jpg', (int(w * 0.38), int(h * 0.38)))


def gold_98v() -> None:
    """
    Gold leaf texture: a clean burnished patch from the gold of fol. 98v,
    mirrored into a seamless 2 x 2 tile for SVG pattern fills.
    """
    img = load('getty_ludwig-ix-3_fol-98v_unicorn-griffin-lion.jpg')
    patch = img[2160:2300, 1300:1440]
    top = np.concatenate([patch, patch[:, ::-1]], axis=1)
    tile = np.concatenate([top, top[::-1, :]], axis=0)
    save(tile, 'gold-98v.jpg', (280, 280), quality=86)


def page_257r() -> None:
    """
    The result card page: the blank ruled leaf of Cleveland fol. 257r, with
    the stacked page edge on the right. Its paper is paler and cooler than the
    Ruskin parchment, so each channel is scaled to the Ruskin median #cec19f.
    """
    img = load('cma_1964-40_fol-257r_blank-ruled-parchment.jpg')
    x0, y0, x1, y1 = 200, 150, 1940, 3273  # 1740 x 3123, the 390:700 aspect; skips the ribbon, folio number, and dark edges
    crop = img[y0:y1, x0:x1]
    blank = parchment_median(img, (1100, 2600, 1800, 3200))
    ruskin = np.array([206.0, 193.0, 159.0])
    save(crop * (ruskin / blank), 'page-257r.jpg', (780, 1400))


LEAVES = [
    # (source file, output name). Ruskin Hours text leaves with penwork borders and line fillers.
    ('getty_ludwig-ix-3_fol-24v_script-block.jpg', 'leaf-24v.jpg'),
    ('getty_ludwig-ix-3_fol-61_hare-running-border.jpg', 'leaf-61.jpg'),
    ('getty_ludwig-ix-3_fol-63v_hares-boxing.jpg', 'leaf-63v.jpg'),
    ('getty_ludwig-ix-3_fol-89_fox-trumpet-pot.jpg', 'leaf-89.jpg'),
    ('getty_ludwig-ix-3_fol-98v_unicorn-griffin-lion.jpg', 'leaf-98v.jpg'),
    ('getty_ludwig-ix-3_fol-109_initial-d-penwork.jpg', 'leaf-109.jpg'),
    ('getty_ludwig-ix-3_fol-15_hunter-hound-stag-border.jpg', 'leaf-15.jpg'),
    ('getty_ludwig-ix-3_fol-1_bear-ape-fight-border.jpg', 'leaf-1.jpg'),
]


def leaf_box(img: np.ndarray) -> tuple[int, int, int, int]:
    """The parchment area: rows and columns where most pixels are bright, inset by 1.5 percent to drop the leaf edge."""
    bright = img.mean(axis=2) > 120
    rows = np.where(bright.mean(axis=1) > 0.6)[0]
    cols = np.where(bright.mean(axis=0) > 0.6)[0]
    y0, y1, x0, x1 = rows[0], rows[-1], cols[0], cols[-1]
    iy, ix = int((y1 - y0) * 0.015), int((x1 - x0) * 0.015)
    return x0 + ix, y0 + iy, x1 - ix, y1 - iy


def leaves() -> None:
    """
    Whole leaves for the game page: each parchment area cut out, its paper
    scaled per channel to the Ruskin median #cec19f so neighbouring leaves
    match, and saved 1400 px tall. The game lays them side by side.
    """
    ruskin = np.array([206.0, 193.0, 159.0])
    for src, name in LEAVES:
        img = load(src)
        x0, y0, x1, y1 = leaf_box(img)
        crop = img[y0:y1, x0:x1]
        h, w = crop.shape[:2]
        # Blank parchment: the median of the brightest third of the lower margin band.
        band = crop[int(h * 0.9) : int(h * 0.97), int(w * 0.1) : int(w * 0.9)].reshape(-1, 3)
        lum = band.mean(axis=1)
        paper = np.median(band[lum > np.percentile(lum, 66)], axis=0)
        print(name, (x0, y0, x1, y1), paper.round())
        save(crop * (ruskin / paper), name, (round(w * 1400 / h), 1400), quality=80)


def bar_15_large() -> None:
    """The ground bar again at twice the scale of bar-15.jpg, for full-resolution drawing."""
    img = load('getty_ludwig-ix-3_fol-15_hunter-hound-stag-border.jpg')
    x0, y0, x1, y1 = 394, 3560, 2440, 3850
    parchment = parchment_median(img, (1000, 3790, 1300, 3840))
    img = img.copy()
    for fx0, fx1, dx in [(775, 830, -100), (930, 1000, -90), (1255, 1370, 150), (1770, 1850, 120)]:
        img[3630:3672, fx0:fx1] = img[3630:3672, fx0 + dx : fx1 + dx]
    crop = to_multiply(img[y0:y1, x0:x1], parchment)
    h, w = crop.shape[:2]
    xs = np.array([394, 700, 1150, 1500, 1700, 2000, 2300, 2440]) - x0
    ys = np.array([3640, 3644, 3650, 3656, 3657, 3652, 3644, 3640]) - y0
    top = np.interp(np.arange(w), xs, ys) - 4
    rows = np.arange(h)[:, None]
    crop[rows < top[None, :]] = 255
    crop[(rows > 3720 - y0) & (np.arange(w)[None, :] > 2300 - x0)] = 255
    save(crop, 'bar-15-large.jpg', (int(w * 0.76), int(h * 0.76)), quality=86)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    page_24v()
    bar_15()
    gold_98v()
    page_257r()
    leaves()
    bar_15_large()
