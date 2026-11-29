import Foundation
import Testing
import UITestCore

@Test func sessionCoachOverlapRequiresFixtureTranscriptAfterStop() throws {
    let tools = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    let scenario = tools.appendingPathComponent("scenarios/session-coach-pr3-as11-overlap.uitest")
    let commands = try parseScript(String(contentsOf: scenario, encoding: .utf8)).map(\.command)
    let shortcut = KeyCombo(modifiers: [.ctrl, .option, .cmd], key: "r")
    let start = try #require(commands.firstIndex(of: .keyWhileButton(shortcut, label: "Stop", within: "Session Coach")))
    #expect(commands.prefix(start).last == .click(label: "Send", index: nil, within: "Session Coach"))
    #expect(commands.dropFirst(start + 1).first == .expectStatusItem("Scribular — Recording"))
    let stop = try #require(commands.dropFirst(start + 1).firstIndex(of: .key(shortcut)))
    let transcript = try #require(commands.dropFirst(stop + 1).firstIndex(of: .click(label: "Transcript", index: nil, within: "Session")))
    #expect(commands.dropFirst(transcript + 1).first == .expect("neighborhood"))
}
