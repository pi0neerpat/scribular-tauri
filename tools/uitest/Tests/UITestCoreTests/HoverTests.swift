import Testing
import UITestCore

@Test func parsesHoverForDisabledControl() throws {
    let step = try #require(parseScript(#"hover "New from Example Note…" timeout 5s"#).first)
    #expect(step.command == .hover("New from Example Note…"))
    #expect(step.timeout == 5)
    #expect(throws: ScriptError.self) { try parseScript(#"hover """#) }
}
