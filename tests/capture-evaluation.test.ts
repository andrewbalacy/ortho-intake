import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { score, summarize, type Case } from "../evaluation/capture/score";

const TODAY = "2026-12-30";
const load = (name: string): Case[] => JSON.parse(readFileSync(`evaluation/capture/${name}.json`, "utf8"));

// CAPTURE_SET=development npx vitest run tests/capture-evaluation.test.ts writes the details.
const set = process.env.CAPTURE_SET;

describe.skipIf(!set)("measure", () => {
  it(`${set}`, () => {
    const all = load(set!).map((c) => ({ ...score(c, TODAY), text: c.text }));
    writeFileSync(process.env.CAPTURE_OUT ?? `/tmp/capture-${set}.json`, JSON.stringify({ summary: summarize(all), cases: all }, null, 1));
  });
});

describe("the development texts", () => {
  const all = load("development").map((c) => score(c, TODAY));
  it("record nothing that the text does not say", () => {
    expect(all.flatMap((s) => [...s.wrongSide, ...s.reversed, ...s.unsupported, ...s.unclear].map((e) => `${s.id}: ${e}`))).toEqual([]);
  });
});
