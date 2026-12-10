export async function ask(message: string): Promise<unknown> {
  const worker = new Worker(new URL("worker.ts", import.meta.url), {
    type: "module",
  });
  try {
    return await new Promise((resolve, reject) => {
      worker.addEventListener("message", (event) => {
        resolve(event.data);
      });
      worker.addEventListener("error", () => {
        reject(new Error("the worker failed"));
      });
      worker.postMessage(message);
    });
  } finally {
    worker.terminate();
  }
}

Reflect.set(globalThis, "askWorker", ask);
