# Native UI test runner

`uitest` drives the built macOS app with Accessibility and real mouse/keyboard events. Screen recording is opt-in; without `--record`, no ffmpeg recorder starts. Failed steps still save a screenshot in `runs/<timestamp>/`. Nothing is uploaded.

## One-time setup

1. Grant Accessibility and Screen Recording access to the terminal or agent host that runs `uitest` in System Settings → Privacy & Security. Restart that host after changing permissions.
2. Install `ffmpeg` with `brew install ffmpeg`.
3. Create the local signing identity once with `bash tools/uitest/setup-signing.sh`. It adds a self-signed "Scribular Local Dev" codesigning certificate to the login keychain (nothing is written to the repo). Apps signed with it keep the same identity across rebuilds, so the Screen & System Audio Recording grant and the keychain ACL survive a rebuild: you answer each prompt once, by hand, on the first signed launch.
4. Store the Mac login password once with `bash tools/uitest/trust-build.sh --store-password`. Every `launch` then runs `trust-build.sh`, which uses it to trust each new build (see below). It is saved in the login keychain (service `scribular-uitest`), readable by `/usr/bin/security` without a prompt, so any process running as you can read it. Re-run `--store-password` after changing your Mac login password; a wrong stored password is reported on the next launch. Remove it with `security delete-generic-password -s scribular-uitest -a login-password`.

   `UITEST_KEYCHAIN_PASSWORD`, if set, overrides the stored password. The runner answers Scribular keychain prompts automatically and redacts the password from output. If no password is available or a prompt stays open, it fails within 15 seconds with the fix command. For prompt tests only, `UITEST_NO_STORED_PASSWORD=1` disables the stored-password lookup.

### Run safety and failure evidence

Each run holds both its user lock (`~/Library/Caches/scribular-uitest/uitest.lock`) and the cross-user lock (`/Users/Shared/scribular-uitest/uitest.lock`) until it exits, in fixed order (home lock → shared lock). This ensures local (`admin`), isolated (`uitest`), and older-worktree runs never execute concurrently and never deadlock. A second run waits up to 30 minutes, printing the holder PID; `--lock-timeout 10s` changes the limit, and `--lock-timeout 0` refuses immediately. Before a mouse click, the runner waits up to 2 seconds for Scribular to become frontmost and checks the click point with the system Accessibility hit-test. For `click` steps only, if the point is covered or Scribular is not frontmost, the runner presses the resolved target through Accessibility; the success log marks this as `pressed via Accessibility (...)`. This was verified with a window covering Stop in AS2 (`runs/as2-covered-stop-20261109T104107/uitest.log`, 15/15 steps passed). The guard also checks that a same-process hit belongs to the resolved target, so another Scribular element is treated as a cover. Other covered-click retries continue until the step timeout.

Failed steps save the existing cropped `fail-<line>.png` plus a full-display `fail-<line>-screen.png`, and print the frontmost app name. After quitting the app, every run copies a snapshot of `scribular.log` to `app.log` in that run directory when the source log exists. With `launch --keep-data`, that snapshot can include earlier app runs. A missing source or copy error is printed in the run output.

### Scenario rules

- Before a run, check `pgrep -fl "Scribular.app|codex"`, make sure no unrelated GUI automation covers Scribular, and trust the exact app build with `bash tools/uitest/trust-build.sh /path/to/Scribular.app`.
- Use `play "fixture.wav" loop` only to make `afplay` available in the App picker. Stop or supersede it with a one-shot `play "fixture.wav"` immediately before each `Start recording` action.
- Do not assert live transcript phrases while recording. After Stop, assert phrases stable across Whisper runs and spoken after capture attaches, such as `seed packets` in [the 57 s app-audio smoke scenario](scenarios/system-audio-smoke-57s-post-attach.uitest).
- On a slow VM, allow at least 400 seconds for the summary.
- Concurrent uitest runs queue on the desktop lock; do not run other GUI automation at the same time.

For current builds, use these scenarios in place of the historical versions:

- `system-audio-smoke-57s.uitest` is the legacy baseline. Use [the post-attach smoke scenario](scenarios/system-audio-smoke-57s-post-attach.uitest) for recordings and routine smoke checks on the VM.
- `w7a-settings-palette.uitest` targeted the former Appearance mode control. The current scenario checks the disabled Dark radio. [w7a-settings-palette-radio.uitest](scenarios/w7a-settings-palette-radio.uitest)
- `recording-pr3-as11-variants.uitest` and `recording-pr3-as11-variants-menu.uitest` use the previous session copy. Use the W3 scenarios below for current availability and lapsed-license checks.
- For the W3 session states, run [the note and rewrite scenario](scenarios/session-w3-note.uitest), [unavailable notes](scenarios/session-w3-unavailable.uitest), [speaker naming](scenarios/session-w3-speakers.uitest), [playback and sample](scenarios/session-w3-audio.uitest), and [themes and lapsed access](scenarios/session-w3-themes.uitest). The W3 audio scenario uses the current tooltip copy and replaces `recording-pr3-as15-playhead.uitest`.
- For the W6 Session Coach composer, run [the on-device conversation scenario](scenarios/session-coach-w6.uitest) and [the unavailable Coach scenario](scenarios/session-coach-w6-unavailable.uitest). The older `session-coach-pr3-*` input steps target the former textarea.
- For Note Styles, run [default style selection](scenarios/w5a-as11-note-style-default.uitest), [Coach quick flow](scenarios/w5a-note-style-coach.uitest), [Coach comparison and adjustment](scenarios/w5b-note-style-coach.uitest), and [Coach keyboard intake and named save](scenarios/note-styles-polish-coach.uitest).

