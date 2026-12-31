"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import { drawingOf, drawingsFor, SYMPTOMS, type Zone } from "@/lib/intake/body/drawings";
import { fromBox, middleOf, nearestZones, toBox } from "@/lib/intake/body/geometry";
import {
  addMarker,
  clearMarkers,
  describeMarker,
  markersIn,
  moveMarker,
  nameMarker,
  offersFor,
  removeMarker,
  setTravel,
  SYMPTOM_IDS,
  toggleSymptom,
  toggleWide,
  zoneOf,
} from "@/lib/intake/body/markers";
import { titleOf } from "@/lib/intake/questions";
import { regionOf } from "@/lib/intake/regions";
import { setPrefs } from "@/lib/intake/store";
import type { Concern, Spot, Visit } from "@/lib/intake/types";
import { lacksSide, setPlace } from "@/lib/intake/visit";
import BodyDrawing, { SymptomShape, type Held } from "./BodyDrawing";
import { usePrefs } from "./useVisit";

interface Props {
  visit: Visit;
  concern: Concern;
  marker?: number; // the one to open with
  change: (fn: (v: Visit) => Visit, merge?: string) => Visit;
  undo: () => void;
  onClose: (changed: boolean) => void;
}
type OneSide = "left" | "right";
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

// Point first: a tap where the patient points, then what they feel there. A list of the same
// places does the same without the drawing. Optional: the buttons record a location as well.
export default function BodyMap({ visit, concern, marker, change, undo, onClose }: Props) {
  const drawings = drawingsFor(concern.region);
  const markers = markersIn(concern);
  const opened = markers.find((m) => m.id === marker);
  const [before] = useState(visit); // undo in here takes back nothing older
  const { places } = usePrefs();
  const [view, setView] = useState(opened?.view ?? drawings[0].id);
  const [chosenSide, setChosenSide] = useState<OneSide | undefined>(opened?.side);
  const [held, setHeld] = useState<Held | undefined>(opened && { id: opened.id, end: "at" });
  const [aiming, setAiming] = useState(false);
  const [naming, setNaming] = useState(false);
  const [missed, setMissed] = useState(false);
  const tray = useRef<HTMLElement>(null);

  const drawing = drawingOf(view);
  const { noun } = regionOf(concern.region);
  const bilateral = concern.side === "both";
  const side = bilateral ? chosenSide : (concern.side as OneSide | undefined);
  const lacks = lacksSide(concern) || (bilateral && !side);
  const title = side ? `${capital(side)} ${noun}` : titleOf(concern);
  const now = markers.find((m) => m.id === held?.id);
  const end = now?.to && held?.end === "to" ? "to" : "at";
  const spot: Spot | undefined = now && (end === "to" ? now.to : now);
  const shown = markers.filter((m) => !m.side || m.side === side);

  function hold(next: Held | undefined) {
    setHeld(next);
    setNaming(false);
    setAiming(false);
    setMissed(false);
  }
  // The names can be more than a small screen has room for.
  const askName = () => {
    setNaming(true);
    requestAnimationFrame(() => {
      tray.current?.scrollTo({ top: 0 });
      tray.current?.scrollIntoView({ block: "nearest" });
    });
  };
  // With the same update that changes the answers, so that a fast key press is never lost.
  const [focused, setFocused] = useState(0);
  const toTray = () => setFocused((n) => n + 1);
  useLayoutEffect(() => {
    if (focused) tray.current?.focus();
  }, [focused]);

  function place(at: [number, number], zone?: Zone, on = view) {
    if (aiming && now) {
      const to: Spot = { view: on, at, ...(zone ? { name: zone.id } : {}) };
      change((v) => setTravel(v, concern.id, now.id, to));
      return hold({ id: now.id, end: "to" });
    }
    let id: number | undefined;
    change((v) => {
      const added = addMarker(v, concern.id, { view: on, at, ...(drawingOf(on).mirror ? { side } : {}), ...(zone ? { name: zone.id } : {}) });
      id = added?.id;
      return added?.visit ?? v;
    });
    if (id) hold({ id, end: "at" });
  }
  const remove = (id: number) => {
    change((v) => removeMarker(v, concern.id, id));
    hold(undefined);
    toTray();
  };

  const offers = spot ? offersFor(spot) : [];
  const zone = spot && zoneOf(spot);
  const settled = Boolean(spot && (spot.name || spot.unnamed));
  // One clear name is accepted by the first symptom. Everything else is a question.
  const waits = spot && !settled && end === "at" && offers.length === 1 && !now!.symptoms.length && !naming;
  const choices = naming && spot ? nearestZones(drawingOf(spot.view), toBox(spot.at)).slice(0, 4) : offers;
  const rename = (name: string | null) => {
    change((v) => nameMarker(v, concern.id, now!.id, end, name));
    setNaming(false);
    toTray();
  };

  return (
    <Modal label={`Body map, ${title.toLowerCase()}`} className="body-map" onClose={() => onClose(visit !== before)}>
      <header className="body-head">
        <h2>{title}</h2>
        {bilateral && side && (
          <div className="segments" role="group" aria-label={`Which ${noun}`}>
            {(["left", "right"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={side === s}
                disabled={aiming}
                onClick={() => {
                  setChosenSide(s);
                  hold(undefined);
                }}
              >
                {capital(s)}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          className="text-button"
          aria-pressed={places === "list"}
          onClick={() => setPrefs({ places: places === "list" ? "drawing" : "list" })}
        >
          {places === "list" ? "Use the drawing" : "Use a list"}
        </button>
      </header>

      {lacks ? (
        <div className="body-side" role="group" aria-label="Which side">
          <p>Which {noun} are they pointing to?</p>
          <div className="chips">
            {(["left", "right"] as const).map((s) => (
              <button
                key={s}
                type="button"
                className="chip"
                onClick={() => {
                  if (bilateral) setChosenSide(s);
                  else change((v) => setPlace(v, concern.id, { side: s }));
                  toTray();
                }}
              >
                {capital(s)}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="body-views" role="group" aria-label="View">
            {drawings.map((d) => {
              const n = shown.filter((m) => m.view === d.id || m.to?.view === d.id).length;
              return (
                <button key={d.id} type="button" className="chip" aria-pressed={view === d.id} onClick={() => setView(d.id)}>
                  {d.label}
                  {n > 0 && <small aria-label={`, ${n} marked`}>{n}</small>}
                </button>
              );
            })}
          </div>

          {places === "drawing" ? (
            <div className="body-stage">
              <Edges drawing={drawing} mirrored={drawing.mirror === side && Boolean(side)} />
              <BodyDrawing
                drawing={drawing}
                side={side}
                markers={shown}
                held={held}
                aiming={aiming}
                label={`${title}, ${drawing.label.toLowerCase()}. To choose places without the drawing, use the list.`}
                onPlace={(at) => place(at)}
                onMiss={() => {
                  setMissed(true);
                  if (!aiming) setHeld(undefined);
                }}
                onHold={(next) => {
                  if (next.id !== held?.id || next.end !== held.end) hold(next);
                }}
                onMove={(m, at, merge) => {
                  change((v) => moveMarker(v, concern.id, m.id, m.end, at), merge);
                  hold(m);
                }}
                onRemove={remove}
              />
            </div>
          ) : (
            <div className="body-list">
              <h3>{aiming ? "Where does it travel to?" : "Where do they point?"}</h3>
              <div className="chips">
                {drawing.zones.map((z) => {
                  const there = shown.find((m) => m.view === view && m.name === z.id);
                  return (
                    <button
                      key={z.id}
                      type="button"
                      className="chip"
                      aria-pressed={Boolean(there)}
                      onClick={() => {
                        if (there && !aiming) hold({ id: there.id, end: "at" });
                        else place(fromBox(middleOf(z)), z);
                        toTray();
                      }}
                    >
                      {z.label}
                    </button>
                  );
                })}
              </div>
              {shown.length > 0 && <h3>Marked</h3>}
              <ul>
                {shown.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      aria-pressed={m.id === held?.id}
                      onClick={() => {
                        setView(m.view);
                        hold({ id: m.id, end: "at" });
                        toTray();
                      }}
                    >
                      {capital(describeMarker(m))}
                    </button>
                    <button type="button" className="icon-button" aria-label={`Remove ${describeMarker(m)}`} onClick={() => remove(m.id)}>
                      <Icon name="close" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {!lacks && (
        <section className="body-tray" ref={tray} tabIndex={-1} aria-label="What they feel">
          {!now || !spot ? (
            <p className="body-hint" role="status">
              {missed ? "That was beside the body. Tap on it." : markers.length ? "Tap another place, or tap a marker to change it." : places === "list" ? "Choose where the patient points." : "Tap where the patient points."}
            </p>
          ) : aiming ? (
            <div className="body-name">
              <p role="status">
                <b>{missed ? "That was beside the body. Tap on it." : places === "list" ? "Choose where it travels to." : "Tap where it travels to."}</b>
              </p>
              <button type="button" className="chip is-quiet" onClick={() => setAiming(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <>
              <div className="body-name">
                {settled && !naming ? (
                  <>
                    <p role="status">
                      {end === "to" && "Travels to "}
                      <b>{zone ? (end === "to" ? zone.label.toLowerCase() : zone.label) : "Place without a name"}</b>
                    </p>
                    <button type="button" className="text-button" onClick={askName}>
                      Other name
                    </button>
                  </>
                ) : waits ? (
                  <>
                    <p role="status">
                      <b>{offers[0].label}</b> What do they feel there?
                    </p>
                    <button type="button" className="text-button" onClick={askName}>
                      Other name
                    </button>
                  </>
                ) : (
                  <div role="group" aria-label={end === "to" ? "Name of the place it travels to" : "Name of this place"}>
                    <p role="status" className="sr-only">
                      {end === "to" ? "Which place does it travel to?" : "Which place is it?"}
                    </p>
                    <div className="chips">
                      {choices.map((z) => (
                        <button key={z.id} type="button" className="chip is-offer" aria-pressed={spot.name === z.id} onClick={() => rename(z.id)}>
                          {end === "to" && "To "}
                          {end === "to" ? z.label.toLowerCase() : z.label}
                          {spot.name === z.id ? "" : "?"}
                        </button>
                      ))}
                      <button type="button" className="chip is-quiet" aria-pressed={Boolean(spot.unnamed)} onClick={() => rename(null)}>
                        No name
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="body-symptoms" role="group" aria-label="What they feel there">
                {SYMPTOM_IDS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="chip"
                    aria-pressed={now.symptoms.includes(s)}
                    onClick={() => {
                      change((v) => toggleSymptom(v, concern.id, now.id, s, waits ? offers[0].id : undefined));
                      setNaming(false);
                    }}
                  >
                    <SymptomShape of={s} />
                    {SYMPTOMS[s]}
                  </button>
                ))}
              </div>
              <div className="body-more">
                <button type="button" className="chip is-quiet" aria-pressed={Boolean(now.wide)} onClick={() => change((v) => toggleWide(v, concern.id, now.id))}>
                  Wider area
                </button>
                <button
                  type="button"
                  className="chip is-quiet"
                  aria-pressed={Boolean(now.to)}
                  onClick={() => {
                    if (!now.to) {
                      setAiming(true);
                      return toTray();
                    }
                    change((v) => setTravel(v, concern.id, now.id, undefined));
                    hold({ id: now.id, end: "at" });
                  }}
                >
                  It travels
                </button>
                <button type="button" className="chip is-quiet" onClick={() => remove(now.id)}>
                  Remove
                </button>
              </div>
            </>
          )}
        </section>
      )}

      <footer className="body-foot">
        <button
          type="button"
          className="button"
          disabled={visit === before}
          onClick={() => {
            undo();
            hold(held); // stays chosen if it is still there
          }}
        >
          <Icon name="undo" />
          Undo
        </button>
        <button
          type="button"
          className="button"
          disabled={!markers.length}
          onClick={() => {
            change((v) => clearMarkers(v, concern));
            hold(undefined);
          }}
        >
          Clear all
        </button>
        <button type="button" className="button is-primary" onClick={() => onClose(visit !== before)}>
          Done
        </button>
      </footer>
    </Modal>
  );
}

function Edges({ drawing, mirrored }: { drawing: ReturnType<typeof drawingOf>; mirrored: boolean }) {
  const [a, b] = mirrored ? [drawing.edges[1], drawing.edges[0]] : drawing.edges;
  return (
    <p className="body-edges">
      <span>{a}</span>
      <span>{b}</span>
    </p>
  );
}
