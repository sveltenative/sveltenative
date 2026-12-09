import type { Device, Message, Op } from "./protocol.ts";
import { HUB_PATH } from "./protocol.ts";

type Waiter = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

export class Controller {
  static async connect(url: string): Promise<Controller> {
    const socket = new WebSocket(new URL(HUB_PATH, url.replace(/^http/, "ws")));
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener(
        "error",
        () => reject(new Error(`no dev server at ${url}`)),
        { once: true },
      );
    });
    const controller = new Controller(socket);
    controller.post({ channel: "hello", role: "controller" });
    return controller;
  }

  private readonly socket: WebSocket;
  private readonly waiters = new Map<number, Waiter>();
  private devicesWaiter: ((devices: Array<Device>) => void) | null = null;
  private nextId = 0;

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener("message", (event: MessageEvent<string>) => {
      const message = JSON.parse(event.data) as Message;
      if (message.channel === "devices") {
        this.devicesWaiter?.(message.devices ?? []);
        this.devicesWaiter = null;
      } else if (message.channel === "result") {
        const waiter = this.waiters.get(message.id);
        this.waiters.delete(message.id);
        if ("error" in message) waiter?.reject(new Error(message.error));
        else waiter?.resolve(message.value);
      }
    });
  }

  private post(message: Message): void {
    this.socket.send(JSON.stringify(message));
  }

  async devices(): Promise<Array<Device>> {
    const devices = new Promise<Array<Device>>((resolve) => {
      this.devicesWaiter = resolve;
    });
    this.post({ channel: "devices" });
    return devices;
  }

  async drive(
    op: Op,
    args: Array<string> = [],
    target?: string,
  ): Promise<unknown> {
    const id = ++this.nextId;
    const result = new Promise<unknown>((resolve, reject) => {
      this.waiters.set(id, { resolve, reject });
    });
    this.post({
      channel: "drive",
      id,
      op,
      args,
      ...(target != null && { target }),
    });
    return result;
  }

  close(): void {
    this.socket.close();
  }
}
