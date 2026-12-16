import Foundation

public enum Modifier: String, Hashable {
    case cmd, shift, option, ctrl
}

public struct KeyCombo: Equatable {
    public let modifiers: Set<Modifier>
    public let key: String

    public init(modifiers: Set<Modifier>, key: String) {
        self.modifiers = modifiers
        self.key = key.lowercased()
    }
}

public enum Command: Equatable {
    case launch(keepData: Bool)
    case launchWithUnavailableHotkey
    case launchWithEnv([String: String])
    case clickChild(index: Int, within: String)
    case expectPlayhead(slider: String, within: String)
    case expectDisabled(label: String, index: Int?)
    case expectSlider(label: String, comparison: SliderComparison, value: Double)
    case click(label: String, index: Int?, within: String?)
    case hover(String)
    case press(label: String, within: String?, windowOnly: Bool = false)
    case pickApp(String)
    case pickCallApp(String)
    case type(String)
    case typeVerified(String, within: String)
    case pasteVerified(String, within: String)
    case typeFilePath(String)
    case pasteFilePath(String)
    case dropFile(path: String, on: String)
    case key(KeyCombo)
    case keyWhileButton(KeyCombo, label: String, within: String)
    case claimHotkey(KeyCombo)
    case expect(String)
    case expectNot(String)
    case expectWithin(String, within: String, present: Bool)
    case expectInWindowBounds(String, buttonOnly: Bool = false)
    case expectStableButtonFrame(String, within: String)
    case scrollDown(String)
    case expectAlert(String)
    case expectReadOnlyText(String)
    case expectClipboardMatches(String)
    case wait(seconds: Double)
    case pause(seconds: Double)
    case pace(seconds: Double)
    case closeWindow
    case reopenApp
    case handleKeychain
    case labels
    case dumpFictionalText(within: String)
    case dumpFictionalTextStartingWith(String)
    case screenshot(name: String?)
    case screenshotMenubar(name: String?)
    case screenshotScreen(name: String?)
    case expectStatusItem(String)
    case statusItemClick(String)
    case statusItemMouseClick(String)
    case backgroundStatusItemClick(String)
    case openStatusMenu(String)
    case expectNotification(String)
    case expectFrontmost(String)
    case expectActiveApp(String)
    case observeNoNotification(String, seconds: Double)
    case holdFixtureDatabaseWriter
    case releaseFixtureDatabaseWriter
    case fixtureBackground(hide: Bool)
    case dockClick(String)
    case expectDockItem(String, present: Bool)
    case expectChecked(String)
    case expectUnchecked(String)
    case play(path: String, loop: Bool)
    case stopAudio
    case quit
    case forceQuit
    case waitForAppExit
}

public enum SliderComparison: String {
    case above, below

    public func matches(_ actual: Double, _ expected: Double) -> Bool {
        self == .above ? actual > expected : actual < expected
    }
}

public struct Step: Equatable {
    public let line: Int
    public let source: String
    public let command: Command
    /// Overrides the run's retry window for this step (`... timeout 300s`).
    public let timeout: Double?

    public init(line: Int, source: String, command: Command, timeout: Double? = nil) {
        self.line = line
        self.source = source
        self.command = command
        self.timeout = timeout
    }
}

public struct ScriptError: Error, Equatable {
    public let line: Int
    public let message: String

    public init(line: Int, message: String) {
        self.line = line
        self.message = message
    }
}

private struct Token {
    let text: String
    let quoted: Bool
}

