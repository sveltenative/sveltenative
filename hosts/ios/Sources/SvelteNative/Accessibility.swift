import SvelteNativeCore
import SvelteNativeEngine
import UIKit

private enum Kind: UInt8 {
  case none = 0
  case text
  case button
  case link
  case heading
  case image
  case checkbox
  case radio
  case toggle
  case textField
  case searchField
  case adjustable
  case progress
  case popupButton
  case tab
  case option
  case menuItem
  case embedded

  var name: String {
    switch self {
    case .none: "none"
    case .text: "text"
    case .button: "button"
    case .link: "link"
    case .heading: "heading"
    case .image: "image"
    case .checkbox: "checkbox"
    case .radio: "radio"
    case .toggle: "switch"
    case .textField: "textField"
    case .searchField: "searchField"
    case .adjustable: "adjustable"
    case .progress: "progress"
    case .popupButton: "popupButton"
    case .tab: "tab"
    case .option: "option"
    case .menuItem: "menuItem"
    case .embedded: "embedded"
    }
  }
}

private let flagDisabled: UInt32 = 1
private let flagModal: UInt32 = 1 << 4
private let flagSurface: UInt32 = 1 << 8
private let actionScrollDown: UInt32 = 1 << 11
private let actionScrollUp: UInt32 = 1 << 14

struct AXItem: Equatable {
  var toggled: UInt8 = 0
  var expanded: UInt8 = 0
  var selected: UInt8 = 0
  var actions: UInt32 = 0
  var flags: UInt32 = 0
  var bounds: CGRect?
  var children: Array<UInt32> = []
  var label = ""
  var description = ""
  var value = ""
  var numeric: Double?
  var live: UInt8 = 0
  var translate = CGPoint.zero
  var scroll: Array<CGFloat>?
  var kind: UInt8 = 0

  func sameContent(as other: AXItem) -> Bool {
    var mine = self
    mine.bounds = other.bounds
    mine.translate = other.translate
    mine.scroll = other.scroll
    mine.actions = other.actions
    return mine == other
  }
}

private struct Reader {
  let bytes: UnsafeRawBufferPointer
  var at = 0

  mutating func u8() -> UInt8 {
    defer { at += 1 }
    return bytes[at]
  }

  mutating func u32() -> UInt32 {
    defer { at += 4 }
    return UInt32(littleEndian: bytes.loadUnaligned(fromByteOffset: at, as: UInt32.self))
  }

  mutating func f32() -> CGFloat {
    CGFloat(Float(bitPattern: u32()))
  }

  mutating func f64() -> Double {
    defer { at += 8 }
    return Double(bitPattern: UInt64(littleEndian: bytes.loadUnaligned(fromByteOffset: at, as: UInt64.self)))
  }

  mutating func text() -> String {
    let count = Int(u32())
    defer { at += count }
    return String(decoding: UnsafeRawBufferPointer(rebasing: bytes[at..<at + count]), as: UTF8.self)
  }

  mutating func item() -> (UInt32, AXItem) {
    let id = u32()
    var item = AXItem()
    _ = u8()
    item.toggled = u8()
    item.expanded = u8()
    item.selected = u8()
    item.actions = u32()
    item.flags = u32()
    let rect = [f32(), f32(), f32(), f32()]
    if !rect[0].isNaN { item.bounds = CGRect(x: rect[0], y: rect[1], width: rect[2], height: rect[3]) }
    item.children = (0..<u32()).map { _ in u32() }
    while true {
      switch u8() {
      case 0:
        if item.kind == Kind.text.rawValue, item.label.isEmpty {
          item.label = item.value
          item.value = ""
        }
        return (id, item)
      case 1: item.label = text()
      case 2: item.description = text()
      case 3: item.value = text()
      case 4, 5: _ = text()
      case 6: item.numeric = f64()
      case 7, 8, 9: _ = f64()
      case 10, 11, 12: _ = u32()
      case 13: item.live = u8()
      case 14, 15, 16, 17: _ = u8()
      case 18: at += 4 * Int(u32())
      case 19:
        let coefficients = (0..<6).map { _ in f32() }
        item.translate = CGPoint(x: coefficients[4], y: coefficients[5])
      case 20: item.scroll = (0..<4).map { _ in f32() }
      case 21: item.kind = u8()
      default: return (id, item)
      }
    }
  }
}

