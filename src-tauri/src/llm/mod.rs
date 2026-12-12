//! The on-device LLM behind the [`Summarizer`] trait (KTD9), so the job,
//! queue and cancel logic can be tested with a fake engine.

pub mod prompt;

#[cfg(not(feature = "fake-engines"))]
pub mod llama;

#[cfg(all(feature = "remote-llm", not(feature = "fake-engines")))]
pub mod remote;

use std::{
    fmt,
    sync::{atomic::AtomicBool, Arc},
};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LlmError {
    /// The cancel token was set; no output is kept.
    Cancelled,
    /// The model isn't downloaded and verified yet.
    NotReady,
    Engine(String),
}

impl fmt::Display for LlmError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Cancelled => f.write_str("cancelled"),
            Self::NotReady => f.write_str("The summary model isn't downloaded yet."),
            Self::Engine(e) => write!(f, "summary model error: {e}"),
        }
    }
}

impl std::error::Error for LlmError {}

pub type Result<T> = std::result::Result<T, LlmError>;

/// What [`Summarizer::generate`] reports while it decodes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GenEvent<'a> {
    /// Sequence `seq` produced `text` (one token's worth of UTF-8).
    Token { seq: usize, text: &'a str },
    /// Sequence `seq` hit end-of-turn or its `max_tokens`.
    Finished { seq: usize },
}

/// One completion request in a batch.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Generation {
    /// The user turn; the engine wraps it in the model's chat template.
    pub prompt: String,
    /// Stop after this many generated tokens even without end-of-turn.
    pub max_tokens: usize,
}

pub trait CoachContext {
    fn generate(
        &mut self,
        request: &Generation,
        grammar: Option<&str>,
        cancel: &AtomicBool,
    ) -> Result<String>;
}

pub trait Summarizer: Send + Sync {
    fn coach_context(
        &self,
        _prefix: &str,
        _capacity: usize,
        _cancel: &AtomicBool,
    ) -> Result<Option<Box<dyn CoachContext + '_>>> {
        Ok(None)
    }

    /// Tokens per sequence the context holds (prompt plus output).
    fn context_tokens(&self) -> usize;

    /// Tokens in `text` on its own, as the model's tokenizer counts them.
    fn count_tokens(&self, text: &str) -> Result<usize>;

    /// Tokens `prompt` occupies once wrapped in the chat template.
    fn prompt_tokens(&self, prompt: &str) -> Result<usize>;

    /// Decodes every request as a parallel sequence in one batch and returns
    /// the outputs in request order, reporting tokens and finished sequences
    /// through `on_event`. Checks `cancel` on every token and returns `Cancelled` once set.
    fn generate(
        &self,
        requests: &[Generation],
        cancel: &AtomicBool,
        on_event: &mut dyn FnMut(GenEvent<'_>),
    ) -> Result<Vec<String>>;
}

/// Loads the summarizer on demand, so the model only takes memory once a
/// job needs it (KTD5).
pub trait SummarizerLoader: Send + Sync {
    /// The model selected for new jobs and recorded on their sessions.
    /// The queue snapshots this id and reloads when it changes.
    fn model_id(&self) -> String;

    /// Whether the selected model has downloaded and passed verification.
    fn ready(&self) -> bool {
        true
    }

    /// Loads this id, returning [`LlmError::NotReady`] unless it is verified.
    fn load(&self, model_id: &str) -> Result<Arc<dyn Summarizer>>;
}
