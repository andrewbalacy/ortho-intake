# OrthoIntake | Product Requirements

Version: 1.0, public edition | December 30, 2026 (CT)  
Product owner: Andrew Balacy  
Status: Discovery baseline and proposed requirements; not implementation authorization  
Companion documents: [Clinical workflow](CLINICAL_WORKFLOW.md) · [Development roadmap](DEVELOPMENT_ROADMAP.md)

## 1. Executive summary

OrthoIntake is an original, FHIR-powered orthopedic workflow prototype. It began as a pre-visit chart summary and an exploration of how front desk staff can identify clinic-scope questions before registration. The next product hypothesis is to connect the front desk, medical assistant (MA), and provider around the same encounter, reducing duplicated information capture while preserving clinical context and provenance.

The requirements here come from general experience of orthopedic walk-in care, not from a validated multi-site study or any organization's policy. See the companion workflow document for themes, exceptions, and open questions.

**North star:** Capture information once, reuse it appropriately, and make uncertainty visible.

**Initial scope:** Synthetic-data educational prototype, not a production EHR, autonomous triage system, medical device, certified quality reporting product, or replacement for clinician judgment. Longer-term integration and deployment are research directions, not current capabilities.

## 2. Problem statement

- Registrations can include multiple complaints, issues outside a clinic's scope, or requests for follow-up after evaluation elsewhere. Administrative and clinical staff have distinct responsibilities.
- The same history can be asked, written down and then entered again by different people.
- Dense problem and medication lists make chart review difficult, even when navigation is quick.
- Experienced staff can room routine patients in roughly one to two minutes; newer staff may take longer and omit relevant questions.
- Outside records can be unavailable, incomplete or on imaging discs. The visible chart is not necessarily the full medical history.
- Distributing walk-ins by specialty may require coordination across providers, but existing clinical systems already track rooms, waits and providers. Do not recreate working functionality without evidence of a benefit.

## 3. Users and jobs to be done

| User | Job | Desired outcome |
| --- | --- | --- |
| Front desk | Record presenting concerns, prior evaluation and established-provider context | Clear handoff to authorized clinical staff; fewer avoidable registration corrections |
| Experienced MA | Capture a brief but useful patient history at the pace of conversation | Minimal clicks, rapid entry, no duplicate documentation |
| New MA | Learn a repeatable orthopedic intake sequence | Contextual prompts and fewer unintentionally omitted questions |
| PA/physician | Review the patient's reported history and relevant chart context | Editable, source-attributed handoff that supports, never replaces, evaluation |
| Clinical lead | Configure approved workflow questions and escalation boundaries in a future governed system | Consistent workflow without unauthorized clinical decision-making |
| Researcher/demo reviewer | Understand source data, transformations and limitations | Reproducible synthetic scenarios and auditable results |

## 4. Functional requirements

IDs are durable reference labels, not a mandate to implement everything now. P0 denotes next core workflow, P1 subsequent, P2 exploratory. The roadmap defines gates and dependencies.

| ID | Capability | Priority | Acceptance intent |
| --- | --- | --- | --- |
| PR-01 | Preserve Lifeline Evolution chart workspace | P0 | Existing overview, history, source inspector, search and responsive navigation remain functional and readable |
| PR-02 | Controlled orthopedic fixture cohort | P0 | Separate, explicitly synthetic data mode; validated records and stable encounter identity; no live/simulation mixing |
| PR-03 | Encounter and complaint model | P0 | One encounter supports primary concern, additional concerns, laterality and optional shared injury event; historical diagnosis never becomes today's complaint by inference |
| PR-04 | Configurable rooming engine | P0 | Common HPI fields plus region-specific question configuration; keyboard, quick-select and free text; preserve unanswered/unknown/declined/denied distinctly |
| PR-05 | Interactive anatomy | P1 | Multiple free-position markers and optional region association; anterior/posterior or other clinically reviewed views; symptom labels and text alternative; no diagnostic inference |
| PR-06 | Unified chart review | P1 | Medication, allergy, condition and tobacco information displayed when supported; explicit review/confirmation/discrepancy states with source visibility |
| PR-07 | Digital PVS and provider handoff | P1 | Prefilled supported demographics, structured intake, selected chart context, unresolved items and editable deterministic draft; provider verification required |
| PR-08 | Mobile rooming | P1 | Responsive touch capture of encounter data, fast region selection, draft continuity across navigation; no real patient data or recording in prototype |
| PR-09 | Ambient documentation exploration | P2 | Demonstrate extraction from fictional dialogue only, preserve source and uncertainty, require manual confirmation, compare against deterministic baseline |
| PR-10 | Front desk screening | P2 | Capture structured administrative context; surface missing information and route to authorized staff under approved future policies; no automated rejection or clearance |
| PR-11 | Operational coordination | P2 | Explore virtual task ownership, imaging state, handoff and provider assignments using synthetic encounters; do not imply live orders or capacity |
| PR-12 | Authorized EHR interoperability | Research | Investigate site-specific access, standards, identity, authorization and governance before any actual integration or writeback |

## 5. UX requirements

