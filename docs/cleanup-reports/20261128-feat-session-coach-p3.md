# Cleanup report: 20261128-feat-session-coach-p3

## Summary

- **Outcome:** merged. PR #73 (`feat/session-coach-p3`) merged 2026-11-29T02:08:02Z, merge commit `3373accd9d3852ebee2cb02143fb6fb95e3427c7`, final head `9cc206f`. Cubic approved at 9cc206f.
- **Not fully verified:** AS11 (real-model walkthrough, privacy log/canary scan) stays unverified for Patrick. The literal-input run and demo passed (63/63 steps) but the privacy scan was not completed; the overlap-ax variant failed at step 45 (transcript differed from the expected fixture phrase). No privacy-pass claim was made.
- **Cost:** 6.5 h active, 11.2 h waiting on a human, 2.9 h waiting on CI; 41 sessions, 20 interventions, 10 head changes. Wall time was dominated by two idle gaps (below), both infrastructure/cwf faults.
- **Main findings:** (1) Hermes adapter/gateway faults (cold start, plugin symlink, auth mismatch, client keepalive, missing macOS permissions, usage limits) burned recovery limits; (2) a new silent stall type: task head lagging the PR head; (3) the review package misses the required template sections; (4) background-process notifications make up 19 of 20 interventions.
- Phase settings file: `~/.local/state/clauffice/workflows/phase-settings.json`; `phase_settings_drift`: none.

## Metrics

| Metric | Value | Source |
|---|---|---|
| Active | 23,509 s (6.5 h) | `cwf status --json` metrics |
| Waiting human | 40,265 s (11.2 h) | same |
| Waiting CI | 10,473 s (2.9 h) | same |
| Sessions | 41 `session_start` / 40 `session_end` | events.jsonl |
| Review rounds | 3 (`review.round`); `cwf report` shows 0 | status / report differ |
| Fix pushes | 10 (`cwf report`); status counter 0 | same |
| Compactions / resumes / premature stops / stop blocks | 0 / 0 / 0 / 0 | `cwf report --json` |
| Interventions | 20 (19 task notifications, 1 human) | events.jsonl |
| `session_recovery` events | 4 (2 reset by hand to `session_recovery_reset`) | events.jsonl |
| `needs_human` events | 7 | events.jsonl |
| Verification records | 143 | events.jsonl |
| Terminal state | merged; state `cleanup` | status |

## Session models and tokens

- Build and review sessions: harness hermes, model `gpt-6.2-sol`. Verify sessions: hermes, `gpt-6-luna`. This cleanup session: claude, `sonnet`.
- Tokens: **unknown** for every session. `session_tokens.py` found "no transcript usage found" for all 41 Hermes sessions. Nothing is estimated.
- Session wall time (from `session_tokens.py`): longest were verify 37.7 min (20:47), build 32.4 min (05:45), build 30.1 min (21:56), verify 25.0 min (19:59). Most sessions ran 2–17 min.

## Classified items

| # | Item | Class | Evidence |
|---|---|---|---|
| 1 | Three Hermes builds started at once with no gateway; "Gateway starting: deadline"; sessions ended without handoff, task went to `recover` | infrastructure (plus missing_capability: no gateway ensure) | cleanup-notes.md item 1; sessions 05:35–05:39 |
| 2 | Recovery limit reached, task blocked (06:22 and 09:56), `needs_human` "recovery limit reached for this state and head" | missing_capability (limit never resets on human resume) | events.jsonl `needs_human` 06:22:41, 09:56:02; notes item 5 |
| 3 | Verify blocked at 06:49 by `uitest doctor` MISSING Accessibility and Screen Recording | infrastructure | `needs_human` 06:49:40; notes item 6 |
| 4 | Hermes CLI dropped after ~30 min (keepalive ping timeout), orphaned agents kept writing the checkout | infrastructure (Hermes client bug) plus missing_capability (no gateway-session cancel on recovery) | notes item 4 |
| 5 | Usage limit (HTTP 429) treated as crash; ~9 h idle gap 09:56 to 19:20 | missing_capability | notes item 7; session gap in `session_tokens.py` output |
| 6 | Head lag stall in `technical_review`, 2 h 40 min (22:42 to 01:23); misleading `needs_human` at 23:16 ("reviewer has not responded", "GitHub is unavailable") | missing_capability / bad_instruction (message named the wrong cause) | prompt-0019 (Patrick: "This is a new stall error type. Ensure its documented in the cleanup report"); notes item 8; `needs_human` 23:16:02 |
| 7 | 19 task-notification prompts (background process exits, many exit 254 or 1) | infrastructure; filtered, not counted as human interventions | prompt-0001..0018, 0020 |
| 8 | Repeated `npm error ENOENT ... open '~/Projects/package.json'` in background commands: the background process lost the checkout cwd | missing_capability (Hermes background commands do not pin cwd) | prompt-0003, 0010, 0012 (ENOENT confirmed); exit 254 also in 0004–0007, 0011, 0013, 0020 (ENOENT not individually checked) |
| 9 | AS11 verify failed repeatedly (overlap/paste scenarios failed at steps 3, 32, 39, 48; later 45) before passing in literal-input form | product_uncertainty / infrastructure (fixture transcript variance with the real model); AS11 stays unverified | verification records; `unverified_manual` AS11 |
| 10 | cargo audit failed at 0afa4ae (`pr3-build-cargo-audit.log`) | unknown; log not read in this cleanup | verification record 09:16:36 |
| 11 | Review package lacks the required template sections | bad_instruction | see PR hygiene |

