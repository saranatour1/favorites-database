import type { Shape } from "./mesh";

type Spot = [number, number, number];
type Plug = { at: Spot; yaw?: number; wide: number; tall: number; long: number; metal: [number, number]; color: string; band?: string };
type Cable = { thick: number; color: string; from: Plug; through: Spot[]; to: Plug };

const [BLACK, WHITE] = ["#17181a", "#dcdad4"];
const NECK = 1.1;
const usbC = { wide: 1.2, tall: 0.66, long: 2.5, metal: [0.84, 0.28] as [number, number], color: BLACK, band: "#c62f2b" };
const usbA = { wide: 1.6, tall: 0.84, long: 2.7, metal: [1.2, 0.45] as [number, number], color: WHITE };
const hdmi = { wide: 1.9, tall: 1.1, long: 3.3, metal: [1.4, 0.45] as [number, number], color: BLACK };
const upright = ({ wide, tall, metal: [a, b], ...rest }: Omit<Plug, "at">) => ({ ...rest, wide: tall, tall: wide, metal: [b, a] as [number, number] });

const CABLES: Cable[] = [
  {
    thick: 0.55,
    color: "#141517",
    from: { ...upright(hdmi), at: [29.56, 20, 12.39], yaw: 106 },
    through: [[37, 18.6, 9.9], [39.6, 13, 8], [41.2, 6, 6.4], [43, 2.1, 5.6], [45.8, 0.55, 5.1], [49.5, 0.29, 4.9], [57.5, 0.29, 4.7], [60.6, 0.68, 4.6], [63.4, 1.04, 4.5], [67, 0.98, 4.4], [76, 0.98, 4.2], [85, 0.98, 4.4], [88.6, 1.04, 4.5], [91.4, 0.68, 4.5], [94.5, 0.29, 4.4], [103.4, 0.29, 3.6], [107.2, 0.9, 2.6], [109, 3.2, 2.1], [109.8, 6, 2.5]],
    to: { ...upright(hdmi), at: [109.9, 7.7, 10.05], yaw: 180 },
  },
  {
    thick: 0.55,
    color: "#141517",
    from: { ...hdmi, at: [86, 12, 12.1] },
    through: [[86.2, 4.6, 11.8], [87, 2.1, 10.6], [88.8, 1.13, 9.1], [91.4, 0.62, 7.9], [94.6, 0.3, 7.1], [99, 0.29, 6.1], [104.2, 0.3, 4.8], [107.6, 0.9, 3.7], [109.4, 2.7, 3.5]],
    to: { ...upright(hdmi), at: [109.9, 4.8, 10.05], yaw: 180 },
  },
  {
    thick: 0.56,
    color: "#141517",
    from: { ...usbC, at: [123.15, 0.48, 26.66], yaw: -106 },
    through: [[117.6, 0.3, 24.4], [116.1, 0.28, 21.8], [115.5, 0.29, 17], [115.7, 0.29, 11], [115.9, 0.36, 7.4], [115.3, 0.95, 4.6], [113.8, 2.3, 3.1], [112.5, 3.3, 3.5]],
    to: { ...upright(usbC), at: [112.1, 3.6, 10.05], yaw: 180 },
  },
  {
    thick: 0.4,
    color: WHITE,
    from: { ...usbA, at: [146.7, 1.75, 57.88], yaw: 171 },
    through: [[148.4, 1.1, 52.6], [150.8, 0.34, 50.9], [153.2, 0.22, 47.6], [154.8, 0.2, 42], [156, 0.2, 35], [155.4, 0.2, 29], [151.6, 0.2, 25], [145, 0.2, 22.2], [136, 0.2, 20], [126, 0.2, 18.4], [119.8, 0.2, 15.6], [117.7, 0.2, 11], [117.4, 0.4, 6.4], [116.2, 2.2, 3.4], [113.9, 6.4, 2], [112.5, 9.5, 2.9]],
    to: { ...upright(usbA), at: [112.1, 10.6, 10.05], yaw: 180 },
  },
  {
    thick: 0.5,
    color: "#141517",
    from: { ...upright(usbC), band: undefined, at: [109.88, 7.6, 19.95], yaw: 0 },
    through: [[109.84, 7.29, 24.38], [109.77, 6.66, 25.11], [109.6, 4.83, 25.97], [109.23, 2.88, 26.38], [108.51, 1.02, 26.24], [106.91, 0.27, 25.49], [105.17, 0.28, 24.43], [103.55, 0.26, 23.19], [102.11, 0.27, 21.76], [101.41, 0.28, 19.89], [101.46, 0.28, 17.86], [102.06, 0.28, 15.94], [103.68, 0.28, 14.89], [105.49, 0.28, 15.39], [106.32, 0.29, 17.2], [106, 0.36, 19.16], [104.82, 0.47, 20.78], [102.93, 0.83, 21.11], [101.17, 0.83, 20.2], [100.32, 0.65, 18.41], [100.04, 0.53, 16.39], [100.04, 0.47, 15.38]],
    to: { ...usbC, band: undefined, at: [100.75, 0.36, 10.1], yaw: 0 },
  },
];

const way = ({ yaw }: Plug): Spot => (yaw === undefined ? [0, -1, 0] : [Math.sin((yaw * Math.PI) / 180), 0, Math.cos((yaw * Math.PI) / 180)]);
const out = (plug: Plug, far: number) => way(plug).map((v, i) => plug.at[i] + v * far) as Spot;
const tail = (plug: Plug) => 0.08 + plug.long + (plug.band ? 0.4 : 0) + NECK;

function housing(plug: Plug, thick: number): Shape[] {
  const { yaw, wide, tall, long, metal, color, band } = plug;
  const rot = yaw === undefined ? [180, 0, 0] : [90, yaw, 0];
  const end = tail(plug);
  const neck = (far: number, size: number, high: number, taper = 1): Shape => ({ shape: "cylinder", at: out(plug, far), size: [size, high, size], rot, color, taper, finish: "satin" });
  const block = (far: number, [w, t]: number[], high: number, tint: string, round: number, finish: Shape["finish"]): Shape => ({ shape: "box", at: out(plug, far), size: [w, high, t], rot, color: tint, round, finish });
  return [
    block(-0.24, metal, 0.64, "#a5a8ac", 0.5, "metal"),
    block(0.08 + long / 2, [wide, tall], long, color, 0.55, "satin"),
    ...(band ? [block(end - NECK - 0.2, [wide * 0.8, tall * 0.8].map((v) => Math.min(v, thick * 1.35)), 0.4, band, 1, "satin")] : []),
    neck(end - NECK / 2, thick * 1.35, NECK, 0.8),
    ...[0.25, 0.55, 0.85].map((far) => neck(end - NECK + far, thick * 1.42, 0.14)),
  ];
}

export const cables: Shape[] = CABLES.flatMap(({ thick, color, from, through, to }): Shape[] => [
  { shape: "tube", at: [0, 0, 0], size: [thick, thick, thick], points: [out(from, tail(from) - 0.5), out(from, tail(from)), ...through, out(to, tail(to)), out(to, tail(to) - 0.5)], color, finish: "satin" },
  ...housing(from, thick),
  ...housing(to, thick),
]);
