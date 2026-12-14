"""
Wahrzeichen der Modellstadt, dritte Runde: Burg (Burgberg Nebelhafen, Burg Felsenstein), Burgruine
(Nebelinsel), Kloster (Felsenburg), Strandbad (Felsenburg) und Fischerhafen (Nebelinsel).
Bausteine und Ausgabe aus wahrzeichen.py / wahrzeichen2.py. Maße folgen dem Stadtplan
(cityGenerator.ts, drawZone); Modell-Y = -(Karten-y), Ursprung wie in landmarks3d.ts angegeben.

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/wahrzeichen3.py -- public/models [vorschau-ordner] [nur,modelle]
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wahrzeichen as W  # noqa: E402
from wahrzeichen import Model, mat  # noqa: E402
from wahrzeichen2 import frustum, CANVAS, RED, CREAM, BLUE, YELLOW, GREEN  # noqa: E402

STONE = lambda: mat('burgstein', '#d2c7a8')
STONE_DARK = lambda: mat('burgstein_dunkel', '#a99d82')
RUIN = lambda: mat('ruinenstein', '#c9c0a8')
MOSS = lambda: mat('moos', '#7f9a5a')
SLATE = W.SLATE
TRIM = W.TRIM
GLASS = W.GLASS
WOOD = W.WOOD
DARK = W.DARK
WHITE = W.WHITE
GOLD = W.GOLD
FLAG = lambda: mat('fahne', '#d23b2f')
CLOISTER = lambda: mat('klosterstein', '#e6dcc4')
ROOF_BROWN = lambda: mat('klosterdach', '#8c5a3f')
TOWER_ROOF = lambda: mat('turmdach', '#5d4637')
HERBS = lambda: mat('kraeuter', '#6fae4a')
HERBS_DARK = lambda: mat('kraeuter_dunkel', '#4e8a3a')
LAVENDER = lambda: mat('lavendel', '#8e7bb4')
SOIL = lambda: mat('beeterde', '#5e4632')
PATH = lambda: mat('kiesweg', '#d8ccb0')
PLANK = lambda: mat('planken', '#9a7048')
PLANK_DARK = lambda: mat('planken_dunkel', '#6f4e30')
NET = lambda: mat('netz', '#55666f')
HUT = lambda: mat('huette', '#efe5cf')
SAND = lambda: mat('sand', '#efdfae')


def crenel(M, x0, y0, x1, y1, z, m, step=1.6, h=1.0, w=0.7):
    """Zinnen entlang einer Strecke (auf der Mauerkrone)."""
    L = math.hypot(x1 - x0, y1 - y0)
    n = max(1, int(L / step))
    dx, dy = (x1 - x0) / L, (y1 - y0) / L
    nx, ny = -dy * w / 2, dx * w / 2
    for i in range(n):
        t = (i + 0.25) / n
        t1 = t + 0.5 / n
        a = (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
        b = (x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1)
        M.prism([(a[0] - nx, a[1] - ny), (b[0] - nx, b[1] - ny), (b[0] + nx, b[1] + ny), (a[0] + nx, a[1] + ny)], z, z + h, m)


def wall(M, x0, y0, x1, y1, z0, z1, thick, m, top=None):
    L = math.hypot(x1 - x0, y1 - y0)
    nx, ny = -(y1 - y0) / L * thick / 2, (x1 - x0) / L * thick / 2
    M.prism([(x0 - nx, y0 - ny), (x1 - nx, y1 - ny), (x1 + nx, y1 + ny), (x0 + nx, y0 + ny)], z0, z1, m, top)


def round_tower(M, x, y, r, z0, z1, m, roof=None, n=10):
    M.cyl(x, y, r, z0, z1, m, n=n)
    M.cyl(x, y, r + 0.35, z1 - 0.6, z1, m, n=n)
    if roof:
        M.cone(x, y, r + 0.6, z1, r * 2.0, roof(), n=n)
    else:
        for i in range(n):
            if i % 2 == 0:
                a0 = 2 * math.pi * i / n
                a1 = 2 * math.pi * (i + 1) / n
                M.prism([(x + (r - 0.3) * math.cos(a0), y + (r - 0.3) * math.sin(a0)), (x + (r + 0.35) * math.cos(a0), y + (r + 0.35) * math.sin(a0)),
                         (x + (r + 0.35) * math.cos(a1), y + (r + 0.35) * math.sin(a1)), (x + (r - 0.3) * math.cos(a1), y + (r - 0.3) * math.sin(a1))][::-1], z1, z1 + 1.0, m)


# ---------- Burg (Ursprung = Mitte des Mauerrings; Karte: Ringmitte bei (cx-6, cy-12)) ----------

def burg():
    M = Model('burg')
    FOUND = -12.0  # Fundament reicht in den Hang
    ring = [(30 * math.cos(i / 6 * 2 * math.pi), -20 * math.sin(i / 6 * 2 * math.pi)) for i in range(6)]
    # Burghof (Plattform) und Ringmauer mit Wehrgang
    M.prism(ring, FOUND, 0.4, STONE_DARK(), top=PATH())
    for i in range(6):
        (x0, y0), (x1, y1) = ring[i], ring[(i + 1) % 6]
        wall(M, x0, y0, x1, y1, FOUND, 7.5, 1.6, STONE())
        L = math.hypot(x1 - x0, y1 - y0)
        ox, oy = -(y1 - y0) / L * 0.8, (x1 - x0) / L * 0.8
        crenel(M, x0, y0, x1, y1, 7.5, STONE())
    # Ecktürme mit spitzen Schieferhelmen
    for (x, y) in ring:
        round_tower(M, x, y, 3.6, FOUND, 12.5, STONE(), roof=SLATE)
    # Torhaus im Süden (Karte unten → Modell -Y), zwischen den Ringpunkten 1 und 2
    gx, gy = (ring[1][0] + ring[2][0]) / 2, (ring[1][1] + ring[2][1]) / 2
    M.box(gx - 4.5, gx + 4.5, gy - 2.5, gy + 2.5, FOUND, 10, STONE())
    crenel(M, gx - 4.5, gy - 2.5, gx + 4.5, gy - 2.5, 10, STONE())
    crenel(M, gx - 4.5, gy + 2.5, gx + 4.5, gy + 2.5, 10, STONE())
    M.panel_y(gy - 2.5, gx - 1.8, gx + 1.8, 0.4, 4.6, DARK(), out=-1, arch=1.6)
    M.panel_y(gy - 2.5, gx - 0.4, gx + 0.4, 7.2, 8.6, DARK(), out=-1)
    # Bergfried (Karte: box(bx-9, by-9, 18, 14, H20) → Modell x -9..9, y -5..9)
    M.box(-9, 9, -5, 9, 0, 24, STONE())
    M.box(-9.4, 9.4, -5.4, 9.4, 22.4, 23.4, TRIM())
    for (a, b, c, d) in ((-9.4, 9.4, -5.4, -5.4), (-9.4, 9.4, 9.4, 9.4), (-9.4, -9.4, -5.4, 9.4), (9.4, 9.4, -5.4, 9.4)):
        crenel(M, a, c, b, d, 24, STONE(), step=1.8, h=1.3, w=0.8)
    for z in (6, 12, 18):
        M.panel_y(-5, -0.6, 0.6, z, z + 1.8, DARK(), out=-1, arch=0.5)
        M.panel_x(9, 1.4, 2.6, z + 1, z + 2.8, DARK(), out=1, arch=0.5)
        M.panel_x(-9, 1.4, 2.6, z + 1, z + 2.8, DARK(), out=-1, arch=0.5)
    # Fahne
    M.beam((0, 2, 25), (0, 2, 35), 0.3, WOOD())
    M.poly([(0, 2, 34.8), (6, 2, 33.6), (0, 2, 32.2)], FLAG())
    # Palas (Karte: box(bx+4, by+2, 16, 8, H9) → Modell x 4..20, y -10..-2)
    M.box(3, 18, -12, -4, 0, 11, STONE())
    M.gable(3, 18, -12, -4, 11, 5, SLATE(), STONE(), along='x', over=0.4)
    for x in (6, 9.5, 13, 16.5):
        M.panel_y(-12, x - 0.7, x + 0.7, 5.5, 8.5, GLASS(), out=-1, arch=0.6)
        M.panel_y(-12, x - 0.7, x + 0.7, 1.6, 3.6, GLASS(), out=-1, arch=0.5)
    M.box(14.5, 16.1, -9.6, -8, 11, 18, STONE())  # Kamin
    # Kapelle mit Dachreiter im Westen des Hofs
    M.box(-24, -14, -6, 2, 0, 8, STONE())
    M.gable(-24, -14, -6, 2, 8, 3.6, SLATE(), STONE(), along='x', over=0.3)
    M.cyl(-16, -2, 0.9, 11.6, 13.5, WOOD(), n=6)
    M.cone(-16, -2, 1.1, 13.5, 3, SLATE(), n=6)
    M.panel_y(-6, -20, -18, 2.5, 5.8, GLASS(), out=-1, arch=0.9)
    # Brunnen im Hof
    M.cyl(-4, -12, 1.6, 0.4, 1.6, STONE_DARK(), n=10)
    M.beam((-5.4, -12, 1.6), (-5.4, -12, 4.2), 0.3, WOOD())
    M.beam((-2.6, -12, 1.6), (-2.6, -12, 4.2), 0.3, WOOD())
    M.gable(-6, -2, -13.4, -10.6, 4.2, 1.2, SLATE(), WOOD(), along='x', over=0.2)
    return M.finish()


# ---------- Burgruine (Nebelinsel; Ursprung = Ellipsenmitte, rx 60, ry 42) ----------

def ruine():
    M = Model('ruine')
    rx, ry = 60 * 0.55, 42 * 0.55
    heights = [4.2, 6.5, 0, 3.1, 7.4, 0, 5.2, 2.8]
    for i in range(8):
        if heights[i] == 0:
            continue
        a0 = i / 8 * 2 * math.pi
        a1 = (i + 0.8) / 8 * 2 * math.pi
        # Mauerstück in drei Teilen mit unregelmäßiger Krone
        for k in range(3):
            t0 = a0 + (a1 - a0) * k / 3
            t1 = a0 + (a1 - a0) * (k + 1) / 3
            h = heights[i] * (0.75 + 0.25 * math.sin(i * 3.1 + k * 1.7)) + 0.6 * k * (1 - k % 2)
            p0 = (rx * math.cos(t0), -ry * math.sin(t0))
            p1 = (rx * math.cos(t1), -ry * math.sin(t1))
            wall(M, *p0, *p1, -3, h, 1.5, RUIN(), top=MOSS())
        # Schießscharte / Fensterbogen im höchsten Stück
        if heights[i] > 6:
            am = (a0 + a1) / 2
            x, y = rx * math.cos(am), -ry * math.sin(am)
            M.beam((x, y, 2.6), (x, y, 4.6), 1.2, DARK(), h=1.8)
        # Steinbrocken davor
        am = (a0 + a1) / 2 + 0.2
        x, y = rx * 1.12 * math.cos(am), -ry * 1.12 * math.sin(am)
        M.box(x - 0.8, x + 0.9, y - 0.6, y + 0.7, -0.4, 0.7, RUIN(), top=MOSS())
    # halber Turm (Karte: box(cx-6, cy-10, 12, 10, H14) → Modell x -6..6, y 0..10), offen nach Süden
    M.box(-6, 6, 8.5, 10, -3, 15, RUIN(), top=MOSS())
    M.box(-6, -4.5, 0, 10, -3, 13.4, RUIN(), top=MOSS())
    M.box(4.5, 6, 0, 10, -3, 11.2, RUIN(), top=MOSS())
    M.box(-6, -1, 0, 1.5, -3, 5.0, RUIN(), top=MOSS())
    # Treppenzahn oben am Turm
    M.box(-6, -2, 8.5, 10, 15, 16.4, RUIN(), top=MOSS())
    M.box(2, 6, 8.5, 10, 15, 15.8, RUIN(), top=MOSS())
    for z in (4, 9):
        M.panel_y(10, -1, 1, z, z + 2.2, DARK(), out=1, arch=0.8)
    # Kellergewölbe-Eingang und Torbogen im Westen
    M.box(-rx - 1.5, -rx + 1.5, -4.5, 4.5, -3, 8, RUIN(), top=MOSS())
    M.panel_x(-rx - 1.5, -1.6, 1.6, 0, 4.2, DARK(), out=-1, arch=1.6)
    return M.finish()


# ---------- Kloster (Felsenburg; Ursprung = Mitte der Zone, 102 × 68) ----------

def kloster():
    M = Model('kloster')
    x0, x1 = -41, 41
    # Fundament reicht in den Hang (das Kloster steht 2 über dem Gelände der Mitte, landmarks3d KLOSTER_LIFT)
    M.box(x0 - 0.3, x1 + 0.3, -24.3, 26.3, -14, 0, CLOISTER())
    M.box(28.6, 39.4, 26.3, 32.4, -14, 0, CLOISTER())
    # Kirche (Karte y0 = -26, 10 tief → Modell-Y 16..26), Höhe 12
    M.box(x0 - 0.3, x1 + 0.3, 15.7, 26.3, 0, 0.9, CLOISTER())
    M.box(x0, x1 - 12, 16, 26, 0, 13, CLOISTER())
    M.gable(x0, x1 - 12, 16, 26, 13, 6, ROOF_BROWN(), CLOISTER(), along='x', over=0.4)
    for x in range(x0 + 5, x1 - 14, 6):
        for y, out in ((16, -1), (26, 1)):
            M.panel_y(y, x - 0.9, x + 0.9, 4.5, 10, GLASS(), out=out, arch=0.9)
    M.disc_x(x0, 21, 10, 1.8, GLASS(), out=-1, n=10)
    M.panel_x(x0, 19.6, 22.4, 0, 4.4, WOOD(), out=-1, arch=1.3)
    # Chor als halbes Achteck im Osten
    M.cyl(x1 - 12, 21, 5, 0, 11, CLOISTER(), n=8, rot=math.pi / 8)
    M.cone(x1 - 12, 21, 5.4, 11, 5, ROOF_BROWN(), n=8, rot=math.pi / 8)
    # Turm (Karte: x0+w-12 … x0+w-2, y0-6 … y0+4 → Modell x 29..39, y 22..32), Höhe 30
    M.box(29, 39, 20, 32, 0, 30, CLOISTER())
    M.box(28.6, 39.4, 19.6, 32.4, 22, 22.8, TRIM())
    for out in (-1, 1):
        M.panel_x(34 + 5 * out, 24.6, 27.4, 24, 28.4, DARK(), out=out, arch=1.0)
    M.panel_y(20, 32.6, 35.4, 24, 28.4, DARK(), out=-1, arch=1.0)
    M.disc_y(20, 34, 19, 1.6, W.CLOCK(), out=-1, n=12)
    M.cone(34, 26, 5.4, 30, 12, TOWER_ROOF(), n=8)
    M.beam((34, 26, 41.5), (34, 26, 44.6), 0.25, GOLD())
    M.beam((33, 26, 43.6), (35, 26, 43.6), 0.25, GOLD())
    # Kreuzgang: Flügel West, Ost, Süd (Höhe 8) mit Arkaden zum Hof
    yS = -24  # Südflügel (Karte y0+h+2 … +8 → Modell -24 … -16)
    wings = [(x0, x0 + 8, yS + 8, 16, 'y'), (x1 - 8, x1, yS + 8, 16, 'y'), (x0, x1, yS, yS + 8, 'x')]
    for (a, b, c, d, along) in wings:
        M.box(a, b, c, d, 0, 8.5, CLOISTER())
        M.gable(a, b, c, d, 8.5, 3.6, ROOF_BROWN(), CLOISTER(), along=along, over=0.4)
    for y in range(yS + 11, 15, 3):
        M.panel_x(x0 + 8, y - 0.9, y + 0.9, 0.4, 3.2, DARK(), out=1, arch=0.8)
        M.panel_x(x1 - 8, y - 0.9, y + 0.9, 0.4, 3.2, DARK(), out=-1, arch=0.8)
        for x, out in ((x0, -1), (x1, 1)):
            M.panel_x(x, y - 0.6, y + 0.6, 4.6, 6.8, GLASS(), out=out, arch=0.5)
    for x in range(x0 + 11, x1 - 9, 3):
        M.panel_y(yS + 8, x - 0.9, x + 0.9, 0.4, 3.2, DARK(), out=1, arch=0.8)
        M.panel_y(yS, x - 0.6, x + 0.6, 4.6, 6.8, GLASS(), out=-1, arch=0.5)
    # Kräutergarten: Wegkreuz, Beete, Brunnen in der Mitte
    gx0, gx1, gy0, gy1 = x0 + 8, x1 - 8, yS + 8, 16
    M.box(gx0, gx1, gy0, gy1, 0, 0.12, PATH())
    mx, my = (gx0 + gx1) / 2, (gy0 + gy1) / 2
    for (a, b, c, d) in ((gx0 + 1.5, mx - 1.5, gy0 + 1.5, my - 1.5), (mx + 1.5, gx1 - 1.5, gy0 + 1.5, my - 1.5),
                         (gx0 + 1.5, mx - 1.5, my + 1.5, gy1 - 1.5), (mx + 1.5, gx1 - 1.5, my + 1.5, gy1 - 1.5)):
        # Erdbeet mit Steinkante, darauf Pflanzreihen: zwei Grüntöne und eine Reihe Lavendel im Wechsel
        M.box(a, b, c, d, 0, 0.3, CLOISTER())
        M.box(a + 0.3, b - 0.3, c + 0.3, d - 0.3, 0.3, 0.34, SOIL())
        rows = int((d - c - 0.6) // 1.3)
        for r in range(rows):
            y = c + 0.3 + 0.65 + r * 1.3
            m = (HERBS, HERBS_DARK, LAVENDER)[r % 3]()
            M.box(a + 0.8, b - 0.8, y - 0.36, y + 0.36, 0.34, 0.8 if r % 3 != 2 else 0.95, m)
    M.cyl(mx, my, 2.2, 0, 1.0, CLOISTER(), n=12)
    M.cyl(mx, my, 0.5, 1.0, 2.6, CLOISTER(), n=8)
    return M.finish()


# ---------- Strandbad (Felsenburg; Ursprung = Zonenmitte, etwa 128 × 54) ----------

def strandbad():
    M = Model('strandbad')
    # Badehaus (Karte: minX+6 … +32, minY+2 … +11 → Modell x -57.5 … -31.5, y 16 … 25)
    bx0, bx1, by0, by1 = -57.5, -31.5, 16, 25
    M.box(bx0, bx1, by0, by1, 0, 6, HUT())
    M.box(bx0 - 0.4, bx1 + 0.4, by0 - 0.4, by1 + 0.4, 6, 6.6, BLUE())
    for i in range(8):
        x = bx0 + 1.8 + i * 3.1
        M.panel_y(by0, x - 1.1, x + 1.1, 0.4, 3.8, BLUE() if i % 2 else WHITE(), out=-1)
    # gestreifte Markise
    for i in range(13):
        xa = bx0 + i * 2
        M.poly([(xa, by0, 4.6), (xa + 2, by0, 4.6), (xa + 2, by0 - 2.6, 3.6), (xa, by0 - 2.6, 3.6)], BLUE() if i % 2 else WHITE())
    # Flaggenmast
    M.beam((bx1 + 3, by0, 0), (bx1 + 3, by0, 11), 0.3, WHITE())
    M.poly([(bx1 + 3, by0, 10.8), (bx1 + 7, by0, 10.0), (bx1 + 3, by0, 9.2)], FLAG())
    # Steg in den See (Karte: cx-3 … cx+3, maxY-4 … +30 → Modell y -23 … -57)
    M.box(-3, 3, -57, -22, 0.3, 0.8, PLANK())
    for y in range(-56, -22, 4):
        for x in (-2.6, 2.6):
            M.beam((x, y, -3), (x, y, 0.4), 0.45, PLANK_DARK())
    for y in (-57, -22):
        M.beam((-3, y, 1.6), (3, y, 1.6), 0.2, PLANK_DARK())
    M.beam((-3, -57, 0.8), (-3, -57, 1.6), 0.2, PLANK_DARK())
    M.beam((3, -57, 0.8), (3, -57, 1.6), 0.2, PLANK_DARK())
    # Sprungturm am Stegende
    for (x, y) in ((-2, -55), (2, -55), (-2, -51), (2, -51)):
        M.beam((x, y, 0.8), (x, y, 5), 0.3, WHITE())
    M.box(-2.4, 2.4, -55.4, -50.6, 5, 5.4, PLANK())
    M.box(-0.7, 0.7, -58.5, -55, 5.1, 5.35, WHITE())
    # Bademeister-Turm (Karte: maxX-16 … maxX-9, maxY-18 → Modell x 47 … 55, y -9 … -3)
    tx, ty = 51, -6
    for (dx, dy) in ((-1.6, -1.6), (1.6, -1.6), (-1.6, 1.6), (1.6, 1.6)):
        M.beam((tx + dx * 1.3, ty + dy * 1.3, 0), (tx + dx, ty + dy, 5), 0.28, PLANK_DARK())
    M.box(tx - 2, tx + 2, ty - 2, ty + 2, 5, 5.3, PLANK())
    M.box(tx - 2, tx + 2, ty - 2, ty + 2, 5.3, 6.4, RED())
    M.cone(tx, ty, 3.0, 8.4, 1.4, WHITE(), n=4, rot=math.pi / 4)
    M.beam((tx, ty, 6.4), (tx, ty, 8.4), 0.15, WHITE())
    # Sonnenschirme und Liegen über den Strand verteilt
    cols = [RED, YELLOW, BLUE, GREEN, RED, YELLOW, BLUE]
    spots = [(-18, 10), (-6, 14), (8, 8), (20, 14), (32, 6), (-12, -4), (14, -6)]
    for i, (x, y) in enumerate(spots):
        M.beam((x, y, 0), (x, y, 4.4), 0.18, WHITE())
        n = 8
        for k in range(n):
            a0 = 2 * math.pi * k / n
            a1 = 2 * math.pi * (k + 1) / n
            m = cols[i]() if k % 2 == 0 else WHITE()
            M.poly([(x + 3 * math.cos(a0), y + 3 * math.sin(a0), 3.6), (x + 3 * math.cos(a1), y + 3 * math.sin(a1), 3.6), (x, y, 4.6)], m)
        lx = x + 3.2
        M.box(lx - 0.7, lx + 0.7, y - 1.8, y + 1.4, 0.3, 0.6, WHITE())
        M.poly([(lx - 0.7, y + 1.4, 0.6), (lx + 0.7, y + 1.4, 0.6), (lx + 0.7, y + 2.4, 1.5), (lx - 0.7, y + 2.4, 1.5)], WHITE())
        for (dx, dy) in ((-0.6, -1.6), (0.6, -1.6), (-0.6, 1.2), (0.6, 1.2)):
            M.beam((lx + dx, y + dy, 0), (lx + dx, y + dy, 0.3), 0.12, DARK())
    # Strandkörbe
    for (x, y, c) in ((-26, 2, BLUE), (-22, -8, RED), (26, -12, GREEN)):
        M.box(x - 1.2, x + 1.2, y - 0.9, y + 0.9, 0, 2.6, CREAM())
        M.box(x - 1.3, x + 1.3, y + 0.5, y + 1.0, 1.0, 2.8, c())
        M.box(x - 1.1, x + 1.1, y - 0.9, y + 0.5, 0.6, 0.9, c())
    return M.finish()


# ---------- Fischerhafen (Nebelinsel; Ursprung = Zonenmitte, 150 × 38) ----------

def fischerhafen():
    M = Model('fischerhafen')
    # Kaimauer am Wasser (Südseite, Modell y = -19)
    M.box(-75, 75, -20.5, -18.5, -3, 0.15, STONE_DARK())
    for x in range(-72, 73, 6):
        M.cyl(x, -19.5, 0.35, 0.15, 0.95, DARK(), n=6)
    # Fischerhütten (Karte: minX+8+i*34, minY+3 … +12 → Modell y 7 … 16)
    hut_roofs = [BLUE, RED, GREEN, BLUE]
    for i in range(4):
        hx0 = -75 + 8 + i * 34
        hx1 = hx0 + 14
        M.box(hx0, hx1, 7, 16, 0, 5.4, HUT())
        M.gable(hx0, hx1, 7, 16, 5.4, 3.2, hut_roofs[i](), HUT(), along='x', over=0.5)
        M.panel_y(7, hx0 + 2, hx0 + 4.2, 0, 3.4, WOOD(), out=-1)
        M.panel_y(7, hx0 + 7, hx0 + 9.6, 1.8, 3.6, GLASS(), out=-1)
        M.panel_y(7, hx0 + 10.6, hx1 - 1, 1.8, 3.6, GLASS(), out=-1)
        M.box(hx1 - 3, hx1 - 1.8, 12, 13.2, 6, 9.4, mat('kamin', '#7d6a58'))
        # Netzgestell vor der Hütte
        nx = hx1 + 5
        for dx in (-3.5, 3.5):
            M.beam((nx + dx, 6, 0), (nx + dx, 6, 3.4), 0.25, PLANK_DARK())
        M.beam((nx - 3.6, 6, 3.3), (nx + 3.6, 6, 3.3), 0.2, PLANK_DARK())
        M.poly([(nx - 3.3, 6.05, 3.2), (nx + 3.3, 6.05, 3.2), (nx + 2.8, 6.05, 0.9), (nx - 2.8, 6.05, 0.9)], NET())
    # Holzstege in die Bucht (Karte: x = minX+22, cx+6, maxX-24; von maxY-2 an 30 lang → Modell y -17 … -47)
    for sx in (-53, 6, 51):
        M.box(sx - 3, sx + 3, -47, -17, 0.4, 0.9, PLANK())
        for y in range(-46, -17, 4):
            for x in (sx - 2.7, sx + 2.7):
                M.beam((x, y, -3), (x, y, 1.6), 0.45, PLANK_DARK())
        M.cyl(sx + 2.7, -47, 0.5, -3, 2.2, PLANK_DARK(), n=6)
        M.cyl(sx - 2.7, -47, 0.5, -3, 2.2, PLANK_DARK(), n=6)
    # Fischkisten und Fässer am Kai
    crates = [(-60, -12), (-44, -10), (-30, -14), (-12, -11), (14, -13), (28, -9), (44, -12), (62, -10)]
    for i, (x, y) in enumerate(crates):
        M.box(x - 1.3, x + 1.3, y - 0.9, y + 0.9, 0, 1.2, PLANK())
        M.box(x - 1.2 + 0.4, x + 1.2 + 0.4, y - 0.8, y + 0.8, 1.2, 2.3, PLANK() if i % 2 else PLANK_DARK())
        M.cyl(x + 3.2, y + 0.5, 0.8, 0, 1.9, WOOD(), n=8)
    # Räucherkate mit dickem Schornstein
    M.box(54, 64, -6, 2, 0, 4.5, mat('kate', '#8a6a4c'))
    M.gable(54, 64, -6, 2, 4.5, 2.8, mat('reet', '#a89060'), mat('kate', '#8a6a4c'), along='x', over=0.8)
    M.box(61, 62.8, -3, -1.2, 4, 9.2, mat('kamin', '#7d6a58'))
    return M.finish()


BUILDERS = {
    'burg': burg,
    'ruine': ruine,
    'kloster': kloster,
    'strandbad': strandbad,
    'fischerhafen': fischerhafen,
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
