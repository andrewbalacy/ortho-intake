"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CategoryIcon, Icon } from "@/components/ui/Icon";
import { VIEWS, viewHref } from "./views";

interface Props {
  className: string;
  patients: React.ReactNode; // opens the patient list, which is a panel and not a view
}

export default function ViewNav({ className, patients }: Props) {
  const pathname = usePathname();
  const patientId = useSearchParams().get("patient");

  return (
    <nav className={className} aria-label="Workspace">
      <ul>
        <li>{patients}</li>
        {VIEWS.map((view) => (
          <li key={view.href}>
            <Link
              href={viewHref(view.href, patientId)}
              className={`nav-item is-${view.category ?? "brand"}`}
              aria-label={view.label}
              aria-current={pathname === view.href ? "page" : undefined}
            >
              {view.category ? <CategoryIcon of={view.category} /> : <Icon name={view.icon!} />}
              <span className="nav-label">{view.label}</span>
              <span className="nav-short">{view.short}</span>
              <span className="tip" aria-hidden="true">
                {view.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
