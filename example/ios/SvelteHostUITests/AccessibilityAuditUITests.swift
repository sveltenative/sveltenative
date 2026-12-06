import XCTest

struct Excuse {
    enum Scope {
        case element(String)
        case label(String)
        case unlocated(String)
        case below(String)
        case family(String)
    }

    enum Size {
        case standard, largest
    }

    let type: XCUIAccessibilityAuditType
    let scope: Scope
    var page: String?
    var size: Size?
    let issue: Int
    let reason: String
}

final class LargestSizeAuditFirstEighthUITests: AccessibilityAuditUITests {
    func testAuditsTheFirstEighthOfTheCatalogAtTheLargestTextSize() throws {
        try auditCatalog(part: 1, size: Self.largestSize)
    }
}

final class LargestSizeAuditSecondEighthUITests: AccessibilityAuditUITests {
    func testAuditsTheSecondEighthOfTheCatalogAtTheLargestTextSize() throws {
        try auditCatalog(part: 2, size: Self.largestSize)
    }
}

final class LargestSizeAuditThirdEighthUITests: AccessibilityAuditUITests {
    func testAuditsTheThirdEighthOfTheCatalogAtTheLargestTextSize() throws {
        try auditCatalog(part: 3, size: Self.largestSize)
    }
}

final class LargestSizeAuditFourthEighthUITests: AccessibilityAuditUITests {
    func testAuditsTheFourthEighthOfTheCatalogAtTheLargestTextSize() throws {
        try auditCatalog(part: 4, size: Self.largestSize)
    }
}

final class LargestSizeAuditFifthEighthUITests: AccessibilityAuditUITests {
    func testAuditsTheFifthEighthOfTheCatalogAtTheLargestTextSize() throws {
        try auditCatalog(part: 5, size: Self.largestSize)
    }
}

final class LargestSizeAuditSixthEighthUITests: AccessibilityAuditUITests {
    func testAuditsTheSixthEighthOfTheCatalogAtTheLargestTextSize() throws {
        try auditCatalog(part: 6, size: Self.largestSize)
    }
}

final class LargestSizeAuditSeventhEighthUITests: AccessibilityAuditUITests {
    func testAuditsTheSeventhEighthOfTheCatalogAtTheLargestTextSize() throws {
        try auditCatalog(part: 7, size: Self.largestSize)
    }
}

final class LargestSizeAuditEighthEighthUITests: AccessibilityAuditUITests {
    func testAuditsTheEighthEighthOfTheCatalogAtTheLargestTextSize() throws {
        try auditCatalog(part: 8, size: Self.largestSize)
    }
}

class AccessibilityAuditUITests: CatalogUITestCase {
    static let largestSize = "UICTContentSizeCategoryAccessibilityXXXL"
    private static let appleDrawn = 205
    private static let catalog = 103
    private static let accessoryRepro =
        "Plain SwiftUI reproduces this: in VStack { TabView { … }.tabViewBottomAccessory { HStack(spacing: 8) { Image(systemName: \"play.fill\"); Text(\"Track 1\").lineLimit(1).frame(width: 32); Text(\"The Catalog Band\").foregroundStyle(.secondary).lineLimit(1).frame(width: 119); Text(\"expanded\").font(.caption).foregroundStyle(.secondary).lineLimit(1).frame(width: 48) }.padding(.horizontal, 16) }; Button(\"Close\") {} }, the widths this row resolves to, the audit reports both secondary texts as failing contrast on Liquid Glass at the largest size (FB25843505)."

