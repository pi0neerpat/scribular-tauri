# Unrestricted LLM Chat for Session Coach & Note Style Coach — Tauri spec
Status: approved by Patrick 2026-12-08; Date: 2026-12-08

## Summary
- **What:** Remove the hardcoded `"I can change length, quotes and sections."` refusal gates from both Session Coach (`sc-14`) and Note Style Coach (`10-cant-do`), routing all user requests to the on-device LLM chat.
- **Why:** Clinicians naturally ask for tone, formatting, phrasing, or clarifying questions (e.g., `"sound warmer"`, `"use plain English"`, `"summarize risk clearly"`, or questions about the note/style) and should get intelligent edits or grounded conversational replies instead of a canned keyword rejection.
- **User-visible change:**
  - **Removed:** Hardcoded keyword allowlist in Session Coach (`sc-14`) and deterministic `Unsupported` rejection in Note Style Coach (`10-cant-do`).
  - **Changed:** Session Coach handles arbitrary edit requests and conversational questions via the on-device LLM while still declining ungrounded clinical additions (e.g. diagnoses not in the transcript) conversationally; Note Style Coach routes non-shortcut requests to the on-device LLM to either reply conversationally or update style instructions and regenerate a practice note for review.
- **Size / risk:** M–L (about 2–3 days). Main risk is small on-device model (Gemma 4 E2B) format drift when choosing between conversational reply vs note/style edit, or hallucinating ungrounded facts when the old verbatim-span check is relaxed.
- **Needs from Patrick:** Confirm the 4 defaults below (Session Coach dual-mode grounding relaxation, Note Style Coach `custom_instructions` persistence on `StyleSpec`, retiring `sc-14`/`10-cant-do` refusal checks, and Note Style Coach `"Thinking…"` progress state without adding a Stop button).

## User workflow
```mermaid
flowchart LR
  A[User sends any prompt in Coach] --> B{Coach type?}
  B -- Session Coach --> C[Fast-path section edit or On-device LLM]:::changed
  C -- Note revision --> D[Show Changes / Before / After]
  C -- Question / ungrounded ask --> E[Show conversational LLM reply]:::new
  B -- Note Style Coach --> F[Fast-path chip or On-device LLM]:::changed
  F -- Style update --> G[Update StyleSpec & write practice note]:::changed --> D
  F -- Question / advice --> E
  classDef new fill:#d4f4dd,stroke:#2d8a4e
  classDef changed fill:#fff3c4,stroke:#b58900
```
**UX impact:**
- Every prompt in both Session Coach and Note Style Coach produces a real response — never a canned `"I can change length, quotes and sections."` wall.
- Structured shortcuts (`Shorter`, `One sentence per section`, `Shorten Plan`) remain instant/fast; open-ended requests (`"sound warmer"`, `"avoid jargon"`, `"did the client mention sleep?"`) use the on-device LLM with a `"Thinking…"` / preparing indicator.
- Clinical grounding and PHI privacy boundaries remain enforced: Session Coach will not invent facts or leak client text into saved styles, and Note Style Coach keeps its grounding rules locked at the top of every compiled prompt.

---

## Intent (why users need it; who)
Clinicians using Session Coach on a finished session note or Note Style Coach while designing a note style expect a real coaching chat, not a rigid keyword filter. Patrick explicitly flagged `sc-14 "Unsupported request"` as `"not a thing — the functionality needs to handle all user requests via llm chat"` and confirmed removing the equivalent `10-cant-do` (`Interpretation::Unsupported`) gate in Note Style Coach as well (`plans/ui-polish/2026-12-08-remaining-feedback.md` §1.1).

