"""Three new zone concepts, drawn at the game's texel grid.

Ember Foothills
- What: volcano cones that glow at the crater, columnar basalt, a lava sea on the horizon.
- One exaggerated feature: the big smoking cone with lava rivers running down it.
- Hue family: red-orange and near-black (no zone uses dark reds or black ground).
- Read test: "a volcano land at dusk".

Crystal Canyon
- What: a cave under the ground; a rock ceiling with stalactites, giant faceted crystal spires.
- One exaggerated feature: the spires, three times the height of anything else, teal and magenta.
- Hue family: deep teal-blue with teal and magenta glow (no zone uses teal or a dark cave sky).
- Read test: "a glowing crystal cave".

Haunted Hollow
- What: a big full moon with a sleepy face, crooked trees, a leaning manor, glowing pumpkins.
- One exaggerated feature: the moon, the biggest sky object in the game.
- Hue family: deep violet with warm orange accents (no zone has a violet night with orange).
- Read test: "a friendly spooky night".

All shapes are aliased; masses get an outline in the ramp's darkest tone and
light from the upper left. Scenes take any window size, so the contact
sheet thumbnail and the phone mock come from the same code.
"""
import math

import numpy as np

from kit import Cv, edges, hsh, hx, m_ellipse, m_poly, m_profile, mask_new, ramp, shade_mass, sky_bands

# ---------------------------------------------------------------- Ember
EMBER = {
    'sky': [hx(c) for c in ['#3a0e2a', '#4c112e', '#5e1430', '#741a33', '#8a1e34', '#a22838', '#b8303a', '#cc403a', '#e0503a', '#ea663b', '#f47c3c', '#fa9443', '#ffab4a']],
    'far': ramp('#4a1430', '#5a1a38', '#6c2442', '#86304c'),
    'smoke': ramp('#6e2a44', '#8a3a52', '#a44e62', '#c46a70'),
    'mid': ramp('#1a0e1e', '#2a1828', '#3c2434', '#5a3446'),
    'rim': hx('#d8603a'),
    'lava': [hx(c) for c in ['#a8201c', '#ff6a1e', '#ffa82a', '#ffe36a', '#fff7c4']],
    'crust': ramp('#1a0e18', '#2e1c2a', '#40283a', '#6a4458'),
    'rock': [hx(c) for c in ['#24141e', '#38202c', '#4a2a36']],
}


def cone_pts(cx, base_y, top_y, base_hw, top_hw):
    """Volcano side: steep near the top, flaring at the base."""
    left, right = [], []
    n = 16
    for i in range(n + 1):
        u = i / n
        y = top_y + (base_y - top_y) * u
        hw = top_hw + (base_hw - top_hw) * (u ** 1.7)
        left.append((cx - hw, y))
        right.append((cx + hw, y))
    return left + right[::-1]


