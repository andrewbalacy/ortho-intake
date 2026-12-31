"use client";

import { REGIONS, regionOf } from "@/lib/intake/regions";
import { titleOf } from "@/lib/intake/questions";
import type { Concern, Side, Visit } from "@/lib/intake/types";
import { removeConcern, setPlace, setPrimary } from "@/lib/intake/visit";

interface Props {
  visit: Visit;
  concern: Concern;
  onChange: (change: (v: Visit) => Visit) => void;
  onClose: () => void;
}

const SIDES: Array<[Side, string]> = [
  ["left", "Left"],
  ["both", "Both"],
  ["right", "Right"],
];

// Corrects which body part a concern is about. The answers stay with it.
export default function ConcernEditor({ visit, concern, onChange, onClose }: Props) {
  const region = regionOf(concern.region);
  return (
    <section className="concern-editor" aria-label={`Change ${titleOf(concern).toLowerCase()}`}>
      {region.sided && (
        <div className="chips" role="group" aria-label="Side">
          {SIDES.map(([side, label]) => (
            <button
              key={side}
              type="button"
              className="chip"
              aria-pressed={concern.side === side}
              onClick={() => onChange((v) => setPlace(v, concern.id, { side }))}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <label>
        <span className="sr-only">Body region</span>
        <select
          value={concern.region}
          onChange={(e) => {
            const next = regionOf(e.target.value);
            onChange((v) =>
              setPlace(v, concern.id, {
                region: next.id,
                side: next.sided ? concern.side : undefined,
                area: undefined,
              }),
            );
          }}
        >
          {REGIONS.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      {visit.primary !== concern.id && (
        <button type="button" className="button" onClick={() => onChange((v) => setPrimary(v, concern.id))}>
          Make primary
        </button>
      )}
      <button
        type="button"
        className="button"
        onClick={() => {
          onChange((v) => removeConcern(v, concern.id));
          onClose();
        }}
      >
        Remove
      </button>
      <button type="button" className="text-button" onClick={onClose}>
        Done
      </button>
    </section>
  );
}
