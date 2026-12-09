# Record Screen Selected Microphone Display & "Open <App>" Action — Tauri spec
Status: approved by Patrick 2026-12-08; Date: 2026-12-08

## Summary
- **What:** Display the Mac's currently selected default microphone name on the idle Record screen (`In the room`), and add an `"Open <App>"` button inside the `"<App> isn't open"` warning callout (`rec 05`) to launch/focus the selected call app.
- **Why:** Clinicians have no way to verify which microphone macOS will record before pressing Start, and when a selected call app (like Zoom) isn't open yet, the warning banner leaves them to switch to Finder/Spotlight manually.
- **User-visible change:**
  - **New:** Small mic icon + active system default microphone name (e.g., `MacBook Pro Microphone`) below `In the room | On a call` when idle on `In the room` (falls back to `No microphone found` if none is connected), refreshed on view/window focus.
  - **New:** Compact `Open <App>` pill button inside the `"App isn't open"` warning callout for the 8 known call apps (`Zoom`, `Microsoft Teams`, `FaceTime`, `Slack`, `Discord`, `Google Chrome`, `Safari`, `Firefox`), launching or focusing the app via macOS bundle ID with a clear error if not installed.
- **Size / risk:** S–M (about 1 day). Main risk is launching arbitrary process names from `targetApp` (mitigated by a strict static Rust bundle-ID allowlist) or briefly stalling the UI thread on CoreAudio/LaunchServices calls (mitigated via `spawn_blocking`).
- **Needs from Patrick:** Confirm the 4 quick defaults below (show mic name on `In the room` only, `"No microphone found"` fallback, static 8-app allowlist for `Open <App>`, and pill `<Button>` matching the mockup).

## User workflow
```mermaid
flowchart LR
  A[Idle Record screen] --> B{Source mode}
  B -- In the room --> C[Show default mic name]:::new --> D[Click Start recording]
  B -- On a call --> E{Selected call app has audio?}
  E -- yes --> D
  E -- no --> F[Warning callout + Open App button]:::changed
  F -- Click Open App --> G[Launch/focus call app]:::new
  G -. not installed .-> H[Show inline error]:::new
  G --> D
  classDef new fill:#d4f4dd,stroke:#2d8a4e
  classDef changed fill:#fff3c4,stroke:#b58900
```
**UX impact:**
- Zero extra steps to record — clinicians see at a glance whether AirPods, USB mic, or the built-in mic is active before starting.
- One click inside the existing warning callout launches or brings forward Zoom/Teams/etc., and returning to Scribular refreshes the app-audio list automatically.

---

## Intent (why users need it; who)
Clinicians starting a session on the Record screen need confidence they are recording from the right microphone (`plans/ui-polish/2026-12-02-w1-w2-design-followups.md:15`) and a one-click way to launch a selected call app that isn't open yet (`plans/ui-polish/visual-gaps-recording-onboarding.md:30`, `plans/ui-polish/2026-12-08-remaining-feedback.md` §3.2–§3.3). Both were deferred from W2 specifically because they required small Rust backend commands.

## Tauri state today (what exists, what is missing, with file refs)
- **Record screen (`src/lib/components/RecordView.svelte`):**
  - Lines 699–777: Renders `.record-ring`, `"Click to record"`, `SegmentedControl` (`In the room` / `On a call`), `On a call` app picker + `.closed-app` `<Callout tone="warning">` (lines 767–771), and `"Your note will be written in <Style>."`. There is no `{:else}` branch for `In the room` to display the active microphone name, and no `"Open <App>"` button inside `.closed-app`.
  - Line 47: `Mic` icon (`src/lib/ui/icons/Mic.svelte`) is already imported.
  - Line 152: `const commonApps = ['Zoom', 'Microsoft Teams', 'FaceTime', 'Slack', 'Discord', 'Google Chrome', 'Safari', 'Firefox']`.
  - Lines 226–249: Already refreshes `microphonePermissionBlocked()` on mount + `window` `'focus'`, and `listAudioApps()` on `'visibilitychange'`.
- **Rust backend (`src-tauri/src/audio/mic.rs`, `commands.rs`, `lib.rs`):**
  - `mic.rs:21-46`: Exposes `permission_blocked()` (with debug env hook `SCRIBULAR_UITEST_MICROPHONE_PERMISSION=denied`) and uses `cpal = "=0.18.2"` (`cpal::default_host().default_input_device()`), where `device.description()?.name()` reads CoreAudio HAL metadata without opening an audio stream or triggering macOS TCC mic prompts.
  - `commands.rs:1539-1549,1835-1858`: Existing macOS open helpers (`open_privacy_settings`, `open_external_link`) call `/usr/bin/open` directly without a shell and sanitize errors.
  - `lib.rs:621`: Enforces `every_command_has_an_api_wrapper` (every `#[tauri::command]` must have an `invoke(...)` wrapper in `src/lib/api.ts`).
  - `commands.rs:2057`: Asserts the exact list of license-gated commands (read-only queries and external app open are not license-gated).
