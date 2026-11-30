//! The real transcriber: whisper-base through whisper.cpp with Metal.
//!
//! whisper.cpp and its ggml link statically into the main binary
//! (`plans/DEPENDENCY_REVIEW_ENGINES.md`, fallback A). Settings match the
//! `whisper-cli --suppress-nst` run the Electron app spawned.

use std::{
    ffi::c_void,
    path::Path,
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
};

unsafe extern "C" fn ggml_log(
    level: u32,
    _text: *const std::ffi::c_char,
    _user_data: *mut std::ffi::c_void,
) {
    match level {
        3 => crate::diag::log::log("WARN", "whisper", "speech engine warning"),
        4 => crate::diag::log::log("ERROR", "whisper", "speech engine error"),
        _ => {}
    }
}

fn install_engine_logs() {
    static INSTALL: std::sync::Once = std::sync::Once::new();
    INSTALL.call_once(|| unsafe {
        whisper_rs::set_log_callback(Some(ggml_log), std::ptr::null_mut());
        whisper_rs_sys::ggml_log_set(Some(ggml_log), std::ptr::null_mut());
    });
}

use sonora_agc2::vad_wrapper::VoiceActivityDetectorWrapper;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

use super::{Result, SttError, Transcriber, TranscriberLoader, TranscriptSegment, SAMPLE_RATE};
use crate::models::{ModelManager, ModelState, WHISPER_BASE};

/// whisper-cli defaults: beam search of 5, English, at most 4 threads.
const BEAM_SIZE: i32 = 5;
const LANGUAGE: &str = "en";
const MAX_THREADS: usize = 4;
const VAD_FRAME: usize = SAMPLE_RATE as usize / 100;
const VOICE_THRESHOLD: f32 = 0.8;
const TIMESTAMP_MARGIN_CS: i64 = 20;

fn engine(e: impl std::fmt::Display) -> SttError {
    SttError::Engine(e.to_string())
}

pub struct WhisperLoader {
    models: Arc<ModelManager>,
}

impl WhisperLoader {
    pub fn new(models: Arc<ModelManager>) -> Self {
        Self { models }
    }
}

impl TranscriberLoader for WhisperLoader {
    fn ready(&self) -> bool {
        self.models.readiness.get(WHISPER_BASE) == ModelState::Ready
    }

    fn load(&self) -> Result<Arc<dyn Transcriber>> {
        if self.models.readiness.get(WHISPER_BASE) != ModelState::Ready {
            return Err(SttError::NotReady);
        }
        let path = self.models.path(WHISPER_BASE).ok_or(SttError::NotReady)?;
        Ok(Arc::new(WhisperTranscriber::load(&path)?))
    }
}

pub struct WhisperTranscriber {
    ctx: WhisperContext,
}

impl WhisperTranscriber {
    /// Loads a ggml whisper model on the GPU.
    pub fn load(path: &Path) -> Result<Self> {
        install_engine_logs();
        let ctx = WhisperContext::new_with_params(path, WhisperContextParameters::default())
            .map_err(engine)?;
        Ok(Self { ctx })
    }
}

/// whisper.cpp polls this between graph computations while `full` runs.
unsafe extern "C" fn aborted(cancel: *mut c_void) -> bool {
    // SAFETY: `transcribe` points this at its `cancel` borrow, which outlives
    // the `full` call that is the only caller.
    unsafe { &*(cancel as *const AtomicBool) }.load(Ordering::Relaxed)
}

impl Transcriber for WhisperTranscriber {
    fn transcribe(&self, samples: &[f32], cancel: &AtomicBool) -> Result<Vec<TranscriptSegment>> {
        if cancel.load(Ordering::Relaxed) {
            return Err(SttError::Cancelled);
        }
        if samples.is_empty() {
            return Ok(Vec::new());
        }

        let mut vad =
            VoiceActivityDetectorWrapper::new(sonora_simd::detect_backend(), SAMPLE_RATE as i32);
        let mut voiced = Vec::with_capacity(samples.len().div_ceil(VAD_FRAME));
        for samples in samples.chunks(VAD_FRAME) {
            if cancel.load(Ordering::Relaxed) {
                return Err(SttError::Cancelled);
            }
            // Sonora's detector takes float samples on the signed 16-bit PCM scale.
            let mut frame = [0.0; VAD_FRAME];
            for (out, sample) in frame.iter_mut().zip(samples) {
                *out = sample * 32768.0;
            }
            voiced.push(vad.analyze(&frame) >= VOICE_THRESHOLD);
        }
        if cancel.load(Ordering::Relaxed) {
            return Err(SttError::Cancelled);
        }
        if !voiced.contains(&true) {
            return Ok(Vec::new());
        }

        let mut params = FullParams::new(SamplingStrategy::BeamSearch {
            beam_size: BEAM_SIZE,
            patience: -1.0,
        });
        let threads = std::thread::available_parallelism().map_or(MAX_THREADS, |n| n.get());
        params.set_n_threads(threads.min(MAX_THREADS) as i32);
        params.set_language(Some(LANGUAGE));
        params.set_suppress_nst(true);
        params.set_print_progress(false);
        params.set_print_realtime(false);
        params.set_print_timestamps(false);
        params.set_print_special(false);
        // SAFETY: `aborted` only reads the AtomicBool, and `cancel` outlives
        // `params`, which is consumed by the `full` call below.
        unsafe {
            params.set_abort_callback(Some(aborted));
            params.set_abort_callback_user_data(cancel as *const AtomicBool as *mut c_void);
        }

        let mut state = self.ctx.create_state().map_err(engine)?;
        let ran = state.full(params, samples);
        if cancel.load(Ordering::Relaxed) {
            return Err(SttError::Cancelled);
        }
        ran.map_err(engine)?;

        state
            .as_iter()
            .filter(|s| {
                // Whisper's centiseconds align with VAD frames. Allow for timestamp imprecision.
                let start = s
                    .start_timestamp()
                    .saturating_sub(TIMESTAMP_MARGIN_CS)
                    .max(0) as usize;
                let end = s.end_timestamp().saturating_add(TIMESTAMP_MARGIN_CS).max(0) as usize;
                voiced
                    .get(start..end.min(voiced.len()))
                    .is_some_and(|frames| frames.contains(&true))
            })
            .map(|s| {
                // whisper reports centiseconds.
                Ok(TranscriptSegment {
                    start_ms: s.start_timestamp() * 10,
                    end_ms: s.end_timestamp() * 10,
                    text: s.to_str_lossy().map_err(engine)?.trim().to_string(),
                })
            })
            .collect()
    }
}
