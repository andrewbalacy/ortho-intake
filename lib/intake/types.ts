// What is collected for one simulated visit. It is not FHIR and never leaves the browser.

export type Side = "left" | "right" | "both";

// A question without an answer has not been asked. That is never read as a negative.
export type AnswerState = "answered" | "denied" | "unsure" | "declined";

// A time as the patient gave it. "ago" is approximate, and a date may lack a day or month.
export type When =
  | { kind: "date"; date: string }
  | { kind: "ago"; unit: Unit; count?: number };
export type Unit = "day" | "week" | "month" | "year";

export interface Answer {
  state: AnswerState;
  picks: string[]; // option IDs
  denied?: string[]; // options the patient said no to, one by one
  each?: Record<string, string>; // a separate response for each treatment
  when?: When;
  words?: string; // free text beside the choice, or instead of one
  line?: string; // the shorthand it was read from
  place?: Place; // where it was asked about, for answers that hold for that place alone
  confirmed?: true; // the front desk wrote it, and someone confirmed it during rooming
}

export interface Place {
  region: string;
  side?: Side;
  area?: string;
}

// Answers that several concerns can share, once someone confirms that they do.
export type Group = "event" | "care";

export interface Note {
  id: number;
  text: string;
}

export interface Concern {
  id: string;
  region: string;
  side?: Side;
  area?: string; // a more exact or free name, such as "ankle" or "ribs"
  answers: Record<string, Answer>;
  shared: Partial<Record<Group, string>>; // the concern whose answers count here as well
  separate?: true; // confirmed as unrelated to the others
  settled?: true; // related to one that was cleared since, so its relation was asked already
  notes: Note[];
  gave?: Group[]; // shared answers that were first said about this concern
  checked?: Partial<Record<Compared, Outcome>>; // answers that differ from the chart, asked again
  kept?: Array<{ id: string; answer: Answer }>; // answers of its own that others took the place of
}

// Answers that are compared with the chart, and what the patient said when asked again. "stands"
// repeats the answer. Neither changes the answer or the chart.
export type Compared = "prior" | "surgery";
export type Outcome = "stands" | "unsure";

export type Informant = "patient" | "parent" | "other";

export interface Visit {
  version: 1;
  patientId: string;
  concerns: Concern[];
  primary?: string;
  informant?: Informant;
  next: number; // the next unused ID
  hpi?: { text: string; from: string[] }; // staff wording, and the generated sentences it was based on
}

export interface Registration {
  reason: string;
  side?: "left" | "right";
  by: "patient" | "parent" | "front-desk";
}
