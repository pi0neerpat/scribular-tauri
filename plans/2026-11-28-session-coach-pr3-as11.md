# Session Coach PR3 — AS11 native verification recipe

Run in the verify phase. AS7 is covered by the SummaryPanel Vitest; AS8–AS9 by the `as8`/`as9` Rust tests. Do not run AS1–AS6 or AS10 as native walkthroughs for this task.

1. Use the signed debug bundle from this clone’s `$CARGO_TARGET_DIR`, with `SCRIBULAR_SKIP_LICENSE=1 SCRIBULAR_LLM_URL=` on every `swift run --package-path tools/uitest uitest … --app "$app"` invocation. The empty LLM URL forces local inference even on a VM. Do not use fake engines. Use the existing signing and trust procedure in `tools/uitest/README.md`.
   Require `info host llama-server: disabled by empty SCRIBULAR_LLM_URL (on-device)` in the runner output; the runner passes that empty value through to the app instead of leaving it to inherit a desktop setting.
2. From the repo root, run the command below. The literal-input scenario replaces the raw and verified-typing walkthroughs from older evidence; it verifies each paste before submission, including the quote’s straight apostrophe. It uses only the bundled fictional Sample session and captures the source transcript, saved note and candidates. To isolate text entry without submitting a model job, use `session-coach-pr3-input-smoke.uitest` in place of the walkthrough, not as AS11 evidence.

   ```sh
   SCRIBULAR_SKIP_LICENSE=1 SCRIBULAR_LLM_URL= swift run --package-path tools/uitest \
     --scratch-path "$CARGO_TARGET_DIR/uitest-swift" uitest \
     tools/uitest/scenarios/session-coach-pr3-as11-literal-input.uitest \
     --app "$CARGO_TARGET_DIR/debug/bundle/macos/Scribular.app"
   ```
3. Compare each `After` dump with the `Before` dump and speaker-labelled transcript. Shortening should remove a Plan sentence without altering other facts. The quote must be verbatim and attributable to the Client. Bullets should preserve the Assessment wording and other sections. The scenario never accepts a candidate. Record invented or misattributed facts as a failure and recoverable refusals separately; a refusal is not a successful revision. If a request is refused before later checks, rerun those checks separately using the same fixture and fresh profile rather than waiving them.
4. The scenario configures App audio and the background shortcut before opening the sample. For the overlap check, `key-while-button` waits for the enabled Coach `Stop` button and immediately sends the start shortcut, without an `expect` pacing delay or navigation. The recording status item must appear; then the scenario stops the fixture recording. If `Stop` was not observed, the overlap is unverified even if a separate recording works.
5. Inspect the fresh run’s copied `app.log` (not the UI harness log, which intentionally exposes fictional AX text). Require a nonempty file with this launch’s startup line. Use `rg -Fqi` for distinctive literals from all three source sections and the speaker-labelled transcript, the full requests, distinctive candidate lines, and `SCRIBULAR_LLM_URL set: summaries use`. Record hit/no-hit only, never matching log lines; exit 2 or a missing artifact is not a pass. Record the fixture, UI result, and redacted log findings under the current head.
