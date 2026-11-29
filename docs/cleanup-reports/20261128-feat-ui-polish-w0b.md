# Cleanup report: 20261128-feat-ui-polish-w0b

## Summary

PR #80 "Polish shared UI parts and Settings window" merged on 2026-11-29T20:46:11Z as
`a89c56e0a746feb9df4d502d5dc3397a30085a94` (head `6c09ce8`). Cubic approved, no outstanding findings,
no unverified manual scenarios, no needs_human left open. The run took about 15 h wall time but only
3.2 h active; 11.7 h was waiting on a human, mostly a Codex 429 usage limit. The time loss came from
cwf and environment problems, not product questions: the build/verify sessions ran npm from the wrong
directory (`~/Projects`), cwf false-blocked twice, and one repo scenario (as7) is stale on main.

Mode: automatic cleanup (step 8 skipped; fixes below are proposals only). Merged, so docs/report PR,
transition to done, then clone deletion.

## Metrics

| Metric | Value |
|---|---|
| Terminal state | merged (cleanup -> done) |
| Merge commit | a89c56e0a746feb9df4d502d5dc3397a30085a94 |
| Active time | 11451.5 s (3.18 h) |
| Waiting on human | 42262.8 s (11.74 h) |
| Waiting on CI | 559.1 s (0.16 min x 58) |
| Review rounds | 0 recorded in `cwf report` (status `review.round` = 1) |
| Fix pushes | 3 (report) / 0 (status counter) |
| Compactions / resumes | 0 / 0 |
| Premature stops / stop blocks | 0 / 0 |
| Interventions | 17 (see classification) |
| Sessions | 25 (24 hermes build/verify/review, 1 claude cleanup) |
| needs_human events | 6 |
| Demos | 1 happy-path, 43.9 s, head 6c09ce8 |

Phase settings file: `~/.local/state/clauffice/workflows/phase-settings.json`;
`phase_settings_drift`: none.

## Models and tokens

Build: hermes `gpt-6.2-sol`. Verify: hermes `gpt-6-luna`. Review: hermes `gpt-6.2-sol`. Cleanup: claude `sonnet`.
`session_tokens.py`: token usage is **unknown** for the 24 hermes sessions (no transcript usage found); only
the cleanup session is known (212,295 tokens at the time of the script run). No estimate is made.

## Process review

**Value per session.** Build (5 sessions, 19.9 + 5.9 + 1.8 + 17.8 + 11.0 + 4.2 + 4.9 min) delivered the
commits `f874e63`, `ac6da6b`, `9b455ba`, `6c09ce8`. Several later build sessions changed nothing: the
17:12 build ("W0b already committed at 9b455baa; no reproducible defect required a new commit; no push")
and the 19:20 build ("No repo change or new commit") only wrapped a verify failure. Verify sessions were
repeated on the same head because of non-product stops: 06:29, 06:32, 06:36 (3 verify sessions in 8 min
ending 1.8, 3.6, 1.1 min), 07:44 (0.56 min), 16:48 (3.7 min), 16:55 (5.4 min) all ended in
blocked/recovery. These did not add evidence. The review session at 06:17 (2.6 min) produced the
three findings fixed in `9b455ba`; the 19:20 review (3.2 min) replied to threads that `9b455ba` had already fixed.

**Communication.** Handoff files live in `reports/*.ingested.json` (there is no `handoffs/` directory in
this task). Dropped or repeated items: the AS5 Default Dark General recipe (native `<select>`: click index
2, key down x2, enter) had to be re-sent by Patrick in the 16:55 resume reason; the 06:37 handoff
said AS5/AS6 were "not collected" and went to needs_human instead of finishing; the operator-note rule
"as7 is stale, use as7-background-shortcut-explainer.uitest" had to be re-sent in the 18:00 resume. The final
handoff (19:24) lists no unverified AS and notes as7 as pre-existing stale.

