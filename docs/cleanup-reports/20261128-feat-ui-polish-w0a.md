# Cleanup report: 20261128-feat-ui-polish-w0a

## Summary
Merged. PR #78 (pi0neerpat/scribular-tauri) merged as `a61b7692c46e35d3b94582f679f0d835290793cd`; head at merge `91f53f2`. W0a shipped theme tokens, type scale, radii/shadows, system fallbacks, a 52px drag strip, a single alert region, and a `expect-alert` uitest command. One Cubic P2 (alerts must stay on the system palette) was fixed in one review round. No unverified manual items. Two infrastructure stalls (disk full, ~10.5 min; cwd/env errors in early background commands). Package format deviates from the template (see PR hygiene).

## Metrics
| Metric | Value |
|---|---|
| Terminal state | cleanup (PR merged) |
| Active / human-wait / CI-wait | 5757 s / 1190 s / 688 s |
| Review rounds / fix pushes | 1 round (`review.round`) / 3 per `cwf report` |
| Compactions / resumes | 0 / 0 |
| Premature stops / stop blocks / false-ready | 0 / 0 / 0 |
| Interventions | 8 (7 prompts + 1 transition:verifying resume) |
| Demos | 1 happy-path (AS5), 87 s, current head, not stale |

Phase settings file: `~/.local/state/clauffice/workflows/phase-settings.json`; `phase_settings_drift`: none.

## Sessions and models
| # | Phase | Model (harness) | Wall time |
|---|---|---|---|
| 1 | build | gpt-6.2-sol (hermes) | 16.1 min |
| 2 | verify | gpt-6-luna | 17.4 min |
| 3 | build | gpt-6.2-sol | 25.8 min |
| 4 | verify | gpt-6-luna | 10.1 min |
| 5 | verify | gpt-6-luna | 7.9 min |
| 6 | review | gpt-6.2-sol | 3.9 min |
| 7 | build | gpt-6.2-sol | 4.1 min |
| 8 | verify | gpt-6-luna | 6.8 min |
| 9 | review | gpt-6.2-sol | 2.5 min |
| 10 | cleanup | sonnet (claude) | in progress |

Tokens: unknown for sessions 1-9 (hermes transcripts report no usage; `session_tokens.py`). Cleanup session so far: 87,249 tokens (partial). Not estimated.

## Process review
- **Value per session.** Session 2 (verify of f2cdc08) bounced back to build: verification incomplete, so build 3 (25.8 min) added 7450b61/84565cd (My Theme derivation, `expect-alert`). That was useful. Verify sessions 4 and 5 were two passes on head 84565cd: session 4 ended with a disk-full block (event `verifying -> blocked`), session 5 re-ran w0a-main/as4 reruns that session 4 had already passed at the same head (`w0a-main-rerun-84565cd.log` vs `w0a-verify-main-84565cd.log`) because the demo and screenshots were still needed. Sessions 8 re-ran main/as4/as6/as5 on 91f53f2 after a CSS-only alert fix; reasonable because the demo had to be on the current head. Review sessions were short and productive (10 threads resolved, 1 fix).
- **Communication.** Build handoff 1 left verify unable to finish (stale same-head reuse of artifacts, no push). Session 2's transition note listed the gaps and build 3 addressed them. The final handoff said "Next: supervisor can mark product review ready", which matched the following transition. No dropped findings found. Handoff files are in `reports/*.ingested.json`; there is no `handoffs/` directory in this task dir, so the per-handoff Markdown comparison was not possible. Unknown.
- **Time.** Idle gaps: verify->verify 10.5 min (disk-full block until Patrick freed 17G), verify->review 4.3 min, review->cleanup 9.9 min (waiting on Patrick's merge). Environment gate that stalled verify: disk exhaustion in `CARGO_TARGET_DIR` (`infrastructure`; event at blocked transition, "No space left on device"); cause was a done task's build cache (`scribular-tauri-session-coach-p3`) that cleanup never removed (Patrick's prompt-0006: "delete the stale clone build. make note that this didnt occur correctly during the cleanup step for that run"). The skill's final step 5 now says the supervisor removes it automatically; `~/cargo-target/p3-build.log` is still in `~/cargo-target`. License/trial gate was pre-handled by `operator_note`; no stall from it. uitest preflight (`doctor --no-prompt`) passed.
- **Parallel implementation.** The spec did not recommend splitting across agents; one agent per phase did the work.
- **PR hygiene.** One review-package comment (no duplicates; `gh pr view 78 --comments`). The PR description has a recording line with an absolute local path (line 25 of the description's agent block was not at the top). The package comment has a "Test it yourself" heading, not "Human Verification Needed"; it has no "Proof of success" block and no mermaid user-journey (grep over the comment found neither). Evidence files exist in `docs/design/app-shell/screens/` (`01-w0a-default-light/dark`, `scribular-v1`, `main-verified`, `verified-v1`, `main-window`).
- **Demo evidence.** One happy-path demo, AS5, 87 s, registered on head 91f53f2. Dead lead-in not measured (the recording was not watched in this cleanup session). Not flagged as showing a license gate: it ran on a debug bundle with `SCRIBULAR_SKIP_LICENSE=1`.
- **Product review package.** See PR hygiene: missing "Proof of success", mermaid, and "Human Verification Needed" naming.

## Classified items
| Item | Class | Evidence |
|---|---|---|
| prompt-0001: background native-setup build exited 101 | infrastructure | `logs/prompt-0001.txt` |
| prompt-0002: uitest `chdir error` on probe scenario | model_error (wrong cwd for `swift run`) | `logs/prompt-0002.txt` |
| prompt-0003: batch of 8 background failures | infrastructure/model_error mix; not individually inspected | `logs/prompt-0003.txt` |
| prompt-0004: `npm run tauri build` ran in `~/Projects` (ENOENT package.json) | model_error (wrong cwd) | `logs/prompt-0004.txt` |
| transition:verifying (resume after block) | infrastructure (disk full) | blocked event + resume reason "freed 17G" |
| prompt-0005: build exit 254 | infrastructure (disk) | `logs/prompt-0005.txt` |
| prompt-0006: Patrick: delete stale clone build, note cleanup miss | missing_capability (cleanup did not remove prior task's cargo-target) | `logs/prompt-0006.txt` |
| prompt-0007: build exit 1 in session 8 | not determined (log truncated in my read) | `logs/prompt-0007.txt` |
Most interventions are Hermes background-process notifications, not human prompts.

## Proposed changes
1. **File:** `workflows/coding/skills/coding-task/templates/review-package.md`. **Change:** title the recording block "Proof of success" and require a mermaid user-journey diagram; rename "Test it yourself" to "Human Verification Needed", numbered one-action steps, listing only manual-only/unverifiable items. **Evidence:** PR #78 comment (first line `# Product review: ...`) has "Test it yourself" and no mermaid/"Proof of success".
2. **File:** `workflows/coding/skills/coding-task/` build/verify skill text (or `watcher-config` template). **Change:** tell phase sessions to `cd` to the clone root before `npm`/`swift run` in background commands and to use absolute `--package-path`. **Evidence:** prompt-0002 (`chdir error`), prompt-0004 (`~/Projects/package.json` ENOENT).
3. **File:** supervisor cleanup/disk check (`workflows/coding/` supervisor, preflight). **Change:** add a free-disk preflight for verify that fails early with a clear message before a long debug build; confirm auto-removal of done tasks' `~/cargo-target/<clone>` (including stray logs like `p3-build.log`). **Evidence:** blocked transition "No space left on device" and Patrick's prompt-0006.
4. **Fix applies to future runs only** (active tasks keep their behavior).
