import Foundation
import Testing
import UITestCore

@Test func parsesVerifiedTypingWithTimeout() throws {
    let step = try #require(parseScript(#"type-verified "Shorten Plan" in "Session Coach" timeout 4s"#).first)
    #expect(step.command == .typeVerified("Shorten Plan", within: "Session Coach"))
    #expect(step.timeout == 4)
}

@Test(arguments: [
    #"type-verified "Shorten Plan""#,
    #"type-verified "" in "Session Coach""#,
    #"type-verified "Shorten Plan" "in" "Session Coach""#,
    #"type-verified "Shorten Plan" in """#,
]) func rejectsMalformedVerifiedTyping(_ script: String) {
    #expect(throws: ScriptError.self) { try parseScript(script) }
}

@Test func sessionCoachAS11VerifiesEveryRequestBeforeSending() throws {
    let scenarios = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios")
    func commands(_ name: String) throws -> [Command] {
        try parseScript(String(contentsOf: scenarios.appendingPathComponent(name), encoding: .utf8)).map(\.command)
    }
    let original = try commands("session-coach-pr3-as11.uitest")
    let verified = try commands("session-coach-pr3-as11-verified-input.uitest")
    let expected = original.map { command in
        if case let .type(text) = command { return Command.typeVerified(text, within: "Session Coach") }
        return command
    }
    #expect(verified == expected)
}
