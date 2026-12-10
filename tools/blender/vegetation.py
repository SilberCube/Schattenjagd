"""
Bäume, Büsche und Felsen der Modellstadt, in Blender gebaut und als eine Datei gespeichert.

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/vegetation.py -- public/models [vorschau-ordner]

Jede Art gibt es zweimal: „<art>_hi“ (aus der Nähe, einige hundert Dreiecke) und „<art>_lo“
(aus der Ferne, wenige Dutzend). Alles in einer Datei public/models/vegetation.glb, jede Fassung
ein eigenes Objekt mit diesem Namen.

Maßstab: 1 Einheit = Radius r, den der Stadtgenerator für den Baum würfelt (das Spiel skaliert
mit r). Ursprung = Stammfuß auf Bodenhöhe, Z nach oben. Farben stecken als Eckfarben (COLOR_0) im
Modell – kräftige Ausgangsfarben, das Spiel rechnet sie in den Tuschestil um. Hell oben, dunkel
unten und innen: so wirkt die Krone auch ohne Schatten plastisch.
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, noise

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else 'public/models')
PREVIEW = os.path.abspath(argv[1]) if len(argv) > 1 else None
os.makedirs(OUT, exist_ok=True)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(hexcol):
    return Vector([int(hexcol[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def clear_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def obj_from_bm(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new(name, me))


def evaluated_copy(ob, name):
    """Modifikatoren anwenden: neues Objekt mit dem Ergebnis, das alte fliegt raus."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me.name = name
    bpy.data.objects.remove(ob, do_unlink=True)
    return link(bpy.data.objects.new(name, me))


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# ---------- Formen ----------

def blob_cloud(name, blobs, voxel, rough, seed, target):
    """Krone aus mehreren Kugeln: verschmolzen, verbeult und auf `target` Dreiecke verkleinert."""
    bm = bmesh.new()
    for (c, r) in blobs:
        geom = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
        bmesh.ops.translate(bm, verts=[v for v in geom['verts']], vec=Vector(c))
    ob = obj_from_bm(name, bm)
    rem = ob.modifiers.new('verschmelzen', 'REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = voxel
    ob = evaluated_copy(ob, name)
    # Beulen: Rauschen entlang der Normalen – Laubbüschel statt glatter Kugel
    me = ob.data
    off = Vector((seed * 3.7, seed * 1.3, seed * 5.1))
    for v in me.vertices:
        n = noise.noise(v.co * 1.6 + off)
        n2 = noise.noise(v.co * 4.0 + off * 2)
        v.co += v.normal * (n * rough + n2 * rough * 0.35)
    dec = ob.modifiers.new('sparen', 'DECIMATE')
    dec.ratio = min(1.0, target / max(1, tri_count(ob)))
    ob = evaluated_copy(ob, name)
    return ob


def tube(bm, p0, p1, r0, r1, sides):
    """Kegelstumpf von p0 nach p1 (Ast, Stamm)."""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0).normalized()
    up = Vector((0, 0, 1)) if abs(d.z) < 0.95 else Vector((1, 0, 0))
    a = d.cross(up).normalized()
    b = d.cross(a).normalized()
    ring0, ring1 = [], []
    for i in range(sides):
        t = 2 * math.pi * i / sides
        o = a * math.cos(t) + b * math.sin(t)
        ring0.append(bm.verts.new(p0 + o * r0))
        ring1.append(bm.verts.new(p1 + o * r1))
    for i in range(sides):
        j = (i + 1) % sides
        bm.faces.new([ring0[i], ring0[j], ring1[j], ring1[i]])
    if r1 > 0.001:
        bm.faces.new(ring1)


