"use client";

import { createContext, useContext } from "react";
import type { Chart, Selection } from "@/lib/chart/chart";

export interface ChartState {
  chart: Chart;
  selection: Selection | null;
  select: (selection: Selection, from: React.MouseEvent<HTMLElement>) => void;
  docked: boolean; // the details panel sits beside the content
  canGoBack: boolean;
  back: () => void;
  close: () => void;
}

export const ChartContext = createContext<ChartState | null>(null);

export function useChart(): ChartState {
  const state = useContext(ChartContext);
  if (!state) throw new Error("useChart needs a ChartWorkspace above it");
  return state;
}
