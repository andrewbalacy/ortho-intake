# OrthoIntake Architecture

## Overview

OrthoIntake is a Next.js App Router application. The server reads FHIR resources and derives the intake values. The browser receives both, so any value on screen can be traced to its source record without another request.

```
FHIR sandbox (read-only GET)
      ↓
lib/fhir/source.ts         where records come from: the live sandbox, or the simulation
lib/fhir/service.ts        one chart per patient; each request can fail on its own
      ↓
lib/fhir/transforms.ts     deterministic extraction (what the intake says)
lib/fhir/allergies.ts
      ↓
types/chart.ts ChartData   raw resources + extracted values, sent to the page
      ↓
lib/chart/                 pure view logic (what can be selected, traced or plotted)
      ↓
components/                views
```

## Directory structure

```
app/
├── layout.tsx              # Fonts, and the script that sets the mode before first paint
├── globals.css             # Imports the styles below
├── styles/                 # tokens.css, then one file per area
├── simulation/             # The same views over the simulated patients
└── (workspace)/            # Every view; shares the shell and patient list
    ├── layout.tsx          # Patient list, fetched once and kept between pages
    ├── page.tsx            # Chart Overview, at / so existing links keep working
    ├── history/            # Patient History
    ├── fhir-explorer/      # FHIR Explorer
    └── about/
components/
├── layout/                 # Shell, navigation, patient directory and picker, mode
├── chart/                  # Shared by the patient views: patient bar, details panel, field list, source JSON
├── overview/               # Lifeline strip, briefing panel, drawers, and the record rows History shares
├── history/                # Timeline, year panel, filters, and the upright timeline for phones
├── explorer/
└── ui/                     # Primitives with no knowledge of clinical data
lib/
├── fhir/                   # Fetching and extraction
├── chart/                  # View logic: selection, resource definitions, open questions, timeline
├── relevance/              # Orthopedic term matching
├── layout.ts               # Which panels are open, kept in this browser
└── dates.ts                # Formatting that keeps the recorded precision
types/                      # Application types
tests/                      # Unit and rendering tests (Vitest)
e2e/                        # Browser tests and the stand-in FHIR server (Playwright)
```

## Decisions

### The URL is the only record of the selected patient

Next.js treats a change of `?patient=` as the same page, so on its own it keeps the previous record on screen until the next one is ready. `WorkspaceShell` keys the page by patient to prevent that: `loading.tsx` shows at once, and a record or error from one patient cannot stay on screen for another. State that should outlive a change of patient, such as which resource type the Explorer shows, lives in `ShellContext`. The selected finding does not: it belongs to one record, so details close when the patient changes.

### A failed request is null, never an empty list

`Chart.records.Condition` is `null` when the request failed and `[]` when the chart has none. The type makes every view handle both. An empty result is worded as missing information, not as a negative finding.

### Extraction and presentation are separate

`lib/fhir` decides what the intake says. `lib/chart` decides how records are listed, traced and plotted, and imports its rules (names, active status, encounter order) from `lib/fhir`, so the two cannot disagree. A change of clinical logic is a change in `lib/fhir`.

Chart Overview, Patient History and the orthopedic match leave out one kind of condition: those recorded as refuted or entered in error, as the allergy rules already do. `isWithdrawn` decides this. The views say how many were left out, and the FHIR Explorer keeps them.

### The timeline plots documented dates only

A line joins two marks only when both ends are recorded. A condition without an end gets a short dotted stub, not a bar to the present. Dates are read from the recorded text, so a year stays a year and no date shifts between time zones. A birth date without a month or day gives an age such as "73 or 74", unless both possible birthdays have passed or neither has (`calculateAge` in `lib/fhir/age.ts`).

### Three layers of information

Chart Overview is arranged by what staff need, not by resource type.

1. **Always visible:** identity, allergy status, orthopedic findings, last retrieved visit, what to confirm.
2. **One press away:** other active conditions, historical conditions, earlier encounters. A closed drawer still shows its count.
3. **On demand:** request results, field sources, source JSON.

A failed request or an incomplete list is stated beside the finding it affects, in layer 1, as well as in the data status. For conditions, encounters and allergies the notice separates a list the server says is incomplete (a next page, or a total above what arrived) from one that only may be (a full page without a total, a contradictory total, or a server message among the records). `lib/fhir/completeness.ts` decides this for all three. "No known allergies" is shown only when the allergy list has no such gap. `lib/chart/briefing.ts` does the grouping and leaves no record out.

