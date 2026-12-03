# Cleanup report: 20261130-feat-ui-polish-w1

**Summary.** UI polish W1 (main window shell) merged: PR 85, merge commit `384e358a790e787e2d98e97782a2c9904b07ed19`, 2026-12-03T04:49:38Z, head `30ac6c2`. The run took 14 fix pushes and 50 phase sessions over about 3 days. Most of the delay was waiting: 37.9 h waiting on a human and 19.3 h active. The causes were four Codex usage limits, a full disk, and verify repeatedly bouncing the task on legacy native scenarios that also fail on `main`. Patrick's product review (2026-12-02) found design mismatches against the PNGs that no automated check could see. They are saved in `plans/ui-polish/2026-12-02-w1-w2-design-followups.md` for a follow-up session together with PR 84's findings. Three scenarios stayed unverified (AS7, AS10 manual-only, AS11).

Cleanup ran in automatic mode: step 8 skipped, all fixes below are proposals only.

## Metrics (`cwf report --json`)

| Metric | Value |
|---|---|
| Terminal state at report | cleanup (merged) |
| Active / human-wait / CI-wait | 69,467 s (19.3 h) / 136,382 s (37.9 h) / 1,510 s (25 min) |
| Review rounds (metric) | 0. Events show 5 review sessions (Cubic threads on 47867fc, 4b05ed8, e71210f, 0c4dc38), so the metric undercounts |
| Fix pushes | 14 |
| Compactions / resumes | 2 / 6 |
| Premature stops / stop blocks / superseded stops / false ready | 0 / 0 / 0 / none |
| Interventions | 15 (see table) |
| Unverified manual | 3 (AS7, AS10, AS11) |
| Demos | 1 recorded in handoff (happy-path, 39.1 s, head 30ac6c2); 3 mp4 files exist in `recordings/`; stale_demos 0 |
| Tokens, build | input 62,151,908 (cached 60,218,202), output 215,376 |
| Tokens, verify | input 43,087,596 (cached 41,779,128), output 150,993 |
| Tokens, review | input 3,124,206 (cached 2,901,537), output 20,928 |
| Tokens, cleanup | input 163,463 (cached 141,085), output 1,201 (at report time) |
| sessions_without_usage | 3. Their counts are unknown |
| Models | build/verify: codex `gpt-6.1-terra` (about 20 sessions), then claude `opus` (about 11 sessions); cleanup: claude `sonnet` (`claude-sonnet-5-5`). Build sessions on codex logged model `None` |
| Phase settings | `~/.local/state/clauffice/workflows/phase-settings.json`; `phase_settings_drift` events: none (`[]`) |

Spec revision `a582597d`. Task `auto_cleanup: true`. Self-deploy line: not applicable, not a cwf self-task.

## Classified items

Task-notification prompts (0002, 0004 "Usage limit reset…", 0003, 0007, 0013 "needs_human: codex usage limit…") are auto-generated and are not human interventions. They are listed with their cause.

