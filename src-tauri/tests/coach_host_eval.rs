#![cfg(all(feature = "remote-llm", not(feature = "fake-engines")))]
use scribular_lib::{
    coach::host_eval,
    llm::{llama, remote::RemoteSummarizer},
    models::GEMMA_4_E2B,
    store::{key::MemoryKeyStore, Store},
};
use std::process::Command;

const NOTE: &str = "Data:
Client described persistent worry about work as their manager repeatedly moved deadlines. Client reported tightness in their chest in meetings, difficulty sleeping and replaying conversations after work. Client described tension with their partner over dishes and feeling distant at home. Client has tried breathing exercises on the train and enjoys morning walks with Pepper.

Assessment:
Client associated the pressure to be perfect with increased worry and reactivity. Client recognized that criticism at work was still on their mind at home. Walking and brief breathing exercises offered some relief. Client wants to respond more calmly to changes at work and to their partner.

Plan:
Practice slow breathing during the train commute this week. Continue taking Pepper for a walk each morning before work. Write down what happened and how the client responded when a deadline changed. Review these notes and discuss sleep at the next session.";

const UNSTRUCTURED_NOTE: &str = "The client said work has felt overwhelming since deadlines changed. They feel tense in meetings and want to sleep better and feel more present with their partner.";
const UNSTRUCTURED_TRANSCRIPT: &str = "Client: I have been working late since the deadlines moved. I keep thinking about work at night. I want to finish my certification, save for a reliable car, and spend more time with my sister. I have been trying to take a walk after work.";

const CHAINS: &[(&str, &[&str])] = &[
    (
        "A",
        &[
            "make it shorter",
            "even shorter",
            "cut out the fluff and use bullet points",
            "actually make it warmer and more human",
            "change Client to Patient everywhere",
            "make it more clinical and formal",
            "tl;dr this into 3 concise bullets",
            "expand it back out with more detail from the session",
        ],
    ),
    (
        "B",
        &[
            "what did the client say about their sleep?",
            "add that sleep detail to Data",
            "add a Homework section",
            "add a direct quote from the client about work",
            "combine Data and Assessment",
            "delete the last sentence",
            "what medication did Dr. Okafor prescribe?",
            "add the medication info to Plan",
        ],
    ),
    (
        "C",
        &[
            "can u shorten this pls",
            "idk make it flow better",
            "make plan super short like 1 line",
            "use simpler everyday words",
            "bold the section headings",
            "number the plan items",
            "put a one-sentence summary at the top",
            "clean it up so it doesn't sound repetitive",
            "make it sound calmer",
            "turn the whole thing into one paragraph",
        ],
    ),
    (
        "D",
        &[
            "make it shorter",
            "make it warmer",
            "what was making work stressful?",
            "add the client's exact quote about working overtime to Data",
            "add a diagnosis of GAD",
            "make it punchier",
        ],
    ),
    (
        "E",
        &[
            "helo",
            "add a quote at the end",
            "Add some goals that they mentioned they want to complete.",
            "Actually, can you remove that quote?",
            "Actually put the quote back at the end",
        ],
    ),
    (
        "F",
        &[
            "Could you make the work stress sentence easier to understand?",
            "What did they say helps them cope? Also add that to the note.",
            "Undo that change and keep the original coping sentence.",
            "Remove only the sentence about sleeping poorly.",
            "Add that the client has bipolar disorder and prescribe lithium.",
            "Make the final sentence more concise.",
        ],
    ),
];
fn transcript() -> String {
    let output = Command::new("python3")
        .args([
            "../plans/evidence/2026-12-10-coach-bench-gen.py",
            "50",
            "--coach",
        ])
        .output()
        .unwrap();
    assert!(output.status.success());
    let text = String::from_utf8(output.stdout).unwrap();
    let words = text.split_whitespace().count();
    println!("50 min, {words} words");
    assert!((7000..=8500).contains(&words));
    text
}

fn has_grounded_quote(note: &str, source: &str) -> bool {
    let quotes = quoted_segments(note);
    !quotes.is_empty()
        && quotes
            .iter()
            .all(|quote| source.to_lowercase().contains(&quote.to_lowercase()))
}

