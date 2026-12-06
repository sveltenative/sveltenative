// swift-tools-version: 6.2
import Foundation
import PackageDescription

func ships(_ path: String) -> Bool {
    FileManager.default.fileExists(
        atPath: URL(filePath: #filePath).deletingLastPathComponent().appending(path: path).path(percentEncoded: false))
}

let usesHermes =
    (ships("Hermes/hermesvm.xcframework") && ships("Hermes/FormatJSIntlCore.xcframework"))
    || ProcessInfo.processInfo.environment["SVELTE_NATIVE_HERMES"] == "1"

let testTargets: Array<Target> = [
    .testTarget(
        name: "SvelteNativeTests",
        dependencies: ["SvelteNative"],
        resources: [.copy("Fixtures"), .process("Shaders")],
        swiftSettings: [.defaultIsolation(MainActor.self)]
    ),
    .testTarget(
        name: "SvelteNativeChartsTests",
        dependencies: ["SvelteNativeCharts", "SvelteNative"],
        swiftSettings: [.defaultIsolation(MainActor.self)]
    ),
    .testTarget(
        name: "SvelteNativeMapsTests",
        dependencies: ["SvelteNativeMaps", "SvelteNative"],
        swiftSettings: [.defaultIsolation(MainActor.self)]
    ),
    .testTarget(
        name: "SvelteNativeNotificationsTests",
        dependencies: ["SvelteNativeNotifications", "SvelteNative"],
        swiftSettings: [.defaultIsolation(MainActor.self)]
    ),
]

let hermesTargets: Array<Target> = [
    .binaryTarget(name: "hermesvm", path: "Hermes/hermesvm.xcframework"),
    .binaryTarget(name: "FormatJSIntlCore", path: "Hermes/FormatJSIntlCore.xcframework"),
    .target(
        name: "FormatJSIntl",
        dependencies: ["hermesvm", "FormatJSIntlCore"],
        path: "Hermes/FormatJSIntl",
        exclude: ["LICENSE.md", "THIRD_PARTY_NOTICES.html"],
        sources: ["src"],
        publicHeadersPath: "include",
        linkerSettings: [.linkedLibrary("resolv"), .linkedFramework("CoreFoundation")]
    ),
    .target(name: "HermesShim", dependencies: ["hermesvm", "FormatJSIntl"], linkerSettings: [.linkedLibrary("c++")]),
]

let package = Package(
    name: "SvelteNative",
    defaultLocalization: "en",
    platforms: [.iOS(.v18), .macOS(.v15), .visionOS(.v2)],
    products: [
        .library(name: "SvelteNative", targets: ["SvelteNative"]),
        .library(name: "SvelteNativeCharts", targets: ["SvelteNativeCharts"]),
        .library(name: "SvelteNativeMaps", targets: ["SvelteNativeMaps"]),
        .library(name: "SvelteNativeNotifications", targets: ["SvelteNativeNotifications"]),
    ],
    targets: (usesHermes ? hermesTargets : []) + (ships("Tests") ? testTargets : []) + [
        .binaryTarget(name: "SvelteNativeLayout", path: "Frameworks/SvelteNativeLayout.xcframework"),
        .target(
            name: "SvelteNative",
            dependencies: ["SvelteNativeLayout"] + (usesHermes ? ["HermesShim"] : []),
            resources: [.copy("PrivacyInfo.xcprivacy"), .copy("TextEncodings.bin"), .process("en.lproj")],
            swiftSettings: [.defaultIsolation(MainActor.self)] + (usesHermes ? [.define("SVELTE_NATIVE_HERMES")] : [])
        ),
        .target(
            name: "SvelteNativeCharts",
            dependencies: ["SvelteNative"],
            swiftSettings: [.defaultIsolation(MainActor.self)]
        ),
        .target(
            name: "SvelteNativeMaps",
            dependencies: ["SvelteNative"],
            swiftSettings: [.defaultIsolation(MainActor.self)]
        ),
        .target(
            name: "SvelteNativeNotifications",
            dependencies: ["SvelteNative"],
            swiftSettings: [.defaultIsolation(MainActor.self)]
        ),
    ],
    cxxLanguageStandard: .cxx17
)
