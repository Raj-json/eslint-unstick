import { describe, expect, it } from "vitest";
import { compareRuns, isCoreRule } from "../../src/proof.js";
import { crashSummary, type LintMessage } from "../../src/exec.js";
import { isLegacyApiCrash } from "../../src/knowledge.js";

const m = (over: Partial<LintMessage>): LintMessage => ({
  file: "src/a.js",
  line: 1,
  column: 1,
  ruleId: "no-unused-vars",
  severity: 2,
  message: "x",
  ...over,
});

describe("compareRuns", () => {
  it("is identical regardless of order, and counts rewording separately", () => {
    const a = [m({ line: 1 }), m({ line: 2, ruleId: "react/prop-types" })];
    const b = [m({ line: 2, ruleId: "react/prop-types", message: "reworded" }), m({ line: 1 })];
    const r = compareRuns(a, b);
    expect(r.identical).toBe(true);
    expect(r.reworded).toBe(1);
  });

  it("treats duplicates as a multiset", () => {
    const r = compareRuns([m({}), m({})], [m({})]);
    expect(r.identical).toBe(false);
    expect(r.removed).toHaveLength(1);
    expect(r.added).toHaveLength(0);
  });

  it("reports added and removed problems", () => {
    const r = compareRuns([m({ ruleId: "import/no-unresolved" })], [m({ ruleId: "preserve-caught-error" })]);
    expect(r.added.map((x) => x.ruleId)).toEqual(["preserve-caught-error"]);
    expect(r.removed.map((x) => x.ruleId)).toEqual(["import/no-unresolved"]);
    expect(isCoreRule(r.added[0])).toBe(true);
    expect(isCoreRule(r.removed[0])).toBe(false);
  });
});

describe("crash detection", () => {
  const reactCrash = `Oops! Something went wrong! :(

ESLint: 10.16.0

TypeError: Error while loading rule 'react/display-name': contextOrFilename.getFilename is not a function
Occurred while linting /x/src/App.jsx`;

  it("recognises removed context API crashes", () => {
    expect(isLegacyApiCrash(reactCrash)).toBe(true);
    expect(isLegacyApiCrash("TypeError: context.getScope is not a function")).toBe(true);
    expect(isLegacyApiCrash("Cannot read properties of undefined (reading 'getTokens')")).toBe(true);
  });

  it("does not treat unrelated crashes as fixable", () => {
    expect(isLegacyApiCrash("Error: Cannot find module 'eslint-plugin-foo'")).toBe(false);
    expect(isLegacyApiCrash("TypeError: foo.bar is not a function")).toBe(false);
  });

  it("summarises the informative line", () => {
    expect(crashSummary(reactCrash)).toMatch(/^TypeError: Error while loading rule/);
    expect(crashSummary("Oops! Something went wrong! :(\n\nESLint: 9.39.5\n\nYou are linting \".\", but all of the files matching the glob pattern \".\" are ignored.")).toMatch(/are ignored/);
  });
});
