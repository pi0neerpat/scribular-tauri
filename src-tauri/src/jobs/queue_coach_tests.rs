use super::*;
use crate::{
    coach::{compile, practice::PRACTICE_SOURCE},
    llm::{GenEvent, Generation},
    store::{key::MemoryKeyStore, InputMode, NewSession, SessionPatch},
};
use std::{
    path::PathBuf,
    sync::{atomic::AtomicUsize, mpsc, OnceLock},
};

const WAIT: Duration = Duration::from_secs(5);
const STYLE: &str = "default-therapy-dora";
const INSTRUCTIONS: &str = "Practice job instructions";
const BEST: &str =
    "Preamble\nData:\nThe client took a break.\nAssessment:\nThe client found it helpful.";
const PASS: &str = "Data:\nThe client took a break.\nAssessment:\nThe client found it helpful.";

struct TestStore(PathBuf);

impl TestStore {
    fn new() -> (Self, Arc<Store>) {
        static NEXT: AtomicUsize = AtomicUsize::new(0);
        let fixture = Self(std::env::temp_dir().join(format!(
            "scribular-practice-{}-{}.db",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        )));
        let store = Store::open(&fixture.0, &MemoryKeyStore::with_key([7; 32])).unwrap();
        (fixture, Arc::new(store))
    }
}

impl Drop for TestStore {
    fn drop(&mut self) {
        for suffix in ["", "-shm", "-wal"] {
            let _ = std::fs::remove_file(format!("{}{suffix}", self.0.display()));
        }
    }
}

struct TestLogDir(PathBuf);

