# Spec

What the owner asked for, in the order it was asked. Later items override earlier ones.

1. A Node.js app in TypeScript, with a folder structure that is standard practice for Node.js apps.
2. Runs Unsloth's quantized Qwen 4 locally with llama.cpp, optimized for an RTX 3070 (8 GB) and 32 GB of DDR4.
3. A locally built harness that uses the Claude Agent SDK.
4. Caching that saves context window, context compression, and a context window sized for this hardware.
5. The user can pick a folder. The model can browse it and read and write files in it.
6. The model can fetch web pages and scrape websites.
7. When scraping, the app asks which drive to save to. The model can then search that drive's saved content,
   and the most frequently used content is cached.
8. The `mattpocock-skills@claude-plugins-official` plugin is installed in the project.
9. Work is committed with git and pushed to a GitHub repo named "local ai qwen harness".
   The model lives in the project folder but is ignored by git.
10. The interface is a chat window that looks similar to the Jan app. It opens directly on the chat with a
    "Welcome" message, with no opening scene.
11. The model can see files the user uploads.
12. ESLint with generally used TypeScript and Node.js rules.
13. `npm start` runs the app.
14. Features are tested in the running app, with visuals.
15. Settings has a context size slider that goes close to the largest usable size. Larger contexts are compressed more,
    without hurting the model's quality.
16. Before using a tool, the model says what it is about to do.
17. The harness is free to run. The only cost is this computer's own resources.
18. The model can search the web. When scraping, the app asks whether to save text, snapshots, video or a mix,
    to save storage.
19. A model picker is shown at startup. If Qwen 4 is too slow for the owner, another model can be used.
    The model has to be good at coding.
20. Qwen 4 is tuned first, to run as fast as this computer allows without losing quality.
21. Caching and lazy loading are used wherever they help.
22. Guardrails: the app asks before anything critical to the computer or its files, such as deleting a file.
23. The model can find a picture on the web and save it.
24. Features that need MCP tools share the one MCP server built into the app.
25. The icon is pixel art that says "Local AI Agent". The app has a purple dark look.
26. The app works in Firefox and Chrome and uses their recent features where they improve it.
27. The app runs on HTTPS only if browsers show no warning for it. Otherwise it runs on HTTP.
28. The model can search with DuckDuckGo, including Reddit posts. It gives links for Google and Yandex searches.
29. If the web would improve an answer, the app asks to use it. Item 48 replaces the earlier rule that one yes lasted for good.
30. If the user says they do not want a feature, it is turned off. If a later message calls for it, the app asks whether
    to turn it back on.
31. A microphone button in the chat turns speech into text with Whisper, running locally.
32. Settings has a microphone choice with a live level test, for example for a USB microphone.
33. What was heard through the microphone button is kept as text in a JSON file, to check that the feature works.
34. Settings only offers to turn off a feature for speed if it measurably slows Qwen 4 down.
35. One yes can cover every feature for a set time, after which the app asks again. The time starts at 10 minutes and goes
    up to 24 hours. It can be turned off in Settings, and then every action asks. Critical actions (item 22) always ask.
    This is a permanent rule: no setting may turn it off.
36. Deleted chats go to a recycle bin that clears after 48 hours. The model can look things up in earlier chats, including
    recycled ones, when that helps with an answer.
37. Hovering over the recycle bin shows how much space it takes. Right-clicking it offers to empty it.
38. The project is named "Local AI Agent". This replaces the name in item 9.
39. Speed must not cost answer quality, and must leave enough memory free that the computer stays stable.
40. An animation like Claude Code's (a few circles that change their motion every few seconds, a changing word,
    and the time spent) shows that a model is loading or working.
41. Pressing Enter while recording ends the recording, turns it into text and sends it.
42. Settings shows the models folder and opens it in File Explorer. Models dropped there appear in the list.
43. The user can ask the model to find and download another model. The app asks before downloading and verifies the file.
44. The model can suggest models that can use tools and run on this computer (graphics memory, RAM, processor), say how fast
    they should be, and let the user pick one to download. For pictures and videos the app has its own models (item 49).
45. The sidebar shows processor use next to graphics memory and RAM.
46. Models can be deleted in Settings or by asking the model. Both always ask first, whatever the timed permission says.
47. Settings lists the last used models that are still on the computer.
48. Permission is asked for every action the harness can do, including reading and searching. Only the timed permission
    (item 35) skips questions for a while, and the user can turn that option off.
49. The app can switch between engines (chat, images, video). It turns off the engine that is no longer wanted, remembers
    its model and settings, and restores them when the user switches back.
50. Pictures and videos are made in the same chat window, with stable-diffusion.cpp. The app says that it has to switch
    engines, shows a loading animation, and says when the model is ready.
51. Videos are 3 to 5 seconds long. For every video the app asks whether to add sound. It can also save the same video
    with and without sound.
52. Settings has a light theme: off-white with purple accents. Settings also has six colour schemes. Main Squeeze is that purple in dark and light. The others are Blush Letter, Harbor Tide, Moss Grove, Copper Ember and Pink Hour. Pink Hour is pink, not purple. Each scheme still has dark and light. The scheme paints every part of the app, in neobrutalism, Y2K and the terminal, including the cursor and the trail.
53. If Unsloth has a quantized version of a model, that version comes first in searches, suggestions and downloads.
54. A search asks DuckDuckGo, Wikipedia and Reddit (through DuckDuckGo) at the same time, compares the top 3 of each, and
    shows the pages it found as cards with the engine's logo. Google, Bing and Yandex do not allow
    programs to search, so the first search asks whether to show links that open it there. Settings can change the answer.
55. New pictures and videos show in the chat without extra compression. The app asks whether to save each one. A right click
    on it offers to save or download it, also after answering no.
56. Settings has a "Model list" with every installed model, its use, its size and the drive it is on.
57. The README lists every program, engine and model to download on a new computer.
58. The app can be installed as a web app. It offers this the first time it is opened. Browsers require one click.
59. Settings can save the app to the desktop. The shortcut starts it without a terminal.
60. While the app is off, the installed app shows a "Start the harness" button that starts it and loads the last model.
    The button never shows while the app is running.
61. A welcome animation plays the very first time the app is opened, and not after that.
62. The welcome screen follows the time of day. On holidays it has its own greeting and a light background animation,
    which Settings can turn off.
