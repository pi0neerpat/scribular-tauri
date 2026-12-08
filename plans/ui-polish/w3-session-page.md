# W3 — Session page (Lane B)

Status: approved by Patrick 2026-12-06; Date: 2026-12-06

Task scope from the approved [UI polish design](../2026-11-28-ui-polish-design.md), W3. Depends on W2 (merged) and the [W1/W2 follow-up](2026-12-02-w1-w2-design-followups.md) (merged). Run in parallel with W5b (Lane C), keeping changes strictly within W3 ownership. W4 and W6 follow after W3 merges.

Design references (README wins over PNG; PNG wins where README is silent): `/Users/admin/Projects/Scribular/docs/design/recording-and-session/README.md` (chosen option A) and screens `11, 12, 13, 16, 17, 21, 22` in `/Users/admin/Projects/Scribular/docs/design/recording-and-session/screens/`. The README and PNGs are tracked under `design/recording-and-session/` in `forgejo:pi0neerpat/scribular-docs.git` at `01dfc849b6e2b4eeff50f39711755bdb9d801b38`. Gap checklist: [recording/onboarding gap table](visual-gaps-recording-onboarding.md).

## Requirements

- R1: Match approved `recording-and-session` option A screens 11, 12, 13, 16, 17, 21, and 22 across `SummaryPanel.svelte` (excluding W4's first-note tip and W6's coach/style-offer areas), `SessionAudio.svelte`, `SpeakersCard.svelte`, `SummaryUnavailable.svelte`, and `SampleBanner.svelte`. Include the writing-note progress card (11); toolbar (`Copy Note` primary button + style pill), header + `Edit Speakers…`, segmented `Note · Transcript · Audio` tabs, and editable note styling (12); slim `"Rewritten as <Style>."` + `Undo` strip (13); `"Who's who?"` card with `Me | Client | Other…` segmented control and `Done` (16); session unavailable state with primary `Copy Transcript`, `"Notes can't be written on this Mac."` for unsupported Macs, and `"Notes couldn't load."` with `Try Again` for load failures (17); audio player bar + following transcript (21); the dimmed Audio tab with a tooltip when audio is unavailable (22); and styled `SampleBanner`. Preserve `SummaryUnavailable.svelte`'s `"Summaries…"` copy for its `Settings.svelte` caller.
- R2: Lay out the session page as a flex column with an empty pinned-bottom slot reserved for W6's coach bar. Do not restyle W4's first-note tip (`SummaryPanel`) or W6's `SessionCoach` and style-offer areas.
- R3: Use existing `src/lib/ui/` parts and theme tokens across Light, Dark, and picture themes (keeping text legible over pictures and removing hard-coded color literals in touched files). Preserve behavior and accessible names/roles except where the approved design changes a control or copy. No new dependencies or backend changes.

## Acceptance

- AS1 (automated, ui-script): Exercise the session page across writing, note-first, rewrite+undo, Who's who, note-unavailable, audio playback, audio-unavailable, and sample states; capture owned screens (`rec 11, 12, 13, 16, 17, 21, 22`) next to their approved design PNGs. Covers R1–R3.
- AS2 (automated, ui-script): Verify Light, Dark, and a picture theme legibility plus read-only lapsed-license view on the session page. Covers R1/R3.
- AS3 (automated, log/db/state): Run `npm test`, `npm run check`, `cargo test --locked --manifest-path src-tauri/Cargo.toml`, `swift test --package-path tools/uitest`, and the relevant `uitest` suite per repo instructions; account for every owned visual gap row. Covers R1–R3.

One task, one PR. Keep W4 and W6 separate.
