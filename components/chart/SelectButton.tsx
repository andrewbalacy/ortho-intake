"use client";

import { useShell } from "@/components/layout/ShellContext";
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
  const { detailsOpen } = useShell();
  const state = docked
    ? { "aria-pressed": detailsOpen && selectionKey(current) === selectionKey(selection) }
    : { "aria-haspopup": "dialog" as const };

  return (
    <button type="button" className={`row ${className}`} onClick={() => select(selection)} {...state}>
      {children}
    </button>
  );
}
