import XCTest

final class MeshGradientUITests: UITestCase {
    func testFillsARoundedDivWithAMeshGradient() throws {
        launch(["-resetStorage", "-catalog", "svg"])
        let mesh = app.descendants(matching: .any)["mesh-rectangle"]
        waitFor(mesh)
        let frame = mesh.frame
        let topLeading = try screenPixel(at: CGPoint(x: frame.minX + 12, y: frame.minY + 12))
        let bend = try screenPixel(at: CGPoint(x: frame.minX + frame.width * 0.65, y: frame.minY + frame.height * 0.35))
        let bottomTrailing = try screenPixel(at: CGPoint(x: frame.maxX - 12, y: frame.maxY - 12))
        XCTAssertTrue(topLeading[0] > 200 && topLeading[1] < 150 && topLeading[2] < 120, "Top leading isn't red: \(topLeading)")
        XCTAssertTrue(bend.allSatisfy { $0 > 215 }, "The bent center point isn't white: \(bend)")
        XCTAssertTrue(bottomTrailing[2] > 200 && bottomTrailing[0] < 150, "Bottom trailing isn't blue: \(bottomTrailing)")
    }
}
