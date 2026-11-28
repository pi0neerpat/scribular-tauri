import Foundation
import Testing
@testable import UITestCore

@Test func parsesOwnedBackgroundFixtureCommands() throws {
    let steps = try parseScript("inspect-fixture-background\nquit\nhide-fixture-background")
    #expect(steps.map(\.command) == [.fixtureBackground(hide: false), .quit, .fixtureBackground(hide: true)])
    #expect(throws: ScriptError.self) { try parseScript(#"hide-fixture-background "../other.png""#) }
}

@Test func parsesTypeFilePath() throws {
    #expect(try parseScript(#"type-file-path "fixtures/my picture.png""#).first?.command == .typeFilePath("fixtures/my picture.png"))
    #expect(throws: ScriptError.self) { try parseScript(#"type-file-path """#) }
}

@Test func parsesThemeFailureScenarios() throws {
    let scenarios = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios")
    for name in ["theme-pr3-as10-save-failure", "theme-pr3-as12-missing-picture"] {
        let script = try String(contentsOf: scenarios.appendingPathComponent(name + ".uitest"), encoding: .utf8)
        #expect(try parseScript(script).last?.command == .quit)
    }
}

@Test func findsOnlyOneRegularOwnedBackground() throws {
    let fm = FileManager.default
    let dir = fm.temporaryDirectory.resolvingSymlinksInPath().appendingPathComponent(UUID().uuidString)
    try fm.createDirectory(at: dir, withIntermediateDirectories: true)
    defer { try? fm.removeItem(at: dir) }
    let picture = dir.appendingPathComponent("owned-id.png")
    try Data([0]).write(to: picture)
    try fm.createSymbolicLink(at: dir.appendingPathComponent("linked-id.png"), withDestinationURL: picture)
    try Data().write(to: dir.appendingPathComponent("not-an-owned-id!.png"))
    let found = try soleOwnedBackground(in: dir)
    #expect(found?.lastPathComponent == picture.lastPathComponent)
    try Data().write(to: dir.appendingPathComponent("second.jpg"))
    #expect(try soleOwnedBackground(in: dir) == nil)
}
