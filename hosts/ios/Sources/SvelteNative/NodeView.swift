import CoreText
import SvelteNativeCore
import UIKit

enum ViewKind {
  case box, text, toggle, image, vector, scroller, field, area

  var isReusable: Bool {
    switch self {
    case .box, .text, .toggle, .image, .vector: true
    case .scroller, .field, .area: false
    }
  }
}

struct Node {
  var id: UInt32
  var parent: UInt32
  var index: Int
  var tag: String
  var disabled: Bool
  var frame: CGRect
  var visible: Bool
  var clips: Bool
  var opacity: CGFloat
  var background: SnColor
  var borderWidths: Array<CGFloat>
  var borderColors: Array<SnColor>
  var borderStyles: Array<UInt8>
  var radii: Array<CGFloat>
  var padding: Array<CGFloat>
  var text: String
  var baseline: CGFloat
  var rtl: Bool
  var wordSpacing: CGFloat
  var color: SnColor
  var textStyle: TextStyle
  var placeholderStyle: TextStyle
  var textAlign: UInt8
  var control: UInt8
  var checked: Bool
  var readonly: Bool
  var appearance: Bool
  var accent: SnColor
  var placeholderColor: SnColor
  var caretColor: SnColor
  var isDark: Bool
  var decoration: TextDecoration
  var scroll: UInt8
  var contentSize: CGSize
  var image: String
  var imageRect: CGRect
  var svg: UInt64
  var transform: CATransform3D
  var paintOrder: Int
  var isStacking: Bool
  var pointerEvents: Bool
  var outlineWidth: CGFloat
  var outlineStyle: UInt8
  var outlineColor: SnColor
  var outlineOffset: CGFloat
  var overscroll: (x: UInt8, y: UInt8)
  var effects: UInt8
  var effectsKey: UInt64

  init(_ node: SnNode) {
    id = node.id
    parent = node.parent
    index = Int(node.index)
    tag = String(node.tag)
    disabled = node.disabled
    frame = CGRect(x: CGFloat(node.x), y: CGFloat(node.y), width: CGFloat(node.width), height: CGFloat(node.height))
    visible = node.visible
    clips = node.clips
    opacity = CGFloat(node.opacity)
    background = node.background
    let widths = node.border_width
    borderWidths = [widths.0, widths.1, widths.2, widths.3].map { CGFloat($0) }
    let colors = node.border_color
    borderColors = [colors.0, colors.1, colors.2, colors.3]
    let styles = node.border_style
    borderStyles = [styles.0, styles.1, styles.2, styles.3]
    let radii = node.border_radius
    self.radii = [radii.0, radii.1, radii.2, radii.3].map { CGFloat($0) }
    let padding = node.padding
    self.padding = [padding.0, padding.1, padding.2, padding.3].map { CGFloat($0) }
    text = String(node.text)
    baseline = CGFloat(node.baseline)
    rtl = node.rtl
    wordSpacing = CGFloat(node.word_spacing)
    color = node.color
    textStyle = TextStyle(node.font)
    placeholderStyle = TextStyle(node.placeholder_font)
    textAlign = node.text_align
    control = node.control
    checked = node.checked
    readonly = node.readonly
    appearance = node.appearance
    accent = node.accent
    placeholderColor = node.placeholder_color
    caretColor = node.caret_color
    isDark = node.dark
    decoration = TextDecoration(lines: node.decoration, style: node.decoration_style, color: node.decoration_color)
    scroll = node.scroll
    contentSize = CGSize(width: CGFloat(node.content_width), height: CGFloat(node.content_height))
    image = String(node.image)
    let rect = node.image_rect
    imageRect = CGRect(x: CGFloat(rect.0), y: CGFloat(rect.1), width: CGFloat(rect.2), height: CGFloat(rect.3))
    svg = node.svg
    let t = node.transform
    let p = node.perspective
    transform = CATransform3DIdentity
    transform.m11 = CGFloat(t.0)
    transform.m12 = CGFloat(t.1)
    transform.m14 = CGFloat(p.0)
    transform.m21 = CGFloat(t.2)
    transform.m22 = CGFloat(t.3)
    transform.m24 = CGFloat(p.1)
    transform.m41 = CGFloat(t.4)
    transform.m42 = CGFloat(t.5)
    transform.m44 = CGFloat(p.2)
    paintOrder = Int(node.paint_order)
    isStacking = node.stacking
    pointerEvents = node.pointer_events
    outlineWidth = CGFloat(node.outline_width)
    outlineStyle = node.outline_style
    outlineColor = node.outline_color
    outlineOffset = CGFloat(node.outline_offset)
    overscroll = (node.overscroll.0, node.overscroll.1)
    effects = node.effects
    effectsKey = node.effects_key
  }

