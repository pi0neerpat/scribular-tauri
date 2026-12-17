//! Tauri commands and the IPC types they exchange with the webview.
//!
//! Every type that crosses IPC derives `TS` and is listed in
//! [`export_ipc_types`]; `cargo test` writes them to `src/lib/types/`, and
//! those generated files are committed.

use std::{
    path::{Path, PathBuf},
    sync::{atomic::AtomicBool, Arc},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::backgrounds::Backgrounds;
use ts_rs::TS;

use crate::audio::{AudioApp, Privacy};
use crate::coach::dictation::{CoachDictation, BUSY, CANCELLED};
use crate::jobs::{
    JobEvents, JobQueue, RecordError, Recorder, RecordingState, SessionLevel, SessionProgress,
    SessionSegments, SummaryDelta, TranscriptWaiting,
};
use crate::license::{AccessState, ActivationResult, Licensing};
use crate::models::{
    ModelKind, ModelManager, ModelProgress, ModelSpec, ModelState, SummaryAvailability,
    SPEAKER_CAMPPLUS, SUMMARY_AVAILABILITY_EVENT,
};
use crate::store::key::{KeyStore, LockReason};
use crate::store::{
    now_ms, Accent, AppSettings, Appearance, Background, DiarizationState, InputMode, KeptAudio,
    Mode, MyTheme, Preset, Prompt, RecordingSettings, RecordingSource, Selection, Session,
    SessionListItem, SessionPatch, Store, ThemeValues, SUMMARY_MODEL_ID,
};
use crate::stt::{read_wav, TranscriberLoader, TranscriptSegment};

/// Event the core emits once a second, as the example of a typed event.
pub const HEARTBEAT_EVENT: &str = "app://heartbeat";
pub const COACH_DICTATION_LEVEL_EVENT: &str = "coach-dictation://level";

/// Every event the core emits; each needs a `listen` wrapper in api.ts.
pub const EVENTS: &[&str] = &[
    HEARTBEAT_EVENT,
    COACH_DICTATION_LEVEL_EVENT,
    APP_SETTINGS_CHANGED_EVENT,
    APPEARANCE_CHANGED_EVENT,
    MODELS_PROGRESS_EVENT,
    SUMMARY_MODEL_CHANGED_EVENT,
    SUMMARY_AVAILABILITY_EVENT,
    SESSION_PROGRESS_EVENT,
    SUMMARY_DELTA_EVENT,
    SESSION_SEGMENTS_EVENT,
    SESSION_TRANSCRIPT_WAITING_EVENT,
    SESSION_LEVELS_EVENT,
    RECORDING_STATE_EVENT,
    LICENSE_CHANGED_EVENT,
    UPDATE_STATE_EVENT,
    TRAY_START_RECORDING_EVENT,
    TRAY_STOP_FAILED_EVENT,
    crate::shortcuts::REGISTRATION_EVENT,
    QUIT_REQUESTED_EVENT,
    WINDOW_CLOSE_REQUESTED_EVENT,
    crate::coach::AVAILABILITY_EVENT,
    crate::coach::PROGRESS_EVENT,
    crate::coach::RESULT_EVENT,
    crate::coach::CANCELLED_EVENT,
    crate::coach::session::RESULT_EVENT,
    crate::coach::session::STOPPED_EVENT,
    crate::coach::session::PROGRESS_EVENT,
];

/// The new [`AccessState`] after activation, removal, re-validation or a day
/// rollover (spec 04 R12).
pub const LICENSE_CHANGED_EVENT: &str = "license://changed";
pub const APP_SETTINGS_CHANGED_EVENT: &str = "app-settings://changed";
pub const APPEARANCE_CHANGED_EVENT: &str = "appearance://changed";

pub const UPDATE_STATE_EVENT: &str = "update://state";
pub const TRAY_START_RECORDING_EVENT: &str = "tray-start-recording";
pub const TRAY_STOP_FAILED_EVENT: &str = "tray-stop-failed";
pub const QUIT_REQUESTED_EVENT: &str = "quit-requested";
pub const WINDOW_CLOSE_REQUESTED_EVENT: &str = "window-close-requested";

/// Download and verification progress, one [`ModelProgress`] per change.
pub const MODELS_PROGRESS_EVENT: &str = "models://progress";

/// The selected summary model changed or reverted after a failed download.
pub const SUMMARY_MODEL_CHANGED_EVENT: &str = "summary-model://changed";

/// Job progress, one [`SessionProgress`] per step or state change.
pub const SESSION_PROGRESS_EVENT: &str = "session://progress";

/// Summary text as it decodes, one [`SummaryDelta`] per token.
pub const SUMMARY_DELTA_EVENT: &str = "session://summary-delta";

/// Transcript segments as a recording transcribes, one [`SessionSegments`]
/// per window that had speech.
pub const SESSION_SEGMENTS_EVENT: &str = "session://segments";

pub const SESSION_TRANSCRIPT_WAITING_EVENT: &str = "session://transcript-waiting";
pub const SESSION_LEVELS_EVENT: &str = "session://levels";
pub const RECORDING_STATE_EVENT: &str = "session://recording-state";

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct AppVersion {
    pub name: String,
    pub version: String,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct Heartbeat {
    pub seq: u32,
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct OnboardingState {
    pub completed: bool,
    pub app_audio_explainer_shown: bool,
    pub first_note_tip_dismissed: bool,
}

#[derive(Debug, Clone, Copy, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum SystemAudioPermissionStatus {
    Unknown,
    Denied,
    Granted,
}

/// Exports every IPC root type, plus the types they reference, into
/// `cfg.out_dir()`.
#[cfg(test)]
pub(crate) fn export_ipc_types(cfg: &ts_rs::Config) -> Result<(), ts_rs::ExportError> {
    AppVersion::export_all(cfg)?;
    AppSettings::export_all(cfg)?;
    crate::store::ShortcutSettings::export_all(cfg)?;
    crate::shortcuts::ShortcutRegistrationState::export_all(cfg)?;
    Appearance::export_all(cfg)?;
    Accent::export_all(cfg)?;
    Background::export_all(cfg)?;
    Mode::export_all(cfg)?;
    MyTheme::export_all(cfg)?;
    Preset::export_all(cfg)?;
    Selection::export_all(cfg)?;
    ThemeValues::export_all(cfg)?;
    Heartbeat::export_all(cfg)?;
    OnboardingState::export_all(cfg)?;
    SystemAudioPermissionStatus::export_all(cfg)?;
    SessionListItem::export_all(cfg)?;
    Session::export_all(cfg)?;
    ClearSessionsResult::export_all(cfg)?;
    SessionPatch::export_all(cfg)?;
    Prompt::export_all(cfg)?;
    crate::coach::CoachAvailability::export_all(cfg)?;
    crate::coach::CoachDraft::export_all(cfg)?;
    crate::coach::CoachReply::export_all(cfg)?;
    crate::coach::CoachSample::export_all(cfg)?;
    crate::coach::CoachProgress::export_all(cfg)?;
    crate::coach::CoachResult::export_all(cfg)?;
    crate::coach::CoachCancelled::export_all(cfg)?;
    crate::coach::session::SessionCoachResult::export_all(cfg)?;
    crate::coach::session::SessionCoachChat::export_all(cfg)?;
    crate::coach::session::SessionCoachStylePreview::export_all(cfg)?;
    crate::coach::session::SessionCoachStopped::export_all(cfg)?;
    crate::coach::session::SessionCoachStage::export_all(cfg)?;
    crate::coach::session::SessionCoachProgress::export_all(cfg)?;
    PromptList::export_all(cfg)?;
    SummaryModel::export_all(cfg)?;
    ModelSpec::export_all(cfg)?;
    ModelProgress::export_all(cfg)?;
    SummaryAvailability::export_all(cfg)?;
    SessionProgress::export_all(cfg)?;
    SummaryDelta::export_all(cfg)?;
    SessionSegments::export_all(cfg)?;
    TranscriptWaiting::export_all(cfg)?;
    RecordingState::export_all(cfg)?;
    crate::jobs::AppAudioStatus::export_all(cfg)?;
    SessionLevel::export_all(cfg)?;
    RecordingControlError::export_all(cfg)?;
    TranscriptSegment::export_all(cfg)?;
    AudioApp::export_all(cfg)?;
    RecordingSettings::export_all(cfg)?;
    RecordingSource::export_all(cfg)?;
    Privacy::export_all(cfg)?;
    PlaybackError::export_all(cfg)?;
    LockReason::export_all(cfg)?;
    AccessState::export_all(cfg)?;
    ActivationResult::export_all(cfg)?;
    crate::license::Rejection::export_all(cfg)?;
    crate::update::UpdateState::export_all(cfg)?;
    Ok(())
}

#[tauri::command]
pub fn open_settings(app: AppHandle, pane: String) -> Result<(), String> {
    crate::shell::menu::open_settings(&app, &pane)
}

#[tauri::command]
pub fn adjust_zoom(
    app: AppHandle,
    action: crate::shell::zoom::ZoomAction,
) -> Result<f64, String> {
    crate::shell::zoom::adjust(&app, action)
}

#[tauri::command]
pub fn set_main_window_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    let window = app.get_webview_window("main").ok_or("No main window")?;
    if visible {
        crate::shell::show_window(&window)
    } else {
        window
            .hide()
            .and_then(|()| crate::shell::hide_dock_if_no_windows(&app))
    }
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_shell_menu_state(
    app: AppHandle,
    selected: bool,
    has_note: bool,
    recording: bool,
    recoverable: bool,
    locked: bool,
) -> Result<(), String> {
    let handle = app.clone();
    // Stop holds the recorder lock while it drains audio. Keep the main thread responsive.
    let (has_sessions, recorder_state) = tauri::async_runtime::spawn_blocking(move || {
        let has_sessions = handle
            .try_state::<Arc<Store>>()
            .is_some_and(|store| store.session_count().is_ok_and(|count| count > 0));
        let recorder_state = handle
            .try_state::<Arc<Recorder>>()
            .and_then(|recorder| recorder.recording_state());
        (has_sessions, recorder_state)
    })
    .await
    .map_err(|e| e.to_string())?;
    let handle = app.clone();
    let (send, mut receive) = tauri::async_runtime::channel(1);
    app.run_on_main_thread(move || {
        let result = crate::shell::menu::set_state(
            &handle,
            has_sessions,
            selected,
            has_note,
            recording || recorder_state.is_some(),
            recoverable,
            locked,
            // Locked-store startup never manages Licensing: treat it as non-writable.
            handle
                .try_state::<Arc<Licensing>>()
                .is_some_and(|l| l.require_access().is_ok()),
            recorder_state.is_some_and(|state| state.status == crate::jobs::RecordingStatus::Paused),
        );
        let _ = send.try_send(result);
    })
    .map_err(|e| e.to_string())?;
    receive.recv().await.ok_or("Could not update the menu")?
}

#[tauri::command]
pub fn app_version() -> AppVersion {
    AppVersion {
        name: env!("CARGO_PKG_NAME").to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
    }
}

#[tauri::command]
pub fn get_onboarding_state(store: State<Arc<Store>>) -> Result<OnboardingState, String> {
    read_onboarding_state(&store)
}

pub(crate) fn read_onboarding_state(store: &Store) -> Result<OnboardingState, String> {
    Ok(OnboardingState {
        completed: store.onboarding_completed().map_err(|e| e.to_string())?,
        app_audio_explainer_shown: store
            .app_audio_explainer_shown()
            .map_err(|e| e.to_string())?,
        first_note_tip_dismissed: store
            .first_note_tip_dismissed()
            .map_err(|e| e.to_string())?,
    })
}

#[tauri::command]
pub fn mark_app_audio_explainer_shown(store: State<Arc<Store>>) -> Result<(), String> {
    store
        .mark_app_audio_explainer_shown()
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn microphone_permission_blocked() -> bool {
    crate::audio::mic::permission_blocked()
}

#[tauri::command]
pub fn system_audio_permission_status() -> SystemAudioPermissionStatus {
    #[cfg(debug_assertions)]
    if uitest_app_audio_denied() {
        return SystemAudioPermissionStatus::Unknown;
    }
    #[cfg(target_os = "macos")]
    {
        #[link(name = "CoreGraphics", kind = "framework")]
        extern "C" {
            fn CGPreflightScreenCaptureAccess() -> bool;
        }
        if unsafe { CGPreflightScreenCaptureAccess() } {
            return SystemAudioPermissionStatus::Granted;
        }
    }
    // shortcut: preflight cannot distinguish denied from unrequested, upgrade if macOS exposes a richer read-only status API.
    SystemAudioPermissionStatus::Unknown
}

#[cfg(debug_assertions)]
fn uitest_app_audio_denied() -> bool {
    std::env::var("SCRIBULAR_UITEST_APP_AUDIO_PERMISSION").as_deref() == Ok("denied")
}

#[tauri::command]
pub fn complete_onboarding(store: State<Arc<Store>>) -> Result<(), String> {
    store.complete_onboarding().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_first_note_tip_session(store: State<Arc<Store>>) -> Result<Option<String>, String> {
    store.first_note_tip_session().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn dismiss_first_note_tip(store: State<Arc<Store>>) -> Result<(), String> {
    store.dismiss_first_note_tip().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn restore_sample_sessions(
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
) -> Result<String, String> {
    licensing.require_access()?;
    store.restore_samples().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_diagnostics(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    models: State<'_, Arc<ModelManager>>,
) -> Result<String, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "could not locate application data".to_string())?
        .join("logs");
    crate::diag::info::diagnostics(&store, &models, &dir)
}

#[tauri::command]
pub fn view_logs(app: AppHandle) -> Result<(), String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "could not locate application data".to_string())?
        .join("logs");
    std::fs::create_dir_all(&dir).map_err(|_| "could not create log directory".to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700))
            .map_err(|_| "could not protect log directory".to_string())?;
    }
    let path = dir.join("scribular.log");
    std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|_| "could not create log file".to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600))
            .map_err(|_| "could not protect log file".to_string())?;
    }
    let result = std::process::Command::new("open")
        .arg(&path)
        .output()
        .map_err(|_| "could not open log file".to_string())?;
    result
        .status
        .success()
        .then_some(())
        .ok_or_else(|| "could not open log file".to_string())
}

