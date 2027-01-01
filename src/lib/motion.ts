/** The design's curve, cubic-bezier(0.3, 0, 0.1, 1), for motion drawn in canvas. */
export function ease(x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 6; i++) {
    const u = 1 - t;
    const at = 3 * u * u * t * 0.3 + 3 * u * t * t * 0.1 + t ** 3;
    const slope = 3 * u * u * 0.3 + 6 * u * t * (0.1 - 0.3) + 3 * t * t * (1 - 0.1);
    t = Math.min(1, Math.max(0, t - (at - x) / Math.max(slope, 1e-3)));
  }
  return 3 * (1 - t) * t * t + t ** 3;
}

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));
