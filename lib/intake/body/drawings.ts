import type { Symptom } from "../types";

// The body drawings, as data. Each is drawn once, in a box of 300 by 400, and mirrored for the
// other side. Places are named after the body ("inner side"), so a name cannot end up on the
// wrong side of a mirrored drawing. A place is part of the surface where a patient points. It is
// never an anatomical structure, a finding or a diagnosis.

export type Point = [number, number];

// What a tap can land on. "limb" has an open curve down each side, "blob" is closed, and "finger"
// is a line with a width.
export type Outline =
  | { kind: "limb"; left: Point[]; right: Point[] }
  | { kind: "blob"; points: Point[] }
  | { kind: "finger"; points: Point[]; width: number };

// Landmarks that help to find the place. They cannot be pressed.
export type Detail =
  | { kind: "line"; points: Point[]; opacity?: number; width?: number }
  | { kind: "shade"; points: Point[] }
  | { kind: "patch"; points: Point[] }
  | { kind: "dot"; at: Point; radius: number }
  | { kind: "nail"; at: Point };

export interface Zone {
  id: string;
  label: string; // beside the drawing and in the list
  hpi: string; // in the HPI, where {side} is the side of the marker
  at: Point;
  to?: Point; // for a long place, such as a finger, which reaches from "at" to here
  option?: string; // the same place among the choices of "Pain location"
  side?: "left" | "right"; // for drawings that show both sides
  limb?: true; // on the limb that numbness, tingling and radiating pain are asked about
  only?: string[]; // the regions this place belongs to, if not all that use the drawing
}

export interface Source {
  author: string;
  made: string;
  licence: string;
  clinicianReviewed: boolean;
}

export interface Drawing {
  id: string;
  version: number; // raised when a change to the drawing would move a stored position
  label: string;
  on: string; // "the front of the {side} knee"
  halves?: [string, string]; // the same for its left and right half, if each is a leg of its own
  mirror?: "left" | "right"; // the side that shows it mirrored. None: both sides are on it
  edges: [string, string]; // what is at the left and the right of it, before mirroring
  whole?: true; // ends within the box, such as a leg with its foot
  outline: Outline[];
  details: Detail[];
  zones: Zone[];
  source: Source;
}

export const SYMPTOMS: Record<Symptom, string> = {
  pain: "Pain",
  swelling: "Swelling",
  bruising: "Bruising",
  numbness: "Numbness",
  tingling: "Tingling",
};

const ORIGINAL: Source = {
  author: "Drawn in code for OrthoIntake by Claude, without tracing or copying another illustration",
  made: "2026-12-31",
  licence: "Original work with no third-party material, under the terms of this repository",
  clinicianReviewed: false,
};

const line = (points: Point[], opacity = 0.55, width = 1.6): Detail => ({ kind: "line", points, opacity, width });
const shade = (points: Point[]): Detail => ({ kind: "shade", points });
const flip = (points: Point[]): Point[] => points.map(([x, y]) => [300 - x, y]);
const flipped = (details: Detail[]): Detail[] =>
  details.map((d) => ("points" in d ? { ...d, points: flip(d.points) } : { ...d, at: flip([d.at])[0] }));

// ---- Knee. The inner side is on the left, as on a left knee seen from the front.

