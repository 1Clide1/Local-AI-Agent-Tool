# Technical details

The [README](../README.md) explains what the app does and how to use it. This page is for people who want to know more.

[Speed and disk space](#speed-and-disk-space) · [Moving a model](#moving-a-model) · [Safety](#safety) · [Set up by hand](#set-up-by-hand) · [Development](#development)

## Speed and disk space

Measured with Qwen 4 on an RTX 3070 (8 GB), a Ryzen 5 3600 and 32 GB of DDR4 at 2667 MHz, next to an open Chrome, with 5 GB of RAM and a quarter
of the graphics card left free:

| Context size | Writes code | Writes text | Reads |
| --- | --- | --- | --- |
| 32K | 40 tokens per second | 33 to 38 | 1,230 per second |
| 64K | 36 | 30 | 860 |
| **112K (default)** | **32** | **25 to 27** | **650** |
| 128K | 32 | 23 to 26 | 470 |
| 192K | 27 | 19 to 21 | 480 |
| 256K | 22 | 14 to 18 | 480 |

Text is written more slowly than code, because its next words are harder to guess (see below). With 25 GB of free RAM before the start, 112K reaches
30 for text and 48 for code, and 34 and 56 with "Limit power usage" turned off. 112K is the default, because long coding sessions fit into it and larger sizes only get slower.

**What makes it fast**

- The most used parts of the model stay on the graphics card, the rest is in RAM, and the processor computes part of what is missing.
- **Graphics card, RAM and SSD share the work.** Before Qwen 4 starts, the app looks at how much RAM is free and takes the quickest way that leaves 5 GB
  to other programs. If other programs need more RAM later, it starts again between two answers with a smaller share, and keeps the open conversation:

  | Free RAM before the start | How the model is held | Writes |
  | --- | --- | --- |
  | 24.6 GB and more | all of it locked in RAM, the most used parts also on the graphics card | 30 to 49 tokens per second |
  | 22.2 to 24.6 GB, such as with Chrome open | 1 to 4 layers only on the graphics card, the rest locked in RAM | 25 to 48 with one layer there, 16 to 33 with four |
  | less | in the file cache of Windows, with the rest on the SSD | 9 to 27 |

  It counts 1 GB more than the model needs, because agents start programs of their own while they work. Once other programs have closed again, the model
  returns to the quicker way by itself. The 5 GB are a reserve that keeps the computer from running full. Weak computers keep 2 to 3 GB.
- A small helper inside Qwen 4 guesses the next 3 tokens and the model checks them together. The text is the same.
  Guessing only 1 made ordinary text 12% faster but code 19% slower, so it stays at 3.
- The conversation is saved when the model stops and restored when it starts, so it does not have to read everything again.
- Every chat starts with the same short instructions, which are processed once and reused.

**What saves space and memory**

- **Models are compressed (quantized).** Qwen 4 takes 32 GB instead of about 70 GB, with little loss in quality.
- **The model's memory of a chat is stored at half size** (8 instead of 16 bits).
- **Long chats are summarised**, long before the context is full. Long files and pages are read in parts.
- **An 11.5 GB table of Qwen 4 stays on the SSD** and is read only where needed.
- **Limits:** saved prompts use up to 2 GB per model, and the last open conversation up to 2 GB more. Deleted chats go for good after 48 hours, with their unsaved pictures and videos.
- **This repository is small.** Models, engines, chats and creations are in `.gitignore`, and its pictures are compressed.

**What low-spec mode changes**

It turns itself on below 12 GB of RAM without a graphics card of at least 4 GB. Settings can change that.

| What | Normally | Low-spec mode |
| --- | --- | --- |
| Models offered | The best that fit | About 2 billion parameters |
| Instructions and tools read at the first start | About 6,900 tokens | About 2,500 |
| Part of a web page read at once | 14,000 characters | 5,000 |
| Agents | 1 main agent with 2 or 3 sub-agents | 1 main agent |
| Background animations | Up to your monitor's rate | Half the pieces, at most 30 pictures per second, paused while the model works |

- **Seldom used tools share one entry,** `more_tools`. Permissions look at the tool behind it, so nothing gets around them. The two
  you use most get a place of their own, and keep it until another is used twice as often, because each change means reading all tools again.
- **Tools in few words.** The Agent SDK describes its tools at length for large models. On the way to the engine, the app replaces that with one or two
  sentences each, and leaves out notes about the computer that the instructions already cover.
- **Reading uses three quarters of the processor,** which is 17% faster than one thread per core. Writing gains nothing from more threads.
- **Small models get help:** a hint about the right tool, files without line numbers, and no second identical call.
- **Processed prompts take up to 256 MB of RAM** below 12 GB of RAM, instead of 1 GB.

Measured on 4 cores of a Ryzen 5 3600 with 7 GB of RAM reported to the app, without the graphics card. A real laptop may differ:

| Model | Reads | Writes | First start |
| --- | --- | --- | --- |
| Qwen3.5-4B | about 45 tokens per second | 8 | 59 seconds |
| Qwen3.5-2B | about 100 tokens per second | 21 | 48 seconds |
| Qwen3-1.7B | about 80 | not measured | 56 seconds |
| Ternary-Bonsai-2-2B | about 48 | 28 | 94 seconds |

The three small ones were measured when the instructions were almost twice as long, so they start sooner now. Later starts take a few seconds,
and the first word of a simple answer comes after about 2.

**How agents mode works**

- **Rounds:** the main agent works until it stops by itself. Without a report, the app reminds it of the goal and starts the next round. It pauses after
  three rounds without any action, three errors in a row, or the limit of rounds from Settings.
- **Proof:** the agent reports with the tool `report`. Then your check command runs, and the model compares the goal with a list of what really happened,
  in a conversation of its own.
- **Sub-agents** start with nothing but their task, so their long results do not fill the main agent's context. "research" has the web and no files, and
  "code" has files and commands and no web. They cannot start more sub-agents.
- **One model for all:** the graphics card holds one model, which writes for one agent at a time. Others use the time for commands and web pages. All agents
  have the same quality. Measured with Qwen 4 on an RTX 3070, all agents together:

  | Agents at once | Taking turns (used) | Engine writes for 2 at once | Engine writes for 3 at once |
  | --- | --- | --- | --- |
  | 1 | 41 tokens per second | 42 | 39 |
  | 2 | 42 | 37 | 36 |
  | 3 | 40 | 44 | 31 |
  | 4 | 39 | 43 | not measured |

  A smaller second model for the sub-agents would need graphics memory that Qwen 4 already uses.
- **Pictures and videos:** the chat model is saved and turned off, the other model works, and the chat model comes back. The agent waits meanwhile.
- **Undo points** are kept with git in `.harness/undo`, apart from any git project in the folder. Files that the project's `.gitignore` names, folders such as
  `node_modules`, and folders with more than 20,000 files or 1 GB are not kept.
- **Rules** are in `src/server/agents/policy.ts` and `src/server/agent/permissions.ts`. The ideas for rounds and a second look come from
  [Hermes Agent](https://github.com/NousResearch/hermes-agent) (MIT licence). No code was copied.

**How voice works**

- **Listening:** Whisper (small, English) on the processor. The browser learns how loud the room is and ends the recording after five quiet seconds.
- **Speaking:** Kitten TTS nano, 28 MB, about 3 times faster than real time on 2 threads of a Ryzen 5 3600. It takes about 250 MB of RAM and goes after five minutes
  without use. The answer is spoken sentence by sentence while the model still writes. Code, tables and links are left out.
- **SAM** runs in the browser and needs no model. Its package says that the licence of the original program from 1982 is unclear, so think about removing it
  before you share this app publicly.

**How the memory works**

Notes are in `.harness/memory/memory.json`. A new conversation starts with the notes that fit the first message, at most about 600 tokens, or 200 on weak computers. The
tool `remember` asks first if a website was read in the same answer, because a page could try to plant a note.

**How models are found**

Searches go to Hugging Face and are remembered for a day in `.harness/model-links.json`. Every link names one exact version of a file,
with its size and fingerprint. The app checks the link before a download and the fingerprint after it.

If your RAM is rated faster than it runs, turn on XMP or DOCP in the BIOS. Qwen 4 gets faster with it.

## Moving a model

![Moving a model to another drive in Settings](media/move.webp)

**Settings → Model list** moves models to another drive or deletes them. A move copies the files, compares the copy and only then
deletes the original.

## Safety

- Deleted chats stay in the recycle bin for 48 hours and can be restored. Hover over the bin to see how
  much space it takes, and right-click it to empty it. The model can search your other chats, including
  those in the recycle bin. Everything stays on this PC.
- Voice recordings are turned into text on this PC and deleted right after. The text goes in the message box, so you can
  check it before sending. Press Enter while recording to send it right away. The last 200 texts, without sound, are kept in `.harness/voice-log.json`.
- The app asks before every action: reading, searching, writing, running commands and using the web.
- "Ask again in 10 minutes" covers reading, the web, new files, edits and ordinary commands in every
  chat. Settings has a slider from 1 minute to 24 hours, or off to be asked for every action. Commands with a warning,
  replacing files, and files whose names suggest passwords or keys still ask.
- Creating and editing files outside the chosen folder has its own "Ask again in 10 minutes". Folders of the system and of
  programs, hidden settings files, network folders, links that lead elsewhere and the app's own files ask every time.
- While a question with a warning is open, no agent does anything, also no sub-agent, and there is no time limit. After a no, the same action is refused
  without asking again until you write something new.
- These critical actions always ask, and no setting can turn that off. Scripts are checked for code that deletes files
  before they run, but a script can hide what it does, so look at scripts you do not trust.
- Web access, file changes and commands can each be turned off in Settings or by telling the model. If you later ask for
  something that needs them, it asks whether to turn them back on.
- Deleting, replacing or moving files always asks, and commands known to do this show a warning. There is no "always allow" for these.
- Commands that could ruin the computer, such as formatting a drive or deleting Windows files, are refused.
  This works by recognising known commands, so still read a command before you allow it.
- The server only listens on this PC and rejects requests from websites.
- Web tools cannot reach your home network. Pages are only scraped if the site's `robots.txt` allows it.
- Web search asks DuckDuckGo, Wikipedia and Reddit (through DuckDuckGo) at the same time, and the model compares the results.
  Google, Bing and Yandex do not allow automated searches. The app asks once whether to show links to them instead.
- Picture search uses [Openverse](https://openverse.org), which lists openly licensed images.

## Set up by hand

Only needed if you want to build the engines yourself or place the files yourself.

### 1. Programs

| Program | Needed for | Where to get it |
| --- | --- | --- |
| CMake | building llama.cpp and Whisper | https://cmake.org/download |
| Visual Studio Build Tools, with "Desktop development with C++" | building llama.cpp and Whisper | https://visualstudio.microsoft.com/downloads |
| NVIDIA CUDA Toolkit 13 | building llama.cpp for the graphics card | https://developer.nvidia.com/cuda-downloads |

### 2. Engines

| Engine | Needed for | Goes in | How |
| --- | --- | --- | --- |
| llama.cpp | chat | `vendor/llama.cpp` | build it, see below |
| stable-diffusion.cpp | pictures and video (optional) | `vendor/stable-diffusion.cpp/bin` | download, see below |
| FFmpeg | video (optional) | `vendor/ffmpeg/bin/ffmpeg.exe` | download, see below |
| whisper.cpp | voice input (optional) | `vendor/whisper.cpp` | build it, see below |

### 3. Models

| Model | Needed for | Size | Goes in |
| --- | --- | --- | --- |
| Qwen4-35B-A3B | chat | 32 GB | `models` |
| Z-Image Turbo | pictures (optional) | 8 GB | `models/media` |
| FastWan 2.2 | video without sound (optional) | 11 GB, plus 10 GB while you convert it | `models/media` |
| LTX-2.3 | video with sound (optional) | 24 GB | `models/media` |
| Whisper small | voice input (optional) | 0.2 GB | `models/whisper` |

Then run `npm install` and `npm start`. The app hides the features whose engine or model is missing.
**Settings → Model list** shows what it found.

### Details

**Qwen 4**: put both files from [Unsloth's page](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF) in `models/`.
Keep them on an SSD, because part of the model is read from disk as it runs.

- `Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf`
- `Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf`

**Other models (optional)**: any `.gguf` file in `models/` or in the Hugging Face cache shows up in the model list.
**Settings → Models folder → Open folder** opens it in File Explorer, so you can drop files in.
You can also ask the model to suggest one for coding or finance. It checks your graphics card, RAM and processor, lists
models that can use tools with an estimated speed, and downloads the one you pick. You can ask for a specific model too.
It gets `.gguf` files from Hugging Face, asks you first with the size,
and checks that the file arrived undamaged.
Smaller models that fit on the graphics card answer faster but are less capable.

**Pictures and video (optional)**: from the
[stable-diffusion.cpp releases](https://github.com/leejet/stable-diffusion.cpp/releases), unpack
`sd-master-…-bin-win-cuda12-x64.zip` and `cudart-sd-bin-win-cu12-x64.zip` into `vendor/stable-diffusion.cpp/bin`.
The app was tested with `master-1307-0a45f1e`.

For video, also get `ffmpeg-n8.1-latest-win64-lgpl-8.1.zip` from the
[FFmpeg builds](https://github.com/BtbN/FFmpeg-Builds/releases) and put its `bin/ffmpeg.exe` in `vendor/ffmpeg/bin`.

Put these files directly in `models/media`, without subfolders:

| For | File | From huggingface.co |
| --- | --- | --- |
| Pictures | `z-image-turbo-Q6_K.gguf` | unsloth/Z-Image-Turbo-GGUF |
| | `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` | unsloth/Qwen3-4B-Instruct-2507-GGUF |
| | `ae.safetensors` | Comfy-Org/z_image_turbo, in `split_files/vae` |
| Video without sound | `fastwan_ti2v_5b_q8_0.gguf` | made with the command below |
| | `umt5-xxl-encoder-Q5_K_M.gguf` | city96/umt5-xxl-encoder-gguf |
| | `wan2.2_vae.safetensors` | Comfy-Org/Wan_2.2_ComfyUI_Repackaged, in `split_files/vae` |
| Video with sound | `ltx-2.3-22b-distilled-1.1-Q4_K_S.gguf` | unsloth/LTX-2.3-GGUF, in `distilled-1.1` |
| | `ltx-2.3-22b-distilled_embeddings_connectors.safetensors` | the same page, in `text_encoders` |
| | `ltx-2.3-22b-distilled_video_vae.safetensors` | the same page, in `vae` |
| | `ltx-2.3-22b-distilled_audio_vae.safetensors` | the same page, in `vae` |
| | `gemma-3-12b-it-IQ4_XS.gguf` | unsloth/gemma-3-12b-it-GGUF |

FastWan has no ready-made small version. Download `transformer/diffusion_pytorch_model.safetensors` (10 GB) from
FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers to `models/media`, run this, and delete the download afterwards:

```
vendor/stable-diffusion.cpp/bin/sd-cli.exe -M convert --diffusion-model models/media/diffusion_pytorch_model.safetensors --type q8_0 -o models/media/fastwan_ti2v_5b_q8_0.gguf
```

LTX-2.3 is free for people and for companies under $10 million in yearly revenue. See its licence.

**llama.cpp**: needs a December 2026 or later version. The app was tested with commit `237d04487`.

```
git clone https://github.com/ggml-org/llama.cpp vendor/llama.cpp
cmake -S vendor/llama.cpp -B vendor/llama.cpp/build -DGGML_CUDA=ON
cmake --build vendor/llama.cpp/build --config Release --target llama-server
```

To use a build somewhere else, set `LLAMA_SERVER` in a `.env` file: copy `.env.example` to `.env` and change what you need.

**Voice input (optional)**: uses [Whisper](https://github.com/ggml-org/whisper.cpp) on the processor. The microphone button
appears once both parts are there. Save `ggml-small.en-q5_1.bin` (190 MB, English) from
[the whisper.cpp models page](https://huggingface.co/ggerganov/whisper.cpp) in `models/whisper/`, then build the program:

```
git clone --depth 1 https://github.com/ggml-org/whisper.cpp vendor/whisper.cpp
cmake -S vendor/whisper.cpp -B vendor/whisper.cpp/build -DBUILD_SHARED_LIBS=OFF -DWHISPER_BUILD_TESTS=OFF
cmake --build vendor/whisper.cpp/build --config Release --target whisper-cli
```

**Images (optional)**: download `mmproj-F16.gguf` (0.9 GB) from the same Unsloth page next to the model.
If `models/` holds several models, give each its own subfolder, because this file only fits one model. Without it, the app accepts text, code, PDF and Word files only.

### HTTPS (optional)

The app only listens on this PC, so it runs on plain HTTP, which browsers accept without a warning. To use HTTPS, run this
once, answer Yes to the Windows question, then restart the app and the browser:

```
npm run trust
```

This makes a certificate and trusts it for your Windows account. The key that signed it is thrown away, so it cannot be used
to fake other websites. `npm run untrust` goes back to HTTP.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Run with server auto-restart |
| `npm run check` | Type check, lint and test |
| `npm run lint:fix` | Fix lint problems |

### Versions

The version is in `package.json`, and Settings shows it. Every version has a tag, such as `v1.0.0`, and a part in [CHANGELOG.md](../CHANGELOG.md).
`npm version minor --no-git-tag-version` sets the next one: `patch` for fixes, `minor` for new features, `major` for changes that
need action from the user.

### Folders

```
src/server/access    password, QR code and the link for the Wi-Fi
src/server/agents    agents mode: rounds, team, browser, folders and undo
src/server/memory    notes that chats and agents share
src/server/notify    notifications
src/server/llama     starts and watches llama.cpp
src/server/agent     agent, tools and permission questions
src/server/speech    voice input
src/server/media     pictures and videos
src/server/hub       model search, downloads and skills from GitHub
src/server/setup     first setup: what this computer can run, and the downloads
src/server/routes    the web server's addresses for models, skills, the window and the recycle bin
src/server/web       search, page fetching, crawling and downloads
src/server/library   saved pages and cache
src/server/chats     chat history and uploads
src/client           chat window
src/shared           types used by both
tests
```

## Why SQLite

The statistics and the analytics are in one SQLite file, `.harness/statistics.db`.

- **Nothing to install or to run.** Node.js brings SQLite along. PostgreSQL is a server of its own that needs a setup, a password, updates and RAM.
- **It fits the work.** One program on one computer writes a few numbers per answer. A whole report takes milliseconds.
- **Easy to keep.** A copy of the file is a backup.
- **When PostgreSQL would be better:** if several servers or many people wrote to the same database at once.
- **No GraphQL.** That is a way for pages to ask a server, not a part of a database. With one page and a few fixed questions it would only add code.
