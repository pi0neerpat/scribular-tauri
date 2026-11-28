import Testing
@testable import UITestCore

@Test func fictionalTextDumpRequiresAnExplicitScope() throws {
    let steps = try parseScript("dump-fictional-text in \"Candidate note\"")
    #expect(steps.map(\.command) == [.dumpFictionalText(within: "Candidate note")])
    for invalid in ["dump-fictional-text", "dump-fictional-text in \"\"", "dump-fictional-text in Transcript"] {
        #expect(throws: ScriptError.self) { try parseScript(invalid) }
    }
}
