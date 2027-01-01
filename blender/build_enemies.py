"""Hostile machines and pickups for VOIDLINE."""
import math
import vl_lib as L
from vl_lib import M, box, cyl, sphere, ring, empty, join_parts, parent_to, start_asset, export_glb


# ============================================================================
# STALKER - fast melee hunter, hunched raptor silhouette with plasma blades
# ============================================================================
def build_stalker(out_dir):
    start_asset('Enemy_Stalker')
    root = empty('StalkerRoot')

    # ---------------- torso (local pivot at hip height) ----------------
    P = []
    P.append(box('pelvis', (0.44, 0.36, 0.22), M('EnemyMetal'), (0, -0.02, -0.10), bevel=0.055, segments=2))
    P.append(box('waist', (0.36, 0.32, 0.20), M('EnemyDark'), (0, 0.02, 0.02), bevel=0.05, segments=2))
    P.append(box('chest', (0.62, 0.52, 0.40), M('EnemyMetal'), (0, 0.07, 0.18), rot=(-0.12, 0, 0), bevel=0.075, segments=2))
    P.append(box('carapace', (0.66, 0.56, 0.12), M('EnemyPanel'), (0, 0.07, 0.385), rot=(-0.16, 0, 0), bevel=0.045, segments=2))
    P.append(box('back_plate', (0.50, 0.18, 0.32), M('EnemyPanel'), (0, -0.22, 0.22), rot=(-0.08, 0, 0), bevel=0.05, segments=2))
    for s in (-1, 1):
        P.append(box(f'chest_plate_{s}', (0.24, 0.16, 0.30), M('EnemyPanel'), (s * 0.21, 0.27, 0.20), rot=(-0.12, 0, s * 0.14), bevel=0.04, segments=2))
        P.append(box(f'chest_stripe_{s}', (0.065, 0.03, 0.22), M('EnemyOrange'), (s * 0.255, 0.352, 0.21), rot=(-0.12, 0, s * 0.12), bevel=0.008))
        P.append(box(f'chest_slit_{s}', (0.028, 0.03, 0.10), M('EnemyRedDim'), (s * 0.105, 0.352, 0.23), rot=(-0.12, 0, 0), bevel=0.006))
    P.append(sphere('chest_core', 0.095, M('EnemyRed'), (0, 0.33, 0.18), subdiv=2))
    P.append(ring('core_ring', 0.125, 0.028, M('EnemyMetal'), (0, 0.315, 0.18), rot=(math.pi / 2, 0, 0), major_seg=24, minor_seg=8))
    P.append(box('neck', (0.22, 0.22, 0.16), M('EnemyDark'), (0, 0.30, 0.38), rot=(-0.15, 0, 0), bevel=0.04, segments=2))
    # dorsal blades + exhaust stacks
    P.append(box('dorsal_1', (0.055, 0.26, 0.20), M('EnemyPanel'), (0, -0.12, 0.46), rot=(-0.35, 0, 0), bevel=0.02, segments=2))
    P.append(box('dorsal_2', (0.045, 0.22, 0.16), M('EnemyOrange'), (0, -0.24, 0.36), rot=(-0.50, 0, 0), bevel=0.016, segments=2))
    for s in (-1, 1):
        P.append(cyl(f'exhaust_{s}', 0.060, 0.36, M('EnemyMetal'), (s * 0.19, -0.30, 0.36), rot=(0.35, 0, 0), axis='z', segments=10, bevel=0.012))
        P.append(cyl(f'exhaust_glow_{s}', 0.050, 0.035, M('EnemyRed'), (s * 0.19, -0.363, 0.527), rot=(0.35, 0, 0), axis='z', segments=10))
        P.append(sphere(f'shoulder_mount_{s}', 0.14, M('EnemyMetal'), (s * 0.36, 0.12, 0.22), subdiv=1))
    torso = join_parts('Torso', P)
    parent_to(torso, root, loc=(0, 0, 1.02))

    # ---------------- head ----------------
    H = []
    H.append(sphere('neck_joint', 0.10, M('EnemyDark'), (0, 0, 0), subdiv=1))
    H.append(box('skull', (0.30, 0.38, 0.19), M('EnemyMetal'), (0, 0.08, 0.01), bevel=0.045, segments=2))
    H.append(box('crest_cap', (0.24, 0.30, 0.07), M('EnemyPanel'), (0, 0.05, 0.125), rot=(-0.10, 0, 0), bevel=0.025, segments=2))
    H.append(box('snout', (0.22, 0.24, 0.12), M('EnemyPanel'), (0, 0.32, -0.03), bevel=0.035, segments=2))
    H.append(box('visor', (0.27, 0.035, 0.06), M('EnemyRed'), (0, 0.268, 0.02), bevel=0.01, segments=2))
    H.append(box('brow', (0.30, 0.16, 0.05), M('EnemyMetal'), (0, 0.19, 0.108), rot=(0.15, 0, 0), bevel=0.02, segments=2))
    for s in (-1, 1):
        H.append(box(f'cheek_light_{s}', (0.05, 0.03, 0.04), M('EnemyRedDim'), (s * 0.148, 0.215, 0.0), bevel=0.008))
        H.append(box(f'mandible_{s}', (0.045, 0.22, 0.055), M('EnemyMetal'), (s * 0.095, 0.36, -0.10), rot=(0.2, 0, -s * 0.25), bevel=0.012))
        H.append(box(f'mandible_tip_{s}', (0.04, 0.07, 0.045), M('EnemyOrange'), (s * 0.062, 0.46, -0.075), rot=(0.2, 0, -s * 0.25), bevel=0.01))
        H.append(cyl(f'antenna_{s}', 0.011, 0.26, M('EnemyMetal'), (s * 0.11, -0.10, 0.18), rot=(-0.35, 0, s * 0.15), axis='z', segments=6))
        H.append(sphere(f'antenna_tip_{s}', 0.025, M('EnemyRed'), (s * 0.132, -0.172, 0.30), subdiv=1))
    H.append(box('head_fin', (0.055, 0.30, 0.11), M('EnemyPanel'), (0, 0.0, 0.16), rot=(-0.25, 0, 0), bevel=0.02, segments=2))
    H.append(box('head_fin_tip', (0.028, 0.12, 0.05), M('EnemyOrange'), (0, -0.02, 0.214), rot=(-0.25, 0, 0), bevel=0.01))
    head = join_parts('Head', H)
    parent_to(head, torso, loc=(0, 0.38, 0.30))

    # ---------------- blade arms ----------------
    arms = []
    for s, tag in ((-1, 'L'), (1, 'R')):
        A = []
        A.append(sphere(f'shoulder_{tag}', 0.13, M('EnemyMetal'), (0, 0, 0), subdiv=2))
        A.append(box(f'pauldron_{tag}', (0.24, 0.28, 0.13), M('EnemyPanel'), (s * 0.05, 0, 0.11), bevel=0.045, segments=2))
        A.append(box(f'pauldron_paint_{tag}', (0.15, 0.16, 0.035), M('EnemyOrange'), (s * 0.075, 0, 0.188), bevel=0.01))
        A.append(box(f'upper_arm_{tag}', (0.14, 0.16, 0.36), M('EnemyMetal'), (0, 0.07, -0.17), rot=(0.42, 0, 0), bevel=0.04, segments=2))
        A.append(box(f'upper_arm_plate_{tag}', (0.16, 0.12, 0.22), M('EnemyPanel'), (s * 0.01, 0.075, -0.17), rot=(0.42, 0, 0), bevel=0.03, segments=2))
        A.append(box(f'upper_arm_stripe_{tag}', (0.02, 0.06, 0.16), M('EnemyOrange'), (s * 0.078, 0.09, -0.16), rot=(0.42, 0, 0), bevel=0.005))
        A.append(sphere(f'elbow_{tag}', 0.088, M('EnemyMetal'), (0, 0.15, -0.335), subdiv=2))
        A.append(box(f'forearm_{tag}', (0.125, 0.14, 0.27), M('EnemyPanel'), (0, 0.24, -0.37), rot=(1.15, 0, 0), bevel=0.03, segments=2))
        A.append(box(f'forearm_glow_{tag}', (0.02, 0.03, 0.12), M('EnemyRedDim'), (s * 0.07, 0.24, -0.37), rot=(1.15, 0, 0), bevel=0.005))
        A.append(box(f'blade_{tag}', (0.05, 0.72, 0.10), M('EnemyMetal'), (0, 0.62, -0.355), rot=(-0.12, 0, 0), bevel=0.022, segments=2))
        A.append(box(f'blade_edge_{tag}', (0.02, 0.60, 0.028), M('EnemyRed'), (0, 0.64, -0.302), rot=(-0.12, 0, 0), bevel=0.005))
        for j, sy in enumerate((0.44, 0.58, 0.72)):
            A.append(box(f'serration_{tag}_{j}', (0.034, 0.065, 0.04), M('EnemyMetal'), (0, sy, -0.278), rot=(-0.12, 0, 0), bevel=0.01))
        arm = join_parts(f'Arm_{tag}', A)
        parent_to(arm, torso, loc=(s * 0.42, 0.14, 0.22))
        arms.append(arm)

    # ---------------- digitigrade legs ----------------
    for s, tag in ((-1, 'L'), (1, 'R')):
        Lp = []
        Lp.append(sphere(f'hip_{tag}', 0.125, M('EnemyMetal'), (0, 0, 0), subdiv=2))
        Lp.append(box(f'thigh_{tag}', (0.19, 0.25, 0.40), M('EnemyPanel'), (0, 0.065, -0.19), rot=(0.34, 0, 0), bevel=0.045, segments=2))
        Lp.append(box(f'thigh_armor_{tag}', (0.20, 0.13, 0.27), M('EnemyMetal'), (0, 0.10, -0.17), rot=(0.34, 0, 0), bevel=0.035, segments=2))
        Lp.append(box(f'thigh_stripe_{tag}', (0.022, 0.05, 0.18), M('EnemyOrange'), (s * 0.10, 0.07, -0.19), rot=(0.34, 0, 0), bevel=0.005))
        Lp.append(sphere(f'knee_{tag}', 0.105, M('EnemyMetal'), (0, 0.185, -0.365), subdiv=2))
        Lp.append(box(f'knee_cap_{tag}', (0.14, 0.09, 0.12), M('EnemyOrange'), (0, 0.258, -0.365), bevel=0.03, segments=2))
        Lp.append(box(f'shin_{tag}', (0.15, 0.19, 0.42), M('EnemyMetal'), (0, 0.075, -0.56), rot=(-0.35, 0, 0), bevel=0.04, segments=2))
        Lp.append(box(f'shin_plate_{tag}', (0.16, 0.07, 0.28), M('EnemyPanel'), (0, 0.14, -0.56), rot=(-0.35, 0, 0), bevel=0.025, segments=2))
        Lp.append(box(f'shin_vent_{tag}', (0.025, 0.02, 0.10), M('EnemyRed'), (s * 0.082, 0.06, -0.54), rot=(-0.35, 0, 0), bevel=0.005))
        Lp.append(sphere(f'ankle_{tag}', 0.09, M('EnemyMetal'), (0, 0.0, -0.77), subdiv=1))
        Lp.append(box(f'foot_{tag}', (0.21, 0.44, 0.13), M('EnemyMetal'), (0, 0.12, -0.885), bevel=0.04, segments=2))
        Lp.append(box(f'toe_{tag}', (0.17, 0.24, 0.09), M('EnemyPanel'), (0, 0.39, -0.905), bevel=0.03, segments=2))
        Lp.append(box(f'heel_{tag}', (0.09, 0.16, 0.10), M('EnemyMetal'), (0, -0.08, -0.88), rot=(-0.3, 0, 0), bevel=0.025))
        Lp.append(box(f'toe_glow_{tag}', (0.10, 0.06, 0.02), M('EnemyRedDim'), (0, 0.425, -0.866), bevel=0.005))
        leg = join_parts(f'Leg_{tag}', Lp)
        parent_to(leg, torso, loc=(s * 0.24, -0.02, -0.06))

    # ---------------- tail ----------------
    T = []
    T.append(sphere('tail_base', 0.10, M('EnemyMetal'), (0, 0, 0), subdiv=1))
    T.append(box('tail_1', (0.13, 0.34, 0.13), M('EnemyPanel'), (0, -0.16, 0.05), rot=(-0.35, 0, 0), bevel=0.035, segments=2))
    T.append(box('tail_2', (0.095, 0.30, 0.095), M('EnemyMetal'), (0, -0.42, 0.18), rot=(-0.55, 0, 0), bevel=0.03, segments=2))
    T.append(box('tail_3', (0.06, 0.32, 0.08), M('EnemyPanel'), (0, -0.68, 0.36), rot=(-0.75, 0, 0), bevel=0.02, segments=2))
    T.append(box('tail_tip', (0.05, 0.16, 0.05), M('EnemyRed'), (0, -0.82, 0.47), rot=(-0.75, 0, 0), bevel=0.012))
    T.append(box('tail_fin', (0.03, 0.12, 0.10), M('EnemyOrange'), (0, -0.32, 0.24), rot=(-0.45, 0, 0), bevel=0.01))
    tail = join_parts('Tail', T)
    parent_to(tail, torso, loc=(0, -0.22, -0.04))

    return export_glb('enemy_stalker.glb', out_dir)


