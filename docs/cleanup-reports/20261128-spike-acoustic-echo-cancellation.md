# Cleanup report: 20261128-spike-acoustic-echo-cancellation

## Summary

PR #77 (`spike/acoustic-echo-cancellation`) merged at `6bc481518c229986fc320b15083a13ae0bf4af00` (2026-11-29T19:05:53Z, head `8deabb5`). It is a **docs-only** spike (three `plans/2026-11-27-acoustic-echo-cancellation-spike-*.md` files); no app code changed. The VM has no speakers or mic, so AS2 ran on **simulated bleed** only: Sonora and aec3 both cut strict transcript duplicates from 34/39 to 0/39 at every tested delay hint. These numbers are simulated. AS1, AS3, AS4 and AS5 are **unverified** (AS4 and AS5 are manual-only); the host-Mac commands are in the PR's product package and the results note. Patrick's question at the end ("we only got docs?") reflects that the spec's output was always a decision note plus harness (kept under `<task dir>/spike/`), not a shipped feature. Automatic mode, step 8 skipped.

Run was long mostly because of human wait: blocked 05:48Z 11-28 to 03:18Z 11-29 (about 21.5 h) waiting for Patrick's physical-host test, then 11.7 h `product_review_ready` to merge.

## Metrics

| Metric | Value |
|---|---|
| Terminal state | merged, then cleanup |
| Active time | 9,563 s (2.66 h) |
| Waiting human | 119,465 s (33.2 h) |
| Waiting CI/reviewer | 6,320 s (1.76 h) |
| Review rounds / fix pushes | 2 rounds (`review.round`; report counter says 0) / 5 |
| Compactions / resumes | 0 / 0 |
| Premature stops / stop blocks / false-ready | 0 / 0 / 0 |
| Unverified manual items | 4 (AS1, AS3, AS4, AS5) |
| Demos | 1 happy-path, 12.9 s, head `8deabb5`, not stale |
| Phase settings | `~/.local/state/clauffice/workflows/phase-settings.json`; `phase_settings_drift`: none |
| Spec part | none |

### Sessions and models (from `session_start` events)

16 Hermes sessions: build `gpt-6.2-sol`, verify `gpt-6-luna`, review `gpt-6.2-sol`; cleanup session `sonnet` (Claude).
Tokens: unknown for all 16 Hermes sessions ("no transcript usage found" from `session_tokens.py`). Only the cleanup session is known: 132,416 tokens (cached 107,677, write 23,503, output 1,230 at the time of the first reading).

| Phase | Sessions | Wall time |
|---|---|---|
| build | 8 | 1.6, 1.7, 12.3, 8.5, 9.9, 11.6, 8.4 min (+ first two cold-start failures) |
| verify | 6 | 1295.6 (blocked wait), 13.1, 3.4, 51.3, 9.9, 7.9 min |
| review | 3 | 1.4, 1.8, 2.4 min |

Idle gaps: 94.3 min verify→review (reviewer-poll stall, below), 701.8 min review→cleanup (human wait for product review).

## Process review

**Value per agent session.**
- Sessions 1-2 (build, 05:37 and 05:45Z 11-28): zero value. Session 1 ended without a handoff on Hermes gateway cold start (`session_end ended_without_handoff: true`), session 2 only reported the VM blocker. Cleanup-notes item 1.
- The 11-28 verify session ended in `blocked` at 05:48Z, 24 s after start: correct, since the VM has no audio hardware.
- Verify at 03:57Z (3.4 min) stopped on the first App-audio failure; verify at 04:10Z (51 min) is where the app-audio smoke, picker recovery and AS2 evidence were produced. The three verify sessions between 03:35Z and 04:10Z each re-ran the signed debug build (`prompt-0003`, `prompt-0005`: exit 254 build runs), overlapping rather than reusing the same-head build artifact.
- Review round 1 (05:05Z, 1.4 min) turned 10 Cubic threads into a build session; the review session only relayed findings, which was cheap. Round 2 (07:02Z) found one more P3 (`8deabb5`). Same head was never reviewed twice by cwf.

