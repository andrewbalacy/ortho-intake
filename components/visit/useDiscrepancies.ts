"use client";

import { useMemo } from "react";
import { useChart } from "@/components/chart/ChartContext";
import { buildBriefing, type Finding } from "@/lib/chart/briefing";
import { limitNote } from "@/lib/chart/chart";
import { statusOf } from "@/lib/chart/resources";
import { discrepanciesIn, type Discrepancy } from "@/lib/intake/discrepancy";
import type { Visit } from "@/lib/intake/types";

const statusIn = (f: Finding) => (f.group === "unrecorded" ? "no recorded status" : `status ${statusOf(f.condition)}`);

export interface Comparison {
  found: Discrepancy[];
  open: number; // not clarified with the patient yet
  limit?: string; // why finding nothing would not mean that everything agrees
}

export function useDiscrepancies(visit: Visit): Comparison {
  const { chart } = useChart();
  const findings = useMemo(() => {
    const { orthopedic, others } = buildBriefing(chart);
    return [...orthopedic, ...others];
  }, [chart]);
  return useMemo(() => {
    const found = discrepanciesIn(visit, findings, statusIn);
    const denying = visit.concerns.filter(
      ({ answers }) => answers.prior?.picks.includes("none-prior") || answers.prior?.denied?.length || answers.surgery?.picks.includes("no-surgery"),
    );
    const limit = !denying.length
      ? undefined
      : !chart.records.Condition
        ? "The condition list could not be read, so today’s denials were not compared with the chart."
        : limitNote(chart, "Condition") ??
          (denying.some((c) => c.region === "other") ? "Areas outside the listed regions are not compared with the chart." : undefined);
    return { found, open: found.filter((d) => !d.outcome).length, limit };
  }, [visit, findings, chart]);
}
