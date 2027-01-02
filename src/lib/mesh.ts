import type { Part } from "../../convex/model";

export const STRIDE = 20;
export type Mesh = { data: ArrayBuffer; count: number; min: Vec3; max: Vec3 };
export type Shape = Omit<Part, "shape"> & { shape: Part["shape"] | "tube" };
type Vec3 = [number, number, number];
type Vec2 = [number, number];
type Emit = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => void;

const FINISH = { matte: 0, leather: 42, satin: 85, metal: 170, pearl: 212, glow: 255 };
const TURN = Math.PI * 2;
const SMOOTH = Math.cos(0.75);

export function buildMesh(parts: Shape[]): Mesh {
  const values: number[] = [];
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];

  for (const part of parts) {
    const turn = rotation(part.rot ?? [0, 0, 0]);
    const rgb = parseInt(part.color.slice(1), 16);
    const finish = FINISH[part.finish ?? "matte"];
    const emit: Emit = (x, y, z, nx, ny, nz) => {
      const p = turn(x, y, z);
      const n = turn(nx, ny, nz);
      const length = Math.hypot(...n) || 1;
      for (let i = 0; i < 3; i++) {
        p[i] += part.at[i];
        min[i] = Math.min(min[i], p[i]);
        max[i] = Math.max(max[i], p[i]);
      }
      values.push(p[0], p[1], p[2], n[0] / length, n[1] / length, n[2] / length, rgb, finish);
    };
    SHAPES[part.shape](part, emit);
  }

  const count = values.length / 8;
  const data = new ArrayBuffer(count * STRIDE);
  const view = new DataView(data);
  for (let i = 0; i < count; i++) {
    const at = i * STRIDE;
    const v = i * 8;
    for (let k = 0; k < 3; k++) view.setFloat32(at + k * 4, values[v + k], true);
    for (let k = 0; k < 3; k++) view.setInt8(at + 12 + k, Math.round(values[v + 3 + k] * 127));
    view.setUint8(at + 16, values[v + 6] >> 16);
    view.setUint8(at + 17, (values[v + 6] >> 8) & 255);
    view.setUint8(at + 18, values[v + 6] & 255);
    view.setUint8(at + 19, values[v + 7]);
  }
  return { data, count, min, max };
}

function wrap(radius: number, width: number, emit: Emit): Emit {
  const strip = Math.max(radius * 0.09, width / 96);
  const corners: number[][] = [];
  const cut = (shape: number[][], x: number, keep: 1 | -1) =>
    shape.flatMap((p, i) => {
      const q = shape[(i + 1) % shape.length];
      const [a, b] = [(p[0] - x) * keep, (q[0] - x) * keep];
      const t = a / (a - b);
      return [...(a >= 0 ? [p] : []), ...(a * b < 0 ? [p.map((v, k) => v + (q[k] - v) * t)] : [])];
    });
  return (...corner) => {
    corners.push(corner);
    if (corners.length < 3) return;
    const flat = corners.splice(0);
    const along = flat.map((p) => p[0]);
    const first = Math.floor(Math.min(...along) / strip + 1e-6);
    const last = Math.max(Math.ceil(Math.max(...along) / strip - 1e-6), first + 1);
    for (let i = first; i < last; i++) {
      const piece = cut(cut(flat, i * strip, 1), (i + 1) * strip, -1);
      for (let k = 1; k < piece.length - 1; k++) {
        for (const [x, y, z, nx, ny, nz] of [piece[0], piece[k], piece[k + 1]]) {
          const [s, c] = [Math.sin(x / radius), Math.cos(x / radius)];
          emit((radius + z) * s, y, (radius + z) * c - radius, nx * c + nz * s, ny, nz * c - nx * s);
        }
      }
    }
  };
}

export function rotation([rx, ry, rz]: number[]) {
  const [sx, cx, sy, cy, sz, cz] = [rx, ry, rz].flatMap((d) => {
    const a = (d * Math.PI) / 180;
    return [Math.sin(a), Math.cos(a)];
  });
  return (x: number, y: number, z: number): Vec3 => {
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    [x, y] = [x * cz - y * sz, x * sz + y * cz];
    return [x, y, z];
  };
}

