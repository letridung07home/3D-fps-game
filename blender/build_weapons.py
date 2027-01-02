"""First-person weapon models: VK-9 Pulse Rifle and M12 Breacher."""
import math
import vl_lib as L
from vl_lib import M, box, cyl, sphere, ring, empty, join_parts, parent_to, start_asset, export_glb


def build_rifle(out_dir):
    start_asset('Rifle_VK9')
    root = empty('RifleRoot')
    P = []

    # ---- receiver ----
    P.append(box('recv_main', (0.086, 0.46, 0.13), M('GunMetalDark'), (0, 0.11, 0.055), bevel=0.018, segments=2))
    P.append(box('recv_upper', (0.094, 0.30, 0.06), M('GunMetalMid'), (0, 0.13, 0.125), bevel=0.014, segments=2))
    P.append(box('recv_front', (0.092, 0.13, 0.10), M('GunMetalMid'), (0, 0.315, 0.065), bevel=0.012, segments=2))
    for s in (-1, 1):
        P.append(box(f'recv_plate_{s}', (0.012, 0.26, 0.078), M('GunMetalMid'), (s * 0.048, 0.11, 0.055), bevel=0.006, segments=2))
        P.append(box(f'recv_cyan_{s}', (0.008, 0.17, 0.012), M('GunAccentCyan'), (s * 0.056, 0.12, 0.092), bevel=0.003))
        P.append(box(f'recv_cyan2_{s}', (0.008, 0.035, 0.01), M('GunAccentCyan'), (s * 0.056, 0.255, 0.065), bevel=0.002))
        # circular energy cell on each flank
        P.append(ring(f'cell_ring_{s}', 0.043, 0.011, M('GunMetalLight'), (s * 0.055, 0.04, 0.06), rot=(0, math.pi / 2, 0), major_seg=24, minor_seg=8))
        P.append(cyl(f'cell_core_{s}', 0.033, 0.022, M('GunAccentCyan'), (s * 0.055, 0.04, 0.06), axis='x', segments=16))
        # selector lever
        P.append(cyl(f'selector_{s}', 0.014, 0.022, M('GunMetalLight'), (s * 0.054, -0.035, 0.02), axis='x', segments=10, bevel=0.003))
        P.append(box(f'selector_dot_{s}', (0.01, 0.016, 0.012), M('GunAccentOrange'), (s * 0.06, -0.055, 0.028), bevel=0.002))
        # rivets
        for ry, rz in ((0.24, 0.02), (0.05, 0.025), (0.14, 0.115)):
            P.append(cyl(f'rivet_{s}_{ry}_{rz}', 0.009, 0.014, M('GunMetalLight'), (s * 0.054, ry, rz), axis='x', segments=8))
    P.append(box('top_rail', (0.034, 0.44, 0.026), M('GunMetalDark'), (0, 0.115, 0.17), bevel=0.005))
    for i in range(8):
        P.append(box(f'rail_tooth_{i}', (0.037, 0.024, 0.014), M('GunMetalMid'), (0, -0.07 + i * 0.055, 0.185), bevel=0.003))
    # ejection port (right side)
    P.append(box('eject_port', (0.014, 0.10, 0.045), M('GunMetalDark'), (0.049, 0.235, 0.085), bevel=0.004))
    P.append(box('eject_glow', (0.008, 0.07, 0.016), M('GunAccentCyan'), (0.058, 0.235, 0.085), bevel=0.002))
    # mag well housing
    P.append(box('mag_well', (0.076, 0.13, 0.05), M('GunMetalDark'), (0, 0.155, -0.022), bevel=0.012, segments=2))

    # ---- handguard + barrel ----
    P.append(cyl('shroud', 0.054, 0.32, M('GunMetalMid'), (0, 0.50, 0.066), axis='y', segments=8, bevel=0.012, smooth=False))
    P.append(box('shroud_top', (0.07, 0.30, 0.03), M('GunMetalDark'), (0, 0.50, 0.118), bevel=0.008))
    for s in (-1, 1):
        P.append(box(f'shroud_plate_{s}', (0.014, 0.22, 0.052), M('GunMetalMid'), (s * 0.055, 0.515, 0.07), bevel=0.006, segments=2))
        P.append(box(f'shroud_paint_{s}', (0.014, 0.12, 0.04), M('GunPaintOrange'), (s * 0.058, 0.43, 0.08), bevel=0.004))
        for j, vy in enumerate((0.505, 0.55, 0.595)):
            P.append(box(f'vent_{s}_{j}', (0.009, 0.03, 0.012), M('GunAccentCyan'), (s * 0.063, vy, 0.055), bevel=0.002))
    P.append(box('under_rail', (0.058, 0.27, 0.042), M('GunMetalDark'), (0, 0.49, 0.004), bevel=0.012, segments=2))
    P.append(box('under_strip', (0.018, 0.19, 0.009), M('GunAccentCyan'), (0, 0.495, -0.02), bevel=0.002))
    P.append(cyl('barrel', 0.025, 0.26, M('GunMetalDark'), (0, 0.67, 0.066), axis='y', segments=12))
    P.append(cyl('muzzle_brake', 0.044, 0.115, M('GunMetalMid'), (0, 0.80, 0.066), axis='y', segments=8, bevel=0.010, smooth=False))
    for i, my in enumerate((0.762, 0.80, 0.838)):
        P.append(box(f'muzzle_slot_{i}', (0.098, 0.022, 0.024), M('GunMetalDark'), (0, my, 0.073), bevel=0.004))
    P.append(cyl('muzzle_glow', 0.033, 0.014, M('GunAccentCyan'), (0, 0.864, 0.066), axis='y', segments=16))
    P.append(box('front_post', (0.024, 0.03, 0.036), M('GunMetalMid'), (0, 0.615, 0.145), bevel=0.004))

    # ---- stock ----
    P.append(box('stock_top', (0.064, 0.34, 0.062), M('GunMetalDark'), (0, -0.255, 0.102), bevel=0.014, segments=2))
    P.append(box('stock_low', (0.05, 0.28, 0.042), M('GunMetalDark'), (0, -0.24, -0.006), rot=(0.06, 0, 0), bevel=0.010, segments=2))
    P.append(box('stock_strut', (0.044, 0.16, 0.034), M('GunMetalMid'), (0, -0.325, 0.05), rot=(0.55, 0, 0), bevel=0.008))
    P.append(box('buttplate', (0.078, 0.06, 0.28), M('GunMetalMid'), (0, -0.44, 0.035), bevel=0.016, segments=2))
    P.append(box('buttpad', (0.082, 0.028, 0.27), M('GunPolymer'), (0, -0.481, 0.035), bevel=0.010, segments=2))
    P.append(box('cheek_pad', (0.07, 0.19, 0.05), M('GunPolymer'), (0, -0.265, 0.147), bevel=0.016, segments=2))
    for s in (-1, 1):
        P.append(box(f'cheek_strip_{s}', (0.01, 0.10, 0.010), M('GunAccentCyan'), (s * 0.037, -0.255, 0.152), bevel=0.002))
        P.append(box(f'stock_paint_{s}', (0.012, 0.10, 0.032), M('GunPaintOrange'), (s * 0.036, -0.20, 0.10), bevel=0.004))
        P.append(box(f'stock_glow_{s}', (0.012, 0.035, 0.022), M('GunAccentCyan'), (s * 0.036, -0.375, 0.095), bevel=0.003))

    # ---- grip + trigger ----
    P.append(box('grip', (0.054, 0.072, 0.175), M('GunPolymer'), (0, -0.048, -0.088), rot=(-0.30, 0, 0), bevel=0.016, segments=2))
    for s in (-1, 1):
        P.append(box(f'grip_glow_{s}', (0.01, 0.03, 0.062), M('GunAccentCyan'), (s * 0.028, -0.05, -0.088), rot=(-0.30, 0, 0), bevel=0.003))
    P.append(box('grip_cap', (0.058, 0.08, 0.026), M('GunMetalMid'), (0, -0.074, -0.171), rot=(-0.30, 0, 0), bevel=0.006))
    P.append(box('trigger_guard_b', (0.042, 0.075, 0.012), M('GunMetalDark'), (0, 0.025, -0.07), bevel=0.004))
    P.append(box('trigger_guard_f', (0.042, 0.012, 0.068), M('GunMetalDark'), (0, 0.065, -0.038), bevel=0.004))
    P.append(box('trigger', (0.012, 0.016, 0.045), M('GunMetalLight'), (0, 0.028, -0.032), rot=(-0.25, 0, 0), bevel=0.004))

    # ---- foregrip ----
    P.append(box('foregrip', (0.048, 0.06, 0.125), M('GunPolymer'), (0, 0.505, -0.066), rot=(-0.12, 0, 0), bevel=0.016, segments=2))
    P.append(box('foregrip_cap', (0.052, 0.066, 0.024), M('GunMetalMid'), (0, 0.497, -0.13), rot=(-0.12, 0, 0), bevel=0.006))
    P.append(box('hand_stop', (0.056, 0.032, 0.042), M('GunMetalMid'), (0, 0.405, -0.035), bevel=0.008))

    # ---- holo sight ----
    P.append(box('sight_base', (0.062, 0.15, 0.032), M('GunMetalDark'), (0, 0.075, 0.198), bevel=0.008, segments=2))
    for s in (-1, 1):
        P.append(box(f'sight_post_{s}', (0.018, 0.058, 0.092), M('GunMetalMid'), (s * 0.05, 0.075, 0.252), bevel=0.005, segments=2))
        P.append(box(f'sight_wing_{s}', (0.028, 0.08, 0.022), M('GunMetalMid'), (s * 0.06, 0.06, 0.294), rot=(0, -s * 0.45, 0), bevel=0.005))
    P.append(box('sight_top', (0.118, 0.058, 0.018), M('GunMetalMid'), (0, 0.075, 0.301), bevel=0.006))
    P.append(box('holo_glass', (0.075, 0.004, 0.07), M('HoloGlass'), (0, 0.052, 0.257)))
    P.append(box('holo_dot', (0.012, 0.006, 0.012), M('GunScreenCyan'), (0, 0.055, 0.257)))
    P.append(box('holo_tick_l', (0.022, 0.005, 0.005), M('GunScreenCyan'), (-0.027, 0.055, 0.257)))
    P.append(box('holo_tick_r', (0.022, 0.005, 0.005), M('GunScreenCyan'), (0.027, 0.055, 0.257)))
    P.append(box('holo_chevron', (0.018, 0.005, 0.006), M('GunScreenCyan'), (0, 0.055, 0.238)))
    P.append(box('sight_side_paint_l', (0.006, 0.06, 0.02), M('GunPaintWhite'), (-0.06, 0.04, 0.205), bevel=0.002))

    body = join_parts('RifleBody', P)
    parent_to(body, root)

    # ---- magazine (separate, animates on reload) ----
    MP = []
    MP.append(box('mag_main', (0.05, 0.115, 0.26), M('GunMetalMid'), (0, 0.012, -0.122), rot=(0.18, 0, 0), bevel=0.014, segments=2))
    MP.append(box('mag_base', (0.06, 0.13, 0.034), M('GunMetalDark'), (0, 0.048, -0.247), rot=(0.18, 0, 0), bevel=0.008, segments=2))
    for s in (-1, 1):
        MP.append(box(f'mag_window_{s}', (0.011, 0.034, 0.12), M('GunAccentCyan'), (s * 0.027, 0.017, -0.105), rot=(0.18, 0, 0), bevel=0.003))
    for i, rz in enumerate((-0.045, -0.085)):
        MP.append(box(f'mag_ridge_{i}', (0.054, 0.03, 0.012), M('GunMetalDark'), (0, 0.004 + i * 0.016, rz), rot=(0.18, 0, 0), bevel=0.003))
    MP.append(box('mag_tab', (0.03, 0.04, 0.02), M('GunAccentOrange'), (0, 0.056, -0.25), rot=(0.18, 0, 0), bevel=0.004))
    mag = join_parts('Mag', MP)
    parent_to(mag, root, loc=(0, 0.155, -0.004))

    # ---- charging handle ----
    CP = []
    CP.append(box('charge_base', (0.03, 0.058, 0.026), M('GunMetalMid'), (0, 0, 0), bevel=0.006, segments=2))
    CP.append(cyl('charge_tip', 0.016, 0.032, M('GunAccentCyan'), (-0.012, 0, 0), axis='x', segments=10, bevel=0.003))
    CP.append(box('charge_grip', (0.022, 0.02, 0.036), M('GunMetalDark'), (-0.03, 0, 0), bevel=0.005))
    charge = join_parts('ChargeHandle', CP)
    parent_to(charge, root, loc=(0, 0.27, 0.108))

    # ---- anchors ----
    empty('Muzzle', (0, 0.885, 0.066), parent=root)
    empty('SightAnchor', (0, 0.055, 0.257), parent=root)

    return export_glb('weapon_rifle.glb', out_dir)


