# UI polish W2: the Record screen

Shipped in PR #84 ("Polish the record screen"). Spec: `plans/2026-11-30-ui-polish-w2-record-screen-spec.md`. Builds on the shared parts in `src/lib/ui/` (see `docs/ui-polish-w0b-shared-parts.md`).

## What it does

- Redraws the Record screen to the approved design, with no new commands, events, data or migrations.
- Idle: a `Toolbar` titled "Record" (or "Recording") with the existing `StylePicker`; a 120px white record disc with a red dot (accessible name still "Start recording"); the caption "Click to record"; an "In the room | On a call" segmented control.
- On a call: a call-app pop-up button (`App: <name>`) with a tile, chevron and a status dot ("<App> is open" or "isn't open"); a `Popover` + `Menu` picker (Open now, Not open, Other App…, checkmark on the selection); the "App audio access" sheet. When the chosen app is not open, a line explains that recording starts now and picks up the app once it has sound.
- Getting ready: a progress `Ring` and "Getting ready… NN%". The old sentences stay in a visually hidden `role="status"`, so scenarios that wait for "Downloading the speech model" to disappear still work.
- Recording: a large tabular-numeral clock, a 20-segment `LevelMeter` per side ("You" and the call app, or one "In the room" meter), a status line ("Hearing you and <App>"), round Pause/Resume and Stop buttons with captions.
- Live transcript: a disclosure row, "Show Transcript" / "Hide Transcript".
- Notices use `Callout`: an amber "Not hearing <App> yet." when the call app is silent, plus the coach-interrupted, app-audio-unavailable, error and onboarding-error notices. `PermissionNotice` is a `Callout` too.
- Stop with "Identify speakers" on opens a "How many people spoke?" popover anchored to Stop: 2 people (default), 3 people, 4 or more, Keep Recording.

## How it works

- Files: `src/lib/components/RecordView.svelte`, `LiveTranscript.svelte`, `PermissionNotice.svelte`; one small addition in `src/theme.css` (two tokens).
- Open/not-open comes from the `listAudioApps()` result the screen already fetched. App tile icons are drawn from the app name (initial in a rounded square, tinted by token); there is no app-icon API.
- The call-app menu and app-audio sheet follow the OS appearance, so they render dark when macOS is Dark and the app is set to Light.
- Only theme tokens are used (no color literals) so Light, Dark, Default, V1, Sage and My Theme work. Text always sits on the record plate, never directly on a background picture.
- Accessible names and roles that uitest scenarios rely on are unchanged ("Start recording", "Stop", "Pause", "Resume", "On a call", "In the room", "Recording source", "App: <name>", "Choose a call app", "Not Now", and so on). Wording changes: "4 or more", "Keep Recording", "Show Transcript", "Not hearing <App> yet.".
- The speaker popover keeps its dialog semantics: `aria-modal`, focus confinement, Escape = Keep Recording, Return = 2 people, and `inert` on the rest of the screen.
- No transcript, audio or speaker content is logged, and recording is never blocked by the new UI.

## Config and data

None. No settings, commands, events, database changes or migrations.

## How to test it

- Unit: `npm test` (includes `record-and-sample.test.ts`, `record-view-speaker-count.svelte.test.ts`, `live-transcript.svelte.test.ts`); `npm run check`; `cargo test`; `swift test --package-path tools/uitest`.
- Native (needs a signed debug build, see `CLAUDE.md` "E2E / uitest" and `tools/uitest/README.md`): `SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest <scenario> --app <debug Scribular.app>`. Scenarios added for W2 in `tools/uitest/scenarios/`: `record-w2-as13-themes`, `record-w2-as14-background-pause`, `record-w2-as14-coach-dismiss`, `record-w2-as14-speaker-names`, `record-w2-as14-system-audio-smoke`, `record-w2-as14-theme-fallback`. Their scenario-parsing tests are in `tools/uitest/Tests/UITestCoreTests/RecordPolishScenarioTests.swift`.
- Colour literal check: `grep -nE '#[0-9a-fA-F]{3,8}\b|rgb\(|Highlight|GrayText'` over the three components returns nothing outside comments.

## Known limits

- Manual-only, not verified by the agent: AS5 (the granted tick after switching Scribular on in Screen & System Audio Recording), AS10 (the download ring needs an empty model cache), AS12 (the microphone-denied notice).
- Failures that also occur on `main` e5f02cf and are tracked separately: `recording-pr3-as16` step 27 (session sidebar focus); `recording-pr3-as14` step 24 (Identify speakers is off, so "Confirm speakers" never appears; the `record-w2-as14-speaker-names` companion covers the flow).
- `record-w2-as13-themes` fails at step 37 (fixture phrase "neighborhood": playback starts before recording). Every earlier theme step passes.
- App tiles are letter tiles, not real app icons; real icons need a backend command.
- The meter bar goes grey when the call is silent; no amber meter is drawn, the callout carries the warning.
