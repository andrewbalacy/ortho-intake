# OrthoIntake | Development Roadmap

Version: 1.0, public edition | December 30, 2026 (CT)  
Owner: Andrew Balacy  
Status: Proposed gated implementation plan  
Related: [Product requirements](PRODUCT_REQUIREMENTS.md) · [Clinical workflow](CLINICAL_WORKFLOW.md)

## 1. Agent operating instructions

Read all three companion documents and the existing repository instructions, assignments and decision log before acting. These documents elaborate an earlier roadmap. Preserve its approved decisions and existing engineering safeguards. Where numbering, scope, or historical approval conflicts, reconcile with actual repository state and ask the owner before proceeding. Do not silently override earlier approvals. This roadmap is a proposal, not authorization to code, merge, deploy or spend.

Use small reviewable PRs, independent review where available, testable acceptance criteria, and an explicit owner approval before each new assignment and before merge/deploy (unless a specific previously issued instruction authorizes a particular release). Do not mix design changes with unrelated data corrections. Stop on a material conflict, regression, uncertainty in clinical meaning or permission boundary.

## 2. Release baseline

Repository: https://github.com/andrewbalacy/ortho-intake

The Lifeline Evolution release (PRs 4 to 12, commit `2108763`) is the baseline. Testing on a real phone and with a screen reader is outstanding.

Release gates:
- Review dependency order, diff scope, data integrity and regression coverage.
- Verify reported tests and builds, including correction 10 complete/limited/uncertain/failed states.
- Check navigation, collapsible panels, history, dark/light, source inspector, keyboard, desktop and narrow layout.
- Check identity and provenance, unknown allergies, record limits, partial errors and synthetic labeling.
- Record real-device and assistive-technology verification status honestly; never imply automated scans prove complete accessibility.
- If an existing approved release is completed, smoke-test the actual deployed revision; record commit and remaining limitations.

Freeze approved visual direction after release. No wholesale UI redesign or logo change. Iterate only where needed for workflow functionality, accessibility and defects.

## 3. Proposed assignment map

Maintain earlier proposed numbering where feasible; reconcile with repository history before use. PR numbers are independent of assignment IDs.

| Assignment | Scope | Dependencies | Gate |
| --- | --- | --- | --- |
| 001–002 | Existing FHIR and Lifeline Evolution foundation | Existing work | Verify approved release |
| 003 | Controlled orthopedic simulation cohort | Stable data adapter | Fixture proposal, validation and review |
| 004 | Universal intake / encounter engine | 003 | Knee reference flow, identity isolation, fast capture |
| 005 | Interactive anatomy and symptom mapping | 004 | Original accessible map, multi-marker, text alternative |
| 006 | Unified chart review | 003–004 | Source-aware sections and neutral uncertainty |
| 007 | Digital PVS and provider handoff | 004–006 | Deterministic drafts, independent review, no writeback |
| 007M (proposed subphase) | Mobile rooming | 004–007 | Fast touch capture and context-safe drafts |
| 007A (research subphase) | Synthetic ambient documentation | 007, 007M | Separately authorized extraction evaluation |
| 008 | Front desk screening and handoff | 003–004, preferably 007 | Fictional routing/escalation only; authorized policies for actual use |
| Future | Operational coordination and authorized EHR interoperability | Validated core, separate approvals | Discovery and governance first |

The roadmap keeps the original phase order while adding a mobile and ambient research track based on the second interview. No two phases need to be combined simply because they share infrastructure.

## 4. Assignment 003 | Controlled orthopedic simulation cohort

Recommended next engineering assignment, after the baseline release is verified and the owner approves scope. Prepare a plan before code.

### Goals

- Expand beyond the current 20-patient external sandbox pool, in which only four match an orthopedic term.
- Build deliberate reproducible orthopedic scenarios from scratch, not fabricated additions to external patients.
- Reuse FHIR normalization and presentation where practical.
- Keep an accurate distinction between source chart facts and today's simulated complaint.

### Implementation constraints

- Start with local version-controlled synthetic FHIR R4 fixtures and deterministic scenario metadata, not a new paid server. Propose schema, resource boundaries, terminology and validator before implementation.
- Data modes: existing live external synthetic sandbox; controlled local orthopedic simulation. Explicit mode labeling at all patient/workspace entry points. Separate IDs/namespaces, resource references, cache keys and selected patient/encounter state. No mixing records or mutation of the public sandbox.
- Use original fictional identities and histories; no EHR export, actual chart, disguised patient record, workplace screenshots or identifiable case details.
- Include native Patient, Condition, Encounter, AllergyIntolerance resources as appropriate; assess other resource candidates rather than misusing existing fields.
- Keep future encounter answers separate from pre-existing historical Condition records. No requirement that every current complaint have a historical diagnosis.
- Do not expand actual external retrieval, writeback, data collection, hosting spend or clinical claims in this assignment.

### 24-case allocation

