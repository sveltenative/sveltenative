import type { Node, Pattern, Program, Statement } from "acorn";
import { parse } from "acorn";

export type ScriptAnalysis = {
  lexical: Array<[name: string, isConst: boolean]>;
  vars: Array<string>;
  imports: Array<number>;
  insert: number | null;
};

const LINE_BREAK = /[\n\r\u{2028}\u{2029}]/u;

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

function varsOf(node: Node | null | undefined, out: Array<string>): void {
  if (node == null) return;
  const statement = node as Statement;
  switch (statement.type) {
    case "VariableDeclaration": {
      if (statement.kind === "var")
        for (const declaration of statement.declarations)
          namesOf(declaration.id, out);
      break;
    }
    case "BlockStatement": {
      for (const child of statement.body) varsOf(child, out);
      break;
    }
    case "IfStatement": {
      varsOf(statement.consequent, out);
      varsOf(statement.alternate, out);
      break;
    }
    case "ForStatement": {
      varsOf(statement.init, out);
      varsOf(statement.body, out);
      break;
    }
    case "ForInStatement":
    case "ForOfStatement": {
      varsOf(statement.left, out);
      varsOf(statement.body, out);
      break;
    }
    case "WhileStatement":
    case "DoWhileStatement":
    case "LabeledStatement":
    case "WithStatement": {
      varsOf(statement.body, out);
      break;
    }
    case "TryStatement": {
      varsOf(statement.block, out);
      varsOf(statement.handler?.body, out);
      varsOf(statement.finalizer, out);
      break;
    }
    case "SwitchStatement": {
      for (const branch of statement.cases)
        for (const child of branch.consequent) varsOf(child, out);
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

function insertionOf(source: string, program: Program): number | null {
  let start = source.startsWith("#!") ? source.search(LINE_BREAK) + 1 : 0;
  if (start === 0 && source.startsWith("#!")) return null;
  let first: Node | undefined;
  for (const statement of program.body) {
    if (statement.type === "ExpressionStatement" && "directive" in statement) {
      start = statement.end;
      continue;
    }
    first = statement;
    break;
  }
  if (first == null) return null;
  return LINE_BREAK.test(source.slice(start, first.start)) ? start : null;
}

export function analyzeScript(source: string): ScriptAnalysis | null {
  let program: Program;
  try {
    program = parse(source, { ecmaVersion: "latest", sourceType: "script" });
  } catch {
    return null;
  }
  const lexical: Array<[string, boolean]> = [];
  const vars: Array<string> = [];
  for (const statement of program.body) {
    if (statement.type === "ClassDeclaration")
      lexical.push([statement.id.name, false]);
    else if (statement.type === "FunctionDeclaration")
      vars.push(statement.id.name);
    else if (
      statement.type === "VariableDeclaration" &&
      statement.kind !== "var"
    ) {
      const names: Array<string> = [];
      for (const declaration of statement.declarations)
        namesOf(declaration.id, names);
      for (const name of names)
        lexical.push([name, statement.kind === "const"]);
    } else varsOf(statement, vars);
  }
  return {
    lexical,
    vars,
    imports: dynamicImports(program),
    insert: lexical.length > 0 ? insertionOf(source, program) : null,
  };
}
