import Testing
import UITestCore

@Test func accessibilityPressParsesScopeAndRetryTimeout() throws {
    let steps = try parseScript(#"press "Transcript" in "Session" timeout 5s"#)
    #expect(steps.map(\.command) == [.press(label: "Transcript", within: "Session")])
    #expect(steps.first?.timeout == 5)
    #expect(throws: ScriptError.self) { try parseScript(#"press "Transcript""#) }
}
