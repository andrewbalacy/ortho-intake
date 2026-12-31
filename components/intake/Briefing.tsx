"use client";

import { Fragment } from "react";
import { useChart } from "@/components/chart/ChartContext";
import SelectButton from "@/components/chart/SelectButton";
import { StatusGlyph } from "@/components/ui/Icon";
import { openQuestions } from "@/lib/chart/checks";

export default function Briefing() {
  const { chart } = useChart();

  return (
    <section className="card briefing">
      <div>
        <h2>Pre-intake briefing</h2>
        <p className="briefing-text">
          {chart.intake.chartContext.map((note, i) => (
            <Fragment key={i}>
              {i > 0 && " "}
              {note.map((part, j) =>
                typeof part === "string" ? part : <b key={j}>{part.value}</b>,
              )}
            </Fragment>
          ))}
        </p>
        <p className="fine">Chart context only, not clinical guidance.</p>
      </div>
      <div>
        <h2>Confirm with the patient</h2>
        <ul>
          {openQuestions(chart).map(({ kind, title, detail, selection }) => {
            const content = (
              <>
                <StatusGlyph kind={kind} />
                <span>
                  {title}
                  <small>{detail}</small>
                </span>
              </>
            );
            return (
              <li key={title}>
                {selection ? (
                  <SelectButton selection={selection}>{content}</SelectButton>
                ) : (
                  <div className="row">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
