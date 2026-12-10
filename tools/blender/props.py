"""
Kleinkram der Modellstadt: Grabsteine, Grabkreuze, Parkbänke und Marktstände.
Eckfarben wie im Häuser-Baukasten (hauskit.py); alles in echten Karteneinheiten.

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/props.py -- public/models [vorschau-ordner]

Achsen (Blender): Z nach oben, -Y = Vorderseite (wird im Spiel zu +Z, also Karten-Süden).
Ursprung = Mitte der Grundfläche.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hauskit as H  # noqa: E402
from hauskit import Part  # noqa: E402

GRANITE = '#9a968c'
SANDSTONE = '#c9bea5'
MARBLE = '#e4e0d6'
MOSS = '#7d8f5c'
WOOD = '#7a5132'
IRON = '#34373b'
CANVAS = '#f4efe2'
RED = '#e35a4c'
BLUE = '#5e9fd6'
GREEN = '#6db56f'
CRATE = '#a77c4c'
APPLE = '#c23b2c'
PUMPKIN = '#e08a2e'
GREENS = '#6fa344'


def grabstein_rund(name, col):
    P = Part(name)
    P.box(-0.75, 0.75, -0.3, 0.3, 0, 1.5, col, skip_back=False)
    # runder Kopf als Fächer
    n = 6
    pts_f = [(0.75 * math.cos(math.pi * i / n), -0.3, 1.5 + 0.45 * math.sin(math.pi * i / n)) for i in range(n + 1)]
    pts_b = [(x, 0.3, z) for (x, _, z) in pts_f]
    P.face(pts_f, col)
    P.face(pts_b[::-1], col)
    for i in range(n):
        P.face([pts_f[i + 1], pts_f[i], pts_b[i], pts_b[i + 1]], col, 1.05)
    P.box(-0.95, 0.95, -0.45, 0.45, 0, 0.25, H.STONE_DARK, skip_back=False)
    return P.finish()


def grabkreuz():
    P = Part('grabkreuz')
    P.box(-0.15, 0.15, -0.15, 0.15, 0, 2.1, IRON, skip_back=False)
    P.box(-0.65, 0.65, -0.15, 0.15, 1.35, 1.6, IRON, skip_back=False)
    P.box(-0.6, 0.6, -0.5, 0.5, 0, 0.3, SANDSTONE, skip_back=False)
    return P.finish()


def grabplatte():
    """Liegender Stein mit Einfassung und Grün."""
    P = Part('grabplatte')
    P.box(-0.9, 0.9, -1.6, 1.6, 0, 0.18, H.STONE_DARK, skip_back=False)
    P.box(-0.7, 0.7, -1.4, 1.4, 0.18, 0.32, MOSS, skip_back=False)
    P.box(-0.7, 0.7, 1.0, 1.4, 0, 1.2, GRANITE, skip_back=False)
    return P.finish()


def bank():
    P = Part('bank')
    # Sitz aus drei Latten, Lehne aus zwei, gusseiserne Seitenteile
    for k in range(3):
        y = -0.45 + k * 0.3
        P.box(-1.6, 1.6, y - 0.12, y + 0.12, 0.85, 0.95, WOOD, skip_back=False)
    for k in range(2):
        z = 1.25 + k * 0.35
        P.box(-1.6, 1.6, 0.42, 0.52, z, z + 0.22, WOOD, skip_back=False)
    for x in (-1.3, 1.3):
        P.box(x - 0.08, x + 0.08, -0.5, -0.38, 0, 0.85, IRON, skip_back=False)
        P.box(x - 0.08, x + 0.08, 0.38, 0.52, 0, 1.9, IRON, skip_back=False)
        P.box(x - 0.08, x + 0.08, -0.55, 0.5, 0.75, 0.85, IRON, skip_back=False)
    return P.finish()


def marktstand(name, stripe):
    """Stand mit Tresen nach +Y (Platzseite im Spiel), Markise in Streifen, Waren in Kisten."""
    P = Part(name)
    W, D = 4.5, 3.0
    # Pfosten
    for x in (-W + 0.2, W - 0.2):
        for y in (-D + 0.2, D - 0.2):
            P.box(x - 0.12, x + 0.12, y - 0.12, y + 0.12, 0, 3.4 if y > 0 else 2.9, WOOD, skip_back=False)
    # Tresen und Rückwand
    P.box(-W, W, D - 1.2, D, 0, 1.1, WOOD, skip_back=False)
    P.box(-W + 0.1, W - 0.1, D - 1.2, D - 0.05, 1.1, 1.18, CRATE, skip_back=False)
    P.box(-W, W, -D, -D + 0.12, 0, 2.2, CANVAS, skip_back=False)
    # Ware auf dem Tresen: Kisten mit Äpfeln, Kürbissen, Grünzeug
    goods = [APPLE, PUMPKIN, GREENS, APPLE]
    for i, g in enumerate(goods):
        x = -W + 1.2 + i * 2.1
        P.box(x - 0.8, x + 0.8, D - 1.1, D - 0.1, 1.18, 1.5, CRATE, skip_back=False)
        P.box(x - 0.7, x + 0.7, D - 1.0, D - 0.2, 1.5, 1.72, g, skip_back=False)
    # Markise: schräg von hinten (2.9) nach vorn (3.4), Streifen
    n = 9
    for i in range(n):
        x0 = -W - 0.3 + i * (2 * W + 0.6) / n
        x1 = x0 + (2 * W + 0.6) / n
        col = stripe if i % 2 == 0 else CANVAS
        P.face([(x0, -D - 0.3, 2.9), (x1, -D - 0.3, 2.9), (x1, D + 0.5, 3.5), (x0, D + 0.5, 3.5)], col)
        # Volant vorn
        P.face([(x0, D + 0.5, 3.0), (x1, D + 0.5, 3.0), (x1, D + 0.5, 3.5), (x0, D + 0.5, 3.5)], col)
    return P.finish()


def container():
    """Seecontainer, 11 lang (X), 3,4 breit (Y), 3,06 hoch (Generator-Klotz 1,8 × Haus-Maßstab 1,7).
    Hell gefärbt – die eigentliche Farbe kommt im Spiel je Container als Instanzfarbe dazu.
    Türen an +X mit vier Verriegelungsstangen, Wände aus Wellblech (Profil abwechselnd vor und zurück)."""
    P = Part('container')
    L, W, Hc = 11.0, 3.4, 3.06
    hl, hw = L / 2, W / 2
    rail = 0.2
    body = '#f2f2f0'
    frame = '#8d8f90'
    # Rahmen: unten und oben umlaufend, vier Eckpfosten
    P.box(-hl, hl, -hw, hw, 0, rail, frame, skip_back=False)
    P.box(-hl, hl, -hw, hw, Hc - rail, Hc, frame, skip_back=False)
    for x in (-hl, hl - 0.22):
        for y in (-hw, hw - 0.22):
            P.box(x, x + 0.22, y, y + 0.22, rail, Hc - rail, frame, skip_back=False)
    # Wellblech an beiden Längsseiten
    n = 22
    x0 = -hl + 0.22
    x1 = hl - 0.22
    for side in (-1, 1):
        y = side * hw
        for i in range(n):
            a = x0 + (x1 - x0) * i / n
            b = x0 + (x1 - x0) * (i + 1) / n
            m = (a + b) / 2
            out = side * 0.07
            pts1 = [(a, y, rail), (m, y + out, rail), (m, y + out, Hc - rail), (a, y, Hc - rail)]
            pts2 = [(m, y + out, rail), (b, y, rail), (b, y, Hc - rail), (m, y + out, Hc - rail)]
            if side > 0:
                pts1 = pts1[::-1]
                pts2 = pts2[::-1]
            P.face(pts1, body, 0.86)
            P.face(pts2, body, 1.0)
    # Dach mit flachen Sicken
    for i in range(6):
        a = x0 + (x1 - x0) * i / 6
        b = x0 + (x1 - x0) * (i + 1) / 6
        P.face([(a, -hw, Hc - 0.02), (b, -hw, Hc - 0.02), (b, hw, Hc - 0.02), (a, hw, Hc - 0.02)], body, 1.04 if i % 2 else 0.97)
    # Rückwand (-X) und Türen (+X)
    P.face([(-hl + 0.02, hw - 0.22, rail), (-hl + 0.02, -hw + 0.22, rail), (-hl + 0.02, -hw + 0.22, Hc - rail), (-hl + 0.02, hw - 0.22, Hc - rail)], body, 0.9)
    P.face([(hl - 0.02, -hw + 0.22, rail), (hl - 0.02, hw - 0.22, rail), (hl - 0.02, hw - 0.22, Hc - rail), (hl - 0.02, -hw + 0.22, Hc - rail)], body, 0.95)
    # Türfuge in der Mitte und vier Verriegelungsstangen
    P.box(hl - 0.02, hl + 0.02, -0.03, 0.03, rail, Hc - rail, frame, skip_back=False)
    for y in (-1.15, -0.45, 0.45, 1.15):
        P.box(hl, hl + 0.06, y - 0.03, y + 0.03, rail + 0.05, Hc - rail - 0.05, frame, skip_back=False)
    return P.finish()


def steg():
    """Ein Stück Bohlensteg fürs Moor: 2,1 lang (X, Laufrichtung), 3 breit (Y), Bohlen quer auf zwei
    Längsbalken, ein Pfostenpaar in der Mitte, das in den Boden reicht."""
    P = Part('steg')
    L, W = 2.1, 3.0
    hl, hw = L / 2, W / 2
    plank_cols = ['#8a6a46', '#7d5f3e', '#94744e', '#86663f', '#7a5c3a']
    # Pfosten (reichen tief, damit sie auch am Hang im Boden stecken)
    for y in (-hw + 0.3, hw - 0.3):
        P.box(-0.12, 0.12, y - 0.12, y + 0.12, -0.8, 0.42, '#5e4630', skip_back=False)
    # Längsbalken
    for y in (-hw + 0.3, hw - 0.3):
        P.box(-hl, hl, y - 0.11, y + 0.11, 0.24, 0.44, '#6b5036', skip_back=False)
    # Bohlen quer mit schmalen Fugen, leicht unterschiedlich lang
    n = 5
    for i in range(n):
        a = -hl + i * L / n + 0.02
        b = a + L / n - 0.05
        off = ((i * 37) % 5 - 2) * 0.04
        P.box(a, b, -hw + off, hw + off, 0.44, 0.54, plank_cols[i % len(plank_cols)], skip_back=False)
    return P.finish()


ROCK_TOP = '#7f8a5c'
ROCK_FACE = ['#a59d8b', '#958d7b', '#ada591', '#8c8473']
ROCK_SCREE = '#b1a994'
# Profil der Felskante (Y, Z), von hinten oben (Hochfläche) nach vorn unten (Geröll)
ROCK_PROFILE = [(0.5, 1.0), (0.16, 1.0), (0.07, 0.86), (-0.02, 0.62), (-0.1, 0.38), (-0.2, 0.16), (-0.34, 0.04), (-0.5, -0.06)]


def felswand(name, seed):
    """Ein Stück Felswand in Einheitsgröße: X −0,5…0,5 (entlang der Kante), Y −0,5…0,5 (quer,
    +Y = bergauf), Z 0…1 (Höhe des Abbruchs). Im Spiel auf Kantenlänge, Gelände-Breite und
    Fallhöhe gestreckt. Senkrechte Rippen und Klüfte durch versetzte Spalten."""
    import random
    rnd = random.Random(seed)
    P = Part(name)
    cols = 10
    xs = [-0.5 + i / cols for i in range(cols + 1)]
    # Versatz je Spalte (Rippen) und je Ecke (Unruhe); Ränder bleiben ruhig, damit Nachbarn anschließen
    rib = [0.0] + [rnd.uniform(-0.06, 0.06) for _ in range(cols - 1)] + [0.0]
    grid = []
    for r, (py, pz) in enumerate(ROCK_PROFILE):
        row = []
        face_row = 0 < r < len(ROCK_PROFILE) - 1
        for i, x in enumerate(xs):
            edge = i in (0, cols)
            dy = (rib[i] + rnd.uniform(-0.025, 0.025)) if face_row and not edge else 0.0
            dz = rnd.uniform(-0.04, 0.04) if face_row and not edge else 0.0
            dx = rnd.uniform(-0.02, 0.02) if not edge else 0.0
            row.append((x + dx, py + dy, max(-0.06, pz + dz)))
        grid.append(row)
    for r in range(len(grid) - 1):
        for i in range(cols):
            a, b = grid[r][i], grid[r][i + 1]
            c, d = grid[r + 1][i + 1], grid[r + 1][i]
            if r == 0:
                col, k = ROCK_TOP, 1.0
            elif r >= len(grid) - 3:
                col, k = ROCK_SCREE, 0.95 + 0.1 * rnd.random()
            else:
                col = ROCK_FACE[(i + r * 3 + (1 if rib[i] > 0 else 0)) % len(ROCK_FACE)]
                k = 0.88 + 0.2 * rnd.random()
            # Vierecke sind nach dem Verrücken nicht mehr eben → zwei Dreiecke
            P.face([a, d, c], col, k)
            P.face([a, c, b], col, k * 0.97)
    # Seitenwände (schließen das Stück an den Enden der Kante)
    for i, s in ((0, -1), (cols, 1)):
        prof = [grid[r][i] for r in range(len(grid))]
        x = prof[0][0]
        poly = prof + [(x, 0.5, -0.1)]
        P.face(poly if s > 0 else poly[::-1], ROCK_FACE[1], 0.85)
    return P.finish()


BUILDERS = [
    lambda: grabstein_rund('grabstein_grau', GRANITE),
    lambda: grabstein_rund('grabstein_hell', MARBLE),
    lambda: grabstein_rund('grabstein_sand', SANDSTONE),
    grabkreuz,
    grabplatte,
    bank,
    lambda: marktstand('marktstand_rot', RED),
    lambda: marktstand('marktstand_blau', BLUE),
    lambda: marktstand('marktstand_gruen', GREEN),
    container,
    steg,
    lambda: felswand('felswand_a', 11),
    lambda: felswand('felswand_b', 23),
    lambda: felswand('felswand_c', 37),
]

if __name__ == '__main__':
    H.clear_scene()
    made = []
    for build in BUILDERS:
        ob = build()
        print(f'{ob.name}: {H.tri_count(ob)} Dreiecke')
        made.append(ob)
    H.export_all(os.path.join(H.OUT, 'props.glb'))
    if H.PREVIEW:
        os.makedirs(H.PREVIEW, exist_ok=True)
        H.preview(made, os.path.join(H.PREVIEW, 'props.png'))
