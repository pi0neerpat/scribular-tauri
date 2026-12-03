# UI polish W1: main window shell — Tauri spec
Status: approved for cwf; Date: 2026-11-30

## Summary
- **What:** the main window looks like the approved design: a full-height Mac-style sidebar (search, New Recording, Note Styles, sessions by date with status badges), a content toolbar with the trial pill, and styled license, update, quit, delete and interrupted-recording screens.
- **Why:** this is the first screen a therapist sees and the one used for website screenshots; before W1 it was a bordered `<aside>` of plain text rows.
- **User-visible change:** the sidebar Settings button goes (⌘, and the menu still open Settings); the trial pill moves from the sidebar to the toolbar; the per-row "•••" menu becomes a right-click menu with the same actions; search reads "Search"; badges and icons replace plain status words.
- **Size / risk:** L, one PR. Most likely to go wrong: 31 uitest scenarios click "Settings" and several read sidebar row text, so names must stay stable or the scenarios must be updated in the same PR.
- **Needs from Patrick:** product decisions are recorded below. AS10 requires Patrick’s visual review.

## User workflow
```mermaid
flowchart LR
  A[Open Scribular] --> B[Sidebar: search, New Recording, Note Styles, sessions]:::changed
  B --> C[Pick a session]
  B --> D[Right-click a row: Delete, Cancel, Recover]:::changed
  B --> E[Delete All… alert]:::changed
  B --> F[Interrupted session: Recover or Delete]:::changed
  A --> G[Toolbar: trial pill opens Settings ▸ License]:::changed
  G --> H[Trial ended: banner and dimmed controls]:::changed
  I[Settings button in sidebar]:::removed
  classDef changed fill:#fff3c4,stroke:#b58900
  classDef removed fill:#f8d7da,stroke:#a33,stroke-dasharray: 4
```
**UX impact:**
- Settings opens via the ⌘, shortcut or the app menu. The trial pill opens the License pane directly.
- Per-row actions need a right-click (or Control-click).
- Everything else behaves as today.

---

## Intent (why users need it; who)
Task W1 (Lane A) of the approved UI polish (`plans/2026-11-28-ui-polish-design.md`, W1 row, Decisions, Acceptance). Users are therapists who live in this window: find a session, start a recording, see trial or license state. Product decisions are made in the parent doc; this spec assembles the W0b parts (`src/lib/ui/`) on the W0a tokens (`src/theme.css`). Gap sources: `plans/ui-polish/visual-gaps-shell-shortcuts-theme.md` and `plans/ui-polish/visual-gaps-recording-onboarding.md` (rows copied below). Copy: the design READMEs win over PNGs (`docs/design/app-shell/README.md` §1, §10, §11, §14; `recording-and-session/README.md` screens 06, 18, 19; `keyboard-shortcuts/README.md` §5, §6).

Design PNGs (under `/Users/admin/Projects/Scribular/docs/design/`):

| Screen | PNG |
|---|---|
| app-shell 01 main window | `app-shell/screens/01-main-window.png` |
| app-shell 08 / 09 menus (check only) | `app-shell/screens/08-file-menu.png`, `09-help-menu.png` |
| app-shell 10 Delete All | `app-shell/screens/10-delete-all-sessions.png` |
| app-shell 11 update ready | `app-shell/screens/11-update-ready.png` |
| app-shell 14 license ended | `app-shell/screens/14-license-ended.png` |
| rec 06 sidebar row | `recording-and-session/screens/06-recording-a-minimal.png` |
| rec 18 interrupted | `recording-and-session/screens/18-interrupted-recording.png` |
| rec 19 license ended | `recording-and-session/screens/19-license-ended.png` |
| shortcuts 05 / 06 menus (check only) | `keyboard-shortcuts/screens/05-file-menu.png`, `06-help-menu.png` |