const SHAPES: Record<Shape["shape"], (part: Shape, emit: Emit) => void> = {
  box({ size: [w, h, d], round = 0 }, emit) {
    const r = round * Math.min(w, d) * 0.5;
    const outline: Vec2[] = [];
    const corners: [number, number, number][] = [
      [1, 1, 0],
      [-1, 1, 1],
      [-1, -1, 2],
      [1, -1, 3],
    ];
    for (const [x, y, quarter] of corners) {
      const steps = r > 0.4 ? 8 : r > 0 ? 3 : 0;
      for (let i = 0; i <= steps; i++) {
        const a = ((quarter + i / Math.max(steps, 1)) * TURN) / 4;
        outline.push([
          x * (w / 2 - r) + (r && Math.cos(a) * r),
          y * (d / 2 - r) + (r && Math.sin(a) * r),
        ]);
      }
    }
    const bevel = Math.min(Math.min(w, h, d) * 0.12, 0.5);
    prism(outline, h, bevel, (x, y, z, nx, ny, nz) => emit(x, z, -y, nx, nz, -ny));
  },

  extrude({ size: [w, h, d], points = [], bend }, emit) {
    const outline = curve(points.map(([x, y]): Vec2 => [x * w, y * h]), true);
    const next = (i: number) => outline[(i + 1) % outline.length];
    const area = Math.abs(outline.reduce((sum, [x, y], i) => sum + x * next(i)[1] - next(i)[0] * y, 0)) / 2;
    const length = outline.reduce((sum, [x, y], i) => sum + Math.hypot(next(i)[0] - x, next(i)[1] - y), 0);
    const bevel = Math.min(d * 0.46, Math.min(w, h) * 0.07, (area / length) * 0.45, 2.5);
    prism(outline, d, bevel, bend ? wrap(bend, w, emit) : emit);
  },

  cylinder({ size: [w, h, d], taper = 1 }, emit) {
    lathe([[0, 0], [1, 0], [taper, 1], [0, 1]], w, h, d, emit);
  },

  lathe({ size: [w, h, d], points = [] }, emit) {
    const real = curve(points.map(([r, y]): Vec2 => [(r * w) / 2, y * h]), false);
    lathe(real.map(([r, y]): Vec2 => [(r * 2) / w, y / h]), w, h, d, emit);
  },

  shell(part, emit) {
    const surface = shellSurface(part);
    const { at } = surface;
    const end = (part.points ?? []).length - 1;
    const cells = (part.holes ?? []).map(([x, z, size]) => ({ x, z, size, reach: (size * HOLE_PITCH) / Math.sqrt(3) }));
    const [near, far] = [Math.min(...cells.map((c) => c.z - c.reach)), Math.max(...cells.map((c) => c.z + c.reach))];
    const taken = ([x, , z]: Vec3) =>
      z > near && z < far && cells.some((cell) => {
        const [dx, dz] = [Math.abs(x - cell.x), Math.abs(z - cell.z)];
        return dz < cell.reach * 0.866 && dx * 0.866 + dz * 0.5 < cell.reach * 0.866;
      });
    const patch = (u: number, v: number, a: number, b: number, depth: number) => {
      const four = [at(u, a), at(v, a), at(v, b), at(u, b)];
      const inside = cells.length && a < Math.PI - 0.2 && b > 0.2 ? four.filter(([p]) => taken(p)).length : 0;
      if (inside === 4) return;
      if (inside && depth < 3) {
        const [m, c] = [(u + v) / 2, (a + b) / 2];
        for (const [i, j] of [[u, m], [m, v]]) for (const [k, l] of [[a, c], [c, b]]) patch(i, j, k, l, depth + 1);
      } else if (cells.length) {
        const [x, y] = [(v - u) * 0.06, (b - a) * 0.06];
        const [i, j, k, l] = [Math.max(u - x, 0), Math.min(v + x, end), Math.max(a - y, 0), Math.min(b + y, Math.PI)];
        quad(emit, at(i, l), at(j, l), at(j, k), at(i, k));
      } else quad(emit, four[3], four[2], four[1], four[0]);
    };
    const [along, around] = [end * 8, 44];
    for (let i = 0; i < along; i++) {
      const [u, v] = [(i / along) * end, ((i + 1) / along) * end];
      for (let j = 0; j < around; j++) patch(u, v, (j / around) * Math.PI, ((j + 1) / around) * Math.PI, 0);
      const down: Vec3 = [0, -1, 0];
      const [a, b, c, d] = [at(u, 0)[0], at(v, 0)[0], at(v, Math.PI)[0], at(u, Math.PI)[0]];
      quad(emit, [a, down], [b, down], [c, down], [d, down]);
    }
    for (const [u, way] of [[0, -1], [end, 1]]) {
      const flat: Vec3 = [0, 0, way];
      const middle = at(u, 0)[0].map((v, k) => (v + at(u, Math.PI)[0][k]) / 2) as Vec3;
      for (let j = 0; j < around; j++) {
        const pair = [at(u, (j / around) * Math.PI)[0], at(u, ((j + 1) / around) * Math.PI)[0]];
        if (way < 0) pair.reverse();
        for (const p of [middle, ...pair]) emit(...p, ...flat);
      }
    }
    for (const { x, z, size, reach } of cells) {
      const on = (r: number, k: number) => {
        const a = (k / 12) * TURN;
        return shellFind(surface, x + Math.cos(a) * (k % 2 ? r * 0.866 : r), z + Math.sin(a) * (k % 2 ? r * 0.866 : r));
      };
      for (let k = 0; k < 12; k++) {
        const [a, b] = [on(size / Math.sqrt(3), k), on(size / Math.sqrt(3), k + 1)];
        quad(emit, on(reach * 1.04, k), a, b, on(reach * 1.04, k + 1));
        const deep = ([p, n]: Corner) => p.map((v, i) => v - n[i] * HOLE_DEPTH) as Vec3;
        const turn = ((k + 0.5) / 12) * TURN;
        const wall: Vec3 = [-Math.cos(turn), 0, -Math.sin(turn)];
        quad(emit, [a[0], wall], [deep(a), wall], [deep(b), wall], [b[0], wall]);
      }
    }
  },

  sphere({ size: [w, h, d] }, emit) {
    const steps = Math.max(w, h, d) > 3 ? 28 : 10;
    const ring = Array.from({ length: steps + 1 }, (_, i): Vec2 => {
      const a = (i / steps) * Math.PI;
      return [Math.sin(a), 0.5 - Math.cos(a) / 2];
    });
    lathe(ring, w, h, d, emit);
  },

  torus({ size: [w, tube, d] }, emit) {
    const point = (i: number, j: number): [Vec3, Vec3] => {
      const a = (i / 72) * TURN;
      const b = (j / 20) * TURN;
      const out = Math.cos(b) * tube * 0.5;
      const normal: Vec3 = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
      return [
        [Math.cos(a) * (w / 2 - tube / 2 + out), Math.sin(b) * tube * 0.5, Math.sin(a) * (d / 2 - tube / 2 + out)],
        normal,
      ];
    };
    for (let i = 0; i < 72; i++) {
      for (let j = 0; j < 20; j++) quad(emit, point(i, j), point(i, j + 1), point(i + 1, j + 1), point(i + 1, j));
    }
  },

  tube({ size: [thick], points = [] }, emit) {
    const path = strand(points as Vec3[]);
    let side: Vec3 = [0.3, 0.9, 0.3];
    const rings = path.map((p, i) => {
      const [a, b] = [path[Math.max(i - 1, 0)], path[Math.min(i + 1, path.length - 1)]];
      const ahead = b.map((v, k) => v - a[k]);
      const long = Math.hypot(...ahead);
      const [x, y, z] = ahead.map((v) => v / long);
      const lean = side[0] * x + side[1] * y + side[2] * z;
      const flat = [side[0] - x * lean, side[1] - y * lean, side[2] - z * lean];
      const size = Math.hypot(...flat);
      const [u, v, w] = (side = flat.map((n) => n / size) as Vec3);
      const over = [y * w - z * v, z * u - x * w, x * v - y * u];
      return Array.from({ length: 13 }, (_, k): Corner => {
        const [c, s] = [Math.cos((k / 12) * TURN), Math.sin((k / 12) * TURN)];
        const n = side.map((value, j) => value * c + over[j] * s) as Vec3;
        return [p.map((value, j) => value + (n[j] * thick) / 2) as Vec3, n];
      });
    });
    rings.slice(1).forEach((ring, i) => {
      for (let k = 0; k < 12; k++) quad(emit, rings[i][k], rings[i][k + 1], ring[k + 1], ring[k]);
    });
  },
};

