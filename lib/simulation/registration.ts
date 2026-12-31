import registrations from "@/data/simulation/v1/registrations.json";
import type { Registration } from "@/lib/intake/types";

// What the front desk wrote down before rooming. It is shown as their words and never
// becomes an answer by itself. The rest of what a simulated patient says stays in the
// visits folder, which nothing in the app reads.
export const registrationOf = (patientId: string): Registration | undefined =>
  (registrations as Record<string, Registration>)[patientId];
