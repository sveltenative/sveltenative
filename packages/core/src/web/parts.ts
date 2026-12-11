import "./event-globals.ts";
import * as eventsource from "./parts/eventsource.ts";
import * as streams from "./parts/streams.ts";
import * as subtle from "./parts/subtle.ts";

const PARTS = { eventsource, streams, subtle };

export type Parts = typeof PARTS;

export function part<Name extends keyof Parts>(name: Name): Parts[Name] {
  return PARTS[name];
}

export function isPartLoaded(_name: keyof Parts): boolean {
  return true;
}

export function whenPartLoads(_name: keyof Parts, _loaded: () => void): void {}
