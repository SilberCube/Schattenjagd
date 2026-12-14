"""
Werft (Nebelhafen): Schiffsrumpf im Bau auf Pallungen, Gerüste an beiden Seiten, gelber Portalkran
mit hängender Rumpfsektion, Stahlplattenstapel und Profilträger auf einer Betonplatte.

Aufruf (aus dem Projektordner):
  blender -b --factory-startup --python tools/blender/werft.py -- public/models [vorschau-ordner]

Achsen: Modell-X = Osten (Bug), Modell-Y = Norden, Z oben. Ursprung = Mitte der Platte (52 × 20).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import wahrzeichen as W  # noqa: E402
from wahrzeichen import Model, mat  # noqa: E402

CONCRETE = lambda: mat('beton', '#b9b5ac')
CONCRETE_DARK = lambda: mat('beton_dunkel', '#8f8b83')
RAIL = lambda: mat('stahl', '#5d6670', rough=0.5, metal=0.4)
ANTIFOUL = lambda: mat('rumpf_rot', '#c2301f')
HULL = lambda: mat('rumpf_grau', '#3f5566')
PRIMER = lambda: mat('grundierung', '#b0663e')
DECK = lambda: mat('deck', '#6d7175')
DARK = lambda: mat('laderaum', '#25282b')
WOOD = lambda: mat('pallung_holz', '#7a5a3a')
SCAFF = lambda: mat('geruest', '#9aa0a5', rough=0.5, metal=0.3)
BOARD = lambda: mat('geruest_bohle', '#b58b52')
YELLOW = lambda: mat('kran_gelb', '#f2b512', rough=0.6)
CAB = lambda: mat('glow_kabine', '#cfe3ea', rough=0.3)
RUST = lambda: mat('stahl_rost', '#8a5a3c')
WHITE = lambda: mat('streifen_weiss', '#ece9e2')

HALF_W = 26.0
HALF_D = 10.0


def hull(M):
    """Rumpf längs X, Bug bei +X: Querschnitte (Breitenfaktor, Bodenhöhe) entlang X, Spant-Profil
    als Halbpunkte (y, z) – unten rot, darüber grau, oben ein weißer Streifen."""
    z0 = 1.4
    prof = [(2.6, 0.0), (4.1, 0.9), (4.5, 3.0), (4.5, 5.6), (4.5, 6.1), (4.5, 7.0)]
    cols = [ANTIFOUL, ANTIFOUL, HULL, WHITE, HULL]
    secs = [(-19.0, 0.9, 0.6), (-17.0, 0.97, 0.15), (-14.0, 1.0, 0.0), (11.0, 1.0, 0.0), (15.0, 0.88, 0.3),
            (18.0, 0.6, 1.2), (20.0, 0.32, 2.2), (21.3, 0.06, 3.4)]

    def pt(sec, i, side):
        x, f, lift = sec
        y, z = prof[i]
        zz = z0 + lift + z * (1 - lift / 7.0) if i < len(prof) - 1 else z0 + z
        return (x, side * y * f, zz)

    for a, b in zip(secs, secs[1:]):
        for i in range(len(prof) - 1):
            for side in (-1, 1):
                M.poly([pt(a, i, side), pt(b, i, side), pt(b, i + 1, side), pt(a, i + 1, side)], cols[i]())
        # Boden zwischen den Seiten
        M.poly([pt(a, 0, -1), pt(a, 0, 1), pt(b, 0, 1), pt(b, 0, -1)], ANTIFOUL())
    # Heckspiegel
    s = secs[0]
    M.poly([pt(s, i, -1) for i in range(len(prof))] + [pt(s, i, 1) for i in reversed(range(len(prof)))], HULL())
    # Deck: hinten geschlossen, vorn offener Laderaum (dunkel) mit Süll
    zd = z0 + 7.0
    M.box(-19.0, 15.0, -4.45, 4.45, zd - 0.1, zd, DECK())
    M.box(-6.0, 9.0, -3.0, 3.0, zd, zd + 0.02, DARK())
    for y in (-3.1, 2.9):
        M.box(-6.2, 9.2, y, y + 0.2, zd, zd + 0.7, HULL())
    for x in (-6.2, 9.0):
        M.box(x, x + 0.2, -3.1, 3.1, zd, zd + 0.7, HULL())
    # Vorschiff: Deck bis zur Spitze
    bow = [(15.0, -3.95), (18.0, -2.7), (20.0, -1.44), (21.3, -0.27), (21.3, 0.27), (20.0, 1.44), (18.0, 2.7), (15.0, 3.95)]
    M.prism(bow, zd - 0.1, zd, DECK())
    # Aufbau hinten im Rohbau: grundierte Wände, oben nur Spanten
    M.box(-18.0, -11.0, -3.6, 3.6, zd, zd + 2.8, PRIMER())
    for x in (-18.0, -15.6, -13.3, -11.0):
        for y in (-3.6, 3.6):
            M.box(x - 0.15, x + 0.15, y - 0.15, y + 0.15, zd + 2.8, zd + 5.4, PRIMER())
    for y in (-3.6, 3.6):
        M.beam((-18.0, y, zd + 5.4), (-11.0, y, zd + 5.4), 0.3, PRIMER())
    for x in (-18.0, -11.0):
        M.beam((x, -3.6, zd + 5.4), (x, 3.6, zd + 5.4), 0.3, PRIMER())


def keel_blocks(M):
    for x in range(-18, 20, 3):
        M.box(x - 0.6, x + 0.6, -1.6, 1.6, 0.25, 1.4, WOOD())
        for y in (-3.4, 3.4):
            if -15 < x < 12:
                M.box(x - 0.5, x + 0.5, y - 0.5, y + 0.5, 0.25, 2.2, WOOD())


def scaffold(M):
    """Gerüst an beiden Seiten: Ständer, drei Lagen Bohlen, Diagonalen."""
    for side in (-1, 1):
        yi = side * 5.2
        yo = side * 6.6
        xs = list(range(-17, 15, 4))
        for x in xs:
            for y in (yi, yo):
                M.box(x - 0.07, x + 0.07, y - 0.07, y + 0.07, 0.25, 9.2, SCAFF())
        for z in (3.0, 5.6, 8.2):
            M.box(xs[0], xs[-1], min(yi, yo), max(yi, yo), z - 0.08, z, BOARD())
            M.beam((xs[0], yo, z + 1.0), (xs[-1], yo, z + 1.0), 0.08, SCAFF())
        for a, b in zip(xs[::2], xs[1::2]):
            M.beam((a, yo, 0.3), (b, yo, 3.0), 0.08, SCAFF())


def gantry(M, x=3.0):
    """Portalkran über der Platte: je Seite zwei schräge Beine auf einem Fahrwerk, oben ein Kastenträger
    quer über den Rumpf, Laufkatze mit Seilen und einer hängenden Rumpfsektion."""
    top = 21.0
    for side in (-1, 1):
        y = side * (HALF_D - 0.6)
        M.box(x - 3.2, x + 3.2, y - 0.7, y + 0.7, 0.3, 1.3, YELLOW())
        for dx in (-2.6, 2.6):
            M.beam((x + dx, y, 1.3), (x + dx * 0.25, y, top), 0.75, YELLOW())
        M.beam((x - 2.0, y, 7.0), (x + 2.0, y, 7.0), 0.4, YELLOW())
    M.box(x - 1.0, x + 1.0, -HALF_D - 1.6, HALF_D + 1.6, top, top + 2.4, YELLOW())
    M.box(x - 1.25, x + 1.25, -HALF_D - 1.6, -HALF_D - 0.6, top + 2.4, top + 3.0, YELLOW())
    # Führerhaus unter dem Träger
    M.box(x + 1.0, x + 3.0, HALF_D - 2.4, HALF_D - 0.6, top - 2.4, top + 0.2, CAB())
    M.box(x + 0.9, x + 3.1, HALF_D - 2.5, HALF_D - 0.5, top + 0.2, top + 0.4, YELLOW())
    # Laufkatze, Seile, Sektion
    yt = -1.5
    M.box(x - 1.3, x + 1.3, yt - 1.4, yt + 1.4, top + 2.4, top + 3.6, YELLOW())
    for dy in (-0.7, 0.7):
        M.beam((x, yt + dy, top), (x, yt + dy, 14.2), 0.08, RAIL())
    M.box(x - 2.6, x + 2.6, yt - 3.0, yt + 3.0, 11.0, 14.2, PRIMER())
    M.box(x - 2.6, x + 2.6, yt - 3.0, yt + 3.0, 14.2, 14.25, DARK())


def ground(M):
    M.box(-HALF_W, HALF_W, -HALF_D, HALF_D, 0.0, 0.25, CONCRETE())
    # Kranschienen
    for y in (-(HALF_D - 0.6), HALF_D - 0.6):
        M.box(-HALF_W + 0.5, HALF_W - 0.5, y - 0.12, y + 0.12, 0.25, 0.4, RAIL())
    # Fugen
    for x in range(-24, 25, 8):
        M.box(x - 0.05, x + 0.05, -HALF_D + 1.2, HALF_D - 1.2, 0.25, 0.27, CONCRETE_DARK())
    # Stahlplattenstapel und Profilträger am Westende
    for i, (x, y, h) in enumerate([(-24.0, -6.5, 1.0), (-24.0, -2.5, 0.7), (-24.0, 6.5, 1.3)]):
        M.box(x - 1.3, x + 1.3, y - 1.6, y + 1.6, 0.25, 0.25 + h, RUST() if i % 2 == 0 else RAIL())
    for k in range(4):
        y = 1.0 + k * 0.7
        M.box(-25.2, -21.0, y - 0.25, y + 0.25, 0.25, 0.75, RUST())
    # Stapel am Ostende vor dem Bug
    M.box(23.0, 25.2, -7.5, -4.5, 0.25, 1.1, RAIL())
    M.box(23.0, 25.2, 4.5, 7.5, 0.25, 0.8, RUST())


def werft_helling():
    M = Model('werft_helling')
    ground(M)
    keel_blocks(M)
    hull(M)
    scaffold(M)
    gantry(M)
    return M.finish()


BUILDERS = {'werft_helling': werft_helling}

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
