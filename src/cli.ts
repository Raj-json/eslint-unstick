#!/usr/bin/env node
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { diagnose, type Report } from "./doctor.js";
import semver from "semver";
import { crashSummary, install, pruneNpmLockfile, runEslint, type LintRun, type RunResult } from "./exec.js";
import { wrapConfig } from "./fix/config.js";
import { editPackageJson } from "./fix/package-json.js";
import { COMPAT_PKG, COMPAT_RANGE, PROBE_VERSION, isLegacyApiCrash } from "./knowledge.js";
import { loadProject, type Project } from "./project.js";
import { compareRuns, isCoreRule } from "./proof.js";
import { c, lineDiff, log, printFindings, step } from "./ui.js";

const HELP = `eslint-unstick — get onto ESLint 10 when your plugins haven't caught up

Usage
  npx eslint-unstick [dir]            Diagnose (read-only)
  npx eslint-unstick --fix [dir]      Apply the minimal fix, reinstall, and prove
                                      lint results are unchanged
Options
  --dry-run     With --fix: show the planned edits, change nothing
  --no-install  With --fix: edit files only (skips install and the proof run)
  --json        Print the diagnosis as JSON
  -h, --help    Show this help

What --fix may change: package.json (eslint range, overrides, @eslint/compat),
your lockfile (via your package manager), and your eslint.config.* (one wrapper
around the export, only if ESLint 10 actually crashes without it). Everything
is rolled back if the install or the lint run fails.`;

interface Args {
  dir: string;
  fix: boolean;
  dryRun: boolean;
  install: boolean;
  json: boolean;
}

function parseArgs(argv: string[]): Args {
  const a: Args = { dir: ".", fix: false, dryRun: false, install: true, json: false };
  for (const arg of argv) {
    if (arg === "--fix") a.fix = true;
    else if (arg === "--dry-run") a.dryRun = true;
    else if (arg === "--no-install") a.install = false;
    else if (arg === "--json") a.json = true;
    else if (arg === "-h" || arg === "--help") {
      log(HELP);
      process.exit(0);
    } else if (arg.startsWith("-")) {
      console.error(`Unknown option ${arg}\n\n${HELP}`);
      process.exit(2);
    } else a.dir = arg;
  }
  return a;
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const project = loadProject(resolve(args.dir));

  if (!args.json) log(c.bold(`eslint-unstick · ${project.pkg.name ?? project.root} · ${project.pm}${project.lockfile ? ` (${project.lockfile})` : ""}`));
  const report = await diagnose(project);

  if (args.json) {
    log(JSON.stringify({ root: project.root, pm: project.pm, ...report }, null, 2));
    return report.blocked ? 1 : 0;
  }

  log();
  printFindings(report.findings, !args.fix);
  log();
  if (report.blocked) {
    log(c.red("Blocked: resolve the ✖ items above first. Nothing was changed."));
    return 1;
  }
  if (report.healthy) {
    log(c.green("You're on ESLint 10 and every ESLint package allows it. Nothing to fix."));
    return 0;
  }
  if (!args.fix) {
    log(`Run ${c.bold("npx eslint-unstick --fix")} to apply this (add --dry-run to preview).`);
    return 0;
  }
  return fix(project, report, args);
}

// ---------------------------------------------------------------------------

interface Snapshot {
  files: Map<string, string | null>;
  hadNodeModules: boolean;
  hadLockfile: boolean;
}

