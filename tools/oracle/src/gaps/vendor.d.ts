declare module "css-tree" {
  export type SyntaxNode =
    | {
        type: "Group";
        terms: Array<SyntaxNode>;
        combinator: " " | "&&" | "||" | "|";
      }
    | {
        type: "Multiplier";
        comma: boolean;
        min: number;
        max: number;
        term: SyntaxNode;
      }
    | {
        type: "Type";
        name: string;
        opts: { type: "Range"; min: number | null; max: number | null } | null;
      }
    | { type: "Property"; name: string }
    | { type: "Keyword"; name: string }
    | { type: "AtKeyword"; name: string }
    | { type: "Function"; name: string }
    | { type: "String"; value: string }
    | { type: "Token"; value: string }
    | { type: "Comma" }
    | { type: "Boolean"; value: boolean };
  export const definitionSyntax: { parse: (source: string) => SyntaxNode };
}

declare module "webidl2" {
  export type Member = {
    type: string;
    name?: string;
    special?: string;
    extAttrs?: Array<{ name: string; rhs?: { type: string; value: unknown } }>;
  };
  export type Definition = {
    type: string;
    name: string;
    partial?: boolean;
    inheritance?: string | null;
    members?: Array<Member>;
    extAttrs?: Array<{ name: string; rhs?: { type: string; value: unknown } }>;
    target?: string;
    includes?: string;
  };
  export function parse(source: string): Array<Definition>;
}
