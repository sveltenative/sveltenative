export function illegal(): TypeError {
  return new TypeError("Illegal invocation");
}

export function slotted<T extends object>(): {
  slots: WeakMap<object, T>;
  slot: (self: object) => T;
} {
  const slots = new WeakMap<object, T>();
  return {
    slots,
    slot: (self) => {
      const found = slots.get(self);
      if (found == null) throw illegal();
      return found;
    },
  };
}

export function idl(
  type: { prototype: object; name: string },
  constants: Record<string, number> = {},
  name = type.name,
): void {
  const { prototype } = type;
  for (const target of [prototype, type])
    for (const key of Object.getOwnPropertyNames(target)) {
      if (["constructor", "length", "name", "prototype"].includes(key))
        continue;
      const descriptor = Object.getOwnPropertyDescriptor(target, key);
      if (descriptor?.configurable === true)
        Object.defineProperty(target, key, { ...descriptor, enumerable: true });
    }
  for (const [key, value] of Object.entries(constants))
    for (const target of [type, prototype])
      Object.defineProperty(target, key, {
        value,
        writable: false,
        enumerable: true,
        configurable: false,
      });
  Object.defineProperty(prototype, Symbol.toStringTag, {
    configurable: true,
    value: name,
  });
}

export function mixin(
  type: { prototype: object },
  ...sources: Array<{ prototype: object }>
): void {
  for (const source of sources)
    for (const key of Reflect.ownKeys(source.prototype)) {
      const descriptor = Object.getOwnPropertyDescriptor(source.prototype, key);
      if (
        key !== "constructor" &&
        descriptor != null &&
        !Object.hasOwn(type.prototype, key)
      )
        Object.defineProperty(type.prototype, key, descriptor);
    }
}

export function unsupportedIndex(
  name: string,
  key: string,
  isDelete = false,
): TypeError {
  return new TypeError(
    isDelete
      ? `Failed to delete an indexed property [${key}] from '${name}': Index property deleter is not supported.`
      : `Failed to set an indexed property [${key}] on '${name}': Indexed property setter is not supported.`,
  );
}

export function unsupportedName(
  name: string,
  key: string,
  isDelete = false,
): TypeError {
  return new TypeError(
    isDelete
      ? `Failed to delete a named property '${key}' from '${name}': Named property deleter is not supported.`
      : `Failed to set a named property '${key}' on '${name}': Named property setter is not supported.`,
  );
}

