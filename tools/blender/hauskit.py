"""
Häuser-Baukasten der Modellstadt: Fensterrahmen, Fensterläden, Bogenstürze, Haustüren,
Dachgauben, Balkone, Blumenkästen, Dachrinnen, Fallrohre und Erker. Die Häuser selbst baut weiter city3d.ts (Größen, Fensterraster und
Nachtlicht hängen daran); diese Teile werden an die Fenster- und Türplätze gesetzt.

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/hauskit.py -- public/models [vorschau-ordner]

Achsen (Blender): X entlang der Wand, Z nach oben, -Y nach außen (wird im Spiel zu +Z).
Ursprung = Mitte der Fensteröffnung auf der Wandfläche.
- fenster_*: Öffnung 1 × 1 (das Spiel skaliert auf die echte Fenstergröße), Tiefe in echten Einheiten
- tuer_*, gaube_*, balkon: echte Karteneinheiten (Tür: Ursprung = Wandfuß Mitte)
Farben als Eckfarben; „weiß“ (#ffffff) wird im Spiel mit der Hausfarbe eingefärbt.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else 'public/models')
PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 else None
os.makedirs(OUT, exist_ok=True)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lin(hexcol, k=1.0):
    return tuple(srgb_to_linear(min(1.0, int(hexcol[i:i + 2], 16) / 255 * k)) for i in (1, 3, 5)) + (1.0,)


FRAME = '#f2ede2'
STONE = '#d3c8b2'
STONE_DARK = '#a99d86'
WOOD = '#5a3a26'
WOOD_DOOR = '#6e4128'
DARK = '#2d2b2a'
METAL = '#3d4247'
GLASS = '#3f4650'
TINT = '#ffffff'


class Part:
    """Sammelt Quader und Flächen mit Farbe, wird zu einem Objekt."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.layer = self.bm.loops.layers.color.new('Col')

    def face(self, pts, col, k=1.0):
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs)
        c = lin(col, k)
        for loop in f.loops:
            loop[self.layer] = c
        return f

    def box(self, x0, x1, y0, y1, z0, z1, col, skip_back=True):
        """Quader; die Rückseite (y = y1, in der Wand) entfällt meist."""
        x0, x1 = min(x0, x1), max(x0, x1)
        y0, y1 = min(y0, y1), max(y0, y1)
        z0, z1 = min(z0, z1), max(z0, z1)
        self.face([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], col)            # vorn
        self.face([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], col, 1.08)      # oben
        self.face([(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], col, 0.7)       # unten
        self.face([(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], col, 0.9)       # links
        self.face([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], col, 0.9)       # rechts
        if not skip_back:
            self.face([(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)], col)

    def beam(self, p0, p1, w, h, col):
        """Vierkantstab von p0 nach p1."""
        p0, p1 = Vector(p0), Vector(p1)
        d = (p1 - p0).normalized()
        up = Vector((0, 0, 1)) if abs(d.z) < 0.95 else Vector((1, 0, 0))
        s = d.cross(up).normalized() * (w / 2)
        u = s.cross(d).normalized() * (h / 2)
        c = [p0 - s - u, p0 + s - u, p0 + s + u, p0 - s + u]
        e = [p1 - s - u, p1 + s - u, p1 + s + u, p1 - s + u]
        for i in range(4):
            self.face([c[i], c[(i + 1) % 4], e[(i + 1) % 4], e[i]], col, 0.85 + 0.15 * (i % 2))
        self.face(c[::-1], col)
        self.face(e, col)

    def finish(self):
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for p in me.polygons:
            p.use_smooth = False
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


# ---------- Fenster (Öffnung 1 × 1) ----------
# Das Nachtlicht-Glas liegt im Spiel 0,09 vor der Wand; Rahmen und Sprossen stehen davor.

def frame(p, col, fw=0.09, depth=0.16):
    """Rahmen um die Öffnung."""
    p.box(-0.5 - fw, 0.5 + fw, 0, -depth, 0.5, 0.5 + fw, col)
    p.box(-0.5 - fw, 0.5 + fw, 0, -depth, -0.5 - fw, -0.5, col)
    p.box(-0.5 - fw, -0.5, 0, -depth, -0.5, 0.5, col)
    p.box(0.5, 0.5 + fw, 0, -depth, -0.5, 0.5, col)


def mullions(p, col, cross=True):
    """Sprossen: senkrecht in der Mitte, Kämpfer im oberen Drittel."""
    p.box(-0.025, 0.025, -0.1, -0.14, -0.5, 0.5, col)
    if cross:
        p.box(-0.5, 0.5, -0.1, -0.14, 0.17, 0.22, col)


def sill(p, col, over=0.16):
    p.box(-0.5 - over, 0.5 + over, 0, -0.3, -0.62, -0.5 - 0.05, col)


def fenster_klassik():
    p = Part('fenster_klassik')
    frame(p, FRAME)
    mullions(p, FRAME)
    sill(p, STONE)
    # Sturz mit kleinem Gesims
    p.box(-0.64, 0.64, 0, -0.2, 0.6, 0.72, STONE)
    p.box(-0.7, 0.7, 0, -0.26, 0.72, 0.77, STONE, )
    return p.finish()


def fenster_laden(name, color):
    p = Part(name)
    frame(p, FRAME)
    mullions(p, FRAME)
    sill(p, STONE)
    # zwei geöffnete Läden neben dem Fenster, mit Lamellen
    for side in (-1, 1):
        x0, x1 = side * 0.6, side * 1.08
        p.box(x0, x1, -0.03, -0.09, -0.5, 0.5, color)
        for i in range(3):
            z = -0.35 + i * 0.3
            p.box(x0 + side * 0.06, x1 - side * 0.06, -0.09, -0.12, z, z + 0.05, color, )
    return p.finish()


def fenster_bogen():
    """Backstein: Segmentbogen aus hellem Stein über dem Fenster."""
    p = Part('fenster_bogen')
    frame(p, FRAME, fw=0.07)
    mullions(p, FRAME)
    sill(p, STONE_DARK, over=0.1)
    n = 7
    r_in, r_out = 0.75, 0.95
    cz = 0.5 - 0.48
    a0 = math.radians(48)
    for i in range(n):
        t0 = a0 + (math.pi - 2 * a0) * i / n
        t1 = a0 + (math.pi - 2 * a0) * (i + 1) / n
        pts = []
        for (r, t) in ((r_in, t0), (r_out, t0), (r_out, t1), (r_in, t1)):
            pts.append((r * math.cos(t), r * math.sin(t) + cz))
        col = STONE if i != n // 2 else '#e6dccb'
        k = 1.0 if i % 2 else 0.93
        for (y, kk) in ((-0.12, 1.0),):
            p.face([(x, y, z) for x, z in pts[::-1]], col, k * kk)
        # Unterseite/Oberseite des Bogensteins
        for a, b in ((0, 3), (1, 2)):
            pass
        for j in range(4):
            x0, z0 = pts[j]
            x1, z1 = pts[(j + 1) % 4]
            p.face([(x0, 0, z0), (x1, 0, z1), (x1, -0.12, z1), (x0, -0.12, z0)], col, 0.82 * k)
    # Zwickel zwischen Bogen und Fenster (Wandfarbe → Hausfarbe)
    return p.finish()


def fenster_modern():
    p = Part('fenster_modern')
    frame(p, METAL, fw=0.05, depth=0.12)
    p.box(-0.5, 0.5, -0.1, -0.13, -0.05, 0.0, METAL)
    # schmale Fensterbank aus Blech
    p.box(-0.56, 0.56, 0, -0.2, -0.58, -0.54, '#8a8f94')
    return p.finish()


def fenster_fachwerk(name='fenster_fachwerk', top=False):
    """Fachwerk-Fenster: dunkle Balken um das Fenster und schräge Streben darunter.
    top=True: Fassung fürs oberste Geschoss – Ständer enden am oberen Riegel, keine oberen Streben,
    sonst stechen die Balken über der Traufe durchs Dach."""
    p = Part(name)
    frame(p, FRAME, fw=0.07)
    mullions(p, FRAME)
    beam = 0.13
    p.box(-1.15, 1.15, 0, -0.07, 0.62, 0.62 + beam, WOOD)            # Riegel oben
    p.box(-1.15, 1.15, 0, -0.07, -0.62 - beam, -0.62, WOOD)          # Brüstungsriegel
    for side in (-1, 1):
        p.box(side * 0.62, side * (0.62 + beam), 0, -0.07, -0.62, 0.62, WOOD)   # Pfosten
        p.box(side * 1.1, side * (1.1 + beam), 0, -0.07, -1.2, 0.62 + beam if top else 1.2, WOOD)       # Ständer
        p.beam((side * 0.66, -0.04, -0.7), (side * 1.12, -0.04, -1.25), 0.11, 0.07, WOOD)
        if not top:
            p.beam((side * 0.66, -0.04, 0.7), (side * 1.12, -0.04, 1.25), 0.11, 0.07, WOOD)
    return p.finish()


# ---------- Türen (echte Einheiten) ----------

def steps(p, width, plinth, depth=1.2, col=STONE_DARK):
    n = 3
    for i in range(n):
        z1 = plinth * (n - i) / n
        y = -depth * (i + 1) / n
        p.box(-width / 2 - 0.15 * (i + 1), width / 2 + 0.15 * (i + 1), 0, y, z1 - plinth / n, z1, col)


def tuer(name, leaf, canopy=None, arch=False, plinth=1.1):
    p = Part(name)
    w, h = 1.5, 2.5
    z0 = plinth
    # Gewände
    p.box(-w / 2 - 0.22, -w / 2, 0, -0.18, z0, z0 + h, STONE)
    p.box(w / 2, w / 2 + 0.22, 0, -0.18, z0, z0 + h, STONE)
    p.box(-w / 2 - 0.3, w / 2 + 0.3, 0, -0.24, z0 + h, z0 + h + 0.3, STONE)
    # Türblatt etwas zurückgesetzt, mit Füllungen
    p.face([(-w / 2, -0.06, z0), (w / 2, -0.06, z0), (w / 2, -0.06, z0 + h), (-w / 2, -0.06, z0 + h)], leaf)
    for sx in (-1, 1):
        x0, x1 = sx * 0.08, sx * (w / 2 - 0.12)
        p.box(x0, x1, -0.06, -0.1, z0 + 0.2, z0 + 1.0, leaf, )
        p.box(x0, x1, -0.06, -0.1, z0 + 1.2, z0 + h - 0.55, leaf)
    # Oberlicht
    p.face([(-w / 2, -0.07, z0 + h - 0.45), (w / 2, -0.07, z0 + h - 0.45), (w / 2, -0.07, z0 + h - 0.05), (-w / 2, -0.07, z0 + h - 0.05)], GLASS)
    p.box(-w / 2, w / 2, -0.07, -0.11, z0 + h - 0.5, z0 + h - 0.42, leaf)
    # Klinke
    p.box(0.4, 0.5, -0.1, -0.16, z0 + 1.05, z0 + 1.12, '#c9a74a')
    steps(p, w + 0.2, plinth)
    if canopy:
        # Vordach auf zwei Konsolen
        cz = z0 + h + 0.35
        p.box(-w / 2 - 0.5, w / 2 + 0.5, 0, -1.1, cz, cz + 0.14, canopy)
        p.face([(-w / 2 - 0.5, -1.1, cz + 0.14), (w / 2 + 0.5, -1.1, cz + 0.14), (w / 2 + 0.5, 0, cz + 0.55), (-w / 2 - 0.5, 0, cz + 0.55)], canopy, 1.05)
        for sx in (-1, 1):
            p.beam((sx * (w / 2 + 0.3), -0.05, cz - 0.6), (sx * (w / 2 + 0.3), -0.9, cz), 0.12, 0.12, canopy)
    if arch:
        # Rundbogen-Oberlicht aus Stein
        for i in range(6):
            t0 = math.pi * i / 6
            t1 = math.pi * (i + 1) / 6
            r0, r1 = w / 2 + 0.05, w / 2 + 0.35
            cz = z0 + h + 0.3
            pts = [(r0 * math.cos(t0), cz + r0 * math.sin(t0) * 0.6), (r1 * math.cos(t0), cz + r1 * math.sin(t0) * 0.6),
                   (r1 * math.cos(t1), cz + r1 * math.sin(t1) * 0.6), (r0 * math.cos(t1), cz + r0 * math.sin(t1) * 0.6)]
            p.face([(x, -0.2, z) for x, z in pts[::-1]], STONE, 1.0 if i % 2 else 0.92)
    return p.finish()


def tuer_laden(plinth=1.1):
    """Ladentür mit Schaufenster und gestreifter Markise (Altstadt-Erdgeschoss)."""
    p = Part('tuer_laden')
    w = 3.4
    z0 = plinth
    p.box(-w / 2 - 0.2, w / 2 + 0.2, 0, -0.16, z0 - 0.2, z0 + 0.15, WOOD)
    p.face([(-w / 2, -0.08, z0 + 0.15), (w / 2, -0.08, z0 + 0.15), (w / 2, -0.08, z0 + 2.4), (-w / 2, -0.08, z0 + 2.4)], GLASS)
    for x in (-w / 2, -0.35, 0.35, w / 2):
        p.box(x - 0.08, x + 0.08, 0, -0.16, z0 + 0.15, z0 + 2.4, WOOD)
    p.box(-w / 2 - 0.2, w / 2 + 0.2, 0, -0.2, z0 + 2.4, z0 + 2.9, WOOD)
    # Markise: Streifen rot/weiß, schräg nach vorn
    n = 8
    for i in range(n):
        x0 = -w / 2 - 0.2 + (w + 0.4) * i / n
        x1 = -w / 2 - 0.2 + (w + 0.4) * (i + 1) / n
        col = '#b8322b' if i % 2 == 0 else '#efe6d6'
        p.face([(x0, -1.6, z0 + 2.35), (x1, -1.6, z0 + 2.35), (x1, -0.05, z0 + 3.05), (x0, -0.05, z0 + 3.05)], col)
        p.face([(x0, -0.05, z0 + 3.05), (x1, -0.05, z0 + 3.05), (x1, -1.6, z0 + 2.35), (x0, -1.6, z0 + 2.35)], col, 0.6)
        p.face([(x0, -1.6, z0 + 2.05), (x1, -1.6, z0 + 2.05), (x1, -1.6, z0 + 2.35), (x0, -1.6, z0 + 2.35)], col, 0.9)
    steps(p, 1.4, plinth, depth=0.9)
    return p.finish()


def schaufenster(name, stripe, front=WOOD):
    """Schaufenster im Erdgeschoss der Ladenzeile (Fensteröffnung 1 × 1, im Spiel etwa 1,7 × 2,2):
    breite Scheibe bis knapp über den Boden, Holzrahmen mit Brüstung, Ladenschild und eine
    gestreifte Markise darüber."""
    p = Part(name)
    gx, gb, gt = 0.64, -1.08, 0.55
    # Scheibe (leuchtet nachts) knapp vor dem Nachtglas der Wand
    p.face([(-gx, -0.13, gb), (gx, -0.13, gb), (gx, -0.13, gt), (-gx, -0.13, gt)], GLASS)
    # Rahmen, Mittelpfosten, Kämpfer
    for x0, x1 in ((-gx - 0.07, -gx), (gx, gx + 0.07), (-0.02, 0.02)):
        p.box(x0, x1, 0, -0.2, gb, gt, front)
    p.box(-gx, gx, -0.12, -0.18, 0.26, 0.3, front)
    # Brüstung mit Füllung und Sockel
    p.box(-gx - 0.07, gx + 0.07, 0, -0.22, gb - 0.32, gb, front)
    p.box(-gx + 0.06, gx - 0.06, -0.22, -0.24, gb - 0.26, gb - 0.06, front, )
    p.box(-gx - 0.09, gx + 0.09, 0, -0.26, gb - 0.4, gb - 0.32, STONE_DARK)
    # Ladenschild mit goldenem Schriftfeld
    p.box(-gx - 0.1, gx + 0.1, 0, -0.24, gt, gt + 0.22, '#3a2a22')
    p.box(-0.46, 0.46, -0.24, -0.255, gt + 0.06, gt + 0.16, '#c9a54a')
    # Markise: hängt an der Wand über dem Schild, schräg nach vorn mit Volant
    ax = 0.8
    zw, zf, zv, yf = gt + 0.44, gt - 0.06, gt - 0.16, -1.35
    n = 6
    for i in range(n):
        x0 = -ax + 2 * ax * i / n
        x1 = -ax + 2 * ax * (i + 1) / n
        col = stripe if i % 2 == 0 else '#efe6d6'
        p.face([(x0, yf, zf), (x1, yf, zf), (x1, -0.04, zw), (x0, -0.04, zw)], col)
        p.face([(x0, -0.04, zw), (x1, -0.04, zw), (x1, yf, zf), (x0, yf, zf)], col, 0.6)
        p.face([(x0, yf, zv), (x1, yf, zv), (x1, yf, zf), (x0, yf, zf)], col, 0.9)
        p.face([(x0, yf, zf), (x1, yf, zf), (x1, yf, zv), (x0, yf, zv)], col, 0.55)
    # Seitenteile (Dreiecke) und Gelenkarme
    for x in (-ax, ax):
        tri = [(x, -0.04, zw), (x, yf, zf), (x, -0.04, zf)]
        p.face(tri, stripe, 0.8)
        p.face(tri[::-1], stripe, 0.8)
        p.beam((x * 0.97, -0.05, zf - 0.05), (x * 0.97, yf + 0.05, zf - 0.02), 0.04, 0.03, WOOD)
    return p.finish()


# ---------- Gaube (Dachneigung wie in city3d.ts: Steigung 0,84) ----------

SLOPE = 0.84


def gaube():
    """Schleppgaube-ähnliche Giebelgaube: Front in Wandebene bei y=0, reicht nach +y ins Dach.
    Ursprung = Mitte der Frontunterkante (sitzt auf der Dachfläche)."""
    front = Part('gaube_front')
    roof = Part('gaube_dach')
    w, h, depth = 2.2, 1.8, 3.2
    # Front (Holz, hell gestrichen) mit Fenster
    front.face([(-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, 0, h), (-w / 2, 0, h)], FRAME)
    front.face([(-w / 2, 0, h), (w / 2, 0, h), (0, 0, h + 0.75)], FRAME)
    front.face([(-0.6, -0.02, 0.35), (0.6, -0.02, 0.35), (0.6, -0.02, 1.5), (-0.6, -0.02, 1.5)], GLASS)
    front.box(-0.04, 0.04, -0.02, -0.06, 0.35, 1.5, FRAME)
    front.box(-0.7, 0.7, 0, -0.2, 0.25, 0.35, FRAME)
    # Seitenwangen: Dreiecke bis zur Dachfläche (Dach steigt mit SLOPE nach +y)
    for sx in (-1, 1):
        x = sx * w / 2
        front.face([(x, 0, 0), (x, depth, depth * SLOPE), (x, depth, h + 0.0), (x, 0, h)], FRAME, 0.88)
    # Satteldach der Gaube, wird mit der Dachfarbe des Hauses eingefärbt
    over = 0.25
    for sx in (-1, 1):
        roof.face([(sx * (w / 2 + over), -over, h - 0.2), (0, -over, h + 0.75), (0, depth, h + 0.75), (sx * (w / 2 + over), depth, h - 0.2)], TINT, 1.0 if sx < 0 else 0.9)
        roof.face([(sx * (w / 2 + over), depth, h - 0.32), (0, depth, h + 0.63), (0, -over, h + 0.63), (sx * (w / 2 + over), -over, h - 0.32)], TINT, 0.5)
    return [front.finish(), roof.finish()]


def gaube_schlepp():
    """Schleppgaube: breit und niedrig, Pultdach flacher als das Hausdach, läuft hinten ins Dach.
    Zwei Fensterflügel. Ursprung wie gaube()."""
    front = Part('gaube_schlepp_front')
    roof = Part('gaube_schlepp_dach')
    w, h, s2, over = 3.2, 1.35, 0.28, 0.25
    zt = h + 0.12
    ye = zt / (SLOPE - s2)  # hier trifft das Pultdach die Hausdachfläche
    front.face([(-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, 0, h), (-w / 2, 0, h)], FRAME)
    for cx in (-0.62, 0.62):
        front.face([(cx - 0.48, -0.02, 0.3), (cx + 0.48, -0.02, 0.3), (cx + 0.48, -0.02, 1.12), (cx - 0.48, -0.02, 1.12)], GLASS)
        front.box(cx - 0.035, cx + 0.035, -0.02, -0.06, 0.3, 1.12, FRAME)
    front.box(-1.2, 1.2, 0, -0.18, 0.2, 0.3, FRAME)
    # Seitenwangen: Dreiecke von der Frontkante bis dorthin, wo das Pultdach aufs Hausdach trifft
    for sx in (-1, 1):
        x = sx * w / 2
        front.face([(x, 0, 0), (x, ye, ye * SLOPE), (x, 0, h)], FRAME, 0.88)
    # Pultdach (Dachfarbe), mit Überstand vorn und seitlich
    x0, x1 = -(w / 2 + over), w / 2 + over
    yb = ye + 0.3
    roof.face([(x0, -over, zt - over * s2), (x1, -over, zt - over * s2), (x1, yb, zt + yb * s2), (x0, yb, zt + yb * s2)], TINT, 1.0)
    roof.face([(x0, yb, zt + yb * s2 - 0.1), (x1, yb, zt + yb * s2 - 0.1), (x1, -over, zt - over * s2 - 0.1), (x0, -over, zt - over * s2 - 0.1)], TINT, 0.5)
    roof.face([(x0, -over, zt - over * s2 - 0.1), (x1, -over, zt - over * s2 - 0.1), (x1, -over, zt - over * s2), (x0, -over, zt - over * s2)], TINT, 0.7)
    return [front.finish(), roof.finish()]


def gaube_spitz():
    """Spitzgaube: schmal, hoch, steiles Satteldach (Altstadt/Villen). Ursprung wie gaube()."""
    front = Part('gaube_spitz_front')
    roof = Part('gaube_spitz_dach')
    w, h, peak, depth, over = 1.5, 1.75, 1.35, 3.0, 0.18
    front.face([(-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, 0, h), (-w / 2, 0, h)], FRAME)
    front.face([(-w / 2, 0, h), (w / 2, 0, h), (0, 0, h + peak)], FRAME)
    front.face([(-0.42, -0.02, 0.32), (0.42, -0.02, 0.32), (0.42, -0.02, 1.45), (-0.42, -0.02, 1.45)], GLASS)
    front.box(-0.035, 0.035, -0.02, -0.06, 0.32, 1.45, FRAME)
    front.box(-0.42, 0.42, -0.02, -0.06, 0.95, 1.0, FRAME)
    front.box(-0.52, 0.52, 0, -0.16, 0.22, 0.32, FRAME)
    for sx in (-1, 1):
        x = sx * w / 2
        front.face([(x, 0, 0), (x, depth, depth * SLOPE), (x, depth, h), (x, 0, h)], FRAME, 0.88)
    # steiles Satteldach mit kleinem Überstand
    ex = w / 2 + over
    drop = over * peak / (w / 2)
    for sx in (-1, 1):
        roof.face([(sx * ex, -over, h - drop), (0, -over, h + peak), (0, depth, h + peak), (sx * ex, depth, h - drop)], TINT, 1.0 if sx < 0 else 0.9)
        roof.face([(sx * ex, depth, h - drop - 0.1), (0, depth, h + peak - 0.1), (0, -over, h + peak - 0.1), (sx * ex, -over, h - drop - 0.1)], TINT, 0.5)
    return [front.finish(), roof.finish()]


# ---------- Balkon (echte Einheiten, Ursprung = Wandfläche auf Bodenhöhe des Geschosses) ----------

def balkon():
    p = Part('balkon')
    w, d = 3.2, 1.3
    p.box(-w / 2, w / 2, 0, -d, -0.2, 0, '#c9c2b4')
    # Geländer: Handlauf und Stäbe
    p.box(-w / 2, w / 2, -d, -d + 0.07, 1.0, 1.08, METAL)
    for sx in (-1, 1):
        p.box(sx * w / 2 - 0.035, sx * w / 2 + 0.035, 0, -d, 1.0, 1.08, METAL)
    n = 11
    for i in range(n + 1):
        x = -w / 2 + w * i / n
        p.box(x - 0.025, x + 0.025, -d + 0.01, -d + 0.05, 0, 1.0, METAL)
    for sx in (-1, 1):
        for i in range(1, 4):
            y = -d * i / 4
            p.box(sx * w / 2 - 0.025, sx * w / 2 + 0.025, y - 0.02, y + 0.02, 0, 1.0, METAL)
    # Blumenkasten
    p.box(-0.9, 0.9, -d + 0.07, -d + 0.35, 1.0, 1.25, '#8a5a3c')
    for i in range(7):
        x = -0.8 + i * 0.27
        p.box(x - 0.1, x + 0.1, -d + 0.1, -d + 0.32, 1.25, 1.42, ['#c0392b', '#e8b33a', '#d65a8a', '#5f9a3a'][i % 4])
    return p.finish()


def blumenkasten(name, blossoms):
    """Blumenkasten auf der Fensterbank: Breite 1 (im Spiel auf die Fensterbreite gestreckt),
    Ursprung = Oberkante der Fensterbank an der Wand, -Y = nach außen."""
    p = Part(name)
    p.box(-0.55, 0.55, -0.06, -0.36, 0.0, 0.24, '#7a4e32')
    # Laub hängt etwas über den Rand, Blüten als Polster darauf
    p.box(-0.58, 0.58, -0.04, -0.4, 0.24, 0.36, '#4f8a3a')
    for i, col in enumerate(blossoms):
        x = -0.42 + i * 0.84 / (len(blossoms) - 1)
        p.box(x - 0.11, x + 0.11, -0.1, -0.34, 0.33, 0.47, col)
    return p.finish()


# ---------- Dachentwässerung (Zink) ----------
ZINK = '#8f969b'
ZINK_DARK = '#6f767b'


def extrude(p, prof, x0, x1, col, caps=True):
    """Profil (Liste von (y, z), geschlossen) entlang X von x0 bis x1 ziehen."""
    n = len(prof)
    for i in range(n):
        (ya, za), (yb, zb) = prof[i], prof[(i + 1) % n]
        p.face([(x0, ya, za), (x0, yb, zb), (x1, yb, zb), (x1, ya, za)], col, 0.8 + 0.2 * ((i % 3) / 2))
    if caps:
        p.face([(x0, y, z) for y, z in prof][::-1], col, 0.85)
        p.face([(x1, y, z) for y, z in prof], col, 0.85)


def tube(p, pts, r, col, sides=6):
    """Rohr (Sechskant) entlang eines Linienzugs in der Ebene x = 0, ohne Deckel."""
    for (ya, za), (yb, zb) in zip(pts, pts[1:]):
        a, b = Vector((0, ya, za)), Vector((0, yb, zb))
        d = (b - a).normalized()
        s = Vector((1, 0, 0))
        u = d.cross(s).normalized()
        ring = [s * math.cos(2 * math.pi * k / sides) * r + u * math.sin(2 * math.pi * k / sides) * r for k in range(sides)]
        for k in range(sides):
            k2 = (k + 1) % sides
            p.face([a + ring[k], a + ring[k2], b + ring[k2], b + ring[k]], col, 0.8 + 0.2 * (k % 2))


def dachrinne():
    """Halbrunde Rinne unter der Traufe: Länge 1 (im Spiel auf die Trauflänge gestreckt),
    Ursprung = Unterkante der Traufkante, -Y = nach außen."""
    p = Part('dachrinne')
    r, wall = 0.15, 0.03
    yc, zc = -0.17, -0.03
    outer = [(yc - r * math.cos(a), zc - r * math.sin(a)) for a in [math.pi * k / 5 for k in range(6)]]
    inner = [(yc - (r - wall) * math.cos(a), zc - (r - wall) * math.sin(a)) for a in [math.pi * k / 5 for k in range(6)]]
    # außen von der Vorderkante unten herum zur Hauswand, innen zurück: ein geschlossenes U-Profil
    extrude(p, outer[::-1] + inner, -0.5, 0.5, ZINK, caps=False)
    # Wulst an der Vorderkante
    p.box(-0.5, 0.5, yc - r - 0.03, yc - r + 0.02, zc - 0.01, zc + 0.04, ZINK)
    return p.finish()


def fallrohr():
    """Senkrechtes Fallrohr: Höhe 1 (im Spiel auf die Wandhöhe gestreckt), Ursprung = Wandfuß."""
    p = Part('fallrohr')
    tube(p, [(-0.13, 0.0), (-0.13, 1.0)], 0.075, ZINK)
    return p.finish()


def fallrohr_kopf():
    """Schwanenhals von der Rinne zur Wand und Rohrschellen; Ursprung = Oberkante des Fallrohrs
    an der Wand. Die Rinne liegt 0,86 vor der Wand und 0,48 über der Rohroberkante."""
    p = Part('fallrohr_kopf')
    tube(p, [(-0.13, -0.02), (-0.13, 0.1), (-0.86, 0.42), (-0.86, 0.56)], 0.075, ZINK)
    # Rohrschelle an der Wand
    p.box(-0.1, 0.1, 0.0, -0.2, -0.2, -0.14, ZINK_DARK)
    return p.finish()


# ---------- Erker (Altbauten) ----------
ERKER_TIEFE = 0.9


def erker():
    """Ein Geschoss eines Erkers: Breite 1 und Höhe 1 (im Spiel auf Erkerbreite und Geschosshöhe
    gestreckt), Tiefe in echten Einheiten. Ursprung = Wandfläche, Unterkante Mitte.
    Weiß = Hausfarbe. Vorn ein großes Fenster, seitlich je ein schmales."""
    p = Part('erker')
    d = -ERKER_TIEFE
    # Vorderwand um die Fensteröffnung (x ±0.3, z 0.24–0.8)
    p.box(-0.5, 0.5, d, d + 0.06, 0.0, 0.24, TINT)
    p.box(-0.5, 0.5, d, d + 0.06, 0.8, 1.0, TINT)
    p.box(-0.5, -0.3, d, d + 0.06, 0.24, 0.8, TINT)
    p.box(0.3, 0.5, d, d + 0.06, 0.24, 0.8, TINT)
    # Glas, Rahmen, Sprosse, Bank
    p.box(-0.3, 0.3, d + 0.1, d + 0.12, 0.24, 0.8, GLASS)
    p.box(-0.33, 0.33, d - 0.02, d + 0.1, 0.78, 0.82, FRAME)
    p.box(-0.33, -0.29, d - 0.02, d + 0.1, 0.24, 0.8, FRAME)
    p.box(0.29, 0.33, d - 0.02, d + 0.1, 0.24, 0.8, FRAME)
    p.box(-0.012, 0.012, d - 0.01, d + 0.1, 0.24, 0.8, FRAME)
    p.box(-0.36, 0.36, d - 0.08, d + 0.1, 0.2, 0.24, STONE)
    # Seitenwände mit schmalem Fenster außen davor
    for sx in (-1, 1):
        x = 0.5 * sx
        p.face([(x, 0, 0), (x, d, 0), (x, d, 1), (x, 0, 1)] if sx < 0 else [(x, d, 0), (x, 0, 0), (x, 0, 1), (x, d, 1)], TINT, 0.92)
        xo = x + 0.006 * sx
        p.face([(xo, -0.25, 0.3), (xo, -0.68, 0.3), (xo, -0.68, 0.78), (xo, -0.25, 0.78)] if sx < 0 else [(xo, -0.68, 0.3), (xo, -0.25, 0.3), (xo, -0.25, 0.78), (xo, -0.68, 0.78)], GLASS)
    # Gesims zwischen den Geschossen
    p.box(-0.52, 0.52, d - 0.05, 0, 0.97, 1.0, STONE)
    return p.finish()


def erker_fuss():
    """Steinerne Konsole unter dem Erker: Breite 1 (gestreckt), Höhe/Tiefe echt; Ursprung = Unterkante Erker an der Wand."""
    p = Part('erker_fuss')
    d = -ERKER_TIEFE
    top = [(-0.5, 0, 0), (0.5, 0, 0), (0.5, d, 0), (-0.5, d, 0)]
    bot = [(-0.3, 0, -0.9), (0.3, 0, -0.9), (0.3, -0.25, -0.9), (-0.3, -0.25, -0.9)]
    p.face(top[::-1], STONE, 1.05)
    p.face(bot, STONE_DARK)
    for i in range(4):
        j = (i + 1) % 4
        if i == 0:
            continue  # Wandseite
        p.face([bot[i], bot[j], top[j], top[i]], STONE, 0.8 + 0.1 * i)
    # Gesimsband an der Oberkante
    p.box(-0.53, 0.53, d - 0.06, 0, -0.14, 0.0, STONE_DARK)
    return p.finish()


def erker_dach():
    """Pultdach auf dem Erker: Breite 1 (gestreckt), weiß = Dachfarbe; Ursprung = Oberkante Erker an der Wand."""
    p = Part('erker_dach')
    d = -ERKER_TIEFE - 0.18
    w = 0.55
    p.face([(-w, d, 0.0), (w, d, 0.0), (w, 0, 0.6), (-w, 0, 0.6)], TINT)
    p.face([(-w, 0, 0.6), (w, 0, 0.6), (w, d, 0.0), (-w, d, 0.0)], TINT, 0.5)
    p.face([(-w, d, -0.08), (w, d, -0.08), (w, d, 0.0), (-w, d, 0.0)], TINT, 0.65)
    for sx in (-1, 1):
        x = w * sx
        tri = [(x, d, -0.08), (x, 0, -0.08), (x, 0, 0.6), (x, d, 0.0)]
        p.face(tri if sx > 0 else tri[::-1], TINT, 0.7)
    return p.finish()


BUILDERS = [
    fenster_klassik,
    lambda: fenster_laden('fenster_laden_gruen', '#4f7a52'),
    lambda: fenster_laden('fenster_laden_blau', '#4d6f8f'),
    lambda: fenster_laden('fenster_laden_rot', '#9a4a3a'),
    fenster_bogen,
    fenster_modern,
    fenster_fachwerk,
    lambda: fenster_fachwerk('fenster_fachwerk_oben', top=True),
    lambda: tuer('tuer_klassik', WOOD_DOOR, canopy=None, arch=True),
    lambda: tuer('tuer_vordach', '#3f5a4a', canopy=DARK),
    lambda: tuer('tuer_gruen', '#2f5a45', canopy=None),
    tuer_laden,
    lambda: schaufenster('schaufenster_rot', '#b8322b'),
    lambda: schaufenster('schaufenster_gruen', '#3f6e4a', front='#4f6e52'),
    lambda: schaufenster('schaufenster_blau', '#3c5f86'),
    gaube,
    gaube_schlepp,
    gaube_spitz,
    balkon,
    lambda: blumenkasten('blumenkasten_rot', ['#c0392b', '#d9473a', '#b8322a', '#c94a3a']),
    lambda: blumenkasten('blumenkasten_bunt', ['#d65a8a', '#e8b33a', '#f2eee4', '#c0392b']),
    dachrinne,
    fallrohr,
    fallrohr_kopf,
    erker,
    erker_fuss,
    erker_dach,
]


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def clear_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)


def export_all(path):
    bpy.ops.object.select_all(action='SELECT')
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
              export_materials='NONE', export_normals=True, export_texcoords=False)
    for extra in ({'export_vertex_color': 'ACTIVE'}, {'export_colors': True}, {}):
        try:
            bpy.ops.export_scene.gltf(**kw, **extra)
            break
        except TypeError:
            continue
    print('gespeichert:', path, os.path.getsize(path), 'Bytes')


