# Changelog

Versions follow [semantic versioning](https://semver.org): fixes raise the last number, new features the middle one, and changes that
need action from you the first one.

## 1.3.0 - 2026-12-25

### New
- One prompt for the whole team: the main agent hands out the parts by itself, goes on with its own, looks how far everybody is, corrects a sub-agent while
  it works, and stops it. Up to 5 sub-agents work at the same time, 2 by default.
- Sub-agents know who does what and hear what the others did. Every file belongs to one of them, and the others cannot change it. A part that needs
  another one waits for it. For websites, each has a tab of its own in the same window.
- An overview shows the team, explains in short sentences what happens, and reads it aloud if you like.
- You can write or say something while the agents work. The main agent can ask a question with answers to click, and decides itself after two minutes.
- Agents work like a conversation: they say what they understood, show their steps, answer, and ask for your next request in words that fit.
- Where a website needs a person, the agents stop, say what to do and wait until you write or say that you are done. They cannot touch a login. When you
  use their window, they stop too.
- Agents follow live numbers in lists on a page and calculate who moved the most. The result comes with graphs.
- Agents save entries of websites, such as products or quotes, to a file for spreadsheets or programs, without writing a program first.
- Trending and new crypto coins with market caps and price changes from the open data of DEX Screener, without a login.
- The agents have a model of their own. If it hangs, goes in circles or needs more than 10 minutes, it gets a hint, and then a more reliable one takes over.
- Chat and Agents both use skills from GitHub. Each skill is for text, pictures or video, and skills for pictures shape the descriptions for those models.
- A new chat or goal knows earlier work from Chat and Agents, if it clearly belongs to it and saves time.
- The main agent answers first: what it understood, and in which folder it works. It answers at once when you say something meanwhile, and ends with the
  result, the files and their folder.
- Agents go to a folder that you name, such as "top 10 money" for top-10-money, and prove it with what is in it. No model has to be loaded for that.
- Critical actions show a warning of their own above the question. It says what could happen, and is read aloud if you like.
- The Chat looks at its own work once more, and goes on by itself if a part of your request is missing.
- Rules in the memory: they always apply, in Chat and for all agents, or only in one project. Say "from now on ...", or add them in Settings.
- The page starts quicker on phones and weak computers, and works better with a keyboard and a screen reader.
- Chat and Agents understand unclear prompts better: typos, wrongly heard words and "the same, but shorter".
- Chat and Agents show whose turn it is: loading, answering, checking, waiting for you or finished, with the time that the model worked.
- Phones show a small hint about silent mode on the message box while reading aloud is on. It can be dragged, and stays away once it is closed.
- Move models to any drive or folder, add folders that the app always reads, and delete models into the recycle bin of the computer. Chat and Agents do it when you ask, and also find and download models.
- The search finds every kind of model on Hugging Face, forgives typing mistakes, and says why a model cannot run here. Models that are too large for the computer cannot be downloaded.
- Download models for pictures and videos, with everything they need: Z-Image, FLUX.2 klein 4B, Stable Diffusion XL, FastWan and Wan 2.2 TI2V 5B Turbo.
- Attach photos, videos or a whole folder as help for a picture or video, with every model for them. A sentence alone is still enough.
- New feature "Look at photos": Qwen 3.5 4B sees the photos that you add, in the chat and as help for pictures and videos.
- Videos from a photo: if the wish needs another place, the app first puts the subject there and then brings the picture to life.
- Videos are steadier: one movement in an even rhythm with sounds that follow it, no still beginning, fire, rain and snow that always move, and a normal volume.
- "Is this what you wanted?" under a picture or video: the app remembers what you liked, and makes it again with your correction if something was not right.
- Low-spec mode no longer shows what a weak computer cannot do. If you ask for it, the app says what your computer has and what is recommended.
- A button for skills from GitHub in the message boxes of Chat and Agents. Skills for pictures and videos also count with attached photos.
- Snow to play with: it stays on the message box, and the mouse rolls snowballs. The original holiday pictures stay as a choice.
- The weather outside in the greeting, with sun, moon, stars, clouds, fog, rain, snow and thunderstorms, and many more greetings.
- A new voice, a tiny villain, and a voice that tells when the chat changes to photos or videos.
- Attach files and folders in Agents too. The app looks at pictures for them.
- Weak computers have instructions of their own, and no longer show anything that they cannot run. Without a model that can lead an agent, there is no Agents section.
- The app always answers in English for now. Some models changed the language by themselves.
- Agents that build a web app are only done once the app has opened the page itself and it works.
- Agents can no longer stop all Node.js programs at once, which would also stop this app.
- Agents know by themselves how to set up a web app, draw graphs, and which free sources for prices and weather really answer. They may not finish with made-up data.
- Agents remember much more of large projects, and no longer lose their connection in long rounds.
- The RAM limit now also holds for very large models: 5 GB of 32 GB stay free, whatever they would like to take.
- Photo mode and video mode: the chat changes its colour and background when a model for pictures or videos runs.
- Agents make pictures and videos with the models for them, and no longer try to draw with a program.
- The list of models shows the model ID on Hugging Face that a download came from.
- Models that are too weak for agents cannot be chosen there.
- Models for pictures and videos can be chosen in the menu of the Chat, below those for text.
- The menu rates every model with colours: accuracy, speed in tok/s, possible sub-agents and RAM usage. It also says whether the model can use tools and skills.
- By itself, the app only chooses models that leave 5 GB of RAM free. You set the most sub-agents on the page for agents.
- Goals with several parts are split by the app itself, so that sub-agents really build them at the same time.
- The second look at a goal reads the finished files, and no longer rejects work that is right.
- New icons: Heroicons on computers and Material icons on phones.
- Choose the design for the computer in Settings, like a character in a game: neobrutalism, Y2K with chrome and gel buttons, soft purple or the terminal. Click the arrows or use the arrow keys.
- A look for every device: neobrutalism on computers, glass on iPhone and iPad, and the style of a Galaxy phone on Android. Built with Chakra UI, so that every page is consistent.
- Reading aloud pauses like a person, says files and signs in words, and says nothing twice.
- A question plays a sound when you are in another tab or program.
- "Yes", "no" and "done" also work in text or by voice. Critical actions need a click.
- A button copies a prompt, in the chat and in the history.
- Goals wait in line while the agents work, and start one after another.
- The speed of the model while it writes, with average, highest value and a curve. Settings takes a wish for more tokens per second.
- The app offers a QR code for your phone after the first request, and always in Settings. It signs the phone in, and a password is a choice.
- A cursor with a trail of its own in the dark, light and terminal theme, light that follows the mouse, and livelier greetings, trees and buttons.
  Settings turns the cursor effects off.

### Changed
- The quickest model with a large context is the default in Chat. Agents start with the one that did what was asked most often, in tests and on your computer.
- A kind of action stays allowed for the agents once you said yes three times.
- The menu for models says below each how it performs here. For agents, the most reliable comes first, with its results.
- Replacing a file counts as deleting it: it always asks with a warning.
- Agents take short breaks on long jobs, and models leave 25 percent of the graphics memory free.
- Agents browse about twice as fast: they do several steps at once and only read what changed on the page.
- Agents use Chrome, and no longer Edge.
- With a model that shares the RAM, the main agent works alone, because sub-agents could only take turns.
- Agents know which programs this computer has, and no longer try to use missing ones.
- Models that share the RAM, such as Qwen 4, start with a context of 64K instead of 128K, which is quicker. The slider still offers more.
- The terminal theme is in Settings now and covers the whole app.
- Settings and the other pages open like a sheet, their parts follow one after another, and buttons and fields light up under the mouse.
- The intro takes 3 seconds and only shows the logo.
- Colours are easier to read in every theme.
- On a phone in landscape, the menu scrolls, so the history can be reached.

### Fixed
- Agents that repeat the same step are stopped after a few times, and tell you or hand over to a more capable model.
- "Read aloud" in Agents speaks at once and follows every step, also on an iPhone with the silent switch on.
- The window for choosing a folder opens in front.
- Agents that write at the same time no longer make the app believe that a model is slow.
- The second look no longer rejects a right result because of the way there.

## 1.2.0 - 2026-12-25

### New
- Agents tab: a main agent with up to three sub-agents works on a goal until it is reached and checked, also while the page is closed. With its own
  history that can be renamed, permissions, undo points, a browser window for clicking and typing, and a log of every action.
  The main agent can also make pictures and videos. The tab says what the computer can do, and one question sets the permissions.
- Talk with the model: the microphone works in every message box, on phones too, and ends by itself after a pause. Answers can be read aloud by a female or a
  male voice, or by SAM, the robot voice from 1982.
- Chats and agents share a memory about you, which stays when chats are deleted. Settings shows and removes every note.
- Phones and other windows open what the computer is working on, and see answers grow.
- iPhones and iPads get a look of glass, an app icon and start screens in Apple's format, and the logo of the intro reacts to a finger.
- After an update, the app shows once what is new.
- Every section greets with one sentence about its use and examples to start with.
- Text, pictures and videos share one chat. The app works out which one a message asks for, loads the right model by itself, and asks if it is not sure.
- Pictures from reference pictures with FLUX.2 klein, and changes to the latest picture, such as "make it night".
- Before a picture, the app works out what the words mean, says it back, and asks if something important is open.
- The model search understands names, links and original models, and says why something cannot run here. Every model shows its speed on this computer.
- Downloads show the speed, the time left and a small animation, and end with a check against Hugging Face.
- Qwen 3.5 4B as the fast choice: about 95 tokens per second with a 128K context on an 8 GB card.
- With a model that fits on the graphics card, the main agent and three sub-agents write at the same time, about three times as much as one alone.
- Agents notice when they go in circles or repeat themselves, and end a round with their first report.
- Sub-agents can use a small model of their own on graphics cards with 12 GB or more.
- A warning when trading or money comes up. It blocks nothing.
- A hint to close other programs before a model starts, with the memory that is free.
- Remote access: a password, an optional code from an authenticator app, and named addresses for a private tunnel. Without a password, the app only
  answers on its own computer. `npm run password` and `npm run service` set up servers, and docs/SERVER.md has the steps.
- Docker: `docker compose up` runs the app on a server, reachable only through Tailscale, without an open port and without extra rights.
- The app opens in its own window, and a browser tab offers one click to get there. Its files are kept on the device and arrive packed, so it starts faster.
- Notifications with a soft sound when an action needs approval or the agents are done, also with the app closed.
- A link with a QR code opens the app on phones in the same Wi-Fi. It is off by default and always needs the password. The app offers it once.
- The app fits phones and can go on the home screen of iPhones and Android phones.
- Things that a computer cannot do are grey, with a red line and the reason.
- Download a model: Settings and the chat find quantized models on Hugging Face by a description, a name or a link, and say who
  quantized each one. Links lead to exact versions, are checked before use, and are remembered.
- Low-spec mode for weak laptops turns itself on. It offers three quick models with about 2 billion parameters, and draws lighter
  animations.
- Weak laptops start faster: the model gets shorter instructions and fewer tools at once, with your most used ones first.
- Small models get help with tools: a hint about the right one, shorter results, and no repeated calls.

### Changed
- Every model starts with the largest context that costs no speed. Before, small models could be three times slower than necessary.
- The video model comes ready-made as a GGUF file.
- The app has two sections, Chat and Agents. Pictures and videos are part of Chat. Settings are sorted into sections.
- What the model does is shown as a small tree, with sub-agents as branches. New text fades in, and changing between Chat and Agents has a soft movement.
- The page draws long answers with far less work, and animations keep an even pace on every screen.
- A spoken message is sent as soon as the recording ends.
- Only the computer that runs the app can start it, turn it off or change its desktop. Phones say when the computer is off, and open the app once it is back.
- No agent can read the app's own passwords and keys, and commands no longer see keys from the environment.
- Creating a new file with a command no longer asks like replacing one.
- The setup searches for models instead of using a fixed list. Qwen 4 and Inkling 2 Mini stay the first choices where they fit.
- Downloads check the free space first, also from Settings.
- The code follows the strictest ESLint rules for TypeScript, without the type `any`.

### Fixed
- The page no longer scrolls past the message box.
- Inkling 2 is found on Hugging Face again.
- Web pages open with the browser's own security sandbox, which was off before.
- The agents read the new page after a click, and no longer the one before, when the computer is busy.
- More private addresses are refused, such as the ones where rented servers keep their secrets.
- On Ubuntu 24.04, the app notices that commands cannot be closed off, and says so.
- A model that never finishes its preparation no longer keeps the app waiting for good.

## 1.1.0 - 2026-12-25

### New
- Messages can wait in a queue while the model works, also for other chats, and are answered one after another. Stop pauses the
  queue. If a picture comes first, the app switches back to the chat model by itself.
- Creating and editing files outside the chosen folder can be allowed for a set time, separately from the other actions.
  Replacing, deleting and protected places still ask every time.
- The terminal style has six animations made of text.
- The logo of the intro stays for five seconds, and its pieces fly off when the mouse touches them. Settings can play it again.

### Changed
- The button for the timed permission says "Ask again in 10 minutes", with the time from Settings.
- The terminal style is centered and as large as the normal style.

## 1.0.0 - 2026-12-25

The first version.

### Chat and agent
- Chats with AI models that run on your own computer. Qwen 4 is the default.
- Reads, writes and runs code in a folder you choose, and asks before every action. You can allow actions for a limited time.
- Critical actions, such as deleting files, always ask.
- Searches the web, opens links, and saves pages and pictures. Each feature can be turned off.
- Skills from GitHub, attachments, voice input, and a recycle bin for deleted chats.

### Pictures and video
- Makes pictures, and videos with or without sound. A video with sound can also be copied without it.

### Setup
- One-click setup for Windows and Linux: detects the computer, recommends a model, and downloads what is missing.
  macOS is included but not yet confirmed on a real Mac. Pictures and videos need Windows.
- Interrupted downloads go on where they stopped.
- Can be saved to the desktop. Closing that window turns everything off.

### Look
- Light and dark theme, a terminal style, and greetings with quiet animations.