- **Preview & tests:**
  - `src/preview/mock-api.ts` must stub any new `src/lib/api.ts` exports; `rec-05` (`05-call-app-not-open.png`) is not yet registered in `src/preview/fixtures.ts` / `tools/visual-loop/screens.json`.
  - `src/lib/components/record-view-speaker-count.svelte.test.ts:35-45` explicitly mocks `../api` and will need stubs for new exports.

**Missing:** `default_input_device_name` Rust command + frontend display on `RecordView`, `open_call_app` allowlisted Rust command + `"Open <App>"` button inside `.closed-app`, `rec-05` preview registration, and unit/uitest coverage.

## Goals / Non-goals / Anti-goals
**Goals:**
- Query and display macOS's current default input device name on the idle Record screen (`In the room`), refreshing when the view mounts or the window regains focus/visibility.
- Launch or bring forward a known selected call app directly from the `"<App> isn't open"` warning callout using a strict static bundle-ID allowlist.
- Keep diagnostics privacy-clean (log event kind/error code only — never app names or device names) and avoid triggering macOS microphone permission prompts when reading the device name.

**Non-goals:**
- In-app microphone device selector dropdown in RecordView or Settings (explicitly out of scope for v1 per `docs/design/recording-and-session/README.md:244`).
- Automatic call-app detection or scanning arbitrary installed apps outside the 8 known `commonApps`.
- Changing `AudioCapCLI --list-sources` behavior (silent-but-running apps remain treated as not yet producing audio).

**Anti-goals:**
- Never pass unvalidated user/DB `targetApp` strings to `/usr/bin/open -a` or any shell command.
- Never open an audio input stream just to read the microphone name (must not trigger TCC mic prompt).
- Never leak raw stderr, file paths, or app names into user errors or diagnostics logs.
- Never introduce hard-coded color literals into `RecordView.svelte`.

## Requirements

### Selected Microphone Display
- **R1** Add a `default_input_device_name() -> Option<String>` function in `src-tauri/src/audio/mic.rs` (using `cpal::default_host().default_input_device()` and `device.description().ok().map(|d| d.name().to_string())`, trimming empty strings to `None`). In `#[cfg(any(debug_assertions, test))]`, honor an optional `SCRIBULAR_UITEST_MICROPHONE_NAME` env override (the value is trimmed; an empty or whitespace-only value → `None`, otherwise → `Some(trimmed value)`) matching `SCRIBULAR_UITEST_MICROPHONE_PERMISSION`.
- **R2** Expose `#[tauri::command] async fn get_default_microphone_name() -> Option<String>` in `src-tauri/src/commands.rs` (running via `tauri::async_runtime::spawn_blocking` so CoreAudio HAL queries never stall the main thread), register it in `lib.rs` `generate_handler![]`, and add `getDefaultMicrophoneName(): Promise<string | null>` in `src/lib/api.ts` (plus mock in `src/preview/mock-api.ts`).
- **R3** In `src/lib/components/RecordView.svelte`, when idle and `source.location === 'inRoom'` (and `!microphoneBlocked`), render a muted caption row directly below `.source-control` and above `"Your note will be written in <Style>."` with `<Mic size={12} />` and the device name (or `"No microphone found"` when `null`). Truncate long names cleanly (`max-width: min(320px, 100%)`, single-line ellipsis) with `title={micName}`. Refresh on mount, `window` `'focus'`, and `'visibilitychange'` while `active && !recording` (ignoring stale in-flight responses).

### `"Open <App>"` Action (`rec 05`)
- **R4** Add a static allowlist in `src-tauri/src/commands.rs` mapping the 8 known call apps to their macOS bundle IDs:
  - `"Zoom"` → `["us.zoom.xos"]`
  - `"Microsoft Teams"` → `["com.microsoft.teams2", "com.microsoft.teams"]` (tries Teams v2 first, falls back to legacy)
  - `"FaceTime"` → `["com.apple.FaceTime"]`
  - `"Slack"` → `["com.tinyspeck.slackmacgap"]`
  - `"Discord"` → `["com.hnc.Discord"]`
  - `"Google Chrome"` → `["com.google.Chrome"]`
  - `"Safari"` → `["com.apple.Safari"]`
  - `"Firefox"` → `["org.mozilla.firefox"]`
