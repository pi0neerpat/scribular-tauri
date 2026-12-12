import Foundation
import Vision

func visibleText(in path: String) throws -> String {
    let request = VNRecognizeTextRequest()
    try VNImageRequestHandler(url: URL(fileURLWithPath: path)).perform([request])
    return (request.results ?? [])
        .compactMap { $0.topCandidates(1).first?.string }
        .joined(separator: " ")
        .lowercased()
}

guard CommandLine.arguments.count == 3 else {
    fatalError("usage: swift check-transcript-scroll.swift <before.png> <after.png>")
}
let before = try visibleText(in: CommandLine.arguments[1])
let after = try visibleText(in: CommandLine.arguments[2])
let marker = "silver kites"
guard before.contains("seed packets"), !before.contains(marker), after.contains(marker) else {
    FileHandle.standardError.write(Data("Unexpected transcript captures.\nBefore: \(before)\nAfter: \(after)\n".utf8))
    exit(1)
}
print("Transcript scroll verified. The first capture shows \"seed packets\". The ending \"\(marker)\" is visible only after scrolling.")
