# W6 — Session coach (Option 3)

Status: approved by Patrick 2026-12-08; Date: 2026-12-08

Task scope from the approved [UI polish design](../2026-11-28-ui-polish-design.md), W6. Depends on W3 and W5b (both merged). Runs in parallel with W4; keep `SummaryPanel.svelte` changes strictly within the Coach, Undo-strip, copy-popover, and style-offer areas and do not edit W4's first-note tip area.

Design references (README wins over PNG; PNG wins where README is silent): `/Users/admin/Projects/Scribular/docs/design/session-coach/README.md` (chosen Option 3), `/Users/admin/Projects/Scribular/docs/design/session-coach/mockup.html` (`#10`–`#22`), and screens `15-always-idle.png` through `22-always-stopped.png` plus `10-copy-prompt.png` through `14-couldnt-change.png` (where README applies them to Option 3) in `/Users/admin/Projects/Scribular/docs/design/session-coach/screens/`. Gap checklist: [coach gap table](visual-gaps-coaches.md).

## Requirements

- R1: Match approved `session-coach` Option 3 screens `15–22` and shared states `10–14` across `SessionCoach.svelte` and the coach/style-offer/undo/copy-popover areas of `SummaryPanel.svelte`, reusing W5b's shared `src/lib/ui/` chat, composer, reply-chip, and diff primitives:
  - Always-on pinned-bottom composer (`"Ask the Coach for a change…"`) with round send/Stop icon button (15, 17, 22); no Coach button and no Cancel button.
  - Inline conversation below the note with left Coach bubbles (sparkle label, fixed wording `"Here's the change. Use it, or keep the old one?"` — no AI prompt/Rust changes per parent decision) and right blue user bubbles (16–20).
  - Inline `Changes · Before · After` comparison card with `Use This` / `Keep the Old One` actions above the available input so follow-ups combine into one proposal while disabling the superseded `Use This` during preparation (16–18).
  - Unavailable states (21, 11–13): dimmed input showing the exact reason placeholder (`"Recording in progress · The coach isn't available while you're recording."`, `"License ended · Coach unavailable."`, `"Summaries unavailable · Coach unavailable."`), disabled send button, no separate banner; unsupported/failed request (14) and stopped request (22) rendered as Coach bubbles.
  - One-time style-update offer in chat (19) naming the active style (`"Also use this for my <Style> style"` + `"Just this note"`) and one-time post-copy `Popover` anchored to `Copy Note` (10) with title `Update "<Style>" for future notes?` and `Update Style` / `Just This Note`, plus grouped card styling for the style-preview save confirmation.
- R2: Implement the two approved W6 frontend state fixes from `plans/2026-11-28-ui-polish-design.md` (no Rust or coach prompt changes):
  1. Distinguish a Coach-accepted edit from a style rewrite in the Undo strip (`"Changed with the Coach · Undo"` vs `"Rewritten as <Style>."` + `Undo`).
  2. Append the person's `Use This` / `Keep the Old One` choice and the Coach's reply/stopped/error responses to the chat `messages` instead of bare status paragraphs.
- R3: Use existing `src/lib/ui/` parts and global theme tokens (`src/theme.css`, `src/lib/appearance.ts`) across Light, Dark, and picture themes (no hard-coded color literals in touched files). Preserve behavior and accessible names/roles except where the approved design changes a control or copy. No new dependencies or backend changes.
- R4: Add W6's core owned screens (`sc-10`, `sc-15`, `sc-16`, `sc-17`, `sc-18`, `sc-19`, `sc-20`, `sc-21`, `sc-22`) to `tools/visual-loop/screens.json` and `src/preview/` so `npm run visual:loop` renders all states in seconds for fast inner-loop checks and `cwf visual-review build` generates `Review - W6 Session Coach.md`.

## Acceptance

- AS1 (automated, ui-script): Exercise Option 3 Session Coach through idle input, request + proposal (`Changes`/`Before`/`After`), follow-up + combined proposal, Stop during preparation, `Use This` (checking `"Changed with the Coach · Undo"` and chat message history + style offer), `Keep the Old One`, post-copy popover, unsupported request, and unavailable states; capture owned screens next to their approved design PNGs/mockups. Covers R1–R4.
- AS2 (automated, ui-script): Verify Light, Dark, and a picture theme legibility on the Session Coach bar, bubbles, diff view, and popover. Covers R1/R3.
- AS3 (automated, log/db/state): Add/update component tests for the two W6 state fixes; run `npm test`, `npm run check`, `npm run visual:loop`, `cargo test --locked --manifest-path src-tauri/Cargo.toml`, `swift test --package-path tools/uitest`, and the relevant `uitest` suite per repo instructions; account for every owned visual gap row. Covers R1–R4.

One task, one PR. Keep W4 separate.
