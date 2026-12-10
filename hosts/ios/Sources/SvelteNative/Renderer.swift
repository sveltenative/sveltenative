import SvelteNativeCore
import UIKit

let noNode = UInt32.max

final class Entry {
  var node: Node
  var children: Array<UInt32> = []
  var view: NodeView?
  var stamp = 0
  var effects = Effects.none

  init(_ node: Node) {
    self.node = node
  }
}

@MainActor
final class Renderer {
  let root: Scroller
  let images = Images()
  var timing = (core: 0.0, host: 0.0)
  private(set) var entries: Dictionary<UInt32, Entry> = [:]
  private unowned let owner: SvelteNativeView
  private let text: TextEngine
  private var top = UInt32(0)
  private var pools: Dictionary<ViewKind, Array<NodeView>> = [:]
  private var regions: Dictionary<UInt32, CGRect> = [:]
  private var origins: Dictionary<UInt32, CGPoint> = [:]
  private var filters: Dictionary<UInt32, ColorFilter> = [:]
  private var offsets: Dictionary<UInt32, CGPoint> = [:]
  private var culled: Dictionary<UInt32, CGPoint> = [:]
  private var pinned: Set<UInt32> = []
  private var stamp = 0
  private var scale: CGFloat = 1
  private var tint = (light: UIColor.tintColor.cgColor, dark: UIColor.tintColor.cgColor)
  private var isBusy = false
  private var realized = 0
  private var configured = 0
  private var last = (changed: 0, removed: 0, configured: 0)

  init(owner: SvelteNativeView, root: Scroller, text: TextEngine) {
    self.owner = owner
    self.root = root
    self.text = text
  }

  func view(_ id: UInt32) -> NodeView? {
    entries[id]?.view
  }

  func parent(of id: UInt32) -> UInt32 {
    entries[id]?.node.parent ?? noNode
  }

  func node(_ id: UInt32) -> Node? {
    entries[id]?.node
  }

  func scroller(_ id: UInt32) -> Scroller? {
    id == 0 ? root : entries[id]?.view?.scroller
  }

  func reset() {
    for entry in entries.values { entry.view?.removeFromSuperview() }
    entries = [:]
    pools = [:]
    offsets = [:]
    culled = [:]
    pinned = []
    realized = 0
    images.removeAll()
  }

  func apply(_ changes: SnChanges) -> Bool {
    begin()
    defer { isBusy = false }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    defer { CATransaction.commit() }

    var dirty = Set<UInt32>()
    var labels = Set<UInt32>()
    let start = configured
    let removed = UnsafeBufferPointer(start: changes.removed, count: changes.removed_count)
    for id in removed {
      if let entry = entries[id], entry.view != nil { unrealize(entry) }
    }
    for id in removed {
      guard let entry = entries.removeValue(forKey: id) else { continue }
      if !entry.node.text.isEmpty, let parent = entries[entry.node.parent], let button = button(of: parent) {
        labels.insert(button)
      }
      images.remove(id)
      dirty.insert(entry.node.parent)
      offsets[id] = nil
      culled[id] = nil
    }

    var changed: Array<UInt32> = []
    var refiltered: Array<UInt32> = []
    changed.reserveCapacity(changes.count)
    var needsCull = false
    var canvas = false
    for raw in UnsafeBufferPointer(start: changes.nodes, count: changes.count) {
      let node = Node(raw)
      if node.parent == noNode, node.id == 0 { top = node.id }
      if node.id == 0 || node.id == 1 { canvas = true }
      if let entry = entries[node.id] {
        let old = entry.node
        if old.parent != node.parent {
          if entry.view != nil { unrealize(entry) }
          dirty.insert(old.parent)
          dirty.insert(node.parent)
          entries[node.parent]?.children.append(node.id)
        } else if old.index != node.index {
          dirty.insert(node.parent)
        }
        if entry.view != nil, old.frame != node.frame || !CATransform3DEqualToTransform(old.transform, node.transform), !entry.children.isEmpty {
          needsCull = true
        }
        if old.paintOrder != node.paintOrder { dirty.insert(node.parent) }
        if old.isStacking != node.isStacking { dirty.insert(node.id) }
        entry.node = node
        if old.image != node.image { source(entry) }
        if refresh(entry) { refiltered.append(node.id) }
      } else {
        let entry = Entry(node)
        entries[node.id] = entry
        entries[node.parent]?.children.append(node.id)
        dirty.insert(node.parent)
        if !node.image.isEmpty { source(entry) }
        _ = refresh(entry)
      }
      changed.append(node.id)
    }

    for id in dirty {
      guard let entry = entries[id] else { continue }
      entry.children = entry.children.compactMap { child in
        entries[child].flatMap { $0.node.parent == id ? ($0.node.paintOrder, $0.node.index, child) : nil }
      }.sorted { ($0.0, $0.1) < ($1.0, $1.1) }.map(\.2)
    }

    for id in changed {
      guard let entry = entries[id] else { continue }
      if entry.stamp != stamp, entry.node.parent == noNode || entries[entry.node.parent]?.view != nil {
        place(entry)
      }
      if !entry.node.text.isEmpty, entry.node.tag != "button", let button = button(of: entry) {
        labels.insert(button)
      }
    }
    for id in refiltered {
      guard let entry = entries[id] else { continue }
      for child in entry.children { if let child = entries[child] { reconfigure(child) } }
    }
    if needsCull, let entry = entries[top] { cull(entry) }
    for id in dirty { reorder(id) }
    for id in labels {
      guard let entry = entries[id], let view = entry.view, entry.stamp != stamp else { continue }
      view.accessibilityLabel = label(entry)
    }
    last = (changes.count, removed.count, configured - start)
    return canvas
  }

