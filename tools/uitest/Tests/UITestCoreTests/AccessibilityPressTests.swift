import Foundation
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

@Test func unscopedAccessibilityPressParsesLabelAndRetryTimeout() throws {
    let step = try #require(parseScript(#"press-unscoped "Stop" timeout 5s"#).first)
    guard case let .press(label, scope, windowOnly) = step.command else {
        Issue.record("Expected an accessibility press")
        return
    }
    #expect(label == "Stop")
    #expect(scope == nil)
    #expect(!windowOnly)
    #expect(step.timeout == 5)
    #expect(throws: ScriptError.self) { try parseScript(#"press-unscoped "Stop" in "Scribular""#) }
}

@Test func noteStyleDefaultScenarioParsesWindowScopedRecordingControls() throws {
    let scenario = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios/as11-note-style-default.uitest")
    let commands = try parseScript(String(contentsOf: scenario, encoding: .utf8)).map(\.command)
    #expect(commands.contains(.press(label: "Start recording", within: "Scribular", windowOnly: true)))
    #expect(commands.contains(.press(label: "Stop", within: "Scribular", windowOnly: true)))
}
