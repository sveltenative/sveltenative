function quiet(): void {}

export function hermesGlobals(
  report: (error: unknown) => void,
  isStopped: () => boolean = () => false,
): Record<string, unknown> {
  const guarded =
    (callback: (...args: Array<unknown>) => void, args: Array<unknown>) =>
    (): void => {
      try {
        callback(...args);
      } catch (error) {
        report(error);
      }
    };
  const timer =
    (callback: (...args: Array<unknown>) => void, args: Array<unknown>) =>
    (): void => {
      if (!isStopped()) guarded(callback, args)();
    };
  return {
    console: {
      log: quiet,
      info: quiet,
      warn: quiet,
      error: quiet,
      debug: quiet,
    },
    setTimeout: (
      callback: (...args: Array<unknown>) => void,
      delay?: number,
      ...args: Array<unknown>
    ) => setTimeout(timer(callback, args), delay),
    clearTimeout,
    setInterval: (
      callback: (...args: Array<unknown>) => void,
      delay?: number,
      ...args: Array<unknown>
    ) => setInterval(timer(callback, args), delay),
    clearInterval,
    queueMicrotask: (callback: () => void) => {
      queueMicrotask(guarded(callback, []));
    },
    atob,
    btoa,
    TextEncoder,
    TextDecoder,
    performance: { now: () => performance.now() },
  };
}
