import { classCode } from "@/lib/chart/resources";
import type { FHIREncounter } from "@/lib/fhir/types";

const PATTERNS: Record<string, string> = { AMB: "ambulatory", IMP: "inpatient", EMER: "emergency" };

export const swatchClass = (e: FHIREncounter): string => PATTERNS[classCode(e)] ?? "other";

// Encounter classes differ by pattern as well as colour. The class name is always
// written beside it.
export function Swatch({ pattern }: { pattern: string }) {
  return <i className={`swatch is-${pattern}`} aria-hidden="true" />;
}
