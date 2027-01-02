import './style.css';
import '@fontsource/orbitron/500.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ARENA, resolveCircle, raycastWorld } from './arena.js';
import { Particles, Tracers, Shockwaves, Flashes, BoltBatch, makeFlareTexture, createSky, createAtmosphere } from './effects.js';
import { AudioEngine } from './audio.js';
import { WEAPON_DEFS, WeaponView } from './weapons.js';
import { Enemy, ENEMY_DEFS } from './enemies.js';
import {
  optimizeArena, optimizeEnemyTemplate, optimizeWeaponTemplate, optimizePickupTemplate, ARENA_SHADOW_LAYER,
} from './optimize.js';
import { ShadowCadence } from './shadowCadence.js';
import {
  clamp, lerp, damp, rand, gauss, TAU, DEG, findNode, formatScore, formatTime, easeInOut,
} from './utils.js';

const $ = (id) => document.getElementById(id);

const MODEL_FILES = {
  arena: 'models/arena_reactor_yard.glb',
  rifle: 'models/weapon_rifle.glb',
  shotgun: 'models/weapon_shotgun.glb',
  stalker: 'models/enemy_stalker.glb',
  spitter: 'models/enemy_spitter.glb',
  juggernaut: 'models/enemy_juggernaut.glb',
  health: 'models/pickup_health.glb',
  ammo: 'models/pickup_ammo.glb',
};
const MODEL_NAMES = {
  arena: 'REACTOR YARD', rifle: 'VK-9 PULSE RIFLE', shotgun: 'M12 BREACHER',
  stalker: 'STALKER', spitter: 'SPITTER', juggernaut: 'WARDEN PRIME', health: 'MED-GEL', ammo: 'AMMO CELL',
};
const ARENA_EMISSIVE_CAPS = {
  NeonRed: 1.9, NeonCyan: 1.8, NeonOrange: 1.8, NeonAmber: 1.8, NeonBlue: 1.8,
  ReactorCore: 3.0, BeamCyan: 1.9, HoloGlass: 0.8, HoloCyan: 2.2,
};
const WAVE_COUNT = 5;
const WAVES = [
  { title: 'FIRST CONTACT', sub: 'STALKER PACK INBOUND', spawn: [['stalker', 6]], maxAlive: 4, interval: 1.05 },
  { title: 'CROSSFIRE', sub: 'SPITTER UNITS DETECTED', spawn: [['stalker', 7], ['spitter', 2]], maxAlive: 5, interval: 1.0 },
  { title: 'PRESSURE', sub: 'THEY LEARN FAST', spawn: [['stalker', 8], ['spitter', 4]], maxAlive: 6, interval: 0.92 },
  { title: 'OVERWHELM', sub: 'HOLD THE LINE', spawn: [['stalker', 9], ['spitter', 4]], maxAlive: 7, interval: 0.86 },
  { title: 'WARDEN PRIME', sub: 'DESTROY THE REACTOR CORE', spawn: [['juggernaut', 1], ['spitter', 2], ['stalker', 4]], maxAlive: 6, interval: 1.6, boss: true },
];

const FPS_SYNC = -1, FPS_UNCAPPED = 0;
const FPS_LIMITS = [FPS_SYNC, FPS_UNCAPPED, 30, 60, 90, 120, 144, 165, 240];
const settings = { sens: 1.0, vol: 0.8, muted: false, fpsLimit: FPS_SYNC };
const input = {
  keys: new Set(), mouseDown: false, rightDown: false, fireBuffer: 0, jumpBuffer: 0, wheelCd: 0,
};
const player = {
  x: 0, z: 13.8, y: 0, velX: 0, velZ: 0, velY: 0, yaw: 0, pitch: 0, grounded: true,
  health: 100, maxHealth: 100, shield: 50, maxShield: 50, lastDamageT: -99, regenPlayed: false,
  sprinting: false, moving: false, speed: 0, bobPhase: 0, bobAmt: 0, landDip: 0, landVel: 0,
  ads: false, adsT: 0, radius: 0.42, stepsT: 0.1, dead: false,
};
const recoil = { pitch: 0, yaw: 0, delay: 0 };
const game = {
  state: 'loading', time: 0, runTime: 0, over: false, endTimer: 0, endKind: null, endShown: false,
  wave: 1, waveCfg: null, waveState: 'idle', clearTimer: 0, spawnQueue: [], spawnCooldown: 0,
  enemies: [], pickups: [], boss: null,
  score: 0, kills: 0, shotsFired: 0, shotsHit: 0, chain: 0, chainMult: 1, chainTimer: 0, bestChain: 1,
  damageFlash: 0, whiteFlash: 0, shake: 0,
  scene: null, audio: null, fx: null, player,
};
function makeWeaponState(def) {
  return {
    def, mag: def.magSize, reserve: def.reserveStart, cooldown: 0,
    reloading: false, reloadT: 0, reloadDuration: def.reloadTime, spreadHeat: 0,
  };
}
const weapons = {
  rifle: makeWeaponState(WEAPON_DEFS.rifle),
  shotgun: makeWeaponState(WEAPON_DEFS.shotgun),
};
let activeWeaponKey = 'rifle';
let lastWeaponKey = 'shotgun';
let switchLock = 0;

// runtime singletons (created in initWorld)
let renderer, scene, camera, composer, bloomPass, audio, view;
let particles, tracers, shockwaves, flashes;
let reactor = {}, lights = {}, templates = {}, pickupTemplates = {};
let boltPool = [], boltGlowTex = null, boltBatch = null;
let ambientT = 0, menuT = 0, frameNo = 0;
let pixelRatio = 1, lowFx = false, prOverride = null;
let lockHintShown = false;

const V1 = new THREE.Vector3();
const V2 = new THREE.Vector3();
const V3 = new THREE.Vector3();
const V4 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const E1 = new THREE.Euler();
const SPH_BUFFER = [];
const AXIS_Z = new THREE.Vector3(0, 0, 1);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
function parseFpsLimit(value) {
  const v = parseInt(value, 10);
  return FPS_LIMITS.includes(v) ? v : FPS_SYNC;
}
function loadSettings() {
  try {
    const s = parseFloat(localStorage.getItem('voidline_sens'));
    if (Number.isFinite(s)) settings.sens = clamp(s, 0.2, 3.0);
    const v = parseFloat(localStorage.getItem('voidline_vol'));
    if (Number.isFinite(v)) settings.vol = clamp(v, 0, 1);
    settings.muted = localStorage.getItem('voidline_mute') === '1';
    settings.fpsLimit = parseFpsLimit(localStorage.getItem('voidline_fps'));
  } catch (e) { /* storage unavailable */ }
}
function saveSettings() {
  try {
    localStorage.setItem('voidline_sens', String(settings.sens));
    localStorage.setItem('voidline_vol', String(settings.vol));
    localStorage.setItem('voidline_mute', settings.muted ? '1' : '0');
    localStorage.setItem('voidline_fps', String(settings.fpsLimit));
  } catch (e) { /* ignore */ }
}
function getBest() {
  try { return Number(localStorage.getItem('voidline_best')) || 0; } catch (e) { return 0; }
}
function setBest(v) {
  try { localStorage.setItem('voidline_best', String(v)); } catch (e) { /* ignore */ }
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------
function loadAssets(onProgress) {
  const base = import.meta.env.BASE_URL || '/';
  const loader = new GLTFLoader();
  const entries = Object.entries(MODEL_FILES);
  let done = 0;
  return Promise.all(entries.map(([key, file]) => new Promise((resolve, reject) => {
    loader.load(base + file, (gltf) => {
      done++;
      onProgress(done / entries.length, key);
      resolve([key, gltf]);
    }, undefined, () => reject(new Error('Failed to load ' + file)));
  }))).then((pairs) => Object.fromEntries(pairs));
}

// ---------------------------------------------------------------------------
// Renderer / world
// ---------------------------------------------------------------------------
function initRenderer() {
  const canvas = $('gl');
  const q = new URLSearchParams(location.search);
  lowFx = q.has('lowfx');
  const prq = parseFloat(q.get('pr') || '');
  prOverride = Number.isFinite(prq) && prq > 0 ? clamp(prq, 0.2, 1.5) : null;
  // MSAA lives on the composer's scene buffer. The canvas only receives a full-screen output pass.
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  pixelRatio = prOverride ?? Math.min(window.devicePixelRatio || 1, lowFx ? 0.75 : 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !lowFx;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Shadows refresh on a 60 Hz timer from the frame loop, not on every render.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
}

function initWorld() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03060d);
  scene.fog = new THREE.FogExp2(0x070d1a, 0.0135);
  game.scene = scene;
  // callbacks used by Enemy instances
  Object.assign(game, {
    onEnemyKilled, onEnemyActivated, damagePlayer, spawnBolt, spawnBossAdds,
    enemyReinforcements, bossSlam, fxBurst, onBossFinalBlast,
  });

  camera = new THREE.PerspectiveCamera(82, window.innerWidth / window.innerHeight, 0.045, 900);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // environment reflections for the dark metals
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();

  // arena model: merge static pieces by material, keep reactor nodes separate
  const arenaScene = templates.arenaScene = ASSETS.arena.scene;
  const arenaStats = optimizeArena(arenaScene, ARENA_EMISSIVE_CAPS);
  scene.add(arenaScene);

  // reactor animation nodes
  for (const name of ['ReactorCore', 'ReactorRingA', 'ReactorRingB', 'ReactorBeam']) {
    const n = findNode(arenaScene, name);
    reactor[name] = n;
    if (n) {
      reactor[name + 'BasePos'] = n.position.clone();
      reactor[name + 'BaseQ'] = n.quaternion.clone();
    }
  }
  reactor.beamMat = null;
  if (reactor.ReactorBeam) {
    reactor.ReactorBeam.traverse((o) => {
      if (o.isMesh && o.material && o.material.name === 'BeamCyan') reactor.beamMat = o.material;
    });
  }
  reactor.spinA = 0;
  reactor.spinB = 0;

  // sky + atmosphere
  createSky(scene);
  reactor.dust = createAtmosphere(scene, ARENA.towerLights);

  // ---- lights ----
  const hemi = new THREE.HemisphereLight(0x4d76b8, 0x0a0c14, 1.05);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0x9fbfff, 2.1);
  sun.position.set(-14, 26, -12);
  sun.castShadow = !lowFx;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -25; sun.shadow.camera.right = 25;
  sun.shadow.camera.top = 25; sun.shadow.camera.bottom = -25;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 70;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.035;
  // Static shadow casters live on their own merged layer, so chunk culling does
  // not split the shadow pass into many small draw calls. Layer 0 stays enabled
  // for the shadow camera so enemies and pickups keep casting without extra setup.
  if (arenaStats.merged) sun.shadow.camera.layers.enable(ARENA_SHADOW_LAYER);
  scene.add(sun, sun.target);
  lights.sun = sun;

  const reactorLight = new THREE.PointLight(0x45f3ea, 110, 30, 2);
  reactorLight.position.set(0, 5.0, 0);
  scene.add(reactorLight);
  lights.reactor = reactorLight;

  lights.spots = [];
  for (const tl of ARENA.towerLights) {
    const s = new THREE.SpotLight(0x6f97ff, 900, 55, 0.52, 0.8, 1.6);
    s.position.set(tl.x, tl.y + 0.4, tl.z);
    const tgt = new THREE.Object3D();
    tgt.position.set(tl.x * 0.1, 0.5, tl.z * 0.1);
    scene.add(tgt);
    s.target = tgt;
    scene.add(s);
    lights.spots.push(s);
  }

  // camera-attached fill so the viewmodel reads clearly against dark metal
  const fill = new THREE.PointLight(0xa8dcff, 2.6, 6.0, 2);
  fill.position.set(0.3, 0.25, 0.1);
  camera.add(fill);
  lights.fill = fill;

  // Hidden until a shot fires; hidden lights are skipped by the renderer.
  const muzzle = new THREE.PointLight(0x8ff9ff, 0, 16, 2);
  muzzle.visible = false;
  scene.add(muzzle);
  lights.muzzle = muzzle;

  // ---- post processing ----
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(window.innerWidth, window.innerHeight);
  // OutputPass is last, so its needsSwap flag only picks the next frame's scene buffer.
  // Leaving it off pins the scene to renderTarget2 every frame, so only that buffer
  // needs MSAA; bloom's blur targets and the canvas stay single-sampled.
  const outputPass = new OutputPass();
  outputPass.needsSwap = false;
  if (!lowFx) composer.renderTarget2.samples = 4;
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), lowFx ? 0.0 : 0.115, 0.28, 1.3);
  bloomPass.enabled = !lowFx;
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  // ---- FX ----
  particles = new Particles(scene, 1600);
  tracers = new Tracers(scene, 36);
  shockwaves = new Shockwaves(scene, 16);
  flashes = new Flashes(scene, 6);
  game.fx = { particles, tracers, shockwaves, flashes };
  particles.setViewport(renderer.domElement.height);

  // ---- templates ----
  templates.enemy = {};
  const enemyStats = {};
  for (const type of ['stalker', 'spitter', 'juggernaut']) {
    enemyStats[type] = optimizeEnemyTemplate(ASSETS[type].scene, type);
    templates.enemy[type] = ASSETS[type].scene;
  }
  const pickupStats = {
    health: optimizePickupTemplate(ASSETS.health.scene, 'health'),
    ammo: optimizePickupTemplate(ASSETS.ammo.scene, 'ammo'),
  };
  pickupTemplates = { health: ASSETS.health.scene, ammo: ASSETS.ammo.scene };
  for (const key of ['health', 'ammo']) {
    pickupTemplates[key].traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  }
  const weaponStats = {
    rifle: optimizeWeaponTemplate(ASSETS.rifle.scene, 'rifle'),
    shotgun: optimizeWeaponTemplate(ASSETS.shotgun.scene, 'shotgun'),
  };
  game.renderStats = { arena: arenaStats, enemies: enemyStats, weapons: weaponStats, pickups: pickupStats };

  // ---- audio ----
  audio = new AudioEngine();
  game.audio = audio;
  audio.setVolume(settings.vol);
  audio.setMuted(settings.muted);

  // ---- weapon viewmodel ----
  view = new WeaponView(camera, { rifle: ASSETS.rifle, shotgun: ASSETS.shotgun }, makeFlareTexture());
  view.root.visible = false;

  initBoltPool();
  initUI();
  initInput();
}