public func parseScript(_ text: String) throws(ScriptError) -> [Step] {
    var steps = [Step]()
    for (offset, rawLine) in text.components(separatedBy: .newlines).enumerated() {
        let lineNumber = offset + 1
        let source = try uncomment(rawLine, line: lineNumber).trimmingCharacters(in: .whitespaces)
        guard !source.isEmpty else { continue }
        let tokens = try tokenize(source, line: lineNumber)
        guard let first = tokens.first else { continue }
        var args = Array(tokens.dropFirst())

        func fail(_ message: String) -> ScriptError { ScriptError(line: lineNumber, message: message) }
        if first.text == "requires", !first.quoted {
            guard steps.isEmpty else { throw fail("requires must come before the first step") }
            guard args.allSatisfy({ !$0.quoted }) else { throw fail("requires takes an unquoted name") }
            _ = try requirementLine(source, line: lineNumber)
            continue
        }
        func quoted(_ token: Token?) -> String? { token?.quoted == true ? token?.text : nil }
        func seconds(_ token: Token) throws(ScriptError) -> Double {
            let duration = token.text
            if !token.quoted, duration.hasSuffix("ms"), let value = Double(duration.dropLast(2)), value.isFinite, value >= 0 { return value / 1000 }
            if !token.quoted, duration.hasSuffix("s"), let value = Double(duration.dropLast()), value.isFinite, value >= 0 { return value }
            throw fail("invalid duration: \(duration)")
        }

        var timeout: Double?
        if args.count >= 2, args[args.count - 2].text == "timeout", !args[args.count - 2].quoted {
            timeout = try seconds(args[args.count - 1])
            args.removeLast(2)
        }

        let command: Command
        switch first.text {
        case "launch":
            guard args.isEmpty || args.map(\.text) == ["--keep-data"] else { throw fail("usage: launch [--keep-data]") }
            command = .launch(keepData: !args.isEmpty)
        case "launch-with-unavailable-hotkey":
            guard args.isEmpty else { throw fail("usage: launch-with-unavailable-hotkey") }
            try requireFreshLaunch(steps, fail: fail, name: first.text)
            command = .launchWithUnavailableHotkey
        case "launch-with-license-checks":
            guard args.isEmpty else { throw fail("usage: launch-with-license-checks") }
            try requireFreshLaunch(steps, fail: fail, name: first.text)
            command = .launchWithEnv(["SCRIBULAR_SKIP_LICENSE": "0"])
        case "launch-with-env":
            var env = [String: String]()
            for arg in args {
                guard arg.quoted, let pair = launchEnvPair(arg.text), env.updateValue(pair.1, forKey: pair.0) == nil else {
                    throw fail("usage: launch-with-env \"SCRIBULAR_UITEST_NAME=value\" ...")
                }
            }
            guard !env.isEmpty else { throw fail("usage: launch-with-env \"SCRIBULAR_UITEST_NAME=value\" ...") }
            try requireFreshLaunch(steps, fail: fail, name: first.text)
            command = .launchWithEnv(env)
        case "click-child":
            guard args.count == 3, !args[0].quoted, let index = Int(args[0].text), index > 0,
                  !args[1].quoted, args[1].text == "in", let scope = quoted(args[2]), !scope.isEmpty else {
                throw fail("usage: click-child N in \"Scope\"")
            }
            command = .clickChild(index: index, within: scope)
        case "expect-playhead":
            guard args.count == 3, let slider = quoted(args[0]), !slider.isEmpty,
                  !args[1].quoted, args[1].text == "in", let scope = quoted(args[2]), !scope.isEmpty else {
                throw fail("usage: expect-playhead \"Slider\" in \"Line list\"")
            }
            command = .expectPlayhead(slider: slider, within: scope)
        case "expect-disabled":
            guard let label = quoted(args.first), !label.isEmpty,
                  args.count == 1 || (args.count == 3 && !args[1].quoted && args[1].text == "index" && !args[2].quoted),
                  args.count == 1 || Int(args[2].text).map({ $0 > 0 }) == true else {
                throw fail("usage: expect-disabled \"label\" [index N]")
            }
            command = .expectDisabled(label: label, index: args.count == 3 ? Int(args[2].text) : nil)
        case "press":
            guard args.count == 3, let label = quoted(args[0]), !label.isEmpty,
                  !args[1].quoted, ["in", "in-window"].contains(args[1].text),
                  let scope = quoted(args[2]), !scope.isEmpty else {
                throw fail("usage: press \"Label\" in \"Scope\" or press \"Label\" in-window \"Title\"")
            }
            command = .press(label: label, within: scope, windowOnly: args[1].text == "in-window")
        case "press-unscoped":
            guard args.count == 1, let label = quoted(args[0]), !label.isEmpty else {
                throw fail("usage: press-unscoped \"Label\"")
            }
            command = .press(label: label, within: nil)
        case "click":
            guard let label = quoted(args.first), !label.isEmpty else { throw fail("usage: click \"label\" [index N] [in \"Scope\"]") }
            var index: Int?
            var within: String?
            var cursor = 1
            while cursor < args.count {
                switch args[cursor].text {
                case "index":
                    guard index == nil, cursor + 1 < args.count, !args[cursor + 1].quoted,
                          let value = Int(args[cursor + 1].text), value > 0 else { throw fail("invalid click index") }
                    index = value
                    cursor += 2
                case "in":
                    guard within == nil, cursor + 1 < args.count, let scope = quoted(args[cursor + 1]) else { throw fail("invalid click scope") }
                    within = scope
                    cursor += 2
                default:
                    throw fail("unexpected click argument: \(args[cursor].text)")
                }
            }
            command = .click(label: label, index: index, within: within)
        case "pick-app":
            guard args.count == 1, let app = quoted(args.first), !app.isEmpty else { throw fail("usage: pick-app \"app name\"") }
            command = .pickApp(app)
        case "pick-call-app":
            guard args.count == 1, let app = quoted(args.first), !app.isEmpty else { throw fail("usage: pick-call-app \"app name\"") }
            command = .pickCallApp(app)
        case "type":
            guard args.count == 1, let value = quoted(args.first) else { throw fail("usage: type \"text\"") }
            command = .type(value)
        case "type-verified", "paste-verified":
            guard args.count == 3, let value = quoted(args[0]), !value.isEmpty, !args[1].quoted,
                  args[1].text == "in", let scope = quoted(args[2]), !scope.isEmpty else {
                throw fail("usage: \(first.text) \"text\" in \"Scope\"")
            }
            command = first.text == "paste-verified" ? .pasteVerified(value, within: scope) : .typeVerified(value, within: scope)
        case "hover":
            guard args.count == 1, let label = quoted(args.first), !label.isEmpty else {
                throw fail(#"usage: hover "label""#)
            }
            command = .hover(label)
        case "type-file-path":
            guard args.count == 1, let path = quoted(args.first), !path.isEmpty else { throw fail("usage: type-file-path \"path\"") }
            command = .typeFilePath(path)
        case "paste-file-path":
            guard args.count == 1, let path = quoted(args.first), !path.isEmpty else { throw fail("usage: paste-file-path \"path\"") }
            command = .pasteFilePath(path)
        case "drop-file":
            guard args.count == 3, let path = quoted(args[0]), !path.isEmpty,
                  !args[1].quoted, args[1].text == "on", let label = quoted(args[2]), !label.isEmpty else {
                throw fail("usage: drop-file \"path\" on \"label\"")
            }
            command = .dropFile(path: path, on: label)
        case "key", "claim-hotkey", "key-while-button":
            let conditional = first.text == "key-while-button"
            guard args.count == (conditional ? 4 : 1), !args[0].quoted else {
                throw fail(conditional ? "usage: key-while-button cmd+shift+s \"Button\" in \"Scope\"" : "usage: \(first.text) cmd+shift+s")
            }
            let parts = args[0].text.lowercased().split(separator: "+", omittingEmptySubsequences: false).map(String.init)
            guard let key = parts.last, !key.isEmpty else { throw fail("invalid key combo") }
            var modifiers = Set<Modifier>()
            for part in parts.dropLast() {
                guard let modifier = Modifier(rawValue: part), modifiers.insert(modifier).inserted else { throw fail("invalid key modifier: \(part)") }
            }
            let combo = KeyCombo(modifiers: modifiers, key: key)
            if first.text == "claim-hotkey", modifiers.isEmpty { throw fail("claimed hotkey needs a modifier") }
            if conditional {
                guard let label = quoted(args[1]), !label.isEmpty, !args[2].quoted, args[2].text == "in",
                      let scope = quoted(args[3]), !scope.isEmpty else {
                    throw fail("usage: key-while-button cmd+shift+s \"Button\" in \"Scope\"")
                }
                command = .keyWhileButton(combo, label: label, within: scope)
            } else {
                command = first.text == "key" ? .key(combo) : .claimHotkey(combo)
            }
        case "expect", "expect-not":
            guard args.count == 1, let value = quoted(args.first) else { throw fail("usage: \(first.text) \"label\"") }
            command = first.text == "expect" ? .expect(value) : .expectNot(value)
        case "expect-within", "expect-not-within":
            guard args.count == 3, let value = quoted(args[0]), !args[1].quoted, args[1].text == "in",
                  let scope = quoted(args[2]), !scope.isEmpty else {
                throw fail("usage: \(first.text) \"label\" in \"Scope\"")
            }
            command = .expectWithin(value, within: scope, present: first.text == "expect-within")
        case "expect-in-window-bounds":
            let buttonOnly = args.count == 2 && !args[1].quoted && args[1].text == "button"
            guard (args.count == 1 || buttonOnly), let label = quoted(args.first), !label.isEmpty else {
                throw fail("usage: expect-in-window-bounds \"label\" [button]")
            }
            command = .expectInWindowBounds(label, buttonOnly: buttonOnly)
        case "expect-stable-button-frame":
            guard args.count == 3, let label = quoted(args[0]), !label.isEmpty,
                  !args[1].quoted, args[1].text == "in",
                  let scope = quoted(args[2]), !scope.isEmpty else {
                throw fail("usage: expect-stable-button-frame \"label fragment\" in \"Scope\"")
            }
            command = .expectStableButtonFrame(label, within: scope)
        case "scroll-down":
            guard args.count == 1, let label = quoted(args.first), !label.isEmpty else {
                throw fail("usage: scroll-down \"label\"")
            }
            command = .scrollDown(label)
        case "expect-alert":
            guard args.count == 1, let text = quoted(args.first), !text.isEmpty else { throw fail("usage: expect-alert \"text\"") }
            command = .expectAlert(text)
        case "expect-read-only-text":
            guard args.count == 1, let label = quoted(args.first), !label.isEmpty else {
                throw fail("usage: expect-read-only-text \"label\"")
            }
            command = .expectReadOnlyText(label)
        case "expect-slider":
            guard args.count == 3, let label = quoted(args[0]), !label.isEmpty,
                  !args[1].quoted, let comparison = SliderComparison(rawValue: args[1].text),
                  !args[2].quoted, let value = Double(args[2].text), value.isFinite else {
                throw fail("usage: expect-slider \"label\" above|below number")
            }
            command = .expectSlider(label: label, comparison: comparison, value: value)
        case "expect-clipboard-matches":
            guard args.count == 1, let prefix = quoted(args.first), !prefix.isEmpty else {
                throw fail("usage: expect-clipboard-matches \"text prefix\"")
            }
            command = .expectClipboardMatches(prefix)
        case "expect-status-item", "expect-notification":
            guard args.count == 1, let value = quoted(args.first), !value.isEmpty else {
                throw fail("usage: \(first.text) \"text\"")
            }
            command = first.text == "expect-status-item" ? .expectStatusItem(value) : .expectNotification(value)
        case "expect-frontmost":
            guard args.count == 1, let bundle = quoted(args[0]), !bundle.isEmpty else {
                throw fail("usage: expect-frontmost \"bundle identifier\"")
            }
            command = .expectFrontmost(bundle)
        case "expect-active-app":
            guard args.count == 1, let bundle = quoted(args[0]), !bundle.isEmpty else {
                throw fail("usage: expect-active-app \"bundle identifier\"")
            }
            command = .expectActiveApp(bundle)
        case "hold-fixture-database-writer", "release-fixture-database-writer":
            guard args.isEmpty else { throw fail("usage: \(first.text)") }
            command = first.text == "hold-fixture-database-writer" ? .holdFixtureDatabaseWriter : .releaseFixtureDatabaseWriter
        case "inspect-fixture-background", "hide-fixture-background":
            guard args.isEmpty else { throw fail("usage: \(first.text)") }
            command = .fixtureBackground(hide: first.text == "hide-fixture-background")
        case "observe-no-notification":
            guard args.count == 2, let text = quoted(args[0]), !text.isEmpty, !args[1].quoted else {
                throw fail("usage: observe-no-notification \"text\" 3s")
            }
            let duration = try seconds(args[1])
            guard duration > 0 else { throw fail("observation duration must be positive") }
            command = .observeNoNotification(text, seconds: duration)
        case "status-item":
            guard args.count == 2, args[0].text == "click", let label = quoted(args[1]), !label.isEmpty else {
                throw fail("usage: status-item click \"help\"")
            }
            command = .statusItemClick(label)
        case "status-item-mouse-click":
            guard args.count == 1, let label = quoted(args[0]), !label.isEmpty else {
                throw fail("usage: status-item-mouse-click \"help\"")
            }
            command = .statusItemMouseClick(label)
        case "background-status-item-click", "open-status-menu":
            guard args.count == 1, let label = quoted(args[0]), !label.isEmpty else {
                throw fail("usage: \(first.text) \"help\"")
            }
            command = first.text == "open-status-menu" ? .openStatusMenu(label) : .backgroundStatusItemClick(label)
        case "dock":
            guard args.count == 2, args[0].text == "click", let title = quoted(args[1]), !title.isEmpty else {
                throw fail("usage: dock click \"title\"")
            }
            command = .dockClick(title)
        case "expect-unchecked":
            guard args.count == 1, let label = quoted(args[0]), !label.isEmpty else {
                throw fail("usage: expect-unchecked \"label\"")
            }
            command = .expectUnchecked(label)
        case "expect-checked", "expect-dock-item", "expect-no-dock-item":
            guard args.count == 1, let title = quoted(args[0]), !title.isEmpty else {
                throw fail("usage: \(first.text) \"title\"")
            }
            command = first.text == "expect-checked" ? .expectChecked(title)
                : .expectDockItem(title, present: first.text == "expect-dock-item")
        case "wait", "pause", "pace":
            guard args.count == 1, !args[0].quoted else { throw fail("usage: \(first.text) 3s or \(first.text) 500ms") }
            let duration = try seconds(args[0])
            command = first.text == "wait" ? .wait(seconds: duration) : first.text == "pause" ? .pause(seconds: duration) : .pace(seconds: duration)
        case "labels":
            guard args.isEmpty else { throw fail("unexpected argument: \(args[0].text)") }
            command = .labels
        case "dump-fictional-text":
            guard args.count == 2, !args[0].quoted, args[0].text == "in",
                  let scope = quoted(args[1]), !scope.isEmpty else {
                throw fail("usage: dump-fictional-text in \"Scope\"")
            }
            command = .dumpFictionalText(within: scope)
        case "dump-fictional-text-starting-with":
            guard args.count == 1, let prefix = quoted(args[0]), !prefix.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                throw fail("usage: dump-fictional-text-starting-with \"text prefix\"")
            }
            command = .dumpFictionalTextStartingWith(prefix)
        case "screenshot":
            command = try screenshotCommand(args, steps: steps, fail: fail, kind: "screenshot")
        case "screenshot-menubar", "screenshot-screen":
            command = try screenshotCommand(args, steps: steps, fail: fail, kind: first.text)
        case "play":
            guard let path = quoted(args.first), !path.isEmpty,
                  args.count == 1 || (args.count == 2 && !args[1].quoted && args[1].text == "loop") else {
                throw fail("usage: play \"file\" [loop]")
            }
            command = .play(path: path, loop: args.count == 2)
        case "stop-audio":
            guard args.isEmpty else { throw fail("unexpected argument: \(args[0].text)") }
            command = .stopAudio
        case "reopen-app":
            guard args.isEmpty else { throw fail("usage: reopen-app") }
            command = .reopenApp
        case "force-quit":
            guard args.isEmpty else { throw fail("usage: force-quit") }
            command = .forceQuit
        case "wait-for-app-exit":
            guard args.isEmpty else { throw fail("usage: wait-for-app-exit") }
            command = .waitForAppExit
        case "close-window", "handle-keychain", "quit":
            guard args.isEmpty else { throw fail("unexpected argument: \(args[0].text)") }
            command = first.text == "close-window" ? .closeWindow : first.text == "handle-keychain" ? .handleKeychain : .quit
        default:
            throw fail("unknown command: \(first.text)")
        }
        // only these commands retry; a timeout anywhere else would be silently ignored
        if timeout != nil {
            let retrying = [
                "launch", "click", "pick-app", "pick-call-app", "expect", "expect-not",
                "expect-alert", "expect-in-window-bounds", "expect-unchecked", "expect-stable-button-frame", "scroll-down",
                "expect-clipboard-matches", "expect-status-item", "expect-notification",
                "expect-frontmost", "expect-active-app", "expect-checked", "expect-dock-item", "expect-no-dock-item", "close-window",
                "launch-with-env", "launch-with-license-checks", "click-child", "expect-playhead", "expect-disabled", "wait-for-app-exit",
                "drop-file", "paste-file-path", "type-file-path", "expect-slider", "hover",
                "key-while-button", "type-verified", "paste-verified", "press", "press-unscoped", "expect-within", "expect-not-within",
            ]
            guard retrying.contains(first.text) else {
                throw fail("timeout only applies to \(retrying.joined(separator: ", "))")
            }
        }
        if let name = screenshotName(command, line: lineNumber), steps.contains(where: { screenshotName($0.command, line: $0.line) == name }) {
            throw fail("duplicate screenshot name: \(name)")
        }
        steps.append(Step(line: lineNumber, source: source, command: command, timeout: timeout))
    }
    guard !steps.isEmpty else { throw ScriptError(line: 0, message: "script has no steps") }
    return steps
}