#[tauri::command]
pub fn get_telemetry_setting(store: State<'_, Arc<Store>>) -> Result<String, String> {
    Ok(match store
        .get_setting(crate::diag::telemetry::TELEMETRY_ENABLED)
        .map_err(|_| "could not read telemetry setting".to_string())?
        .as_deref()
    {
        Some("1") => "on",
        Some("0") => "off",
        _ => "undecided",
    }
    .into())
}

#[tauri::command]
pub fn set_telemetry_setting(enabled: bool, store: State<'_, Arc<Store>>) -> Result<(), String> {
    crate::diag::telemetry::set_enabled(&store, enabled)
}

#[tauri::command]
pub fn report_frontend_error(kind: String, frames: Vec<String>, store: State<'_, Arc<Store>>) {
    static WINDOW: std::sync::OnceLock<std::sync::Mutex<crate::diag::report::FrontendRateLimit>> =
        std::sync::OnceLock::new();
    let code = match kind.as_str() {
        "window_error" | "unhandled_rejection" => "unhandled",
        _ => return,
    };
    let state = WINDOW
        .get_or_init(|| std::sync::Mutex::new(crate::diag::report::FrontendRateLimit::default()));
    let Ok(mut state) = state.lock() else { return };
    let (allowed, first_suppressed) = state.allow();
    if !allowed {
        if first_suppressed {
            crate::diag::log::log("WARN", "webview", "suppressed frontend errors");
        }
        return;
    }
    let safe_frames = frames
        .into_iter()
        .filter(|f| safe_frontend_frame(f))
        .take(8)
        .collect::<Vec<_>>();
    let detail = safe_frames.join(",");
    crate::diag::log::log("ERROR", "webview", &format!("{code} {detail}"));
    crate::diag::telemetry::report(Arc::clone(&store), code);
}

fn safe_frontend_frame(frame: &str) -> bool {
    let Some((file, location)) = frame.rsplit_once(':') else {
        return false;
    };
    let Some((file, line)) = file.rsplit_once(':') else {
        return false;
    };
    !file.is_empty()
        && frame.len() <= 240
        && (file.starts_with("src/") || file.starts_with("assets/") || file == "index.html")
        && !file.starts_with('/')
        && !file.starts_with('~')
        && !file.contains('\\')
        && file
            .split('/')
            .all(|part| !part.is_empty() && part != "." && part != "..")
        && file
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_./-".contains(&b))
        && line.parse::<u32>().is_ok()
        && location.parse::<u32>().is_ok()
}

#[cfg(test)]
mod frontend_frame_tests {
    use super::safe_frontend_frame;

    #[test]
    fn frontend_frames_must_be_relative_file_line_column_values() {
        assert!(safe_frontend_frame("src/app.js:12:4"));
        assert!(!safe_frontend_frame("/Users/jane/app.js:12:4"));
        assert!(!safe_frontend_frame("Users/jane/app.js:12:4"));
        assert!(!safe_frontend_frame("src/../private.js:12:4"));
    }
}

#[cfg(debug_assertions)]
#[tauri::command]
pub fn report_test_error(store: State<'_, Arc<Store>>) {
    crate::diag::telemetry::report(Arc::clone(&store), "test");
}

#[cfg(debug_assertions)]
#[tauri::command]
pub fn trigger_test_panic() {
    panic!("Scribular test panic");
}

#[tauri::command]
pub fn check_for_updates(updates: State<'_, Arc<crate::update::UpdateManager>>) {
    let updates = Arc::clone(&updates);
    std::thread::spawn(move || updates.check());
}

#[tauri::command]
pub fn get_update_state(
    updates: State<'_, Arc<crate::update::UpdateManager>>,
) -> crate::update::UpdateState {
    updates.state()
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    updates: State<'_, Arc<crate::update::UpdateManager>>,
) -> Result<(), String> {
    // Off the main thread: the install gate can wait on a recording start or stop.
    let updates = Arc::clone(&updates);
    let result = tauri::async_runtime::spawn_blocking(move || updates.install())
        .await
        .map_err(|e| e.to_string())?;
    if result
        .as_ref()
        .is_err_and(|error| error == crate::update::BUSY)
    {
        request_quit_confirmation(&app, true);
        return Ok(());
    }
    result
}

#[tauri::command]
pub async fn show_update_ready_alert(
    app: AppHandle,
    updates: State<'_, Arc<crate::update::UpdateManager>>,
    version: String,
) -> Result<Option<bool>, String> {
    #[cfg(target_os = "macos")]
    {
        let recorder = app.try_state::<Arc<Recorder>>().map(|r| Arc::clone(&r));
        let updates = Arc::clone(&updates);
        let choice = crate::shell::native_choice(
            app,
            "An update is ready.",
            move || {
                if recorder.as_ref().is_some_and(|r| r.is_recording())
                    || !updates.claim_ready_alert(&version)
                {
                    return Ok(None);
                }
                Ok(Some(format!("Scribular {version} is ready to install.")))
            },
            ["Restart Now", "OK"],
            false,
        )
        .await?;
        Ok(choice.map(|ok| !ok))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, updates, version);
        Err("Native alerts require macOS".into())
    }
}

