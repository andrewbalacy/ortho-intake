"use client";

import Link from "next/link";
import type { SourceId } from "@/lib/fhir/source";
import { useSource } from "./useSource";

const SOURCES: Array<[SourceId, string]> = [
  ["sandbox", "Live sandbox"],
  ["simulation", "Simulation"],
];

// Chooses where the patients come from. Not fetched ahead, because that would load the
// other source's patient list while this one is on screen.
export default function SourceSwitch() {
  const { source, view, hrefIn } = useSource();
  return (
    <nav className="segments source-switch" aria-label="Patient source">
      {SOURCES.map(([id, label]) => (
        <Link
          key={id}
          href={hrefIn(id, view)}
          prefetch={false}
          aria-current={id === source ? "location" : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
