import * as THREE from 'three';
import { ARENA } from './arenaLayout.js';
import { clamp } from './utils.js';

export { ARENA };

const CELL = 1.0;
const GRID_MIN = -20.0;
const GRID_N = 40;

/** Circle vs. static AABB obstacle resolution, plus playable bounds clamp. */
export function resolveCircle(pos, radius, obstacles = ARENA.obstacles, bounds = ARENA.bounds) {
  let hit = false;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      const cx = clamp(pos.x, o.minX, o.maxX);
      const cz = clamp(pos.z, o.minZ, o.maxZ);
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          const push = radius - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          const dl = pos.x - o.minX;
          const dr = o.maxX - pos.x;
          const dt = pos.z - o.minZ;
          const db = o.maxZ - pos.z;
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) pos.x = o.minX - radius;
          else if (m === dr) pos.x = o.maxX + radius;
          else if (m === dt) pos.z = o.minZ - radius;
          else pos.z = o.maxZ + radius;
        }
        hit = true;
      }
    }
  }
  const nx = clamp(pos.x, bounds.minX, bounds.maxX);
  const nz = clamp(pos.z, bounds.minZ, bounds.maxZ);
  if (nx !== pos.x || nz !== pos.z) {
    pos.x = nx;
    pos.z = nz;
    hit = true;
  }
  return hit;
}

