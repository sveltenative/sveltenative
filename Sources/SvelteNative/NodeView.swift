import SwiftUI

struct NodeView: View {
    let node: Node
    var isBoxItem = false
    var isLean = false
    var flow: Axis?
    var stretches = false

    static let multiple: Set<String> = [
        "dialog", "sn-inspector", "sn-swipe-actions", "sn-tab", "sn-toolbar", "sn-section",
    ]

    var body: AnyView {
        AnyView(NodeShape.view(of: node, isBoxItem: isBoxItem, isLean: isLean, flow: flow, stretches: stretches))
    }
}

struct NodeList: View {
    let nodes: Array<Node>

    var body: some View {
        ForEach(nodes) { NodeView(node: $0) }
    }
}

enum InputElement {
    static func view(of node: Node, labelNodes: Array<Node> = []) -> any View {
        switch node.attributes["type"]?.string {
        case "checkbox": CheckboxElement(node: node, labelNodes: labelNodes)
        case "radio": RadioElement(node: node, labelNodes: labelNodes)
        case "range": RangeControl(node: node)
        case "number": NumberInputControl(node: node)
        case "color": ColorControl(node: node)
        case "file": FileInputControl(node: node)
        case "date", "time", "datetime-local", "month", "week": DateInputControl(node: node)
        default: TextInputControl(node: node)
        }
    }
}

struct Children: View {
    let node: Node
    @Environment(\.queryContainers) private var containers

    var body: some View {
        if BoxElement.isBox(node) {
            let isBlock = BoxStyle.isBlock(BoxStyle.of(node))
            ForEach(InlineRun.pieces(of: node, isRemoved: containers.isRemoved)) { piece in
                switch piece {
                case let .inline(nodes): InlineRun(nodes: nodes).layoutValue(key: BoxRunKey.self, value: nodes)
                case let .block(child):
                    if isBlock, LoweredStack.isFitRoot(child) {
                        FitSlot { NodeView(node: child, isBoxItem: true) }.environment(\.collapsesBoxMargins, isBlock)
                            .layoutValue(key: BoxItemKey.self, value: child).layoutValue(key: BoxFitKey.self, value: true)
                            .zIndex(child.paintOrder)
                    } else {
                        NodeView(node: child, isBoxItem: true).environment(\.collapsesBoxMargins, isBlock)
                            .layoutValue(key: BoxItemKey.self, value: child).zIndex(child.paintOrder)
                    }
                }
            }
        } else {
            let flow = FlexItem.axis(of: node)
            ForEach(node.renderedChildren(isRemoved: containers.isRemoved)) { NodeView(node: $0, flow: flow) }
        }
    }
}

enum NodeShape {
    static func isBuiltIn(_ name: String) -> Bool {
        Node.attachments.contains(name) || Node.childOnly.contains(name)
            || !(element(of: Node(id: 0, kind: .element, name: name, text: ""), isBoxItem: false) is CustomElement)
    }

    static func view(
        of node: Node, isBoxItem: Bool = false, isLean: Bool = false, flow: Axis? = nil, stretches: Bool = false
    ) -> any View {
        switch node.kind {
        case .text:
            Text(Whitespace.normal.collapsed(node.text))
        case .fragment:
            VStack(spacing: 0) { Children(node: node) }.background { Presentations(node: node) }
                .gated(node.hostsInspector) { $0.modifier(InspectorColumn(node: node)) }
        case .element:
            view(
                of: node, rendering: element(of: node, isBoxItem: isBoxItem), isBoxItem: isBoxItem, isLean: isLean, flow: flow,
                stretches: stretches)
        }
    }

    static func view(
        of node: Node, rendering element: any View, isBoxItem: Bool = false, isLean: Bool = false, flow: Axis? = nil,
        stretches: Bool = false
    ) -> any View {
        traits(of: node, modified(element, node, isBoxItem, flow, stretches, isLean: isLean))
    }

