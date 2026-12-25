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

## First-time setup

Two large things are not in git.

**Model (32 GB)**: put both files in `models/`. Keep them on an SSD, because part of the model is read from disk as it runs.

- `Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf`
- `Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf`

**Other models (optional)**: any `.gguf` file in `models/` or in the Hugging Face cache shows up in the model list.
**Settings → Models folder → Open folder** opens it in File Explorer, so you can drop files in.
You can also ask the model to suggest one for coding or general use. It checks your graphics card, RAM and processor, lists
models that can use tools with an estimated speed, and downloads the one you pick. Models that make images or video need
another program, because llama.cpp's server only runs chat models. You can ask for a specific model too.
Delete models in Settings or by asking. The app always asks first. It gets `.gguf` files from Hugging Face, asks you first with the size,
and checks that the file arrived undamaged.
Smaller models that fit on the graphics card answer faster but are less capable.

**llama.cpp**: needs a December 2026 or later version. Requires CMake, Visual Studio C++ tools and the CUDA toolkit.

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
- The model can read inside the chosen folder. It asks you before it writes or edits files, uses the web,
  or runs a command that could change something. Commands that only read may run without asking.
- "Allow everything for 10 minutes, then ask again" covers the web, folders, new files, edits and ordinary commands in every
  chat. Settings has a slider from 1 minute to 24 hours, or off to be asked for every action. Commands with a warning,
  replacing files, changing files outside the chosen folder, and files whose names suggest passwords or keys still ask.
  These critical actions always ask, and no setting can turn that off. Scripts are checked for code that deletes files
  before they run, but a script can hide what it does, so look at scripts you do not trust.
- For the web you can also choose "Always allow the web", which is remembered until you change it.
- Web access, file changes and commands can each be turned off in Settings or by telling the model. If you later ask for
  something that needs them, it asks whether to turn them back on.
- Deleting, replacing or moving files always asks, and commands known to do this show a warning. There is no "always allow" for these.
- Commands that could ruin the computer, such as formatting a drive or deleting Windows files, are refused.
  This works by recognising known commands, so still read a command before you allow it.
- The server only listens on this PC and rejects requests from websites.
- Web tools cannot reach your home network. Pages are only scraped if the site's `robots.txt` allows it.
- Web search uses DuckDuckGo and can be limited to one site, such as Reddit. Google and Yandex do not allow automated
  searches, so the model gives you a link to open instead.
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
src/server/hub       model search and downloads
src/server/web       search, page fetching, crawling and downloads
src/server/library   saved pages and cache
src/server/chats     chat history and uploads
src/client           chat window
src/shared           types used by both
tests
```
