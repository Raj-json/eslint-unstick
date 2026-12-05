/**
 * Facts about the ESLint 10 ecosystem. Kept small on purpose: everything
 * generic (peer ranges, crashes) is detected from the user's own install;
 * this file only adds context a user would otherwise have to dig through
 * GitHub issues for. Verified 2026-12-05.
 */

export const TARGET_MAJOR = 10;
export const TARGET_RANGE = "^10.0.0";
export const PROBE_VERSION = "10.0.0";
/** engines.node of eslint@10 */
export const ESLINT10_NODE = "^20.19.0 || ^22.13.0 || >=24";
export const COMPAT_PKG = "@eslint/compat";
export const COMPAT_RANGE = "^2.0.0";

/** Packages that are versioned with ESLint and must move to 10 together. */
export const BUMP_WITH_ESLINT: Record<string, string> = {
  eslint: TARGET_RANGE,
  "@eslint/js": TARGET_RANGE,
};

export interface KnownPackage {
  why: string;
  /** Upstream tracking issue / PR. */
  link?: string;
  /** A maintained alternative that already supports ESLint 10. */
  alternative?: string;
  /** eslintrc-only shareable configs: cannot be fixed by overrides alone. */
  eslintrcOnly?: boolean;
}

export const KNOWN: Record<string, KnownPackage> = {
  "eslint-plugin-react": {
    why: "Last release 2025-04. Its rules run on ESLint 10, except version detection (see below).",
    link: "https://github.com/jsx-eslint/eslint-plugin-react/issues/3977",
    alternative: "@eslint-react/eslint-plugin (different rule names)",
  },
  "eslint-plugin-jsx-a11y": {
    why: "Last release 2024-10. Its rules run fine on ESLint 10.",
    link: "https://github.com/jsx-eslint/eslint-plugin-jsx-a11y/pull/1081",
    alternative: "eslint-plugin-jsx-a11y-x (drop-in)",
  },
  "eslint-plugin-import": {
    why: "ESLint 10 support is merged but not released. Its rules run fine on ESLint 10.",
    link: "https://github.com/import-js/eslint-plugin-import/issues/3227",
    alternative: "eslint-plugin-import-x",
  },
  "eslint-config-airbnb": { why: "Shareable config written for the old eslintrc format.", eslintrcOnly: true },
  "eslint-config-airbnb-base": { why: "Shareable config written for the old eslintrc format.", eslintrcOnly: true },
  "eslint-config-airbnb-typescript": { why: "Shareable config written for the old eslintrc format.", eslintrcOnly: true },
  "eslint-config-standard": { why: "Shareable config written for the old eslintrc format.", eslintrcOnly: true, alternative: "neostandard" },
};

/**
 * Rule-context / SourceCode-passthrough methods that ESLint 10 removed from
 * `context`. A crash mentioning one of these is fixed by @eslint/compat.
 */
export const REMOVED_CONTEXT_API = [
  "getFilename",
  "getPhysicalFilename",
  "getCwd",
  "getSourceCode",
  "getScope",
  "getAncestors",
  "markVariableAsUsed",
  "getDeclaredVariables",
  "parserServices",
  "parserPath",
  "getAllComments",
  "getComments",
  "getCommentsBefore",
  "getCommentsAfter",
  "getCommentsInside",
  "getJSDocComment",
  "getFirstToken",
  "getFirstTokens",
  "getLastToken",
  "getLastTokens",
  "getTokenAfter",
  "getTokenBefore",
  "getTokenByRangeStart",
  "getTokens",
  "getTokensAfter",
  "getTokensBefore",
  "getTokensBetween",
  "getNodeByRangeIndex",
  "getSource",
  "getSourceLines",
  "isSpaceBetweenTokens",
  "getTokenOrCommentBefore",
  "getTokenOrCommentAfter",
];

const LEGACY_CRASH = new RegExp(
  `\\b(${REMOVED_CONTEXT_API.join("|")})\\b[^\\n]*is not a function|Cannot read propert[^\\n]*\\b(${REMOVED_CONTEXT_API.join("|")})\\b`,
);

/** Is this ESLint crash output caused by a removed rule-context API? */
export function isLegacyApiCrash(stderr: string): boolean {
  return LEGACY_CRASH.test(stderr);
}

/** Matches `version: "detect"` inside a react settings block (best effort, textual). */
export const REACT_DETECT = /version\s*:\s*["'`]detect["'`]/;
