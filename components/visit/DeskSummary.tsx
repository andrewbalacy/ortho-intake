"use client";

import { useState } from "react";
import { PartPicker, Tiles } from "@/components/desk/choices";
import { timeOf } from "@/components/desk/useDesk";
import { Icon, type IconName } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { formatDate, plural } from "@/lib/dates";
import {
  BEGAN,
  CAUSES,
  eventIsClear,
  factsOf,
  needsPlace,
  partOf,
  pickPart,
  SEEN_AT,
  SEEN_WHEN,
  seenIsClear,
  setEstablished,
  setEvent,
  setFlag,
  setSame,
  setSeen,
} from "@/lib/intake/desk";
import { checkedFacts, checkOf, correct, leftOpen, settleUnused, type Status } from "@/lib/intake/handoff";
import { INFORMANTS } from "@/lib/intake/preview";
import type { DeskAnswers, DeskEntry, Visit } from "@/lib/intake/types";
import { SIMULATED_TODAY } from "@/lib/simulation/today";

interface Props {
  visit: Visit;
  entry: DeskEntry;
  open: boolean; // the whole summary, or one line
  onOpen: (open: boolean) => void;
  onChange: (change: (v: Visit) => Visit, merge?: string) => void;
  onVerify: () => void;
  onDiscard: () => void;
  onUndo?: () => void;
  onAsk: (concernId: string, question?: string) => void; // to a question that is still open
}

const MARKS: Record<Status, [IconName, string]> = {
  unverified: ["open", "not verified"],
  verified: ["check", "verified"],
  corrected: ["edit", "corrected"],
  asked: ["check", "asked in rooming"],
  open: ["unsure", "still open"],
};

