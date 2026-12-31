"use client";

import { useChart } from "@/components/chart/ChartContext";
import { retrievalStatus } from "@/components/chart/RetrievalChip";
import SelectButton from "@/components/chart/SelectButton";
import Card from "@/components/ui/Card";
import { StatusGlyph } from "@/components/ui/Icon";
import { RESOURCE_TYPES } from "@/lib/chart/chart";

export default function SourcesCard() {
  const { chart } = useChart();
  return (
    <Card title="Source records" className="sources">
      <ul>
        {RESOURCE_TYPES.map((type) => {
          const { kind, text } = retrievalStatus(chart, type);
          return (
            <li key={type}>
              <SelectButton selection={{ kind: "source", type }}>
                <StatusGlyph kind={kind} />
                <span>
                  {type === "AllergyIntolerance" ? (
                    <>
                      Allergy
                      <wbr />
                      Intolerance
                    </>
                  ) : (
                    type
                  )}
                  <small>{text}</small>
                </span>
              </SelectButton>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
