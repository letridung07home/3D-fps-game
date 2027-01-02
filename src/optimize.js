import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { findNode } from './utils.js';

const ARENA_DYNAMIC_NODES = ['ReactorCore', 'ReactorRingA', 'ReactorRingB', 'ReactorBeam'];
const ARENA_STRUCTURE_BRANCH = /^(ReactorBase|WallRoot_|Props$)/;
const ENEMY_ATTRIBUTES = ['position', 'normal', 'color', 'aSurface', 'aEmissive'];

// Only the main silhouette pieces cast shadows on enemies.
const ENEMY_SHADOW_NODES = {
  stalker: new Set(['Torso', 'Head', 'Leg_L', 'Leg_R']),
  spitter: new Set(['Body', 'Fin_L', 'Fin_R']),
  juggernaut: new Set(['Torso', 'Leg_L', 'Leg_R']),
};

export function logicalNodeName(obj) {
  const raw = (obj && obj.userData && obj.userData.name) || (obj && obj.name) || '';
  return raw.replace(/\.\d+$/, '');
}

function isEmissiveMaterial(m) {
  return !!(m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.001);
}

function applyArenaMaterialTweaks(root, emissiveCaps) {
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      // Blender emission strengths are tuned for Cycles; cap them for the realtime bloom pass.
      const cap = emissiveCaps && emissiveCaps[m.name];
      if (cap !== undefined && m.emissive) m.emissiveIntensity = cap;
      if (m.name === 'BeamCyan' || m.name === 'HoloGlass') {
        m.transparent = true;
        m.depthWrite = false;
        m.blending = THREE.AdditiveBlending;
        m.side = THREE.DoubleSide;
        m.opacity = m.name === 'BeamCyan' ? 0.22 : 0.16;
      }
    }
  });
}

function arenaBranchName(mesh, root) {
  let branch = mesh;
  while (branch.parent && branch.parent !== root) branch = branch.parent;
  return logicalNodeName(branch);
}

function isArenaShadowCaster(branchName, material) {
  if (!ARENA_STRUCTURE_BRANCH.test(branchName)) return false;
  if (material.name === 'FloorSub') return false;
  return !isEmissiveMaterial(material);
}

function countTriangles(geometry) {
  const index = geometry.index;
  if (index) return index.count / 3;
  return (geometry.attributes.position ? geometry.attributes.position.count : 0) / 3;
}

function fallbackArenaShadows(root, dynamicSet) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const dynamic = dynamicSet.has(o);
    o.receiveShadow = !dynamic;
    o.castShadow = !dynamic && isArenaShadowCaster(arenaBranchName(o, root), o.material);
  });
}

/**
 * Merge every static arena mesh into one mesh per material. Animated reactor parts
 * stay separate. Only opaque structural pieces cast shadows.
 */
