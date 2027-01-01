"""VOIDLINE arena - Reactor Yard, Sector 07.

Game coordinates: X right, Z south/north (player starts at z=+13.8 facing -Z).
Blender coordinates: (x, -z, y).  Canonical wall roots are rotated around Z.
"""
import math
import vl_lib as L
from vl_lib import (M, box, cyl, sphere, ring, empty, join_parts, parent_to,
                    text_mesh, start_asset, export_glb)

HALF = 19.5          # inner wall plane
BOUND = 18.5         # playable half-extent


def gbox(name, x, z, sx, sz, h, material, y0=0.0, rot_z=0.0, bevel=0.0,
         segments=1, taper=None):
    return box(name, (sx, sz, h), material, loc=(x, -z, y0 + h / 2),
               rot=(0, 0, rot_z), bevel=bevel, segments=segments, taper=taper)


def polar_box(name, radius, angle, dims, material, y, bevel=0.0, segments=1):
    """Box with local X along the radial direction."""
    return box(name, dims, material,
               loc=(radius * math.cos(angle), radius * math.sin(angle), y),
               rot=(0, 0, angle), bevel=bevel, segments=segments)


# ----------------------------------------------------------------------------
# FLOOR
# ----------------------------------------------------------------------------
def build_floor():
    P = []
    P.append(gbox('subfloor', 0, 0, 44, 44, 0.20, M('FloorSub'), y0=-0.28))
    for ix in range(10):
        for iz in range(10):
            cx = -18 + ix * 4
            cz = -18 + iz * 4
            mat = M('FloorA') if (ix + iz) % 2 == 0 else M('FloorB')
            P.append(gbox(f'tile_{ix}_{iz}', cx, cz, 3.93, 3.93, 0.08, mat,
                          y0=-0.08, bevel=0.025))
    return join_parts('Floor', P)