## Tauri state today (what exists, what is missing, with file refs)
- **Session Coach (`src-tauri/src/coach/session.rs`):**
  - Line 23: `const UNSUPPORTED = "I can change length, quotes and sections. Ask for one of those changes."`
  - Lines 312–331, 384–395: `fn supported(request: &str)` uses a 13-word keyword allowlist and short-circuits all other prompts with `SessionCoachOutcome::Reply { message: UNSUPPORTED }` without calling the LLM.
  - Lines 34–36: `SessionCoachOutcome::Reply { message: &'static str }` cannot carry dynamic LLM text (`src/lib/types/SessionCoachOutcome.ts` already types `message: string`).
  - Lines 149–160, 423–426: Prompt only accepts a full edited note terminated by `<<END_OF_NOTE>>`; `grounded()` rejects any output whose sentences do not verbatim-match substrings of `note` or `transcript`, causing valid tone/rephrasing edits to fail; line 471 collapses all runtime errors into generic `FAILED`.
  - `src-tauri/src/coach/session_style.rs`: `StyleRule` allowlist (`Shorter`, `Longer`, `Bullets`, `Quote`, `NoQuotes`) safely prevents client PHI from leaking into saved styles.
  - `src/lib/components/SessionCoach.svelte:92-101`: Already handles `outcome.kind === 'candidate'` vs `outcome.kind === 'reply'` cleanly with no hardcoded refusal copy.
  - `src/preview/fixtures.ts:10`, `PreviewHost.svelte:63-68`, `mock-api.ts:353-354`, `tools/visual-loop/screens.json:84-92`, `tools/uitest/scenarios/session-coach-w6.uitest:15-19`: Assert the old `UNSUPPORTED` string on `sc-14`.
- **Note Style Coach (`src-tauri/src/coach/{interpret,commands,spec,mod}.rs` & `NoteStyleCoach.svelte`):**
  - `interpret.rs:216-406` & `commands.rs:267-293`: `coach_interpret` is synchronous and 100% deterministic; anything outside `Patch::{Length, Quotes, Emphasis, Section}` or vague-word clarification returns `Interpretation::Unsupported` → `CoachReply::Unsupported { suggestions }`.
  - `spec.rs:11-31`: `StyleSpec` has `#[serde(rename_all = "camelCase", deny_unknown_fields)]` with only structured fields (no field for free-form tone/formatting instructions).
  - `jobs/queue.rs`: Single worker thread holds the loaded `Arc<dyn Summarizer>` (Gemma 4 E2B via `llama_cpp_2`) and already runs `PracticeJob` and `SessionCoachJob` with shared busy/cancel/recording-gate handling.
  - `NoteStyleCoach.svelte:274-277`: Hardcodes `'I can change length, quotes and sections. Try one of these.'` on `received.kind === 'unsupported'`.
  - `tools/uitest/scenarios/w5b-note-style-coach.uitest:62-66` and `note-style-coach.svelte.test.ts:231-251`: Assert the old `10-cant-do` / `unsupported` refusal on `"sound warmer"`.

**Missing:** Unrestricted LLM routing and dual-mode (edit vs reply) handling for Session Coach, LLM-backed async interpretation + `custom_instructions` storage on `StyleSpec` for Note Style Coach, distinct error surfacing, and updated tests/previews/scenarios.

## Goals / Non-goals / Anti-goals
**Goals:**
- Route all Session Coach prompts (beyond existing deterministic section fast-paths) to the on-device LLM, supporting both revised-note proposals and conversational replies.
- Route all Note Style Coach prompts not handled by deterministic structured patches to the on-device LLM via the existing `JobQueue`, supporting both style updates (chaining into practice note generation) and conversational replies.
- Persist free-form style instructions cleanly inside `StyleSpec` (`custom_instructions`) so saved coached styles retain edits like `"use a warm, supportive tone"` or `"use bullet points"`.
- Preserve clinical grounding, privacy (no transcript/prompt content in logs; no PHI carried from Session Coach into saved styles), and existing cancellation/availability rules.

**Non-goals:**
- Multi-turn long-term conversation memory persisted across app restarts (keep in-session chat history bounded to the active draft/turn context).
- Cloud/external LLM providers or new local model downloads (reuse the existing on-device Gemma 4 E2B `Summarizer`).
- Visual layout/copy polish unrelated to removing the `Unsupported` paths (owned by PR 1).

**Anti-goals:**
- Never log user prompts, note text, transcript text, or LLM replies to diagnostics logs.
- Never allow Note Style Coach `custom_instructions` to override or bypass `GROUNDING` rules in `spec::compile()`.
- Never carry unrestricted Session Coach prompt text into saved Note Styles (`session_style.rs` `StyleRule` allowlist stays intact).
- Never disguise a model load/context/generation error as an "unsupported request" message.

## Requirements

