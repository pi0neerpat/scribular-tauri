import Testing
@testable import UITestCore

@Test func scopedTextExpectationsPreserveUnscopedSyntax() throws {
    let steps = try parseScript("""
    expect "Recording ·" in "Sidebar" timeout 8s
    expect-not "Settings" in "Sidebar"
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
    #expect(throws: ScriptError.self) { try parseScript("expect-not \"Settings\" in \"\"") }
}