const CONSTRUCTIBLE = new Set(
  `
ClipboardItem
AbortController AnalyserNode Animation AnimationEvent AnimationPlaybackEvent
Audio AudioBuffer AudioBufferSourceNode AudioContext AudioData
AudioProcessingEvent AudioWorkletNode BeforeInstallPromptEvent
BiquadFilterNode Blob BlobEvent BroadcastChannel ByteLengthQueuingStrategy
CSSKeywordValue CSSMathClamp CSSMathInvert CSSMathMax CSSMathMin
CSSMathNegate CSSMathProduct CSSMathSum CSSMatrixComponent CSSPerspective
CSSPositionValue CSSRotate CSSScale CSSSkew CSSSkewX CSSSkewY CSSStyleSheet
CSSTransformValue CSSTranslate CSSUnitValue CSSUnparsedValue
CSSVariableReferenceValue CanvasPaintEvent ChannelMergerNode
ChannelSplitterNode CharacterBoundsUpdateEvent ClipboardEvent CloseEvent
CloseWatcher CommandEvent Comment CompositionEvent CompressionStream
ConstantSourceNode ContentVisibilityAutoStateChangeEvent ConvolverNode
CountQueuingStrategy CustomElementRegistry CustomEvent DOMError DOMException
DOMMatrix DOMMatrixReadOnly DOMParser DOMPoint DOMPointReadOnly DOMQuad
DOMRect DOMRectReadOnly DataTransfer DecompressionStream DelayNode Document
DocumentFragment DocumentPictureInPictureEvent DocumentTimeline DragEvent
DynamicsCompressorNode EditContext ElementGeometryUpdateEvent
EncodedAudioChunk EncodedVideoChunk ErrorEvent Event EventSource EventTarget
File FileReader FocusEvent FontFace FontFaceSetLoadEvent FormData
FormDataEvent GainNode GamepadEvent HTMLAnchorElement HTMLAreaElement
HTMLAudioElement HTMLBRElement HTMLBaseElement HTMLBodyElement
HTMLButtonElement HTMLCanvasElement HTMLDListElement HTMLDataElement
HTMLDataListElement HTMLDetailsElement HTMLDialogElement
HTMLDirectoryElement HTMLDivElement HTMLElement HTMLEmbedElement
HTMLFencedFrameElement HTMLFieldSetElement HTMLFontElement HTMLFormElement
HTMLFrameElement HTMLFrameSetElement HTMLGeolocationElement HTMLHRElement
HTMLHeadElement HTMLHeadingElement HTMLHtmlElement HTMLIFrameElement
HTMLImageElement HTMLInputElement HTMLInstallElement HTMLLIElement
HTMLLabelElement HTMLLegendElement HTMLLinkElement HTMLMapElement
HTMLMarqueeElement HTMLMenuElement HTMLMetaElement HTMLMeterElement
HTMLModElement HTMLOListElement HTMLObjectElement HTMLOptGroupElement
HTMLOptionElement HTMLOutputElement HTMLParagraphElement HTMLParamElement
HTMLPictureElement HTMLPreElement HTMLProgressElement HTMLQuoteElement
HTMLScriptElement HTMLSelectElement HTMLSelectedContentElement
HTMLSlotElement HTMLSourceElement HTMLSpanElement HTMLStyleElement
HTMLTableCaptionElement HTMLTableCellElement HTMLTableColElement
HTMLTableElement HTMLTableRowElement HTMLTableSectionElement
HTMLTemplateElement HTMLTextAreaElement HTMLTimeElement HTMLTitleElement
HTMLTrackElement HTMLUListElement HTMLVideoElement HashChangeEvent Headers
Highlight IDBVersionChangeEvent IIRFilterNode Image ImageData
InputDeviceCapabilities InputEvent InstallResultEvent InterestEvent
IntersectionObserver KeyboardEvent KeyframeEffect
MediaElementAudioSourceNode MediaEncryptedEvent MediaMetadata
MediaQueryListEvent MediaRecorder MediaSource MediaStream
MediaStreamAudioDestinationNode MediaStreamAudioSourceNode MediaStreamEvent
MediaStreamTrackEvent MediaStreamTrackGenerator MediaStreamTrackProcessor
MessageChannel MessageEvent MouseEvent MutationObserver NavigateEvent
NavigationCurrentEntryChangeEvent Notification Observable
OfflineAudioCompletionEvent OfflineAudioContext OffscreenCanvas Option
Origin OscillatorNode OverconstrainedError PageRevealEvent PageSwapEvent
PageTransitionEvent PannerNode Path2D PerformanceMark PerformanceObserver
PeriodicWave PictureInPictureEvent PointerEvent PopStateEvent Profiler
ProgressEvent PromiseRejectionEvent QuotaExceededError
RTCDTMFToneChangeEvent RTCDataChannelEvent RTCEncodedAudioFrame
RTCEncodedVideoFrame RTCError RTCErrorEvent RTCIceCandidate
RTCPeerConnection RTCPeerConnectionIceErrorEvent RTCPeerConnectionIceEvent
RTCRtpScriptTransform RTCSessionDescription RTCTrackEvent Range
ReadableStream ReadableStreamBYOBReader ReadableStreamDefaultReader
ReportingObserver Request ResizeObserver Response Sanitizer ScrollTimeline
SecurityPolicyViolationEvent SharedWorker SpeechGrammar SpeechGrammarList
SpeechRecognition SpeechRecognitionErrorEvent SpeechRecognitionEvent
SpeechSynthesisErrorEvent SpeechSynthesisEvent SpeechSynthesisUtterance
StaticRange StereoPannerNode StorageEvent SubmitEvent TaskController
TaskPriorityChangeEvent Text TextDecoder TextDecoderStream TextEncoder
TextEncoderStream TextFormat TextFormatUpdateEvent TextUpdateEvent
TimelineTrigger ToggleEvent Touch TouchEvent TrackEvent TransformStream
TransitionEvent UIEvent URL URLPattern URLSearchParams VTTCue
VideoColorSpace VideoFrame ViewTimeline VirtualKeyboardGeometryChangeEvent
WaveShaperNode WebGLContextEvent WebKitCSSMatrix WebKitMutationObserver
WebSocket WebSocketError WebSocketStream WheelEvent
WindowControlsOverlayGeometryChangeEvent Worker WritableStream
WritableStreamDefaultWriter XMLHttpRequest XMLSerializer XPathEvaluator
`
    .trim()
    .split(/\s+/),
);