### Session Coach (`session.rs`)
- **R1** Remove `const UNSUPPORTED` and `fn supported(request: &str)` from `src-tauri/src/coach/session.rs`. Every valid non-empty user request passes into the Session Coach pipeline (retaining existing targeted `SectionEdit` fast-paths when unambiguously matched).
- **R2** Change `SessionCoachOutcome::Reply { message: &'static str }` to `SessionCoachOutcome::Reply { message: String }` so dynamic LLM replies cross IPC cleanly (matching existing TS `message: string`).
- **R3** Prompt the on-device LLM with a clear dual-mode protocol (e.g., `MODE: EDIT` followed by the revised note + `<<END_OF_NOTE>>`, or `MODE: REPLY` followed by a concise plain-English reply + `<<END_OF_REPLY>>`) plus recent in-session coach context when refining a pending proposal:
  - Edit requests (tone, clarity, formatting, length, reorganization, wording) produce `SessionCoachOutcome::Candidate` so the user reviews `Changes / Before / After` and clicks `Use This` or `Keep the Old One`.
  - Questions about the note/session or requests asking to invent facts not present in the transcript/note (e.g. `"Add a diagnosis"` when none was stated) produce `SessionCoachOutcome::Reply { message }` without altering the note.
- **R4** Replace the overly strict verbatim-sentence `grounded()` check in `session.rs:149-156` (which blocks valid paraphrasing/tone edits) with:
  1. Strong grounding instructions in the system/user prompt (never invent clinical facts, diagnoses, medications, or quotes not in the transcript/note; reply explaining why if asked to add unstated facts).
  2. Verbatim quote verification: any quoted string (`"..."` / `“...”`) introduced in the revised note must appear in the transcript or prior note.
  3. Non-empty output that meaningfully differs from the current note before emitting `Candidate` (if unchanged or empty, emit an informative `Reply`).
- **R5** Surface real runtime errors distinctly in `session.rs` (`"This session is too long for the coach."`, `"The coach couldn’t load. Try again."`, `"I couldn’t finish that right now. Try again."`) instead of discarding `run_session_coach`'s error message at line 471. Keep `session_style.rs` `StyleRule` allowlist unchanged so unrestricted requests safely omit the style-update offer when no safe rule matches.

### Note Style Coach (`spec.rs`, `interpret.rs`, `commands.rs`, `jobs/queue.rs`, `NoteStyleCoach.svelte`)
- **R6** Extend `StyleSpec` (`src-tauri/src/coach/spec.rs`) with `#[serde(default)] pub custom_instructions: Vec<String>` (validated: trimmed non-empty strings, capped e.g. ≤8 items and ≤200 chars each, deduplicated) so existing SQLite JSON deserializes with zero migration. Update `spec::compile()` to emit `custom_instructions` after `GROUNDING` and structured rules so `GROUNDING` remains inviolable. Display any `custom_instructions` in Step 3's `"Your style"` summary (`NoteStyleCoach.svelte`).
- **R7** Remove `Interpretation::Unsupported` (`interpret.rs`) and `CoachReply::Unsupported` (`coach/mod.rs`, `commands.rs`, `NoteStyleCoach.svelte`). Keep deterministic `interpret::interpret()` as a fast-path for exact structured edits and vague-word clarifications; when deterministic matching finds no patch or question, enqueue an asynchronous LLM interpretation job on the existing `JobQueue` (reusing the same `PracticeJob` slot, cancellation token, recording-gate cancel, and `coach_busy()` lock) and return `CoachReply::Writing` (or `CoachReply::Thinking`).
- **R8** The Note Style Coach LLM interpreter prompt receives the current `StyleSpec` summary, recent chat turns, and the user's request, and returns a structured dual-mode response:
  - `MODE: REPLY` — conversational answer/advice (e.g., answering a question about the style or explaining why a request conflicts with grounding), emitted as a `CoachResult` chat reply without rewriting the practice note.
  - `MODE: UPDATE` — a concise plain-English `change` description plus an updated `StyleSpec` delta (adding/updating/removing a `custom_instructions` entry or adjusting structured fields, validated by `spec::validate()`). On valid update, immediately chain into `PracticeRun` on the same worker so the user gets the updated practice note in `Changes / Before / After` with `Use This` / `Keep the Old One`.
  - If the LLM response cannot be parsed or fails validation/loading, emit a clear error `CoachResult` (`"I couldn’t finish that right now. Try again."` / load error) — never a canned `"I can change length, quotes and sections."` refusal.
- **R9** Update `NoteStyleCoach.svelte` to remove the hardcoded `unsupported` branch, render conversational `CoachResult` replies as Coach chat bubbles (leaving the current practice note intact and re-enabling the composer), and show an in-chat `"Thinking…"` status while the LLM interprets a request before transitioning to `"I’m writing your practice note."` if a rewrite starts. Regenerate `ts-rs` bindings (`CoachReply.ts`, `CoachResult.ts`, `StyleSpec.ts`) and update `note-styles.svelte.test.ts` if needed.

