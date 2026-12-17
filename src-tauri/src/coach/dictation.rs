use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

use crate::{
    audio::{resample::Resampler, ring, AudioError, Capture, Format, Microphone, Privacy},
    stt::{SttError, TranscriberLoader},
    text::clean_transcript,
};

const MAX_SAMPLES: usize = 1_920_000;
pub(crate) const BUSY: &str = "Stop your session recording before using voice input.";
pub(crate) const CANCELLED: &str = "Voice input was cancelled.";
pub(crate) type LevelCallback = Box<dyn FnMut(f32) + Send>;

pub(crate) struct CoachDictation {
    mic: Arc<dyn Microphone>,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    generation: u64,
    active: Option<Dictation>,
}

struct Dictation {
    id: u64,
    cancel: Arc<AtomicBool>,
    recording: Option<Recording>,
}

struct Recording {
    capture: Box<dyn Capture>,
    reader: JoinHandle<Vec<f32>>,
}

impl State {
    fn cancel(&mut self) {
        if let Some(active) = self.active.take() {
            active.cancel.store(true, Ordering::Relaxed);
        }
    }
}

impl CoachDictation {
    pub(crate) fn new(mic: Arc<dyn Microphone>) -> Self {
        Self {
            mic,
            state: Mutex::default(),
        }
    }

    #[cfg(test)]
    fn start(&self, recorder_busy: bool, stt: &dyn TranscriberLoader) -> Result<u64, String> {
        let id = self.reserve(recorder_busy, stt)?;
        self.start_reserved(id, None)
    }

    pub(crate) fn reserve(
        &self,
        recorder_busy: bool,
        stt: &dyn TranscriberLoader,
    ) -> Result<u64, String> {
        if recorder_busy {
            return Err(BUSY.into());
        }
        if !stt.ready() {
            return Err(SttError::NotReady.to_string());
        }
        let mut state = self.state.lock().unwrap();
        state.cancel();
        let id = state
            .generation
            .checked_add(1)
            .ok_or("Voice input ID exhausted.")?;
        state.generation = id;
        state.active = Some(Dictation {
            id,
            cancel: Arc::new(AtomicBool::new(false)),
            recording: None,
        });
        Ok(id)
    }

    pub(crate) fn start_reserved(
        &self,
        id: u64,
        on_level: Option<LevelCallback>,
    ) -> Result<u64, String> {
        let cancel = {
            let state = self.state.lock().unwrap();
            let active = state
                .active
                .as_ref()
                .filter(|active| active.id == id)
                .ok_or(CANCELLED)?;
            Arc::clone(&active.cancel)
        };
        let recording = self.open(cancel, on_level);
        let mut state = self.state.lock().unwrap();
        let active = state
            .active
            .as_mut()
            .filter(|active| active.id == id)
            .ok_or(CANCELLED)?;
        match recording {
            Ok(recording) => {
                active.recording = Some(recording);
                Ok(id)
            }
            Err(error) => {
                state.active = None;
                Err(error)
            }
        }
    }

    fn open(
        &self,
        cancel: Arc<AtomicBool>,
        on_level: Option<LevelCallback>,
    ) -> Result<Recording, String> {
        let (sink, consumer) = ring::ring(1 << 17);
        let capture = self.mic.open(sink).map_err(|error| match error {
            AudioError::PermissionDenied(Privacy::Microphone) => {
                "Microphone access is off. Allow Scribular in System Settings ▸ Privacy & Security ▸ Microphone.".into()
            }
            AudioError::NoInputDevice => "No microphone found.".into(),
            other => other.to_string(),
        })?;
        let format = capture.format();
        if format.sample_rate == 0 || format.channels == 0 {
            return Err("The microphone reported an invalid audio format.".into());
        }
        let reader = thread::Builder::new()
            .name("coach-dictation".into())
            .spawn(move || collect_samples(consumer, format, &cancel, on_level))
            .map_err(|error| error.to_string())?;
        Ok(Recording { capture, reader })
    }

    pub(crate) fn stop_and_transcribe(
        &self,
        id: u64,
        stt: Arc<dyn TranscriberLoader>,
    ) -> Result<String, String> {
        let (reader, cancel) = {
            let mut state = self.state.lock().unwrap();
            let active = state
                .active
                .as_mut()
                .filter(|active| active.id == id)
                .ok_or(CANCELLED)?;
            let Recording { capture, reader } = active.recording.take().ok_or(CANCELLED)?;
            drop(capture);
            (reader, Arc::clone(&active.cancel))
        };

        let result = reader
            .join()
            .map_err(|_| "Couldn't collect voice input.".into())
            .and_then(|samples| transcribe(&samples, stt.as_ref(), &cancel));

        let mut state = self.state.lock().unwrap();
        if state.active.as_ref().is_some_and(|active| active.id == id) {
            state.active = None;
            result
        } else {
            Err(CANCELLED.into())
        }
    }

