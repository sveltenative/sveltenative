import SvelteNativeCore
import UIKit

struct Shadow {
  var offset: CGSize
  var blur: CGFloat
  var spread: CGFloat
  var color: SnColor
  var inset: Bool

  init(_ shadow: SnShadow) {
    offset = CGSize(width: CGFloat(shadow.x), height: CGFloat(shadow.y))
    blur = CGFloat(shadow.blur)
    spread = CGFloat(shadow.spread)
    color = shadow.color
    inset = shadow.inset
  }

  var reach: CGFloat { max(abs(offset.width), abs(offset.height)) + spread + blur * 1.5 }
}

struct ColorFilter {
  var matrices: Array<Array<Float>>

  static let none = ColorFilter(matrices: [])

  var isEmpty: Bool { matrices.isEmpty }

  func then(_ next: ColorFilter) -> ColorFilter {
    ColorFilter(matrices: matrices + next.matrices)
  }

  func apply(_ color: SnColor) -> SnColor {
    guard !matrices.isEmpty, color.a > 0 else { return color }
    var rgba = [color.r, color.g, color.b, color.a]
    for m in matrices {
      rgba = (0..<4).map { row in
        let base = row * 5
        let value = m[base] * rgba[0] + m[base + 1] * rgba[1] + m[base + 2] * rgba[2] + m[base + 3] * rgba[3] + m[base + 4]
        return min(max(value, 0), 1)
      }
    }
    return SnColor(r: rgba[0], g: rgba[1], b: rgba[2], a: rgba[3])
  }
}

struct Background {
  var kind: UInt8
  var tile: CGRect
  var repeats: (x: Bool, y: Bool)
  var clip: UInt8
  var start: CGPoint
  var end: CGPoint
  var center: CGPoint
  var radius: CGSize
  var angle: CGFloat
  var colors: Array<SnColor>
  var locations: Array<CGFloat>

  init(_ layer: SnLayer) {
    kind = layer.kind
    tile = CGRect(
      x: CGFloat(layer.tile.0), y: CGFloat(layer.tile.1), width: CGFloat(layer.tile.2), height: CGFloat(layer.tile.3))
    repeats = (layer.repeat.0 != 3, layer.repeat.1 != 3)
    clip = layer.clip
    start = CGPoint(x: CGFloat(layer.start.0), y: CGFloat(layer.start.1))
    end = CGPoint(x: CGFloat(layer.end.0), y: CGFloat(layer.end.1))
    center = CGPoint(x: CGFloat(layer.center.0), y: CGFloat(layer.center.1))
    radius = CGSize(width: CGFloat(layer.radius.0), height: CGFloat(layer.radius.1))
    angle = CGFloat(layer.angle)
    let stops = UnsafeBufferPointer(start: layer.stops, count: layer.stop_count)
    colors = stops.map(\.color)
    locations = stops.map { CGFloat($0.offset) }
  }

  func filtered(_ filter: ColorFilter) -> Background {
    var copy = self
    copy.colors = colors.map(filter.apply)
    return copy
  }

  var gradient: CGGradient? {
    guard kind >= 2, !colors.isEmpty, let space = CGColorSpace(name: CGColorSpace.extendedSRGB) else { return nil }
    let cgColors = colors.map { CGColor(colorSpace: space, components: [CGFloat($0.r), CGFloat($0.g), CGFloat($0.b), CGFloat($0.a)])! }
    var at = locations
    return CGGradient(colorsSpace: space, colors: cgColors as CFArray, locations: &at)
  }
}

struct Effects {
  var key: UInt64
  var shadows: Array<Shadow>
  var backgrounds: Array<Background>
  var filter: ColorFilter
  var opacity: CGFloat
  var dropShadow: Shadow?

  static let none = Effects(key: 0, shadows: [], backgrounds: [], filter: .none, opacity: 1, dropShadow: nil)

  init(key: UInt64, shadows: Array<Shadow>, backgrounds: Array<Background>, filter: ColorFilter, opacity: CGFloat, dropShadow: Shadow?) {
    self.key = key
    self.shadows = shadows
    self.backgrounds = backgrounds
    self.filter = filter
    self.opacity = opacity
    self.dropShadow = dropShadow
  }

