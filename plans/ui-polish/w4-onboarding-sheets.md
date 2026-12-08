# W4 — Onboarding sheets (Lane B)

Status: approved by Patrick 2026-12-08; Date: 2026-12-08

Task scope from the approved [UI polish design](../2026-11-28-ui-polish-design.md), W4. Depends on W3 (merged). Runs in parallel with W6; keep `SummaryPanel.svelte` changes strictly within the first-note tip area and do not edit W6's `SessionCoach` or style-offer areas.

Design references (README wins over PNG; PNG wins where README is silent): `/Users/admin/Projects/Scribular/docs/design/onboarding/README.md` (steps 1 and 5), `/Users/admin/Projects/Scribular/docs/design/onboarding/mockup.html` (`#01`, `#05`), and screens `01-welcome.png`, `05-first-note.png` in `/Users/admin/Projects/Scribular/docs/design/onboarding/screens/` (step 5 is also `app-shell/screens/05-first-note-tip.png`). Gap checklist: [recording/onboarding gap table](visual-gaps-recording-onboarding.md).

## Requirements

- R1: Match approved `onboarding` screen `01-welcome.png` in `WelcomeSheet.svelte`: native Mac sheet over the main window (`Sheet` primitive, scrim, rounded sheet card, app icon tile from `src-tauri/icons`), title, three feature rows with SF-proportioned icons and concise copy, single usage-data checkbox (off by default), and full-width primary `Continue` button. Keep exact behavior (silent trial start, speech model download starts behind sheet, sheet seen once).
- R2: Match approved `onboarding` screen `05-first-note.png` for the first-note tip in `SummaryPanel.svelte`: compact TipKit-style popover/card anchored to the note-style menu with `"Want notes that look like yours?"`, helper copy (`"Paste a note you like and Scribular learns its layout. You can also switch to another style here."`), `"New Style from Example Note…"` link (dimmed during recording / when coach unavailable), and close/dismiss control. Once dismissed, it never returns. Do not restyle W6's coach or style-offer areas in `SummaryPanel.svelte`.
- R3: Use existing `src/lib/ui/` parts and global theme tokens (`src/theme.css`, `src/lib/appearance.ts`) across Light, Dark, and picture themes (no hard-coded color literals in touched files; keep WelcomeSheet on the system sheet palette). Preserve behavior and accessible names/roles except where the approved design changes a control or copy. No new dependencies or backend changes.
- R4: Add W4's owned screens (`onboard-01`, `onboard-05`) to `tools/visual-loop/screens.json` and `src/preview/` so `npm run visual:loop` renders both states for fast inner-loop checks and `cwf visual-review build` generates `Review - W4 Onboarding Sheets.md`.

## Acceptance

- AS1 (automated, ui-script): Exercise the Welcome sheet on first launch (check three feature rows, usage-data checkbox, Continue) and the first-note tip after a first summary (including dismiss and Coach link state); capture owned screens (`onboard-01`, `onboard-05`) next to their approved design PNGs/mockups. Covers R1–R4.
- AS2 (automated, ui-script): Verify Light, Dark, and a picture theme legibility on the first-note tip and system-palette rendering on the Welcome sheet. Covers R1–R3.
- AS3 (automated, log/db/state): Run `npm test`, `npm run check`, `npm run visual:loop`, `cargo test --locked --manifest-path src-tauri/Cargo.toml`, `swift test --package-path tools/uitest`, and the relevant `uitest` suite per repo instructions; account for every owned visual gap row. Covers R1–R4.

One task, one PR. Keep W6 separate.
