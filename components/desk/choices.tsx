"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { MORE_PARTS, nameOf, PARTS, type Choice, type Part } from "@/lib/intake/desk";
import type { DeskAnswers, Side } from "@/lib/intake/types";

// Large buttons, one answer. Numbers on a keyboard choose them where "keys" is set.
export function Tiles<T extends string>({
  label,
  choices,
  value,
  keys = false,
  onChoose,
}: {
  label: string;
  choices: Array<Choice<T>>;
  value: T | undefined;
  keys?: boolean;
  onChoose: (id: T) => void;
}) {
  return (
    <div className="desk-tiles" role="group" aria-label={label} data-short={choices.every((c) => c.label.length < 8) || undefined}>
      {choices.map((c, i) => (
        <button
          key={c.id}
          type="button"
          className="desk-tile"
          data-unsure={c.id === "unsure" || undefined}
          data-key={keys || undefined}
          aria-pressed={c.id === value}
          onClick={() => onChoose(c.id)}
        >
          {keys && <kbd aria-hidden="true">{i + 1}</kbd>}
          <span>
            {c.label}
            {c.hint && <small>{c.hint}</small>}
          </span>
        </button>
      ))}
    </div>
  );
}

const SIDES: Array<[Side | "unsure", string]> = [
  ["left", "Left"],
  ["right", "Right"],
  ["both", "Both"],
  ["unsure", "Unsure"],
];

// Every part is a row with its sides on it, so one press gives both.
export function PartPicker({ answers, onPick }: { answers: DeskAnswers; onPick: (part: string, side?: Side | "unsure") => void }) {
  const [more, setMore] = useState(false);
  const picked = MORE_PARTS.some((p) => answers.complaints.some((c) => c.part === p.id));
  const row = (p: Part) => {
    const complaint = answers.complaints.find((c) => c.part === p.id);
    return (
      <div key={p.id} className="desk-part" role="group" aria-label={p.label} data-on={Boolean(complaint) || undefined}>
        <b>{p.label}</b>
        <div>
          {p.both ? (
            SIDES.map(([side, label]) => (
              <button key={side} type="button" data-unsure={side === "unsure" || undefined} aria-pressed={complaint?.side === side} onClick={() => onPick(p.id, side)}>
                {label}
              </button>
            ))
          ) : (
            <button type="button" className="is-wide" aria-pressed={Boolean(complaint)} onClick={() => onPick(p.id)}>
              {complaint ? "Selected" : "Select"}
            </button>
          )}
        </div>
      </div>
    );
  };
  return (
    <div className="desk-parts">
      {PARTS.map(row)}
      <div className="desk-part">
        <b>Somewhere else</b>
        <div>
          <button type="button" className="is-wide" aria-expanded={more || picked} disabled={picked} onClick={() => setMore(!more)}>
            {more || picked ? "Listed below" : "Show"}
          </button>
        </div>
      </div>
      {(more || picked) && MORE_PARTS.map(row)}
    </div>
  );
}

export function Picked({ answers, onRemove }: { answers: DeskAnswers; onRemove: (id: string) => void }) {
  if (!answers.complaints.length) return null;
  return (
    <ul className="desk-picked" aria-label="Selected complaints">
      {answers.complaints.map((c) => {
        const name = `${nameOf(c)}${c.side === "unsure" ? ", side unsure" : ""}`;
        return (
          <li key={c.id}>
            <button type="button" onClick={() => onRemove(c.id)}>
              <span className="sr-only">Remove </span>
              {name[0].toUpperCase() + name.slice(1)}
              <Icon name="close" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
