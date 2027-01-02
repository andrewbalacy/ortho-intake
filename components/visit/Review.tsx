"use client";

import { useState } from "react";
import { Icon, StatusGlyph } from "@/components/ui/Icon";
import { MAP, type ConcernPreview, type Line, type Preview } from "@/lib/intake/preview";
import { recordOutcome } from "@/lib/intake/discrepancy";
import type { Registration, Visit } from "@/lib/intake/types";
import ChartCheck from "./ChartCheck";
import HpiPreview from "./HpiPreview";
import OnFile from "./OnFile";
import type { Comparison } from "./useDiscrepancies";

interface Props {
  visit: Visit;
  change: (fn: (v: Visit) => Visit, merge?: string) => Visit;
  comparison: Comparison;
  preview: Preview;
  registration?: Registration;
  onOpen: (concernId: string, question?: string) => void; // back to the answer behind a line
  onRemoveNote: (concernId: string, noteId: number) => void;
}

const BY = { patient: "the patient’s words at", parent: "a parent’s words at", "front-desk": "written by" };

// The HPI, then what is missing from it and what does not fit the chart, then every answer it
// was written from. Each answer leads back to its question.
export default function Review({ visit, change, comparison, preview, registration, onOpen, onRemoveNote }: Props) {
  const [trace, setTrace] = useState(false);
  const { concerns } = preview;

  return (
    <div className="review">
      {concerns.length === 0 && (
        <p className="review-empty">Nothing recorded yet. The HPI is written here as answers come in.</p>
      )}
      {concerns.length > 0 && <HpiPreview visit={visit} comparison={comparison} change={change} />}
      {comparison.found.map((d) => (
        <ChartCheck
          key={`${d.concernId}:${d.question}`}
          of={d}
          place={concerns.find((c) => c.id === d.concernId)?.title.toLowerCase() ?? ""}
          onOutcome={(outcome) => change((v) => recordOutcome(v, d.concernId, d.question, outcome))}
          onChange={() => onOpen(d.concernId, d.question)}
        />
      ))}
      {comparison.limit && <p className="fine">{comparison.limit}</p>}
      {concerns.map((c) => (
        <NotAsked key={c.id} concern={c} several={concerns.length > 1} onOpen={onOpen} />
      ))}

      {concerns.length > 0 && <h3 className="review-part">Recorded answers</h3>}
      {preview.informant && <p className="fine">Answers from {preview.informant}.</p>}

      {concerns.map((c) => (
        <section key={c.id} className="review-concern" aria-label={c.title}>
          <h4>
            {c.title}
            {concerns.length > 1 && <small>{c.primary ? "Primary" : "Secondary"}</small>}
          </h4>
          {c.sideConflict && (
            <p className="review-flag">
              <StatusGlyph kind="unknown" />
              {c.sideConflict}
            </p>
          )}
          {c.conflicts.map((x) => (
            <button key={x.text} type="button" className="review-flag" onClick={() => onOpen(c.id, x.question)}>
              <StatusGlyph kind="unknown" />
              {x.text} Ask again.
            </button>
          ))}
          {c.lines.length > 0 && (
            <ul>
              {c.lines.map((line) => (
                <li key={line.question}>
                  <button type="button" className="review-line" onClick={() => onOpen(c.id, line.question)}>
                    <LineMark line={line} />
                    <span>
                      {line.text}
                      {line.words && <q>{line.words}</q>}
                      {line.group && <small>Shared with {c.sharedWith[line.group]?.toLowerCase()}</small>}
                      {trace && (
                        <small>
                          {line.typed
                            ? `Typed: “${line.typed}”`
                            : line.question.startsWith(MAP)
                              ? "Placed on the body map, as the patient showed it"
                            : line.confirmed
                              ? "Written by the front desk, confirmed during rooming"
                              : "Chosen from the list"}
                        </small>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {c.notes.map((n) => (
            <p key={n.id} className="review-note">
              <span>
                Note: “{n.text}”
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove note: ${n.text}`}
                onClick={() => onRemoveNote(c.id, n.id)}
              >
                <Icon name="close" />
              </button>
            </p>
          ))}
          {c.aside.length > 0 && (
            <p className="fine">
              Set aside, no longer in effect: {c.aside.map((a) => a.text).join("; ")}.
            </p>
          )}
        </section>
      ))}

      {concerns.length > 0 && (
        <button type="button" className="text-button" aria-pressed={trace} onClick={() => setTrace(!trace)}>
          {trace ? "Hide how it was entered" : "Show how it was entered"}
        </button>
      )}
      <section className="review-other">
        {visit.sources && (
          <details className="review-sources">
            <summary>Original text, as it was typed</summary>
            {visit.sources.map((text, i) => (
              <p key={i}>“{text}”</p>
            ))}
          </details>
        )}
        {registration && (
          <p className="front-desk">
            <b>Front desk, not confirmed</b>“{registration.reason}”
            <small>{BY[registration.by]} the front desk</small>
          </p>
        )}
        <OnFile />
      </section>
      <p className="fine">
        Built from the recorded answers alone. Not a clinical note, and kept only in this browser tab.
      </p>
    </div>
  );
}

function LineMark({ line }: { line: Line }) {
  if (line.kind === "uncertain") return <StatusGlyph kind="unknown" />;
  return <Icon name={line.kind === "denied" ? "minus" : "check"} />;
}

// Never left out, so that a gap cannot be taken for a no.
function NotAsked({ concern: c, several, onOpen }: { concern: ConcernPreview; several: boolean; onOpen: Props["onOpen"] }) {
  const [all, setAll] = useState(false);
  if (!c.open.length && !c.unrelated && !c.noSide && !c.unfelt && !c.unclear) return null;
  const few = all ? c.open : c.open.slice(0, 4);
  return (
    <div className="review-open">
      <p>
        <StatusGlyph kind="unknown" />
        <b>Not asked{several ? `, ${c.title.toLowerCase()}` : ""}</b>
      </p>
      <ul>
        {c.noSide && (
          <li>
            <button type="button" onClick={() => onOpen(c.id)}>
              which side
            </button>
          </li>
        )}
        {c.unfelt && (
          <li>
            <button type="button" onClick={() => onOpen(c.id, `${MAP}-${c.unfelt}`)}>
              what is felt at a marked place
            </button>
          </li>
        )}
        {c.unclear && (
          <li>
            <button type="button" onClick={() => onOpen(c.id, `${MAP}-${c.unclear}`)}>
              which symptom travels
            </button>
          </li>
        )}
        {c.unrelated && (
          <li>
            <button type="button" onClick={() => onOpen(c.id, "mechanism")}>
              whether it is related
            </button>
          </li>
        )}
        {few.map((q) => (
          <li key={q.id}>
            <button type="button" onClick={() => onOpen(c.id, q.id)}>
              {q.topic}
            </button>
          </li>
        ))}
        {c.open.length > few.length && (
          <li>
            <button type="button" className="is-more" onClick={() => setAll(true)}>
              {c.open.length - few.length} more
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