# ============================================================================
# SPITTER - hovering artillery drone with a single magenta eye-cannon
# ============================================================================
def build_spitter(out_dir):
    start_asset('Enemy_Spitter')
    root = empty('SpitterRoot')

    # ---------------- body ----------------
    B = []
    B.append(box('hull', (0.78, 0.74, 0.36), M('EnemyMetal'), (0, 0.0, 0.0), bevel=0.14, segments=2))
    B.append(box('carapace', (0.60, 0.56, 0.16), M('SpitterPanel'), (0, -0.04, 0.20), bevel=0.07, segments=2))
    B.append(box('ridge', (0.18, 0.58, 0.10), M('EnemyMetal'), (0, -0.03, 0.29), bevel=0.03, segments=2))
    B.append(box('ridge_paint', (0.06, 0.30, 0.022), M('SpitterOrange'), (0, -0.03, 0.345), bevel=0.006))
    B.append(box('belly', (0.50, 0.50, 0.18), M('EnemyMetal'), (0, 0, -0.19), bevel=0.08, segments=2))
    # eye housing
    B.append(cyl('eye_housing', 0.20, 0.16, M('EnemyMetal'), (0, 0.36, 0.02), axis='y', segments=18, bevel=0.02))
    B.append(cyl('eye_lens', 0.155, 0.10, M('SpitterMagenta'), (0, 0.45, 0.02), axis='y', segments=20))
    B.append(ring('eye_ring', 0.165, 0.032, M('EnemyMetal'), (0, 0.405, 0.02), rot=(math.pi / 2, 0, 0), major_seg=28, minor_seg=8))
    B.append(box('brow', (0.46, 0.20, 0.11), M('SpitterPanel'), (0, 0.34, 0.22), rot=(0.15, 0, 0), bevel=0.035, segments=2))
    B.append(box('chin', (0.38, 0.21, 0.10), M('EnemyMetal'), (0, 0.36, -0.17), rot=(-0.10, 0, 0), bevel=0.035, segments=2))
    for s in (-1, 1):
        B.append(box(f'brow_paint_{s}', (0.055, 0.15, 0.035), M('SpitterOrange'), (s * 0.24, 0.37, 0.205), rot=(0.12, 0, 0), bevel=0.01))
        B.append(box(f'hinge_{s}', (0.12, 0.28, 0.22), M('EnemyMetal'), (s * 0.37, 0.0, 0.05), bevel=0.045, segments=2))
        B.append(cyl(f'thruster_pod_{s}', 0.10, 0.16, M('EnemyMetal'), (s * 0.22, -0.05, -0.29), axis='z', segments=12, bevel=0.015))
        B.append(cyl(f'thruster_glow_{s}', 0.075, 0.025, M('SpitterMagentaDim'), (s * 0.22, -0.05, -0.375), axis='z', segments=14))
        B.append(cyl(f'exhaust_{s}', 0.06, 0.16, M('EnemyMetal'), (s * 0.18, -0.42, 0.04), axis='y', segments=10))
        B.append(cyl(f'exhaust_glow_{s}', 0.048, 0.02, M('SpitterMagenta'), (s * 0.18, -0.505, 0.04), axis='y', segments=10))
        B.append(box(f'top_vent_{s}', (0.12, 0.10, 0.025), M('SpitterMagentaDim'), (s * 0.19, 0.15, 0.27), rot=(0.05, 0, 0), bevel=0.008))
    B.append(box('tail_fin', (0.055, 0.28, 0.34), M('SpitterPanel'), (0, -0.36, 0.26), rot=(0.25, 0, 0), bevel=0.025, segments=2))
    B.append(box('tail_fin_strip', (0.028, 0.08, 0.22), M('SpitterMagenta'), (0, -0.435, 0.27), rot=(0.25, 0, 0), bevel=0.006))
    B.append(cyl('antenna_base', 0.03, 0.08, M('EnemyMetal'), (0.23, -0.10, 0.30), axis='z', segments=8))
    B.append(cyl('antenna_rod', 0.012, 0.34, M('EnemyMetal'), (0.23, -0.14, 0.47), rot=(-0.25, 0, 0), axis='z', segments=6))
    B.append(sphere('antenna_tip', 0.04, M('SpitterMagenta'), (0.23, -0.186, 0.645), subdiv=1))
    body = join_parts('Body', B)
    parent_to(body, root, loc=(0, 0, 1.30))

    # ---------------- wing fins ----------------
    for s, tag in ((-1, 'L'), (1, 'R')):
        F = []
        rot_y = -s * 0.25
        F.append(box(f'wing_{tag}', (0.52, 0.58, 0.085), M('SpitterPanel'), (s * 0.26, -0.02, 0.02), rot=(0, rot_y, 0), bevel=0.035, segments=2))
        F.append(box(f'wing_lower_{tag}', (0.34, 0.42, 0.07), M('EnemyMetal'), (s * 0.22, -0.05, -0.055), rot=(0, -s * 0.18, 0), bevel=0.025, segments=2))
        F.append(box(f'winglet_{tag}', (0.065, 0.30, 0.27), M('SpitterPanel'), (s * 0.54, -0.06, 0.10), rot=(0, rot_y, 0), bevel=0.025, segments=2))
        F.append(box(f'wing_glow_{tag}', (0.30, 0.035, 0.02), M('SpitterMagenta'), (s * 0.30, 0.215, 0.047), rot=(0, rot_y, 0), bevel=0.005))
        F.append(box(f'wing_tip_glow_{tag}', (0.035, 0.12, 0.035), M('SpitterMagenta'), (s * 0.585, -0.06, 0.225), rot=(0, rot_y, 0), bevel=0.008))
        F.append(box(f'wing_paint_{tag}', (0.13, 0.17, 0.03), M('SpitterOrange'), (s * 0.37, -0.09, 0.078), rot=(0, rot_y, 0), bevel=0.008))
        fin = join_parts(f'Fin_{tag}', F)
        parent_to(fin, body, loc=(s * 0.34, 0.0, 0.05))

    # ---------------- hover ring ----------------
    hr = ring('HoverRing', 0.26, 0.032, M('SpitterMagenta'), (0, 0, 0), major_seg=32, minor_seg=8)
    parent_to(hr, body, loc=(0, 0, -0.385))

    # ---------------- under-slung cannon ----------------
    C = []
    C.append(box('cannon_mount', (0.25, 0.26, 0.15), M('EnemyMetal'), (0, 0, 0), bevel=0.05, segments=2))
    C.append(box('cannon_strut', (0.14, 0.24, 0.11), M('SpitterPanel'), (0, 0.14, -0.01), bevel=0.035, segments=2))
    C.append(cyl('cannon_barrel', 0.075, 0.40, M('EnemyMetal'), (0, 0.32, -0.02), axis='y', segments=12, bevel=0.006))
    C.append(box('cannon_shroud', (0.19, 0.24, 0.17), M('SpitterPanel'), (0, 0.32, -0.02), bevel=0.04, segments=2))
    C.append(cyl('cannon_muzzle', 0.095, 0.11, M('EnemyMetal'), (0, 0.49, -0.02), axis='y', segments=12, bevel=0.015))
    C.append(cyl('cannon_glow', 0.072, 0.022, M('SpitterMagenta'), (0, 0.552, -0.02), axis='y', segments=16))
    for s in (-1, 1):
        C.append(box(f'cannon_paint_{s}', (0.02, 0.16, 0.04), M('SpitterOrange'), (s * 0.10, 0.30, -0.02), bevel=0.006))
    cannon = join_parts('Cannon', C)
    parent_to(cannon, body, loc=(0, 0.22, -0.26))
    empty('Muzzle', (0, 0.585, -0.02), parent=cannon)

    return export_glb('enemy_spitter.glb', out_dir)


