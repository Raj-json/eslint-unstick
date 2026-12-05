import type { LintMessage } from "./exec.js";

export interface Comparison {
  identical: boolean;
  /** Problems reported after the upgrade but not before. */
  added: LintMessage[];
  /** Problems reported before the upgrade but not after. */
  removed: LintMessage[];
  /** Same location + rule, different message text (wording changes are common across majors). */
  reworded: number;
}

const key = (m: LintMessage) => `${m.file}:${m.line}:${m.column}:${m.ruleId ?? "fatal"}:${m.severity}`;

/** Multiset diff of two lint runs, keyed by file/line/column/rule/severity. */
export function compareRuns(before: LintMessage[], after: LintMessage[]): Comparison {
  const pool = new Map<string, LintMessage[]>();
  for (const m of before) {
    const k = key(m);
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k)!.push(m);
  }
  const added: LintMessage[] = [];
  let reworded = 0;
  for (const m of after) {
    const bucket = pool.get(key(m));
    if (bucket?.length) {
      const prev = bucket.shift()!;
      if (prev.message !== m.message) reworded++;
    } else {
      added.push(m);
    }
  }
  const removed = [...pool.values()].flat();
  const sort = (a: LintMessage, b: LintMessage) =>
    a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column;
  return { identical: !added.length && !removed.length, added: added.sort(sort), removed: removed.sort(sort), reworded };
}

/** Core rules (no plugin prefix) can legitimately change between ESLint majors, e.g. new recommended rules. */
export const isCoreRule = (m: LintMessage) => !!m.ruleId && !m.ruleId.includes("/");
