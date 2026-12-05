import type { Finding, Level } from "./doctor.js";

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const wrap = (code: number) => (s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);
export const c = {
  red: wrap(31),
  green: wrap(32),
  yellow: wrap(33),
  blue: wrap(34),
  dim: wrap(2),
  bold: wrap(1),
};

const ICON: Record<Level, string> = {
  blocker: c.red("✖"),
  fix: c.yellow("●"),
  warn: c.yellow("▲"),
  info: c.blue("i"),
  ok: c.green("✔"),
};

export function printFindings(findings: Finding[], details = true): void {
  const order: Level[] = ["blocker", "fix", "warn", "info", "ok"];
  for (const f of [...findings].sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level))) {
    console.log(`${ICON[f.level]} ${f.title}`);
    if (details) for (const d of f.detail ?? []) console.log(c.dim(`    ${d}`));
  }
}

export const log = (s = "") => console.log(s);
export const step = (s: string) => console.log(`\n${c.bold("→")} ${s}`);

/** Minimal line diff (LCS) for showing planned file edits. */
export function lineDiff(a: string, b: string, name: string): string {
  const x = a.split("\n");
  const y = b.split("\n");
  const n = x.length;
  const m = y.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: string[] = [c.bold(`--- ${name}`)];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && x[i] === y[j]) {
      i++;
      j++;
    } else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
      out.push(c.green(`+ ${y[j++]}`));
    } else {
      out.push(c.red(`- ${x[i++]}`));
    }
  }
  return out.join("\n");
}