impl Drop for TestLogDir {
    fn drop(&mut self) {
        crate::diag::log::reset_for_tests();
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

struct Silent;

impl JobEvents for Silent {
    fn progress(&self, _: SessionProgress) {}
    fn summary_delta(&self, _: crate::jobs::SummaryDelta) {}
    fn segments(&self, _: crate::jobs::SessionSegments) {}
}

struct AvailabilityChanged(mpsc::Sender<()>);

impl JobEvents for AvailabilityChanged {
    fn progress(&self, _: SessionProgress) {}
    fn summary_delta(&self, _: crate::jobs::SummaryDelta) {}
    fn segments(&self, _: crate::jobs::SessionSegments) {}
    fn summary_queue_changed(&self) {
        self.0.send(()).unwrap();
    }
}

struct CoachCancelled(mpsc::Sender<()>);

impl JobEvents for CoachCancelled {
    fn progress(&self, _: SessionProgress) {}
    fn summary_delta(&self, _: crate::jobs::SummaryDelta) {}
    fn segments(&self, _: crate::jobs::SessionSegments) {}
    fn session_coach_cancelled(&self) {
        self.0.send(()).unwrap();
    }
}

struct Scripted {
    attempts: AtomicUsize,
    prefills: AtomicUsize,
    calls: Mutex<Vec<Vec<String>>>,
    limits: Mutex<Vec<Vec<usize>>>,
    first: Mutex<Option<(mpsc::Sender<()>, mpsc::Receiver<()>)>>,
    pass: bool,
}

impl Summarizer for Scripted {
    fn coach_context(
        &self,
        _: &str,
        _: usize,
        _: &AtomicBool,
    ) -> crate::llm::Result<Option<Box<dyn crate::llm::CoachContext + '_>>> {
        self.prefills.fetch_add(1, Ordering::Relaxed);
        Ok(None)
    }

    fn context_tokens(&self) -> usize {
        1906
    }

    fn count_tokens(&self, text: &str) -> crate::llm::Result<usize> {
        Ok(text.split_whitespace().count())
    }

    fn prompt_tokens(&self, text: &str) -> crate::llm::Result<usize> {
        self.count_tokens(text)
    }

    fn generate(
        &self,
        requests: &[Generation],
        cancel: &AtomicBool,
        on_event: &mut dyn FnMut(GenEvent<'_>),
    ) -> crate::llm::Result<Vec<String>> {
        if requests[0].prompt.contains("Current request:") {
            on_event(GenEvent::Token { seq: 0, text: "." });
        }
        self.calls
            .lock()
            .unwrap()
            .push(requests.iter().map(|r| r.prompt.clone()).collect());
        self.limits
            .lock()
            .unwrap()
            .push(requests.iter().map(|r| r.max_tokens).collect());
        let prompt = &requests[0].prompt;
        if !prompt.contains(INSTRUCTIONS) {
            return Ok(vec!["Real summary.".into()]);
        }
        if !prompt.contains("Combine them into a single") {
            assert!(requests.len() > 1);
            return Ok(vec!["Intermediate practice note.".into(); requests.len()]);
        }
        let index = self.attempts.fetch_add(1, Ordering::Relaxed);
        if index == 0 {
            if let Some((arrived, release)) = self.first.lock().unwrap().take() {
                arrived.send(()).unwrap();
                release.recv_timeout(WAIT).unwrap();
            }
        }
        if cancel.load(Ordering::Relaxed) {
            return Err(LlmError::Cancelled);
        }
        let answer = match index {
            0 => BEST,
            2 if self.pass => PASS,
            _ => "Incomplete note.",
        };
        Ok(vec![answer.into()])
    }
}

struct Loader(Arc<Scripted>);

impl SummarizerLoader for Loader {
    fn model_id(&self) -> String {
        "fixture".into()
    }

    fn load(&self, _: &str) -> crate::llm::Result<Arc<dyn Summarizer>> {
        Ok(self.0.clone())
    }
}

fn fixture_job() -> (PracticeJob, mpsc::Receiver<PracticeResult>) {
    static LONG_TRANSCRIPT: OnceLock<String> = OnceLock::new();
    let spec = crate::coach::test_style();
    let transcript = LONG_TRANSCRIPT.get_or_init(|| PRACTICE_SOURCE.transcript.repeat(15));
    let (done, result) = mpsc::channel();
    let job = PracticeJob {
        instructions: format!("{INSTRUCTIONS}\n{}", compile(&spec).unwrap()),
        spec,
        source: PracticeSource {
            transcript,
            ..PRACTICE_SOURCE
        },
        cancel: Arc::default(),
        progress: Box::new(|_| {}),
        complete: Box::new(move |note| {
            let _ = done.send(note);
        }),
    };
    (job, result)
}

fn engine(pass: bool) -> (Arc<Scripted>, mpsc::Receiver<()>, mpsc::Sender<()>) {
    let (arrived, started) = mpsc::channel();
    let (release, wait) = mpsc::channel();
    (
        Arc::new(Scripted {
            attempts: AtomicUsize::new(0),
            prefills: AtomicUsize::new(0),
            calls: Mutex::default(),
            limits: Mutex::default(),
            first: Mutex::new(Some((arrived, wait))),
            pass,
        }),
        started,
        release,
    )
}

#[test]
fn practice_uses_chunk_and_combine_with_retries_and_real_work_first() {
    for pass in [true, false] {
        let (_db, store) = TestStore::new();
        let (engine, started, release) = engine(pass);
        let queue = JobQueue::new(
            store.clone(),
            Arc::new(Loader(engine.clone())),
            Arc::new(Silent),
        );
        let (job, result) = fixture_job();
        let instructions = job.instructions.clone();
        queue.enqueue_practice(job).unwrap();
        started.recv_timeout(WAIT).unwrap();

        let real = store
            .create_session(&NewSession {
                title: "Real session".into(),
                input_mode: InputMode::Mic,
                prompt_id: Some(STYLE.into()),
                model_id: None,
            })
            .unwrap();
        store
            .save_transcript(&real.id, &"transcript ".repeat(100), 1_000)
            .unwrap();
        store
            .set_status(&real.id, SessionStatus::Done, None)
            .unwrap();
        queue.regenerate(&real.id, STYLE).unwrap();
        assert!(
            matches!(queue.enqueue_practice(fixture_job().0), Err(error) if error == crate::coach::CoachBlock::Busy.message())
        );
        release.send(()).unwrap();

        let note = result.recv_timeout(WAIT).unwrap().unwrap();
        assert_eq!(note.total, 9);
        assert_eq!(note.passed, if pass { 9 } else { 8 });
        assert_eq!(note.text, if pass { PASS } else { BEST });
        let calls = engine.calls.lock().unwrap();
        assert_eq!(calls.len(), 7);
        assert!(
            calls[0].len() > 1
                && calls[0]
                    .iter()
                    .all(|prompt| prompt.starts_with(&instructions))
        );
        assert!(
            calls[1][0].starts_with(&instructions)
                && calls[1][0].contains("Intermediate practice note.")
        );
        assert!(
            !calls[2][0].contains(INSTRUCTIONS),
            "the real summary runs before attempt two"
        );
        assert!(calls[3][0].contains(practice::Check::NoPreamble.correction()));
        assert!(calls[5][0].contains(practice::Check::SectionsPresent.correction()));
        let limits = engine.limits.lock().unwrap();
        assert_eq!(limits[1][0], practice::NOTE_TOKENS);
        assert!(
            limits[2][0] > practice::NOTE_TOKENS,
            "real summaries keep their context budget"
        );
        assert_eq!(
            store.get_session(&real.id).unwrap().unwrap().summary,
            "Real summary."
        );
        assert_eq!(store.list_sessions().unwrap().len(), 1);
        assert!(store.queued_summaries().unwrap().is_empty());
    }
}

#[test]
fn cancelled_practice_drops_the_result_and_has_no_persisted_job() {
    let (_db, store) = TestStore::new();
    let (engine, started, release) = engine(true);
    let queue = JobQueue::new(store.clone(), Arc::new(Loader(engine)), Arc::new(Silent));
    let (job, result) = fixture_job();
    let cancel = job.cancel.clone();
    queue.enqueue_practice(job).unwrap();
    started.recv_timeout(WAIT).unwrap();
    queue.cancel_practice();
    assert!(cancel.load(Ordering::Relaxed));
    release.send(()).unwrap();
    assert!(matches!(
        result.recv_timeout(WAIT),
        Err(mpsc::RecvTimeoutError::Disconnected)
    ));
    assert_eq!(store.list_sessions().unwrap().len(), 0);
    assert!(store.queued_summaries().unwrap().is_empty());
}

#[test]
fn coach_context_trims_whole_old_turns_before_current_note_or_transcript() {
    let (model, _, _) = engine(true);
    let mut prompt = SessionCoachPrompt {
        panel_id: "test".into(),
        prefix: format!(
            "Transcript: {}Current saved note: note.",
            "fact ".repeat(555)
        ),
        turns: vec![
            (
                format!("old turn. {}", "old ".repeat(330)),
                "old reply".into(),
            ),
            ("recent question".into(), "recent reply".into()),
        ],
        draft: None,
        edit_source: None,
        suffix: "\nCurrent request: follow up.".into(),
        thinking: false,
        grammar: None,
        validate: Box::new(|_, _| Ok(())),
    };
    let (generation, tokens) = prompt.budget(model.as_ref(), "").unwrap();
    assert_eq!(
        tokens,
        model.prompt_tokens(&generation.prompt).unwrap() + generation.max_tokens
    );
    assert!(generation.prompt.starts_with(&prompt.prefix));
    assert!(generation.prompt.contains(&prompt.suffix));
    assert!(generation.prompt.ends_with("<|turn>model\n"));
    assert!(generation.prompt.contains("recent reply"));
    assert!(!generation.prompt.contains("old turn"));
    prompt.draft = Some("oversized draft ".repeat(400));
    assert_eq!(prompt.budget(model.as_ref(), ""), Err(COACH_LONG));
    prompt.draft = None;
    prompt.edit_source = Some("word ".repeat(900));
    prompt.prefix = "short session".into();
    assert_eq!(prompt.budget(model.as_ref(), ""), Err(COACH_LONG));
    prompt.edit_source = Some("word ".repeat(400));
    assert_eq!(
        prompt.budget(model.as_ref(), "").unwrap().0.max_tokens,
        1424
    );
    prompt.edit_source = None;
    prompt.prefix = "fact ".repeat(555);
    prompt.prefix.push_str(&"more source ".repeat(180));
    assert_eq!(prompt.budget(model.as_ref(), ""), Err(COACH_LONG));
}

#[test]
fn coach_prefill_is_reused_as_the_note_grows_until_the_prefix_or_panel_changes() {
    let (model, _, _) = engine(true);
    let cancel = AtomicBool::new(false);
    let mut cache = ChatCache::default();
    cache
        .prepare(&*model, "panel", "transcript", 600, &cancel)
        .unwrap();
    cache
        .prepare(&*model, "panel", "transcript", 800, &cancel)
        .unwrap();
    // A Use This follow-up can carry a substantially larger pending note while reusing the transcript prefix.
    cache
        .prepare(&*model, "panel", "transcript", 1500, &cancel)
        .unwrap();
    assert_eq!(model.prefills.load(Ordering::Relaxed), 1);

    cache
        .prepare(&*model, "panel", "changed transcript", 800, &cancel)
        .unwrap();
    cache
        .prepare(&*model, "new panel", "changed transcript", 800, &cancel)
        .unwrap();
    assert_eq!(model.prefills.load(Ordering::Relaxed), 3);
}

#[test]
fn coach_retries_an_unparseable_completion_exactly_once() {
    for (valid_on_retry, expected) in [
        (false, Err(COACH_FAILED)),
        (true, Ok("Real summary.".into())),
    ] {
        let (_db, store) = TestStore::new();
        let (model, _, _) = engine(true);
        let queue = JobQueue::new(store, Arc::new(Loader(model.clone())), Arc::new(Silent));
        let (done, result) = mpsc::channel();
        let mut prompt = SessionCoachPrompt::from("Current request: Speak in reply mode.");
        prompt.validate = Box::new(move |_, final_attempt| {
            if valid_on_retry && final_attempt {
                Ok(())
            } else {
                Err("Use the exact output format.")
            }
        });
        queue
            .enqueue_session_coach(SessionCoachJob {
                prompt,
                cancel: Arc::default(),
                progress: Box::new(|_| {}),
                complete: Box::new(move |result| done.send(result).unwrap()),
            })
            .unwrap();
        assert_eq!(result.recv_timeout(WAIT).unwrap(), expected);
        let calls = model.calls.lock().unwrap();
        assert_eq!(calls.len(), 2);
        assert!(calls[1][0].contains(
            "Current request: Speak in reply mode.\nRevision needed: Use the exact output format."
        ));
    }
}

#[test]
fn coach_progress_advances_once_across_a_retry() {
    use crate::coach::session::SessionCoachStage::*;

    for retry in [false, true] {
        let (_db, store) = TestStore::new();
        let (model, _, _) = engine(true);
        model.first.lock().unwrap().take();
        let queue = JobQueue::new(store, Arc::new(Loader(model)), Arc::new(Silent));
        let (progress, stages) = mpsc::channel();
        let (done, result) = mpsc::channel();
        let mut prompt = SessionCoachPrompt::from("Current request: Edit.");
        prompt.validate = Box::new(move |_, final_attempt| {
            (!retry || final_attempt).then_some(()).ok_or("Retry once.")
        });
        queue
            .enqueue_session_coach(SessionCoachJob {
                prompt,
                cancel: Arc::default(),
                progress: Box::new(move |stage| progress.send(stage).unwrap()),
                complete: Box::new(move |result| done.send(result).unwrap()),
            })
            .unwrap();

        assert_eq!(
            result.recv_timeout(WAIT).unwrap(),
            Ok("Real summary.".into())
        );
        assert_eq!(
            stages.try_iter().collect::<Vec<_>>(),
            [ReviewingRequest, CheckingTranscript, ApplyingChanges]
        );
    }
}

#[test]
fn coach_retry_raises_temperature_in_the_cached_context() {
    #[derive(Default)]
    struct CoachCalls(Vec<(String, Option<f32>)>);

    impl CoachContext for &mut CoachCalls {
        fn generate(
            &mut self,
            request: &Generation,
            _: Option<&str>,
            temperature: Option<f32>,
            _: &AtomicBool,
            on_generation_start: &mut dyn FnMut(),
        ) -> crate::llm::Result<String> {
            on_generation_start();
            self.0.push((request.prompt.clone(), temperature));
            Ok("Completion.".into())
        }
    }

    let mut calls = CoachCalls::default();
    let (model, _, _) = engine(true);
    let mut prompt = SessionCoachPrompt::from("Current request: Edit.");
    prompt.prefix = crate::llm::format_gemma4_system_prefix("Transcript.");
    prompt.validate =
        Box::new(|_, final_attempt| final_attempt.then_some(()).ok_or("Apply the change."));
    let mut cache = ChatCache {
        panel_id: prompt.panel_id.clone(),
        prefix: prompt.prefix.clone(),
        capacity: model.context_tokens(),
        context: Some(Box::new(&mut calls)),
    };
    assert_eq!(
        prompt.run(&*model, &mut cache, &AtomicBool::new(false), &mut |_| {}),
        Ok("Completion.".into())
    );
    drop(cache);
    assert_eq!(calls.0.len(), 2);
    assert_eq!(calls.0[0].1, None);
    assert_eq!(calls.0[1].1, Some(0.55));
    assert!(calls
        .0
        .iter()
        .all(|(text, _)| text.starts_with(&prompt.prefix)));
    assert!(calls.0[1].0.contains("Revision needed: Apply the change."));
    assert_eq!(model.prefills.load(Ordering::Relaxed), 0);
}

struct FailingLoader;

impl SummarizerLoader for FailingLoader {
    fn model_id(&self) -> String {
        "fixture".into()
    }

    fn load(&self, _: &str) -> crate::llm::Result<Arc<dyn Summarizer>> {
        Err(LlmError::Engine("fixture model load failed".into()))
    }
}

#[test]
fn session_coach_completion_reports_model_load_failure() {
    let (_db, store) = TestStore::new();
    let queue = JobQueue::new(store, Arc::new(FailingLoader), Arc::new(Silent));
    let (done, result) = mpsc::channel();
    queue
        .enqueue_session_coach(SessionCoachJob {
            prompt: "Shorten the note".into(),
            cancel: Arc::default(),
            progress: Box::new(|_| {}),
            complete: Box::new(move |result| done.send(result).unwrap()),
        })
        .unwrap();
    assert_eq!(
        result.recv_timeout(WAIT).unwrap(),
        Err("The coach couldn't load. Try again.")
    );
}

#[test]
fn session_coach_start_sends_an_open_ended_question_to_the_model() {
    use crate::{
        audio::Format,
        coach::session::{session_coach_clear, session_coach_start, SessionCoach},
        engines::fake::{
            FakeLoader, FakeMicrophone, FakeSource, FakeSummarizer, FakeSystemAudio,
            FakeTranscriber, FakeTranscriberLoader,
        },
        jobs::Recorder,
        license::{api::FakeLicenseApi, Licensing, ManualClock},
        models::{ModelManager, SummaryAvailability},
    };
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

    let (db, store) = TestStore::new();
    let session = store
        .create_session(&NewSession {
            title: "Fixture".into(),
            input_mode: InputMode::Mic,
            prompt_id: None,
            model_id: None,
        })
        .unwrap();
    let transcript = "Client reported trouble falling asleep.";
    store
        .update_session(
            &session.id,
            &SessionPatch {
                transcript: Some(transcript.into()),
                summary: Some("Discussed sleep.".into()),
                ..Default::default()
            },
        )
        .unwrap();
    store
        .set_status(&session.id, SessionStatus::Done, None)
        .unwrap();

    let loader = Arc::new(FakeLoader::new(FakeSummarizer::new(2048)));
    let events = Arc::new(Silent);
    let queue = Arc::new(JobQueue::new(store.clone(), loader.clone(), events.clone()));
    let models = Arc::new(ModelManager::new(db.0.with_extension("models"), vec![]));
    models.set_summary_availability(SummaryAvailability::Ready);
    let source = Arc::new(FakeSource::new(Format {
        sample_rate: 48_000,
        channels: 2,
    }));
    let recorder = Recorder::new(
        store.clone(),
        queue.clone(),
        Arc::new(FakeTranscriberLoader(Arc::new(FakeTranscriber::new(
            Vec::new(),
        )))),
        events,
        Arc::new(FakeMicrophone(source.clone())),
        Arc::new(FakeSystemAudio {
            source,
            app: String::new(),
        }),
    );
    let licensing = Licensing::init(
        store.clone(),
        Arc::new(MemoryKeyStore::default()),
        Arc::new(FakeLicenseApi::default()),
        Arc::new(ManualClock::at(1_800_000_000_000)),
    );
    let app = tauri::test::mock_app();
    assert!(app.manage(store.clone()));
    assert!(app.manage(queue.clone()));
    assert!(app.manage(models));
    assert!(app.manage(Arc::new(recorder)));
    assert!(app.manage(Arc::new(licensing)));
    assert!(app.manage(Arc::new(SessionCoach::default())));
    let window = WebviewWindowBuilder::new(&app, "main", WebviewUrl::default())
        .build()
        .unwrap();

    let request = "What did the client say about sleep?";
    session_coach_start(
        window.clone(),
        session.id.clone(),
        request.into(),
        None,
        "panel".into(),
    )
    .unwrap();
    assert!(queue.wait_idle(WAIT));
    let calls = loader.summarizer.calls();
    let prompt = &calls.first().expect("the question should reach the model")[0].prompt;
    assert!(prompt.contains(&format!("Current request: {request}")));
    assert!(prompt.ends_with("<|turn>model\n"));
    assert!(prompt.contains(transcript));
    assert!(prompt.contains("MODE: REPLY"));
    assert!(prompt.contains("MODE: EDIT"));
    assert!(prompt.contains("MODE: PATCH"));

    let sample_id = store.restore_samples().unwrap();
    let sample = store.get_session(&sample_id).unwrap().unwrap();
    assert!(sample.is_sample && sample.prompt_id.is_none());
    let request = "Why was the client stressed?";
    session_coach_start(
        window.clone(),
        sample_id.clone(),
        request.into(),
        None,
        "sample".into(),
    )
    .unwrap();
    assert!(queue.wait_idle(WAIT));
    let calls = loader.summarizer.calls();
    let prompt = &calls
        .iter()
        .find(|call| {
            call[0]
                .prompt
                .contains(&format!("Current request: {request}"))
        })
        .unwrap()[0]
        .prompt;
    assert!(prompt.contains(&sample.transcript));
    assert!(prompt.contains(&sample.summary));
    assert!(prompt.contains("MODE: EDIT"));
    assert!(store.coach_chat(&sample_id).unwrap().is_some());
    session_coach_clear(window.clone(), sample_id.clone(), "sample".into()).unwrap();
    assert!(store.coach_chat(&sample_id).unwrap().is_none());
    assert_eq!(store.get_session(&sample_id).unwrap().unwrap(), sample);
    assert!(store.coach_chat(&session.id).unwrap().is_some());
    let edit = "Could you make it warmer and add a strengths section?";
    session_coach_start(window, sample_id, edit.into(), None, "fresh".into()).unwrap();
    assert!(queue.wait_idle(WAIT));
    let calls = loader.summarizer.calls();
    let prompt = &calls
        .iter()
        .find(|call| call[0].prompt.contains(&format!("Current request: {edit}")))
        .unwrap()[0]
        .prompt;
    assert!(prompt.contains("MODE: EDIT"));
    assert!(!prompt.contains(request));
}

#[test]
fn session_coach_job_leaves_saved_session_unchanged() {
    let _log_guard = crate::diag::log::TEST_LOG_LOCK
        .lock()
        .unwrap_or_else(|p| p.into_inner());
    let (_db, store) = TestStore::new();
    let log_dir = std::env::temp_dir().join(format!(
        "scribular-session-coach-logs-{}",
        std::process::id()
    ));
    let _ = std::fs::remove_dir_all(&log_dir);
    let _log_cleanup = TestLogDir(log_dir.clone());
    crate::diag::log::init(&log_dir).unwrap();
    crate::diag::telemetry::set_enabled(&store, true).unwrap();
    let (engine, _, _) = engine(true);
    let queue = JobQueue::new(store.clone(), Arc::new(Loader(engine)), Arc::new(Silent));
    let session = store
        .create_session(&NewSession {
            title: "Fixture".into(),
            input_mode: InputMode::Mic,
            prompt_id: Some(STYLE.into()),
            model_id: None,
        })
        .unwrap();
    let sentinel = "Client Akoya reported violet lanterns.";
    store
        .update_session(
            &session.id,
            &SessionPatch {
                title: None,
                transcript: Some(sentinel.into()),
                summary: Some(sentinel.into()),
            },
        )
        .unwrap();
    store
        .set_status(&session.id, SessionStatus::Done, None)
        .unwrap();
    let before = store.get_session(&session.id).unwrap().unwrap();
    let (done, result) = mpsc::channel();
    queue
        .enqueue_session_coach(SessionCoachJob {
            prompt: format!("Shorten this: {sentinel}").as_str().into(),
            cancel: Arc::default(),
            progress: Box::new(|_| {}),
            complete: Box::new(move |result| {
                done.send(result).unwrap();
            }),
        })
        .unwrap();
    assert_eq!(result.recv_timeout(WAIT).unwrap().unwrap(), "Real summary.");
    let after = store.get_session(&session.id).unwrap().unwrap();
    assert_eq!(after.summary, before.summary);
    assert_eq!(after.transcript, before.transcript);
    assert!(store.queued_summaries().unwrap().is_empty());
    assert!(queue.wait_idle(WAIT));
    let diagnostics = crate::diag::info::diagnostics(
        &store,
        &crate::models::ModelManager::new(log_dir.join("models"), crate::models::manifest()),
        &log_dir,
    )
    .unwrap();
    let logs = std::fs::read_to_string(log_dir.join("scribular.log")).unwrap();
    for text in [diagnostics, logs] {
        assert!(!text.contains(sentinel));
        assert!(!text.contains("Shorten this"));
    }
    assert_eq!(store.get_setting("usage_sessions").unwrap(), None);
    assert_eq!(store.get_setting("usage_total_seconds").unwrap(), None);
    assert_eq!(store.get_setting("pending_report").unwrap(), None);
}

#[test]
fn session_coach_completion_signals_availability() {
    let (_db, store) = TestStore::new();
    let (engine, _, _) = engine(true);
    let (changed, signals) = mpsc::channel();
    let queue = JobQueue::new(
        store,
        Arc::new(Loader(engine)),
        Arc::new(AvailabilityChanged(changed)),
    );
    let (done, result) = mpsc::channel();
    queue
        .enqueue_session_coach(SessionCoachJob {
            prompt: "Shorten the note".into(),
            cancel: Arc::default(),
            progress: Box::new(|_| {}),
            complete: Box::new(move |result| {
                done.send(result).unwrap();
            }),
        })
        .unwrap();
    assert_eq!(result.recv_timeout(WAIT).unwrap().unwrap(), "Real summary.");
    signals.recv_timeout(WAIT).unwrap();
    assert!(!queue.is_busy());
}

#[test]
fn session_coach_completion_allows_follow_up_but_is_still_cancellable_and_running() {
    let (_db, store) = TestStore::new();
    let (engine, _, _) = engine(true);
    let queue = JobQueue::new(store, Arc::new(Loader(engine)), Arc::new(Silent));
    let (completing, started) = mpsc::channel();
    let (release, finish) = mpsc::channel();
    let cancel = Arc::new(AtomicBool::new(false));
    queue
        .enqueue_session_coach(SessionCoachJob {
            prompt: "Shorten the note".into(),
            cancel: cancel.clone(),
            progress: Box::new(|_| {}),
            complete: Box::new(move |_| {
                completing.send(()).unwrap();
                finish.recv_timeout(WAIT).unwrap();
            }),
        })
        .unwrap();
    started.recv_timeout(WAIT).unwrap();
    assert!(!queue.coach_busy());
    assert!(queue.is_busy());
    assert!(!queue.wait_idle(Duration::ZERO));
    queue.cancel_session_coach();
    assert!(cancel.load(Ordering::Relaxed));

    let (done, result) = mpsc::channel();
    queue
        .enqueue_session_coach(SessionCoachJob {
            prompt: "Keep shortening the note".into(),
            cancel: Arc::default(),
            progress: Box::new(|_| {}),
            complete: Box::new(move |result| done.send(result).unwrap()),
        })
        .unwrap();
    release.send(()).unwrap();
    assert_eq!(result.recv_timeout(WAIT).unwrap().unwrap(), "Real summary.");
    assert!(queue.wait_idle(WAIT));
}

#[test]
fn cancelled_session_coach_drops_late_result() {
    let (_db, store) = TestStore::new();
    let (engine, started, release) = engine(true);
    let queue = JobQueue::new(store, Arc::new(Loader(engine)), Arc::new(Silent));
    let (done, result) = mpsc::channel();
    let cancel = Arc::new(AtomicBool::new(false));
    queue
        .enqueue_session_coach(SessionCoachJob {
            prompt: format!("{INSTRUCTIONS}\nCombine them into a single")
                .as_str()
                .into(),
            cancel: cancel.clone(),
            progress: Box::new(|_| {}),
            complete: Box::new(move |result| {
                done.send(result).unwrap();
            }),
        })
        .unwrap();
    started.recv_timeout(WAIT).unwrap();
    assert!(queue.coach_busy());
    queue.cancel_session_coach();
    assert!(cancel.load(Ordering::Relaxed));
    assert!(!queue.coach_busy());
    assert!(queue.while_real_idle(|| ()).is_some());
    assert!(queue.is_busy());
    assert!(queue.while_idle(|| ()).is_none());
    assert!(queue.enqueue_practice(fixture_job().0).is_err());
    assert!(!queue.wait_idle(Duration::from_millis(10)));
    let (next_done, next_result) = mpsc::channel();
    queue
        .enqueue_session_coach(SessionCoachJob {
            prompt: "Shorten the note".into(),
            cancel: Arc::default(),
            progress: Box::new(|_| {}),
            complete: Box::new(move |result| next_done.send(result).unwrap()),
        })
        .unwrap();
    assert!(queue.coach_busy());
    release.send(()).unwrap();
    assert!(matches!(
        result.recv_timeout(WAIT),
        Err(mpsc::RecvTimeoutError::Disconnected)
    ));
    assert_eq!(
        next_result.recv_timeout(WAIT).unwrap().unwrap(),
        "Real summary."
    );
    assert!(queue.wait_idle(WAIT));
}

#[test]
fn real_summary_preempts_running_session_coach() {
    let (_db, store) = TestStore::new();
    let (engine, started, release) = engine(true);
    let (cancelled, signal) = mpsc::channel();
    let queue = JobQueue::new(
        store.clone(),
        Arc::new(Loader(engine)),
        Arc::new(CoachCancelled(cancelled)),
    );
    let session = store
        .create_session(&NewSession {
            title: "Real".into(),
            input_mode: InputMode::Mic,
            prompt_id: Some(STYLE.into()),
            model_id: None,
        })
        .unwrap();
    store
        .save_transcript(&session.id, &"word ".repeat(100), 1000)
        .unwrap();
    store
        .set_status(&session.id, SessionStatus::Done, None)
        .unwrap();
    let (done, result) = mpsc::channel();
    let cancel = Arc::new(AtomicBool::new(false));
    queue
        .enqueue_session_coach(SessionCoachJob {
            prompt: format!("{INSTRUCTIONS}\nCombine them into a single")
                .as_str()
                .into(),
            cancel: cancel.clone(),
            progress: Box::new(|_| {}),
            complete: Box::new(move |result| {
                done.send(result).unwrap();
            }),
        })
        .unwrap();
    started.recv_timeout(WAIT).unwrap();
    queue.regenerate(&session.id, STYLE).unwrap();
    assert!(cancel.load(Ordering::Relaxed));
    assert!(queue.coach_busy());
    assert!(queue.while_real_idle(|| ()).is_none());
    signal.recv_timeout(WAIT).unwrap();
    release.send(()).unwrap();
    assert!(matches!(
        result.recv_timeout(WAIT),
        Err(mpsc::RecvTimeoutError::Disconnected)
    ));
    assert!(queue.wait_idle(WAIT));
    assert_eq!(
        store.get_session(&session.id).unwrap().unwrap().summary,
        "Real summary."
    );
}

/// Blocks `load` until released, standing in for a slow summary model load.
struct SlowLoader {
    engine: Arc<Scripted>,
    arrived: Mutex<Option<mpsc::Sender<()>>>,
    release: Mutex<mpsc::Receiver<()>>,
}

impl SummarizerLoader for SlowLoader {
    fn model_id(&self) -> String {
        "fixture".into()
    }

    fn load(&self, _: &str) -> crate::llm::Result<Arc<dyn Summarizer>> {
        if let Some(arrived) = self.arrived.lock().unwrap().take() {
            arrived.send(()).unwrap();
            self.release.lock().unwrap().recv_timeout(WAIT).unwrap();
        }
        Ok(self.engine.clone())
    }
}

/// Starts a mic recording on another thread; the model job must not hold it up.
fn start_mic_promptly(store: Arc<Store>, queue: Arc<JobQueue>) {
    use crate::engines::fake::{
        FakeMicrophone, FakeSource, FakeSystemAudio, FakeTranscriber, FakeTranscriberLoader,
    };
    let format = crate::audio::Format {
        sample_rate: 48_000,
        channels: 2,
    };
    let mic = Arc::new(FakeSource::new(format));
    let recorder = crate::jobs::Recorder::new(
        store,
        queue,
        Arc::new(FakeTranscriberLoader(Arc::new(FakeTranscriber::new(
            Vec::new(),
        )))),
        Arc::new(Silent),
        Arc::new(FakeMicrophone(mic.clone())),
        Arc::new(FakeSystemAudio {
            source: Arc::new(FakeSource::new(format)),
            app: "Zoom".into(),
        }),
    );
    let (started, result) = mpsc::channel();
    let (checked, hold) = mpsc::channel::<()>();
    let worker = std::thread::spawn(move || {
        let outcome = recorder
            .start(InputMode::Mic, None, "Session")
            .map(|s| s.id);
        started.send(outcome.is_ok()).unwrap();
        // Keep the recorder alive until the test has checked the mic.
        let _ = hold.recv();
    });
    assert!(
        result.recv_timeout(Duration::from_secs(2)).unwrap(),
        "mic Start failed"
    );
    assert!(mic.is_open());
    checked.send(()).unwrap();
    worker.join().unwrap();
}

/// AS18: a Coach generation stuck in the model cannot block mic Start.
#[test]
fn as18_in_flight_session_coach_cannot_block_mic_start() {
    let (_db, store) = TestStore::new();
    let (engine, started, release) = engine(true);
    let queue = Arc::new(JobQueue::new(
        store.clone(),
        Arc::new(Loader(engine)),
        Arc::new(Silent),
    ));
    let (done, result) = mpsc::channel();
    let cancel = Arc::new(AtomicBool::new(false));
    queue
        .enqueue_session_coach(SessionCoachJob {
            prompt: format!("{INSTRUCTIONS}\nCombine them into a single")
                .as_str()
                .into(),
            cancel: cancel.clone(),
            progress: Box::new(|_| {}),
            complete: Box::new(move |result| done.send(result).unwrap()),
        })
        .unwrap();
    started.recv_timeout(WAIT).unwrap();
    start_mic_promptly(store, queue.clone());
    assert!(
        cancel.load(Ordering::Relaxed),
        "Start cancels the Coach job"
    );
    release.send(()).unwrap();
    assert!(matches!(
        result.recv_timeout(WAIT),
        Err(mpsc::RecvTimeoutError::Disconnected)
    ));
}

/// AS18: a practice job waiting on a slow summary model load cannot block mic Start.
#[test]
fn as18_summary_model_load_in_flight_cannot_block_mic_start() {
    let (_db, store) = TestStore::new();
    let (engine, _started, engine_gate) = engine(true);
    // Open the engine's first-call gate up front: only the loader is slow here,
    // and a model call that runs anyway must not hang or panic.
    engine_gate.send(()).unwrap();
    let (arrived, loading) = mpsc::channel();
    let (release, wait) = mpsc::channel();
    let queue = Arc::new(JobQueue::new(
        store.clone(),
        Arc::new(SlowLoader {
            engine,
            arrived: Mutex::new(Some(arrived)),
            release: Mutex::new(wait),
        }),
        Arc::new(Silent),
    ));
    let (job, result) = fixture_job();
    let cancel = job.cancel.clone();
    queue.enqueue_practice(job).unwrap();
    loading.recv_timeout(WAIT).unwrap();
    start_mic_promptly(store, queue.clone());
    assert!(cancel.load(Ordering::Relaxed), "Start cancels practice");
    release.send(()).unwrap();
    assert!(matches!(
        result.recv_timeout(WAIT),
        Err(mpsc::RecvTimeoutError::Disconnected)
    ));
}
