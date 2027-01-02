import type { Point } from "./drawings";

// Where the words beside the markers stand, so that no label covers another label or a marker.

export interface LabelBox {
  x: number; // left edge
  y: number; // top edge
  width: number;
  height: number;
  moved: boolean; // no longer right beside its marker, so a line leads to it
}
interface Wanted {
  at: Point;
  width: number;
  height: number;
}
const GAP = 3;

// "marks" are all markers on the drawing and "room" is what can be seen: left, top, right, bottom.
export function placeLabels(labels: Wanted[], marks: Point[], room: [number, number, number, number], radius = 12): LabelBox[] {
  const placed: LabelBox[] = [];
  const shared = (a: Omit<LabelBox, "moved">, b: Omit<LabelBox, "moved">) =>
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) + GAP) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) + GAP);
  for (const { at: [x, y], width, height } of labels) {
    const beside = radius + 8;
    const outward = x > (room[0] + room[2]) / 2 ? [x + beside, x - beside - width] : [x - beside - width, x + beside];
    let best: LabelBox | undefined;
    let least = Infinity;
    for (let step = 0; step < 24 && least > 0; step++) {
      const down = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * (height / 2);
      for (const left of [...outward, x - width / 2]) {
        if (left === x - width / 2 && Math.abs(down) < height / 2 + beside) continue; // would cover its own marker
        const box = {
          x: Math.min(Math.max(left, room[0]), room[2] - width),
          y: Math.min(Math.max(y + down - height / 2, room[1]), room[3] - height),
          width,
          height,
        };
        const covered =
          marks.reduce((sum, [a, b]) => sum + shared(box, { x: a - radius, y: b - radius, width: radius * 2, height: radius * 2 }), 0) +
          placed.reduce((sum, other) => sum + shared(box, other), 0);
        if (covered < least) {
          least = covered;
          best = { ...box, moved: Math.abs(box.y + height / 2 - y) > height * 0.75 };
        }
        if (!covered) break;
      }
    }
    placed.push(best!);
  }
  return placed;
}