## Build and run

Verify runs use a signed debug build and launch with `SCRIBULAR_SKIP_LICENSE=1`. Release builds ignore that variable. Build the app separately; `launch` never builds. `launch` runs `trust-build.sh` first: a self-signed cert has no Team ID, so macOS gates keychain items by the build's cdhash (their partition list), which changes each build. The script adds the new cdhash to Scribular's keychain items, so the rebuilt app reads its key without a prompt. `launch` fails with a clear message if no password is stored.

On a fresh target directory, first build the native libraries that Tauri reads from `target/release` for both bundle profiles. Run this from the repo root with the same absolute `CARGO_TARGET_DIR` as the app build, or leave `CARGO_TARGET_DIR` unset for both commands.

```sh
TAURI_CONFIG='{"bundle":{"macOS":{"frameworks":[]}}}' cargo build --locked --release --manifest-path src-tauri/Cargo.toml --lib
```

```sh
APPLE_SIGNING_IDENTITY="Scribular Local Dev" npm run tauri -- build --debug --bundles app --config tools/uitest/tauri-debug-overlay.json
export SCRIBULAR_SKIP_LICENSE=1
swift run --package-path tools/uitest uitest tools/uitest/scenarios/as11-note-style-default.uitest --app /path/to/Scribular.app
swift run --package-path tools/uitest uitest tools/uitest/scenarios/system-audio-smoke-57s-post-attach.uitest --record 04-system-audio-happy-path --app /path/to/Scribular.app
```

Use `--record <name>` only for a happy path or an issue that cannot be reproduced reliably. The recorder uses libx264's ultrafast preset to keep CPU free for the app (files are larger). Use names like `04-system-audio-happy-path`; recordings are written as `<record-dir>/<name>.mp4` with a matching JSON metadata file. Failed recorded runs use `<name>-FAILED.mp4`. `--record-dir <dir>` overrides `CWF_RECORDINGS_DIR`; otherwise a clone with a sibling `scribular-tauri` checkout writes there, falling back to `./runs/`. Recordings are not committed.

Recorded runs default to 2.5 seconds of pacing after UI actions. `--pace 2s` overrides it (`--pace 0` disables it); unrecorded runs default to no pacing. In scripts, `pause 3s` pauses for reading and `pace 2s` changes the action pace from that point. An `expect` or `expect-not` after an action waits one extra second for the new state to be read.

The bundle is at `$CARGO_TARGET_DIR/debug/bundle/macos/Scribular.app` when `CARGO_TARGET_DIR` is set (under cwf, the target directory is per clone), or `src-tauri/target/debug/bundle/macos/Scribular.app` otherwise. Pass the path printed by your build with `--app`. `launch` reports the app path and executable modification time so stale builds are visible. Trust output is saved in `runs/<timestamp>/trust-build.log`. For prompt tests only, `--no-trust` skips trust-build.

Other scenarios:

```sh
swift run --package-path tools/uitest uitest tools/uitest/scenarios/as13-dirty-close-cancel.uitest --app /path/to/Scribular.app
swift run --package-path tools/uitest uitest tools/uitest/scenarios/keychain-after-rebuild.uitest --app /path/to/Scribular.app
```

Use `note-style-invitation.uitest` for the creation actions and persistent Hide. The `note-styles-polish-*.uitest` scenarios cover all four example notes, save and deletion, dirty close, availability, Coach comparison and saving, themes, and recording interruption.

### Sonora AEC acceptance

Use the signed debug bundle built above. The first command runs AS5 (AEC on) and stops via Accessibility. The second runs AS6 (AEC off in both recording modes) and clicks Stop.

```sh
target_dir="${CARGO_TARGET_DIR:-src-tauri/target}"
env -u SCRIBULAR_AEC SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest --scratch-path "$target_dir/uitest" uitest tools/uitest/scenarios/sonora-aec-alignment.uitest --app "$target_dir/debug/bundle/macos/Scribular.app"
SCRIBULAR_AEC=0 SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest --scratch-path "$target_dir/uitest" uitest tools/uitest/scenarios/sonora-aec-modes.uitest --app "$target_dir/debug/bundle/macos/Scribular.app"
```

