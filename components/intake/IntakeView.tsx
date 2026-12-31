"use client";

import ChartWorkspace from "@/components/chart/ChartWorkspace";
import type { ChartData } from "@/types/chart";
import Briefing from "./Briefing";
import ConditionsCard from "./ConditionsCard";
import EncountersCard from "./EncountersCard";
import SourcesCard from "./SourcesCard";

// Each card is one module that reads the chart on its own. A new module is a new card
// here, a resource definition in lib/chart/resources.ts and, where it leaves something
// open, a check in lib/chart/checks.ts.
export default function IntakeView({ data }: { data: ChartData }) {
  return (
    <ChartWorkspace data={data} dock>
      <div className="intake">
        <Briefing />
        <ConditionsCard />
        <EncountersCard />
        <SourcesCard />
      </div>
    </ChartWorkspace>
  );
}
