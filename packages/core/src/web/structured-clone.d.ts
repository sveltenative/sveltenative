declare module "@ungap/structured-clone" {
  export default function structuredClone<T>(
    value: T,
    options?: { json?: boolean; lossy?: boolean },
  ): T;
}
