# Local AI Agent

A chat app that runs Qwen 4 on your own PC. The model can browse a folder you choose, read and write files,
read files you attach, search and open web pages, and save pages, pictures and videos to a drive you pick.

- **Model:** [Unsloth Qwen4-35B-A3B, UD-IQ4_XS](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF), run by llama.cpp
- **Agent:** Claude Agent SDK, pointed at the local model. No Anthropic account or key is used.
- **App:** Node.js, TypeScript, Express and React

## Run it

```
npm install
npm start
```

`npm start` builds the app and opens http://localhost:4317 in your default browser. Pick a model there to load it.
Press Ctrl+C to stop everything. To use another browser, set `APP_BROWSER` to `chrome`, `firefox` or `msedge`.
Close memory-heavy apps such as Chrome first: the model needs about 20.5 GB across GPU memory and RAM.

## HTTPS (optional)

The app only listens on this PC, so it runs on plain HTTP, which browsers accept without a warning. To use HTTPS, run this
once, answer Yes to the Windows question, then restart the app and the browser:

```
npm run trust
```

This makes a certificate and trusts it for your Windows account. The key that signed it is thrown away, so it cannot be used
to fake other websites. `npm run untrust` goes back to HTTP.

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

## How it saves context and memory

- The context size slider in Settings goes from 32K to 256K, or as far as the model allows.
- Conversations are summarised automatically: at 70% full for 32K, down to 55% full for 256K.
  After a summary, the model gets your own messages back, newest first, as many as fit. Very long ones are shortened.
- Long files and pages are read in parts, and searches return snippets instead of whole pages.
- llama.cpp reuses the already processed start of a conversation, so follow-up messages start faster.
  Processed prompts that no longer fit in RAM go to disk (up to 2 GB per model).
- For models with a built-in prediction module, such as Qwen 4, llama.cpp guesses a few tokens ahead and checks them.
- The saved pages you use most stay in memory. Less used ones are read from disk.
- Models too big for the graphics card keep their most used parts there and the rest in RAM. For Qwen 4, an 11.5 GB lookup
  table stays on the SSD.
- RAM speed matters for Qwen 4. Turn on XMP or DOCP in the BIOS if your memory is rated faster than it runs.

## Safety

- Deleted chats stay in the recycle bin for 48 hours and can be restored. Hover over the bin to see how
  much space it takes, and right-click it to empty it. The model can search your other chats, including
  those in the recycle bin. Everything stays on this PC.
- Voice recordings are turned into text on this PC and deleted right after. The text goes in the message box, so you can
  check it before sending. Press Enter while recording to send it right away. The last 200 texts, without sound, are kept in `.harness/voice-log.json`.
- Chat, pictures and videos share one chat window. The graphics card fits one engine at a time, so the app asks before it
  switches, turns the other engine off, and remembers its model and settings. Switch with the buttons at the top.
  For every video it asks whether you want sound. New pictures and videos show in the chat and the app asks whether to
  save them. You can also right-click one to save or download it. Saved files go in `creations/` and stay there when you
  delete the chat. Files you did not save are removed together with their chat.
- Settings has a dark and a light theme.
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
