import { describeAge } from "@/lib/fhir/age";
import { allergenLabel, isCurrentAllergy, isWithdrawnAllergy } from "@/lib/fhir/allergies";
import {
  cleanDisplay,
  conditionName,
  encounterName,
  encounterReason,
  hasPeriod,
  isWithdrawn,
  statusGroup,
  RECENT_ENCOUNTERS,
} from "@/lib/fhir/transforms";
import { formatDate } from "@/lib/dates";
import type {
  FHIRAllergyIntolerance,
  FHIRCodeableConcept,
  FHIRCondition,
  FHIREncounter,
  FHIRPatient,
} from "@/lib/fhir/types";
import type { Chart, FHIRResource, ResourceType, StatusKind } from "./chart";

// How each FHIR resource type is named, listed and traced to its source. The inspector
// and the FHIR Explorer both read from here. A new resource type is added as one entry.

export const NOT_RECORDED = "Not recorded";

// One extracted value and the elements of the source record it was read from.
export interface Field {
  label: string;
  value: string;
  paths: string[]; // empty when the value comes from a rule or another record
  note?: string;
}

interface ResourceDefinition<T> {
  usage: string;
  name: (record: T) => string;
  summary: (record: T) => string;
  fields: (record: T, chart: Chart, index: number) => Field[];
}

// ---- Reading single elements

export const statusOf = (record: { clinicalStatus?: FHIRCodeableConcept }): string =>
  record.clinicalStatus?.coding?.[0]?.code ?? NOT_RECORDED.toLowerCase();

export const verificationOf = (record: { verificationStatus?: FHIRCodeableConcept }): string =>
  record.verificationStatus?.coding?.[0]?.code ?? NOT_RECORDED;

export const encounterDate = (e: FHIREncounter): string | undefined =>
  e.period?.start ?? e.period?.end;

const CLASS_NAMES: Record<string, string> = {
  AMB: "Ambulatory",
  IMP: "Inpatient",
  EMER: "Emergency",
  HH: "Home health",
  VR: "Virtual",
};

export const classCode = (e: FHIREncounter): string => e.class?.code?.toUpperCase() ?? "";

export const className = (e: FHIREncounter): string =>
  CLASS_NAMES[classCode(e)] ?? e.class?.display ?? e.class?.code ?? "Class not recorded";

export function reactionsOf(allergy: FHIRAllergyIntolerance): string[] {
  return (allergy.reaction ?? [])
    .flatMap((r) => r.manifestation ?? [])
    .map((m) => m.text ?? m.coding?.find((c) => c.display)?.display)
    .filter((m) => m !== undefined);
}

// FHIR allows an onset or end as an age, range, period or note instead of a date. Those
// are present in the source, so they must not be reported as missing.
export function eventDate(condition: FHIRCondition, event: "onset" | "abatement"): string {
  const date = condition[`${event}DateTime`];
  if (date) return formatDate(date);
  return ["Age", "Period", "Range", "String"].some((form) => `${event}${form}` in condition)
    ? "Recorded in another form, see source JSON"
    : NOT_RECORDED;
}

// Where conditionName and allergenLabel found their text.
function namePath(code?: FHIRCodeableConcept): string[] {
  if (code?.text !== undefined) return ["code.text"];
  const i = code?.coding?.findIndex((c) => c.display) ?? -1;
  return i < 0 ? [] : [`code.coding[${i}].display`];
}

const statusPath = (record: { clinicalStatus?: FHIRCodeableConcept }): string[] =>
  record.clinicalStatus?.coding?.[0]?.code ? ["clinicalStatus.coding[0].code"] : [];

// ---- Definitions

