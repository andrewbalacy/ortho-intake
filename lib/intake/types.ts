// What is collected for one simulated visit. It is not FHIR and never leaves the browser.

export type Side = "left" | "right" | "both";

// A question without an answer has not been asked. That is never read as a negative.
export type AnswerState = "answered" | "denied" | "unsure" | "declined";

// A time as the patient gave it. "ago" is approximate, and a date may lack a day or month.
export type When =
  | { kind: "date"; date: string }
  | { kind: "ago"; unit: Unit; count?: number }
  | { kind: "span"; span: Span };
// As roughly as the front desk asks. Never turned into a date or a number.
export type Span = "past-week" | "over-week" | "long-term";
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

// ---- The body map. A marker is where the patient pointed and what they said they feel there. It
// is their report. It is not an examination finding, and its place is not a structure.

export type Symptom = "pain" | "swelling" | "bruising" | "numbness" | "tingling";

export interface Spot {
  view: string; // the drawing it is on
  at: [number, number]; // part of the width and height of the drawing, before mirroring
  name?: string; // the place, once someone confirmed it
  unnamed?: true; // someone chose to leave it without a name
}
export interface Marker extends Spot {
  id: number;
  side?: "left" | "right"; // of the body part. Drawings of both sides have the side in the name
  own?: true; // placed for this side while both were meant, so no correction moves it to the other
  symptoms: Symptom[]; // none until someone says what is felt there
  wide?: true; // a wider area, not one spot
  to?: Spot; // where the patient says it travels to
  moves?: Symptom[]; // what travels there. Empty until someone says so, if several are felt
  drawing: number; // the version of the drawing it was placed on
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
  markers?: Marker[]; // on the body map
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
  sources?: string[]; // texts that answers were read from, as they were typed
  desk?: DeskCheck; // what rooming made of the front desk's pre-intake
}

export interface Registration {
  reason: string;
  side?: "left" | "right";
  by: "patient" | "parent" | "front-desk";
}

// ---- The front desk's pre-intake. Plain answers to five questions, kept apart from the visit.
// Nobody at the front desk decides anything clinical, and nothing here is a clinical answer
// until it is verified with the patient during rooming.

export type YesNo = "yes" | "no" | "unsure";
export type Cause = "fall" | "twist" | "jam" | "impact" | "lift" | "vehicle" | "other" | "none" | "unsure";
export type Began = "today" | "yesterday" | "week" | "longer" | "chronic" | "unsure";
export type SeenAt = "urgent-care" | "emergency" | "clinic";

export interface Complaint {
  id: string;
  part: string; // a row of the front desk's list
  side?: Side | "unsure";
  added?: true; // by the medical assistant, so the registered answers are not about it
}

// Whatever is missing was not asked.
export interface DeskAnswers {
  words?: string; // the reason for the visit as it was written down
  complaints: Complaint[];
  same?: YesNo; // whether one incident caused them all
  // "rooming" names what the medical assistant chose, so that it is known wherever the event goes.
  events: Record<string, { what?: Cause; when?: Began; rooming?: Array<"what" | "when"> }>; // "all", or one for each separate complaint
  seen?: YesNo;
  seenAt?: SeenAt;
  seenWhen?: Began;
  established?: YesNo;
  provider?: string;
  followup?: true;
  surgery?: true;
}

// Finished by the front desk. Nothing changes it after that.
export interface DeskEntry {
  answers: DeskAnswers;
  readBack?: Informant; // who agreed to it at the front desk
  at: string; // when, as an ISO time
}

export type Mark = "verified" | "corrected" | "asked";
export interface DeskCheck {
  state: "checking" | "verified" | "discarded";
  answers: DeskAnswers; // a copy, with what rooming corrected
  marks: Record<string, Mark>; // by line of the summary
  concerns: Record<string, string>; // the concern that each complaint became
  unused?: Unused[];
}
// A verified line that rooming's own answer kept out of the visit. Someone has to look at both.
export interface Unused {
  key: string;
  text: string;
  concernId: string;
  question: string;
  done?: true;
}
