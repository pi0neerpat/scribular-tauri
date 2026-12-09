# Window Sizing, Trial Bar Cleanup & UI Polish Sweep — Tauri spec
Status: approved by Patrick 2026-12-08; Date: 2026-12-08

## Summary
- **What:** Align default window and sidebar dimensions to the approved designs, remove the duplicate Trial pill header bar outside the Record view, and resolve the remaining W3–W6 Session page and Note Style Coach visual/copy polish items.
- **Why:** The narrow `670px` default window triggers the mobile-like sidebar breakpoint (`38%` width) and, combined with the extra Trial bar, squeezes session headers, causes popovers to overlap the title, and leaves small visual rough edges across Session and Coach views.
- **User-visible change:**
  - **Changed:** Main window opens at `780×520` with a steady `230px` sidebar; Session actions bar stays single-row with an opaque backdrop and proper `"✓ Copied"` spacing; disabled `Copy Note` uses a muted grey outline; playback-speed chevron sits snugly beside `"1×"`; composer placeholder fits cleanly; diff highlights exclude leading spaces and empty boxes; Coach Step 2 choice buttons and progress/length copy match the design.
  - **Removed:** Extra Trial pill header bar above Session and Note Styles views (the Trial pill remains on the Record view only, without shifting the sidebar); raw `"Speaker 1"` / `"Speaker 2"` caption beneath pending `"Who's who?"` rows.
- **Size / risk:** M (about 1–2 days). Main risk is losing window dragging on non-recording views after removing `.main-toolbar`, or accidentally shifting sidebar alignment/traffic-light clearance when the sidebar is hidden.
- **Needs from Patrick:** Confirm the 3 small defaults below (minimum window dimensions, disabled primary button style scope, and `"Shorter"` vs `"Make it shorter"` chip wording).

## User workflow
```mermaid
flowchart LR
  A[Open Scribular at 780x520]:::changed --> B[Record view shows Trial pill]
  B --> C[Open a Session]:::changed
  C --> D[No extra Trial bar; single-row actions]:::changed
  D --> E[Copy Note / Name speakers / Play audio]:::changed
  C --> F[Open Note Style Coach]
  F --> G[Clean composer, diff, copy & buttons]:::changed
  classDef changed fill:#fff3c4,stroke:#b58900
```
**UX impact:**
- More breathing room on launch: main content pane widens from ~415px to 550px without resizing the window.
- Session and Note Styles views reclaim vertical space previously taken by the duplicate Trial header bar while keeping the sidebar completely unchanged.
- Eliminates visual overlap (first-note tip over title, scroll bleed under action buttons, clipped placeholder, empty green diff box).

---

## Intent (why users need it; who)
Clinicians reviewing session notes and customizing note styles in Scribular hit cramped layouts at default window size and visual polish defects identified in Patrick's 2026-12-08 review and the W3–W6 design audits (`plans/ui-polish/2026-12-08-remaining-feedback.md` §1.2, §1.3, §2.1–§2.11).

## Tauri state today (what exists, what is missing, with file refs)
- `src-tauri/tauri.conf.json:14-17`: Main window is `width: 670, height: 552, minWidth: 670, minHeight: 552`. Approved mockups (`docs/design/app-shell/mockup.html:21,26,47`) use `780×520` with `.side` at `214px` + `8px` inset (`.main` at `left: 230px`).
- `src/lib/components/SessionHistory.svelte:391,454`: `.shell` uses `grid-template-columns: 230px minmax(0, 1fr)`, but `@media (max-width: 700px)` widens the sidebar to `minmax(10rem, 38%)` (~255px at `670px` default width).
- `src/App.svelte:421-428,444`: Renders `.main-toolbar` with `<TrialBadge>` whenever `view !== 'record'`, duplicating `<TrialBadge>` which is already rendered in `RecordView`'s `toolbarTrailing` slot.
- `src/lib/components/SummaryPanel.svelte:394-443,654-705`:
  - `.actions` wraps onto two rows in narrow widths, has no opaque background over `.session-scroll`, and `.first-note-tip` (`width: 318px`, vs mockup `290px`) overlaps the session title.
  - Line 402 renders `<span aria-hidden="true">✓ </span>Copied` where the trailing space collapses in flex/inline layout.
  - Line 659 caps `.copy-offer` at `max-inline-size: min(18rem, 55vw)`, wrapping the title onto two lines.