  func filtered(_ filter: ColorFilter) -> Node {
    guard !filter.isEmpty else { return self }
    var copy = self
    copy.background = filter.apply(background)
    copy.borderColors = borderColors.map(filter.apply)
    copy.color = filter.apply(color)
    copy.accent = filter.apply(accent)
    copy.placeholderColor = filter.apply(placeholderColor)
    copy.caretColor = filter.apply(caretColor)
    copy.outlineColor = filter.apply(outlineColor)
    copy.decoration.color = filter.apply(decoration.color)
    return copy
  }

  var paintedFrame: CGRect {
    guard !CATransform3DIsIdentity(transform) else { return frame }
    let t = transform
    var out = CGRect.null
    for (x, y) in [(0, 0), (frame.width, 0), (0, frame.height), (frame.width, frame.height)] {
      let w = x * t.m14 + y * t.m24 + t.m44
      guard w > 1e-6 else { return .infinite }
      let point = CGPoint(x: (x * t.m11 + y * t.m21 + t.m41) / w, y: (x * t.m12 + y * t.m22 + t.m42) / w)
      out = out.union(CGRect(origin: point, size: .zero))
    }
    return out.offsetBy(dx: frame.minX, dy: frame.minY)
  }

  var hasEffects: Bool { effects != 0 }

  var wantsClipper: Bool { clips && kind == .box }

  var isTextControl: Bool { control == 1 || control == 2 }

  var kind: ViewKind {
    if control == 1 { return .field }
    if control == 2 { return .area }
    if scroll != 0, id != 0 { return .scroller }
    if control == 3 || control == 4 { return .toggle }
    if !image.isEmpty { return .image }
    if svg != 0 { return .vector }
    return text.isEmpty ? .box : .text
  }

  var contentInset: UIEdgeInsets {
    UIEdgeInsets(
      top: padding[0] + borderWidths[0], left: padding[3] + borderWidths[3],
      bottom: padding[2] + borderWidths[2], right: padding[1] + borderWidths[1])
  }
}

struct Decoration {
  var size: CGSize
  var background: CGColor?
  var widths: Array<CGFloat>
  var colors: Array<CGColor?>
  var styles: Array<UInt8> = [0, 0, 0, 0]
  var radii: Array<CGFloat>
  var padding: Array<CGFloat> = [0, 0, 0, 0]
  var backgrounds: Array<Background> = []
  var inset: Array<Shadow> = []
}

final class Scroller: UIScrollView {
  let nodeID: UInt32
  let content = UIView()

  init(nodeID: UInt32) {
    self.nodeID = nodeID
    super.init(frame: .zero)
    contentInsetAdjustmentBehavior = .never
    delaysContentTouches = false
    addSubview(content)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override func touchesShouldCancel(in view: UIView) -> Bool {
    true
  }

  var maxOffset: CGPoint {
    CGPoint(
      x: max(-adjustedContentInset.left, contentSize.width + adjustedContentInset.right - bounds.width),
      y: max(-adjustedContentInset.top, contentSize.height + adjustedContentInset.bottom - bounds.height))
  }

  func clamp(_ point: CGPoint) -> CGPoint {
    let limit = maxOffset
    return CGPoint(
      x: min(max(point.x, -adjustedContentInset.left), limit.x),
      y: min(max(point.y, -adjustedContentInset.top), limit.y))
  }

  func update(content size: CGSize, axes: UInt8, overscroll: (x: UInt8, y: UInt8) = (0, 0)) {
    let horizontal = axes & 1 != 0
    let vertical = axes & 2 != 0
    let next = CGSize(
      width: horizontal ? max(size.width, bounds.width) : bounds.width,
      height: vertical ? max(size.height, bounds.height) : bounds.height)
    if contentSize != next { contentSize = next }
    content.frame = CGRect(origin: .zero, size: next)
    isScrollEnabled = axes != 0
    bouncesHorizontally = overscroll.x != 2
    bouncesVertically = overscroll.y != 2
    alwaysBounceVertical = vertical && overscroll.y != 2
    showsHorizontalScrollIndicator = horizontal
    showsVerticalScrollIndicator = vertical
    if !isTracking, !isDecelerating {
      let clamped = clamp(contentOffset)
      if clamped != contentOffset { contentOffset = clamped }
    }
  }
}

final class NodeView: UIView {
  override class var layerClass: AnyClass { NodeLayer.self }

