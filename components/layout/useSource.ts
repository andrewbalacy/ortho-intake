"use client";

import { usePathname } from "next/navigation";
import type { SourceId } from "@/lib/fhir/source";
import { viewHref } from "./views";

export const SIMULATION_PATH = "/simulation";

const pathIn = (source: SourceId, view: string): string =>
  source === "sandbox" ? view : view === "/" ? SIMULATION_PATH : `${SIMULATION_PATH}${view}`;

// Which source the page shows. The address alone decides, so a label, a link and the
// records under them cannot belong to different sources.
export function useSource() {
  const pathname = usePathname() ?? "/"; // null only when rendered outside the app, in tests
  const simulated = pathname === SIMULATION_PATH || pathname.startsWith(`${SIMULATION_PATH}/`);
  const source: SourceId = simulated ? "simulation" : "sandbox";
  return {
    source,
    simulated,
    view: simulated ? pathname.slice(SIMULATION_PATH.length) || "/" : pathname, // as in VIEWS
    // A view of the same source, for one patient.
    href: (view: string, patientId?: string | null) => viewHref(pathIn(source, view), patientId),
    // Where a patient opens first: the active visit, if there is one.
    home: simulated ? "/visit" : "/",
    // The same view in the other source. No patient goes along: none exists in both. The
    // simulation opens on the visit. The sandbox has neither a visit nor a front desk.
    hrefIn: (other: SourceId, view: string) =>
      other === "simulation" && view === "/"
        ? pathIn(other, "/visit")
        : pathIn(other, other === "sandbox" && (view === "/visit" || view === "/front-desk") ? "/" : view),
  };
}
