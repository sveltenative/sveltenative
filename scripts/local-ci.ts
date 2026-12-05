import { execFileSync, spawn } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";

type Step = {
  id?: string;
  name?: string;
  if?: string | boolean;
  uses?: string;
  run?: string;
  shell?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
  "working-directory"?: string;
};

type Job = {
  "runs-on"?: string;
  if?: string | boolean;
  "timeout-minutes"?: number;
  env?: Record<string, string>;
  outputs?: Record<string, string>;
  strategy?: { matrix?: Record<string, unknown> };
  steps?: Array<Step>;
};

type Context = Record<string, unknown>;

type State = {
  env: Record<string, string>;
  path: Array<string>;
  log: number;
  deadline: number;
  failed?: string;
};

const [workspace = "", logs = "", githubJson = ""] = process.argv.slice(2);
if (workspace === "" || logs === "" || githubJson === "")
  throw new TypeError(
    "Usage: node scripts/local-ci.ts <workspace> <logs> <github context JSON>",
  );
const hostedActions = [
  "actions/checkout@",
  "actions/setup-node@",
  "actions/upload-artifact@",
  "actions/cache/restore@",
  "actions/cache/save@",
  "pnpm/action-setup@",
];
const passedEnv = [
  "DEVELOPER_DIR",
  "HOME",
  "LANG",
  "LOGNAME",
  "PNPM_HOME",
  "PW_TEST_CONNECT_WS_ENDPOINT",
  "SHELL",
  "SIMULATOR_PREFIX",
  "TMPDIR",
  "USER",
  "VP_HOME",
];
const literals = new Map<string, unknown>([
  ["true", true],
  ["false", false],
  ["null", null],
]);
const token =
  /\s*('(?:[^']|'')*'|\d+(?:\.\d+)?|[!=]=|&&|\|\||[!(),.[\]*]|[a-z_][\w-]*)/giy;

const github = JSON.parse(githubJson) as Context;
const runner =
  (process.env.LOCAL_CI_OS ??
    (process.platform === "linux" ? "Linux" : "macOS")) === "Linux"
    ? { os: "Linux", label: /^ubuntu-/ }
    : { os: "macOS", label: /^(?:xcode|macos)/ };
const temp = path.join(logs, "temp");
const shims = path.join(temp, "bin");
const groups: Array<number> = [];
const counter = { scripts: 0 };

function readYaml<T>(file: string): T {
  return JSON.parse(
    execFileSync(
      "ruby",
      [
        "-ryaml",
        "-rjson",
        "-e",
        "puts JSON.generate(YAML.load_file(ARGV[0]))",
        file,
      ],
      { encoding: "utf8" },
    ),
  ) as T;
}

function text(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  return value == null ? "" : JSON.stringify(value);
}

function isTruthy(value: unknown): boolean {
  return !(
    value === false ||
    value === 0 ||
    value === "" ||
    value == null ||
    Number.isNaN(value)
  );
}

function property(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value == null) return null;
  return (value as Record<string, unknown>)[key] ?? null;
}

function members(value: unknown): Array<unknown> {
  if (Array.isArray(value)) return value;
  return typeof value === "object" && value != null ? Object.values(value) : [];
}

function isEqual(left: unknown, right: unknown): boolean {
  if (typeof left === "string" && typeof right === "string")
    return left.toLowerCase() === right.toLowerCase();
  return (left ?? null) === (right ?? null);
}

function call(name: string, args: Array<unknown>, context: Context): unknown {
  const [first, second] = args;
  const status = property(context.job, "status");
  switch (name) {
    case "always": {
      return true;
    }
    case "success": {
      return status === "success";
    }
    case "failure": {
      return status === "failure";
    }
    case "cancelled": {
      return false;
    }
    case "contains": {
      return Array.isArray(first)
        ? first.some((item) => isEqual(item, second))
        : text(first).toLowerCase().includes(text(second).toLowerCase());
    }
    case "fromJSON": {
      return JSON.parse(text(first)) as unknown;
    }
    case "toJSON": {
      return JSON.stringify(first, null, 2);
    }
    case "format": {
      return text(first).replaceAll(/\{(\d+)\}/g, (_, index: string) =>
        text(args[Number(index) + 1]),
      );
    }
    default: {
      throw new Error(`local-ci can't evaluate ${name}()`);
    }
  }
}

