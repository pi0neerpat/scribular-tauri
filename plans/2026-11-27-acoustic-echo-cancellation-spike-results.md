# Acoustic echo cancellation spike — decision note

## Decision

**Simulated AS2 passed; no hardware verdict or ship recommendation.** Try Sonora first on the physical Mac (slightly better rejection at 0 ms in simulation), with aec3 as the alternate software AEC candidate. Production AEC needs physical offline and live passes, including double-talk preservation. The VPIO probe remains conditional on both candidates failing physical AS2.

Patrick's November 28, 2026 physical-Mac run was a no-AEC baseline: he heard a doubled client in the mixed WAV, all 3/3 `You` turns were false (he did not speak), and adjacent timed transcript lines overlapped. Some words appear only in the mic transcript; others are repeats across differently split lines. This is qualitative host evidence, not a controlled three-take AS1 duplicate-rate measurement. The false-`You` fraction has a different denominator from the AS2 duplicate rate.

## AS2 — simulated only

The checked-in 57.344 s synthetic-speech fixture `tools/uitest/fixtures/keyboard-pr3-synthetic-speech.m4a` was decoded once to mono 16 kHz PCM16. The three takes use 40/80/120 ms direct-path delays, a one-pole low-pass, three taps (relative delays 0/13/37 ms; gains 0.38/0.13/−0.08), and independently seeded Gaussian noise (15 PCM counts RMS). No near-end talk, clock drift, clipping, or hardware I/O was introduced. Both candidates were given the aligned, unshifted app PCM first for each 160-sample/10 ms frame. Sonora uses the per-capture stream-delay API; aec3 uses the initial delay hint. Both retain their internal adaptive delay estimator; the swept value is not a forced physical delay. Ancillary aec3 NS/AGC/high-pass and Sonora NS/AGC are off.

The harness uses the app's actual `stt/stream.rs` for silence gating, windowing and same-source overlap handling; it uses whisper-base and the production English/beam-5/suppress-non-speech parameters on CPU rather than the app's Metal backend. A duplicate is a mic segment with at least 0.8 normalized word-sequence similarity to any client segment starting within ±3 s, divided by client segment count. As a separate partial-overlap diagnostic, count mic lines with a contiguous match of at least four words in the joined client lines intersecting the mic line's ±3 s window. These diagnostics measure raw Whisper segments before turn merging. ERLE is the mic input/output power ratio over 100 ms reference-active windows (reference RMS at least 0.002), averaged as dB across the three takes; the post-convergence column starts 3 s after the first active block (the source has 3 s of leading silence). CPU is single-thread process-loop CPU time divided by audio duration, not app CPU or capture-thread overhead.

| Simulated candidate | Delay hint (ms) | Duplicate / Client | All `You` | Partial-overlap diagnostic | ERLE since onset / after 3 s (dB) | Offline CPU (% of 1 core) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw baseline | — | 34/39 (87.18%) | 39 | 33 | 0 / 0 | — |
| Sonora 0.3.0 | 0 | 0/39 (0%) | 0 | 0 | 41.01 / 40.95 | 0.66 |
| Sonora 0.3.0 | 50 | 0/39 (0%) | 0 | 0 | 40.77 / 40.95 | 0.68 |
| Sonora 0.3.0 | 100 | 0/39 (0%) | 1 | 0 | 36.90 / 40.95 | 0.68 |
| Sonora 0.3.0 | 150 | 0/39 (0%) | 2 | 0 | 32.79 / 40.95 | 0.66 |
| Sonora 0.3.0 | 250 | 0/39 (0%) | 3 | 0 | 28.71 / 40.95 | 0.64 |
| aec3 0.4.0 | 0 | 0/39 (0%) | 0 | 0 | 39.95 / 39.86 | 0.81 |
| aec3 0.4.0 | 50 | 0/39 (0%) | 0 | 0 | 39.95 / 39.87 | 0.83 |
| aec3 0.4.0 | 100 | 0/39 (0%) | 1 | 0 | 36.11 / 39.87 | 0.86 |
| aec3 0.4.0 | 150 | 0/39 (0%) | 2 | 0 | 32.09 / 39.87 | 0.83 |
| aec3 0.4.0 | 250 | 0/39 (0%) | 3 | 0 | 28.24 / 39.86 | 0.85 |

Simulated raw mic residual was −28.91 dBFS from first active audio and −28.98 dBFS after 3 s. At the 0 ms hint, simulated residual was −69.92/−69.93 dBFS with Sonora and −68.86/−68.84 dBFS with aec3. Across all 30 cleaned takes the strict duplicate count fell to zero; at 0 and 50 ms no mic line remained. The lowest individual cleaned-take ERLE was 27.94 dB since onset and 39.84 dB after 3 s. This does not show whether genuine speech would survive. The harness built on Rust 1.99.1 (Sonora declares MSRV 1.91; aec3 does not declare one); this did not test the minimum toolchain.

