"use client";

import { selectionKey, type Selection } from "@/lib/chart/chart";
import { useChart } from "./ChartContext";

interface Props {
  selection: Selection;
  className?: string;
  children: React.ReactNode;
}

// A finding that opens its details: supporting information, source and limits.
export default function SelectButton({ selection, className = "", children }: Props) {
  const { selection: current, select, docked } = useChart();
  const state = docked
    ? { "aria-pressed": selectionKey(current) === selectionKey(selection) }
    : { "aria-haspopup": "dialog" as const };

  return (
    <button
      type="button"
      className={`row ${className}`}
      onClick={(e) => select(selection, e)}
      {...state}
    >
      {children}
    </button>
  );
}
