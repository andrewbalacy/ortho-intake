"use client";

import { useRef, useState } from "react";
import { SYMPTOMS, type Detail, type Drawing, type Point } from "@/lib/intake/body/drawings";
import { BOX, curve, fromBox, isMirrored, mirrorX, nearBody, outlinePath, toBox } from "@/lib/intake/body/geometry";
import { describeMarker, type End } from "@/lib/intake/body/markers";
import type { Marker, Symptom } from "@/lib/intake/types";

export interface Held {
  id: number;
  end: End;
}

interface Props {
  drawing: Drawing;
  side?: "left" | "right";
  markers: Marker[];
  held?: Held;
  aiming: boolean; // the next tap says where it travels to
  label: string;
  onPlace: (at: [number, number]) => void;
  onMiss: () => void; // a tap beside the body
  onHold: (held: Held) => void;
  onMove: (held: Held, at: [number, number], merge?: string) => void;
  onRemove: (id: number) => void;
}

const STEP: Record<string, Point> = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] };
const SLOP = 6; // a finger is never quite still

// The drawing and what is marked on it. Positions are stored before mirroring, and turned into
// screen positions only here.
export default function BodyDrawing({ drawing, side, markers, held, aiming, label, onPlace, onMiss, onHold, onMove, onRemove }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ held: Held; x: number; y: number; moved: boolean } | null>(null);
  const [draft, setDraft] = useState<{ held: Held; at: [number, number] }>();
  const mirrored = isMirrored(drawing, side);

  const under = (e: { clientX: number; clientY: number }): [number, number] | undefined => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    const on = nearBody(drawing, [mirrorX(p.x, mirrored), p.y]);
    return on && fromBox(on);
  };
  const seen = ([x, y]: Point): Point => {
    const p = toBox([x, y]);
    return [mirrorX(p[0], mirrored), p[1]];
  };
  const at = (m: Marker, end: End): Point => {
    if (draft?.held.id === m.id && draft.held.end === end) return seen(draft.at);
    return seen(end === "to" ? m.to!.at : m.at);
  };

  const handle = (m: Marker, end: End) => ({
    tabIndex: 0,
    role: "button",
    "aria-pressed": held?.id === m.id && held.end === end,
    "aria-label": `${end === "to" ? "Where it travels to: " : ""}${describeMarker(m)}. Arrow keys move it, Delete removes it.`,
    className: "mark",
    onPointerDown: (e: React.PointerEvent<SVGGElement>) => {
      if (aiming || !e.isPrimary) return;
      drag.current = { held: { id: m.id, end }, x: e.clientX, y: e.clientY, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > SLOP) d.moved = true;
      const to = d.moved && under(e);
      if (to) setDraft({ held: d.held, at: to });
    },
    onPointerUp: () => {
      const d = drag.current;
      if (d?.moved && draft) onMove(d.held, draft.at);
      setDraft(undefined);
    },
    onPointerCancel: () => {
      drag.current = null;
      setDraft(undefined);
    },
    onClick: (e: React.MouseEvent) => {
      if (aiming) return; // the drawing takes it
      e.stopPropagation();
      drag.current = null;
      onHold({ id: m.id, end });
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      const by = STEP[e.key];
      if (by) {
        e.preventDefault();
        const [x, y] = toBox(end === "to" ? m.to!.at : m.at);
        const by1 = e.shiftKey ? 4 : 1;
        const next: Point = [x + (mirrored ? -1 : 1) * by[0] * by1, y + by[1] * by1];
        onHold({ id: m.id, end });
        onMove({ id: m.id, end }, fromBox(next), `move:${m.id}:${end}`);
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onHold({ id: m.id, end });
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        onRemove(m.id);
      }
    },
  });

  // Labels of places close together stand under each other.
  const labels: Point[] = [];
  const clear = ([x, y]: Point): Point => {
    const beside = ([a, b]: Point) => a > BOX[0] / 2 === x > BOX[0] / 2 && Math.abs(a - x) < 130 && Math.abs(b - y) < 17;
    while (labels.some(beside)) y += 17;
    labels.push([x, y]);
    return [x, y];
  };

  return (
    <svg
      ref={svg}
      className="body-drawing"
      viewBox={`-46 0 ${BOX[0] + 92} ${BOX[1]}`}
      role="group"
      aria-label={label}
      data-aiming={aiming || undefined}
      onClick={(e) => {
        if (drag.current) return void (drag.current = null);
        const p = under(e);
        if (p) onPlace(p);
        else onMiss();
      }}
    >
      <Figure drawing={drawing} mirrored={mirrored} />
      {markers.map((m) => {
        const here = m.view === drawing.id;
        const there = m.to?.view === drawing.id;
        const color = `var(--mark-${m.symptoms[0] ?? "none"}, var(--ink))`;
        const from = here ? at(m, "at") : undefined;
        const to = there ? at(m, "to") : undefined;
        return (
          <g key={m.id} style={{ color }}>
            {from && to && <Travel from={from} to={to} />}
            {from && m.to && !to && <Travel from={from} to={[from[0], Math.min(from[1] + 46, 394)]} />}
            {from && (
              <g {...handle(m, "at")}>
                <Mark marker={m} at={from} on={held?.id === m.id && held.end === "at"} />
              </g>
            )}
            {to && (
              <g {...handle(m, "to")}>
                <circle cx={to[0]} cy={to[1]} r="18" fill="transparent" />
                <circle className="mark-end" cx={to[0]} cy={to[1]} r="8" />
                {held?.id === m.id && held.end === "to" && <circle className="mark-held" cx={to[0]} cy={to[1]} r="20" />}
              </g>
            )}
            {from && <Label at={clear(from)} text={felt(m.symptoms)} more={m.to && !there ? "travels to another view" : undefined} />}
            {to && !from && <Label at={clear(to)} text={felt(m.symptoms)} more="from another view" />}
          </g>
        );
      })}
    </svg>
  );
}

