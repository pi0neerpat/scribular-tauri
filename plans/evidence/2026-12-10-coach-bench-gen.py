# Synthetic therapy transcript. --coach spreads the source facts across the session.
import random, json, sys
random.seed(7)
T_OPEN = ["How has the week been since we last met?", "Can you say more about that?", "What did you notice in your body when that happened?",
 "That sounds really hard.", "What would you want to say to her if you could?", "How did you respond in the moment?",
 "Let's slow down there for a second.", "What thoughts came up right before that?", "On a scale of one to ten, how intense was it?",
 "What helped, even a little?", "I'm hearing a lot of pressure in how you describe work.", "Where do you think that expectation came from?",
 "How did the breathing exercise go this week?", "What would a good-enough version of that look like?", "Did anything surprise you?"]
C_BITS = ["work has been a lot, my manager keeps moving deadlines", "I tried the breathing thing a couple of times on the train",
 "I felt my chest get tight and I just wanted to leave the meeting", "my partner says I'm distant lately and I guess that's fair",
 "I keep replaying the conversation with my manager over and over", "I went for a walk on Saturday which helped a bit",
 "honestly I don't know, it's just this constant background hum of worry", "I snapped at my partner about the dishes and then felt awful",
 "I think I learned early that if I wasn't perfect people would be disappointed", "I cancelled plans with friends again",
 "the weekend was okay, quieter than usual", "I made a list like we talked about but then didn't look at it",
 "I noticed I was holding my breath while reading emails", "it's maybe a six, it was worse on Tuesday",
 "I want to be less reactive, that's the main thing", "my mom called and it was the usual criticism about my job",
 "I did get the report in on time which felt good", "I keep thinking everyone will figure out I'm not good at this"]
FILL = ["um", "you know", "I mean", "like", "so yeah", "I guess"]
def client_line():
    parts = random.sample(C_BITS, random.choice([1, 2, 2, 3]))
    s = (", " + random.choice(FILL) + ", ").join(parts)
    return s[0].upper() + s[1:] + "."
PLANTED = [
 ("Therapist", "Before we get into work stuff, how has sleep been?"),
 ("Client", "Not great. I keep waking up at 3am and then I just lie there until the alarm. It's been about three weeks now."),
 ("Therapist", "Three weeks of waking at 3am. Anything else changed around then?"),
 ("Client", "Well, my sister Dana told me she's moving to Lisbon in March, and I think that hit me harder than I let on."),
 ("Therapist", "Lisbon in March. That's a big change. Have you talked to your GP about the sleep?"),
 ("Client", "Yeah, Dr. Okafor started me on sertraline, 50 milligrams, two weeks ago. Too early to tell I think."),
 ("Therapist", "Okay. And you mentioned last time you were walking more?"),
 ("Client", "Yes, I walk our dog Pepper every morning before work, that's honestly the best part of my day."),
]
def transcript(minutes, start_planted_at=2.0):
    lines, t, planted = [], 0.0, False
    while t < minutes * 60:
        if not planted and t >= start_planted_at * 60:
            for spk, txt in PLANTED:
                lines.append(f"[{int(t//60):02d}:{int(t%60):02d}] {spk}: {txt}"); t += 12
            planted = True; continue
        lines.append(f"[{int(t//60):02d}:{int(t%60):02d}] Therapist: {random.choice(T_OPEN)}"); t += 5
        cl = client_line(); lines.append(f"[{int(t//60):02d}:{int(t%60):02d}] Client: {cl}"); t += len(cl.split()) / 2.4  # ~145 wpm
    return lines
if __name__ == "__main__":
    if "--coach" in sys.argv:
        middle = PLANTED[4:]
        del PLANTED[4:]
        lines = transcript(float(sys.argv[1]))
        for minute, turns in [(25, middle), (45, [
            ("Therapist", "What would you like to practice for homework before we meet again?"),
            ("Client", "I want to slow down and breathe on the train each day. When a deadline changes I'll write down what happened and how I responded."),
            ("Therapist", "Let's review your notes and check on sleep next time."),
            ("Client", "Yes. I'll keep walking Pepper in the morning too."),
        ])]:
            index = next(i for i, line in enumerate(lines) if line.startswith(f"[{minute}:"))
            for offset, (speaker, text) in enumerate(turns):
                lines[index + offset] = lines[index + offset][:8] + f"{speaker}: {text}"
    else:
        lines = transcript(float(sys.argv[1]))
    print("\n".join(lines))