No offline output frame went missing. That is not a ring xrun count. Dropped capture blocks, live added latency (including queueing), and unchanged chunks/mix in a live A/B are unmeasured for both candidates at all delays; 10 ms is frame size, not measured latency. At the larger hints some unmatched `You` lines remained, so zero strict duplicates is not proof of no false attribution. A separate cross-channel dedup pass is still worth testing as a fallback, not treating as a prerequisite justified by the simulated best cells. Use the whole client time window and guard near-end speech; no blanket line removal or mic gate is approved without double-talk data. A transcription-only change will not fix the audible double in the mixed playback.

## Code paths relevant to a follow-up

- Live-to-UI: `src/lib/components/LiveTranscript.svelte` accumulates source events and calls `liveTranscript`. Final labeled speaker turns: `src-tauri/src/jobs/session.rs:1303` calls `src-tauri/src/text/merge.rs:21`, which sorts by start and groups consecutive same-speaker segments, not cross-source dedup. Timed playback goes through `src-tauri/src/commands.rs:553` and sorts both sources' persisted segments as separate lines; a text-level mitigation must explicitly cover both surfaces.
- Recovery does re-transcribe raw persisted per-source chunks (`src-tauri/src/jobs/session.rs:634`, especially `:659`); a live-feed-only AEC would leave that path untreated. Final diarization reads stored samples to label existing segments, not to re-run Whisper. Playback sums raw i16 sources with clipping (`src-tauri/src/audio/wav.rs:9`, `src-tauri/src/commands.rs:1309`). The ON/OFF prototype must preserve the same input samples in both stored streams and in the mixed WAV.

## Reproduce AS2 on the VM

Run from the checkout root. The spike sources, standalone `Cargo.lock`, WAVs, Whisper JSON, and logs are outside Git under the task directory. Use a uniquely named clone and reserve `$HOME/cargo-target/<clone-name>` for it alone. The setup below rejects relative paths, other targets, and symlink redirection. On the physical host, copy the harness sources, `AS1-host.uitest`, Python scripts, and `double-talk-script.txt` from the task's `spike/` directory to the equivalent location there (no need to copy generated WAVs or any real session data).

```sh
setup_spike() {
  task="$HOME/.local/state/clauffice/workflows/pi0neerpat__scribular-tauri/20261128-spike-acoustic-echo-cancellation"
  spike="$task/spike"
  repo=$(pwd -P) || return 1
  target="$HOME/cargo-target/${repo##*/}"
  case "${CARGO_TARGET_DIR:-$target}" in
    "$target") ;;
    *) printf 'Use the absolute target reserved for this clone: %s\n' "$target" >&2; return 1 ;;
  esac
  mkdir -p "$target" && [ "$(cd "$target" && pwd -P)" = "$target" ] || {
    printf 'Target must not redirect to another directory: %s\n' "$target" >&2; return 1;
  }
  export SCRIBULAR_REPO="$repo" CARGO_TARGET_DIR="$target"
  model="$HOME/Library/Caches/scribular-uitest/models/ggml-base.bin"
  cargo build --locked --release --manifest-path "$spike/aec-offline/Cargo.toml"
}
setup_spike
```

Run the setup above on the host too, in each shell that needs those variables. If setup fails, correct the error and rerun `setup_spike` before continuing. Only the VM simulation needs the following block:

```sh
ffmpeg -v error -y -i tools/uitest/fixtures/keyboard-pr3-synthetic-speech.m4a \
  -ac 1 -ar 16000 -c:a pcm_s16le "$spike/fixture.wav"
python3 "$spike/sweep.py" "$CARGO_TARGET_DIR/release/aec-offline" "$model" \
  "$spike/simulated-final" --simulate "$spike/fixture.wav"
```

The table's aggregate is in `spike/as2-simulated-final.log`; per-take cells are in `spike/simulated-final/metrics.csv`. The picker-fix build reran the sweep (`spike/as2-simulated-picker-recovery.log`, `spike/simulated-picker-recovery/metrics.csv`) and reproduced the duplicate and ERLE gates in all 30 cleaned takes. Offline CPU timing varies with VM load. The standalone harness release profile is for meaningful CPU timing; **the Scribular app bundle is always debug**.

## VM recording controls and demo follow-up

