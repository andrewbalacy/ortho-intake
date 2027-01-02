import {
  Activity,
  Ambulance,
  Check,
  CircleHelp,
  ClipboardCheck,
  Crosshair,
  Ellipsis,
  History,
  Keyboard,
  Lock,
  Pencil,
  Link2,
  Minus,
  PersonStanding,
  Pointer,
  Pill,
  Plus,
  Undo2,
  RotateCcw,
  BedDouble,
  Bone,
  CalendarDays,
  ChartGantt,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleMinus,
  CircleSlash,
  TextQuote,
  ClipboardList,
  Code,
  Copy,
  FileCheck,
  FlaskConical,
  Info,
  Maximize2,
  Minimize2,
  Moon,
  NotebookPen,
  NotebookText,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldAlert,
  Stethoscope,
  Sun,
  Video,
  House,
  ListFilter,
  Database,
  Workflow,
  Server,
  LayoutPanelLeft,
  TriangleAlert,
  User,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { ResourceType, StatusKind } from "@/lib/chart/chart";

const ICONS = {
  visit: PersonStanding,
  point: Pointer,
  event: Zap,
  when: CalendarDays,
  where: Crosshair,
  symptoms: Activity,
  tried: Pill,
  before: History,
  check: Check,
  minus: Minus,
  more: Ellipsis,
  unsure: CircleHelp,
  type: Keyboard,
  describe: TextQuote,
  review: ClipboardCheck,
  copy: Copy,
  shared: Link2,
  add: Plus,
  undo: Undo2,
  lock: Lock,
  edit: Pencil,
  open: CircleDashed,
  staff: TriangleAlert,
  reset: RotateCcw,
  filter: ListFilter,
  data: Database,
  rules: Workflow,
  server: Server,
  workspace: LayoutPanelLeft,
  overview: NotebookText,
  ask: NotebookPen,
  about: Info,
  search: Search,
  sun: Sun,
  moon: Moon,
  synthetic: FlaskConical,
  down: ChevronDown,
  prev: ChevronLeft,
  next: ChevronRight,
  switch: ChevronsUpDown,
  close: X,
  expand: Maximize2,
  shrink: Minimize2,
  collapseNav: PanelLeftClose,
  expandNav: PanelLeftOpen,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  const Shape = ICONS[name];
  return <Shape className="icon" aria-hidden="true" />;
}

// ---- What kind of thing it is. One icon and one hue for each kind of record, wherever it
// appears. A category never says how serious something is or whether it was retrieved.
// Medications, vitals, imaging and procedures have color tokens only, because OrthoIntake
// does not request them.

const CATEGORIES = {
  patients: User,
  conditions: ClipboardList,
  orthopedics: Bone,
  allergies: ShieldAlert,
  encounters: CalendarDays,
  history: ChartGantt,
  fhir: Code,
} satisfies Record<string, LucideIcon>;

export type Category = keyof typeof CATEGORIES;

export const CATEGORY_OF: Record<ResourceType, Category> = {
  Patient: "patients",
  Condition: "conditions",
  Encounter: "encounters",
  AllergyIntolerance: "allergies",
};

export function CategoryIcon({ of, tile = false }: { of: Category; tile?: boolean }) {
  const Shape = CATEGORIES[of];
  const icon = <Shape className={`icon is-${of}`} aria-hidden="true" />;
  return tile ? <span className={`tile is-${of}`}>{icon}</span> : icon;
}

// ---- What is known about it. One symbol for each status, always beside words.

const GLYPHS: Record<StatusKind, LucideIcon> = {
  retrieved: CircleCheck,
  documented: FileCheck,
  negative: CircleMinus,
  unknown: CircleDashed,
  failed: TriangleAlert,
  "not-requested": CircleSlash,
  active: CircleDot,
  inactive: Circle,
};

export function StatusGlyph({ kind }: { kind: StatusKind }) {
  const Shape = GLYPHS[kind];
  return <Shape className={`glyph is-${kind}`} aria-hidden="true" />;
}

// ---- What kind of encounter it was. The class is always written out as well.

const VISITS: Record<string, LucideIcon> = {
  ambulatory: Stethoscope,
  inpatient: BedDouble,
  emergency: Ambulance,
  virtual: Video,
  home: House,
  other: CalendarDays,
};

export function VisitIcon({ of, tile = false }: { of: string; tile?: boolean }) {
  const Shape = VISITS[of] ?? CalendarDays;
  const icon = <Shape className={`icon visit is-${of}`} aria-hidden="true" />;
  return tile ? <span className={`tile visit-tile is-${of}`}>{icon}</span> : icon;
}
