"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { REGIONS, regionOf } from "@/lib/intake/regions";
import type { Side } from "@/lib/intake/types";
import { isKeyboard } from "./QuestionRow";

export interface Place {
  region: string;
  side?: Side;
  area?: string;
}

const SIDES: Array<[Side, string]> = [
  ["left", "Left"],
  ["both", "Both"],
  ["right", "Right"],
];

interface Props {
  onPick: (place: Place, keyboard: boolean) => void;
}

// Region first, then side. The chosen region turns into its own side buttons where it
// stands, so the second press lands under the same thumb.
export default function PlacePicker({ onPick }: Props) {
  const [region, setRegion] = useState<string | null>(null);
  const [area, setArea] = useState("");
  const other = region === "other";

  return (
    <div className="places">
      {REGIONS.map((r) =>
        r.id === region ? (
          <div key={r.id} className="place-sides" role="group" aria-label={`Side of the ${r.noun}`}>
            <span>{r.label}</span>
            {r.id === "other" && (
              <input
                type="text"
                autoComplete="off"
                autoFocus
                aria-label="Which part of the body"
                placeholder="Which part?"
                value={area}
                onChange={(e) => setArea(e.target.value)}
              />
            )}
            <div>
              {SIDES.map(([side, label], i) => (
                <button
                  key={side}
                  type="button"
                  autoFocus={i === 0 && !other}
                  disabled={other && !area.trim()}
                  onClick={(e) =>
                    onPick({ region: r.id, side, ...(other ? { area: area.trim() } : {}) }, isKeyboard(e))
                  }
                >
                  {label}
                </button>
              ))}
              {other && (
                <button
                  type="button"
                  disabled={!area.trim()}
                  onClick={(e) => onPick({ region: r.id, area: area.trim() }, isKeyboard(e))}
                >
                  No side
                </button>
              )}
            </div>
          </div>
        ) : (
          <button
            key={r.id}
            type="button"
            className="place"
            onClick={(e) =>
              regionOf(r.id).sided ? setRegion(r.id) : onPick({ region: r.id }, isKeyboard(e))
            }
          >
            {r.label}
            <Icon name="next" />
          </button>
        ),
      )}
      {other && (
        <p className="fine">
          Only the common questions are asked here. Whether this clinic sees it is for clinical staff
          to decide.
        </p>
      )}
    </div>
  );
}
