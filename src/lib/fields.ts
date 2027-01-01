import type { Item } from "./layout";

/** Deep grounds that white and amber type both read well on. */
const FIELDS = ["#5c1a1b", "#0f3b30", "#14284f", "#532c0e", "#40163d", "#0c3f4b"];
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function mainColor(item: Item) {
  const areas = new Map<string, number>();
  for (const { color, size } of item.parts) {
    const [w, h, d] = size;
    areas.set(color, (areas.get(color) ?? 0) + w * h + h * d + w * d);
  }
  return channels([...areas].sort((a, b) => b[1] - a[1])[0][0]);
}

/** Gives each item the ground it stands out from, never the same one twice running. */
export function pickFields(items: Item[]) {
  const picked: string[] = [];
  for (const item of items) {
    const color = mainColor(item);
    const mean = (color[0] + color[1] + color[2]) / 3;
    const score = (field: string) => {
      const ground = channels(field);
      const level = (ground[0] + ground[1] + ground[2]) / 3;
      const hueGap = ground.reduce((sum, v, i) => sum + Math.abs(v - level - (color[i] - mean) * 0.5), 0);
      const used = picked.filter((f) => f === field).length;
      return hueGap - used * 14 - (picked.at(-1) === field ? 1000 : 0);
    };
    picked.push([...FIELDS].sort((a, b) => score(b) - score(a))[0]);
  }
  return picked;
}