# ----------------------------------------------------------------------------
# WALLS + GATES (canonical local: u = along wall, z_local = toward arena)
# ----------------------------------------------------------------------------
def build_wall(tag, gx, gz, angle, gate_label, door_num, sign_l, sign_r,
               sign_l_mat, sign_r_mat):
    root = empty('WallRoot_' + tag)
    root.location = (gx, -gz, 0.0)
    root.rotation_euler = (0.0, 0.0, angle)
    P = []

    # backing wall + plinth + cornice
    P.append(gbox('backing', 0, -0.85, 44, 1.70, 5.90, M('SteelDark'), y0=0.0, bevel=0.04))
    P.append(gbox('plinth', 0, 0.02, 44, 0.50, 1.10, M('Concrete'), y0=0.0, bevel=0.05, segments=2))
    P.append(gbox('plinth_cap', 0, 0.04, 44, 0.56, 0.15, M('SteelLight'), y0=1.10, bevel=0.035, segments=2))
    P.append(gbox('plinth_glow', 0, 0.285, 43.2, 0.05, 0.065, M('NeonCyanDim'), y0=0.80, bevel=0.012))
    P.append(gbox('cornice', 0, -0.72, 44, 2.10, 0.36, M('SteelLight'), y0=5.72, bevel=0.08, segments=2))
    P.append(gbox('top_trim', 0, -0.68, 44, 1.88, 0.22, M('SteelDark'), y0=6.08, bevel=0.05))
    P.append(gbox('coping', 0, -0.68, 44, 1.98, 0.10, M('SteelMid'), y0=6.30, bevel=0.03))

    # buttresses
    butt_u = [-18.4, -14.0, -9.6, -5.2, 5.2, 9.6, 14.0, 18.4]
    for u in butt_u:
        P.append(gbox(f'butt_{u}', u, 0.10, 0.66, 0.46, 4.38, M('SteelLight'), y0=1.16, bevel=0.06, segments=2))
        P.append(gbox(f'butt_foot_{u}', u, 0.13, 0.90, 0.62, 0.42, M('SteelDark'), y0=1.10, bevel=0.06, segments=2))
        P.append(gbox(f'butt_cap_{u}', u, 0.11, 0.80, 0.56, 0.20, M('SteelDark'), y0=5.50, bevel=0.05, segments=2))
        P.append(gbox(f'butt_glow_{u}', u, 0.345, 0.085, 0.04, 2.55, M('NeonCyanDim'), y0=1.72, bevel=0.012))
        P.append(gbox(f'butt_paint_{u}', u, 0.35, 0.46, 0.04, 0.16, M('PaintOrange'), y0=1.56, bevel=0.015))

    # painted dashes on the plinth
    for u in (-16.2, -12.6, -9.0, 9.0, 12.6, 16.2):
        P.append(gbox(f'plinth_dash_{u}', u, 0.286, 0.85, 0.05, 0.16, M('PaintOrange'), y0=0.32, bevel=0.015))

    # panels between buttresses
    panel_centers = [-16.2, -11.8, -7.4, 7.4, 11.8, 16.2]
    sign_map = {-11.8: (sign_l, sign_l_mat), 11.8: (sign_r, sign_r_mat)}
    for u in panel_centers:
        P.append(gbox(f'panel_{u}', u, 0.07, 3.52, 0.14, 2.75, M('SteelMid'), y0=1.80, bevel=0.05, segments=2))
        if u in sign_map:
            body, mat = sign_map[u]
            P.append(gbox(f'sign_plate_{u}', u, 0.17, 3.08, 0.10, 0.88, M('SteelDark'), y0=2.72, bevel=0.04, segments=2))
            P.append(gbox(f'sign_glow_l_{u}', u - 1.70, 0.205, 0.08, 0.05, 0.60, mat, y0=2.86, bevel=0.012))
            P.append(gbox(f'sign_glow_r_{u}', u + 1.70, 0.205, 0.08, 0.05, 0.60, mat, y0=2.86, bevel=0.012))
            P.append(text_mesh(f'sign_text_{u}', body, 0.36, mat, loc=(u, -0.245, 3.16), rot=(math.pi / 2, 0, 0), extrude=0.025))
            # vertical accent strips above and below the sign
            P.append(gbox(f'sign_top_{u}', u, 0.155, 1.3, 0.05, 0.07, M('NeonCyanDim'), y0=3.86, bevel=0.01))
            P.append(gbox(f'sign_bot_{u}', u, 0.155, 1.3, 0.05, 0.07, M('SteelLight'), y0=2.12, bevel=0.01))
        else:
            P.append(gbox(f'inset_{u}', u, 0.155, 2.95, 0.08, 2.05, M('SteelDark'), y0=2.15, bevel=0.035, segments=2))
            for k in range(3):
                P.append(gbox(f'vent_{u}_{k}', u, 0.205, 1.25, 0.035, 0.075, M('FloorSub'), y0=2.28 + k * 0.17, bevel=0.01))
            P.append(gbox(f'panel_glow_{u}', u, 0.205, 0.78, 0.035, 0.08, M('NeonCyanDim'), y0=3.86, bevel=0.012))
            P.append(gbox(f'panel_plate_{u}', u - 1.05, 0.20, 0.42, 0.04, 0.55, M('PaintTeal'), y0=2.30, bevel=0.015))
            P.append(gbox(f'panel_paint_{u}', u + 1.02, 0.205, 0.52, 0.035, 0.16, M('PaintOrange'), y0=2.30, bevel=0.012))
            P.append(gbox(f'panel_bolt_{u}', u + 1.02, 0.21, 0.12, 0.035, 0.12, M('SteelLight'), y0=2.62, bevel=0.012))

    # long utility pipes high on the wall
    P.append(cyl('upper_pipe', 0.09, 44, M('SteelLight'), (0, -0.20, 5.15), axis='x', segments=12, bevel=0.01))
    P.append(cyl('upper_pipe2', 0.05, 44, M('SteelDark'), (0, -0.16, 5.36), axis='x', segments=10))
    for u in butt_u:
        P.append(gbox(f'pipe_clamp_{u}', u, 0.03, 0.38, 0.42, 0.40, M('SteelDark'), y0=4.97, bevel=0.04, segments=2))

    # ---- gate ----
    # recessed door
    P.append(gbox('gate_back', 0, 0.05, 5.82, 0.10, 4.72, M('FloorSub'), y0=0.0))
    for i in range(6):
        P.append(gbox(f'door_slat_{i}', 0, 0.22, 5.50, 0.10, 0.60, M('SteelMid'),
                      y0=0.25 + i * 0.735, bevel=0.04, segments=2))
        P.append(gbox(f'door_slat_glow_{i}', 0, 0.276, 4.55, 0.016, 0.035, M('SteelDark'), y0=0.53 + i * 0.735))
    P.append(gbox('door_seam', 0, 0.285, 0.13, 0.05, 4.42, M('SteelDark'), y0=0.25, bevel=0.02))
    P.append(text_mesh('door_num', door_num, 1.25, M('PaintWhite'), loc=(0, -0.335, 2.05), rot=(math.pi / 2, 0, 0), extrude=0.022))
    for s in (-1, 1):
        P.append(gbox(f'door_warn_{s}', s * 2.45, 0.30, 0.15, 0.05, 0.64, M('NeonOrange'), y0=3.55, bevel=0.02))
        P.append(gbox(f'door_warn_top_{s}', s * 2.45, 0.30, 0.15, 0.05, 0.25, M('NeonOrange'), y0=0.65, bevel=0.02))

    # pillars
    for s in (-1, 1):
        P.append(gbox(f'gate_pillar_{s}', s * 3.60, 0.15, 1.05, 1.55, 4.95, M('SteelMid'), y0=0.0, bevel=0.09, segments=2))
        P.append(gbox(f'gate_pillar_foot_{s}', s * 3.60, 0.20, 1.36, 1.90, 0.44, M('SteelDark'), y0=0.0, bevel=0.07, segments=2))
        P.append(gbox(f'gate_pillar_plate_{s}', s * 3.60, 0.965, 0.72, 0.10, 3.60, M('SteelLight'), y0=1.05, bevel=0.04, segments=2))
        P.append(gbox(f'gate_pillar_paint_{s}', s * 3.60, 1.02, 0.72, 0.05, 0.42, M('PaintOrange'), y0=0.48, bevel=0.02))
        for k in range(3):
            P.append(gbox(f'gate_pillar_vent_{s}_{k}', s * 3.60, 1.025, 0.46, 0.035, 0.075, M('SteelDark'), y0=1.30 + k * 0.17, bevel=0.012))
        P.append(gbox(f'gate_pillar_glow_{s}', s * 3.08, 0.90, 0.09, 0.07, 3.15, M('NeonOrange'), y0=1.30, bevel=0.015))
        P.append(gbox(f'gate_pillar_cap_{s}', s * 3.60, 0.18, 1.30, 1.82, 0.22, M('SteelDark'), y0=4.84, bevel=0.05, segments=2))
        P.append(cyl(f'gate_side_pipe_{s}', 0.095, 4.20, M('SteelDark'), (s * 4.46, -0.16, 2.55), axis='z', segments=10, bevel=0.012))
        for py in (1.25, 2.55, 3.85):
            P.append(gbox(f'gate_pipe_clamp_{s}_{py}', s * 4.46, 0.03, 0.34, 0.36, 0.16, M('SteelMid'), y0=py, bevel=0.025))

    # header + crown
    P.append(gbox('gate_header', 0, 0.20, 8.35, 1.75, 1.22, M('SteelLight'), y0=4.95, bevel=0.10, segments=2))
    P.append(gbox('gate_header_top', 0, 0.20, 8.05, 1.50, 0.16, M('SteelDark'), y0=6.14, bevel=0.05, segments=2))
    P.append(gbox('gate_header_low', 0, 0.74, 8.50, 0.55, 0.22, M('SteelDark'), y0=4.80, bevel=0.05, segments=2))
    P.append(gbox('gate_light', 0, 0.998, 5.60, 0.05, 0.085, M('NeonOrange'), y0=4.84, bevel=0.012))
    P.append(gbox('gate_plate', 0, 1.10, 4.70, 0.10, 0.62, M('SteelDark'), y0=5.25, bevel=0.04, segments=2))
    P.append(text_mesh('gate_label', gate_label, 0.40, M('NeonAmber'), loc=(0, -1.17, 5.57), rot=(math.pi / 2, 0, 0), extrude=0.025))
    for s in (-1, 1):
        P.append(gbox(f'gate_plate_glow_{s}', s * 2.68, 1.13, 0.52, 0.06, 0.12, M('NeonOrange'), y0=5.50, bevel=0.02))
        P.append(gbox(f'gate_head_bolt_{s}', s * 3.62, 1.085, 0.24, 0.05, 0.24, M('SteelDark'), y0=5.44, bevel=0.02))
        P.append(gbox(f'gate_head_vent_{s}', s * 2.40, 1.082, 0.9, 0.035, 0.07, M('SteelDark'), y0=6.0, bevel=0.012))
        P.append(cyl(f'gate_beacon_base_{s}', 0.13, 0.14, M('SteelDark'), (s * 1.28, -0.20, 6.39), axis='z', segments=10, bevel=0.02))
        P.append(sphere(f'gate_beacon_{s}', 0.11, M('NeonOrange'), (s * 1.28, -0.20, 6.53), subdiv=2))
    P.append(gbox('gate_crown', 0, 0.22, 1.85, 1.15, 0.46, M('SteelMid'), y0=6.28, bevel=0.07, segments=2, taper=(0.55, 0.80)))
    P.append(cyl('gate_mast', 0.06, 0.6, M('SteelDark'), (0, -0.22, 7.03), axis='z', segments=8))
    P.append(sphere('gate_mast_tip', 0.085, M('NeonRed'), (0, -0.22, 7.35), subdiv=2))

    # hazard chevrons on floor in front of gate
    for i in range(7):
        u = -1.80 + i * 0.60
        P.append(gbox(f'gate_chevron_{i}', u, 0.95, 0.34, 1.02, 0.014, M('PaintOrange'),
                      y0=0.006, rot_z=math.pi / 4, bevel=0.0))
    for i in range(7):
        u = -1.80 + i * 0.60
        P.append(gbox(f'gate_chevron_b_{i}', u, 0.95, 0.12, 0.70, 0.016, M('HazardYellow'),
                      y0=0.008, rot_z=math.pi / 4, bevel=0.0))

    wall = join_parts('Wall_' + tag, P)
    parent_to(wall, root)
    return root


