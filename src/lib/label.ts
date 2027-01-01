import { clamp, mix } from "./motion";

export type Box = { left: number; top: number; right: number; bottom: number };
type Point = { x: number; y: number };
type Side = "right" | "left" | "above" | "below";
export type Label = { lines: string[]; size: number; side: Side; text: Box; end: Point };

const FACE = '"Bodoni Moda Variable"';
export const face = (size: number) => `italic 500 ${size}px ${FACE}, Didot, serif`;
const pen = document.createElement("canvas").getContext("2d")!;

function wrap(words: string, most: number) {
  const wide = (text: string) => pen.measureText(text).width;
  const spread = (way: string[]) => Math.max(...way.map(wide)) * (way.slice(0, -1).every((line) => line.endsWith(",")) ? 0.7 : 1);
  let lines = [words];
  const all = words.split(" ");
  for (let count = 2; count <= 3 && Math.max(...lines.map(wide)) > most; count++) {
    const breaks = count === 2 ? all.map((_, i) => [i]) : all.flatMap((_, i) => all.map((_, j) => [i, j]).filter(([a, b]) => a < b));
    const ways = breaks.filter(([first]) => first > 0).map((at) => [0, ...at].map((from, i) => all.slice(from, at[i]).join(" ")));
    if (ways.length) lines = ways.reduce((best, way) => (spread(way) < spread(best) ? way : best));
  }
  return { lines, wide: Math.max(...lines.map(wide)) };
}

const shared = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

export function label(words: string, link: boolean, item: Box, others: Box[], width: number, height: number, small: boolean, pale: (x: number, y: number) => boolean): Label {
  const size = Math.round(clamp(width * 0.024, 25, 38) * (small ? 0.8 : 1));
  pen.font = face(size);
  const { lines, wide } = wrap(words, Math.min(size * 11, width - 40));
  const [w, h] = [wide * 1.03 + (link ? size * 0.8 : 0), lines.length * size * 1.12];
  const gap = small ? 26 : clamp(Math.min(width, height) * 0.08, 40, 72);
  const edge = 20;
  const options: { side: Side; x: number; y: number; cost: number }[] = [];
  for (const t of [-0.1, 0.1, 0.3, 0.5, 0.7]) {
    const y = mix(item.top, item.bottom, t) - h / 2;
    options.push({ side: "right", x: item.right + gap, y, cost: 0.02 + Math.abs(t - 0.3) * 0.1 });
    options.push({ side: "left", x: item.left - gap - w, y, cost: 0.05 + Math.abs(t - 0.3) * 0.1 });
  }
  for (const t of [0.5, 0.25, 0.75, 0, 1]) {
    const x = clamp(mix(item.left, item.right, t) - w / 2, edge, width - edge - w);
    options.push({ side: "above", x, y: item.top - gap - h, cost: 0.06 + Math.abs(t - 0.5) * 0.1 });
    options.push({ side: "below", x, y: item.bottom + gap, cost: 0.1 + Math.abs(t - 0.5) * 0.1 });
  }
  const scored = options.map((option) => {
    const text = { left: option.x, top: option.y, right: option.x + w, bottom: option.y + h };
    const inside = shared(text, { left: edge, top: edge, right: width - edge, bottom: height - edge });
    const covered = others.reduce((sum, box) => sum + shared(text, box) * (box.bottom - box.top > height * 0.45 ? 0.25 : 3), 0);
    const bright = [0.05, 0.35, 0.65, 0.95].filter((t) => pale(mix(text.left, text.right, t), option.y + h / 2)).length / 4;
    return { ...option, text, cost: option.cost + bright * 0.2 + (8 * (w * h - inside) + covered + 4 * shared(text, item)) / (w * h) };
  });
  const { side, text, x, y } = scored.reduce((best, one) => (one.cost < best.cost ? one : best));
  const near = { x: clamp((item.left + item.right) / 2, x + w * 0.2, x + w * 0.8), y: y + h / 2 };
  const end = { right: { x: x - 14, y: near.y }, left: { x: x + w + 14, y: near.y }, above: { x: near.x, y: y + h + 10 }, below: { x: near.x, y: y - 10 } }[side];
  return { lines, size, side, text, end };
}

export function touches(end: Point, item: Box, hits: (x: number, y: number) => boolean): Point {
  const inner = (low: number, high: number, at: number) => clamp(at, mix(low, high, 0.3), mix(low, high, 0.7));
  const middle = { x: (item.left + item.right) / 2, y: (item.top + item.bottom) / 2 };
  const near = { x: inner(item.left, item.right, end.x), y: inner(item.top, item.bottom, end.y) };
  for (const aim of [near, middle]) {
    const long = Math.hypot(aim.x - end.x, aim.y - end.y);
    const at = (t: number) => ({ x: mix(end.x, aim.x, t), y: mix(end.y, aim.y, t) });
    for (let i = 1; i <= 30; i++) {
      const point = at(i / 30);
      if (!hits(point.x, point.y)) continue;
      const deeper = [18, 9].map((more) => Math.min(1, i / 30 + more / long)).map(at);
      return deeper.find(({ x, y }) => hits(x, y)) ?? point;
    }
  }
  return near;
}