function patientFields(patient: FHIRPatient, { asOf, intake, records }: Chart): Field[] {
  const p = intake.patient;
  const official = patient.name?.findIndex((n) => n.use === "official") ?? -1;
  const n = Math.max(0, official);
  const name = patient.name?.[n];
  const mr =
    patient.identifier?.findIndex((id) => id.type?.coding?.some((c) => c.code === "MR")) ?? -1;
  const id = mr >= 0 && patient.identifier?.[mr].value ? mr : 0;
  const latest = records.Encounter?.find(hasPeriod);
  const birth = patient.birthDate;

  return [
    {
      label: "Name",
      value: p.name,
      paths: [
        ...(name?.given ? [`name[${n}].given`] : []),
        ...(name?.family ? [`name[${n}].family`] : []),
      ],
    },
    {
      label: "Age",
      value: birth || p.death ? describeAge(p) : NOT_RECORDED,
      paths: [...(birth ? ["birthDate"] : []), ...(p.death?.date ? ["deceasedDateTime"] : [])],
      note: !birth
        ? undefined
        : !p.death
          ? !p.age
            ? "the birth date cannot be used"
            : `calculated ${asOf ? `as of ${formatDate(asOf)}` : "today"}${p.age.min === p.age.max ? "" : ", the birth date is incomplete"}`
          : p.death.age === undefined
            ? "needs both full dates"
            : "calculated at death",
    },
    ...(p.death
      ? [
          {
            label: "Deceased",
            value: p.death.date ? formatDate(p.death.date) : "Yes, no date recorded",
            paths: [p.death.date ? "deceasedDateTime" : "deceasedBoolean"],
          },
        ]
      : []),
    {
      label: "Date of birth",
      value: birth ? formatDate(birth) : NOT_RECORDED,
      paths: birth ? ["birthDate"] : [],
    },
    { label: "Sex", value: p.sex, paths: patient.gender ? ["gender"] : [] },
    {
      label: "MRN",
      value: p.mrn,
      paths: patient.identifier?.[id]?.value ? [`identifier[${id}].value`] : ["id"],
      note: p.mrn.startsWith("SYN-") ? "shortened for display" : undefined,
    },
    {
      label: "Encounter reason",
      value: cleanDisplay(p.reasonForVisit),
      paths: [],
      note: latest
        ? `from the latest Encounter, ${latest.reasonCode?.length ? "reasonCode" : "type"}`
        : undefined,
    },
    {
      label: "Encounter type",
      value: p.appointmentType,
      paths: [],
      note: latest ? "from the latest Encounter, class" : undefined,
    },
  ];
}

const OVERVIEW_GROUP = {
  active: "Current",
  unrecorded: "No recorded status",
  other: "Not active",
};

function conditionFields(c: FHIRCondition): Field[] {
  return [
    { label: "Condition", value: conditionName(c), paths: namePath(c.code) },
    { label: "Clinical status", value: statusOf(c), paths: statusPath(c) },
    {
      label: "Onset",
      value: eventDate(c, "onset"),
      paths: c.onsetDateTime ? ["onsetDateTime"] : [],
    },
    ...(eventDate(c, "abatement") === NOT_RECORDED
      ? []
      : [
          {
            label: "End",
            value: eventDate(c, "abatement"),
            paths: c.abatementDateTime ? ["abatementDateTime"] : [],
          },
        ]),
    ...(isWithdrawn(c)
      ? [
          {
            label: "Verification",
            value: verificationOf(c),
            paths: ["verificationStatus.coding[0].code"],
          },
          {
            label: "Overview group",
            value: "Left out",
            paths: [],
            note: `verification is ${verificationOf(c)}`,
          },
        ]
      : [
          {
            label: "Overview group",
            value: OVERVIEW_GROUP[statusGroup(c)],
            paths: [],
            note: `status is ${statusOf(c)}`,
          },
        ]),
  ];
}

function encounterFields(e: FHIREncounter, _chart: Chart, index: number): Field[] {
  const type = e.type?.[0];
  const typePath =
    type?.text !== undefined
      ? ["type[0].text"]
      : type?.coding?.[0]?.display !== undefined
        ? ["type[0].coding[0].display"]
        : e.class?.display !== undefined
          ? ["class.display"]
          : [];
  const date = encounterDate(e);
  const reason = encounterReason(e);
  const recent = hasPeriod(e) && index < RECENT_ENCOUNTERS;
  return [
    {
      label: "Type",
      value: encounterName(e),
      paths: typePath,
      note: typePath.length ? undefined : "not recorded, so a general label is shown",
    },
    {
      label: "Date",
      value: date ? formatDate(date) : NOT_RECORDED,
      paths: date ? [e.period?.start ? "period.start" : "period.end"] : [],
    },
    {
      label: "Class",
      value: className(e),
      paths: e.class?.code ? ["class.code"] : e.class?.display ? ["class.display"] : [],
    },
    { label: "Reason", value: reason ?? NOT_RECORDED, paths: reason ? ["reasonCode"] : [] },
    {
      label: "Listed in overview",
      value: recent ? "Yes" : "No",
      paths: [],
      note: `${recent ? "one of" : "not among"} the ${RECENT_ENCOUNTERS} most recent`,
    },
  ];
}

