"use client";

import { createContext, useContext } from "react";
import type { ResourceType } from "@/lib/chart/chart";

// The record open in the FHIR Explorer. The type is kept when the patient changes; the
// position is not, because it means nothing in another patient's records.
export interface ExplorerTarget {
  type: ResourceType;
  patientId?: string;
  index: number;
}

// State that outlives a change of patient or view.
export interface Shell {
  openPatientPicker: () => void;
  closePatientPicker: () => void;
  detailsOpen: boolean;
  setDetailsOpen: (open: boolean) => void;
  explorer: ExplorerTarget;
  setExplorer: (target: ExplorerTarget) => void;
  announce: (message: string) => void; // for screen readers
}

const noop = () => {};

export const ShellContext = createContext<Shell>({
  openPatientPicker: noop,
  closePatientPicker: noop,
  detailsOpen: true,
  setDetailsOpen: noop,
  explorer: { type: "Patient", index: 0 },
  setExplorer: noop,
  announce: noop,
});

export const useShell = () => useContext(ShellContext);
