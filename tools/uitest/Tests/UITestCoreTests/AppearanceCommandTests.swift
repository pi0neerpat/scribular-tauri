import Testing
@testable import UITestCore

@Test func appearanceSliderChecksReadStrictNumericThresholds() throws {
    let steps = try parseScript("""
    expect-slider "Blur" above 0 timeout 20s
    expect-slider "Brightness" below 100
    """)
    #expect(steps.map(\.command) == [
        .expectSlider(label: "Blur", comparison: .above, value: 0),
        .expectSlider(label: "Brightness", comparison: .below, value: 100),
    ])
    #expect(steps.first?.timeout == 20)
    #expect(SliderComparison.above.matches(1, 0))
    #expect(!SliderComparison.above.matches(0, 0))
    #expect(SliderComparison.below.matches(99, 100))
    #expect(!SliderComparison.below.matches(100, 100))
    #expect(!SliderComparison.below.matches(.nan, 100))
    #expect(throws: ScriptError.self) { try parseScript(#"expect-slider "Blur" above inf"#) }
    #expect(throws: ScriptError.self) { try parseScript(#"expect-slider "Blur" around 0"#) }
}

@Test func pictureFixtureActionsAcceptTimeouts() throws {
    let steps = try parseScript("""
    type-file-path "fixture.png" timeout 12s
    paste-file-path "fixture.png" timeout 20s
    drop-file "fixture.png" on "Drop zone" timeout 30s
    """)
    #expect(steps.map(\.command) == [
        .typeFilePath("fixture.png"), .pasteFilePath("fixture.png"), .dropFile(path: "fixture.png", on: "Drop zone"),
    ])
    #expect(steps.map(\.timeout) == [12, 20, 30])
}
