"""
Weitere Wahrzeichen der Modellstadt (zweite Runde): Windmühle, Riesenrad, Karussell, Stadion,
Hauptbahnhof, Universität und Friedhofskapelle. Bausteine und Ausgabe aus wahrzeichen.py.

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/wahrzeichen2.py -- public/models [vorschau-ordner] [nur,modelle]

Bewegliche Teile sind eigene Modelle (Ursprung = Drehpunkt), das Spiel dreht sie:
  muehle_fluegel  dreht um die Modell-X-Achse (Welle zeigt nach Westen)
  riesenrad_rad   dreht um die Modell-Y-Achse; Gondeln hängen frei und werden einzeln gesetzt
  karussell       dreht um die Hochachse
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wahrzeichen as W  # noqa: E402
from wahrzeichen import Model, mat  # noqa: E402

STONE = W.STONE
STONE_DARK = W.STONE_DARK
TRIM = W.TRIM
GLASS = W.GLASS
CLOCK = W.CLOCK
WOOD = W.WOOD
DARK = W.DARK
WHITE = W.WHITE
STEEL = W.STEEL
COPPER = W.COPPER
GOLD = W.GOLD

PLASTER = lambda: mat('putz_hell', '#e9dcc0')
CAP = lambda: mat('kappe', '#6e5340')
CANVAS = lambda: mat('segeltuch', '#f3ede0')
ROOF_RED = lambda: mat('ziegel', '#b8573c')
SEAT = lambda: mat('sitze', '#b3473a')
CONCRETE = lambda: mat('beton', '#b9b5ac')
GRASS = lambda: mat('rasen', '#5c9e3c')
TRACK = lambda: mat('laufbahn', '#c0634a')
LINE = lambda: mat('linie', '#f6f4ee')
LAMP = lambda: mat('glow_lampen', '#fff1c4', rough=0.4)
RED = lambda: mat('rot', '#c0392b')
CREAM = lambda: mat('creme', '#f2e8d2')
YELLOW = lambda: mat('gelb', '#e8b33a')
BLUE = lambda: mat('blau', '#2e6f9e')
GREEN = lambda: mat('gruen_lack', '#2f7a4f')
GLASSROOF = lambda: mat('glasdach', '#bcd3df', rough=0.25)


def frustum(M, n, r0, r1, z0, z1, m, rot=0.0, top=None):
    """Kegelstumpf mit n Seiten (z. B. Mühlenturm)."""
    p0 = [(r0 * math.cos(rot + 2 * math.pi * i / n), r0 * math.sin(rot + 2 * math.pi * i / n)) for i in range(n)]
    p1 = [(r1 * math.cos(rot + 2 * math.pi * i / n), r1 * math.sin(rot + 2 * math.pi * i / n)) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n
        M.poly([(*p0[i], z0), (*p0[j], z0), (*p1[j], z1), (*p1[i], z1)], m)
    if top:
        M.poly([(*p, z1) for p in p1], top)


def ring_ellipse(M, rx0, ry0, rx1, ry1, z0, z1, m, n=48):
    """Schräger Ring zwischen zwei Ellipsen (innen z0, außen z1)."""
    for i in range(n):
        a0 = 2 * math.pi * i / n
        a1 = 2 * math.pi * (i + 1) / n
        M.poly([(rx0 * math.cos(a0), ry0 * math.sin(a0), z0), (rx1 * math.cos(a0), ry1 * math.sin(a0), z1),
                (rx1 * math.cos(a1), ry1 * math.sin(a1), z1), (rx0 * math.cos(a1), ry0 * math.sin(a1), z0)][::-1], m)


def wall_ellipse(M, rx, ry, z0, z1, m, n=48, inward=False):
    for i in range(n):
        a0 = 2 * math.pi * i / n
        a1 = 2 * math.pi * (i + 1) / n
        q = [(rx * math.cos(a0), ry * math.sin(a0), z0), (rx * math.cos(a1), ry * math.sin(a1), z0),
             (rx * math.cos(a1), ry * math.sin(a1), z1), (rx * math.cos(a0), ry * math.sin(a0), z1)]
        M.poly(q[::-1] if inward else q, m)


def disc_ellipse(M, rx, ry, z, m, n=48):
    M.poly([(rx * math.cos(2 * math.pi * i / n), ry * math.sin(2 * math.pi * i / n), z) for i in range(n)], m)


# ---------- Windmühle (Holländer) ----------

MILL_HUB = (-5.6, 0.0, 20.2)


def muehle():
    M = Model('muehle')
    # Steinsockel und achteckiger, verjüngter Turm
    M.cyl(0, 0, 7.6, 0, 3.0, STONE_DARK(), n=8, rot=math.pi / 8)
    frustum(M, 8, 6.6, 4.4, 3.0, 18.0, PLASTER(), rot=math.pi / 8)
    # Galerie (Stelling) mit Geländer
    M.cyl(0, 0, 9.4, 7.2, 7.7, WOOD(), n=8, rot=math.pi / 8)
    for i in range(16):
        a = 2 * math.pi * i / 16
        x, y = 9.1 * math.cos(a), 9.1 * math.sin(a)
        M.beam((x, y, 7.7), (x, y, 9.0), 0.18, WOOD())
    for i in range(8):
        a0 = math.pi / 8 + 2 * math.pi * i / 8
        a1 = math.pi / 8 + 2 * math.pi * (i + 1) / 8
        M.beam((9.4 * math.cos(a0), 9.4 * math.sin(a0), 9.0), (9.4 * math.cos(a1), 9.4 * math.sin(a1), 9.0), 0.18, WOOD())
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        M.beam((6.0 * math.cos(a), 6.0 * math.sin(a), 4.0), (9.0 * math.cos(a), 9.0 * math.sin(a), 7.2), 0.25, WOOD())
    # Fenster und Tür
    for i, z in enumerate((4.8, 10.5, 14.5)):
        a = math.pi / 2 + i * 2.1
        r = 6.4 - (z - 3) / 15 * 2.2
        x, y = r * math.cos(a), r * math.sin(a)
        M.beam((x, y, z), (x, y, z + 1.6), 1.0, GLASS(), h=0.2)
    M.panel_x(-6.8, -1.2, 1.2, 0, 2.8, WOOD(), out=-1, arch=0.8)
    # Kappe: bootsförmig, Welle zeigt nach Westen
    M.cyl(0, 0, 4.7, 18.0, 18.6, WOOD(), n=8, rot=math.pi / 8)
    M.box(-4.6, 4.2, -3.6, 3.6, 18.6, 20.0, CAP())
    M.gable(-4.6, 4.2, -3.6, 3.6, 20.0, 3.4, CAP(), CAP(), along='x', over=0.4)
    M.beam((-4.4, 0, 20.2), (MILL_HUB[0], 0, MILL_HUB[2]), 0.9, DARK())
    # Steert (Stange zum Drehen in den Wind) nach Osten
    M.beam((4.2, 0, 19.0), (11.0, 0, 3.5), 0.35, WOOD())
    M.beam((11.0, -1.2, 3.5), (11.0, 1.2, 3.5), 0.3, WOOD())
    return M.finish()


def muehle_fluegel():
    """Vier Flügel mit Gitter und Tuch; Ursprung = Nabe, drehen um X."""
    M = Model('muehle_fluegel')
    M.beam((-1.2, 0, 0), (0.4, 0, 0), 1.6, DARK())  # Nabe auf der Welle
    L = 14.5
    for k in range(4):
        a = k * math.pi / 2
        dy, dz = math.cos(a), math.sin(a)
        # Rute
        M.beam((-0.3, 0, 0), (-0.3, dy * L, dz * L), 0.45, WOOD())
        # Gitter: Längslatte und Querlatten, Tuch zur einen Seite
        ox, oz = -dz, dy  # quer zur Rute
        w = 2.8
        for s in (0.0, 1.0):
            M.beam((-0.25, dy * 3 + ox * w * s, dz * 3 + oz * w * s), (-0.25, dy * L + ox * w * s, dz * L + oz * w * s), 0.16, WOOD())
        for i in range(9):
            t = 3 + (L - 3) * i / 8
            M.beam((-0.25, dy * t, dz * t), (-0.25, dy * t + ox * w, dz * t + oz * w), 0.12, WOOD())
        # Tuch (eine Fläche, beidseitig gezeichnet)
        t0, t1 = 3.4, L - 0.3
        pts = [(-0.18, dy * t0 + ox * 0.15, dz * t0 + oz * 0.15), (-0.18, dy * t1 + ox * 0.15, dz * t1 + oz * 0.15),
               (-0.18, dy * t1 + ox * (w - 0.15), dz * t1 + oz * (w - 0.15)), (-0.18, dy * t0 + ox * (w - 0.15), dz * t0 + oz * (w - 0.15))]
        M.poly(pts, CANVAS())
    return M.finish()


# ---------- Kirmes: Riesenrad und Karussell ----------

WHEEL_R = 22.0
WHEEL_HUB_Z = 30.0


def riesenrad_gestell():
    M = Model('riesenrad_gestell')
    for y in (-3.6, 3.6):
        for x in (-13.0, 13.0):
            M.beam((x, y * 1.2, 0), (0, y, WHEEL_HUB_Z), 0.9, STEEL())
        M.beam((-8.6, y * 1.13, 10), (8.6, y * 1.13, 10), 0.5, STEEL())
        M.beam((-4.4, y * 1.07, 20), (4.4, y * 1.07, 20), 0.4, STEEL())
    M.beam((0, -4.6, WHEEL_HUB_Z), (0, 4.6, WHEEL_HUB_Z), 1.0, DARK())
    # Einstiegsbühne und Kassenhäuschen
    M.box(-6, 6, -5.5, 5.5, 0, 1.2, WOOD())
    M.box(8, 12, -9, -5, 0, 3.4, CREAM())
    M.gable(8, 12, -9, -5, 3.4, 1.4, RED(), CREAM(), along='x', over=0.3)
    M.panel_y(-9, 9, 11, 1.4, 2.6, GLASS(), out=-1)
    return M.finish()


def riesenrad_rad():
    """Rad in der XZ-Ebene, Ursprung = Nabe; dreht um Y."""
    M = Model('riesenrad_rad')
    n = 24
    for y in (-2.6, 2.6):
        for i in range(n):
            a0 = 2 * math.pi * i / n
            a1 = 2 * math.pi * (i + 1) / n
            M.beam((WHEEL_R * math.cos(a0), y, WHEEL_R * math.sin(a0)), (WHEEL_R * math.cos(a1), y, WHEEL_R * math.sin(a1)), 0.5, WHITE())
            M.beam((WHEEL_R * 0.72 * math.cos(a0), y, WHEEL_R * 0.72 * math.sin(a0)), (WHEEL_R * 0.72 * math.cos(a1), y, WHEEL_R * 0.72 * math.sin(a1)), 0.3, WHITE())
        for i in range(12):
            a = 2 * math.pi * i / 12
            M.beam((0, y, 0), (WHEEL_R * math.cos(a), y, WHEEL_R * math.sin(a)), 0.22, WHITE())
    for i in range(12):
        a = 2 * math.pi * i / 12
        x, z = WHEEL_R * math.cos(a), WHEEL_R * math.sin(a)
        M.beam((x, -2.6, z), (x, 2.6, z), 0.35, STEEL())
    # Lichterkette am Kranz (leuchtet nachts)
    for i in range(48):
        a = 2 * math.pi * (i + 0.5) / 48
        x, z = (WHEEL_R + 0.45) * math.cos(a), (WHEEL_R + 0.45) * math.sin(a)
        for y in (-2.6, 2.6):
            M.box(x - 0.18, x + 0.18, y - 0.18, y + 0.18, z - 0.18, z + 0.18, LAMP())
    M.beam((0, -3.0, 0), (0, 3.0, 0), 2.6, STEEL())  # Nabe
    return M.finish()


def gondel(name, color):
    """Gondel: Ursprung = Aufhängung oben, Kabine hängt darunter."""
    M = Model(name)
    M.beam((0, 0, 0), (0, 0, -1.2), 0.25, STEEL())
    M.box(-1.5, 1.5, -1.2, 1.2, -1.6, -1.2, STEEL())
    M.box(-1.4, 1.4, -1.1, 1.1, -4.4, -1.6, color)
    for x in (-1.4, 1.4):
        M.panel_x(x, -0.8, 0.8, -3.2, -1.9, GLASS(), out=1 if x > 0 else -1)
    for y in (-1.1, 1.1):
        M.panel_y(y, -1.0, 1.0, -3.2, -1.9, GLASS(), out=1 if y > 0 else -1)
    M.cone(0, 0, 2.0, -1.7, 0.9, color, n=4, rot=math.pi / 4)
    M.box(-1.5, 1.5, -1.2, 1.2, -4.6, -4.4, DARK())
    return M.finish()


def karussell():
    M = Model('karussell')
    M.cyl(0, 0, 10.2, 0, 0.9, WOOD(), n=24)
    M.cyl(0, 0, 9.6, 0.9, 1.2, CREAM(), n=24)
    M.cyl(0, 0, 1.6, 1.2, 9.0, CREAM(), n=12)
    M.cyl(0, 0, 1.9, 3.0, 4.2, GOLD(), n=12)
    # Dach: rot-weiße Bahnen, Lambrequin-Band
    n = 16
    for i in range(n):
        a0 = 2 * math.pi * i / n
        a1 = 2 * math.pi * (i + 1) / n
        m = RED() if i % 2 == 0 else CREAM()
        M.poly([(10.6 * math.cos(a0), 10.6 * math.sin(a0), 8.6), (10.6 * math.cos(a1), 10.6 * math.sin(a1), 8.6), (0, 0, 13.2)], m)
        M.poly([(10.6 * math.cos(a1), 10.6 * math.sin(a1), 8.6), (10.6 * math.cos(a0), 10.6 * math.sin(a0), 8.6), (0, 0, 8.6)], m)
        M.poly([(10.6 * math.cos(a0), 10.6 * math.sin(a0), 7.6), (10.6 * math.cos(a1), 10.6 * math.sin(a1), 7.6),
                (10.6 * math.cos(a1), 10.6 * math.sin(a1), 8.6), (10.6 * math.cos(a0), 10.6 * math.sin(a0), 8.6)], CREAM() if i % 2 == 0 else RED())
        # Glühbirnen am Rand
        a = (a0 + a1) / 2
        M.box(10.7 * math.cos(a) - 0.2, 10.7 * math.cos(a) + 0.2, 10.7 * math.sin(a) - 0.2, 10.7 * math.sin(a) + 0.2, 7.4, 7.8, LAMP())
    M.cyl(0, 0, 0.5, 13.0, 14.4, GOLD(), n=6)
    # Pferde auf Stangen
    colors = [WHITE, CREAM, YELLOW, BLUE]
    for i in range(8):
        a = 2 * math.pi * i / 8
        x, y = 7.2 * math.cos(a), 7.2 * math.sin(a)
        M.cyl(x, y, 0.12, 1.2, 8.6, GOLD(), n=4)
        tx, ty = -math.sin(a), math.cos(a)
        z = 3.4 + (i % 2) * 0.8
        c = colors[i % 4]()
        M.beam((x - tx * 1.2, y - ty * 1.2, z), (x + tx * 1.2, y + ty * 1.2, z), 0.9, c, h=1.0)
        M.beam((x + tx * 1.0, y + ty * 1.0, z + 0.3), (x + tx * 1.7, y + ty * 1.7, z + 1.5), 0.5, c)
        for s in (-0.8, 0.8):
            M.beam((x + tx * s, y + ty * s, z - 0.4), (x + tx * s * 1.2, y + ty * s * 1.2, z - 1.6), 0.25, c)
    return M.finish()


# ---------- Stadion (Ellipse rx 48, ry 34 wie im Stadtplan) ----------

def stadion(rx=48.0, ry=34.0):
    M = Model('stadion')
    # Spielfeld, Laufbahn
    disc_ellipse(M, rx - 6, ry - 6, 0.05, TRACK(), n=48)
    disc_ellipse(M, rx - 11, ry - 11, 0.1, GRASS(), n=48)
    fx, fy = rx - 16, ry - 14
    for (x0, x1, y0, y1) in ((-fx, fx, fy - 0.25, fy + 0.25), (-fx, fx, -fy - 0.25, -fy + 0.25),
                             (-fx - 0.25, -fx + 0.25, -fy, fy), (fx - 0.25, fx + 0.25, -fy, fy), (-0.2, 0.2, -fy, fy)):
        M.box(x0, x1, y0, y1, 0.1, 0.16, LINE())
    for i in range(24):
        a0, a1 = 2 * math.pi * i / 24, 2 * math.pi * (i + 1) / 24
        M.beam((4 * math.cos(a0), 4 * math.sin(a0), 0.13), (4 * math.cos(a1), 4 * math.sin(a1), 0.13), 0.3, LINE(), h=0.06)
    for sx in (-1, 1):
        M.box(sx * fx - 0.2, sx * fx + 0.2, -3.6, 3.6, 0.1, 2.6, WHITE())
        M.box(sx * fx - 0.2, sx * (fx + 1.6), -3.6, 3.6, 2.4, 2.6, WHITE())
    # Ränge: Stufen von innen nach außen
    tiers = 7
    rx0, ry0 = rx - 6, ry - 6
    for k in range(tiers):
        s0 = k / tiers
        s1 = (k + 1) / tiers
        ax, ay = rx0 + 6 * s0, ry0 + 6 * s0
        bx, by = rx0 + 6 * s1, ry0 + 6 * s1
        z0 = 1.2 + k * 1.55
        z1 = z0 + 1.55
        wall_ellipse(M, ax, ay, z0 - 1.55 if k else 0, z1, CONCRETE(), inward=False)
        ring_ellipse(M, ax, ay, bx, by, z1, z1, SEAT() if k % 3 else CONCRETE())
    zt = 1.2 + tiers * 1.55
    wall_ellipse(M, rx, ry, 0, zt + 1.6, CONCRETE())
    ring_ellipse(M, rx - 0.6, ry - 0.6, rx, ry, zt + 1.6, zt + 1.6, CONCRETE())
    # Dächer über den Längsseiten auf Stützen
    for sy in (-1, 1):
        n = 14
        for i in range(n):
            a0 = math.radians(40) + math.radians(100) * i / n
            a1 = math.radians(40) + math.radians(100) * (i + 1) / n
            p = lambda a, k: (k * rx * math.cos(a), sy * k * ry * math.sin(a))
            o0, o1, i0, i1 = p(a0, 1.03), p(a1, 1.03), p(a0, 0.86), p(a1, 0.86)
            q = [(*o0, zt + 6), (*o1, zt + 6), (*i1, zt + 4.4), (*i0, zt + 4.4)]
            M.poly(q if sy < 0 else q[::-1], WHITE())
            if i % 3 == 0:
                M.beam((*p(a0, 1.0), 0), (*p(a0, 1.0), zt + 6), 0.45, STEEL())
    # Flutlichtmasten
    for a in (math.radians(35), math.radians(145), math.radians(215), math.radians(325)):
        x, y = (rx + 3) * math.cos(a), (ry + 3) * math.sin(a)
        M.beam((x, y, 0), (x, y, 30), 0.8, STEEL())
        M.box(x - 2.2, x + 2.2, y - 0.6, y + 0.6, 29, 32, STEEL())
        M.panel_y(y - 0.6 if y > 0 else y + 0.6, x - 2.0, x + 2.0, 29.3, 31.7, LAMP(), out=-1 if y > 0 else 1)
    return M.finish()


# ---------- Hauptbahnhof (Rechteck 118 × 58; Gleise laufen Nord–Süd) ----------
# Modellmitte = Mitte des Rechtecks; Kartenversatz dy → Modell-Y = -dy

def bahnhof():
    M = Model('bahnhof')
    # Empfangsgebäude an der Nordseite (Karte y -23 … -11 → Modell-Y +11 … +23)
    X0, X1 = -57, 57
    Y0, Y1 = 11, 23
    H = 17
    M.box(X0 - 0.4, X1 + 0.4, Y0 - 0.4, Y1 + 0.4, 0, 1.2, STONE_DARK())
    M.box(X0, X1, Y0, Y1, 0, H, PLASTER())
    M.box(X0 - 0.4, X1 + 0.4, Y0 - 0.4, Y1 + 0.4, H - 0.6, H + 0.4, TRIM())
    M.gable(X0, X1, Y0, Y1, H + 0.4, 5.5, W.SLATE(), PLASTER(), along='x', over=0.6)
    # Mittelrisalit mit großem Bogenfenster
    M.box(-12, 12, Y1, Y1 + 1.2, 0, H + 3, STONE())
    M.box(-12.4, 12.4, Y1, Y1 + 1.6, H + 3, H + 4, TRIM())
    M.panel_y(Y1 + 1.2, -7, 7, 4.5, 14, GLASS(), out=1, arch=5)
    for x in (-4, 0, 4):
        M.panel_y(Y1 + 1.2, x - 1.4, x + 1.4, 0, 4, WOOD(), out=1, arch=0.9)
    # Fensterachsen
    for x in range(-52, 53, 6):
        if abs(x) < 14:
            continue
        for z0 in (3.0, 10.0):
            M.panel_y(Y1, x - 1.1, x + 1.1, z0, z0 + 3.6, GLASS(), out=1, arch=0.9)
    # Uhrturm (Karte y -31 … -22 → Modell-Y +22 … +31), Höhe 37
    M.box(-5, 5, 22, 31, 0, 37, PLASTER())
    M.box(-5.4, 5.4, 21.6, 31.4, 30, 31, TRIM())
    M.box(-5.4, 5.4, 21.6, 31.4, 37, 38, TRIM())
    for out in (-1, 1):
        M.disc_x(5 * out, 26.5, 34, 2.6, CLOCK(), out=out, n=16)
    M.disc_y(31, 0, 34, 2.6, CLOCK(), out=1, n=16)
    M.panel_y(31, -1.2, 1.2, 20, 27, GLASS(), out=1, arch=1.0)
    M.cone(0, 26.5, 4.2, 38, 9, COPPER(), n=4, rot=math.pi / 4)
    M.cyl(0, 26.5, 0.4, 47, 49.5, GOLD(), n=6)
    # Bahnsteighalle (Karte y -11 … +25 → Modell-Y +11 … -25): drei Tonnendächer aus Glas
    hx0, hx1 = -55, 55
    hy0, hy1 = -25, 11
    spans = 3
    w = (hx1 - hx0) / spans
    seg = 10
    for s in range(spans):
        x0 = hx0 + s * w
        xm = x0 + w / 2
        r = w / 2
        for i in range(seg):
            a0 = math.pi * i / seg
            a1 = math.pi * (i + 1) / seg
            p0 = (xm - r * math.cos(a0), 9 + r * 0.45 * math.sin(a0))
            p1 = (xm - r * math.cos(a1), 9 + r * 0.45 * math.sin(a1))
            q = [(p0[0], hy0, p0[1]), (p1[0], hy0, p1[1]), (p1[0], hy1, p1[1]), (p0[0], hy1, p0[1])]
            M.poly(q[::-1], GLASSROOF())
        # Bogenbinder alle 6 Einheiten
        for y in range(int(hy0), int(hy1) + 1, 6):
            for i in range(seg):
                a0 = math.pi * i / seg
                a1 = math.pi * (i + 1) / seg
                M.beam((xm - r * math.cos(a0), y, 9 + r * 0.45 * math.sin(a0)), (xm - r * math.cos(a1), y, 9 + r * 0.45 * math.sin(a1)), 0.35, STEEL())
        # Stirnseite (Süden) als Glasfächer
        pts = [(xm - r * math.cos(math.pi * i / seg), hy0, 9 + r * 0.45 * math.sin(math.pi * i / seg)) for i in range(seg + 1)]
        M.poly(pts, GLASSROOF())
    # Stützen, Bahnsteige, Gleise
    for x in [hx0 + k * w for k in range(spans + 1)]:
        for y in range(int(hy0), int(hy1) + 1, 9):
            M.box(x - 0.4, x + 0.4, y - 0.4, y + 0.4, 0, 9, STEEL())
    for k in range(6):
        x = hx0 + 6 + k * 18.5
        M.box(x - 2.5, x + 2.5, hy0, hy1, 0, 0.9, CONCRETE())
        for dx in (-6.5, 6.5):
            for rx in (-0.8, 0.8):
                M.box(x + dx + rx - 0.12, x + dx + rx + 0.12, hy0 - 2, hy1, 0.05, 0.3, STEEL())
    return M.finish()


# ---------- Universität (Rechteck 92 × 62; Hof nach Süden offen) ----------

def uni():
    M = Model('uni')
    stone = PLASTER
    # Hauptflügel (Karte y -27 … -15 → Modell-Y +15 … +27), Höhe 19
    def wing(x0, x1, y0, y1, h, along):
        M.box(x0 - 0.3, x1 + 0.3, y0 - 0.3, y1 + 0.3, 0, 1.3, STONE_DARK())
        M.box(x0, x1, y0, y1, 0, h, stone())
        M.box(x0 - 0.3, x1 + 0.3, y0 - 0.3, y1 + 0.3, h - 0.5, h + 0.3, TRIM())
        M.box(x0 - 0.2, x1 + 0.2, y0 - 0.2, y1 + 0.2, 6.2, 6.6, TRIM())
        M.gable(x0, x1, y0, y1, h + 0.3, 5, ROOF_RED(), stone(), along=along, over=0.5)
    wing(-40, 40, 15, 27, 19, 'x')
    wing(-40, -28, -15, 15, 17, 'y')
    wing(28, 40, -15, 15, 17, 'y')
    # Fenster
    for x in range(-37, 38, 4):
        for z0 in (2.2, 8.0, 13.0):
            if abs(x) < 8 and z0 < 12:
                continue
            M.panel_y(15, x - 0.9, x + 0.9, z0, z0 + 3.0, GLASS(), out=-1, arch=0.6 if z0 < 8 else 0)
            M.panel_y(27, x - 0.9, x + 0.9, z0, z0 + 3.0, GLASS(), out=1, arch=0.6 if z0 < 8 else 0)
    for y in range(-12, 13, 4):
        for z0 in (2.2, 8.0, 12.6):
            for x in (-28, 28):
                M.panel_x(x, y - 0.9, y + 0.9, z0, z0 + 2.8, GLASS(), out=1 if x < 0 else -1, arch=0.5 if z0 < 8 else 0)
            for x in (-40, 40):
                M.panel_x(x, y - 0.9, y + 0.9, z0, z0 + 2.8, GLASS(), out=-1 if x < 0 else 1, arch=0.5 if z0 < 8 else 0)
    # Säulenportikus zum Hof mit Giebeldreieck
    M.box(-9, 9, 9.5, 15, 0, 1.4, STONE())
    for x in (-7.5, -4.5, -1.5, 1.5, 4.5, 7.5):
        M.cyl(x, 10.8, 0.65, 1.4, 12.5, WHITE(), n=10)
    M.box(-9.4, 9.4, 9.6, 15, 12.5, 14, TRIM())
    M.poly([(-9.4, 9.6, 14), (9.4, 9.6, 14), (0, 9.6, 18)], TRIM())
    M.gable(-9.4, 9.4, 9.6, 15, 14, 4, ROOF_RED(), TRIM(), along='y', over=0.2)
    M.panel_y(15, -2, 2, 1.4, 6.5, WOOD(), out=-1, arch=1.4)
    # Ehrenhof: Kiesplatz vor dem Portikus (Platz für Fahrradständer, props3d uniBikeRacks)
    # und Mittelweg bis zum offenen Südrand, mit Steinkante
    gravel = lambda: mat('kies_hof', '#d6c9a8')
    M.box(-23, 23, 0.8, 9.5, 0, 0.14, STONE_DARK())
    M.box(-22.6, 22.6, 1.2, 9.5, 0.14, 0.18, gravel())
    M.box(-3.4, 3.4, -31, 0.8, 0, 0.14, STONE_DARK())
    M.box(-3.0, 3.0, -31, 0.8, 0.14, 0.18, gravel())
    # Kuppel über der Mitte mit Laterne
    M.cyl(0, 21, 7.0, 19, 24, stone(), n=16)
    M.cyl(0, 21, 7.4, 23.6, 24.4, TRIM(), n=16)
    for i in range(16):
        a = 2 * math.pi * (i + 0.5) / 16
        M.beam((7.05 * math.cos(a), 21 + 7.05 * math.sin(a), 20), (7.05 * math.cos(a), 21 + 7.05 * math.sin(a), 22.6), 0.8, GLASS(), h=0.15)
    rings = 6
    for k in range(rings):
        z0 = 24.4 + 7 * math.sin(math.pi / 2 * k / rings)
        z1 = 24.4 + 7 * math.sin(math.pi / 2 * (k + 1) / rings)
        r0 = 7.0 * math.cos(math.pi / 2 * k / rings)
        r1 = 7.0 * math.cos(math.pi / 2 * (k + 1) / rings) + 0.6
        frustum_c(M, 16, r0, r1, z0, z1, COPPER(), 0, 21)
    M.cyl(0, 21, 1.1, 31.2, 34, WHITE(), n=8)
    M.cone(0, 21, 1.4, 34, 2.4, COPPER(), n=8)
    M.cyl(0, 21, 0.25, 36.2, 37.5, GOLD(), n=6)
    return M.finish()


def frustum_c(M, n, r0, r1, z0, z1, m, cx, cy):
    for i in range(n):
        a0 = 2 * math.pi * i / n
        a1 = 2 * math.pi * (i + 1) / n
        M.poly([(cx + r0 * math.cos(a0), cy + r0 * math.sin(a0), z0), (cx + r0 * math.cos(a1), cy + r0 * math.sin(a1), z0),
                (cx + r1 * math.cos(a1), cy + r1 * math.sin(a1), z1), (cx + r1 * math.cos(a0), cy + r1 * math.sin(a0), z1)], m)


# ---------- Friedhofskapelle (Kreuzform wie im Stadtplan, Turm im Norden) ----------

def kapelle():
    M = Model('kapelle')
    slate = W.SLATE
    st = lambda: mat('kapelle_stein', '#dccfb5')
    # Langhaus Nord–Süd (Karte y -9 … +6 → Modell-Y +9 … -6), Querhaus
    M.box(-3.3, 3.3, -6.3, 9.3, 0, 0.8, STONE_DARK())
    M.box(-3, 3, -6, 9, 0, 11, st())
    M.gable(-3, 3, -6, 9, 11, 4.5, slate(), st(), along='y', over=0.35)
    M.box(-8, 8, -1, 4, 0, 10, st())
    M.gable(-8, 8, -1, 4, 10, 3.8, slate(), st(), along='x', over=0.35)
    for x in (-8, 8):
        M.panel_x(x, 0.6, 2.4, 3, 7.5, GLASS(), out=-1 if x < 0 else 1, arch=0.9)
    for y in (-4, 6):
        for x in (-3, 3):
            M.panel_x(x, y - 0.7, y + 0.7, 3, 7.5, GLASS(), out=-1 if x < 0 else 1, arch=0.7)
    M.disc_y(-6, 0, 8, 1.4, GLASS(), out=-1, n=10)
    # Turm an der Nordseite mit spitzem Helm
    M.box(-2.2, 2.2, 9, 13.4, 0, 17, st())
    M.box(-2.5, 2.5, 8.7, 13.7, 17, 17.6, TRIM())
    M.panel_y(13.4, -0.9, 0.9, 0, 3.4, WOOD(), out=1, arch=0.9)
    for out in (-1, 1):
        M.panel_x(2.2 * out, 10.4, 12.0, 13, 15.8, DARK(), out=out, arch=0.6)
    M.panel_y(13.4, -0.8, 0.8, 13, 15.8, DARK(), out=1, arch=0.6)
    M.cone(0, 11.2, 2.6, 17.6, 9, slate(), n=8)
    M.beam((0, 11.2, 26.4), (0, 11.2, 28.6), 0.18, GOLD())
    M.beam((-0.7, 11.2, 27.9), (0.7, 11.2, 27.9), 0.18, GOLD())
    return M.finish()


BUILDERS = {
    'muehle': muehle,
    'muehle_fluegel': muehle_fluegel,
    'riesenrad_gestell': riesenrad_gestell,
    'riesenrad_rad': riesenrad_rad,
    'gondel_rot': lambda: gondel('gondel_rot', RED()),
    'gondel_gelb': lambda: gondel('gondel_gelb', YELLOW()),
    'gondel_blau': lambda: gondel('gondel_blau', BLUE()),
    'gondel_gruen': lambda: gondel('gondel_gruen', GREEN()),
    'karussell': karussell,
    'stadion': stadion,
    'bahnhof': bahnhof,
    'uni': uni,
    'kapelle': kapelle,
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
