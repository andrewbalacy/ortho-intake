"use client";

import { useId, useState } from "react";
import { Icon, StatusGlyph } from "@/components/ui/Icon";
import { optionOf, type Option, type Question } from "@/lib/intake/questions";
import type { Answer } from "@/lib/intake/types";
import { choose, chooseEach, setState, setWhen, setWords } from "@/lib/intake/visit";
import WhenChoices from "./WhenChoices";

export interface Given {
  final: boolean; // one press settled the question, so the next one can come up
  keyboard: boolean;
  merge?: string; // part of the same edit as the last change
}

interface Props {
  q: Question;
  answer: Answer | undefined;
  guided: boolean;
  parts?: Option[]; // the treatments that a response can differ between
  answered?: boolean; // also by the body map
  marked?: string[]; // what the body map says about it
  onMap?: () => void; // opens or closes the small body map under this question
  mapOpen?: boolean;
  children?: React.ReactNode; // the small body map
  onAnswer: (answer: Answer | undefined, given: Given) => void;
}

export const isKeyboard = (e: React.MouseEvent) => e.detail === 0;

// One question: a label and its choices. What is rarely needed (unsure, declined, a no to a
// single option, a note) waits behind one button in Quick Capture and is open in Guided.
export default function QuestionRow({ q, answer, guided, parts = [], answered = Boolean(answer), marked = [], onMap, mapOpen, children, onAnswer }: Props) {
  const [more, setMore] = useState(false);
  const [denying, setDenying] = useState(false);
  const [split, setSplit] = useState(false);
  const label = useId();
  const state = answer?.state;
  const uncertain = state === "unsure" || state === "declined";
  const open = more || guided;
  const showWords = open || Boolean(answer?.words) || q.kind === "text";

  const picks = answer?.picks ?? [];
  const denied = answer?.denied ?? [];
  // A recorded option stays visible even if the region or side was corrected since.
  const options = [
    ...q.options,
    ...[...picks, ...denied].filter((id) => !q.options.some((o) => o.id === id)).map((id) => optionOf(q, id)),
  ];

  const differs = parts.length > 1 && (split || Boolean(answer?.each));

  return (
    <div
      id={`q-${q.id}`}
      className="q"
      role="group"
      aria-labelledby={label}
      tabIndex={-1}
      data-question={q.id}
      data-answered={answered}
      onKeyDown={onKeys}
    >
      <div className="q-head">
        <h3 id={label}>{q.label}</h3>
        {guided && !answered && !q.optional && (
          <span className="q-state">
            <StatusGlyph kind="unknown" />
            Not asked
          </span>
        )}
        {guided && q.optional && !answer && <span className="q-state is-quiet">Optional</span>}
        {uncertain && !open && (
          <button
            type="button"
            className="chip is-uncertain"
            aria-pressed="true"
            onClick={() => onAnswer(setState(answer, state), { final: false, keyboard: false })}
          >
            <Icon name="unsure" />
            {state === "unsure" ? "Unsure" : "Declined"}
          </button>
        )}
        {onMap && q.id === "spots" && (
          <button type="button" className="text-button q-map" aria-expanded={Boolean(mapOpen)} onClick={onMap}>
            <Icon name="point" />
            Point on body
          </button>
        )}
        {!guided && (
          <button
            type="button"
            className="icon-button q-more"
            aria-expanded={more}
            aria-label={`More answers for ${q.label.toLowerCase()}`}
            onClick={() => {
              setMore(!more);
              setDenying(false);
            }}
          >
            <Icon name="more" />
          </button>
        )}
      </div>
      {guided && <p className="q-ask">“{q.ask}”</p>}

      {q.kind === "when" ? (
        <WhenChoices
          value={answer?.when}
          recent={q.id === "injury-date" || q.id === "seen-date"}
          onChange={(when, given) => onAnswer(setWhen(answer, when), given)}
        />
      ) : (
        options.length > 0 && (
          <div className="chips" data-options data-denying={denying || undefined}>
            {options.map((o) => {
              const on = picks.includes(o.id);
              const no = denied.includes(o.id);
              const negative = no || Boolean(o.none);
              return (
                <button
                  key={o.id}
                  type="button"
                  className={`chip ${no ? "is-denied" : ""} ${o.none ? "is-none" : ""}`}
                  aria-pressed={on || no}
                  onClick={(e) => {
                    const next = choose(q, answer, o.id, { deny: denying || no });
                    const settles = q.kind === "one" || Boolean(o.none) || Boolean(o.only);
                    onAnswer(next, {
                      final: settles && !denying && Boolean(next?.picks.includes(o.id)),
                      keyboard: isKeyboard(e),
                    });
                  }}
                >
                  {(on || negative) && <Icon name={negative ? "minus" : "check"} />}
                  {no ? `No ${o.label.toLowerCase()}` : o.label}
                </button>
              );
            })}
            {parts.length > 1 && (
              <button type="button" className="chip is-quiet" aria-expanded={differs} onClick={() => setSplit(!differs)}>
                Differs
              </button>
            )}
            {onMap && q.id === "spots" && (
              <button type="button" className="chip is-map" aria-expanded={Boolean(mapOpen)} onClick={onMap}>
                <Icon name="point" />
                Point on body
              </button>
            )}
          </div>
        )
      )}
      {children}
      {marked.length > 0 && !mapOpen && (
        <button type="button" className="q-marked" onClick={onMap}>
          <Icon name="point" />
          <span>On the body map: {marked.join("; ")}</span>
        </button>
      )}
      {differs && (
        <div className="each">
          {parts.map((t) => (
            <div key={t.id} role="group" aria-label={`Response to ${t.label}`}>
              <span>{t.label}</span>
              <div className="chips">
                {q.options.map((o) => {
                  const on = (answer?.each ? answer.each[t.id] : picks[0]) === o.id;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      className="chip"
                      aria-pressed={on}
                      onClick={() =>
                        onAnswer(chooseEach(answer, parts.map((x) => x.id), t.id, o.id), { final: false, keyboard: false })
                      }
                    >
                      {o.short ?? o.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {open && (
        <div className="q-extra">
          {(["unsure", "declined"] as const).map((s) => (
            <button
              key={s}
              type="button"
              className="chip is-quiet is-uncertain"
              aria-pressed={state === s}
              onClick={(e) => {
                const next = setState(answer, s);
                onAnswer(next, { final: next?.state === s, keyboard: isKeyboard(e) });
              }}
            >
              {s === "unsure" ? "Unsure" : "Declined"}
            </button>
          ))}
          {q.canDeny && (
            <button
              type="button"
              className="chip is-quiet"
              aria-pressed={denying}
              onClick={() => setDenying(!denying)}
            >
              Denies…
            </button>
          )}
        </div>
      )}
      {denying && <p className="q-hint">Now press what the patient says no to.</p>}
      {showWords && (
        <input
          className="q-words"
          type="text"
          autoComplete="off"
          aria-label={`${q.label}, in their words`}
          placeholder="In their words"
          value={answer?.words ?? ""}
          onChange={(e) =>
            onAnswer(setWords(answer, e.target.value), { final: false, keyboard: false, merge: `words:${q.id}` })
          }
        />
      )}
    </div>
  );
}

// Inside a question: 1 to 9 choose, left and right move along the choices, up and down go to
// the question before or after. The keys do nothing outside a question or in a text field.
function onKeys(e: React.KeyboardEvent<HTMLElement>) {
  if ((e.target as HTMLElement).closest(".body-map")) return; // it has keys of its own
  if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
  const row = e.currentTarget;
  const chips = [...row.querySelectorAll<HTMLElement>("[data-options] button")];
  if (/^[1-9]$/.test(e.key)) {
    const chip = chips[Number(e.key) - 1];
    if (!chip) return;
    e.preventDefault();
    chip.focus();
    chip.click();
  } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    const at = chips.indexOf(document.activeElement as HTMLElement);
    const next = chips[at < 0 ? 0 : at + (e.key === "ArrowRight" ? 1 : -1)];
    if (!next) return;
    e.preventDefault();
    next.focus();
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    moveFrom(row, e.key === "ArrowDown" ? 1 : -1);
  }
}

const shown = (el: HTMLElement) => el.offsetParent !== null;
export const shownQuestions = () =>
  [...document.querySelectorAll<HTMLElement>("[data-question]")].filter(shown);

function moveFrom(row: HTMLElement, by: 1 | -1) {
  const rows = shownQuestions();
  const next = rows[rows.indexOf(row) + by];
  if (next) focusQuestion(next);
  else if (by === -1) document.querySelector<HTMLElement>("#shorthand")?.focus();
}

export function focusQuestion(row: HTMLElement) {
  row.focus({ preventScroll: true });
  row.scrollIntoView({ block: "nearest" });
}
