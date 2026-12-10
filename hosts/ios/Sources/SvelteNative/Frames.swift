import UIKit
import WebKit

private let handlerName = "sveltenative"
private let framedSchemes: Set<String> = ["http", "https", "about", "data", "blob", "javascript"]

final class Frames: Module {
  func definition() -> ModuleDefinition {
    Name("#frames")

    View("#iframe", FrameView.init) {
      Events("message", "open", "navigate")
      Prop("page") { (view: FrameView, page: Array<String>) in view.load(page) }
      Function("run") { (view: FrameView, script: String) in view.run(script) }
      OnDestroy { (view: FrameView) in view.close() }
    }
  }
}

private final class Relay: NSObject, WKScriptMessageHandler {
  weak var frame: FrameView?

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let text = message.body as? String else { return }
    frame?.context.emit("message", ["data": text])
  }
}

final class FrameView: WKWebView, WKNavigationDelegate, WKUIDelegate {
  let context: ViewContext
  private var page: (url: URL, html: String)?
  private var isLoadingPage = false

  init(context: ViewContext) {
    self.context = context
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .default()
    configuration.allowsInlineMediaPlayback = true
    configuration.mediaTypesRequiringUserActionForPlayback = .audio
    let relay = Relay()
    configuration.userContentController.add(relay, name: handlerName)
    super.init(frame: .zero, configuration: configuration)
    relay.frame = self
    isOpaque = false
    backgroundColor = .clear
    scrollView.backgroundColor = .clear
    scrollView.isScrollEnabled = false
    scrollView.bounces = false
    scrollView.contentInsetAdjustmentBehavior = .never
    navigationDelegate = self
    uiDelegate = self
    #if DEBUG
      isInspectable = true
    #endif
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  func load(_ next: Array<String>) {
    guard next.count == 2, let url = URL(string: next[0]) else { return }
    page = (url, next[1])
    reloadPage()
  }

  private func reloadPage() {
    guard let page else { return }
    isLoadingPage = true
    loadHTMLString(page.html, baseURL: page.url)
  }

  func run(_ script: String) {
    evaluateJavaScript(script, completionHandler: nil)
  }

  func close() {
    stopLoading()
    configuration.userContentController.removeScriptMessageHandler(forName: handlerName)
    navigationDelegate = nil
    uiDelegate = nil
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
  ) {
    let url = action.request.url
    if action.targetFrame?.isMainFrame == true {
      if isLoadingPage {
        isLoadingPage = false
        decisionHandler(.allow)
        return
      }
      context.emit("navigate", ["url": url?.absoluteString ?? ""])
      decisionHandler(.cancel)
      return
    }
    if let url, let scheme = url.scheme?.lowercased(), !framedSchemes.contains(scheme) {
      context.emit("open", ["url": url.absoluteString])
      decisionHandler(.cancel)
      return
    }
    decisionHandler(.allow)
  }

  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
    windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = action.request.url?.absoluteString, !url.isEmpty { context.emit("open", ["url": url]) }
    return nil
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    reloadPage()
  }
}
