use rusqlite::{params, Transaction};

use super::{settings, Result, Store};

const SAMPLE_TRANSCRIPT: &str = "Therapist: How have things been since our last session? Client: It's been pretty stressful actually. I've been working a lot of overtime and I feel like I can't keep up. Therapist: That sounds really challenging. Can you tell me more about what's been happening? Client: Well, my boss keeps giving me more projects and I don't know how to say no. I'm worried about my job if I push back. Therapist: I understand that concern. Let's talk about some ways you might approach this conversation...";
const LEGACY_SUMMARY: &str = "Client discussed ongoing challenges with work-life balance and expressed feeling overwhelmed by recent deadlines. Explored coping strategies including time management techniques and boundary setting. Client identified a need to communicate more effectively with their supervisor about workload capacity. Client set the goal to implement a daily planning routine and schedule a conversation with their supervisor within the next week.";
const SAMPLE_SUMMARY: &str = concat!(
    "Data:\nClient reported working overtime and feeling unable to keep up.\n\n",
    "Assessment:\nClient described difficulty saying no to new projects. ",
    "Client worried about their job if they pushed back.\n\n",
    "Plan:\nDiscuss ways to raise workload concerns with the supervisor. ",
    "Explore ways to set boundaries around new projects."
);
const SAMPLE_DURATION_MS: u32 = 1_245_000;
const DAY_MS: i64 = 86_400_000;

pub(super) fn refresh_legacy_sample(tx: &Transaction<'_>) -> Result<()> {
    tx.execute(
        "UPDATE sessions SET summary = ?1
         WHERE is_sample = 1 AND title = 'Sample session' AND input_mode = 'mic' AND status = 'done'
           AND transcript = ?2 AND summary = ?3 AND duration_ms = ?4
           AND prompt_id IS NULL AND model_id IS NULL AND copied_at IS NULL
           AND previous_summary IS NULL AND redo_summary IS NULL
           AND NOT EXISTS (SELECT 1 FROM summary_queue WHERE session_id = sessions.id)",
        params![
            SAMPLE_SUMMARY,
            SAMPLE_TRANSCRIPT,
            LEGACY_SUMMARY,
            SAMPLE_DURATION_MS
        ],
    )?;
    Ok(())
}

fn insert_sample(tx: &Transaction<'_>) -> Result<String> {
    let id = tx.query_row(
        "INSERT INTO sessions (id, title, created_at, input_mode, status, transcript, summary, duration_ms, is_sample)
         VALUES (lower(hex(randomblob(16))), 'Sample session', ?1, 'mic', 'done', ?2, ?3, ?4, 1)
         RETURNING id",
        params![super::now_ms() - DAY_MS, SAMPLE_TRANSCRIPT, SAMPLE_SUMMARY, SAMPLE_DURATION_MS],
        |r| r.get(0),
    )?;
    Ok(id)
}

