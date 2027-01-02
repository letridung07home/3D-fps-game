import test from 'node:test';
import assert from 'node:assert/strict';
import { ShadowCadence, SHADOW_REFRESH_HZ } from '../src/shadowCadence.js';

function simulate(fps, seconds = 20) {
  const cadence = new ShadowCadence();
  const dt = 1000 / fps;
  const frames = Math.round(fps * seconds);
  let refreshes = 0;
  for (let i = 0; i < frames; i++) if (cadence.step(dt)) refreshes++;
  return { refreshes, hz: refreshes / ((frames * dt) / 1000) };
}

test('shadow refresh stays at 60 Hz above 60 FPS', () => {
  for (const fps of [75, 90, 120, 144, 165, 240, 360]) {
    const { hz, refreshes } = simulate(fps);
    assert.ok(Math.abs(hz - SHADOW_REFRESH_HZ) < 0.05, `${fps} FPS gave ${hz.toFixed(2)} Hz (${refreshes} refreshes)`);
  }
});

test('120 FPS refreshes shadows every second frame', () => {
  const cadence = new ShadowCadence();
  const flags = Array.from({ length: 10 }, () => cadence.step(1000 / 120));
  assert.deepEqual(flags, [false, true, false, true, false, true, false, true, false, true]);
});

test('60 FPS and slower refresh shadows on every frame', () => {
  for (const fps of [60, 59.94, 30]) {
    const cadence = new ShadowCadence();
    const dt = 1000 / fps;
    const flags = Array.from({ length: 60 }, () => cadence.step(dt));
    assert.ok(flags.every(Boolean), `${fps} FPS skipped a shadow refresh`);
  }
});

test('a long frame refreshes once and does not bank extra updates', () => {
  const cadence = new ShadowCadence();
  assert.equal(cadence.step(100), true);
  assert.equal(cadence.step(5), false);
  assert.equal(cadence.step(5), false);
  assert.equal(cadence.step(1000 / 120), true);
});
