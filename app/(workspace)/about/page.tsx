import Footer from "@/components/chart/Footer";
import { Icon } from "@/components/ui/Icon";

const FLOW = [
  ["FHIR server", "SMART Health IT public R4 sandbox."],
  ["Retrieval", "Server-side, read-only requests run in parallel. One failure does not hide the rest."],
  ["Transformation", "Fixed rules select and label values. The same record gives the same result."],
  ["Workspace", "Select any finding to see its source, fields and limits."],
];

const CONTRIBUTIONS = [
  ["Patient", "Name, date of birth, age, sex and MRN.", "The record cannot open."],
  [
    "Condition",
    "Active conditions, history and orthopedic terms.",
    "None on file, or unavailable if the request failed.",
  ],
  [
    "Encounter",
    "Recent visits, history, reason and type.",
    "None on file, or unavailable if the request failed.",
  ],
  ["AllergyIntolerance", "Allergy status and list.", "Unknown, never “no known allergies”."],
];

export default function AboutPage() {
  return (
    <div className="page">
      <div className="page-main">
        <main className="about">
          <h1>About OrthoIntake</h1>
          <p className="about-lead">
            OrthoIntake reads synthetic FHIR R4 records and arranges them as a pre-visit summary for
            an orthopedic walk-in clinic.
          </p>
          <p className="about-limits">
            <Icon name="about" />
            <span>
              Educational prototype using synthetic sandbox data. It is not a medical device, is not
              for clinical use, and does not produce diagnoses or recommendations.
            </span>
          </p>

          <section>
            <h2>From source record to workspace</h2>
            <ol className="flow">
              {FLOW.map(([step, text]) => (
                <li key={step}>
                  <b>{step}</b>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
          </section>

          <section>
            <h2>What each resource contributes</h2>
            <dl className="contributions">
              {CONTRIBUTIONS.map(([type, gives, missing]) => (
                <div key={type}>
                  <dt>{type}</dt>
                  <dd>{gives}</dd>
                  <dd>
                    <small>When missing</small>
                    {missing}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="about-columns">
            <div>
              <h2>How it is built</h2>
              <p>
                Next.js, React, TypeScript and Tailwind CSS, with a server-side FHIR service layer.
                Every view shares one date rule for encounter order. Orthopedic relevance is a
                weighted list of terms matched against active condition names.
              </p>
            </div>
            <div>
              <h2>Why it exists</h2>
              <p>
                It explores how standard FHIR data can answer the questions asked at an orthopedic
                front desk, while keeping every value traceable to its source. Built by Andrew
                Balacy.
              </p>
            </div>
          </section>
        </main>
        <Footer />
      </div>
    </div>
  );
}
