# UI polish: make the app look like the approved designs
Status: approved by Patrick 2026-11-28; Date: 2026-11-28

## Summary
- **What:** restyle every screen so Scribular looks like the approved designs in `Scribular/docs/design/` (7 topics). Today the features work, but most screens are browser-default HTML.
- **Why:** this is the release bar. The app has to be good enough to ship to therapists, to use as website screenshots and to demo live ("fully done", Patrick, 2026-11-28).
- **User-visible change:** every screen changes how it looks. Behavior stays the same, apart from two small session-coach state fixes (W6).
- **Size / risk:** large, 11 cwf tasks. Main risk: parallel tasks editing the same component. The file-ownership lanes below exist to prevent that.
- **Needs from Patrick:** approve this doc, including the calls marked "my call".

## Intent
All functional specs (2026-11-16 topic specs, recording p4, theme p1–p3, session coach p3) are merged on `main` @ `1f6ad05`. The Nov 16 gap review (`Scribular/docs/design/_gaps/`) covered behavior only. A visual gap review on 2026-11-28 (three readers, per screen, refreshed against `1f6ad05`) found about 70 visual gaps. The per-screen tables, with file:line references and S/M/L sizes, are in:

- `plans/ui-polish/visual-gaps-shell-shortcuts-theme.md` (app shell, keyboard shortcuts, theme)
- `plans/ui-polish/visual-gaps-recording-onboarding.md` (recording and session, onboarding)
- `plans/ui-polish/visual-gaps-coaches.md` (Note Style Coach, session coach)

These tables are each task's checklist. Each task spec copies in the rows it owns.

## Goals
- Every approved design screen, in its approved option, matches its design PNG in layout, type, color, spacing, controls, icons and copy.
- One shared token layer and one set of shared parts (`src/lib/ui/`). Screens assemble these parts; they don't restyle native controls one by one.
- Works in Light, Dark, and all three theme presets (Default, Scribular V1, Sage) plus My Theme.
- Each task ships screenshot evidence: the uitest screenshot next to the design PNG for every screen it owns.

## Non-goals
- New features or behavior changes, except the two W6 state fixes.
- Designs marked "not chosen": recording-and-session alternatives B and C (screens 08, 09, 14, 15); session-coach options 1 and 2 (screens 01–09); app-shell 12–13; theme options A and C (screens 10–11). Onboarding 03 is the macOS prompt; nothing to build.
- Pixel-perfect matching of the HTML mockups. The PNGs are the reference, and native Mac conventions win where a mockup approximates one.
- Real NSVisualEffect vibrancy (see decisions).

## Anti-goals (a failure even if it looks right)
- Changing accessible names or roles that uitest scenarios rely on (for example "Start recording"). Visuals change; the accessibility tree stays stable unless the design demands a new control.
- Words sitting directly on a background picture (theme spec R9).
- A theme able to restyle the Settings window beyond the accent (theme spec R9).
- Per-component hard-coded colors (`#8884` and similar) surviving in touched components.
- Blocking deletion in any state (design principle).

## Constraints
- Build on `src/theme.css` and `resolveAppearance()` (`src/lib/appearance.ts`); don't replace them. Extend `resolveAppearance()` to output the per-surface tokens.
- `theme.css` adds an inset underline to every `button[aria-pressed|aria-selected=true]`. Segmented controls and tabs must override it.
- Svelte 5 and the existing test stack (`npm test`, `npm run check`, `cargo test`, uitest). Watcher config for every task: copy the `suites` and `preflight` from `20261128-feat-theme-p3`, plus its debug-bundle `operator_note`.
- No new npm or Rust dependencies, unless a task spec names one and the reason.

## Approaches considered
1. **Foundation first, then one task per topic (chosen by Patrick, 2026-11-28).** W0 builds the tokens and shared parts; W1–W7 assemble them per topic. Drift is lowest, and each Cubic review sees a focused diff. Cost: nothing looks different until W0 lands and screen tasks start.
2. **One task per topic, no foundation.** It starts fast, but each topic invents its own buttons and colors, so a cleanup pass follows. Rejected.
3. **Slices by user journey.** These map well to demo scripts, but the slices cross topics and collide on shared files when run in parallel. Rejected.

