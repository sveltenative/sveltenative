type Listener = (detail: unknown) => void;
type Post = (name: string, member: string, args: Array<unknown>) => void;

const RELAYED = new Set(["sn.sockets", "sn.uploads"]);
const state: { post: Post | null } = { post: null };
const listeners = new Map<string, Map<string, Set<Listener>>>();

export function setRelay(post: Post): void {
  state.post = post;
}

export function relayModule(name: string): object {
  const events = new Map<string, Set<Listener>>();
  listeners.set(name, events);
  return new Proxy(
    {},
    {
      get: (_, member) => {
        if (member === "supported")
          return state.post != null && RELAYED.has(name);
        if (member === "on")
          return (event: string, listener: Listener) => {
            const set = events.get(event) ?? new Set<Listener>();
            set.add(listener);
            events.set(event, set);
            return () => set.delete(listener);
          };
        return typeof member === "string"
          ? (...args: Array<unknown>) => {
              state.post?.(name, member, args);
            }
          : undefined;
      },
    },
  );
}

export function relayEvent(name: string, event: string, detail: unknown): void {
  const found = listeners.get(name)?.get(event) ?? [];
  for (const listener of found) listener(detail);
}