# ----------------------------------------------------------------------------
# COVER / PROPS
# ----------------------------------------------------------------------------
def crate_group(cx, cz, size, h, style, y0=0.0, prefix='crate'):
    parts = []
    if style == 'steel':
        body, panel, frame = M('SteelMid'), M('SteelDark'), M('SteelLight')
        accent, paint = M('NeonCyanDim'), M('PaintTeal')
    else:
        body, panel, frame = M('SteelDark'), M('SteelMid'), M('SteelLight')
        accent, paint = M('NeonAmber'), M('PaintOrange')
    half = size / 2
    post = 0.16
    parts.append(gbox(f'{prefix}_body', cx, cz, size * 0.92, size * 0.92, h, body, y0=y0, bevel=0.06, segments=2))
    for sx in (-1, 1):
        for sz in (-1, 1):
            parts.append(gbox(f'{prefix}_post_{sx}_{sz}', cx + sx * (half - post / 2), cz + sz * (half - post / 2),
                              post, post, h + 0.015, frame, y0=y0, bevel=0.03, segments=2))
    for yy in (y0 + 0.005, y0 + h - 0.14):
        for sz in (-1, 1):
            parts.append(gbox(f'{prefix}_rimx_{sz}_{yy}', cx, cz + sz * (half - post / 2),
                              size * 0.92, post, 0.135, frame, y0=yy, bevel=0.03))
        for sx in (-1, 1):
            parts.append(gbox(f'{prefix}_rimz_{sx}_{yy}', cx + sx * (half - post / 2), cz,
                              post, size * 0.92, 0.135, frame, y0=yy, bevel=0.03))
    ph = h * 0.46
    py = y0 + h * 0.24
    off = 0.92 / 2 + 0.022
    for sz in (-1, 1):
        parts.append(gbox(f'{prefix}_panel_z{sz}', cx, cz + sz * size * off, size * 0.55, 0.05, ph, panel, y0=py, bevel=0.03, segments=2))
        parts.append(gbox(f'{prefix}_glow_z{sz}', cx, cz + sz * size * (off + 0.035), size * 0.36, 0.03, 0.075, accent, y0=py + ph + 0.10, bevel=0.012))
    for sx in (-1, 1):
        parts.append(gbox(f'{prefix}_panel_x{sx}', cx + sx * size * off, cz, 0.05, size * 0.55, ph, panel, y0=py, bevel=0.03, segments=2))
        parts.append(gbox(f'{prefix}_glow_x{sx}', cx + sx * size * (off + 0.035), cz, 0.03, size * 0.36, 0.075, accent, y0=py + ph + 0.10, bevel=0.012))
    parts.append(gbox(f'{prefix}_paint', cx, cz + size * (off + 0.035), size * 0.21, 0.03, ph * 0.72, paint, y0=py + ph * 0.14, bevel=0.014))
    parts.append(gbox(f'{prefix}_latch', cx, cz - size * (off + 0.03), size * 0.16, 0.04, 0.16, frame, y0=y0 + h - 0.38, bevel=0.02))
    return parts


