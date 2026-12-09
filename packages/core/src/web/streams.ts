import type { ReadableStream, WritableStream } from "web-streams-polyfill";
import { TransformStream } from "web-streams-polyfill";

export class TextDecoderStream {
  private readonly decoder: TextDecoder;
  private readonly transform: TransformStream<AllowSharedBufferSource, string>;

  constructor(label = "utf8", options: TextDecoderOptions = {}) {
    const decoder = new TextDecoder(label, options);
    this.decoder = decoder;
    this.transform = new TransformStream({
      transform(chunk, controller) {
        const text = decoder.decode(chunk, { stream: true });
        if (text !== "") controller.enqueue(text);
      },
      flush(controller) {
        const text = decoder.decode();
        if (text !== "") controller.enqueue(text);
      },
    });
  }

  get encoding(): string {
    return this.decoder.encoding;
  }

  get fatal(): boolean {
    return this.decoder.fatal;
  }

  get ignoreBOM(): boolean {
    return this.decoder.ignoreBOM;
  }

  get readable(): ReadableStream<string> {
    return this.transform.readable;
  }

  get writable(): WritableStream<AllowSharedBufferSource> {
    return this.transform.writable;
  }
}

export class TextEncoderStream {
  private readonly encoder = new TextEncoder();
  private readonly transform: TransformStream<string, Uint8Array>;

  constructor() {
    const { encoder } = this;
    let pending = "";
    this.transform = new TransformStream({
      transform(chunk, controller) {
        let text = pending + chunk;
        pending = "";
        const last = text.codePointAt(text.length - 1) ?? 0;
        if (last >= 0xd8_00 && last <= 0xdb_ff) {
          pending = text.slice(-1);
          text = text.slice(0, -1);
        }
        if (text !== "") controller.enqueue(encoder.encode(text));
      },
      flush(controller) {
        if (pending !== "") controller.enqueue(encoder.encode("�"));
      },
    });
  }

  get encoding(): string {
    return this.encoder.encoding;
  }

  get readable(): ReadableStream<Uint8Array> {
    return this.transform.readable;
  }

  get writable(): WritableStream<string> {
    return this.transform.writable;
  }
}
