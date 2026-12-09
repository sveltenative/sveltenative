// swift-tools-version: 6.2

import PackageDescription

let package = Package(
  name: "SvelteNative",
  platforms: [.iOS(.v26)],
  products: [
    .library(name: "SvelteNative", targets: ["SvelteNative"])
  ],
  targets: [
    .binaryTarget(name: "SvelteNativeCore", path: "Frameworks/SvelteNativeCore.xcframework"),
    .binaryTarget(name: "hermesvm", path: "Frameworks/hermesvm.xcframework"),
    .target(
      name: "SvelteNativeEngine",
      dependencies: ["SvelteNativeCore", "hermesvm"],
      cxxSettings: [.headerSearchPath("../../Frameworks/hermes/include")]
    ),
    .target(
      name: "SvelteNative",
      dependencies: ["SvelteNativeEngine", "SvelteNativeCore"]
    ),
  ],
  cxxLanguageStandard: .cxx20
)
