import Darwin
import Dispatch
import Foundation
import UITestCore

struct IsolatedRunner {
    let config: IsolatedSessionConfig
    let targetUID: UInt32
    let targetGID: UInt32
    let targetHome: URL

    static func resolve() -> IsolatedRunner? {
        let env = ProcessInfo.processInfo.environment
        let configURL = IsolatedSessionConfig.configURL(
            environment: env,
            home: FileManager.default.homeDirectoryForCurrentUser
        )
        guard let content = try? String(contentsOf: configURL, encoding: .utf8),
              let config = IsolatedSessionConfig.parse(content) else { return nil }
        guard let pwd = getpwnam(config.user) else {
            fputs("isolated uitest error: user '\(config.user)' does not exist\n", stderr)
            return nil
        }
        let uid = config.uid ?? pwd.pointee.pw_uid
        let gid = pwd.pointee.pw_gid
        let home = URL(fileURLWithPath: String(cString: pwd.pointee.pw_dir), isDirectory: true)
        guard IsolatedSessionConfig.shouldIsolate(environment: env, currentUID: getuid(), targetUID: uid) else {
            return nil
        }
        return IsolatedRunner(config: config, targetUID: uid, targetGID: gid, targetHome: home)
    }

    func runDoctor(args: [String], requestedAppPath: String?) -> Int32 {
        // executeInner kills Terminal; serialize with scenario runs on the same home lock.
        let callerLock: RunLock
        do {
            callerLock = try RunLock.acquire(timeout: 1800, label: "30m", url: RunLock.homeLockURL())
        } catch {
            print(error.localizedDescription)
            return 2
        }
        defer { _ = callerLock }
        let runRoot = makeRunRoot()
        defer { cleanupRunRoot(runRoot) }
        do {
            try prepareBaseRoot()
            let stagedBin = try stageExecutable(into: runRoot)
            var stagedApp: String?
            if let requestedAppPath, FileManager.default.fileExists(atPath: requestedAppPath) {
                let appURL = URL(fileURLWithPath: requestedAppPath)
                let dst = runRoot.appendingPathComponent(appURL.lastPathComponent)
                try copyCoW(from: appURL, to: dst)
                stagedApp = dst.path
            }
            let innerArgs = isolatedDoctorArguments(original: args, stagedApp: stagedApp)
            let env = isolatedEnvironment(
                caller: ProcessInfo.processInfo.environment,
                password: config.password,
                displayAppPath: requestedAppPath
            )
            let scriptURL = try writeWrapperScript(in: runRoot, cwd: runRoot, executable: stagedBin, args: innerArgs, env: env)
            try chownToTarget(runRoot)
            try ensureSessionReady(stagedBin: stagedBin)
            let replacements = stagedApp.map { [(from: $0, to: requestedAppPath ?? $0)] } ?? []
            return executeInner(script: scriptURL, replacements: replacements)
        } catch {
            print("preflight error: \(error.localizedDescription)")
            return 2
        }
    }