def barrier_group(cx, cz, along_x):
    w = 3.8 if along_x else 0.66
    d = 0.66 if along_x else 3.8
    P = []
    P.append(gbox('bar_base', cx, cz, w + 0.18, d + 0.18, 0.18, M('SteelDark'), y0=0.0, bevel=0.04, segments=2))
    P.append(gbox('bar_body', cx, cz, w, d, 0.86, M('Concrete'), y0=0.10, bevel=0.06, segments=2))
    P.append(gbox('bar_cap', cx, cz, w + 0.10, d + 0.10, 0.15, M('SteelLight'), y0=1.04, bevel=0.05, segments=2))
    if along_x:
        for s in (-1, 1):
            P.append(gbox(f'bar_inset_{s}', cx, cz + s * (d / 2 + 0.025), w * 0.58, 0.05, 0.42, M('SteelMid'), y0=0.34, bevel=0.025, segments=2))
            P.append(gbox(f'bar_glow_{s}', cx, cz + s * (d / 2 + 0.058), w * 0.42, 0.028, 0.06, M('NeonCyanDim'), y0=0.89, bevel=0.012))
            P.append(gbox(f'bar_paint_{s}', cx, cz + s * (d / 2 + 0.055), 0.64, 0.03, 0.10, M('PaintOrange'), y0=0.52, bevel=0.012))
    else:
        for s in (-1, 1):
            P.append(gbox(f'bar_inset_{s}', cx + s * (w / 2 + 0.025), cz, 0.05, d * 0.58, 0.42, M('SteelMid'), y0=0.34, bevel=0.025, segments=2))
            P.append(gbox(f'bar_glow_{s}', cx + s * (w / 2 + 0.058), cz, 0.028, d * 0.42, 0.06, M('NeonCyanDim'), y0=0.89, bevel=0.012))
            P.append(gbox(f'bar_paint_{s}', cx + s * (w / 2 + 0.055), cz, 0.03, 0.64, 0.10, M('PaintOrange'), y0=0.52, bevel=0.012))
    # end hazard posts
    if along_x:
        for s in (-1, 1):
            P.append(gbox(f'bar_end_{s}', cx + s * (w / 2 - 0.22), cz, 0.44, d + 0.07, 0.42, M('PaintOrange'), y0=0.56, bevel=0.02, segments=2))
            P.append(gbox(f'bar_end_h_{s}', cx + s * (w / 2 - 0.22), cz, 0.20, d + 0.08, 0.42, M('SteelDark'), y0=0.56, bevel=0.015))
    else:
        for s in (-1, 1):
            P.append(gbox(f'bar_end_{s}', cx, cz + s * (d / 2 - 0.22), w + 0.07, 0.44, 0.42, M('PaintOrange'), y0=0.56, bevel=0.02, segments=2))
            P.append(gbox(f'bar_end_h_{s}', cx, cz + s * (d / 2 - 0.22), w + 0.08, 0.20, 0.42, M('SteelDark'), y0=0.56, bevel=0.015))
    return P


def generator_group(cx, cz):
    P = []
    P.append(gbox('gen_plinth', cx, cz, 2.50, 3.70, 0.22, M('SteelDark'), y0=0.0, bevel=0.06, segments=2))
    P.append(gbox('gen_body', cx, cz, 2.15, 3.30, 1.55, M('SteelMid'), y0=0.22, bevel=0.08, segments=2))
    P.append(gbox('gen_top', cx, cz, 1.70, 2.60, 0.42, M('SteelDark'), y0=1.77, bevel=0.06, segments=2))
    P.append(gbox('gen_top_paint', cx, cz, 1.72, 0.42, 0.16, M('PaintOrange'), y0=1.80, bevel=0.02))
    for i in range(7):
        fz = cz - 1.02 + i * 0.34
        P.append(gbox(f'gen_fin_{i}', cx, fz, 1.52, 0.14, 0.25, M('SteelLight'), y0=2.19, bevel=0.02))
    # side faces (x)
    for s in (-1, 1):
        P.append(gbox(f'gen_side_{s}', cx + s * 1.10, cz, 0.06, 2.35, 1.00, M('SteelDark'), y0=0.52, bevel=0.03, segments=2))
        P.append(gbox(f'gen_side_paint_{s}', cx + s * 1.135, cz - 0.78, 0.035, 0.46, 0.34, M('PaintOrange'), y0=0.72, bevel=0.012))
        for k in range(3):
            P.append(gbox(f'gen_side_vent_{s}_{k}', cx + s * 1.135, cz + 0.25 + k * 0.22, 0.035, 0.14, 0.52, M('FloorSub'), y0=0.70, bevel=0.012))
        P.append(gbox(f'gen_side_glow_{s}', cx + s * 1.135, cz + 0.72, 0.035, 0.44, 0.10, M('NeonAmber'), y0=1.32, bevel=0.012))
    # end faces (z)
    for s in (-1, 1):
        P.append(gbox(f'gen_face_{s}', cx, cz + s * 1.68, 1.28, 0.06, 1.02, M('SteelDark'), y0=0.52, bevel=0.03, segments=2))
        P.append(gbox(f'gen_screen_{s}', cx, cz + s * 1.715, 0.52, 0.035, 0.32, M('NeonCyanDim'), y0=0.98, bevel=0.012))
        P.append(gbox(f'gen_face_paint_{s}', cx - 0.36, cz + s * 1.715, 0.26, 0.035, 0.54, M('HazardYellow'), y0=0.76, bevel=0.012))
        P.append(gbox(f'gen_face_glow_{s}', cx + 0.30, cz + s * 1.715, 0.42, 0.035, 0.08, M('NeonAmber'), y0=0.76, bevel=0.012))
    # pipes
    for i, px in enumerate((-0.78, -0.55)):
        P.append(cyl(f'gen_pipe_{i}', 0.11, 2.15, M('SteelDark'), (cx + px, cz - 1.52, 1.28), axis='z', segments=10, bevel=0.015))
        P.append(cyl(f'gen_pipe_cap_{i}', 0.135, 0.10, M('SteelLight'), (cx + px, cz - 1.52, 2.38), axis='z', segments=10, bevel=0.02))
    P.append(cyl('gen_pipe_h', 0.09, 1.35, M('SteelMid'), (cx, cz - 1.52, 1.78), axis='x', segments=10))
    return P


