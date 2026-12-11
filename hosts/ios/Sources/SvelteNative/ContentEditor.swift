import UIKit

private final class EditorPosition: UITextPosition {
  let offset: Int

  init(_ offset: Int) {
    self.offset = offset
  }
}

private final class EditorRange: UITextRange {
  let lower: Int
  let upper: Int

  init(_ lower: Int, _ upper: Int) {
    self.lower = min(lower, upper)
    self.upper = max(lower, upper)
  }

  override var start: UITextPosition { EditorPosition(lower) }
  override var end: UITextPosition { EditorPosition(upper) }
  override var isEmpty: Bool { lower == upper }
}

private final class EditorSelectionRect: UITextSelectionRect {
  private let frame: CGRect
  private let isStart: Bool
  private let isEnd: Bool

  init(_ frame: CGRect, isStart: Bool, isEnd: Bool) {
    self.frame = frame
    self.isStart = isStart
    self.isEnd = isEnd
  }

  override var rect: CGRect { frame }
  override var writingDirection: NSWritingDirection { .natural }
  override var containsStart: Bool { isStart }
  override var containsEnd: Bool { isEnd }
  override var isVertical: Bool { false }
}

private func offsetOf(_ position: UITextPosition?) -> Int {
  (position as? EditorPosition)?.offset ?? 0
}

private final class EditorUndoManager: UndoManager {
  weak var editor: ContentEditor?

  override var canUndo: Bool { editor?.history("undo") ?? false }
  override var canRedo: Bool { editor?.history("redo") ?? false }
  override func undo() { editor?.perform("editor.undo") }
  override func redo() { editor?.perform("editor.redo") }
  override func registerUndo(withTarget target: Any, selector: Selector, object anObject: Any?) {}
}

final class ContentEditor: UIView, UITextInput {
  var emit: (String, Dictionary<String, Any>) -> String = { _, _ in "" }
  private(set) var isEditing = false
  private var text: NSString = ""
  private var lower = 0
  private var upper = 0
  private var composition: NSRange?
  private var isApplying = false
  private var hidesKeyboard = false
  private let noKeyboard = UIView()
  private lazy var undoHistory: EditorUndoManager = {
    let manager = EditorUndoManager()
    manager.editor = self
    return manager
  }()

  weak var inputDelegate: UITextInputDelegate?
  lazy var tokenizer: UITextInputTokenizer = UITextInputStringTokenizer(textInput: self)
  var markedTextStyle: Dictionary<NSAttributedString.Key, Any>?
  var autocapitalizationType: UITextAutocapitalizationType = .sentences
  var autocorrectionType: UITextAutocorrectionType = .default
  var spellCheckingType: UITextSpellCheckingType = .default
  var keyboardType: UIKeyboardType = .default
  var returnKeyType: UIReturnKeyType = .default

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  override var canBecomeFirstResponder: Bool { isEditing }
  override var undoManager: UndoManager? { undoHistory }

  override func copy(_ sender: Any?) { _ = call("editor.copy") }

  override func cut(_ sender: Any?) { _ = call("editor.cut") }

  override func paste(_ sender: Any?) { _ = call("editor.paste", ["value": Clipboard.pasteValue()]) }

