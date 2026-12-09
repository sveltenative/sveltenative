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
  var radii: Array<CGFloat>
  var padding: Array<CGFloat>
  var text: String
  var color: SnColor
  var textStyle: TextStyle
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
    let radii = node.border_radius
    self.radii = [radii.0, radii.1, radii.2, radii.3].map { CGFloat($0) }
    let padding = node.padding
    self.padding = [padding.0, padding.1, padding.2, padding.3].map { CGFloat($0) }
    text = String(node.text)
    color = node.color
    textStyle = TextStyle(node.font)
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
  }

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
  var radii: Array<CGFloat>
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

  func update(content size: CGSize, axes: UInt8) {
    let horizontal = axes & 1 != 0
    let vertical = axes & 2 != 0
    let next = CGSize(
      width: horizontal ? max(size.width, bounds.width) : bounds.width,
      height: vertical ? max(size.height, bounds.height) : bounds.height)
    if contentSize != next { contentSize = next }
    content.frame = CGRect(origin: .zero, size: next)
    isScrollEnabled = axes != 0
    alwaysBounceVertical = vertical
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
  private(set) var control: (any TextControl)?
  private(set) var scroller: Scroller?
  private(set) var inset = UIEdgeInsets.zero
  var kind = ViewKind.box
  var imageKey: String?
  var vector: SvgLayer?

  var contentView: UIView { scroller?.content ?? self }

  init() {
    super.init(frame: .zero)
    isOpaque = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    nil
  }

  func childFrame(_ frame: CGRect) -> CGRect {
    scroller == nil ? frame : frame.offsetBy(dx: -inset.left, dy: -inset.top)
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

  func update(
    _ node: Node, frame: CGRect, scale: CGFloat, tint: (light: CGColor, dark: CGColor), text engine: TextEngine,
    field: FieldConfig?,
    value: String?, owner: TextControlOwner & UIScrollViewDelegate
  ) {
    self.frame = frame
    alpha = node.opacity

    let size = frame.size
    var widths = node.visible ? node.borderWidths : [0, 0, 0, 0]
    var borderColors = node.borderColors
    var cornerRadii = node.radii
    if node.visible, node.appearance, node.isTextControl {
      let line = node.isDark ? SnColor(r: 0.17, g: 0.17, b: 0.18, a: 1) : SnColor(r: 0.88, g: 0.88, b: 0.89, a: 1)
      widths = Array(repeating: 1 / scale, count: 4)
      borderColors = Array(repeating: line, count: 4)
      cornerRadii = Array(repeating: 5, count: 4)
    }
    let background = node.visible ? node.background.cgColor : nil
    let colors = borderColors.map { node.visible ? $0.cgColor : nil }
    let radii = Self.fit(cornerRadii, in: size)
    let uniform =
      Set(widths).count == 1 && Set(radii).count == 1
      && (widths[0] == 0 || Set(borderColors.map(\.rgba)).count == 1)
    let nodeLayer = layer as! NodeLayer

    if uniform {
      nodeLayer.decoration = nil
      layer.backgroundColor = background
      layer.cornerRadius = radii[0]
      layer.borderWidth = widths[0]
      layer.borderColor = widths[0] > 0 ? colors[0] : nil
    } else {
      layer.backgroundColor = nil
      layer.cornerRadius = 0
      layer.borderWidth = 0
      nodeLayer.decoration = Decoration(
        size: size, background: background, widths: widths, colors: colors, radii: radii)
    }
    layer.cornerCurve = .circular
    clipsToBounds = node.clips
    layer.mask = node.clips && !uniform ? Self.mask(size: size, radii: radii) : nil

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
      inset = UIEdgeInsets(top: widths[0], left: widths[3], bottom: widths[2], right: widths[1])
      scroller.frame = CGRect(origin: .zero, size: size).inset(by: inset)
      scroller.update(content: node.contentSize, axes: node.scroll)
    } else if let scroller {
      scroller.contentOffset = .zero
      scroller.removeFromSuperview()
      self.scroller = nil
      inset = .zero
    }

    if node.text.isEmpty || !node.visible {
      textLayer?.removeFromSuperlayer()
      textLayer = nil
    } else {
      var content = childFrame(CGRect(origin: .zero, size: size).inset(by: node.contentInset))
      let exact = node.frame.width - node.contentInset.left - node.contentInset.right
      let layout = engine.layout(node.text, style: node.textStyle, maxWidth: max(content.width, exact))
      if node.tag == "button" {
        content.origin.y += (content.height - layout.height) / 2
      }
      let text = textLayer ?? TextLayer()
      text.contentsScale = scale
      if text.superlayer !== contentView.layer { contentView.layer.addSublayer(text) }
      textLayer = text
      text.show(
        layout, color: node.color.cgColor, decoration: node.decoration, align: node.textAlign, in: content,
        overhang: node.textStyle.size)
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
      let box = node.contentInset
      let content = CGRect(origin: .zero, size: size).inset(by: box)
      clip.frame = content
      let inner = [
        CGSize(width: max(0, radii[0] - box.left), height: max(0, radii[0] - box.top)),
        CGSize(width: max(0, radii[1] - box.right), height: max(0, radii[1] - box.top)),
        CGSize(width: max(0, radii[2] - box.right), height: max(0, radii[2] - box.bottom)),
        CGSize(width: max(0, radii[3] - box.left), height: max(0, radii[3] - box.bottom)),
      ]
      if inner.allSatisfy({ $0 == .zero }) {
        clip.mask = nil
      } else {
        let mask = clip.mask as? CAShapeLayer ?? CAShapeLayer()
        mask.path = roundedPath(CGRect(origin: .zero, size: content.size), radii: inner)
        clip.mask = mask
      }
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

  private static func fit(_ radii: Array<CGFloat>, in size: CGSize) -> Array<CGFloat> {
    let sums = [radii[0] + radii[1], radii[1] + radii[2], radii[2] + radii[3], radii[3] + radii[0]]
    let lengths = [size.width, size.height, size.width, size.height]
    var scale: CGFloat = 1
    for (sum, length) in zip(sums, lengths) where sum > length {
      scale = min(scale, length / sum)
    }
    return radii.map { $0 * scale }
  }

  private static func mask(size: CGSize, radii: Array<CGFloat>) -> CAShapeLayer {
    let mask = CAShapeLayer()
    mask.path = roundedPath(CGRect(origin: .zero, size: size), radii: radii.map { CGSize(width: $0, height: $0) })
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
    if let background = decoration.background {
      context.addPath(outer)
      context.setFillColor(background)
      context.fillPath()
    }
    guard w.contains(where: { $0 > 0 }) else { return }

    let inner = CGRect(
      x: w[3], y: w[0], width: max(0, rect.width - w[1] - w[3]), height: max(0, rect.height - w[0] - w[2]))
    let r = decoration.radii
    let innerRadii = [
      CGSize(width: max(0, r[0] - w[3]), height: max(0, r[0] - w[0])),
      CGSize(width: max(0, r[1] - w[1]), height: max(0, r[1] - w[0])),
      CGSize(width: max(0, r[2] - w[1]), height: max(0, r[2] - w[2])),
      CGSize(width: max(0, r[3] - w[3]), height: max(0, r[3] - w[2])),
    ]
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
      context.setFillColor(color)
      context.fill(rect)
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
  private var layout: TextLayout?
  private var color: CGColor?
  private var decoration: TextDecoration?
  private var align: UInt8 = 0
  private var contentWidth: CGFloat = 0
  private var overhang: CGFloat = 0

  func show(
    _ layout: TextLayout, color: CGColor?, decoration: TextDecoration, align: UInt8, in content: CGRect,
    overhang: CGFloat
  ) {
    self.layout = layout
    self.color = color
    self.decoration = decoration.lines == 0 ? nil : decoration
    self.align = align
    self.contentWidth = content.width
    self.overhang = overhang
    frame = content.insetBy(dx: -overhang, dy: -overhang)
    setNeedsDisplay()
  }

  override func draw(in context: CGContext) {
    guard let layout, let color else { return }
    context.textMatrix = .identity
    context.translateBy(x: 0, y: bounds.height)
    context.scaleBy(x: 1, y: -1)
    context.setFillColor(color)
    for (index, entry) in layout.lines.enumerated() {
      var line = entry.line
      var width = entry.width
      if align == 3, !entry.breaksParagraph, let justified = CTLineCreateJustifiedLine(line, 1, Double(contentWidth)) {
        line = justified
        width = contentWidth
      }
      let free = contentWidth - width
      let offset: CGFloat =
        switch align {
        case 1: free / 2
        case 2: free
        default: 0
        }
      let baseline = overhang + CGFloat(index) * layout.lineHeight + layout.baseline
      context.textPosition = CGPoint(x: overhang + offset, y: bounds.height - baseline)
      CTLineDraw(line, context)
      if let decoration, width > 0 {
        decorate(
          context, decoration, font: layout.font, from: overhang + offset, width: width,
          baseline: bounds.height - baseline, fallback: color)
      }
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