- Keep the name **OrthoIntake**, without trailing punctuation, and existing portfolio logo. No rebrand or new logo is approved.
- Preserve Lifeline Evolution. Warm near-white light surfaces, deep evergreen/petrol dark theme, mint brand accent, selective category colors, amber uncertainty. Avoid a return to a generic dense administration dashboard or a new redesign.
- Collapsible left navigation, independent patient directory, dismissible contextual inspector. Keep patient identity and allergy state visible; expand usefully across screen widths.
- Clinical information first, technical fields and raw JSON on demand. Use whitespace intentionally, not decorative filler.
- Make rooming a compact encounter workspace, not a mandatory sequential wizard. Offer configurable guidance in the same interface for less experienced staff; keep prompts dismissible and accessible.
- Consider a desktop layout with visit details, body map and live draft, but adapt on smaller screens. This is a proposed organization, not a fixed visual specification.
- Mobile must support actual capture, not merely desktop cards stacked vertically. Because interview questions often begin in the hallway, the eventual experience must address portability without presuming personal phones are approved clinical devices.
- Provide keyboard-accessible shortcuts and a discoverable help list; no shortcut may silently submit, sign, discard or change patient identity.
- Color and symbols supplement text, never replace labels. Validate contrast, focus, zoom, touch targets, screen-reader behavior, panel overflow and long text.
- Use original assets created or licensed appropriately; do not copy proprietary EHR screens, forms, or anatomical artwork.

## 6. Data model and integrity

Keep existing read-only SMART Health IT sandbox adapter and the established Patient, Condition, Encounter and AllergyIntolerance foundation. Verify repository state before extending it; only four of the 20 patients in the pool match an orthopedic term, which is not a coverage estimate for the sandbox.

Separate data classes:
1. External synthetic FHIR records, read-only.
2. Versioned, controlled FHIR fixtures.
3. Encounter-specific simulated patient-reported intake.
4. Explicit human review actions and editable draft output.

Every value needs a source/type and verification state where meaningful, including data retrieved at a different time from today's simulated visit. Preserve patient/encounter identity, dates and precision; support no record, not asked, unsure, declined, not requested, failed, partially retrieved and explicit negative as separate states. Do not turn lack of documentation into a negative or label a returned record as independently confirmed. Keep encounter and condition truncation notices. A word match in a condition name is a heuristic, not a diagnosis or today's complaint.

Future resource mapping (e.g. MedicationRequest, MedicationStatement, Observation, Procedure, DiagnosticReport, ImagingStudy, QuestionnaireResponse) must be evaluated against appropriate FHIR R4 semantics and actual availability. Do not fabricate fields, codes, results or clinical links to complete a UI. Source JSON and inspector must remain traceable. Never write to the public sandbox.

### Handoff contract

A draft can include verified identity context, reported mechanism/onset/location, symptoms, function, treatments, related history, outside evaluation details and selected chart facts. Clearly mark reported vs retrieved vs confirmed. Omit unknowns or explicitly label them; do not turn missing answers into denials. Preserve manual edits without silently overwriting them. No automatic diagnosis, exam findings, recommendations, billing claims, orders, note signatures or chart submission. A provider owns clinical interpretation and final documentation.

### Guardrails for audio and front desk

No recording of actual visits, PHI collection, personal device clinical use, or real patient testing. Before any future clinical pilot, separately evaluate organizational authorization, privacy/consent, audio retention, access, security, appropriate agreements, and review controls. Synthetic scripts and typed or synthetic audio are acceptable research inputs; use fictional data only.

Front desk tools capture information and surface questions for designated clinical staff. A report of prior evaluation, chronic symptoms, postoperative concerns, multiple complaints or an outside body region is not sufficient for automatic rejection. No automated triage, emergency clearance, or disposition. Real eligibility and escalation policies must be supplied, approved, and maintained by authorized stakeholders before use.

## 7. Success criteria and evaluation hypotheses

All goals below are hypotheses, not measured improvements. Use synthetic tasks with representative scenarios and compare against a defined baseline. The 1–2 minute routine workflow is a self-reported reference, not a universal service target.

| Outcome | Initial measure | Proposed evaluation |
| --- | --- | --- |
| Appropriate registrations | Registration corrections and appropriate human escalation | Fictional vignettes with clinician-reviewed expected workflow; do not optimize toward exclusion |
| Less duplicated documentation | Time and repeated fields across intake and handoff | Matched paper-style baseline vs prototype |
| Complete useful histories | Applicable fields addressed and correct uncertainty | Scenario ground truth, not simply fields filled |
| Efficient rooming | Median time, range, clicks and corrections | Compare novice and experienced users separately; aim for no regression; explore under two minutes in routine cases |
| Easier chart access | Time and accuracy locating specified data | Identical synthetic tasks with limited and missing records |
| Onboarding | Time to task competency and omission rate | Structured simulated training tasks; no claim of proven improvement |
| Trustworthiness | Source attribution, hallucination/omission errors, patient/encounter isolation | Automated and manual ground-truth verification |
| Usability | Completion, errors, satisfaction and keyboard/touch accessibility | Predefined tasks on desktop and mobile |

Any research with real clinicians, or any deployment, requires separate institutional approvals as applicable. Preserve reproducible test artifacts.

## 8. Product stop conditions

Do not proceed if patient context crosses identities, a clinical statement lacks a source, incomplete records appear complete, missing allergies appear as negative, a chart is modified without authorization, or synthetic data could be mistaken for actual clinical data. Block release for safety/privacy regressions or material accessibility failures. Do not purchase services, introduce real PHI, activate recording, merge, deploy or implement additional phases without specific owner authorization.

## 9. Open decisions

- Which regional symptom prompts and terminology need expert review for elbow, foot/ankle, neck and other regions?
- How should provider templates be configured without overfitting to one person's workflow?
- How should drafts persist and synchronize in a simulated mobile workflow?
- What is the minimum useful chart review resource expansion?
- What policies and responsibilities govern front desk escalation and specialty routing at a future participating site?
- Which evaluations are feasible with synthetic data alone?

**This document specifies intent. The clinical workflow document is the discovery record; the development roadmap controls sequencing and proposed acceptance gates.**