- **R5** Expose `#[tauri::command] async fn open_call_app(app_name: String) -> Result<(), String>` in `src-tauri/src/commands.rs`, register in `lib.rs`, and wrap as `openCallApp(appName: string): Promise<void>` in `src/lib/api.ts` (plus mock in `src/preview/mock-api.ts`). Reject any name not in the allowlist with a clean error without spawning a process. Launch via `/usr/bin/open -b <bundle_id>` inside `spawn_blocking` (trying candidate bundle IDs in order; no shell). On failure, log only a non-PII event/code via `crate::diag::log::log` and return a sanitized error (`"Couldn’t open {app_name}. Make sure it’s installed and try again."` — no raw stderr or filesystem paths).
- **R6** In `src/lib/components/RecordView.svelte`, inside `<Callout tone="warning" class="closed-app">` (`selectedApp && !selectedAppOpen`), render a neutral pill `<Button>` labeled `Open {selectedApp}` whenever `commonApps.includes(selectedApp)` (matching `docs/design/recording-and-session/mockup.html:421` and `PermissionNotice.svelte:11`). Disable the button while launch is in flight (`openingApp`), show any launch error cleanly inline (clearing when `selectedApp` changes or on retry), and refresh `listAudioApps` after launch and on `window` `'focus'` when returning to Scribular. Do not render the button for non-catalog `"Other App…"` selections.

### Preview & Visual Loop
- **R7** Register `rec-05` (`05-call-app-not-open.png`) in `src/preview/fixtures.ts`, `src/preview/PreviewHost.svelte`, and `tools/visual-loop/screens.json` (showing `On a call` + `Zoom` selected + empty audio apps so `"Open Zoom"` renders), and have `mock-api.ts` return `'MacBook Pro Microphone'` for `getDefaultMicrophoneName()` so `rec-01` matches `01-source-in-the-room.png`.

## Acceptance scenarios
- **AS1** (automated, `log/db/state`) Cargo unit tests (`cargo test --locked --manifest-path src-tauri/Cargo.toml`) verify:
  - `default_input_device_name` handles present, empty, and missing values (including debug override behavior).
  - `call_app_bundle_ids` accepts all 8 known apps and rejects unknown names, shell metacharacters, paths, and flags (`"-a"`, `"afplay"`).
  - `open_call_app_with` tries fallback bundle IDs (`Microsoft Teams` v2 → legacy), succeeds on first zero exit, and returns a sanitized error without raw stderr/paths when all candidates fail.
  - Existing `every_command_has_an_api_wrapper`, `as9_content_mutations_are_gated_and_deletions_remain_open`, and `production_rust_errors_use_the_diagnostics_logger` tests pass. Covers R1, R2, R4, R5.
- **AS2** (automated, `log/db/state`) Vitest tests (`npm test`) and `npm run check` verify:
  - `RecordView` displays the returned mic name on `In the room`, shows `"No microphone found"` on `null`, refreshes on `window` `'focus'`, hides on `On a call` / `microphoneBlocked`, and sets `title` for long names.
  - `"Open Zoom"` renders in `.closed-app` when `Zoom` is selected and not open, hides when `Zoom` is in `apps` or when a non-catalog `"Other App…"` (`afplay`) is selected, disables while launching, surfaces launch errors cleanly, and refreshes audio apps.
  - Existing `record-view-speaker-count.svelte.test.ts` and `mock-api.test.ts` pass. Covers R2, R3, R6, R7.
- **AS3** (automated, `ui-script`) Native `uitest` scenario (e.g. `tools/uitest/scenarios/record-mic-and-open-app.uitest` using `launch-with-env` `SCRIBULAR_UITEST_MICROPHONE_NAME`) verifies in the built `.app`:
  - `In the room` displays the configured microphone name and displays `"No microphone found"` when empty.
  - Selecting `On a call` → `Zoom` (when not playing audio) displays the warning callout with the `"Open Zoom"` button.
  - `npm run visual:loop` renders `rec-01` (with mic name) and `rec-05` (with `"Open Zoom"`) cleanly across Light, Dark, and picture themes without color literals. Covers R1–R7.
- **AS4** (manual, `manual-only (why: real macOS CoreAudio device switching and launching an actual installed third-party call app)`) On a real Mac:
  1. Open Scribular on `In the room`, confirm your active macOS input device name appears; switch input device in macOS Sound settings, refocus Scribular, and confirm the name updates without triggering a new mic permission prompt.
  2. Switch to `On a call`, pick an installed closed app (e.g. `FaceTime` or `Safari`), click `Open <App>`, and confirm macOS launches/focuses it; pick an uninstalled app (if any, e.g. `Discord`) and confirm the clean inline error appears without crashing. Covers R1–R6.

