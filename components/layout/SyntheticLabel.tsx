"use client";

import { Icon } from "@/components/ui/Icon";
import { useSource } from "./useSource";

// Always on screen: a strip above the patient on phones, beside the patient elsewhere.
export default function SyntheticLabel({ strip = false }: { strip?: boolean }) {
  const { simulated } = useSource();
  const label = simulated ? "Simulated patient" : "Synthetic data";
  const mark = simulated ? "is-simulated" : "";
  return strip ? (
    <section className={`synthetic-strip ${mark}`} aria-label="Data notice">
      {label}. Not for clinical use.
    </section>
  ) : (
    <p className={`synthetic-label ${mark}`}>
      <Icon name="synthetic" />
      {label}
    </p>
  );
}
