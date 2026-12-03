# UI polish W2: the Record screen — Tauri spec
Status: draft for cwf; Date: 2026-11-30

## Summary
- **What:** the Record screen (before, during and after the speech-model download) looks like the approved design: toolbar title, a white record disc with a red dot, an In the room | On a call segmented control, a call-app pop-up and menu, big clock with level meters while recording, a live-transcript disclosure, an amber "Not hearing" callout, and a popover on Stop.
- **Why:** this is the first screen every therapist sees and the one on screen during a session. It has to look finished for the release, the website and demos.
- **User-visible change:**
  - Record button and the Pause and Stop buttons are redrawn (text moves to captions).
  - The source choice, call-app picker and app-audio sheet are redrawn.
  - Recording shows a large clock and segmented meters.
  - "How many people spoke?" becomes a popover on Stop.
  - A few labels change to the design's wording ("4 or more", "Keep Recording", "Show Transcript").
- **Size / risk:** M. Risk: about 20 uitest scenarios drive this screen by accessible name ("Start recording", "App: afplay", "Choose an app to try recording", and more) and by waiting for the download text to go away.
- **Needs from Patrick:** two small decisions below, both with defaults.

## User workflow
```mermaid
flowchart LR
  A[Open Record screen]:::changed --> B[Getting ready ring while model downloads]:::changed
  B --> C[In the room / On a call]:::changed
  C -- On a call --> D[Pick call app from menu]:::changed
  D -- first time --> E[App-audio sheet]:::changed
  C --> F[Click record disc]:::changed
  E --> F
  F --> G[Clock, meters, Pause, Stop]:::changed
  G -- call silent --> H[Amber Not hearing callout]:::changed
  G --> I[Stop: how many people popover]:::changed
  I --> J[Session page opens]
  classDef changed fill:#fff3c4,stroke:#b58900
```
**UX impact:** same steps, same accessible controls, new look. The only wording changes are the ones the design's README states. Nothing is added or removed from the flow.

---

## Intent (why users need it; who)
Parent design: `plans/2026-11-28-ui-polish-design.md` (approved by Patrick, 2026-11-28; read Decisions, Constraints, Anti-goals and "Acceptance (every task)"). W2 is the first task of Lane B (W2 → W3 → W4) and depends on W0b (merged to `main`; parts in `src/lib/ui/`, tokens in `src/theme.css` from W0a). Behavior stays as built by recording p3/p4; this task changes how it looks. Gap source: `plans/ui-polish/visual-gaps-recording-onboarding.md` (rows copied below) and `plans/ui-polish/visual-gaps-shell-shortcuts-theme.md`.

Design references (README wins over PNG; the PNG wins where the README is silent). Base `/Users/admin/Projects/Scribular/docs/design/`:
- `recording-and-session/README.md`, chosen option A. PNGs in `recording-and-session/screens/`: `01-source-in-the-room`, `02-source-on-a-call`, `03-call-app-menu`, `04-app-audio-permission`, `05-call-app-not-open`, `06-recording-a-minimal`, `07-cant-hear-the-call`, `10-stop-how-many-people`, `23-recording-starts`, `24-transcript-auto-collapsed`, `25-transcript-reopened`.
- `onboarding/README.md`. PNGs in `onboarding/screens/`: `02-getting-ready`, `04-app-audio`. Screen 03 is the macOS prompt: nothing to build.
- Not chosen, do not build: recording-and-session 08, 09, 14, 15.