const ILLEGAL = new Set(
  `
AbortSignal AbstractRange AnimationEffect AnimationTimeline AnimationTrigger
Attr AudioDestinationNode AudioListener AudioNode AudioParam AudioParamMap
AudioScheduledSourceNode AudioSinkInfo BackgroundFetchManager
BackgroundFetchRecord BackgroundFetchRegistration BarProp BaseAudioContext
BeforeUnloadEvent BluetoothUUID BrowserCaptureMediaStreamTrack CDATASection
CSPViolationReportBody CSSAnimation CSSConditionRule CSSContainerRule
CSSCounterStyleRule CSSFontFaceRule CSSFontFeatureValuesRule
CSSFontPaletteValuesRule CSSFunctionDeclarations CSSFunctionDescriptors
CSSFunctionRule CSSGroupingRule CSSImageValue CSSImportRule CSSKeyframeRule
CSSKeyframesRule CSSLayerBlockRule CSSLayerStatementRule CSSMarginRule
CSSMathValue CSSMediaRule CSSNamespaceRule CSSNestedDeclarations
CSSNumericArray CSSNumericValue CSSPageRule CSSPositionTryDescriptors
CSSPositionTryRule CSSPropertyRule CSSPseudoElement CSSRule CSSRuleList
CSSScopeRule CSSStartingStyleRule CSSStyleDeclaration CSSStyleRule
CSSStyleValue CSSSupportsRule CSSTransformComponent CSSTransition
CSSViewTransitionRule CanvasCaptureMediaStreamTrack CanvasGradient
CanvasPattern CanvasRenderingContext2D CaretPosition ChapterInformation
CharacterData CrashReportContext CropTarget Crypto CryptoKey CustomStateSet
DOMImplementation DOMRectList DOMStringList DOMStringMap DOMTokenList
DataTransferItem DataTransferItemList DelegatedInkTrailPresenter
DocumentType Element ElementImage ElementInternals EventCounts External
FeaturePolicy Fence FencedFrameConfig FileList FontFaceSet FragmentDirective
Gamepad GamepadButton GamepadHapticActuator Geolocation
GeolocationCoordinates GeolocationPosition GeolocationPositionError
HTMLAllCollection HTMLCameraElement HTMLCollection HTMLDocument
HTMLFormControlsCollection HTMLMediaElement HTMLMicrophoneElement
HTMLOptionsCollection HTMLUnknownElement HTMLUserMediaElement
HighlightRegistry History IDBCursor IDBCursorWithValue IDBDatabase
IDBFactory IDBIndex IDBKeyRange IDBObjectStore IDBOpenDBRequest IDBRecord
IDBRequest IDBTransaction IdleDeadline ImageBitmap
ImageBitmapRenderingContext Ink InputDeviceInfo IntegrityViolationReportBody
InteractionContentfulPaint IntersectionObserverEntry LargestContentfulPaint
LaunchParams LaunchQueue LayoutShift LayoutShiftAttribution Location
MathMLElement MediaCapabilities MediaError MediaList MediaQueryList
MediaSession MediaSourceHandle MediaStreamTrack MediaStreamTrackAudioStats
MediaStreamTrackVideoStats MessagePort MimeType MimeTypeArray MutationRecord
NamedNodeMap Navigation NavigationActivation NavigationDestination
NavigationHistoryEntry NavigationPrecommitController NavigationTransition
Navigator NavigatorUAData NetworkInformation Node NodeIterator NodeList
NodeRange NotRestoredReasonDetails NotRestoredReasons
OffscreenCanvasRenderingContext2D OpaqueRange Performance
PerformanceElementTiming PerformanceEntry PerformanceEventTiming
PerformanceLongAnimationFrameTiming PerformanceLongTaskTiming
PerformanceMeasure PerformanceNavigation PerformanceNavigationTiming
PerformanceObserverEntryList PerformancePaintTiming
PerformanceResourceTiming PerformanceScriptTiming PerformanceServerTiming
PerformanceSoftNavigation PerformanceTiming PerformanceTimingConfidence
PeriodicSyncManager PermissionStatus Permissions PermissionsPolicy
PictureInPictureWindow Plugin PluginArray ProcessingInstruction PushManager
PushSubscription PushSubscriptionOptions RTCCertificate RTCDTMFSender
RTCDataChannel RTCDtlsTransport RTCIceTransport RTCRtpReceiver RTCRtpSender
RTCRtpTransceiver RTCSctpTransport RTCStatsReport RadioNodeList
ReadableByteStreamController ReadableStreamBYOBRequest
ReadableStreamDefaultController RemotePlayback ReportBody
ResizeObserverEntry ResizeObserverSize RestrictionTarget SVGAElement
SVGAngle SVGAnimateElement SVGAnimateMotionElement
SVGAnimateTransformElement SVGAnimatedAngle SVGAnimatedBoolean
SVGAnimatedEnumeration SVGAnimatedInteger SVGAnimatedLength
SVGAnimatedLengthList SVGAnimatedNumber SVGAnimatedNumberList
SVGAnimatedPreserveAspectRatio SVGAnimatedRect SVGAnimatedString
SVGAnimatedTransformList SVGAnimationElement SVGCircleElement
SVGClipPathElement SVGComponentTransferFunctionElement SVGDefsElement
SVGDescElement SVGElement SVGEllipseElement SVGFEBlendElement
SVGFEColorMatrixElement SVGFEComponentTransferElement SVGFECompositeElement
SVGFEConvolveMatrixElement SVGFEDiffuseLightingElement
SVGFEDisplacementMapElement SVGFEDistantLightElement SVGFEDropShadowElement
SVGFEFloodElement SVGFEFuncAElement SVGFEFuncBElement SVGFEFuncGElement
SVGFEFuncRElement SVGFEGaussianBlurElement SVGFEImageElement
SVGFEMergeElement SVGFEMergeNodeElement SVGFEMorphologyElement
SVGFEOffsetElement SVGFEPointLightElement SVGFESpecularLightingElement
SVGFESpotLightElement SVGFETileElement SVGFETurbulenceElement
SVGFilterElement SVGForeignObjectElement SVGGElement SVGGeometryElement
SVGGradientElement SVGGraphicsElement SVGImageElement SVGLength
SVGLengthList SVGLineElement SVGLinearGradientElement SVGMPathElement
SVGMarkerElement SVGMaskElement SVGMatrix SVGMetadataElement SVGNumber
SVGNumberList SVGPathElement SVGPatternElement SVGPoint SVGPointList
SVGPolygonElement SVGPolylineElement SVGPreserveAspectRatio
SVGRadialGradientElement SVGRect SVGRectElement SVGSVGElement
SVGScriptElement SVGSetElement SVGStopElement SVGStringList SVGStyleElement
SVGSwitchElement SVGSymbolElement SVGTSpanElement SVGTextContentElement
SVGTextElement SVGTextPathElement SVGTextPositioningElement SVGTitleElement
SVGTransform SVGTransformList SVGUnitTypes SVGUseElement SVGViewElement
Scheduler Scheduling Screen ScreenOrientation ScriptProcessorNode Selection
ShadowRoot SnapEvent SourceBuffer SourceBufferList SpeechSynthesis
SpeechSynthesisVoice Storage StorageManager StylePropertyMap
StylePropertyMapReadOnly StyleSheet StyleSheetList Subscriber SubtleCrypto
SyncManager TaskAttributionTiming TaskSignal TextEvent TextMetrics TextTrack
TextTrackCue TextTrackCueList TextTrackList TimeRanges TimelineTriggerRange
TimelineTriggerRangeList TouchList TransformStreamDefaultController
TreeWalker TrustedHTML TrustedHTMLParserOptions TrustedScript
TrustedScriptURL TrustedTypePolicy TrustedTypePolicyFactory UserActivation
ValidityState VideoPlaybackQuality ViewTransition ViewTransitionTypeSet
Viewport VisibilityStateEntry VisualViewport WebGL2RenderingContext
WebGLActiveInfo WebGLBuffer WebGLFramebuffer WebGLObject WebGLProgram
WebGLQuery WebGLRenderbuffer WebGLRenderingContext WebGLSampler WebGLShader
WebGLShaderPrecisionFormat WebGLSync WebGLTexture WebGLTransformFeedback
WebGLUniformLocation WebGLVertexArrayObject Window WindowControlsOverlay
WritableStreamDefaultController XMLDocument XMLHttpRequestEventTarget
XMLHttpRequestUpload XPathExpression XPathResult
`
    .trim()
    .split(/\s+/),
);

