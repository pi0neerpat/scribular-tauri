# Cleanup report: ui-polish-w5a (W5a Note Styles and coach intake)

## Summary

- **Outcome: merged.** PR #92 (`feat/ui-polish-w5a`) merged at `7a31fe1ff63563e7046bfc46832d79558850d8cb` on 2026-12-05 04:34:57Z; final reviewed head `e229d4c`. Cubic approved that head with no open findings; AS1–AS3 had current-head evidence; no manual-only scenarios, nothing unverified.
- The run was clean on supervision: 0 premature stops, 0 stop blocks, 0 false-ready reports, 0 resumes, and the only two "interventions" are supervisor-generated usage-limit prompts (infrastructure).
- The cost was in repetition and waiting: four verify sessions (three of them re-ran a full sweep after small changes), three Codex usage-limit hits (~50 min of lost/restarted verify time plus a 15 h 50 m first build wall time), and a 4 h wait for the human merge.
- Proposed changes (none applied, automatic mode): P1 scope verify to scenario-only deltas, P2 preserve all spec scenarios in the repo, P3 check the `review_rounds`/`fix_pushes` metrics, P4 operator note for usage-limit fallback.
- Spec: `plans/ui-polish/w5a-note-styles-coach-intake.md` (untracked in the clone all run; copy saved as `<task dir>/spec-w5a-note-styles-coach-intake.md`). No `spec.part`; W5b is a separate task and not a next part of this one.

## Metrics (`cwf report --json`, `cwf status --json`)

| Metric | Value |
|---|---|
| Terminal state at report | `cleanup` (PR merged; transitions to `done` in this session) |
| Merge commit | `7a31fe1ff63563e7046bfc46832d79558850d8cb` |
| Active time | 65 205 s (18 h 07 m) |
| Waiting on human | 14 408 s (4 h 00 m) |
| Waiting on CI | 1 113 s (18.6 min) |
| Compactions / resumes | 2 / 0 |
| Review rounds / fix pushes (report) | 0 / 5 (status shows `review.round` 2, `counters.fix_pushes` 0: see P3) |
| Interventions | 2 (both automatic, see below) |
| Premature stops / stop blocks / superseded stops | 0 / 0 / 0 |
| False ready | none |
| Unverified manual scenarios | 0 |
| Demos | 1 registered (happy-path, AS2, 94.8 s, head `e229d4c`, current) |
| `phase_settings` | `~/.local/state/clauffice/workflows/phase-settings.json`; `phase_settings_drift`: `[]` (no drift event) |
| Cubic findings | round 1: 6 P2 threads at `94b16dd`; round 2: 2 P2 at `3d0e34d`; approved at `e229d4c` |

### Tokens (`tokens_by_phase`; cached input is included in input)

| Phase | Input | Cached input | Output |
|---|---|---|---|
| build | 31 497 210 | 31 006 336 | 91 517 |
| verify | 2 809 343 | 2 693 632 | 11 340 |
| review | 287 060 | 241 024 | 2 595 |
| cleanup (at report time) | 37 080 | 25 374 | 390 |

`sessions_without_usage` = 8: those sessions' counts are **unknown** and not in the totals.

### Models

`cwf report` lists `gpt-6.1-terra` ×6 and `sonnet` ×1. The events record `gpt-6.1-terra` on all four verify `session_start`s and `sonnet` on cleanup. The build and review `session_start` events carry no model field, so their model is **unknown** from the log (the manager note says build/verify ran under Codex homes; the codex-bravo home hit its usage limit and verify fell back to `~/.codex`).

## Sessions and time (`events.jsonl`)

| Session | Start → end (UTC) | Wall | Notes |
|---|---|---|---|
| build 1 | 12-04 06:30:43 → 22:21:06 | 15 h 50 m | compactions 06:41 and 21:52; usage limit 21:34 (resumed immediately) |
| verify 1 | 22:21:07 → 22:53:43 | 32 m | usage limit at 22:22; idle until fallback restart |
| verify 1 (restart on fallback home) | 22:53:43 → 22:57:21 | 4 m | full sweep + demo at `94b16dd` |
| review 1 | 23:00:44 → 23:02:32 | 2 m | 6 Cubic threads handed to build |
| build 2 | 23:06:07 → 23:24:36 | 18 m | fixed all 6 → `3d0e34d` |
| verify 2 | 23:24:44 → 23:32:35 | 8 m | |
| review 2 | 23:39:59 → 23:42:20 | 2 m | 2 more Cubic findings |
| build 3 | 23:42:24 → 23:48:05 | 6 m | `fd3213e` |
| verify 3 | 23:48:14 → 23:56:45 | 8.5 m | full sweep again |
| build 4 | 23:56:45 → 00:03:02 | 6 m | `e229d4c` (tracked unavailable-state scenario) |
| verify 4 | 00:03:12 → 00:31:47 | 28.5 m | usage limit 00:13:59; fallback restart 00:20:52 |
| review 3 | 00:33:31 → 00:35:18 | 2 m | Cubic approve; package posted 00:35:21 |
| merge wait | 00:35:24 → 04:35:26 | 4 h 00 m | human |
| cleanup | 04:35:58 → | | this session |