A condition without a recorded clinical status is its own group in every view, never active and never past. `statusGroup` in `lib/fhir/transforms.ts` is the only place that decides this. It counts recurrence and relapse as active, as FHIR R4 defines them. Wherever a view shows a condition's status, it is the recorded one.

### Layout choices are kept, patient data is not

`lib/layout.ts` keeps which panels are open and the width of the details in `localStorage`. A script applies them before the first paint. Nothing about a patient, a search or a record is stored there. A simulated visit under way is the one exception to keeping nothing, and it lasts only as long as its browser tab (see Today's Visit).

### One set of design tokens, two modes

`app/styles/tokens.css` is the only place colours are defined, and Tailwind utilities read the same names. Status is always shown by shape and words as well as colour. Amber means missing or unknown, red means a failed request, and orthopedic terms have their own green because a word match says nothing about urgency. Colours for kinds of record and colours for statuses are separate sets.

### Layout is decided by CSS

Three frames (phone, tablet from 760px, desktop from 1180px) come from media queries, so the server can render without knowing the screen. Inside a frame, content follows the room it has through container queries, so an open side panel rearranges it the way a smaller window would. The workspace fills the room beside the navigation and panels, up to 2,880 pixels. From 1,400 pixels of room, lists use more columns and the timeline is drawn larger, so lines of text do not stretch. JavaScript only decides behaviour: whether details open beside the record or over it. Patient History sends both of its timelines, and styles show the right one until the page is live.

## Adding a module

Medications, observations, imaging or procedures would each need:

1. A request in `fetchChart` and an optional entry in `ChartData`.
2. An entry in `lib/chart/resources.ts`: how the type is used, named, summarised and which fields are read from which paths. The details panel and the FHIR Explorer pick it up from there.
3. A place in one of the three layers of `components/overview/`.
4. A check in `lib/chart/checks.ts`, if the module can leave something for staff to ask.

Each specialty's terms are a `SpecialtyConfig` in `lib/relevance/`. SMART on FHIR would replace the base URL and add a token in `lib/fhir/client.ts`, the only place requests are made.

## Simulated patients

`data/simulation/v1/` holds invented patients, used to test the interface against records with known answers.

- `charts/`: one FHIR R4 Bundle per patient, which is what a clinic would already have on file.
- `visits/`: what the patient says on the day. This is not FHIR and is the answer key for testing the intake, so only tests read it. The front desk's own words are copied to `registrations.json`, which Today's Visit shows. Each answer is answered, denied, unsure, declined or not asked, and a denial states what it covers.
- `manifest.json`: why each case exists, what the application should show for it, which details the product owner set, and which are proposed.

`lib/simulation/source.ts` answers the loader's requests from these files. It never uses the network, and it refuses any search it does not support instead of returning nothing. All dates are fixed around a simulated visit on December 30, 2026.

The simulation has its own address, `/simulation`, with the same views as the live sandbox, and Today's Visit besides. The address alone decides the source (`components/layout/useSource.ts`), so labels, links and records cannot disagree. IDs that start with `sim-` exist only there. The sandbox refuses them before sending a request, and the simulation refuses every other ID.

Two validators check the charts against FHIR R4: Medplum's in the test suite, and the official HL7 validator in `.github/workflows/checks.yml`. That shows the records are well formed. It does not show that a case is clinically realistic.

The automated accessibility rules (`e2e/accessibility.spec.ts`) run on both sources, in light and dark mode, at desktop and phone widths. They find some barriers, not all of them, and do not replace a check with a screen reader or on a real phone.

## Today's Visit

`/simulation/visit` collects what a simulated patient reports during rooming. It exists for simulated patients only, and it starts empty.

- `lib/intake/regions.ts` and `questions.ts` hold every body region, question, option and suggested wording as data. The screens, the typed shorthand and the preview read that data and name no region themselves, so adding a region means adding one entry.
- `lib/intake/visit.ts` holds every change to a visit as a function that returns a new one. Quick Capture, Guided Capture and shorthand all use these, so a visit does not depend on how it was entered.
- `lib/intake/capture/` reads whole sentences (experimental, Assignment 006A). `read.ts` turns text into proposals with word lists and rules, in the browser, without a model or a service. Each proposal points at the words it came from. `confirm.ts` decides what is ready and what has to be checked, and `apply.ts` records what was confirmed through `visit.ts`. Words it finds unclear, conflicts and answers that would replace a recorded one are asked and not chosen beforehand. It does not find every unclear word. Words without a question are kept as notes, and the whole text is kept with the visit. Sentences never place a marker on the body map. The reader misreads wording it has not met: see the measured results in `evaluation/capture/README.md` before relying on it for anything.
- `lib/intake/shorthand.ts` reads typed clinic shorthand from a word list. A phrase is recorded only when every word in it is understood and it can mean one thing. Anything else is kept as a note, word for word.
- `lib/intake/preview.ts` turns answers into fixed sentences. It adds nothing, and each line leads back to its answer.
- `lib/intake/hpi.ts` writes the same answers as a history of the present illness: one paragraph for each event, the primary concern first, in the terms of a chart. Each option carries its own term (`hpi`), such as "medial aspect" for the inner side of the knee, and the pattern keeps denials with the body side they were about. A test with generated visits checks that every answer in effect is in the text and that nothing else is.
- `lib/intake/discrepancy.ts` compares what the patient denies about a place with the conditions the chart names for it.

Staff can reword the HPI. The wording is stored beside the answers with the generated sentences it was based on, so a later change to an answer is listed next to it. Neither text replaces the other without a press. What was not asked is listed beside the HPI and in the copied text, so that a gap is not read as a no.

A discrepancy needs a recorded denial and a condition whose name mentions the same place and no other side. A chart that does not mention a problem is only incomplete, so a problem the patient reports is never one. It stays "possible" until someone records what the patient said when asked again: "confirmed contradiction" if the denial stands, "not resolved" if they are unsure. Neither the answer nor the chart changes. This is a word match on free text. It can miss a condition that is named differently, and finding nothing does not show that the two agree.

Reset clears one concern or the whole visit, after a dialog that says what goes. What another concern shares with the one being cleared moves to that other concern first. Undo brings back either, with text that was typed and not recorded yet, until the page is reloaded.

On phones the visit opens in Rooming Mode. The app's navigation, patient bar and data strip are replaced by one line with the patient, the simulation label and allergies, and the concerns move next to the steps at the bottom. The chart opens over the visit. Rooming Mode can be left, and the choice is kept in the browser.

A question without an answer is "not asked", and the preview says so. "Denies" appears only when someone recorded a no, with what it covers. An injury date and the start of symptoms are separate questions. Two concerns share an event or a treatment history only after someone says that they do. The answers are then stored once and linked, until someone chooses to answer separately. If the region or side of a concern is corrected, answers about the first place, such as surgery there, are set aside and the question is open again.

The visit is kept in the browser tab's session storage, one entry for each patient, and is gone when the tab closes. Nothing is sent to a server.

### The body map

"Point on body", beside the pain location, opens a small map in place, under the location buttons: drawings of the knee, the shoulder and arm, the low back and legs, or the hand and wrist. "Larger" shows the same map on the whole screen. It is optional, and nothing else depends on it.

- `lib/intake/body/drawings.ts` holds the drawings as data: outlines, landmarks, named places, and where each drawing came from. They are original, drawn in code, and no clinician has reviewed them. A test fails if a drawing lacks its source or if a named place is not on the body.
- `lib/intake/body/labels.ts` places the words beside the markers, so that none covers another label or a marker.
- `lib/intake/body/geometry.ts` turns a tap into a position and a position into the places it could be.
- `lib/intake/body/markers.ts` holds the changes to markers and the words for them. Markers are part of their concern, so undo, resets and set-aside answers work as for any other answer.

Each drawing is made once and mirrored for the other side. A position is stored as a part of the width and height before mirroring, with the side beside it, and places are named after the body ("inner side"). A mirrored drawing therefore cannot turn the inner side into the outer one. Drawings that show both legs or both sides of the back have the side in the name of each place, and are never mirrored.

A marker means that the patient pointed there and said what they feel. It says nothing until a symptom is chosen, and it says "pain" only if pain was chosen. A place gets a name only from a press made while that name is on the screen. A proposed name stands there with a question mark and the words "Choosing a symptom confirms this place", and a confirmed one with a check mark. If the name was scrolled out of sight, or if two places are possible, nothing is confirmed and the app asks. Without a name the HPI says "an unconfirmed location on the front of the left knee (marked on the body map)". A marker that is moved out of its place loses the name. The names are parts of the surface. They are never structures, findings or diagnoses, and no denial is ever written from the map.

A marker also answers the matching question, so that nothing is asked twice: pain at the body part answers the pain location, and numbness on a named place of the limb answers the question about that limb. If the buttons say no and the map says yes, both stay as they are, and the preview and the copied text ask staff to clarify.

If several symptoms are felt at a place and something travels, staff choose which of them does. Until then the HPI says that it was not recorded, because symptoms at one place do not always share a path.

The HPI joins places with the same symptoms ("pain and swelling involving the lateral and anterior aspects of the left knee") and does not repeat with the buttons what the map says. Location, spread and travel keep words of their own. A leg that was asked about for the knee and for the low back is written about once, in the wider of the two answers. If one of them says no and the other yes, or the map says yes, the denial is written as "Answers conflict and need to be clarified".

Correcting the side of a concern moves its markers to the same place on the other side, like a location chosen with a button. Markers for a body part or a side that no longer applies are set aside and listed as such.

What has been tested and what has not:

- One person used the first version on their own iPhone. That was preliminary feedback on usability, not a validation of devices. It led to the small map, the shorter wording and the clearer labels.
- Still to do before anyone relies on it: a clinician has to review every drawing, the edges between places, the names and their chart terms, for each side and view.
- Still to do for accessibility: VoiceOver on an iPhone and a Mac, TalkBack on Android and NVDA on Windows, for the drawing and the list; enlarged text and browser zoom to 200 percent; switch and voice control; and the choice of colors and shapes with people who see colors differently. Automated rules pass, which covers only part of this.

## Front desk pre-intake

`/simulation/front-desk` asks five plain questions before rooming: where it hurts, what happened, when, whether it was evaluated elsewhere, and whether the patient is established with a provider here. Any of them can be unsure or skipped. The page asks nothing clinical, and shows the patient's name and date of birth and none of the chart. The patient list around it is the one every page shares, so what it holds (sex, record number, and whether an orthopedic term is on file) still reaches the browser, though the term is not shown there.

- `lib/intake/desk.ts` holds the questions, the changes and the summary lines that both roles read.
- `lib/intake/deskStore.ts` keeps one record for each patient in the browser tab, apart from the visit. Completing a pre-intake freezes it. It can be reopened until rooming verifies, corrects or discards it, and never after that.
- `lib/intake/handoff.ts` is the only way from there into a visit. The visit holds a copy (`visit.desk`) that rooming corrects, with a mark on each line: verified, corrected or asked in rooming. A line about an event is verified only if the front desk recorded exactly that for every complaint it is about, or rooming left it alone. An event that rooming gives to one of two problems, after the front desk recorded one for both, counts as asked in rooming. Because the copy is part of the visit, undo and reset cover it. The entry itself is not reachable from there.

The summary names the body part and never adds "pain", because nobody is asked whether it is pain. The patient's own words are quoted as they were written.

Nothing the front desk wrote is an answer, in the preview or in the HPI until someone presses "Verify and begin rooming". That press fills the existing questions:

| Front desk | Visit |
| --- | --- |
| Places and sides | Concerns. An unsure side stays a question |
| What happened | Mechanism. "No known injury" is written as that, never as "denies injury" |
| When | Injury date if there was an injury, otherwise symptom onset. "Within the past week" stays that rough |
| Already evaluated | Outside evaluation and its date. Left open if there are separate problems and it is not clear which was meant |
| Same incident | Shared event, and shared care if the evaluation question was answered |
| After a surgery | Mechanism "After surgery", unless an injury was given |
| Established provider, follow-up | Shown in the summary only. No question holds them, and the HPI does not mention them |

An answer that rooming already has is not replaced, and nothing that depended on the registered one, such as its date, is attached to it. The registered line is listed as not carried over, for someone to look at. An event or a surgery is not assigned to one of several complaints unless it was said to concern them all, and answers without a place wait until one is added. What was unsure or not asked stays open and is listed beside the folded summary. Rooming can begin without a pre-intake, before it is finished, or without verifying it.

Notes from "Get clinical staff", complaints after surgery, places outside the usual list, and body parts that the written reason mentions but nobody recorded are listed for qualified staff. The list repeats what was written and suggests no urgency. Neither a discard nor a reset clears it.

The Front Desk / Medical Assistant switch is for demonstration. [Roles](roles.md) lists what real ones would need.
