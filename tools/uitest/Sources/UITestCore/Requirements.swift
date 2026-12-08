import CryptoKit
import Foundation

/// A scenario precondition declared with `requires <name>` before the first step.
/// uitest checks each one before launching; an unmet one reports SKIPPED (exit 0) with its reason.
public enum Requirement: String, CaseIterable, Equatable {
    /// The app under test is a release bundle (not under `<target>/debug/bundle/`).
    case releaseBuild = "release-build"
    /// Summaries and Session Coach run on-device: uitest sends no `SCRIBULAR_LLM_URL`.
    case onDeviceLLM = "on-device-llm"
    /// The operator has verified that playback reaches the default microphone.
    case micFixture = "mic-fixture"
    /// The runner's model cache holds the verified speaker recognition model.
    case speakerModel = "speaker-model"
}

public struct RequirementContext: Equatable {
    public var appPath: String
    /// The remote LLM URL uitest passes to the app, or nil when it runs on-device.
    public var llmURL: String?
    public var micFixtureReady: Bool
    public var modelCache: URL

    public init(appPath: String, llmURL: String?, micFixtureReady: Bool = false,
                modelCache: URL = modelCacheDirectory(in: FileManager.default.homeDirectoryForCurrentUser)) {
        self.appPath = appPath
        self.llmURL = llmURL
        self.micFixtureReady = micFixtureReady
        self.modelCache = modelCache
    }
}

/// Marker compiled into the app binary only under `#[cfg(debug_assertions)]` (`src-tauri/src/lib.rs`).
private let debugBuildMarker = Data("SCRIBULAR_UITEST_UNAVAILABLE_HOTKEY".utf8)

/// True for a debug bundle: either located under `<target>/debug/bundle/...` (following symlinks)
/// or whose bundle executable contains the debug-only build marker.
public func isDebugBundle(_ appPath: String) -> Bool {
    let url = URL(fileURLWithPath: appPath).resolvingSymlinksInPath().standardizedFileURL
    let parts = url.pathComponents
    if zip(parts, parts.dropFirst()).contains(where: { $0 == "debug" && $1 == "bundle" }) {
        return true
    }
    let executableURL = Bundle(url: url)?.executableURL ?? url.appendingPathComponent("Contents/MacOS/scribular")
    guard let data = try? Data(contentsOf: executableURL, options: .mappedIfSafe) else { return false }
    return data.range(of: debugBuildMarker) != nil
}

/// Why `requirement` is unmet in `context`, or nil when it holds.
public func unmetReason(_ requirement: Requirement, context: RequirementContext) -> String? {
    switch requirement {
    case .releaseBuild:
        guard isDebugBundle(context.appPath) else { return nil }
        return "the app under test is a debug bundle (\(context.appPath)); build a release bundle with `npm run tauri -- build --bundles app` and pass it with --app"
    case .onDeviceLLM:
        guard let url = context.llmURL else { return nil }
        return "Session Coach refuses a remote LLM and uitest would pass SCRIBULAR_LLM_URL=\(HostLLM.redacted(url)); rerun with SCRIBULAR_LLM_URL= to force on-device"
    case .micFixture:
        guard !context.micFixtureReady else { return nil }
        return "fixture playback must reach the default microphone; verify the audio route, then rerun with UITEST_MIC_FIXTURE=1"
    case .speakerModel:
        // Match the speaker model in src-tauri/src/models/manifest.rs.
        let model = context.modelCache.appendingPathComponent("3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx")
        if let data = try? Data(contentsOf: model, options: .mappedIfSafe), data.count == 28_281_164,
           SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined() ==
               "aa3cfc16963a10586a9393f5035d6d6b57e98d358b347f80c2a30bf4f00ceba2" {
            return nil
        }
        return "missing or invalid speaker model at \(model.path); download it in Settings > Recording as the runner user, then rerun"
    }
}

/// The `SKIPPED ...` line for the first unmet requirement, or nil when every requirement holds.
public func skipLine(_ requirements: [Requirement], context: RequirementContext) -> String? {
    for requirement in requirements {
        if let reason = unmetReason(requirement, context: context) {
            return "SKIPPED requires \(requirement.rawValue): \(reason)"
        }
    }
    return nil
}

/// The `requires` lines of a script, in order. `parseScript` validates them.
public func parseRequirements(_ text: String) throws(ScriptError) -> [Requirement] {
    var result = [Requirement]()
    for (offset, rawLine) in text.components(separatedBy: .newlines).enumerated() {
        guard let requirement = try requirementLine(rawLine, line: offset + 1) else { continue }
        result.append(requirement)
    }
    return result
}

/// The requirement on this line, nil for any other line.
func requirementLine(_ rawLine: String, line: Int) throws(ScriptError) -> Requirement? {
    let source = rawLine.split(separator: "#", maxSplits: 1, omittingEmptySubsequences: false).first.map(String.init) ?? ""
    let words = source.split(whereSeparator: \.isWhitespace).map(String.init)
    guard words.first == "requires" else { return nil }
    let names = Requirement.allCases.map(\.rawValue).joined(separator: ", ")
    guard words.count == 2, let requirement = Requirement(rawValue: words[1]) else {
        throw ScriptError(line: line, message: "usage: requires <\(names)>")
    }
    return requirement
}