## Tauri baseline before W1
- W0a (merged) removed the dev scaffolding and set the frame and tokens; W0b (merged, `f7f496d`) added `src/lib/ui/`: `Alert`, `Badge`, `Button`, `Callout`, `Card`, `FormRow`, `IconButton`, `KeyCap`, `LevelMeter`, `Menu`, `Popover`, `ProgressBar`, `RecorderField`, `Ring`, `SearchField`, `SectionHeader`, `SectionLabel`, `SegmentedControl`, `Sheet`, `SidebarRow`, `Spinner`, `Switch`, `Toolbar`, `index.ts`, and `icons/` (ChevronDown, Doc, Ellipsis, Gear, Keyboard, LicenseCard, Mic, Paintbrush, Plus, RecordDot, Search, Sparkles, Trash).
- `SessionHistory.svelte` (308 lines): `<aside aria-label="Sidebar">` `:207`, search `<input type="search" aria-label="Search sessions" placeholder="Search sessions">` `:209`, `nav "Main navigation"` (New Recording, Note Styles) `:212-215`, session `<button class="session">` rows with `<strong>/<time>/<span>`, "Recover", "Writing…", `✓` `:224-231`, `<details class="actions"><summary aria-label="Actions for …">•••` `:232-240`, `nav "More"` with Settings button and `TrialBadge` `:248-251`, `Delete All…` `:252`, inline `role="alertdialog" aria-label="Delete session"` `:259-262`, interrupted `<article aria-label="Recover recording">` `:270-274`, `clearResult` `<p role="status">` `:211`. An `oncontextmenu` handler already opens the `<details>` (`:224`).
- Delete All and the update-ready alert are native dialogs (`clearAllSessions`, `showUpdateReadyAlert`), so only their web-side results and errors are styleable: `UpdateAlert.svelte:56` (error `<p role="alert">`), `SessionHistory.svelte:211`.
- `TrialBadge.svelte` (plain `<button data-testid="license-badge">`), `SampleBadge.svelte` (inline hex colors, `#e8edf8`), `LockedScreen.svelte` (69 lines, `<main><h1>`, default buttons, `role="dialog"` start-fresh confirm `:45`), `LicenseGate.svelte` (`role="alert"` banner and dismissible `role="status"` text, buttons "Enter licence", "Buy licence", "Dismiss"), `QuitConfirm.svelte` (Canvas veil `#0008`, `role="alertdialog"`).
- `App.svelte` (453 lines): main content column; no toolbar. Error/notice/tip paragraphs `:386-401`.
- uitest scenarios that must keep working are listed under Design notes.

The checklist records the gaps identified before W1.

## Pre-W1 gap checklist
Sizes S <0.5d, M ~1d, L multi-day. Paths relative to the repo; line numbers from `plans/ui-polish/` at `1f6ad05`, re-check against `main`.

