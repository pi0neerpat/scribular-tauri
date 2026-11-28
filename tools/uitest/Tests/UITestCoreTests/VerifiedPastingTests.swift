import Foundation
import Testing
import UITestCore

@Test func parsesVerifiedPasteWithoutChangingPunctuation() throws {
    let step = try #require(parseScript(#"paste-verified "Include this exact quote: I'm worried." in "Session Coach" timeout 4s"#).first)
    #expect(step.command == .pasteVerified("Include this exact quote: I'm worried.", within: "Session Coach"))
    #expect(step.timeout == 4)
}

@Test func rejectsVerifiedPasteWithoutScope() {
    #expect(throws: ScriptError.self) { try parseScript(#"paste-verified "I'm worried.""#) }
}

@Test func sessionCoachAS11LiteralInputRetainsTheWalkthroughChecks() throws {
    let scenarios = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios")
    func commands(_ name: String) throws -> [Command] {
        try parseScript(String(contentsOf: scenarios.appendingPathComponent(name), encoding: .utf8)).map(\.command)
    }
    let typed = try commands("session-coach-pr3-as11-verified-input.uitest")
    let literal = try commands("session-coach-pr3-as11-literal-input.uitest")
    #expect(literal == typed.map { command in
        if case let .typeVerified(text, scope) = command { return Command.pasteVerified(text, within: scope) }
        return command
    })
}
