import type { Part } from "../../convex/model";

/** A wire hook above the collar, and a wooden bar across the shoulders. */
export function onHanger(parts: Part[]): Part[] {
  const top = Math.max(...parts.map((p) => p.at[1] + p.size[1] / 2));
  return [
    ...parts,
    { shape: "cylinder", at: [0, top + 1.4, 0], size: [0.6, 5, 0.6], color: "#c9ccd1", finish: "metal" },
    { shape: "torus", at: [0, top + 5.4, 0], size: [4.6, 0.6, 4.6], rot: [90, 0, 0], color: "#c9ccd1", finish: "metal" },
    { shape: "box", at: [0, top - 2.6, 0], size: [16, 1.6, 1.4], color: "#b98552", finish: "satin", round: 1 },
  ];
}
