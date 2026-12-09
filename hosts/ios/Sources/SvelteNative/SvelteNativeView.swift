import OSLog
import SvelteNativeCore
import SvelteNativeEngine
import UIKit

private let log = Logger(subsystem: "dev.sveltenative", category: "host")

private let measure: SnMeasure = { context, text, font, maxWidth in
  guard let context, let font else { return SnMeasured(width: 0, height: 0, baseline: 0) }
  return Unmanaged<TextEngine>.fromOpaque(context).takeUnretainedValue().measure(text, font.pointee, maxWidth: maxWidth)
}

private let none = UInt32.max

@MainActor
public final class SvelteNativeView: UIView, SNEngineDelegate {
  public var onSend: ((String) -> Void)?
  public var onReload: (() -> Void)?

  private let textEngine = TextEngine()
  private let name = ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"] ?? UIDevice.current.name
  private var core: OpaquePointer
  private var engine: SNEngine?
  private var script: (data: Data, sourceURL: String)?
  private var isEvaluated = false
  private var views: Dictionary<UInt32, NodeView> = [:]
  private var env: SnEnv?
  private var fontScale: Float?
  private var touch: (touch: UITouch, target: UInt32)?

  public init() {
    core = sn_core_new(Unmanaged.passUnretained(textEngine).toOpaque(), measure)
    super.init(frame: .zero)
    backgroundColor = .white
    isMultipleTouchEnabled = false
    engine = SNEngine(core: core, name: name, delegate: self)
    registerForTraitChanges([UITraitUserInterfaceStyle.self, UITraitPreferredContentSizeCategory.self]) {
      (view: SvelteNativeView, _: UITraitCollection) in view.syncEnv()
    }
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  isolated deinit {
    engine = nil
    sn_core_free(core)
  }

  public func load(_ script: Data, sourceURL: String) {
    self.script = (script, sourceURL)
    evaluateIfReady()
  }

  public func reset() {
    engine = nil
    sn_core_free(core)
    core = sn_core_new(Unmanaged.passUnretained(textEngine).toOpaque(), measure)
    engine = SNEngine(core: core, name: name, delegate: self)
    for view in views.values { view.removeFromSuperview() }
    views = [:]
    env = nil
    touch = nil
    script = nil
    isEvaluated = false
    syncEnv()
  }

  public func receive(_ text: String) {
    engine?.receive(text)
  }

  override public func layoutSubviews() {
    super.layoutSubviews()
    syncEnv()
    evaluateIfReady()
  }

  private func evaluateIfReady() {
    guard !isEvaluated, let script, bounds.width > 0, bounds.height > 0 else { return }
    isEvaluated = true
    syncEnv()
    if engine?.evaluate(script.data, sourceURL: script.sourceURL) != true {
      log.error("evaluating \(script.sourceURL, privacy: .public) failed")
    }
  }

  private func syncEnv() {
    guard bounds.width > 0, bounds.height > 0 else { return }
    let next = SnEnv(
      width: Float(bounds.width),
      height: Float(bounds.height),
      font_scale: fontScale ?? Self.scale(of: traitCollection.preferredContentSizeCategory),
      dark: traitCollection.userInterfaceStyle == .dark,
      hover: false,
      coarse_pointer: true,
      reduced_motion: UIAccessibility.isReduceMotionEnabled)
    guard env.map({ !$0.matches(next) }) ?? true else { return }
    env = next
    sn_core_set_env(core, next)
    if isEvaluated { render() }
  }

  private static func scale(of category: UIContentSizeCategory) -> Float {
    let traits = UITraitCollection(preferredContentSizeCategory: category)
    return Float(UIFontMetrics.default.scaledValue(for: 100, compatibleWith: traits) / 100)
  }

  private func render() {
    var count = 0
    guard let pointer = sn_core_render(core, &count) else { return }
    let nodes = UnsafeBufferPointer(start: pointer, count: count).map(Node.init)
    let scale = traitCollection.displayScale
    let snap = { (value: CGFloat) in (value * scale).rounded() / scale }

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    var live = Set<UInt32>()
    var nextIndex: Dictionary<UInt32, Int> = [:]
    var origins: Dictionary<UInt32, CGPoint> = [:]
    var buttonOf: Dictionary<UInt32, UInt32> = [:]
    var labels: Dictionary<UInt32, Array<String>> = [:]

    for node in nodes {
      let view = views[node.id] ?? NodeView()
      views[node.id] = view
      live.insert(node.id)

      let parent: UIView = node.parent == none ? self : views[node.parent] ?? self
      let index = nextIndex[node.parent, default: 0]
      nextIndex[node.parent] = index + 1
      if view.superview !== parent || index >= parent.subviews.count || parent.subviews[index] !== view {
        parent.insertSubview(view, at: index)
      }

      let parentOrigin = origins[node.parent] ?? .zero
      let exact = node.frame.offsetBy(dx: parentOrigin.x, dy: parentOrigin.y)
      let snapped = CGRect(
        x: snap(exact.minX), y: snap(exact.minY),
        width: snap(exact.maxX) - snap(exact.minX), height: snap(exact.maxY) - snap(exact.minY))
      origins[node.id] = snapped.origin
      let frame = snapped.offsetBy(dx: -parentOrigin.x, dy: -parentOrigin.y)

      view.update(node, frame: frame, text: textEngine)

      let isButton = node.tag == "button"
      let button = isButton ? node.id : buttonOf[node.parent]
      if let button { buttonOf[node.id] = button }
      if !node.text.isEmpty, node.visible, let button {
        labels[button, default: []].append(node.text.trimmingCharacters(in: .whitespacesAndNewlines))
      }
      view.isAccessibilityElement = node.visible && (isButton || (button == nil && !node.text.isEmpty))
      view.accessibilityLabel = node.text.trimmingCharacters(in: .whitespacesAndNewlines)
      view.accessibilityTraits =
        isButton
        ? (node.disabled ? [.button, .notEnabled] : .button)
        : node.text.isEmpty ? .none : .staticText
    }
    for (button, parts) in labels {
      views[button]?.accessibilityLabel = parts.joined(separator: " ")
    }
    for (id, view) in views where !live.contains(id) {
      view.removeFromSuperview()
      views[id] = nil
    }
    CATransaction.commit()
  }

  private func press(at point: CGPoint) -> UInt32 {
    let target = sn_core_hit_test(core, Float(point.x), Float(point.y))
    sn_core_press(core, target)
    render()
    return target
  }

  private func release(_ target: UInt32, at point: CGPoint?) {
    sn_core_press(core, none)
    render()
    guard target != none, let point, sn_core_hit_test(core, Float(point.x), Float(point.y)) == target else { return }
    _ = engine?.dispatch(target, type: "click")
  }

  override public func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard touch == nil, let first = touches.first else { return }
    touch = (first, press(at: first.location(in: self)))
  }

