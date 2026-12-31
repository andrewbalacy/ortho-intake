"use client";

import { useState } from "react";
import { useShell } from "@/components/layout/ShellContext";
import { Icon, StatusGlyph } from "@/components/ui/Icon";
import { describeDiscrepancy } from "@/lib/intake/discrepancy";
import { editHpi, handoffText, hpiOf, keepHpi, resetHpi } from "@/lib/intake/hpi";
import type { Visit } from "@/lib/intake/types";
import type { Comparison } from "./useDiscrepancies";

interface Props {
  visit: Visit;
  comparison: Comparison;
  change: (fn: (v: Visit) => Visit, merge?: string) => Visit;
}

// The history as a provider would read it. Staff can reword it. The answers it came from stay
// as they were recorded, and a later change to them is pointed out instead of written over.
export default function HpiPreview({ visit, comparison, change }: Props) {
  const { announce } = useShell();
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState<{ text: string; ok: boolean }>();
  const hpi = hpiOf(visit);
  const changed = hpi.added.length + hpi.dropped.length > 0;

  const text = handoffText(visit, comparison.found.map(describeDiscrepancy));
  const done = copied?.text === text ? copied.ok : undefined; // says so only about this text
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ text, ok: true });
      announce("HPI copied");
    } catch {
      setCopied({ text, ok: false });
    }
  }

  return (
    <div className="hpi">
      {editing ? (
        <textarea
          aria-label="HPI text"
          autoFocus
          rows={Math.min(16, Math.max(8, Math.ceil(hpi.text.length / 42)))}
          value={hpi.text}
          onChange={(e) => change((v) => editHpi(v, e.target.value), "hpi")}
        />
      ) : (
        <div className="hpi-text">
          {hpi.text.split(/\n{2,}/).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      )}
      {changed && (
        <div className="hpi-changed" role="group" aria-label="Answers changed since this was edited">
          <p>
            <StatusGlyph kind="unknown" />
            <b>Answers changed since this was edited</b>
          </p>
          {hpi.added.length > 0 && <p>Now recorded: {hpi.added.join(" ")}</p>}
          {hpi.dropped.length > 0 && <p>No longer recorded: {hpi.dropped.join(" ")}</p>}
          <button type="button" className="text-button" onClick={() => change(keepHpi)}>
            Keep this wording
          </button>
        </div>
      )}
      <div className="hpi-tools">
        <button type="button" className="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>
          <Icon name={editing ? "check" : "ask"} />
          {editing ? "Done" : "Edit"}
        </button>
        <button type="button" className="button" onClick={copy}>
          <Icon name={done ? "check" : "copy"} />
          {done ? "Copied" : "Copy"}
        </button>
        {hpi.edited && (
          <button type="button" className="text-button" onClick={() => change(resetHpi)}>
            Use generated text
          </button>
        )}
      </div>
      <p className="fine">
        {done === false
          ? "The browser did not allow copying. Select the text instead."
          : hpi.edited
            ? "Edited by staff. The recorded answers below are unchanged."
            : "Written from the recorded answers alone."}
      </p>
    </div>
  );
}
