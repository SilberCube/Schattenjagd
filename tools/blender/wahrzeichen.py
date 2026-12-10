"""
Wahrzeichen der Modellstadt, Schritt für Schritt in Blender aufgebaut und als .glb gespeichert.

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/wahrzeichen.py -- public/models [vorschau-ordner]

Maßstab: 1 Blender-Einheit = 1 Karteneinheit. X zeigt nach Osten, Y nach Norden, Z nach oben;
Ursprung = Mitte der Grundfläche auf Bodenhöhe. Im Spiel werden die Farben noch in den
Tuschestil der Stadt umgerechnet, hier also ruhig die „bunten“ Ausgangsfarben verwenden.
Materialien, deren Name mit „glow“ beginnt, leuchten nachts (Fenster, Zifferblätter).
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
ONLY = set(argv[2].split(',')) if len(argv) > 2 else None
os.makedirs(OUT, exist_ok=True)


# ---------- Materialien ----------

def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


MATS = {}


def mat(name, hexcol, rough=0.85, metal=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    rgb = [srgb_to_linear(int(hexcol[i:i + 2], 16) / 255) for i in (1, 3, 5)]
    m.diffuse_color = (*rgb, 1.0)
    bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m.node_tree else None
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
        bsdf.inputs['Roughness'].default_value = rough
        bsdf.inputs['Metallic'].default_value = metal
    MATS[name] = m
    return m


STONE = lambda: mat('stein', '#dccfb5')
STONE_DARK = lambda: mat('stein_dunkel', '#b8ab90')
SLATE = lambda: mat('schiefer', '#5f7386')
BRICK = lambda: mat('backstein', '#b5603f')
BRICK_DARK = lambda: mat('backstein_dunkel', '#8e4631')
TRIM = lambda: mat('sims', '#efe8d8')
GLASS = lambda: mat('glow_fenster', '#3a4450', rough=0.3)
CLOCK = lambda: mat('glow_uhr', '#f3eedf', rough=0.5)
COPPER = lambda: mat('kupfer', '#6fa38e')
GOLD = lambda: mat('gold', '#d9b44a', rough=0.4, metal=0.6)
DARK = lambda: mat('dunkel', '#2c2a28')
WOOD = lambda: mat('holz', '#7a4e2c')
WHITE = lambda: mat('weiss', '#f2efe6')
RED = lambda: mat('rot', '#b8322b')
CRANE = lambda: mat('kran', '#e0a82e', rough=0.6)
STEEL = lambda: mat('stahl', '#55595e', rough=0.5, metal=0.4)
HULL = lambda: mat('rumpf', '#24384f')


# ---------- Bausteine ----------

class Model:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []

    def mi(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def poly(self, pts, m):
        vs = [self.bm.verts.new(p) for p in pts]
        f = self.bm.faces.new(vs)
        f.material_index = self.mi(m)
        return f

    def prism(self, outline, z0, z1, m, top=None, bottom=False):
        """Senkrechter Körper über einem Grundriss (Punktliste gegen den Uhrzeigersinn)."""
        n = len(outline)
        for i in range(n):
            (x0, y0), (x1, y1) = outline[i], outline[(i + 1) % n]
            self.poly([(x0, y0, z0), (x1, y1, z0), (x1, y1, z1), (x0, y0, z1)], m)
        self.poly([(x, y, z1) for x, y in outline], top or m)
        if bottom:
            self.poly([(x, y, z0) for x, y in reversed(outline)], m)

    def box(self, x0, x1, y0, y1, z0, z1, m, top=None):
        self.prism([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, m, top)

    def gable(self, x0, x1, y0, y1, z, h, roof, wall, along='x', over=0.6, thick=0.35):
        """Satteldach mit Überstand; First entlang `along`. Giebeldreiecke in `wall`."""
        if along == 'x':
            ym = (y0 + y1) / 2
            slope = h / ((y1 - y0) / 2)
            ze = z - over * slope
            for s in (-1, 1):
                ye = (y0 - over) if s < 0 else (y1 + over)
                a, b = (x0 - over, ye, ze), (x1 + over, ye, ze)
                c, d = (x1 + over, ym, z + h), (x0 - over, ym, z + h)
                self.poly([a, b, c, d], roof)
                self.poly([(a[0], a[1], a[2] - thick), (b[0], b[1], b[2] - thick), (c[0], c[1], c[2] - thick), (d[0], d[1], d[2] - thick)], roof)
                self.poly([(a[0], a[1], a[2] - thick), (b[0], b[1], b[2] - thick), b, a], roof)
            for x in (x0, x1):
                self.poly([(x, y0, z), (x, y1, z), (x, ym, z + h)], wall)
        else:
            xm = (x0 + x1) / 2
            slope = h / ((x1 - x0) / 2)
            ze = z - over * slope
            for s in (-1, 1):
                xe = (x0 - over) if s < 0 else (x1 + over)
                a, b = (xe, y0 - over, ze), (xe, y1 + over, ze)
                c, d = (xm, y1 + over, z + h), (xm, y0 - over, z + h)
                self.poly([a, b, c, d], roof)
                self.poly([(a[0], a[1], a[2] - thick), (b[0], b[1], b[2] - thick), (c[0], c[1], c[2] - thick), (d[0], d[1], d[2] - thick)], roof)
                self.poly([(a[0], a[1], a[2] - thick), (b[0], b[1], b[2] - thick), b, a], roof)
            for y in (y0, y1):
                self.poly([(x0, y, z), (x1, y, z), (xm, y, z + h)], wall)

    def cyl(self, cx, cy, r, z0, z1, m, n=10, top=None, rot=0.0):
        pts = [(cx + r * math.cos(rot + 2 * math.pi * i / n), cy + r * math.sin(rot + 2 * math.pi * i / n)) for i in range(n)]
        self.prism(pts, z0, z1, m, top)

    def cone(self, cx, cy, r, z0, h, m, n=8, rot=None):
        rot = math.pi / n if rot is None else rot
        pts = [(cx + r * math.cos(rot + 2 * math.pi * i / n), cy + r * math.sin(rot + 2 * math.pi * i / n)) for i in range(n)]
        for i in range(n):
            (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % n]
            self.poly([(x0, y0, z0), (x1, y1, z0), (cx, cy, z0 + h)], m)

    def beam(self, p0, p1, w, m, h=None):
        """Vierkantstab von p0 nach p1 (Breite w, Höhe h)."""
        h = h or w
        p0, p1 = Vector(p0), Vector(p1)
        d = (p1 - p0).normalized()
        up = Vector((0, 0, 1)) if abs(d.z) < 0.95 else Vector((1, 0, 0))
        s = d.cross(up).normalized() * (w / 2)
        u = s.cross(d).normalized() * (h / 2)
        c = [p0 - s - u, p0 + s - u, p0 + s + u, p0 - s + u]
        e = [p1 - s - u, p1 + s - u, p1 + s + u, p1 - s + u]
        for i in range(4):
            self.poly([c[i], c[(i + 1) % 4], e[(i + 1) % 4], e[i]], m)
        self.poly(c[::-1], m)
        self.poly(e, m)

    def panel_x(self, x, y0, y1, z0, z1, m, out=1, arch=0.0):
        """Fläche in der Ebene x = const (z. B. Fenster), leicht vor die Wand gesetzt."""
        x += 0.08 * out
        pts = [(x, y0, z0), (x, y1, z0), (x, y1, z1)]
        if arch:
            pts.append((x, (y0 + y1) / 2, z1 + arch))
        pts.append((x, y0, z1))
        self.poly(pts, m)

    def panel_y(self, y, x0, x1, z0, z1, m, out=1, arch=0.0):
        y += 0.08 * out
        pts = [(x0, y, z0), (x1, y, z0), (x1, y, z1)]
        if arch:
            pts.append(((x0 + x1) / 2, y, z1 + arch))
        pts.append((x0, y, z1))
        self.poly(pts, m)

    def disc_x(self, x, cy, cz, r, m, out=1, n=10):
        x += 0.1 * out
        self.poly([(x, cy + r * math.cos(2 * math.pi * i / n), cz + r * math.sin(2 * math.pi * i / n)) for i in range(n)], m)

    def disc_y(self, y, cx, cz, r, m, out=1, n=10):
        y += 0.1 * out
        self.poly([(cx + r * math.cos(2 * math.pi * i / n), y, cz + r * math.sin(2 * math.pi * i / n)) for i in range(n)], m)

    def finish(self):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        for p in me.polygons:
            p.use_smooth = False
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


# ---------- Dom (Marktplatz) ----------

def dom():
    M = Model('dom')
    # Langhaus: Ost-West, 42 lang, 11 breit; Ursprung = Mitte des Langhauses
    M.box(-21.5, -20.8, -6.0, 6.0, 0, 1.2, STONE_DARK())
    M.box(-21, 21, -5.5, 5.5, 0, 19, STONE())
    M.gable(-21, 21, -5.5, 5.5, 19, 9, SLATE(), STONE(), along='x', over=0.5)
    # Querhaus: Nord-Süd
    M.box(-1, 9, -13.5, 13.5, 0, 19, STONE())
    M.gable(-1, 9, -13.5, 13.5, 19, 7, SLATE(), STONE(), along='y', over=0.5)
    # Chor im Osten: halbes Achteck mit Kegeldach
    M.cyl(21, 0, 5.5, 0, 16, STONE(), n=8, rot=math.pi / 8)
    M.cone(21, 0, 6.0, 16, 8, SLATE(), n=8, rot=math.pi / 8)
    # Strebepfeiler und Spitzbogenfenster an den Langseiten
    for side in (-1, 1):
        y = 5.5 * side
        for x in (-19, -13, -7, 11, 17):
            M.box(x - 0.6, x + 0.6, y, y + 1.4 * side, 0, 15, STONE_DARK())
            M.box(x - 0.6, x + 0.6, y, y + 0.7 * side, 15, 17, STONE_DARK())
        for x in (-16, -10, -4, 14, 19.5):
            M.panel_y(y, x - 1.0, x + 1.0, 6, 14, GLASS(), out=side, arch=1.6)
        # Rosenfenster an den Querhausgiebeln
        M.disc_y(13.5 * side, 4, 14, 3.0, GLASS(), out=side, n=12)
        M.panel_y(13.5 * side, 2.5, 5.5, 0, 6, DARK(), out=side, arch=1.5)
    # Chorfenster
    for a in (-1, 0, 1):
        ang = a * math.pi / 4
        cx, cy = 21 + 5.1 * math.cos(ang), 5.1 * math.sin(ang)
        M.beam((cx, cy, 6), (cx, cy, 13), 1.4, GLASS(), h=0.3)
    # Westturm
    tx0, tx1, ty = -27.5, -18.5, 4.5
    M.box(tx0 - 0.5, tx1 + 0.5, -ty - 0.5, ty + 0.5, 0, 1.5, STONE_DARK())
    M.box(tx0, tx1, -ty, ty, 0, 38, STONE())
    M.box(tx0 - 0.3, tx1 + 0.3, -ty - 0.3, ty + 0.3, 30, 31, TRIM())
    M.box(tx0 - 0.3, tx1 + 0.3, -ty - 0.3, ty + 0.3, 38, 39, TRIM())
    M.box(tx0 + 0.6, tx1 - 0.6, -ty + 0.6, ty - 0.6, 39, 46, STONE())
    tcx = (tx0 + tx1) / 2
    # Portal, Zifferblätter, Schallöffnungen
    M.panel_x(tx0, -1.6, 1.6, 0, 5, WOOD(), out=-1, arch=1.8)
    for out in (-1, 1):
        M.disc_x(tx0 if out < 0 else tx1, 0, 34, 2.2, CLOCK(), out=out, n=14)
        M.disc_y(ty * out, tcx, 34, 2.2, CLOCK(), out=out, n=14)
        M.panel_x((tx0 + 0.6) if out < 0 else (tx1 - 0.6), -1.4, 1.4, 40.5, 44, DARK(), out=out, arch=1.0)
        M.panel_y((ty - 0.6) * out, tcx - 1.4, tcx + 1.4, 40.5, 44, DARK(), out=out, arch=1.0)
        M.panel_x(tx0 if out < 0 else tx1, -1, 1, 18, 25, GLASS(), out=out, arch=1.2)
    # Turmhelm mit Ecktürmchen und goldener Kugel
    M.cone(tcx, 0, 4.4, 46, 24, SLATE(), n=8)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = tcx + sx * 3.6, sy * 3.6
            M.box(cx - 0.6, cx + 0.6, cy - 0.6, cy + 0.6, 46, 48, STONE())
            M.cone(cx, cy, 0.9, 48, 4, SLATE(), n=4, rot=math.pi / 4)
    M.cyl(tcx, 0, 0.7, 69.5, 71, GOLD(), n=8)
    M.beam((tcx, 0, 70), (tcx, 0, 75), 0.25, GOLD())
    M.beam((tcx, -1.2, 73.5), (tcx, 1.2, 73.5), 0.25, GOLD())
    # Dachreiter über der Vierung
    M.cyl(4, 0, 1.2, 27, 30, STONE(), n=8)
    M.cone(4, 0, 1.5, 30, 6, SLATE(), n=8)
    return M.finish()


# ---------- Rathaus (Ostseite des Marktplatzes, Giebel nach Westen) ----------

def rathaus():
    M = Model('rathaus')
    X0, X1, Y0, Y1 = -10, 10, -11, 11
    H = 15
    M.box(X0 - 0.3, X1 + 0.3, Y0 - 0.3, Y1 + 0.3, 0, 1.0, STONE_DARK())
    M.box(X0, X1, Y0, Y1, 0, H, BRICK())
    M.gable(X0, X1, Y0, Y1, H, 10, SLATE(), BRICK(), along='x', over=0.4)
    # Gesimse aus hellem Stein
    for z in (5.0, H - 0.2):
        M.box(X0 - 0.3, X1 + 0.3, Y0 - 0.3, Y1 + 0.3, z, z + 0.6, TRIM())
    # Treppengiebel zum Platz hin
    steps = 5
    for k in range(steps):
        w = 11.5 - k * 2.2
        M.box(X0 - 0.8, X0 + 0.1, -w, w, H + k * 2.1, H + (k + 1) * 2.1, BRICK_DARK())
        M.box(X0 - 0.9, X0 + 0.2, -w - 0.1, -w + 0.9, H + (k + 1) * 2.1, H + (k + 1) * 2.1 + 0.4, TRIM())
        M.box(X0 - 0.9, X0 + 0.2, w - 0.9, w + 0.1, H + (k + 1) * 2.1, H + (k + 1) * 2.1 + 0.4, TRIM())
    M.box(X0 - 0.9, X0 + 0.2, -1.2, 1.2, H + steps * 2.1, H + steps * 2.1 + 1.6, BRICK_DARK())
    # Laubengang im Erdgeschoss (dunkle Bögen) und Fenster
    for y in (-8, -4, 0, 4, 8):
        M.panel_x(X0 - 0.8, y - 1.4, y + 1.4, 0, 3.4, DARK(), out=-1, arch=1.2)
        for z0 in (6.6, 10.6):
            M.panel_x(X0 - 0.8, y - 0.8, y + 0.8, z0, z0 + 2.6, GLASS(), out=-1, arch=0.6)
    for k in range(4):
        M.panel_x(X0 - 0.8, -0.6, 0.6, H + 0.8 + k * 2.1, H + 1.9 + k * 2.1, GLASS(), out=-1)
    for side in (-1, 1):
        for x in (-7, -3.5, 0, 3.5, 7):
            M.panel_y(11 * side, x - 0.8, x + 0.8, 1.5, 3.8, GLASS(), out=side, arch=0.6)
            for z0 in (6.6, 10.6):
                M.panel_y(11 * side, x - 0.8, x + 0.8, z0, z0 + 2.6, GLASS(), out=side, arch=0.6)
    # Uhrturm als Dachreiter auf dem First
    cx = 2.5
    M.box(cx - 2.6, cx + 2.6, -2.6, 2.6, H + 6, H + 19, BRICK())
    M.box(cx - 2.9, cx + 2.9, -2.9, 2.9, H + 19, H + 19.6, TRIM())
    for out in (-1, 1):
        M.disc_x(cx + 2.6 * out, 0, H + 15.5, 1.8, CLOCK(), out=out, n=14)
        M.disc_y(2.6 * out, cx, H + 15.5, 1.8, CLOCK(), out=out, n=14)
        M.panel_x(cx + 2.6 * out, -0.7, 0.7, H + 10, H + 12.5, DARK(), out=out, arch=0.6)
        M.panel_y(2.6 * out, cx - 0.7, cx + 0.7, H + 10, H + 12.5, DARK(), out=out, arch=0.6)
    M.cone(cx, 0, 3.3, H + 19.6, 4.5, COPPER(), n=8)
    M.cyl(cx, 0, 1.1, H + 23, H + 25.5, COPPER(), n=8)
    M.cone(cx, 0, 1.3, H + 25.5, 3.5, COPPER(), n=8)
    M.cyl(cx, 0, 0.45, H + 28.6, H + 29.4, GOLD(), n=8)
    # Freitreppe vor dem Eingang
    for k in range(3):
        M.box(X0 - 3.0 + k * 0.8, X0 - 0.8, -2.5, 2.5, 0, 0.35 * (k + 1), STONE_DARK())
    M.panel_x(X0 - 0.8, -1.2, 1.2, 1.05, 4.2, WOOD(), out=-1, arch=1.1)
    return M.finish()


# ---------- Hafen ----------

def kran():
    M = Model('kran')
    # Portal über dem Kai
    for sx in (-1, 1):
        for sy in (-1, 1):
            M.box(sx * 4 - 0.45, sx * 4 + 0.45, sy * 4 - 0.45, sy * 4 + 0.45, 0, 10, CRANE())
            M.box(sx * 4 - 0.8, sx * 4 + 0.8, sy * 4 - 0.8, sy * 4 + 0.8, 0, 0.6, STEEL())
        M.beam((sx * 4, -4, 1.5), (sx * 4, 4, 9), 0.3, CRANE())
        M.beam((sx * 4, 4, 1.5), (sx * 4, -4, 9), 0.3, CRANE())
    M.box(-4.6, 4.6, -4.6, 4.6, 10, 11, CRANE())
    M.cyl(0, 0, 3, 11, 11.8, STEEL(), n=12)
    # Maschinenhaus mit Gegengewicht und Führerhaus
    M.box(-4, 2, -2.5, 2.5, 11.8, 16.5, CRANE(), top=DARK())
    M.box(-6.5, -4, -2, 2, 12.5, 15.5, STEEL())
    M.box(2, 4.2, 0.6, 2.6, 12.5, 15.8, CRANE())
    M.panel_x(4.2, 0.8, 2.4, 13.8, 15.4, GLASS(), out=1)
    # Bock und Ausleger (zwei Gurte mit Querstreben)
    M.beam((-1, -1.2, 16.5), (-0.5, 0, 25), 0.5, CRANE())
    M.beam((-1, 1.2, 16.5), (-0.5, 0, 25), 0.5, CRANE())
    tip = Vector((30, 0, 21))
    for sy in (-0.9, 0.9):
        M.beam((2, sy, 15.5), (tip.x, sy * 0.3, tip.z), 0.45, CRANE())
    for k in range(1, 9):
        t = k / 9
        x = 2 + (tip.x - 2) * t
        z = 15.5 + (tip.z - 15.5) * t
        w = 0.9 + (0.3 - 0.9) * t
        M.beam((x, -w, z), (x, w, z), 0.2, CRANE())
    # Seile: vom Bock zur Spitze, von der Spitze zum Haken
    M.beam((-0.5, 0, 25), (tip.x, 0, tip.z + 0.2), 0.12, DARK())
    M.beam((tip.x, 0, tip.z), (tip.x, 0, 7.5), 0.12, DARK())
    M.box(tip.x - 0.6, tip.x + 0.6, -0.5, 0.5, 6.4, 7.6, STEEL())
    return M.finish()


def speicher():
    M = Model('speicher')
    X0, X1, Y0, Y1 = -8, 8, -13, 13
    H = 24
    M.box(X0 - 0.3, X1 + 0.3, Y0 - 0.3, Y1 + 0.3, 0, 1.5, STONE_DARK())
    M.box(X0, X1, Y0, Y1, 0, H, BRICK())
    M.gable(X0, X1, Y0, Y1, H, 8, SLATE(), BRICK(), along='y', over=0.4)
    for z in (H - 0.3,):
        M.box(X0 - 0.25, X1 + 0.25, Y0 - 0.25, Y1 + 0.25, z, z + 0.5, BRICK_DARK())
    floors = [2.5, 7, 11.5, 16, 20.5]
    # Ladeluken übereinander an den Giebeln, Windenbalken ganz oben
    for side in (-1, 1):
        y = 13 * side
        for z in floors:
            M.panel_y(y, -1.3, 1.3, z, z + 3.0, WOOD(), out=side)
            for x in (-5, 5):
                M.panel_y(y, x - 0.7, x + 0.7, z + 0.6, z + 2.4, GLASS(), out=side, arch=0.5)
        M.panel_y(y, -0.6, 0.6, H + 2, H + 4.2, GLASS(), out=side, arch=0.4)
        M.box(-0.4, 0.4, y, y + 3.0 * side, H + 4.6, H + 5.4, WOOD())
        M.beam((0, y + 2.7 * side, H + 4.6), (0, y + 2.7 * side, floors[2] + 1), 0.1, DARK())
        M.box(-0.35, 0.35, y + 2.35 * side, y + 3.05 * side, floors[2] + 0.3, floors[2] + 1.0, STEEL())
    for side in (-1, 1):
        x = 8 * side
        for z in floors:
            for y in (-10, -6, -2, 2, 6, 10):
                M.panel_x(x, y - 0.6, y + 0.6, z + 0.6, z + 2.4, GLASS(), out=side, arch=0.5)
    return M.finish()


def boat_outline(L, B, bow):
    return [(-L / 2, -B / 2), (L / 2 - bow, -B / 2), (L / 2, 0), (L / 2 - bow, B / 2), (-L / 2, B / 2)]


def dampfer():
    M = Model('dampfer')
    out = boat_outline(40, 9, 9)
    M.prism(out, -2, 3.4, HULL())
    M.prism([(x * 1.01, y * 1.01) for x, y in out], 3.4, 4.0, WHITE())
    # Aufbauten
    M.box(-12, 6, -3.6, 3.6, 4, 7.2, WHITE())
    M.box(-8, 3, -3.0, 3.0, 7.2, 9.8, WHITE())
    M.box(0, 4, -2.6, 2.6, 9.8, 12.2, WHITE(), top=DARK())
    for side in (-1, 1):
        for x in range(-11, 6, 2):
            M.panel_y(3.6 * side, x, x + 1.1, 5.2, 6.4, GLASS(), out=side)
        for x in range(-7, 3, 2):
            M.panel_y(3.0 * side, x, x + 1.1, 8.1, 9.2, GLASS(), out=side)
        M.panel_y(2.6 * side, 0.5, 3.5, 10.6, 11.6, GLASS(), out=side)
        # Rettungsboote
        for x in (-6.5, -1.5):
            M.prism([(x - 1.8, 3.2 * side - 0.6), (x + 1.8, 3.2 * side - 0.6), (x + 1.8, 3.2 * side + 0.6), (x - 1.8, 3.2 * side + 0.6)], 10.2, 11.0, WHITE())
    M.panel_x(4, -2.2, 2.2, 10.6, 11.6, GLASS(), out=1)
    # Schornstein
    M.cyl(-4, 0, 1.7, 9.8, 15.6, RED(), n=12)
    M.cyl(-4, 0, 1.75, 15.6, 17.2, DARK(), n=12)
    # Masten mit Rahen
    M.cyl(13, 0, 0.25, 4, 20, WOOD(), n=6)
    M.beam((13, -2.5, 16.5), (13, 2.5, 16.5), 0.2, WOOD())
    M.cyl(-15, 0, 0.22, 4, 15.5, WOOD(), n=6)
    M.beam((13, 0, 20), (19.5, 0, 4.2), 0.06, DARK())
    M.beam((13, 0, 20), (-15, 0, 15.5), 0.06, DARK())
    M.beam((-15, 0, 15.5), (-19.8, 0, 4.2), 0.06, DARK())
    return M.finish()


def kutter(name, hull):
    M = Model(name)
    out = boat_outline(14, 4.8, 3.5)
    M.prism(out, -1, 1.8, hull)
    M.prism([(x * 1.02, y * 1.02) for x, y in out], 1.8, 2.2, WHITE())
    M.box(-3.5, -0.5, -1.5, 1.5, 2.2, 5.0, WHITE())
    M.gable(-3.5, -0.5, -1.5, 1.5, 5.0, 0.8, RED(), WHITE(), along='x', over=0.3, thick=0.15)
    for side in (-1, 1):
        M.panel_y(1.5 * side, -3.0, -1.0, 3.6, 4.6, GLASS(), out=side)
    M.panel_x(-0.5, -1.1, 1.1, 3.6, 4.6, GLASS(), out=1)
    M.cyl(2.5, 0, 0.18, 2.2, 11, WOOD(), n=6)
    M.beam((2.5, 0, 4.5), (6.6, 0, 6.5), 0.16, WOOD())
    M.beam((2.5, 0, 11), (6.8, 0, 2.2), 0.05, DARK())
    M.beam((2.5, 0, 11), (-6.8, 0, 2.2), 0.05, DARK())
    M.beam((6.6, 0, 6.5), (6.6, 0, 3.0), 0.05, DARK())
    # Fischkisten an Deck
    M.box(-6.2, -4.6, -1.2, 1.2, 2.2, 2.9, WOOD())
    return M.finish()


BUILDERS = {
    'dom': dom,
    'rathaus': rathaus,
    'kran': kran,
    'speicher': speicher,
    'dampfer': dampfer,
    'kutter_blau': lambda: kutter('kutter_blau', mat('rumpf_blau', '#2f6a9a')),
    'kutter_rot': lambda: kutter('kutter_rot', mat('rumpf_rot', '#a8352c')),
}


# ---------- Ausgabe ----------

def clear_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)


def export(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    path = os.path.join(OUT, ob.name + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
        export_normals=True,
        export_texcoords=False,
    )
    print('gespeichert:', path, os.path.getsize(path), 'Bytes')


def preview(ob):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.cycles.device = 'CPU'
    sc.render.resolution_x = 720
    sc.render.resolution_y = 540
    sc.render.film_transparent = False
    world = sc.world or bpy.data.worlds.new('welt')
    sc.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    bg = next((n for n in world.node_tree.nodes if n.type == 'BACKGROUND'), None) if world.node_tree else None
    if bg:
        bg.inputs[0].default_value = (0.75, 0.72, 0.66, 1)
        bg.inputs[1].default_value = 0.8
    # Bodenplatte
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.data.materials.append(mat('boden', '#d9d2bf'))
    # Sonne
    sun_data = bpy.data.lights.new('sonne', 'SUN')
    sun_data.energy = 3.5
    sun = bpy.data.objects.new('sonne', sun_data)
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(35))
    sc.collection.objects.link(sun)
    # Kamera schräg von Südwesten auf den Mittelpunkt
    bb = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    lo = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
    hi = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
    mid = (lo + hi) / 2
    size = (hi - lo).length
    cam_data = bpy.data.cameras.new('kamera')
    cam_data.lens = 40
    cam = bpy.data.objects.new('kamera', cam_data)
    cam.location = mid + Vector((-0.55, -0.85, 0.55)).normalized() * size * 1.35
    sc.collection.objects.link(cam)
    target = bpy.data.objects.new('ziel', None)
    target.location = mid
    sc.collection.objects.link(target)
    con = cam.constraints.new('TRACK_TO')
    con.target = target
    con.track_axis = 'TRACK_NEGATIVE_Z'
    con.up_axis = 'UP_Y'
    sc.camera = cam
    sc.render.filepath = os.path.join(PREVIEW, ob.name + '.png')
    bpy.ops.render.render(write_still=True)
    for o in (ground, sun, cam, target):
        bpy.data.objects.remove(o, do_unlink=True)


if __name__ == '__main__':
    for name, build in BUILDERS.items():
        if ONLY and name not in ONLY:
            continue
        clear_scene()
        ob = build()
        export(ob)
        if PREVIEW:
            os.makedirs(PREVIEW, exist_ok=True)
            preview(ob)
