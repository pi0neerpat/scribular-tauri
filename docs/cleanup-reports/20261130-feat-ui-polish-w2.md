# Cleanup report: 20261130-feat-ui-polish-w2 (UI polish W2, Record screen)

## Summary

- **Outcome:** merged. PR #84 "Polish the record screen" merged 2026-12-03T04:30:18Z, merge commit `03c8d87e482f6a823c4b2b7923f88bceb0de26f5`, head `28228f897745d687270830207dc51010c933c8c1`. Cubic approved, CI green, 0 unresolved threads.
- **Cost:** about 19.5 h of agent-active time over 2 days, 12 fix pushes, 40 sessions (33 codex, 7 claude including this cleanup). Most of the elapsed time (37.5 h) was waiting on a human or a usage-limit reset, not on work.
- **What slowed it down** (none were product-quality problems):
  1. Codex usage limits hit 5 times (events 8, 111, 122, 172, 492).
  2. Legacy scenarios named in AS14 failed on `origin/main` too; this blocked verify until Patrick added the baseline rule (prompts 0005, 0007, 0008).
  3. W1 and W2 shared one desktop and uitest lock (prompt 0006).
  4. Disk full at 2026-12-01T10:16 (event 341); the next verify only started at 20:01, 9 h 45 min later.
  5. Six verify sessions ended without a handoff, and four of those needed idle-at-prompt recovery.
- **Unverified for Patrick:** AS5, AS10, AS12 (all `manual-only`, recorded in the handoff and in the PR package).
- No false-ready reports, no premature stops, no stop blocks.

## Metrics

| Metric | Value |
|---|---|
| Terminal state at cleanup start | cleanup (PR merged) |
| Active time | 70,162 s (19.5 h) |
| Waiting on human | 134,921 s (37.5 h) |
| Waiting on CI | 1,031 s (17 min) |
| Review rounds (cwf counter) | 0 |
| Fix pushes | 12 |
| Compactions / resumes | 2 / 2 |
| Interventions | 10 (none are task notifications) |
| Premature stops / stop blocks / superseded stops | 0 / 0 / 0 |
| False-ready reports | 0 |
| Rejected reports (`report_rejected`) | 5 (events 147, 178, 256, 280, 338); cause not examined, so unknown |
| Demos | 1, happy-path, 69.07 s, head 28228f8, not stale |
| Unverified manual scenarios | 3 |
| `phase_settings` file | `~/.local/state/clauffice/workflows/phase-settings.json` |
| `phase_settings_drift` events | none (`phase_settings_drift: []`) |

### Tokens by phase (`tokens_by_phase`; cached input is included in input)

| Phase | Input | Cached input | Output |
|---|---|---|---|
| build | 79,812,579 | 78,225,772 | 219,468 |
| verify | 55,343,323 | 54,006,777 | 163,135 |
| review | 2,292,928 | 2,164,864 | 15,858 |
| cleanup | 164,516 | 145,827 | 971 |

`sessions_without_usage`: 0. (The cleanup row covers the session up to this report.)

### Session models

27 sessions have a recorded model (the other 13 build/review sessions have `model: null`): `gpt-6.1-terra` x20 (codex, build/verify), `opus` x6 (claude, from 2026-12-02T00:15 after the codex limit), `sonnet` x1 (this cleanup session). The build sessions' `session_start` events have `model: null`; the model list in `cwf report` is the source.

## Process review

### Value per agent session

- **Build + verify ping-pong.** Between 2026-11-30T22:07 and 2026-12-01T09:39 there were about a dozen build/verify pairs, many of them short. Four of them were 1–3 minute verify sessions that ended immediately (events 61, 180, 222, 274; 2, 2, 2 and 1 min). They re-ran what the previous session already had and returned for another build. Example: verify at 07:57 (2 min) followed by build at 07:58 (43 min); verify at 08:42 (2 min) followed by build at 08:44.
- **Long verify sessions that produced no handoff** (6): events 107 (54 min), 164 (83 min), 169 (163 min), 244 (12 min), 269 (15 min), 328 (30 min). Time with no usable output: about 5.9 h, partly from usage limits.
- **Same-head review twice:** reviewer sessions at 2026-12-01T22:40 (codex, 3 min) and 2026-12-02T00:27 / 00:46 (claude, 1 and 2 min). The first ran while Cubic was network-erroring (events 427, 429, 431, 433). The second pair were separate heads (`cd7f3df` then `28228f8`), so not duplicate. The review phase added little: Cubic's verdict came from CI/GitHub, not from the agent review sessions.
- **Two sessions fixing the same finding:** none seen. The later R11 fix (`28228f8`, toggle text) was a one-commit follow-up from verify.
- **Beneficial:** the 134 min verify at 2026-12-01T20:01 and the 14 min opus verify at 00:30 produced the passes cited in the PR (53/53, 31/31, 67/67).

### Communication

