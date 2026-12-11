export interface GLNative {
  activeTexture(ctx: number, texture: number): void;
  attachShader(ctx: number, program: number, shader: number): void;
  beginPixelLocalStorageANGLE(
    ctx: number,
    n: number,
    loadops: ArrayBuffer | null,
    loadopsOffset: number,
    loadopsLength: number,
  ): void;
  beginQuery(ctx: number, target: number, id: number): void;
  beginQueryEXT(ctx: number, target: number, id: number): void;
  beginTransformFeedback(ctx: number, primitiveMode: number): void;
  bindAttribLocation(
    ctx: number,
    program: number,
    index: number,
    name: string,
  ): void;
  bindBuffer(ctx: number, target: number, buffer: number): void;
  bindBufferBase(
    ctx: number,
    target: number,
    index: number,
    buffer: number,
  ): void;
  bindBufferRange(
    ctx: number,
    target: number,
    index: number,
    buffer: number,
    offset: number,
    size: number,
  ): void;
  bindFramebuffer(ctx: number, target: number, framebuffer: number): void;
  bindRenderbuffer(ctx: number, target: number, renderbuffer: number): void;
  bindSampler(ctx: number, unit: number, sampler: number): void;
  bindTexture(ctx: number, target: number, texture: number): void;
  bindTransformFeedback(ctx: number, target: number, id: number): void;
  bindVertexArray(ctx: number, array: number): void;
  bindVertexArrayOES(ctx: number, array: number): void;
  blendColor(
    ctx: number,
    red: number,
    green: number,
    blue: number,
    alpha: number,
  ): void;
  blendEquation(ctx: number, mode: number): void;
  blendEquationiOES(ctx: number, buf: number, mode: number): void;
  blendEquationSeparate(ctx: number, modeRGB: number, modeAlpha: number): void;
  blendEquationSeparateiOES(
    ctx: number,
    buf: number,
    modeRGB: number,
    modeAlpha: number,
  ): void;
  blendFunc(ctx: number, sfactor: number, dfactor: number): void;
  blendFunciOES(ctx: number, buf: number, src: number, dst: number): void;
  blendFuncSeparate(
    ctx: number,
    sfactorRGB: number,
    dfactorRGB: number,
    sfactorAlpha: number,
    dfactorAlpha: number,
  ): void;
  blendFuncSeparateiOES(
    ctx: number,
    buf: number,
    srcRGB: number,
    dstRGB: number,
    srcAlpha: number,
    dstAlpha: number,
  ): void;
  blitFramebuffer(
    ctx: number,
    srcX0: number,
    srcY0: number,
    srcX1: number,
    srcY1: number,
    dstX0: number,
    dstY0: number,
    dstX1: number,
    dstY1: number,
    mask: number,
    filter: number,
  ): void;
  blitFramebufferANGLE(
    ctx: number,
    srcX0: number,
    srcY0: number,
    srcX1: number,
    srcY1: number,
    dstX0: number,
    dstY0: number,
    dstX1: number,
    dstY1: number,
    mask: number,
    filter: number,
  ): void;
  bufferData(
    ctx: number,
    target: number,
    size: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
    usage: number,
  ): void;
  bufferSubData(
    ctx: number,
    target: number,
    offset: number,
    size: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  checkFramebufferStatus(ctx: number, target: number): number;
  clear(ctx: number, mask: number): void;
  clearBufferfi(
    ctx: number,
    buffer: number,
    drawbuffer: number,
    depth: number,
    stencil: number,
  ): void;
  clearBufferfv(
    ctx: number,
    buffer: number,
    drawbuffer: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  clearBufferiv(
    ctx: number,
    buffer: number,
    drawbuffer: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  clearBufferuiv(
    ctx: number,
    buffer: number,
    drawbuffer: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  clearColor(
    ctx: number,
    red: number,
    green: number,
    blue: number,
    alpha: number,
  ): void;
  clearDepthf(ctx: number, d: number): void;
  clearStencil(ctx: number, s: number): void;
  clientWaitSync(
    ctx: number,
    sync: number,
    flags: number,
    timeout: number,
  ): number;
  clipControlEXT(ctx: number, origin: number, depth: number): void;
  colorMask(
    ctx: number,
    red: boolean,
    green: boolean,
    blue: boolean,
    alpha: boolean,
  ): void;
  colorMaskiOES(
    ctx: number,
    index: number,
    r: boolean,
    g: boolean,
    b: boolean,
    a: boolean,
  ): void;
  compileShader(ctx: number, shader: number): void;
  compressedTexImage2D(
    ctx: number,
    target: number,
    level: number,
    internalformat: number,
    width: number,
    height: number,
    border: number,
    imageSize: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  compressedTexImage3D(
    ctx: number,
    target: number,
    level: number,
    internalformat: number,
    width: number,
    height: number,
    depth: number,
    border: number,
    imageSize: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  compressedTexSubImage2D(
    ctx: number,
    target: number,
    level: number,
    xoffset: number,
    yoffset: number,
    width: number,
    height: number,
    format: number,
    imageSize: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  compressedTexSubImage3D(
    ctx: number,
    target: number,
    level: number,
    xoffset: number,
    yoffset: number,
    zoffset: number,
    width: number,
    height: number,
    depth: number,
    format: number,
    imageSize: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  copyBufferSubData(
    ctx: number,
    readTarget: number,
    writeTarget: number,
    readOffset: number,
    writeOffset: number,
    size: number,
  ): void;
  copyTexImage2D(
    ctx: number,
    target: number,
    level: number,
    internalformat: number,
    x: number,
    y: number,
    width: number,
    height: number,
    border: number,
  ): void;
  copyTexSubImage2D(
    ctx: number,
    target: number,
    level: number,
    xoffset: number,
    yoffset: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void;
  copyTexSubImage3D(
    ctx: number,
    target: number,
    level: number,
    xoffset: number,
    yoffset: number,
    zoffset: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void;
  createProgram(ctx: number): number;
  createShader(ctx: number, kind: number): number;
  cullFace(ctx: number, mode: number): void;
  deleteBuffers(
    ctx: number,
    n: number,
    buffers: ArrayBuffer | null,
    buffersOffset: number,
    buffersLength: number,
  ): void;
  deleteFramebuffers(
    ctx: number,
    n: number,
    framebuffers: ArrayBuffer | null,
    framebuffersOffset: number,
    framebuffersLength: number,
  ): void;
  deleteProgram(ctx: number, program: number): void;
  deleteQueries(
    ctx: number,
    n: number,
    ids: ArrayBuffer | null,
    idsOffset: number,
    idsLength: number,
  ): void;
  deleteQueriesEXT(
    ctx: number,
    n: number,
    ids: ArrayBuffer | null,
    idsOffset: number,
    idsLength: number,
  ): void;
  deleteRenderbuffers(
    ctx: number,
    n: number,
    renderbuffers: ArrayBuffer | null,
    renderbuffersOffset: number,
    renderbuffersLength: number,
  ): void;
  deleteSamplers(
    ctx: number,
    count: number,
    samplers: ArrayBuffer | null,
    samplersOffset: number,
    samplersLength: number,
  ): void;
  deleteShader(ctx: number, shader: number): void;
  deleteSync(ctx: number, sync: number): void;
  deleteTextures(
    ctx: number,
    n: number,
    textures: ArrayBuffer | null,
    texturesOffset: number,
    texturesLength: number,
  ): void;
  deleteTransformFeedbacks(
    ctx: number,
    n: number,
    ids: ArrayBuffer | null,
    idsOffset: number,
    idsLength: number,
  ): void;
  deleteVertexArrays(
    ctx: number,
    n: number,
    arrays: ArrayBuffer | null,
    arraysOffset: number,
    arraysLength: number,
  ): void;
  deleteVertexArraysOES(
    ctx: number,
    n: number,
    arrays: ArrayBuffer | null,
    arraysOffset: number,
    arraysLength: number,
  ): void;
  depthFunc(ctx: number, func: number): void;
  depthMask(ctx: number, flag: boolean): void;
  depthRangef(ctx: number, n: number, f: number): void;
  detachShader(ctx: number, program: number, shader: number): void;
  disable(ctx: number, cap: number): void;
  disableiOES(ctx: number, target: number, index: number): void;
  disableVertexAttribArray(ctx: number, index: number): void;
  drawArrays(ctx: number, mode: number, first: number, count: number): void;
  drawArraysInstanced(
    ctx: number,
    mode: number,
    first: number,
    count: number,
    instancecount: number,
  ): void;
  drawArraysInstancedANGLE(
    ctx: number,
    mode: number,
    first: number,
    count: number,
    primcount: number,
  ): void;
  drawArraysInstancedBaseInstanceANGLE(
    ctx: number,
    mode: number,
    first: number,
    count: number,
    instanceCount: number,
    baseInstance: number,
  ): void;
  drawBuffers(
    ctx: number,
    n: number,
    bufs: ArrayBuffer | null,
    bufsOffset: number,
    bufsLength: number,
  ): void;
  drawBuffersEXT(
    ctx: number,
    n: number,
    bufs: ArrayBuffer | null,
    bufsOffset: number,
    bufsLength: number,
  ): void;
  drawElements(
    ctx: number,
    mode: number,
    count: number,
    kind: number,
    indices: ArrayBuffer | null,
    indicesOffset: number,
    indicesLength: number,
  ): void;
  drawElementsInstanced(
    ctx: number,
    mode: number,
    count: number,
    kind: number,
    indices: ArrayBuffer | null,
    indicesOffset: number,
    indicesLength: number,
    instancecount: number,
  ): void;
  drawElementsInstancedANGLE(
    ctx: number,
    mode: number,
    count: number,
    kind: number,
    indices: ArrayBuffer | null,
    indicesOffset: number,
    indicesLength: number,
    primcount: number,
  ): void;
  drawElementsInstancedBaseVertexBaseInstanceANGLE(
    ctx: number,
    mode: number,
    count: number,
    kind: number,
    indices: ArrayBuffer | null,
    indicesOffset: number,
    indicesLength: number,
    instanceCount: number,
    baseVertex: number,
    baseInstance: number,
  ): void;
  drawRangeElements(
    ctx: number,
    mode: number,
    start: number,
    end: number,
    count: number,
    kind: number,
    indices: ArrayBuffer | null,
    indicesOffset: number,
    indicesLength: number,
  ): void;
  enable(ctx: number, cap: number): void;
  enableiOES(ctx: number, target: number, index: number): void;
  enableVertexAttribArray(ctx: number, index: number): void;
  endPixelLocalStorageANGLE(
    ctx: number,
    n: number,
    storeops: ArrayBuffer | null,
    storeopsOffset: number,
    storeopsLength: number,
  ): void;
  endQuery(ctx: number, target: number): void;
  endQueryEXT(ctx: number, target: number): void;
  endTransformFeedback(ctx: number): void;
  fenceSync(ctx: number, condition: number, flags: number): number;
  finish(ctx: number): void;
  flush(ctx: number): void;
  framebufferPixelLocalClearValuefvANGLE(
    ctx: number,
    plane: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  framebufferPixelLocalClearValueivANGLE(
    ctx: number,
    plane: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  framebufferPixelLocalClearValueuivANGLE(
    ctx: number,
    plane: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  framebufferRenderbuffer(
    ctx: number,
    target: number,
    attachment: number,
    renderbuffertarget: number,
    renderbuffer: number,
  ): void;
  framebufferTexture2D(
    ctx: number,
    target: number,
    attachment: number,
    textarget: number,
    texture: number,
    level: number,
  ): void;
  framebufferTexture2DMultisampleEXT(
    ctx: number,
    target: number,
    attachment: number,
    textarget: number,
    texture: number,
    level: number,
    samples: number,
  ): void;
  framebufferTextureLayer(
    ctx: number,
    target: number,
    attachment: number,
    texture: number,
    level: number,
    layer: number,
  ): void;
  framebufferTextureMultiviewOVR(
    ctx: number,
    target: number,
    attachment: number,
    texture: number,
    level: number,
    baseViewIndex: number,
    numViews: number,
  ): void;
  framebufferTexturePixelLocalStorageANGLE(
    ctx: number,
    plane: number,
    backingtexture: number,
    level: number,
    layer: number,
    usage: number,
  ): void;
  frontFace(ctx: number, mode: number): void;
  genBuffers(
    ctx: number,
    n: number,
    buffers: ArrayBuffer | null,
    buffersOffset: number,
    buffersLength: number,
  ): void;
  generateMipmap(ctx: number, target: number): void;
  genFramebuffers(
    ctx: number,
    n: number,
    framebuffers: ArrayBuffer | null,
    framebuffersOffset: number,
    framebuffersLength: number,
  ): void;
  genQueries(
    ctx: number,
    n: number,
    ids: ArrayBuffer | null,
    idsOffset: number,
    idsLength: number,
  ): void;
  genQueriesEXT(
    ctx: number,
    n: number,
    ids: ArrayBuffer | null,
    idsOffset: number,
    idsLength: number,
  ): void;
  genRenderbuffers(
    ctx: number,
    n: number,
    renderbuffers: ArrayBuffer | null,
    renderbuffersOffset: number,
    renderbuffersLength: number,
  ): void;
  genSamplers(
    ctx: number,
    count: number,
    samplers: ArrayBuffer | null,
    samplersOffset: number,
    samplersLength: number,
  ): void;
  genTextures(
    ctx: number,
    n: number,
    textures: ArrayBuffer | null,
    texturesOffset: number,
    texturesLength: number,
  ): void;
  genTransformFeedbacks(
    ctx: number,
    n: number,
    ids: ArrayBuffer | null,
    idsOffset: number,
    idsLength: number,
  ): void;
  genVertexArrays(
    ctx: number,
    n: number,
    arrays: ArrayBuffer | null,
    arraysOffset: number,
    arraysLength: number,
  ): void;
  genVertexArraysOES(
    ctx: number,
    n: number,
    arrays: ArrayBuffer | null,
    arraysOffset: number,
    arraysLength: number,
  ): void;
  getActiveAttrib(
    ctx: number,
    program: number,
    index: number,
    bufSize: number,
    length: ArrayBuffer | null,
    lengthOffset: number,
    lengthLength: number,
    size: ArrayBuffer | null,
    sizeOffset: number,
    sizeLength: number,
    kind: ArrayBuffer | null,
    kindOffset: number,
    kindLength: number,
    name: ArrayBuffer | null,
    nameOffset: number,
    nameLength: number,
  ): void;
  getActiveUniform(
    ctx: number,
    program: number,
    index: number,
    bufSize: number,
    length: ArrayBuffer | null,
    lengthOffset: number,
    lengthLength: number,
    size: ArrayBuffer | null,
    sizeOffset: number,
    sizeLength: number,
    kind: ArrayBuffer | null,
    kindOffset: number,
    kindLength: number,
    name: ArrayBuffer | null,
    nameOffset: number,
    nameLength: number,
  ): void;
  getActiveUniformBlockiv(
    ctx: number,
    program: number,
    uniformBlockIndex: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getActiveUniformBlockName(
    ctx: number,
    program: number,
    uniformBlockIndex: number,
    bufSize: number,
    length: ArrayBuffer | null,
    lengthOffset: number,
    lengthLength: number,
    uniformBlockName: ArrayBuffer | null,
    uniformBlockNameOffset: number,
    uniformBlockNameLength: number,
  ): void;
  getActiveUniformsiv(
    ctx: number,
    program: number,
    uniformCount: number,
    uniformIndices: ArrayBuffer | null,
    uniformIndicesOffset: number,
    uniformIndicesLength: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getAttachedShaders(
    ctx: number,
    program: number,
    maxCount: number,
    count: ArrayBuffer | null,
    countOffset: number,
    countLength: number,
    shaders: ArrayBuffer | null,
    shadersOffset: number,
    shadersLength: number,
  ): void;
  getAttribLocation(ctx: number, program: number, name: string): number;
  getBooleanv(
    ctx: number,
    pname: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  getBufferParameteri64v(
    ctx: number,
    target: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getBufferParameteriv(
    ctx: number,
    target: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getError(ctx: number): number;
  getFloatv(
    ctx: number,
    pname: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  getFragDataLocation(ctx: number, program: number, name: string): number;
  getFramebufferAttachmentParameteriv(
    ctx: number,
    target: number,
    attachment: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getFramebufferPixelLocalStorageParameterfvANGLE(
    ctx: number,
    plane: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getFramebufferPixelLocalStorageParameterivANGLE(
    ctx: number,
    plane: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getGraphicsResetStatusEXT(ctx: number): number;
  getInteger64i_v(
    ctx: number,
    target: number,
    index: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  getInteger64v(
    ctx: number,
    pname: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  getIntegeri_v(
    ctx: number,
    target: number,
    index: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  getIntegerv(
    ctx: number,
    pname: number,
    data: ArrayBuffer | null,
    dataOffset: number,
    dataLength: number,
  ): void;
  getInternalformativ(
    ctx: number,
    target: number,
    internalformat: number,
    pname: number,
    count: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getProgramInfoLog(
    ctx: number,
    program: number,
    bufSize: number,
    length: ArrayBuffer | null,
    lengthOffset: number,
    lengthLength: number,
    infoLog: ArrayBuffer | null,
    infoLogOffset: number,
    infoLogLength: number,
  ): void;
  getProgramiv(
    ctx: number,
    program: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getQueryiv(
    ctx: number,
    target: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getQueryivEXT(
    ctx: number,
    target: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getQueryObjecti64vEXT(
    ctx: number,
    id: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getQueryObjectui64vEXT(
    ctx: number,
    id: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getQueryObjectuiv(
    ctx: number,
    id: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getQueryObjectuivEXT(
    ctx: number,
    id: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getRenderbufferParameteriv(
    ctx: number,
    target: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getSamplerParameterfv(
    ctx: number,
    sampler: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getSamplerParameteriv(
    ctx: number,
    sampler: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getShaderInfoLog(
    ctx: number,
    shader: number,
    bufSize: number,
    length: ArrayBuffer | null,
    lengthOffset: number,
    lengthLength: number,
    infoLog: ArrayBuffer | null,
    infoLogOffset: number,
    infoLogLength: number,
  ): void;
  getShaderiv(
    ctx: number,
    shader: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getShaderPrecisionFormat(
    ctx: number,
    shadertype: number,
    precisiontype: number,
    range: ArrayBuffer | null,
    rangeOffset: number,
    rangeLength: number,
    precision: ArrayBuffer | null,
    precisionOffset: number,
    precisionLength: number,
  ): void;
  getShaderSource(
    ctx: number,
    shader: number,
    bufSize: number,
    length: ArrayBuffer | null,
    lengthOffset: number,
    lengthLength: number,
    source: ArrayBuffer | null,
    sourceOffset: number,
    sourceLength: number,
  ): void;
  getSynciv(
    ctx: number,
    sync: number,
    pname: number,
    count: number,
    length: ArrayBuffer | null,
    lengthOffset: number,
    lengthLength: number,
    values: ArrayBuffer | null,
    valuesOffset: number,
    valuesLength: number,
  ): void;
  getTexParameterfv(
    ctx: number,
    target: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getTexParameteriv(
    ctx: number,
    target: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getTransformFeedbackVarying(
    ctx: number,
    program: number,
    index: number,
    bufSize: number,
    length: ArrayBuffer | null,
    lengthOffset: number,
    lengthLength: number,
    size: ArrayBuffer | null,
    sizeOffset: number,
    sizeLength: number,
    kind: ArrayBuffer | null,
    kindOffset: number,
    kindLength: number,
    name: ArrayBuffer | null,
    nameOffset: number,
    nameLength: number,
  ): void;
  getTranslatedShaderSourceANGLE(
    ctx: number,
    shader: number,
    bufSize: number,
    length: ArrayBuffer | null,
    lengthOffset: number,
    lengthLength: number,
    source: ArrayBuffer | null,
    sourceOffset: number,
    sourceLength: number,
  ): void;
  getUniformBlockIndex(
    ctx: number,
    program: number,
    uniformBlockName: string,
  ): number;
  getUniformfv(
    ctx: number,
    program: number,
    location: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getUniformIndices(
    ctx: number,
    program: number,
    uniformCount: number,
    uniformNames: string,
    uniformIndices: ArrayBuffer | null,
    uniformIndicesOffset: number,
    uniformIndicesLength: number,
  ): void;
  getUniformiv(
    ctx: number,
    program: number,
    location: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getUniformLocation(ctx: number, program: number, name: string): number;
  getUniformuiv(
    ctx: number,
    program: number,
    location: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getVertexAttribfv(
    ctx: number,
    index: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getVertexAttribIiv(
    ctx: number,
    index: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getVertexAttribIuiv(
    ctx: number,
    index: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getVertexAttribiv(
    ctx: number,
    index: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  getVertexAttribPointerv(
    ctx: number,
    index: number,
    pname: number,
    pointer: ArrayBuffer | null,
    pointerOffset: number,
    pointerLength: number,
  ): void;
  hint(ctx: number, target: number, mode: number): void;
  invalidateFramebuffer(
    ctx: number,
    target: number,
    numAttachments: number,
    attachments: ArrayBuffer | null,
    attachmentsOffset: number,
    attachmentsLength: number,
  ): void;
  invalidateSubFramebuffer(
    ctx: number,
    target: number,
    numAttachments: number,
    attachments: ArrayBuffer | null,
    attachmentsOffset: number,
    attachmentsLength: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void;
  isBuffer(ctx: number, buffer: number): boolean;
  isEnabled(ctx: number, cap: number): boolean;
  isFramebuffer(ctx: number, framebuffer: number): boolean;
  isProgram(ctx: number, program: number): boolean;
  isQuery(ctx: number, id: number): boolean;
  isQueryEXT(ctx: number, id: number): boolean;
  isRenderbuffer(ctx: number, renderbuffer: number): boolean;
  isSampler(ctx: number, sampler: number): boolean;
  isShader(ctx: number, shader: number): boolean;
  isSync(ctx: number, sync: number): boolean;
  isTexture(ctx: number, texture: number): boolean;
  isTransformFeedback(ctx: number, id: number): boolean;
  isVertexArray(ctx: number, array: number): boolean;
  isVertexArrayOES(ctx: number, array: number): boolean;
  lineWidth(ctx: number, width: number): void;
  linkProgram(ctx: number, program: number): void;
  loseContextCHROMIUM(ctx: number, current: number, other: number): void;
  multiDrawArraysANGLE(
    ctx: number,
    mode: number,
    firsts: ArrayBuffer | null,
    firstsOffset: number,
    firstsLength: number,
    counts: ArrayBuffer | null,
    countsOffset: number,
    countsLength: number,
    drawcount: number,
  ): void;
  multiDrawArraysInstancedANGLE(
    ctx: number,
    mode: number,
    firsts: ArrayBuffer | null,
    firstsOffset: number,
    firstsLength: number,
    counts: ArrayBuffer | null,
    countsOffset: number,
    countsLength: number,
    instanceCounts: ArrayBuffer | null,
    instanceCountsOffset: number,
    instanceCountsLength: number,
    drawcount: number,
  ): void;
  multiDrawArraysInstancedBaseInstanceANGLE(
    ctx: number,
    mode: number,
    firsts: ArrayBuffer | null,
    firstsOffset: number,
    firstsLength: number,
    counts: ArrayBuffer | null,
    countsOffset: number,
    countsLength: number,
    instanceCounts: ArrayBuffer | null,
    instanceCountsOffset: number,
    instanceCountsLength: number,
    baseInstances: ArrayBuffer | null,
    baseInstancesOffset: number,
    baseInstancesLength: number,
    drawCount: number,
  ): void;
  multiDrawElementsANGLE(
    ctx: number,
    mode: number,
    counts: ArrayBuffer | null,
    countsOffset: number,
    countsLength: number,
    kind: number,
    indices: ArrayBuffer | null,
    indicesOffset: number,
    indicesLength: number,
    drawcount: number,
  ): void;
  multiDrawElementsInstancedANGLE(
    ctx: number,
    mode: number,
    counts: ArrayBuffer | null,
    countsOffset: number,
    countsLength: number,
    kind: number,
    indices: ArrayBuffer | null,
    indicesOffset: number,
    indicesLength: number,
    instanceCounts: ArrayBuffer | null,
    instanceCountsOffset: number,
    instanceCountsLength: number,
    drawcount: number,
  ): void;
  multiDrawElementsInstancedBaseVertexBaseInstanceANGLE(
    ctx: number,
    mode: number,
    counts: ArrayBuffer | null,
    countsOffset: number,
    countsLength: number,
    kind: number,
    indices: ArrayBuffer | null,
    indicesOffset: number,
    indicesLength: number,
    instanceCounts: ArrayBuffer | null,
    instanceCountsOffset: number,
    instanceCountsLength: number,
    baseVertices: ArrayBuffer | null,
    baseVerticesOffset: number,
    baseVerticesLength: number,
    baseInstances: ArrayBuffer | null,
    baseInstancesOffset: number,
    baseInstancesLength: number,
    drawCount: number,
  ): void;
  pauseTransformFeedback(ctx: number): void;
  pixelLocalStorageBarrierANGLE(ctx: number): void;
  pixelStorei(ctx: number, pname: number, param: number): void;
  polygonModeANGLE(ctx: number, face: number, mode: number): void;
  polygonOffset(ctx: number, factor: number, units: number): void;
  polygonOffsetClampEXT(
    ctx: number,
    factor: number,
    units: number,
    clamp: number,
  ): void;
  provokingVertexANGLE(ctx: number, provokeMode: number): void;
  queryCounterEXT(ctx: number, id: number, target: number): void;
  readBuffer(ctx: number, src: number): void;
  readPixels(
    ctx: number,
    x: number,
    y: number,
    width: number,
    height: number,
    format: number,
    kind: number,
    pixels: ArrayBuffer | null,
    pixelsOffset: number,
    pixelsLength: number,
  ): void;
  renderbufferStorage(
    ctx: number,
    target: number,
    internalformat: number,
    width: number,
    height: number,
  ): void;
  renderbufferStorageMultisample(
    ctx: number,
    target: number,
    samples: number,
    internalformat: number,
    width: number,
    height: number,
  ): void;
  renderbufferStorageMultisampleANGLE(
    ctx: number,
    target: number,
    samples: number,
    internalformat: number,
    width: number,
    height: number,
  ): void;
  requestExtensionANGLE(ctx: number, name: string): void;
  resumeTransformFeedback(ctx: number): void;
  sampleCoverage(ctx: number, value: number, invert: boolean): void;
  samplerParameterf(
    ctx: number,
    sampler: number,
    pname: number,
    param: number,
  ): void;
  samplerParameterfv(
    ctx: number,
    sampler: number,
    pname: number,
    param: ArrayBuffer | null,
    paramOffset: number,
    paramLength: number,
  ): void;
  samplerParameteri(
    ctx: number,
    sampler: number,
    pname: number,
    param: number,
  ): void;
  samplerParameteriv(
    ctx: number,
    sampler: number,
    pname: number,
    param: ArrayBuffer | null,
    paramOffset: number,
    paramLength: number,
  ): void;
  scissor(
    ctx: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void;
  stencilFunc(ctx: number, func: number, reference: number, mask: number): void;
  stencilFuncSeparate(
    ctx: number,
    face: number,
    func: number,
    reference: number,
    mask: number,
  ): void;
  stencilMask(ctx: number, mask: number): void;
  stencilMaskSeparate(ctx: number, face: number, mask: number): void;
  stencilOp(ctx: number, fail: number, zfail: number, zpass: number): void;
  stencilOpSeparate(
    ctx: number,
    face: number,
    sfail: number,
    dpfail: number,
    dppass: number,
  ): void;
  texImage2D(
    ctx: number,
    target: number,
    level: number,
    internalformat: number,
    width: number,
    height: number,
    border: number,
    format: number,
    kind: number,
    pixels: ArrayBuffer | null,
    pixelsOffset: number,
    pixelsLength: number,
  ): void;
  texImage3D(
    ctx: number,
    target: number,
    level: number,
    internalformat: number,
    width: number,
    height: number,
    depth: number,
    border: number,
    format: number,
    kind: number,
    pixels: ArrayBuffer | null,
    pixelsOffset: number,
    pixelsLength: number,
  ): void;
  texParameterf(
    ctx: number,
    target: number,
    pname: number,
    param: number,
  ): void;
  texParameterfv(
    ctx: number,
    target: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  texParameteri(
    ctx: number,
    target: number,
    pname: number,
    param: number,
  ): void;
  texParameteriv(
    ctx: number,
    target: number,
    pname: number,
    params: ArrayBuffer | null,
    paramsOffset: number,
    paramsLength: number,
  ): void;
  texStorage2D(
    ctx: number,
    target: number,
    levels: number,
    internalformat: number,
    width: number,
    height: number,
  ): void;
  texStorage3D(
    ctx: number,
    target: number,
    levels: number,
    internalformat: number,
    width: number,
    height: number,
    depth: number,
  ): void;
  texSubImage2D(
    ctx: number,
    target: number,
    level: number,
    xoffset: number,
    yoffset: number,
    width: number,
    height: number,
    format: number,
    kind: number,
    pixels: ArrayBuffer | null,
    pixelsOffset: number,
    pixelsLength: number,
  ): void;
  texSubImage3D(
    ctx: number,
    target: number,
    level: number,
    xoffset: number,
    yoffset: number,
    zoffset: number,
    width: number,
    height: number,
    depth: number,
    format: number,
    kind: number,
    pixels: ArrayBuffer | null,
    pixelsOffset: number,
    pixelsLength: number,
  ): void;
  transformFeedbackVaryings(
    ctx: number,
    program: number,
    count: number,
    varyings: string,
    bufferMode: number,
  ): void;
  uniform1f(ctx: number, location: number, v0: number): void;
  uniform1fv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform1i(ctx: number, location: number, v0: number): void;
  uniform1iv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform1ui(ctx: number, location: number, v0: number): void;
  uniform1uiv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform2f(ctx: number, location: number, v0: number, v1: number): void;
  uniform2fv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform2i(ctx: number, location: number, v0: number, v1: number): void;
  uniform2iv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform2ui(ctx: number, location: number, v0: number, v1: number): void;
  uniform2uiv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform3f(
    ctx: number,
    location: number,
    v0: number,
    v1: number,
    v2: number,
  ): void;
  uniform3fv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform3i(
    ctx: number,
    location: number,
    v0: number,
    v1: number,
    v2: number,
  ): void;
  uniform3iv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform3ui(
    ctx: number,
    location: number,
    v0: number,
    v1: number,
    v2: number,
  ): void;
  uniform3uiv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform4f(
    ctx: number,
    location: number,
    v0: number,
    v1: number,
    v2: number,
    v3: number,
  ): void;
  uniform4fv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform4i(
    ctx: number,
    location: number,
    v0: number,
    v1: number,
    v2: number,
    v3: number,
  ): void;
  uniform4iv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniform4ui(
    ctx: number,
    location: number,
    v0: number,
    v1: number,
    v2: number,
    v3: number,
  ): void;
  uniform4uiv(
    ctx: number,
    location: number,
    count: number,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniformBlockBinding(
    ctx: number,
    program: number,
    uniformBlockIndex: number,
    uniformBlockBinding: number,
  ): void;
  uniformMatrix2fv(
    ctx: number,
    location: number,
    count: number,
    transpose: boolean,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniformMatrix2x3fv(
    ctx: number,
    location: number,
    count: number,
    transpose: boolean,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniformMatrix2x4fv(
    ctx: number,
    location: number,
    count: number,
    transpose: boolean,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniformMatrix3fv(
    ctx: number,
    location: number,
    count: number,
    transpose: boolean,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniformMatrix3x2fv(
    ctx: number,
    location: number,
    count: number,
    transpose: boolean,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniformMatrix3x4fv(
    ctx: number,
    location: number,
    count: number,
    transpose: boolean,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniformMatrix4fv(
    ctx: number,
    location: number,
    count: number,
    transpose: boolean,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniformMatrix4x2fv(
    ctx: number,
    location: number,
    count: number,
    transpose: boolean,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  uniformMatrix4x3fv(
    ctx: number,
    location: number,
    count: number,
    transpose: boolean,
    value: ArrayBuffer | null,
    valueOffset: number,
    valueLength: number,
  ): void;
  useProgram(ctx: number, program: number): void;
  validateProgram(ctx: number, program: number): void;
  vertexAttrib1f(ctx: number, index: number, x: number): void;
  vertexAttrib1fv(
    ctx: number,
    index: number,
    v: ArrayBuffer | null,
    vOffset: number,
    vLength: number,
  ): void;
  vertexAttrib2f(ctx: number, index: number, x: number, y: number): void;
  vertexAttrib2fv(
    ctx: number,
    index: number,
    v: ArrayBuffer | null,
    vOffset: number,
    vLength: number,
  ): void;
  vertexAttrib3f(
    ctx: number,
    index: number,
    x: number,
    y: number,
    z: number,
  ): void;
  vertexAttrib3fv(
    ctx: number,
    index: number,
    v: ArrayBuffer | null,
    vOffset: number,
    vLength: number,
  ): void;
  vertexAttrib4f(
    ctx: number,
    index: number,
    x: number,
    y: number,
    z: number,
    w: number,
  ): void;
  vertexAttrib4fv(
    ctx: number,
    index: number,
    v: ArrayBuffer | null,
    vOffset: number,
    vLength: number,
  ): void;
  vertexAttribDivisor(ctx: number, index: number, divisor: number): void;
  vertexAttribDivisorANGLE(ctx: number, index: number, divisor: number): void;
  vertexAttribI4i(
    ctx: number,
    index: number,
    x: number,
    y: number,
    z: number,
    w: number,
  ): void;
  vertexAttribI4iv(
    ctx: number,
    index: number,
    v: ArrayBuffer | null,
    vOffset: number,
    vLength: number,
  ): void;
  vertexAttribI4ui(
    ctx: number,
    index: number,
    x: number,
    y: number,
    z: number,
    w: number,
  ): void;
  vertexAttribI4uiv(
    ctx: number,
    index: number,
    v: ArrayBuffer | null,
    vOffset: number,
    vLength: number,
  ): void;
  vertexAttribIPointer(
    ctx: number,
    index: number,
    size: number,
    kind: number,
    stride: number,
    pointer: ArrayBuffer | null,
    pointerOffset: number,
    pointerLength: number,
  ): void;
  vertexAttribPointer(
    ctx: number,
    index: number,
    size: number,
    kind: number,
    normalized: boolean,
    stride: number,
    pointer: ArrayBuffer | null,
    pointerOffset: number,
    pointerLength: number,
  ): void;
  viewport(
    ctx: number,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void;
  waitSync(ctx: number, sync: number, flags: number, timeout: number): void;
}