## Tauri state today (what exists, what is missing, with file refs)
- `src/lib/components/RecordView.svelte` (598 lines): `<h2>Record</h2>` (`:454`), radio `<fieldset>` "Recording source" (`:460-465`), `App:` button and the "Choose a call app" dialog of plain buttons incl. Refresh/Close (`:467-480`), recording block with text clock, Pause, Stop and two `<meter>`s (`:482-493`), the 6.75rem record button inside `.record-ring` with the download sentence (`:496-519`), `StylePicker` (`:523`), notices (`:524-532`), the "App audio access" `<dialog>` (`:543-557`), the speaker-count `role="dialog"` (`:558-566`), and a `<style>` block with `.record-plate`, `.record-action`, `.record-ring` using `Highlight`, `Canvas`, `#180000` and `#0007` literals.
- `LiveTranscript.svelte` (49 lines): plain "Show transcript"/"Hide transcript" button and `<pre>`; the auto-collapse rule (20 s hold, then 60 s or 20 words per input) is built and stays.
- `PermissionNotice.svelte` (11 lines): `<p role="alert">` with one button.
- Shared parts available in `src/lib/ui/` (`index.ts`): `Button`, `IconButton`, `SegmentedControl`, `Callout`, `Sheet`, `Popover`, `Menu`, `Toolbar`, `LevelMeter`, `ProgressBar`, `Spinner`, `Ring`, `Badge`, `Card`, `Switch`, icons (`Mic`, `RecordDot`, `ChevronDown`, `Search`, `Sparkles`, `Doc`, ...). Tokens (`--theme-*`, type scale, radii, shadows) in `src/theme.css`.
- uitest scenarios touching this screen (names W2 must keep stable; see R16):
  - `recording-pr3-as10`..`as16`, `keyboard-pr3-*` (11 files), `system-audio-smoke*`, `theme-pr3-as9-as12-live-recording`, `theme-pr3-as12-fallback-and-gates`, `session-coach-pr3-as11-*`.
  - Unit tests: `src/lib/components/record-and-sample.test.ts`, `record-view-speaker-count.svelte.test.ts`.
- **Missing:** everything in the gap checklist below.

## Goals / Non-goals / Anti-goals
**Goals:**
- Every owned screen (rec 01–07, 10, 23–25; onboarding 02, 04) matches its design PNG in layout, type, color, spacing, controls, icons and copy, in Light, Dark and the theme presets.
- `RecordView`, `LiveTranscript` and `PermissionNotice` assemble `src/lib/ui/` parts and tokens instead of styling native controls.

**Non-goals:**
- Behavior changes: recording source persistence, capture, meters' data, auto-collapse rule, speaker-count flow, model download, license gating.
- New backend commands or ts-rs types. No `open an app` command exists, so the "Open Zoom" action (rec 05) is not built (Decision 2).
- The sidebar "Recording · 12:48" row (W1, `SessionHistory.svelte`), the trial pill and main-window toolbar (W1), `StylePicker` internals (W5a), Welcome sheet (W4).

**Anti-goals:**
- Changing an accessible name or role a scenario relies on (R16).
- Removing the frosted record plate (theme spec R9) or putting words directly on a background picture.
- Hard-coded colors (`#180000`, `#0007`, `Highlight` as accent, `#8884`) surviving in the three files.
- Blocking or delaying Start, Stop or Pause for visuals; a recording never depends on a popover rendering.

