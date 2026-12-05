import SwiftUI

enum LoweredShape {
    static let name = "sn:shape"
}

nonisolated struct SVGShape: InsettableShape {
    let path: Path
    let viewBox: CGRect?

    func inset(by amount: CGFloat) -> InsetShape<Self> {
        InsetShape(base: self, amount: amount)
    }

    func path(in rect: CGRect) -> Path {
        guard let viewBox, viewBox.width > 0, viewBox.height > 0 else { return path }
        let scale = min(rect.width / viewBox.width, rect.height / viewBox.height)
        let transform = CGAffineTransform(
            translationX: rect.minX + (rect.width - viewBox.width * scale) / 2 - viewBox.minX * scale,
            y: rect.minY + (rect.height - viewBox.height * scale) / 2 - viewBox.minY * scale
        )
        .scaledBy(x: scale, y: scale)
        return path.applying(transform)
    }

    static func viewBox(_ value: String?) -> CGRect? {
        guard let value else { return nil }
        let numbers = value.split(whereSeparator: { $0 == " " || $0 == "," }).compactMap { Double($0) }
        guard numbers.count == 4 else { return nil }
        return CGRect(x: numbers[0], y: numbers[1], width: numbers[2], height: numbers[3])
    }
}

@MainActor enum SVGPathCache {
    private static var paths: [String: Path] = [:]

    static func path(_ data: String) -> Path {
        if let path = paths[data] { return path }
        let path = SVGPath.parse(data)
        if paths.count >= 256 { paths.removeAll() }
        paths[data] = path
        return path
    }
}

nonisolated struct InsetShape<Base: Shape>: InsettableShape {
    let base: Base
    let amount: CGFloat

    func path(in rect: CGRect) -> Path {
        base.path(in: rect.insetBy(dx: amount, dy: amount))
    }

    func inset(by amount: CGFloat) -> Self {
        Self(base: base, amount: self.amount + amount)
    }
}
