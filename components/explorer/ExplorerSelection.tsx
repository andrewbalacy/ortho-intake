"use client";

import { createContext, useContext, useState } from "react";

export type ResourceType = "Patient" | "Condition" | "AllergyIntolerance" | "Encounter";

const ExplorerSelection = createContext<
  [ResourceType, (type: ResourceType) => void]
>(["Patient", () => {}]);

// Lives above the per-patient content, so the chosen resource type survives a
// change of patient.
export function ExplorerSelectionProvider({ children }: { children: React.ReactNode }) {
  const [selected, setSelected] = useState<ResourceType>("Patient");
  return <ExplorerSelection value={[selected, setSelected]}>{children}</ExplorerSelection>;
}

export const useExplorerSelection = () => useContext(ExplorerSelection);