    private static func modified(
        _ element: any View, _ node: Node, _ isBoxItem: Bool, _ flow: Axis?, _ stretches: Bool, isLean: Bool = false
    ) -> any View {
        var modifiers = node.modifiers.subtracting(.traits)
        if isBoxItem { modifiers.remove(.margins) }
        if node.name == "sn-list" { modifiers.remove(.identified) }
        let shapedElement =
            ButtonElement.shapesLabel(node)
            ? boxed(ButtonElement(node: node, labelFlow: flow), node, isBoxItem)
            : shaped(element, node, modifiers, isBoxItem, flow, stretches, isLean: isLean)
        return hosted(behaved(shapedElement, node, modifiers), node, modifiers)
    }

    private static func boxed(_ element: any View, _ node: Node, _ isBoxItem: Bool) -> any View {
        isBoxItem ? element.applying(BoxItem(node: node)) : element
    }

    static func shaped(
        _ element: any View, _ node: Node, _ modifiers: ModifierSet, _ isBoxItem: Bool, _ flow: Axis?,
        _ stretches: Bool = false, isLean: Bool = false
    ) -> any View {
        let attributes = node.attributes
        var view = element
        if modifiers.contains(.safeArea) { view = view.applying(SafeAreaInsets(node: node)) }
        view = sized(view, node, modifiers, isBoxItem, flow, stretches, isLean: isLean)
        if modifiers.contains(.decorations) {
            view = view.applying(BorderBand(attributes: attributes, isInset: !BoxElement.isBox(node)))
        }
        if modifiers.contains(.layers) { view = view.applying(Layers(node: node)) }
        if modifiers.contains(.typography) || Markup.heading(node.name) != nil { view = view.applying(Typography(node: node)) }
        if modifiers.contains(.appearance) { view = view.applying(Appearance(attributes: attributes)) }
        if modifiers.contains(.decorations) { view = view.applying(Decorations(node: node)) }
        if modifiers.contains(.glass) { view = view.applying(GlassSurface(attributes: attributes)) }
        if modifiers.contains(.transforms) { view = view.applying(Transforms(attributes: attributes)) }
        if modifiers.contains(.scrollEffects) { view = view.applying(ScrollEffects(attributes: attributes)) }
        if modifiers.contains(.sequenced) { view = view.applying(Sequences(attributes: attributes)) }
        if modifiers.contains(.appearance) { view = view.applying(Compositing(attributes: attributes)) }
        return view
    }

    private static func sized(
        _ element: any View, _ node: Node, _ modifiers: ModifierSet, _ isBoxItem: Bool, _ flow: Axis?,
        _ stretches: Bool = false, isLean: Bool = false
    ) -> any View {
        if isLean {
            if isBoxItem { return element.applying(MinContentWords(node: node)) }
            return node.name == "sn-icon" ? element : element.applying(TextBox(node: node))
        }
        let attributes = node.attributes
        if isBoxItem {
            var view = element.applying(MinContentWords(node: node))
            if !BoxElement.isBox(node) { view = view.applying(Framing(attributes: Framing.unsized(attributes), isBounded: false)) }
            return containerFramed(view.applying(BoxItem(node: node)), attributes)
        }
        if BoxElement.isBox(node) { return containerFramed(element, attributes) }
        var view = element
        if modifiers.contains(.framing) || stretches {
            let sized = FlexItem.resolved(attributes, along: flow, stretching: stretches)
            let isBounded = modifiers.contains(.bounded) || ModifierSet(attributes: sized).contains(.bounded)
            view = view.applying(Framing(attributes: sized, isBounded: isBounded)).applying(Sizing(attributes: sized))
        }
        guard let declared = DeclaredFrame(node: node) else { return view }
        return declared { AnyView(view) }
    }

    private static func containerFramed(_ view: any View, _ attributes: [String: JSONValue]) -> any View {
        Geometry.containerFrame(attributes["containerrelativeframe"]).map { view.applying(ContainerFraming(frame: $0)) } ?? view
    }

