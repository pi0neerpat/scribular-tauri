# Echo cancellation for "On a call" recordings (Sonora) — Tauri spec
Status: draft for cwf; Date: 2026-11-29

## Summary
- **What:** in "On a call" mode, Scribular removes the client's voice that the laptop mic picks up from the speakers.
- **Why:** without headphones, the client is recorded twice: playback sounds doubled and the transcript shows the client's words as "You". Not every therapist uses headphones.
- **User-visible change:** cleaner call recordings and transcripts without false "You" lines. No new setting or screen.
- **Size / risk:** M. Risk: the cleaning muffles the therapist's own voice while both people talk; only a real-laptop test can show that.
- **Needs from Patrick:** none before build. Two laptop checks at the end (AS7, AS8).

## User workflow
```mermaid
flowchart LR
  A[Choose On a call + app] --> B[Record]
  B --> C[Mic audio cleaned of speaker playback]:::new
  C --> D[Saved audio + live transcript]:::changed
  D --> E[Stop]
  E --> F[Playback and transcript]:::changed
  C -. cleaning fails .-> G[Raw mic used, recording continues]:::new
  G --> D
  classDef new fill:#d4f4dd,stroke:#2d8a4e
  classDef changed fill:#fff3c4,stroke:#b58900
```
**UX impact:**
- No new steps, prompts or settings.
- "You" lines that were the client's speech through the speakers disappear; playback no longer sounds doubled.
- In-room mode is unchanged.

---

## Intent (why users need it; who)
Therapists record online sessions in "On a call" mode: the mic captures the therapist ("You"), the selected app captures the client ("Client"). With laptop speakers, the mic also hears the client. Patrick's two physical-Mac tests (2026-11-28 and 2026-11-29, notes in the spike task's `spike/feedback-2026-11-28-host-test.md`) showed every "You" line was client bleed, timestamped lines in pairs 0–1 s apart, and the saved mixed audio audibly doubled.

