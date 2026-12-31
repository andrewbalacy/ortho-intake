"use client";

import Link from "next/link";
import { useMemo } from "react";
import { swatchClass } from "@/lib/chart/visitClass";
import { useSource } from "@/components/layout/useSource";
import { CategoryIcon, Icon, StatusGlyph } from "@/components/ui/Icon";
import { buildBriefing } from "@/lib/chart/briefing";
import { gapLabel, type Chart } from "@/lib/chart/chart";
import { buildTimeline, recordsIn } from "@/lib/chart/timeline";
import { datePosition, plural } from "@/lib/dates";

// The whole retrieved record on one line: a block for each encounter and a pin for the
// recorded onset of each orthopedic condition. A picture of the text beside it and a way
// into Patient History, so it holds no control of its own.
export default function LifelineStrip({ chart }: { chart: Chart }) {
  const { href } = useSource();
  const t = useMemo(() => buildTimeline(chart, { range: "all", end: null, year: null }), [chart]);
  const { Encounter, Condition } = chart.records;
  const gap = gapLabel(chart, "Condition");
  if (!t) return null;
  const { orthopedic, others } = buildBriefing(chart);
  const listed = orthopedic.length + others.length;
  const pins = orthopedic.filter((f) => f.condition.onsetDateTime);
  const at = (position: number) => ((position - t.from) / t.span) * 100;
  const most = Math.max(2, ...[...t.years.values()].map((y) => y.encounters.length));
  const height = Math.min(12, 60 / most - 2);
  const step = t.span > 60 ? 20 : t.span > 24 ? 10 : t.span > 10 ? 5 : 2;
  const ticks = Array.from({ length: t.span }, (_, i) => t.from + i).filter((y) => y % step === 0);

  return (
    <Link href={href("/history", chart.intake.patient.fhirId)} className="lifeline">
      <span className="lifeline-head">
        <span>
          <b>
            Available record history, {t.first} to {t.last}
          </b>
          <small>
            {(!Encounter || !Condition) && <StatusGlyph kind="failed" />}
            {Encounter ? plural(Encounter.length, "encounter") : "Encounters unavailable"},{" "}
            {Condition ? plural(listed, "condition") : "conditions unavailable"}
            {gap && ` (${gap})`}
          </small>
          {gapLabel(chart, "Encounter") && (
            <small>
              <StatusGlyph kind="unknown" />
              Encounter list {gapLabel(chart, "Encounter")}
            </small>
          )}
          {pins.length > 0 && (
            <small>
              <CategoryIcon of="orthopedics" />
              Orthopedic onset recorded
            </small>
          )}
        </span>
        <span className="lifeline-open">
          Open Patient History
          <Icon name="next" />
        </span>
      </span>
      <span
        className="lifeline-plot"
        aria-hidden="true"
        style={{ "--stack": `${most * (height + 2)}px` } as React.CSSProperties}
      >
        {ticks.map((y) => (
          <i key={y} className="lifeline-tick" style={{ left: `${at(y + 0.5)}%` }}>
            {y}
          </i>
        ))}
        {Encounter &&
          t.recordedYears.map((y) => (
            <span
              key={y}
              className="lifeline-year"
              style={{ left: `${at(y)}%`, width: `${100 / t.span}%` }}
            >
              {recordsIn(t, y)
                .encounters.map((i) => swatchClass(Encounter[i]))
                .sort()
                .map((c, i) => (
                  <i key={i} className={`block is-${c}`} style={{ height: `calc(${height}px * var(--grow, 1))` }} />
                ))}
            </span>
          ))}
        {pins.map((f) => (
          <i
            key={f.index}
            className="lifeline-pin"
            style={{ left: `${at(datePosition(f.condition.onsetDateTime!))}%` }}
          />
        ))}
      </span>
    </Link>
  );
}