// What the front desk was told, for checking with the patient. One press verifies all of it,
// single lines can be corrected first, and once it is dealt with it folds into one line.
export default function DeskSummary({ visit, entry, open, onOpen, onChange, onVerify, onDiscard, onUndo, onAsk }: Props) {
  const [editing, setEditing] = useState<string>();
  const [discarding, setDiscarding] = useState(false);
  const check = checkOf(visit, entry);
  const { state, answers } = check;
  const facts = checkedFacts(check, entry);
  const left = leftOpen(visit);
  const openCount = facts.filter((f) => f.open).length;

  const set = (key: string, a: DeskAnswers, stay = false, merge?: string) => {
    onChange((v) => correct(v, entry, key, a), merge);
    if (!stay) setEditing(undefined);
  };
  const editor = (key: string) => (
    <Editor line={key} answers={answers} registered={entry.answers} onSet={(a, stay, merge) => set(key, a, stay, merge)} onRelate={(a) => set("same", a)} onClose={() => setEditing(undefined)} />
  );

  const context = [
    answers.established === "yes" && (answers.provider ? `Established with ${answers.provider}` : "Established patient"),
    answers.followup && "Follow-up",
    answers.surgery && "After a surgery",
  ].filter(Boolean);

  if (!open) {
    const title = { verified: "Registration verified", discarded: "Registration not used", checking: "Registration not verified" }[state];
    return (
      <section className="registration is-folded" aria-label="Registration" data-state={state}>
        <div className="registration-line">
          <p>
            <Icon name={{ verified: "check", discarded: "close", checking: "open" }[state] as IconName} />
            <b>{title}</b>
            {state === "verified" && context.length > 0 && <span>{context.join(". ")}</span>}
          </p>
          {left.length > 0 && (
            <div className="registration-left">
              <small>Still open:</small>
              {left.map((l) => (
                <button
                  key={l.unused ? `unused:${l.key}` : l.key}
                  type="button"
                  className="text-button"
                  aria-expanded={l.concernId ? undefined : editing === l.key}
                  onClick={() => {
                    if (l.unused) onChange((v) => settleUnused(v, l.key));
                    if (l.concernId) onAsk(l.concernId, l.question);
                    else setEditing(editing === l.key ? undefined : l.key);
                  }}
                >
                  {l.text}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="text-button" aria-expanded="false" onClick={() => onOpen(true)}>
            Show<span className="sr-only"> registration</span>
          </button>
        </div>
        {editing && editor(editing)}
      </section>
    );
  }

  return (
    <section className="registration" aria-labelledby="registration-title" data-state={state}>
      <div className="registration-head">
        <h2 id="registration-title">From the front desk</h2>
        <p className="registration-state">
          <Icon name={state === "verified" ? "check" : state === "discarded" ? "close" : "open"} />
          {{ verified: "Verified", discarded: "Not used", checking: "Not verified" }[state]}
        </p>
      </div>
      {entry.answers.words && <p className="registration-words">“{entry.answers.words}”</p>}

      {state === "checking" ? (
        <>
          <ul className="registration-facts">
            {facts.map((f) => {
              const [icon, label] = MARKS[f.status];
              return (
                <li key={f.key} data-status={f.status}>
                  <Icon name={icon} />
                  <span>
                    {f.text}
                    <span className="sr-only">, {label}</span>
                    {f.status === "corrected" && <small>Corrected. Front desk: {f.wrote}</small>}
                    {f.status === "open" && f.wrote && <small>Front desk: {f.wrote}</small>}
                    {f.status === "asked" && <small>Asked in rooming</small>}
                  </span>
                  <button
                    type="button"
                    className="text-button"
                    aria-expanded={editing === f.key}
                    onClick={() => setEditing(editing === f.key ? undefined : f.key)}
                  >
                    {f.open ? "Answer" : "Edit"}
                    <span className="sr-only">: {f.text}</span>
                  </button>
                  {editing === f.key && editor(f.key)}
                </li>
              );
            })}
          </ul>
          {editing === "places" && editor("places")}
          <div className="registration-actions">
            {needsPlace(answers) ? (
              <button type="button" className="desk-main" onClick={() => setEditing("places")}>
                Add the complaint
              </button>
            ) : (
              <button
                type="button"
                className="desk-main"
                onClick={() => {
                  setEditing(undefined);
                  onVerify();
                }}
              >
                <Icon name="check" />
                Verify and begin rooming
              </button>
            )}
            <button
              type="button"
              className="button"
              aria-expanded={editing === "places"}
              onClick={() => setEditing(editing === "places" ? undefined : "places")}
            >
              Add or remove complaints
            </button>
            <button type="button" className="button" aria-haspopup="dialog" onClick={() => setDiscarding(true)}>
              Discard and start fresh
            </button>
            {onUndo && (
              <button type="button" className="button" onClick={onUndo}>
                <Icon name="undo" />
                Undo
              </button>
            )}
          </div>
          <p className="fine">
            {needsPlace(answers)
              ? "These answers need a complaint before they can be verified. "
              : `Ask the patient first. One press verifies every line${openCount ? `, and ${plural(openCount, "open question")} can wait` : ""}. `}
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setEditing(undefined);
                onOpen(false);
              }}
            >
              Begin rooming without verifying
            </button>
          </p>
        </>
      ) : (
        <>
          <Original entry={entry} />
          {state === "verified" && facts.some((f) => f.status === "corrected" || f.status === "asked") && (
            <div>
              <h3>Changed or added when it was checked</h3>
              <ul className="registration-facts">
                {facts
                  .filter((f) => f.status === "corrected" || f.status === "asked")
                  .map((f) => (
                    <li key={f.key} data-status={f.status}>
                      <Icon name={MARKS[f.status][0]} />
                      <span>
                        {f.text}
                        <small>{f.status === "corrected" ? `Front desk: ${f.wrote}` : "Asked in rooming"}</small>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          {check.unused && (
            <div>
              <h3>Not carried into the visit</h3>
              <ul className="registration-facts">
                {check.unused.map((u) => (
                  <li key={u.key} data-status="open">
                    <Icon name="open" />
                    <span>
                      {u.text[0].toUpperCase() + u.text.slice(1)}
                      <small>{u.key === "surgery" ? "It was not said for which problem" : "Rooming already had its own answer"}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="fine">Later changes are made in the visit itself. They never change this entry.</p>
          <div className="registration-actions">
            <button type="button" className="button" onClick={() => onOpen(false)}>
              Hide registration
            </button>
          </div>
        </>
      )}
      {state === "checking" && visit.desk && (
        <details>
          <summary>Original registration</summary>
          <Original entry={entry} />
        </details>
      )}

      {discarding && (
        <Modal label="Discard registration answers" className="reset-dialog" onClose={() => setDiscarding(false)}>
          <div className="panel-head">
            <h2>Discard and start fresh?</h2>
            <button type="button" className="icon-button" aria-label="Keep registration" onClick={() => setDiscarding(false)}>
              <Icon name="close" />
            </button>
          </div>
          <div className="reset-choices">
            <section className="reset-choice">
              <p>
                <b>Clears</b> this summary{visit.concerns.length ? ", your corrections and every rooming answer" : " and your corrections"}. You start
                from an empty visit.
              </p>
              <p>
                <b>Keeps</b> the front desk’s original entry, the patient, allergies, the chart and notes for clinical staff.
              </p>
              <button
                type="button"
                className="button"
                onClick={() => {
                  setDiscarding(false);
                  setEditing(undefined);
                  onDiscard();
                }}
              >
                Discard registration
              </button>
            </section>
            <p className="fine">Undo brings it back, until this page is reloaded or closed.</p>
          </div>
        </Modal>
      )}
    </section>
  );
}

function Original({ entry }: { entry: DeskEntry }) {
  return (
    <div className="registration-original">
      <p>
        <Icon name="lock" />
        <span>
          Front desk, {formatDate(SIMULATED_TODAY)}, {timeOf(entry.at)}.{" "}
          {entry.readBack ? `Read back to ${INFORMANTS[entry.readBack]}.` : "Not marked as read back to anyone."} This entry never
          changes.
        </span>
      </p>
      <ul>
        {factsOf(entry.answers).map((f) => (
          <li key={f.key}>{f.text}</li>
        ))}
      </ul>
    </div>
  );
}

// The choices of one line, where the line stands.
function Editor({
  line,
  answers: a,
  registered,
  onSet,
  onRelate,
  onClose,
}: {
  line: string;
  answers: DeskAnswers;
  registered: DeskAnswers;
  onSet: (a: DeskAnswers, stay?: boolean, merge?: string) => void;
  onRelate: (a: DeskAnswers) => void; // answers "same incident", whichever line it was opened from
  onClose: () => void;
}) {
  const [kind, scope] = line.split(":");
  const unsure = { id: "unsure", label: "Unsure" } as const;
  // "For which problem not recorded" is answered by whether they are from one incident.
  const which = a.same !== "no" && ((kind === "what" || kind === "when") && scope === "all" ? !eventIsClear(a) && Boolean(a.events.all?.[kind]) : kind === "seen" && !seenIsClear(a));
  const related = (
    <Tiles
      label="Same incident"
      choices={[{ id: "yes", label: "Same incident" }, { id: "no", label: "Separate problems" }, unsure]}
      value={a.same}
      onChoose={(v) => onRelate(setSame(a, v))}
    />
  );
  const body = () => {
    if (kind === "places" || kind === "where" || kind === "added")
      return (
        <PartPicker
          answers={a}
          onPick={(part, side) => {
            // Something the front desk did not have was not said to be from the same incident.
            const isNew = registered.complaints.length > 0 && !registered.complaints.some((c) => c.part === part);
            onSet(pickPart(a, part, side, isNew || undefined), true);
          }}
        />
      );
    if (kind === "side") {
      const c = a.complaints.find((x) => x.id === scope);
      if (!c) return null;
      return (
        <Tiles
          label={`Which ${partOf(c).noun}`}
          choices={[{ id: "left", label: "Left" }, { id: "right", label: "Right" }, { id: "both", label: "Both" }]}
          value={c.side}
          onChoose={(side) => onSet(pickPart(a, c.part, side))}
        />
      );
    }
    if (kind === "same") return related;
    if (kind === "what")
      return <Tiles label="What happened" choices={CAUSES} value={a.events[scope]?.what} onChoose={(what) => onSet(setEvent(a, scope, { what }))} />;
    if (kind === "when")
      return <Tiles label="When" choices={BEGAN} value={a.events[scope]?.when} onChoose={(when) => onSet(setEvent(a, scope, { when }))} />;
    if (kind === "seen")
      return (
        <>
          <Tiles
            label="Previous evaluation"
            choices={[{ id: "no", label: "Not evaluated" }, ...SEEN_AT, { id: "yes", label: "Evaluated, place not known" }, unsure]}
            value={a.seen === "yes" ? (a.seenAt ?? "yes") : a.seen}
            onChoose={(v) => {
              if (v === "no" || v === "unsure") return onSet(setSeen(a, v));
              // Another place is another evaluation, so its time is asked again.
              onSet(setSeen(a, "yes", v === "yes" ? undefined : v), true);
            }}
          />
          {a.seen === "yes" && (
            <>
              <p>When? Optional</p>
              <Tiles label="When it was evaluated" choices={SEEN_WHEN} value={a.seenWhen} onChoose={(when) => onSet(setSeen(a, "yes", a.seenAt, when))} />
            </>
          )}
        </>
      );
    if (kind === "established")
      return (
        <>
          <Tiles
            label="Established with one of our providers"
            choices={[{ id: "yes", label: "Established" }, { id: "no", label: "Not established" }, unsure]}
            value={a.established}
            onChoose={(v) => onSet(setEstablished(a, v, a.provider), v === "yes")}
          />
          {a.established === "yes" && (
            <label className="desk-field">
              Provider’s name. Optional
              <input
                type="text"
                autoComplete="off"
                maxLength={60}
                value={a.provider ?? ""}
                onChange={(e) => onSet(setEstablished(a, "yes", e.target.value), true, "provider")}
              />
            </label>
          )}
        </>
      );
    return (
      <button type="button" className="button" onClick={() => onSet(setFlag(a, kind as "followup" | "surgery", false))}>
        Not correct, remove
      </button>
    );
  };
  return (
    <div className="registration-editor" role="group" aria-label="Edit">
      {which && related}
      {body()}
      <button type="button" className="text-button" onClick={onClose}>
        Done
      </button>
    </div>
  );
}
