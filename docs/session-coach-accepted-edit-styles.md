# Session Coach accepted-edit style updates (PR #73)

## What it does
- After a Session Coach revision is accepted, a safely reusable edit can offer **Update Style** or **Just This Note**, in the Coach and again in a popover after a successful **Copy Note** (`src/lib/components/SummaryPanel.svelte`, `stylePhase`, `copyOffer`). Both entry points are one offer: answering one closes the other.
- **Update Style** opens a preview (style name, whether a copy is created, the exact instruction lines), then needs a separate **Save Style** confirmation.
- Saving changes future notes only. A custom style is updated in place; a built-in style is copied to a custom style named `<name> — My version`, shown in the style menu and made active. The built-in, the accepted note, earlier sessions and the current session's style provenance are unchanged.
- Only a fixed set of phrasings produces an offer: shorter or longer, bullets (everywhere or in a known section), include a quote, no quotes. Other revisions can still be accepted but earn no offer. If any request in a chain is not on the list, the whole chain earns no offer.
- Undo, leaving the note, or leaving with an unanswered offer clears it; reopening shows none.

## How it works
- **Rule derivation** (`src-tauri/src/coach/session_style.rs`): `StyleRule::from_request` matches the lowercased request against an allowlist. Known section headings are Subjective, Objective, Assessment, Plan, Data, Intervention, Response, Follow-up (`known_heading`). `StyleRule::instruction` returns code-owned text, so no request text, quote, name or transcript content reaches the style. A trailing ` (e.g. ...)` example is dropped. The AS8 test is `as8_rules_never_echo_requests_or_accept_nonstructural_commands`.
- **Request chain** (`src-tauri/src/coach/session.rs`): each `Candidate` carries `style_rules: Option<Vec<StyleRule>>`, extended by `extend_style_rules` (keeps the last 11). It becomes `None` once an unsupported request is in the chain (`as8_mixed_candidate_chain_does_not_earn_a_style_offer`).
- **Accepted edit**: in `session_coach_accept`, the candidate becomes `AcceptedEdit` only if it has rules and a prompt id, and the saved summary, prompt id and model id match it, the previous summary equals the candidate's base, and redo is empty.
- **Commands** (registered in `src-tauri/src/lib.rs`; wrappers in `src/lib/api.ts`):
  - `session_coach_style_preview(accepted_edit_id)` reads the session's original prompt and calls `Store::session_style_change`. It returns `SessionCoachStylePreview { previewId, styleName, createsCopy, instructions }` (`src/lib/types/SessionCoachStylePreview.ts`), or `null` if nothing is offerable.
  - `session_coach_style_save(preview_id)` runs inside `Recorder::while_not_recording` and `JobQueue::while_real_idle`, then calls `Store::save_session_coach_style`.
  - `session_coach_style_discard(accepted_edit_id)` drops the offer.
- **Save transaction** (`src-tauri/src/store/prompts.rs`, `session_style_change`, `save_session_coach_style`): it checks that the session is still `done` with the same summary, previous summary, prompt id and model id, with no redo, and that the prompt row equals the preview snapshot. If not, it writes nothing and returns `None` (the UI asks for a fresh preview). A built-in is copied (`INSERT ... SELECT`, `starred = 1`) and made active; a custom style gets an `UPDATE` of `text`. The rules are appended after the marker `SESSION_RULES` ("Future-note format preferences ..."). The result must pass `checked_text` (`MAX_PROMPT_CHARS` = 8,000) or no offer is made. A busy queue, recording, or write failure returns an error and keeps the preview (`as9_style_save_keeps_preview_on_retryable_errors_only`).
- **Events**: none added; the UI reads the `PromptList` returned by the save.
- **Frontend**: `SummaryPanel.svelte` (`loadStyle`, `reviewStyle`, `saveStyle`, `dismissStyle`, `clearStyleOffer`), `SessionCoach.svelte`.
- **Related edits in the PR**: source listing timeout raised from 3 s to 10 s (`src-tauri/src/audio/system.rs`); on a virtual Mac, llama.cpp loads with zero GPU layers (`src-tauri/src/llm/llama.rs`, `model_params`; `is_virtual_mac` in `src-tauri/src/hardware.rs` reads `kern.hv_vmm_present`); uitest additions (`tools/uitest/Sources/`).

## Config and data
- No new table, column or migration. The style is stored in the existing `prompts` row (`text`; `starred` = show in style menu; `style_spec` copied from the built-in unchanged).
- Nothing about the offer or preview is persisted: one in-memory accepted edit and preview token in `SessionCoach`. Only the explicitly saved style persists.
- Limits: compiled style at most 8,000 characters (`MAX_PROMPT_CHARS`).
- No new dependencies.

## How to test
- Frontend: `npm run check` and `npm run test` (AS7 in `src/lib/components/summary-panel.test.ts`).
- Rust (AS8, AS9): `cargo test --locked --manifest-path src-tauri/Cargo.toml --features fake-engines --lib` (`coach/session_style.rs`, `coach/session.rs`, `store/prompts.rs` tests `as8_as9_session_style_save_is_future_only_and_derives_only_safe_rules` and `as9_session_style_save_rejects_stale_and_rolls_back_failed_activation`, `llm/llama.rs`).
- uitest harness: `swift test --package-path tools/uitest`.
- Native (AS11), run per `CLAUDE.md` "E2E / uitest" and `plans/2026-11-28-session-coach-pr3-as11.md`, with `SCRIBULAR_SKIP_LICENSE=1 SCRIBULAR_LLM_URL=` (forces on-device) and a debug app:
  - `tools/uitest/scenarios/session-coach-pr3-as11-literal-input.uitest` (shorter, quote, bullets; never accepts a candidate)
  - `tools/uitest/scenarios/session-coach-pr3-as11-overlap-ax.uitest` and `session-coach-pr3-as11-overlap.uitest` (start recording during a Coach job)
  - `tools/uitest/scenarios/session-coach-pr3-input-smoke.uitest` (text entry only, not AS11 evidence)
  - `bash tools/uitest/scripts/check-as11-privacy.sh <run-dir>/app.log note.txt transcript.txt requests.txt candidates.txt` (prints hit or no hit per canary file; exit 2 means incomplete evidence)

## Known limits
- Coverage is the allowlist in `session_style.rs`; paraphrases are not offered a style. Notes without a source style produce no offer.
- On a virtual Mac the model runs on the guest CPU (no Metal), so it is much slower than Metal on a physical Mac (`llama.rs`, `model_params`). Virtual-Mac runs are not a speed reference.
- AS11 is not complete. The privacy log and canary scan was not completed, and the `session-coach-pr3-as11-overlap-ax` scenario failed at step 45 on a fixture-phrase mismatch. This doc makes no privacy claim from native runs. Only the AS8 Rust tests show that request text cannot enter a style.
- AS7 is covered by vitest, and AS8 and AS9 by cargo tests; none of these exercise a real model.
