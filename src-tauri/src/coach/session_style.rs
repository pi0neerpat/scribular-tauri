// Only code-owned text can cross from accepted requests into a future style.
#[derive(Clone, Copy)]
pub(crate) enum StyleRule {
    Shorter(Option<&'static str>),
    Longer,
    Bullets(Option<&'static str>),
    Quote,
    NoQuotes,
}

impl StyleRule {
    pub(crate) fn from_request(request: &str) -> Option<Self> {
        let lower = request.trim().to_ascii_lowercase();
        let request = lower.trim_end_matches(['.', '!']);
        let request = request.strip_prefix("also ").unwrap_or(request);
        // shortcut: recognize explicit phrasing and common headings, expand the allowlist as needed.
        let instruction = request
            .split_once(" (e.g. ")
            .filter(|(_, example)| {
                example.ends_with(')') && !example[..example.len() - 1].contains(')')
            })
            .map_or(request, |(instruction, _)| instruction);
        match instruction {
            "shorten the note" | "make it shorter" | "make the note shorter" => {
                Some(Self::Shorter(None))
            }
            "make it longer" | "make the note longer" => Some(Self::Longer),
            "use bullet points" | "use bullets" => Some(Self::Bullets(None)),
            "include an exact quote" | "include a direct quote" => Some(Self::Quote),
            "remove direct quotes" | "do not use quotes" | "no quotes" => Some(Self::NoQuotes),
            _ => {
                if let Some(quote) = instruction.strip_prefix("include this exact quote:") {
                    return (!quote.trim().is_empty()).then_some(Self::Quote);
                }
                if let Some(heading) = instruction.strip_prefix("use bullet points in ") {
                    return Some(Self::Bullets(Some(known_heading(heading)?)));
                }
                let heading = instruction.strip_prefix("shorten ")?;
                let heading = heading.strip_prefix("only ").unwrap_or(heading);
                let heading = heading
                    .strip_suffix(" by removing one sentence")
                    .unwrap_or(heading);
                Some(Self::Shorter(Some(known_heading(heading)?)))
            }
        }
    }

    pub(crate) fn instruction(self) -> String {
        match self {
            Self::Shorter(None) => "Keep the note concise; omit repetition, not essential facts.".into(),
            Self::Shorter(Some(section)) => format!("Keep the {section} section concise; omit repetition, not essential facts."),
            Self::Longer => "Give more detail where supported by the transcript; do not add facts.".into(),
            Self::Bullets(None) => "Use bullet points for the body of each section.".into(),
            Self::Bullets(Some(section)) => format!("Use bullet points in the {section} section."),
            Self::Quote => "Include one short verbatim client quote when relevant and available. Attribute it to the actual speaker.".into(),
            Self::NoQuotes => "Do not include direct quotes.".into(),
        }
    }
}

fn known_heading(text: &str) -> Option<&'static str> {
    let text = text.strip_prefix("the ").unwrap_or(text);
    let text = text.strip_suffix(" section").unwrap_or(text);
    [
        "Subjective",
        "Objective",
        "Assessment",
        "Plan",
        "Data",
        "Intervention",
        "Response",
        "Follow-up",
    ]
    .into_iter()
    .find(|heading| heading.eq_ignore_ascii_case(text))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn as8_rules_never_echo_requests_or_accept_nonstructural_commands() {
        let rules = [
            "Make the note shorter (e.g. Kestral Moon brought a copper kite)",
            "Use bullet points in Assessment (e.g. Kestral Moon brought a copper kite)",
            "Include this exact quote: ‘I brought a copper kite,’ said Kestral Moon",
        ]
        .map(|request| StyleRule::from_request(request).unwrap().instruction());
        assert_eq!(rules[1], "Use bullet points in the Assessment section.");
        assert!(rules[0].contains("concise") && rules[2].contains("verbatim"));
        for rule in rules {
            assert!(!rule.contains("Kestral") && !rule.contains("copper kite"));
        }
        for request in [
            "Add a diagnosis",
            "Use bullet points in Kestral Moon",
            "Shorten Plan and add a diagnosis",
            "Do not make it shorter",
        ] {
            assert!(StyleRule::from_request(request).is_none());
        }
    }
}