function initBoltPool() {
  // soft radial glow
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  boltGlowTex = new THREE.CanvasTexture(c);
  boltGlowTex.colorSpace = THREE.SRGBColorSpace;

  boltPool = [];
  for (let i = 0; i < 24; i++) {
    boltPool.push({
      active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      radius: 0.2, damage: 10, kind: 'spitter', color: 0xff4bdc, life: 0, trailT: 0,
    });
  }
  boltBatch = new BoltBatch(scene, boltPool.length, boltGlowTex);
  boltBatch.setProjection(renderer.domElement.height, camera.fov);
}

let ASSETS = null;
const ui = {};
const uiCache = {};

// ---------------------------------------------------------------------------
// HUD helpers
// ---------------------------------------------------------------------------
function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

function showAnnounce(kicker, title, sub, boss = false) {
  if (!ui.announce) return;
  ui.annKicker.textContent = kicker || '';
  ui.annTitle.textContent = title || '';
  ui.annSub.textContent = sub || '';
  ui.announce.className = 'announce' + (boss ? ' boss' : '');
  void ui.announce.offsetWidth;
  ui.announce.classList.add('show');
  clearTimeout(ui.annTimer);
  ui.annTimer = setTimeout(() => ui.announce.classList.remove('show'), 3000);
}

function toast(text, tone = 'cyan') {
  if (!ui.toasts) return;
  const d = document.createElement('div');
  d.className = 'toast ' + tone;
  const dot = document.createElement('i');
  const span = document.createElement('span');
  span.textContent = text;
  d.append(dot, span);
  ui.toasts.appendChild(d);
  while (ui.toasts.children.length > 4) ui.toasts.firstChild.remove();
  setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 360); }, 2500);
}

function showHitmarker(crit, kill) {
  const hm = ui.hitmarker;
  if (!hm) return;
  hm.className = 'hitmarker';
  void hm.offsetWidth;
  hm.classList.add('show');
  if (crit) hm.classList.add('crit');
  if (kill) hm.classList.add('kill');
}

function spawnFloatText(pos, text, cls = '') {
  if (!camera || !ui.enemyLayer) return;
  const px = pos.x, py = pos.y, pz = pos.z;
  camera.getWorldDirection(V2);
  const front = (px - camera.position.x) * V2.x + (py - camera.position.y) * V2.y + (pz - camera.position.z) * V2.z;
  if (front < 0.6) return;
  const q = V4.set(px, py, pz).project(camera);
  if (q.z > 1 || q.z < -1) return;
  const d = document.createElement('div');
  d.className = 'float-text ' + cls;
  d.textContent = text;
  d.style.left = ((q.x * 0.5 + 0.5) * window.innerWidth).toFixed(1) + 'px';
  d.style.top = ((-q.y * 0.5 + 0.5) * window.innerHeight).toFixed(1) + 'px';
  ui.enemyLayer.appendChild(d);
  setTimeout(() => d.remove(), 950);
}

function updateVitalsHud() {
  const hp = Math.ceil(player.health), sh = Math.ceil(player.shield);
  if (uiCache.hp !== hp) {
    uiCache.hp = hp;
    setText(ui.healthVal, String(Math.max(0, hp)).padStart(3, '0'));
    if (ui.healthBar) ui.healthBar.style.width = clamp(player.health / player.maxHealth * 100, 0, 100).toFixed(1) + '%';
    let st = 'STABLE', cls = '';
    if (hp <= 0) { st = 'FLATLINE'; cls = 'crit'; }
    else if (hp <= 34) { st = 'CRITICAL'; cls = 'crit'; }
    else if (hp <= 65) { st = 'DAMAGED'; cls = 'warn'; }
    setText(ui.healthStatus, st);
    if (ui.healthStatus) ui.healthStatus.className = 'status ' + cls;
    if (ui.vitals) ui.vitals.classList.toggle('low-health', cls === 'crit');
    if (ui.hud) ui.hud.classList.toggle('low-health', cls === 'crit');
  }
  if (uiCache.sh !== sh) {
    uiCache.sh = sh;
    setText(ui.shieldVal, String(Math.max(0, sh)).padStart(3, '0'));
    if (ui.shieldBar) ui.shieldBar.style.width = clamp(player.shield / player.maxShield * 100, 0, 100).toFixed(1) + '%';
    if (ui.shieldRow) ui.shieldRow.classList.toggle('broken', sh <= 0);
  }
}

function updateScoreHud() {
  setText(ui.hudScore, formatScore(game.score));
  setText(ui.hudKills, String(game.kills).padStart(2, '0'));
  const mult = game.chainMult;
  setText(ui.hudChain, 'x' + mult.toFixed(2));
  if (ui.hudChain) {
    const hot = mult > 1.001;
    ui.hudChain.classList.toggle('hot', hot);
    ui.hudChain.classList.toggle('blaze', mult >= 2.0);
    if (ui.chainTimer) ui.chainTimer.style.transform = `scaleX(${clamp(game.chainTimer / 5, 0, 1).toFixed(3)})`;
  }
}

function updateWeaponHud() {
  const key = activeWeaponKey;
  const w = weapons[key], def = w.def;
  if (uiCache.weapon !== key + ':' + w.mag + ':' + w.reserve) {
    uiCache.weapon = key + ':' + w.mag + ':' + w.reserve;
    if (ui.slotRifle) ui.slotRifle.classList.toggle('active', key === 'rifle');
    if (ui.slotShotgun) ui.slotShotgun.classList.toggle('active', key === 'shotgun');
    setText(ui.slotRifleAmmo, String(weapons.rifle.mag + weapons.rifle.reserve).padStart(3, '0'));
    setText(ui.slotShotgunAmmo, String(weapons.shotgun.mag + weapons.shotgun.reserve).padStart(2, '0'));
    setText(ui.weaponTag, def.tag);
    setText(ui.weaponName, def.name);
    setText(ui.ammoMag, String(w.mag).padStart(2, '0'));
    setText(ui.ammoReserve, '/ ' + String(w.reserve).padStart(3, '0'));
    if (ui.ammoCard) {
      ui.ammoCard.classList.toggle('low', w.mag <= Math.max(1, Math.floor(def.magSize * 0.25)));
      ui.ammoCard.classList.toggle('empty', w.mag === 0);
    }
  }
  const p = w.reloading ? clamp(w.reloadT / w.reloadDuration, 0, 1) : 0;
  let txt = 'READY', state = 'ready';
  if (w.reloading) { txt = 'RELOADING ' + Math.round(p * 100) + '%'; state = 'reloading'; }
  else if (w.mag === 0 && w.reserve === 0) { txt = 'NO AMMO'; state = 'empty'; }
  else if (w.mag === 0) { txt = 'EMPTY // RELOAD'; state = 'empty'; }
  else if (w.mag <= Math.max(1, Math.floor(def.magSize * 0.25))) { txt = 'LOW AMMO'; state = 'low'; }
  if (uiCache.reloadTxt !== txt) {
    uiCache.reloadTxt = txt;
    setText(ui.reloadText, txt);
    if (ui.reloadText) ui.reloadText.className = 'reload-text ' + state;
  }
  const fw = (p * 100).toFixed(1) + '%';
  if (uiCache.reloadFill !== fw) {
    uiCache.reloadFill = fw;
    if (ui.reloadFill) ui.reloadFill.style.width = fw;
  }
  const none = w.mag === 0 && w.reserve === 0 && !w.reloading;
  if (ui.lowAmmo) {
    if (none) {
      const other = key === 'rifle' ? 'shotgun' : 'rifle';
      const hasOther = weapons[other].mag + weapons[other].reserve > 0;
      setText(ui.lowAmmo, hasOther ? 'NO AMMO // SWITCH WEAPON [1 / 2]' : 'OUT OF AMMO');
    }
    ui.lowAmmo.classList.toggle('show', none);
  }
}

function activeEnemyCount() {
  let n = 0;
  for (const e of game.enemies) if (e.state !== 'dead' && !e.remove) n++;
  return n;
}

function updateWaveHud() {
  setText(ui.hudWave, String(Math.min(WAVE_COUNT, Math.max(1, game.wave))).padStart(2, '0'));
  setText(ui.hudHostiles, String(activeEnemyCount() + game.spawnQueue.length).padStart(2, '0'));
  updateScoreHud();
}

function updateCrosshair() {
  if (!ui.crosshair) return;
  const def = weapons[activeWeaponKey].def;
  const rad = getSpreadRad(def, weapons[activeWeaponKey]);
  const gap = clamp(4 + Math.tan(rad) * 330, 4, 34);
  ui.crosshair.style.setProperty('--gap', gap.toFixed(1) + 'px');
  ui.crosshair.classList.toggle('aim', player.adsT > 0.55);
  ui.crosshair.classList.toggle('shotgun', activeWeaponKey === 'shotgun');
}

function updateEnemyBars() {
  if (!camera) return;
  camera.getWorldDirection(V4);
  const cpx = camera.position.x, cpy = camera.position.y, cpz = camera.position.z;
  for (const e of game.enemies) {
    if (!e.hpEl || e.isBoss) continue;
    const topX = e.pos.x, topY = e.def.topY + Math.max(0, e.bobY || 0) + 0.3, topZ = e.pos.z;
    const front = (topX - cpx) * V4.x + (topY - cpy) * V4.y + (topZ - cpz) * V4.z;
    if (e.state !== 'active' || e.remove || e.hp >= e.maxHp || front < 0.6) {
      if (e.hpEl.style.display !== 'none') e.hpEl.style.display = 'none';
      continue;
    }
    const q = V2.set(topX, topY, topZ).project(camera);
    if (q.z > 1 || q.z < -1 || Math.abs(q.x) > 1.2 || Math.abs(q.y) > 1.2) {
      if (e.hpEl.style.display !== 'none') e.hpEl.style.display = 'none';
      continue;
    }
    const sx = (q.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-q.y * 0.5 + 0.5) * window.innerHeight;
    if (e.hpEl.style.display !== 'block') e.hpEl.style.display = 'block';
    e.hpEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
    const pct = Math.max(0, e.hp / e.maxHp) * 100;
    if (Math.abs(pct - (e._lastPct ?? -1)) > 0.4) {
      e._lastPct = pct;
      if (e.hpFill) e.hpFill.style.width = pct.toFixed(1) + '%';
      e.hpEl.classList.toggle('crit', e.hp < e.maxHp * 0.3);
    }
  }
  const b = game.boss;
  if (ui.bossBar) {
    if (b && b.state !== 'dead' && !b.remove) {
      ui.bossBar.classList.remove('hidden');
      const pct = clamp(b.hp / b.maxHp, 0, 1) * 100;
      if (Math.abs(pct - (uiCache.bossPct ?? -1)) > 0.15) {
        uiCache.bossPct = pct;
        if (ui.bossFill) ui.bossFill.style.width = pct.toFixed(1) + '%';
      }
      const st = b.enraged ? 'PHASE 02 // ENRAGED' : 'PHASE 01 // ONLINE';
      setText(ui.bossState, st);
      ui.bossBar.classList.toggle('enraged', !!b.enraged);
    } else {
      if (!ui.bossBar.classList.contains('hidden')) ui.bossBar.classList.add('hidden');
    }
  }
}

