import { expect, it } from "vitest";
import { placeLabels } from "@/lib/intake/body/labels";
import type { Point } from "@/lib/intake/body/drawings";

const ROOM: [number, number, number, number] = [-46, 0, 346, 400];
const over = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

it("puts labels beside their markers, clear of each other and of every marker", () => {
  for (const marks of [[[95, 100], [133, 80], [170, 90], [210, 120]], [[150, 200], [150, 215], [150, 230]], [[10, 10], [290, 390]]] as Point[][])
    for (const width of [60, 110]) {
      const boxes = placeLabels(marks.map((at) => ({ at, width, height: 18 })), marks, ROOM);
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) expect(over(a, b)).toBe(false);
        for (const [x, y] of marks) expect(over(a, { x: x - 12, y: y - 12, width: 24, height: 24 })).toBe(false);
        expect(a.x >= ROOM[0] && a.x + a.width <= ROOM[2] && a.y >= ROOM[1] && a.y + a.height <= ROOM[3]).toBe(true);
      }
    }
});

it("always places a label, even where there is no free room", () => {
  const marks: Point[] = Array.from({ length: 30 }, (_, i) => [150 + (i % 5), 200 + i]);
  expect(placeLabels(marks.map((at) => ({ at, width: 200, height: 40 })), marks, ROOM)).toHaveLength(30);
});