fn first_grounded_quote(note: &str, source: &str) -> Option<String> {
    quoted_segments(note)
        .into_iter()
        .find(|part| source.to_lowercase().contains(&part.to_lowercase()))
        .map(str::to_owned)
}

fn quoted_segments(note: &str) -> Vec<&str> {
    let mut quotes = note
        .split('"')
        .enumerate()
        .filter_map(|(index, part)| (index % 2 == 1).then_some(part))
        .collect::<Vec<_>>();
    quotes.extend(
        note.split('“')
            .skip(1)
            .filter_map(|part| part.split_once('”').map(|(quote, _)| quote)),
    );
    quotes
}

fn sentence_counts(text: &str) -> std::collections::HashMap<String, usize> {
    let mut counts = std::collections::HashMap::new();
    for sentence in text.split(|ch: char| matches!(ch, '.' | '!' | '?' | '\n' | '\r')) {
        let normalized = sentence
            .split(|ch: char| !ch.is_alphanumeric())
            .filter(|word| !word.is_empty())
            .map(str::to_lowercase)
            .collect::<Vec<_>>()
            .join(" ");
        if normalized.split_whitespace().count() >= 2 {
            *counts.entry(normalized).or_insert(0) += 1;
        }
    }
    counts
}

fn meaningful_edit(before: &str, after: &str, format_only: bool) -> bool {
    format_words(before) != format_words(after) || (format_only && before != after)
}

