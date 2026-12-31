# OrthoIntake | Clinical Workflow Discovery

Version: 1.0, public edition | December 30, 2026 (CT)  
Product owner: Andrew Balacy  
Evidence: general experience of orthopedic walk-in care, gathered in a product discovery conversation  
Status: Generalized themes and proposed design implications; not a clinical protocol, and not a description of any clinic  
Related: [Product requirements](PRODUCT_REQUIREMENTS.md) · [Development roadmap](DEVELOPMENT_ROADMAP.md)

## 1. Scope and context

This document describes the kind of work orthopedic walk-in intake involves, and what that suggests for the prototype. It is generalized on purpose. It names no employer, clinic, vendor system or patient, and nothing in it should be read as the practice of a particular workplace.

The themes are qualitative. They may vary by clinic, provider and shift, and have not been independently validated.

The product should preserve the speed of an experienced person's workflow while supporting less experienced staff. Clinic-specific rules, imaging protocols, clinical questions and routing logic require appropriate clinical review before actual use.

## 2. A generic walk-in visit

1. A patient registers and states a concern.
2. Clinical staff review the available chart.
3. A medical assistant (MA) brings the patient to a room and takes a brief history.
4. Imaging may take place when an authorized clinician requires it.
5. A provider reviews the history, evaluates the patient and documents the visit.
6. Follow-up tasks are shared among staff within their roles.

These steps may overlap, and imaging is conditional. This is an outline for design purposes, not an instruction to order or obtain images.

## 3. Front desk and presenting complaint

**Theme:** Patients may arrive with several concerns at once. Someone has to learn which one bothers the patient most without losing the others, and concerns from one accident belong together. Registration staff should not be expected to make medical decisions.

**Proposed front desk capture:**
- Primary concern in the patient's own words; other reported concerns retained.
- Body region and laterality where reported.
- New, ongoing or worsening issue as reported.
- Whether the patient reports a shared injury or fall.
- Previous evaluation and established-provider status.
- Unknown answers and need for authorized clinical review.

Do not automatically dismiss additional concerns, reject a patient, label a patient nonurgent, or recommend disposition. Some complaints may fall outside a given clinic's scope. Which ones is for that clinic to decide, so the prototype contains no eligibility rules. Use fictional scenarios to show escalation mechanics.

## 4. Presentations to design for

Knee, low back, shoulder and wrist complaints are treated as frequent. Neck, elbow, hip, foot and ankle, and finger complaints are included too. Patients range from school age to older adults. These are planning assumptions, not incidence estimates or diagnostic guidance.

Distinguish workflow modes:
- New walk-in concern (acute or atraumatic).
- Ongoing or chronic concern.
- Follow-up, including outside imaging evaluation.
- Postoperative concern.
- Established specialist follow-up (different workflows; not in initial scope).

## 5. MA rooming sequence

Routine rooming can take an experienced person roughly 1–2 minutes, often while walking and talking. This is a self-reported reference, not a target for every patient or a reason to rush complex histories.

| Sequence | Fields captured |
| --- | --- |
| 1. Mechanism | Reported injury, mechanism, or no specific injury reported |
| 2. Date/onset | Injury date or symptom onset; preserve approximate/unknown dates |
| 3. Location | Body part, laterality, reported symptom location |
| 4. Symptoms/function | Reported symptoms and activity limitations |
| 5. Treatment attempted | Prior ice, heat, OTC agents or other reported treatment and response if known |
| 6. Relevant prior history | Prior problems, injuries or surgery involving the region |

Record chief complaint/visit purpose alongside these fields. Keep pain scores optional. Vitals are out of scope: the prototype neither expects nor invents measurements, and assumes nothing about whether a clinic collects them.

### Multiple complaints and shared events

Examples: separate knee and shoulder concerns versus multiple symptoms after a single reported fall. Proposed model: one encounter, one selected primary concern, optional additional concerns, optional shared injury event, and separate region-specific responses. Include all reported concerns in the record; allow a clinician to decide scope. Do not assume a common event implies all complaints need imaging or infer injury severity.

## 6. Region-specific prompts

These are candidate prompts, not a sufficient clinical assessment, recommended standard of care, or clinical diagnosis logic. A clinical owner must review wording, safety/escalation content and any further requirements before any real use.

| Region | Reported symptom/location prompts |
| --- | --- |
| Shoulder | Location; neck symptoms; numbness/tingling down the arm; difficulty lifting arm, carrying/lifting items, pressure or lying on affected side |
| Knee | Anterior/medial/lateral/posterior or diffuse location; swelling, buckling; walking, weight-bearing, bending/straightening |
| Lumbar spine | Symptoms extending down either leg, numbness or tingling; record laterality and distribution as reported |
| Hip | Groin, lateral hip, or buttock pain as reported |
| Hand/wrist | Numbness, tingling and grip difficulty |
| Foot/ankle, elbow, cervical and other regions | Common framework initially; further region-specific prompts require discovery and review |

The software must not turn symptom locations into diagnoses.

### Anatomy interaction requirements

