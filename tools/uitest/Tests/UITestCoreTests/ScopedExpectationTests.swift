import Testing
@testable import UITestCore

@Test func scopedTextExpectationsPreserveUnscopedSyntax() throws {
    let steps = try parseScript("""
    expect-within "Recording ·" in "Sidebar" timeout 8s
    expect-not-within "Settings" in "Sidebar" timeout 3s
    expect "License"
    expect-not "Scribular Settings"
    """)
    #expect(steps.map(\.command) == [
        .expectWithin("Recording ·", within: "Sidebar", present: true),
        .expectWithin("Settings", within: "Sidebar", present: false),
        .expect("License"),
        .expectNot("Scribular Settings"),
    ])
    #expect(steps.first?.timeout == 8)
    #expect(steps[1].timeout == 3)
    #expect(throws: ScriptError.self) { try parseScript("expect-not-within \"Settings\" in \"\"") }
    #expect(throws: ScriptError.self) { try parseScript("expect \"License\" in \"Sidebar\"") }
    #expect(throws: ScriptError.self) { try parseScript("expect-not \"Settings\" in \"Sidebar\"") }
}