@MainActor
final class AXElement: UIAccessibilityElement {
  let id: UInt32
  fileprivate unowned let model: Accessibility

  fileprivate init(id: UInt32, model: Accessibility, container: UIView) {
    self.id = id
    self.model = model
    super.init(accessibilityContainer: container)
  }

  private var item: AXItem { model.items[id] ?? AXItem() }
  private var kind: Kind { Kind(rawValue: item.kind) ?? .none }

  override var isAccessibilityElement: Bool {
    get { true }
    set {}
  }

  override var accessibilityLabel: String? {
    get { item.label }
    set {}
  }

  override var accessibilityHint: String? {
    get { item.description.isEmpty ? nil : item.description }
    set {}
  }

  override var accessibilityValue: String? {
    get {
      let item = item
      switch kind {
      case .checkbox, .toggle:
        return ["0", "0", "1", "2"][Int(min(item.toggled, 3))]
      case .adjustable, .progress:
        if !item.value.isEmpty { return item.value }
        guard let number = item.numeric else { return nil }
        return number.rounded() == number ? String(Int(number)) : String(number)
      default:
        if item.toggled != 0, kind == .button { return ["0", "0", "1", "2"][Int(min(item.toggled, 3))] }
        return item.value.isEmpty ? nil : item.value
      }
    }
    set {}
  }

  override var accessibilityTraits: UIAccessibilityTraits {
    get {
      let item = item
      var traits: UIAccessibilityTraits =
        switch kind {
        case .text: .staticText
        case .button, .popupButton, .menuItem, .option: .button
        case .tab: [.button]
        case .link: .link
        case .heading: .header
        case .image: .image
        case .checkbox, .toggle: [.button, .toggleButton]
        case .radio: .button
        case .textField: []
        case .searchField: .searchField
        case .adjustable: .adjustable
        case .progress: [.staticText, .updatesFrequently]
        case .none, .embedded: []
        }
      if kind == .button, item.toggled != 0 { traits.insert(.toggleButton) }
      if item.selected == 2 || (kind == .radio && item.toggled == 2) { traits.insert(.selected) }
      if item.flags & flagDisabled != 0 { traits.insert(.notEnabled) }
      return traits
    }
    set {}
  }

  override var accessibilityFrame: CGRect {
    get { model.screenFrame(id) }
    set {}
  }

  override func accessibilityActivate() -> Bool {
    model.perform(id, "click")
  }

  override func accessibilityIncrement() {
    _ = model.perform(id, "increment")
  }

  override func accessibilityDecrement() {
    _ = model.perform(id, "decrement")
  }

  override func accessibilityScroll(_ direction: UIAccessibilityScrollDirection) -> Bool {
    model.scroll(from: id, direction)
  }

  override func accessibilityPerformEscape() -> Bool {
    model.perform(id, "escape")
  }

  override func accessibilityElementDidBecomeFocused() {
    model.reveal(id)
  }
}

@MainActor
final class Accessibility {
  private let core: () -> OpaquePointer
  private let engine: () -> SNEngine?
  private let control: (UInt32) -> (any TextControl)?
  private let embedded: (UInt32) -> UIView?
  private let container: (UInt32) -> UIView?
  private var embeddedIDs: Dictionary<ObjectIdentifier, UInt32> = [:]
  fileprivate var items: Dictionary<UInt32, AXItem> = [:]
  private var parents: Dictionary<UInt32, UInt32> = [:]
  private var elements: Dictionary<UInt32, AXElement> = [:]
  private var lists: Dictionary<UInt32, Array<Any>> = [:]
  private var root: UInt32 = 0
  private var focus: UInt32 = 0
  private var surfaces: Set<UInt32> = []
  private(set) var isActive = false
  private var refreshes = 0
  private var isStale = false
  private var refreshSeconds = 0.0
  var isForced = false