    private static let excuses: Array<Excuse> = [
        Excuse(
            type: .dynamicType, scope: .element("pickup-calendar"), issue: appleDrawn,
            reason: "FB25843436: the graphical date picker only partly scales its day numbers and month title."),
        Excuse(
            type: .dynamicType, scope: .element("delivery-calendar"), issue: appleDrawn,
            reason: "FB25843436: the graphical date picker only partly scales its day numbers and month title."),
        Excuse(
            type: .dynamicType, scope: .unlocated("pickup-calendar"), size: .largest, issue: appleDrawn,
            reason:
                "FB25843436: at the largest size the graphical date picker reports its weekday initials, which have no accessibility elements, as only partly scaling."
        ),
        Excuse(
            type: .elementDetection, scope: .unlocated("pickup-calendar"), issue: appleDrawn,
            reason: "FB25843436: the graphical date picker draws its weekday initials without accessibility elements."),
        Excuse(
            type: .dynamicType, scope: .element("favorites-tip"), issue: appleDrawn,
            reason: "FB25843461: TipKit's inline tip only partly scales its title, message, and action."),
        Excuse(
            type: .contrast, scope: .element("favorites-tip"), issue: appleDrawn,
            reason: "FB25843461: TipKit draws the inline tip's message in a secondary color that the audit measures just under 4.5:1."),
        Excuse(
            type: .contrast, scope: .unlocated("PopoverDismissRegion"), issue: appleDrawn,
            reason: "FB25843468: TipKit's popover tip reports a contrast failure with no element."),
        Excuse(
            type: .elementDetection, scope: .unlocated("PopoverDismissRegion"), issue: appleDrawn,
            reason: "FB25843468: TipKit's popover tip reports text with no element."),
        Excuse(
            type: .contrast, scope: .label("Send this page to a friend."), page: "tips", issue: appleDrawn,
            reason:
                "Plain SwiftUI reproduces this: the audit reports the message of Button(\"Share\") {}.popoverTip(tip), where tip is a Tip with a title, message, and image, as failing contrast at both sizes, with or without an action. This needs a Feedback Assistant report."
        ),
        Excuse(
            type: .contrast, scope: .label("Maybe later"), page: "tips", size: .standard, issue: appleDrawn,
            reason:
                "Plain SwiftUI reproduces this: the audit reports the action button of Button(\"Share\") {}.popoverTip(tip), where tip is a Tip with one action, as nearly passing contrast at the default size, with or without a message. This needs a Feedback Assistant report."
        ),
        Excuse(
            type: .dynamicType, scope: .element("sales-chart"), issue: appleDrawn,
            reason: "FB25843471: Swift Charts only partly scales the legend labels."),
        Excuse(
            type: .contrast, scope: .element("sales-chart"), issue: appleDrawn,
            reason: "FB25843471: Swift Charts draws the legend labels in a secondary color that the audit measures under 4.5:1."),
        Excuse(
            type: .elementDetection, scope: .unlocated("sales-chart"), issue: appleDrawn,
            reason: "FB25843471: Swift Charts draws the axis labels without accessibility elements."),
        Excuse(
            type: .hitRegion, scope: .label("Legal"), issue: appleDrawn,
            reason: "FB25843473: MapKit draws the map's Legal link smaller than the minimum hit area."),
        Excuse(
            type: .dynamicType, scope: .element("battery-meter"), issue: appleDrawn,
            reason:
                "FB25843480: the circular capacity gauge draws its current value at a fixed size. Workaround: a linear meter scales its labels."
        ),
        Excuse(
            type: .dynamicType, scope: .label("Reset"), page: "sn-toolbar", issue: appleDrawn,
            reason: "FB25843487: bottom toolbar buttons cap their text size."),
        Excuse(
            type: .contrast, scope: .label("Reset"), page: "sn-toolbar", issue: appleDrawn,
            reason: "FB25843487: the bottom toolbar's button draws its label on Liquid Glass, which the audit measures under 4.5:1."),
        Excuse(
            type: .contrast, scope: .label("Reset"), page: "button", issue: appleDrawn,
            reason: "FB25843493: the destructive glass button draws its label on Liquid Glass, which the audit measures under 4.5:1."),
        Excuse(
            type: .textClipped, scope: .label("Add a vegetable"), issue: appleDrawn,
            reason: "FB25843500: the section action button clips its label."),
        Excuse(
            type: .textClipped, scope: .element("now-playing-track"), issue: appleDrawn,
            reason: "FB25843505: the tab view accessory has a fixed height that clips its text."),
        Excuse(
            type: .contrast, scope: .element("now-playing-track"), issue: appleDrawn,
            reason: "FB25843505: the tab view accessory draws its content on Liquid Glass, which the audit measures under 4.5:1."),
        Excuse(
            type: .textClipped, scope: .element("now-playing-artist"), issue: appleDrawn,
            reason: "FB25843505: the tab view accessory has a fixed height that clips its text."),
        Excuse(
            type: .textClipped, scope: .element("accessory-placement"), issue: appleDrawn,
            reason: "FB25843505: the tab view accessory has a fixed height that clips its text."),
        Excuse(
            type: .contrast, scope: .element("accessory-placement"), page: "ios:tab-accessory", size: .largest, issue: appleDrawn,
            reason: accessoryRepro),
        Excuse(
            type: .contrast, scope: .element("now-playing-artist"), page: "ios:tab-accessory", size: .largest, issue: appleDrawn,
            reason: accessoryRepro),
        Excuse(
            type: .contrast, scope: .unlocated("accessory-placement"), issue: appleDrawn,
            reason: "FB25843505: the audit reports the tab view accessory's Liquid Glass with no element."),
        Excuse(
            type: .textClipped, scope: .element("decimal-field"), issue: appleDrawn,
            reason: "FB25843508: an empty one-line text field reports its placeholder as clipped though it shows in full."),
        Excuse(
            type: .textClipped, scope: .element("keyboard-field"), issue: appleDrawn,
            reason: "FB25843508: an empty one-line text field reports its placeholder as clipped though it shows in full."),
        Excuse(
            type: .textClipped, scope: .element("note-field"), issue: appleDrawn,
            reason: "FB25843508: an empty one-line text field reports its placeholder as clipped though it shows in full."),
        Excuse(
            type: .textClipped, scope: .element("recent-file"), issue: appleDrawn,
            reason: "FB25843510: the sidebar row reports its file name as clipped though it shows in full."),
        Excuse(
            type: .sufficientElementDescription, scope: .element("recent-file"), issue: appleDrawn,
            reason: "FB25843510: the sidebar row's file name doesn't count as words to the audit, though VoiceOver reads it as written."),
        Excuse(
            type: .dynamicType, scope: .element("empty-favorites"), issue: appleDrawn,
            reason: "ContentUnavailableView only partly scales its title, description, and action. This needs a Feedback Assistant report."),
        Excuse(
            type: .contrast, scope: .unlocated("stroke-width"), issue: appleDrawn,
            reason:
                "A Slider with a step draws tick marks that the audit measures as low-contrast content with no element. This needs a Feedback Assistant report."
        ),
        Excuse(
            type: .hitRegion, scope: .element("steps-chart"), issue: catalog,
            reason:
                "Each bar of this chart is an accessibility element as narrow as the bar. Plain Swift Charts doesn't reproduce this, so it comes from how Svelte Native builds the chart."
        ),
        Excuse(
            type: .textClipped, scope: .label("Toolbar roles and customization"), issue: catalog,
            reason:
                "The inline navigation bar truncates this long title, which the page keeps long to show the truncation. A plain SwiftUI title doesn't reproduce the finding."
        ),
        Excuse(
            type: .contrast, scope: .unlocated("tasks"), issue: catalog,
            reason:
                "The inset grouped list reports a contrast failure with no element. A plain SwiftUI List doesn't reproduce this, so it comes from how Svelte Native builds the list."
        ),
        Excuse(
            type: .textClipped, scope: .element("truncated-paragraph"), issue: catalog,
            reason: "The page cuts this paragraph off after two lines to show truncation, and VoiceOver reads it in full."),
        Excuse(
            type: .sufficientElementDescription, scope: .element("files"), issue: catalog,
            reason: "VoiceOver reads the file names as written, though the audit doesn't take them for words."),
        Excuse(
            type: .sufficientElementDescription, scope: .element("total-price"), issue: catalog,
            reason: "VoiceOver reads the price as written, though the audit doesn't take it for words."),
        Excuse(
            type: .sufficientElementDescription, scope: .element("plan-price"), issue: catalog,
            reason: "VoiceOver reads the price as written, though the audit doesn't take it for words."),
        Excuse(
            type: .sufficientElementDescription, scope: .element("total-amount"), issue: catalog,
            reason: "VoiceOver reads the price as written, though the audit doesn't take it for words."),
        Excuse(
            type: .sufficientElementDescription, scope: .label("example.com"), issue: catalog,
            reason: "VoiceOver reads the domain as written, though the audit doesn't take it for words."),
        Excuse(
            type: .dynamicType, scope: .element("fixed-rounded"), issue: catalog,
            reason: "The page shows a font at a fixed point size."),
        Excuse(
            type: .dynamicType, scope: .element("fixed-georgia"), issue: catalog,
            reason: "The page shows a font at a fixed point size."),
        Excuse(
            type: .dynamicType, scope: .element("pinned-size"), issue: catalog,
            reason: "The page pins this text to one Dynamic Type size."),
        Excuse(
            type: .dynamicType, scope: .element("capped-size"), issue: catalog,
            reason: "The page caps this text at the Large Dynamic Type size."),
        Excuse(
            type: .textClipped, scope: .element("fixed-frame"), size: .standard, issue: catalog,
            reason:
                "Plain SwiftUI reproduces this: the audit reports Text(\"200 by 44 points\").frame(width: 200, height: 44) as clipped at the default size though it shows in full, and does the same for any Text under a fixed height, such as .frame(height: 44). A frame with only a fixed width or only a minimum height isn't reported."
        ),
        Excuse(
            type: .textClipped, scope: .element("fixed-frame"), size: .largest, issue: catalog,
            reason: "At the largest size the text is taller than the 44-point frame, which the page keeps fixed to show a fixed frame."),
        Excuse(
            type: .contrast, scope: .element("faded-and-blurred"), issue: catalog,
            reason: "The page fades and blurs this text to show opacity and blur."),
        Excuse(
            type: .contrast, scope: .element("color-effects"), issue: catalog,
            reason: "The page changes these colors with brightness, lightening, tinting, and blending to show the effects."),
        Excuse(
            type: .contrast, scope: .element("gradient-text"), issue: catalog,
            reason: "The audit can't measure text filled with a gradient, though both of its colors pass 4.5:1 on white."),
        Excuse(
            type: .contrast, scope: .element("frosted-glass"), issue: catalog,
            reason: "The page blurs colored shapes behind this text to show backdrop blur."),
        Excuse(
            type: .dynamicType, scope: .element("anchored-badge"), size: .standard, issue: catalog,
            reason:
                "Plain SwiftUI reproduces this without any anchor: the audit reports every Text in .font(.caption2), such as Text(\"Badge\").font(.caption2), as only partly scaling at the default size, and doesn't report .caption or .footnote. Workaround: font=\"caption\"."
        ),
        Excuse(
            type: .contrast, scope: .element("covered-text"), issue: catalog,
            reason: "The page lays a translucent red shape over this text to show a cover that taps pass through."),
        Excuse(
            type: .contrast, scope: .element("transform-cards"), issue: catalog,
            reason: "The page fades and shrinks the cards as they scroll away from the center."),
        Excuse(
            type: .textClipped, scope: .element("transform-cards"), issue: catalog,
            reason: "The page fades and shrinks the cards as they scroll away from the center."),
        Excuse(
            type: .contrast, scope: .below("checkout-button"), issue: catalog,
            reason: "Rows scroll under the bar, and its scroll edge effect fades them."),
        Excuse(
            type: .contrast, scope: .below("show-task"), page: "sn-list", issue: catalog,
            reason:
                "Plain SwiftUI reproduces this: the audit reports the rows that a bar covers in List { ForEach(tasks, id: \\.self) { Text($0) } }.listStyle(.insetGrouped).safeAreaBar(edge: .bottom) { HStack { Button(\"Show task 25\") {}; Text(\"Top: none\") }.padding().background(Color(.systemBackground)) } at both sizes, and does the same with safeAreaInset or with a bar that has no background."
        ),
        Excuse(
            type: .contrast, scope: .below("now-playing-track"), issue: catalog,
            reason: "Rows scroll under the tab view accessory and the tab bar, and their scroll edge effect fades them."),
        Excuse(
            type: .contrast, scope: .family("cell-"), issue: catalog,
            reason: "Cells scroll out of the 192-point grid on the div page, and the audit measures the cells past its edge."),
        Excuse(
            type: .contrast, scope: .label("−"), page: "animation", size: .largest, issue: catalog,
            reason: "At the largest size the bottom of the screen cuts this button, and the audit measures the part that shows."),
        Excuse(
            type: .contrast, scope: .label("+"), page: "animation", size: .largest, issue: catalog,
            reason: "At the largest size the bottom of the screen cuts this button, and the audit measures the part that shows."),
        Excuse(
            type: .textClipped, scope: .element("signals-title"), issue: catalog,
            reason: "The header shrinks with the scroll position and fades its title out."),
        Excuse(
            type: .contrast, scope: .element("logo-label"), issue: catalog,
            reason: "The audit measures the logo in this label's frame as if it were text."),
        Excuse(
            type: .contrast, scope: .element("phosphor-duotone"), page: "icons", size: .standard, issue: catalog,
            reason:
                "Plain SwiftUI reproduces this: in a Form, the audit reports HStack { four 28-point Canvas icons filled with Color.primary.opacity(0.2) and stroked; Spacer(); Text(\"duotone\").foregroundStyle(.secondary) } as failing contrast at the default size, as one element as wide as the row, and doesn't report the same row with icons that have no fill."
        ),
        Excuse(
            type: .dynamicType, scope: .element("lifecycle-rows"), issue: catalog,
            reason: "The audit reports rows that a larger size pushes out of the 120-point scroll view, though they scale."),
        Excuse(
            type: .dynamicType, scope: .element("filter-swatches"), issue: catalog,
            reason: "The audit reports captions that a larger size pushes off the screen, though they scale."),
        Excuse(
            type: .dynamicType, scope: .label("Check price"), issue: catalog,
            reason: "The audit reports a button that a larger size pushes off the screen, though it scales."),
        Excuse(
            type: .textClipped, scope: .element("uppercase-caption"), size: .standard, issue: catalog,
            reason:
                "Plain SwiftUI reproduces this: the audit reports Text(\"Caption tracked upper\").font(.caption).tracking(0.3).textCase(.uppercase) as clipped at the default size, though it lays out at the same width as the same words written in capitals without textCase, which the audit doesn't report. Workaround: write the caption in capitals."
        ),
        Excuse(
            type: .textClipped, scope: .element("flexible-frame"), size: .standard, issue: catalog,
            reason:
                "Plain SwiftUI reproduces this: the audit reports Text(\"Flexible frame\").frame(minHeight: 32, maxHeight: 60) as clipped at the default size though it shows in full, as it does under a fixed height. A minimum or maximum height alone isn't reported."
        ),
        Excuse(
            type: .dynamicType, scope: .element("svelte-diagnostics"), issue: catalog,
            reason:
                "Debug builds show this warning count on the button page, which warns on purpose. The count grows from 13 to 48 points tall at the largest size, though the audit reports it as only partly scaling."
        ),
    ]

