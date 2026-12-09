import { expect, it } from "vitest";
import { pickEmulator } from "@sveltenative/cli/devices";

const running = [
  { serial: "emulator-5586", avd: "sn-kit-android" },
  { serial: "emulator-5590", avd: "sn-fresh-android" },
];

it("picks an emulator by adb serial or by AVD name", () => {
  expect(pickEmulator(running, "emulator-5590").avd).toBe("sn-fresh-android");
  expect(pickEmulator(running, "sn-kit-android").serial).toBe("emulator-5586");
  expect(pickEmulator(running.slice(0, 1), undefined).serial).toBe(
    "emulator-5586",
  );
  expect(() => pickEmulator(running, undefined)).toThrow(
    "2 emulators are running (emulator-5586 (sn-kit-android), emulator-5590 (sn-fresh-android)); pick one with --device",
  );
  expect(() => pickEmulator(running, "sn-other")).toThrow(
    "no emulator is running",
  );
});