**Time.** Idle gaps between sessions (from `session_tokens.py`): 544 min (verify->verify, the Codex 429
`usage_limit_reached`, reset 08:39 UTC, resumed 16:48), 83 min (review->cleanup, waiting for Patrick's
product review and merge), 41 min (verify->verify, 17:44->18:42) and 27.6 min (06:37->07:05, human
resume). Long sessions: verify 38.7 min (07:05-07:44) and 23.3 min (18:57-19:20). Smooth handoffs:
build->verify at 05:43->06:02, and the last verify->review->product_review_ready (19:20->19:24).
Environment gates that stalled verify:
- Codex 429 `usage_limit_reached` (events: blocked 07:44:30, resume reason "blocks were Codex 429 usage_limit_reached
  (reset 08:39 UTC)"): `infrastructure`.
- Release license/trial lock: handled by the operator note (debug bundle + `SCRIBULAR_SKIP_LICENSE=1`); no
  stall recorded.
- Keychain / permission prompts: no needs_human for them in this run.

**Tokens.** See above: unknown for hermes sessions.

**Parallel implementation.** The spec did not recommend splitting work across agents; it was done by sequential
phase sessions. N/A.

**PR hygiene.** `gh pr view 80 --comments`: one comment (the product-review package posted 19:23:20Z), no
duplicate comments. The PR body has Summary and Verification for head `6c09ce8` (current). The recording
filename is not at the top of the description. The recording exists at
`<task dir>/recordings/2026-11-29-2026-11-28-ui-polish-w0b-shared-parts-spec-happy-path.mp4`.

**Demo evidence.** One happy-path recording, 43.9 s, named after the spec, paced `--pace 2s`. The feature
surface (Settings window) was captured. I did not review frame-by-frame for dead lead-in or license gates;
unknown. Screenshots: 6 `screenshot` events next to `07-settings-window.png` under
`docs/design/app-shell/screens/` (for example `07-w0b-default-light-license.png`).

**Product review package.** Headings in comment 1: "What this PR does", "Test it yourself", "Recording".
It misses: the block titled "Proof of success", a mermaid user-journey diagram, and the "Human Verification
Needed" name. Proposed fix 1 below.

## Classified items

| # | Item | Class | Evidence |
|---|---|---|---|
| 1 | prompt-0001 `npm ci` exit 1 (npm error on allow-file / cwd) | infrastructure | logs/prompt-0001.txt |
| 2 | prompt-0002/0003/0004 uitest exit 1 (`chdir error`, app path) | bad_instruction | logs/prompt-0002..0004.txt: swift run started from a directory without the package |
| 3 | prompt-0005, 0006, 0009, 0012, 0017 `npm run tauri` exit 254, `ENOENT ~/Projects/package.json` | missing_capability | logs/prompt-0006.txt; build sessions ran npm outside the clone (CLAUDE.md says to run from the task clone) |
| 4 | prompt-0007 "blocked again?" | infrastructure (cwf false block) | event 16:52:13 "recovery limit reached for this state and head" after a Codex 429 resume |
| 5 | prompt-0008 "make the cwf hotfix ... restart the cwf tool" | missing_capability | cwf `head_at_start` bug (fixed `c40adc3`, per the 17:01 resume reason) |
| 6 | transition 17:01:03 "unexpected push" false positive | missing_capability | event `needs_human` 17:01:03.647 |
| 7 | prompt-0010 uitest dark-general exit 1 (native `<select>` typed into) | bad_instruction | resume reason at 16:55: "typing does not select"; W0a recipe click/down x2/enter |
| 8 | prompt-0011..0017 background-process notifications (verify logs, npm test timeout) | filtered: task notifications, not interventions | logs/prompt-0011..0017.txt |
| 9 | Needs_human 18:00 for stale `as7-background-shortcut.uitest` | bad_instruction | resume reason: "not needs_human ... stale on main (first-call explainer button is 'Choose an app to try recording')" |
| 10 | Needs_human 06:37 for uncollected AS5/AS6 | model_error | resume reason "not a human block: verify session stopped after 1 min with AS5 screenshots and AS6 reruns uncollected" |
| 11 | Codex 429 usage limit, 544 min | infrastructure | resume reason 16:48 |
| 12 | 7 `reviewer_wait_expired` events, 8 `reviewer_poll` | infrastructure | events.jsonl (no Cubic result for `ac6da6b` until the later head) |

Premature stops: 0. Stop blocks: 0. False-ready reports: none recorded. Classes with no failure to
optimise away: items 1, 4, 11, 12.

## Proposed changes (not applied; automatic mode)

1. **Target:** `workflows/coding/skills/coding-task/templates/review-package.md`.
   **Change:** title the recording block "Proof of success" with a mermaid journey diagram of the demo, rename "Test
   it yourself" to "Human Verification Needed" and list only manual-only/unverifiable items as numbered single-action steps.
   **Evidence:** PR #80 comment 1 headings "What this PR does / Test it yourself / Recording", no mermaid.
2. **Target:** `workflows/coding/skills/coding-task/SKILL.md` (build/verify command section).
   **Change:** tell phase sessions to `cd` to the task worktree before any `npm`/`swift run --package-path` command, and print `pwd` on
   `ENOENT .../Projects/package.json`.
   **Evidence:** logs/prompt-0005, 0006, 0009, 0012, 0017 (exit 254 at `~/Projects/package.json`); logs/prompt-0002..0004 (`chdir error`).
3. **Target:** `workflows/coding/skills/verify/` (or the Scribular `operator_note` in `watcher-config.json`).
   **Change:** note that `tools/uitest/scenarios/as7-background-shortcut.uitest` is stale on main and that
   `as7-background-shortcut-explainer.uitest` replaces it; and for native `<select>` record click / key down x2 / key enter.
   **Evidence:** resume reasons 16:55 and 18:00 events, each resent by Patrick.
   Project-specific, so prefer `plans/` or `tools/uitest/README.md` in the product repo over the shared skill.
4. **Target:** `workflows/coding/` supervisor, recovery limit logic (`cwf` blocked on "recovery limit reached" after a usage-limit 429).
   **Change:** treat a Codex 429 `usage_limit_reached` as a wait until reset, not a recovery failure; do not count it toward the recovery limit.
   **Evidence:** events 07:44:30 and 16:52:13 (`recovery limit reached for this state and head`), 544 min gap.
5. **Target:** `workflows/coding/skills/verify/SKILL.md`.
   **Change:** a verify session that cannot finish AS5/AS6 for non-human reasons should keep going or report the exact missing evidence,
   not raise needs_human (06:37 handoff) and not end after about 1 min.
   **Evidence:** needs_human 06:37 and the 07:05 resume reason.
6. **Target:** `workflows/coding/` (ingest of the `head_at_start`), already fixed in `c40adc3`; no further change.
   **Evidence:** 17:01 resume reason.

## Stale-clone and state notes

- Clone: `~/Projects/Scribular/scribular-tauri-ui-polish-w0b`, PR merged, `git log origin/main..HEAD` empty before branching.
- Ignored evidence: `runs/` (132 MB uitest runs) and build dirs; the PR does not cite any `runs/` path, and recordings and verify logs
  are in the task dir, so nothing is copied out.
- Build output at `~/cargo-target/scribular-tauri-ui-polish-w0b` is removed by the supervisor once the task is done.
- cwf handoff was not called.
