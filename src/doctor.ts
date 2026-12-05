import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import semver from "semver";
import { registryVersions } from "./exec.js";
import {
  BUMP_WITH_ESLINT,
  ESLINT10_NODE,
  KNOWN,
  PROBE_VERSION,
  REACT_DETECT,
  TARGET_MAJOR,
} from "./knowledge.js";
import { installedPackage, isYarnBerry, type Project } from "./project.js";

export type Level = "blocker" | "fix" | "warn" | "info" | "ok";

export interface Finding {
  level: Level;
  title: string;
  detail?: string[];
}

export interface FixPlan {
  /** Packages to set to a new range: eslint itself, @eslint/js, and plugins with a newer ESLint-10-ready release. */
  ranges: Record<string, string>;
  /** Plugins with no ESLint-10-ready release: allow their peer range via package-manager overrides. */
  overrides: string[];
  /** We expect a removed-API crash and will wrap the config with fixupConfigRules up front. */
  wrapPredicted: boolean;
  wrapReason?: string;
}

export interface Report {
  findings: Finding[];
  plan: FixPlan;
  blocked: boolean;
  /** Nothing to do: already on ESLint 10 with every peer satisfied. */
  healthy: boolean;
}

interface PeerStatus {
  name: string;
  declared: string;
  version?: string;
  peer?: string;
  source: "installed" | "registry";
}

async function peerStatus(project: Project, name: string): Promise<PeerStatus | undefined> {
  const declared = project.direct[name];
  const inst = installedPackage(project.root, name);
  if (inst) {
    const peer = inst.peerDependencies?.eslint;
    return peer ? { name, declared, version: inst.version, peer, source: "installed" } : undefined;
  }
  // Not installed: only ask the registry about packages that look ESLint-related.
  if (!/eslint/.test(name)) return undefined;
  const reg = (await registryVersions(name, declared, project.root)).at(-1);
  const peer = reg?.peerDependencies?.eslint;
  return peer ? { name, declared, version: reg?.version, peer, source: "registry" } : undefined;
}

function allowsTarget(peerRange: string): boolean {
  return semver.satisfies(PROBE_VERSION, peerRange, { includePrerelease: true });
}