impl Store {
    /// Seeds the single example session once, after the encrypted store opens.
    pub fn seed_samples_if_needed(&self) -> Result<()> {
        self.with(|c| {
            let tx = c.transaction()?;
            if settings::select(&tx, settings::SAMPLES_SEEDED)?.as_deref() == Some("1") {
                return Ok(());
            }
            let exists: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM sessions WHERE is_sample = 1)",
                [],
                |r| r.get(0),
            )?;
            if !exists {
                insert_sample(&tx)?;
            }
            settings::insert(&tx, settings::SAMPLES_SEEDED, "1")?;
            tx.commit()?;
            Ok(())
        })
    }

    /// Replaces all example rows and returns the new sample id.
    pub fn restore_samples(&self) -> Result<String> {
        self.with(|c| {
            let tx = c.transaction()?;
            tx.execute("DELETE FROM sessions WHERE is_sample = 1", [])?;
            let id = insert_sample(&tx)?;
            tx.commit()?;
            Ok(id)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::super::{migrations, Store};
    use super::super::{InputMode, SessionStatus};
    use super::{LEGACY_SUMMARY, SAMPLE_DURATION_MS, SAMPLE_SUMMARY};
    use rusqlite::{params, Connection};
    use std::sync::Mutex;

    fn store() -> Store {
        let mut conn = Connection::open_in_memory().unwrap();
        migrations::migrate(&mut conn).unwrap();
        Store {
            conn: Mutex::new(conn),
        }
    }

    #[test]
    fn seeds_once_and_records_the_seed_flag() {
        let store = store();
        store.seed_samples_if_needed().unwrap();
        let first = store.list_sessions().unwrap();
        assert_eq!(first.len(), 1);
        assert!(first[0].is_sample);
        assert_eq!(first[0].status, super::super::SessionStatus::Done);
        assert_eq!(
            store.get_setting("samples_seeded").unwrap().as_deref(),
            Some("1")
        );

        store.seed_samples_if_needed().unwrap();
        assert_eq!(store.list_sessions().unwrap().len(), 1);
    }

    #[test]
    fn deleting_a_seeded_sample_does_not_reseed_it() {
        let store = store();
        store.seed_samples_if_needed().unwrap();
        let sample = store.list_sessions().unwrap().remove(0);
        store.delete_session(&sample.id).unwrap();
        upgrade_from_v9(&store);
        store.seed_samples_if_needed().unwrap();
        assert!(store.list_sessions().unwrap().is_empty());
    }

    #[test]
    fn deleting_the_note_or_session_removes_its_saved_coach_chat() {
        let store = store();
        let id = store.restore_samples().unwrap();
        store.save_coach_chat(&id, Some("local chat")).unwrap();
        assert_eq!(
            store.coach_chat(&id).unwrap().as_deref(),
            Some("local chat")
        );
        store
            .update_session(
                &id,
                &super::super::SessionPatch {
                    title: None,
                    transcript: None,
                    summary: Some(" \n\t".into()),
                },
            )
            .unwrap();
        assert!(store.coach_chat(&id).unwrap().is_none());

        let id = store.restore_samples().unwrap();
        store.save_coach_chat(&id, Some("another local chat")).unwrap();
        assert!(store.delete_session(&id).unwrap());
        assert!(store.coach_chat(&id).unwrap().is_none());
        assert!(store.save_coach_chat(&id, Some("late reply")).is_err());
    }

    fn upgrade_from_v9(store: &Store) {
        let mut conn = store.conn.lock().unwrap();
        conn.execute_batch("ALTER TABLE sessions DROP COLUMN coach_chat")
            .unwrap();
        conn.pragma_update(None, "user_version", 9).unwrap();
        migrations::migrate(&mut conn).unwrap();
    }

    #[test]
    fn upgrade_only_refreshes_the_untouched_legacy_sample() {
        for (edit, expected) in [
            ("", SAMPLE_SUMMARY),
            ("UPDATE sessions SET summary = 'Edited note'", "Edited note"),
            (
                "UPDATE sessions SET title = 'Renamed sample'",
                LEGACY_SUMMARY,
            ),
            (
                "UPDATE sessions SET previous_summary = 'Undo note'",
                LEGACY_SUMMARY,
            ),
            (
                "UPDATE sessions SET redo_summary = 'Redo note'",
                LEGACY_SUMMARY,
            ),
            ("UPDATE sessions SET copied_at = 123", LEGACY_SUMMARY),
            ("UPDATE sessions SET is_sample = 0", LEGACY_SUMMARY),
        ] {
            let store = store();
            store.seed_samples_if_needed().unwrap();
            let sample = store.list_sessions().unwrap().remove(0);
            {
                let conn = store.conn.lock().unwrap();
                conn.execute("UPDATE sessions SET summary = ?1", params![LEGACY_SUMMARY])
                    .unwrap();
                conn.execute_batch(edit).unwrap();
            }
            upgrade_from_v9(&store);
            store.seed_samples_if_needed().unwrap();
            assert_eq!(store.list_sessions().unwrap().len(), 1);
            let upgraded = store.get_session(&sample.id).unwrap().unwrap();
            assert_eq!(upgraded.summary, expected, "{edit}");
            assert_eq!(upgraded.created_at, sample.created_at);
        }
    }

    #[test]
    fn restore_replaces_the_sample_and_stays_idempotent() {
        let store = store();
        let first = store.restore_samples().unwrap();
        let second = store.restore_samples().unwrap();
        let samples: Vec<_> = store
            .list_sessions()
            .unwrap()
            .into_iter()
            .filter(|s| s.is_sample)
            .collect();
        assert_ne!(first, second);
        assert_eq!(samples.len(), 1);
        assert_eq!(samples[0].id, second);
    }

    #[test]
    fn sample_content_and_defaults_are_not_treated_as_real_session_data() {
        let store = store();
        store.seed_samples_if_needed().unwrap();
        let row = store.list_sessions().unwrap().remove(0);
        let session = store.get_session(&row.id).unwrap().unwrap();
        assert_eq!(session.title, "Sample session");
        assert_eq!(session.input_mode, InputMode::Mic);
        assert_eq!(session.status, SessionStatus::Done);
        assert_eq!(session.duration_ms, Some(SAMPLE_DURATION_MS));
        assert!(session.transcript.starts_with("Therapist:"));
        assert!(!session.transcript.contains("[EXAMPLE]"));
        assert!(session.summary.starts_with("Data:\n"));
        assert!(session.summary.contains("\n\nAssessment:\n"));
        assert!(session.summary.contains("\n\nPlan:\n"));
        assert!(session.is_sample);
        assert!(!session.has_audio);
    }
}
