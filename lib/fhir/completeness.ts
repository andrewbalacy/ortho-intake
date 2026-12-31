import type { FHIRBundle } from "./types";
import type { ListGap } from "@/types/chart";

// A search may carry a message from the server among its records. It is not one of them.
export const isOfType =
  (type: string) =>
  (entry: { resource?: { resourceType: string } }): boolean =>
    entry.resource?.resourceType === type;

// Reads what a search response says about its own completeness. `limit` is the number of
// records the request asked for. undefined means that nothing suggests a missing record.
export function listGap(
  bundle: FHIRBundle<{ resourceType: string }>,
  type: string,
  limit: number,
): ListGap | undefined {
  const entries = bundle.entry ?? [];
  const received = entries.filter(isOfType(type)).length;
  const total = bundle.total ?? undefined;
  if (total !== undefined && total > received) return { certain: true, total };
  if ((bundle.link ?? []).some((l) => l.relation === "next")) return { certain: true };
  if (bundle.resourceType !== "Bundle" || received < entries.length)
    return { certain: false, because: "server-message" };
  // A total below what arrived contradicts itself, so it settles nothing.
  if (total !== undefined && total < received)
    return { certain: false, because: "total-mismatch", total };
  // A full page proves nothing by itself, unless the server also gave a matching total.
  if (received >= limit && total === undefined) return { certain: false, because: "full-page" };
  return undefined;
}
