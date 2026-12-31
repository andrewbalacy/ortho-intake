import type { Drawing, Outline, Point, Zone } from "./drawings";

// The box of every drawing. Positions are stored as parts of it (0 to 1) and before mirroring,
// so they mean the same place on any screen and on either side of the body.
export const BOX: Point = [300, 400];
export const toBox = ([x, y]: Point): Point => [x * BOX[0], y * BOX[1]];
export const fromBox = ([x, y]: Point): Point => [Math.round((x / BOX[0]) * 1000) / 1000, Math.round((y / BOX[1]) * 1000) / 1000];

export const isMirrored = (drawing: Drawing, side: string | undefined) => Boolean(drawing.mirror) && drawing.mirror === side;
export const mirrorX = (x: number, mirrored: boolean) => (mirrored ? BOX[0] - x : x);

// A smooth curve through the points, as four control points for each piece.
function pieces(points: Point[], closed: boolean): Point[][] {
  const n = points.length;
  const at = (i: number) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  return Array.from({ length: closed ? n : n - 1 }, (_, i) => {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return [b, [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6], c];
  });
}
const text = (p: Point) => p.map((n) => Math.round(n * 10) / 10).join(",");

export function curve(points: Point[], closed = false): string {
  const parts = pieces(points, closed).map(([, p, q, r]) => `C${text(p)} ${text(q)} ${text(r)}`);
  return `M${text(points[0])}${parts.join("")}${closed ? "Z" : ""}`;
}
export function outlinePath(o: Outline): string {
  if (o.kind === "limb") return `${curve(o.left)}L${curve([...o.right].reverse()).slice(1)}Z`;
  return curve(o.points, o.kind === "blob");
}

const flat = (points: Point[], closed = false): Point[] =>
  pieces(points, closed).flatMap(([a, b, c, d]) =>
    [0, 0.2, 0.4, 0.6, 0.8, 1].map((t): Point => {
      const u = 1 - t;
      const mix = (i: 0 | 1) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i];
      return [mix(0), mix(1)];
    }),
  );

function within(loop: Point[], [x, y]: Point): boolean {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [[ax, ay], [bx, by]] = [loop[i], loop[j]];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}
function awayFrom([a, b]: Point[], [x, y]: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

// Whether a point is on the body and in the box. The body can go on beside it.
export const isOnBody = (drawing: Drawing, at: Point): boolean =>
  at.every((n, i) => n >= 0 && n <= BOX[i]) &&
  drawing.outline.some((o) => {
    if (o.kind === "limb") return within([...flat(o.left), ...flat([...o.right].reverse())], at);
    if (o.kind === "blob") return within(flat(o.points, true), at);
    const line = flat(o.points);
    return line.slice(1).some((p, i) => awayFrom([line[i], p], at) <= o.width / 2);
  });

// The same point, or the closest one on the body for a fingertip that is just beside it.
export function nearBody(drawing: Drawing, at: Point): Point | undefined {
  if (isOnBody(drawing, at)) return at;
  for (let r = 2; r <= 14; r += 2)
    for (let a = 0; a < 16; a++) {
      const p: Point = [at[0] + r * Math.cos((a * Math.PI) / 8), at[1] + r * Math.sin((a * Math.PI) / 8)];
      if (isOnBody(drawing, p)) return p;
    }
  return undefined;
}

export const middleOf = ({ at, to = at }: Zone): Point => [(at[0] + to[0]) / 2, (at[1] + to[1]) / 2];
export const distanceTo = (zone: Zone, at: Point): number => awayFrom([zone.at, zone.to ?? zone.at], at);
export const nearestZones = (drawing: Drawing, at: Point): Zone[] =>
  [...drawing.zones].sort((a, b) => distanceTo(a, at) - distanceTo(b, at));

// The names to offer for a point: one if it is clearly there, or two near a border, where only
// the person who saw the patient point can tell.
const BORDER = 10;
export function offerZones(drawing: Drawing, at: Point): Zone[] {
  const [first, second] = nearestZones(drawing, at);
  return second && distanceTo(second, at) - distanceTo(first, at) < BORDER ? [first, second] : [first];
}