export async function diagnose(project: Project): Promise<Report> {
  const findings: Finding[] = [];
  const plan: FixPlan = { ranges: {}, overrides: [], wrapPredicted: false };
  let blocked = false;
  const block = (title: string, detail?: string[]) => {
    blocked = true;
    findings.push({ level: "blocker", title, detail });
  };

  // --- runtime + core --------------------------------------------------------
  if (!semver.satisfies(process.version, ESLINT10_NODE)) {
    block(`Node ${process.version} is too old for ESLint 10`, [`ESLint 10 requires Node ${ESLINT10_NODE}.`]);
  } else {
    findings.push({ level: "ok", title: `Node ${process.version} is supported by ESLint 10` });
  }

  const eslintDeclared = project.direct.eslint;
  const eslintInstalled = installedPackage(project.root, "eslint")?.version;
  const onTarget = eslintInstalled ? semver.major(eslintInstalled) >= TARGET_MAJOR : false;
  if (!eslintDeclared) {
    block("`eslint` is not a direct dependency", ["Add it to devDependencies first: the upgrade has to pin it."]);
  } else {
    const where = eslintInstalled ? `installed ${eslintInstalled}` : "not installed";
    findings.push({
      level: onTarget ? "ok" : "info",
      title: `eslint ${eslintDeclared} (${where})`,
    });
    for (const [name, range] of Object.entries(BUMP_WITH_ESLINT)) {
      const cur = project.direct[name];
      // Leave non-semver specs (workspace:, git, tags) alone.
      if (cur && semver.validRange(cur) && semver.minVersion(cur)!.major < TARGET_MAJOR) {
        plan.ranges[name] = range;
      }
    }
    if (Object.keys(plan.ranges).length) {
      findings.push({
        level: "fix",
        title: `Bump ${Object.entries(plan.ranges).map(([n, r]) => `${n} → ${r}`).join(", ")}`,
      });
    }
  }

  if (existsSync(join(project.root, ".pnp.cjs"))) {
    block("Yarn Plug'n'Play is not supported yet", ["eslint-unstick reads and runs packages from node_modules. Use `nodeLinker: node-modules`, or apply the fix by hand (see README)."]);
  }
  if (project.pkg.workspaces || existsSync(join(project.root, "pnpm-workspace.yaml"))) {
    findings.push({
      level: "warn",
      title: "Monorepo detected: only the root package.json is checked and edited",
      detail: ["ESLint packages declared in workspace packages are not upgraded or overridden. Run eslint-unstick in each workspace that has its own ESLint setup."],
    });
  }

  // --- config format -------------------------------------------------------
  if (project.legacyConfigFiles.length) {
    block(`Legacy eslintrc config found: ${project.legacyConfigFiles.join(", ")}`, [
      "ESLint 10 removed eslintrc support entirely, so this has to be migrated first.",
      "Run: npx @eslint/migrate-config <your .eslintrc file>   (then re-run eslint-unstick)",
    ]);
  }
  let configText = "";
  if (!project.configFile) {
    if (!project.legacyConfigFiles.length) block("No eslint.config.* file found in the project root");
  } else {
    configText = readFileSync(join(project.root, project.configFile), "utf8");
    findings.push({ level: "ok", title: `Flat config: ${project.configFile}` });
  }

  if (/\bFlatCompat\b/.test(configText) && /["']eslint:recommended["']/.test(configText)) {
    block('FlatCompat loads "eslint:recommended", which fails on ESLint 10', [
      'Error you would get: ESLint configuration in » eslint:recommended is invalid: Unexpected top-level property "name".',
      "@eslint/js 10's recommended config has a `name` field that the eslintrc validator (even @eslint/eslintrc 3.3.7) rejects.",
      'Fix (one line): remove "eslint:recommended" from compat.extends(...) and add js.configs.recommended (from @eslint/js) to your config array instead. Then re-run eslint-unstick.',
    ]);
  }

  // --- plugins / configs with a peer range that excludes ESLint 10 --------
  const candidates = Object.keys(project.direct).filter((n) => !(n in BUMP_WITH_ESLINT));
  const statuses = (await Promise.all(candidates.map((n) => peerStatus(project, n)))).filter(
    (s): s is PeerStatus => !!s,
  );
  const capped = statuses.filter((s) => !allowsTarget(s.peer!));
  const fine = statuses.filter((s) => allowsTarget(s.peer!));

  // Smallest newer release that allows ESLint 10, so a fix never pulls in more change than needed.
  const newer = await Promise.all(
    capped.map((s) => (s.version ? registryVersions(s.name, `>${s.version}`, project.root) : Promise.resolve([]))),
  );
  capped.forEach((s, i) => {
    const known = KNOWN[s.name];
    const candidates = newer[i].filter((v) => v.peerDependencies?.eslint && allowsTarget(v.peerDependencies.eslint));
    const sameMajor = candidates.find((v) => s.version && semver.major(v.version) === semver.major(s.version));
    const l = sameMajor ?? candidates[0];
    const id = `${s.name}@${s.version ?? s.declared}`;
    const tops = `allows ESLint up to ${s.peer!.split("||").pop()!.trim()}`;
    const detail: string[] = [];
    if (known) detail.push(known.why);
    const refs = [known?.link && `Issue: ${known.link}`, known?.alternative && `Alternative: ${known.alternative}`].filter(Boolean);

    if (l) {
      const range = `^${l.version}`;
      plan.ranges[s.name] = range;
      const major = s.version && semver.major(l.version) !== semver.major(s.version);
      if (major) detail.push(`${s.version} → ${l.version} is a major upgrade: read its changelog.`);
      findings.push({ level: "fix", title: `${id} ${tops} → upgrade to ${range}, the first release that allows ESLint 10`, detail });
      return;
    }

    if (refs.length) detail.push(refs.join("  ·  "));
    if (known?.eslintrcOnly) {
      detail.push("If you load it through FlatCompat, the proof run shows whether it still works.");
    }
    if (project.pm === "yarn" || project.pm === "bun") {
      findings.push({ level: "warn", title: `${id} ${tops}, no newer release (${project.pm} only warns)`, detail });
      return;
    }
    if (overrideApplied(project, s.name)) {
      findings.push({ level: "ok", title: `${id} ${tops}; already allowed via ${overrideMechanism(project)}` });
      return;
    }
    plan.overrides.push(s.name);
    findings.push({ level: "fix", title: `${id} ${tops}, no newer release → allow via ${overrideMechanism(project)}`, detail });
  });

  for (const s of fine) {
    if (overrideApplied(project, s.name)) {
      findings.push({
        level: "info",
        title: `${s.name}@${s.version} now allows ESLint 10: you can remove its eslint override from package.json`,
      });
    }
  }

  if (fine.length) {
    findings.push({
      level: "ok",
      title: `${fine.length} other ESLint package(s) already allow ESLint 10`,
      detail: [fine.map((s) => s.name).join(", ")],
    });
  }

  const npmrc = join(project.root, ".npmrc");
  if (project.pm === "npm" && existsSync(npmrc) && /^\s*legacy-peer-deps\s*=\s*true/m.test(readFileSync(npmrc, "utf8"))) {
    findings.push({
      level: "info",
      title: "Your .npmrc sets legacy-peer-deps=true, which turns off peer checks for every package. With the overrides below you can remove it.",
    });
  }
  if (plan.overrides.length && project.pm === "npm") {
    findings.push({
      level: "info",
      title: "Without overrides, `npm ci` and fresh installs fail with ERESOLVE, even if your local upgrade only warned.",
    });
  }
  if (plan.overrides.length && project.pm === "pnpm") {
    findings.push({ level: "info", title: "pnpm only warns about peer mismatches by default; the rule just silences the warning." });
  }

  // --- runtime crash predictions ---------------------------------------------
  const alreadyWrapped = /\bfixup(Config|Plugin)Rules\b/.test(configText);
  if (project.direct["eslint-plugin-react"] && REACT_DETECT.test(configText) && !alreadyWrapped) {
    plan.wrapPredicted = true;
    plan.wrapReason = 'eslint-plugin-react with `settings.react.version: "detect"` crashes on ESLint 10 (context.getFilename is not a function)';
    findings.push({
      level: "fix",
      title: 'Will crash on ESLint 10: react `version: "detect"` → wrap the config export in fixupConfigRules (@eslint/compat)',
      detail: ["It calls context.getFilename(), which ESLint 10 removed; @eslint/compat adds it back.  ·  Issue: https://github.com/jsx-eslint/eslint-plugin-react/issues/4018"],
    });
  }
  if (alreadyWrapped) {
    findings.push({ level: "ok", title: "Config already uses @eslint/compat fixup helpers" });
  }

  // --- adjacent breakage worth flagging -----------------------------------
  const ts = installedPackage(project.root, "typescript")?.version;
  const tsParser = installedPackage(project.root, "@typescript-eslint/parser");
  const tsPeer = tsParser?.peerDependencies?.typescript;
  if (ts && tsParser && tsPeer && !semver.satisfies(ts, tsPeer)) {
    findings.push({
      level: "warn",
      title: `typescript ${ts} is outside typescript-eslint's supported range (${tsPeer})`,
      detail: ["Not caused by ESLint 10 and not fixed by this tool. See typescript-eslint/typescript-eslint#10940."],
    });
  }
  if (isYarnBerry(project) && plan.overrides.length) {
    findings.push({ level: "info", title: "Yarn Berry detected: peer warnings can be silenced with `packageExtensions` if you want." });
  }

  const healthy = !blocked && onTarget && !findings.some((f) => f.level === "fix");
  return { findings, plan, blocked, healthy };
}

/** Has a previous run (or the user) already allowed this package's eslint peer? */
function overrideApplied(project: Project, name: string): boolean {
  if (project.pm === "npm") {
    const o = project.pkg.overrides?.[name];
    return !!o && typeof o === "object" && "eslint" in o;
  }
  if (project.pm === "pnpm") {
    const key = `${name}>eslint`;
    if (project.pkg.pnpm?.peerDependencyRules?.allowedVersions?.[key]) return true;
    const ws = join(project.root, "pnpm-workspace.yaml");
    return existsSync(ws) && readFileSync(ws, "utf8").includes(key);
  }
  return false;
}

export function overrideMechanism(project: Project): string {
  switch (project.pm) {
    case "npm":
      return 'npm "overrides"';
    case "pnpm":
      return "pnpm peerDependencyRules";
    default:
      return "nothing (only a warning)";
  }
}