**Communication.** Handoff `5b3e139...ingested.json` listed AS1/AS3/AS4/AS5 as unverified with reasons; the product package carried all four with commands. Dropped or weak items:
- The handoff note says the VM app-audio smoke "reported insufficient capture"; the product package says the recording is "VM debug launch to the Start recording screen, not a real capture". The feature's actual surface (echo cancellation) was not demonstrable, which is correct for a docs spike but the review package did not say so near the top.
- Patrick's first prompt (3 items: push branch to test, why Clauffice auto-deploy was not active, document the Hermes cold-start problem) is covered by cleanup-notes item 1; the auto-deploy answer is not in any file I could find (`prompt-0001.txt`). Unknown whether it was answered in the session.

**Time.**
- Stall A: 2026-11-29 05:28Z to 07:02Z (1 h 34 min). Task head stayed `26ffd95`, PR head was `399cdac` (a fast-forward); 18 reviewer polls said "live PR head does not match task head". Misleading `needs_human` at 05:51Z ("recorded ended, process still live; stop it with: kill 59263"), 05:53Z ("technical reviewer has not responded") and 06:03Z ("GitHub is unavailable"). `infrastructure`/`missing_capability` (cleanup-notes item 8).
- Stall B: 2026-11-28 05:35-05:48Z Hermes gateway cold start (item 1), then 21.5 h blocked on the VM hardware gate, which was a legitimate `product_uncertainty` decision (simulated bleed approved by Patrick 2026-11-28).
- Environment gates that stalled verify: (1) release license/trial lock (`Trial ended`; handled by the operator note, debug bundle with `SCRIBULAR_SKIP_LICENSE=1`); (2) no audio hardware in the VM; (3) first signed debug build failed with exit 254 in `prompt-0003` and `prompt-0005` (cause not recorded in the prompts; unknown); (4) `prompt-0009`: `swift run --package-path tools/uitest` failed with `chdir error ... ~/Projects/tools/uitest`, i.e. run from the wrong directory (`model_error`). Proposed doc note below.

**Parallel implementation.** Spec did not recommend splitting across agents; one agent per phase. Not applicable.

**PR hygiene.** One product-package comment (5,721 chars), no duplicates. The PR body starts with the Summary (no recording filename at the top). The comment names the recording by absolute path under a `~/.local/state/...` directory, which is a local path nobody else can open. Evidence files exist under `<task dir>/spike/`.

**Demo evidence.** The single 12.9 s recording is a VM debug launch up to the Start recording screen: it does not show echo cancellation, which no VM can capture, so it is dead weight for a reviewer; it is not an environment gate (license) demo, and it starts once the app is up. For a docs-only spike with no demonstrable surface the right artifact is a short transcript/metric table, not a recording.

**Product review package.** Headings are `What this PR does`, `Test it yourself`, `Recording`. Missing: a "Proof of success" title for the recording block, a mermaid user-journey diagram, and the "Human Verification Needed" section name. "Test it yourself" lists AS1 and AS3 (not manual-only; they need hardware the agent lacked, so they do belong) alongside AS4/AS5, but each item is a code block with commands rather than numbered one-action steps. Proposed fix in the template (below).

## Classified items

Prompts that are `[IMPORTANT: Background process ...]` task notifications (0002-0009) are filtered out of interventions.

| # | Item | Class | Evidence |
|---|---|---|---|
| 1 | Hermes build sessions ended without handoff on gateway cold start | `infrastructure` | events 05:39:03Z `ended_without_handoff`; cleanup-notes 1 |
| 2 | `transition:blocked` at 05:48Z, VM has no speakers/mic | `infrastructure` | event 05:48:05Z; spec asked for physical hardware |
| 3 | Patrick `prompt-0001` (push branch for host test, auto-deploy question, document cold start) | `product_uncertainty` | `logs/prompt-0001.txt` |
| 4 | Patrick resumed with physical-Mac result (`blocked`→`implementing`, 03:18Z 11-29) | `product_uncertainty` | event 03:18:08Z |
| 5 | Verify stopped on first App-audio fixture failure | `infrastructure` (VM audio) | event 04:00:44Z |
| 6 | Reconcile rejected; head lag stall 05:28-07:02Z | `missing_capability` | events 05:51-06:03Z `needs_human`; cleanup-notes 8 |
| 7 | `prompt-0009` ran `swift run --package-path tools/uitest` from the wrong directory | `model_error` | `logs/prompt-0009.txt` |
| 8 | Patrick `prompt-0010`: "what did this cwf process accomplish? ... we only got docs?" | `product_uncertainty` (expectation gap) | `logs/prompt-0010.txt` |
| 9 | Patrick `prompt-0011`: "build sonora" | `product_uncertainty` (new work request after PR merged) | `logs/prompt-0011.txt`; PR merged 19:05:53Z |
| 10 | Review package missing Proof of success / mermaid / Human Verification Needed | `bad_instruction` or `model_error` | PR #77 comment headings |

