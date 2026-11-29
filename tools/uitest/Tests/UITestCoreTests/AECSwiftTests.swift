import Testing
import UITestCore

@Test func forwardsOnlyTheAecOffOverride() {
    #expect(aecLaunchEnvironment(["SCRIBULAR_AEC": "0", "OTHER": "test"]) == ["SCRIBULAR_AEC": "0"])
    #expect(aecLaunchEnvironment(["SCRIBULAR_AEC": "1"]).isEmpty)
    #expect(aecLaunchEnvironment([:]).isEmpty)
}
