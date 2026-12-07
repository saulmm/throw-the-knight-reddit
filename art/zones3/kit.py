"""Small pixel kit for the zone concepts: a texel canvas, aliased shapes,
outline and light passes, dithered sky bands, and a 3x5 pixel font.

Everything is drawn at the game's texel grid (one landscape pixel = one
sprite texel). No anti-aliasing anywhere.
"""
import numpy as np
from PIL import Image, ImageDraw


def hx(s):
    s = s.lstrip('#')
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16), 255)


def ramp(*cols):
    """A ramp from dark to light: [outline, shade, base, light, (highlight)]."""
    return [hx(c) for c in cols]


def hsh(i, salt=0):
    """Deterministic 0..1 hash."""
    v = (i * 2654435761 + salt * 40503 + 12345) & 0xFFFFFFFF
    v ^= v >> 13
    v = (v * 1274126177) & 0xFFFFFFFF
    return (v & 0xFFFF) / 65535.0


class Cv:
    def __init__(self, w, h, fill=(0, 0, 0, 0)):
        self.w, self.h = w, h
        self.a = np.zeros((h, w, 4), np.uint8)
        self.a[:, :] = fill

    def put(self, x, y, c):
        x, y = int(x), int(y)
        if 0 <= x < self.w and 0 <= y < self.h:
            self.a[y, x] = c

    def rect(self, x0, y0, x1, y1, c):
        x0, y0 = max(0, int(x0)), max(0, int(y0))
        x1, y1 = min(self.w, int(x1)), min(self.h, int(y1))
        if x1 > x0 and y1 > y0:
            self.a[y0:y1, x0:x1] = c

    def paint(self, mask, c):
        self.a[mask] = c

    def over(self, other, ox=0, oy=0):
        """Composites another canvas (hard alpha) at an offset."""
        src = other.a
        h, w = src.shape[:2]
        x0, y0 = max(0, ox), max(0, oy)
        x1, y1 = min(self.w, ox + w), min(self.h, oy + h)
        if x1 <= x0 or y1 <= y0:
            return
        s = src[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
        m = s[:, :, 3] > 127
        self.a[y0:y1, x0:x1][m] = s[m]

    def image(self):
        return Image.fromarray(self.a, 'RGBA')

    def blit_img(self, img, ox, oy):
        c = Cv(img.width, img.height)
        c.a = np.array(img.convert('RGBA'))
        self.over(c, ox, oy)


def mask_new(w, h):
    return np.zeros((h, w), bool)


def m_poly(m, pts):
    h, w = m.shape
    im = Image.new('L', (w, h), 0)
    ImageDraw.Draw(im).polygon([(round(x), round(y)) for x, y in pts], fill=255)
    m |= np.array(im) > 0
    return m


def m_ellipse(m, cx, cy, rx, ry):
    h, w = m.shape
    yy, xx = np.mgrid[0:h, 0:w]
    m |= ((xx + 0.5 - cx) / max(rx, 0.5)) ** 2 + ((yy + 0.5 - cy) / max(ry, 0.5)) ** 2 <= 1.0
    return m


def m_profile(m, ys):
    """Fills under a height profile: ys[x] is the top row for column x."""
    h, w = m.shape
    yy = np.arange(h)[:, None]
    m |= yy >= np.asarray(ys)[None, :w]
    return m


def edges(m):
    """Boundary masks of a shape: pixels inside with an outside neighbour, per side."""
    p = np.pad(m, 1, constant_values=False)
    up = m & ~p[:-2, 1:-1]
    down = m & ~p[2:, 1:-1]
    left = m & ~p[1:-1, :-2]
    right = m & ~p[1:-1, 2:]
    return up, down, left, right


def shade_mass(cv, m, r, band=1, outline=True, light=True, top_only=False):
    """Fills a mass with ramp r = [outline, shade, base, light]; light from the upper left."""
    cv.paint(m, r[2])
    inner = m.copy()
    if outline:
        up, down, left, right = edges(m)
        ol = (up | left | right) if top_only else (up | down | left | right)
        inner = m & ~ol
    if light:
        cur = inner
        for _ in range(band):
            u, d, l, rr = edges(cur)
            cv.paint(u | l, r[3])
            cv.paint((d | rr) & ~(u | l), r[1])
            cur = cur & ~(u | l | d | rr)
    if outline:
        cv.paint(ol, r[0])


def sky_bands(cv, cols, y_top, y_bot):
    """Horizontal sky bands from top colour to bottom colour, joined by a 1 px checker row."""
    n = len(cols)
    hb = (y_bot - y_top) / n
    for i, c in enumerate(cols):
        cv.rect(0, y_top + i * hb, cv.w, y_top + (i + 1) * hb + 1, c)
    for i in range(1, n):
        y = int(y_top + i * hb)
        for x in range(i % 2, cv.w, 2):
            cv.put(x, y - 1, cols[i])
    cv.rect(0, 0, cv.w, y_top, cols[0])


# 3x5 pixel font, upper case and digits.
FONT = {
    'A': ['.#.', '#.#', '###', '#.#', '#.#'], 'B': ['##.', '#.#', '##.', '#.#', '##.'],
    'C': ['.##', '#..', '#..', '#..', '.##'], 'D': ['##.', '#.#', '#.#', '#.#', '##.'],
    'E': ['###', '#..', '##.', '#..', '###'], 'F': ['###', '#..', '##.', '#..', '#..'],
    'G': ['.##', '#..', '#.#', '#.#', '.##'], 'H': ['#.#', '#.#', '###', '#.#', '#.#'],
    'I': ['###', '.#.', '.#.', '.#.', '###'], 'J': ['..#', '..#', '..#', '#.#', '.#.'],
    'K': ['#.#', '#.#', '##.', '#.#', '#.#'], 'L': ['#..', '#..', '#..', '#..', '###'],
    'M': ['#.#', '###', '###', '#.#', '#.#'], 'N': ['##.', '#.#', '#.#', '#.#', '#.#'],
    'O': ['.#.', '#.#', '#.#', '#.#', '.#.'], 'P': ['##.', '#.#', '##.', '#..', '#..'],
    'Q': ['.#.', '#.#', '#.#', '##.', '.##'], 'R': ['##.', '#.#', '##.', '#.#', '#.#'],
    'S': ['.##', '#..', '.#.', '..#', '##.'], 'T': ['###', '.#.', '.#.', '.#.', '.#.'],
    'U': ['#.#', '#.#', '#.#', '#.#', '###'], 'V': ['#.#', '#.#', '#.#', '#.#', '.#.'],
    'W': ['#.#', '#.#', '###', '###', '#.#'], 'X': ['#.#', '#.#', '.#.', '#.#', '#.#'],
    'Y': ['#.#', '#.#', '.#.', '.#.', '.#.'], 'Z': ['###', '..#', '.#.', '#..', '###'],
    ' ': ['...', '...', '...', '...', '...'], '-': ['...', '...', '###', '...', '...'],
    '0': ['###', '#.#', '#.#', '#.#', '###'], '1': ['.#.', '##.', '.#.', '.#.', '###'],
    '2': ['##.', '..#', '.#.', '#..', '###'], '3': ['##.', '..#', '.#.', '..#', '##.'],
    '4': ['#.#', '#.#', '###', '..#', '..#'], '5': ['###', '#..', '##.', '..#', '##.'],
    '6': ['.##', '#..', '###', '#.#', '###'], '7': ['###', '..#', '.#.', '.#.', '.#.'],
    '8': ['###', '#.#', '###', '#.#', '###'], '9': ['###', '#.#', '###', '..#', '##.'],
    '+': ['...', '.#.', '###', '.#.', '...'], '.': ['...', '...', '...', '...', '.#.'],
}


def text_width(s):
    return len(s) * 4 - 1


def text(cv, s, x, y, c, shadow=None):
    for i, ch in enumerate(s.upper()):
        g = FONT.get(ch, FONT[' '])
        for r, row in enumerate(g):
            for k, v in enumerate(row):
                if v == '#':
                    if shadow is not None:
                        cv.put(x + i * 4 + k + 1, y + r + 1, shadow)
                    cv.put(x + i * 4 + k, y + r, c)
