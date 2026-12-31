"use client";

import { Fragment } from "react";
import type { Field } from "@/lib/chart/resources";

interface Props {
  fields: Field[];
  selected: string | null; // label of the field found in the source
  onSelect: (field: Field) => void;
}

// Each extracted value with the element of the source record it was read from.
export default function FieldList({ fields, selected, onSelect }: Props) {
  return (
    <ul className="fields">
      {fields.map((field) => {
        const content = (
          <>
            <span className="field-label">{field.label}</span>
            <span className="field-value">{field.value}</span>
            <span className="field-path">
              {field.paths.map((path, i) => (
                <Fragment key={path}>
                  {i > 0 && ", "}
                  {path}
                </Fragment>
              ))}
              {field.paths.length > 0 && field.note && ", "}
              {field.note}
            </span>
          </>
        );
        return (
          <li key={field.label}>
            {field.paths.length > 0 ? (
              <button
                type="button"
                aria-pressed={selected === field.label}
                title="Find in source JSON"
                onClick={() => onSelect(field)}
              >
                {content}
              </button>
            ) : (
              <div>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
