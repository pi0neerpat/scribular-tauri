//! The real summarizer: Gemma 4 E2B through llama.cpp.
//!
//! Only the safe path from `plans/DEPENDENCY_REVIEW_ENGINES.md` is used
//! (backend init, model load, context, tokenize, decode, sample); the calls
//! that would reach whisper's ggml are denied in `clippy.toml`.

use std::{
    num::NonZeroU32,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, OnceLock,
    },
    time::{SystemTime, UNIX_EPOCH},
};

unsafe extern "C" fn ggml_log(
    level: u32,
    _text: *const std::ffi::c_char,
    _user_data: *mut std::ffi::c_void,
) {
    match level {
        3 => crate::diag::log::log("WARN", "llama", "llama engine warning"),
        4 => crate::diag::log::log("ERROR", "llama", "llama engine error"),
        _ => {}
    }
}

use llama_cpp_2::{
    context::{params::LlamaContextParams, LlamaContext},
    llama_backend::LlamaBackend,
    llama_batch::LlamaBatch,
    model::{
        params::{LlamaModelParams, LlamaSplitMode},
        LlamaModel,
    },
    sampling::LlamaSampler,
    token::LlamaToken,
};

use super::{CoachContext, GenEvent, Generation, LlmError, Result, Summarizer, SummarizerLoader};
use crate::models::{ModelManager, ModelState, GEMMA_4_E2B};

/// Tokens per `llama_decode` call while prefilling.
const BATCH_TOKENS: usize = 2048;

/// Context cap and sampling for one model (spec 03 R21). Stop tokens come
/// from the GGUF's end-of-generation tokens.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Params {
    /// KTD3 budgets each sequence against this, capped by the trained context.
    pub context_tokens: u32,
    pub top_k: i32,
    pub top_p: f32,
    pub temperature: f32,
    pub repeat_last_n: i32,
    pub repeat_penalty: f32,
}

/// Gemma 4 E2B settings used by the note-style coach real-model run.
const GEMMA_4: Params = Params {
    context_tokens: 8192,
    top_k: 40,
    top_p: 0.9,
    temperature: 0.2,
    repeat_last_n: 64,
    repeat_penalty: 1.1,
};

/// Parameters for a manifest LLM id.
pub fn params(model_id: &str) -> Params {
    match model_id {
        GEMMA_4_E2B => GEMMA_4,
        _ => GEMMA_4,
    }
}

fn context_cap(memory: Option<u64>) -> u32 {
    if memory.is_some_and(|bytes| bytes >= 16 * 1024 * 1024 * 1024) {
        32 * 1024
    } else {
        16 * 1024
    }
}

fn engine(e: impl std::fmt::Display) -> LlmError {
    LlmError::Engine(e.to_string())
}

/// llama.cpp allows one backend per process.
fn backend() -> Result<&'static LlamaBackend> {
    static BACKEND: OnceLock<std::result::Result<LlamaBackend, String>> = OnceLock::new();
    BACKEND
        .get_or_init(|| {
            LlamaBackend::init()
                .map(|b| {
                    // Engine text can contain prompts, so retain only fixed WARN+ labels.
                    unsafe { llama_cpp_sys_2::llama_log_set(Some(ggml_log), std::ptr::null_mut()) };
                    b
                })
                .map_err(|e| e.to_string())
        })
        .as_ref()
        .map_err(|e| LlmError::Engine(e.clone()))
}

pub struct LlamaLoader {
    models: Arc<ModelManager>,
}

impl LlamaLoader {
    pub fn new(models: Arc<ModelManager>) -> Self {
        Self { models }
    }
}

impl SummarizerLoader for LlamaLoader {
    fn model_id(&self) -> String {
        self.models.selected_llm()
    }

    fn ready(&self) -> bool {
        self.models.readiness.get(&self.model_id()) == ModelState::Ready
            && self.models.summary_availability() == crate::models::SummaryAvailability::Ready
    }

    fn load(&self, id: &str) -> Result<Arc<dyn Summarizer>> {
        if self.models.readiness.get(id) != ModelState::Ready
            || self.models.summary_availability() != crate::models::SummaryAvailability::Ready
        {
            return Err(LlmError::NotReady);
        }
        let path = self.models.path(id).ok_or(LlmError::NotReady)?;
        let mut params = params(id);
        params.context_tokens = context_cap(crate::hardware::physical_memory_bytes());
        let summarizer = match LlamaSummarizer::load(&path, params) {
            Ok(model) => model,
            Err(error) => {
                self.models
                    .set_summary_availability(crate::models::SummaryAvailability::LoadFailed);
                return Err(error);
            }
        };
        if self.models.has_legacy_summary_model() {
            if let Err(error) = summarizer.smoke_test() {
                self.models
                    .set_summary_availability(crate::models::SummaryAvailability::LoadFailed);
                return Err(error);
            }
            self.models.remove_legacy_summary_model();
        }
        if self.models.summary_availability() != crate::models::SummaryAvailability::Unsupported {
            self.models
                .set_summary_availability(crate::models::SummaryAvailability::Ready);
        }
        Ok(Arc::new(summarizer))
    }
}

