"""Builds the zone contact sheet and the phone mocks of the three new zones.

Run: /opt/homebrew/bin/python3 art/zones3/sheet.py [outdir]
Outputs zones-contact-sheet.png, zone-mock-ember.png, zone-mock-crystal.png,
zone-mock-haunted.png (default outdir ~/Desktop/ThrowTheKnight-assets).
"""
import json
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from existing import H, W, ROOT, all_ids, mode_down2, thumb_half, zones_json  # noqa: E402
from kit import Cv, hx, text, text_width  # noqa: E402
from new import NAMES, SCENES  # noqa: E402

SPR = os.path.join(ROOT, 'assets', 'sprites', 'gba')


def new_thumb(zid):
    """The same half-zoom view as the existing thumbnails: 320x220 texels, halved."""
    th = H * 2
    cv = SCENES[zid](W * 2, th, int(th * 0.74), 0)
    return mode_down2(cv.image())


def label_of(zid):
    z = zones_json()
    q = next((q for q in z['zones'] if q['id'] == zid), None)
    if q is None:
        return NAMES[zid]
    return q['name'].upper().replace('THE ', '')


def contact_sheet(out):
    ids = all_ids()
    per_row = 5
    gap = 6
    lab = 12
    rows = [ids[0:5], ids[5:10], ids[10:12] + ['|', 'ember', 'crystal', 'haunted']]
    sheet_w = 8 + per_row * (W + gap) + 30
    sheet_h = 8 + len(rows) * (H + lab + gap) + 16
    cv = Cv(sheet_w, sheet_h, hx('#1a1626'))
    text(cv, 'THROW THE KNIGHT - ZONES', 8, 4, hx('#ffe9a0'))
    text(cv, 'EXISTING', 8 + text_width('THROW THE KNIGHT - ZONES') + 12, 4, hx('#8a84a8'))
    y = 16
    for row in rows:
        x = 8
        for zid in row:
            if zid == '|':
                # The divider between existing and new zones.
                cv.rect(x + 4, y - 4, x + 7, y + H + lab, hx('#ff6a8a'))
                text(cv, 'NEW', x - 1, y + H + lab + 1, hx('#ff6a8a'))
                x += 14
                continue
            img = thumb_half(zid) if zid not in SCENES else new_thumb(zid)
            new = zid in SCENES
            frame = hx('#ff6a8a') if new else hx('#4a4462')
            cv.rect(x - 1, y - 1, x + W + 1, y + H + 1, frame)
            cv.blit_img(img, x, y)
            text(cv, label_of(zid), x, y + H + 4, hx('#ffffff') if new else hx('#d8d2ee'), shadow=hx('#000000'))
            x += W + gap
        y += H + lab + gap
    img = cv.image()
    img.resize((img.width * 3, img.height * 3), Image.NEAREST).save(out)
    return img


def frame_of(name, frame):
    j = json.load(open(os.path.join(SPR, name + '.json')))
    f = j['frames'][frame]
    im = Image.open(os.path.join(SPR, j['image'])).convert('RGBA')
    return im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))


def mock(zid, out):
    """Phone view 390x664 CSS at 2x: 780x1328 device px, 5 device px per texel (260 texels tall at zoom 1)."""
    k = 5
    tw, th = 156, 266
    gy = int(th * 0.78)
    # World offset and actor columns per zone, so ground props do not sit under the actors.
    x0, kx, b1, b2 = {'ember': (37, 34, 88, 124), 'crystal': (37, 34, 88, 124), 'haunted': (52, 36, 84, 128)}[zid]
    cv = SCENES[zid](tw, th, gy, x0)
    img = cv.image()
    knight = frame_of('knight-balanced', 'cheer-0')
    bomb = frame_of('bomb-small', 'idle-0')
    # Sprite feet rows: last opaque row in each frame.
    def feet(im):
        a = im.split()[3]
        bb = a.getbbox()
        return bb[3]
    img.alpha_composite(knight, (kx, gy - feet(knight) + 1))
    img.alpha_composite(bomb, (b1, gy - feet(bomb) + 1))
    img.alpha_composite(bomb, (b2, gy - feet(bomb) + 1))
    big = img.resize((tw * k, th * k), Image.NEAREST).crop((0, 0, 780, 1328))
    big.save(out)
    return big


if __name__ == '__main__':
    outdir = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Desktop/ThrowTheKnight-assets')
    os.makedirs(outdir, exist_ok=True)
    contact_sheet(os.path.join(outdir, 'zones-contact-sheet.png'))
    for zid in SCENES:
        mock(zid, os.path.join(outdir, f'zone-mock-{zid}.png'))
    print('written to', outdir)
