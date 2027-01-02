import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, clamp, lerp, rand, easeOutCubic } from './utils.js';

// ---------------------------------------------------------------------------
// GPU point particles (additive, per-particle colour + size)
// ---------------------------------------------------------------------------
export class Particles {
  constructor(scene, max = 1400) {
    this.max = max;
    this.cursor = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.base = new Float32Array(max * 3);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.sizeBase = new Float32Array(max);
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -999;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 200);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 900 } },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        varying vec3 vColor;
        uniform float uScale;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.6, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d = length(p);
          float a = smoothstep(0.5, 0.0, d);
          a *= a;
          if (a < 0.008) discard;
          gl_FragColor = vec4(vColor * a * 1.75, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
    this.geo = geo;
    this.mat = mat;
    this._dirty = false;
    this._colorCache = new Map();
  }

  _color(c) {
    if (c && c.isColor) return c;
    let col = this._colorCache.get(c);
    if (!col) {
      col = new THREE.Color(c);
      this._colorCache.set(c, col);
    }
    return col;
  }

  setViewport(heightPx) {
    this.mat.uniforms.uScale.value = heightPx * 0.95;
  }

  spawn(origin, opts = {}) {
    const count = opts.count ?? 8;
    const colorsIn = opts.colors ?? [opts.color ?? 0xffffff];
    const colors = colorsIn.map((c) => this._color(c));
    const speed = opts.speed ?? 6;
    const speedVar = opts.speedVar ?? 0.65;
    const life = opts.life ?? 0.45;
    const lifeVar = opts.lifeVar ?? 0.4;
    const size = opts.size ?? 0.12;
    const sizeVar = opts.sizeVar ?? 0.4;
    const gravity = opts.gravity ?? 8;
    const drag = opts.drag ?? 1.6;
    const dir = opts.dir || null;
    const spread = opts.spread ?? 1.0;
    const jitter = opts.jitter ?? 0.04;
    const up = opts.up ?? 0;
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const p = i * 3;
      this.pos[p] = origin.x + (Math.random() - 0.5) * 2 * jitter;
      this.pos[p + 1] = origin.y + (Math.random() - 0.5) * 2 * jitter;
      this.pos[p + 2] = origin.z + (Math.random() - 0.5) * 2 * jitter;
      let rx, ry, rz, l;
      do {
        rx = Math.random() * 2 - 1;
        ry = Math.random() * 2 - 1;
        rz = Math.random() * 2 - 1;
        l = Math.hypot(rx, ry, rz);
      } while (l < 0.05 || l > 1);
      rx /= l; ry /= l; rz /= l;
      if (dir) {
        rx = dir.x + rx * spread;
        ry = dir.y + ry * spread;
        rz = dir.z + rz * spread;
        const ll = Math.hypot(rx, ry, rz) || 1;
        rx /= ll; ry /= ll; rz /= ll;
      }
      const sp = speed * (1 - speedVar + Math.random() * speedVar * 1.35);
      this.vel[p] = rx * sp;
      this.vel[p + 1] = ry * sp + up;
      this.vel[p + 2] = rz * sp;
      const lf = Math.max(0.04, life * (1 - lifeVar + Math.random() * lifeVar * 1.5));
      this.life[i] = lf;
      this.maxLife[i] = lf;
      this.grav[i] = gravity;
      this.drag[i] = drag;
      const c = colors[(Math.random() * colors.length) | 0];
      this.base[p] = c.r;
      this.base[p + 1] = c.g;
      this.base[p + 2] = c.b;
      this.col[p] = c.r;
      this.col[p + 1] = c.g;
      this.col[p + 2] = c.b;
      const sb = size * (1 - sizeVar + Math.random() * sizeVar * 1.4);
      this.sizeBase[i] = sb;
      this.size[i] = sb;
    }
  }

  update(dt) {
    const { max, pos, vel, life, maxLife, col, base, grav, drag, size, sizeBase } = this;
    let any = false;
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) continue;
      any = true;
      life[i] -= dt;
      const p = i * 3;
      if (life[i] <= 0) {
        pos[p + 1] = -999;
        col[p] = col[p + 1] = col[p + 2] = 0;
        size[i] = 0;
        continue;
      }
      const d = Math.exp(-drag[i] * dt);
      vel[p] *= d;
      vel[p + 1] = vel[p + 1] * d - grav[i] * dt;
      vel[p + 2] *= d;
      pos[p] += vel[p] * dt;
      pos[p + 1] += vel[p + 1] * dt;
      pos[p + 2] += vel[p + 2] * dt;
      if (pos[p + 1] < 0.035 && vel[p + 1] < 0) {
        pos[p + 1] = 0.035;
        vel[p + 1] *= -0.35;
        vel[p] *= 0.72;
        vel[p + 2] *= 0.72;
      }
      const r = life[i] / maxLife[i];
      const rr = r * r;
      col[p] = base[p] * rr;
      col[p + 1] = base[p + 1] * rr;
      col[p + 2] = base[p + 2] * rr;
      size[i] = sizeBase[i] * (0.45 + 0.55 * r);
    }
    if (any || this._dirty) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.aColor.needsUpdate = true;
      this.geo.attributes.aSize.needsUpdate = true;
    }
    this._dirty = any;
  }

  clear() {
    this.life.fill(0);
    for (let i = 0; i < this.max; i++) {
      this.pos[i * 3 + 1] = -999;
      this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
      this.size[i] = 0;
    }
    this._dirty = true;
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Bullet tracers (pooled additive cylinders)
// ---------------------------------------------------------------------------
const UP = new THREE.Vector3(0, 1, 0);
const TRACER_GEO = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
const INSTANCE_WHITE = new THREE.Color(1, 1, 1);

// Add per-instance opacity to a built-in material for InstancedMesh effects.
function addInstanceOpacity(material, cacheKey) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', [
        '#include <common>',
        'attribute float aInstanceOpacity;',
        'varying float vInstanceOpacity;',
      ].join('\n'))
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '\tvInstanceOpacity = aInstanceOpacity;',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInstanceOpacity;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n\tdiffuseColor.a *= vInstanceOpacity;');
  };
  material.customProgramCacheKey = () => cacheKey;
  return material;
}