type Interface = ((...args: Array<unknown>) => unknown) & {
  prototype: unknown;
};

const exposed = new WeakMap<object, Interface>();
const proxies = new WeakSet<object>();

export function newOperatorError(name: string): TypeError {
  return new TypeError(
    `Failed to construct '${name}': Please use the 'new' operator, this DOM object constructor cannot be called as a function.`,
  );
}

function expose(raw: Interface, name: string): Interface {
  const known = exposed.get(raw);
  if (known != null) return known;
  const proxy: Interface = new Proxy(raw, {
    apply() {
      throw CONSTRUCTIBLE.has(name)
        ? newOperatorError(name)
        : new TypeError("Illegal constructor");
    },
    construct(target, args, newTarget) {
      if (!CONSTRUCTIBLE.has(name))
        throw new TypeError(
          `Failed to construct '${name}': Illegal constructor`,
        );
      return Reflect.construct(
        target,
        args,
        newTarget === proxy ? target : newTarget,
      ) as object;
    },
    getPrototypeOf(target) {
      const parent = Reflect.getPrototypeOf(target);
      return (parent == null ? undefined : exposed.get(parent)) ?? parent;
    },
  });
  exposed.set(raw, proxy);
  proxies.add(proxy);
  const { prototype } = raw;
  const descriptor =
    prototype == null || typeof prototype !== "object"
      ? undefined
      : Object.getOwnPropertyDescriptor(prototype, "constructor");
  if (descriptor?.value === raw && descriptor.configurable === true)
    Object.defineProperty(prototype, "constructor", {
      ...descriptor,
      value: proxy,
    });
  return proxy;
}

export function exposeInterfaces(scope: object = globalThis): void {
  for (const name of Object.getOwnPropertyNames(scope)) {
    if (!/^[A-Z]/.test(name)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(scope, name);
    const value: unknown = descriptor?.value;
    if (
      descriptor == null ||
      typeof value !== "function" ||
      proxies.has(value) ||
      !Object.hasOwn(value, "prototype") ||
      Function.prototype.toString.call(value).includes("[native code]") ||
      !(CONSTRUCTIBLE.has(name) || ILLEGAL.has(name))
    )
      continue;
    Object.defineProperty(scope, name, {
      ...descriptor,
      value: expose(value as Interface, name),
    });
  }
}