Idle gaps between sessions were small (3.5 m review→build; seconds elsewhere). Smooth handoffs: build 2→verify 2, build 3→verify 3, verify 4→review 3. Stalls: the three usage-limit events below.

### Environment gates that stalled the run (all `infrastructure`)

1. 12-04 21:34:55 `session_usage_limit` (build): codex usage limit; the event said "auto-resume after 02:09" but `session_usage_resume` fired in the same second (prompt-0001: "Usage limit reset."). Why the reset time and resume disagree is **unknown** (likely a timezone-formatting mismatch; not verified).
2. 12-04 22:22:41 `session_usage_limit` (verify 1): "auto-resume after 16:19"; verify sat idle for 31 m until `session_usage_fallback` at 22:53:43 selected another home.
3. 12-05 00:13:59 `session_usage_limit` (verify 4): "after 19:23"; manager first got `manager_report_rejected usage_limit_still_active` (00:14:13), then fallback at 00:20:43 and a manager report at 00:22:06 (`codex_home` + `usage_limit_fallback_codex_home` set to `~/.codex`).
4. verify 3 handoff (`fedf719…`): a system audio permission prompt stole focus and failed the recording run once; AS3 appearance also failed once in verify 4 for the same cause and passed on retry (72/72). OS permission gate, classified `infrastructure`.

## Classified items

| # | Item | Class | Evidence |
|---|---|---|---|
| 1 | Intervention 1, 12-04 21:34:56 | `infrastructure` (automatic prompt, not human) | `logs/prompt-0001.txt`: "Usage limit reset. Continue the current phase from where you left off." |
| 2 | Intervention 2, 12-05 00:14:04 | `infrastructure` (automatic prompt, not human) | `logs/prompt-0002.txt`: "needs_human: codex usage limit hit; auto-resume after 19:23" |
| 3 | Transitions at 06:30:00/06:30:06 (`blocked`, then `implementing`) | operator launch, not a failure; not classified | events: "Operator requested launch of this registered task" |
| 4 | System-audio prompt stole focus in verify (twice) | `infrastructure` | handoffs `fedf719…`, `d732355…` |
| 5 | Premature stops / false ready | none occurred | `cwf report`: `premature_stops` 0, `false_ready` [] |

## Process review

**Value per agent session.**
- build 1 delivered the whole feature (`94b16dd`), verify 1/2 produced the evidence, the three review sessions (2 min each) were cheap and each yielded or cleared real Cubic findings. Net useful.
- Repeated work: verify 3 (`fd3213e`) re-ran the entire sweep although the change only touched two scenario scripts. Its handoff says "all reruns were required because delta had no suite paths and no same-head pass" (`fedf719…`). Verify 4 repeated a full delta after a build that added only one scenario file (`e229d4c`; build handoff `cac0360…`), and its evidence still reran AS1, AS2 (60 steps), AS3 (72 steps). Same-head passes the build session recorded for the four w5a scripts were reused, but not for AS1–AS3. See P1.
- No two sessions fixed the same finding; each Cubic finding was fixed once.

**Communication (handoff vs next session).**
- Build→verify handoffs named the right first action (`cwf delta`, replacement scripts) and verify followed them. No dropped Cubic finding, no dropped user instruction.
- Dropped/lingering item: the approved spec stayed untracked in the clone through four build handoffs ("The approved spec remains untracked", `35ae61b…`), so it was never committed; I preserved it in the task directory during cleanup.
- The final handoff (`a6b99002…`, "First action for supervisor: post the attached product review package") was acted on: package posted at 00:35:21.