- The task has no `handoffs/` directory. Handoffs are `reports/*.ingested.json` (32 `handoff` events). The skill says to read `<task dir>/handoffs/*.md`; that path does not exist for this task (see Proposed changes P5).
- The final handoff (`reports/9fb58712bcedbf83c4d55de7480cc878.ingested.json`) lists AS5/AS10/AS12 as unverified. All three reach the PR package under "Test it yourself". None dropped.
- The five rejected reports (5 of 40 sessions) contained content the supervisor refused; the next session re-did the report. Reasons not examined here.
- Dropped/missed: after prompt-0008 told the session to drop 3c58ffc, the commit was already pushed. Prompt-0009 (a correction, 1 min later) fixed it with `git revert`; the repo history shows `2f176f9 Revert "Cover W2 Session Coach overlap..."`. No loss.

### Time

- Sessions (from `session_start`/`session_end`): first build 171 min (ended on the usage limit at 19:55); verify sessions 237 min (2026-11-30T23:38), 163 min (12-01T05:14), 134 min (12-01T20:01); everything else under 90 min.
- Idle gaps: usage-limit waits 19:55 → 22:07 (2 h 12 min), 22:51 → 23:38, 02:55 → 03:34, 05:34 → 07:57 (2 h 23 min); blocked waits 09:34 → 09:35 (immediate), 10:16 → 20:01 (9 h 45 min, disk full); 23:39 → 2026-12-02T00:15 (36 min, switched to claude after limit); product review ready 00:48 → merge 2026-12-03T04:30 (27.7 h waiting for Patrick).
- Smooth handoffs: build→verify at 22:07 (Local commit 0b726e4 handoff accepted first time); the final opus build→verify→review sequence (00:15–00:48, 33 min for three phases).
- Environment gates that stalled verify (all `infrastructure`):
  - Usage limit (codex), events 8, 111, 122, 172, 492.
  - Release-build license/trial lock ("Trial ended"): handled by the operator note in `watcher-config.json` before the first stall; no stall events from it in this run.
  - Shared desktop/uitest lock contention with W1, prompt-0006 / event 322.
  - Disk full, event 341.
  - OS permissions: doctor passed Accessibility and Screen Recording each time; no permission stall.
- Notes for the next run are in Proposed changes P2, P3.

### Tokens

Build is 55% of input tokens (79.8M of 137.6M), verify 40%. Cached share is 98% in both. The repeated build/verify pairs likely explain the bulk (not broken down per session here). Review and cleanup are under 2%.

### Parallel implementation

The spec suggested two reviewable commit groups, one cwf task, one PR; it did not recommend splitting across agents. It was done by one agent at a time (sequential codex/claude sessions), no subagents recorded. Nothing to flag.

### PR hygiene

- One review-package comment (id 7330954139), no duplicates. PR body contains a summary, a review-package link, and a `Recording:` line with an absolute local path (not a filename at the very top, but the first content after the title sentence). No stale package (`package_stale` false).
- The PR body lists verification and pre-existing failures. Evidence referenced under `evidence/` exists (`verify-28228f8/`, `verify-cd7f3df.md`, etc.).
- The package's Evidence block lists both "uitest as13-themes (AS13): pass 67/67" and "uitest record-w2-as13-themes: fails at step 37". They look like the same AS13 scenario reported twice with different outcomes. The text should say which script each line is (the names differ in the PR).

### Demo evidence

- One happy-path recording, 69.07 s, named by spec, opened on the VM, head matches (`28228f8`). It shows idle, picker, app-audio sheet, recording, which is the feature, not a license or permission gate.
- Lead-in length: not measured (the video was not played back in this session). Unknown.

### Product review package (audit against `coding-task/templates/review-package.md`)

- Title and `**Your action:**` line: present.
- **What this PR does:** present.
- **Human Verification Needed:** the section is named "Test it yourself" (misnamed).
- Each check lacks the `### N. <AS id>: <short name>` heading (bold `**AS5: ...**` used instead) and the one-line `Why a human:` (it uses "Not automated: ..."). Steps are numbered, one action each. Good.
- **Proof of success:** the section is named "Recording" (misnamed); no Mermaid journey or flowchart; the recording path is a bare filename in backticks, not `Recording: <path>`.
- Collapsed **Evidence** block: present.
- Merge decisions listed as checks: none. `None.` when empty: not applicable.

## Classified items

