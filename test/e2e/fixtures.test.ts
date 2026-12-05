/**
 * End-to-end: for each fixture, install it on ESLint 9 (baseline), run
 * `eslint-unstick --fix`, and check that ESLint 10 is installed, the lint
 * results are identical, and only the minimal edits were made.
 *
 * Needs network access (real npm/pnpm/yarn installs). Run: npm run test:e2e
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const CLI = resolve("dist/cli.js");
const FIXTURES = resolve("test/fixtures");

function sh(cmd: string, args: string[], cwd: string) {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", env: { ...process.env, NO_COLOR: "1", CI: "1" } });
  return { code: r.status ?? 1, out: `${r.stdout}${r.stderr}` };
}

function setup(name: string, installCmd: [string, string[]]) {
  const dir = mkdtempSync(join(tmpdir(), `unstick-${name}-`));
  cpSync(join(FIXTURES, name), dir, { recursive: true });
  const r = sh(installCmd[0], installCmd[1], dir);
  expect(r.code, r.out).toBe(0);
  return dir;
}

const installed = (dir: string, name: string) =>
  JSON.parse(readFileSync(join(dir, "node_modules", name, "package.json"), "utf8")).version as string;
const read = (dir: string, f: string) => readFileSync(join(dir, f), "utf8");

const NPM: [string, string[]] = ["npm", ["install", "--no-audit", "--no-fund"]];

const cases: {
  name: string;
  install: [string, string[]];
  config: string;
  expectWrap: boolean;
}[] = [
  { name: "npm-react-mjs", install: NPM, config: "eslint.config.mjs", expectWrap: true },
  { name: "npm-cjs", install: NPM, config: "eslint.config.js", expectWrap: true },
  { name: "npm-reactive", install: NPM, config: "eslint.config.js", expectWrap: true },
  { name: "pnpm-ts", install: ["npx", ["-y", "pnpm@10.34.9", "install"]], config: "eslint.config.ts", expectWrap: true },
  { name: "yarn-a11y", install: ["npx", ["-y", "yarn@1.22.22", "install"]], config: "eslint.config.mjs", expectWrap: false },
];

describe.concurrent("eslint-unstick --fix", () => {
  for (const tc of cases) {
    it(tc.name, { timeout: 300_000 }, () => {
      const dir = setup(tc.name, tc.install);
      expect(installed(dir, "eslint")).toMatch(/^9\./);
      const configBefore = read(dir, tc.config);

      const r = sh("node", [CLI, "--fix"], dir);
      expect(r.code, r.out).toBe(0);
      expect(r.out, r.out).toMatch(/Identical results/);
      expect(installed(dir, "eslint")).toMatch(/^10\./);

      const configAfter = read(dir, tc.config);
      if (tc.expectWrap) {
        expect(configAfter).toMatch(/fixupConfigRules\(/);
        expect(JSON.parse(read(dir, "package.json")).devDependencies["@eslint/compat"]).toBeTruthy();
      } else {
        expect(configAfter).toBe(configBefore);
      }

      if (tc.name === "npm-cjs") {
        // Upgrades to the FIRST release that allows ESLint 10 (7.1.0), not the latest.
        expect(JSON.parse(read(dir, "package.json")).devDependencies["eslint-plugin-react-hooks"]).toBe("^7.1.0");
      }

      if (tc.install === NPM) {
        rmSync(join(dir, "node_modules"), { recursive: true });
        const ci = sh("npm", ["ci", "--no-audit", "--no-fund"], dir);
        expect(ci.code, ci.out).toBe(0);
      }

      // Running again is a no-op.
      const again = sh("node", [CLI], dir);
      expect(again.out, again.out).toMatch(/Nothing to fix/);
    });
  }

  it("npm: without the fix, a plain upgrade breaks `npm ci` (ERESOLVE)", { timeout: 300_000 }, () => {
    const dir = setup("npm-cjs", NPM);
    // The local upgrade appears to work (npm only warns while updating an existing lockfile)...
    expect(sh("npm", ["install", "-D", "eslint@10", "--no-audit", "--no-fund"], dir).code).toBe(0);
    // ...but CI's clean install fails.
    rmSync(join(dir, "node_modules"), { recursive: true });
    const ci = sh("npm", ["ci", "--no-audit", "--no-fund"], dir);
    expect(ci.code).not.toBe(0);
    expect(ci.out).toMatch(/ERESOLVE/);
  });

  it("refuses eslintrc projects without changing anything", () => {
    const dir = mkdtempSync(join(tmpdir(), "unstick-eslintrc-"));
    cpSync(join(FIXTURES, "npm-eslintrc"), dir, { recursive: true });
    const pkg = read(dir, "package.json");
    const r = sh("node", [CLI, "--fix"], dir);
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/Legacy eslintrc config/);
    expect(read(dir, "package.json")).toBe(pkg);
  });
});
