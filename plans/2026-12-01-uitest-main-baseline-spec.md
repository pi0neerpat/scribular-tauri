# uitest main baseline: fix native scenarios that fail on main — Tauri spec
Status: approved for cwf (Patrick, 2026-12-01); Date: 2026-12-01

## Summary
- **What:** make the legacy native uitest scenarios that fail on `main` pass again, or classify each one with evidence as environment-only and gate it explicitly.
- **Why:** PR 84 and PR 85 each listed these failures as "pre-existing, tracked separately". Each verify run re-triages them, which costs time and tokens and hides real regressions. Patrick asked for a dedicated task.
- **User-visible change:** none. Test scripts and `tools/uitest` only, unless a failure is a real app regression (see R5).
- **Size / risk:** M, one PR. Risk: a script "fix" that weakens what the scenario checks.
- **Base:** branched from `feat/ui-polish-w1` (PR 85), because PR 85 already edits many of these scripts (`click "Settings"` → `key cmd+,`, Decisions 1 and 3 of the W1 spec). After PR 85 merges, rebase on `main` before review. If PR 84 merges first, rebase on it too. Until PR 85 merges, the PR diff includes W1's commits; the PR body says so.

## Failure inventory (from PR 85 and PR 84 bodies; main baseline `e5f02cf`)
Logs are local verification logs on this VM. Rerun every item on this branch first; logs may be stale.

| ID | Scenario(s) | Reported cause | Likely kind |
|---|---|---|---|
| F1 | `as11-note-style-default`, `as13-dirty-close-cancel` | Settings has no "Note Styles" category any more | stale script |
| F2 | `as7-background-shortcut` | obsolete app picker label ("Choose an app") | stale script |
| F3 | `notification-summary-ready` | obsolete "App audio" selector | stale script |
| F4 | `close-hides-dock-restore` | onboarding sentinel / Dock icon lookup | uitest lookup |
| F5 | `keyboard-pr3-background-speakers` | Dock lookup | uitest lookup |
| F6 | `keyboard-pr3-paused-speakers` (and `-frontmost`, `-long-audio`) | frontmost-app lookup | uitest lookup |
| F7 | `keyboard-pr3-unavailable-hotkey-fallback`, `keyboard-pr3-unavailable-hotkey-tray-start` | status-item (menu bar) lookup | uitest lookup |
| F8 | `keyboard-pr3-background-mic-long-audio` | fixture audio "Audio capture insufficient" | fixture |
| F9 | `session-coach-pr3-as11-literal-input`, `session-coach-pr3-as11-overlap(-ax)` | on-device model unavailable | environment |
| F10 | `dev-controls-release` | release-only expectation run against a debug bundle | harness |
| F11 | `recording-pr3-as14` step 24 | script leaves Identify speakers off, so "Confirm speakers" never appears | stale script |
| F12 | `recording-pr3-as16` step 27 | session sidebar focus; PR 85 reports it passing 30/30 | confirm only |

Sources: PR 85 body "Pre-existing failures"; PR 84 body "Pre-existing failures"; W1 logs `/tmp/scribular-w1-baseline-scenarios/`, `/tmp/scribular-w1-603-native/`, `/tmp/scribular-w1-recovery-native/`.

## Goals / Non-goals / Anti-goals
**Goals:** every F-row ends as (a) passing on this branch, or (b) gated with a documented reason and a named requirement (for example "needs Apple Intelligence on-device model"), so a run on this VM reports it as skipped, not failed.
**Non-goals:** UI changes; W2 scenarios (`record-w2-*`, owned by PR 84); new product behavior.
**Anti-goals:**
- Weakening a scenario: never delete an assertion to make it pass. When a label changed in the app, assert the new label for the same behavior.
- Editing app code to match a stale script.
- Changing `tools/uitest/scripts/check-additive.sh` or its self-test.

