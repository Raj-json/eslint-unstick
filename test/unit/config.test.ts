import { describe, expect, it } from "vitest";
import { wrapConfig } from "../../src/fix/config.js";

describe("wrapConfig", () => {
  it("wraps an ESM default-exported array and adds the import after existing imports", () => {
    const src = `import js from "@eslint/js";
import react from "eslint-plugin-react";

export default [
  js.configs.recommended,
  react.configs.flat.recommended,
];
`;
    const r = wrapConfig(src);
    expect(r.changed).toBe(true);
    expect(r.code).toContain(`import { fixupConfigRules } from "@eslint/compat";`);
    expect(r.code).toMatch(/export default fixupConfigRules\(\[/);
    // untouched lines keep their formatting
    expect(r.code).toContain(`import react from "eslint-plugin-react";`);
    expect(r.code.indexOf("@eslint/compat")).toBeGreaterThan(r.code.indexOf("eslint-plugin-react"));
  });

  it("wraps defineConfig(...) calls", () => {
    const r = wrapConfig(`import { defineConfig } from "eslint/config";\nexport default defineConfig([{}]);\n`);
    expect(r.code).toContain("export default fixupConfigRules(defineConfig([{}]));");
  });

  it("wraps an exported identifier in a TS config with type imports", () => {
    const src = `import type { Linter } from "eslint";
const config: Linter.Config[] = [{ rules: {} }];
export default config;
`;
    const r = wrapConfig(src);
    expect(r.changed).toBe(true);
    expect(r.code).toContain("export default fixupConfigRules(config);");
    expect(r.code).toContain("const config: Linter.Config[] = [{ rules: {} }];");
  });

  it("wraps CommonJS module.exports and adds a require", () => {
    const src = `"use strict";
const react = require("eslint-plugin-react");

module.exports = [{ plugins: { react } }];
`;
    const r = wrapConfig(src);
    expect(r.changed).toBe(true);
    expect(r.code).toContain(`const { fixupConfigRules } = require("@eslint/compat");`);
    expect(r.code).toContain("module.exports = fixupConfigRules([{ plugins: { react } }]);");
    expect(r.code.startsWith(`"use strict";`)).toBe(true);
  });

  it("reuses an existing @eslint/compat import", () => {
    const src = `import { includeIgnoreFile } from "@eslint/compat";\nexport default [includeIgnoreFile("/x/.gitignore")];\n`;
    const r = wrapConfig(src);
    expect(r.code.match(/@eslint\/compat/g)).toHaveLength(1);
    expect(r.code).toMatch(/import \{ includeIgnoreFile, fixupConfigRules \} from "@eslint\/compat"/);
  });

  it("leaves tab indentation and comments untouched (only 3 lines change)", () => {
    const src = `import js from "@eslint/js";

const languageOptions = {
\tecmaVersion: "latest",
};

export default [
\t// core rules
\tjs.configs.recommended,

\t// project
\t{
\t\tlanguageOptions,
\t},
];
`;
    const out = wrapConfig(src).code;
    const before = src.split("\n");
    const after = out.split("\n");
    const changed = after.filter((l) => !before.includes(l));
    expect(changed).toEqual([`import { fixupConfigRules } from "@eslint/compat";`, "export default fixupConfigRules([", "]);"]);
    expect(after).toContain("\t// core rules");
    expect(after).toContain("\t\tlanguageOptions,");
  });

  it("keeps the trailing newline", () => {
    expect(wrapConfig(`export default [{}];\n`).code).toBe(`import { fixupConfigRules } from "@eslint/compat";\nexport default fixupConfigRules([{}]);\n`);
  });

  it("is idempotent", () => {
    const once = wrapConfig(`export default [{}];\n`).code;
    const twice = wrapConfig(once);
    expect(twice.changed).toBe(false);
    expect(twice.reason).toMatch(/already wrapped/);
  });

  it("reports when there is no export to wrap", () => {
    const r = wrapConfig(`const x = 1;\n`);
    expect(r.changed).toBe(false);
    expect(r.reason).toMatch(/Could not find/);
  });
});
