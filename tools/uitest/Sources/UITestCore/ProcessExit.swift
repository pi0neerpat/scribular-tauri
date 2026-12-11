import Darwin
import Foundation

package func processHasExited(_ pid: pid_t) -> Bool {
    pid > 0 && kill(pid, 0) == -1 && errno == ESRCH
}

extension Process {
    package func waitForExit(until deadline: ContinuousClock.Instant, interrupted: () -> Bool = { false }) -> Bool {
        while isRunning {
            guard ContinuousClock.now < deadline, !interrupted() else { return false }
            Thread.sleep(forTimeInterval: 0.1)
        }
        return true
    }
}