# ============================================================================
# WARDEN PRIME - juggernaut boss with a weak reactor core on its chest
# ============================================================================
def build_juggernaut(out_dir):
    start_asset('Enemy_Juggernaut')
    root = empty('JuggernautRoot')

    # ---------------- torso ----------------
    P = []
    P.append(box('pelvis', (1.15, 0.95, 0.45), M('BossMetal'), (0, 0.0, -0.10), bevel=0.10, segments=2))
    P.append(cyl('waist', 0.32, 0.44, M('EnemyDark'), (0, 0, 0.18), axis='z', segments=16, bevel=0.03))
    P.append(box('abdomen', (0.92, 0.75, 0.42), M('BossArmor'), (0, 0.05, 0.35), bevel=0.09, segments=2))
    P.append(box('chest', (1.70, 1.15, 0.95), M('BossMetal'), (0, 0.08, 0.68), bevel=0.14, segments=2, taper=(1.10, 1.04)))
    P.append(box('chest_front', (1.26, 0.26, 0.70), M('BossPanel'), (0, 0.65, 0.70), bevel=0.10, segments=2))
    for s in (-1, 1):
        P.append(box(f'chest_side_{s}', (0.34, 0.34, 0.72), M('BossArmor'), (s * 0.66, 0.52, 0.68), rot=(0, 0, s * 0.22), bevel=0.08, segments=2))
        P.append(box(f'chest_stripe_{s}', (0.10, 0.04, 0.46), M('HazardYellow'), (s * 0.50, 0.795, 0.72), bevel=0.012))
        P.append(box(f'chest_plate_low_{s}', (0.55, 0.22, 0.40), M('BossPanel'), (s * 0.31, 0.55, 0.30), rot=(-0.20, 0, 0), bevel=0.07, segments=2))
        for j in range(3):
            P.append(box(f'chest_vent_{s}_{j}', (0.045, 0.04, 0.24), M('BossHeat'), (s * (0.72 + j * 0.09), 0.50 - j * 0.05, 0.78), rot=(0, 0, s * -0.18), bevel=0.008))
        P.append(box(f'side_vent_{s}', (0.05, 0.34, 0.06), M('BossHeat'), (s * 0.865, 0.08, 0.78), bevel=0.01))
    # collar
    P.append(box('collar', (1.0, 0.82, 0.22), M('BossMetal'), (0, 0.04, 1.20), bevel=0.08, segments=2))
    for s in (-1, 1):
        P.append(box(f'collar_plate_{s}', (0.40, 0.20, 0.25), M('BossPanel'), (s * 0.38, 0.45, 1.19), rot=(-0.25, 0, s * 0.1), bevel=0.05, segments=2))
    # core housing
    P.append(cyl('core_housing', 0.42, 0.22, M('BossMetal'), (0, 0.77, 0.70), axis='y', segments=20, bevel=0.03))
    # back pack + stacks
    P.append(box('back_pack', (1.10, 0.46, 0.86), M('BossMetal'), (0, -0.66, 0.74), bevel=0.10, segments=2))
    P.append(box('back_plate', (0.80, 0.20, 0.56), M('BossPanel'), (0, -0.90, 0.78), bevel=0.06, segments=2))
    for sx in (-0.58, -0.24, 0.24, 0.58):
        P.append(cyl(f'stack_{sx}', 0.105, 0.78, M('BossMetal'), (sx, -0.70, 1.20), rot=(0.12, 0, 0), axis='z', segments=12, bevel=0.015))
        P.append(cyl(f'stack_glow_{sx}', 0.085, 0.05, M('BossHeat'), (sx, -0.757, 1.605), rot=(0.12, 0, 0), axis='z', segments=12))
    for s in (-1, 1):
        P.append(box(f'back_fin_{s}', (0.10, 0.50, 0.52), M('BossPanel'), (s * 0.46, -0.82, 0.98), rot=(-0.25, 0, 0), bevel=0.04, segments=2))
    # hip skirt
    P.append(box('skirt_front', (0.46, 0.16, 0.48), M('BossArmor'), (0, 0.52, 0.08), rot=(-0.12, 0, 0), bevel=0.05, segments=2))
    for s in (-1, 1):
        P.append(box(f'skirt_side_{s}', (0.20, 0.70, 0.48), M('BossArmor'), (s * 0.64, 0.02, 0.02), rot=(0, s * 0.18, 0), bevel=0.05, segments=2))
        P.append(box(f'skirt_stripe_{s}', (0.06, 0.34, 0.10), M('HazardYellow'), (s * 0.735, 0.02, 0.14), rot=(0, s * 0.18, 0), bevel=0.012))
    torso = join_parts('Torso', P)
    parent_to(torso, root, loc=(0, 0, 1.55))

    # ---------------- core (weak spot, animated/pulsed in game) ----------------
    core = sphere('Core', 0.27, M('BossCore'), (0, 0, 0), subdiv=3)
    # add a rotating guard ring as separate geometry? Keep core single mesh + ring joined child -> origin at core
    cr = ring('core_guard', 0.345, 0.045, M('BossEdge'), (0, 0.02, 0), rot=(math.pi / 2, 0, 0), major_seg=28, minor_seg=8)
    core = join_parts('Core', [core, cr])
    # Re-centre core at torus location so ring wraps the sphere
    # (sphere at origin, ring at y=+0.02 -> joined mesh origin is the base at 0,0,0; ring sits 2cm forward)
    parent_to(core, torso, loc=(0, 0.80, 0.70))

    # ---------------- head ----------------
    H = []
    H.append(cyl('neck', 0.17, 0.18, M('EnemyDark'), (0, 0, -0.05), axis='z', segments=14))
    H.append(box('helmet', (0.48, 0.50, 0.36), M('BossMetal'), (0, 0.02, 0.07), bevel=0.08, segments=2))
    H.append(box('brow_plate', (0.54, 0.34, 0.12), M('BossPanel'), (0, 0.08, 0.24), bevel=0.05, segments=2))
    H.append(box('visor', (0.36, 0.05, 0.075), M('BossVisor'), (0, 0.258, 0.075), bevel=0.015, segments=2))
    for s in (-1, 1):
        H.append(box(f'cheek_{s}', (0.12, 0.38, 0.28), M('BossPanel'), (s * 0.24, 0.0, 0.04), bevel=0.04, segments=2))
        H.append(cyl(f'antenna_{s}', 0.02, 0.28, M('BossMetal'), (s * 0.19, -0.15, 0.32), rot=(-0.15, 0, s * 0.12), axis='z', segments=8))
        H.append(sphere(f'antenna_tip_{s}', 0.035, M('BossHeat'), (s * 0.207, -0.172, 0.46), subdiv=1))
    H.append(box('face_vent', (0.24, 0.12, 0.12), M('BossMetal'), (0, 0.24, -0.08), bevel=0.025, segments=2))
    H.append(box('crest', (0.09, 0.34, 0.16), M('BossArmor'), (0, -0.05, 0.32), rot=(0.10, 0, 0), bevel=0.025, segments=2))
    head = join_parts('Head', H)
    parent_to(head, torso, loc=(0, 0.28, 1.34))

    # ---------------- arms (cannon gauntlets) ----------------
    for s, tag in ((-1, 'L'), (1, 'R')):
        A = []
        A.append(sphere(f'shoulder_{tag}', 0.36, M('BossMetal'), (0, 0, 0), subdiv=2))
        A.append(box(f'pauldron_{tag}', (0.80, 0.98, 0.64), M('BossPanel'), (s * 0.18, -0.02, 0.22), bevel=0.12, segments=2))
        A.append(box(f'pauldron_top_{tag}', (0.62, 0.82, 0.16), M('BossArmor'), (s * 0.20, -0.02, 0.58), bevel=0.06, segments=2))
        A.append(box(f'pauldron_side_{tag}', (0.16, 0.86, 0.50), M('BossMetal'), (s * 0.55, -0.02, 0.18), bevel=0.05, segments=2))
        A.append(box(f'pauldron_stripe_{tag}', (0.10, 0.42, 0.055), M('HazardYellow'), (s * 0.40, -0.02, 0.588), bevel=0.012))
        A.append(box(f'pauldron_glow_{tag}', (0.05, 0.38, 0.035), M('BossHeat'), (s * 0.60, -0.02, 0.32), bevel=0.008))
        A.append(cyl(f'pauldron_bolt_{tag}', 0.035, 0.035, M('BossEdge'), (s * 0.635, 0.20, 0.12), axis='x', segments=10, bevel=0.005))
        A.append(box(f'upper_arm_{tag}', (0.46, 0.52, 0.60), M('BossMetal'), (s * 0.08, 0.08, -0.36), bevel=0.09, segments=2))
        A.append(box(f'upper_arm_plate_{tag}', (0.34, 0.14, 0.40), M('BossPanel'), (s * 0.08, 0.36, -0.34), bevel=0.04, segments=2))
        A.append(box(f'upper_stripe_{tag}', (0.08, 0.03, 0.30), M('HazardYellow'), (s * 0.08, 0.44, -0.34), bevel=0.008))
        A.append(sphere(f'elbow_{tag}', 0.28, M('BossMetal'), (s * 0.08, 0.14, -0.70), subdiv=2))
        A.append(box(f'elbow_armor_{tag}', (0.32, 0.30, 0.30), M('BossArmor'), (s * 0.08, 0.30, -0.72), bevel=0.06, segments=2))
        A.append(box(f'gauntlet_{tag}', (0.60, 0.72, 0.74), M('BossPanel'), (s * 0.08, 0.26, -1.03), bevel=0.10, segments=2))
        A.append(box(f'gauntlet_side_{tag}', (0.14, 0.56, 0.54), M('BossArmor'), (s * 0.40, 0.25, -1.00), bevel=0.05, segments=2))
        A.append(box(f'gauntlet_stripe_{tag}', (0.30, 0.035, 0.08), M('HazardYellow'), (s * 0.08, 0.632, -0.86), bevel=0.01))
        A.append(box(f'gauntlet_vent1_{tag}', (0.26, 0.035, 0.045), M('BossHeat'), (s * 0.08, 0.632, -1.14), bevel=0.008))
        A.append(box(f'gauntlet_vent2_{tag}', (0.26, 0.035, 0.045), M('BossHeat'), (s * 0.08, 0.632, -1.24), bevel=0.008))
        A.append(cyl(f'cannon_barrel_{tag}', 0.17, 0.50, M('BossMetal'), (s * 0.08, 0.78, -1.03), axis='y', segments=14, bevel=0.02))
        A.append(cyl(f'cannon_muzzle_{tag}', 0.21, 0.22, M('BossMetal'), (s * 0.08, 0.99, -1.03), axis='y', segments=14, bevel=0.025))
        A.append(cyl(f'cannon_trim_{tag}', 0.225, 0.06, M('BossEdge'), (s * 0.08, 1.07, -1.03), axis='y', segments=14, bevel=0.012))
        A.append(cyl(f'cannon_glow_{tag}', 0.15, 0.035, M('BossHeat'), (s * 0.08, 1.098, -1.03), axis='y', segments=16))
        A.append(cyl(f'cannon_bore_{tag}', 0.115, 0.03, M('EnemyDark'), (s * 0.08, 1.112, -1.03), axis='y', segments=14))
        arm = join_parts(f'Arm_{tag}', A)
        parent_to(arm, torso, loc=(s * 1.02, 0.05, 0.88))
        empty(f'Muzzle_{tag}', (s * 0.08, 1.135, -1.03), parent=arm)

    # ---------------- legs ----------------
    for s, tag in ((-1, 'L'), (1, 'R')):
        Lp = []
        Lp.append(sphere(f'hip_{tag}', 0.34, M('BossMetal'), (0, 0, 0), subdiv=2))
        Lp.append(box(f'thigh_{tag}', (0.56, 0.64, 0.82), M('BossMetal'), (0, 0.04, -0.40), bevel=0.10, segments=2))
        Lp.append(box(f'thigh_plate_{tag}', (0.44, 0.18, 0.62), M('BossPanel'), (0, 0.38, -0.38), bevel=0.06, segments=2))
        Lp.append(box(f'thigh_stripe_{tag}', (0.12, 0.04, 0.42), M('HazardYellow'), (0, 0.478, -0.38), bevel=0.01))
        Lp.append(box(f'thigh_side_{tag}', (0.12, 0.52, 0.52), M('BossPanel'), (s * 0.31, 0.02, -0.40), rot=(0, s * 0.08, 0), bevel=0.04, segments=2))
        Lp.append(cyl(f'knee_{tag}', 0.28, 0.52, M('BossMetal'), (0, 0.16, -0.78), axis='x', segments=16, bevel=0.03))
        Lp.append(box(f'knee_cap_{tag}', (0.46, 0.30, 0.34), M('BossArmor'), (0, 0.40, -0.78), bevel=0.07, segments=2))
        Lp.append(box(f'knee_glow_{tag}', (0.20, 0.03, 0.035), M('BossHeat'), (0, 0.555, -0.78), bevel=0.008))
        Lp.append(box(f'shin_{tag}', (0.52, 0.60, 0.66), M('BossMetal'), (0, 0.02, -1.06), bevel=0.10, segments=2))
        Lp.append(box(f'greave_{tag}', (0.42, 0.18, 0.56), M('BossPanel'), (0, 0.365, -1.04), bevel=0.06, segments=2))
        Lp.append(box(f'greave_glow_{tag}', (0.06, 0.03, 0.30), M('BossHeat'), (0, 0.46, -1.02), bevel=0.008))
        Lp.append(box(f'ankle_pod_{tag}', (0.10, 0.42, 0.32), M('BossArmor'), (s * 0.30, 0.02, -1.08), bevel=0.04, segments=2))
        Lp.append(box(f'foot_{tag}', (0.64, 1.0, 0.28), M('BossMetal'), (0, 0.22, -1.30), bevel=0.08, segments=2))
        Lp.append(box(f'toe_{tag}', (0.58, 0.36, 0.24), M('BossPanel'), (0, 0.66, -1.30), bevel=0.06, segments=2))
        Lp.append(box(f'toe_stripe_{tag}', (0.34, 0.04, 0.035), M('HazardYellow'), (0, 0.81, -1.175), bevel=0.008))
        Lp.append(box(f'heel_{tag}', (0.50, 0.30, 0.26), M('BossMetal'), (0, -0.27, -1.31), bevel=0.06, segments=2))
        leg = join_parts(f'Leg_{tag}', Lp)
        parent_to(leg, root, loc=(s * 0.62, 0.0, 1.44))

    return export_glb('enemy_juggernaut.glb', out_dir)


