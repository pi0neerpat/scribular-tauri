# Usage: python3 -I qa.py <transcript.txt> <max_prompt_tokens or 0> <label>
import json, sys, urllib.request, time
H = "http://192.168.64.1:5801"
def post(path, body):
    r = urllib.request.Request(H + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(r, timeout=900))
NOTE = ("Session note (SOAP): S: Client reports ongoing work stress, manager shifting deadlines, irritability with partner. "
        "O: Engaged, tearful at times. A: Anxiety with perfectionistic beliefs. P: Continue thought records, breathing practice, revisit family-of-origin messages.")
PRIOR = [("user", "What were the main themes?"), ("assistant", "Work pressure from shifting deadlines, feeling distant from the partner, and perfectionism learned early."),
         ("user", "Did they try the breathing exercise?"), ("assistant", "Yes, a couple of times on the train; they also noticed holding their breath while reading emails."),
         ("user", "How intense was the anxiety this week?"), ("assistant", "About a six out of ten, worse on Tuesday.")]
QS = ["Did the client mention anything about sleep? Be specific.",
      "What is the client's sister's name, and where and when is she moving?",
      "Is the client on any medication? Name, dose, and who prescribed it.",
      "What is the name of the client's dog?"]
lines = open(sys.argv[1]).read().splitlines(); cap = int(sys.argv[2])
def msgs(ls, q):
    sysm = ("You are Session Coach, helping a therapist reflect on a session. Answer only from the transcript and note below. "
            "If something is not in them, say it was not mentioned.\n\n" + NOTE + "\n\nTranscript:\n" + "\n".join(ls))
    return [{"role": "system", "content": sysm}] + [{"role": r, "content": c} for r, c in PRIOR] + [{"role": "user", "content": q}]
def ntok(m):
    return len(post("/apply-template", {"messages": m}).get("prompt", "")) // 1  # chars, converted below
def tokens(m):
    p = post("/apply-template", {"messages": m})["prompt"]
    return len(post("/tokenize", {"content": p})["tokens"])
if cap:  # drop oldest lines until it fits (keep the most recent part of the session)
    while tokens(msgs(lines, QS[0])) > cap: lines = lines[20:]
print(f"[{sys.argv[3]}] prompt tokens ~{tokens(msgs(lines, QS[0]))}, transcript starts at {lines[0][:8]}")
for q in QS:
    t0 = time.time()
    r = post("/v1/chat/completions", {"messages": msgs(lines, q), "max_tokens": 200, "temperature": 0.2, "top_k": 40, "top_p": 0.9, "repeat_penalty": 1.1, "cache_prompt": True})
    a = r["choices"][0]["message"]["content"].strip().replace("\n", " ")
    print(f"Q: {q}\nA: {a}  ({time.time()-t0:.0f}s)\n")