const KNEE_FRONT: Drawing = {
  id: "knee-front",
  version: 1,
  label: "Front",
  on: "the front of the {side} knee",
  mirror: "right",
  edges: ["Inner side", "Outer side"],
  outline: [
    {
      kind: "limb",
      left: [[70, -10], [72, 50], [78, 100], [80, 140], [88, 172], [94, 200], [92, 226], [98, 252], [98, 290], [102, 340], [110, 410]],
      right: [[228, -10], [224, 50], [216, 100], [208, 145], [202, 175], [204, 204], [200, 230], [206, 256], [214, 300], [208, 350], [194, 410]],
    },
  ],
  details: [
    shade([[84, 110], [104, 120], [118, 150], [112, 172], [96, 170]]),
    shade([[208, 120], [198, 150], [190, 165], [196, 130]]),
    shade([[196, 262], [208, 300], [202, 350], [188, 400], [184, 340]]),
    { kind: "patch", points: [[150, 162], [176, 170], [182, 192], [170, 216], [150, 226], [130, 216], [118, 192], [124, 170]] },
    line([[138, 226], [142, 250], [144, 268]]),
    line([[162, 226], [158, 250], [156, 268]]),
    line([[138, 272], [150, 280], [162, 272]], 0.7),
    line([[116, 120], [122, 146], [136, 162]], 0.4),
    line([[190, 112], [182, 146], [168, 162]], 0.4),
    line([[150, 284], [146, 340], [142, 400]], 0.35),
    line([[104, 214], [112, 232], [128, 240]], 0.4),
    line([[192, 216], [184, 232], [172, 240]], 0.4),
  ],
  zones: [
    { id: "kneecap", label: "Kneecap area", hpi: "the anterior aspect of the {side} knee", at: [150, 194], option: "knee-front", limb: true },
    { id: "above", label: "Above the kneecap", hpi: "the area above the {side} kneecap", at: [150, 118], limb: true },
    { id: "below", label: "Below the kneecap", hpi: "the area below the {side} kneecap", at: [150, 262], limb: true },
    { id: "inner", label: "Inner side", hpi: "the medial aspect of the {side} knee", at: [104, 206], option: "knee-inner", limb: true },
    { id: "outer", label: "Outer side", hpi: "the lateral aspect of the {side} knee", at: [196, 206], option: "knee-outer", limb: true },
    { id: "thigh", label: "Front of the thigh", hpi: "the anterior {side} thigh", at: [150, 34], limb: true, only: [] },
    { id: "shin", label: "Shin", hpi: "the {side} shin", at: [150, 330], to: [150, 390], limb: true, only: [] },
  ],
  source: ORIGINAL,
};

const KNEE_BACK: Drawing = {
  id: "knee-back",
  version: 1,
  label: "Back",
  on: "the back of the {side} knee",
  mirror: "left",
  edges: ["Inner side", "Outer side"],
  outline: [
    {
      kind: "limb",
      left: [[70, -10], [74, 60], [82, 120], [92, 170], [96, 200], [90, 230], [82, 270], [80, 310], [90, 360], [106, 410]],
      right: [[228, -10], [222, 60], [212, 120], [204, 170], [202, 200], [208, 230], [218, 272], [216, 320], [206, 365], [192, 410]],
    },
  ],
  details: [
    shade([[150, 160], [176, 190], [172, 226], [150, 246], [128, 226], [124, 190]]),
    line([[98, 204], [126, 212], [172, 212], [200, 203]], 0.75),
    line([[112, 40], [116, 110], [122, 170], [112, 206]], 0.5),
    line([[186, 40], [184, 110], [178, 170], [190, 206]], 0.5),
    line([[128, 238], [140, 280], [148, 330], [150, 370]], 0.5),
    line([[176, 238], [166, 280], [154, 330]], 0.4),
    line([[150, -10], [150, 60], [148, 110]], 0.3),
  ],
  zones: [
    { id: "back", label: "Back of the knee", hpi: "the posterior aspect of the {side} knee", at: [150, 206], option: "knee-back", limb: true },
    { id: "back-inner", label: "Back, inner side", hpi: "the posteromedial aspect of the {side} knee", at: [106, 206], limb: true },
    { id: "back-outer", label: "Back, outer side", hpi: "the posterolateral aspect of the {side} knee", at: [194, 206], limb: true },
    { id: "calf", label: "Upper calf", hpi: "the upper {side} calf", at: [150, 290], to: [150, 390], limb: true, only: [] },
    { id: "thigh-back", label: "Back of the thigh", hpi: "the posterior {side} thigh", at: [150, 20], to: [150, 120], limb: true, only: [] },
  ],
  source: ORIGINAL,
};

