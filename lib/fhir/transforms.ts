import type {
  FHIRPatient,
  FHIRCondition,
  FHIREncounter,
  FHIRBundle,
} from "./types";
import { describeAllergies } from "./allergies";
import type { Patient, PatientSummary, Condition, AllergyStatus, Encounter } from "@/types/patient";

// ---------------------------------------------------------------------------
// Patient
// ---------------------------------------------------------------------------

function extractName(patient: FHIRPatient): string {
  const name =
    patient.name?.find((n) => n.use === "official") ?? patient.name?.[0];
  if (!name) return "Unknown Patient";
  const given = name.given?.join(" ") ?? "";
  const family = name.family ?? "";
  return [given, family].filter(Boolean).join(" ");
}

function calculateAge(birthDate?: string): number {
  if (!birthDate) return 0;
  const birth = new Date(birthDate);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}

function formatDOB(birthDate?: string): string {
  if (!birthDate) return "—";
  const [y, m, d] = birthDate.split("-");
  return `${m}/${d}/${y}`;
}

function formatSex(gender?: string): string {
  return (
    { male: "Male", female: "Female", other: "Other", unknown: "Unknown" }[
      gender ?? ""
    ] ?? "Unknown"
  );
}

function extractMRN(patient: FHIRPatient): string {
  // Prefer identifier with HL7 type code "MR" (medical record number)
  const mrId = patient.identifier?.find((id) =>
    id.type?.coding?.some((c) => c.code === "MR"),
  );
  const raw = mrId?.value ?? patient.identifier?.[0]?.value ?? patient.id;
  // UUID-shaped values are hard to read; abbreviate to last 6 chars
  if (raw.includes("-") && raw.length > 12) {
    return `SYN-${raw.slice(-6).toUpperCase()}`;
  }
  return raw;
}

function extractReasonForVisit(encounter?: FHIREncounter | null): string {
  if (encounter === null) return "Unavailable";
  if (!encounter) return "Not documented";
  return (
    encounter.reasonCode?.[0]?.text ??
    encounter.reasonCode?.[0]?.coding?.[0]?.display ??
    encounter.type?.[0]?.text ??
    encounter.type?.[0]?.coding?.[0]?.display ??
    "See chart"
  );
}

function extractAppointmentType(encounter?: FHIREncounter | null): string {
  if (encounter === null) return "Unavailable";
  if (!encounter) return "Clinical Visit";
  const classMap: Record<string, string> = {
    AMB: "Ambulatory Visit",
    IMP: "Inpatient",
    EMER: "Emergency Visit",
    HH: "Home Health",
    VR: "Virtual Visit",
  };
  const mapped = classMap[encounter.class?.code?.toUpperCase() ?? ""];
  return mapped ?? encounter.type?.[0]?.text ?? "Clinical Visit";
}

// mostRecentEncounter: undefined when the chart has none, null when encounters
// could not be loaded.
export function transformPatient(
  patient: FHIRPatient,
  mostRecentEncounter?: FHIREncounter | null,
): Patient {
  return {
    fhirId: patient.id,
    name: extractName(patient),
    age: calculateAge(patient.birthDate),
    dob: formatDOB(patient.birthDate),
    sex: formatSex(patient.gender),
    mrn: extractMRN(patient),
    reasonForVisit: extractReasonForVisit(mostRecentEncounter),
    appointmentType: extractAppointmentType(mostRecentEncounter),
    provider: "—",
  };
}

export function transformPatientSummary(patient: FHIRPatient): PatientSummary {
  return {
    id: patient.id,
    name: extractName(patient),
    age: calculateAge(patient.birthDate),
    sex: formatSex(patient.gender),
    relevanceScore: 0, // overwritten by the service after scoring
  };
}

// ---------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------

// SNOMED display strings append semantic tags like "(disorder)" — strip them.
export function cleanDisplay(raw: string): string {
  return raw
    .replace(/\s*\((disorder|finding|procedure|situation|regime\/therapy)\)$/i, "")
    .trim();
}