    static let parts = 8

    func auditCatalog(part: Int, size: String? = nil) throws {
        let device = ProcessInfo.processInfo.environment["SIMULATOR_DEVICE_NAME"] ?? ""
        let audits = UIDevice.current.userInterfaceIdiom == .phone && !device.contains("Duo")
        if let size {
            try XCTSkipUnless(audits, "The excuses describe an iPhone's layout.")
            launch(["-resetStorage", "-UIPreferredContentSizeCategoryName", size])
        }
        var findings: Array<String> = []
        let rows = Self.rowCount
        openCatalog(from: rows * (part - 1) / Self.parts, to: part == Self.parts ? nil : rows * part / Self.parts) { page in
            guard audits else { return }
            let found = self.audit(page)
            if !found.isEmpty {
                RunLoop.current.run(until: Date().addingTimeInterval(1))
                findings.append(contentsOf: self.audit(page))
            }
            self.dismissDiagnostics()
        }
        XCTAssertTrue(findings.isEmpty, findings.joined(separator: "\n"))
    }

    private func dismissDiagnostics() {
        let tray = host.buttons["svelte-diagnostics"]
        guard tray.exists(in: Host.snapshot()) else { return }
        tray.tap()
        host.buttons["Dismiss"].tap()
        XCTAssertTrue(tray.disappears())
    }

