# W5b — Coach chat and practice note (Lane C)

Status: approved by Patrick 2026-12-06; Date: 2026-12-06

Task scope from the approved [UI polish design](../2026-11-28-ui-polish-design.md), W5b. Depends on W5a (merged). Run in parallel with W3 (Lane B), keeping changes strictly within W5b ownership. W6 follows after W3, W4, and W5b merge.

The design references are in `forgejo:pi0neerpat/scribular-docs.git` at `8cdb1c94d13e570ca49fff39acc97b5fe33d64a8`. Use `design/note-style-coach/README.md` first and the PNGs for screens `03–10, 12` under `design/note-style-coach/screens/` where the README is silent. See the [coach gap table](visual-gaps-coaches.md) for the checklist.

## Requirements

- R1: Extract shared chat and diff primitives in `src/lib/ui/` — chat bubble with sparkle Coach label, pill composer with send/stop icon button, diff view with muted strikethrough `<del>` and green `<ins>`, and reply chips / reply bar — designed for reuse by both `NoteStyleCoach.svelte` and W6 (`SessionCoach.svelte`), each with a component test.
- R2: Match approved `note-style-coach` screens `03–10` and `12` in `NoteStyleCoach.svelte` step 2: bordered left chat card with bottom-anchored transcript, in-chat progress bar + status line (03, 06), right-aligned reply chips and `"Skip, use your best guess"` (04, 05, 07, 09, 10), `"Practice note ready"` status line, right-aligned `Keep the Old One` / `Use This` bar with `"Choose one:"` replacing the composer while a change awaits approval (08), right practice-note card with full-width `Changes · Before · After` `SegmentedControl` (disabled until a change exists), placeholder skeleton (04, 06), diff highlight outline (08), fixed-height bottom status area (`"Practice session, not a real client"`, switching to the comparison key `"Struck-through text is removed. Nothing changes until you choose in the chat."` on screen 08 per the 2026-11-16 decision), and Adjust entry (12) with Step 1 shown done.
- R3: Use existing `src/lib/ui/` parts and theme tokens across Light, Dark, and picture themes (no hard-coded color literals in touched files). Preserve behavior and accessible names/roles except where the approved design changes a control or copy. Do not edit step 1 or step 3 outside step-2 wiring, `RecordView`, or `SessionCoach`. No new dependencies or backend changes.

## Acceptance

- AS1 (automated, ui-script): Exercise Note Style Coach step 2 through reading/questions/writing/practice-note, request a change, verify `Changes` / `Before` / `After` diff and `Use This` / `Keep the Old One` replacing the composer, exercise vague/unsupported request handling and Adjust entry, and capture owned screens (`NSC 03–10, 12`) next to their approved design PNGs. Covers R1–R3.
- AS2 (automated, log/db/state): Add component tests for the new `src/lib/ui/` primitives; run `npm test`, `npm run check`, `cargo test --locked --manifest-path src-tauri/Cargo.toml`, `swift test --package-path tools/uitest`, and the relevant `uitest` suite per repo instructions; verify Light, Dark, and a picture theme appearance and account for every owned visual gap row. Covers R1–R3.

One task, one PR. Keep W6 separate.