| ID | Screen | Component file:line | Pre-W1 visual gap | Size |
|---|---|---|---|---|
| G1 | app-shell 01 Main window shell | `App.svelte:388-436` | No content toolbar (22px bold title, trial pill); notice/error/tip paragraphs sit in `.theme-paper` bars that are more prominent than the design; traffic-light/drag-region hack unchanged. (Style popup pill is W2/W3, not W1. Scaffolding removal was W0a.) | M |
| G2 | app-shell 01 Sidebar | `SessionHistory.svelte:207-258`, style `288-308` | `70vh` bordered aside with 1rem padding, `<strong>/<time>/<span>` rows with `hr` separators, no icons, no selected pill (only aria-current underline), `gap:1rem` grid, not full-height; "Sample" plain text, "✓" plain; search placeholder "Search sessions" (design "Search"); `Delete All…` left-aligned default button (design: full-width red bottom bar); Settings button and TrialBadge in sidebar (not in design); "•••" `<details>` menu. | L |
| G3 | app-shell 08/09 menus | `src-tauri/src/shell/menu.rs` | Native, built. Check only: items, order, dimming match the README; nothing visual. | S |
| G4 | app-shell 10 Delete all / 11 Update ready | `SessionHistory.svelte` `confirmDeleteAll`, `UpdateAlert.svelte` | Native alerts (not restylable); `clearResult` `<p role=status>` unstyled; `role="alertdialog"` "Delete session" confirm (`:259`, no design) unstyled; `UpdateAlert` error `<p>` unstyled. | S |
| G5 | app-shell 14 License ended | `LockedScreen.svelte`, `TrialBadge.svelte` | `<main><h1>` + default buttons, inline unstyled dialog; TrialBadge plain button in sidebar. | M |
| G6 | app-shell Quit confirm | `QuitConfirm.svelte:42-45` | Canvas/CanvasText + `#0008` veil; not the Mac-alert look. | S |
| G7 | keyboard-shortcuts 05/06 menus | `src-tauri/src/shell/menu.rs` | Native; Undo/Redo are custom items still showing ⌘Z/⇧⌘Z via BINDINGS. Check only: labels, shortcuts, Stop Recording toggle, Help ▸ Keyboard Shortcuts match the README. | S |
| G8 | theme 02-04 V1 (sidebar part only) | `SessionHistory.svelte` | Sidebar `#1a1a1a` (today window tint at 94% + blur); blue-bordered selected row; "Recording · 12:04" subtitle row. Page, headings, stars belong to W2/W3/W7b. | M |
| G9 | theme 05-08 picture (sidebar part only) | `SessionHistory.svelte:291` | Sidebar uses CSS `backdrop-filter` (parent decision: keep, no real vibrancy); check legibility of group labels and rows over pictures; no words directly on a picture. | S |
| G10 | theme 09 My Theme (sidebar part only) | `SessionHistory.svelte` | Accent shows in the selected sidebar row (tint and accent must flow from tokens). | S |
| G11 | rec 06/23-25 sidebar row | `SessionHistory.svelte` | New Recording row shows a red dot and "Recording · 12:48" while recording. | S |
| G12 | rec 11 sidebar row | `SessionHistory.svelte:227-231` | Row shows "Writing note…" with a small ring (today text "Writing…"). | S |
| G13 | rec 12 sidebar ✓ | `SessionHistory.svelte:230` | Copied ✓ is a plain character; becomes a small check icon, same `aria-label="Copied"`. | S |
| G14 | rec 18 Interrupted | `SessionHistory.svelte:270-274`, bare `Recover` span `:227` | Centered empty-state, warning-triangle icon, big title, grey Delete + blue Recover Recording buttons; sidebar "Recover" capsule badge. | M |
| G15 | rec 19 License ended | `LicenseGate.svelte` | Not viewed; banner with Enter licence / Buy licence / Dismiss unstyled. (Dimmed style menu and note edit are W3.) | S |
| G16 | rec delete-confirm (no design) | `SessionHistory.svelte:259-262` | Unstyled alertdialog; reuse `Alert`. | S |
| G17 | Shared badges (Sample, Recover, Writing) | `SampleBadge.svelte`, `SessionHistory.svelte` | Hard-coded hex capsule; use `Badge`. | S |

Counts: 17 rows (1 L, 4 M, 12 S). G3 and G7 are check-only.

## Goals / Non-goals / Anti-goals
**Goals:**
- Every owned screen matches its PNG in layout, type, color, spacing, controls, icons and copy, in Light, Dark and the three presets (Default, Scribular V1, Sage) plus My Theme.
- Every row of the checklist above is fixed, or marked with the reason it was not.
- The sidebar and screens are assembled from `src/lib/ui/`; no restyled native controls and no hard-coded colors in touched files.

**Non-goals:**
- Anything in `RecordView`, `LiveTranscript`, `PermissionNotice`, `SummaryPanel` and the other files W2–W7 own, including RecordView's own toolbar and the style popup pill.
- Native menu or native alert changes (G3, G4, G7 are check only; no Rust changes).
- New behavior, new copy beyond the READMEs, real vibrancy.

**Anti-goals:**
- Changing accessible names or roles uitest relies on (listed under Design notes). Visuals change; the accessibility tree does not, except for the removed Settings button and the "•••" menu.
- Blocking eligible deletion due to license state (Delete All stays reachable when the license has lapsed and is dimmed while recording or with no sessions, README §10).
- Words directly on a background picture; a theme restyling Settings.
- Hard-coded colors (`#8884`, `#e8edf8`, `#0008`) surviving in touched components.