| # | Event (events.jsonl line) | Class | Evidence |
|---|---|---|---|
| 1 | Codex usage limit, 19:56 11-30 (7-8, prompt-0001/0002) | infrastructure | `session_usage_limit` "try again at 1:53 PM"; resumed 21:54 |
| 2 | Codex usage limit, 22:51 11-30 (75-82, prompt-0003/0004) | infrastructure | reset 18:54 PST; resumed 02:55 12-01 |
| 3 | Codex usage limit, 05:34 12-01 (280-284, prompt-0007) | infrastructure | reset 23:55; next verify not until 07:57 |
| 4 | Codex usage limit, 23:39 12-01 (530-534, prompt-0013) | infrastructure | reset 17:02; claude/opus took over 00:15 12-02 |
| 5 | Settings readiness assertions vs removed sidebar Settings (146-155, prompts 0005/0006) | bad_instruction + product_uncertainty | Spec allowed only mechanical Settings-click substitutions; native scenarios waited on a removed button. Patrick decided (Decisions 3-4, commit 2c18cfc) |
| 6 | Full disk, recovery limit, blocked 11:27-22:23 12-01 (337-353, prompts 0008-0010) | infrastructure | `transition` reasons: "117 MiB free"; freed to 21 GiB at 20:01; recovery limit again 20:28 |
| 7 | Verify bouncing on legacy native-scenario flakiness (prompt-0009, transitions 3-5, 04:52-05:16 12-01) | bad_instruction | Patrick's scope note: "stop bouncing W1 on legacy native-scenario flakiness"; became spec Decision 5 only after about 20 h |
| 8 | CI additive guard vs approved scenario migrations (471-480, prompts 0011/0012) | product_uncertainty | Patrick chose Decision 6: admin-merge with the guard red |
| 9 | Idle-at-prompt verify sessions x5 (123, 128, 246, 323, 538) | model_error / infrastructure (unknown) | 03:05, 03:16, 04:58, 08:19 (70 min), 23:39 sessions ended without a handoff; the 08:19-10:09 span overlaps the full-disk period. Cause of the others is unknown |
| 10 | `report_rejected` x3 (253, 337, 682) | model_error | Rejected handoff reports at 05:16, 10:09 and 04:49:24 (the last during the operator stop). Reasons not read |
| 11 | Product review feedback, prompt-0014 (642) | missing_capability | Font weights, sidebar padding/margins, "Today" title, trial pill, date format and status badges differ from the PNGs. No pixel or token comparison step exists, and the visual compare was left to Patrick |
| 12 | Operator stop of the session, prompt-0015 (681-687) | infrastructure (operator) | "Operator asked to stop the w1 polish session"; the PR was merged 24 s after the stop |

## Process review

**Value per session.** Build/verify pairs:
- Productive pairs: AS5 recovery fix (7ecdaf8), the failed-session accessible-name regression (1969d94), the Cubic fixes (2f1c22b, c2ff1cd, e71210f, 0c4dc38), and the merge with `main` (30ac6c2).
- Overlapping or wasteful pairs: verify at 22:08 11-30 and 22:41 11-30 both failed AS5 on the same area, and AS5 later passed 30/30 unchanged on the same bundle that had failed (build 08:08, "intermittent insufficient speech").
- Verify reran the same legacy scenarios across heads. The 03:05, 04:58, 08:19, 09:29 and 10:09 verify sessions produced no handoff.
- Review session at 01:07 12-02 on c3de90e (README-only) re-reviewed an already-approved head.
- Verify at 00:48 12-02 (README-only change) still reran the full suite because `cwf delta` flagged `tools/uitest/**`.

**Communication.** `<task dir>/handoffs/*.md` does not exist in this task. Handoffs are `reports/*.ingested.json` (42 ingested, 3 rejected). Dropped items:
- The 11 Cubic threads handled at 22:41 12-01 were acted on.
- Unverified AS7, AS10 and AS11 were carried correctly into the package.
- Patrick's follow-up list (prompt-0014) was saved to `design-followups.md` and is committed in the docs PR.
- The PR 84 comment truncated at "We are correctly shown the", which is listed in the follow-ups as a question to ask Patrick.

**Time.**
- Wall time: about 3 days of calendar time, 19.3 h active.
- Longest idle gaps: 02:55-05:34 12-01 and 08:19-11:27 12-01, which were usage limit and disk stalls. Also 11:39 to 20:01 12-01 (disk freed) and 01:09 12-02 to 04:32 12-03 (awaiting product review, 27 h).
- Environment gates:
  - Codex usage limit x4: infrastructure. Propose a project note that W1-type tasks run build/verify on claude after one limit hit.
  - Disk full (117 MiB free): infrastructure. Propose a preflight disk check in `watcher-config.json` (`df` below 10 GiB blocks verify with a clear message).
  - Release-build "Trial ended": infrastructure. The operator note already exists in the task prompt. Propose adding it to the project `CLAUDE.md` so it persists.
  - Keychain/permission prompts: no stall found in events.

**Tokens.** See metrics table. Verify (43.1 M input, 98% of it cached) is 40% of build-phase input, which points to repeated reruns. Review is small. Counts for 3 sessions are unknown.

**Parallel implementation.** The spec named W1 and W2 as parallel tasks (separate clones), not parallel agents inside W1. Within W1, the build was done by one agent per session, with no subagents seen in events.

