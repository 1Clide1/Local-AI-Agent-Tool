# Local AI Agent

Chat, write code, search the web, and make pictures and videos with AI models that run on your own PC.
No account, no subscription, and nothing you type leaves your computer unless you allow a web search.

![The app starts, greets you and answers with a web search](docs/media/chat.gif)

- [What it can do](#what-it-can-do) · [What it cannot do](#what-it-cannot-do) · [Models](#models) · [How the features work](#how-the-features-work)
- [Speed and disk space](#speed-and-disk-space) · [Run it](#run-it) · [Set up on a new computer](#set-up-on-a-new-computer) · [Safety](#safety)

## What it can do

| | |
| --- | --- |
| **Write code** | Reads, searches, creates and edits files in a folder you choose, and runs commands to test its work |
| **Search the web** | Asks DuckDuckGo, Wikipedia and Reddit at once, compares the results and names its sources |
| **Save websites** | Keeps pages, pictures and videos on a drive you pick, and can search them later |
| **Make pictures** | 1024 × 1024, wide or tall, in about 15 seconds |
| **Make videos** | 3 to 5 seconds, with or without sound, in about 2 to 3 minutes |
| **Read your files** | Text, code, PDF and Word |
| **Listen** | Turns your voice into text on the PC. Press Enter while speaking to send it |
| **Remember** | Searches earlier chats, and summarises long ones so that they never hit a wall |
| **Learn skills** | Paste a GitHub link to add skills, and turn each one on or off |
| **Manage models** | Suggests models that fit your PC, downloads, switches and deletes them |

## What it cannot do

- **Everything at once.** An 8 GB graphics card holds one engine, so chat is off while it makes a picture or video. One click switches back.
- **Beat the big cloud models.** Qwen 4 is good at everyday coding, but it makes more mistakes on hard problems. Check important work.
- **Make long videos or music.** Videos end after 5 seconds, and there is no music model yet.
- **Search Google, Bing or Yandex.** They block programs. The app can show links that open the search in your browser.
- **Look at pictures you attach**, unless you add the vision file (see [setup](#set-up-on-a-new-computer)).
- **Open pages that need a login**, or sites whose `robots.txt` forbids it.
- **Run on every PC.** It is made for Windows with an NVIDIA card. Others are not tested.

## Models

| Model | Job | Runs on | Size | License |
| --- | --- | --- | --- | --- |
| [Qwen4-35B-A3B](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF) by Unsloth, UD-IQ4_XS | Chat, code, tools | llama.cpp | 32 GB | see its page |
| [Z-Image Turbo](https://huggingface.co/unsloth/Z-Image-Turbo-GGUF) by Unsloth, Q6_K | Pictures | stable-diffusion.cpp | 8 GB | see its page |
| [FastWan 2.2](https://huggingface.co/FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers), Q8 | Video without sound | stable-diffusion.cpp | 11 GB | see its page |
| [LTX-2.3](https://huggingface.co/unsloth/LTX-2.3-GGUF) by Unsloth, Q4_K_S | Video with sound | stable-diffusion.cpp | 24 GB | free below $10 million yearly revenue |
| [Whisper small](https://huggingface.co/ggerganov/whisper.cpp) | Voice to text | whisper.cpp, on the processor | 0.2 GB | see its page |

You can add any other `.gguf` chat model. Versions by Unsloth come first in suggestions.
The agent itself is the Claude Agent SDK, pointed at the model on your PC. It needs no Anthropic account or key.

## How the features work

### It asks before it acts

![The app asks before it searches the web](docs/media/permission.webp)

Reading, writing, commands and the web all ask first. One yes can cover the next 10 minutes, and Settings changes that from
"every time" to 24 hours. Deleting, overwriting and other risky actions always ask, and no setting turns that off.

### Search

![Search results from three search engines as cards](docs/media/search.webp)

Three search engines are asked at the same time, which takes about a second. Pages that several of them found are marked, the model
compares the results, and the pages show as cards in the chat.

### Pictures and video

![A picture is made in the chat](docs/media/picture.gif)

Ask for a picture or video in the chat, or use the buttons at the top. The app turns the chat model off, loads the right engine and
tells you when it is ready. For each video it asks whether you want sound. Everything shows in the chat first, and you decide
whether to save it. A right click offers Save and Download.

### Skills

![Skills in Settings](docs/media/skills.webp)

A skill is a written guide for one kind of work, such as finding bugs. In **Settings → Skills**, paste a GitHub link, look at what is
in it and add it. Only the skill folders are copied, never a repository's hooks or servers. The model sees the names of the skills
that are on, and asks you before it uses one.

### Context size

![The context slider explains speed and memory](docs/media/context.webp)

This is how much of a chat the model remembers word for word. A bigger size is slower, and the slider shows by how much. The default,
128K, is meant for long coding sessions. When a chat gets fuller than its limit, older messages are summarised. Your own latest
messages stay as you wrote them.

### An app of its own

![The start page while the app is off](docs/media/start.webp)

- **Install:** the first time you open it in Chrome or Edge, it offers to install itself. Browsers require that one click. It then has
  its own window and Start menu entry.
- **Save to desktop:** in Settings. The shortcut starts everything without a terminal and loads your last model.
- **Start the harness:** this button shows only while the app is off. It needs "Save to desktop" once.
- **Turn off:** in Settings. It frees the memory that the model uses.
- The welcome screen follows the time of day and holidays. Settings turns the holiday animations off.

## Speed and disk space

Measured with Qwen 4 on an RTX 3070 (8 GB), a Ryzen 5 3600 and 32 GB of DDR4 at 2667 MHz:

| Context size | Writes | Reads | Compared with the fastest |
| --- | --- | --- | --- |
| 32K | 56 tokens per second | 1,460 per second | |
| 64K | 55 | 1,480 | 2% slower |
| **128K (default)** | **48** | **1,250** | **13% slower, four times the memory of 32K** |
| 160K | 44 | 1,290 | 22% slower |
| 192K | 38 | 570 | 33% slower |
| 256K | 19 | 130 | 67% slower |

Every size gave the right answer to all test questions. After 128K, speed drops faster than memory grows, so that is the default
for long coding sessions.

**What makes it fast**

- The most used parts of the model stay on the graphics card, the rest is in RAM, and the processor computes part of what is missing.
- A small helper inside Qwen 4 guesses the next 3 tokens and the model checks them together. The text is the same.
- The conversation is saved when the model stops and restored when it starts, so it does not have to read everything again.
- Every chat starts with the same short instructions, which are processed once and reused.

**What saves space and memory**

- **Models are compressed (quantized).** Qwen 4 takes 32 GB instead of about 70 GB, with little loss in quality.
- **The model's memory of a chat is stored at half size** (8 instead of 16 bits).
- **Long chats are summarised**, between 55% and 70% full depending on the context size. Long files and pages are read in parts.
- **An 11.5 GB table of Qwen 4 stays on the SSD** and is read only where needed.
- **Limits:** saved prompts use up to 2 GB per model. Deleted chats go for good after 48 hours, with their unsaved pictures and videos.
- **This repository is small.** Models, engines, chats and creations are in `.gitignore`, and its pictures are compressed.

If your RAM is rated faster than it runs, turn on XMP or DOCP in the BIOS. Qwen 4 gets faster with it.

## Run it

```
npm install
npm start
```

This builds the app and opens http://localhost:4317. Pick a model to load it. Press Ctrl+C to stop everything.
To use another browser, set `APP_BROWSER` to `chrome`, `firefox` or `msedge`.
Close memory-heavy programs first: Qwen 4 needs about 20.5 GB across graphics memory and RAM.

## Set up on a new computer

Git holds only the code. The engines and models below are too large for it, so download them on each computer.

**It was built and tested on** Windows 10 with an RTX 3070 (8 GB), a Ryzen 5 3600 and 32 GB of RAM. You need an NVIDIA card with
a recent driver. Everything together takes about 80 GB of disk space, and chat alone about 35 GB.

### 1. Programs

| Program | Needed for | Where to get it |
| --- | --- | --- |
| Git | getting the code | https://git-scm.com |
| Node.js 20 or later | the app | https://nodejs.org |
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
You can also ask the model to suggest one for coding or general use. It checks your graphics card, RAM and processor, lists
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

To use a build somewhere else, set `LLAMA_SERVER` (see `.env.example`).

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

## Safety

- Deleted chats stay in the recycle bin for 48 hours and can be restored. Hover over the bin to see how
  much space it takes, and right-click it to empty it. The model can search your other chats, including
  those in the recycle bin. Everything stays on this PC.
- Voice recordings are turned into text on this PC and deleted right after. The text goes in the message box, so you can
  check it before sending. Press Enter while recording to send it right away. The last 200 texts, without sound, are kept in `.harness/voice-log.json`.
- The app asks before every action: reading, searching, writing, running commands and using the web.
- "Allow everything for 10 minutes, then ask again" covers reading, the web, new files, edits and ordinary commands in every
  chat. Settings has a slider from 1 minute to 24 hours, or off to be asked for every action. Commands with a warning,
  replacing files, changing files outside the chosen folder, and files whose names suggest passwords or keys still ask.
  These critical actions always ask, and no setting can turn that off. Scripts are checked for code that deletes files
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

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Run with server auto-restart |
| `npm run check` | Type check, lint and test |
| `npm run lint:fix` | Fix lint problems |

```
src/server/llama     starts and watches llama.cpp
src/server/agent     agent, tools and permission questions
src/server/speech    voice input
src/server/media     pictures and videos
src/server/hub       model search and downloads
src/server/web       search, page fetching, crawling and downloads
src/server/library   saved pages and cache
src/server/chats     chat history and uploads
src/client           chat window
src/shared           types used by both
tests
```