## Requirements (numbered R1..)
### Toolbar and sidebar
- **R1** `App.svelte` renders one main-window `Toolbar` (52px, drag region, controls clickable) above the content column. Its trailing edge shows `TrialBadge` as a capsule pill that opens Settings ▸ License (same `openLicense` handler as today). The toolbar shows a title for the Note Styles view; on the Record view and on session pages it shows no title (W2 and W3 draw those). W1 builds no style pill and no Copy Note.
- **R2** The sidebar is a full-height column using `SidebarRow`, `SectionHeader` and `SearchField`: search field (placeholder "Search"), New Recording row (icon), Note Styles row (icon), then sessions grouped under date section headers, then a bottom `Delete All…` button (full-width, destructive text). Selected row uses the selected-row tokens (accent-tinted background and border), not the underline.
- **R3** The sidebar `nav "More"` Settings button is removed. `TrialBadge` leaves the sidebar (R1). ⌘, and the app menu still open Settings (no change in Rust).
- **R4** Session rows show title, date and status with `Badge`/`Ring`/icon parts: "Sample" `Badge`, "Recover" `Badge`, a `Ring` with "Writing note…" while finalizing/awaitingModel/summarizing, a check icon for copied (`aria-label="Copied"`), and unchanged status text for failed rows. Row accessible-name text still contains the status word, "Sample" and "Recover" (see Design notes).
- **R5** While a recording is running the New Recording row shows a red dot and "Recording · m:ss" (elapsed time from state the app already holds; no new command).
- **R6** The per-row "•••" `<details>` is replaced by a right-click (and Control-click) context menu using `Menu` (`role="menu"`, `menuitem`, keyboard navigable, Escape closes) with the same items, same enabled rules and same labels ("Recover" where shown, "Cancel", "Stop", "Delete"/"Confirm Delete"). Delete follows native eligibility and stays available under a lapsed license. Recording and finalizing rows omit Delete. Finalizing and summarizing rows retain Stop, and awaiting-model rows retain Cancel.
- **R7** `clearResult` renders as a `Callout` with `role="status"`; the sidebar error renders as a `Callout` with `role="alert"` and keeps its Retry button. The inline "Delete session" confirm renders as an `Alert` with `role="alertdialog"`, `aria-label="Delete session"`, Cancel default, destructive Delete Session.
- **R8** Sidebar background, selected row and separators come from the W0a per-surface tokens, so Scribular V1 (`#1a1a1a`, blue-bordered selected row), Sage and My Theme accent render correctly; frosted `backdrop-filter` stays; rows and section labels stay legible over every bundled picture.

### Interrupted page and screens
- **R9** The interrupted page (`article aria-label="Recover recording"`) is a centered empty state: warning icon, title, the existing README §18 copy, grey Delete and primary Recover Recording buttons (same names, same enabled rules).
- **R10** `TrialBadge` is a capsule (`Badge`-styled button, `data-testid="license-badge"` kept, text from `badgeText` unchanged). `SampleBadge` uses `Badge` (no hex colors).
- **R11** `LockedScreen` is a centered card using `Card`, `Button`, `Callout`, and `Sheet`/`Alert` for the start-fresh confirm; copy, `role="dialog"`, `aria-labelledby="fresh-title"` and the typed-confirmation behavior are unchanged.
- **R12** `LicenseGate` banner uses `Callout` (warning for `reason`, info for the dismissible notice) with `Button` (primary "Enter licence", link/pill "Buy licence", "Dismiss"); roles `alert`/`status` and button labels unchanged.
- **R13** `QuitConfirm` is an `Alert` (scrim, icon, title, message, Cancel default, "Quit"/"Restart Now" primary) with `role="alertdialog"`, `aria-modal`, focus trap, Escape = Cancel, as today. `UpdateAlert`'s error line is a `Callout` `role="alert"` with Dismiss.
- **R14** Native surfaces (File, Help, Delete All, update-ready alerts) are checked against their PNGs and README copy and recorded in the PR; copy mismatches in code (`menu.rs`, dialog strings) are listed in the PR, not changed, unless a one-string fix needs no Rust logic change (then fix it and say so).