The scripts declare their log checks. `# expect-aec aligned` requires `on (on_call)` followed by a stop with at least 90% of processed frames fed and at most 1% late. `# expect-aec off` requires both `off (in_room)` and `off (disabled_by_env)`. Only log lines from the current run count. For the AS5 demo, add `--record <name> --record-dir "$target_dir/verify/recordings"` to the same command.

### Host llama-server (VM)

Summaries on the VM's CPU are slow. A `remote-llm` test build sends summary generation to a `llama-server` on the host instead; tokenizing, prompt format, context (8192) and sampling stay the same as on-device. Shipping builds never contain this path.

1. On the host, serve the same GGUF the app manifest uses (otherwise results won't match on-device): `llama-server -m gemma-4-E2B-it-GGUF-Q4_K_M.gguf --host 192.168.64.1 --port 5801 -np 4 -c 32768`. `-c 32768` is 8192 × 4: llama-server splits `-c` across the `-np` slots, so each slot keeps the 8192-token context the on-device summarizer uses. Bind the Softnet bridge address: the default loopback address is unreachable from the VM, and Softnet already allows `192.168.64.1/32`. Avoid `0.0.0.0`: the server has no auth and receives transcript text over plain HTTP, so it would be open to the whole LAN. The bridge address exists only while a VM is running; start the VM first.
2. In the VM, check it: `curl http://192.168.64.1:5801/health`.
3. Build with the debug overlay as usual (`--config tools/uitest/tauri-debug-overlay.json`): it enables `remote-llm`. For a build without the overlay, add `--features remote-llm`: `APPLE_SIGNING_IDENTITY="Scribular Local Dev" TAURI_SIGNING_PRIVATE_KEY="<throwaway key>" TAURI_SIGNING_PRIVATE_KEY_PASSWORD="<password if set>" npm run tauri -- build --bundles app --features remote-llm`.
4. Run uitest as usual. In a VM (`sysctl kern.hv_vmm_present` is 1) it checks `http://192.168.64.1:5801/health` (2 s timeout; healthy is HTTP 200 with JSON `status` exactly `"ok"`) and passes `SCRIBULAR_LLM_URL=http://192.168.64.1:5801` to the app, printing `info host llama-server: http://192.168.64.1:5801`. On the host it stays on-device and probes nothing.

- Server down: uitest prints `WARN host llama-server unreachable at 192.168.64.1:5801; summaries run on the VM CPU` and runs on-device (allow `expect "Summary·" timeout 400s`). `uitest doctor` shows the same state as an `info host llama-server:` line; it never fails doctor.
- Override: a `SCRIBULAR_LLM_URL` already in uitest's environment wins and nothing is probed. Set it empty (`SCRIBULAR_LLM_URL= swift run ...`) to force on-device in the VM. A nonempty override is honoured on the host too and sends transcript text to that URL; point it only at a server you control. `uitest doctor` prints it with credentials and query values hidden.
- Log check: the app logs `SCRIBULAR_LLM_URL set: summaries use <url>` at launch. When uitest passed a URL and the lines this run added to `<runDir>/app.log` lack that line with the same URL, the run fails with `app ignored SCRIBULAR_LLM_URL: build lacks --features remote-llm`; lines from earlier `--keep-data` runs do not count. A missing `app.log` fails with `app.log missing: cannot confirm SCRIBULAR_LLM_URL was honoured`. Unset or empty, the app uses the on-device model as usual. The model still has to be downloaded and verified (onboarding is unchanged).

### Isolated Aqua session (VM)

When `~/.config/scribular-uitest/isolated.env` exists (and `SCRIBULAR_UITEST_LOCAL=1` is not set), `uitest` transparently dispatches scenarios and `uitest doctor` into a second macOS user's headless virtual-display Aqua session (`gui/<uid>`) without touching the caller's console display, cursor, frontmost app, or clipboard. No `cwf` changes are needed.

- **How it works:** Outer `uitest` acquires the caller's home lock (`~/Library/Caches/scribular-uitest/uitest.lock`), stages the binary, `.app` bundle, `trust-build.sh`, scenario, and referenced fixtures via APFS copy-on-write into `/Users/Shared/scribular-uitest/run-<pid>-<id>/<checkout>/`, cold-boots `gui/<uid>` via `tools/uitest/scripts/boot-aqua-session.py` (RFB `003.889` Type-30 DH over `127.0.0.1:5900`) if not yet running after a reboot, executes inner `uitest` inside `gui/<uid>` (which acquires `uitest`'s home lock and `/Users/Shared/scribular-uitest/uitest.lock`), streams output with paths rewritten back to the caller's workspace, syncs `runs/` and `--record` outputs back chowned to the caller, and deletes the per-run staging directory.
- **Terminal launch:** the inner driver is started via `open -a Terminal` as `uitest` (a `.command` file under the shared root, output tailed from its `.log`/`.exit` files), so Terminal.app's Accessibility/Screen Recording grants apply; a `uitest` Terminal profile closes the window on clean exit.
- **Opt out / override:** Set `SCRIBULAR_UITEST_LOCAL=1` to run directly on the caller's console session. Set `SCRIBULAR_UITEST_CONFIG=/path/to/file` to point at an alternate config file.
- **One-time VM provisioning:**
  1. Create a local admin user (e.g. `uitest`) with Screen Sharing enabled and passwordless `sudo` for the caller (`admin`).
  2. Disable Kerberos on Screen Sharing so RFB Type-30 DH connects reliably without timing out: `sudo defaults write /Library/Preferences/com.apple.RemoteManagement DisableKerberos -bool true`.
  3. Create `~/.config/scribular-uitest/isolated.env` (`chmod 600`, never committed) containing `UITEST_USER=uitest` and `UITEST_PASSWORD=<password>`.
  4. Connect once via Screen Sharing as `uitest` (`vnc://127.0.0.1:5900`), finish macOS Setup Assistant, disable the idle screen saver so `uitest` never auto-locks (`defaults -currentHost write com.apple.screensaver idleTime -int 0`), and store `uitest`'s login password in `uitest`'s login keychain (`bash tools/uitest/trust-build.sh --store-password` inside `uitest`).
  5. Keep a persistent copy of a signed `Scribular.app` at `/Users/Shared/scribular-uitest/Scribular.app` (owned by `uitest:staff`, registered with `lsregister -f`) and launch it once inside `uitest` to click **Allow** on the **System Audio Recording Only** and **Microphone** prompts. System-wide Accessibility and Screen Recording remain granted on the host terminal/agent app (`Terminal` / `iTerm2` / `Antigravity`).
