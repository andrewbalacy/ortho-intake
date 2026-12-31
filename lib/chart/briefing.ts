import { conditionName, hasPeriod, isListedCondition } from "@/lib/fhir/transforms";
import type { FHIRCondition } from "@/lib/fhir/types";
import { hasSpecialtyTerm } from "@/lib/relevance";
import type { Chart } from "./chart";
import { statusOf } from "./resources";

// Chart Overview in the order staff use it. Everything here is a position in the chart's
// record lists: records are grouped by what they say, and none is left out.

export interface Finding {
  index: number;
  condition: FHIRCondition;
  name: string;
  orthopedic: boolean; // a word match on the name, never a reason for the visit
  group: "active" | "unrecorded" | "other"; // by recorded clinical status
}

export interface Briefing {
  lastVisit: number | null; // latest dated encounter
  earlierVisits: number[];
  undatedVisits: number;
  orthopedic: Finding[]; // active and unrecorded first, then other statuses
  others: Finding[];
}

const latest = (c: FHIRCondition): string => c.abatementDateTime ?? c.onsetDateTime ?? "";
const ORDER = { active: 0, unrecorded: 1, other: 2 };

export function buildBriefing({ records }: Chart): Briefing {
  const findings = (records.Condition ?? [])
    .map((condition, index): Finding => {
      const name = conditionName(condition);
      const recorded = condition.clinicalStatus?.coding?.[0]?.code;
      return {
        index,
        condition,
        name,
        orthopedic: hasSpecialtyTerm(name),
        group: !recorded ? "unrecorded" : isListedCondition(condition) ? "active" : "other",
      };
    })
    .sort(
      (a, b) =>
        ORDER[a.group] - ORDER[b.group] || latest(b.condition).localeCompare(latest(a.condition)),
    );
  const dated = (records.Encounter ?? []).flatMap((e, i) => (hasPeriod(e) ? [i] : []));
  return {
    lastVisit: dated[0] ?? null,
    earlierVisits: dated.slice(1),
    undatedVisits: (records.Encounter?.length ?? 0) - dated.length,
    orthopedic: findings.filter((f) => f.orthopedic),
    others: findings.filter((f) => !f.orthopedic),
  };
}

// "3 active, 4 resolved", in the words the records use.
export function describeStatuses(findings: Finding[]): string {
  const counts = new Map<string, number>();
  for (const f of findings) {
    const status = f.group === "unrecorded" ? "with no recorded status" : statusOf(f.condition);
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return [...counts].map(([status, n]) => `${n} ${status}`).join(", ");
}
