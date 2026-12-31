"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatDate } from "@/lib/dates";
import { daysBefore, describeWhen, validDate, weekday } from "@/lib/intake/when";
import type { Unit, When } from "@/lib/intake/types";
import { SIMULATED_TODAY } from "@/lib/simulation/today";
import { isKeyboard, type Given } from "./QuestionRow";

const UNITS: Unit[] = ["day", "week", "month", "year"];
const COUNTS = [1, 2, 3, 4, 5, 6, 8, 10];

interface Props {
  value: When | undefined;
  recent: boolean; // the last few days come first, because the event was probably recent
  onChange: (when: When | undefined, given: Given) => void;
}

// A time in one or two presses: one of the last seven days, or about how long ago. Anything
// else has a date field. An approximate time stays approximate.
export default function WhenChoices({ value, recent, onChange }: Props) {
  const today = SIMULATED_TODAY;
  const unit = value?.kind === "ago" ? value.unit : undefined;
  const count = value?.kind === "ago" ? value.count : undefined;
  const date = value?.kind === "date" ? value.date : undefined;
  const days = Array.from({ length: 7 }, (_, i) => daysBefore(today, i));
  const listed = date !== undefined && recent && days.includes(date);
  const [picking, setPicking] = useState(false);

  const exact = recent && (
    <div className="day-strip" data-options key="exact">
      {days.map((d, i) => (
        <button
          key={d}
          type="button"
          className="chip"
          aria-pressed={d === date}
          onClick={(e) => {
            const off = d === date;
            onChange(off ? undefined : { kind: "date", date: d }, { final: !off, keyboard: isKeyboard(e) });
          }}
        >
          <small>{i === 0 ? "Today" : i === 1 ? "Yest." : weekday(d).slice(0, 3)}</small> {Number(d.slice(8))}
          <span className="sr-only"> {formatDate(d.slice(0, 7))}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="when">
      {value?.kind === "span" && (
        <div className="chips">
          <button
            type="button"
            className="chip"
            aria-pressed="true"
            onClick={(e) => onChange(undefined, { final: false, keyboard: isKeyboard(e) })}
          >
            <Icon name="check" />
            {describeWhen(value)[0].toUpperCase() + describeWhen(value).slice(1)}
          </button>
        </div>
      )}
      {exact}
      <div className="unit-strip" data-options>
        {UNITS.map((u) => (
          <button
            key={u}
            type="button"
            className="chip"
            aria-pressed={u === unit}
            onClick={(e) =>
              onChange(u === unit ? undefined : { kind: "ago", unit: u }, { final: false, keyboard: isKeyboard(e) })
            }
          >
            {u[0].toUpperCase() + u.slice(1)}s <small>ago</small>
          </button>
        ))}
        <button
          type="button"
          className="chip is-quiet"
          aria-expanded={picking || Boolean(date && !listed)}
          onClick={() => setPicking(!picking)}
        >
          <Icon name="when" />
          Date
        </button>
      </div>
      {unit && (
        <div className="chips when-count" role="group" aria-label={`How many ${unit}s ago`}>
          {COUNTS.map((n) => (
            <button
              key={n}
              type="button"
              className="chip"
              aria-pressed={n === count}
              aria-label={`${n} ${unit}${n === 1 ? "" : "s"} ago`}
              onClick={(e) =>
                onChange(
                  { kind: "ago", unit, ...(n === count ? {} : { count: n }) },
                  { final: n !== count, keyboard: isKeyboard(e) },
                )
              }
            >
              {n}
            </button>
          ))}
        </div>
      )}
      {(picking || (date && !listed)) && <DateField value={date} onChange={onChange} />}
    </div>
  );
}

// Text, not a calendar, because a patient may give only a month or a year.
function DateField({ value, onChange }: { value: string | undefined; onChange: Props["onChange"] }) {
  const [text, setText] = useState(value ?? "");
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if (value) setText(value);
  }
  const date = parseDate(text);
  const wrong = text !== "" && !date;
  return (
    <label className="when-date">
      <span>Month/day/year, month/year or year</span>
      <input
        type="text"
        autoComplete="off"
        placeholder="11/4/2026"
        value={text}
        aria-invalid={wrong}
        onChange={(e) => {
          const typed = e.target.value;
          setText(typed);
          const next = parseDate(typed);
          if (next !== value)
            onChange(next ? { kind: "date", date: next } : undefined, { final: false, keyboard: false, merge: "date" });
        }}
      />
      {wrong && <small>Not a date up to the day of the visit yet</small>}
    </label>
  );
}

function parseDate(text: string): string | undefined {
  const pad = (s: string) => s.padStart(2, "0");
  const t = text.trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  const month = /^(\d{1,2})\/(\d{4})$/.exec(t);
  const iso = us
    ? `${us[3]}-${pad(us[1])}-${pad(us[2])}`
    : month && +month[1] >= 1 && +month[1] <= 12
      ? `${month[2]}-${pad(month[1])}`
      : /^\d{4}(-\d{2}){0,2}$/.test(t)
        ? t
        : undefined;
  return iso && validDate(iso, SIMULATED_TODAY);
}
