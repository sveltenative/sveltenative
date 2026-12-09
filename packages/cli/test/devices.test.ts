import { expect, it } from "vitest";
import {
  checkNames,
  chooseEmulator,
  chooseSimulator,
} from "@sveltenative/cli/devices";

const sims = [
  { name: "iPhone 17", udid: "A", state: "Booted" },
  { name: "iPad Air", udid: "B", state: "Booted" },
  { name: "iPhone 17e", udid: "C", state: "Shutdown" },
];
const serials = ["emulator-5554", "emulator-5556"];

it("picks one simulator and one emulator from a repeated --device", () => {
  const names = ["iPad Air", "emulator-5556"];
  expect(() => checkNames(names, sims, serials)).not.toThrow();
  expect(chooseSimulator(sims, names).udid).toBe("B");
  expect(chooseEmulator(serials, names)).toBe("emulator-5556");
});

it("names a simulator that is shut down, or falls back to the booted one", () => {
  expect(chooseSimulator(sims, ["C"]).name).toBe("iPhone 17e");
  expect(chooseSimulator(sims.slice(1), ["emulator-5554"]).udid).toBe("B");
  expect(chooseEmulator(["emulator-5554"], ["iPhone 17"])).toBe(
    "emulator-5554",
  );
});

it("asks for --device when more than one is running, and rejects unknown names", () => {
  expect(() => chooseSimulator(sims, [])).toThrow(
    "2 simulators are running (iPhone 17, iPad Air); pick one with --device",
  );
  expect(() => chooseEmulator([], [])).toThrow("no emulator is running");
  expect(() => checkNames(["Pixel 9"], sims, serials)).toThrow(
    "no simulator or emulator is named Pixel 9",
  );
});