Approved on December 30, 2026. It leans toward knee, shoulder, low back and wrist, which are treated as frequent.

| Primary region/scenario | Count |
| --- | ---: |
| Knee | 5 |
| Shoulder | 4 |
| Hand/wrist | 4 |
| Foot/ankle | 2 |
| Hip | 2 |
| Spine/neck | 4 |
| Elbow | 1 |
| Clinic-scope questions requiring human review | 2 |
| Total | 24 |

Distribute across acute injury, atraumatic onset, chronic symptoms, prior evaluation, follow-up/post-op concerns, one shared fall with many regions, unrelated multiple concerns, missing outside imaging, dense charts, incomplete data, and uncertain/explicitly documented allergies. Include invented pediatric and older adult cases, written from scratch and never from an actual patient; no diagnostic or routing recommendations. Deliberately test patients with no orthopedic condition, as current complaint may differ from history. Avoid unrealistic continuity, forged clinical specificity or arbitrary resource code choices.

### Acceptance tests

- Structural FHIR validation and reference integrity using documented tools/profiles and limitations.
- Deterministic fixture loading; stable identity and reproducible expected results.
- Patient/encounter/source isolation across switches, refreshes, navigation and caches.
- Existing sandbox regression and data provenance inspector fidelity; no regressions to history, overview or retrieval-limit notices.
- Separate fixture scenarios and transport/error fixtures for empty, failed, partial, capped and uncertain responses; validate expected notices and absence distinctions.
- Accessible data selector, clear source labeling and synthetic-only warning.
- Manifest with scenario ID, purpose, resource inventory, provenance, limitations and expected behaviors. No undocumented clinical assumptions.

Deliver a proposed file architecture, mapping decisions, exact case matrix, scope/exclusions, validator plan, tests and estimated work before asking for approval to implement. Do not start assignment 004 during 003.

## 5. Assignment 004 | Configuration-driven intake engine

Start with a knee scenario as a reference, not a knee-only architecture.

- Define encounter, complaint, shared event, response and provenance models. Distinguish original retrieved fields, user-reported answers, explicit negatives, unknowns, not asked, declined and independent confirmation.
- Create shared form components and region configuration for onset, mechanism, location/laterality, symptoms/function, treatments and prior related history. Keep regional prompt library data-driven. Use the knee prompts in the workflow document for initial mockup; other region content requires approved configurations.
- Support unrelated multi-complaint and common event capture without suppressing reported concerns.
- Use direct keyboard navigation, shortcuts, quick selection and free text. Keep guidance lightweight and configurable for newer MAs. Avoid hard blocking noncritical blank answers.
- Preserve drafts by patient/encounter and protect against accidental loss or cross-patient leakage. Define review state and event lifecycle. No public server writes.
- Acceptance: complete, partial, declined, unknown, multi-region and shared-event fixtures; editable intake returns consistent data; navigation and reload behavior tested; no accidental diagnosis or disposition. Use simulated timed tasks to establish baseline and assess the 1–2 minute routine reference without pressuring clinical speed.

## 6. Assignment 005 | Anatomical mapping

Create original, appropriately licensed or commissioned anatomical assets and document their provenance. Begin with a reviewed knee visual; evaluate additional views and regions incrementally.

- Architectural support for coordinate markers, area selection, symptom type and optional user-confirmed anatomical label.
- Multiple points, reported distribution, laterality, edit/delete, zoom as needed and text alternative.
- Distinct labeled markers for pain, swelling, bruising, numbness and tingling; no color-only or severity meaning.
- Map selection and structured form remain synchronized; never replace typed location without user confirmation.
- Acceptance: marker round-trip and edit fidelity, multiple/overlapping symptoms, left/right orientation, viewport resize, touch and keyboard alternative, source-linked output. No automatic diagnosis or implied clinical validation.

## 7. Assignment 006 | Unified chart review

First establish which synthetic and external resources can legitimately support medications, tobacco status, problems and allergies. Evaluate new resource adapters with separate scope and source provenance.

- Compact searchable review UI with groupings, timestamps, chart source access and per-section acknowledgment.
- Preserve known/allergy unknown states, medication-prescribed vs reported taking status, uncertainty and conflicts. Review does not establish clinical confirmation or quality measure completion.
- Capture simulated patient-reported discrepancies without deleting or altering FHIR source. Use not requested/unavailable/failed states where appropriate.
- Acceptance: extensive lists, incomplete data, absent medication status, stopped/unsure, conflicting chart/report, independent review states and rendering parity. No fabricated fields, inferred use or MIPS claims.

## 8. Assignment 007 | Digital PVS and provider handoff