def cone_tier(bm, z0, z1, r, sides, jag, seed):
    """Fichten-Etage: Kegel mit gezacktem, leicht hängendem Rand."""
    rnd = random.Random(seed)
    rim = []
    for i in range(sides * 2):
        t = 2 * math.pi * i / (sides * 2) + rnd.uniform(-0.06, 0.06)
        rr = r * (1.0 if i % 2 == 0 else 1.0 - jag) * rnd.uniform(0.92, 1.05)
        zz = z0 - (0.12 * r if i % 2 == 0 else 0.0)
        rim.append(bm.verts.new((rr * math.cos(t), rr * math.sin(t), zz)))
    top = bm.verts.new((0, 0, z1))
    inner = bm.verts.new((0, 0, z0 + (z1 - z0) * 0.18))
    n = len(rim)
    for i in range(n):
        bm.faces.new([rim[i], rim[(i + 1) % n], top])
        bm.faces.new([rim[(i + 1) % n], rim[i], inner])


# ---------- Färben ----------

def paint(ob, base, dark=0.7, light=1.15, spots=None, stripes=None, seed=0):
    """Eckfarben: unten/innen dunkler, oben heller, etwas Rauschen; optional Flecken (Obst)."""
    me = ob.data
    attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    zs = [v.co.z for v in me.vertices]
    z0, z1 = min(zs), max(zs)
    cx = sum(v.co.x for v in me.vertices) / len(me.vertices)
    cy = sum(v.co.y for v in me.vertices) / len(me.vertices)
    rnd = random.Random(seed)
    base = rgb(base)
    for poly in me.polygons:
        c = poly.center
        h = (c.z - z0) / max(1e-6, z1 - z0)
        up = poly.normal.z * 0.5 + 0.5
        side = Vector((c.x - cx, c.y - cy, 0)).length
        k = dark + (light - dark) * (0.55 * h + 0.45 * up)
        k *= 1 + noise.noise(c * 2.3 + Vector((seed, 0, 0))) * 0.08
        col = base * k
        if spots and rnd.random() < spots[1] and poly.normal.z > -0.2:
            col = rgb(spots[0]) * (0.9 + 0.2 * rnd.random())
        if stripes and int((c.z + rnd.random() * 0.05) * stripes[1]) % 4 == 0:
            col = rgb(stripes[0])
        lin = [srgb_to_linear(max(0.0, min(1.0, x))) for x in col]
        for li in poly.loop_indices:
            attr.data[li].color = (*lin, 1.0)
        poly.use_smooth = False
    me.color_attributes.active_color = attr