  private var textLayer: TextLayer?
  private var toggle: ToggleLayer?
  private var imageClip: CALayer?
  private var imageLayer: CALayer?
  private var shadowLayer: ShadowLayer?
  private var outlineLayer: OutlineLayer?
  private var face: NodeLayer?
  private(set) var control: (any TextControl)?
  private(set) var scroller: Scroller?
  private(set) var clipper: UIView?
  private(set) var embedded: UIView?
  private var contentBox = CGRect.zero
  private(set) var inset = UIEdgeInsets.zero
  private(set) var contentRadii = Array(repeating: CGSize.zero, count: 4)
  private(set) var paintOrder = 0
  var kind = ViewKind.box
  var imageKey: String?
  var vector: SvgLayer?

  var contentView: UIView { scroller?.content ?? clipper ?? self }

  init() {
    super.init(frame: .zero)
    isOpaque = false
    layer.anchorPoint = .zero
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    nil
  }

  func childFrame(_ frame: CGRect) -> CGRect {
    scroller == nil && clipper == nil ? frame : frame.offsetBy(dx: -inset.left, dy: -inset.top)
  }

  func embed(_ view: UIView?) {
    if embedded !== view {
      if embedded?.superview === self || embedded?.superview === clipper { embedded?.removeFromSuperview() }
      embedded = view
    }
    guard let view else { return }
    let host = clipper ?? self
    if view.superview !== host { host.insertSubview(view, at: 0) }
    let frame = host === self ? contentBox : contentBox.offsetBy(dx: -inset.left, dy: -inset.top)
    if view.frame != frame { view.frame = frame }
  }

  func prepareForReuse() {
    textLayer?.contents = nil
    imageLayer?.contents = nil
    imageKey = nil
    accessibilityLabel = nil
  }

  func showImage(_ image: CGImage?) {
    imageLayer?.contents = image
  }

  var isLowered: Bool { face != nil }

  func restack(isStacking: Bool) -> Bool {
    let lowered = contentView === self && !isStacking && subviews.contains { ($0 as? NodeView)?.paintOrder ?? 0 < 0 }
    guard lowered else {
      guard let face else { return false }
      face.removeFromSuperlayer()
      self.face = nil
      return true
    }
    let created = face == nil
    let target = face ?? NodeLayer()
    face = target
    if let above = subviews.first(where: { ($0 as? NodeView).map { $0.paintOrder >= 0 } ?? false }) {
      layer.insertSublayer(target, below: above.layer)
    } else {
      layer.addSublayer(target)
    }
    return created
  }