63. Skills can be added by pasting a GitHub link. Each skill, and skills as a whole, can be turned on and off.
64. Qwen 4 uses the settings that measured fastest on this computer without losing quality. The default context size is the
    best balance of speed and room for long coding sessions.
65. The context slider explains what a size costs in speed (as a percentage) and what it gives in memory.
66. The sidebar shows how full the context is, next to the GPU memory. When it is full, the model keeps a summary, the user's
    own messages, the files it changed and its latest commands, and it can look up the rest of the chat. This may not
    noticeably slow the computer down.
67. Every model in the model list can be deleted or moved to another drive. The original is deleted only after the copy has
    been checked.
68. `npm start` opens the app in the browser.
69. `.gitignore` covers engines, models and other files that are too big for GitHub.
70. The README explains the models, what the app can and cannot do, and how each feature works, with small compressed pictures.
71. Music and sounds get their own model, which only runs when it is needed. For a video with music, the app uses the most
    efficient order that the hardware allows. Waits for the owner's choice of model.
72. Closing the installed app's window with X also stops the local server and the model.
73. After cloning the repository, the app offers to download what Git does not hold (engines and models) with one click.
    It reads the computer's hardware, remembers it, and recommends models from Hugging Face that fit. If models are already
    installed, it does not ask for one.
74. Animations use three.js. They run at 60 fps by default, never faster than the monitor, and Settings can change it. If the
    computer cannot keep up, the app offers 30 fps.
75. The greeting mentions the time and the day.
76. The models are the best ones for the app's purposes that this computer can run well. Each chat model has the largest
    context size that does not make it slow.
77. If a message contains a link, the model opens it and the chat shows a screenshot of the page. Pages that build themselves with
    scripts are read in a real browser. If the content has to be kept, the app asks whether to save text, snapshots, video
    or a mix (item 18).
78. Chat models are chosen for coding first, including small ones, and otherwise only for finance. Suggestions and the
    first setup follow this. Models for pictures, video and voice belong to their own features.
79. Qwen 4 is the default model. The first setup preselects it, unless the computer cannot run it.
    Then Inkling 2 Mini is preselected. If both fit, the user picks one of them. A weak computer gets small
    models instead (item 96), and is told what to expect.
80. After the first answer, the app asks once whether to save it to the desktop. The README starts with how
    the app works, step by step, with pictures and GIFs.
81. The setup works on Windows, Linux and macOS. It detects the system and the hardware, downloads the matching engine, links to
    the official instructions where there is no ready-made download, and then opens the chat with the new model by itself.
82. The first time everything is installed, the splash screen plays, then the greeting. Without a holiday, one of ten quiet
    animations plays, and the next one comes after ten minutes of use.
83. The desktop shortcut starts the app, or opens a window if it already runs. Closing the window with X turns everything off, also
    when a browser tab is open. Only a running download finishes first.
84. Everything except downloads and web features works without the internet. Web features say that they need a connection.
85. After a video with sound, a button makes the same video without sound.
86. If a prompt for a picture or video seems 18+ or mature, the app asks whether to blur the preview until a click. Sexual content
    with anyone who may be under 18, or with real people, is never made.
87. The chat can look like a classic terminal. A button above the chat and a setting turn this on and off. Everything stays
    centered and as large as in the normal style. The start screen has six animations made of text, also on holidays.
88. An interrupted download goes on where it stopped.
89. If other programs use much of the RAM, the app reads the model ahead so that the first answer is not slow, and shows a note.
90. The button for the timed permission says "Ask again in 10 minutes", with the time from Settings.
91. New files and small edits outside the chosen folder can be allowed for the same time, with a button of their own. Replacing,
    deleting, and protected places still ask every time (item 35).
92. While the model works, more messages can be sent, also in other chats. They wait in a queue and are answered one after another,
    so that the model keeps working. A stop or an error pauses the queue. Each message can be removed.
93. The intro shows only the logo, for 3 seconds. Parts that the mouse touches fly off the screen. Settings can play it again.
94. Models to download are searched live on Hugging Face. Anyone who quantizes models counts, and Unsloth's versions come first.
    The app and the chat model find models by a description, and always say which person or group quantized them.
95. Download links are kept in a file. Each leads to one exact version, and is checked for size and fingerprint before use.
96. Low-spec mode turns itself on for weak computers, such as a laptop with an AMD Ryzen APU and 7 GB of RAM. The setup offers three
    quick models with about 2 billion parameters that can use tools, never 4 or more. The most used tools come first, animations
    are lighter, and tools that such a computer cannot run are off.
97. ESLint uses its strictest TypeScript rules. The type `any` is not used anywhere.

## Agents, servers and phones (1.2)

98. The Agents tab has one main agent and sub-agents. The app decides by the computer how many sub-agents work at once.
99. The agents work continuously toward a goal. They stop when it is reached and checked, when only the user can help, or at the limit of rounds.
100. At the first visit, the tab asks one question: may everyday actions run without asking? Settings has the details, where each kind of action can ask, be
     allowed for good, or be off. When they ask, one answer can cover a kind of action until the work ends. Critical actions always ask, and no setting
     can change that.
101. The tab explains itself and shows examples of what it can do. Its history can be renamed.
102. Only the main agent uses a browser. It clicks and types. The user does every login.
103. Agents may work with trading APIs if the user asks for it. The app warns about the risks once per chat and blocks nothing.
104. The app can be reached from other devices through a private tunnel, only with a password. It starts with npm install and npm start like on localhost.
105. Text from websites can never give agents tasks. If a page seems to try, every action asks.
106. Notifications with a short, soft sound tell the user when an action needs approval. They work in the background and on phones.
107. The app fits phones, iPhone 11 with Safari first, then Android from the size of a Samsung Galaxy A, and can be put on the home screen.
108. What does not work on a weak computer is grey. With the mouse on it, a red line and a short reason appear.
109. The app has two sections, Chat and Agents. Pictures and videos are inside Chat. At the first visit, Agents says what this computer can and cannot do.
110. From the second visit on, the usual greeting appears with one sentence about the use and examples. Chat, Images and Video have the same.
111. The number of sub-agents is chosen for speed without losing quality: they use the same model as the main agent.
112. The main agent can make pictures and videos for a goal on computers that can run those models.
113. Weak computers get one main agent without sub-agents, browser or pictures.
114. After an update, a window shows once what changed.
115. On a phone, the greeting names the device, and the app offers to go on its home screen. The page is tested with the engine of Safari 17.4.
116. The microphone is in every message box, for built-in and USB microphones and for phones. A recording ends with a click, Enter, or five seconds of silence, and is
     sent by itself, or queued while the model works.
