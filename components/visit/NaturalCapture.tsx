"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Icon, StatusGlyph } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { plural } from "@/lib/dates";
import { applyDraft, type Applied } from "@/lib/intake/capture/apply";
import { choose, clauseAt, confirmation, press, type Edits, type Item, type PlaceView, type Row } from "@/lib/intake/capture/confirm";
import { readText } from "@/lib/intake/capture/read";
import { titleOf } from "@/lib/intake/questions";
import { regionOf } from "@/lib/intake/regions";
import type { Concern, Visit } from "@/lib/intake/types";
import { SIMULATED_TODAY } from "@/lib/simulation/today";

interface Props {
  text: string; // held by the visit, so that closing this loses nothing
  setText: (text: string) => void;
  edits: Edits; // held by the visit as well, so that a correction is not lost with a closed sheet
  setEdits: (edits: Edits) => void;
  visit: Visit;
  concern: Concern | undefined; // the open one, for words that name no body part
  onAdd: (applied: Applied) => void;
  onClose: () => void;
}

const EXAMPLE =
  "Left knee pain after slipping on ice yesterday, medial pain, swelling, difficulty bearing weight, denies numbness or tingling, tried ice and Tylenol with minimal relief.";

// Experimental. Ordinary sentences are read into proposed answers while they are typed. Nothing
// is recorded until someone confirms, and one press confirms all that was said plainly.
export default function NaturalCapture({ text, setText, edits, setEdits, visit, concern, onAdd, onClose }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const last = useRef(""); // the row of the last press
  const settled = useDeferredValue(text);
  const draft = useMemo(() => readText(settled, SIMULATED_TODAY, concern ? [concern] : []), [settled, concern]);
  const view = useMemo(() => confirmation(visit, draft, edits), [visit, draft, edits]);
  useEffect(() => field.current?.focus(), []);

  const written = settled.trim().length > 0;
  const canAdd = written && view.draft.places.length > 0 && settled === text;
  const notes = view.notes.filter((n) => n.on);

  function add() {
    if (!canAdd) return;
    onAdd(applyDraft(visit, view.draft, view.chosen, notes));
  }

  // A button that is gone after its own press hands the focus to what is there now.
  useEffect(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const to = scroll.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(last.current)}"] button`) ?? scroll.current?.querySelector<HTMLElement>(".capture-place button") ?? field.current;
    to?.focus({ preventScroll: true });
  }, [edits]);

  // To the first thing that is still open
  function toFirst() {
    const row = scroll.current?.querySelector<HTMLElement>("[data-open]");
    row?.scrollIntoView({ block: "center" });
    row?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }

  return (
    <Modal label="Describe the visit" className="capture" onClose={onClose}>
      <div className="panel-head">
        <h2>
          Describe it <small>Experimental</small>
        </h2>
        <button type="button" className="icon-button" aria-label="Close, keep the text" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>

      <p className="sr-only" role="status">
        {written && settled === text ? `${view.places.map((p) => titleOf(p.place)).join(", ") || "No body part found"}. ${plural(view.count, "answer")} ready, ${view.toCheck} to check.` : ""}
      </p>
      <div className="capture-scroll" ref={scroll} onClickCapture={(e) => (last.current = (e.target as HTMLElement).closest<HTMLElement>("[data-row]")?.dataset.row ?? "")}>
        <label className="capture-text">
          <span className="sr-only">What the patient reports, in your own words</span>
          <textarea
            ref={field}
            rows={4}
            value={text}
            spellCheck={false}
            aria-describedby="capture-about"
            placeholder="Write it the way you would write an HPI, or paste a simulated dictation"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                add();
              }
            }}
          />
        </label>
        <p id="capture-about" className="fine">
          Simulated patients only. Experimental: it can misread, so check the answers against your words. Nothing is recorded until you add it.
        </p>
        {!written && (
          <button type="button" className="text-button" onClick={() => setText(EXAMPLE)}>
            Use an example
          </button>
        )}

        {written && view.places.length === 0 && (
          <p className="capture-empty">
            <StatusGlyph kind="unknown" />
            Name the body part, such as “left knee”. Nothing can be recorded without it.
          </p>
        )}
        {view.places.map((p, i) => (
          <PlaceCard key={p.id} view={p} text={settled} first={i === 0 && view.places.length > 1 && !visit.concerns.length} edits={edits} setEdits={setEdits} />
        ))}
        {view.places.length > 0 && view.notes.length > 0 && (
          <section className="capture-notes" aria-labelledby="capture-notes">
            <h3 id="capture-notes">Kept as notes, in your words</h3>
            <p className="fine">No question has a place for these, or they were left open above.</p>
            <ul>
              {view.notes.map((n) => (
                <li key={n.text}>
                  <label>
                    <input type="checkbox" checked={n.on} onChange={() => setEdits({ ...edits, notes: { ...edits.notes, [n.text]: !n.on } })} />
                    “{n.text}”
                  </label>
                  {n.about && view.draft.places.length > 1 && (
                    <select aria-label={`Body part of the note “${n.text}”`} value={n.about} onChange={(e) => setEdits({ ...edits, about: { ...edits.about, [n.text]: e.target.value } })}>
                      {view.places.filter((p) => !p.why).map((p) => (
                        <option key={p.id} value={p.id}>
                          {titleOf(p.place)}
                        </option>
                      ))}
                    </select>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="capture-foot">
        {view.toCheck > 0 && (
          <button type="button" className="text-button" onClick={toFirst}>
            <StatusGlyph kind="unknown" />
            {view.toCheck} to check
          </button>
        )}
        <button type="button" className="button is-primary" disabled={!canAdd} onClick={add}>
          {view.count > 0 ? `Add ${plural(view.count, "answer")}` : notes.length ? `Add ${plural(notes.length, "note")}` : "Add"}
        </button>
      </div>
    </Modal>
  );
}

function PlaceCard({ view, text, first, edits, setEdits }: { view: PlaceView; text: string; first: boolean; edits: Edits; setEdits: (e: Edits) => void }) {
  const { place, rows, link, why } = view;
  const sided = regionOf(place.region).sided;
  const title = titleOf(place);
  const ready = rows.filter((r) => r.ready.length);
  const check = rows.filter((r) => r.check.length);
  const unsure = why || place.ask || (sided && !place.side ? "The side is not said" : undefined);
  return (
    <section className="capture-place" aria-label={title}>
      <header data-open={unsure ? true : undefined}>
        <h3>
          {title}
          {first && <small>Primary</small>}
        </h3>
        {sided && (
          <div className="segments" role="group" aria-label={`Side of the ${regionOf(place.region).noun}`}>
            {(["left", "both", "right"] as const).map((side) => (
              <button key={side} type="button" aria-pressed={place.side === side && !place.ask && !why} onClick={() => setEdits({ ...edits, side: { ...edits.side, [view.id]: side } })}>
                {side[0].toUpperCase() + side.slice(1)}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="icon-button" aria-label={`Leave out ${title.toLowerCase()}`} onClick={() => setEdits({ ...edits, dropped: [...edits.dropped, view.id] })}>
          <Icon name="close" />
        </button>
      </header>
      {unsure && (
        <p className="capture-why">
          <StatusGlyph kind="unknown" />
          {unsure}.{!why && " Choose the side."}
        </p>
      )}
      {link && (
        <div className="capture-row" data-open={link.ask && link.on === undefined ? true : undefined}>
          <h4>Same event as {titleOf(link.with).toLowerCase()}?</h4>
          <div className="chips">
            {([true, false] as const).map((yes) => (
              <button key={String(yes)} type="button" className={yes ? "chip" : "chip is-none"} aria-pressed={link.on === yes} onClick={() => setEdits({ ...edits, link: { ...edits.link, [view.id]: yes } })}>
                {yes ? "Yes" : "No"}
              </button>
            ))}
          </div>
        </div>
      )}
      {check.length > 0 && (
        <div className="capture-check">
          <h4>
            <StatusGlyph kind="unknown" />
            To check
          </h4>
          {check.map((row) => (
            <CheckRow key={row.q.id} row={row} text={text} place={view.id} edits={edits} setEdits={setEdits} />
          ))}
        </div>
      )}
      {ready.map((row) => (
        <AnswerRow key={row.q.id} row={row} items={row.ready} place={view.id} edits={edits} setEdits={setEdits} />
      ))}
    </section>
  );
}

interface RowProps {
  row: Row;
  place: string;
  edits: Edits;
  setEdits: (e: Edits) => void;
}

const Chip = ({ item, onPress }: { item: Item; onPress: () => void }) => (
  <button type="button" className={`chip${item.no ? " is-none is-denied" : ""}`} aria-pressed={item.on} disabled={item.standing === "same"} onClick={onPress}>
    {item.on && <Icon name={item.no ? "minus" : "check"} />}
    {item.label}
    {item.standing === "same" && <small>recorded</small>}
  </button>
);

// One question with what the text says about it. A press drops an answer, "Change" shows the others.
function AnswerRow({ row, items, place, edits, setEdits }: RowProps & { items: Item[] }) {
  const [open, setOpen] = useState(false);
  const { q } = row;
  const others = q.options.filter((o) => !items.some((x) => x.p.option === o.id && !x.p.deny));
  return (
    <div className="capture-row" data-row={`${place}|${q.id}`}>
      <h4>{q.label}</h4>
      <div className="chips">
        {items.map((x) => (
          <Chip key={x.key} item={x} onPress={() => setEdits(press(edits, x))} />
        ))}
        {others.length > 0 && (
          <button type="button" className="capture-change" aria-expanded={open} aria-label={`Change ${q.label.toLowerCase()}`} onClick={() => setOpen(!open)}>
            <Icon name={open ? "close" : "edit"} />
          </button>
        )}
      </div>
      {open && (
        <div className="chips capture-others" role="group" aria-label={`Other answers: ${q.label.toLowerCase()}`}>
          {others.map((o) => (
            <button
              key={o.id}
              type="button"
              className="chip is-quiet"
              onClick={() => {
                setEdits(choose(edits, place, row, o.id));
                if (q.kind !== "many") setOpen(false);
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// What the text leaves open, with the words it comes from and the reason. Nothing is chosen here
// beforehand, and what stays unanswered is not recorded.
function CheckRow({ row, text, place, edits, setEdits }: RowProps & { text: string }) {
  const { q, check } = row;
  const degree = q.id === "response";
  const reasons = [...new Set(check.map((x) => (x.standing === "differs" ? `Recorded now: ${x.now?.toLowerCase()}. Nothing changes unless you choose it.` : x.p.ask!)))];
  const quotes = [...new Set(check.map((x) => clauseAt(text, x.p)))];
  return (
    <div className="capture-row" data-row={`${place}|${q.id}`} data-open={row.settled ? undefined : true}>
      <h4>{q.label}</h4>
      <p>
        {quotes.map((t) => (
          <q key={t}>{t}</q>
        ))}
        {reasons.map((r) => (
          <small key={r}>{/[.?]$/.test(r) ? r : `${r}.`}</small>
        ))}
      </p>
      <div className="chips">
        {check
          .filter((x) => !degree || x.p.state || !x.p.ask)
          .map((x) => (
            <Chip key={x.key} item={x} onPress={() => setEdits(press(edits, x))} />
          ))}
        {degree &&
          q.options
            .filter((o) => !check.some((x) => !x.p.ask && x.p.option === o.id))
            .map((o) => {
              const on = [...row.ready, ...row.check].some((x) => x.on && x.p.option === o.id);
              return (
                <button key={o.id} type="button" className="chip" aria-pressed={on} onClick={() => setEdits(choose(edits, place, row, o.id))}>
                  {on && <Icon name="check" />}
                  {o.short ?? o.label}
                </button>
              );
            })}
        {!degree && !check.some((x) => x.on) && check.some((x) => !(x.key in edits.on)) && (
          <button type="button" className="chip is-quiet" onClick={() => setEdits({ ...edits, on: { ...edits.on, ...Object.fromEntries(check.map((x) => [x.key, false])) } })}>
            Leave out
          </button>
        )}
      </div>
    </div>
  );
}
