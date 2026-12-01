import Foundation
import Testing
@testable import UITestCore

private func commands(in name: String) throws -> [Command] {
    let scenario = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("scenarios/record-w2-\(name).uitest")
    return try parseScript(String(contentsOf: scenario, encoding: .utf8)).map(\.command)
}

@Test func recordThemesReuseTheSelectedCallApp() throws {
    let steps = try commands(in: "as13-themes")
    let picker = Command.pickCallApp("afplay")
    let selected = Command.expect("App: afplay")
    #expect(steps.filter { $0 == picker }.count == 1)
    #expect(steps.filter { $0 == selected }.count == 3)
    #expect(steps.filter { $0 == .expectNot("App: afplay") }.count == 2)
    let firstStop = try #require(steps.firstIndex(of: .click(label: "Stop", index: nil, within: nil)))
    let customize = try #require(steps.firstIndex(of: .click(label: "Customize", index: nil, within: nil)))
    #expect(firstStop < customize)
}

@Test func themeFallbackCopiesTheTranscriptBeforeAndAfterRelaunch() throws {
    let steps = try commands(in: "as14-theme-fallback")
    let copy = Command.click(label: "Copy Transcript", index: nil, within: nil)
    let firstCopy = try #require(steps.firstIndex(of: copy))
    let lastCopy = try #require(steps.lastIndex(of: copy))
    let relaunch = try #require(steps.lastIndex(of: .launchWithEnv(["SCRIBULAR_UITEST_SUMMARY": "unsupported"])))
    #expect(firstCopy < relaunch && relaunch < lastCopy)
    #expect(steps[firstCopy + 1] == .expectClipboardMatches("Client:"))
    #expect(steps[lastCopy + 1] == .expectClipboardMatches("Client:"))
}

@Test func speakerNamesScenarioEnablesSpeakerIdentificationBeforeRecording() throws {
    let steps = try commands(in: "as14-speaker-names")
    let enable = try #require(steps.firstIndex(of: .click(label: "Identify speakers", index: 1, within: nil)))
    let start = try #require(steps.firstIndex(of: .click(label: "Start recording", index: nil, within: nil)))
    let count = try #require(steps.firstIndex(of: .click(label: "2 people", index: nil, within: nil)))
    let confirm = try #require(steps.firstIndex(of: .click(label: "Confirm speakers", index: nil, within: nil)))
    #expect(enable < start && start < count && count < confirm)
}

@Test func coachInterruptionScenarioDismissesTheNoticeWhileRecording() throws {
    let steps = try commands(in: "as14-coach-dismiss")
    let dismiss = Command.click(label: "Dismiss", index: nil, within: nil)
    let index = try #require(steps.firstIndex(of: dismiss))
    let notice = "The note style coach closed because a recording started."
    #expect(steps[..<index].last == .expect(notice))
    #expect(Array(steps.dropFirst(index + 1).prefix(2)) == [.expectNot(notice), .expect("Pause")])
}

@Test func coachOverlapRecordsFixtureSpeechWhileTheCoachIsRunning() throws {
    let steps = try commands(in: "as14-coach-overlap")
    let shortcut = KeyCombo(modifiers: [.ctrl, .option, .cmd], key: "r")
    let send = try #require(steps.firstIndex(of: .click(label: "Send", index: nil, within: "Session Coach")))
    let start = try #require(steps.firstIndex(of: .keyWhileButton(shortcut, label: "Stop", within: "Session Coach")))
    let stop = try #require(steps.firstIndex(of: .key(shortcut)))
    let ready = try #require(steps.firstIndex(of: .expect("Session ready.")))
    let transcript = try #require(steps.firstIndex(of: .press(label: "Transcript", within: "Session")))
    #expect(send < start && start < stop && stop < ready && ready < transcript)
    #expect(steps[start + 1] == .expectStatusItem("Scribular — Recording"))
    #expect(steps[stop + 1] == .expectStatusItem("Scribular"))
    #expect(Array(steps.dropFirst(transcript + 1)) == [
        .expect("Copy Transcript"),
        .expect("Riley offered to draw a map"),
        .expect("ask the librarian about a shelf for spare tools"),
        .quit,
    ])
}

@Test func systemAudioSmokeCompletesOnboardingAndChecksASavedTranscript() throws {
    let steps = try commands(in: "as14-system-audio-smoke")
    let onboarding = try #require(steps.firstIndex(of: .click(label: "Continue", index: nil, within: nil)))
    let picker = try #require(steps.firstIndex(of: .pickCallApp("afplay")))
    let ready = try #require(steps.firstIndex(of: .expect("Session ready.")))
    let transcript = try #require(steps.firstIndex(of: .press(label: "Transcript", within: "Session")))
    #expect(onboarding < picker && picker < ready && ready < transcript)
    #expect(steps.suffix(3) == [.expect("planting herbs along the sunny wall"), .expect("Morgan wrote down the three jobs"), .quit])
}

@Test func backgroundPauseWaitsForScribularBeforePausing() throws {
    let steps = try commands(in: "as14-background-pause")
    let pause = try #require(steps.firstIndex(of: .click(label: "Pause", index: nil, within: nil)))
    let reopen = try #require(steps[..<pause].lastIndex(of: .reopenApp))
    #expect(steps[reopen + 1] == .expectActiveApp("com.app.scribular.tauri"))
    #expect(steps[pause + 1] == .expect("Resume"))
    #expect(steps[pause + 2] == .closeWindow)
    #expect(steps.suffix(4) == [.reopenApp, .expectNot("How many people spoke?"), .expect("Session ready."), .quit])
}
