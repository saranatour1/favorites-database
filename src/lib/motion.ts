export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));
