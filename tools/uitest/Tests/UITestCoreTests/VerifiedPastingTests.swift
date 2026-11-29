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

@Test func sessionCoachAS11VerifiesEveryLiteralRequestBeforeSending() throws {
    let file = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios/session-coach-pr3-as11-literal-input.uitest")
    let commands = try parseScript(String(contentsOf: file, encoding: .utf8)).map(\.command)
    let beforeSend = commands.indices.filter {
        commands[$0] == .click(label: "Send", index: nil, within: "Session Coach")
    }.map { index in
        commands[..<index].last { command in
            if case .play = command { return false }
            return true
        }
    }
    #expect(beforeSend == [
        .pasteVerified("Shorten Plan", within: "Session Coach"),
        .pasteVerified("Include this exact quote: I'm worried about my job if I push back.", within: "Session Coach"),
        .pasteVerified("Use bullet points in Assessment", within: "Session Coach"),
        .pasteVerified("Rewrite the Data, Assessment, and Plan sections in concise bullet points while preserving every fact.", within: "Session Coach"),
    ])
}

@Test func sessionCoachInputSmokeExercisesLiteralRequestsWithoutSubmitting() throws {
    let scenarios = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios")
    let file = scenarios.appendingPathComponent("session-coach-pr3-input-smoke.uitest")
    let commands = try parseScript(String(contentsOf: file, encoding: .utf8)).map(\.command)
    #expect(Array(commands.suffix(3)) == [
        .pasteVerified("Shorten Plan", within: "Session Coach"),
        .pasteVerified("Include this exact quote: I'm worried about my job if I push back.", within: "Session Coach"),
        .quit,
    ])
    #expect(!commands.contains { command in
        if case .click(label: "Send", index: _, within: _) = command { return true }
        return false
    })
}
