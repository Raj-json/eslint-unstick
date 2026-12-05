import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

export interface PackageJson {
  name?: string;
  type?: string;
  packageManager?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  overrides?: Record<string, unknown>;
  pnpm?: Record<string, any>;
  [key: string]: unknown;
}

export interface Project {
  root: string;
  pkgPath: string;
  pkgText: string;
  pkg: PackageJson;
  pm: PackageManager;
  /** Version pinned via the `packageManager` field, if any. */
  pmVersion?: string;
  lockfile?: string;
  /** Flat config file name (relative to root), if found. */
  configFile?: string;
  /** Legacy .eslintrc* files (ESLint 10 cannot load these). */
  legacyConfigFiles: string[];
  /** Direct dependencies (deps + devDeps) with their declared ranges. */
  direct: Record<string, string>;
}

export const FLAT_CONFIG_NAMES = [
  "eslint.config.js",
  "eslint.config.mjs",
  "eslint.config.cjs",
  "eslint.config.ts",
  "eslint.config.mts",
  "eslint.config.cts",
];

const LEGACY_CONFIG_NAMES = [
  ".eslintrc",
  ".eslintrc.js",
  ".eslintrc.cjs",
  ".eslintrc.yaml",
  ".eslintrc.yml",
  ".eslintrc.json",
];

const LOCKFILES: [string, PackageManager][] = [
  ["package-lock.json", "npm"],
  ["npm-shrinkwrap.json", "npm"],
  ["pnpm-lock.yaml", "pnpm"],
  ["yarn.lock", "yarn"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
];

export function loadProject(root: string): Project {
  const pkgPath = join(root, "package.json");
  if (!existsSync(pkgPath)) {
    throw new Error(`No package.json in ${root}. Run eslint-unstick from your project root.`);
  }
  const pkgText = readFileSync(pkgPath, "utf8");
  const pkg = JSON.parse(pkgText) as PackageJson;

  let pm: PackageManager | undefined;
  let pmVersion: string | undefined;
  const m = /^(npm|pnpm|yarn|bun)@([^+\s]+)/.exec(pkg.packageManager ?? "");
  if (m) {
    pm = m[1] as PackageManager;
    pmVersion = m[2];
  }
  let lockfile: string | undefined;
  for (const [file, owner] of LOCKFILES) {
    if (existsSync(join(root, file)) && (!pm || pm === owner)) {
      lockfile = file;
      pm ??= owner;
      break;
    }
  }
  pm ??= "npm";

  const legacyConfigFiles = LEGACY_CONFIG_NAMES.filter((f) => existsSync(join(root, f)));
  if (pkg.eslintConfig) legacyConfigFiles.push("package.json#eslintConfig");

  return {
    root,
    pkgPath,
    pkgText,
    pkg,
    pm,
    pmVersion,
    lockfile,
    configFile: FLAT_CONFIG_NAMES.find((f) => existsSync(join(root, f))),
    legacyConfigFiles,
    direct: { ...pkg.dependencies, ...pkg.devDependencies },
  };
}

/** package.json of an installed package, resolved from the project root. */
export function installedPackage(root: string, name: string): PackageJson & { version: string } | undefined {
  const p = join(root, "node_modules", name, "package.json");
  if (!existsSync(p)) return undefined;
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return undefined;
  }
}

export function isYarnBerry(project: Project): boolean {
  if (project.pm !== "yarn") return false;
  if (project.pmVersion) return !project.pmVersion.startsWith("1.");
  return existsSync(join(project.root, ".yarnrc.yml"));
}
