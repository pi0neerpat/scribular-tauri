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
