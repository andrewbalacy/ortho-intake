"use client";

import { useMemo, useState } from "react";
import { useShell } from "@/components/layout/ShellContext";
import { Icon, StatusGlyph } from "@/components/ui/Icon";
import { plural } from "@/lib/dates";
import { readLine, type Reading } from "@/lib/intake/shorthand";
import type { Visit } from "@/lib/intake/types";
import { SIMULATED_TODAY } from "@/lib/simulation/today";

interface Props {
  text: string; // held by the visit, so a reset can clear it and bring it back
  setText: (text: string) => void;
  visit: Visit;
  concernId: string | undefined;
  onRecord: (reading: Reading) => void;
  onDown: () => void; // to the first question
  onDescribe: () => void; // to whole sentences instead
  described: boolean; // whether some are waiting there
}

const EXAMPLE = "l knee, slipped on ice yesterday, medial, swelling, diff walking, denies n/t";

// One line of shorthand for the whole history. What was understood shows while it is typed,
// and Enter records it.
export default function ShorthandLine({ text, setText, visit, concernId, onRecord, onDown, onDescribe, described }: Props) {
  const { announce } = useShell();
  const [help, setHelp] = useState(false);
  const reading = useMemo(
    () => (text.trim() ? readLine(text, visit, concernId, SIMULATED_TODAY) : null),
    [text, visit, concernId],
  );
  const recordable = Boolean(reading && reading.visit !== visit);

  function record() {
    if (!reading || !recordable) return;
    onRecord(reading);
    announce(
      `Recorded ${plural(reading.items.length, "answer")}${reading.kept.length ? ` and ${plural(reading.kept.length, "note")}` : ""}`,
    );
    setText("");
  }

  const groups = new Map<string, Reading["items"]>();
  for (const item of reading?.items ?? []) groups.set(item.concern, [...(groups.get(item.concern) ?? []), item]);

  return (
    <div className="shorthand">
      <div className="shorthand-line">
        <Icon name="type" />
        <input
          id="shorthand"
          type="text"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          aria-label="Type shorthand"
          aria-describedby="shorthand-reading"
          placeholder={concernId ? "Type shorthand, then Enter" : `Try: ${EXAMPLE}`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              record();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              onDown();
            } else if (e.key === "Escape" && text) setText("");
          }}
        />
        {recordable ? (
          <button type="button" className="shorthand-record" onClick={record}>
            Record
          </button>
        ) : (
          <button type="button" className="shorthand-help" aria-expanded={help} onClick={() => setHelp(!help)}>
            How to type
          </button>
        )}
      </div>

      <button type="button" className="describe-open" aria-haspopup="dialog" onClick={onDescribe}>
        <Icon name="describe" />
        {described ? "Continue your description" : "Describe it in sentences"}
        <small>Experimental</small>
      </button>

      <div id="shorthand-reading">
        {reading && (
          <div className="reading">
            {[...groups].map(([concern, items]) => (
              <p key={concern}>
                <b>{concern}</b>
                {items
                  .filter((i) => i.question !== "Concern" || i.text === "Side not given")
                  .map((i) => (
                    <span key={i.question} data-replaces={i.replaces || undefined}>
                      <small>{i.replaces ? `Changes ${i.question.toLowerCase()}` : i.question}</small> {i.text}
                    </span>
                  ))}
              </p>
            ))}
            {reading.kept.map((k, i) => (
              <p key={i} className="reading-kept">
                <StatusGlyph kind="unknown" />
                <span>
                  {recordable ? "Kept as a note" : "Not recorded"}: “{k.text}”{k.why && <small> {k.why}</small>}
                </span>
              </p>
            ))}
          </div>
        )}
      </div>

      {help && !text && (
        <div className="reading">
          <p>
            Start with the body part, then separate with commas: <b>{EXAMPLE}</b>
          </p>
          <p>
            A second body part starts another concern. Add <b>same fall</b> if it shares the
            event, and <b>same care</b> if it was treated together. A no is
            recorded only when you type <b>denies</b> or <b>no</b>. A phrase with a word that is
            not recognized is kept as a note and records nothing else.
          </p>
          <p className="wide-only">
            Press ↓ for the questions. There, 1 to 9 choose, and the arrow keys move.
          </p>
        </div>
      )}
    </div>
  );
}