    private static func behaved(_ shaped: any View, _ node: Node, _ modifiers: ModifierSet) -> any View {
        let attributes = node.attributes
        var view = shaped
        if modifiers.contains(.accessible) { view = Accessible.applied(to: view, node, modifiers) }
        if node.name == "svg" { view = view.applying(VectorAccessibility(node: node)) }
        if modifiers.contains(.accessibilityFocused) { view = view.applying(AccessibilityFocus(node: node)) }
        if modifiers.contains(.intersected) { view = view.applying(Intersection(node: node)) }
        if modifiers.contains(.gestures) { view = view.applying(GestureHandlers(node: node)) }
        if modifiers.contains(.pointer) { view = view.applying(PointerEvents(node: node)) }
        if modifiers.contains(.keyboard) { view = view.applying(KeyboardHandlers(node: node)) }
        if modifiers.contains(.dragDrop) { view = view.applying(DragAndDrop(node: node)) }
        if modifiers.contains(.shared) {
            view = view.applying(SharedNamespace(node: node)).applying(MatchedGeometry(node: node)).applying(TransitionSource(node: node))
        }
        if modifiers.contains(.measured) { view = view.applying(Measured(node: node)) }
        if modifiers.contains(.resizing) { view = view.applying(Resizing(node: node)) }
        if modifiers.contains(.localized) { view = view.applying(Localized(attributes: attributes)) }
        if modifiers.contains(.preferences) { view = view.applying(Preferences(attributes: attributes)) }
        if modifiers.contains(.availability) { view = view.applying(Availability(node: node)) }
        return view
    }

    private static func hosted(_ behaved: any View, _ node: Node, _ modifiers: ModifierSet) -> any View {
        var view = behaved
        if node.hostsPresentations { view = view.background { Presentations(node: node) } }
        if node.hostsInspector { view = view.applying(InspectorColumn(node: node)) }
        if modifiers.contains(.animated) { view = view.applying(AnimatedChildren(node: node)) }
        if modifiers.contains(.attachments) { view = Attachments.applied(to: view, node, modifiers) }
        if Presenting.hosts.contains(node.name) || node.name == "sn-list" {
            view = view.applying(EditModeScope(isShared: node.name == "sn-list"))
        }
        if Presenting.hoisted.contains(node.name) {
            view = view.applying(PresentedContent())
        }
        if node.ownsButtonFeedback, node.name != "button" { view = view.applying(StateFeedback(node: node)) }
        if node.tracksPresses { view = view.applying(PressTracking(isDraggable: node.listens(to: "pointer"))) }
        if modifiers.contains(.margins) {
            view = view.applying(Margins(attributes: node.attributes, isCentered: modifiers.contains(.centered)))
        }
        return view
    }

    private static func traits(of node: Node, _ content: any View) -> any View {
        var view = content
        if node.modifiers.contains(.framing) {
            view = view.applying(LayoutPriority(priority: node.attributes["layoutpriority"]?.number ?? 0))
        }
        if node.modifiers.contains(.rowTraits) { view = rowTraits(view, node) }
        return view
    }