### Standing rules
- **R15** Themed content uses `--theme-*` tokens and `src/lib/ui/` parts. Alert and Sheet surfaces follow the system appearance through `--system-*` tokens. Touched files introduce no color literals. Dark, V1, Sage and My Theme render without contrast loss.
- **R16** No change to behavior, commands or data; no transcript, audio or speaker content in logs; a lapsed license never blocks an otherwise eligible deletion.

## Acceptance scenarios (numbered AS1..; Given/When/Then; tagged automated or manual with evidence method)
- **AS1** (automated, `ui-script`) Given a debug bundle with `SCRIBULAR_SKIP_LICENSE=1` and onboarding passed, when the script clicks "New Recording", "Note Styles", types into "Search sessions" (accessible name unchanged), then `expect-not-within "Settings" in "Sidebar"` passes (no Settings button) and a screenshot shows the full-height sidebar. Covers R2, R3.
- **AS2** (automated, `log/db/state`) Component tests (vitest) render `SessionHistory` with fixture sessions in each status (done, sample, interrupted+failed, finalizing, copied) and check: row accessible-name text still contains the status word, "Sample" and "Recover"; "Copied" label present; Recover and Writing badges present. Covers R4.
- **AS3** (automated, `log/db/state`) A vitest test dispatches `contextmenu` on a row and checks a `role="menu"` with the same `menuitem`s per status as the old "•••" menu, that Escape closes it, that a lapsed license leaves Delete enabled for every natively eligible status, and that recording and finalizing omit Delete, and that no `summary[aria-label^="Actions for"]` remains. Covers R6, R16.
- **AS4** (automated, `log/db/state`) Component tests: `clearResult` and error render as `Callout` with `role` status/alert and Retry works; the delete-session `alertdialog` has Cancel as default and Delete Session removes the session; `LicenseGate`, `LockedScreen` and `QuitConfirm` keep their roles, labels and handlers (existing `*.svelte.test.ts` pass with selector-only edits). Covers R7, R11-R13.
- **AS5** (automated, `ui-script`) `scenarios/recording-pr3-as16.uitest` passes unchanged (Search sessions, "failed Recover", "Recover recording", "Recover Recording") and a screenshot of the interrupted page and the Recover badge is saved. Covers R4, R9.
- **AS6** (automated, `log/db/state`) A vitest test greps the touched files (`SessionHistory`, `TrialBadge`, `SampleBadge`, `LockedScreen`, `LicenseGate`, `UpdateAlert`, `QuitConfirm`, the `App.svelte` toolbar block) for hex/rgb/`Canvas` color literals and fails if any remain; `npm run check` has no new warnings. Covers R15 and the hard-coded-colors anti-goal.
- **AS7** (automated, `ui-script`) Verify Settings opens with `key cmd+,` and clicking the trial pill (name from `badgeText`) opens Settings ▸ License (`expect "License"`). Check the migrated Settings and readiness steps under Decisions 1 and 3 where the scripts reach them, and document legacy failures under Decisions 4–5. Covers R1, R3.
- **AS8** (automated, `ui-script`) During a recording (`click "Start recording"` ... `expect-within "Recording ·" in "Sidebar"`), the New Recording row shows the red dot and "Recording · m:ss"; after `click "Stop"` the new row shows the "Writing note…" ring, then the done state. Covers R5, R4.
- **AS9** (automated, `ui-script`) Screenshots, saved with uitest `screenshot` next to the design PNG in the task evidence: app-shell 01 main window (with several sessions, one selected, one Sample, one Recover) in Default Light, Default Dark and Scribular V1 (plus Sage and one picture background); rec 06 sidebar row while recording; rec 18 interrupted page (Light, Dark, V1); app-shell 14 and rec 19 license-ended (trial ended; use the lapsed-state helper with the signed debug bundle). Covers R1, R2, R8-R12; G1, G2, G5, G8-G15.
- **AS10** (manual, `manual-only (why: native alerts and menus are not exposed to Accessibility; evidence is uitest screenshot-screen)`) Given the debug app: open File and Help menus (`screenshot-screen`), choose File ▸ Delete All Sessions… (`screenshot-screen`; Cancel is the default; with no sessions or while recording the item is dimmed), trigger an update-ready alert if one can be staged, and open the quit confirmation (⌘Q while recording) and screenshot it. Compare each to its PNG and README copy and record mismatches in the PR. Covers R13 (QuitConfirm web part is AS4/AS9), R14; G3, G4, G6, G7. If the update alert cannot be staged, report it unverified.
- **AS11** (automated, `log/db/state`) `npm test`, `npm run check`, `cargo test`, and `swift test --package-path tools/uitest` pass. Verify existing uitest scenarios on the W1-affected paths (see Design notes) under Decisions 4–5. Document baseline and environment failures in the PR. Covers the accessible-names anti-goal and R16.

