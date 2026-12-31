"use client";

import { useEffect, useMemo, useRef } from "react";

interface Line {
  path: string; // empty for a closing bracket
  indent: number;
  name?: string;
  value: string;
  kind: "string" | "other" | "bracket";
  comma: boolean;
}

// The same lines as JSON.stringify(value, null, 2), each with the FHIR path it belongs to.
export function toLines(value: unknown): Line[] {
  const lines: Line[] = [];
  const walk = (node: unknown, path: string, indent: number, comma: boolean, name?: string) => {
    if (node === null || typeof node !== "object") {
      const kind = typeof node === "string" ? "string" : "other";
      lines.push({ path, indent, name, value: JSON.stringify(node), kind, comma });
      return;
    }
    const isArray = Array.isArray(node);
    const entries = Object.entries(node).filter(([, child]) => child !== undefined);
    const [open, close] = isArray ? "[]" : "{}";
    if (entries.length === 0) {
      lines.push({ path, indent, name, value: open + close, kind: "bracket", comma });
      return;
    }
    lines.push({ path, indent, name, value: open, kind: "bracket", comma: false });
    entries.forEach(([key, child], i) => {
      const childPath = isArray ? `${path}[${key}]` : path ? `${path}.${key}` : key;
      walk(child, childPath, indent + 1, i < entries.length - 1, isArray ? undefined : key);
    });
    lines.push({ path: "", indent, value: close, kind: "bracket", comma });
  };
  walk(value, "", 0, false);
  return lines;
}

const isWithin = (path: string, target: string): boolean =>
  path === target || path.startsWith(`${target}.`) || path.startsWith(`${target}[`);

interface Props {
  label: string;
  resource: object;
  highlight?: string[]; // FHIR paths to mark and bring into view
}

export default function JsonSource({ label, resource, highlight = [] }: Props) {
  const lines = useMemo(() => toLines(resource), [resource]);
  const box = useRef<HTMLPreElement>(null);
  const target = highlight.join();

  useEffect(() => {
    const hit = target ? box.current?.querySelector<HTMLElement>(".is-hit") : null;
    if (!hit || !box.current) return;
    box.current.scrollTo({ top: hit.offsetTop - box.current.clientHeight / 3 });
    box.current.scrollIntoView({ block: "nearest" });
  }, [target]);

  return (
    <pre
      ref={box}
      tabIndex={0}
      role="region"
      aria-label={`Source JSON for ${label}`}
      className="json"
    >
      {lines.map((line, i) => (
        <span
          key={i}
          className={`json-line ${line.path && highlight.some((h) => isWithin(line.path, h)) ? "is-hit" : ""}`}
        >
          {"  ".repeat(line.indent)}
          {line.name !== undefined && (
            <>
              <span className="json-key">{JSON.stringify(line.name)}</span>
              {": "}
            </>
          )}
          <span className={`json-${line.kind}`}>{line.value}</span>
          {line.comma && ","}
          {"\n"}
        </span>
      ))}
    </pre>
  );
}
