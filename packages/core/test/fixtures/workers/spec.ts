import Device from "../specs/device.native.ts";

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage: (message: unknown) => void;
};

scope.onmessage = () => {
  try {
    scope.postMessage({ model: Device.model() });
  } catch (error) {
    scope.postMessage({
      name: error instanceof Error ? error.name : String(error),
    });
  }
};
