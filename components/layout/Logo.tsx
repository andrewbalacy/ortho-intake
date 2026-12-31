"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LogoMark } from "@/components/ui/LogoMark";
import { viewHref } from "./views";

export default function Logo({ markOnly = false }: { markOnly?: boolean }) {
  const patientId = useSearchParams().get("patient");
  return (
    <Link
      href={viewHref("/", patientId)}
      className="logo"
      aria-label="OrthoIntake, Patient Intake"
    >
      <LogoMark />
      {!markOnly && <span>OrthoIntake</span>}
    </Link>
  );
}