export function optimizeArena(root, emissiveCaps) {
  applyArenaMaterialTweaks(root, emissiveCaps);
  root.updateMatrixWorld(true);

  const dynamicSet = new Set();
  for (const name of ARENA_DYNAMIC_NODES) {
    const node = findNode(root, name);
    if (!node) continue;
    node.traverse((o) => {
      dynamicSet.add(o);
      if (o.isMesh) {
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
  }

  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map();
  let sourceMeshes = 0;
  let sourceTriangles = 0;
  let sourceCasters = 0;
  let sourceShadowTriangles = 0;

  root.traverse((o) => {
    if (!o.isMesh || dynamicSet.has(o)) return;
    const material = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!material) return;
    const cast = isArenaShadowCaster(arenaBranchName(o, root), material);
    const key = material.uuid + (cast ? '|cast' : '|nocast');
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material, cast, geometries: [] };
      buckets.set(key, bucket);
    }
    const geometry = o.geometry.clone();
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld));
    bucket.geometries.push(geometry);
    const tris = countTriangles(geometry);
    sourceMeshes += 1;
    sourceTriangles += tris;
    if (cast) {
      sourceCasters += 1;
      sourceShadowTriangles += tris;
    }
  });

  const merged = [];
  let failed = false;
  for (const bucket of buckets.values()) {
    const geometry = mergeGeometries(bucket.geometries, false);
    for (const g of bucket.geometries) g.dispose();
    if (!geometry) {
      failed = true;
      break;
    }
    merged.push({ material: bucket.material, cast: bucket.cast, geometry });
  }

  if (failed) {
    for (const m of merged) m.geometry.dispose();
    fallbackArenaShadows(root, dynamicSet);
    return {
      sourceMeshes, sourceTriangles, staticMeshes: sourceMeshes, staticTriangles: sourceTriangles,
      casters: sourceCasters, shadowTriangles: sourceShadowTriangles, merged: false,
    };
  }

  const staticGroup = new THREE.Group();
  staticGroup.name = 'ArenaStaticMerged';
  let staticTriangles = 0;
  let shadowTriangles = 0;
  let casters = 0;
  for (const m of merged) {
    m.geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(m.geometry, m.material);
    mesh.name = 'Arena_' + (m.material.name || 'mat') + (m.cast ? '_cast' : '_nocast');
    mesh.castShadow = m.cast;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    staticGroup.add(mesh);
    const tris = countTriangles(m.geometry);
    staticTriangles += tris;
    if (m.cast) {
      casters += 1;
      shadowTriangles += tris;
    }
  }

  // Remove every root branch that holds only static meshes. Keep dynamic reactor nodes.
  for (const child of [...root.children]) {
    let hasDynamic = false;
    child.traverse((o) => { if (dynamicSet.has(o)) hasDynamic = true; });
    if (!hasDynamic) root.remove(child);
  }
  root.add(staticGroup);
  root.updateMatrixWorld(true);

  return {
    sourceMeshes, sourceTriangles, staticMeshes: merged.length, staticTriangles,
    casters, shadowTriangles, merged: true,
  };
}

// ---------------------------------------------------------------------------
// Enemy meshes: one vertex-coloured material per enemy type.
// ---------------------------------------------------------------------------

function makeBakedMaterial(name, opts = {}) {
  const material = new THREE.MeshStandardMaterial({
    name,
    vertexColors: true,
    color: 0xffffff,
    metalness: 1.0,
    roughness: 1.0,
    emissive: 0x000000,
    emissiveIntensity: 1.0,
    side: opts.side ?? THREE.DoubleSide,
  });
  material.userData.voidlineBaked = true;
  material.userData.baseName = name;
  armBakedMaterial(material);
  return material;
}

function makeEnemyMaterial(type) {
  return makeBakedMaterial('EnemyConsolidated_' + type, { side: THREE.FrontSide });
}

/** Attach the per-vertex surface/emissive shader to a baked material or a clone of it. */
export function armBakedMaterial(material) {
  if (!material || !material.userData || !material.userData.voidlineBaked) return;
  const pulse = { value: 1 };
  material.userData.emissivePulse = pulse;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uEmissivePulse = pulse;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', [
        '#include <common>',
        'attribute vec2 aSurface;',
        'attribute vec3 aEmissive;',
        'varying vec2 vSurface;',
        'varying vec3 vEmissive;',
      ].join('\n'))
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '\tvSurface = aSurface;',
        '\tvEmissive = aEmissive;',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', [
        '#include <common>',
        'varying vec2 vSurface;',
        'varying vec3 vEmissive;',
        'uniform float uEmissivePulse;',
      ].join('\n'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = vSurface.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n\tmetalnessFactor = vSurface.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += vEmissive * uEmissivePulse;');
  };
  material.customProgramCacheKey = () => 'voidline-baked-vertex-v1';
}

