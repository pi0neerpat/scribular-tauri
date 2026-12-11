# Theme PR3: live Appearance updates

Shipped in PR #74 (PR3 of the theme work). Spec: `plans/2026-11-16-theme-spec.md` (PR3 covers AS9-AS12). Persisted state is in [theme-appearance-state.md](theme-appearance-state.md); pictures and import are in [theme-background-pictures.md](theme-background-pictures.md).

## What it does

- **Live, no Apply.** Changing a preset, accent, mode, tint, picture, blur, or brightness in Settings > Appearance saves at once. Every open app window and Settings re-render from the saved value.
- **Picture controls.** Choose Picture opens the native Open panel; a picture dropped on Settings is imported the same way. Blur and brightness apply to the picture only, never to text or controls.
- **Failed save rolls back.** If a save fails, the previous selection stays and the pane shows "Could not save Appearance. Try again." (or the specific "background picture is missing" / "valid appearance settings" text).
- **Missing picture fallback.** A missing or damaged owned picture shows the solid background and an alert with an Open Appearance button on the main window, so the user can choose it again or reset My Theme.
- **Read-only users can change Appearance.** Appearance stays editable while recording is gated. Changing it during a recording does not interrupt Stop or the session.

## How it works

- **Tokens.** `App.svelte` wraps the window in `.theme-window` and sets `--theme-text`, `--theme-surface`, `--theme-accent`, `--theme-record` and `color-scheme` from `effectiveAppearance`. `src/theme.css` uses them: words sit on solid `--theme-surface` or `.theme-paper` material, accent drives `accent-color` and focus/selected marks, dialogs keep system colors, Settings stays standard apart from the accent.
- **Sync.** `saveAppearance` (`src/lib/appearance-store.ts`) queues saves and takes updaters; each save emits `appearance://changed`, so all windows follow without polling.
- **Picture drop.** `onFileDrop` in `src/lib/api.ts` converts Wry macOS drop points to CSS pixels and subtracts the Settings title bar height. Capability `src-tauri/capabilities/settings-picture-drop.json` grants `core:window:allow-outer-size` to the `settings` window only.
- **Fallback.** `ThemeBackground.svelte` sets `pictureUnavailable` only for owned pictures that fail to load; `App.svelte` shows `PICTURE_UNAVAILABLE` and `openSettings('Appearance')`.

## Config and data

- No new stored data or settings keys. The saved value is still `appearance_v1`.
- The system-audio source-list timeout defaults to 10 seconds. Debug builds use 45 seconds when `SCRIBULAR_UITEST_SLOW_AUDIO_LIST=1` is set for slow VMs (`src-tauri/src/audio/system.rs`).
- uitest fixtures: `tools/uitest/fixtures/busy-picture.png`, `corrupt-picture.jpg`.

## How to test

- Unit: `npm test` (`appearance-pane.svelte.test.ts`, `theme-background.svelte.test.ts`, `api.test.ts`), `npm run check`, `cargo test --lib` in `src-tauri`; `swift test --package-path tools/uitest` for the scenario parser.
- uitest scenarios in `tools/uitest/scenarios/`:
  - `theme-pr3-as9-surfaces.uitest`: surfaces across presets and modes.
  - `theme-pr3-as9-as12-live-recording.uitest`: appearance changes during a recording.
  - `theme-pr3-as10-live-updates.uitest`: live updates and persistence (the happy-path recording).
  - `theme-pr3-as10-save-failure.uitest`: held database writer forces a failed save, then a retry.
  - `theme-pr3-as11-picture-import.uitest`: picker, Finder drop, cancel, corrupt and unsupported files.
  - `theme-pr3-as12-missing-picture.uitest`, `theme-pr3-as12-read-only-fallback.uitest`, `theme-pr3-as12-fallback-and-gates.uitest`: fallback, recovery and gates.
- Debug build (from `CLAUDE.md`): `APPLE_SIGNING_IDENTITY="Scribular Local Dev" npm run tauri -- build --debug --bundles app --config tools/uitest/tauri-debug-overlay.json`, then from the repo root `SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest <scenario> --app <path to Scribular.app>`. Add `--record <NN-slug-happy-path>` for a capture. Setup and signing: `tools/uitest/README.md`.

## Known limits

- The accent poll for "System" accent runs once a second, so a Mac accent change takes up to a second to show.
- The picture-fallback alert appears in the main window only; Settings shows its own pane error.