  func scrolled(_ scroller: Scroller) {
    guard !isBusy else { return }
    let id = scroller.nodeID
    let offset = scroller.contentOffset
    if id != 0 { offsets[id] = offset }
    let previous = culled[id] ?? CGPoint(x: CGFloat.infinity, y: .infinity)
    let size = scroller.bounds.size
    guard abs(offset.x - previous.x) > size.width / 4 || abs(offset.y - previous.y) > size.height / 4,
      let entry = entries[id == 0 ? top : id], entry.view != nil
    else { return }
    culled[id] = offset
    begin()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    cull(entry)
    CATransaction.commit()
    isBusy = false
  }

  func pin(_ id: UInt32?) {
    pinned = []
    var cursor = id
    while let current = cursor, current != noNode {
      pinned.insert(current)
      cursor = entries[current]?.node.parent
    }
  }

  func reveal(_ id: UInt32) {
    pin(id)
    guard let entry = entries[top] else { return }
    begin()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    cull(entry)
    CATransaction.commit()
    isBusy = false
  }

  func embed(_ id: UInt32) {
    entries[id]?.view?.embed(owner.natives.view(for: id))
  }

  func attachSurface(_ id: UInt32) {
    guard let entry = entries[id], entry.view == nil else { return }
    begin()
    defer { isBusy = false }
    realize(entry)
  }

  func detachSurface(_ id: UInt32) {
    guard let entry = entries[id], entry.view != nil else { return }
    begin()
    defer { isBusy = false }
    unrealize(entry)
  }

  func layout(_ core: OpaquePointer) -> Data {
    var values: Array<Double> = []
    values.reserveCapacity(entries.count * 5)
    var rect: Array<Float> = [0, 0, 0, 0]
    for id in entries.keys where sn_core_rect(core, id, &rect) {
      values.append(contentsOf: [Double(id), Double(rect[0]), Double(rect[1]), Double(rect[2]), Double(rect[3])])
    }
    return values.withUnsafeBufferPointer { Data(buffer: $0) }
  }