type Corner = [Vec3, Vec3];

const HOLE_PITCH = 1.34;
const HOLE_DEPTH = 0.2;

function shellSurface({ size: [w, h, d], points = [], round = 0.5 }: Pick<Shape, "size" | "points" | "round">) {
  const end = points.length - 1;
  const bend = 1 - round * 0.5;
  const spot = (u: number, a: number): Vec3 => {
    const i = Math.min(Math.max(Math.floor(u), 0), end - 1);
    const t = u - i;
    const [p, q] = [points[i], points[i + 1]];
    const [before, after] = [points[i - 1] ?? p, points[i + 2] ?? q];
    const [along, wide, tall, lean] = p.map((v, k) => {
      const slope = (l: number[], r: number[]) => ((r[k] - l[k]) / (r[0] - l[0] || 1)) * (q[0] - p[0]);
      const [b, c] = [slope(before, q), slope(p, after)];
      return k === 0
        ? v + (q[0] - v) * t
        : (2 * t ** 3 - 3 * t * t + 1) * v + (t ** 3 - 2 * t * t + t) * b + (3 * t * t - 2 * t ** 3) * q[k] + (t ** 3 - t * t) * c;
    });
    const [c, s] = [Math.cos(a), Math.max(Math.sin(a), 0)];
    const up = s ** bend;
    const tuck = Math.min(s / 0.5, 1);
    const side = Math.sign(c) * Math.abs(c) ** bend * (0.86 + 0.14 * tuck * (2 - tuck));
    return [(side + lean * up) * wide * (w / 2), up * tall * h - h / 2, along * d];
  };
  const at = (u: number, a: number): Corner => {
    const e = 0.002;
    const [l, r] = [spot(Math.max(u - e, 0), a), spot(Math.min(u + e, end), a)];
    const [m, n] = [spot(u, Math.max(a - e, 0)), spot(u, Math.min(a + e, Math.PI))];
    const [x, y] = [r.map((v, k) => v - l[k]), n.map((v, k) => v - m[k])];
    const normal = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    const length = -Math.hypot(...normal) || 1;
    return [spot(u, a), normal.map((v) => v / length) as Vec3];
  };
  return { at, spot, end };
}

