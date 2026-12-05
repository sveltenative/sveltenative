#if canImport(UIKit)
    import UIKit
#elseif canImport(AppKit)
    import AppKit
#endif

enum AttributeChecks {
    static let styles: Set<String> = [
        "background", "border", "color", "colormultiply", "containerbackground", "fill", "navbarbackground", "placeholdercolor",
        "presentationbackground", "rowbackground", "rowseparatortint", "stroke", "tint", "underlinecolor",
    ]

    private static let vector: Set<String> = [
        "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "title",
    ]

    private static let spelled = [
        "colormultiply": "ios:color-multiply", "gesture": "ios:gesture",
        "rowbackground": "ios:row-background", "rowseparatortint": "ios:row-separator-tint", "shader": "ios:shader",
    ]

    private static let structured: [String: (isValid: (JSONValue) -> Bool, problem: String)] = [
        "phases": (
            { PhaseSpec($0) != nil },
            "isn't a phase sequence, so the element doesn't animate. Give it an array of at least two steps, or { steps, trigger }. Each step can set opacity, scale, blur, rotation, x, y, and brightness, plus an animation curve."
        ),
        "keyframes": (
            { KeyframeSpec($0) != nil },
            "isn't a keyframe animation, so the element doesn't animate. Give it a track for opacity, scale, blur, rotation, x, y, or brightness. Each track is an array of { value, duration } keyframes, with an optional curve of linear, cubic, spring, or move."
        ),
        "gesture": (
            { GestureRules($0) != nil },
            "isn't a gesture rule, so the element's gestures keep their defaults. Give it { priority }, where priority is normal, high, or simultaneous."
        ),
        "shortcut": (
            { Keys.shortcut($0) != nil },
            "isn't a keyboard shortcut, so the button has none. Give it modifiers and a key joined with +, such as cmd+s or cmd+shift+n, where the modifiers are cmd, shift, option, and ctrl, and the key is one character or a name such as return, escape, left, or pageup. Or use default or cancel."
        ),
        "keys": (
            { Keys.set($0) != nil },
            "isn't a list of keys, so onkeydown receives every key and handles none of them. Give it an array of key names, such as [\"left\", \"right\"], where each is one character or a name such as return, escape, left, or pageup."
        ),
        "textreveal": (
            { TextReveal($0) != nil },
            "isn't a text reveal, so all of the text shows. Give it a progress from 0 to 1, or { progress, unit } with a unit of character, word, or line."
        ),
    ]

    private static var knownSymbols: Set<String> = []
    private(set) static var knownStyles: Set<String> = []
    private static var knownFonts: Set<String> = []

    static func check(_ name: String, _ value: JSONValue, on node: Node, diagnostics: Diagnostics) {
        guard !node.owned.contains(name) else { return }
        if name == "shader" {
            checkShader(value, on: node, diagnostics: diagnostics)
            return
        }
        if name == "format", node.name == "input", node.attributes["type"]?.string == "number" {
            let unsupported = NumberField.unsupportedOptions(value)
            if !unsupported.isEmpty {
                report(
                    "has options this host doesn't support, so they have no effect. Use style (decimal, percent, or currency), currency, minimumFractionDigits, or maximumFractionDigits.",
                    name, unsupported.joined(separator: ", "), on: node, diagnostics: diagnostics)
            }
            return
        }
        if let structure = structured[name] {
            guard !structure.isValid(value) else { return }
            let encoder = JSONEncoder()
            encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
            let text =
                if case let .string(raw) = value { raw } else {
                    (try? encoder.encode(value)).flatMap { String(data: $0, encoding: .utf8) } ?? ""
                }
            report(structure.problem, name, text, on: node, diagnostics: diagnostics)
            return
        }
        guard case let .string(text) = value, !text.isEmpty, !vector.contains(node.name) else {
            if name == "fontfallbacks", case let .array(fonts) = value {
                for case let .string(font) in fonts { checkFont(font, attribute: name, on: node, diagnostics: diagnostics) }
            }
            return
        }
        if styles.contains(name) || (name == "value" && node.name == "input" && node.attributes["type"]?.string == "color") {
            guard !isStyle(text) else { return }
            report(
                "isn't a color or style, so it has no effect. Use a color name such as \"blue\", a system color such as \"systemGray4\", or a CSS color such as \"#3366ff\" or \"rgb(51 102 255)\".",
                name, text, on: node, diagnostics: diagnostics)
        } else if name == "symbol"
            || (name == "name" && ["option", "sn-empty", "sn-icon", "sn-label", "sn-menu", "sn-tab"].contains(node.name))
        {
            guard !isSymbol(text) else { return }
            report(
                "isn't an SF Symbol on this OS version, so nothing shows. Check the name in the SF Symbols app, which also lists the OS version each symbol needs.",
                name, text, on: node, diagnostics: diagnostics)
        } else if name == "fontname" {
            checkFont(text, attribute: name, on: node, diagnostics: diagnostics)
        }
    }

    private static func checkShader(_ value: JSONValue, on node: Node, diagnostics: Diagnostics) {
        guard let spec = ShaderSpec(value) else {
            var function = ""
            if case let .object(fields) = value { function = fields["function"]?.string ?? "" }
            report(
                "isn't a shader, so it has no effect. Give it a function name, a type of color, distortion, or layer, and arguments that are numbers, arrays of 2 to 4 numbers, { color }, { floats }, \"time\", or \"bounds\".",
                "shader", function, on: node, diagnostics: diagnostics)
            return
        }
        if let problem = Shaders.problem(spec, in: .main) { report(problem, "shader", spec.function, on: node, diagnostics: diagnostics) }
    }

    private static func checkFont(_ font: String, attribute: String, on node: Node, diagnostics: Diagnostics) {
        guard !isFont(font) else { return }
        report(
            "isn't a font this app has, so it uses the system font instead. Add the font file to the app target, list it under UIAppFonts in Info.plist, and use the font's PostScript name, which Font Book shows.",
            attribute, font, on: node, diagnostics: diagnostics)
    }

    private static func report(_ problem: String, _ key: String, _ value: String, on node: Node, diagnostics: Diagnostics) {
        let attribute = spelled[key] ?? key
        diagnostics.report(
            "<\(node.name)> \(attribute)=\"\(value)\" \(problem)", element: node.name, attribute: attribute, value: value,
            location: node.location)
    }

    private static func isStyle(_ text: String) -> Bool {
        if knownStyles.contains(text) { return true }
        guard Palette.style(.string(text)) != nil else { return false }
        if knownStyles.count >= 1024 { knownStyles.removeAll() }
        knownStyles.insert(text)
        return true
    }

    private static func isSymbol(_ name: String) -> Bool {
        if knownSymbols.contains(name) { return true }
        #if canImport(UIKit)
            let exists = UIImage(systemName: name) != nil
        #else
            let exists = NSImage(systemSymbolName: name, accessibilityDescription: nil) != nil
        #endif
        if exists { knownSymbols.insert(name) }
        return exists
    }

    private static func isFont(_ name: String) -> Bool {
        if knownFonts.contains(name) { return true }
        #if canImport(UIKit)
            let exists = UIFont(name: name, size: 17) != nil
        #else
            let exists = NSFont(name: name, size: 17) != nil
        #endif
        if exists { knownFonts.insert(name) }
        return exists
    }
}