- **Known caveats:**
  - Native `NSOpenPanel` (`Choose Picture…`) leaves its **Open** button disabled in a non-console Aqua session on macOS 26.2 (`drop-file` works normally); run `Choose Picture…` scenarios with `SCRIBULAR_UITEST_LOCAL=1`.
  - CoreAudio output is VM-wide, so `afplay` fixture playback is shared across sessions (the cross-user lock ensures only one `uitest` run executes at a time; avoid concurrent manual `afplay` on `admin`).
  - Running two concurrent Aqua sessions plus Whisper + `--record` needs headroom: size Tart VMs to at least **6 vCPUs and 16 GiB RAM** (8 GiB triggers Scribular's `low_memory()` Whisper reload path).
  - Avoid logging `uitest` out mid-boot (`idleTime = 0` keeps it unlocked): on macOS 26.2, tearing down a secondary Aqua session while `WindowServer` stays up can break Accessibility window lookup (`AXWindows` returning `AXApplication`) until the VM reboots.

### Model cache

`launch` points the app's `models` folder (`~/Library/Application Support/com.app.scribular.tauri/models`) at a symlink to `~/Library/Caches/scribular-uitest/models`. The first run downloads about 1.85 GB of models into it; later runs reuse it and skip the download. If app data already holds a real `models` folder from a manual run, `launch` moves its files into the cache instead of into the run folder. Files already in the cache are never overwritten or deleted; the app verifies them itself.

The speaker model is optional. On a new runner, first complete a scenario without `requires speaker-model` so `launch` sets up the cache link. Then open Scribular as the runner user, go to Settings → Recording, click **Download speaker model**, and wait for **Identify speakers** to appear.

Clear it with `rm -rf ~/Library/Caches/scribular-uitest` only to free disk space. Do not clear it to "fix" a failing test: a missing model means a 1.85 GB re-download, not a different result.

### Recording tests

Use a recording only for a happy path or an issue that cannot be reproduced reliably. Record a fixture file through App audio, never the microphone. Follow [the 57 s smoke scenario](scenarios/system-audio-smoke-57s-post-attach.uitest).

1. Pass onboarding (`key escape`, `click "Continue"`) and wait for the speech model, then `play "fixture.wav" loop` so `afplay` is playing and appears in the App picker.
2. On the Record screen, `click "On a call" index 1`, `click "Choose an app to try recording"`, then `pick-call-app "afplay" timeout 60s` and `expect "App: afplay"`.
3. Run `play "tools/uitest/fixtures/keyboard-pr3-synthetic-speech.m4a"` (no `loop`) immediately before `Start recording`. Use a clip long enough to transcribe at least 10 words: this 57 s fixture is what the smoke test uses; the 12 s clip can end in "Audio capture insufficient". Capture follows the `afplay` process running at Start, and each loop restart is a new process, so recording a loop captures only the rest of the current pass. Capture attaches a few seconds after Start (app source enumeration), so speech in the first seconds is lost: `neighborhood` from the 57 s clip and "since we last met" from the 12 s clip both go missing on this VM. Scenarios that assert opening words, or need every word of the 12 s clip, play `tools/uitest/fixtures/2-speakers-12s-lead-in.wav` (the 12 s clip after 4 s of silence) instead.
4. Wait a little longer than the clip, then click `Stop` and run `stop-audio`.
5. Wait for the saved note with `expect "Ask Coach to change the note" timeout 400s` (longer on an 8 GB VM). It renders once the summary is saved. `Copy Note` renders earlier in a disabled state. Then `click "Transcript"` and `expect` a phrase that appeared identically in several transcriptions. The 57 s smoke scenario asserts `seed packets`, which is spoken after capture attaches and survives the clipped opening. Do not assert summary wording, which varies.

`theme-pr3-as9-as12-live-recording.uitest` uses `SCRIBULAR_UITEST_SLOW_AUDIO_LIST=1` to give the real AudioCapCLI 45 seconds to enumerate sources on a slow VM. This also applies when Start checks the chosen source again. uitest sets it for every debug launch; the normal deadline is 10 seconds.

`launch-with-env "SCRIBULAR_UITEST_APP_AUDIO_PERMISSION=denied"` simulates denied app audio access in a debug build. It leaves macOS privacy settings alone and exercises the sheet and app picker in the running app.

The runner uses AVFoundation's `Capture screen 0` device (`0:none`). Check that device with `ffmpeg -f avfoundation -list_devices true -i ""` if screen capture does not start. Keychain typing and the Accessibility labels still need verification in a live desktop session after a rebuild.

### Native visual polish evidence

Run [visual-polish-native-evidence](scenarios/visual-polish-native-evidence.uitest) with a signed debug build at the minimum window width. The scenario uses debug-only title and progress overrides and records fictional app audio. The two fixture passes fill the Transcript viewport, and the separate spoken ending identifies text that scrolling reveals.

```bash
mkdir -p runs
jq '{app: {windows: [.app.windows[0] | .width = .minWidth]}}' src-tauri/tauri.conf.json > runs/minimum-window.json
APPLE_SIGNING_IDENTITY="Scribular Local Dev" npm run tauri -- build --debug --bundles app \
  --config tools/uitest/tauri-debug-overlay.json --config "$PWD/runs/minimum-window.json"
say -r 150 -o runs/visual-polish-ending.aiff "Silver kites cross the harbor. Silver kites cross the harbor."
ffmpeg -y -stream_loop 1 -i tools/uitest/fixtures/keyboard-pr3-synthetic-speech.m4a \
  -i runs/visual-polish-ending.aiff -filter_complex '[0:a][1:a]concat=n=2:v=0:a=1' \
  -c:a aac runs/visual-polish-transcript.m4a
SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest tools/uitest/scenarios/visual-polish-native-evidence.uitest \
  --app "${CARGO_TARGET_DIR:-src-tauri/target}/debug/bundle/macos/Scribular.app"
```

For a CWF task, run the scenario under `cwf gui-lock --`. Confirm the frame comparison lines report a 670-point window. Pass the `transcript-before-scroll.png` and `transcript-after-scroll.png` paths from the run to `swift tools/uitest/scripts/check-transcript-scroll.swift` to check the visible text in both captures.

## Script commands

One command per line. Blank lines and `#` comments are ignored; text values use double quotes.

When several elements have the same label, an unindexed `click` can use the sole element that supports Accessibility press.

| Command | Meaning |
| --- | --- |
| `launch [--keep-data]` | Start the built app. By default, move its app data into the run folder first. |
| `launch-with-unavailable-hotkey` | Launch the app like `launch` with `SCRIBULAR_UITEST_UNAVAILABLE_HOTKEY=1`, so it reports its background shortcut as unavailable (exercises the registration-failure path). Requires a fresh launch: use `quit` first if the script already launched the app. |
| `launch-with-env "SCRIBULAR_UITEST_NAME=value" ...` | Launch like `launch` with debug-build test hooks set (only `SCRIBULAR_UITEST_*` names). `SCRIBULAR_UITEST_SUMMARY=unsupported` or `=loadFailed` pins summary availability; `SCRIBULAR_UITEST_LICENSE=lapsed` puts access in read-only (lapsed). Release builds ignore both. App data from earlier launches in the run is kept, so a session recorded first can be reopened in each state. Requires a fresh launch: use `quit` first. |
| `launch-with-license-checks [timeout 300s]` | Launch like `launch-with-env` with `SCRIBULAR_SKIP_LICENSE=0`, so the debug app applies this Mac's real licence and trial state even when the run sets `SCRIBULAR_SKIP_LICENSE=1`. Keeps app data from earlier launches in the run. Requires a fresh launch: use `quit` first. |
| `click "Label" [index N] [in "Scope"]` | Click the unique exact label; use a 1-based index or scope to disambiguate. |
| `hover "Label" [timeout 5s]` | Move the pointer to a unique accessible control, including a disabled control, after checking that its point is exposed. |
| `press "Label" in "Scope" [timeout 5s]` | Invoke the unique enabled control's Accessibility press action without posting a mouse event. Use after a modified shortcut when an inherited mouse modifier could turn a click into a context-menu action. |
| `press "Label" in-window "Title" [timeout 5s]` | Invoke the unique enabled control's Accessibility press action scoped to a window when another element shares its label. |
| `press-unscoped "Label" [timeout 5s]` | Invoke Accessibility press on the unique enabled actionable match across the app when there is no named container. |
| `pick-app "afplay" timeout 60s` | Close any menu left open, refresh the App-audio list, wait 2.5 seconds, open the App picker, and wait for the menu to open and close as detected by the window server. Type-select the name, press Return, wait 1 second, verify the picker value, and retry if it differs. |
| `pick-call-app "afplay" timeout 60s` | Click the named button in the Choose a call app dialog. If the app is missing and the source list timed out, click Refresh before retrying. |
| `click-child N in "Scope"` | Click the Nth (1-based) button inside the scope, for lists whose labels vary between runs (e.g. timed transcript lines). |
| `expect-disabled "Label" [index N]` | Wait until the exact label resolves to a disabled control. |
| `expect-playhead "Slider" in "Lines"` | Wait until the slider's value (seconds) and the line marked `aria-current` in the scope agree: the highlighted line is the last whose leading `m:ss` time has started, or none before the first line. Prints the playhead and highlighted line. |
| `type "text"` | Type into the focused control. |
| `type-verified "text" in "Scope"` | Wait for a focused text field in the named scope, replace its value with keyboard input, and retry until its accessible value matches exactly. |
| `paste-verified "text" in "Scope"` | Replace a focused field in the named scope by pasting, verify its exact value, and restore the clipboard unless it changed independently. Use for literal text that smart punctuation would alter. |
| `type-file-path "file"` | Type an existing file's absolute path into the focused Scribular control (e.g. an Open panel's Go to Folder field). Relative paths are resolved from the uitest working directory. |
| `paste-file-path "file"` | Replace the focused Scribular text field with an existing file's absolute path in one paste, then restore the clipboard. Use this with a native Go to Folder field that autocompletes during typing. |
| `drop-file "file" on "Drop zone"` | Reveal a fixture in Finder and drag it to a visible Scribular control by exact label. Requires a fresh test profile and room on the desktop for both windows. |
| `key cmd+shift+s` | Press a key with optional `cmd`, `shift`, `option`, or `ctrl` modifiers. |
| `key-while-button ctrl+option+cmd+r "Stop" in "Session Coach" timeout 5s` | Wait for an exact, enabled button in the named scope and immediately send the key without the extra wait after `expect`. Use `pace 0s` when driving a transient state. |
| `expect "text"` | Wait until visible text contains the value. |
| `expect-not "text"` | Wait until visible text no longer contains the value. |
| `expect-read-only-text "Label"` | Require static text under the exact accessible label and fail if a text input has that label. |
| `expect-in-window-bounds "label" [timeout 5s]` | Wait until the exact accessible element fits entirely inside its window. |
| `expect-in-window-bounds "Save" button [timeout 5s]` | Check a button's bounds when it shares its label with another element. |
| `expect-stable-button-frame "label fragment" in "Scope"` | Record the unique matching button's frame relative to the window, then require later steps with the same scope and fragment to match it. Logs the frame and window width in points. |
| `scroll-down "Label"` | Post a downward scroll-wheel gesture over the unique visible element. |
| `expect-clipboard-matches "text prefix" timeout 30s` | Assert the clipboard exactly matches the full text of the one accessible static text value starting with the prefix. The timeout is optional. |
| `inspect-fixture-background` / `hide-fixture-background` | Require one regular owned picture in a fresh test profile and print only its filename. After `quit`, `hide-fixture-background` moves the copy into the run directory so a relaunch can exercise the missing-picture fallback. |
| `wait-for-app-exit [timeout 15s]` | After `quit`, wait for macOS to remove Scribular from its running-app list before touching fixture files. |
| `wait 30s` / `wait 500ms` | Pause for a duration. |
| `pause 3s` | Pause for reading without changing the configured action pace. |
| `pace 2s` | Change the delay after UI actions for the rest of the script. |
| `<step> timeout 300s` | End a `launch`, `click`, `pick-app`, `expect`, `expect-not`, `expect-clipboard-matches`, `expect-status-item`, `expect-notification` or `close-window` step with this to retry it for that long instead of the default 10s (e.g. while a model downloads). `pick-app` reports the last failure and attempt count if it times out. |
| `expect-in-window-bounds` step `timeout 30s` | Override the default 10s while waiting for the element to fit inside its window. |
| `launch-with-env`, `launch-with-license-checks`, `click-child`, `expect-disabled` or `expect-playhead` step `timeout 300s` | These steps also accept a trailing timeout to retry for that long instead of the default 10s. |
| `press`, `key-while-button`, `type-verified` or `paste-verified` step `timeout 5s` | Override the retry timeout while waiting for the enabled control or verified input. |
| `drop-file`, `paste-file-path`, `type-file-path` step `timeout 30s` | Override the retry window for transient focus or Finder delays. |
| `expect-slider "Blur" above 0 [timeout 30s]` | Assert a named Accessibility slider's numeric value is strictly `above` or `below` a threshold. Logs the actual value. |
| `close-window` | Click the front window's close control. |
| `reopen-app` | Open the running app’s bundle through Launch Services, including when its Dock icon is absent. |
| `handle-keychain` | If SecurityAgent has a prompt, type the environment password and choose Always Allow. |
| `labels` | Print a count, then every accessible label with its role (`Button "Save"`), one line per element, so you can write `click`/`expect` lines without reading the app source. Button, link, menu and similar actionable labels are printed in full; values and other text are cut at 80 characters; repeated elements are listed separately (use `click ... index N`). Off-screen web content may be included. |
| `dump-fictional-text in "Scope"` | Print complete static text in one named accessibility scope. Use only with fictional fixtures: this writes the text to the test output. |
| `dump-fictional-text-starting-with "text prefix"` | Print the complete value of the unique accessible static text starting with the prefix. Use only with fictional fixtures. |
| `screenshot ["name"]` | Save the app window to `runs/<timestamp>/<name>.png` (default `step-<line>.png`) for checking layout. The step prints the path. |
| `play "file.wav" [loop]` | Play the file through `/usr/bin/afplay` in the background, so the app can record it in App-audio mode (`afplay` in the App picker). Relative paths resolve against the directory uitest runs from; a missing file fails the step. `loop` restarts it when it ends. Stops at `stop-audio`, `quit`, or the end of the run (pass or fail). |
| `stop-audio` | Stop `play` playback. |
| `quit` | Quit the app and stop `play` playback. |
| `force-quit` | Kill the app with SIGKILL (no clean shutdown, like a crash) and stop `play` playback. A recording in progress is left interrupted for the next `launch --keep-data`. |
| `expect-status-item "Scribular"` | Wait for the app status item whose Accessibility help equals the text. |
| `status-item click "Scribular"` | Press the matching app status item through Accessibility. |
| `status-item-mouse-click "Scribular"` | Mouse-click the status item whose Accessibility help matches. |
| `open-status-menu "Scribular"` | Right-click the matching status item after verifying that it is under the pointer. Use `expect` to wait for the native menu before selecting an item. |
| `screenshot-menubar ["name"]` | Capture the first 40 points of the main display to `menubar-<line>.png` or the named file. |
| `screenshot-screen ["name"]` | Capture the whole main display to `screen-<line>.png` or the named file. |
| `expect-notification "text"` | Wait until a Notification Center banner's text contains the value. |
| `dock click "Scribular"` | Press the unique matching Dock item. |
| `expect-dock-item "Scribular"` / `expect-no-dock-item "Scribular"` | Wait for the exact title to appear or disappear in the Dock Accessibility tree. Accepts a step timeout. |
| `expect-checked "Show summarization complete alert"` | Wait for the named checkbox to be checked and enabled. Accepts a step timeout. |
| `expect-unchecked "Enable background shortcut"` | Wait for the named checkbox to be unchecked and enabled. Accepts a step timeout. |

