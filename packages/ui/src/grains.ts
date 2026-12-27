/**
 * The bar made of grains, as plain numbers (Screen Design Guide §2). The whole bar is the
 * reserve; bright grains are tokens issued; dim grains are reserve not issued.
 */

/** How many of `total` grains are bright. Exact at both ends: none and all are never faked. */
export function brightGrains(reserve: bigint, supply: bigint, total: number): number {
  if (reserve <= 0n || supply <= 0n) return 0;
  if (supply >= reserve) return total;
  const n = Number((supply * BigInt(total)) / reserve);
  return Math.min(Math.max(n, 1), total - 1);
}

export interface Grain {
  /** Position in the picture, 0..1 of its width, and the same unit downwards. */
  readonly x: number;
  readonly y: number;
  /** Light on the face this grain lies on, 0..1. */
  readonly light: number;
  /** 0..1, differs per grain: drives its own small movement. */
  readonly phase: number;
}

/** Height of the picture for a width of 1. */
export const BAR_ASPECT = 0.46;

type P3 = readonly [number, number, number];

/** A small repeatable random source, so the bar looks the same on every visit. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A cast bar: wider at the foot than at the top, seen from the front, left and above.
const FOOT = { x: 1.62, z: 0.62 };
const TOP = { x: 1.44, z: 0.44 };
const TALL = 0.62;
const YAW = 0.36;
const PITCH = 0.46;

function project([x, y, z]: P3): readonly [number, number] {
  const x1 = x * Math.cos(YAW) - z * Math.sin(YAW);
  const z1 = x * Math.sin(YAW) + z * Math.cos(YAW);
  const y1 = y * Math.cos(PITCH) + z1 * Math.sin(PITCH);
  const depth = 7 + z1 * Math.cos(PITCH) - y * Math.sin(PITCH);
  return [(x1 * 7) / depth, (-y1 * 7) / depth];
}

const mix = (a: P3, b: P3, t: number): P3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const foot = (sx: number, sz: number): P3 => [sx * FOOT.x, 0, sz * FOOT.z];
const top = (sx: number, sz: number): P3 => [sx * TOP.x, TALL, sz * TOP.z];

/** The three faces that can be seen, each as four corners, with its light. */
const FACES: readonly { corners: readonly [P3, P3, P3, P3]; light: number }[] = [
  { corners: [top(-1, -1), top(1, -1), top(1, 1), top(-1, 1)], light: 1 },
  { corners: [foot(-1, -1), foot(1, -1), top(1, -1), top(-1, -1)], light: 0.6 },
  { corners: [foot(-1, 1), foot(-1, -1), top(-1, -1), top(-1, 1)], light: 0.3 },
];

function area(c: readonly P3[]): number {
  const p = c.map(project);
  let s = 0;
  p.forEach(([x, y], i) => {
    const [nx, ny] = p[(i + 1) % p.length]!;
    s += x * ny - nx * y;
  });
  return Math.abs(s) / 2;
}

/**
 * `count` grains in the order they turn bright, from one end of the bar to the other. The
 * border between bright and dim is loose, like poured grain, but the count is exact.
 */
export function layGrains(count: number): Grain[] {
  const rnd = random(79); // 79 is gold's atomic number
  const areas = FACES.map((f) => area(f.corners));
  const all = areas.reduce((a, b) => a + b, 0);
  const placed: { p: readonly [number, number]; light: number; along: number }[] = [];
  FACES.forEach((face, i) => {
    const n =
      i === FACES.length - 1 ? count - placed.length : Math.round((count * areas[i]!) / all);
    const [a, b, c, d] = face.corners;
    for (let k = 0; k < n; k++) {
      let u = rnd();
      let v = rnd();
      // One grain in seven lies on an edge, so the shape reads without an outline.
      if (rnd() < 0.14) {
        const side = Math.floor(rnd() * 4);
        if (side === 0) u = rnd() * 0.006;
        else if (side === 1) u = 1 - rnd() * 0.006;
        else if (side === 2) v = rnd() * 0.012;
        else v = 1 - rnd() * 0.012;
      }
      const at = mix(mix(a, b, u), mix(d, c, u), v);
      placed.push({
        p: project(at),
        light: face.light * (0.66 + 0.34 * rnd()),
        along: at[0] + (rnd() - 0.5) * 0.16,
      });
    }
  });
  const corners = FACES.flatMap((f) => f.corners.map(project));
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const left = Math.min(...xs);
  const wide = Math.max(...xs) - left;
  const high = (Math.max(...ys) - Math.min(...ys)) / wide;
  const scale = Math.min(0.98, (BAR_ASPECT * 0.98) / high);
  const padX = (1 - scale) / 2;
  const padY = (BAR_ASPECT - high * scale) / 2;
  const upper = Math.min(...ys);
  return placed
    .sort((m, n) => m.along - n.along)
    .map(({ p, light }) => ({
      x: padX + ((p[0] - left) / wide) * scale,
      y: padY + ((p[1] - upper) / wide) * scale,
      light,
      phase: rnd(),
    }));
}

/** Where the light comes from: the right, a little above, in front. Length 1. */
const LIGHT: P3 = [0.73, -0.31, 0.61];
/** The darker plains of the moon: centre, radius and how much light each takes away. */
const PLAINS: readonly (readonly [number, number, number, number])[] = [
  [0.12, -0.42, 0.27, 0.5],
  [0.42, -0.2, 0.2, 0.45],
  [0.5, 0.12, 0.16, 0.4],
  [-0.2, -0.3, 0.3, 0.45],
  [-0.05, 0.38, 0.22, 0.35],
];

/** `count` grains on a round moon, positions 0..1 of its width. A picture only: it shows no data. */
export function layMoon(count: number): Grain[] {
  const rnd = random(384); // the moon is 384 thousand kilometres away
  return Array.from({ length: count }, () => {
    // One grain in fifteen lies on the rim, so the dark side reads as round.
    const r = rnd() < 1 / 15 ? 0.985 + 0.015 * rnd() : Math.sqrt(rnd());
    const turn = rnd() * 2 * Math.PI;
    const x = r * Math.cos(turn);
    const y = r * Math.sin(turn);
    const facing = x * LIGHT[0] + y * LIGHT[1] + Math.sqrt(1 - r * r) * LIGHT[2];
    let light = Math.max(0, facing) * (0.72 + 0.28 * rnd());
    for (const [px, py, size, takes] of PLAINS) {
      const near = 1 - Math.hypot(x - px, y - py) / size;
      if (near > 0) light *= 1 - takes * Math.min(1, near * 2.5);
    }
    return { x: 0.5 + x * 0.5, y: 0.5 + y * 0.5, light: 0.05 + 0.95 * light, phase: rnd() };
  });
}
