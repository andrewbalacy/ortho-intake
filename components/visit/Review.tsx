"use client";

import { useState } from "react";
import { Icon, StatusGlyph } from "@/components/ui/Icon";
import type { ConcernPreview, Line, Preview } from "@/lib/intake/preview";
import type { Registration } from "@/lib/intake/types";
import OnFile from "./OnFile";

interface Props {
  preview: Preview;
  registration?: Registration;
  onOpen: (concernId: string, question?: string) => void; // back to the answer behind a line
  onRemoveNote: (concernId: string, noteId: number) => void;
}

const BY = { patient: "the patient’s words at", parent: "a parent’s words at", "front-desk": "written by" };

// Everything collected so far, in fixed sentences. Each line opens the answer behind it.
export default function Review({ preview, registration, onOpen, onRemoveNote }: Props) {
  const [trace, setTrace] = useState(false);
  const { concerns } = preview;

  return (
    <div className="review">
      {concerns.length === 0 && (
        <p className="review-empty">Nothing collected yet. Answers appear here as they are recorded.</p>
      )}
      {preview.informant && <p className="fine">Answers from {preview.informant}.</p>}

      {concerns.map((c) => (
        <section key={c.id} className="review-concern" aria-label={c.title}>
          <h3>
            {c.title}
            {c.primary && concerns.length > 1 && <small>Primary</small>}
          </h3>
          {c.sideConflict && (
            <p className="review-flag">
              <StatusGlyph kind="unknown" />
              {c.sideConflict}
            </p>
          )}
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
          <NotAsked concern={c} onOpen={onOpen} />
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
function NotAsked({ concern: c, onOpen }: { concern: ConcernPreview; onOpen: Props["onOpen"] }) {
  const [all, setAll] = useState(false);
  if (!c.open.length && !c.unrelated && !c.noSide) return null;
  const few = all ? c.open : c.open.slice(0, 4);
  return (
    <div className="review-open">
      <p>
        <StatusGlyph kind="unknown" />
        <b>Not asked</b>
      </p>
      <ul>
        {c.noSide && (
          <li>
            <button type="button" onClick={() => onOpen(c.id)}>
              which side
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
