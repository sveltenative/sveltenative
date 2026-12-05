struct ModifierSet: OptionSet, Hashable {
    let rawValue: UInt64

    static let framing = Self(rawValue: 1 << 0)
    static let typography = Self(rawValue: 1 << 1)
    static let appearance = Self(rawValue: 1 << 2)
    static let decorations = Self(rawValue: 1 << 3)
    static let glass = Self(rawValue: 1 << 4)
    static let transforms = Self(rawValue: 1 << 5)
    static let layers = Self(rawValue: 1 << 6)
    static let accessible = Self(rawValue: 1 << 7)
    static let intersected = Self(rawValue: 1 << 8)
    static let gestures = Self(rawValue: 1 << 9)
    static let measured = Self(rawValue: 1 << 10)
    static let masked = Self(rawValue: 1 << 11)
    static let resizing = Self(rawValue: 1 << 12)
    static let localized = Self(rawValue: 1 << 13)
    static let preferences = Self(rawValue: 1 << 14)
    static let availability = Self(rawValue: 1 << 15)
    static let animated = Self(rawValue: 1 << 16)
    static let attachments = Self(rawValue: 1 << 17)
    static let rowTraits = Self(rawValue: 1 << 18)
    static let safeArea = Self(rawValue: 1 << 19)
    static let pointer = Self(rawValue: 1 << 20)
    static let shared = Self(rawValue: 1 << 22)
    static let margins = Self(rawValue: 1 << 23)
    static let tinted = Self(rawValue: 1 << 24)
    static let weighted = Self(rawValue: 1 << 25)
    static let designed = Self(rawValue: 1 << 26)
    static let italicized = Self(rawValue: 1 << 27)
    static let colored = Self(rawValue: 1 << 28)
    static let bounded = Self(rawValue: 1 << 29)
    static let centered = Self(rawValue: 1 << 30)
    static let scrollEffects = Self(rawValue: 1 << 31)
    static let sequenced = Self(rawValue: 1 << 32)
    static let keyboard = Self(rawValue: 1 << 34)
    static let dragDrop = Self(rawValue: 1 << 35)
    static let accessibilityFocused = Self(rawValue: 1 << 36)
    static let fonted = Self(rawValue: 1 << 37)
    static let cased = Self(rawValue: 1 << 38)
    static let controlSized = Self(rawValue: 1 << 39)
    static let imageScaled = Self(rawValue: 1 << 40)
    static let tipped = Self(rawValue: 1 << 41)
    static let tokenized = Self(rawValue: 1 << 42)
    static let scrollStyled = Self(rawValue: 1 << 44)
    static let scrollObserved = Self(rawValue: 1 << 45)
    static let editTracked = Self(rawValue: 1 << 46)
    static let transitioned = Self(rawValue: 1 << 47)
    static let zIndexed = Self(rawValue: 1 << 48)
    static let rowInsets = Self(rawValue: 1 << 49)
    static let rowSeparated = Self(rawValue: 1 << 50)
    static let rowBackground = Self(rawValue: 1 << 51)
    static let editLocked = Self(rawValue: 1 << 52)
    static let screenStyled = Self(rawValue: 1 << 53)
    static let described = Self(rawValue: 1 << 54)
    static let acted = Self(rawValue: 1 << 55)
    static let identified = Self(rawValue: 1 << 56)
    static let a11yHidden = Self(rawValue: 1 << 57)
    static let navigated = Self(rawValue: 1 << 58)
    static let inputTraits = Self(rawValue: 1 << 59)
    static let focusIdentified = Self(rawValue: 1 << 61)
    static let doneLabeled = Self(rawValue: 1 << 62)
    static let traits: Self = [.rowTraits]

    static let byValue: [String: Self] = [
        "tint": .tinted, "weight": .weighted, "design": .designed, "italic": .italicized, "color": .colored,
        "minwidth": .bounded, "idealwidth": .bounded, "maxwidth": .bounded, "minheight": .bounded, "idealheight": .bounded,
        "maxheight": .bounded,
    ]

    static let byAttribute: [String: Self] = {
        let groups: [Self: Array<String>] = [
            .framing: [
                "framealignment", "width", "height", "linebox", "minwidth", "idealwidth", "maxwidth", "minheight", "idealheight",
                "maxheight", "aspectratio", "padding", "fixedsize", "layoutpriority", "border", "containerrelativeframe",
                "grow", "shrink",
            ],
            .margins: ["margin"],
            .typography: [
                "font", "fontname", "fontfallbacks", "size", "design", "weight", "italic", "color", "tint", "controlsize", "textcase",
                "imagescale",
            ],
            .appearance: [
                "background", "opacity", "radius", "cornerstyle", "brightness", "colormultiply", "blendmode", "compositinggroup", "lighten",
                "boxshadow", "drawinggroup", "geometrygroup", "grayscale", "saturation", "contrast", "huerotation", "colorinvert",
                "luminancetoalpha", "shader",
            ],
            .decorations: [
                "clipshape", "clipped", "backgroundextensioneffect", "border", "shadow", "boxshadow", "blur", "contentshape", "ring",
                "radius", "mask", "cornerstyle",
            ],
            .fonted: ["font", "fontname", "fontfallbacks", "size"],
            .cased: ["textcase"],
            .controlSized: ["controlsize"],
            .imageScaled: ["imagescale"],
            .tipped: ["popovertip"],
            .glass: ["glasseffect", "glassid", "glassunion"],
            .transforms: ["offset", "position", "rotation", "rotationanchor", "scale", "scaleanchor"],
            .accessible: [
                "aria-hidden", "testid", "aria-level", "aria-description", "inputlabels", "aria-label", "a11ysortpriority",
                "traits", "role", "aria-selected", "aria-pressed", "aria-checked", "aria-modal", "aria-valuenow",
                "aria-valuetext", "rotor", "linkedgroup",
            ],
            .described: [
                "aria-level", "aria-description", "inputlabels", "aria-label", "a11ysortpriority", "traits", "role",
                "aria-selected", "aria-pressed", "aria-checked", "aria-modal", "aria-valuenow", "aria-valuetext",
            ],
            .acted: ["role", "aria-valuenow", "aria-valuemin", "aria-valuemax"],
            .identified: ["testid"],
            .a11yHidden: ["aria-hidden"],
            .navigated: ["rotor", "linkedgroup"],
            .accessibilityFocused: ["accessibilityfocused"],
            .gestures: ["dragdistance", "gesture", "tapcount", "signals"],
            .pointer: ["hovereffect", "touchaction"],
            .attachments: ["toolbarrole", "popovertip"],
            .keyboard: ["focus", "focusable", "focused", "focusid", "keys", "submitscope"],
            .dragDrop: ["draggable"],
            .localized: ["dir", "lang"],
            .preferences: [
                "colorscheme", "dynamictypesize", "feedbacktrigger", "preferredcolorscheme", "scrolldismisseskeyboard",
                "sensoryfeedback", "redacted", "unredacted", "privacysensitive",
                "labelshidden",
            ],
            .availability: ["disabled", "hidden", "removed", "ignoressafearea", "hittestable"],
            .animated: ["animated", "animation", "disablesanimations", "contenttransition"],
            .safeArea: ["safeareapadding", "contentmargins"],
            .intersected: ["intersection"],
            .scrollEffects: ["scrolltransition", "parallax"],
            .sequenced: ["phases", "keyframes"],
            .layers: ["anchorname"],
            .masked: ["mask"],
            .shared: ["namespace", "matchedid", "matchedtransitionsource"],
            .rowTraits: [
                "transition", "in", "out", "zindex", "deletedisabled", "movedisabled", "rowbackground", "rowinsets", "rowseparator",
                "rowseparatortint", "selectiondisabled", "tag",
            ],
            .transitioned: ["transition", "in", "out"],
            .zIndexed: ["zindex"],
            .rowInsets: ["rowinsets"],
            .rowSeparated: ["rowseparator", "rowseparatortint"],
            .rowBackground: ["rowbackground"],
            .editLocked: ["deletedisabled", "movedisabled", "selectiondisabled"],
        ]
        var map: [String: Self] = [:]
        for (group, names) in groups {
            for name in names { map[name, default: []].insert(group) }
        }
        return map
    }()

    static let byEvent: [String: Self] = [
        "a11yactivate": [.accessible, .acted], "a11yescape": [.accessible, .acted],
        "a11ymagictap": [.accessible, .acted],
        "accessibilityfocusedchange": .accessibilityFocused,
        "tap": .gestures, "pinch": .gestures,
        "hover": .pointer, "pointer": .pointer,
        "keypress": [.keyboard, .accessible, .acted], "submit": .keyboard, "focus": .keyboard, "blur": .keyboard, "focuschange": .keyboard,
        "dragstart": .dragDrop, "drop": .dragDrop, "droptargetchange": .dragDrop,
        "resize": .resizing, "reservedregionschange": .resizing,
        "tipaction": [.attachments, .tipped],
        "scroll": .scrollObserved, "scrollphase": .scrollObserved, "refresh": .scrollObserved,
        "editingchange": .editTracked,
    ]

    static let byAttachment: [String: Self] = [
        "sn-bar": .safeArea,
        "sn-search": .attachments, "sn-context-menu": .attachments, "sn-drag-image": .dragDrop, "sn-swipe-actions": .rowTraits,
        "sn-toolbar": .attachments,
        "sn-toolbar-spacer": .attachments,
        "ios:scene-accessory": .attachments, "sn-actions": [.accessible, .acted],
    ]

    private static let scrollStyles: Set<String> = ["indicators", "bounce", "anchor", "scrolldisabled", "snap", "rowspacing"]

    static func scoped(_ element: String, _ attribute: String) -> Self {
        if attribute == "focusid" { return .focusIdentified }
        if attribute == "donelabel" { return .doneLabeled }
        return switch element {
        case "sn-search": ["tokens", "suggestedtokens"].contains(attribute) ? .tokenized : []
        case "sn-list" where attribute == "editing": .editTracked
        case "sn-list", "div", "section", "header", "footer", "nav", "main", "article", "aside":
            if attribute == "signals" { .scrollObserved } else { scrollStyles.contains(attribute) ? .scrollStyled : [] }
        case "sn-screen": ["backbuttonhidden", "titledisplaymode"].contains(attribute) ? .screenStyled : []
        case "input", "textarea": ["inputmode", "autocomplete", "autocapitalize"].contains(attribute) ? .inputTraits : []
        default: []
        }
    }

    init(rawValue: UInt64) {
        self.rawValue = rawValue
    }

    init(attribute name: String, value: JSONValue) {
        self = Self.byAttribute[name] ?? []
        if value != .null { formUnion(Self.valued(name, value)) }
        guard name == "listens", case let .array(types) = value else { return }
        for case let .string(type) in types { formUnion(Self.byEvent[type] ?? []) }
    }

    private static func valued(_ name: String, _ value: JSONValue) -> Self {
        switch name {
        case "width", "height": value == .string("infinity") ? .bounded : []
        case "margin": Margin(value).isCentered ? .centered : []
        case "type": [.string("text"), .string("password")].contains(value) ? [] : .inputTraits
        default: byValue[name] ?? []
        }
    }

    init(attributes: [String: JSONValue]) {
        self = []
        for (name, value) in attributes { formUnion(Self(attribute: name, value: value)) }
    }
}
