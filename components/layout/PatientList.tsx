"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CategoryIcon, Icon } from "@/components/ui/Icon";
import { ageText } from "@/lib/fhir/age";
import type { PatientSummary } from "@/types/patient";
import { useShell } from "./ShellContext";
import { useSource } from "./useSource";

interface Props {
  patients: PatientSummary[];
  defaultPatientId?: string; // shown when the URL names no patient
}

export default function PatientList({ patients, defaultPatientId }: Props) {
  const { view: shown, href, home } = useSource();
  const currentPatientId = useSearchParams().get("patient") ?? defaultPatientId;
  const { closePatientPicker, announce } = useShell();
  const [query, setQuery] = useState("");

  const term = query.trim().toLowerCase();
  const matches = patients.filter((p) =>
    [p.name, p.mrn, p.id].some((text) => text.toLowerCase().includes(term)),
  );
  // About shows no patient, so choosing one there opens the first view.
  const view = shown === "/about" ? home : shown;

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const links = [...e.currentTarget.querySelectorAll<HTMLElement>("a")];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const at = links.indexOf(document.activeElement as HTMLElement);
      const next = links[at + (e.key === "ArrowDown" ? 1 : -1)];
      if (!next) return;
      e.preventDefault();
      next.focus();
    } else if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
      e.preventDefault();
      if (term) links[0]?.click();
    }
  }

  return (
    <div className="directory" onKeyDown={onKeyDown}>
      <div className="search">
        <Icon name="search" />
        <input
          type="search"
          autoComplete="off"
          aria-label="Search patients by name, MRN or ID"
          placeholder="Search patients"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <kbd aria-hidden="true">/</kbd>
      </div>
      <nav aria-label="Patient list" className="directory-list">
        {matches.length === 0 ? (
          <p className="directory-note">
            {patients.length === 0
              ? "No patients found in sandbox."
              : `No match among the ${patients.length} loaded patients.`}
          </p>
        ) : (
          <ul>
            {matches.map((p) => (
              <li key={p.id}>
                <Link
                  href={href(view, p.id)}
                  aria-current={p.id === currentPatientId ? "true" : undefined}
                  onClick={() => {
                    closePatientPicker();
                    announce(`${p.name} selected`);
                  }}
                >
                  <span className="directory-name">{p.name}</span>
                  <span className="directory-meta">
                    {p.death ? "Deceased" : p.age ? `${ageText(p.age)}, ${p.sex}` : p.sex}
                  </span>
                  {/* The front desk needs to know who it is, not what is on file. */}
                  {shown === "/front-desk" ? null : p.relevanceScore === null ? (
                    <span className="term-tag is-unavailable">Conditions unknown</span>
                  ) : (
                    p.relevanceScore > 0 && (
                      <span className="term-tag">
                        <CategoryIcon of="orthopedics" />
                        Orthopedic term
                      </span>
                    )
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </nav>
    </div>
  );
}