## Design notes (modules, commands/events, data model + migration, UI components)
- **Where it runs / data flow:** all web UI; no commands, events or data changes.
- **Modules (the only files W1 may edit):**
  - `src/lib/components/SessionHistory.svelte` (all of it: sidebar, rows, context menu, recording row, interrupted page, delete confirm, Delete All button, `clearResult`)
  - `src/App.svelte`: only the main-window toolbar block and the notice/error/tip paragraph styling/markup around `:386-401`. The frame, tokens and window setup are W0a's and stay.
  - `src/lib/components/TrialBadge.svelte`, `SampleBadge.svelte`, `LockedScreen.svelte`, `LicenseGate.svelte`, `UpdateAlert.svelte`, `QuitConfirm.svelte`
  - their unit tests, uitest additions for new assertions, and existing scenario lines only where Decisions 1 and 3 apply (Settings navigation and main-window readiness)
  - `src/theme.css` and `src/lib/ui/**`: only to add a token or part prop that W1 needs and W0a/W0b missed; note each in the PR. Extend, do not restyle other consumers.
  - **Every other file is read-only**, including `Settings.svelte`, `RecordView.svelte`, `LiveTranscript.svelte`, `PermissionNotice.svelte`, `SummaryPanel.svelte`, and `src-tauri/**`. W2 runs in parallel and owns `RecordView.svelte`, `LiveTranscript.svelte`, `PermissionNotice.svelte` and RecordView's own toolbar; W1 builds only the main-window toolbar in `App.svelte` and must not edit or wrap RecordView's markup. If a part change would touch a W2 file, stop and note it in the PR.
- **Accessible names W1 must keep stable** (grep of `tools/uitest/scenarios/`):
  - Sidebar: `aria-label="Sidebar"` (`click-child 3 in "Sidebar"` in the session-coach scenarios, so the third button inside stays the third), `nav "Main navigation"`, buttons "New Recording" (8 clicks) and "Note Styles" (4), search `aria-label="Search sessions"` (`as7-background-shortcut`, `recording-pr3-as16`; the placeholder becomes "Search", the name does not change), `expect-not "Search sessions"` when the window is hidden.
  - Rows: text "done Sample" (4), "failed Recover" (1), "Writing…"; `aria-label="Copied"`; `data-session-id`.
  - Interrupted page: `aria-label="Recover recording"`, button "Recover Recording".
  - Alerts: `aria-label="Delete session"` alertdialog, "Cancel", "Delete Session", `data-testid="license-badge"`, QuitConfirm "Cancel"/"Quit"/"Restart Now", LicenseGate "Enter licence"/"Buy licence"/"Dismiss", LockedScreen "Start fresh…"/"Start fresh"/"Quit".
  - Scenarios to run at minimum: `recording-pr3-as16`, `as11-note-style-default`, `as7-background-shortcut`, `close-hides-dock-restore`, `as13-dirty-close-cancel`, `session-coach-pr3-input-smoke`, `keychain-after-rebuild`, `notification-summary-ready`, `theme-pr3-as9-surfaces`.