function allergyFields(a: FHIRAllergyIntolerance, { intake }: Chart): Field[] {
  const current = isCurrentAllergy(a);
  // Only records that deny allergies are left when the status is withheld.
  const withheld = current && intake.allergies.status === "unavailable";
  const reactions = reactionsOf(a);
  return [
    { label: "Allergen", value: allergyName(a), paths: namePath(a.code) },
    { label: "Clinical status", value: statusOf(a), paths: statusPath(a) },
    {
      label: "Reaction",
      value: reactions.join(", ") || NOT_RECORDED,
      paths: reactions.length ? ["reaction"] : [],
    },
    {
      label: "Listed in overview",
      value: current && !withheld ? "Yes" : "No",
      paths: [],
      note: withheld ? "other records may be missing" : `status is ${allergyStatusOf(a)}`,
    },
  ];
}

// A withdrawn record may still carry an active status, which must not stand alone.
export const allergyStatusOf = (a: FHIRAllergyIntolerance): string =>
  isWithdrawnAllergy(a) ? a.verificationStatus!.coding![0].code! : statusOf(a);

export const allergyRecordKind = (a: FHIRAllergyIntolerance): StatusKind =>
  isCurrentAllergy(a) ? "documented" : "inactive";

const allergyName = (a: FHIRAllergyIntolerance): string =>
  allergenLabel(a.code) ?? "Unknown allergen";

const DEFINITIONS: {
  [T in ResourceType]: ResourceDefinition<NonNullable<Chart["records"][T]>[number]>;
} = {
  Patient: {
    usage:
      "Demographics come from the Patient record. Visit context comes from the encounter with the latest date.",
    name: () => "Patient record",
    summary: (p) => p.id,
    fields: patientFields,
  },
  Condition: {
    usage:
      "Chart Overview shows every condition except those recorded as refuted or entered in error. Those with an active or unrecorded clinical status come first, and all others are grouped as not active.",
    name: conditionName,
    // A withdrawn record may still carry an active status, which must not stand alone.
    summary: (c) => (isWithdrawn(c) ? verificationOf(c) : statusOf(c)),
    fields: conditionFields,
  },
  Encounter: {
    usage: `Encounters are sorted by start date, or end date if there is no start. Chart Overview lists the ${RECENT_ENCOUNTERS} most recent.`,
    name: encounterName,
    summary: (e) => {
      const date = encounterDate(e);
      return date ? formatDate(date) : "No date recorded";
    },
    fields: encounterFields,
  },
  AllergyIntolerance: {
    usage:
      "Chart Overview lists current allergies. An empty result means unknown. Only a recorded statement counts as no known allergies.",
    name: allergyName,
    summary: allergyStatusOf,
    fields: allergyFields,
  },
};

// A record is only ever paired with the definition of its own resource type.
const definitionOf = (type: ResourceType) => DEFINITIONS[type] as ResourceDefinition<FHIRResource>;

export const usageOf = (type: ResourceType): string => DEFINITIONS[type].usage;
export const nameOf = (type: ResourceType, record: FHIRResource): string =>
  definitionOf(type).name(record);
export const summaryOf = (type: ResourceType, record: FHIRResource): string =>
  definitionOf(type).summary(record);
export const fieldsOf = (chart: Chart, type: ResourceType, index: number): Field[] => {
  const resource = chart.records[type]?.[index];
  return resource ? definitionOf(type).fields(resource, chart, index) : [];
};