function shellFind({ at, spot, end }: ReturnType<typeof shellSurface>, x: number, z: number): Corner {
  let [a, u] = [Math.PI / 2, end / 2];
  for (let round = 0; round < 2; round++) {
    for (let [low, high, k] = [0, end, 0]; k < 18; k++) {
      u = (low + high) / 2;
      if (spot(u, a)[2] < z) low = u;
      else high = u;
    }
    for (let [low, high, k] = [0.05, Math.PI - 0.05, 0]; k < 18; k++) {
      a = (low + high) / 2;
      if (spot(u, a)[0] > x) low = a;
      else high = a;
    }
  }
  return at(u, a);
}
function quad(emit: Emit, a: Corner, b: Corner, c: Corner, d: Corner) {
  for (const [p, n] of [a, b, c, a, c, d]) emit(...p, ...n);
}

function curve(points: Vec2[], closed: boolean): Vec2[] {
  const count = points.length;
  const at = (i: number) => points[closed ? (i + count) % count : Math.min(Math.max(i, 0), count - 1)];
  const way = (i: number) => [at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1], Math.hypot(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1])];
  const through = (i: number, own: number[]): Vec2 => {
    const [a, b] = [way(i - 1), way(i)];
    const bend = (a[0] * b[0] + a[1] * b[1]) / (a[2] * b[2] || 1);
    if (!a[2] || !b[2] || bend < SMOOTH) return [own[0] / own[2], own[1] / own[2]];
    const length = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / length, (a[1] + b[1]) / length];
  };
  const out: Vec2[] = closed ? [] : [points[0]];
  for (let i = 0; i < (closed ? count : count - 1); i++) {
    const own = way(i);
    if (!own[2]) continue;
    const [p, q, u, v] = [at(i), at(i + 1), through(i, own), through(i + 1, own)];
    const bent = 1 - (u[0] * v[0] + u[1] * v[1]) > 1e-4;
    const steps = bent ? (count > 40 ? 2 : 4) : 1;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const [a, b, c, d] = [2 * t ** 3 - 3 * t * t + 1, t ** 3 - 2 * t * t + t, 3 * t * t - 2 * t ** 3, t ** 3 - t * t];
      out.push([0, 1].map((j) => a * p[j] + b * own[2] * u[j] + c * q[j] + d * own[2] * v[j]) as Vec2);
    }
  }
  return out;
}