pub struct LlamaSummarizer {
    model: LlamaModel,
    params: Params,
}

fn model_params(virtual_mac: bool) -> LlamaModelParams {
    let params = LlamaModelParams::default();
    if virtual_mac {
        // Exclude the paravirtual Metal backend: zero GPU layers alone still creates a GPU context.
        params
            .with_n_gpu_layers(0)
            .with_split_mode(LlamaSplitMode::None)
            .with_main_gpu(-1)
    } else {
        params.with_n_gpu_layers(u32::MAX)
    }
}

impl LlamaSummarizer {
    /// Loads a GGUF on Metal, or on the guest CPU in a virtual Mac.
    pub fn load(path: &std::path::Path, params: Params) -> Result<Self> {
        let model = LlamaModel::load_from_file(
            backend()?,
            path,
            &model_params(crate::hardware::is_virtual_mac()),
        )
        .map_err(engine)?;
        Ok(Self { model, params })
    }

    fn smoke_test(&self) -> Result<()> {
        let cancel = AtomicBool::new(false);
        let mut ignore = |_: GenEvent<'_>| {};
        let output = self.generate(
            &[Generation {
                prompt:
                    "Write a brief summary of a fictional appointment about sleep and work stress."
                        .into(),
                max_tokens: 48,
            }],
            &cancel,
            &mut ignore,
        )?;
        if output.first().is_none_or(|text| text.trim().is_empty()) {
            return Err(LlmError::Engine(
                "summary model smoke test was empty".into(),
            ));
        }
        Ok(())
    }

    /// Encodes `prompt` as Gemma 4's user turn, ready for the model's reply.
    fn format(&self, prompt: &str) -> Result<Vec<LlamaToken>> {
        let text = super::format_gemma4_prompt(prompt);
        Ok(self.model.vocab().tokenize(text.as_bytes(), true, true))
    }

    fn sampler(&self, grammar: Option<&str>, temperature: Option<f32>) -> Result<LlamaSampler> {
        let seed = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| d.subsec_nanos());
        let p = &self.params;
        let grammar = grammar
            .map(|rules| LlamaSampler::grammar(&self.model, rules, "root"))
            .transpose()
            .map_err(engine)?;
        Ok(LlamaSampler::chain_simple(grammar.into_iter().chain([
            LlamaSampler::penalties(
                self.model.n_vocab(),
                p.repeat_last_n,
                p.repeat_penalty,
                0.0,
                0.0,
            ),
            LlamaSampler::top_k(p.top_k),
            LlamaSampler::top_p(p.top_p, 1),
            LlamaSampler::temp(temperature.unwrap_or(p.temperature)),
            LlamaSampler::dist(seed),
        ])))
    }
}

/// One sequence while it decodes.
struct Seq {
    sampler: LlamaSampler,
    /// Position of the next token.
    pos: i32,
    /// Where this sequence's logits sit in the last decoded batch.
    logits: i32,
    generated: usize,
    max_tokens: usize,
    /// Bytes of a UTF-8 character split across tokens.
    pending: Vec<u8>,
    out: String,
    done: bool,
}

impl Seq {
    /// Moves the complete UTF-8 prefix of `pending` to `out` and returns it.
    fn take_text(&mut self, flush: bool) -> &str {
        let valid = match std::str::from_utf8(&self.pending) {
            Ok(_) => self.pending.len(),
            Err(e) if e.error_len().is_none() && !flush => e.valid_up_to(),
            Err(_) => self.pending.len(),
        };
        let start = self.out.len();
        self.out
            .push_str(&String::from_utf8_lossy(&self.pending[..valid]));
        self.pending.drain(..valid);
        &self.out[start..]
    }
}

fn decode(ctx: &mut LlamaContext<'_>, batch: &mut LlamaBatch) -> Result<()> {
    ctx.decode(batch).map_err(engine)
}

