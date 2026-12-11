import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { nativeConfig } from "#config";
import { loadConfig } from "@sveltenative/cli/internal/build";

const FIXTURES = new URL("fixtures/capabilities/", import.meta.url);

it("accepts the example app's package.json config", () => {
  const file = fileURLToPath(
    new URL("../../../apps/native/package.json", import.meta.url),
  );
  const { sveltenative } = JSON.parse(readFileSync(file, "utf8")) as {
    sveltenative: unknown;
  };
  expect(nativeConfig(sveltenative, file)).toBe(sveltenative);
});

it("accepts the native config of every fixture app", async () => {
  for (const name of readdirSync(FIXTURES)) {
    const root = fileURLToPath(new URL(name, FIXTURES));
    const { native = {} } = await loadConfig(root);
    expect(nativeConfig(native, root)).toBe(native);
  }
}, 60_000);

it("names each key and value that the schema rejects", () => {
  expect(() =>
    nativeConfig(
      {
        android: { permissions: ["android.permission.CAMERA"] },
        ios: { backgroundModes: "audio", extensions: [{ kind: "watch" }] },
      },
      "lib/package.json",
    ),
  ).toThrow(
    [
      "lib/package.json has an invalid sveltenative config:",
      "  sveltenative.ios.backgroundModes must be array",
      "  sveltenative.ios.extensions.0 must have required property 'sources'",
      "  sveltenative.ios.extensions.0.kind must be equal to one of the allowed values",
      "  sveltenative.android.permissions isn't a setting",
    ].join("\n"),
  );
});
