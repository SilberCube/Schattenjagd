"""
Kleinkram der Modellstadt: Grabsteine, Grabkreuze, Parkbänke, Marktstände, Gartenzäune u. a.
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


LAMP_IRON = '#3b3732'
LAMP_GLASS = '#ffffff'  # weiß: wird im Spiel je nach Tageszeit eingefärbt (aus → warm)


def _octa(P, r, z0, z1, col, k=1.0, r1=None, x=0.0, y=0.0):
    """Achteckiger Schaft/Kegelstumpf um die Hochachse (Mitte x, y)."""
    r1 = r if r1 is None else r1
    n = 8
    for i in range(n):
        a0 = 2 * math.pi * (i + 0.5) / n
        a1 = 2 * math.pi * (i + 1.5) / n
        P.face([(x + r * math.cos(a0), y + r * math.sin(a0), z0), (x + r * math.cos(a1), y + r * math.sin(a1), z0),
                (x + r1 * math.cos(a1), y + r1 * math.sin(a1), z1), (x + r1 * math.cos(a0), y + r1 * math.sin(a0), z1)], col, k * (0.85 + 0.15 * (i % 2)))
    P.face([(x + r1 * math.cos(2 * math.pi * (i + 0.5) / n), y + r1 * math.sin(2 * math.pi * (i + 0.5) / n), z1) for i in range(n)], col, k * 1.05)


def laterne_mast():
    """Gusseiserne Straßenlaterne ohne Glas: Sockel, kannelierter Schaft, Zierring, Laternengestell
    mit Dach und Knauf. Glasmitte auf 11,4 (wie die alte Laterne, dort sitzt nachts das Glühen)."""
    P = Part('laterne_mast')
    _octa(P, 0.75, 0, 0.5, LAMP_IRON, 0.9)
    _octa(P, 0.62, 0.5, 1.4, LAMP_IRON, 1.0, r1=0.42)
    _octa(P, 0.3, 1.4, 9.6, LAMP_IRON)
    _octa(P, 0.48, 4.2, 4.5, LAMP_IRON, 1.1)
    _octa(P, 0.38, 9.6, 10.25, LAMP_IRON, 1.0, r1=0.75)
    # Gestell: Boden, vier Eckstreben, Dach
    _octa(P, 0.9, 10.25, 10.45, LAMP_IRON, 1.1)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        x, y = 0.82 * math.cos(a), 0.82 * math.sin(a)
        P.beam((x, y, 10.4), (x * 1.18, y * 1.18, 12.3), 0.12, 0.12, LAMP_IRON)
    _octa(P, 1.25, 12.3, 12.5, LAMP_IRON, 1.1)
    _octa(P, 1.25, 12.5, 13.3, LAMP_IRON, 1.0, r1=0.25)
    _octa(P, 0.2, 13.3, 13.8, LAMP_IRON, 1.0, r1=0.06)
    return P.finish()


def laterne_glas():
    """Die Glasscheiben der Laterne (leicht nach oben geweitet), einzeln eingefärbt im Spiel."""
    P = Part('laterne_glas')
    _octa(P, 0.78, 10.45, 12.3, LAMP_GLASS, 1.0, r1=0.95)
    return P.finish()


ROCK_TOP = '#7f8a5c'
ROCK_FACE = ['#a59d8b', '#958d7b', '#ada591', '#8c8473']
ROCK_SCREE = '#b1a994'
# Profil der Felskante (Y, Z), von hinten oben (Hochfläche) nach vorn unten (Geröll)
# Profil quer zur Kante (Y, +0,5 = bergauf; Z = Höhe). Die Wand steht überall vor dem Gelände (das im
# Spiel mit tanh(quer/7) abfällt) und endet in einem Schuttfuß, der unter die Wiese taucht – sonst schneidet
# der Hang die Rippen ungleich ab und unten hängen „Zapfen“.
ROCK_PROFILE = [(0.5, 1.0), (0.16, 1.0), (0.1, 0.95), (0.0, 0.8), (-0.08, 0.62), (-0.14, 0.42), (-0.2, 0.26), (-0.3, 0.08), (-0.5, -0.25)]
# Anteil des Rippen-/Kluftversatzes je Profilzeile (unten ruhig, damit der Fuß glatt im Hang verschwindet)
ROCK_JITTER = [0, 1.0, 1.0, 1.0, 0.9, 0.6, 0.3, 0.1, 0]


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
            jit = ROCK_JITTER[r]
            dy = (rib[i] + rnd.uniform(-0.025, 0.025)) * jit if face_row and not edge else 0.0
            dz = rnd.uniform(-0.04, 0.04) * jit if face_row and not edge else 0.0
            dx = rnd.uniform(-0.02, 0.02) if not edge else 0.0
            row.append((x + dx, py + dy, max(-0.25, pz + dz)))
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


FENCE_WHITE = '#efeadf'
FENCE_WOOD = '#8a6040'
#: Länge eines Zaunstücks (wie ein Gartenheckenstück im Spiel, die Stücke überlappen knapp)
FENCE_LEN = 4.5


def _tafel(P, h, z0, z1, col, k):
    """Grobe Fassung: dünne Tafel, dunkler getönt (die Lücken zwischen Latten/Brettern)."""
    for y, pts in ((-0.03, [(-h, -0.03, z0), (h, -0.03, z0), (h, -0.03, z1), (-h, -0.03, z1)]),
                   (0.03, [(h, 0.03, z0), (-h, 0.03, z0), (-h, 0.03, z1), (h, 0.03, z1)])):
        P.face(pts, col, k)
    P.face([(-h, -0.03, z1), (h, -0.03, z1), (h, 0.03, z1), (-h, 0.03, z1)], col, k * 1.1)


def lattenzaun(lod):
    """Weißer Lattenzaun vor Gärten: Länge entlang X, hüfthoch; fein mit einzelnen Latten,
    grob als dünne Tafel. Ursprung = Mitte am Boden."""
    P = Part(f'zaun_weiss_{lod}')
    h = FENCE_LEN / 2
    if lod == 'lo':
        _tafel(P, h, 0.0, 0.85, FENCE_WHITE, 0.78)
        return P.finish()
    n = 15
    for i in range(n):
        x = -h + (i + 0.5) * FENCE_LEN / n
        P.box(x - 0.065, x + 0.065, -0.03, 0.03, 0, 1.0, FENCE_WHITE, skip_back=False)
    for z in (0.25, 0.7):
        P.box(-h, h, 0.03, 0.09, z, z + 0.08, FENCE_WHITE, skip_back=False)
    return P.finish()


def holzzaun(lod):
    """Holzzaun aus drei Brettern zwischen Pfosten (Bergdorf); Ursprung = Mitte am Boden."""
    P = Part(f'zaun_holz_{lod}')
    h = FENCE_LEN / 2
    if lod == 'lo':
        _tafel(P, h, 0.15, 0.95, FENCE_WOOD, 0.85)
        return P.finish()
    for x in (-h + 0.1, 0.0, h - 0.1):
        P.box(x - 0.08, x + 0.08, -0.08, 0.08, 0, 1.05, FENCE_WOOD, skip_back=False)
    for z in (0.2, 0.5, 0.8):
        P.box(-h, h, -0.12, -0.08, z, z + 0.16, FENCE_WOOD, skip_back=False)
    return P.finish()


def steinmauer(lod):
    """Niedrige Feldsteinmauer ums Gartenland (Klosterdorf): Länge entlang X, kniehoch, fein aus
    versetzten Steinlagen mit leicht wechselnder Farbe und Moosdeckel, grob als ein Quader."""
    P = Part(f'zaun_stein_{lod}')
    h = FENCE_LEN / 2
    stones = ['#c4bba6', '#b5ac98', '#cdc5b0', '#ada591', '#d3cbb7']
    if lod == 'lo':
        P.box(-h, h, -0.32, 0.32, 0.0, 0.9, stones[0], skip_back=False)
        P.box(-h, h, -0.26, 0.26, 0.9, 1.0, '#c9c2ae', skip_back=False)
        return P.finish()
    for row in range(3):
        z0 = row * 0.3
        n = 4 if row % 2 == 0 else 5
        w = FENCE_LEN / n
        x0 = -h
        for i in range(n):
            # versetzte Fugen; die Steine ragen unterschiedlich weit vor
            x1 = h if i == n - 1 else x0 + w * (0.85 + 0.3 * ((i * 7 + row * 3) % 5) / 4)
            x1 = min(x1, h)
            d = 0.32 - 0.04 * ((i + row) % 3)
            col = stones[(i * 3 + row * 2) % len(stones)]
            P.box(x0 + 0.03, x1 - 0.03, -d, d, z0, z0 + 0.28, col, skip_back=False)
            x0 = x1
            if x0 >= h:
                break
    # Deckel aus flachen Steinen, hier und da Moos
    for i in range(5):
        x0 = -h + i * FENCE_LEN / 5
        P.box(x0 + 0.02, x0 + FENCE_LEN / 5 - 0.02, -0.27, 0.27, 0.9, 1.0, MOSS if i == 2 else '#c9c2ae', skip_back=False)
    return P.finish()


U_BLUE = '#5c9bf0'
U_WHITE = '#f4f1ea'


def metro_eingang():
    """U-Bahn-Abgang: Treppenschacht mit Brüstung und Geländer, unten Dunkel (der Boden ist im Spiel
    nicht zu öffnen – die Stufen werden nach hinten dunkler und täuschen die Tiefe vor), daneben
    ein Mast mit blauem U-Schild. Vorderseite (-Y) = Treppeneinstieg."""
    P = Part('metro_eingang')
    hx, y0, y1, wall, wh = 2.2, -4.6, 4.6, 0.45, 1.5
    # Brüstung an beiden Seiten und hinten (Einstieg vorn offen)
    for s in (1, -1):
        P.box(s * hx, s * (hx + wall), y0, y1 + wall, 0, wh, GRANITE, skip_back=False)
        P.box(s * (hx - 0.05), s * (hx + wall + 0.05), y0 - 0.05, y1 + wall + 0.05, wh, wh + 0.15, SANDSTONE, skip_back=False)
    P.box(-hx, hx, y1, y1 + wall, 0, wh, GRANITE, skip_back=False)
    P.box(-hx - 0.05, hx + 0.05, y1 - 0.05, y1 + wall + 0.05, wh, wh + 0.15, SANDSTONE, skip_back=False)
    # Stufen: von vorn nach hinten immer dunkler (Tiefe), mit hellen Kanten
    n = 12
    dy = (y1 - y0) / n
    for k in range(n):
        t = k / (n - 1)
        a = y0 + k * dy
        g = int(0x8a * (1 - t) ** 1.6 + 0x14 * t)
        col = '#%02x%02x%02x' % (g, max(0, g - 3), max(0, g - 8))
        z = 0.06 - 0.004 * k
        P.face([(-hx, a, z), (hx, a, z), (hx, a + dy * 0.78, z), (-hx, a + dy * 0.78, z)][::-1], col)
        edge = '#%02x%02x%02x' % (min(255, g + 40), min(255, g + 36), min(255, g + 30))
        P.face([(-hx, a + dy * 0.78, z), (hx, a + dy * 0.78, z), (hx, a + dy, z), (-hx, a + dy, z)][::-1], edge)
    # Innenwände des Schachts ebenfalls nach hinten dunkler
    for s in (1, -1):
        for k in range(4):
            a, b = y0 + k * (y1 - y0) / 4, y0 + (k + 1) * (y1 - y0) / 4
            g = int(0x9a - 0x70 * (k + 0.5) / 4)
            col = '#%02x%02x%02x' % (g, g - 4, g - 10)
            pts = [(s * hx, a, 0.06), (s * hx, b, 0.06), (s * hx, b, wh), (s * hx, a, wh)]
            P.face(pts if s < 0 else pts[::-1], col)
    # Handlauf-Geländer auf der Brüstung
    for s in (1, -1):
        x = s * (hx + wall / 2)
        for y in (y0 + 0.2, (y0 + y1) / 2, y1):
            P.box(x - 0.07, x + 0.07, y - 0.07, y + 0.07, wh + 0.15, wh + 1.25, IRON, skip_back=False)
        P.beam((x, y0 + 0.2, wh + 1.25), (x, y1, wh + 1.25), 0.14, 0.14, IRON)
    # Mast mit U-Schild an der vorderen linken Ecke
    px, py = -(hx + wall / 2), y0 - 0.6
    P.box(px - 0.18, px + 0.18, py - 0.18, py + 0.18, 0, 8.2, IRON, skip_back=False)
    sz, sy = 1.3, 0.22
    P.box(px - sz, px + sz, py - sy, py + sy, 8.2, 8.2 + 2 * sz, U_BLUE, skip_back=False)
    # weißes U auf beiden Seiten
    for s in (-1, 1):
        y = py + s * (sy + 0.02)
        ya, yb = (y - 0.02, y) if s < 0 else (y, y + 0.02)
        zc = 8.2 + sz
        P.box(px - 0.75, px - 0.45, ya, yb, zc - 0.75, zc + 0.85, U_WHITE, skip_back=False)
        P.box(px + 0.45, px + 0.75, ya, yb, zc - 0.75, zc + 0.85, U_WHITE, skip_back=False)
        P.box(px - 0.75, px + 0.75, ya, yb, zc - 0.85, zc - 0.55, U_WHITE, skip_back=False)
    return P.finish()


H_GREEN = '#2f9a55'
H_YELLOW = '#f2c230'
SHELTER_GLASS = '#a9c3cf'


def wartehaeuschen():
    """Tram-Wartehäuschen: Stahlrahmen, Glasrückwand und -seiten, Flachdach, Bank, daneben ein
    Haltestellenschild (grünes H auf gelbem Grund). Vorderseite (-Y) offen zum Gleis."""
    P = Part('wartehaeuschen')
    hx, d, h = 3.2, 2.6, 3.8
    # Pfosten
    for x in (-hx, hx):
        for y in (-d / 2 + 0.1, d / 2):
            P.box(x - 0.1, x + 0.1, y - 0.1, y + 0.1, 0, h, IRON, skip_back=False)
    # Rückwand und Seiten aus Glas mit Querriegel
    P.box(-hx, hx, d / 2 - 0.04, d / 2 + 0.04, 0.25, h - 0.15, SHELTER_GLASS, skip_back=False)
    for x in (-hx, hx):
        P.box(x - 0.04, x + 0.04, -d / 2 + 0.3, d / 2, 0.25, h - 0.15, SHELTER_GLASS, skip_back=False)
    P.box(-hx, hx, d / 2 - 0.08, d / 2 + 0.08, 1.9, 2.05, IRON, skip_back=False)
    # Werbetafel an einer Seite
    P.box(hx - 0.09, hx + 0.09, -0.6, 0.9, 0.6, 2.6, '#e9e2d0', skip_back=False)
    # Dach mit Überstand
    P.box(-hx - 0.4, hx + 0.4, -d / 2 - 0.5, d / 2 + 0.3, h, h + 0.3, '#5a5f63', skip_back=False)
    # Bank
    P.box(-hx + 0.6, hx - 0.6, d / 2 - 0.9, d / 2 - 0.2, 1.0, 1.15, WOOD, skip_back=False)
    for x in (-hx + 1.0, hx - 1.0):
        P.box(x - 0.08, x + 0.08, d / 2 - 0.7, d / 2 - 0.4, 0, 1.0, IRON, skip_back=False)
    # Haltestellenschild an einem Mast neben dem Häuschen
    sx, sy = -hx - 1.3, -d / 2 + 0.2
    P.box(sx - 0.1, sx + 0.1, sy - 0.1, sy + 0.1, 0, 6.0, IRON, skip_back=False)
    r = 0.9
    P.box(sx - r, sx + r, sy - 0.08, sy + 0.08, 6.0, 6.0 + 2 * r, H_YELLOW, skip_back=False)
    zc = 6.0 + r
    for s in (-1, 1):
        y = sy + s * 0.09
        ya, yb = (y - 0.02, y) if s < 0 else (y, y + 0.02)
        P.box(sx - 0.5, sx - 0.3, ya, yb, zc - 0.55, zc + 0.55, H_GREEN, skip_back=False)
        P.box(sx + 0.3, sx + 0.5, ya, yb, zc - 0.55, zc + 0.55, H_GREEN, skip_back=False)
        P.box(sx - 0.3, sx + 0.3, ya, yb, zc - 0.1, zc + 0.1, H_GREEN, skip_back=False)
    # Fahrplankasten am Mast
    P.box(sx - 0.3, sx + 0.3, sy - 0.2, sy - 0.1, 2.6, 3.6, '#f4f1ea', skip_back=False)
    return P.finish()


MAST_GREY = '#5d6660'


def fahrleitungsmast():
    """Mast der Tram-Fahrleitung: Stahlrohr mit Sockel, oben ein Ausleger mit Spannseil, der bis
    über die Gleismitte reicht (x = 6,6); dort hängt der Fahrdraht auf Höhe 10,5 (über dem Boden;
    Schienenoberkante liegt im Spiel bei 1,1). Ursprung = Mastfuß."""
    P = Part('fahrleitungsmast')
    P.box(-0.35, 0.35, -0.35, 0.35, 0, 0.5, H.STONE_DARK, skip_back=False)
    n = 6
    r0, r1, top = 0.24, 0.17, 11.8
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        P.face([(r0 * math.cos(a0), r0 * math.sin(a0), 0.5), (r0 * math.cos(a1), r0 * math.sin(a1), 0.5),
                (r1 * math.cos(a1), r1 * math.sin(a1), top), (r1 * math.cos(a0), r1 * math.sin(a0), top)], MAST_GREY, 0.8 + 0.2 * (k % 2))
    P.box(-0.22, 0.22, -0.22, 0.22, top, top + 0.25, IRON, skip_back=False)
    # Ausleger (Rohr) und schräges Spannseil
    P.beam((0, 0, 11.0), (6.9, 0, 11.0), 0.14, 0.14, MAST_GREY)
    P.beam((0, 0, top - 0.1), (5.0, 0, 11.05), 0.06, 0.06, IRON)
    # Hänger mit Isolator über der Gleismitte
    P.beam((6.6, 0, 11.0), (6.6, 0, 10.55), 0.06, 0.06, IRON)
    P.box(6.5, 6.7, -0.1, 0.1, 10.75, 10.95, '#c9b98f', skip_back=False)
    return P.finish()


def boje(name, col):
    """Fahrwassertonne: Schwimmkörper (zur Hälfte im Wasser), Spiere mit Toppzeichen."""
    P = Part(name)
    n = 8
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        ring = lambda r, z, a: (r * math.cos(a), r * math.sin(a), z)  # noqa: E731
        # Schwimmkörper unten breit, oben schmaler, mit weißem Band
        for (r0, z0, r1, z1, c) in ((1.0, -0.6, 1.05, 0.5, col), (1.05, 0.5, 0.8, 1.1, '#f1ede4'), (0.8, 1.1, 0.55, 2.3, col)):
            P.face([ring(r0, z0, a0), ring(r0, z0, a1), ring(r1, z1, a1), ring(r1, z1, a0)], c, 0.8 + 0.2 * (k % 2))
    P.face([(0.55 * math.cos(2 * math.pi * k / n), 0.55 * math.sin(2 * math.pi * k / n), 2.3) for k in range(n)], col)
    P.box(-0.07, 0.07, -0.07, 0.07, 2.3, 3.4, IRON, skip_back=False)
    P.box(-0.35, 0.35, -0.08, 0.08, 3.4, 3.9, col, skip_back=False)
    return P.finish()


def _rbox(P, cx, cy, w, d, z0, z1, ang, col, k=1.0):
    """Gedrehter Quader (alle Seiten, Deckel) – für lose gestapelte Kisten."""
    ca, sa = math.cos(ang), math.sin(ang)
    pts = [(cx + ca * x - sa * y, cy + sa * x + ca * y) for (x, y) in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2))]
    for i in range(4):
        (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % 4]
        P.face([(x0, y0, z0), (x1, y1, z0), (x1, y1, z1), (x0, y0, z1)], col, k * (0.82 + 0.1 * (i % 2)))
    P.face([(x, y, z1) for (x, y) in pts], col, k * 1.08)


def _kiste(P, cx, cy, z0, ang, col, s=2.3):
    """Holzkiste mit dunklen Kanten-Latten (Latten als etwas dunklere, schmale Bänder)."""
    _rbox(P, cx, cy, s, s, z0, z0 + s * 0.85, ang, col)
    # Querlatte oben und Bänder an zwei Seiten
    _rbox(P, cx, cy, s * 1.02, s * 0.18, z0 + s * 0.85, z0 + s * 0.88, ang, '#6b4a2c')
    _rbox(P, cx, cy, s * 1.03, s * 1.03, z0 + s * 0.38, z0 + s * 0.47, ang, '#7a5634', 0.9)


def _fass(P, cx, cy, z0, col, r=0.95, h=2.7, lying=False, ang=0.0):
    """Holzfass mit Bauch und zwei Eisenreifen (stehend oder liegend entlang ang)."""
    n = 8
    prof = [(0.0, r * 0.86), (0.18, r * 0.97), (0.5, r), (0.82, r * 0.97), (1.0, r * 0.86)]
    hoops = (0.16, 0.84)

    def pt(t, rr, a):
        u, v = rr * math.cos(a), rr * math.sin(a)
        if not lying:
            return (cx + u, cy + v, z0 + t * h)
        # liegend: Achse entlang ang, Mitte auf Höhe r
        ax = (math.cos(ang), math.sin(ang))
        s = (t - 0.5) * h
        return (cx + ax[0] * s - ax[1] * u, cy + ax[1] * s + ax[0] * u, z0 + r + v)
    for j in range(len(prof) - 1):
        (t0, r0), (t1, r1) = prof[j], prof[j + 1]
        for i in range(n):
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            P.face([pt(t0, r0, a0), pt(t0, r0, a1), pt(t1, r1, a1), pt(t1, r1, a0)], col, 0.8 + 0.2 * (i % 2))
    for t in (0.0, 1.0):
        P.face([pt(t, r * 0.86, 2 * math.pi * i / n) for i in range(n)], '#8a6440', 1.0)
    # Reifen: leicht dickere dunkle Ringe
    for t in hoops:
        rr = r * 0.99 + 0.04
        for i in range(n):
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            P.face([pt(t - 0.035, rr, a0), pt(t - 0.035, rr, a1), pt(t + 0.035, rr, a1), pt(t + 0.035, rr, a0)], IRON, 0.9)


def kistenstapel():
    """Kistenstapel am Kai auf einer Palette: vier Kisten unten, zwei oben, eine schief."""
    P = Part('kistenstapel')
    P.box(-2.7, 2.7, -2.7, 2.7, 0, 0.45, '#9c7d58', skip_back=False)
    cols = [CRATE, '#b58a56', '#9a7046', CRATE]
    for k, (x, y) in enumerate(((-1.25, -1.25), (1.25, -1.25), (-1.25, 1.25), (1.25, 1.25))):
        _kiste(P, x, y, 0.45, 0.03 * (k - 1.5), cols[k])
    _kiste(P, -1.2, 0.0, 0.45 + 1.96, 0.12, '#b58a56')
    _kiste(P, 1.3, 0.4, 0.45 + 1.96, -0.35, CRATE)
    # Fischkiste aus Kunststoff obenauf
    _rbox(P, 1.2, -1.4, 1.8, 1.2, 2.41, 3.0, 0.2, '#3f74b8')
    return P.finish()


def faesser():
    """Drei stehende Fässer und eins liegend davor."""
    P = Part('faesser')
    _fass(P, -1.1, 0.6, 0, '#8d6237')
    _fass(P, 1.0, 0.8, 0, '#7f5832')
    _fass(P, 0.1, 2.5, 0, '#946a3c')
    _fass(P, 0.3, -1.8, 0, '#86603a', lying=True, ang=0.25)
    return P.finish()


def netzhaufen():
    """Fischernetz in einem flachen Haufen mit orangen Schwimmern, daneben zwei Fischkisten."""
    P = Part('netzhaufen')
    n = 9
    rings = [(2.6, 0.0), (2.3, 0.45), (1.6, 0.9), (0.8, 1.15), (0.0, 1.25)]
    for j in range(len(rings) - 1):
        (r0, z0), (r1, z1) = rings[j], rings[j + 1]
        for i in range(n):
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            w0 = 1 + 0.18 * math.sin(i * 2.3)
            w1 = 1 + 0.18 * math.sin((i + 1) * 2.3)
            P.face([(r0 * w0 * math.cos(a0) * 1.3, r0 * w0 * math.sin(a0), z0), (r0 * w1 * math.cos(a1) * 1.3, r0 * w1 * math.sin(a1), z0),
                    (r1 * w1 * math.cos(a1) * 1.3, r1 * w1 * math.sin(a1), z1), (r1 * w0 * math.cos(a0) * 1.3, r1 * w0 * math.sin(a0), z1)],
                   '#4f5f4a' if (i + j) % 3 else '#5d6a4c', 0.85 + 0.15 * ((i + j) % 2))
    for i, (x, y) in enumerate(((-1.8, 0.6), (0.4, 1.2), (1.9, -0.3), (-0.6, -1.0), (0.9, 0.1))):
        z = 0.5 + 0.5 * (1 - math.hypot(x / 3.4, y / 2.6))
        P.box(x - 0.28, x + 0.28, y - 0.28, y + 0.28, z, z + 0.45, '#e8742c', skip_back=False)
    _rbox(P, 4.2, -0.8, 2.0, 1.3, 0, 0.75, 0.15, '#3f74b8')
    _rbox(P, 4.0, 0.7, 2.0, 1.3, 0, 0.75, -0.1, '#d9d4c8')
    _rbox(P, 4.1, -0.1, 2.0, 1.3, 0.75, 1.5, 0.05, '#3f74b8')
    return P.finish()


def poller():
    """Gusseiserner Festmachepoller mit Pilzkopf."""
    P = Part('poller')
    _octa(P, 0.55, 0, 0.25, IRON, 0.9)
    _octa(P, 0.42, 0.25, 1.25, IRON, 1.0, r1=0.36)
    _octa(P, 0.62, 1.25, 1.45, IRON, 1.1)
    return P.finish()


def badesteg():
    """Badesteg aus Holz: vom Ufer (y = 0) 17 weit ins Wasser (-Y = Vorderseite, im Spiel Richtung
    Wasser), 2,8 breit, Belag auf z = 0,9 über dem Wasser, Pfähle bis z = -2, am Ende eine Leiter."""
    P = Part('badesteg')
    L, hw, z = 17.0, 1.4, 0.9
    # Bohlen quer, mit kleinen Fugen und etwas Farbwechsel
    n = 26
    for k in range(n):
        y0 = -L * k / n
        y1 = -L * (k + 1) / n + 0.08
        P.box(-hw, hw, y1, y0, z - 0.14, z, ['#a98657', '#9b7a4d', '#b08d5e'][k % 3], skip_back=False)
    # Längsträger
    for x in (-hw + 0.25, hw - 0.25):
        P.box(x - 0.15, x + 0.15, -L, 0.0, z - 0.45, z - 0.14, '#6e5234', skip_back=False)
    # Pfähle
    for y in (-1.5, -6.0, -10.5, -15.0, -L + 0.2):
        for x in (-hw, hw):
            P.box(x - 0.18, x + 0.18, y - 0.18, y + 0.18, -2.0, z + 0.1, '#5e4630', skip_back=False)
    # Badeleiter am Ende (seitlich)
    for x in (hw - 0.1, hw + 0.5):
        P.box(x - 0.05, x + 0.05, -L + 0.6, -L + 0.7, -1.2, z + 1.0, '#c9ccd0', skip_back=False)
    for zz in (-0.6, 0.0, 0.6):
        P.box(hw - 0.1, hw + 0.5, -L + 0.6, -L + 0.7, zz - 0.04, zz + 0.04, '#c9ccd0', skip_back=False)
    return P.finish()


def bootshaus():
    """Bootshaus am Seeufer (Felsenburg, Seepromenade): Holzhaus auf Pfählen, schwedenrot mit weißen
    Eckbrettern, Satteldach längs zum Wasser. Ursprung = Uferpunkt (y = 0, z = 0 = Wasserspiegel),
    das Haus reicht von y = +1 (Land) bis y = -8 (Wasser, -Y = Vorderseite). Vorn offenes Bootstor mit
    Ruderboot im Dunkeln, rechts ein schmaler Laufsteg."""
    P = Part('bootshaus')
    hw, yb, yf = 2.6, 1.0, -8.0
    zs, ze, zr = 0.6, 2.8, 4.75
    reds = ['#b5503b', '#a84834']
    white = '#ece6da'
    pile = '#4e3c2a'
    dark = '#1c2226'
    # Pfähle unter dem Haus und dem Laufsteg
    for y in (yb, -2.0, -5.0, yf):
        for x in (-hw, hw, hw + 1.25):
            P.box(x - 0.17, x + 0.17, y - 0.17, y + 0.17, -2.0, zs, pile, skip_back=False)
    # Schwelle rundum
    for x in (-hw, hw):
        P.box(x - 0.14, x + 0.14, yf, yb, zs - 0.3, zs, '#5a4330', skip_back=False)
    # Seitenwände aus Brettfeldern (leicht wechselnde Farbe), innen dunkel
    n = 9
    for k in range(n):
        y0 = yf + (yb - yf) * k / n
        y1 = yf + (yb - yf) * (k + 1) / n
        c = reds[k % 2]
        P.box(-hw, -hw + 0.12, y0, y1, zs, ze, c, skip_back=False)
        P.box(hw - 0.12, hw, y0, y1, zs, ze, c, skip_back=False)
    P.face([(-hw + 0.13, yb - 0.13, zs), (-hw + 0.13, yf, zs), (-hw + 0.13, yf, ze), (-hw + 0.13, yb - 0.13, ze)], dark)
    P.face([(hw - 0.13, yf, zs), (hw - 0.13, yb - 0.13, zs), (hw - 0.13, yb - 0.13, ze), (hw - 0.13, yf, ze)], dark)
    # Rückwand (Land) mit Tür
    P.box(-hw, hw, yb - 0.12, yb, zs, ze, reds[0], skip_back=False)
    P.face([(hw - 0.13, yb - 0.13, zs), (-hw + 0.13, yb - 0.13, zs), (-hw + 0.13, yb - 0.13, zr), (hw - 0.13, yb - 0.13, zr)], dark)
    P.box(-0.55, 0.55, yb, yb + 0.06, zs, zs + 1.9, '#5b6a5a', skip_back=False)
    P.box(-0.7, 0.7, yb + 0.06, yb + 0.1, zs + 1.9, zs + 2.05, white, skip_back=False)
    # Wasser im Haus dunkel, Ruderboot darin
    P.face([(-hw + 0.13, yf, 0.03), (hw - 0.13, yf, 0.03), (hw - 0.13, yb - 0.13, 0.03), (-hw + 0.13, yb - 0.13, 0.03)], '#22312f')
    P.box(-0.75, 0.75, -6.6, -1.0, 0.05, 0.55, '#e6dfcf', skip_back=False)
    P.box(-0.6, 0.6, -6.4, -1.2, 0.5, 0.56, '#7a5132', skip_back=False)
    P.box(-0.4, 0.4, -7.3, -6.6, 0.1, 0.5, '#e6dfcf', skip_back=False)
    # Giebel vorn (über dem Tor) und hinten
    P.face([(-hw, yf, ze), (hw, yf, ze), (0.0, yf, zr - 0.15)], reds[1])
    P.face([(hw, yf + 0.12, ze), (-hw, yf + 0.12, ze), (0.0, yf + 0.12, zr - 0.15)], dark)
    P.face([(hw, yb, ze), (-hw, yb, ze), (0.0, yb, zr - 0.15)], reds[0])
    # Torsturz, Eckbretter, Windbretter in Weiß
    P.box(-hw, hw, yf - 0.06, yf + 0.12, ze - 0.25, ze, white, skip_back=False)
    for x in (-hw, hw):
        for y in (yf, yb):
            P.box(x - 0.1, x + 0.1, y - 0.1, y + 0.1, zs, ze, white, skip_back=False)
    for y in (yf - 0.38, yb + 0.38):
        P.beam((-hw - 0.35, y, ze - 0.2), (0.0, y, zr + 0.05), 0.12, 0.22, white)
        P.beam((hw + 0.35, y, ze - 0.2), (0.0, y, zr + 0.05), 0.12, 0.22, white)
    # Je Seite ein kleines Fenster
    for s in (-1, 1):
        x = s * (hw + 0.02)
        P.box(x - 0.06, x + 0.06, -4.2, -2.8, 1.5, 2.35, white, skip_back=False)
        P.box(x - 0.08 * s - 0.03, x - 0.08 * s + 0.03, -4.05, -2.95, 1.62, 2.23, '#2b3236', skip_back=False)
    # Satteldach mit Überstand, oben Pappschindeln, unten dunkel
    ov, yf2, yb2 = 0.35, yf - 0.4, yb + 0.4
    roof = '#5f5954'
    l0, l1 = (-hw - ov, ze - 0.25), (0.0, zr)
    r0 = (hw + ov, ze - 0.25)
    P.face([(l0[0], yf2, l0[1]), (l1[0], yf2, l1[1]), (l1[0], yb2, l1[1]), (l0[0], yb2, l0[1])], roof)
    P.face([(r0[0], yf2, r0[1]), (r0[0], yb2, r0[1]), (l1[0], yb2, l1[1]), (l1[0], yf2, l1[1])], roof)
    P.face([(l0[0], yb2, l0[1] - 0.12), (l1[0], yb2, l1[1] - 0.12), (l1[0], yf2, l1[1] - 0.12), (l0[0], yf2, l0[1] - 0.12)], '#2e2a28')
    P.face([(r0[0], yf2, r0[1] - 0.12), (l1[0], yf2, l1[1] - 0.12), (l1[0], yb2, l1[1] - 0.12), (r0[0], yb2, r0[1] - 0.12)], '#2e2a28')
    P.box(-0.12, 0.12, yf2, yb2, zr - 0.02, zr + 0.12, '#3a3532', skip_back=False)
    # Laufsteg rechts längs der Wand
    planks = ['#a98657', '#9b7a4d', '#b08d5e']
    m = 12
    for k in range(m):
        y0 = yf - 0.3 + (yb + 0.8 - yf + 0.3) * k / m
        y1 = yf - 0.3 + (yb + 0.8 - yf + 0.3) * (k + 1) / m - 0.07
        P.box(hw + 0.05, hw + 1.4, y0, y1, 0.78, 0.9, planks[k % 3], skip_back=False)
    # Rettungsring an der Wand
    P.box(hw + 0.01, hw + 0.08, -6.6, -6.0, 1.4, 2.0, '#e8e2d8', skip_back=False)
    P.box(hw + 0.02, hw + 0.09, -6.45, -6.15, 1.55, 1.85, '#d0473a', skip_back=False)
    return P.finish()


def fussbruecke():
    """Holzbrücke für Fußgänger über den Wildbach (Felsenburg): 32 lang längs X (Enden bei x = ±16 auf
    z = 0), 1,9 breit, flach gewölbt (Mitte 1,1 höher), zwei Tragbalken, Querbohlen, Geländer mit
    Pfosten; an den Enden je zwei Steinklötze als Widerlager."""
    P = Part('fussbruecke')
    L, hw, rise = 16.0, 0.95, 1.1
    planks = ['#a07a4c', '#936f45', '#aa8453']
    beam = '#5e4630'
    rail = '#6e5234'
    stone = '#8e8a80'

    def z(x):
        return rise * (1 - (x / L) ** 2)

    n = 40
    for k in range(n):
        x0 = -L + 2 * L * k / n
        x1 = -L + 2 * L * (k + 1) / n - 0.07
        zm = z((x0 + x1) / 2)
        P.box(x0, x1, -hw, hw, zm - 0.12, zm, planks[k % 3], skip_back=False)
    # Tragbalken in 8 Stücken entlang des Bogens
    m = 8
    for side in (-1, 1):
        y = side * (hw - 0.25)
        for k in range(m):
            xa = -L + 2 * L * k / m
            xb = -L + 2 * L * (k + 1) / m
            P.beam((xa, y, z(xa) - 0.3), (xb, y, z(xb) - 0.3), 0.3, 0.35, beam)
    # Geländer: Pfosten und Handlauf
    posts = 9
    for side in (-1, 1):
        y = side * (hw - 0.05)
        xs = [-L + 0.3 + (2 * L - 0.6) * k / (posts - 1) for k in range(posts)]
        for x in xs:
            P.box(x - 0.07, x + 0.07, y - 0.07, y + 0.07, z(x) - 0.1, z(x) + 1.05, rail, skip_back=False)
        for a, b in zip(xs, xs[1:]):
            P.beam((a, y, z(a) + 1.0), (b, y, z(b) + 1.0), 0.1, 0.1, rail)
            P.beam((a, y, z(a) + 0.5), (b, y, z(b) + 0.5), 0.06, 0.06, rail)
    # Widerlager aus Bruchstein
    for x in (-L, L):
        P.box(x - 1.0, x + 1.0, -hw - 0.3, hw + 0.3, -1.6, -0.1, stone, skip_back=False)
    return P.finish()


def fischersteg():
    """Verwitterter Fischersteg (Nebelinsel): vom Ufer (y = 0) 15 weit ins Wasser (-Y), 2,2 breit,
    Belag auf z = 0,8; graue, ungleich lange Bohlen mit Lücken, schiefe Pfähle, am Ende zwei hohe
    Festmachepfähle und ein Netzkasten."""
    P = Part('fischersteg')
    L, hw, z = 15.0, 1.1, 0.8
    greys = ['#8f877a', '#7d766b', '#9b9283', '#857c6e']
    n = 24
    for k in range(n):
        if k in (7, 16):
            continue  # fehlende Bohlen
        y0 = -L * k / n
        y1 = -L * (k + 1) / n + 0.1
        # Bohlen unterschiedlich lang, mal links, mal rechts zurückversetzt
        cut = (0.0, 0.25, 0.0, 0.15, 0.4, 0.0)[k % 6]
        left, right = (-hw + cut, hw) if k % 2 else (-hw, hw - cut)
        P.box(left, right, y1, y0, z - 0.12, z, greys[(k * 7) % 4], skip_back=False)
    for x in (-hw + 0.2, hw - 0.2):
        P.box(x - 0.12, x + 0.12, -L, 0.0, z - 0.4, z - 0.12, '#5c5348', skip_back=False)
    # Pfähle (leicht unterschiedlich hoch)
    for i, y in enumerate((-2.0, -6.5, -11.0, -L + 0.2)):
        for j, x in enumerate((-hw, hw)):
            top = z + 0.05 + 0.12 * ((i + j) % 3)
            P.box(x - 0.16, x + 0.16, y - 0.16, y + 0.16, -2.0, top, '#4e463c', skip_back=False)
    # hohe Festmachepfähle am Ende
    for x in (-hw - 0.15, hw + 0.15):
        _octa(P, 0.2, -2.0, 2.4, '#5a5045', 1.0, r1=0.17, x=x, y=-L + 0.4)
    # Netzkasten (Holzkiste) und aufgerolltes Tau
    P.box(-hw + 0.2, -hw + 1.0, -L + 2.2, -L + 3.4, z, z + 0.55, '#6f5a3e', skip_back=False)
    _octa(P, 0.32, z, z + 0.14, '#c8b48a', 1.0, x=hw - 0.5, y=-L + 2.0)
    return P.finish()


def garage(name, door):
    """Einzelgarage neben einem Wohnhaus: 3,4 breit, 6 tief, 2,6 hoch, Flachdach mit Attika.
    Vorderseite (Tor) bei y = -3 (-Y = im Spiel Richtung Straße), davor 4 lange gepflasterte Zufahrt.
    Ursprung = Mitte der Grundfläche."""
    P = Part(name)
    hw, hd, h = 1.7, 3.0, 2.6
    wall = '#e4dac6'
    # Wände (Rückseite mit, die Garage steht frei)
    P.box(-hw, hw, -hd, hd, 0, h, wall, skip_back=False)
    # Attika und Dachrand
    P.box(-hw - 0.08, hw + 0.08, -hd - 0.08, hd + 0.08, h, h + 0.22, '#8d8a84', skip_back=False)
    P.box(-hw + 0.1, hw - 0.1, -hd + 0.1, hd - 0.1, h + 0.1, h + 0.16, '#6f6c67', skip_back=False)
    # Sockel
    P.box(-hw - 0.03, hw + 0.03, -hd - 0.03, hd + 0.03, 0, 0.3, '#b7ad9b', skip_back=False)
    # Tor mit Rahmen und waagerechten Lamellen
    tw, th = 1.25, 2.1
    P.box(-tw - 0.1, tw + 0.1, -hd - 0.04, -hd, 0.0, th + 0.1, '#9a9286')
    for k in range(7):
        z0 = th * k / 7
        z1 = th * (k + 1) / 7 - 0.03
        P.box(-tw, tw, -hd - 0.07, -hd - 0.04, z0, z1, door, skip_back=False)
    # Zufahrt aus Betonsteinen
    for k in range(5):
        y0 = -hd - 0.8 * k
        P.box(-1.4, 1.4, y0 - 0.78, y0, 0.0, 0.06, '#a8a49c' if k % 2 else '#b3afa6', skip_back=False)
    # Fallrohr an einer Ecke
    P.box(hw, hw + 0.1, hd - 0.3, hd - 0.2, 0.0, h + 0.1, '#7a7d80', skip_back=False)
    return P.finish()


def _rad(P, y, frame, flip=False):
    """Abgestelltes Fahrrad in der XZ-Ebene bei y (Vorderrad bei +X, bei flip bei -X): zwei Räder aus
    je zehn Stäben, Rahmen als Diamant, Sattel, Lenker quer."""
    s = -1 if flip else 1
    r, hub = 0.34, 0.36
    tyre = '#26282a'
    for wx in (-0.53, 0.53):
        pts = [(s * wx + r * math.cos(2 * math.pi * i / 10), y, hub + r * math.sin(2 * math.pi * i / 10)) for i in range(10)]
        for i in range(10):
            P.beam(pts[i], pts[(i + 1) % 10], 0.05, 0.06, tyre)
        P.beam((s * wx, y - 0.05, hub), (s * wx, y + 0.05, hub), 0.07, 0.07, '#9a9ea2')
    rear, front = (s * -0.53, y, hub), (s * 0.53, y, hub)
    crank = (s * -0.02, y, 0.3)
    seat = (s * -0.2, y, 0.86)
    head = (s * 0.38, y, 0.86)
    for a, b in ((rear, crank), (rear, seat), (crank, seat), (seat, head), (crank, head)):
        P.beam(a, b, 0.05, 0.05, frame)
    P.beam(head, front, 0.045, 0.045, '#8c9094')
    P.beam(seat, (s * -0.24, y, 0.98), 0.035, 0.035, '#8c9094')
    P.box(s * -0.36, s * -0.12, y - 0.07, y + 0.07, 0.98, 1.03, '#2a2622', skip_back=False)
    P.beam(head, (s * 0.34, y, 1.02), 0.04, 0.04, '#8c9094')
    P.beam((s * 0.34, y - 0.28, 1.02), (s * 0.34, y + 0.28, 1.02), 0.035, 0.035, '#2e3134')
    P.box(s * 0.02 - 0.09, s * 0.02 + 0.09, y - 0.13, y + 0.13, 0.27, 0.33, '#3a3d40', skip_back=False)


def fahrradstaender():
    """Fahrradständer mit vier Anlehnbügeln in einer Reihe (längs Y, 4 lang) und drei
    abgestellten Rädern quer dazu. Ursprung = Mitte; Räder ragen nach ±X je etwa 1 heraus."""
    P = Part('fahrradstaender')
    steel = '#8d9196'
    ys = [-1.8, -0.6, 0.6, 1.8]
    for y in ys:
        for x in (-0.4, 0.4):
            P.beam((x, y, 0.0), (x, y, 0.72), 0.06, 0.06, steel)
        P.beam((-0.43, y, 0.72), (0.43, y, 0.72), 0.06, 0.06, steel)
    # Räder an Bügel 1, 2 und 4 (einer frei), abwechselnd mit dem Vorderrad nach vorn/hinten
    colors = ['#3f86c4', '#d2483a', '#e8e2d2']
    for k, y in enumerate([ys[0], ys[1], ys[3]]):
        _rad(P, y + 0.22, colors[k], flip=bool(k % 2))
    return P.finish()


def _stuhl(P, x, y, ang, col):
    """Bistrostuhl (Maßstab der Passanten: 1 m = 2,86), Lehne zur Tischmitte weg (Blick nach ang)."""
    c, s = math.cos(ang), math.sin(ang)

    def rot(u, v):
        return (x + u * c - v * s, y + u * s + v * c)

    # Beine
    for u in (-0.5, 0.5):
        for v in (-0.5, 0.5):
            px, py = rot(u, v)
            P.beam((px, py, 0.0), (px, py, 1.3), 0.08, 0.08, IRON)
    # Sitzfläche (achteckig, Rattan) und Lehne hinten (bei u = -0.55)
    _octa(P, 0.68, 1.3, 1.42, col, 1.0, x=x, y=y)
    b0, b1 = rot(-0.55, -0.5), rot(-0.55, 0.5)
    for (px, py) in (b0, b1):
        P.beam((px, py, 1.3), (px - 0.12 * c, py - 0.12 * s, 2.55), 0.08, 0.08, IRON)
    t0 = (b0[0] - 0.12 * c, b0[1] - 0.12 * s)
    t1 = (b1[0] - 0.12 * c, b1[1] - 0.12 * s)
    P.beam((t0[0], t0[1], 2.2), (t1[0], t1[1], 2.2), 0.1, 0.32, col)
    P.beam((t0[0], t0[1], 1.75), (t1[0], t1[1], 1.75), 0.08, 0.12, col)


def cafetisch(name, shade):
    """Marktcafé: runder Bistrotisch mit drei Stühlen und Sonnenschirm in Segmenten (Farbe shade im
    Wechsel mit Creme), Maßstab der Passanten (1 m = 2,86). Ursprung = Tischmitte; Schirm ~3,4 weit."""
    P = Part(name)
    marble = '#e9e5dc'
    # Tisch: Fuß, Säule, Platte
    _octa(P, 0.55, 0.0, 0.12, IRON, 0.9)
    _octa(P, 0.09, 0.12, 2.0, IRON)
    _octa(P, 1.05, 2.0, 2.12, marble, 1.0)
    # Tassen
    for (cx, cy) in ((0.45, 0.2), (-0.35, 0.35)):
        _octa(P, 0.13, 2.12, 2.32, '#fbfaf6', 1.0, x=cx, y=cy)
    # drei Stühle rundum (blicken zur Mitte)
    rattan = '#b58a52'
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.4
        _stuhl(P, 1.9 * math.cos(a), 1.9 * math.sin(a), a + math.pi, rattan)
    # Sonnenschirm: Mast durch den Tisch, acht Segmente, Volant
    _octa(P, 0.07, 2.12, 6.4, '#e8e4dc')
    n = 8
    R, z0, z1 = 3.4, 5.4, 6.5
    for i in range(n):
        a0 = 2 * math.pi * i / n
        a1 = 2 * math.pi * (i + 1) / n
        col = shade if i % 2 == 0 else CANVAS
        p0 = (R * math.cos(a0), R * math.sin(a0), z0)
        p1 = (R * math.cos(a1), R * math.sin(a1), z0)
        P.face([p0, p1, (0, 0, z1)], col)
        P.face([(0, 0, z1 - 0.05), p1, p0], col, 0.7)
        q0 = (p0[0], p0[1], z0 - 0.35)
        q1 = (p1[0], p1[1], z0 - 0.35)
        P.face([q0, q1, p1, p0], col, 0.95)
        P.face([p0, p1, q1, q0], col, 0.8)
    _octa(P, 0.16, z1, z1 + 0.25, '#e8e4dc', 1.0, r1=0.05)
    return P.finish()


def gemuesebeet():
    """Gemüsebeet im Hausgarten: Holzeinfassung 7 × 4,4, dunkle Erde, Reihen längs X – Kohl, Salat,
    Möhrenkraut – und eine Reihe Bohnenstangen (Zelte mit Ranken). Ursprung = Beetmitte."""
    P = Part('gemuesebeet')
    W, D = 3.5, 2.2
    plank = '#b08c5e'
    soil = '#7a5c40'
    # Erde und Einfassung reichen tief hinab: am Hang steht das Beet auf Höhe der oberen Ecke,
    # talseitig sieht man die Stützbretter (Hangbeet)
    P.box(-W, W, -D, D, -4.0, 0.32, soil, skip_back=False)
    for (x0, x1, y0, y1) in ((-W - 0.15, W + 0.15, -D - 0.15, -D), (-W - 0.15, W + 0.15, D, D + 0.15),
                             (-W - 0.15, -W, -D, D), (W, W + 0.15, -D, D)):
        P.box(x0, x1, y0, y1, -4.0, 0.42, plank, skip_back=False)
    # Furchen als dunklere Streifen zwischen den Reihen
    for y in (-1.1, 0.0, 1.1):
        P.box(-W + 0.2, W - 0.2, y - 0.08, y + 0.08, 0.32, 0.34, '#644a34', skip_back=False)
    # Reihe 1: Kohlköpfe (bläulich grün), Reihe 2: Salat (hellgrün)
    for i in range(6):
        x = -W + 0.65 + i * 1.15
        _octa(P, 0.42, 0.32, 0.62, '#8fb486', 1.0, r1=0.3, x=x, y=-1.65)
        _octa(P, 0.3, 0.62, 0.72, '#a8c79c', 1.0, r1=0.08, x=x, y=-1.65)
    for i in range(7):
        x = -W + 0.5 + i * 1.0
        _octa(P, 0.32, 0.32, 0.5, '#a6d468', 1.0, r1=0.14, x=x, y=-0.55)
    # Reihe 3: Möhrenkraut (feine Büschel)
    for i in range(9):
        x = -W + 0.45 + i * 0.77
        for a in (0.4, 3.5):
            P.beam((x, 0.55, 0.32), (x + 0.16 * math.cos(a), 0.55 + 0.16 * math.sin(a), 0.78), 0.06, 0.06, '#78b84c')
    # Reihe 4: Bohnenstangen als Zelte, mit grünen Ranken
    for i in range(3):
        x = -W + 1.2 + i * 2.3
        top = (x, 1.6, 2.6)
        for dx in (-0.5, 0.5):
            for dy in (-0.35, 0.35):
                P.beam((x + dx, 1.6 + dy, 0.32), top, 0.06, 0.06, '#9a8462')
                P.beam((x + dx * 0.9, 1.6 + dy * 0.9, 0.4), (x + dx * 0.3, 1.6 + dy * 0.3, 1.9), 0.16, 0.16, '#64a848')
    return P.finish()


def ruderboot_kai(name, hull):
    """Kleines Ruderboot zum Festmachen am Kai: 6 lang (Bug nach +X), 2,2 breit, Wasserlinie z = 0.
    Rumpf aus fünf Spanten, Innenboden, zwei Duchten, Heckspiegel. Eckfarben (Instanz-Sammeldatei)."""
    P = Part(name)
    # Spanten: x, halbe Breite oben, halbe Breite am Boden, Bodenhöhe
    sec = [(-2.8, 0.9, 0.55, -0.3), (-1.6, 1.1, 0.7, -0.38), (0.0, 1.12, 0.72, -0.4), (1.6, 0.92, 0.5, -0.36), (2.95, 0.04, 0.02, 0.05)]
    top = 0.55
    for (x0, w0, b0, z0), (x1, w1, b1, z1) in zip(sec, sec[1:]):
        for s in (-1, 1):
            # Bordwand (obere Planke heller) und Kimm
            P.face([(x0, s * w0, top), (x1, s * w1, top), (x1, s * b1, z1), (x0, s * b0, z0)], hull, 0.95)
            P.face([(x0, s * w0, top), (x1, s * w1, top), (x1, s * w1, top - 0.12), (x0, s * w0, top - 0.12)], '#efe9db', 1.0)
        P.face([(x0, -b0, z0), (x1, -b1, z1), (x1, b1, z1), (x0, b0, z0)], '#5a4632', 0.8)
        # Innenboden (Holz)
        P.face([(x0, -w0 * 0.8, 0.12), (x1, -w1 * 0.8, 0.12), (x1, w1 * 0.8, 0.12), (x0, w0 * 0.8, 0.12)], '#b08a5c', 1.05)
    # Heckspiegel
    x0, w0, b0, z0 = sec[0]
    P.face([(x0, -w0, top), (x0, w0, top), (x0, b0, z0), (x0, -b0, z0)], hull, 0.85)
    # Duchten
    for x in (-1.2, 0.6):
        P.box(x - 0.25, x + 0.25, -1.0, 1.0, 0.32, 0.42, '#8a6440', skip_back=False)
    return P.finish()


def gartengarnitur(name, shade):
    """Gartenmöbel: Holztisch mit zwei Bänken (Biergarnitur-Art) und eckigem Sonnenschirm in shade,
    Maßstab der Passanten (1 m = 2,86). Ursprung = Tischmitte, Tisch längs X. Etwa 5 × 6,5 groß."""
    P = Part(name)
    teak = '#a77a4e'
    teak_dark = '#7d5a38'
    # Tischplatte (1,6 × 0,8 m) aus drei Brettern, Beine schräg
    for k in range(3):
        y = -0.77 + k * 0.77
        P.box(-2.3, 2.3, y - 0.36, y + 0.36, 2.0, 2.15, teak, skip_back=False)
    for x in (-1.8, 1.8):
        for sy in (-1, 1):
            P.beam((x, sy * 0.95, 0.0), (x, sy * 0.55, 2.0), 0.16, 0.16, teak_dark)
    # zwei Bänke
    for sy in (-1, 1):
        y = sy * 2.0
        P.box(-2.3, 2.3, y - 0.42, y + 0.42, 1.2, 1.32, teak, skip_back=False)
        for x in (-1.9, 1.9):
            P.beam((x, y - 0.35, 0.0), (x, y, 1.2), 0.14, 0.14, teak_dark)
            P.beam((x, y + 0.35, 0.0), (x, y, 1.2), 0.14, 0.14, teak_dark)
    # Krug und zwei Gläser
    _octa(P, 0.2, 2.15, 2.75, '#f4f1ea', 1.0, x=0.3, y=0.1)
    for (cx, cy) in ((-1.1, -0.4), (1.2, 0.45)):
        _octa(P, 0.11, 2.15, 2.5, '#d9e6ea', 1.0, x=cx, y=cy)
    # eckiger Sonnenschirm über der Tischmitte: Mast, vier Bahnen, Volant
    _octa(P, 0.07, 2.15, 6.6, '#e8e4dc', x=-0.6)
    R, z0, z1 = 3.3, 5.5, 6.6
    pts = [(-0.6 + R, -R), (-0.6 + R, R), (-0.6 - R, R), (-0.6 - R, -R)]
    for i in range(4):
        p0 = (*pts[i], z0)
        p1 = (*pts[(i + 1) % 4], z0)
        col = shade if i % 2 == 0 else CANVAS
        P.face([p0, p1, (-0.6, 0, z1)], col)
        P.face([(-0.6, 0, z1 - 0.05), p1, p0], col, 0.7)
        q0 = (p0[0], p0[1], z0 - 0.4)
        q1 = (p1[0], p1[1], z0 - 0.4)
        P.face([q0, q1, p1, p0], shade, 0.95)
        P.face([p0, p1, q1, q0], shade, 0.8)
    return P.finish()


def _liege(P, x, shade):
    """Gartenliege längs Y (Kopfende +Y, Lehne hochgestellt), Holzgestell, gestreifte Auflage."""
    teak = '#a77a4e'
    w = 0.85
    # Gestell: zwei Längsholme, vier Beine
    for sx in (-1, 1):
        P.beam((x + sx * w, -2.7, 0.9), (x + sx * w, 1.0, 0.9), 0.14, 0.2, teak)
        for y in (-2.5, 0.8):
            P.beam((x + sx * w, y, 0.0), (x + sx * w, y, 0.9), 0.14, 0.14, teak)
    # Auflage: Liegefläche und Lehne, längs in drei Streifen (Farbe / Creme / Farbe)
    bands = [(-w, -w / 3, shade), (-w / 3, w / 3, CANVAS), (w / 3, w, shade)]
    for (u0, u1, col) in bands:
        P.box(x + u0, x + u1, -2.75, 0.9, 1.0, 1.2, col, skip_back=False)
        a, b = (0.9, 1.15), (2.3, 3.1)
        P.face([(x + u0, a[0], a[1]), (x + u1, a[0], a[1]), (x + u1, b[0], b[1]), (x + u0, b[0], b[1])], col, 1.05)
        P.face([(x + u0, b[0] + 0.15, b[1] - 0.1), (x + u1, b[0] + 0.15, b[1] - 0.1), (x + u1, a[0] + 0.2, a[1] - 0.15), (x + u0, a[0] + 0.2, a[1] - 0.15)], col, 0.75)
    # Stütze der Lehne
    P.beam((x - 0.6, 1.0, 0.9), (x - 0.6, 2.0, 2.6), 0.1, 0.1, teak)
    P.beam((x + 0.6, 1.0, 0.9), (x + 0.6, 2.0, 2.6), 0.1, 0.1, teak)


def liegestuehle(name, shade):
    """Zwei Gartenliegen nebeneinander mit rundem Beistelltisch dazwischen (Saftkrug).
    Ursprung = Mitte, Kopfende +Y. Etwa 5,5 × 6,5 groß."""
    P = Part(name)
    _liege(P, -1.9, shade)
    _liege(P, 1.9, shade)
    _octa(P, 0.08, 0.0, 1.4, IRON, x=0.0, y=0.6)
    _octa(P, 0.5, 1.4, 1.5, '#e9e5dc', 1.0, x=0.0, y=0.6)
    _octa(P, 0.16, 1.5, 1.95, '#f0b23a', 1.0, x=0.05, y=0.6)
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
    laterne_mast,
    laterne_glas,
    lambda: lattenzaun('hi'),
    lambda: lattenzaun('lo'),
    lambda: holzzaun('hi'),
    lambda: holzzaun('lo'),
    lambda: steinmauer('hi'),
    lambda: steinmauer('lo'),
    metro_eingang,
    wartehaeuschen,
    fahrleitungsmast,
    lambda: boje('boje_rot', '#c8372d'),
    lambda: boje('boje_gruen', '#2f8a4a'),
    kistenstapel,
    faesser,
    netzhaufen,
    poller,
    lambda: ruderboot_kai('ruderboot_kai_gruen', '#3f7a52'),
    lambda: ruderboot_kai('ruderboot_kai_blau', '#3a6a9a'),
    lambda: ruderboot_kai('ruderboot_kai_rot', '#a8443a'),
    badesteg,
    bootshaus,
    fussbruecke,
    fischersteg,
    lambda: garage('garage_hell', '#eeeae2'),
    lambda: garage('garage_holz', '#8a6240'),
    lambda: garage('garage_gruen', '#5d7a5a'),
    fahrradstaender,
    lambda: cafetisch('cafetisch_rot', '#b8423a'),
    lambda: cafetisch('cafetisch_gruen', '#3f6e52'),
    gemuesebeet,
    lambda: gartengarnitur('gartengarnitur_gruen', '#7cc48a'),
    lambda: gartengarnitur('gartengarnitur_rot', '#ef6f5f'),
    lambda: liegestuehle('liegestuehle_blau', '#78aee8'),
    lambda: liegestuehle('liegestuehle_gelb', '#f6cc4a'),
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
