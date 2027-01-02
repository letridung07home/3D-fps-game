"""Render close-up previews of the Blender assets (Cycles CPU).

Usage: blender -b blender/voidline_assets.blend --python tools/render_previews.py
Outputs PNGs to docs/renders/.
"""
import math
import os
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'docs', 'renders')
os.makedirs(OUT, exist_ok=True)

GALLERY = {
    'Rifle_VK9': (-2.0, 0.0, 0.0),
    'Shotgun_M12': (0.25, 0.0, 0.0),
    'Pickup_Health': (-2.55, -1.25, 0.0),
    'Pickup_Ammo': (-1.55, -1.25, 0.0),
    'Enemy_Stalker': (-3.4, 2.7, 0.0),
    'Enemy_Spitter': (0.15, 2.9, 0.0),
    'Enemy_Juggernaut': (4.0, 3.0, 0.0),
    'Arena_ReactorYard': (0.0, 62.0, 0.0),
}

SHOTS = [
    ('weapon_rifle', 'Rifle_VK9', (1.15, 1.15, 0.48), (0.0, 0.22, 0.07), 55, 0.55),
    ('weapon_shotgun', 'Shotgun_M12', (1.15, 1.15, 0.48), (0.0, 0.20, 0.08), 55, 0.55),
    ('enemy_stalker', 'Enemy_Stalker', (2.5, 4.1, 1.7), (0.0, 0.15, 0.95), 50, 0.55),
    ('enemy_spitter', 'Enemy_Spitter', (2.5, 3.9, 1.9), (0.0, 0.05, 1.25), 50, 0.65),
    ('enemy_juggernaut', 'Enemy_Juggernaut', (4.9, 7.6, 3.6), (0.0, 0.1, 1.85), 42, 1.25),
    ('pickup_health', 'Pickup_Health', (0.95, 1.35, 0.72), (0.0, 0.0, 0.34), 55, 0.32),
    ('pickup_ammo', 'Pickup_Ammo', (0.95, 1.35, 0.72), (0.0, 0.0, 0.30), 55, 0.32),
]

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.resolution_x = 760
scene.render.resolution_y = 460
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0

cam = scene.camera
cam.data.lens = 50
fill = bpy.data.objects.get('Gallery_Fill')
ground = bpy.data.objects.get('Gallery_Ground')
if ground:
    ground.hide_render = True

# a dark backdrop plane so transparent edges do not show


def look_at(obj, loc, target):
    obj.location = loc
    d = Vector(target) - Vector(loc)
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


for fname, asset, off, target, lens, scale in SHOTS:
    for col in bpy.data.collections:
        col.hide_render = (col.name != asset)
    g = GALLERY[asset]
    origin = Vector(g)
    look_at(cam, origin + Vector(off), origin + Vector(target))
    cam.data.lens = lens
    if fill:
        look_at(fill, origin + Vector((-2.6, -2.6, 3.4)) + Vector(target) * 0.3, origin + Vector(target))
        fill.data.energy = 220 * scale * 4
        fill.data.size = 3.0 * max(0.6, scale)
    scene.render.filepath = os.path.join(OUT, fname + '.png')
    bpy.ops.render.render(write_still=True)
    print('[PREVIEW] rendered', fname)

# Arena overview: camera inside the yard, looking across the reactor
for col in bpy.data.collections:
    col.hide_render = (col.name != 'Arena_ReactorYard')
origin = Vector(GALLERY['Arena_ReactorYard'])
# arena interior coordinates: Blender y = 62 - z_game. Camera near south side.
cam.data.lens = 21
look_at(cam, origin + Vector((0.0, -11.5, 2.1)), origin + Vector((0.0, 1.0, 3.2)))
if fill:
    fill.hide_render = True
scene.render.resolution_x = 1000
scene.render.resolution_y = 600
scene.cycles.samples = 32
for i, (lx, ly, lz, col, energy) in enumerate([
    (0.0, 0.0, 9.5, (0.3, 0.9, 1.0), 2500),
    (0.0, 8.0, 5.0, (1.0, 0.55, 0.25), 1200),
    (-12.0, -6.0, 5.0, (0.45, 0.65, 1.0), 1500),
    (12.0, -6.0, 5.0, (0.45, 0.65, 1.0), 1500),
]):
    ld = bpy.data.lights.new(f'ArenaPreviewLight_{i}', type='POINT')
    ld.energy = energy
    ld.color = col
    ld.shadow_soft_size = 0.6
    lo = bpy.data.objects.new(f'ArenaPreviewLight_{i}', ld)
    scene.collection.objects.link(lo)
    lo.location = origin + Vector((lx, -ly, lz))
scene.render.filepath = os.path.join(OUT, 'arena_overview.png')
bpy.ops.render.render(write_still=True)
print('[PREVIEW] rendered arena_overview')
