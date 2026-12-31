import { classCode } from "@/lib/chart/resources";
import type { FHIREncounter } from "@/lib/fhir/types";

const PATTERNS: Record<string, string> = {
  AMB: "ambulatory",
  IMP: "inpatient",
  EMER: "emergency",
  VR: "virtual",
  HH: "home",
};

export const swatchClass = (e: FHIREncounter): string => PATTERNS[classCode(e)] ?? "other";