### Preview, Tests & UI Scenarios
- **R10** Update `sc-14` (`src/preview/fixtures.ts`, `PreviewHost.svelte`, `mock-api.ts`, `tools/visual-loop/screens.json`, `tools/uitest/scenarios/session-coach-w6.uitest`) and `w5b-note-style-coach.uitest` + `note-style-coach.svelte.test.ts` to retire the old `"I can change length, quotes and sections."` assertions and instead verify unrestricted LLM chat (grounded conversational decline for `"Add a diagnosis."` in Session Coach, and real style update proposal for `"sound warmer"` in Note Style Coach).

## Acceptance scenarios
- **AS1** (automated, `log/db/state`) Rust unit tests (`cargo test`) verify:
  - Session Coach has no keyword allowlist rejection, parses both `MODE: EDIT` (producing `Candidate`) and `MODE: REPLY` (producing dynamic `Reply { message }`), allows paraphrased/tone edits while rejecting fabricated quotes not in note/transcript, preserves `SectionEdit` fast-paths, surfaces distinct load/context/runtime errors, and keeps `session_style::extend_style_rules` restricted to safe `StyleRule`s.
  - Note Style Coach deterministic fast-paths still work for structured edits, unrecognized requests dispatch to the LLM interpreter (with `fake-engines`), `MODE: UPDATE` updates `StyleSpec.custom_instructions` + compiles safely beneath `GROUNDING` + runs `PracticeRun`, `MODE: REPLY` returns a chat message without rewriting, and legacy `StyleSpec` JSON without `customInstructions` deserializes cleanly. Covers R1–R9.
- **AS2** (automated, `log/db/state`) Vitest component tests (`npm test`) and `npm run check` verify `NoteStyleCoach.svelte` and `SessionCoach.svelte` handle conversational replies, `"Thinking…"` → `"Writing"` transitions, style summary rendering of `customInstructions`, and runtime errors without any `"I can change length, quotes and sections."` string. Covers R2, R6, R9, R10.
- **AS3** (automated, `ui-script`) Running `tools/uitest/scenarios/session-coach-w6.uitest` and `tools/uitest/scenarios/w5b-note-style-coach.uitest` against the built `.app` verifies end-to-end:
  - Session Coach accepts an open-ended request (e.g. tone/clarity edit) producing a `Changes / Before / After` proposal, and handles `"Add a diagnosis."` via a grounded Coach reply leaving the note unchanged.
  - Note Style Coach accepts `"sound warmer"` producing a real style proposal (`Changes / Before / After` + `Use This`), and handles a conversational question via a Coach reply.
  - `npm run visual:loop` passes with updated `sc-14`. Covers R1–R10.
- **AS4** (manual, `manual-only (why: real on-device Gemma 4 E2B judgment on natural therapist prompts and clinical grounding quality)`) Open a real session and Note Style Coach with the on-device Gemma 4 E2B model; test (a) `"make this warmer and easier to read"` in Session Coach, (b) `"add a diagnosis of GAD"` when unstated, (c) `"did the client mention sleep?"`, and (d) `"sound warmer"` + save in Note Style Coach; confirm natural responses, no invented facts, and no client text in logs. Covers R3, R4, R8.

## Design notes (modules, commands/events, data model + migration, UI components)
- **Where it runs / data flow:** On-device `JobQueue` worker thread using the already-loaded `Arc<dyn Summarizer>` (Gemma 4 E2B). No new background threads, no cloud calls, no SQLite schema migration (`customInstructions` defaults to `[]` via `#[serde(default)]`).
- **Modules touched:**
  - `src-tauri/src/coach/session.rs` (remove `supported()`/`UNSUPPORTED`, `Reply { message: String }`, dual-mode prompt/parser, quote-preserving grounding check, distinct errors)
  - `src-tauri/src/coach/spec.rs` (add `custom_instructions: Vec<String>`, validation, `compile()` integration beneath `GROUNDING`)
  - `src-tauri/src/coach/interpret.rs` (remove `Interpretation::Unsupported`, add LLM interpret prompt + parser for `MODE: REPLY` / `MODE: UPDATE`)
  - `src-tauri/src/coach/mod.rs`, `src-tauri/src/coach/commands.rs`, `src-tauri/src/jobs/queue.rs` (remove `CoachReply::Unsupported`, support async LLM interpret job chaining into `PracticeRun` or emitting conversational `CoachResult`)
  - `src/lib/types/{CoachReply,CoachResult,StyleSpec}.ts` (regenerated via `ts-rs`)
  - `src/lib/components/NoteStyleCoach.svelte` (remove `unsupported` branch, handle conversational `CoachResult` reply, `"Thinking…"` progress stage, display `customInstructions` in Step 3)
  - `src/preview/{fixtures,PreviewHost,mock-api}.ts`, `tools/visual-loop/screens.json`, `tools/uitest/scenarios/{session-coach-w6,w5b-note-style-coach}.uitest`, unit tests.
