import OSLog
import SvelteNativeCore
import SvelteNativeEngine
import UIKit
import UIKit.UIGestureRecognizerSubclass

private let log = Logger(subsystem: "dev.sveltenative", category: "host")

private let measure: SnMeasure = { context, text, font, maxWidth in
  guard let context, let font else { return SnMeasured(width: 0, height: 0, baseline: 0) }
  return Unmanaged<TextEngine>.fromOpaque(context).takeUnretainedValue().measure(text, font.pointee, maxWidth: maxWidth)
}

private let none = UInt32.max

@MainActor
public final class SvelteNativeView: UIView, SNEngineDelegate, TextControlOwner, UIScrollViewDelegate {
  public var onSend: ((String) -> Void)?
  public var onReload: (() -> Void)?

  private let textEngine = TextEngine()
  private let storage: Storage
  private let name = ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"] ?? UIDevice.current.name
  private let root = Scroller(nodeID: 0)
  private let touches = TouchRecognizer()
  private var core: OpaquePointer
  private var engine: SNEngine?
  private var script: (data: Data, sourceURL: String)?
  private var isEvaluated = false
  private var views: Dictionary<UInt32, NodeView> = [:]
  private var parents: Dictionary<UInt32, UInt32> = [:]
  private var reported: Dictionary<UInt32, CGPoint> = [:]
  private var env: SnEnv?
  private var fontScale: Float?
  private var pressed: UInt32?
  private var focusedControl: (any TextControl)?
  private var pendingFocus: UInt32?
  private var isProgrammatic = false
  private var keyboardInset: CGFloat = 0