    func runScenario(
        args: [String],
        cli: UITestOptions,
        steps: [Step],
        appPath: URL,
        recordingsBase: URL
    ) -> Int32 {
        guard FileManager.default.fileExists(atPath: appPath.path) else {
            print("preflight error: build first: APPLE_SIGNING_IDENTITY=\"Scribular Local Dev\" npm run tauri -- build --bundles app")
            return 2
        }
        // Hold the caller's home lock first (fixed order: caller home → target home → shared lock)
        // so isolated runs serialize cleanly with local (`SCRIBULAR_UITEST_LOCAL=1`) and older-worktree admin runs.
        let callerLock: RunLock
        do {
            callerLock = try RunLock.acquire(timeout: cli.lockTimeout, label: cli.lockTimeoutLabel, url: RunLock.homeLockURL())
        } catch {
            print(error.localizedDescription)
            return 2
        }
        defer { _ = callerLock }

        let callerCwd = URL(fileURLWithPath: FileManager.default.currentDirectoryPath, isDirectory: true).standardizedFileURL
        let checkoutName = callerCwd.lastPathComponent
        let runRoot = makeRunRoot()
        let stagedCheckout = runRoot.appendingPathComponent(checkoutName, isDirectory: true)
        let stagedRecordingsDir = cli.recordingName != nil ? runRoot.appendingPathComponent("recordings", isDirectory: true) : nil
        defer { cleanupRunRoot(runRoot) }

        do {
            try prepareBaseRoot()
            try FileManager.default.createDirectory(at: stagedCheckout, withIntermediateDirectories: true)
            if let stagedRecordingsDir {
                try FileManager.default.createDirectory(at: stagedRecordingsDir, withIntermediateDirectories: true)
            }
            let stagedBin = try stageExecutable(into: runRoot)
            let stagedApp = runRoot.appendingPathComponent(appPath.lastPathComponent)
            try copyCoW(from: appPath, to: stagedApp)

            let trustSource = resolveTrustScript(callerCwd: callerCwd)
            if FileManager.default.fileExists(atPath: trustSource.path) {
                let trustDest = stagedCheckout.appendingPathComponent("tools/uitest/trust-build.sh")
                try FileManager.default.createDirectory(at: trustDest.deletingLastPathComponent(), withIntermediateDirectories: true)
                try copyCoW(from: trustSource, to: trustDest)
            }

            let stagedScript = try stageInputFile(
                path: cli.scriptPath,
                callerCwd: callerCwd,
                stagedCheckout: stagedCheckout,
                fallbackDir: runRoot.appendingPathComponent("scenarios", isDirectory: true)
            )
            for fixture in referencedFixturePaths(in: steps) {
                let resolved = fixture.hasPrefix("/")
                    ? URL(fileURLWithPath: fixture).standardizedFileURL
                    : callerCwd.appendingPathComponent(fixture).standardizedFileURL
                if FileManager.default.fileExists(atPath: resolved.path) {
                    _ = try stageInputFile(
                        path: fixture,
                        callerCwd: callerCwd,
                        stagedCheckout: stagedCheckout,
                        fallbackDir: runRoot.appendingPathComponent("fixtures", isDirectory: true)
                    )
                }
            }

            let innerArgs = isolatedRunArguments(
                original: args,
                stagedScript: stagedScript,
                stagedApp: stagedApp.path,
                stagedRecordingsDir: stagedRecordingsDir?.path
            )
            var env = isolatedEnvironment(caller: ProcessInfo.processInfo.environment, password: config.password)
            if env["UITEST_SHARED_LOCK_PATH"] == nil {
                env["UITEST_SHARED_LOCK_PATH"] = URL(fileURLWithPath: config.sharedRoot, isDirectory: true)
                    .appendingPathComponent("uitest.lock").path
            }
            let scriptURL = try writeWrapperScript(in: runRoot, cwd: stagedCheckout, executable: stagedBin, args: innerArgs, env: env)
            try chownToTarget(runRoot)
            syncModelCacheIfNeeded()
            try ensureSessionReady(stagedBin: stagedBin)

            var replacements: [(from: String, to: String)] = []
            if let stagedRecordingsDir {
                replacements.append((from: stagedRecordingsDir.path, to: recordingsBase.path))
            }
            replacements.append((from: stagedApp.path, to: appPath.path))
            replacements.append((from: stagedCheckout.path, to: callerCwd.path))

            let status = executeInner(script: scriptURL, replacements: replacements)

            syncOutputs(
                stagedRuns: stagedCheckout.appendingPathComponent("runs", isDirectory: true),
                callerRuns: callerCwd.appendingPathComponent("runs", isDirectory: true),
                stagedRecordings: stagedRecordingsDir,
                callerRecordings: recordingsBase
            )
            return status
        } catch {
            print("preflight error: \(error.localizedDescription)")
            return 2
        }
    }

    // MARK: - Staging & Session Lifecycle

    private func makeRunRoot() -> URL {
        let shortID = String(UUID().uuidString.prefix(8)).lowercased()
        return URL(fileURLWithPath: config.sharedRoot, isDirectory: true)
            .appendingPathComponent("run-\(getpid())-\(shortID)", isDirectory: true)
    }

    private func prepareBaseRoot() throws {
        let base = URL(fileURLWithPath: config.sharedRoot, isDirectory: true)
        try FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        _ = chmod(base.path, 0o1777)
        reapStaleStagingDirs(in: base)
    }

