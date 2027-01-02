"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useDesk } from "@/components/desk/useDesk";
import { useShell } from "@/components/layout/ShellContext";
import { Icon, StatusGlyph } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { useMedia } from "@/components/ui/useMedia";
import { formatDate, plural } from "@/lib/dates";
import { staffItems } from "@/lib/intake/desk";
import { hasStarted, markUsed } from "@/lib/intake/deskStore";
import { discard, verify } from "@/lib/intake/handoff";
import { drawingsFor } from "@/lib/intake/body/drawings";
import { describeMarker, markedBeside } from "@/lib/intake/body/markers";
import { buildPreview, MAP } from "@/lib/intake/preview";
import { optionOf, PADS, STEPS, titleOf, type Question, type StepId } from "@/lib/intake/questions";
import { recordOutcome } from "@/lib/intake/discrepancy";
import { eventIn, regionsIn } from "@/lib/intake/shorthand";
import { keepUnrecorded, readUnrecorded, setPrefs } from "@/lib/intake/store";
import { continues, NO_EDITS, type Edits } from "@/lib/intake/capture/confirm";
import type { Answer, Group, Informant, Registration, Visit } from "@/lib/intake/types";
import {
  addConcern,
  addNote,
  answerIn,
  concernOf,
  confirmReason,
  conflictsIn,
  emptyVisit,
  isAnswered,
  lacksSide,
  markSeparate,
  needsRelation,
  openQuestions,
  questionsIn,
  removeNote,
  resetConcern,
  setAnswer,
  setPlace,
  share,
  unshare,
} from "@/lib/intake/visit";
import { SIMULATED_TODAY } from "@/lib/simulation/today";
import BodyMap from "./BodyMap";
import ChartCheck from "./ChartCheck";
import ConcernEditor from "./ConcernEditor";
import OnFile from "./OnFile";
import PlacePicker, { type Place } from "./PlacePicker";
import DeskSummary from "./DeskSummary";
import NaturalCapture from "./NaturalCapture";
import QuestionRow, { focusQuestion, shownQuestions, type Given } from "./QuestionRow";
import Relation from "./Relation";
import ResetDialog from "./ResetDialog";
import Review from "./Review";
import RoomingBar from "./RoomingBar";
import SharedAnswers from "./SharedAnswers";
import ShorthandLine from "./ShorthandLine";
import StaffItems from "./StaffItems";
import { useDiscrepancies } from "./useDiscrepancies";
import { usePrefs, useVisit } from "./useVisit";

const padOf = (step: StepId) => PADS.find((p) => p.steps.includes(step))!;