  func update(
    _ node: Node, effects: Effects, frame: CGRect, scale: CGFloat, tint: (light: CGColor, dark: CGColor),
    text engine: TextEngine, field: FieldConfig?, value: String?, owner: TextControlOwner & UIScrollViewDelegate
  ) {
    bounds = CGRect(origin: .zero, size: frame.size)
    center = frame.origin
    transform3D = node.transform
    alpha = node.opacity * effects.opacity
    paintOrder = node.paintOrder

    let size = frame.size
    contentBox = CGRect(origin: .zero, size: size).inset(by: node.contentInset)
    var widths = node.visible ? node.borderWidths : [0, 0, 0, 0]
    var borderColors = node.borderColors
    var borderStyles = node.borderStyles
    var cornerRadii = node.radii
    if node.visible, node.appearance, node.isTextControl {
      let line = node.isDark ? SnColor(r: 0.17, g: 0.17, b: 0.18, a: 1) : SnColor(r: 0.88, g: 0.88, b: 0.89, a: 1)
      widths = Array(repeating: 1 / scale, count: 4)
      borderColors = Array(repeating: line, count: 4)
      borderStyles = [0, 0, 0, 0]
      cornerRadii = Array(repeating: 5, count: 4)
    }
    let background = node.visible ? node.background.cgColor : nil
    let colors = borderColors.map { node.visible ? $0.cgColor : nil }
    let radii = Self.fit(cornerRadii, in: size)
    let backgrounds = node.visible ? effects.backgrounds.map { $0.filtered(effects.filter) } : []
    let insetShadows = node.visible ? effects.inset : []
    let uniform =
      Set(widths).count == 1 && Set(radii).count == 1
      && (widths[0] == 0 || Set(borderColors.map(\.rgba)).count == 1 && borderStyles.allSatisfy { $0 == 0 })
      && backgrounds.isEmpty && insetShadows.isEmpty
    let target = face ?? (layer as! NodeLayer)
    if let face {
      (layer as! NodeLayer).decoration = nil
      layer.backgroundColor = nil
      layer.borderWidth = 0
      face.frame = bounds
      face.contentsScale = scale
    }

    if uniform {
      target.decoration = nil
      target.backgroundColor = background
      target.cornerRadius = radii[0]
      target.borderWidth = widths[0]
      target.borderColor = widths[0] > 0 ? colors[0] : nil
    } else {
      target.backgroundColor = nil
      target.cornerRadius = 0
      target.borderWidth = 0
      target.decoration = Decoration(
        size: size, background: background, widths: widths, colors: colors, styles: borderStyles, radii: radii,
        padding: node.padding, backgrounds: backgrounds, inset: insetShadows)
    }
    target.cornerCurve = .circular
    clipsToBounds = false
    layer.mask = nil

    let outer = node.visible ? effects.outer : []
    if outer.isEmpty {
      shadowLayer?.removeFromSuperlayer()
      shadowLayer = nil
    } else {
      let shadows = shadowLayer ?? ShadowLayer()
      if shadowLayer == nil {
        layer.insertSublayer(shadows, at: 0)
        shadowLayer = shadows
      }
      shadows.contentsScale = scale
      shadows.show(outer.map { shadow in
        var filtered = shadow
        filtered.color = effects.filter.apply(shadow.color)
        return filtered
      }, size: size, radii: radii)
    }

    if node.visible, let drop = effects.dropShadow, let color = drop.color.cgColor {
      layer.shadowColor = color
      layer.shadowOpacity = 1
      layer.shadowOffset = drop.offset
      layer.shadowRadius = drop.blur
    } else if layer.shadowOpacity != 0 {
      layer.shadowOpacity = 0
    }

    if node.visible, node.outlineStyle != 0, node.outlineWidth > 0 || node.outlineStyle == 1, node.outlineColor.a > 0 {
      let outline = outlineLayer ?? OutlineLayer()
      if outlineLayer == nil {
        outline.zPosition = 1
        layer.addSublayer(outline)
        outlineLayer = outline
      }
      outline.contentsScale = scale
      outline.show(
        width: node.outlineWidth, style: node.outlineStyle, color: node.outlineColor, offset: node.outlineOffset,
        size: size, radii: radii)
    } else {
      outlineLayer?.removeFromSuperlayer()
      outlineLayer = nil
    }

    let borders = UIEdgeInsets(top: widths[0], left: widths[3], bottom: widths[2], right: widths[1])
    let innerRadii = [
      CGSize(width: max(0, radii[0] - borders.left), height: max(0, radii[0] - borders.top)),
      CGSize(width: max(0, radii[1] - borders.right), height: max(0, radii[1] - borders.top)),
      CGSize(width: max(0, radii[2] - borders.right), height: max(0, radii[2] - borders.bottom)),
      CGSize(width: max(0, radii[3] - borders.left), height: max(0, radii[3] - borders.bottom)),
    ]
    if node.wantsClipper, kind == .box {
      let clip = clipper ?? UIView()
      if clipper == nil {
        clip.clipsToBounds = true
        clip.isUserInteractionEnabled = false
        addSubview(clip)
        clipper = clip
      }
      inset = borders
      clip.frame = CGRect(origin: .zero, size: size).inset(by: borders)
      clip.layer.mask = Self.mask(clip.bounds.size, radii: innerRadii)
    } else if let clipper {
      clipper.removeFromSuperview()
      self.clipper = nil
      inset = .zero
    }

    if node.scroll != 0, node.id != 0, !node.isTextControl {
      let scroller = self.scroller ?? Scroller(nodeID: node.id)
      if self.scroller == nil {
        scroller.delegate = owner
        for edge in [
          scroller.topEdgeEffect, scroller.bottomEdgeEffect, scroller.leftEdgeEffect, scroller.rightEdgeEffect,
        ] {
          edge.isHidden = true
        }
        insertSubview(scroller, at: 0)
        self.scroller = scroller
      }
      inset = borders
      scroller.frame = CGRect(origin: .zero, size: size).inset(by: inset)
      scroller.layer.cornerRadius = innerRadii.map(\.width).min() ?? 0
      scroller.isUserInteractionEnabled = node.pointerEvents
      scroller.update(content: node.contentSize, axes: node.scroll, overscroll: node.overscroll)
    } else if let scroller {
      scroller.contentOffset = .zero
      scroller.removeFromSuperview()
      self.scroller = nil
      if clipper == nil { inset = .zero }
    }

    if node.text.isEmpty || !node.visible {
      textLayer?.removeFromSuperlayer()
      textLayer = nil
    } else {
      let text = textLayer ?? TextLayer()
      text.contentsScale = scale
      text.drawsAsynchronously = true
      if text.superlayer !== contentView.layer { contentView.layer.addSublayer(text) }
      textLayer = text
      text.show(
        engine.line(node.text, style: node.textStyle, wordSpacing: node.wordSpacing, rtl: node.rtl),
        font: engine.font(for: node.textStyle), color: node.color.cgColor, decoration: node.decoration,
        baseline: node.baseline, in: CGRect(origin: .zero, size: size), overhang: (node.textStyle.size / 2).rounded(.up),
        rtl: node.rtl)
    }

    if node.visible, node.isTextControl, let field, let value {
      let isArea = node.control == 2
      let control: any TextControl =
        if let existing = self.control, (existing is TextArea) == isArea {
          existing
        } else {
          isArea ? TextArea(nodeID: node.id) : TextField(nodeID: node.id)
        }
      if self.control !== control {
        self.control?.removeFromSuperview()
        control.owner = owner
        addSubview(control)
        self.control = control
      }
      control.frame = CGRect(origin: .zero, size: size).inset(by: node.contentInset)
      control.configure(field)
      control.show(value)
    } else if let control {
      control.removeFromSuperview()
      self.control = nil
    }

    let box = node.contentInset
    contentRadii = [
      CGSize(width: max(0, radii[0] - box.left), height: max(0, radii[0] - box.top)),
      CGSize(width: max(0, radii[1] - box.right), height: max(0, radii[1] - box.top)),
      CGSize(width: max(0, radii[2] - box.right), height: max(0, radii[2] - box.bottom)),
      CGSize(width: max(0, radii[3] - box.left), height: max(0, radii[3] - box.bottom)),
    ]
    if node.visible, !node.image.isEmpty {
      let clip = imageClip ?? CALayer()
      let drawn = imageLayer ?? CALayer()
      if imageClip == nil {
        clip.masksToBounds = true
        drawn.contentsGravity = .resize
        clip.addSublayer(drawn)
        layer.insertSublayer(clip, at: 0)
        imageClip = clip
        imageLayer = drawn
      }
      let content = CGRect(origin: .zero, size: size).inset(by: node.contentInset)
      clip.frame = content
      Self.round(clip, radii: contentRadii)
      drawn.frame = node.imageRect.offsetBy(dx: -content.minX, dy: -content.minY)
    } else if let imageClip {
      imageClip.removeFromSuperlayer()
      self.imageClip = nil
      imageLayer = nil
      imageKey = nil
    }

    if node.visible, node.appearance, node.control == 3 || node.control == 4 {
      let toggle = self.toggle ?? ToggleLayer()
      if self.toggle == nil {
        toggle.needsDisplayOnBoundsChange = true
        layer.addSublayer(toggle)
        self.toggle = toggle
      }
      toggle.contentsScale = scale
      toggle.frame = CGRect(origin: .zero, size: size)
      toggle.look = ToggleLook(
        isRadio: node.control == 4, isChecked: node.checked, isDisabled: node.disabled, isDark: node.isDark,
        accent: node.accent.cgColor ?? (node.isDark ? tint.dark : tint.light))
    } else {
      toggle?.removeFromSuperlayer()
      toggle = nil
    }
  }

