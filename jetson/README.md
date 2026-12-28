# Edith on a Jetson (optional)

Scripts for one particular Jetson with 16 GB of memory (JetPack with CUDA 11.4), connected by USB. The new desktop does not need any of this. Edith's window does not talk to the Jetson yet; `laptop-and-jetson-plan.md` in the main folder is the plan for that.

Not included: the model files, the finished engine and the micro SD card's content.

| File | What it does |
|---|---|
| `../connect-jetson.ps1` | Makes an SSH key on this computer and sets up `ssh jetson` over USB |
| `split.js`, `cut.py`, `lighten.cpp` | Split the model in two files, or make parts of it smaller |
| `gpu-setup.sh`, `gpu-build.sh`, `patch-*.py`, `nvml.h`, `jetson-gpu-setup.ps1` | Prepare and build the engine for the graphics chip |
| `edith-gpu.sh`, `edith-start.sh` | Start her on the graphics chip, or on the regular processor |
| `makeroom.py`, `keepawake.py`, `warm.py` | Helpers of `edith-gpu.sh` |
| `ask.py`, `judge.cpp` | Ask one question, or compare versions |
| `jetson-full-power.ps1`, `full-power.sh`, `jetson-internet.ps1` | Full speed, and internet through this computer |

The start scripts need to know where the first model file is, for example on a micro SD card:

```bash
export EDITH_CARD=/media/you/card/edith-00001-of-00002.gguf
./edith-gpu.sh
```

These copies were changed for this repo (the path above used to be fixed) and have not been run on the Jetson since.
