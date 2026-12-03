# Cleanup report: 20261128-feat-theme-p3

## Summary

Merged. PR 74 (`feat/theme p3`, branch `feat/theme-p3`) merged 2026-11-29T01:17:03Z as `66021185f190d6531331f2cf4a21a59187c09a68`. It delivers theme PR3 (AS9–AS12): Appearance pane live updates, picture import/drop, failed-save rollback, missing-picture fallback, read-only Appearance. The spec (`plans/2026-11-16-theme-spec.md`) lists PR3 as its last part, so there is no next-part command.

The run needed 13 fix pushes and 39 sessions (all Hermes build/verify/review, plus this cleanup). The main losses were not product problems: most waiting and recovery traced to Hermes harness issues (cleanup-notes.md items 1–7), a recurring wrong working directory in Hermes background commands, and missing macOS permissions. The feature itself passed Cubic ("All reported issues were addressed", two summaries) with 0 review rounds.

## Metrics

| Metric | Value |
|---|---|
| Terminal state | merged (task state `cleanup`) |
| Active time | 23,637 s (6.6 h) |
| Waiting on human | 46,704 s (13.0 h) |
| Waiting on CI | 858 s (14 min) |
| Review rounds | 0 |
| Fix pushes | 13 |
| Compactions | 0 |
| Resumes | 1 |
| Premature stops / stop blocks / false ready | 0 / 0 / 0 |
| Interventions | 17 (1 human message, 4 transitions, rest task-notification prompts) |
| session_recovery events | 3 (after 3 `session_recovery_reset`); 2 recovery-limit blocks (events 22, 176) |
| Demos | 1 happy-path, 0 stale; 2 files in `recordings/` |
| Unverified manual items | 0 |

Phase settings file: `~/.local/state/clauffice/workflows/phase-settings.json`. No `phase_settings_drift` event in events.jsonl.

Sessions and models: build `gpt-6.2-sol`, verify `gpt-6-luna`, review `gpt-6.2-sol` (all Hermes), cleanup `sonnet` (Claude).

## Process review

**Value per agent session.** Build/verify alternated 13 times. Many verify sessions mostly rebuilt the debug bundle and re-ran same-head checks (final handoff: "Same-head frontend/npm/swift passes reused from build", event 424), which is good. Overlap: the 563 min build→build gap (09:56→19:20) was a human/limit wait, not work. Three build sessions of under 1 min (09:55–09:56) were recovery loops that ended in the recovery-limit block (event 176). Three review sessions (21:57, 22:38, 23:12) lasted 1.8–3.2 min each; two came after the head changed, so none re-reviewed the same head.

**Communication.** Hermes verify sessions repeatedly got task-notification prompts reporting `npm error ... ~/Projects/package.json` ENOENT (prompts 0002, 0003, 0009, 0012, 0013, 0015), meaning background commands ran from the wrong directory (not the clone) and were retried. No `handoffs/*.md` directory exists in the task dir; handoff JSON lives in `reports/`. I compared only the final handoff (event 424) with the review/PR body: its verified counts match the PR evidence list. Dropped items: none found. Earlier handoffs were not read item by item.

**Time.** Longest idle gaps: 563.5 min (build→build, wait/limit), 123.9 min (review→cleanup, awaiting product review and merge), 91.0 min (verify→verify). Longest sessions: verify 36.2 min (20:49), 29.5 min (22:42), 28.3 min (19:57). Environment gates that stalled verify, all `infrastructure`: (1) `uitest doctor` MISSING Accessibility and Screen Recording (needs_human event 38, 06:37Z), caused by the Hermes gateway not running inside tmux-anchor (cleanup-notes item 6). (2) Hermes usage limit 429 (item 7). (3) Release-build license/trial gate: handled by the operator note (debug bundle with `SCRIBULAR_SKIP_LICENSE=1`); no verify stall from it in this run. Proposed: record the debug-bundle recipe permanently as a `watcher-config.json` `operator_note` for Scribular (see Proposed changes).

**Tokens.** `session_tokens.py`: only the cleanup session has usage (79,173 tokens: cached 62,756, output 477). The 38 Hermes sessions report no transcript usage: unknown. Do not estimate.

**Parallel implementation.** The spec's PR split is by PR, not by agent; no agent-level parallelism was recommended. Not applicable.

**PR hygiene.** PR 74 has two Cubic summaries (one per push; different head SHAs, not duplicates) and one product-review comment from the agent. No duplicated body. The review package at head `be51695` was current. Evidence paths in the comment point at the task dir, not repo files.

**Demo evidence.** One happy-path recording (AS10). The package says the recording is current-head, but a second file (`...theme-pr3-as10-appearance-happy-path-e5cf8469.mp4`) is from an earlier head. The first-seconds lead-in was not measured here (video not opened). Unknown: whether it shows an environment gate.

**Product review package.** The comment uses the title "Recording", not "Proof of success", and has no mermaid user-journey diagram. Its "Test it yourself" section says "None." and should be named "Human Verification Needed". Fix proposed below.

## Classified items