## Gap checklist (rows W2 owns; each must be fixed or marked with the reason)
| Row | Screen / PNG | File:line (today) | Gap | Size |
|---|---|---|---|---|
| G1 | rec 01 In the room | `RecordView.svelte:454`, `:460-465`, `:496-503`, `:568-596` | Radio fieldset to segmented control with icons. Button is a 6.75rem red circle with text "Start recording" in dark ink; design: 120px white disc + ring + red inner dot, no text, caption "Click to record", mic name line. Plain `<h2>Record</h2>` to toolbar title + pill style menu (`StylePicker` at `:523`). | M |
| G2 | rec 02 On a call | `RecordView.svelte:467` | `<button>App: x</button>` to pop-up with app tile icon, chevron, green/grey status dot + "Zoom is open" / "Zoom isn't open". Needs app icons (`listAudioApps` mapped to names at `:431`). | M |
| G3 | rec 03 Call app menu | `RecordView.svelte:471-480` | Inline div of buttons to popover menu with sections (Open now / Not open / Other App…), tiles, checkmark, blue highlight, material/shadow. | M |
| G4 | rec 04 App-audio sheet | `RecordView.svelte:543-557`, style `:574-575` | Text-only centered dialog (copy: "On a call records your microphone and one selected app...", status line, "Try recording" / "Continue with selected app" / "Choose an app..." buttons). Design: System Settings mock with toggles, H3 "Let Scribular hear app audio", spinner "Waiting for you to turn it on...", Not Now + blue Open System Settings. | M |
| G5 | rec 05 App isn't open | `RecordView.svelte` (none) | The "You can start now..." line. "Open Zoom" link needs behavior: not built (Decision 2). | S |
| G6 | rec 06 + 23–25 Recording A | `RecordView.svelte:482-493`, `LiveTranscript.svelte` (49 lines) | `<p>Recording... m:ss</p>`, text Pause/Stop, two `<meter>`s to huge thin clock, 20-segment LED meters with icon/app tile, green dot "Hearing you and Zoom", 70px round Pause + 140px white Stop with red square + captions, "› Show Transcript" disclosure. Coach banner `:456-459` plain (closable callout). The sidebar row is W1's. | L |
| G7 | rec 07 Can't hear call | `RecordView.svelte:491` | `<p role=status>` to amber callout with icon, bold "Not hearing Zoom yet." | S |
| G8 | rec 10 Stop popover | `RecordView.svelte:558-566` | Modal div with 4 plain buttons to arrowed popover on Stop; title + "You can fix names afterwards."; blue default 2 people, grey 3, "4 or more" (code: "4+ (beta)"), link "Keep Recording" (code: "Keep recording"). | M |
| G9 | onboarding 02 Getting ready | `RecordView.svelte:496-519`, style `:578-593` | Ring is conic with `Highlight` (not the accent token), button is a Canvas disc with text "Start recording" in GrayText, copy "Downloading the speech model (42%)" to design "Getting ready... 42%" bold + grey sentence. Verifying/failed states undrawn: callout/alert per the parent design. | M |
| G10 | onboarding 04 App-audio sheet | `RecordView.svelte:543-557` | Same as G4. | M |
| G11 | shell 02–04 V1 recording | `RecordView.svelte`, `LiveTranscript.svelte` | V1 only: live transcript in a solid dark box with radius and pale-blue text (`#bfdff1`) via tokens; headings on `.theme-paper`, not on the picture. (Sidebar and page tokens: W0a/W1.) | S |
| G12 | shell 05–08 Background picture | `RecordView.svelte:569` (`.record-plate`) | Frosted plate kept; legibility of title and captions over pictures. | S |
| G13 | shell 01 Record screen | `RecordView.svelte` (`.record-plate`, `.record-action` at `:569-573`) | 88px ring, "Click to record" caption, segmented control, source pop-up pill, "Your note will be written in Brief DAP." | M (shared with G1) |
| G14 | shell 05/06 menus | `RecordView.svelte` (record button) | Record-button tooltip/caption "Click to record, or press ⌘R" (verify the shortcut in `menu.rs` only; do not edit it). | S |

## Requirements (numbered R1..)
### Idle and getting ready
- **R1** (G1, G12, G13) Replace `<h2>Record</h2>` with a `Toolbar` whose title is "Record" (idle) or "Recording" (recording) and whose trailing control is the existing `StylePicker` (props unchanged). The record panel stays inside `.record-plate`, restyled with tokens only.
- **R2** (G1, G13, G14) Idle record control: 120px white disc inside a ring with a red inner dot (`--theme-record`; V1 keeps red), no visible text. The `<button>` keeps accessible name "Start recording" (`aria-label`), `aria-describedby` and every `disabled` condition unchanged. Under it: caption "Click to record" (tooltip "Click to record, or press ⌘R"), the default microphone name line only if an existing API already exposes it (Decision 1), and "Your note will be written in <style name>." from the already-loaded `styles`.
- **R3** (G1) Source choice is a `SegmentedControl` "In the room | On a call" with icons, radio semantics, same `disabled` rule, group name "Recording source" and option names unchanged. Both options stay clickable exactly as today (`click "On a call" index 1` must still hit the control).
- **R4** (G9) Download state: `Ring` using the accent token shows progress around the disc; heading "Getting ready… NN%" (bold) and the grey sentence from onboarding screen 02. A visually hidden `role="status"` (`modelStatusId`, target of `aria-describedby`) keeps the exact current sentences ("Downloading the speech model (NN%)", "Verifying the speech model…", failure texts), so `expect-not "Downloading the speech model"` still waits. Verifying shows an indeterminate ring and "Verifying…". Failed or model-error shows a `Callout` (error) with the existing "Retry speech model download" button.

