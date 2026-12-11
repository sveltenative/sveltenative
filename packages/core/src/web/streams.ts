import type {
  ReadableStream,
  TransformStream,
  WritableStream,
} from "web-streams-polyfill";
import { idl, slotted } from "./idl.ts";
import { part } from "./parts.ts";

const decoders = slotted<{
  decoder: TextDecoder;
  transform: TransformStream<AllowSharedBufferSource, string>;
}>();

export class TextDecoderStream {
  constructor(label = "utf8", options: TextDecoderOptions = {}) {
    const decoder = new TextDecoder(label, options);
    decoders.slots.set(this, {
      decoder,
      transform: new (part("streams").TransformStream)({
        transform(chunk, controller) {
          const text = decoder.decode(chunk, { stream: true });
          if (text !== "") controller.enqueue(text);
        },
        flush(controller) {
          const text = decoder.decode();
          if (text !== "") controller.enqueue(text);
        },
      }),
    });
  }

  get encoding(): string {
    return decoders.slot(this).decoder.encoding;
  }

  get fatal(): boolean {
    return decoders.slot(this).decoder.fatal;
  }

  get ignoreBOM(): boolean {
    return decoders.slot(this).decoder.ignoreBOM;
  }

  get readable(): ReadableStream<string> {
    return decoders.slot(this).transform.readable;
  }

  get writable(): WritableStream<AllowSharedBufferSource> {
    return decoders.slot(this).transform.writable;
  }
}

idl(TextDecoderStream);

const encoder = new TextEncoder();
const encoders = slotted<TransformStream<string, Uint8Array>>();

export class TextEncoderStream {
  constructor() {
    let pending = "";
    encoders.slots.set(
      this,
      new (part("streams").TransformStream)({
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
      }),
    );
  }

  get encoding(): string {
    encoders.slot(this);
    return encoder.encoding;
  }

  get readable(): ReadableStream<Uint8Array> {
    return encoders.slot(this).readable;
  }

  get writable(): WritableStream<string> {
    return encoders.slot(this).writable;
  }
}

idl(TextEncoderStream);
