import CoreFoundation
import Observation

@Observable
final class Node: Identifiable {
    enum Kind {
        case fragment, element, text
    }

    struct Feedback: Equatable {
        var label: [String: JSONValue] = [:]
        var state: [String: JSONValue] = [:]

        var isEmpty: Bool { label.isEmpty && state.isEmpty }
    }

    private final class Extras {
        var owned: Set<String> = []
        var feedback = Feedback()
        var native: [String: JSONValue]?
        var visible: [String: JSONValue]?
        var presented: Array<Node> = []
        var focusRequest = FocusRequest()
        var pickerRequest = 0
        var capturePointer: (() -> Void)?
        var frame: CGRect?
        var isFocused = false
        var isBadInput = false
        var reportedRequest: AnyHashable?
        var boxMargins: Array<Float> = []
        lazy var queryContainer = QueryContainer()
    }

    let id: Int
    let name: String
    var text: String {
        didSet {
            let isBlank = text.allSatisfy(\.isWhitespace)
            if isBlank != self.isBlank { self.isBlank = isBlank }
        }
    }
    private(set) var ownAttributes: [String: JSONValue] = [:] {
        didSet {
            invalidate()
            let removed = ownAttributes["removed"]?.isTrue == true
            if removed != isRemoved { isRemoved = removed }
            let slotted = ownAttributes["slot"] != nil
            if slotted != isSlotted { isSlotted = slotted }
            let checkbox = name == "input" && ownAttributes["type"]?.string == "checkbox"
            if checkbox != isCheckbox { isCheckbox = checkbox }
        }
    }
    private(set) var isRemoved = false
    private(set) var isSlotted = false
    private(set) var isCheckbox = false
    private(set) var isPositioned = false
    var children: Array<Node> = [] {
        didSet {
            var attached: ModifierSet = []
            for child in children where child.kind == .element {
                if let set = ModifierSet.byAttachment[child.name] { attached.formUnion(set) }
                if child.isPositioned { attached.insert(.layers) }
                let kind = Presenting.kind(of: child)
                if Presenting.anchored.contains(kind) {
                    if !hostsPresentations { hostsPresentations = true }
                    present(kind)
                }
            }
            enable(attached)
        }
    }
    @ObservationIgnored private var extras: Extras?
    @ObservationIgnored var layoutRevision = 0
    @ObservationIgnored var contentRevision = 0
    #if DEBUG
        @ObservationIgnored var measurements = 0
    #endif
    @ObservationIgnored private var parent = 0
    @ObservationIgnored private var previous = 0
    @ObservationIgnored private var next = 0
    @ObservationIgnored private var first = 0
    @ObservationIgnored private var last = 0
    private(set) var modifiers: ModifierSet = []
    let kind: Kind
    private(set) var isBlank: Bool
    var hostsPresentations: Bool
    var hostsInspector: Bool
    private(set) var presentationKinds: Array<String> = []
    var isMeasured = false {
        didSet { if isMeasured { enable(.measured) } }
    }

