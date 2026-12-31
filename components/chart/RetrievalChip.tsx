import { StatusGlyph } from "@/components/ui/Icon";
import { conditionGapLabel, retrievalOf, type Chart, type ResourceType, type StatusKind } from "@/lib/chart/chart";

// Says what the request for a resource type returned.
export function retrievalStatus(
  chart: Chart,
  type: ResourceType,
): { kind: StatusKind; text: string } {
  const retrieval = retrievalOf(chart, type);
  if (retrieval === "failed") return { kind: "failed", text: "Request failed" };
  const count = `${chart.records[type]!.length} retrieved`;
  const gap = type === "Condition" && conditionGapLabel(chart);
  if (gap) return { kind: "unknown", text: `${count}, ${gap}` };
  return { kind: retrieval === "empty" ? "unknown" : "retrieved", text: count };
}

export function Chip({ kind, children }: { kind?: StatusKind; children: React.ReactNode }) {
  return (
    <span className="chip">
      {kind && <StatusGlyph kind={kind} />}
      {children}
    </span>
  );
}