### On a call
- **R5** (G2) With On a call, a pop-up button replaces the plain `App:` button. Its accessible name keeps `App: <name>` (or `App: Choose an app…`), and it shows a tile icon, a chevron and a status dot (green) with "<App> is open" or (grey) "<App> isn't open". Open/not-open comes from the `listAudioApps()` result the screen already fetches. The browser note ("Audio from all browser tabs will be recorded.") becomes a small caption.
- **R6** (G3) The picker is a `Popover` + `Menu` anchored to the pop-up, still `role="dialog"` with `aria-label="Choose a call app"`, Escape closes it. Sections: Open now, Not open, Other App…; a checkmark on the selected app; each app is a `<button>` named exactly by the app name. Refresh and Close stay reachable (small link-style buttons at the foot) because `pick-call-app` clicks Refresh when an app is missing.
- **R7** (G4, G10) The "App audio access" `<dialog>` is rebuilt on `Sheet` (keeps `<dialog>`, `aria-label="App audio access"`, `oncancel` = Not Now, Escape = Not Now). Content follows the PNG and onboarding README step 4: H3 "Let Scribular hear app audio", a System Settings mock with a switch, `Spinner` + "Waiting for you to turn it on…" until `callPermissionStatus === 'granted'`, then a tick. Buttons keep their names and conditions: **Not Now**, **Open System Settings** (primary), **Try recording** / **Continue with selected app**, **Choose an app to try recording**, **Retry**.
- **R8** (G5) When the chosen app is not open, show the line "You can start now. Scribular records your microphone straight away and starts hearing <App> as soon as your call has sound." under the pop-up. No "Open <App>" action (Decision 2). Start stays enabled.

### Recording
- **R9** (G6) Recording layout: a large tabular-numerals clock, one `LevelMeter` (20 segments) per side — "You" with a mic icon, and the call app with its tile when On a call; a single "In the room" meter otherwise — and a status line: green dot "Hearing you and <App>" (In the room: "Hearing you"). `progress.message` ("Recording…" or "Paused" text) is still shown as the clock caption. The two meters keep `aria-label` "Microphone level" and "App audio level" and expose their value.
- **R10** (G6) Pause/Resume is a 70px round `IconButton`, Stop a 140px white button with a red square; captions "Pause" ("Resume" when paused) and "Stop" below. Accessible names stay "Pause", "Resume", "Stop"; `disabled` and `bind:this={stopButton}` focus behavior unchanged.
- **R11** (G6, G11) `LiveTranscript` keeps its state and auto-collapse rule. The toggle becomes a disclosure row with a chevron: "Show Transcript" / "Hide Transcript" (README wins over the current lowercase). The text sits in a `Card`-style surface (V1: solid dark box). The waiting line is kept.
- **R12** (G7) The silent-call status becomes an amber `Callout` (`role="status"`): **Not hearing <App> yet.** + "Your microphone is recording. If your client is talking and this bar stays empty, check that your call is connected in <App>." Shown when `level.system?.hearing === 'warning'`; the meter bar is grey; it clears on its own. Replaces "No app audio heard yet...".
- **R13** (G6) Other notices use `Callout` with unchanged text, roles and button names: coach-interrupted (info, with its **Dismiss** button), "App audio is unavailable..." (`status`, **Retry app audio**), `error` (`alert`), onboarding error (**Retry onboarding state**).
- **R14** (G8) The speaker-count prompt is a `Popover` anchored to Stop (arrow up to it): title "How many people spoke?", subline "You can fix names afterwards.", **2 people** (primary, default, Return), **3 people**, **4 or more**, link **Keep Recording**. Keeps `role="dialog"`, `aria-modal`, `aria-labelledby`, focus confinement, Escape = Keep Recording, `inert` on the rest, and the same handlers (`stopWithCount(2|3|null)`).
- **R15** `PermissionNotice.svelte` renders a `Callout` (warning or error) keeping `role="alert"`, both copy lines and both button names ("Open System Settings", "Reopen System Audio Settings"), using `Button`.

### Cross-cutting
- **R16** Accessible names and roles used by scenarios stay unchanged: "Start recording", "Stop", "Pause", "Resume", "On a call", "In the room", "Recording source", "App: <name>", "Choose an app…", "Choose a call app" (dialog), each app button, "Refresh", "Choose an app to try recording", "Try recording", "Continue with selected app", "Not Now", "Open System Settings", "Retry app audio", "Retry speech model download", "Microphone level", "App audio level", "Dismiss", "How many people spoke?", "2 people", "3 people"; plus the download sentences from R4 as hidden status text.
- **R17** The three files contain no color literals (hex, rgb, `Highlight`, `Canvas`, `GrayText` used as design colors); only tokens and parts. Works in Light, Dark, Default, V1, Sage and My Theme. No text sits directly on a background picture: every title, caption and meter label is on `.record-plate` / `.theme-paper`.
- **R18** Copy follows the READMEs ("4 or more", "Keep Recording", "Show Transcript", "Not hearing <App> yet."). Existing unit tests and scenarios are updated only for those wording changes and nothing else.
- **R19** No transcript, audio or speaker content is logged by any change here; no new events or commands; recording is never blocked by any new UI.

