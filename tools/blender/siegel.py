"""Wachssiegel für die Rundenanzeige: echtes 3D-Wachs (unregelmäßiger Rand, erhabener Ring,
eingedrückte Mitte, zwei Sterne), von oben gerendert, Hintergrund durchsichtig.
„RUNDE“ im Bogen und die Rundenzahl sind echtes Relief im Wachs (Bookman Old Style Bold).

  blender -b -P tools/blender/siegel.py -- public/ui/siegel   (rendert 1.png … 22.png mit eingeprägter Zahl)
"""
import math
import random
import sys

import bpy
import bmesh

out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'siegel'
MAX = 22
FONT = 'C:/Windows/Fonts/BOOKOSB.TTF'
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# --- Form -----------------------------------------------------------------
PH = [random.uniform(0, 6.283) for _ in range(8)]


def edge(a):
    """Randradius je Winkel: Wachs läuft unregelmäßig aus."""
    return (1.0 + 0.045 * math.sin(3 * a + PH[0]) + 0.03 * math.sin(5 * a + PH[1])
            + 0.02 * math.sin(9 * a + PH[2]) + 0.012 * math.sin(17 * a + PH[3]))


def gauss(x):
    return math.exp(-x * x)


def star(x, y, cx, cy, s):
    """Vierzackiger Stern als Höhenfeld (1 in der Mitte, 0 außen)."""
    dx, dy = (x - cx) / s, (y - cy) / s
    r = math.hypot(dx, dy)
    if r > 1:
        return 0.0
    a = math.atan2(dy, dx)
    lim = 0.28 + 0.72 * abs(math.cos(2 * a)) ** 6
    return max(0.0, 1 - r / lim) if r < lim else 0.0


def height(t, a, x, y, rr):
    h = 0.20 * (1 - (max(0.0, t - 0.86) / 0.14) ** 2) if t > 0.86 else 0.20  # gewölbter Rand
    h += 0.014 * math.sin(7 * a + PH[4]) * max(0.0, t - 0.82) / 0.18  # Wellen nur im Wachsrand
    # Prägung: Mitte etwas eingedrückt, erhabener Ring, feiner Innenring
    if rr < 0.78:
        h -= 0.04 * (1 - gauss((rr - 0.78) / 0.03))
    h += 0.034 * gauss((rr - 0.78) / 0.02)
    h += 0.014 * gauss((rr - 0.58) / 0.011)
    # Sterne links und rechts zwischen den Ringen
    for sx in (-0.6, 0.6):
        h += 0.04 * star(x, y, sx, -0.36, 0.1)
    return h


NR, NA = 220, 512
bm = bmesh.new()
rows = []
for i in range(NR + 1):
    t = i / NR
    row = []
    for j in range(NA):
        a = 2 * math.pi * j / NA
        r = t * edge(a)
        x, y = r * math.cos(a), r * math.sin(a)
        row.append(bm.verts.new((x, y, height(t, a, x, y, r))))
        if i == 0:
            break
    rows.append(row)
for i in range(1, NR + 1):
    for j in range(NA):
        k = (j + 1) % NA
        if i == 1:
            bm.faces.new((rows[0][0], rows[1][j], rows[1][k]))
        else:
            bm.faces.new((rows[i - 1][j], rows[i][j], rows[i][k], rows[i - 1][k]))
# Rand nach unten schließen
low = [bm.verts.new((v.co.x, v.co.y, -0.02)) for v in rows[-1]]
for j in range(NA):
    k = (j + 1) % NA
    bm.faces.new((rows[-1][j], low[j], low[k], rows[-1][k]))
me = bpy.data.meshes.new('siegel')
bm.to_mesh(me)
bm.free()
for p in me.polygons:
    p.use_smooth = True
obj = bpy.data.objects.new('siegel', me)
scene.collection.objects.link(obj)