    private func reapStaleStagingDirs(in base: URL) {
        let fm = FileManager.default
        guard let entries = try? fm.contentsOfDirectory(at: base, includingPropertiesForKeys: nil) else { return }
        for entry in entries {
            let name = entry.lastPathComponent
            guard name.hasPrefix("run-") else { continue }
            let parts = name.split(separator: "-")
            guard parts.count >= 2, let pid = Int32(parts[1]), pid != getpid() else { continue }
            if kill(pid, 0) == -1 && errno == ESRCH {
                _ = runTool("/usr/bin/sudo", ["-n", "/bin/rm", "-rf", entry.path])
            }
        }
    }

    private func stageExecutable(into runRoot: URL) throws -> URL {
        try FileManager.default.createDirectory(at: runRoot, withIntermediateDirectories: true)
        let currentBin = URL(fileURLWithPath: CommandLine.arguments[0]).resolvingSymlinksInPath().standardizedFileURL
        let dest = runRoot.appendingPathComponent("uitest")
        try copyCoW(from: currentBin, to: dest)
        return dest
    }

    private func stageInputFile(path: String, callerCwd: URL, stagedCheckout: URL, fallbackDir: URL) throws -> String {
        let source = path.hasPrefix("/")
            ? URL(fileURLWithPath: path).standardizedFileURL
            : callerCwd.appendingPathComponent(path).standardizedFileURL
        let cwdPrefix = callerCwd.path.hasSuffix("/") ? callerCwd.path : callerCwd.path + "/"
        if source.path.hasPrefix(cwdPrefix) {
            let relative = String(source.path.dropFirst(cwdPrefix.count))
            let dest = stagedCheckout.appendingPathComponent(relative)
            try FileManager.default.createDirectory(at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
            if !FileManager.default.fileExists(atPath: dest.path) {
                try copyCoW(from: source, to: dest)
            }
            return relative
        }
        try FileManager.default.createDirectory(at: fallbackDir, withIntermediateDirectories: true)
        let dest = fallbackDir.appendingPathComponent(source.lastPathComponent)
        if !FileManager.default.fileExists(atPath: dest.path) {
            try copyCoW(from: source, to: dest)
        }
        return dest.path
    }

    private func resolveTrustScript(callerCwd: URL) -> URL {
        let local = callerCwd.appendingPathComponent("tools/uitest/trust-build.sh")
        if FileManager.default.fileExists(atPath: local.path) { return local }
        return URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("trust-build.sh")
    }

    private func resolveBootScript() -> URL {
        let local = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
            .appendingPathComponent("tools/uitest/scripts/boot-aqua-session.py")
        if FileManager.default.fileExists(atPath: local.path) { return local }
        return URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("scripts/boot-aqua-session.py")
    }

    private func copyCoW(from source: URL, to dest: URL) throws {
        let status = runTool("/bin/cp", ["-cR", source.path, dest.path])
        if status == 0 { return }
        let fallback = runTool("/bin/cp", ["-R", source.path, dest.path])
        guard fallback == 0 else {
            throw NSError(domain: "uitest.isolated", code: Int(fallback),
                          userInfo: [NSLocalizedDescriptionKey: "failed to stage \(source.path)"])
        }
    }

    private func chownToTarget(_ url: URL) throws {
        let status = runTool("/usr/bin/sudo", ["-n", "/usr/sbin/chown", "-R", "\(targetUID):\(targetGID)", url.path])
        guard status == 0 else {
            throw NSError(domain: "uitest.isolated", code: Int(status),
                          userInfo: [NSLocalizedDescriptionKey: "sudo chown failed for \(url.path); ensure passwordless sudo is configured"])
        }
    }

    private func cleanupRunRoot(_ runRoot: URL) {
        _ = runTool("/usr/bin/sudo", ["-n", "/bin/rm", "-rf", runRoot.path])
    }

    private func syncModelCacheIfNeeded() {
        let callerModels = modelCacheDirectory(in: FileManager.default.homeDirectoryForCurrentUser)
        guard let entries = try? FileManager.default.contentsOfDirectory(at: callerModels, includingPropertiesForKeys: nil),
              !entries.isEmpty else { return }
        let targetModels = modelCacheDirectory(in: targetHome)
        _ = runTool("/usr/bin/sudo", ["-n", "/bin/mkdir", "-p", targetModels.path])
        var copiedAny = false
        for entry in entries {
            let dest = targetModels.appendingPathComponent(entry.lastPathComponent)
            if runTool("/usr/bin/sudo", ["-n", "/bin/test", "-e", dest.path]) != 0 {
                if runTool("/usr/bin/sudo", ["-n", "/bin/cp", "-c", entry.path, dest.path]) != 0 {
                    _ = runTool("/usr/bin/sudo", ["-n", "/bin/cp", entry.path, dest.path])
                }
                copiedAny = true
            }
        }
        if copiedAny {
            _ = runTool("/usr/bin/sudo", ["-n", "/usr/sbin/chown", "-R", "\(targetUID):\(targetGID)", targetModels.deletingLastPathComponent().path])
        }
    }

    private func ensureSessionReady(stagedBin: URL) throws {
        // Serialize cold-boot across concurrent invocations so only one RFB handshake runs.
        let lockPath = URL(fileURLWithPath: config.sharedRoot, isDirectory: true).appendingPathComponent("boot.lock").path
        let fd = open(lockPath, O_CREAT | O_RDWR | O_CLOEXEC, S_IRUSR | S_IWUSR | S_IRGRP | S_IROTH)
        if fd >= 0 { _ = flock(fd, LOCK_EX) }
        defer { if fd >= 0 { close(fd) } }

        if isSessionReady(stagedBin: stagedBin) { return }

        let bootScript = resolveBootScript()
        guard FileManager.default.fileExists(atPath: bootScript.path) else {
            throw NSError(domain: "uitest.isolated", code: 1,
                          userInfo: [NSLocalizedDescriptionKey: "missing RFB bootstrap helper at \(bootScript.path)"])
        }
        print("info isolated uitest: starting headless Aqua session for \(config.user) (uid \(targetUID))...")
        let process = Process()
        let stdinPipe = Pipe()
        let stderrPipe = Pipe()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/python3")
        process.arguments = [bootScript.path, config.vncHost, String(config.vncPort), config.user]
        process.standardInput = stdinPipe
        process.standardOutput = FileHandle.nullDevice
        process.standardError = stderrPipe
        try process.run()
        stdinPipe.fileHandleForWriting.write(Data((config.password + "\n").utf8))
        try? stdinPipe.fileHandleForWriting.close()
        let errData = stderrPipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else {
            let errText = String(decoding: errData, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
            throw NSError(domain: "uitest.isolated", code: Int(process.terminationStatus),
                          userInfo: [NSLocalizedDescriptionKey: "could not start isolated Aqua session: \(errText)"])
        }

        let deadline = Date().addingTimeInterval(25)
        while Date() < deadline {
            if isSessionReady(stagedBin: stagedBin) { return }
            Thread.sleep(forTimeInterval: 0.5)
        }
        throw NSError(domain: "uitest.isolated", code: 1,
                      userInfo: [NSLocalizedDescriptionKey: "isolated Aqua session for \(config.user) did not become ready within 25s"])
    }

    private func isSessionReady(stagedBin: URL) -> Bool {
        guard runTool("/usr/bin/sudo", ["-n", "/bin/launchctl", "print", "gui/\(targetUID)"]) == 0 else { return false }
        let status = runTool("/usr/bin/sudo", [
            "-n", "/bin/launchctl", "asuser", String(targetUID),
            "/usr/bin/sudo", "-n", "-Hu", config.user,
            stagedBin.path, "__session-ready",
        ])
        return status == 0
    }

    private func writeWrapperScript(
        in runRoot: URL,
        cwd: URL,
        executable: URL,
        args: [String],
        env: [String: String]
    ) throws -> URL {
        // Store env (including keychain password) in a 0600 file owned by target user so secrets never appear in ps.
        var lines = ["#!/bin/sh"]
        for key in env.keys.sorted() {
            if let value = env[key] {
                lines.append("export \(key)=\(posixShellQuote(value))")
            }
        }
        let cmd = ([executable.path] + args).map(posixShellQuote).joined(separator: " ")
        lines.append("cd \(posixShellQuote(cwd.path)) || exit 2")
        // Detach from sudo's controlling PTY so `security` in trust-build.sh reads stdin instead of blocking on /dev/tty.
        lines.append("""
        exec /usr/bin/python3 -c 'import os, signal, sys
        pid = os.fork()
        if pid == 0:
            os.setsid()
            os.execv(sys.argv[1], sys.argv[1:])
        def fwd(sig, _):
            try: os.kill(pid, sig)
            except ProcessLookupError: pass
        signal.signal(signal.SIGINT, fwd)
        signal.signal(signal.SIGTERM, fwd)
        while True:
            try:
                _, st = os.waitpid(pid, 0)
                sys.exit(os.waitstatus_to_exitcode(st) if hasattr(os, "waitstatus_to_exitcode") else (st >> 8))
            except InterruptedError:
                continue' \(cmd)
        """)
        let scriptURL = runRoot.appendingPathComponent("run.sh")
        try (lines.joined(separator: "\n") + "\n").write(to: scriptURL, atomically: true, encoding: .utf8)
        guard runTool("/bin/chmod", ["0700", scriptURL.path]) == 0 else {
            throw NSError(domain: "uitest.isolated", code: 1,
                          userInfo: [NSLocalizedDescriptionKey: "could not secure isolated wrapper script"])
        }
        return scriptURL
    }

    /// Runs the wrapper inside uitest's Terminal.app so Terminal (not the staged binary) is the TCC responsible process.
    private func executeInner(script: URL, replacements: [(from: String, to: String)]) -> Int32 {
        guard !config.user.isEmpty, !config.user.contains("/"), !config.user.contains("..") else {
            print("preflight error: invalid isolated user name '\(config.user)'")
            return 2
        }
        let id = UUID().uuidString.lowercased()
        let root = URL(fileURLWithPath: config.sharedRoot, isDirectory: true)
        let command = root.appendingPathComponent("uitest-\(id).command")
        let output = root.appendingPathComponent("uitest-\(id).log")
        let result = root.appendingPathComponent("uitest-\(id).exit")
        let body = """
        #!/bin/sh
        /bin/sh \(posixShellQuote(script.path)) > \(posixShellQuote(output.path)) 2>&1
        printf '%s\\n' $? > \(posixShellQuote(result.path + ".tmp")) && mv \(posixShellQuote(result.path + ".tmp")) \(posixShellQuote(result.path))
        kill -HUP $PPID

        """
        do {
            try body.write(to: command, atomically: true, encoding: .utf8)
            guard runTool("/bin/chmod", ["0755", command.path]) == 0 else { throw NSError(domain: "uitest.isolated", code: 1) }
        } catch {
            print("preflight error: could not prepare Terminal launcher: \(error.localizedDescription)")
            return 2
        }
        var keepLog = false
        defer { _ = runTool("/usr/bin/sudo", ["-n", "/bin/rm", "-f", command.path, result.path, result.path + ".tmp"] + (keepLog ? [] : [output.path])) }

        // Read only appended bytes and hold partial lines until their UTF-8 and paths are complete.
        var log: FileHandle?
        defer { try? log?.close() }
        var pending = Data()
        func flush(final: Bool = false) {
            if log == nil { log = try? FileHandle(forReadingFrom: output) }
            if let data = try? log?.readToEnd() { pending.append(data) }
            let cut = final ? pending.count : (pending.lastIndex(of: 0x0A).map { $0 + 1 } ?? 0)
            guard cut > 0 else { return }
            var text = String(decoding: pending[..<cut], as: UTF8.self)
            pending = Data(pending[cut...])
            for r in replacements { text = text.replacingOccurrences(of: r.from, with: r.to) }
            FileHandle.standardOutput.write(Data(text.utf8))
        }
        let killInner = { (sigName: String) in
            _ = runTool("/usr/bin/sudo", ["-n", "/usr/bin/pkill", sigName, "-u", String(targetUID), "-x", "uitest"])
            _ = runTool("/usr/bin/sudo", ["-n", "/usr/bin/pkill", sigName, "-u", String(targetUID), "-f", command.path])
        }
        let signalQueue = DispatchQueue(label: "uitest.isolated.signals")
        var interrupted: Int32?
        signal(SIGINT, SIG_IGN)
        signal(SIGTERM, SIG_IGN)
        let signals = [SIGINT, SIGTERM].map { sig -> DispatchSourceSignal in
            let source = DispatchSource.makeSignalSource(signal: sig, queue: signalQueue)
            source.setEventHandler { if interrupted == nil { interrupted = sig } }
            source.resume()
            return source
        }
        defer { signals.forEach { $0.cancel() } }
        func receivedSignal() -> Int32? { signalQueue.sync { interrupted } }
        func interruptStatus() -> Int32? {
            guard let sig = receivedSignal() else { return nil }
            // Prevent an outstanding open request from starting the command after cleanup.
            try? FileManager.default.removeItem(at: command)
            killInner(sig == SIGINT ? "-INT" : "-TERM")
            flush(final: true)
            return sig == SIGINT ? 130 : 143
        }
        func waitUnlessInterrupted(until deadline: ContinuousClock.Instant) {
            while ContinuousClock.now < deadline, receivedSignal() == nil {
                Thread.sleep(forTimeInterval: 0.1)
            }
        }
        func startupTimedOut() -> Int32 {
            try? FileManager.default.removeItem(at: command)
            killInner("-TERM")
            print("preflight error: Terminal did not start the isolated uitest within 60 seconds")
            return 2
        }

        // A profile that closes the window when its shell exits (the script SIGHUPs the Terminal login shell) keeps runs from piling up Terminal windows
        // (osascript close is not an option: uitest has no Automation grant for Terminal).
        let tcfg = ["com.apple.Terminal"]
        _ = runTool("/usr/bin/sudo", ["-n", "-Hu", config.user, "/usr/bin/defaults", "write"] + tcfg + ["Window Settings", "-dict-add", "uitest",
            "{name = uitest; type = \"Window Settings\"; shellExitAction = 0; ProfileCurrentVersion = \"2.09\";}"])
        _ = runTool("/usr/bin/sudo", ["-n", "-Hu", config.user, "/usr/bin/defaults", "write"] + tcfg + ["NSQuitAlwaysKeepsWindows", "-bool", "false"])
        for key in ["Default Window Settings", "Startup Window Settings"] {
            _ = runTool("/usr/bin/sudo", ["-n", "-Hu", config.user, "/usr/bin/defaults", "write"] + tcfg + [key, "uitest"])
        }
        if let status = interruptStatus() { return status }
        // Stale windows restored by a relaunched Terminal cover the app under test.
        _ = runTool("/usr/bin/sudo", ["-n", "-u", config.user, "/usr/bin/pkill", "-x", "Terminal"])
        // Terminal launched via launchctl asuser keeps its state in the user's Daemon Containers, not ~/Library.
        _ = runTool("/usr/bin/sudo", ["-n", "/bin/sh", "-c", "rm -rf \"/Users/$1/Library/Daemon Containers\"/*/Data/Library/\"Saved Application State\"/com.apple.Terminal.savedState", "sh", config.user])
        // LaunchServices returns -600 while the killed Terminal is still tearing down.
        waitUnlessInterrupted(until: ContinuousClock.now.advanced(by: .seconds(2)))

        let startupDeadline = ContinuousClock.now.advanced(by: .seconds(60))
        let makeOpen = { () -> Process in
            let open = Process()
            open.executableURL = URL(fileURLWithPath: "/usr/bin/sudo")
            open.arguments = [
                "-n", "/bin/launchctl", "asuser", String(self.targetUID),
                "/usr/bin/sudo", "-n", "-Hu", self.config.user,
                "/usr/bin/open", "-g", "-a", "/System/Applications/Utilities/Terminal.app", command.path,
            ]
            open.standardInput = FileHandle.nullDevice
            open.standardOutput = FileHandle.nullDevice
            open.standardError = FileHandle.standardError
            return open
        }
        var openStatus: Int32 = 0
        for attempt in 0..<3 {
            if let status = interruptStatus() { return status }
            guard ContinuousClock.now < startupDeadline else { return startupTimedOut() }
            let open = makeOpen()
            do { try open.run() } catch {
                if let status = interruptStatus() { return status }
                print("preflight error: could not launch isolated uitest in Terminal: \(error.localizedDescription)")
                return 2
            }
            if !open.waitForExit(until: startupDeadline, interrupted: { receivedSignal() != nil }) {
                try? FileManager.default.removeItem(at: command)
                // Foundation gives the launcher its own process group, including the nested sudo and open.
                if open.isRunning,
                   runTool("/usr/bin/sudo", ["-n", "/bin/kill", "-KILL", "--", "-\(open.processIdentifier)"]) == 0 {
                    open.waitUntilExit()
                }
                if let status = interruptStatus() { return status }
                return startupTimedOut()
            }
            if let status = interruptStatus() { return status }
            openStatus = open.terminationStatus
            if openStatus == 0 { break }
            if attempt < 2 {
                waitUnlessInterrupted(until: min(startupDeadline, ContinuousClock.now.advanced(by: .seconds(2))))
            }
        }
        guard openStatus == 0 else {
            print("preflight error: could not open Terminal for isolated uitest (open exited \(openStatus) after 3 attempts)")
            return openStatus
        }

        let deadline = Date().addingTimeInterval(3_600)
        while !FileManager.default.fileExists(atPath: result.path), Date() < deadline {
            if let status = interruptStatus() { return status }
            flush()
            if log == nil, !FileManager.default.fileExists(atPath: output.path), ContinuousClock.now >= startupDeadline {
                return startupTimedOut()
            }
            Thread.sleep(forTimeInterval: 0.1)
        }
        if let status = interruptStatus() { return status }
        guard FileManager.default.fileExists(atPath: result.path) else {
            killInner("-TERM")
            keepLog = true
            print("preflight error: isolated uitest exceeded 3600 seconds; helper log: \(output.path)")
            return 124
        }
        flush(final: true)
        let status = (try? String(contentsOf: result, encoding: .utf8)).flatMap { Int32($0.trimmingCharacters(in: .whitespacesAndNewlines)) } ?? 2
        if status != 0 {
            keepLog = true
            print("isolated uitest exited \(status); helper log: \(output.path)")
        }
        return status
    }

    private func syncOutputs(
        stagedRuns: URL,
        callerRuns: URL,
        stagedRecordings: URL?,
        callerRecordings: URL
    ) {
        let fm = FileManager.default
        let callerOwner = "\(getuid()):\(getgid())"
        if let runEntries = try? fm.contentsOfDirectory(at: stagedRuns, includingPropertiesForKeys: nil), !runEntries.isEmpty {
            try? fm.createDirectory(at: callerRuns, withIntermediateDirectories: true)
            for entry in runEntries {
                let dest = callerRuns.appendingPathComponent(entry.lastPathComponent)
                _ = runTool("/usr/bin/sudo", ["-n", "/bin/cp", "-cR", entry.path, dest.path])
                if !fm.fileExists(atPath: dest.path) {
                    _ = runTool("/usr/bin/sudo", ["-n", "/bin/cp", "-R", entry.path, dest.path])
                }
                _ = runTool("/usr/bin/sudo", ["-n", "/usr/sbin/chown", "-R", callerOwner, dest.path])
            }
        }
        if let stagedRecordings,
           let recEntries = try? fm.contentsOfDirectory(at: stagedRecordings, includingPropertiesForKeys: nil), !recEntries.isEmpty {
            try? fm.createDirectory(at: callerRecordings, withIntermediateDirectories: true)
            for entry in recEntries where !entry.lastPathComponent.hasPrefix(".uitest-recorder-") {
                let dest = callerRecordings.appendingPathComponent(entry.lastPathComponent)
                _ = runTool("/usr/bin/sudo", ["-n", "/bin/cp", "-cR", entry.path, dest.path])
                if !fm.fileExists(atPath: dest.path) {
                    _ = runTool("/usr/bin/sudo", ["-n", "/bin/cp", "-R", entry.path, dest.path])
                }
                _ = runTool("/usr/bin/sudo", ["-n", "/usr/sbin/chown", "-R", callerOwner, dest.path])
            }
        }
    }
}

private func runTool(_ path: String, _ arguments: [String]) -> Int32 {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: path)
    process.arguments = arguments
    process.standardInput = FileHandle.nullDevice
    process.standardOutput = FileHandle.nullDevice
    process.standardError = FileHandle.nullDevice
    do { try process.run() } catch { return -1 }
    process.waitUntilExit()
    return process.terminationStatus
}
