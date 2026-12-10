const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage: (message: unknown) => void;
};

scope.onmessage = (event) => {
  const { name, source } = event.data as { name: string; source: string };
  const evaluate = Reflect.get(globalThis, "eval") as (code: string) => unknown;
  const probes = evaluate(`({ ${source} })`) as Record<
    string,
    () => Promise<unknown>
  >;
  void probes[name]?.().then((result) => {
    scope.postMessage(result);
  });
};
