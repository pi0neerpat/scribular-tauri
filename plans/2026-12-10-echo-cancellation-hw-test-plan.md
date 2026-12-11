# Echo cancellation: real-hardware test plan (Tart VM)

Date: 2026-12-10. Specs: `2026-11-29-sonora-echo-cancellation-spec.md` (AS1-AS8), spike `2026-11-27-acoustic-echo-cancellation-spike-*`.

## Setup (verified)
- Work happens in the VM clone `/Users/admin/src/scribular-tauri` (origin/main), `CARGO_TARGET_DIR=/Users/admin/cargo-target-echo`. The checkout under `~/Projects` is owned by another orchestrator: no changes there.
- Mic: one device, "Apple Virtual Sound Device", fed by the host mic. TCC: T3 Code is denied, while Terminal.app and `com.app.scribular.tauri` (admin) are allowed. Record via Terminal.
- Acoustic loop: VM output goes to the host speakers and comes back into the host mic. A 1 kHz probe arrives at about -9 dBFS over a -49 dBFS floor (SNR about 40 dB).
- Confound: VM mic capture delivered about 0.87x real time in ffmpeg (8 s requested, about 6.95 s received). Check it inside the app too.

## Steps
1. Build a debug app from origin/main with the debug overlay, plus uitest.
2. Run `sonora-aec-on-call` (and alignment) locally as admin (`SCRIBULAR_UITEST_LOCAL=1`, because the `uitest` user has no mic grant) with AEC on, and with `SCRIBULAR_AEC=0` as a control. Collect:
   - AEC counters (processed/fed/late/silence) from the log;
   - "You" lines containing fixture phrases (duplicate rate, as in the spike);
   - saved mic and system tracks.
3. Offline: cross-correlate the saved system track with the raw mic track (AEC=0) to get the real render-to-mic delay and drift over the run. Estimate ERLE as the raw mic power (AEC=0) over the processed mic power (AEC=1) on far-end-only windows.
4. AS7 (silent, 60 s) can run automatically. AS8 (talking over the video) needs a human voice, so it is Patrick's manual check.
5. If the data shows a clear alignment fix: branch `fix/echo-alignment` in the VM clone, implement it, get a separate review, re-run 2-3, push, open a PR.

## Status 2026-12-10: paused for Patrick's decision
Patrick asked for all builds and tests to run as the `uitest` macOS user, not in the Tart VM. That cannot be followed literally:
- This whole agent session runs inside the Tart VM (hostname `Manageds-Virtual-Machine.local`). The `uitest` user and its isolated Aqua session exist only in this VM. There is no separate host session to move to.
- The real mic is routed only into this VM ("Apple Virtual Sound Device").
- Mic TCC for the `uitest` user's Scribular is unverified. Under `admin`, Scribular and Terminal have mic access; T3 Code is denied.

Stopped and cleaned up in the VM:
- killed our uitest and tmux runs;
- deleted `/Users/admin/cargo-target-echo` (5.1 GB) and the scratch audio;
- removed the `runs/` dirs;
- restored output volume to 45.

Left in place:
- the clone `/Users/admin/src/scribular-tauri`, which already existed (fast-forwarded to 420e052, `npm ci` run);
- one keychain partition-list entry that `trust-build.sh` added for the deleted build.

No AEC run completed. The one attempt (as `admin`, inside tmux-anchor) failed at step 20 with "Listing app audio sources timed out".

Next, if Patrick approves: create a clone owned by `uitest` (for example `/Users/Shared/scribular-uitest/src`) and build there. Run through the isolated dispatch (no `SCRIBULAR_UITEST_LOCAL`). First check that the `uitest` user's Scribular gets the live mic.

## Evidence
`plans/evidence/2026-12-10-echo-hw/` (transcripts, counters, delay and ERLE numbers; no large WAVs committed).

### Resume checkpoint

- Confirmed the Tart VM hostname. Removed stale admin and shared UITest locks for absent PID 91195. No process was stopped.
- Shared test clone exists on main. The previous scratch directory and echo-specific Cargo target are absent.
- Isolated Aqua dispatch, the microphone grant, and app-audio enumeration are the next checks. AS7 measurements are pending. AS8 remains manual.

- AS7 VM comparison will track false You lines, the first five seconds, playback doubling, and AEC counters for both modes. The original physical-Mac acceptance run remains separate.
- Existing alignment checks require at least 90% render-fed frames and at most 1% late frames. The stored mixed WAV cannot yield same-run ERLE because the original mic samples are discarded.

