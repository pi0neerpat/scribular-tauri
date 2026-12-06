import Darwin
import Foundation

public final class RunLock {
    private let descriptors: [Int32]

    private init(descriptors: [Int32]) { self.descriptors = descriptors }
    deinit { descriptors.reversed().forEach { close($0) } }

    public static func homeLockURL(home: URL = FileManager.default.homeDirectoryForCurrentUser) -> URL {
        home.appendingPathComponent("Library/Caches/scribular-uitest", isDirectory: true)
            .appendingPathComponent("uitest.lock")
    }

    public static func sharedLockURL(environment: [String: String] = ProcessInfo.processInfo.environment) -> URL {
        if let override = environment["UITEST_SHARED_LOCK_PATH"], !override.isEmpty {
            return URL(fileURLWithPath: override)
        }
        return URL(fileURLWithPath: "/Users/Shared/scribular-uitest", isDirectory: true)
            .appendingPathComponent("uitest.lock")
    }

    /// Acquires the per-user desktop lock and, unless a custom single-file `url` was requested without `sharedURL`,
    /// also acquires the cross-user shared lock in fixed order (home lock → shared lock) so local and isolated
    /// Aqua-session runs never execute concurrently and never deadlock.
    public static func acquire(
        timeout: Double,
        label: String,
        url: URL? = nil,
        sharedURL: URL? = nil,
        out: (String) -> Void = { print($0) }
    ) throws -> RunLock {
        let primary = url ?? homeLockURL()
        let secondaryCandidate = sharedURL ?? (url == nil ? sharedLockURL() : nil)
        let secondary = secondaryCandidate.flatMap {
            $0.standardizedFileURL == primary.standardizedFileURL ? nil : $0
        }

        let start = ProcessInfo.processInfo.systemUptime
        let first = try acquireDescriptor(at: primary, shared: false, timeout: timeout, label: label, out: out)
        guard let secondary else { return RunLock(descriptors: [first]) }
        let remaining = timeout == 0 ? 0 : max(0, timeout - (ProcessInfo.processInfo.systemUptime - start))
        do {
            let second = try acquireDescriptor(at: secondary, shared: true, timeout: remaining, label: label, out: out)
            return RunLock(descriptors: [first, second])
        } catch {
            close(first)
            throw error
        }
    }

    private static func acquireDescriptor(
        at url: URL,
        shared: Bool,
        timeout: Double,
        label: String,
        out: (String) -> Void
    ) throws -> Int32 {
        let directory = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        if shared { _ = chmod(directory.path, 0o1777) }
        let mode: mode_t = shared ? 0o666 : (S_IRUSR | S_IWUSR)
        let descriptor = open(url.path, O_CREAT | O_RDWR | O_CLOEXEC, mode)
        guard descriptor >= 0 else { throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno)) }
        if shared { _ = fchmod(descriptor, 0o666) }
        let deadline = ProcessInfo.processInfo.systemUptime + timeout
        var lastHolder: String?
        while flock(descriptor, LOCK_EX | LOCK_NB) != 0 {
            guard errno == EWOULDBLOCK else {
                let code = errno
                close(descriptor)
                throw NSError(domain: NSPOSIXErrorDomain, code: Int(code))
            }
            var buffer = [CChar](repeating: 0, count: 32)
            let count = buffer.withUnsafeMutableBytes { pread(descriptor, $0.baseAddress, $0.count - 1, 0) }
            let pid = count > 0
                ? trimmedRunLockPID(String(decoding: buffer.prefix(Int(count)).prefix { $0 != 0 }.map { UInt8(bitPattern: $0) }, as: UTF8.self))
                : "unknown"
            if timeout == 0 || ProcessInfo.processInfo.systemUptime >= deadline {
                close(descriptor)
                let message = timeout == 0 ? "another uitest run is active (pid \(pid))" : "uitest lock timeout after \(label): held by pid \(pid)"
                throw NSError(domain: "uitest.lock", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
            }
            if pid != lastHolder { out("waiting for uitest run pid \(pid)"); lastHolder = pid }
            Thread.sleep(forTimeInterval: max(0, min(2, deadline - ProcessInfo.processInfo.systemUptime)))
        }
        _ = ftruncate(descriptor, 0)
        _ = lseek(descriptor, 0, SEEK_SET)
        let pid = "\(getpid())\n"
        let written = pid.withCString { write(descriptor, $0, strlen($0)) }
        guard written == pid.utf8.count else {
            close(descriptor)
            throw NSError(domain: NSPOSIXErrorDomain, code: Int(errno))
        }
        return descriptor
    }
}
