# Local AI Agent

## New in version 1.10.1

- A model test that was interrupted does not start again by itself.

## Earlier, in version 1.10.0

- **Analytics PDF:** Settings > Analytics has **Download PDF**. The file shows bars for the numbers, including the long coding session.
- **Long coding session:** the job names the files. A model that can lead sub-agents gives the rules, the server and the page to different sub-agents at the same time.

## Earlier, in version 1.9.3

- **Long coding session:** a result is right only with a server and unit tests that run and pass. A test agent stays in the folder of the test.

## Earlier, in version 1.9.2

- **Long coding session:** every downloaded chat model is tested. In a test, agents may install packages and go on when they ask for the user.

## Earlier, in version 1.9.1

- Closing the app window no longer stops a model test or the long coding session.

## Earlier, in version 1.9.0

- **Long coding session:** Analytics can test every model that can lead agents on one long job: a Pac-Man web app in TypeScript. A PDF of the results can be downloaded.

## Earlier, in version 1.8.1

- **Low-spec mode hides what cannot run:** models that are too large stay out of the menus if a smaller one is installed. Pictures, videos, looking at photos, and their settings are not shown. The page and the model also do less work.

## Earlier, in version 1.8.0

- **Cursors of each look:** neobrutalism has a hard square pointer and a trail of blocks. Y2K has a shiny pointer and a trail of stars. The terminal keeps its pixel pointer and signs. Every colour scheme paints those cursors and trails.
- **Three looks and six colour schemes:** neobrutalism, Y2K or the terminal, on every device. Main Squeeze, Blush Letter, Harbor Tide, Moss Grove, Copper Ember and Pink Hour paint every part of those looks, in dark and light.
- **Threads:** the side list calls chats threads. **New thread** starts one, and the splash says that it is opening them.

## Earlier, in version 1.5.0

- **Agents that prove their work:** projects get unit tests, and the app itself opens the finished page, runs the tests, tries the dark mode and a fresh installation. You see the proof for every part of your goal.
- **Help when a model gets stuck:** after many failed attempts, it starts that part new, and then another of your models takes over.
- **Combine picture models:** tick the ones that should work on a picture, one after another. Every picture says which models made it.
- **Photos for every model:** if your chat model cannot see, another one looks at the photo for it.
- **Faster:** Qwen 3.5 9B writes about 70 instead of 27 tokens per second on an RTX 3070, small steps in the chat are done much sooner, and long chats open right away.
- **A conversation that goes on:** Chat and Agents understand unclear prompts, answer, look whether something is missing, and then ask in their own words what comes next.
- **Agents go where you say:** "go to the coding folder" is enough. They go there, prove it with what is in it, and wait for your next request.
- **Agents work as a team:** the app splits a goal into parts, and sub-agents build them at the same time. The main agent checks everything.
- **Models with ratings:** the menus show with colours how accurate and quick each model is, how many sub-agents it can lead and how much RAM it takes. Models that are too weak cannot be chosen for agents.
- **Pictures and videos in the menu:** choose their models in the Chat, next to those for text. The chat then changes into a photo or video mode.
- **Your photos as help:** attach photos, videos or a folder. The app looks at them and uses them for the new picture or video.
- **Your models, your drives:** search every kind of model on Hugging Face, download those for text, pictures and videos that run on your computer, move them to any drive or folder, and delete them into the recycle bin. Settings does it, and so do Chat and Agents when you ask.
- **Room for your browser:** by itself, the app only takes models that leave 5 GB of 32 GB RAM free.
- **Clear warnings:** deleting or replacing files always asks, with a warning of its own that says what could happen. It can be read aloud, and a sound plays when you are in another tab.
- **Stop and Continue:** stop an answer or your agents at any time and go on later where they ended. After a crash, the agents go on by themselves.
- **Order in your chats:** grouped by date in folders that open and close, with the time of the last change. Rename them, or pin them to the top, in Chat and in Agents.
- **Test your models:** one click gives a model small jobs and shows what you can trust it with. The results stay when you delete it.
- **Your keys stay secret:** a key in a message never gets into the chat, and every command that needs it asks you first.
- **Whose turn it is:** both sections show whether the model loads, answers, checks, waits for you or has finished.
- **Faster browsing and graphs:** agents need about half the time on websites, follow live numbers, and hand logins to you.
- **Skills, memory and speed:** both sections share skills from GitHub, notes about your projects and rules that you set, and show the tokens per second.
- **On your phone:** after your first request, the app offers a QR code. Scan it and you are in, with or without a password.
- **A greeting that knows the sky:** snow to play with on holidays, and the weather outside, if you like.
- **Three looks:** bold neobrutalism, Y2K or the terminal, on every device. Six colour schemes paint every part of those looks, including the cursor and the trail.