# ============================================================================
# PICKUPS
# ============================================================================
def _plus(name, material, y, arm=0.11, thick=0.035, depth=0.025):
    parts = [
        box(name + '_h', (2 * arm, depth, thick), material, (0, y, 0.30)),
        box(name + '_v', (thick, depth, 2 * arm), material, (0, y, 0.30)),
    ]
    return parts


def build_health(out_dir):
    start_asset('Pickup_Health')
    P = []
    P.append(cyl('base', 0.22, 0.06, M('PickupSteel'), (0, 0, 0.03), axis='z', segments=20, bevel=0.015))
    P.append(cyl('base_glow', 0.235, 0.018, M('PickupCyanDim'), (0, 0, 0.014), axis='z', segments=24))
    P.append(cyl('body', 0.17, 0.42, M('PickupWhite'), (0, 0, 0.30), axis='z', segments=24, bevel=0.02))
    P.append(cyl('top_cap', 0.19, 0.075, M('PickupSteel'), (0, 0, 0.548), axis='z', segments=24, bevel=0.018))
    P.append(cyl('bottom_cap', 0.185, 0.05, M('PickupSteel'), (0, 0, 0.085), axis='z', segments=24, bevel=0.012))
    P.append(cyl('top_glow', 0.10, 0.022, M('PickupCyan'), (0, 0, 0.594), axis='z', segments=20))
    P.append(ring('band_low', 0.176, 0.018, M('PickupCyan'), (0, 0, 0.165), major_seg=28, minor_seg=8))
    P.append(ring('band_high', 0.176, 0.018, M('PickupCyan'), (0, 0, 0.44), major_seg=28, minor_seg=8))
    P.append(ring('handle', 0.09, 0.022, M('PickupSteel'), (0, 0, 0.67), rot=(math.pi / 2, 0, 0), major_seg=24, minor_seg=8))
    # plus symbols on four sides
    for ang, tag in ((0, 'x+'), (math.pi, 'x-'), (math.pi / 2, 'y+'), (-math.pi / 2, 'y-')):
        if tag.startswith('x'):
            px = 0.172 if tag == 'x+' else -0.172
            parts = [
                box(f'plus_{tag}_h', (0.022, 0.16, 0.036), M('PickupCyan'), (px, 0, 0.30)),
                box(f'plus_{tag}_v', (0.022, 0.036, 0.16), M('PickupCyan'), (px, 0, 0.30)),
            ]
        else:
            py = 0.172 if tag == 'y+' else -0.172
            parts = [
                box(f'plus_{tag}_h', (0.16, 0.022, 0.036), M('PickupCyan'), (0, py, 0.30)),
                box(f'plus_{tag}_v', (0.036, 0.022, 0.16), M('PickupCyan'), (0, py, 0.30)),
            ]
        P.extend(parts)
    body = join_parts('HealthPack', P)
    return export_glb('pickup_health.glb', out_dir)