  static func round(_ layer: CALayer, radii: Array<CGSize>) {
    guard radii.contains(where: { $0 != .zero }) else {
      layer.mask = nil
      return
    }
    let mask = layer.mask as? CAShapeLayer ?? CAShapeLayer()
    mask.path = roundedPath(CGRect(origin: .zero, size: layer.bounds.size), radii: radii)
    layer.mask = mask
  }

  private static func fit(_ radii: Array<CGFloat>, in size: CGSize) -> Array<CGFloat> {
    let sums = [radii[0] + radii[1], radii[1] + radii[2], radii[2] + radii[3], radii[3] + radii[0]]
    let lengths = [size.width, size.height, size.width, size.height]
    var scale: CGFloat = 1
    for (sum, length) in zip(sums, lengths) where sum > length {
      scale = min(scale, length / sum)
    }
    return radii.map { $0 * scale }
  }

  private static func mask(_ size: CGSize, radii: Array<CGSize>) -> CAShapeLayer? {
    guard radii.contains(where: { $0 != .zero }) else { return nil }
    let mask = CAShapeLayer()
    mask.path = roundedPath(CGRect(origin: .zero, size: size), radii: radii)
    return mask
  }
}

final class NodeLayer: CALayer {
  var decoration: Decoration? {
    didSet {
      if decoration == nil {
        contents = nil
      } else {
        setNeedsDisplay()
      }
    }
  }