## Acceptance scenarios (numbered AS1..; Given/When/Then; tagged automated or manual with evidence method)
Screenshot evidence for every AS below: `screenshot "<name>"` placed next to the PNG named in the AS, in the task evidence. Use a debug bundle (see Verification notes).
- **AS1** (automated, `ui-script`) Given a profile past the Welcome sheet and a ready model, when the Record screen is idle (In the room), then `screenshot` matches `01-source-in-the-room.png`: toolbar title and style pill, white disc with red dot, caption, segmented control. `expect "Start recording"` and `labels` show the R16 names. Also capture Dark (Settings ▸ Appearance). Covers R1–R3, R16, R17.
- **AS2** (automated, `ui-script`) Given `play "...2-speakers-12s.wav" loop`, when `click "On a call" index 1`, `click "Choose an app to try recording"` (sheet visible: AS4) then `pick-call-app "afplay"`, then `expect "App: afplay"`, screenshot matches `02-source-on-a-call.png` (tile, chevron, green dot, "afplay is open"). Covers R5.
- **AS3** (automated, `ui-script`) When the pop-up is opened, the menu screenshot matches `03-call-app-menu.png` (sections, checkmark) and Escape closes it. Covers R6.
- **AS4** (automated, `ui-script`) Given a fresh profile, when On a call is first chosen, the sheet screenshot matches `04-app-audio-permission.png` and `onboarding/screens/04-app-audio.png`; `expect "Not Now"` and `expect "Open System Settings"`; Not Now returns to In the room. Covers R7.
- **AS5** (manual, `manual-only (why: the granted tick needs the person to flip the System Settings switch, which the harness cannot do)`) Turn Scribular on under Privacy & Security ▸ Screen & System Audio Recording while the sheet is open; record that the spinner changes to a tick and the button reads "Continue with selected app". Evidence: two screenshots with dates. Covers R7.
- **AS6** (automated, `ui-script`) Given On a call with "Zoom" chosen from the picker and Zoom not running, then `screenshot` matches `05-call-app-not-open.png` (line, grey dot), and "Start recording" is enabled. If the backend refuses a closed app, report it (not a W2 fix). Covers R5, R8.
- **AS7** (automated, `ui-script`) Given `play` of `tools/uitest/fixtures/keyboard-pr3-synthetic-speech.m4a` (57 s) through `afplay`, when `Start recording`, then screenshots at start, at about 70 s and after `click "Show Transcript"` match `06-recording-a-minimal.png` / `23-recording-starts.png`, `24-transcript-auto-collapsed.png`, `25-transcript-reopened.png`; `expect "Pause"`; click Pause then `expect "Resume"`. Covers R9–R11, R16.
- **AS8** (automated, `ui-script`) Given On a call with the 12 s fixture ended (afplay silent) or `stop-audio` just after Start, when 25–35 s pass, then `expect "Not hearing"` and the screenshot matches `07-cant-hear-the-call.png`. If the harness cannot produce a silent-but-running source, mark the ui-script evidence unverified and rely on AS11. Covers R12.
- **AS9** (automated, `ui-script`) Given Identify speakers on (Settings ▸ Recording), when `click "Stop"`, then the popover screenshot matches `10-stop-how-many-people.png`; `click "Keep Recording"` keeps recording; `click "Stop"` then `click "2 people"` opens the session. `expect-not "How many people spoke?"` after. Covers R14, R16.
- **AS10** (manual, `manual-only (why: the download ring only shows with an empty model cache, and uitest must never delete ~/Library/Caches/scribular-uitest/models)`) On a Mac or profile with no speech model, dismiss Welcome and screenshot the Record screen mid-download next to `onboarding/screens/02-getting-ready.png` (ring, "Getting ready… NN%", grey sentence). Record that it is unverified if no such machine is available; AS11 covers the states with simulated progress. Covers R4.
- **AS11** (automated, `log/db/state`) Component tests (vitest) render `RecordView`/`LiveTranscript`/`PermissionNotice` with simulated state and check role, name and one state each: hearing warning (R12, `status`), app-audio unavailable and denied (R13, R15, `alert`), verifying and failed model (R4, incl. hidden status text and Retry button), speaker popover keys (Return = 2 people, Escape = Keep Recording, focus trapped; update `record-view-speaker-count.svelte.test.ts`), disclosure label. Covers R4, R12–R15.
- **AS12** (manual, `manual-only (why: needs Microphone permission denied for Scribular, which the harness cannot set without resetting the VM's grants)`) With Microphone off for Scribular in System Settings, press Start; record a screenshot of the notice (callout, "Open System Settings" works). Covers R15.
- **AS13** (automated, `ui-script`) Dark and themes: repeat the AS1 and AS7 screenshots in Dark and in Scribular V1 (live transcript box, red button); with `fixtures/busy-picture.png` imported (as `theme-pr3-as11-picture-import`), capture idle and recording and confirm every word sits on the plate. Covers R1, R17.
- **AS14** (automated, `ui-script`) The existing scenarios touching this screen pass unchanged apart from R18 wording: `recording-pr3-as10..as16`, `keyboard-pr3-*`, `system-audio-smoke`, `theme-pr3-as9-as12-live-recording`, `theme-pr3-as12-fallback-and-gates`, `session-coach-pr3-as11-*` (includes the coach-interrupted **Dismiss**). Covers R13, R16, R18.
  - *Baseline rule (Patrick, 2026-12-01):* W2 is UI polish. Verify checks the spec's UI requirements, not the health of legacy scripts. A named legacy script that also fails on `origin/main` does not block AS14, even at a different step, when the W2 failure is audio capture, microphone/fixture playback, fixture phrase or speaker recognition variance, or a Dock/AX/status-item lookup. The same applies to companion scenarios: a fixture-phrase miss is recognition variance, not a W2 bug. Allow one rerun at most, then record it in the PR under **Pre-existing failures (tracked separately)** with log paths. A failure blocks only when it is at a step W2 changed (a label, control, layout, sheet, popover or theme W2 touched) or when main passes the same script reliably. Add no companion scenarios beyond those covering Record-screen paths W2 changed. Legacy scripts stay byte-for-byte unchanged.
