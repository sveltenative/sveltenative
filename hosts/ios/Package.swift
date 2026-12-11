// swift-tools-version: 6.2

import PackageDescription

let package = Package(
  name: "SvelteNative",
  platforms: [.iOS(.v26)],
  products: [
    .library(name: "SvelteNative", targets: ["SvelteNative"]),
    .library(name: "SvelteNativeGeolocation", targets: ["SvelteNativeGeolocation"]),
  ],
  dependencies: [
    .package(url: "https://github.com/kean/Nuke", exact: "14.0.0")
  ],
  targets: [
    .binaryTarget(name: "SvelteNativeCore", path: "Frameworks/SvelteNativeCore.xcframework"),
    .binaryTarget(name: "hermesvm", path: "Frameworks/hermesvm.xcframework"),
    .target(name: "SvelteNativeCrypto"),
    .target(
      name: "SvelteNativeEngine",
      dependencies: ["SvelteNativeCore", "SvelteNativeCrypto", "hermesvm"],
      cSettings: [.define("SN_TOUCHES", .when(configuration: .debug))],
      cxxSettings: [.headerSearchPath("../../Frameworks/hermes/include")],
      linkerSettings: [.linkedFramework("Security"), .linkedLibrary("compression"), .linkedLibrary("icucore")]
    ),
    .target(
      name: "SvelteNative",
      dependencies: ["SvelteNativeEngine", "SvelteNativeCore", .product(name: "Nuke", package: "Nuke")],
      swiftSettings: [.treatAllWarnings(as: .error)],
      linkerSettings: [.linkedLibrary("sqlite3")]
    ),
    .target(
      name: "SvelteNativeGeolocation",
      dependencies: ["SvelteNative"],
      swiftSettings: [.treatAllWarnings(as: .error)],
      linkerSettings: [.linkedFramework("CoreLocation")]
    ),
  ],
  cxxLanguageStandard: .cxx20
)