## Decisions
Patrick's:
- **Theme option B is approved** (2026-11-28). Update `docs/design/theme/README.md` and the index: status approved.
- Bar: fully done, for release, website screenshots and a live demo (2026-11-28).
- Split: foundation first (2026-11-28).
- **Coach description bubble (session-coach 16, 18): fixed wording, no AI** (2026-11-28). It's a short line written into the app, for example "Here's the change. Use it, or keep the old one?" W6 changes no Rust and no coach prompts.

My calls, the theme open questions (Patrick to correct):
- V1 is the Electron app: black starfield, `#057dcd` / `#43b0f1`. Dark only. It keeps the system font and the red record button.
- Default has no picture for everyone; this follows Decision 4, no migration. Keep Sage. No View ▸ Theme submenu.

My calls, polish:
- **Dark mode is required.** The designs show light only, but theme presets have Automatic/Light/Dark. Dark tokens follow macOS dark system colors (window, sidebar, separators, secondary label).
- **Vibrancy: CSS `backdrop-filter`**, as theme p3 already does. No `macOSPrivateApi` or transparent window.
- **Settings window: tabs drawn in HTML** as a toolbar row of icon tabs in an overlay title bar, fixed size, no maximize. Tauri can't produce a native NSToolbar.
- **Copy source:** a design README's Decision or Copy section wins; where it is silent, the PNG wins. Code and tests update to match. Known cases: Step 1 heading and button, the Save copy, "Start or Stop", "4 or more", the "New Style from Example Note…" ellipsis.
- **UI with no design:**
  - Sidebar Settings button: remove (⌘, and the menu already open Settings).
  - Trial pill: moves to the content toolbar, as drawn.
  - Per-row "•••" menu: becomes a right-click context menu with the same actions, so Delete stays reachable.
- **Undrawn states** (encryption notice, model error, tip-load failure, picture-unavailable, delete-session confirm, onboarding 02 failed/verifying, style preview card) use the nearest shared part: callout, alert or card.
- **Shortcut conflict (keyboard-shortcuts 04):** style the callout as drawn, but show only the rejection macOS actually reports. The spec (`keyboard-shortcuts-spec.md` AS7) forbids claiming detection, so there's no "Zoom uses…" app name unless the OS provides one.
- **Style name in the offer** ("Also use this for my Brief DAP style") and the Note Style Coach **"Your style" summary card** are formatted in the app from data it already has. No backend change.
- **Frosted record plate stays.** Theme spec R9 requires it.
- **Icons:** one inline SVG set in `src/lib/ui/icons/`, drawn to SF Symbols proportions. The app tile comes from `src-tauri/icons`.

## Workflows (cwf tasks)
Sizes are agent-task sizes from the gap tables. "Owns" lists the files the task may restyle; any other file is read-only for it.

