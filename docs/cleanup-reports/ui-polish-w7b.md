# Cleanup report: ui-polish-w7b

**Summary.** Merged. PR #93 (`feat/ui-polish-w7b`) merged as `5c086bfcc1c8612cb20f82f55d6f79c4d409903f` on 2026-12-05T04:35Z. Cubic approved head `8c013b2`, and the product review package was posted at `8c013b2`. Human Verification Needed was `None.`. The run took about 17.5 h of active time, almost all of it one build session stalled by a Codex usage limit. Automatic mode: step 8 skipped, so every proposed fix is a proposal below. No clauffice source was edited.

## Metrics
| Metric | Value |
|---|---|
| Terminal state at cleanup | cleanup (PR merged) |
| Active / human-wait / CI-wait | 62887 s (17.5 h) / 17069 s (4.7 h) / 397 s |
| Review rounds / fix pushes | 0 / 3 (`cwf report`); events show one Cubic P2 round |
| Compactions / resumes | 1 / 0 |
| Interventions | 2 (neither is a human instruction: usage-limit auto-resume `prompt-0001`, manager wake `prompt-0002`) |
| Premature stops / stop blocks / false ready | 0 / 0 / none |
| Unverified manual / demos | 0 / 1 (happy-path, 101.9 s, stale 0) |
| Models | build/review: harness default (model null, codex); verify: gpt-6.1-terra; cleanup: sonnet |
| Tokens (input / cached / output) | build 344,434 / 301,056 / 1,867; verify 2,199,695 / 2,131,968 / 9,249; review 919,962 / 832,256 / 4,978; cleanup 37,094 / 26,780 / 163. `sessions_without_usage` = 2 (those counts are unknown). |
| Phase settings file | `~/.local/state/clauffice/workflows/phase-settings.json`; `phase_settings_drift` = [] (no drift event) |

## Classified items
| # | Item | Class | Evidence |
|---|---|---|---|
| 1 | Intervention: "Usage limit reset. Continue the current phase" | infrastructure | events.jsonl:8-12, `logs/prompt-0001.txt`. Codex limit; automatic resume. |
| 2 | Intervention: manager wake for verify usage limit | infrastructure | events.jsonl:32-37, `logs/prompt-0002.txt`. Manager reported "no action needed". The supervisor then switched to `~/.codex-bravo` at line 39. |
| 3 | Cubic P2 on `appearance-pane.svelte.test.ts` (missing post-Cancel assertions) | model_error (minor, test-only gap) | events.jsonl:53, 59, 69. Fixed in `8c013b2`. |
| 4 | Verify session 1 ended without handoff after the usage limit | infrastructure | events.jsonl:38. Recovered at line 41. |

No premature stops, false-ready reports or product-uncertainty items.

## Process review
- **Value per session.**
  - Build 1 (943.7 min wall; line 5, ended at line 27) produced the feature. About 15 h of that was waiting on the usage limit.
  - Verify 1 (24.3 min) did nothing: it hit the limit and ended with no handoff (line 38). Verify 1b (4.9 min, `~/.codex-bravo`) completed it (lines 40-48).
  - Review 1 (1.3 min) found the one Cubic thread. Build 2 (1.3 min) added two assertions.
  - **Overlap:** verify 2 (14.0 min, lines 73-90) re-ran the full signed-app build and every uitest scenario for a test-only change (`e4b6025..8c013b2` changed only `appearance-pane.svelte.test.ts`). Only `npm run check` and the focused Vitest run were reused. The build handoff said "run cwf delta", but the verify note says "delta lacked valid suite paths" (line 89). The `suites` entry in `watcher-config.json` lists `src/**`, so the test file counted as a change.
  - Review 2 (2.2 min) posted the package and handed off. The same head was approved.
- **Communication.** The build handoff (line 69) listed: run cwf delta, refresh AS1/AS3 evidence, account for AS2, push and address the Cubic thread. Verify did all of these except the delta. The `handoffs/*.md` directory does not exist in the task dir. I compared the `reports/*.ingested.json` notes and event reasons instead. No findings, unverified scenarios or user instructions were dropped.
- **Time.**
  - Build 1 ran 06:31 to 22:14 UTC. The usage-limit event (line 8) was recorded at 21:34 UTC, but the stated reset was 02:09 PST (10:09 UTC), and the session had started 06:31 UTC. Whatever the limit-detection lag was, it cost hours. Whether the agent was blocked the whole time is unknown; I did not read the session transcript.
  - Admission gate: verify waited about 15 min behind `ui-polish-w5a` and `ui-polish-w7a` (lines 28-30). Build 2 waited about 30 min (lines 62-65). Cap is 2.
  - Cleanup waited behind `ui-polish-w5a` (line 109). The review-ready to merge gap of about 4.7 h is human wait.
  - Environment gates that stalled verify: Codex usage limit twice (lines 8 and 32), both infrastructure. Both were handled by auto-resume and the bravo-home fallback. No license, keychain or permission stall occurred (`AS1-initial-queue.log` and `AS2-initial-queue.log` exist; I did not read them).
- **Tokens.** See the table. Verify is 68% of input (about 2.2 M tokens), mostly cached (97%).
- **Parallel implementation.** The spec did not recommend splitting. One build agent did the work.
- **PR hygiene.** One review-package comment (id 7427534866), no duplicates, not stale (head `8c013b2`; the package head matches `package_head`). **Flag:** the PR body has a `Recording: <local path>` line at the top, below the summary sentence. The skill treats a recording path at the top of the description as hygiene noise. The package comment also names the recording.
- **Demo evidence.** One happy-path demo from AS1 (62 steps, 101.9 s), named by spec (`w7b-appearance-settings-happy-path`). Dead lead-in and any environment gate in the first seconds: not checked, the MP4 was not viewed. The Mermaid flow in the package matches the AS1 steps.
- **Product review package.** Sections present and in order: What this PR does, Human Verification Needed (`None.`), Proof of success (Mermaid flowchart followed by `Recording: <path>`), collapsed Evidence. The header has `**Your action:** Merge`. No issues.

## Proposed changes (not applied; automatic mode)
1. **Target:** `workflows/coding/` usage-limit detection (the supervisor code that raises `session_usage_limit`; exact file not looked up). **Change:** detect the limit banner within minutes instead of at the next poll, or record the limit-hit time in the event. **Evidence:** events.jsonl:8, where the 02:09 PST reset is logged at 21:34 UTC and the limit was hit before 10:09 UTC. Confidence moderate: the lag may be a stall in the pane, not detection.
2. **Target:** `workflows/coding/skills/verify` (or the delta computation). **Change:** a delta against a head where only `*.test.ts` changed should not require re-running the signed-app build and every uitest scenario. A `paths` exclusion for `**/*.test.ts` in the Scribular `watcher-config.json` `suites` entry is the narrow fix. **Evidence:** events.jsonl:89, `logs/8c013b2-*-verify.log`, diff `e4b6025..8c013b2` (test file only).
3. **Target:** `workflows/coding/skills/coding-task` (PR description step). **Change:** keep the local `Recording:` path out of the PR body. The package comment already carries it. **Evidence:** PR #93 body.

## Next part
`spec.part` is not set. None.