function makeInstanceBatch(scene, geometry, material, count, order) {
  const opacity = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  opacity.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aInstanceOpacity', opacity);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}

// Pool of items drawn as one InstancedMesh. Active items occupy slots 0..count-1.
class CompactedInstances {
  constructor(scene, geometry, material, count, order, makeItem) {
    this.count = count;
    this.cursor = 0;
    this.activeCount = 0;
    this.items = [];
    for (let i = 0; i < count; i++) this.items.push(makeItem());
    this.mesh = makeInstanceBatch(scene, geometry, material, count, order);
    this.opacity = this.mesh.geometry.attributes.aInstanceOpacity;
    this._mat = new THREE.Matrix4();
  }

  _acquire() {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.count;
    if (!it.active) this.activeCount += 1;
    it.active = true;
    return it;
  }

  _flush() {
    let slot = 0;
    for (const it of this.items) {
      if (!it.active) continue;
      this._mat.compose(it.pos, it.quat, it.scale);
      this.mesh.setMatrixAt(slot, this._mat);
      this.mesh.setColorAt(slot, it.color);
      this.opacity.array[slot] = it.activeOpacity;
      slot += 1;
    }
    this.mesh.count = slot;
    if (slot > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.instanceColor.needsUpdate = true;
      this.opacity.needsUpdate = true;
    }
    this.mesh.visible = slot > 0;
  }

  update(dt) {
    if (this.activeCount === 0) {
      if (this.mesh.visible) { this.mesh.count = 0; this.mesh.visible = false; }
      return;
    }
    for (const it of this.items) {
      if (!it.active) continue;
      it.life -= dt;
      if (it.life <= 0) {
        it.active = false;
        this.activeCount -= 1;
      } else {
        this._updateItem(it);
      }
    }
    this._flush();
  }

  clear() {
    for (const it of this.items) { it.active = false; it.life = 0; }
    this.activeCount = 0;
    this._flush();
  }
}

export class Tracers extends CompactedInstances {
  constructor(scene, count = 30) {
    const material = addInstanceOpacity(new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending,
      depthWrite: false, toneMapped: false,
    }), 'voidline-tracers-v1');
    super(scene, TRACER_GEO, material, count, 4, () => ({
      active: false, life: 0, maxLife: 0.07, opacity: 1, activeOpacity: 0,
      color: new THREE.Color(1, 1, 1), pos: new THREE.Vector3(), quat: new THREE.Quaternion(),
      scale: new THREE.Vector3(1, 1, 1),
    }));
    this._dir = new THREE.Vector3();
  }

  spawn(start, end, color = 0x66fff5, radius = 0.012, life = 0.07, opacity = 0.9) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dz = end.z - start.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.05) return;
    const it = this._acquire();
    this._dir.set(dx / len, dy / len, dz / len);
    it.pos.set(start.x + dx * 0.5, start.y + dy * 0.5, start.z + dz * 0.5);
    it.quat.setFromUnitVectors(UP, this._dir);
    it.scale.set(radius, len, radius);
    it.color.set(color);
    it.opacity = opacity;
    it.activeOpacity = opacity;
    it.life = life;
    it.maxLife = life;
    this._flush();
  }

  _updateItem(it) {
    it.activeOpacity = it.opacity * (it.life / it.maxLife);
  }
}

