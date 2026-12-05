import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { isYarnBerry, type PackageJson, type Project } from "./project.js";

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
  ms: number;
}

export function run(cmd: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv): Promise<RunResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      cwd,
      env: { ...process.env, ...env },
      // .cmd shims (npm, pnpm, yarn) need a shell on Windows; node itself must not get one (paths with spaces).
      shell: process.platform === "win32" && cmd !== process.execPath,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => resolve({ code: 127, stdout, stderr: stderr + String(e), ms: Date.now() - started }));
    child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr, ms: Date.now() - started }));
  });
}

const onPath = new Map<string, boolean>();
function hasBinary(bin: string): boolean {
  if (!onPath.has(bin)) {
    const r = spawnSync(bin, ["--version"], { stdio: "ignore", shell: process.platform === "win32" });
    onPath.set(bin, r.status === 0);
  }
  return onPath.get(bin)!;
}

/** Command + leading args to invoke the project's package manager. */
export function pmCommand(project: Project): [string, string[]] {
  if (hasBinary(project.pm)) return [project.pm, []];
  // Not installed globally (common for pnpm/yarn without corepack): borrow via npx.
  const spec = project.pmVersion ? `${project.pm}@${project.pmVersion}` : project.pm;
  return ["npx", ["-y", spec]];
}

export interface InstallOptions {
  /** Reinstall exactly what the lockfile says, without touching it (used for rollback). */
  frozen?: boolean;
  /** npm only: name the changed packages so npm replaces them as a group (avoids ERESOLVE on in-place upgrades). */
  specs?: string[];
}

export async function install(project: Project, opts: InstallOptions = {}): Promise<RunResult> {
  const [cmd, pre] = pmCommand(project);
  let args: string[];
  if (opts.frozen) {
    args = {
      npm: ["ci", "--no-audit", "--no-fund"],
      pnpm: ["install", "--frozen-lockfile"],
      yarn: isYarnBerry(project) ? ["install", "--immutable"] : ["install", "--frozen-lockfile"],
      bun: ["install", "--frozen-lockfile"],
    }[project.pm];
  } else {
    args = {
      npm: ["install", "--no-audit", "--no-fund", ...(opts.specs ?? [])],
      pnpm: ["install", "--no-frozen-lockfile", "--config.confirmModulesPurge=false"],
      yarn: ["install"],
      bun: ["install"],
    }[project.pm];
  }
  // We change package.json on purpose, so a frozen/immutable lockfile (the CI default) must be off unless asked for.
  return run(cmd, [...pre, ...args], project.root, opts.frozen ? {} : { YARN_ENABLE_IMMUTABLE_INSTALLS: "false" });
}

export interface RegistryVersion {
  version: string;
  peerDependencies?: Record<string, string>;
}

/**
 * Published versions matching `range` with their peer deps, oldest first.
 * Runs in the project dir so its .npmrc (private registries, auth) applies.
 * Empty when offline or unknown.
 */
export async function registryVersions(name: string, range: string, cwd: string): Promise<RegistryVersion[]> {
  const r = await run("npm", ["view", `${name}@${range}`, "version", "peerDependencies", "--json"], cwd);
  if (r.code !== 0 || !r.stdout.trim()) return [];
  try {
    const data = JSON.parse(r.stdout);
    const list: (RegistryVersion | string)[] = Array.isArray(data) ? data : [data];
    return list.map((d) => (typeof d === "string" ? { version: d } : d));
  } catch {
    return [];
  }
}

/** The informative line of an ESLint crash ("Oops! Something went wrong!" is not). */
export function crashSummary(output: string): string {
  const lines = output.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    lines.find((l) => /Error|error:|is not a function|Cannot |ignored/.test(l) && !/^Oops/.test(l)) ??
    lines.find((l) => !/^Oops|^ESLint: /.test(l)) ??
    ""
  );
}

export interface LintMessage {
  file: string;
  line: number;
  column: number;
  ruleId: string | null;
  severity: number;
  message: string;
}

export interface LintRun {
  ok: boolean;
  eslintVersion?: string;
  messages: LintMessage[];
  /** Crash / config error output when !ok. */
  error?: string;
  ms: number;
}

/** Run the project's own ESLint on the whole project and capture JSON results. */
export async function runEslint(project: Project): Promise<LintRun> {
  let eslintPkgPath: string;
  try {
    eslintPkgPath = createRequire(join(project.root, "package.json")).resolve("eslint/package.json");
  } catch {
    return { ok: false, messages: [], error: "ESLint is not installed in this project.", ms: 0 };
  }
  const eslintPkg = JSON.parse(readFileSync(eslintPkgPath, "utf8")) as PackageJson & { version: string };
  const bin = join(dirname(eslintPkgPath), "bin", "eslint.js");
  const outDir = mkdtempSync(join(tmpdir(), "eslint-unstick-"));
  const outFile = join(outDir, "out.json");
  try {
    const r = await run(process.execPath, [bin, ".", "--format", "json", "--output-file", outFile], project.root);
    // ESLint exits 0 (clean) or 1 (lint problems) on success, 2 on crash/config error.
    if (r.code !== 0 && r.code !== 1) {
      return { ok: false, eslintVersion: eslintPkg.version, messages: [], error: (r.stderr || r.stdout).trim(), ms: r.ms };
    }
    const results = JSON.parse(readFileSync(outFile, "utf8")) as {
      filePath: string;
      messages: Omit<LintMessage, "file">[];
    }[];
    const messages: LintMessage[] = [];
    for (const res of results) {
      const file = res.filePath.startsWith(project.root)
        ? res.filePath.slice(project.root.length + 1).split("\\").join("/")
        : res.filePath;
      for (const m of res.messages) {
        messages.push({ file, line: m.line, column: m.column, ruleId: m.ruleId, severity: m.severity, message: m.message });
      }
    }
    return { ok: true, eslintVersion: eslintPkg.version, messages, ms: r.ms };
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}
