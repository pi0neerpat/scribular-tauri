import Testing
import UITestCore

@Test func accessibilityPressParsesScopeAndRetryTimeout() throws {
    let steps = try parseScript(#"press "Transcript" in "Session" timeout 5s"#)
    #expect(steps.map(\.command) == [.press(label: "Transcript", within: "Session")])
    #expect(steps.first?.timeout == 5)
    #expect(throws: ScriptError.self) { try parseScript(#"press "Transcript""#) }
}

@Test func accessibilityPressOnlyCountsEnabledActionableMatches() {
    // All candidates have the same label: static text, a disabled button, and two enabled buttons.
    let enabled = ["text", "button", "other"].contains
    let supportsPress = ["disabled", "button", "other"].contains
    #expect(pickPress(["text", "disabled", "button"], isEnabled: enabled, supportsPress: supportsPress) == .found("button"))
    #expect(pickPress(["text", "disabled"], isEnabled: enabled, supportsPress: supportsPress) == .none)
    #expect(pickPress(["text", "disabled", "button", "other"], isEnabled: enabled, supportsPress: supportsPress) == .ambiguous(count: 2))
}
