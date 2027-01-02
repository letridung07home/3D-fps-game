export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function rand(a = 1, b) {
  if (b === undefined) return Math.random() * a;
  return a + Math.random() * (b - a);
}
export function gauss() {
  // Cheap approximately-normal value in about [-1, 1].
  return (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 0.87;
}
export function wrapAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}
export function dampAngle(a, b, lambda, dt) {
  const d = wrapAngle(b - a);
  return a + d * (1 - Math.exp(-lambda * dt));
}
export function yawToDir(yaw) {
  // Models and camera look down -Z when yaw = 0.
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}
export function dirToYaw(dx, dz) {
  return Math.atan2(-dx, -dz);
}
export function dist2D(ax, az, bx, bz) {
  const dx = ax - bx;
  const dz = az - bz;
  return Math.hypot(dx, dz);
}
export function formatScore(n) {
  return Math.max(0, Math.floor(n)).toString().padStart(6, '0');
}
export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
export function easeInOut(t) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}
export function easeOutCubic(t) {
  t = clamp(t, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}
export function findNode(root, base) {
  if (!root) return null;
  if (root.name === base) return root;
  const direct = root.getObjectByName(base);
  if (direct) return direct;
  let found = null;
  root.traverse((o) => {
    if (found) return;
    if (o.name === base) {
      found = o;
    } else if (o.name.startsWith(base + '.')) {
      const tail = o.name.slice(base.length + 1);
      if (/^\d+$/.test(tail)) found = o;
    }
  });
  return found;
}
export function cloneMaterials(root) {
  const mats = [];
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) {
      o.material = o.material.map((m) => {
        const c = m.clone();
        if (!seen.has(c.uuid)) {
          seen.add(c.uuid);
          mats.push(c);
        }
        return c;
      });
    } else if (o.material) {
      const c = o.material.clone();
      o.material = c;
      if (!seen.has(c.uuid)) {
        seen.add(c.uuid);
        mats.push(c);
      }
    }
  });
  return mats;
}
