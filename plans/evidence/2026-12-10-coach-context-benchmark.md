# Session Coach context benchmark (Gemma 4 E2B Q4_K_M), 2026-12-10

**Not done: separate llama-server per ctx on the host, peak RSS per config, host Mac model/RAM. Reason: SSH to the host is refused (192.168.64.1:22 `Connection refused`, and no host entry in `~/.ssh/config`), so nothing can be started or inspected on the host.**
**Not done: VM-local llama-server runs used as an RSS stand-in. Reason: the VM (Apple M2 Virtual, 6 vCPU, 16 GB, CPU-only path like the app's virtual-Mac mode) was under memory pressure from concurrent rustc builds. Loading took ~10 min and a 5.8K-token prompt did not finish, so I killed it.**

Substitutes used:
- **Memory:** `llama-fit-params` (the same llama.cpp build as `/opt/homebrew/bin/llama-server`, b12359) with `-ngl 99 -b 2048`. It allocates the real KV and compute buffers for each ctx and prints the memory breakdown. The KV numbers depend only on the model and ctx, not on the hardware.
- **Speed and quality:** requests to the existing host server on :5801, which was not restarted or reconfigured. It runs with 4 slots, each reporting `n_ctx` 131072 (`/slots`), so all prompt sizes fit. I sent one request at a time and only when all slots were idle (`cache_prompt:false` for timings).

## Model

- App: `gemma-4-E2B-it-GGUF-Q4_K_M.gguf`, 3,427,879,936 bytes, sha256 `0f1a91a2…e193a` (`src-tauri/src/models/manifest.rs:65-73`). The VM copy matches the size and the stored `.sha256`.
- Host :5801 `/props` reports `model_path …/com.app.scribular.tauri/models/gemma-4-E2B-it-GGUF-Q4_K_M.gguf`, the app's own download, so it is the same file. Its hash cannot be checked without SSH.
- App flags (`src-tauri/src/llm/llama.rs`): n_batch 2048 (:44), n_ubatch default 512, flash_attn auto, KV f16 (default), all layers on Metal on a real Mac (:168), kv_unified. **`n_ctx` is sized to prompt + max_tokens of each request (:308-315); `context_tokens` is only a cap.** Raising the cap to 32K therefore costs memory only on chats that actually use it.
- Architecture: 35 layers, `shared_kv_layers` 20, so only 15 layers hold KV. Of those, 3 are global (1 KV head × 512 dims) and 12 are sliding-window with a 512-token window. That makes the KV cache unusually small: about 6 KiB per token.

## Results

| ctx | KV (global + SWA) | KV + compute on GPU | host-side compute* | prompt tok | TTFT (host) | pp tok/s | gen tok/s |
|---|---|---|---|---|---|---|---|
| 8192 | 48 + 12 = 60 MiB | 121 MiB | 1036 MiB | 5,813 | 25 s | 225–237 | 18 |
| 16384 | 96 + 12 = 108 MiB | 209 MiB | 1036 MiB | 13,835 | 54–59 s | 235–254 | 22–23 |
| 32768 | 192 + 12 = 204 MiB | 385 MiB | 1290 MiB | 27,899 | 149–158 s | 177–188 | 16–17 |
| 65536 | 384 + 12 = 396 MiB | 737 MiB | 2554 MiB | 55,229 | 437–526 s | 105–127 | 11–12 |

- Two runs per prompt; ranges show both. Generation used 128 tokens with `ignore_eos`; servers returned 70–106.
- KV at 8K was confirmed in a real load log: `llama_kv_cache: size = 48.00 MiB (8192 cells, 3 layers)` plus `12.00 MiB (1024 cells, 12 layers)` SWA, and a CPU compute buffer of 88.5 MiB.
- \*Host-side compute is from the VM's paravirtual Metal device, which kept weights on the CPU (`MTL0 model = 1 MiB`, plus `CPU_REPACK` 1389 MiB). It probably overstates a real Mac, where weights sit on Metal. Treat it as an upper bound until it is measured on hardware.
- Host speed is slow for Metal on Apple Silicon (pp ~230 tok/s). The host may be running on CPU or sharing load with this VM. **Use the TTFT column as relative scaling (roughly linear up to 28K, then degrading), not as absolute numbers.** Measure on a real 8 GB Mac before shipping.
- A 50-min session at about 145 wpm comes to 11.7K tokens of transcript with `[mm:ss] Speaker:` prefixes. Adding the note, system prompt and 6 chat turns gives **~11.9K tokens**. It does not fit 8K, fits 16K with ~4K to spare, and fits 32K easily.
- Follow-up questions on the same transcript took 1–2 s on the host because the server reuses the cached prompt prefix. **The app builds a new context for every generation (`llama.rs:319`), so every coach turn would pay the full TTFT.** Reusing the context across turns matters more than the ctx size.

## Quality (host, app sampling: temp 0.2, top_k 40, top_p 0.9, repeat_penalty 1.1)

Prompt: a synthetic therapy transcript (no real data, generator `2026-12-10-coach-bench-gen.py`), a SOAP note that omits the planted facts, and 6 prior chat turns. The planted facts appear only at minutes 2–4. Script: `2026-12-10-coach-bench-qa.py`.

| Question (fact at ~min 2–4) | 50-min full (11.9K tok) | 118-min stress (28.1K tok) | 8K, truncated (7.3K tok, transcript from 20:04) |
|---|---|---|---|
| Sleep? (wakes at 3am, ~3 weeks) | ✅ "waking up at 3 am … about three weeks" | ✅ same | ❌ "No information about sleep was mentioned." |
| Sister's name, where and when? (Dana, Lisbon, March) | ✅ | ✅ | ❌ "not mentioned" |
| Medication? (sertraline 50 mg, Dr. Okafor) | ✅ | ✅ | ❌ "not mentioned" |
| Dog's name? (Pepper) | ✅ | ✅ | ❌ "not mentioned" |

- At 16K and 32K: 4/4 correct, grounded, no invented details.
- At 8K: 0/4. The model does not hallucinate; it correctly says the facts are absent from what it was given, but the first 20 minutes are gone.
- Caveat: the synthetic transcript repeats its filler lines, so the planted facts stand out more than they would in a real session. This test shows that long-range recall is possible; it is a lenient test.

## 8 GB Apple Silicon estimate

Working set: weights ~3.3 GB (mmap'd GGUF in unified memory) + KV/compute (0.12 GB at 8K, 0.21 GB at 16K, 0.39 GB at 32K, 0.74 GB at 64K) + app (Whisper 148 MB, speaker model 28 MB, webview and Rust, roughly 0.5–0.8 GB, not measured).

- At 32K that is about 4.2–4.5 GB, against roughly 4–5 GB available after macOS on an 8 GB Mac.
- Going from 8K to 32K adds only ~0.26 GB on the GPU (plus up to ~0.25 GB host compute, if the VM figure holds).
- The KV cache is not the constraint. Weights and the rest of the app are.

## Recommendation

- **Cap:** 32K on ≥16 GB Macs and 16K on 8 GB Macs. 16K holds a full 50-min session plus note and chat (~12K tokens), and the app allocates only what each prompt needs.
- **Latency is the bigger risk:** expect ~2.5× the 8K TTFT at 16K. Keep the transcript prefix cached across coach turns (reuse the context, or the llama.cpp session/prompt cache) so only the first question pays the cost.
- **Before shipping:** check peak RSS and TTFT on a real 8 GB Mac with the app's Metal path. Neither was measurable from this VM.
