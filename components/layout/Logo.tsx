"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LogoMark } from "@/components/ui/LogoMark";
import { useSource } from "./useSource";

export default function Logo({ markOnly = false }: { markOnly?: boolean }) {
  const patientId = useSearchParams().get("patient");
  const { href, home, simulated } = useSource();
  return (
    <Link href={href(home, patientId)}
      className="logo"
      aria-label={`OrthoIntake, ${simulated ? "Today’s Visit" : "Chart Overview"}`}
    >
      <LogoMark />
      {!markOnly && <span>OrthoIntake</span>}
    </Link>
  );
}
