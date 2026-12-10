import ImageIO
import Nuke
import SvelteNativeCore
import UIKit

@MainActor
final class Images {
  private struct Source {
    var url: URL?
    var natural: CGSize?
    var load: Task<Void, Never>?
    var display: Task<Void, Never>?
    var isStarted = false
  }

  nonisolated static let broken: CGImage? = {
    guard let url = URL(string: String(sn_broken_image())), let data = try? Data(contentsOf: url),
      let source = CGImageSourceCreateWithData(data as CFData, nil)
    else { return nil }
    return CGImageSourceCreateImageAtIndex(source, 0, nil)
  }()

  var deliver: ((Array<NSNumber>) -> Void)?
  var backgroundLoaded: ((URL) -> Void)?
  private var loading: Set<URL> = []
  private var failed: Set<URL> = []
  private var sources: Dictionary<UInt32, Source> = [:]
  private var pending: Array<NSNumber> = []
  private var isScheduled = false
  private let pipeline = ImagePipeline.shared

  var count: Int { sources.count }

  private static func request(_ url: URL) -> ImageRequest {
    guard url.scheme == "blob" else { return ImageRequest(url: url) }
    return ImageRequest(id: url.absoluteString) {
      guard let entry = Blobs.read(url) else { throw URLError(.fileDoesNotExist) }
      return entry.data
    }
  }

  var cacheBytes: Int { (pipeline.configuration.imageCache as? ImageCache)?.totalCost ?? 0 }

  var cacheLimit: Int { (pipeline.configuration.imageCache as? ImageCache)?.costLimit ?? 0 }

  func source(_ id: UInt32, url: URL?, eager: Bool) {
    remove(id)
    sources[id] = Source(url: url)
    if eager { start(id) }
  }

  func remove(_ id: UInt32) {
    guard let source = sources.removeValue(forKey: id) else { return }
    source.load?.cancel()
    source.display?.cancel()
  }

  func removeAll() {
    for id in Array(sources.keys) { remove(id) }
    pending = []
  }

  func show(_ id: UInt32, in view: NodeView, rect: CGRect, scale: CGFloat) {
    guard var source = sources[id] else { return }
    if !source.isStarted { start(id) }
    source = sources[id] ?? source
    guard let url = source.url, let natural = source.natural, rect.width > 0, rect.height > 0 else { return }
    let factor = max(rect.width * scale / natural.width, rect.height * scale / natural.height)
    let longest = max(natural.width, natural.height)
    let pixels = min(longest, (longest * factor / 32).rounded(.up) * 32)
    let key = "\(url.absoluteString)#\(Int(pixels))"
    guard view.imageKey != key else { return }
    view.imageKey = key
    var request = Self.request(url)
    request.thumbnail = ImageRequest.ThumbnailOptions(maxPixelSize: pixels)
    source.display?.cancel()
    if let cached = pipeline.cache[request]?.image.cgImage {
      view.showImage(cached)
      source.display = nil
      sources[id] = source
      return
    }
    view.showImage(nil)
    source.display = Task { [weak view, pipeline] in
      guard let image = try? await pipeline.image(for: request), !Task.isCancelled, let view, view.imageKey == key
      else { return }
      view.showImage(image.cgImage)
    }
    sources[id] = source
  }

  func background(_ url: URL) -> CGImage? {
    let request = Self.request(url)
    if let cached = pipeline.cache[request]?.image.cgImage { return cached }
    guard !loading.contains(url), !failed.contains(url) else { return nil }
    loading.insert(url)
    Task { [weak self, pipeline] in
      let image = try? await pipeline.image(for: request)
      guard let self else { return }
      self.loading.remove(url)
      if image == nil { self.failed.insert(url) }
      self.backgroundLoaded?(url)
    }
    return nil
  }

  func didFail(_ url: URL) -> Bool {
    failed.contains(url)
  }

  func hide(_ id: UInt32) {
    sources[id]?.display?.cancel()
    sources[id]?.display = nil
  }

  private func start(_ id: UInt32) {
    guard var source = sources[id], !source.isStarted else { return }
    source.isStarted = true
    guard let url = source.url else {
      sources[id] = source
      finish(id, nil)
      return
    }
    source.load = Task { [weak self, pipeline] in
      let size: CGSize?
      do {
        let (data, _) = try await pipeline.data(for: Self.request(url))
        size = await Self.naturalSize(of: data)
      } catch {
        size = nil
      }
      guard !Task.isCancelled, let self, self.sources[id]?.url == url else { return }
      self.sources[id]?.natural = size
      self.finish(id, size)
    }
    sources[id] = source
  }

  private func finish(_ id: UInt32, _ size: CGSize?) {
    pending.append(contentsOf: [
      NSNumber(value: id), NSNumber(value: Double(size?.width ?? -1)), NSNumber(value: Double(size?.height ?? -1)),
    ])
    guard !isScheduled else { return }
    isScheduled = true
    DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(16)) { [weak self] in
      MainActor.assumeIsolated {
        guard let self else { return }
        self.isScheduled = false
        let results = self.pending
        self.pending = []
        if !results.isEmpty { self.deliver?(results) }
      }
    }
  }

  @concurrent
  private nonisolated static func naturalSize(of data: Data) async -> CGSize? {
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? Dictionary<CFString, Any>,
      let width = properties[kCGImagePropertyPixelWidth] as? CGFloat,
      let height = properties[kCGImagePropertyPixelHeight] as? CGFloat, width > 0, height > 0
    else { return nil }
    let orientation = properties[kCGImagePropertyOrientation] as? UInt32 ?? 1
    return orientation >= 5 ? CGSize(width: height, height: width) : CGSize(width: width, height: height)
  }
}
