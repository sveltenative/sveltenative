declare module "@ungap/structured-clone/json" {
  export function parse(text: string): unknown;
  export function stringify(value: unknown): string;
}