# --- Material: kupferbraunes Siegelwachs ------------------------------------
mat = bpy.data.materials.new('wachs')
mat.use_nodes = True
nt = mat.node_tree
bsdf = nt.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (0.2, 0.065, 0.022, 1)
bsdf.inputs['Roughness'].default_value = 0.34
bsdf.inputs['Subsurface Weight'].default_value = 0.12
bsdf.inputs['Subsurface Radius'].default_value = (0.5, 0.15, 0.08)
bsdf.inputs['Coat Weight'].default_value = 0.25
bsdf.inputs['Coat Roughness'].default_value = 0.2
noise = nt.nodes.new('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 38
noise.inputs['Detail'].default_value = 6
bump = nt.nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.12
bump.inputs['Distance'].default_value = 0.01
nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
# Farbspiel: tiefere Stellen etwas dunkler
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].color = (0.15, 0.045, 0.015, 1)
ramp.color_ramp.elements[1].color = (0.25, 0.085, 0.03, 1)
noise2 = nt.nodes.new('ShaderNodeTexNoise')
noise2.inputs['Scale'].default_value = 4
nt.links.new(noise2.outputs['Fac'], ramp.inputs['Fac'])
nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
obj.data.materials.append(mat)

# --- Licht und Kamera --------------------------------------------------------
sun = bpy.data.lights.new('sonne', 'SUN')
sun.energy = 2.6
sun.angle = math.radians(6)
so = bpy.data.objects.new('sonne', sun)
so.rotation_euler = (math.radians(58), 0, math.radians(-135))  # Licht von oben links
scene.collection.objects.link(so)
fill = bpy.data.lights.new('fuell', 'AREA')
fill.energy = 35
fill.size = 3
fo = bpy.data.objects.new('fuell', fill)
fo.location = (1.5, -1.5, 2.5)
fo.rotation_euler = (math.radians(35), 0, math.radians(45))
scene.collection.objects.link(fo)
world = bpy.data.worlds.new('w')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.5, 0.45, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.35
scene.world = world

cam = bpy.data.cameras.new('cam')
cam.type = 'ORTHO'
cam.ortho_scale = 2.3
co = bpy.data.objects.new('cam', cam)
co.location = (0, 0, 5)
scene.collection.objects.link(co)
scene.camera = co

scene.render.engine = 'CYCLES'
scene.cycles.samples = 64
scene.cycles.use_denoising = True
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 288
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
font = bpy.data.fonts.load(FONT)
# erhabene Schrift: abgeriebenes, helleres Wachs (wie bei echten Siegeln)
mat_hi = mat.copy()
mat_hi.node_tree.nodes['Color Ramp'].color_ramp.elements[0].color = (0.62, 0.3, 0.13, 1)
mat_hi.node_tree.nodes['Color Ramp'].color_ramp.elements[1].color = (0.72, 0.38, 0.17, 1)


def relief(body, size, z, curve=None):
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body = body
    cu.font = font
    cu.size = size
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER' if curve is None else 'BOTTOM'
    cu.extrude = 0.028
    cu.bevel_depth = 0.007
    cu.bevel_resolution = 3
    cu.space_character = 1.12
    if curve is not None:
        cu.follow_curve = curve
    ob = bpy.data.objects.new('t', cu)
    ob.location.z = z
    scene.collection.objects.link(ob)
    ob.data.materials.append(mat_hi)
    return ob


# RUNDE: Buchstaben einzeln auf dem Bogen oben, jeweils zur Mitte ausgerichtet
WORD, R, STEP = 'RUNDE', 0.66, math.radians(21)
for i, ch in enumerate(WORD):
    a = math.pi / 2 + STEP * ((len(WORD) - 1) / 2 - i)
    ob = relief(ch, 0.21, 0.172)
    ob.location.x, ob.location.y = R * math.cos(a), R * math.sin(a)
    ob.rotation_euler.z = a - math.pi / 2
num = relief('1', 0.9, 0.172)
num.location.y = -0.04

import os
os.makedirs(out, exist_ok=True)
for n in range(1, MAX + 1):
    num.data.body = str(n)
    num.data.size = 0.9 if n < 10 else 0.74
    scene.render.filepath = os.path.join(out, f'{n}.png')
    bpy.ops.render.render(write_still=True)
    print('fertig', n)