def pillar_group(cx, cz):
    P = []
    P.append(gbox('pil_base', cx, cz, 2.15, 2.15, 0.50, M('SteelMid'), y0=0.0, bevel=0.08, segments=2))
    P.append(gbox('pil_base_band', cx, cz, 2.17, 2.17, 0.14, M('PaintOrange'), y0=0.24, bevel=0.0))
    P.append(gbox('pil_base_trim', cx, cz, 1.86, 1.86, 0.18, M('SteelDark'), y0=0.50, bevel=0.05, segments=2))
    P.append(gbox('pil_shaft', cx, cz, 1.56, 1.56, 4.05, M('SteelDark'), y0=0.50, bevel=0.06, segments=2))
    for sx in (-1, 1):
        for sz in (-1, 1):
            P.append(gbox(f'pil_corner_{sx}_{sz}', cx + sx * 0.72, cz + sz * 0.72, 0.22, 0.22, 3.98, M('SteelMid'), y0=0.56, bevel=0.04, segments=2))
    for s in (-1, 1):
        P.append(gbox(f'pil_face_z{s}', cx, cz + s * 0.795, 1.02, 0.06, 2.65, M('SteelMid'), y0=1.38, bevel=0.03, segments=2))
        P.append(gbox(f'pil_face_x{s}', cx + s * 0.795, cz, 0.06, 1.02, 2.65, M('SteelMid'), y0=1.38, bevel=0.03, segments=2))
    # glowing strips on faces looking toward the arena centre
    inx = -1 if cx > 0 else 1
    inz = -1 if cz > 0 else 1
    P.append(gbox('pil_glow_x', cx + inx * 0.835, cz, 0.045, 0.12, 2.20, M('NeonCyan'), y0=1.62, bevel=0.012))
    P.append(gbox('pil_glow_z', cx, cz + inz * 0.835, 0.12, 0.045, 2.20, M('NeonCyan'), y0=1.62, bevel=0.012))
    P.append(gbox('pil_cap', cx, cz, 1.96, 1.96, 0.36, M('SteelLight'), y0=4.55, bevel=0.07, segments=2))
    P.append(gbox('pil_neck', cx, cz, 1.58, 1.58, 0.16, M('SteelDark'), y0=4.91, bevel=0.04, segments=2))
    P.append(gbox('pil_crown', cx, cz, 1.16, 1.16, 0.44, M('SteelMid'), y0=5.07, bevel=0.04, segments=2, taper=(0.45, 0.45)))
    P.append(sphere('pil_beacon', 0.13, M('NeonCyan'), (cx, -cz, 5.63), subdiv=2))
    return P


# ----------------------------------------------------------------------------
# TOWERS + SKYLINE
# ----------------------------------------------------------------------------
def tower_group(cx, cz):
    P = []
    P.append(gbox('tw_base', cx, cz, 4.70, 4.70, 2.30, M('SteelMid'), y0=0.0, bevel=0.12, segments=2))
    P.append(gbox('tw_base_band', cx, cz, 4.74, 4.74, 0.20, M('PaintOrange'), y0=0.70, bevel=0.0))
    P.append(gbox('tw_shaft', cx, cz, 3.55, 3.55, 4.50, M('SteelDark'), y0=2.30, bevel=0.10, segments=2))
    for sx in (-1, 1):
        for sz in (-1, 1):
            P.append(gbox(f'tw_rib_{sx}_{sz}', cx + sx * 1.72, cz + sz * 1.72, 0.46, 0.46, 4.40, M('SteelMid'), y0=2.34, bevel=0.06, segments=2))
    P.append(gbox('tw_crown', cx, cz, 4.25, 4.25, 1.32, M('SteelMid'), y0=6.80, bevel=0.10, segments=2))
    P.append(gbox('tw_crown_trim', cx, cz, 4.36, 4.36, 0.20, M('SteelDark'), y0=6.80, bevel=0.04, segments=2))
    P.append(gbox('tw_roof', cx, cz, 3.45, 3.45, 0.36, M('SteelDark'), y0=8.12, bevel=0.06, segments=2))
    inx = -1 if cx > 0 else 1
    inz = -1 if cz > 0 else 1
    P.append(gbox('tw_glow_x', cx + inx * 2.135, cz, 0.05, 1.45, 0.62, M('NeonCyan'), y0=7.30, bevel=0.012))
    P.append(gbox('tw_glow_z', cx, cz + inz * 2.135, 1.45, 0.05, 0.62, M('NeonCyan'), y0=7.30, bevel=0.012))
    # searchlight housing + lens facing the arena
    lx = cx + inx * 1.45
    lz = cz + inz * 1.45
    P.append(gbox('tw_lamp_base', lx, lz, 0.85, 0.85, 0.34, M('SteelDark'), y0=8.48, bevel=0.06, segments=2))
    P.append(gbox('tw_lamp_body', cx + inx * 1.75, cz + inz * 1.75, 0.62, 0.62, 0.46, M('SteelMid'), y0=8.82, bevel=0.08, segments=2))
    P.append(sphere('tw_lamp_lens', 0.22, M('NeonBlue'), (cx + inx * 1.78, -(cz + inz * 1.78), 9.05), subdiv=2))
    P.append(cyl('tw_mast', 0.10, 2.60, M('SteelLight'), (cx, -cz, 9.55), axis='z', segments=10, bevel=0.015))
    P.append(gbox('tw_mast_bar', cx, cz, 1.10, 0.10, 0.10, M('SteelLight'), y0=10.15, bevel=0.02))
    P.append(sphere('tw_beacon', 0.18, M('NeonRed'), (cx, -cz, 10.95), subdiv=2))
    for i, hz in enumerate((9.1, 9.8)):
        P.append(gbox(f'tw_mast_tick_{i}', cx, cz, 0.46, 0.46, 0.10, M('SteelMid'), y0=hz, bevel=0.02))
    return P