No compactions, premature stops, stop blocks or false-ready reports.

## Proposed changes

Target for items 1-8 is the clauffice cwf Hermes adapter/supervisor (`~/Projects/clauffice/workflows/coding`). Each repeats an item from `cleanup-notes.md`, in full.

1. **Hermes gateway cold start** (cleanup-notes 1). On 2026-11-28 05:35-05:38 UTC all three Scribular tasks (session-coach-p3, theme-p3, aec-spike) started Hermes build sessions at once with no gateway running. Each `hermes chat --oneshot` auto-started its own gateway (three `gateway run --idle-exit` processes) and exited with "Hermes couldn't start the model connection: Gateway starting: deadline. Your message was not sent." `~/.hermes/logs/errors.log` shows plugin 'basic' load timed out after 10 s and a source-update completion failure. Sessions ended without a handoff; the supervisor marked them `recover`. A warm gateway answers in 2-4 s. Applied by hand: `hermes gateway stop`, one `hermes gateway ensure`, `hermes config set gateway.unmanaged_idle_exit_seconds 0` (default 600 s idle exit would cold-start again between phases); backup `~/.hermes/config.yaml.bak-cwf-20261127214*`. **Proposed:** before launching a Hermes phase, cwf runs `hermes gateway ensure` and waits for state ready; document the idle-exit setting in `workflows/coding/adapters/hermes/README.md`; optionally install the gateway as a service (`hermes gateway install`).
2. **Hermes plugin symlink** (cleanup-notes 2). `~/.hermes/plugins/cwf-hermes` pointed at the deleted clone `~/Projects/clauffice-hermes-harness`; repointed to `~/Projects/clauffice/workflows/coding/adapters/hermes`. **Proposed:** cwf (or `cwf doctor`) checks the plugin target resolves before starting a Hermes phase.
3. **Hermes auth separate from `codex_home`** (cleanup-notes 3). `CWF_CODEX_HOME` only picks skills/plugins, not the account. The task asked for the default Codex account; Hermes only had the bravo login (whose refresh token was later found consumed by Codex CLI and dropped). Added `codex-default` via `hermes auth add openai-codex --no-browser --priority 0`. **Proposed:** document this in the adapter README and have cwf warn when the Hermes priority-0 account differs from the `codex_home` account.
4. **Hermes CLI drops after ~30 min; orphaned agents keep writing** (cleanup-notes 4; 2026-11-27 22:16). Both PR3 build clients closed at 22:16:42 PST with `client_disconnect(code=1011, reason=keepalive ping timeout)` (`~/.hermes/logs/agent.log:2447-2448`). One `session.resume` retry failed (`send_failed_after_response`, :2476); cwf logged `ended_without_handoff` and started recovery sessions, but the old gateway agents (83bdf903, dd1981bc) kept running with no client, up to five agents writing two checkouts. Session Coach hit the recovery limit and went to blocked. Cause: the CLI websocket (`hermes_cli/gateway_client.py:384`) uses the websockets defaults (ping every 20 s, 20 s timeout) while the gateway answers pings on a stalled agent event loop (`ws write slow (loop stalled >10.0s)`, :2457); the server already disables loopback pings (`web_server.py:1048-1074`). Local patch passes `ping_interval=None` for loopback URLs (original at `~/.hermes/gateway_client.py.orig-cwf-20261127`); **`hermes update` will revert it**. **Proposed:** report upstream that the client should match the server's loopback ping policy; cwf cancels the gateway session of an ended-without-handoff Hermes session before starting a recovery session; `cwf doctor` warns if the patch is missing.
5. **Recovery limit not reset on human resume** (cleanup-notes 5). `_recovery_limit_reached` (`lib/cwf/supervisor.py:265`) counts every `session_recovery` event for the state and head, across human resumes, so `cwf transition implementing` from blocked gets blocked again on the next tick (seen 06:32:31Z on both PR3 tasks). Workaround: renamed old events to `session_recovery_reset` (backups `events.jsonl.bak-20261127-recovery-reset`). **Proposed:** count only recoveries after the latest transition into the current state.
6. **Hermes gateway lacks macOS Accessibility/Screen Recording** (cleanup-notes 6). Tool commands run inside the gateway process, and `hermes gateway ensure` spawns it through `/usr/bin/osascript` (`hermes_cli/gateway_launchd_runtime.py:7`), so permissions are attributed to osascript and `uitest doctor` reports MISSING even when started from tmux-anchor; both PR3 verify sessions blocked at 22:37 and 22:49 on 2026-11-27. Applied: `hermes gateway run` in the foreground in the `tmux-anchor:hermes-gw` window (log `~/.hermes/logs/gw-run-anchor.log`), verified `uitest doctor` ok. **Proposed:** the supervisor (or after-reboot runbook) starts the gateway with `tmux new-window -t tmux-anchor 'hermes gateway run'`; cwf must not let Hermes cold-start its own gateway through osascript; note this in the CLAUDE.md after-reboot section.
7. **Hermes usage limits burn the recovery limit** (cleanup-notes 7). 2026-11-28 01:53 PST the codex-default account (Plus, 300-min window) returned HTTP 429 `usage_limit_reached` (`agent.log:8773-8790`); every new session died in seconds with "credential pool openai-codex: no available entries"; cwf treated them as crashes and both PR3 tasks hit the recovery limit at 01:56, about 9 h idle. `_recover_usage_limit` (`lib/cwf/supervisor.py:126`) only reads Codex tmux panes. **Proposed:** detect Hermes 429s (gateway log or CLI exit text), record a usage-limit wait until `resets_at` instead of a recovery, auto-resume at reset; optionally add a second Codex account to the Hermes credential pool.
8. **Task head lags PR head, review never starts** (cleanup-notes 8). Session Coach (PR #73) stalled 2026-11-28 14:42-17:22 PST (2 h 40 min, 30 polls "live PR head does not match task head"; verify's reconcile was rejected with `stale_session_rejected`; misleading `needs_human` at 15:16). Recurred here on PR #77: task head `26ffd95`, PR head `399cdac` (fast-forward), stalled 05:28-07:02 UTC (1 h 34 min, 18 polls); same fix, `cwf reconcile` plus supervisor restart, review started 07:02. **Proposed:** (a) supervisor auto-reconciles when the live PR head is a fast-forward of the task head on the task branch (the second occurrence argues for this); (b) otherwise send one `needs_human` naming the head mismatch; (c) route the verify-phase reconcile through the handoff report so the supervisor applies it.
9. **Review package template** (`coding-task/templates/review-package.md`). Title the recording block "Proof of success" with a mermaid user-journey diagram; rename "Test it yourself" to "Human Verification Needed" with numbered one-action steps; put the commands as a second block, not the instruction. Add a line: when the recording cannot show the feature's surface (docs-only, VM without hardware), say so at the top and drop the recording instead of attaching a launch-only demo. Use `<task dir>`-relative or attached links, not absolute `/Users/...` paths. Evidence: PR #77 comment headings above; demo 12.9 s launch-only.
10. **Project doc note for verify env gates** (Scribular `CLAUDE.md` or `tools/uitest/README.md`): `swift run --package-path tools/uitest` must be run from the repo root (`prompt-0009` ran it from `~/Projects` and failed with `chdir error`). Evidence: `logs/prompt-0009.txt`. A `watcher-config.json` `operator_note` already covers the license gate; keep it for the next run.
11. **Spike task hardware gate**: for a spike whose spec needs physical audio hardware, `cwf init` or the spec should declare "VM: simulated bleed allowed" up front. Here it cost a 21.5 h blocked wait (05:48Z 11-28 to 03:18Z 11-29). Evidence: events 05:48:05Z and 03:18:08Z.
12. **Product follow-up for Patrick** (not a skill change): `prompt-0011` "build sonora" arrived after the product review; the spike's recommendation (try Sonora first) needs a new task with its own spec. The results note says AEC must pass physical AS2 before any live integration (AS3).

Fixes apply to future runs only; this task kept the behaviour it started with.