| # | When | Item | Class | Evidence |
|---|---|---|---|---|
| 1 | 2026-11-30T19:55 | Manager wake, codex usage limit | infrastructure | `logs/prompt-0001.txt`, event 8–9 |
| 2 | 2026-11-30T21:54 | "Usage limit reset. Continue" | infrastructure | `logs/prompt-0002.txt` |
| 3 | 2026-11-30T22:51 | needs_human usage limit again (18:54) | infrastructure | `logs/prompt-0003.txt`, event 111–112 |
| 4 | 2026-12-01T02:55 | Usage limit reset | infrastructure | `logs/prompt-0004.txt` |
| 5 | 2026-12-01T09:34 | AS14 legacy scenarios fail on `origin/main` (obsolete onboarding/Settings, microphone fixture playback) | product_uncertainty | `logs/prompt-0005.txt`, event 299. Spec AS14 required legacy scripts to pass "unchanged"; Patrick resolved it with the baseline rule. |
| 6 | 2026-12-01T09:38 | W1 holds the uitest run lock and desktop | infrastructure | `logs/prompt-0006.txt`, event 322 |
| 7 | 2026-12-01T22:22 | Patrick's scope note: stop bouncing on legacy flakiness | product_uncertainty | `logs/prompt-0007.txt` |
| 8 | 2026-12-01T22:23 | Patrick's scope change: drop AS14 companions | product_uncertainty | `logs/prompt-0008.txt`, spec commit 4189e2b |
| 9 | 2026-12-01T22:23 | Correction: 3c58ffc already pushed, use `git revert` | bad_instruction (operator prompt told the agent to drop a commit that was already pushed) | `logs/prompt-0009.txt`; revert commit `2f176f9` |
| 10 | 2026-12-01T23:39 | Codex usage limit (17:02) | infrastructure | `logs/prompt-0010.txt`, event 492–493 |
| 11 | 2026-12-01T10:16 | Disk full, verify blocked 9 h 45 min | infrastructure | event 341 |
| 12 | five times | `report_rejected` | unknown (reports not examined) | events 147, 178, 256, 280, 338 |
| 13 | six sessions | Verify ended without a handoff | unknown; four were `session_idle_at_prompt` (events 168, 249, 273, 333), so likely `model_error` or harness | events 107, 164, 169, 244, 269, 328 |
| 14 | review package | Section names and proof format differ from the template | bad_instruction or model_error (not determined) | see Product review package audit |

No premature stops, false ready, or stop blocks to classify.

## Proposed changes

Each is a proposal for `cwf improvements`. Step 8 was skipped (automatic mode), so none are applied. Targets are in the canonical source `~/Projects/clauffice/workflows/coding/`; I did not read each target file in this session, so the exact edit location is a suggestion.

- **P1. Verify-session sandboxing for legacy scenarios.** Target: `skills/coding-task/SKILL.md` (verify phase) and the spec template's AS14 pattern. Change: when a spec says "existing scenarios pass unchanged", add "baseline each named legacy script on `origin/main` first; a script that already fails on main is reported, not fixed". Evidence: items 5, 7, 8; the rule was added to the spec only after about 14 h (2026-11-30T22:07 → 12-01T22:22).
- **P2. Disk-space preflight.** Target: `watcher-config.json` `preflight` in `docs/preflight.md`, or `skills/coding-task/SKILL.md`. Change: before verify starts, run `df -h ~` and stop with a clear message below a threshold (suggest 10 GB), and note that `~/cargo-target/<task>` incremental caches are the usual cause. Evidence: event 341 (disk full; 9 h 45 min stall; automatic approval rejected removal of the 1.2G cache).
- **P3. Shared uitest desktop lock for parallel tasks.** Target: `docs/preflight.md` (or a `watcher-config.json` `operator_note` template for parallel lanes). Change: when two tasks run in parallel, say which one runs native scenarios first, or give verify `--lock-timeout` guidance (repo CLAUDE.md already says concurrent runs queue up to 30 minutes). Evidence: event 322 / prompt-0006 (W1 pid 83039 owned the lock).
- **P4. Switch harness on repeated usage limit.** Target: `docs/` for codex usage limits, or supervisor config. Change: after N usage-limit hits within a task, automatically fall back to `--phase-harness` claude for the remaining phases. Evidence: five limit events, about 11 h of waiting; the switch to opus at 2026-12-02T00:15 finished the task in 33 min.
- **P5. Handoff path in cleanup skill.** Target: `skills/cleanup/SKILL.md` step 4 ("Communication"). Change: say handoffs are in `<task dir>/reports/*.ingested.json` and in `handoff` events when `<task dir>/handoffs/` is absent. Evidence: no `handoffs/` directory in the task dir.
- **P6. Review package conformance check.** Target: `skills/coding-task/templates/review-package.md` and the `cwf package post` command (a lint on required headings: `## Human Verification Needed`, `### N. <AS id>: <name>`, `Why a human:`, `## Proof of success`, `Recording: <path>`). Evidence: package comment 7330954139 uses "Test it yourself" and "Recording", no `### N.` headings, no Mermaid.
- **P7. Verify short-circuit.** Target: `skills/coding-task/SKILL.md` verify section. Change: if the head and the delta since the last passing verify touch no verified surface, record "carried" and do not start a new verify session. Evidence: four verify sessions of 1–3 min (events 61, 180, 222, 274).

## Next part

`spec.part` is not set; nothing further.