    private static func rowTraits(_ content: any View, _ node: Node) -> any View {
        let attributes = node.attributes
        let modifiers = node.modifiers
        var view = content
        if modifiers.contains(.transitioned) { view = view.transition(MotionTransition.transition(for: attributes) ?? .opacity) }
        if modifiers.contains(.zIndexed) { view = view.zIndex(attributes["zindex"]?.number ?? 0) }
        for edge in [HorizontalEdge.leading, .trailing] {
            if let actions = SwipeActions.actions(of: node, edge: edge) { view = view.applying(SwipeActions(actions: actions, edge: edge)) }
        }
        if let tag = attributes["tag"] { view = view.tag(tag).applying(VisibleRowTracking(id: node.id)) }
        if modifiers.contains(.rowInsets) { view = view.listRowInsets(Geometry.insets(attributes["rowinsets"])) }
        if modifiers.contains(.rowSeparated) {
            view = view.listRowSeparator(Bars.visibility(attributes["rowseparator"]) ?? .automatic)
                .listRowSeparatorTint(Palette.color(attributes["rowseparatortint"]?.string))
        }
        if modifiers.contains(.rowBackground) {
            view = view.listRowBackground(Palette.style(attributes["rowbackground"]).map { Rectangle().fill($0) })
        }
        if modifiers.contains(.editLocked) {
            view = view.deleteDisabled(attributes["deletedisabled"]?.isTrue ?? false)
                .moveDisabled(attributes["movedisabled"]?.isTrue ?? false)
                .selectionDisabled(attributes["selectiondisabled"]?.isTrue ?? false)
        }
        return view
    }

    static func isGrowingGap(_ node: Node) -> Bool {
        node.name == "div" && node.children.isEmpty
            && BoxScroll.segments(of: BoxStyle.declared(node)).contains { $0.first == BoxTag.flexGrow && ($0.last ?? 0) > 0 }
    }

    private static func element(of node: Node, isBoxItem: Bool) -> any View {
        if NodeView.multiple.contains(node.name) { return MultipleElement(node: node) }
        let attributes = node.attributes
        if !isBoxItem, isGrowingGap(node) { return Spacer(minLength: 0).layoutPriority(-1) }
        if BoxElement.isBox(node) { return BoxElement(node: node, isNested: isBoxItem) }
        let alignment = attributes["alignment"]?.string
        let spacing = attributes["spacing"]?.number.map { CGFloat($0) }
        if LoweredStack.isLowered(node) { return LoweredStack.view(of: node, isBoxItem: isBoxItem) }
        switch node.name {
        case "sn-stack": return NavStack(node: node)
        case "sn-link": return NavLink(node: node)
        case "sn-screen": return Screen(node: node)
        case "sn-tabs": return Tabs(node: node)
        case "sn-split": return SplitView(node: node)
        case LoweredStack.column: return VStack(alignment: Styles.horizontalAlignment(alignment), spacing: spacing) { Children(node: node) }
        case LoweredStack.row: return HStack(alignment: Styles.verticalAlignment(alignment), spacing: spacing) { Children(node: node) }
        case "fieldset", "sn-control-group":
            return Container(node: node)
        case LoweredShape.name: return Color.clear
        case "ios:arrangement": return ArrangementElement(node: node)
        case "sn-list": return ListElement(node: node)
        case "ios:glass-effect": return GlassContainer(node: node)
        case "form":
            return Form { Children(node: node) }.modifier(ScrollContentBackground(value: attributes["scrollcontentbackground"]))
        case "sn-edit-button": return EditButtonElement()
        case "img": return ImageElement(node: node)
        case "p", "h1", "h2", "h3", "h4", "h5", "h6": return TextView(node: node)
        case "a": return LinkElement(node: node)
        case "sn-label": return LabelElement(node: node)
        case "sn-share": return ShareElement(node: node)
        case "sn-icon": return Symbol(node: node)
        case "button": return ButtonElement(node: node)
        case "input": return InputElement.view(of: node)
        case "textarea": return TextInputControl(node: node)
        case "select": return SelectControl(node: node)
        case "details": return DetailsControl(node: node)
        case "label": return FormLabel.view(of: node)
        case "output": return PlainLabel(node: node)
        case "time": return DateText(node: node)
        case "iframe": return WebPageElement(node: node)
        case "sn-date-picker":
            if node.attributes["multiple"]?.isTrue == true { return MultiDatePickerControl(node: node) }
            return DayPickerControl(node: node)
        case "meter": return GaugeElement(node: node)
        case "sn-timeline": return TimelineElement(node: node)
        case "sn-empty": return UnavailableElement(node: node)
        case "sn-menu": return MenuElement(node: node)
        case "progress": return ProgressControl(node: node)
        case "svg": return VectorGraphic(node: node)
        case "ul", "ol": return MarkupList(node: node)
        case "table": return MarkupTable(node: node)
        case "sn-table": return TableElement(node: node)
        case "ios:tip": return TipElement(node: node)
        case "hr": return Divider()
        case "br": return EmptyView()
        case let name where Markup.inline.contains(name) || Markup.blocks.contains(name): return MarkupFlow(node: node)
        default: return CustomElement(node: node)
        }
    }
}

