"use client";

import { useState } from "react";
import { useChart } from "@/components/chart/ChartContext";
import SelectButton from "@/components/chart/SelectButton";
import Card from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import StateMessage from "@/components/ui/StateMessage";
import { record } from "@/lib/chart/chart";
import { statusOf } from "@/lib/chart/resources";
import { plural, yearOf } from "@/lib/dates";
import { conditionName, isListedCondition } from "@/lib/fhir/transforms";
import type { FHIRCondition } from "@/lib/fhir/types";
import { hasSpecialtyTerm } from "@/lib/relevance";

interface Item {
  condition: FHIRCondition;
  index: number;
  name: string;
  orthopedic: boolean;
}

export default function ConditionsCard() {
  const { records } = useChart().chart;
  const [showOthers, setShowOthers] = useState(false);

  if (!records.Condition) {
    return (
      <Card title="Active conditions" className="conditions">
        <StateMessage kind="failed" title="Conditions unavailable">
          The request failed, so active conditions are unknown.
        </StateMessage>
      </Card>
    );
  }

  const items = records.Condition.map((condition, index): Item => {
    const name = conditionName(condition);
    return { condition, index, name, orthopedic: hasSpecialtyTerm(name) };
  });
  const active = items.filter((item) => isListedCondition(item.condition));
  const others = items
    .filter((item) => !isListedCondition(item.condition))
    .sort((a, b) => lastDate(b.condition).localeCompare(lastDate(a.condition)));
  const orthopedic = active.filter((item) => item.orthopedic);
  const general = active.filter((item) => !item.orthopedic);
  const orthopedicOthers = others.filter((item) => item.orthopedic).length;

  return (
    <Card
      title="Active conditions"
      className="conditions"
      aside={
        <>
          <b>{active.length}</b> of {items.length} retrieved
        </>
      }
    >
      {active.length === 0 && (
        <StateMessage kind="unknown" title="No active conditions on file">
          {items.length > 0
            ? `${plural(items.length, "retrieved condition")} with another status.`
            : "The request worked and returned no condition records."}
        </StateMessage>
      )}
      {/* Orthopedic terms come first and larger. Their styling is the brand colour, never a
          warning colour, because a word match says nothing about urgency. */}
      {orthopedic.length > 0 && (
        <div className="orthopedic">
          <h3>Orthopedic terms</h3>
          <Rows items={orthopedic} />
        </div>
      )}
      {orthopedic.length > 0 && general.length > 0 && <h3 className="rows-title">Other active</h3>}
      {general.length > 0 && <Rows items={general} />}

      {others.length > 0 && (
        <>
          <button
            type="button"
            className="text-button expander"
            aria-expanded={showOthers}
            onClick={() => setShowOthers(!showOthers)}
          >
            {showOthers ? "Hide" : "Show"} {others.length} not active
            {orthopedicOthers > 0 && `, ${orthopedicOthers} with an orthopedic term`}
            <Icon name="down" />
          </button>
          {showOthers && <Rows items={others} tagged />}
        </>
      )}
    </Card>
  );
}

const lastDate = (c: FHIRCondition): string => c.abatementDateTime ?? c.onsetDateTime ?? "";

function Rows({ items, tagged = false }: { items: Item[]; tagged?: boolean }) {
  return (
    <ul className="rows">
      {items.map(({ condition, index, name, orthopedic }) => (
        <li key={index}>
          <SelectButton selection={record("Condition", index)}>
            <span>
              {name}
              {tagged && orthopedic && <span className="term-tag">Orthopedic term</span>}
            </span>
            <small>{timing(condition)}</small>
          </SelectButton>
        </li>
      ))}
    </ul>
  );
}

function timing(condition: FHIRCondition): string {
  if (isListedCondition(condition)) {
    const onset = yearOf(condition.onsetDateTime);
    return onset ? `Onset ${onset}` : "No onset date";
  }
  const end = yearOf(condition.abatementDateTime);
  return end ? `Ended ${end}` : `Status ${statusOf(condition)}`;
}
