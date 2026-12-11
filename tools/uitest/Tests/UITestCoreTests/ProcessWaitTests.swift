import Foundation
import Testing
@testable import UITestCore

@Test func processWaitReturnsAtDeadlineWhileChildIsRunning() throws {
    let child = Process()
    child.executableURL = URL(fileURLWithPath: "/bin/cat")
    let input = Pipe()
    child.standardInput = input
    try child.run()
    defer {
        try? input.fileHandleForWriting.close()
        child.waitUntilExit()
    }

    let deadline = ContinuousClock.now.advanced(by: .milliseconds(100))
    #expect(!child.waitForExit(until: deadline))
    #expect(ContinuousClock.now >= deadline)
    #expect(child.isRunning)
    #expect(!child.waitForExit(until: ContinuousClock.now.advanced(by: .seconds(2))) { true })

    try input.fileHandleForWriting.close()
    #expect(child.waitForExit(until: ContinuousClock.now.advanced(by: .seconds(2))))
    #expect(child.terminationStatus == 0)
}
