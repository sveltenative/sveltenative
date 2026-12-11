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

export default defineModule<Kitchen>("Kitchen", {});
