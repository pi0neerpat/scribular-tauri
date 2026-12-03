# Cleanup report: 20261129-feat-sonora-aec

## Summary

PR 83 (`feat(audio): cancel call echo with Sonora`) merged 2026-12-03T04:26:18Z, merge commit `1fe93bf67f9047c0db000325b416d020cddedaed`. Cubic approved at `32f2954`, the product gate passed, and no review findings were open. AS7 and AS8 stay unverified: they are manual-only and need Patrick's laptop (speakers, mic, a person talking over playback).

The run took about 33,000 s of active time, 235,000 s waiting for a human and 18,400 s waiting on CI. The costly parts were 12 fix pushes, 10 usage-limit stalls, and a 242-minute review session. Mode: automatic (step 8 skipped; every fix is proposed below).

## Metrics

| Metric | Value |
|---|---|
| Terminal state | cleanup (PR merged) |
| Active / human-wait / CI-wait | 33,030 s / 235,300 s / 18,390 s |
| Review rounds / fix pushes | 0 / 12 |
| Compactions / resumes | 1 / 2 |
| Interventions (prompt logs) | 25 |
| Premature stops / stop blocks / false-ready | 0 / 0 / 0 |
| Demos | 1 happy-path, 0 stale (11 `demo_added` events, 3 files) |
| Unverified manual | 2 (AS7, AS8) |
| `session_usage_limit` events | 10 |
| `sessions_without_usage` | 11 (token counts for those are unknown) |

Tokens per phase (input / cached input / output): build 45,418,185 / 44,161,536 / 160,724; verify 27,865,498 / 26,836,736 / 183,044; review 4,118,329 / 3,725,184 / 24,939; cleanup 37,481 / 25,436 / 312.

Models: gpt-6.2-sol (build, review), gpt-6-luna (verify), and sonnet (this cleanup session). Harness was hermes until the usage limit at event 377, then codex. The phase settings file is `~/.local/state/clauffice/workflows/phase-settings.json`. I saw no `phase_settings_drift` event in the type counts.

## Process review

Evidence limits: I read `events.jsonl` summaries, the first lines of ten prompt logs, the handoff JSON, the PR body and comment openings. I did not read session transcripts or per-session handoff markdown (the `handoffs/` directory does not exist, only `reports/`). Causes marked "unknown" were not checked.

- **Value per session.** There were 49 sessions and 55 `session_end` events. Build/verify alternated 10 or more times in the first 4 hours (events 3-304, 5-20 min each), consistent with the 12 fix pushes. Verify at event 73 and 549/557 ended without a handoff. Review sessions at 40 and 155 lasted 2 min each. The review at event 672 ran 242 min, which included a usage-limit wait (event 676) and a long reviewer wait.
- **Communication.** Handoff `8c06b988...ingested.json` carried both unverified items (AS7, AS8) and the package file. I could not compare earlier handoffs because no `handoffs/` directory exists. Unknown.
- **Time.** Longest sessions: review 242 min, build 120 min (event 569), build 46 and 34 min on codex (events 394, 386), verify 39 min (event 529). Idle gaps came from product review (needs_human at events 365/366, then 11-30T02:15 to 11-30T02:33) and the usage limits.
- **Environment gates.** Usage limits stalled build/verify/review 10 times (events 377-677): hermes limit reset 2026-12-04T13:39, codex limits reset 20:17, 13:53 and 18:54. Classified `infrastructure`. The license/trial gate is already in the operator note and the debug-build instruction; I found no event showing it stalling this run, but did not grep every log. Prompt 13 shows a `tauri build` failing with `npm error code EN...` (cut off, cause unknown).
- **Tokens.** See the table above. Build used about 62% of input tokens. 11 sessions have no usage, so the totals are a lower bound.
- **Parallel implementation.** Not checked against the spec. Unknown.
- **PR hygiene.** The PR has three comments: one product review (comment 7264882642, updated in place by three `package_posted` events, not duplicated), and two agent reviews at different heads (`f2f26fb`, `cbba6cb`). The body ends with the recording path, not at the top. The body's verification section names `32f2954`, but the merged head was `170be83` (merge-only head change). The recording path in the PR body is the 2026-12-01 file, which exists in `recordings/`.
- **Demo evidence.** One happy-path demo, rebuilt as the code changed (3 files kept). I did not play the video, so dead lead-in and gate-visible footage are unknown.
- **Product review package.** I read only the first lines of the package comment: it has the "Your action" line, "What this PR does" and the agent-reply marker. I did not audit the Human Verification, Proof of success or Evidence sections against the template. Not assessed.

## Classified items

| Item | Class | Evidence |
|---|---|---|
| Prompts 1, 3, 7, 13: background-process result batches | task-notification, filtered out of classification | `logs/prompt-0001.txt`, `0003`, `0007`, `0013` start with "[IMPORTANT: ... background process results arrived" |
| Prompts 14-16: manager wake after needs_human | infrastructure (supervisor wake) | `logs/prompt-0014.txt`: "You are the cwf manager ... needs a human" |
| Prompt 17: Patrick's product feedback (4-5 s misattribution at start, "thank you" on silence) | product_uncertainty | `logs/prompt-0017.txt`; led to commits `f2f26fb`, `0ffd9aa` |
| Prompts 20, 22, 24: usage-limit and resume notices | infrastructure | events 377-677, `logs/prompt-0020.txt` |
| Prompt 25: Patrick "Cubic shows the latest round of review passed" | product_uncertainty (human nudge) | `logs/prompt-0025.txt` |
| Verify without handoff (events 73, 529, 549, 557) | unknown cause; 529-557 coincide with usage limits (infrastructure) | `session_end ended_without_handoff` |
| Reviewer unresponsive (event 1093) | infrastructure | needs_human "technical reviewer has not responded"; 194 `reviewer_network_error` events |

I did not classify prompts 2, 4-6, 8-12, 18, 19, 21 and 23 individually (the first lines of those logs were not read). Unknown.

## Proposed changes

1. **Target:** `workflows/coding/` supervisor and `watcher-config.json` template. **Change:** on a usage limit, do not restart the session until `reset_at`; wait instead. **Evidence:** events 549-573 show five restarts within 6 minutes (19:57-20:04), each hitting "try again at 1:53 PM" or the Dec 4 limit, producing 4 no-handoff sessions.
2. **Target:** reviewer poller. **Change:** back off and escalate once after repeated `reviewer_network_error`. **Evidence:** 194 `reviewer_network_error` against 224 `reviewer_poll` events; needs_human at event 1093.
3. **Target:** `workflows/coding/skills/cleanup/SKILL.md`. **Change:** replace `workflows/coding/skills/cleanup/SKILL.md` in the clone with the canonical path, or state that the skill lives in the clauffice repo. **Evidence:** the path named in this session's prompt does not exist in `scribular-tauri-sonora-aec`; I read the skill from `~/Projects/clauffice/workflows/coding/skills/cleanup/SKILL.md`.
4. **Target:** cwf report. **Change:** always write per-session handoff markdown to `<task dir>/handoffs/`, or point cleanup at `reports/`. **Evidence:** `handoffs/` is absent from the task directory, so step 4's communication audit could not be done.
5. **Target:** `docs/` or a PR-body template. **Change:** refresh the PR body's verification head after merge-only head changes. **Evidence:** the body names `32f2954`; merged head is `170be83`.

Fixes 1-5 apply to future runs only.
