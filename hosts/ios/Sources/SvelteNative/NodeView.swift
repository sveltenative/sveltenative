import CoreText
import SvelteNativeCore
import UIKit

struct Node {
  var id: UInt32
  var parent: UInt32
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

  init(_ node: SnNode) {
    id = node.id
    parent = node.parent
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

final class NodeView: UIView {
  override class var layerClass: AnyClass { NodeLayer.self }

  private var textLayer: TextLayer?

  init() {
    super.init(frame: .zero)
    isUserInteractionEnabled = false
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  func update(_ node: Node, frame: CGRect, text engine: TextEngine) {
    self.frame = frame
    alpha = node.opacity

    let size = frame.size
    let background = node.visible ? node.background.cgColor : nil
    let colors = node.borderColors.map { node.visible ? $0.cgColor : nil }
    let widths = node.visible ? node.borderWidths : [0, 0, 0, 0]
    let radii = Self.fit(node.radii, in: size)
    let uniform =
      Set(widths).count == 1 && Set(radii).count == 1
      && (widths[0] == 0 || Set(node.borderColors.map(\.rgba)).count == 1)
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
      nodeLayer.decoration = Decoration(size: size, background: background, widths: widths, colors: colors, radii: radii)
    }
    layer.cornerCurve = .circular
    clipsToBounds = node.clips
    layer.mask = node.clips && !uniform ? Self.mask(size: size, radii: radii) : nil

    if node.text.isEmpty || !node.visible {
      textLayer?.removeFromSuperlayer()
      textLayer = nil
    } else {
      var content = CGRect(origin: .zero, size: size).inset(by: node.contentInset)
      let layout = engine.layout(node.text, style: node.textStyle, maxWidth: content.width)
      if node.tag == "button" {
        content.origin.y += (content.height - layout.height) / 2
      }
      let text = textLayer ?? TextLayer()
      if textLayer == nil {
        text.contentsScale = traitCollection.displayScale
        layer.addSublayer(text)
        textLayer = text
      }
      text.show(layout, color: node.color.cgColor, align: node.textAlign, in: content, overhang: node.textStyle.size)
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

    let inner = CGRect(x: w[3], y: w[0], width: max(0, rect.width - w[1] - w[3]), height: max(0, rect.height - w[0] - w[2]))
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

final class TextLayer: CALayer {
  private var layout: TextLayout?
  private var color: CGColor?
  private var align: UInt8 = 0
  private var contentWidth: CGFloat = 0
  private var overhang: CGFloat = 0

  func show(_ layout: TextLayout, color: CGColor?, align: UInt8, in content: CGRect, overhang: CGFloat) {
    self.layout = layout
    self.color = color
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
    }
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