- `src/lib/components/SpeakersCard.svelte:117-129`: Renders `<span class="speaker-name">{name}</span>` whenever `name !== 'You' && name !== 'Client'`, showing default `"Speaker 1"` / `"Speaker 2"` on pending rows.
- `src/lib/components/SessionAudio.svelte:157-159`: `.speed select` sizes to the widest `<option>` with `padding: 3px 16px 3px 5px`, creating a visible gap between `"1×"` and the chevron.
- `src/lib/ui/Button.svelte:14-16`: `.primary:disabled` inherits `opacity: .55` (faded blue) instead of a muted grey outline.
- `src/lib/ui/ChatComposer.svelte:37`: Input inherits body font size instead of `var(--font-size-caption)` (12px in mockup `.compose`), clipping the Note Style Coach screen 06 placeholder.
- `src/lib/ui/DiffView.svelte:28-46,118-121`: `wordDiff` tokenizes with `/\s*\S+|\s+$/g`, bundling leading whitespace into `<ins>`/`<del>` and emitting empty green `<ins>` boxes for whitespace-only/empty chunks.
- `src/lib/ui/ReplyBar.svelte:16` & `src/lib/components/NoteStyleCoach.svelte:420-424`: `Keep the Old One` / `Use This` render with `font-size: var(--font-size-caption)` and default compact padding, smaller than the design.
- `src-tauri/src/coach/interpret.rs:7,41,323`, `src-tauri/src/coach/extract.rs:128`, `src/lib/components/NoteStyleCoach.svelte:52,408-415`: Sentence-range copy formats `"1–1 sentences"` / `"1 sentences"` when min/max is 1; progress detail omits the `"N of 3 · "` attempt prefix; suggestion chip says `"Make it shorter"` instead of `"Shorter"`.

**Missing:** The layout, component styling, diff tokenization, and backend copy fixes above, plus updated unit/visual checks.

## Goals / Non-goals / Anti-goals
**Goals:**
- Match default window size (`780×520`) and default sidebar column (`230px`) to the approved design mockups.
- Show the Trial pill header bar only on the Record view while keeping sidebar geometry and window dragging intact across all views.
- Resolve all 11 logged W3–W6 polish items (§2.1–§2.11) cleanly with existing theme tokens (`--theme-*`) and zero new dependencies.

**Non-goals:**
- Removing `"Unsupported request"` / LLM chat changes in Session Coach or Note Style Coach (owned by `2026-12-08-coach-unrestricted-llm-chat-spec.md`).
- Selected microphone display or `"Open <App>"` button on Record screen (owned by `2026-12-08-record-screen-mic-and-open-app-spec.md`).
- Coach mascot art assets, Sonora AEC audio alignment, or deferred v1 menu additions.

**Anti-goals:**
- Do not hard-code color literals (`#hex`, `rgb(`, `rgba(`) in touched Svelte/CSS files; use global theme tokens so Light, Dark, and picture themes remain legible.
- Do not change sidebar height, top `38px` traffic-light row, or padding when removing `.main-toolbar`.
- Do not alter accessible names/roles of existing controls unless required by a copy fix (and update matching tests/scenarios if changed).

## Requirements

