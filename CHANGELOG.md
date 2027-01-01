# Changelog

Versions follow [semantic versioning](https://semver.org): fixes raise the last number, new features the middle one, and changes that
need action from you the first one.

## 1.11.1 - 2027-01-01

### Fixed
- A model that was deleted outside the app is gone everywhere. Pictures and videos no longer go back to one whose files are missing, and it cannot be started any more right after it was deleted.
- If only some files of a picture or video model were deleted, the model list calls the rest "Leftover files" instead of showing a model that works. They can be deleted there.

## 1.11.0 - 2027-01-01

### New
- Pictures and videos that the app made open in full screen inside the app: point at it and use the button in its top right corner, or click the picture.

### Changed
- Chat and Agents have clearer starting actions. Model choices sit side by side on wider screens. Settings, statistics, setup, login and the recycle bin now share the selected look.

## 1.10.5 - 2026-12-31

### Fixed
- `npm start` works right after `git clone`. The first start installs the missing packages by itself.

## 1.10.4 - 2026-12-31

### Security
- A key that stands in a message more than once is hidden everywhere, not only where its name is.
- A model test only installs packages from npm by their names, only in the long coding session, and only in its own folder.
- A website can no longer stop the app with a robots.txt full of stars.
- node-forge and two other packages are updated because of known vulnerabilities.

### Fixed
- "Stop the test" ends the test of every model, not only of the one that is being tested, with all programs that it started.
- The long coding session only tests models that can work as agents on this computer, no longer changes the score of the small jobs, and counts only what the model wrote itself.
- A goal of your own about a Pac-Man clone is planned like any other, and not split like the test.
- A small job of a test counts as wrong again when the model asks without need.
- Low-spec mode no longer loads the model again for every message in a chat with a photo, and says that it does not look at pictures.
- In low-spec mode, picture and video models on the drive can be moved and deleted again.
- An attached file with a name that Windows keeps for devices, such as nul.txt, is saved.
- Numbers right below the next unit no longer say 1000K or 1024 KB.

### New
- Tests with random inputs for the rules that always have to hold.

## 1.10.3 - 2026-12-31

### Changed
- Model tests, statistics, analytics, their PDFs and the last used models only show models that are on this computer. The results of a deleted model are back when you download it again.
- Selected text has the colours of the colour scheme.

## 1.10.2 - 2026-12-31

### Changed
- The model menu opens at the model that is chosen, on computers and phones.

## 1.10.1 - 2026-12-30

### Fixed
- A model test that the end of the app interrupted does not go on by itself, and does not keep a chat.

## 1.10.0 - 2026-12-30

### New
- Analytics can download a PDF with bars for requests, tokens, model loads and the long coding session.
- The long coding session names the files of the Pac-Man app and hands the rules, the server and the page to sub-agents when the model can lead them.

## 1.9.3 - 2026-12-30

### Fixed
- A long coding session only counts as right when the project has a server, real unit tests that run, and passing tests. A test agent cannot leave the folder of the test.

## 1.9.2 - 2026-12-30

### Changed
- The long coding session tests every downloaded chat model. Agents in a test may install packages, and they go on when they ask for the user. The work of each model is kept so it can be checked.

## 1.9.1 - 2026-12-30

### Fixed
- Closing the app window no longer stops a model test or the long coding session of every model.

## 1.9.0 - 2026-12-30

### New
- Analytics has a long coding session: every model that can lead agents builds a Pac-Man web app. A PDF of the results can be downloaded. The app cannot send email.

## 1.8.1 - 2026-12-30

### Changed
- Low-spec mode hides models and settings that this computer cannot run, and keeps less prompt cache and fewer restore points.

## 1.8.0 - 2026-12-30

### New
- Neobrutalism, Y2K and the terminal each have their own cursor and trail. The colour scheme paints them.

## 1.7.0 - 2026-12-30

### New
- The only looks are neobrutalism, Y2K and the terminal, on every device. Soft purple, glass and the Galaxy look are gone.
- Colour schemes paint every part of the app, including the terminal. The Y2K gel and chrome follow the scheme.

## 1.6.0 - 2026-12-30

### New
- Settings has six colour schemes. Main Squeeze is the purple dark and light. Blush Letter uses the pink Color Hunt palette. Harbor Tide, Moss Grove and Copper Ember come from popular Color Hunt palettes. The last scheme is Pink Hour, a clear pink in dark and light. Each scheme still has dark and light, and the colours change at once, also on the Y2K, neobrutalism and phone looks.
- The side list calls chats threads, and the splash says that it is opening them.

## 1.5.9 - 2026-12-30

### Changed
- "Text", "Pictures" and "Videos" in the menu of the models are much larger.
- The next picture in a chat starts from the one before, on every picture model. Settings can turn that off.
- When Qwen 4 shares the RAM, each chat is saved and restored by name, so switching chats does not read the whole conversation again.
- Snow on the start screen breaks into little pieces when it comes close to a model card, and those pieces fade and leave the screen.

### Fixed
- If you pick a model for pictures or videos in the menu, it now gets every description. Without words such as "make a picture", the app sometimes switched to a text model by itself.
- The last conversation of Qwen 4 comes back after a restart when the save matches the way the conversation is stored now. An older save is tried only if that file is still there.
- A new chat can reuse the instructions that were prepared at the start, because lean mode keeps the restore point those instructions leave behind.
- The list of models does not read every model file again every few seconds.
- A picture model that is a full Stable Diffusion XL checkpoint can be found and downloaded from Hugging Face, also when it is not a Diffusers pipeline or a GGUF file. If a quantized file of it exists, that one is taken.

## 1.5.8 - 2026-12-30

### Changed
- Models on a hard disk only use the graphics card, the RAM and the processor. The app loads them completely at the start and reads nothing from the drive while they work. If a model does not fit into the memory, it does not start, and the app says why. This also counts for pictures and videos.
- Models on an SSD work as before: the graphics card first, then the RAM with the processor, and only the rest stays on the SSD.

## 1.5.7 - 2026-12-30

### New
- The app knows on Windows which drives are SSDs. The model list shows it for every model, and a hint next to its title explains why an SSD is best. Moving a model to a hard disk warns you first.

## 1.5.6 - 2026-12-30

### Changed
- The model list in Settings only shows each model, what it is used for, its size and its drive. The folders that the app reads are now under "Models folder".
- Models that can use tools are listed for "Chat and Agents", because both use the same models.

### Fixed
- The buttons "Move" and "Delete" in the model list were pushed out of view by long folder names. They are always visible again, on computers and phones.

## 1.5.5 - 2026-12-30

### New
- When you try a voice, the app says that the voice model is loading or that the voice is being prepared, until you hear it.

### Fixed
- The app no longer stands still for one or two seconds while the voice model loads.

## 1.5.4 - 2026-12-29

### Fixed
- Settings no longer offers to install the app if it is already open in its own window.

## 1.5.3 - 2026-12-29

### Changed
- The titles and descriptions in the menu of the models are larger and easier to read, on computers and phones.

## 1.5.2 - 2026-12-29

### New
- Settings, under Models, has a choice for the eyes: the model that looks at photos for models that cannot see. It says when a choice is slow.
- Before a video, you can pick any video model that you downloaded, not only the two of the app.

### Changed
- The best model that can see looks at photos, no longer always the smallest. Models that fit on the graphics card come first.
- If a model cannot be picked next to a photo, the question says which one and why.

## 1.5.1 - 2026-12-29

### New
- FLUX.2 klein can be picked in the menu of the chat, next to the other models for pictures.
- Photo mode has the sound of a camera shutter. It is quiet if you turned sounds off in Settings.

### Changed
- The orange flash when photo mode starts is gone. The mode only shows when you pick a picture or video model yourself.
- Short numbers such as 10k or $2.5m reach every model with their full value, in Chat and in Agents.

### Fixed
- On iPhones and iPads, the menu with the models lay behind the page and shone through it.

## 1.5.0 - 2026-12-29

### New
- With more than one picture model, the app asks before every picture which of them to use. Tick several, and each one goes on with the picture of the one before. Settings → Chat turns the question off.
- Every picture and video says which models made it.
- Chats and goals are grouped by date, and show when they last changed. The end of each says the day and time as well.
- The groups open and close like folders, with the arrow next to their name.
- Pin chats and goals. They stay on top in a group of their own.
- If the app or the computer closes in the middle of the work, the agents go on by themselves at the next start. If that happens twice within 10 minutes, they wait for you. Settings → Agents turns it off.

### Changed
- With "Limit power usage" on, large models now leave 1 GB of graphics memory free instead of a fifth of the card.
- The switch "Two models work together" is gone. The new question does more.

- The app itself is much lighter: with hundreds of chats, an open page needs a third of the processor time of before, the start page shows in half the time, and the app no longer pauses for a moment every two seconds. On weak computers, long chats open three times faster, and typing costs half as much.
- Agents finish no Node.js project without unit tests any more, and show the proof for every part of the goal.
- Answers in the chat are done much sooner after a small step, such as reading a file, because the model only checks its work again when there is something to check.
- The chat shows its steps for maths and claims, and checks the result in a second way. After it changed a project, the app runs its unit tests and says what came out.
- The app clicks the button for the dark mode of a finished page itself, and notices entries that fall on a page for rising ones.
- Agents make sure that a plain "npm install" works in what they built, also for somebody else.
- When six test runs or builds in a row fail, agents stop patching and write that part new in a simpler way. If that does not help either, another model takes over.
- Agents know more stacks: MongoDB with Express, Next.js, Prisma with SQLite, daisyUI and Headless UI. Each setup was tried before.
- After a long conversation was compressed, agents keep the first and the latest request in full, and the compression itself is shorter.

### Fixed
- A photo in the chat broke off the answer if the model cannot see, such as Qwen 4. Now another of your models looks at it and says what is on it.
- After a picture model was chosen once, "Make a video" still made a picture.
- Models that just fit on the graphics card, such as Qwen 3.5 9B, were partly left on the processor. On an RTX 3070 it now writes 70 instead of 27 tokens per second, and more than 1 GB of the card stays free.
- After a crash or on a slow drive, the changes of agents could no longer be undone.
- Tests of a project that pass but never end no longer hold up the agents for ten minutes. They are noticed within a minute, corrected, and cleaned up after the work.
- A program with a function called "shutdown" was taken for one that turns off the computer.
- Agents asked which folder to go to when a goal only spoke of a folder of the program, such as "in the data folder".
- The names next to tick boxes were squeezed and lay on top of each other.
- Downloading a model that does not exist said "HTTP 401". Now it says what is wrong.

## 1.4.1 - 2026-12-29

### Fixed
- A picture or video with a colon in its description, such as "Make a picture: a witch", lost a part of the description, because the app took it for a path.
- Pictures were several times slower when the app does not rewrite descriptions, because its small helper model stayed on the graphics card.

## 1.4.0 - 2026-12-29

### New
- New section **Analytics** in Settings, with interactive graphs about models, answer times, tokens, compressed conversations and the load of the computer.
- **Best for this computer** in Settings → Models recommends models by accuracy and speed. It replaces the setting for a wished speed.
- New switch **Limit power usage** in Settings → Models. Off, the app may use nearly the whole computer, and still leaves 3 GB of RAM for a browser.
- Qwen 4 keeps more of its most used parts on the graphics card, and may use 80% of it instead of 75%. With 25 GB of RAM free, it writes code with about 48 tokens per second, and 56 at full power.

### Changed
- The setting for a wished speed is gone. The recommendation takes its place.
- The app itself can never be stopped by a command of an agent, and a no counts for the action, not for its words.

### Fixed
- A web server that agents build could start on the port of the app, because it got the app's settings.
- On Linux and macOS, agents went to a folder that was named with its whole path, but forgot the rest of the request.
- Sub-agents that wait for RAM now start in the order in which they were asked for.
- The app notices that a model is already in a folder, also if the folder is written in another way, such as through a link.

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
- A voice that tells when the chat changes to photos or videos.
- Attach files and folders in Agents too. The app looks at pictures for them.
- Weak computers answer much sooner. Measured with 4 cores and no graphics card: the first word of a new chat after 2 instead of 8 seconds, and the first start of a model in 1 minute instead of almost 2.
- Fixed: agents on a weak computer could start loading a model that is far too large for it.
- The next message in a chat with Qwen 4 starts after about 2 seconds instead of up to 26. The app lost the open chat whenever it asked the model something small in between, such as the question at the end of an answer.
- Ports and folders can be set in a `.env` file. The app only takes its own settings from it, and no key from the environment reaches an engine or a command.
- Qwen 4 is faster and steadier next to an open browser, and reads new text up to five times faster, with 5 GB of RAM still free. The app now looks at the free RAM and spreads the model over the graphics card, the RAM and the SSD so that nothing has to be fetched while it answers. If other programs take more RAM later, it makes room by itself between two answers.
- While a critical question is open, all agents wait, also the sub-agents, for as long as you need. After a no, the same action is not tried or asked again until you write something new. Agents that keep asking stop and wait for you.
- Agents that repeat steps, or fail at the same thing four times, stop. Another accurate model then goes on with a fresh start and a short hand-over, and after three models the app asks you. The chat stops a model that repeats itself, too.
- Agents know which graphs are on a page. Before, one looked for a fault that was not there until it went in circles, because the list of a page only has texts.
- The page check of the app also finds names that are cut off, and the second look reads what a visitor sees, such as a falling stock in a list of rising ones.
- No engine gets more than three quarters of the processor any more, also on weak computers with two or four threads.
- Agents correct the cause of a wrong value and do not hide it. If a second look finds something new after the last finding is solved, they go on by themselves.
- **Continue** in the chat: after a stop, an error or a closed app, the answer goes on where it ended. Answers are saved while they are written, so a crash of the computer no longer costs them.
- After a crash or a closed app, the start pages of Chat and Agents offer to continue what was interrupted.
- "Test" in the list of models gives a model eight small jobs in Chat and Agents and shows how many it got right, so you know what to trust it with.
- Keys and passwords in your messages stay out of the chat and are never saved. The model only knows a name such as `$KEY_1`, and every command that needs the key asks you first.
- Agents stop their own test server without asking. Any other program still always asks, and the app itself can never be stopped by a command.
- A model that takes over knows which files are finished already.
- Models on the graphics card keep less in RAM when other programs need it.
- Model statistics in the settings: how often agents reached their goals with each model on this computer, coding on its own, and how long it took. They are kept in a small database and stay when you delete a model.
- When a large model makes room for other programs in the middle of some work, it goes on at once. Before, it read the whole conversation again, which took up to 3 minutes.
- Models that only just fit on the graphics card leave a quarter of it free, and still write as fast as before in a chat.
- A model that gets on with a large job keeps it. Before, a stronger one always took over after ten minutes.
- A model that fills a file with the same few signs is stopped after a moment and no longer after minutes.
- Agents with small models remember twice as much, so they no longer read the same files again and again. After a summary of older messages, they also get back what the app knows about the task.
- Fixed: tags of web pages in a search, and a setting of `curl`, were shown as critical.
- The app now needs Node.js 22.13 or later, because the database comes with it. Node.js 20 no longer gets security updates.
- Agents no longer end a long job for a question that your goal already answers. If they do need you, you see the question itself.
- Fixed: the know-how about stock prices did not say that a value is the change of a whole month, so agents showed it as the change of today.
- Fixed: three harmless kinds of commands were shown as critical, such as formatting an answer with `python -m json.tool`, or reading it with one line of Python.
- Before agents finish, the app runs the tests of the project three times itself, and sends them back if a test only passes sometimes or only looks for words in the code.
- The RAM limit for very large models keeps a small reserve, so that the free RAM no longer drops to the limit itself.
- Weak computers have instructions of their own, and no longer show anything that they cannot run. Without a model that can lead an agent, there is no Agents section.
- The app always answers in English for now. Some models changed the language by themselves.
- "Download Qwen3.5 9B" now always works, in Chat and Agents, for text, picture and video models. The app says whether it fits and how much RAM stays free before you decide.
- Chat and Agents each have their own moving sign while they work.
- A new voice, Kokoro, that sounds like a person. The settings let you choose between it and the lighter Kitten.
- Qwen 4 writes about 10% faster within the same limits, and the app says when little free RAM slows it down.
- Two picture models can work together: one that you downloaded begins, and Z-Image Turbo finishes the picture.
- Permission questions have "What does this do?", and you can also just ask. The app explains the command at once, and the question stays open. Before, the agent seemed to be stuck.
- Ask for another voice in Chat or Agents and choose it right there. One switch in the settings turns spoken answers on for both.
- "Try it" in the voice settings always speaks, and says something else each time. Before, it stayed silent from the second click on.
- Settings have sliding switches.
- All animations rest while a model is loaded that takes nearly all RAM, such as Qwen 4, so that it gets the whole computer.
- The app now starts in your Documents folder, and "Choose folder" opens there. The Files button and its list are gone.
- Agents that meet the same error again now look for its cause step by step.
- Qwen 4 is now the default for agents where the computer has room for it, because it was the only model that finished a whole project in our test.
- Agents know how to use React with Tailwind and shadcn/ui, what makes an app good, and that a rewrite has to behave like the original.
- After a coding session, agents explain what they built and why, and write a README with a screenshot of the app.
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
- Qwen 4 starts with a context of 112K on an 8 GB card. It stores the conversation in half the space, so it writes as fast as with 64K before. Other models
  that share the RAM start with 64K. The slider still offers more.
- The computer stays quick while a model works: the engines give way to other programs, and long chats take up to 2 GB less RAM.
- Moving pictures behind the text stand still while a model works or another program is in front.
- Weak computers do less for the page: it is updated less often, and has no glow and no frosted glass.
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
