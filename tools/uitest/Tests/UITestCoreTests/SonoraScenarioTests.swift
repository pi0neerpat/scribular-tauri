import Foundation
import Testing
@testable import UITestCore

@Test func sonoraScenariosRequireTheCallAppSelectionBeforeCapture() throws {
    let scenarios = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios")
    for name in ["sonora-aec-on-call", "sonora-aec-modes", "sonora-aec-on-call-ax-stop"] {
        let script = scenarios.appendingPathComponent("\(name).uitest")
        let commands = try parseScript(String(contentsOf: script, encoding: .utf8)).map(\.command)
        let select = try #require(commands.firstIndex(of: .press(label: "afplay", within: "Choose a call app")))
        let selected = try #require(commands.firstIndex(of: .expect("App: afplay")))
        let fixture = try #require(commands.firstIndex(of: .play(
            path: "tools/uitest/fixtures/keyboard-pr3-synthetic-speech.m4a", loop: false
        )))
        let start = try #require(commands.lastIndex(of: .click(label: "Start recording", index: nil, within: nil)))
        #expect(select < selected && selected < fixture && fixture < start)
    }
}