    static func isExcused(
        _ type: XCUIAccessibilityAuditType, on element: XCUIElementSnapshot?, page: String, size: Excuse.Size,
        among frames: Dictionary<String, Array<CGRect>>
    ) -> Bool {
        excuses.contains { excuse in
            guard type.contains(excuse.type), excuse.page == nil || excuse.page == page,
                excuse.size == nil || excuse.size == size
            else { return false }
            switch excuse.scope {
            case .label(let label):
                return element?.label == label
            case .unlocated(let identifier):
                return element == nil && frames[identifier] != nil
            case .element(let identifier):
                guard let element else { return false }
                let center = CGPoint(x: element.frame.midX, y: element.frame.midY)
                return element.identifier == identifier || frames[identifier, default: []].contains { $0.contains(center) }
            case .family(let prefix):
                return element?.identifier.hasPrefix(prefix) == true
            case .below(let identifier):
                guard let element, element.elementType == .staticText, element.identifier.isEmpty else { return false }
                return frames[identifier, default: []].contains { element.frame.maxY > $0.minY }
            }
        }
    }
}

extension UITestCase {
    func audit(_ page: String) -> Array<String> {
        let frames = identifiedFrames()
        let size: Excuse.Size = app.launchArguments.contains(AccessibilityAuditUITests.largestSize) ? .largest : .standard
        var findings: Array<String> = []
        do {
            try app.performAccessibilityAudit { issue in
                let element = try issue.element?.snapshot()
                if !AccessibilityAuditUITests.isExcused(issue.auditType, on: element, page: page, size: size, among: frames) {
                    let described = element.map { "#\($0.identifier) '\($0.label)' \($0.elementType.rawValue) \($0.frame)" }
                    findings.append("\(page): \(issue.compactDescription) on \(described ?? "no element")")
                }
                return true
            }
        } catch {
            findings.append("\(page): \(error)")
        }
        return findings
    }

    private func identifiedFrames() -> Dictionary<String, Array<CGRect>> {
        guard let root = try? app.snapshot() else { return [:] }
        var frames: Dictionary<String, Array<CGRect>> = [:]
        var pending = [root]
        while let node = pending.popLast() {
            if !node.identifier.isEmpty { frames[node.identifier, default: []].append(node.frame) }
            pending.append(contentsOf: node.children)
        }
        return frames
    }
}
