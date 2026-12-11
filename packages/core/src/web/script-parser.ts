import type { Node, Pattern, Program } from "acorn";
import { parse } from "acorn";

export type ScriptAnalysis = { lexical: Array<string>; imports: Array<number> };

function namesOf(pattern: Pattern | null, out: Array<string>): void {
  if (pattern == null) return;
  switch (pattern.type) {
    case "Identifier": {
      out.push(pattern.name);
      break;
    }
    case "ObjectPattern": {
      for (const property of pattern.properties)
        namesOf(
          property.type === "RestElement" ? property.argument : property.value,
          out,
        );
      break;
    }
    case "ArrayPattern": {
      for (const element of pattern.elements) namesOf(element, out);
      break;
    }
    case "AssignmentPattern": {
      namesOf(pattern.left, out);
      break;
    }
    case "RestElement": {
      namesOf(pattern.argument, out);
      break;
    }
    default:
  }
}

const NODE_FIELDS = new Set(["type", "start", "end", "loc"]);

export function childrenOf(node: Node): Array<Node> {
  const out: Array<Node> = [];
  for (const [key, value] of Object.entries(node)) {
    if (NODE_FIELDS.has(key)) continue;
    if (Array.isArray(value)) {
      for (const item of value as Array<unknown>)
        if (item != null && typeof item === "object" && "type" in item)
          out.push(item as Node);
    } else if (value != null && typeof value === "object" && "type" in value)
      out.push(value as Node);
  }
  return out;
}

function dynamicImports(program: Program): Array<number> {
  const out: Array<number> = [];
  const pending: Array<Node> = [program];
  while (pending.length > 0) {
    const node = pending.pop();
    if (node == null) continue;
    if (node.type === "ImportExpression") out.push(node.start);
    pending.push(...childrenOf(node));
  }
  return out;
}

export function analyzeScript(source: string): ScriptAnalysis | null {
  let program: Program;
  try {
    program = parse(source, { ecmaVersion: "latest", sourceType: "script" });
  } catch {
    return null;
  }
  const lexical: Array<string> = [];
  for (const statement of program.body) {
    if (statement.type === "ClassDeclaration") lexical.push(statement.id.name);
    else if (
      statement.type === "VariableDeclaration" &&
      statement.kind !== "var"
    )
      for (const declaration of statement.declarations)
        namesOf(declaration.id, lexical);
  }
  return { lexical, imports: dynamicImports(program) };
}