def lava_line(cv, x, y, length, salt, pal):
    """A lava river: a wandering 2 px line, yellow core on orange."""
    for i in range(length):
        dx = int(round(math.sin((i + salt * 7) / 5.0) * 1.5))
        xx = x + dx + (i // 9) * (1 if salt % 2 else -1)
        cv.put(xx, y + i, pal[1])
        cv.put(xx + 1, y + i, pal[1] if i > length * 0.6 else pal[2])
        if i < length * 0.6:
            cv.put(xx, y + i, pal[3])


def smoke_plume(cv, cx, top_y, r, salt):
    P = EMBER['smoke']
    for k in range(5):
        rr = r * (0.55 + k * 0.22)
        m = mask_new(cv.w, cv.h)
        x = cx + k * r * 1.1 + hsh(k, salt) * 2
        y = top_y - k * r * 1.5
        m_ellipse(m, x, y, rr, rr * 0.85)
        m_ellipse(m, x - rr * 0.7, y + rr * 0.35, rr * 0.6, rr * 0.5)
        m_ellipse(m, x + rr * 0.75, y + rr * 0.3, rr * 0.55, rr * 0.45)
        shade_mass(cv, m, P, band=2)
        # The crater lights the plume's underside.
        u, d, l, rr_ = edges(m)
        if k < 2:
            cv.paint(d, EMBER['lava'][1])


def ember(w, h, gy, x0=0):
    cv = Cv(w, h)
    S = EMBER['sky']
    sky_bands(cv, S, gy - 170, gy - 18)
    # Ash streaks across the sky.
    for i in range(6):
        y = gy - 150 + i * 19 + int(hsh(i, 3) * 6)
        xs = int(hsh(i, 5) * w * 1.2) - 30
        ln = 40 + int(hsh(i, 9) * 50)
        c = S[max(0, min(len(S) - 1, int((y - (gy - 170)) / 152 * 7) - 1))]
        cv.rect(xs, y, xs + ln, y + 2, c)
        cv.rect(xs + 6, y + 2, xs + ln - 8, y + 3, c)
    # Far cones.
    far = mask_new(w, h)
    cones = []
    period = 170
    for j in range(-1, w // period + 2):
        cx = j * period + 70 - (x0 % period) + int(hsh(j, 1) * 30)
        big = j % 2 == 0
        hgt = 118 if big else 84
        bhw = 96 if big else 70
        cones.append((cx, gy - hgt, bhw, big))
        m_poly(far, cone_pts(cx, gy + 4, gy - hgt, bhw, 9))
    F = EMBER['far']
    cv.paint(far, F[2])
    # Facets: lit left flank, shaded right flank.
    yy, xx = np.mgrid[0:h, 0:w]
    for cx, top, bhw, big in cones:
        rel = (yy - top) / max(1, gy - top)
        litl = far & (xx < cx - 3 - rel * bhw * 0.28) & (xx > cx - 12 - rel * bhw * 2)
        shd = far & (xx > cx + 2 + rel * bhw * 0.32) & (xx < cx + bhw + 4)
        cv.paint(litl, F[3])
        cv.paint(shd, F[1])
    u, d, l, r = edges(far)
    cv.paint(u | l | r, F[0])
    L = EMBER['lava']
    for i, (cx, top, bhw, big) in enumerate(cones):
        # Crater glow and lava rivers.
        cv.rect(cx - 8, top, cx + 9, top + 2, L[3])
        cv.rect(cx - 6, top - 1, cx + 7, top, L[4])
        cv.rect(cx - 9, top + 2, cx + 10, top + 3, L[1])
        lava_line(cv, cx - 4, top + 3, 34 if big else 22, i * 2 + 1, L)
        lava_line(cv, cx + 3, top + 3, 52 if big else 30, i * 2, L)
        if big:
            smoke_plume(cv, cx + 3, top - 5, 7, i)
    # A lava sea on the horizon, glowing.
    sea = gy - 26
    cv.rect(0, sea, w, gy, L[1])
    cv.rect(0, sea, w, sea + 1, L[3])
    for x in range(0, w, 2):
        cv.put(x + (0 if (x // 2) % 2 else 1), sea + 1, L[3])
    for i in range(w // 9 + 1):
        x = i * 9 + int(hsh(i, 11) * 6) - (x0 % 9)
        y = sea + 3 + int(hsh(i, 12) * 9)
        cv.rect(x, y, x + 4 + int(hsh(i, 13) * 5), y + 1, L[2])
    # A low basalt shore between the lava sea and the walking line.
    shore = mask_new(w, h)
    m_profile(shore, [gy - 12 + int(2 * math.sin((x + x0) / 7)) + int(hsh(x // 4, 14) * 2) for x in range(w)])
    shade_mass(cv, shore, EMBER['mid'], band=1, top_only=True)
    u, d, l, r = edges(shore)
    cv.paint(u, EMBER['rim'])
    # Mid: basalt column mesas.
    mid = mask_new(w, h)
    tops = np.full(w, h, int)
    colx = np.zeros(w, int)
    period = 110
    for j in range(-1, w // period + 2):
        base = j * period - int(x0 * 1.4) % period + int(hsh(j, 21) * 20)
        width = 46 + int(hsh(j, 22) * 26)
        hgt = 22 + int(hsh(j, 23) * 20)
        for c in range(0, width, 7):
            ch = hgt - abs(c - width / 2) * 0.45 + int(hsh(j * 31 + c, 24) * 9) - 4
            for x in range(base + c, base + c + 7):
                if 0 <= x < w and int(gy - 6 - ch) < tops[x]:
                    tops[x] = int(gy - 6 - ch)
                    colx[x] = x - base - c
    m_profile(mid, tops)
    M = EMBER['mid']
    cv.paint(mid, M[2])
    # Columns: a dark joint every 5 px, a lit left face, a hot rim on each cap.
    for x in range(w):
        if tops[x] >= h:
            continue
        col = colx[x]
        if col == 0:
            cv.rect(x, tops[x] + 3, x + 1, gy, M[0])
        elif col in (1, 2):
            cv.rect(x, tops[x] + 3, x + 1, gy, M[3])
        elif col in (5, 6):
            cv.rect(x, tops[x] + 3, x + 1, gy, M[1])
        # A hexagonal cap: a lit oval top lit orange by the lava.
        cv.put(x, tops[x], M[0])
        cv.put(x, tops[x] + 1, EMBER['rim'] if col not in (0, 6) else M[0])
        cv.put(x, tops[x] + 2, hx('#a8443a') if col not in (0, 6) else M[0])
        cv.put(x, tops[x] + 3, M[0])
    for x in range(1, w - 1):
        if tops[x] < h:
            for y in range(min(tops[x - 1], tops[x + 1]), tops[x]):
                if y > 0 and not mid[y, x - 1] or not mid[y, x + 1]:
                    pass
            if tops[x - 1] > tops[x]:
                cv.rect(x, tops[x], x + 1, min(tops[x - 1], gy) + 1, M[0])
            if tops[x + 1] > tops[x]:
                cv.rect(x, tops[x], x + 1, min(tops[x + 1], gy) + 1, M[0])
    ground_ember(cv, w, h, gy, x0)
    return cv


def ground_ember(cv, w, h, gy, x0):
    C = EMBER['crust']
    R = EMBER['rock']
    L = EMBER['lava']
    cv.rect(0, gy, w, h, R[1])
    # Strata.
    for k, (y0, c) in enumerate([(gy + 14, R[2]), (gy + 26, R[0]), (gy + 40, R[2])]):
        for x in range(w):
            yy = y0 + int(2 * math.sin((x + x0 * 1) / (11 + k * 4) + k))
            cv.rect(x, yy, x + 1, yy + 2, c)
    # Glowing cracks.
    for i in range(w // 37 + 2):
        x = i * 37 + int(hsh(i, 31) * 20) - (x0 % 37)
        y = gy + 8
        for s in range(10 + int(hsh(i, 32) * 14)):
            x += 1 if hsh(i * 13 + s, 33) > 0.5 else -1
            y += 1
            cv.put(x, y, L[1])
            if s % 3 == 0:
                cv.put(x + 1, y, L[2])
    # The crust: black basalt slabs with lit tops.
    cv.rect(0, gy, w, gy + 7, C[2])
    cv.rect(0, gy, w, gy + 1, C[3])
    cv.rect(0, gy + 7, w, gy + 8, C[0])
    for i in range(w // 14 + 2):
        x = i * 14 + int(hsh(i, 41) * 4) - (x0 % 14)
        cv.rect(x, gy + 1, x + 1, gy + 7, C[0])
        cv.rect(x + 1, gy + 1, x + 2, gy + 6, C[3])
        cv.put(x + 1, gy, hx('#7a5a6a'))
    # Lava pockets on the walking line.
    for i in range(w // 61 + 2):
        x = i * 61 + 20 + int(hsh(i, 51) * 20) - (x0 % 61)
        pw = 8 + int(hsh(i, 52) * 6)
        cv.rect(x, gy, x + pw, gy + 3, L[1])
        cv.rect(x + 1, gy, x + pw - 1, gy + 1, L[3])
        cv.put(x + 2, gy - 1, L[3])
        cv.rect(x - 1, gy, x, gy + 4, C[0])
        cv.rect(x + pw, gy, x + pw + 1, gy + 4, C[0])
        cv.rect(x, gy + 3, x + pw, gy + 4, C[0])
    # Obsidian shards and little flames above the line.
    for i in range(w // 19 + 2):
        x = i * 19 + int(hsh(i, 61) * 9) - (x0 % 19)
        if hsh(i, 62) > 0.45:
            for k in range(3):
                cv.rect(x + k, gy - (3 - abs(k - 1) * 2), x + k + 1, gy, C[1] if k else C[3])
            cv.put(x + 1, gy - 3, C[0])
        else:
            cv.put(x, gy - 1, L[1])
            cv.put(x + 1, gy - 1, L[2])
            cv.put(x + 1, gy - 2, L[2])
            cv.put(x + 1, gy - 3, L[3])
            cv.put(x + 2, gy - 1, L[1])


# ---------------------------------------------------------------- Crystal
CRYSTAL = {
    'sky': [hx(c) for c in ['#070f22', '#0a1830', '#0d2440', '#103252', '#144264', '#185474', '#1e6880']],
    'ceil': ramp('#04080f', '#0a1222', '#121c34', '#1e2c4a'),
    'wall': ramp('#0f2440', '#163050', '#1e3e62', '#2a5276'),
    'teal': ramp('#0b3e4c', '#178894', '#27c2bc', '#7af2dc', '#e6fff6'),
    'teal_far': ramp('#14485e', '#1f7486', '#2f9ea6', '#5ccac4'),
    'mag': ramp('#4a0c44', '#9a2084', '#e03aa8', '#ff8ad2', '#fff0fa'),
    'mag_far': ramp('#3e1a52', '#6e2c78', '#9a4494', '#c66ab4'),
    'rock': ramp('#0c1224', '#1a2644', '#24345a', '#3a5080'),
}


def spire(cv, cx, base_y, hgt, hw, R, tilt=0.0, glint=True):
    """A faceted hexagonal crystal: lit left facet, base middle facet, dark right facet, a point."""
    tip_h = hw * 1.6
    tx = cx + tilt * hgt
    body_top = base_y - hgt + tip_h
    btx = cx + tilt * (hgt - tip_h)
    m = mask_new(cv.w, cv.h)
    pts = [(cx - hw, base_y), (btx - hw, body_top), (tx, base_y - hgt), (btx + hw, body_top), (cx + hw, base_y)]
    m_poly(m, pts)
    cv.paint(m, R[2])
    yy, xx = np.mgrid[0:cv.h, 0:cv.w]
    # Ridge lines run from the tip down at a third and two thirds of the width.
    frac = np.clip((base_y - yy) / max(1, hgt), 0, 1)
    axis = cx + tilt * (base_y - yy)
    lx = axis - hw * 0.35 * np.minimum(1, (base_y - yy - 0) / max(1, hgt - tip_h) * 0 + 1)
    tipzone = yy < body_top
    k = np.where(tipzone, (yy - (base_y - hgt)) / max(1, tip_h), 1.0)
    left_edge = axis - hw * 0.3 * k
    right_edge = axis + hw * 0.35 * k
    cv.paint(m & (xx < left_edge), R[3])
    cv.paint(m & (xx >= right_edge), R[1])
    u, d, l, r = edges(m)
    cv.paint(u | l | r | d, R[0])
    if glint and len(R) > 4:
        gx = int(round(btx - hw * 0.6))
        for i in range(3, min(12, int(hgt * 0.3))):
            cv.put(gx + int(tilt * -i) , int(body_top + i), R[4])
    return m


def crystal(w, h, gy, x0=0):
    cv = Cv(w, h)
    S = CRYSTAL['sky']
    sky_bands(cv, S, gy - 175, gy - 20)
    # Glowing motes.
    for i in range(w // 6):
        x = int(hsh(i, 71) * w)
        y = gy - 30 - int(hsh(i, 72) * 140)
        if hsh(i, 73) > 0.6:
            cv.put(x, y, CRYSTAL['teal'][3] if i % 3 else CRYSTAL['mag'][3])
    # Far canyon walls, framing the view, with strata.
    W = CRYSTAL['wall']
    wall = mask_new(w, h)
    tops = np.full(w, h, int)
    period = 230
    for x in range(w):
        u = (x + int(x0 * 0.35)) % period
        if u < 50:
            t = gy - 120 + int(abs(u - 25) * 0.4)
        elif u < 70:
            t = gy - 120 + (u - 50) * 4
        elif u < 200:
            t = gy - 36 + int(4 * math.sin(u / 9))
        else:
            t = gy - 36 - (u - 200) * 3
        tops[x] = t
    m_profile(wall, tops)
    shade_mass(cv, wall, W, band=1, top_only=True)
    for k in range(5):
        for x in range(w):
            y = gy - 20 - k * 20 + int(1.5 * math.sin((x + x0 * 0.35) / 13 + k))
            if wall[y, x] and y > tops[x] + 2:
                cv.put(x, y, W[1])
                if k % 2 == 0:
                    cv.put(x, y + 1, W[0])
    # Giant far spires.
    for j in range(-1, w // 90 + 2):
        cx = j * 90 + 40 - int(x0 * 0.35) % 90 + int(hsh(j, 81) * 20)
        mag = j % 3 == 1
        R = CRYSTAL['mag_far'] if mag else CRYSTAL['teal_far']
        hgt = 100 + int(hsh(j, 83) * 50)
        spire(cv, cx, gy - 8, hgt, 9 + int(hsh(j, 84) * 4), R, tilt=(hsh(j, 85) - 0.5) * 0.12, glint=False)
        spire(cv, cx + 14, gy - 8, int(hgt * 0.55), 6, R, tilt=0.12, glint=False)
    # The cave ceiling with stalactites, crystal tipped.
    C = CRYSTAL['ceil']
    ceil = mask_new(w, h)
    ctop = gy - 175
    cy = np.zeros(w, int)
    for x in range(w):
        u = x + int(x0 * 0.35)
        cy[x] = max(0, ctop + 8 + int(4 * math.sin(u / 17)) + int(3 * math.sin(u / 7)))
    for x in range(w):
        ceil[: cy[x], x] = True
    for j in range(-1, w // 23 + 2):
        cx = j * 23 - int(x0 * 0.35) % 23 + int(hsh(j, 91) * 10)
        ln = 8 + int(hsh(j, 92) * 22)
        base = cy[min(w - 1, max(0, cx))]
        m_poly(ceil, [(cx - 4, base - 1), (cx + 4, base - 1), (cx, base + ln)])
        if hsh(j, 93) > 0.45:
            R = CRYSTAL['teal'] if j % 3 else CRYSTAL['mag']
            tip = mask_new(w, h)
            m_poly(tip, [(cx - 2, base + ln - 6), (cx + 2, base + ln - 6), (cx, base + ln + 3)])
            ceil &= ~tip
            shade_mass(cv, tip, R, band=1)
    ceil[: max(0, ctop), :] = True
    shade_mass(cv, ceil, C, band=1)
    for j in range(-1, w // 23 + 2):
        cx = j * 23 - int(x0 * 0.35) % 23 + int(hsh(j, 91) * 10)
        ln = 8 + int(hsh(j, 92) * 22)
        base = cy[min(w - 1, max(0, cx))]
        if hsh(j, 93) > 0.45:
            R = CRYSTAL['teal'] if j % 3 else CRYSTAL['mag']
            tip = mask_new(w, h)
            m_poly(tip, [(cx - 2, base + ln - 6), (cx + 2, base + ln - 6), (cx, base + ln + 4)])
            shade_mass(cv, tip, R, band=1)
    # Mid: crystal clusters on dark ledges.
    Rk = CRYSTAL['rock']
    ledge = mask_new(w, h)
    lt = np.array([gy - 12 + int(3 * math.sin((x + x0 * 0.6) / 15)) + int(2 * math.sin((x + x0 * 0.6) / 6)) for x in range(w)])
    m_profile(ledge, lt)
    shade_mass(cv, ledge, Rk, band=1, top_only=True)
    for j in range(-1, w // 70 + 2):
        cx = j * 70 + 25 - int(x0 * 0.6) % 70 + int(hsh(j, 101) * 18)
        mag = j % 2 == 0
        R = CRYSTAL['mag'] if mag else CRYSTAL['teal']
        b = gy - 9
        hgt = 32 + int(hsh(j, 103) * 22)
        spire(cv, cx - 9, b, int(hgt * 0.55), 4, R, tilt=-0.28)
        spire(cv, cx + 9, b, int(hgt * 0.6), 4, R, tilt=0.3)
        spire(cv, cx, b, hgt, 6, R, tilt=0.02)
        spire(cv, cx + 4, b + 1, int(hgt * 0.35), 3, CRYSTAL['teal'] if mag else CRYSTAL['mag'], tilt=0.15)
    ground_crystal(cv, w, h, gy, x0)
    return cv


def ground_crystal(cv, w, h, gy, x0):
    R = CRYSTAL['rock']
    T = CRYSTAL['teal']
    Mg = CRYSTAL['mag']
    cv.rect(0, gy, w, h, R[2])
    for k in range(4):
        for x in range(w):
            y = gy + 12 + k * 11 + int(2 * math.sin((x + x0) / (9 + k * 3) + k * 2))
            cv.rect(x, y, x + 1, y + 1, R[1])
            cv.rect(x, y + 1, x + 1, y + 2, R[3] if k % 2 else R[1])
    # Buried gems.
    for i in range(w // 13 + 2):
        x = i * 13 + int(hsh(i, 111) * 9) - (x0 % 13)
        y = gy + 12 + int(hsh(i, 112) * 40)
        P = T if hsh(i, 113) > 0.4 else Mg
        if hsh(i, 114) > 0.5:
            cv.put(x, y - 1, P[3])
            cv.put(x - 1, y, P[2])
            cv.put(x, y, P[2])
            cv.put(x + 1, y, P[1])
            cv.put(x, y + 1, P[1])
    # Walking surface: slate with a glowing teal seam.
    cv.rect(0, gy, w, gy + 6, R[3])
    cv.rect(0, gy, w, gy + 1, hx('#4e6496'))
    cv.rect(0, gy + 6, w, gy + 7, T[2])
    cv.rect(0, gy + 7, w, gy + 8, R[0])
    for i in range(w // 17 + 2):
        x = i * 17 + int(hsh(i, 121) * 6) - (x0 % 17)
        cv.rect(x, gy + 2, x + 6, gy + 3, R[2])
    # Shards above the line.
    for i in range(w // 15 + 2):
        x = i * 15 + int(hsh(i, 131) * 8) - (x0 % 15)
        P = T if hsh(i, 132) > 0.45 else Mg
        hh = 3 + int(hsh(i, 133) * 4)
        for y in range(hh):
            cv.put(x, gy - 1 - y, P[3] if y < hh - 1 else P[4])
            if y < hh - 2:
                cv.put(x + 1, gy - 1 - y, P[1])
        cv.put(x - 1, gy - 1, P[0])
        cv.put(x + 2, gy - 1, P[0])
        if hsh(i, 134) > 0.6:
            cv.put(x + 3, gy - 1, P[2])
            cv.put(x + 3, gy - 2, P[3])


# ---------------------------------------------------------------- Haunted
HAUNT = {
    'sky': [hx(c) for c in ['#200a36', '#2e0e4a', '#3e145c', '#4e1a6c', '#62227c', '#782c8c', '#90389a', '#a8489e']],
    'moon': ramp('#c0904a', '#f2cc6a', '#ffe9a0', '#fff8d8'),
    'halo': [hx('#9456b8'), hx('#a868c4')],
    'hill': ramp('#2c1448', '#36185a', '#421e6a', '#52287c'),
    'manor': ramp('#1a0a2c', '#24103a', '#2e1648', '#3e2058'),
    'win': hx('#ffd45a'),
    'fog': [hx('#8a5aae'), hx('#a676c4')],
    'tree': ramp('#0e0618', '#1a0c2a', '#24123a', '#341c4e'),
    'grass': ramp('#1e0e30', '#3a2258', '#4c2e72', '#7c58aa'),
    'soil': [hx('#24122c'), hx('#341c3c'), hx('#44284c')],
    'pump': ramp('#5a200c', '#c4561a', '#f4862a', '#ffb24a'),
    'stem': ramp('#1e3a1a', '#2e5a26', '#4a8a36', '#78b84a'),
    'glow': hx('#ffe46a'),
}


def moon(cv, cx, cy, r):
    H = HAUNT
    # Halo rings, dithered.
    yy, xx = np.mgrid[0:cv.h, 0:cv.w]
    d = np.sqrt((xx + 0.5 - cx) ** 2 + (yy + 0.5 - cy) ** 2)
    ring1 = (d < r + 8) & (d >= r + 3)
    ring2 = (d < r + 3)
    chk = ((xx + yy) % 2 == 0)
    cv.paint(ring1 & (chk | (d < r + 5)), H['halo'][0])
    cv.paint(ring2, H['halo'][1])
    m = mask_new(cv.w, cv.h)
    m_ellipse(m, cx, cy, r, r)
    M = H['moon']
    cv.paint(m, M[2])
    # Light from the upper left: a lit crescent and a soft shade on the lower right.
    lit = m & (np.sqrt((xx + 0.5 - cx + r * 0.25) ** 2 + (yy + 0.5 - cy + r * 0.25) ** 2) < r * 0.62)
    cv.paint(lit, M[3])
    shd = m & (np.sqrt((xx + 0.5 - cx + r * 0.2) ** 2 + (yy + 0.5 - cy + r * 0.2) ** 2) > r * 1.05)
    cv.paint(shd, M[1])
    # Craters.
    for (ox, oy, cr) in [(0.45, -0.35, 0.16), (0.5, 0.35, 0.12), (-0.55, 0.5, 0.1)]:
        c = mask_new(cv.w, cv.h)
        m_ellipse(c, cx + ox * r, cy + oy * r, cr * r, cr * r)
        cv.paint(c & m, M[1])
        u, dd, l, rr = edges(c & m)
        cv.paint((u | l) & m, M[0])
    u, dd, l, rr = edges(m)
    cv.paint(u | dd | l | rr, M[0])
    # A sleepy smiling face: arcs for eyes, a small smile, pink cheeks.
    K = hx('#5a2e3a')
    pink = hx('#ff9aa8')
    ex = int(r * 0.32)
    ey = int(cy + r * 0.0)
    for sx in (-1, 1):
        x = int(cx) + sx * ex - 2
        cv.put(x, ey, K)
        cv.put(x + 1, ey + 1, K)
        cv.put(x + 2, ey + 1, K)
        cv.put(x + 3, ey, K)
        cv.rect(x, ey + 3, x + 3, ey + 4, pink)
    mx = int(cx) - 2
    my = ey + 4
    cv.put(mx, my, K)
    cv.put(mx + 1, my + 1, K)
    cv.put(mx + 2, my + 1, K)
    cv.put(mx + 3, my, K)


def bat(cv, x, y, flap):
    K = hx('#14081e')
    pts = ['#.....#', '##.#.##', '.#####.', '..#.#..'] if flap else ['.......', '###.###', '.#####.', '..#.#..']
    for r, row in enumerate(pts):
        for c, v in enumerate(row):
            if v == '#':
                cv.put(x + c, y + r, K)
    cv.put(x + 3, y + 2, hx('#ffe46a'))


def crooked_tree(cv, x, gy, hgt, salt, R):
    m = mask_new(cv.w, cv.h)
    lean = (hsh(salt, 1) - 0.5) * 16
    pts_l, pts_r = [], []
    n = 10
    for i in range(n + 1):
        u = i / n
        y = gy - hgt * u
        cx = x + lean * u * u + math.sin(u * 5 + salt) * 3
        hw = 5.5 * (1 - u) + 1.5 + (3 if i == 0 else 0)
        pts_l.append((cx - hw, y))
        pts_r.append((cx + hw, y))
    m_poly(m, pts_l + pts_r[::-1])
    # Curly branches.
    for b in range(4):
        u = 0.45 + b * 0.15
        y0 = gy - hgt * u
        cx = x + lean * u * u + math.sin(u * 5 + salt) * 3
        side = 1 if (b + salt) % 2 else -1
        ln = 10 + hsh(salt, b) * 10
        pts = []
        for s in range(8):
            t = s / 7
            bx = cx + side * ln * t
            by = y0 - ln * 0.7 * t + (t ** 3) * 8
            pts.append((bx, by))
        for (bx, by) in pts:
            m_ellipse(m, bx, by, 1.6, 1.6)
        ex, ey = pts[-1]
        # The curl at the end.
        for s in range(6):
            a = s / 6 * math.pi * 1.4
            m_ellipse(m, ex + side * math.sin(a) * 2.5, ey + 2.5 - math.cos(a) * 2.5, 1, 1)
    shade_mass(cv, m, R, band=1)
    return m


def pumpkin(cv, x, gy, r):
    P = HAUNT['pump']
    m = mask_new(cv.w, cv.h)
    hw = r * 1.25
    m_ellipse(m, x, gy - r + 0.5, hw, r)
    shade_mass(cv, m, P, band=1)
    # Ribs.
    for k in (-0.45, 0.45):
        for yy in range(int(gy - r * 1.7), int(gy)):
            xx = int(round(x + k * hw * (1 - ((yy - (gy - r)) / r) ** 2 * 0.3)))
            if m[min(cv.h - 1, max(0, yy)), min(cv.w - 1, max(0, xx))]:
                cv.put(xx, yy, P[1])
    # Glowing carved face: dark cut rows over bright glow rows.
    G = HAUNT['glow']
    D = P[0]
    ey = int(gy - r * 1.35)
    if r >= 4:
        for sx in (-1, 1):
            ex = int(round(x + sx * r * 0.55)) - (1 if sx < 0 else 0)
            cv.rect(ex, ey, ex + 2, ey + 1, D)
            cv.rect(ex, ey + 1, ex + 2, ey + 2, G)
        my = int(gy - r * 0.75)
        half = max(2, int(r * 0.7))
        cv.rect(int(x) - half, my, int(x) + half + 1, my + 1, D)
        cv.rect(int(x) - half + 1, my + 1, int(x) + half, my + 2, G)
        cv.put(int(x), my + 1, D)
    else:
        cv.put(int(x) - 1, int(gy - r), G)
        cv.put(int(x) + 1, int(gy - r), G)
    # Stem.
    S = HAUNT['stem']
    sy = int(gy - r * 2) - 1
    cv.rect(int(x), sy - 1, int(x) + 2, sy + 2, S[2])
    cv.put(int(x), sy - 1, S[0])
    cv.put(int(x) + 2, sy - 2, S[2])


def manor(cv, x, base, R):
    m = mask_new(cv.w, cv.h)
    m_poly(m, [(x, base), (x + 1, base - 26), (x + 30, base - 28), (x + 31, base)])
    m_poly(m, [(x - 2, base - 25), (x + 15, base - 40), (x + 33, base - 27)])
    m_poly(m, [(x + 20, base - 30), (x + 21, base - 46), (x + 28, base - 47), (x + 28, base - 28)])
    m_poly(m, [(x + 18, base - 45), (x + 26, base - 62), (x + 31, base - 46)])
    m_poly(m, [(x - 4, base), (x - 4, base - 18), (x + 2, base - 19), (x + 2, base)])
    m_poly(m, [(x - 6, base - 17), (x - 1, base - 28), (x + 4, base - 18)])
    shade_mass(cv, m, R, band=1)
    W = HAUNT['win']
    for (wx, wy) in [(x + 5, base - 20), (x + 12, base - 20), (x + 20, base - 12), (x + 7, base - 11), (x + 23, base - 40), (x + 14, base - 32)]:
        cv.rect(wx, wy, wx + 3, wy + 4, W)
        cv.put(wx + 1, wy, hx('#fff6c8'))
        cv.rect(wx + 1, wy + 2, wx + 2, wy + 3, R[1])


def haunted(w, h, gy, x0=0, moon_at=None):
    cv = Cv(w, h)
    H = HAUNT
    S = H['sky']
    sky_bands(cv, S, gy - 175, gy - 20)
    # Stars.
    for i in range(w // 5):
        x = int(hsh(i, 141) * w)
        y = gy - 60 - int(hsh(i, 142) * 130)
        if hsh(i, 143) > 0.7:
            cv.put(x, y, hx('#e8d0ff'))
            if hsh(i, 144) > 0.9:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    cv.put(x + dx, y + dy, hx('#b48ae0'))
    mx, my, mr = moon_at if moon_at is not None else (int(w * 0.28), gy - 130, 30)
    moon(cv, mx, my, mr)
    for i, (bx, by) in enumerate([(0.62, -140), (0.7, -150), (0.8, -132)]):
        bat(cv, int(w * bx), gy + by, i % 2 == 0)
    # Far hills with the leaning manor.
    Hl = H['hill']
    hill = mask_new(w, h)
    tops = np.array([gy - 34 - int(14 * math.sin((x + x0 * 0.35) / 40)) - int(5 * math.sin((x + x0 * 0.35) / 13)) for x in range(w)])
    m_profile(hill, tops)
    shade_mass(cv, hill, Hl, band=1, top_only=True)
    period = 260
    for j in range(-1, w // period + 2):
        x = j * period + 150 - int(x0 * 0.35) % period
        if -40 < x < w + 10:
            base = int(tops[min(w - 1, max(0, x + 14))]) + 4
            manor(cv, x, base, H['manor'])
    # Fog band, dithered at both edges.
    F = H['fog']
    fy = gy - 26
    for x in range(w):
        wv = int(2 * math.sin((x + x0 * 0.5) / 11))
        cv.rect(x, fy + wv + 2, x + 1, gy - 10, F[0])
        if (x % 2) == 0:
            cv.put(x, fy + wv + 1, F[0])
        cv.rect(x, fy + wv + 4, x + 1, fy + wv + 6, F[1])
    # Mid: crooked trees.
    T = H['tree']
    for j in range(-1, w // 80 + 2):
        x = j * 80 + 30 - int(x0 * 0.6) % 80 + int(hsh(j, 151) * 25)
        crooked_tree(cv, x, gy - 4, 46 + int(hsh(j, 152) * 22), j + 7, T)
    ground_haunted(cv, w, h, gy, x0)
    return cv


def ground_haunted(cv, w, h, gy, x0):
    H = HAUNT
    G = H['grass']
    So = H['soil']
    cv.rect(0, gy, w, h, So[1])
    for k in range(3):
        for x in range(w):
            y = gy + 16 + k * 13 + int(2 * math.sin((x + x0) / (10 + k * 5) + k))
            cv.rect(x, y, x + 1, y + 1, So[0])
            cv.rect(x, y + 1, x + 1, y + 2, So[2])
    # Roots.
    for i in range(w // 41 + 2):
        x = i * 41 + int(hsh(i, 161) * 15) - (x0 % 41)
        y = gy + 8
        for s in range(9 + int(hsh(i, 162) * 8)):
            x += 1 if hsh(i * 7 + s, 163) > 0.5 else 0
            cv.put(x, y + s, So[0])
    # Grass mat with a ragged bottom edge and lilac blades.
    for x in range(w):
        bot = gy + 6 + (1 if hsh(x + x0, 171) > 0.6 else 0) + (1 if ((x + x0) // 3) % 4 == 0 else 0)
        cv.rect(x, gy, x + 1, bot, G[2])
        cv.put(x, bot, G[0])
        cv.put(x, gy, G[3])
        cv.put(x, gy + 1, G[3] if (x + x0) % 3 else G[2])
    for i in range(w // 4 + 2):
        x = i * 4 + int(hsh(i, 181) * 3) - (x0 % 4)
        hh = 1 + int(hsh(i, 182) * 3)
        for y in range(hh):
            cv.put(x + (1 if y == hh - 1 and i % 2 else 0), gy - 1 - y, G[3] if y else G[2])
    # Pumpkins on the walking line.
    for i in range(w // 47 + 2):
        x = i * 47 + 12 + int(hsh(i, 191) * 18) - (x0 % 47)
        r = 4 + int(hsh(i, 192) * 3)
        pumpkin(cv, x, gy + 1, r)
        if hsh(i, 193) > 0.7:
            pumpkin(cv, x + r + 6, gy + 1, 3)


SCENES = {'ember': ember, 'crystal': crystal, 'haunted': haunted}
NAMES = {'ember': 'EMBER FOOTHILLS', 'crystal': 'CRYSTAL CANYON', 'haunted': 'HAUNTED HOLLOW'}
