import Testing
@testable import UITestCore

@Test func parsesWindowBoundsExpectation() throws {
    let step = try #require(parseScript(#"expect-in-window-bounds "Choose a call app" timeout 5s"#).first)
    #expect(step.command == .expectInWindowBounds("Choose a call app"))
    #expect(step.timeout == 5)
    #expect(throws: ScriptError.self) { try parseScript("expect-in-window-bounds") }
}

@Test func windowBoundsCommandCanTargetAButton() throws {
    let step = try #require(parseScript(#"expect-in-window-bounds "Save" button timeout 5s"#).first)
    #expect(step.command == .expectInWindowBounds("Save", buttonOnly: true))
    #expect(step.timeout == 5)
    #expect(throws: ScriptError.self) { try parseScript(#"expect-in-window-bounds "Save" "button""#) }
}
