import Foundation
import Testing
@testable import UITestCore

@Test func themeFallbackScenarioWaitsBeforeHidingPicture() throws {
    let scenario = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios/theme-pr3-as12-read-only-fallback.uitest")
    let commands = try parseScript(String(contentsOf: scenario, encoding: .utf8)).map(\.command)
    let quit = try #require(commands.firstIndex(of: .quit))
    #expect(Array(commands.dropFirst(quit).prefix(4)) == [
        .quit,
        .waitForAppExit,
        .fixtureBackground(hide: true),
        .launchWithEnv(["SCRIBULAR_UITEST_LICENSE": "lapsed"]),
    ])
}
