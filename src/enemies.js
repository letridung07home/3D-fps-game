import * as THREE from 'three';
import {
  ARENA, navNormal, navBoss, resolveCircle, segmentBlockedXZ, hasLOS,
} from './arena.js';
import {
  clamp, damp, dampAngle, rand, TAU, dist2D, yawToDir, dirToYaw,
  findNode, cloneMaterials, easeOutCubic, smoothstep,
} from './utils.js';

const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color(1, 1, 1);

export const ENEMY_DEFS = {
  stalker: {
    hp: 105, speed: 4.72, radius: 0.50, score: 100, spawnTime: 1.15, topY: 1.86,
    color: 0xff4055, meleeDamage: 13, meleeCooldown: 0.92,
  },
  spitter: {
    hp: 75, speed: 3.05, radius: 0.58, score: 150, spawnTime: 1.25, topY: 2.08,
    color: 0xff4fd8,
  },
  juggernaut: {
    hp: 2000, speed: 1.85, radius: 1.15, score: 3000, spawnTime: 2.35, topY: 3.85,
    color: 0xff8a3c, boss: true,
  },
};

const NODE_SETS = {
  stalker: ['Torso', 'Head', 'Arm_L', 'Arm_R', 'Leg_L', 'Leg_R', 'Tail'],
  spitter: ['Body', 'Fin_L', 'Fin_R', 'HoverRing', 'Cannon', 'Muzzle'],
  juggernaut: ['Torso', 'Head', 'Core', 'Arm_L', 'Arm_R', 'Leg_L', 'Leg_R', 'Muzzle_L', 'Muzzle_R'],
};