fn prefill(
    ctx: &mut LlamaContext<'_>,
    batch: &mut LlamaBatch,
    seq: i32,
    start: usize,
    tokens: &[LlamaToken],
    cancel: &AtomicBool,
) -> Result<()> {
    for (offset, chunk) in tokens.chunks(BATCH_TOKENS).enumerate() {
        if cancel.load(Ordering::Relaxed) {
            return Err(LlmError::Cancelled);
        }
        batch.clear();
        for (index, &token) in chunk.iter().enumerate() {
            batch
                .add(
                    token,
                    (start + offset * BATCH_TOKENS + index) as i32,
                    &[seq],
                    false,
                )
                .map_err(engine)?;
        }
        decode(ctx, batch)?;
    }
    Ok(())
}

struct LlamaCoachContext<'a> {
    model: &'a LlamaSummarizer,
    ctx: LlamaContext<'a>,
    prefix: Vec<LlamaToken>,
}

impl CoachContext for LlamaCoachContext<'_> {
    fn generate(
        &mut self,
        request: &Generation,
        grammar: Option<&str>,
        temperature: Option<f32>,
        cancel: &AtomicBool,
        on_generation_start: &mut dyn FnMut(),
    ) -> Result<String> {
        let prompt = self.model.format(&request.prompt)?;
        let Some(suffix) = prompt
            .strip_prefix(self.prefix.as_slice())
            .filter(|suffix| !suffix.is_empty())
        else {
            // The tokenizer can merge across a text boundary.
            let mut started = false;
            return self
                .model
                .generate_batch(
                    std::slice::from_ref(request),
                    grammar,
                    temperature,
                    cancel,
                    &mut |event| {
                        if matches!(event, super::GenEvent::Token { .. }) && !started {
                            started = true;
                            on_generation_start();
                        }
                    },
                )
                .map(|mut outputs| outputs.remove(0));
        };
        // Sequence zero holds the shared prefix even after the chat branch advances its attention window.
        self.ctx
            .clear_kv_cache_seq(Some(1), None, None)
            .map_err(engine)?;
        self.ctx
            .copy_kv_cache_seq(0, 1, None, None)
            .map_err(engine)?;
        let mut batch = LlamaBatch::new(BATCH_TOKENS, 1);
        let last = prompt.len() - 1;
        prefill(
            &mut self.ctx,
            &mut batch,
            1,
            self.prefix.len(),
            &suffix[..suffix.len() - 1],
            cancel,
        )?;
        batch.clear();
        batch
            .add(prompt[last], last as i32, &[1], true)
            .map_err(engine)?;
        decode(&mut self.ctx, &mut batch)?;
        let mut seq =
            self.model
                .sequence(prompt.len(), 0, request.max_tokens, grammar, temperature)?;
        on_generation_start();
        self.model.sample(
            &mut self.ctx,
            &mut batch,
            std::slice::from_mut(&mut seq),
            1,
            cancel,
            &mut |_| {},
        )?;
        Ok(seq.out)
    }
}

impl Summarizer for LlamaSummarizer {
    fn context_tokens(&self) -> usize {
        self.model.n_ctx_train().min(self.params.context_tokens) as usize
    }

    fn count_tokens(&self, text: &str) -> Result<usize> {
        Ok(self
            .model
            .vocab()
            .tokenize(text.as_bytes(), false, false)
            .len())
    }

    fn prompt_tokens(&self, prompt: &str) -> Result<usize> {
        Ok(self.format(prompt)?.len())
    }

    fn coach_context(
        &self,
        prefix: &str,
        capacity: usize,
        cancel: &AtomicBool,
    ) -> Result<Option<Box<dyn CoachContext + '_>>> {
        if prefix.is_empty() {
            return Ok(None);
        }
        let text = prefix.to_owned();
        let mut prefix = self.model.vocab().tokenize(text.as_bytes(), true, true);
        // Leave a token of overlap for the tokenizer at the end of the shared prefix.
        prefix.pop();
        let params = LlamaContextParams::default()
            .with_n_ctx(NonZeroU32::new(u32::try_from(capacity).map_err(engine)?))
            .with_n_batch(BATCH_TOKENS as u32)
            .with_n_seq_max(2)
            .with_kv_unified(true);
        let mut ctx = self.model.new_context(backend()?, params).map_err(engine)?;
        prefill(
            &mut ctx,
            &mut LlamaBatch::new(BATCH_TOKENS, 1),
            0,
            0,
            &prefix,
            cancel,
        )?;
        Ok(Some(Box::new(LlamaCoachContext {
            model: self,
            ctx,
            prefix,
        })))
    }

    fn generate(
        &self,
        requests: &[Generation],
        cancel: &AtomicBool,
        on_event: &mut dyn FnMut(GenEvent<'_>),
    ) -> Result<Vec<String>> {
        self.generate_batch(requests, None, None, cancel, on_event)
    }
}

