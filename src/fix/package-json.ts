import type { FixPlan } from "../doctor.js";
import type { PackageJson, PackageManager } from "../project.js";
import { TARGET_MAJOR } from "../knowledge.js";

const sections = ["dependencies", "devDependencies"] as const;

/**
 * Return the edited package.json text. Preserves key order and the file's
 * indentation; only touches the ranges and override entries in the plan.
 */
export function editPackageJson(
  text: string,
  plan: FixPlan,
  pm: PackageManager,
  extraDevDeps: Record<string, string> = {},
): string {
  const pkg = JSON.parse(text) as PackageJson;

  for (const [name, range] of Object.entries(plan.ranges)) {
    for (const s of sections) if (pkg[s]?.[name]) pkg[s]![name] = range;
  }
  for (const [name, range] of Object.entries(extraDevDeps)) {
    if (!pkg.dependencies?.[name] && !pkg.devDependencies?.[name]) {
      pkg.devDependencies = sortKeys({ ...pkg.devDependencies, [name]: range });
    }
  }

  if (plan.overrides.length) {
    if (pm === "npm") {
      // `$eslint` = "whatever range the root declares for eslint" (must be a direct dep, which doctor ensures).
      const overrides = (pkg.overrides ??= {}) as Record<string, unknown>;
      for (const name of plan.overrides) {
        const cur = overrides[name];
        if (typeof cur === "string") overrides[name] = { ".": cur, eslint: "$eslint" };
        else overrides[name] = { ...(cur as object | undefined), eslint: "$eslint" };
      }
    } else if (pm === "pnpm") {
      const pnpm = (pkg.pnpm ??= {});
      const rules = (pnpm.peerDependencyRules ??= {});
      const allowed = (rules.allowedVersions ??= {});
      for (const name of plan.overrides) allowed[`${name}>eslint`] = String(TARGET_MAJOR);
    }
    // yarn / bun: peer mismatches are warnings only — nothing to write.
  }

  const indent = /^(\s+)"/m.exec(text)?.[1] ?? "  ";
  return JSON.stringify(pkg, null, indent) + (text.endsWith("\n") ? "\n" : "");
}

function sortKeys(o: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
}