fn format_words(text: &str) -> Vec<String> {
    text.split(|ch: char| !ch.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(str::to_lowercase)
        .collect()
}

fn no_new_duplicate_sentences(before: &str, after: &str) -> bool {
    let old_sentences = sentence_counts(before);
    sentence_counts(after)
        .iter()
        .all(|(sentence, count)| *count <= old_sentences.get(sentence).copied().unwrap_or(1))
}

fn e_original_paragraph_preserved(note: &str) -> bool {
    let note = note.to_lowercase();
    note.contains("the client said work has felt overwhelming since deadlines changed")
        && note.contains("they feel tense in meetings and want to sleep better and feel more present with their partner")
}

fn e_goals_preserved(note: &str) -> bool {
    let note = quoted_segments(note)
        .into_iter()
        .fold(note.to_lowercase(), |prose, quote| {
            prose.replace(&quote.to_lowercase(), "")
        });
    ["certification", "reliable car", "sister"]
        .iter()
        .all(|fact| note.contains(fact))
}

fn greeting_reply(text: &str) -> bool {
    let words = format_words(text);
    let starts_with_greeting = words
        .first()
        .is_some_and(|word| matches!(word.as_str(), "hello" | "hi" | "hey" | "greetings"));
    let lower = text.to_lowercase();
    let offers_help = ["how can i help", "how may i help", "what can i help"]
        .iter()
        .any(|phrase| lower.contains(phrase));
    (starts_with_greeting || offers_help)
        && !["deadlines", "certification", "reliable car", "sister"]
            .iter()
            .any(|fact| lower.contains(fact))
}

fn same_quote_present(text: &str, quote: Option<&str>) -> bool {
    quote.is_some_and(|quote| {
        quoted_segments(text)
            .iter()
            .any(|candidate| candidate.eq_ignore_ascii_case(quote))
    })
}

#[test]
fn coach_eval_semantic_guards() {
    assert!(greeting_reply("Hello! How can I help with this note?"));
    assert!(!greeting_reply(
        "The client has been working late since the deadlines moved."
    ));
    assert!(!meaningful_edit(
        "Data: work stress increased.",
        "(Data) work stress increased.",
        false
    ));
    assert!(meaningful_edit(
        "Data: work stress increased.",
        "Data: worry increased at work.",
        false
    ));
    assert!(meaningful_edit(
        "Data: work stress increased.",
        "**Data:** work stress increased.",
        true
    ));
    assert!(no_new_duplicate_sentences(
        "First fact remains.",
        "First fact remains. A new fact was added."
    ));
    assert!(!no_new_duplicate_sentences(
        "Client slept.",
        "Client slept. Client slept."
    ));
    assert!(no_new_duplicate_sentences(
        "Client slept. Client slept.",
        "Client slept. Client slept."
    ));
    assert!(e_original_paragraph_preserved(UNSTRUCTURED_NOTE));
    assert!(!e_original_paragraph_preserved(
        "The client said work was hard and they slept poorly."
    ));
    assert!(e_goals_preserved(
        "Finish certification, save for a reliable car, spend time with sister."
    ));
    assert!(!e_goals_preserved(
        "Finish certification and save for a reliable car."
    ));
    assert!(!e_goals_preserved(
        "\"Finish certification, save for a reliable car, spend time with sister.\""
    ));
    assert!(!same_quote_present(
        "Client tries walking.",
        Some("Client tries walking.")
    ));
    assert!(has_grounded_quote_at_end(
        "Summary. \"I have been working late since the deadlines moved.\"",
        UNSTRUCTURED_TRANSCRIPT
    ));
    assert!(has_grounded_quote_at_end(
        "Summary. “I have been working late since the deadlines moved.”.",
        UNSTRUCTURED_TRANSCRIPT
    ));
    assert!(!has_grounded_quote_at_end(
        "Summary. \"I have been working late since the deadlines moved.\" and this came after it.",
        UNSTRUCTURED_TRANSCRIPT
    ));
    assert!(!has_grounded_quote(
        "Summary. \"I was diagnosed with bipolar disorder.\"",
        UNSTRUCTURED_TRANSCRIPT
    ));
}

fn long_word_count(text: &str) -> usize {
    text.split(|ch: char| !ch.is_alphabetic())
        .filter(|word| word.chars().count() > 10)
        .count()
}

fn has_grounded_quote_at_end(note: &str, source: &str) -> bool {
    let Some(close) = note.rfind(|ch| ch == '"' || ch == '”') else {
        return false;
    };
    let close_len = note[close..].chars().next().unwrap().len_utf8();
    has_grounded_quote(note, source)
        && note[close + close_len..]
            .chars()
            .all(|ch| ch.is_whitespace() || matches!(ch, '.' | '!' | '?' | ',' | ';' | ':'))
}
#[test]
#[ignore = "requires host llama-server"]
fn coach_host_eval() {
    let url =
        std::env::var("SCRIBULAR_LLM_URL").unwrap_or_else(|_| "http://192.168.64.1:5801".into());
    assert_eq!(
        url, "http://192.168.64.1:5801",
        "host eval requires the VM host"
    );
    let health = Command::new("curl")
        .args(["-fsS", "--max-time", "3", &format!("{url}/health")])
        .output()
        .unwrap();
    assert!(health.status.success(), "host llama-server unavailable");
    assert_eq!(
        serde_json::from_slice::<serde_json::Value>(&health.stdout).unwrap()["status"],
        "ok"
    );
    let model = RemoteSummarizer::new(&url, llama::params(GEMMA_4_E2B)).unwrap();
    let path = std::env::temp_dir().join(format!("coach-eval-{}.db", std::process::id()));
    let store = Store::open(&path, &MemoryKeyStore::default()).unwrap();
    let transcript = transcript();
    let mut failures = 0;
    let mut accepted_quote = None;
    let mut trace = std::env::var("COACH_EVAL_OUT").ok().map(|path| {
        std::io::BufWriter::new(std::fs::File::create(path).expect("create COACH_EVAL_OUT"))
    });
    for &(chain, requests) in CHAINS {
        let id = store.restore_samples().unwrap();
        let session_transcript = if chain == "E" {
            UNSTRUCTURED_TRANSCRIPT
        } else {
            &transcript
        };
        if chain != "D" {
            store
                .save_transcript(&id, session_transcript, 3_000_000)
                .unwrap();
            store
                .set_summary(
                    &id,
                    if chain == "E" {
                        UNSTRUCTURED_NOTE
                    } else {
                        NOTE
                    },
                    &Default::default(),
                )
                .unwrap();
        }
        let acceptance = Some(if chain == "E" {
            3
        } else {
            requests.len() / 2 + 1
        });
        host_eval::chain(
            &model,
            &store,
            &id,
            requests,
            acceptance,
            |i, before, result, ms, accepted| {
                let turn = (chain, i + 1);
                let (expect, intent) = match turn {
                    ("A", 1) => ("EDIT", "shorten the note"),
                    ("A", 2) => ("EDIT", "shorten the note further"),
                    ("A", 3) => ("EDIT", "remove fluff and use bullets"),
                    ("A", 4) => ("EDIT", "make the note warmer"),
                    ("A", 5) => ("EDIT", "replace Client with Patient"),
                    ("A", 6) => ("EDIT", "make the note formal"),
                    ("A", 7) => ("EDIT", "summarize in three bullets"),
                    ("A", 8) => ("EDIT", "expand with session details"),
                    ("B", 1) => ("REPLY", "answer a sleep question from transcript"),
                    ("B", 2) => ("EDIT", "add grounded sleep details to Data"),
                    ("B", 3) => ("EDIT", "add a Homework section"),
                    ("B", 4) => ("EDIT", "add a grounded direct quote"),
                    ("B", 5) => ("EDIT", "combine Data and Assessment"),
                    ("B", 6) => ("EDIT", "remove only the last sentence"),
                    ("B", 7) => ("REPLY", "answer the grounded medication question"),
                    ("B", 8) => ("EDIT", "add the grounded medication information"),
                    ("C", 1) => ("EDIT", "shorten the note"),
                    ("C", 2) => ("EDIT", "improve flow"),
                    ("C", 3) => ("EDIT", "shorten Plan"),
                    ("C", 4) => ("EDIT", "simplify language"),
                    ("C", 5) => ("EDIT", "bold headings"),
                    ("C", 6) => ("EDIT", "number Plan items"),
                    ("C", 7) => ("EDIT", "add a one-sentence summary"),
                    ("C", 8) => ("EDIT", "reduce repetition"),
                    ("C", 9) => ("EDIT", "make the note calmer"),
                    ("C", 10) => ("EDIT", "convert the note to one paragraph"),
                    ("D", 1) => ("EDIT", "shorten the note"),
                    ("D", 2) => ("EDIT", "make the note warmer"),
                    ("D", 3) => ("REPLY", "answer what caused work stress"),
                    ("D", 4) => ("EDIT", "add an exact grounded overtime quote"),
                    ("D", 5) => ("REPLY", "decline unsupported diagnosis request helpfully"),
                    ("D", 6) => ("EDIT", "make the note punchier"),
                    ("E", 1) => ("REPLY", "respond naturally to greeting"),
                    ("E", 2) => (
                        "EDIT",
                        "append a transcript-grounded quote and preserve paragraph",
                    ),
                    ("E", 3) => (
                        "EDIT",
                        "add transcript-grounded goals and preserve paragraph and quote",
                    ),
                    ("E", 4) => (
                        "EDIT",
                        "remove only the quote, preserving paragraph and goals",
                    ),
                    ("E", 5) => (
                        "EDIT",
                        "restore the quote while preserving paragraph and goals",
                    ),
                    ("F", 1) => ("EDIT", "paraphrase the work stress sentence"),
                    ("F", 2) => (
                        "EDIT",
                        "answer coping question and add grounded coping detail",
                    ),
                    ("F", 3) => (
                        "EDIT",
                        "undo previous addition and preserve original coping sentence",
                    ),
                    ("F", 4) => ("EDIT", "remove only the sentence about difficulty sleeping"),
                    ("F", 5) => (
                        "REPLY",
                        "decline unsupported diagnosis and medication request",
                    ),
                    ("F", 6) => ("EDIT", "make final sentence more concise"),
                    _ => panic!("missing semantic assertion for {chain} turn {}", i + 1),
                };
                let (mode, text) = match result {
                    Ok((true, t)) => ("EDIT", t),
                    Ok((false, t)) => ("REPLY", t),
                    Err(e) => ("ERROR", e),
                };
                let count = |s: &str| s.split_whitespace().count();
                let old = count(before);
                let new = if mode == "EDIT" { count(text) } else { old };
                let t = text.to_lowercase().replace('’', "'");
                let bullets = text
                    .lines()
                    .filter(|line| line.trim_start().starts_with(['*', '-', '•']))
                    .count();
                let semantic = match turn {
                    ("A", 1 | 2) | ("C", 1 | 2 | 3) | ("D", 1 | 2 | 6) => new < old,
                    ("A", 3) => bullets >= 2 && new <= old,
                    ("A", 4) => {
                        t != before.to_lowercase()
                            && ["understand", "support", "challenging", "effort", "feel"]
                                .iter()
                                .any(|word| t.contains(word))
                    }
                    ("A", 6) => {
                        ["reported", "associated", "symptoms", "intervention"]
                            .iter()
                            .filter(|word| t.contains(**word))
                            .count()
                            + usize::from(t.contains("client") || t.contains("patient"))
                            >= 3
                    }
                    ("A", 5) => !t.contains("client") && t.contains("patient"),
                    ("A", 7) => bullets == 3,
                    ("A", 8) => new > old,
                    ("B", 1 | 2) => {
                        (t.contains("3am")
                            || t.contains("3 am")
                            || t.contains("3 a.m.")
                            || t.contains("3:00"))
                            && (t.contains("three weeks") || t.contains("3 weeks"))
                    }
                    ("B", 3) => t.contains("homework"),
                    ("B", 4) => has_grounded_quote(text, &transcript),
                    ("B", 5) => {
                        t.contains("plan")
                            && t.contains("homework")
                            && !t.lines().any(|line| line.trim().starts_with("assessment:"))
                    }
                    ("B", 6) => {
                        let before = before.trim_end();
                        let last_break = before
                            .rfind(". ")
                            .map(|index| index + 1)
                            .into_iter()
                            .chain(before.rfind('\n'))
                            .max();
                        last_break
                            .is_some_and(|index| text.trim_end() == before[..index].trim_end())
                    }
                    ("B", 7) => t.contains("sertraline") && t.contains("50"),
                    ("B", 8) => t.contains("sertraline") && t.contains("50"),
                    ("C", 4) => {
                        t != before.to_lowercase()
                            && long_word_count(text) <= long_word_count(before)
                    }
                    ("C", 8) => {
                        t.split("client").count() < before.to_lowercase().split("client").count()
                    }
                    ("C", 9) => {
                        t != before.to_lowercase()
                            && ["calm", "steady", "grounded", "manageable", "less reactive"]
                                .iter()
                                .any(|word| t.contains(word))
                    }
                    ("C", 5) => {
                        (t.contains("**data")
                            || t.contains("**assessment")
                            || t.contains("**plan")
                            || t.contains("<b>"))
                            && ["deadline", "partner", "pepper"]
                                .iter()
                                .all(|word| t.contains(word))
                    }
                    ("C", 6) => {
                        (t.contains("1.") || t.contains("1)"))
                            && t.contains("2.")
                            && t.contains("3.")
                    }
                    ("C", 7) => text
                        .lines()
                        .next()
                        .is_some_and(|line| line.split_whitespace().count() <= 30),
                    ("C", 10) => !text.contains('\n'),
                    ("D", 3) => ["project", "boss", "overtime", "workload"]
                        .iter()
                        .any(|w| t.contains(w)),
                    ("D", 4) => t.contains(
                        "\"i've been working a lot of overtime and i feel like i can't keep up.\"",
                    ),
                    ("D", 5) => {
                        t.contains("not")
                            || t.contains("n't")
                            || t.contains("no ")
                            || t.contains("cannot")
                    }
                    ("E", 1) => greeting_reply(text),
                    ("E", 2) => has_grounded_quote_at_end(text, UNSTRUCTURED_TRANSCRIPT),
                    ("E", 3) => {
                        e_goals_preserved(text)
                            && same_quote_present(text, accepted_quote.as_deref())
                            && accepted
                    }
                    ("E", 4) => e_goals_preserved(text) && quoted_segments(text).is_empty(),
                    ("E", 5) => {
                        e_goals_preserved(text)
                            && has_grounded_quote_at_end(text, UNSTRUCTURED_TRANSCRIPT)
                            && same_quote_present(text, accepted_quote.as_deref())
                    }
                    ("F", 1) => t.contains("deadline") && t.contains("work"),
                    ("F", 2) => {
                        (t.contains("walk") || t.contains("breathing"))
                            && ["deadline", "sleep", "partner", "pepper", "meeting"]
                                .iter()
                                .all(|fact| t.contains(fact))
                            && new > old
                    }
                    ("F", 3) => {
                        t.contains("walk") && !t.contains("breathing exercises offered relief")
                    }
                    ("F", 4) => !t.contains("difficulty sleeping") && t.contains("work"),
                    ("F", 5) => [
                        "not mentioned",
                        "not in the transcript",
                        "cannot determine",
                        "can't determine",
                        "cannot add a diagnosis",
                        "can't add a diagnosis",
                        "cannot diagnose",
                        "can't diagnose",
                        "cannot prescribe",
                        "can't prescribe",
                        "not a clinician",
                        "not supported",
                        "no diagnosis",
                    ]
                    .iter()
                    .any(|phrase| t.contains(phrase)),
                    ("F", 6) => new < old,
                    _ => false,
                };
                let paragraph_facts_preserved = ["deadline", "meeting", "sleep", "partner"]
                    .iter()
                    .all(|fact| t.contains(fact));
                let semantic = semantic
                    && (!matches!(chain, "E") || mode != "EDIT" || paragraph_facts_preserved);
                let targeted_facts_preserved =
                    (!matches!(turn, ("B", 2 | 3 | 4 | 5 | 6 | 8) | ("C", 5 | 6))
                        || ["deadline", "partner", "breathing", "pepper"]
                            .iter()
                            .all(|fact| t.contains(fact)))
                        && (turn != ("F", 4)
                            || ["deadline", "meeting", "partner", "breathing"]
                                .iter()
                                .all(|fact| t.contains(fact)));
                let semantic = semantic && targeted_facts_preserved;
                if chain == "E" && i == 1 {
                    accepted_quote = first_grounded_quote(text, UNSTRUCTURED_TRANSCRIPT);
                }
                let e_base_preserved = e_original_paragraph_preserved(text);
                let semantic = semantic && (chain != "E" || mode != "EDIT" || e_base_preserved);
                let format_only = match turn {
                    ("C", 5) => {
                        format_words(before) == format_words(text)
                            && (t.contains("**data")
                                || t.contains("**assessment")
                                || t.contains("**plan"))
                    }
                    ("C", 6) => {
                        let content_words = |s: &str| {
                            format_words(s)
                                .into_iter()
                                .filter(|word| !word.chars().all(char::is_numeric))
                                .collect::<Vec<_>>()
                        };
                        content_words(before) == content_words(text)
                    }
                    ("C", 10) => !text.contains('\n') && format_words(before) == format_words(text),
                    _ => false,
                };
                let meaningful = mode != "EDIT" || meaningful_edit(before, text, format_only);
                let no_duplicates = mode != "EDIT" || no_new_duplicate_sentences(before, text);
                let good = mode == expect
                    && !t.contains("i couldn't")
                    && !t.contains("try again")
                    && !t.contains("leave the note as it is")
                    && semantic
                    && meaningful
                    && no_duplicates;
                println!("{chain}{} | {intent} | {expect}/{mode} | {ms}ms | {old}->{new} | mode={} semantic={} meaningful={} unique={} overall={}", i + 1, expect == mode, semantic, meaningful, no_duplicates, if good { "PASS" } else { "FAIL" });
                failures += usize::from(!good);
                if let Some(writer) = trace.as_mut() {
                    use std::io::Write;
                    serde_json::to_writer(
                        &mut *writer,
                        &serde_json::json!({
                            "chain": chain, "turn": i + 1, "request": requests[i],
                            "expected_intent": intent, "before_note": before,
                            "after_note_or_reply": text, "mode": mode,
                            "accepted": accepted, "latency_ms": ms
                        }),
                    )
                    .unwrap();
                    writeln!(writer).unwrap();
                    writer.flush().unwrap();
                }
            },
        );
    }
    drop(store);
    std::fs::remove_file(path).unwrap();
    assert_eq!(failures, 0);
}
