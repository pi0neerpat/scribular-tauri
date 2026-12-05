import Foundation
import Testing
@testable import UITestCore

@Test func currentSelectorsPreserveLegacyScenarioCoverage() throws {
    let scenarios = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios")

    func commands(_ name: String) throws -> [Command] {
        let source = try String(contentsOf: scenarios.appendingPathComponent("\(name).uitest"), encoding: .utf8)
        return try parseScript(source).map(\.command)
    }

    let palette = try commands("w7a-settings-palette")
    let currentPalette = try commands("w7a-settings-palette-radio")
    #expect(currentPalette == palette.map {
        $0 == .expectDisabled(label: "Appearance mode", index: 2) ? .expectDisabled(label: "Dark", index: 1) : $0
    })

    let variants = try commands("recording-pr3-as11-variants")
    let currentVariants = try commands("recording-pr3-as11-variants-menu")
    var expectedVariants = variants.map {
        $0 == .expectDisabled(label: "Therapy (DORA)", index: 1) ? .expectDisabled(label: "Therapy (DORA)", index: 2) : $0
    }
    let lapsed = try #require(expectedVariants.firstIndex(of: .launchWithEnv(["SCRIBULAR_UITEST_LICENSE": "lapsed"])))
    let labels = try #require(expectedVariants.indices.dropFirst(lapsed).first { expectedVariants[$0] == .labels })
    expectedVariants[labels] = .expectReadOnlyText("Note")
    #expect(currentVariants == expectedVariants)
}
