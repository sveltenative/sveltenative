import CoreText
import SvelteNativeCore
import UIKit

final class WebFace: @unchecked Sendable {
  enum State {
    case idle, loading, failed
    case loaded(CTFontDescriptor)
  }

  let family: String
  let sources: Array<(url: String, format: String, local: Bool)>
  let weight: ClosedRange<CGFloat>
  let stretch: ClosedRange<CGFloat>
  let style: UInt8
  let ranges: Array<ClosedRange<UInt32>>
  var index = 0
  var state = State.idle

  init(_ face: SnFontFace) {
    family = String(face.family).lowercased()
    sources = UnsafeBufferPointer(start: face.sources, count: face.source_count).map {
      (String($0.url), String($0.format).lowercased(), $0.local)
    }
    weight = CGFloat(face.weight.0)...CGFloat(max(face.weight.0, face.weight.1))
    stretch = CGFloat(face.stretch.0)...CGFloat(max(face.stretch.0, face.stretch.1))
    style = face.style
    let bounds = UnsafeBufferPointer(start: face.ranges, count: face.range_count * 2)
    ranges = stride(from: 0, to: bounds.count, by: 2).map { bounds[$0]...max(bounds[$0], bounds[$0 + 1]) }
  }

  var identity: String {
    "\(family)|\(sources.map(\.url))|\(weight)|\(stretch)|\(style)|\(ranges)"
  }

  var descriptor: CTFontDescriptor? {
    if case .loaded(let descriptor) = state { return descriptor }
    return nil
  }

  var status: UInt8 {
    switch state {
    case .idle: 0
    case .loading: 1
    case .loaded: 2
    case .failed: 3
    }
  }

  var isFailed: Bool {
    if case .failed = state { return true }
    return false
  }

  func covers(_ scalar: UInt32) -> Bool {
    ranges.contains { $0.contains(scalar) }
  }

  func rank(weight desired: CGFloat, italic: Bool, stretch wanted: CGFloat) -> (CGFloat, Int, CGFloat) {
    let narrower = wanted - stretch.upperBound
    let wider = stretch.lowerBound - wanted
    let stretchRank: CGFloat =
      if stretch.contains(wanted) {
        0
      } else if wanted <= 100 {
        narrower > 0 ? narrower : 1000 + wider
      } else {
        wider > 0 ? wider : 1000 + narrower
      }
    let styleRank: Int =
      if italic { [2, 0, 1][Int(min(style, 2))] } else { [0, 2, 1][Int(min(style, 2))] }
    if weight.contains(desired) { return (stretchRank, styleRank, 0) }
    let below = desired - weight.upperBound
    let above = weight.lowerBound - desired
    let distance: CGFloat =
      if desired < 400 {
        below > 0 ? below : 1000 + above
      } else if desired > 500 {
        above > 0 ? above : 1000 + below
      } else if above > 0, weight.lowerBound <= 500 {
        above
      } else if below > 0 {
        500 + below
      } else {
        1000 + above
      }
    return (stretchRank, styleRank, distance)
  }
}

private let supportedFormats: Set<String> = [
  "", "woff", "woff2", "truetype", "opentype", "woff-variations", "woff2-variations", "truetype-variations",
  "opentype-variations",
]

@MainActor
final class FontLoader {
  var decode: (Data) -> Data = { $0 }
  var onLoad: () -> Void = {}
  var onStatus: (WebFace) -> Void = { _ in }
  var local: (URL) -> URL? = { _ in nil }
  private let base: URL?
  private var isScheduled = false

  init(base: URL?) {
    self.base = base
  }

  func load(_ face: WebFace) {
    guard case .idle = face.state else { return }
    face.state = .loading
    onStatus(face)
    attempt(face, from: 0)
  }

  private func attempt(_ face: WebFace, from index: Int) {
    guard index < face.sources.count else {
      face.state = .failed
      loaded(face)
      return
    }
    let source = face.sources[index]
    if source.local {
      if let font = UIFont(name: source.url, size: 12) {
        face.state = .loaded(CTFontCopyFontDescriptor(font as CTFont))
        loaded(face)
      } else {
        attempt(face, from: index + 1)
      }
      return
    }
    guard supportedFormats.contains(source.format),
      let remote = URL(string: source.url, relativeTo: base)?.absoluteURL
    else {
      attempt(face, from: index + 1)
      return
    }
    let url = local(remote) ?? remote
    URLSession.shared.dataTask(with: url) { data, response, _ in
      let status = (response as? HTTPURLResponse)?.statusCode ?? 200
      let body = (200..<300).contains(status) ? data : nil
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          let decoded = body.map(self.decode)
          if let decoded, !decoded.isEmpty,
            let descriptor = CTFontManagerCreateFontDescriptorFromData(decoded as CFData)
          {
            face.state = .loaded(descriptor)
            self.loaded(face)
          } else {
            self.attempt(face, from: index + 1)
          }
        }
      }
    }.resume()
  }

  private func loaded(_ face: WebFace) {
    onStatus(face)
    guard !isScheduled else { return }
    isScheduled = true
    DispatchQueue.main.async {
      MainActor.assumeIsolated {
        self.isScheduled = false
        self.onLoad()
      }
    }
  }
}