export function strand(points: Vec3[]): Vec3[] {
  const gap = (i: number) => Math.hypot(...points[i].map((v, k) => v - points[i - 1][k])) ** 0.5;
  const at = points.reduce<number[]>((sum, _, i) => [...sum, i ? sum[i - 1] + gap(i) : 0], []);
  const slope = (i: number, k: number) => {
    const [a, b] = [Math.max(i - 1, 0), Math.min(i + 1, points.length - 1)];
    return (points[b][k] - points[a][k]) / (at[b] - at[a]);
  };
  return points.slice(1).flatMap((q, i) => {
    const [p, wide] = [points[i], at[i + 1] - at[i]];
    const steps = Math.ceil(wide ** 2 / 0.45);
    return Array.from({ length: steps + (i === points.length - 2 ? 1 : 0) }, (_, n) => {
      const t = n / steps;
      const [a, b, c, d] = [2 * t ** 3 - 3 * t * t + 1, t ** 3 - 2 * t * t + t, 3 * t * t - 2 * t ** 3, t ** 3 - t * t];
      return p.map((v, k) => a * v + b * wide * slope(i, k) + c * q[k] + d * wide * slope(i + 1, k)) as Vec3;
    });
  });
}

function lathe(profile: Vec2[], w: number, h: number, d: number, emit: Emit) {
  const size = Math.max(w, d);
  const steps = size > 5 ? 96 : size > 2 ? 32 : 16;
  const p = profile.map(([r, y]): Vec2 => [r, (y - 0.5) * h]);
  const slopes = p.slice(1).map(([r, y], i): Vec2 => {
    const dr = ((r - p[i][0]) * (w + d)) / 4;
    const dy = y - p[i][1];
    const length = Math.hypot(dr, dy) || 1;
    return [dy / length, -dr / length];
  });
  const blend = (a: Vec2, b: Vec2 | undefined): Vec2 =>
    b && a[0] * b[0] + a[1] * b[1] > SMOOTH ? [a[0] + b[0], a[1] + b[1]] : a;
  const corner = (k: number, n: Vec2, i: number): Corner => {
    const a = (i / steps) * TURN;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [
      [(c * p[k][0] * w) / 2, p[k][1], (s * p[k][0] * d) / 2],
      [(c * n[0]) / w, n[1] / ((w + d) / 2), (s * n[0]) / d],
    ];
  };
  slopes.forEach((n, k) => {
    const low = blend(n, slopes[k - 1]);
    const high = blend(n, slopes[k + 1]);
    for (let i = 0; i < steps; i++) {
      quad(emit, corner(k, low, i), corner(k + 1, high, i), corner(k + 1, high, i + 1), corner(k, low, i + 1));
    }
  });
}

