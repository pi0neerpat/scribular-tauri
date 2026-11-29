import Testing
import UITestCore

@Test func parsesAlertExpectation() throws {
    let step = try #require(parseScript(#"expect-alert "Missing picture" timeout 5s"#).first)
    #expect(step.command == .expectAlert("Missing picture"))
    #expect(step.timeout == 5)
    #expect(throws: ScriptError.self) { try parseScript(#"expect-alert """#) }
}
