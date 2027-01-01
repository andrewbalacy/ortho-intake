"use client";

import { Icon } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { plural } from "@/lib/dates";
import { join } from "@/lib/intake/preview";
import { placeOf, titleOf } from "@/lib/intake/questions";
import type { Concern, Visit } from "@/lib/intake/types";
import { countingOn, countOf } from "@/lib/intake/visit";

interface Props {
  visit: Visit;
  concern: Concern | undefined;
  onClose: () => void;
  onConcern: (concern: Concern) => void;
  onVisit: () => void;
}

const list = ({ answers, notes, markers }: ReturnType<typeof countOf>) =>
  [plural(answers, "answer"), ...(markers ? [`${plural(markers, "place")} on the body map`] : []), ...(notes ? [plural(notes, "note")] : [])];

// Says what each reset clears before it happens. Undo brings everything back.
export default function ResetDialog({ visit, concern, onClose, onConcern, onVisit }: Props) {
  const several = visit.concerns.length > 1;
  const edited = visit.hpi ? ["your wording of the HPI"] : [];
  const holding = concern && [...new Set(countingOn(visit, concern.id).map(placeOf))];
  const others = visit.concerns.some((c) => Object.keys(c.shared).length);
  return (
    <Modal label="Reset" className="reset-dialog" onClose={onClose}>
      <div className="panel-head">
        <h2>Reset</h2>
        <button type="button" className="icon-button" aria-label="Cancel reset" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="reset-choices">
        {concern && (
          <section className="reset-choice">
            <h3>{titleOf(concern)} only</h3>
            <p>
              Clears {join([...list(countOf(visit, [concern])), ...edited])}. The {titleOf(concern).toLowerCase()} stays
              selected, ready to start over.
            </p>
            {holding && holding.length > 0 && <p>What it shares with {join(holding)} stays recorded there.</p>}
            {visit.sources && <p className="muted">The original text you typed stays with the visit.</p>}
            {several && <p className="muted">Other concerns do not change.</p>}
            <button type="button" className="button" onClick={() => onConcern(concern)}>
              Reset {titleOf(concern).toLowerCase()}
            </button>
          </section>
        )}
        <section className="reset-choice">
          <h3>Entire visit</h3>
          <p>
            Clears{" "}
            {join([
              visit.concerns.length ? visit.concerns.map((c) => titleOf(c).toLowerCase()).join(", ") : visit.informant ? "the source of the answers" : "your corrections to the registration",
              ...list(countOf(visit)),
              ...(others ? ["shared injury information"] : []),
              "typed shorthand",
              "the HPI",
            ])}
            .
          </p>
          <p className="muted">
            The patient, allergies, chart and front desk’s words stay.
            {visit.desk && " The registration comes back as not verified."}
          </p>
          <button type="button" className="button" onClick={onVisit}>
            Reset entire visit
          </button>
        </section>
        <p className="fine">Undo brings back what was cleared, until this page is reloaded or closed.</p>
      </div>
    </Modal>
  );
}