const KNEE_SIDE: Pick<Drawing, "version" | "edges" | "outline" | "details" | "source"> = {
  version: 1,
  edges: ["Front", "Back"],
  outline: [
    {
      kind: "limb",
      left: [[78, -10], [80, 60], [84, 110], [84, 140], [74, 168], [70, 190], [78, 214], [92, 232], [94, 256], [100, 300], [108, 350], [118, 410]],
      right: [[232, -10], [226, 60], [214, 120], [200, 170], [196, 200], [204, 226], [222, 264], [228, 304], [212, 360], [190, 410]],
    },
  ],
  details: [
    shade([[214, 250], [226, 300], [208, 356], [190, 390], [196, 320]]),
    { kind: "patch", points: [[82, 164], [96, 168], [100, 190], [94, 212], [82, 214], [74, 192]] },
    line([[92, 216], [98, 240], [98, 258]], 0.6),
    line([[196, 200], [170, 206], [150, 204]], 0.6),
    line([[200, 60], [190, 120], [182, 180]], 0.45),
    line([[112, 120], [124, 160], [120, 196]], 0.4),
    line([[150, 240], [158, 300], [156, 370]], 0.35),
  ],
  source: ORIGINAL,
};
const kneeSide = (id: "inner" | "outer", label: string, medial: string, mirror: "left" | "right"): Drawing => ({
  ...KNEE_SIDE,
  id: `knee-${id}`,
  label,
  mirror,
  on: `the ${id} side of the {side} knee`,
  zones: [
    { id, label, hpi: `the ${medial} aspect of the {side} knee`, at: [142, 204], option: `knee-${id}`, limb: true },
    { id: "kneecap", label: "Kneecap area", hpi: "the anterior aspect of the {side} knee", at: [86, 190], option: "knee-front", limb: true },
    { id: "back", label: "Back of the knee", hpi: "the posterior aspect of the {side} knee", at: [188, 206], option: "knee-back", limb: true },
    { id: `below-${id}`, label: `Below the knee, ${id} side`, hpi: `the ${medial} aspect of the {side} lower leg, below the knee`, at: [146, 286], to: [156, 380], limb: true, only: [] },
    { id: `thigh-${id}`, label: `Thigh, ${id} side`, hpi: `the ${medial} {side} thigh`, at: [152, 20], to: [152, 124], limb: true, only: [] },
  ],
});

// ---- Shoulder. The neck is on the left, as on a left shoulder seen from the front.