/// `NAME=value` for `launch-with-env`; only debug-build test hooks (`SCRIBULAR_UITEST_*`) may be set.
public func launchEnvPair(_ text: String) -> (String, String)? {
    guard let equals = text.firstIndex(of: "=") else { return nil }
    let name = String(text[..<equals])
    let value = String(text[text.index(after: equals)...])
    let suffix = name.dropFirst("SCRIBULAR_UITEST_".count)
    guard name.hasPrefix("SCRIBULAR_UITEST_"), !suffix.isEmpty,
          suffix.allSatisfy({ $0.isASCII && ($0.isUppercase || $0.isNumber || $0 == "_") }), !value.isEmpty else { return nil }
    return (name, value)
}

private func requireFreshLaunch(_ steps: [Step], fail: (String) -> ScriptError, name: String) throws(ScriptError) {
    for prior in steps.reversed() {
        if prior.command == .quit || prior.command == .forceQuit { break }
        switch prior.command {
        case .launch, .launchWithUnavailableHotkey, .launchWithEnv:
            throw fail("\(name) requires a fresh launch; quit first")
        default: break
        }
    }
}

private func screenshotCommand(_ args: [Token], steps: [Step], fail: (String) -> ScriptError, kind: String) throws(ScriptError) -> Command {
            guard args.count <= 1 else { throw fail("usage: \(kind) [\"name\"]") }
            let name = args.first?.quoted == true ? args.first?.text : nil
            guard args.isEmpty || name.map({ !$0.isEmpty && !$0.contains("/") && !$0.hasPrefix(".") }) == true else {
                throw fail("screenshot name must be a quoted file name without / or a leading .")
            }
            switch kind {
            case "screenshot": return .screenshot(name: name)
            case "screenshot-menubar": return .screenshotMenubar(name: name)
            default: return .screenshotScreen(name: name)
            }
}