class Expression {
  readonly #source: string;
  readonly #context: Context;
  readonly #tokens: Array<string>;
  #position = 0;

  constructor(source: string, context: Context) {
    this.#source = source;
    this.#context = context;
    const tokens: Array<string> = [];
    let consumed = 0;
    token.lastIndex = 0;
    for (
      let match = token.exec(source);
      match != null;
      match = token.exec(source)
    ) {
      tokens.push(match[1] ?? "");
      consumed = token.lastIndex;
    }
    if (source.slice(consumed).trim() !== "") throw this.#error();
    this.#tokens = tokens;
  }

  #error(): Error {
    return new Error(`local-ci can't parse ${this.#source}`);
  }

  #peek(): string | undefined {
    return this.#tokens[this.#position];
  }

  #take(expected?: string): string {
    const next = this.#tokens[this.#position++];
    if (next == null || (expected != null && next !== expected))
      throw this.#error();
    return next;
  }

  #or(): unknown {
    let value = this.#and();
    while (this.#peek() === "||") {
      this.#take();
      const right = this.#and();
      if (!isTruthy(value)) value = right;
    }
    return value;
  }

  #and(): unknown {
    let value = this.#equality();
    while (this.#peek() === "&&") {
      this.#take();
      const right = this.#equality();
      if (isTruthy(value)) value = right;
    }
    return value;
  }

  #equality(): unknown {
    const left = this.#unary();
    const operator = this.#peek();
    if (operator !== "==" && operator !== "!=") return left;
    this.#take();
    return isEqual(left, this.#unary()) === (operator === "==");
  }

  #unary(): unknown {
    if (this.#peek() !== "!") return this.#postfix();
    this.#take();
    return !isTruthy(this.#unary());
  }

  #postfix(): unknown {
    let value = this.#primary();
    let isSplat = false;
    for (
      let next = this.#peek();
      next === "." || next === "[";
      next = this.#peek()
    ) {
      this.#take();
      if (next === "[") {
        value = property(value, text(this.#or()));
        this.#take("]");
        continue;
      }
      const key = this.#take();
      if (key === "*") {
        value = members(value);
        isSplat = true;
      } else {
        value =
          isSplat && Array.isArray(value)
            ? value.map((item) => property(item, key))
            : property(value, key);
      }
    }
    return value;
  }

  #primary(): unknown {
    const next = this.#take();
    if (next === "(") {
      const value = this.#or();
      this.#take(")");
      return value;
    }
    if (next.startsWith("'")) return next.slice(1, -1).replaceAll("''", "'");
    if (/^\d/.test(next)) return Number(next);
    if (literals.has(next)) return literals.get(next);
    if (this.#peek() !== "(") return this.#context[next] ?? null;
    this.#take("(");
    const args: Array<unknown> = [];
    while (this.#peek() !== ")") {
      args.push(this.#or());
      if (this.#peek() === ",") this.#take(",");
    }
    this.#take(")");
    return call(next, args, this.#context);
  }

  #end(value: unknown): unknown {
    if (this.#position !== this.#tokens.length) throw this.#error();
    return value;
  }

  evaluate(): unknown {
    return this.#end(this.#or());
  }
}

function evaluate(source: string, context: Context): unknown {
  return new Expression(source, context).evaluate();
}

function unwrap(expression: string): string {
  return /^\s*\$\{\{(.*)\}\}\s*$/s.exec(expression)?.[1] ?? expression;
}

function interpolate(value: unknown, context: Context): string {
  return text(value).replaceAll(/\$\{\{(.*?)\}\}/gs, (_, expression: string) =>
    text(evaluate(expression, context)),
  );
}

function isMet(
  expression: string | boolean | undefined,
  context: Context,
): boolean {
  if (typeof expression === "boolean") return expression;
  const source = unwrap(expression ?? "success()");
  const hasStatus = /\b(?:success|failure|always|cancelled)\(/.test(source);
  if (!hasStatus && property(context.job, "status") !== "success") return false;
  return isTruthy(evaluate(source, context));
}

function commands(file: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!existsSync(file)) return result;
  const lines = readFileSync(file, "utf8").split("\n").values();
  for (const line of lines) {
    const heredoc = /^([^<=]+)<<(.+)$/.exec(line);
    const index = line.indexOf("=");
    if (heredoc?.[1] == null) {
      if (index > 0) result[line.slice(0, index)] = line.slice(index + 1);
      continue;
    }
    const body: Array<string> = [];
    for (const next of lines) {
      if (next === heredoc[2]) break;
      body.push(next);
    }
    result[heredoc[1]] = body.join("\n");
  }
  return result;
}

function kill(signal: NodeJS.Signals): void {
  for (const group of groups.splice(0)) {
    try {
      process.kill(-group, signal);
    } catch {}
  }
}

async function didScriptPass(
  step: Step,
  context: Context,
  state: State,
): Promise<boolean> {
  if (step.shell != null && step.shell !== "bash")
    throw new Error(`local-ci runs only bash steps, not ${step.shell}`);
  const script = path.join(temp, `step-${String(++counter.scripts)}.sh`);
  const files = {
    GITHUB_ENV: `${script}.env`,
    GITHUB_PATH: `${script}.path`,
    GITHUB_OUTPUT: `${script}.output`,
    GITHUB_STEP_SUMMARY: `${script}.summary`,
  };
  writeFileSync(script, interpolate(step.run, context));
  const env: Record<string, string> = { ...state.env, ...files };
  const stepEnv = Object.entries(step.env ?? {});
  for (const [name, value] of stepEnv) env[name] = interpolate(value, context);
  env.PATH = [...state.path, shims, process.env.PATH].join(":");
  const child = spawn(
    "bash",
    step.shell === "bash"
      ? ["--noprofile", "--norc", "-eo", "pipefail", script]
      : ["-e", script],
    {
      cwd: path.resolve(
        workspace,
        interpolate(step["working-directory"] ?? ".", context),
      ),
      env,
      stdio: ["ignore", state.log, state.log],
      detached: true,
    },
  );
  if (child.pid != null) groups.push(child.pid);
  const code = await new Promise<number | null>((resolve) => {
    const timer = setTimeout(
      () => {
        writeSync(state.log, "\nlocal-ci: the job ran past its timeout\n");
        kill("SIGTERM");
      },
      Math.max(state.deadline - Date.now(), 0),
    );
    child.on("error", (error) => {
      clearTimeout(timer);
      writeSync(state.log, `\nlocal-ci: ${error.message}\n`);
      resolve(null);
    });
    child.on("exit", (exitCode) => {
      clearTimeout(timer);
      resolve(exitCode);
    });
  });
  Object.assign(state.env, commands(files.GITHUB_ENV));
  if (existsSync(files.GITHUB_PATH)) {
    const added = readFileSync(files.GITHUB_PATH, "utf8").split("\n");
    state.path.unshift(...added.filter(Boolean).toReversed());
  }
  if (step.id != null)
    (context.steps as Context)[step.id] = {
      outputs: commands(files.GITHUB_OUTPUT),
    };
  if (code !== 0)
    writeSync(state.log, `\n##[local-ci] exited with ${String(code)}\n`);
  return code === 0;
}

async function didActionPass(
  uses: string,
  step: Step,
  context: Context,
  state: State,
): Promise<boolean> {
  if (!uses.startsWith("./")) {
    if (hostedActions.every((action) => !uses.startsWith(action)))
      throw new Error(`local-ci doesn't know how to run ${uses}`);
    return true;
  }
  const action = readYaml<{
    inputs?: Record<string, { default?: string }>;
    runs: { steps: Array<Step> };
  }>(path.join(workspace, uses, "action.yml"));
  const inputs: Record<string, string> = {};
  const declared = Object.entries(action.inputs ?? {});
  for (const [input, { default: value = "" }] of declared)
    inputs[input] = value;
  const given = Object.entries(step.with ?? {});
  for (const [input, value] of given)
    inputs[input] = interpolate(value, context);
  await runSteps(action.runs.steps, { ...context, inputs, steps: {} }, state);
  return property(context.job, "status") === "success";
}

async function runSteps(
  steps: Array<Step>,
  context: Context,
  state: State,
): Promise<void> {
  for (const step of steps) {
    if (!isMet(step.if, context)) continue;
    const name = interpolate(
      step.name ?? step.uses ?? step.run?.split("\n", 1)[0],
      context,
    );
    writeSync(state.log, `\n##[local-ci] ${name}\n`);
    const isPassing =
      step.uses == null
        ? step.run == null || (await didScriptPass(step, context, state))
        : await didActionPass(step.uses, step, context, state);
    if (isPassing) continue;
    writeSync(state.log, `##[local-ci] failed: ${name}\n`);
    (context.job as Context).status = "failure";
    state.failed ??= name;
  }
}

function combinations(
  matrix: Record<string, unknown> | undefined,
  context: Context,
): Array<Record<string, unknown>> {
  let result: Array<Record<string, unknown>> = [{}];
  const axes = Object.entries(matrix ?? {});
  for (const [key, value] of axes) {
    if (key === "include" || key === "exclude")
      throw new Error(`local-ci doesn't expand matrix ${key}`);
    const values =
      typeof value === "string" ? evaluate(unwrap(value), context) : value;
    if (!Array.isArray(values))
      throw new TypeError(`local-ci can't expand matrix ${key}`);
    result = result.flatMap((entry) =>
      values.map((item: unknown) => ({ ...entry, [key]: item })),
    );
  }
  return result;
}

function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return `${String(Math.round(seconds))}s`;
  if (minutes < 60) return `${String(minutes)}m`;
  return `${String(Math.floor(minutes / 60))}h${String(minutes % 60).padStart(2, "0")}m`;
}

async function runJob(
  label: string,
  job: Job,
  context: Context,
  steps: Array<Step>,
): Promise<{ failed?: string; file: string }> {
  const file = path.join(logs, `${label.replaceAll(/[^\w.-]+/g, "-")}.log`);
  const env: Record<string, string> = {
    CI: "true",
    GITHUB_WORKSPACE: workspace,
    RUNNER_OS: runner.os,
    RUNNER_TEMP: temp,
  };
  for (const name of passedEnv) {
    const value = process.env[name];
    if (value != null) env[name] = value;
  }
  const jobEnv = Object.entries(job.env ?? {});
  for (const [name, value] of jobEnv) env[name] = interpolate(value, context);
  const state: State = {
    env,
    path: [],
    log: openSync(file, "w"),
    deadline: Date.now() + (job["timeout-minutes"] ?? 360) * 60_000,
  };
  try {
    await runSteps(steps, { ...context, env: state.env }, state);
  } finally {
    kill("SIGKILL");
    closeSync(state.log);
  }
  return { failed: state.failed, file };
}

async function runChanges(
  job: Job | undefined,
): Promise<Record<string, string> | undefined> {
  const outputs: Record<string, string> = {};
  if (job == null) return outputs;
  const context: Context = { github, job: { status: "success" }, steps: {} };
  const steps = (job.steps ?? []).filter((step) => step.id !== "local");
  const { failed, file } = await runJob("changes", job, context, steps);
  if (failed != null) {
    console.warn(`local-ci: changes failed at "${failed}". Log: ${file}`);
    return undefined;
  }
  const declared = Object.entries(job.outputs ?? {});
  for (const [name, value] of declared)
    outputs[name] = interpolate(value, context);
  console.warn(`changes: ${JSON.stringify(outputs)}`);
  return outputs;
}

async function runJobs(
  jobs: Record<string, Job>,
  outputs: Record<string, string>,
  derivedData: Array<string>,
): Promise<Map<string, number> | undefined> {
  const needs = { changes: { result: "success", outputs } };
  const totals = new Map<string, number>();
  const pick = {
    name: "Pick the local iPhone simulator",
    run: "scripts/ci-simulator.sh pick iPhone SVELTENATIVE_SIM",
  };
  const entries = Object.entries(jobs);
  for (const [id, job] of entries) {
    const base = { github, needs, job: { status: "success" } };
    if (!runner.label.test(job["runs-on"] ?? "") || !isMet(job.if, base))
      continue;
    const matrices = combinations(job.strategy?.matrix, base);
    for (const matrix of matrices) {
      const label = [id, ...Object.values(matrix).map((value) => text(value))];
      execFileSync("git", ["reset", "--hard", "--quiet"], { cwd: workspace });
      execFileSync(
        "git",
        ["clean", "-ffdxq", "-e", "node_modules", ...derivedData],
        { cwd: workspace },
      );
      console.warn(`${label.join(" ")}: running`);
      const started = Date.now();
      const context = {
        ...base,
        matrix,
        steps: {},
        runner: { os: runner.os, temp },
      };
      const { failed, file } = await runJob(label.join(" "), job, context, [
        ...(runner.os === "macOS" ? [pick] : []),
        ...(job.steps ?? []),
      ]);
      const seconds = (Date.now() - started) / 1000;
      if (failed != null) {
        console.warn(
          `local-ci: ${label.join(" ")} failed at "${failed}" after ${duration(seconds)}. Log: ${file}`,
        );
        console.warn(
          readFileSync(file, "utf8").split("\n").slice(-40).join("\n"),
        );
        return undefined;
      }
      console.warn(`${label.join(" ")}: passed in ${duration(seconds)}`);
      totals.set(id, (totals.get(id) ?? 0) + seconds);
    }
  }
  return totals;
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    kill("SIGKILL");
    process.kill(process.pid, signal);
  });
}

const workflowFile = path.join(workspace, ".github/workflows/ci.yml");
const simulatorScript = path.join(workspace, "scripts/ci-simulator.sh");
if (!readFileSync(simulatorScript, "utf8").includes("SIMULATOR_PREFIX"))
  throw new Error(
    "This commit's scripts/ci-simulator.sh can't give its simulators their own names, so local-ci won't run it. Rebase it on main.",
  );
const workflow = readYaml<{ jobs: Record<string, Job> }>(workflowFile);
const derivedData = Array.from(
  readFileSync(workflowFile, "utf8").matchAll(/-derivedDataPath\s+(\S+)/g),
  (match) => ["-e", `/${match[1] ?? ""}`],
).flat();
mkdirSync(shims, { recursive: true });
writeFileSync(
  path.join(shims, "open"),
  `#!/bin/sh\necho "local-ci doesn't open apps or windows: open $*" >&2\nexit 1\n`,
  { mode: 0o755 },
);

const outputs = await runChanges(workflow.jobs.changes);
const totals =
  outputs == null
    ? undefined
    : await runJobs(workflow.jobs, outputs, derivedData);
if (totals == null) {
  process.exitCode = 1;
} else if (totals.size === 0) {
  console.warn(`This commit's event runs no ${runner.os} jobs.`);
} else {
  let total = 0;
  for (const seconds of totals.values()) total += seconds;
  const ran = Array.from(
    totals,
    ([id, seconds]) => `${id} ${duration(seconds)}`,
  );
  const description = `${ran.join(", ")} (${duration(total)} total)`;
  writeFileSync(path.join(logs, "description"), description);
  console.warn(description);
}