    pub(crate) fn cancel(&self) {
        self.state.lock().unwrap().cancel();
    }

    pub(crate) fn cancel_id(&self, id: u64) {
        let mut state = self.state.lock().unwrap();
        if state.active.as_ref().is_some_and(|active| active.id == id) {
            state.cancel();
        }
    }
}

fn collect_samples(
    mut consumer: ring::Consumer,
    format: Format,
    cancel: &AtomicBool,
    mut on_level: Option<LevelCallback>,
) -> Vec<f32> {
    let mut resampler = Resampler::new(format);
    let mut raw = Vec::new();
    let mut converted = Vec::new();
    let mut samples = Vec::new();
    let mut sum_sq = 0.0;
    let mut count = 0;
    let mut last_level = Instant::now();
    while !cancel.load(Ordering::Relaxed) {
        raw.clear();
        let drained = consumer.drain(&mut raw);
        converted.clear();
        resampler.process(&raw, &mut converted);
        samples.extend_from_slice(&converted[..converted.len().min(MAX_SAMPLES - samples.len())]);
        if drained.closed || samples.len() == MAX_SAMPLES {
            break;
        }
        if let Some(on_level) = on_level.as_mut() {
            sum_sq += converted.iter().map(|sample| sample * sample).sum::<f32>();
            count += converted.len();
            let now = Instant::now();
            if now.duration_since(last_level) >= Duration::from_millis(33) {
                let rms = if count > 0 {
                    (sum_sq / count as f32).sqrt().clamp(0.0, 1.0)
                } else {
                    0.0
                };
                if cancel.load(Ordering::Relaxed) {
                    break;
                }
                on_level(rms);
                last_level = now;
                sum_sq = 0.0;
                count = 0;
            }
        }
        thread::sleep(Duration::from_millis(5));
    }
    samples
}

