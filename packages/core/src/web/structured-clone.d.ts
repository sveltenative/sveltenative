declare module "@ungap/structured-clone" {
  export default function structuredClone<T>(
    value: T,
    options?: { json?: boolean; lossy?: boolean },
  ): T;
}

declare module "@ungap/structured-clone/json" {
  export function parse(text: string): unknown;
  export function stringify(value: unknown): string;
}
