type Level = "debug" | "error" | "info" | "log" | "warn";
type Printer = (...data: Array<unknown>) => void;
type Printers = Record<Level, Printer>;

const LEVELS: Array<Level> = ["debug", "error", "info", "log", "warn"];

const CONTEXT_ORDER = [
  "dir",
  "dirxml",
  "table",
  "groupEnd",
  "clear",
  "count",
  "countReset",
  "profile",
  "profileEnd",
  ...LEVELS,
  "trace",
  "group",
  "groupCollapsed",
  "time",
  "timeLog",
  "timeEnd",
  "timeStamp",
  "assert",
];

const INTEGER = /^\s*[+-]?\d+/;
const FLOAT = /^\s*[+-]?(?:Infinity|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/i;

function preview(value: unknown): string {
  if (typeof value !== "object" || value === null) return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

function numeric(value: unknown, pattern: RegExp): string {
  if (typeof value === "symbol") return "NaN";
  const match = pattern.exec(String(value));
  return match == null ? "NaN" : String(Number(match[0]));
}

function specifier(type: string, value: unknown): string {
  if (type === "c") return "";
  if (type === "d" || type === "i") return numeric(value, INTEGER);
  if (type === "f") return numeric(value, FLOAT);
  if (type === "s" && (typeof value !== "object" || value === null))
    return String(value);
  return preview(value);
}

function format(data: Array<unknown>): Array<unknown> {
  const [first, ...rest] = data;
  if (typeof first !== "string" || !first.includes("%")) return data;
  let out = "";
  let at = 0;
  while (at < first.length) {
    const next = first[at + 1] ?? "";
    if (next === "" || first[at] !== "%") {
      out += first[at];
      at += 1;
      continue;
    }
    at += 2;
    if (next === "%") out += "%";
    else if (rest.length === 0 || !"sdifoOc".includes(next)) out += `%${next}`;
    else out += specifier(next, rest.shift());
  }
  return [out, ...rest];
}

function labelOf(label: unknown): string {
  if (typeof label === "symbol")
    throw new TypeError("Cannot convert a Symbol value to a string");
  return String(label);
}

function failure(message: string): Error {
  return new Error(message);
}

const noop = (): void => {};

function named<T extends object>(methods: T): T {
  for (const [name, method] of Object.entries(methods))
    Object.defineProperty(method, "name", { value: name });
  return methods;
}

function methods(print: Printers): Record<string, unknown> {
  const counts = new Map<string, number>();
  const timers = new Map<string, number>();
  let depth = 0;
  const logger = (level: Level, data: Array<unknown>): void => {
    if (data.length === 0) return;
    const line = format(data);
    if (depth > 0) {
      const indent = "  ".repeat(depth);
      if (typeof line[0] === "string") line[0] = `${indent}${line[0]}`;
      else line.unshift(indent.slice(1));
    }
    print[level](...line);
  };
  const elapsed = (
    label: string,
    data: Array<unknown>,
    isEnd: boolean,
  ): void => {
    const start = timers.get(label);
    if (start == null) {
      logger("warn", [`Timer '${label}' does not exist`]);
      return;
    }
    if (isEnd) timers.delete(label);
    logger("info", [`${label}: ${performance.now() - start} ms`, ...data]);
  };
  const group = (data: Array<unknown>, name: string): void => {
    logger("log", data.length === 0 ? [`console.${name}`] : data);
    depth += 1;
  };
  return named({
    debug: (...data: Array<unknown>) => logger("debug", data),
    error: (...data: Array<unknown>) => logger("error", data),
    info: (...data: Array<unknown>) => logger("info", data),
    log: (...data: Array<unknown>) => logger("log", data),
    warn: (...data: Array<unknown>) => logger("warn", data),
    dir: (...data: Array<unknown>) => logger("log", data.slice(0, 1)),
    dirxml: (...data: Array<unknown>) => logger("log", data),
    table: (...data: Array<unknown>) => logger("log", data.slice(0, 1)),
    trace: (...data: Array<unknown>) => {
      const stack = (new Error("trace").stack ?? "").split("\n").slice(2);
      const label = data.length === 0 ? ["console.trace"] : format(data);
      logger("log", [
        ...label,
        ...(stack.length === 0 ? [] : [`\n${stack.join("\n")}`]),
      ]);
    },
    group: (...data: Array<unknown>) => group(data, "group"),
    groupCollapsed: (...data: Array<unknown>) => group(data, "groupCollapsed"),
    groupEnd: () => {
      if (depth > 0) depth -= 1;
    },
    clear: () => {},
    count: (label: unknown = "default") => {
      const key = labelOf(label);
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      logger("info", [`${key}: ${count}`]);
    },
    countReset: (label: unknown = "default") => {
      const key = labelOf(label);
      if (counts.has(key)) counts.set(key, 0);
      else logger("warn", [`Count for '${key}' does not exist`]);
    },
    assert: (...data: Array<unknown>) => {
      const isTrue = Boolean(data.shift());
      if (isTrue) return;
      if (typeof data[0] === "string") data[0] = `Assertion failed: ${data[0]}`;
      else data.unshift("Assertion failed");
      logger("error", data);
    },
    profile: () => {},
    profileEnd: () => {},
    time: (label: unknown = "default") => {
      const key = labelOf(label);
      if (timers.has(key)) logger("warn", [`Timer '${key}' already exists`]);
      else timers.set(key, performance.now());
    },
    timeLog: (label: unknown = "default", ...data: Array<unknown>) =>
      elapsed(labelOf(label), data, false),
    timeEnd: (label: unknown = "default") => elapsed(labelOf(label), [], true),
    timeStamp: () => {},
  });
}

const tasks = new WeakSet<object>();

const taskMethods: {
  run: (this: unknown, ...args: Array<unknown>) => unknown;
} = {
  run(this: unknown, ...args: Array<unknown>): unknown {
    if (typeof this !== "object" || this === null || !tasks.has(this))
      throw new TypeError("Illegal invocation");
    const [callback] = args;
    if (typeof callback !== "function")
      throw failure("First argument must be a function.");
    return (callback as () => unknown)();
  },
};
Object.defineProperty(taskMethods.run, "name", { value: "run" });

const taskPrototype = Object.create(Object.prototype, {
  constructor: {
    value: named({ "": () => {} })[""],
    writable: true,
    configurable: true,
  },
}) as object;

function createTask(name: unknown): object {
  if (typeof name !== "string" || name === "")
    throw failure("First argument must be a non-empty string.");
  const task = Object.create(taskPrototype) as object;
  tasks.add(task);
  return Object.defineProperty(task, "run", {
    value: taskMethods.run,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

const created = new WeakSet<object>();

export function createConsole(print: Printers): object {
  const target = Object.create(
    Object.create(Object.prototype) as object,
  ) as Record<string, unknown>;
  created.add(target);
  Object.assign(target, methods(print));
  Object.assign(
    target,
    named({
      context: (_name?: unknown) => {
        const all = methods(print);
        const context = Object.create(
          Object.create(Object.prototype) as object,
        ) as Record<string, unknown>;
        for (const key of CONTEXT_ORDER) context[key] = all[key];
        return context;
      },
      createTask: (...args: Array<unknown>) => createTask(args[0]),
    }),
  );
  Object.defineProperty(target, Symbol.toStringTag, {
    value: "console",
    configurable: true,
  });
  return target;
}

export function exposeMemory(target: unknown): void {
  if (typeof target !== "object" || target === null || !created.has(target))
    return;
  Object.defineProperty(target, "memory", {
    get: named({ "": (): unknown => Reflect.get(performance, "memory") })[""],
    set: named({ "": (_value: unknown) => {} })[""],
    enumerable: true,
    configurable: true,
  });
}

export function installConsole(): void {
  const current: unknown = Reflect.get(globalThis, "console");
  const levels = (current ?? {}) as Partial<Record<string, unknown>>;
  if (typeof levels.assert === "function") return;
  const print = {} as Printers;
  for (const level of LEVELS) {
    const printer = levels[level];
    print[level] =
      typeof printer === "function"
        ? (...data) => {
            Reflect.apply(printer, current, data);
          }
        : noop;
  }
  Object.defineProperty(globalThis, "console", {
    value: createConsole(print),
    writable: true,
    configurable: true,
  });
}
