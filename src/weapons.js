import * as THREE from 'three';
import {
  clamp, lerp, damp, rand, TAU, smoothstep, easeInOut, easeOutCubic, findNode,
} from './utils.js';

const WEAPON_ORDER = ['rifle', 'shotgun'];

export const WEAPON_DEFS = {
  rifle: {
    key: 'rifle',
    name: 'VK-9 PULSE RIFLE',
    tag: 'ASSAULT RIFLE',
    magSize: 32,
    reserveStart: 160,
    reserveMax: 256,
    fireInterval: 0.086,
    damage: 24,
    pellets: 1,
    auto: true,
    spreadHip: 1.05,
    spreadAds: 0.18,
    spreadMove: 0.55,
    spreadJump: 2.2,
    spreadPerShot: 0.16,
    spreadMax: 2.6,
    reloadTime: 1.5,
    recoilPitch: 0.44,
    recoilYaw: 0.24,
    recoilAdsMul: 0.7,
    kick: 1.0,
    adsFov: 54,
    hipFov: 82,
    range: 95,
    falloffStart: 0,
    falloffEnd: 0,
    falloffMin: 1,
    tracerColor: 0x74fff4,
    tracerRadius: 0.011,
    tracerOpacity: 0.82,
    flashColor: 0x8ff9ff,
    flashScale: 0.36,
  },
  shotgun: {
    key: 'shotgun',
    name: 'M12 BREACHER',
    tag: 'PUMP SHOTGUN',
    magSize: 6,
    reserveStart: 30,
    reserveMax: 54,
    fireInterval: 0.82,
    damage: 13,
    pellets: 10,
    auto: false,
    spreadHip: 4.4,
    spreadAds: 3.1,
    spreadMove: 0.45,
    spreadJump: 1.0,
    spreadPerShot: 0,
    spreadMax: 0,
    reloadTime: 2.0,
    recoilPitch: 2.35,
    recoilYaw: 0.9,
    recoilAdsMul: 0.82,
    kick: 2.05,
    adsFov: 62,
    hipFov: 82,
    range: 34,
    falloffStart: 8.5,
    falloffEnd: 30,
    falloffMin: 0.32,
    tracerColor: 0xffb866,
    tracerRadius: 0.008,
    tracerOpacity: 0.6,
    flashColor: 0xffc56b,
    flashScale: 0.5,
  },
};

function localPosIn(node, root) {
  const v = new THREE.Vector3();
  let p = node;
  let guard = 0;
  while (p && p !== root && guard++ < 8) {
    v.add(p.position);
    p = p.parent;
  }
  return v;
}