- **Migration:** none.
- **UI components:** new use of `Toolbar`, `SidebarRow`, `SectionHeader`, `SearchField`, `Badge`, `Ring`, `Menu`, `Alert`, `Callout`, `Button`, `Card`, `Sheet`, and icons (`Plus`, `Doc`/`Sparkles` for Note Styles, `RecordDot`, `Search`, `Trash`).
- **Spec author's calls:**
  - `Menu` is positioned at the pointer; Control-click and the context-menu key open it, so eligible actions stay reachable by keyboard (focus a row, press the Menu key or Shift+F10).
  - The Settings "click" in 31 scenarios is the sidebar button, contrary to the parent doc's statement. Updating them is a mechanical edit and is allowed because the design removes the control.
  - Native alerts (Delete All, update) cannot be restyled; the checklist rows are "check only" and anything wrong is reported, not fixed in Rust.
  - Toolbar title appears only for views that W2/W3 do not draw their own header for (Note Styles).

## Dependencies and security check
**New dependencies: none.**

## Verification notes (for the cwf watcher)
- Use a per-task target dir: `export CARGO_TARGET_DIR=/Users/admin/cargo-target/scribular-tauri-ui-polish-w1`.
- Build a debug bundle: `CARGO_TARGET_DIR=/Users/admin/cargo-target/scribular-tauri-ui-polish-w1 APPLE_SIGNING_IDENTITY="Scribular Local Dev" npm run tauri -- build --debug --bundles app --config tools/uitest/tauri-debug-overlay.json` (per repo `CLAUDE.md`; fresh target dirs need the native library setup in `tools/uitest/README.md#build-and-run`); the app is under `$CARGO_TARGET_DIR/debug/bundle/macos/Scribular.app`.
- Run uitest with the license skipped: `SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest <scenario>.uitest --app <path to the debug Scribular.app>`. Build separately; `launch` never builds. For AS9, run `tools/uitest/scenarios/w1-as9-trial-ended.uitest` the same way (`SCRIBULAR_SKIP_LICENSE=1`, signed debug app) on a Mac whose Scribular trial has expired and that has no active licence: the first `launch` seeds the sample note, then `quit`, `wait-for-app-exit` and `launch-with-license-checks` start a fresh launch with `SCRIBULAR_SKIP_LICENSE=0` that keeps the test profile, so the app shows Trial ended. `launch-with-env "SCRIBULAR_UITEST_LICENSE=lapsed"` is not a substitute: it forces the lapsed-licence (read-only) state, not Trial ended.
- Suites: `npm test`, `npm run check`, `cargo test`, `swift test --package-path tools/uitest`.
- Native menus and alerts are not exposed to Accessibility: use `screenshot-screen`. Screenshots land in `runs/<timestamp>/`; copy them next to the design PNGs in the evidence, named by screen and mode (light, dark, v1).
- Run `uitest ... labels` after `expect` to confirm names before and after the change; diff the lists.
- Preflight (`uitest doctor --no-prompt`) and tmux-anchor notes: `~/Projects/clauffice/workflows/coding/docs/preflight.md`.

## Out of scope
- RecordView, LiveTranscript, PermissionNotice, RecordView's toolbar and the style pill: W2.
- SummaryPanel, session page toolbar (Copy Note), dimmed style menu under a lapsed license, banner on the note: W3 (the license banner on a note and on the record screen use `LicenseGate`, which W1 restyles; their placement is W2/W3).
- Welcome sheet and first-note tip: W4. Note Styles screen: W5a. Settings panes: W0b, W7a, W7b.
- Rust, native menus and native alert copy beyond one-string fixes (R14).

