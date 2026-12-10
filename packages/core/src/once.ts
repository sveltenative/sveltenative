export function once<T>(create: () => T): () => T {
  let value: { current: T } | null = null;
  return () => (value ??= { current: create() }).current;
}
