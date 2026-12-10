"""
Wahrzeichen der Modellstadt, vierte Runde: Pferderennbahn (Tribüne, weiße Zäune, Zielrichterturm).

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/wahrzeichen4.py -- public/models [vorschau-ordner] [nur,modelle]

Maße folgen dem Stadtplan (cityGenerator, Fall 'rennbahn', Zone 86 × 48):
  äußerer weißer Zaun = Ellipse (rx − 3,5, ry − 3,5), innerer = (rx − 14,5, ry − 14,5),
  Ziellinie bei x = −6 auf der Südgeraden. Die Tribüne steht außen an der Nordgeraden
  (Modell-Y positiv = Norden), Blick nach Süden auf die Bahn.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wahrzeichen as W  # noqa: E402
from wahrzeichen import Model, mat  # noqa: E402
from wahrzeichen2 import ring_ellipse, wall_ellipse  # noqa: E402

WHITE = lambda: mat('zaun_weiss', '#f4f2ea')
CREAM = lambda: mat('tribuene_putz', '#eadfc6')
CONCRETE = lambda: mat('beton', '#b9b5ac')
SEAT = lambda: mat('sitze_gruen', '#2f6b45')
ROOF = lambda: mat('dach_gruen', '#3d6e52')
STEEL = lambda: mat('stahl', '#5d6670', rough=0.5, metal=0.4)
GLASS = lambda: mat('glow_fenster', '#ffe6a8', rough=0.3)
LAMP = lambda: mat('glow_lampen', '#fff1c4', rough=0.4)
RED = lambda: mat('fahne_rot', '#b8322a')
BLUE = lambda: mat('fahne_blau', '#2e5f9e')
GOLD = lambda: mat('fahne_gelb', '#e2b23a')
ROOF_RED = lambda: mat('ziegel', '#a94b33')


def rail(M, rx, ry, n=120, posts=72):
    """Weißer Rennbahnzaun: ein Handlauf auf Pfosten."""
    wall_ellipse(M, rx, ry, 0.95, 1.15, WHITE(), n=n)
    wall_ellipse(M, rx + 0.14, ry + 0.14, 0.95, 1.15, WHITE(), n=n, inward=True)
    ring_ellipse(M, rx, ry, rx + 0.14, ry + 0.14, 1.15, 1.15, WHITE(), n=n)
    for i in range(posts):
        a = 2 * math.pi * (i + 0.5) / posts
        x, y = (rx + 0.07) * math.cos(a), (ry + 0.07) * math.sin(a)
        M.box(x - 0.09, x + 0.09, y - 0.09, y + 0.09, -0.6, 1.0, WHITE())


def tribuene(M, x0=-34.0, x1=34.0, y0=45.4, rows=8):
    """Stufentribüne an der Nordgeraden, Front bei y0, Blick nach Süden."""
    step_d, step_h = 1.05, 0.72
    walk = 1.2
    yb = y0 + walk + rows * step_d          # Rückwand innen
    # Laufgang vor der Tribüne mit niedriger Brüstung
    M.box(x0, x1, y0, y0 + walk, 0, 0.25, CONCRETE())
    M.box(x0, x1, y0, y0 + 0.2, 0, 1.1, CREAM())
    # Sitzstufen: jede Reihe ein Block bis zum Boden (Setzstufe Beton, Sitzfläche grün)
    for k in range(rows):
        a = y0 + walk + k * step_d
        z = 0.9 + (k + 1) * step_h
        M.box(x0, x1, a, a + step_d, 0, z - 0.12, CONCRETE())
        M.box(x0, x1, a + 0.15, a + step_d, z - 0.12, z, SEAT())
    ztop = 0.9 + rows * step_h
    # Treppengänge (hell) zwischen den Blöcken
    for gx in (-17.0, 0.0, 17.0):
        for k in range(rows):
            a = y0 + walk + k * step_d
            z = 0.9 + (k + 1) * step_h
            M.box(gx - 0.7, gx + 0.7, a, a + step_d, z - 0.1, z + 0.02, CREAM())
    # Rückwand und Seitenwände
    M.box(x0 - 0.6, x1 + 0.6, yb, yb + 0.8, 0, ztop + 2.6, CREAM())
    for xs in (x0 - 0.6, x1):
        M.box(xs, xs + 0.6, y0, yb, 0, ztop + 0.4, CREAM())
    # Fensterreihe der Logen in der Rückwand (zur Bahn hin)
    for i in range(14):
        cx = x0 + 2.4 + i * (x1 - x0 - 4.8) / 13
        M.panel_y(yb, cx - 0.9, cx + 0.9, ztop + 0.6, ztop + 2.0, GLASS(), out=-1)
    # Rückseite zur Straße: Fenster im Erdgeschoss
    for i in range(10):
        cx = x0 + 3 + i * (x1 - x0 - 6) / 9
        M.panel_y(yb + 0.8, cx - 1.0, cx + 1.0, 1.4, 3.2, GLASS(), out=1)
    # Kragdach: hinten höher, vorne auf schlanken Stützen
    zr_b, zr_f = ztop + 5.2, ztop + 4.2
    yf = y0 + 0.6
    M.poly([(x0 - 1, yf - 1.2, zr_f), (x1 + 1, yf - 1.2, zr_f), (x1 + 1, yb + 1.0, zr_b), (x0 - 1, yb + 1.0, zr_b)], ROOF())
    M.poly([(x0 - 1, yb + 1.0, zr_b - 0.3), (x1 + 1, yb + 1.0, zr_b - 0.3), (x1 + 1, yf - 1.2, zr_f - 0.3), (x0 - 1, yf - 1.2, zr_f - 0.3)], CREAM())
    M.poly([(x0 - 1, yf - 1.2, zr_f - 0.3), (x1 + 1, yf - 1.2, zr_f - 0.3), (x1 + 1, yf - 1.2, zr_f), (x0 - 1, yf - 1.2, zr_f)], ROOF())
    # Rückwand bis unters Dach
    M.box(x0 - 0.6, x1 + 0.6, yb, yb + 0.8, ztop + 2.6, zr_b - 0.2, CREAM())
    # Stützen vorne und Lampenleiste unter der Dachkante
    for i in range(7):
        cx = x0 + i * (x1 - x0) / 6
        M.box(cx - 0.18, cx + 0.18, yf - 0.18, yf + 0.18, 0.25, zr_f - 0.25, STEEL())
    M.box(x0, x1, yf - 0.9, yf - 0.7, zr_f - 0.5, zr_f - 0.32, LAMP())
    # Fahnen auf dem Dachfirst
    cols = [RED, BLUE, GOLD, BLUE, RED]
    for i, c in enumerate(cols):
        cx = x0 + 6 + i * (x1 - x0 - 12) / 4
        M.box(cx - 0.08, cx + 0.08, yb + 0.6, yb + 0.76, zr_b, zr_b + 4.2, WHITE())
        M.poly([(cx, yb + 0.68, zr_b + 4.1), (cx + 2.2, yb + 0.68, zr_b + 3.7), (cx + 2.2, yb + 0.68, zr_b + 2.7), (cx, yb + 0.68, zr_b + 3.1)], c())
    # Mittelbau: Uhrturm über dem Mittelgang
    M.box(-3.2, 3.2, yb - 0.4, yb + 3.2, zr_b - 0.4, zr_b + 3.0, CREAM())
    M.disc_y(yb - 0.4, 0, zr_b + 1.4, 1.1, GLASS(), out=-1)
    M.poly([(-3.6, yb - 0.8, zr_b + 3.0), (3.6, yb - 0.8, zr_b + 3.0), (0, yb + 1.4, zr_b + 5.0)], ROOF_RED())
    M.poly([(3.6, yb + 3.6, zr_b + 3.0), (-3.6, yb + 3.6, zr_b + 3.0), (0, yb + 1.4, zr_b + 5.0)], ROOF_RED())
    M.poly([(-3.6, yb + 3.6, zr_b + 3.0), (-3.6, yb - 0.8, zr_b + 3.0), (0, yb + 1.4, zr_b + 5.0)], ROOF_RED())
    M.poly([(3.6, yb - 0.8, zr_b + 3.0), (3.6, yb + 3.6, zr_b + 3.0), (0, yb + 1.4, zr_b + 5.0)], ROOF_RED())


def zielturm(M, cx=-8.6, cy=-47.0):
    """Kleiner Zielrichterturm außen an der Ziellinie (Südgerade)."""
    M.box(cx - 1.4, cx + 1.4, cy - 1.4, cy + 1.4, 0, 5.2, WHITE())
    # verglaste Kanzel, Fenster zur Bahn (Norden) und seitlich
    M.box(cx - 1.7, cx + 1.7, cy - 1.7, cy + 1.7, 5.2, 5.4, CREAM())
    M.box(cx - 1.6, cx + 1.6, cy - 1.6, cy + 1.6, 5.4, 7.4, WHITE())
    M.panel_y(cy + 1.6, cx - 1.3, cx + 1.3, 5.7, 7.1, GLASS(), out=1)
    M.panel_x(cx + 1.6, cy - 1.3, cy + 1.3, 5.7, 7.1, GLASS(), out=1)
    M.panel_x(cx - 1.6, cy - 1.3, cy + 1.3, 5.7, 7.1, GLASS(), out=-1)
    M.cone(cx, cy, 2.6, 7.4, 1.8, ROOF_RED(), n=4, rot=math.pi / 4)
    # Zielpfosten mit Scheibe am inneren Zaun
    for (px, py) in ((-6.0, -33.2), (-6.0, -44.8)):
        M.box(px - 0.1, px + 0.1, py - 0.1, py + 0.1, 0, 3.2, WHITE())
        M.disc_y(py, px, 3.0, 0.6, RED(), out=1 if py > -40 else -1)


def rennbahn(rx=86.0, ry=48.0):
    M = Model('rennbahn')
    rail(M, rx - 3.5, ry - 3.5, n=128, posts=84)
    rail(M, rx - 14.5, ry - 14.5, n=112, posts=66)
    tribuene(M)
    zielturm(M)
    return M.finish()


WOOD = lambda: mat('holz', '#8a6a46')
WOOD_DARK = lambda: mat('holz_dunkel', '#5e4630')
INSIDE = lambda: mat('holz_innen', '#b08a5c')


def ruderboot(name, hull_hex):
    """Ruderboot, 6 lang (X, Bug nach +X), 2,2 breit, Wasserlinie z = 0. Schale mit Wandstärke,
    Ruderbänke und zwei eingezogene Riemen."""
    M = Model(name)
    hull = mat('rumpf_' + name, hull_hex)
    top = W.boat_outline(6.0, 2.2, 1.7)
    bot = [(x * 0.82, y * 0.6) for x, y in top]
    inn = [(x * 0.9, y * 0.82) for x, y in top]
    z_top, z_bot, z_floor = 0.7, -0.35, 0.12
    n = len(top)
    for i in range(n):
        j = (i + 1) % n
        M.poly([(*bot[i], z_bot), (*bot[j], z_bot), (*top[j], z_top), (*top[i], z_top)], hull)
        M.poly([(*top[i], z_top), (*top[j], z_top), (*inn[j], z_top), (*inn[i], z_top)], WOOD_DARK())
        M.poly([(*inn[i], z_top), (*inn[j], z_top), (*inn[j], z_floor), (*inn[i], z_floor)], INSIDE())
    M.poly([(*p, z_bot) for p in reversed(bot)], hull)
    M.poly([(*p, z_floor) for p in inn], INSIDE())
    # Ruderbänke
    for x in (-1.6, 0.3):
        M.box(x - 0.3, x + 0.3, -0.85, 0.85, 0.42, 0.52, WOOD())
    # Riemen, eingezogen längs an der Bordwand
    for s in (-1, 1):
        M.beam((-2.2, s * 0.62, 0.6), (1.9, s * 0.55, 0.62), 0.09, WOOD())
        M.box(1.9, 2.6, s * 0.55 - 0.15, s * 0.55 + 0.15, 0.57, 0.63, WOOD())
    return M.finish()


def bootssteg():
    """Bootssteg vom Ufer (Ursprung, +Y = Land) 18 weit ins Wasser (−Y), mit Querstück am Ende,
    Pollern und einem kleinen Kassenhäuschen am Ufer."""
    M = Model('bootssteg')
    y0, y1 = 4.0, -18.0
    # Bohlen quer, leicht verschiedene Töne
    cols = [WOOD, WOOD_DARK, WOOD]
    k = 0
    y = y0
    while y - 0.9 > y1 + 2.4:
        M.box(-1.5, 1.5, y - 0.9, y - 0.06, 0.75, 0.9, cols[k % 3]())
        y -= 0.96
        k += 1
    # letzte Bohle bis ans Querstück
    M.box(-1.5, 1.5, y1 + 2.4, y, 0.75, 0.9, cols[k % 3]())
    M.box(-5.0, 5.0, y1 - 0.2, y1 + 2.4, 0.75, 0.9, WOOD())
    # Pfähle bis unter Wasser, oben als Poller
    for py in (-2.0, -8.0, -14.0):
        for px in (-1.55, 1.55):
            M.box(px - 0.16, px + 0.16, py - 0.16, py + 0.16, -1.5, 1.3, WOOD_DARK())
    for px in (-4.8, -1.6, 1.6, 4.8):
        M.box(px - 0.18, px + 0.18, y1 - 0.18, y1 + 0.18, -1.5, 1.3, WOOD_DARK())
    # Kassenhäuschen
    M.box(2.4, 6.0, 2.6, 6.2, 0, 3.0, mat('putz_weiss', '#f2ece0'))
    M.gable(2.4, 6.0, 2.6, 6.2, 3.0, 1.3, mat('ziegel', '#a94b33'), mat('putz_weiss', '#f2ece0'), along='y', over=0.3, thick=0.12)
    M.panel_x(2.4, 3.4, 5.4, 1.2, 2.3, mat('glow_fenster', '#ffe6a8', rough=0.3), out=-1)
    M.box(2.2, 2.4, 3.3, 5.5, 1.0, 1.15, WOOD())
    return M.finish()


BUILDERS = {
    'rennbahn': rennbahn,
    'ruderboot_gruen': lambda: ruderboot('ruderboot_gruen', '#3f7a52'),
    'ruderboot_weiss': lambda: ruderboot('ruderboot_weiss', '#ece6d6'),
    'ruderboot_blau': lambda: ruderboot('ruderboot_blau', '#3a6a9a'),
    'bootssteg': bootssteg,
}

if __name__ == '__main__':
    for name, build in BUILDERS.items():
        if W.ONLY and name not in W.ONLY:
            continue
        W.clear_scene()
        ob = build()
        W.export(ob)
        if W.PREVIEW:
            os.makedirs(W.PREVIEW, exist_ok=True)
            W.preview(ob)
