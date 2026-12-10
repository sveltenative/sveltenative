import SwiftUI
import Translation
import UIKit
import UniformTypeIdentifiers

private let handleReach: CGFloat = 22

private func color(_ css: Any?, fallback: UIColor) -> UIColor {
  guard let css = css as? String else { return fallback }
  let parts = css.split(whereSeparator: { !"0123456789.".contains($0) }).compactMap { Double($0) }
  guard parts.count >= 3 else { return fallback }
  let alpha = parts.count > 3 ? parts[3] : 1
  return UIColor(
    red: parts[0] / 255, green: parts[1] / 255, blue: parts[2] / 255, alpha: min(alpha, 0.4))
}

private final class SelectionHandle: UIView {
  let isStart: Bool
  private let bar = UIView()
  private let knob = UIView()

  init(isStart: Bool) {
    self.isStart = isStart
    super.init(frame: .zero)
    isHidden = true
    bar.isUserInteractionEnabled = false
    knob.isUserInteractionEnabled = false
    knob.layer.cornerRadius = 5
    addSubview(bar)
    addSubview(knob)
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  func place(x: CGFloat, y: CGFloat, height: CGFloat) {
    frame = CGRect(x: x - handleReach, y: y - handleReach, width: handleReach * 2, height: height + handleReach * 2)
    bar.frame = CGRect(x: handleReach - 1, y: handleReach, width: 2, height: height)
    knob.frame = CGRect(x: handleReach - 5, y: isStart ? handleReach - 10 : handleReach + height, width: 10, height: 10)
    bar.backgroundColor = tintColor
    knob.backgroundColor = tintColor
    isHidden = false
  }
}

private struct TranslationSheet: View {
  let text: String
  let done: () -> Void
  @State private var isShown = true

  var body: some View {
    Color.clear
      .translationPresentation(isPresented: $isShown, text: text)
      .onChange(of: isShown) { _, shown in if !shown { done() } }
  }
}

final class TextSelectionOverlay: UIView, @preconcurrency UIEditMenuInteractionDelegate {
  var emit: (String, Dictionary<String, Any>) -> String = { _, _ in "" }
  var presenter: () -> UIViewController? = { nil }
  private var highlights: Array<UIView> = []
  private let start = SelectionHandle(isStart: true)
  private let end = SelectionHandle(isStart: false)
  private lazy var menu = UIEditMenuInteraction(delegate: self)
  private var items: Array<String> = []
  private var text = ""
  private var area = CGRect.null
  private var isMenuShown = false

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .clear
    addInteraction(menu)
    for handle in [start, end] {
      addSubview(handle)
      handle.addGestureRecognizer(UIPanGestureRecognizer(target: self, action: #selector(dragged(_:))))
    }
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
    handle(at: point) != nil
  }

  func handle(at point: CGPoint) -> UIView? {
    [end, start].first { !$0.isHidden && $0.frame.contains(point) }
  }

  func update(_ json: String) {
    let state = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? Dictionary<String, Any> ?? [:]
    let rects = state["rects"] as? Array<Array<Any>> ?? []
    for view in highlights { view.removeFromSuperview() }
    highlights.removeAll()
    area = .null
    for rect in rects {
      let numbers = rect.prefix(4).map { ($0 as? NSNumber)?.doubleValue ?? 0 }
      guard numbers.count == 4 else { continue }
      let frame = CGRect(x: numbers[0], y: numbers[1], width: numbers[2], height: numbers[3])
      let view = UIView(frame: frame)
      view.isUserInteractionEnabled = false
      view.backgroundColor = color(rect.count > 4 ? rect[4] : nil, fallback: tintColor.withAlphaComponent(0.2))
      insertSubview(view, at: 0)
      highlights.append(view)
      area = area.union(frame)
    }
    let handles = state["handles"] as? Array<Array<NSNumber>> ?? []
    for (view, values) in zip([start, end], handles + Array(repeating: [], count: 2)) {
      guard values.count == 3 else {
        view.isHidden = true
        continue
      }
      view.place(x: CGFloat(values[0].doubleValue), y: CGFloat(values[1].doubleValue), height: CGFloat(values[2].doubleValue))
    }
    if handles.isEmpty {
      start.isHidden = true
      end.isHidden = true
    }
    text = state["text"] as? String ?? ""
    let next = state["menu"] as? Array<String> ?? []
    if next.isEmpty {
      if isMenuShown { menu.dismissMenu() }
      isMenuShown = false
    } else if !isMenuShown || next != items {
      menu.presentEditMenu(with: UIEditMenuConfiguration(identifier: nil, sourcePoint: CGPoint(x: area.midX, y: area.minY)))
      isMenuShown = true
    } else {
      menu.updateVisibleMenuPosition(animated: false)
    }
    items = next
  }

  @objc private func dragged(_ pan: UIPanGestureRecognizer) {
    guard let handle = pan.view as? SelectionHandle else { return }
    let point = pan.location(in: self)
    let phase: String
    switch pan.state {
    case .began: phase = "begin"
    case .changed: phase = "move"
    default: phase = "end"
    }
    _ = emit("text.handle", ["handle": handle.isStart ? "start" : "end", "x": point.x, "y": point.y, "phase": phase])
  }

  func editMenuInteraction(_ interaction: UIEditMenuInteraction, targetRectFor configuration: UIEditMenuConfiguration)
    -> CGRect
  {
    area.isNull ? .zero : area
  }

  func editMenuInteraction(
    _ interaction: UIEditMenuInteraction, menuFor configuration: UIEditMenuConfiguration,
    suggestedActions: Array<UIMenuElement>
  ) -> UIMenu? {
    let titles = [
      "copy": "Copy", "lookUp": "Look Up", "translate": "Translate", "share": "Share", "selectAll": "Select All",
    ]
    let kit = Bundle(for: UIView.self)
    let actions = items.compactMap { item -> UIAction? in
      guard let title = titles[item] else { return nil }
      return UIAction(title: kit.localizedString(forKey: title, value: title, table: nil)) { [weak self] _ in
        self?.perform(item)
      }
    }
    return UIMenu(children: actions)
  }

  func editMenuInteraction(
    _ interaction: UIEditMenuInteraction, willDismissMenuFor configuration: UIEditMenuConfiguration,
    animator: any UIEditMenuInteractionAnimating
  ) {
    guard isMenuShown else { return }
    isMenuShown = false
    _ = emit("text.dismiss", [:])
  }

  private func perform(_ item: String) {
    switch item {
    case "lookUp": present(UIReferenceLibraryViewController(term: text))
    case "share":
      let controller = UIActivityViewController(activityItems: [text], applicationActivities: nil)
      controller.popoverPresentationController?.sourceView = self
      controller.popoverPresentationController?.sourceRect = area.isNull ? .zero : area
      present(controller)
    case "translate":
      var controller: UIViewController?
      let sheet = TranslationSheet(text: text) { controller?.dismiss(animated: false) }
      let hosting = UIHostingController(rootView: sheet)
      hosting.view.backgroundColor = .clear
      hosting.modalPresentationStyle = .overFullScreen
      controller = hosting
      present(hosting)
    default: _ = emit("text.action", ["action": item])
    }
  }

  private func present(_ controller: UIViewController) {
    presenter()?.present(controller, animated: !UIAccessibility.isReduceMotionEnabled)
  }

  static func write(text: String, html: String) {
    var item: Dictionary<String, Any> = [:]
    if !text.isEmpty { item[UTType.plainText.identifier] = text }
    if !html.isEmpty { item[UTType.html.identifier] = html }
    UIPasteboard.general.setItems([item])
  }
}
