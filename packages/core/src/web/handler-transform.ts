import type { Identifier, Node, Program } from "acorn";
import { parse } from "acorn";
import MagicString from "magic-string";
import type { Parent } from "./module-transform.ts";
import { isReference, walkScopes } from "./module-transform.ts";
import { syntaxFailure } from "./syntax-error.ts";

export type HandlerTransform =
  | { code: string; mappings: Array<Array<Array<number>>> }
  | { error: string; line: number; column: number };

export const SCOPE = "__sn_scope";

const READ = 0;
const CALL = 1;
const TYPEOF = 2;
const WRITE = 3;

function isShorthand(node: Node | undefined): boolean {
  return node?.type === "Property" && (node as Parent).shorthand === true;
}

function isWritten(id: Identifier, parent: Parent): boolean {
  switch (parent.type) {
    case "AssignmentExpression": {
      return parent.operator === "=" && parent.left === id;
    }
    case "AssignmentPattern":
    case "ForInStatement":
    case "ForOfStatement": {
      return parent.left === id;
    }
    case "ArrayPattern":
    case "RestElement": {
      return true;
    }
    default: {
      return false;
    }
  }
}

function modeOf(id: Identifier, parent: Parent, isTarget: boolean): number {
  if (parent.type === "UnaryExpression" && parent.operator === "typeof")
    return TYPEOF;
  if (
    (parent.type === "CallExpression" && parent.callee === id) ||
    (parent.type === "TaggedTemplateExpression" && parent.tag === id)
  )
    return CALL;
  return isTarget || isWritten(id, parent) ? WRITE : READ;
}

export function transformHandler(
  name: string,
  parameters: Array<string>,
  body: string,
): HandlerTransform {
  let program: Program;
  try {
    program = parse(body, {
      ecmaVersion: "latest",
      sourceType: "script",
      allowReturnOutsideFunction: true,
    });
  } catch {
    const failure = syntaxFailure(body, false);
    return {
      error: failure?.message ?? "Unexpected token",
      line: failure?.line ?? 1,
      column: failure?.column ?? 1,
    };
  }
  const s = new MagicString(body);
  const { identifiers, isShadowed, inPattern } = walkScopes(
    program,
    parameters,
  );
  for (const [id, stack] of identifiers) {
    const parent = stack[0] as Parent;
    if (isShadowed(id.name, stack) || !isReference(id, parent, new WeakSet()))
      continue;
    const owner = stack[1];
    const isKeyed =
      isShorthand(parent) ||
      (parent.type === "AssignmentPattern" && isShorthand(owner));
    const isTarget =
      inPattern.has(parent) ||
      (isKeyed && owner != null && inPattern.has(owner));
    const mode = modeOf(id, parent, isTarget);
    const access = `${SCOPE}(${JSON.stringify(id.name)},${mode}).${id.name}`;
    const reference = parent.type === "NewExpression" ? `(${access})` : access;
    s.overwrite(
      id.start,
      id.end,
      isKeyed ? `${id.name}:${reference}` : reference,
      { storeName: true },
    );
  }
  s.prepend(
    `(function(${SCOPE}){return function ${name}(${parameters.join(", ")}){\n`,
  ).append("\n}})");
  return {
    code: s.toString(),
    mappings: s.generateDecodedMap({ hires: "boundary" }).mappings,
  };
}