  var stats: Dictionary<String, NSNumber> {
    var pooled = 0
    for pool in pools.values { pooled += pool.count }
    return [
      "nodes": NSNumber(value: entries.count),
      "realized": NSNumber(value: realized),
      "pooled": NSNumber(value: pooled),
      "images": NSNumber(value: images.count),
      "imageCacheBytes": NSNumber(value: images.cacheBytes),
      "imageCacheLimit": NSNumber(value: images.cacheLimit),
      "lastChanged": NSNumber(value: last.changed),
      "lastRemoved": NSNumber(value: last.removed),
      "lastConfigured": NSNumber(value: last.configured),
      "lastCoreMilliseconds": NSNumber(value: timing.core * 1000),
      "lastHostMilliseconds": NSNumber(value: timing.host * 1000),
    ]
  }

  private func refresh(_ entry: Entry) -> Bool {
    let node = entry.node
    guard node.effectsKey != entry.effects.key else { return false }
    let old = entry.effects.filter.matrices
    entry.effects = node.hasEffects ? owner.paint(node.id, key: node.effectsKey) : .none
    return old != entry.effects.filter.matrices
  }

  func refreshControls() {
    for entry in entries.values {
      if let view = entry.view, view.control != nil { configure(entry, view) }
    }
  }

  private func reconfigure(_ entry: Entry) {
    if let view = entry.view { configure(entry, view) }
    for id in entry.children {
      if let child = entries[id] { reconfigure(child) }
    }
  }

  private func filter(_ id: UInt32) -> ColorFilter {
    if let found = filters[id] { return found }
    guard let entry = entries[id] else { return .none }
    let found = entry.effects.filter.then(filter(entry.node.parent))
    filters[id] = found
    return found
  }

  private func begin() {
    isBusy = true
    stamp += 1
    regions.removeAll(keepingCapacity: true)
    origins.removeAll(keepingCapacity: true)
    filters.removeAll(keepingCapacity: true)
    scale = root.traitCollection.displayScale
    tint = (
      owner.tintColor.resolvedColor(with: UITraitCollection(userInterfaceStyle: .light)).cgColor,
      owner.tintColor.resolvedColor(with: UITraitCollection(userInterfaceStyle: .dark)).cgColor
    )
  }

  private func source(_ entry: Entry) {
    let node = entry.node
    guard !node.image.isEmpty else {
      images.remove(node.id)
      return
    }
    let url = URL(string: node.image, relativeTo: owner.baseURL).map { owner.bundled($0.absoluteURL) ?? $0.absoluteURL }
    images.source(node.id, url: url, eager: owner.attribute(node.id, "loading")?.lowercased() != "lazy")
  }

  private func place(_ entry: Entry) {
    let shows = shows(entry)
    if let view = entry.view {
      if !shows {
        unrealize(entry)
      } else if view.kind != entry.node.kind || (view.clipper != nil) != entry.node.wantsClipper {
        unrealize(entry)
        realize(entry)
      } else {
        configure(entry, view)
      }
    } else if shows {
      realize(entry)
    }
  }

  private func shows(_ entry: Entry) -> Bool {
    let node = entry.node
    if node.parent == noNode { return node.id == top || owner.surfaceContainer(node.id) != nil }
    if node.kind == .scroller || pinned.contains(node.id) { return true }
    let region = region(node.parent)
    let reach = entry.effects.shadows.map(\.reach).max() ?? 0
    let frame = node.paintedFrame.insetBy(dx: -reach - node.outlineWidth, dy: -reach - node.outlineWidth)
    return frame.minX <= region.maxX && frame.maxX >= region.minX && frame.minY <= region.maxY
      && frame.maxY >= region.minY
  }

  private func region(_ id: UInt32) -> CGRect {
    if let found = regions[id] { return found }
    guard let entry = entries[id] else { return .null }
    let node = entry.node
    let found: CGRect =
      if node.parent == noNode, node.id != top {
        .infinite
      } else if node.parent == noNode {
        visible(root, inset: .zero, axes: node.scroll).offsetBy(dx: -node.frame.minX, dy: -node.frame.minY)
      } else if !CATransform3DIsIdentity(node.transform) {
        .infinite
      } else if let view = entry.view, let scroller = view.scroller {
        visible(scroller, inset: view.inset, axes: node.scroll)
      } else {
        region(node.parent).offsetBy(dx: -node.frame.minX, dy: -node.frame.minY)
      }
    regions[id] = found
    return found
  }

