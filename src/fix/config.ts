import { parse } from "@babel/parser";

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
 * The AST is only used to find positions. Every change is a plain-text
 * insertion into the original source, so indentation (tabs or spaces),
 * comments and formatting elsewhere are untouched: the diff is exactly the
 * wrapper plus one import line.
 *
 * Handles `export default <expr>` and `module.exports = <expr>`, in JS or TS.
 */
export function wrapConfig(source: string): WrapResult {
  // Positions only: we never reprint code. `typescript` also covers plain JS configs.
  const program = parse(source, { sourceType: "module", plugins: ["typescript"] }).program as any;
  const body: any[] = program.body;
  const offset = offsets(source);

  let exported: any;
  let cjs = false;
  for (const stmt of body) {
    if (stmt.type === "ExportDefaultDeclaration" && isExpression(stmt.declaration)) {
      exported = stmt.declaration;
    } else if (
      stmt.type === "ExpressionStatement" &&
      stmt.expression.type === "AssignmentExpression" &&
      isModuleExports(stmt.expression.left)
    ) {
      exported = stmt.expression.right;
      cjs = true;
    }
  }
  if (!exported) {
    return { changed: false, code: source, reason: "Could not find `export default …` or `module.exports = …` in the config." };
  }
  const inner = unwrapTs(exported);
  if (inner.type === "CallExpression" && inner.callee?.name === WRAPPER) {
    return { changed: false, code: source, reason: `Config export is already wrapped in ${WRAPPER}().` };
  }

  const edits: { at: number; text: string }[] = [
    { at: start(exported, offset), text: `${WRAPPER}(` },
    { at: end(exported, offset), text: ")" },
  ];
  const importEdit = cjs ? requireEdit(program, source, offset) : importEditFor(body, source, offset);
  if (importEdit) edits.push(importEdit);

  // Apply from the end so earlier offsets stay valid.
  let code = source;
  for (const e of edits.sort((a, b) => b.at - a.at)) code = code.slice(0, e.at) + e.text + code.slice(e.at);
  return { changed: true, code };
}

type Pos = { line: number; column: number };

/** Node start/end as string offsets: babel's `start`/`end`, else computed from `loc` (recast may null either). */
const start = (n: any, offset: (p: Pos) => number): number => n.start ?? offset(n.loc.start);
const end = (n: any, offset: (p: Pos) => number): number => n.end ?? offset(n.loc.end);

/** Text inserted at the start of the line that follows string offset `after`. */
function afterLineOf(source: string, after: number, text: string): { at: number; text: string } {
  const nl = source.indexOf("\n", after);
  return nl === -1 ? { at: source.length, text: `\n${text}` } : { at: nl + 1, text: `${text}\n` };
}

/** Map babel {line (1-based), column (0-based)} to a string offset. */
function offsets(source: string): (p: Pos) => number {
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === "\n") starts.push(i + 1);
  return (p) => starts[p.line - 1] + p.column;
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

function importEditFor(body: any[], source: string, offset: (p: Pos) => number) {
  const existing = body.find(
    (s) =>
      s.type === "ImportDeclaration" &&
      s.source.value === WRAPPER_PKG &&
      s.importKind !== "type" &&
      s.specifiers.some((sp: any) => sp.type === "ImportSpecifier"),
  );
  if (existing) {
    if (existing.specifiers.some((sp: any) => sp.type === "ImportSpecifier" && sp.local.name === WRAPPER)) return undefined;
    const named = existing.specifiers.filter((sp: any) => sp.type === "ImportSpecifier");
    return { at: end(named[named.length - 1], offset), text: `, ${WRAPPER}` };
  }
  const imports = body.filter((s) => s.type === "ImportDeclaration");
  const text = `import { ${WRAPPER} } from "${WRAPPER_PKG}";`;
  return imports.length ? afterLineOf(source, end(imports[imports.length - 1], offset), text) : { at: 0, text: `${text}\n` };
}

function requireEdit(program: any, source: string, offset: (p: Pos) => number) {
  if (new RegExp(`\\b${WRAPPER}\\b[^\\n]*require\\(["']${WRAPPER_PKG}["']\\)`).test(source)) return undefined;
  // After the last top-level `const x = require(...)`; else after "use strict"; else top.
  let after = -1;
  for (const s of program.body) {
    if (s.type === "VariableDeclaration" && JSON.stringify(s.declarations?.[0]?.init ?? null).includes('"name":"require"')) {
      after = end(s, offset);
    }
  }
  if (after < 0 && program.directives?.length) after = end(program.directives[program.directives.length - 1], offset);
  const text = `const { ${WRAPPER} } = require("${WRAPPER_PKG}");`;
  return after < 0 ? { at: 0, text: `${text}\n` } : afterLineOf(source, after, text);
}