  override public func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let touch, touches.contains(touch.touch) else { return }
    self.touch = nil
    release(touch.target, at: touch.touch.location(in: self))
  }

  override public func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let touch, touches.contains(touch.touch) else { return }
    self.touch = nil
    release(touch.target, at: nil)
  }

  public func engineDidApply() {
    render()
  }

  public func engineScreenshot() -> String {
    let format = UIGraphicsImageRendererFormat(for: traitCollection)
    let png = UIGraphicsImageRenderer(bounds: bounds, format: format).pngData { context in
      if window == nil || !drawHierarchy(in: bounds, afterScreenUpdates: true) {
        layer.render(in: context.cgContext)
      }
    }
    return png.base64EncodedString()
  }

  public func engineTap(x: Double, y: Double) {
    let point = CGPoint(x: x, y: y)
    release(press(at: point), at: point)
  }

  public func engineSetEnv(_ env: Dictionary<String, NSNumber>) {
    if let dark = env["dark"]?.boolValue {
      overrideUserInterfaceStyle = dark ? .dark : .light
    }
    if let scale = env["fontScale"]?.floatValue {
      fontScale = scale
      let categories: Array<UIContentSizeCategory> = [
        .extraSmall, .small, .medium, .large, .extraLarge, .extraExtraLarge, .extraExtraExtraLarge,
        .accessibilityMedium, .accessibilityLarge, .accessibilityExtraLarge, .accessibilityExtraExtraLarge,
        .accessibilityExtraExtraExtraLarge,
      ]
      traitOverrides.preferredContentSizeCategory =
        categories.min { abs(Self.scale(of: $0) - scale) < abs(Self.scale(of: $1) - scale) } ?? .large
    }
    updateTraitsIfNeeded()
    syncEnv()
  }

  public func engineSend(_ text: String) {
    onSend?(text)
  }

  public func engineReload() {
    DispatchQueue.main.async { [weak self] in self?.onReload?() }
  }
}

extension SnEnv {
  fileprivate func matches(_ other: SnEnv) -> Bool {
    width == other.width && height == other.height && font_scale == other.font_scale && dark == other.dark
      && hover == other.hover && coarse_pointer == other.coarse_pointer && reduced_motion == other.reduced_motion
  }
}