  override func draw(in context: CGContext) {
    guard let decoration else { return }
    let rect = CGRect(origin: .zero, size: decoration.size)
    let w = decoration.widths
    let outer = roundedPath(rect, radii: decoration.radii.map { CGSize(width: $0, height: $0) })
    let r = decoration.radii
    func box(_ edges: Array<CGFloat>) -> (CGRect, Array<CGSize>) {
      let frame = CGRect(
        x: edges[3], y: edges[0], width: max(0, rect.width - edges[1] - edges[3]),
        height: max(0, rect.height - edges[0] - edges[2]))
      let radii = [
        CGSize(width: max(0, r[0] - edges[3]), height: max(0, r[0] - edges[0])),
        CGSize(width: max(0, r[1] - edges[1]), height: max(0, r[1] - edges[0])),
        CGSize(width: max(0, r[2] - edges[1]), height: max(0, r[2] - edges[2])),
        CGSize(width: max(0, r[3] - edges[3]), height: max(0, r[3] - edges[2])),
      ]
      return (frame, radii)
    }
    let (inner, innerRadii) = box(w)
    let p = decoration.padding
    let boxes = [
      (rect, decoration.radii.map { CGSize(width: $0, height: $0) }), (inner, innerRadii),
      box((0..<4).map { w[$0] + p[$0] }),
    ]
    func clip(_ kind: UInt8) -> (CGRect, CGPath) {
      let (frame, radii) = boxes[Int(min(kind, 2))]
      return (frame, roundedPath(frame, radii: radii))
    }
    if let background = decoration.background {
      context.addPath(clip(decoration.backgrounds.last?.clip ?? 0).1)
      context.setFillColor(background)
      context.fillPath()
    }
    for layer in decoration.backgrounds.reversed() where layer.clip < 3 {
      let (area, path) = clip(layer.clip)
      drawBackground(context, layer, clip: path, area: area)
    }
    drawInsetShadows(context, decoration.inset, padding: inner, radii: innerRadii)
    guard w.contains(where: { $0 > 0 }) else { return }

    context.addPath(outer)
    context.addPath(roundedPath(inner, radii: innerRadii))
    context.clip(using: .evenOdd)

    let corners = [
      (CGPoint(x: rect.minX, y: rect.minY), CGPoint(x: inner.minX, y: inner.minY)),
      (CGPoint(x: rect.maxX, y: rect.minY), CGPoint(x: inner.maxX, y: inner.minY)),
      (CGPoint(x: rect.maxX, y: rect.maxY), CGPoint(x: inner.maxX, y: inner.maxY)),
      (CGPoint(x: rect.minX, y: rect.maxY), CGPoint(x: inner.minX, y: inner.maxY)),
    ]
    for side in 0..<4 {
      guard w[side] > 0, let color = decoration.colors[side] else { continue }
      let (a, innerA) = corners[side]
      let (b, innerB) = corners[(side + 1) % 4]
      context.saveGState()
      context.addLines(between: [a, b, innerB, innerA])
      context.closePath()
      context.clip()
      let width = w[side]
      switch decoration.styles[side] {
      case 1, 2:
        let (middle, middleRadii) = box(w.map { $0 / 2 })
        context.addPath(roundedPath(middle, radii: middleRadii))
        context.setStrokeColor(color)
        context.setLineWidth(width)
        if decoration.styles[side] == 2 {
          context.setLineCap(.round)
          context.setLineDash(phase: 0, lengths: [0, width * 2])
        } else {
          context.setLineDash(phase: 0, lengths: [width * 3, width * 3])
        }
        context.strokePath()
      case 3:
        let (outerThird, outerRadii) = box(w.map { $0 / 3 })
        let (innerThird, innerThirdRadii) = box(w.map { $0 * 2 / 3 })
        context.addPath(outer)
        context.addPath(roundedPath(outerThird, radii: outerRadii))
        context.addPath(roundedPath(innerThird, radii: innerThirdRadii))
        context.addPath(roundedPath(inner, radii: innerRadii))
        context.setFillColor(color)
        context.fillPath(using: .evenOdd)
      default:
        context.setFillColor(color)
        context.fill(rect)
      }
      context.restoreGState()
    }
  }
}

struct TextDecoration: Equatable {
  var lines: UInt8
  var style: UInt8
  var color: SnColor