  public init(origin: String = Bundle.main.bundleIdentifier ?? "app") {
    storage = Storage(origin: origin)
    core = sn_core_new(Unmanaged.passUnretained(textEngine).toOpaque(), measure)
    super.init(frame: .zero)
    backgroundColor = .white
    isMultipleTouchEnabled = false
    root.delegate = self
    addSubview(root)
    touches.onBegan = { [weak self] point in self?.pressed = self?.press(at: point) }
    touches.onEnded = { [weak self] point in
      guard let self, let target = pressed else { return }
      pressed = nil
      release(target, at: point)
    }
    addGestureRecognizer(touches)
    engine = SNEngine(core: core, name: name, delegate: self)
    registerForTraitChanges([UITraitUserInterfaceStyle.self, UITraitPreferredContentSizeCategory.self]) {
      (view: SvelteNativeView, _: UITraitCollection) in view.syncEnv()
    }
    let center = NotificationCenter.default
    center.addObserver(
      self, selector: #selector(keyboardChanged(_:)), name: UIResponder.keyboardWillChangeFrameNotification, object: nil
    )
    center.addObserver(
      self, selector: #selector(keyboardChanged(_:)), name: UIResponder.keyboardWillHideNotification, object: nil)
    center.addObserver(
      self, selector: #selector(flushStorage), name: UIApplication.didEnterBackgroundNotification, object: nil)
    center.addObserver(
      self, selector: #selector(flushStorage), name: UIApplication.willTerminateNotification, object: nil)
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
    if let focusedControl { programmatic { _ = focusedControl.resignFirstResponder() } }
    engine = nil
    sn_core_free(core)
    core = sn_core_new(Unmanaged.passUnretained(textEngine).toOpaque(), measure)
    engine = SNEngine(core: core, name: name, delegate: self)
    for view in views.values { view.removeFromSuperview() }
    views = [:]
    parents = [:]
    reported = [:]
    env = nil
    pressed = nil
    pendingFocus = nil
    script = nil
    isEvaluated = false
    root.contentOffset = .zero
    syncEnv()
  }

  public func receive(_ text: String) {
    engine?.receive(text)
  }

  override public func layoutSubviews() {
    super.layoutSubviews()
    if root.frame != bounds { root.frame = bounds }
    syncEnv()
    evaluateIfReady()
  }

  override public func safeAreaInsetsDidChange() {
    super.safeAreaInsetsDidChange()
    updateInsets()
    syncEnv()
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
    let safe = safeAreaInsets
    let next = SnEnv(
      width: Float(bounds.width),
      height: Float(bounds.height),
      font_scale: fontScale ?? Self.scale(of: traitCollection.preferredContentSizeCategory),
      dark: traitCollection.userInterfaceStyle == .dark,
      hover: false,
      coarse_pointer: true,
      reduced_motion: UIAccessibility.isReduceMotionEnabled,
      safe_area: (Float(safe.top), Float(safe.right), Float(safe.bottom), Float(safe.left)))
    guard env.map({ !$0.matches(next) }) ?? true else { return }
    env = next
    sn_core_set_env(core, next)
    if isEvaluated { render() }
  }

  private static func scale(of category: UIContentSizeCategory) -> Float {
    let traits = UITraitCollection(preferredContentSizeCategory: category)
    return Float(UIFontMetrics.default.scaledValue(for: 100, compatibleWith: traits) / 100)
  }

  private func attribute(_ id: UInt32, _ name: String) -> String? {
    var name = name
    return name.withUTF8 { bytes in
      let value = sn_core_attribute(core, id, SnStr(ptr: bytes.baseAddress, len: bytes.count))
      return value.ptr == nil ? nil : String(value)
    }
  }

  private func render() {
    var count = 0
    guard let pointer = sn_core_render(core, &count) else { return }
    let nodes = UnsafeBufferPointer(start: pointer, count: count).map(Node.init)
    let scale = traitCollection.displayScale
    let snap = { (value: CGFloat) in (value * scale).rounded() / scale }
    let tint = (
      light: tintColor.resolvedColor(with: UITraitCollection(userInterfaceStyle: .light)).cgColor,
      dark: tintColor.resolvedColor(with: UITraitCollection(userInterfaceStyle: .dark)).cgColor
    )

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    var live = Set<UInt32>()
    var nextIndex: Dictionary<UInt32, Int> = [:]
    var origins: Dictionary<UInt32, CGPoint> = [:]
    var buttonOf: Dictionary<UInt32, UInt32> = [:]
    var formOf: Dictionary<UInt32, UInt32> = [:]
    var labels: Dictionary<UInt32, Array<String>> = [:]
    var html: Node?
    var body: Node?

    for node in nodes {
      let view = views[node.id] ?? NodeView()
      views[node.id] = view
      parents[node.id] = node.parent
      live.insert(node.id)

      let parentView = node.parent == none ? nil : views[node.parent]
      let parent = parentView?.contentView ?? root.content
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
      let local = snapped.offsetBy(dx: -parentOrigin.x, dy: -parentOrigin.y)
      let frame = parentView?.childFrame(local) ?? local

      if node.tag == "form" {
        formOf[node.id] = node.id
      } else if let form = formOf[node.parent] {
        formOf[node.id] = form
      }
      let field =
        node.isTextControl
        ? FieldConfig(
          node, font: textEngine.font(for: node.textStyle) as UIFont, inForm: formOf[node.parent] != nil,
          attribute: { self.attribute(node.id, $0) })
        : nil
      let value = node.isTextControl ? attribute(node.id, "value") ?? "" : nil
      view.update(
        node, frame: frame, scale: scale, tint: tint, text: textEngine, field: field, value: value, owner: self)
      if node.id == 0 { html = node }
      if node.id == 1 { body = node }

      let isButton = node.tag == "button"
      let button = isButton ? node.id : buttonOf[node.parent]
      if let button { buttonOf[node.id] = button }
      if !node.text.isEmpty, node.visible, let button {
        labels[button, default: []].append(node.text.trimmingCharacters(in: .whitespacesAndNewlines))
      }
      let isToggle = node.control == 3 || node.control == 4
      view.isAccessibilityElement =
        node.visible && (isButton || isToggle || (button == nil && !node.text.isEmpty && !node.isTextControl))
      view.accessibilityLabel =
        isToggle ? attribute(node.id, "aria-label") : node.text.trimmingCharacters(in: .whitespacesAndNewlines)
      var traits: UIAccessibilityTraits = isButton || isToggle ? .button : node.text.isEmpty ? .none : .staticText
      if node.disabled, isButton || isToggle { traits.insert(.notEnabled) }
      if isToggle, node.checked { traits.insert(.selected) }
      view.accessibilityTraits = traits
    }
    for (button, parts) in labels {
      views[button]?.accessibilityLabel = parts.joined(separator: " ")
    }
    for (id, view) in views where !live.contains(id) {
      if let control = view.control, control.isFirstResponder {
        programmatic { _ = control.resignFirstResponder() }
      }
      view.removeFromSuperview()
      views[id] = nil
      parents[id] = nil
      reported[id] = nil
    }
    if let html {
      root.update(content: html.contentSize, axes: html.scroll)
      let canvas = [html.background, body?.background].compactMap { $0 }.first { $0.a > 0 }
      let dark = SnColor(r: 18 / 255, g: 18 / 255, b: 18 / 255, a: 1)
      backgroundColor = UIColor(snColor: canvas ?? (html.isDark ? dark : SnColor(r: 1, g: 1, b: 1, a: 1)))
    }
    CATransaction.commit()

    if let id = pendingFocus, let control = views[id]?.control {
      pendingFocus = nil
      programmatic { _ = control.becomeFirstResponder() }
    }
  }

  override public func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard isEvaluated, self.point(inside: point, with: event) else { return super.hitTest(point, with: event) }
    let target = sn_core_hit_test(core, Float(point.x), Float(point.y))
    var id = target
    while id != none, let view = views[id] {
      if id == target, let control = view.control, control.isUsable { return control }
      if let scroller = view.scroller { return scroller }
      id = parents[id] ?? none
    }
    return root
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

  private func programmatic(_ body: () -> Void) {
    let was = isProgrammatic
    isProgrammatic = true
    body()
    isProgrammatic = was
  }

  private func scroller(for id: UInt32) -> Scroller? {
    id == 0 ? root : views[id]?.scroller
  }

  private func updateInsets() {
    let safe = safeAreaInsets
    root.contentInset.bottom = keyboardInset
    root.verticalScrollIndicatorInsets = UIEdgeInsets(
      top: safe.top, left: 0, bottom: max(safe.bottom, keyboardInset), right: 0)
    root.horizontalScrollIndicatorInsets = UIEdgeInsets(
      top: 0, left: safe.left, bottom: max(safe.bottom, keyboardInset), right: safe.right)
  }

  private func revealFocused() {
    guard let control = focusedControl, keyboardInset > 0 else { return }
    let rect = control.convert(control.bounds, to: root)
    let margin: CGFloat = 8
    let top = safeAreaInsets.top
    let bottom = root.bounds.height - max(keyboardInset, safeAreaInsets.bottom)
    var y = root.contentOffset.y
    if rect.maxY + margin > y + bottom { y = rect.maxY + margin - bottom }
    if rect.minY - margin < y + top { y = rect.minY - margin - top }
    let target = root.clamp(CGPoint(x: root.contentOffset.x, y: y))
    if target != root.contentOffset { root.contentOffset = target }
  }

  @objc private func keyboardChanged(_ notification: Notification) {
    guard let info = notification.userInfo else { return }
    var overlap: CGFloat = 0
    if notification.name != UIResponder.keyboardWillHideNotification,
      let end = (info[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue
    {
      let frame = convert(end, from: nil)
      if frame.intersects(bounds) { overlap = max(0, bounds.maxY - frame.minY) }
    }
    guard overlap != keyboardInset else { return }
    let duration = info[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0.25
    let curve = info[UIResponder.keyboardAnimationCurveUserInfoKey] as? UInt ?? 7
    UIView.animate(withDuration: duration, delay: 0, options: UIView.AnimationOptions(rawValue: curve << 16)) {
      self.keyboardInset = overlap
      self.updateInsets()
      self.revealFocused()
    }
  }

  @objc private func flushStorage() {
    storage.flush()
  }

  func textControlDidChange(_ control: any TextControl) {
    guard let result = engine?.input(control.nodeID, value: control.value) else { return }
    control.show(result)
  }

  func textControlShouldReturn(_ control: any TextControl) -> Bool {
    engine?.key(control.nodeID, key: "Enter") ?? true
  }

  func textControlDidBeginEditing(_ control: any TextControl) {
    focusedControl = control
    if !isProgrammatic { engine?.focused(Int32(control.nodeID)) }
    UIView.animate(withDuration: 0.25) { self.revealFocused() }
  }

  func textControlDidEndEditing(_ control: any TextControl) {
    if focusedControl === control { focusedControl = nil }
    if !isProgrammatic { engine?.focused(-1) }
  }

  public func scrollViewDidScroll(_ scrollView: UIScrollView) {
    guard let scroller = scrollView as? Scroller else { return }
    let offset = scroller.contentOffset
    engine?.setScroll(scroller.nodeID, x: offset.x, y: offset.y)
    let position = reportable(scroller)
    guard reported[scroller.nodeID] != position else { return }
    reported[scroller.nodeID] = position
    engine?.scrolled(scroller.nodeID, x: position.x, y: position.y)
  }

  private func reportable(_ scroller: Scroller) -> CGPoint {
    let offset = scroller.contentOffset
    let limit = CGPoint(
      x: max(0, scroller.contentSize.width - scroller.bounds.width),
      y: max(0, scroller.contentSize.height - scroller.bounds.height))
    return CGPoint(x: min(max(0, offset.x), limit.x), y: min(max(0, offset.y), limit.y))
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
    let target = press(at: point)
    release(target, at: point)
    if let control = views[target]?.control, control.isUsable, !control.isFirstResponder {
      _ = control.becomeFirstResponder()
    }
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

  public func engineFocus(_ target: UInt32) {
    guard let control = views[target]?.control else {
      pendingFocus = target
      return
    }
    pendingFocus = nil
    guard !control.isFirstResponder else { return }
    programmatic { _ = control.becomeFirstResponder() }
  }

  public func engineBlur(_ target: UInt32) {
    if pendingFocus == target { pendingFocus = nil }
    guard let control = views[target]?.control, control.isFirstResponder else { return }
    programmatic { _ = control.resignFirstResponder() }
  }

  public func engineScrollTo(_ target: UInt32, x: Double, y: Double) {
    guard let scroller = scroller(for: target) else { return }
    let next = scroller.clamp(CGPoint(x: x, y: y))
    if next != scroller.contentOffset { scroller.setContentOffset(next, animated: false) }
  }

  public func engineScrollBy(_ target: UInt32, dx: Double, dy: Double) {
    guard let scroller = scroller(for: target) else { return }
    let current = scroller.contentOffset
    let next = scroller.clamp(CGPoint(x: current.x + dx, y: current.y + dy))
    if next != current { scroller.setContentOffset(next, animated: false) }
    let position = reportable(scroller)
    reported[target] = position
    engine?.setScroll(target, x: next.x, y: next.y)
    engine?.scrolledNow(target, x: position.x, y: position.y)
  }

  public func engineType(_ target: UInt32, text: String) {
    guard let control = views[target]?.control, control.isUsable else { return }
    if !control.isFirstResponder { _ = control.becomeFirstResponder() }
    for (index, part) in text.split(separator: "\n", omittingEmptySubsequences: false).enumerated() {
      if index > 0 { control.pressReturn() }
      if !part.isEmpty { control.insert(String(part)) }
    }
  }

  public func engineStorageLoad() -> String {
    storage.load()
  }

  public func engineStorageSet(_ key: String, value: String?) {
    storage.set(key, value: value)
  }

  public func engineStorageClear() {
    storage.clear()
  }
}

final class TouchRecognizer: UIGestureRecognizer {
  var onBegan: ((CGPoint) -> Void)?
  var onEnded: ((CGPoint?) -> Void)?
  private var tracked: UITouch?

  init() {
    super.init(target: nil, action: nil)
    cancelsTouchesInView = false
    delaysTouchesBegan = false
    delaysTouchesEnded = false
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
    for touch in touches {
      if tracked == nil {
        tracked = touch
        onBegan?(touch.location(in: view))
      } else {
        ignore(touch, for: event)
      }
    }
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
    finish(touches, cancelled: false)
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
    finish(touches, cancelled: true)
  }

  private func finish(_ touches: Set<UITouch>, cancelled: Bool) {
    guard let tracked, touches.contains(tracked) else { return }
    self.tracked = nil
    onEnded?(cancelled ? nil : tracked.location(in: view))
    state = .failed
  }

  override func reset() {
    super.reset()
    guard tracked != nil else { return }
    tracked = nil
    onEnded?(nil)
  }

  override func canPrevent(_ preventedGestureRecognizer: UIGestureRecognizer) -> Bool {
    false
  }

  override func canBePrevented(by preventingGestureRecognizer: UIGestureRecognizer) -> Bool {
    preventingGestureRecognizer is UIPanGestureRecognizer && preventingGestureRecognizer.view is UIScrollView
  }
}

extension SnEnv {
  fileprivate func matches(_ other: SnEnv) -> Bool {
    width == other.width && height == other.height && font_scale == other.font_scale && dark == other.dark
      && hover == other.hover && coarse_pointer == other.coarse_pointer && reduced_motion == other.reduced_motion
      && safe_area == other.safe_area
  }
}