**Time.** 18 h active, dominated by build 1 (15 h 50 m wall including a usage-limit wait; the per-segment split between work and waiting is unknown). Verify wall time was mostly usage-limit stall (≈ 31 m + ≈ 7 m) plus full-sweep reruns (P1).

**Tokens.** Build 31.5 M input (98% cached), verify 2.8 M, review 0.29 M; build is >90% of tokens. 8 sessions have unknown usage.

**Parallel implementation.** The spec does not recommend splitting across agents; one build agent per round did the work. Nothing to check.

**PR hygiene (`gh pr view 92 --comments`).**
- 1 comment only (the product review at 00:35:21Z); no duplicate or repeated comments; no stale review package (`package_stale: false`, `package_head` = `e229d4c`).
- PR body: starts with the summary sentence; the `Recording:` path is last (not at the top); verification is in a collapsed block. The recording path is a local task-dir path.
- Evidence files exist: copied to `<task dir>/evidence/` (evidence.txt, per-AS logs, demo.log, review package, screenshot); recording at `<task dir>/recordings/2026-12-05-w5a-note-styles-coach-intake-happy-path.mp4` (sha256 `8c5bf0f5…e90d`, matches the registered demo). An older recording `2026-12-04-…` for head `94b16dd` is stale and not referenced.

**Demo evidence.** One happy-path demo for AS2, 94.8 s, 60 steps, paced at 2 s, captured the feature surface, not a permission prompt. The earlier (12-04) recording was superseded after the Cubic fixes, as the new head required. Dead lead-in before the app window was not measured in this session (**unknown**). A first demo attempt on `fedf719` failed on a system-audio prompt screenshot (`fedf719…`), item 4.

**Product review package audit** (`product-review-e229d4c.md` against `coding-task/templates/review-package.md`): sections present and in order (What this PR does, Human Verification Needed = `None.`, Proof of success with a Mermaid flowchart from the recorded steps followed by `Recording: <path>`, collapsed Evidence). No agent-verified checks listed as human checks and no merge decisions beyond the `Your action: Merge` line. No defects found.

## Proposed changes (automatic mode: not applied)

**P1: scope verify to scenario-only deltas.**
- Target: `workflows/coding/skills/verify` (and `cwf delta` mapping in `workflows/coding/`).
- Change: when `cwf delta` shows only `tools/uitest/scenarios/*.uitest` changes, rerun only the scenarios whose files changed (plus the replaced-from scenarios) and reuse same-head passes for builds/unit suites; do not repeat AS1–AS3 and the demo unless a source file changed.
- Evidence: `fedf719…` ("all reruns were required because delta had no suite paths and no same-head pass"); verify 3 (8.5 m) and verify 4 (28.5 m) followed build 3 (`fd3213e`, two scenario scripts) and build 4 (`e229d4c`, one scenario script); `3d0e34d`→`fd3213e`→`e229d4c` diff stats.

**P2: keep every spec scenario in the repo.**
- Target: `workflows/coding/skills/build` (scenario placement) or `coding-task` skill.
- Change: scenarios written for AS1, AS2 example/recording and AS3 should be committed under `tools/uitest/scenarios/` like the four `w5a-*` ones, or the review package should state they live only in the task directory.
- Evidence: `<task dir>/scenarios/` holds `as1-style-picker`, `as2-example`, `as2-recording`, `as3-appearance`, `as11-note-style-default`, `note-style-coach`, `as2-unavailable`; only the four `w5a-*` scripts exist in `tools/uitest/scenarios/` at `e229d4c`. The PR's AS1, AS3 and demo evidence therefore cannot be re-run from the merged repo.

**P3: check `cwf report` counters.**
- Target: `workflows/coding/` report generation.
- Change: reconcile `review_rounds` and `fix_pushes`.
- Evidence: `cwf report --json` says `review_rounds` 0 and `fix_pushes` 5; `cwf status --json` says `review.round` 2 and `counters.fix_pushes` 0, while two Cubic rounds (6 + 2 findings) were fixed. Cause unverified.

**P4: usage-limit fallback note.**
- Target: `watcher-config.json` `operator_note` (or `docs/` note for this repo's cwf runs).
- Change: set `usage_limit_fallback_codex_home` at task init when codex-bravo is the primary home.
- Evidence: usage limit hits at 21:34, 22:22, 00:13; the fallback home was only set after the second and third (events `session_usage_fallback`, `manager_report`); verify 1 idled 31 m before fallback.

## Applied changes

None (automatic mode skips step 8).