def skyline_group():
    P = []
    buildings = [
        (-34, -32, 7, 8, 21), (31, -36, 8, 7, 27), (42, -9, 7, 9, 18),
        (-43, 7, 8, 8, 25), (27, 39, 9, 8, 20), (-31, 36, 7, 7, 29),
        (5, -49, 13, 8, 16), (-8, 48, 10, 8, 17), (47, 25, 8, 8, 15),
        (-49, -23, 6, 6, 20),
    ]
    for i, (x, z, w, d, h) in enumerate(buildings):
        P.append(gbox(f'city_{i}', x, z, w, d, h, M('TowerDark'), y0=0.0, bevel=0.12, segments=2))
        P.append(gbox(f'city_roof_{i}', x, z, w * 0.55, d * 0.55, 1.8, M('SteelDark'), y0=h, bevel=0.08))
        # window strips facing the arena
        fx = -1 if x > 0 else 1
        fz = -1 if z > 0 else 1
        if abs(x) > abs(z):
            wx = x + fx * (w / 2 + 0.03)
            for k in range(3):
                P.append(gbox(f'city_win_{i}_{k}', wx, z + (k - 1) * d * 0.28, 0.06, d * 0.13, h * 0.42,
                              M('WindowBlue') if (i + k) % 3 else M('WindowWarm'), y0=h * 0.25 + k * h * 0.09, bevel=0.0))
        else:
            wz = z + fz * (d / 2 + 0.03)
            for k in range(3):
                P.append(gbox(f'city_win_{i}_{k}', x + (k - 1) * w * 0.28, wz, w * 0.13, 0.06, h * 0.42,
                              M('WindowBlue') if (i + k) % 3 else M('WindowWarm'), y0=h * 0.25 + k * h * 0.09, bevel=0.0))
        P.append(sphere(f'city_beacon_{i}', 0.30, M('NeonRed'), (x, -z, h + 2.15), subdiv=1))
        if i in (1, 5, 6):
            P.append(cyl(f'city_spire_{i}', 0.12, 3.4, M('SteelDark'), (x, -z, h + 1.8 + 1.2), axis='z', segments=8))
    return P


# ----------------------------------------------------------------------------
# REACTOR (static base + animated core pieces)
# ----------------------------------------------------------------------------
def build_reactor():
    P = []
    P.append(cyl('ped1', 2.85, 0.28, M('SteelMid'), (0, 0, 0.14), axis='z', segments=8, bevel=0.06, smooth=False))
    P.append(cyl('ped1_top', 2.52, 0.12, M('SteelLight'), (0, 0, 0.34), axis='z', segments=8, bevel=0.04, smooth=False))
    P.append(cyl('ped2', 2.30, 0.28, M('SteelDark'), (0, 0, 0.50), axis='z', segments=8, bevel=0.05, smooth=False))
    P.append(ring('ped_glow', 2.38, 0.055, M('NeonCyan'), (0, 0, 0.665), major_seg=40, minor_seg=8))
    for i in range(8):
        ang = math.radians(22.5 + i * 45)
        P.append(polar_box(f'ped_mark_{i}', 2.66, ang, (0.16, 0.42, 0.04), M('PaintOrange'), y=0.30, bevel=0.015))
    # containment column
    P.append(cyl('col_base', 1.16, 0.55, M('SteelDark'), (0, 0, 0.90), axis='z', segments=12, bevel=0.05))
    P.append(cyl('col_glow', 0.62, 2.24, M('ReactorCore'), (0, 0, 2.29), axis='z', segments=20))
    for k in range(4):
        ang = math.radians(45 + k * 90)
        P.append(polar_box(f'col_pylon_{k}', 1.03, ang, (0.30, 0.36, 2.34), M('SteelMid'), y=2.30, bevel=0.05, segments=2))
        P.append(polar_box(f'col_pylon_glow_{k}', 1.215, ang, (0.045, 0.10, 1.65), M('NeonCyan'), y=2.30, bevel=0.012))
        P.append(polar_box(f'col_pylon_foot_{k}', 1.22, ang, (0.46, 0.52, 0.32), M('SteelDark'), y=0.78, bevel=0.05, segments=2))
        P.append(polar_box(f'col_pylon_cap_{k}', 1.10, ang, (0.40, 0.46, 0.26), M('SteelLight'), y=3.42, bevel=0.05, segments=2))
    for yy in (1.55, 2.45, 3.25):
        P.append(ring(f'col_clamp_{yy}', 1.04, 0.095, M('SteelLight'), (0, 0, yy), major_seg=32, minor_seg=8))
        P.append(ring(f'col_clamp_glow_{yy}', 0.73, 0.03, M('NeonCyan'), (0, 0, yy), major_seg=32, minor_seg=6))
    # upper cap + emitter
    P.append(cyl('cap_main', 1.34, 0.30, M('SteelDark'), (0, 0, 3.58), axis='z', segments=12, bevel=0.05))
    P.append(cyl('cap_top', 0.82, 0.28, M('SteelLight'), (0, 0, 3.86), axis='z', segments=12, bevel=0.05))
    P.append(cyl('emitter', 0.38, 0.24, M('SteelDark'), (0, 0, 4.10), axis='z', segments=16, bevel=0.04))
    P.append(cyl('emitter_glow', 0.29, 0.05, M('ReactorCore'), (0, 0, 4.235), axis='z', segments=16))
    for k in range(4):
        ang = math.radians(45 + k * 90)
        P.append(polar_box(f'cap_fin_{k}', 1.22, ang, (0.36, 0.16, 0.72), M('SteelMid'), y=4.02, bevel=0.04, segments=2))
        P.append(polar_box(f'cap_fin_glow_{k}', 1.42, ang, (0.04, 0.07, 0.46), M('NeonCyan'), y=4.02, bevel=0.012))
    core_base = join_parts('ReactorBase', P)

    # animated pieces
    core = sphere('ReactorCore', 0.58, M('ReactorCore'), (0, 0, 4.86), subdiv=3)
    ra = ring('ReactorRingA', 1.10, 0.055, M('HoloCyan'), (0, 0, 4.86), major_seg=48, minor_seg=8)
    rb = ring('ReactorRingB', 1.42, 0.04, M('NeonCyan'), (0, 0, 4.86), major_seg=48, minor_seg=8)
    beam = cyl('ReactorBeam', 0.15, 16.0, M('BeamCyan'), (0, 0, 12.95), axis='z', segments=14, cap=False, smooth=True)
    return core_base, core, ra, rb, beam


