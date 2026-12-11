import { idl } from "#web/idl";

export const TOKEN = Symbol("webgl");

export type ObjectKind =
  | "buffer"
  | "framebuffer"
  | "program"
  | "query"
  | "renderbuffer"
  | "sampler"
  | "shader"
  | "sync"
  | "texture"
  | "transformFeedback"
  | "vertexArray";

export type GLObject = {
  owner: object;
  kind: ObjectKind;
  name: number;
  isDeleted: boolean;
  target: number;
  attachments: number;
  linkCount: number;
  shaderType: number;
  source: string;
  shaders: Array<object>;
  isLinked: boolean;
  pending: number;
};

export const objects = new WeakMap<object, GLObject>();

const tasks = { epoch: 1, isScheduled: false };

export function markPending(object: object): void {
  const entry = objects.get(object);
  if (entry == null) return;
  entry.pending = tasks.epoch;
  if (tasks.isScheduled) return;
  tasks.isScheduled = true;
  setTimeout(() => {
    tasks.isScheduled = false;
    tasks.epoch += 1;
  }, 0);
}

export function isPending(object: object): boolean {
  return objects.get(object)?.pending === tasks.epoch;
}

function illegalConstructor(): TypeError {
  return new TypeError("Illegal constructor");
}

export class WebGLObject {
  constructor(token?: symbol) {
    if (token !== TOKEN) throw illegalConstructor();
  }
}

export class WebGLBuffer extends WebGLObject {}
export class WebGLFramebuffer extends WebGLObject {}
export class WebGLProgram extends WebGLObject {}
export class WebGLRenderbuffer extends WebGLObject {}
export class WebGLShader extends WebGLObject {}
export class WebGLTexture extends WebGLObject {}
export class WebGLQuery extends WebGLObject {}
export class WebGLSampler extends WebGLObject {}
export class WebGLSync extends WebGLObject {}
export class WebGLTransformFeedback extends WebGLObject {}
export class WebGLVertexArrayObject extends WebGLObject {}
export class WebGLVertexArrayObjectOES extends WebGLObject {}
export class WebGLTimerQueryEXT extends WebGLObject {}

export const CLASSES: Record<string, new (token?: symbol) => WebGLObject> = {
  WebGLBuffer,
  WebGLFramebuffer,
  WebGLProgram,
  WebGLRenderbuffer,
  WebGLShader,
  WebGLTexture,
  WebGLQuery,
  WebGLSampler,
  WebGLSync,
  WebGLTransformFeedback,
  WebGLVertexArrayObject,
  WebGLVertexArrayObjectOES,
  WebGLTimerQueryEXT,
};

export function makeObject(
  Type: new (token?: symbol) => WebGLObject,
  owner: object,
  kind: ObjectKind,
  name: number,
): WebGLObject {
  const made = new Type(TOKEN);
  objects.set(made, {
    owner,
    kind,
    name,
    isDeleted: false,
    target: 0,
    attachments: 0,
    linkCount: 0,
    shaderType: 0,
    source: "",
    shaders: [],
    isLinked: false,
    pending: 0,
  });
  return made;
}

export type Location = { program: object; location: number; linkCount: number };

export const locations = new WeakMap<object, Location>();

export class WebGLUniformLocation {
  constructor(token?: symbol) {
    if (token !== TOKEN) throw illegalConstructor();
  }
}

type Info = { size: number; type: number; name: string };
const infos = new WeakMap<object, Info>();

function infoOf(self: object): Info {
  const found = infos.get(self);
  if (found == null) throw new TypeError("Illegal invocation");
  return found;
}

export class WebGLActiveInfo {
  constructor(token?: symbol, info?: Info) {
    if (token !== TOKEN) throw illegalConstructor();
    infos.set(this, info ?? { size: 0, type: 0, name: "" });
  }

  get size(): number {
    return infoOf(this).size;
  }

  get type(): number {
    return infoOf(this).type;
  }

  get name(): string {
    return infoOf(this).name;
  }
}

type Precision = { rangeMin: number; rangeMax: number; precision: number };
const precisions = new WeakMap<object, Precision>();

function precisionOf(self: object): Precision {
  const found = precisions.get(self);
  if (found == null) throw new TypeError("Illegal invocation");
  return found;
}

export class WebGLShaderPrecisionFormat {
  constructor(token?: symbol, value?: Precision) {
    if (token !== TOKEN) throw illegalConstructor();
    precisions.set(this, value ?? { rangeMin: 0, rangeMax: 0, precision: 0 });
  }

  get rangeMin(): number {
    return precisionOf(this).rangeMin;
  }

  get rangeMax(): number {
    return precisionOf(this).rangeMax;
  }

  get precision(): number {
    return precisionOf(this).precision;
  }
}

for (const type of [
  WebGLObject,
  ...Object.values(CLASSES),
  WebGLUniformLocation,
  WebGLActiveInfo,
  WebGLShaderPrecisionFormat,
])
  idl(type);
