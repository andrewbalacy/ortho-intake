# OrthoIntake

An orthopedic intake workflow prototype, from the front desk to rooming, with FHIR R4 chart review. Rather than recreating an EHR, OrthoIntake focuses on one specific problem: the repeated questions and scattered chart information staff work through before a patient is seen. Clinical time savings and patient outcomes have not been evaluated.

Built as the health IT counterpart to [Slate](https://github.com/andrewbalacy/slate) — where Slate demonstrates general product engineering, OrthoIntake demonstrates healthcare interoperability and clinical workflow design specifically, informed by my hands-on work as a medical assistant at an orthopedic walk-in clinic.

**Live demo:** [intake simulation](https://ortho-intake.vercel.app/simulation) with 24 invented patients, or [chart review](https://ortho-intake.vercel.app) on a public FHIR sandbox

## Why this exists

Most "healthcare" portfolio projects are CRUD apps with a stethoscope icon. OrthoIntake works against a real FHIR R4 API using the actual resource types and data shapes a health IT analyst role requires day one: `Patient`, `Condition`, `AllergyIntolerance`, `Encounter`.

The intake flow is modeled on a real walk-in front desk — a waiting-room list, a chart pulled per patient, and a pre-intake briefing that surfaces what matters before a clinician opens the full chart. That's a judgment call currently made by a person scanning a screen; this is what it looks like automated without replacing that judgment.

## What it does

### Intake, for simulated patients only

- **Front desk pre-intake** (`/simulation/front-desk`): five plain-language questions. Any of them can be unsure or skipped
- **Verification and rooming** (`/simulation/visit`): registration answers arrive unverified, and count only after a medical assistant confirms or corrects them
- **Structured intake:** one or more complaints, entered by tapping, from the keyboard or as typed shorthand. Shorthand is matched against a fixed word list, and what it cannot read with certainty is kept as a note
- **Body map:** optional drawings of the knee, shoulder, low back, and hand and wrist, with a list of the same places. No clinician has reviewed them
- **Chart check:** a denied problem, injury or surgery that does not fit the chart is pointed out for staff to ask again
- **HPI preview:** written from the recorded answers by fixed rules, not by an AI model, and open to editing. Questions nobody asked are listed as not asked

### Chart review, for the sandbox and the simulation

- **Chart Overview** — the span of the retrieved record on one line, then orthopedic findings, the last retrieved visit and what is left to confirm with the patient. Other conditions, earlier encounters and what each request returned open on demand, with their counts always in view
- **Patient History** — the retrieved encounters and conditions on an interactive timeline, with filters, which turns upright on phones. It plots documented dates only: no inferred activity between them, no invented end dates, and no claim to cover a whole life
- **FHIR Explorer** — each raw resource next to the values OrthoIntake extracts from it. Choosing a value marks the line of source JSON it came from
- **Details for any finding** — supporting information, source fields, retrieval status and limits, beside the record on a desktop and over it on a tablet or phone
- **Orthopedic relevance** — marks patients and conditions whose names contain an orthopedic term. A weighted word match, not a clinical judgement

Patient identity and allergy status stay on screen in every patient view. The navigation collapses, the patient directory and the details panel open and close on their own, and there is a light and a dark mode. Those layout choices are kept in the browser; patient data never is.

The disclaimer is the same throughout: this organizes chart information, it does not make clinical decisions. ("Chart context only, not clinical guidance," "Verify at intake.")

## A real bug, fixed

Two view paths, the intake summary (`_count=10`) and the FHIR Explorer (`_count=50`), once independently queried the `Encounter` endpoint against a server that returns entries in arbitrary order. Each path was sorting a different pool of results, so "most recent encounter" could disagree between the two views for the same patient.

Fixed by extracting shared `getEncounterDate` and `hasPeriod` functions as a single source of truth, and standardizing both paths on one fetch count (`ENCOUNTER_FETCH_COUNT = 50`). A small bug, but the kind that matters in a clinical context — inconsistent chart data erodes trust in the tool fast.

## Missing data is not a negative finding

An empty allergy result, a failed request and a documented "no known allergies" are three different facts, so the app shows them differently:

| Chart state | What the app shows |
| --- | --- |
| "No known allergies" recorded in the chart | No known allergies, documented in chart |
| No allergy records | Allergy status unknown, ask the patient |
| Only resolved, inactive, refuted or mistaken allergy records | Allergy status unknown, with the number of such records |
| Allergies recorded | The list, marked if it may be incomplete |
| Allergies and "no known allergies" both recorded | The list, with a note that the records conflict |
| Request failed | Unavailable, allergy status unknown |
| The list is, or may be, incomplete and no allergy is recorded | Allergy status unknown, even if a record says "no known allergies" |

The allergy rules live in `lib/fhir/allergies.ts`. Conditions and encounters follow the same principle: a failed request shows as unavailable, never as an empty chart.

## Data source

Reads from the [SMART Health IT public R4 sandbox](https://r4.smarthealthit.org), a free, no-auth, read-only FHIR server maintained by the SMART Health IT project. All patient data is synthetic, generated by [Synthea](https://synthetichealth.github.io/synthea/) — no real PHI touches this project at any point.

There is also a separate simulation at `/simulation`: 24 invented patients who might visit an orthopedic walk-in clinic, stored with the code as FHIR R4 records. Each case exists to test something, such as an empty chart, records that conflict or a birth date with only a year. The two sources never mix, and neither stands in for the other. The cases and what the app should show for each are listed in `data/simulation/v1/manifest.json`. No clinician has reviewed them.

Today's Visit, at `/simulation/visit`, is a prototype for documenting a simulated patient's orthopedic concerns in the order staff room a patient. Answers can be tapped, chosen from the keyboard or typed as shorthand, and an HPI preview, written from the recorded answers alone, follows along and can be reworded. A denial that does not fit the chart is pointed out for staff to ask again, and never resolved by the app. For the knee, shoulder, low back, hand and wrist, staff can also point on a drawing of the body, or in a list of the same places. The app records what the patient shows and says there, never what it might mean. Answers stay in the browser tab. It makes no diagnosis and gives no recommendation. A front desk page, at `/simulation/front-desk`, takes five plain-language answers first. They reach the visit as unverified, and count only once rooming has verified them. Rooming never has to wait for them.

Every view shares one chart loader, `fetchChart` in `lib/fhir/service.ts`. All fetching happens in server components through unauthenticated, read-only `GET` requests.

## Stack

Next.js 16, TypeScript, Tailwind CSS, Lucide icons. Deployed on Vercel. Built with Claude Code.

## Local setup

```bash
git clone https://github.com/andrewbalacy/ortho-intake.git
cd ortho-intake
npm install
npm run dev
```

Run `npm test` for the regression tests, which use synthetic records only. They include every simulated chart, and failed, empty, incomplete and malformed answers from both sources.

`npm run test:e2e` checks patient switching, loading, failures, details, search, the timeline, the simulation, whole visits and automated accessibility rules in a real browser, against a production build and a stand-in FHIR server. It needs `npx playwright install chromium` once. `LIVE_URL=<site> npm run test:live` runs the simulation's journeys against a deployed site and checks that the sandbox and the simulation share nothing. The "Live site" workflow does the same from GitHub, started by hand.

Optional environment variables: `FHIR_BASE_URL`, `FHIR_PATIENT_ID` (the patient shown first) and `FHIR_TIMEOUT_MS` (default 10000).

No API keys or environment variables are required — the app talks directly to the public SMART Health IT sandbox.

## Status

| Feature | Status |
| --- | --- |
| Front desk pre-intake, rooming and HPI preview | Released December 31, 2026, for simulated patients |
| Body map | Released January 1, 2027, for simulated patients. Clinician review and testing with assistive technology are outstanding |
| Natural-language capture, which reads full sentences | Experimental and not released. It did not reach its accuracy goal on unseen texts and is on hold ([draft](https://github.com/andrewbalacy/ortho-intake/pull/31)) |
| Voice documentation | Proposal only. Nothing is built |

OrthoIntake does not read medication records or reconcile medications. It points out allergy records that conflict, and leaves staff to verify them.

The [product requirements](docs/product/PRODUCT_REQUIREMENTS.md), [clinical workflow](docs/product/CLINICAL_WORKFLOW.md) and [development roadmap](docs/product/DEVELOPMENT_ROADMAP.md) describe where the prototype is heading. OrthoIntake will not triage, judge acuity or decide who is seen.

## Disclaimer

This is an educational prototype built against public synthetic data. It is not a clinical tool, is not intended for use with real patient data, and does not make or suggest clinical decisions.
