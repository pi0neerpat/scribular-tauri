import Foundation
import Testing
@testable import UITestCore

struct IsolatedSessionTests {
    @Test func parsesEnvConfigWithCommentsAndQuotes() {
        let text = """
        # Isolated uitest user
        UITEST_USER="uitest"
        export UITEST_PASSWORD='secret value'
        UITEST_UID=502
        UITEST_SHARED_DIR=/Users/Shared/custom
        UITEST_VNC_HOST=127.0.0.1
        UITEST_VNC_PORT=5901
        """
        let config = IsolatedSessionConfig.parse(text)
        #expect(config == IsolatedSessionConfig(
            user: "uitest",
            password: "secret value",
            uid: 502,
            sharedRoot: "/Users/Shared/custom",
            vncHost: "127.0.0.1",
            vncPort: 5901
        ))
    }

    @Test func rejectsConfigMissingRequiredFields() {
        #expect(IsolatedSessionConfig.parse("UITEST_USER=uitest\n") == nil)
        #expect(IsolatedSessionConfig.parse("UITEST_PASSWORD=pw\n") == nil)
        #expect(IsolatedSessionConfig.parse("") == nil)
    }

    @Test func isolationDisabledByLocalFlagOrMatchingUID() {
        #expect(IsolatedSessionConfig.shouldIsolate(environment: [:], currentUID: 501, targetUID: 502))
        #expect(!IsolatedSessionConfig.shouldIsolate(environment: ["SCRIBULAR_UITEST_LOCAL": "1"], currentUID: 501, targetUID: 502))
        #expect(!IsolatedSessionConfig.shouldIsolate(environment: [:], currentUID: 502, targetUID: 502))
    }

    @Test func extractsUniqueReferencedFixturePaths() throws {
        let script = """
        launch
        play "src-tauri/tests/fixtures/audio/2-speakers-12s.wav" loop
        paste-file-path "src/assets/backgrounds/dawn.jpg"
        type-file-path "src/assets/backgrounds/dawn.jpg"
        drop-file "tools/uitest/fixtures/busy-picture.png" on "Drop zone"
        play "src-tauri/tests/fixtures/audio/2-speakers-12s.wav"
        quit
        """
        let steps = try parseScript(script)
        #expect(referencedFixturePaths(in: steps) == [
            "src-tauri/tests/fixtures/audio/2-speakers-12s.wav",
            "src/assets/backgrounds/dawn.jpg",
            "tools/uitest/fixtures/busy-picture.png",
        ])
    }

    @Test func rewritesRunArgumentsAndAppendsRecordDir() {
        let rewritten = isolatedRunArguments(
            original: ["tools/uitest/scenarios/a.uitest", "--record", "demo", "--pace", "1s", "--no-trust"],
            stagedScript: "tools/uitest/scenarios/a.uitest",
            stagedApp: "/Users/Shared/scribular-uitest/run-1/Scribular.app",
            stagedRecordingsDir: "/Users/Shared/scribular-uitest/run-1/recordings"
        )
        #expect(rewritten == [
            "tools/uitest/scenarios/a.uitest",
            "--record", "demo",
            "--pace", "1s",
            "--no-trust",
            "--app", "/Users/Shared/scribular-uitest/run-1/Scribular.app",
            "--record-dir", "/Users/Shared/scribular-uitest/run-1/recordings",
        ])
    }

    @Test func environmentForwardsSafeVarsAndDropsTmux() {
        let env = isolatedEnvironment(
            caller: [
                "SCRIBULAR_SKIP_LICENSE": "1",
                "SCRIBULAR_AEC": "0",
                "TMUX": "/tmp/tmux-501/default,123,0",
                "TERM_PROGRAM": "Apple_Terminal",
                "PATH": "/Users/admin/.cargo/bin:/opt/homebrew/bin:/usr/bin",
            ],
            password: "pw"
        )
        #expect(env["SCRIBULAR_UITEST_LOCAL"] == "1")
        #expect(env["SCRIBULAR_SKIP_LICENSE"] == "1")
        #expect(env["SCRIBULAR_AEC"] == "0")
        #expect(env["UITEST_KEYCHAIN_PASSWORD"] == "pw")
        #expect(env["TMUX"] == nil)
        #expect(env["PATH"]?.contains("/opt/homebrew/bin") == true)
        #expect(env["PATH"]?.contains("/Users/admin") == false)
    }

    @Test func environmentRespectsNoStoredPasswordFlag() {
        let env = isolatedEnvironment(caller: ["UITEST_NO_STORED_PASSWORD": "1"], password: "pw")
        #expect(env["UITEST_KEYCHAIN_PASSWORD"] == nil)
        #expect(env["UITEST_NO_STORED_PASSWORD"] == "1")
    }

    @Test func rewritesStagedPathsInOutputLines() {
        let line = "FAIL 1/2 steps — recording: /Users/Shared/scribular-uitest/run-1/recordings/demo-FAILED.mp4"
        let rewritten = rewriteIsolatedOutputLine(line, replacements: [
            (from: "/Users/Shared/scribular-uitest/run-1/recordings", to: "/Users/admin/Projects/Scribular/scribular-tauri/runs"),
        ])
        #expect(rewritten == "FAIL 1/2 steps — recording: /Users/admin/Projects/Scribular/scribular-tauri/runs/demo-FAILED.mp4")
    }

    @Test func posixShellQuotesSingleQuotesSafely() {
        #expect(posixShellQuote("a'b$c") == "'a'\\''b$c'")
    }
}
