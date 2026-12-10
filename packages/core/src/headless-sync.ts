import type { MessagePort } from "node:worker_threads";
import type { CookieJar } from "tough-cookie";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import process from "node:process";
import { receiveMessageOnPort } from "node:worker_threads";

export type SyncCall = {
  method: string;
  url: string;
  headers: Array<[string, string]>;
  body: string | null;
  timeout: number;
  hasCredentials: boolean;
};
type Reply = { json: string; data: ArrayBuffer };
type Wire = {
  status?: number;
  statusText?: string;
  url?: string;
  headers?: Array<[string, string]>;
  body?: string;
  error?: string;
  isTimeout?: boolean;
};

const nodeFetch = fetch;
const SPAWNED = `let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", async () => {
  const request = JSON.parse(input);
  try {
    const response = await fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body == null ? undefined : Buffer.from(request.body, "base64"),
      redirect: "manual",
      signal: request.timeout > 0 ? AbortSignal.timeout(request.timeout) : undefined,
    });
    const body = Buffer.from(await response.arrayBuffer()).toString("base64");
    process.stdout.write(JSON.stringify({ status: response.status, statusText: response.statusText, url: response.url, headers: [...response.headers], body }));
  } catch (error) {
    process.stdout.write(JSON.stringify({ error: String(error), isTimeout: error?.name === "TimeoutError" }));
  }
});`;

function bufferOf(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
}

export function syncCall(
  method: string,
  url: string,
  headers: Array<[string, string]>,
  body: ArrayBuffer | null,
  timeout: number,
  hasCredentials: boolean,
): SyncCall {
  return {
    method,
    url,
    headers,
    body: body == null ? null : Buffer.from(body).toString("base64"),
    timeout,
    hasCredentials,
  };
}

function withCookies(call: SyncCall, jar: CookieJar | null): SyncCall {
  const cookie = jar?.getCookieStringSync(call.url) ?? "";
  if (cookie === "") return call;
  return {
    ...call,
    headers: [
      ...call.headers.filter(([name]) => name.toLowerCase() !== "cookie"),
      ["cookie", cookie],
    ],
  };
}

function settle(wire: Wire, url: string, jar: CookieJar | null): Reply {
  const { body, ...reply } = wire;
  const headers = reply.headers ?? [];
  if (jar != null)
    for (const [name, value] of headers)
      if (name === "set-cookie")
        jar.setCookieSync(value, url, { loose: true, ignoreError: true });
  return {
    json: JSON.stringify(reply),
    data:
      body == null ? new ArrayBuffer(0) : bufferOf(Buffer.from(body, "base64")),
  };
}

export function spawnSync(call: SyncCall, jar: CookieJar | null): Reply {
  let output: string;
  try {
    output = execFileSync(process.execPath, ["-e", SPAWNED], {
      input: JSON.stringify(withCookies(call, jar)),
      maxBuffer: 1 << 28,
      stdio: ["pipe", "pipe", "ignore"],
    }).toString("utf8");
  } catch (error) {
    return {
      json: JSON.stringify({ error: String(error) }),
      data: new ArrayBuffer(0),
    };
  }
  return settle(JSON.parse(output) as Wire, call.url, jar);
}

export async function fetchRelayed(
  call: SyncCall,
  jar: CookieJar | null,
): Promise<Reply> {
  const { headers, body } = withCookies(call, jar);
  try {
    const response = await nodeFetch(call.url, {
      method: call.method,
      headers,
      body: body == null ? null : new Uint8Array(Buffer.from(body, "base64")),
      redirect: "manual",
      signal: call.timeout > 0 ? AbortSignal.timeout(call.timeout) : null,
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    return settle(
      {
        status: response.status,
        statusText: response.statusText,
        url: response.url,
        headers: [...response.headers],
        body: bytes.toString("base64"),
      },
      call.url,
      jar,
    );
  } catch (error) {
    return {
      json: JSON.stringify({
        error: String(error),
        isTimeout: error instanceof Error && error.name === "TimeoutError",
      }),
      data: new ArrayBuffer(0),
    };
  }
}

export function relaySync(port: MessagePort, call: SyncCall): Reply {
  const signal = new Int32Array(new SharedArrayBuffer(4));
  port.postMessage({ call, signal });
  const waited = Atomics.wait(
    signal,
    0,
    0,
    call.timeout > 0 ? call.timeout + 1000 : undefined,
  );
  const message = receiveMessageOnPort(port)?.message as Reply | undefined;
  if (waited === "timed-out" || message == null)
    return {
      json: JSON.stringify({ error: "timeout", isTimeout: true }),
      data: new ArrayBuffer(0),
    };
  return message;
}

export function answerRelays(
  port: MessagePort,
  answer: (call: SyncCall) => Promise<Reply> | Reply,
): void {
  port.on("message", (message: { call: SyncCall; signal: Int32Array }) => {
    void Promise.resolve(answer(message.call)).then((reply) => {
      port.postMessage(reply, [reply.data]);
      Atomics.store(message.signal, 0, 1);
      Atomics.notify(message.signal, 0);
    });
  });
  port.unref();
}
