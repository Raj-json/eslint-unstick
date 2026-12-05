import { describe, expect, it } from "vitest";
import { editPackageJson } from "../../src/fix/package-json.js";
import type { FixPlan } from "../../src/doctor.js";

const base = JSON.stringify(
  {
    name: "x",
    devDependencies: { "@eslint/js": "^9.39.0", eslint: "^9.39.0", "eslint-plugin-react": "^7.37.5" },
  },
  null,
  2,
) + "\n";

const plan: FixPlan = {
  ranges: { eslint: "^10.0.0", "@eslint/js": "^10.0.0" },
  overrides: ["eslint-plugin-react"],
  wrapPredicted: false,
};

describe("editPackageJson", () => {
  it("npm: bumps ranges and adds $eslint overrides", () => {
    const out = JSON.parse(editPackageJson(base, plan, "npm"));
    expect(out.devDependencies.eslint).toBe("^10.0.0");
    expect(out.devDependencies["@eslint/js"]).toBe("^10.0.0");
    expect(out.overrides).toEqual({ "eslint-plugin-react": { eslint: "$eslint" } });
  });

  it("npm: keeps an existing string override as the '.' entry", () => {
    const withOverride = JSON.stringify({ ...JSON.parse(base), overrides: { "eslint-plugin-react": "7.37.5" } });
    const out = JSON.parse(editPackageJson(withOverride, plan, "npm"));
    expect(out.overrides["eslint-plugin-react"]).toEqual({ ".": "7.37.5", eslint: "$eslint" });
  });

  it("pnpm: uses peerDependencyRules.allowedVersions", () => {
    const out = JSON.parse(editPackageJson(base, plan, "pnpm"));
    expect(out.pnpm.peerDependencyRules.allowedVersions).toEqual({ "eslint-plugin-react>eslint": "10" });
    expect(out.overrides).toBeUndefined();
  });

  it("yarn: only bumps ranges", () => {
    const out = JSON.parse(editPackageJson(base, plan, "yarn"));
    expect(out.overrides).toBeUndefined();
    expect(out.pnpm).toBeUndefined();
    expect(out.devDependencies.eslint).toBe("^10.0.0");
  });

  it("adds extra dev deps in sorted position, preserves indentation and trailing newline", () => {
    const tabbed = base.replace(/^ {2}/gm, "\t");
    const text = editPackageJson(tabbed, plan, "npm", { "@eslint/compat": "^2.0.0" });
    expect(text.endsWith("\n")).toBe(true);
    expect(text).toContain('\t"devDependencies"');
    expect(Object.keys(JSON.parse(text).devDependencies)[0]).toBe("@eslint/compat");
  });
});