  private func visible(_ scroller: Scroller, inset: UIEdgeInsets, axes: UInt8) -> CGRect {
    let size = scroller.bounds.size
    let dx = axes & 1 != 0 ? size.width : 0
    let dy = axes & 2 != 0 ? size.height : 0
    let offset = scroller.contentOffset
    return CGRect(
      x: inset.left + offset.x - dx, y: inset.top + offset.y - dy, width: size.width + 2 * dx,
      height: size.height + 2 * dy)
  }

  private func cull(_ entry: Entry) {
    for id in entry.children {
      guard let child = entries[id] else { continue }
      let shows = shows(child)
      if child.view != nil {
        if shows { cull(child) } else { unrealize(child) }
      } else if shows {
        realize(child)
      }
    }
  }

  private func realize(_ entry: Entry) {
    let kind = entry.node.kind
    let view = pools[kind]?.popLast() ?? NodeView()
    view.kind = kind
    entry.view = view
    realized += 1
    configure(entry, view)
    if let scroller = view.scroller, let offset = offsets[entry.node.id] {
      let delegate = scroller.delegate
      scroller.delegate = nil
      scroller.contentOffset = scroller.clamp(offset)
      scroller.delegate = delegate
    }
    insert(entry, view)
    for id in entry.children {
      guard let child = entries[id], child.view == nil, shows(child) else { continue }
      realize(child)
    }
  }

  private func unrealize(_ entry: Entry) {
    guard let view = entry.view else { return }
    for id in entry.children {
      if let child = entries[id], child.view != nil { unrealize(child) }
    }
    entry.view = nil
    realized -= 1
    regions[entry.node.id] = nil
    if let control = view.control, control.isFirstResponder { owner.resign(control) }
    view.embed(nil)
    view.removeFromSuperview()
    if !entry.node.image.isEmpty { images.hide(entry.node.id) }
    guard view.kind.isReusable, view.scroller == nil, view.control == nil else { return }
    view.prepareForReuse()
    if pools[view.kind, default: []].count < 256 { pools[view.kind, default: []].append(view) }
  }

  private func configure(_ entry: Entry, _ view: NodeView) {
    let node = entry.node
    entry.stamp = stamp
    configured += 1
    let parentOrigin = origin(node.parent)
    let exact = node.frame.offsetBy(dx: parentOrigin.x, dy: parentOrigin.y)
    let snapped = CGRect(
      x: snap(exact.minX), y: snap(exact.minY), width: snap(exact.maxX) - snap(exact.minX),
      height: snap(exact.maxY) - snap(exact.minY))
    let local = snapped.offsetBy(dx: -parentOrigin.x, dy: -parentOrigin.y)
    let frame = entries[node.parent]?.view?.childFrame(local) ?? local
    let owner = owner
    let field =
      node.isTextControl
      ? FieldConfig(
        node, font: text.font(for: node.textStyle) as UIFont,
        placeholderFont: text.font(for: node.placeholderStyle) as UIFont, inForm: isInForm(entry),
        attribute: { owner.attribute(node.id, $0) })
      : nil
    let value = node.isTextControl ? owner.attribute(node.id, "value") ?? "" : nil
    let filter = filter(node.id)
    var effects = entry.effects
    effects.filter = filter
    if let drop = effects.dropShadow { effects.dropShadow?.color = self.filter(node.parent).apply(drop.color) }
    view.update(
      node.filtered(filter), effects: effects, frame: frame, scale: scale, tint: tint, text: text, field: field,
      value: value, owner: owner)
    view.embed(owner.natives.view(for: node.id))
    accessibility(entry, view)
    if !node.image.isEmpty { images.show(node.id, in: view, rect: node.imageRect, scale: scale) }
    view.showSvg(node, scale: scale) { owner.svg(node.id) }
    if node.id == top { root.update(content: node.contentSize, axes: node.scroll, overscroll: node.overscroll) }
  }

  private func snap(_ value: CGFloat) -> CGFloat {
    (value * scale).rounded() / scale
  }