function bakeMaterialGeometry(sourceGeometry, sourceMaterial, matrix) {
  const geometry = sourceGeometry.index ? sourceGeometry.toNonIndexed() : sourceGeometry.clone();
  if (matrix) geometry.applyMatrix4(matrix);
  for (const key of Object.keys(geometry.attributes)) {
    if (key !== 'position' && key !== 'normal') geometry.deleteAttribute(key);
  }
  const count = geometry.attributes.position.count;
  const color = new Float32Array(count * 3);
  const surface = new Float32Array(count * 2);
  const emissive = new Float32Array(count * 3);
  const base = sourceMaterial.color || { r: 1, g: 1, b: 1 };
  const glow = sourceMaterial.emissive || { r: 0, g: 0, b: 0 };
  const glowScale = sourceMaterial.emissiveIntensity ?? 1;
  const rough = sourceMaterial.roughness ?? 1;
  const metal = sourceMaterial.metalness ?? 0;
  const er = glow.r * glowScale;
  const eg = glow.g * glowScale;
  const eb = glow.b * glowScale;
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const i2 = i * 2;
    color[i3] = base.r;
    color[i3 + 1] = base.g;
    color[i3 + 2] = base.b;
    surface[i2] = rough;
    surface[i2 + 1] = metal;
    emissive[i3] = er;
    emissive[i3 + 1] = eg;
    emissive[i3 + 2] = eb;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('aSurface', new THREE.BufferAttribute(surface, 2));
  geometry.setAttribute('aEmissive', new THREE.BufferAttribute(emissive, 3));
  geometry.clearGroups();
  return geometry;
}

/**
 * Collapse each animated enemy node to one mesh and one shared material.
 * Geometry is converted to per-vertex colour, roughness, metalness and glow.
 */
export function optimizeEnemyTemplate(root, type) {
  root.updateMatrixWorld(true);
  const material = makeEnemyMaterial(type);
  const shadowNodes = ENEMY_SHADOW_NODES[type] || new Set();

  const groups = new Map();
  const soloMeshes = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData && o.userData.name) {
      soloMeshes.push(o);
    } else if (o.parent && !o.parent.isMesh) {
      let list = groups.get(o.parent);
      if (!list) {
        list = [];
        groups.set(o.parent, list);
      }
      list.push(o);
    }
  });

  let sourceMeshes = 0;
  let sourceTriangles = 0;
  let sourceCasters = 0;
  let sourceShadowTriangles = 0;
  const oldGeometries = [];
  const oldMaterials = new Set();

  for (const mesh of [...groups.values()].flat()) {
    const tris = countTriangles(mesh.geometry);
    sourceMeshes += 1;
    sourceTriangles += tris;
    oldGeometries.push(mesh.geometry);
    if (mesh.material) oldMaterials.add(mesh.material);
  }
  for (const mesh of soloMeshes) {
    const tris = countTriangles(mesh.geometry);
    sourceMeshes += 1;
    sourceTriangles += tris;
    oldGeometries.push(mesh.geometry);
    if (mesh.material) oldMaterials.add(mesh.material);
  }

  const addMesh = (parent, baseName, geometry) => {
    const mesh = new THREE.Mesh(geometry, material);
    const caster = shadowNodes.has(baseName);
    mesh.name = baseName + '_mesh';
    mesh.userData.shadowCaster = caster;
    mesh.castShadow = caster;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    if (parent) parent.add(mesh);
    if (caster) sourceCasters += 1;
    return mesh;
  };

  for (const [parent, meshes] of groups) {
    const parentInv = new THREE.Matrix4().copy(parent.matrixWorld).invert();
    const parts = [];
    for (const mesh of meshes) {
      const rel = new THREE.Matrix4().multiplyMatrices(parentInv, mesh.matrixWorld);
      const geometry = bakeMaterialGeometry(mesh.geometry, mesh.material, rel);
      const tris = countTriangles(geometry);
      if (shadowNodes.has(logicalNodeName(parent))) sourceShadowTriangles += tris;
      parts.push(geometry);
    }
    const merged = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    if (!merged) {
      for (const old of meshes) old.geometry.dispose();
      return { sourceMeshes, sourceTriangles, optimizedMeshes: sourceMeshes, materials: 1, merged: false };
    }
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    for (const old of meshes) parent.remove(old);
    addMesh(parent, logicalNodeName(parent), merged);
  }

  for (const mesh of soloMeshes) {
    const baseName = logicalNodeName(mesh);
    const geometry = bakeMaterialGeometry(mesh.geometry, mesh.material, null);
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    if (shadowNodes.has(baseName)) sourceShadowTriangles += countTriangles(geometry);
    mesh.geometry = geometry;
    mesh.material = material;
    const caster = shadowNodes.has(baseName);
    mesh.userData.shadowCaster = caster;
    mesh.castShadow = caster;
    mesh.receiveShadow = false;
    if (caster) sourceCasters += 1;
  }

  for (const g of oldGeometries) g.dispose();
  for (const m of oldMaterials) m.dispose();

  let optimizedMeshes = 0;
  const materials = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    optimizedMeshes += 1;
    materials.add(o.material);
  });

  return {
    sourceMeshes, sourceTriangles, optimizedMeshes, materials: materials.size,
    casters: sourceCasters, shadowTriangles: sourceShadowTriangles, merged: true,
  };
}

