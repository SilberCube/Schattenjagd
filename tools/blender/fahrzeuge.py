"""
Fähre und Seilbahn-Gondel der Modellstadt (die Tram steht in tram.py).

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/fahrzeuge.py -- public/models [vorschau-ordner]

Achsen (Blender): X = Fahrtrichtung, Z nach oben, Y quer (wird im Spiel zu -Z; beide Fahrzeuge
sind quer symmetrisch). Karteneinheiten.
- Fähre: Wasserlinie bei z = 0, Bug bei +X.
  faehre_rumpf (Weiß → Fährfarbe), faehre_rest (Eckfarben), faehre_glas (leuchtet nachts),
  faehre_streifen (Weiß → Spielerfarbe, sonst Fährfarbe)
- Gondel: Ursprung = Höhe der Tragseile (die Gondel hängt darunter).
  gondel_kabine (Weiß → Seilbahnfarbe), gondel_rest, gondel_glas, gondel_streifen (Dach)
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hauskit as H  # noqa: E402
from hauskit import Part  # noqa: E402

import bpy  # noqa: E402

TINT = '#ffffff'
WHITE = '#f1ede4'
DECK = '#a47a52'
DARK = '#2c2b2a'
STEEL = '#55595d'
RED = '#a8382c'
BUOY = '#e8692c'
GLASS = '#5a6878'
LAMP = '#fff4d0'


def loft(p, a, b, col, k0=0.85):
    n = len(a)
    for i in range(n - 1):
        p.face([a[i], a[i + 1], b[i + 1], b[i]], col, k0 + 0.15 * (i % 2))


# ---------- Fähre ----------

# Spanten: (x, halbe Breite oben, Unterkante, Oberkante/Deck)
SPANTEN = [(-13.0, 4.3, -1.0, 4.2), (-11.0, 4.6, -1.6, 4.0), (4.0, 4.6, -1.6, 4.0), (9.0, 3.9, -1.4, 4.15),
           (12.5, 2.4, -0.8, 4.45), (14.6, 0.5, 0.6, 4.8), (15.2, 0.08, 2.0, 4.9)]
KNICK = 0.7  # Knicklinie über der Wasserlinie


def spant(x, w, zb, zt):
    """Querschnitt als Linienzug von Backbord-Deck über den Kiel nach Steuerbord-Deck."""
    zk = min(KNICK, zt - 0.5) if zb < KNICK else zb + 0.3
    return [(x, -w, zt), (x, -w * 0.97, zk), (x, -w * 0.72, min(zb + 0.4, zk - 0.05)), (x, 0, zb),
            (x, w * 0.72, min(zb + 0.4, zk - 0.05)), (x, w * 0.97, zk), (x, w, zt)]


def rumpf_breite(w, zb, z):
    """Halbe Rumpfbreite in Höhe z (unterhalb der Knicklinie)."""
    lo = zb + 0.4
    t = max(0.0, min(1.0, (KNICK - z) / max(0.1, KNICK - lo)))
    return w * (0.97 - 0.25 * t)


def faehre_rumpf():
    P = Part('faehre_rumpf')
    secs = [spant(*s) for s in SPANTEN]
    for a, b in zip(secs, secs[1:]):
        loft(P, a, b, TINT)
    # Heckspiegel
    P.face(secs[0][::-1], TINT, 0.8)
    return P.finish()


def deck_umriss(inset=0.0):
    left = [(x, -(w - inset), zt) for x, w, _, zt in SPANTEN]
    right = [(x, w - inset, zt) for x, w, _, zt in SPANTEN]
    return left, right


def faehre_rest():
    P = Part('faehre_rest')
    # Deck (Holz) als Streifen zwischen den Spanten
    left, right = deck_umriss()
    for i in range(len(left) - 1):
        P.face([left[i], left[i + 1], right[i + 1], right[i]], DECK, 1.0)
    # Wasserpass: dunkelrotes Band über der Wasserlinie
    for side in (1, -1):
        for (xa, wa, za, _), (xb, wb, zb, _) in zip(SPANTEN[:-2], SPANTEN[1:-1]):
            pts = [(xa, side * (rumpf_breite(wa, za, -0.1) + 0.04), -0.1), (xb, side * (rumpf_breite(wb, zb, -0.1) + 0.04), -0.1),
                   (xb, side * (wb * 0.97 + 0.04), KNICK), (xa, side * (wa * 0.97 + 0.04), KNICK)]
            P.face(pts if side < 0 else pts[::-1], RED)
    # Reling: Pfosten und Handlauf entlang der Bordwand
    for side in (1, -1):
        rail = [(x, side * (w - 0.15), zt + 1.2) for x, w, _, zt in SPANTEN]
        for a, b in zip(rail, rail[1:]):
            P.beam(a, b, 0.12, 0.12, WHITE)
        for (xa, wa, _, za), (xb, wb, _, zb) in zip(SPANTEN, SPANTEN[1:]):
            n = max(1, int(abs(xb - xa) / 3.2))
            for k in range(n):
                t = k / n
                x = xa + (xb - xa) * t
                w = wa + (wb - wa) * t - 0.15
                z = za + (zb - za) * t
                P.box(x - 0.06, x + 0.06, side * w - 0.06, side * w + 0.06, z, z + 1.2, WHITE, skip_back=False)
    # Aufbau: Fahrgastraum, Sonnendeck, Steuerhaus
    P.box(-9.0, 3.0, -3.4, 3.4, 4.0, 7.6, WHITE, skip_back=False)
    P.box(-9.6, 3.6, -3.8, 3.8, 7.6, 7.9, WHITE, skip_back=False)
    P.box(-0.8, 2.6, -2.2, 2.2, 7.9, 10.2, WHITE, skip_back=False)
    P.box(-1.0, 2.8, -2.4, 2.4, 10.2, 10.45, DARK, skip_back=False)
    # Mast mit Topplicht
    P.box(0.6, 0.8, -0.1, 0.1, 10.45, 12.6, DARK, skip_back=False)
    # Schornstein
    n = 10
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        for z0, z1, col in ((7.9, 10.0, WHITE), (10.6, 11.3, DARK)):
            pa = (-6 + 0.85 * math.cos(a0), 0.85 * math.sin(a0))
            pb = (-6 + 0.85 * math.cos(a1), 0.85 * math.sin(a1))
            P.face([(pa[0], pa[1], z0), (pb[0], pb[1], z0), (pb[0], pb[1], z1), (pa[0], pa[1], z1)], col, 0.8 + 0.2 * (k % 2))
    P.face([(-6 + 0.85 * math.cos(2 * math.pi * k / n), 0.85 * math.sin(2 * math.pi * k / n), 11.3) for k in range(n)], DARK)
    # Rettungsringe an der Aufbauwand, Poller an Bug und Heck
    for side in (1, -1):
        for x in (-7.5, 0.5):
            P.box(x - 0.45, x + 0.45, side * 3.4, side * 3.5, 4.9, 5.8, BUOY, skip_back=False)
        for x in (-11.5, 11.0):
            w = 3.6 if x > 0 else 3.9
            P.box(x - 0.3, x + 0.3, side * (w - 0.7), side * (w - 0.1), 4.05, 4.6, DARK, skip_back=False)
    # Rettungsboot auf dem Sonnendeck
    P.box(-8.8, -4.0, 1.2, 3.0, 7.9, 8.6, BUOY, skip_back=False)
    return P.finish()


def faehre_glas():
    P = Part('faehre_glas')
    for side in (1, -1):
        y = side * 3.42
        x = -8.6
        while x < 2.6:
            pts = [(x, y, 5.6), (x + 1.4, y, 5.6), (x + 1.4, y, 6.9), (x, y, 6.9)]
            P.face(pts if side < 0 else pts[::-1], GLASS)
            x += 1.75
        y = side * 2.22
        pts = [(-0.5, y, 8.8), (2.3, y, 8.8), (2.3, y, 9.8), (-0.5, y, 9.8)]
        P.face(pts if side < 0 else pts[::-1], GLASS)
    # Stirnfenster Fahrgastraum und Steuerhaus
    for x, w, z0, z1 in ((3.02, 3.0, 5.6, 6.9), (2.62, 1.9, 8.8, 9.8)):
        P.face([(x, -w, z0), (x, w, z0), (x, w, z1), (x, -w, z1)], GLASS)
    P.box(0.55, 0.85, -0.15, 0.15, 12.6, 12.9, LAMP, skip_back=False)
    return P.finish()


def faehre_streifen():
    P = Part('faehre_streifen')
    n = 10
    for k in range(n):
        a0, a1 = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
        pa = (-6 + 0.86 * math.cos(a0), 0.86 * math.sin(a0))
        pb = (-6 + 0.86 * math.cos(a1), 0.86 * math.sin(a1))
        P.face([(pa[0], pa[1], 10.0), (pb[0], pb[1], 10.0), (pb[0], pb[1], 10.6), (pa[0], pa[1], 10.6)], TINT, 0.85 + 0.15 * (k % 2))
    # Band unter dem Sonnendeck
    for side in (1, -1):
        P.box(-9.6, 3.6, side * 3.8, side * 3.86, 7.6, 7.9, TINT, skip_back=False)
    return P.finish()


# ---------- Gondel ----------

def achteck(hx, hy, c, z):
    """Achteckiger Grundriss (Rechteck mit abgeschrägten Ecken)."""
    return [(hx - c, -hy, z), (hx, -hy + c, z), (hx, hy - c, z), (hx - c, hy, z),
            (-hx + c, hy, z), (-hx, hy - c, z), (-hx, -hy + c, z), (-hx + c, -hy, z)]


ZB, ZW0, ZW1, ZT = -12.6, -11.2, -7.2, -6.3


def gondel_kabine():
    P = Part('gondel_kabine')
    rings = [achteck(3.5, 2.7, 0.9, ZB), achteck(4.0, 3.2, 1.0, ZB + 0.8), achteck(4.0, 3.2, 1.0, ZT), achteck(3.5, 2.8, 0.9, ZT + 0.35)]
    for a, b in zip(rings, rings[1:]):
        loft(P, a + [a[0]], b + [b[0]], TINT)
    P.face(rings[0][::-1], TINT, 0.7)
    return P.finish()


def gondel_streifen():
    P = Part('gondel_streifen')
    top = achteck(3.5, 2.8, 0.9, ZT + 0.35)
    cap = achteck(2.0, 1.4, 0.5, ZT + 0.75)
    loft(P, top + [top[0]], cap + [cap[0]], TINT)
    P.face(cap, TINT, 1.08)
    return P.finish()


def gondel_glas():
    P = Part('gondel_glas')
    ring = achteck(4.03, 3.23, 1.0, 0)
    for i in range(8):
        a, b = ring[i], ring[(i + 1) % 8]
        # Fenster etwas kleiner als die Seite (Stege bleiben stehen)
        ax, ay = a[0] + (b[0] - a[0]) * 0.08, a[1] + (b[1] - a[1]) * 0.08
        bx, by = a[0] + (b[0] - a[0]) * 0.92, a[1] + (b[1] - a[1]) * 0.92
        P.face([(ax, ay, ZW0), (bx, by, ZW0), (bx, by, ZW1), (ax, ay, ZW1)], GLASS)
    return P.finish()


def gondel_rest():
    P = Part('gondel_rest')
    # Laufwerk mit vier Rollen auf den beiden Tragseilen (y = ±1,1)
    P.box(-2.6, 2.6, -1.5, 1.5, -1.2, -0.3, STEEL, skip_back=False)
    n = 8
    for x in (-1.7, 1.7):
        for y in (-1.1, 1.1):
            ring = [(x + 0.42 * math.cos(2 * math.pi * k / n), y, -0.05 + 0.42 * math.sin(2 * math.pi * k / n)) for k in range(n)]
            for k in range(n):
                a, b = ring[k], ring[(k + 1) % n]
                P.face([(a[0], y - 0.15, a[2]), (b[0], y - 0.15, b[2]), (b[0], y + 0.15, b[2]), (a[0], y + 0.15, a[2])], DARK, 0.8 + 0.2 * (k % 2))
            P.face([(p[0], y - 0.15, p[2]) for p in ring], DARK)
            P.face([(p[0], y + 0.15, p[2]) for p in ring][::-1], DARK)
    # Gehänge: Stange nach unten, dann seitlich gebogen bis aufs Dach
    P.beam((0, 0, -1.2), (0, 0, -3.6), 0.35, 0.35, STEEL)
    P.beam((0, 0, -3.6), (0, 0, ZT + 0.75), 0.3, 0.3, STEEL)
    P.beam((-1.4, 0, ZT + 0.8), (1.4, 0, ZT + 0.8), 0.25, 0.6, STEEL)
    # Bodenwanne dunkel, Türfuge auf beiden Seiten
    for side in (1, -1):
        P.box(-1.2, -1.1, side * 3.2, side * 3.25, ZB + 0.9, ZT - 0.1, DARK, skip_back=False)
        P.box(1.1, 1.2, side * 3.2, side * 3.25, ZB + 0.9, ZT - 0.1, DARK, skip_back=False)
    return P.finish()


# ---------- Metro ----------
# Fährt unter der Stadt und wird im Spiel durchscheinend über allem gezeichnet (ohne Tiefentest):
# deshalb ein streng konvexer Kasten – von außen sieht man nur die zugewandten Flächen.
# Ursprung = Gleishöhe; metro_kasten (Weiß → Metrofarbe), metro_glas, metro_streifen.

M_HALF, M_BODY = 15.0, 12.6
M_PROFIL = [(-2.6, 0.6), (2.6, 0.6), (3.0, 1.4), (3.0, 4.6), (2.6, 5.6), (1.6, 6.1),
            (-1.6, 6.1), (-2.6, 5.6), (-3.0, 4.6), (-3.0, 1.4)]


def m_kopf(y, z):
    t = (z - 0.6) / 5.5
    return (M_HALF - 1.1 * max(0.0, t - 0.3) / 0.7, y * (0.8 - 0.1 * t), z - 0.2 * t)


def metro_kasten():
    P = Part('metro_kasten')
    a = [(-M_BODY, y, z) for y, z in M_PROFIL]
    b = [(M_BODY, y, z) for y, z in M_PROFIL]
    loft(P, a + [a[0]], b + [b[0]], TINT)
    for s in (1, -1):
        rand = [(s * M_BODY, y, z) for y, z in M_PROFIL]
        stirn = [(s * x, yy, zz) for (x, yy, zz) in (m_kopf(y, z) for y, z in M_PROFIL)]
        if s > 0:
            loft(P, rand + [rand[0]], stirn + [stirn[0]], TINT)
            P.face(stirn, TINT)
        else:
            loft(P, stirn + [stirn[0]], rand + [rand[0]], TINT)
            P.face(stirn[::-1], TINT)
    return P.finish()


def metro_glas():
    P = Part('metro_glas')
    tueren = [-8.5, -2.5, 3.5, 9.5]
    for side in (1, -1):
        y = side * 3.03
        # Fensterband zwischen den Türen, Türen mit hellem Rahmen
        edges = [-M_BODY + 0.5] + [d for t in tueren for d in (t - 0.9, t + 0.9)] + [M_BODY - 0.5]
        for x0, x1 in zip(edges[0::2], edges[1::2]):
            pts = [(x0, y, 3.0), (x1, y, 3.0), (x1, y, 4.5), (x0, y, 4.5)]
            P.face(pts if side < 0 else pts[::-1], GLASS)
        for t in tueren:
            pts = [(t - 0.8, y, 1.0), (t + 0.8, y, 1.0), (t + 0.8, y, 4.9), (t - 0.8, y, 4.9)]
            P.face(pts if side < 0 else pts[::-1], '#c9c2d6')
            g = [(t - 0.65, y * 1.002, 3.0), (t + 0.65, y * 1.002, 3.0), (t + 0.65, y * 1.002, 4.6), (t - 0.65, y * 1.002, 4.6)]
            P.face(g if side < 0 else g[::-1], GLASS)
    for s in (1, -1):
        q = []
        for yr, z in ((-0.75, 3.0), (0.75, 3.0), (0.7, 5.0), (-0.7, 5.0)):
            x, yy, zz = m_kopf(3.0 * yr, z)
            q.append((s * (x + 0.04), yy, zz))
        P.face(q if s > 0 else q[::-1], GLASS)
        for yr in (-0.6, 0.6):
            x, yy, zz = m_kopf(3.0 * yr, 1.7)
            pts = [(s * (x + 0.04), yy - 0.3, 1.5), (s * (x + 0.04), yy + 0.3, 1.5), (s * (x + 0.04), yy + 0.3, 1.9), (s * (x + 0.04), yy - 0.3, 1.9)]
            P.face(pts if s > 0 else pts[::-1], LAMP)
    return P.finish()


def metro_streifen():
    P = Part('metro_streifen')
    # Dachband (Spielerfarbe bzw. hell)
    pts = [(-9.0, -1.0, 6.12), (9.0, -1.0, 6.12), (9.0, 1.0, 6.12), (-9.0, 1.0, 6.12)]
    P.face(pts, TINT, 1.08)
    return P.finish()


BUILDERS = [faehre_rumpf, faehre_rest, faehre_glas, faehre_streifen, gondel_kabine, gondel_streifen, gondel_glas, gondel_rest,
            metro_kasten, metro_glas, metro_streifen]


def vorschau(objs, path):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 32
    sc.render.resolution_x = 1200
    sc.render.resolution_y = 600
    world = sc.world or bpy.data.worlds.new('welt')
    sc.world = world
    bg = next((nd for nd in world.node_tree.nodes if nd.type == 'BACKGROUND'), None) if world.node_tree else None
    if bg:
        bg.inputs[0].default_value = (0.8, 0.77, 0.7, 1)
        bg.inputs[1].default_value = 0.8

    def mat(name, tint=None):
        m = bpy.data.materials.new(name)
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

    teal = mat('faehre', (0.0, 0.24, 0.3, 1))
    pink = mat('gondel', (0.75, 0.04, 0.16, 1))
    normal = mat('eckfarben')
    for ob in objs:
        ob.data.materials.clear()
        if ob.name in ('faehre_rumpf', 'faehre_streifen'):
            ob.data.materials.append(teal)
        elif ob.name in ('gondel_kabine', 'gondel_streifen'):
            ob.data.materials.append(pink)
        else:
            ob.data.materials.append(normal)
        if ob.name.startswith('gondel'):
            ob.location = (0, 16, 14)
        if ob.name.startswith('metro'):
            ob.location = (0, -16, 0)
    sun_data = bpy.data.lights.new('sonne', 'SUN')
    sun_data.energy = 3.5
    sun = bpy.data.objects.new('sonne', sun_data)
    sun.rotation_euler = (math.radians(50), math.radians(-15), math.radians(-40))
    bpy.context.scene.collection.objects.link(sun)
    cam_data = bpy.data.cameras.new('kamera')
    cam_data.lens = 35
    cam = bpy.data.objects.new('kamera', cam_data)
    cam.location = (32, -30, 16)
    cam.rotation_euler = (math.radians(75), 0, math.radians(48))
    bpy.context.scene.collection.objects.link(cam)
    sc.camera = cam
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    H.clear_scene()
    made = []
    for build in BUILDERS:
        ob = build()
        print(f'{ob.name}: {H.tri_count(ob)} Dreiecke')
        made.append(ob)
    H.export_all(os.path.join(H.OUT, 'fahrzeuge.glb'))
    if H.PREVIEW:
        os.makedirs(H.PREVIEW, exist_ok=True)
        vorschau(made, os.path.join(H.PREVIEW, 'fahrzeuge.png'))
