# Session Coach: real multi-turn chat with history

Date: 2026-12-11. Approved by Patrick in conversation (brainstorm 2026-12-10/11).
Base: `2026-12-08-coach-unrestricted-llm-chat-spec.md` (approved 2026-12-08). This spec is the **Session Coach half** of that spec (its R1–R5, AS1–AS4 where they apply to Session Coach), plus multi-turn chat, chat history and a larger context. The Note Style Coach half (R6–R10 of the 12-08 spec) is a separate follow-up PR and is out of scope here.
Evidence: `plans/evidence/2026-12-10-coach-context-benchmark.md`.

## Summary

The Session Coach becomes a real chat about the session and the note edits. The user can ask anything about the session ("did the client mention sleep?") or ask for any edit ("sound warmer"); the coach either replies in chat or proposes a note edit (existing Changes / Before / After + Use This flow). The chat keeps earlier turns as context. The chat is saved with the note; after the app closes or 12 hours pass it collapses to a "Restore chat history" button that reopens it read-only.

## User workflow

1. Open a session, open Coach. The transcript and current note are loaded into the model in the background while the panel opens (prefill), so the first question is fast.
2. Ask a question → a chat reply grounded in the transcript/note. Ask for an edit → a proposal with Use This.
3. Follow-ups see the earlier turns of this chat (real multi-turn).
4. Close the app, or wait 12 hours since the last message: on next open the old chat is not shown live. A "Restore chat history" button appears instead.
5. Restore → the same chat renders exactly as before, chat input disabled, proposals shown with Use This disabled. The user must close the history view to start a new chat.
6. A new chat starts empty. It sees the transcript and the current note, not the old conversation. When the new chat gets its first message it replaces the saved chat for that note.

## Requirements

### From the 12-08 spec (Session Coach part, unchanged)
- **R1** Remove `UNSUPPORTED` / `supported()` from `src-tauri/src/coach/session.rs`; every non-empty request reaches the pipeline (keep the existing instant section fast-paths).
- **R2** `SessionCoachOutcome::Reply { message: String }`.
- **R3** Dual-mode LLM protocol: `MODE: EDIT` + revised note + `<<END_OF_NOTE>>`, or `MODE: REPLY` + reply + `<<END_OF_REPLY>>`. Unparseable output → retry once, then the distinct error from R5.
- **R4** Replace the verbatim-sentence `grounded()` check with prompt-level grounding + exact-quote verification (any `"..."` quote must exist in transcript/note) + non-empty diff. Keep the `session_style.rs` PHI allowlist locked.
- **R5** Distinct runtime errors: "This session is too long for the coach." / "The coach couldn't load. Try again." / "I couldn't finish that right now. Try again." Keep the "Thinking…" indicator and Cancel.

### New: multi-turn chat
- **R6** Each coach request includes the prior turns of the current chat (user messages, coach replies, and a short marker for proposals: "proposed an edit to <section>; accepted/not accepted"). Oldest turns are dropped first if the prompt would exceed the context cap; the transcript and current note are never dropped in favour of chat turns.
- **R7** The current note sent to the model is the note as it is now (including accepted edits).

### New: chat history
- **R8** Persist the Session Coach chat locally with its note (same database/storage as the note, same delete and retention rules: deleting the note or sessions deletes the chat; "Delete All" clears it). One saved chat per note.
- **R9** A chat is **live** until the app quits or 12 hours pass since its last message. After that it is **historical**: on open, the coach panel shows a "Restore chat history" button instead of the conversation, plus an empty new-chat composer.
- **R10** Restore opens the historical chat read-only: same rendering as live, composer disabled, Use This disabled on proposals, and a clear close control. While the history view is open the user cannot start a new chat; closing it returns to the new-chat state.
- **R11** A new chat replaces the saved chat only when it gets its first message (opening and closing the panel does not wipe history). The new chat does not include the old conversation as model context.
- **R12** Saved chats contain PHI: never log message text; store only on device, alongside the note.

