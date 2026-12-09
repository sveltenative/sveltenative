import CoreText
import SvelteNativeCore
import UIKit

struct TextStyle: Hashable {
  var family: String
  var size: CGFloat
  var weight: UInt16
  var italic: Bool
  var letterSpacing: CGFloat
  var numeric: UInt8
  var features: String

  init(_ font: SnFont) {
    family = String(font.family)
    size = CGFloat(font.size)
    weight = font.weight
    italic = font.italic
    letterSpacing = CGFloat(font.letter_spacing)
    numeric = font.numeric
    features = String(font.features)
  }
}

final class TextEngine {
  private var fonts: Dictionary<TextStyle, CTFont> = [:]

  func measure(_ text: SnStr, _ font: SnFont) -> SnMeasured {
    let style = TextStyle(font)
    let resolved = self.font(for: style)
    let ascent = CTFontGetAscent(resolved).rounded()
    let descent = CTFontGetDescent(resolved).rounded()
    let string = String(text)
    let width = string.isEmpty ? 0 : CTLineGetTypographicBounds(line(string, style: style), nil, nil, nil)
    return SnMeasured(
      width: Float(width), ascent: Float(ascent), descent: Float(descent),
      line_height: Float(ascent + descent + CTFontGetLeading(resolved).rounded()),
      x_height: Float(CTFontGetXHeight(resolved)))
  }

  func line(_ text: String, style: TextStyle, wordSpacing: CGFloat = 0, rtl: Bool = false) -> CTLine {
    var attributes: Dictionary<NSAttributedString.Key, Any> = [
      .font: font(for: style),
      NSAttributedString.Key(kCTForegroundColorFromContextAttributeName as String): true,
    ]
    if style.letterSpacing != 0 { attributes[.kern] = style.letterSpacing }
    let presented = textPresentation(text)
    let string = NSMutableAttributedString(
      string: rtl ? "\u{202E}\(presented)\u{202C}" : presented, attributes: attributes)
    if wordSpacing != 0 {
      let characters = string.string as NSString
      for index in 0..<characters.length {
        let unit = characters.character(at: index)
        guard unit == 0x20 || unit == 0xA0 else { continue }
        string.addAttribute(.kern, value: style.letterSpacing + wordSpacing, range: NSRange(location: index, length: 1))
      }
    }
    return CTLineCreateWithAttributedString(string)
  }

  private func textPresentation(_ text: String) -> String {
    guard text.unicodeScalars.contains(where: { $0.properties.isEmoji && !$0.properties.isEmojiPresentation && !$0.isASCII })
    else { return text }
    var scalars = String.UnicodeScalarView()
    let source = Array(text.unicodeScalars)
    for (index, scalar) in source.enumerated() {
      scalars.append(scalar)
      let next = index + 1 < source.count ? source[index + 1].value : 0
      let previous = index > 0 ? source[index - 1].value : 0
      if scalar.properties.isEmoji, previous != 0x200D, !scalar.properties.isEmojiPresentation, !scalar.isASCII,
        next != 0xFE0E, next != 0xFE0F, next != 0x20E3, !(0x1F3FB...0x1F3FF).contains(next), next != 0x200D
      {
        scalars.append("\u{FE0E}")
      }
    }
    return String(scalars)
  }

  func font(for style: TextStyle) -> CTFont {
    var key = style
    key.letterSpacing = 0
    if let font = fonts[key] { return font }
    let font = resolve(style)
    fonts[key] = font
    return font
  }

  private func resolve(_ style: TextStyle) -> CTFont {
    let weight = Self.weight(style.weight)
    var descriptor: UIFontDescriptor?
    for name in style.family.split(separator: ",") {
      let family = name.trimmingCharacters(in: .whitespaces.union(CharacterSet(charactersIn: "\"'")))
      switch family.lowercased() {
      case "system-ui", "-apple-system", "blinkmacsystemfont", "sans-serif", "ui-sans-serif":
        descriptor = UIFont.systemFont(ofSize: style.size, weight: weight).fontDescriptor
      case "serif", "ui-serif":
        descriptor = UIFont.systemFont(ofSize: style.size, weight: weight).fontDescriptor.withDesign(.serif)
      case "monospace", "ui-monospace":
        descriptor = UIFont.monospacedSystemFont(ofSize: style.size, weight: weight).fontDescriptor
      case "ui-rounded":
        descriptor = UIFont.systemFont(ofSize: style.size, weight: weight).fontDescriptor.withDesign(.rounded)
      default:
        if !UIFont.fontNames(forFamilyName: family).isEmpty {
          descriptor = UIFontDescriptor(fontAttributes: [
            .family: family,
            .traits: [UIFontDescriptor.TraitKey.weight: weight],
          ])
        }
      }
      if descriptor != nil { break }
    }
    var resolved = descriptor ?? UIFont.systemFont(ofSize: style.size, weight: weight).fontDescriptor
    if style.italic, let italic = resolved.withSymbolicTraits(resolved.symbolicTraits.union(.traitItalic)) {
      resolved = italic
    }
    let features = Self.features(style)
    if !features.isEmpty {
      resolved = resolved.addingAttributes([.featureSettings: features])
    }
    return UIFont(descriptor: resolved, size: style.size) as CTFont
  }

  private static func features(_ style: TextStyle) -> Array<Dictionary<UIFontDescriptor.FeatureKey, Any>> {
    var settings: Array<(String, Int)> = []
    for (bit, tag) in [(1, "lnum"), (2, "onum"), (4, "pnum"), (8, "tnum"), (16, "zero")] where style.numeric & UInt8(bit) != 0 {
      settings.append((tag, 1))
    }
    for feature in style.features.split(separator: ",") {
      let parts = feature.split(separator: "=")
      guard parts.count == 2, let value = Int(parts[1]) else { continue }
      settings.append((String(parts[0]), value))
    }
    return settings.map { tag, value in
      [
        UIFontDescriptor.FeatureKey(kCTFontOpenTypeFeatureTag as String): tag,
        UIFontDescriptor.FeatureKey(kCTFontOpenTypeFeatureValue as String): value,
      ]
    }
  }

  private static func weight(_ css: UInt16) -> UIFont.Weight {
    switch css {
    case ..<150: .ultraLight
    case ..<250: .thin
    case ..<350: .light
    case ..<450: .regular
    case ..<550: .medium
    case ..<650: .semibold
    case ..<750: .bold
    case ..<850: .heavy
    default: .black
    }
  }
}

extension String {
  init(_ text: SnStr) {
    guard let pointer = text.ptr, text.len > 0 else {
      self = ""
      return
    }
    self = String(decoding: UnsafeBufferPointer(start: pointer, count: text.len), as: UTF8.self)
  }
}
