"""
Straßenbahn der Modellstadt: Zweirichtungswagen (Führerstand an beiden Enden, Türen auf beiden
Seiten) mit getrennten Drehgestellen und Radsätzen, damit das Spiel sie einzeln bewegen kann:
die Drehgestelle schwenken in Kurven mit dem Gleis ein, die Räder drehen sich mit der Strecke.

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/tram.py -- public/models [vorschau-ordner]

Achsen (Blender): X = Fahrtrichtung, Z nach oben, Y quer (wird im Spiel zu -Z; der Wagen ist
quer symmetrisch). Karteneinheiten; Schienenoberkante bei z = 0.
Objekte:
- tram_lack: Wagenkasten in Weiß (das Spiel färbt ihn in der Tram-Farbe)
- tram_rest: Zierband, Dachaufbauten, Stromabnehmer, Puffer, Schürzen (Eckfarben)
- tram_glas: Fenster, Türen, Scheinwerfer (leuchten nachts)
- tram_streifen: Dachstreifen in Weiß (Spielerfarbe bei Mitfahrten)
- tram_drehgestell: ein Drehgestell, Ursprung = Drehpunkt (das Spiel setzt es bei x = ±DG_ABSTAND)
- tram_rad: ein Radsatz (zwei Räder + Achse), Ursprung = Achsmitte (Achse entlang Y)
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hauskit as H  # noqa: E402
from hauskit import Part  # noqa: E402

import bpy  # noqa: E402

TINT = '#ffffff'
CREAM = '#efe6cf'
ROOF = '#b9b6ae'
ROOF_DARK = '#8d8a84'
DARK = '#2c2b2a'
STEEL = '#4a4e52'
WHEEL = '#3b3836'
GLASS = '#5a6878'
DOOR = '#46505a'
LAMP = '#fff4d0'
SIGN = '#f7c948'

# Maße (müssen zu src/ui/tram3d.ts passen)
HALF = 12.4        # halbe Länge über alles
BODY = 10.4        # bis hier gerader Kasten, danach Kopf
FLOOR = 1.55       # Unterkante Wagenkasten
DG_ABSTAND = 7.0   # Drehgestellmitte ab Wagenmitte
ACHSE = 1.25       # Achse ab Drehgestellmitte
RAD = 0.68         # Radhalbmesser
SPUR = 1.9         # Rad ab Mitte (Gleisband ist 3,8 breit)

# Querschnitt des Kastens (y, z), umlaufend
PROFIL = [(-2.7, FLOOR), (2.7, FLOOR), (2.88, FLOOR + 0.7), (2.92, 5.7), (2.75, 6.45), (2.25, 6.85),
          (-2.25, 6.85), (-2.75, 6.45), (-2.92, 5.7), (-2.88, FLOOR + 0.7)]


def kopf_punkt(y, z):
    """Punkt der Stirnfläche: schmaler, oben zurückgeneigt (Frontscheibe)."""
    t = (z - FLOOR) / (6.85 - FLOOR)
    x = HALF - 0.75 * max(0.0, t - 0.25) / 0.75
    return (x, y * (0.82 - 0.06 * t), z - 0.08 * t)


def loft(p, a, b, col):
    n = len(a)
    for i in range(n):
        j = (i + 1) % n
        p.face([a[i], a[j], b[j], b[i]], col, 0.85 + 0.15 * (i % 2))


def kasten():
    P = Part('tram_lack')
    mitte_a = [(-BODY, y, z) for y, z in PROFIL]
    mitte_b = [(BODY, y, z) for y, z in PROFIL]
    loft(P, mitte_a, mitte_b, TINT)
    for s in (1, -1):
        rand = [(s * BODY, y, z) for y, z in PROFIL]
        stirn = [(s * x, yy, zz) for (x, yy, zz) in (kopf_punkt(y, z) for y, z in PROFIL)]
        if s > 0:
            loft(P, rand, stirn, TINT)
            P.face(stirn, TINT)
        else:
            loft(P, stirn, rand, TINT)
            P.face(stirn[::-1], TINT)
    return P.finish()


def stirn_xy(z, y_rel):
    """Lage auf der Stirnfläche bei Höhe z und relativer Breite y_rel (−1 … 1), leicht davor."""
    x, y, zz = kopf_punkt(2.9 * y_rel, z)
    return (x + 0.05, y, zz)


def glas():
    P = Part('tram_glas')
    # Seitenfenster: Reihe mit Stegen, Türen an zwei Stellen je Seite (Zweirichtungswagen: punktsymmetrisch)
    tueren = [(-6.0, -4.4), (4.4, 6.0)]
    for side in (1, -1):
        y = side * 2.95
        x = -BODY + 0.4
        while x < BODY - 0.4:
            x1 = min(x + 2.3, BODY - 0.4)
            if not any(a - 0.2 < x < b + 0.2 or a - 0.2 < x1 < b + 0.2 for a, b in tueren):
                pts = [(x + 0.12, y, 3.45), (x1 - 0.12, y, 3.45), (x1 - 0.12, y, 5.55), (x + 0.12, y, 5.55)]
                P.face(pts if side < 0 else pts[::-1], GLASS)
            x = x1
        for a, b in tueren:
            for x0, x1 in ((a, (a + b) / 2 - 0.05), ((a + b) / 2 + 0.05, b)):
                pts = [(x0, y * 1.003, FLOOR + 0.25), (x1, y * 1.003, FLOOR + 0.25), (x1, y * 1.003, 5.55), (x0, y * 1.003, 5.55)]
                P.face(pts if side < 0 else pts[::-1], DOOR)
                # Fenster in der Tür
                g = [(x0 + 0.15, y * 1.006, 3.45), (x1 - 0.15, y * 1.006, 3.45), (x1 - 0.15, y * 1.006, 5.4), (x0 + 0.15, y * 1.006, 5.4)]
                P.face(g if side < 0 else g[::-1], GLASS)
    # Frontscheiben und Scheinwerfer an beiden Enden
    for s in (1, -1):
        q = [stirn_xy(3.4, -0.78), stirn_xy(3.4, 0.78), stirn_xy(6.0, 0.72), stirn_xy(6.0, -0.72)]
        q = [(s * x, y, z) for x, y, z in q]
        P.face(q if s > 0 else q[::-1], GLASS)
        # Zielanzeige über der Scheibe
        c = stirn_xy(6.35, 0)
        P.box(s * c[0] - 0.06, s * c[0] + 0.06, -1.3, 1.3, 6.15, 6.55, SIGN, skip_back=False)
        # Scheinwerfer
        for yr in (-0.62, 0.62):
            c = stirn_xy(2.3, yr)
            P.box(s * c[0] - 0.08, s * c[0] + 0.08, c[1] - 0.28, c[1] + 0.28, 2.1, 2.5, LAMP, skip_back=False)
    return P.finish()


def rest():
    P = Part('tram_rest')
    # Zierband unter den Fenstern (cremefarben) und Fensterrahmen oben
    for side in (1, -1):
        y0, y1 = side * 2.9, side * 2.97
        P.box(-BODY, BODY, y0, y1, 3.0, 3.3, CREAM, skip_back=False)
        P.box(-BODY, BODY, y0, y1, 5.62, 5.75, CREAM, skip_back=False)
        # Schürze zwischen den Drehgestellen
        P.box(-DG_ABSTAND + 2.9, DG_ABSTAND - 2.9, side * 2.45, side * 2.6, 0.75, FLOOR, DARK, skip_back=False)
    # Kupplungsabdeckung/Puffer an den Enden
    for s in (1, -1):
        c = stirn_xy(FLOOR, 0)
        P.box(s * (c[0] - 0.3), s * (c[0] + 0.25), -2.2, 2.2, FLOOR - 0.45, FLOOR + 0.35, DARK, skip_back=False)
    # Dachaufbauten: Kühler/Umrichter an beiden Enden
    for s in (1, -1):
        P.box(s * 4.0, s * 8.4, -1.4, 1.4, 6.85, 7.45, ROOF, skip_back=False)
        for k in range(4):
            x = s * (4.5 + k * 1.0)
            P.box(x - 0.25, x + 0.25, -1.2, 1.2, 7.45, 7.55, ROOF_DARK, skip_back=False)
    # Stromabnehmer (Einholm-Bügel, angelegt) in der Mitte
    P.box(-1.4, 1.4, -1.0, 1.0, 6.85, 7.1, ROOF_DARK, skip_back=False)
    for y in (-0.7, 0.7):
        P.box(-1.2, -0.9, y - 0.12, y + 0.12, 7.1, 7.45, DARK, skip_back=False)
    P.beam((-1.0, 0, 7.4), (1.4, 0, 8.6), 0.22, 0.22, DARK)
    P.beam((1.4, 0, 8.6), (-0.4, 0, 9.3), 0.16, 0.16, DARK)
    P.beam((-0.4, -1.5, 9.35), (-0.4, 1.5, 9.35), 0.25, 0.18, STEEL)
    return P.finish()


def streifen():
    P = Part('tram_streifen')
    for side in (1, -1):
        P.box(-BODY + 0.8, -4.3, side * 1.55, side * 2.15, 6.86, 6.95, TINT, skip_back=False)
        P.box(4.3, BODY - 0.8, side * 1.55, side * 2.15, 6.86, 6.95, TINT, skip_back=False)
        P.box(-3.9, 3.9, side * 1.55, side * 2.15, 6.86, 6.95, TINT, skip_back=False)
    return P.finish()


def drehgestell():
    P = Part('tram_drehgestell')
    w = 2.35
    for side in (1, -1):
        y0, y1 = side * w, side * (w + 0.22)
        # Seitenrahmen mit Achslagern
        P.box(-2.2, 2.2, y0, y1, RAD - 0.15, RAD + 0.4, STEEL, skip_back=False)
        for x in (-ACHSE, ACHSE):
            P.box(x - 0.32, x + 0.32, y0, y1 + side * 0.1, RAD - 0.35, RAD + 0.3, DARK, skip_back=False)
        # Feder über dem Rahmen
        P.box(-0.5, 0.5, y0, y1, RAD + 0.4, FLOOR - 0.05, DARK, skip_back=False)
    # Querträger (Wiege)
    P.box(-0.55, 0.55, -w, w, RAD + 0.05, RAD + 0.55, STEEL, skip_back=False)
    return P.finish()


def radsatz():
    P = Part('tram_rad')
    n = 12
    for side in (1, -1):
        for (ya, yb) in ((side * (SPUR - 0.16), side * (SPUR + 0.16)),):
            ring_a = [(RAD * math.cos(2 * math.pi * k / n), ya, RAD * math.sin(2 * math.pi * k / n)) for k in range(n)]
            ring_b = [(x, yb, z) for x, _, z in ring_a]
            for k in range(n):
                k2 = (k + 1) % n
                # abwechselnd hell/dunkel: so sieht man, dass sich das Rad dreht
                P.face([ring_a[k], ring_a[k2], ring_b[k2], ring_b[k]], WHEEL, 0.75 + 0.35 * (k % 2))
            outer = ring_b if side > 0 else ring_a
            inner = ring_a if side > 0 else ring_b
            P.face(outer[::-1] if side > 0 else outer, WHEEL, 1.0)
            P.face(inner if side > 0 else inner[::-1], WHEEL, 0.8)
            # Speichenstreifen auf der Außenseite (macht die Drehung sichtbar)
            yy = side * (SPUR + 0.17)
            P.box(-RAD * 0.85, RAD * 0.85, yy, yy + side * 0.02, -0.08, 0.08, CREAM, skip_back=False)
    P.beam((0, -SPUR, 0), (0, SPUR, 0), 0.18, 0.18, STEEL)
    return P.finish()


BUILDERS = [kasten, glas, rest, streifen, drehgestell, radsatz]


def vorschau(objs, path):
    """Zusammengesetzte Tram schräg von vorn, Lack orange, mit Cycles."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 32
    sc.render.resolution_x = 1200
    sc.render.resolution_y = 600
    world = sc.world or bpy.data.worlds.new('welt')
    sc.world = world
    world.use_nodes = True
    bg = next((nd for nd in world.node_tree.nodes if nd.type == 'BACKGROUND'), None)
    if bg:
        bg.inputs[0].default_value = (0.8, 0.77, 0.7, 1)
        bg.inputs[1].default_value = 0.8

    def mat(name, tint=None):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = next(nd for nd in nt.nodes if nd.type == 'BSDF_PRINCIPLED')
        vc = nt.nodes.new('ShaderNodeVertexColor')
        vc.layer_name = 'Col'
        if tint:
            mix = nt.nodes.new('ShaderNodeMix')
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1.0
            nt.links.new(vc.outputs['Color'], mix.inputs[6])
            mix.inputs[7].default_value = tint
            nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
        else:
            nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])
        return m

    lack = mat('lack', (0.91, 0.38, 0.02, 1))
    normal = mat('eckfarben')
    by = {ob.name: ob for ob in objs}
    for ob in objs:
        ob.data.materials.clear()
        ob.data.materials.append(lack if ob.name in ('tram_lack', 'tram_streifen') else normal)
    # Drehgestelle und Räder an ihre Plätze (Kopien)
    dg = by['tram_drehgestell']
    rad = by['tram_rad']
    for s in (1, -1):
        d = dg.copy()
        d.location = (s * DG_ABSTAND, 0, 0)
        d.rotation_euler = (0, 0, s * 0.12)
        bpy.context.scene.collection.objects.link(d)
        for a in (1, -1):
            r = rad.copy()
            r.location = (s * DG_ABSTAND + a * ACHSE, 0, RAD)
            bpy.context.scene.collection.objects.link(r)
    dg.hide_render = True
    rad.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    sun_data = bpy.data.lights.new('sonne', 'SUN')
    sun_data.energy = 3.5
    sun = bpy.data.objects.new('sonne', sun_data)
    sun.rotation_euler = (math.radians(50), math.radians(-15), math.radians(-40))
    bpy.context.scene.collection.objects.link(sun)
    cam_data = bpy.data.cameras.new('kamera')
    cam_data.lens = 40
    cam = bpy.data.objects.new('kamera', cam_data)
    cam.location = (26, -24, 9)
    cam.rotation_euler = (math.radians(78), 0, math.radians(47))
    bpy.context.scene.collection.objects.link(cam)
    sc.camera = cam
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    H.clear_scene()
    made = []
    total = 0
    for build in BUILDERS:
        ob = build()
        t = H.tri_count(ob)
        total += t if ob.name not in ('tram_drehgestell', 'tram_rad') else t * (2 if ob.name == 'tram_drehgestell' else 4)
        print(f'{ob.name}: {t} Dreiecke')
        made.append(ob)
    print(f'ganze Tram: {total} Dreiecke')
    H.export_all(os.path.join(H.OUT, 'tram.glb'))
    if H.PREVIEW:
        os.makedirs(H.PREVIEW, exist_ok=True)
        vorschau(made, os.path.join(H.PREVIEW, 'tram.png'))