There were no premature stops, stop blocks or compactions, and no false-ready reports recorded.

## Process review

### Value per agent session

- The build/verify alternation ran about 15 rounds between 06:33 and 09:45 and again 19:20 to 22:42. Verify at heads 1036349, e35199d, aa98554, 56f67cb and 0afa4ae each failed the same AS11 scenario (`session-coach-pr3-as11.uitest`, failing at step 32 then 39 repeatedly; records at 08:14, 08:30, 08:46, 09:07, 09:28). Four verify sessions re-ran a scenario that had already failed at the same step on the prior head, with the build session changing harness details rather than the failing cause.
- Review sessions were short (1.8–2.5 min at 19:48, 21:25, 01:23). `reviewer_wait_expired` fired three times (20:31, 20:47, 22:26) before the review was applied. Cubic approved at 9cc206f.
- The build phases 19:50, 20:24, 20:40, 21:27, 21:42 and 21:56 followed reviewer threads; no two sessions are recorded fixing the same finding. I did not read thread bodies.

### Communication

- `<task dir>/handoffs/` does not exist; handoffs live in `reports/`. Only the last (`5b8290b0...ingested.json`) was read: its note and `unverified_manual` AS11 match the PR package.
- Dropped/missed items: handoff `needs_human` for AS11 privacy scan carried through correctly. The recorded 09:07 verify handoffs were not compared one by one; unknown.

### Time

- Idle gaps: 09:56 to 19:20 (9.4 h, usage limit, recovery limit blocked); 22:42 to 01:23 (2.7 h, head-lag stall in technical review); 01:47 to 02:09 (22 min, product review and merge).
- Environment gates that stalled verify, all `infrastructure`: `uitest doctor` MISSING Accessibility and Screen Recording (06:49, notes item 6; cause: Hermes gateway started via `osascript`); Hermes usage limit (notes item 7). The operator note about the debug bundle and `SCRIBULAR_SKIP_LICENSE=1` appears in the verify commands (every verification record uses `SCRIBULAR_SKIP_LICENSE=1` and a debug build), so the license/trial gate did not stall verify. No license-gate `needs_human` was raised.
- Smooth handoffs: the 19:20 to 22:42 chain and the final 01:25 to 01:47 verify.

### Parallel implementation

- The spec recommends a PR split (PR1–PR3), not splitting one PR across agents. Implementation here was sequential by one build harness session at a time. No subagent use is recorded.

### PR hygiene

- `gh pr view 73`: exactly one comment (the product review package, `cwf:agent-reply`). No duplicate or repeated comments.
- The PR body lists evidence and ends with `Recording: <local path>` (a local file path, not a link; not at the top). The recording exists at `<task dir>/recordings/2026-11-29-...-happy-path.mp4` (three recordings were made, 11-28 twice and 11-29 once).

### Demo evidence

- Three happy-path demos were recorded (`demo_added` 19:44, 21:25, 22:42 on 11-28 and 01:47 on 11-29, 4 events). Recording content was not watched in this cleanup, so dead lead-in and gate content are **unknown**.

### Product review package

- Headings in the posted package: "What this PR does", "Test it yourself", "Recording". It does **not** use "Proof of success" or "Human Verification Needed", and has no mermaid journey diagram (grep for `mermaid` returned nothing). Proposed fix in change 9 below.

## Proposed changes

Targets are in the clauffice repo (`~/Projects/clauffice/workflows/coding/`) unless noted. None applied (automatic mode skips step 8).

From `cleanup-notes.md` (all eight items, in order):

