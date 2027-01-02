"""VOIDLINE - Blender asset helper library.

Run build_assets.py with Blender 4.5+ in background mode.
All geometry is built procedurally with bmesh so the asset source is versionable.
Convention: Blender +Y is glTF/Three.js forward (-Z), Blender +Z is up.
"""
import bpy
import bmesh
import math
from mathutils import Vector, Matrix, Euler

CUR_COLLECTION = None
CURRENT_ASSET = None
ASSETS = []


# ----------------------------------------------------------------------------
# Colour + materials
# ----------------------------------------------------------------------------
def _s2l(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hexcol(h):
    h = h.lstrip('#')
    return tuple(_s2l(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def make_mat(name, hexcolor, metallic=0.5, roughness=0.5, emission=None,
             strength=0.0, alpha=1.0):
    m = bpy.data.materials.get(name)
    if m is not None:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    col = hexcol(hexcolor)
    bsdf.inputs['Base Color'].default_value = (*col, 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if emission is not None:
        ec = hexcol(emission)
        bsdf.inputs['Emission Color'].default_value = (*ec, 1.0)
        bsdf.inputs['Emission Strength'].default_value = strength
        m.diffuse_color = (*ec, 1.0)
    else:
        m.diffuse_color = (*col, 1.0)
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        m.diffuse_color = (*m.diffuse_color[:3], alpha)
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    return m


def M(name):
    return bpy.data.materials[name]


def define_materials():
    P = make_mat
    # --- world / arena ---
    P('SteelDark', '#141b24', 0.85, 0.38)
    P('SteelMid', '#263443', 0.80, 0.44)
    P('SteelLight', '#42566b', 0.78, 0.36)
    P('SteelEdge', '#60788f', 0.85, 0.30)
    P('FloorA', '#131c26', 0.62, 0.52)
    P('FloorB', '#0f1720', 0.64, 0.48)
    P('FloorSub', '#05080c', 0.4, 0.7)
    P('Concrete', '#1c232c', 0.12, 0.82)
    P('Rubber', '#090b0f', 0.05, 0.80)
    P('TowerDark', '#0a111b', 0.35, 0.72)
    P('WindowBlue', '#2c5fc4', 0.2, 0.4, '#3f7dff', 1.6)
    P('WindowWarm', '#b46a2a', 0.2, 0.4, '#ff9138', 1.5)
    P('WindowRed', '#a2262c', 0.2, 0.4, '#ff3048', 2.4)
    P('NeonCyan', '#0f6a70', 0.3, 0.35, '#2ff5e0', 5.0)
    P('NeonCyanDim', '#0d5257', 0.3, 0.4, '#1cc9c0', 2.0)
    P('NeonBlue', '#1a3b7a', 0.3, 0.4, '#4b8dff', 4.0)
    P('NeonOrange', '#8a3d08', 0.3, 0.4, '#ff8a1f', 4.5)
    P('NeonAmber', '#8a6414', 0.3, 0.4, '#ffbf47', 3.6)
    P('NeonRed', '#7d1420', 0.3, 0.4, '#ff2d48', 5.5)
    P('NeonMagenta', '#7a1266', 0.3, 0.4, '#ff2bd6', 5.5)
    P('NeonViolet', '#4f2385', 0.3, 0.4, '#b14dff', 4.0)
    P('ReactorCore', '#5ff5e7', 0.2, 0.25, '#7afff3', 8.0)
    P('BeamCyan', '#2fe0dc', 0.1, 0.3, '#5af7f0', 4.0, 0.22)
    P('HoloCyan', '#59e7e0', 0.1, 0.2, '#74fff7', 3.0)
    P('HoloGlass', '#0c3640', 0.1, 0.2, '#39c9c4', 1.2, 0.22)
    P('PaintOrange', '#c65f14', 0.2, 0.62)
    P('PaintTeal', '#1b8c88', 0.25, 0.58)
    P('PaintWhite', '#b8c6d2', 0.3, 0.55)
    P('HazardYellow', '#e0a81c', 0.2, 0.58)

    # --- weapons ---
    P('GunMetalDark', '#11161d', 0.9, 0.30)
    P('GunMetalMid', '#2a3644', 0.88, 0.36)
    P('GunMetalLight', '#4a5f75', 0.9, 0.28)
    P('GunPolymer', '#0b0e13', 0.10, 0.62)
    P('GunAccentCyan', '#0d5a60', 0.3, 0.3, '#2ff5e0', 4.5)
    P('GunScreenCyan', '#0b3d48', 0.2, 0.25, '#59fff2', 3.2)
    P('GunAccentOrange', '#7a3206', 0.3, 0.35, '#ff8a1f', 4.2)
    P('GunPaintOrange', '#e06712', 0.35, 0.5)
    P('GunPaintWhite', '#c6d2dd', 0.4, 0.45)
    P('GunPaintRed', '#98251c', 0.35, 0.5)
    P('GunShellRed', '#8e2218', 0.45, 0.45)
    P('GunBrass', '#b8862e', 0.9, 0.3)

    # --- enemies ---
    P('EnemyMetal', '#191d25', 0.86, 0.40)
    P('EnemyPanel', '#353d4a', 0.78, 0.48)
    P('EnemyDark', '#0b0d12', 0.6, 0.55)
    P('EnemyOrange', '#d55a13', 0.35, 0.5)
    P('EnemyRed', '#5e0c17', 0.3, 0.35, '#ff2d48', 6.0)
    P('EnemyRedDim', '#4a0b13', 0.3, 0.4, '#ff3b52', 2.6)
    P('SpitterPanel', '#3a3247', 0.78, 0.48)
    P('SpitterMagenta', '#5c0d50', 0.3, 0.35, '#ff2bd6', 6.0)
    P('SpitterMagentaDim', '#450b3c', 0.3, 0.4, '#ff3be0', 2.6)
    P('SpitterOrange', '#d56113', 0.35, 0.5)

    # --- boss (Warden Prime) ---
    P('BossMetal', '#1b1d22', 0.88, 0.38)
    P('BossPanel', '#3b352f', 0.80, 0.42)
    P('BossArmor', '#5c2420', 0.72, 0.46)
    P('BossEdge', '#8a6a3a', 0.85, 0.34)
    P('BossCore', '#6b1a08', 0.25, 0.3, '#ff5a1c', 8.0)
    P('BossHeat', '#7a2508', 0.3, 0.4, '#ff7a22', 3.4)
    P('BossVisor', '#7a120e', 0.3, 0.35, '#ff3b2a', 6.0)

    # --- pickups ---
    P('PickupWhite', '#dce9ee', 0.30, 0.35)
    P('PickupSteel', '#26343f', 0.82, 0.4)
    P('PickupCyan', '#116a66', 0.25, 0.3, '#4bffe9', 5.0)
    P('PickupCyanDim', '#0d4f4d', 0.25, 0.35, '#2de3d4', 2.2)
    P('PickupOrange', '#7a3a08', 0.25, 0.35, '#ffb03d', 4.6)
    P('PickupAmberDim', '#6a380c', 0.25, 0.35, '#ff9a2a', 2.2)
    P('PickupDark', '#1b222b', 0.7, 0.45)


# ----------------------------------------------------------------------------
# Asset collections / export
# ----------------------------------------------------------------------------
def start_asset(name):
    global CUR_COLLECTION, CURRENT_ASSET
    CUR_COLLECTION = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(CUR_COLLECTION)
    CURRENT_ASSET = name
    ASSETS.append(name)
    return CUR_COLLECTION


def _link(obj):
    CUR_COLLECTION.objects.link(obj)
    return obj


def _finish(obj, name=None):
    if name:
        obj.name = name
    return _link(obj)


def deselect_all():
    for o in bpy.context.view_layer.objects:
        try:
            o.select_set(False)
        except Exception:
            pass


def export_glb(filename, out_dir):
    deselect_all()
    objs = list(CUR_COLLECTION.all_objects)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    path = f"{out_dir}/{filename}"
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
        export_extras=False,
        export_materials='EXPORT',
        export_texcoords=False,
        export_tangents=False,
        export_attributes=False,
    )
    return path


# ----------------------------------------------------------------------------
# Primitive builders
# ----------------------------------------------------------------------------
def _bevel_bm(bm, width, segments=1):
    if width and width > 0:
        edges = [e for e in bm.edges]
        bmesh.ops.bevel(
            bm, geom=edges, offset=width, offset_type='OFFSET',
            segments=segments, profile=0.5, affect='EDGES',
            clamp_overlap=True, material=-1, loop_slide=True,
        )


def _new_obj_from_bm(bm, name, material, loc=(0, 0, 0), rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if material is not None:
        me.materials.append(material)
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.rotation_euler = Euler(rot, 'XYZ')
    return _finish(obj)


def box(name, dims, material, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0,
        segments=1, taper=None, top_offset=None):
    """Beveled box. dims = (X, Y, Z) in Blender space."""
    sx, sy, sz = dims
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if taper is not None or top_offset is not None:
        ts = taper or (1.0, 1.0)
        to = top_offset or (0.0, 0.0)
        for v in bm.verts:
            if v.co.z > 0:
                v.co.x = v.co.x * ts[0] + to[0]
                v.co.y = v.co.y * ts[1] + to[1]
    _bevel_bm(bm, min(bevel, min(sx, sy, sz) * 0.42), segments)
    return _new_obj_from_bm(bm, name, material, loc, rot)


def cyl(name, radius, depth, material, loc=(0, 0, 0), rot=(0, 0, 0),
        axis='z', radius2=None, segments=16, bevel=0.0, smooth=True,
        cap=True):
    """Cylinder/cone. Base radius at -Z, top radius at +Z before axis align."""
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=cap, cap_tris=False, segments=segments,
        radius1=radius, radius2=(radius if radius2 is None else radius2),
        depth=depth,
    )
    if bevel > 0:
        _bevel_bm(bm, min(bevel, min(radius, depth) * 0.4), 1)
    if smooth:
        bm.faces.ensure_lookup_table()
        for f in bm.faces:
            f.normal_update()
            if abs(f.normal.z) < 0.92:
                f.smooth = True
    if axis == 'y':
        bmesh.ops.transform(bm, matrix=Matrix.Rotation(-math.pi / 2, 4, 'X'), verts=bm.verts)
    elif axis == 'x':
        bmesh.ops.transform(bm, matrix=Matrix.Rotation(math.pi / 2, 4, 'Y'), verts=bm.verts)
    return _new_obj_from_bm(bm, name, material, loc, rot)


def sphere(name, radius, material, loc=(0, 0, 0), rot=(0, 0, 0),
           subdiv=2, smooth=True, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=radius)
    if scale != (1, 1, 1):
        bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    if smooth:
        for f in bm.faces:
            f.smooth = True
    return _new_obj_from_bm(bm, name, material, loc, rot)


def ring(name, major, minor, material, loc=(0, 0, 0), rot=(0, 0, 0),
         major_seg=32, minor_seg=8):
    """Torus in the XY plane (axis Z)."""
    bm = bmesh.new()
    verts = []
    for i in range(major_seg):
        u = 2 * math.pi * i / major_seg
        cu, su = math.cos(u), math.sin(u)
        row = []
        for j in range(minor_seg):
            v = 2 * math.pi * j / minor_seg
            rr = major + minor * math.cos(v)
            row.append(bm.verts.new((rr * cu, rr * su, minor * math.sin(v))))
        verts.append(row)
    for i in range(major_seg):
        ni = (i + 1) % major_seg
        for j in range(minor_seg):
            nj = (j + 1) % minor_seg
            f = bm.faces.new((verts[i][j], verts[ni][j], verts[ni][nj], verts[i][nj]))
            f.smooth = True
    return _new_obj_from_bm(bm, name, material, loc, rot)


def empty(name, loc=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = 0.15
    obj.empty_display_type = 'PLAIN_AXES'
    _link(obj)
    obj.location = loc
    if parent is not None:
        obj.parent = parent
        obj.matrix_parent_inverse = Matrix.Identity(4)
    return obj


def join_parts(name, parts, origin=None):
    """Join objects into one mesh. Result keeps the first part's origin unless
    origin=(x,y,z) is given (object placed at origin, geometry offset)."""
    parts = [p for p in parts if p is not None]
    if not parts:
        raise ValueError('join_parts called with no parts for ' + name)
    if origin is not None:
        delta = Matrix.Translation(-Vector(origin))
        for p in parts:
            p.matrix_world = delta @ p.matrix_world
    base_me = bpy.data.meshes.new(name + '_base')
    base = bpy.data.objects.new(name + '_base', base_me)
    _link(base)
    allparts = [base] + parts
    deselect_all()
    for p in allparts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = base
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    if origin is not None:
        obj.location = origin
    deselect_all()
    return obj


def parent_to(child, parent, loc=None):
    if loc is not None:
        child.location = loc
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)
    return child


def text_mesh(name, body, size, material, loc=(0, 0, 0), rot=(0, 0, 0),
              extrude=0.025, align='CENTER'):
    cu = bpy.data.curves.new(name + '_curve', type='FONT')
    cu.body = body
    cu.size = size
    cu.extrude = extrude
    cu.align_x = align
    cu.align_y = 'CENTER'
    tmp = bpy.data.objects.new(name + '_tmp', cu)
    bpy.context.scene.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(deps))
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.curves.remove(cu)
    me.name = name
    me.materials.append(material)
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.rotation_euler = Euler(rot, 'XYZ')
    return _finish(obj)


def dup(obj, name, loc_delta=(0, 0, 0), rot_delta=(0, 0, 0)):
    """Duplicate a mesh object (not linked data not shared: full copy)."""
    new = obj.copy()
    new.data = obj.data.copy()
    new.name = name
    _link(new)
    new.location = Vector(obj.location) + Vector(loc_delta)
    new.rotation_euler = Euler((obj.rotation_euler.x + rot_delta[0],
                                obj.rotation_euler.y + rot_delta[1],
                                obj.rotation_euler.z + rot_delta[2]), 'XYZ')
    return new


def mirror_x(parts, name_prefix=None, pivot_x=0.0):
    """Return X-mirrored duplicates of a list of parts (geometry baked)."""
    out = []
    for p in parts:
        new = p.copy()
        new.data = p.data.copy()
        new.name = (name_prefix or p.name) + '_m'
        _link(new)
        # mirror object X position and Z rotation-ish via negative X scale baked into mesh
        new.location = (2 * pivot_x - p.location.x, p.location.y, p.location.z)
        # Mirror geometry in local X and rotation around X/Y flipped, Z/Y kept where safe.
        # For our use, parts are built with rotations around X only or symmetric already.
        for v in new.data.vertices:
            v.co.x = -v.co.x
        rx, ry, rz = p.rotation_euler
        new.rotation_euler = Euler((rx, -ry, -rz), 'XYZ')
        out.append(new)
    return out


def tri_count(objs=None):
    total = 0
    for o in (objs if objs is not None else bpy.context.scene.objects):
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            total += len(o.data.loop_triangles)
    return total
