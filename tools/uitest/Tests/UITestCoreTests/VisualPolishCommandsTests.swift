import Testing
@testable import UITestCore

@Test func parsesNativeVisualEvidenceCommands() throws {
    let steps = try parseScript("""
    expect-stable-button-frame "Long session" in "Session history" timeout 8s
    scroll-down "Copy Transcript"
    """)
    #expect(steps.map(\.command) == [
        .expectStableButtonFrame("Long session", within: "Session history"),
        .scrollDown("Copy Transcript"),
    ])
    #expect(steps.first?.timeout == 8)
    #expect(throws: ScriptError.self) { try parseScript(#"expect-stable-button-frame "" in "Session history""#) }
    #expect(throws: ScriptError.self) { try parseScript(#"scroll-down """#) }
}