function drawRadar() {
  const cv = ui.radar;
  if (!cv) return;
  const ctx = ui.radarCtx;
  const W = 180, cx = 90, cy = 90, R = 86, range = 21, sc = (R - 5) / range;
  ctx.clearRect(0, 0, W, W);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
  ctx.fillStyle = 'rgba(4, 13, 22, 0.62)';
  ctx.fillRect(0, 0, W, W);
  const cosY = Math.cos(player.yaw), sinY = Math.sin(player.yaw);
  const mx = (wx, wz) => cx + ((wx - player.x) * cosY - (wz - player.z) * sinY) * sc;
  const my = (wx, wz) => cy - (-(wx - player.x) * sinY - (wz - player.z) * cosY) * sc;
  const mp = (wx, wz) => [mx(wx, wz), my(wx, wz)];

  // floor grid
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(100,190,215,0.10)';
  ctx.beginPath();
  for (let g = -20; g <= 20; g += 4) {
    let a = mp(g, -19.5), b = mp(g, 19.5);
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    a = mp(-19.5, g); b = mp(19.5, g);
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
  }
  ctx.stroke();

  // arena outline
  const half = ARENA.half;
  const corners = [mp(-half, -half), mp(half, -half), mp(half, half), mp(-half, half)];
  ctx.beginPath();
  ctx.moveTo(corners[0][0], corners[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(corners[i][0], corners[i][1]);
  ctx.closePath();
  ctx.fillStyle = 'rgba(55, 160, 190, 0.08)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(125, 230, 245, 0.42)';
  ctx.stroke();

  // obstacles
  for (const o of ARENA.obstacles) {
    const pts = [mp(o.minX, o.minZ), mp(o.maxX, o.minZ), mp(o.maxX, o.maxZ), mp(o.minX, o.maxZ)];
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (o.type === 'reactor') {
      ctx.fillStyle = 'rgba(80, 225, 225, 0.34)';
      ctx.strokeStyle = 'rgba(140, 255, 250, 0.6)';
    } else {
      ctx.fillStyle = 'rgba(110, 170, 195, 0.24)';
      ctx.strokeStyle = 'rgba(140, 210, 230, 0.3)';
    }
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // gates
  for (const g of ARENA.gates) {
    const p = mp(g.x, g.z);
    ctx.beginPath(); ctx.arc(p[0], p[1], 3.2, 0, TAU);
    ctx.fillStyle = 'rgba(255, 150, 60, 0.9)';
    ctx.fill();
  }

  // pickups
  for (const it of game.pickups) {
    if (it.dead) continue;
    const p = mp(it.x, it.z);
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = it.type === 'health' ? '#66ffb0' : '#ffc56b';
    ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
    ctx.restore();
  }

  // sweep
  const sa = ambientT * 1.15;
  for (let k = 0; k < 14; k++) {
    const a = sa - k * 0.055;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.sin(a) * R, cy - Math.cos(a) * R);
    ctx.strokeStyle = `rgba(125, 255, 244, ${(0.16 * (1 - k / 14)).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // enemies
  if (game.state === 'playing' || game.state === 'paused') {
    for (const e of game.enemies) {
      if (e.state === 'dead' || e.remove) continue;
      let px = mx(e.pos.x, e.pos.z), py = my(e.pos.x, e.pos.z);
      let ox = px - cx, oy = py - cy;
      const od = Math.hypot(ox, oy);
      const maxD = R - 5;
      if (od > maxD) { ox = ox / od * maxD; oy = oy / od * maxD; px = cx + ox; py = cy + oy; }
      const col = '#' + (e.def.color || 0xff4055).toString(16).padStart(6, '0');
      const pulse = e.state === 'spawning' ? 0.4 + 0.35 * Math.sin(ambientT * 14 + e.phase) : 1;
      ctx.globalAlpha = clamp(pulse, 0.2, 1);
      if (e.isBoss) {
        ctx.beginPath();
        ctx.arc(px, py, 7.5 + Math.sin(ambientT * 5) * 1.2, 0, TAU);
        ctx.fillStyle = col; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = '#fff0d0'; ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(px, py, 3.4, 0, TAU);
        ctx.fillStyle = col; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  // player arrow (always points up)
  ctx.beginPath();
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx + 5.6, cy + 6);
  ctx.lineTo(cx, cy + 3);
  ctx.lineTo(cx - 5.6, cy + 6);
  ctx.closePath();
  ctx.fillStyle = '#7dfff4';
  ctx.fill();
  ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(0,25,35,0.9)'; ctx.stroke();

  ctx.restore();
  // bezel
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU);
  ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(125, 255, 244, 0.5)'; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.5, 0, TAU);
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(125, 255, 244, 0.14)'; ctx.stroke();
}

function updateHud() {
  updateVitalsHud();
  updateWeaponHud();
  updateScoreHud();
  updateCrosshair();
  updateEnemyBars();
  if ((frameNo & 1) === 0) drawRadar();
  setText(ui.hudHostiles, String(activeEnemyCount() + game.spawnQueue.length).padStart(2, '0'));
}

// ---------------------------------------------------------------------------
// Player & camera
// ---------------------------------------------------------------------------
function applyLook(dx, dy) {
  if (game.state !== 'playing' || game.over || player.dead) return;
  const zoomScale = camera.fov / 82;
  const s = 0.0021 * settings.sens * lerp(1, zoomScale * 0.88, player.adsT);
  player.yaw -= dx * s;
  player.pitch = clamp(player.pitch - dy * s, -1.45, 1.45);
  view.addLook(dx, dy);
}

function addShake(amount) {
  game.shake = Math.min(1.25, Math.max(game.shake, amount) + amount * 0.2);
}

function updatePlayer(dt) {
  if (!game.over) {
    const lookSpeed = 2.35 * dt * (player.adsT > 0.5 ? 0.62 : 1);
    if (input.keys.has('ArrowLeft')) { player.yaw += lookSpeed; view.addLook(-16, 0); }
    if (input.keys.has('ArrowRight')) { player.yaw -= lookSpeed; view.addLook(16, 0); }
    if (input.keys.has('ArrowUp')) { player.pitch = clamp(player.pitch + lookSpeed * 0.68, -1.45, 1.45); view.addLook(0, -11); }
    if (input.keys.has('ArrowDown')) { player.pitch = clamp(player.pitch - lookSpeed * 0.68, -1.45, 1.45); view.addLook(0, 11); }
  }
  const w = weapons[activeWeaponKey];
  player.ads = !!(input.rightDown && !game.over && !w.reloading && switchLock <= 0.06);
  player.adsT = damp(player.adsT, player.ads ? 1 : 0, 12, dt);

  let mx = 0, mz = 0;
  if (!game.over) {
    if (input.keys.has('KeyW')) mz += 1;
    if (input.keys.has('KeyS')) mz -= 1;
    if (input.keys.has('KeyD')) mx += 1;
    if (input.keys.has('KeyA')) mx -= 1;
  }
  const inLen = Math.hypot(mx, mz);
  if (inLen > 0) { mx /= inLen; mz /= inLen; }
  const fX = -Math.sin(player.yaw), fZ = -Math.cos(player.yaw);
  const rX = Math.cos(player.yaw), rZ = -Math.sin(player.yaw);
  const dirX = fX * mz + rX * mx;
  const dirZ = fZ * mz + rZ * mx;

  player.sprinting = !game.over && (input.keys.has('ShiftLeft') || input.keys.has('ShiftRight')) && mz > 0.1 && !player.ads && !input.mouseDown && !w.reloading && player.grounded;
  let maxSpeed = 4.75;
  if (player.sprinting) maxSpeed = 7.1;
  if (player.ads) maxSpeed = 2.85;
  if (w.reloading) maxSpeed *= 0.86;
  if (mz < -0.1) maxSpeed *= 0.85;
  if (switchLock > 0) maxSpeed *= 0.92;
  const accel = player.grounded ? 15 : 5.5;
  player.velX = damp(player.velX, dirX * maxSpeed, accel, dt);
  player.velZ = damp(player.velZ, dirZ * maxSpeed, accel, dt);
  player.x += player.velX * dt;
  player.z += player.velZ * dt;
  V1.set(player.x, 0, player.z);
  resolveCircle(V1, player.radius, ARENA.obstacles, ARENA.bounds);
  player.x = V1.x;
  player.z = V1.z;

  // jump / gravity
  if (!game.over) input.jumpBuffer -= dt;
  if (!game.over && input.jumpBuffer > 0 && player.grounded) {
    player.velY = 5.9;
    player.grounded = false;
    input.jumpBuffer = 0;
    audio.play('jump');
  }
  if (!player.grounded) {
    player.velY -= 17.5 * dt;
    player.y += player.velY * dt;
    if (player.y <= 0) {
      const fall = -player.velY;
      player.y = 0;
      player.velY = 0;
      player.grounded = true;
      player.landVel -= Math.min(5.2, fall * 0.42);
      if (fall > 3.5) audio.play('land');
    }
  }
  // landing spring
  player.landVel += (-player.landDip * 140 - player.landVel * 15) * dt;
  player.landDip += player.landVel * dt;
  if (Math.abs(player.landDip) < 0.0004 && Math.abs(player.landVel) < 0.004) { player.landDip = 0; player.landVel = 0; }

  player.speed = Math.hypot(player.velX, player.velZ);
  player.moving = player.grounded && player.speed > 0.7;
  if (player.moving) {
    const rate = player.sprinting ? 12.0 : 9.4;
    player.bobPhase += dt * rate * clamp(player.speed / 4.75, 0.5, 1.5);
  }
  player.bobAmt = damp(player.bobAmt, player.moving ? clamp(player.speed / 4.75, 0, 1.45) : 0, 8, dt);

  // footsteps
  if (player.moving) {
    player.stepsT -= dt * (player.sprinting ? 1.35 : 1);
    if (player.stepsT <= 0) {
      audio.play('step', { sprint: player.sprinting });
      player.stepsT = 0.39;
    }
  } else player.stepsT = 0.1;

  // shield regen
  if (!game.over && player.shield < player.maxShield && game.time - player.lastDamageT > 4.2) {
    if (!player.regenPlayed) { player.regenPlayed = true; audio.play('shieldRecharge'); }
    player.shield = Math.min(player.maxShield, player.shield + 15 * dt);
  }
  // chain timer
  if (game.chainTimer > 0) {
    game.chainTimer -= dt;
    if (game.chainTimer <= 0) { game.chain = 0; game.chainMult = 1; }
  }
  // recoil recovery
  if (recoil.delay > 0) recoil.delay -= dt;
  else {
    recoil.pitch = damp(recoil.pitch, 0, 7.5, dt);
    recoil.yaw = damp(recoil.yaw, 0, 7.5, dt);
  }
  switchLock = Math.max(0, switchLock - dt);
  input.wheelCd = Math.max(0, input.wheelCd - dt);
}

function applyCamera(dt) {
  const bobY = Math.sin(player.bobPhase * 2) * 0.026 * player.bobAmt * (player.sprinting ? 1.25 : 1);
  const strafe = (input.keys.has('KeyD') ? 1 : 0) - (input.keys.has('KeyA') ? 1 : 0);
  const speedTilt = strafe * Math.min(1, player.speed / 4.75) * 0.012;
  const sh = game.shake;
  const t = ambientT;
  const shakePitch = Math.sin(t * 73.0) * sh * 0.03 + Math.sin(t * 131.0 + 1.3) * sh * 0.014;
  const shakeYaw = Math.sin(t * 67.0 + 0.7) * sh * 0.03;
  const shakeRoll = Math.sin(t * 59.0 + 2.1) * sh * 0.038;

  camera.position.set(player.x, 1.66 + player.y + bobY + player.landDip * 0.085, player.z);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = player.yaw + recoil.yaw + shakeYaw;
  camera.rotation.x = player.pitch + recoil.pitch + shakePitch;
  camera.rotation.z = -speedTilt + Math.sin(player.bobPhase) * 0.0045 * player.bobAmt + shakeRoll;

  if (game.over && game.endKind === 'defeat') {
    const k = easeInOut(clamp(1 - game.endTimer / 1.6, 0, 1));
    camera.position.y -= k * 1.15;
    camera.rotation.z += k * 0.55;
    camera.rotation.x -= k * 0.32;
  }

  const def = weapons[activeWeaponKey].def;
  let targetFov = lerp(def.hipFov, def.adsFov, easeInOut(player.adsT));
  targetFov += view.sprintT * 3.5;
  const newFov = damp(camera.fov, targetFov, 12, dt);
  if (Math.abs(newFov - camera.fov) > 0.0005) {
    camera.fov = newFov;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld(true);

  const showGun = game.state === 'playing' && !(game.over && game.endKind === 'defeat');
  view.root.visible = showGun;
  if (showGun) {
    view.update(dt, {
      ads: player.ads, sprint: player.sprinting, moving: player.moving, speed: player.speed,
      bobPhase: player.bobPhase * 2,
    });
  }
}

// ---------------------------------------------------------------------------
// Weapons
// ---------------------------------------------------------------------------
function getSpreadRad(def, w) {
  let deg = lerp(def.spreadHip, def.spreadAds, easeInOut(player.adsT));
  const mv = clamp(player.speed / 4.75, 0, 1.35);
  deg += def.spreadMove * mv * lerp(1, 0.3, player.adsT);
  deg += w.spreadHeat * lerp(1, 0.5, player.adsT);
  if (!player.grounded) deg += def.spreadJump;
  if (player.sprinting) deg += 1.0;
  return deg * DEG;
}

function startReload(w) {
  if (w.reloading || w.mag >= w.def.magSize || w.reserve <= 0) return;
  w.reloading = true;
  w.reloadT = 0;
  w.reloadDuration = w.def.reloadTime;
  view.startReload(w.def.key, w.def.reloadTime);
  audio.play('reload', { kind: w.def.key });
  uiCache.reloadTxt = null;
}

function finishReload(w) {
  if (!w.reloading) return;
  w.reloading = false;
  const need = w.def.magSize - w.mag;
  const take = Math.min(need, w.reserve);
  w.mag += take;
  w.reserve -= take;
  view.endReload();
  uiCache.reloadTxt = null;
}

function cancelReload(w) {
  if (!w.reloading) return;
  w.reloading = false;
  w.reloadT = 0;
  view.endReload();
  uiCache.reloadTxt = null;
}

function switchWeapon(key) {
  if (game.over || key === activeWeaponKey || !weapons[key]) return;
  const old = weapons[activeWeaponKey];
  if (old.reloading) cancelReload(old);
  lastWeaponKey = activeWeaponKey;
  activeWeaponKey = key;
  switchLock = 0.28;
  input.fireBuffer = 0;
  view.setActive(key, false);
  audio.play('switch');
  uiCache.weapon = null;
  uiCache.reloadTxt = null;
}

function fireWeapon(w, def) {
  w.mag -= 1;
  w.cooldown = def.fireInterval;
  game.shotsFired += 1;
  camera.updateMatrixWorld(true);
  const muzzlePos = view.getMuzzleWorld(new THREE.Vector3());
  const aimDir = camera.getWorldDirection(new THREE.Vector3());
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
  const spreadRad = getSpreadRad(def, w);
  const spreadTan = Math.tan(spreadRad);
  let anyHit = false, anyCrit = false, anyKill = false;
  const camX = camera.position.x, camY = camera.position.y, camZ = camera.position.z;
  const backDir = new THREE.Vector3();

  for (let i = 0; i < def.pellets; i++) {
    const dir = aimDir.clone();
    if (def.pellets > 1) {
      const ang = rand(0, TAU);
      const rr = Math.sqrt(Math.random()) * spreadTan;
      dir.addScaledVector(right, Math.cos(ang) * rr).addScaledVector(up, Math.sin(ang) * rr).normalize();
    } else {
      dir.addScaledVector(right, gauss() * spreadTan * 0.62).addScaledVector(up, gauss() * spreadTan * 0.62).normalize();
    }
    const wHit = raycastWorld(camera.position, dir, def.range);
    let bestT = wHit.dist, bestE = null, bestS = null;
    for (const e of game.enemies) {
      if (e.state !== 'active' || e.remove) continue;
      const sph = e.getHitSpheres(SPH_BUFFER);
      for (let s = 0; s < sph.length; s++) {
        const sp = sph[s];
        const ox = camX - sp.x, oy = camY - sp.y, oz = camZ - sp.z;
        const b = ox * dir.x + oy * dir.y + oz * dir.z;
        const c = ox * ox + oy * oy + oz * oz - sp.r * sp.r;
        const disc = b * b - c;
        if (disc < 0) continue;
        const tt = -b - Math.sqrt(disc);
        if (tt > 0.05 && tt < bestT) { bestT = tt; bestE = e; bestS = sp; }
      }
    }
    const endPoint = new THREE.Vector3(camX + dir.x * bestT, camY + dir.y * bestT, camZ + dir.z * bestT);
    if (bestE) {
      anyHit = true;
      const crit = bestS.mult > 1;
      if (crit) anyCrit = true;
      let dmg = def.damage * bestS.mult;
      if (def.falloffEnd > def.falloffStart) {
        const k = clamp((bestT - def.falloffStart) / (def.falloffEnd - def.falloffStart), 0, 1);
        dmg *= lerp(1, def.falloffMin, k);
      }
      const res = bestE.takeDamage(Math.max(1, Math.round(dmg)));
      if (res && res.killed) anyKill = true;
      const cols = crit ? [0xffe08a, 0xffb347, 0xffffff]
        : bestE.type === 'spitter' ? [0xff6ae0, 0xffc4f4, 0xffffff]
        : bestE.type === 'juggernaut' ? [0xffb066, 0xffe6b8, 0xffffff]
        : [0xff6a5a, 0xffc078, 0xffffff];
      backDir.copy(dir).negate();
      particles.spawn(endPoint, {
        count: crit ? 9 : 6, colors: cols, speed: crit ? 5.5 : 4.2, life: 0.32, size: crit ? 0.105 : 0.085,
        gravity: 7, drag: 2.2, dir: backDir, spread: 0.85, jitter: 0.04, up: 0.6,
      });
    } else if (wHit.surface !== 'air') {
      backDir.copy(dir).negate();
      particles.spawn(endPoint, {
        count: 3, colors: [0xaef4ff, 0xffffff, 0xffcf88], speed: 2.8, life: 0.25, size: 0.07,
        gravity: 8, drag: 1.5, dir: backDir, spread: 0.9, jitter: 0.03,
      });
    }
    tracers.spawn(muzzlePos, endPoint, def.tracerColor, def.tracerRadius, def.pellets > 1 ? 0.055 : 0.075, def.tracerOpacity);
  }

  if (anyHit) {
    game.shotsHit += 1;
    showHitmarker(anyCrit, anyKill);
    audio.play('hit', { crit: anyCrit, kill: anyKill });
  }

  // recoil
  const adsMul = lerp(1, def.recoilAdsMul, player.adsT);
  recoil.delay = 0.13;
  recoil.pitch = clamp(recoil.pitch + def.recoilPitch * DEG * adsMul * rand(0.9, 1.12), 0, 0.3);
  recoil.yaw = clamp(recoil.yaw + def.recoilYaw * DEG * adsMul * rand(-1, 1), -0.12, 0.12);
  w.spreadHeat = Math.min(def.spreadMax, w.spreadHeat + def.spreadPerShot);

  // feedback
  view.onFire(def.kick, player.adsT > 0.5);
  audio.play(def.key === 'shotgun' ? 'shotgun' : 'rifle');
  addShake(def.key === 'shotgun' ? 0.3 : 0.055);
  lights.muzzle.color.set(def.flashColor);
  lights.muzzle.position.set(muzzlePos.x + aimDir.x * 0.3, muzzlePos.y + aimDir.y * 0.3, muzzlePos.z + aimDir.z * 0.3);
  lights.muzzle.intensity = def.key === 'shotgun' ? 95 : 42;
  lights.muzzle.visible = true;
  uiCache.weapon = null;
}

function updateWeapons(dt) {
  const w = weapons[activeWeaponKey];
  const def = w.def;
  w.cooldown = Math.max(0, w.cooldown - dt);
  if (w.reloading) {
    w.reloadT += dt;
    if (w.reloadT >= w.reloadDuration) finishReload(w);
  }
  if (input.fireBuffer > 0) input.fireBuffer -= dt;
  w.spreadHeat = damp(w.spreadHeat, 0, 5.2, dt);

  if (!game.over) {
    const wantFire = def.auto ? (input.mouseDown || input.fireBuffer > 0) : input.fireBuffer > 0;
    if (wantFire && switchLock <= 0 && w.cooldown <= 0 && !w.reloading) {
      if (w.mag > 0) {
        input.fireBuffer = 0;
        fireWeapon(w, def);
      } else if (w.reserve > 0) {
        input.fireBuffer = 0;
        startReload(w);
      } else if (input.fireBuffer > 0) {
        input.fireBuffer = 0;
        audio.play('dry');
        const other = activeWeaponKey === 'rifle' ? 'shotgun' : 'rifle';
        if (weapons[other].mag + weapons[other].reserve > 0) switchWeapon(other);
        else toast('OUT OF AMMO', 'red');
      }
    }
    // auto reload when empty
    if (w.mag === 0 && !w.reloading && w.reserve > 0 && w.cooldown <= 0) startReload(w);
  }
  updateWeaponHud();
}

// ---------------------------------------------------------------------------
// Waves & enemies
// ---------------------------------------------------------------------------
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildQueue(cfg) {
  const arr = [];
  for (const [type, count] of cfg.spawn) for (let i = 0; i < count; i++) arr.push(type);
  if (cfg.boss) {
    const rest = arr.filter((t) => t !== 'juggernaut');
    shuffle(rest);
    return ['juggernaut', ...rest];
  }
  return shuffle(arr);
}

function createEnemyAt(type, x, z) {
  V1.set(x, 0, z);
  resolveCircle(V1, ENEMY_DEFS[type].radius, ARENA.obstacles, ARENA.bounds);
  const enemy = new Enemy(type, templates.enemy[type], { x: V1.x, z: V1.z }, game, { wave: game.wave });
  game.enemies.push(enemy);
  if (audio) audio.playAt('spawn', V1.x, V1.z, player);
  if (enemy.isBoss) {
    game.boss = enemy;
    uiCache.bossPct = -1;
  } else {
    const bar = document.createElement('div');
    bar.className = 'enemy-hp';
    const fill = document.createElement('i');
    bar.appendChild(fill);
    bar.style.display = 'none';
    ui.enemyLayer.appendChild(bar);
    enemy.hpEl = bar;
    enemy.hpFill = fill;
  }
  return enemy;
}

function spawnEnemyAtGate(type) {
  const pts = ARENA.spawnPoints.map((p) => ({ ...p, d: Math.hypot(p.x - player.x, p.z - player.z) }));
  const minDist = type === 'juggernaut' ? 11 : 8;
  let cands = pts.filter((p) => p.d >= minDist);
  cands.sort((a, b) => b.d - a.d);
  if (!cands.length) cands = [...pts].sort((a, b) => b.d - a.d);
  const pk = cands[Math.floor(Math.random() * Math.min(2, cands.length))];
  let x = pk.x, z = pk.z;
  if (type !== 'juggernaut') {
    for (let tries = 0; tries < 6; tries++) {
      const offX = tries === 0 ? 0 : rand(-2.3, 2.3);
      const offZ = tries === 0 ? 0 : rand(-2.3, 2.3);
      x = pk.x + (pk.x === 0 ? offX : 0);
      z = pk.z + (pk.z === 0 ? offZ : 0);
      if (!game.enemies.some((e) => e.state !== 'dead' && !e.remove && Math.hypot(e.pos.x - x, e.pos.z - z) < 1.7)) break;
    }
  }
  return createEnemyAt(type, x, z);
}

function beginWave(n, spawnDelay = 0.7) {
  const cfg = WAVES[n - 1];
  game.wave = n;
  game.waveCfg = cfg;
  game.waveState = 'active';
  game.spawnQueue = buildQueue(cfg);
  game.spawnCooldown = spawnDelay;
  game.clearTimer = 0;
  uiCache.bossPct = -1;
  showAnnounce('WAVE 0' + n, cfg.title, cfg.sub, !!cfg.boss);
  audio.play('waveStart', { boss: !!cfg.boss });
  audio.setMusicIntensity(n >= 3 ? 2 : 1);
  updateWaveHud();
}

function waveCleared() {
  game.waveState = 'cleared';
  game.clearTimer = 4.2;
  const bonus = 150 * game.wave;
  game.score += bonus;
  showAnnounce('AREA SECURE', 'WAVE 0' + game.wave + ' CLEARED', '+' + bonus + ' BONUS // FIELD RESUPPLY', false);
  audio.play('waveClear');
  const wr = weapons.rifle, ws = weapons.shotgun;
  wr.reserve = Math.min(wr.def.reserveMax, wr.reserve + 28);
  ws.reserve = Math.min(ws.def.reserveMax, ws.reserve + 4);
  toast('FIELD RESUPPLY // AMMO RESTOCKED', 'cyan');
  uiCache.weapon = null;
  updateScoreHud();
  updateWaveHud();
}

function updateWaves(dt) {
  if (game.over) return;
  if (game.waveState === 'cleared') {
    game.clearTimer -= dt;
    if (game.clearTimer <= 0 && game.wave < WAVE_COUNT) beginWave(game.wave + 1, 0.8);
    return;
  }
  if (game.waveState !== 'active' || !game.waveCfg) return;
  if (game.spawnQueue.length) {
    game.spawnCooldown -= dt;
    if (game.spawnCooldown <= 0 && activeEnemyCount() < game.waveCfg.maxAlive) {
      const type = game.spawnQueue.shift();
      spawnEnemyAtGate(type);
      game.spawnCooldown = type === 'juggernaut' ? 1.3 : game.waveCfg.interval * rand(0.78, 1.22);
      updateWaveHud();
    }
  }
  const anyAlive = game.enemies.some((e) => e.state !== 'dead' && !e.remove);
  if (!game.spawnQueue.length && !anyAlive) waveCleared();
}

function onEnemyActivated(enemy) {
  const isBoss = enemy.isBoss;
  const color = enemy.def.color;
  fxBurst({
    pos: new THREE.Vector3(enemy.pos.x, 1.0, enemy.pos.z),
    count: isBoss ? 36 : 14,
    colors: isBoss ? [0xffffff, 0xffc36b, 0xff7a2a] : [color, 0xffffff],
    speed: isBoss ? 9 : 5, life: isBoss ? 0.6 : 0.4, size: isBoss ? 0.16 : 0.11,
    gravity: 3, up: isBoss ? 2.0 : 1.2, jitter: 0.25, drag: 1.8,
    ring: { color, startRadius: 0.3, maxRadius: isBoss ? 4.5 : 2.1, life: isBoss ? 0.55 : 0.4, opacity: 0.75 },
    flash: { color, intensity: isBoss ? 90 : 26, distance: isBoss ? 22 : 10, life: 0.22 },
  });
  if (isBoss) {
    game.boss = enemy;
    uiCache.bossPct = -1;
    if (ui.bossBar) ui.bossBar.classList.remove('hidden');
    audio.play('bossRoar');
    addShake(0.55);
    toast('WARDEN PRIME HAS ENTERED THE YARD', 'amber');
  }
}

function spawnBossAdds(count) {
  for (let i = 0; i < count; i++) game.spawnQueue.unshift('stalker');
  updateWaveHud();
}

function enemyReinforcements() {
  toast('WARDEN PRIME DEPLOYS ESCORTS', 'red');
  audio.play('bossRoar', { att: 0.55 });
  addShake(0.3);
}

function bossSlam(boss, pl, radius = 5.2, damage = 24) {
  const bx = boss.pos.x, bz = boss.pos.z;
  const ground = new THREE.Vector3(bx, 0.05, bz);
  shockwaves.spawn(ground, { color: 0xff8a3c, startRadius: 0.8, maxRadius: radius + 0.8, life: 0.6, opacity: 0.9 });
  shockwaves.spawn(ground, { color: 0xffe0b0, startRadius: 0.3, maxRadius: radius, life: 0.4, opacity: 0.6 });
  particles.spawn(new THREE.Vector3(bx, 0.25, bz), {
    count: 46, colors: [0xffc36b, 0xff7a2a, 0xffffff, 0x9a7a60], speed: 9.5, life: 0.65, size: 0.16,
    gravity: 6, drag: 2.0, up: 2.3, jitter: 0.9, speedVar: 0.8,
  });
  flashes.spawn(new THREE.Vector3(bx, 1.0, bz), 0xff9a4a, 75, 18, 0.28);
  audio.playAt('bossSlam', bx, bz, player);
  const d = Math.hypot(pl.x - bx, pl.z - bz);
  addShake(clamp(0.95 - d * 0.055, 0.25, 0.95));
  if (d < radius && !game.over) damagePlayer(damage);
}

function fxBurst(o) {
  const pos = o.pos;
  if (!pos) return;
  particles.spawn(pos, {
    count: o.count ?? 18, colors: o.colors ?? [0xffffff], speed: o.speed ?? 6, life: o.life ?? 0.5,
    size: o.size ?? 0.12, gravity: o.gravity ?? 7, drag: o.drag ?? 1.8, up: o.up ?? 0.5, jitter: o.jitter ?? 0.12,
  });
  if (o.ring) shockwaves.spawn(pos, o.ring);
  if (o.flash) flashes.spawn(pos, o.flash.color ?? 0xffffff, o.flash.intensity ?? 40, o.flash.distance ?? 14, o.flash.life ?? 0.22);
  if (o.sound) audio.playAt(o.sound, pos.x, pos.z, player, { size: o.size2 ?? 1, att: o.soundAtt ?? 1 });
}

function onBossFinalBlast() {
  game.whiteFlash = 0.55;
  addShake(1.2);
}

function onEnemyKilled(enemy) {
  // chain multiplier
  game.chain = game.chainTimer > 0 ? game.chain + 1 : 1;
  game.chainTimer = 5.0;
  game.chainMult = Math.min(3, 1 + (game.chain - 1) * 0.15);
  game.bestChain = Math.max(game.bestChain, game.chainMult);
  const points = Math.round(enemy.def.score * game.chainMult);
  game.score += points;
  game.kills += 1;

  const center = new THREE.Vector3(enemy.pos.x, enemy.type === 'stalker' ? 0.95 : enemy.isBoss ? 2.0 : 1.3, enemy.pos.z);
  const colors = enemy.isBoss ? [0xffffff, 0xffd27a, 0xff7a2a, 0xff3b2a]
    : enemy.type === 'spitter' ? [0xff4bdc, 0xffa6ee, 0xffffff]
    : [0xff4055, 0xffb15c, 0xfff3d0];
  fxBurst({
    pos: center, count: enemy.isBoss ? 64 : 24, colors, speed: enemy.isBoss ? 11 : 6.5,
    life: enemy.isBoss ? 0.9 : 0.55, size: enemy.isBoss ? 0.2 : 0.13, gravity: 7, up: 1.2, drag: 1.7,
    ring: { color: colors[0], startRadius: 0.3, maxRadius: enemy.isBoss ? 5.5 : 2.6, life: enemy.isBoss ? 0.7 : 0.45, opacity: 0.75 },
    flash: { color: colors[1] ?? colors[0], intensity: enemy.isBoss ? 120 : 36, distance: enemy.isBoss ? 24 : 11, life: enemy.isBoss ? 0.35 : 0.2 },
    sound: 'explosion', size2: enemy.isBoss ? 1.8 : enemy.type === 'spitter' ? 1.05 : 0.9, soundAtt: 1,
  });
  const dist = Math.hypot(enemy.pos.x - player.x, enemy.pos.z - player.z);
  if (dist < 9) addShake(clamp((enemy.isBoss ? 0.55 : 0.18) * (1 - dist / 9), 0, 0.6));

  if (enemy.isBoss) {
    game.boss = null;
    if (ui.bossBar) ui.bossBar.classList.add('hidden');
    audio.play('bossDeath');
    addShake(1.0);
    toast('WARDEN PRIME DESTROYED', 'amber');
    showAnnounce('TARGET NEUTRALIZED', 'WARDEN PRIME DOWN', 'SECTOR 07 SECURED', false);
    game.over = true;
    game.endKind = 'victory';
    game.endTimer = 3.4;
    game.waveState = 'victory';
    input.mouseDown = false;
    input.rightDown = false;
    input.keys.clear();
  } else {
    spawnFloatText(new THREE.Vector3(enemy.pos.x, enemy.def.topY + 0.35, enemy.pos.z), '+' + points, game.chainMult >= 1.75 ? 'hot' : game.chainMult > 1 ? 'warm' : '');
  }
  dropForEnemy(enemy);
  updateScoreHud();
  updateWaveHud();
}

// ---------------------------------------------------------------------------
// Pickups
// ---------------------------------------------------------------------------
function spawnPickup(type, x, z, opts = {}) {
  const tpl = pickupTemplates[type];
  if (!tpl) return null;
  const drop = !!opts.drop;
  const root = tpl.clone(true);
  root.visible = true;
  const item = {
    type, root, x, z, y: drop ? 1.25 : 0, vy: drop ? rand(2.2, 3.3) : 0,
    vx: drop ? rand(-1.5, 1.5) : 0, vz: drop ? rand(-1.5, 1.5) : 0,
    t: 0, bob: rand(0, TAU), spin: rand(0.5, 1.3), life: opts.initial ? Infinity : 30,
    initial: !!opts.initial, dead: false, airborne: drop,
  };
  root.position.set(x, item.y, z);
  root.rotation.y = rand(0, TAU);
  root.scale.setScalar(1);
  scene.add(root);
  game.pickups.push(item);
  return item;
}

function dropForEnemy(enemy) {
  if (enemy.isBoss) {
    spawnPickup('health', enemy.pos.x - 1.1, enemy.pos.z + 0.6, { drop: true });
    spawnPickup('ammo', enemy.pos.x + 1.1, enemy.pos.z + 0.6, { drop: true });
    return;
  }
  if (game.pickups.length >= 7) return;
  const needHealth = player.health < 85;
  const needAmmo = weapons.rifle.reserve < 110 || weapons.shotgun.reserve < 16;
  const hpC = enemy.type === 'spitter' ? (needHealth ? 0.3 : 0.06) : (needHealth ? 0.22 : 0.04);
  const amC = enemy.type === 'spitter' ? (needAmmo ? 0.36 : 0.12) : (needAmmo ? 0.28 : 0.09);
  const r = Math.random();
  let type = null;
  if (r < hpC) type = 'health';
  else if (r < hpC + amC) type = 'ammo';
  if (type) spawnPickup(type, enemy.pos.x, enemy.pos.z, { drop: true });
}

function collectPickup(item) {
  item.dead = true;
  item.root.visible = false;
  const p = new THREE.Vector3(item.x, 0.8, item.z);
  let ringColor = 0x5dffa8;
  let cols = [0x5dffa8, 0xffffff, 0x7dfff4];
  if (item.type === 'health') {
    player.health = Math.min(player.maxHealth, player.health + 32);
    toast('INTEGRITY +32', 'green');
    spawnFloatText(new THREE.Vector3(item.x, 1.3, item.z), '+32 HP', 'green');
  } else {
    const wr = weapons.rifle, ws = weapons.shotgun;
    wr.reserve = Math.min(wr.def.reserveMax, wr.reserve + 72);
    ws.reserve = Math.min(ws.def.reserveMax, ws.reserve + 8);
    ringColor = 0xffc56b;
    cols = [0xffc56b, 0xffffff, 0xff8a3c];
    toast('AMMO RESUPPLY', 'amber');
    spawnFloatText(new THREE.Vector3(item.x, 1.3, item.z), '+AMMO', 'amber');
  }
  fxBurst({
    pos: p, count: 16, colors: cols, speed: 4.2, life: 0.45, size: 0.11, gravity: -1.5, up: 2.0,
    ring: { color: ringColor, startRadius: 0.25, maxRadius: 1.9, life: 0.4, opacity: 0.7 },
    flash: { color: ringColor, intensity: 22, distance: 8, life: 0.2 },
  });
  audio.play('pickup', { kind: item.type });
  uiCache.hp = null;
  uiCache.sh = null;
  uiCache.weapon = null;
  updateVitalsHud();
}

function updatePickups(dt) {
  for (const it of game.pickups) {
    if (it.dead) continue;
    it.t += dt;
    if (it.airborne || it.y > 0.001) {
      it.vy -= 14 * dt;
      it.y += it.vy * dt;
      it.x += it.vx * dt;
      it.z += it.vz * dt;
      V1.set(it.x, 0, it.z);
      resolveCircle(V1, 0.32, ARENA.obstacles, ARENA.bounds);
      it.x = V1.x; it.z = V1.z;
      if (it.y <= 0) { it.y = 0; it.airborne = false; it.vy = 0; it.vx = 0; it.vz = 0; }
    }
    it.root.rotation.y += dt * it.spin;
    it.root.position.set(it.x, 0.1 + it.y + (it.initial ? 0.06 : 0.02) + Math.sin(it.t * 2.5 + it.bob) * 0.07, it.z);
    it.root.scale.setScalar(1 + Math.sin(it.t * 3.1 + it.bob) * 0.025);
    if (Number.isFinite(it.life)) {
      const left = it.life - it.t;
      if (left <= 0) { it.dead = true; it.root.visible = false; continue; }
      it.root.visible = left > 4 || Math.sin(left * 22) > -0.25;
    }
    if (!game.over && !it.airborne && it.y < 0.05) {
      const d = Math.hypot(player.x - it.x, player.z - it.z);
      if (d < 1.35) {
        if (it.type === 'health' && player.health < player.maxHealth) collectPickup(it);
        else if (it.type === 'ammo' && (weapons.rifle.reserve < weapons.rifle.def.reserveMax || weapons.shotgun.reserve < weapons.shotgun.def.reserveMax)) collectPickup(it);
      }
    }
  }
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const it = game.pickups[i];
    if (it.dead) {
      if (it.root.parent) it.root.parent.remove(it.root);
      game.pickups.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Enemy projectiles
// ---------------------------------------------------------------------------
function spawnBolt(origin, dir, opts = {}) {
  const b = boltPool.find((p) => !p.active);
  if (!b) return;
  const speed = opts.speed ?? 16;
  b.active = true;
  b.x = origin.x; b.y = origin.y; b.z = origin.z;
  b.vx = dir.x * speed; b.vy = dir.y * speed; b.vz = dir.z * speed;
  b.radius = opts.radius ?? 0.21;
  b.damage = opts.damage ?? 10;
  b.kind = opts.kind ?? 'spitter';
  b.color = opts.color ?? 0xff4bdc;
  b.life = 6;
  b.trailT = 0;
  audio.playAt(b.kind === 'boss' ? 'bossShot' : 'spitterShot', origin.x, origin.z, player);
  particles.spawn(origin, {
    count: 5, colors: [b.color, 0xffffff], speed: 3, life: 0.22, size: 0.09, gravity: 0.5, drag: 2,
    dir, spread: 0.55, jitter: 0.04, up: 0.2,
  });
}

function impactBolt(b, x, y, z) {
  const pos = V1.set(x, y, z);
  particles.spawn(pos, { count: 9, colors: [b.color, 0xffffff], speed: 4.2, life: 0.32, size: 0.1, gravity: 5, drag: 2, up: 0.4, jitter: 0.05 });
  flashes.spawn(pos, b.color, 18, 8, 0.15);
  if (y < 0.35) shockwaves.spawn(new THREE.Vector3(x, 0.04, z), { color: b.color, startRadius: 0.12, maxRadius: 1.0, life: 0.32, opacity: 0.55 });
  b.active = false;
}

function updateBolts(dt) {
  for (const b of boltPool) {
    if (!b.active) continue;
    b.life -= dt;
    if (b.life <= 0) { b.active = false; continue; }
    const dx = b.vx * dt, dy = b.vy * dt, dz = b.vz * dt;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) continue;
    V1.set(b.x, b.y, b.z);
    V2.set(dx / len, dy / len, dz / len);
    const wHit = raycastWorld(V1, V2, len);
    let hit = false, hitPlayer = false, hx = 0, hy = 0, hz = 0;
    if (wHit.dist < len - 0.001) {
      hit = true; hx = wHit.point.x; hy = wHit.point.y; hz = wHit.point.z;
    } else if (!game.over && !player.dead) {
      const px = player.x, py = player.y + 1.05, pz = player.z;
      const t = clamp(((px - b.x) * dx + (py - b.y) * dy + (pz - b.z) * dz) / (len * len), 0, 1);
      const cx = b.x + dx * t, cy = b.y + dy * t, cz = b.z + dz * t;
      if (Math.hypot(px - cx, py - cy, pz - cz) < b.radius + 0.44) {
        hit = true; hitPlayer = true; hx = cx; hy = cy; hz = cz;
      }
    }
    if (hit) {
      impactBolt(b, hx, hy, hz);
      if (hitPlayer) damagePlayer(b.damage);
      continue;
    }
    b.x += dx; b.y += dy; b.z += dz;
    if (b.y < 0.06 || Math.abs(b.x) > 19.4 || Math.abs(b.z) > 19.4 || b.y > 14) {
      impactBolt(b, clamp(b.x, -19.5, 19.5), Math.max(0.06, b.y), clamp(b.z, -19.5, 19.5));
      continue;
    }
    b.trailT -= dt;
    if (b.trailT <= 0) {
      b.trailT = 0.03;
      particles.spawn(V3.set(b.x, b.y, b.z), {
        count: 1, colors: [b.color, 0xffffff], speed: 0.6, life: 0.28, size: b.radius * 0.75,
        gravity: 0, drag: 2.5, jitter: b.radius * 0.35,
      });
    }
  }
  if (boltBatch) {
    boltBatch.setProjection(renderer.domElement.height, camera.fov);
    boltBatch.sync(boltPool);
  }
}

function clearBolts() {
  for (const b of boltPool) b.active = false;
  if (boltBatch) boltBatch.sync(boltPool);
}

// ---------------------------------------------------------------------------
// Player damage / death
// ---------------------------------------------------------------------------
function damagePlayer(amount) {
  if (game.over || player.dead) return;
  let dmg = amount;
  const hadShield = player.shield > 0;
  const absorbed = Math.min(player.shield, dmg);
  player.shield -= absorbed;
  dmg -= absorbed;
  if (hadShield && player.shield <= 0) {
    audio.play('shieldBreak');
    toast('SHIELD DOWN', 'red');
  }
  player.health = Math.max(0, player.health - dmg);
  player.lastDamageT = game.time;
  player.regenPlayed = false;
  game.damageFlash = Math.min(0.85, game.damageFlash + 0.26 + amount * 0.022);
  addShake(Math.min(0.8, 0.22 + amount * 0.022));
  audio.play('hurt');
  uiCache.hp = null;
  uiCache.sh = null;
  updateVitalsHud();
  if (player.health <= 0) {
    player.health = 0;
    updateVitalsHud();
    startDeath();
  }
}

function startDeath() {
  if (player.dead) return;
  player.dead = true;
  game.over = true;
  game.endKind = 'defeat';
  game.endTimer = 1.6;
  game.waveState = 'defeat';
  input.mouseDown = false;
  input.rightDown = false;
  input.keys.clear();
  input.fireBuffer = 0;
  audio.play('defeat');
  addShake(0.8);
}

// ---------------------------------------------------------------------------
// Ambient world, FX, menus, run control
// ---------------------------------------------------------------------------
function updateAmbient(dt) {
  ambientT += dt;
  reactor.spinA += dt * 0.55;
  reactor.spinB -= dt * 0.42;
  const bob = Math.sin(ambientT * 1.7) * 0.07;
  const core = reactor.ReactorCore;
  if (core) {
    if (reactor.ReactorCoreBaseScale === undefined) reactor.ReactorCoreBaseScale = core.scale.x;
    core.position.y = reactor.ReactorCoreBasePos.y + bob;
    core.rotation.y += dt * 0.45;
    core.scale.setScalar(reactor.ReactorCoreBaseScale * (1 + Math.sin(ambientT * 3.1) * 0.03));
  }
  if (reactor.ReactorRingA) {
    reactor.ReactorRingA.position.y = reactor.ReactorRingABasePos.y + bob * 0.8;
    Q1.setFromAxisAngle(AXIS_Z, reactor.spinA);
    reactor.ReactorRingA.quaternion.copy(reactor.ReactorRingABaseQ).multiply(Q1);
  }
  if (reactor.ReactorRingB) {
    reactor.ReactorRingB.position.y = reactor.ReactorRingBBasePos.y + bob * 0.8;
    Q1.setFromAxisAngle(AXIS_Z, reactor.spinB);
    reactor.ReactorRingB.quaternion.copy(reactor.ReactorRingBBaseQ).multiply(Q1);
  }
  if (reactor.ReactorBeam) {
    reactor.ReactorBeam.position.y = reactor.ReactorBeamBasePos.y + bob * 0.3;
    const s = 1 + Math.sin(ambientT * 2.2) * 0.08;
    reactor.ReactorBeam.scale.set(s, 1, s);
    if (reactor.beamMat) reactor.beamMat.opacity = 0.17 + 0.07 * (0.5 + 0.5 * Math.sin(ambientT * 2.0));
  }
  if (lights.reactor) lights.reactor.intensity = 100 + 26 * Math.sin(ambientT * 2.1);
  if (reactor.dust) {
    reactor.dust.rotation.y += dt * 0.014;
    reactor.dust.position.y = Math.sin(ambientT * 0.25) * 0.12;
  }
}

function updateFx(dt) {
  if (particles) {
    particles.update(dt);
    tracers.update(dt);
    shockwaves.update(dt);
    flashes.update(dt);
  }
  if (lights.muzzle && lights.muzzle.intensity > 0) {
    lights.muzzle.intensity *= Math.exp(-28 * dt);
    if (lights.muzzle.intensity < 0.5) {
      lights.muzzle.intensity = 0;
      lights.muzzle.visible = false;
    }
  }
  if (game.whiteFlash > 0) game.whiteFlash = Math.max(0, game.whiteFlash - dt * 1.9);
  if (ui.fxFlash) ui.fxFlash.style.opacity = game.whiteFlash > 0.002 ? game.whiteFlash.toFixed(3) : '0';
  game.damageFlash = Math.max(0, game.damageFlash - dt * 2.4);
  let dmgOp = game.damageFlash;
  if (game.state === 'playing' && !game.over && player.health < 36) {
    dmgOp = Math.max(dmgOp, 0.12 + 0.07 * Math.sin(ambientT * 5.2) + ((36 - player.health) / 100) * 0.25);
  }
  if (ui.fxDamage) ui.fxDamage.style.opacity = clamp(dmgOp, 0, 0.92).toFixed(3);
  game.shake = Math.max(0, game.shake - dt * (1.9 + game.shake * 5.2));
}

function clearFx() {
  if (!particles) return;
  particles.clear();
  tracers.clear();
  shockwaves.clear();
  flashes.clear();
  lights.muzzle.intensity = 0;
  lights.muzzle.visible = false;
  game.damageFlash = 0;
  game.whiteFlash = 0;
  game.shake = 0;
  if (ui.fxDamage) ui.fxDamage.style.opacity = '0';
  if (ui.fxFlash) ui.fxFlash.style.opacity = '0';
}

function updateMenuScene(dt) {
  menuT += dt;
  const ang = 0.55 + Math.sin(menuT * 0.085 + 0.3) * 0.85;
  const radius = 12.8;
  camera.position.set(Math.sin(ang) * radius, 5.45 + Math.sin(menuT * 0.11) * 0.4, Math.cos(ang) * radius);
  camera.rotation.order = 'YXZ';
  camera.lookAt(0, 2.75, 0);
  if (Math.abs(camera.fov - 54) > 0.01) {
    camera.fov = 54;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld(true);
}

function updateGame(dt) {
  game.time += dt;
  game.runTime += dt;
  updatePlayer(dt);
  applyCamera(dt);
  updateWeapons(dt);
  updateWaves(dt);
  for (const e of game.enemies) e.update(dt, player, game);
  for (let i = game.enemies.length - 1; i >= 0; i--) {
    const e = game.enemies[i];
    if (e.remove && !e.removed) {
      if (e.hpEl) e.hpEl.remove();
      e.dispose();
      if (game.boss === e) game.boss = null;
      game.enemies.splice(i, 1);
    }
  }
  updateBolts(dt);
  updatePickups(dt);
  updateFx(dt);
  updateAmbient(dt);
  updateHud();
  if (game.over && !game.endShown && game.endTimer > 0) {
    game.endTimer -= dt;
    if (game.endTimer <= 0) {
      game.endShown = true;
      finishRun(game.endKind);
    }
  }
}

let lastFrame = 0, lastRenderMs = 0;
let simFrozen = false;
let fpsFrames = 0, fpsElapsed = 0, fpsLast = 0;
const shadowCadence = new ShadowCadence();
const frameChannel = new MessageChannel();
frameChannel.port1.onmessage = () => frame(performance.now());
function scheduleNextFrame() {
  const uncapped = settings.fpsLimit === FPS_UNCAPPED && game.state === 'playing' && !document.hidden;
  if (uncapped) frameChannel.port2.postMessage(null);
  else requestAnimationFrame(frame);
}
function frame(nowMs) {
  scheduleNextFrame();
  if (document.hidden) return;
  if (settings.fpsLimit > 0) {
    const capMs = 1000 / settings.fpsLimit;
    if (lastRenderMs > 0 && nowMs - lastRenderMs < capMs - Math.min(1, capMs * 0.05)) return;
  }
  lastRenderMs = nowMs;
  if (!fpsLast) fpsLast = nowMs;
  fpsFrames++;
  fpsElapsed += Math.max(0, nowMs - fpsLast) / 1000;
  fpsLast = nowMs;
  if (fpsElapsed >= 0.5) {
    setText(ui.fps, String(Math.round(fpsFrames / fpsElapsed)));
    fpsFrames = 0;
    fpsElapsed = 0;
  }
  const now = nowMs / 1000;
  const dt = Math.min(0.05, Math.max(0.0001, now - lastFrame));
  lastFrame = now;
  frameNo++;
  const st = game.state;
  if (st === 'playing') {
    if (!simFrozen) updateGame(dt);
  } else {
    if (st === 'menu') updateMenuScene(dt);
    if (st !== 'paused') {
      updateFx(dt);
      updateAmbient(dt);
    }
  }
  if (audio) audio.update();
  if (composer) {
    if (renderer.shadowMap.enabled && shadowCadence.step(dt * 1000)) renderer.shadowMap.needsUpdate = true;
    composer.render();
  }
}

function hideScreen(el) { if (el) el.classList.add('hidden'); }
function showScreen(el) { if (el) el.classList.remove('hidden'); }
function blurFocus() {
  const el = document.activeElement;
  if (el && typeof el.blur === 'function') el.blur();
}
function showHud(on) {
  if (!ui.hud) return;
  ui.hud.classList.toggle('hidden', !on);
  ui.hud.setAttribute('aria-hidden', on ? 'false' : 'true');
}

function clearWorld() {
  for (const e of game.enemies) {
    if (e.hpEl && e.hpEl.parentNode) e.hpEl.remove();
    e.dispose();
  }
  game.enemies.length = 0;
  game.boss = null;
  for (const it of game.pickups) if (it.root.parent) it.root.parent.remove(it.root);
  game.pickups.length = 0;
  clearBolts();
  if (ui.enemyLayer) ui.enemyLayer.querySelectorAll('.enemy-hp, .float-text').forEach((n) => n.remove());
  if (ui.bossBar) ui.bossBar.classList.add('hidden');
  if (ui.toasts) ui.toasts.innerHTML = '';
  clearTimeout(ui.annTimer);
  if (ui.announce) ui.announce.classList.remove('show');
  uiCache.bossPct = -1;
}

function resetRunState() {
  clearWorld();
  clearFx();
  for (const w of Object.values(weapons)) Object.assign(w, makeWeaponState(w.def));
  activeWeaponKey = 'rifle';
  lastWeaponKey = 'shotgun';
  switchLock = 0;
  Object.assign(player, {
    x: ARENA.playerStart.x, z: ARENA.playerStart.z, y: 0, velX: 0, velZ: 0, velY: 0,
    yaw: ARENA.playerStart.yaw, pitch: 0, grounded: true, health: 100, shield: 50,
    lastDamageT: -99, regenPlayed: false, sprinting: false, moving: false, speed: 0,
    bobPhase: 0, bobAmt: 0, landDip: 0, landVel: 0, ads: false, adsT: 0, stepsT: 0.1, dead: false,
  });
  recoil.pitch = 0; recoil.yaw = 0; recoil.delay = 0;
  Object.assign(game, {
    time: 0, runTime: 0, over: false, endTimer: 0, endKind: null, endShown: false,
    wave: 1, waveCfg: null, waveState: 'idle', clearTimer: 0, spawnQueue: [], spawnCooldown: 0,
    score: 0, kills: 0, shotsFired: 0, shotsHit: 0, chain: 0, chainMult: 1, chainTimer: 0, bestChain: 1,
    damageFlash: 0, whiteFlash: 0, shake: 0,
  });
  input.mouseDown = false; input.rightDown = false; input.keys.clear();
  input.fireBuffer = 0; input.jumpBuffer = 0; input.wheelCd = 0;
  for (const k of Object.keys(uiCache)) delete uiCache[k];
  camera.fov = 82;
  camera.updateProjectionMatrix();
  camera.position.set(player.x, 1.66, player.z);
  camera.rotation.set(0, 0, 0, 'YXZ');
  camera.updateMatrixWorld(true);
  view.setActive('rifle', true);
  for (const ps of ARENA.pickupSpawns) spawnPickup(ps.type, ps.x, ps.z, { initial: true });
  updateVitalsHud();
  updateWeaponHud();
  updateScoreHud();
  updateWaveHud();
  updateCrosshair();
  updateEnemyBars();
}

function updateMenuBest() {
  const best = getBest();
  setText(ui.menuBest, formatScore(best));
  setText(ui.menuRecordNote, best > 0 ? 'PERSONAL BEST ON THIS DEVICE' : 'NO RECORD YET');
}

function showMenu() {
  hideScreen(ui.screenPause);
  hideScreen(ui.screenEnd);
  hideScreen(ui.screenLoading);
  if (document.pointerLockElement === $('gl')) document.exitPointerLock();
  clearWorld();
  clearFx();
  blurFocus();
  game.state = 'menu';
  game.over = false;
  game.endShown = false;
  game.wave = 1;
  game.waveState = 'idle';
  game.waveCfg = null;
  input.mouseDown = false; input.rightDown = false; input.keys.clear();
  mouseLocked = false;
  view.root.visible = false;
  view.setActive('rifle', true);
  showHud(false);
  if (audio) { audio.stopMusic(); audio.setPaused(false); }
  menuT = 0;
  updateMenuBest();
  if (ui.manualCard) ui.manualCard.classList.remove('show');
  if (ui.btnHowto) ui.btnHowto.textContent = 'FIELD MANUAL';
  showScreen(ui.screenMenu);
  updateMenuScene(0);
}

function startRun() {
  if (!ASSETS || game.state === 'loading') return;
  blurFocus();
  if (audio) { audio.init(); audio.setMuted(settings.muted); audio.setPaused(false); }
  hideScreen(ui.screenMenu);
  hideScreen(ui.screenPause);
  hideScreen(ui.screenEnd);
  hideScreen(ui.screenLoading);
  resetRunState();
  showHud(true);
  game.state = 'playing';
  view.root.visible = true;
  lastFrame = performance.now() / 1000;
  if (audio) { audio.startMusic(); audio.setMusicIntensity(1); }
  beginWave(1, 1.9);
  requestLock();
}

function pauseGame() {
  if (game.state !== 'playing' || game.over) return;
  game.state = 'paused';
  blurFocus();
  input.keys.clear();
  input.mouseDown = false;
  input.rightDown = false;
  input.fireBuffer = 0;
  if (audio) audio.setPaused(true);
  if (ui.pauseNote) {
    ui.pauseNote.textContent = mouseLocked ? 'MOUSE CAPTURED — ESC TO RESUME OR RELEASE CURSOR' : 'FALLBACK AIM ACTIVE — MOVE OVER THE ARENA, OR USE ARROW KEYS';
  }
  showScreen(ui.screenPause);
  if (document.pointerLockElement === $('gl')) document.exitPointerLock();
  updateMenuBest();
}

function resumeGame() {
  if (game.state !== 'paused') return;
  blurFocus();
  hideScreen(ui.screenPause);
  game.state = 'playing';
  if (audio) { audio.init(); audio.setPaused(false); }
  input.keys.clear();
  input.mouseDown = false;
  input.rightDown = false;
  input.fireBuffer = 0;
  lastFrame = performance.now() / 1000;
  requestLock();
}

function finishRun(kind) {
  if (game.state === 'dead' || game.state === 'victory') return;
  game.state = kind === 'victory' ? 'victory' : 'dead';
  blurFocus();
  input.keys.clear();
  input.mouseDown = false;
  input.rightDown = false;
  input.fireBuffer = 0;
  mouseLocked = false;
  if (document.pointerLockElement === $('gl')) document.exitPointerLock();
  // The defeat sting already plays when the player dies; only victory needs a cue here.
  if (audio) {
    audio.stopMusic();
    audio.setPaused(false);
    if (kind === 'victory') audio.play('victory');
  }
  const finalScore = Math.round(game.score);
  const prevBest = getBest();
  const isRecord = finalScore > prevBest && finalScore > 0;
  if (isRecord) setBest(finalScore);
  const acc = game.shotsFired > 0 ? Math.min(100, Math.round((game.shotsHit / game.shotsFired) * 100)) : 0;
  if (ui.endPanel) {
    ui.endPanel.classList.toggle('victory', kind === 'victory');
    ui.endPanel.classList.toggle('defeat', kind !== 'victory');
  }
  setText(ui.endKicker, kind === 'victory' ? 'OPERATION COMPLETE // SECTOR 07' : 'SIGNAL LOST // UNIT DOWN');
  setText(ui.endTitle, kind === 'victory' ? 'SECTOR HELD' : 'SIGNAL LOST');
  setText(ui.endSub, kind === 'victory' ? 'Warden Prime is scrap. The reactor yard is quiet — for now.' : 'The yard falls silent. Re-arm and redeploy.');
  setText(ui.endScore, formatScore(finalScore));
  setText(ui.endKills, String(game.kills));
  setText(ui.endAcc, acc + '%');
  setText(ui.endTime, formatTime(game.runTime));
  setText(ui.endChain, 'x' + game.bestChain.toFixed(2));
  setText(ui.endWave, Math.max(1, Math.min(WAVE_COUNT, game.wave)) + ' / ' + WAVE_COUNT);
  if (ui.endRecord) {
    ui.endRecord.classList.toggle('show', isRecord);
    setText(ui.endRecord, isRecord ? 'NEW PERSONAL BEST' : 'PERSONAL BEST ' + formatScore(Math.max(prevBest, finalScore)));
  }
  showHud(false);
  showScreen(ui.screenEnd);
  updateMenuBest();
}

// ---------------------------------------------------------------------------
// UI wiring & input
// ---------------------------------------------------------------------------
let mouseLocked = false;

function onLockError() {
  mouseLocked = false;
  if (game.state === 'playing' && !game.over && !lockHintShown) {
    lockHintShown = true;
    toast('MOUSE CAPTURE BLOCKED — MOVE OVER THE ARENA TO AIM, OR USE ARROW KEYS', 'orange');
  }
}

function requestLock() {
  const cv = $('gl');
  if (!cv || document.pointerLockElement === cv) return;
  try {
    const p = cv.requestPointerLock();
    if (p && typeof p.catch === 'function') p.catch(() => onLockError());
  } catch (e) {
    onLockError();
  }
}

function initUI() {
  const ids = {
    fxDamage: 'fx-damage', fxFlash: 'fx-flash', enemyLayer: 'enemy-layer', hud: 'hud',
    hudWave: 'hud-wave', hudHostiles: 'hud-hostiles', fps: 'hud-fps', bossBar: 'boss-bar', bossFill: 'boss-fill', bossState: 'boss-state',
    hudScore: 'hud-score', hudChain: 'hud-chain', chainTimer: 'chain-timer', hudKills: 'hud-kills', radar: 'radar',
    shieldVal: 'hud-shield-val', shieldBar: 'hud-shield-bar', shieldRow: 'shield-row',
    healthVal: 'hud-health-val', healthBar: 'hud-health-bar', healthStatus: 'hud-health-status', vitals: 'vitals-card',
    slotRifle: 'slot-rifle', slotShotgun: 'slot-shotgun', slotRifleAmmo: 'slot-rifle-ammo', slotShotgunAmmo: 'slot-shotgun-ammo',
    weaponTag: 'hud-weapon-tag', weaponName: 'hud-weapon-name', ammoMag: 'hud-ammo-mag', ammoReserve: 'hud-ammo-reserve',
    reloadFill: 'hud-reload-fill', reloadText: 'hud-reload-text', ammoCard: 'ammo-card',
    crosshair: 'crosshair', hitmarker: 'hitmarker', lowAmmo: 'low-ammo',
    announce: 'hud-announce', annKicker: 'ann-kicker', annTitle: 'ann-title', annSub: 'ann-sub', toasts: 'hud-toasts',
    screenLoading: 'screen-loading', loadFill: 'load-fill', loadPct: 'load-pct', loadStatus: 'load-status',
    screenMenu: 'screen-menu', btnDeploy: 'btn-deploy', btnHowto: 'btn-howto', manualCard: 'manual-card',
    menuBest: 'menu-best', menuRecordNote: 'menu-record-note',
    screenPause: 'screen-pause', btnResume: 'btn-resume', btnRestart: 'btn-restart', btnAbort: 'btn-abort',
    sensRange: 'sens-range', sensVal: 'sens-val', volRange: 'vol-range', volVal: 'vol-val', fpsSelect: 'fps-select', pauseNote: 'pause-note',
    screenEnd: 'screen-end', endPanel: 'end-panel', endKicker: 'end-kicker', endTitle: 'end-title', endSub: 'end-sub',
    endScore: 'end-score', endKills: 'end-kills', endAcc: 'end-acc', endTime: 'end-time', endChain: 'end-chain',
    endWave: 'end-wave', endRecord: 'end-record', btnRedeploy: 'btn-redeploy', btnMenu: 'btn-menu',
  };
  for (const [k, id] of Object.entries(ids)) ui[k] = $(id);
  if (ui.radar) ui.radarCtx = ui.radar.getContext('2d');

  const clickSound = () => { if (audio) { audio.init(); audio.play('ui'); } };
  if (ui.btnDeploy) ui.btnDeploy.addEventListener('click', () => { if (game.state === 'loading') return; clickSound(); startRun(); });
  if (ui.btnHowto) ui.btnHowto.addEventListener('click', () => {
    clickSound();
    if (!ui.manualCard) return;
    const on = ui.manualCard.classList.toggle('show');
    ui.btnHowto.textContent = on ? 'HIDE MANUAL' : 'FIELD MANUAL';
  });
  if (ui.btnResume) ui.btnResume.addEventListener('click', () => { clickSound(); resumeGame(); });
  if (ui.btnRestart) ui.btnRestart.addEventListener('click', () => { clickSound(); startRun(); });
  if (ui.btnAbort) ui.btnAbort.addEventListener('click', () => { clickSound(); showMenu(); });
  if (ui.btnRedeploy) ui.btnRedeploy.addEventListener('click', () => { clickSound(); startRun(); });
  if (ui.btnMenu) ui.btnMenu.addEventListener('click', () => { clickSound(); showMenu(); });

  if (ui.sensRange) {
    ui.sensRange.value = String(settings.sens);
    ui.sensRange.addEventListener('input', () => {
      settings.sens = clamp(parseFloat(ui.sensRange.value) || 1, 0.2, 3);
      if (ui.sensVal) ui.sensVal.textContent = settings.sens.toFixed(2);
      saveSettings();
    });
  }
  if (ui.sensVal) ui.sensVal.textContent = settings.sens.toFixed(2);
  if (ui.volRange) {
    ui.volRange.value = String(Math.round(settings.vol * 100));
    ui.volRange.addEventListener('input', () => {
      settings.vol = clamp((parseFloat(ui.volRange.value) || 0) / 100, 0, 1);
      if (ui.volVal) ui.volVal.textContent = Math.round(settings.vol * 100) + '%';
      if (audio) audio.setVolume(settings.vol);
      saveSettings();
    });
  }
  if (ui.volVal) ui.volVal.textContent = Math.round(settings.vol * 100) + '%';
  if (ui.fpsSelect) {
    ui.fpsSelect.value = String(settings.fpsLimit);
    ui.fpsSelect.addEventListener('change', () => {
      settings.fpsLimit = parseFpsLimit(ui.fpsSelect.value);
      lastRenderMs = 0;
      fpsLast = 0; fpsFrames = 0; fpsElapsed = 0;
      saveSettings();
    });
  }
}

function onKeyDown(e) {
  const code = e.code;
  const el = document.activeElement;
  const onControl = !!el && (el.tagName === 'BUTTON' || el.tagName === 'INPUT' || el.tagName === 'SELECT');
  // Keep native keyboard behavior for focused buttons and sliders (Enter, Space, arrows).
  if (!onControl && (code === 'Space' || code.startsWith('Arrow'))) e.preventDefault();
  if (code === 'KeyM' && !e.repeat) {
    if (audio) {
      audio.init();
      const m = audio.toggleMute();
      settings.muted = !!m;
      saveSettings();
      if (game.state === 'playing' || game.state === 'paused') toast(m ? 'AUDIO MUTED' : 'AUDIO ON', 'cyan');
    }
    return;
  }
  if (game.state === 'playing' && !game.over) {
    if (e.repeat) return;
    input.keys.add(code);
    if (code === 'Space') input.jumpBuffer = 0.14;
    else if (code === 'KeyR') {
      const w = weapons[activeWeaponKey];
      if (!w.reloading && w.mag < w.def.magSize && w.reserve > 0 && switchLock <= 0) startReload(w);
    } else if (code === 'Digit1') switchWeapon('rifle');
    else if (code === 'Digit2') switchWeapon('shotgun');
    else if (code === 'KeyQ') switchWeapon(lastWeaponKey);
    else if (code === 'Escape') { if (!mouseLocked) pauseGame(); }
    else if (code === 'KeyP') {
      if (!mouseLocked) pauseGame();
      else if (document.pointerLockElement === $('gl')) document.exitPointerLock();
    }
    return;
  }
  if (game.state === 'paused') {
    if (e.repeat) return;
    if (code === 'Escape') { e.preventDefault(); resumeGame(); }
    else if (!onControl && (code === 'Enter' || code === 'Space')) { e.preventDefault(); resumeGame(); }
    return;
  }
  if (game.state === 'menu') {
    if (e.repeat || onControl) return;
    if (code === 'Enter' || code === 'Space') { if (audio) { audio.init(); audio.play('ui'); } startRun(); }
    return;
  }
  if (game.state === 'dead' || game.state === 'victory') {
    if (e.repeat || onControl) return;
    if (code === 'Enter') { if (audio) { audio.init(); audio.play('ui'); } startRun(); }
    else if (code === 'Escape') { if (audio) audio.play('ui'); showMenu(); }
  }
}

function initInput() {
  const canvas = $('gl');
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) {
      mouseLocked = true;
    } else {
      const was = mouseLocked;
      // Pause before clearing the flag so the pause note reflects pointer-lock mode.
      if (was && game.state === 'playing' && !game.over) pauseGame();
      mouseLocked = false;
    }
  });
  document.addEventListener('pointerlockerror', onLockError);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', (e) => input.keys.delete(e.code));
  window.addEventListener('mousedown', (e) => {
    if (game.state !== 'playing' || game.over) return;
    const target = e.target;
    if (target !== canvas && target !== document.body && target !== document.documentElement) return;
    if (audio) audio.init();
    if (e.button === 0) {
      input.mouseDown = true;
      input.fireBuffer = 0.16;
      if (!mouseLocked) requestLock();
    } else if (e.button === 2) input.rightDown = true;
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) input.mouseDown = false;
    if (e.button === 2) input.rightDown = false;
  });
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('mousemove', (e) => {
    if (game.state !== 'playing' || game.over) return;
    if (mouseLocked || e.target === canvas || e.target === document.body) applyLook(e.movementX || 0, e.movementY || 0);
  });
  window.addEventListener('wheel', (e) => {
    if (game.state !== 'playing' || game.over) return;
    if (Math.abs(e.deltaY) < 1 || input.wheelCd > 0) return;
    input.wheelCd = 0.22;
    switchWeapon(activeWeaponKey === 'rifle' ? 'shotgun' : 'rifle');
  }, { passive: true });
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.mouseDown = false;
    input.rightDown = false;
    if (game.state === 'playing' && !game.over && !mouseLocked) pauseGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.state === 'playing' && !game.over) pauseGame();
  });
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  if (!renderer || w < 1 || h < 1) return;
  pixelRatio = prOverride ?? Math.min(window.devicePixelRatio || 1, lowFx ? 0.75 : 1.5);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h);
  if (composer) { composer.setPixelRatio(pixelRatio); composer.setSize(w, h); }
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  if (particles) particles.setViewport(renderer.domElement.height);
}

function showFatal(msg) {
  const st = $('load-status');
  if (st) st.textContent = msg;
  const sl = $('screen-loading');
  if (sl) sl.classList.add('error');
  const pc = $('load-pct');
  if (pc) pc.textContent = 'ERR';
}

function exposeDebug() {
  window.__VOIDLINE__ = {
    game, player, weapons, input, ARENA, audio, view, camera, scene, renderer, composer, lights, reactor, boltPool,
    get renderStats() { return game.renderStats; },
    startRun, showMenu, pauseGame, resumeGame, finishRun, beginWave, waveCleared,
    spawnEnemy: createEnemyAt, spawnEnemyAtGate, spawnPickup, spawnBolt, damagePlayer, switchWeapon, startReload,
    forceActivate() { for (const e of game.enemies) if (e.state === 'spawning') e.spawnT = 0.0001; },
    forceKillAll() { for (const e of [...game.enemies]) if (e.state === 'active' && !e.remove) e.takeDamage(999999); },
    step(seconds, dt = 1 / 60) {
      if (game.state !== 'playing') return 0;
      const d = clamp(dt, 1 / 240, 0.05);
      let t = 0;
      while (t < seconds && game.state === 'playing') { updateGame(d); t += d; }
      return t;
    },
    lookAt(x, y, z) {
      const ey = 1.66 + player.y;
      const dx = x - player.x, dy = y - ey, dz = z - player.z;
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -1.45, 1.45);
      recoil.pitch = 0; recoil.yaw = 0;
    },
    get mouseLocked() { return mouseLocked; },
    get frameCount() { return frameNo; },
    freeze(v) { simFrozen = !!v; },
  };
}

async function boot() {
  loadSettings();
  try {
    initRenderer();
  } catch (err) {
    showFatal('WEBGL UNAVAILABLE // ENABLE HARDWARE ACCELERATION AND RELOAD');
    return;
  }
  try {
    ASSETS = await loadAssets((frac, key) => {
      const pct = Math.round(frac * 100);
      const f = $('load-fill'); if (f) f.style.width = pct + '%';
      const pc = $('load-pct'); if (pc) pc.textContent = String(pct).padStart(3, '0') + '%';
      const st = $('load-status'); if (st) st.textContent = 'FABRICATING ' + (MODEL_NAMES[key] || key) + (frac >= 1 ? ' // READY' : '');
    });
  } catch (err) {
    showFatal('ASSET LOAD FAILED // ' + (err && err.message ? err.message : 'UNKNOWN ERROR'));
    return;
  }
  try {
    initWorld();
  } catch (err) {
    console.error(err);
    showFatal('INIT FAILED // ' + (err && err.message ? err.message : 'UNKNOWN ERROR'));
    return;
  }
  window.addEventListener('resize', onResize);
  onResize();
  lastFrame = performance.now() / 1000;
  showMenu();
  exposeDebug();
  scheduleNextFrame();
}

boot();