  init(
    core: @escaping () -> OpaquePointer, engine: @escaping () -> SNEngine?,
    control: @escaping (UInt32) -> (any TextControl)?, embedded: @escaping (UInt32) -> UIView?,
    container: @escaping (UInt32) -> UIView?
  ) {
    self.core = core
    self.engine = engine
    self.control = control
    self.embedded = embedded
    self.container = container
    NotificationCenter.default.addObserver(
      forName: UIAccessibility.voiceOverStatusDidChangeNotification, object: nil, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated {
        guard let self, !UIAccessibility.isVoiceOverRunning, !self.isForced else { return }
        self.deactivate()
      }
    }
  }

  private func activate() {
    guard !isActive else { return }
    isActive = true
    items = [:]
    parents = [:]
    lists = [:]
    _ = apply(sn_core_a11y_tree(core()), full: true)
  }

  func deactivate() {
    isActive = false
    items = [:]
    parents = [:]
    elements = [:]
    lists = [:]
    surfaces = []
  }

  func reset() {
    guard isActive else { return }
    deactivate()
    activate()
  }

  var stats: Dictionary<String, NSNumber> {
    [
      "readerActive": NSNumber(value: isActive),
      "readerRefreshes": NSNumber(value: refreshes),
      "readerMilliseconds": NSNumber(value: refreshSeconds * 1000),
    ]
  }

  func scrolled() {
    if isActive { isStale = true }
  }

  private func catchUp() {
    if isStale { refresh() }
  }

  func refresh() {
    guard isActive else { return }
    isStale = false
    let start = CACurrentMediaTime()
    defer {
      refreshes += 1
      refreshSeconds += CACurrentMediaTime() - start
    }
    let previousFocus = focus
    let previousSurfaces = surfaces
    let changed = apply(sn_core_a11y_changes(core()), full: false)
    guard changed.structure || focus != previousFocus else { return }
    lists = [:]
    let opened = surfaces.subtracting(previousSurfaces)
    if let surface = opened.first, let first = list(surface).first {
      UIAccessibility.post(notification: .screenChanged, argument: first)
      return
    }
    if focus != previousFocus, focus != root, let target = target(focus) {
      UIAccessibility.post(notification: .layoutChanged, argument: target)
    } else if !previousSurfaces.subtracting(surfaces).isEmpty {
      UIAccessibility.post(notification: .screenChanged, argument: nil)
    } else if changed.structure {
      UIAccessibility.post(notification: .layoutChanged, argument: nil)
    }
    for (text, isAssertive) in changed.announcements {
      let message = NSAttributedString(
        string: text, attributes: [.accessibilitySpeechQueueAnnouncement: !isAssertive])
      UIAccessibility.post(notification: .announcement, argument: message)
    }
  }

  private func apply(_ bytes: SnBytes, full: Bool) -> (structure: Bool, announcements: Array<(String, Bool)>) {
    guard let base = bytes.ptr, bytes.len >= 24 else { return (false, []) }
    var reader = Reader(bytes: UnsafeRawBufferPointer(start: base, count: bytes.len))
    _ = reader.u32()
    let isFull = reader.u32() != 0 || full
    root = reader.u32()
    focus = reader.u32()
    let count = reader.u32()
    let removed = (0..<reader.u32()).map { _ in reader.u32() }
    if isFull {
      items = [:]
      parents = [:]
    }
    var structure = isFull || !removed.isEmpty
    var live: Array<UInt32> = []
    for id in removed {
      items[id] = nil
      elements[id] = nil
    }
    for _ in 0..<count {
      let (id, item) = reader.item()
      let previous = items[id]
      if previous == nil || !(previous?.sameContent(as: item) ?? false) {
        structure = true
        if previous != nil { live.append(id) }
      }
      items[id] = item
      for child in item.children { parents[child] = id }
    }
    surfaces = Set(items.compactMap { $0.value.flags & flagSurface != 0 ? $0.key : nil })
    return (structure, announcements(live))
  }