// ---------------------------------------------------------------------------
// Ground shockwave rings
// ---------------------------------------------------------------------------
const RING_GEO = new THREE.RingGeometry(0.8, 1.0, 64);

export class Shockwaves extends CompactedInstances {
  constructor(scene, count = 12) {
    const material = addInstanceOpacity(new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 1, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }), 'voidline-shockwaves-v1');
    const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    super(scene, RING_GEO, material, count, 3, () => ({
      active: false, life: 0, maxLife: 0.5, startR: 0.3, maxR: 3, opacity: 0.8, activeOpacity: 0,
      color: new THREE.Color(1, 1, 1), pos: new THREE.Vector3(), quat: rot, scale: new THREE.Vector3(1, 1, 1),
    }));
  }

  spawn(pos, opts = {}) {
    const it = this._acquire();
    it.pos.set(pos.x, (pos.y ?? 0) + 0.045, pos.z);
    it.startR = opts.startRadius ?? 0.3;
    it.maxR = opts.maxRadius ?? 3.0;
    it.maxLife = opts.life ?? 0.5;
    it.life = it.maxLife;
    it.opacity = opts.opacity ?? 0.8;
    it.activeOpacity = it.opacity;
    it.scale.setScalar(it.startR);
    it.color.set(opts.color ?? 0x66fff5);
    this._flush();
  }

  _updateItem(it) {
    const t = 1 - it.life / it.maxLife;
    it.scale.setScalar(lerp(it.startR, it.maxR, easeOutCubic(t)));
    it.activeOpacity = it.opacity * Math.pow(1 - t, 1.5);
  }
}

// ---------------------------------------------------------------------------
// Enemy bolts: one instanced draw for cores and one point draw for glows.
// ---------------------------------------------------------------------------
export class BoltBatch {
  constructor(scene, max = 24, glowTex) {
    this.max = max;
    this.activeCount = 0;
    this._pos = new THREE.Vector3();
    this._scale = new THREE.Vector3();
    this._mat = new THREE.Matrix4();
    this._quat = new THREE.Quaternion();
    this._color = new THREE.Color();

    const core = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      max
    );
    core.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    core.frustumCulled = false;
    core.count = 0;
    core.visible = false;
    scene.add(core);
    this.core = core;