function snapshot(project: Project): Snapshot {
  const paths = ["package.json", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock"];
  if (project.configFile) paths.push(project.configFile);
  const files = new Map<string, string | null>();
  for (const p of paths) {
    const abs = join(project.root, p);
    files.set(abs, existsSync(abs) ? readFileSync(abs, "utf8") : null);
  }
  const hadLockfile = [...files].some(([abs, text]) => text !== null && /lock|shrinkwrap/.test(abs));
  return { files, hadNodeModules: existsSync(join(project.root, "node_modules")), hadLockfile };
}

async function rollback(project: Project, snap: Snapshot, why: string): Promise<number> {
  step(c.red(`Rolling back: ${why}`));
  const restore = () => {
    for (const [abs, text] of snap.files) {
      if (text === null) rmSync(abs, { force: true });
      else writeFileSync(abs, text);
    }
  };
  restore();
  if (snap.hadNodeModules) {
    // Frozen install: rebuild node_modules from the restored lockfile without rewriting it.
    const r = await install(project, { frozen: snap.hadLockfile });
    restore();
    log(r.code === 0 ? "  Restored files and reinstalled your previous dependencies." : c.red(`  Files restored, but reinstall failed: run \`${project.pm} install\`.`));
  } else {
    rmSync(join(project.root, "node_modules"), { recursive: true, force: true });
    log("  Restored files and removed the node_modules this run created.");
  }
  return 1;
}

function tail(r: RunResult, n = 25): string {
  return (r.stderr || r.stdout).trim().split("\n").slice(-n).map((l) => `    ${l}`).join("\n");
}

function describeRun(run: LintRun): string {
  const files = new Set(run.messages.map((m) => m.file)).size;
  return `ESLint ${run.eslintVersion}: ${run.messages.length} problem(s) in ${files} file(s)`;
}

async function fix(project: Project, report: Report, args: Args): Promise<number> {
  const { plan } = report;
  const configPath = project.configFile ? join(project.root, project.configFile) : undefined;
  const configText = configPath ? readFileSync(configPath, "utf8") : "";

  const extraDevDeps = (wrap: boolean): Record<string, string> => (wrap ? { [COMPAT_PKG]: COMPAT_RANGE } : {});
  const plannedConfig = plan.wrapPredicted ? wrapConfig(configText) : undefined;
  const plannedPkg = editPackageJson(project.pkgText, plan, project.pm, extraDevDeps(!!plannedConfig?.changed));

  if (args.dryRun) {
    step("Planned edits (dry run, nothing written)");
    if (plannedPkg !== project.pkgText) log(lineDiff(project.pkgText, plannedPkg, "package.json"));
    if (plannedConfig?.changed) log(lineDiff(configText, plannedConfig.code, project.configFile!));
    else if (plannedConfig) log(c.yellow(`  Config not changed: ${plannedConfig.reason}`));
    log(c.dim("\nIf ESLint 10 still crashes on a removed context API after install, --fix also wraps the config export with fixupConfigRules()."));
    return 0;
  }

  const snap = snapshot(project);

  // 1. Baseline with whatever is installed now.
  let before: LintRun | undefined;
  if (args.install && snap.hadNodeModules) {
    step("Baseline: linting with your current install");
    before = await runEslint(project);
    if (before.ok) log(`  ${describeRun(before)}`);
    else {
      log(c.yellow(`  ESLint can't run right now, so there's no baseline to compare against.`));
      log(c.dim(`    ${crashSummary(before.error ?? "")}`));
      before = undefined;
    }
  }

  // 2. Edit files.
  step("Editing files");
  let wrapped = false;
  const writePkg = (text: string) => {
    if (text !== readFileSync(project.pkgPath, "utf8")) {
      writeFileSync(project.pkgPath, text);
      log(`  ✎ package.json`);
    }
  };
  writePkg(plannedPkg);
  if (plannedConfig?.changed) {
    writeFileSync(configPath!, plannedConfig.code);
    wrapped = true;
    log(`  ✎ ${project.configFile} (wrapped the export in fixupConfigRules)`);
  }
  if (!args.install) {
    log(c.dim(`\n  --no-install: run \`${project.pm} install\` and \`npx eslint .\` yourself.`));
    return 0;
  }

  // 3. Install + lint; wrap and retry once if ESLint 10 trips over a removed context API.
  let after: LintRun;
  for (;;) {
    step(`Installing with ${project.pm}`);
    let inst = await install(project);
    // npm sometimes can't move several interlocked packages at once from the existing lockfile (ERESOLVE).
    // Retry once after removing just the lockfile entries that pin them.
    if (inst.code !== 0 && project.pm === "npm" && /ERESOLVE/.test(inst.stderr + inst.stdout)) {
      const names = new Set(["eslint", ...Object.keys(plan.ranges), ...plan.overrides]);
      const pruned = pruneNpmLockfile(project.root, names, (peer) => semver.satisfies(PROBE_VERSION, peer, { includePrerelease: true }));
      if (pruned) {
        log(c.yellow(`  npm couldn't upgrade in place; re-resolving the ${pruned} lockfile entries that pin ESLint 9 and retrying`));
        inst = await install(project);
      }
    }
    if (inst.code !== 0) {
      log(c.red(`  Install failed:\n${tail(inst)}`));
      return rollback(project, snap, "install failed");
    }
    log("  done");

    step("Linting after the upgrade");
    after = await runEslint(project);
    if (after.ok) {
      log(`  ${describeRun(after)}`);
      break;
    }
    const crash = after.error ?? "";
    if (!wrapped && configPath && isLegacyApiCrash(crash)) {
      log(c.yellow(`  Crashed on a removed rule-context API:`));
      log(c.dim(`    ${crashSummary(crash)}`));
      const w = wrapConfig(readFileSync(configPath, "utf8"));
      if (!w.changed) return rollback(project, snap, `could not wrap the config: ${w.reason}`);
      writeFileSync(configPath, w.code);
      writePkg(editPackageJson(readFileSync(project.pkgPath, "utf8"), { ranges: {}, overrides: [], wrapPredicted: true }, project.pm, extraDevDeps(true)));
      wrapped = true;
      log(`  ✎ ${project.configFile} (wrapped the export in fixupConfigRules)`);
      continue;
    }
    const useful = crash.split("\n").filter((l) => l.trim() && !/^\s+at |^Oops|^ESLint: /.test(l));
    log(c.red(`  ESLint crashed:\n${useful.slice(0, 12).map((l) => `    ${l}`).join("\n")}`));
    return rollback(project, snap, "ESLint does not run after the upgrade");
  }

  // 4. Proof.
  step("Proof");
  if (!before) {
    log(`  No baseline to compare with. ESLint ${after.eslintVersion} runs cleanly: ${after.messages.length} problem(s) reported.`);
    return 0;
  }
  const cmp = compareRuns(before.messages, after.messages);
  if (cmp.identical) {
    log(c.green(`  ✔ Identical results: the same ${after.messages.length} problem(s) on ESLint ${before.eslintVersion} and ${after.eslintVersion}.`));
    if (cmp.reworded) log(c.dim(`    (${cmp.reworded} message(s) are worded differently, same rule and location.)`));
    log(c.dim(`\n  Review with \`git diff\`, then commit.`));
    return 0;
  }

  const fmt = (m: (typeof cmp.added)[number]) => `    ${m.file}:${m.line}:${m.column}  ${m.ruleId ?? "fatal"}  ${m.message}`;
  const pluginDiffs = [...cmp.added, ...cmp.removed].filter((m) => !isCoreRule(m));
  log(c.yellow(`  Results differ: ${cmp.added.length} new, ${cmp.removed.length} gone.`));
  if (cmp.added.length) log(`  New on ESLint ${after.eslintVersion}:\n${cmp.added.slice(0, 30).map(fmt).join("\n")}`);
  if (cmp.removed.length) log(`  Gone since ESLint ${before.eslintVersion}:\n${cmp.removed.slice(0, 30).map(fmt).join("\n")}`);
  if (!pluginDiffs.length) {
    log(c.dim("  All differences come from core rules. ESLint 10 changed some core rules and recommended sets, so this is expected; check the ESLint 10 migration guide."));
  } else {
    log(c.yellow("  Some differences come from plugin rules. Review these before committing."));
  }
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(c.red(`eslint-unstick: ${err instanceof Error ? err.message : String(err)}`));
    process.exit(1);
  },
);