extension View {
    func applying(_ modifier: some ViewModifier) -> any View {
        self.modifier(modifier)
    }
}

private struct LayoutPriority: ViewModifier {
    let priority: Double

    func body(content: Content) -> some View {
        content.layoutPriority(priority)
    }
}

private struct MultipleElement: View {
    let node: Node
    @Environment(SvelteRuntime.self) private var runtime

    var body: AnyView {
        guard node.name == "sn-section" else { return AnyView(Group { Children(node: node) }) }
        return AnyView(sectioned)
    }

    private var sectioned: any View {
        if node.attributes["expanded"] != nil || node.listens(to: "expandedchange") {
            return decorated(
                Section(
                    isExpanded: Binding {
                        node.attributes["expanded"]?.isTrue ?? true
                    } set: { value in
                        runtime.edit(node, "expanded", to: .bool(value), event: "expandedchange")
                    }
                ) {
                    Rows(node: node)
                } header: {
                    header
                })
        }
        return decorated(
            Section {
                Rows(node: node)
            } header: {
                header
            } footer: {
                if let footer = node.attachment("footer") {
                    Children(node: footer).environment(\.hasContainerFont, true)
                } else if let footer = node.attributes["footer"]?.string {
                    Text(footer)
                }
            })
    }

    private func decorated(_ section: some View) -> any View {
        var view: any View = section.sectionActions {
            ForEach(node.attachment("sn-section-actions")?.renderedChildren ?? []) { ActionButton(node: $0) }
        }
        #if os(iOS) || os(visionOS)
            if #available(iOS 26, visionOS 26, *) {
                view = view.sectionIndexLabel(node.attributes["indexlabel"]?.string.map { Text($0) })
            }
        #endif
        return view
    }

    @ViewBuilder private var header: some View {
        if let header = node.attachment("header") {
            Children(node: header).environment(\.hasContainerFont, true)
        } else if let header = node.attributes["header"]?.string {
            Text(header)
        }
    }
}

private struct NavStack: View {
    let node: Node
    @Environment(SvelteRuntime.self) private var runtime

    var body: some View {
        NavigationStack(
            path: Binding {
                node.renderedChildren.dropFirst().map(\.id)
            } set: { path in
                follow(path)
            }
        ) {
            Group {
                if let root = node.renderedChildren.first { page(root) }
            }
            .navigationDestination(for: Int.self) { id in
                if let screen = runtime.store.node(id) { page(screen) }
            }
        }
        .environment(\.stackBackground, node.attributes["containerbackground"])
        .environment(\.isInNavigationStack, true)
    }

    private func follow(_ path: Array<Int>) {
        let pushed = node.renderedChildren.dropFirst().map(\.id)
        if let link = StackPath.tappedLink(in: path, pushed: pushed).flatMap(runtime.store.node) {
            runtime.dispatch(link.id, "click", waits: true)
            if let value = link.attributes["value"] {
                runtime.edit(node, "path", to: StackPath.pushing(value, onto: node.attributes["path"]), event: "pathchange")
            }
        } else if path.count < pushed.count {
            runtime.dispatch(node.id, "pop", JSONValue(path.count), waits: true)
            if let path = StackPath.popping(node.attributes["path"], to: path.count) {
                runtime.edit(node, "path", to: path, event: "pathchange")
            }
        }
    }

