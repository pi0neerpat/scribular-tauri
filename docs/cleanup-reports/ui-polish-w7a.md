# Cleanup report: ui-polish-w7a (PR #91)

## Summary
- Outcome: **merged**. PR #91 merged to main at `00625af17fca84020b1b71a0edbf346d6fd0a21a` (2026-12-05T04:34:49Z), which includes head `4b16576`. Task reached `cleanup` at 05:20:47 via reconcile after two stale `needs_human` handoffs were cleared by the operator.
- **Not everything shipped.** Three local commits are on no remote and not in main: `9a86df3` (preserve original UITest scenarios + add `w7a-*` variants), `b95a34d` (README/additive-base docs), `ac5ead5` (Light palette self-test coverage). They were pushed to PR #97 (head `feat/ui-polish-w7a`), which was **closed unmerged** at 05:20:15Z with 13 unresolved Cubic findings (e.g. P1 `w7a-recording-pr3-as15-playhead.uitest:52`, no no-audio session is ever created; P2 `recording-pr3-as11.uitest:10`). `git log origin/main..HEAD` lists exactly these 3 commits; `git branch -r --contains ac5ead5` is empty. Consequence: the clone was **kept** (not deleted) so this work is not lost. Patrick decides whether to reopen/redo it.
- Verification of the merged product code (Recording/Shortcuts restyle) passed on AS1/AS2/AS3 at 791d9fb, 97bf13b, 592ce6f and 4b16576; AS2 demo recorded on ac5ead5 (`recordings/2026-12-05-w7a-recording-shortcuts-happy-path.mp4`, 65.5 s, 32/32).
- Root problem of the run: verify and review loops fought the repo's `check-additive.sh` guard (original scenarios must stay untouched) because the original scenarios no longer matched the restyled UI (sidebar More menu removed in c9fb5d4). Resolution (additive `w7a-*` copies) came after 4 bounces and a budget pause.

## Metrics
| Metric | Value |
|---|---|
| Active / human-wait / CI-wait | 76,294 s (21.2 h) / 6,014 s / 1,097 s |
| Review rounds / fix pushes | 0 / 5 |
| Compactions / resumes | 2 / 3 |
| Premature stops / stop blocks / false-ready | 0 / 0 / none |
| Terminal state | cleanup (PR merged) |
| Demos | 1 happy-path (AS2), not stale |
| Unverified manual scenarios | 0 |
| Tokens build (in / cached / out) | 15,497,063 / 15,281,536 / 39,401 |
| Tokens verify | 7,593,440 / 7,379,200 / 27,893 |
| Tokens review | 360,125 / 316,288 / 2,447 |
| Tokens cleanup (so far) | 222,641 / 182,695 / 1,229 |
| sessions_without_usage | 19 (their counts are unknown) |

Models: build/review codex (model identifier not recorded in events, `None`); verify `gpt-6.1-terra` (13 sessions); cleanup `sonnet` (claude).
Phase settings file: `~/.local/state/clauffice/workflows/phase-settings.json`; `phase_settings_drift`: none.

## Classified items
| # | Item (evidence) | Class |
|---|---|---|
| 1 | Codex usage limit, `needs_human` at 2026-12-04T21:34 (prompt-0001) and 22:22, 00:13 (prompt-0004) | infrastructure |
| 2 | Low disk space, verify blocked 23:40 (prompt-0003; 1.8 GiB < 5 GiB) | infrastructure |
| 3 | Budget pause: bounces 4 >= 4, tokens 30.7M, 02:56 (prompt-0005); signature "legacy regression-final script expected onboarding after relaunch" | bad_instruction (verify re-ran an untracked scratch script and legacy scenarios instead of the tracked w7a ones; also build kept re-bouncing the same signature) |
| 4 | 04:00 `needs_human`: Patrick owns `cwf delta --retire` for 16 historical entries (prompt-0006) | missing_capability (agent cannot retire entries it knows are superseded; operator did it, see `retired_verification`) |
| 5 | Verify pushed follow-up ac5ead5 as PR #97 although #91 had merged at 04:34 before verify finished (events 04:46 transition) | missing_capability (no merge-race check before push; task stayed bound to #91 so reconcile could not track #97) |
| 6 | Manager prompt-0002 woke for a human need after the first usage limit | infrastructure |
| 7 | Cubic findings on #91 (r4806..., r4808487450/459) each caused build -> verify -> review bounce (5 fix pushes) | not a failure; review worked as designed |

