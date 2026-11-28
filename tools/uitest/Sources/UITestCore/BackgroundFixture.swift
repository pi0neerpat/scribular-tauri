import Foundation

public func soleOwnedBackground(in dir: URL) throws -> URL? {
    let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey]
    let canonical = dir.standardizedFileURL.resolvingSymlinksInPath()
    guard canonical.path == dir.standardizedFileURL.path else { return nil }
    let files = try FileManager.default.contentsOfDirectory(at: canonical, includingPropertiesForKeys: Array(keys)).filter { url in
        let id = url.deletingPathExtension().lastPathComponent
        guard ["jpg", "png"].contains(url.pathExtension), (1...64).contains(id.utf8.count),
              id.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-") }) else { return false }
        let info = try url.resourceValues(forKeys: keys)
        return info.isRegularFile == true && info.isSymbolicLink == false
    }
    return files.count == 1 ? files.first : nil
}