## Design notes (modules, commands/events, data model + migration, UI components)
- **Where it runs / data flow:** Two lightweight async Tauri commands running in `spawn_blocking`; zero new events, zero background polling threads, zero SQLite migrations.
- **Modules touched:**
  - `src-tauri/src/audio/mic.rs` (`default_input_device_name`)
  - `src-tauri/src/commands.rs` (`get_default_microphone_name`, `open_call_app`, `call_app_bundle_ids`, `open_call_app_with` for testability)
  - `src-tauri/src/lib.rs` (register both commands in `generate_handler![]`)
  - `src/lib/api.ts`, `src/preview/mock-api.ts`, `src/preview/fixtures.ts`, `src/preview/PreviewHost.svelte`, `tools/visual-loop/screens.json`
  - `src/lib/components/RecordView.svelte`
  - Tests: `src/lib/components/record-view-speaker-count.svelte.test.ts` (update API mock), new `src/lib/components/record-view-mic-and-open-app.svelte.test.ts`, `src/preview/mock-api.test.ts`, `tools/uitest/scenarios/record-mic-and-open-app.uitest`.
- **Commands & events:**
  - `get_default_microphone_name() -> Option<String>` (primitive return — no new `ts-rs` type file needed)
  - `open_call_app(app_name: String) -> Result<(), String>` (primitive return — no new `ts-rs` type file needed)
- **Migration:** None.
- **Spec author's calls:**
  - Use `cpal 0.18.2`'s `device.description()?.name()` (verified `DeviceTrait::name()` does not exist in 0.18.2); read-only CoreAudio HAL call does not open a stream or trigger TCC mic prompt.
  - Refresh mic name on mount + `window` `'focus'` + `'visibilitychange'` (matching existing `microphonePermissionBlocked` pattern) rather than spinning up a persistent CoreAudio listener thread.
  - Use `/usr/bin/open -b <bundle_id>` with a static 8-app allowlist (matching existing `open_privacy_settings` / `open_external_link` style) instead of adding `tauri-plugin-opener` or `NSWorkspace` feature flags.

## Dependencies and security check
**New dependencies: none.**

- [x] Uses existing `cpal = "=0.18.2"` and macOS `/usr/bin/open -b`.
- [x] Trust boundary enforced: `open_call_app` strictly allowlists known bundle IDs (no arbitrary process/path execution, no shell); errors are sanitized; diagnostics log no app/device names.

## Out of scope
- Microphone picker dropdown in Settings or Record screen (deferred v1 item).
- Automatic call-app detection or expanding `AudioCapCLI` to detect silent running apps.
- Window sizing, Trial pill bar cleanup, Session page / Coach polish (`plans/2026-12-08-ui-polish-feedback-spec.md`).
- Unrestricted Coach LLM chat (`plans/2026-12-08-coach-unrestricted-llm-chat-spec.md`).

## Depends on / interacts with
- **`2026-12-08-ui-polish-feedback-spec` (PR 1):** Zero overlapping files. Can run in parallel with PR 1.
- **`2026-12-08-coach-unrestricted-llm-chat-spec` (PR 2):** Zero overlapping files (`api.ts` and `lib.rs` touch different sections; trivially mergeable if concurrent).

## Decisions for Patrick (with recommended default)
1. **Where to show the selected microphone name:** **Default:** Show on `In the room` only (exact match to mockup `01` vs `02`/`05`, keeping `On a call` uncluttered). *(Alternative: show on both `In the room` and `On a call`.)*
2. **Fallback when no microphone is connected (`None`):** **Default:** Display muted `"No microphone found"` with the mic icon (hidden when `microphoneBlocked`, where the existing permission notice already renders).
3. **`"Open <App>"` scope for `"Other App…"` selections:** **Default:** Show `"Open <App>"` only for the 8 known call apps in the static Rust bundle-ID allowlist (strongest security, avoids broken `"Open afplay"` buttons).
4. **Button styling inside the `"App isn't open"` callout:** **Default:** Neutral pill `<Button>` (`Open {selectedApp}`), matching both `recording-and-session/mockup.html:421` and `PermissionNotice.svelte:11`. *(Alternative: `variant="link"`.)*

## Size and PR split
**S–M, about 1 day. One PR** covering both selected microphone display (R1–R3) and `"Open <App>"` (R4–R6) plus `rec-05` preview and tests (R7).

## Execution notes
- **2026-12-08:** Approved by Patrick (all defaults accepted: mic name on `In the room` only, `"No microphone found"` fallback when `None`, static 8-app bundle-ID allowlist for `Open <App>`, neutral pill `<Button>`). Reviewer: `cubic`. Harness: `claude` across all phases. Runs in parallel with PR 1 (`ui-polish-feedback`).