export function transformConditions(
  bundle: FHIRBundle<FHIRCondition>,
): Condition[] {
  return (bundle.entry ?? [])
    .map((e) => e.resource)
    .filter((c) => {
      const status = c.clinicalStatus?.coding?.[0]?.code;
      // Include active and conditions without a documented status
      return !status || status === "active";
    })
    .map((c) => {
      const raw =
        c.code?.text ??
        c.code?.coding?.find((coding) => coding.display)?.display ??
        "Unknown condition";
      return { name: cleanDisplay(raw) };
    });
}

// ---------------------------------------------------------------------------
// Encounters
// ---------------------------------------------------------------------------

// Single source of truth for encounter date extraction.
// Uses period.start with period.end as fallback so partially-documented
// encounters still sort deterministically. Returns 0 (epoch) only when
// neither field is present, placing those encounters last when sorted desc.
// Both sortByDate and mostRecentRawEncounter must use this helper so that
// transformEncounters and the reason-for-visit selection always agree on rank.
export function getEncounterDate(encounter: FHIREncounter): number {
  const dateStr = encounter.period?.start ?? encounter.period?.end;
  return dateStr ? new Date(dateStr).getTime() : 0;
}

export function hasPeriod(encounter: FHIREncounter): boolean {
  return !!(encounter.period?.start || encounter.period?.end);
}

function sortByDate(encounters: FHIREncounter[]): FHIREncounter[] {
  return [...encounters].sort(
    (a, b) => getEncounterDate(b) - getEncounterDate(a),
  );
}

export function transformEncounters(
  bundle: FHIRBundle<FHIREncounter>,
): Encounter[] {
  const raw = (bundle.entry ?? [])
    .map((e) => e.resource)
    .filter(hasPeriod);

  return sortByDate(raw)
    .slice(0, 5)
    .map((e) => {
      const typeRaw =
        e.type?.[0]?.text ??
        e.type?.[0]?.coding?.[0]?.display ??
        e.class?.display ??
        "Clinical encounter";
      const dateStr = (e.period?.start ?? e.period?.end)!;
      return {
        type: cleanDisplay(typeRaw),
        date: dateStr.slice(0, 10),
      };
    });
}

// Returns the raw FHIREncounter with the most recent period date.
// The service passes this to transformPatient so reason-for-visit and
// appointment type derive from the same encounter that leads the history list.
// Must use the same hasPeriod filter and sortByDate helper as transformEncounters
// so both views always agree on which encounter is "most recent".
export function mostRecentRawEncounter(
  bundle: FHIRBundle<FHIREncounter>,
): FHIREncounter | undefined {
  const withDates = (bundle.entry ?? [])
    .map((e) => e.resource)
    .filter(hasPeriod);
  return sortByDate(withDates)[0];
}

// ---------------------------------------------------------------------------
// Chart context (Pre-Intake Briefing)
// ---------------------------------------------------------------------------

export function buildChartContext(
  conditions: Condition[] | null,
  allergies: AllergyStatus,
  encounters: Encounter[] | null,
): string[] {
  const notes: string[] = [describeAllergies(allergies).briefing];

  if (!encounters) {
    notes.push("Encounter history could not be loaded.");
  } else if (encounters.length > 0) {
    notes.push(
      `Most recent encounter: ${encounters[0].type} on ${encounters[0].date}.`,
    );
  }

  if (encounters && encounters.length > 1) {
    const prior = encounters.length - 1;
    notes.push(
      `${prior} prior encounter${prior !== 1 ? "s" : ""} available in chart.`,
    );
  }

  if (!conditions) {
    notes.push("Conditions could not be loaded — active conditions unknown.");
  } else if (conditions.length > 0) {
    const listed = conditions
      .slice(0, 2)
      .map((c) => c.name)
      .join("; ");
    const suffix =
      conditions.length > 2 ? ` (+${conditions.length - 2} more)` : "";
    notes.push(`Active conditions include ${listed}${suffix}.`);
  }

  return notes;
}
