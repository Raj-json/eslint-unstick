# eslint-unstick

Upgrade to **ESLint 10** even though `eslint-plugin-react`, `eslint-plugin-jsx-a11y`, or `eslint-plugin-import` haven't released support for it yet. It applies the smallest fix that works and shows that your lint results stayed the same.

[![npm](https://img.shields.io/npm/v/eslint-unstick)](https://www.npmjs.com/package/eslint-unstick)
[![CI](https://github.com/Raj-json/eslint-unstick/actions/workflows/ci.yml/badge.svg)](https://github.com/Raj-json/eslint-unstick/actions/workflows/ci.yml)
[![license](https://img.shields.io/github/license/Raj-json/eslint-unstick)](https://github.com/Raj-json/eslint-unstick/blob/main/LICENSE)

![eslint-unstick checks a React project, upgrades it to ESLint 10, and shows the same 11 lint problems before and after](https://raw.githubusercontent.com/Raj-json/eslint-unstick/main/docs/demo.gif)

```sh
npx eslint-unstick          # shows what blocks ESLint 10, changes nothing
npx eslint-unstick --fix    # applies the fix, reinstalls, compares lint results
```

## Is this your problem?

You bump ESLint to 10 and hit one of these:

```
npm error code ERESOLVE
npm error While resolving: eslint-plugin-import@2.32.0
npm error Found: eslint@10.16.0
```

```
TypeError: Error while loading rule 'react/display-name': contextOrFilename.getFilename is not a function
```

There are two separate causes:

1. **The plugins' peer ranges stop at ESLint 9**, so npm refuses to install. Watch out: if you bump `eslint` in a project that already has a lockfile, npm only *warns* and finishes. The failure shows up later, when CI runs `npm ci` or when someone runs `npm install <anything>`.
2. **ESLint 10 removed old rule APIs** such as `context.getFilename()`. Most plugin rules don't use them. `eslint-plugin-react`'s `settings.react.version: "detect"` does, and crashes.

![Bumping ESLint to 10: npm only warns, then eslint crashes on getFilename, then npm ci fails with ERESOLVE](https://raw.githubusercontent.com/Raj-json/eslint-unstick/main/docs/problem.gif)

| Plugin | Allows ESLint up to | Status |
|---|---|---|
| `eslint-plugin-react` 7.37.5 | `^9.7` | last release 2025-04 · [#3977](https://github.com/jsx-eslint/eslint-plugin-react/issues/3977) |
| `eslint-plugin-jsx-a11y` 6.10.2 | `^9` | last release 2024-10 · [#1081](https://github.com/jsx-eslint/eslint-plugin-jsx-a11y/pull/1081) |
| `eslint-plugin-import` 2.32.0 | `^9` | support merged, not released · [#3227](https://github.com/import-js/eslint-plugin-import/issues/3227) |

The doctor reads the peer ranges straight from your installed packages and the npm registry, so it isn't limited to these three plugins.

## What `--fix` does

1. **Baseline.** Lints the project with what's installed now and records every problem.
2. **Edits the minimum:**

   | Situation | Change |
   |---|---|
   | `eslint` / `@eslint/js` below 10 | set to `^10.0.0` |
   | A newer plugin release supports ESLint 10 | upgrade to the **first** such release, not the latest (warns if it's a new major) |
   | No release supports ESLint 10 | npm: `"overrides": { "<plugin>": { "eslint": "$eslint" } }` · pnpm: `peerDependencyRules.allowedVersions` · yarn / bun: nothing (they only warn) |
   | ESLint 10 would crash on a removed API | wrap the config export in `fixupConfigRules(...)` from `@eslint/compat` |

   The config is only touched when needed: when the doctor predicts a crash, or when ESLint 10 actually crashes on a removed API after the install.
3. **Reinstalls** with your package manager and lints again.
4. **Compares** both runs by file, line, column, rule and severity:

   ```
   → Proof
     ✔ Identical results: the same 11 problem(s) on ESLint 9.39.5 and 10.16.0.
   ```

   If results differ, it lists each difference and says whether it comes from a **core rule** (expected: ESLint 10 changed some core rules and the recommended set) or a **plugin rule** (worth a closer look).
5. **Rolls back** `package.json`, your lockfile, your ESLint config and `node_modules` if the install fails or ESLint 10 can't run.

To see the planned edits without writing anything, run `npx eslint-unstick --fix --dry-run`.

### The config change

```diff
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

Why wrap the whole export instead of each plugin? Shareable configs like `react.configs.flat.recommended` contain the plugin object itself, and ESLint throws if the same plugin name points to two different objects. `fixupConfigRules` caches its wrapper, so every reference gets the same wrapped plugin.

## FAQ

**Why not just use `--legacy-peer-deps`?**
It turns off peer checks for *every* package, it has to be passed on every install (or set in `.npmrc`), and it doesn't fix the `getFilename` crash. The overrides written here only cover the one peer of the plugins that need it.

**Do I keep this forever?**
No. When a plugin releases ESLint 10 support, run `npx eslint-unstick` again. It tells you which overrides you can remove. The `fixupConfigRules` wrapper can go once no plugin needs it.

**Does it work in CI?**
After `--fix`, `npm ci` passes. The end-to-end tests check exactly this.

**Does `fixupConfigRules` slow linting down?**
It adds a thin wrapper around each rule's `context`. On the test projects there was no measurable difference. It hasn't been measured on large codebases yet, so if you have numbers, please open an issue.

## Limits

- **eslintrc configs:** ESLint 10 can't load `.eslintrc*` at all. The tool stops and points you to `npx @eslint/migrate-config`.
- **Configs that use `FlatCompat`** (eslintrc-style `extends` inside a flat config): the known case, `compat.extends("eslint:recommended")`, is detected up front with a one-line fix. Other FlatCompat setups can still fail on ESLint 10. If they do, the tool rolls everything back and shows the error.
- **Monorepos:** only the root `package.json` is checked. Run it in each workspace that has its own ESLint setup.
- **Yarn Plug'n'Play** isn't supported yet (the tool needs `node_modules`).
- **Switching to forks** (`eslint-plugin-import-x`, `eslint-plugin-jsx-a11y-x`, `@eslint-react/eslint-plugin`) isn't automated. The doctor lists them as alternatives.

## Requirements

- Node `^20.19.0 || ^22.13.0 || >=24`, the same as ESLint 10
- npm, pnpm, yarn or bun, detected from the `packageManager` field or the lockfile
- `eslint.config.{js,mjs,cjs,ts,mts,cts}` using `export default` or `module.exports`

## Development

```sh
npm install
npm test            # unit tests
npm run test:e2e    # real npm / pnpm / yarn installs (needs network)
demo/record.sh      # re-record the GIFs in docs/ (needs vhs)
```

Each project in `test/fixtures` starts on ESLint 9. The end-to-end tests run `--fix` on each one and check that:

- ESLint 10 is installed
- the lint results are identical
- `npm ci` passes
- a second run has nothing left to fix

They also check that a plain upgrade breaks `npm ci`.

An 80-second walkthrough video is in [`docs/showcase.mp4`](https://github.com/Raj-json/eslint-unstick/raw/main/docs/showcase.mp4).

## License

[MIT](https://github.com/Raj-json/eslint-unstick/blob/main/LICENSE) © 2026 Raj Bhardwaj
