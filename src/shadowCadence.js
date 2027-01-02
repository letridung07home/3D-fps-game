// Limits shadow-map redraws to 60 Hz while letting the main view run faster.
export const SHADOW_REFRESH_HZ = 60;
export const SHADOW_INTERVAL_MS = 1000 / SHADOW_REFRESH_HZ;
// Absorb small frame-time jitter so 60 Hz displays still refresh shadows every frame.
const SHADOW_JITTER_MS = 0.5;

export class ShadowCadence {
  constructor(intervalMs = SHADOW_INTERVAL_MS, jitterMs = SHADOW_JITTER_MS) {
    this.intervalMs = intervalMs;
    this.jitterMs = jitterMs;
    this.elapsedMs = 0;
  }

  /** Add one rendered frame's duration and return true when shadows should refresh. */
  step(dtMs) {
    if (!(dtMs > 0)) return false;
    this.elapsedMs += dtMs;
    if (this.elapsedMs < this.intervalMs - this.jitterMs) return false;
    // A slow frame refreshes every time rather than building up missed updates.
    this.elapsedMs = dtMs >= this.intervalMs ? 0 : Math.max(0, this.elapsedMs - this.intervalMs);
    return true;
  }
}
