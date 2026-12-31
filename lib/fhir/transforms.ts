import { recordedDeath } from "./age";
import type {
  FHIRPatient,
  FHIRCondition,
  FHIREncounter,
  FHIRBundle,
} from "./types";
import { formatDate, plural } from "@/lib/dates";
import type { BriefingNote, Patient, PatientSummary, Condition, Encounter } from "@/types/patient";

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
    death: recordedDeath(patient),
    dob: formatDOB(patient.birthDate),
    birthDate: patient.birthDate,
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
    death: recordedDeath(patient),
    birthDate: patient.birthDate,
    sex: formatSex(patient.gender),
    mrn: extractMRN(patient),
    relevanceScore: null, // overwritten by the service after scoring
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

export function conditionName(condition: FHIRCondition): string {
  return cleanDisplay(
    condition.code?.text ??
      condition.code?.coding?.find((coding) => coding.display)?.display ??
      "Unknown condition",
  );
}

// What the record says about a condition's status. A missing status is its own group: it
// is neither active nor inactive, and no view may present it as either.
export type StatusGroup = "active" | "unrecorded" | "other";

export function statusGroup(condition: FHIRCondition): StatusGroup {
  const status = condition.clinicalStatus?.coding?.[0]?.code;
  if (!status) return "unrecorded";
  return status === "active" ? "active" : "other";
}

// A record that says the condition was ruled out, or was entered by mistake. It is not part of
// the patient's history, so the intake views leave it out and say so. Allergies follow the
// same rule. The record stays in the FHIR Explorer.
export function isWithdrawn(condition: FHIRCondition): boolean {
  const verification = condition.verificationStatus?.coding?.[0]?.code;
  return verification === "refuted" || verification === "entered-in-error";
}

// Active conditions, and those without a recorded status so none is missed. For searching
// and ordering only: this does not make a condition active.
export const isListedCondition = (condition: FHIRCondition): boolean =>
  !isWithdrawn(condition) && statusGroup(condition) !== "other";

// The conditions recorded as active.
export function transformConditions(
  bundle: FHIRBundle<FHIRCondition>,
): Condition[] {
  return (bundle.entry ?? [])
    .map((e) => e.resource)
    .filter((c) => !isWithdrawn(c) && statusGroup(c) === "active")
    .map((c) => ({ name: conditionName(c) }));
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

export function sortByDate(encounters: FHIREncounter[]): FHIREncounter[] {
  return [...encounters].sort(
    (a, b) => getEncounterDate(b) - getEncounterDate(a),
  );
}

export function encounterName(encounter: FHIREncounter): string {
  return cleanDisplay(
    encounter.type?.[0]?.text ??
      encounter.type?.[0]?.coding?.[0]?.display ??
      encounter.class?.display ??
      "Clinical encounter",
  );
}

// The recorded reasons only. extractReasonForVisit falls back to the encounter type.
export function encounterReason(encounter: FHIREncounter): string | undefined {
  const reasons = (encounter.reasonCode ?? [])
    .map((r) => r.text ?? r.coding?.find((c) => c.display)?.display)
    .filter((r) => r !== undefined)
    .map(cleanDisplay);
  return reasons.join(", ") || undefined;
}

// How many encounters the intake view lists.
export const RECENT_ENCOUNTERS = 5;

export function transformEncounters(
  bundle: FHIRBundle<FHIREncounter>,
): Encounter[] {
  const raw = (bundle.entry ?? [])
    .map((e) => e.resource)
    .filter(hasPeriod);

  return sortByDate(raw)
    .slice(0, RECENT_ENCOUNTERS)
    .map((e) => ({
      type: encounterName(e),
      date: (e.period?.start ?? e.period?.end)!.slice(0, 10),
      reason: encounterReason(e),
    }));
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

// Allergy status is not repeated here: the briefing lists it under "Confirm with
// the patient", next to these notes, in the words of describeAllergies.
// encounterCount is the number retrieved. `encounters` is only the recent few.
export function buildChartContext(
  conditions: Condition[] | null,
  encounters: Encounter[] | null,
  encounterCount: number,
): BriefingNote[] {
  const notes: BriefingNote[] = [];

  if (!encounters) {
    notes.push(["Encounter history could not be loaded."]);
  } else if (encounters.length === 0) {
    notes.push(["No encounters on file."]);
  } else {
    const [latest] = encounters;
    const others = encounterCount - 1;
    notes.push([
      "Most recent encounter: ",
      { value: latest.type },
      " on ",
      { value: formatDate(latest.date) },
      ...(latest.reason ? [", for ", { value: latest.reason }] : []),
      ".",
    ]);
    if (others > 0) notes.push([`${plural(others, "other encounter")} retrieved.`]);
  }

  if (!conditions) {
    notes.push(["Conditions could not be loaded, so active conditions are unknown."]);
  } else if (conditions.length === 0) {
    notes.push(["No active conditions on file."]);
  } else {
    const [first, second, ...rest] = conditions;
    notes.push([
      "Active conditions include ",
      { value: first.name },
      ...(second ? [rest.length > 0 ? ", " : " and ", { value: second.name }] : []),
      rest.length > 0 ? ` and ${rest.length} more.` : ".",
    ]);
  }

  return notes;
}
