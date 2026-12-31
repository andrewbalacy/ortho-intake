"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Footer from "@/components/chart/Footer";
import ModeToggle from "@/components/layout/ModeToggle";
import RoleSwitch from "@/components/layout/RoleSwitch";
import { useShell } from "@/components/layout/ShellContext";
import SyntheticLabel from "@/components/layout/SyntheticLabel";
import { useSource } from "@/components/layout/useSource";
import { Icon } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { formatDate } from "@/lib/dates";
import {
  answerStep,
  BEGAN,
  CAUSES,
  factsOf,
  isDone,
  nameOf,
  NEW_DRAFT,
  pass,
  pickPart,
  removeComplaint,
  SEEN_AT,
  SEEN_WHEN,
  setEstablished,
  setEvent,
  setFlag,
  setSame,
  setSeen,
  skip,
  stepNow,
  stepsOf,
  topicOf,
  TOPICS,
  YES_NO,
  type Draft,
  type Topic,
} from "@/lib/intake/desk";
import { changeDraft, complete, goToStep, hasStarted, reopen, undoDraft } from "@/lib/intake/deskStore";
import type { DeskAnswers, Informant, Registration } from "@/lib/intake/types";
import { PartPicker, Picked, Tiles } from "./choices";
import StaffDialog from "./StaffDialog";
import { timeOf, useDesk } from "./useDesk";

interface Props {
  patient: { id: string; name: string; birthDate?: string };
  registration?: Registration;
}

const READ_BACK: Array<[Informant, string]> = [
  ["patient", "The patient"],
  ["parent", "A parent or guardian"],
  ["other", "Someone else"],
];