// Today's visit. One set of answers with two ways to collect it: Quick Capture shows the
// whole sheet on a wide screen and one screenful at a time on a phone, Guided Capture goes
// step by step with suggested wording. Which one is on changes nothing that was recorded.
export default function VisitWorkspace({
  patientId,
  registration: written,
}: {
  patientId: string;
  registration?: Registration;
}) {
  const { announce } = useShell();
  const { visit, change, undoable, undo } = useVisit(patientId);
  const { record: desk } = useDesk(patientId);
  const { entry } = desk;
  // A finished pre-intake takes the place of the one written sentence.
  const words = entry?.answers.words;
  const registration = useMemo<Registration | undefined>(
    () => (entry ? (words ? { reason: words, by: "front-desk" } : undefined) : written),
    [entry, words, written],
  );
  const { mode, review, rooming: roomingPref } = usePrefs();
  const guided = mode === "guided";
  // On a phone the visit takes the whole screen: the app's own navigation steps aside, and
  // the concerns move down to the thumb.
  const rooming = useMedia("(width < 760px)", false) && roomingPref === "on";
  const comparison = useDiscrepancies(visit);

  const [currentId, setCurrentId] = useState<string>();
  const [step, setStep] = useState<StepId>("what");
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [typing, setTyping] = useState(false); // the shorthand line, on narrow screens
  const [resetting, setResetting] = useState(false);
  const [unfolded, setUnfolded] = useState<boolean>(); // the registration, when someone chose
  const [cleared, setCleared] = useState<{ what: string; done: string; visit: Visit; n: number; shorthand: string; drafts: Drafts; described: string; edits: Edits }>(); // shown until the next change
  const [shorthand, setShorthand] = useState(() => readUnrecorded(patientId).shorthand); // typed and not recorded yet
  const [described, setDescribed] = useState(() => readUnrecorded(patientId).described); // whole sentences, the same
  const [edits, setEdits] = useState(() => readUnrecorded(patientId).edits); // and what was corrected in them
  const [describing, setDescribing] = useState(false);
  const [added, setAdded] = useState<{ visit: Visit; text: string; edits: Edits }>(); // so that undo brings the text back
  const [drafts, setDrafts] = useState<Drafts>(() => readUnrecorded(patientId).notes); // the same for "Anything else", by concern
  const [map, setMap] = useState<{ concern: string; marker?: number; large?: boolean }>(); // the body map, and the marker it opens with
  const [sheet, setSheet] = useState(false); // the review, on narrow screens
  const [opened, setOpened] = useState<string[]>([]); // shared answers being changed
  const [untucked, setUntucked] = useState<string[]>([]); // optional questions that were opened
  const rail = useRef<HTMLDivElement>(null);
  const work = useRef<HTMLDivElement>(null);
  const target = useRef<string | null>(null);
  const [, wake] = useState(0);
  const paging = useRef(false);

  const current =
    (currentId && concernOf(visit, currentId)) || concernOf(visit, visit.primary ?? "") || visit.concerns[0];
  const choosing = picking || !current;
  const mentioned = useMemo(() => regionsIn(registration?.reason ?? ""), [registration]);
  const offers = mentioned.filter((m) => !visit.concerns.some((c) => c.region === m.region));
  // Worth one press only if it saves some: several body parts, or one and what happened.
  const event = useMemo(() => eventIn(registration?.reason ?? ""), [registration]);
  const [first, ...others] = mentioned.map((m) => titleOf(m).toLowerCase());
  const happened = event.map((e) => e.text.toLowerCase()).join(", ");
  const all =
    visit.concerns.length || !first || mentioned.length + event.length < 2
      ? undefined
      : [happened ? `${first} (${happened})` : first, ...others].join(" and ");
  const preview = useMemo(
    () =>
      buildPreview(
        visit,
        registration,
        mentioned.map((m) => m.region),
      ),
    [visit, registration, mentioned],
  );

  useEffect(() => keepUnrecorded(patientId, { shorthand, notes: drafts, described, edits }), [patientId, shorthand, drafts, described, edits]);
  // The ID of a concern that was taken back is used again, and must not bring its text along.
  if (Object.keys(drafts).some((id) => !concernOf(visit, id)))
    setDrafts(Object.fromEntries(Object.entries(drafts).filter(([id]) => concernOf(visit, id))));

  // It is in the way of nothing: until it is dealt with it stands open, but only before the
  // first concern, and rooming can begin beside it, after it or without it.
  const pending = Boolean(entry) && (!visit.desk || visit.desk.state === "checking");
  const deskOpen = Boolean(entry) && (unfolded ?? (pending && !visit.concerns.length));
  const deskFirst = deskOpen && pending && !visit.concerns.length;
  const forStaff = useMemo(() => staffItems(desk.asks, entry), [desk.asks, entry]);

  // Goes to a question once the screen that holds it is there.
  useEffect(() => {
    if (paging.current) {
      paging.current = false;
      const box = work.current!.getBoundingClientRect();
      // Lifts the new questions under the patient's name when they would not fit otherwise.
      if (rail.current?.offsetParent && (box.top < 0 || box.bottom > window.innerHeight - 130))
        work.current!.scrollIntoView({ block: "start" });
    }
    if (!target.current) return;
    // A render can come before the one that shows the question, so the wish stays until then.
    const row = document.getElementById(`q-${target.current}`);
    if (!row) return;
    target.current = null;
    focusQuestion(row);
  });
  function aim(question: string | null) {
    target.current = question;
    wake((n) => n + 1);
  }

  // ---- Moving

  function goTo(next: StepId) {
    setStep(next);
    target.current = null;
    paging.current = true;
  }

  function open(concernId: string, question?: string) {
    const concern = concernOf(visit, concernId);
    if (!concern) return;
    const marker = question?.startsWith(`${MAP}-`) ? Number(question.slice(MAP.length + 1)) : undefined;
    if (marker) setMap({ concern: concernId, marker, large: true });
    const q = questionsIn(visit, concern).find((x) => x.id === (marker ? "spots" : question));
    if (q?.group && concern.shared[q.group]) setOpened([...opened, `${concernId}:${q.group}`]);
    setCurrentId(concernId);
    setPicking(false);
    setEditing(false);
    setSheet(false);
    if (q) setStep(q.step);
    aim((!marker && q?.id) || null);
  }

  const isHidden = (c: NonNullable<typeof current>, q: Question) =>
    Boolean(q.group && c.shared[q.group] && !opened.includes(`${c.id}:${q.group}`));

  // After an answer that needs no more presses, the next open question comes up. On a wide
  // Quick Capture everything is in view already, so only the keyboard moves.
  function advance(after: Visit, id: string, from: string | null, keyboard: boolean) {
    const concern = concernOf(after, id);
    if (!concern) return;
    const all = questionsIn(after, concern).filter((q) => !isHidden(concern, q));
    const at = all.findIndex((q) => q.id === from);
    const next = all.slice(at + 1).find((q) => !q.optional && !isAnswered(after, concern, q));
    if (!next) return;
    const paged = guided || Boolean(rail.current?.offsetParent);
    if (paged) {
      const same = at >= 0 && (guided ? next.step === all[at].step : padOf(next.step) === padOf(all[at].step));
      if (!same) goTo(next.step);
      aim(next.id);
    } else if (keyboard) aim(next.id);
  }

  // ---- Changing

  function onAnswer(q: Question, answer: Answer | undefined, given: Given) {
    if (!current) return;
    const after = change(
      (v) => setAnswer(v, current.id, q, answer),
      given.merge && `${current.id}:${q.id}:${given.merge}`,
    );
    if (given.final) advance(after, current.id, q.id, given.keyboard);
  }

  function add(place: Place, keyboard: boolean) {
    let id = "";
    const after = change((v) => {
      const added = addConcern(v, place);
      id = added.id;
      return added.visit;
    });
    setCurrentId(id);
    setPicking(false);
    setStep("what");
    announce(`${titleOf(place)} added`);
    if (!needsRelation(after, concernOf(after, id)!)) advance(after, id, null, keyboard);
  }

  function confirm(keyboard: boolean) {
    let id = "";
    const after = change((v) => {
      const confirmed = confirmReason(v, mentioned, event);
      id = confirmed.id;
      return confirmed.visit;
    });
    setCurrentId(id);
    setPicking(false);
    setStep("what");
    announce(`${all} confirmed`);
    advance(after, id, null, keyboard);
  }

  function checkDesk(change1: (v: Visit) => Visit, merge?: string) {
    markUsed(patientId);
    change(change1, merge);
  }

  function verifyDesk() {
    markUsed(patientId);
    const after = change((v) => verify(v, entry!));
    setUnfolded(undefined);
    setPicking(false);
    setStep("what");
    announce("Registration verified");
    const id = after.primary;
    if (!id) return;
    setCurrentId(id);
    advance(after, id, null, false);
  }

  function relate(withId: string | null, groups: Group[], keyboard: boolean) {
    if (!current) return;
    const after = change((v) => (withId ? share(v, current.id, withId, groups) : markSeparate(v, current.id)));
    const concern = concernOf(after, current.id)!;
    const all = questionsIn(after, concern).filter((q) => !(q.group && concern.shared[q.group]));
    const next = all.find((q) => !q.optional && !isAnswered(after, concern, q));
    if (!next) return;
    goTo(next.step);
    if (keyboard || rail.current?.offsetParent) aim(next.id);
  }

  // Everything on the screen that is not part of the visit starts over with it.
  function reset(what: string, change1: (v: Visit) => Visit, done = "reset") {
    const after = change(change1);
    setCleared({ what, done, visit: after, n: (cleared?.n ?? 0) + 1, shorthand, drafts, described, edits });
    // Text of a concern that is still there has nothing to do with the reset.
    const kept = Object.entries(drafts).filter(([id]) => concernOf(after, id)?.answers && id !== current?.id);
    setDrafts(Object.fromEntries(kept));
    if (!after.concerns.length) {
      setShorthand("");
      setDescribed("");
      setEdits(NO_EDITS);
    }
    setResetting(false);
    setPicking(false);
    setEditing(false);
    setTyping(false);
    setOpened([]);
    setUntucked([]);
    setStep("what");
    target.current = null;
    setUnfolded(undefined);
    announce(`${what} ${done}. Undo brings it back.`);
  }

  function undoLast() {
    const back = cleared?.visit === visit ? cleared : undefined;
    if (added?.visit === visit && !described) {
      setDescribed(added.text);
      setEdits(added.edits);
    }
    undo();
    setUnfolded(undefined);
    announce(back ? `${back.what} is back` : "Last change undone");
    if (!back) return;
    setShorthand(shorthand || back.shorthand);
    if (!described) {
      setDescribed(back.described);
      setEdits(back.edits);
    }
    setDrafts({ ...back.drafts, ...Object.fromEntries(Object.entries(drafts).filter(([, text]) => text)) });
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.visit [aria-label="Reset"]')?.focus());
  }

  // Without a pre-intake the visit is ready as it is, so this only goes to its first question.
  function beginRooming() {
    const first = work.current!.querySelector<HTMLElement>(".pick button");
    first?.closest(".pick")!.scrollIntoView({ block: "start" });
    first?.focus({ preventScroll: true });
  }

  const isTucked = (q: Question) =>
    Boolean(q.tucked && current) &&
    !guided &&
    !answerIn(visit, current!, q) &&
    !untucked.includes(`${current!.id}:${q.id}`);

  const summary = (
    <Review
      visit={visit}
      change={change}
      comparison={comparison}
      preview={preview}
      registration={registration}
      onOpen={open}
      onRemoveNote={(id, note) => change((v) => removeNote(v, id, note))}
    />
  );
  const questions = current ? questionsIn(visit, current) : [];
  const mapHere = Boolean(map && !map.large && map.concern === current?.id); // open among the questions
  const openNow = current ? openQuestions(visit, current) : [];
  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const openIn = (steps: readonly StepId[]) => openNow.filter((q) => steps.includes(q.step)).length;
  const has = (steps: readonly StepId[]) =>
    current && questions.some((q) => steps.includes(q.step) && isAnswered(visit, current, q));
  const fill = (steps: readonly StepId[]) => (!has(steps) ? "none" : openIn(steps) ? "some" : "all");
  const missing = (steps: readonly StepId[]) => {
    const n = openIn(steps);
    return n ? `, ${n} not asked` : ", complete";
  };

  const concerns = (
    <div className="concerns" role="group" aria-label="Concerns today">
      {[...visit.concerns]
        .sort((a, b) => +a.id.slice(1) - +b.id.slice(1))
        .map((c) => {
          const on = c.id === current?.id && !picking;
          return (
            <span key={c.id} className="concern" data-on={on}>
              <button
                type="button"
                className="concern-name"
                aria-pressed={on}
                aria-expanded={rooming && on ? editing : undefined}
                onClick={() => {
                  setCurrentId(c.id);
                  setPicking(false);
                  setEditing(rooming && on && !editing);
                  // Where this concern was left: first how it is related, then its first gap.
                  if (c.id !== current?.id)
                    goTo(needsRelation(visit, c) ? "what" : (openQuestions(visit, c)[0]?.step ?? "what"));
                }}
              >
                {titleOf(c)}
                {rooming && on && <Icon name="down" />}
                {visit.concerns.length > 1 && c.id === visit.primary && <small>Primary</small>}
              </button>
              {on && !rooming && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Change ${titleOf(c).toLowerCase()}`}
                  aria-expanded={editing}
                  onClick={() => setEditing(!editing)}
                >
                  <Icon name="more" />
                </button>
              )}
            </span>
          );
        })}
      {visit.concerns.length > 0 && (
        <button type="button" className="concern-add" aria-pressed={picking} onClick={() => setPicking(!picking)}>
          <Icon name={picking ? "close" : "add"} />
          <span>{picking ? "Cancel" : "Add"}</span>
        </button>
      )}
    </div>
  );
  const undoButton = (
    <>
      <button
        type="button"
        className="icon-button"
        aria-label="Undo"
        disabled={!undoable}
        onClick={undoLast}
      >
        <Icon name="undo" />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Reset"
        aria-haspopup="dialog"
        disabled={!visit.concerns.length && !visit.informant && !visit.desk}
        onClick={() => setResetting(true)}
      >
        <Icon name="reset" />
      </button>
    </>
  );
  const typeButton = (
    <button
      type="button"
      className={rooming ? "icon-button" : "rail-item"}
      aria-pressed={typing}
      aria-label="Type"
      onClick={() => {
        setTyping(!typing);
        if (!typing) requestAnimationFrame(() => document.getElementById("shorthand")?.focus());
      }}
    >
      <Icon name="type" />
      {!rooming && "Type"}
    </button>
  );
  const compare = (question: string) => {
    const d = comparison.found.find((x) => x.concernId === current?.id && x.question === question);
    return (
      d && (
        <ChartCheck
          of={d}
          place={titleOf(current!).toLowerCase()}
          onOutcome={(outcome) => change((v) => recordOutcome(v, d.concernId, d.question, outcome))}
          onChange={() => aim(d.question)}
        />
      )
    );
  };
  const left = preview.open + preview.concerns.filter((c) => c.noSide || c.unrelated || c.unfelt).length;

  return (
    <div className="visit" data-mode-is={mode} data-review={review} data-typing={typing} data-rooming={roomingPref} data-desk-first={deskFirst || undefined}>
      <RoomingBar comparison={comparison} />
      {(entry || forStaff.length > 0) && (
        <div className="from-desk">
          {forStaff.some((i) => !desk.reviewed[i.id]) && <StaffItems record={desk} items={forStaff} />}
          {entry && (
            <DeskSummary
              visit={visit}
              entry={entry}
              open={deskOpen}
              onOpen={setUnfolded}
              onChange={checkDesk}
              onVerify={verifyDesk}
              onDiscard={() => {
                markUsed(patientId);
                reset("Registration", discard, "discarded");
              }}
              onUndo={deskFirst && undoable ? undoLast : undefined}
              onAsk={open}
            />
          )}
          {forStaff.length > 0 && forStaff.every((i) => desk.reviewed[i.id]) && <StaffItems record={desk} items={forStaff} />}
        </div>
      )}
      <section
        className="visit-stage"
        aria-labelledby="visit-title"
        data-choosing={choosing}
        data-idle={!choosing && !typing && offers.length === 0}
      >
        <div className="visit-head">
          <h2 id="visit-title" className={visit.concerns.length ? "sr-only" : undefined}>
            Today’s Visit <small>{formatDate(SIMULATED_TODAY)}</small>
          </h2>
          {!rooming && concerns}
          <div className="visit-tools">
            {!rooming && undoButton}
            <div className="segments" role="group" aria-label="Capture mode">
              {(["quick", "guided"] as const).map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} onClick={() => setPrefs({ mode: m })}>
                  {m === "quick" ? "Quick" : "Guided"}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="button review-toggle"
              aria-expanded={review === "open"}
              aria-controls="visit-review"
              onClick={() => setPrefs({ review: review === "open" ? "closed" : "open" })}
            >
              <Icon name="review" />
              HPI
            </button>
            {roomingPref === "off" && (
              <button type="button" className="button phone-only" onClick={() => setPrefs({ rooming: "on" })}>
                Rooming Mode
              </button>
            )}
          </div>
        </div>

        {!entry && (choosing || (registration && offers.length > 0)) && (
          <div className="front-desk">
            {registration ? (
              <p>
                <small>Front desk wrote</small> “{registration.reason}”
              </p>
            ) : null}
            {all && (
              <button type="button" className="chip is-confirm" onClick={(e) => confirm(e.detail === 0)}>
                <Icon name="check" />
                Confirm {all}
              </button>
            )}
            {offers.map((o) => (
              <button
                key={`${o.region}${o.side}`}
                type="button"
                className="chip is-offer"
                onClick={(e) => add(o, e.detail === 0)}
              >
                <Icon name="add" />
                {titleOf(o)}
              </button>
            ))}
            {!visit.concerns.length && (
              <button type="button" className="chip begin-rooming" onClick={beginRooming}>
                Begin rooming
                <small>{hasStarted(desk) ? "Pre-intake not finished" : "No pre-intake"}</small>
              </button>
            )}
          </div>
        )}

        <ShorthandLine
          text={shorthand}
          setText={setShorthand}
          visit={visit}
          concernId={current?.id}
          onRecord={(reading) => {
            change(() => reading.visit);
            if (reading.concernId) setCurrentId(reading.concernId);
            setPicking(false);
          }}
          onDescribe={() => setDescribing(true)}
          described={Boolean(described.trim())}
          onDown={() => {
            const first = shownQuestions()[0];
            if (first) focusQuestion(first);
          }}
        />
      </section>

      <div className="visit-work" ref={work}>
        {cleared?.visit === visit && (
          <div className="cleared">
            <Icon name="reset" />
            <p>
              {cleared.what} was {cleared.done}.
            </p>
            <button type="button" className="button" autoFocus onClick={undoLast}>
              <Icon name="undo" />
              Undo {cleared.done === "reset" ? "reset" : "discard"}
            </button>
          </div>
        )}
        {deskFirst ? null : choosing ? (
          <section className="pick" aria-labelledby="pick-title">
            <h2 id="pick-title">{current ? "What else bothers them?" : "What bothers them most?"}</h2>
            <PlacePicker onPick={add} />
          </section>
        ) : (
          <>
            {editing && (
              <ConcernEditor visit={visit} concern={current} onChange={change} onClose={() => setEditing(false)} />
            )}
            {lacksSide(current) && !editing && (
              <div className="ask-side" role="group" aria-label={`Which ${titleOf(current).toLowerCase()}`}>
                <b>Which side?</b>
                <div className="chips">
                  {(["left", "both", "right"] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      className="chip"
                      onClick={() => change((v) => setPlace(v, current.id, { side }))}
                    >
                      {side[0].toUpperCase() + side.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {guided && (
              <ol className="path" aria-label="Rooming sequence">
                {STEPS.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      aria-current={s.id === step ? "step" : undefined}
                      aria-label={`${s.label}${missing([s.id])}`}
                      data-fill={fill([s.id])}
                      onClick={() => goTo(s.id)}
                    >
                      <span className={`node is-${s.id}`}>
                        <Icon name={s.icon} />
                      </span>
                      <span className="path-label">{s.label}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}

            <div className="sheet-of-steps" key={`${current.id}:${cleared?.n}`}>
              {STEPS.map((s) => {
                const here = questions.filter((q) => q.step === s.id);
                // Shared answers are read out once, where their first question stands.
                const groups = (["event", "care"] as const).filter(
                  (g) => questions.find((q) => q.group === g && isHidden(current, q))?.step === s.id,
                );
                const relation = s.id === "what" && needsRelation(visit, current);
                return (
                  <section
                    key={s.id}
                    className="step"
                    data-current={s.id === step}
                    data-on-pad={padOf(s.id) === padOf(step)}
                    data-empty={!groups.length && here.every((q) => isHidden(current, q))}
                    data-fill={fill([s.id])}
                    aria-labelledby={`step-${s.id}`}
                  >
                    <span className={`node is-${s.id}`} aria-hidden="true">
                      <Icon name={s.icon} />
                    </span>
                    <h2 id={`step-${s.id}`}>{s.label}</h2>
                    <div className="step-questions">
                      {relation && <Relation visit={visit} concern={current} onRelate={relate} />}
                      {groups.map((g) => (
                        <SharedAnswers
                          key={g}
                          visit={visit}
                          concern={current}
                          group={g}
                          onOpen={() => setOpened([...opened, `${current.id}:${g}`])}
                          onSplit={() => change((v) => unshare(v, current.id, g))}
                        />
                      ))}
                      {here
                        .filter((q) => !isHidden(current, q) && !isTucked(q))
                        .map((q) => (
                          <Fragment key={q.id}>
                            <QuestionRow
                              q={q}
                              answer={answerIn(visit, current, q)}
                              guided={guided}
                              parts={q.id === "response" ? treatmentsOf(visit, current) : undefined}
                              answered={isAnswered(visit, current, q)}
                              marked={markedBeside(current, q.id).map(describeMarker)}
                              onMap={drawingsFor(current.region).length ? () => (q.id === "spots" ? setMap(mapHere ? undefined : { concern: current.id }) : setMap({ concern: current.id, marker: markedBeside(current, q.id)[0]?.id, large: true })) : undefined}
                              mapOpen={q.id === "spots" && mapHere}
                              onAnswer={(a, given) => onAnswer(q, a, given)}
                            >
                              {q.id === "spots" && mapHere && (
                                <BodyMap
                                  key={`${current.id}:${current.region}:${current.side}`}
                                  visit={visit}
                                  concern={current}
                                  marker={map?.marker}
                                  change={change}
                                  undo={undo}
                                  onLarger={(marker) => setMap({ concern: current.id, marker, large: true })}
                                  onClose={() => {
                                    setMap(undefined);
                                    requestAnimationFrame(() => document.getElementById("q-spots")?.focus());
                                  }}
                                />
                              )}
                            </QuestionRow>
                            {conflictsIn(visit, current)
                              .filter((x) => x.question === q.id)
                              .map((x) => (
                                <p key={x.text} className="review-flag">
                                  <StatusGlyph kind="unknown" />
                                  {x.text} Ask again.
                                </p>
                              ))}
                            {compare(q.id)}
                          </Fragment>
                        ))}
                      {here.some((q) => !isHidden(current, q) && isTucked(q)) && (
                        <div className="tucked">
                          {here
                            .filter((q) => !isHidden(current, q) && isTucked(q))
                            .map((q) => (
                              <button
                                key={q.id}
                                type="button"
                                className="chip is-quiet"
                                onClick={() => {
                                  setUntucked([...untucked, `${current.id}:${q.id}`]);
                                  aim(q.id);
                                }}
                              >
                                <Icon name="add" />
                                {q.label}
                              </button>
                            ))}
                        </div>
                      )}
                      {s.id === "tried" && (
                        <OfferCare visit={visit} current={current} onUse={(id) => relate(id, ["care"], false)} />
                      )}
                      {s.id === "before" && <OnFile />}
                    </div>
                  </section>
                );
              })}
              <div className="step-end">
                <AddNote
                  text={drafts[current.id] ?? ""}
                  setText={(text) => setDrafts({ ...drafts, [current.id]: text })}
                  onAdd={(text) => change((v) => addNote(v, current.id, text))}
                />
                <label className="informant">
                  Answers from
                  <select
                    value={visit.informant ?? ""}
                    onChange={(e) =>
                      change((v) => ({ ...v, informant: (e.target.value || undefined) as Informant | undefined }))
                    }
                  >
                    <option value="">Not recorded</option>
                    <option value="patient">The patient</option>
                    <option value="parent">Parent or guardian</option>
                    <option value="other">Someone else</option>
                  </select>
                </label>
              </div>
            </div>
          </>
        )}
      </div>

      <aside id="visit-review" className="visit-review" aria-label="HPI preview">
        <h2>HPI preview</h2>
        {summary}
      </aside>

      <div className="rail" ref={rail} role="group" aria-label="Go to">
        {rooming
          ? (visit.concerns.length > 0 || undoable) && (
              <div className="dock">
                {concerns}
                {current && typeButton}
                {undoButton}
              </div>
            )
          : current && !choosing && visit.concerns.length > 1 && <p className="rail-concern">{titleOf(current)}</p>}
        {guided ? (
          <>
            <button
              type="button"
              className="rail-item"
              disabled={choosing || stepIndex === 0}
              onClick={() => goTo(STEPS[stepIndex - 1].id)}
            >
              <Icon name="prev" />
              Back
            </button>
            {stepIndex < STEPS.length - 1 ? (
              <button
                type="button"
                className="rail-next"
                disabled={choosing}
                onClick={() => goTo(STEPS[stepIndex + 1].id)}
              >
                Next: {STEPS[stepIndex + 1].label}
              </button>
            ) : (
              <button type="button" className="rail-next" disabled={choosing} onClick={() => setPicking(true)}>
                Add a concern
              </button>
            )}
          </>
        ) : (
          <>
            {!rooming && typeButton}
            {PADS.map((p) => (
              <button
                key={p.id}
                type="button"
                className="rail-item is-pad"
                disabled={choosing}
                aria-current={!choosing && p.steps.includes(step) ? "step" : undefined}
                aria-label={choosing ? p.label : `${p.label}${missing(p.steps)}`}
                data-fill={fill(p.steps)}
                onClick={() => goTo(p.steps[0])}
              >
                <span className="dot" />
                {p.short ?? p.label}
              </button>
            ))}
          </>
        )}
        <button
          type="button"
          className="rail-item is-review"
          data-open={comparison.open || undefined}
          aria-haspopup="dialog"
          aria-label={`HPI preview${current ? `, ${left} not asked` : ""}${comparison.open ? `, ${comparison.open} to clarify` : ""}`}
          onClick={() => setSheet(true)}
        >
          <Icon name="review" />
          HPI
        </button>
      </div>

      {map?.large && current && map.concern === current.id && drawingsFor(current.region).length > 0 && (
        <BodyMap
          visit={visit}
          concern={current}
          marker={map.marker}
          change={change}
          undo={undo}
          onClose={(changed) => {
            setMap(undefined);
            if (changed) advance(visit, current.id, "spots", false);
            else requestAnimationFrame(() => document.activeElement === document.body && document.getElementById("q-spots")?.focus());
          }}
        />
      )}
      {describing && (
        <NaturalCapture
          text={described}
          setText={(text) => {
            if (!continues(described, text)) setEdits(NO_EDITS);
            setDescribed(text);
          }}
          edits={edits}
          setEdits={setEdits}
          visit={visit}
          concern={choosing ? undefined : current}
          onClose={() => setDescribing(false)}
          onAdd={(applied) => {
            const after = change(() => applied.visit);
            setAdded({ visit: after, text: described, edits });
            setDescribed("");
            setEdits(NO_EDITS);
            setDescribing(false);
            setTyping(false);
            setPicking(false);
            announce(`Added ${plural(applied.recorded, "answer")}`);
            const id = applied.concernId;
            if (!id) return;
            setCurrentId(id);
            advance(after, id, null, false);
          }}
        />
      )}
      {resetting && (
        <ResetDialog
          visit={visit}
          concern={choosing ? undefined : current}
          onClose={() => setResetting(false)}
          onConcern={(c) => {
            setCurrentId(c.id);
            reset(titleOf(c), (v) => resetConcern(v, c.id));
          }}
          onVisit={() => reset("The visit", () => emptyVisit(patientId))}
        />
      )}
      {sheet && (
        <Modal label="HPI preview" className="sheet visit-sheet" onClose={() => setSheet(false)}>
          <div className="panel-head">
            <h2>HPI preview</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close HPI preview"
              onClick={() => setSheet(false)}
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="visit-sheet-scroll">{summary}</div>
        </Modal>
      )}
    </div>
  );
}

function treatmentsOf(visit: Visit, concern: Visit["concerns"][number]) {
  const q = questionsIn(visit, concern).find((x) => x.id === "treatments")!;
  return (answerIn(visit, concern, q)?.picks ?? []).map((id) => optionOf(q, id)).filter((o) => !o.none);
}

// Treatments of a related concern, offered once and taken only by pressing. Never offered to
// a concern that was marked as separate.
function OfferCare({
  visit,
  current,
  onUse,
}: {
  visit: Visit;
  current: Visit["concerns"][number];
  onUse: (id: string) => void;
}) {
  const from = current.shared.event && concernOf(visit, current.shared.event);
  if (!from || current.shared.care || current.answers.treatments || current.answers.seen) return null;
  if (!from.answers.treatments && !from.answers.seen) return null;
  return (
    <button type="button" className="chip is-offer" onClick={() => onUse(from.id)}>
      <Icon name="shared" />
      Same care as {titleOf(from).toLowerCase()}
    </button>
  );
}

type Drafts = Record<string, string>;

function AddNote({ text, setText, onAdd }: { text: string; setText: (text: string) => void; onAdd: (text: string) => void }) {
  return (
    <form
      className="add-note"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onAdd(text.trim());
        setText("");
      }}
    >
      <input
        type="text"
        autoComplete="off"
        aria-label="Anything else about this concern"
        placeholder="Anything else"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {text.trim() && (
        <button type="submit" className="button">
          Add note
        </button>
      )}
    </form>
  );
}