- **AS15** (automated, `log/db/state`) `npm test`, `npm run check`, `cargo test` pass; `grep -nE '#[0-9a-fA-F]{3,8}\b|rgb\(|Highlight|GrayText' ` over the three owned files returns nothing outside comments. Covers R17, R19.

## Design notes (modules, commands/events, data model + migration, UI components)
- **Modules (the only files this task may edit):**
  - `src/lib/components/RecordView.svelte`
  - `src/lib/components/LiveTranscript.svelte`
  - `src/lib/components/PermissionNotice.svelte`
  - `src/lib/components/record-and-sample.test.ts`, `src/lib/components/record-view-speaker-count.svelte.test.ts` and new tests beside them, only for these files
  - `src/theme.css`: only to add a token a part needs that W0a missed (note it in the PR)
  - `tools/uitest/scenarios/*.uitest`: only for R18 wording changes
  - Everything else is read-only. W1 (in parallel) owns `SessionHistory.svelte`, the main-window toolbar in `App.svelte`, `TrialBadge`, `SampleBadge`, `LockedScreen`, `LicenseGate`, `UpdateAlert`, `QuitConfirm`. W3 (later) owns `SummaryPanel`, `SessionAudio`. `StylePicker.svelte` is W5a's; `src/lib/ui/*` is W0b's (extend only by composition; if a part needs a change, note it in the PR).