`expect-checked` also waits for an enabled radio button to be selected, such as `expect-checked "Changes"`.

`timeout 30s` also applies to `pick-call-app`, `expect-frontmost`, and `expect-active-app`. Both focus checks take a quoted bundle identifier. With the **Choose a call app** dialog open, `pick-app` uses the same selection behavior as `pick-call-app`.

For Scribular's native picture picker, wait for `Cancel`, press `key /` to open Go to Folder, and use `paste-file-path`. Press Return once to select the file in the panel, then again to open it. See `scenarios/theme-pr3-as11-picture-import.uitest`.

`timeout 30s` also applies to `expect-status-item` and `expect-notification`. Notifications are brief (about 3–4 seconds in the tested VM), so put `expect-notification` directly after the action that triggers the banner. It searches banner text in Notification Center; it does not read notification history.

### Native surfaces and fallbacks

Use `expect-status-item` to locate the Scribular status item and `open-status-menu` to open its menu. If a macOS version does not expose the open menu items over Accessibility, use a surface screenshot before falling back to log or state evidence.

`screenshot-menubar` captures the main display's top 40 points. `screenshot-screen` captures the whole main display and is useful for the status menu or notification banner. These commands save to the current run directory and print the path; existing `screenshot` behavior is unchanged.

### Doctor

