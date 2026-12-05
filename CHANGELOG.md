# Changelog

## 0.1.1 (2026-12-05)

Fixes found by running 0.1.0 on real open-source projects.

- The config wrapper is now inserted as plain text, so the rest of the file stays exactly as it was. Before, tab-indented configs were reprinted in full: a 133-line diff instead of 3.
- npm: if an in-place upgrade fails with `ERESOLVE` (common when eslint, `@eslint/js` and typescript-eslint all have to move together), the tool removes only the lockfile entries that pin ESLint 9 and retries.
- Rollback now reinstalls exactly from the restored lockfile (`npm ci` or the frozen equivalent), so it no longer rewrites the lockfile.
- New check: `FlatCompat` loading `"eslint:recommended"` fails on ESLint 10. The doctor now stops before changing anything and shows the one-line fix.
- The doctor notes when `.npmrc` sets `legacy-peer-deps=true`, since the overrides make it unnecessary.
- Dependencies: replaced magicast with `@babel/parser`.

## 0.1.0 (2026-12-05)

First release.

- `npx eslint-unstick` diagnoses what blocks an ESLint 10 upgrade: Node version, eslintrc configs, plugins whose peer range excludes ESLint 10, known runtime crashes, and the typescript-eslint vs TypeScript 7 mismatch.
- `--fix` bumps `eslint`/`@eslint/js` to ^10. It upgrades plugins to the first release that supports ESLint 10, or allows their peer range (npm `overrides`, pnpm `peerDependencyRules`). It wraps the config export in `fixupConfigRules` only when ESLint 10 would crash without it. Then it reinstalls and proves the lint results match the baseline.
- Rolls back `package.json`, the lockfile, the config and `node_modules` if the install or the lint run fails.
- `--dry-run` prints the planned edits; `--json` prints the diagnosis.
