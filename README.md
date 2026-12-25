# Local AI Agent

Chat, write code, search the web, and make pictures and videos with AI models that run on your own PC.
No account, no subscription, and nothing you type leaves your computer unless you allow a web search.

![The app asks before it creates a file, and then writes a small web page](docs/media/chat.gif)

*Waiting time is cut in this recording.*

[How it works](#how-it-works) · [Start in 4 steps](#start-in-4-steps) · [Use the features](#use-the-features) · [What it can do](#what-it-can-do) ·
[What it cannot do](#what-it-cannot-do) · [Models](#models) · [Safety](#safety) · [Problems](#problems) · [Technical details](docs/DETAILS.md)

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

### 1. Get the app and start it

```
git clone https://github.com/1Clide1/qwen-harness.git
cd qwen-harness
```

#### Windows 10 and 11

Double-click `start.cmd` in the folder. Every feature works: chat, code, web, voice, pictures and video.

![The app on Windows 10 runs a command and answers](docs/media/windows.gif)

#### Linux, from 2024 on, such as Ubuntu 24.04

Run `sh start.sh` in the folder. The setup, chat and commands were tested on Ubuntu 24.04. Web and voice are made for it
too. Pictures and video are only on Windows so far.

![The app on Ubuntu 24.04 runs a command and answers](docs/media/linux.gif)

#### macOS with an Apple chip

Run `sh start.sh` in the folder. Chat, code and web are made for it. There was no Mac to try it on, so it only gets tested
[automatically on GitHub](https://github.com/1Clide1/qwen-harness/actions/workflows/check.yml), where each run keeps a recording.

#### On every system

This installs what the app needs and opens it in your browser at http://localhost:4317. If Node.js is missing, it helps you get it.
Where a feature has no ready-made download for your system, the setup links to the official instructions. Keep the terminal open for now.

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

![The app asks before it creates a file](docs/media/permission.webp)

Reading, writing, commands and the web all ask first. "Ask again in 10 minutes" lets it work until then, and Settings
changes that time from "every time" to 24 hours. Deleting, overwriting and other risky actions always ask, and no setting turns that off.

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
tells you when it is ready. For each video it asks whether you want sound, and a video with sound has a button that
makes the same one without. Everything shows in the chat first, and you decide whether to save it. A right click offers Save and Download.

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

### Queue

You do not have to wait for an answer. Send the next message while the model works, in the same chat or another one. The list above the
message box shows what comes next, and each message can be removed. **Stop** pauses the list until you click **Continue**.

### Terminal style

![The start screen in terminal style](docs/media/terminal.webp)

The `>_` button above the chat shows it like a classic terminal, with animations made of text.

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
- The first start shows the logo for five seconds. Move the mouse through it, and its pieces fly off. The welcome screen tells the time and follows holidays. On other days, ten quiet
  animations take turns, and a new one comes after ten minutes of use. Animations run at 60 pictures
  per second at most, and the app offers 30 if they are slow. Settings turns them off.

## What it can do

| | |
| --- | --- |
| **Write code** | Reads, searches, creates and edits files in a folder you choose, and runs commands to test its work |
| **Open links** | Paste a link in your message. The model reads the page and shows you a screenshot of it |
| **Search the web** | Asks DuckDuckGo, Wikipedia and Reddit at once, compares the results and names its sources |
| **Save websites** | Asks whether to keep text, snapshots, pictures, video or a mix, and on which drive. Can search them later |
| **Make pictures** | 1024 × 1024, wide or tall, in about 15 seconds |
| **Make videos** | 3 to 5 seconds, with or without sound, in about 2 to 3 minutes |
| **Work through a queue** | Send more messages while it works, also in other chats. It answers them one after another |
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
- **Look at pictures you attach**, unless you add the vision file (see [the details](docs/DETAILS.md#set-up-by-hand)).
- **Open pages that need a login**, or sites whose `robots.txt` forbids it.
- **Run everything on every PC.** It is made for Windows with an NVIDIA card. Linux and macOS cannot make pictures and video yet. Weaker computers get a smaller model, which was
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
| 12 to 23 GB of RAM | The quickest models that fit: small ones without a graphics card, coding models up to 9B with one | 1 to 7 GB |
| Weak laptop: under 12 GB of RAM, no graphics card of its own | Three small, quick models to pick from. See [low-spec mode](#low-spec-mode) | about 1 GB |

### Download a model

Settings → **Download a model** searches Hugging Face for quantized models by anyone. Say what it should be good at, such as "math",
or paste a name or link. You can also ask the chat model: "Find me a small model that is good at math."

- Every result says **who quantized it**, links to its page, and shows the size and expected speed on your computer.
- Only models that run in this app and can use tools are listed. Unsloth's version comes first if there is one.
- Each link leads to one exact version of a file. The app checks it with Hugging Face, keeps it in `.harness/model-links.json`,
  checks it again right before the download, and compares the file's SHA-256 fingerprint afterwards.

### Low-spec mode

Turns itself on for computers with less than 12 GB of RAM and no graphics card of their own, such as a Ryzen laptop with 7 GB. Settings can change it.

- **Small models only,** with about 2 billion parameters. Larger ones answer too slowly there.
- **Fewer tools at once.** The basic ones and the two you use most are ready, and the others share one short entry. The model reads
  a third less at the first start, and later starts skip that.
- **Shorter results** from the web, and files without line numbers, because small models mistake those for text.
- **Lighter animations** that pause while the model works.
- Pictures and videos are off, because they need an NVIDIA card.

Small models answer simple questions and do short file tasks, but they make more mistakes and get lost in large projects. You can add any other `.gguf` chat model. Versions by Unsloth come first in suggestions.
The agent itself is the Claude Agent SDK, pointed at the model on your PC. It needs no Anthropic account or key.

## Safety

- **Everything asks first,** and deleting, replacing or moving files always asks, whatever the settings say.
- **Commands that could ruin the computer are refused,** such as formatting a drive. This works by recognising known commands, so
  still read a command before you allow it.
- **Your data stays here.** The app only listens on this computer, and recordings are deleted once they are text.
- **Deleted chats** stay in the recycle bin for 48 hours.

[The details](docs/DETAILS.md#safety) explain every rule.

## Problems

| What you see | What to do |
| --- | --- |
| "Start the harness" does nothing | The button needs the desktop shortcut once. Run `npm start`, then use **Settings → Save to desktop** |
| "Slower: little free RAM" next to the model | Close other programs, such as browser tabs, then stop and start the model |
| The model does not load, or another program closes while it loads | Qwen 4 reserves about 27 GB of memory. Close large programs and try again, or pick a smaller model |
| Linux: a library is missing | The app shows the command to add it, such as `sudo apt install libgomp1` |
| "Hugging Face got too many requests" | Wait five minutes and try again |
| No pictures or video buttons | Download them in **Settings → Features on this computer**. They need an NVIDIA card with 8 GB |
| The page says the app is off | Click **Start the harness**, use the desktop shortcut, or run `npm start` |

To use another browser, set `APP_BROWSER` to `chrome`, `firefox` or `msedge` before `npm start`.

## Technical details

What changed in each version is in [CHANGELOG.md](CHANGELOG.md).

Measured speeds, disk space, all safety rules, building the engines by hand and development are in [docs/DETAILS.md](docs/DETAILS.md).
