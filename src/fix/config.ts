import { generateCode, parseModule } from "magicast";

export const WRAPPER = "fixupConfigRules";
export const WRAPPER_PKG = "@eslint/compat";

export interface WrapResult {
  changed: boolean;
  code: string;
  /** Why nothing changed (already wrapped / export not found). */
  reason?: string;
}

/**
 * Wrap the flat config's export in fixupConfigRules(...) from @eslint/compat.
 *
 * Wrapping the single export (instead of each plugin reference) is deliberate:
 * shareable configs such as `react.configs.flat.recommended` embed the raw
 * plugin object, and ESLint rejects two different objects under one plugin
 * name. fixupConfigRules rewrites every config's `plugins` with a cached
 * wrapper, so identity stays consistent across all of them.
 *
 * Handles `export default <expr>` and `module.exports = <expr>`, in JS or TS.
 * Formatting of untouched code is preserved (recast).
 */
export function wrapConfig(source: string): WrapResult {
  const mod = parseModule(source);
  const program = mod.$ast as any;
  const body: any[] = program.body;

  let target: { holder: any; key: string } | undefined;
  let cjs = false;
  for (const stmt of body) {
    if (stmt.type === "ExportDefaultDeclaration" && isExpression(stmt.declaration)) {
      target = { holder: stmt, key: "declaration" };
    } else if (
      stmt.type === "ExpressionStatement" &&
      stmt.expression.type === "AssignmentExpression" &&
      isModuleExports(stmt.expression.left)
    ) {
      target = { holder: stmt.expression, key: "right" };
      cjs = true;
    }
  }
  if (!target) {
    return { changed: false, code: source, reason: "Could not find `export default …` or `module.exports = …` in the config." };
  }

  const exported = target.holder[target.key];
  if (unwrapTs(exported).type === "CallExpression" && unwrapTs(exported).callee?.name === WRAPPER) {
    return { changed: false, code: source, reason: `Config export is already wrapped in ${WRAPPER}().` };
  }

  target.holder[target.key] = {
    type: "CallExpression",
    callee: { type: "Identifier", name: WRAPPER },
    arguments: [exported],
  };

  // The new import/require is inserted as text, not spliced into the AST:
  // recast reprints neighbouring statements on splice (e.g. `"use strict";;`).
  const insert = cjs ? requireInsertion(program, source) : importInsertion(body);
  let code = generateCode(mod).code;
  if (source.endsWith("\n") && !code.endsWith("\n")) code += "\n";
  if (!insert) return { changed: true, code };
  const lines = code.split("\n");
  lines.splice(insert.afterLine, 0, insert.text);
  return { changed: true, code: lines.join("\n") };
}

function isExpression(node: any): boolean {
  return node && !/Declaration$/.test(node.type);
}

function isModuleExports(node: any): boolean {
  return (
    node.type === "MemberExpression" &&
    node.object.type === "Identifier" &&
    node.object.name === "module" &&
    (node.property.name === "exports" || node.property.value === "exports")
  );
}

/** Look through `x as T`, `x satisfies T`, `(x)`. */
function unwrapTs(node: any): any {
  while (node && ["TSAsExpression", "TSSatisfiesExpression", "ParenthesizedExpression", "TSNonNullExpression"].includes(node.type)) {
    node = node.expression;
  }
  return node;
}

interface Insertion {
  /** 1-based line after which to insert (0 = top of file). */
  afterLine: number;
  text: string;
}

/** Add `fixupConfigRules` to an existing @eslint/compat import (AST edit), or return a new import line to insert. */
function importInsertion(body: any[]): Insertion | undefined {
  const existing = body.find((s) => s.type === "ImportDeclaration" && s.source.value === WRAPPER_PKG && s.importKind !== "type");
  if (existing) {
    const has = existing.specifiers.some((sp: any) => sp.type === "ImportSpecifier" && sp.local.name === WRAPPER);
    if (!has) {
      existing.specifiers.push({
        type: "ImportSpecifier",
        imported: { type: "Identifier", name: WRAPPER },
        local: { type: "Identifier", name: WRAPPER },
      });
    }
    return undefined;
  }
  const imports = body.filter((s) => s.type === "ImportDeclaration");
  const afterLine = imports.length ? imports[imports.length - 1].loc.end.line : 0;
  return { afterLine, text: `import { ${WRAPPER} } from "${WRAPPER_PKG}";` };
}

function requireInsertion(program: any, source: string): Insertion | undefined {
  if (new RegExp(`\\b${WRAPPER}\\b[^\\n]*require\\(["']${WRAPPER_PKG}["']\\)`).test(source)) return undefined;
  // After the last top-level `const x = require(...)`; else after "use strict"; else top.
  let afterLine = 0;
  for (const s of program.body) {
    if (s.type === "VariableDeclaration" && JSON.stringify(s.declarations?.[0]?.init ?? null).includes('"name":"require"')) {
      afterLine = s.loc.end.line;
    }
  }
  if (!afterLine && program.directives?.length) afterLine = program.directives[program.directives.length - 1].loc.end.line;
  return { afterLine, text: `const { ${WRAPPER} } = require("${WRAPPER_PKG}");` };
}