### Shell, Window Sizing & Trial Bar
- **R1** Update `src-tauri/tauri.conf.json` main window defaults to `width: 780`, `height: 520`, `minWidth: 670`, `minHeight: 520`.
- **R2** Keep the sidebar column at `230px` (`grid-template-columns: 230px minmax(0, 1fr)`) at default and normal desktop widths by removing the `@media (max-width: 700px)` rule in `SessionHistory.svelte` (since `minWidth: 670` already leaves ≥440px for content).
- **R3** Remove `.main-toolbar` (`<Toolbar>` + `<TrialBadge>`) from `src/App.svelte` for non-recording views (`view !== 'record'`). `<TrialBadge>` remains exclusively in `RecordView`'s `toolbarTrailing` slot. Removing `.main-toolbar` must not alter `aside` height, top inset (`38px`), or padding, and must preserve a top window drag region (`data-tauri-drag-region`) and traffic-light clearance (`--toolbar-leading-space` when sidebar is hidden) on Session and Note Styles views.

### Session Page Polish (`SummaryPanel`, `SpeakersCard`, `SessionAudio`, `Button`)
- **R4** Keep `SummaryPanel` `.actions` (`Copy Note` + style picker) on a single top row at default width (`780px`), with an opaque surface fill matching the session paper (`var(--theme-page)` / `var(--theme-surface)`) and clean bottom separation so `.session-scroll` content never shows through beneath the buttons. Size `.first-note-tip` to `290px` (matching mockup) so the session title stays visible to its left at `780px`.
- **R5** Add explicit spacing (`margin-inline-end: 4px` or flex gap) between the `✓` icon span and `Copied` text on `Copy Note` in `SummaryPanel.svelte` so `"✓ Copied"` never renders collapsed as `"✓Copied"`.
- **R6** Widen `.copy-offer` popover in `SummaryPanel.svelte` (`max-inline-size: min(20rem, 60vw)`, ~320px / 300px matching mockup) so `Update “Brief DAP” for future notes?` fits on one line.
- **R7** In `SpeakersCard.svelte`, suppress `<span class="speaker-name">` when `name === id` (default unedited `"Speaker 1"`, `"Speaker 2"` labels) on pending `"Who's who?"` rows while still showing custom user-entered names when `name !== id`.
- **R8** In `SessionAudio.svelte`, tighten the playback-speed control so the chevron sits immediately beside the active speed text (`"1×"`, `"1.25×"`, `"1.5×"`, `"2×"`) with no excess gap from the widest `<option>`, while preserving the native `<select>` keyboard/screen-reader accessibility and accessible label.
- **R9** In `src/lib/ui/Button.svelte`, style `.primary:disabled` with a muted grey outlined appearance (`background: var(--theme-card); color: var(--theme-secondary-text); border-color: var(--theme-separator); opacity: 1`) instead of faded blue (`opacity: .55`).