private func screenshotName(_ command: Command, line: Int) -> String? {
    switch command {
    case .screenshot(let name): return name ?? "step-\(line)"
    case .screenshotMenubar(let name): return name ?? "menubar-\(line)"
    case .screenshotScreen(let name): return name ?? "screen-\(line)"
    default: return nil
    }
}

private func uncomment(_ line: String, line number: Int) throws(ScriptError) -> String {
    var quoted = false
    var escaped = false
    var result = ""
    for character in line {
        if escaped { result.append(character); escaped = false; continue }
        if character == "\\", quoted { result.append(character); escaped = true; continue }
        if character == "\"" { quoted.toggle(); result.append(character); continue }
        if character == "#", !quoted { break }
        result.append(character)
    }
    if quoted { throw ScriptError(line: number, message: "unterminated quote") }
    return result
}

private func tokenize(_ line: String, line number: Int) throws(ScriptError) -> [Token] {
    let chars = Array(line)
    var tokens = [Token]()
    var index = 0
    while index < chars.count {
        while index < chars.count && chars[index].isWhitespace { index += 1 }
        guard index < chars.count else { break }
        if chars[index] == "\"" {
            index += 1
            var value = ""
            while index < chars.count && chars[index] != "\"" {
                if chars[index] == "\\", index + 1 < chars.count, chars[index + 1] == "\"" || chars[index + 1] == "\\" {
                    index += 1
                }
                value.append(chars[index])
                index += 1
            }
            guard index < chars.count else { throw ScriptError(line: number, message: "unterminated quote") }
            index += 1
            tokens.append(Token(text: value, quoted: true))
        } else {
            let start = index
            while index < chars.count && !chars[index].isWhitespace { index += 1 }
            tokens.append(Token(text: String(chars[start..<index]), quoted: false))
        }
    }
    return tokens
}
