import Link from "next/link";
import Footer from "@/components/chart/Footer";
import SyntheticLabel from "@/components/layout/SyntheticLabel";
import { Icon } from "@/components/ui/Icon";
import { formatDate } from "@/lib/dates";
import { SIMULATED_TODAY } from "@/lib/simulation/today";

const FACTS = [
  [
    "Where the records come from",
    "Files stored with OrthoIntake. Opening a simulated patient sends nothing to the live sandbox, and the two never mix.",
  ],
  [
    "What the date means",
    `Every case takes place on ${formatDate(SIMULATED_TODAY)}. Ages are counted to that day, not to today.`,
  ],
  [
    "What is shown",
    "Only what a clinic would already have on file. What the patient reports on the day is prepared for a later release and is not shown.",
  ],
  [
    "What has been checked",
    "The structure of each record, against FHIR R4. No clinician has reviewed whether the cases are realistic.",
  ],
];

export default function AboutSimulationPage() {
  return (
    <div className="page">
      <div className="page-main">
        <main className="about">
          <h1>About the simulation</h1>
          <p className="about-lead">
            A small group of invented orthopedic patients, used to test OrthoIntake against records
            with known answers.
          </p>
          <SyntheticLabel />
          <p className="about-limits">
            <Icon name="about" />
            <span>
              No name, date or finding comes from a real person. The cases are not for clinical use
              or for clinical training.
            </span>
          </p>
          <section>
            <dl className="contributions simulation-facts">
              {FACTS.map(([term, text]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{text}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section>
            <Link className="text-button" href="/about" prefetch={false}>
              About OrthoIntake
              <Icon name="next" />
            </Link>
          </section>
        </main>
        <Footer />
      </div>
    </div>
  );
}
