# Sonora echo cancellation for "On a call" recordings

Shipped in PR #83. Spec: `plans/2026-11-29-sonora-echo-cancellation-spec.md`. macOS only.

## What it does

- **Removes speaker bleed from the mic.** In "On a call" mode (`InputMode::MicAndSystem`), the laptop mic also hears the client through the speakers. Scribular cancels that echo using the selected app's audio as the reference, so the client is not recorded twice.
- **Cleaned mic audio is the only mic audio stored.** The saved mixed WAV no longer sounds doubled, and the live and saved transcripts no longer show the client's words as "You".
- **No setting, screen or prompt.** In room mode (`InputMode::Mic`) never builds the canceller, and its mic output is unchanged.
- **Never blocks a recording.** If Sonora fails to start or a process call errors, the error is logged once and raw mic audio is used for the rest of the session.
- **Silence and noise produce no transcript.** The shared transcription engine uses voice activity detection for both sources. It skips windows without speech and omits segments with no speech near their timestamps.

## How it works

- `src-tauri/src/audio/echo.rs` wraps one `sonora` 0.3.0 `AudioProcessing` (pinned `=0.3.0`, BSD-3-Clause). Echo canceller on; noise suppression, AGC and high-pass off. 16 kHz mono in both directions, 10 ms (160-sample) frames, stream delay hint 0 ms (Sonora's adaptive delay estimator handles real latency).
- Data flow:
  - Mic writer thread: resample to 16 kHz, `EchoCanceller` process, then level meter, chunk write and `live.send` to transcription.
  - System writer thread: resample to 16 kHz, push the block and its timeline position to a bounded render queue, then its own meter, chunk and live path unchanged.
- The mic writer thread owns the Sonora instance and feeds render frames itself, so there is no lock on audio threads. Writers never block or wait on each other during live capture.
- Render queue capacity is 2 s of audio (`RENDER_CAPACITY` = 200 frames). When full it drops the oldest frames and counts them.
- Alignment: render frames arrive on their own thread and often after the mic frame for the same slot. The mic writer holds each capture frame until its render slot is present, or until a 100 ms lookahead (`RENDER_LOOKAHEAD`, 10 frames) has passed in mic time. A missing slot is fed as silence. Emitted block positions and lengths are unchanged; only the emit time moves back by up to 100 ms. The hold also applies while the app-audio attachment is pending.
- Expired frames are discarded, and queued and cached render is invalidated when its span ends. On stop or pause, the system writer is drained before the final mic drain.
- `src-tauri/src/jobs/session/capture.rs` creates the canceller and queue pair in `MicAndSystem` and hands ends to both writers. The system end attaches after the mic starts. `src-tauri/src/audio/chunk_writer.rs` carries the optional hooks.
- Voice activity detection lives in `src-tauri/src/stt/whisper.rs`.

## Config and data

- **`SCRIBULAR_AEC=0`** disables the canceller. Debug builds only (`cfg(debug_assertions)`); release builds ignore it. Any other value leaves it on. Use it for A/B comparison.
- **No new settings, commands, events, migrations or stored data.** Only cleaned mic chunks are stored; raw mic audio is not kept alongside.
- **Log lines** (app log, target `audio`, no audio or transcript content):
  - Start: `echo cancellation: on (on_call)` or `off (in_room)`, `off (disabled_by_env)`, `off (init_failed)`.
  - First five seconds: `echo cancellation startup: frames processed=..., render frames fed=..., render frames late=..., first matched render=... ms`.
  - Stop: `echo cancellation stop: frames processed=..., render frames fed=..., render frames dropped=..., render frames late=..., passthrough frames=..., average processing time=... us/frame`.
  - Errors: `echo cancellation init failed: ...` or `echo cancellation process failed; using raw mic: ...`, logged once.

## How to test

- **Unit tests** (AS1 to AS4, in `src-tauri/src/audio/echo/tests.rs`): `cargo test --locked --manifest-path src-tauri/Cargo.toml echo`. They cover 20 dB suppression of delayed echo, near-end preservation with silent render, block position and length with early, late and missing render, overflow counting, late-arrival matching, in-room passthrough, and single-log failure fallback.
- **STT silence/noise** (AS9): `cargo test --locked --manifest-path src-tauri/Cargo.toml --test stt -- --ignored silence_and_noise_produce_no_transcript fixture_transcribes_with_ordered_timestamps --test-threads=1`. Set `SCRIBULAR_MODELS` to the cached models if needed.
- **uitest** (AS5, AS6): use the signed debug bundle from `tools/uitest/README.md` ("Sonora AEC acceptance"). `sonora-aec-alignment.uitest` plays `tools/uitest/fixtures/keyboard-pr3-synthetic-speech.m4a` for at least 30 s in On a call mode. It expects `on (on_call)` and a stop line with at least 90% of processed frames fed and at most 1% late. `sonora-aec-modes.uitest`, run with `SCRIBULAR_AEC=0`, expects both `off (in_room)` and `off (disabled_by_env)`. Log checks only count lines from the current run. Swift checks: `tools/uitest/Tests/UITestCoreTests/AECSwiftTests.swift`.
- **Manual on a laptop** (AS7, AS8): without headphones, play a talk video, record On a call for 60 s while silent, and expect zero or near-zero "You" lines and no doubling. Repeat with `SCRIBULAR_AEC=0 npm run tauri dev` as the control, which should show false "You" lines. Then talk over the video for 30 s and expect your words in "You" lines and clear in playback.

## Known limits

- **AS7 and AS8 are unverified at merge.** They are manual-only checks for Patrick's laptop and have not been run. They need real speakers and a real mic with a person talking; the automation host is a VM with neither. The automated scenarios (AS5, AS6) only prove the path runs and the counters meet their thresholds.
- **Double talk.** Cancellation can muffle or clip the therapist's voice while both people talk. Only a real-laptop test shows this.
- **Latency.** Mic audio is emitted up to 100 ms later than capture; timeline positions are unchanged.
- **Render loss.** If render is more than 100 ms late or the queue overflows, those mic frames get silence as reference and the echo may pass through. These show up as `late` and `dropped` counts.
- **Not covered.** No transcript-level dedup of mic and client lines, no noise suppression or AGC, no Bluetooth-specific tuning, no Voice Processing I/O fallback, and no 30 min or longer drift soak.
- **No release switch.** `SCRIBULAR_AEC=0` is ignored in release builds, and there is no user toggle.