- Free placement of multiple markers, optional user-confirmed region label, diffuse/area symptoms, multiple joint locations and shared-event support.
- Distinguish reported pain, swelling, bruising, numbness and tingling with symbols and text labels; allow symptom distribution marks.
- Start with a knee reference visualization; final view selection remains open. Explore anterior, posterior and other useful views without implying a validated clinical atlas.
- Correct laterality and orientation, explicitly labeled. Position is only a reported symptom location, not evidence of injury, pathology or confirmed radiation.
- Always provide text alternatives and edit/delete controls, and preserve user-entered descriptions rather than silently snapping to a diagnosis.

## 7. Outside evaluation and imaging

**Theme:** Patients may already have been evaluated elsewhere, and records or images may be unavailable, incomplete or on a disc.

**Proposed capture:** Facility/date, patient-reported evaluation and result, imaging modality if reported, whether report/images/disc are available, treatment already received, follow-up instructions if volunteered or asked. Distinguish direct reviewed evidence from patient-reported statements, missing documents and unrequested records. Outside evaluation cannot alone determine eligibility.

**Proposed simulation only:** Not needed/not requested, awaiting authorized clarification, planned/pending, ordered in simulated workflow, ready, completed, review availability, outside images received/upload status, and unknown. Keep state and actor separate. No automatic orders, suggested imaging views, imaging indication logic, fabricated reports or access to real clinical systems.

## 8. Chart review and information overload

**Theme:** Long medication and problem lists are tedious to review even when navigation is quick, and patients do not always know what they take.

**Proposed chart review:** Show a compact searchable list, source date and status, allow explicit patient confirmations/discrepancies and independent section acknowledgment. Group active/other historical conditions and preserve full list access. For medications, distinguish prescribed, reported taking, reported stopped, uncertain and unknown as supported; do not infer use from a prescription date. Do not delete records or mark reviewed as proof of reconciliation. Allergy unknown stays unknown until appropriately confirmed. Keep tobacco status tied to its recorded date. No quality measure or MIPS compliance claims.

## 9. Intake summary and provider handoff

**Theme:** The same history can be asked, written down and then entered again. Providers differ in how they like a summary presented.

**Proposed digital intake summary (PVS):**
- Supported identity demographics and chart context, with minimal necessary fields (no requirement to display address in prototype).
- Current reported intake, free text, body map and outstanding questions.
- Deterministic editable handoff generated from captured fields with provenance and unconfirmed information visible.
- Provider preferences as presentation/templates, not medical decision logic.
- Provider can verify/modify draft and conduct independent evaluation. No auto-finalized visit, signing, writeback or unobserved examination findings.

Whether providers prefer a digital handoff is untested; measure via synthetic usability sessions before making adoption claims.

## 10. Operational coordination

Existing clinical systems commonly show room, wait duration and assigned provider. Do not duplicate that tracking simply to populate a dashboard.

**Product implication:** Explore simulated task ownership and handoff only after core intake. Test which coordination problems remain after staffing responsibilities are clarified.

## 11. Mobile and ambient documentation

Intake conversations often start before anyone reaches a computer, so a handheld workflow is worth exploring. Preferred input is a combination of shortcuts, quick selections and shorthand/free text. Ambient transcription/extraction is a future research concept, not an implemented capability.

Use scripted fictional conversations first. Preserve speaker/source attribution, unknowns, ambiguities and corrections; require deliberate MA verification. Avoid capturing unrelated conversation, bystanders or real patients. No production recording or real device clinical use without authorized governance and consent processes. Keep manual entry fully functional.

## 12. Training and onboarding

People new to rooming may need help with question order, region-specific prompts, complete summaries and pace. No time-to-competency estimate is claimed.

**Proposed:** The same rooming interface offers lightweight contextual guidance for new users and direct entry/keyboard navigation for experienced users. Prompt completion is not a quality certification; unknown and not asked must be representable. Do not force needless fields or claim that software replaces training.

## 13. Validation scenarios to carry forward

Use completely fictional cases: new knee concern, atraumatic shoulder complaint, wrist complaint after outside evaluation, multimodal symptoms across one joint, lumbar symptoms reported in one/both legs, chronic complaint, postop/follow-up request, multiple unrelated concerns, a shared fall, missing outside disc/report, incomplete chart, large problem list, uncertain medications, known/unknown allergies and clinic-scope escalation.

Expected outcomes are correct documentation, source/identity fidelity, uncertainty handling, usable navigation and authorized human review, not clinical diagnosis or treatment decisions.

## 14. Remaining discovery gaps

- Full foot/ankle, elbow and cervical question sets and anatomy nomenclature.
- Clinic-approved escalation policy and administrative/clinical ownership at a prospective site.
- Provider feedback on draft content and template preferences.
- Actual baseline times across staff experience levels, including complex visits.
- Real mobile device workflow, consent, privacy and institutional approval prerequisites.
- Current medication reconciliation semantics and access to outside records at a prospective site.

These themes provide direction; they do not establish universal practice, validated clinical rules, or measured product impact.