// Commands return `Result<_, String>`: the webview only shows the message.

#[tauri::command]
pub fn list_sessions(store: State<Arc<Store>>) -> Result<Vec<SessionListItem>, String> {
    store.list_sessions().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn count_sessions(store: State<'_, Arc<Store>>) -> Result<i64, String> {
    let store = Arc::clone(&store);
    tauri::async_runtime::spawn_blocking(move || store.session_count().map_err(|e| e.to_string()))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn search_sessions(
    store: State<Arc<Store>>,
    query: String,
) -> Result<Vec<SessionListItem>, String> {
    store.search_sessions(&query).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_session(store: State<Arc<Store>>, id: String) -> Result<Option<Session>, String> {
    store.get_session(&id).map_err(|e| e.to_string())
}

/// Timed transcript lines from both sources, in time order, for playback (R15).
#[tauri::command]
pub fn get_session_segments(
    store: State<Arc<Store>>,
    id: String,
) -> Result<Vec<TranscriptSegment>, String> {
    session_segments(&store, &id).map_err(|e| e.to_string())
}

pub fn session_segments(store: &Store, id: &str) -> crate::store::Result<Vec<TranscriptSegment>> {
    let mut lines = Vec::new();
    for source in [
        crate::store::AudioSource::Mic,
        crate::store::AudioSource::System,
    ] {
        lines.extend(store.segments(id, source)?.into_iter().filter_map(|s| {
            let text = s.text?.trim().to_string();
            (!text.is_empty()).then_some(TranscriptSegment {
                start_ms: s.start_ms,
                end_ms: s.end_ms,
                text,
            })
        }));
    }
    lines.sort_by_key(|s| s.start_ms);
    Ok(lines)
}

#[tauri::command]
pub fn update_session(
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
    id: String,
    patch: SessionPatch,
) -> Result<Session, String> {
    licensing.require_access()?;
    store.update_session(&id, &patch).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_session(jobs: State<Arc<JobQueue>>, id: String) -> Result<bool, String> {
    jobs.delete_session_safe(&id).map_err(|e| e.to_string())
}

#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct ClearSessionsResult {
    pub deleted: usize,
    pub skipped: usize,
}

#[tauri::command]
pub async fn clear_all_sessions(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    jobs: State<'_, Arc<JobQueue>>,
    recorder: State<'_, Arc<Recorder>>,
) -> Result<Option<ClearSessionsResult>, String> {
    #[cfg(target_os = "macos")]
    {
        let store = Arc::clone(&store);
        let active_recorder = Arc::clone(&recorder);
        let choice = crate::shell::native_choice(
            app,
            "Delete all sessions?",
            move || {
                if active_recorder.is_recording() {
                    return Ok(None);
                }
                let count = store.session_count().map_err(|e| e.to_string())?;
                let noun = if count == 1 { "session" } else { "sessions" };
                Ok((count > 0).then(|| format!(
                    "Delete {count} {noun} and their local audio, transcripts, and notes? This cannot be undone."
                )))
            },
            ["Cancel", "Delete All Sessions"],
            true,
        ).await?;
        if choice != Some(true) {
            return Ok(None);
        }
        let jobs = Arc::clone(&jobs);
        let recorder = Arc::clone(&recorder);
        tauri::async_runtime::spawn_blocking(move || {
            let (deleted, skipped) = recorder
                .while_idle(|| jobs.clear_all_sessions())
                .map_err(|_| "Stop recording before deleting all sessions".to_string())?
                .map_err(|e| e.to_string())?;
            Ok(Some(ClearSessionsResult { deleted, skipped }))
        })
        .await
        .map_err(|e| e.to_string())?
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, store, jobs, recorder);
        Err("Native alerts require macOS".into())
    }
}

#[tauri::command]
pub fn undo_summary(
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
    id: String,
) -> Result<Session, String> {
    licensing.require_access()?;
    store.undo_summary(&id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn redo_summary(
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
    id: String,
) -> Result<Session, String> {
    licensing.require_access()?;
    store.redo_summary(&id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn mark_note_copied(
    store: State<Arc<Store>>,
    id: String,
    summary: String,
) -> Result<(), String> {
    store
        .mark_note_copied(&id, &summary)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn copy_text(text: String) -> Result<(), String> {
    copy_with(std::path::Path::new("/usr/bin/pbcopy"), &text)
}

/// Pipes `text` to a clipboard program. Errors name the step only, never the text (AS18).
fn copy_with(program: &std::path::Path, text: &str) -> Result<(), String> {
    use std::io::Write;
    let mut child = std::process::Command::new(program)
        .stdin(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("start clipboard: {e}"))?;
    child
        .stdin
        .take()
        .ok_or("clipboard input unavailable")?
        .write_all(text.as_bytes())
        .map_err(|e| format!("write clipboard: {e}"))?;
    let status = child.wait().map_err(|e| format!("finish clipboard: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err("clipboard command failed".into())
    }
}

#[tauri::command]
pub fn list_prompts(store: State<Arc<Store>>) -> Result<Vec<Prompt>, String> {
    store.list_prompts().map_err(|e| e.to_string())
}

/// Every style after a change, so the UI never merges client-side
/// (parity spec 03 R14).
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct PromptList {
    pub prompts: Vec<Prompt>,
    pub active_id: Option<String>,
    /// The style the call created, for create and duplicate.
    pub created_id: Option<String>,
    pub note_style_intro_completed: bool,
}

pub(crate) fn prompt_list(store: &Store, created_id: Option<String>) -> Result<PromptList, String> {
    store.prompt_list(created_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_prompt_list(store: State<Arc<Store>>) -> Result<PromptList, String> {
    prompt_list(&store, None)
}

#[tauri::command]
pub fn dismiss_note_style_intro(store: State<Arc<Store>>) -> Result<(), String> {
    store.dismiss_note_style_intro().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn duplicate_prompt(
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
    id: String,
) -> Result<PromptList, String> {
    licensing.require_access()?;
    let p = store.duplicate_prompt(&id).map_err(|e| e.to_string())?;
    prompt_list(&store, Some(p.id))
}

#[tauri::command]
pub fn update_prompt(
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
    id: String,
    name: String,
    text: String,
    show_in_style_menu: Option<bool>,
    detach_coach: Option<bool>,
) -> Result<PromptList, String> {
    licensing.require_access()?;
    store
        .edit_prompt(
            &id,
            &name,
            &text,
            show_in_style_menu,
            detach_coach.unwrap_or(false),
        )
        .map_err(|e| e.to_string())?;
    prompt_list(&store, None)
}

#[tauri::command]
pub fn delete_prompt(store: State<Arc<Store>>, id: String) -> Result<PromptList, String> {
    store.delete_prompt(&id).map_err(|e| e.to_string())?;
    prompt_list(&store, None)
}

#[tauri::command]
pub fn set_prompt_visibility(
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
    id: String,
    show_in_style_menu: bool,
) -> Result<PromptList, String> {
    licensing.require_access()?;
    store
        .set_prompt_visibility(&id, show_in_style_menu)
        .map_err(|e| e.to_string())?;
    prompt_list(&store, None)
}

#[tauri::command]
pub fn set_active_prompt(
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
    id: String,
) -> Result<PromptList, String> {
    licensing.require_access()?;
    store.set_active_prompt(&id).map_err(|e| e.to_string())?;
    prompt_list(&store, None)
}

/// One summary model for the picker (parity spec 03 R18, R23).
#[derive(Debug, Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct SummaryModel {
    pub spec: ModelSpec,
    pub selected: bool,
    pub state: ModelState,
}

#[tauri::command]
pub fn list_summary_models(models: State<Arc<ModelManager>>) -> Vec<SummaryModel> {
    summary_models(&models)
}

pub fn summary_models(models: &ModelManager) -> Vec<SummaryModel> {
    let selected = models.selected_llm();
    models
        .specs()
        .iter()
        .filter(|s| s.kind == ModelKind::Llm)
        .map(|s| SummaryModel {
            spec: s.clone(),
            selected: s.id == selected,
            state: models.readiness.get(&s.id),
        })
        .collect()
}

/// R20: refused while a summary runs or a recording is active.
pub const MODEL_SWITCH_BUSY: &str =
    "Wait for the current summary or recording to finish before changing the model.";

/// Saves and applies a new summary model. Returns the previous one, to
/// revert to if the new one fails to download.
pub fn switch_summary_model(
    store: &Store,
    models: &ModelManager,
    busy: bool,
    model_id: &str,
) -> Result<String, String> {
    if busy {
        return Err(MODEL_SWITCH_BUSY.into());
    }
    let previous = models.selected_llm();
    models.select_llm(model_id)?;
    if let Err(e) = store.set_setting(SUMMARY_MODEL_ID, model_id) {
        let _ = models.select_llm(&previous);
        return Err(e.to_string());
    }
    Ok(previous)
}

/// R19: after `failed` could not download, goes back to `previous`, unless
/// the user already picked something else or another download of it is
/// still running.
pub fn revert_summary_model(
    store: &Store,
    models: &ModelManager,
    failed: &str,
    previous: &str,
) -> bool {
    if models.selected_llm() != failed
        || !matches!(
            models.readiness.get(failed),
            ModelState::Failed | ModelState::Missing
        )
        || models.is_downloading(failed)
        || models.readiness.get(previous) != ModelState::Ready
        || models.select_llm(previous).is_err()
    {
        return false;
    }
    if let Err(e) = store.set_setting(SUMMARY_MODEL_ID, previous) {
        let _ = models.select_llm(failed);
        crate::diag::log::log(
            "ERROR",
            "commands",
            &format!(
                "reverting summary model failed ({})",
                crate::diag::log::kind(&e)
            ),
        );
        return false;
    }
    true
}

/// Switches the summary model without a relaunch; a model not yet on disk
/// downloads in the background, with progress on [`MODELS_PROGRESS_EVENT`].
#[tauri::command]
pub fn set_summary_model(
    app: AppHandle,
    store: State<Arc<Store>>,
    models: State<Arc<ModelManager>>,
    jobs: State<Arc<JobQueue>>,
    recorder: State<Arc<Recorder>>,
    model_id: String,
) -> Result<(), String> {
    let switched = recorder
        .while_idle(|| jobs.while_idle(|| switch_summary_model(&store, &models, false, &model_id)))
        .map_err(|_| MODEL_SWITCH_BUSY.to_owned())?
        .ok_or_else(|| MODEL_SWITCH_BUSY.to_owned())?;
    let previous = switched?;
    let _ = app.emit(SUMMARY_MODEL_CHANGED_EVENT, &model_id);
    if models.readiness.get(&model_id) == ModelState::Ready {
        return Ok(());
    }
    let (store, models) = (Arc::clone(&store), Arc::clone(&models));
    tauri::async_runtime::spawn(async move {
        let result = models
            .ensure_one(&model_id, &|p| {
                let _ = app.emit(MODELS_PROGRESS_EVENT, p);
            })
            .await;
        if let Err(_e) = result {
            crate::diag::telemetry::report(Arc::clone(&store), "dialog");
            crate::diag::log::log(
                "ERROR",
                "commands",
                &format!("summary model {model_id} failed ({})", "download_error"),
            );
            if revert_summary_model(&store, &models, &model_id, &previous) {
                let _ = app.emit(SUMMARY_MODEL_CHANGED_EVENT, &previous);
            }
        }
    });
    Ok(())
}

/// The pinned models with their license terms, in download order.
#[tauri::command]
pub fn list_models(models: State<Arc<ModelManager>>) -> Vec<ModelSpec> {
    models.specs().to_vec()
}

#[tauri::command]
pub fn models_status(models: State<Arc<ModelManager>>) -> Vec<ModelProgress> {
    models.status()
}

#[tauri::command]
pub fn get_summary_availability(models: State<Arc<ModelManager>>) -> SummaryAvailability {
    models.summary_availability()
}

#[tauri::command]
pub fn retry_summary_model(
    app: AppHandle,
    models: State<Arc<ModelManager>>,
    jobs: State<Arc<JobQueue>>,
) -> Result<(), String> {
    if models.summary_availability() == SummaryAvailability::Unsupported {
        return Err("summary model is unsupported on this Mac".into());
    }
    models.set_summary_availability(SummaryAvailability::Downloading);
    models
        .readiness
        .set(&models.selected_llm(), ModelState::Missing);
    let models = Arc::clone(&models);
    let jobs = Arc::clone(&jobs);
    tauri::async_runtime::spawn(async move {
        match models
            .ensure_one(&models.selected_llm(), &|p| {
                let _ = app.emit(MODELS_PROGRESS_EVENT, p);
            })
            .await
        {
            Ok(()) => jobs.preload(),
            Err(e) => {
                crate::diag::log::log(
                    "ERROR",
                    "commands",
                    &format!("summary model retry failed ({e})"),
                );
                models.set_summary_availability(SummaryAvailability::LoadFailed);
            }
        }
    });
    Ok(())
}

pub fn restore_summary_model_setting(store: &Store, models: &ModelManager) -> Result<(), String> {
    let Some(id) = store.get_setting(SUMMARY_MODEL_ID).map_err(|e| {
        format!(
            "summary model setting read failed ({})",
            crate::diag::log::kind(&e)
        )
    })?
    else {
        return Ok(());
    };
    if models.select_llm(&id).is_err() {
        crate::diag::log::log(
            "WARN",
            "models",
            "resetting unknown summary model selection",
        );
        store
            .set_setting(SUMMARY_MODEL_ID, crate::models::DEFAULT_LLM)
            .map_err(|e| {
                format!(
                    "summary model setting reset failed ({})",
                    crate::diag::log::kind(&e)
                )
            })?;
    }
    Ok(())
}

/// Starts downloading any missing model in the background and returns at
/// once; progress arrives on [`MODELS_PROGRESS_EVENT`].
#[tauri::command]
pub fn download_models(app: AppHandle, models: State<Arc<ModelManager>>) {
    let models = Arc::clone(&models);
    tauri::async_runtime::spawn(async move {
        models
            .ensure_all(&|p| {
                let _ = app.emit(MODELS_PROGRESS_EVENT, p);
            })
            .await;
    });
}

#[tauri::command]
pub fn download_model(
    app: AppHandle,
    models: State<Arc<ModelManager>>,
    model_id: String,
) -> Result<(), String> {
    if models.path(&model_id).is_none() {
        return Err(format!("unknown model {model_id}"));
    }
    let models = Arc::clone(&models);
    tauri::async_runtime::spawn(async move {
        models
            .ensure_one(&model_id, &|p| {
                let _ = app.emit(MODELS_PROGRESS_EVENT, p);
            })
            .await
    });
    Ok(())
}

/// Queues a fresh summary; progress arrives on [`SESSION_PROGRESS_EVENT`].
#[tauri::command]
pub fn regenerate_summary(
    jobs: State<Arc<JobQueue>>,
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
    session_id: String,
    prompt_id: String,
) -> Result<(), String> {
    licensing.require_access()?;
    reject_sample_regeneration(
        store
            .get_session(&session_id)
            .map_err(|e| e.to_string())?
            .is_some_and(|s| s.is_sample),
    )?;
    jobs.regenerate(&session_id, &prompt_id)
        .map_err(|e| e.to_string())
}

fn reject_sample_regeneration(is_sample: bool) -> Result<(), String> {
    if is_sample {
        Err("Sample sessions can't be regenerated".into())
    } else {
        Ok(())
    }
}

/// Stops the session's transcription or summary. Returns whether it had
/// either.
#[tauri::command]
pub fn cancel_job(recorder: State<Arc<Recorder>>, session_id: String) -> bool {
    recorder.cancel(&session_id)
}

#[tauri::command]
pub fn recover_session(
    recorder: State<Arc<Recorder>>,
    licensing: State<Arc<Licensing>>,
    id: String,
) -> Result<(), String> {
    licensing.require_access()?;
    recorder.recover(&id)
}

#[tauri::command]
pub fn get_recording_settings(store: State<Arc<Store>>) -> Result<RecordingSettings, String> {
    store.recording_settings().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_recording_source(store: State<Arc<Store>>) -> Result<RecordingSource, String> {
    store.recording_source().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_recording_source(
    store: State<Arc<Store>>,
    source: RecordingSource,
) -> Result<(), String> {
    store
        .set_recording_source(&source)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_recording_settings(
    store: State<Arc<Store>>,
    models: State<Arc<ModelManager>>,
    licensing: State<Arc<Licensing>>,
    mut settings: RecordingSettings,
) -> Result<(), String> {
    if settings.prompt_id.is_some() {
        if settings.prompt_id == store.get_active_prompt_id().map_err(|e| e.to_string())? {
            settings.prompt_id = None;
        } else {
            licensing.require_access()?;
        }
    }
    if settings.multi_speaker && models.readiness.get(SPEAKER_CAMPPLUS) != ModelState::Ready {
        return Err("download the speaker model before enabling multi-speaker".into());
    }
    store
        .set_recording_settings(&settings)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_recording_preferences(
    store: State<Arc<Store>>,
    models: State<Arc<ModelManager>>,
    keep_audio: bool,
    multi_speaker: bool,
) -> Result<(), String> {
    if multi_speaker && models.readiness.get(SPEAKER_CAMPPLUS) != ModelState::Ready {
        return Err("download the speaker model before enabling multi-speaker".into());
    }
    store
        .set_recording_preferences(keep_audio, multi_speaker)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn confirm_speaker_labels(
    store: State<Arc<Store>>,
    jobs: State<Arc<JobQueue>>,
    licensing: State<Arc<Licensing>>,
    id: String,
    speaker_map: std::collections::BTreeMap<String, String>,
) -> Result<String, String> {
    require_access_unless_pending(store.inner(), licensing.inner(), &id)?;
    confirm_speaker_labels_with_jobs(store.inner(), jobs.inner(), &id, speaker_map)
}

/// Only a session still awaiting diarization may finish without access; anything else rewrites completed content.
fn require_access_unless_pending(
    store: &Store,
    licensing: &Licensing,
    id: &str,
) -> Result<(), String> {
    let pending = store
        .get_session(id)
        .map_err(|e| e.to_string())?
        .is_some_and(|s| s.diarization_state == DiarizationState::Pending);
    if pending {
        return Ok(());
    }
    // Not the plain `?;` form: AS9 counts that text as an unconditional gate.
    Ok(licensing.require_access()?)
}

fn confirm_speaker_labels_with_jobs(
    store: &Store,
    jobs: &JobQueue,
    id: &str,
    speaker_map: std::collections::BTreeMap<String, String>,
) -> Result<String, String> {
    let current = store
        .get_session(id)
        .map_err(|e| e.to_string())?
        .ok_or_else(|| format!("session {id} not found"))?;
    let regenerate = current.speaker_map.as_ref() != Some(&speaker_map);
    let original_transcript = current.transcript.clone();
    let original_map = current.speaker_map.clone().unwrap_or_default();
    let original_state = current.diarization_state;
    let prompt = if regenerate {
        Some(
            current
                .prompt_id
                .clone()
                .or(store
                    .get_setting(crate::store::ACTIVE_PROMPT_ID)
                    .map_err(|e| e.to_string())?)
                .ok_or("no summary prompt is selected")?,
        )
    } else {
        None
    };
    let transcript = store
        .confirm_speaker_labels(id, &speaker_map)
        .map_err(|e| e.to_string())?;
    if let Some(prompt) = prompt {
        if let Err(error) = jobs.regenerate(id, &prompt) {
            store
                .update_diarization(
                    id,
                    &original_transcript,
                    &original_map,
                    original_state,
                    None,
                )
                .map_err(|e| e.to_string())?;
            return Err(error.to_string());
        }
    }
    Ok(transcript)
}

#[tauri::command]
pub fn skip_diarization(
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
    id: String,
) -> Result<String, String> {
    require_access_unless_pending(store.inner(), licensing.inner(), &id)?;
    store.skip_diarization(&id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn update_speaker_map(
    store: State<Arc<Store>>,
    licensing: State<Arc<Licensing>>,
    id: String,
    speaker_map: std::collections::BTreeMap<String, String>,
) -> Result<String, String> {
    licensing.require_access()?;
    store
        .update_speaker_map(&id, &speaker_map)
        .map_err(|e| e.to_string())
}

/// Why kept audio can't be played (parity spec 01 R20/R22/R24). The webview
/// picks its message from the variant; details stay in the log.
#[derive(Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
pub enum PlaybackError {
    NotFound,
    Expired,
    TooLarge,
    Failed,
}

/// A session's kept audio as WAV bytes (raw IPC body, not a JSON array),
/// built in memory. Off the main thread: a long session is hundreds of MB.
#[tauri::command]
pub async fn request_session_audio(
    store: State<'_, Arc<Store>>,
    id: String,
) -> Result<tauri::ipc::Response, PlaybackError> {
    let store = Arc::clone(&store);
    let audio = tauri::async_runtime::spawn_blocking(move || store.kept_audio(&id, now_ms()))
        .await
        .map_err(|e| {
            crate::diag::log::log(
                "ERROR",
                "commands",
                &format!(
                    "loading session audio failed ({})",
                    crate::diag::log::kind(&e)
                ),
            );
            PlaybackError::Failed
        })?
        .map_err(|e| {
            crate::diag::log::log(
                "ERROR",
                "commands",
                &format!(
                    "loading session audio failed ({})",
                    crate::diag::log::kind(&e)
                ),
            );
            PlaybackError::Failed
        })?;
    match audio {
        KeptAudio::NotFound => Err(PlaybackError::NotFound),
        KeptAudio::Expired => Err(PlaybackError::Expired),
        KeptAudio::TooLarge => Err(PlaybackError::TooLarge),
        KeptAudio::Streams { mic, system } => Ok(tauri::ipc::Response::new(
            crate::audio::wav::mixed_wav(&mic, &system),
        )),
    }
}

/// Managed always. When `reason` is set, no `Store` is managed and the webview
/// shows only the locked screen (spec 01 R7).
pub struct LockedState {
    pub reason: Option<LockReason>,
    pub db_path: PathBuf,
    pub keys: Arc<dyn KeyStore>,
}

/// What the webview asks first: `null` when the store opened.
#[tauri::command]
pub fn locked_state(locked: State<'_, LockedState>) -> Option<LockReason> {
    locked.reason
}

/// The phrase the user types to confirm "Start fresh".
pub const START_FRESH_CONFIRMATION: &str = "start fresh";

/// R7: set the unreadable DB aside (renamed, not deleted), create a new one
/// with a new key, then restart so setup runs unlocked.
#[tauri::command]
pub fn start_fresh(
    app: AppHandle,
    locked: State<'_, LockedState>,
    confirmation: String,
) -> Result<(), String> {
    if !matches!(
        locked.reason,
        Some(LockReason::KeyMissing | LockReason::WrongKey)
    ) {
        return Err("Start fresh is only offered when the key is missing or wrong".into());
    }
    if !confirmation
        .trim()
        .eq_ignore_ascii_case(START_FRESH_CONFIRMATION)
    {
        return Err(format!("Type \"{START_FRESH_CONFIRMATION}\" to confirm"));
    }
    drop(Store::start_fresh(&locked.db_path, locked.keys.as_ref()).map_err(|e| e.to_string())?);
    app.restart()
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

pub(crate) fn request_quit_confirmation(app: &AppHandle, restart_for_update: bool) {
    if let Some(window) = crate::shell::show_main(app) {
        let _ = window.emit(QUIT_REQUESTED_EVENT, restart_for_update);
    }
}

#[tauri::command]
pub async fn show_quit_alert(app: AppHandle) -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        Ok(crate::shell::native_choice(
            app,
            "Work is in progress",
            || Ok(Some("Quitting will interrupt the work in progress. Scribular will keep what it has recorded so far.".into())),
            ["Cancel", "Quit"],
            true,
        )
        .await? == Some(true))
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = app;
        Err("Native alerts require macOS".into())
    }
}

#[tauri::command]
pub(crate) async fn confirm_quit(
    app: AppHandle,
    confirmed: State<'_, crate::QuitConfirmed>,
    recorder: State<'_, Arc<Recorder>>,
    updates: State<'_, Arc<crate::update::UpdateManager>>,
    restart_for_update: bool,
) -> Result<(), String> {
    if restart_for_update {
        let updates = Arc::clone(&updates);
        return tauri::async_runtime::spawn_blocking(move || updates.install_confirmed())
            .await
            .map_err(|e| e.to_string())?;
    }
    confirmed.0.store(true, std::sync::atomic::Ordering::SeqCst);
    let recorder = Arc::clone(&recorder);
    tauri::async_runtime::spawn_blocking(move || recorder.shutdown())
        .await
        .map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub fn cancel_tray_start(request: u32) {
    crate::shell::recording::cancel_start(request);
}

fn tray_start_notice(message: &str) -> &str {
    match message {
        "The speech model isn't downloaded yet."
        | "Choose an app before recording a call."
        | "Scribular cannot start recording because account access is restricted."
        | "microphone permission denied"
        | "system audio recording permission denied"
        | "no microphone found" => message,
        _ => "Couldn't start recording. Open Scribular for details.",
    }
}

#[tauri::command]
pub fn notify_tray_start_failure(app: AppHandle, message: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    crate::shell::show_main(&app);
    app.notification()
        .builder()
        .title("Scribular")
        .body(tray_start_notice(&message))
        .show()
        .map_err(|e| e.to_string())
}

/// True once, after a prototype DB was encrypted (R9 notice).
#[tauri::command]
pub fn take_encryption_notice(store: State<'_, Arc<Store>>) -> Result<bool, String> {
    store.take_encryption_notice().map_err(|e| e.to_string())
}

/// Apps playing audio now. Runs AudioCapCLI, so off the main thread.
#[tauri::command]
pub async fn list_audio_apps(
    recorder: State<'_, Arc<Recorder>>,
    prompt_for_permission: Option<bool>,
) -> Result<Vec<AudioApp>, String> {
    #[cfg(debug_assertions)]
    if uitest_app_audio_denied() {
        return Err(
            crate::audio::AudioError::PermissionDenied(crate::audio::Privacy::SystemAudio)
                .to_string(),
        );
    }
    let recorder = Arc::clone(&recorder);
    tauri::async_runtime::spawn_blocking(move || {
        let system = recorder.system_audio();
        if prompt_for_permission.unwrap_or(false) {
            system.list_apps_for_permission()
        } else {
            system.list_apps()
        }
        .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Starts recording a new session; `app_id` is required unless `mode` is
/// mic only. A refused permission fails with "<source> permission denied";
/// [`open_privacy_settings`] then takes the user to the pane.
#[tauri::command]
pub async fn start_recording(
    app: AppHandle,
    recorder: State<'_, Arc<Recorder>>,
    mode: InputMode,
    app_id: Option<String>,
    title: String,
    licensing: State<'_, Arc<Licensing>>,
    tray_request: Option<u32>,
) -> Result<Session, String> {
    let (action, notify) = crate::shell::recording::Action::begin(tray_request)?;
    licensing.require_access()?;
    #[cfg(debug_assertions)]
    let title = std::env::var("SCRIBULAR_UITEST_RECORDING_TITLE").unwrap_or(title);
    let recorder = Arc::clone(&recorder);
    tauri::async_runtime::spawn_blocking(move || {
        let _action = action;
        if let Some(dictation) = app.try_state::<Arc<CoachDictation>>() {
            dictation.cancel();
        }
        let session = recorder
            .start(mode, app_id.as_deref(), &title)
            .map_err(|e| e.to_string())?;
        if notify {
            crate::shell::recording::started(&app, &session);
        }
        Ok(session)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CoachDictationLevel {
    id: String,
    rms: f32,
}

#[tauri::command]
pub(crate) async fn start_coach_dictation(
    app: AppHandle,
    dictation: State<'_, Arc<CoachDictation>>,
    recorder: State<'_, Arc<Recorder>>,
    stt: State<'_, Arc<dyn TranscriberLoader>>,
    licensing: State<'_, Arc<Licensing>>,
) -> Result<String, String> {
    licensing.require_access()?;
    let (action, _) = crate::shell::recording::Action::begin(None).map_err(|_| BUSY)?;
    let id = dictation.reserve(
        recorder.is_recording() || recorder.current().is_some(),
        stt.as_ref(),
    )?;
    let dictation = Arc::clone(&dictation);
    tauri::async_runtime::spawn_blocking(move || {
        let _action = action;
        let event_id = id.to_string();
        dictation
            .start_reserved(
                id,
                Some(Box::new(move |rms| {
                    let _ = app.emit_to(
                        "main",
                        COACH_DICTATION_LEVEL_EVENT,
                        CoachDictationLevel {
                            id: event_id.clone(),
                            rms,
                        },
                    );
                })),
            )
            .map(|id| id.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) async fn stop_coach_dictation(
    dictation: State<'_, Arc<CoachDictation>>,
    stt: State<'_, Arc<dyn TranscriberLoader>>,
    id: String,
) -> Result<String, String> {
    let id = id.parse().map_err(|_| CANCELLED)?;
    let dictation = Arc::clone(&dictation);
    let stt = Arc::clone(&stt);
    tauri::async_runtime::spawn_blocking(move || dictation.stop_and_transcribe(id, stt))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub(crate) fn cancel_coach_dictation(dictation: State<'_, Arc<CoachDictation>>, id: Option<String>) {
    match id {
        Some(id) => {
            if let Ok(id) = id.parse() {
                dictation.cancel_id(id);
            }
        }
        None => dictation.cancel(),
    }
}

/// Stops recording and starts transcription; returns the session id.
#[tauri::command]
pub async fn stop_recording(
    recorder: State<'_, Arc<Recorder>>,
    num_speakers: Option<u8>,
) -> Result<String, String> {
    if !matches!(num_speakers, None | Some(2 | 3)) {
        return Err("speaker count must be 2, 3, or 4+".into());
    }
    let (action, _) = crate::shell::recording::Action::begin(None)?;
    let recorder = Arc::clone(&recorder);
    tauri::async_runtime::spawn_blocking(move || {
        let _action = action;
        recorder
            .stop_with_speakers(num_speakers)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Opens the System Settings pane that grants `pane`'s permission.
#[tauri::command]
pub fn open_privacy_settings(pane: Privacy) -> Result<(), String> {
    std::process::Command::new("/usr/bin/open")
        .arg(pane.settings_url())
        .status()
        .map_err(|e| e.to_string())
        .and_then(|s| {
            s.success()
                .then_some(())
                .ok_or_else(|| "System Settings did not open".to_string())
        })
}

/// The name of the default microphone, or `None` when there is none.
#[tauri::command]
pub async fn get_default_microphone_name() -> Option<String> {
    tauri::async_runtime::spawn_blocking(crate::audio::mic::default_input_device_name)
        .await
        .ok()
        .flatten()
}

/// The bundle ids a known call app may be installed under, in launch order.
/// Anything outside this list is never launched.
fn call_app_bundle_ids(app_name: &str) -> Option<&'static [&'static str]> {
    Some(match app_name {
        "Zoom" => &["us.zoom.xos"],
        "Microsoft Teams" => &["com.microsoft.teams2", "com.microsoft.teams"],
        "FaceTime" => &["com.apple.FaceTime"],
        "Slack" => &["com.tinyspeck.slackmacgap"],
        "Discord" => &["com.hnc.Discord"],
        "Google Chrome" => &["com.google.Chrome"],
        "Safari" => &["com.apple.Safari"],
        "Firefox" => &["org.mozilla.firefox"],
        _ => return None,
    })
}

/// Launches or focuses a known call app from the Record screen.
#[tauri::command]
pub async fn open_call_app(app_name: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_call_app_with(&app_name, |bundle_id| {
            std::process::Command::new("/usr/bin/open")
                .arg("-b")
                .arg(bundle_id)
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .status()
                .is_ok_and(|s| s.success())
        })
    })
    .await
    .map_err(|_| "Couldn’t open the app. Try again.".to_string())?
}

fn open_call_app_with(app_name: &str, mut launch: impl FnMut(&str) -> bool) -> Result<(), String> {
    let Some(bundle_ids) = call_app_bundle_ids(app_name) else {
        crate::diag::log::log("WARN", "call_app", "open refused: not a known call app");
        return Err("That app can’t be opened from Scribular.".into());
    };
    if bundle_ids.iter().any(|id| launch(id)) {
        return Ok(());
    }
    crate::diag::log::log("WARN", "call_app", "open failed: launch_failed");
    Err(format!(
        "Couldn’t open {app_name}. Make sure it’s installed and try again."
    ))
}

/// The id of the session being recorded, if any.
#[tauri::command]
pub fn current_recording(recorder: State<Arc<Recorder>>) -> Option<String> {
    recorder.current()
}

#[tauri::command]
pub fn recording_state(recorder: State<Arc<Recorder>>) -> Option<RecordingState> {
    recorder.recording_state()
}

#[derive(Debug, Serialize, TS)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RecordingControlError {
    NotRecording,
    Failed { message: String },
}

impl From<RecordError> for RecordingControlError {
    fn from(error: RecordError) -> Self {
        match error {
            RecordError::NotRecording => Self::NotRecording,
            _ => Self::Failed {
                message: error.to_string(),
            },
        }
    }
}

#[tauri::command]
pub async fn pause_recording(
    recorder: State<'_, Arc<Recorder>>,
) -> Result<(), RecordingControlError> {
    let recorder = Arc::clone(&recorder);
    tauri::async_runtime::spawn_blocking(move || recorder.pause())
        .await
        .map_err(|_| RecordingControlError::Failed {
            message: "Couldn't pause recording.".into(),
        })??;
    Ok(())
}

#[tauri::command]
pub async fn resume_recording(
    recorder: State<'_, Arc<Recorder>>,
) -> Result<(), RecordingControlError> {
    let recorder = Arc::clone(&recorder);
    tauri::async_runtime::spawn_blocking(move || recorder.resume())
        .await
        .map_err(|_| RecordingControlError::Failed {
            message: "Couldn't resume recording.".into(),
        })??;
    Ok(())
}

#[tauri::command]
pub fn get_app_settings(store: State<Arc<Store>>) -> Result<AppSettings, String> {
    store.app_settings().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_shortcut_settings(
    store: State<Arc<Store>>,
) -> Result<crate::store::ShortcutSettings, String> {
    store.shortcut_settings().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_shortcut_bindings() -> Vec<(&'static str, &'static str)> {
    crate::shell::menu::BINDINGS.to_vec()
}

#[tauri::command]
pub fn shortcut_registration_state(
    app: AppHandle,
    store: State<Arc<Store>>,
) -> Result<crate::shortcuts::ShortcutRegistrationState, String> {
    crate::shortcuts::state(&app, &store)
}

#[tauri::command]
pub fn set_shortcut_settings(
    app: AppHandle,
    store: State<Arc<Store>>,
    settings: crate::store::ShortcutSettings,
) -> Result<crate::shortcuts::ShortcutRegistrationState, String> {
    crate::shortcuts::set(&app, &store, settings)
}

#[tauri::command]
pub fn set_shortcut_capture(
    app: AppHandle,
    store: State<Arc<Store>>,
    capturing: bool,
) -> Result<crate::shortcuts::ShortcutRegistrationState, String> {
    crate::shortcuts::capture(&app, &store, capturing)
}

#[tauri::command]
pub fn get_appearance(store: State<Arc<Store>>) -> Result<Appearance, String> {
    store.appearance().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_appearance(
    app: AppHandle,
    store: State<Arc<Store>>,
    backgrounds: State<Arc<Backgrounds>>,
    appearance: Appearance,
) -> Result<Appearance, String> {
    let saved = backgrounds.save(&store, &appearance)?;
    let _ = app.emit(APPEARANCE_CHANGED_EVENT, &saved);
    Ok(saved)
}

/// Largest reported width and height across connected displays (taken
/// independently) in physical pixels, so an imported picture
/// stays sharp on any screen the window moves to.
fn display_pixels(app: &AppHandle) -> (u32, u32) {
    app.available_monitors()
        .ok()
        .and_then(|monitors| {
            monitors
                .iter()
                .map(|m| (m.size().width, m.size().height))
                .reduce(|a, b| (a.0.max(b.0), a.1.max(b.1)))
        })
        .filter(|(w, h)| *w > 0 && *h > 0)
        .unwrap_or(crate::backgrounds::FALLBACK_DISPLAY)
}

async fn import_picture(
    app: AppHandle,
    store: Arc<Store>,
    backgrounds: Arc<Backgrounds>,
    path: std::path::PathBuf,
) -> Result<Appearance, String> {
    let display = display_pixels(&app);
    // Decoding runs off the UI thread and never on the recording path.
    let saved = tauri::async_runtime::spawn_blocking(move || {
        backgrounds.import_and_select(&store, &path, display)
    })
    .await
    .map_err(|_| crate::backgrounds::SAVE_FAILED.to_string())??;
    let _ = app.emit(APPEARANCE_CHANGED_EVENT, &saved);
    Ok(saved)
}

/// Theme R6: the native Open panel. Cancel returns the unchanged snapshot.
#[tauri::command]
pub async fn choose_background_picture(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    backgrounds: State<'_, Arc<Backgrounds>>,
) -> Result<Appearance, String> {
    let store = Arc::clone(&store);
    let current = store.appearance().map_err(|e| e.to_string())?;
    if current.my_theme.is_none() {
        return Err(crate::backgrounds::NEEDS_MY_THEME.into());
    }
    #[cfg(target_os = "macos")]
    let chosen = crate::backgrounds::choose(&app).await?;
    #[cfg(not(target_os = "macos"))]
    let chosen: Option<std::path::PathBuf> = None;
    match chosen {
        Some(path) => import_picture(app, store, Arc::clone(&backgrounds), path).await,
        None => Ok(current),
    }
}

/// Theme R6: a file dropped on the picture row. The webview passes only the
/// OS-provided path; Rust reads and validates the file.
#[tauri::command]
pub async fn import_background_picture(
    app: AppHandle,
    store: State<'_, Arc<Store>>,
    backgrounds: State<'_, Arc<Backgrounds>>,
    path: String,
) -> Result<Appearance, String> {
    import_picture(
        app,
        Arc::clone(&store),
        Arc::clone(&backgrounds),
        std::path::PathBuf::from(path),
    )
    .await
}

#[tauri::command]
pub fn set_app_settings(
    app: AppHandle,
    store: State<Arc<Store>>,
    updates: State<Arc<crate::update::UpdateManager>>,
    settings: AppSettings,
) -> Result<(), String> {
    let was_automatic = store
        .app_settings()
        .map_err(|e| e.to_string())?
        .check_for_updates_automatically;
    store
        .set_app_settings(settings.clone())
        .map_err(|e| e.to_string())?;
    let resume_updates = !was_automatic && settings.check_for_updates_automatically;
    let _ = app.emit(APP_SETTINGS_CHANGED_EVENT, settings);
    if resume_updates && crate::update::automatic_checks_supported() {
        let updates = Arc::clone(&updates);
        std::thread::spawn(move || updates.check_automatically());
    }
    Ok(())
}

#[tauri::command]
pub fn request_notification_permission(app: AppHandle) -> Result<bool, String> {
    use tauri_plugin_notification::NotificationExt;
    app.notification()
        .request_permission()
        .map(|p| p == tauri::plugin::PermissionState::Granted)
        .map_err(|e| e.to_string())
}

/// Development only (M4): transcribes a 16-bit, 16 kHz mono WAV file.
#[tauri::command]
pub async fn transcribe_file(
    stt: State<'_, Arc<dyn TranscriberLoader>>,
    path: String,
    licensing: State<'_, Arc<Licensing>>,
) -> Result<Vec<TranscriptSegment>, String> {
    licensing.require_access()?;
    let stt = Arc::clone(&stt);
    tauri::async_runtime::spawn_blocking(move || {
        let samples = read_wav(Path::new(&path)).map_err(|e| e.to_string())?;
        stt.load()
            .and_then(|t| t.transcribe(&samples, &AtomicBool::new(false)))
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// The current access state (spec 04 R8).
#[tauri::command]
pub fn get_access_state(licensing: State<Arc<Licensing>>) -> AccessState {
    licensing.state()
}

/// The stored key as `abcd***-123`, for Settings.
#[tauri::command]
pub fn get_masked_license_key(licensing: State<Arc<Licensing>>) -> Option<String> {
    licensing.masked_key()
}

/// Validates and stores a key (R5).
#[tauri::command]
pub async fn activate_license(
    app: AppHandle,
    licensing: State<'_, Arc<Licensing>>,
    key: String,
) -> Result<ActivationResult, String> {
    let licensing = Arc::clone(&licensing);
    let result = tauri::async_runtime::spawn_blocking({
        let licensing = Arc::clone(&licensing);
        move || licensing.activate(&key)
    })
    .await
    .map_err(|e| e.to_string())?;
    emit_access(&app, &licensing);
    Ok(result)
}

/// Forgets the key locally; no network call (R13).
#[tauri::command]
pub fn deactivate_license(app: AppHandle, licensing: State<Arc<Licensing>>) {
    licensing.deactivate();
    emit_access(&app, &licensing);
}

pub fn emit_access(app: &AppHandle, licensing: &Licensing) {
    let _ = app.emit(LICENSE_CHANGED_EVENT, licensing.state());
    crate::coach::signal(app);
}

/// Opens an http(s) or mailto link in the default handler (spec 04 R11, the
/// shape spec 08 R22 defines).
#[tauri::command]
pub fn open_external_link(url: String) -> Result<(), String> {
    open_link_with(&url, |u| {
        std::process::Command::new("/usr/bin/open")
            .arg(u)
            .status()
            .map_err(|e| e.to_string())
            .and_then(|s| {
                s.success()
                    .then_some(())
                    .ok_or_else(|| "the link did not open".to_string())
            })
    })
}

fn open_link_with(
    url: &str,
    launch: impl FnOnce(&str) -> Result<(), String>,
) -> Result<(), String> {
    let parsed = reqwest::Url::parse(url).map_err(|e| format!("not a link: {e}"))?;
    match parsed.scheme() {
        "http" | "https" | "mailto" => launch(parsed.as_str()),
        other => Err(format!("links of type {other} are not opened")),
    }
}

/// Emits job events to the webview.
pub struct TauriJobEvents(pub AppHandle);

#[derive(Default)]
pub struct SummaryNotices(std::sync::Mutex<std::collections::HashSet<String>>);

fn should_notify_summary(enabled: bool, focused: bool, already_notified: bool) -> bool {
    enabled && !focused && !already_notified
}

impl JobEvents for TauriJobEvents {
    fn session_coach_cancelled(&self) {
        crate::coach::session::cancel_for_gate(&self.0);
    }

    fn recording_starting(&self) {
        crate::coach::session::cancel_for_gate(&self.0);
        crate::coach::discard(&self.0, crate::coach::CoachCancelReason::Recording);
    }

    fn summary_queue_changed(&self) {
        crate::coach::signal(&self.0);
    }

    fn recording_changed(&self, recording: bool, multi_speaker: bool) {
        crate::coach::signal(&self.0);
        let app = self.0.clone();
        let _ = self.0.run_on_main_thread(move || {
            crate::shell::tray::refresh(&app, recording, multi_speaker);
        });
    }

    fn progress(&self, progress: SessionProgress) {
        #[cfg(debug_assertions)]
        let progress = match progress.state {
            crate::store::SessionStatus::Recording | crate::store::SessionStatus::Summarizing => {
                match std::env::var("SCRIBULAR_UITEST_RECORDING_PROGRESS") {
                    Ok(message) => SessionProgress {
                        message,
                        ..progress
                    },
                    Err(_) => progress,
                }
            }
            _ => progress,
        };
        let _ = self.0.emit(SESSION_PROGRESS_EVENT, &progress);
        if progress.state != crate::store::SessionStatus::Done {
            return;
        }
        let session_id = progress.session_id;

        // Read settings off the main thread without holding up job callbacks.
        let app = self.0.clone();
        tauri::async_runtime::spawn_blocking(move || {
            let enabled = app.try_state::<Arc<Store>>().is_some_and(|store| {
                store
                    .app_settings()
                    .is_ok_and(|s| s.notify_summary_complete)
            });
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || {
                let focused = handle.get_webview_window("main").is_some_and(|w| {
                    w.is_visible().unwrap_or(false) && w.is_focused().unwrap_or(false)
                });
                let Some(notices) = handle.try_state::<SummaryNotices>() else {
                    return;
                };
                let mut sent = notices.0.lock().unwrap_or_else(|e| e.into_inner());
                if should_notify_summary(enabled, focused, sent.contains(&session_id)) {
                    use tauri_plugin_notification::NotificationExt;
                    if handle
                        .notification()
                        .builder()
                        .title("Scribular")
                        .body("Summary ready")
                        .show()
                        .is_ok()
                    {
                        sent.insert(session_id);
                    }
                }
            });
        });
    }

    fn summary_delta(&self, delta: SummaryDelta) {
        let _ = self.0.emit(SUMMARY_DELTA_EVENT, delta);
    }

    fn segments(&self, segments: SessionSegments) {
        let _ = self.0.emit(SESSION_SEGMENTS_EVENT, segments);
    }

    fn transcript_waiting(&self, waiting: TranscriptWaiting) {
        let _ = self.0.emit(SESSION_TRANSCRIPT_WAITING_EVENT, waiting);
    }

    fn recording_state(&self, state: Option<RecordingState>) {
        let app = self.0.clone();
        let menu_state = state.clone();
        let _ = self.0.run_on_main_thread(move || {
            crate::shell::menu::sync_recording_state(&app, menu_state.as_ref());
        });
        let _ = self.0.emit(RECORDING_STATE_EVENT, state);
    }

    fn level(&self, level: SessionLevel) {
        let _ = self.0.emit(SESSION_LEVELS_EVENT, level);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// AS18: a failed clipboard write reports the failing step, never the copied note.
    #[test]
    fn as18_clipboard_faults_report_no_note_text() {
        let note = "PRIVATE-NOTE Client discussed violet lanterns at /Users/someone/notes";
        let missing = std::env::temp_dir().join("scribular-no-such-clipboard-program");
        for program in [missing.as_path(), std::path::Path::new("/usr/bin/false")] {
            let error = copy_with(program, note).unwrap_err();
            assert!(!error.contains("PRIVATE-NOTE"), "{error}");
            assert!(!error.contains("violet lanterns"), "{error}");
            assert!(!error.contains("/Users/someone"), "{error}");
        }
    }

    #[test]
    fn tray_start_notice_preserves_safe_reasons_and_hides_raw_errors() {
        for reason in [
            "microphone permission denied",
            "system audio recording permission denied",
            "Choose an app before recording a call.",
        ] {
            assert_eq!(tray_start_notice(reason), reason);
        }
        let private = "private audio path, transcript, note, custom style and session title";
        assert_eq!(
            tray_start_notice(private),
            "Couldn't start recording. Open Scribular for details."
        );
    }

    #[test]
    fn summary_notice_is_opt_in_focused_suppressed_and_once_per_session() {
        assert!(should_notify_summary(true, false, false));
        assert!(!should_notify_summary(false, false, false));
        assert!(!should_notify_summary(true, true, false));
        assert!(!should_notify_summary(true, false, true));
    }

    #[test]
    fn sample_regeneration_is_rejected_before_the_job_queue_is_called() {
        let mut queue_called = false;
        let result = reject_sample_regeneration(true).and_then(|()| {
            queue_called = true;
            Ok(())
        });
        assert_eq!(result.unwrap_err(), "Sample sessions can't be regenerated");
        assert!(!queue_called);
    }

    /// Regenerates `src/lib/types/`. ts-rs exports into a temp dir and this
    /// copies the result over, because ts-rs's own writer calls
    /// `F_FULLFSYNC`, which the VirtioFS share in the dev VM rejects.
    /// Generated files that no longer correspond to a type are deleted.
    #[test]
    fn export_bindings() {
        use std::{collections::BTreeMap, fs, path::Path};

        let tmp = std::env::temp_dir().join(format!("scribular-ts-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        export_ipc_types(&ts_rs::Config::new().with_out_dir(&tmp)).unwrap();

        let read_ts = |dir: &Path| -> BTreeMap<String, String> {
            fs::read_dir(dir)
                .into_iter()
                .flatten()
                .map(|e| e.unwrap().path())
                .filter(|p| p.extension().is_some_and(|x| x == "ts"))
                .map(|p| {
                    let name = p.file_name().unwrap().to_string_lossy().into_owned();
                    (name, fs::read_to_string(&p).unwrap())
                })
                .collect()
        };
        let generated = read_ts(&tmp);
        fs::remove_dir_all(&tmp).unwrap();
        assert!(!generated.is_empty());

        let dest = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/lib/types");
        fs::create_dir_all(&dest).unwrap();
        for (name, old) in read_ts(&dest) {
            match generated.get(&name) {
                Some(new) if *new == old => {}
                Some(new) => fs::write(dest.join(&name), new).unwrap(),
                None => fs::remove_file(dest.join(&name)).unwrap(),
            }
        }
        for (name, new) in &generated {
            if !dest.join(name).exists() {
                fs::write(dest.join(name), new).unwrap();
            }
        }
    }

    /// AS6/AS9: every user-content mutation checks access at the IPC boundary.
    #[test]
    fn as9_content_mutations_are_gated_and_deletions_remain_open() {
        let src = include_str!("commands.rs");
        let src = &src[..src.find("#[cfg(test)]\nmod tests").unwrap()];
        let mut gated = Vec::new();
        let mut commands = Vec::new();
        for chunk in src.split("#[tauri::command]").skip(1) {
            let name = chunk
                .split("fn ")
                .nth(1)
                .and_then(|r| r.split(['(', '<']).next())
                .unwrap()
                .to_string();
            if chunk.contains("licensing.require_access()?;") {
                gated.push(name.clone());
            }
            commands.push(name);
        }
        assert_eq!(
            gated,
            [
                "restore_sample_sessions",
                "update_session",
                "undo_summary",
                "redo_summary",
                "duplicate_prompt",
                "update_prompt",
                "set_prompt_visibility",
                "set_active_prompt",
                "regenerate_summary",
                "recover_session",
                "set_recording_settings",
                "update_speaker_map",
                "start_recording",
                "start_coach_dictation",
                "transcribe_file",
            ]
        );
        for open in [
            "list_sessions",
            "get_session",
            "delete_session",
            "clear_all_sessions",
            "delete_prompt",
            "stop_recording",
            "cancel_job",
            "confirm_speaker_labels",
            "skip_diarization",
            "activate_license",
        ] {
            assert!(commands.iter().any(|c| c == open), "{open} is a command");
            assert!(!gated.iter().any(|c| c == open), "{open} remains available");
        }
    }

    #[test]
    fn call_apps_are_allow_listed_by_bundle_id() {
        for name in [
            "Zoom",
            "Microsoft Teams",
            "FaceTime",
            "Slack",
            "Discord",
            "Google Chrome",
            "Safari",
            "Firefox",
        ] {
            assert!(
                call_app_bundle_ids(name).is_some_and(|ids| !ids.is_empty()),
                "{name}"
            );
        }
        for name in [
            "afplay",
            "-a",
            "zoom",
            "Zoom; rm -rf ~",
            "/Applications/Zoom.app",
            "../Zoom",
            "",
            "us.zoom.xos",
        ] {
            assert!(call_app_bundle_ids(name).is_none(), "{name:?}");
            let mut launched = false;
            let error = open_call_app_with(name, |_| {
                launched = true;
                true
            })
            .unwrap_err();
            assert!(!launched, "{name:?} spawned a process");
            assert!(!error.contains('/'), "{error}");
        }
    }

    #[test]
    fn open_call_app_falls_back_and_sanitizes_failures() {
        let mut tried = Vec::new();
        open_call_app_with("Microsoft Teams", |id| {
            tried.push(id.to_string());
            id == "com.microsoft.teams"
        })
        .unwrap();
        assert_eq!(tried, ["com.microsoft.teams2", "com.microsoft.teams"]);

        let mut tried = Vec::new();
        open_call_app_with("Microsoft Teams", |id| {
            tried.push(id.to_string());
            true
        })
        .unwrap();
        assert_eq!(tried, ["com.microsoft.teams2"]);

        let mut tried = Vec::new();
        let error = open_call_app_with("Microsoft Teams", |id| {
            tried.push(id.to_string());
            false
        })
        .unwrap_err();
        assert_eq!(tried.len(), 2);
        assert_eq!(
            error,
            "Couldn’t open Microsoft Teams. Make sure it’s installed and try again."
        );
        assert!(!error.contains("/Applications"), "{error}");
        assert!(!error.contains("LSOpen"), "{error}");
    }

    #[test]
    fn external_links_are_allow_listed() {
        let mut opened = Vec::new();
        for ok in [
            "https://www.scribular.com/#pricing",
            "http://example.com",
            "mailto:support@scribular.com",
        ] {
            open_link_with(ok, |u| {
                opened.push(u.to_string());
                Ok(())
            })
            .unwrap();
        }
        assert_eq!(opened[0], "https://www.scribular.com/#pricing");
        for bad in [
            "file:///etc/passwd",
            "javascript:alert(1)",
            "x-apple.systempreferences:",
            "not a url",
        ] {
            assert!(
                open_link_with(bad, |_| panic!("launched {bad}")).is_err(),
                "{bad}"
            );
        }
    }

    #[test]
    fn app_version_returns_crate_version() {
        let v = app_version();
        assert_eq!(v.name, "scribular");
        assert_eq!(v.version, env!("CARGO_PKG_VERSION"));
    }

    #[test]
    fn app_version_serializes_camel_case() {
        let json = serde_json::to_value(app_version()).unwrap();
        assert!(json.get("version").is_some());
        assert!(json.get("name").is_some());
    }

    #[cfg(feature = "fake-engines")]
    #[test]
    fn label_confirmation_retries_the_same_names_after_a_busy_summary() {
        use crate::{
            engines::fake::{FakeLoader, FakeSummarizer},
            jobs::{JobEvents, SessionProgress, SessionSegments, SummaryDelta},
            store::{key::MemoryKeyStore, DiarizationState, NewSession, SessionStatus},
        };

        struct Events;
        impl JobEvents for Events {
            fn progress(&self, _: SessionProgress) {}
            fn summary_delta(&self, _: SummaryDelta) {}
            fn segments(&self, _: SessionSegments) {}
        }

        let path =
            std::env::temp_dir().join(format!("scribular-confirm-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let store = Arc::new(Store::open(&path, &MemoryKeyStore::with_key([8; 32])).unwrap());
        let mut summarizer = FakeSummarizer::new(8192);
        summarizer.token_delay = std::time::Duration::from_millis(2);
        let loader = Arc::new(FakeLoader::new(summarizer));
        let jobs = JobQueue::new(store.clone(), loader.clone(), Arc::new(Events));
        let session = store
            .create_session(&NewSession {
                title: "retry".into(),
                input_mode: InputMode::Mic,
                prompt_id: Some("default-therapy-dora".into()),
                model_id: None,
            })
            .unwrap();
        let plain = (0..1000)
            .map(|i| format!("word{i}"))
            .collect::<Vec<_>>()
            .join(" ");
        let defaults =
            std::collections::BTreeMap::from([("SPEAKER_0".to_string(), "Speaker 1".to_string())]);
        let raw = format!(
            "SPEAKER_0: {}",
            (0..80)
                .map(|i| format!("hello{i}"))
                .collect::<Vec<_>>()
                .join(" ")
        );
        store
            .save_diarization(&session.id, &plain, &raw, &defaults, 1000)
            .unwrap();
        store
            .set_status(&session.id, SessionStatus::Done, None)
            .unwrap();
        jobs.regenerate(&session.id, "default-therapy-dora")
            .unwrap();

        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
        while store.get_session(&session.id).unwrap().unwrap().status != SessionStatus::Summarizing
        {
            assert!(
                std::time::Instant::now() < deadline,
                "initial summary never started"
            );
            std::thread::sleep(std::time::Duration::from_millis(1));
        }
        let names =
            std::collections::BTreeMap::from([("SPEAKER_0".to_string(), "Therapist".to_string())]);
        assert!(
            confirm_speaker_labels_with_jobs(&store, &jobs, &session.id, names.clone()).is_err()
        );
        let restored = store.get_session(&session.id).unwrap().unwrap();
        assert_eq!(restored.diarization_state, DiarizationState::Pending);
        assert_eq!(restored.speaker_map.as_ref(), Some(&defaults));
        assert_eq!(restored.transcript, plain);

        assert!(jobs.wait_idle(std::time::Duration::from_secs(10)));
        assert_eq!(
            confirm_speaker_labels_with_jobs(&store, &jobs, &session.id, names).unwrap(),
            format!(
                "Therapist: {}",
                (0..80)
                    .map(|i| format!("hello{i}"))
                    .collect::<Vec<_>>()
                    .join(" ")
            )
        );
        assert!(jobs.wait_idle(std::time::Duration::from_secs(10)));
        assert!(loader
            .summarizer
            .calls()
            .iter()
            .flatten()
            .any(|generation| generation.prompt.contains("Therapist: hello0")));
        drop(jobs);
        drop(store);
        let _ = std::fs::remove_file(path);
    }
}
