import Testing
import UITestCore

@Test func licenseChecksOverrideTheSkipForAFreshLaunch() throws {
    let steps = try parseScript("launch\nquit\nlaunch-with-license-checks\nquit\nlaunch")
    #expect(steps.map(\.command) == [
        .launch(keepData: false), .quit,
        .launchWithEnv(["SCRIBULAR_SKIP_LICENSE": "0"]), .quit,
        .launch(keepData: false),
    ])
    #expect(throws: ScriptError.self) { try parseScript("launch\nlaunch-with-license-checks") }
    #expect(throws: ScriptError.self) { try parseScript("launch-with-license-checks --keep-data") }
}

@Test func licenseChecksLaunchAcceptsATimeout() throws {
    let steps = try parseScript("launch\nquit\nlaunch-with-license-checks timeout 30s")
    #expect(steps.last?.command == .launchWithEnv(["SCRIBULAR_SKIP_LICENSE": "0"]))
    #expect(steps.last?.timeout == 30)
}