  init(_ paint: SnPaint, key: UInt64) {
    self.key = key
    shadows = UnsafeBufferPointer(start: paint.shadows, count: paint.shadow_count).map(Shadow.init)
    backgrounds = UnsafeBufferPointer(start: paint.layers, count: paint.layer_count).map(Background.init)
    var matrices: Array<Array<Float>> = []
    var opacity: CGFloat = 1
    var dropShadow: Shadow?
    var dropAt = 0
    for filter in UnsafeBufferPointer(start: paint.filters, count: paint.filter_count) {
      switch filter.kind {
      case 6: opacity *= min(1, CGFloat(filter.amount))
      case 9 where dropShadow == nil:
        dropShadow = Shadow(filter.shadow)
        dropAt = matrices.count
      case 0, 9: break
      default: matrices.append(withUnsafeBytes(of: filter.matrix) { Array($0.bindMemory(to: Float.self)) })
      }
    }
    filter = ColorFilter(matrices: matrices)
    if let shadow = dropShadow {
      dropShadow?.color = ColorFilter(matrices: Array(matrices[dropAt...])).apply(shadow.color)
    }
    self.opacity = opacity
    self.dropShadow = dropShadow
  }

  var outer: Array<Shadow> { shadows.filter { !$0.inset } }
  var inset: Array<Shadow> { shadows.filter(\.inset) }
}

func drawShadow(_ context: CGContext, _ path: CGPath, color: SnColor, offset: CGSize, blur: CGFloat, evenOdd: Bool) {
  guard let cgColor = color.cgColor else { return }
  let box = path.boundingBoxOfPath
  let area = context.boundingBoxOfClipPath
  let shift = box.maxX - area.minX + blur * 4 + abs(offset.width) + 64
  let base = context.ctm
  let scale = (abs(base.a * base.d - base.b * base.c)).squareRoot()
  let mapped = CGSize(width: shift + offset.width, height: offset.height).applying(
    CGAffineTransform(a: base.a / scale, b: base.b / scale, c: base.c / scale, d: base.d / scale, tx: 0, ty: 0))
  context.saveGState()
  context.setShadow(offset: mapped, blur: blur, color: cgColor)
  context.translateBy(x: -shift, y: 0)
  context.addPath(path)
  context.setFillColor(gray: 0, alpha: 1)
  context.fillPath(using: evenOdd ? .evenOdd : .winding)
  context.restoreGState()
}

func roundedPath(_ rect: CGRect, radii: Array<CGFloat>) -> CGPath {
  roundedPath(rect, radii: radii.map { CGSize(width: $0, height: $0) })
}

func grow(_ radii: Array<CGFloat>, by amount: CGFloat) -> Array<CGFloat> {
  radii.map { $0 > 0 ? max(0, $0 + amount) : 0 }
}

final class ShadowLayer: CALayer {
  var shadows: Array<Shadow> = []
  var box = CGRect.zero
  var radii: Array<CGFloat> = [0, 0, 0, 0]

  override init() {
    super.init()
  }