  private func announcements(_ ids: Array<UInt32>) -> Array<(String, Bool)> {
    var out: Array<(String, Bool)> = []
    var regions: Set<UInt32> = []
    for id in ids {
      var current: UInt32? = id
      while let node = current, let item = items[node] {
        if item.live != 0 {
          if regions.insert(node).inserted { out.append((text(node), item.live == 2)) }
          break
        }
        current = parents[node]
      }
    }
    return out.filter { !$0.0.isEmpty }
  }

  private func text(_ id: UInt32) -> String {
    guard let item = items[id] else { return "" }
    if item.kind != 0 { return item.label }
    return item.children.map(text).filter { !$0.isEmpty }.joined(separator: " ")
  }

  func list(_ surface: UInt32) -> Array<Any> {
    activate()
    catchUp()
    if let cached = lists[surface], cached.allSatisfy({ entry in
      if let field = entry as? any TextControl { return control(field.nodeID) === field }
      if let view = entry as? UIView, let id = embeddedIDs[ObjectIdentifier(view)] { return embedded(id) === view }
      return true
    }) {
      return cached
    }
    guard let view = container(surface) else { return [] }
    var out: Array<Any> = []
    var stack: Array<UInt32> = [surface == noNode ? root : surface]
    while let id = stack.popLast() {
      guard let item = items[id] else { continue }
      if item.flags & flagSurface != 0, id != surface { continue }
      if item.kind == Kind.embedded.rawValue {
        if let view = embedded(id) {
          embeddedIDs[ObjectIdentifier(view)] = id
          out.append(view)
        }
        stack.append(contentsOf: item.children.reversed())
        continue
      }
      if let kind = Kind(rawValue: item.kind), kind != .none {
        if kind == .text, item.label.isEmpty { continue }
        if kind == .textField || kind == .searchField, let field = control(id) {
          field.accessibilityLabel = item.label
          field.accessibilityHint = item.description.isEmpty ? nil : item.description
          out.append(field)
        } else {
          out.append(element(id, in: view))
        }
        continue
      }
      stack.append(contentsOf: item.children.reversed())
    }
    if surface != noNode {
      view.accessibilityViewIsModal = isModal(surface)
    }
    lists[surface] = out
    return out
  }

  private func isModal(_ surface: UInt32) -> Bool {
    guard let item = items[surface] else { return false }
    return item.flags & flagModal != 0 || item.children.contains { (items[$0]?.flags ?? 0) & flagModal != 0 }
  }

  private func element(_ id: UInt32, in view: UIView) -> AXElement {
    if let existing = elements[id], existing.accessibilityContainer as? UIView === view { return existing }
    let made = AXElement(id: id, model: self, container: view)
    elements[id] = made
    return made
  }

  private func target(_ id: UInt32) -> Any? {
    var current: UInt32? = id
    while let node = current, items[node] != nil {
      if let item = items[node], item.kind != 0 {
        if item.kind == Kind.textField.rawValue || item.kind == Kind.searchField.rawValue, let field = control(node) {
          return field
        }
        if item.kind == Kind.embedded.rawValue, let view = embedded(node) { return view }
        return elements[node]
      }
      current = parents[node]
    }
    return nil
  }

  private func surface(of id: UInt32) -> UInt32 {
    var current: UInt32? = id
    while let node = current, let item = items[node] {
      if item.flags & flagSurface != 0 { return node }
      current = parents[node]
    }
    return noNode
  }

  func frame(_ id: UInt32) -> CGRect {
    guard let bounds = items[id]?.bounds else { return .zero }
    var offset = CGPoint.zero
    var current: UInt32? = id
    while let node = current, let item = items[node] {
      offset.x += item.translate.x
      offset.y += item.translate.y
      if item.flags & flagSurface != 0 { break }
      current = parents[node]
    }
    return bounds.offsetBy(dx: offset.x, dy: offset.y)
  }