// ---------------------------------------------------------------------------
// Weapons and pickups: merge opaque primitives per animated node into one mesh.
// ---------------------------------------------------------------------------

function mergeOpaqueChildren(root, bakedMaterial, opts = {}) {
  root.updateMatrixWorld(true);
  const parents = new Set();
  root.traverse((o) => {
    if (o.isMesh && o.parent) parents.add(o.parent);
  });

  let sourceMeshes = 0;
  let sourceTriangles = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    sourceMeshes += 1;
    sourceTriangles += countTriangles(o.geometry);
  });

  const keptMaterials = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m && m.transparent) keptMaterials.add(m);
  });

  const oldGeometries = [];
  const oldMaterials = new Set();
  let failed = false;

  for (const parent of parents) {
    const opaque = [];
    for (const child of parent.children) {
      if (!child.isMesh || child.children.length > 0) continue;
      const mat = Array.isArray(child.material) ? null : child.material;
      if (!mat || mat.transparent) continue;
      opaque.push(child);
    }
    if (!opaque.length) continue;

    parent.updateWorldMatrix(true, false);
    const parentInv = new THREE.Matrix4().copy(parent.matrixWorld).invert();
    const parts = [];
    for (const mesh of opaque) {
      mesh.updateWorldMatrix(true, false);
      const rel = new THREE.Matrix4().multiplyMatrices(parentInv, mesh.matrixWorld);
      parts.push(bakeMaterialGeometry(mesh.geometry, mesh.material, rel));
      oldMaterials.add(mesh.material);
    }
    const merged = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    if (!merged) {
      failed = true;
      continue;
    }
    merged.computeBoundingSphere();
    merged.computeBoundingBox();
    const mergedMesh = new THREE.Mesh(merged, bakedMaterial);
    mergedMesh.name = logicalNodeName(parent) + '_merged';
    mergedMesh.castShadow = !!opts.castShadow;
    mergedMesh.receiveShadow = false;
    mergedMesh.frustumCulled = opts.frustumCulled ?? true;
    for (const mesh of opaque) {
      oldGeometries.push(mesh.geometry);
      parent.remove(mesh);
    }
    parent.add(mergedMesh);
  }

  root.updateMatrixWorld(true);
  for (const g of oldGeometries) g.dispose();
  if (!failed) {
    for (const m of oldMaterials) if (!keptMaterials.has(m)) m.dispose();
  }

  let optimizedMeshes = 0;
  let optimizedTriangles = 0;
  const materials = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    optimizedMeshes += 1;
    if (o.geometry) optimizedTriangles += countTriangles(o.geometry);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m) materials.add(m);
  });

  return {
    sourceMeshes, sourceTriangles, optimizedMeshes, optimizedTriangles,
    materials: materials.size, merged: !failed,
  };
}

/** Merge weapon primitives per animated node and bake material values into vertices. */
export function optimizeWeaponTemplate(root, type) {
  const material = makeBakedMaterial('WeaponBaked_' + type, { side: THREE.FrontSide });
  return mergeOpaqueChildren(root, material, { castShadow: false, frustumCulled: false });
}

/** Merge all pickup primitives into one mesh with baked vertex colours and glow. */
export function optimizePickupTemplate(root, type) {
  const material = makeBakedMaterial('PickupBaked_' + type, { side: THREE.FrontSide });
  return mergeOpaqueChildren(root, material, { castShadow: true, frustumCulled: true });
}