function prism(source: Vec2[], depth: number, bevel: number, emit: Emit) {
  let outline = source.filter((p, i) => {
    const q = source[(i + 1) % source.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
  });
  if (outline.length < 3) return;
  if (area(outline) < 0) outline = outline.reverse();

  const count = outline.length;
  const edges = outline.map((p, i): Vec2 => {
    const q = outline[(i + 1) % count];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(q[1] - p[1]) / length, (p[0] - q[0]) / length];
  });
  bevel = Math.min(bevel, thinnest(outline, edges) * 0.4);
  const before = (i: number) => edges[(i + count - 1) % count];
  const miter = outline.map((_, i): Vec2 => {
    const [a, b] = [before(i), edges[i]];
    const k = Math.max(1 + a[0] * b[0] + a[1] * b[1], 0.35);
    return [(a[0] + b[0]) / k, (a[1] + b[1]) / k];
  });
  const normalAt = (corner: number, edge: number): Vec2 => {
    const [a, b] = [before(corner), edges[corner]];
    if (a[0] * b[0] + a[1] * b[1] < SMOOTH) return edges[edge];
    const length = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / length, (a[1] + b[1]) / length];
  };

  const rings: { z: number; inset: number; tilt: number }[] = [];
  const steps = bevel > 0.1 ? 4 : 2;
  for (let i = 0; i <= steps; i++) {
    const a = (1 - i / steps) * (Math.PI / 2);
    rings.push({ z: -depth / 2 + bevel * (1 - Math.sin(a)), inset: bevel * (1 - Math.cos(a)), tilt: -a });
  }
  for (const ring of [...rings].reverse()) rings.push({ z: -ring.z, inset: ring.inset, tilt: -ring.tilt });

  const at = (i: number, inset: number): Vec2 => [
    outline[i][0] - miter[i][0] * inset,
    outline[i][1] - miter[i][1] * inset,
  ];
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const corner = (c: number, ring: (typeof rings)[number]): Corner => {
        const [x, y] = at(c, ring.inset);
        const [nx, ny] = normalAt(c, i);
        const out = Math.cos(ring.tilt);
        return [
          [x, y, ring.z],
          [nx * out, ny * out, Math.sin(ring.tilt)],
        ];
      };
      quad(emit, corner(i, rings[k]), corner(j, rings[k]), corner(j, rings[k + 1]), corner(i, rings[k + 1]));
    }
  }

  const cap = outline.map((_, i) => at(i, bevel));
  for (const triangle of triangulate(outline)) {
    for (const i of triangle) emit(cap[i][0], cap[i][1], depth / 2, 0, 0, 1);
    for (const i of [...triangle].reverse()) emit(cap[i][0], cap[i][1], -depth / 2, 0, 0, -1);
  }
}

function thinnest(outline: Vec2[], edges: Vec2[]) {
  let least = Infinity;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const [x, y] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const [dx, dy] = [-edges[i][0], -edges[i][1]];
    outline.forEach((a, k) => {
      if (k === i) return;
      const b = outline[(k + 1) % outline.length];
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-9) return;
      const far = ((a[0] - x) * ey - (a[1] - y) * ex) / det;
      const along = ((a[0] - x) * dy - (a[1] - y) * dx) / det;
      if (far > 1e-6 && along >= 0 && along <= 1) least = Math.min(least, far);
    });
  });
  return least;
}

function area(points: Vec2[]) {
  return points.reduce((sum, [x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    return sum + (x * v - u * y) / 2;
  }, 0);
}

const cross = (a: Vec2, b: Vec2, c: Vec2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function triangulate(points: Vec2[]): number[][] {
  const left = points.map((_, i) => i);
  const triangles: number[][] = [];
  while (left.length > 3) {
    let best = -1;
    let shortest = Infinity;
    for (let i = 0; i < left.length; i++) {
      const [a, b, c] = [left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]];
      const [pa, pb, pc] = [points[a], points[b], points[c]];
      const cut = (pa[0] - pc[0]) ** 2 + (pa[1] - pc[1]) ** 2;
      if (cut >= shortest || cross(pa, pb, pc) <= 1e-9) continue;
      const blocked = left.some((k) => {
        if (k === a || k === b || k === c) return false;
        const p = points[k];
        return cross(pa, pb, p) >= 0 && cross(pb, pc, p) >= 0 && cross(pc, pa, p) >= 0;
      });
      if (!blocked) [best, shortest] = [i, cut];
    }
    const i = Math.max(best, 0);
    triangles.push([left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]]);
    left.splice(i, 1);
  }
  triangles.push(left);
  return triangles;
}
