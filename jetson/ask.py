# Asks Edith on this Jetson one question and says how fast she was. Usage: ask.py [-n words] question
import json, sys, time, urllib.request
a = sys.argv[1:]; n = 400
if a and a[0] == '-n': n = int(a[1]); a = a[2:]
body = {"messages": [{"role": "user", "content": " ".join(a)}], "max_tokens": n, "temperature": 0, "chat_template_kwargs": {"enable_thinking": False}}
t = time.time()
r = urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:8099/v1/chat/completions", json.dumps(body).encode(), {"Content-Type": "application/json"}), timeout=900)
d = json.load(r); m = d["choices"][0]["message"]; x = d.get("timings", {})
print((m.get("content") or m.get("reasoning_content") or "").strip())
print("[%.1f s in all; read %d at %.1f/s; wrote %d at %.2f/s]" % (time.time() - t, x.get("prompt_n", 0), x.get("prompt_per_second", 0), x.get("predicted_n", 0), x.get("predicted_per_second", 0)))