  override init(layer: Any) {
    super.init(layer: layer)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  func show(_ shadows: Array<Shadow>, size: CGSize, radii: Array<CGFloat>) {
    let reach = shadows.map(\.reach).max() ?? 0
    self.shadows = shadows
    self.radii = radii
    frame = CGRect(origin: .zero, size: size).insetBy(dx: -reach, dy: -reach)
    box = CGRect(origin: CGPoint(x: reach, y: reach), size: size)
    setNeedsDisplay()
  }

  override func draw(in context: CGContext) {
    let outline = roundedPath(box, radii: radii)
    context.addRect(bounds)
    context.addPath(outline)
    context.clip(using: .evenOdd)
    for shadow in shadows.reversed() {
      let shape = roundedPath(
        box.insetBy(dx: -shadow.spread, dy: -shadow.spread).offsetBy(dx: shadow.offset.width, dy: shadow.offset.height),
        radii: grow(radii, by: shadow.spread))
      if shadow.blur <= 0 {
        guard let color = shadow.color.cgColor else { continue }
        context.addPath(shape)
        context.setFillColor(color)
        context.fillPath()
      } else {
        drawShadow(context, shape, color: shadow.color, offset: .zero, blur: shadow.blur, evenOdd: false)
      }
    }
  }
}

func drawInsetShadows(_ context: CGContext, _ shadows: Array<Shadow>, padding box: CGRect, radii: Array<CGSize>) {
  guard !shadows.isEmpty else { return }
  context.saveGState()
  context.addPath(roundedPath(box, radii: radii))
  context.clip()
  for shadow in shadows.reversed() {
    let hole = box.insetBy(dx: shadow.spread, dy: shadow.spread).offsetBy(dx: shadow.offset.width, dy: shadow.offset.height)
    let holeRadii = radii.map { CGSize(width: max(0, $0.width - shadow.spread), height: max(0, $0.height - shadow.spread)) }
    let path = CGMutablePath()
    path.addRect(box.insetBy(dx: -shadow.reach - 8, dy: -shadow.reach - 8))
    if hole.width > 0, hole.height > 0 { path.addPath(roundedPath(hole, radii: holeRadii)) }
    if shadow.blur <= 0 {
      guard let color = shadow.color.cgColor else { continue }
      context.addPath(path)
      context.setFillColor(color)
      context.fillPath(using: .evenOdd)
    } else {
      drawShadow(context, path, color: shadow.color, offset: .zero, blur: shadow.blur, evenOdd: true)
    }
  }
  context.restoreGState()
}

func drawBackground(_ context: CGContext, _ background: Background, clip: CGPath, area: CGRect) {
  guard let gradient = background.gradient else { return }
  let tile = background.tile
  guard tile.width > 0, tile.height > 0 else { return }
  func origins(_ start: CGFloat, _ length: CGFloat, _ low: CGFloat, _ high: CGFloat, _ repeats: Bool) -> Array<CGFloat> {
    guard repeats else { return [start] }
    var at = start - ((start - low) / length).rounded(.up) * length
    var out: Array<CGFloat> = []
    while at < high, out.count < 512 {
      out.append(at)
      at += length
    }
    return out
  }
  let xs = origins(tile.minX, tile.width, area.minX, area.maxX, background.repeats.x)
  let ys = origins(tile.minY, tile.height, area.minY, area.maxY, background.repeats.y)
  context.saveGState()
  context.addPath(clip)
  context.clip()
  let options: CGGradientDrawingOptions = [.drawsBeforeStartLocation, .drawsAfterEndLocation]
  for y in ys {
    for x in xs {
      let rect = CGRect(x: x, y: y, width: tile.width, height: tile.height)
      guard rect.intersects(area) else { continue }
      context.saveGState()
      context.clip(to: rect)
      context.translateBy(x: x, y: y)
      switch background.kind {
      case 2:
        context.drawLinearGradient(gradient, start: background.start, end: background.end, options: options)
      case 3:
        let radius = background.radius
        context.translateBy(x: background.center.x, y: background.center.y)
        context.scaleBy(x: 1, y: radius.width > 0 ? radius.height / radius.width : 1)
        context.drawRadialGradient(
          gradient, startCenter: .zero, startRadius: 0, endCenter: .zero, endRadius: radius.width, options: options)
      default:
        CGContextDrawConicGradient(context, gradient, background.center, (background.angle - 90) * .pi / 180)
      }
      context.restoreGState()
    }
  }
  context.restoreGState()
}

final class OutlineLayer: CAShapeLayer {
  func show(width: CGFloat, style: UInt8, color: SnColor, offset: CGFloat, size: CGSize, radii: Array<CGFloat>) {
    let auto = style == 1
    let ring = auto ? max(2, width) : width
    let box = CGRect(origin: .zero, size: size).insetBy(dx: -offset, dy: -offset)
    let outer = box.insetBy(dx: -ring, dy: -ring)
    frame = outer
    let local = CGAffineTransform(translationX: -outer.minX, y: -outer.minY)
    func band(_ inset: CGFloat, _ thickness: CGFloat) -> CGPath {
      let path = CGMutablePath()
      path.addPath(roundedPath(outer.insetBy(dx: inset, dy: inset), radii: grow(radii, by: offset + ring - inset)), transform: local)
      path.addPath(
        roundedPath(outer.insetBy(dx: inset + thickness, dy: inset + thickness), radii: grow(radii, by: offset + ring - inset - thickness)),
        transform: local)
      return path
    }
    lineDashPattern = nil
    fillRule = .evenOdd
    switch style {
    case 3, 4:
      let middle = CGMutablePath()
      middle.addPath(roundedPath(outer.insetBy(dx: ring / 2, dy: ring / 2), radii: grow(radii, by: offset + ring / 2)), transform: local)
      path = middle
      fillColor = nil
      strokeColor = color.cgColor
      self.lineWidth = ring
      lineCap = style == 4 ? .round : .butt
      lineDashPattern = style == 4 ? [0, NSNumber(value: Double(ring * 2))] : [NSNumber(value: Double(ring * 3)), NSNumber(value: Double(ring * 3))]
    case 5:
      let third = ring / 3
      let path = CGMutablePath()
      path.addPath(band(0, third))
      path.addPath(band(ring - third, third))
      self.path = path
      fillColor = color.cgColor
      strokeColor = nil
    default:
      let path = CGMutablePath()
      path.addPath(band(0, ring))
      self.path = path
      fillColor = color.cgColor
      strokeColor = nil
      if auto {
        let inner = OutlineLayer.innerRing(band(ring, 1))
        sublayers = [inner]
        return
      }
    }
    sublayers = nil
  }

  private static func innerRing(_ path: CGPath) -> CAShapeLayer {
    let layer = CAShapeLayer()
    layer.path = path
    layer.fillRule = .evenOdd
    layer.fillColor = UIColor.white.cgColor
    return layer
  }
}
