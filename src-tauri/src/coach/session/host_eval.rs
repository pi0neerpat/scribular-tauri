//! Synchronous driver for synthetic sessions in the ignored host integration test.
use super::*;
use crate::{jobs::queue::ChatCache, llm::remote::RemoteSummarizer};

pub fn chain(
    model: &RemoteSummarizer,
    store: &Store,
    id: &str,
    requests: &[&str],
    accept_after_turn: Option<usize>,
    mut score: impl FnMut(usize, &str, Result<(bool, &str), &'static str>, u128, bool),
) {
    let mut cache = ChatCache::default();
    for (index, &request) in requests.iter().enumerate() {
        let session = store.get_session(id).unwrap().unwrap();
        let mut chat = SavedChat::for_send(
            SavedChat::load(store, id).unwrap(),
            "eval",
            crate::store::now_ms(),
        );
        let pending = chat
            .messages
            .iter()
            .filter_map(|m| m.proposal.as_ref())
            .find(|p| Some(&p.id) == chat.pending.as_ref() && p.base == session.summary)
            .map(|p| p.note.as_str());
        let draft = pending.unwrap_or(&session.summary);
        let start = std::time::Instant::now();
        let prompt = build_prompt(&session, id.into(), &chat, pending, request).unwrap();
        let result = prompt
            .run(model, &mut cache, &AtomicBool::new(false), &mut |_| {})
            .and_then(|raw| {
                finished_output(&raw, &session.summary, pending)
                    .map(|output| match output {
                        CoachOutput::Edit(note) => (true, note),
                        CoachOutput::Reply(reply) => (false, reply),
                    })
                    .map_err(|_| "The coach returned an invalid response.")
            });
        let accepted =
            accept_after_turn == Some(index + 1) && result.as_ref().is_ok_and(|(edit, _)| *edit);
        score(
            index,
            draft,
            result
                .as_ref()
                .map(|(edit, text)| (*edit, text.as_str()))
                .map_err(|e| *e),
            start.elapsed().as_millis(),
            accepted,
        );
        chat.append(SessionCoachMessage::person(request));
        chat.save(store, id).unwrap();
        match result {
            Ok((true, note)) => {
                let candidate_id = index.to_string();
                let message = chat.propose(&candidate_id, &session.summary, &note);
                chat.append(message);
                if index + 1 == requests.len() {
                    chat.keep();
                } else if accepted {
                    chat.accept(&candidate_id);
                    store
                        .accept_coach_candidate_with_chat(
                            id,
                            (
                                &session.summary,
                                session.prompt_id.as_deref(),
                                session.model_id.as_deref(),
                            ),
                            &note,
                            Some(&chat.encode().unwrap()),
                        )
                        .unwrap();
                    continue;
                }
            }
            Ok((false, text)) => chat.append(SessionCoachMessage::coach(text)),
            Err(text) => chat.append(SessionCoachMessage::coach(text)),
        }
        chat.save(store, id).unwrap();
    }
}