    var nativeAttributes: [String: JSONValue] {
        let own = ownAttributes
        let feedback = feedback
        guard let extras, !feedback.isEmpty else { return own }
        if let native = extras.native { return native }
        let native = own.merging(feedback.label) { _, override in override }
            .merging(feedback.state) { _, override in override }
        extras.native = native
        return native
    }
    var ownsButtonFeedback: Bool {
        ButtonFeedback(attributes["pressed"]) != nil || ButtonFeedback(attributes["hovered"]) != nil
    }
    private(set) var hasButtonFeedback = false
    var tracksPresses: Bool {
        name != "button" && ["tap", "pointer"].contains(where: listens(to:)) && hasButtonFeedback
    }
    var attributes: [String: JSONValue] {
        let owned = owned
        let native = nativeAttributes
        guard let extras, !owned.isEmpty else { return native }
        if let visible = extras.visible { return visible }
        var visible = native.filter { !owned.contains($0.key) }
        if case let .array(events) = native["listens"] {
            visible["listens"] = .array(events.filter { !owned.contains($0.string ?? "") })
        }
        extras.visible = visible
        return visible
    }
    var owned: Set<String> {
        get {
            access(keyPath: \.owned)
            return extras?.owned ?? []
        }
        set {
            guard newValue != extras?.owned ?? [] else { return }
            withMutation(keyPath: \.owned) { extended().owned = newValue }
            invalidate()
        }
    }
    var feedback: Feedback {
        get {
            access(keyPath: \.feedback)
            return extras?.feedback ?? Feedback()
        }
        set {
            guard newValue != extras?.feedback ?? Feedback() else { return }
            withMutation(keyPath: \.feedback) { extended().feedback = newValue }
            enable(ModifierSet(attributes: newValue.label))
            enable(ModifierSet(attributes: newValue.state))
            invalidate()
        }
    }
    var presented: Array<Node> {
        get {
            access(keyPath: \.presented)
            return extras?.presented ?? []
        }
        set {
            withMutation(keyPath: \.presented) { extended().presented = newValue }
            if !hostsInspector, newValue.contains(where: { $0.name == "sn-inspector" }) { hostsInspector = true }
            for node in newValue { present(Presenting.kind(of: node)) }
        }
    }
    var focusRequest: FocusRequest {
        get {
            access(keyPath: \.focusRequest)
            return extras?.focusRequest ?? FocusRequest()
        }
        set { withMutation(keyPath: \.focusRequest) { extended().focusRequest = newValue } }
    }
    var pickerRequest: Int {
        get {
            access(keyPath: \.pickerRequest)
            return extras?.pickerRequest ?? 0
        }
        set { withMutation(keyPath: \.pickerRequest) { extended().pickerRequest = newValue } }
    }
    @ObservationIgnored var capturePointer: (() -> Void)? {
        get { extras?.capturePointer }
        set { if newValue != nil || extras != nil { extended().capturePointer = newValue } }
    }
    var frame: CGRect? {
        get { extras?.frame }
        set { if newValue != nil || extras != nil { extended().frame = newValue } }
    }
    @ObservationIgnored var isFocused: Bool {
        get { extras?.isFocused ?? false }
        set { if newValue || extras != nil { extended().isFocused = newValue } }
    }
    @ObservationIgnored var isBadInput: Bool {
        get { extras?.isBadInput ?? false }
        set { if newValue || extras != nil { extended().isBadInput = newValue } }
    }
    @ObservationIgnored var boxMargins: Array<Float> {
        get { extras?.boxMargins ?? [] }
        set { if newValue.contains(where: { $0 != 0 }) || extras != nil { extended().boxMargins = newValue } }
    }
    @ObservationIgnored var queryContainer: QueryContainer { extended().queryContainer }
    @ObservationIgnored var reportedRequest: AnyHashable? {
        get { extras?.reportedRequest }
        set { if newValue != nil || extras != nil { extended().reportedRequest = newValue } }
    }
    var parentID: Int? {
        get { Self.link(parent) }
        set { parent = newValue ?? 0 }
    }
    var previousID: Int? {
        get { Self.link(previous) }
        set { previous = newValue ?? 0 }
    }
    var nextID: Int? {
        get { Self.link(next) }
        set { next = newValue ?? 0 }
    }
    var firstID: Int? {
        get { Self.link(first) }
        set { first = newValue ?? 0 }
    }
    var lastID: Int? {
        get { Self.link(last) }
        set { last = newValue ?? 0 }
    }

    init(id: Int, kind: Kind, name: String, text: String) {
        self.id = id
        self.kind = kind
        self.name = name
        self.text = text
        isBlank = text.allSatisfy(\.isWhitespace)
        hostsPresentations = kind == .fragment || Presenting.hosts.contains(name)
        hostsInspector = name == "sn-screen"
    }

    var location: String? { attributes["data-loc"]?.string }

    var tag: String { attributes["loweredfrom"]?.string ?? name }

    static let attachments: Set<String> = Presenting.names.union([
        "sn-actions", "sn-bar", "sn-context-menu", "sn-drag-image", "ios:scene-accessory",
        "sn-search",
        "sn-swipe-actions",
        "sn-toolbar",
        "sn-toolbar-spacer",
    ])
    private static let slots: [String: Set<String>] = [
        "ios:arrangement": ["primary", "secondary"],
        "sn-control-group": ["label"], "sn-label": ["sn-icon"],
        "details": ["summary"], "fieldset": ["legend"], "sn-menu": ["label"],
        "sn-empty": ["label"],
        "sn-section": ["header", "footer", "sn-section-actions"],
        "sn-tab-group": ["sn-section-actions"],
        "sn-tabs": ["ios:tab-accessory", "ios:sidebar-bottom-bar"],
    ]
    static let childOnly = Set(slots.values.joined()).union(["option", "optgroup", "sn-tab-group", "sn-table-column", "sn-table-row"])