Run `swift run --package-path tools/uitest uitest doctor [--no-prompt] [--app /path/to/Scribular.app]` to check host permissions, System Events automation, `ffmpeg`, the stored keychain password, and optionally the app bundle. Use `--no-prompt` for preflight to skip the System Events automation check, which can prompt. Doctor prints each performed check as `ok` or `MISSING`, includes the fix command, exits 1 if any check is missing, and never prints the stored password. With `--app`, it also prints the per-build trust command; the current cdhash trust cannot be detected automatically.
Doctor also fails while a keychain prompt that is not Scribular's is open (`MISSING Foreign keychain prompt`, with its text): answer or dismiss it. That check needs only Accessibility, so it runs under `--no-prompt` too.

### Keychain after rebuild

Store the login password once with `bash tools/uitest/trust-build.sh --store-password`. Each launch trusts the build and answers any remaining Scribular keychain prompt with Always Allow. If the password is missing or the prompt stays open, the run fails within 15 seconds with the fix command. `handle-keychain` is available for scenarios that request an explicit prompt check.

### Developer controls

The Developer controls require a debug build because both the frontend section and native test commands are compile-time gated. From the repository root:

```sh
CARGO_TARGET_DIR=/Users/admin/cargo-target/<clone> APPLE_SIGNING_IDENTITY='Scribular Local Dev' npm run tauri -- build --debug --bundles app --config tools/uitest/tauri-debug-overlay.json
bash tools/uitest/trust-build.sh /Users/admin/cargo-target/<clone>/debug/bundle/macos/Scribular.app
```

