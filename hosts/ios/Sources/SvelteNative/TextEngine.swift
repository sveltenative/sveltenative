import CoreText
import SvelteNativeCore
import UIKit

struct TextStyle: Hashable {
  var family: String
  var size: CGFloat
  var weight: UInt16
  var italic: Bool
  var letterSpacing: CGFloat
  var lineHeight: CGFloat
  var wraps: Bool

  init(_ font: SnFont) {
    family = String(font.family)
    size = CGFloat(font.size)
    weight = font.weight
    italic = font.italic
    letterSpacing = CGFloat(font.letter_spacing)
    lineHeight = CGFloat(font.line_height)
    wraps = font.wraps
  }
}

struct TextLayout {
  var lines: Array<(line: CTLine, width: CGFloat, breaksParagraph: Bool)>
  var lineHeight: CGFloat
  var baseline: CGFloat
  var width: CGFloat
  var font: CTFont

  var height: CGFloat { lineHeight * CGFloat(lines.count) }
}

final class TextEngine {
  private var fonts: Dictionary<TextStyle, CTFont> = [:]

  func measure(_ text: SnStr, _ font: SnFont, maxWidth: Float) -> SnMeasured {
    let layout = layout(String(text), style: TextStyle(font), maxWidth: maxWidth < 0 ? nil : CGFloat(maxWidth))
    return SnMeasured(width: Float(layout.width), height: Float(layout.height), baseline: Float(layout.baseline))
  }

  func layout(_ text: String, style: TextStyle, maxWidth: CGFloat?) -> TextLayout {
    let font = font(for: style)
    let ascent = CTFontGetAscent(font).rounded()
    let descent = CTFontGetDescent(font).rounded()
    let normal = ascent + descent + CTFontGetLeading(font).rounded()
    let lineHeight = style.lineHeight < 0 ? normal : style.lineHeight
    let baseline = ((lineHeight - ascent - descent) / 2).rounded(.down) + ascent

    var attributes: Dictionary<NSAttributedString.Key, Any> = [
      .font: font,
      NSAttributedString.Key(kCTForegroundColorFromContextAttributeName as String): true,
    ]
    if style.letterSpacing != 0 { attributes[.kern] = style.letterSpacing }
    let string = NSAttributedString(string: textPresentation(text), attributes: attributes)
    let characters = string.string as NSString
    let typesetter = CTTypesetterCreateWithAttributedString(string)
    let limit = Double(style.wraps ? maxWidth.map { $0 + 0.01 } ?? 1e7 : 1e7)

    var lines: Array<(line: CTLine, width: CGFloat, breaksParagraph: Bool)> = []
    var widest: CGFloat = 0
    var start = 0
    while start < characters.length {
      var count = max(1, CTTypesetterSuggestLineBreak(typesetter, start, limit))
      count = extendToWordEnd(characters, start: start, count: count)
      let line = CTTypesetterCreateLine(typesetter, CFRange(location: start, length: count))
      let width = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil) - CTLineGetTrailingWhitespaceWidth(line))
      let last = characters.character(at: start + count - 1)
      lines.append((line, width, start + count == characters.length || isNewline(last)))
      widest = max(widest, width)
      start += count
    }
    if lines.isEmpty {
      lines.append((CTLineCreateWithAttributedString(string), 0, true))
    }
    return TextLayout(
      lines: lines, lineHeight: lineHeight, baseline: baseline, width: (widest * 64).rounded(.up) / 64, font: font)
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

  private func extendToWordEnd(_ characters: NSString, start: Int, count: Int) -> Int {
    let end = start + count
    guard end < characters.length, !isBreak(characters.character(at: end)) else { return count }
    for index in start..<end where isBreak(characters.character(at: index)) || characters.character(at: index) == 0x2D {
      return count
    }
    var next = end
    while next < characters.length, !isBreak(characters.character(at: next)) { next += 1 }
    return next - start
  }

  private func isBreak(_ unit: unichar) -> Bool {
    unit == 0x20 || unit == 0x09 || isNewline(unit)
  }

  private func isNewline(_ unit: unichar) -> Bool {
    unit == 0x0A || unit == 0x0D || unit == 0x2028 || unit == 0x2029
  }

  func font(for style: TextStyle) -> CTFont {
    var key = style
    key.letterSpacing = 0
    key.lineHeight = 0
    key.wraps = true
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
    return UIFont(descriptor: resolved, size: style.size) as CTFont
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
