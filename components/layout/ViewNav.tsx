"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { VIEWS, viewHref } from "./views";

export default function ViewNav({ className }: { className: string }) {
  const pathname = usePathname();
  const patientId = useSearchParams().get("patient");

  return (
    <nav className={`nav ${className}`} aria-label="Views">
      {VIEWS.map((view) => (
        <Link
          key={view.href}
          href={viewHref(view.href, patientId)}
          aria-label={view.label}
          aria-current={pathname === view.href ? "page" : undefined}
        >
          <Icon name={view.icon} />
          <span className="nav-long">{view.label}</span>
          <span className="nav-short">{view.short}</span>
        </Link>
      ))}
    </nav>
  );
}
