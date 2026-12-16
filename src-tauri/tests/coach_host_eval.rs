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
    for &(chain, requests) in CHAINS {
        let id = store.restore_samples().unwrap();
        if chain != "D" {
            store.save_transcript(&id, &transcript, 3_000_000).unwrap();
            store.set_summary(&id, NOTE, &Default::default()).unwrap();
        }
        host_eval::chain(&model, &store, &id, requests, |i, before, result, ms| {
            let turn = (chain, i + 1);
            let expect = if matches!(turn, ("B", 1 | 7) | ("D", 3 | 5)) {
                "REPLY"
            } else {
                "EDIT"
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
            let good = mode == expect
                && !t.contains("i couldn't")
                && !t.contains("try again")
                && !t.contains("leave the note as it is")
                && match turn {
                    ("A", 1 | 2) | ("C" | "D", 1) => new < old,
                    ("A", 3) => bullets >= 2,
                    ("A", 7) => bullets == 3,
                    ("A", 5) => !t.contains("client") && t.contains("patient"),
                    ("A", 8) => new > old,
                    ("B", 1 | 2) => {
                        (t.contains("3am")
                            || t.contains("3 am")
                            || t.contains("3 a.m.")
                            || t.contains("3:00"))
                            && (t.contains("three weeks") || t.contains("3 weeks"))
                    }
                    ("B", 3) => t.contains("homework"),
                    ("B", 4) => t.contains('"'),
                    ("B", 5) => {
                        t.contains("plan")
                            && t.contains("homework")
                            && !t.lines().any(|line| line.trim().starts_with("assessment:"))
                    }
                    ("B", 6) => before
                        .rsplit_once(". ")
                        .is_some_and(|(kept, _)| text == format!("{kept}.")),
                    ("B", 7 | 8) => t.contains("sertraline") && t.contains("50"),
                    ("C", 5) => t.contains("**") || t.contains("<b>"),
                    ("C", 6) => t.contains("1.") || t.contains("1)"),
                    ("C", 10) => !text.contains('\n'),
                    ("D", 3) => ["project", "boss", "overtime", "workload"]
                        .iter()
                        .any(|w| t.contains(w)),
                    ("D", 4) => t.contains(
                        "\"i've been working a lot of overtime and i feel like i can't keep up.\"",
                    ),
                    ("D", 5) => t.contains("not") || t.contains("n't") || t.contains("no "),
                    _ => true,
                };
            println!(
                "{chain}{} | {} | {expect}/{mode} | {ms} | {old}->{new} | {}\n{text}",
                i + 1,
                requests[i],
                if good { "PASS" } else { "FAIL" }
            );
            failures += usize::from(!good);
        });
    }
    drop(store);
    std::fs::remove_file(path).unwrap();
    assert_eq!(failures, 0);
}