def preview(objs, path):
    """Teile vor einer Wand, mit Cycles gerendert."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 32
    sc.render.resolution_x = 1400
    sc.render.resolution_y = 500
    world = sc.world or bpy.data.worlds.new('welt')
    sc.world = world
    bg = next((n for n in world.node_tree.nodes if n.type == 'BACKGROUND'), None) if world.node_tree else None
    if bg:
        bg.inputs[0].default_value = (0.8, 0.77, 0.7, 1)
        bg.inputs[1].default_value = 0.8
    m = bpy.data.materials.new('eckfarben')
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    vc = nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name = 'Col'
    nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
    shown = []
    x = 0.0
    for ob in objs:
        dup = ob.copy()
        dup.data = ob.data.copy()
        dup.data.materials.clear()
        dup.data.materials.append(m)
        big = ob.name.startswith('fenster')
        if big:
            dup.scale = (1.6, 1, 2.2)
            dup.location = (x, 0, 3)
        else:
            dup.location = (x, 0, 0)
        bpy.context.scene.collection.objects.link(dup)
        shown.append(dup)
        x += 4.2
    # Wand
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x / 2 - 2, 0.01, 3))
    wall = bpy.context.active_object
    wall.rotation_euler = (math.radians(90), 0, 0)
    wall.scale = (x + 4, 8, 1)
    wm = bpy.data.materials.new('wand')
    wm.diffuse_color = (0.85, 0.75, 0.6, 1)
    wb = next(n for n in wm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    wb.inputs['Base Color'].default_value = (0.8, 0.66, 0.48, 1)
    wall.data.materials.append(wm)
    sun_data = bpy.data.lights.new('sonne', 'SUN')
    sun_data.energy = 3.5
    sun = bpy.data.objects.new('sonne', sun_data)
    sun.rotation_euler = (math.radians(55), math.radians(-20), math.radians(-30))
    bpy.context.scene.collection.objects.link(sun)
    cam_data = bpy.data.cameras.new('kamera')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = x + 2
    cam = bpy.data.objects.new('kamera', cam_data)
    cam.location = (x / 2 - 2, -30, 9)
    cam.rotation_euler = (math.radians(78), 0, 0)
    bpy.context.scene.collection.objects.link(cam)
    sc.camera = cam
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    clear_scene()
    made = []
    for build in BUILDERS:
        r = build()
        for ob in (r if isinstance(r, list) else [r]):
            print(f'{ob.name}: {tri_count(ob)} Dreiecke')
            made.append(ob)
    export_all(os.path.join(OUT, 'hauskit.glb'))
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        preview(made, os.path.join(PREVIEW, 'hauskit.png'))
