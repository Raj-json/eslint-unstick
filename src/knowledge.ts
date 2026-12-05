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
    why: "No release since 2025-04; peer range stops at ^9.7. Rules work on ESLint 10, except `settings.react.version: \"detect\"`, which calls the removed context.getFilename().",
    link: "https://github.com/jsx-eslint/eslint-plugin-react/issues/3977",
    alternative: "@eslint-react/eslint-plugin (not 1:1, needs a rule mapping)",
  },
  "eslint-plugin-jsx-a11y": {
    why: "No release since 2024-10; peer range stops at ^9. Rules run fine on ESLint 10.",
    link: "https://github.com/jsx-eslint/eslint-plugin-jsx-a11y/pull/1081",
    alternative: "eslint-plugin-jsx-a11y-x (drop-in, supports ^9 || ^10)",
  },
  "eslint-plugin-import": {
    why: "Released peer range stops at ^9 (support for 10 is on main, unreleased). Rules run fine on ESLint 10.",
    link: "https://github.com/import-js/eslint-plugin-import/issues/3227",
    alternative: "eslint-plugin-import-x (supports ESLint 10)",
  },
  "eslint-config-airbnb": { why: "eslintrc-era shareable config.", eslintrcOnly: true },
  "eslint-config-airbnb-base": { why: "eslintrc-era shareable config.", eslintrcOnly: true },
  "eslint-config-airbnb-typescript": { why: "eslintrc-era shareable config.", eslintrcOnly: true },
  "eslint-config-standard": { why: "eslintrc-era shareable config.", eslintrcOnly: true, alternative: "neostandard" },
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
