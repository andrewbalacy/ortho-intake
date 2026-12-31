"use client";

import { titleOf } from "@/lib/intake/questions";
import type { Concern, Group, Visit } from "@/lib/intake/types";
import { relatedTo, type Related } from "@/lib/intake/visit";
import { isKeyboard } from "./QuestionRow";

interface Props {
  visit: Visit;
  concern: Concern;
  onRelate: (withId: string | null, groups: Group[], keyboard: boolean) => void;
}

const nameOf = ({ event }: Related) =>
  event?.id === "fall" ? "fall" : event?.injury ? "injury" : "cause";

// Asked once for every concern after the first. Until it is answered, nothing is shared.
export default function Relation({ visit, concern, onRelate }: Props) {
  const events = relatedTo(visit, concern);
  const several = events.length > 1;
  return (
    <div className="q relation" role="group" aria-labelledby="relation" tabIndex={-1} data-question="relation">
      <div className="q-head">
        <h3 id="relation">
          Is the {titleOf(concern).toLowerCase()} related to the{" "}
          {events.map((e) => e.title.toLowerCase()).join(" or the ")}?
        </h3>
      </div>
      <div className="chips" data-options>
        {events.map((e) => {
          const name = `Same ${nameOf(e)}${several ? ` as ${e.title.toLowerCase()}` : ""}`;
          return [
            <button key={e.id} type="button" className="chip" onClick={(ev) => onRelate(e.id, ["event"], isKeyboard(ev))}>
              {name}
            </button>,
            e.care && (
              <button
                key={`${e.id}-care`}
                type="button"
                className="chip"
                onClick={(ev) => onRelate(e.id, ["event", "care"], isKeyboard(ev))}
              >
                {name}, same care so far
              </button>
            ),
          ];
        })}
        <button type="button" className="chip" onClick={(ev) => onRelate(null, [], isKeyboard(ev))}>
          Separate problem
        </button>
      </div>
    </div>
  );
}