    private func page(_ child: Node) -> some View {
        NodeView(node: child).modifier(
            ContainerBackground(value: child.name == "sn-screen" ? nil : node.attributes["containerbackground"]))
    }
}

private struct AnimatedChildren: ViewModifier {
    let node: Node

    func body(content: Content) -> some View {
        let attributes = node.attributes
        let animation = MotionCurve.from(attributes["animation"])?.animation
        let disablesAnimations = attributes["disablesanimations"]?.isTrue == true
        let transition = ContentTransitions.transition(attributes["contenttransition"], for: node)
        content
            .transformEnvironment(\.contentTransition) { if let transition { $0 = transition } }
            .animation(animation ?? .default, value: transition != nil ? ContentTransitions.content(of: node) : nil)
            .animation(animation, value: attributes["animated"]?.isTrue == true ? node.children.map(\.id) : nil)
            .transaction { if disablesAnimations { $0.disablesAnimations = true } }
    }
}

private struct Typography: ViewModifier {
    let node: Node
    @Environment(\.textBase) private var textBase
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    func body(content: Content) -> some View {
        AnyView(styled(content))
    }

    private func styled(_ content: Content) -> any View {
        let implied = Markup.heading(node.name) == nil ? [:] : Markup.implied(node.name)
        let attributes = implied.merging(node.attributes) { _, own in own }
        let modifiers = node.modifiers.union(ModifierSet(attributes: implied))
        let merged = textBase.merged(attributes)
        var view: any View = content
        if modifiers.contains(.fonted) {
            view = view.overriding(\.font, with: Styles.font(attributes, inheriting: textBase, dynamicTypeSize: dynamicTypeSize))
        }
        view = view.transformEnvironment(\.textBase) { $0 = merged }
        if modifiers.contains(.cased) {
            let textCase = attributes["textcase"]?.string
            view = view.transformEnvironment(\.textCase) { value in
                switch textCase {
                case "uppercase": value = .uppercase
                case "lowercase": value = .lowercase
                case "capitalize", "none": value = nil
                default: break
                }
            }
        }
        if modifiers.contains(.italicized) { view = view.italic(merged.isItalic) }
        if modifiers.contains(.designed) { view = view.fontDesign(merged.design) }
        if modifiers.contains(.weighted) { view = view.fontWeight(merged.weight) }
        if modifiers.contains(.colored) { view = view.foregroundStyle(Palette.style(merged.color) ?? AnyShapeStyle(.foreground)) }
        if modifiers.contains(.tinted) { view = view.tint(merged.tint) }
        if modifiers.contains(.controlSized) {
            view = view.overriding(\.controlSize, with: Inputs.controlSize(attributes["controlsize"]?.string))
        }
        if modifiers.contains(.imageScaled) {
            view = view.overriding(\.imageScale, with: Styles.imageScale(attributes["imagescale"]?.string))
        }
        return view
    }
}

private struct Appearance: ViewModifier {
    let attributes: [String: JSONValue]

    func body(content: Content) -> some View {
        let inset = Effects.boxShadows(attributes["boxshadow"]).filter(\.isInset)
        content
            .gated(attributes["drawinggroup"]?.isTrue == true) { $0.drawingGroup() }
            .background { if !inset.isEmpty { BoxShadows(layers: inset, shape: Effects.BoxShape(attributes), isInset: true) } }
            .background(Palette.style(attributes["background"]) ?? AnyShapeStyle(Color.clear), ignoresSafeAreaEdges: [])
            .clipShape(
                Unclipped(
                    shape: attributes["radius"]?.number.map {
                        AnyShape(RoundedRectangle(cornerRadius: $0, style: Effects.cornerStyle(attributes["cornerstyle"])))
                    })
            )
    }
}

private struct Compositing: ViewModifier {
    let attributes: [String: JSONValue]