[Everything that changed](CHANGELOG.md)

## How it works

Chat, write code, search the web, and make pictures and videos with AI models that run on your own PC.
No account, no subscription, and nothing you type leaves your computer unless you allow a web search.

![The app asks before it creates a file, and then writes a small web page](docs/media/chat.gif)

*Waiting time is cut in this recording.*

[How it works](#how-it-works) · [Use it on your computer](#use-it-on-your-computer) · [Run it on a server](#run-it-on-a-server) · [Use the features](#use-the-features) · [What it can do](#what-it-can-do) ·
[What it cannot do](#what-it-cannot-do) · [Style](#style-and-design) · [Models](#models) · [Safety](#safety) · [Problems](#problems) · [Technical details](docs/DETAILS.md)

### From your message to the answer

**You** send a message, voice, a link or files to the **app window**. The **agent on your PC** reads it with the **AI model on your graphics card and RAM**. If it needs files, a command, the web, a picture or a video, **the app asks you first**. The result goes back to the agent, and the answer comes back to you.

1. You write a message in the app window.
2. An AI model on your own graphics card and RAM reads it and decides what to do.
3. If it needs a file, a command or the web, **the app asks you first**. Nothing happens before you say yes.
4. The model looks at the result, goes on if something is missing, and answers.
5. It asks what comes next, in words that fit, and waits for your next message. This goes on for as long as you like.

**Chat** is for questions, code, pictures and everything where you want to follow each step. **Agents** work on a whole goal by themselves, in rounds, until a second look confirms it.
Both ask before critical actions, and nothing turns that off.

The graphics card holds one engine at a time. The app loads the model that each message needs by itself.

## Use it on your computer

You need [Git](https://git-scm.com/downloads) and [Node.js 22.13 or later](https://nodejs.org/en/download). The app gets everything else.

### 1. Get the app and start it

```
git clone https://github.com/1Clide1/Local-AI-Agent-Tool.git local-ai
cd local-ai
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
[automatically on GitHub](https://github.com/1Clide1/Local-AI-Agent-Tool/actions/workflows/check.yml), where each run keeps a recording.

#### On every system

This installs what the app needs and opens it in its own window. It needs Chrome for that. The address is http://localhost:4317. If Node.js is missing, it helps you get it.
`npm start` in the folder does the same. The first start installs the packages, which takes about a minute.
Where a feature has no ready-made download for your system, the setup links to the official instructions. Keep the terminal open for now.

### 2. Pick a model and click Download

![The app reads your computer and recommends a model](docs/media/setup.webp)

The app reads your system, graphics card, RAM and processor, and marks the model that fits best. It finds models and engines that
are already on this computer and does not download them again. Tick the features you want, and click **Download**. Qwen 4 is 32 GB, so
this can take a while. You can leave the window open and do something else. Every file is checked after the download.

Then the model starts by itself, and the chat opens with a short animation. Everything together takes about 90 GB of disk space, and
chat with Qwen 4 alone about 33 GB. **Settings → Features on this computer** adds more later.

### 3. Ask something

Wait until the dot at the top is green. Large models take about 40 seconds. Click **New thread** for a new conversation. Then type, and press Enter. For example:

- *"Build a page that shows the sales in sales.csv as a table."* The app starts in your Documents folder. Click **Choose folder** first, so that the model works in the right place.
- *"What is on this page? https://…"*
- *"Make a picture of a cabin in the snow at night."*

### 4. Say whether you want it on your desktop

![The question after the first answer](docs/media/offer.webp)

After the first answer, the app asks this once. If you choose **Save to desktop**, a double-click on the shortcut starts everything
from then on, without a terminal. If the app already runs, the shortcut just opens it. In a browser tab, **Open the app window** at the top leads there.

**To stop,** close the app's window with X. That also stops the model and frees the memory. If you use a browser tab instead, click
**Settings → Turn off**, or press Ctrl+C in the terminal.

## Run it on a server

| Where | Works | Good to know |
| --- | --- | --- |
| **Your own PC** (localhost) | Yes, best | Every feature. Your phone can use it too |
| **Home server** with Ubuntu, Debian or Windows Server | Yes | A graphics card makes it quick. Without one, use small models |
| **Docker**, on any Linux server | Yes, new | One command. Agents are locked into a container. No browser window, pictures or videos |
| **Hostinger VPS** and other rented servers | Yes, slowly | No graphics card, and limits on the processor. See below |
| Heroku, Vercel, Netlify, normal web hosting | No | They stop long-running programs or cannot store large models |

**Docker and Tailscale,** the shortest way:

```bash
git clone https://github.com/1Clide1/Local-AI-Agent-Tool.git local-ai && cd local-ai
docker compose up -d --build
docker compose logs tailscale                                       # open the link to sign in
docker compose exec app node dist/server/access/setPassword.js      # password and address
docker compose restart app
```

No port of the server is opened. Only devices in your own Tailscale account reach the app, and they still need the password.

**Hostinger, before you pay for it:** VPS plans have no graphics card, so only models with about 2 billion parameters are usable. Hostinger also
[slows a VPS down](https://www.hostinger.com/support/6899741-what-is-the-cpu-use-limit-for-vps) when the processor is busy for more than 180
minutes, which long agent goals can cause. Take at least 8 GB of RAM. Its web hosting plans do not work at all.

**[All steps for servers, and what protects them](docs/SERVER.md)**

## Use the features

### It asks before it acts

![The app asks before it creates a file](docs/media/permission.webp)

Reading, writing, commands and the web all ask first. "Ask again in 10 minutes" lets it work until then, and Settings
changes that time from "every time" to 24 hours. Deleting, overwriting and other risky actions always ask, and no setting turns that off.

### Agents

The **Agents** tab works on a goal by itself, for as long as it takes. A main agent makes a plan, hands parts to sub-agents, checks the results and goes on.

1. Open **Agents** at the top, next to Chat. The first time, answer one question: may they do everyday things without asking? With "No", each kind of
   action asks first, and stays allowed for good once you said yes three times. Settings has a switch for every kind.
2. Describe the goal and choose a folder. If you name one, such as "the folder top 10 money", the agents go there and show what is in it. You can add a command that must succeed, such as `npm test`.
3. Do something else. They go on when you close the page, and call you when they need you or are done.

- **It is a conversation.** Say "go to the coding folder", and they go there, show it and ask what comes next. They say what they understood, show their steps, end
  with the result, and ask for your next request in words that fit.
- **Critical actions always ask,** whatever you chose, with a warning of its own that says what could happen: deleting or replacing files, installing, publishing, stopping programs that they did not start themselves, and buttons on websites that send or buy something. All agents wait until you answer, however long that takes. You can ask "why?" first. After a no, they leave it undone.
- **How many sub-agents** work at once depends on the model. It has to fit on the graphics card, such as Qwen 3.5 4B with 8 GB, which can lead up to 3. You set the most on the page
  for agents. They share one model, so they hardly take more RAM. If less than 5 GB of 32 GB are free, the next one waits until another has finished. A larger model such as Qwen 4 works alone.
- **The model of the agents** is chosen by itself. It is an accurate one that can lead the most sub-agents, and the quicker one if they are equal. The menu shows for each model how accurate it is, its speed in tok/s and
  how many sub-agents are possible, with colours, and how much RAM it takes. Models that failed our tests are named as too weak and cannot be chosen. The app also counts how your own goals
  end. If a model hangs, repeats its steps or fails at the same thing again and again, it gets a hint, and then another accurate one takes over. After three models, the agents ask you. Your choice in the menu counts for the agents only.
- **Your computer stays usable:** on long jobs the agents take short breaks and work about 75 percent of the time. Models use at most 75 percent of the memory of the graphics card by default.
- **They work as a team.** The main agent can go on with its own part while the others work, ask how far they are, correct them and stop them. Every
  file belongs to one of them, and a part such as tests waits for the code it needs.
- **You can talk to them** at any time, in text or by voice: to add something, to correct them or to answer a question. With spoken answers turned on in the settings, you also hear what the team does.
- **They check their work:** the app runs the tests three times itself, opens the page of a web app, compares the result with your goal, and only then lets them finish. At the end they explain what they built.
- **Stop and Continue:** "Stop all agents" ends the work at once, and **Continue** goes on where it ended. Everything is saved while they work. After a crash, they go on by themselves at the next start.
- **When the goal is reached,** they suggest how to go on and rest until you write something.
- **Several goals:** a goal that you add while they work waits in line and starts by itself.
- **The browser** is a window of its own that you can watch. If a website needs a login or wants to see a person, the agents stop. You do it in their window and write or say "done". They never touch a login and never see your password. Some websites, and signing in with Google, refuse browsers that a program controls. The app does not get around that.
- **A goal only counts as reached** after a second look at the finished files. New code has to be run first, also with unusual input.
- **Pictures and videos:** the main agent has them made by the models for this. Those cannot be agents themselves, because they only turn a description into a picture. Everything else pauses for one to two minutes, because the models do not fit on the graphics card together.
- **Undo changes** brings the folder back to before any round, and to before a file was replaced. Replacing one of your files asks like deleting it. Files that the agents made during the same work are theirs.
- **Trading and money:** agents may work with the official API of an exchange if you ask for it and give them a key. The app warns you about the risks and does not stop them, so read [Safety](#safety) first.
- **Coins:** the agents know trending and new coins with market caps and price changes from the open data of [DEX Screener](https://docs.dexscreener.com), and show graphs.
- **Sub-agent model:** sub-agents use the same model. With a graphics card of 12 GB or more, Settings can give them a small, quick one of their own.

Everything the agents did is in **Settings > Agents > What the agents did**.

### Voice

Press the microphone in any message box, in Chat or Agents, on the computer or the phone, and speak. The recording ends when you press the button again, press
Enter, or are quiet for five seconds. It is then sent by itself, or waits in the queue while the model works.

The app can also **answer aloud**. It offers this after your first spoken message. You can choose a female voice, a male voice, or SAM, the robot voice from 1982, in
**Settings > Voice** or by asking for another voice in the chat. This runs on the processor, also on weak computers. Voice input understands English.

### Memory

Chats and agents share short notes about you and your projects, such as "prefers short answers". Tell the model to remember something, or it does so by itself and
says so. You can also give **rules** that always apply, such as "from now on, answer in short sentences", or only for one project. When you empty the recycle bin, your own words from those chats are kept in short form. All of it stays on your computer, takes at most 5 MB, and never holds
passwords. A new chat or goal also gets a short summary of earlier work from both sections, but only if it clearly belongs to it and reading it is quicker than
looking it up later. **Settings > General > Memory** shows every note, removes them, and turns the memory off.

### Notifications

**Settings > Notifications** tells you when an action needs your approval or the work is done, with a soft sound, also when the app is in the background.
If a question is open while you are in another tab, the sound plays even without notifications. If answers are read aloud, questions and warnings are too.

### On your phone

The phone shows the app that runs on your computer, so **the computer has to be on with the app started**. The phone cannot start or stop it.

**On your Wi-Fi,** the quick way:

1. After your first request, the app offers this by itself. Later, it is in **Settings > Phone and remote**. The first time, say whether you want a password.
2. Scan the QR code with the camera of your phone. Without a password, you are in: every code works once, and only for a few minutes.
3. With a password, sign in with it. You can then also type the link, such as `http://192.168.1.20:4317`. `localhost` does not work, because on a phone
   it means the phone itself.

This link is off until you turn it on, only works on the same Wi-Fi, and is not encrypted. On a network that is not marked as private, such as in a
café, it stays closed until you allow it there. The app never changes your firewall.

**With Tailscale,** also away from home, encrypted, and with the microphone and notifications:

1. Install [Tailscale](https://tailscale.com/download) on the computer and the phone, with the same account.
2. Run `tailscale serve --bg 4317` on the computer. Add the address it shows in **Settings > Phone and remote**, without `https://`.
3. Open the address on the phone, and put it on the home screen: **Share > Add to Home Screen** on an iPhone, or **Install app** in the menu of Chrome.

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

Just ask in the chat. The app decides whether you want a text, a picture or a video, loads the right model, and asks if it is not sure.

- **A sentence is enough.** If you like, attach photos, videos or a folder as help. The new picture can keep a person, a thing or a style from them.
- **It looks at your photos:** with the feature "Look at photos" in Settings, Qwen 3.5 4B sees what is on them. That part is only loaded when you attach something.
- **Videos from a photo:** write "the character walks through a forest". The app puts it into the forest first, and the video begins in motion.
- **Your words:** the app says back what it understood, and asks if something important is open, such as which kind of crane you mean.
- **It learns what you like:** the app asks "Is this what you wanted?". It remembers what was good, or makes it again with your correction. Similar wishes profit from both.
- **Changes:** after a picture, write "make it night", and the app changes that picture.

 For each video it asks whether you want sound, and a video with sound has a button that
makes the same one without. Everything shows in the chat first, and you decide whether to save it. A right click offers Save and Download.

### Skills

![Skills in Settings](docs/media/skills.webp)

A skill is a written guide for one kind of work, such as finding bugs. In **Settings → Skills**, paste a GitHub link, look at what is
in it and add it. Only the skill folders are copied, never a repository's hooks or servers. Chat and Agents see the names of the skills
that are on. Chat asks you before it uses one.

Every skill is for one kind of model: text and code, pictures, or video. The app works that out, and you can change it. A skill for pictures shapes the
description that the picture model gets, because that model cannot read instructions itself.

### Context size

![The context slider explains speed and memory](docs/media/context.webp)

This is how much of a chat the model remembers word for word. Every model starts with the largest size that costs
no speed, at most 128K. Qwen 4 starts with 112K on an 8 GB card, and other models that share the RAM with 64K. A bigger size is slower, and the slider shows by how much.

The bar in the sidebar shows how full it is. At the mark, about 80,000 tokens with a size of 112K, older messages are summarised.
The model keeps your own messages, a list of the work done and the important details, and it can look up the rest in the saved
chat. Click the notice in the chat to see what it remembers.

### Queue

You do not have to wait for an answer. Send the next message while the model works, in the same chat or another one. The list above the
message box shows what comes next, and each message can be removed. **Stop** pauses the list until you click **Continue**.

A stopped answer is not lost: **Continue** in the message box goes on where it ended. This also works after an error, after you closed the app, and after a crash.

### Looks, colours and the cursor

![The start screen in terminal style](docs/media/terminal.webp)

1. Open **Settings > General > Design**. Click the arrows, or use the arrow keys, to choose **Neobrutalism**, **Y2K** or **Terminal**. The app changes at once.
2. Choose **Theme**: dark or light.
3. Choose **Color scheme**: Main Squeeze, Blush Letter, Harbor Tide, Moss Grove, Copper Ember or Pink Hour. The scheme paints the page, the buttons, the cursor and the trail.
4. Leave **Cursor and trail** on if you want the pointer of that look. It rests while the mouse does.

Neobrutalism uses a hard pointer and a trail of blocks. Y2K uses a shiny pointer and a trail of stars. Terminal uses a pixel pointer and a trail of signs.

### An app of its own

![The start page while the app is off](docs/media/start.webp)

- **Desktop shortcut:** the app offers it after the first answer, and Settings can add or remove it. It starts everything without a terminal and
  loads your last model.
- **Install:** in Settings, for a Start menu entry in Chrome.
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

- **Everything at once.** An 8 GB graphics card holds one engine, so going from text to a picture and back takes 5 to 40 seconds.
- **Beat the big cloud models.** Qwen 4 is good at everyday coding, but it makes more mistakes on hard problems. Check important work.
- **Make long videos or music.** Videos end after 5 seconds, and there is no music model yet.
- **Search Google, Bing or Yandex.** They block programs. The app can show links that open the search in your browser.
- **Look at pictures you attach**, unless you add the vision file (see [the details](docs/DETAILS.md#set-up-by-hand)).
- **Open pages that need a login**, or sites whose `robots.txt` forbids it.
- **Run everything on every PC.** It is made for Windows with an NVIDIA card. Linux and macOS cannot make pictures and video yet. Weaker computers get a smaller model, which was
  not tested on such a computer yet. Pictures and video need an NVIDIA card with 8 GB.

## Style and design

Every device uses the same three looks, in dark and light. **Settings > General > Design** has neobrutalism, Y2K and the terminal. **Settings > General > Color scheme** paints every part of those looks, including the cursor and the trail.

In the design menu, click the arrows or use the arrow keys, and the app changes at once. Buttons and fields are built with [Chakra UI](https://chakra-ui.com) (MIT licence), so they look the same on every page. The icons are [Heroicons](https://heroicons.com) (MIT licence) on computers and Google's [Material Symbols](https://fonts.google.com/icons) (Apache licence) on phones.

## Models

| Model | Job | Runs on | Size | License |
| --- | --- | --- | --- | --- |
| [Qwen4-35B-A3B](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF) by Unsloth, UD-IQ4_XS | Chat, code, tools | llama.cpp | 32 GB | Apache-2.0 |
| [Qwen 3.5 4B](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF) by Unsloth, Q4_K_M | Fast chat, sub-agents | llama.cpp | 2.7 GB | Apache-2.0 |
| [Z-Image Turbo](https://huggingface.co/unsloth/Z-Image-Turbo-GGUF) by Unsloth, Q6_K | Pictures | stable-diffusion.cpp | 8 GB | Apache-2.0 |
| [FLUX.2 klein 4B](https://huggingface.co/unsloth/FLUX.2-klein-4B-GGUF) by Unsloth, Q8 | Pictures from reference pictures | stable-diffusion.cpp | 7 GB | Apache-2.0 |
| [FastWan 2.2](https://huggingface.co/Green-Sky/FastWan2.2-TI2V-5B-FullAttn-GGUF), Q8 | Video without sound | stable-diffusion.cpp | 11 GB | Apache-2.0 |
| [LTX-2.3](https://huggingface.co/unsloth/LTX-2.3-GGUF) by Unsloth, Q4_K_S | Video with sound | stable-diffusion.cpp | 24 GB | free below $10 million yearly revenue |
| [Whisper small](https://huggingface.co/ggerganov/whisper.cpp) | Voice to text | whisper.cpp, on the processor | 0.2 GB | MIT |

**Speed and context, measured on an RTX 3070 (8 GB), a Ryzen 5 3600 and 32 GB of RAM**

| Model | Context by default | Tokens per second | Good for |
| --- | --- | --- | --- |
| Qwen 3.5 4B | 64K | about 110 | The default: quick answers, websites, agents as a team |
| Qwen 3.5 9B | 32K, and 64K for agents | about 70 | Quick and accurate for chats and small tasks |
| Llama 3.2 3B | 32K | about 121 | Quick answers |
| Qwen 2.5 Coder 7B | 32K | about 80 | Short coding tasks |
| Qwen 4 35B | 112K | about 30 for text and 48 for code with 25 GB of RAM free before the start. About 18 to 30 next to an open browser (23 GB free), and 9 to 27 with less | The best results, building software |
| Inkling 2 Mini | 64K | about 21, measured with 128K | Hard coding tasks |

A context of 1 million tokens is not realistic on such a computer: Inkling 2 then took 25 GB of RAM and did not finish our test. For top speed,
close programs that you do not need. The app shows how much memory is free before a model starts.

**Which chat model the setup recommends**

| Your computer | Recommended | Download |
| --- | --- | --- |
| 8 GB graphics card and 32 GB of RAM | [Qwen 4 35B](https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF), or the fast [Qwen 3.5 4B](https://huggingface.co/unsloth/Qwen3.5-4B-GGUF) | 32 GB, or 3 GB |
| 24 to 32 GB of RAM, any graphics card | Inkling 2 Mini | 16 GB |
| 12 to 23 GB of RAM | The quickest models that fit: small ones without a graphics card, coding models up to 9B with one | 1 to 7 GB |
| Weak laptop: under 12 GB of RAM, no graphics card of its own | Three small, quick models to pick from. See [low-spec mode](#low-spec-mode) | about 1 GB |

### Download a model

Settings → **Download a model** searches Hugging Face for every kind of model, and forgives typing mistakes. What runs in the app and fits
on your computer has a Download button. For everything else it says why not.

For pictures it runs Z-Image, FLUX.2 klein 4B and Stable Diffusion XL, and for videos FastWan and Wan 2.2 TI2V 5B Turbo. The app also downloads
the parts that they need, and shows them in the menu at the top.

For text, say what it should be good at, such as "math",
or paste a name or link. You can also ask in Chat or Agents: "Find me a small model that is good at math."

- Every result says **who quantized it**, links to its page, and shows the size and expected speed on your computer.
- Text models must be able to use tools. Unsloth's version comes first if there is one.
- Each link leads to one exact version of a file. The app checks it with Hugging Face, keeps it in `.harness/model-links.json`,
  checks it again right before the download, and compares the file's SHA-256 fingerprint afterwards. The list of models then shows the ID that it came from.
- **Move** a model to another drive, where it goes into the folder `Models`, or into any folder. **Add folder** makes the app read every model in a folder for good.
- **Delete** puts a model into the recycle bin of your computer. If the bin is too small for it, the app asks before it is gone for good.
- **Test** gives a model eight small jobs, such as finding a bug or accepting a no, and a program checks the results. It takes 5 to 20 minutes. **Model tests and statistics** shows them next to
  the goals that your agents reached. A deleted model disappears from there and from the analytics, and its results are back when you download it again.
- **Long coding session:** in **Settings > Analytics**, **Test every model** lets each downloaded chat model build a Pac-Man web app. **Download PDF** saves the analytics and the long coding results, with bars. The app cannot send email.

### Low-spec mode

Turns itself on for computers with less than 12 GB of RAM and no graphics card of their own, such as a Ryzen laptop with 7 GB. Settings can change it.

- **Small models only,** with about 2 billion parameters. Larger ones answer too slowly there, and they stay out of the menus if a smaller one is installed.
- **Fewer tools at once.** The basic ones and the two you use most are ready, and the others share one short entry. The model reads
  less than half as much at the first start, and later starts skip that.
- **Shorter results** from the web, and files without line numbers, because small models mistake those for text.
- **Lighter animations** that pause while the model works.
- Pictures, videos and looking at photos are off, because they need an NVIDIA card. Those models and settings are not shown.
- **Agents:** the main agent works alone, without sub-agents and browser. Short goals in small folders work best. Whatever a computer is too weak for is blocked and not shown. If you ask for it, the app says what your computer has and what is recommended.
- The page asks the app less often, draws answers less often, and the model keeps a smaller prompt cache.

Small models answer simple questions and do short file tasks, but they make more mistakes and get lost in large projects. You can add any other `.gguf` chat model. Versions by Unsloth come first in suggestions.
The agent itself is the Claude Agent SDK, pointed at the model on your PC. It needs no Anthropic account or key.

## Safety

- **Everything asks first,** and deleting, replacing or moving files always asks, whatever the settings say.
- **Commands that could ruin the computer are refused,** such as formatting a drive. This works by recognising known commands, so
  still read a command before you allow it.
- **Keys stay out of the chat.** The app replaces a key or password in your message with a name such as `$KEY_1`. It holds the value in memory until you close the app, and each command that needs it asks you first. It knows the usual
  kinds of keys, but not every one, so a key that you can turn off again is still the best choice.
- **Websites are kept at a distance.** Pages open in a browser with its security sandbox on, without your cookies, downloads, or access to your home network
  and this app. Text from websites is treated as information, never as orders.
- **Real money is your decision.** If you let agents trade, they can lose all of it, quickly. Models misread numbers and are too slow for sudden price changes.
  Start with a test account of your exchange, use a key that cannot withdraw money, and set a limit there. This is not financial advice.
- **Your data stays here.** The app only listens on this computer, unless you turn on the link for your Wi-Fi, which needs a QR code or a password, and recordings are deleted once they are text.
- **Deleted chats** stay in the recycle bin for 48 hours.

[The details](docs/DETAILS.md#safety) explain every rule.

## Problems

| What you see | What to do |
| --- | --- |
| "Start the harness" does nothing | The button needs the desktop shortcut once. Run `npm start`, then use **Settings → Save to desktop** |
| "Slower: close programs and restart the model" at the top | Close other programs, such as browser tabs, then stop and start the model |
| The model does not load, or another program closes while it loads | Qwen 4 reserves about 27 GB of memory. Close large programs and try again, or pick a smaller model |
| Linux: a library is missing | The app shows the command to add it, such as `sudo apt install libgomp1` |
| "Hugging Face got too many requests" | Wait five minutes and try again |
| No pictures or video buttons | Download them in **Settings → Features on this computer**. They need an NVIDIA card with 8 GB |
| The page says the app is off | Click **Start the harness**, use the desktop shortcut, or run `npm start` |

To open the app in a tab of a certain browser, copy `.env.example` to `.env` and set `APP_BROWSER` to `chrome`, `firefox` or `msedge`.
Ports and folders can be changed there too. The app needs no passwords or keys in this file, and Git never uploads it.

## Technical details

What changed in each version is in [CHANGELOG.md](CHANGELOG.md).

Measured speeds, disk space, all safety rules, building the engines by hand and development are in [docs/DETAILS.md](docs/DETAILS.md).