def fruits(crown, spots, seed):
    """Kleine Früchte außen auf der Krone (Achtflächner)."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    polys = [p for p in crown.data.polygons if p.normal.z > -0.3]
    for p in rnd.sample(polys, min(len(polys), 8)):
        c = p.center + p.normal * 0.06
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.09, matrix=__import__('mathutils').Matrix.Translation(c))
    ob = obj_from_bm(crown.name + '_obst', bm)
    paint(ob, spots[0], dark=0.85, light=1.1, seed=seed)
    return ob


def join(name, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def bark(name, segs, sides, color, seed, stripes=None):
    bm = bmesh.new()
    for (p0, p1, r0, r1) in segs:
        tube(bm, p0, p1, r0, r1, sides)
    ob = obj_from_bm(name + '_stamm', bm)
    paint(ob, color, dark=0.6, light=1.0, stripes=stripes, seed=seed)
    return ob


# ---------- Arten ----------
# Jede Funktion baut (hi, lo). Höhe ca. 3,5 r bei Laubbäumen, 4,2 r bei Nadelbäumen.

LEAF = '#4f9a36'
LEAF_LIGHT = '#6fb446'
LEAF_DEEP = '#3b7f2c'
CONIFER = '#2f6a36'
TRUNK = '#6b4a2e'


def leafy(name, seed, color, shape, trunk_h, branches, spots=None):
    rnd = random.Random(seed)
    cx, cz, rx, rz = shape
    out = []
    for lod, (n, voxel, target, sides) in (('hi', (12, 0.15, 240, 6)), ('lo', (5, 0.32, 48, 4))):
        blobs = []
        for i in range(n):
            a = rnd.uniform(0, 2 * math.pi)
            d = rnd.uniform(0.35, 0.95) if i else 0
            blobs.append(((math.cos(a) * d * rx + cx, math.sin(a) * d * rx, cz + rnd.uniform(-0.45, 0.45) * rz),
                          rnd.uniform(0.55, 0.8) * (rx + rz) / 2))
        crown = blob_cloud(f'{name}_{lod}_krone', blobs, voxel, 0.15 if lod == 'hi' else 0.05, seed, target)
        paint(crown, color, seed=seed)
        if spots and lod == 'hi':
            crown = join(crown.name, [crown, fruits(crown, spots, seed)])
        segs = [((0, 0, -0.2), (0, 0, trunk_h), 0.2, 0.13)]
        if lod == 'hi':
            for b in range(branches):
                a = 2 * math.pi * b / branches + rnd.uniform(-0.4, 0.4)
                z = trunk_h * rnd.uniform(0.75, 0.95)
                segs.append(((0, 0, z), (math.cos(a) * rx * 0.55, math.sin(a) * rx * 0.55, z + rz * 0.6), 0.09, 0.04))
        stem = bark(f'{name}_{lod}', segs, sides, TRUNK, seed)
        out.append(join(f'{name}_{lod}', [crown, stem]))
    return out


def birke(name, seed):
    rnd = random.Random(seed)
    out = []
    for lod, (n, voxel, target, sides) in (('hi', (8, 0.14, 190, 6)), ('lo', (3, 0.3, 40, 4))):
        blobs = []
        for i in range(n):
            z = 2.0 + i / max(1, n - 1) * 1.6
            a = rnd.uniform(0, 2 * math.pi)
            blobs.append(((math.cos(a) * 0.25, math.sin(a) * 0.25, z), rnd.uniform(0.45, 0.62) * (1.1 - abs(z - 2.7) * 0.35)))
        crown = blob_cloud(f'{name}_{lod}_krone', blobs, voxel, 0.09 if lod == 'hi' else 0.04, seed, target)
        paint(crown, LEAF_LIGHT, light=1.2, seed=seed)
        stem = bark(f'{name}_{lod}', [((0, 0, -0.2), (0.05, 0, 3.3), 0.13, 0.06)], sides, '#ece6d8', seed,
                    stripes=('#3a3530', 9) if lod == 'hi' else None)
        out.append(join(f'{name}_{lod}', [crown, stem]))
    return out


def fichte(name, seed, tiers=6):
    out = []
    for lod in ('hi', 'lo'):
        bm = bmesh.new()
        if lod == 'hi':
            for i in range(tiers):
                f = i / tiers
                z0 = 0.55 + f * 3.1
                z1 = z0 + 1.35 - f * 0.45
                cone_tier(bm, z0, z1, 1.15 * (1 - f * 0.78), 8, 0.32, seed + i)
        else:
            cone_tier(bm, 0.55, 4.3, 1.1, 5, 0.15, seed)
        crown = obj_from_bm(f'{name}_{lod}_krone', bm)
        paint(crown, CONIFER, dark=0.62, light=1.18, seed=seed)
        stem = bark(f'{name}_{lod}', [((0, 0, -0.2), (0, 0, 1.2), 0.17, 0.12)], 6 if lod == 'hi' else 4, TRUNK, seed)
        out.append(join(f'{name}_{lod}', [crown, stem]))
    return out


def kiefer(name, seed, lean=0.0):
    """Kiefer: langer, rötlicher Stamm, flache Schirmkrone; `lean` = vom Wind geneigt."""
    rnd = random.Random(seed)
    out = []
    top = Vector((lean * 1.3, 0, 2.55))
    for lod, (voxel, target, sides) in (('hi', (0.15, 210, 6)), ('lo', (0.3, 40, 4))):
        blobs = []
        for i in range(9 if lod == 'hi' else 4):
            a = rnd.uniform(0, 2 * math.pi)
            d = rnd.uniform(0.25, 1.15)
            lvl = (i % 3) * 0.32
            blobs.append(((top.x + math.cos(a) * d * (1 - lvl * 0.6) + lean * 0.5, math.sin(a) * d * 0.85, top.z + 0.1 + lvl + rnd.uniform(-0.08, 0.1)), rnd.uniform(0.5, 0.72)))
        crown = blob_cloud(f'{name}_{lod}_krone', blobs, voxel, 0.08, seed, target)
        # flach drücken
        for v in crown.data.vertices:
            v.co.z = top.z + 0.35 + (v.co.z - top.z - 0.35) * 0.62
        paint(crown, '#356b3a', dark=0.62, light=1.15, seed=seed)
        pts = [Vector((0, 0, -0.2))] + [Vector((lean * 1.3 * (t ** 2), 0, 2.55 * t)) for t in (0.35, 0.65, 1.0)]
        segs = [(pts[i], pts[i + 1], 0.18 - i * 0.03, 0.15 - i * 0.03) for i in range(3)]
        stem = bark(f'{name}_{lod}', segs, sides, '#7a5438', seed)
        out.append(join(f'{name}_{lod}', [crown, stem]))
    return out


def busch(name, seed):
    rnd = random.Random(seed)
    out = []
    for lod, (n, voxel, target) in (('hi', (6, 0.12, 110)), ('lo', (3, 0.25, 30))):
        blobs = [((rnd.uniform(-0.5, 0.5), rnd.uniform(-0.5, 0.5), rnd.uniform(0.35, 0.6)), rnd.uniform(0.4, 0.6)) for _ in range(n)]
        ob = blob_cloud(f'{name}_{lod}', blobs, voxel, 0.08, seed, target)
        for v in ob.data.vertices:
            v.co.z = max(v.co.z, -0.05)
        paint(ob, LEAF_DEEP, dark=0.62, seed=seed)
        out.append(ob)
    return out


def fels(name, seed, moss):
    out = []
    for lod, (sub, target) in (('hi', (3, 110)), ('lo', (1, 20))):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
        off = Vector((seed * 2.1, seed * 0.7, seed * 1.9))
        for v in bm.verts:
            n = noise.noise(v.co * 1.2 + off) * 0.35 + noise.noise(v.co * 3.1 + off) * 0.12
            v.co *= 1 + n
            v.co.z = v.co.z * 0.62 + 0.25
            v.co.x *= 1.15
        ob = obj_from_bm(f'{name}_{lod}', bm)
        dec = ob.modifiers.new('sparen', 'DECIMATE')
        dec.ratio = min(1.0, target / max(1, tri_count(ob)))
        ob = evaluated_copy(ob, f'{name}_{lod}')
        paint(ob, '#b3aa95', dark=0.62, light=1.08, spots=(('#7a9a4a', moss) if moss and lod == 'hi' else None), seed=seed)
        out.append(ob)
    return out


BUILDERS = {
    'eiche': lambda: leafy('eiche', 11, LEAF, (0, 2.35, 1.25, 0.95), 1.7, 4),
    'linde': lambda: leafy('linde', 23, LEAF_DEEP, (0, 2.5, 1.0, 1.25), 1.6, 3),
    'ahorn': lambda: leafy('ahorn', 37, '#5aa23a', (0, 2.3, 1.15, 1.0), 1.5, 4),
    'obstbaum': lambda: leafy('obstbaum', 41, LEAF_LIGHT, (0, 1.8, 1.05, 0.75), 1.15, 3, spots=('#c8402c', 0.06)),
    'birke': lambda: birke('birke', 53),
    'fichte': lambda: fichte('fichte', 61),
    'tanne': lambda: fichte('tanne', 67, tiers=7),
    'kiefer': lambda: kiefer('kiefer', 71),
    'windkiefer': lambda: kiefer('windkiefer', 79, lean=0.9),
    'busch': lambda: busch('busch', 83),
    'busch2': lambda: busch('busch2', 89),
    'fels_a': lambda: fels('fels_a', 97, 0.0),
    'fels_b': lambda: fels('fels_b', 101, 0.12),
    'fels_c': lambda: fels('fels_c', 107, 0.04),
}


def export_all(path):
    bpy.ops.object.select_all(action='SELECT')
    kw = dict(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials='NONE',
        export_normals=True,
        export_texcoords=False,
    )
    for extra in ({'export_vertex_color': 'ACTIVE'}, {'export_colors': True}, {}):
        try:
            bpy.ops.export_scene.gltf(**kw, **extra)
            break
        except TypeError:
            continue
    print('gespeichert:', path, os.path.getsize(path), 'Bytes')


def preview(objs, path):
    """Alle Hi-Fassungen nebeneinander, mit Cycles gerendert."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 32
    sc.cycles.device = 'CPU'
    sc.render.resolution_x = 1400
    sc.render.resolution_y = 560
    world = sc.world or bpy.data.worlds.new('welt')
    sc.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    bg = next((n for n in world.node_tree.nodes if n.type == 'BACKGROUND'), None) if world.node_tree else None
    if bg:
        bg.inputs[0].default_value = (0.78, 0.75, 0.68, 1)
        bg.inputs[1].default_value = 0.7
    # Material, das die Eckfarben zeigt
    m = bpy.data.materials.new('eckfarben')
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = 'Col'
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    shown = []
    x = 0.0
    for ob in objs:
        if not ob.name.endswith('_hi'):
            continue
        dup = ob.copy()
        dup.data = ob.data.copy()
        dup.data.materials.clear()
        dup.data.materials.append(m)
        dup.location = (x, 0, 0)
        link(dup)
        shown.append(dup)
        x += 3.4
    bpy.ops.mesh.primitive_plane_add(size=200, location=(x / 2, 0, 0))
    ground = bpy.context.active_object
    gm = bpy.data.materials.new('boden')
    gm.diffuse_color = (0.6, 0.55, 0.45, 1)
    ground.data.materials.append(gm)
    sun_data = bpy.data.lights.new('sonne', 'SUN')
    sun_data.energy = 3.5
    sun = link(bpy.data.objects.new('sonne', sun_data))
    sun.rotation_euler = (math.radians(45), math.radians(15), math.radians(30))
    cam_data = bpy.data.cameras.new('kamera')
    cam_data.lens = 50
    cam = link(bpy.data.objects.new('kamera', cam_data))
    mid = Vector((x / 2 - 1.7, 0, 1.8))
    cam.location = mid + Vector((0, -1, 0.3)).normalized() * x * 1.2
    target = link(bpy.data.objects.new('ziel', None))
    target.location = mid
    con = cam.constraints.new('TRACK_TO')
    con.target = target
    con.track_axis = 'TRACK_NEGATIVE_Z'
    con.up_axis = 'UP_Y'
    sc.camera = cam
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in shown + [ground, sun, cam, target]:
        bpy.data.objects.remove(o, do_unlink=True)


clear_scene()
made = []
for name, build in BUILDERS.items():
    parts = build()
    for p in parts:
        print(f'{p.name}: {tri_count(p)} Dreiecke')
    made += parts
# Hilfsreste (falls ein Join etwas übrig ließ) nicht mit exportieren
keep = {p.name for p in made}
for ob in list(bpy.data.objects):
    if ob.name not in keep:
        bpy.data.objects.remove(ob, do_unlink=True)
export_all(os.path.join(OUT, 'vegetation.glb'))
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    preview(made, os.path.join(PREVIEW, 'vegetation.png'))
