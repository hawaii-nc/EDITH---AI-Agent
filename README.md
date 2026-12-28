# Edith

Edith is a personal AI assistant that runs on your own computer. She has a desktop window and a VS Code panel. She works with files, documents, code, the web, KiCad and FreeCAD, and she asks before she changes, moves, deletes or runs anything. ("Edit without asking" lifts this for changing files only.)

Her model runs in [Ollama](https://ollama.com) on this computer. Chats stay here. Web searches go to the internet, and so do questions sent to Gemini if someone adds their own Gemini key ("Faster web"). No key is in this repo.

## What you need

| | Needed | Notes |
|---|---|---|
| Windows | 64-bit Windows 10 (2004 or newer) or 11 | Her window, tools and installer are Windows-only |
| Memory | 32 GB of RAM, or a graphics card with about 28 GB | She takes about 24 GB. Only a 32 GB laptop without a graphics card was tested. Less RAM plus a big graphics card may work |
| Disk | 35 GB free | The model is a 25 GB download |
| Programs | [VS Code](https://code.visualstudio.com), Microsoft Edge, [Python 3](https://www.python.org), [Ollama 0.40.26](https://github.com/ollama/ollama/releases/tag/v0.40.26) | Other Ollama versions were not tested |

KiCad, FreeCAD and Chrome are optional.

## Set up

1. Get the repo. This needs [Git](https://git-scm.com/download/win) and, while the repo is private, a GitHub account that has access to it:

   ```powershell
   git clone https://github.com/hawaii-nc/EDITH---AI-Agent.git
   ```

2. In that folder, check the computer. This changes nothing:

   ```powershell
   powershell -ExecutionPolicy Bypass -File setup.ps1 -CheckOnly
   ```

3. Install anything it says is missing, then set her up. It asks before the download and before installing:

   ```powershell
   powershell -ExecutionPolicy Bypass -File setup.ps1
   ```

4. Open **Edith** from the desktop icon, or press Ctrl+Alt+J. The first start takes a few minutes.

To update later: `git pull`, then run `edith-vscode\install.ps1` the same way.

For the optional Chrome button, open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick the folder `.edith\chrome` in your user folder.

## Off until someone turns them on

This computer may be shared, so two things start switched off. The boxes are at the bottom of her window:

- **Use my screen**: she sees open windows and uses the mouse and keyboard. She still asks before the first press in each app.
- **Use Discord**: she uses Discord as whoever is signed in there. The Discord app also needs "Use my screen". Discord does not allow software to run a normal account and can close accounts for it.

"Snap screen" always works, because you press it yourself.

**On a shared computer, give each person their own Windows account.** Everyone on the same account shares her chats, "About me", memory, both switches and any website sign-ins in her browser window. All of that is in the `.edith` folder in the user folder, not in this repo.

The switches are a fail-safe in her program, not a lock: anyone who uses the Windows account can tick them. While they are off she also refuses commands and scripts that contain the usual ways to move the mouse or post to Discord. A script could still hide one, so read what a command card shows before you allow it.

## The model

| | |
|---|---|
| Name | Qwen4-35B-A3B Cloudroom, 2-bit: an "uncensored" community version, Apache 2.0 |
| Source | `hf.co/davidondrej/Qwen4-35B-A3B-Cloudroom-GGUF:Qwen4-35B-A3B-Cloudroom-2bit.gguf` |
| Model file | 24,108,527,168 bytes, SHA-256 `449ec8a484c5573258aa71ec69fca20014fba5a476280ae67444d3ec4860f8db` |
| Vision file | `mmproj-BF16.gguf`, 902,822,144 bytes, SHA-256 `db3ccef727493272bd338ca87a3e186caaf5fe442118de1c561f7e07ac15a70e` |
| Hugging Face version | `ba448e06faf270681ed5a08e27c64b6c002b9543` |
| Ollama | 0.40.26, `OllamaSetup.exe`, SHA-256 `c9863bd8abebee1edc956b10513ee80e553e8a9e23c23b3b2ba342e9d4ffcd66` |

"Uncensored" means the model refuses less than usual ones. Keep that in mind when several people use her.

`model\Modelfile` holds her settings. `setup.ps1` compares the checksums with the ones above. To do it by hand:

```powershell
ollama create edith -f model\Modelfile
```

## Speed settings (optional)

All of these are off. They were measured on one laptop (Intel Core Ultra 7 165U, 32 GB, no graphics card) and may do nothing, or harm, elsewhere. `speed.ps1` shows and changes them. Try one at a time. Without a big graphics card, start with `-FastWake on`: on the laptop, each start and each new chat took about two minutes without it.

| Setting | What it does | On the laptop |
|---|---|---|
| `-Threads most` | Uses all processor threads but two | Reads about a third faster |
| `-FastWake on` | Keeps what she has read on disk, up to 3 GB | Wakes in seconds instead of about two minutes |
| `-Guessing on` | Guesses repeated text ahead | 12 to 15.5 words a second when changing a file (one run; about 20% faster in repeats), no clear change on new text |
| `-Engine new` | A faster math file for Ollama 0.40.26 | 8.8 to 10.2 words a second |

The faster engine only replaces `ggml-cpu-alderlake.dll`, which Ollama uses on some newer Intel processors. With a graphics card that holds the whole model it makes no difference. It is not in this repo. `engine\READ ME.md` says how it was made from llama.cpp and how to build it.

A lighter version of the model was also built and tested on the laptop: about 15% faster, with similar exam scores but slightly worse at C++. It is not installed there and not included here.

## What is where

| Folder | Content |
|---|---|
| `edith-vscode` | Her program: window, VS Code panel, tools, safety rules (`safety.js`, `control.js`), personality (`EDITH.md`), notes about sites and apps (`notes.js`), ready code (`parts`), Chrome button (`chrome`) and tests (`test`) |
| `model` | Modelfiles. Her window only uses `edith`; `edith-8k` and `edith-code` are extras for the terminal and other editors |
| `engine` | The optional faster engine: source changes, build and swap scripts |
| `exams` | Question sets to compare models. `rover-exam.py` is in `edith-vscode\test` |
| `jetson` | Optional: running her on an NVIDIA Jetson. See `jetson\README.md` |

The portraits and background are simple drawings made for this repo. The laptop uses other pictures, which were not ours to publish. To use your own, replace the `portrait*`, `live-*` and `background` files in `edith-vscode`, keep the names and sizes, and run `install.ps1` again.

`Documents\Edith Library`, her own reference notes, starts empty. She adds to it as she works.

## Tests

These need neither the model nor the mouse and use a throwaway folder. VS Code plays the part of Node:

```powershell
$env:ELECTRON_RUN_AS_NODE = '1'; & "$env:LOCALAPPDATA\Programs\Microsoft VS Code\Code.exe" edith-vscode\test\control-test.js | Out-Host; Remove-Item env:ELECTRON_RUN_AS_NODE
```

`general-test.js`, `chrome-test.js` and `cad-test.js` take the name of a part, listed in their first lines. `general-test.js screen` does use the mouse.

## Not tested

Nothing here has run on the new desktop. That includes `setup.ps1` with a real download, any computer other than the laptop, any graphics card, AMD or ARM processors, and Ollama versions other than 0.40.26.

## Take her off

Delete the two "Edith" shortcuts (desktop and Start menu), uninstall the "Edith" extension in VS Code, delete the `.edith` folder in your user folder (this deletes her chats and memory), and run `ollama rm edith`. If you used `speed.ps1`, turn those settings off first.
