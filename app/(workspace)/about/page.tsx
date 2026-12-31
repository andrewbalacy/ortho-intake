import Footer from "@/components/chart/Footer";
import SyntheticLabel from "@/components/layout/SyntheticLabel";
import { CATEGORY_OF, CategoryIcon, Icon } from "@/components/ui/Icon";
import { RESOURCE_TYPES, type ResourceType } from "@/lib/chart/chart";

const RULES = [
  ["Order", "Encounters by documented date, latest first"],
  ["Group", "Conditions by recorded clinical status"],
  ["Match", "Condition names against orthopedic terms"],
  ["Keep apart", "Documented, unknown, failed and not requested"],
];

const CONTRIBUTIONS: Array<[ResourceType, string, string]> = [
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
          <SyntheticLabel />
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
              <li>
                <p className="flow-step">
                  <Icon name="server" />
                  Retrieve
                </p>
                <h3>SMART Health IT sandbox</h3>
                <p>Four read-only FHIR R4 requests, sent from the server in parallel.</p>
                <ul>
                  {RESOURCE_TYPES.map((type) => (
                    <li key={type}>
                      <CategoryIcon of={CATEGORY_OF[type]} />
                      {type}
                    </li>
                  ))}
                </ul>
                <small>One failed request does not hide the others.</small>
              </li>
              <li>
                <p className="flow-step">
                  <Icon name="rules" />
                  Transform
                </p>
                <h3>Fixed, readable rules</h3>
                <p>The same record always gives the same result. No model writes or guesses.</p>
                <ul>
                  {RULES.map(([rule, text]) => (
                    <li key={rule}>
                      <span>
                        <b>{rule}</b> {text}
                      </span>
                    </li>
                  ))}
                </ul>
                <small>Every value keeps the path it was read from.</small>
              </li>
              <li>
                <p className="flow-step">
                  <Icon name="workspace" />
                  Present
                </p>
                <h3>Three layers of detail</h3>
                <p>What staff need first, then what supports it, then how it was obtained.</p>
                <ul>
                  <li>
                    <Icon name="overview" />
                    Chart Overview
                  </li>
                  <li>
                    <CategoryIcon of="history" />
                    Patient History
                  </li>
                  <li>
                    <CategoryIcon of="fhir" />
                    FHIR Explorer
                  </li>
                </ul>
                <small>Select any finding to see its source and limits.</small>
              </li>
            </ol>
          </section>

          <section>
            <h2>What each resource contributes</h2>
            <dl className="contributions">
              {CONTRIBUTIONS.map(([type, gives, missing]) => (
                <div key={type}>
                  <dt>
                    <CategoryIcon of={CATEGORY_OF[type]} />
                    {type}
                  </dt>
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