const felt = (symptoms: Symptom[]) => {
  if (!symptoms.length) return "What is felt?";
  if (symptoms.length > 2) return `${SYMPTOMS[symptoms[0]]} +${symptoms.length - 1}`;
  return symptoms.map((s, i) => (i ? SYMPTOMS[s].toLowerCase() : SYMPTOMS[s])).join(", ");
};

function Label({ at: [x, y], text, more }: { at: Point; text: string; more?: string }) {
  const left = x > BOX[0] / 2;
  const line = { x: left ? x - 22 : x + 22, textAnchor: left ? ("end" as const) : ("start" as const) };
  return (
    <g className="mark-label" aria-hidden="true">
      <text {...line} y={y + 5}>
        {text}
      </text>
      {more && (
        <text {...line} y={y + 20} className="is-more">
          {more}
        </text>
      )}
    </g>
  );
}

function Travel({ from, to }: { from: Point; to: Point }) {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const far = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / far, dy / far];
  const tip: Point = [to[0] - ux * 13, to[1] - uy * 13];
  const wing = (s: number): Point => [tip[0] - ux * 11 + s * uy * 7, tip[1] - uy * 11 - s * ux * 7];
  return (
    <g className="mark-travel">
      <path d={`M${from}L${tip}`} />
      <path d={`M${wing(1)}L${tip}L${wing(-1)}`} />
    </g>
  );
}

function Mark({ marker: m, at: [x, y], on }: { marker: Marker; at: Point; on: boolean }) {
  return (
    <>
      <circle cx={x} cy={y} r="18" fill="transparent" />
      {m.wide && <circle className="mark-wide" cx={x} cy={y} r="42" />}
      {on && <circle className="mark-held" cx={x} cy={y} r={m.wide ? 47 : 20} />}
      {m.symptoms.length ? (
        m.symptoms.map((s, i) => <Shape key={s} of={s} x={x} y={y} r={s === "pain" ? 9 : 8 + i * 4} />)
      ) : (
        <circle cx={x} cy={y} r="8" fill="var(--card)" stroke="var(--ink)" strokeWidth="2.5" />
      )}
    </>
  );
}