// Five plain questions, one at a time. Nothing clinical is asked, and nothing has to be
// answered: whatever is unsure or skipped goes on as exactly that.
export default function FrontDesk({ patient, registration }: Props) {
  const { id } = patient;
  const { record, undoable } = useDesk(id);
  const { openPatientPicker, announce } = useShell();
  const { href } = useSource();
  const { draft, entry } = record;
  const { answers } = draft;
  const step = stepNow(draft);
  const words = answers.words ?? registration?.reason ?? "";
  const [dialog, setDialog] = useState<"staff" | "reset">();
  const [listing, setListing] = useState(false); // the list of questions, on a phone
  const [readBack, setReadBack] = useState<Informant>();
  const heading = useRef<HTMLHeadingElement>(null);

  const screen = entry ? "done" : (step ?? "check");
  const last = useRef(screen);
  useEffect(() => {
    if (last.current === screen) return;
    last.current = screen;
    heading.current?.focus({ preventScroll: true });
    if (heading.current!.getBoundingClientRect().top < 110) window.scrollTo({ top: 0 });
  }, [screen]);

  // 1 to 9 choose an answer from anywhere on the page, except in a field or a dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || !/^[1-9]$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select")) return;
      document.querySelectorAll<HTMLElement>("[data-key]")[Number(e.key) - 1]?.click();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const change = (fn: (d: Draft) => Draft, merge?: string) => {
    setReadBack(undefined); // whoever agreed, agreed to what it said before
    changeDraft(id, fn, merge);
  };
  // Asides such as "follow-up" leave the question on screen where it is.
  const note = (a: (a: DeskAnswers) => DeskAnswers, merge?: string) => change((d) => ({ ...d, answers: a(d.answers) }), merge);
  const answer = (at: string, a: (a: DeskAnswers) => DeskAnswers, stay?: boolean) => change((d) => answerStep(d, at, a(d.answers), stay));
  const finish = () => {
    complete(id, words, readBack);
    announce("Pre-intake complete");
  };
  const undo = () => {
    setReadBack(undefined);
    undoDraft(id);
    announce("Last change undone");
  };

  const written = words.trim() ? { ...answers, words: words.trim() } : answers;
  const facts = factsOf(written);
  const topic = step && topicOf(step);
  const doneTopics = TOPICS.filter((t) => stepsOf(answers).filter((s) => topicOf(s) === t.id).every((s) => isDone(draft, s)));

  function question(at: string) {
    const [kind, scope] = at.split(":");
    const about = answers.complaints.find((c) => c.id === scope);
    const event = answers.events[scope] ?? {};
    const forward = (
      <div className="desk-next">
        <button
          type="button"
          className="desk-main"
          disabled={at === "where" && !answers.complaints.length}
          onClick={() => change((d) => pass(d, at))}
        >
          Continue
        </button>
      </div>
    );
    if (kind === "where")
      return {
        title: "Where does it hurt?",
        body: (
          <>
            <p className="desk-hint">The patient’s own left and right. Pick every place that hurts.</p>
            <Picked answers={answers} onRemove={(c) => answer(at, (a) => removeComplaint(a, c), true)} />
            <PartPicker answers={answers} onPick={(part, side) => answer(at, (a) => pickPart(a, part, side), true)} />
            {forward}
          </>
        ),
      };
    if (kind === "same") {
      const title = `Did one incident cause ${answers.complaints.length > 2 ? "all of these" : "both"}?`;
      return {
        title,
        body: (
          <>
            <Picked answers={answers} onRemove={(c) => answer("where", (a) => removeComplaint(a, c), true)} />
            <Tiles label={title} choices={YES_NO} value={answers.same} keys onChoose={(v) => answer(at, (a) => setSame(a, v))} />
          </>
        ),
      };
    }
    if (kind === "what") {
      const title = about ? `What happened to the ${nameOf(about).replace(/^the /, "")}?` : "What happened?";
      return {
        title,
        body: <Tiles label={title} choices={CAUSES} value={event.what} keys onChoose={(what) => answer(at, (a) => setEvent(a, scope, { what }))} />,
      };
    }
    if (kind === "when") {
      const injury = event.what && !["none", "unsure"].includes(event.what);
      const title = `When did ${about ? `the ${nameOf(about).replace(/^the /, "")} problem` : "it"} ${injury ? "happen" : "start"}?`;
      return {
        title,
        body: <Tiles label={title} choices={BEGAN} value={event.when} keys onChoose={(when) => answer(at, (a) => setEvent(a, scope, { when }))} />,
      };
    }
    if (kind === "seen") {
      const title = "Have you already been evaluated for this problem?";
      const { seen, seenAt, seenWhen } = answers;
      return {
        title,
        body: (
          <>
            <Tiles label={title} choices={YES_NO} value={seen} keys={seen !== "yes"} onChoose={(v) => answer(at, (a) => setSeen(a, v), v === "yes")} />
            {seen === "yes" && (
              <>
                <h3>Where? Optional</h3>
                <Tiles
                  label="Where they were evaluated"
                  choices={SEEN_AT}
                  value={seenAt}
                  onChoose={(v) => answer(at, (a) => setSeen(a, "yes", v === a.seenAt ? undefined : v, a.seenWhen), v === seenAt || !seenWhen)}
                />
                <h3>When? Optional</h3>
                <Tiles
                  label="When they were evaluated"
                  choices={SEEN_WHEN}
                  value={seenWhen}
                  onChoose={(v) => answer(at, (a) => setSeen(a, "yes", a.seenAt, v === a.seenWhen ? undefined : v), v === seenWhen || !seenAt)}
                />
                {forward}
              </>
            )}
          </>
        ),
      };
    }
    const title = "Are you an established patient with one of our orthopedic providers?";
    return {
      title,
      body: (
        <>
          <Tiles
            label={title}
            choices={YES_NO}
            value={answers.established}
            keys={answers.established !== "yes"}
            onChoose={(v) => answer(at, (a) => setEstablished(a, v), v === "yes")}
          />
          {answers.established === "yes" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                change((d) => pass(d, at));
              }}
            >
              <label className="desk-field">
                Provider’s name. Optional
                <input
                  type="text"
                  autoComplete="off"
                  maxLength={60}
                  value={answers.provider ?? ""}
                  onChange={(e) => note((a) => setEstablished(a, "yes", e.target.value), "provider")}
                />
              </label>
              <div className="desk-next">
                <button type="submit" className="desk-main">
                  Continue
                </button>
              </div>
            </form>
          )}
        </>
      ),
    };
  }

  const shown = step && question(step);
  const completeButton = (
    <button type="button" className={`desk-main ${step ? "is-early" : ""}`} disabled={!hasStarted(record)} onClick={finish}>
      <Icon name="check" />
      Complete pre-intake
    </button>
  );

  return (
    <div className="page">
      <div className="page-main">
        <section className="patient-bar desk-bar" aria-label="Selected patient">
          <div className="patient-id">
            <h1>
              <button type="button" className="patient-switch" aria-label={`${patient.name}, change patient`} onClick={openPatientPicker}>
                {patient.name}
                <Icon name="switch" />
              </button>
            </h1>
            <div className="patient-line">
              <p className="muted">Born {patient.birthDate ? formatDate(patient.birthDate) : "not recorded"}</p>
              <SyntheticLabel />
            </div>
          </div>
          <button type="button" className="button desk-staff" aria-haspopup="dialog" onClick={() => setDialog("staff")}>
            <Icon name="staff" />
            Get clinical staff
          </button>
        </section>
        <div className="desk-roles">
          <RoleSwitch />
          <div className="phone-only">
            <ModeToggle />
          </div>
        </div>

        <main>
          <div className="desk">
            {!entry && (
              <section className="desk-progress" aria-label="Registration" data-listing={listing}>
                <h2>Registration</h2>
                <button type="button" className="desk-now" aria-expanded={listing} onClick={() => setListing(!listing)}>
                  <span>
                    {step ? `${TOPICS.findIndex((t) => t.id === topic) + 1} of ${TOPICS.length}` : "Last step"}
                    <b>{step ? TOPICS.find((t) => t.id === topic)!.label : "Check and complete"}</b>
                  </span>
                  <Icon name="down" />
                  <span className="desk-meter" aria-hidden="true">
                    {TOPICS.map((t) => (
                      <i key={t.id} data-now={t.id === topic || undefined} data-done={doneTopics.includes(t) || undefined} />
                    ))}
                  </span>
                </button>
                <ol>
                  {TOPICS.map((t) => {
                    const done = doneTopics.includes(t);
                    const lines = facts.filter((f) => topicFor(f.key) === t.id);
                    const open = lines.some((f) => f.open);
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          aria-current={t.id === topic ? "step" : undefined}
                          data-state={!done ? "todo" : open ? "open" : "done"}
                          onClick={() => {
                            setListing(false);
                            goToStep(id, stepsOf(answers).find((s) => topicOf(s) === t.id));
                          }}
                        >
                          <Icon name={!done ? "open" : open ? "unsure" : "check"} />
                          <span>
                            <small>{t.label}</small>
                            {done && <b>{lines.map((f) => f.text).join(". ")}</b>}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}

            <section className="desk-card">
              {entry ? (
                <div className="desk-question">
                  <h2 ref={heading} tabIndex={-1}>
                    Pre-intake complete, {timeOf(entry.at)}
                  </h2>
                  <p className="desk-hint">
                    {record.used
                      ? "The medical assistant has worked with this, so it is locked. Tell them if something is wrong."
                      : "The medical assistant checks every answer with the patient. You can reopen this until they do."}
                  </p>
                  <Lines answers={entry.answers} />
                  <div className="desk-actions">
                    <Link className="desk-main" href={href("/visit", id)}>
                      See it as the medical assistant
                    </Link>
                    {!record.used && (
                      <button type="button" className="button" onClick={() => reopen(id)}>
                        Reopen
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {step && shown ? (
                    <div className="desk-question" key={step}>
                      <div className="desk-title">
                        <h2 ref={heading} tabIndex={-1}>
                          {shown.title}
                        </h2>
                        <button type="button" className="text-button" onClick={() => change((d) => skip(d, step))}>
                          Skip<span className="sr-only"> this question</span>
                        </button>
                      </div>
                      {shown.body}
                    </div>
                  ) : (
                    <div className="desk-question">
                      <h2 ref={heading} tabIndex={-1}>
                        Read this back
                      </h2>
                      <Lines answers={written} />
                      <div className="desk-readback" role="group" aria-labelledby="desk-readback">
                        <p id="desk-readback">Who agreed? Optional</p>
                        <div className="chips">
                          {READ_BACK.map(([who, label]) => (
                            <button
                              key={who}
                              type="button"
                              className="chip"
                              aria-pressed={readBack === who}
                              onClick={() => setReadBack(readBack === who ? undefined : who)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="desk-next">{completeButton}</div>
                    </div>
                  )}
                  <div className="desk-also">
                    <p>Only if the patient mentions it</p>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={Boolean(answers.followup)}
                      onClick={() => note((a) => setFlag(a, "followup", !a.followup))}
                    >
                      Follow-up appointment
                    </button>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={Boolean(answers.surgery)}
                      onClick={() => note((a) => setFlag(a, "surgery", !a.surgery))}
                    >
                      After a surgery
                    </button>
                    <label className="desk-field">
                      Reason for the visit, in their own words. Optional
                      <input
                        type="text"
                        autoComplete="off"
                        maxLength={160}
                        value={words}
                        onChange={(e) => note((a) => ({ ...a, words: e.target.value }), "words")}
                      />
                    </label>
                  </div>
                </>
              )}
            </section>

            <section className="desk-tools" aria-label="Pre-intake">
              {record.asks.map((ask, i) => (
                <p key={i}>
                  <small>Noted for clinical staff</small> “{ask}”
                </p>
              ))}
              {!entry && (
                <>
                  <div>
                    <button type="button" className="text-button" disabled={!undoable} onClick={undo}>
                      <Icon name="undo" />
                      Undo
                    </button>
                    <button
                      type="button"
                      className="text-button"
                      aria-haspopup="dialog"
                      disabled={!hasStarted(record) && answers.words === undefined}
                      onClick={() => setDialog("reset")}
                    >
                      <Icon name="reset" />
                      Reset pre-intake
                    </button>
                  </div>
                  {step && completeButton}
                  {step && <p className="fine">You can complete it early. Open questions go on as “not asked”.</p>}
                </>
              )}
            </section>
          </div>
        </main>
        <Footer />
      </div>

      {dialog === "staff" && (
        <StaffDialog
          patientId={id}
          onClose={(noted) => {
            setDialog(undefined);
            if (noted) announce("Note added for clinical staff");
          }}
        />
      )}
      {dialog === "reset" && (
        <Modal label="Reset pre-intake" className="reset-dialog" onClose={() => setDialog(undefined)}>
          <div className="panel-head">
            <h2>Reset pre-intake?</h2>
            <button type="button" className="icon-button" aria-label="Cancel reset" onClick={() => setDialog(undefined)}>
              <Icon name="close" />
            </button>
          </div>
          <div className="reset-choices">
            <section className="reset-choice">
              <p>
                <b>Clears</b> every answer here, and changes to the reason for the visit.
              </p>
              <p>
                <b>Keeps</b> the patient, the chart and notes for clinical staff.
              </p>
              <button
                type="button"
                className="button"
                onClick={() => {
                  change(() => NEW_DRAFT);
                  setDialog(undefined);
                  announce("Pre-intake reset. Undo brings it back.");
                }}
              >
                Reset pre-intake
              </button>
            </section>
            <p className="fine">Undo brings back what was cleared, until this page is reloaded or closed.</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

const topicFor = (key: string): Topic | undefined => {
  const [first] = key.split(":");
  return first === "side" || first === "same" ? "where" : TOPICS.find((t) => t.id === first)?.id;
};

function Lines({ answers }: { answers: DeskAnswers }) {
  return (
    <ul className="desk-lines">
      {answers.words && <li className="is-words">“{answers.words}”</li>}
      {factsOf(answers).map((f) => (
        <li key={f.key} data-open={f.open}>
          <Icon name={f.open ? "unsure" : "check"} />
          {f.text}
        </li>
      ))}
    </ul>
  );
}
