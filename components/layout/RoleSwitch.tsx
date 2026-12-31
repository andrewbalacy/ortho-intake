"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSource } from "./useSource";

const ROLES = [
  { view: "/front-desk", label: "Front Desk" },
  { view: "/visit", label: "Medical Assistant" },
];

// Shows the simulation as either role sees it. A demonstration aid: it signs nobody in and
// protects nothing. What real roles would need is in docs/roles.md.
export default function RoleSwitch() {
  const { view, href } = useSource();
  const patientId = useSearchParams().get("patient");
  return (
    <nav className="segments role-switch" aria-label="Demonstration role">
      {ROLES.map((r) => (
        <Link key={r.view} href={href(r.view, patientId)} aria-current={r.view === view ? "page" : undefined}>
          {r.label}
        </Link>
      ))}
    </nav>
  );
}