  static func == (a: TextDecoration, b: TextDecoration) -> Bool {
    a.lines == b.lines && a.style == b.style && a.color.rgba == b.color.rgba
  }
}

final class TextLayer: CALayer {
  private var line: CTLine?
  private var font: CTFont?
  private var color: CGColor?
  private var decoration: TextDecoration?
  private var baseline: CGFloat = 0
  private var contentWidth: CGFloat = 0
  private var overhang: CGFloat = 0
  private var rtl = false

  func show(
    _ line: CTLine, font: CTFont, color: CGColor?, decoration: TextDecoration, baseline: CGFloat, in content: CGRect,
    overhang: CGFloat, rtl: Bool
  ) {
    self.line = line
    self.rtl = rtl
    self.font = font
    self.color = color
    self.decoration = decoration.lines == 0 ? nil : decoration
    self.baseline = baseline
    self.contentWidth = content.width
    self.overhang = overhang
    frame = content.insetBy(dx: -overhang / 2, dy: -overhang)
    setNeedsDisplay()
  }

  override func draw(in context: CGContext) {
    guard let line, let font, let color else { return }
    context.textMatrix = .identity
    context.translateBy(x: 0, y: bounds.height)
    context.scaleBy(x: 1, y: -1)
    context.setFillColor(color)
    let y = bounds.height - overhang - baseline
    let start = rtl ? CTLineGetTrailingWhitespaceWidth(line) : 0
    context.textPosition = CGPoint(x: overhang / 2 + start, y: y)
    CTLineDraw(line, context)
    if let decoration, contentWidth > 0 {
      decorate(context, decoration, font: font, from: overhang / 2, width: contentWidth, baseline: y, fallback: color)
    }
  }

