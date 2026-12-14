"""
Spielplatz für die Parks: Sandfläche mit Holzeinfassung, Doppelschaukel, Rutschturm mit Dach,
Wippe, Klettergerüst (Bogen aus Stangen), Federwippe und eine Bank am Eingang.

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/spielplatz.py -- public/models [vorschau-ordner]

Achsen: Modell-X = Osten, Modell-Y = Norden, Z oben. Ursprung = Mitte der Sandfläche (26 × 18).
Bank am Südrand (-Y) – im Spiel zeigt diese Seite zur nächsten Straße. Am Hang hebt das Spiel den
Platz bergseitig bündig an; talseitig zeigt sich dann die Stützmauer (bis 7 tief).
Maßstab wie die Parkbank: 1 Einheit ≈ 0,5 m.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wahrzeichen as W  # noqa: E402
from wahrzeichen import Model, mat  # noqa: E402

SAND = lambda: mat('spielsand', '#e6cf96')
SAND_DARK = lambda: mat('spielsand_feucht', '#c9b07a')
EDGE = lambda: mat('einfassung_holz', '#8a6440')
WOOD = lambda: mat('spiel_holz', '#a87a4c')
WOOD_DARK = lambda: mat('spiel_holz_dunkel', '#6e4c2e')
RED = lambda: mat('spiel_rot', '#d23a2a', rough=0.6)
BLUE = lambda: mat('spiel_blau', '#2f6fc0', rough=0.6)
YELLOW = lambda: mat('spiel_gelb', '#f0c020', rough=0.5)
GREEN = lambda: mat('spiel_gruen', '#3f9a4a', rough=0.6)
STEEL = lambda: mat('spiel_stahl', '#9aa3ab', rough=0.45, metal=0.5)
CHAIN = lambda: mat('kette', '#6c7379', rough=0.5, metal=0.6)
IRON = lambda: mat('bank_eisen', '#2f3437', rough=0.6, metal=0.3)
WALL = lambda: mat('stuetzmauer', '#8e8676')

HALF_W = 13.0
HALF_D = 9.0


def rounded_rect(hw, hd, r, n=4):
    """Grundriss gegen den Uhrzeigersinn mit abgerundeten Ecken."""
    pts = []
    for cx, cy, a0 in ((hw - r, -hd + r, -90), (hw - r, hd - r, 0), (-hw + r, hd - r, 90), (-hw + r, -hd + r, 180)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def ground(M):
    # Stützmauer nach unten: am Hang steht der Platz talseitig auf einer Terrasse
    M.prism(rounded_rect(HALF_W + 0.5, HALF_D + 0.5, 3.0), -7.0, 0.0, WALL())
    M.prism(rounded_rect(HALF_W, HALF_D, 2.5), -0.1, 0.12, SAND())
    # Einfassung aus Holzbohlen ringsum (etwas höher als der Sand)
    pts = rounded_rect(HALF_W + 0.35, HALF_D + 0.35, 2.85)
    for a, b in zip(pts, pts[1:] + pts[:1]):
        M.beam((a[0], a[1], 0.22), (b[0], b[1], 0.22), 0.45, EDGE(), h=0.5)
    # feuchte, festgetretene Stellen unter Schaukel und Rutsche
    M.prism(rounded_rect(4.4, 1.6, 0.8), 0.12, 0.14, SAND_DARK())
    M.prism([(x + 6.5, y + 3.6) for x, y in rounded_rect(1.6, 3.4, 0.8)], 0.12, 0.14, SAND_DARK())


def swing(M, cx=-6.5, cy=4.0):
    """Doppelschaukel: A-Rahmen an beiden Enden, Querholm, zwei Sitze an Ketten."""
    top = 5.0
    hw = 5.0
    for sx in (-1, 1):
        x = cx + sx * hw
        for sy in (-1, 1):
            M.beam((x, cy + sy * 2.0, 0.0), (x, cy, top), 0.32, WOOD())
        M.beam((x, cy - 1.0, 2.4), (x, cy + 1.0, 2.4), 0.2, WOOD_DARK())
    M.beam((cx - hw - 0.3, cy, top + 0.1), (cx + hw + 0.3, cy, top + 0.1), 0.4, WOOD())
    for k, (sx, col) in enumerate(((-2.2, RED), (2.2, BLUE))):
        x = cx + sx
        sway = 0.35 if k == 0 else -0.2
        for dx in (-0.55, 0.55):
            M.beam((x + dx, cy, top - 0.1), (x + dx, cy + sway, 1.2), 0.07, CHAIN())
        M.box(x - 0.75, x + 0.75, cy + sway - 0.35, cy + sway + 0.35, 1.05, 1.25, col())


def slide(M, cx=6.5, cy=5.0):
    """Turm (Plattform 3 hoch) mit Satteldach, Leiter nach Norden, Rutsche nach Süden."""
    s = 1.3
    for x in (cx - s, cx + s):
        for y in (cy - s, cy + s):
            M.box(x - 0.17, x + 0.17, y - 0.17, y + 0.17, 0.0, 6.0, WOOD())
    M.box(cx - s - 0.1, cx + s + 0.1, cy - s - 0.1, cy + s + 0.1, 2.85, 3.1, WOOD_DARK())
    # Brüstung an drei Seiten (offen zur Rutsche)
    M.box(cx - s, cx + s, cy + s - 0.06, cy + s + 0.06, 3.1, 4.3, GREEN())
    for x in (cx - s, cx + s):
        M.box(x - 0.06, x + 0.06, cy - s, cy + s, 3.1, 4.3, GREEN())
    M.gable(cx - s - 0.1, cx + s + 0.1, cy - s - 0.1, cy + s + 0.1, 6.0, 1.6, RED(), WOOD(), along='y', over=0.35, thick=0.2)
    # Leiter (Nordseite, schräg)
    for x in (cx - 0.6, cx + 0.6):
        M.beam((x, cy + s + 1.6, 0.0), (x, cy + s, 3.1), 0.16, WOOD())
    for k in range(1, 5):
        t = k / 5
        y = cy + s + 1.6 * (1 - t)
        M.beam((cx - 0.6, y, 3.1 * t), (cx + 0.6, y, 3.1 * t), 0.1, WOOD_DARK())
    # Rutsche: Bahn mit Seitenwangen, unten flacher Auslauf
    y0, y1, y2 = cy - s, cy - s - 4.6, cy - s - 6.0
    z0, z1, z2 = 3.0, 0.55, 0.45
    w = 0.65
    M.poly([(cx - w, y0, z0), (cx - w, y1, z1), (cx + w, y1, z1), (cx + w, y0, z0)], YELLOW())
    M.poly([(cx - w, y1, z1), (cx - w, y2, z2), (cx + w, y2, z2), (cx + w, y1, z1)], YELLOW())
    for x in (cx - w, cx + w):
        M.poly([(x, y0, z0), (x, y0, z0 + 0.45), (x, y1, z1 + 0.45), (x, y1, z1)], YELLOW())
        M.poly([(x, y1, z1), (x, y1, z1 + 0.45), (x, y2, z2 + 0.3), (x, y2, z2)], YELLOW())
    for x in (cx - w + 0.2, cx + w - 0.2):
        M.box(x - 0.1, x + 0.1, y1 - 0.1, y1 + 0.1, 0.0, z1, STEEL())


def seesaw(M, cx=-7.0, cy=-4.0):
    M.box(cx - 0.4, cx + 0.4, cy - 0.5, cy + 0.5, 0.0, 1.0, WOOD_DARK())
    tilt = 0.18
    L = 4.2
    M.beam((cx - L * math.cos(tilt), cy, 1.0 - L * math.sin(tilt)), (cx + L * math.cos(tilt), cy, 1.0 + L * math.sin(tilt)), 0.55, RED(), h=0.2)
    for sx in (-1, 1):
        x = cx + sx * (L - 0.9) * math.cos(tilt)
        z = 1.0 + sx * (L - 0.9) * math.sin(tilt)
        M.beam((x, cy - 0.3, z + 0.1), (x, cy - 0.3, z + 0.9), 0.1, STEEL())
        M.beam((x, cy + 0.3, z + 0.1), (x, cy + 0.3, z + 0.9), 0.1, STEEL())
        M.beam((x, cy - 0.3, z + 0.9), (x, cy + 0.3, z + 0.9), 0.1, STEEL())


def climber(M, cx=0.5, cy=-3.5):
    """Klettergerüst: vier Bögen aus Stahlrohr hintereinander, verbunden durch Längsstangen."""
    r, n = 2.6, 6
    xs = [cx - 2.4, cx - 0.8, cx + 0.8, cx + 2.4]
    cols = [BLUE, YELLOW, RED, GREEN]
    for x, col in zip(xs, cols):
        pts = [(x, cy + math.cos(math.pi * k / n) * r, math.sin(math.pi * k / n) * r) for k in range(n + 1)]
        for a, b in zip(pts, pts[1:]):
            M.beam(a, b, 0.14, col())
    for k in range(1, n):
        y = cy + math.cos(math.pi * k / n) * r
        z = math.sin(math.pi * k / n) * r
        M.beam((xs[0], y, z), (xs[-1], y, z), 0.1, STEEL())


def spring_rider(M, cx=1.8, cy=4.8):
    """Federwippe: Spirale angedeutet als Säule, darauf ein kleines grünes Pferdchen."""
    M.cyl(cx, cy, 0.3, 0.0, 0.9, STEEL(), n=8)
    M.box(cx - 0.9, cx + 0.9, cy - 0.3, cy + 0.3, 0.9, 1.5, GREEN())
    M.box(cx + 0.5, cx + 1.1, cy - 0.25, cy + 0.25, 1.5, 2.3, GREEN())
    M.box(cx - 0.2, cx + 0.2, cy - 0.5, cy + 0.5, 1.8, 1.9, YELLOW())


def bench(M, cx=9.0, cy=-HALF_D + 1.3):
    """Bank für die Eltern am Südrand auf dem Sand, Lehne zum Weg, Blick auf den Platz (+Y)."""
    for k in range(3):
        y = cy - 0.3 + k * 0.3
        M.box(cx - 1.6, cx + 1.6, y - 0.12, y + 0.12, 0.85, 0.95, WOOD())
    for k in range(2):
        z = 1.25 + k * 0.35
        M.box(cx - 1.6, cx + 1.6, cy - 0.52, cy - 0.42, z, z + 0.22, WOOD())
    for x in (cx - 1.3, cx + 1.3):
        M.box(x - 0.08, x + 0.08, cy + 0.38, cy + 0.5, 0.0, 0.85, IRON())
        M.box(x - 0.08, x + 0.08, cy - 0.52, cy - 0.38, 0.0, 1.9, IRON())


def spielplatz():
    M = Model('spielplatz')
    ground(M)
    swing(M)
    slide(M)
    seesaw(M)
    climber(M)
    spring_rider(M)
    bench(M)
    return M.finish()


BUILDERS = {'spielplatz': spielplatz}

if __name__ == '__main__':
    for name, build in BUILDERS.items():
        if W.ONLY and name not in W.ONLY:
            continue
        W.clear_scene()
        ob = build()
        print(f'{name}: {sum(len(p.vertices) - 2 for p in ob.data.polygons)} Dreiecke')
        W.export(ob)
        if W.PREVIEW:
            os.makedirs(W.PREVIEW, exist_ok=True)
            W.preview(ob)
