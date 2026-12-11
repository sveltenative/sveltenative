import type { Event, Int } from "@sveltenative/core/native";
import { defineModule } from "@sveltenative/core/native";

export type Mode = "fast" | "slow-motion";

export interface Point {
  x: number;
  y: number;
}

export type Shape =
  | { kind: "circle"; center: Point; radius: number }
  | { kind: "square"; side: number };

/**
Exercises every type the generators handle.
*/
export interface Kitchen {
  /** Adds two numbers. */
  add(a: number, b: number): number;
  count(items: Array<string>): Int;
  mode(): Mode;
  setMode(mode: Mode, isStrict: boolean): void;
  area(shape: Shape): number;
  shapes(): Array<Shape>;
  lookup(table: Record<string, number>, key?: string): number | null;
  bytes(data: Uint8Array): ArrayBuffer;
  echo(value: unknown): unknown;
  load(url: string): Promise<Array<Point>>;
  pause(ms: number): Promise<void>;
  big(value: bigint): bigint;
  readonly version: string;
  volume: number;
  moved: Event<Point>;
  ready: Event<void>;
}

export default defineModule<Kitchen>("Kitchen", {}, desc$());

const Mode$ = ["fast","slow-motion"];
function e$Point(w, v) { w.f64(v["x"]); w.f64(v["y"]); }
function d$Point(r) { const o = {}; o["x"] = r.f64(); o["y"] = r.f64(); return o; }
function e$ShapeCircle(w, v) { e$Point(w, v["center"]); w.f64(v["radius"]); }
function d$ShapeCircle(r) { const o = {}; o["center"] = d$Point(r); o["radius"] = r.f64(); return o; }
function e$ShapeSquare(w, v) { w.f64(v["side"]); }
function d$ShapeSquare(r) { const o = {}; o["side"] = r.f64(); return o; }
function e$Shape(w, v) { switch (v["kind"]) { case "circle": w.u8(0); e$ShapeCircle(w, v); return; case "square": w.u8(1); e$ShapeSquare(w, v); return; default: throw new TypeError("Shape.kind must be " + "circle, square"); } }
function d$Shape(r) { switch (r.u8()) { case 0: return { "kind": "circle", ...d$ShapeCircle(r) }; case 1: return { "kind": "square", ...d$ShapeSquare(r) }; default: return r.bad(); } }
function desc$() {
  return { name: "Kitchen", hash: "8df7c96a34223738", isDev: true, permissions: [], types: {"enums":{"Mode":["fast","slow-motion"]},"records":{"Point":[{"name":"x","type":{"kind":"number"}},{"name":"y","type":{"kind":"number"}}],"ShapeCircle":[{"name":"center","type":{"kind":"record","name":"Point"}},{"name":"radius","type":{"kind":"number"}}],"ShapeSquare":[{"name":"side","type":{"kind":"number"}}]},"unions":{"Shape":{"name":"Shape","tag":"kind","variants":[{"value":"circle","record":"ShapeCircle"},{"value":"square","record":"ShapeSquare"}]}}}, slots: [
  {"k":"f","name":"add","async":false,"params":[{"name":"a","type":{"kind":"number"},"optional":false},{"name":"b","type":{"kind":"number"},"optional":false}],"returns":{"kind":"number"},"requires":[], make: (n, id) => { const h = n.h; return (a0, a1) => { return h.nativeCall(id, a0, a1); }; } },
  {"k":"f","name":"count","async":false,"params":[{"name":"items","type":{"kind":"array","item":{"kind":"string"}},"optional":false}],"returns":{"kind":"int"},"requires":[], make: (n, id) => { const h = n.h; return (a0) => { const w = n.w(); w.arr(a0, (w, x1) => { w.str(x1); }); return h.nativeCall(id); }; } },
  {"k":"f","name":"mode","async":false,"params":[],"returns":{"kind":"enum","name":"Mode"},"requires":[], make: (n, id) => { const h = n.h; return () => { return Mode$[h.nativeCall(id)]; }; } },
  {"k":"f","name":"setMode","async":false,"params":[{"name":"mode","type":{"kind":"enum","name":"Mode"},"optional":false},{"name":"isStrict","type":{"kind":"boolean"},"optional":false}],"returns":{"kind":"void"},"requires":[], make: (n, id) => { const h = n.h; return (a0, a1) => { return void h.nativeCall(id, n.index(Mode$, a0), a1); }; } },
  {"k":"f","name":"area","async":false,"params":[{"name":"shape","type":{"kind":"union","name":"Shape"},"optional":false}],"returns":{"kind":"number"},"requires":[], make: (n, id) => { const h = n.h; return (a0) => { const w = n.w(); e$Shape(w, a0); return h.nativeCall(id); }; } },
  {"k":"f","name":"shapes","async":false,"params":[],"returns":{"kind":"array","item":{"kind":"union","name":"Shape"}},"requires":[], make: (n, id) => { const h = n.h; return () => { return n.read(h.nativeCall(id), (r) => r.arr((r) => d$Shape(r))); }; } },
  {"k":"f","name":"lookup","async":false,"params":[{"name":"table","type":{"kind":"map","value":{"kind":"number"}},"optional":false},{"name":"key","type":{"kind":"optional","inner":{"kind":"string"},"isNull":false},"optional":true}],"returns":{"kind":"optional","inner":{"kind":"number"},"isNull":true},"requires":[], make: (n, id) => { const h = n.h; return (a0, a1) => { const w = n.w(); w.dict(a0, (w, x2) => { w.f64(x2); }); w.opt(a1, (w, x3) => { w.str(x3); }); return n.read(h.nativeCall(id), (r) => r.opt((r) => r.f64(), null)); }; } },
  {"k":"f","name":"bytes","async":false,"params":[{"name":"data","type":{"kind":"buffer","view":"Uint8Array"},"optional":false}],"returns":{"kind":"buffer","view":"ArrayBuffer"},"requires":[], make: (n, id) => { const h = n.h; return (a0) => { return n.read(h.nativeCall(id, a0), (r) => r.buf("ArrayBuffer")); }; } },
  {"k":"f","name":"echo","async":false,"params":[{"name":"value","type":{"kind":"unknown"},"optional":false}],"returns":{"kind":"unknown"},"requires":[], make: (n, id) => { const h = n.h; return (a0) => { const w = n.w(); w.json(a0); return n.read(h.nativeCall(id), (r) => r.json()); }; } },
  {"k":"f","name":"load","async":true,"params":[{"name":"url","type":{"kind":"string"},"optional":false}],"returns":{"kind":"array","item":{"kind":"record","name":"Point"}},"requires":[], make: (n, id) => { const h = n.h; return (a0) => n.async((c) => { h.nativeCall(id, c, a0); }, (v) => n.decode(v, (r) => r.arr((r) => d$Point(r)))); } },
  {"k":"f","name":"pause","async":true,"params":[{"name":"ms","type":{"kind":"number"},"optional":false}],"returns":{"kind":"void"},"requires":[], make: (n, id) => { const h = n.h; return (a0) => n.async((c) => { h.nativeCall(id, c, a0); }, null); } },
  {"k":"f","name":"big","async":false,"params":[{"name":"value","type":{"kind":"bigint"},"optional":false}],"returns":{"kind":"bigint"},"requires":[], make: (n, id) => { const h = n.h; return (a0) => { const w = n.w(); w.i64(a0); return n.read(h.nativeCall(id), (r) => r.i64()); }; } },
  {"k":"g","name":"version","type":{"kind":"string"},"observed":false, make: (n, id) => { const h = n.h; return () => h.nativeCall(id); } },
  {"k":"g","name":"volume","type":{"kind":"number"},"observed":false, make: (n, id) => { const h = n.h; return () => h.nativeCall(id); } },
  {"k":"s","name":"volume","type":{"kind":"number"},"observed":false, make: (n, id) => { const h = n.h; return (v) => { h.nativeCall(id, v); }; } },
  {"k":"e","name":"moved","detail":{"kind":"record","name":"Point"},"result":{"kind":"void"}, ...{ decode: (r) => d$Point(r) } },
  {"k":"e","name":"ready","detail":{"kind":"void"},"result":{"kind":"void"}, ...{ decode: (r) => undefined } }
] };
}