# ----------------------------------------------------------------------------
# FLOOR DECALS
# ----------------------------------------------------------------------------
def build_decals():
    P = []
    # reactor ring paint + ticks
    P.append(ring('floor_ring_orange', 4.02, 0.075, M('PaintOrange'), (0, 0, 0.024), major_seg=64, minor_seg=6))
    P.append(ring('floor_ring_teal', 3.80, 0.035, M('PaintTeal'), (0, 0, 0.024), major_seg=64, minor_seg=6))
    P.append(ring('floor_ring_glow', 4.22, 0.022, M('NeonCyanDim'), (0, 0, 0.028), major_seg=64, minor_seg=6))
    for i in range(16):
        a = math.radians(i * 22.5)
        P.append(polar_box(f'floor_tick_{i}', 4.44, a, (0.44, 0.12, 0.014), M('PaintOrange'), y=0.019, bevel=0.0))
    # lane graphics on four axes
    for axis in ('N', 'S', 'E', 'W'):
        for side in (-1, 1):
            for j in range(6):
                r = 5.95 + j * 2.05
                length = 1.35
                if axis in ('N', 'S'):
                    z = -r if axis == 'N' else r
                    P.append(gbox(f'lane_{axis}_{side}_{j}', side * 2.30, z, 0.095, length, 0.014, M('PaintTeal'), y0=0.017))
                else:
                    x = r if axis == 'E' else -r
                    P.append(gbox(f'lane_{axis}_{side}_{j}', x, side * 2.30, length, 0.095, 0.014, M('PaintTeal'), y0=0.017))
        for j in range(5):
            r = 6.4 + j * 2.35
            if axis in ('N', 'S'):
                z = -r if axis == 'N' else r
                P.append(gbox(f'lane_c_{axis}_{j}', 0, z, 0.13, 0.95, 0.014, M('PaintOrange'), y0=0.018))
            else:
                x = r if axis == 'E' else -r
                P.append(gbox(f'lane_c_{axis}_{j}', x, 0, 0.95, 0.13, 0.014, M('PaintOrange'), y0=0.018))
    # big painted bay markers on empty floor
    for (x, z, mat) in ((-14.0, 14.2, 'PaintOrange'), (14.0, -14.2, 'PaintOrange')):
        P.append(gbox(f'marker_{x}_{z}', x, z, 2.2, 0.14, 0.014, M(mat), y0=0.017))
        P.append(gbox(f'marker_b_{x}_{z}', x, z + 0.42, 1.2, 0.14, 0.014, M(mat), y0=0.017))
    return join_parts('FloorDecals', P)


