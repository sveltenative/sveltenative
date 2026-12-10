type Scope = {
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((...args: Array<unknown>) => unknown) | null;
  postMessage: (message: unknown, transfer?: Array<Transferable>) => void;
  close: () => void;
  name: string;
};

const scope = globalThis as unknown as Scope;
const held: Array<unknown> = [];

function answer(event: MessageEvent<{ op: string; value?: unknown }>): void {
  const { op, value } = event.data;
  switch (op) {
    case "echo": {
      scope.postMessage(value);
      break;
    }
    case "transfer": {
      const bytes = new Uint8Array(value as ArrayBuffer);
      bytes[0] = 42;
      scope.postMessage(bytes.buffer, [bytes.buffer]);
      scope.postMessage((value as ArrayBuffer).byteLength);
      break;
    }
    case "throw": {
      throw new Error(String(value));
    }
    case "handled": {
      scope.onerror = () => true;
      throw new Error(String(value));
    }
    case "spin": {
      scope.postMessage("spinning");
      for (;;) held.length = 0;
    }
    case "port": {
      const [port] = event.ports;
      if (port == null) return;
      port.onmessage = (message: MessageEvent<number>) => {
        port.postMessage(message.data * 2);
      };
      break;
    }
    case "channel": {
      const channel = new MessageChannel();
      held.push(channel);
      channel.port1.onmessage = (message: MessageEvent<string>) => {
        channel.port1.postMessage(`${message.data}!`);
      };
      scope.postMessage("port", [channel.port2]);
      break;
    }
    case "close": {
      scope.postMessage("closing");
      scope.close();
      scope.postMessage("after close");
      setTimeout(() => {
        scope.postMessage("timer after close");
      }, 0);
      for (const end = performance.now() + 5; performance.now() < end;);
      break;
    }
    case "broadcast": {
      const channel = new BroadcastChannel(String(value));
      held.push(channel);
      channel.onmessage = (message: MessageEvent<string>) => {
        channel.postMessage(`worker heard ${message.data}`);
      };
      scope.postMessage("listening");
      break;
    }
    case "fetch": {
      void fetch(String(value))
        .then(async (response) => response.text())
        .then((text) => {
          scope.postMessage(text);
        });
      break;
    }
    case "scope": {
      scope.postMessage({
        name: scope.name,
        href: location.href,
        isScope:
          globalThis instanceof
          (Reflect.get(globalThis, "WorkerGlobalScope") as typeof EventTarget),
        hasDocument: "document" in globalThis,
        hasStorage: "localStorage" in globalThis,
        language: navigator.language,
        random: crypto.getRandomValues(new Uint8Array(4)).length,
        encoded: new TextEncoder().encode("hé").length,
        url: new URL("a/b", "https://example.com/x/").href,
      });
      break;
    }
    default: {
      scope.postMessage(`unknown ${op}`);
    }
  }
}

scope.onmessage = answer;