- Replace simulated paper handoff with a digital intake summary, not a copy of any existing form.
- Prefill only supported identity/context; preserve chosen primary/additional concerns, region map, symptoms, reported history and outside evaluation context.
- Generate deterministic draft using traceable fields and clear uncertainty. Add configurable presentation preferences after baseline usability, not unconstrained AI-generated assessments.
- Enable explicit review and edits; preserve manual changes, clearly indicate regeneration behavior and unresolved issues. Use selected historical facts only when appropriate and labeled.
- Acceptance: field-to-draft traceability, exact laterality/identity, patient report vs chart fact separation, no fabricated negatives or findings, partial data and manual edit preservation. Demonstrate handoff without real chart changes, automatic signing, orders or billing.

### 007M | Mobile rooming

Design with portable conversation capture as the use case. Reuse shared intake state and design system, not a second independent product. Test real phone/touch accessibility with fictional data when available. Establish context-safe draft handling, resume behavior and clear patient identification. Consider simulated transfer between mobile and desktop only with an approved architecture; never promise cross-device synchronization that is not implemented. No actual patient data, external recording or clinical personal-device deployment.

Acceptance: complete synthetic routine flow on a mobile viewport and real phone if available; interruptions, switching patient, accidental actions, draft retention and clear identity; compare timing with desktop. Manual entry remains fully usable.

### 007A | Ambient documentation research

Separate proposal and approval; not required for core release. Start with written fictional dialogues; optional generated/synthetic audio only if separately approved and within cost limits. Evaluate whether extraction can assist rather than replace deterministic capture.

- Define source spans, speaker attribution, explicit reported/denied/unknown handling and manual correction. Require manual approval before adding extracted values to draft.
- Include ambiguity, interruptions, incorrect laterality, uncertain medication, extra complaints and missing answers in a held-out synthetic test set.
- Measure exact-field accuracy, unsupported statements, omissions, attribution errors, correction effort and privacy boundaries against expected fixture values.
- Fail closed on uncertain extraction; do not infer diagnoses or examinations. No real recordings, live patient capture, clinical model deployment or third-party PHI transmission. No external paid service without separate authorization.

## 9. Assignment 008 | Front desk screening

Prototype administrative capture and clinician-review handoff with fictional encounters only. Record primary and additional concerns, new/ongoing status, shared injury if reported, prior evaluation, established-provider status and unanswered fields. Never equate out-of-scope with deny/discharge, infer urgency or automatically reroute. Scope rules, responsibility, escalation and real-world policy configuration require authorized clinical review and site-specific versioned policies before any use; until then no real decision logic.

Acceptance: fictional registration context and data preservation, explicit human review, non-disqualifying handling of prior evaluation/postop/multiple complaints, no automated disposition, visible policy unavailability. Evaluation should test appropriate escalation, not simply reduce registrations.

## 10. Deferred research

- Do not recreate the tracking that existing clinical systems provide. Test whether a synthetic task board for provider/MA ownership, statuses and imaging handoffs solves an actual coordination gap.
- No actual imaging orders, protocol selection, image upload, scheduling or writeback to a clinical system.
- Assess future interoperability (SMART on FHIR, resource/profile semantics, identity, API permissions, access scopes, audit, consent, source fidelity and integration agreements) against official documentation and approved site scope before any implementation.
- Broader clinical use, PHI, ambient recording, real clinician study and quality reporting all need separate approvals and appropriate privacy/security evaluation.
- Keep branding and infrastructure stable; no paid service, new domain, rebrand or spending without owner approval.

## 11. Engineering quality and release checklist

Every assignment proposal must state goals, exclusions, dependency/branch plan, data flow, failure modes, threat/privacy boundaries, accessibility, acceptance criteria, rollback and estimate. Implementation evidence must include:

- Unit tests of deterministic transformations and schema validation.
- Integration tests for data modes, error states, context isolation and source fidelity.
- Browser tests covering real flows, keyboard, viewport, panel combinations and light/dark.
- Accessibility scans plus manual checks; record untested assistive technology and actual device coverage.
- Production build and any dependency/security checks available in the repository.
- Fixture manifest, expected outputs, limitations, relevant screenshots using fictional records only, commit and PR links.
- Independent review of data integrity and design regression where possible; unresolved findings with explicit owner decision.
- Explicit merge/deploy authorization; smoke-test and rollback plan if authorized release occurs.

No metric or test counts may be asserted without execution evidence. Do not treat screenshots as proof of correctness.

## 12. Research and outcomes track

Maintain a discovery decision log, reproducible synthetic scenarios, usability task definitions, baseline and variant timings, field-level correctness/omissions, task completion, interaction counts and perceived workload. Separate novice from experienced participants and ordinary from complex scenarios. No real participant or patient research without applicable approvals. No claim of clinical effectiveness or compliance.

## 13. Current status

Assignment 003 was approved on December 30, 2026. All 24 simulated patients are written, and their charts pass the official HL7 FHIR R4 validator without errors. It was released on December 31, 2026, at `/simulation`. No clinician has reviewed the cases.

Assignment 004 was approved to build on a separate branch the same day. Releasing it, or starting any later assignment, is not authorized.

Brick by brick.