// Each symptom has a shape as well as a color.
function Shape({ of, x, y, r }: { of: Symptom; x: number; y: number; r: number }) {
  const c = `var(--mark-${of})`;
  const line = { fill: "none", stroke: c, strokeWidth: 3 };
  if (of === "pain") return <circle cx={x} cy={y} r={r * 0.65} fill={c} />;
  if (of === "swelling") return <circle cx={x} cy={y} r={r} {...line} />;
  if (of === "bruising") return <path d={`M${x},${y - r}L${x + r},${y}L${x},${y + r}L${x - r},${y}Z`} fill={c} fillOpacity=".35" stroke={c} strokeWidth="2" />;
  if (of === "numbness") return <rect x={x - r * 0.8} y={y - r * 0.8} width={r * 1.6} height={r * 1.6} {...line} strokeWidth="2.6" />;
  return <circle cx={x} cy={y} r={r} {...line} strokeDasharray="1 5" strokeLinecap="round" />;
}
export const SymptomShape = ({ of }: { of: Symptom }) => (
  <svg className="symptom-shape" viewBox="-11 -11 22 22" aria-hidden="true">
    <Shape of={of} x={0} y={0} r={9} />
  </svg>
);

function Figure({ drawing, mirrored }: { drawing: Drawing; mirrored: boolean }) {
  const fingers = drawing.outline.filter((o) => o.kind === "finger");
  const others = drawing.outline.filter((o) => o.kind !== "finger");
  return (
    <g className="figure" transform={mirrored ? `translate(${BOX[0]} 0) scale(-1 1)` : undefined} aria-hidden="true">
      <defs>
        {/* The body goes on where the drawing ends. */}
        <linearGradient id="body-ends" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={BOX[1]}>
          <stop offset="0" stopColor="#000" />
          <stop offset="0.04" stopColor="#fff" />
          <stop offset="0.96" stopColor="#fff" />
          <stop offset="1" stopColor={drawing.whole ? "#fff" : "#000"} />
        </linearGradient>
        <mask id="body-mask" maskUnits="userSpaceOnUse" x="-60" y="0" width="420" height={BOX[1]}>
          <rect x="-60" y="0" width="420" height={BOX[1]} fill="url(#body-ends)" />
        </mask>
        <linearGradient id="body-tone" x1="0" x2="1">
          <stop offset="0.6" stopColor="var(--body)" />
          <stop offset="1" stopColor="var(--body-shade)" />
        </linearGradient>
      </defs>
      <g mask="url(#body-mask)">
      {/* All edges first, so that parts that meet have no line between them. */}
      {fingers.map((o, i) => (
        <path key={i} d={outlinePath(o)} fill="none" stroke="var(--body-line)" strokeWidth={o.width} strokeLinecap="round" />
      ))}
      {others.map((o, i) => (
        <path key={i} d={outlinePath(o)} fill={fingers.length ? "var(--body)" : "url(#body-tone)"} stroke="var(--body-line)" strokeWidth={fingers.length ? 4 : 2} strokeLinejoin="round" />
      ))}
      {fingers.map((o, i) => (
        <path key={i} d={outlinePath(o)} fill="none" stroke="var(--body)" strokeWidth={o.width - 4} strokeLinecap="round" />
      ))}
      {fingers.length > 0 && others.map((o, i) => <path key={i} d={outlinePath(o)} fill="var(--body)" />)}
      {drawing.details.map((d, i) => (
        <Landmark key={i} of={d} />
      ))}
      </g>
    </g>
  );
}

function Landmark({ of: d }: { of: Detail }) {
  const c = "var(--body-line)";
  if (d.kind === "line") return <path d={curve(d.points)} fill="none" stroke={c} strokeWidth={d.width} opacity={d.opacity} strokeLinecap="round" />;
  if (d.kind === "shade") return <path d={curve(d.points, true)} fill="var(--body-shade)" opacity=".75" />;
  if (d.kind === "patch") return <path d={curve(d.points, true)} fill="var(--body)" stroke={c} strokeWidth="1.8" />;
  if (d.kind === "dot") return <circle cx={d.at[0]} cy={d.at[1]} r={d.radius} fill={c} opacity=".5" />;
  return <rect x={d.at[0] - 8} y={d.at[1] - 8} width="16" height="17" rx="7" fill="var(--card)" stroke={c} strokeWidth="1.3" opacity=".8" />;
}
