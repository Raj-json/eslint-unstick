# eslint-unstick

Get onto **ESLint 10** when your plugins haven't caught up yet, and get proof that your lint results didn't change.

```sh
npx eslint-unstick          # diagnose (read-only)
npx eslint-unstick --fix    # apply the minimal fix, reinstall, prove it
```

## The problem

ESLint 10 shipped in February 2026, but several widely used plugins still haven't released support for it:

| package | peer range | status |
|---|---|---|
| `eslint-plugin-react` 7.37.5 | `… \|\| ^9.7` | no release since 2025-04 ([#3977](https://github.com/jsx-eslint/eslint-plugin-react/issues/3977)) |
| `eslint-plugin-jsx-a11y` 6.10.2 | `… \|\| ^9` | no release since 2024-10 ([#1081](https://github.com/jsx-eslint/eslint-plugin-jsx-a11y/pull/1081)) |
| `eslint-plugin-import` 2.32.0 | `… \|\| ^9` | fixed on main, unreleased ([#3227](https://github.com/import-js/eslint-plugin-import/issues/3227)) |

That causes two separate failures:

1. **npm refuses the install** (`ERESOLVE`). The nasty version: bumping `eslint` locally *looks* fine (npm only warns while it updates an existing lockfile), then `npm ci` fails in CI, and so does your next `npm install <anything>`.
2. **Some rules crash at runtime.** ESLint 10 removed the old `context.getFilename()`, `context.getScope()`, and similar methods. For example, `eslint-plugin-react` with `settings.react.version: "detect"` dies with
   `TypeError: Error while loading rule 'react/display-name': contextOrFilename.getFilename is not a function`.

Both have small known fixes (peer overrides, and `fixupConfigRules` from `@eslint/compat`), but they're scattered across issue threads, and you can't easily tell whether applying them changed what your linter reports.

## What `--fix` does

1. **Baseline:** lints your project with what's installed now (e.g. ESLint 9) and records every problem.
2. **Edits only what's needed:**
   - bumps `eslint` (and `@eslint/js`) to `^10.0.0`
   - if a plugin has a newer release that supports ESLint 10, upgrades it (it warns on major bumps)
   - otherwise allows its peer range: npm `overrides` (`"eslint": "$eslint"`) or pnpm `peerDependencyRules`. Yarn and bun only warn, so nothing is written for them.
   - wraps your config export as `fixupConfigRules(...)` (and adds `@eslint/compat`), but **only** when a crash is predicted or ESLint 10 actually crashes on a removed context API
3. **Reinstalls** with your package manager, lints again, and **compares** results by file, line, column, rule, and severity.
4. **Rolls back** `package.json`, the lockfile, the config, and `node_modules` if the install fails or ESLint 10 can't run.

```
→ Baseline: linting with your current install
  ESLint 9.39.5: 11 problem(s) in 2 file(s), 0.6s

→ Editing files
  ✎ package.json
  ✎ eslint.config.mjs (export wrapped in fixupConfigRules: eslint-plugin-react with
    `settings.react.version: "detect"` crashes on ESLint 10 (context.getFilename is not a function))

→ Installing with npm
  done

→ Linting after the upgrade
  ESLint 10.16.0: 11 problem(s) in 2 file(s), 0.4s

→ Proof
  ✔ Identical results: the same 11 problem(s) on ESLint 9.39.5 and 10.16.0.
```

The whole config change is one wrapper around your existing export:

```diff
 import importPlugin from "eslint-plugin-import";
 import globals from "globals";
+import { fixupConfigRules } from "@eslint/compat";

-export default defineConfig([
+export default fixupConfigRules(defineConfig([
   js.configs.recommended,
   react.configs.flat.recommended,
   …
-]);
+]));
```

Why wrap the export instead of each plugin? Shareable configs like `react.configs.flat.recommended` contain the raw plugin object, and ESLint rejects two different objects registered under the same plugin name. `fixupConfigRules` caches its wrappers, so every reference ends up pointing at the same wrapped plugin.

If results differ, the tool lists the differences and separates **core-rule** changes (expected: ESLint 10 changed some core rules and the recommended set) from **plugin-rule** changes (worth reviewing).

`--dry-run` prints the planned diffs without touching anything.

## What it won't do

- **Migrate eslintrc.** ESLint 10 can't load `.eslintrc*` at all. The doctor stops and points you to `npx @eslint/migrate-config`.
- **Switch you to forks** (`eslint-plugin-import-x`, `eslint-plugin-jsx-a11y-x`, `@eslint-react/eslint-plugin`). It names them as long-term options. Automated migration is planned for v2.
- **Fix typescript-eslint vs TypeScript 7.** It flags this, but that's a separate issue.

## Supported

- npm, pnpm, yarn (classic and berry), and bun (detected from the `packageManager` field or the lockfile)
- `eslint.config.{js,mjs,cjs,ts,mts,cts}`, with `export default` or `module.exports`
- Node `^20.19.0 || ^22.13.0 || >=24` (the same range ESLint 10 requires)

## Development

```sh
npm install
npm test           # unit tests
npm run test:e2e   # real installs of every fixture in test/fixtures (needs network)
```

Every fixture in `test/fixtures` starts on ESLint 9. The e2e suite runs `--fix` on each one and asserts four things: ESLint 10 is installed, lint results are identical, `npm ci` passes, and a second run reports nothing to fix. It also asserts that a naive upgrade breaks `npm ci` with `ERESOLVE`.