const TORSO: Outline[] = [
  {
    kind: "blob",
    points: [[-70, 40], [-20, 30], [36, 20], [46, 52], [74, 82], [128, 96], [178, 104], [218, 124], [242, 162], [250, 214], [244, 270], [238, 330], [236, 420], [172, 420], [168, 340], [160, 288], [148, 262], [142, 300], [138, 420], [-70, 420]],
  },
];
const SHOULDER_FRONT: Drawing = {
  id: "shoulder-front",
  version: 1,
  label: "Front",
  on: "the front of the {side} shoulder",
  mirror: "right",
  edges: ["Toward the neck", "Outer side"],
  outline: TORSO,
  details: [
    line([[8, 92], [60, 100], [120, 104], [182, 110]], 0.75),
    line([[8, 108], [60, 112], [110, 118]], 0.4),
    line([[148, 264], [164, 226], [170, 180], [156, 130]], 0.5),
    line([[20, 300], [70, 306], [120, 290], [150, 262]], 0.5),
    shade([[176, 120], [226, 146], [240, 200], [226, 250], [206, 200]]),
    line([[6, 110], [4, 240], [6, 400]], 0.35),
    line([[206, 262], [200, 330], [204, 410]], 0.35),
  ],
  zones: [
    { id: "front", label: "Front of the shoulder", hpi: "the anterior aspect of the {side} shoulder", at: [178, 172], option: "shoulder-front" },
    { id: "top", label: "Top of the shoulder", hpi: "the superior aspect of the {side} shoulder", at: [170, 112], option: "shoulder-top" },
    { id: "outer", label: "Outer side", hpi: "the lateral aspect of the {side} shoulder", at: [234, 190], option: "shoulder-outer" },
    { id: "collarbone", label: "Collarbone area", hpi: "the area of the {side} collarbone", at: [80, 108] },
    { id: "chest", label: "Chest", hpi: "the {side} side of the chest", at: [76, 210], to: [60, 380], only: [] },
    { id: "neck", label: "Side of the neck", hpi: "the {side} side of the neck", at: [22, 50], only: [] },
    { id: "upper-arm", label: "Upper arm", hpi: "the {side} upper arm", at: [208, 300], to: [206, 390], limb: true, only: [] },
  ],
  source: ORIGINAL,
};
const SHOULDER_BACK: Drawing = {
  ...SHOULDER_FRONT,
  id: "shoulder-back",
  label: "Back",
  on: "the back of the {side} shoulder",
  mirror: "left",
  edges: ["Toward the spine", "Outer side"],
  details: [
    line([[92, 150], [140, 136], [196, 126]], 0.7),
    line([[92, 150], [84, 200], [96, 252], [118, 274]], 0.6),
    line([[118, 274], [142, 240], [158, 200]], 0.35),
    shade([[96, 158], [150, 146], [154, 200], [120, 264], [96, 240]]),
    line([[4, 60], [2, 200], [4, 400]], 0.5),
    line([[162, 270], [176, 236], [196, 214]], 0.45),
    line([[206, 262], [200, 330], [204, 410]], 0.35),
  ],
  zones: [
    { id: "back", label: "Back of the shoulder", hpi: "the posterior aspect of the {side} shoulder", at: [188, 176], option: "shoulder-back" },
    { id: "blade", label: "Shoulder blade area", hpi: "the area of the {side} shoulder blade", at: [118, 204] },
    { id: "top", label: "Top of the shoulder", hpi: "the superior aspect of the {side} shoulder", at: [160, 110], option: "shoulder-top" },
    { id: "outer", label: "Outer side", hpi: "the lateral aspect of the {side} shoulder", at: [236, 194], option: "shoulder-outer" },
    { id: "neck", label: "Back of the neck", hpi: "the {side} side of the back of the neck", at: [22, 50], only: [] },
    { id: "between", label: "Beside the spine", hpi: "the upper back, {side} of the spine", at: [30, 160], to: [24, 380], only: [] },
    { id: "upper-arm", label: "Upper arm", hpi: "the {side} upper arm", at: [208, 300], to: [206, 390], limb: true, only: [] },
  ],
};
// The whole arm from the front with the palm forward, for symptoms that travel.
const ARM: Drawing = {
  id: "shoulder-arm",
  version: 1,
  whole: true,
  label: "Whole arm",
  on: "the {side} arm",
  mirror: "right",
  edges: ["Inner side", "Outer side"],
  outline: [
    { kind: "finger", points: [[150, 322], [144, 356], [140, 380]], width: 12 },
    { kind: "finger", points: [[158, 324], [156, 362], [154, 388]], width: 12 },
    { kind: "finger", points: [[167, 324], [168, 364], [168, 391]], width: 12 },
    { kind: "finger", points: [[176, 322], [180, 360], [181, 384]], width: 12 },
    { kind: "finger", points: [[180, 306], [194, 326], [202, 346]], width: 13 },
    {
      kind: "blob",
      points: [[96, 28], [132, 14], [166, 22], [186, 50], [190, 92], [184, 134], [184, 166], [188, 200], [184, 244], [178, 282], [186, 306], [184, 330], [164, 338], [146, 330], [146, 302], [148, 280], [138, 240], [132, 200], [134, 166], [128, 128], [116, 92], [98, 76]],
    },
  ],
  details: [
    line([[134, 170], [158, 176], [182, 168]], 0.6),
    line([[150, 286], [164, 290], [178, 285]], 0.6),
    line([[152, 96], [158, 130], [156, 162]], 0.35),
    line([[160, 186], [162, 230], [162, 276]], 0.3),
    line([[118, 88], [136, 72], [146, 46]], 0.45),
    line([[178, 300], [170, 314], [172, 330]], 0.45),
  ],
  zones: [
    { id: "arm-shoulder", label: "Shoulder", hpi: "the {side} shoulder", at: [146, 44] },
    { id: "arm-upper", label: "Upper arm", hpi: "the {side} upper arm", at: [154, 100], to: [158, 136], limb: true, only: [] },
    { id: "arm-elbow", label: "Front of the elbow", hpi: "the front of the {side} elbow", at: [160, 174], limb: true, only: [] },
    { id: "arm-forearm", label: "Forearm", hpi: "the {side} forearm", at: [162, 212], to: [162, 262], limb: true, only: [] },
    { id: "arm-hand", label: "Hand", hpi: "the {side} hand", at: [166, 312], limb: true, only: [] },
    { id: "arm-fingers", label: "Fingers", hpi: "the fingers of the {side} hand", at: [160, 372], limb: true, only: [] },
    { id: "arm-thumb", label: "Thumb", hpi: "the {side} thumb", at: [200, 342], limb: true, only: [] },
  ],
  source: ORIGINAL,
};

