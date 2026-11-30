import Foundation
import Testing
import UITestCore

@Test func forwardsOnlyTheAecOffOverride() {
    #expect(aecLaunchEnvironment(["SCRIBULAR_AEC": "0", "OTHER": "test"]) == ["SCRIBULAR_AEC": "0"])
    #expect(aecLaunchEnvironment(["SCRIBULAR_AEC": "1"]).isEmpty)
    #expect(aecLaunchEnvironment([:]).isEmpty)
}

private let on = "2026-11-29T22:00:00.000Z INFO [audio] echo cancellation: on (on_call)\n"
private let room = "2026-11-29T22:00:00.001Z INFO [audio] echo cancellation: off (in_room)\n"
private let disabled = "2026-11-29T22:00:00.002Z INFO [audio] echo cancellation: off (disabled_by_env)\n"

private func stop(fed: String) -> String {
    "2026-11-29T22:00:01.000Z INFO [audio] echo cancellation stop: frames processed=100, render frames fed=\(fed), render frames dropped=0, passthrough frames=0, average processing time=30 us/frame\n"
}

@Test func aecAlignmentRequiresNinetyPercentFedAndAtMostOnePercentLate() throws {
    let declared = try AECLogExpectation.required(by: "# expect-aec aligned\n", cli: nil)
    let expectation = try #require(declared)
    func failure(fed: Int, late: Int?) -> String? {
        let counters = stop(fed: String(fed))
        let log = on + (late.map {
            counters.replacingOccurrences(of: ", passthrough", with: ", render frames late=\($0), passthrough")
        } ?? counters)
        return expectation.failure(in: Data(log.utf8), fileID: 1, since: nil)
    }
    #expect(failure(fed: 90, late: 1) == nil)
    #expect(failure(fed: 89, late: 0) != nil)
    #expect(failure(fed: 100, late: 2) != nil)
    #expect(failure(fed: 100, late: nil) != nil)
}

@Test func aecOnRequiresMatchingStartAndPositiveStopCount() {
    let expectation = AECLogExpectation.on
    #expect(expectation.failure(in: Data((on + stop(fed: "209")).utf8), fileID: 1, since: nil) == nil)
    for log in [on, stop(fed: "209"), stop(fed: "209") + on, on + room + stop(fed: "209"),
                on + stop(fed: "0"), on + stop(fed: "209oops")] {
        #expect(expectation.failure(in: Data(log.utf8), fileID: 1, since: nil) != nil)
    }
    #expect(expectation.failure(in: nil, fileID: nil, since: nil) != nil)
}

@Test func aecOffRequiresBothReasonsInTheCurrentRun() {
    let expectation = AECLogExpectation.off
    let before = HostLLM.LogMark(fileID: 1, size: room.utf8.count)
    let snapshot = Data((room + disabled).utf8)
    #expect(expectation.failure(in: snapshot, fileID: 1, since: before) != nil)
    #expect(expectation.failure(in: snapshot, fileID: 2, since: before) == nil)
    #expect(expectation.failure(in: snapshot, fileID: 1, since: nil) == nil)
    #expect(expectation.failure(in: Data(room.utf8), fileID: 1, since: nil) != nil)
}

@Test func parsesOnlySupportedAecExpectations() throws {
    #expect(try UITestOptions.parse(["scenario.uitest"]).aecExpectation == nil)
    #expect(try UITestOptions.parse(["scenario.uitest", "--expect-aec", "on"]).aecExpectation == .on)
    #expect(try UITestOptions.parse(["scenario.uitest", "--expect-aec", "off"]).aecExpectation == .off)
    #expect(throws: UITestOptionsError.self) { try UITestOptions.parse(["scenario.uitest", "--expect-aec", "auto"]) }
    #expect(throws: UITestOptionsError.self) { try UITestOptions.parse(["scenario.uitest", "--expect-aec", "on", "--expect-aec", "off"]) }
}

@Test func scenarioAecRequirementCannotBeOmittedOrOverridden() throws {
    let script = "# AS6\n# expect-aec off\nlaunch\nquit\n"
    #expect(try AECLogExpectation.required(by: script, cli: nil) == .off)
    #expect(try AECLogExpectation.required(by: script, cli: .off) == .off)
    #expect(throws: UITestOptionsError.self) { try AECLogExpectation.required(by: script, cli: .on) }
    #expect(throws: UITestOptionsError.self) { try AECLogExpectation.required(by: script + "# expect-aec off\n", cli: nil) }
    #expect(throws: UITestOptionsError.self) { try AECLogExpectation.required(by: "# expect-aec auto\n", cli: nil) }
    #expect(try AECLogExpectation.required(by: "launch\nquit\n", cli: .on) == .on)
    #expect(try AECLogExpectation.required(by: "launch\nquit\n", cli: nil) == nil)
}