    func body(content: Content) -> some View {
        content
            .opacity(attributes["opacity"]?.number ?? 1)
            .brightness(attributes["brightness"]?.number ?? 0)
            .colorMultiply(Palette.color(attributes["colormultiply"]?.string) ?? .white)
            .grayscale(attributes["grayscale"]?.number ?? (attributes["grayscale"]?.isTrue == true ? 1 : 0))
            .saturation(attributes["saturation"]?.number ?? 1)
            .contrast(attributes["contrast"]?.number ?? 1)
            .hueRotation(.degrees(attributes["huerotation"]?.number ?? 0))
            .gated(attributes["colorinvert"]?.isTrue == true) { $0.colorInvert() }
            .gated(attributes["luminancetoalpha"]?.isTrue == true) { $0.luminanceToAlpha() }
            .ifLet(ShaderSpec(attributes["shader"])) { $0.modifier(ShaderEffect(spec: $1)) }
            .blendMode(Effects.blendMode(attributes["blendmode"]?.string) ?? .normal)
            .gated(attributes["compositinggroup"]?.isTrue == true) { $0.compositingGroup() }
            .gated(attributes["geometrygroup"]?.isTrue == true) { $0.geometryGroup() }
            .ifLet(attributes["lighten"]?.number) { $0.modifier(Lightening(amount: $1)) }
    }
}

private struct Localized: ViewModifier {
    let attributes: [String: JSONValue]

    func body(content: Content) -> some View {
        let lang = attributes["lang"]?.string
        content
            .overriding(\.locale, with: lang.flatMap { $0.isEmpty ? nil : Locale(identifier: $0) })
            .typesettingLanguage(
                lang.map { $0.isEmpty ? TypesettingLanguage.automatic : .explicit(Locale.Language(identifier: $0)) } ?? .automatic,
                isEnabled: lang != nil
            )
            .overriding(\.layoutDirection, with: Styles.layoutDirection(attributes["dir"]?.string))
    }
}

enum Attachments {
    static func applied(to content: any View, _ node: Node, _ modifiers: ModifierSet) -> any View {
        var view = content
        if let searchable = node.attachment("sn-search") { view = view.applying(Searching(node: searchable)) }
        if let menu = node.attachment("sn-context-menu") { view = view.applying(ContextMenu(node: menu)) }
        if let accessory = node.attachment("ios:scene-accessory") { view = view.applying(SceneAccessory(node: accessory)) }
        if node.hasToolbarItems { view = view.applying(Toolbars(node: node)) }
        if let role = Bars.role(node.attributes["toolbarrole"]) { view = view.toolbarRole(role) }
        if modifiers.contains(.tipped) { view = view.applying(PopoverTip(node: node)) }
        return view
    }
}

struct ActionButton: View {
    let node: Node
    @Environment(SvelteRuntime.self) private var runtime

    var body: some View {
        Button(role: Inputs.role(node.attributes["role"]?.string)) {
            runtime.dispatch(node.id, "click", waits: node.attributes["role"]?.string == "destructive")
        } label: {
            PlainLabel(node: node)
        }
        .tint(Palette.color(node.attributes["tint"]?.string))
    }
}

extension View {
    func overriding<Value>(_ key: WritableKeyPath<EnvironmentValues, Value>, with value: Value?) -> some View {
        transformEnvironment(key) { if let value { $0 = value } }
    }

    func overriding<Value>(_ key: WritableKeyPath<EnvironmentValues, Value?>, with value: Value?) -> some View {
        transformEnvironment(key) { if let value { $0 = value } }
    }

    @ViewBuilder
    func gated<Modified: View>(_ isOn: Bool, _ transform: (Self) -> Modified) -> some View {
        if isOn { transform(self) } else { self }
    }

    @ViewBuilder
    func ifLet<Value, Modified: View>(
        _ value: Value?, _ transform: (Self, Value) -> Modified
    ) -> some View {
        if let value { transform(self, value) } else { self }
    }
}
