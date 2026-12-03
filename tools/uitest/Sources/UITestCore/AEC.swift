import Foundation

/// Forward only the supported debug A/B override across the NSWorkspace launch.
public func aecLaunchEnvironment(_ environment: [String: String]) -> [String: String] {
    environment["SCRIBULAR_AEC"] == "0" ? ["SCRIBULAR_AEC": "0"] : [:]
}

public enum AECLogExpectation: String {
    case on, off, aligned

    public static func required(by script: String, cli: Self?) throws -> Self? {
        var declared: Self?
        for line in script.split(whereSeparator: \.isNewline) {
            let fields = line.split(whereSeparator: \.isWhitespace)
            guard fields.starts(with: ["#", "expect-aec"]) else { continue }
            guard fields.count == 3, let value = Self(rawValue: String(fields[2])), declared == nil else {
                throw UITestOptionsError("use at most one '# expect-aec on|off|aligned' directive")
            }
            declared = value
        }
        if let declared, let cli, declared != cli {
            throw UITestOptionsError("--expect-aec conflicts with the scenario's required AEC mode")
        }
        return declared ?? cli
    }

    public func failure(in snapshot: Data?, fileID: Int?, since before: HostLLM.LogMark?) -> String? {
        guard let snapshot else { return "app.log missing or unreadable: cannot confirm AEC" }
        let log = HostLLM.currentRun(snapshot, fileID: fileID, since: before)
        let messages = log.split(whereSeparator: \.isNewline).compactMap { line -> Substring? in
            let parts = line.split(separator: " ", maxSplits: 1)
            guard parts.count == 2, parts[1].hasPrefix("INFO [audio] ") else { return nil }
            return parts[1].dropFirst("INFO [audio] ".count)
        }
        switch self {
        case .on, .aligned:
            var onCall = false
            var alignmentFailure: String?
            for message in messages {
                if message.hasPrefix("echo cancellation: ") {
                    onCall = message == "echo cancellation: on (on_call)"
                } else if onCall && message.hasPrefix("echo cancellation stop: ") {
                    let fields = message.split(separator: ",")
                    let marker = " render frames fed="
                    if fields.count > 2, fields[1].hasPrefix(marker),
                       let fed = Int(fields[1].dropFirst(marker.count)), fed > 0 {
                        if self == .on { return nil }
                        let processedMarker = "echo cancellation stop: frames processed="
                        let lateMarker = " render frames late="
                        if fields[0].hasPrefix(processedMarker),
                           let processed = Int(fields[0].dropFirst(processedMarker.count)),
                           processed > 0, fed <= processed,
                           let lateField = fields.first(where: { $0.hasPrefix(lateMarker) }),
                           let late = Int(lateField.dropFirst(lateMarker.count)), late >= 0 {
                            if Double(fed) / Double(processed) >= 0.90,
                               Double(late) / Double(processed) <= 0.01 { return nil }
                            alignmentFailure = "AEC requires at least 90% fed and at most 1% late (processed=\(processed), fed=\(fed), late=\(late))"
                        } else {
                            alignmentFailure = "AEC stop lacks valid processed, fed, or late counters"
                        }
                    }
                    onCall = false
                }
            }
            return alignmentFailure ?? "current run app.log lacks AEC on (on_call) followed by stop with render frames fed > 0"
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
