import type { SensorKind } from "./web/sensors.native.ts";

type Emit = (event: string, detail: unknown) => void;

export type HeadlessSensorKind = SensorKind;

export class HeadlessSensors {
  private readonly emit: Emit;

  readonly available = new Set<SensorKind>();

  readonly running = new Map<SensorKind, number>();

  constructor(emit: Emit) {
    this.emit = emit;
  }

  sample(kind: SensorKind, values: Array<number>): void {
    if (!this.running.has(kind)) return;
    const [x = 0, y = 0, z = 0, real = 0] = values;
    this.emit("sampled", { kind, x, y, z, real });
  }

  stubs(): Record<string, (...args: Array<never>) => unknown> {
    return {
      has: (kind: SensorKind) => this.available.has(kind),
      start: (kind: SensorKind, frequency: number) => {
        this.running.set(kind, frequency);
      },
      stop: (kind: SensorKind) => {
        this.running.delete(kind);
      },
    };
  }
}