def build_ammo(out_dir):
    start_asset('Pickup_Ammo')
    P = []
    P.append(box('base_glow', (0.62, 0.48, 0.02), M('PickupAmberDim'), (0, 0, 0.012), bevel=0.02, segments=2))
    P.append(box('crate', (0.56, 0.42, 0.36), M('PickupDark'), (0, 0, 0.22), bevel=0.045, segments=2))
    P.append(box('lid', (0.60, 0.46, 0.085), M('PickupSteel'), (0, 0, 0.435), bevel=0.03, segments=2))
    P.append(box('lid_glow', (0.34, 0.05, 0.02), M('PickupOrange'), (0, 0, 0.487), bevel=0.006))
    # side emissive bands
    for s in (-1, 1):
        P.append(box(f'band_x_{s}', (0.022, 0.32, 0.055), M('PickupOrange'), (s * 0.282, 0, 0.24), bevel=0.008))
        P.append(box(f'band_y_{s}', (0.40, 0.022, 0.055), M('PickupOrange'), (0, s * 0.212, 0.24), bevel=0.008))
        P.append(box(f'corner_x_{s}', (0.05, 0.44, 0.34), M('PickupSteel'), (s * 0.27, 0, 0.22), bevel=0.02, segments=2))
        P.append(ring(f'handle_{s}', 0.065, 0.018, M('PickupSteel'), (s * 0.305, 0, 0.26), rot=(0, math.pi / 2, 0), major_seg=20, minor_seg=8))
    # three rounds on the lid
    for i, sx in enumerate((-0.15, 0.0, 0.15)):
        P.append(cyl(f'round_{i}', 0.036, 0.18, M('PickupSteel'), (sx, 0.02, 0.555), axis='y', segments=10, bevel=0.008))
        P.append(cyl(f'round_tip_{i}', 0.030, 0.07, M('PickupOrange'), (sx, 0.145, 0.555), axis='y', segments=10, radius2=0.018))
        P.append(cyl(f'round_base_{i}', 0.04, 0.025, M('PickupOrange'), (sx, -0.075, 0.555), axis='y', segments=10))
    P.append(box('latch', (0.12, 0.05, 0.08), M('PickupOrange'), (0, 0.235, 0.42), bevel=0.012))
    P.append(box('label', (0.20, 0.015, 0.10), M('PickupWhite'), (0, -0.216, 0.31), bevel=0.005))
    body = join_parts('AmmoBox', P)
    return export_glb('pickup_ammo.glb', out_dir)