- For the origin/main baseline, report the saved on/off microphone power ratio as an ERLE estimate from separate takes. For an exact same-run measurement, capture raw and processed samples around CaptureBlocks::push and capture reference positions in Render::push in a private diagnostic run. Compare cumulative mic samples against monotonic elapsed time and fit the reference-to-raw lag over time.

- The prebuilt doctor successfully started the isolated Aqua session (gui/502). Accessibility preflight failed. Screen Recording, keychain and app checks passed. The virtual input device is visible, but Scribular mic access and app-audio enumeration still need verification. Checking whether an existing authorized launcher can satisfy Accessibility.

- Confirmed the Accessibility client is Terminal.app in the uitest desktop session. The existing tmux anchor runs as admin. Resume after enabling Terminal.app in System Settings under Privacy & Security → Accessibility while logged in as uitest. Rerun isolated doctor before testing the mic and source picker.

## Status update (Claude orchestrator, 2026-12-10 evening)

- Stale locks (PID 55831, dead) removed from both lock paths.
- **Accessibility blocker: cause found and fixed.** Isolated runner launched the driver as `launchctl asuser 502 sudo -Hu uitest /bin/sh wrapper.sh`, so the TCC responsible process was the staged `uitest` binary (no grant). System TCC.db grants Accessibility/PostEvent/ScreenCapture to `com.apple.Terminal`. Fix: launch via `open -a Terminal.app x.command` in the uitest session (`IsolatedRunner.swift` `executeInner`). Branch `fix/uitest-isolated-terminal` @ c480bef (pushed). Isolated doctor: `ok Accessibility` x5.
- Debug build succeeded (38 min) at `/Users/admin/cargo-target/scribular-tauri/...`, then the shared cargo-target dir was deleted by another process (likely cwf cleanup). Use a dedicated CARGO_TARGET_DIR.
- **"Listing app audio sources timed out"**: `src-tauri/src/audio/system.rs:117`, limit 10 s (`:47`, debug override 12 s `:50-59`). `AudioCapCLI --list-sources` blocks on `NSWorkspace iconForFile` → `iconservicesagent` (Metal errors in VM); cold cache needs ~18 s. TCC fine (AudioCapture allowed for com.app.scribular.tauri). Intermittent (warm cache fast).
- Smoke flakes also seen: click point "covered by unknown app" (restored stale Terminal windows on top), Start recording not found.
- Mic: TCC allowed, mic stream running (Xrun warnings, AEC 5909 frames/59 s); non-silent level not yet measured.

## AS7 automated results (2026-12-11) — evidence: plans/evidence/2026-12-10-echo-hw/README.md

- Fixes on `fix/uitest-isolated-terminal` (pushed): c480bef Terminal launcher, 59c32cc stale Terminal windows, 8bfe1bf 45 s debug source-list deadline (release 10 s unchanged), 4e2a0d0 smoke assertion past attach delay.
- Takes (sonora-aec-alignment, volume 100, Apple Virtual Sound Device in/out 48 kHz): AEC on warm x2 fed/proc 0.995, late 0, dropped 0, You-dup 1/12 (8%); AEC off x3 You-dup 7-9/11-12 (64-82%). Cut 88% (target ≥90%), 8% absolute (target ≤5%): **narrow miss**.
- Cold first take (on-1): no client audio captured, mic -95 dBFS, fed 0.70, dropped 1378, "Audio capture insufficient" — same failure as smoke run 3. Cold-start capture issue, not AEC alignment.
- ERLE: cross-take estimate ~1.3 dB overall / 3-9 dB first 5 s — **not valid** (echo at mic only ~-38 dBFS, near the quiet level). Needs a same-run raw vs processed diagnostic capture.
- CPU 1633-1652 us/frame in debug build (target <500) — judge on release build.
- **Clock-drift root cause: DENIED.** AEC-off lag fits: 0.0-0.1 ms/min, ratio 1.0000. AVAudioEngine tap in uitest session: 1,483,200 frames / 30.90 s = 48,000.9 Hz. The earlier 0.87x was an ffmpeg capture artifact, not the CoreAudio mic clock. No drift fix warranted; `fix/echo-alignment` not created. Physical-Mac drift (ppm-level) remains for the deferred 30-min soak.
- Open: cold-start capture failure; ERLE needs diagnostic build; sonora-aec-on-call not run; AS8 manual (Patrick).
- 2026-12-11: review findings (doctor lock, atomic exit file, fail-fast launch, signal handling, narrowed rm) fixed in 15aec21; smoke 23/23 isolated. PR: https://github.com/pi0neerpat/scribular-tauri/pull/108