1. **Hermes gateway cold start** (target: cwf Hermes adapter and `workflows/coding/adapters/hermes/README.md`). Before launching a Hermes phase, run `hermes gateway ensure` and wait for state ready. Document `hermes config set gateway.unmanaged_idle_exit_seconds 0`. Optionally `hermes gateway install`. Evidence: three simultaneous cold starts at 05:35–05:38 all failed with "Gateway starting: deadline"; warm gateway answers in 2–4 s.
2. **Hermes plugin symlink** (target: `cwf doctor`). Check `~/.hermes/plugins/cwf-hermes` resolves before a Hermes phase. Evidence: it pointed at the deleted `~/Projects/clauffice-hermes-harness`.
3. **Hermes auth differs from `codex_home`** (target: adapter README and a cwf warning). Document that `CWF_CODEX_HOME` picks skills/plugins, not the account; warn when the Hermes priority-0 account differs from the `codex_home` account. Evidence: bravo login lacked the default account; `codex-default` added by hand.
4. **Hermes CLI drops after ~30 min; orphaned agents keep writing** (targets: upstream Hermes report, cwf supervisor, `cwf doctor`). Report upstream that the client should match the server loopback ping policy (`hermes_cli/gateway_client.py:384`, server `web_server.py:1048-1074`); cwf cancels the gateway session before starting a recovery session; `cwf doctor` warns if the local `ping_interval=None` patch is missing (`hermes update` reverts it). Evidence: `client_disconnect(code=1011)` at 22:16:42 PST, `~/.hermes/logs/agent.log:2447-2448`; up to five agents wrote two checkouts.
5. **Recovery limit not reset on human resume** (target: `lib/cwf/supervisor.py:265`, `_recovery_limit_reached`). Count only recoveries after the latest transition into the current state. Evidence: blocked again 06:32:31Z after `cwf transition implementing`; workaround renamed events to `session_recovery_reset`.
6. **Hermes gateway lacks Accessibility and Screen Recording** (targets: supervisor or after-reboot runbook, `~/.claude/CLAUDE.md` after-reboot section). Start the gateway with `tmux new-window -t tmux-anchor 'hermes gateway run'` and do not let Hermes cold-start through `osascript` (`hermes_cli/gateway_launchd_runtime.py:7`). Evidence: both PR3 verify sessions blocked 22:37 and 22:49 on 2026-11-27; `needs_human` 06:49:40Z on 11-28.
7. **Hermes usage limits not recognised** (target: `lib/cwf/supervisor.py:126`, `_recover_usage_limit`). Detect Hermes 429s from the gateway log or CLI exit text, record a usage-limit wait until `resets_at`, auto-resume. Optional second Codex account in the credential pool. Evidence: 429 `usage_limit_reached` at 01:53 PST (`~/.hermes/logs/agent.log:8773-8790`); both tasks hit the recovery limit at 01:56, ~9 h idle.
8. **Task head lags the PR head, review never starts** (target: cwf supervisor/reviewer poll). (a) When the live PR head is a fast-forward of the task head on the task branch, reconcile automatically. (b) Otherwise send one `needs_human` naming the head mismatch. (c) Make the verify-phase reconcile go through the handoff report so the supervisor applies it. Evidence: verify pushed bfb776d and ran `cwf reconcile`, rejected as `stale_session_rejected`; task kept a1af2f3 for 2 h 40 min (14:42 to 17:22 PST); 30 reviewer polls returned "live PR head does not match task head"; the 15:16 PST `needs_human` text named the wrong cause (`needs_human` 23:16:02Z); fixed by manual `cwf reconcile` plus supervisor restart.

From this run's own evidence:

9. **Review package template** (target: `coding-task/templates/review-package.md`). Retitle the recording block "Proof of success" and require a mermaid user-journey diagram; rename "Test it yourself" to "Human Verification Needed" with numbered one-action steps, only for manual-only or unverifiable items. Evidence: posted package (comment 7249042004) has headings "What this PR does / Test it yourself / Recording", no mermaid.
10. **Background commands lose cwd** (target: Hermes adapter prompt or command wrapper). Require background commands to `cd` into the task clone or run with an explicit workdir. Evidence: `npm error ENOENT ... open '~/Projects/package.json'` in prompt-0003, 0010, 0012.
11. **Verify retries the same failing scenario** (target: `verify` skill). If a scenario fails at the same step on consecutive heads, require the verify handoff to state what changed or stop and report instead of another round. Evidence: AS11 failures at heads 1036349, e35199d, aa98554, 56f67cb, 0afa4ae (verification records 08:14, 08:30, 08:46, 09:07, 09:28).
12. **Project doc note** (target: scribular-tauri `tools/uitest/README.md`). Record that AS11 real-model overlap-ax asserts a fixture phrase the real transcript can vary from (step 45). Evidence: PR evidence list and `unverified_manual`.

## Items I could not assess

- Token use (no transcript usage in Hermes sessions), recording content, the `cargo audit` failure cause at 0afa4ae, and per-session handoff-to-session comparison were not examined. `auto-deploy.jsonl` does not exist; this is not a cwf self-task.

## Next part

`spec.part` is 3 and the spec's PR split ends at PR3. There is no PR4 for this spec, so no next-part command.