def build_shotgun(out_dir):
    start_asset('Shotgun_M12')
    root = empty('ShotgunRoot')
    P = []

    # ---- receiver ----
    P.append(box('recv_main', (0.10, 0.40, 0.17), M('GunMetalDark'), (0, 0.05, 0.07), bevel=0.022, segments=2))
    P.append(box('recv_top', (0.082, 0.24, 0.06), M('GunMetalMid'), (0, 0.06, 0.165), bevel=0.014, segments=2))
    P.append(box('recv_lower', (0.084, 0.16, 0.07), M('GunMetalDark'), (0, 0.02, -0.002), bevel=0.016, segments=2))
    for s in (-1, 1):
        P.append(box(f'recv_plate_{s}', (0.014, 0.27, 0.105), M('GunMetalMid'), (s * 0.055, 0.06, 0.07), bevel=0.008, segments=2))
        P.append(box(f'recv_paint_{s}', (0.012, 0.11, 0.052), M('GunPaintOrange'), (s * 0.062, 0.115, 0.055), bevel=0.004))
        P.append(box(f'recv_glow_{s}', (0.009, 0.11, 0.012), M('GunAccentOrange'), (s * 0.063, -0.005, 0.108), bevel=0.002))
        for ry in (-0.03, 0.20):
            P.append(cyl(f'recv_bolt_{s}_{ry}', 0.011, 0.012, M('GunMetalLight'), (s * 0.062, ry, 0.095), axis='x', segments=8))
    # ejection port
    P.append(box('eject_port', (0.014, 0.12, 0.055), M('GunMetalDark'), (0.057, 0.205, 0.085), bevel=0.004))
    P.append(box('eject_glow', (0.008, 0.08, 0.02), M('GunAccentOrange'), (0.063, 0.205, 0.085), bevel=0.002))

    # ---- barrel shroud + barrel ----
    P.append(cyl('shroud', 0.070, 0.42, M('GunMetalMid'), (0, 0.45, 0.095), axis='y', segments=8, bevel=0.014, smooth=False))
    P.append(box('shroud_top', (0.048, 0.44, 0.032), M('GunMetalDark'), (0, 0.44, 0.175), bevel=0.008, segments=2))
    for s in (-1, 1):
        P.append(box(f'heat_shield_{s}', (0.016, 0.25, 0.075), M('GunMetalLight'), (s * 0.072, 0.43, 0.095), bevel=0.008, segments=2))
        P.append(box(f'heat_paint_{s}', (0.014, 0.07, 0.045), M('GunPaintOrange'), (s * 0.078, 0.355, 0.095), bevel=0.004))
        P.append(cyl(f'shield_bolt_{s}', 0.012, 0.014, M('GunMetalDark'), (s * 0.078, 0.52, 0.09), axis='x', segments=8))
    for i, vy in enumerate((0.33, 0.40, 0.47, 0.54)):
        P.append(box(f'vent_dark_{i}', (0.152, 0.028, 0.034), M('GunMetalDark'), (0, vy, 0.10), bevel=0.005))
    for i, vy in enumerate((0.365, 0.435, 0.505)):
        P.append(box(f'vent_glow_{i}', (0.146, 0.012, 0.016), M('GunAccentOrange'), (0, vy, 0.108), bevel=0.002))
    P.append(box('barrel_block', (0.074, 0.15, 0.052), M('GunMetalDark'), (0, 0.275, 0.008), bevel=0.012, segments=2))

    # magazine tube under the barrel
    P.append(cyl('mag_tube', 0.034, 0.47, M('GunMetalDark'), (0, 0.565, 0.012), axis='y', segments=12, bevel=0.004))
    P.append(cyl('tube_cap', 0.042, 0.046, M('GunMetalMid'), (0, 0.812, 0.012), axis='y', segments=12, bevel=0.008))
    P.append(box('barrel_clamp', (0.152, 0.045, 0.068), M('GunMetalMid'), (0, 0.735, 0.052), bevel=0.01, segments=2))

    # main barrel + chunky muzzle
    P.append(cyl('barrel', 0.043, 0.17, M('GunMetalDark'), (0, 0.72, 0.095), axis='y', segments=12))
    P.append(cyl('muzzle_block', 0.074, 0.13, M('GunMetalDark'), (0, 0.78, 0.095), axis='y', segments=8, bevel=0.012, smooth=False))
    for i, vy in enumerate((0.752, 0.792, 0.828)):
        P.append(box(f'muzzle_cut_{i}', (0.15, 0.022, 0.026), M('GunMetalDark'), (0, vy, 0.10), bevel=0.004))
    P.append(cyl('muzzle_ring', 0.052, 0.022, M('GunAccentOrange'), (0, 0.85, 0.095), axis='y', segments=16))
    P.append(cyl('muzzle_bore', 0.038, 0.014, M('GunMetalDark'), (0, 0.86, 0.095), axis='y', segments=12))

    # ---- stock ----
    P.append(box('stock_body', (0.078, 0.35, 0.16), M('GunMetalDark'), (0, -0.30, 0.055), rot=(0.04, 0, 0), bevel=0.024, segments=2))
    P.append(box('cheek_pad', (0.082, 0.20, 0.055), M('GunPolymer'), (0, -0.285, 0.15), bevel=0.018, segments=2))
    P.append(box('buttplate', (0.086, 0.055, 0.24), M('GunMetalMid'), (0, -0.47, 0.03), bevel=0.016, segments=2))
    P.append(box('buttpad', (0.09, 0.028, 0.23), M('GunPolymer'), (0, -0.508, 0.03), bevel=0.012, segments=2))
    for s in (-1, 1):
        P.append(box(f'stock_plate_{s}', (0.012, 0.16, 0.075), M('GunMetalMid'), (s * 0.043, -0.29, 0.06), bevel=0.006, segments=2))
        P.append(box(f'stock_paint_{s}', (0.012, 0.055, 0.032), M('GunPaintOrange'), (s * 0.05, -0.335, 0.06), bevel=0.004))
        P.append(box(f'stock_glow_{s}', (0.01, 0.04, 0.01), M('GunAccentOrange'), (s * 0.05, -0.235, 0.06), bevel=0.002))
    # side saddle shell holder (left side)
    P.append(box('saddle_base', (0.014, 0.215, 0.095), M('GunMetalDark'), (-0.058, 0.005, 0.078), bevel=0.005))
    for i, sy in enumerate((-0.06, 0.0, 0.06)):
        P.append(cyl(f'saddle_shell_{i}', 0.021, 0.075, M('GunShellRed'), (-0.071, sy, 0.083), axis='y', segments=12, bevel=0.003))
        P.append(cyl(f'saddle_brass_{i}', 0.022, 0.024, M('GunBrass'), (-0.071, sy - 0.046, 0.083), axis='y', segments=12, bevel=0.003))

    # ---- grip + trigger ----
    P.append(box('grip', (0.06, 0.078, 0.18), M('GunPolymer'), (0, -0.088, -0.095), rot=(-0.32, 0, 0), bevel=0.018, segments=2))
    for s in (-1, 1):
        P.append(box(f'grip_paint_{s}', (0.012, 0.028, 0.075), M('GunPaintOrange'), (s * 0.031, -0.092, -0.10), rot=(-0.32, 0, 0), bevel=0.003))
    P.append(box('grip_cap', (0.064, 0.086, 0.026), M('GunMetalMid'), (0, -0.121, -0.181), rot=(-0.32, 0, 0), bevel=0.006))
    P.append(box('trigger_guard_b', (0.05, 0.085, 0.014), M('GunMetalDark'), (0, 0.0, -0.072), bevel=0.004))
    P.append(box('trigger_guard_f', (0.05, 0.014, 0.072), M('GunMetalDark'), (0, 0.045, -0.04), bevel=0.004))
    P.append(box('trigger', (0.014, 0.018, 0.05), M('GunMetalLight'), (0, 0.005, -0.035), rot=(-0.25, 0, 0), bevel=0.004))

    # ---- sights ----
    P.append(box('rear_rail', (0.06, 0.10, 0.035), M('GunMetalDark'), (0, 0.08, 0.205), bevel=0.008, segments=2))
    for s in (-1, 1):
        P.append(box(f'rear_wing_{s}', (0.018, 0.052, 0.08), M('GunMetalMid'), (s * 0.052, 0.085, 0.256), bevel=0.006, segments=2))
    P.append(ring('ghost_ring', 0.036, 0.009, M('GunMetalLight'), (0, 0.115, 0.254), rot=(math.pi / 2, 0, 0), major_seg=24, minor_seg=8))
    P.append(box('rear_glow', (0.012, 0.008, 0.012), M('GunAccentOrange'), (0, 0.14, 0.322), bevel=0.002))
    P.append(box('front_base', (0.03, 0.055, 0.028), M('GunMetalDark'), (0, 0.735, 0.198), bevel=0.005))
    P.append(box('front_post', (0.018, 0.024, 0.055), M('GunMetalDark'), (0, 0.735, 0.232), bevel=0.004))
    P.append(box('front_bead', (0.024, 0.024, 0.022), M('GunAccentOrange'), (0, 0.735, 0.264), bevel=0.005))
    for s in (-1, 1):
        P.append(box(f'front_wing_{s}', (0.012, 0.04, 0.05), M('GunMetalMid'), (s * 0.032, 0.735, 0.235), bevel=0.004))

    body = join_parts('ShotgunBody', P)
    parent_to(body, root)

    # ---- pump fore-end (separate for the pump action) ----
    PP = []
    PP.append(box('pump_body', (0.108, 0.20, 0.10), M('GunPolymer'), (0, 0, 0), bevel=0.024, segments=2))
    for s in (-1, 1):
        for j, py in enumerate((-0.062, 0.0, 0.062)):
            PP.append(box(f'pump_rib_{s}_{j}', (0.014, 0.034, 0.086), M('GunMetalMid'), (s * 0.056, py, 0), bevel=0.005))
        PP.append(box(f'pump_band_side_{s}', (0.016, 0.024, 0.092), M('GunPaintOrange'), (s * 0.055, 0.092, 0), bevel=0.004))
    PP.append(box('pump_band_top', (0.086, 0.024, 0.014), M('GunPaintOrange'), (0, 0.092, 0.049), bevel=0.004))
    PP.append(box('pump_band_bot', (0.086, 0.024, 0.014), M('GunPaintOrange'), (0, 0.092, -0.049), bevel=0.004))
    PP.append(box('pump_glow', (0.06, 0.026, 0.012), M('GunAccentOrange'), (0, -0.03, -0.054), bevel=0.003))
    pump = join_parts('Pump', PP)
    parent_to(pump, root, loc=(0, 0.54, 0.02))

    empty('Muzzle', (0, 0.875, 0.095), parent=root)
    empty('SightAnchor', (0, 0.115, 0.254), parent=root)

    return export_glb('weapon_shotgun.glb', out_dir)