The release bundle must continue to show `Privacy & diagnostics` and no `Developer` section.
Run `dev-controls-release.uitest` against a release bundle: `APPLE_SIGNING_IDENTITY="Scribular Local Dev" TAURI_SIGNING_PRIVATE_KEY="<throwaway key>" npm run tauri -- build --bundles app`, then `target_dir="${CARGO_TARGET_DIR:-src-tauri/target}"; swift run --package-path tools/uitest uitest tools/uitest/scenarios/dev-controls-release.uitest --app "$target_dir/release/bundle/macos/Scribular.app"`. Against a debug bundle it reports SKIPPED (see Scenario requirements). A release build on a Mac whose trial has ended shows the trial screen instead.

### Scenario requirements

A script can declare preconditions with `requires <name>` lines before its first step. uitest checks them after parsing and before acquiring the desktop lock or launching the app. If one is unmet, it prints `SKIPPED requires <name>: <reason>`, launches nothing and exits 0. Report skips with their reasons.

| Requirement | Met when | Scenarios |
| --- | --- | --- |
| `release-build` | The `--app` bundle (following symlinks) is not under a `debug/bundle/` directory and its executable does not contain the debug-only `SCRIBULAR_UITEST_UNAVAILABLE_HOTKEY` marker. | `dev-controls-release` |
| `on-device-llm` | uitest passes no `SCRIBULAR_LLM_URL` to the app. Session Coach refuses a remote LLM ("Session Coach requires the on-device model."), so in a VM with the host llama-server up these scenarios skip. Run them with `SCRIBULAR_LLM_URL=` to force on-device (slow on the VM CPU). | `session-coach-pr3-as11-literal-input`, `session-coach-pr3-as11-overlap`, `session-coach-pr3-as11-overlap-ax` |
| `mic-fixture` | The default microphone can hear `afplay` through the speakers or an audio loopback. Play `tools/uitest/fixtures/keyboard-pr3-synthetic-speech.m4a` and confirm the input meter in Sound settings moves with the speech. Once the route is verified, stop playback and run with `UITEST_MIC_FIXTURE=1`. The baseline VM's Apple Virtual Sound Device captured silence during fixture playback. | `keyboard-pr3-background-mic-long-audio` |
| `speaker-model` | The optional speaker model in the runner user's model cache matches the app manifest's size and SHA-256. In isolated runs the check happens after cache sync. See [Model cache](#model-cache) to set up the model. | `session-w3-speakers` |

To explore a screen, write a short script that navigates there and ends with `labels` and `screenshot`. Put an `expect` before `labels`: right after `launch` the web content is not loaded yet, and `labels` lists only the window and menu bar.

```text
launch
click "Settings"
expect "Note styles"
labels
screenshot "settings"
quit
```

## Output

Each action prints one line (`labels` prints a count line plus one line per label). A failed step stops the run and prints its cropped screenshot, full-display screenshot, frontmost app, and up to 40 visible labels. Each run directory also gets `app.log` after quit when the app log exists. A successful run's result line includes the recording path (or `no recording`). Failed runs print their failure summary, then print the final recording path (`-FAILED.mp4` for a recorded run, or `no recording`):

```text
✓ 1 launch /path/to/Scribular.app (built 2026-11-05T20:00:00Z)
✗ 6 expect "Bullet recap": not found after 10s
  screenshot: runs/<timestamp>/fail-6.png
  screen: runs/<timestamp>/fail-6-screen.png
  frontmost: Scribular
  visible: "Settings", "Note styles", ...
FAIL 5/6 steps — recording: no recording
```

Exit codes: `0` for pass, `1` for a failed step, and `2` for a parse or preflight error. `as12-regenerate-picker.uitest` is a placeholder until spec 09 lands. Scenario labels were taken from the app source; the manual Accessibility-tree and screen-recording checks still need to be run on a desktop session.