export class Enemy {
  constructor(type, template, pos, game, opts = {}) {
    this.type = type;
    this.def = ENEMY_DEFS[type];
    this.isBoss = !!this.def.boss;
    this.game = game;
    this.wave = opts.wave || 1;
    const scale = this.isBoss ? 1 : 1 + Math.max(0, this.wave - 2) * 0.055;
    this.maxHp = Math.round(this.def.hp * scale);
    this.hp = this.maxHp;
    this.pos = new THREE.Vector3(pos.x, 0, pos.z);
    this.yaw = dirToYaw(-pos.x, -pos.z);
    this.state = 'spawning';
    this.spawnT = this.def.spawnTime;
    this.spawnTotal = this.def.spawnTime;
    this.hitFlashT = 0;
    this.deathT = 0;
    this.remove = false;
    this.removed = false;
    this.phase = rand(0, TAU);
    this.walkPhase = rand(0, TAU);
    this.speedMul = rand(0.93, 1.07);
    this.attackCooldown = rand(0.25, 0.9);
    this.windup = 0;
    this.attackAnim = 0;
    this.bobY = 0;
    this.bodyBob = 0;
    this.recoil = 0;
    this.moveBlend = 0;
    this.moving = false;
    this.moveSpeed = 0;
    this.lastMoveDirX = 0;
    this.lastMoveDirZ = -1;
    this.path = [];
    this.pathIdx = 0;
    this.pathT = rand(0.05, 0.4);
    this.pathGoal = new THREE.Vector2(999, 999);
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = rand(0.8, 2.2);
    this.deathSide = Math.random() < 0.5 ? -1 : 1;
    this.scaleIn = 0;
    this.spawnEmitT = 0;
    // boss state
    this.barrageCd = rand(1.6, 2.4);
    this.slamCd = rand(1.8, 2.8);
    this.bossAttack = null;
    this.adds1 = false;
    this.adds2 = false;
    this.enraged = false;
    this.bossExplosionT = 0.05;
    this.finalBlastDone = false;
    this.recoilArm = 0;
    this.lastFireArm = null;

    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();

    // clone model + materials
    this.root = template.clone(true);
    this.root.visible = false;
    this.root.scale.setScalar(0.001);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = false;
      }
    });
    this.mats = cloneMaterials(this.root);
    for (const m of this.mats) {
      m.userData.baseEmissive = m.emissive ? m.emissive.clone() : new THREE.Color(0, 0, 0);
      m.userData.baseIntensity = m.emissiveIntensity ?? 1;
      m.userData.baseName = m.name || '';
    }
    this.nodes = {};
    this.rest = {};
    for (const name of NODE_SETS[type]) {
      const node = findNode(this.root, name);
      this.nodes[name] = node;
      if (node) {
        this.rest[name] = {
          pos: node.position.clone(),
          rot: new THREE.Euler(node.rotation.x, node.rotation.y, node.rotation.z, node.rotation.order),
        };
      }
    }
    game.scene.add(this.root);
  }

  getForward(out) {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  getMuzzleWorld(name, out) {
    this.root.updateMatrixWorld(true);
    const node = this.nodes[name];
    if (node) return node.getWorldPosition(out);
    const f = this.getForward(this._v3);
    if (name === 'Muzzle_L') return out.set(this.pos.x - f.z * 1.1 + f.x * 1.15, 1.42, this.pos.z + f.x * 1.1 + f.z * 1.15);
    if (name === 'Muzzle_R') return out.set(this.pos.x + f.z * 1.1 + f.x * 1.15, 1.42, this.pos.z - f.x * 1.1 + f.z * 1.15);
    if (this.type === 'spitter') return out.set(this.pos.x + f.x * 0.85, 1.04 + this.bodyBob, this.pos.z + f.z * 0.85);
    return out.set(this.pos.x + f.x * 0.9, 1.2, this.pos.z + f.z * 0.9);
  }

  /** Fill `out` with hit spheres: {x,y,z,r,part,mult}. Core/head spheres give crits. */
  getHitSpheres(out) {
    out.length = 0;
    const p = this.pos;
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    if (this.type === 'stalker') {
      const bob = this.bobY;
      out.push({ x: p.x + fx * 0.04, y: 1.02 + bob, z: p.z + fz * 0.04, r: 0.56, part: 'body', mult: 1 });
      out.push({ x: p.x + fx * 0.58, y: 1.33 + bob, z: p.z + fz * 0.58, r: 0.27, part: 'head', mult: 1.8 });
      out.push({ x: p.x - fx * 0.05, y: 0.55 + bob * 0.5, z: p.z - fz * 0.05, r: 0.42, part: 'body', mult: 1 });
    } else if (this.type === 'spitter') {
      const bob = this.bodyBob;
      out.push({ x: p.x + fx * 0.02, y: 1.31 + bob, z: p.z + fz * 0.02, r: 0.56, part: 'body', mult: 1 });
      out.push({ x: p.x + fx * 0.50, y: 1.33 + bob, z: p.z + fz * 0.50, r: 0.27, part: 'head', mult: 1.8 });
      out.push({ x: p.x, y: 1.30 + bob - 0.30, z: p.z, r: 0.30, part: 'body', mult: 1 });
    } else {
      const bob = this.bobY;
      out.push({ x: p.x + fx * 0.86, y: 2.27 + bob, z: p.z + fz * 0.86, r: 0.44, part: 'core', mult: 2.0 });
      out.push({ x: p.x + fx * 0.05, y: 2.32 + bob, z: p.z + fz * 0.05, r: 0.96, part: 'body', mult: 1 });
      out.push({ x: p.x, y: 1.55 + bob * 0.5, z: p.z, r: 0.80, part: 'body', mult: 1 });
      out.push({ x: p.x + fx * 0.30, y: 2.97 + bob, z: p.z + fz * 0.30, r: 0.31, part: 'body', mult: 1 });
      out.push({ x: p.x + rx * 0.62, y: 0.78, z: p.z + rz * 0.62, r: 0.52, part: 'body', mult: 1 });
      out.push({ x: p.x - rx * 0.62, y: 0.78, z: p.z - rz * 0.62, r: 0.52, part: 'body', mult: 1 });
    }
    return out;
  }

  takeDamage(amount) {
    if (this.state !== 'active') return { killed: false, blocked: true };
    if (this.remove) return { killed: false, blocked: true };
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashT = 0.09;
    if (this.hp <= 0) {
      this._die();
      return { killed: true };
    }
    return { killed: false };
  }

  _die() {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.deathT = 0;
    this.windup = 0;
    this.attackAnim = 0;
    this.bossAttack = null;
    this.moving = false;
    this.moveSpeed = 0;
    this.game.onEnemyKilled(this);
  }

  // -------------------------------------------------------------------------
  // Update loop
  // -------------------------------------------------------------------------
  update(dt, player, game) {
    if (this.removed) return;
    if (this.state === 'spawning') {
      this.spawnT -= dt;
      this.spawnEmitT -= dt;
      if (this.spawnT <= 0) {
        this.state = 'active';
        this.root.visible = true;
        this.scaleIn = 0;
        if (game.onEnemyActivated) game.onEnemyActivated(this);
      }
      return;
    }
    if (this.state === 'dead') {
      this._updateDeath(dt, game);
      return;
    }
    // active
    if (this.hitFlashT > 0) this.hitFlashT = Math.max(0, this.hitFlashT - dt);
    this.scaleIn = Math.min(1, this.scaleIn + dt / 0.24);
    const sc = this.isBoss ? 0.72 + 0.28 * easeOutCubic(this.scaleIn) : 0.35 + 0.65 * easeOutCubic(this.scaleIn);
    this.root.scale.setScalar(sc);

    if (game.over) {
      this.moving = false;
      this.moveSpeed = 0;
      this.windup = 0;
      this.bossAttack = null;
      this._animate(dt, game);
    } else if (this.type === 'stalker') {
      this._updateStalker(dt, player, game);
      this._animate(dt, game);
    } else if (this.type === 'spitter') {
      this._updateSpitter(dt, player, game);
      this._animate(dt, game);
    } else {
      this._updateJuggernaut(dt, player, game);
      this._animate(dt, game);
    }
    this.root.position.set(this.pos.x, 0, this.pos.z);
    this.root.rotation.y = this.yaw;
    this._updateGlow(game.time);
  }

  // -------------------------------------------------------------------------
  // Movement helpers
  // -------------------------------------------------------------------------
  _followPath(dt, targetX, targetZ, speed, grid, game) {
    this.pathT -= dt;
    const movedGoal = Math.hypot(targetX - this.pathGoal.x, targetZ - this.pathGoal.y);
    if (!this.path.length || this.pathT <= 0 || movedGoal > 1.4) {
      this.path = grid.findPath(this.pos.x, this.pos.z, targetX, targetZ);
      this.pathIdx = 0;
      this.pathT = 0.42 + Math.random() * 0.22;
      this.pathGoal.set(targetX, targetZ);
    }
    let wp = null;
    let guard = 0;
    while (this.pathIdx < this.path.length && guard++ < 100) {
      const p = this.path[this.pathIdx];
      const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      const isLast = this.pathIdx === this.path.length - 1;
      if (d < (isLast ? 0.22 : 0.58)) {
        this.pathIdx++;
        continue;
      }
      wp = p;
      break;
    }
    if (!wp) wp = { x: targetX, z: targetZ };
    let dx = wp.x - this.pos.x;
    let dz = wp.z - this.pos.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) {
      this.moving = false;
      this.moveSpeed = 0;
      return;
    }
    let nx = dx / len;
    let nz = dz / len;
    // separation from other active enemies
    let sx = 0;
    let sz = 0;
    const enemies = game.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const o = enemies[i];
      if (o === this || o.state !== 'active') continue;
      const ox = this.pos.x - o.pos.x;
      const oz = this.pos.z - o.pos.z;
      const minD = this.def.radius + o.def.radius + 0.28;
      const d = Math.hypot(ox, oz);
      if (d > 0.001 && d < minD) {
        const w = (minD - d) / minD;
        sx += (ox / d) * w;
        sz += (oz / d) * w;
      }
    }
    // if the player is in the way, don't grind through them
    const pdx = this.pos.x - game.player.x;
    const pdz = this.pos.z - game.player.z;
    const pd = Math.hypot(pdx, pdz);
    const minP = this.def.radius + 0.5;
    if (pd > 0.001 && pd < minP) {
      const w = (minP - pd) / minP;
      sx += (pdx / pd) * w * 1.4;
      sz += (pdz / pd) * w * 1.4;
    }
    const sepStrength = this.isBoss ? 0.35 : 1.25;
    let vx = nx + sx * sepStrength;
    let vz = nz + sz * sepStrength;
    const vl = Math.hypot(vx, vz) || 1;
    vx /= vl;
    vz /= vl;
    this.pos.x += vx * speed * dt;
    this.pos.z += vz * speed * dt;
    resolveCircle(this.pos, this.def.radius, ARENA.obstacles, ARENA.bounds);
    this.moving = true;
    this.moveSpeed = speed;
    this.lastMoveDirX = nx;
    this.lastMoveDirZ = nz;
  }

  _strafe(dt, speed, player) {
    this.strafeT -= dt;
    if (this.strafeT <= 0) {
      this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      this.strafeT = rand(1.3, 2.8);
    }
    const dx = player.x - this.pos.x;
    const dz = player.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const tx = (-dz / d) * this.strafeDir;
    const tz = (dx / d) * this.strafeDir;
    this.pos.x += tx * speed * dt;
    this.pos.z += tz * speed * dt;
    const hit = resolveCircle(this.pos, this.def.radius, ARENA.obstacles, ARENA.bounds);
    if (hit) {
      this.strafeT = 0.05;
      this.strafeDir *= -1;
    }
    this.moving = true;
    this.moveSpeed = speed;
  }

  // -------------------------------------------------------------------------
  // STALKER
  // -------------------------------------------------------------------------
  _updateStalker(dt, player, game) {
    const dx = player.x - this.pos.x;
    const dz = player.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const targetYaw = dirToYaw(dx, dz);
    this.moving = false;
    this.moveSpeed = 0;
    this.attackCooldown -= dt;

    if (this.windup > 0) {
      this.windup -= dt;
      this.yaw = dampAngle(this.yaw, targetYaw, 15, dt);
      const f = yawToDir(this.yaw);
      this.pos.x += f.x * 2.7 * dt;
      this.pos.z += f.z * 2.7 * dt;
      resolveCircle(this.pos, this.def.radius, ARENA.obstacles, ARENA.bounds);
      if (this.windup <= 0) {
        const dNow = dist2D(this.pos.x, this.pos.z, player.x, player.z);
        if (dNow < 2.6 && !segmentBlockedXZ(this.pos.x, this.pos.z, player.x, player.z, 0.9, 0.05)) {
          game.damagePlayer(this.def.meleeDamage);
        }
        this.attackCooldown = this.def.meleeCooldown + rand(0, 0.28);
        this.attackAnim = 0.26;
      }
    } else if (this.attackAnim > 0) {
      this.attackAnim -= dt;
      this.yaw = dampAngle(this.yaw, targetYaw, 10, dt);
      // drift forward slightly during recovery
      const f = yawToDir(this.yaw);
      this.pos.x += f.x * 0.8 * dt;
      this.pos.z += f.z * 0.8 * dt;
      resolveCircle(this.pos, this.def.radius, ARENA.obstacles, ARENA.bounds);
    } else if (dist < 2.08 && this.attackCooldown <= 0) {
      this.windup = 0.34;
      this.yaw = targetYaw;
    } else {
      const speed = this.def.speed * this.speedMul * (this.hp < this.maxHp * 0.3 ? 1.07 : 1);
      this._followPath(dt, player.x, player.z, speed, navNormal, game);
      if (dist < 3.8) this.yaw = dampAngle(this.yaw, targetYaw, 12, dt);
      else if (this.moving) this.yaw = dampAngle(this.yaw, dirToYaw(this.lastMoveDirX, this.lastMoveDirZ), 10, dt);
    }
  }

  // -------------------------------------------------------------------------
  // SPITTER
  // -------------------------------------------------------------------------
  _updateSpitter(dt, player, game) {
    const dx = player.x - this.pos.x;
    const dz = player.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const targetYaw = dirToYaw(dx, dz);
    const los = hasLOS(this.pos.x, this.pos.z, player.x, player.z, 1.18);
    this.moving = false;
    this.moveSpeed = 0;
    this.attackCooldown -= dt;
    this.yaw = dampAngle(this.yaw, targetYaw, 9, dt);

    if (this.windup > 0) {
      this.windup -= dt;
      const sdx = player.x - this.pos.x;
      const sdz = player.z - this.pos.z;
      const sd = Math.hypot(sdx, sdz) || 1;
      const tx = (-sdz / sd) * this.strafeDir;
      const tz = (sdx / sd) * this.strafeDir;
      this.pos.x += tx * 1.25 * dt;
      this.pos.z += tz * 1.25 * dt;
      if (resolveCircle(this.pos, this.def.radius, ARENA.obstacles, ARENA.bounds)) this.strafeDir *= -1;
      this.moving = true;
      this.moveSpeed = 1.25;
      if (this.windup <= 0) {
        this._fireSpitterBolt(game, player);
        this.attackCooldown = rand(2.05, 2.75);
        this.recoil = 1;
      }
      return;
    }

    if (los && dist < 25 && this.attackCooldown <= 0) {
      this.windup = 0.58;
      return;
    }

    if (dist > 13.5 || !los) {
      this._followPath(dt, player.x, player.z, this.def.speed * this.speedMul, navNormal, game);
      this.yaw = dampAngle(this.yaw, targetYaw, 9, dt);
    } else if (dist < 6.5) {
      const ax = -dx / (dist || 1);
      const az = -dz / (dist || 1);
      const sp = this.def.speed * 1.05;
      this.pos.x += ax * sp * dt;
      this.pos.z += az * sp * dt;
      const hit = resolveCircle(this.pos, this.def.radius, ARENA.obstacles, ARENA.bounds);
      if (hit) this.strafeDir *= -1;
      // blend in a little strafe so they do not back into a corner
      const tx = (-dz / (dist || 1)) * this.strafeDir;
      const tz = (dx / (dist || 1)) * this.strafeDir;
      this.pos.x += tx * sp * 0.35 * dt;
      this.pos.z += tz * sp * 0.35 * dt;
      resolveCircle(this.pos, this.def.radius, ARENA.obstacles, ARENA.bounds);
      this.moving = true;
      this.moveSpeed = sp;
    } else {
      this._strafe(dt, 2.55, player);
    }
  }

  _fireSpitterBolt(game, player) {
    const origin = this.getMuzzleWorld('Muzzle', new THREE.Vector3());
    const lead = 0.15;
    const tx = player.x + (player.velX || 0) * lead + rand(-0.28, 0.28);
    const ty = 1.08 + (player.y || 0) + rand(-0.12, 0.2);
    const tz = player.z + (player.velZ || 0) * lead + rand(-0.28, 0.28);
    const dir = new THREE.Vector3(tx - origin.x, ty - origin.y, tz - origin.z).normalize();
    game.spawnBolt(origin, dir, {
      speed: 17.5, damage: 11, radius: 0.21, kind: 'spitter', color: 0xff4bdc,
    });
  }

  // -------------------------------------------------------------------------
  // JUGGERNAUT / WARDEN PRIME
  // -------------------------------------------------------------------------
  _updateJuggernaut(dt, player, game) {
    const dx = player.x - this.pos.x;
    const dz = player.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const targetYaw = dirToYaw(dx, dz);
    this.moving = false;
    this.moveSpeed = 0;
    this.yaw = dampAngle(this.yaw, targetYaw, 3.4, dt);
    this.barrageCd -= dt;
    this.slamCd -= dt;

    const ratio = this.hp / this.maxHp;
    if (!this.adds1 && ratio < 0.66) {
      this.adds1 = true;
      game.spawnBossAdds(2);
      game.enemyReinforcements();
    }
    if (!this.adds2 && ratio < 0.33) {
      this.adds2 = true;
      this.enraged = true;
      game.spawnBossAdds(2);
      game.enemyReinforcements();
    }

    const atk = this.bossAttack;
    if (atk) {
      atk.t += dt;
      if (atk.type === 'barrage') {
        const total = atk.windup + 3 * 0.17 + 0.24;
        while (atk.shotsFired < 3 && atk.t >= atk.windup + atk.shotsFired * 0.17) {
          this._bossFireShot(game, player, atk.shotsFired);
          atk.shotsFired++;
        }
        if (atk.t >= total) {
          this.bossAttack = null;
          this.barrageCd = (this.enraged ? 1.8 : 2.35) + rand(0, 0.4);
        }
      } else {
        // slam
        if (!atk.done && atk.t >= atk.windup) {
          atk.done = true;
          this.slamCd = 3.9;
          game.bossSlam(this, player, 5.2, 24);
        }
        if (atk.t >= atk.windup + 0.6) this.bossAttack = null;
      }
      this.recoil = damp(this.recoil, 0, 9, dt);
      return;
    }

    const speed = this.def.speed * (this.enraged ? 1.18 : 1) * this.speedMul;
    if (dist > 8.5) {
      this._followPath(dt, player.x, player.z, speed, navBoss, game);
    } else if (dist > 4.7) {
      this._strafe(dt, 0.82 * (this.enraged ? 1.25 : 1), player);
    } else {
      // step back slightly when the player hugs the boss
      const ax = -dx / (dist || 1);
      const az = -dz / (dist || 1);
      this.pos.x += ax * 0.9 * dt;
      this.pos.z += az * 0.9 * dt;
      resolveCircle(this.pos, this.def.radius, ARENA.obstacles, ARENA.bounds);
      this.moving = true;
      this.moveSpeed = 0.9;
    }

    if (dist < 5.0 && this.slamCd <= 0) {
      this.bossAttack = { type: 'slam', t: 0, windup: 0.64, done: false };
    } else if (dist < 30 && this.barrageCd <= 0 && hasLOS(this.pos.x, this.pos.z, player.x, player.z, 1.35)) {
      this.bossAttack = { type: 'barrage', t: 0, windup: 0.62, shotsFired: 0 };
    }
    this.recoil = damp(this.recoil, 0, 9, dt);
  }

  _bossFireShot(game, player, idx) {
    const tag = idx % 2 === 0 ? 'Muzzle_L' : 'Muzzle_R';
    this.root.updateMatrixWorld(true);
    const origin = this.getMuzzleWorld(tag, new THREE.Vector3());
    const lead = 0.22;
    const tx = player.x + (player.velX || 0) * lead + rand(-0.3, 0.3);
    const ty = 1.02 + (player.y || 0) + rand(-0.12, 0.2);
    const tz = player.z + (player.velZ || 0) * lead + rand(-0.3, 0.3);
    const dir = new THREE.Vector3(tx - origin.x, ty - origin.y, tz - origin.z).normalize();
    const fan = idx === 1 ? 0 : idx === 0 ? -0.065 : 0.065;
    dir.applyAxisAngle(UP, fan + rand(-0.02, 0.02));
    game.spawnBolt(origin, dir, {
      speed: 15.8, damage: 14, radius: 0.27, kind: 'boss', color: 0xff7a2c,
    });
    this.recoil = 1;
    this.lastFireArm = tag;
  }

  // -------------------------------------------------------------------------
  // Animation
  // -------------------------------------------------------------------------
  _animate(dt, game) {
    const n = this.nodes;
    const t = game.time + this.phase;
    if (this.type === 'stalker') {
      this.moveBlend = damp(this.moveBlend, this.moving ? 1 : 0, 10, dt);
      const mb = this.moveBlend;
      const animSpeed = this.moving ? 8.2 + this.moveSpeed * 0.95 : 2.1 + (this.windup > 0 ? 9 : 0);
      this.walkPhase += dt * animSpeed;
      const s = Math.sin(this.walkPhase);
      const c = Math.cos(this.walkPhase);
      const windupF = this.windup > 0 ? 1 - clamp(this.windup / 0.34, 0, 1) : 0;
      const attackF = this.attackAnim > 0 ? Math.sin(clamp(this.attackAnim / 0.26, 0, 1) * Math.PI) : 0;
      this.bobY = Math.abs(c) * 0.055 * mb;
      let armRaise = 0;
      if (this.windup > 0) armRaise = Math.sin(windupF * Math.PI * 0.5) * 1.15;
      else if (this.attackAnim > 0) armRaise = -attackF * 0.55;
      if (n.Torso && this.rest.Torso) {
        n.Torso.position.y = this.rest.Torso.pos.y + this.bobY;
        n.Torso.rotation.x = -0.055 * mb - 0.24 * (this.windup > 0 ? Math.sin(windupF * Math.PI * 0.6) : 0) - 0.16 * attackF;
        n.Torso.rotation.z = s * 0.04 * mb;
        n.Torso.rotation.y = s * 0.05 * mb;
      }
      if (n.Leg_L) n.Leg_L.rotation.x = s * 0.62 * mb;
      if (n.Leg_R) n.Leg_R.rotation.x = -s * 0.62 * mb;
      if (n.Arm_L) {
        n.Arm_L.rotation.x = -s * 0.24 * mb + armRaise;
        n.Arm_L.rotation.z = 0.04 + armRaise * 0.1;
      }
      if (n.Arm_R) {
        n.Arm_R.rotation.x = s * 0.24 * mb + armRaise;
        n.Arm_R.rotation.z = -0.04 - armRaise * 0.1;
      }
      if (n.Head) {
        n.Head.rotation.x = 0.06 + c * 0.045 * mb - 0.16 * armRaise;
        n.Head.rotation.y = (1 - mb) * Math.sin(t * 1.6) * 0.12;
        n.Head.rotation.z = s * 0.03 * mb;
      }
      if (n.Tail) {
        n.Tail.rotation.y = Math.sin(game.time * 2.6 + this.phase + this.walkPhase * 0.45) * 0.3 * (0.7 + mb * 0.5);
        n.Tail.rotation.x = Math.sin(t * 1.9) * 0.08 - 0.14 * armRaise;
      }
    } else if (this.type === 'spitter') {
      this.moveBlend = damp(this.moveBlend, this.moving ? 1 : 0, 6, dt);
      const mb = this.moveBlend;
      const windF = this.windup > 0 ? 1 - clamp(this.windup / 0.58, 0, 1) : 0;
      this.bodyBob = Math.sin(t * 2.6) * 0.10;
      this.recoil = damp(this.recoil, 0, 10, dt);
      if (n.Body && this.rest.Body) {
        n.Body.position.y = 1.30 + this.bodyBob;
        n.Body.rotation.x = 0.035 * Math.sin(t * 1.9) - this.recoil * 0.09 + windF * 0.07;
        n.Body.rotation.z = -this.strafeDir * 0.13 * mb - Math.sin(t * 2.4) * 0.025;
        n.Body.rotation.y = this.windup > 0 ? Math.sin(t * 34) * 0.012 : 0;
      }
      if (n.Fin_L) n.Fin_L.rotation.z = -0.07 - Math.sin(t * 3.1) * 0.13 - mb * 0.06;
      if (n.Fin_R) n.Fin_R.rotation.z = 0.07 + Math.sin(t * 3.1) * 0.13 + mb * 0.06;
      if (n.Cannon && this.rest.Cannon) {
        n.Cannon.position.z = this.rest.Cannon.pos.z + this.recoil * 0.12;
        n.Cannon.rotation.x = windF * 0.10 - this.recoil * 0.10;
      }
      if (n.HoverRing) {
        n.HoverRing.rotation.y = t * 1.8;
        n.HoverRing.rotation.x = Math.sin(t * 2.2) * 0.16;
        const sc = 1 + Math.sin(t * 5.2) * 0.035 + windF * 0.08;
        n.HoverRing.scale.set(sc, sc, sc);
      }
    } else {
      // JUGGERNAUT
      this.moveBlend = damp(this.moveBlend, this.moving ? 1 : 0, 5, dt);
      const mb = this.moveBlend;
      const animSpeed = 2.9 + this.moveSpeed * 0.95;
      if (this.moving) this.walkPhase += dt * animSpeed;
      const s = Math.sin(this.walkPhase);
      const c = Math.cos(this.walkPhase);
      this.recoil = damp(this.recoil, 0, 9, dt);
      let armRaise = 0;
      let armSwing = 0;
      let torsoPitch = 0;
      let torsoLift = 0;
      const atk = this.bossAttack;
      if (atk) {
        if (atk.type === 'barrage') {
          const k = atk.t / atk.windup;
          armRaise = 0.38 * smoothstep(0, 0.62, k) * (1 - smoothstep(0.98, 1.42, k));
          armSwing = 0.05 * this.recoil;
        } else {
          const p = clamp(atk.t / atk.windup, 0, 1);
          if (!atk.done) {
            armRaise = 1.05 * smoothstep(0, 0.72, p);
            torsoLift = 0.09 * smoothstep(0, 0.75, p);
            torsoPitch = 0.07 * smoothstep(0, 0.75, p);
          } else {
            const q = clamp((atk.t - atk.windup) / 0.6, 0, 1);
            const slamCurve = Math.sin(clamp(q * 2.6, 0, 1) * Math.PI);
            armRaise = 1.05 * (1 - smoothstep(0, 0.2, q)) - 0.65 * slamCurve;
            armSwing = -0.55 * slamCurve;
            torsoPitch = -0.22 * slamCurve;
            torsoLift = 0.04 * slamCurve;
          }
        }
      }
      const legSwing = s * 0.31 * mb;
      if (n.Leg_L) n.Leg_L.rotation.x = legSwing;
      if (n.Leg_R) n.Leg_R.rotation.x = -legSwing;
      this.bobY = (this.moving ? Math.abs(c) * 0.085 * mb : Math.sin(t * 1.5) * 0.025) + torsoLift;
      if (n.Torso && this.rest.Torso) {
        n.Torso.position.y = this.rest.Torso.pos.y + this.bobY;
        n.Torso.rotation.x = -0.035 - 0.045 * mb + torsoPitch;
        n.Torso.rotation.z = s * 0.042 * mb;
        n.Torso.rotation.y = s * 0.075 * mb;
      }
      const rec = this.recoil * 0.11;
      const lRec = this.lastFireArm === 'Muzzle_L' ? rec : 0;
      const rRec = this.lastFireArm === 'Muzzle_R' ? rec : 0;
      if (n.Arm_L) {
        n.Arm_L.rotation.x = -s * 0.20 * mb + armRaise + armSwing + lRec;
        n.Arm_L.rotation.z = 0.045;
      }
      if (n.Arm_R) {
        n.Arm_R.rotation.x = s * 0.20 * mb + armRaise + armSwing + rRec;
        n.Arm_R.rotation.z = -0.045;
      }
      if (n.Head) {
        n.Head.rotation.y = -s * 0.06 * mb + Math.sin(t * 0.85) * 0.07;
        n.Head.rotation.x = 0.04 + (atk ? 0.05 : 0);
      }
      if (n.Core) {
        n.Core.rotation.z = t * 0.9;
        const lift = atk && atk.type === 'barrage' ? 0.06 * Math.sin(clamp(atk.t / atk.windup, 0, 1) * Math.PI) : 0;
        n.Core.scale.setScalar(1 + Math.sin(t * 4.2) * 0.045 + (this.enraged ? 0.055 : 0) + lift);
      }
    }
  }

  _updateGlow(t) {
    const flashK = clamp(this.hitFlashT / 0.09, 0, 1);
    const windupF = this.windup > 0 ? 1 - clamp(this.windup / 0.58, 0, 1) : 0;
    const atkK = this.bossAttack ? 0.35 : 0;
    for (let i = 0; i < this.mats.length; i++) {
      const m = this.mats[i];
      const u = m.userData;
      if (!u.baseEmissive) continue;
      let intensity = u.baseIntensity;
      const nm = u.baseName;
      if (nm === 'SpitterMagenta') {
        intensity = u.baseIntensity * (1 + 0.24 * Math.sin(t * 5.0) + windupF * 1.5);
      } else if (nm === 'SpitterMagentaDim') {
        intensity = u.baseIntensity * (1 + 0.2 * Math.sin(t * 5.0 + 1) + windupF * 0.8);
      } else if (nm === 'BossCore') {
        intensity = u.baseIntensity * (1 + 0.26 * Math.sin(t * 4.4) + (this.enraged ? 0.38 : 0) + atkK);
      } else if (nm === 'BossHeat') {
        intensity = u.baseIntensity * (1 + 0.22 * Math.sin(t * 3.8 + 1) + (this.enraged ? 0.5 : 0) + atkK * 0.8);
      } else if (nm === 'BossVisor') {
        intensity = u.baseIntensity * (1 + 0.18 * Math.sin(t * 6.0 + this.phase));
      } else if (nm === 'EnemyRed') {
        intensity = u.baseIntensity * (1 + 0.14 * Math.sin(t * 5.2 + this.phase));
      }
      if (flashK > 0) {
        m.emissive.copy(u.baseEmissive).lerp(WHITE, flashK * 0.85);
        m.emissiveIntensity = intensity + 4.2 * flashK;
      } else {
        m.emissive.copy(u.baseEmissive);
        m.emissiveIntensity = intensity;
      }
    }
  }

  _updateDeath(dt, game) {
    this.deathT += dt;
    const r = this.root;
    const n = this.nodes;
    if (this.isBoss) {
      this._updateGlow(game.time);
      this.bossExplosionT -= dt;
      if (this.bossExplosionT <= 0 && this.deathT < 2.5) {
        this.bossExplosionT = 0.17;
        const p = new THREE.Vector3(
          this.pos.x + rand(-1.25, 1.25),
          rand(0.5, 3.1),
          this.pos.z + rand(-1.25, 1.25)
        );
        game.fxBurst({
          pos: p, count: 26, colors: [0xffd27a, 0xff7a2a, 0xffffff], speed: 8.5, life: 0.65,
          size: 0.17, gravity: 9, up: 1.6, ring: { color: 0xff8a3c, maxRadius: 3.2, life: 0.5 },
          flash: { color: 0xff8a3c, intensity: 70, distance: 20, life: 0.24 },
          sound: 'explosion', size2: 0.85, soundAtt: 0.85,
        });
      }
      const k = clamp(this.deathT / 1.6, 0, 1);
      r.position.x = this.pos.x + Math.sin(this.deathT * 46) * 0.055 * (1 - k);
      r.position.z = this.pos.z + Math.cos(this.deathT * 39) * 0.055 * (1 - k);
      r.position.y = -0.55 * k * k;
      r.rotation.z = this.deathSide * 0.52 * easeOutCubic(k);
      r.rotation.x = 0.22 * k;
      if (n.Torso) n.Torso.rotation.x = -0.35 * k;
      if (n.Head) n.Head.rotation.x = 0.5 * k;
      if (n.Arm_L) { n.Arm_L.rotation.x = 0.45 * k; n.Arm_L.rotation.z = 0.35 * k; }
      if (n.Arm_R) { n.Arm_R.rotation.x = 0.45 * k; n.Arm_R.rotation.z = -0.35 * k; }
      if (this.deathT > 2.9) this.remove = true;
      if (this.deathT > 2.2 && !this.finalBlastDone) {
        this.finalBlastDone = true;
        game.fxBurst({
          pos: new THREE.Vector3(this.pos.x, 2.0, this.pos.z), count: 90, colors: [0xffffff, 0xffc36b, 0xff6a2a, 0xff3b2a],
          speed: 14, life: 1.1, size: 0.26, gravity: 7, up: 2.5,
          ring: { color: 0xff7a3c, maxRadius: 7.5, life: 0.8, startRadius: 0.6 },
          flash: { color: 0xffb06a, intensity: 160, distance: 32, life: 0.5 },
          sound: 'explosion', size2: 2.3, soundAtt: 1.2,
        });
        if (game.onBossFinalBlast) game.onBossFinalBlast();
      }
    } else {
      const k = clamp(this.deathT / 0.5, 0, 1);
      r.rotation.z = this.deathSide * 1.25 * easeOutCubic(k);
      r.position.y = -0.4 * k * k;
      const sc = Math.max(0.3, 1 - 0.55 * k * k);
      r.scale.setScalar(sc);
      if (this.deathT > 0.55) this.remove = true;
    }
  }

  dispose() {
    this.removed = true;
    if (this.root.parent) this.root.parent.remove(this.root);
    for (const m of this.mats) m.dispose();
  }
}