impl LlamaSummarizer {
    fn generate_batch(
        &self,
        requests: &[Generation],
        grammar: Option<&str>,
        temperature: Option<f32>,
        cancel: &AtomicBool,
        on_event: &mut dyn FnMut(GenEvent<'_>),
    ) -> Result<Vec<String>> {
        if requests.is_empty() {
            return Ok(Vec::new());
        }
        if requests.len() > BATCH_TOKENS {
            return Err(LlmError::Engine("too many sequences in one batch".into()));
        }
        let prompts = requests
            .iter()
            .map(|r| self.format(&r.prompt))
            .collect::<Result<Vec<_>>>()?;
        let per_seq = self.context_tokens();
        for (prompt, request) in prompts.iter().zip(requests) {
            if prompt.is_empty() || prompt.len() + request.max_tokens > per_seq {
                return Err(LlmError::Engine("prompt doesn't fit the context".into()));
            }
        }

        // One KV buffer holding every sequence at once (KTD5).
        let cells: usize = prompts
            .iter()
            .zip(requests)
            .map(|(p, r)| p.len() + r.max_tokens)
            .sum();
        let n_ctx = u32::try_from(cells).map_err(engine)?;
        let params = LlamaContextParams::default()
            .with_n_ctx(NonZeroU32::new(n_ctx))
            .with_n_batch(BATCH_TOKENS as u32)
            .with_n_seq_max(requests.len() as u32)
            .with_kv_unified(true);
        let mut ctx = self.model.new_context(backend()?, params).map_err(engine)?;
        let mut batch = LlamaBatch::new(BATCH_TOKENS, 1);

        // Prefill all but each prompt's last token, which goes in the
        // first shared batch so every sequence has logits to sample from.
        for (seq_id, prompt) in prompts.iter().enumerate() {
            let head = &prompt[..prompt.len() - 1];
            prefill(&mut ctx, &mut batch, seq_id as i32, 0, head, cancel)?;
        }
        batch.clear();
        let mut seqs = Vec::with_capacity(requests.len());
        for (seq_id, (prompt, request)) in prompts.iter().zip(requests).enumerate() {
            let pos = prompt.len() as i32 - 1;
            seqs.push(self.sequence(
                prompt.len(),
                batch.n_tokens(),
                request.max_tokens,
                grammar,
                temperature,
            )?);
            batch
                .add(prompt[prompt.len() - 1], pos, &[seq_id as i32], true)
                .map_err(engine)?;
        }
        decode(&mut ctx, &mut batch)?;
        for (seq, s) in seqs.iter().enumerate() {
            if s.done {
                on_event(GenEvent::Finished { seq });
            }
        }

        self.sample(&mut ctx, &mut batch, &mut seqs, 0, cancel, on_event)?;
        Ok(seqs.into_iter().map(|s| s.out).collect())
    }
    fn sequence(
        &self,
        pos: usize,
        logits: i32,
        max_tokens: usize,
        grammar: Option<&str>,
        temperature: Option<f32>,
    ) -> Result<Seq> {
        Ok(Seq {
            sampler: self.sampler(grammar, temperature)?,
            pos: pos as i32,
            logits,
            generated: 0,
            max_tokens,
            pending: Vec::new(),
            out: String::new(),
            done: max_tokens == 0,
        })
    }

    fn sample(
        &self,
        ctx: &mut LlamaContext<'_>,
        batch: &mut LlamaBatch,
        seqs: &mut [Seq],
        seq_offset: i32,
        cancel: &AtomicBool,
        on_event: &mut dyn FnMut(GenEvent<'_>),
    ) -> Result<()> {
        let vocab = self.model.vocab();
        loop {
            batch.clear();
            for (seq_id, s) in seqs.iter_mut().enumerate() {
                if s.done {
                    continue;
                }
                if cancel.load(Ordering::Relaxed) {
                    return Err(LlmError::Cancelled);
                }
                let token = s.sampler.sample(ctx, s.logits);
                if !vocab.is_eog(token) {
                    s.generated += 1;
                    let piece = vocab.token_to_piece(token, false, None);
                    s.pending.extend_from_slice(&piece);
                    let text = s.take_text(false);
                    if !text.is_empty() {
                        on_event(GenEvent::Token { seq: seq_id, text });
                    }
                }
                if vocab.is_eog(token) || s.generated >= s.max_tokens {
                    s.done = true;
                    let text = s.take_text(true);
                    if !text.is_empty() {
                        on_event(GenEvent::Token { seq: seq_id, text });
                    }
                    on_event(GenEvent::Finished { seq: seq_id });
                    continue;
                }
                s.logits = batch.n_tokens();
                batch
                    .add(token, s.pos, &[seq_offset + seq_id as i32], true)
                    .map_err(engine)?;
                s.pos += 1;
            }
            if batch.n_tokens() == 0 {
                break;
            }
            decode(ctx, batch)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn virtual_mac_excludes_metal_but_physical_mac_offloads_all_layers() {
        let guest = model_params(true);
        assert_eq!(guest.n_gpu_layers(), 0);
        assert_eq!(guest.split_mode().unwrap(), LlamaSplitMode::None);
        assert_eq!(guest.main_gpu(), -1);
        assert_eq!(model_params(false).n_gpu_layers(), i32::MAX);
    }

    #[test]
    fn gemma_4_uses_coach_sampling() {
        let p = params(GEMMA_4_E2B);
        assert_eq!(context_cap(Some(8 * 1024 * 1024 * 1024)), 16 * 1024);
        assert_eq!(context_cap(Some(16 * 1024 * 1024 * 1024)), 32 * 1024);
        assert_eq!(context_cap(None), 16 * 1024);
        assert_eq!(p.temperature, 0.2);
        assert_eq!(p.top_p, 0.9);
    }

    #[test]
    fn gemma_4_formats_a_user_turn_without_thinking() {
        assert_eq!(
            crate::llm::format_gemma4_user_prompt("  summarize this  "),
            "<|turn>user\nsummarize this\n<turn|>\n<|turn>model\n"
        );
    }

    #[test]
    #[ignore = "requires a local Gemma 4 E2B GGUF"]
    fn gemma_4_coach_grammar_and_cache_prefix() {
        let path = std::env::var_os("SCRIBULAR_GEMMA_GGUF").expect("set SCRIBULAR_GEMMA_GGUF");
        let params = LlamaModelParams::default().with_vocab_only(true);
        let model = LlamaModel::load_from_file(backend().unwrap(), path, &params).unwrap();
        use llama_cpp_2::token::{data::LlamaTokenData, data_array::LlamaTokenDataArray};

        let vocab = model.vocab();
        for (mode, end) in [("EDIT", "NOTE"), ("REPLY", "REPLY")] {
            for (body, allowed) in [
                ("[<3/10] at [10:00]", true),
                ("[[DELETE]]", false),
                ("<[[", false),
            ] {
                let text = format!("MODE: {mode}\n{body}\n<<END_OF_{end}>>");
                let mut grammar = LlamaSampler::grammar(
                    &model,
                    crate::coach::session::NOTE_OR_REPLY_GRAMMAR,
                    "root",
                )
                .expect("session coach grammar compiles");
                let accepted = vocab
                    .tokenize(text.as_bytes(), false, false)
                    .into_iter()
                    .chain([vocab.eos()])
                    .all(|token| {
                        let mut candidates = LlamaTokenDataArray::new(
                            vec![LlamaTokenData::new(token, 0.0, 0.0)],
                            true,
                        );
                        grammar.apply(&mut candidates);
                        let allowed = candidates.data[0].logit().is_finite();
                        if allowed {
                            grammar.accept(token);
                        }
                        allowed
                    });
                assert_eq!(accepted, allowed, "{text}");
            }
        }

        let prefix = crate::llm::format_gemma4_system_prefix(
            "Rules.\n\nTranscript:\nClient discussed sleep.",
        );
        let prompt = crate::llm::format_gemma4_coach_prompt(&prefix, &[("user", "Hi.")], true);
        let prefix_tokens = vocab.tokenize(prefix.as_bytes(), true, true);
        let prompt_tokens = vocab.tokenize(prompt.as_bytes(), true, true);
        assert!(prompt_tokens.starts_with(&prefix_tokens));

        let delimiter = vocab.tokenize(b"<channel|>", false, true);
        assert_eq!(delimiter.len(), 1);
        assert_eq!(
            vocab.token_to_piece(delimiter[0], false, None),
            b"<channel|>"
        );
    }

    #[test]
    fn unavailable_summary_states_block_ready_models() {
        for state in [
            crate::models::SummaryAvailability::Unsupported,
            crate::models::SummaryAvailability::LoadFailed,
        ] {
            let models = Arc::new(ModelManager::new(
                std::env::temp_dir().join(format!("scribular-loader-{state:?}")),
                crate::models::manifest(),
            ));
            models.readiness.set(GEMMA_4_E2B, ModelState::Ready);
            models.set_summary_availability(state);
            let loader = LlamaLoader::new(models);

            assert!(!loader.ready());
            assert!(matches!(loader.load(GEMMA_4_E2B), Err(LlmError::NotReady)));
        }
    }
}
