import type { StatusKind } from "@/lib/chart/chart";

const PATHS = {
  intake: "M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M10 3h4a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM9 12h6M9 16h4",
  history: "M3 12h4M10 12h11M7 9v6M10 9v6M4 5h9M16 5h4M4 19h5M12 19h8",
  explorer: "m16 18 6-6-6-6M8 6l-6 6 6 6",
  about: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v5M12 8h.01",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4",
  patients: "M9 4.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7ZM2.500 20c.4-4 3-6 6.500-6s6.100 2 6.500 6M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.500c2 .8 3.200 2.700 3.500 5.500",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600 19 19M19 5l-1.400 1.400M6.400 17.600 5 19",
  moon: "M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500Z",
  down: "m7 10 5 5 5-5",
  prev: "m14 6-6 6 6 6",
  next: "m10 6 6 6-6 6",
  close: "M6 6l12 12M18 6 6 18",
  panel: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM15 4v16",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// One shape per chart state, so meaning never rests on colour. The text beside it
// always says the same thing in words.
const GLYPHS: Record<StatusKind, React.ReactNode> = {
  documented: <circle cx="8" cy="8" r="5" fill="currentColor" stroke="none" />,
  negative: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M5 8h6" />
    </>
  ),
  unknown: <circle cx="8" cy="8" r="6" strokeDasharray="2.6 2.1" />,
  failed: <path d="M8 1.800 15 14H1ZM8 6.200v3.600M8 12v.1" />,
  retrieved: <path d="m3 8.500 3.200 3.200L13 5" strokeWidth="1.900" />,
};

export function StatusGlyph({ kind }: { kind: StatusKind }) {
  return (
    <svg className={`glyph is-${kind}`} viewBox="0 0 16 16" aria-hidden="true">
      {GLYPHS[kind]}
    </svg>
  );
}
