"""Thumbnails of the existing zones, cut from the game's real baked strips.

One strip texel is one thumbnail pixel (the game's own pixel grid at zoom 1).
Layers as in art/zones/view.ts: sky picture on the ground line (top colour
above), fixed sky object, far strip, mid strip, ground strip.
"""
import json
import os
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
LAND = os.path.join(ROOT, 'assets', 'landscape')
W, H = 160, 110
GROUND_Y = 84
SLOTS = [0, 205, 320, 440, 650, 880, 1300, 1800, 2800, 3405]

_cache = {}


def zones_json():
    if 'z' not in _cache:
        _cache['z'] = json.load(open(os.path.join(LAND, 'zones.json')))
    return _cache['z']


def strip_pixel_source(kind, order_key):
    z = zones_json()
    tiles = z['orders'][order_key][kind]
    info = z['strips'][kind]
    return tiles, info


def tile_img(name):
    if name not in _cache:
        _cache[name] = Image.open(os.path.join(LAND, name)).convert('RGBA')
    return _cache[name]


def strip_crop(kind, order_key, u0, width):
    """Returns the strip columns u0..u0+width as one RGBA image."""
    z = zones_json()
    tiles, info = strip_pixel_source(kind, order_key)
    tw = info['tileW']
    out = Image.new('RGBA', (width, info['heightPx']), (0, 0, 0, 0))
    x = 0
    while x < width:
        u = u0 + x
        ti, off = divmod(u, tw)
        n = min(tw - off, width - x)
        t = tile_img(z['tiles'][tiles[ti]])
        out.paste(t.crop((off, 0, off + n, t.height)), (x, 0))
        x += n
    return out


def find_slot(zid):
    """An order that holds the zone, and the zone's slot span in metres."""
    z = zones_json()
    fixed = {'camp': 0, 'edge': 7, 'beyond': 8}
    key = next(iter(z['orders']))
    if zid in fixed:
        i = fixed[zid]
        return key, SLOTS[i], SLOTS[i + 1]
    for key in z['orders']:
        ids = key.split(',')
        if zid in ids:
            i = ids.index(zid) + 1
            return key, SLOTS[i], SLOTS[i + 1]
    raise KeyError(zid)


def thumb(zid, centre_m=None, w=W, h=H, ground_y=GROUND_Y, sky_obj=True):
    z = zones_json()
    zone = next(q for q in z['zones'] if q['id'] == zid)
    key, s0, s1 = find_slot(zid)
    m = centre_m if centre_m is not None else (s0 + min(s1, s0 + 400)) / 2
    img = Image.new('RGBA', (w, h))
    sky = Image.open(os.path.join(LAND, zone['sky']['file'])).convert('RGBA')
    img.paste(sky.getpixel((0, 0)), (0, 0, w, h))
    top = ground_y - sky.height
    for x0 in range(0, w, sky.width):
        img.alpha_composite(sky, (x0, top)) if top >= 0 else img.paste(sky.crop((0, -top, sky.width, sky.height)), (x0, 0))
    if sky_obj:
        for c in zone['clouds']:
            if c.get('parallax') == 0 and c.get('speed') == 0:
                o = Image.open(os.path.join(LAND, c['file'])).convert('RGBA')
                img.alpha_composite(o, (int(w * 0.24 - o.width / 2), max(2, int(ground_y * 0.3 - o.height / 2))))
    pxm = z['pxPerM']
    for kind in ('far', 'mid', 'ground'):
        info = z['strips'][kind]
        u0 = int(round(m * pxm * info['parallax'] + info['originPx'] - w / 2))
        cr = strip_crop(kind, key, u0, w)
        bottom = ground_y + info['baseline']
        img.alpha_composite(cr, (0, bottom - cr.height)) if bottom - cr.height >= 0 else img.alpha_composite(cr.crop((0, cr.height - bottom, w, cr.height)), (0, 0))
    soil = zone['ground']['soil']
    gb = ground_y + z['strips']['ground']['baseline']
    if gb < h:
        img.paste(soil, (0, gb, w, h))
    return img


def all_ids():
    return ['camp', 'fields', 'village', 'wood', 'fen', 'moor', 'coast', 'edge', 'beyond', 'dunes', 'grove', 'ridge']


if __name__ == '__main__':
    out = Image.new('RGBA', (W * 6 + 50, H * 2 + 10), (20, 20, 30, 255))
    for i, zid in enumerate(all_ids()):
        out.paste(thumb(zid), ((i % 6) * (W + 10), (i // 6) * (H + 10)))
    out = out.resize((out.width * 2, out.height * 2), Image.NEAREST)
    import sys
    out.save(sys.argv[1] if len(sys.argv) > 1 else 'existing-zones.png')


def mode_down2(img):
    """Halves an image: each 2x2 block becomes its most common colour (ties: top-left)."""
    w, h = img.width // 2, img.height // 2
    src = img.load()
    out = Image.new('RGBA', (w, h))
    dst = out.load()
    for y in range(h):
        for x in range(w):
            px = [src[2 * x, 2 * y], src[2 * x + 1, 2 * y], src[2 * x, 2 * y + 1], src[2 * x + 1, 2 * y + 1]]
            best = max(px, key=lambda p: (px.count(p), -px.index(p)))
            dst[x, y] = best
    return out


def thumb_half(zid, centre_m=None):
    """The game's half-zoom view: a 320x220 texel window, halved by 2x2 mode."""
    return mode_down2(thumb(zid, centre_m, w=W * 2, h=H * 2, ground_y=int(H * 2 * 0.74)))