| # | Item | Class | Evidence |
|---|---|---|---|
| 1 | Task blocked, recovery limit reached on first PR3 attempt | `bad_instruction` (cwf supervisor bug) | event 22; cleanup-notes item 5 |
| 2 | Needs human: Accessibility/Screen Recording missing | `infrastructure` | event 38; cleanup-notes item 6 |
| 3 | Human "now blocked?" message | `missing_capability` (no visible status after Hermes disconnect) | prompt-0001.txt; cleanup-notes item 4 |
| 4 | Recovery limit again at head 371e50b | `infrastructure` (Hermes gateway/usage) | events 170, 173, 176 |
| 5 | Wrong cwd in Hermes background commands (npm ENOENT at `~/Projects/package.json`) | `model_error` | prompt-0002/0003/0009/0012/0013/0015 |
| 6 | Reviewer network errors | `infrastructure` | events 320, 322 |
| 7 | `stale_session_rejected` x3 on handoff/reconcile | `infrastructure` (disconnected Hermes sessions kept writing) | events 17, 18, 424; cleanup-notes item 4 |
| 8 | Product review package misses "Proof of success"/mermaid/"Human Verification Needed" | `bad_instruction` | PR 74 comment |
| 9 | Remaining task-notification prompts (about 11 of 17 interventions) | filtered, not classified | prompt-00NN.txt |

I did not read the transcript around each intervention, so classifications 3 and 5 rest on prompt logs and events, not transcripts.

## Proposed changes

Targets are in the clauffice repo under `workflows/coding/`. Items from cleanup-notes.md are carried over verbatim in intent; evidence is in that file.

1. **Hermes gateway cold start** (notes item 1). Target: cwf Hermes adapter (`adapters/hermes/`). Before launching a Hermes phase run `hermes gateway ensure` and wait for ready; document `gateway.unmanaged_idle_exit_seconds 0` in `adapters/hermes/README.md`; optionally `hermes gateway install`. Evidence: 2026-11-28 05:35–05:38 UTC three simultaneous cold starts, "Gateway starting: deadline"; sessions ended without handoff and went to `recover`.
2. **Plugin symlink check** (item 2). Target: `cwf doctor` and Hermes adapter. Verify `~/.hermes/plugins/cwf-hermes` resolves before a phase. Evidence: it pointed at deleted `~/Projects/clauffice-hermes-harness`.
3. **Hermes auth vs `codex_home`** (item 3). Target: `adapters/hermes/README.md` and cwf start check. Document that `CWF_CODEX_HOME` does not choose the account; warn when Hermes priority-0 account differs from the `codex_home` account. Evidence: only the bravo login was available; `codex-default` added via `hermes auth add openai-codex --no-browser --priority 0`.
4. **Hermes CLI drops after about 30 min; orphan agents keep writing** (item 4). Targets: (a) upstream bug report: the client should match the server's loopback ping policy (`hermes_cli/gateway_client.py:384` vs `web_server.py:1048-1074`); (b) cwf: on `ended_without_handoff` for Hermes, cancel the gateway session before a recovery session starts; (c) `cwf doctor`: warn if the `gateway_client.py` patch (backup `~/.hermes/gateway_client.py.orig-cwf-20261127`) is missing, since `hermes update` reverts it. Evidence: `~/.hermes/logs/agent.log:2447-2448, 2457, 2476`; up to five agents wrote two checkouts.
5. **Recovery limit not reset on human resume** (item 5). Target: `lib/cwf/supervisor.py:265` `_recovery_limit_reached`. Count only `session_recovery` events after the latest transition into the current state. Evidence: re-blocked at 06:32:31Z on both PR3 tasks; this task's events 3 `session_recovery_reset` edits.
6. **Hermes gateway lacks Accessibility/Screen Recording** (item 6). Targets: cwf supervisor / after-reboot runbook in CLAUDE.md. Start with `tmux new-window -t tmux-anchor 'hermes gateway run'`; do not let Hermes cold-start its gateway via osascript (`hermes_cli/gateway_launchd_runtime.py:7`). Evidence: `uitest doctor` MISSING, verify blocked at 22:37 and 22:49 on 2026-11-27; fixed by foreground run in `tmux-anchor:hermes-gw` (`~/.hermes/logs/gw-run-anchor.log`).
7. **Hermes usage limits not recognised** (item 7). Target: `lib/cwf/supervisor.py:126` `_recover_usage_limit`. Detect Hermes 429 `usage_limit_reached` (gateway log or CLI exit text), record a usage-limit wait until `resets_at`, and auto-resume. Optionally add a second Codex account to the credential pool. Evidence: `~/.hermes/logs/agent.log:8773-8790`; both PR3 tasks hit the recovery limit at 01:56 and sat idle about 9 hours.
8. **Review package template.** Target: `coding-task/templates/review-package.md`. Title the recording block "Proof of success" with a mermaid user-journey diagram; rename "Test it yourself" to "Human Verification Needed", numbered one-action steps, only for items needing a human. Evidence: PR 74 comment.
9. **Hermes working directory.** Target: Hermes adapter phase prompt/launch. Start the Hermes session with cwd set to the task clone, and state it in the prompt. Evidence: six prompts with npm ENOENT at `~/Projects/package.json`.
10. **Scribular operator note.** Target: Scribular `watcher-config.json` template/`operator_note`. Keep the debug-bundle + `SCRIBULAR_SKIP_LICENSE=1` recipe so future runs skip the license/trial gate.

Not applied: step 8 skipped (automatic mode); nothing in clauffice was edited.

## Unknowns

- Per-session token usage for the 38 Hermes sessions.
- Transcripts around interventions (not read).
- Demo lead-in length (video not opened).
