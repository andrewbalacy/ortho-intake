"use client";

import { Icon } from "@/components/ui/Icon";
import type { StaffItem } from "@/lib/intake/desk";
import { review, type DeskRecord } from "@/lib/intake/deskStore";

// What the front desk passed on for someone qualified to look at. No urgency is suggested, and
// neither a discard nor a reset clears it.
export default function StaffItems({ record, items }: { record: DeskRecord; items: StaffItem[] }) {
  if (!items.length) return null;
  const waiting = items.filter((i) => !record.reviewed[i.id]);
  return (
    <section className="staff-items" aria-labelledby="staff-items" data-waiting={waiting.length > 0}>
      <h2 id="staff-items">
        <Icon name="staff" />
        For qualified clinical staff
      </h2>
      <ul>
        {items.map((i) => {
          const how = record.reviewed[i.id];
          return (
            <li key={i.id}>
              <p>{i.text}</p>
              {how ? (
                <button type="button" className="text-button" onClick={() => review(record.patientId, i.id, undefined)}>
                  <Icon name="check" />
                  {how === "told" ? "Provider told" : "Reviewed"}
                  <span className="sr-only">, press to take back</span>
                </button>
              ) : (
                <span>
                  <button type="button" className="button" onClick={() => review(record.patientId, i.id, "told")}>
                    Told the provider
                  </button>
                  <button type="button" className="button" onClick={() => review(record.patientId, i.id, "reviewed")}>
                    Reviewed
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {waiting.length > 0 && <p className="fine">No urgency is suggested here. An empty list would not mean that there is no concern.</p>}
    </section>
  );
}
