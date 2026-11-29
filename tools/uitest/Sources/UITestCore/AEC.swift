/// Forward only the supported debug A/B override across the NSWorkspace launch.
public func aecLaunchEnvironment(_ environment: [String: String]) -> [String: String] {
    environment["SCRIBULAR_AEC"] == "0" ? ["SCRIBULAR_AEC": "0"] : [:]
}