// ---- Low back, seen from behind: the patient's left is on the left.

const LOW_BACK: Drawing = {
  id: "lumbar-back",
  version: 1,
  label: "Low back",
  on: "the low back",
  edges: ["Patient’s left", "Patient’s right"],
  outline: [
    {
      kind: "limb",
      left: [[56, -10], [60, 50], [70, 110], [72, 150], [58, 200], [46, 250], [44, 300], [52, 350], [58, 410]],
      right: [[244, -10], [240, 50], [230, 110], [228, 150], [242, 200], [254, 250], [256, 300], [248, 350], [242, 410]],
    },
  ],
  details: [
    shade([[118, 20], [134, 20], [138, 170], [122, 150]]),
    shade([[182, 20], [166, 20], [162, 170], [178, 150]]),
    line([[150, -10], [150, 80], [150, 196]], 0.6),
    line([[64, 192], [92, 176], [124, 196]], 0.6),
    line([[236, 192], [208, 176], [176, 196]], 0.6),
    line([[150, 232], [149, 290], [150, 352]], 0.8, 2),
    line([[58, 352], [96, 376], [140, 366], [150, 352]], 0.6),
    line([[242, 352], [204, 376], [160, 366], [150, 352]], 0.6),
    { kind: "dot", at: [128, 212], radius: 4 },
    { kind: "dot", at: [172, 212], radius: 4 },
  ],
  zones: [
    { id: "middle", label: "Middle of the low back", hpi: "the midline of the low back", at: [150, 80], to: [150, 176], option: "lumbar-middle" },
    { id: "left", label: "Left side of the low back", hpi: "the left side of the low back", at: [98, 80], to: [98, 170], option: "lumbar-left", side: "left" },
    { id: "right", label: "Right side of the low back", hpi: "the right side of the low back", at: [202, 80], to: [202, 170], option: "lumbar-right", side: "right" },
    { id: "tailbone", label: "Tailbone area", hpi: "the area of the tailbone", at: [150, 222] },
    { id: "left-buttock", label: "Left buttock", hpi: "the left buttock", at: [98, 270], to: [98, 320], option: "lumbar-buttock", side: "left" },
    { id: "right-buttock", label: "Right buttock", hpi: "the right buttock", at: [202, 270], to: [202, 320], option: "lumbar-buttock", side: "right" },
    { id: "mid-back", label: "Above the low back", hpi: "the area above the low back", at: [90, 8], to: [210, 8], only: [] },
  ],
  source: ORIGINAL,
};

