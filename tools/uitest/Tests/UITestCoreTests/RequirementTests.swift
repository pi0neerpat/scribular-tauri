import Foundation
import Testing
@testable import UITestCore

private let debugApp = "/Users/x/cargo-target/clone/debug/bundle/macos/Scribular.app"
private let releaseApp = "/Users/x/cargo-target/clone/release/bundle/macos/Scribular.app"

@Test func requiresLinesAreParsedAndNotRun() throws {
    let script = """
    # gate
    requires release-build # only release builds hide Developer
    requires on-device-llm
    launch
    quit
    """
    #expect(try parseRequirements(script) == [.releaseBuild, .onDeviceLLM])
    #expect(try parseScript(script).map(\.command) == [.launch(keepData: false), .quit])
}

@Test func requiresRejectsUnknownMisplacedOrQuotedNames() {
    #expect(throws: ScriptError.self) { try parseScript("requires dock\nlaunch") }
    #expect(throws: ScriptError.self) { try parseScript("requires\nlaunch") }
    #expect(throws: ScriptError.self) { try parseScript("requires release-build on-device-llm\nlaunch") }
    #expect(throws: ScriptError.self) { try parseScript("requires \"release-build\"\nlaunch") }
    #expect(throws: ScriptError.self) { try parseScript("launch\nrequires release-build") }
    #expect(throws: ScriptError.self) { try parseScript("requires release-build") }
}

@Test func detectsDebugBundlesByTargetProfile() {
    #expect(isDebugBundle(debugApp))
    #expect(isDebugBundle("src-tauri/target/debug/bundle/macos/Scribular.app"))
    #expect(!isDebugBundle(releaseApp))
    #expect(!isDebugBundle("/Applications/Scribular.app"))
    #expect(!isDebugBundle("/Users/debug/release/bundle/macos/Scribular.app"))
}

@Test func releaseBuildSkipsOnDebugBundle() throws {
    let line = try #require(skipLine([.releaseBuild], context: RequirementContext(appPath: debugApp, llmURL: nil)))
    #expect(line.hasPrefix("SKIPPED requires release-build: the app under test is a debug bundle"))
    #expect(line.contains("npm run tauri -- build --bundles app"))
    #expect(skipLine([.releaseBuild], context: RequirementContext(appPath: releaseApp, llmURL: nil)) == nil)
}

@Test func onDeviceLLMSkipsWhenUitestSendsARemoteURL() throws {
    let line = try #require(skipLine([.onDeviceLLM], context: RequirementContext(appPath: debugApp, llmURL: HostLLM.url)))
    #expect(line == "SKIPPED requires on-device-llm: Session Coach refuses a remote LLM and uitest would pass SCRIBULAR_LLM_URL=\(HostLLM.url); rerun with SCRIBULAR_LLM_URL= to force on-device")
    #expect(skipLine([.onDeviceLLM], context: RequirementContext(appPath: debugApp, llmURL: nil)) == nil)
    #expect(LLMResolution.override("").url == nil)
}

@Test func firstUnmetRequirementWins() throws {
    let context = RequirementContext(appPath: debugApp, llmURL: HostLLM.url)
    let line = try #require(skipLine([.onDeviceLLM, .releaseBuild], context: context))
    #expect(line.hasPrefix("SKIPPED requires on-device-llm:"))
    #expect(skipLine([], context: context) == nil)
}

@Test func micFixtureRequiresAnExplicitlyVerifiedAudioRoute() throws {
    let unconfigured = RequirementContext(appPath: debugApp, llmURL: nil)
    let line = try #require(skipLine([.micFixture], context: unconfigured))
    #expect(line.hasPrefix("SKIPPED requires mic-fixture:"))
    #expect(line.contains("UITEST_MIC_FIXTURE=1"))
    let ready = RequirementContext(appPath: debugApp, llmURL: nil, micFixtureReady: true)
    #expect(skipLine([.micFixture], context: ready) == nil)
}