## Depends on / interacts with (other specs by slug)
- **2026-11-28-ui-polish-design:** parent; Acceptance applies.
- **2026-11-28-ui-polish-w0a-foundation-spec** and **w0b-shared-parts-spec** (merged): tokens and parts consumed.
- **W2 (record screen, parallel):** no shared files. W2 owns RecordView's toolbar; W1's `App.svelte` toolbar must leave a clear area so the two do not stack two title bars on the Record view (R1: no title on Record). Merge order does not matter; rebase on `main` before the PR.
- **W3/W4/W6:** they edit `SummaryPanel.svelte` only; they rely on the session page being a child of `SessionHistory`'s content slot, which W1 keeps.

## Decisions (resolved 2026-11-30 and 2026-12-01 under the approved parent design; Patrick may override)
1. 31 uitest scenarios (`grep -rl 'click "Settings"' tools/uitest/scenarios`) open Settings through the sidebar Settings button, not through the menu; the parent doc said none do. Removing the button breaks them. **Decision:** remove the button as designed and replace each `click "Settings"` with `key cmd+,` in the same PR (mechanical; the Settings window then opens via the real shortcut).
2. Toolbar content on the Record view: the design shows the title, style pill and trial pill in one bar, but RecordView owns its own toolbar (W2). **Decision:** App.svelte's toolbar always shows the trial pill at its trailing edge and a title only for Note Styles; the Record view's title and style pill are W2's, drawn inside the same visual bar via the page, with no second bar. If W2's markup cannot sit under W1's toolbar without a double bar, report it and let the later merge fix it.
3. (Patrick, 2026-11-30.) Some scenarios use the removed sidebar Settings button as a main-window visibility check (`keychain-after-rebuild.uitest:2`, `as7-background-shortcut.uitest:7,36`, and `close-hides-dock-restore.uitest:2,4,6`). **Decision:** use `Search sessions` for these checks, preserving the expectation polarity and timeout. Decisions 1 and 3 cover the existing scenario edits.
4. (Patrick, 2026-11-30.) AS11 minimum-suite failures that also fail on `main` (`e5f02cf`) at the same step (Note styles category in `as11-note-style-default`/`as13-dirty-close-cancel`, App audio selector in `notification-summary-ready`, Choose an app label in `as7-background-shortcut`, onboarding Settings sentinels, Dock lookup in `close-hides-dock-restore`) are tracked separately. **Decision:** W1 does not fix them; the PR lists them under "Pre-existing scenario failures (tracked separately)" with the W1 and main logs. Any failure main does not reproduce is a W1 bug and must be fixed.
5. (Patrick, 2026-12-01.) Verify checks the spec's UI requirements, not the health of old scripts. **Decision:** Decision 4's main-baseline rule applies to every existing scenario. A native failure blocks W1 only if it fails at a step W1 changed (sidebar, toolbar, history rows, menus, license surfaces) or main passes the same script reliably. Audio-capture insufficiency, microphone or fixture playback, recognition variance and Dock/AX/status-item lookups are environment flakiness, not W1 bugs (AS5 passed 30/30 on `603f73e`). Rerun such a failure at most once, then list it in the PR under "Pre-existing failures (tracked separately)" with logs.
6. (Patrick, 2026-12-01.) `tools/uitest/scripts/check-additive.sh` fails on any removed scenario line, so the Decision 1 and 3 swaps turn the uitest guard check red. **Decision:** the guard and its self-test stay unchanged and read-only. The red guard check is expected and does not block verify or review; PR 85 is admin-merged with it red. The PR body says so and links the scope audit showing every removal is a Decision 1 or 3 swap. Any other CI failure still blocks.

## Size (S/M/L, rough days) and suggested PR split if > ~1 PR
**L, about 4-5 days.** One cwf task, one PR. Commit in two reviewable groups in this order: (1) toolbar, sidebar, rows, context menu, Settings button removal and scenario updates; (2) interrupted page, TrialBadge, SampleBadge, LockedScreen, LicenseGate, UpdateAlert, QuitConfirm, Delete All alert, native checks.

## Execution notes
- 2026-11-30: reviewer Cubic; build, verify and review-fix on codex-bravo (cwf defaults); per-task `CARGO_TARGET_DIR` as above. W2 runs in parallel in another clone; do not touch its files. AS10's update-ready alert can only be reported unverified if no update can be staged.