## Requirements
- **R1** Stale scripts (F1, F2, F3, F11): update each to the current UI for the same behavior. Read the current component to find the right accessible names. F1: find where Note Styles lives now (main-window Note Styles view) and target that. F11: turn Identify speakers on before expecting "Confirm speakers".
- **R2** uitest lookups (F4–F7): fix the lookup in `tools/uitest` (Dock item, frontmost app, status item) so it works on macOS in this VM. Extension only: keep existing commands' semantics, add tests in `tools/uitest/Tests`. If a lookup cannot work in a VM (for example no Dock access over Accessibility), gate it per R4 with the evidence.
- **R3** Fixture audio (F8): make the long-audio fixture capture reliable (playback timing, level, or wait), or raise the scenario's own wait; do not lower the app's insufficient-audio threshold.
- **R4** Environment gates (F9, F10, and any R2 leftovers): add an explicit, documented skip mechanism in uitest (for example a `requires <capability>` line that reports SKIPPED with the reason when the capability is missing), and use it. `dev-controls-release` requires a release bundle; document the command to run it and gate it when the app under test is a debug bundle.
- **R5** If a failure is a real app regression (main's app is wrong, not the script), do not fix it here: record it in the PR with evidence and hand off `needs_human:` once for Patrick's call.
- **R6** F12: run `recording-pr3-as16` on this branch and record the result; no change expected.
- **R7** `tools/uitest/README.md` documents the skip mechanism and the per-scenario requirements.

## Acceptance scenarios
- **AS1** (automated, `ui-script`) Each F1–F3 and F11 scenario passes end to end on a signed debug bundle with `SCRIBULAR_SKIP_LICENSE=1`. Covers R1.
- **AS2** (automated, `ui-script`) Each F4–F7 scenario passes, or reports SKIPPED with a VM-specific reason backed by evidence in the PR. Covers R2, R4.
- **AS3** (automated, `ui-script`) F8 passes three consecutive runs. Covers R3.
- **AS4** (automated, `ui-script`) F9 and F10 report SKIPPED with their reasons on this VM's debug bundle, and the skip is unit-tested in `swift test --package-path tools/uitest`. Covers R4.
- **AS5** (automated, `ui-script`) `recording-pr3-as16` passes. Covers R6.
- **AS6** (automated, `log/db/state`) `npm test`, `npm run check`, `cargo test`, `swift test --package-path tools/uitest` pass.
- **AS7** (automated, `log/db/state`) The PR body has a table of every F-row: before (main), after (this branch), and the change or gate reason.

## Design notes
- **Modules:** `tools/uitest/**` (scenarios, Sources, Tests, README). App code (`src/**`, `src-tauri/**`) is read-only (R5).
- **Additive guard:** updating stale lines removes scenario lines, so `check-additive.sh` turns the uitest CI check red, as in PR 85 (W1 spec Decision 6). The guard stays unchanged; the red check is expected and does not block verify or review; the PR body links each removed line to its replacement. Patrick may override.
- **Parallel work:** W1 (PR 85) and W2 (PR 84) are in product review. Do not edit their clones or branches.

## Verification notes
- `export CARGO_TARGET_DIR=/Users/admin/cargo-target/scribular-tauri-uitest-baseline`.
- Debug bundle: `APPLE_SIGNING_IDENTITY="Scribular Local Dev" npm run tauri -- build --debug --bundles app --config tools/uitest/tauri-debug-overlay.json` (fresh target dirs need the native library setup in `tools/uitest/README.md#build-and-run`).
- Run: `SCRIBULAR_SKIP_LICENSE=1 swift run --package-path tools/uitest uitest <scenario>.uitest --app <debug Scribular.app>`.
- Preflight: `swift run --package-path tools/uitest uitest doctor --no-prompt`.

## Decisions
1. (Darby for Patrick, 2026-12-01.) Branch on PR 85 rather than `main` to avoid conflicting script edits; rebase on `main` once PR 85 merges.
2. Build, verify and review run on Claude Opus (Patrick, 2026-12-01: reduce token use on these workflows). Reviewer: Cubic.

## Size
M, about 1–2 days. One cwf task, one PR.