const LEG_LEFT: Point[] = [[100, -10], [96, 14], [90, 44], [88, 80], [92, 130], [102, 180], [104, 206], [100, 240], [104, 280], [112, 330], [114, 356], [106, 378], [120, 392]];
const LEG_RIGHT: Point[] = [[150, -10], [150, 40], [149, 80], [146, 130], [140, 180], [140, 206], [144, 236], [142, 280], [134, 330], [132, 356], [136, 380], [128, 392]];
const LEGS: Outline[] = [
  { kind: "limb", left: LEG_LEFT, right: LEG_RIGHT },
  { kind: "limb", left: flip(LEG_RIGHT), right: flip(LEG_LEFT) },
];
const LEG_BACK: Detail[] = [
  line([[92, 74], [116, 86], [148, 78]], 0.6),
  line([[104, 204], [122, 208], [140, 204]], 0.6),
  line([[120, 90], [122, 150], [118, 198]], 0.35),
  line([[112, 226], [122, 270], [124, 300]], 0.4),
  line([[118, 320], [122, 350], [120, 376]], 0.4),
];
const LEG_FRONT: Detail[] = [
  { kind: "patch", points: [[122, 188], [133, 194], [133, 210], [122, 218], [111, 210], [111, 194]] },
  line([[98, 30], [120, 60], [148, 84]], 0.5),
  line([[112, 96], [116, 140], [120, 180]], 0.3),
  line([[126, 226], [126, 280], [122, 330]], 0.45),
  line([[114, 356], [122, 360], [132, 356]], 0.5),
];
// One entry for each leg, so that the side is part of the name.
const eachLeg = (left: number, zones: Array<[id: string, label: string, hpi: string, x: number, y: number, toY?: number, option?: string]>): Zone[] =>
  zones.flatMap(([id, label, hpi, x, y, toY, option]) =>
    (["left", "right"] as const).map((side): Zone => ({
      id: `${side}-${id}`,
      label: `${side === "left" ? "Left" : "Right"} ${label}`,
      hpi: hpi.replace("{side}", side),
      at: [(side === "left") === Boolean(left) ? x : 300 - x, y],
      ...(toY ? { to: [(side === "left") === Boolean(left) ? x : 300 - x, toY] as Point } : {}),
      side,
      ...(option ? { option } : { limb: true, only: [] }),
    })),
  );
const LEGS_BACK: Drawing = {
  id: "lumbar-legs-back",
  version: 1,
  label: "Back of legs",
  on: "the back of the legs",
  halves: ["the back of the left leg", "the back of the right leg"],
  edges: ["Patient’s left", "Patient’s right"],
  whole: true,
  outline: LEGS,
  details: [...LEG_BACK, ...flipped(LEG_BACK), line([[150, -10], [150, 20], [150, 70]], 0.8, 2)],
  zones: eachLeg(1, [
    ["buttock", "buttock", "the {side} buttock", 120, 10, 46, "lumbar-buttock"],
    ["thigh-back", "back of the thigh", "the posterior {side} thigh", 118, 116, 164],
    ["knee-back", "back of the knee", "the back of the {side} knee", 122, 204],
    ["calf", "calf", "the {side} calf", 122, 244, 310],
    ["heel", "heel", "the {side} heel", 121, 376],
  ]),
  source: ORIGINAL,
};
// Seen from the front, so the patient's left is on the right.
const LEGS_FRONT: Drawing = {
  id: "lumbar-legs-front",
  version: 1,
  label: "Front of legs",
  on: "the front of the legs",
  halves: ["the front of the right leg", "the front of the left leg"],
  edges: ["Patient’s right", "Patient’s left"],
  whole: true,
  outline: LEGS,
  details: [...LEG_FRONT, ...flipped(LEG_FRONT), line([[150, 60], [150, 76], [150, 90]], 0.6)],
  zones: eachLeg(0, [
    ["groin", "groin", "the {side} groin", 138, 50],
    ["thigh-front", "front of the thigh", "the anterior {side} thigh", 118, 110, 160],
    ["knee-front", "front of the knee", "the front of the {side} knee", 122, 204],
    ["shin", "shin", "the {side} shin", 122, 244, 320],
    ["foot", "foot", "the {side} foot", 121, 376],
  ]),
  source: ORIGINAL,
};