/** Ray vs axis aligned box. Returns entry distance or Infinity. */
function rayAABB(ox, oy, oz, dx, dy, dz, o) {
  let tmin = 0;
  let tmax = Infinity;
  // X
  if (Math.abs(dx) < 1e-9) {
    if (ox < o.minX || ox > o.maxX) return Infinity;
  } else {
    let t1 = (o.minX - ox) / dx;
    let t2 = (o.maxX - ox) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  // Y
  if (Math.abs(dy) < 1e-9) {
    if (oy < o.minY || oy > o.maxY) return Infinity;
  } else {
    let t1 = (o.minY - oy) / dy;
    let t2 = (o.maxY - oy) / dy;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  // Z
  if (Math.abs(dz) < 1e-9) {
    if (oz < o.minZ || oz > o.maxZ) return Infinity;
  } else {
    let t1 = (o.minZ - oz) / dz;
    let t2 = (o.maxZ - oz) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  return tmin >= 0 ? tmin : Infinity;
}

/** Raycast against world obstacles, floor, and the outer walls. Returns {dist, point, surface}. */
export function raycastWorld(origin, dir, maxDist) {
  let best = maxDist;
  let surface = 'air';
  const obs = ARENA.obstacles;
  for (let i = 0; i < obs.length; i++) {
    const t = rayAABB(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, obs[i]);
    if (t < best) {
      best = t;
      surface = obs[i].type;
    }
  }
  // Outer walls at +-19.55 (slab exit from inside)
  const wall = 19.55;
  for (let axis = 0; axis < 2; axis++) {
    const o = axis === 0 ? origin.x : origin.z;
    const d = axis === 0 ? dir.x : dir.z;
    if (Math.abs(d) <= 1e-7) continue;
    const t = ((d > 0 ? wall : -wall) - o) / d;
    if (t > 0 && t < best) { best = t; surface = 'wall'; }
  }
  // Floor
  if (dir.y < -1e-7) {
    const t = -origin.y / dir.y;
    if (t > 0 && t < best) { best = t; surface = 'floor'; }
  }
  return {
    dist: best,
    surface,
    point: new THREE.Vector3(origin.x + dir.x * best, origin.y + dir.y * best, origin.z + dir.z * best),
  };
}

/** Segment vs AABB in XZ; returns entry t in [0,1] or Infinity. */
function segAABB2D(x0, z0, dx, dz, o, pad = 0) {
  let tmin = 0;
  let tmax = 1;
  const minX = o.minX - pad, maxX = o.maxX + pad, minZ = o.minZ - pad, maxZ = o.maxZ + pad;
  if (Math.abs(dx) < 1e-9) {
    if (x0 < minX || x0 > maxX) return Infinity;
  } else {
    let t1 = (minX - x0) / dx;
    let t2 = (maxX - x0) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  if (Math.abs(dz) < 1e-9) {
    if (z0 < minZ || z0 > maxZ) return Infinity;
  } else {
    let t1 = (minZ - z0) / dz;
    let t2 = (maxZ - z0) / dz;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}

/** True if the horizontal segment is blocked by cover taller than y. Used for line of sight. */
export function segmentBlockedXZ(x0, z0, x1, z1, y = 1.15, pad = 0.05) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const obs = ARENA.obstacles;
  for (let i = 0; i < obs.length; i++) {
    const o = obs[i];
    if (o.maxY < y) continue;
    const t = segAABB2D(x0, z0, dx, dz, o, pad);
    if (t <= 1) return true;
  }
  return false;
}

export function hasLOS(x0, z0, x1, z1, y = 1.15) {
  return !segmentBlockedXZ(x0, z0, x1, z1, y, 0.05);
}

/** Navigation grid with 8-way A* and string pulling. */
export class NavGrid {
  constructor(obstacles, bounds, margin) {
    this.margin = margin;
    this.bounds = bounds;
    this.blocked = new Uint8Array(GRID_N * GRID_N);
    for (let iz = 0; iz < GRID_N; iz++) {
      for (let ix = 0; ix < GRID_N; ix++) {
        const x = GRID_MIN + (ix + 0.5) * CELL;
        const z = GRID_MIN + (iz + 0.5) * CELL;
        let ok = x >= bounds.minX + 0.25 && x <= bounds.maxX - 0.25 && z >= bounds.minZ + 0.25 && z <= bounds.maxZ - 0.25;
        if (ok) {
          for (let k = 0; k < obstacles.length; k++) {
            const o = obstacles[k];
            if (x > o.minX - margin && x < o.maxX + margin && z > o.minZ - margin && z < o.maxZ + margin) {
              ok = false;
              break;
            }
          }
        }
        this.blocked[iz * GRID_N + ix] = ok ? 0 : 1;
      }
    }
  }

  cellIndex(x, z) {
    const ix = clamp(Math.floor(x - GRID_MIN), 0, GRID_N - 1);
    const iz = clamp(Math.floor(z - GRID_MIN), 0, GRID_N - 1);
    return [ix, iz];
  }

  center(ix, iz) {
    return { x: GRID_MIN + (ix + 0.5) * CELL, z: GRID_MIN + (iz + 0.5) * CELL };
  }

  isWalkable(ix, iz) {
    if (ix < 0 || iz < 0 || ix >= GRID_N || iz >= GRID_N) return false;
    return this.blocked[iz * GRID_N + ix] === 0;
  }

  nearestWalkable(x, z, maxRing = 6) {
    const [cx, cz] = this.cellIndex(x, z);
    if (this.isWalkable(cx, cz)) return [cx, cz];
    let best = null;
    let bestD = Infinity;
    for (let r = 1; r <= maxRing && !best; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const ix = cx + dx;
          const iz = cz + dz;
          if (!this.isWalkable(ix, iz)) continue;
          const c = this.center(ix, iz);
          const d = (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z);
          if (d < bestD) {
            bestD = d;
            best = [ix, iz];
          }
        }
      }
    }
    return best;
  }

  lineWalkable(ax, az, bx, bz) {
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(dist / 0.35));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const [ix, iz] = this.cellIndex(x, z);
      if (!this.isWalkable(ix, iz)) return false;
    }
    return true;
  }

  /** Returns an array of {x,z} waypoints from start toward goal (excluding start). */
  findPath(sx, sz, gx, gz) {
    const s = this.nearestWalkable(sx, sz);
    const g = this.nearestWalkable(gx, gz);
    if (!s || !g) return [];
    const startI = s[1] * GRID_N + s[0];
    const goalI = g[1] * GRID_N + g[0];
    const goalCenter = this.center(g[0], g[1]);
    const exactGoal = this.isWalkable(...this.cellIndex(gx, gz)) &&
      this.lineWalkable(goalCenter.x, goalCenter.z, gx, gz);
    if (startI === goalI) {
      return [{ x: exactGoal ? gx : goalCenter.x, z: exactGoal ? gz : goalCenter.z }];
    }
    const gScore = new Float32Array(GRID_N * GRID_N).fill(Infinity);
    const fScore = new Float32Array(GRID_N * GRID_N).fill(Infinity);
    const came = new Int32Array(GRID_N * GRID_N).fill(-1);
    const closed = new Uint8Array(GRID_N * GRID_N);
    const open = [];
    const h = (ix, iz) => {
      const dx = Math.abs(ix - g[0]);
      const dz = Math.abs(iz - g[1]);
      return (dx + dz) + (Math.SQRT2 - 2) * Math.min(dx, dz);
    };
    gScore[startI] = 0;
    fScore[startI] = h(s[0], s[1]);
    open.push(startI);
    const neighbors = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
    ];
    let found = false;
    while (open.length) {
      let bestIdx = 0;
      let bestF = fScore[open[0]];
      for (let i = 1; i < open.length; i++) {
        const f = fScore[open[i]];
        if (f < bestF) { bestF = f; bestIdx = i; }
      }
      const cur = open.splice(bestIdx, 1)[0];
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === goalI) { found = true; break; }
      const cx = cur % GRID_N;
      const cz = (cur / GRID_N) | 0;
      for (let n = 0; n < 8; n++) {
        const nx = cx + neighbors[n][0];
        const nz = cz + neighbors[n][1];
        if (!this.isWalkable(nx, nz)) continue;
        if (n >= 4) {
          // no cutting corners
          if (!this.isWalkable(cx + neighbors[n][0], cz) || !this.isWalkable(cx, cz + neighbors[n][1])) continue;
        }
        const ni = nz * GRID_N + nx;
        if (closed[ni]) continue;
        const tentative = gScore[cur] + neighbors[n][2];
        if (tentative < gScore[ni]) {
          came[ni] = cur;
          gScore[ni] = tentative;
          fScore[ni] = tentative + h(nx, nz);
          open.push(ni);
        }
      }
    }
    if (!found) return [];
    const cells = [];
    let c = goalI;
    let guard = 0;
    while (c !== -1 && guard++ < 4000) {
      const ix = c % GRID_N;
      const iz = (c / GRID_N) | 0;
      cells.push({ x: GRID_MIN + (ix + 0.5) * CELL, z: GRID_MIN + (iz + 0.5) * CELL });
      if (c === startI) break;
      c = came[c];
    }
    cells.reverse();
    // string pulling
    const pts = [];
    let anchorX = sx;
    let anchorZ = sz;
    let i = 0;
    while (i < cells.length) {
      let far = i;
      for (let j = cells.length - 1; j > i; j--) {
        if (this.lineWalkable(anchorX, anchorZ, cells[j].x, cells[j].z)) {
          far = j;
          break;
        }
      }
      pts.push(cells[far]);
      anchorX = cells[far].x;
      anchorZ = cells[far].z;
      i = far + 1;
    }
    if (pts.length) {
      const last = pts[pts.length - 1];
      if (this.lineWalkable(last.x, last.z, gx, gz)) pts[pts.length - 1] = { x: gx, z: gz };
    }
    return pts;
  }
}

export const navNormal = new NavGrid(ARENA.obstacles, ARENA.bounds, 0.62);
export const navBoss = new NavGrid(ARENA.obstacles, ARENA.bounds, 1.38);
