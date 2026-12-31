"use client";

import SelectButton from "@/components/chart/SelectButton";
import { Icon, StatusGlyph } from "@/components/ui/Icon";
import { record } from "@/lib/chart/chart";
import { AGAIN, levelOf, type Discrepancy } from "@/lib/intake/discrepancy";
import type { Outcome } from "@/lib/intake/types";

interface Props {
  of: Discrepancy;
  place: string;
  onOutcome: (outcome: Outcome | undefined) => void;
  onChange: () => void; // back to today's answer
}

// Puts a denial and the chart side by side and offers a way to ask again. Neither one is
// changed here, and nothing decides which is right.
export default function ChartCheck({ of: d, place, onOutcome, onChange }: Props) {
  const title = levelOf(d);
  const set = (outcome: Outcome) => onOutcome(d.outcome === outcome ? undefined : outcome);
  return (
    <div className="chart-check" role="group" aria-label={`${title}, ${place}`} data-outcome={d.outcome ?? "open"}>
      <p className="chart-check-title">
        {d.outcome ? <Icon name="ask" /> : <StatusGlyph kind="unknown" />}
        <b>{title}</b>
      </p>
      <dl>
        <div>
          <dt>Today</dt>
          <dd>{d.today[0].toUpperCase() + d.today.slice(1)}</dd>
        </div>
        <div>
          <dt>Chart</dt>
          <dd>
            {d.records.map((r) => (
              <SelectButton key={r.index} selection={record("Condition", r.index)} className="chart-check-record">
                <span>
                  {r.name}
                  <small>
                    {r.status[0].toUpperCase() + r.status.slice(1)}
                    {!r.sideRecorded && ", side not given"}
                    {!r.confirmed && ", not recorded as confirmed"}
                  </small>
                </span>
              </SelectButton>
            ))}
          </dd>
        </div>
      </dl>
      <p className="chart-check-ask">{d.outcome ? AGAIN[d.outcome] : d.ask}</p>
      <div className="chips">
        <button type="button" className="chip" aria-pressed={d.outcome === "stands"} onClick={() => set("stands")}>
          Still denies
        </button>
        <button type="button" className="chip" aria-pressed={d.outcome === "unsure"} onClick={() => set("unsure")}>
          Unsure
        </button>
        <button type="button" className="chip is-quiet" onClick={onChange}>
          Change answer
        </button>
      </div>
    </div>
  );
}