117. Answers to spoken messages can be read aloud by a small voice model: female by default, male, or SAM. The app offers this after the first spoken message, and
     shows the voices in the chat when the user asks for another one.
118. Settings are sorted into General, Chat, Agents, Voice, Models, and Phone and remote. What a computer cannot do is grey there as well.
119. Chats and agents share a memory of at most 5 MB, which stays when the recycle bin is emptied. The bin holds both kinds and only suggests emptying from 1 MB on.
120. The page uses React, with `memo` for everything that is already written. ESLint also checks the rules of React, its hooks, and accessibility.
121. Animations run at 60 pictures per second in an even rhythm, and at 30 on weak computers.
122. Changing between Chat and Agents has one movement with eight subtle variants. The browser runs it on the graphics card, without a package.
123. Actions are shown as a tree: what was done, and below it what came out. Sub-agents are branches of the main agent. New text fades in softly.
124. iPhones and iPads get an icon and start screens in Apple's format. The intro reacts to swiping. The look is the same as on a computer.
125. All devices show the same chats and missions. The first look on a device goes to what is happening right now.
126. The app funnels to its own window: a start from the terminal opens it, and a tab on this computer offers it. Files with a fingerprint in the name are kept for good.
127. Only the computer that runs the app can start it, turn it off and change its desktop. The server enforces this. A phone only waits for the computer.
128. Every browser that opens websites runs with its security sandbox. If that is not possible, no browser is used.
129. Docker runs without root, open ports, extra rights and a browser, and is only reachable through Tailscale.
130. The README starts with the version and what is new, then explains the app, how to install and use it, and the server options.
131. Models are only searched and downloaded on Hugging Face, by name, link or description. A search without a result says why. "Fast" means at least 80 tokens per second.
132. Every model starts with the largest context that keeps it fully on the graphics card, at most 128K. Models that share RAM start with 64K, and Qwen 4 with 112K on an 8 GB card.
133. Text, pictures and videos share one chat. A running chat model decides by itself, otherwise a small reader does, and the user is asked if it is unclear.
134. Before a picture the app asks for reference pictures, works out the meaning of the words, and asks about important gaps. Settings can turn both off.
135. The question about blurring suggestive pictures comes once and is saved. Content with minors or real people is never made.
136. Actions in the chat ask with a timer of 10 minutes by default. Agents ask once for general actions. Critical actions always ask.
137. Before a model starts, the app says how much memory is free and suggests closing other programs. It never closes them.
138. The default model is the most capable one with at least 50 tokens per second and a large context, or else one with at least 40 and 64K. The user's own choice always comes first.
139. Every installed model shows its speed, its drawback, and which one is best for speed. Models that are too slow are marked before a download.
140. Models on the graphics card serve four agents at once and keep conversations in free RAM. Models that share RAM serve one at a time.
141. No agent may repeat the same calls or text without end. Ideas for this come from Hermes Agent (MIT licence), without its code.
142. Phones on the same Wi-Fi open the app with a link and a QR code. It is off by default, only the computer itself can turn it on, it needs the QR code or a password, and it only listens on the address of the home network. On a network that is not marked as private it stays closed until the user allows it. The app never changes the firewall.
143. The app offers its use on a phone once, in a small window after the first request, and always has it in Settings.
144. The main agent leads its sub-agents: it hands out several jobs from one prompt, goes on itself, sees how far they are, corrects and stops them.
145. Sub-agents work at the same time and know of each other. Every file belongs to one of them, and nobody else in the team can change it.
146. Goals that are added while the agents work wait in line. Each gets a main agent and sub-agents of its own. "Stop" lets nothing else start.
147. Chat and Agents show the live speed in tokens per second. The user can wish for a speed, and the app offers an installed model or a download.
148. Agents control Chrome by default. Edge is only used by the tests. Human checks and logins are done by the user, who says when the agents go on. Protection against controlled browsers is never bypassed.
149. The terminal theme is a setting for the whole app.
150. Cursor and animations differ in the dark, light and terminal theme, draw nothing while the mouse rests, and can be turned off. All text has a contrast of at least 4.5.
151. The first use on a phone asks whether there should be a password. Without one, the QR code signs in, once and for a few minutes. Nobody else on the Wi-Fi gets in.
152. Sub-agents only exist where they really work at the same time: up to 5, by default 2, with a model that fits on the graphics card. Otherwise the main agent works alone.
153. The app picks the model of the agents. When it gets stuck, a more reliable installed one goes on, once per goal. The model of the chat stays the user's.
154. One prompt is enough. The main agent hands out independent parts by itself, and the app shows, explains and reads aloud what the team does.
155. The user can write or say something at any time. After a goal is reached, the agents suggest how to go on and wait for the next prompt.
156. Chat and Agents use the same skills from GitHub. Every skill belongs to text, pictures or video, and is only used with such a model.
157. Memory is shared by Chat and Agents. Earlier work is only added by itself if it clearly belongs to the prompt and makes the answer quicker.
158. The speed in tokens per second is shown in Chat and Agents, with details on a click.
159. Lists with live numbers and coins are shown with graphs. The app gives no advice to buy or sell.
160. The default in Chat is the quickest model that remembers long chats. The default of the agents is the most reliable one, by results from tests and from goals on this computer, also if it has no sub-agents. The user can always switch.
161. Every model in the menu says how it performs on this computer. For agents, the most reliable come first, and those without sub-agents say that the main agent works alone.
162. Agents work at most about 75 percent of the time on long jobs, and models that fit on the graphics card use at most 75 percent of its memory by default. Larger ones also need more of it.
163. The app helps the agents where small models fail: it hands logins to the user, calculates changes, collects data from pages, and says which programs exist.
164. Replacing a file is like deleting it: it always asks, with a warning, and no setting turns that off. Only files that the agents made during the same work are free.
165. Every prompt can be copied, in the chat and in the history.
166. Every request ends with an answer. The main agent first says what it understood and where it works, answers at once when the user says something meanwhile, and ends with the result, the files and their folder. Then it asks for the next request in words that fit, and waits. This goes on for as long as the user likes.
167. If a goal names a folder, the app goes there at once and proves it with what is in it. "Go to the coding folder" is a whole request. It only asks if several folders have the name, or if a model picked a folder that the user did not name.
168. Agents that repeat themselves or give no sign of life are stopped and get a hint. If that does not help, a more reliable model goes on, or they ask the user.
169. "Read aloud" answers at once and follows what the team does, also on an iPhone with the silent switch on.
170. A kind of action asks at first use. After three yeses it stays allowed for good, until the user changes it in Settings. Critical actions never do.
171. A critical action shows a warning in a window of its own above the question, in a soft warning colour and with a small animation. It says what could happen. "Read aloud" reads it.
172. If a question is open while the user is in another tab or program, a sound plays, also without notifications. It can be turned off.
173. Questions can be answered with a click, in text or by voice. Critical ones need a click for yes. While the user does something in the browser, all agents wait.
174. Chat and Agents work out what the user wants from unclear prompts, with typos, wrongly heard words and references to earlier messages. The model that answers does this itself, because a small extra one would understand less. If it was not obvious, it says how it understood it. The agents say it first and keep to it in every round.
175. Sub-agents may use tabs of the same browser window, for example to follow one list each. Logins stay with the user. This extends item 102.
176. Chat and Agents are an endless conversation. The model answers as well as it can, looks whether something is still missing and does it by itself, and then leads on to the next request in its own words. Fixed sentences are only used if no model runs. The app supplies checked facts, such as what is in a folder.
177. The app always knows in which phase the model is: loading, answering, checking, waiting for the user, finished or stopped. Chat and Agents show it above the message box, each in its own words. The guardrails of both sections stay as they are.
178. While reading aloud is on, phones and tablets show a small hint that silent mode can mute it. It sits on the message box, blocks nothing, can be dragged with a finger, and never comes back on this device once it was closed. The app knows whether it is an iPhone, an iPad or Android and says what to do there. Pages cannot see the switch itself.
179. "Read aloud" sounds like a person: pauses between sentences, files, paths and signs in words, and nothing that repeats is said twice. A question interrupts it, and the answer ends the reading of the question.
180. The look is neobrutalism, Y2K or the terminal, on every device. The colour scheme paints every part of those looks, in dark and light.
181. Buttons, fields, selections, tick boxes and windows are shared building blocks made with Chakra UI, in `src/client/ui`. Pages use only these.
182. The README starts with the new features, then says how the app works, and then how to use it on a computer or a server. It has a very small section about the design, and is reworked after larger changes.
183. The memory holds rules besides facts. Rules always apply, in Chat and for all agents, are part of the instructions of the model, and outlast long conversations. Some are only for the project in one folder. The larger the context, the more of them are read, up to about 3 percent of it. The user adds them in Settings or by saying so, sees them all and can remove each.
184. The app reaches at least 90 of 100 in every category of Lighthouse on computers and phones, and passes the checks of axe for WCAG 2.2 AA in every look. What is not needed at once loads later, so that the page is quick on weak hardware.
185. Phones and tablets do not offer the QR code for phones, because they are one. Windows above the page never fill the whole width, and are easy to read and to tap.
186. Pages such as Settings open and close with a short movement, and their parts follow one after another. Buttons, fields and the message box light up under the mouse. All of it only moves what the graphics card does alone, and stops for people who prefer less motion.
187. The user chooses the design in Settings from a menu like in a game: neobrutalism, which is the default, Y2K or the terminal. A large preview stands in the middle, with an arrow button on each side. The buttons, the arrow keys and the dots turn it, and an arrow key presses its button on the screen. The whole app changes at once, and the choice is kept, on computers and on phones.
188. The menu of the Chat has the models for text first, and then those for pictures and for videos. A picture or video model that the user picks takes every message as a wish for it, unless the message plainly wants words. Text stays the main thing of the Chat.
189. Every model for text shows how accurate it is, in words and with a colour: green from 95 percent, yellow from 80, red below, and grey with fewer than 8 jobs. The numbers come from the same small jobs for every model, checked by a script and not by a model, and from goals on this computer. The app never claims more than it has tested.
190. Agents only use models that can use tools and read skills. Other models say in the menu that they only talk.
191. The app looks whether a goal has parts that do not need each other. If so, sub-agents build them at the same time, each with files of its own, and the main agent checks everything. It does not depend on the model to think of this.
192. The second look sees the present content of the files that were changed, without files that may hold passwords.
193. For pictures and videos, one main agent works alone, because these models leave no room for others.
194. On computers, buttons are square with a few corners that are rounded by chance. The arrows of the design menu are chrome buttons with an arrow of pixels.
195. Icons are Heroicons on computers and Google's Material icons on phones and tablets. They are part of the app, and no page loads them from elsewhere.
196. Agents cannot finish with code that nobody has run. The app sends them back once, to run it with the examples from the goal and with unusual input. The same happens if new code was only tried with easy input, or if trial lines are left in a file that others load.
197. Agents start with a model that is accurate (at least 90 percent in at least 8 jobs) and can lead at least one sub-agent: the one that can lead the most, and the quicker one if they are equal. If there is none, the most accurate one works alone, and the menu says so. Every model shows its accuracy, its speed in tok/s and how many sub-agents are possible, from 0 to the most, with colours.
198. A sub-agent manages with 80 percent of the memory that would be best for it, so that more of them fit.
199. The app uses at most about 75 percent of the graphics card. By itself it only chooses models that leave enough RAM free: about 15 percent, which is 5 GB of 32 and never less there, so that browsers with many tabs still have room. Larger ones are the choice of the user.
200. The menu rates the RAM usage of every model as light, medium or heavy, and says how much stays free. The user sets the most sub-agents on the page for agents. While less RAM than this limit is free, the next sub-agent waits until another one has finished.
201. In Settings, in the Chat and for agents, the user can find a model on Hugging Face, download it, move it to any drive or folder, and delete it. The search only offers quantized models that can use tools and so read skills. The list names the ID on Hugging Face of every model that the app downloaded, after its fingerprint was compared.
202. A drive alone means the folder "Models" on it. The user can also add folders whose models are always read, whatever is put there later.
203. Deleted models go to the recycle bin of the device. If the bin cannot take one, the app says why and asks before it deletes it for good.
204. Models that got too much wrong in the tests, or cannot use tools, cannot be chosen for agents. The menu names them as too weak, with the reason. Models that are accurate but leave no room for sub-agents can be chosen, and work alone.
205. The search for models forgives typing mistakes, as long as a model with nearly that name exists. It works out the largest model that the computer can run, says so, only shows versions that fit, and refuses to download larger ones, also when Chat or Agents are asked to.
206. Models for pictures and videos can be found and downloaded from Hugging Face in Settings, Chat and Agents, together with everything they need: Z-Image, FLUX.2 klein 4B, Stable Diffusion XL, FastWan and Wan 2.2 TI2V 5B Turbo. Afterwards they are in the menu, and can be moved and deleted.
207. The search shows models of every kind that Hugging Face has. What cannot run here has no button for the download, but the reason. Models made for sexual content are found like all others and marked with 18+, and the app warns before the download. They are only not suggested unasked. With such a model, every request counts as sexual, so requests with minors or real people are refused. A picture the user adds is refused when the words ask for sexual content.
208. Parts of a goal that need a picture or video stay with the main agent, because only it can use the models for them.
209. Pictures that the user adds help every model for pictures and videos: FLUX.2 klein changes them, other picture models start from them, and a video begins with the first one. Sexual content is never made from them.
210. A sentence is enough for a picture or video. Photos, videos, and folders with them can help: attached, or named in the message, where the app asks before it reads them. From a folder it takes up to four, those that fit the words first and then the newest. Out of a video it takes one frame, and a new video goes on where the old one ends.
211. With the feature "Look at photos", the app looks at the photos before it writes the description for a picture or video, so that the subject keeps its shapes and colors. Without it, the photo still goes to the model that makes the picture. It never says who a real person is.
212. While a model for pictures or videos is on, the chat has a photo or video mode: a colour, a quiet drawing in the background, and a short transition with the name of the mode. With reduced motion nothing moves. A photo that a picture or video starts from is never cut off.
213. The part of a model that looks at pictures is only loaded when a photo or video is added to the chat. Out of a video, the chat sees one typical picture.
214. If a video from a photo needs another place or look than the photo shows, the app first puts the subject there with the model for reference pictures, and the video begins with that picture.
215. A video from a photo begins in motion: the first picture shows the middle of the movement, and the app makes a little more than wanted and cuts off the still beginning. The length stays the one that the user chose.
216. Several photos, for example from one folder, are used together: every subject is in the new picture, or they become one new subject if the wish says so. A video begins with one picture that the app makes from all of them.
217. Every video gets one planned movement by default, also without a photo. From a photo, it fits the picture that the video begins with: one direction, one view and an even rhythm, with sounds that follow the steps. The sound is as loud as in usual videos.
218. If two characters do something with each other, such as a high five, the app describes it for the model: they face each other, look at each other, who reaches out which arm, and where they touch.
219. Under every picture and video, in Chat and Agents, the app asks "Is this what you wanted?". After "Yes, like that", it remembers how it was described and describes similar wishes in the same way. After "Not quite", the next message says what should be different: it is made again with the same photos, and the correction helps with similar wishes. All of this stays on this computer, and the models themselves do not change.
220. Fire, rain, snow, water, smoke, clouds and leaves in a video always move. If the description does not say so, the app adds it.
221. On a weak computer (see item on low-spec mode), everything that cannot run there is blocked on the server and not shown: models, tabs, search and downloads for pictures and videos, sub-agents, the browser of the agents, and looking at photos. Earlier it was shown in grey.
222. If somebody on a weak computer asks for something that cannot run there, Chat and Agents answer at once, without a model: what the computer has, and which graphics card, RAM and processor are recommended. Like every answer, it can be read aloud. Speaking and listening run on the processor and stay available.
223. Whoever moves along in a video stays in the middle of the picture, and the subject faces the direction in which it goes.
224. Skills for pictures and videos, also from GitHub, count with attached photos too. The models for pictures cannot read, so the text model that writes the description reads the skill.
225. The message boxes in Chat and Agents have a button for skills. It shows those from GitHub that the running model can use (text, pictures or videos), turns them on and off, and adds more. What the app knows itself about pictures and videos is always used, without a button.
226. A second animation for holidays: snow that falls behind the text, stays on the message box and the buttons, and can be rolled into balls or thrown with the mouse. Snow that comes close to a model card on the start screen breaks into little pieces that fade and leave the screen. It stays in the main area and never reaches the sidebar. Settings offers it next to the original holiday pictures, the weather, the quiet cubes, and "Automatic".
227. If the user wants it, the greeting tells the weather outside, with a matching animation: sun, moon in its real phase, stars, clouds, fog, rain, snow and thunderstorms. The place comes from the browser or from the name of a city, and only a rough place goes to the weather service. Lightning is one soft flash with a long pause.
228. The voices are female, male and SAM. A cartoon voice was tried and removed, because the user did not like it.
229. Text mode, photo mode and video mode each have a transition, and with spoken answers the voice says which one it is, and when a picture or video is ready.
230. Files and folders can be attached in Chat and Agents, before the agents start and with every later message. From a folder, the app takes the newest photos and videos, and texts that are not too large. The model with eyes looks at the pictures, and the agents hear what is on them.
231. The main agent may use nearly all of the context. Sub-agents only start while there is room for them.
232. Agents that are about to work outside of the chosen folder by mistake are corrected at once, without asking the user. After several times, the user decides.
233. If a goal needs real data, agents may not finish with data that they made up. The app looks for it in the files that they changed, and sends them back.
234. While a model runs that shares the RAM, the app gives its engine a hard limit on Windows, so that the RAM that has to stay free (5 GB of 32) really stays free. It adjusts the limit every few seconds. Such a model gets slower when other programs need more.
235. The app has knowledge of its own, like skills that nobody has to add: how to set up a web app, how to draw graphs, and which free sources for prices and weather really answer. Agents get what fits their goal, by themselves.
236. Before agents finish a web app whose address the goal names, the app opens the page itself in a hidden window and sends them back if it shows errors, keeps loading, is empty or lacks the graphs.
237. Agents never stop programs by a name that this app has too, such as node.exe. They may only stop one process by its id, and that asks, unless agents of this app started it during the same work, such as their own test server.
238. For now, the app is for people who speak English. Models always write in English, also in agents mode, in summaries and in questions about pictures, except for texts that the user asks for in another language. Dates use English words.
239. Weak computers have instructions of their own for the chat and the agent, in a file of their own. The main instructions never have to be changed or shortened for them.
240. The baseline of the app is a computer like the one it is made on: a graphics card with 8 GB, 32 GB of memory and a 6-core processor. Defaults, instructions and features are chosen for that. The version for weak computers is a bonus, and never a reason to weaken the main one.
241. Weak computers do not see what they cannot run, also not in descriptions, so that the app looks complete on them. If not even one agent runs well with any installed model, there is no Agents section, neither at the top nor in the settings. It appears once a suitable model is there.
242. After a coding session (three or more code files), agents are only done once they have explained the work to the user, what was built, how it works, what was decided, tested and does not work yet, and once README.md is complete and names only commands that exist. If the app has a page, the README shows a screenshot that the app takes itself while it checks the page. It never replaces a picture of the user.
243. The explanation is read aloud with the chosen voice, like the report, when reading aloud is on in Agents.
244. Agents also know by themselves how to use React with Tailwind and shadcn/ui on this version of Node.js, what makes an app good (light and dark mode, states for loading, errors and empty lists, keyboard, phones, clean code), and that a rewrite has to keep the behavior of the original and prove it with tests.
245. On a computer with an 8 GB graphics card and 32 GB of RAM, Qwen 4 is the default for agents and works alone, because it was the only one that finished a whole project. The user can still choose another one.
246. Chats and agents start in the Documents folder of the user, wherever it is, and "Choose folder" opens there. Where there is none, such as on a server, they start in a folder of the app. There is no Files button and no file list next to the chat.
247. An agent that meets the same error a second time is told how to look for the cause, and after more times to go another way. An edit that does not fit twice is read again or written anew.
248. While a model is loaded that takes nearly all RAM, such as Qwen 4 on this computer, all animations stop: the scenes behind the greeting, the cursor trail, transitions and moving signs. They come back with a smaller model or none. The settings say so. Nothing that the user chose is changed.
249. The suggestions for agents have no crypto terminal.
250. A message that is only about the voice, such as "I want a new voice", "use the male voice" or "turn the voice off", is done by the app itself in Chat and Agents, also while agents work and without a model. It shows the voices to click, and each one speaks at once.
251. There is one switch for spoken answers, in the settings. Agents have no "Read aloud" button of their own.
252. Everything in the settings that is on or off has a sliding switch in the colors of the look, in light and dark.
253. "Try it" always speaks, with another short call to try something each time.
254. Every permission question has "What does this do?". The app explains the usual commands at once by itself, and the model adds why it needs them. A typed or spoken question, such as "what does this command do?", is answered in the same place in Chat and Agents. The permission question stays open until the user decides, and nothing runs before.
255. "Download" with the name or link of a model is done by the app itself, in Chat and Agents and with every model. It looks for text, picture and video models on Hugging Face at once, only offers what fits, and says for each one how large it is, whether it fits on the graphics card and how much RAM stays free. In Agents, it says that a picture or video model cannot work as an agent, and still downloads it for Chat.
256. Chat and Agents have a sign of their own while a model works: a thought that takes shape, and a workshop of three tiles with one free place. They take the colors of the look and stand still when animations rest.
257. The settings have a menu "Voice model" above the voices. Kokoro is the default and sounds the most human, and Kitten is the light one. Each says what it needs. While a model is not there yet, the other one speaks. Weak computers only see Kitten.
258. Qwen 4 is the default for Chat and Agents on a computer with an 8 GB graphics card and 32 GB of RAM. It leaves 1 GB of the graphics card and 5 GB of RAM free. Measured that way with 112K: about 30 tokens per second for text and 48 for code. It needs about 25 GB of free RAM before the start. If too much RAM is taken when it starts, it runs slower, and the app says so and what to do.
259. With more than one picture model, the app asks before every picture which of them make it, with a tick for each. The usual one is ticked already. Several work in the order of the ticks, and each goes on with the picture of the one before. The question says that this takes longer, and every picture names the models that made it. Models for sexual content never get a picture that the user adds. For 18+ content, several models work together only when the wish is words alone. The settings can turn the question off.
260. Stable Diffusion XL models also load as one quantized GGUF file, and Pony models get the quality words that they were trained with.
261. Model families that show skin without being asked, such as Pony, count as models for sexual content: a warning before the download, no pictures of anyone who may be under 18 or of real people, and blurred if the user wants that. Ordinary wishes get words that keep them clean.
262. Nothing in the app slows the computer down hard. The engines give way to all other programs, moving pictures behind the text stand still while a model works or another program is in front, and the graphics card is asked at most every 5 seconds, however many windows are open.
263. Weak computers and phones are asked for less: half as many status checks, fewer redraws while an answer is written, no glow and no frosted glass.
264. A large model keeps few points of return in RAM, so that 5 GB also stay free in long chats.
265. In low-spec mode, a small model reads as little as possible before it answers. The app shortens the descriptions of the tools and leaves out the notes of the Agent SDK about the computer, on this computer and on the way to the engine. Without a graphics card, reading uses three quarters of the processor, and writing as many threads as it has cores.
266. In low-spec mode, the app never loads a model for agents by itself that takes more than 40% of the RAM or is slow there, also if it was chosen before. The first model for the chat follows the same limit, as long as there is a smaller one.
267. In low-spec mode, an agent still has to run new code before it can finish, but there is no extra round for unusual input.
268. A `.env` file can hold the settings of the app for one computer, such as ports and folders. `.env.example` explains each of them. The app needs no secrets there, ignores everything it does not know, and never passes keys on to engines or commands. A test makes sure that no key, `.env` file or private data can get into Git.
269. A small question of the app to a model that shares the RAM, such as the one at the end of an answer, never makes it read the open conversation again. The conversation is saved to disk before and put back afterwards.
270. The hard RAM limit for large models aims a little above the RAM that has to stay free, because other programs take some between two looks.
271. Before a large model starts, the app looks at the free RAM and spreads the model over the graphics card, the RAM and the SSD in the quickest way that leaves 5 GB of RAM and 1 GB of the graphics card free. It is tested with Chrome open, because that is how the computer is used. If other programs take more RAM later, the model makes room between two answers and keeps the open conversation.
272. While a question about a critical action is open, all work stops, also that of sub-agents and other steps of the same answer. Nothing but an answer of the user ends this, no time limit and no setting. The user can ask why first, and the question stays open.
273. After a no to a critical action, the app refuses the same action without asking again, until the user writes something new. It recognises the action by what it stops, deletes or changes, not by its words. The model is told not to reach the same result in another way. If it keeps asking for what was refused, the work stops and waits for the user.
274. A model that repeats its steps is stopped, in Chat and Agents: the same calls again and again, a whole round of steps that were all made before, or the same problem after four tries.
275. If a model cannot reach a goal, another accurate one that has not tried it takes over by itself, with a new conversation and a short hand-over: why the other one got stuck, what it did last, and which files and commands are there already. After three models, the app asks the user. Finished work that only a second look doubts is not handed to a model that is no better.
276. The app runs the tests of a project three times itself before agents may finish, and says how often they passed. Tests that pass only sometimes, or that only look for words in the code, are sent back.
277. The workflow of a goal: say what was understood, work and show every step, check the result, explain it to the user, and ask what comes next. Changes to it are tried with a real coding task and the models that the app uses for agents.
278. The free RAM that the app keeps, 5 GB of 32, is a reserve, so that the app never fills the computer and makes it crash. Short dips while something starts are fine. Weak computers keep the same share if they can, and 2 to 3 GB are enough there. No engine ever gets all of the processor, the graphics card or the RAM: at most three quarters of the processor and of the graphics memory, on every computer.
279. The tool with which agents read a page says which graphs are on it and whether they show something, because a list of texts cannot show them. Before a web app counts as finished, the app also looks for texts that are cut off so much that nobody can read them, and the second look gets to read what a visitor sees.
280. A model that writes the same thoughts again and again only loses that attempt. The next one gets a hint, and after the second time another model goes on.
281. If a model had to start in the slow way because other programs took the RAM, it returns to the quick way by itself once there is room for two minutes, at most every 10 minutes and only between two answers.
282. Warnings only appear for what is really critical. Formatting an answer of a program on this computer, or an arrow function in a line of code, is not. Too many false alarms make people click without reading.
283. If the second look finds something, the agents look for the cause and correct that. A wrong value is not hidden or filtered out. The next look says whether the earlier finding is solved. If it is, a new finding is progress, and the work goes on by itself, up to four findings. The same finding twice goes to the user.
284. What the app tells agents about a free source also says what its values mean, such as for which time a change is. A rewrite asks the same addresses with the same parameters as the original, and calculates in the same way.
285. An agent does not end its work for a question that the goal already answers, or to ask whether it may begin. It goes on, or asks with answers to click while the goal stays open. After a no of the user, this does not count: then the work stops until the user answers. Whenever the work ends with a question, the user sees the question itself.
286. The results of agents with every model are kept in a small SQL database on this computer, and stay when a model is deleted: goals reached, coding goals on their own, time, rounds and speed. Settings, the analytics and their PDFs show them only for models that are on this computer. What a goal was about is not saved there.
287. A model that the user no longer wants because it fails at coding goes to the recycle bin after a question, never by itself.
288. When a model starts again in the middle of some work, it keeps the conversation and does not read all of it again.
289. The second look knows that the app ran the tests itself, and how often they passed.
290. A model that only just fits on the graphics card works in smaller packages and stays on the card as a whole, because every layer outside costs far more speed than a larger reserve is worth.
291. A round that ended before the agent has read its task does not count and starts again.
292. Agents get a context of at least 64K on a computer with a graphics card, also if the model writes slower with it, because with less they forget what they have just read. The chat keeps the size that is quickest. A size that the user chose counts for both.
293. A model keeps a large job as long as it gets on with it. Another one takes over after ten minutes without a written or changed file, and at the latest after an hour of work.
294. A model that writes the same few signs again and again is stopped early, also in the middle of a file.
295. Chat and Agents can be stopped and continued. After a stop, an error or a closed app, the chat shows Continue in place of Send, and "continue" or "go on" as a message does the same. The answer goes on where it ended, also with a picture that was not finished.
296. An answer in the chat is saved every few seconds, like the work of agents. After a crash of the computer, both start pages offer to continue what was interrupted. Agents then go on by themselves, see 311.
297. Agents may stop a program without a question only if agents of this app started it during the same work, and the command does nothing else. If that is not certain, it asks like every other critical action.
298. The app can test every text model with the same small jobs, in Chat and Agents. A program checks the results, never a model. Critical questions are refused in a test, nothing of the user is used or kept, and goals and messages wait meanwhile. The results belong to the statistics.
299. A key or password in a message is replaced by a name before anything is saved or a model reads it. The app holds the value in memory until it is closed. A command gets it only after its own yes, through a private file that is gone after seconds. This is critical and cannot be turned off.
300. A model that takes over also hears which files are finished and which commands worked.
301. What the engine keeps in RAM for a model on the graphics card depends on the RAM that is free, and never touches the reserve.
302. Nobody can stop the app itself, its engines or what started it through a command, also not with a yes, because all work would end.
303. Commands and programs of agents do not get the app's own settings, such as its port. Otherwise a web server of a project starts on the port of the app.
304. A test that fails more than once, on a computer or on GitHub, is diagnosed and fixed, and the user hears what happened. Tests are never skipped or weakened to pass, and a stuck one ends by itself.
305. Sub-agents that wait for RAM start in the order in which they were asked for.
306. The settings have a switch called "Limit power usage", on by default: 1 GB of graphics memory that stays free next to models that share the RAM, 75% of the processor, 5 GB of 32 free, and agents that rest in between. Off, the app may use nearly all of it. 3 GB of RAM stay free even then, for a browser with several tabs. A short explanation appears when the mouse is on its name or on the question mark next to it, and with a tap on a phone.
307. The most important parts of a model come first on the graphics card. For Qwen 4, these are the experts that are used most, not whole layers. Layers only move there when the RAM gets short.
308. Settings have a section Analytics with interactive graphs: where each model lies on the graphics card, in the RAM and on the drive, how long answers take, tokens by model with the share that was reused, compressed conversations, and the load of the computer. It can be filtered by time, section and model, and shows how much the shared memory holds. Only numbers and names of models are kept, in the SQLite database, and the user can delete them.
309. The app recommends models from what the computer has and from what is known about each model: how often it was right counts most, then its speed there. Every downloaded model joins the comparison. The user always chooses. There is no setting for a wished speed.
310. The lists of chats and of goals are grouped: pinned ones first, then by the day or month when they last changed, with the time under every name. A group opens and closes like a folder with the arrow next to its name, and stays that way. Groups older than 7 days start closed. Each chat can be renamed and pinned, in Chat and in Agents alike. The end of a chat or goal says on which day and at what time it was last updated.
311. If the app, the browser or the computer closes in the middle of the work of agents, they go on where they stopped at the next start of the app, also on a server. Goals that waited keep their place. If it happens again within 10 minutes, they wait for the user, so that no crash repeats itself. Work from more than a day ago is only offered. Critical actions still ask. Settings has a switch for it, on by default.
312. Agents finish no Node.js project without unit tests that "npm test" runs and that they ran themselves, unless the user wants none. The second look shows the user every part of the goal with its proof.
313. After a compression, agents and chats keep the first and the latest request of the user in full, as far as a third of the room for each allows. A summary has at most 1,200 words, so that it is never cut off.
314. The chat shows its steps where an answer needs proof, such as in maths, checks the result in a second way, and says how. Code that it writes into files is tried out. A whole project gets unit tests, and the app runs them once itself after an answer that changed the project. If they fail, the model corrects them once, and the user hears the result either way. The chat has no rounds and no sub-agents.
315. An open page stays light, also with hundreds of long chats: what did not change is neither read from the drive nor drawn again. Looking for installed parts never holds up an answer.
316. Tests of a project that pass and then do not end are stopped after a minute without output, and the agents correct the reason. Test programs that agents left behind are ended after the work. Those of the user, and servers, are never touched.
317. After 6 failed test runs or builds in a row, whatever the errors are, agents hear that patching does not help, and how to write that part new. After 14, the model counts as stuck, and another one goes on at once. A model that only takes over work with a last doubt gets no credit for it in the statistics.
318. Before a Node.js project counts as finished, the app lets npm work out, without changing anything, whether a plain "npm install" succeeds. Packages that an agent forced in go back to it.
319. A long chat opens with its newest 40 messages, and older ones appear while scrolling up, without anything jumping. A typed letter only draws the message box again.
320. When the app opens a finished page itself, it also clicks the button for the light and dark mode and looks whether any color changes, and it notices falling entries where the goal only wants rising ones.
321. In the chat, the model only looks at its work a second time if it changed a program, ran a command or searched through a lot, and never after a no. Small answers are done as soon as they are written.
322. If a photo or video comes with a message in the chat and the model cannot see, another downloaded model that can takes its place for a moment and describes it. If there is none, the user hears which one could. A model without eyes never opens a picture file.
323. Photo mode starts with its name and the sound of a shutter, without a flash over the page. It shows only when the user picked a model for pictures, not when a text model has a picture made in between. The sound follows the switch for sounds.
324. Every installed model for pictures and videos can be picked in the menu of the chat. On every device, an open menu is solid and in front of everything else.
325. The app works out short numbers such as 10k or $2.5m and tells the model their full value. What only looks like one, such as a 4K screen, a 10K run, 5 m of cable or a 7B model, stays as it is.
326. The best installed model that can see looks at photos for the models that cannot: first those that fit on the graphics card, then the more accurate and the larger. The user can choose another one in Settings, under Models, which says when a choice is slow.
327. Before a video, the user can pick any installed video model. If a model for pictures or videos cannot be picked next to a photo, the question says which one and why.
328. The titles and descriptions in the menu of the models are as large as the text of a chat, on every device.
329. Nothing in the TypeScript files has the type `any`, neither written nor worked out. A test checks it.
330. Settings does not offer to install the app while it is open in its own window or from the home screen. In a browser tab, the offer stays.
331. When the user tries a voice, a notice says what takes time until it can be heard: loading the voice model or making the sentence. The voice model loads in the background, so the app never stands still meanwhile.
332. The model list in Settings shows for each model its name, its use, its size and its drive, without the folder. The buttons to move and to delete it are visible at every size of the window.
333. On Windows, the app finds out which drives are SSDs and which are hard disks. The model list shows it, a hint next to its title says that models need an SSD to run properly, and the question before a move to a hard disk warns about it.
334. A model on a hard disk only works with the graphics card, the RAM and the processor. All of it is loaded at the start, and nothing is read from the drive while it works. If it does not fit into the memory, it does not start, and the app says how much is needed and to move it to an SSD. On an SSD, the order is: graphics card, RAM with the processor, and the SSD for the rest.
335. A model for pictures or videos that the user picked in the menu gets every message, also without words such as "make a picture". Only a plain question or a clear wish for words goes to a text model.
336. The next picture in a chat starts from the one before, on every picture model, so that the same person or scene can stay. Settings can turn that off. Off makes each picture from the words alone.
337. Neobrutalism, Y2K and the terminal each have their own cursor and trail. The colour scheme paints them, in dark and light. Settings can turn the cursor effects off.
     Model choices use one column on narrow screens and sit side by side when space allows. The same look carries through setup, login, settings, statistics and the full-screen media viewer.