  private func origin(_ id: UInt32) -> CGPoint {
    if let found = origins[id] { return found }
    guard let node = entries[id]?.node else { return .zero }
    let base = origin(node.parent)
    let found = CGPoint(x: snap(base.x + node.frame.minX), y: snap(base.y + node.frame.minY))
    origins[id] = found
    return found
  }

  private func insert(_ entry: Entry, _ view: NodeView) {
    attach(entry, view)
    if let parent = entries[entry.node.parent], let container = parent.view,
      entry.node.paintOrder < 0 || container.isLowered
    {
      restack(parent, container)
    }
  }

  private func attach(_ entry: Entry, _ view: NodeView) {
    let parent = entries[entry.node.parent]
    let container =
      parent?.view?.contentView ?? (entry.node.id == top ? root.content : owner.surfaceContainer(entry.node.id))
    guard let container else { return }
    guard let siblings = parent?.children else {
      container.addSubview(view)
      return
    }
    var position = entry.node.index
    if position >= siblings.count || siblings[position] != entry.node.id {
      position = siblings.firstIndex(of: entry.node.id) ?? siblings.count
    }
    var before = position - 1
    var after = position + 1
    while before >= 0 || after < siblings.count {
      if after < siblings.count, let next = entries[siblings[after]]?.view, next.superview === container {
        container.insertSubview(view, belowSubview: next)
        return
      }
      if before >= 0, let previous = entries[siblings[before]]?.view, previous.superview === container {
        container.insertSubview(view, aboveSubview: previous)
        return
      }
      before -= 1
      after += 1
    }
    container.addSubview(view)
  }

  private func reorder(_ id: UInt32) {
    guard let parent = entries[id], let view = parent.view else { return }
    let container = view.contentView
    let ordered = parent.children.compactMap { entries[$0]?.view }
    let current = container.subviews.filter { $0 is NodeView }
    if !ordered.elementsEqual(current, by: ===) {
      for child in ordered { container.bringSubviewToFront(child) }
    }
    restack(parent, view)
  }

  private func restack(_ entry: Entry, _ view: NodeView) {
    if view.restack(isStacking: entry.node.isStacking) { configure(entry, view) }
  }

  private func accessibility(_ entry: Entry, _ view: NodeView) {
    let node = entry.node
    let isButton = node.tag == "button"
    let isToggle = node.control == 3 || node.control == 4
    let isLabelPart = !isButton && !node.text.isEmpty && button(of: entry) != nil
    view.isAccessibilityElement =
      node.visible && (isButton || isToggle || (!isLabelPart && !node.text.isEmpty && !node.isTextControl))
    view.accessibilityLabel =
      isToggle
      ? owner.attribute(node.id, "aria-label")
      : isButton ? label(entry) : node.text.trimmingCharacters(in: .whitespacesAndNewlines)
    var traits: UIAccessibilityTraits = isButton || isToggle ? .button : node.text.isEmpty ? .none : .staticText
    if node.disabled, isButton || isToggle { traits.insert(.notEnabled) }
    if isToggle, node.checked { traits.insert(.selected) }
    view.accessibilityTraits = traits
  }

  private func button(of entry: Entry) -> UInt32? {
    var cursor: Entry? = entry
    while let current = cursor {
      if current.node.tag == "button" { return current.node.id }
      cursor = entries[current.node.parent]
    }
    return nil
  }

  private func isInForm(_ entry: Entry) -> Bool {
    var cursor = entries[entry.node.parent]
    while let current = cursor {
      if current.node.tag == "form" { return true }
      cursor = entries[current.node.parent]
    }
    return false
  }

  private func label(_ entry: Entry) -> String {
    var parts: Array<String> = []
    var stack = [entry]
    while let current = stack.popLast() {
      if !current.node.text.isEmpty, current.node.visible {
        parts.append(current.node.text.trimmingCharacters(in: .whitespacesAndNewlines))
      }
      stack.append(contentsOf: current.children.reversed().compactMap { entries[$0] })
    }
    return parts.joined(separator: " ")
  }
}
