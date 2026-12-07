#!/usr/bin/env python3
"""
Builds the patch fonts: 0-9 drawn from the game's own 5 x 7 pixel numerals
(art/gba/digits.ts GLYPHS), plus the letters that misread in Pixelify (B reads
as G or 8, Z as 2, C and c as O and o, G as B), at Pixelify Sans's pixel grid and metrics, one static file
per weight. The CSS loads them under the Pixelify families with the
unicode-range in PATCH_RANGE, so every text use changes at once: Pixelify's own
2 and 5 carry corner stubs and read as 8 and S at phone sizes (review 3).

Needs fonttools (pip install fonttools). Run: python3 scripts/digit-font.py
"""
import re
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

ROOT = Path(__file__).resolve().parent.parent
src = (ROOT / 'art/gba/digits.ts').read_text()
GLYPHS = {m.group(1): re.findall(r"'([.#]+)'", m.group(2)) for m in re.finditer(r"'(\d)': \[([^\]]*)\]", src)}
assert len(GLYPHS) == 10 and all(len(g) == 7 for g in GLYPHS.values()), GLYPHS
# The capitals that misread in Pixelify, typed on the same 5 x 7 grid. Every other letter reads well and stays Pixelify.
GLYPHS['B'] = ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.']
GLYPHS['Z'] = ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####']
# C and G: Pixelify's apertures are so narrow that the text outline closes them on a scaled-down label
# ("The Crystal Canyon" read "The Orystal Oanyon" on its gate; G read as B).
GLYPHS['C'] = ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.']
GLYPHS['G'] = ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.']
# c: the same narrow aperture at x-height ("BOOST to climb!" read "olimb", "Edge of Space" "Spaoe"). Five rows (Pixelify's
# x-height, 450 units), with a mouth three rows tall that a scaled-down label's outline cannot close.
GLYPHS['c'] = ['.####', '#....', '#....', '#....', '.####']
# Keep in step with the unicode-range of the patch faces in game.css, splash.css, and audition.css.
PATCH_RANGE = 'U+0030-0039, U+0042-0043, U+0047, U+005A, U+0063'

# Pixelify Sans metrics (units per em 1000): digits sit from y -12 to 631 (7 pixels), x from 60, advance 586 at
# weight 400. Bolder weights widen the vertical stems only: at 600 the box is 476 wide, at 700 it is 481.
UPM, LSB, BASE, TOP = 1000, 60, -12, 631
WEIGHTS = {400: (465, 0, 586), 600: (476, 18, 597), 700: (481, 30, 603)}  # weight: (box width, stem gain, advance)


def build(weight: int) -> None:
    width, gain, adv = WEIGHTS[weight]
    pitch = (width - gain) / 5
    row = (TOP - BASE) / 7
    glyphs, metrics = {'.notdef': TTGlyphPen(None).glyph()}, {'.notdef': (adv, 0)}
    cmap = {}
    for ch, rows in GLYPHS.items():
        pen = TTGlyphPen(None)
        top = BASE + len(rows) * row  # 7 rows for digits and capitals, 5 for a lowercase letter (x-height)
        for r, line in enumerate(rows):
            y1 = round(top - r * row)
            y0 = round(top - (r + 1) * row)
            for m in re.finditer(r'#+', line):  # one rectangle per run of pixels, clockwise
                x0 = round(LSB + m.start() * pitch)
                x1 = round(LSB + m.end() * pitch + gain)
                pen.moveTo((x0, y0)); pen.lineTo((x0, y1)); pen.lineTo((x1, y1)); pen.lineTo((x1, y0)); pen.closePath()
        name = f'digit{ch}' if ch.isdigit() else ch
        glyphs[name] = pen.glyph()
        metrics[name] = (adv, LSB)
        cmap[ord(ch)] = name
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=920, descent=-280)  # the same vertical metrics as Pixelify, so line boxes do not change
    fb.setupNameTable({'familyName': 'Moe Digits', 'styleName': str(weight), 'copyright': 'Original numerals by the Margin of Error authors'})
    fb.setupOS2(usWeightClass=weight, sTypoAscender=920, sTypoDescender=-280, sTypoLineGap=0, usWinAscent=922, usWinDescent=289)
    fb.setupPost()
    out = ROOT / f'assets/fonts/MoeDigits-{weight}.ttf'
    fb.save(str(out))
    print(out.relative_to(ROOT), out.stat().st_size, 'bytes', 'range', PATCH_RANGE)


for w in WEIGHTS:
    build(w)
