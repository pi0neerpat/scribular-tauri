import Foundation

public struct IsolatedSessionConfig: Equatable, Sendable {
    public let user: String
    public let password: String
    public let uid: UInt32?
    public let sharedRoot: String
    public let vncHost: String
    public let vncPort: Int

    public init(
        user: String,
        password: String,
        uid: UInt32? = nil,
        sharedRoot: String = "/Users/Shared/scribular-uitest",
        vncHost: String = "127.0.0.1",
        vncPort: Int = 5900
    ) {
        self.user = user
        self.password = password
        self.uid = uid
        self.sharedRoot = sharedRoot
        self.vncHost = vncHost
        self.vncPort = vncPort
    }

    public static func configURL(environment: [String: String], home: URL) -> URL {
        if let override = environment["SCRIBULAR_UITEST_CONFIG"], !override.isEmpty {
            return URL(fileURLWithPath: override)
        }
        return home.appendingPathComponent(".config/scribular-uitest/isolated.env")
    }

    public static func parse(_ content: String) -> IsolatedSessionConfig? {
        var values = [String: String]()
        for rawLine in content.components(separatedBy: .newlines) {
            let trimmed = rawLine.trimmingCharacters(in: .whitespaces)
            if trimmed.isEmpty || trimmed.hasPrefix("#") { continue }
            guard let eq = trimmed.firstIndex(of: "=") else { continue }
            var key = String(trimmed[..<eq]).trimmingCharacters(in: .whitespaces)
            if key.hasPrefix("export ") {
                key = String(key.dropFirst("export ".count)).trimmingCharacters(in: .whitespaces)
            }
            var value = String(trimmed[trimmed.index(after: eq)...]).trimmingCharacters(in: .whitespaces)
            if value.count >= 2,
               (value.hasPrefix("\"") && value.hasSuffix("\"")) || (value.hasPrefix("'") && value.hasSuffix("'")) {
                value = String(value.dropFirst().dropLast())
            }
            values[key] = value
        }
        guard let user = values["UITEST_USER"], !user.isEmpty,
              let password = values["UITEST_PASSWORD"], !password.isEmpty else { return nil }
        let uid = values["UITEST_UID"].flatMap { UInt32($0) }
        let sharedRoot = values["UITEST_SHARED_DIR"].flatMap { $0.isEmpty ? nil : $0 } ?? "/Users/Shared/scribular-uitest"
        let vncHost = values["UITEST_VNC_HOST"].flatMap { $0.isEmpty ? nil : $0 } ?? "127.0.0.1"
        let vncPort = values["UITEST_VNC_PORT"].flatMap { Int($0) } ?? 5900
        return IsolatedSessionConfig(user: user, password: password, uid: uid, sharedRoot: sharedRoot, vncHost: vncHost, vncPort: vncPort)
    }

    public static func shouldIsolate(environment: [String: String], currentUID: UInt32, targetUID: UInt32) -> Bool {
        if environment["SCRIBULAR_UITEST_LOCAL"] == "1" { return false }
        return currentUID != targetUID
    }
}

/// Unique file paths referenced by scenario steps (play, drop-file, type-file-path, paste-file-path).
public func referencedFixturePaths(in steps: [Step]) -> [String] {
    var seen = Set<String>()
    var result = [String]()
    for step in steps {
        let path: String?
        switch step.command {
        case .play(let value, _), .dropFile(let value, _), .typeFilePath(let value), .pasteFilePath(let value):
            path = value
        default:
            path = nil
        }
        if let path, seen.insert(path).inserted {
            result.append(path)
        }
    }
    return result
}

/// Rewrites CLI arguments for the staged inner uitest scenario invocation.
public func isolatedRunArguments(
    original: [String],
    stagedScript: String,
    stagedApp: String,
    stagedRecordingsDir: String?
) -> [String] {
    var output = [stagedScript]
    var sawApp = false
    var sawRecord = false
    var sawRecordDir = false
    var index = 1
    while index < original.count {
        let flag = original[index]
        if flag == "--no-trust" {
            output.append(flag)
            index += 1
            continue
        }
        guard index + 1 < original.count else {
            output.append(flag)
            index += 1
            continue
        }
        let value = original[index + 1]
        switch flag {
        case "--app":
            output.append(contentsOf: ["--app", stagedApp])
            sawApp = true
        case "--record":
            output.append(contentsOf: ["--record", value])
            sawRecord = true
        case "--record-dir":
            if let stagedRecordingsDir {
                output.append(contentsOf: ["--record-dir", stagedRecordingsDir])
            } else {
                output.append(contentsOf: ["--record-dir", value])
            }
            sawRecordDir = true
        default:
            output.append(contentsOf: [flag, value])
        }
        index += 2
    }
    if !sawApp { output.append(contentsOf: ["--app", stagedApp]) }
    if sawRecord, !sawRecordDir, let stagedRecordingsDir {
        output.append(contentsOf: ["--record-dir", stagedRecordingsDir])
    }
    return output
}

/// Rewrites CLI arguments for the staged inner `uitest doctor` invocation.
public func isolatedDoctorArguments(original: [String], stagedApp: String?) -> [String] {
    var output = ["doctor"]
    var index = 0
    while index < original.count {
        let flag = original[index]
        if flag == "--app", index + 1 < original.count {
            output.append(contentsOf: ["--app", stagedApp ?? original[index + 1]])
            index += 2
        } else {
            output.append(flag)
            index += 1
        }
    }
    return output
}

/// Builds the environment passed into the isolated Aqua session (never forwards TMUX).
public func isolatedEnvironment(
    caller: [String: String],
    password: String,
    displayAppPath: String? = nil
) -> [String: String] {
    var env = [String: String]()
    env["SCRIBULAR_UITEST_LOCAL"] = "1"
    let forwardedKeys = [
        "SCRIBULAR_SKIP_LICENSE",
        "SCRIBULAR_AEC",
        "SCRIBULAR_LLM_URL",
        "UITEST_NO_STORED_PASSWORD",
        "UITEST_MIC_FIXTURE",
        "UITEST_SHARED_LOCK_PATH",
        "TERM_PROGRAM",
    ]
    for key in forwardedKeys {
        if let value = caller[key] { env[key] = value }
    }
    if let explicit = caller["UITEST_KEYCHAIN_PASSWORD"], !explicit.isEmpty {
        env["UITEST_KEYCHAIN_PASSWORD"] = explicit
    } else if caller["UITEST_NO_STORED_PASSWORD"] != "1" {
        env["UITEST_KEYCHAIN_PASSWORD"] = password
    }
    if let displayAppPath {
        env["UITEST_DISPLAY_APP_PATH"] = displayAppPath
    }
    let standardPaths = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"]
    let callerPaths = (caller["PATH"] ?? "").split(separator: ":").map(String.init)
        .filter { !$0.isEmpty && !$0.hasPrefix("/Users/") }
    var merged = [String]()
    for entry in standardPaths + callerPaths where !merged.contains(entry) {
        merged.append(entry)
    }
    env["PATH"] = merged.joined(separator: ":")
    return env
}

public func rewriteIsolatedOutputLine(_ line: String, replacements: [(from: String, to: String)]) -> String {
    var result = line
    for (from, to) in replacements where !from.isEmpty {
        result = result.replacingOccurrences(of: from, with: to)
    }
    return result
}

public func posixShellQuote(_ value: String) -> String {
    "'" + value.replacingOccurrences(of: "'", with: "'\\''") + "'"
}
