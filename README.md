# Local AI Qwen Harness

A chat app that runs Qwen 4 on your own PC. The model can browse a folder you choose, read and write files,
read files you attach, open web pages, and save scraped pages to a drive you pick.

- **Model:** [Unsloth Qwen4-35B-A3B, UD-IQ4_XS](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF), run by llama.cpp
- **Agent:** Claude Agent SDK, pointed at the local model. No Anthropic account or key is used.
- **App:** Node.js, TypeScript, Express and React

## Run it

```
npm install
npm start
```

`npm start` builds the app, loads the model and opens a window at http://127.0.0.1:4317. Press Ctrl+C to stop both.
Close memory-heavy apps such as Chrome first: the model needs about 20.5 GB across GPU memory and RAM.

## First-time setup

Two large things are not in git.

**Model (32 GB)**: put both files in `models/`. Keep them on an SSD, because part of the model is read from disk as it runs.

- `Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf`
- `Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf`

**llama.cpp**: needs a December 2026 or later version. Requires CMake, Visual Studio C++ tools and the CUDA toolkit.

```
git clone https://github.com/ggml-org/llama.cpp vendor/llama.cpp
cmake -S vendor/llama.cpp -B vendor/llama.cpp/build -DGGML_CUDA=ON
cmake --build vendor/llama.cpp/build --config Release --target llama-server
```

To use a build somewhere else, set `LLAMA_SERVER` (see `.env.example`).

**Images (optional)**: download `mmproj-F16.gguf` (0.9 GB) from the same Unsloth page into `models/`.
Without it, the app accepts text, code, PDF and Word files only.

## How it saves context and memory

- Conversations are summarised automatically when the context is 75% full.
- Long files and pages are read in parts, and searches return snippets instead of whole pages.
- llama.cpp reuses the already processed start of a conversation, so follow-up messages start faster.
- The saved pages you use most stay in memory. Less used ones are read from disk.
- Layers that fit go on the GPU. The rest run from RAM, and an 11.5 GB lookup table stays on the SSD.

## Safety

- The model can read inside the chosen folder. Writing, editing, running commands and opening web pages ask you first.
- The server only listens on this PC and rejects requests from websites.
- Web tools cannot reach your home network. Scraping follows `robots.txt`.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Run with server auto-restart |
| `npm run check` | Type check, lint and test |
| `npm run lint:fix` | Fix lint problems |

```
src/server/llama     starts and watches llama.cpp
src/server/agent     agent, tools and permission questions
src/server/web       page fetching and crawling
src/server/library   saved pages and cache
src/server/chats     chat history and uploads
src/client           chat window
src/shared           types used by both
tests
```
