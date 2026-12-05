import { expect, it, vi } from "vitest";

vi.mock("tailwindcss", () => {
  throw new Error("The Vite plugin loaded tailwindcss.");
});

it("loads the Vite plugin without the optional tailwindcss peer", async () => {
  const { svelteNative } = await import("@sveltenative/core/vite");
  expect(svelteNative).toBeTypeOf("function");
});
