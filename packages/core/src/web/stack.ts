import { looksNative } from "./idl.ts";

const NATIVE_CALL = /^\s+at (?:call|apply) \(native\)$/;

type Capture = (target: object, constructor?: unknown) => void;

export function withoutNativeCalls(stack: string): string {
  return stack
    .split("\n")
    .filter((line) => !NATIVE_CALL.test(line))
    .join("\n");
}

function wrapStack(owner: object): void {
  const descriptor = Object.getOwnPropertyDescriptor(owner, "stack");
  if (descriptor == null) return;
  const get: unknown = Reflect.get(descriptor, "get");
  if (typeof get !== "function") return;
  Object.defineProperty(owner, "stack", {
    ...descriptor,
    get(this: unknown): unknown {
      const stack: unknown = Reflect.apply(get, this, []);
      return typeof stack === "string" ? withoutNativeCalls(stack) : stack;
    },
  });
}

export function installStackFrames(ErrorClass: { prototype: object }): void {
  wrapStack(ErrorClass.prototype);
  const capture: unknown = Reflect.get(ErrorClass, "captureStackTrace");
  if (typeof capture !== "function") return;
  function captureStackTrace(target: object, constructor?: unknown): void {
    Reflect.apply(capture as Capture, ErrorClass, [
      target,
      constructor ?? captureStackTrace,
    ]);
    wrapStack(target);
  }
  Object.defineProperty(ErrorClass, "captureStackTrace", {
    configurable: true,
    writable: true,
    value: captureStackTrace,
  });
  looksNative(captureStackTrace, "captureStackTrace");
}
