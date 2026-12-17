# Session Coach: Real Multi-Turn Chat — Tauri Spec
Status: draft for cwf; Date: 2026-12-16 (resets 2026-12-11 PR #109 spec)
Base: `plans/2026-12-08-coach-unrestricted-llm-chat-spec.md`; Evidence: `plans/evidence/2026-12-10-coach-context-benchmark.md`.

## Summary
- **What:** A real, unrestricted multi-turn Session Coach chat where clinicians can ask questions, chat naturally, or request any note edit across any note format, with local 12-hour/session-scoped chat history.
- **Why:** Clinicians expect natural conversation and reliable edits on unstructured paragraphs, bullet lists, SOAP, or DAP notes—without rigid keyword routers, broken section assumptions, or canned `"That would leave the note as it is"` errors on greetings or follow-ups.
- **User-visible change:**
  - **New:** Native multi-turn conversation with full proposal diff awareness (so follow-ups like `"undo that"` or `"you removed the goal, not the quote"` work accurately), fast transcript prefix reuse even after clicking `Use This`, and saved read-only chat history across restarts or 12 hours.
  - **Changed:** All requests go through one unified natural-language model pipeline instead of hardcoded phrase routers, word-count gates, or rigid quote/sentence pickers.
  - **Removed:** Canned keyword rejections, phrase-matching section splicers, and hard exact-substring traps on chat replies.
- **Size / risk:** M (about 2–3 days). Main risk is small on-device model (Gemma 4 E2B) dropping untouched sentences on targeted edits or emitting cosmetic no-ops; mitigated via incremental, eval-verified non-restrictive aids (optional surgical edit ops, bounded thinking, soft corrective retry).
- **Needs from Patrick:** None beyond the approved 2026-12-11 defaults (all IPC, UI, and persistence choices remain unchanged).

## User workflow
```mermaid
flowchart LR
  A[Open session & Coach] --> B[Prefill transcript KV prefix]:::new
  B --> C[Send any message or edit ask]:::changed
  C --> D{Coach decides mode}:::changed
  D -- Chat reply / refusal --> E[Show reply in chat]:::new
  D -- Note edit --> F[Show Changes / Before / After]
  F --> G[Use This or Keep the Old One]
  G -- Use This --> H[Save note, keep transcript KV cache]:::new
  A -. App restart or 12h .-> I[Restore chat history read-only]:::new
  classDef new fill:#d4f4dd,stroke:#2d8a4e
  classDef changed fill:#fff3c4,stroke:#b58900
```
**UX impact:**
- Every prompt—greetings, questions, clarifications, unsupported asks, or arbitrary note edits on any note shape—flows naturally through one conversational coach.
- Accepting an edit (`Use This`) preserves the prefilled transcript KV cache, keeping follow-up turns fast (1–2 s instead of re-prefilling 12K tokens).
- Closing the app or waiting 12 hours collapses the old conversation behind `Restore chat history` (read-only) while letting the clinician start a fresh chat without losing the old record until they send a new message.

---

## Intent (why users need it; who)
Clinicians reviewing a finished session note in Scribular use Session Coach to ask questions about what happened in the session and iteratively refine their clinical note—whether that note is an unstructured single paragraph, plain bullets, SOAP, DAP, or custom headings.

PR #109's initial implementation introduced a fragile tangle of hardcoded phrase matchers (`SectionEdit::from_request`), rigid sentence/quote pickers, word-count retry gates, single-turn prompt flattening, and transcript-invalidating KV prefixes. In real use on an unstructured paragraph note (`"helo"` → `"add a quote at the end"` → `"Add some goals..."` → `Use This` → `"Actually, can you remove that quote?"`), the coach returned `"That would leave the note as it is..."` on `"helo"` and removed the newly added goals instead of the quote.

This spec resets Session Coach to an **unrestricted-first architecture** powered by Gemma 4's native multi-turn chat template, keeping static transcript context cached across `Use This`, giving the model full visibility into prior edit diffs, and validating every change against a real semantic evaluation suite with zero `_ => true` shortcuts.

## Tauri state today (what exists, what is missing, with file refs)
What already exists and should be **preserved** (IPC, storage, UI, hardware limits):
- **Tauri commands & events (`src-tauri/src/coach/session.rs`):** `SessionCoachOutcome` (`Candidate { candidate_id, note }`, `Reply { message }`), `SessionCoachResult`, `SessionCoachStopped`, `SessionCoachMessage`, `SessionCoachProposal`, `SessionCoachChat`, `session_coach_chat`, `session_coach_prefill`, `session_coach_clear`, `session_coach_close`, `session_coach_start`, `session_coach_keep`, `session_coach_accept`, `session_coach_stop`, `cancel_for_gate`.
- **Encrypted local persistence (`src-tauri/src/store/sessions.rs`, `migrations.rs`):** Encrypted `coach_chat` JSON column per session, deleted with the session or via Delete All, 12-hour/process-owner live rule (`SavedChat::live`), read-only restore UI.
- **PHI-safe style learning (`src-tauri/src/coach/session_style.rs`):** `StyleRule` allowlist preventing client PHI from leaking into saved Note Styles.
- **Frontend UI (`src/lib/components/SessionCoach.svelte`, `src/lib/types/*.ts`):** Chat bubbles, `Changes / Before / After` diff view, `Use This` / `Keep the Old One`, `Restore chat history` read-only mode, `Thinking…` indicator, `Cancel`.
- **Engine & context infrastructure (`src-tauri/src/llm/llama.rs`, `remote.rs`, `jobs/queue.rs`):** Physical-RAM context caps (16K `< 16 GB`, 32K `≥ 16 GB`), `ChatCache` + `LlamaCoachContext` KV-cache prefix reuse (`seq 0` copied to `seq 1`), `RemoteSummarizer` debug overlay against host `llama-server`.

**Broken / to reset in current branch:**
- **`src-tauri/src/coach/session.rs`:** ~900 lines of phrase-matching `SectionEdit::from_request` routers, `revise_section` word-equality splicers, `is_question`, `unsupported_diagnosis`, `shortening_options` / `REMOVE <n>`, `quote_choices` top-10 keyword picker, `bullet_count`/`expand`/`condense` word-count retry gates, exact-substring `quotes_grounded` hard rejection on replies, and blind `prompt_turns()` history that hides what changed in prior proposals.
- **`src-tauri/src/llm/llama.rs` & `remote.rs`:** `format_gemma4_user_prompt` flattens system instructions, transcript, note, chat history, and current request into a single `<|turn>user` block instead of using Gemma 4's native `<|turn>system` + `<|turn>user` / `<|turn>model` multi-turn format.
- **`src-tauri/src/coach/session.rs` & `jobs/queue.rs`:** `prefix()` embeds `session.summary` alongside `session.transcript`, forcing a full 12K-token KV-cache rebuild every time the user clicks `Use This` (or edits the note). Output token budget (`COACH_OUTPUT_TOKENS = 512`) is tight for expansions/rewrites unless scaled with note size.
- **`src-tauri/tests/coach_host_eval.rs` & `src-tauri/src/coach/session/host_eval.rs`:** Contains `_ => true` catch-all assertions, tests only DAP notes (missing unstructured single-paragraph Chain E and unseen paraphrases/reversals), lacks cosmetic no-op / duplicate-sentence checks, and does not export structured JSONL traces.

## Goals / Non-goals / Anti-goals

### Goals (6 Core Principles)
1. **Unrestricted First, Aids Not Restrictions:** Gemma 4 E2B handles all natural-language requests through one clean, unified conversational pipeline—zero phrase-matching intent routers, zero keyword/word-count gates, zero rigid DAP-heading assumptions, zero exact-substring traps on replies. Any aid (surgical edit op, bounded thinking, soft retry) is layered in incrementally after the unrestricted baseline and kept ONLY if full semantic evals prove higher accuracy with zero regressions.
2. **Works on ANY Note Shape:** Unstructured single-paragraph notes, plain bullet lists, SOAP notes, DAP notes, or arbitrary custom headings. Never assume or require `Data:`/`Assessment:`/`Plan:` headings.
3. **Natural Conversation & Multi-Turn Fidelity:** Greetings/chitchat (`"helo"`, `"thanks"`), questions, clarifications, and impossible/ungrounded requests receive natural, helpful chat replies—never `"That would leave the note as it is"`. Multi-turn history fed to the model includes what actually changed in prior proposals (compact diff or before/after summary derived from `SavedChat`) plus saved-note vs. pending-draft clarity so user corrections (`"You just removed the goal. You didn't remove the quote."`) fix the exact mistake cleanly.
4. **Native Gemma 4 Multi-Turn Prompting & KV-Cache Preservation:** Use Gemma 4's native `<|turn>system` + `<|turn>user` / `<|turn>model` chat template (shared across `llama.rs` and `remote.rs`). Keep the static `system + transcript` prefix in KV `seq 0` and place the mutable `<current_note>` + multi-turn chat turns in the suffix so clicking `Use This` preserves the 12K-token transcript KV cache.
5. **Minimal Non-Destructive Guardrails:** Preserve the Tauri IPC contract, `session_style.rs` PHI allowlist, encrypted storage, 12h/restart read-only history, cancellation, and RAM-based 16K/32K caps. Use minimal structured output / grammar (or surgical edit ops + full-rewrite fallback) purely to separate a chat reply from a note edit, with generous output token budget. Guard against cosmetic-only no-ops (e.g., changing only `Data:` → `(Data)` with zero prose words changed) and unintended verbatim sentence duplication via a soft corrective retry—never hard-reject valid prose edits.
6. **Real Semantic Evaluation Contract (Zero `_ => true`):** Every eval turn is verified for actual semantic correctness against user intent, factual grounding, preservation of untouched sentences, and absence of cosmetic no-ops or duplicates, with automated JSONL export (`COACH_EVAL_OUT`) for turn-by-turn inspection.

### Non-goals
- Changing Note Style Coach (`plans/2026-12-08-coach-unrestricted-llm-chat-spec.md` R6–R10).
- Changing the frontend UI, Tauri IPC signatures, or SQLite schema/migrations already established on this branch.
- Cloud/external LLM inference in shipping builds (`remote-llm` remains test/eval-only).
- Multi-device chat sync or chat export.

### Anti-goals
- Never reintroduce `SectionEdit::from_request` phrase routing, `is_question` word-list routing, `shortening_options`, `quote_choices`, or word-count retry gates (`expand`, `condense`, `bullet_count`).
- Never emit `"That would leave the note as it is..."` on greetings, chitchat, questions, or impossible requests.
- Never log PHI (transcripts, notes, user messages, model outputs) to diagnostics logs.
- Never break `session_style.rs` PHI allowlist or `Use This` / `Keep the Old One` semantics.
- Never claim eval passes using `_ => true` catch-all branches.

## Requirements

### Unified Unrestricted Pipeline & Native Gemma 4 Prompting
- **R1 (Remove Restrictive Routing):** Remove `SectionEdit`, `revise_section`, `is_question`, `unsupported_diagnosis`, `shortening_options`, `selected_sentence`, `remove_sentence`, `quote_choices`, `append_quote`, word-count retry gates (`expand`, `condense`, `bullet_count`), and exact-substring reply rejection (`quotes_grounded` on replies) from `src-tauri/src/coach/session.rs`. Every non-empty user request flows through one unified conversational pipeline.
- **R2 (Native Gemma 4 Chat Format):** Replace `format_gemma4_user_prompt` single-turn flattening in `src-tauri/src/llm/llama.rs` and `src-tauri/src/llm/remote.rs` with a shared Gemma 4 multi-turn formatter supporting:
  - `<|turn>system\n...\n<turn|>` for role instructions and static session transcript source material.
  - Alternating `<|turn>user\n...\n<turn|>` and `<|turn>model\n...\n<turn|>` turns for prior chat history, followed by the current user turn and `<|turn>model\n`.
  - Optional bounded thinking channel (`<|channel>thought\n...\n<channel|>`) stripped cleanly before parsing if enabled in an eval-verified aid stage.
- **R3 (KV-Cache Prefix Split & `Use This` Preservation):** Separate the static KV prefix (`system` rules + session `transcript`) from the mutable suffix (current saved note, optional pending draft + compact diff vs. saved note, trimmed multi-turn chat history, and current request). Changing the saved note via `Use This` must NOT invalidate the transcript prefix in `ChatCache` / `LlamaCoachContext`.
- **R4 (Any Note Shape & Dual-Mode Output):** Prompt and parser must work identically on unstructured single paragraphs, bullet lists, SOAP, DAP, and custom headings. Output protocol cleanly distinguishes conversational chat replies (`REPLY`) from note edits (`EDIT` — full rewrite and/or eval-verified surgical edit ops such as replace/delete/append applied cleanly in Rust) without ever truncating long rewrites (output budget scaled generously with current note token count).

### Conversation Quality, History & Draft Awareness
- **R5 (Natural Greetings, Questions & Grounded Refusals):** Greetings (`"helo"`, `"hi"`, `"thanks"`), meta-questions, session questions, and ungrounded clinical requests (e.g., unsupported diagnoses/medications not in the transcript or note) produce natural, helpful `SessionCoachOutcome::Reply` messages—never `"That would leave the note as it is"`.
- **R6 (Proposal-Aware Chat History & Draft Clarity):** `SavedChat::prompt_turns()` (without altering `SavedChat` JSON/DB schema) derives concise, accurate context for each prior proposal—including whether it was accepted, rejected (`Keep the Old One`), or superseded, and a compact summary/diff of what changed—so follow-ups like `"undo that"`, `"add that to Data"`, or `"you removed the goal, not the quote"` resolve accurately. When a pending draft exists, the model clearly sees both `<saved_note>` and `<pending_draft>` (or what the pending draft changed).
- **R7 (Oldest-Turn Trimming & Error Mapping):** `SessionCoachPrompt::budget` trims oldest chat turns first to stay within the RAM-based context cap (16K `< 16 GB`, 32K `≥ 16 GB`), never dropping the transcript or current note. Preserve distinct error messages (`"This session is too long for the coach."`, `"The coach couldn't load. Try again."`, `"I couldn't finish that right now. Try again."`) and cancellation.

### Minimal Non-Destructive Guardrails & Preserved Contracts
- **R8 (Cosmetic No-Op & Duplicate Protection via Soft Retry):** Validate proposed edits in `session.rs` against:
  1. Empty or identical output (`== saved_note` and `== current_draft`),
  2. Pure cosmetic punctuation/formatting no-ops (e.g., changing `Data:` → `(Data)` with zero prose words changed when prose edit was requested),
  3. Unintended verbatim duplicate sentences introduced by full-note rewrites,
  4. Prompt-tag echoing (`<earlier_chat>`, `<saved_note>`, etc.).
  Trigger at most one soft corrective retry with a brief specific hint; never hard-reject valid paraphrasing, tone changes, or non-quote prose edits.
- **R9 (Preserved IPC, Storage, History & PHI Boundaries):** Preserve `SessionCoachOutcome`, `SessionCoachMessage`, `SessionCoachProposal`, `SessionCoachChat`, `session_style.rs` `StyleRule` allowlist, encrypted `coach_chat` storage, 12-hour/restart read-only history, `SessionCoach.svelte`, and zero PHI logging.

### Real Semantic Evaluation & JSONL Export
- **R10 (Host Eval Suite & JSONL Trace):** `src-tauri/tests/coach_host_eval.rs` and `src-tauri/src/coach/session/host_eval.rs` must:
  - Contain **zero** `_ => true` catch-all assertions; every single turn across all chains has explicit semantic assertions (expected mode, factual grounding, preservation of untouched content, no cosmetic no-ops, no verbatim sentence duplication).
  - Include **Chain E** (unstructured single-paragraph note reproducing the exact user failure: `"helo"` → `"add a quote at the end"` → `"Add some goals that they mentioned they want to complete."` + accept → `"Actually, can you remove that quote?"` → follow-up edit/correction) and **Chain F** (unseen paraphrases, mixed question+edit, reversal/undo, grounding trap).
  - Support `COACH_EVAL_OUT=<path>` to emit per-turn JSONL (`chain`, `turn`, `request`, `expected_intent`, `before_note`, `after_note_or_reply`, `mode`, `accepted`, `latency_ms`) for independent semantic grading.

## Acceptance scenarios
- **AS1 (automated, `log/db/state`):** `cargo test --lib` passes with updated unit tests covering: native multi-turn formatting in `llama.rs` and `remote.rs`, KV prefix invariance across `Use This`, proposal-diff-aware `SavedChat::prompt_turns()`, soft corrective retry on cosmetic no-ops/verbatim duplicates, 16K/32K cap selection, 12h/restart history expiry, and `session_style.rs` PHI allowlist. Covers R1–R9.
- **AS2 (automated, `log/db/state`):** Running `COACH_EVAL_OUT=/tmp/coach-eval.jsonl cargo test --features remote-llm --test coach_host_eval -- --ignored --nocapture` against host `llama-server` (`http://192.168.64.1:5801`) passes with zero failures, zero `_ => true` branches, Chain E 100% semantically accurate, ≥ 85–90/100 overall semantic accuracy across all turns, zero clinical hallucinations, zero cosmetic no-ops, and verified consistency on a repeat run. Covers R1–R8, R10.
- **AS3 (automated, `log/db/state`):** `pnpm check` and frontend tests (`pnpm test`) continue passing cleanly with zero regressions. Baseline rule: any failure `origin/main` reproduces at the same step does not block. Covers R9.
- **AS4 (automated, `ui-script`):** Existing Session Coach uitests (`session-coach-w6.uitest`, `session-coach-chat.uitest`, `session-coach-open-ended.uitest`, `session-coach-real-edits.uitest`, `session-coach-clear.uitest`, `session-coach-recorded.uitest`) remain compatible with preserved IPC/UI contracts. Baseline rule applies. Covers R9.

## Design notes (modules, commands/events, data model + migration, UI components)
- **Where it runs / data flow:** On-device `JobQueue` worker thread (`src-tauri/src/jobs/queue.rs`) holds `ChatCache` with `LlamaCoachContext` (or `RemoteCoachContext` in `remote-llm` test builds). Prefill loads `<|turn>system\n...transcript...<turn|>` into KV `seq 0`. Each user message copies `seq 0` → `seq 1`, appends `<|turn>user` / `<|turn>model` history + `<current_note>` + `<pending_draft>` (if any) + current request, and generates with generous `max_tokens`.
- **Modules touched:**
  - `src-tauri/src/llm/llama.rs` & `src-tauri/src/llm/remote.rs`: shared Gemma 4 multi-turn prompt formatter (`system` + alternating `user`/`model` turns) and `coach_context` prefix tokenization aligned to the `system` turn boundary.
  - `src-tauri/src/jobs/queue.rs` & `src-tauri/src/jobs/queue_coach_tests.rs`: structured turns passed cleanly through `SessionCoachPrompt` / `budget()` (trimming oldest user/model pairs first), `COACH_OUTPUT_TOKENS` scaled generously for rewrites/thinking.
  - `src-tauri/src/coach/session.rs`: strip all restrictive phrase routers / splicers / word-count gates / reply quote traps; implement unified native multi-turn prompt builder, diff-aware `SavedChat::prompt_turns()`, clean `REPLY` / `EDIT` (+ optional surgical ops if verified by evals) parser, and soft cosmetic/duplicate retry.
  - `src-tauri/src/coach/session/host_eval.rs` & `src-tauri/tests/coach_host_eval.rs`: zero `_ => true`, deterministic anti-regression guards, Chain E & Chain F, `COACH_EVAL_OUT` JSONL writer.
- **Commands & events:** Unchanged (`session_coach_*`, `session-coach://result`, `session-coach://stopped`).
- **Migration:** None (`SavedChat` JSON schema unchanged; proposal diffs are derived from existing `base` and `note` fields on `SessionCoachProposal`).
- **UI components:** `SessionCoach.svelte` and `src/lib/types/*.ts` remain unchanged unless an absolute blocker is discovered (none expected).
- **Spec author's calls:**
  - *Keep `SavedChat` schema unchanged:* Derive compact diffs from `proposal.base` and `proposal.note` at prompt-build time so zero SQLite migration or frontend changes are needed.
  - *Incrementally validate aids against the unrestricted baseline:* Start with a pure unrestricted baseline (Stage 0) and test surgical edit ops, bounded `<|channel>thought`, and soft retries one at a time against real `llama-server` evals, keeping only what measurably raises semantic accuracy.

## Dependencies and security check
**New dependencies: none.**
- [x] No new crates or npm packages.
- [x] Privacy boundary preserved: zero PHI in logs; `session_style.rs` `StyleRule` allowlist unchanged; `remote-llm` compiled out of shipping builds.

## Out of scope
- Note Style Coach (`plans/2026-12-08-coach-unrestricted-llm-chat-spec.md` R6–R10).
- Frontend UI redesign or IPC changes.
- Cross-device chat sync or export.

## Decisions for Patrick (with recommended default)
1. **Incremental non-restrictive aids:** Layer surgical edit ops, bounded thinking, and soft corrective retries onto the unrestricted baseline only when evals show measurable improvement with zero regressions. **Default:** Accepted.
2. **Zero-migration proposal diff history:** Derive compact proposal diffs from existing `SessionCoachProposal.base` and `.note` fields in `SavedChat::prompt_turns()`. **Default:** Accepted.

## Size and PR split
**M, about 2–3 days. Single PR reset on `feat/session-coach-chat`** (replaces PR #109's restrictive `session.rs` routing while keeping its persistence, KV cache, and UI work intact).

## Execution notes
- **2026-12-16:** Reset spec written in `plans/2026-12-11-session-coach-chat-spec.md`. Implementation and incremental semantic evals executed via Codex (`gpt-6.3-astra`) against `http://192.168.64.1:5801` with `COACH_EVAL_OUT` JSONL grading. Do not commit or push to `origin` until verified.
- **2026-12-17 (Gemma 4 E2B final polish):** Kept only zero-bloat, non-restrictive aids on top of Stage 3 (`305a4b5`):
  - `NOTE_OR_REPLY_GRAMMAR` `[[` exclusion in `body` + unconditional `edit_validation` `[[` guard + `parse_output` patch-in-EDIT recovery (`0` marker leaks across 86 evaluated turns).
  - `0.55` retry temperature override on `final_attempt == true` across `CoachContext::generate` (`llama.rs`, `remote.rs`, `jobs/queue.rs`), preserving `0.2` attempt-1 sampling and byte-identical KV prefix caching.
  - Rust-side dangling attribution cleanup in `[[DELETE]]` (`delete_span`) and `final_attempt` propagation in `ModelOutput::Patch` validation.
  - Post-edit clinical grounding guard (`ungrounded_clinical_addition`) checking newly added diagnosis/medication terms against both `session.transcript` and `<current_note>` (0 prompt tokens; `D5` and `F5` both pass while grounded `sertraline` in `B8` stays allowed).
  - Compact `prefix()` clarity (+24 words vs `305a4b5`: 284 → 308 words) and `PATCH_TARGET_RETRY` guidance. Reverted `[[INSERT_AFTER]]` / `[[INSERT_BEFORE]]` and long prompt bloat from earlier Stage 4/5 attempts (`27/43` → `22/43`).
  - Verified two-run Gemma 4 E2B host eval consistency: **31/43 (72.1%)** in `/tmp/coach-eval-stage5b.jsonl` (583.44s) and **31/43 (72.1%)** in `/tmp/coach-eval-final-repeat.jsonl` (594.19s), up from `28/43 (65.1%)` at `305a4b5`. Unit tests: 240 passed (`--lib`), 253 passed (`--features remote-llm --lib`); `npm run check`: 0 errors, 0 warnings.
