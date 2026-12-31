import type { Option } from "./questions";

// The questions that differ from one body region to the next. A region is only data: adding
// one here adds it to the picker, both capture modes, the shorthand and the preview.
//
// "say" lists other ways to type an option. Wording marked "draft" comes from the common
// framework and still needs the product owner's own terms.

export interface Region {
  id: string;
  label: string; // in the picker
  noun: string; // in a sentence, after the side
  sided: boolean;
  say: string[];
  areas?: string[]; // parts of the region that may name the concern instead
  limb?: "leg" | "foot" | "arm" | "hand"; // where numbness is asked about
  travels?: "leg" | "arm"; // also ask whether pain goes down it
  spots: Option[];
  symptoms: Option[];
  limits: Option[];
  wording: "documented" | "draft";
}

const SWELLING: Option = { id: "swelling", label: "Swelling", say: ["swollen", "swells", "edema", "puffy"] };
const BRUISING: Option = { id: "bruising", label: "Bruising", say: ["bruised", "bruise", "ecchymosis"] };
const STIFFNESS: Option = { id: "stiffness", label: "Stiffness", say: ["stiff"] };
const WEAKNESS: Option = { id: "weakness", label: "Weakness", say: ["weak"] };
const CATCHING: Option = { id: "catching", label: "Catching or locking", wide: true, say: ["catching", "locking", "locks", "catches"] };
const TIGHTNESS: Option = { id: "tightness", label: "Tightness", say: ["tight"] };
const COMMON = [SWELLING, BRUISING, STIFFNESS, WEAKNESS];

const WALKING: Option = { id: "walking", label: "Walking", say: ["walk", "ambulating", "ambulation"] };
const WEIGHT: Option = {
  id: "bearing-weight",
  label: "Bearing weight",
  say: ["weight bearing", "weightbearing", "wb", "bear weight", "weight bear", "weight"],
};
const STAIRS: Option = { id: "stairs", label: "Stairs", hpi: "using stairs", say: ["steps"] };
const STANDING: Option = { id: "standing", label: "Standing", say: ["stand"] };
const SITTING: Option = { id: "sitting", label: "Sitting", say: ["sit"] };
const SLEEPING: Option = { id: "sleeping", label: "Sleeping", say: ["sleep"] };
const LIFTING: Option = { id: "lifting", label: "Lifting", say: ["lift", "carrying", "carry"] };
const GRIPPING: Option = { id: "gripping", label: "Gripping", say: ["grip", "grasping", "grasp"] };
const BENDING: Option = { id: "bending", label: "Bending", say: ["bend", "flexing", "flexion"] };
const STRAIGHTENING: Option = {
  id: "straightening",
  label: "Straightening",
  say: ["straighten", "extending", "extension"],
};
const TWISTING: Option = { id: "twisting", label: "Twisting", say: ["turning", "rotating"] };

