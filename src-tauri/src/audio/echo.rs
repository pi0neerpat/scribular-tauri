//! AEC runs on the mic writer. The app-audio writer only publishes render frames.
use std::{
    collections::VecDeque,
    sync::{
        atomic::{
            AtomicBool, AtomicUsize,
            Ordering::{Acquire, Relaxed, Release},
        },
        Arc, Mutex, MutexGuard,
    },
    time::{Duration, Instant},
};

use crossbeam_queue::ArrayQueue;
use sonora::{AudioProcessing, Config, StreamConfig};

use crate::{diag::log::log, stt::SAMPLE_RATE};

const FRAME: usize = SAMPLE_RATE as usize / 100;
const RENDER_CAPACITY: usize = 200;
const RENDER_LOOKAHEAD: usize = 10 * FRAME;
const STARTUP_FRAMES: usize = 500;

#[cfg(test)]
mod tests;

struct Frame {
    span: usize,
    position: usize,
    pcm: [f32; FRAME],
}

pub(crate) struct RenderQueue {
    frames: ArrayQueue<Frame>,
    span: AtomicUsize,
    final_drain: Mutex<()>,
    dropped: AtomicUsize,
    active: AtomicBool,
    live: AtomicBool,
}

impl RenderQueue {
    pub(crate) fn set_live(&self, live: bool) {
        self.live.store(live, Release);
    }

    /// Call after joining the old render writer and before starting its replacement.
    pub(crate) fn invalidate_span(&self) {
        self.span.fetch_add(1, Release);
        while self.frames.pop().is_some() {}
        self.set_live(false);
    }

    /// Only taken at shutdown, never during live processing.
    pub(crate) fn final_drain(&self) -> MutexGuard<'_, ()> {
        self.final_drain
            .lock()
            .unwrap_or_else(|err| err.into_inner())
    }
}

pub(crate) struct Render {
    queue: Arc<RenderQueue>,
    span: usize,
    pending: Vec<f32>,
}

impl Render {
    pub(crate) fn new(queue: Arc<RenderQueue>) -> Self {
        queue.set_live(true);
        Self {
            span: queue.span.load(Acquire),
            queue,
            pending: Vec::with_capacity(FRAME),
        }
    }

    pub(crate) fn push(&mut self, mut position: usize, mut pcm: &[f32]) {
        if !self.queue.active.load(Relaxed) {
            return;
        }
        position -= self.pending.len();
        while !pcm.is_empty() {
            let n = (FRAME - self.pending.len()).min(pcm.len());
            self.pending.extend_from_slice(&pcm[..n]);
            pcm = &pcm[n..];
            if self.pending.len() == FRAME {
                let frame = Frame {
                    span: self.span,
                    position,
                    pcm: self.pending.as_slice().try_into().unwrap(),
                };
                if self.queue.frames.force_push(frame).is_some() {
                    self.queue.dropped.fetch_add(1, Relaxed);
                }
                self.pending.clear();
                position += FRAME;
            }
        }
    }
}

#[derive(Default)]
pub(crate) struct Echo {
    processor: Option<Box<AudioProcessing>>,
    queue: Option<Arc<RenderQueue>>,
    future: Option<Frame>,
    processed: usize,
    fed: usize,
    late: usize,
    first_render_frame: Option<usize>,
    startup_fed: usize,
    startup_late: usize,
    raw_samples: usize,
    elapsed: Duration,
    #[cfg(test)]
    fail_capture: bool,
}

impl Echo {
    pub(crate) fn start(on_call: bool) -> Self {
        #[cfg(debug_assertions)]
        let disabled = std::env::var("SCRIBULAR_AEC").as_deref() == Ok("0");
        #[cfg(not(debug_assertions))]
        let disabled = false;

        let (echo, status) = if !on_call {
            (Self::default(), "off (in_room)")
        } else if disabled {
            (Self::default(), "off (disabled_by_env)")
        } else {
            match Self::new() {
                Ok(echo) => (echo, "on (on_call)"),
                Err(error) => {
                    log(
                        "WARN",
                        "audio",
                        &format!("echo cancellation init failed: {error:?}"),
                    );
                    (Self::default(), "off (init_failed)")
                }
            }
        };
        log("INFO", "audio", &format!("echo cancellation: {status}"));
        echo
    }

    fn new() -> Result<Self, sonora::Error> {
        let stream = StreamConfig::new(SAMPLE_RATE, 1);
        let mut processor = AudioProcessing::builder()
            .capture_config(stream)
            .render_config(stream)
            .config(Config {
                echo_canceller: Some(sonora::config::EchoCanceller {
                    enforce_high_pass_filtering: false,
                    ..Default::default()
                }),
                ..Default::default()
            })
            .build();
        // The 0.3.0 builder is infallible; the stream parameter API returns a Result.
        processor.set_stream_delay_ms(0)?;
        let mut echo = Self::default();
        echo.processor = Some(Box::new(processor));
        echo.queue = Some(Arc::new(RenderQueue {
            frames: ArrayQueue::new(RENDER_CAPACITY),
            span: AtomicUsize::new(0),
            final_drain: Mutex::new(()),
            dropped: AtomicUsize::new(0),
            active: AtomicBool::new(true),
            live: AtomicBool::new(false),
        }));
        Ok(echo)
    }

    pub(crate) fn render_queue(&self) -> Option<Arc<RenderQueue>> {
        self.queue.clone()
    }