### Note Style Coach Polish (`ChatComposer`, `DiffView`, `ReplyBar`, `NoteStyleCoach`, Rust Copy)
- **R10** In `src/lib/ui/ChatComposer.svelte`, set `input` font size to `var(--font-size-caption)` (12px) so `"You can ask for changes once the note is ready"` fits without clipping on Note Style Coach screen 06.
- **R11** In `src/lib/ui/DiffView.svelte`, tokenize whitespace separately from words (or keep shared leading/trailing whitespace outside `<ins>`/`<del>`) and never render `<ins>`/`<del>` tags for empty or whitespace-only chunks.
- **R12** In `src/lib/ui/ReplyBar.svelte` (and `NoteStyleCoach.svelte` Step 2), size the `Keep the Old One` and `Use This` buttons up from caption text to body-sized pill buttons (`font-size: var(--font-size-body)`, comfortable horizontal padding) matching mockup `08-change` without wrapping the bar.
- **R13** Fix Note Style Coach copy mismatches:
  - Format sentence lengths grammatically in `src-tauri/src/coach/interpret.rs:41,323` and `src-tauri/src/coach/extract.rs:128` via a small shared helper (`1`→`"1 sentence"`, equal `n`→`"{n} sentences"`, range→`"{min}–{max} sentences"`), eliminating `"1–1 sentences"` and `"1 sentences"`.
  - Prefix the writing progress detail in `NoteStyleCoach.svelte:412` with `"{attempt} of 3 · "` when `attempt > 0` (`"1 of 3 · Writing your practice note…"`).
  - Align the first length suggestion chip copy in `interpret.rs:7` and `NoteStyleCoach.svelte:52` (`"Shorter"` matching mockup, or keep `"Make it shorter"` per Patrick's decision below).

## Acceptance scenarios
- **AS1** (automated, `ui-script+native`) Given Scribular launches cleanly with no saved window bounds override, when the main window opens on Record, Session, and Note Styles views, then the window frame is `780×520`, the sidebar renders at `230px`, `<TrialBadge>` appears on Record view only, the sidebar geometry is identical across views, and the window can still be dragged from the top strip on Session and Note Styles views. Covers R1–R3.
- **AS2** (automated, `ui-script`) Given a Session with a note, first-note tip, style picker, pending speakers (`Speaker 1`, `Speaker 2`), audio playback, and scrolled content, when inspecting Session views across Light, Dark, and a picture theme (`npm run visual:loop` + `uitest`), then `.actions` stays single-row with an opaque backdrop blocking scroll bleed, the session title is visible beside `.first-note-tip`, `"✓ Copied"` has visible spacing, `.copy-offer` title stays on one line, disabled `Copy Note` renders as a muted grey outline, pending speaker rows hide `"Speaker 1"`/`"Speaker 2"`, and the `"1×"` speed chevron sits snug beside `"1×"`. Covers R4–R9.
- **AS3** (automated, `ui-script`) Given Note Style Coach Step 2 in writing (`06-writing`) and proposal comparison (`08-change`) states, when rendered at `780×520`, then the composer placeholder `"You can ask for changes once the note is ready"` is unclipped, `DiffView` produces no empty `<ins>` elements and no highlighted leading whitespace, `Keep the Old One` / `Use This` buttons match design sizing, and writing progress shows `"{attempt} of 3 · "`. Covers R10–R13.
- **AS4** (automated, `log/db/state`) Unit and type/build checks pass:
  - Vitest tests cover `DiffView` whitespace/empty-chunk handling, `SpeakersCard` hiding default `name === id` while preserving custom names, `SummaryPanel` `"✓"` spacing, and `NoteStyleCoach` `"N of 3 · "` progress + chip copy.
  - Cargo unit tests cover `sentence_range` formatting for `(1, 1)`, `(2, 2)`, `(1, 2)`, `(2, 4)` in both `extract.rs` and `interpret.rs`.
  - `npm test`, `npm run check`, `npm run visual:loop`, `cargo test --locked --manifest-path src-tauri/Cargo.toml`, and affected `uitest` scenarios (`session-w3-*`, `w4-onboarding-sheets`, `w5b-note-style-coach`, `session-coach-w6`, `w1-as9-trial-ended`) pass with no hard-coded color literals introduced. Covers R1–R13.

## Design notes (modules, commands/events, data model + migration, UI components)
- **Where it runs / data flow:** Frontend CSS/Svelte layout + 2 small Rust string-formatting helpers in `src-tauri/src/coach/{extract,interpret}.rs`. No new IPC commands, events, or migrations.
- **Modules / files touched:**
  - `src-tauri/tauri.conf.json` (window default/min size)
  - `src/App.svelte`, `src/lib/components/SessionHistory.svelte`, `src/lib/components/NoteStyles.svelte` (remove `.main-toolbar` on non-record views, preserve drag region & hidden-sidebar clearance, remove `max-width: 700px` sidebar rule)
  - `src/lib/components/SummaryPanel.svelte`, `src/lib/components/SpeakersCard.svelte`, `src/lib/components/SessionAudio.svelte`, `src/lib/ui/Button.svelte`
  - `src/lib/ui/ChatComposer.svelte`, `src/lib/ui/DiffView.svelte`, `src/lib/ui/ReplyBar.svelte`, `src/lib/components/NoteStyleCoach.svelte`
  - `src-tauri/src/coach/extract.rs`, `src-tauri/src/coach/interpret.rs` (grammatical sentence-range helper + chip copy)
  - Affected Vitest/Cargo tests and `src/preview/` + `tools/uitest/scenarios/` where chip text or visual snapshots update.
- **Migration:** None.
- **Spec author's calls:**
  - For `SessionAudio.svelte` speed picker (R8), overlay the native `<select>` (`opacity: 0; position: absolute; inset: 0`) over a visible inline `<span class="speed-display">{speed}×<Chevron /></span>` so it auto-sizes to the active option cleanly across all WebKit versions while keeping native menu/a11y intact.
  - For `DiffView.svelte` (R11), split on `/(\s+)/` (keeping whitespace tokens separate) and strip/skip whitespace-only `<ins>`/`<del>` wrapping so punctuation/word edits stay crisp without empty boxes.
  - Removing `.main-toolbar` puts `.actions` in `SummaryPanel` (and header in `NoteStyles`) at the top of the right pane; giving the top strip `data-tauri-drag-region` (on empty spacer area, not interactive buttons) and `padding-inline-start: var(--toolbar-leading-space, 0px)` preserves both dragging and traffic-light clearance when the sidebar is collapsed.

## Dependencies and security check
**New dependencies: none.**

- [x] No new crates, npm packages, or install scripts introduced.
- [x] No new trust boundaries, IPC commands, or network calls.

## Out of scope
- Unrestricted LLM chat for Session Coach & Note Style Coach (`plans/2026-12-08-coach-unrestricted-llm-chat-spec.md`).
- Selected microphone display & `"Open <App>"` link (`plans/2026-12-08-record-screen-mic-and-open-app-spec.md`).
- Updating `/Users/admin/Projects/Scribular/docs/design/README.md:26` (lives outside `scribular-tauri` repo).

## Depends on / interacts with
- **`2026-12-08-coach-unrestricted-llm-chat-spec` (PR 2):** Shares `src-tauri/src/coach/interpret.rs` and `src/lib/components/NoteStyleCoach.svelte`. Land PR 1 first, then start PR 2 on `origin/main` so there are zero merge conflicts.
- **`2026-12-08-record-screen-mic-and-open-app-spec` (PR 3):** Zero overlapping files (`RecordView.svelte`, `audio/mic.rs`, `commands.rs`). Safe to run concurrently with PR 1.

## Decisions for Patrick (with recommended default)
1. **Minimum window dimensions (`tauri.conf.json`):** Changing default from `670×552` to `780×520` requires lowering `minHeight` from `552` to `520` (otherwise Tauri clamps height back to `552`). Keep `minWidth: 670`? **Default:** `width: 780, height: 520, minWidth: 670, minHeight: 520`.
2. **Disabled primary button style (`Button.svelte`):** Apply the muted grey outlined `.primary:disabled` style globally across all primary buttons (not just `Copy Note`)? **Default:** Yes — consistent macOS appearance across the whole app.
3. **First Coach length chip wording (`interpret.rs:7`, `NoteStyleCoach.svelte:52`):** Change `"Make it shorter"` to `"Shorter"` to match `note-style-coach/mockup.html:603`, or keep `"Make it shorter"`? **Default:** Change to `"Shorter"` (matches mockup and stays concise in the chip row; update the 2 matching test assertions).

## Size and PR split
**M, about 1–2 days. One PR.**
1. Single PR covering all R1–R13 (window/sidebar sizing, Trial bar removal, Session page polish, Note Style Coach polish & copy fixes).

## Execution notes
- **2026-12-08:** Approved by Patrick (all defaults accepted: `780×520` / `minWidth: 670, minHeight: 520`, global grey outlined `.primary:disabled`, `"Shorter"` length chip). Reviewer: `cubic`. Harness: `claude` across all phases. Runs in parallel with PR 3 (`record-screen-mic-and-open-app`); PR 2 (`coach-unrestricted-llm-chat`) starts after PR 1 merges.