export const REGIONS: Region[] = [
  {
    id: "knee",
    label: "Knee",
    noun: "knee",
    sided: true,
    say: ["knee", "knees"],
    limb: "leg",
    wording: "documented",
    spots: [
      { id: "knee-front", label: "Front", hpi: "anterior aspect", say: ["anterior", "kneecap"], text: "front" },
      { id: "knee-inner", label: "Inner side", hpi: "medial aspect", say: ["medial", "inside", "inner"] },
      { id: "knee-outer", label: "Outer side", hpi: "lateral aspect", say: ["lateral", "outside", "outer"] },
      { id: "knee-back", label: "Back", hpi: "posterior aspect", say: ["posterior"], text: "back of the knee" },
    ],
    symptoms: [
      SWELLING,
      { id: "buckling", label: "Buckling", say: ["giving out", "gives out", "buckles", "unstable", "instability"] },
      STIFFNESS,
      BRUISING,
      CATCHING,
    ],
    limits: [WEIGHT, WALKING, STAIRS, BENDING, STRAIGHTENING],
  },
  {
    id: "lumbar",
    label: "Low back",
    noun: "low back",
    sided: false,
    say: ["low back", "lower back", "lumbar", "lumbar spine", "lbp", "back"],
    limb: "leg",
    travels: "leg",
    wording: "documented",
    spots: [
      { id: "lumbar-middle", label: "Middle", hpi: "midline", say: ["midline", "central"] },
      { id: "lumbar-left", label: "Left side", say: ["left", "l"] },
      { id: "lumbar-right", label: "Right side", say: ["right", "r"] },
      { id: "lumbar-buttock", label: "Buttock", say: ["buttocks"] },
    ],
    symptoms: [STIFFNESS, TIGHTNESS, { ...WEAKNESS, label: "Leg weakness", say: ["weakness", "weak"] }],
    limits: [SITTING, STANDING, WALKING, BENDING, LIFTING, SLEEPING],
  },
  {
    id: "shoulder",
    label: "Shoulder",
    noun: "shoulder",
    sided: true,
    say: ["shoulder", "shoulders"],
    limb: "arm",
    wording: "documented",
    spots: [
      { id: "shoulder-front", label: "Front", hpi: "anterior aspect", say: ["anterior"] },
      { id: "shoulder-outer", label: "Outer side", hpi: "lateral aspect", say: ["lateral", "side", "outer", "outside"] },
      { id: "shoulder-back", label: "Back", hpi: "posterior aspect", say: ["posterior"], text: "back of the shoulder" },
      { id: "shoulder-top", label: "Top", hpi: "superior aspect", say: ["superior"] },
    ],
    symptoms: [
      { id: "neck-symptoms", label: "Neck symptoms", wide: true, say: ["neck pain", "neck stiffness"] },
      WEAKNESS,
      STIFFNESS,
      SWELLING,
      CATCHING,
      { id: "loose", label: "Feels loose", hpi: "a feeling of looseness", say: ["loose", "unstable", "instability"] },
    ],
    limits: [
      {
        id: "raising-arm",
        label: "Raising the arm",
        say: ["raising", "raise", "overhead", "lifting arm", "reaching"],
      },
      { id: "carrying", label: "Lifting or carrying", wide: true, say: ["lifting", "lift", "carrying", "carry"] },
      { id: "lying-on-it", label: "Lying on it", hpi: "lying on the affected side", say: ["lying", "sleeping", "sleep", "laying"] },
    ],
  },
  {
    id: "wrist",
    label: "Wrist",
    noun: "wrist",
    sided: true,
    say: ["wrist", "wrists"],
    limb: "hand",
    wording: "documented",
    spots: [
      { id: "wrist-thumb", label: "Thumb side", hpi: "radial aspect", say: ["radial"] },
      { id: "wrist-little", label: "Little finger side", hpi: "ulnar aspect", say: ["ulnar", "pinky side"] },
      { id: "wrist-palm", label: "Palm side", hpi: "volar aspect", say: ["volar", "palmar"] },
      { id: "wrist-back", label: "Back", hpi: "dorsal aspect", say: ["dorsal", "top"], text: "back of the wrist" },
    ],
    symptoms: COMMON,
    limits: [GRIPPING, LIFTING, TWISTING, { id: "pushing-up", label: "Pushing up", say: ["pushing", "push"] }, { id: "typing", label: "Typing", say: ["type"] }],
  },
  {
    id: "hand",
    label: "Hand or fingers",
    noun: "hand",
    sided: true,
    say: ["hand", "hands", "finger", "fingers", "thumb", "index finger", "middle finger", "ring finger", "little finger", "small finger", "pinky"],
    areas: ["finger", "fingers", "thumb", "index finger", "middle finger", "ring finger", "little finger", "small finger", "pinky"],
    limb: "hand",
    wording: "documented",
    spots: [
      { id: "hand-thumb", label: "Thumb", say: [] },
      { id: "hand-index", label: "Index", say: ["index finger"], text: "index finger" },
      { id: "hand-middle", label: "Middle", say: ["middle finger"], text: "middle finger" },
      { id: "hand-ring", label: "Ring", say: ["ring finger"], text: "ring finger" },
      { id: "hand-little", label: "Little", say: ["little finger", "pinky", "small finger"], text: "little finger" },
      { id: "hand-palm", label: "Palm", hpi: "volar aspect", say: ["palmar", "volar"] },
      { id: "hand-back", label: "Back", hpi: "dorsal aspect", say: ["dorsal"], text: "back of the hand" },
    ],
    symptoms: COMMON,
    limits: [
      GRIPPING,
      { id: "bending-finger", label: "Bending a finger", say: ["bending", "bend"] },
      { id: "straightening-finger", label: "Straightening it", say: ["straightening", "straighten"], text: "straightening a finger" },
      { id: "holding", label: "Holding things", say: ["holding", "dropping things"] },
    ],
  },
  {
    id: "foot",
    label: "Foot or ankle",
    noun: "foot or ankle",
    sided: true,
    say: ["foot or ankle", "foot", "feet", "ankle", "ankles", "heel", "toe", "toes", "big toe"],
    areas: ["foot", "feet", "ankle", "ankles", "heel", "toe", "toes", "big toe"],
    limb: "foot",
    wording: "draft",
    spots: [
      { id: "ankle-outer", label: "Outer side", hpi: "lateral aspect", text: "outer side of the foot or ankle", say: ["outer ankle", "lateral", "outer", "outer side", "outside"] },
      { id: "ankle-inner", label: "Inner side", hpi: "medial aspect", text: "inner side of the foot or ankle", say: ["inner ankle", "medial", "inner", "inner side", "inside"] },
      { id: "foot-heel", label: "Heel", say: [] },
      { id: "foot-bottom", label: "Bottom", hpi: "plantar aspect", say: ["sole", "plantar", "arch"], text: "bottom of the foot" },
      { id: "foot-top", label: "Top", hpi: "dorsal aspect", say: ["dorsal"], text: "top of the foot" },
      { id: "foot-toes", label: "Toes", say: ["toe", "big toe"] },
    ],
    symptoms: COMMON,
    limits: [WEIGHT, WALKING, STANDING, STAIRS, { id: "shoes", label: "Wearing shoes", say: ["shoes"] }],
  },
  {
    id: "hip",
    label: "Hip",
    noun: "hip",
    sided: true,
    say: ["hip", "hips"],
    limb: "leg",
    wording: "documented",
    spots: [
      { id: "hip-groin", label: "Groin", say: ["anterior"] },
      { id: "hip-outer", label: "Outer side", hpi: "lateral aspect", say: ["lateral", "outer", "outside", "side"] },
      { id: "hip-buttock", label: "Buttock", say: ["posterior", "buttocks"] },
    ],
    symptoms: [STIFFNESS, WEAKNESS, CATCHING, BRUISING],
    limits: [WALKING, WEIGHT, STAIRS, SITTING, { id: "socks", label: "Socks and shoes", wide: true, say: ["socks", "shoes"], text: "putting on socks and shoes" }, { id: "lying-on-it", label: "Lying on it", hpi: "lying on the affected side", say: ["lying", "laying"] }],
  },
  {
    id: "cervical",
    label: "Neck",
    noun: "neck",
    sided: false,
    say: ["neck", "cervical", "cervical spine", "c spine", "c-spine"],
    limb: "arm",
    travels: "arm",
    wording: "draft",
    spots: [
      { id: "cervical-middle", label: "Middle", hpi: "midline", say: ["midline", "central"] },
      { id: "cervical-left", label: "Left side", say: ["left", "l"] },
      { id: "cervical-right", label: "Right side", say: ["right", "r"] },
    ],
    symptoms: [STIFFNESS, TIGHTNESS, { ...WEAKNESS, label: "Arm weakness", say: ["weakness", "weak"] }, { id: "headache", label: "Headache", say: ["headaches"] }],
    limits: [{ id: "turning-head", label: "Turning the head", say: ["turning", "looking over"] }, { id: "looking", label: "Looking up or down", say: ["looking up", "looking down"] }, SLEEPING, LIFTING],
  },
  {
    id: "elbow",
    label: "Elbow",
    noun: "elbow",
    sided: true,
    say: ["elbow", "elbows"],
    limb: "hand",
    wording: "draft",
    spots: [
      { id: "elbow-outer", label: "Outer side", hpi: "lateral aspect", say: ["lateral", "outer", "outside"] },
      { id: "elbow-inner", label: "Inner side", hpi: "medial aspect", say: ["medial", "inner", "inside"] },
      { id: "elbow-back", label: "Back", hpi: "posterior aspect", say: ["posterior", "tip"], text: "back of the elbow" },
      { id: "elbow-front", label: "Front", hpi: "anterior aspect", say: ["anterior"] },
    ],
    symptoms: COMMON,
    limits: [LIFTING, GRIPPING, BENDING, STRAIGHTENING, TWISTING],
  },
  {
    id: "other",
    label: "Somewhere else",
    noun: "other area",
    sided: true,
    say: [],
    areas: ["ribs", "rib", "head", "chest", "forearm", "upper arm", "thigh", "shin", "calf", "upper back", "face", "nose", "pelvis"],
    wording: "draft",
    spots: [
      { id: "other-front", label: "Front", hpi: "front", say: [] },
      { id: "other-back", label: "Back", hpi: "back", say: [], text: "at the back" },
      { id: "other-side", label: "Side", hpi: "side", say: [] },
    ],
    symptoms: COMMON,
    limits: [WALKING, LIFTING, SLEEPING],
  },
];

export const regionOf = (id: string): Region => {
  const region = REGIONS.find((r) => r.id === id);
  if (!region) throw new Error(`Unknown body region "${id}"`);
  return region;
};
