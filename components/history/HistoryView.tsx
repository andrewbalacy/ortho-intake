"use client";

import { useMemo, useState } from "react";
import ChartWorkspace from "@/components/chart/ChartWorkspace";
import { useMedia } from "@/components/ui/useMedia";
import { buildChart } from "@/lib/chart/chart";
import { applyFilters, NO_FILTERS, type Filters } from "@/lib/chart/filters";
import { buildTimeline, DEFAULT_VIEW, goToYear, type TimelineView } from "@/lib/chart/timeline";
import type { ChartData } from "@/types/chart";
import Timeline from "./Timeline";
import UprightTimeline from "./UprightTimeline";
import YearPanel from "./YearPanel";

// Opens on the whole retrieved record. Phones get the same records on an upright line.
export default function HistoryView({ data }: { data: ChartData }) {
  const chart = useMemo(() => buildChart(data), [data]);
  const [view, setView] = useState<TimelineView>(DEFAULT_VIEW);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [yearOpen, setYearOpen] = useState(true);
  const full = useMemo(() => buildTimeline(chart, view), [chart, view]);
  const timeline = useMemo(
    () => full && applyFilters(full, chart, filters),
    [full, chart, filters],
  );
  // Unknown on the server, which sends both layouts and lets styles show the right one.
  const phone = useMedia("(width < 760px)", null);

  return (
    <ChartWorkspace data={data}>
      {timeline && phone !== false && (
        <div className="phone-only">
          <UprightTimeline
            chart={chart}
            timeline={timeline}
            filters={filters}
            onFilters={setFilters}
          />
        </div>
      )}
      {(!timeline || !phone) && (
        <div className={timeline ? "not-phone" : undefined}>
          <Timeline
            chart={chart}
            timeline={timeline}
            view={view}
            onView={setView}
            filters={filters}
            onFilters={setFilters}
            yearPanel={
              timeline && (
                <YearPanel
                  chart={chart}
                  timeline={timeline}
                  open={yearOpen}
                  onToggle={() => setYearOpen(!yearOpen)}
                  hidden={full!.years.get(timeline.year)}
                  onYear={(y) => setView(goToYear(timeline, view, y))}
                />
              )
            }
          />
        </div>
      )}
    </ChartWorkspace>
  );
}