# ----------------------------------------------------------------------------
# MAIN BUILD
# ----------------------------------------------------------------------------
def build_arena(out_dir):
    start_asset('Arena_ReactorYard')

    # 1. animated reactor core nodes
    reactor_base, core, ring_a, ring_b, beam = build_reactor()
    # tilt rings so they read as orbiting halo rings
    ring_a.rotation_euler = (0.55, 0.25, 0.0)
    ring_b.rotation_euler = (-0.45, 0.55, 0.3)

    # 2. walls and gates
    walls = [
        ('N', 0, -HALF, 0.0, 'GATE 01', '01', 'SECTOR 07', 'REACTOR YARD', M('NeonCyanDim'), M('NeonAmber')),
        ('E', HALF, 0, -math.pi / 2, 'GATE 02', '02', 'BAY 03', 'NO ENTRY', M('NeonCyanDim'), M('NeonOrange')),
        ('S', 0, HALF, math.pi, 'GATE 03', '03', 'SECTOR 07', 'DANGER ZONE', M('NeonCyanDim'), M('NeonOrange')),
        ('W', -HALF, 0, math.pi / 2, 'GATE 04', '04', 'BAY 04', 'HIGH VOLTAGE', M('NeonCyanDim'), M('NeonAmber')),
    ]
    for (tag, gx, gz, ang, label, num, sl, sr, ml, mr) in walls:
        build_wall(tag, gx, gz, ang, label, num, sl, sr, ml, mr)

    # 3. floor + decals
    build_floor()
    build_decals()

    # 4. central pillars + cover clusters
    PP = []
    for px, pz in ((-11.6, -11.6), (11.6, -11.6), (-11.6, 11.6), (11.6, 11.6)):
        PP.extend(pillar_group(px, pz))
    CP = []
    for sx in (-1, 1):
        for sz in (-1, 1):
            bx, bz = sx * 8.2, sz * 9.6
            CP.extend(crate_group(bx, bz, 2.30, 1.70, 'steel', y0=0.0, prefix=f'bigcrate_{sx}_{sz}'))
            # stacked top crate
            CP.extend(crate_group(bx + sx * 0.24, bz - sz * 0.14, 1.12, 0.84, 'orange', y0=1.70, prefix=f'topcrate_{sx}_{sz}'))
            sx2, sz2 = sx * 9.9, sz * 7.45
            CP.extend(crate_group(sx2, sz2, 1.40, 1.15, 'orange', y0=0.0, prefix=f'smallcrate_{sx}_{sz}'))
            # a pressurised canister on top of each small crate
            CP.append(cyl(f'canister_{sx}_{sz}', 0.20, 0.52, M('SteelLight'), (sx2, -sz2, 1.41), axis='z', segments=14, bevel=0.04))
            CP.append(ring(f'canister_band_{sx}_{sz}', 0.205, 0.032, M('PaintOrange'), (sx2, -sz2, 1.28), major_seg=24, minor_seg=8))
            CP.append(cyl(f'canister_cap_{sx}_{sz}', 0.11, 0.09, M('SteelDark'), (sx2, -sz2, 1.70), axis='z', segments=12, bevel=0.02))
    BP = []
    for (bx, bz, ax) in ((0, 6.6, True), (0, -6.6, True), (-6.6, 0, False), (6.6, 0, False)):
        BP.extend(barrier_group(bx, bz, ax))
    GP = []
    GP.extend(generator_group(-14.6, 4.8))
    GP.extend(generator_group(14.6, -4.8))
    props = join_parts('Props', PP + CP + BP + GP)

    # 5. corner towers + skyline
    tw = []
    for tx, tz in ((-19.9, -19.9), (19.9, -19.9), (-19.9, 19.9), (19.9, 19.9)):
        tw.extend(tower_group(tx, tz))
    towers = join_parts('Towers', tw)
    skyline = join_parts('Skyline', skyline_group())

    glb = export_glb('arena_reactor_yard.glb', out_dir)

    # ---------------- layout data for the game (Three.js coords) ----------------
    obstacles = []

    def add_ob(cx, cz, hx, hz, max_y, kind):
        obstacles.append({
            'minX': round(cx - hx, 3), 'maxX': round(cx + hx, 3),
            'minZ': round(cz - hz, 3), 'maxZ': round(cz + hz, 3),
            'minY': 0.0, 'maxY': max_y, 'type': kind,
        })

    add_ob(0, 0, 2.92, 2.92, 5.6, 'reactor')
    for px, pz in ((-11.6, -11.6), (11.6, -11.6), (-11.6, 11.6), (11.6, 11.6)):
        add_ob(px, pz, 1.08, 1.08, 5.8, 'pillar')
    for sx in (-1, 1):
        for sz in (-1, 1):
            add_ob(sx * 8.2, sz * 9.6, 1.15, 1.15, 2.72, 'crate')
            add_ob(sx * 9.9, sz * 7.45, 0.70, 0.70, 1.85, 'crate')
    for (bx, bz, ax) in ((0, 6.6, True), (0, -6.6, True), (-6.6, 0, False), (6.6, 0, False)):
        w = 3.8 if ax else 0.66
        d = 0.66 if ax else 3.8
        add_ob(bx, bz, w / 2 + 0.09, d / 2 + 0.09, 1.20, 'barrier')
    add_ob(-14.6, 4.8, 1.24, 1.84, 2.44, 'generator')
    add_ob(14.6, -4.8, 1.24, 1.84, 2.44, 'generator')

    layout = {
        'name': 'Reactor Yard',
        'sector': 'Sector 07',
        'half': HALF,
        'viewHalf': 20.5,
        'bounds': {'minX': -BOUND, 'maxX': BOUND, 'minZ': -BOUND, 'maxZ': BOUND},
        'playerStart': {'x': 0.0, 'z': 13.8, 'yaw': 0.0},
        'spawnPoints': [
            {'id': 'N', 'x': 0.0, 'z': -16.8},
            {'id': 'E', 'x': 16.8, 'z': 0.0},
            {'id': 'S', 'x': 0.0, 'z': 16.8},
            {'id': 'W', 'x': -16.8, 'z': 0.0},
        ],
        'gates': [
            {'id': 'N', 'x': 0.0, 'z': -HALF, 'angle': 0.0},
            {'id': 'E', 'x': HALF, 'z': 0.0, 'angle': -math.pi / 2},
            {'id': 'S', 'x': 0.0, 'z': HALF, 'angle': math.pi},
            {'id': 'W', 'x': -HALF, 'z': 0.0, 'angle': math.pi / 2},
        ],
        'pickupSpawns': [
            {'type': 'health', 'x': -14.6, 'z': 10.8},
            {'type': 'ammo', 'x': 14.6, 'z': -10.8},
        ],
        'obstacles': obstacles,
        'reactor': {'x': 0.0, 'z': 0.0, 'coreY': 4.86},
        'towerLights': [
            {'x': -18.2, 'y': 9.15, 'z': -18.2},
            {'x': 18.2, 'y': 9.15, 'z': -18.2},
            {'x': -18.2, 'y': 9.15, 'z': 18.2},
            {'x': 18.2, 'y': 9.15, 'z': 18.2},
        ],
    }
    return glb, layout