  fileprivate func screenFrame(_ id: UInt32) -> CGRect {
    catchUp()
    guard let view = container(surface(of: id)) else { return .zero }
    guard let screen = view.window?.windowScene?.screen else { return .zero }
    return view.convert(frame(id), to: screen.coordinateSpace)
  }

  fileprivate func reveal(_ id: UInt32) {
    let surface = surface(of: id)
    guard let view = container(surface) else { return }
    let rect = frame(id)
    if !view.bounds.contains(CGPoint(x: rect.midX, y: rect.midY)) { _ = perform(id, "scrollIntoView") }
  }

  fileprivate func perform(_ id: UInt32, _ action: String) -> Bool {
    engine()?.action(id, name: action, value: "") ?? false
  }

  fileprivate func scroll(from id: UInt32, _ direction: UIAccessibilityScrollDirection) -> Bool {
    let (action, bit): (String, UInt32) =
      switch direction {
      case .up: ("scrollUp", actionScrollUp)
      case .down: ("scrollDown", actionScrollDown)
      case .left: ("scrollLeft", 1 << 12)
      case .right: ("scrollRight", 1 << 13)
      default: ("", 0)
      }
    var current: UInt32? = id
    while let node = current, let item = items[node] {
      if item.actions & bit != 0, let scroll = item.scroll, perform(node, action) {
        let page = max(1, (frame(node).height).rounded())
        let index = Int((scroll[1] / page).rounded()) + (direction == .down ? 2 : direction == .up ? 0 : 1)
        let total = Int(((scroll[3] + page) / page).rounded(.up))
        UIAccessibility.post(notification: .pageScrolled, argument: "\(max(1, index)) / \(max(1, total))")
        return true
      }
      current = parents[node]
    }
    return false
  }

  func readerJSON() -> String {
    isForced = true
    activate()
    var containers: Array<Dictionary<String, Any>> = []
    for surface in [noNode] + surfaces.sorted() where container(surface) != nil {
      let entries: Array<Dictionary<String, Any>> = list(surface).compactMap { entry in
        guard let object = entry as? NSObject else { return nil }
        var id: UInt32 = 0
        if let element = object as? AXElement { id = element.id }
        if let field = object as? any TextControl { id = field.nodeID }
        if let view = object as? UIView, let found = embeddedIDs[ObjectIdentifier(view)] { id = found }
        let kind = Kind(rawValue: items[id]?.kind ?? 0) ?? .none
        let traits = object.accessibilityTraits
        var out: Dictionary<String, Any> = [
          "id": id, "kind": kind.name, "label": object.accessibilityLabel ?? "",
        ]
        var frame = object.accessibilityFrame
        if let view = object as? UIView, let screen = view.window?.windowScene?.screen {
          frame = view.convert(view.bounds, to: screen.coordinateSpace)
        }
        out["frame"] = [frame.minX, frame.minY, frame.width, frame.height]
        if let value = object.accessibilityValue, !value.isEmpty { out["value"] = value }
        if traits.contains(.toggleButton) {
          out["checked"] = ["0": "false", "1": "true", "2": "mixed"][object.accessibilityValue ?? "0"] ?? "false"
        }
        if traits.contains(.selected) {
          if kind == .radio { out["checked"] = "true" } else { out["selected"] = true }
        } else if kind == .radio {
          out["checked"] = "false"
        }
        if traits.contains(.notEnabled) { out["disabled"] = true }
        if let field = object as? UIControl, !field.isEnabled { out["disabled"] = true }
        return out
      }
      containers.append(["surface": surface == noNode ? 0 : surface, "elements": entries])
    }
    let data = (try? JSONSerialization.data(withJSONObject: ["active": isActive, "containers": containers])) ?? Data()
    return String(decoding: data, as: UTF8.self)
  }
}
