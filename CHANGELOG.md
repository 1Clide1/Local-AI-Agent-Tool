# Changelog

Versions follow [semantic versioning](https://semver.org): fixes raise the last number, new features the middle one, and changes that
need action from you the first one.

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