On November 28, 2026, the signed debug bundle launched with `SCRIBULAR_SKIP_LICENSE=1` and the `On a call` control was reachable. App source enumeration was intermittent: one probe showed “Listing app audio sources timed out” with an empty dynamic list; a second probe selected `afplay` and observed `App: afplay` using `pick-call-app`, which retries via Refresh on a source-list timeout. The retained test profile opened the picker directly without the first-use explainer. The earlier Keychain search error did not recur; automatic trust succeeded without a prompt.

The picker-fix build passed a 23-step VM probe on a signed debug bundle: it selected `afplay`, quit, relaunched with the retained profile, reopened the picker from `App: afplay`, and selected a new `afplay` process. Neither half pressed Start. The probe assumes onboarding is complete, the first-use app-audio explainer has been acknowledged, and the profile has no saved call app at the start. To rerun it with those preconditions, set `spike` as above and `app` as below:

```sh
SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest "$spike/AS1-picker-relaunch.uitest" --app "$app"
```

The probe plays a loop so `afplay` appears in the picker but never presses Start. This is not a capture, transcript, or AEC verification. The previous AS1 draft asserted `App: afplay` before starting any playback and failed at that assertion on the VM. The replacement host scenario (`spike/AS1-host.uitest`) selects a live `afplay` source on every run instead of relying on a saved selection. It uses the short loop for discovery, waits for selection, then replaces the loop with the single 57-second fixture just before Start so capture does not detach at a loop restart.

For verify's app-audio demo, use the existing clean-profile smoke separately from the physical AS1 takes:

```sh
SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest tools/uitest/scenarios/system-audio-smoke-57s.uitest --app "$app"
```

This smoke checks `neighborhood` from the fixture transcript. After it passes, rerun with `--record 20261128-acoustic-echo-cancellation-happy-path` for the demo. Neither run measures physical bleed or verifies AEC.

## Producer verification still needed on host Mac

Use a quiet room, built-in mic, normal speaker volume, and no headphones except for the AS4 control. Use a dedicated test profile or disposable macOS account; the script keeps existing data so retention settings persist. Do not export real calls. First-time signing and permissions are in `tools/uitest/README.md`. Do not use the release bundle or retry its expired trial. Run the target/harness setup above before these commands; it builds both `aec-offline` and `export-take`. The offline commands need the cached `ggml-base.bin` at `$model`; if absent, use the model setup in `tools/uitest/README.md` before running them.

```sh
build_host_debug() {
  unset app
  umask 077
  npm ci || return 1
  # Only for a fresh per-clone target; this builds libs, not a release app:
  TAURI_CONFIG='{"bundle":{"macOS":{"frameworks":[]}}}' cargo build --locked --release --manifest-path src-tauri/Cargo.toml --lib || return 1
  stamp="$spike/host-debug-build-start"
  touch "$stamp" || return 1
  APPLE_SIGNING_IDENTITY='Scribular Local Dev' npm run tauri -- build --debug --bundles app --config tools/uitest/tauri-debug-overlay.json || return 1
  app=$(find "$CARGO_TARGET_DIR/debug" -name Scribular.app -newer "$stamp" -print -quit) || return 1
  case "$app" in
    *.app) printf '%s\n' "$app" ;;
    *) printf 'No fresh debug Scribular.app found in %s/debug\n' "$CARGO_TARGET_DIR" >&2; return 1 ;;
  esac
  export SCRIBULAR_SKIP_LICENSE=1
  swift run --package-path tools/uitest uitest doctor --no-prompt --app "$app"
}
build_host_debug
```

If the build or doctor fails, correct the error and rerun `build_host_debug` before starting Scribular.

For one-time profile setup, start `SCRIBULAR_SKIP_LICENSE=1 "$app/Contents/MacOS/scribular"` from a terminal. Finish onboarding, allow Microphone and Screen & System Audio Recording, and enable Settings → Recording → Audio recording → On. Play the fixture with `/usr/bin/afplay tools/uitest/fixtures/keyboard-pr3-synthetic-speech.m4a` in a second terminal. On the Record screen, click `On a call`, dismiss the first-use explainer with `Choose an app to try recording` if shown, and choose `afplay` while it plays. Confirm the Record screen shows `App: afplay`, stop playback, and quit Scribular. The script uses that saved button to reopen the picker, then checks that the newly started process is selectable. The signed debug *bundle* uses the regular database path and account; the `tauri dev` path/account are different. The exporter opens the existing SQLCipher database read-only, may request Keychain access on the host (approve only for this test), never prints the key, and exports per-source PCM plus timestamped source segments. Use fresh output directory names. `latest` is safe only with no other sessions being recorded on that profile; otherwise use the exact session ID.