    func setOwnAttributes(_ attributes: [String: JSONValue]) {
        guard ownAttributes != attributes else { return }
        ownAttributes = attributes
        position(attributes["boxstyle"])
        var set = ModifierSet(attributes: attributes)
        for attribute in attributes.keys { set.formUnion(ModifierSet.scoped(name, attribute)) }
        enable(set)
    }

    func setOwnAttribute(_ attribute: String, _ value: JSONValue?) {
        guard ownAttributes[attribute] != value else { return }
        ownAttributes[attribute] = value
        if attribute == "boxstyle" { position(value) }
        if let value { enable(ModifierSet(attribute: attribute, value: value).union(ModifierSet.scoped(name, attribute))) }
    }

    private func position(_ style: JSONValue?) {
        let positioned = Self.isAbsolute(style)
        if positioned != isPositioned { isPositioned = positioned }
    }

    private static func isAbsolute(_ style: JSONValue?) -> Bool {
        guard case let .array(values) = style else { return false }
        var index = 0
        while index + 1 < values.count, let tag = values[index].number, tag <= 2 {
            if tag == 2 { return values[index + 1].number == 2 }
            index += 2
        }
        return false
    }

    func positionChild() {
        enable(.layers)
    }

    var paintOrder: Double {
        let z = attributes["zindex"]?.number ?? 0
        return isPositioned && z >= 0 ? z + 0.5 : z
    }

    @discardableResult
    func refreshButtonFeedback() -> Bool {
        let hasFeedback = ownsButtonFeedback || children.contains(where: \.hasButtonFeedback)
        guard hasFeedback != hasButtonFeedback else { return false }
        hasButtonFeedback = hasFeedback
        return true
    }

    private func invalidate() {
        extras?.native = nil
        extras?.visible = nil
    }

    private static func link(_ id: Int) -> Int? {
        id == 0 ? nil : id
    }

    private func extended() -> Extras {
        if let extras { return extras }
        let extras = Extras()
        self.extras = extras
        return extras
    }

    func declare(_ names: Array<String>) {
        var declared: ModifierSet = []
        for attribute in names {
            declared.formUnion(ModifierSet.byAttribute[attribute] ?? [])
            declared.formUnion(ModifierSet.scoped(name, attribute))
        }
        enable(declared)
    }

    private func enable(_ set: ModifierSet) {
        if !modifiers.isSuperset(of: set) { modifiers.formUnion(set) }
    }

    func present(_ kind: String) {
        if !presentationKinds.contains(kind) { presentationKinds.append(kind) }
    }

    static let labeledControls: Set<String> = ["input", "select", "textarea", "output"]

    private var labelsControl: Bool {
        name == "label" && children.contains { Self.labeledControls.contains($0.name) }
    }

    func attachment(_ name: String) -> Node? {
        children.first { $0.kind == .element && $0.name == name && !$0.labelsControl }
    }

    func slotted(_ name: String) -> Node? {
        children.first { $0.kind == .element && $0.isSlotted && $0.ownAttributes["slot"]?.string == name }
    }

    var renderedChildren: Array<Node> {
        renderedChildren { $0.isRemoved }
    }

    func renderedChildren(isRemoved: (Node) -> Bool) -> Array<Node> {
        children.filter { child in
            switch child.kind {
            case .element: renders(child, isRemoved: isRemoved)
            case .text: !child.isBlank
            case .fragment: false
            }
        }
    }

    func renders(_ child: Node, isRemoved: (Node) -> Bool = \.isRemoved) -> Bool {
        !Self.attachments.contains(child.name) && (!(Self.slots[name]?.contains(child.name) ?? false) || child.labelsControl)
            && !child.isSlotted && !isRemoved(child) && !(child.isPositioned && layers(child))
    }

    func layers(_ child: Node) -> Bool {
        kind != .fragment && (child.attributes["positionanchor"] != nil || !BoxElement.isBox(self))
    }
}
