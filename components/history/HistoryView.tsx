"use client";

import { useMemo, useState } from "react";
import { DetailsToolbar } from "@/components/chart/Inspector";
import ChartWorkspace from "@/components/chart/ChartWorkspace";
import { buildChart } from "@/lib/chart/chart";
import { buildTimeline, DEFAULT_VIEW, goToYear, type TimelineView } from "@/lib/chart/timeline";
import type { ChartData } from "@/types/chart";
import Timeline from "./Timeline";
import YearPanel from "./YearPanel";

export default function HistoryView({ data }: { data: ChartData }) {
  const chart = useMemo(() => buildChart(data), [data]);
  const [view, setView] = useState<TimelineView>(DEFAULT_VIEW);
  const timeline = useMemo(() => buildTimeline(chart, view), [chart, view]);

  const year = timeline && (
    <YearPanel
      chart={chart}
      timeline={timeline}
      onYear={(y) => setView(goToYear(timeline, view, y))}
    />
  );

  return (
    <ChartWorkspace
      data={data}
      dock
      home={{
        title: "Year and record details",
        content: (
          <>
            <DetailsToolbar />
            {year ?? <p className="muted">No year can be shown without dated records.</p>}
          </>
        ),
      }}
    >
      <Timeline
        chart={chart}
        timeline={timeline}
        view={view}
        onView={setView}
        // Beside the chart on wide screens, unless it was closed. Under the encounters
        // everywhere else. Styles show one of the two.
        yearPanel={year}
      />
    </ChartWorkspace>
  );
}