  private func decorate(
    _ context: CGContext, _ decoration: TextDecoration, font: CTFont, from x: CGFloat, width: CGFloat,
    baseline: CGFloat, fallback: CGColor
  ) {
    let thickness = max(1 / contentsScale, CTFontGetUnderlineThickness(font))
    var offsets: Array<CGFloat> = []
    if decoration.lines & 1 != 0 { offsets.append(CTFontGetUnderlinePosition(font)) }
    if decoration.lines & 2 != 0 { offsets.append(CTFontGetAscent(font)) }
    if decoration.lines & 4 != 0 { offsets.append(CTFontGetXHeight(font) / 2) }
    context.saveGState()
    context.setStrokeColor(decoration.color.cgColor ?? fallback)
    context.setLineWidth(thickness)
    for offset in offsets {
      let y = baseline + offset
      switch decoration.style {
      case 1:
        for shift in [thickness, -thickness] {
          context.move(to: CGPoint(x: x, y: y + shift))
          context.addLine(to: CGPoint(x: x + width, y: y + shift))
        }
        context.strokePath()
      case 4:
        let wave = thickness * 2
        var position = x
        context.move(to: CGPoint(x: x, y: y))
        var up = true
        while position < x + width {
          let next = min(position + wave * 2, x + width)
          context.addQuadCurve(
            to: CGPoint(x: next, y: y), control: CGPoint(x: (position + next) / 2, y: y + (up ? wave : -wave)))
          position = next
          up.toggle()
        }
        context.strokePath()
      default:
        switch decoration.style {
        case 2: context.setLineDash(phase: 0, lengths: [thickness, thickness])
        case 3: context.setLineDash(phase: 0, lengths: [thickness * 3, thickness * 3])
        default: context.setLineDash(phase: 0, lengths: [])
        }
        context.move(to: CGPoint(x: x, y: y))
        context.addLine(to: CGPoint(x: x + width, y: y))
        context.strokePath()
      }
    }
    context.restoreGState()
  }
}

func roundedPath(_ rect: CGRect, radii: Array<CGSize>) -> CGPath {
  let path = CGMutablePath()
  let k: CGFloat = 0.552_284_75
  let (tl, tr, br, bl) = (radii[0], radii[1], radii[2], radii[3])
  path.move(to: CGPoint(x: rect.minX + tl.width, y: rect.minY))
  path.addLine(to: CGPoint(x: rect.maxX - tr.width, y: rect.minY))
  path.addCurve(
    to: CGPoint(x: rect.maxX, y: rect.minY + tr.height),
    control1: CGPoint(x: rect.maxX - tr.width * (1 - k), y: rect.minY),
    control2: CGPoint(x: rect.maxX, y: rect.minY + tr.height * (1 - k)))
  path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - br.height))
  path.addCurve(
    to: CGPoint(x: rect.maxX - br.width, y: rect.maxY),
    control1: CGPoint(x: rect.maxX, y: rect.maxY - br.height * (1 - k)),
    control2: CGPoint(x: rect.maxX - br.width * (1 - k), y: rect.maxY))
  path.addLine(to: CGPoint(x: rect.minX + bl.width, y: rect.maxY))
  path.addCurve(
    to: CGPoint(x: rect.minX, y: rect.maxY - bl.height),
    control1: CGPoint(x: rect.minX + bl.width * (1 - k), y: rect.maxY),
    control2: CGPoint(x: rect.minX, y: rect.maxY - bl.height * (1 - k)))
  path.addLine(to: CGPoint(x: rect.minX, y: rect.minY + tl.height))
  path.addCurve(
    to: CGPoint(x: rect.minX + tl.width, y: rect.minY),
    control1: CGPoint(x: rect.minX, y: rect.minY + tl.height * (1 - k)),
    control2: CGPoint(x: rect.minX + tl.width * (1 - k), y: rect.minY))
  path.closeSubpath()
  return path
}

extension SnColor {
  var rgba: Array<Float> { [r, g, b, a] }

  var cgColor: CGColor? {
    guard a > 0, let space = CGColorSpace(name: CGColorSpace.extendedSRGB) else { return nil }
    return CGColor(colorSpace: space, components: [CGFloat(r), CGFloat(g), CGFloat(b), CGFloat(a)])
  }
}
