# Local AI Agent

Chat, write code, search the web, and make pictures and videos with AI models that run on your own PC.
No account, no subscription, and nothing you type leaves your computer unless you allow a web search.

![The app greets you, answers a question and builds a small web page](docs/media/chat.gif)

- [How it works](#how-it-works) · [Start in 4 steps](#start-in-4-steps) · [Use the features](#use-the-features)
- [What it can do](#what-it-can-do) · [What it cannot do](#what-it-cannot-do) · [Models](#models) · [Speed and disk space](#speed-and-disk-space)
- [Safety](#safety) · [Problems](#problems) · [Set up by hand](#set-up-by-hand) · [Development](#development)

## How it works

```mermaid
flowchart LR
  You([You]) -->|message, voice, link, files| Window[App window]
  Window --> Agent[Agent on your PC]
  Agent <-->|thinks| Model[(AI model on your graphics card and RAM)]
  Agent -->|asks you first| Tools[Files, commands, web, pictures, video]
  Tools -->|result| Agent
```

1. You write a message in the app window.
2. An AI model on your own graphics card and RAM reads it and decides what to do.
3. If it needs a file, a command or the web, **the app asks you first**. Nothing happens before you say yes.
4. The model looks at the result, continues if needed, and answers in the chat.

The graphics card holds one engine at a time. For a picture or video, the app switches the chat model off, makes it, and switches back
with one click.

## Start in 4 steps

You need [Git](https://git-scm.com/downloads) and [Node.js 20 or later](https://nodejs.org/en/download). The app gets everything else.

| System | State |
| --- | --- |
| Windows 10 and 11 | Everything works. Built and tested on Windows 10 with an RTX 3070 (8 GB), a Ryzen 5 3600 and 32 GB of RAM |
| Linux and macOS | Chat, code and web. For voice, pictures and video, the setup shows a link to the official instructions |

### 1. Get the app and start it

```
git clone https://github.com/1Clide1/qwen-harness.git
cd qwen-harness
```

- **Windows:** double-click `start.cmd` in the folder.
- **Linux and macOS:** run `sh start.sh`.

This installs what the app needs and opens it in your browser at http://localhost:4317. If Node.js is missing, it helps you get it.
Keep the terminal open for now.

### 2. Pick a model and click Download

![The app reads your computer and recommends a model](docs/media/setup.webp)

The app reads your system, graphics card, RAM and processor, and marks the model that fits best. It finds models and engines that
are already on this computer and does not download them again. Tick the features you want, and click **Download**. Qwen 4 is 32 GB, so
this can take a while. You can leave the window open and do something else. Every file is checked after the download.

Then the model starts by itself, and the chat opens with a short animation. Everything together takes about 80 GB of disk space, and
chat with Qwen 4 alone about 33 GB. **Settings → Features on this computer** adds more later.

### 3. Ask something

Wait until the dot at the top is green. Large models take about 40 seconds. Then type, and press Enter. For example:

- *"Build a page that shows the sales in sales.csv as a table."* Click **Choose folder** first, so that the model works in the right place.
- *"What is on this page? https://…"*
- *"Make a picture of a cabin in the snow at night."*

### 4. Say whether you want it on your desktop

![The question after the first answer](docs/media/offer.webp)

After the first answer, the app asks this once. If you choose **Save to desktop**, a double-click on the shortcut starts everything
from then on, in its own window and without a terminal. If the app already runs, the shortcut just opens it.

**To stop,** close the app's window with X. That also stops the model and frees the memory. If you use a browser tab instead, click
**Settings → Turn off**, or press Ctrl+C in the terminal.

## Use the features

### It asks before it acts

![The app asks before it searches the web](docs/media/permission.webp)

Reading, writing, commands and the web all ask first. One yes can cover the next 10 minutes, and Settings changes that from
"every time" to 24 hours. Deleting, overwriting and other risky actions always ask, and no setting turns that off.

### Links

![A link in a message, with a screenshot of the page](docs/media/link.webp)

The model opens a link that you paste, reads it and shows a screenshot in the chat. Pages that build themselves with scripts are
opened in a real browser without a window. Nothing is kept unless you click Save, or ask to save the page to the library.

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
128K, is meant for long coding sessions.

The bar in the sidebar shows how full it is. At the mark, 98,000 tokens with the default size, older messages are summarised.
The model keeps your own messages, a list of the work done and the important details, and it can look up the rest in the saved
chat. Click the notice in the chat to see what it remembers.

### An app of its own

![The start page while the app is off](docs/media/start.webp)

- **Desktop shortcut:** the app offers it after the first answer, and Settings can add or remove it. It starts everything without a terminal and
  loads your last model.
- **Install:** in Settings, for a Start menu entry in Chrome or Edge.
- **Start the harness:** this button shows only while the app is off. It needs "Save to desktop" once.
- **Close it with X:** closing the installed app's window also stops the server and frees the memory. Closing a browser tab does not.
  A download finishes first.
- **Without internet:** chat, code, voice, pictures and video keep working. Only web features and downloads need a connection.
- **Turn off:** in Settings, for when you use a browser tab.
- The first start shows a short 3D animation. The welcome screen tells the time and follows holidays. On other days, ten quiet
  animations take turns, and a new one comes after ten minutes of use. Animations run at 60 pictures
  per second at most, and the app offers 30 if they are slow. Settings turns them off.

### Moving a model

![Moving a model to another drive in Settings](docs/media/move.webp)

**Settings → Model list** moves models to another drive or deletes them. A move copies the files, compares the copy and only then
deletes the original.

## What it can do

| | |
| --- | --- |
| **Write code** | Reads, searches, creates and edits files in a folder you choose, and runs commands to test its work |
| **Open links** | Paste a link in your message. The model reads the page and shows you a screenshot of it |
| **Search the web** | Asks DuckDuckGo, Wikipedia and Reddit at once, compares the results and names its sources |
| **Save websites** | Asks whether to keep text, snapshots, pictures, video or a mix, and on which drive. Can search them later |
| **Make pictures** | 1024 × 1024, wide or tall, in about 15 seconds |
| **Make videos** | 3 to 5 seconds, with or without sound, in about 2 to 3 minutes |
| **Read your files** | Text, code, PDF and Word |
| **Listen** | Turns your voice into text on the PC. Press Enter while speaking to send it |
| **Remember** | Searches earlier chats. Long ones are summarised when they get full, and important details are kept |
| **Learn skills** | Paste a GitHub link to add skills, and turn each one on or off |
| **Manage models** | Suggests models for code and finance that fit your PC. Downloads, switches, deletes them, and moves them to another drive |
| **Set itself up** | On a new computer, one click downloads the engine and a model that fits |

## What it cannot do

- **Everything at once.** An 8 GB graphics card holds one engine, so chat is off while it makes a picture or video. One click switches back.
- **Beat the big cloud models.** Qwen 4 is good at everyday coding, but it makes more mistakes on hard problems. Check important work.
- **Make long videos or music.** Videos end after 5 seconds, and there is no music model yet.
- **Search Google, Bing or Yandex.** They block programs. The app can show links that open the search in your browser.
- **Look at pictures you attach**, unless you add the vision file (see [below](#set-up-by-hand)).
- **Open pages that need a login**, or sites whose `robots.txt` forbids it.
- **Run everything on every PC.** It is made for Windows with an NVIDIA card. Linux and macOS get chat, code and web. Weaker computers get a smaller model, which was
  not tested on such a computer yet. Pictures and video need an NVIDIA card with 8 GB.

## Models

| Model | Job | Runs on | Size | License |
| --- | --- | --- | --- | --- |
| [Qwen4-35B-A3B](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF) by Unsloth, UD-IQ4_XS | Chat, code, tools | llama.cpp | 32 GB | Apache-2.0 |
| [Z-Image Turbo](https://huggingface.co/unsloth/Z-Image-Turbo-GGUF) by Unsloth, Q6_K | Pictures | stable-diffusion.cpp | 8 GB | Apache-2.0 |
| [FastWan 2.2](https://huggingface.co/FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers), Q8 | Video without sound | stable-diffusion.cpp | 11 GB | Apache-2.0 |
| [LTX-2.3](https://huggingface.co/unsloth/LTX-2.3-GGUF) by Unsloth, Q4_K_S | Video with sound | stable-diffusion.cpp | 24 GB | free below $10 million yearly revenue |
| [Whisper small](https://huggingface.co/ggerganov/whisper.cpp) | Voice to text | whisper.cpp, on the processor | 0.2 GB | MIT |

**Which chat model the setup recommends**

| Your computer | Recommended | Download |
| --- | --- | --- |
| 8 GB graphics card and 32 GB of RAM | [Qwen 4 35B](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF), or pick [Inkling 2 Mini](https://huggingface.co/unsloth/Inkling-2-Mini-GGUF) | 32 GB, or 16 GB |
| 24 to 32 GB of RAM, any graphics card | Inkling 2 Mini | 16 GB |
| 16 GB of RAM | [Ornith 1.0 9B](https://huggingface.co/unsloth/Ornith-1.0-9B-GGUF), made for coding | 5 to 6 GB |
| Laptop with 8 GB of RAM | [Qwen 3.5 4B](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF) | 2.5 GB |
| Laptop with 4 GB of RAM and no graphics card | [Qwen 3.5 2B](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF) | 1.2 GB |

Only Qwen 4 was tested in the app so far. Small models answer simple questions and write short scripts, but they get lost in
large projects. You can add any other `.gguf` chat model. Versions by Unsloth come first in suggestions.
The agent itself is the Claude Agent SDK, pointed at the model on your PC. It needs no Anthropic account or key.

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
- **Long chats are summarised**, at 98,000 tokens with the default context size. Long files and pages are read in parts.
- **An 11.5 GB table of Qwen 4 stays on the SSD** and is read only where needed.
- **Limits:** saved prompts use up to 2 GB per model, and the last open conversation up to 2 GB more. Deleted chats go for good after 48 hours, with their unsaved pictures and videos.
- **This repository is small.** Models, engines, chats and creations are in `.gitignore`, and its pictures are compressed.

If your RAM is rated faster than it runs, turn on XMP or DOCP in the BIOS. Qwen 4 gets faster with it.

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

## Problems

| What you see | What to do |
| --- | --- |
| "Start the harness" does nothing | The button needs the desktop shortcut once. Run `npm start`, then use **Settings → Save to desktop** |
| The model does not load, or another program closes while it loads | Qwen 4 reserves about 27 GB of memory. Close large programs and try again, or pick a smaller model |
| "Hugging Face got too many requests" | Wait five minutes and try again |
| No pictures or video buttons | Download them in **Settings → Features on this computer**. They need an NVIDIA card with 8 GB |
| The page says the app is off | Click **Start the harness**, use the desktop shortcut, or run `npm start` |

To use another browser, set `APP_BROWSER` to `chrome`, `firefox` or `msedge` before `npm start`.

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
