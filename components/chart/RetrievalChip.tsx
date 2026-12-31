import { StatusGlyph } from "@/components/ui/Icon";
import { retrievalOf, type Chart, type ResourceType, type StatusKind } from "@/lib/chart/chart";

// Says what the request for a resource type returned.
export function retrievalStatus(
  chart: Chart,
  type: ResourceType,
): { kind: StatusKind; text: string } {
  switch (retrievalOf(chart, type)) {
    case "failed":
      return { kind: "failed", text: "Request failed" };
    case "empty":
      return { kind: "unknown", text: "0 retrieved" };
    case "retrieved":
      return { kind: "retrieved", text: `${chart.records[type]!.length} retrieved` };
  }
}

export function Chip({ kind, children }: { kind?: StatusKind; children: React.ReactNode }) {
  return (
    <span className="chip">
      {kind && <StatusGlyph kind={kind} />}
      {children}
    </span>
  );
}
