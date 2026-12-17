import AppKit
import ApplicationServices
import Carbon
import CoreGraphics
import Foundation
import Darwin
import UITestCore

final class AXDriver: Driver {
    private let lifecycle: AppLifecycle
    private let runDir: URL
    private let keychainPassword: String?
    private let player: Player
    private var application: NSRunningApplication?
    private var claimedHotkey: EventHotKeyRef?
    private var fixtureWriter: Int32?
    private var buttonFrames: [String: [String: CGRect]] = [:]
    private var keychainHandled = false  // the runner retries .launch; handle each prompt once

    init(lifecycle: AppLifecycle, runDir: URL, keychainPassword: String?, player: Player) {
        self.lifecycle = lifecycle
        self.player = player
        self.runDir = runDir
        self.keychainPassword = keychainPassword
        self.application = NSRunningApplication.runningApplications(withBundleIdentifier: "com.app.scribular.tauri").first
    }

    deinit {
        if let claimedHotkey { UnregisterEventHotKey(claimedHotkey) }
        if let fixtureWriter { close(fixtureWriter) }
    }

    func perform(_ command: Command) throws(DriverError) -> String? {
        try perform(command, deadline: nil)
    }

    func perform(_ command: Command, deadline: Date?) throws(DriverError) -> String? {
        func remaining(_ cap: TimeInterval) -> TimeInterval {
            min(cap, max(0, deadline?.timeIntervalSinceNow ?? cap))
        }

        switch command {
        case .launch(let keepData):
            let detail = try lifecycle.launch(keepData: keepData, runDir: runDir)
            try answerKeychainPrompt()
            guard let app = appElement(),
                  let windows = attribute(app, kAXWindowsAttribute) as? [AXUIElement], !windows.isEmpty else {
                throw .retryable("app window not ready")
            }
            return detail
        case .launchWithUnavailableHotkey:
            _ = try lifecycle.launch(keepData: false, runDir: runDir, unavailableHotkey: true)
            return try perform(.launch(keepData: false))
        case .launchWithEnv(let environment):
            _ = try lifecycle.launch(keepData: false, runDir: runDir, environment: environment)
            return try perform(.launch(keepData: false))
        case .clickChild(let index, let within):
            try answerKeychainPrompt()
            let scope = try resolveScope(within)
            let buttons = allElements(from: scope).dropFirst().filter {
                attribute($0, kAXRoleAttribute) as? String == kAXButtonRole && frame(of: $0) != nil
            }
            guard index <= buttons.count else { throw .retryable("\(buttons.count) buttons in \"\(within)\"") }
            return try press(buttons[index - 1])
        case .expectDisabled(let label, let index):
            let element = try resolve(label, index: index, within: nil)
            guard attribute(element, kAXEnabledAttribute) as? Bool == false else { throw .retryable("enabled") }
            return nil
        case .expectChecked(let label):
            let controls = try scopedMatches(label, within: nil).filter {
                let role = attribute($0, kAXRoleAttribute) as? String
                return role == kAXCheckBoxRole || role == kAXRadioButtonRole
            }
            guard controls.count <= 1 else { throw .fatal("ambiguous: \(controls.count) checkboxes or radio buttons for \"\(label)\"") }
            guard let element = controls.first,
                  attribute(element, kAXEnabledAttribute) as? Bool == true,
                  (attribute(element, kAXValueAttribute) as? NSNumber)?.boolValue == true else {
                throw .retryable("\"\(label)\" is not an enabled, checked checkbox or radio button")
            }
            return nil
        case .expectUnchecked(let label):
            let element = try resolve(label, index: nil, within: nil)
            guard attribute(element, kAXRoleAttribute) as? String == kAXCheckBoxRole,
                  attribute(element, kAXEnabledAttribute) as? Bool == true,
                  (attribute(element, kAXValueAttribute) as? NSNumber)?.intValue == 0 else {
                throw .retryable("\"\(label)\" is not an enabled, unchecked checkbox")
            }
            return nil
        case .expectSlider(let label, let comparison, let expected):
            let sliders = allElements().filter { matches($0, exact: label) && attribute($0, kAXRoleAttribute) as? String == kAXSliderRole }
            guard sliders.count == 1, let value = attribute(sliders[0], kAXValueAttribute) else {
                throw .retryable("\(sliders.count) sliders labelled \"\(label)\"")
            }
            let actual = (value as? NSNumber)?.doubleValue ?? (value as? String).flatMap(Double.init) ?? .nan
            guard comparison.matches(actual, expected) else { throw .retryable("\(label) is \(actual)") }
            return "\(label) is \(actual)"
        case .expectPlayhead(let slider, let within):
            let sliders = allElements().filter { matches($0, exact: slider) && attribute($0, kAXRoleAttribute) as? String == kAXSliderRole }
            guard sliders.count == 1, let value = attribute(sliders[0], kAXValueAttribute) else {
                throw .retryable("\(sliders.count) sliders labelled \"\(slider)\"")
            }
            let position = (value as? NSNumber)?.doubleValue ?? (value as? String).flatMap(Double.init) ?? .nan
            let scope = try resolveScope(within)
            let lines = allElements(from: scope).dropFirst().compactMap { element -> PlayheadLine? in
                guard attribute(element, kAXRoleAttribute) as? String == kAXButtonRole,
                      let start = labelValues(element).lazy.compactMap(lineStartSeconds).first else { return nil }
                let current = (attribute(element, "AXARIACurrent") as? String).map { !$0.isEmpty && $0 != "false" } ?? false
                return PlayheadLine(start: start, current: current)
            }
            if let reason = playheadDisagreement(position: position, lines: lines) { throw .retryable(reason) }
            let highlighted = lines.firstIndex(where: \.current).map { "line \($0 + 1) at \(lines[$0].start)s" } ?? "none"
            return "playhead \(position)s, highlighted \(highlighted) of \(lines.count)"
        case .play(let path, let loop):
            let file = try resolvePlayPath(path, cwd: URL(fileURLWithPath: FileManager.default.currentDirectoryPath))
            do { try player.start(file, loop: loop) }
            catch let error as DriverError { throw error }
            catch { throw .fatal("play: could not start afplay: \(error.localizedDescription)") }
            return file.path
        case .stopAudio:
            player.stop()
            return nil
        case .forceQuit:
            releaseFixtureWriter()
            player.stop()
            lifecycle.forceQuit()
            application = nil
            keychainHandled = false
            return nil
        case .quit:
            releaseFixtureWriter()
            player.stop()
            lifecycle.quit()
            application = nil
            keychainHandled = false
            return nil
        case .press(let label, let within, let windowOnly):
            try answerKeychainPrompt()
            let matches = try scopedMatches(label, within: within, scopeRole: windowOnly ? kAXWindowRole : nil)
            let element: AXUIElement
            switch pickPress(matches, isEnabled: { attribute($0, kAXEnabledAttribute) as? Bool == true }, supportsPress: supportsPress) {
            case .found(let value): element = value
            case .none: throw .retryable("no enabled AXPress match for \"\(label)\"")
            case .ambiguous(let count): throw .fatal("ambiguous: \(count) enabled AXPress matches for \"\(label)\"")
            }
            guard AXUIElementPerformAction(element, kAXPressAction as CFString) == .success else {
                throw .retryable("could not press \"\(label)\" via Accessibility")
            }
            return nil
        case .waitForAppExit:
            // Drain AppKit's termination notifications before checking its running-app list.
            _ = RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.05))
            guard NSRunningApplication.runningApplications(withBundleIdentifier: "com.app.scribular.tauri").isEmpty else {
                throw .retryable("Scribular is still registered as running")
            }
            application = nil
            return nil
        case .click(let label, let index, let within):
            try answerKeychainPrompt()
            let element = try resolve(label, index: index, within: within, preferPressable: true)
            // a click on a disabled button is silently dropped; wait for it like any other UI state
            if attribute(element, kAXEnabledAttribute) as? Bool == false { throw .retryable("disabled") }
            // WebKit reports frames for off-screen content; scroll first so the click lands on the element
            if AXUIElementPerformAction(element, "AXScrollToVisible" as CFString) == .success { Thread.sleep(forTimeInterval: 0.2) }
            guard let frame = frame(of: element) else { throw .retryable("not found") }
            return try click(element, at: CGPoint(x: frame.midX, y: frame.midY))
        case .hover(let label):
            let element = try resolve(label, index: nil, within: nil)
            if AXUIElementPerformAction(element, "AXScrollToVisible" as CFString) == .success { Thread.sleep(forTimeInterval: 0.2) }
            guard let frame = frame(of: element) else { throw .retryable("not found") }
            let point = CGPoint(x: frame.midX, y: frame.midY)
            try guardClick(at: point, target: element)
            guard let event = CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: point, mouseButton: .left) else {
                throw .fatal("could not create mouse move event")
            }
            event.post(tap: .cgSessionEventTap)
            return nil
        case .pickApp(let app):
            if allElements().contains(where: { matches($0, exact: "Choose a call app") }) {
                return try perform(.pickCallApp(app), deadline: deadline)
            }
            if popupMenuOpen() {
                _ = try perform(.key(KeyCombo(modifiers: [], key: "escape")))
                let closed = waitUntil(timeout: remaining(2)) { !popupMenuOpen() }
                Thread.sleep(forTimeInterval: remaining(1))
                guard closed && !popupMenuOpen() else { throw .retryable("a menu is still open") }
            }
            if let picker = try appPicker(), (attribute(picker, kAXValueAttribute) as? String) == app { return nil }
            guard remaining(1) > 0 else { throw .retryable("app selection timed out") }
            _ = try perform(.click(label: "Refresh", index: nil, within: nil))
            Thread.sleep(forTimeInterval: remaining(2.5))
            guard remaining(1) > 0 else { throw .retryable("app selection timed out") }
            guard let picker = try appPicker() else { throw .retryable("picker not found") }
            guard let frame = frame(of: picker) else { throw .retryable("picker not visible") }
            try click(at: CGPoint(x: frame.midX, y: frame.midY))
            guard waitUntil(timeout: remaining(3), { popupMenuOpen() }) else { throw .retryable("picker menu did not open") }
            Thread.sleep(forTimeInterval: remaining(0.3))
            _ = try perform(.type(app))
            Thread.sleep(forTimeInterval: remaining(0.3))
            _ = try perform(.key(KeyCombo(modifiers: [], key: "enter")))
            var closed = waitUntil(timeout: remaining(2)) { !popupMenuOpen() }
            if !closed {
                _ = try perform(.key(KeyCombo(modifiers: [], key: "escape")))
                closed = waitUntil(timeout: remaining(2)) { !popupMenuOpen() }
            }
            Thread.sleep(forTimeInterval: remaining(1))
            guard closed && !popupMenuOpen() else { throw .retryable("a menu is still open") }
            let value = attribute(picker, kAXValueAttribute) as? String ?? "(unavailable)"
            guard value == app else { throw .retryable("picker shows \"\(value)\"") }
            return nil
        case .pickCallApp(let app):
            let picker = "Choose a call app"
            guard remaining(1) > 0 else { throw .retryable("app selection timed out") }
            do {
                return try perform(.click(label: app, index: nil, within: picker))
            } catch .retryable("not found") {
                let timeout = "Listing app audio sources timed out."
                let listTimedOut = { self.allElements().contains { self.matches($0, substring: timeout) } }
                guard listTimedOut() else { throw .retryable("call app \"\(app)\" not found") }
                guard remaining(1) > 0 else { throw .retryable("app selection timed out") }
                _ = try perform(.click(label: "Refresh", index: nil, within: picker))
                // Allow one second for the AX update after the 45-second backend deadline.
                let refreshDeadline = Date().addingTimeInterval(remaining(46))
                guard waitUntil(timeout: refreshDeadline.timeIntervalSinceNow, interval: 0.25, { !listTimedOut() }),
                      Date() < refreshDeadline else {
                    throw .retryable("call app \"\(app)\": app list timed out after Refresh")
                }
                return try perform(.click(label: app, index: nil, within: picker))
            }
        case .typeVerified(let text, let within), .pasteVerified(let text, let within):
            let scope = try resolveScope(within)
            guard let app = application, NSWorkspace.shared.frontmostApplication?.processIdentifier == app.processIdentifier,
                  let field = allElements(from: scope).first(where: {
                      let role = attribute($0, kAXRoleAttribute) as? String
                      return (role == kAXTextAreaRole || role == kAXTextFieldRole) &&
                          attribute($0, kAXFocusedAttribute) as? Bool == true
                  }), let value = attribute(field, kAXValueAttribute) as? String else {
                throw .retryable("no focused text control in scope")
            }
            if case .pasteVerified = command {
                if !value.utf8.elementsEqual(text.utf8) {
                    try paste(text, replacing: value, in: field)
                }
                return nil
            }
            if value == text { return nil }
            // Replace a partial value on retry rather than appending a second request.
            if !value.isEmpty { _ = try perform(.key(KeyCombo(modifiers: [.cmd], key: "a"))) }
            _ = try perform(.type(text))
            guard waitUntil(timeout: 1, { attribute(field, kAXValueAttribute) as? String == text }) else {
                throw .retryable("focused text control does not contain the exact input")
            }
            return nil
        case .typeFilePath(let path):
            guard let app = application,
                  NSWorkspace.shared.frontmostApplication?.processIdentifier == app.processIdentifier else {
                throw .retryable("Scribular is not frontmost yet")
            }
            let file = try fixtureFileURL(path)
            return try perform(.type(file.path))
        case .pasteFilePath(let path):
            guard let app = appElement(),
                  NSWorkspace.shared.frontmostApplication?.processIdentifier == application?.processIdentifier,
                  let focused = axElement(attribute(app, kAXFocusedUIElementAttribute)),
                  attribute(focused, kAXRoleAttribute) as? String == kAXTextFieldRole else {
                throw .retryable("Scribular's path field is not focused")
            }
            let file = try fixtureFileURL(path)
            let pasteboard = NSPasteboard.general
            let saved = (pasteboard.pasteboardItems ?? []).map { item in
                let copy = NSPasteboardItem()
                for type in item.types {
                    if let data = item.data(forType: type) { copy.setData(data, forType: type) }
                }
                return copy
            }
            pasteboard.clearContents()
            var change = pasteboard.changeCount
            defer {
                if pasteboard.changeCount == change {
                    pasteboard.clearContents()
                    if !saved.isEmpty { pasteboard.writeObjects(saved) }
                }
            }
            guard pasteboard.setString(file.path, forType: .string) else { throw .fatal("could not paste fixture path") }
            change = pasteboard.changeCount
            _ = try perform(.key(KeyCombo(modifiers: [.cmd], key: "a")))
            _ = try perform(.key(KeyCombo(modifiers: [.cmd], key: "v")))
            guard waitUntil(timeout: 2, { (attribute(focused, kAXValueAttribute) as? String) == file.path }) else {
                throw .retryable("fixture path did not reach the focused field")
            }
            return nil
        case .dropFile(let path, let label):
            return try dropFile(path, on: label)
        case .type(let text):
            for character in text {
                guard let down = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: true),
                      let up = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: false) else { throw .fatal("could not create keyboard event") }
                // nil-source events inherit session modifier state; a stuck flag (seen: numeric-pad) makes WebKit drop the text
                down.flags = []
                up.flags = []
                var units = Array(String(character).utf16)
                down.keyboardSetUnicodeString(stringLength: units.count, unicodeString: &units)
                up.keyboardSetUnicodeString(stringLength: units.count, unicodeString: &units)
                down.post(tap: .cgSessionEventTap)
                up.post(tap: .cgSessionEventTap)
            }
            return nil
        case .key(let combo):
            guard let code = keyCodes[combo.key] else { throw .fatal("unsupported key: \(combo.key)") }
            let flags = combo.modifiers.reduce(into: CGEventFlags()) { flags, modifier in
                switch modifier {
                case .cmd: flags.insert(.maskCommand)
                case .shift: flags.insert(.maskShift)
                case .option: flags.insert(.maskAlternate)
                case .ctrl: flags.insert(.maskControl)
                }
            }
            guard let down = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: true),
                  let up = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: false) else { throw .fatal("could not create keyboard event") }
            down.flags = flags
            up.flags = flags
            down.post(tap: .cgSessionEventTap)
            up.post(tap: .cgSessionEventTap)
            return nil
        case .keyWhileButton(let combo, let label, let within):
            let scope = try resolveScope(within)
            guard allElements(from: scope).contains(where: {
                matches($0, exact: label) && attribute($0, kAXRoleAttribute) as? String == kAXButtonRole &&
                    attribute($0, kAXEnabledAttribute) as? Bool == true
            }) else { throw .retryable("enabled button \"\(label)\" not found in \"\(within)\"") }
            return try perform(.key(combo))
        case .claimHotkey(let combo):
            guard claimedHotkey == nil else { throw .fatal("this run already claimed a hotkey") }
            guard let code = keyCodes[combo.key] else { throw .fatal("unsupported key: \(combo.key)") }
            let modifiers = combo.modifiers.reduce(UInt32(0)) { flags, modifier in
                switch modifier {
                case .cmd: flags | UInt32(cmdKey)
                case .shift: flags | UInt32(shiftKey)
                case .option: flags | UInt32(optionKey)
                case .ctrl: flags | UInt32(controlKey)
                }
            }
            let status = RegisterEventHotKey(
                UInt32(code), modifiers, EventHotKeyID(signature: 0x55495453, id: 1),
                GetApplicationEventTarget(), UInt32(kEventHotKeyExclusive), &claimedHotkey
            )
            guard status == noErr, claimedHotkey != nil else {
                throw .fatal("macOS could not reserve the test hotkey (OSStatus \(status))")
            }
            return nil
        case .expect(let label):
            guard allElements().contains(where: { matches($0, substring: label) }) else { throw .retryable("not found") }
            return nil
        case .expectNot(let label):
            guard !allElements().contains(where: { matches($0, substring: label) }) else { throw .retryable("still visible") }
            return nil
        case .expectWithin(let label, let within, let present):
            let scope = try resolveScope(within)
            let found = allElements(from: scope).dropFirst().contains { matches($0, substring: label) }
            guard found == present else { throw .retryable(present ? "not found" : "still visible") }
            return nil
        case .expectInWindowBounds(let label, let buttonOnly):
            let element = try resolveScope(label, role: buttonOnly ? kAXButtonRole : nil)
            guard let elementFrame = frame(of: element),
                  let app = appElement(),
                  let window = axElement(attribute(element, kAXWindowAttribute))
                    ?? axElement(attribute(app, kAXFocusedWindowAttribute)),
                  let windowFrame = frame(of: window) else {
                throw .retryable("could not read the element and window frames")
            }
            guard windowFrame.contains(elementFrame) else {
                throw .retryable("element frame \(elementFrame) extends beyond window frame \(windowFrame)")
            }
            return "\(label) fits within the \(Int(windowFrame.width)) × \(Int(windowFrame.height)) point window"
        case .expectStableButtonFrame(let label, let within):
            let scope = try resolveScope(within)
            let buttons = allElements(from: scope).filter {
                attribute($0, kAXRoleAttribute) as? String == kAXButtonRole && matches($0, substring: label)
            }
            guard buttons.count == 1, let button = buttons.first, let buttonFrame = frame(of: button),
                  let app = appElement(),
                  let window = axElement(attribute(app, kAXFocusedWindowAttribute)),
                  let windowFrame = frame(of: window), windowFrame.contains(buttonFrame) else {
                throw .retryable("expected one fully visible button matching \"\(label)\" in \"\(within)\"")
            }
            let relative = buttonFrame.offsetBy(dx: -windowFrame.minX, dy: -windowFrame.minY)
            if let baseline = buttonFrames[within]?[label], baseline != relative {
                throw .retryable("button frame changed from \(baseline) to \(relative)")
            }
            buttonFrames[within, default: [:]][label] = relative
            return "frame \(relative), window width \(windowFrame.width) pt"
        case .scrollDown(let label):
            let element = try resolve(label, index: nil, within: nil)
            guard let rect = frame(of: element) else { throw .retryable("scroll target has no frame") }
            let point = CGPoint(x: rect.midX, y: rect.midY)
            try guardClick(at: point, target: element)
            guard let wheel = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1,
                                      wheel1: -4000, wheel2: 0, wheel3: 0) else {
                throw .fatal("could not create scroll event")
            }
            wheel.flags = []
            wheel.location = point
            wheel.post(tap: .cgSessionEventTap)
            return "posted scroll wheel over \"\(label)\""
        case .expectAlert(let text):
            let found = allElements().contains { element in
                attribute(element, kAXSubroleAttribute) as? String == "AXApplicationAlert" &&
                    allElements(from: element).contains(where: { matches($0, substring: text) })
            }
            guard found else { throw .retryable("text not found in an AXApplicationAlert") }
            return "AXApplicationAlert"
        case .expectClipboardMatches(let prefix):
            let texts = allElements().compactMap { element -> String? in
                guard attribute(element, kAXRoleAttribute) as? String == kAXStaticTextRole,
                      let text = attribute(element, kAXValueAttribute) as? String, text.hasPrefix(prefix) else { return nil }
                return text
            }
            guard texts.count <= 1 else { throw .fatal("more than one text value starts with that prefix") }
            guard let text = texts.first else { throw .retryable("no text starts with that prefix") }
            guard let clipboard = NSPasteboard.general.string(forType: .string), clipboard.utf8.elementsEqual(text.utf8) else {
                throw .retryable("clipboard differs from the full text")
            }
            return nil
        case .expectReadOnlyText(let label):
            let elements = allElements().filter { matches($0, exact: label) }
            guard !elements.contains(where: {
                let role = attribute($0, kAXRoleAttribute) as? String
                return role == kAXTextAreaRole || role == kAXTextFieldRole
            }) else { throw .retryable("found a text input named \"\(label)\"") }
            guard elements.contains(where: { element in
                guard let children = attribute(element, kAXChildrenAttribute) as? [AXUIElement], !children.isEmpty else { return false }
                return children.allSatisfy {
                    attribute($0, kAXRoleAttribute) as? String == kAXStaticTextRole &&
                        !(attribute($0, kAXValueAttribute) as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                }
            }) else { throw .retryable("no static text in \"\(label)\"") }
            return nil
        case .wait(let seconds):
            Thread.sleep(forTimeInterval: seconds)
            return nil
        case .pause, .pace:
            throw .fatal("pacing commands are handled by the runner")
        case .closeWindow:
            guard let app = appElement(), let focused = axElement(attribute(app, kAXFocusedWindowAttribute)),
                  let close = axElement(attribute(focused, kAXCloseButtonAttribute)),
                  let rect = frame(of: close) else { throw .retryable("close button not found") }
            try click(at: CGPoint(x: rect.midX, y: rect.midY))
            return nil
        case .reopenApp:
            try lifecycle.reopen()
            return nil
        case .handleKeychain:
            guard waitUntil(timeout: 5, { keychainWindow() != nil }) else { return "no prompt" }
            try answerKeychainPrompt()
            return nil
        case .labels:
            return labelListing()
        case .dumpFictionalText(let within):
            let scope = try resolveScope(within)
            let texts = allElements(from: scope).compactMap { element -> String? in
                guard attribute(element, kAXRoleAttribute) as? String == kAXStaticTextRole else { return nil }
                return attribute(element, kAXValueAttribute) as? String
            }.filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
            guard !texts.isEmpty else { throw .fatal("no static text in scope") }
            return "\n" + texts.joined(separator: "\n")
        case .dumpFictionalTextStartingWith(let prefix):
            let texts = allElements().compactMap { element -> String? in
                guard attribute(element, kAXRoleAttribute) as? String == kAXStaticTextRole,
                      let text = attribute(element, kAXValueAttribute) as? String, text.hasPrefix(prefix) else { return nil }
                return text
            }
            switch pick(texts, index: nil) {
            case .none: throw .retryable("no static text starts with the prefix")
            case .ambiguous: throw .fatal("more than one static text value starts with the prefix")
            case .found(let text): return "\n" + text
            }
        case .screenshot:
            throw .fatal("screenshot is handled by the runner")
        case .expectStatusItem(let help):
            guard statusItem(help) != nil else { throw .retryable("status item \"\(help)\" not found; AXHelp present: \(statusItemHelpValues())") }
            return nil
        case .statusItemClick(let help):
            guard let item = statusItem(help) else { throw .retryable("status item \"\(help)\" not found; AXHelp present: \(statusItemHelpValues())") }
            guard AXUIElementPerformAction(item, "AXPress" as CFString) == .success else { throw .fatal("could not press status item \"\(help)\"") }
            return nil
        case .statusItemMouseClick(let help):
            guard let item = statusItem(help) else { throw .retryable("status item \"\(help)\" not found; AXHelp present: \(statusItemHelpValues())") }
            guard let rect = frame(of: item) else { throw .retryable("status item \"\(help)\" has no accessibility frame") }
            try click(at: CGPoint(x: rect.midX, y: rect.midY))
            return nil
        case .backgroundStatusItemClick(let help), .openStatusMenu(let help):
            guard let item = statusItem(help), let rect = frame(of: item), !rect.isEmpty else {
                throw .retryable("status item \"\(help)\" has no accessible frame")
            }
            try answerKeychainPrompt()
            guard keychainWindow() == nil else { throw .retryable("keychain prompt covers the desktop") }
            let system = AXUIElementCreateSystemWide()
            var covered: String?
            // A Control Center overlay can cover the center while leaving part of the status item clickable.
            for x in [rect.midX, rect.midX + rect.width / 4, rect.midX - rect.width / 4] {
                let point = CGPoint(x: x, y: rect.midY)
                var hit: AXUIElement?
                guard AXUIElementCopyElementAtPosition(system, Float(point.x), Float(point.y), &hit) == .success,
                      let hit else { continue }
                var hitPID: pid_t = 0
                _ = AXUIElementGetPid(hit, &hitPID)
                let owner = NSRunningApplication(processIdentifier: hitPID)
                let role = attribute(hit, kAXRoleAttribute) as? String
                let menuBarProxy = owner?.bundleIdentifier == "com.apple.controlcenter"
                    && role == kAXMenuBarItemRole && frame(of: hit) == rect
                guard CFEqual(item, hit) || menuBarProxy else {
                    covered = covered ?? "\(owner?.localizedName ?? "an unknown app") (\(role ?? "unknown role"))"
                    continue
                }
                if case .openStatusMenu = command {
                    try postStatusMenuClick(at: point)
                } else {
                    try postClick(at: point)
                }
                return nil
            }
            if let covered { throw .retryable("status item \"\(help)\" is covered by \(covered)") }
            throw .retryable("could not hit-test status item \"\(help)\"")
        case .expectNotification(let text):
            guard notificationTexts().contains(where: { $0.localizedCaseInsensitiveContains(text) }) else { throw .retryable("notification text not found: \"\(text)\"") }
            return nil
        case .expectFrontmost(let bundle):
            let active = NSWorkspace.shared.frontmostApplication?.bundleIdentifier
            guard active == bundle else {
                throw .retryable("expected frontmost bundle \(bundle), found \(active ?? "none")")
            }
            return nil
        case .expectActiveApp(let bundle):
            // NSWorkspace delivers activation updates on the run loop.
            _ = RunLoop.current.run(mode: .default, before: Date().addingTimeInterval(0.1))
            let active = NSWorkspace.shared.frontmostApplication?.bundleIdentifier
            guard active == bundle else {
                throw .retryable("expected active bundle \(bundle), found \(active ?? "none")")
            }
            return nil
        case .holdFixtureDatabaseWriter:
            try holdFixtureWriter()
            return nil
        case .releaseFixtureDatabaseWriter:
            releaseFixtureWriter()
            return nil
        case .fixtureBackground(let hide):
            return try fixtureBackground(hide: hide)
        case .observeNoNotification(let text, let seconds):
            let found = waitUntil(timeout: seconds) {
                notificationTexts().contains { $0.localizedCaseInsensitiveContains(text) }
            }
            if found { throw .fatal("unexpected notification matching \"\(text)\"") }
            return nil
        case .dockClick(let title):
            let items = dockItems()
            let matches = items.filter { attribute($0, kAXTitleAttribute) as? String == title }
            guard matches.count == 1 else {
                let titles = (matches.isEmpty ? items : matches).compactMap { attribute($0, kAXTitleAttribute) as? String }
                throw .fatal("Dock item \"\(title)\" matched \(matches.count) items; matching titles: \(titles)")
            }
            guard AXUIElementPerformAction(matches[0], "AXPress" as CFString) == .success else { throw .fatal("could not press Dock item \"\(title)\"") }
            return nil
        case .expectDockItem(let title, let present):
            let titles = dockItems().compactMap { attribute($0, kAXTitleAttribute) as? String }
            guard titles.contains(where: { !$0.isEmpty }) else { throw .retryable("Dock exposes no item titles over Accessibility") }
            guard titles.contains(title) == present else {
                throw .retryable("Dock item \"\(title)\" is \(present ? "missing" : "still present")")
            }
            return nil
        case .screenshotMenubar(let name):
            return try surfaceScreenshot(name: name ?? "menubar", menubar: true)
        case .screenshotScreen(let name):
            return try surfaceScreenshot(name: name ?? "screen", menubar: false)
        }
    }

    private func fixtureFileURL(_ path: String) throws(DriverError) -> URL {
        let cwd = URL(fileURLWithPath: FileManager.default.currentDirectoryPath, isDirectory: true)
        let file = URL(fileURLWithPath: path, relativeTo: cwd).standardizedFileURL
        guard (try? file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true else {
            throw .fatal("fixture path is not a regular file")
        }
        return file
    }

    private func dropFile(_ path: String, on label: String) throws(DriverError) -> String? {
        guard lifecycle.usesFreshProfile, let app = application else {
            throw .fatal("file drops require a fresh fixture launch")
        }
        let file = try fixtureFileURL(path)
        let target = try resolve(label, index: nil, within: nil)
        _ = AXUIElementPerformAction(target, "AXScrollToVisible" as CFString)
        guard let rect = frame(of: target), let screen = NSScreen.screens.first else { throw .retryable("drop target is not visible") }
        let destination = CGPoint(x: rect.midX, y: rect.midY)
        let system = AXUIElementCreateSystemWide()
        func owner(at point: CGPoint) -> pid_t? {
            var hit: AXUIElement?
            guard AXUIElementCopyElementAtPosition(system, Float(point.x), Float(point.y), &hit) == .success, let hit else { return nil }
            var pid: pid_t = 0
            return AXUIElementGetPid(hit, &pid) == .success ? pid : nil
        }
        guard owner(at: destination) == app.processIdentifier else { throw .retryable("drop target is covered") }
        NSWorkspace.shared.activateFileViewerSelecting([file])
        defer { app.activate() }
        guard let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first else {
            throw .retryable("Finder did not open the fixture")
        }
        let finderAX = AXUIElementCreateApplication(finder.processIdentifier)
        var window: AXUIElement?
        guard waitUntil(timeout: 3, {
            guard let focused = axElement(attribute(finderAX, kAXFocusedWindowAttribute)),
                  allElements(from: focused).contains(where: { matches($0, exact: file.lastPathComponent) }) else { return false }
            window = focused
            return true
        }), let window, let original = frame(of: window) else { throw .retryable("Finder did not reveal the fixture") }
        func move(_ point: CGPoint) -> Bool {
            var position = point
            guard let value = AXValueCreate(.cgPoint, &position) else { return false }
            return AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, value) == .success
        }
        var moved = false
        defer { if moved { _ = move(original.origin) } }
        if owner(at: destination) != app.processIdentifier {
            let x = destination.x > screen.frame.midX ? 0 : screen.frame.maxX - original.width
            moved = move(CGPoint(x: max(0, x), y: 40))
            guard moved, waitUntil(timeout: 2, { owner(at: destination) == app.processIdentifier }) else {
                throw .retryable("Finder covers the drop target")
            }
        }
        guard let start = allElements(from: window).lazy.filter({ self.matches($0, exact: file.lastPathComponent) })
            .compactMap({ self.frame(of: $0) }).map({ CGPoint(x: min($0.minX + 12, $0.midX), y: $0.midY) })
            .first(where: { owner(at: $0) == finder.processIdentifier }) else { throw .retryable("fixture is not visible in Finder") }
        func post(_ kind: CGEventType, at point: CGPoint) -> Bool {
            guard let event = CGEvent(mouseEventSource: nil, mouseType: kind, mouseCursorPosition: point, mouseButton: .left) else { return false }
            event.flags = []
            event.setIntegerValueField(.mouseEventClickState, value: 1)
            event.post(tap: .cgSessionEventTap)
            return true
        }
        let dragPasteboard = NSPasteboard(name: .drag)
        let before = dragPasteboard.changeCount
        guard post(.mouseMoved, at: start), post(.leftMouseDown, at: start) else { throw .fatal("could not start Finder drag") }
        var dropped = false
        defer {
            if !dropped {
                _ = try? perform(.key(KeyCombo(modifiers: [], key: "escape")))
                _ = post(.leftMouseUp, at: start)
            }
        }
        Thread.sleep(forTimeInterval: 0.15)
        for step in 1...20 {
            let progress = CGFloat(step) / 20
            let point = CGPoint(x: start.x + (destination.x - start.x) * progress, y: start.y + (destination.y - start.y) * progress)
            guard post(.leftMouseDragged, at: point) else { throw .fatal("could not drag fixture") }
            Thread.sleep(forTimeInterval: 0.05)
        }
        Thread.sleep(forTimeInterval: 0.3) // let WebKit negotiate the drop before releasing
        guard dragPasteboard.changeCount != before else { throw .retryable("Finder did not start a file drag") }
        guard owner(at: destination) == app.processIdentifier else { throw .retryable("drop target became covered") }
        dropped = post(.leftMouseUp, at: destination)
        guard dropped else { throw .fatal("could not drop fixture") }
        Thread.sleep(forTimeInterval: 0.25)
        return nil
    }

    private func fixtureBackground(hide: Bool) throws(DriverError) -> String {
        guard lifecycle.usesFreshProfile else { throw .fatal("background inspection requires a fresh fixture launch") }
        if hide, appElement() != nil { throw .fatal("quit before hiding the fixture background") }
        let fm = FileManager.default
        let checkout = URL(fileURLWithPath: fm.currentDirectoryPath).lastPathComponent
        let root = fm.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/com.app.scribular.tauri")
        let dirs = ["dev/\(checkout)/Backgrounds", "Backgrounds"].map(root.appendingPathComponent).filter { fm.fileExists(atPath: $0.path) }
        do {
            guard dirs.count == 1, let dir = dirs.first, let picture = try soleOwnedBackground(in: dir) else {
                throw DriverError.fatal("expected exactly one owned fixture picture")
            }
            if hide { try fm.moveItem(at: picture, to: runDir.appendingPathComponent("hidden-\(picture.lastPathComponent)")) }
            return picture.lastPathComponent
        } catch let error as DriverError { throw error }
        catch { throw .fatal("could not inspect or move the fixture picture") }
    }

    private func holdFixtureWriter() throws(DriverError) {
        guard lifecycle.usesFreshProfile else { throw .fatal("database lock requires a fresh fixture launch") }
        guard fixtureWriter == nil else { return }
        let checkout = URL(fileURLWithPath: FileManager.default.currentDirectoryPath).lastPathComponent
        let appData = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(
            "Library/Application Support/com.app.scribular.tauri"
        )
        let paths = ["dev/\(checkout)/scribular.db-shm", "scribular.db-shm"].map(appData.appendingPathComponent)
        guard let walIndex = paths.first(where: { FileManager.default.fileExists(atPath: $0.path) }) else {
            throw .retryable("fixture WAL index is unavailable")
        }
        let fd = open(walIndex.path, O_RDWR | O_NOFOLLOW)
        guard fd >= 0 else { throw .retryable("fixture WAL index is unavailable") }
        // SQLite assigns the WAL writer the first POSIX lock byte in the index header.
        guard lseek(fd, 120, SEEK_SET) == 120, lockf(fd, F_TLOCK, 1) == 0 else {
            close(fd)
            throw .retryable("fixture WAL writer is busy")
        }
        fixtureWriter = fd
    }

    private func releaseFixtureWriter() {
        if let fixtureWriter { close(fixtureWriter) }
        fixtureWriter = nil
    }

    private func statusItem(_ help: String) -> AXUIElement? {
        guard let app = appElement(), let extras = axElement(attribute(app, "AXExtrasMenuBar")),
              let children = attribute(extras, kAXChildrenAttribute) as? [AXUIElement] else { return nil }
        return children.first { attribute($0, "AXHelp") as? String == help }
    }

    private func statusItemHelpValues() -> [String] {
        guard let app = appElement(), let extras = axElement(attribute(app, "AXExtrasMenuBar")),
              let children = attribute(extras, kAXChildrenAttribute) as? [AXUIElement] else { return [] }
        return children.compactMap { attribute($0, "AXHelp") as? String }
    }

    private func processElements(bundleID: String) -> [AXUIElement] {
        NSRunningApplication.runningApplications(withBundleIdentifier: bundleID).flatMap { app in
            allElements(from: AXUIElementCreateApplication(app.processIdentifier))
        }
    }

    private func notificationTexts() -> [String] {
        let elements = processElements(bundleID: "com.apple.notificationcenterui")
        let banners = elements.filter {
            ["AXNotificationCenterBanner", "AXNotificationCenterAlert", "AXNotificationCenterAlertStack"].contains(attribute($0, kAXSubroleAttribute) as? String ?? "")
        }
        return banners.flatMap { allElements(from: $0) }.compactMap { element in
            guard attribute(element, kAXRoleAttribute) as? String == "AXStaticText" else { return nil }
            return attribute(element, kAXValueAttribute) as? String
        }
    }

    private func dockItems() -> [AXUIElement] {
        processElements(bundleID: "com.apple.dock").filter {
            attribute($0, kAXRoleAttribute) as? String == "AXDockItem"
        }
    }

    private func surfaceScreenshot(name: String, menubar: Bool) throws(DriverError) -> String {
        let url = runDir.appendingPathComponent("\(name).png")
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
        if menubar {
            guard let screen = NSScreen.screens.first, screen.frame.width > 0 else { throw .fatal("menu bar display width is unavailable") }
            process.arguments = ["-x", "-R0,0,\(Int(screen.frame.width)),40", url.path]
        } else {
            process.arguments = ["-x", url.path]
        }
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        do { try process.run() } catch { throw .fatal("screencapture failed: \(error.localizedDescription)") }
        process.waitUntilExit()
        guard process.terminationStatus == 0 else { throw .fatal("screencapture exited \(process.terminationStatus)") }
        return url.path
    }

    func visibleLabels() -> [String] {
        var seen = Set<String>()
        return allElements().flatMap(labelValues).filter { !$0.isEmpty && seen.insert($0).inserted }
    }

    func screenshot(to url: URL) throws {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
        var arguments = ["-x"]
        // crop to the app window's screen region (overlapping windows can still appear); a keychain prompt or a missing window needs the full screen
        let keychainPrompt = !NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.SecurityAgent").isEmpty
        if !keychainPrompt, let app = appElement(),
           let window = axElement(attribute(app, kAXFocusedWindowAttribute)) ?? (attribute(app, kAXWindowsAttribute) as? [AXUIElement])?.first,
           let rect = frame(of: window) {
            arguments += ["-R", "\(Int(rect.minX)),\(Int(rect.minY)),\(Int(rect.width)),\(Int(rect.height))"]
        }
        process.arguments = arguments + [url.path]
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        try process.run()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else { throw NSError(domain: "uitest.screenshot", code: Int(process.terminationStatus)) }
    }

    private var keyCodes: [String: CGKeyCode] {
        ["a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9,
         "b": 11, "q": 12, "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19,
         "3": 20, "4": 21, "6": 22, "5": 23, "=": 24, "9": 25, "7": 26, "-": 27, "8": 28,
         "0": 29, "]": 30, "o": 31, "u": 32, "[": 33, "i": 34, "p": 35, "enter": 36,
         "l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44,
         "n": 45, "m": 46, ".": 47, "tab": 48, "space": 49, "`": 50, "delete": 51,
         "escape": 53, "right": 124, "left": 123, "down": 125, "up": 126]
    }

    private func paste(_ text: String, replacing value: String, in field: AXUIElement) throws(DriverError) {
        let clipboard = NSPasteboard.general
        let previousChange = clipboard.changeCount
        var previous: [NSPasteboardItem] = []
        for item in clipboard.pasteboardItems ?? [] {
            let copy = NSPasteboardItem()
            for type in item.types {
                guard let data = item.data(forType: type), copy.setData(data, forType: type) else {
                    throw .fatal("could not preserve a clipboard item before pasting")
                }
            }
            previous.append(copy)
        }
        guard let app = application, NSWorkspace.shared.frontmostApplication?.processIdentifier == app.processIdentifier,
              attribute(field, kAXFocusedAttribute) as? Bool == true else {
            throw .retryable("text control lost focus before pasting")
        }
        guard clipboard.changeCount == previousChange else { throw .retryable("clipboard changed before pasting") }
        clipboard.clearContents()
        let written = clipboard.setString(text, forType: .string)
        let ownedChange = clipboard.changeCount
        let result = Result<Void, DriverError> { () throws(DriverError) in
            guard written else { throw .fatal("could not set clipboard text") }
            if !value.isEmpty { _ = try perform(.key(KeyCombo(modifiers: [.cmd], key: "a"))) }
            // Paste bypasses WebKit's smart punctuation and sends a normal input event.
            _ = try perform(.key(KeyCombo(modifiers: [.cmd], key: "v")))
            guard waitUntil(timeout: 1, {
                (attribute(field, kAXValueAttribute) as? String)?.utf8.elementsEqual(text.utf8) == true
            }) else { throw .retryable("focused text control does not contain the exact pasted input") }
        }
        if clipboard.changeCount == ownedChange {
            clipboard.clearContents()
            guard previous.isEmpty || clipboard.writeObjects(previous) else {
                throw .fatal("could not restore clipboard items after pasting")
            }
        }
        try result.get()
    }

    private func appElement() -> AXUIElement? {
        if let application, !application.isTerminated { return AXUIElementCreateApplication(application.processIdentifier) }
        guard let found = NSRunningApplication.runningApplications(withBundleIdentifier: "com.app.scribular.tauri").first else { return nil }
        application = found
        return AXUIElementCreateApplication(found.processIdentifier)
    }

    private func popupMenuOpen() -> Bool {
        guard let pid = application?.processIdentifier else { return false }
        let layer = Int(CGWindowLevelForKey(.popUpMenuWindow))
        return (CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]])?.contains {
            ($0[kCGWindowOwnerPID as String] as? Int) == Int(pid) && ($0[kCGWindowLayer as String] as? Int) == layer
        } ?? false
    }

    private func waitUntil(timeout: TimeInterval, interval: TimeInterval = 0.1, _ condition: () -> Bool) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while !condition() {
            let remaining = deadline.timeIntervalSinceNow
            guard remaining > 0 else { return false }
            Thread.sleep(forTimeInterval: min(interval, remaining))
        }
        return true
    }

    private func appPicker() throws(DriverError) -> AXUIElement? {
        let popups = allElements().filter { attribute($0, kAXRoleAttribute) as? String == "AXPopUpButton" }
        let titled = popups.filter { attribute($0, kAXTitleAttribute) as? String == "App" }
        let candidates = titled.isEmpty
            ? popups.filter { attribute($0, kAXValueAttribute) as? String == "Choose an app…" }
            : titled
        switch candidates.count {
        case 0: return nil
        case 1: return candidates[0]
        case let count: throw .fatal("ambiguous: \(count) App pickers")
        }
    }

    private struct AXRef: Hashable {
        let element: AXUIElement
        static func == (lhs: AXRef, rhs: AXRef) -> Bool { CFEqual(lhs.element, rhs.element) }
        func hash(into hasher: inout Hasher) { hasher.combine(CFHash(element)) }
    }

    private func allElements(from root: AXUIElement? = nil) -> [AXUIElement] {
        guard let root = root ?? appElement() else { return [] }
        var result = [AXUIElement]()
        var seen = Set<AXRef>()
        var stack: [(AXUIElement, Int)] = [(root, 0)]
        while let (node, depth) = stack.popLast() {
            guard depth < 64, seen.insert(AXRef(element: node)).inserted else { continue }
            result.append(node)
            if let children = attribute(node, kAXChildrenAttribute) as? [AXUIElement] {
                for child in children.reversed() { stack.append((child, depth + 1)) }
            }
        }
        return result
    }

    private func attribute(_ element: AXUIElement, _ name: String) -> Any? {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
        return value
    }

    private func axElement(_ value: Any?) -> AXUIElement? {
        guard let value else { return nil }
        let reference = value as CFTypeRef
        guard CFGetTypeID(reference) == AXUIElementGetTypeID() else { return nil }
        return unsafeDowncast(reference, to: AXUIElement.self)
    }

    private func axValue(_ value: Any?) -> AXValue? {
        guard let value else { return nil }
        let reference = value as CFTypeRef
        guard CFGetTypeID(reference) == AXValueGetTypeID() else { return nil }
        return unsafeDowncast(reference, to: AXValue.self)
    }

    private func frame(of element: AXUIElement) -> CGRect? {
        guard let position = axValue(attribute(element, kAXPositionAttribute)),
              let size = axValue(attribute(element, kAXSizeAttribute)) else { return nil }
        var origin = CGPoint.zero
        var dimensions = CGSize.zero
        guard AXValueGetValue(position, .cgPoint, &origin), AXValueGetValue(size, .cgSize, &dimensions),
              dimensions.width > 0, dimensions.height > 0 else { return nil }
        return CGRect(origin: origin, size: dimensions)
    }

    /// Every accessible label with its role, one entry per element in tree order: what `click` and `expect` can see.
    private func labelListing() -> String {
        let lines = allElements().filter { frame(of: $0) != nil }.flatMap { element -> [String] in
            let role = (attribute(element, kAXRoleAttribute) as? String ?? "AXUnknown").replacingOccurrences(of: "AX", with: "")
            var seen = Set<String>()  // title/description/value often repeat within one element; distinct elements stay separate for `click ... index N`
            // `click` needs exact labels, so only actionable roles keep full title/description; values and other text are bounded to avoid leaking content into logs
            let actionable = ["Button", "Link", "MenuItem", "MenuBarItem", "CheckBox", "RadioButton", "PopUpButton", "MenuButton", "Tab", "TabGroup", "DisclosureTriangle"].contains(role)
            let entries = [(kAXTitleAttribute, actionable), (kAXDescriptionAttribute, actionable), (kAXValueAttribute, false)].compactMap { name, full -> String? in
                guard let text = (attribute(element, name) as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) else { return nil }
                return full || text.count <= 80 ? text : String(text.prefix(80)) + "…"
            }
            return entries.filter { !$0.isEmpty && seen.insert($0).inserted }.map { label in
                "\(role) \"\(label.replacingOccurrences(of: "\n", with: " "))\""
            }
        }
        return "\(lines.count) labels" + lines.map { "\n  " + $0 }.joined()
    }

    private func labelValues(_ element: AXUIElement) -> [String] {
        [kAXTitleAttribute, kAXDescriptionAttribute, kAXValueAttribute].compactMap {
            (attribute(element, $0) as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
        }
    }

    private func matches(_ element: AXUIElement, exact label: String) -> Bool {
        frame(of: element) != nil && labelValues(element).contains(label)
    }

    private func matches(_ element: AXUIElement, substring label: String) -> Bool {
        frame(of: element) != nil && labelValues(element).contains { $0.localizedCaseInsensitiveContains(label) }
    }

    private func scopedMatches(_ label: String, within: String?, scopeRole: String? = nil) throws(DriverError) -> [AXUIElement] {
        var elements = allElements()
        if let within {
            let labelled = elements.filter {
                matches($0, exact: within) && (scopeRole == nil || attribute($0, kAXRoleAttribute) as? String == scopeRole)
            }
            // A container and its own heading often share a label (aria-label + <p>); keep the outermost
            let scopes = labelled.filter { scope in
                !labelled.contains { other in !CFEqual(other, scope) && allElements(from: other).contains { CFEqual($0, scope) } }
            }
            let scope: AXUIElement
            switch pick(scopes, index: nil) {
            case .none: throw .retryable("scope not found")
            case .ambiguous(let count): throw .fatal("ambiguous: \(count) matches for \"\(within)\"")
            case .found(let value): scope = value
            }
            elements = Array(allElements(from: scope).dropFirst())
        }
        return elements.filter { matches($0, exact: label) }
    }

    private func supportsPress(_ element: AXUIElement) -> Bool {
        var actions: CFArray?
        return AXUIElementCopyActionNames(element, &actions) == .success
            && (actions as? [String])?.contains(kAXPressAction) == true
    }

    private func resolve(_ label: String, index: Int?, within: String?, preferPressable: Bool = false) throws(DriverError) -> AXUIElement {
        let matches = try scopedMatches(label, within: within)
        let result = preferPressable
            ? pickClick(matches, index: index, supportsPress: supportsPress)
            : pick(matches, index: index)
        switch result {
        case .found(let value): return value
        case .none: throw .retryable("not found")
        case .ambiguous(let count): throw .fatal("ambiguous: \(count) matches for \"\(label)\" — add index N or in \"…\"")
        }
    }

    /// The outermost element labelled `within`, as `click ... in` scopes it.
    private func resolveScope(_ within: String, role: String? = nil) throws(DriverError) -> AXUIElement {
        let labelled = allElements().filter {
            matches($0, exact: within) && (role == nil || attribute($0, kAXRoleAttribute) as? String == role)
        }
        let scopes = labelled.filter { scope in
            !labelled.contains { other in !CFEqual(other, scope) && allElements(from: other).contains { CFEqual($0, scope) } }
        }
        switch pick(scopes, index: nil) {
        case .none: throw .retryable("scope not found")
        case .ambiguous(let count): throw .fatal("ambiguous: \(count) matches for \"\(within)\"")
        case .found(let value): return value
        }
    }

    /// `click` on an already resolved element.
    private func press(_ element: AXUIElement) throws(DriverError) -> String? {
        if attribute(element, kAXEnabledAttribute) as? Bool == false { throw .retryable("disabled") }
        if AXUIElementPerformAction(element, "AXScrollToVisible" as CFString) == .success { Thread.sleep(forTimeInterval: 0.2) }
        guard let frame = frame(of: element) else { throw .retryable("not found") }
        return try click(element, at: CGPoint(x: frame.midX, y: frame.midY))
    }

    private func click(at point: CGPoint) throws(DriverError) {
        try guardClick(at: point)
        try postClick(at: point)
    }

    private func click(_ element: AXUIElement, at point: CGPoint) throws(DriverError) -> String? {
        do {
            try guardClick(at: point, target: element)
            try postClick(at: point)
            return nil
        } catch let error {
            guard case .clickBlocked(let failure) = error,
                  ClickGuard.shouldPressAccessibility(for: failure) else {
                if case .clickBlocked(let failure) = error { throw .retryable(failure.message) }
                throw error
            }
            guard AXUIElementPerformAction(element, kAXPressAction as CFString) == .success else { throw error }
            return "pressed via Accessibility (\(failure.message))"
        }
    }

    private func guardClick(at point: CGPoint, target: AXUIElement? = nil) throws(DriverError) {
        try answerKeychainPrompt()
        if keychainWindow() != nil { throw blocked(.keychainPrompt, target: target) }
        guard let app = application.flatMap({ $0.isTerminated ? nil : $0 })
                ?? NSRunningApplication.runningApplications(withBundleIdentifier: "com.app.scribular.tauri").first else {
            throw blocked(.appNotFrontmost(NSWorkspace.shared.frontmostApplication?.localizedName ?? "unknown"), target: target)
        }
        if NSWorkspace.shared.frontmostApplication?.processIdentifier != app.processIdentifier {
            let appElement = AXUIElementCreateApplication(app.processIdentifier)
            _ = AXUIElementSetAttributeValue(appElement, kAXFrontmostAttribute as CFString, kCFBooleanTrue)
            if let window = axElement(attribute(appElement, kAXMainWindowAttribute))
                    ?? (attribute(appElement, kAXWindowsAttribute) as? [AXUIElement])?.first {
                _ = AXUIElementPerformAction(window, kAXRaiseAction as CFString)
            }
            _ = app.activate(options: [.activateAllWindows])
            _ = waitUntil(timeout: 2) { NSWorkspace.shared.frontmostApplication?.processIdentifier == app.processIdentifier }
        }
        let frontmost = NSWorkspace.shared.frontmostApplication
        if let reason = ClickGuard.failure(targetPID: app.processIdentifier, hitPID: nil,
                                           hitName: nil,
                                           keychainPromptOpen: false,
                                           appIsFrontmost: frontmost?.processIdentifier == app.processIdentifier,
                                           frontmostName: frontmost?.localizedName,
                                           hitTestComplete: false) {
            throw blocked(reason, target: target)
        }
        let system = AXUIElementCreateSystemWide()
        var hit: AXUIElement?
        guard AXUIElementCopyElementAtPosition(system, Float(point.x), Float(point.y), &hit) == .success,
              let hit else {
            throw blocked(.covered("unknown app"), target: target)
        }
        var hitPID: pid_t = 0
        guard AXUIElementGetPid(hit, &hitPID) == .success else {
            throw blocked(.covered("unknown app"), target: target)
        }
        let hitName = NSRunningApplication(processIdentifier: hitPID)?.localizedName
        let hitBelongsToTarget = hitPID == app.processIdentifier
            ? target.map { target in CFEqual(hit, target) || allElements(from: target).contains { CFEqual($0, hit) } } ?? true
            : false
        if let reason = ClickGuard.failure(targetPID: app.processIdentifier, hitPID: hitPID,
                                           hitName: hitName,
                                           keychainPromptOpen: false, hitTestComplete: true,
                                           hitBelongsToTarget: hitBelongsToTarget) {
            throw blocked(reason, target: target)
        }
    }

    private func blocked(_ failure: ClickGuard.Failure, target: AXUIElement?) -> DriverError {
        target == nil ? .retryable(failure.message) : .clickBlocked(failure)
    }

    private func postClick(at point: CGPoint) throws(DriverError) {
        for type in [CGEventType.mouseMoved, .leftMouseDown, .leftMouseUp] {
            guard let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: .left) else {
                throw .fatal("could not create mouse event")
            }
            event.post(tap: .cgSessionEventTap)
        }
    }

    private func postStatusMenuClick(at point: CGPoint) throws(DriverError) {
        // The status item can accept a synthetic left click without opening its native menu.
        for type in [CGEventType.mouseMoved, .rightMouseDown, .rightMouseUp] {
            guard let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: .right) else {
                throw .fatal("could not create status item mouse event")
            }
            if type != .mouseMoved { event.setIntegerValueField(.mouseEventClickState, value: 1) }
            event.post(tap: .cgSessionEventTap)
            Thread.sleep(forTimeInterval: 0.1)
        }
    }

    func frontmostApplicationName() -> String? { NSWorkspace.shared.frontmostApplication?.localizedName }

    /// SecurityAgent can linger after a prompt closes, so only an open window counts as a prompt.
    private func keychainWindow() -> AXUIElement? {
        guard let agent = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.SecurityAgent").first else { return nil }
        return (attribute(AXUIElementCreateApplication(agent.processIdentifier), kAXWindowsAttribute) as? [AXUIElement])?.first
    }

    private func answerKeychainPrompt() throws(DriverError) {
        guard let window = keychainWindow() else { keychainHandled = false; return }
        guard !keychainHandled else { return }
        keychainHandled = true
        guard keychainPassword != nil else {
            if let deny = allElements(from: window).first(where: { matches($0, exact: "Deny") }) {
                _ = AXUIElementPerformAction(deny, kAXPressAction as CFString)
            }
            throw .fatal("keychain prompt not answered: no stored password; fix: bash tools/uitest/trust-build.sh --store-password")
        }
        _ = try handleKeychain()
        guard waitUntil(timeout: 10, { keychainWindow().map { CFEqual($0, window) } != true }) else {
            throw .fatal("keychain prompt not answered: prompt still open; fix: bash tools/uitest/trust-build.sh --store-password")
        }
        keychainHandled = false
    }

    private func handleKeychain() throws(DriverError) -> String? {
        // the prompt can appear a moment after the app touches the keychain; wait up to 5s before concluding there is none
        var found: (AXUIElement)?
        for attempt in 0..<20 {
            if let first = keychainWindow() {
                found = first
                break
            }
            if attempt < 19 { Thread.sleep(forTimeInterval: 0.25) }
        }
        guard let window = found else { return "no prompt" }
        let promptText = allElements(from: window).flatMap { labelValues($0) }.joined(separator: " ")
        guard !DoctorProbes.isForeign(text: promptText) else { throw .fatal("keychain prompt is not for com.app.scribular.tauri: \(promptText.prefix(120))") }
        guard let keychainPassword else { throw .fatal("keychain prompt not answered: no stored password; fix: bash tools/uitest/trust-build.sh --store-password") }
        let fields = allElements(from: window).filter {
            let role = attribute($0, kAXRoleAttribute) as? String
            return role == kAXTextFieldRole || role == "AXSecureTextField"
        }
        let field: AXUIElement
        switch pick(fields, index: nil) {
        case .none: throw .fatal("keychain password field not found")
        case .ambiguous(let count): throw .fatal("ambiguous: \(count) keychain password fields")
        case .found(let value): field = value
        }
        guard let fieldRect = frame(of: field) else { throw .fatal("keychain password field not found") }
        try postClick(at: CGPoint(x: fieldRect.midX, y: fieldRect.midY))
        _ = try perform(.type(keychainPassword))
        let allow = allElements(from: window).filter { matches($0, exact: "Always Allow") }
        let button: AXUIElement
        switch pick(allow, index: nil) {
        case .none: throw .fatal("Always Allow button not found")
        case .ambiguous(let count): throw .fatal("ambiguous: \(count) Always Allow buttons")
        case .found(let value): button = value
        }
        guard let buttonRect = frame(of: button) else { throw .fatal("Always Allow button not found") }
        try postClick(at: CGPoint(x: buttonRect.midX, y: buttonRect.midY))
        return nil
    }
}
