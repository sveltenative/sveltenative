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
public final class SvelteNativeView: UIView {
  private let textEngine = TextEngine()
  private let core: OpaquePointer
  private var engine: SNEngine?
  private let bytecode: Data
  private let sourceURL: String
  private var views: Dictionary<UInt32, NodeView> = [:]
  private var env: SnEnv?
  private var isLoaded = false
  private var touch: (touch: UITouch, target: UInt32)?

  public init(bytecode: Data, sourceURL: String) {
    self.bytecode = bytecode
    self.sourceURL = sourceURL
    core = sn_core_new(Unmanaged.passUnretained(textEngine).toOpaque(), measure)
    super.init(frame: .zero)
    backgroundColor = .white
    isMultipleTouchEnabled = false
    engine = SNEngine(core: core) { [weak self] in self?.render() }
    registerForTraitChanges([UITraitUserInterfaceStyle.self, UITraitPreferredContentSizeCategory.self]) {
      (view: SvelteNativeView, _: UITraitCollection) in view.syncEnv()
    }
  }

  public convenience init(contentsOf url: URL) throws {
    try self.init(bytecode: Data(contentsOf: url), sourceURL: url.lastPathComponent)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  isolated deinit {
    engine = nil
    sn_core_free(core)
  }

  override public func layoutSubviews() {
    super.layoutSubviews()
    guard bounds.width > 0, bounds.height > 0 else { return }
    syncEnv()
    if !isLoaded {
      isLoaded = true
      if engine?.evaluate(bytecode, sourceURL: sourceURL) != true {
        log.error("evaluating \(self.sourceURL, privacy: .public) failed")
      }
    }
  }

  private func syncEnv() {
    let next = SnEnv(
      width: Float(bounds.width),
      height: Float(bounds.height),
      font_scale: Float(UIFontMetrics.default.scaledValue(for: 100, compatibleWith: traitCollection) / 100),
      dark: traitCollection.userInterfaceStyle == .dark,
      hover: false,
      coarse_pointer: true,
      reduced_motion: UIAccessibility.isReduceMotionEnabled)
    guard env.map({ !$0.matches(next) }) ?? true else { return }
    env = next
    sn_core_set_env(core, next)
    if isLoaded { render() }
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
    var sizes: Dictionary<UInt32, CGSize> = [:]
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
      sizes[node.id] = node.frame.size
      let frame = snapped.offsetBy(dx: -parentOrigin.x, dy: -parentOrigin.y)

      let inset = node.text.isEmpty ? .zero : contentInset(node, parentWidth: sizes[node.parent]?.width ?? bounds.width)
      view.update(node, frame: frame, contentInset: inset, text: textEngine)

      let isButton = engine?.tag(of: node.id) == "button"
      let button = isButton ? node.id : buttonOf[node.parent]
      if let button { buttonOf[node.id] = button }
      if !node.text.isEmpty, node.visible, let button {
        labels[button, default: []].append(node.text.trimmingCharacters(in: .whitespacesAndNewlines))
      }
      view.isAccessibilityElement = node.visible && (isButton || (button == nil && !node.text.isEmpty))
      view.accessibilityLabel = node.text.trimmingCharacters(in: .whitespacesAndNewlines)
      view.accessibilityTraits =
        isButton
        ? (engine?.isDisabled(node.id) == true ? [.button, .notEnabled] : .button)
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

  private func contentInset(_ node: Node, parentWidth: CGFloat) -> UIEdgeInsets {
    let padding = ["top", "right", "bottom", "left"].map { length(computed(node.id, "padding-\($0)"), basis: parentWidth) }
    let border = node.borderWidths
    return UIEdgeInsets(
      top: padding[0] + border[0], left: padding[3] + border[3],
      bottom: padding[2] + border[2], right: padding[1] + border[1])
  }

  private func computed(_ id: UInt32, _ property: String) -> String {
    var property = property
    return property.withUTF8 { bytes in
      String(sn_core_computed(core, id, SnStr(ptr: bytes.baseAddress, len: bytes.count)))
    }
  }

  private func length(_ value: String, basis: CGFloat) -> CGFloat {
    var total: CGFloat = 0
    for token in value.split(whereSeparator: { "() +".contains($0) }) {
      if token.hasSuffix("px"), let px = Double(token.dropLast(2)) {
        total += px
      } else if token.hasSuffix("%"), let percent = Double(token.dropLast()) {
        total += percent / 100 * basis
      }
    }
    return total
  }

  private func target(of touch: UITouch) -> UInt32 {
    let point = touch.location(in: self)
    return sn_core_hit_test(core, Float(point.x), Float(point.y))
  }

  private func press(_ target: UInt32) {
    sn_core_press(core, target)
    render()
    if target != none {
      log.debug("pressed \(target) background \(self.computed(target, "background-color"), privacy: .public)")
    }
  }

  override public func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard touch == nil, let first = touches.first else { return }
    let target = target(of: first)
    touch = (first, target)
    press(target)
  }

  override public func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let touch, touches.contains(touch.touch) else { return }
    self.touch = nil
    press(none)
    if touch.target != none, target(of: touch.touch) == touch.target {
      _ = engine?.dispatch(touch.target, type: "click")
    }
  }

  override public func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let touch, touches.contains(touch.touch) else { return }
    self.touch = nil
    press(none)
  }
}

extension SnEnv {
  fileprivate func matches(_ other: SnEnv) -> Bool {
    width == other.width && height == other.height && font_scale == other.font_scale && dark == other.dark
      && hover == other.hover && coarse_pointer == other.coarse_pointer && reduced_motion == other.reduced_motion
  }
}