  override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let rest = unroutedPresses(presses, down: true, isComposing: markedTextRange != nil)
    if !rest.isEmpty { super.pressesBegan(rest, with: event) }
  }

  override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let rest = unroutedPresses(presses, down: false, isComposing: markedTextRange != nil)
    if !rest.isEmpty { super.pressesEnded(rest, with: event) }
  }

  override func pressesCancelled(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let rest = unroutedPresses(presses, down: false, isComposing: markedTextRange != nil)
    if !rest.isEmpty { super.pressesCancelled(rest, with: event) }
  }

  func history(_ kind: String) -> Bool {
    (call("editor.history") as? Dictionary<String, Any>)?[kind] as? Bool ?? false
  }

  func perform(_ op: String) {
    call(op)
  }
  override var inputView: UIView? { hidesKeyboard ? noKeyboard : nil }

  func begin(_ detail: Dictionary<String, Any>) {
    let trait = { (key: String) in (detail[key] as? String)?.lowercased() }
    keyboardType =
      switch trait("inputmode") {
      case "email": .emailAddress
      case "url": .URL
      case "tel": .phonePad
      case "numeric": .numberPad
      case "decimal": .decimalPad
      case "search": .webSearch
      default: .default
      }
    returnKeyType =
      switch trait("enterkeyhint") {
      case "done": .done
      case "next": .next
      case "send": .send
      case "search": .search
      case "go": .go
      default: .default
      }
    autocapitalizationType =
      switch trait("autocapitalize") {
      case "off", "none": .none
      case "words": .words
      case "characters": .allCharacters
      default: .sentences
      }
    autocorrectionType =
      switch trait("autocorrect") {
      case "off": .no
      case "on", "": .yes
      default: .default
      }
    spellCheckingType = trait("spellcheck") == "false" ? .no : .default
    hidesKeyboard = trait("inputmode") == "none"
    let wasEditing = isEditing
    isEditing = true
    apply(detail, notify: wasEditing)
    if isFirstResponder { reloadInputViews() } else { _ = becomeFirstResponder() }
  }

  func end() {
    guard isEditing else { return }
    isEditing = false
    composition = nil
    if isFirstResponder { _ = resignFirstResponder() }
  }

  func state(_ detail: Dictionary<String, Any>) {
    guard isEditing, !isApplying else { return }
    apply(detail, notify: true)
  }

  private func apply(_ detail: Dictionary<String, Any>, notify: Bool) {
    let next = (detail["text"] as? String ?? "") as NSString
    let length = next.length
    let start = min(max((detail["start"] as? NSNumber)?.intValue ?? 0, 0), length)
    let end = min(max((detail["end"] as? NSNumber)?.intValue ?? 0, 0), length)
    let marked = (detail["composition"] as? Array<NSNumber>).flatMap { pair -> NSRange? in
      guard pair.count == 2 else { return nil }
      return NSRange(location: pair[0].intValue, length: pair[1].intValue - pair[0].intValue)
    }
    let isTextChanged = next != text || marked != composition
    let isSelectionChanged = start != lower || end != upper
    if notify, isTextChanged { inputDelegate?.textWillChange(self) }
    if notify, isSelectionChanged { inputDelegate?.selectionWillChange(self) }
    text = next
    lower = start
    upper = end
    composition = marked
    if notify, isSelectionChanged { inputDelegate?.selectionDidChange(self) }
    if notify, isTextChanged { inputDelegate?.textDidChange(self) }
  }

  @discardableResult
  private func call(_ op: String, _ detail: Dictionary<String, Any> = [:]) -> Any? {
    guard isEditing else { return nil }
    isApplying = true
    let result = emit(op, detail)
    isApplying = false
    let value = try? JSONSerialization.jsonObject(with: Data(result.utf8), options: .fragmentsAllowed)
    if op.hasPrefix("editor."), let state = value as? Dictionary<String, Any>, state["text"] != nil {
      apply(state, notify: false)
    }
    return value
  }

  func drive(_ detail: Dictionary<String, Any>) {
    guard isEditing else { return }
    switch detail["key"] as? String {
    case "Backspace": deleteBackward(); return
    case "Undo": undoManager?.undo(); return
    case "Redo": undoManager?.redo(); return
    default: break
    }
    let marked = detail["marked"] as? Array<String> ?? []
    let value = detail["text"] as? String ?? ""
    for step in marked {
      setMarkedText(step, selectedRange: NSRange(location: (step as NSString).length, length: 0))
    }
    if !marked.isEmpty {
      insertText(value)
      return
    }
    for character in value { insertText(String(character)) }
  }

  var hasText: Bool { text.length > 0 }

  func insertText(_ value: String) {
    call("editor.insert", ["text": value])
  }

  func deleteBackward() {
    call("editor.key", ["key": "Backspace"])
  }

  func text(in range: UITextRange) -> String? {
    guard let range = range as? EditorRange else { return nil }
    let lower = min(range.lower, text.length)
    return text.substring(with: NSRange(location: lower, length: min(range.upper, text.length) - lower))
  }

  func replace(_ range: UITextRange, withText value: String) {
    guard let range = range as? EditorRange else { return }
    call("editor.replace", ["start": range.lower, "end": range.upper, "text": value])
  }

  var selectedTextRange: UITextRange? {
    get { EditorRange(lower, upper) }
    set {
      guard let range = newValue as? EditorRange, range.lower != lower || range.upper != upper else { return }
      call("editor.select", ["start": range.lower, "end": range.upper])
    }
  }

  var markedTextRange: UITextRange? {
    composition.map { EditorRange($0.location, $0.location + $0.length) }
  }

  func setMarkedText(_ markedText: String?, selectedRange: NSRange) {
    call(
      "editor.mark",
      ["text": markedText ?? "", "start": selectedRange.location, "end": selectedRange.location + selectedRange.length])
  }

  func unmarkText() {
    guard composition != nil else { return }
    call("editor.unmark")
  }

  var beginningOfDocument: UITextPosition { EditorPosition(0) }
  var endOfDocument: UITextPosition { EditorPosition(text.length) }

  func textRange(from fromPosition: UITextPosition, to toPosition: UITextPosition) -> UITextRange? {
    EditorRange(offsetOf(fromPosition), offsetOf(toPosition))
  }

  func position(from position: UITextPosition, offset delta: Int) -> UITextPosition? {
    let next = offsetOf(position) + delta
    guard next >= 0, next <= text.length else { return nil }
    return EditorPosition(next)
  }

  func position(from position: UITextPosition, in direction: UITextLayoutDirection, offset delta: Int)
    -> UITextPosition?
  {
    switch direction {
    case .left, .up: self.position(from: position, offset: -delta)
    default: self.position(from: position, offset: delta)
    }
  }

  func compare(_ position: UITextPosition, to other: UITextPosition) -> ComparisonResult {
    let first = offsetOf(position)
    let second = offsetOf(other)
    return first < second ? .orderedAscending : first > second ? .orderedDescending : .orderedSame
  }

  func offset(from: UITextPosition, to toPosition: UITextPosition) -> Int {
    offsetOf(toPosition) - offsetOf(from)
  }

  func position(within range: UITextRange, farthestIn direction: UITextLayoutDirection) -> UITextPosition? {
    switch direction {
    case .left, .up: range.start
    default: range.end
    }
  }

  func characterRange(byExtending position: UITextPosition, in direction: UITextLayoutDirection) -> UITextRange? {
    let at = offsetOf(position)
    switch direction {
    case .left, .up: return EditorRange(max(at - 1, 0), at)
    default: return EditorRange(at, min(at + 1, text.length))
    }
  }

  func baseWritingDirection(for position: UITextPosition, in direction: UITextStorageDirection)
    -> NSWritingDirection
  {
    .natural
  }

  func setBaseWritingDirection(_ writingDirection: NSWritingDirection, for range: UITextRange) {}

  private func rects(_ range: EditorRange) -> Array<CGRect> {
    let found = call("editor.rects", ["start": range.lower, "end": range.upper]) as? Array<Array<NSNumber>> ?? []
    return found.compactMap { values in
      guard values.count == 4 else { return nil }
      return CGRect(
        x: values[0].doubleValue, y: values[1].doubleValue, width: values[2].doubleValue,
        height: values[3].doubleValue)
    }
  }

  func firstRect(for range: UITextRange) -> CGRect {
    guard let range = range as? EditorRange else { return .null }
    return rects(range).first ?? caretRect(for: range.start)
  }

  func caretRect(for position: UITextPosition) -> CGRect {
    guard let values = call("editor.caret", ["offset": offsetOf(position)]) as? Array<NSNumber>, values.count == 4
    else { return .null }
    return CGRect(x: values[0].doubleValue - 1, y: values[1].doubleValue, width: 2, height: values[3].doubleValue)
  }

  func selectionRects(for range: UITextRange) -> Array<UITextSelectionRect> {
    guard let range = range as? EditorRange else { return [] }
    let found = rects(range)
    return found.enumerated().map { index, rect in
      EditorSelectionRect(rect, isStart: index == 0, isEnd: index == found.count - 1)
    }
  }

  func closestPosition(to point: CGPoint) -> UITextPosition? {
    let found = call("editor.closest", ["x": point.x, "y": point.y]) as? NSNumber
    return EditorPosition(min(max(found?.intValue ?? 0, 0), text.length))
  }

  func closestPosition(to point: CGPoint, within range: UITextRange) -> UITextPosition? {
    guard let range = range as? EditorRange else { return nil }
    let found = offsetOf(closestPosition(to: point))
    return EditorPosition(min(max(found, range.lower), range.upper))
  }

  func characterRange(at point: CGPoint) -> UITextRange? {
    let at = offsetOf(closestPosition(to: point))
    return EditorRange(at, min(at + 1, text.length))
  }
}