    const geo = new THREE.BufferGeometry();
    this.glowPos = new Float32Array(max * 3);
    this.glowColor = new Float32Array(max * 3);
    this.glowSize = new Float32Array(max);
    geo.setAttribute('position', new THREE.BufferAttribute(this.glowPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.glowColor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.glowSize, 1).setUsage(THREE.DynamicDrawUsage));
    const glowMat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: glowTex }, uScale: { value: 600 } },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        varying vec3 vColor;
        uniform float uScale;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.6, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(tex.rgb * vColor, tex.a);
        }`,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    geo.setDrawRange(0, 0);
    const glow = new THREE.Points(geo, glowMat);
    glow.frustumCulled = false;
    glow.visible = false;
    scene.add(glow);
    this.glow = glow;
    this.glowGeo = geo;
    this.glowMat = glowMat;
  }

  setProjection(heightPx, fovDeg) {
    this.glowMat.uniforms.uScale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  sync(pool) {
    const { core, glow, _color: c } = this;
    let slot = 0;
    for (const b of pool) {
      if (!b.active) continue;
      if (slot >= this.max) break;
      const p = slot * 3;
      this._pos.set(b.x, b.y, b.z);
      this._scale.setScalar(b.radius * 0.8);
      this._mat.compose(this._pos, this._quat, this._scale);
      core.setMatrixAt(slot, this._mat);
      c.set(b.color).lerp(INSTANCE_WHITE, 0.62);
      core.setColorAt(slot, c);
      this.glowPos[p] = b.x; this.glowPos[p + 1] = b.y; this.glowPos[p + 2] = b.z;
      c.set(b.color);
      this.glowColor[p] = c.r; this.glowColor[p + 1] = c.g; this.glowColor[p + 2] = c.b;
      this.glowSize[slot] = b.radius * 4.2;
      slot += 1;
    }
    core.count = slot;
    if (slot > 0) {
      core.instanceMatrix.needsUpdate = true;
      core.instanceColor.needsUpdate = true;
      this.glowGeo.attributes.position.needsUpdate = true;
      this.glowGeo.attributes.aColor.needsUpdate = true;
      this.glowGeo.attributes.aSize.needsUpdate = true;
    }
    this.glowGeo.setDrawRange(0, slot);
    core.visible = slot > 0;
    glow.visible = slot > 0;
    this.activeCount = slot;
  }
}

// ---------------------------------------------------------------------------
// Short-lived dynamic point lights (explosions, muzzle pops, etc.)
// ---------------------------------------------------------------------------
export class Flashes {
  constructor(scene, count = 5) {
    this.items = [];
    this.cursor = 0;
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 18, 2);
      // Hidden lights are skipped by the renderer, so idle slots add no shader cost.
      light.visible = false;
      scene.add(light);
      this.items.push({ light, life: 0, maxLife: 0.2, intensity: 0, active: false });
    }
  }

  spawn(pos, color = 0xffaa44, intensity = 50, distance = 16, life = 0.22) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    it.light.position.copy(pos);
    it.light.color.set(color);
    it.light.distance = distance;
    it.light.intensity = intensity;
    it.light.visible = true;
    it.intensity = intensity;
    it.life = life;
    it.maxLife = life;
    it.active = true;
  }

  update(dt) {
    for (const it of this.items) {
      if (!it.active) continue;
      it.life -= dt;
      if (it.life <= 0) {
        it.active = false;
        it.light.intensity = 0;
        it.light.visible = false;
        continue;
      }
      const k = it.life / it.maxLife;
      it.light.intensity = it.intensity * k * k;
    }
  }

  clear() {
    for (const it of this.items) {
      it.active = false;
      it.life = 0;
      it.light.intensity = 0;
      it.light.visible = false;
    }
  }
}

// ---------------------------------------------------------------------------
// Muzzle flash flare texture
// ---------------------------------------------------------------------------
export function makeFlareTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.16, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, 'rgba(160,245,255,0.55)');
  g.addColorStop(0.7, 'rgba(80,200,255,0.12)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.globalCompositeOperation = 'lighter';
  // four-point star spikes
  for (let k = 0; k < 4; k++) {
    ctx.save();
    ctx.translate(64, 64);
    ctx.rotate((k * Math.PI) / 2 + (k % 2 ? 0.22 : -0.08));
    const grad = ctx.createLinearGradient(-62, 0, 62, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.45, 'rgba(210,250,255,0.75)');
    grad.addColorStop(0.5, 'rgba(255,255,255,1)');
    grad.addColorStop(0.55, 'rgba(210,250,255,0.75)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-62, 0);
    ctx.quadraticCurveTo(0, -6, 62, 0);
    ctx.quadraticCurveTo(0, 6, -62, 0);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Sky dome, stars, ringed planet
// ---------------------------------------------------------------------------
function makePlanetTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#15234b');
  g.addColorStop(0.35, '#2c4f86');
  g.addColorStop(0.55, '#4f7db8');
  g.addColorStop(0.75, '#345b94');
  g.addColorStop(1, '#142043');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 34; i++) {
    const y = Math.random() * 256;
    const h = 2 + Math.random() * 14;
    const a = 0.03 + Math.random() * 0.09;
    ctx.fillStyle = Math.random() > 0.45 ? `rgba(190,220,255,${a})` : `rgba(10,20,55,${a * 1.5})`;
    ctx.fillRect(0, y, 512, h);
  }
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * 512;
    const y = 30 + Math.random() * 196;
    const r = 4 + Math.random() * 22;
    const rg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
    rg.addColorStop(0, 'rgba(200,225,255,0.16)');
    rg.addColorStop(0.55, 'rgba(30,55,105,0.12)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  // terminator shading
  const sh = ctx.createLinearGradient(0, 0, 512, 0);
  sh.addColorStop(0, 'rgba(2,5,18,0.72)');
  sh.addColorStop(0.38, 'rgba(2,5,18,0.12)');
  sh.addColorStop(0.68, 'rgba(255,255,255,0.06)');
  sh.addColorStop(1, 'rgba(2,5,18,0.62)');
  ctx.fillStyle = sh;
  ctx.fillRect(0, 0, 512, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function createSky(scene) {
  // gradient dome
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {},
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 horizon = vec3(0.055, 0.055, 0.13);
        vec3 mid = vec3(0.018, 0.035, 0.085);
        vec3 top = vec3(0.006, 0.010, 0.032);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.28, h));
        col = mix(col, top, smoothstep(0.2, 0.85, h));
        float band = exp(-pow((h - 0.10) * 9.0, 2.0));
        float swirl = 0.5 + 0.5 * sin(d.x * 5.0 + d.z * 3.0 + sin(d.x * 2.0) * 1.5);
        col += vec3(0.0, 0.055, 0.075) * band * swirl;
        col += vec3(0.06, 0.015, 0.07) * exp(-pow((h - 0.04) * 14.0, 2.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(360, 32, 20), domeMat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  scene.add(dome);

  // planet
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(27, 48, 32),
    new THREE.MeshBasicMaterial({ map: makePlanetTexture(), fog: false, depthWrite: true, color: 0xcfe2ff })
  );
  planet.position.set(-102, 76, -168);
  planet.rotation.set(0.35, 0.6, 0.25);
  planet.renderOrder = -8;
  scene.add(planet);

  const ringMat1 = new THREE.MeshBasicMaterial({
    color: 0x86b4ff, transparent: true, opacity: 0.3, side: THREE.DoubleSide,
    depthWrite: false, fog: false,
  });
  const ringMat2 = new THREE.MeshBasicMaterial({
    color: 0x4f7be0, transparent: true, opacity: 0.18, side: THREE.DoubleSide,
    depthWrite: false, fog: false,
  });
  const ringGroup = new THREE.Group();
  ringGroup.position.copy(planet.position);
  ringGroup.rotation.set(1.12, 0.22, 0.42);
  const r1 = new THREE.Mesh(new THREE.RingGeometry(36, 48, 72), ringMat1);
  const r2 = new THREE.Mesh(new THREE.RingGeometry(50, 58, 72), ringMat2);
  ringGroup.add(r1, r2);
  scene.add(ringGroup);

  // stars (two layers)
  const makeStars = (count, size, radius, seed) => {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    let s = seed;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      const theta = rnd() * TAU;
      const y = rnd() * 0.95 + 0.03;
      const r = Math.sqrt(1 - y * y);
      positions[i * 3] = Math.cos(theta) * r * radius;
      positions[i * 3 + 1] = y * radius;
      positions[i * 3 + 2] = Math.sin(theta) * r * radius;
      const tint = rnd();
      const c = new THREE.Color().setHSL(tint > 0.7 ? 0.56 : 0.62, 0.35, 0.72 + rnd() * 0.25);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.95,
      depthWrite: false, fog: false, toneMapped: false,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  };
  scene.add(makeStars(950, 1.5, 310, 1337));
  scene.add(makeStars(170, 2.7, 312, 90210));
  return { dome, planet, ringGroup };
}

// ---------------------------------------------------------------------------
// Dust motes + fake volumetric searchlight cones
// ---------------------------------------------------------------------------
function makeDustTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(190,240,255,0.5)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export function createAtmosphere(scene, towerLights) {
  const dustTex = makeDustTexture();
  const count = 260;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = rand(-18, 18);
    positions[i * 3 + 1] = rand(0.3, 8.5);
    positions[i * 3 + 2] = rand(-18, 18);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.11, map: dustTex, color: 0x9fe9ff, transparent: true, opacity: 0.42,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false,
  });
  const dust = new THREE.Points(geo, mat);
  dust.frustumCulled = false;
  scene.add(dust);

  // searchlight cones merged into one draw call
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0x5f8dff, transparent: true, opacity: 0.028, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false,
  });
  const coneGeo = new THREE.ConeGeometry(6.5, 26, 28, 1, true);
  const coneMatrix = (t) => {
    const from = new THREE.Vector3(t.x, t.y, t.z);
    const dir = new THREE.Vector3(t.x * 0.12, 0.4, t.z * 0.12).sub(from);
    const len = dir.length();
    dir.normalize();
    const pos = from.addScaledVector(dir, len * 0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(UP, dir);
    return new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, len / 26, 1));
  };
  const parts = towerLights.map((t) => coneGeo.clone().applyMatrix4(coneMatrix(t)));
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  if (merged) {
    merged.computeBoundingSphere();
    const cone = new THREE.Mesh(merged, coneMat);
    cone.renderOrder = 2;
    scene.add(cone);
  } else {
    for (const t of towerLights) {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.applyMatrix4(coneMatrix(t));
      cone.renderOrder = 2;
      scene.add(cone);
    }
  }
  return dust;
}
