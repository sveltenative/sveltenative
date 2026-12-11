import UIKit

final class ShareHost: SnShareSpec {
  @MainActor func share(title: String, text: String, url: String, files: [BlobRef]) async throws -> Bool {
    guard let view = nativeView, let presenter = view.presenter() else { return false }
    var items: [Any] = []
    if !files.isEmpty {
      let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
      try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
      for file in files {
        let target = directory.appendingPathComponent(file.name ?? "file")
        try file.data.write(to: target)
        items.append(target)
      }
    }
    if !text.isEmpty { items.append(text) }
    if let link = URL(string: url), !url.isEmpty { items.append(link) }
    if items.isEmpty { items.append(title) }
    let controller = UIActivityViewController(activityItems: items, applicationActivities: nil)
    controller.popoverPresentationController?.sourceView = view
    controller.popoverPresentationController?.sourceRect = CGRect(
      x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
    return await withCheckedContinuation { continuation in
      controller.completionWithItemsHandler = { [weak controller] _, completed, _, _ in
        controller?.completionWithItemsHandler = nil
        continuation.resume(returning: completed)
      }
      presenter.present(controller, animated: !UIAccessibility.isReduceMotionEnabled)
    }
  }
}