338. In low-spec mode, a model that is too large is not shown if a smaller one is installed. Pictures, videos, looking at photos, and their models stay hidden. Only the list for moving and deleting still names such models that are on the drive, so that their space can be freed. The engine keeps a smaller disk cache and fewer restore points.
339. Analytics has a long coding session. Every downloaded model that can work as an agent on this computer builds a Pac-Man web app in TypeScript with Three.js, a server and unit tests. A program checks the result. The analytics show every model, and a PDF of them can be downloaded. The app cannot send email.
340. Closing the app window does not stop a model test, or the long coding session while every model is still waiting its turn.
341. In the long coding session, an agent that asks for the user is sent back to work. It may install packages from npm by their names, only in the folder of the test. The small jobs may install nothing, and there, asking without need counts as wrong. The files of a long coding session stay so that the result can be checked.
342. A long coding session is right only when the project has TypeScript, Three.js, a server that listens, unit tests of its own that actually run, and those tests pass. Files of packages and those that the job starts with do not count. It does not change the score of the small jobs. In a test, go_to_folder cannot leave the folder of the test.
343. The analytics PDF and the long coding PDF show bars, so the numbers can be compared by eye.
344. The long coding session names the files of the Pac-Man app. When the model can lead sub-agents, the rules, the server and the page go to different sub-agents at the same time.
345. A model test that the end of the app interrupted does not go on by itself.
346. Stopping a model test ends the test of every model, with all programs that it started.
347. Rules that have to hold for every input, such as staying inside a folder, hiding keys and blocking dangerous commands, are tested with random inputs (`tests/properties.test.ts`).
348. A made picture or video can be shown over the whole window inside the app, without saving it first, with a button in its top right corner. The button shows when the mouse is over it, and always on touch screens. Escape or "Close" goes back.
349. Models are looked for in their folders when the app starts and every few seconds while it is open. One whose files were deleted outside the app cannot be chosen or started, and shows nowhere as installed, until it is downloaded again. What is left of a partly deleted picture or video model is listed as leftover files, so that it can be deleted.
