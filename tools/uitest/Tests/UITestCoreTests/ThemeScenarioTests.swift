import Foundation
import Testing
@testable import UITestCore

@Test func liveThemeScenarioChangesPresetDuringRealAppAudio() throws {
    let scenario = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios/theme-pr3-as9-as12-live-recording.uitest")
    let commands = try parseScript(String(contentsOf: scenario, encoding: .utf8)).map(\.command)
    #expect(commands.first == .launchWithEnv([
        "SCRIBULAR_UITEST_SUMMARY": "unsupported",
        "SCRIBULAR_UITEST_SLOW_AUDIO_LIST": "1",
    ]))
    let picker = try #require(commands.firstIndex(of: .pickCallApp("afplay")))
    let start = try #require(commands.firstIndex(of: .click(label: "Start recording", index: nil, within: nil)))
    let change = try #require(commands.firstIndex(of: .click(label: "Sage", index: nil, within: "Theme")))
    let stop = try #require(commands.firstIndex(of: .click(label: "Stop", index: nil, within: nil)))
    #expect(picker < start && start < change && change < stop)
    let phrase = Command.expect("seed packets")
    let saved = try #require(commands.firstIndex(of: phrase))
    let exited = try #require(commands.firstIndex(of: .waitForAppExit))
    let quit = try #require(commands[..<exited].lastIndex(of: .quit))
    let relaunched = try #require(commands.lastIndex(of: .launchWithEnv(["SCRIBULAR_UITEST_SUMMARY": "unsupported"])))
    let retained = try #require(commands.lastIndex(of: phrase))
    #expect(stop < saved && saved < quit && quit < exited && exited < relaunched && relaunched < retained)
}
