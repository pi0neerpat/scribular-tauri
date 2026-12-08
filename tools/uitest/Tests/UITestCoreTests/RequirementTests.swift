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

@Test func speakerModelRequirementIsParsedAndNotRun() throws {
    let script = "requires speaker-model\nlaunch\nquit"
    #expect(try parseRequirements(script) == [.speakerModel])
    #expect(try parseScript(script).map(\.command) == [.launch(keepData: false), .quit])
}

@Test func speakerModelRequiresVerifiedContentsInTheRunnerCache() throws {
    let cache = FileManager.default.temporaryDirectory.appendingPathComponent("uitest-req-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: cache, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: cache) }
    let context = RequirementContext(appPath: debugApp, llmURL: nil, modelCache: cache)
    let missing = try #require(skipLine([.speakerModel], context: context))
    #expect(missing.hasPrefix("SKIPPED requires speaker-model:"))
    #expect(missing.contains("Settings > Recording"))

    let model = cache.appendingPathComponent("3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx")
    try Data(count: 28_281_164).write(to: model)
    #expect(skipLine([.speakerModel], context: context) == missing)
}

@Test func detectsCopiedAndSymlinkedDebugBundles() throws {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent("uitest-req-\(UUID().uuidString)", isDirectory: true)
    defer { try? FileManager.default.removeItem(at: root) }

    // A debug bundle copied outside debug/bundle is still detected via its debug-only binary marker.
    let copiedDebug = root.appendingPathComponent("Applications/Scribular.app", isDirectory: true)
    let copiedExec = copiedDebug.appendingPathComponent("Contents/MacOS/scribular")
    try FileManager.default.createDirectory(at: copiedExec.deletingLastPathComponent(), withIntermediateDirectories: true)
    try Data("stub SCRIBULAR_UITEST_UNAVAILABLE_HOTKEY binary".utf8).write(to: copiedExec)
    #expect(isDebugBundle(copiedDebug.path))

    // A release bundle outside debug/bundle without the debug marker is allowed.
    let releaseBundle = root.appendingPathComponent("Release/Scribular.app", isDirectory: true)
    let releaseExec = releaseBundle.appendingPathComponent("Contents/MacOS/scribular")
    try FileManager.default.createDirectory(at: releaseExec.deletingLastPathComponent(), withIntermediateDirectories: true)
    try Data("stub release binary".utf8).write(to: releaseExec)
    #expect(!isDebugBundle(releaseBundle.path))

    // A symlink outside debug/bundle pointing into debug/bundle is still detected as debug.
    let targetDebug = root.appendingPathComponent("target/debug/bundle/macos/Scribular.app", isDirectory: true)
    try FileManager.default.createDirectory(at: targetDebug, withIntermediateDirectories: true)
    let symlinkApp = root.appendingPathComponent("LinkedScribular.app")
    try FileManager.default.createSymbolicLink(at: symlinkApp, withDestinationURL: targetDebug)
    #expect(isDebugBundle(symlinkApp.path))
}