### New: context size and latency
- **R13** Context cap by physical memory (`physical_memory_bytes` already exists): **16K tokens on Macs with < 16 GB RAM, 32K on ≥ 16 GB**. `n_ctx` stays sized per request (`llama.rs:308-315`); only the cap changes from 8192 (`llama.rs:51,61`).
- **R14** Keep the llama context / KV cache for the open coach chat instead of rebuilding it per request (`llama.rs:319`), so follow-ups reuse the transcript prefix (benchmark: 1–2 s vs ~55 s at 16K). Release it when the coach panel closes, the session changes, or the note changes in a way that invalidates the prefix (rebuild then).
- **R15** Prefill: when the coach panel opens, start evaluating the transcript + note prefix in the background, cancellable, without blocking the UI. A question sent before prefill finishes waits for it (shows "Thinking…").
- **R16** If the transcript + note + minimum chat still exceed the cap, show R5's "This session is too long for the coach." (no silent truncation of the transcript).

### Natural-language editing

- **R17** Treat everyday wording, fragments, typos, shorthand and reversals as instructions in context. Support successive changes to length, tone, wording, headings, lists, quotes and section structure. A valid edit proposes a changed note. Preserve unrelated content. Use the latest pending draft until the clinician accepts or discards it.
- **R18** Answer questions from the transcript and note without replacing a pending draft. Resolve follow-ups such as “add that to Data” against chat history. Explain missing evidence in chat, including unsupported diagnoses. Never invent a quote or clinical fact.
- **R19** Shipping builds use the local engine. For synthetic tests only, the `remote-llm` debug overlay sends the same Gemma prompts and grammar to the VM host. The host supports 131,072 tokens per slot. Never send real client data to it.

## Non-recording host evaluation

From `src-tauri`, run the following with the host llama-server running.

```sh
export SCRIBULAR_LLM_URL=http://192.168.64.1:5801
export CARGO_TARGET_DIR=/Users/admin/cargo-target/scribular-tauri-session-coach-chat
curl -fsS --max-time 3 "$SCRIBULAR_LLM_URL/health" &&
  cargo test --features remote-llm --test coach_host_eval -- --ignored --nocapture
```

The ignored test seeds an isolated encrypted database with a fictional 50-minute transcript and DAP note for chains A–C and the built-in sample for D. Each chain refines proposals, accepts a revision and keeps the old version at the end. Check all 32 turns for the expected mode, grounded details and requested edits. No audio input or local inference is needed.

## Acceptance scenarios

- **AS1** (automated, `cargo test`) R1–R4 parser/grounding tests from the 12-08 spec; R6 turn trimming keeps transcript + note; R13 cap selection for 8 GB and 16 GB; R9 live/historical rule (app restart flag and 12 h boundary); R11 replace-on-first-message; R8 note delete removes the chat.
- **AS2** (automated, `npm test` + `npm run check`) `SessionCoach.svelte`: conversational reply bubble; Restore chat history button; read-only view with disabled composer and disabled Use This; close returns to new chat.
- **AS3** (automated, uitest in the isolated `uitest` session, debug build) `session-coach-w6.uitest` updated: ask a question about a fixture fact → reply contains a phrase from the fixture transcript; ask an edit → proposal + Use This; quit and relaunch → "Restore chat history" visible → restore shows the earlier turns with input disabled → close → new chat works. Retire the sc-14 refusal assertion (12-08 decision 3).
- **AS4** (manual, Patrick, real Mac) Real session on an 8 GB and a ≥16 GB Mac: answer quality on early-session facts, first-question latency after prefill, follow-up latency, peak memory.

## Non-goals

- Note Style Coach changes (12-08 R6–R10): separate PR.
- Syncing chats across devices; exporting chats.
- Multiple saved chats per note.

## Decisions (made)

- Chat scope: real chat about the session and edits (Patrick).
- History: fades after app close or 12 h; Restore → view-only; must close to start new (Patrick).
- Persistence only for Session Coach (Patrick).
- Context: 16K / 32K by RAM, keep KV for the chat, prefill on open (benchmark recommendation).
- Storage, one-chat-per-note replacement, new chat without old turns, Use This disabled in history (proposed, not contested).

## Execution notes

- Reviewer: Cubic. Harness per CLAUDE.md (codex-bravo).
- Verify with a debug build per `CLAUDE.md` E2E rules; uitest runs in the isolated `uitest` session.
