import Foundation
import Testing
import UITestCore

@Test func parsesKeyWhileButtonWithTimeout() throws {
    let step = try #require(parseScript(#"key-while-button ctrl+option+cmd+r "Stop" in "Session Coach" timeout 4s"#).first)
    #expect(step.command == .keyWhileButton(KeyCombo(modifiers: [.ctrl, .option, .cmd], key: "r"),
                                             label: "Stop", within: "Session Coach"))
    #expect(step.timeout == 4)
}

@Test(arguments: [
    #"key-while-button ctrl+r "Stop""#,
    #"key-while-button ctrl+r "" in "Session Coach""#,
    #"key-while-button ctrl+r "Stop" "in" "Session Coach""#,
    #"key-while-button ctrl+r "Stop" in """#,
    #"key-while-button ctrl+ctrl+r "Stop" in "Session Coach""#,
]) func rejectsMalformedConditionalKeys(_ script: String) {
    #expect(throws: ScriptError.self) { try parseScript(script) }
}

@Test func sessionCoachAS11SendsShortcutDuringCoachJob() throws {
    let scenario = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios/session-coach-pr3-as11-literal-input.uitest")
    let commands = try parseScript(String(contentsOf: scenario, encoding: .utf8)).map(\.command)
    let shortcut = KeyCombo(modifiers: [.ctrl, .option, .cmd], key: "r")
    let index = try #require(commands.firstIndex(of: .keyWhileButton(shortcut, label: "Stop", within: "Session Coach")))
    #expect(commands.prefix(index).last == .click(label: "Send", index: nil, within: "Session Coach"))
    #expect(commands.dropFirst(index + 1).first == .expectStatusItem("Scribular — Recording"))
    let stop = try #require(commands.dropFirst(index + 1).firstIndex(of: .key(shortcut)))
    #expect(!commands[index..<stop].contains(.expectNot("Candidate note")))
}