    fn frame(&mut self, render: Option<Frame>, pcm: &mut [f32]) {
        let start = Instant::now();
        let result = self.process(render, pcm);
        match result {
            Ok(()) => {
                self.processed += 1;
                self.elapsed += start.elapsed();
            }
            Err(error) => {
                log(
                    "WARN",
                    "audio",
                    &format!("echo cancellation process failed; using raw mic: {error:?}"),
                );
                self.processor = None;
                self.queue.as_ref().unwrap().active.store(false, Relaxed);
            }
        }
    }

    fn take_render(&mut self, position: usize) -> Option<Frame> {
        let queue = self.queue.as_ref().unwrap();
        let mut current = None;
        while let Some(render) = self.future.take().or_else(|| queue.frames.pop()) {
            if render.span != queue.span.load(Acquire) {
                continue;
            }
            if render.position > position {
                self.future = Some(render);
                break;
            }
            // A late frame whose slot already passed must not shift the render clock.
            if position - render.position < FRAME {
                current = Some(render);
            } else {
                self.late += 1;
                self.startup_late += usize::from(render.position < STARTUP_FRAMES * FRAME);
            }
        }
        current.filter(|render| render.span == queue.span.load(Acquire))
    }

    fn process(&mut self, render: Option<Frame>, pcm: &mut [f32]) -> Result<(), sonora::Error> {
        let processor = self.processor.as_mut().unwrap();
        let mut output = [0.; FRAME];
        // Advance the render clock once per capture frame, even across gaps.
        let input = render.as_ref().map_or(&[0.; FRAME], |frame| &frame.pcm);
        processor.process_render_f32(&[input], &mut [&mut output])?;
        processor.set_stream_delay_ms(0)?;
        #[cfg(test)]
        if self.fail_capture {
            return processor.process_capture_f32_with_config(
                &[pcm],
                &StreamConfig::new(SAMPLE_RATE, 0),
                &StreamConfig::new(SAMPLE_RATE, 1),
                &mut [&mut output],
            );
        }
        processor.process_capture_f32(&[pcm], &mut [&mut output])?;
        if render.is_some() {
            self.first_render_frame.get_or_insert(self.processed);
            self.fed += 1;
            self.startup_fed += usize::from(self.processed < STARTUP_FRAMES);
        }
        pcm.copy_from_slice(&output);
        Ok(())
    }
}

impl Drop for Echo {
    fn drop(&mut self) {
        if self.queue.is_some() {
            let first_render_ms = self
                .first_render_frame
                .map_or_else(|| "none".into(), |frame| (frame * 10).to_string());
            log("INFO", "audio", &format!(
                "echo cancellation startup: frames processed={}, render frames fed={}, render frames late={}, first matched render={} ms",
                self.processed.min(STARTUP_FRAMES), self.startup_fed, self.startup_late, first_render_ms
            ));
        }
        let dropped = self.queue.as_ref().map_or(0, |q| q.dropped.load(Relaxed));
        let average = self.elapsed.as_micros() / (self.processed as u128).max(1);
        log("INFO", "audio", &format!(
            "echo cancellation stop: frames processed={}, render frames fed={}, render frames dropped={}, render frames late={}, passthrough frames={}, average processing time={} us/frame",
            self.processed, self.fed, dropped, self.late, self.raw_samples.div_ceil(FRAME), average,
        ));
    }
}

/// Hold incomplete frames until the next read, but emit the original blocks so
/// the meter, stored chunks and live transcription all use the same timeline.
#[derive(Default)]
pub(crate) struct CaptureBlocks {
    pcm: Vec<f32>,
    blocks: VecDeque<(usize, bool)>,
    ready: usize,
}

impl CaptureBlocks {
    pub(crate) fn pending(&self) -> bool {
        self.pcm.len() - self.ready >= FRAME
    }

    pub(crate) fn push<E>(
        &mut self,
        echo: &mut Echo,
        position: usize,
        pcm: &mut Vec<f32>,
        meter: bool,
        closed: bool,
        mut emit: impl FnMut(Vec<f32>, bool) -> Result<(), E>,
    ) -> Result<(), E> {
        if echo.processor.is_none() && self.blocks.is_empty() {
            echo.raw_samples += pcm.len();
            if !pcm.is_empty() {
                emit(std::mem::take(pcm), meter)?;
            }
            return Ok(());
        }
        if !pcm.is_empty() {
            self.blocks.push_back((pcm.len(), meter));
            self.pcm.append(pcm);
        }
        while echo.processor.is_some() && self.pending() {
            let end = self.ready + FRAME;
            let render = echo.take_render(position + self.ready);
            if render.is_none()
                && !closed
                && self.pcm.len() - end < RENDER_LOOKAHEAD
                && echo.queue.as_ref().unwrap().live.load(Acquire)
            {
                break;
            }
            echo.frame(render, &mut self.pcm[self.ready..end]);
            if echo.processor.is_some() {
                self.ready = end;
            }
        }
        if closed || echo.processor.is_none() {
            if echo.processor.is_some() {
                // Count expired render published during shutdown even with no full mic frame left.
                echo.take_render(position + self.ready);
            }
            // No next frame on stop, or after a processor error: keep the raw tail.
            echo.raw_samples += self.pcm.len() - self.ready;
            self.ready = self.pcm.len();
        }
        let mut consumed = 0;
        while let Some(&(len, meter)) = self.blocks.front() {
            if consumed + len > self.ready {
                break;
            }
            self.blocks.pop_front();
            let end = consumed + len;
            emit(self.pcm[consumed..end].to_vec(), meter)?;
            consumed = end;
        }
        self.pcm.drain(..consumed);
        self.ready -= consumed;
        Ok(())
    }
}
