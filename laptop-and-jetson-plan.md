# Edith on the laptop and the Jetson together

Written 24 December 2026. "Measured" means I timed it on your machines. "Estimate" means I worked it out from those timings and it still has to be tested.

## What each machine is good at (measured)

| | Laptop | Jetson |
|---|---|---|
| Writes | 7.5–9 tokens/s | about 17.5 tokens/s |
| Reads | 30–40 tokens/s | about 75 tokens/s (one earlier test) |
| Memory | 32 GB, about 20 GB free | 16 GB, under 1 GB free with Edith running |
| Best at | files, apps, VS Code, browser, running tests | thinking |

The USB cable between them: about 1.3 ms for a trip there and back, 67 MB/s from the Jetson, 15 MB/s to it. That is plenty for text, but slow for sharing the work inside a single word.

## The ways to combine them

| Way | What it does | Speed against the laptop alone (estimate) |
|---|---|---|
| **1. The Jetson thinks, the laptop acts** | You use Edith on the laptop as now. The Jetson does the reading and writing; the laptop opens files, runs code and checks results | **about 2.4 times** on work like that in her logs |
| **2. Both think, on separate jobs** | On top of 1, the laptop's own Edith takes a second job, such as summing up a file or writing library notes | **up to about 3.4 times**, only when the jobs do not depend on each other |
| **3. A smarter Edith spread over both** | The bigger 4-bit version fits on neither machine as we run it, but could fit across both | about the laptop's speed now (9–12 tokens/s), with possibly better answers |
| **4. Half of the same Edith on each** | Every word passes through both machines | slower than the Jetson alone: about 11 instead of 17 tokens/s |
| **5. Both work on every layer at once** | They swap results at least 40 times per word | also about 11 tokens/s or less, because of the waiting |
| **6. The laptop guesses, the Jetson checks** | Moves the small helper to the laptop | perhaps 10–20% over the Jetson alone; a lot of work |

**Start with 1, then add 2. Try 3 only if you want better answers more than speed.**

## How I got the numbers

- **2.4 times:** her laptop logs hold 350,810 tokens read and 65,844 written, in 20,325 seconds. At the Jetson's speeds that is about 8,440 seconds. Many of those requests were my tests, so your own mix may differ.
- **3.4 times:** both machines' speeds added together, with the work shared out perfectly. Real work will get less.
- **Half and half:** 29 ms on the Jetson, 57 ms on the laptop and 1.3 ms on the cable make about 88 ms a word, against 58 ms on the Jetson alone.

## What other people found

- Splitting one model over two computers helps when it does not fit on one. In one set of tests, writing was slower split than on one computer: 5.9 instead of 11.1 tokens/s for a large model, and 52.7 instead of 91.8 for a small one. ([benchmarks](https://github.com/kjaiswal/llama-cpp-distributed-benchmarks))
- Someone ran a similar 35B model across two computers because it fit on neither. A cable instead of Wi-Fi took it from 28.3 to 39.4 tokens/s, so use the cable. ([write-up](https://balpars.com/posts/one-model-two-machines/))
- Reading on one computer and writing on the other gave 2.8 times the slower one's speed, because each was better at one part. Here the Jetson is better at both, so that trick does not help us. ([EXO](https://blog.exolabs.net/nvidia-dgx-spark/))
- Guessing on one device and checking on another gave 1.13 to 2.9 times, with far bigger computers doing the checking. ([PicoSpec](https://arxiv.org/html/2603.19133v2))
- The splitting feature in llama.cpp is described by its own makers as fragile and insecure, so it must never be open to a shared network. ([llama.cpp](https://github.com/ggml-org/llama.cpp/blob/master/tools/rpc/README.md))

## What has to be solved first

1. **Her working memory on the Jetson.** It holds 8,192 tokens there and 32,768 on the laptop. Her fixed instructions alone take about 5,000, so too little is left for real work. Doubling it needs roughly 250 MB more, which is tight. Things to try: store that memory in a smaller format, and shorten her instructions.
2. **The app has to talk to the Jetson.** It only knows the laptop's Ollama today.
3. **What happens when the cable comes out.** She should carry on with the laptop's own Edith and say so.
4. **Safety stays on the laptop.** Asking before deleting or running things, and undo, already live in the laptop app. The Jetson only sends text back. The connection goes through the locked SSH link, so nothing is open to the lab's network.

## Tomorrow, in order

1. Turn on the Jetson, plug in the USB cable and start Edith there (just under 3 minutes).
2. Test a bigger working memory on the Jetson and watch the free memory.
3. Connect the laptop app to the Jetson, with the switch back to the laptop when the cable is out.
4. Time the same five real tasks on the laptop alone and with both: fix a bug, read a long file, answer from the library, write new code, look something up.
5. If that works, let the laptop's Edith take second jobs, and time that too.