// ---- Hand and wrist, with the thumb on the left: a left palm, or the back of a right hand. The fingers come first, so that the palm is drawn over their ends.

const HAND: Outline[] = [
  { kind: "finger", points: [[104, 188], [96, 130], [92, 72]], width: 36 },
  { kind: "finger", points: [[136, 178], [134, 108], [132, 40]], width: 37 },
  { kind: "finger", points: [[168, 182], [172, 116], [175, 52]], width: 35 },
  { kind: "finger", points: [[196, 198], [208, 146], [214, 96]], width: 30 },
  { kind: "finger", points: [[84, 262], [52, 226], [30, 184]], width: 38 },
  {
    kind: "blob",
    points: [[84, 196], [104, 184], [136, 176], [168, 180], [200, 192], [212, 226], [208, 268], [196, 300], [192, 326], [196, 370], [202, 420], [98, 420], [104, 370], [106, 326], [90, 292], [80, 250]],
  },
];
const FINGERS: Zone[] = [
  { id: "thumb", label: "Thumb", hpi: "the {side} thumb", at: [64, 240], to: [31, 186], option: "hand-thumb", limb: true, only: ["hand"] },
  { id: "index", label: "Index finger", hpi: "the {side} index finger", at: [98, 150], to: [92, 66], option: "hand-index", limb: true, only: ["hand"] },
  { id: "middle", label: "Middle finger", hpi: "the {side} middle finger", at: [135, 144], to: [132, 40], option: "hand-middle", limb: true, only: ["hand"] },
  { id: "ring", label: "Ring finger", hpi: "the {side} ring finger", at: [171, 148], to: [175, 50], option: "hand-ring", limb: true, only: ["hand"] },
  { id: "little", label: "Little finger", hpi: "the {side} little finger", at: [204, 162], to: [214, 96], option: "hand-little", limb: true, only: ["hand"] },
];
const EDGES_OF_WRIST: Zone[] = [
  { id: "thumb-base", label: "Base of the thumb", hpi: "the base of the {side} thumb", at: [100, 240], to: [110, 284], limb: true, only: ["hand"] },
  { id: "little-side", label: "Little finger side of the hand", hpi: "the ulnar side of the {side} hand", at: [202, 226], to: [194, 284], limb: true, only: ["hand"] },
  { id: "wrist-thumb", label: "Wrist, thumb side", hpi: "the radial aspect of the {side} wrist", at: [112, 326], option: "wrist-thumb", limb: true, only: ["wrist"] },
  { id: "wrist-little", label: "Wrist, little finger side", hpi: "the ulnar aspect of the {side} wrist", at: [188, 326], option: "wrist-little", limb: true, only: ["wrist"] },
  { id: "forearm", label: "Forearm", hpi: "the {side} forearm", at: [150, 388], only: [] },
];
const HAND_BACK: Drawing = {
  id: "hand-back",
  version: 1,
  label: "Back of hand",
  on: "the back of the {side} hand and wrist",
  mirror: "left",
  edges: ["Thumb side", "Little finger side"],
  outline: HAND,
  details: [
    ...([[92, 66], [132, 34], [175, 46], [214, 91]] as Point[]).map((at): Detail => ({ kind: "nail", at })),
    ...([[105, 190], [136, 178], [168, 182], [196, 198]] as Point[]).flatMap(([x, y]) => [
      line([[x - 10, y + 4], [x, y - 3], [x + 10, y + 4]], 0.6),
      line([[x, y + 14], [x * 0.8 + 30, y * 0.5 + 145]], 0.3),
    ]),
    ...([[96, 130], [134, 108], [172, 116], [208, 146]] as Point[]).map(([x, y]) => line([[x - 9, y - 3], [x, y - 6], [x + 9, y - 3]], 0.5)),
    line([[108, 326], [150, 320], [192, 326]], 0.55),
    { kind: "dot", at: [186, 334], radius: 4 },
  ],
  zones: [
    { id: "wrist-back", label: "Back of the wrist", hpi: "the dorsal aspect of the {side} wrist", at: [150, 326], option: "wrist-back", limb: true, only: ["wrist"] },
    { id: "hand-back", label: "Back of the hand", hpi: "the dorsal aspect of the {side} hand", at: [150, 236], to: [150, 278], option: "hand-back", limb: true, only: ["hand"] },
    ...EDGES_OF_WRIST,
    ...FINGERS,
  ],
  source: ORIGINAL,
};
const HAND_PALM: Drawing = {
  ...HAND_BACK,
  id: "hand-palm",
  label: "Palm",
  on: "the palm side of the {side} hand and wrist",
  mirror: "right",
  details: [
    shade([[92, 220], [118, 232], [132, 270], [116, 302], [94, 284]]),
    shade([[196, 226], [206, 262], [190, 296], [178, 270]]),
    line([[112, 204], [126, 232], [136, 268], [128, 304]], 0.65),
    line([[104, 222], [142, 214], [176, 222], [196, 238]], 0.55),
    line([[122, 206], [158, 204], [200, 214]], 0.55),
    line([[106, 322], [150, 328], [192, 322]], 0.75),
    line([[107, 332], [150, 338], [191, 332]], 0.5),
    ...([[96, 130], [134, 108], [172, 116], [208, 146]] as Point[]).flatMap(([x, y]) => [
      line([[x - 13, y], [x + 13, y - 1]], 0.5),
      line([[x - 13, y + 38], [x + 14, y + 36]], 0.45),
    ]),
  ],
  zones: [
    { id: "wrist-palm", label: "Palm side of the wrist", hpi: "the volar aspect of the {side} wrist", at: [150, 326], option: "wrist-palm", limb: true, only: ["wrist"] },
    { id: "palm", label: "Palm", hpi: "the volar aspect of the {side} hand", at: [150, 236], to: [150, 278], option: "hand-palm", limb: true, only: ["hand"] },
    ...EDGES_OF_WRIST,
    ...FINGERS,
  ],
};

export const DRAWINGS: Drawing[] = [
  KNEE_FRONT,
  KNEE_BACK,
  kneeSide("inner", "Inner side", "medial", "left"),
  kneeSide("outer", "Outer side", "lateral", "right"),
  SHOULDER_FRONT,
  SHOULDER_BACK,
  ARM,
  LOW_BACK,
  LEGS_BACK,
  LEGS_FRONT,
  HAND_BACK,
  HAND_PALM,
];

const BY_REGION: Record<string, string[]> = {
  knee: ["knee-front", "knee-back", "knee-inner", "knee-outer"],
  shoulder: ["shoulder-front", "shoulder-back", "shoulder-arm"],
  lumbar: ["lumbar-back", "lumbar-legs-back", "lumbar-legs-front"],
  wrist: ["hand-back", "hand-palm"],
  hand: ["hand-back", "hand-palm"],
};
// None for a region without drawings. Its location is recorded with the buttons.
export const drawingsFor = (region: string): Drawing[] => (BY_REGION[region] ?? []).map(drawingOf);

export function drawingOf(id: string): Drawing {
  const found = DRAWINGS.find((d) => d.id === id);
  if (!found) throw new Error(`No drawing ${id}`);
  return found;
}
