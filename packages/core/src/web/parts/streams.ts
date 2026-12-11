import { ReadableStream } from "web-streams-polyfill";

Reflect.deleteProperty(ReadableStream, "from");

export {
  ByteLengthQueuingStrategy,
  CountQueuingStrategy,
  ReadableByteStreamController,
  ReadableStream,
  ReadableStreamDefaultReader,
  TransformStream,
  WritableStream,
} from "web-streams-polyfill";
