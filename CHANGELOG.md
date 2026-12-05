# Changelog

## 0.1.0 (2026-12-05)

First release.

- `npx eslint-unstick` diagnoses what blocks an ESLint 10 upgrade: Node version, eslintrc configs, plugins whose peer range excludes ESLint 10, known runtime crashes, and the typescript-eslint vs TypeScript 7 mismatch.
- `--fix` bumps `eslint`/`@eslint/js` to ^10. It upgrades plugins to the first release that supports ESLint 10, or allows their peer range (npm `overrides`, pnpm `peerDependencyRules`). It wraps the config export in `fixupConfigRules` only when ESLint 10 would crash without it. Then it reinstalls and proves the lint results match the baseline.
- Rolls back `package.json`, the lockfile, the config and `node_modules` if the install or the lint run fails.
- `--dry-run` prints the planned edits; `--json` prints the diagnosis.