| # | Task | Owns | Screens | Depends on |
|---|---|---|---|---|
| W0a | Foundation tokens and chrome | `theme.css`, `appearance.ts` (resolve), `App.svelte` frame, `tauri.conf.json` windows | none directly; removes dev scaffolding (`<h1>` version, Heartbeat, Loading…, 30px header) | none |
| W0b | Shared parts | `src/lib/ui/*` (new); `Settings.svelte` frame, tabs and General pane; `LicenseSettings.svelte` | app-shell 07 | W0a |
| W1 | Main window shell | `SessionHistory.svelte` (all of it, including the recording row and the interrupted page), the main-window toolbar in `App.svelte`, `TrialBadge`, `SampleBadge`, `LockedScreen`, `LicenseGate`, `UpdateAlert`, `QuitConfirm`, Delete All alert | app-shell 01, 08, 09, 10, 11, 14; rec 18, 19; the sidebar row in rec 06; keyboard-shortcuts 05, 06 (menus: check only) | W0b |
| W2 | Record screen | `RecordView.svelte` (including its own toolbar), `LiveTranscript.svelte`, `PermissionNotice.svelte` | rec 01–07, 10, 23–25; onboarding 02, 04 | W0b |
| W3 | Session page | `SummaryPanel.svelte` (except the coach area), `SessionAudio.svelte`, `SpeakersCard.svelte`, `SummaryUnavailable.svelte`, `SampleBanner.svelte`. Also lays out the session page as a flex column with an empty pinned-bottom slot for W6's coach bar | rec 11, 12, 13, 16, 17, 21, 22 | W2 |
| W4 | Onboarding sheets | `WelcomeSheet.svelte`, the first-note tip in `SummaryPanel` | onboarding 01, 05 (the same tip as app-shell 05) | W3 |
| W5a | Note Styles and coach intake | `NoteStyles.svelte`, `NoteStyleEditor.svelte`, `StyleVisibility.svelte`, `StylePicker.svelte`, `CoachEntry.svelte`, `NoteStyleCoach.svelte` steps 1 and 3, plus its alerts | NSC 01, 02, 11, 13–20; app-shell 02, 03, 04; onboarding 06 | W0b |
| W5b | Coach chat and practice note | `NoteStyleCoach.svelte` step 2; new `src/lib/ui/` chat bubble, composer and diff view | NSC 03–10, 12 | W5a |
| W6 | Session coach | `SessionCoach.svelte`, the coach and offer areas of `SummaryPanel` | session-coach 15–22 (Option 3) and 10–14 where its README applies them to Option 3 | W3, W5b |
| W7a | Settings: Recording and Shortcuts | the Recording pane block in `Settings.svelte`, `ShortcutsSettings.svelte` | rec 20; keyboard-shortcuts 01–04, 07 | W0b |
| W7b | Settings: Appearance | `AppearancePane.svelte`, `ThemeBackground.svelte`, preset preview art | theme 01–09 | W0b |

Lanes, after W0a → W0b:
- **Lane A:** W1
- **Lane B:** W2 → W3 → W4
- **Lane C:** W5a → W5b
- **Lane D:** W7a, W7b
- W6 runs last, after W4 and W5b (all of Lanes B and C), because W3, W4 and W6 all edit `SummaryPanel.svelte`.
- `Settings.svelte`: W0b goes first; W7a then edits only the Recording block. `App.svelte`: W0a removes the scaffolding and sets the frame; W1 then builds the toolbar.
- Settings has exactly five panes: General, Appearance, Recording, Keyboard Shortcuts, License.
- A screen without a design (NSC 15–17 were not inspected by the review) gets its PNG opened by the owning task. Only a true "no design" state falls back to a callout, alert or card.
- uitest scenarios may be edited only where the design removes a control. No current scenario uses the sidebar Settings button or the "•••" menu. The right-click menu is HTML with `role="menu"`, so the driver can reach it.

At most 3–4 tasks run at once.

W0a scope:
- Per-surface tokens for every preset and mode: sidebar background, page background and border, secondary text, heading, selected row background and border, separator, card background, text on accent. This covers V1's and Sage's per-surface colors.
- A type scale with a 13px base, radii, shadows.
- Traffic lights retuned for a full-height sidebar.

W0b parts:
- Buttons: pill, primary, destructive, link, round icon.
- Switch; segmented control (keeps radio/tab semantics).
- Grouped card, form row and section label; capsule badge; callout/banner.
- Sheet and alert with scrim; arrowed popover and menu.
- Sidebar row, section header, search field; toolbar.
- Key-cap and recorder field.
- Level meter, progress bar, spinner, ring.
- Icon set.

Each part gets one component test, and W0b proves them on the Settings window.

W6 state fixes:
1. The undo strip tells a Coach change ("Changed with the Coach · Undo") from a rewrite.
2. The person's Use This / Keep the Old One choice and the coach's replies are added to the chat `messages`, instead of status paragraphs.

## Acceptance (every task)
- For every owned screen, a uitest screenshot in the task evidence next to the design PNG. W0a and W1 also capture Dark and V1.
- Every row of the task's gap table is fixed, or marked with the reason it wasn't.
- No uitest scenario changes accessible names, unless the design adds or removes that control.
- Existing suites pass.

## Left to the builder
- Exact token values, where a PNG doesn't settle them.
- Component APIs inside `src/lib/ui/`.
- Whether a task splits further if its diff grows past a reviewable size.
