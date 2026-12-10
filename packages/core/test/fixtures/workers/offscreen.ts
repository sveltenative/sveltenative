const scope = globalThis as unknown as {
  onmessage:
    | ((event: MessageEvent<{ canvas: OffscreenCanvas }>) => void)
    | null;
  postMessage: (message: unknown) => void;
};

scope.onmessage = (event) => {
  const { canvas } = event.data;
  const context = canvas.getContext("2d");
  if (context == null) return;
  context.fillStyle = "lime";
  context.fillRect(0, 0, canvas.width, canvas.height);
  setTimeout(() => {
    scope.postMessage({ width: canvas.width });
  }, 0);
};
