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


def _oct(r, rot=math.pi / 8, n=8):
    return [(r * math.cos(rot + 2 * math.pi * i / n), r * math.sin(rot + 2 * math.pi * i / n)) for i in range(n)]


def frustum(M, r0, r1, z0, z1, m, n=8, rot=math.pi / 8, cap=False):
    """Achteckiger Kegelstumpf (Dachfläche) von Radius r0 auf z0 nach r1 auf z1."""
    a = _oct(r0, rot, n)
    b = _oct(r1, rot, n)
    for i in range(n):
        j = (i + 1) % n
        M.poly([(a[i][0], a[i][1], z0), (a[j][0], a[j][1], z0), (b[j][0], b[j][1], z1), (b[i][0], b[i][1], z1)], m)
    if cap:
        M.poly([(x, y, z1) for x, y in b], m)


def pavillon():
    """Musikpavillon für die Stadtparks: achteckiger Steinsockel mit Treppe nach Süden (-Y),
    acht schlanke gusseiserne Säulen mit Geländer, Zierfries, geschweiftes Kupferdach (Patina)
    mit Laterne und Spitze, darunter eine Lampe (leuchtet nachts). Ringsum Blumenbeete, an der
    Treppe offen. Radius Sockel 10, Höhe bis zur Spitze ~20. Der Sockel reicht 3 unter null,
    damit er am Hang nicht schwebt."""
    M = Model('pavillon')
    stone = mat('sockel_stein', '#bdb4a2')
    deck = mat('dielen', '#9b7653')
    iron = mat('eisen_weiss', '#eee8da')
    trim = mat('fries_creme', '#e6dcc4')
    roof = mat('kupfer_patina', '#3aa88c')
    roof_dark = mat('kupfer_dunkel', '#2a8272')
    soil = mat('beeterde', '#5e4532')
    hedge = mat('beethecke', '#4d7a3c')
    blooms = [mat('blueten_rot', '#d6453d'), mat('blueten_gelb', '#efc23f'), mat('blueten_rosa', '#e58bb0'), mat('blueten_weiss', '#f3efe6')]
    lamp = mat('glow_lampen', '#fff1c4', rough=0.4)
    R = 10.0
    deck_z = 1.6
    # Sockel: unten etwas breiter (Sockelprofil), oben Abdeckplatte
    M.prism(_oct(R + 0.4), -3.0, 0.5, stone)
    M.prism(_oct(R), 0.5, deck_z - 0.25, stone)
    M.prism(_oct(R + 0.25), deck_z - 0.25, deck_z, deck)
    # Treppe nach Süden (-Y), drei Stufen
    for k in range(3):
        y1 = -R * math.cos(math.pi / 8) + 0.2
        y0 = y1 - 1.1 * (3 - k)
        M.box(-2.6, 2.6, y0, y1, -1.0, deck_z * (k + 1) / 3 - 0.05, stone)
    # Säulen mit Fuß und Kapitell
    cols = _oct(R - 0.7, 0)
    top_z = 10.0
    for cx, cy in cols:
        M.cyl(cx, cy, 0.42, deck_z, deck_z + 0.5, iron, n=6)
        M.cyl(cx, cy, 0.22, deck_z + 0.5, top_z - 0.6, iron, n=6)
        M.cyl(cx, cy, 0.42, top_z - 0.6, top_z, iron, n=6)
    # Geländer zwischen den Säulen (vorne an der Treppe offen) mit Stäben
    front = min(range(8), key=lambda i: (cols[i][1] + cols[(i + 1) % 8][1]))
    for i in range(8):
        if i == front:
            continue
        (x0, y0), (x1, y1) = cols[i], cols[(i + 1) % 8]
        M.beam((x0, y0, deck_z + 2.6), (x1, y1, deck_z + 2.6), 0.22, iron, 0.18)
        M.beam((x0, y0, deck_z + 0.5), (x1, y1, deck_z + 0.5), 0.14, iron)
        for t in (0.2, 0.4, 0.6, 0.8):
            x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            M.beam((x, y, deck_z + 0.5), (x, y, deck_z + 2.6), 0.1, iron)
    # Zierbögen (Spitzbogen-Andeutung) unter dem Fries
    for i in range(8):
        (x0, y0), (x1, y1) = cols[i], cols[(i + 1) % 8]
        mx, my = (x0 + x1) / 2, (y0 + y1) / 2
        M.beam((x0, y0, top_z - 1.6), (mx, my, top_z - 0.3), 0.14, iron)
        M.beam((mx, my, top_z - 0.3), (x1, y1, top_z - 1.6), 0.14, iron)
    # Fries (unten geschlossen: man sieht beim Hineinschauen die Decke)
    M.prism(_oct(R - 0.2), top_z, top_z + 0.9, trim, bottom=True)
    # geschweiftes Kupferdach: flacher Kragen, steilerer Mittelteil, Laterne, Spitze
    frustum(M, R + 1.3, R - 1.0, top_z + 0.6, top_z + 1.9, roof)
    M.prism(_oct(R + 1.3), top_z + 0.45, top_z + 0.6, roof_dark)
    frustum(M, R - 1.0, 4.5, top_z + 1.9, top_z + 5.4, roof)
    frustum(M, 4.5, 1.6, top_z + 5.4, top_z + 7.0, roof)
    M.prism(_oct(1.6), top_z + 7.0, top_z + 8.0, trim)
    frustum(M, 2.1, 0.2, top_z + 8.0, top_z + 9.6, roof_dark)
    M.cyl(0, 0, 0.12, top_z + 9.6, top_z + 11.0, iron, n=4)
    # Lampe unter dem Dach
    M.cyl(0, 0, 0.05, top_z - 1.6, top_z, iron, n=4)
    M.prism(_oct(0.55), top_z - 2.4, top_z - 1.6, lamp, bottom=True)
    # Blumenbeete im Ring um den Sockel: Erde mit Heckenrand, oben Blüten; an der Treppe frei
    for i in range(8):
        a0 = math.pi / 8 + 2 * math.pi * i / 8
        a1 = a0 + 2 * math.pi / 8
        am = (a0 + a1) / 2
        if abs(math.sin(am) + 1) < 0.1:  # Segment vor der Treppe (Richtung -Y)
            continue
        ri, ro = R + 0.6, R + 3.2
        def p(r, a, z):
            return (r * math.cos(a), r * math.sin(a), z)
        # Erdbank
        quad_top = [p(ri, a0, 0.45), p(ro, a0, 0.45), p(ro, a1, 0.45), p(ri, a1, 0.45)]
        M.poly([p(ro, a0, -1.0), p(ro, a1, -1.0), p(ro, a1, 0.45), p(ro, a0, 0.45)], soil)
        M.poly(quad_top, soil)
        # niedrige Heckenkante außen
        M.poly([p(ro + 0.5, a0, -1.0), p(ro + 0.5, a1, -1.0), p(ro + 0.5, a1, 0.95), p(ro + 0.5, a0, 0.95)], hedge)
        M.poly([p(ro, a0, 0.95), p(ro + 0.5, a0, 0.95), p(ro + 0.5, a1, 0.95), p(ro, a1, 0.95)][::-1], hedge)
        M.poly([p(ro, a1, -1.0), p(ro, a0, -1.0), p(ro, a0, 0.95), p(ro, a1, 0.95)], hedge)
        # Blütenpolster: kleine Kuppen in zwei Farben je Beet
        for row in range(2):
            for k in range(7):
                t = (k + 0.5 + row * 0.5) / 7.5
                a = a0 + (a1 - a0) * t
                r = ri + 0.75 + row * 1.15
                x, y, _ = p(r, a, 0)
                M.cyl(x, y, 0.62, 0.45, 0.9 + 0.12 * ((k + row) % 2), blooms[(i + row * 2) % 4], n=6)
    return M.finish()


BUILDERS = {
    'rennbahn': rennbahn,
    'ruderboot_gruen': lambda: ruderboot('ruderboot_gruen', '#3f7a52'),
    'ruderboot_weiss': lambda: ruderboot('ruderboot_weiss', '#ece6d6'),
    'ruderboot_blau': lambda: ruderboot('ruderboot_blau', '#3a6a9a'),
    'bootssteg': bootssteg,
    'pavillon': lambda: pavillon(),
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