```sh
host="$spike/host"
mkdir -p "$host"
db="$HOME/Library/Application Support/com.app.scribular.tauri/scribular.db"
bin="$CARGO_TARGET_DIR/release/aec-offline"
run_take() {
  SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest "$spike/AS1-host.uitest" --app "$app" &&
  "$CARGO_TARGET_DIR/release/export-take" "$db" database-key latest "$host/$1"
}
```

**AS1 — unverified.** Say nothing during capture. Repeat at normal volume, then high volume; note the hardware, route and volume separately. Check the real App and mic WAVs and `segments.json`, the `You`/`Client` turns, and whether playback is doubled.

```sh
for n in 1 2 3; do run_take "A-$n" || break; done
python3 "$spike/sweep.py" "$bin" "$model" "$host/A-normal-baseline" --stt-only --takes "$host"/A-[123]
python3 "$spike/sweep.py" "$bin" "$model" "$host/A-normal-sweep" --takes "$host"/A-[123]
# Raise the built-in-speaker volume, then repeat without speech:
for n in 1 2 3; do run_take "A-high-$n" || break; done
python3 "$spike/sweep.py" "$bin" "$model" "$host/A-high-sweep" --takes "$host"/A-high-[123]
```

**AS3 — unverified, conditional on real AS2.** The host control is `run_take A3-control`. There is no AEC-enabled app bundle or live prototype in this spike: the simulated pass does not establish the real gate. If physical AS2 passes, place the experimental patch under `spike/`, build a separate signed debug bundle by the same recipe, set `app` to that bundle, and use `run_take A3-live`. Instrument the prototype around the mic `live.send` (after raw storage, `src-tauri/src/audio/chunk_writer.rs:111–134`) and around reference enqueue/dequeue. While each take runs, sample for 60 s from a second terminal and save logs:

```sh
# Set mode=control or mode=live to match the take in progress.
top -l 60 -s 1 -pid "$(pgrep -x scribular)" -stats pid,command,cpu > "$spike/host/A3-$mode.cpu.log"
rg 'samples of (mic|system) dropped|AEC spike.*latency' "$HOME/Library/Application Support/com.app.scribular.tauri/logs/scribular.log"
# After adding deterministic dual-source replay to the prototype, compare identical
# input runs (not two independent acoustic recordings), using output captured via
# the actual chunk writer and mixed-WAV endpoint:
for name in mic.wav app.wav mixed.wav; do cmp "$host/A3-replay-off/$name" "$host/A3-replay-on/$name" || break; done
```

Measure CPU delta (<5% of one core), added drops (0), and added mic-frame ingress-to-live-feed latency (<100 ms). During a separate 30 min live soak, repeat the fixture through the same captured player process and compare reference-to-raw-mic lag at the start and end. Record any drift and change in residual echo; if cancellation degrades, correct alignment and rerun. Check deterministic byte equality separately from the physical run; separate takes of mic noise cannot be expected to compare equal.

**AS4 — unverified; manual-only (needs a person reading the script aloud over the fixture).** With normal speaker volume, read `double-talk-script.txt` once at a steady pace after the fixture begins in each run; then repeat the same reading on headphones, with the same mic and placement. Keep the headphones run as raw mic. Set `engine` and `delay` to the physical AS2 winner before executing the clean command. Compare per-pair and mean WER; cleaned speaker WER may be no more than 3 percentage points worse than raw headphone WER.

```sh
for n in 1 2 3; do run_take "B-speaker-$n" || break; done
# Switch playback to headphones before these three runs (same mic):
for n in 1 2 3; do run_take "B-headphone-$n" || break; done
for n in 1 2 3; do
  s="$host/B-speaker-$n"; h="$host/B-headphone-$n"
  "$bin" clean "$engine" "$delay" "$s/app.wav" "$s/mic.wav" "$s/clean.wav" &&
  "$bin" stt "$model" "$s/clean.wav" "$h/mic.wav" &&
  python3 "$spike/wer.py" "$spike/double-talk-script.txt" "$s/clean.json" "$h/mic.json" || break
done
```

**AS5 — unverified; manual-only (needs a Bluetooth speaker paired by hand).** Pair and select the Bluetooth speaker as the macOS output, leave the input on the built-in mic, use the same reference and normal listening level, and do not speak. Compare residual and overlap with the built-in route and record the effect of the additional delay. Do not conclude reference quality from the presence of app samples alone.

```sh
for n in 1 2 3; do run_take "A-BT-$n" || break; done
python3 "$spike/sweep.py" "$bin" "$model" "$host/A-BT-sweep" --takes "$host"/A-BT-[123]
```

**AS6 — automated.** Use `git diff --stat origin/main...HEAD` to check the PR diff from the merge base; comparing branch tips directly also counts unrelated changes on main. Only `plans/` documents belong in the PR, not product code, tool changes, lockfiles, WAVs, or spike executables.
