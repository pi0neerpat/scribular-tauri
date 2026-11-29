import Foundation

/// Forward only the supported debug A/B override across the NSWorkspace launch.
public func aecLaunchEnvironment(_ environment: [String: String]) -> [String: String] {
    environment["SCRIBULAR_AEC"] == "0" ? ["SCRIBULAR_AEC": "0"] : [:]
}

public enum AECLogExpectation: String {
    case on, off

    public func failure(in snapshot: Data?, fileID: Int?, since before: HostLLM.LogMark?) -> String? {
        guard let snapshot else { return "app.log missing or unreadable: cannot confirm AEC" }
        let log = HostLLM.currentRun(snapshot, fileID: fileID, since: before)
        let messages = log.split(whereSeparator: \.isNewline).compactMap { line -> Substring? in
            let parts = line.split(separator: " ", maxSplits: 1)
            guard parts.count == 2, parts[1].hasPrefix("INFO [audio] ") else { return nil }
            return parts[1].dropFirst("INFO [audio] ".count)
        }
        switch self {
        case .on:
            var onCall = false
            for message in messages {
                if message.hasPrefix("echo cancellation: ") {
                    onCall = message == "echo cancellation: on (on_call)"
                } else if onCall && message.hasPrefix("echo cancellation stop: ") {
                    let fields = message.split(separator: ",")
                    let marker = " render frames fed="
                    if fields.count > 2, fields[1].hasPrefix(marker),
                       let fed = Int(fields[1].dropFirst(marker.count)), fed > 0 { return nil }
                    onCall = false
                }
            }
            return "current run app.log lacks AEC on (on_call) followed by stop with render frames fed > 0"
        case .off:
            for reason in ["in_room", "disabled_by_env"] {
                if !messages.contains("echo cancellation: off (\(reason))"[...]) {
                    return "current run app.log lacks AEC off (\(reason))"
                }
            }
            return nil
        }
    }
}