fn transcribe(
    samples: &[f32],
    stt: &dyn TranscriberLoader,
    cancel: &AtomicBool,
) -> Result<String, String> {
    if cancel.load(Ordering::Relaxed) {
        return Err(CANCELLED.into());
    }
    if samples.is_empty() {
        return Ok(String::new());
    }
    let engine = stt.load().map_err(|error| error.to_string())?;
    if cancel.load(Ordering::Relaxed) {
        return Err(CANCELLED.into());
    }
    let segments = engine
        .transcribe(samples, cancel)
        .map_err(|error| match error {
            SttError::Cancelled => CANCELLED.into(),
            other => other.to_string(),
        })?;
    let joined = segments
        .iter()
        .map(|segment| segment.text.trim())
        .filter(|text| !text.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    Ok(clean_transcript(&joined).trim().to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        engines::fake::{FakeMicrophone, FakeSource, FakeTranscriber, FakeTranscriberLoader},
        stt::{self, Transcriber, TranscriptSegment},
    };
    fn microphone(format: Format) -> (CoachDictation, Arc<FakeSource>) {
        let source = Arc::new(FakeSource::new(format));
        let dictation = CoachDictation::new(Arc::new(FakeMicrophone(Arc::clone(&source))));
        (dictation, source)
    }

    #[test]
    fn reports_rms_for_sound_and_silence() {
        let (mut producer, consumer) = ring::ring(2048);
        let format = Format {
            sample_rate: 16_000,
            channels: 1,
        };
        let (send, receive) = std::sync::mpsc::channel();
        producer.push(&[0.25; 1024]);
        let reader = thread::spawn(move || {
            collect_samples(
                consumer,
                format,
                &AtomicBool::new(false),
                Some(Box::new(move |rms| {
                    let _ = send.send(rms);
                })),
            )
        });
        let sound = receive.recv_timeout(Duration::from_secs(2));
        producer.push(&[0.0; 1024]);
        let silence = receive.recv_timeout(Duration::from_secs(2));
        drop(producer);
        reader.join().unwrap();
        assert_eq!(sound.unwrap(), 0.25);
        assert_eq!(silence.unwrap(), 0.0);
    }

    #[test]
    fn resamples_and_cleans_transcript() {
        let (dictation, source) = microphone(Format {
            sample_rate: 48_000,
            channels: 2,
        });
        let engine = Arc::new(FakeTranscriber::new(
            [" [music] Hello  ", " ", " world! "]
                .into_iter()
                .map(|text| TranscriptSegment {
                    start_ms: 0,
                    end_ms: 0,
                    text: text.into(),
                })
                .collect(),
        ));
        let stt: Arc<dyn TranscriberLoader> = Arc::new(FakeTranscriberLoader(Arc::clone(&engine)));
        let id = dictation.start(false, stt.as_ref()).unwrap();
        assert!(source.feed(&vec![0.1; 96_000]));
        assert_eq!(
            dictation.stop_and_transcribe(id, stt).unwrap(),
            "Hello world!"
        );
        assert_eq!(engine.calls(), [16_000]);
        assert!(!source.is_open());
    }

    #[test]
    fn limits_audio_sent_to_speech_model() {
        let (dictation, source) = microphone(Format {
            sample_rate: 16_000,
            channels: 1,
        });
        let engine = Arc::new(FakeTranscriber::new(vec![]));
        let stt: Arc<dyn TranscriberLoader> = Arc::new(FakeTranscriberLoader(Arc::clone(&engine)));
        let id = dictation.start(false, stt.as_ref()).unwrap();
        let block = vec![0.1; 64_000];
        for _ in 0..=MAX_SAMPLES / block.len() {
            assert!(source.feed(&block));
        }
        dictation.stop_and_transcribe(id, stt).unwrap();
        assert_eq!(engine.calls(), [MAX_SAMPLES]);
    }

    struct Unready;

    impl TranscriberLoader for Unready {
        fn ready(&self) -> bool {
            false
        }

        fn load(&self) -> stt::Result<Arc<dyn Transcriber>> {
            panic!("an unready model cannot be loaded");
        }
    }

    #[test]
    fn rejects_busy_unready_and_denied_microphone() {
        let (dictation, source) = microphone(Format {
            sample_rate: 16_000,
            channels: 1,
        });
        let stt = FakeTranscriberLoader(Arc::new(FakeTranscriber::new(vec![])));
        assert_eq!(dictation.start(true, &stt).unwrap_err(), BUSY);
        assert_eq!(
            dictation.start(false, &Unready).unwrap_err(),
            "The speech model isn't downloaded yet."
        );
        assert_eq!(source.opened.load(Ordering::Relaxed), 0);
        source.deny.store(true, Ordering::Relaxed);
        assert_eq!(
            dictation.start(false, &stt).unwrap_err(),
            "Microphone access is off. Allow Scribular in System Settings ▸ Privacy & Security ▸ Microphone."
        );
    }

    #[test]
    fn cancels_capture_and_ignores_stale_stops() {
        let (dictation, source) = microphone(Format {
            sample_rate: 16_000,
            channels: 1,
        });
        let engine = Arc::new(FakeTranscriber::new(vec![]));
        let stt: Arc<dyn TranscriberLoader> = Arc::new(FakeTranscriberLoader(Arc::clone(&engine)));
        let first = dictation.start(false, stt.as_ref()).unwrap();
        dictation.cancel();
        assert!(!source.is_open());
        let second = dictation.start(false, stt.as_ref()).unwrap();
        assert!(second > first);
        dictation.cancel_id(first);
        assert_eq!(
            dictation
                .stop_and_transcribe(first, Arc::clone(&stt))
                .unwrap_err(),
            CANCELLED
        );
        assert!(source.is_open());
        assert_eq!(dictation.stop_and_transcribe(second, stt).unwrap(), "");
        assert!(engine.calls().is_empty());
    }

    #[test]
    fn cancelled_start_never_opens_microphone() {
        let (dictation, source) = microphone(Format {
            sample_rate: 16_000,
            channels: 1,
        });
        let stt = FakeTranscriberLoader(Arc::new(FakeTranscriber::new(vec![])));
        let id = dictation.reserve(false, &stt).unwrap();
        dictation.cancel();
        assert_eq!(dictation.start_reserved(id, None).unwrap_err(), CANCELLED);
        assert_eq!(source.opened.load(Ordering::Relaxed), 0);
    }

    #[test]
    fn cancels_in_flight_transcription() {
        let (dictation, source) = microphone(Format {
            sample_rate: 16_000,
            channels: 1,
        });
        let dictation = Arc::new(dictation);
        let engine = Arc::new(FakeTranscriber::new(vec![]));
        engine.hold.store(true, Ordering::SeqCst);
        let stt: Arc<dyn TranscriberLoader> = Arc::new(FakeTranscriberLoader(Arc::clone(&engine)));
        let id = dictation.start(false, stt.as_ref()).unwrap();
        assert!(source.feed(&[0.1; 160]));
        let worker = {
            let dictation = Arc::clone(&dictation);
            thread::spawn(move || dictation.stop_and_transcribe(id, stt))
        };
        let deadline = Instant::now() + Duration::from_secs(2);
        while engine.calls().is_empty() && Instant::now() < deadline {
            thread::sleep(Duration::from_millis(2));
        }
        let called = !engine.calls().is_empty();
        let open = source.is_open();
        dictation.cancel();
        engine.hold.store(false, Ordering::SeqCst);
        assert_eq!(worker.join().unwrap().unwrap_err(), CANCELLED);
        assert!(called);
        assert!(!open);
    }
}
