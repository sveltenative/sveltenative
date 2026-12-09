import OSLog
import UIKit

private let log = Logger(subsystem: "dev.sveltenative", category: "app")

open class SvelteNativeAppDelegate: UIResponder, UIApplicationDelegate {
  open func application(
    _ application: UIApplication,
    configurationForConnecting session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
    configuration.delegateClass = SvelteNativeSceneDelegate.self
    return configuration
  }
}

public final class SvelteNativeSceneDelegate: UIResponder, UIWindowSceneDelegate {
  public var window: UIWindow?

  public func scene(
    _ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions
  ) {
    guard let scene = scene as? UIWindowScene else { return }
    let window = UIWindow(windowScene: scene)
    window.rootViewController = SvelteNativeViewController()
    window.makeKeyAndVisible()
    self.window = window
  }
}

public final class SvelteNativeViewController: UIViewController {
  private let files: URL
  private let origin: URL
  private var script: Data?

  public init(bundle: Bundle = .main) {
    files = bundle.bundleURL.appending(path: "app")
    origin =
      (bundle.object(forInfoDictionaryKey: "SNOrigin") as? String).flatMap(URL.init(string:))
      ?? URL(string: "https://localhost")!
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override public func loadView() {
    let base = URL(string: "/", relativeTo: origin)!.absoluteURL
    let view = SvelteNativeView(
      origin: origin.absoluteString, baseURL: base, url: base, files: files)
    view.onReload = { [weak view, weak self] in
      guard let view, let self else { return }
      view.reset()
      run(view)
    }
    self.view = view
    run(view)
  }

  private func run(_ view: SvelteNativeView) {
    let file = files.appending(path: "main.hbc")
    do {
      let script = try self.script ?? Data(contentsOf: file, options: .alwaysMapped)
      self.script = script
      view.load(script, sourceURL: "main.js")
    } catch {
      log.error(
        "\(file.path, privacy: .public) could not be read: \(error.localizedDescription, privacy: .public)"
      )
    }
  }
}
