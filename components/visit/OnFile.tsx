"use client";

import { useMemo } from "react";
import { useChart } from "@/components/chart/ChartContext";
import SelectButton from "@/components/chart/SelectButton";
import { CategoryIcon } from "@/components/ui/Icon";
import { buildBriefing } from "@/lib/chart/briefing";
import { record } from "@/lib/chart/chart";
import { statusOf } from "@/lib/chart/resources";

// What the chart says about bones and joints, for reading beside today's answers. It is never
// an answer: nothing here can be pressed into the visit.
export default function OnFile() {
  const { chart } = useChart();
  const { orthopedic } = useMemo(() => buildBriefing(chart), [chart]);
  const shown = orthopedic.slice(0, 4);
  return (
    <section className="on-file" aria-label="On file, not from today">
      <h4>
        <CategoryIcon of="history" />
        On file, not from today
      </h4>
      {!chart.records.Condition ? (
        <p>The condition list could not be read.</p>
      ) : shown.length === 0 ? (
        <p>No orthopedic term in the chart. That does not rule out earlier problems.</p>
      ) : (
        <ul>
          {shown.map((f) => (
            <li key={f.index}>
              <SelectButton selection={record("Condition", f.index)}>
                <span>
                  {f.name}
                  <small>{f.group === "unrecorded" ? "No recorded status" : `Status ${statusOf(f.condition)}`}</small>
                </span>
              </SelectButton>
            </li>
          ))}
        </ul>
      )}
      {orthopedic.length > shown.length && (
        <p>{orthopedic.length - shown.length} more in Chart Overview.</p>
      )}
    </section>
  );
}