- **Commands & events:** none new; reuse `listAudioApps`, `setRecordingSource`, `recordingState`, `pauseRecording`, `resumeRecording`, `openPrivacySettings`, `onSessionSegments`.
- **Migration:** none.
- **UI parts used:** `Toolbar`, `SegmentedControl`, `Button`, `IconButton`, `Popover`, `Menu`, `Sheet`, `Callout`, `LevelMeter`, `Ring`, `Spinner`, `Switch`, `Card`, icons (`Mic`, `RecordDot`, `ChevronDown`).
- **Spec author's calls:**
  - App tile icons: no app-icon API exists, so tiles are drawn from the name (initial in a rounded square, tinted by token). Real icons would need a backend command.
  - Download text: design copy visible, current sentences kept as hidden status, so 50 `expect-not` lines keep working without scenario edits.
  - Meter amber: not drawn; the bar goes grey when silent and the callout carries the warning.
  - Onboarding 02 verifying/failed use a ring and `Callout`, per the parent design's "undrawn states" rule.
  - "Keep Recording" and "Show Transcript" follow the README; no scenario uses them.

## Dependencies and security check
**New dependencies: none.**

## Out of scope
- Sidebar recording row and "Recover" badge: W1.
- Trial pill and main-window toolbar: W1. Style menu and tip: W5a / W4.
- Session page, audio, Who's who: W3. Welcome sheet: W4.
- "Open Zoom" action (needs a backend command), real app icons, microphone-name API, Option B/C recorders.

## Depends on / interacts with (other specs by slug)
- **2026-11-28-ui-polish-design:** parent.
- **2026-11-28-ui-polish-w0a-foundation-spec**, **2026-11-28-ui-polish-w0b-shared-parts-spec** (both merged): tokens and parts.
- **recording-p4** (merged): behavior being restyled; its scenarios are the regression suite.
- **2026-11-16-theme-spec** (R9): plate stays; no words on a picture.
- **W1** runs in parallel: no shared files. Both touch the window toolbar visually; W2 stays inside `RecordView`. **W3** branches from `main` after W2 merges.

## Decisions (resolved 2026-11-30 under the approved parent design; Patrick may override)
1. The design shows a microphone name line ("MacBook Pro Microphone") under the caption. **Decision:** show it only if an existing API already exposes the default input's name; otherwise leave the line out and report it (no new backend command in a polish task).
2. Design screen 05 offers an "Open Zoom" link, but no command opens an app. **Decision:** build the sentence only, no link; the link goes to a later behavior task.

## Size (S/M/L, rough days) and suggested PR split if > ~1 PR
**M, about 2–3 days.** One cwf task, one PR. Commit in two reviewable groups: (1) idle, source, call pop-up and menu, app-audio sheet, getting ready (AS1–AS6, AS10, AS12); (2) recording layout, meters, transcript, callouts, Stop popover, `PermissionNotice` (AS7–AS9, AS11, AS13–AS15).

## Verification notes
- Build: `CARGO_TARGET_DIR=/Users/admin/cargo-target/scribular-tauri-ui-polish-w2 APPLE_SIGNING_IDENTITY="Scribular Local Dev" npm run tauri -- build --debug --bundles app --config tools/uitest/tauri-debug-overlay.json` (per repo `CLAUDE.md`; fresh target dirs need the native library setup in `tools/uitest/README.md#build-and-run`). Keep this per-task target dir; do not share another task's.
- Run: `SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest <scenario> --app <debug Scribular.app>` (path under `$CARGO_TARGET_DIR/debug/bundle/macos/Scribular.app`). Use `launch-with-env "SCRIBULAR_UITEST_LICENSE=lapsed"` for the read-only gate if needed.
- Drive On a call with `play "src-tauri/tests/fixtures/audio/2-speakers-12s.wav" loop`, then `pick-call-app "afplay"`; run `play` of the 57 s fixture without `loop` immediately before `Start recording` (see `tools/uitest/README.md`). Pass Welcome with `key escape`, `click "Continue"`, then wait for `expect-not "Downloading the speech model"`. Models come from the shared cache; never delete it. Assert fixture phrases, never summary wording.
- Evidence: each screenshot saved next to its design PNG; mention anything unverified (AS8 fallback, AS5, AS10, AS12) as such. Run `labels` before and after and diff the R16 names.
- `npm test`, `npm run check`, `cargo test`, `swift test --package-path tools/uitest`.

## Execution notes (optional)
- 2026-11-30:
  - Reviewer: Cubic. Harness: codex-bravo for build, verify and review-fix. Watcher config: copy `suites` and `preflight` from `20261128-feat-theme-p3`, plus its debug-bundle `operator_note`.
  - Lane B runs W2 → W3 → W4; W1 runs in parallel. Do not touch files outside Modules. No worktrees, no remote changes.