export class WeaponView {
  constructor(camera, templates, flareTexture) {
    this.camera = camera;
    this.root = new THREE.Group();
    this.root.name = 'WeaponViewRoot';
    camera.add(this.root);
    this.items = {};
    this.activeKey = null;
    this.active = null;
    this.flareTexture = flareTexture;

    const configs = {
      rifle: {
        hipPos: new THREE.Vector3(0.255, -0.232, -0.41),
        hipRot: new THREE.Euler(0.015, 0.035, 0.0),
        adsAnchorZ: -0.335,
        flashOffset: -0.045,
      },
      shotgun: {
        hipPos: new THREE.Vector3(0.268, -0.244, -0.44),
        hipRot: new THREE.Euler(0.018, 0.035, 0.0),
        adsAnchorZ: -0.335,
        flashOffset: -0.05,
      },
    };

    for (const key of WEAPON_ORDER) {
      const def = WEAPON_DEFS[key];
      const model = templates[key].scene;
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!m) continue;
          if (m.name === 'HoloGlass') {
            m.transparent = true;
            m.opacity = 0.17;
            m.depthWrite = false;
            m.metalness = 0.0;
            m.roughness = 0.1;
            m.side = THREE.DoubleSide;
          }
        }
      });
      const container = new THREE.Group();
      container.add(model);
      this.root.add(container);
      const muzzle = findNode(model, 'Muzzle');
      const sight = findNode(model, 'SightAnchor');
      const mag = findNode(model, 'Mag');
      const pump = findNode(model, 'Pump');
      const charge = findNode(model, 'ChargeHandle');
      const sightLocal = sight ? localPosIn(sight, model) : new THREE.Vector3(0, 0.255, -0.06);
      const cfg = configs[key];
      const adsPos = new THREE.Vector3(-sightLocal.x, -sightLocal.y, cfg.adsAnchorZ - sightLocal.z);

      let flash = null;
      if (muzzle) {
        const mat = new THREE.SpriteMaterial({
          map: this.flareTexture,
          color: def.flashColor,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
        });
        flash = new THREE.Sprite(mat);
        flash.position.set(0, 0, cfg.flashOffset);
        flash.scale.setScalar(def.flashScale);
        flash.visible = false;
        flash.renderOrder = 999;
        muzzle.add(flash);
      }

      this.items[key] = {
        def,
        container,
        model,
        muzzle,
        sight,
        mag,
        pump,
        charge,
        magRest: mag ? mag.position.clone() : null,
        pumpRest: pump ? pump.position.clone() : null,
        chargeRest: charge ? charge.position.clone() : null,
        hipPos: cfg.hipPos,
        hipRot: cfg.hipRot,
        adsPos,
        flash,
      };
      container.visible = false;
    }

    // animated state
    this.adsT = 0;
    this.sprintT = 0;
    this.moveT = 0;
    this.lookDX = 0;
    this.lookDY = 0;
    this.swayPos = new THREE.Vector2();
    this.swayRot = new THREE.Vector3();
    this.kickZ = 0;
    this.kickRot = 0;
    this.kickRoll = 0;
    this.flashTime = 0;
    this.equipT = 1;
    this.reload = null;
    this.pumpAge = 10;
    this.chargeT = 10;
    this.sprinting = false;
  }

  setActive(key, instant = false) {
    if (!this.items[key]) return;
    for (const k of WEAPON_ORDER) {
      this.items[k].container.visible = k === key;
      if (this.items[k].flash) this.items[k].flash.visible = false;
    }
    this.activeKey = key;
    this.active = this.items[key];
    this.reload = null;
    this.flashTime = 0;
    this.kickZ = 0;
    this.kickRot = 0;
    this.kickRoll = 0;
    this.adsT = instant ? this.adsT : 0;
    this.equipT = instant ? 1 : 0;
    this.pumpAge = 10;
    this.restoreParts();
  }

  restoreParts() {
    const a = this.active;
    if (!a) return;
    if (a.mag && a.magRest) a.mag.position.copy(a.magRest);
    if (a.pump && a.pumpRest) a.pump.position.copy(a.pumpRest);
    if (a.charge && a.chargeRest) a.charge.position.copy(a.chargeRest);
  }

  addLook(dx, dy) {
    this.lookDX += dx;
    this.lookDY += dy;
  }

  onFire(kick = 1, ads = false) {
    const a = this.active;
    if (!a) return;
    const k = kick * (ads ? 0.82 : 1);
    this.kickZ = Math.min(0.105, this.kickZ + 0.032 * k);
    this.kickRot = Math.min(0.18, this.kickRot + 0.05 * k);
    this.kickRoll = clamp(this.kickRoll + rand(-0.022, 0.022) * k, -0.06, 0.06);
    this.flashTime = a.def.key === 'shotgun' ? 0.075 : 0.05;
    if (a.flash) {
      a.flash.visible = true;
      a.flash.material.rotation = rand(0, TAU);
      const s = a.def.flashScale * rand(0.85, 1.18);
      a.flash.scale.set(s, s, 1);
    }
    if (a.def.key === 'shotgun') this.pumpAge = 0;
    else this.chargeT = 0;
  }

  startReload(kind, duration) {
    this.reload = { kind, t: 0, duration, p: 0 };
  }

  endReload() {
    this.reload = null;
    this.restoreParts();
  }

  update(dt, state) {
    const a = this.active;
    if (!a) return;
    const def = a.def;
    const ads = !!state.ads;
    this.adsT = damp(this.adsT, ads ? 1 : 0, 13, dt);
    const wantSprint = !!state.sprint && !ads && !this.reload;
    this.sprintT = damp(this.sprintT, wantSprint ? 1 : 0, 9, dt);
    const moveTarget = state.moving ? clamp(state.speed / 4.8, 0, 1.35) : 0;
    this.moveT = damp(this.moveT, moveTarget, 8, dt);

    const ease = easeInOut(this.adsT);
    const adsMul = 1 - 0.82 * ease;

    // ---- look sway ----
    const lx = clamp(this.lookDX, -150, 150);
    const ly = clamp(this.lookDY, -150, 150);
    this.lookDX = 0;
    this.lookDY = 0;
    this.swayPos.x = damp(this.swayPos.x, clamp(-lx * 0.00042, -0.028, 0.028), 14, dt);
    this.swayPos.y = damp(this.swayPos.y, clamp(ly * 0.00042, -0.024, 0.024), 14, dt);
    this.swayRot.x = damp(this.swayRot.x, clamp(ly * 0.00095, -0.06, 0.06), 14, dt);
    this.swayRot.y = damp(this.swayRot.y, clamp(-lx * 0.00095, -0.065, 0.065), 14, dt);
    this.swayRot.z = damp(this.swayRot.z, clamp(lx * 0.0008, -0.045, 0.045), 12, dt);

    // ---- bob ----
    const bobPhase = state.bobPhase || 0;
    const bobAmt = this.moveT * adsMul;
    const bobX = Math.sin(bobPhase) * 0.013 * bobAmt;
    const bobY = (Math.abs(Math.cos(bobPhase)) * -0.012 + 0.005) * bobAmt;

    // ---- recoil decay ----
    this.kickZ = damp(this.kickZ, 0, 15, dt);
    this.kickRot = damp(this.kickRot, 0, 13, dt);
    this.kickRoll = damp(this.kickRoll, 0, 12, dt);

    // ---- equip raise ----
    if (this.equipT < 1) this.equipT = Math.min(1, this.equipT + dt / 0.26);
    const eqOff = 1 - easeOutCubic(this.equipT);

    // ---- reload animation ----
    let tilt = 0, magDrop = 0, pumpReload = 0;
    if (this.reload) {
      this.reload.t += dt;
      const p = clamp(this.reload.t / this.reload.duration, 0, 1);
      this.reload.p = p;
      tilt = smoothstep(0.0, 0.14, p) * (1 - smoothstep(0.86, 1.0, p));
      if (this.reload.kind === 'rifle') {
        magDrop = smoothstep(0.14, 0.36, p) * (1 - smoothstep(0.58, 0.82, p));
      } else {
        // same tilt, plus the pump jiggles as shells are thumbed in
        pumpReload = smoothstep(0.08, 0.22, p) * (1 - smoothstep(0.84, 0.97, p));
        const pulse = 0.55 + 0.45 * Math.abs(Math.sin((p - 0.08) * Math.PI * 4.2));
        pumpReload *= pulse;
      }
      if (p >= 1) {
        this.reload = null;
        this.restoreParts();
      }
    }
    // parts
    if (a.mag && a.magRest) {
      a.mag.position.copy(a.magRest);
      a.mag.position.y -= 0.30 * magDrop;
      a.mag.position.z += 0.035 * magDrop;
    }
    let pumpOffset = 0;
    if (def.key === 'shotgun' && a.pump && a.pumpRest) {
      this.pumpAge += dt;
      const pp = clamp((this.pumpAge - 0.12) / 0.42, 0, 1);
      if (this.pumpAge > 0.12 && pp < 1) pumpOffset = Math.sin(Math.PI * pp) * 0.095;
      a.pump.position.copy(a.pumpRest);
      a.pump.position.z = a.pumpRest.z + pumpOffset + pumpReload * 0.07;
    }
    if (def.key === 'rifle' && a.charge && a.chargeRest) {
      this.chargeT += dt;
      let cOff = 0;
      if (this.chargeT < 0.075) cOff = Math.sin(Math.PI * clamp(this.chargeT / 0.075, 0, 1)) * 0.02;
      a.charge.position.copy(a.chargeRest);
      a.charge.position.z = a.chargeRest.z + cOff;
    }

    // ---- muzzle flash timer ----
    if (this.flashTime > 0) {
      this.flashTime -= dt;
      if (this.flashTime <= 0 && a.flash) a.flash.visible = false;
    }

    // ---- sprint pose ----
    const sp = this.sprintT * (1 - ease);
    // ---- compose final transform ----
    const rx0 = a.hipRot.x, ry0 = a.hipRot.y, rz0 = a.hipRot.z;
    let px = lerp(a.hipPos.x, a.adsPos.x, ease) + this.swayPos.x * adsMul + bobX;
    let py = lerp(a.hipPos.y, a.adsPos.y, ease) + this.swayPos.y * adsMul + bobY;
    let pz = lerp(a.hipPos.z, a.adsPos.z, ease) + this.kickZ;
    let rx = lerp(rx0, 0, ease) + this.swayRot.x * adsMul + this.kickRot;
    let ry = lerp(ry0, 0, ease) + this.swayRot.y * adsMul;
    let rz = lerp(rz0, 0, ease) + this.swayRot.z * adsMul + this.kickRoll;

    // sprint: gun drops across the chest, muzzle down and to the right
    px += sp * 0.055;
    py += sp * -0.10;
    pz += sp * 0.015;
    rx += sp * -0.30;
    ry += sp * -0.24;
    rz += sp * 0.32;

    // reload: tilt the weapon and drop the magazine
    px += tilt * -0.035;
    py += tilt * -0.078;
    pz += tilt * 0.015;
    rx += tilt * -0.23;
    ry += tilt * 0.16;
    rz += tilt * 0.47;

    // equip: rise from below
    py += eqOff * -0.30;
    rx += eqOff * -0.55;
    rz += eqOff * 0.18;

    a.container.position.set(px, py, pz);
    a.container.rotation.set(rx, ry, rz);
  }

  getMuzzleWorld(out) {
    if (!this.active || !this.active.muzzle) return out.copy(this.camera.position);
    this.active.muzzle.getWorldPosition(out);
    return out;
  }
}