The spike (`plans/2026-11-27-acoustic-echo-cancellation-spike-results.md`, PR #77) measured Sonora 0.3.0 on simulated bleed: duplicate lines 34/39 → 0/39, about 41 dB echo reduction, about 0.7 % of one core offline, best at a 0 ms delay hint. It shipped no product code. This spec puts Sonora in the app.

## Tauri state today (what exists, what is missing, with file refs)
Paths are under `src-tauri/src/`.
- Mic capture: `audio/mic.rs:102-150` (cpal, device-native rate, interleaved f32) → SPSC ring (`audio/ring.rs`) → `jobs/session/capture.rs:52`.
- Per-source writer thread: `audio/chunk_writer.rs:59-`. It resamples to 16 kHz mono (`audio/resample.rs:33`). Its `process` closure (`chunk_writer.rs:111-134`) updates the RMS meter, writes 5 s i16 chunks to the store, and `live.send((start, pcm))` to STT.
- App audio: the `AudioCapCLI` sidecar (`audio/system.rs:156-235`). It goes through the same ring, writer and resampler, and attaches after the mic (`capture.rs:400`). `chunk_writer.rs:97-110` pads its timeline with leading zeros via `align()` so both tracks share the 16 kHz sample timeline from recording start (`ring.rs:34-37,72`, `capture.rs:66-80`).
- The saved mixed WAV is built from stored chunks (`commands.rs:~1285-1309` → `audio/wav.rs:9`), so cleaning must happen before the chunk write.
- Modes: `RecordLocation::OnCall` → `InputMode::MicAndSystem` (`store/settings.rs:~83-93`). `jobs/session.rs:345-357` requires a target app for `MicAndSystem`.
- Labels: `text/merge.rs:2-27` ("You" = mic, "Client" = system). There is no cross-source dedup.
- Spike harness showing the Sonora API in use: `~/.local/state/clauffice/workflows/pi0neerpat__scribular-tauri/20261128-spike-acoustic-echo-cancellation/spike/aec-offline/src/main.rs:89-107`.

**Missing:** any echo cancellation; a path for app-audio frames to reach the mic writer; a debug off switch; AEC logging.

## Goals / Non-goals / Anti-goals
**Goals**: clean the mic stream in On a call mode before it is stored, metered or transcribed. Never lose or stop a recording because of AEC. Allow an A/B comparison on a debug build.
**Non-goals**: transcript-level dedup of mic and client lines; noise suppression, AGC or high-pass; In-room mode; a user-facing setting; Bluetooth-specific tuning; Voice Processing I/O.
**Anti-goals**: blocking or slowing the cpal callback or the system writer; storing both raw and cleaned mic audio; filtering transcript lines by phrase; logging audio or transcript content.

## Requirements (numbered R1..)
- **R1** Add `sonora = "=0.3.0"` and an `audio/echo.rs` module wrapping one `sonora` `AudioProcessing` with echo canceller on and NS/AGC/HPF off, 16 kHz mono both directions, in 10 ms (160-sample) frames, stream delay hint 0 ms.
- **R2** In `InputMode::MicAndSystem`, the mic writer runs each resampled 16 kHz block through the canceller before the meter, the chunk write and `live.send`. The cleaned audio is the only mic audio stored. The block's timeline position and length are unchanged; sub-frame remainders carry over to the next block.
- **R3** The system writer forwards each resampled 16 kHz block, with its timeline position, to the mic writer's canceller through a bounded non-blocking queue. When full it drops the oldest frames and counts them. For each capture frame, feed one render frame from the corresponding 10 ms slot, or silence if the slot is missing. **Render frames arrive on their own thread and routinely reach the queue after the mic frame with the same position (product review 2026-11-30: `frames processed=3773, render frames fed=370, dropped=0` with app audio playing the whole time, and the app audio leaked into "You" lines).** So the mic writer holds each capture frame until the render frame for its slot is present or a render lookahead of 100 ms (10 frames) has passed in mic time, then processes it, using silence if the slot is still missing. Emitted block positions and lengths stay as in R2; only the emit time moves back by up to 100 ms. The hold also applies while an app-audio attachment is pending, so the first render blocks have the same lookahead as later blocks. Open the selected tap directly and read its actual format from the helper instead of enumerating and probing all app sources again. Discard expired frames and invalidate queued and cached render when its span ends. The writers never block or wait on each other during live capture; on stop or pause, drain the system writer before processing the final mic drain.
- **R4** `InputMode::Mic` (In room) never constructs the canceller. Mic output there is byte-identical to today.
- **R5** If Sonora construction or any process call returns an error, log it once and pass raw mic audio through for the rest of the session. The recording continues.
- **R6** A debug-build-only env var `SCRIBULAR_AEC=0` disables the canceller (same `cfg(debug_assertions)` pattern as `license::dev_skip`, `license/mod.rs:278-284`). Release builds ignore it.
- **R7** At recording start, log one line `echo cancellation: on|off (<reason>)` (reasons: `on_call`, `in_room`, `disabled_by_env`, `init_failed`). At stop, log counts: frames processed, render frames fed, render frames dropped, render frames late (arrived after their slot was processed), passthrough frames, and average processing time per 10 ms frame. For enabled AEC, also log the first five seconds of render-fed and late frame counts and the sample time of the first matched render frame. No audio or transcript content.
- **R8** Use voice activity detection in the shared transcription engine for both audio sources. Skip windows without speech and omit segments with no speech near their timestamps before publishing the live or saved transcript. Keep recognized speech and its timestamps.

## Acceptance scenarios (numbered AS1..; Given/When/Then; tagged automated or manual with evidence method)
- **AS1** (automated, `log/db/state`: cargo test) Given a speech-like far-end signal (seeded noise shaped into syllables) and a mic signal = far-end delayed 80 ms, attenuated, low-pass filtered, plus noise, when both run through `audio/echo.rs` in 10 ms frames, then mic output energy 3 s after onset is at least 20 dB below the input. The first second from onset also meets 20 dB suppression when matching render blocks arrive 60 ms behind capture. Covers R1.
- **AS2** (automated, `log/db/state`: cargo test) Given a near-end-only mic signal and silent render, when processed, then output energy is within 1 dB of the input after 1 s. Covers R1 (own voice not removed while the client is silent).
- **AS3** (automated, `log/db/state`: cargo test) Given the mic writer with a canceller and render blocks that arrive late, early, in uneven sizes and not at all, then each output block has the same position and length as its input, no thread blocks, and the dropped-frame count matches the overflow. Covers R2, R3. Also: given render frames that consistently arrive 1 to 60 ms after the mic frame for the same slot (the mic writer drains first), every capture frame is fed its matching render frame (fed equals processed, late equals 0), and AS1's 20 dB suppression still holds under that arrival order. Given render frames that arrive more than 100 ms late, they count as late and the mic frame gets silence.
- **AS4** (automated, `log/db/state`: cargo test) Given `InputMode::Mic`, the stored mic chunks equal today's output for the same input. Given an injected process error, the session's remaining mic audio is raw passthrough and the error is logged once. Covers R4, R5.
- **AS5** (automated, `ui-script`) Given a debug bundle on this VM (no physical speakers), when an On a call recording runs with `afplay` playing `tools/uitest/fixtures/keyboard-pr3-synthetic-speech.m4a` (pattern: `tools/uitest/scenarios/system-audio-smoke-57s.uitest`) for at least 30 s and stops, then the session saves, the transcript has Client lines, playback opens, and the app log has `echo cancellation: on (on_call)` plus stop counters with render frames fed at least 90% of frames processed while the fixture plays, and render frames late at most 1% of frames processed. Read the startup counters separately to check how soon render reached Sonora. Covers R2, R3, R7.
- **AS6** (automated, `ui-script`) Given the same debug bundle launched with `SCRIBULAR_AEC=0`, and separately an In room recording, then the log shows `off (disabled_by_env)` and `off (in_room)`. Covers R4, R6, R7.
- **AS7** (manual, `manual-only (why: needs physical speakers and mic; this Mac is a VM)`) On Patrick's laptop, no headphones, normal volume: build the branch debug app (`git fetch && git switch feat/sonora-aec && npm install && npm run tauri dev`). Start playing a YouTube talk video before starting On a call, then record 60 s while staying silent. Expect zero or near-zero "You" lines and playback without doubling. Check the first five seconds separately for client speech attributed to "You". Repeat with `SCRIBULAR_AEC=0 npm run tauri dev` as the control (expect false "You" lines). Record both transcripts and the AEC stop counters from the log.
- **AS8** (manual, `manual-only (why: needs a person talking over playback)`) Same setup: talk over the video for 30 s of the 60 s. Expect Patrick's words in "You" lines and his voice clear in playback (not chopped or muffled). Note any word loss.
- **AS9** (automated, `log/db/state`: real-engine cargo test) Given fixtures of 16 kHz mono silence and seeded noise above the streaming silence threshold, when transcribed with the app's Whisper base model, then neither fixture produces transcript segments. The speech fixture still produces recognized words with ordered timestamps. Run `cargo test --locked --manifest-path src-tauri/Cargo.toml --test stt -- --ignored silence_and_noise_produce_no_transcript fixture_transcribes_with_ordered_timestamps --test-threads=1` with `SCRIBULAR_MODELS` pointing to the cached models if needed. Covers R8.

## Design notes (modules, commands/events, data model + migration, UI components)
- **Where it runs / data flow:** mic writer thread: resample → `EchoCanceller::process(position, &mut pcm)` → meter → chunk write → `live.send`. System writer thread: resample → `render_tx.push(position, pcm)` → its own meter/chunk/live path, unchanged.
- **Modules:** new `audio/echo.rs` (canceller, frame buffering, render queue, counters, tests). Touch `audio/chunk_writer.rs` (optional canceller and render-sender hooks on the writer), `jobs/session/capture.rs` (create the pair in `MicAndSystem` and hand ends to both writers; the system track attaches later, so the render sender must be attachable after the mic starts), `audio/mod.rs`.
- **Commands & events:** none.
- **Migration:** none.
- **UI components:** none.
- **Spec author's calls:**
  - Mic thread owns the Sonora instance and feeds render frames itself: one thread touches it, no lock on audio threads.
  - The delay hint is fixed at 0 ms: best in the spike; Sonora's adaptive delay estimator handles real latency.
  - Store only cleaned mic audio: this is what fixes the doubled playback (approved by Patrick 2026-11-29).
  - No user setting, debug env switch only (approved by Patrick 2026-11-29).
  - Render queue capacity is 2 s of 16 kHz audio: covers sidecar start jitter without unbounded memory.

## Dependencies and security check

| Crate / package | Exact pin | License | Why not in-house |
|---|---|---|---|
| sonora | `=0.3.0` | BSD-3-Clause | Pure-Rust WebRTC AEC3 port; writing AEC is out of scope. Spike-measured. |

- [x] **License:** BSD-3-Clause, compatible with a closed-source app.
- [x] **Known vulnerabilities:** OSV returned no advisories for the 11 newly locked registry package versions, including `sonora` and its transitive additions.
- [x] **Install-time code:** none of those 11 versions declares or ships a Cargo build script.
- [x] **Downloaded artifacts:** none.
- [x] **Exact version pin:** `=0.3.0`. MSRV 1.91; toolchain is 1.99.1.

## Out of scope
- Transcript-level cross-source dedup: only if AS7 shows residual duplicates (follow-up spec).
- Drift soak (30 min+) and Bluetooth speakers: follow-up after AS7/AS8.
- Voice Processing I/O fallback: only if Sonora fails AS7.

## Depends on / interacts with (other specs by slug)
- **acoustic-echo-cancellation-spike** (merged, PR #77): source of the crate choice and parameters.
- **recording-p4**: owns `chunk_writer.rs` and capture. Keep its pending-audio and meter behaviour unchanged.

## Decisions for Patrick (with recommended default)
1. Store only cleaned mic audio, or raw too? **Default:** cleaned only (approved).
2. User-facing toggle? **Default:** none; debug `SCRIBULAR_AEC=0` only (approved).

## Size (S/M/L, rough days) and suggested PR split if > ~1 PR
**M, about 1 day.** One PR covering automated AS1–AS6 and AS9, plus AS7–AS8 as Patrick's laptop checks.

## Execution notes (optional)
- 2026-11-29: reviewer Cubic. Harness Hermes (codex home `~/.codex`): build gpt-6.2-sol, verify gpt-6-luna, review gpt-6.2-sol.
- This Mac is a VM with no physical speakers or mic. Do not block on audio hardware: AS5/AS6 prove the path runs; AS7/AS8 are Patrick's.
- License gate: build a debug bundle and run uitest with `SCRIBULAR_SKIP_LICENSE=1`, as in the spike task.