## Process review
- **Value per session.** 13 verify sessions vs 0 formal review rounds: verify re-ran a full delta sweep at 791d9fb, 97bf13b (x2), 592ce6f, bdbd268, 4b16576 and 9a86df3, with most results `carried_from` earlier heads, so many sweeps re-proved identical passes. Review sessions (22:32, 01:26, 02:26, 03:28) each took ~2 minutes and each sent the task back to build. Build triage at 00:42 and 03:55 were ~5 minute sessions that only reported earlier state.
- **Communication.** Handoff files are under `reports/` (no `handoffs/` dir exists). The 04:46 handoff (`2fe7a138...ingested.json`) stated "No code changes requested" yet three commits were unpushed to a mergeable PR; its note truncates mid-sentence ("Screenshot ~/cargo-target/scribular-tauri-ui-po"). Dropped item: the handoff asks Patrick to correct the PR binding to #97; the operator instead cleared the handoff and reconciled to merged #91, then #97 was closed, leaving ac5ead5 stranded.
- **Time.** Build started 06:30 on 12-04; first verify 22:25 (~16 h, mostly usage-limit wait: waiting_human 6,014 s). Idle gaps: 22:33->22:57, 23:40->00:08 (disk), 02:57->03:22 (budget), 04:01->04:38 (retire), 04:46->05:20 (stale handoff). Environment gates that stalled the run, all `infrastructure`: codex usage limit (3 times), low disk. Proposed note: add a disk-space operator_note to `watcher-config.json` (see Proposed changes).
- **Parallel implementation.** The spec (`plans/ui-polish/w7a-recording-shortcuts.md`) does not recommend splitting; one agent built it.
- **PR hygiene.** #91 has 4 Cubic review comments, each with a distinct commit hash (no duplicates). The PR body top line is the description, but the `Recording:` line gives a state-dir path; the recording was made for ac5ead5 (PR #97 head), not for merged 4b16576. #91's auto-generated body claims "Written for commit ac5ead5" although merge-base content is 4b16576: stale description.
- **Demo evidence.** One happy-path AS2 recording, named by spec, paced `--pace 2s`, 65.5 s. I did not inspect lead-in time of the video: unknown.
- **Product review package.** Not audited against `coding-task/templates/review-package.md`: the #91 body contains only "Verification" in a collapsed details and a Cubic summary; no "What this PR does", "Human Verification Needed" or "Proof of success" headings were found (grep of the body returned nothing). Flag as missing sections.

## Proposed changes (not applied; automatic mode skips step 8)
1. **File:** `workflows/coding/skills/verify/SKILL.md` (verify skill). **Change:** before pushing a fix or opening a PR, run `gh pr view <n> --json state`; if `MERGED`, stop and hand off `needs_human` with the commit list instead of opening a new PR. **Evidence:** events 04:46:33 (verify opened #97 after #91 merged 04:34:49), #97 closed 05:20:15 with 13 findings.
2. **File:** `workflows/coding/skills/verify/SKILL.md`. **Change:** run only scenarios tracked in the repo at the current head; do not execute untracked scratch scripts as gate entries. **Evidence:** budget pause signature in prompt-0005, retired entries `w7a-review-regression-final.uitest` in `retired_verification`.
3. **File:** `workflows/coding/skills/coding-task/SKILL.md` (build section). **Change:** when a repo guard such as `check-additive.sh` forbids editing existing test scenarios, build should add new copies at the first conflict rather than editing originals and bouncing. **Evidence:** 4 bounces 23:26-02:56, commits 9a86df3 vs. earlier edits to the same scenarios.
4. **File:** `watcher-config.json` for repo `pi0neerpat/scribular-tauri` (`operator_note`). **Change:** note that `>=5 GiB` free disk is needed and `~/cargo-target/*` idle release dirs can be pruned. **Evidence:** blocked event 23:40:42, freed 3.4 GiB at 23:42.
5. **File:** `workflows/coding/skills/coding-task/templates/review-package.md` usage in build/verify: ensure the PR body is rewritten on each head change. **Evidence:** #91 body names commit ac5ead5 and a recording of ac5ead5.

## Phase settings
`~/.local/state/clauffice/workflows/phase-settings.json`, no drift.