**PR hygiene.** One review-package comment (id 7331365199), posted twice with the same comment id (events 632, 679), meaning it was updated in place, not duplicated. The PR body starts with the description, not a recording filename. The evidence files exist (`logs/verify-30ac6c2/*`, screenshots `*-30ac6c2.png`). Gap: the body's verification section cites `/tmp/scribular-w1-*` logs that no longer exist and were not copied into the task directory.

**Demo evidence.** Three happy-path recordings exist (12-01, 12-02, 12-03); only the 12-03 file (39.1 s) is current. The recording was named by spec and paced, and showed the feature surface (sidebar, search, trial pill, Settings). Lead-in before the window opens: not measured (the video was not inspected). The demo does show the trial pill, which comes from the license gate, but it is the shipped feature, not a gate prompt. Propose deleting the two superseded recordings once Patrick has watched the latest.

**Product review package.** Audited against `templates/review-package.md`:
- Sections are present and in order, and "Proof of success" has a Mermaid flowchart followed by `Recording: <path>`.
- Items 1 and 2 are good human checks. AS10 is correctly tagged manual-only.
- Item 3 (AS11) lists merge decisions as checks: "Confirm you accept tracking them separately" and "Admin-merge". Per the skill, that is a defect.
- The action line says "Check 3 items below, then merge", but the guard-override decision belongs in the Concern line, and it is also there.
- Item 1 "Why a human" is long (more than one line).

## Proposed changes (not applied)

1. **Target: `workflows/coding/skills/coding-task/SKILL.md` (verify phase).** Add: "An existing native scenario that also fails on `main` at the recorded baseline does not bounce the task to build; record it under pre-existing failures and continue." Evidence: items 5 and 7, Decisions 4-5, about 20 h of blocked time between 03:31 and 22:23 12-01.
2. **Target: `workflows/coding/docs/preflight.md` and the `watcher-config.json` template.** Add a disk preflight (free space at least 10 GiB) for verify. Evidence: item 6, full disk at 117 MiB, two recovery-limit blocks.
3. **Target: `workflows/coding/skills/coding-task/templates/review-package.md`.** State that confirming acceptance of known failures or merging is not a numbered check; put it in the action line or Concern. Evidence: package item 3 in PR 85.
4. **Target: `workflows/coding/skills/coding-task/SKILL.md` (design tasks).** For UI-polish specs, require a verify step that compares each design PNG with the matching screenshot for font weight, spacing and component text, and records per-component mismatches before product review. Evidence: item 11. Patrick found 6 mismatches that 123/123 scenario assertions did not.
5. **Target: `watcher-config.json` `operator_note` for Scribular debug-bundle licensing.** Move the "release builds show Trial ended; use debug bundle with `SCRIBULAR_SKIP_LICENSE=1`" note to the project `CLAUDE.md` e2e section so it survives across tasks. Evidence: this task's operator note.
6. **Target: `cwf report` metrics (`review_rounds`).** The metric reported 0 although review sessions ran on 4 heads. Fix the counter to include technical_review to implementing transitions. Evidence: events 482-690.
7. **Target: `workflows/coding/skills/coding-task/SKILL.md` (verify).** For a README-only or docs-only delta, state that `cwf delta` suite flags may be waived with a reason. Evidence: verify at 00:48 12-02 on c3de90e reran every suite for a README change.
8. **Provider fallback.** After a Codex usage limit, switch the phase harness to claude automatically instead of waiting for the reset. Evidence: items 1-4 cost about 15 h of idle time. The 12-02 claude/opus takeover finished in 2 h.

These edits apply to future runs only, since installed copies are symlinked and active tasks keep their starting behaviour.

## Follow-ups

- `plans/ui-polish/2026-12-02-w1-w2-design-followups.md` (also at `<task dir>/design-followups.md`): W1 and W2 design mismatches to fix together before any other ui-polish task. Ask Patrick for the rest of the truncated PR 84 comment.
- Docs for the shipped solution: `docs/ui-polish-w1-main-window-shell.md`.
- Unverified for Patrick: AS7 (legacy Settings paths), AS10 (manual-only: native alerts and menus), AS11 (legacy native coverage; additive guard red by Decision 6).
- Spec has no `part`, so there is no next-part command.