- **Migration:** None (`StyleSpec` JSON in existing rows stays backward-compatible via `#[serde(default)]`).
- **Spec author's calls:**
  - Keep deterministic `interpret::interpret()` and `SectionEdit` as fast-paths before falling back to the LLM — preserves instant response for chips and keeps small-model variance away from exact structural tweaks.
  - Reuse `JobQueue`'s single practice/coach slot so Note Style Coach LLM interpretation inherits recording-gate cancellation, `coach_busy()`, and single-model memory safety for free.
  - Use explicit delimited markers (`MODE: EDIT` / `MODE: REPLY` / `MODE: UPDATE` + end markers) instead of free-form JSON parsing so Gemma 4 E2B parses reliably with clear fallback behavior.

## Dependencies and security check
**New dependencies: none.**

- [x] No new crates or npm packages.
- [x] Privacy boundary preserved: zero transcript/prompt/reply logging; `session_style.rs` `StyleRule` allowlist unchanged so PHI cannot enter saved styles; `GROUNDING` stays locked in `spec::compile()`.

## Out of scope
- Window sizing, Trial pill bar cleanup, and W3–W6 visual/copy polish (`plans/2026-12-08-ui-polish-feedback-spec.md`).
- Record screen selected microphone display & `"Open <App>"` (`plans/2026-12-08-record-screen-mic-and-open-app-spec.md`).
- Persisting multi-session chat history in SQLite.

## Depends on / interacts with
- **`2026-12-08-ui-polish-feedback-spec` (PR 1):** Shares `src-tauri/src/coach/interpret.rs` and `src/lib/components/NoteStyleCoach.svelte`. Start PR 2 after PR 1 merges to `origin/main` (or rebase once PR 1 lands) for clean diffs with zero merge conflicts.

## Decisions for Patrick (with recommended default)
1. **Session Coach grounding check (`session.rs`):** The current verbatim word-span check rejects valid rephrasing/tone edits (`"sound warmer"`). **Default:** Relax to prompt-level grounding rules + verbatim exact-quote verification (`"..."` must exist in transcript/note) + non-empty diff check, while keeping `session_style.rs` PHI allowlist locked.
2. **Note Style Coach persistence for free-form requests (`spec.rs`):** `StyleSpec` currently only stores sections/length/quotes/pronouns/voice/emphasis. **Default:** Add `#[serde(default)] custom_instructions: Vec<String>` (capped at 8 items, compiled after `GROUNDING`, displayed in Step 3) so edits like `"sound warmer"` persist when saved.
3. **Retiring `sc-14` & `10-cant-do` refusal screens/tests:** **Default:** Repurpose `sc-14` to verify a grounded conversational LLM reply to `"Add a diagnosis."` (leaving the note untouched), and update `w5b-note-style-coach.uitest` so `"sound warmer"` verifies a real style proposal instead of a refusal.
4. **Note Style Coach thinking indicator / Stop button:** **Default:** Show an in-chat `"Thinking…"` bubble while the LLM interprets a free-form request (transitioning to `"I’m writing your practice note."` if a rewrite runs), keeping the existing `Cancel` button as the stop action rather than adding a new inline Stop button in Note Style Coach.

## Size and PR split
**M–L, about 2–3 days. One PR** (cleanly scoped around removing both `Unsupported` gates and sharing the `JobQueue`/dual-mode LLM pattern; split into Session Coach PR + Note Style Coach PR only if review prefers two smaller diffs).

## Execution notes
- **2026-12-08:** Approved by Patrick (all defaults accepted: relaxed Session Coach grounding + exact-quote check, `StyleSpec.custom_instructions` beneath `GROUNDING`, retiring `sc-14`/`10-cant-do` refusal assertions, `"Thinking…"` progress bubble with `Cancel`). Reviewer: `cubic`. Harness: `claude` across all phases. Queued for Wave 2 right after PR 1 (`ui-polish-feedback`) merges.
